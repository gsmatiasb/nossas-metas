// Nossas Metas — app compartilhado (Firebase Auth + Firestore).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, onSnapshot, query, where, addDoc, updateDoc, deleteDoc, setDoc, arrayUnion, arrayRemove
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

/* ================= constants ================= */
const AREAS = {
  saude:{label:"Saúde",v:"--a-saude"}, estudo:{label:"Estudo",v:"--a-estudo"},
  financeiro:{label:"Financeiro",v:"--a-dinheiro"}, outros:{label:"Outros",v:"--a-carreira"}
};
const UNITS = ["vezes","páginas","km","horas","aulas","capítulos","R$"];
const MONTHS = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const DOW = ["dom","seg","ter","qua","qui","sex","sáb"];
const DOWL = ["domingo","segunda","terça","quarta","quinta","sexta","sábado"];
const WEEK_MSG = [
  "Primeira semana do mês fechada. Começou bem.",
  "Mais uma semana com tudo cumprido. O ritmo está vindo.",
  "Terceira semana fechada. Você não parou.",
  "Quarta semana completa. Falta pouco.",
  "Última semana do mês fechada. Que venha o próximo."
];
const SLOTS = [
  {id:"polaroid", label:"Polaroid", where:"topo da página Metas"},
  {id:"selo", label:"Selo", where:"ao lado de “metas do mês”"},
  {id:"recorte", label:"Recorte", where:"fim da página Metas"},
  {id:"analise", label:"Foto da análise", where:"topo da página Análise"}
];
const CASAL = "casal";

/* ================= firebase ================= */
const configured = firebaseConfig && firebaseConfig.apiKey && !/COLE/i.test(firebaseConfig.apiKey);
let auth = null, db = null;
if (configured){
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  try { db = initializeFirestore(app, {localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()})}); }
  catch(e){ db = getFirestore(app); }
}

/* ================= state ================= */
const now0 = new Date();
const S = {
  uid: null, profiles: {}, goals: [], photos: {},
  y: now0.getFullYear(), m: now0.getMonth()
};
let unsubs = [], goalsUnsub = null, onboardingShown = false;

/* ================= helpers ================= */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const photoOk = src => typeof src === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(src);
const ym = () => `${S.y}-${S.m + 1}`;
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function monthInfo(y = S.y, m = S.m){
  const days = new Date(y, m + 1, 0).getDate();
  let weeks = [], start = 1;
  for (let d = 1; d <= days; d++){
    if (new Date(y, m, d).getDay() === 0 || d === days){ weeks.push([start, d]); start = d + 1; }
  }
  if (weeks.length > 1 && weeks[0][1] - weeks[0][0] < 2){ weeks[1][0] = 1; weeks.shift(); }
  const l = weeks.length;
  if (l > 1 && weeks[l-1][1] - weeks[l-1][0] < 2){ weeks[l-2][1] = weeks[l-1][1]; weeks.pop(); }
  return {days, weeks};
}
const WEEKS = () => monthInfo().weeks;
function todayIdx(){ // day of the viewed month that is "today": 0 = month not started, days+1 = month over
  const n = new Date();
  if (n.getFullYear() === S.y && n.getMonth() === S.m) return n.getDate();
  return (n.getFullYear() < S.y || (n.getFullYear() === S.y && n.getMonth() < S.m)) ? 0 : monthInfo().days + 1;
}
const weekOf = d => WEEKS().findIndex(([a,b]) => d >= a && d <= b);
const curWeek = () => { const t = todayIdx(), w = WEEKS(); if (t === 0) return 0; if (t > monthInfo().days) return w.length - 1; return weekOf(t); };
const range = g => g.period === "m" ? [1, monthInfo().days] : (WEEKS()[g.week - 1] || [1, monthInfo().days]);

const partnerUid = () => Object.keys(S.profiles).find(u => u !== S.uid) || null;
const keyOf = uid => uid === CASAL ? "c" : (S.profiles[uid]?.color || (uid === S.uid ? (S.profiles[partnerUid()]?.color === "g" ? "p" : "g") : (myKey() === "g" ? "p" : "g")));
const myKey = () => S.profiles[S.uid]?.color || "g";
const uidOfKey = k => k === "c" ? CASAL : (Object.keys(S.profiles).find(u => S.profiles[u].color === k) || null);
const name = uid => uid === CASAL ? "Nós dois" : (S.profiles[uid]?.name || (uid === S.uid ? "Você" : "Seu par"));
const first = uid => name(uid).split(" ")[0];
const ownerOrder = () => [S.uid, partnerUid() || "__partner", CASAL];
const canEdit = g => g.owner === S.uid || g.owner === CASAL;
const sum = g => (g.logs || []).reduce((n, l) => n + (+l.amount || 0), 0);
const isDone = g => sum(g) >= g.target;
const dateOf = d => new Date(S.y, S.m, d);
const fmtN = n => (Math.round(n * 10) / 10).toLocaleString("pt-BR");
function fmtAmt(n, unit){
  if (unit === "R$") return "R$ " + fmtN(n);
  const sing = {vezes:"vez", páginas:"página", aulas:"aula", horas:"hora", capítulos:"capítulo"};
  return n === 1 && sing[unit] ? `1 ${sing[unit]}` : `${fmtN(n)} ${unit}`;
}
const progText = g => g.unit === "R$" ? `R$ ${fmtN(sum(g))} de ${fmtN(g.target)}` : g.unit === "vezes" ? `${fmtN(sum(g))} de ${fmtN(g.target)}` : `${fmtN(sum(g))} de ${fmtAmt(g.target, g.unit)}`;
const mshort = () => MONTHS[S.m].slice(0, 3);
const dateShort = d => `${DOW[dateOf(d).getDay()]}, ${d} ${mshort()}`;
const dateLong = d => `${DOWL[dateOf(d).getDay()]}, ${d} de ${MONTHS[S.m]}`;
const completedOn = g => { let s = 0; for (const l of [...(g.logs || [])].sort((a,b) => a.day - b.day)){ s += +l.amount; if (s >= g.target) return l.day; } return null; };
const areaStyle = a => `--area:var(${(AREAS[a] || AREAS.outros).v})`;
const areaLabel = a => (AREAS[a] || AREAS.outros).label;

function avatar(uid, s, src){
  if (uid === CASAL){
    const k = Math.round(s * .78);
    return `<span class="avpair" style="width:${Math.round(k * 1.6)}px">${avatar(S.uid, k)}<span style="margin-left:-${Math.round(k * .42)}px;display:inline-flex">${avatar(partnerUid() || "__partner", k)}</span></span>`;
  }
  const key = keyOf(uid);
  const img = src !== undefined ? src : S.profiles[uid]?.photo;
  if (photoOk(img)) return `<span class="av" data-o="${key}" style="width:${s}px;height:${s}px;background-image:url(${img});background-size:cover;background-position:center"></span>`;
  const letter = S.profiles[uid]?.name ? S.profiles[uid].name.charAt(0).toUpperCase() : "?";
  return `<span class="av ini" data-o="${key}" style="width:${s}px;height:${s}px;font-size:${Math.round(s * .42)}px">${esc(letter)}</span>`;
}
const ICON_CHECK = '<svg viewBox="0 0 24 24"><path d="M5.5 12.5l4.2 4.2L18.5 8"/></svg>';
const ICON_PLUS = '<svg viewBox="0 0 24 24" class="plus"><path d="M12 6v12M6 12h12"/></svg>';

/* ================= springs ================= */
const supportsLinear = !!(window.CSS && CSS.supports && CSS.supports("transition-timing-function", "linear(0, 1)"));
function springCurve(damping = 1, response = .4){
  const k = (2 * Math.PI / response) ** 2, c = 4 * Math.PI * damping / response;
  let x = 0, v = 0, t = 0; const h = 1 / 240, pts = [0];
  while (t < 2.5){
    for (let i = 0; i < 4; i++){ const a = k * (1 - x) - c * v; v += a * h; x += v * h; t += h; }
    pts.push(x);
    if (t > .05 && Math.abs(1 - x) < .002 && Math.abs(v) < .03) break;
  }
  const duration = Math.round(t * 1000);
  if (!supportsLinear) return {easing: damping < 1 ? "cubic-bezier(.34,1.45,.64,1)" : "cubic-bezier(.22,1,.36,1)", duration};
  pts.push(1);
  return {easing: `linear(${pts.map(p => +p.toFixed(4)).join(", ")})`, duration};
}
const SOFT = springCurve(1, .45), BOUNCY = springCurve(.7, .42), SNAP = springCurve(1, .32);
document.documentElement.style.setProperty("--spring-soft", SOFT.easing);
document.documentElement.style.setProperty("--spring-bouncy", BOUNCY.easing);
const anim = (el, kf, curve = SOFT, extra = {}) => el && el.animate(kf, reduce ? {duration: 1, fill: extra.fill} : {duration: curve.duration, easing: curve.easing, ...extra});

