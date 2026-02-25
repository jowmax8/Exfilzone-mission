/* ExfilZone Tracker PWA (offline) */
const $ = (id)=>document.getElementById(id);

const locMap = {
  any: "Qualquer",
  suburbs: "Subúrbios",
  resort: "Resort",
  dam: "Represa",
  tunnel: "Túnel",
  metro: "Metrô",
  multi: "Vários",
  dam_resort: "Represa/Resort"
};

function escapeHtml(s){
  return String(s ?? "").replace(/[&<>"']/g, (m)=>({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" }[m]));
}

function pmcLabel(v){
  const t = String(v || "").trim().toLowerCase();
  if(!t || t==="any" || t==="qualquer") return {text:"Qualquer", cls:"amber"};
  if(t==="pmc") return {text:"PMC", cls:"green"};
  if(t==="scav" || t==="scavenger" || t==="scavengers") return {text:"SCAV", cls:"teal"};
  if(t.includes("pmc") && t.includes("scav")) return {text:"PMC ou SCAV", cls:"amber"};
  return {text:String(v), cls:"amber"};
}

const LS_KEY = "exfilzone_progress_v1"; // { doneById: {id:true}, openId: '...', pinned: {...} }
function loadProgress(){
  try{
    return JSON.parse(localStorage.getItem(LS_KEY)) || {doneById:{}, openId:null};
  }catch(e){
    return {doneById:{}, openId:null};
  }
}
function saveProgress(p){ localStorage.setItem(LS_KEY, JSON.stringify(p)); }

let DATA = { merchants:[], missions:[] };
let TITLES_EN = {};
let progress = loadProgress();
let activeTrader = "all";

async function loadData(){
  const [seed, titles] = await Promise.all([
    fetch("data/seed.json", {cache:"no-store"}).then(r=>r.json()),
    fetch("data/titles_en.json", {cache:"no-store"}).then(r=>r.json()).catch(()=>({}))
  ]);
  DATA = seed;
  TITLES_EN = titles || {};
}

function buildTips(m){
  const tips = [];
  const obj = (m.objective_pt || "").toLowerCase();
  const loc = (m.location || "").toLowerCase();

  if(loc && loc !== "any") tips.push("Faça essa missão no mapa " + (locMap[loc] || m.location) + ".");
  else tips.push("Essa missão pode ser feita em qualquer mapa.");

  const role = pmcLabel(m.pmc_scav);
  if(role.text === "Qualquer") tips.push("Pode ser feita como PMC ou SCAV.");
  else tips.push("Recomendado fazer como " + role.text + ".");

  if(obj.includes("extrai") || obj.includes("extrair")) tips.push("Priorize sobrevivência: faça o objetivo e já planeje uma rota de extração segura.");
  if(obj.includes("encontre") || obj.includes("localize") || obj.includes("ir ao") || obj.includes("vá até")) tips.push("Explore com calma e use pontos de referência para achar o objetivo.");
  if(obj.includes("marque") || obj.includes("marcar")) tips.push("Se for marcação, leve o item marcador e marque cedo para reduzir risco.");
  if(obj.includes("foto") || obj.includes("fotograf")) tips.push("Para fotos, tente fazer em momentos mais seguros e evite áreas muito movimentadas.");
  if(obj.includes("elimine") || obj.includes("eliminar") || obj.includes("matar")) tips.push("Para combate, jogue com cover e consistência. Melhor ir seguro do que rushar.");
  if(obj.includes("chefe") || obj.includes("iron wolf") || obj.includes("butcher")) tips.push("Missão de chefe: vá bem equipado, use granadas e respeite a IA.");
  if(obj.includes("found in raid") || obj.includes("encontrados em raid") || obj.includes("encontrado em raid")) tips.push("Exige Found in Raid: pegue em raid e extraia vivo para contar.");
  if(obj.includes("chave")) tips.push("Se precisar de chave, confirme antes de entrar. Se não tiver, foque em outras missões/loot.");

  const req = Array.isArray(m.required_items) ? m.required_items : [];
  if(req.length){
    const names = req.map(it => (typeof it==="string") ? it : (it.name_pt || it.name || it.item || "Item"));
    tips.push("Separe os itens requeridos: " + names.slice(0,3).join(", ") + (names.length>3 ? "…" : "") + ".");
  }

  if(loc === "suburbs") tips.push("No Subúrbios, combine com outras tarefas do mesmo mapa para otimizar.");
  if(loc === "resort") tips.push("No Resort, prefira rotas com cobertura e cuidado com áreas abertas.");
  if(loc === "dam") tips.push("Na Represa, atenção às linhas de visão longas; leve mira/óptica se puder.");
  if(loc === "metro") tips.push("No Metrô, use áudio a seu favor e evite correr em corredores estreitos.");

  return tips.slice(0,7);
}

