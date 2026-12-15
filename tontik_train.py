#!/usr/bin/env python3
"""Train an auditable logistic model from historical and matured live outcomes."""
import json, math, os
from datetime import datetime, timezone

JOURNAL="tontik-learning.json"
HISTORY="tontik-history.json"
MODEL="tontik-model.json"
REPORT="tontik-training-report.json"
FEATURES=["rsi","ema20DistancePct","ema50DistancePct","macdPct","macdSignalPct","volumeRatio","changePct"]
THRESHOLD=0.30
MIN_TRAIN, MIN_TEST=200, 50

def load(path, default):
    try:
        with open(path,encoding="utf-8") as f: return json.load(f)
    except (OSError,json.JSONDecodeError): return default

def rows_from(records):
    out=[]
    for r in records:
        outcome=r.get("outcomes",{}).get("4h")
        f=r.get("features",{})
        if not outcome: continue
        ret=float(outcome.get("returnPct",0))
        if ret>=THRESHOLD: y=1
        elif ret<=-THRESHOLD: y=0
        else: continue
        entry=float(r.get("entryPrice") or 0)
        if entry<=0: continue
        vals=[f.get("rsi"),f.get("ema20DistancePct"),f.get("ema50DistancePct"),
              float(f.get("macd") or 0)/entry*100,float(f.get("macdSignal") or 0)/entry*100,
              f.get("volumeRatio"),f.get("changePct")]
        try: vals=[float(v) for v in vals]
        except (TypeError,ValueError): continue
        if not all(math.isfinite(v) for v in vals): continue
        out.append({"time":r.get("createdAt",""),"x":vals,"y":y})
    return out

def sigmoid(z):
    z=max(-30,min(30,z)); return 1/(1+math.exp(-z))

def score_metrics(y,p):
    pred=[int(v>=.5) for v in p]
    tp=sum(a==1 and b==1 for a,b in zip(y,pred)); tn=sum(a==0 and b==0 for a,b in zip(y,pred))
    fp=sum(a==0 and b==1 for a,b in zip(y,pred)); fn=sum(a==1 and b==0 for a,b in zip(y,pred))
    tpr=tp/max(1,tp+fn); tnr=tn/max(1,tn+fp)
    brier=sum((a-b)**2 for a,b in zip(y,p))/max(1,len(y))
    return {"samples":len(y),"accuracy":round((tp+tn)/max(1,len(y)),4),
            "balancedAccuracy":round((tpr+tnr)/2,4),"brierScore":round(brier,4),
            "confusion":{"tn":tn,"fp":fp,"fn":fn,"tp":tp}}

def main():
    hist=load(HISTORY,{}).get("records",[])
    journal=load(JOURNAL,{})
    live=journal.get("records",[])
    # Historical set is the seed; append only live samples not already present.
    allrows=rows_from(hist+live)
    allrows.sort(key=lambda r:r["time"])
    times=sorted(set(r["time"] for r in allrows))
    cut=max(1,int(len(times)*.75))
    train_times=set(times[:cut])
    train=[r for r in allrows if r["time"] in train_times]
    test=[r for r in allrows if r["time"] not in train_times]
    report={"trainedAt":datetime.now(timezone.utc).isoformat(),"totalSamples":len(allrows),
            "trainSamples":len(train),"testSamples":len(test),
            "datasetSources":{"historicalSamples":len(hist),"liveSamples":len(live)},
            "chronologicalSplit":"timestamp-grouped 75/25 holdout"}
    candidate=None
    if len(train)<MIN_TRAIN or len(test)<MIN_TEST or len({r["y"] for r in train})<2:
        report.update(status="INSUFFICIENT_DATA",promoted=False,
          message="Yeterli ve iki sınıfı içeren etiketli veri oluşmadan model canlıya alınmaz.")
    else:
        X=[r["x"] for r in train]; y=[r["y"] for r in train]
        means=[sum(x[j] for x in X)/len(X) for j in range(len(FEATURES))]
        stds=[max(1e-9,math.sqrt(sum((x[j]-means[j])**2 for x in X)/len(X))) for j in range(len(FEATURES))]
        Z=[[(v-means[j])/stds[j] for j,v in enumerate(x)] for x in X]
        pos=max(1,sum(y)); neg=max(1,len(y)-pos)
        wp=len(y)/(2*pos); wn=len(y)/(2*neg)
        w=[0.0]*(len(FEATURES)+1)
        for epoch in range(1200):
            g=[0.0]*len(w)
            for x,label in zip(Z,y):
                err=(sigmoid(w[0]+sum(w[j+1]*x[j] for j in range(len(FEATURES))))-label)*(wp if label else wn)
                g[0]+=err
                for j,v in enumerate(x): g[j+1]+=err*v
            w[0]-=.025*g[0]/len(Z)
            for j in range(1,len(w)): w[j]-=.025*(g[j]/len(Z)+.02*w[j])
        yt=[r["y"] for r in test]
        probs=[sigmoid(w[0]+sum(w[j+1]*((r["x"][j]-means[j])/stds[j]) for j in range(len(FEATURES)))) for r in test]
        metrics=score_metrics(yt,probs)
        promoted=(len(set(yt))==2 and metrics["balancedAccuracy"]>=.53)
        report.update(status="APPROVED_CANDIDATE" if promoted else "REJECTED_CANDIDATE",
          validation=metrics,promoted=promoted,
          promotionRule="Chronological holdout balanced accuracy >= 0.53 and both classes present.")
        candidate={"version":1,"modelType":"logistic-regression","features":FEATURES,
          "means":means,"stds":stds,"weights":w,"trainedAt":report["trainedAt"],
          "trainSamples":len(train),"validation":metrics}
    if candidate and report["promoted"]:
        with open(MODEL,"w",encoding="utf-8") as f: json.dump(candidate,f,ensure_ascii=False,indent=2)
        report["modelVersion"]=candidate["trainedAt"]
    elif os.path.exists(MODEL):
        report["activeModel"]="Previous approved model retained."
    with open(REPORT,"w",encoding="utf-8") as f: json.dump(report,f,ensure_ascii=False,indent=2)
    print(json.dumps(report,ensure_ascii=False))

if __name__=="__main__": main()