class Spring {
  constructor(x, on){ this.x = x; this.v = 0; this.on = on; this.raf = 0; }
  stop(){ cancelAnimationFrame(this.raf); this.raf = 0; }
  set(x){ this.stop(); this.x = x; this.v = 0; this.on(x); }
  to(target, {damping = 1, response = .4, velocity} = {}, done){
    this.stop();
    if (velocity !== undefined) this.v = velocity;
    if (reduce){ this.x = target; this.v = 0; this.on(target); done && done(); return; }
    const k = (2 * Math.PI / response) ** 2, c = 4 * Math.PI * damping / response;
    let last = performance.now();
    const step = now => {
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
      for (let i = 0; i < n; i++){ const a = k * (target - this.x) - c * this.v; this.v += a * h; this.x += this.v * h; }
      if (Math.abs(target - this.x) < .4 && Math.abs(this.v) < 8){ this.x = target; this.v = 0; this.on(target); this.raf = 0; done && done(); return; }
      this.on(this.x); this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }
}
const project = (v, d = .998) => (v / 1000) * d / (1 - d);
const rubber = (o, dim, c = .55) => (o * dim * c) / (dim + c * Math.abs(o));

/* ================= writes + error reporting ================= */
const fail = e => {
  console.error(e);
  toast(e && e.code === "permission-denied" ? "Sem permissão. Confira os e-mails nas regras do Firestore." : "Não deu para salvar. Tente de novo.");
};
// Any unexpected error shows up on screen instead of silently freezing a button.
addEventListener("error", e => { console.error(e.error || e.message); toast("Algo deu errado. Feche e abra o app de novo."); });
addEventListener("unhandledrejection", e => { console.error(e.reason); });
const goalRef = id => doc(db, "goals", id);
function localGoal(id){ return S.goals.find(g => g.id === id); }

/* ================= METAS ================= */
let selWeek = 1, chipsScrolledTo = "";

function goalCard(g){
  const done = isDone(g), [a] = range(g), t = todayIdx(), future = a > t;
  const pct = Math.min(100, sum(g) / g.target * 100);
  const logs = [...(g.logs || [])].sort((x, y) => y.day - x.day || (y.at || 0) - (x.at || 0));
  const shown = logs.slice(0, 3), mine = canEdit(g);
  const el = document.createElement("div");
  el.className = "goal press" + (done ? " done" : "");
  el.dataset.o = keyOf(g.owner); el.dataset.id = g.id;
  const checkBtn = mine || done
    ? `<button class="check" type="button" aria-label="${done ? "Meta concluída, ver detalhes" : "Registrar progresso"}" ${future && !done ? "disabled" : ""}>${done ? ICON_CHECK : ICON_PLUS}</button>` : "";
  el.innerHTML = `<div class="goal-top">
      <div class="col"><span class="area-tag" style="${areaStyle(g.area)}">${areaLabel(g.area)}</span><span class="ttl">${esc(g.title)}</span></div>${checkBtn}
    </div>
    <div class="gprog"><div class="gbar"><i style="width:${pct}%"></i></div><span class="val num">${done ? "concluída · " + dateShort(completedOn(g)) : future ? "começa " + dateShort(a) : progText(g)}</span></div>
    ${shown.length ? `<div class="logs">${shown.map(l => `<div class="log"><span class="dt">${dateShort(l.day)}</span><span class="wh">${esc(fmtAmt(+l.amount, g.unit))}${l.note ? ` <i>· ${esc(l.note)}</i>` : ""}${g.owner === CASAL && l.by ? ` <span class="by">por ${esc(first(l.by))}</span>` : ""}</span></div>`).join("")}${logs.length > 3 ? `<span class="more">+ ${logs.length - 3} registro${logs.length - 3 > 1 ? "s" : ""}</span>` : ""}</div>` : ""}`;
  const cb = el.querySelector(".check");
  if (cb) cb.addEventListener("click", e => { e.stopPropagation(); done || !mine ? openDetail(g.id) : openLog(g.id); });
  el.addEventListener("click", () => openDetail(g.id));
  return el;
}
function ringSvg(done, total){
  const C = 2 * Math.PI * 20, p = total ? done / total : 0;
  return `<svg class="ring" viewBox="0 0 52 52"><circle class="bg" cx="26" cy="26" r="20"/><circle class="fg" cx="26" cy="26" r="20" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - p)}"/><text x="26" y="30.5" text-anchor="middle">${total ? Math.round(p * 100) + "%" : "–"}</text></svg>`;
}
const sortGoals = list => list.sort((a, b) => (a.created || 0) - (b.created || 0));

function renderMetas(){
  const W = WEEKS(), cw = curWeek() + 1, t = todayIdx();
  if (selWeek > W.length) selWeek = W.length;
  const label = t >= 1 && t <= monthInfo().days ? dateLong(t) : `${MONTHS[S.m]} ${S.y}`;
  $("m-eyebrow").textContent = label;
  const chips = $("wk-chips"); chips.innerHTML = "";
  W.forEach(([a, b], i) => {
    const w = i + 1, btn = document.createElement("button");
    btn.type = "button"; btn.className = "wchip press" + (w === selWeek ? " on" : "");
    btn.innerHTML = `<b>Semana ${w}${w === cw && t >= 1 && t <= monthInfo().days ? '<span class="now"></span>' : ""}</b><span>${a}–${b} ${mshort()}</span>`;
    btn.addEventListener("click", () => { selWeek = w; renderMetas(); });
    chips.appendChild(btn);
  });
  if (chipsScrolledTo !== `${ym()}:${selWeek}`){
    chipsScrolledTo = `${ym()}:${selWeek}`;
    requestAnimationFrame(() => { const on = chips.querySelector(".on"); if (on) chips.scrollTo({left: on.offsetLeft - 20, behavior: reduce ? "auto" : "smooth"}); });
  }

  const wg = owner => sortGoals(S.goals.filter(g => g.owner === owner && g.period === "w" && g.week === selWeek));
  const pu = partnerUid();
  const cl = wg(CASAL), cd = cl.filter(isDone).length;
  $("summary").innerHTML = [S.uid, pu || "__partner"].map(u => {
    const list = pu || u === S.uid ? wg(u) : [], d = list.filter(isDone).length;
    return `<div class="sumcard" data-o="${keyOf(u)}">${ringSvg(d, list.length)}<div style="min-width:0"><div class="nm">${esc(first(u))}</div><div class="ct num">${list.length ? `${d} de ${list.length} metas` : "sem metas"}</div></div></div>`;
  }).join("") + `<div class="couple-sum sumcard" data-o="c">${avatar(CASAL, 30)}<span class="nm">Nós dois</span><div class="gbar"><i style="width:${cl.length ? cd / cl.length * 100 : 0}%"></i></div><span class="ct num">${cl.length ? `${cd} de ${cl.length}` : "sem metas"}</span></div>`;
  const [a, b] = W[selWeek - 1];
  $("wk-range").textContent = `${a} a ${b} de ${MONTHS[S.m]}`;
  $("wk-left").textContent = t > b ? "semana encerrada" : t < a ? `começa em ${dateShort(a)}` : (b - t === 0 ? "último dia da semana" : `faltam ${b - t} dia${b - t > 1 ? "s" : ""}`);

  const fill = (host, pick, monthly) => {
    host.innerHTML = "";
    ownerOrder().forEach(owner => {
      const sec = document.createElement("div"); sec.dataset.o = keyOf(owner);
      if (owner === "__partner"){
        sec.innerHTML = `<div class="group-h">${avatar(owner, 30)}<span class="nm">Seu par</span></div><div class="nothing">Quando seu par entrar no app, as metas dele aparecem aqui.</div>`;
        host.appendChild(sec); return;
      }
      const list = pick(owner), d = list.filter(isDone).length;
      sec.innerHTML = `<div class="group-h">${avatar(owner, 30)}<span class="nm">${esc(name(owner))}</span><span class="ct num">${list.length ? `${d}/${list.length}` : ""}</span></div>`;
      const stack = document.createElement("div"); stack.className = "stack";
      list.forEach(g => stack.appendChild(goalCard(g)));
      if (!list.length && owner !== S.uid && owner !== CASAL){
        const e = document.createElement("div"); e.className = "nothing";
        e.textContent = `${first(owner)} ainda não criou metas ${monthly ? "do mês" : "nesta semana"}.`;
        stack.appendChild(e);
      } else if (!list.length){
        const e = document.createElement("button"); e.type = "button"; e.className = "empty press";
        e.innerHTML = `${ICON_PLUS.replace('class="plus"', 'width="18" height="18" style="stroke:currentColor;stroke-width:2.4;fill:none;stroke-linecap:round"')} adicionar meta ${owner === CASAL ? "do casal " : ""}${monthly ? "do mês" : "da semana"}`;
        e.addEventListener("click", () => openForm(null, {owner, period: monthly ? "m" : "w"}));
        stack.appendChild(e);
      }
      sec.appendChild(stack); host.appendChild(sec);
    });
  };
  fill($("lists"), wg, false);
  fill($("month-lists"), owner => sortGoals(S.goals.filter(g => g.owner === owner && g.period === "m")), true);
  $("sig-month").textContent = MONTHS[S.m];
  $("sig-year").textContent = `de ${S.y}`;
}

/* ================= CALENDÁRIO ================= */
let selDay = 1;
function logsOnDay(d){
  const out = [];
  S.goals.forEach(g => (g.logs || []).forEach(l => { if (l.day === d) out.push({g, l, milestone: isDone(g) && completedOn(g) === d}); }));
  return out.sort((x, y) => ((x.l.by || x.g.owner) === S.uid ? 0 : 1) - ((y.l.by || y.g.owner) === S.uid ? 0 : 1));
}
function renderCal(){
  const t = todayIdx(), days = monthInfo().days;
  if (selDay > days) selDay = days;
  $("c-eyebrow").textContent = `${MONTHS[S.m]} ${S.y}`;
  const cal = $("cal"); cal.innerHTML = "";
  ["D","S","T","Q","Q","S","S"].forEach(d => { const e = document.createElement("div"); e.className = "dow"; e.textContent = d; cal.appendChild(e); });
  const off = new Date(S.y, S.m, 1).getDay();
  for (let i = 0; i < off; i++) cal.appendChild(document.createElement("span"));
  for (let d = 1; d <= days; d++){
    const items = logsOnDay(d);
    const keys = new Set(items.map(x => keyOf(x.l.by || x.g.owner)));
    const hg = keys.has("g"), hp = keys.has("p"), ms = items.some(x => x.milestone);
    const b = document.createElement("button"); b.type = "button";
    b.className = "day num press" + (d > t ? " future" : "") + (hg ? " has-g" : "") + (hp ? " has-p" : "") + (d === t ? " today" : "") + (d === selDay ? " sel" : "");
    b.innerHTML = `${d}<span class="dots">${hg ? '<i class="g"></i>' : ""}${hp ? '<i class="p"></i>' : ""}</span>${ms ? '<span class="star"><svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/></svg></span>' : ""}`;
    b.setAttribute("aria-label", `${d} de ${MONTHS[S.m]}, ${items.length} registro${items.length === 1 ? "" : "s"}`);
    b.addEventListener("click", () => {
      selDay = d; renderCal();
      [...$("agenda").children].forEach((c, i) => anim(c, [{opacity: 0, transform: "translateY(10px)"}, {opacity: 1, transform: "none"}], SOFT, {delay: reduce ? 0 : i * 35, fill: "backwards"}));
    });
    cal.appendChild(b);
  }
  const items = logsOnDay(selDay);
  $("ag-title").textContent = (selDay === t ? "hoje, " : "") + `${selDay} de ${MONTHS[S.m]}`;
  $("ag-count").textContent = items.length ? `${items.length} registro${items.length > 1 ? "s" : ""}` : DOWL[dateOf(selDay).getDay()];
  const ag = $("agenda");
  if (!items.length){ ag.innerHTML = `<div class="nothing">${selDay > t ? "Esse dia ainda não chegou." : "Nada registrado neste dia."}</div>`; return; }
  ag.innerHTML = items.map(({g, l, milestone}) => `<div class="entry" data-o="${keyOf(g.owner)}"><span class="bar"></span><div class="col"><span class="who">${esc(name(g.owner))}${g.owner === CASAL && l.by ? " · por " + esc(first(l.by)) : ""}</span><span class="t">${esc(g.title)}</span><span class="n">${esc(fmtAmt(+l.amount, g.unit))}${l.note ? " · " + esc(l.note) : ""}</span></div>${milestone ? '<span class="pill">meta concluída</span>' : ""}</div>`).join("");
}

/* ================= ANÁLISE ================= */
const startedGoals = owner => S.goals.filter(g => g.owner === owner && range(g)[0] <= todayIdx());
function activeDays(uid){ const s = new Set(); S.goals.forEach(g => (g.logs || []).forEach(l => { if ((l.by || g.owner) === uid) s.add(l.day); })); return s; }
function bestRun(set){ let best = 0, run = 0; for (let d = 1; d <= 31; d++){ if (set.has(d)){ run++; best = Math.max(best, run); } else run = 0; } return best; }
function renderAna(){
  $("a-eyebrow").textContent = `análise de ${MONTHS[S.m]}`;
  const pu = partnerUid(), people = [S.uid, ...(pu ? [pu] : [])];
  $("a-duo").innerHTML = [S.uid, pu || "__partner"].map(u => {
    const gs = u === "__partner" ? [] : startedGoals(u), d = gs.filter(isDone).length, days = u === "__partner" ? new Set() : activeDays(u);
    return `<div class="person" data-o="${keyOf(u)}"><div class="who">${avatar(u, 34)}<span>${esc(name(u))}</span></div>
      <div><div class="big num">${d}<small>/${gs.length}</small></div><div class="lbl">metas concluídas</div></div>
      <div class="row2"><div><div class="big num">${gs.length ? Math.round(d / gs.length * 100) : 0}%</div><div class="lbl">conclusão</div></div><div><div class="big num">${days.size}</div><div class="lbl">dias ativos</div></div></div></div>`;
  }).join("");
  const cg = startedGoals(CASAL), both = cg.filter(isDone).length;
  const da = activeDays(S.uid), dp = pu ? activeDays(pu) : new Set(); let together = 0; da.forEach(d => { if (dp.has(d)) together++; });
  $("a-together").innerHTML = `<span class="v num"><em>${both}</em></span><p><b>de ${cg.length} meta${cg.length === 1 ? "" : "s"} do casal concluída${cg.length === 1 ? "" : "s"}.</b><br>Em ${together} dia${together === 1 ? "" : "s"} os dois registraram alguma coisa.</p>`;

  const W = WEEKS(), t = todayIdx();
  const wk = $("a-weeks"); wk.innerHTML = ""; wk.style.gridTemplateColumns = `repeat(${W.length},1fr)`;
  $("a-wlabels").style.gridTemplateColumns = `repeat(${W.length},1fr)`;
  $("a-wlabels").innerHTML = W.map((_, i) => `<span>sem ${i + 1}</span>`).join("");
  const bars = [uidOfKey("g"), uidOfKey("p"), CASAL];
  W.forEach(([a], i) => {
    const col = document.createElement("div"); col.className = "wcol";
    ["g", "p", "c"].forEach((k, j) => {
      const owner = bars[j];
      const gs = owner ? S.goals.filter(g => g.owner === owner && g.period === "w" && g.week === i + 1) : [];
      const p = gs.length && a <= t ? gs.filter(isDone).length / gs.length : null;
      const bar = document.createElement("div"); bar.className = "wbar" + (p === null ? " none" : ""); bar.dataset.o = k;
      bar.style.height = p === null ? "3px" : Math.max(3, p * 118) + "px";
      bar.innerHTML = p === null ? "" : `<span class="num">${Math.round(p * 100)}%</span>`;
      col.appendChild(bar);
    });
    wk.appendChild(col);
  });

  $("a-areas").innerHTML = Object.entries(AREAS).map(([k, a]) => {
    const rows = ["g", "p", "c"].map((key, j) => {
      const owner = bars[j];
      const gs = owner ? S.goals.filter(g => g.owner === owner && (AREAS[g.area] ? g.area : "outros") === k) : [], d = gs.filter(isDone).length;
      return `<div class="hb" data-o="${key}"><span class="tr"><i style="width:${gs.length ? d / gs.length * 100 : 0}%"></i></span><span class="v num">${d}/${gs.length}</span></div>`;
    }).join("");
    return `<div class="arow" style="${areaStyle(k)}"><span class="an">${a.label}</span>${rows}</div>`;
  }).join("");

  const totals = {};
  S.goals.forEach(g => {
    const key = g.unit === "vezes" ? (g.area === "saude" ? "treinos e atividades" : null) : g.unit;
    if (!key) return;
    totals[key] = totals[key] || {g: 0, p: 0, unit: g.unit};
    (g.logs || []).forEach(l => { const k = keyOf(l.by || g.owner); if (k === "g" || k === "p") totals[key][k] += +l.amount; });
  });
  const label = {"páginas":"páginas lidas","km":"km","horas":"horas","aulas":"aulas","capítulos":"capítulos","R$":"guardado","treinos e atividades":"treinos e atividades"};
  const fmtT = (n, u) => u === "R$" ? "R$ " + fmtN(n) : fmtN(n);
  const ug = uidOfKey("g"), up = uidOfKey("p");
  const rows = Object.entries(totals).filter(([, v]) => v.g || v.p);
  $("a-units").innerHTML = rows.length
    ? `<div class="unit head-row"><span></span><span style="text-align:right">${esc(ug ? first(ug) : "azul")}</span><span style="text-align:right">${esc(up ? first(up) : "rosa")}</span></div>` +
      rows.map(([k, v]) => `<div class="unit"><span class="k">${label[k] || esc(k)}</span><span class="vg num">${fmtT(v.g, v.unit)}</span><span class="vp num">${fmtT(v.p, v.unit)}</span></div>`).join("")
    : `<div class="nothing">Os totais aparecem quando vocês registrarem páginas, km, horas ou valores.</div>`;

  let bestDay = 0, bestN = 0; for (let d = 1; d <= Math.min(t, monthInfo().days); d++){ const n = logsOnDay(d).length; if (n > bestN){ bestN = n; bestDay = d; } }
  const runs = people.map(u => `${esc(first(u))} ${bestRun(activeDays(u))}`).join(", ");
  $("a-high").innerHTML = bestDay
    ? `<span class="ic">🏅</span><p><b>${dateLong(bestDay)} foi o dia mais ativo</b>${bestN} registro${bestN > 1 ? "s" : ""} no dia. Maior sequência de dias ativos: ${runs}.</p>`
    : `<span class="ic">🏅</span><p><b>Os destaques aparecem aqui</b>Assim que vocês registrarem as primeiras metas.</p>`;

  const nk = $("nick"); if (document.activeElement !== nk) nk.value = S.profiles[S.uid]?.name || "";
  $("photo-prev").innerHTML = avatar(S.uid, 32) + `<span style="color:var(--g);font-weight:500">${photoOk(S.profiles[S.uid]?.photo) ? "trocar" : "escolher"}</span>`;
  $("slots").innerHTML = SLOTS.map(s => `<button class="g-row" type="button" data-slot="${s.id}"><span class="thumb" style="${photoOk(S.photos[s.id]) ? `background-image:url(${S.photos[s.id]})` : ""}"></span><span class="sub2"><span>${s.label}</span><small>${s.where}</small></span><span class="link">${photoOk(S.photos[s.id]) ? "trocar" : "escolher"}</span></button>`).join("");
  $("slots").querySelectorAll("[data-slot]").forEach(b => b.addEventListener("click", () => pickSlotPhoto(b.dataset.slot)));
}

function applyPhotos(){
  document.querySelectorAll(".deco[data-slot]").forEach(el => {
    const src = S.photos[el.dataset.slot];
    el.classList.toggle("empty", !photoOk(src));
    if (photoOk(src)) el.querySelector(".ph").style.backgroundImage = `url(${src})`;
  });
  const a = S.photos.analise;
  $("v-ana").classList.toggle("no-photo", !photoOk(a));
  if (photoOk(a)) $("ana-img").src = a;
  $("v-ana").dataset.hero = photoOk(a) ? "1" : "";
}

function renderNames(){
  const ug = uidOfKey("g"), up = uidOfKey("p");
  document.querySelectorAll(".nm-g").forEach(e => e.textContent = ug ? first(ug) : "Azul");
  document.querySelectorAll(".nm-p").forEach(e => e.textContent = up ? first(up) : "Rosa");
}
let renderQueued = false;
function renderAll(){
  if (renderQueued) return; renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; if (!S.uid) return; renderMetas(); renderCal(); renderAna(); renderNames(); });
}
function renderNow(){ renderQueued = false; if (!S.uid) return; renderMetas(); renderCal(); renderAna(); renderNames(); }