function buildGuidePt(m){
  const steps = [];
  const obj = (m.objective_pt || "").trim();
  const map = locMap[(m.location||"").toLowerCase()] || (m.location||"Qualquer");
  const role = pmcLabel(m.pmc_scav).text;

  steps.push("Prepare-se para entrar como " + role + " e selecione o mapa " + map + ".");
  if(obj) steps.push("Objetivo: " + obj);
  const req = Array.isArray(m.required_items) ? m.required_items : [];
  if(req.length){
    const items = req.map(it => (typeof it==="string") ? it : ((it.qty? it.qty + "× ":"") + (it.name_pt || it.name || it.item || "Item")) );
    steps.push("Leve/separe: " + items.join(", ") + ".");
  }
  if(/marc|marca/i.test(obj)) steps.push("Leve o item de marcação (se necessário) e marque os locais no começo da raid.");
  if(/foto|fotograf/i.test(obj)) steps.push("Chegue no local, garanta segurança e faça as fotos com calma.");
  if(/elimin|matar|elimine/i.test(obj)) steps.push("Foque em eliminar alvos com segurança (cover + ângulos).");
  if(/entreg|colocar|coloque|deposit/i.test(obj)) steps.push("Após coletar/entregar, priorize extração para garantir o progresso.");
  if(/extrai|extrair/i.test(obj)) steps.push("Finalize extraindo vivo pela rota mais segura.");
  return steps.slice(0,6);
}

function matchesRole(m, role){
  if(role==="all") return true;
  const t = String(m.pmc_scav||"").toLowerCase();
  if(role==="qualquer") return t==="qualquer" || t==="any" || !t;
  if(role==="pmc") return t==="pmc";
  if(role==="scav") return t==="scav" || t.includes("scav");
  if(role==="pmc_scav") return t.includes("pmc") && t.includes("scav");
  return true;
}
function matchesMap(m, map){
  if(map==="all") return true;
  return String(m.location||"").toLowerCase() === map.toLowerCase();
}

function computeCounts(missions){
  const total = missions.length;
  const done = missions.filter(m=>!!progress.doneById[m.id]).length;
  return {total, done, open: total-done};
}

function renderSidebar(){
  const list = $("merchantList");
  list.innerHTML = "";

  const byTrader = {};
  for(const m of DATA.missions){
    const t = m.traderId || "unknown";
    if(!byTrader[t]) byTrader[t] = {total:0, done:0};
    byTrader[t].total++;
    if(progress.doneById[m.id]) byTrader[t].done++;
  }

  const allCounts = computeCounts(DATA.missions);
  list.appendChild(makeMerchantButton({id:"all", nome:"Todos"}, allCounts, activeTrader==="all"));

  for(const merch of DATA.merchants){
    const c = byTrader[merch.id] || {total:0, done:0};
    list.appendChild(makeMerchantButton(merch, {total:c.total, done:c.done, open:c.total-c.done}, activeTrader===merch.id));
  }
}

function makeMerchantButton(merch, counts, active){
  const btn = document.createElement("div");
  btn.className = "mbtn" + (active ? " active":"");
  const pct = counts.total ? Math.round((counts.done/counts.total)*100) : 0;
  btn.innerHTML = `
    <div class="left">
      <div class="name">${escapeHtml(merch.nome)}</div>
      <div class="pwrap"><div class="pbar" style="width:${pct}%"></div></div>
    </div>
    <div class="badge">${counts.done}/${counts.total}</div>
  `;
  btn.addEventListener("click", ()=>{
    activeTrader = merch.id;
    renderAll();
  });
  return btn;
}

function renderCounters(filtered){
  const c = computeCounts(filtered);
  $("counters").innerHTML = `
    <div class="counter">Total: <b>${c.total}</b></div>
    <div class="counter">Pendentes: <b>${c.open}</b></div>
    <div class="counter">Completas: <b>${c.done}</b></div>
  `;
}

