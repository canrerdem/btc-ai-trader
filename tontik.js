(() => {
  const $=id=>document.getElementById(id), panel=$("tontikPanel"), toggle=$("tontikToggle");
  if(!panel||!toggle)return;
  let report=window.TONTIK_DATA?.report||null,training=window.TONTIK_DATA?.training||null,learning=window.TONTIK_DATA?.learning||null,busy=false;
  const add=(who,msg)=>{const el=document.createElement("div");el.className="tontik-msg "+who;el.textContent=msg;$("tontikMessages").append(el);$("tontikMessages").scrollTop=$("tontikMessages").scrollHeight;};
  async function jsonFile(path){const url=new URL("/btc-ai-trader/"+path,location.origin);url.searchParams.set("v",String(Date.now()));try{const r=await fetch(url.href,{cache:"no-store",credentials:"same-origin"});if(!r.ok)throw Error(path+" HTTP "+r.status);return await r.json();}catch(e){console.warn("Tontik veri yükleme:",e);return {__error:e.message};}}
  async function loadReport(){
    $("tontikScanStatus").textContent="Son tarama raporu kontrol ediliyor…";
    if(window.TONTIK_DATA?.report){report=window.TONTIK_DATA.report;learning=window.TONTIK_DATA.learning;training=window.TONTIK_DATA.training;}
    else {report=await jsonFile("tontik-report.json");learning=await jsonFile("tontik-learning.json");training=await jsonFile("tontik-training-report.json");}
    const boardStatus=$("tontikBoardStatus"),boardRows=$("tontikBoardRows"),boardModel=$("tontikBoardModel");
    if(report?.__error){if(boardStatus)boardStatus.textContent="Rapor yüklenemedi: "+report.__error; if(boardRows)boardRows.replaceChildren();}
    else if(report){const rows=report.results||[];if(boardStatus)boardStatus.textContent="Son güncelleme: "+new Date(report.generatedAt).toLocaleString("tr-TR")+" · "+rows.length+" analiz · Binance";
      if(boardRows){boardRows.replaceChildren();rows.forEach(x=>{const d=document.createElement("div"),l=document.createElement("span"),v=document.createElement("b");d.className="tontik-result";l.textContent=x.symbol+" · "+x.interval.toUpperCase()+" · "+Number(x.price).toLocaleString("en-US");v.textContent=x.signal+" · "+x.score+"/90";d.append(l,v);boardRows.append(d);});}}
    if(boardModel)boardModel.textContent=training?.promoted?"Model: bağımsız test eşiğini geçti.":training?.status==="REJECTED_CANDIDATE"?"Model: aday testte %"+((training.validation?.balancedAccuracy||0)*100).toFixed(2)+" dengeli doğrulukla reddedildi; canlıda kullanılmıyor.":"Model: doğrulama için yeterli veri bekleniyor.";
    if(report?.__error){$("tontikScanStatus").textContent="Veri dosyası yüklenemedi: "+report.__error+" · Sayfayı yenileyip tekrar dene.";report=null;}
    if(learning?.__error)learning=null;if(training?.__error)training=null;
    if(report){$("tontikScanStatus").textContent="Son bulut taraması: "+new Date(report.generatedAt).toLocaleString("tr-TR")+" · "+(report.results||[]).length+" analiz · "+(report.provider||"");$("tontikReport").replaceChildren();
      (report.results||[]).slice().sort((a,b)=>b.score-a.score).forEach(x=>{const d=document.createElement("div"),s=document.createElement("span"),b=document.createElement("b");d.className="tontik-result";s.textContent=x.symbol+" · "+x.interval.toUpperCase();b.textContent=x.signal+" · "+x.score+"/90";d.append(s,b);$("tontikReport").append(d);});
    }else $("tontikScanStatus").textContent="Henüz yayımlanmış tarama raporu yok.";
    if(learning){const c=learning.labeledCount||{};$("tontikLearningStatus").textContent="Öğrenme günlüğü: "+(learning.recordCount||0)+" kayıt · 1s "+(c["1h"]||0)+" / 4s "+(c["4h"]||0)+" / 24s "+(c["24h"]||0)+" etiket";}
    if(training){const v=training.validation||{};$("tontikLearningMetrics").replaceChildren();[["Eğitim",training.trainSamples??"—"],["Test",training.testSamples??"—"],["Dengeli doğruluk",v.balancedAccuracy==null?"—":(v.balancedAccuracy*100).toFixed(1)+"%"]].forEach(([k,val])=>{const d=document.createElement("div"),s=document.createElement("small"),b=document.createElement("b");d.className="metric";s.textContent=k;b.textContent=val;d.append(s,b);$("tontikLearningMetrics").append(d);});}
    $("tontikModelStatus").textContent=training?.promoted?"Model test eşiğini geçti ve onaylandı.":training?.status==="REJECTED_CANDIDATE"?"Aday model test eşiğini geçemedi; canlıya alınmadı.":"Model onayı için yeterli doğrulanmış veri bekleniyor.";
  }
  function answer(q){
    const rows=report?.results||[],q0=q.toLocaleLowerCase("tr-TR");
    if(!rows.length)return "Henüz başarılı bir bulut tarama raporu yok. Tarama tamamlandığında kendi teknik analiz motorumun sonuçlarını burada yorumlayabilirim.";
    const sym=(rows.find(x=>q0.includes(x.symbol.toLowerCase()))||rows.find(x=>q0.includes(x.symbol.replace("USDT","").toLowerCase()))||null);
    const list=sym?[sym]:rows;
    if(/öğren|model|doğruluk|başarı|test/.test(q0))return "Model durumu: "+$("tontikModelStatus").textContent+"\nÖğrenme kayıtları: "+(learning?.recordCount||0)+".\nBu sistem Gemini kullanmadan kendi teknik kurallarını ve eğitilmiş modelini kullanır. Model onayı, bağımsız test eşiğine bağlıdır; başarı garantisi değildir.";
    if(/en iyi|fırsat|alım|satış|sinyal|hangi/.test(q0)){const sorted=list.slice().sort((a,b)=>b.score-a.score);return sorted.slice(0,5).map(x=>x.symbol+" ("+x.interval+"): "+x.signal+", puan "+x.score+"/90, RSI "+x.rsi+", değişim "+Number(x.changePct).toFixed(2)+"%.\nNeden: "+(x.reasons||[]).join("; ")).join("\n\n")+"\n\nBu puan kazanma olasılığı değildir. Emir gönderilmez.";}
    if(sym)return sym.symbol+" "+sym.interval+" analizi: "+sym.signal+"; fiyat "+sym.price+"; RSI "+sym.rsi+"; değişim "+Number(sym.changePct).toFixed(2)+"%; EMA20 "+sym.ema20+"; EMA50 "+sym.ema50+".\n"+(sym.reasons||[]).join("; ")+".\nBu, teknik koşul özetidir; kesin tahmin veya yatırım tavsiyesi değildir.";
    return "Son rapor "+new Date(report.generatedAt).toLocaleString("tr-TR")+" tarihinde oluşturulmuş. "+rows.length+" analiz var. Bir sembol (ör. BTCUSDT) veya 'en iyi fırsatlar', 'model durumu', 'öğrenme sonuçları' gibi bir soru sorabilirsin. Veride olmayan haberleri ya da temel analiz bilgilerini uydurmam.";
  }
  async function send(){const input=$("tontikInput"),q=input.value.trim();if(!q||busy)return;input.value="";add("user",q);busy=true;$("tontikSend").disabled=true;add("bot",answer(q));busy=false;$("tontikSend").disabled=false;}
  toggle.addEventListener("click",()=>{panel.hidden=!panel.hidden;if(!panel.hidden)loadReport();});
  $("tontikBoardReload")?.addEventListener("click",loadReport);
  $("tontikClose")?.addEventListener("click",()=>panel.hidden=true);
  $("tontikSend")?.addEventListener("click",send);
  $("tontikInput")?.addEventListener("keydown",e=>{if(e.key==="Enter")send();});
  $("tontikReload")?.addEventListener("click",loadReport);
  add("bot","Merhaba, ben Tontik. Gemini API kullanmıyorum. Kendi teknik analiz motorumun son tarama ve öğrenme raporlarını yorumlayabilirim.");
  loadReport();
})();