/* ================= month navigation ================= */
function setMonth(delta){
  let m = S.m + delta, y = S.y;
  if (m < 0){ m = 11; y--; } if (m > 11){ m = 0; y++; }
  S.y = y; S.m = m;
  selWeek = curWeek() + 1;
  const t = todayIdx(); selDay = t >= 1 && t <= monthInfo().days ? t : 1;
  subscribeGoals(); renderNow();
}
document.querySelectorAll(".m-prev").forEach(b => b.addEventListener("click", () => setMonth(-1)));
document.querySelectorAll(".m-next").forEach(b => b.addEventListener("click", () => setMonth(1)));

/* ================= sheet ================= */
const sheet = $("sheet"), scrim = $("scrim"), screens = $("screens");
let sheetH = 600, sheetOpen = false, sheetLocked = false;
const sheetSpring = new Spring(0, y => {
  sheet.style.transform = `translateY(${y}px)`;
  const p = Math.max(0, Math.min(1, 1 - y / sheetH));
  scrim.style.opacity = p;
  screens.style.transform = p > .001 ? `scale(${1 - .035 * p})` : "";
  screens.style.borderRadius = (p * 26) + "px";
  screens.style.overflow = p > .001 ? "hidden" : "";
});
function openSheet(o, head, body, {locked = false} = {}){
  sheetLocked = locked;
  sheet.dataset.o = o || "";
  sheet.innerHTML = `<div class="sheet-head"><div class="grab"></div>${head}</div><div class="sheet-body"></div>`;
  const b = sheet.querySelector(".sheet-body");
  if (typeof body === "string") b.innerHTML = body; else b.appendChild(body);
  sheet.style.visibility = "visible";
  sheetH = sheet.offsetHeight + 20;
  if (!sheetOpen) sheetSpring.set(sheetH);
  sheetOpen = true; scrim.classList.add("on");
  sheetSpring.to(0, {damping: 1, response: .36});
  bindDrag();
  return b;
}
function closeSheet(v = 0){
  sheetOpen = false; sheetLocked = false; scrim.classList.remove("on");
  if (document.activeElement && sheet.contains(document.activeElement)) document.activeElement.blur();
  sheetSpring.to(sheetH, {damping: 1, response: .32, velocity: v}, () => { if (!sheetOpen) sheet.style.visibility = "hidden"; });
}
scrim.addEventListener("click", () => { if (!sheetLocked) closeSheet(); });
function bindDrag(){
  const head = sheet.querySelector(".sheet-head");
  let drag = null;
  head.addEventListener("pointerdown", e => { drag = {id: e.pointerId, y0: e.clientY, start: sheetSpring.x, hist: [{y: e.clientY, t: e.timeStamp}]}; sheetSpring.stop(); head.setPointerCapture(e.pointerId); });
  head.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    let y = drag.start + (e.clientY - drag.y0);
    if (y < 0 || sheetLocked) y = y < 0 ? -rubber(-y, sheetH) : rubber(y, sheetH, .3);
    sheetSpring.x = y; sheetSpring.on(y);
    drag.hist.push({y: e.clientY, t: e.timeStamp}); if (drag.hist.length > 6) drag.hist.shift();
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const a = drag.hist[0], b = drag.hist[drag.hist.length - 1]; drag = null;
    const v = (b.t - a.t) > 0 ? (b.y - a.y) / ((b.t - a.t) / 1000) : 0;
    if (!sheetLocked && sheetSpring.x + project(v) > sheetH * .4) closeSheet(v);
    else sheetSpring.to(0, {damping: .8, response: .3, velocity: v});
  };
  head.addEventListener("pointerup", end);
  head.addEventListener("pointercancel", end);
}

