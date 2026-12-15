(() => {
  const $=id=>document.getElementById(id), panel=$("tontikPanel"), toggle=$("tontikToggle");
  if(!panel||!toggle)return;
  let report=window.TONTIK_DATA?.report||null,training=window.TONTIK_DATA?.training||null,learning=window.TONTIK_DATA?.learning||null,busy=false;
  const add=(who,msg)=>{const el=document.createElement("div");el.className="tontik-msg "+who;el.textContent=msg;$("tontikMessages").append(el);$("tontikMessages").scrollTop=$("tontikMessages").scrollHeight;};
  async function jsonFile(path){const url=new URL("/btc-ai-trader/"+path,location.origin);url.searchParams.set("v",String(Date.now()));try{const r=await fetch(url.href,{cache:"no-store",credentials:"same-origin"});if(!r.ok)throw Error(path+" HTTP "+r.status);return await r.json();}catch(e){console.warn("Tontik veri yükleme:",e);return {__error:e.message};}}
  async function loadReport(){
    const st=$("tontikScanStatus");if(st)st.textContent="Son tarama raporu kontrol ediliyor…";
    if(window.TONTIK_DATA?.report){report=window.TONTIK_DATA.report;learning=window.TONTIK_DATA.learning;training=window.TONTIK_DATA.training;}
    else {report=await jsonFile("tontik-report.json");learning=await jsonFile("tontik-learning.json");training=await jsonFile("tontik-training-report.json");}
    if(report?.__error){if(st)st.textContent="Piyasa raporu yüklenemedi: "+report.__error;report=null;}
    if(learning?.__error)learning=null;if(training?.__error)training=null;
    if(report){if(st)st.textContent="Son bulut taraması: "+new Date(report.generatedAt).toLocaleString("tr-TR")+" · "+(report.results||[]).length+" analiz · "+(report.provider||"");
      const target=$("tontikReport");if(target){target.replaceChildren();(report.results||[]).slice().sort((a,b)=>b.score-a.score).forEach(x=>{const d=document.createElement("div"),s=document.createElement("span"),b=document.createElement("b");d.className="tontik-result";s.textContent=x.symbol+" · "+x.interval.toUpperCase();b.textContent=x.signal+" · "+x.score+"/90";d.append(s,b);target.append(d);});}
    }else if(st)st.textContent="Piyasa tarama raporu şu anda alınamadı. Genel bilgi sorularını yine yanıtlayabilirim.";
    if(learning){const c=learning.labeledCount||{},el=$("tontikLearningStatus");if(el)el.textContent="Öğrenme günlüğü: "+(learning.recordCount||0)+" kayıt · 1s "+(c["1h"]||0)+" / 4s "+(c["4h"]||0)+" / 24s "+(c["24h"]||0)+" etiket";}
    if(training){const v=training.validation||{},target=$("tontikLearningMetrics");if(target){target.replaceChildren();[["Eğitim",training.trainSamples??"—"],["Test",training.testSamples??"—"],["Dengeli doğruluk",v.balancedAccuracy==null?"—":(v.balancedAccuracy*100).toFixed(1)+"%"]].forEach(([k,val])=>{const d=document.createElement("div"),s=document.createElement("small"),b=document.createElement("b");d.className="metric";s.textContent=k;b.textContent=val;d.append(s,b);target.append(d);});}}
    const model=$("tontikModelStatus");if(model)model.textContent=training?.promoted?"Model test eşiğini geçti ve onaylandı.":training?.status==="REJECTED_CANDIDATE"?"Aday model test eşiğini geçemedi; canlıya alınmadı.":"Model onayı için yeterli doğrulanmış veri bekleniyor.";
  }
  function marketAnswer(q){
    const rows=report?.results||[],q0=q.toLocaleLowerCase("tr-TR");
    if(/öğren|model|doğruluk|başarı|test/.test(q0))return "Model durumu: "+($("tontikModelStatus")?.textContent||"Model raporu bekleniyor.")+"\nÖğrenme kayıtları: "+(learning?.recordCount||0)+". Model onayı bağımsız test eşiğine bağlıdır; başarı garantisi değildir.";
    if(/en iyi|fırsat|alım|satış|sinyal|hangi coin|hangi kripto/.test(q0)){
      if(!rows.length)return "Şu anda piyasa tarama raporu alınamıyor. Genel bilgi sorularını yanıtlayabilirim; piyasa sinyali için raporun yenilenmesi gerekiyor.";
      return rows.slice().sort((a,b)=>b.score-a.score).slice(0,5).map(x=>x.symbol+" ("+x.interval+"): "+x.signal+", puan "+x.score+"/90, RSI "+x.rsi+", değişim "+Number(x.changePct).toFixed(2)+"%. Neden: "+(x.reasons||[]).join("; ")).join("\n\n")+"\n\nPuan kazanma olasılığı değildir. Otomatik emir gönderilmez.";
    }
    const sym=rows.find(x=>q0.includes(String(x.symbol).toLowerCase())||q0.includes(String(x.symbol).replace("USDT","").toLowerCase()));
    if(sym)return sym.symbol+" "+sym.interval+" rapor analizi: "+sym.signal+"; fiyat "+sym.price+"; RSI "+sym.rsi+"; değişim "+Number(sym.changePct).toFixed(2)+"%; EMA20 "+sym.ema20+"; EMA50 "+sym.ema50+". "+(sym.reasons||[]).join("; ")+". Bu özet raporun oluşturulduğu zamana aittir; canlı fiyatla aynı olmayabilir.";
    return null;
  }
  async function wikiAnswer(q){
    const endpoint="https://"+(/[\\u3400-\\u9fff]/.test(q)?"en":"tr")+".wikipedia.org/w/api.php";
    async function search(lang){
      const u=new URL("https://"+lang+".wikipedia.org/w/api.php");u.searchParams.set("action","query");u.searchParams.set("list","search");u.searchParams.set("srsearch",q);u.searchParams.set("format","json");u.searchParams.set("origin","*");u.searchParams.set("srlimit","5");
      const r=await fetch(u,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("Arama servisi HTTP "+r.status);return (await r.json()).query?.search||[];
    }
    let hits=await search("tr"),lang="tr";if(!hits.length){hits=await search("en");lang="en";}
    if(!hits.length)return "Bu konuda ücretsiz ansiklopedi kaynağında güvenilir bir eşleşme bulamadım. Sorunu daha açık veya farklı kelimelerle sorabilirsin.";
    const hit=hits[0],u=new URL("https://"+lang+".wikipedia.org/w/api.php");u.searchParams.set("action","query");u.searchParams.set("prop","extracts");u.searchParams.set("exintro","1");u.searchParams.set("explaintext","1");u.searchParams.set("titles",hit.title);u.searchParams.set("format","json");u.searchParams.set("origin","*");
    const r=await fetch(u,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("Bilgi servisi HTTP "+r.status);const data=await r.json(),page=Object.values(data.query?.pages||{})[0],extract=(page?.extract||"").trim();
    if(!extract)return "“"+hit.title+"” için arama sonucu buldum ancak açıklama alınamadı. Başka kelimelerle tekrar deneyebilirsin.";
    const clean=extract.replace(/\\s+/g," ");return hit.title+"\n\n"+clean.slice(0,1600)+(clean.length>1600?"…":"")+"\n\nKaynak: https://"+lang+".wikipedia.org/wiki/"+encodeURIComponent(hit.title.replace(/ /g,"_"))+"\nNot: Bu ücretsiz ansiklopedi aramasıdır; her konuda uzman görüşü veya anlık haber doğrulaması değildir.";
  }
  async function send(){
    const input=$("tontikInput"),q=input.value.trim();if(!q||busy)return;input.value="";add("user",q);busy=true;$("tontikSend").disabled=true;const placeholder=document.createElement("div");placeholder.className="tontik-msg bot";placeholder.textContent="Yanıt aranıyor…";$("tontikMessages").append(placeholder);
    try{let a=marketAnswer(q);if(!a)a=await wikiAnswer(q);placeholder.textContent=a;}
    catch(e){placeholder.textContent="Ücretsiz bilgi kaynağına şu anda bağlanamadım ("+e.message+"). İnternet bağlantını kontrol edip tekrar dene. Piyasa raporlarını yenilemek için “Raporu yenile”yi kullanabilirsin.";}
    $("tontikMessages").scrollTop=$("tontikMessages").scrollHeight;busy=false;$("tontikSend").disabled=false;
  }
  toggle.addEventListener("click",()=>{panel.hidden=!panel.hidden;if(!panel.hidden)loadReport();});
  $("tontikClose")?.addEventListener("click",()=>panel.hidden=true);
  $("tontikSend")?.addEventListener("click",send);
  $("tontikInput")?.addEventListener("keydown",e=>{if(e.key==="Enter")send();});
  $("tontikReload")?.addEventListener("click",loadReport);
  add("bot","Merhaba! Ben Tontik. Piyasa sorularında kendi tarama raporumu kullanırım. Genel sorularında ücretsiz Wikipedia bilgi aramasını kullanabilirim. Ücretli API anahtarı gerekmez; ancak bu sürüm sınırsız, üretken bir yapay zekâ modeli değildir.");
  loadReport();
})();