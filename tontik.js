(() => {
  const $ = id => document.getElementById(id);
  const panel = $("tontikPanel"), toggle = $("tontikToggle"), close = $("tontikClose");
  if (!panel || !toggle) return;
  let report = null, history = [], busy = false;
  const KEY = "tontik_gemini_api_key";
  const add = (who, message) => { const el=document.createElement("div"); el.className="tontik-msg "+who; el.textContent=message; $("tontikMessages").append(el); $("tontikMessages").scrollTop=$("tontikMessages").scrollHeight; };
  function updateKeyStatus(){const el=$("tontikGeminiStatus");if(el)el.textContent=localStorage.getItem(KEY)?"Gemini anahtarı bu cihazda kayıtlı.":"Gemini anahtarı henüz eklenmedi.";}
  async function loadReport(){
    $("tontikScanStatus").textContent="Son bulut taraması raporu kontrol ediliyor…";
    try{const r=await fetch("./tontik-report.json?ts="+Date.now(),{cache:"no-store"});if(!r.ok)throw Error("Henüz tarama raporu yayımlanmamış.");report=await r.json();$("tontikScanStatus").textContent="Son bulut taraması: "+new Date(report.generatedAt).toLocaleString("tr-TR")+" · "+report.results.length+" analiz";$("tontikReport").replaceChildren();[...report.results].sort((a,b)=>b.score-a.score).forEach(x=>{const item=document.createElement("div"),left=document.createElement("span"),right=document.createElement("b");item.className="tontik-result";left.textContent=x.symbol+" · "+x.interval.toUpperCase();right.textContent=x.signal+" · "+x.score+"/90"+(x.modelProbabilityUpPct!=null?" · Model ↑ "+x.modelProbabilityUpPct+"%":"");item.append(left,right);$("tontikReport").append(item);});}
    catch(e){$("tontikScanStatus").textContent=e.message+" İlk otomatik tarama tamamlandığında burada görünecek.";}
    try{
      const [jr,tr,mr]=await Promise.all(["tontik-learning.json","tontik-training-report.json","tontik-model.json"].map(p=>fetch("./"+p+"?ts="+Date.now(),{cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null)));
      if(jr){const counts=jr.labeledCount||{};$("tontikLearningStatus").textContent="Öğrenme günlüğü: "+(jr.recordCount||0)+" sinyal kaydı · 1s: "+(counts["1h"]||0)+" · 4s: "+(counts["4h"]||0)+" · 24s: "+(counts["24h"]||0)+" sonuç etiketi";}
      else $("tontikLearningStatus").textContent="Öğrenme günlüğü henüz yayımlanmadı.";
      if(tr){const v=tr.validation||{};$("tontikLearningMetrics").innerHTML="";[["Eğitim örneği",tr.trainSamples??"—"],["Test örneği",tr.testSamples??"—"],["Dengeli doğruluk",v.balancedAccuracy==null?"—":(v.balancedAccuracy*100).toFixed(1)+"%"],["Temel kıyas",tr.majorityClassBaselineAccuracy==null?"—":(tr.majorityClassBaselineAccuracy*100).toFixed(1)+"%"]].forEach(([k,val])=>{const d=document.createElement("div");d.className="metric";const s=document.createElement("small"),b=document.createElement("b");s.textContent=k;b.textContent=val;d.append(s,b);$("tontikLearningMetrics").append(d);});}
      $("tontikModelStatus").textContent=mr?"Onaylı model mevcut · "+(mr.trainedAt||"eğitim tarihi bilinmiyor"):"Model henüz onaylanmadı. Yeterli veri ve bağımsız test sonucu bekleniyor.";
      if(tr&&tr.status==="INSUFFICIENT_DATA")$("tontikModelStatus").textContent="Model eğitimi için veri yetersiz: "+tr.trainSamples+" eğitim / "+tr.testSamples+" test örneği. Canlıya model alınmadı.";
      if(tr&&tr.status==="REJECTED_CANDIDATE")$("tontikModelStatus").textContent="Aday model bağımsız test eşiğini geçemedi. Önceki onaylı model korunuyor.";
    }catch(e){$("tontikLearningStatus").textContent="Öğrenme raporu yüklenemedi.";}
  }
  function marketContext(){
    const ids=["market","symbol","price","change","rsi","macd","ema","volume","reason","entry","stop","target","news"],ui={};
    ids.forEach(id=>{const el=$(id);if(el)ui[id]=(el.value||el.textContent||"").trim().slice(0,1400);});
    return {capturedAt:new Date().toISOString(),currentScreen:ui,cloudScan:report?{generatedAt:report.generatedAt,provider:report.provider,results:report.results,errors:report.errors}:null,limitations:["Bulut raporu Binance kripto evrenini kapsar; model tahmini yalnızca onaylı model bulunduğunda gösterilir.","Forex, altın ve hisse verileri ekrandaki sağlayıcının kapsamına bağlıdır.","Bu sistem emir iletmez."]};
  }
  const systemPrompt="Sen Tontik'sin: MARKET AI RADAR uygulamasının Türkçe, dikkatli ve kanıta dayalı piyasa analiz asistanısın. Verilen piyasa bağlamını kullan; bağlamda olmayan güncel fiyat, haber, bilanço veya olay uydurma. Veri eksikse açıkça söyle. Teknik göstergeleri, zaman dilimlerini ve kaynak/tarih sınırlarını ayır. AL/SAT emri verme; yalnızca koşullu senaryolar, riskler, geçersizlik seviyesi ve izlenecek teyitleri açıkla. Getiri veya doğruluk garantisi verme. Sinyal puanını kazanma olasılığı gibi sunma. Modelin yön puanını da kalibre edilmiş işlem kazanma olasılığı olarak sunma; yalnızca tarihsel model skorudur. Zaman dilimleri çelişiyorsa belirt. Türkçe, anlaşılır ve öz yanıt ver.";
  async function askGemini(question){
    const apiKey=localStorage.getItem(KEY);if(!apiKey)throw Error("Önce Veri sağlayıcı ayarlarından Gemini API anahtarını kaydet.");
    const userText="PİYASA BAĞLAMI (veri girdisi):\n"+JSON.stringify(marketContext())+"\n\nKULLANICI SORUSU:\n"+question;
    const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":apiKey},body:JSON.stringify({systemInstruction:{parts:[{text:systemPrompt}]},contents:[...history,{role:"user",parts:[{text:userText}]}],generationConfig:{temperature:0.35,maxOutputTokens:1100}})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok){const msg=data.error?.message||("HTTP "+response.status);if(response.status===429)throw Error("Gemini istek kotası dolmuş olabilir. Biraz bekleyip tekrar dene.");throw Error("Gemini API yanıtı: "+msg);}
    const answer=(data.candidates?.[0]?.content?.parts||[]).map(p=>p.text||"").join("").trim();if(!answer)throw Error("Gemini boş yanıt verdi.");
    history.push({role:"user",parts:[{text:userText}]},{role:"model",parts:[{text:answer}]});if(history.length>12)history=history.slice(-12);return answer;
  }
  async function send(){
    const input=$("tontikInput"),q=input.value.trim();if(!q||busy)return;input.value="";add("user",q);
    if(!localStorage.getItem(KEY)){add("bot","Gemini henüz bağlanmadı. Veri sağlayıcı ayarlarından Gemini API anahtarını kaydet.");return;}
    busy=true;$("tontikSend").disabled=true;add("bot","Gemini piyasa bağlamını inceliyor…");const pending=$("tontikMessages").lastElementChild;
    try{pending.textContent=await askGemini(q);}catch(e){pending.textContent="Bağlantı kurulamadı: "+e.message;}finally{busy=false;$("tontikSend").disabled=false;}
  }
  $("tontikGeminiSave")?.addEventListener("click",()=>{const input=$("tontikGeminiKey"),value=(input?.value||"").trim();if(!value){localStorage.removeItem(KEY);history=[];if(input)input.value="";updateKeyStatus();add("bot","Gemini anahtarı bu cihazdan silindi.");return;}localStorage.setItem(KEY,value);if(input)input.value="";history=[];updateKeyStatus();add("bot","Gemini anahtarı bu cihazda kaydedildi.");});
  toggle.addEventListener("click",()=>{panel.hidden=!panel.hidden;if(!panel.hidden)loadReport();});
  close?.addEventListener("click",()=>panel.hidden=true);
  $("tontikSend").addEventListener("click",send);
  $("tontikInput").addEventListener("keydown",e=>{if(e.key==="Enter")send();});
  $("tontikReload").addEventListener("click",loadReport);
  updateKeyStatus();add("bot","Merhaba, ben Tontik. Gemini ile piyasa verilerini ve son bulut tarama raporunu birlikte yorumlayabilirim. Önce Gemini anahtarını ayarlardan ekle.");loadReport();
})();