(()=>{
const KEY='market-ai-radar-paper-v2',START=10000,BASE_MARGIN=1000,FEE=.001,COOLDOWN=15*60*1000,STOP_OUT=50;
const $=id=>document.getElementById(id);
let state={enabled:true,balance:START,open:null,history:[],lastEntry:{},leverage:10};
try{const saved=JSON.parse(localStorage.getItem(KEY)||localStorage.getItem('market-ai-radar-paper-v1')||'null');if(saved&&typeof saved==='object')state={...state,...saved}}catch{}
const lev=()=>Math.max(1,Math.min(100,Number($('paperLeverage')?.value||state.leverage||10)));
const money=n=>'$'+Number(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const price=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:6});
const pnl=(pos,px)=>((pos.side==='AL'?1:-1)*(px-pos.entry)/pos.entry*pos.notional)-pos.notional*FEE;
const equity=()=>state.balance+(state.open?pnl(state.open,state.open.lastPrice||state.open.entry):0);
const used=()=>state.open?state.open.margin:0;
const free=()=>Math.max(0,equity()-used());
const marginLevel=()=>used()>0?equity()/used()*100:Infinity;
function persist(){try{localStorage.setItem(KEY,JSON.stringify(state))}catch{}render()}
function close(reason,px){const p=state.open;if(!p)return;const result=pnl(p,px);state.balance+=result;p.exit=px;p.exitAt=new Date().toISOString();p.result=result;p.reason=reason;state.history.unshift(p);state.history=state.history.slice(0,100);state.open=null}
function render(){
 const status=$('paperStatus'),metrics=$('paperMetrics'),open=$('paperOpen'),history=$('paperHistory'),toggle=$('paperToggle');if(!status||!metrics||!open||!history||!toggle)return;
 const ml=marginLevel(),unreal=state.open?pnl(state.open,state.open.lastPrice||state.open.entry):0;
 status.textContent=state.enabled?'Demo hesap aktif · Kaldıraçlı sanal işlemler':'Demo hesap duraklatıldı · Yeni sanal emir açılmaz.';
 toggle.textContent=state.enabled?'Demo işlemleri duraklat':'Demo işlemleri başlat';
 const vals=[['Bakiye',money(state.balance)],['Öz kaynak (Equity)',money(equity())],['Kullanılan teminat',money(used())],['Serbest teminat',money(free())],['Açık K/Z',money(unreal)],['Teminat seviyesi',used()?ml.toFixed(1)+'%':'—'],['Kaldıraç',lev()+'x'],['Kapanan işlem',String(state.history.length)],['Kârlı işlem',String(state.history.filter(x=>x.result>0).length)],['Kazanma oranı',state.history.length?(100*state.history.filter(x=>x.result>0).length/state.history.length).toFixed(1)+'%':'—']];
 metrics.replaceChildren();for(const [a,v] of vals){const d=document.createElement('div');d.className='metric';const s=document.createElement('small');s.textContent=a;const b=document.createElement('b');b.textContent=v;d.append(s,b);metrics.append(d)}
 open.replaceChildren();if(state.open){const p=state.open,d=document.createElement('div');d.className='notice';d.textContent=p.market+' · '+p.symbol+' · '+(p.side==='AL'?'ALIŞ':'SATIŞ')+' · '+p.leverage+'x · Nominal '+money(p.notional)+' · Teminat '+money(p.margin)+' · Giriş '+price(p.entry)+' · Son '+price(p.lastPrice||p.entry)+' · Stop '+price(p.stop)+' · Hedef '+price(p.target)+' · Açık K/Z '+money(unreal);open.append(d)}else open.textContent='Açık demo pozisyonu yok.';
 history.replaceChildren();for(const p of state.history.slice(0,8)){const d=document.createElement('div'),line=document.createElement('div'),sub=document.createElement('small');d.className='news';line.textContent=p.symbol+' '+p.side+' · '+p.leverage+'x · '+money(p.result)+' · '+p.reason;sub.textContent=new Date(p.openedAt).toLocaleString('tr-TR')+' → '+new Date(p.exitAt).toLocaleString('tr-TR')+' · '+price(p.entry)+' → '+price(p.exit);d.append(line,sub);history.append(d)}
}
window.paperTradeSignal=({market,symbol,side,price:px,stop,target,strength})=>{
 if(!Number.isFinite(px)||px<=0)return;let closed=false;
 if(state.open){const p=state.open;if(p.market===market&&p.symbol===symbol){p.lastPrice=px;const hitStop=p.side==='AL'?px<=p.stop:px>=p.stop,hitTarget=p.side==='AL'?px>=p.target:px<=p.target;if(hitStop||hitTarget){close(hitStop?'Stop-loss':'Take-profit',hitStop?p.stop:p.target);closed=true}else if(marginLevel()<=STOP_OUT){close('Stop-out · teminat seviyesi %50',px);closed=true}}}
 if(!state.enabled){persist();return}
 if(!state.open&&!closed&&side!=='BEKLE'&&Number(strength)>=70){const k=market+'|'+symbol,last=state.lastEntry[k]||0;if(Date.now()-last>=COOLDOWN){const leverage=lev(),margin=Math.min(BASE_MARGIN,Math.max(0,state.balance*.5)),notional=margin*leverage;if(margin>0&&notional>0){state.open={market,symbol,side,entry:px,lastPrice:px,stop,target,strength,openedAt:new Date().toISOString(),leverage,margin,notional};state.leverage=leverage;state.lastEntry[k]=Date.now()}}}
 persist()
};
$('paperLeverage')?.addEventListener('change',()=>{state.leverage=lev();persist()});
$('paperToggle')?.addEventListener('click',()=>{state.enabled=!state.enabled;persist()});
$('paperReset')?.addEventListener('click',()=>{if(!confirm('Demo bakiyesi ve tüm demo işlem geçmişi sıfırlansın mı?'))return;state={enabled:true,balance:START,open:null,history:[],lastEntry:{},leverage:10};if($('paperLeverage'))$('paperLeverage').value='10';persist()});
if($('paperLeverage'))$('paperLeverage').value=String(state.leverage||10);
render();
})();