#!/usr/bin/env python3
"""Scheduled, long-only BTCUSDT spot walk-forward validation. No order execution."""
import argparse, itertools, json, math, os, time
from datetime import datetime, timezone
from urllib.request import Request, urlopen

BASE = "https://data-api.binance.vision/api/v3/klines"
FEE_AND_SLIPPAGE = 0.003  # round-trip estimate: 0.30% of notional
RISK_FRACTION = 0.005     # risk 0.50% of equity at the initial stop
MAX_NOTIONAL = 1.0        # spot only; no leverage
INTERVAL_MS = {"15m": 900_000, "1h": 3_600_000, "4h": 14_400_000}

def fetch_klines(interval, days):
    end_ms = int(time.time() * 1000)
    start_ms = end_ms - days * 86_400_000
    cursor, raw = start_ms, []
    while cursor < end_ms:
        url = f"{BASE}?symbol=BTCUSDT&interval={interval}&startTime={cursor}&endTime={end_ms}&limit=1000"
        req = Request(url, headers={"User-Agent": "market-ai-radar-validation/1.0"})
        with urlopen(req, timeout=30) as response:
            page = json.loads(response.read().decode("utf-8"))
        if not isinstance(page, list) or not page:
            break
        raw.extend(page)
        cursor = int(page[-1][0]) + 1
        if len(page) < 1000:
            break
        time.sleep(0.12)
    now = int(time.time() * 1000)
    # Exclude the still-forming candle to prevent look-ahead from an unfinished bar.
    return [{"t": int(x[0]), "ct": int(x[6]), "o": float(x[1]), "h": float(x[2]),
             "l": float(x[3]), "c": float(x[4]), "v": float(x[5])}
            for x in raw if int(x[6]) <= now]

def ema(values, period):
    alpha = 2.0 / (period + 1.0)
    out = []
    for i, value in enumerate(values):
        out.append(value if i == 0 else alpha * value + (1-alpha) * out[-1])
    return out

def rsi(values, index, period=14):
    gains = losses = 0.0
    for j in range(index-period+1, index+1):
        delta = values[j] - values[j-1]
        if delta > 0: gains += delta
        else: losses -= delta
    if losses == 0: return 100.0
    return 100.0 - 100.0 / (1.0 + gains/losses)

def true_atr(bars, index, period=14):
    total = 0.0
    for j in range(index-period+1, index+1):
        prev = bars[j-1]["c"]
        total += max(bars[j]["h"]-bars[j]["l"], abs(bars[j]["h"]-prev), abs(bars[j]["l"]-prev))
    return total / period

def indicators(bars):
    closes = [x["c"] for x in bars]
    e20, e50 = ema(closes, 20), ema(closes, 50)
    m12, m26 = ema(closes, 12), ema(closes, 26)
    macd_line = [a-b for a,b in zip(m12,m26)]
    return {"close": closes, "e20": e20, "e50": e50,
            "macd": macd_line, "signal": ema(macd_line,9)}

def entry_signal(bars, i, ind):
    close = bars[i]["c"]
    long_score = short_score = 0
    if close > ind["e20"][i]: long_score += 1
    else: short_score += 1
    if ind["e20"][i] > ind["e50"][i]: long_score += 1
    else: short_score += 1
    if ind["macd"][i] > ind["signal"][i]: long_score += 1
    else: short_score += 1
    strength = rsi(ind["close"], i)
    if 52 < strength < 70: long_score += 1
    elif 30 < strength < 48: short_score += 1
    vol_window = [bars[j]["v"] for j in range(max(0,i-20),i) if bars[j]["v"] > 0]
    avg_vol = sum(vol_window)/len(vol_window) if vol_window else 0
    if avg_vol and bars[i]["v"] > avg_vol*1.2:
        if close > bars[i-1]["c"]: long_score += 1
        else: short_score += 1
    return 1 if long_score-short_score >= 2 else 0

def htf_is_bullish(htf, htf_ema, close_time, period):
    lo, hi, best = 0, len(htf)-1, -1
    while lo <= hi:
        mid = (lo+hi)//2
        if htf[mid]["ct"] <= close_time:
            best = mid
            lo = mid+1
        else:
            hi = mid-1
    return best >= period and htf[best]["c"] > htf_ema[best]

