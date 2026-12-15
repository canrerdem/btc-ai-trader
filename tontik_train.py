#!/usr/bin/env python3
"""Train a small, auditable Tontik model with chronological holdout validation.
No third-party packages; candidate promotion is deliberately conservative.
"""
import json, math, os
from datetime import datetime, timezone

JOURNAL = "tontik-learning.json"\nHISTORY = "tontik-history.json"
MODEL = "tontik-model.json"
REPORT = "tontik-training-report.json"
HORIZON = "4h"
FEATURES = ["rsi", "ema20DistancePct", "ema50DistancePct", "macdPct", "macdSignalPct", "volumeRatio", "changePct"]
MIN_TRAIN, MIN_TEST = 200, 50
RETURN_THRESHOLD_PCT = 0.30
SEED = 17

def load(path, default):
    try:
        with open(path, encoding="utf-8") as f: return json.load(f)
    except (OSError, json.JSONDecodeError): return default

def dataset():
    journal = load(JOURNAL, {})
    rows = []
    for r in journal.get("records", []):
        outcome = r.get("outcomes", {}).get(HORIZON)
        f = r.get("features", {})
        if not outcome: continue
        ret = float(outcome.get("returnPct", 0))
        if ret >= RETURN_THRESHOLD_PCT: y = 1
        elif ret <= -RETURN_THRESHOLD_PCT: y = 0
        else: continue
        entry = float(r.get("entryPrice") or 0)
        if entry <= 0: continue
        vals = [
            f.get("rsi"), f.get("ema20DistancePct"), f.get("ema50DistancePct"),
            (float(f.get("macd") or 0) / entry) * 100,
            (float(f.get("macdSignal") or 0) / entry) * 100,
            f.get("volumeRatio"), f.get("changePct")
        ]
        if any(v is None or not math.isfinite(float(v)) for v in vals): continue
        rows.append({"time": r.get("createdAt", ""), "x": [float(v) for v in vals], "y": y, "symbol": r.get("symbol")})
    rows.sort(key=lambda z: z["time"])
    return rows

def sigmoid(z):
    z = max(-30, min(30, z))
    return 1 / (1 + math.exp(-z))

def metrics(y, p):
    pred = [1 if v >= .5 else 0 for v in p]
    tp=sum(1 for a,b in zip(y,pred) if a==1 and b==1)
    tn=sum(1 for a,b in zip(y,pred) if a==0 and b==0)
    fp=sum(1 for a,b in zip(y,pred) if a==0 and b==1)
    fn=sum(1 for a,b in zip(y,pred) if a==1 and b==0)
    recall_pos=tp/max(1,tp+fn); recall_neg=tn/max(1,tn+fp)
    return {"accuracy": round((tp+tn)/max(1,len(y)),4), "balancedAccuracy": round((recall_pos+recall_neg)/2,4),
            "precisionUp": round(tp/max(1,tp+fp),4), "recallUp": round(recall_pos,4),
            "samples":len(y),"confusion":{"tn":tn,"fp":fp,"fn":fn,"tp":tp}}