/* ================= register progress ================= */
function openLog(id){
  const g = localGoal(id); if (!g || !canEdit(g)) return;
  const [a, b] = range(g), t = todayIdx();
  const last = Math.min(b, t), firstDay = g.period === "m" ? Math.max(1, last - 9) : a;
  if (last < a){ toast("Esse período ainda não começou"); return; }
  const remaining = Math.max(0, g.target - sum(g));
  let amount = g.unit === "vezes" || g.target === 1 ? 1 : remaining || 1;
  let day = last;
  const body = document.createElement("div"); body.style.cssText = "display:flex;flex-direction:column;gap:18px";
  body.innerHTML = `
    ${g.target > 1 ? `<div class="fld"><span class="fl">Quanto você fez?</span><div class="amt"><button type="button" id="am-minus" aria-label="Menos">−</button><input id="am" inputmode="decimal" value="${fmtN(amount)}"><button type="button" id="am-plus" aria-label="Mais">+</button><span class="u">${g.unit === "R$" ? "reais" : esc(g.unit)}</span></div></div>` : ""}
    <div class="fld"><span class="fl">Em qual dia?</span><div class="days" id="days"></div></div>
    <div class="fld"><label for="note">O que foi feito? <span style="color:var(--ink-3);font-weight:500">(opcional)</span></label><input class="tinput" id="note" maxlength="60" placeholder="${g.unit === "páginas" ? "Ex.: capítulos 3 e 4" : g.unit === "km" ? "Ex.: 5 km no parque" : "Ex.: treino de pernas"}"></div>
    <button class="cta col" type="button" id="log-save">registrar</button>`;
  openSheet(keyOf(g.owner), `<div class="eyebrow">${esc(name(g.owner))} · ${progText(g)}</div><h2>${esc(g.title)}</h2>`, body);
  const days = body.querySelector("#days");
  for (let d = firstDay; d <= last; d++){
    const c = document.createElement("button"); c.type = "button"; c.className = "dchip" + (d === day ? " on" : ""); c.dataset.o = keyOf(g.owner);
    c.innerHTML = `<span>${d === t ? "hoje" : DOW[dateOf(d).getDay()]}</span><b class="num">${d}</b>`;
    c.addEventListener("click", () => { day = d; days.querySelectorAll(".dchip").forEach(x => x.classList.toggle("on", x === c)); anim(c, [{transform: "scale(.85)"}, {transform: "none"}], BOUNCY); });
    days.appendChild(c);
  }
  requestAnimationFrame(() => days.scrollLeft = days.scrollWidth);
  const am = body.querySelector("#am");
  const parse = () => { const n = parseFloat(String(am.value).replace(/\./g, "").replace(",", ".")); return isFinite(n) && n > 0 ? n : 0; };
  if (am){
    const step = g.unit === "páginas" ? 5 : g.unit === "R$" ? 50 : 1;
    body.querySelector("#am-minus").addEventListener("click", () => { am.value = fmtN(Math.max(step, parse() - step)); });
    body.querySelector("#am-plus").addEventListener("click", () => { am.value = fmtN(parse() + step); anim(am, [{transform: "scale(1.08)"}, {transform: "none"}], BOUNCY); });
  }
  body.querySelector("#log-save").addEventListener("click", () => {
    const n = am ? parse() : 1;
    if (!n){ am.classList.add("bad"); am.scrollIntoView({block: "center"}); am.focus(); return; }
    const wasDone = isDone(g), before = Math.min(100, sum(g) / g.target * 100);
    const log = {id: newId(), day, amount: n, note: body.querySelector("#note").value.trim().slice(0, 60), by: S.uid, at: Date.now()};
    g.logs = [...(g.logs || []), log];
    updateDoc(goalRef(g.id), {logs: arrayUnion(log)}).catch(fail);
    closeSheet(); renderNow();
    afterLog(g, wasDone, before);
  });
}
function celebratedKey(){ return `cel:${S.uid}:${ym()}`; }
function getCelebrated(){ try { return JSON.parse(localStorage.getItem(celebratedKey()) || "[]"); } catch(e){ return []; } }
function addCelebrated(k){ try { const l = getCelebrated(); l.push(k); localStorage.setItem(celebratedKey(), JSON.stringify(l)); } catch(e){} }
function afterLog(g, wasDone, before){
  const card = document.querySelector(`.goal[data-id="${g.id}"]`);
  if (card){
    const i = card.querySelector(".gbar i"), after = Math.min(100, sum(g) / g.target * 100);
    anim(i, [{width: before + "%"}, {width: after + "%"}], springCurve(.85, .6));
    if (isDone(g) && !wasDone){
      anim(card.querySelector(".check"), [{transform: "scale(.4)"}, {transform: "none"}], springCurve(.55, .45));
      anim(card, [{transform: "scale(.98)"}, {transform: "none"}], BOUNCY);
    }
  }
  if (navigator.vibrate) try { navigator.vibrate(isDone(g) && !wasDone ? [10, 40, 14] : 8); } catch(e){}
  if (isDone(g) && !wasDone){
    if (g.period === "w"){
      const wk = S.goals.filter(x => x.owner === g.owner && x.period === "w" && x.week === g.week);
      const key = `${g.owner === CASAL ? "c" : "me"}-${g.week}`;
      if (wk.every(isDone) && !getCelebrated().includes(key)){ addCelebrated(key); setTimeout(() => celebrate(g.owner, g.week), reduce ? 0 : 450); return; }
    }
    toast(`meta concluída: ${g.title}`);
  } else toast("registrado");
}

