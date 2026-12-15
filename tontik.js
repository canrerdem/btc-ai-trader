(() => {
  const $ = id => document.getElementById(id);
  const panel = $("tontikPanel"), toggle = $("tontikToggle"), close = $("tontikClose");
  if (!panel || !toggle) return;
  let report = null;
  const add = (who, message) => {
    const el = document.createElement("div");
    el.className = "tontik-msg " + who;
    el.textContent = message;
    $("tontikMessages").append(el);
    $("tontikMessages").scrollTop = $("tontikMessages").scrollHeight;
  };
  const fmt = n => Number(n).toLocaleString("tr-TR", {maximumFractionDigits: 5});
  async function loadReport() {
    $("tontikScanStatus").textContent = "Son tarama raporu kontrol ediliyor…";
    try {
      const r = await fetch("./tontik-report.json?ts=" + Date.now(), {cache:"no-store"});
      if (!r.ok) throw Error("Henüz tarama raporu yayımlanmamış.");
      report = await r.json();
      const date = new Date(report.generatedAt).toLocaleString("tr-TR");
      $("tontikScanStatus").textContent = "Son bulut taraması: " + date + " · " + report.results.length + " analiz";
      const best = [...report.results].sort((a,b)=>b.score-a.score);
      $("tontikReport").replaceChildren();
      best.forEach(x => {
        const item = document.createElement("div");
        item.className = "tontik-result";
        const left = document.createElement("span");
        left.textContent = x.symbol + " · " + x.interval.toUpperCase();
        const right = document.createElement("b");
        right.textContent = x.signal + " · " + x.score + "/90";
        item.append(left,right);
        $("tontikReport").append(item);
      });
    } catch(e) {
      $("tontikScanStatus").textContent = e.message + " İlk otomatik tarama tamamlandığında burada görünecek.";
    }
  }
  function answer(q) {
    const s = q.toLocaleLowerCase("tr-TR");
    if (!report) return "Henüz bulut tarama raporu yok. GitHub Actions ilk taramayı tamamladığında sonuçları burada göstereceğim.";
    const rows = report.results || [];
    const match = rows.find(x => s.includes(x.symbol.toLowerCase()) || (x.symbol==="BTCUSDT" && (s.includes("bitcoin")||s.includes("btc"))));
    if (match) return match.symbol + " (" + match.interval + "): " + match.signal + ". Puan " + match.score + "/90, RSI " + match.rsi + ", son fiyat " + fmt(match.price) + ". " + match.reasons.join("; ") + ". Bu yalnızca teknik taramadır; işlem emri değildir.";
    if (s.includes("en iyi") || s.includes("fırsat") || s.includes("sinyal")) {
      const picks = rows.filter(x=>x.signal!=="BEKLE").sort((a,b)=>b.score-a.score).slice(0,4);
      return picks.length ? "Son taramada öne çıkan koşullar: " + picks.map(x=>x.symbol+" "+x.interval+" "+x.signal+" ("+x.score+"/90)").join(" · ") + ". 1 saat ve 4 saat sonuçları farklıysa çelişki/teyit eksikliği olarak değerlendirilmelidir." : "Son taramada güçlü yönlü koşul oluşmadı; beklemek daha temkinli.";
    }
    if (s.includes("nasıl") || s.includes("ne yap") || s.includes("öner")) return "Önce 1 saat ve 4 saat yönlerinin aynı olup olmadığına, RSI aşırılıklarına, hacim teyidine ve stop mesafesine bak. Bu panel otomatik emir vermez.";
    return "Son tarama raporunu okuyabiliyorum. BTC, ETH, BNB, SOL veya XRP için sembolü yazabilir ya da “fırsatları göster” diyebilirsin. Analizler kural tabanlıdır; kendi kendine strateji değiştirmez.";
  }
  function send() {
    const input=$("tontikInput"), q=input.value.trim();
    if(!q)return;
    add("user",q); input.value="";
    add("bot",answer(q));
  }
  toggle.addEventListener("click",()=>{panel.hidden=!panel.hidden;if(!panel.hidden)loadReport()});
  close?.addEventListener("click",()=>panel.hidden=true);
  $("tontikSend").addEventListener("click",send);
  $("tontikInput").addEventListener("keydown",e=>{if(e.key==="Enter")send()});
  $("tontikReload").addEventListener("click",loadReport);
  add("bot","Merhaba. Ben Tontik. Bulut tarama raporunu okuyup teknik koşulları açıklayabilirim. İlk rapor gelene kadar tarama durumu beklemede olabilir.");
  loadReport();
})();