def train(rows):
    # Split by timestamp groups so symbols/timeframes from one scan cannot leak across folds.
    times=sorted(set(r["time"] for r in rows))
    cut=max(1,int(len(times)*.75))
    train_times=set(times[:cut])
    train_rows=[r for r in rows if r["time"] in train_times]
    test_rows=[r for r in rows if r["time"] not in train_times]
    n=len(rows)
    if len(train_rows)<MIN_TRAIN or len(test_rows)<MIN_TEST:
        return None, {"status":"INSUFFICIENT_DATA","totalSamples":n,"trainSamples":len(train_rows),"testSamples":len(test_rows),
                      "required":{"train":MIN_TRAIN,"test":MIN_TEST},"message":"Yeterli etiketli 4 saatlik örnek oluşmadan model eğitilip canlıya alınmaz."}
    X=[r["x"] for r in train_rows]; y=[r["y"] for r in train_rows]
    means=[sum(row[j] for row in X)/len(X) for j in range(len(FEATURES))]
    stds=[]
    for j,m in enumerate(means):
        s=math.sqrt(sum((row[j]-m)**2 for row in X)/len(X))
        stds.append(s if s>1e-9 else 1.0)
    Z=[[(v-means[j])/stds[j] for j,v in enumerate(row)] for row in X]
    pos=max(1,sum(y)); neg=max(1,len(y)-pos)
    wp=len(y)/(2*pos); wn=len(y)/(2*neg)
    weights=[0.0]*(len(FEATURES)+1); lr=.025; l2=.02
    for epoch in range(1800):
        grad=[0.0]*len(weights)
        for row,label in zip(Z,y):
            z=weights[0]+sum(weights[j+1]*row[j] for j in range(len(FEATURES)))
            err=(sigmoid(z)-label)*(wp if label else wn)
            grad[0]+=err
            for j,v in enumerate(row): grad[j+1]+=err*v
        scale=1/len(Z)
        weights[0]-=lr*grad[0]*scale
        for j in range(1,len(weights)):
            weights[j]-=lr*(grad[j]*scale+l2*weights[j])
    testX=[[(v-means[j])/stds[j] for j,v in enumerate(r["x"])] for r in test_rows]
    testY=[r["y"] for r in test_rows]
    probs=[sigmoid(weights[0]+sum(weights[j+1]*row[j] for j in range(len(FEATURES)))) for row in testX]
    model_metrics=metrics(testY,probs)
    majority=max(sum(testY),len(testY)-sum(testY))/len(testY)
    baseline_accuracy=round(majority,4)
    # A majority-only classifier has 0.50 balanced accuracy when both classes exist.
    baseline_balanced=0.5 if len(set(testY))==2 else 0.0
    promoted=(model_metrics["samples"]>=MIN_TEST and len(set(testY))==2
              and model_metrics["balancedAccuracy"]>=.53
              and model_metrics["balancedAccuracy"]>=baseline_balanced+.02)
    candidate={"version":1,"modelType":"logistic-regression","target":"4h forward return direction, excluding moves within +/-0.10%",
               "features":FEATURES,"means":means,"stds":stds,"weights":weights,
               "trainedAt":datetime.now(timezone.utc).isoformat(),"trainSamples":len(train_rows),
               "validation":model_metrics}
    report={"status":"APPROVED_CANDIDATE" if promoted else "REJECTED_CANDIDATE",
            "trainedAt":datetime.now(timezone.utc).isoformat(),"target":candidate["target"],"datasetSources":{"historicalSamples":len(historical),"liveSamples":len(journal.get("records",[]))},
            "totalSamples":n,"trainSamples":len(train_rows),"testSamples":len(test_rows),
            "chronologicalSplit":"75% of unique timestamps for train / final 25% for unseen holdout; same-time symbols stay together","validation":model_metrics,
            "majorityClassBaselineAccuracy":baseline_accuracy,"majorityClassBaselineBalancedAccuracy":baseline_balanced,
            "promotionRule":"Holdout balanced accuracy >= 0.53 and > 0.50 majority baseline; both classes present; >=50 holdout and >=200 train samples.",
            "promoted":promoted,"note":"Historical holdout metrics are not a guarantee of future performance. No live orders are sent."}
    return candidate,report

def main():
    rows=dataset()
    candidate,report=train(rows)
    if candidate and report.get("promoted"):
        with open(MODEL,"w",encoding="utf-8") as f: json.dump(candidate,f,ensure_ascii=False,indent=2)
        report["modelVersion"]=candidate["trainedAt"]
    elif os.path.exists(MODEL):
        report["activeModel"]="Previous approved model retained; rejected candidate was not promoted."
    with open(REPORT,"w",encoding="utf-8") as f: json.dump(report,f,ensure_ascii=False,indent=2)
    print(json.dumps(report,ensure_ascii=False))
if __name__=="__main__": main()
