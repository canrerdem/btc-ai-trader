(()=>{
const $=id=>document.getElementById(id),KEY='market-ai-radar-lot-settings-v1';
const defaults={balance:'',tickSize:'',tickValue:'',lotStep:'0.01',minLot:'0.01'};
let cfg={...defaults};try{cfg={...cfg,...JSON.parse(localStorage.getItem(KEY)||'{}')}}catch{}
const fields=['balance','tickSize','tickValue','lotStep','minLot'];
fields.forEach(k=>{const el=$('lot'+k[0].toUpperCase()+k.slice(1));if(el)el.value=cfg[k]??defaults[k]});
function save(){fields.forEach(k=>{const el=$('lot'+k[0].toUpperCase()+k.slice(1));if(el)cfg[k]=el.value.trim()});try{localStorage.setItem(KEY,JSON.stringify(cfg))}catch{};if(window.__lastLotSignal)calculate(window.__lastLotSignal)}
function calculate(sig){window.__lastLotSignal=sig;const out=$('lotEstimate'),meta=$('lotMeta');if(!out||!meta)return;
const balance=Number(cfg.balance),tickSize=Number(cfg.tickSize),tickValue=Number(cfg.tickValue),step=Number(cfg.lotStep),min=Number(cfg.minLot),entry=Number(sig?.price),stop=Number(sig?.stop);
if(!(balance>0&&tickSize>0&&tickValue>0&&step>0&&min>0&&entry>0&&stop>0&&entry!==stop)){out.textContent='—';meta.textContent='Lot hesabı için bakiye, tick size ve 1 lot başına tick value bilgilerini gir; geçerli giriş/stop sinyali bekleniyor.';return}
const riskCash=balance*.01,ticks=Math.abs(entry-stop)/tickSize,riskPerLot=ticks*tickValue,raw=riskCash/riskPerLot,lot=Math.floor((raw+1e-10)/step)*step,precision=Math.min(8,Math.max(0,(String(step).split('.')[1]||'').length));
if(!Number.isFinite(lot)||lot<min){out.textContent='İŞLEM YOK';meta.textContent='Minimum lot ('+min+') %1 risk sınırını aşıyor. İşlem açma.';return}
const actualRisk=lot*riskPerLot;out.textContent=lot.toFixed(precision)+' lot';meta.textContent='Risk bütçesi: '+riskCash.toFixed(2)+' USD · Tahmini stop riski: '+actualRisk.toFixed(2)+' USD · Stop mesafesi: '+ticks.toFixed(2)+' tick. Komisyon, kayma ve döviz dönüşümü ayrıca kontrol edilmeli.';
}
fields.forEach(k=>$('lot'+k[0].toUpperCase()+k.slice(1))?.addEventListener('change',save));
const original=window.paperTradeSignal;window.paperTradeSignal=function(sig){try{calculate(sig)}finally{if(typeof original==='function')return original(sig)}};
window.updateLotEstimate=calculate;
})();