/* ================= detail ================= */
function openDetail(id){
  const g = localGoal(id); if (!g) return;
  const done = isDone(g), [a, b] = range(g), future = a > todayIdx();
  const logs = [...(g.logs || [])].sort((x, y) => y.day - x.day || (y.at || 0) - (x.at || 0)), mine = canEdit(g);
  const body = document.createElement("div"); body.style.cssText = "display:flex;flex-direction:column;gap:18px";
  body.innerHTML = `
    <div class="bigprog"><b class="num">${Math.round(Math.min(1, sum(g) / g.target) * 100)}%</b><span class="num">${progText(g)}${done ? " · concluída em " + dateShort(completedOn(g)) : ""}</span></div>
    <div class="gprog" data-o="${keyOf(g.owner)}"><div class="gbar" style="height:9px"><i style="width:${Math.min(100, sum(g) / g.target * 100)}%"></i></div></div>
    <div class="fld"><span class="fl">Registros</span>${logs.length ? `<div class="dlogs">${logs.map(l => `<div class="dlog"><div class="col"><div class="d">${dateLong(l.day)}</div><div class="w">${esc(fmtAmt(+l.amount, g.unit))}${l.note ? ` <i>· ${esc(l.note)}</i>` : ""}${g.owner === CASAL && l.by ? ` <span class="by">por ${esc(first(l.by))}</span>` : ""}</div></div>${g.owner === S.uid || (g.owner === CASAL && l.by === S.uid) ? `<button class="x" type="button" data-l="${esc(l.id)}" aria-label="Remover registro"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ""}</div>`).join("")}</div>` : `<div class="nothing">Nenhum registro ainda.</div>`}</div>
    ${mine && !done && !future ? `<button class="cta col" type="button" id="d-log">registrar progresso</button>` : ""}
    ${mine ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><button class="ghost" type="button" id="d-edit">editar</button><button class="ghost danger" type="button" id="d-del">excluir</button></div>` : `<p class="readonly-note">Só ${esc(first(g.owner))} pode registrar ou mudar esta meta.</p>`}`;
  openSheet(keyOf(g.owner), `<div class="eyebrow">${esc(name(g.owner))} · ${g.period === "m" ? "meta do mês" : `semana ${g.week} · ${a}–${b} ${mshort()}`}</div><h2>${esc(g.title)}</h2>`, body);
  body.querySelectorAll(".x").forEach(x => x.addEventListener("click", () => {
    const log = (g.logs || []).find(l => l.id === x.dataset.l); if (!log) return;
    g.logs = g.logs.filter(l => l !== log);
    updateDoc(goalRef(g.id), {logs: arrayRemove(log)}).catch(fail);
    if (g.period === "w" && !isDone(g)){ try { const k = `${g.owner === CASAL ? "c" : "me"}-${g.week}`; localStorage.setItem(celebratedKey(), JSON.stringify(getCelebrated().filter(v => v !== k))); } catch(e){} }
    renderNow();
    x.closest(".dlog").animate([{opacity: 1, transform: "none"}, {opacity: 0, transform: "translateX(30px)"}], {duration: reduce ? 1 : 200, easing: "ease-in"}).onfinish = () => openDetail(g.id);
  }));
  const lg = body.querySelector("#d-log"); if (lg) lg.addEventListener("click", () => openLog(g.id));
  if (!mine) return;
  body.querySelector("#d-edit").addEventListener("click", () => openForm(g));
  const del = body.querySelector("#d-del");
  del.addEventListener("click", () => {
    if (!del.classList.contains("armed")){ del.classList.add("armed"); del.textContent = "toque para confirmar"; setTimeout(() => { del.classList.remove("armed"); del.textContent = "excluir"; }, 3000); return; }
    S.goals = S.goals.filter(x => x.id !== g.id);
    deleteDoc(goalRef(g.id)).catch(fail);
    closeSheet(); renderNow(); toast("meta excluída");
  });
}

/* ================= new / edit goal ================= */
function openForm(g, preset = {}){
  const editing = !!g, W = WEEKS(), t = todayIdx();
  const f = g ? {...g} : {owner: preset.owner === CASAL ? CASAL : S.uid, title: "", area: "saude", period: preset.period || "w", week: Math.max(selWeek, curWeek() + 1), target: 1, unit: "vezes"};
  if (f.week > W.length) f.week = W.length;
  const body = document.createElement("div"); body.style.cssText = "display:flex;flex-direction:column;gap:18px";
  const weekOpts = W.map(([a, b], i) => ({w: i + 1, label: `Sem ${i + 1}`, sub: `${a}–${b}`})).filter(o => W[o.w - 1][1] >= t || o.w === f.week);
  body.innerHTML = `
    <div class="fld"><label for="f-title">O que vai fazer?</label><input class="tinput" id="f-title" maxlength="40" placeholder="Ex.: ler 50 páginas" value="${esc(f.title)}"><div class="ferr" id="f-err"></div></div>
    <div class="fld"><span class="fl">De quem é a meta?</span><div class="who-pick" id="f-who">${[S.uid, CASAL].map(o => `<button type="button" data-o="${keyOf(o)}" data-owner="${o}">${avatar(o, 28)}${o === CASAL ? "Do casal" : "Minha"}</button>`).join("")}</div></div>
    <div class="fld"><span class="fl">Para quando?</span><div class="opts" id="f-period">${weekOpts.map(o => `<button type="button" class="opt" data-w="${o.w}">${o.label} · ${o.sub}</button>`).join("")}<button type="button" class="opt" data-w="m">Mês todo</button></div></div>
    <div class="fld"><span class="fl">Quanto?</span><div class="amt"><button type="button" id="t-minus" aria-label="Menos">−</button><input id="f-target" inputmode="decimal" value="${fmtN(f.target)}"><button type="button" id="t-plus" aria-label="Mais">+</button></div><div class="opts" id="f-unit">${UNITS.map(u => `<button type="button" class="opt" data-u="${u}">${u}</button>`).join("")}</div></div>
    <div class="fld"><span class="fl">Área</span><div class="opts" id="f-area">${Object.entries(AREAS).map(([k, a]) => `<button type="button" class="opt area-o" data-a="${k}" style="${areaStyle(k)}">${a.label}</button>`).join("")}</div></div>
    <button class="cta col" type="button" id="f-save">${editing ? "salvar alterações" : "criar meta"}</button>`;
  openSheet(keyOf(f.owner), `<div class="eyebrow">${editing ? "editar meta" : `nova meta · ${MONTHS[S.m]}`}</div><h2>${editing ? esc(g.title) : "o que vem <em>aí</em>?"}</h2>`, body);
  const paint = () => {
    sheet.dataset.o = keyOf(f.owner);
    body.querySelectorAll("#f-who button").forEach(b => b.classList.toggle("on", b.dataset.owner === f.owner));
    body.querySelectorAll("#f-period .opt").forEach(b => b.classList.toggle("on", f.period === "m" ? b.dataset.w === "m" : +b.dataset.w === f.week));
    body.querySelectorAll("#f-unit .opt").forEach(b => b.classList.toggle("on", b.dataset.u === f.unit));
    body.querySelectorAll("#f-area .opt").forEach(b => b.classList.toggle("on", b.dataset.a === f.area));
  };
  paint();
  const pop = el => anim(el, [{transform: "scale(.9)"}, {transform: "none"}], BOUNCY);
  body.querySelectorAll("#f-who button").forEach(b => b.addEventListener("click", () => { f.owner = b.dataset.owner; paint(); pop(b); }));
  body.querySelectorAll("#f-period .opt").forEach(b => b.addEventListener("click", () => { if (b.dataset.w === "m") f.period = "m"; else { f.period = "w"; f.week = +b.dataset.w; } paint(); pop(b); }));
  body.querySelectorAll("#f-unit .opt").forEach(b => b.addEventListener("click", () => { f.unit = b.dataset.u; paint(); pop(b); }));
  body.querySelectorAll("#f-area .opt").forEach(b => b.addEventListener("click", () => { f.area = b.dataset.a; paint(); pop(b); }));
  const ti = body.querySelector("#f-target");
  ti.addEventListener("input", () => ti.classList.remove("bad"));
  const pt = () => { const n = parseFloat(String(ti.value).replace(/\./g, "").replace(",", ".")); return isFinite(n) && n > 0 ? n : 0; };
  const stepOf = () => f.unit === "páginas" ? 10 : f.unit === "R$" ? 50 : 1;
  body.querySelector("#t-minus").addEventListener("click", () => { ti.value = fmtN(Math.max(1, pt() - stepOf())); });
  body.querySelector("#t-plus").addEventListener("click", () => { ti.value = fmtN(pt() + stepOf()); anim(ti, [{transform: "scale(1.08)"}, {transform: "none"}], BOUNCY); });
  const title = body.querySelector("#f-title");
  title.addEventListener("input", () => { title.classList.remove("bad"); $("f-err").textContent = ""; });
  body.querySelector("#f-save").addEventListener("click", () => {
    const tt = title.value.trim(), n = pt();
    if (!tt){ title.classList.add("bad"); $("f-err").textContent = "Dê um nome para a meta."; title.scrollIntoView({block: "center", behavior: reduce ? "auto" : "smooth"}); title.focus(); return; }
    if (!n){ ti.classList.add("bad"); ti.scrollIntoView({block: "center", behavior: reduce ? "auto" : "smooth"}); return; }
    const fields = {owner: f.owner, title: tt.slice(0, 40), area: f.area, period: f.period, week: f.period === "m" ? null : f.week, target: n, unit: f.unit};
    if (editing){
      Object.assign(g, fields);
      updateDoc(goalRef(g.id), fields).catch(fail);
      toast("meta atualizada");
    } else {
      const data = {...fields, ym: ym(), logs: [], createdBy: S.uid, created: Date.now()};
      addDoc(collection(db, "goals"), data).catch(fail);
      if (f.period === "w") selWeek = f.week;
      toast("meta criada");
    }
    closeSheet(); renderNow();
  });
}
$("fab").addEventListener("click", () => openForm(null));
$("add-bottom").addEventListener("click", () => openForm(null));

/* ================= images ================= */
function loadImage(file){
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bad image")); };
    img.src = url;
  });
}
async function squareAvatar(file){
  const img = await loadImage(file);
  const s = Math.min(img.naturalWidth, img.naturalHeight), out = 360;
  const cv = document.createElement("canvas"); cv.width = cv.height = out;
  const sx = (img.naturalWidth - s) / 2, sy = img.naturalHeight > img.naturalWidth ? (img.naturalHeight - s) * .3 : 0;
  cv.getContext("2d").drawImage(img, sx, sy, s, s, 0, 0, out, out);
  return cv.toDataURL("image/jpeg", .85);
}
async function resizedPhoto(file, max = 1100){
  const img = await loadImage(file);
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const cv = document.createElement("canvas"); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
  cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
  let q = .82, out = cv.toDataURL("image/jpeg", q);
  while (out.length > 700000 && q > .4){ q -= .1; out = cv.toDataURL("image/jpeg", q); }
  return out;
}
function pickFile(){
  return new Promise(resolve => {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.hidden = true;
    document.body.appendChild(inp);
    inp.addEventListener("change", () => { resolve(inp.files && inp.files[0] || null); inp.remove(); });
    inp.click();
  });
}
async function pickSlotPhoto(slot){
  const f = await pickFile(); if (!f) return;
  try {
    toast("enviando foto…");
    const data = await resizedPhoto(f);
    S.photos[slot] = data; applyPhotos(); renderNow();
    await setDoc(doc(db, "photos", slot), {data, by: S.uid, at: Date.now()});
    toast("foto salva");
  } catch(e){ fail(e); }
}

