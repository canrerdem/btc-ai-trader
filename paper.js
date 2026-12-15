(()=> {
const KEY='market-ai-radar-paper-v1',START=10000,NOTIONAL=1000,FEE=.001,COOLDOWN=15*60*1000;
const $=id=>document.getElementById(id);
let state={enabled:true,balance:START,open:null,history:[],lastEntry:{}};
try{const saved=JSON.parse(localStorage.getItem(KEY)||'null');if(saved&&typeof saved==='object')state={...state,...saved}}catch{}
const money=n=>'$'+Number(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const price=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:6});
const persist=()=>{try{localStorage.setItem(KEY,JSON.stringify(state))}catch{}render()};
function pnl(pos,px){return(pos.side==='AL'?1:-1)*(px-pos.entry)/pos.entry*NOTIONAL-NOTIONAL*FEE}
function close(reason,px){const p=state.open;if(!p)return;const result=pnl(p,px);state.balance+=result;p.exit=px;p.exitAt=new Date().toISOString();p.result=result;p.reason=reason;state.history.unshift(p);state.history=state.history.slice(0,100);state.open=null}
function render(){
 const status=$('paperStatus'),metrics=$('paperMetrics'),open=$('paperOpen'),history=$('paperHistory'),toggle=$('paperToggle');if(!status||!metrics||!open||!history||!toggle)return;
 status.textContent=state.enabled?'Demo motoru açık · Sinyaller sanal emir olarak izleniyor.':'Demo motoru duraklatıldı · Yeni sanal emir açılmaz.';toggle.textContent=state.enabled?'Demo işlemleri duraklat':'Demo işlemleri başlat';
 const unreal=state.open?pnl(state.open,state.open.lastPrice||state.open.entry):0;metrics.replaceChildren();
 for(const [a,val] of [['Sanal bakiye',money(state.balance)],['Açık pozisyon',state.open?state.open.symbol+' '+state.open.side:'Yok'],['Açık K/Z',money(unreal)],['Kapanan işlem',String(state.history.length)],['Kârlı işlem',String(state.history.filter(x=>x.result>0).length)],['Kazanma oranı',state.history.length?(100*state.history.filter(x=>x.result>0).length/state.history.length).toFixed(1)+'%':'—']]){const d=document.createElement('div');d.className='metric';const s=document.createElement('small');s.textContent=a;const bEl=document.createElement('b');bEl.textContent=val;d.append(s,bEl);metrics.append(d)}
 open.replaceChildren();if(state.open){const p=state.open,d=document.createElement('div');d.className='notice';d.textContent=p.market+' · '+p.symbol+' · '+(p.side==='AL'?'ALIM':'SATIŞ')+' · Giriş '+price(p.entry)+' · Son '+price(p.lastPrice||p.entry)+' · Stop '+price(p.stop)+' · Hedef '+price(p.target)+' · Açık K/Z '+money(unreal);open.append(d)}else open.textContent='Açık demo pozisyonu yok.';
 history.replaceChildren();for(const p of state.history.slice(0,8)){const d=document.createElement('div'),line=document.createElement('div'),sub=document.createElement('small');d.className='news';line.textContent=p.symbol+' '+p.side+' · '+money(p.result)+' · '+p.reason;sub.textContent=new Date(p.openedAt).toLocaleString('tr-TR')+' → '+new Date(p.exitAt).toLocaleString('tr-TR')+' · '+price(p.entry)+' → '+price(p.exit);d.append(line,sub);history.append(d)}
}
window.paperTradeSignal=({market,symbol,side,price:px,stop,target,strength})=>{
 if(!Number.isFinite(px)||px<=0)return;let closed=false;
 if(state.open&&state.open.market===market&&state.open.symbol===symbol){const p=state.open;p.lastPrice=px;const hitStop=p.side==='AL'?px<=p.stop:px>=p.stop,hitTarget=p.side==='AL'?px>=p.target:px<=p.target;if(hitStop||hitTarget){close(hitStop?'Stop-loss':'Take-profit',hitStop?p.stop:p.target);closed=true}}
 if(!state.enabled){persist();return}
 if(!state.open&&!closed&&side!=='BEKLE'&&Number(strength)>=70){const k=market+'|'+symbol,last=state.lastEntry[k]||0;if(Date.now()-last>=COOLDOWN){state.open={market,symbol,side,entry:px,lastPrice:px,stop,target,strength,openedAt:new Date().toISOString(),notional:NOTIONAL};state.lastEntry[k]=Date.now()}}
 persist()
};
$('paperToggle')?.addEventListener('click',()=>{state.enabled=!state.enabled;persist()});
$('paperReset')?.addEventListener('click',()=>{if(!confirm('Demo bakiyesi ve tüm demo işlem geçmişi sıfırlansın mı?'))return;state={enabled:true,balance:START,open:null,history:[],lastEntry:{}};persist()});
render();
})();