# MARKET AI RADAR

Çoklu piyasa PWA prototipi. Piyasa menüsünde kripto, forex, altın/gümüş, TL pariteleri, endeksler, hisseler ve emtialar bulunur. Kripto OHLCV Binance Spot üzerinden alınır. Diğer enstrümanların mum ve kotasyon verileri için kullanıcının Twelve Data API anahtarı gerekir. Hisse temel metrikleri için isteğe bağlı Finnhub anahtarı gerekir. Haberler seçili varlık grubuna göre Google News RSS üzerinden getirilir ve tarayıcı çeviri servisiyle Türkçeleştirilir.

## API anahtarları
Uygulamada Veri Sağlayıcı Ayarları bölümüne Twelve Data ve isteğe bağlı Finnhub anahtarlarını gir. Anahtarlar yalnızca cihazdaki localStorage alanında tutulur; ancak tarayıcıdan API'ye gönderildiği için tamamen gizli değildir. Ücretsiz planlarda sembol, çağrı, gecikme ve kullanım sınırları vardır.

## Sinyal sınırları
Sinyal motoru RSI, MACD, EMA20/50 ve mevcutsa hacim kıyaslamasını puanlar. Bu sürüm AI tahmin modeli değildir; haberleri/temel verileri henüz sinyal puanına katmaz. Forex hacmi merkezi borsa hacmi değildir; bazı sağlayıcılar tick hacmi sunar. Altın, döviz ve endekslerde şirket bilançosu bulunmaz. Otomatik emir gönderilmez. Giriş/stop/hedefler ATR tabanlı referans seviyeleridir.

GitHub Pages: https://canrerdem.github.io/btc-ai-trader/