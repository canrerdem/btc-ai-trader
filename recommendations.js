(()=> {
const $=id=>document.getElementById(id);
const btn=$('scanRecommendations'),status=$('recommendationStatus'),list=$('recommendationList');
if(!btn||!status||!list)return;
const crypto=['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT'];
const other=[['XAU/USD','Altın'],['EUR/USD','EUR/USD'],['USD/JPY','USD/JPY'],['AAPL','Apple']];
const fmt=(n)=>Number(n).toLocaleString('en-US',{maximumFractionDigits:5});
const ema=(a,p)=>{const k=2/(p+1),o=[];a.forEach((v,i)=>o.push(i?v*k+o[i-1]*(1-k):v));return o};
function analyze(bars,name,symbol,market){
 const c=bars.map(x=>x.close),n=c.length;if(n<55)throw Error('Yeterli mum yok');
 const e20=ema(c,20).at(-1),e50=ema(c,50).at(-1),m12=ema(c,12),m26=ema(c,26),mac=m12.at(-1)-m26.at(-1),sig=ema(m12.map((v,i)=>v-m26[i]),9).at(-1);
 let gain=0,loss=0;for(let i=n-14;i<n;i++){const d=c[i]-c[i-1];if(d>0)gain+=d;else loss-=d}
 const rsi=loss===0?100:100-100/(1+gain/loss),last=bars[n-1],prev=bars[n-2];
 const atr=bars.slice(-14).reduce((s,x)=>s+Math.max(x.high-x.low,Math.abs(x.high-x.close),Math.abs(x.low-x.close)),0)/14;
 let bull=0,bear=0,reasons=[];
 if(last.close>e20){bull++;reasons.push('Fiyat EMA20 üzerinde')}else{bear++;reasons.push('Fiyat EMA20 altında')}
 if(e20>e50){bull++;reasons.push('EMA20 > EMA50')}else{bear++;reasons.push('EMA20 < EMA50')}
 if(mac>sig){bull++;reasons.push('MACD pozitif kesişim')}else{bear++;reasons.push('MACD negatif kesişim')}
 if(rsi>=52&&rsi<=68)bull++;else if(rsi>=32&&rsi<=48)bear++;
 if(last.close>prev.close&&last.close>e20)bull++;if(last.close<prev.close&&last.close<e20)bear++;
 const dir=bull-bear>=2?'AL':bear-bull>=2?'SAT':'BEKLE',strength=Math.min(95,Math.round(50+Math.abs(bull-bear)*10+Math.min(15,Math.abs(rsi-50)*.3)));
 const entry=last.close,stop=dir==='AL'?entry-atr*1.5:dir==='SAT'?entry+atr*1.5:null,target=dir==='AL'?entry+atr*2.25:dir==='SAT'?entry-atr*2.25:null;
 return {name,symbol,market,dir,strength,entry,stop,target,rsi,reasons,atr,rr:1.5,time:new Date(last.time*1000).toLocaleTimeString('tr-TR')};
}
async function getCrypto(s){
 const u='https://data-api.binance.vision/api/v3/klines?symbol='+s+'&interval=15m&limit=100',r=await fetch(u);if(!r.ok)throw Error(s+' Binance verisi alınamadı');
 const d=await r.json();return d.slice(0,-1).map(x=>({time:x[0]/1000,open:+x[1],high:+x[2],low:+x[3],close:+x[4]}));
}
async function getTD(s,key){
 const u='https://api.twelvedata.com/time_series?symbol='+encodeURIComponent(s)+'&interval=15min&outputsize=100&apikey='+encodeURIComponent(key),r=await fetch(u);if(!r.ok)throw Error(s+' veri hatası');
 const d=await r.json();if(!d.values)throw Error(d.message||s+' mum verisi yok');
 return d.values.slice().reverse().map(x=>({time:Math.floor(new Date(x.datetime+'Z').getTime()/1000),open:+x.open,high:+x.high,low:+x.low,close:+x.close}));
}
function render(rows,errors){
 list.replaceChildren();
 const valid=rows.filter(x=>x.dir!=='BEKLE'&&x.strength>=70).sort((a,b)=>b.strength-a.strength);
 if(!valid.length){const p=document.createElement('p');p.className='notice';p.textContent='Şu an güçlü ve yeterince teyitli aday yok. Sistem işlem açmama seçeneğini öne çıkarıyor.';list.append(p)}
 for(const x of valid.slice(0,5)){
  const card=document.createElement('div');card.className='recommendation-item';
  const head=document.createElement('div');head.className='recommendation-head';
  const title=document.createElement('b');title.textContent=x.name+' · '+x.symbol;
  const tag=document.createElement('span');tag.className='recommendation-tag '+(x.dir==='AL'?'buy':'sell');tag.textContent=x.dir+' · '+x.strength+'/100';head.append(title,tag);
  const levels=document.createElement('div');levels.className='recommendation-levels';
  [['Giriş',x.entry],['Stop',x.stop],['Hedef',x.target]].forEach(([k,v])=>{const d=document.createElement('div'),s=document.createElement('small'),b=document.createElement('b');s.textContent=k;b.textContent=fmt(v);d.append(s,b);levels.append(d)});
  const why=document.createElement('p');why.className='muted';why.textContent='RSI '+x.rsi.toFixed(1)+' · '+x.reasons.join(' / ');
  const foot=document.createElement('small');foot.className='muted';foot.textContent='15 dk mum · Risk/getiri 1:1,5 · '+x.time;
  card.append(head,levels,why,foot);list.append(card);
 }
 if(errors.length){const p=document.createElement('p');p.className='notice';p.textContent='Eksik veri: '+errors.join(' · ');list.append(p)}
 if(valid.length){const p=document.createElement('p');p.className='notice';p.textContent='Bunlar teknik tarama adaylarıdır; haber/ekonomik takvim teyidi ve ayrı geçmiş test olmadan işlem önerisi sayılmaz. Mevcut BTC stratejisinin test dışı sonucu negatiftir.';list.append(p)}
}
async function scan(){
 btn.disabled=true;status.textContent='Piyasalar taranıyor…';list.replaceChildren();
 const rows=[],errors=[];
 for(const s of crypto){try{rows.push(analyze(await getCrypto(s),s,s,'Kripto'))}catch(e){errors.push(e.message)}}
 const key=localStorage.getItem('tdkey')||'';
 if(key){for(const [s,name] of other){try{rows.push(analyze(await getTD(s,key),name,s,'Forex / metal / hisse'))}catch(e){errors.push(e.message)}}}
 else errors.push('Altın, forex ve hisse taraması için Twelve Data anahtarı gerekli.');
 render(rows,errors);status.textContent='Tarama tamamlandı · '+new Date().toLocaleString('tr-TR')+' · '+rows.length+' enstrüman incelendi';btn.disabled=false;
}
btn.addEventListener('click',scan);
})();