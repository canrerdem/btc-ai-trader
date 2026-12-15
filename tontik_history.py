#!/usr/bin/env python3
"""Seed a reproducible historical 1h crypto dataset with 4h forward labels."""
import json, math, os, time
from datetime import datetime, timezone
from urllib.request import Request, urlopen

SYMBOLS=["BTCUSDT","ETHUSDT","BNBUSDT","SOLUSDT","XRPUSDT","ADAUSDT","DOGEUSDT","AVAXUSDT","LINKUSDT","TRXUSDT"]
OUT="tontik-history.json"
DAYS=180
BASE="https://data-api.binance.vision/api/v3/klines"

def fetch_all(symbol,start_ms,end_ms):
    rows=[]; cursor=start_ms
    while cursor<end_ms:
        url=f"{BASE}?symbol={symbol}&interval=1h&startTime={cursor}&endTime={end_ms}&limit=1000"
        req=Request(url,headers={"User-Agent":"Tontik-Historical-Research/1.0"})
        with urlopen(req,timeout=25) as res: batch=json.loads(res.read().decode())
        if not batch: break
        rows.extend(batch); nxt=int(batch[-1][0])+3600000
        if nxt<=cursor: break
        cursor=nxt
        time.sleep(.12)
        if len(batch)<1000: break
    return rows

def ema(a,p):
    k=2/(p+1); out=[]
    for v in a: out.append(v*k+(out[-1]*(1-k) if out else v))
    return out

def main():
    if os.path.exists(OUT):
        try:
            old=json.load(open(OUT,encoding="utf-8"))
            if old.get("records") and len(old["records"])>1000:
                print(f"Tarihsel veri zaten mevcut: {len(old['records'])} kayıt; yeniden indirme atlandı.")
                return
        except Exception: pass
    end=int(datetime.now(timezone.utc).timestamp()*1000)//3600000*3600000
    start=end-DAYS*24*3600000
    records=[]; errors=[]
    for symbol in SYMBOLS:
        try:
            raw=fetch_all(symbol,start,end)
            if len(raw)<100: raise RuntimeError("Yetersiz mum verisi")
            c=[float(x[4]) for x in raw]; h=[float(x[2]) for x in raw]; l=[float(x[3]) for x in raw]; v=[float(x[5]) for x in raw]
            e20=ema(c,20); e50=ema(c,50); fast=ema(c,12); slow=ema(c,26)
            m=[a-b for a,b in zip(fast,slow)]; ms=ema(m,9)
            for i in range(60,len(raw)-5,4):
                gains=[]; losses=[]
                for j in range(i-13,i+1):
                    d=c[j]-c[j-1]; gains.append(max(d,0)); losses.append(max(-d,0))
                ag=sum(gains)/14; al=sum(losses)/14
                rsi=100 if al==0 else 100-100/(1+ag/al)
                avgv=sum(v[i-20:i])/20
                entry=c[i]; future=c[i+4]
                ret=(future/entry-1)*100
                if abs(ret)<.10: continue
                features={"rsi":rsi,"ema20DistancePct":(entry/e20[i]-1)*100,
                          "ema50DistancePct":(entry/e50[i]-1)*100,
                          "macd":m[i],"macdSignal":ms[i],
                          "volumeRatio":v[i]/avgv if avgv else 0,
                          "changePct":(entry/c[i-1]-1)*100}
                ts=datetime.fromtimestamp(int(raw[i][0])/1000,timezone.utc).isoformat()
                records.append({"id":f"HIST|{symbol}|{ts}","createdAt":ts,"symbol":symbol,"interval":"1h",
                                "entryPrice":entry,"signal":"HISTORICAL","features":features,
                                "outcomes":{"4h":{"closePrice":future,"returnPct":ret,
                                "directionCorrect":None}}})
            print(f"{symbol}: {len(raw)} mum")
        except Exception as e: errors.append({"symbol":symbol,"error":str(e)[:200]})
    records.sort(key=lambda x:x["createdAt"])
    data={"version":1,"provider":"Binance public historical 1h candles","periodDays":DAYS,
          "generatedAt":datetime.now(timezone.utc).isoformat(),"symbols":SYMBOLS,
          "recordCount":len(records),"errors":errors,"records":records}
    with open(OUT,"w",encoding="utf-8") as f: json.dump(data,f,ensure_ascii=False,separators=(",",":"))
    print(f"Tarihsel veri seti: {len(records)} etiketli örnek, {len(errors)} sembol hatası")

if __name__=="__main__": main()