/* ================= profile: onboarding + photo ================= */
function openOnboarding(){
  onboardingShown = true;
  const pu = partnerUid(), taken = pu ? S.profiles[pu]?.color : null;
  const me = S.profiles[S.uid] || {};
  const st = {name: me.name || "", color: me.color || (taken === "g" ? "p" : taken === "p" ? "g" : null)};
  const body = document.createElement("div"); body.style.cssText = "display:flex;flex-direction:column;gap:18px";
  body.innerHTML = `
    <div class="steps"><i class="on"></i><i></i></div>
    <div class="fld"><label for="ob-name">Como você quer ser chamado?</label><input class="tinput" id="ob-name" maxlength="16" placeholder="Seu nome ou apelido" value="${esc(st.name)}"><div class="ferr" id="ob-err"></div></div>
    <div class="fld"><span class="fl">Sua cor no app</span><div class="who-pick" id="ob-color">
      <button type="button" data-o="g" data-c="g" ${taken === "g" ? "disabled" : ""}><span class="av ini" data-o="g" style="width:28px;height:28px;font-size:12px"></span>Azul${taken === "g" ? " · já escolhida" : ""}</button>
      <button type="button" data-o="p" data-c="p" ${taken === "p" ? "disabled" : ""}><span class="av ini" data-o="p" style="width:28px;height:28px;font-size:12px"></span>Rosa${taken === "p" ? " · já escolhida" : ""}</button>
    </div></div>
    <button class="cta col" type="button" id="ob-next">continuar</button>`;
  openSheet(st.color || "g", `<div class="eyebrow">primeiro acesso</div><h2>oi! <em>quem é você?</em></h2>`, body, {locked: true});
  const paint = () => { sheet.dataset.o = st.color || "g"; body.querySelectorAll("#ob-color button").forEach(b => b.classList.toggle("on", b.dataset.c === st.color)); };
  paint();
  body.querySelectorAll("#ob-color button").forEach(b => b.addEventListener("click", () => { st.color = b.dataset.c; paint(); anim(b, [{transform: "scale(.9)"}, {transform: "none"}], BOUNCY); }));
  body.querySelector("#ob-next").addEventListener("click", async () => {
    const nm = body.querySelector("#ob-name").value.trim();
    if (!nm){ $("ob-err").textContent = "Digite um nome."; body.querySelector("#ob-name").focus(); return; }
    if (!st.color){ $("ob-err").textContent = "Escolha sua cor."; return; }
    S.profiles[S.uid] = {...(S.profiles[S.uid] || {}), name: nm, color: st.color};
    setDoc(doc(db, "profiles", S.uid), {name: nm, color: st.color, updated: Date.now()}, {merge: true}).catch(fail);
    renderNow();
    openPhoto(true);
  });
}
function openPhoto(firstTime){
  let pending = null;
  const body = document.createElement("div"); body.className = "pick"; body.dataset.o = myKey();
  body.innerHTML = `${firstTime ? '<div class="steps"><i class="on"></i><i class="on"></i></div>' : ""}
    <div class="ring-pick" id="pp-prev">${avatar(S.uid, 132)}</div>
    <p>${firstTime ? `Agora escolha uma foto sua. Ela aparece nas metas, no calendário e nas comemorações.` : "Essa foto aparece para vocês dois."}</p>
    <div class="ferr" id="pp-err"></div>
    <button class="cta col" type="button" id="pp-pick">escolher foto</button>
    <button class="cta" type="button" id="pp-use" hidden>usar esta foto</button>
    <button class="ghost" type="button" id="pp-skip">${firstTime ? "agora não" : "cancelar"}</button>`;
  openSheet(myKey(), `<div class="eyebrow">${firstTime ? "primeiro acesso" : "sua foto"}</div><h2>escolha sua <em>foto</em></h2>`, body);
  body.querySelector("#pp-pick").addEventListener("click", async () => {
    const f = await pickFile(); if (!f) return;
    try {
      pending = await squareAvatar(f);
      body.querySelector("#pp-prev").innerHTML = avatar(S.uid, 132, pending);
      anim(body.querySelector("#pp-prev"), [{transform: "scale(.8)"}, {transform: "none"}], springCurve(.6, .45));
      $("pp-err").textContent = "";
      const pk = body.querySelector("#pp-pick"); pk.textContent = "escolher outra"; pk.classList.remove("col"); pk.classList.add("ghost");
      const use = body.querySelector("#pp-use"); use.hidden = false; use.classList.add("col");
    } catch(e){ $("pp-err").textContent = "Não deu para abrir essa imagem. Tente outra foto."; }
  });
  body.querySelector("#pp-use").addEventListener("click", () => {
    if (!pending) return;
    S.profiles[S.uid] = {...(S.profiles[S.uid] || {}), photo: pending};
    setDoc(doc(db, "profiles", S.uid), {photo: pending, updated: Date.now()}, {merge: true}).catch(fail);
    closeSheet(); renderNow(); toast("foto salva");
  });
  body.querySelector("#pp-skip").addEventListener("click", () => closeSheet());
}
$("photo-row").addEventListener("click", () => openPhoto(false));
$("nick").addEventListener("change", e => {
  const v = e.target.value.trim().slice(0, 16); if (!v) { e.target.value = S.profiles[S.uid]?.name || ""; return; }
  S.profiles[S.uid] = {...(S.profiles[S.uid] || {}), name: v};
  setDoc(doc(db, "profiles", S.uid), {name: v, updated: Date.now()}, {merge: true}).catch(fail);
  renderNow(); toast("nome salvo");
});

