const $=id=>document.getElementById(id),fmt=(n,d=5)=>Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:d});
const lists={crypto:[['BTCUSDT','Bitcoin'],['ETHUSDT','Ethereum'],['BNBUSDT','BNB'],['SOLUSDT','Solana'],['XRPUSDT','XRP'],['ADAUSDT','Cardano'],['DOGEUSDT','Dogecoin'],['AVAXUSDT','Avalanche'],['LINKUSDT','Chainlink'],['TONUSDT','Toncoin']],forex:[['EUR/USD','EUR/USD'],['GBP/USD','GBP/USD'],['USD/JPY','USD/JPY'],['USD/CHF','USD/CHF'],['AUD/USD','AUD/USD'],['USD/CAD','USD/CAD'],['NZD/USD','NZD/USD'],['EUR/GBP','EUR/GBP'],['EUR/JPY','EUR/JPY']],metals:[['XAU/USD','Altın · XAU/USD'],['XAG/USD','Gümüş · XAG/USD']],turkey:[['USD/TRY','Dolar/TL'],['EUR/TRY','Euro/TL'],['GBP/TRY','Sterlin/TL']],indices:[['SPX','S&P 500'],['NDX','Nasdaq 100'],['DJI','Dow Jones'],['DAX','DAX'],['FTSE','FTSE 100']],stocks:[['AAPL','Apple'],['MSFT','Microsoft'],['NVDA','Nvidia'],['GOOGL','Alphabet'],['AMZN','Amazon'],['TSLA','Tesla'],['META','Meta']],commodities:[['WTI/USD','WTI Petrol'],['BRENT/USD','Brent Petrol'],['NATGAS/USD','Doğalgaz']]};
let market='crypto',symbol='BTCUSDT',tf='15min',bars=[],chart,series,lastSignal='',tdkey=localStorage.getItem('tdkey')||'',fhkey=localStorage.getItem('fhkey')||'',busy=false,refreshQueued=false,marketRequestId=0,newsRequestId=0,fundamentalsRequestId=0;$('tdkey').value=tdkey;$('fhkey').value=fhkey;
const KEY_DB='market-ai-radar-settings',KEY_STORE='api';
function openKeyDB(){return new Promise((resolve,reject)=>{if(!('indexedDB'in window)){reject(Error('IndexedDB desteklenmiyor'));return}let q=indexedDB.open(KEY_DB,1);q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains(KEY_STORE))q.result.createObjectStore(KEY_STORE)};q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)})}
async function restoreApiKeys(){try{let db=await openKeyDB(),tx=db.transaction(KEY_STORE,'readonly'),store=tx.objectStore(KEY_STORE);let a=await new Promise((resolve,reject)=>{let q=store.get('tdkey');q.onsuccess=()=>resolve(q.result||'');q.onerror=()=>reject(q.error)}),b=await new Promise((resolve,reject)=>{let q=store.get('fhkey');q.onsuccess=()=>resolve(q.result||'');q.onerror=()=>reject(q.error)});if(a)tdkey=a;if(b)fhkey=b;db.close()}catch(e){console.warn('Yedek API kayıt alanı okunamadı:',e)}$('tdkey').value=tdkey;$('fhkey').value=fhkey}
async function persistApiKeys(){tdkey=$('tdkey').value.trim();fhkey=$('fhkey').value.trim();localStorage.setItem('tdkey',tdkey);localStorage.setItem('fhkey',fhkey);let db=await openKeyDB();await new Promise((resolve,reject)=>{let tx=db.transaction(KEY_STORE,'readwrite'),st=tx.objectStore(KEY_STORE);st.put(tdkey,'tdkey');st.put(fhkey,'fhkey');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});db.close();try{if(navigator.storage?.persist)await navigator.storage.persist()}catch{};}
function fillSymbols(){let a=lists[market];$('symbol').innerHTML=a.map(([v,n])=>'<option value="'+v+'">'+n+'</option>').join('');symbol=a[0][0];$('instrumentLabel').textContent=a[0][1]+' · '+market.toUpperCase();refresh();startLiveStream()}
function selectRecommendedInstrument(x){
 const marketMap={'Kripto':'crypto','Forex / metal / hisse':x.symbol==='XAU/USD'?'metals':x.symbol==='AAPL'?'stocks':'forex'};
 market=marketMap[x.market]||'crypto';
 $('market').value=market;
 $('symbol').innerHTML=lists[market].map(([v,n])=>'<option value="'+v+'">'+n+'</option>').join('');
 symbol=x.symbol;
 $('symbol').value=symbol;
 const opt=[...$('symbol').options].find(o=>o.value===symbol);
 $('instrumentLabel').textContent=(opt?opt.textContent:x.name)+' · '+market.toUpperCase();
 lastSignal='';
 refresh();
 startLiveStream();
 loadNews();
 fundamentals();
 $('recommendationDetail').hidden=true;
 window.runMarketBacktest?.();
 window.refreshAutoValidation?.();
 window.scrollTo({top:0,behavior:'smooth'});
}
window.selectRecommendedInstrument=selectRecommendedInstrument;window.getSelectedMarketInstrument=()=>({market,symbol});
function ema(a,p){let k=2/(p+1),o=[];a.forEach((v,i)=>o.push(i?v*k+o[i-1]*(1-k):v));return o}function rsi(a,p=14){let g=0,l=0;for(let i=a.length-p;i<a.length;i++){let d=a[i]-a[i-1];d>0?g+=d:l-=d}return l===0?100:100-100/(1+g/l)}function macd(a){let x=ema(a,12),y=ema(a,26),m=a.map((v,i)=>x[i]-y[i]),s=ema(m,9);return[m.at(-1),s.at(-1)]}
function init(){if(!window.LightweightCharts)return;chart=LightweightCharts.createChart($('chart'),{width:$('chart').clientWidth,height:270,layout:{background:{color:'transparent'},textColor:'#9aa8bf'},grid:{vertLines:{color:'#1b2940'},horzLines:{color:'#1b2940'}},timeScale:{timeVisible:true}});series=chart.addCandlestickSeries({upColor:'#25d695',downColor:'#ff647c',borderUpColor:'#25d695',borderDownColor:'#ff647c',wickUpColor:'#25d695',wickDownColor:'#ff647c'});addEventListener('resize',()=>chart.applyOptions({width:$('chart').clientWidth}))}
async function getYahooMetal(symbolArg,tfArg='15min'){const y=symbolArg==='XAU/USD'?'XAUUSD=X':'XAGUSD=X',iv=tfArg==='15min'?'15m':tfArg==='1h'?'1h':tfArg==='4h'?'1h':'1d',range=tfArg==='1day'?'1y':'5d',u='https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(y)+'?range='+range+'&interval='+iv+'&includePrePost=true';const r=await fetch(u,{cache:'no-store'});if(!r.ok)throw Error('Yedek metal servisi HTTP '+r.status);const j=await r.json(),z=j.chart?.result?.[0];if(!z)throw Error(j.chart?.error?.description||'Yedek metal kaynağında veri yok');const q=z.indicators?.quote?.[0],ts=z.timestamp||[],out=ts.map((t,i)=>({time:t,open:+q.open[i],high:+q.high[i],low:+q.low[i],close:+q.close[i],volume:q.volume?.[i]??null})).filter(x=>[x.time,x.open,x.high,x.low,x.close].every(Number.isFinite));if(!out.length)throw Error('Yedek metal kaynağı boş mum döndürdü');return out}
async function getBars(marketArg=market,symbolArg=symbol,tfArg=tf){if(marketArg==='crypto'){let interval=tfArg==='15min'?'15m':tfArg==='1h'?'1h':tfArg==='4h'?'4h':'1d';let r=await fetch('https://data-api.binance.vision/api/v3/klines?symbol='+encodeURIComponent(symbolArg)+'&interval='+interval+'&limit=220');if(!r.ok)throw Error('Binance mum verisi alınamadı (HTTP '+r.status+')');let data=await r.json();if(!Array.isArray(data))throw Error(data.msg||'Binance mum verisi geçersiz');return data.map(x=>({time:x[0]/1000,open:+x[1],high:+x[2],low:+x[3],close:+x[4],volume:+x[5]}))}
if(marketArg==='metals'&&!tdkey)return getYahooMetal(symbolArg,tfArg);try{if(!tdkey)throw Error('Twelve Data API anahtarı girilmemiş.');let interval=tfArg==='15min'?'15min':tfArg==='1h'?'1h':tfArg==='4h'?'4h':'1day';let u='https://api.twelvedata.com/time_series?symbol='+encodeURIComponent(symbolArg)+'&interval='+interval+'&outputsize=220&timezone=UTC&apikey='+encodeURIComponent(tdkey);let r=await fetch(u,{cache:'no-store'});if(!r.ok)throw Error('Twelve Data HTTP '+r.status);let d=await r.json();if(d.status==='error'||!Array.isArray(d.values))throw Error(d.message||d.code||'Twelve Data mum verisi alınamadı');let rows=d.values.slice().reverse().map(x=>({time:Math.floor(new Date(x.datetime.endsWith('Z')?x.datetime:x.datetime.replace(' ','T')+'Z').getTime()/1000),open:+x.open,high:+x.high,low:+x.low,close:+x.close,volume:x.volume==null?null:+x.volume})).filter(x=>Number.isFinite(x.time)&&Number.isFinite(x.close));if(rows.length<20)throw Error('Twelve Data yeterli mum döndürmedi');return rows}catch(e){if(marketArg==='metals'){console.warn('Twelve Data metal mumları başarısız, yedek kaynak deneniyor:',e);return getYahooMetal(symbolArg,tfArg)}throw e}}
async function getQuote(marketArg=market,symbolArg=symbol){if(marketArg==='crypto'){let r=await fetch('https://data-api.binance.vision/api/v3/ticker/24hr?symbol='+encodeURIComponent(symbolArg));if(!r.ok)throw Error('Binance fiyat servisi HTTP '+r.status);let d=await r.json();return{price:+d.lastPrice,change:+d.priceChangePercent,high:+d.highPrice,low:+d.lowPrice}}if(marketArg==='metals'){if(!tdkey)throw Error('Canlı altın/gümüş verisi için Twelve Data API anahtarı gerekli.');const base='https://api.twelvedata.com/';let r=await fetch(base+'quote?symbol='+encodeURIComponent(symbolArg)+'&apikey='+encodeURIComponent(tdkey),{cache:'no-store'});if(!r.ok)throw Error('Twelve Data HTTP '+r.status);let d=await r.json(),price=Number(d.close||d.price);if(d.status==='error'||!Number.isFinite(price)||price<=0)throw Error('Twelve Data metal fiyatı: '+(d.message||d.code||'fiyat alınamadı'));return{price,change:Number(d.percent_change),high:Number(d.high),low:Number(d.low)}}if(!tdkey)throw Error('Geleneksel piyasa verileri için Twelve Data API anahtarı eksik.');const base='https://api.twelvedata.com/';let suffix='&apikey='+encodeURIComponent(tdkey);let r=await fetch(base+'quote?symbol='+encodeURIComponent(symbolArg)+suffix,{cache:'no-store'});if(!r.ok)throw Error('Twelve Data fiyat servisi HTTP '+r.status);let d=await r.json();let price=Number(d.close);if(d.status==='error'||!Number.isFinite(price)||price<=0){let pr=await fetch(base+'price?symbol='+encodeURIComponent(symbolArg)+suffix,{cache:'no-store'});if(!pr.ok)throw Error('Twelve Data fiyat yedeği HTTP '+pr.status);let pd=await pr.json();price=Number(pd.price);if(pd.status==='error'||!Number.isFinite(price)||price<=0)throw Error('Twelve Data: '+(d.message||pd.message||'Fiyat alınamadı.'));return{price,change:NaN,high:NaN,low:NaN}}return{price,change:Number(d.percent_change),high:Number(d.high),low:Number(d.low)}}
let liveSocket=null,liveReconnect=null,liveSocketKey='',liveHeartbeat=null,liveTickAt=0,liveDayVolume=null;
let liveProvider='',liveSubscribedSymbol='',liveWatchdog=null;
function stopLiveStream(){
 if(liveReconnect){clearTimeout(liveReconnect);liveReconnect=null}
 if(liveHeartbeat){clearInterval(liveHeartbeat);liveHeartbeat=null}
 if(liveWatchdog){clearTimeout(liveWatchdog);liveWatchdog=null}
 if(liveSocket){liveSocket.onclose=null;try{liveSocket.close()}catch{}liveSocket=null}
 liveSocketKey='';liveTickAt=0;liveDayVolume=null;liveProvider='';liveSubscribedSymbol='';
}
function applyLiveTick(d,key){
 if(liveSocketKey!==key||!d||d.event!=='price')return;
 const incoming=String(d.symbol||'').toUpperCase(),expected=String(symbol).toUpperCase();
 if(incoming!==expected)return;
 const px=Number(d.price),stamp=Number(d.timestamp)||Date.now()/1000;
 if(!Number.isFinite(px)||px<=0)return;
 liveTickAt=Date.now();
 if(Number.isFinite(Number(d.day_volume)))liveDayVolume=Number(d.day_volume);
 $('price').textContent=fmt(px,5);
 $('updated').textContent='Canlı tik · '+new Date(stamp*1000).toLocaleTimeString('tr-TR');
 $('connection').textContent='CANLI AKIŞ · Twelve Data · '+symbol;
 const bid=Number(d.bid),ask=Number(d.ask);
 $('change').textContent='Anlık fiyat'+(Number.isFinite(bid)&&bid>0?' · Alış '+fmt(bid,5):'')+(Number.isFinite(ask)&&ask>0?' · Satış '+fmt(ask,5):'')+(liveDayVolume!==null?' · Günlük hacim '+fmt(liveDayVolume,0):'');
 const secs=tf==='15min'?900:tf==='1h'?3600:tf==='4h'?14400:86400,slot=Math.floor(stamp/secs)*secs,last=bars.at(-1);
 if(last&&last.time===slot){last.high=Math.max(last.high,px);last.low=Math.min(last.low,px);last.close=px;if(liveDayVolume!==null)last.volume=liveDayVolume}
 else if(!last||slot>last.time){bars.push({time:slot,open:last?last.close:px,high:px,low:px,close:px,volume:liveDayVolume});if(bars.length>220)bars=bars.slice(-220)}
 const cur=bars.at(-1);
 if(cur&&cur.time===slot){series?.update({time:cur.time,open:cur.open,high:cur.high,low:cur.low,close:cur.close});analyze()}
}
function startLiveStream(){
 if(!('WebSocket'in window)){$('connection').textContent='Bu tarayıcı canlı bağlantıyı desteklemiyor';return}
 if(market==='crypto'){
  const key='binance|'+symbol.toLowerCase()+'|'+tf;
  // Aynı sembol ve zaman dilimi için zaten açık/bağlanıyor olan soketi tekrar açma.
  if(liveProvider==='binance'&&liveSocketKey===key&&liveSocket&&(liveSocket.readyState===WebSocket.OPEN||liveSocket.readyState===WebSocket.CONNECTING))return;
  if(liveProvider!=='binance'||!liveSocket||liveSocket.readyState===WebSocket.CLOSED){
   stopLiveStream();liveProvider='binance';liveSocketKey=key;
  }else{
   if(liveSocket.readyState===WebSocket.OPEN&&liveSocketKey!==key){stopLiveStream();liveProvider='binance';liveSocketKey=key}
   else if(liveSocket.readyState===WebSocket.CONNECTING){stopLiveStream();liveProvider='binance';liveSocketKey=key}
  }
  const iv=tf==='15min'?'15m':tf==='1h'?'1h':tf==='4h'?'4h':'1d';
  const url='wss://stream.binance.com:9443/stream?streams='+encodeURIComponent(symbol.toLowerCase()+'@ticker')+'/'+encodeURIComponent(symbol.toLowerCase()+'@kline_'+iv);
  let retry=1500;
  const connect=()=>{if(liveSocketKey!==key)return;try{liveSocket=new WebSocket(url)}catch(e){$('connection').textContent='Binance canlı bağlantısı açılamadı';return}
   liveSocket.onopen=()=>{if(liveSocketKey===key){retry=1500;$('connection').textContent='BAĞLANDI · Binance · tik bekleniyor · '+symbol}};
   liveSocket.onmessage=ev=>{if(liveSocketKey!==key||market!=='crypto')return;try{const msg=JSON.parse(ev.data),d=msg.data;if(!d)return;if(d.e==='24hrTicker'){const px=+d.c,chg=+d.P;if(Number.isFinite(px))$('price').textContent=fmt(px,5);$('change').textContent='24s değişim: '+(Number.isFinite(chg)?chg.toFixed(2)+'%':'—')+' · Yüksek '+fmt(+d.h,5)+' · Düşük '+fmt(+d.l,5);$('change').style.color=chg>=0?'#25d695':'#ff647c';$('updated').textContent='Canlı tik · '+new Date(d.E||Date.now()).toLocaleTimeString('tr-TR');liveTickAt=Date.now()}else if(d.e==='kline'&&d.k){const k=d.k,candle={time:Math.floor(k.t/1000),open:+k.o,high:+k.h,low:+k.l,close:+k.c,volume:+k.v};if(bars.length&&bars.at(-1).time===candle.time)bars[bars.length-1]=candle;else bars.push(candle);if(bars.length>220)bars=bars.slice(-220);series?.update({time:candle.time,open:candle.open,high:candle.high,low:candle.low,close:candle.close});analyze();$('connection').textContent='CANLI AKIŞ · Binance · '+symbol;liveTickAt=Date.now()}}catch(e){console.warn('Binance canlı veri mesajı okunamadı',e)}};
   liveSocket.onerror=()=>{if(liveSocketKey===key)$('connection').textContent='Binance canlı bağlantısı yenileniyor…'};
   liveSocket.onclose=()=>{if(liveSocketKey!==key)return;$('connection').textContent='Binance akışı kesildi · yeniden bağlanıyor';liveReconnect=setTimeout(connect,retry);retry=Math.min(retry*2,30000)};
  };connect();return;
 }
 if(!tdkey){$('connection').textContent='Canlı altın/gümüş verisi için Twelve Data API anahtarı gerekli';return}
 const key='twelvedata|'+market+'|'+symbol;
 if(liveProvider==='twelvedata'&&liveSocket&&liveSocket.readyState===WebSocket.OPEN){
  if(liveSubscribedSymbol!==symbol){
   const previous=liveSubscribedSymbol;
   try{if(previous)liveSocket.send(JSON.stringify({action:'unsubscribe',params:{symbols:previous}}));liveSocket.send(JSON.stringify({action:'subscribe',params:{symbols:symbol}}));liveSubscribedSymbol=symbol;liveSocketKey=key;liveTickAt=0;$('connection').textContent='Twelve Data aboneliği değiştiriliyor · '+symbol}
   catch(e){$('connection').textContent='Abonelik değiştirilemedi: '+e.message}
  }else liveSocketKey=key;
  return;
 }
 if(liveProvider==='twelvedata'&&liveSocket&&liveSocket.readyState===WebSocket.CONNECTING){liveSocketKey=key;liveSubscribedSymbol=symbol;return}
 stopLiveStream();liveProvider='twelvedata';liveSocketKey=key;liveSubscribedSymbol=symbol;
 let retry=2000;
 const connect=()=>{if(liveProvider!=='twelvedata'||liveSocketKey!==key)return;try{liveSocket=new WebSocket('wss://ws.twelvedata.com/v1/quotes/price?apikey='+encodeURIComponent(tdkey))}catch(e){$('connection').textContent='Twelve Data canlı bağlantısı açılamadı: '+e.message;return}
  liveSocket.onopen=()=>{if(liveProvider!=='twelvedata')return;retry=2000;$('connection').textContent='Bağlandı · Twelve Data aboneliği isteniyor · '+symbol;liveSocket.send(JSON.stringify({action:'subscribe',params:{symbols:symbol}}));if(liveHeartbeat)clearInterval(liveHeartbeat);liveHeartbeat=setInterval(()=>{if(liveSocket?.readyState===WebSocket.OPEN)liveSocket.send(JSON.stringify({action:'heartbeat'}))},10000)};
  liveSocket.onmessage=ev=>{if(liveProvider!=='twelvedata')return;try{const d=JSON.parse(ev.data),wanted=String(liveSubscribedSymbol).toUpperCase(),successes=d.success||d.data?.success||[],fails=d.fails||d.data?.fails||[];
   if(d.event==='subscribe-status'||d.event==='status'||successes.length||fails.length){const ok=successes.some(x=>String(x.symbol||'').toUpperCase()===wanted),fail=fails.find(x=>String(x.symbol||'').toUpperCase()===wanted)||fails[0];if(ok){$('connection').textContent='CANLI ABONELİK ONAYLANDI · '+liveSubscribedSymbol+' · fiyat bekleniyor';if(liveWatchdog)clearTimeout(liveWatchdog);liveWatchdog=setTimeout(()=>{if(liveProvider==='twelvedata'&&liveTickAt===0)$('connection').textContent='Abonelik onaylandı ancak fiyat akışı gelmedi. Piyasa kapalı veya sembol/plan erişimi kısıtlı olabilir.'},20000)}if(fail)$('connection').textContent='CANLI VERİ REDDEDİLDİ · '+(fail.message||fail.code||fail.symbol||JSON.stringify(fail))+' · Twelve Data plan/sembol erişimini kontrol et';if(!ok&&!fail)$('connection').textContent='Twelve Data abonelik yanıtı: '+JSON.stringify(d).slice(0,180);return}
   if(d.event==='price'){if(String(d.symbol||'').toUpperCase()!==wanted)return;applyLiveTick(d,liveSocketKey);return}
   if(d.event==='error'||d.status==='error'||d.event==='error-status')$('connection').textContent='TWELVE DATA HATASI · '+(d.message||d.code||JSON.stringify(d).slice(0,180));
   else console.info('Twelve Data stream event',d);
  }catch(e){console.warn('Twelve Data WebSocket mesajı okunamadı',e)}};
  liveSocket.onerror=()=>{if(liveProvider==='twelvedata')$('connection').textContent='Twelve Data canlı bağlantı hatası · API anahtarı / plan / ağ kontrol edilmeli'};
  liveSocket.onclose=ev=>{if(liveProvider!=='twelvedata')return;if(liveHeartbeat){clearInterval(liveHeartbeat);liveHeartbeat=null}$('connection').textContent='Twelve Data akışı kesildi ('+ev.code+') · yeniden bağlanıyor';liveReconnect=setTimeout(connect,retry);retry=Math.min(retry*2,30000)};
 };connect();
}
function analyze(){if(bars.length<55)return;let c=bars.map(x=>x.close),p=c.at(-1),e20=ema(c,20).at(-1),e50=ema(c,50).at(-1),rv=rsi(c),[m,s]=macd(c),vol=bars.at(-1).volume,vs=bars.slice(-21,-1).map(x=>x.volume).filter(Number.isFinite),avg=vs.length?vs.reduce((a,b)=>a+b,0)/vs.length:null,L=0,S=0,why=[];if(p>e20){L++;why.push('Fiyat EMA20 üzerinde')}else{S++;why.push('Fiyat EMA20 altında')}if(e20>e50){L++;why.push('EMA20, EMA50 üzerinde')}else{S++;why.push('EMA20, EMA50 altında')}if(m>s){L++;why.push('MACD yukarı kesişimde')}else{S++;why.push('MACD aşağı kesişimde')}if(rv>52&&rv<70)L++;else if(rv<48&&rv>30)S++;if(avg&&vol!==null&&vol>avg*1.2){p>bars.at(-2).close?L++:S++;why.push('Hacim ortalamanın üzerinde')}let side=L-S>=2?'ALIM FIRSATI':S-L>=2?'SATIŞ FIRSATI':'BEKLE',strength=Math.min(95,Math.round(50+Math.abs(L-S)*12+Math.abs(rv-50)*.25)),atr=bars.slice(-14).reduce((a,x)=>a+x.high-x.low,0)/14,dir=side==='ALIM FIRSATI'?1:side==='SATIŞ FIRSATI'?-1:0;$('rsi').textContent=rv.toFixed(1);$('macd').textContent=m.toFixed(6);$('ema').textContent=fmt(e20,5)+' / '+fmt(e50,5);$('volume').textContent=vol===null?'Sağlayıcı hacmi yok':avg&&vol>avg*1.2?'Ort. üstü':'Normal';$('signal').className='signal '+(dir>0?'long':dir<0?'short':'');$('signal').querySelector('strong').textContent=side;$('score').textContent='Koşul puanı: '+strength+'/100 · ALIM '+L+' / SATIŞ '+S;$('bar').style.width=strength+'%';$('reason').textContent=why.join(' · ')+(dir===0?' · Yeterli teyit yok.':'');$('entry').textContent=dir?fmt(p,5):'—';$('stop').textContent=dir?fmt(p-dir*atr*1.5,5):'—';$('target').textContent=dir?fmt(p+dir*atr*2,5):'—';window.paperTradeSignal?.({market,symbol,side:dir>0?'AL':dir<0?'SAT':'BEKLE',price:p,stop:dir?p-dir*atr*1.5:null,target:dir?p+dir*atr*2:null,strength});const sample=bars.slice(-51,-1),hi=Math.max(...sample.map(x=>x.high)),lo=Math.min(...sample.map(x=>x.low)),cl=sample.at(-1)?.close,pivot=(hi+lo+cl)/3,r1=2*pivot-lo,s1=2*pivot-hi,r2=pivot+(hi-lo),s2=pivot-(hi-lo),fmtLevel=x=>fmt(x,5);if(sample.length>=20&&[hi,lo,cl,pivot].every(Number.isFinite)){$('resistance2').textContent=fmtLevel(r2);$('resistance1').textContent=fmtLevel(r1);$('pivotPoint').textContent=fmtLevel(pivot);$('support1').textContent=fmtLevel(s1);$('support2').textContent=fmtLevel(s2);$('srDistance').textContent=((p-pivot)/pivot*100).toFixed(2)+'% · pivot';$('srTime').textContent='Hesaplandı · '+new Date().toLocaleTimeString('tr-TR');$('srBasis').textContent=symbol+' · '+tf+' · Son 50 tamamlanmış mum';}else{$('srTime').textContent='Yeterli veri yok';}$('updated').textContent=new Date().toLocaleTimeString('tr-TR');if(dir&&side!==lastSignal){if('Notification'in window&&Notification.permission==='granted')navigator.serviceWorker?.ready.then(reg=>reg.showNotification('MARKET AI RADAR · '+symbol,{body:side+' | '+strength+'/100 | Referans: '+fmt(p,5),icon:'./icon.svg'})).catch(()=>{});lastSignal=side}}
async function refresh(){
 const requestId=++marketRequestId,activeMarket=market,activeSymbol=symbol,activeTf=tf;
 $('connection').textContent='Veri alınıyor · '+activeSymbol;
 $('reason').textContent=activeSymbol+' piyasa verileri yükleniyor…';
 let quoteError=null;
 try{
  const q=await getQuote(activeMarket,activeSymbol);
  if(requestId!==marketRequestId)return;
  if(q&&Number.isFinite(q.price)){
   $('price').textContent=fmt(q.price,5);
   $('change').textContent='24s değişim: '+(Number.isFinite(q.change)?q.change.toFixed(2)+'%':'—')+' · Yüksek '+(Number.isFinite(q.high)&&q.high>0?fmt(q.high,5):'—')+' · Düşük '+(Number.isFinite(q.low)&&q.low>0?fmt(q.low,5):'—');
   $('change').style.color=Number.isFinite(q.change)&&q.change<0?'#ff647c':'#25d695';
  }else quoteError='Fiyat servisi geçerli fiyat döndürmedi.';
 }catch(e){quoteError=e.message}
 if(requestId!==marketRequestId)return;
 try{
  const freshBars=await getBars(activeMarket,activeSymbol,activeTf);
  if(requestId!==marketRequestId)return;
  if(!Array.isArray(freshBars)||freshBars.length<20)throw Error('Mum verisi yetersiz veya bozuk.');
  if(!(liveSocket?.readyState===WebSocket.OPEN&&liveTickAt&&Date.now()-liveTickAt<30000)){
   bars=freshBars;series?.setData(bars);analyze();
  }
  if(quoteError){
   const last=bars.at(-1);
   if(last&&Number.isFinite(last.close))$('price').textContent=fmt(last.close,5);
   $('connection').textContent='MUM VERİSİ VAR · CANLI FİYAT SERVİSİ HATASI';
   $('change').textContent='Canlı fiyat alınamadı: '+quoteError+' · Gösterilen fiyat son mum kapanışıdır.';
  }else if(!(liveSocket?.readyState===WebSocket.OPEN&&liveTickAt&&Date.now()-liveTickAt<30000)){
   $('connection').textContent='GEÇMİŞ MUM VERİSİ YÜKLENDİ · CANLI TİK BEKLENİYOR · '+activeSymbol;
  }
 }catch(e){
  if(requestId!==marketRequestId)return;
  if(liveSocket?.readyState===WebSocket.OPEN&&liveTickAt){
   $('connection').textContent='CANLI AKIŞ VAR · MUM VERİSİ YENİLENEMEDİ';
   $('reason').textContent='Canlı fiyat akışı sürüyor; mum verisi alınamadı: '+e.message;
   return;
  }
  $('connection').textContent='MUM VERİSİ ALINAMADI · '+activeSymbol;
  $('reason').textContent=e.message+(quoteError?' · Fiyat servisi: '+quoteError:'');
  if(!bars.length){
   $('rsi').textContent=$('macd').textContent=$('ema').textContent=$('volume').textContent='—';
   $('signal').querySelector('strong').textContent='SİNYAL ÜRETİLMEDİ';
   $('score').textContent='Geçerli mum verisi bekleniyor';$('bar').style.width='0%';
   $('entry').textContent=$('stop').textContent=$('target').textContent='—';
  }
 }
}
const queries={crypto:'Bitcoin cryptocurrency market',forex:'forex currency market Federal Reserve ECB',metals:'gold silver XAU USD market',turkey:'Turkish lira USD TRY EUR TRY economy',indices:'global stock market indices',stocks:'stock market company earnings',commodities:'oil natural gas commodity markets'};
async function translate(s){try{let u='https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=tr&dt=t&q='+encodeURIComponent(s);let d=await(await fetch(u)).json();return d[0].map(x=>x[0]).join('')}catch{return s}}
async function loadNews(){
 const requestId=++newsRequestId,activeMarket=market,activeSymbol=symbol;
 const asset=activeMarket==='crypto'?activeSymbol.replace('USDT',''):activeSymbol;
 const q=(activeMarket==='crypto'?asset+' cryptocurrency':queries[activeMarket])+' latest news';
 $('news').textContent='Haberler alınıyor…';$('newsTag').textContent=activeMarket.toUpperCase();
 let items=[],source='';
 const current=()=>requestId===newsRequestId;
 const timedFetch=async(url,ms=9000)=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),ms);try{return await fetch(url,{cache:'no-store',signal:controller.signal})}finally{clearTimeout(timer)}};
 const parseRss=xmlText=>{const xml=new DOMParser().parseFromString(xmlText,'text/xml');if(xml.querySelector('parsererror'))throw Error('RSS XML okunamadı');return [...xml.querySelectorAll('item')].slice(0,8).map(x=>({title:x.querySelector('title')?.textContent||'',link:x.querySelector('link')?.textContent||'',author:x.querySelector('source')?.textContent||'Google News',pubDate:x.querySelector('pubDate')?.textContent||'',summary:x.querySelector('description')?.textContent||''}))};
 try{
  if(fhkey){
   try{
    const category=activeMarket==='crypto'?'crypto':activeMarket==='forex'||activeMarket==='turkey'?'forex':'general';
    const r=await timedFetch('https://finnhub.io/api/v1/news?category='+category+'&token='+encodeURIComponent(fhkey),6500);
    if(!r.ok)throw Error('Finnhub HTTP '+r.status);
    const d=await r.json();if(!Array.isArray(d))throw Error(d.error||'Finnhub yanıtı geçersiz');
    items=d.slice(0,8).map(x=>({title:x.headline,link:x.url,author:x.source,pubDate:x.datetime?new Date(x.datetime*1000).toLocaleString('tr-TR'):'',summary:x.summary}));
    if(items.length)source='Finnhub';
   }catch(e){console.warn('Finnhub kullanılamadı; haber yedek kaynakları deneniyor:',e)}
  }
  if(!current())return;
  if(!items.length){
   const feed='https://news.google.com/rss/search?q='+encodeURIComponent(q)+'&hl=tr&gl=TR&ceid=TR:tr';
   const urls=[
    {name:'Google News · RSS',url:'https://api.rss2json.com/v1/api.json?rss_url='+encodeURIComponent(feed),kind:'json'},
    {name:'Google News · AllOrigins',url:'https://api.allorigins.win/raw?url='+encodeURIComponent(feed),kind:'xml'},
    {name:'Google News · CORS proxy',url:'https://corsproxy.io/?url='+encodeURIComponent(feed),kind:'xml'}
   ];
   const attempts=urls.map(async p=>{
    const r=await timedFetch(p.url,10000);if(!r.ok)throw Error(p.name+' HTTP '+r.status);
    if(p.kind==='json'){const d=await r.json();if(d.status==='error')throw Error(d.message||'RSS dönüştürme hatası');const a=(d.items||[]).slice(0,8).map(x=>({title:x.title,link:x.link,author:x.author||x.source,pubDate:x.pubDate||'',summary:x.description||''}));if(!a.length)throw Error('Bu kaynaktan haber gelmedi');return {items:a,source:p.name}}
    const a=parseRss(await r.text());if(!a.length)throw Error('Bu kaynaktan haber gelmedi');return {items:a,source:p.name}
   });
   try{const result=await Promise.any(attempts);items=result.items;source=result.source}
   catch(e){const reasons=e.errors||[];throw Error('Haber sağlayıcılarına erişilemiyor. Yedek kaynakların tümü yanıt vermedi: '+reasons.map(x=>x.message||'bağlantı hatası').join(' / '))}
  }
  if(!current())return;
  if(!items.length)throw Error('Seçili piyasa için haber bulunamadı');
  $('news').replaceChildren();
  for(const x of items){
   if(!current())return;
   const title=await translate(x.title||'');if(!current())return;
   const a=document.createElement('a');a.href=x.link||'#';a.target='_blank';a.rel='noopener';
   const t=document.createElement('div');t.textContent=title;
   const s=document.createElement('small');s.textContent=(x.author||'Haber kaynağı')+' · '+(x.pubDate||'')+' · Türkçe';a.append(t,s);
   if(x.summary){const p=document.createElement('small');p.textContent=await translate(x.summary.replace(/<[^>]*>/g,' ').slice(0,500));if(!current())return;a.append(p)}
   $('news').append(a);
  }
  if(current())$('newsTag').textContent=activeMarket.toUpperCase()+' · '+source;
 }catch(e){if(!current())return;console.error('Haber akışı yüklenemedi:',e);$('news').textContent='Haber akışına şu an erişilemiyor: '+e.message+' · Biraz sonra yeniden dene.'}
}
async function fundamentals(){const requestId=++fundamentalsRequestId,activeMarket=market,activeSymbol=symbol;if(activeMarket!=='stocks'||!fhkey){$('fundamentals').textContent=activeMarket==='stocks'?'Hisse temel verileri için Finnhub API anahtarı ekle.':'Bu varlık türünde şirket bilançosu uygulanmaz; makroekonomik veriler ve haberler esas alınır.';return}try{let d=await(await fetch('https://finnhub.io/api/v1/stock/metric?symbol='+encodeURIComponent(activeSymbol)+'&metric=all&token='+encodeURIComponent(fhkey))).json();if(requestId!==fundamentalsRequestId)return;let m=d.metric||{};$('fundamentals').textContent='Temel veriler · Piyasa değeri: '+(m.marketCapitalization??'—')+' · F/K: '+(m.peBasicExclExtraTTM??'—')+' · Fiyat/Defter: '+(m.pbQuarterly??'—')+' · ROE: '+(m.roeTTM??'—')}catch{if(requestId===fundamentalsRequestId)$('fundamentals').textContent='Temel finansal veriler alınamadı; API anahtarını ve plan kapsamını kontrol et.'}}
$('market').onchange=()=>{market=$('market').value;fillSymbols();loadNews();fundamentals()};$('symbol').onchange=()=>{symbol=$('symbol').value;$('instrumentLabel').textContent=$('symbol').selectedOptions[0].textContent+' · '+market.toUpperCase();lastSignal='';refresh();startLiveStream();fundamentals();loadNews()};document.querySelectorAll('[data-tf]').forEach(b=>b.onclick=()=>{tf=b.dataset.tf;document.querySelectorAll('[data-tf]').forEach(x=>x.classList.toggle('active',x===b));refresh();startLiveStream()});$('saveKeys').onclick=async()=>{try{await persistApiKeys();refresh();fundamentals();loadNews();alert('API anahtarları bu cihazda kalıcı alana kaydedildi.');}catch(e){alert('Kaydetme başarısız: '+e.message)}};$('notify').onclick=async()=>{let ios=/iphone|ipad|ipod/i.test(navigator.userAgent),standalone=navigator.standalone===true||window.matchMedia('(display-mode: standalone)').matches;if(ios&&!standalone){$('notify').textContent='Ana ekrana ekle';$('notifyStatus').textContent='iPhone’da bildirim izni için önce Safari > Paylaş > Ana Ekrana Ekle. Sonra uygulamayı ana ekrandaki simgeden açıp tekrar dene.';return}if(!('Notification'in window)||!('serviceWorker'in navigator)){ $('notifyStatus').textContent='Bu tarayıcı bildirim özelliğini desteklemiyor.';return}try{let p=await Notification.requestPermission();if(p!=='granted'){$('notifyStatus').textContent=p==='denied'?'Bildirim izni reddedildi. iPhone Ayarlar > Bildirimler bölümünden kontrol et.':'Bildirim izni verilmedi.';return}let reg=await navigator.serviceWorker.ready;await reg.showNotification('MARKET AI RADAR',{body:'Bildirim testi başarılı. Uygulama açıkken fırsat uyarıları gösterilebilir.',icon:'./icon.svg'});$('notify').textContent='Bildirimler açık';$('notifyStatus').textContent='Test bildirimi gönderildi. Not: Uygulama kapalıyken otomatik bildirim için sunucu taraflı Web Push bağlantısı henüz kurulmadı.'}catch(e){$('notifyStatus').textContent='Bildirim kurulamadı: '+e.message}};(async()=>{await restoreApiKeys();init();fillSymbols();loadNews();fundamentals();let refreshTimer=null;function startLiveRefresh(){if(refreshTimer)clearInterval(refreshTimer);refresh();refreshTimer=setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine)refresh()},60000)}document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&navigator.onLine)refresh()});window.addEventListener('online',()=>refresh());window.addEventListener('pageshow',()=>{if(document.visibilityState==='visible')refresh()});startLiveRefresh();})();setInterval(loadNews,900000);$('refreshMarket')?.addEventListener('click',refresh);$('refreshNews')?.addEventListener('click',loadNews);window.refreshMarketData=refresh;window.refreshMarketNews=loadNews;if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(()=>{});