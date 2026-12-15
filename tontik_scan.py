#!/usr/bin/env python3
"""Tontik scheduled market scanner. Public Binance market data only."""
import json, math, time, os
from datetime import datetime, timezone
from urllib.request import Request, urlopen

SYMBOLS = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT"]
INTERVALS = ["1h", "4h"]

def get_klines(symbol, interval):
    url = f"https://data-api.binance.vision/api/v3/klines?symbol={symbol}&interval={interval}&limit=120"
    req = Request(url, headers={"User-Agent": "Tontik-Market-Scanner/1.0"})
    with urlopen(req, timeout=20) as res:
        return json.loads(res.read().decode())

def ema(values, period):
    k = 2 / (period + 1)
    out = []
    for v in values:
        out.append(v * k + (out[-1] * (1-k) if out else v))
    return out

def rsi(values, period=14):
    changes = [values[i] - values[i-1] for i in range(1, len(values))]
    gains = [max(x, 0) for x in changes[-period:]]
    losses = [max(-x, 0) for x in changes[-period:]]
    avg_gain = sum(gains) / period
    avg_loss = sum(losses) / period
    if avg_loss == 0:
        return 100.0
    return 100 - 100 / (1 + avg_gain / avg_loss)

def analyze(symbol, interval):
    raw = get_klines(symbol, interval)
    if len(raw) < 61: raise RuntimeError("Yeterli mum verisi yok")
    raw = raw[:-1]  # yalnızca kapanmış mumları kullan
    closes = [float(x[4]) for x in raw]
    volumes = [float(x[5]) for x in raw]
    e20, e50 = ema(closes, 20), ema(closes, 50)
    fast, slow = ema(closes, 12), ema(closes, 26)
    macd_line = [a-b for a,b in zip(fast, slow)]
    signal_line = ema(macd_line, 9)
    rv = rsi(closes)
    price = closes[-1]
    score = 0
    reasons = []
    if price > e20[-1]:
        score += 1; reasons.append("Fiyat EMA20 üzerinde")
    else:
        score -= 1; reasons.append("Fiyat EMA20 altında")
    if e20[-1] > e50[-1]:
        score += 1; reasons.append("EMA20, EMA50 üzerinde")
    else:
        score -= 1; reasons.append("EMA20, EMA50 altında")
    if macd_line[-1] > signal_line[-1]:
        score += 1; reasons.append("MACD sinyal çizgisinin üzerinde")
    else:
        score -= 1; reasons.append("MACD sinyal çizgisinin altında")
    if 52 < rv < 70:
        score += 1; reasons.append("RSI pozitif bölgede")
    elif 30 < rv < 48:
        score -= 1; reasons.append("RSI negatif bölgede")
    avg_volume = sum(volumes[-21:-1]) / max(1, len(volumes[-21:-1]))
    volume_ratio = volumes[-1] / avg_volume if avg_volume else None
    if volume_ratio and volume_ratio > 1.2:
        score += 1 if closes[-1] > closes[-2] else -1
        reasons.append("Hacim son 20 mum ortalamasının üzerinde")
    side = "ALIM İZLE" if score >= 2 else "SATIŞ İZLE" if score <= -2 else "BEKLE"
    strength = min(90, 50 + abs(score) * 10)
    return {
        "symbol": symbol, "interval": interval, "price": price,
        "changePct": (closes[-1] / closes[-2] - 1) * 100,
        "rsi": round(rv, 2), "ema20": round(e20[-1], 8),
        "ema50": round(e50[-1], 8), "macd": round(macd_line[-1], 8),
        "macdSignal": round(signal_line[-1], 8),
        "volumeRatio": round(volume_ratio, 2) if volume_ratio else None,
        "atrPct": round((sum(float(raw[i][2])-float(raw[i][3]) for i in range(-14,0))/14)/price*100, 4),
        "volatilityPct": round((max(float(x[2]) for x in raw[-20:])-min(float(x[3]) for x in raw[-20:]))/price*100, 4),
        "signal": side, "score": strength, "reasons": reasons
    }

def main():
    results, errors = [], []
    for symbol in SYMBOLS:
        for interval in INTERVALS:
            try:
                results.append(analyze(symbol, interval))
                time.sleep(0.15)
            except Exception as exc:
                errors.append({"symbol": symbol, "interval": interval, "error": str(exc)})
    report = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "provider": "Binance public market data",
        "intervalHours": 1,\n        "modelActive": False,
        "results": results,
        "errors": errors,
        "disclaimer": "Teknik koşul taramasıdır; yatırım tavsiyesi, kesin tahmin veya emir değildir."
    }
    with open("tontik-report.json", "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(f"Rapor oluşturuldu: {len(results)} analiz, {len(errors)} hata")

if __name__ == "__main__":
    main()