/* ================= toast ================= */
let toastT = 0;
function toast(text){
  const t = $("toast"); t.textContent = text; clearTimeout(toastT);
  anim(t, [{transform: "translate(-50%,-140%)"}, {transform: "translate(-50%,0)"}], BOUNCY, {fill: "forwards"});
  toastT = setTimeout(() => t.animate([{transform: "translate(-50%,0)"}, {transform: "translate(-50%,-140%)"}], {duration: reduce ? 1 : 260, easing: "ease-in", fill: "forwards"}), 2000);
}

/* ================= tabs ================= */
const ORDER = ["metas", "cal", "ana"];
const views = {metas: $("v-metas"), cal: $("v-cal"), ana: $("v-ana")};
let tab = "metas";
const ind = $("tab-ind");
const indSpring = new Spring(0, x => ind.style.transform = `translateX(${x}px)`);
function switchTab(next){
  if (next === tab){ views[next].scrollTo({top: 0, behavior: reduce ? "auto" : "smooth"}); return; }
  const prev = tab, dir = ORDER.indexOf(next) > ORDER.indexOf(prev) ? 1 : -1;
  tab = next;
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("on", b.dataset.tab === next));
  indSpring.to(ORDER.indexOf(next) * 92, {damping: .82, response: .38});
  const out = views[prev], inn = views[next];
  inn.hidden = false;
  out.getAnimations().forEach(a => a.cancel()); inn.getAnimations().forEach(a => a.cancel());
  out.animate([{opacity: 1, transform: "none"}, {opacity: 0, transform: `translateX(${-28 * dir}px)`}], {duration: reduce ? 1 : 180, easing: "ease-in", fill: "forwards"})
    .onfinish = () => { if (tab !== prev) out.hidden = true; out.getAnimations().forEach(a => a.cancel()); };
  anim(inn, [{opacity: 0, transform: `translateX(${28 * dir}px)`}, {opacity: 1, transform: "none"}], SNAP);
  const fab = $("fab");
  if (next === "metas"){ fab.hidden = false; fab.getAnimations().forEach(a => a.cancel()); anim(fab, [{transform: "scale(0)"}, {transform: "none"}], BOUNCY); }
  else if (prev === "metas") fab.animate([{transform: "none"}, {transform: "scale(0)"}], {duration: reduce ? 1 : 150, easing: "ease-in", fill: "forwards"}).onfinish = () => { if (tab !== "metas") fab.hidden = true; fab.getAnimations().forEach(a => a.cancel()); };
  updateCompact();
}
document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => switchTab(b.dataset.tab)));
const compact = $("compact");
function updateCompact(){
  const v = views[tab], hero = !!v.dataset.hero;
  compact.textContent = v.dataset.title;
  compact.classList.toggle("on", v.scrollTop > (hero ? 260 : 70));
  if (hero){ const img = v.querySelector(".hero img"); const y = v.scrollTop; img.style.transform = y < 0 ? `scale(${1 + -y / 400})` : `translateY(${y * .35}px)`; }
}
Object.values(views).forEach(v => v.addEventListener("scroll", () => { if (v === views[tab]) updateCompact(); }, {passive: true}));

