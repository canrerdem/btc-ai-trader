#!/usr/bin/env python3
"""Tontik outcome journal: records signals and labels their forward outcomes."""
import json
import os
from datetime import datetime, timezone
from urllib.request import Request, urlopen

REPORT = "tontik-report.json"
JOURNAL = "tontik-learning.json"
HORIZONS = (1, 4, 24)
MAX_RECORDS = 5000
BASE = "https://data-api.binance.vision/api/v3/klines"

def read_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return default

def get_future_close(symbol, target_ms, now_ms):
    url = f"{BASE}?symbol={symbol}&interval=1h&startTime={target_ms}&limit=2"
    req = Request(url, headers={"User-Agent": "Tontik-Learning-Journal/1.0"})
    with urlopen(req, timeout=20) as res:
        rows = json.loads(res.read().decode())
    for row in rows:
        open_ms, close_ms = int(row[0]), int(row[6])
        if open_ms >= target_ms and close_ms <= now_ms:
            return float(row[4]), open_ms
    return None, None

def main():
    report = read_json(REPORT, {})
    journal = read_json(JOURNAL, {"version": 1, "records": []})
    records = journal.get("records", [])
    known = {r.get("id") for r in records}
    generated = report.get("generatedAt")
    if generated:
        for item in report.get("results", []):
            symbol = item.get("symbol")
            interval = item.get("interval")
            price = item.get("price")
            if not symbol or not interval or not price:
                continue
            rid = f"{generated}|{symbol}|{interval}"
            if rid in known:
                continue
            records.append({
                "id": rid, "createdAt": generated, "symbol": symbol,
                "interval": interval, "entryPrice": float(price),
                "signal": item.get("signal", "BEKLE"),
                "score": item.get("score"),
                "features": {
                    "rsi": item.get("rsi"),
                    "ema20DistancePct": ((float(price) / float(item["ema20"])) - 1) * 100 if item.get("ema20") else None,
                    "ema50DistancePct": ((float(price) / float(item["ema50"])) - 1) * 100 if item.get("ema50") else None,
                    "macd": item.get("macd"),
                    "macdSignal": item.get("macdSignal"),
                    "volumeRatio": item.get("volumeRatio"),
                    "changePct": item.get("changePct")
                },
                "outcomes": {}
            })
    now_ms = int(datetime.now(timezone.utc).timestamp() * 1000)
    completed = 0
    for record in records:
        try:
            created_ms = int(datetime.fromisoformat(record["createdAt"].replace("Z", "+00:00")).timestamp() * 1000)
        except (KeyError, ValueError):
            continue
        for hours in HORIZONS:
            key = f"{hours}h"
            if key in record["outcomes"] or now_ms < created_ms + hours * 3600000:
                continue
            try:
                close, candle_ms = get_future_close(record["symbol"], created_ms + hours * 3600000, now_ms)
                if close is None:
                    continue
                ret = (close / record["entryPrice"] - 1) * 100
                record["outcomes"][key] = {
                    "closePrice": close, "closeTime": datetime.fromtimestamp(candle_ms / 1000, timezone.utc).isoformat(),
                    "returnPct": round(ret, 6),
                    "directionCorrect": (ret > 0 if record["signal"] == "ALIM İZLE" else ret < 0 if record["signal"] == "SATIŞ İZLE" else None)
                }
                completed += 1
            except Exception as exc:
                record.setdefault("labelErrors", {})[key] = str(exc)[:180]
    records = records[-MAX_RECORDS:]
    labeled = {f"{h}h": sum(1 for r in records if f"{h}h" in r.get("outcomes", {})) for h in HORIZONS}
    journal = {
        "version": 1,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "description": "Ham sinyal özellikleri ve gerçekleşen ileri dönem getirileri. Tek başına başarı garantisi veya eğitim sonucu değildir.",
        "recordCount": len(records),
        "labeledCount": labeled,
        "records": records
    }
    with open(JOURNAL, "w", encoding="utf-8") as f:
        json.dump(journal, f, ensure_ascii=False, indent=2)
    print(f"Öğrenme günlüğü: {len(records)} kayıt, {completed} yeni sonuç etiketi; etiketler: {labeled}")

if __name__ == "__main__":
    main()