function getEnglishTitle(m){
  const t = m.traderId;
  const o = String(m.order ?? "");
  const fromMap = (TITLES_EN?.[t]?.[o]) || "";
  return m.title_en || fromMap || "";
}

function sortMissions(list, sort){
  const arr = [...list];
  if(sort==="order"){
    arr.sort((a,b)=>(a.order||0)-(b.order||0));
  }else if(sort==="title"){
    arr.sort((a,b)=>String(a.title_pt||a.title||"").localeCompare(String(b.title_pt||b.title||""), "pt-BR"));
  }else if(sort==="map"){
    arr.sort((a,b)=>String(a.location||"").localeCompare(String(b.location||""), "pt-BR"));
  }else{
    // trader_order
    const idx = Object.fromEntries(DATA.merchants.map((m,i)=>[m.id,i]));
    arr.sort((a,b)=>{
      const ia = idx[a.traderId] ?? 999;
      const ib = idx[b.traderId] ?? 999;
      if(ia!==ib) return ia-ib;
      return (a.order||0)-(b.order||0);
    });
  }
  return arr;
}

function renderList(){
  const q = ($("q").value || "").trim().toLowerCase();
  const status = $("status").value;
  const map = $("map").value;
  const role = $("role").value;
  const sort = $("sort").value;

  let missions = DATA.missions;

  if(activeTrader !== "all"){
    missions = missions.filter(m=>m.traderId===activeTrader);
  }
  if(status==="open") missions = missions.filter(m=>!progress.doneById[m.id]);
  if(status==="done") missions = missions.filter(m=>!!progress.doneById[m.id]);
  if(map!=="all") missions = missions.filter(m=>matchesMap(m, map));
  if(role!=="all") missions = missions.filter(m=>matchesRole(m, role));

  if(q){
    missions = missions.filter(m=>{
      const hay = [
        m.title_pt, m.title, m.objective_pt, m.location, m.traderId,
        getEnglishTitle(m),
        ...(Array.isArray(m.required_items)? m.required_items.map(it=> (typeof it==="string")?it:(it.name_pt||it.name||"")):[])
      ].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }

  missions = sortMissions(missions, sort);

  renderCounters(missions);

  const root = $("list");
  root.innerHTML = "";
  for(const m of missions){
    root.appendChild(renderCard(m));
  }
}

function renderCard(m){
  const card = document.createElement("div");
  card.className = "card";

  const titlePt = escapeHtml(m.title_pt || m.title || "");
  const titleEnRaw = getEnglishTitle(m);
  const titleEn = titleEnRaw ? escapeHtml(titleEnRaw) : "";
  const title = titleEn && titleEn.toLowerCase() !== titlePt.toLowerCase()
    ? `${titlePt} <span style="font-size:11px; opacity:.6; font-weight:700">(${titleEn})</span>`
    : titlePt;

  const subt = escapeHtml(m.objective_pt || "");
  const map = locMap[(m.location||"").toLowerCase()] || escapeHtml(m.location||"");
  const role = pmcLabel(m.pmc_scav);
  const done = !!progress.doneById[m.id];
  const open = (progress.openId === m.id);

  const top = document.createElement("div");
  top.className = "cardTop";
  top.innerHTML = `
    <div class="check"><input type="checkbox" ${done ? "checked":""} aria-label="Completa"></div>
    <div class="num">${escapeHtml(m.order ?? "")}</div>
    <div class="titleBlock">
      <div class="t">${title}</div>
      <div class="subt">${subt}</div>
    </div>
    <div class="meta">
      <div class="tag teal">${escapeHtml(map)}</div>
      <div class="tag ${role.cls}">${escapeHtml(role.text)}</div>
      <div class="chev">${open ? "▾" : "▸"}</div>
    </div>
  `;

  const cb = top.querySelector("input");
  cb.addEventListener("click", (ev)=>{
    ev.stopPropagation();
    progress.doneById[m.id] = cb.checked;
    if(!cb.checked) delete progress.doneById[m.id];
    saveProgress(progress);
    renderSidebar();
    renderList();
  });

  top.addEventListener("click", ()=>{
    progress.openId = (progress.openId === m.id) ? null : m.id;
    saveProgress(progress);
    renderList();
  });

  const body = document.createElement("div");
  body.className = "body" + (open ? " open":"");

  const req = Array.isArray(m.required_items) ? m.required_items : [];
  const reqHtml = req.length
    ? `<div class="items">` + req.map(it=>{
        if(typeof it==="string") return `<span class="itemchip">${escapeHtml(it)}</span>`;
        const name = escapeHtml(it.name_pt || it.name || it.item || "Item");
        const qty = it.qty ? `<b>${escapeHtml(it.qty)}</b>× ` : "";
        const icon = it.icon ? `<img src="${escapeHtml(it.icon)}" alt="">` : "";
        return `<span class="itemchip">${icon}${qty}${name}</span>`;
      }).join("") + `</div>`
    : "—";

  const tips = buildTips(m);
  const guide = buildGuidePt(m);

  body.innerHTML = `
    <div class="kv"><b>Objetivo:</b> ${escapeHtml(m.objective_pt || "")}</div>
    <div class="kv"><b>Comerciante:</b> ${escapeHtml((DATA.merchants.find(x=>x.id===m.traderId)?.nome) || m.traderId || "")}</div>
    <div class="kv"><b>Tipo:</b> <span class="tag ${role.cls}">${escapeHtml(role.text)}</span></div>
    <div class="kv"><b>Itens requeridos:</b> ${reqHtml}</div>

    <div class="tip">
      <h4>Dicas</h4>
      <ul>${tips.map(t=>`<li>${escapeHtml(t)}</li>`).join("")}</ul>
    </div>

    <div class="guide">
      <h4>Guia (PT-BR)</h4>
      <ol>${guide.map(s=>`<li>${escapeHtml(s)}</li>`).join("")}</ol>
    </div>
  `;

  card.appendChild(top);
  if(open) card.appendChild(body);
  return card;
}

function renderAll(){
  renderSidebar();
  renderList();
}

function showError(msg){
  $("errors").innerHTML = `<div class="notice">${escapeHtml(msg)}</div>`;
}

function clearError(){ $("errors").innerHTML = ""; }

function exportProgress(){
  const blob = new Blob([JSON.stringify(progress, null, 2)], {type:"application/json"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "exfilzone_progresso.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function importProgressFile(file){
  const fr = new FileReader();
  fr.onload = ()=>{
    try{
      const obj = JSON.parse(String(fr.result || "{}"));
      if(obj && typeof obj === "object"){
        progress = Object.assign({doneById:{}, openId:null}, obj);
        saveProgress(progress);
        renderAll();
      }
    }catch(e){
      alert("Arquivo inválido.");
    }
  };
  fr.readAsText(file);
}

function setOfflinePill(){
  const el = $("pillOffline");
  const upd = ()=>{
    el.textContent = navigator.onLine ? "Online" : "Offline";
    el.style.borderColor = navigator.onLine ? "rgba(57,255,136,.22)" : "rgba(255,209,102,.22)";
  };
  window.addEventListener("online", upd);
  window.addEventListener("offline", upd);
  upd();
}

// PWA SW
async function registerSW(){
  if(!("serviceWorker" in navigator)) return;
  try{
    await navigator.serviceWorker.register("sw.js");
  }catch(e){
    // file:// will fail; that's ok
  }
}

async function boot(){
  try{
    await loadData();
    setOfflinePill();
    // listeners
    ["q","status","map","role","sort"].forEach(id=>{
      $(id).addEventListener("input", renderList);
      $(id).addEventListener("change", renderList);
    });
    $("btnReload").addEventListener("click", async ()=>{
      await loadData();
      renderAll();
    });
    $("btnReset").addEventListener("click", ()=>{
      if(confirm("Apagar todo o progresso salvo neste aparelho?")){
        progress = {doneById:{}, openId:null};
        saveProgress(progress);
        renderAll();
      }
    });
    $("btnExport").addEventListener("click", exportProgress);
    $("btnImport").addEventListener("click", ()=> $("fileImport").click());
    $("fileImport").addEventListener("change", (e)=>{
      const f = e.target.files?.[0];
      if(f) importProgressFile(f);
      e.target.value = "";
    });

    renderAll();
    registerSW();
  }catch(e){
    showError("Falha ao carregar dados locais. Verifique se os arquivos data/seed.json e data/titles_en.json estão no lugar. " + (e?.message||""));
    console.error(e);
  }
}

boot();