def simulate(bars, htf, lower_ind, htf_emas, start, end, params):
    equity = peak = 1.0
    max_dd = 0.0
    trades = []
    last_exit = start-1
    trend_period = params["trend_ema"]
    for i in range(max(55,start), min(end,len(bars)-2)):
        if i <= last_exit: continue
        if not entry_signal(bars,i,lower_ind): continue
        if not htf_is_bullish(htf,htf_emas[trend_period],bars[i]["ct"],trend_period): continue
        atr = true_atr(bars,i)
        entry = bars[i+1]["o"]
        if not math.isfinite(atr) or atr <= 0 or entry <= 0: continue
        stop_distance = atr * params["stop_atr"]
        stop = entry-stop_distance
        target = entry+atr*params["target_atr"]
        stop_pct = stop_distance/entry
        position_fraction = min(MAX_NOTIONAL, RISK_FRACTION/max(stop_pct,1e-9))
        exit_price, reason = entry, "time"
        exit_index = min(i+1+params["max_hold"], min(end,len(bars)-1))
        for j in range(i+1,exit_index+1):
            candle = bars[j]
            hit_stop = candle["l"] <= stop
            hit_target = candle["h"] >= target
            if hit_stop:  # conservative if both stop and target are touched in one candle
                exit_price = min(candle["o"],stop) if candle["o"] < stop else stop
                reason, exit_index = "stop", j
                break
            if hit_target:
                exit_price = max(candle["o"],target) if candle["o"] > target else target
                reason, exit_index = "target", j
                break
            exit_price = candle["c"]
        gross_return = (exit_price-entry)/entry
        net_equity_return = position_fraction*(gross_return-FEE_AND_SLIPPAGE)
        equity *= max(0.000001,1.0+net_equity_return)
        peak = max(peak,equity)
        max_dd = max(max_dd,(peak-equity)/peak)
        trades.append({"net_pct":net_equity_return*100,"reason":reason,"position_pct":position_fraction*100})
        last_exit = exit_index
    wins = [t for t in trades if t["net_pct"] > 0]
    losses = [t for t in trades if t["net_pct"] <= 0]
    gross_win = sum(t["net_pct"] for t in wins)
    gross_loss = abs(sum(t["net_pct"] for t in losses))
    return {"trades":len(trades),"win_rate":len(wins)/len(trades)*100 if trades else 0.0,
            "net_return":(equity-1)*100,"max_drawdown":max_dd*100,
            "expectancy":sum(t["net_pct"] for t in trades)/len(trades) if trades else 0.0,
            "profit_factor":gross_win/gross_loss if gross_loss else (None if not gross_win else 999.0),
            "stops":sum(t["reason"]=="stop" for t in trades),
            "targets":sum(t["reason"]=="target" for t in trades)}

def run_interval(interval, days):
    lower = fetch_klines(interval,days)
    htf = fetch_klines("4h",days+30)
    if len(lower)<300 or len(htf)<100:
        raise RuntimeError(f"{interval}: insufficient candles ({len(lower)} lower, {len(htf)} 4h)")
    lower_ind = indicators(lower)
    htf_emas = {p:ema([x["c"] for x in htf],p) for p in (50,100,150)}
    split = int(len(lower)*0.70)
    grid = [dict(trend_ema=trend,stop_atr=stop,target_atr=target,max_hold=hold)
            for trend,stop,target,hold in itertools.product((50,100,150),(1.2,1.5,1.8),(1.8,2.2,2.6),(12,24,36))]
    results = []
    for params in grid:
        train = simulate(lower,htf,lower_ind,htf_emas,55,split,params)
        if train["trades"] < 12: continue
        # Penalize drawdown and low sample counts; tune only on the training segment.
        objective = train["net_return"] - 0.35*train["max_drawdown"] + min(train["trades"],60)*0.015
        results.append((objective,params,train))
    if not results:
        chosen = dict(trend_ema=50,stop_atr=1.5,target_atr=2.2,max_hold=24)
        train = simulate(lower,htf,lower_ind,htf_emas,55,split,chosen)
        selected_on_train = False
    else:
        results.sort(key=lambda x:x[0],reverse=True)
        _,chosen,train = results[0]
        selected_on_train = True
    out_sample = simulate(lower,htf,lower_ind,htf_emas,split,len(lower)-1,chosen)
    return {"interval":interval,"candles":len(lower),"htf_candles":len(htf),
            "train_fraction":70,"train":train,"out_of_sample":out_sample,
            "parameters":chosen,"selected_on_train":selected_on_train,
            "grid_candidates_with_12plus_train_trades":len(results),
            "oos_sample_sufficient":out_sample["trades"]>=10}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--days",type=int,default=180)
    args=parser.parse_args()
    report={"generated_at":datetime.now(timezone.utc).isoformat(),"symbol":"BTCUSDT",
            "market":"Binance Spot, long-only, no leverage","lookback_days":args.days,
            "cost_assumption_round_trip_pct":0.30,"risk_per_trade_pct":0.50,
            "max_notional_pct":100,"method":"70/30 chronological walk-forward; parameters selected on training only; unfinished candles excluded; stop-first on same-candle stop/target; no overlapping trades.",
            "results":[]}
    errors=[]
    for interval in ("15m","1h"):
        try: report["results"].append(run_interval(interval,args.days))
        except Exception as exc: errors.append({"interval":interval,"error":str(exc)})
    report["errors"]=errors
    os.makedirs("reports",exist_ok=True)
    with open("reports/latest.json","w",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2)
    print(json.dumps(report,ensure_ascii=False,indent=2))
    if not report["results"]: raise SystemExit("No interval completed successfully")

if __name__=="__main__": main()