/* ================= celebration ================= */
const cel = $("celebrate"), celCard = cel.querySelector(".cel-card"), veil = cel.querySelector(".veil");
function celebrate(owner, w){
  celCard.dataset.o = keyOf(owner);
  const m = $("cel-medal");
  const src = owner === CASAL ? S.photos.analise : S.profiles[owner]?.photo;
  m.style.backgroundImage = photoOk(src) ? `url(${src})` : "none";
  m.style.backgroundSize = "cover"; m.style.backgroundPosition = owner === CASAL ? "50% 62%" : "center";
  m.textContent = photoOk(src) ? "" : (owner === CASAL ? "♥" : name(owner).charAt(0).toUpperCase());
  const last = w === WEEKS().length;
  if (owner === CASAL){
    $("cel-title").innerHTML = `semana ${w} <em>a dois</em>`;
    $("cel-text").textContent = "Vocês fecharam todas as metas do casal nesta semana. Juntos rende mais.";
  } else {
    $("cel-title").innerHTML = last ? `${MONTHS[S.m]} <em>fechado</em>` : `semana ${w} <em>fechada</em>`;
    const msg = WEEK_MSG[Math.min(w, 5) - 1];
    const pu = partnerUid();
    const theirs = pu ? S.goals.filter(x => x.owner === pu && x.period === "w" && x.week === w) : [];
    const both = theirs.length && theirs.every(isDone);
    $("cel-text").textContent = `${first(owner)}, ${msg.charAt(0).toLowerCase() + msg.slice(1)}` + (both ? ` ${first(pu)} também fechou tudo. Semana perfeita para os dois!` : "");
  }
  $("cel-close").textContent = last ? "que venha o próximo!" : "bora pra próxima";
  cel.style.visibility = "visible";
  veil.animate([{opacity: 0}, {opacity: 1}], {duration: reduce ? 1 : 300, fill: "forwards"});
  anim(celCard, [{opacity: 0, transform: "scale(.86) translateY(20px)"}, {opacity: 1, transform: "none"}], BOUNCY, {fill: "forwards"});
  anim(m, [{transform: "scale(.3) rotate(-20deg)"}, {transform: "none"}], springCurve(.55, .5), {delay: reduce ? 0 : 120, fill: "backwards"});
  confetti();
  if (navigator.vibrate) try { navigator.vibrate([12, 60, 12, 60, 20]); } catch(e){}
  setTimeout(() => $("cel-close").focus(), 50);
}
function hideCelebration(){
  veil.animate([{opacity: 1}, {opacity: 0}], {duration: reduce ? 1 : 220, fill: "forwards"});
  celCard.animate([{opacity: 1, transform: "none"}, {opacity: 0, transform: "scale(.94)"}], {duration: reduce ? 1 : 200, easing: "ease-in", fill: "forwards"}).onfinish = () => { cel.style.visibility = "hidden"; };
}
$("cel-close").addEventListener("click", hideCelebration);
veil.addEventListener("click", hideCelebration);
document.addEventListener("keydown", e => { if (e.key === "Escape"){ if (cel.style.visibility === "visible") hideCelebration(); else if (sheetOpen && !sheetLocked) closeSheet(); } });
function confetti(){
  if (reduce) return;
  const cv = $("confetti"), dev = $("device"); cv.hidden = false;
  const W = dev.clientWidth, H = dev.clientHeight, dpr = devicePixelRatio || 1;
  cv.width = W * dpr; cv.height = H * dpr; const ctx = cv.getContext("2d"); ctx.scale(dpr, dpr);
  const cs = getComputedStyle(document.documentElement);
  const cols = ["--g", "--g-2", "--p", "--p-2", "--a-saude", "--a-estudo"].map(v => cs.getPropertyValue(v).trim());
  const P = Array.from({length: 150}, (_, i) => ({x: W / 2 + (Math.random() - .5) * 60, y: H * .36, vx: (Math.random() - .5) * 13, vy: -Math.random() * 13 - 5, w: Math.random() * 7 + 4, h: Math.random() * 4 + 3, c: cols[i % cols.length], a: Math.random() * 6, s: (Math.random() - .5) * .35, round: Math.random() < .3}));
  let f = 0;
  (function tick(){
    ctx.clearRect(0, 0, W, H);
    for (const p of P){
      p.vy += .34; p.vx *= .985; p.vy *= .995; p.x += p.vx; p.y += p.vy; p.a += p.s;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.globalAlpha = Math.max(0, 1 - f / 170);
      if (p.round){ ctx.beginPath(); ctx.arc(0, 0, p.h * .7, 0, 7); ctx.fill(); } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (++f < 170) requestAnimationFrame(tick); else cv.hidden = true;
  })();
}

/* decorations: tap to wiggle, drop in on entry */
const rOf = el => parseFloat(el.style.getPropertyValue("--r")) || 0;
document.querySelectorAll(".deco").forEach(el => el.addEventListener("click", () => {
  const r = rOf(el);
  anim(el, [{transform: `rotate(${r + (r > 0 ? -9 : 9)}deg) scale(1.08)`}, {transform: `rotate(${r}deg)`}], springCurve(.45, .5));
}));
function dropDecos(){
  if (reduce) return;
  document.querySelectorAll("#v-metas .deco:not(.empty)").forEach((el, i) => {
    const r = rOf(el);
    anim(el, [{opacity: 0, transform: `translateY(-14px) rotate(${r + (i % 2 ? 16 : -16)}deg) scale(.7)`}, {opacity: 1, transform: `rotate(${r}deg)`}], springCurve(.6, .55), {delay: 150 + i * 140, fill: "backwards"});
  });
}

/* ================= data subscriptions ================= */
function subscribeGoals(){
  if (goalsUnsub) goalsUnsub();
  S.goals = [];
  goalsUnsub = onSnapshot(query(collection(db, "goals"), where("ym", "==", ym())), snap => {
    S.goals = snap.docs.map(d => ({id: d.id, ...d.data()}));
    renderAll();
  }, err => { console.error(err); toast("Sem permissão para ler as metas. Confira as regras do Firestore."); });
}
function startData(){
  unsubs.push(onSnapshot(collection(db, "profiles"), snap => {
    const p = {}; snap.docs.forEach(d => p[d.id] = d.data());
    S.profiles = p;
    renderAll();
    if (!onboardingShown && !(p[S.uid] && p[S.uid].name && p[S.uid].color) && !snap.metadata.fromCache) openOnboarding();
  }, err => { console.error(err); toast("Sua conta não tem acesso a este app."); }));
  unsubs.push(onSnapshot(collection(db, "photos"), snap => {
    const p = {}; snap.docs.forEach(d => p[d.id] = d.data().data);
    S.photos = p; applyPhotos(); renderAll();
  }, err => console.error(err)));
  subscribeGoals();
}
function stopData(){ unsubs.forEach(u => u()); unsubs = []; if (goalsUnsub) goalsUnsub(); goalsUnsub = null; }

/* ================= auth ================= */
const login = $("login"), tabbar = $("tabbar"), boot = $("boot");
const AUTH_ERR = {
  "auth/invalid-credential": "E-mail ou senha incorretos.",
  "auth/invalid-email": "Esse e-mail não parece completo.",
  "auth/user-disabled": "Essa conta foi desativada.",
  "auth/too-many-requests": "Muitas tentativas. Espere alguns minutos e tente de novo.",
  "auth/network-request-failed": "Sem conexão. Confira a internet."
};
$("login-form").addEventListener("submit", async e => {
  e.preventDefault();
  if (!configured) return;
  const email = $("login-email").value.trim(), pass = $("login-pass").value, err = $("login-err");
  const ok = /^\S+@\S+\.\S+$/.test(email);
  if (!ok || !pass){
    err.textContent = !email ? "Digite seu e-mail." : !ok ? "Esse e-mail não parece completo." : "Digite sua senha.";
    const f = $("login-field"); f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake");
    return;
  }
  err.textContent = "";
  $("login-btn").disabled = true; $("login-btn-l").innerHTML = '<span class="spinner"></span>';
  try { await signInWithEmailAndPassword(auth, email, pass); }
  catch(ex){
    err.textContent = AUTH_ERR[ex.code] || "Não deu para entrar. Tente de novo.";
    const f = $("login-field"); f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake");
  } finally { $("login-btn").disabled = false; $("login-btn-l").textContent = "entrar"; }
});
$("forgot").addEventListener("click", async () => {
  const email = $("login-email").value.trim(), err = $("login-err");
  if (!/^\S+@\S+\.\S+$/.test(email)){ err.textContent = "Digite seu e-mail acima para receber o link."; $("login-email").focus(); return; }
  try { await sendPasswordResetEmail(auth, email); err.textContent = ""; toast("enviamos um link para o seu e-mail"); }
  catch(ex){ err.textContent = AUTH_ERR[ex.code] || "Não deu para enviar o link agora."; }
});
$("logout").addEventListener("click", () => signOut(auth));

function showLogin(){
  boot.hidden = true; tabbar.hidden = true; $("fab").hidden = true;
  login.hidden = false; anim(login, [{opacity: 0}, {opacity: 1}], SOFT);
}
function enterApp(){
  boot.hidden = true;
  const t = todayIdx(); selWeek = curWeek() + 1; selDay = t >= 1 && t <= monthInfo().days ? t : 1;
  tabbar.hidden = false;
  if (!login.hidden){
    login.animate([{opacity: 1, transform: "none"}, {opacity: 0, transform: "scale(1.04)"}], {duration: reduce ? 1 : 320, easing: "ease-in", fill: "forwards"})
      .onfinish = () => { login.hidden = true; login.getAnimations().forEach(a => a.cancel()); };
  }
  anim(screens, [{opacity: 0, transform: "scale(.96)"}, {opacity: 1, transform: "none"}], SOFT);
  anim(tabbar, [{opacity: 0, transform: "translateX(-50%) translateY(30px)"}, {opacity: 1, transform: "translateX(-50%)"}], BOUNCY, {delay: reduce ? 0 : 120, fill: "backwards"});
  if (tab === "metas"){ const fab = $("fab"); fab.hidden = false; anim(fab, [{transform: "scale(0)"}, {transform: "none"}], BOUNCY, {delay: reduce ? 0 : 220, fill: "backwards"}); }
  setTimeout(dropDecos, 400);
  updateCompact();
}

if (!configured){
  boot.hidden = true; login.hidden = false; $("setup-warn").hidden = false;
} else {
  onAuthStateChanged(auth, user => {
    stopData();
    if (sheetOpen) closeSheet();
    if (!user){ S.uid = null; S.profiles = {}; S.goals = []; S.photos = {}; onboardingShown = false; showLogin(); return; }
    S.uid = user.uid;
    startData();
    renderNow();
    enterApp();
  });
}

const off = $("offline");
const net = () => { off.hidden = navigator.onLine; };
addEventListener("online", net); addEventListener("offline", net); net();
document.addEventListener("visibilitychange", () => { if (!document.hidden) renderAll(); });

if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
