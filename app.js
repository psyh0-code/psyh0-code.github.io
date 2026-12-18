{
const TF = window.TF, $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = { get(k) { try { return localStorage.getItem(k) } catch (e) { return null } }, set(k, v) { try { localStorage.setItem(k, v) } catch (e) { } } };
const API = "https://site.api.espn.com/apis/", S = API + "site/v2/sports/soccer/";
const NAME = Object.assign(Object.fromEntries(TF.COMPS), { "eng.fa": "FA Cup", "eng.league_cup": "League Cup", "esp.copa_del_rey": "Copa del Rey", "ger.dfb_pokal": "DFB-Pokal", "ita.coppa_italia": "Coppa Italia", "fra.coupe_de_france": "Coupe de France" });
const MAIN = new Set(TF.COMPS.map(c => c[0]));
const CUPOF = { "eng.1": ["eng.fa", "eng.league_cup"], "eng.2": ["eng.fa", "eng.league_cup"], "esp.1": ["esp.copa_del_rey"], "ger.1": ["ger.dfb_pokal"], "ita.1": ["ita.coppa_italia"], "fra.1": ["fra.coupe_de_france"] };
const CUPS = [...new Set(Object.values(CUPOF).flat())], SHOWN = new Set([...MAIN, ...CUPS]);
document.documentElement.dataset.pal = "gold";
let PLAY = false, IN_APP = false; try { if (new URLSearchParams(location.search).get("app") === "play") store.set("tf-play", "1"); if (/[?&]src=android/.test(location.search) || /^android-app:/.test(document.referrer)) store.set("tf-inapp", "1"); PLAY = store.get("tf-play") === "1"; IN_APP = PLAY || store.get("tf-inapp") === "1" } catch (e) { }
// Store edition wording (Google Play): predictions language, no betting calls to action
// Google Play edition: predictions only. Bet builder, prices, profit and bet tracking are switched off in code (PLAY checks);
// these replacements keep the remaining explanations neutral (the market is described, never promoted or linked).
const PLAYW = [["or link to bookmakers", "or link to betting sites"], ["the bookmakers price it", "the market prices it"], ["With their margin removed, bookmakers price it", "With its margin removed, the market prices it"], ["They agree with the model", "It agrees with the model"], ["Because they react to team news, their view", "Because it reacts to team news, its view"], ["Bookmaker prices", "Market prices"], ["Bookmaker,", "Market,"], ["against real bookmaker odds", "against real market prices"], ["real bookmaker odds", "real market prices"], ["bookmakers' best price", "best market price"], ["bookmakers' prices", "market prices"], ["bookmaker's price", "market price"], ["bookmaker odds", "market prices"], ["the bookmakers", "the market"], ["The bookmakers", "The market"], ["Bookmakers", "Market"], ["bookmakers", "the market"], ["bookmaker", "market"], ["Bet builder", "Combo builder"], ["My bets (profit tracker)", "My tracked picks"]];
const playw = h => PLAY ? PLAYW.reduce((t, [a, b]) => t.split(a).join(b), h) : h;
let ELO = {}, SIDE = null, DB = null, M = null, live = null, league = store.get("tf-league") || "eng.1";
if (!NAME[league]) league = "eng.1";
const ui = { ptype: "win", pt: "0.55", m: store.get("tf-mview") || "upcoming", t: "standings", p: "r", pos: "", team: "", mt: "pred" };
let favs = []; try { favs = JSON.parse(store.get("tf-favs") || "[]") } catch (e) { favs = [] }
const isFav = id => favs.includes(String(id));
let fcomps = []; try { fcomps = JSON.parse(store.get("tf-fcomp") || "[]") } catch (e) { fcomps = [] }
const isFC = c => fcomps.includes(c);
function toggleFC(c) { fcomps = isFC(c) ? fcomps.filter(x => x !== c) : fcomps.concat(c); store.set("tf-fcomp", JSON.stringify(fcomps)) }
const compOrder = () => [...TF.COMPS.filter(c => isFC(c[0])), ...TF.COMPS.filter(c => !isFC(c[0]))];
function toggleFav(id) { id = String(id); favs = isFav(id) ? favs.filter(x => x !== id) : favs.concat(id); store.set("tf-favs", JSON.stringify(favs)) }
const sims = {}, liveDone = {}, rosterDone = {}, sumCache = {};

/* ---------- formatting ---------- */
const pct = p => (p < 0.005 && p > 0 ? "<1" : p > 0.995 && p < 1 ? ">99" : Math.round(p * 100)) + "%";
const tfmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const dfmt = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });
const sdfmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const dkey = d => d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate();
function dayLabel(d) { const t = new Date(), y = new Date(t), m = new Date(t); y.setDate(t.getDate() - 1); m.setDate(t.getDate() + 1); const k = dkey(d); return k === dkey(t) ? "Today" : k === dkey(y) ? "Yesterday" : k === dkey(m) ? "Tomorrow" : dfmt.format(d) }
function ago(s) { const m = (Date.now() - new Date(s)) / 6e4; if (m < 60) return Math.max(1, Math.round(m)) + " min ago"; if (m < 1440) return Math.round(m / 60) + " h ago"; return Math.round(m / 1440) + " d ago" }
const team = id => (DB.teams[id] || ["TBD", "", ""]);
const tname = id => team(id)[0];
function badge(id, big) { const t = team(id), c = (t[2] || "").replace("#", ""), ok = /^[0-9a-f]{6}$/i.test(c) && !/^(ffffff|000000)$/i.test(c); const logo = live && !PLAY && /^\d+$/.test(String(id)) ? `<img src="https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png" alt="" loading="lazy" onerror="this.remove()">` : ""; return `<span class="badge${logo ? " lg" : ""}"${big ? ' style="width:44px;height:44px;font-size:13px;background:#' + (ok ? c : "3b5272") + '"' : ' style="background:#' + (ok ? c : "3b5272") + '"'}>${esc((t[1] || t[0] || "?").slice(0, 3))}${logo}</span>` }
const tlink = id => `<button type="button" class="tlink" data-team="${esc(id)}">${badge(id)}<span>${esc(tname(id))}</span></button>`;
const seg = (name, cur, opts) => `<div class="seg" role="group">${opts.map(([k, l]) => `<button type="button" data-seg="${name}" data-v="${k}" aria-pressed="${k === cur}">${l}</button>`).join("")}</div>`;
const probBar = (p, big) => `<div class="${big ? "bigbar" : "pb"}" aria-hidden="true"><i class="h" style="width:${p[0] * 100}%"></i><i class="d" style="width:${p[1] * 100}%"></i><i class="a" style="width:${p[2] * 100}%"></i></div>`;
const leagueMatches = l => DB.matches.filter(m => m.c === l);
// a league's list includes its domestic cup games that involve one of its teams
const matchesFor = l => { const ids = CUPOF[l] && new Set((DB.tables[l] || []).map(r => r.id)); return DB.matches.filter(m => m.c === l || (ids && CUPOF[l].includes(m.c) && (!ids.size || ids.has(m.h) || ids.has(m.a)))) };
function form(id, n) { return DB.matches.filter(m => m.done && m.hs != null && (m.h === id || m.a === id)).slice(-(n || 5)).map(m => { const me = m.h === id ? m.hs : m.as, op = m.h === id ? m.as : m.hs; return me > op ? "W" : me < op ? "L" : "D" }) }
const fhtml = f => `<span class="fm">${(f || []).map(x => `<i class="f${x}" title="${x}">${x}</i>`).join("")}</span>`;

/* ---------- data ---------- */
async function loadSnapshot() {
  const r = await fetch("data.json"); const total = +r.headers.get("content-length") || 0;
  if (!r.body || !r.body.getReader) return r.json();
  const rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; const el = $("loadtxt") || $("loadmsg"); if (el) el.textContent = `Loading match data… ${(got / 1048576).toFixed(1)} MB${total ? " of " + (total / 1048576).toFixed(1) + " MB" : ""}`; }
  return JSON.parse(new TextDecoder().decode(await new Blob(parts).arrayBuffer()));
}
async function getJ(u) { const r = await fetch(u); if (!r.ok) throw new Error(r.status); return r.json() }
const ym = d => d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0");
function merge(ms) { const ix = new Map(DB.matches.map((m, i) => [m.id, i])); for (const m of ms) { if (ix.has(m.id)) DB.matches[ix.get(m.id)] = m; else DB.matches.push(m) } DB.matches.sort((a, b) => a.t.localeCompare(b.t)) }
async function liveLeague(l, force) {
  if (live === false || (liveDone[l] && !force)) return false;
  const now = new Date(), months = [-1, 0, 1].map(k => ym(new Date(now.getFullYear(), now.getMonth() + k, 1)));
  try {
    const [st, nw, ld, ...mo] = await Promise.all([getJ(API + "v2/sports/soccer/" + l + "/standings"), getJ(S + l + "/news?limit=20").catch(() => null), getJ(S + l + "/statistics").catch(() => null), ...months.map(m => getJ(S + l + "/scoreboard?dates=" + m))]);
    for (const j of mo) merge(TF.normScoreboard(j, l, DB.teams));
    for (const c of CUPOF[l] || []) for (const j of await Promise.all(months.map(m => getJ(S + c + "/scoreboard?dates=" + m).catch(() => null)))) if (j) merge(TF.normScoreboard(j, c, DB.teams).map(m => Object.assign(m, { cup: 1 })));
    DB.tables[l] = TF.normStandings(st); if (nw) DB.news[l] = TF.normNews(nw); if (ld) DB.leaders[l] = TF.normLeaders(ld);
    live = true; liveDone[l] = new Date(); delete sims[l]; return true;
  } catch (e) { if (live === null) live = false; return false }
}
async function liveRosters(l) {
  if (!live || rosterDone[l] || !TF.DOM.includes(l)) return;
  rosterDone[l] = 1;
  try { let ts; try { ts = (await getJ(S + l + "/teams")).sports[0].leagues[0].teams.map(t => t.team.id) } catch (e) { ts = (DB.tables[l] || []).map(r => r.id) } const rs = await Promise.all(ts.map(id => getJ(S + l + "/teams/" + id + "/roster").then(j => TF.normRoster(j, id)).catch(() => []))); const all = rs.flat(); if (all.length) DB.players[l] = all } catch (e) { }
}
async function summary(m) {
  if (sumCache[m.id]) return sumCache[m.id];
  if (live) { try { const s = TF.normSummary(await getJ(S + m.c + "/summary?event=" + m.id)); return sumCache[m.id] = s } catch (e) { } }
  return DB.sums[m.id] || null;
}
// extra leagues (second divisions etc.) only feed the ratings; unpacked once, never shown
let XM = [];
function unpackX() { const X = DB.xm; XM = []; if (!X) return; const D0 = Date.UTC(2019, 0, 1); for (const r of X.r) XM.push({ id: "x" + XM.length, c: X.c[r[1]], t: new Date(D0 + r[0] * 864e5 + 432e5).toISOString().slice(0, 16) + "Z", s: "post", done: true, h: String(r[2]), a: String(r[3]), hs: r[4], as: r[5], sh: r.length > 6 ? r.slice(6, 10) : undefined, cup: 1, x: 1 }) }
const fitSet = () => XM.length ? DB.matches.concat(XM) : DB.matches;
function refit(fromSnap) {
  if (fromSnap && DB.fit) { M = Object.assign({}, TF.DEF, DB.fit, { mu: 0, home: 0, rho: TF.DEF.rho, w: TF.DEF.w, shrink: TF.DEF.shrink }); return }
  M = TF.fit(fitSet(), new Date().toISOString(), { init: M || undefined, dr: DB.fit && DB.fit.dr });
}
// live updates: only re-learn when a result is new (a live score ticking doesn't change team ratings),
// and do the heavy refit in a background worker so scrolling and taps never stall.
let doneSig = "", fitDead = false, fitW = null, fitBusy = false, fitAgain = false, fitId = 0;
function doneSignature() { let n = 0, g = 0; for (const m of DB.matches) if (m.done) { n++; g += (+m.hs || 0) * 7 + (+m.as || 0) * 3 + (m.lx ? 1 : 0) } return n + ":" + g }
function relearn() {
  predCache.clear();
  const sig = doneSignature(); if (sig === doneSig) return;
  doneSig = sig; TF.prep(DB.matches); TF.motivation(DB.matches); ELO = TF.elo(DB.matches).p; try { SIDE = TF.side(DB.matches) } catch (e) { SIDE = null } refitAsync();
}
function refitAsync() {
  if (fitBusy) { fitAgain = true; return }
  if (fitDead) { refit(); predCache.clear(); return }
  try {
    if (!fitW) {
      fitW = new Worker("fitworker.js");
      fitW.onmessage = e => { fitBusy = false; if (e.data.M) { M = e.data.M; predCache.clear() } else { refit() } if (fitAgain) { fitAgain = false; refitAsync() } else render() };
      fitW.onerror = ev => { ev.preventDefault?.(); fitW = null; fitDead = true; fitBusy = false; refit(); predCache.clear(); render() };
      if (XM.length) fitW.postMessage({ xm: XM });
    }
    fitBusy = true; fitW.postMessage({ id: ++fitId, def: TF.DEF, m: DB.matches, now: new Date().toISOString(), init: M, dr: DB.fit && DB.fit.dr });
  } catch (e) { fitW = null; fitBusy = false; refit(); predCache.clear() }
}
const predCache = new Map();
// first half, corners and cards for an upcoming match (separate tested models, see core.js C.side / C.half)
const moreCache = new Map();
function more(m) {
  if (!SIDE || m.s !== "pre" || !canPredict(m)) return null;
  const p = pred(m), ck = m.id + p.lh + p.la; if (moreCache.has(ck)) return moreCache.get(ck);
  const sp = TF.sidePred(SIDE, m), o = { ht: TF.half(p.lh, p.la) };
  if (sp.co) { const mu = sp.co[0] + sp.co[1]; o.co = { mh: sp.co[0], ma: sp.co[1], mu, L: [8.5, 9.5, 10.5].map(l => [l, TF.nbOver(mu, TF.SIDE.rCo, l)]) } }
  if (sp.cd) { const [a, b] = TF.cardMean(sp.cd[0], sp.cd[1], p.dc), mu = a + b; o.cd = { mh: a, ma: b, mu, raw: sp.cd[0] + sp.cd[1], L: [3.5, 4.5, 5.5].map(l => [l, TF.nbOver(mu, TF.SIDE.rCd, l)]) } }
  moreCache.set(ck, o); return o;
}
// the most likely side of a line market, as [label, chance, line, over?]
function bestLine(L, unit) { let b = null; for (const [l, po] of L) for (const [ov, q] of [[1, po], [0, 1 - po]]) if (!b || q > b[1]) b = [`${ov ? "Over" : "Under"} ${l} ${unit}`, q, l, ov]; return b }
function moreBlock(m) {
  const x = more(m); if (!x) return "";
  const H = esc(tname(m.h)), A = esc(tname(m.a)), q = x.ht;
  let h = `<h3>First half</h3><div class="kv"><div${xa("x", m.id, "h0")}><b>${pct(q.p[0])}</b><span>${H} lead at half-time</span></div><div${xa("x", m.id, "h1")}><b>${pct(q.p[1])}</b><span>Level at half-time</span></div><div${xa("x", m.id, "h2")}><b>${pct(q.p[2])}</b><span>${A} lead at half-time</span></div><div${xa("x", m.id, "ho")}><b>${pct(q.o05)}</b><span>Goal before half-time</span></div><div${xa("x", m.id, "hu")}><b>${pct(1 - q.o15)}</b><span>Under 1.5 first-half goals</span></div></div>`;
  if (x.co) h += `<h3>Corners</h3><div class="kv"><div${xa("x", m.id, "ce")}><b>${x.co.mu.toFixed(1)}</b><span>Expected corners (${H} ${x.co.mh.toFixed(1)}, ${A} ${x.co.ma.toFixed(1)})</span></div>${x.co.L.map(([l, po]) => `<div${xa("x", m.id, "c" + l)}><b>${pct(po)}</b><span>Over ${l} corners</span></div>`).join("")}</div>`;
  if (x.cd) h += `<h3>Cards</h3><div class="kv"><div${xa("x", m.id, "de")}><b>${x.cd.mu.toFixed(1)}</b><span>Expected cards (${H} ${x.cd.mh.toFixed(1)}, ${A} ${x.cd.ma.toFixed(1)})</span></div>${x.cd.L.map(([l, po]) => `<div${xa("x", m.id, "d" + l)}><b>${pct(po)}</b><span>Over ${l} cards</span></div>`).join("")}</div>`;
  if (x.co || x.cd) h += `<p class="note">Corners and cards are much harder to call than goals: in testing, the model's corner calls were right about ${E2("co")} of the time and card calls about ${E2("cd")}. Yellow and red cards both count, one each.</p>`;
  return h;
}
const E2 = key => { const T = DB.easy && DB.easy[key] && DB.easy[key].tiers; if (!T) return "–"; const t = T[0]; return t[1] ? pct(t[2] / t[1]) : "–" };
function xMore(m, key) {
  const x = more(m); if (!x) return "";
  const p = pred(m), H = esc(tname(m.h)), A = esc(tname(m.a)), q = x.ht;
  if (key[0] === "h") {
    const lab = { h0: [`${H} leading at half-time`, q.p[0], "ht"], h1: ["level at half-time", q.p[1], "ht"], h2: [`${A} leading at half-time`, q.p[2], "ht"], ho: ["a goal before half-time", q.o05, "hto"], hu: ["under 1.5 first-half goals", 1 - q.o15, "htu"] }[key]; if (!lab) return "";
    let h = `<h3>Why ${pct(lab[1])} for ${lab[0]}</h3><p>Over the whole match Kickwise expects ${H} to score ${p.lh.toFixed(2)} and ${A} ${p.la.toFixed(2)}. In past games in these competitions, about ${Math.round(TF.SIDE.fHt * 100)}% of goals came before half-time, so the first-half expectation is ${q.lh.toFixed(2)} for ${H} and ${q.la.toFixed(2)} for ${A}.</p><p>From those, the model works out the chance of every half-time score and adds up the ones where this happens. First halves are tighter than full games, so a level score at the break is common even when one side is much stronger.</p>`;
    const c = chanceRight(lab[2], lab[2] === "ht" ? Math.max(...q.p) : lab[1]);
    if (c && (lab[2] !== "ht" || lab[1] === Math.max(...q.p))) h += `<p class="xcal">Calls like this were right ${pct(c.p)} of the time (${c.n.toLocaleString("en-GB")} tested).</p>`;
    return h;
  }
  const isC = key[0] === "c", y = isC ? x.co : x.cd; if (!y) return "";
  const R = isC ? SIDE.co : SIDE.cd, lg = R.L[m.c] || { h: R.h0, a: R.a0 }, th = R.T[m.h], ta = R.T[m.a], unit = isC ? "corners" : "cards";
  const rel = v => { const d = Math.round((v - 1) * 100); return d === 0 ? "about the league average" : `${Math.abs(d)}% ${d > 0 ? "above" : "below"} the league average` };
  let h = key.length === 2 ? `<h3>Why ${y.mu.toFixed(1)} expected ${unit}</h3>` : (() => { const l = +key.slice(1), po = y.L.find(z => z[0] === l)[1]; return `<h3>Why ${pct(po)} for over ${l} ${unit}</h3>` })();
  h += isC
    ? `<p>In this league a home side wins about ${lg.h.toFixed(1)} corners a game and the away side ${lg.a.toFixed(1)}. ${H} win ${rel(th.f)} and concede ${rel(th.a)}; ${A} win ${rel(ta.f)} and concede ${rel(ta.a)}. Matching one side's corners against what the other gives up gives ${y.mh.toFixed(1)} for ${H} and ${y.ma.toFixed(1)} for ${A}.</p>`
    : `<p>In this league the home side gets about ${lg.h.toFixed(1)} cards a game and the away side ${lg.a.toFixed(1)}. ${H} pick up cards ${rel(th.f)} and draw them from opponents ${rel(th.a)}; ${A} ${rel(ta.f)} and ${rel(ta.a)}. ${Math.abs(p.dc[0] - p.dc[2]) < 0.3 ? "This looks like a close game, and close games bring more cards, so the count is nudged up" : "One side is clearly stronger, and one-sided games bring fewer cards, so the count is nudged down"}: ${y.raw.toFixed(1)} becomes ${y.mu.toFixed(1)}.</p>`;
  h += `<p>Ratings learn from every match since 2019, recent ones counting more. The chance of each total comes from a spread that allows for how much ${unit} vary from game to game.</p><table class="xt">${y.L.map(([l, po]) => xRow(`Over ${l} ${unit}`, pct(po), `under: ${pct(1 - po)}`)).join("")}</table>`;
  const b = bestLine(y.L, unit), c = chanceRight(isC ? "co" : "cd", b[1]);
  if (c) h += `<p class="xcal">The likeliest call here is ${b[0].toLowerCase()} (${pct(b[1])}). Calls at that level were right ${pct(c.p)} of the time (${c.n.toLocaleString("en-GB")} tested).</p>`;
  return h + `<p class="note">ESPN doesn't name referees, so the referee's own card rate can't be used.</p>`;
}
function vPicksMore(type) {
  const ths = type === "half" ? [0.7, 0.75, 0.8] : type === "cards" ? [0.65, 0.7, 0.75] : [0.6, 0.65, 0.7];
  if (!ths.map(String).includes(ui.pt)) ui.pt = String(ths[0]);
  const th = +ui.pt, now = Date.now(), wk = now + 8 * 864e5, list = [];
  for (const m of DB.matches) {
    if (m.s !== "pre" || !MAIN.has(m.c) || +new Date(m.t) < now - 3 * 36e5 || +new Date(m.t) > wk) continue;
    const x = more(m); if (!x) continue;
    if (type === "half") { const c = [["Goal before half-time", x.ht.o05, "hto"], ["Under 1.5 first-half goals", 1 - x.ht.o15, "htu"]].filter(z => z[1] >= th).map(z => [z[0], z[1], z[2], chanceRight(z[2], z[1])]).sort((a, b) => (b[3] ? b[3].p : b[1]) - (a[3] ? a[3].p : a[1]))[0]; if (c) list.push({ m, lab: c[0], p: c[1], key: c[2], c: c[3] }) }
    else { const y = type === "corners" ? x.co : x.cd; if (!y) continue; const b = bestLine(y.L, type); if (b[1] >= th) list.push({ m, lab: b[0], p: b[1], key: type === "corners" ? "co" : "cd", c: chanceRight(type === "corners" ? "co" : "cd", b[1]) }) }
  }
  list.sort((a, b) => a.m.t.localeCompare(b.m.t));
  const key = type === "half" ? "hto" : type === "corners" ? "co" : "cd", T = DB.easy[key] && DB.easy[key].tiers.find(t => t[0] === th) || [th, 0, 0];
  const name = type === "half" ? "First-half" : type === "corners" ? "Corner" : "Card";
  let h = `<h2 class="sec" style="margin-top:0">${name} picks were right ${T[1] ? pct(T[2] / T[1]) : "–"} of the time in testing</h2>`;
  h += `<div class="segl">Only picks rated at least</div>` + seg("pt", ui.pt, ths.map(t => [String(t), `${Math.round(t * 100)}%+`]));
  h += `<div class="kpi"><div><b>${T[1] ? pct(T[2] / T[1]) : "–"}</b><span>Right in testing (${T[1].toLocaleString("en-GB")} tested calls)</span></div></div>`;
  h += `<p class="note">${type === "half" ? "First-half picks use the same expected goals as the match prediction, scaled to the first 45 minutes." : type === "corners" ? "Corner picks come from each team's corners won and conceded. Corners are close to a coin flip: even the best calls are right only about two times in three." : "Card picks come from each team's cards and how close the game looks. Yellow and red cards count one each. ESPN doesn't name referees, so their card rates can't be used."}</p>`;
  h += `<h2 class="sec">Next 8 days · ${list.length} pick${list.length === 1 ? "" : "s"}</h2>`;
  h += list.length ? list.map(z => `<div class="pkw"><button type="button" class="pk" data-m="${esc(z.m.id)}"><span class="lab">${esc(z.lab)}</span><span class="pp"${xa("pk", z.m.id, z.key, "", z.p)}>${z.c ? pct(z.c.p) : pct(z.p)}</span><small>${z.c ? `Chance it's right: ${pct(z.c.p)}, from ${z.c.n.toLocaleString("en-GB")} similar past calls · ` : ""}${esc(tname(z.m.h))} vs ${esc(tname(z.m.a))} · ${esc(NAME[z.m.c])} · ${esc(dayLabel(new Date(z.m.t)))} ${tfmt.format(new Date(z.m.t))}</small></button></div>`).join("") : `<p class="empty">No match in the next 8 days clears the bar yet.</p>`;
  return h + `<p class="note">The big number is how often past calls with the same confidence came true. Picks are a guide for fun, not betting advice.</p>`;
}
function pred(m) { const k = m.id + m.s + m.hs + m.as + m.clk + (m.o ? m.o.join() : "") + (m.lx ? m.lx.join() : ""); if (!predCache.has(k)) predCache.set(k, TF.predict(M, m, { elo: ELO[m.id] })); return predCache.get(k) }
const canPredict = m => !m.done && m.h && m.a && !/postp|canc|susp|abd/i.test(m.det);

/* ---------- views ---------- */
function card(m) {
  const pre = m.s === "pre", inp = m.s === "in", dt = new Date(m.t);
  const ct = m.cup ? `<small class="ctag">${esc(NAME[m.c] || "Cup")}</small>` : "", pens = /pen/i.test(m.det || "") ? "<small>Pens</small>" : /AET/i.test(m.det || "") ? "<small>AET</small>" : "";
  const t = inp ? `<div class="t live"><span class="lv"></span>${esc(m.clk || "Live")}${ct}</div>` : pre ? `<div class="t">${/postp|canc|susp/i.test(m.det) ? esc(m.det) : tfmt.format(dt)}${ct}</div>` : `<div class="t">FT${pens}${ct}</div>`;
  const row = (id, sc, win) => `<div class="tm${win ? " win" : ""}">${badge(id)}<span>${esc(tname(id))}</span></div><div class="sc">${pre ? "" : esc(sc)}</div>`;
  let pb = "";
  if (canPredict(m)) { const p = pred(m).p; pb = probBar(p) + `<div class="pl"><span${xa("r", m.id, 0)}>Home <b>${pct(p[0])}</b></span><span${xa("r", m.id, 1)}>Draw <b>${pct(p[1])}</b></span><span${xa("r", m.id, 2)}>Away <b>${pct(p[2])}</b></span></div>` }
  let tag = "";
  if (pre && canPredict(m)) { const pk = pickOf(m); if (pk.p >= 0.55) tag = `<span class="ptag"${xa("pk", m.id, m.o ? "safeWin" : "win", pk.k, pk.p)}>Pick: ${pk.k === 1 ? "Draw" : esc(tname(pk.k === 0 ? m.h : m.a))}</span>` }
  if (pre && m.lchg) tag += `<span class="ptag lu${m.lchg.changed ? " chg" : ""}">Lineups in · ${esc(m.lchg.msg)}</span>`;
  return `<button type="button" class="m" data-m="${esc(m.id)}">${t}${row(m.h, m.hs, m.done && m.hs > m.as)}${row(m.a, m.as, m.done && m.as > m.hs)}${pb}${tag}</button>`;
}
function spotlight(L, now) {
  const up = L.filter(m => m.s === "pre" && canPredict(m) && +new Date(m.t) > now && +new Date(m.t) < now + 8 * 864e5);
  if (!up.length) return "";
  const str = id => (M.att[id] || 0) - (M.def[id] || 0);
  const m = up.reduce((b, x) => str(x.h) + str(x.a) > str(b.h) + str(b.a) ? x : b), r = pred(m), pk = pickOf(m), dt = new Date(m.t);
  const side = (id, p, cls) => `<div class="hs">${badge(id, true)}<b>${esc(tname(id))}</b><span class="${cls}"${xa("r", m.id, id === m.h ? 0 : 2)}>${pct(p)}</span></div>`;
  return `<button type="button" class="hero" data-m="${esc(m.id)}"><div class="hk">Match of the week · ${esc(dayLabel(dt))} ${tfmt.format(dt)}</div><div class="hr">${side(m.h, r.p[0], "ph")}<div class="hv">vs<small>Draw ${pct(r.p[1])}</small></div>${side(m.a, r.p[2], "pa")}</div>${probBar(r.p, true)}<div class="hf"><span>Model pick <b>${pk.p >= 0.55 ? (pk.k === 1 ? "Draw" : esc(tname(pk.k === 0 ? m.h : m.a))) : "Too close"}</b></span><span>Over 2.5 <b>${pct(r.o25)}</b></span><span>Both score <b>${pct(r.btts)}</b></span></div>${heroWhy(m)}</button>`;
}
const fcRank = c => isFC(c) || Object.entries(CUPOF).some(([l, cs]) => isFC(l) && cs.includes(c)) ? 1 : 0;
function vToday() {
  const now = new Date(), k = dkey(now), T = DB.matches.filter(m => SHOWN.has(m.c) && dkey(new Date(m.t)) === k);
  const order = [...compOrder().map(c => c[0]), ...CUPS].sort((a, b) => (fcRank(b) - fcRank(a)));
  let h = "";
  if (!T.length) {
    const nx = DB.matches.find(m => SHOWN.has(m.c) && m.s === "pre" && +new Date(m.t) > +now);
    return h + `<p class="empty">No games today in the competitions Kickwise covers.${nx ? ` Next game: ${esc(dayLabel(new Date(nx.t)))}.` : ""}</p>`;
  }
  const lvN = T.filter(m => m.s === "in").length;
  h += `<div class="sum">${T.length} game${T.length === 1 ? "" : "s"} today${lvN ? ` · <b style="color:var(--live)">${lvN} live</b>` : ""} · ${T.filter(m => m.s === "post").length} finished</div>`;
  for (const c of order) { const G = T.filter(m => m.c === c); if (!G.length) continue; h += `<div class="comp"><span class="cm" style="background:${CCOL[c] || "var(--mute)"}"></span>${esc(NAME[c])}<small>${G.length}</small></div>` + G.map(card).join("") }
  return h;
}
const CCOL = { "eng.1": "#7b2cbf", "esp.1": "#e63946", "ger.1": "#d00000", "ita.1": "#0077b6", "fra.1": "#1d3557", "uefa.champions": "#023e8a", "uefa.europa": "#f77f00", "uefa.europa.conf": "#2a9d8f", "eng.2": "#5a189a", "ned.1": "#ff6d00", "por.1": "#2b9348", "eng.fa": "#9d4edd", "eng.league_cup": "#9d4edd", "esp.copa_del_rey": "#ef476f", "ger.dfb_pokal": "#e85d04", "ita.coppa_italia": "#48cae4", "fra.coupe_de_france": "#457b9d" };
function rail() {
  const now = Date.now(), L = matchesFor(league);
  let h = `<aside class="rail">${spotlight(L, now)}`;
  const up = DB.matches.filter(m => m.s === "pre" && MAIN.has(m.c) && canPredict(m) && +new Date(m.t) > now && +new Date(m.t) < now + 4 * 864e5).map(m => { const pk = pickOf(m); if (pk.p < 0.6) return null; if (m.o && m.o.indexOf(Math.max(...m.o)) !== pk.k) return null; return { m, pk } }).filter(Boolean).sort((a, b) => b.pk.p - a.pk.p).slice(0, 6);
  if (up.length) h += `<div class="panel xtra"><div class="ph2">Top picks <small>next 4 days</small></div>${up.map(({ m, pk }) => `<button type="button" class="tp" data-m="${esc(m.id)}"><span class="cm" style="background:${CCOL[m.c]}"></span><span class="tpl"><b>${pickLabel(m, pk.k)}</b><small>${esc(tname(m.h))} vs ${esc(tname(m.a))} · ${esc(dayLabel(new Date(m.t)))}</small></span><span class="tpp">${pct(pk.p)}</span></button>`).join("")}<div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px"><button type="button" class="star sharebtn" data-share="picks" style="margin:0">Share image</button><a class="more" href="#picks" style="margin:0">All picks →</a></div></div>`;
  const T = (DB.tables[league] || []).filter(r => !r.grp || r.grp === DB.tables[league][0].grp).slice(0, 8);
  if (T.length) h += `<div class="panel xtra"><div class="ph2">${esc(NAME[league])} <small>top ${T.length}</small></div><table class="mini"><tbody>${T.map(r => `<tr><td class="rk">${r.rank}</td><td class="tn">${tlink(r.id)}</td><td>${r.gd > 0 ? "+" : ""}${r.gd}</td><td><b>${r.pts}</b></td></tr>`).join("")}</tbody></table><a class="more" href="#table">Full table →</a></div>`;
  return h + `</aside>`;
}
function vMatches() { return `<div class="mseg">${seg("m", ui.m, [["my", "My day"], ["today", "Today"], ["upcoming", "Upcoming"], ["results", "Results"]])}</div><div class="lay${ui.m === "my" || ui.m === "today" ? " dayv" : ""}"><div class="lmain">${vMatches0()}</div>${rail()}</div>` }
function vMatches0() {
  if (ui.m === "my") return vMyDay();
  if (ui.m === "today") return yestBlock() + vToday();
  const L = matchesFor(league), now = Date.now(), lv = L.filter(m => m.s === "in");
  const list = ui.m === "upcoming" ? L.filter(m => m.s === "pre" && +new Date(m.t) > now - 3 * 36e5).slice(0, 50) : L.filter(m => m.s === "post").slice(-50).reverse();
  let h = "";
  if (favs.length) {
    const fm = DB.matches.filter(m => (isFav(m.h) || isFav(m.a)) && (m.s === "in" || (m.s === "pre" && +new Date(m.t) < now + 8 * 864e5 && +new Date(m.t) > now - 3 * 36e5) || (m.s === "post" && +new Date(m.t) > now - 3 * 864e5))).slice(0, 8);
    h += `<div class="day yt" style="color:var(--ink)">Your teams <button type="button" class="star alb" data-alerts aria-pressed="${alertsOn}">${alertsOn ? "🔔 Alerts on" : "🔕 Turn on goal alerts"}</button></div>` + (fm.length ? fm.map(m => `<div class="note" style="margin:6px 2px 4px">${esc(m.s === "in" ? "Live now" : dayLabel(new Date(m.t)))} · ${esc(NAME[m.c] || "")}</div>` + card(m)).join("") : `<p class="note">No games for your teams in the next 8 days.</p>`);
  }
  if (lv.length) h += `<div class="day" style="color:var(--live)">Live now</div>` + lv.map(card).join("");
  if (!list.length) h += `<p class="empty">${ui.m === "upcoming" ? "No upcoming matches scheduled yet." : "No results yet."}</p>`;
  let last = ""; for (const m of list) { const l = dayLabel(new Date(m.t)); if (l !== last) { h += `<div class="day">${esc(l)}${m.r && !TF.DOM.includes(m.c) ? " · " + esc(m.r) : ""}</div>`; last = l } h += card(m) }
  if (ui.m === "upcoming" && list.length) h += `<p class="note">Bars show home win, draw and away win chances. Where bookmaker odds exist they are blended in. Tap a match for the full breakdown.</p>`;
  return h;
}
function zones(tab) { const z = []; for (const r of tab) if (r.note && !z.some(x => x.n === r.note)) z.push({ n: r.note, c: r.nc, ranks: tab.filter(x => x.note === r.note).map(x => x.rank) }); return z }
function vTable() {
  const tab = DB.tables[league] || [];
  if (!tab.length) return `<p class="empty">No table for this competition yet.</p>`;
  let h = seg("t", ui.t, [["standings", "Standings"], ["forecast", "Forecast"], ["sim", "Simulator"], ["strength", "Strength"]]);
  if (ui.t === "forecast") return h + vForecast(tab);
  if (ui.t === "sim") return h + (sims[league] ? vSimulator(tab) : (runSimAsync(league), `<p class="empty">Simulating…</p>`));
  if (ui.t === "strength") return h + vStrength(tab);
  const groups = [...new Set(tab.map(r => r.grp))], notes = new Map();
  for (const g of groups) {
    if (g) h += `<h2 class="grp">${esc(g)}</h2>`;
    h += `<div class="scroll"><table><thead><tr><th>#</th><th style="text-align:left">Team</th><th>P</th><th class="hs">W</th><th class="hs">D</th><th class="hs">L</th><th class="hs">Goals</th><th>GD</th><th>Pts</th><th class="hs">Form</th></tr></thead><tbody>`;
    for (const r of tab.filter(r => r.grp === g)) { if (r.note) notes.set(r.note, r.nc); h += `<tr><td class="rk">${r.nc ? `<i style="background:${esc(r.nc)}"></i>` : ""}${r.rank}</td><td class="tn">${tlink(r.id)}</td><td>${r.gp}</td><td class="hs">${r.w}</td><td class="hs">${r.d}</td><td class="hs">${r.l}</td><td class="hs">${r.gf}:${r.ga}</td><td>${r.gd > 0 ? "+" : ""}${r.gd}</td><td class="pts">${r.pts}</td><td class="hs">${fhtml(form(r.id))}</td></tr>` }
    h += `</tbody></table></div>`;
  }
  return h + `<div class="legend">${[...notes].map(([n, c]) => `<span><i style="background:${esc(c)}"></i>${esc(n)}</span>`).join("")}</div><p class="note">Tap a team for its page.</p>`;
}
function runSim(l) {
  const tab = DB.tables[l], dom = TF.DOM.includes(l), maxG = dom ? 2 * (tab.length - 1) : 8, cnt = {};
  for (const r of tab) cnt[r.id] = r.gp;
  const ids = new Set(tab.map(r => r.id)), fx = [];
  for (const m of leagueMatches(l)) if (m.s !== "post" && ids.has(m.h) && ids.has(m.a) && !/postp|canc/i.test(m.det) && cnt[m.h] < maxG && cnt[m.a] < maxG) { fx.push(m.s === "in" ? Object.assign({}, m, { s: "pre" }) : m); cnt[m.h]++; cnt[m.a]++ }
  const res = TF.simulate(M, tab, fx, 10000); return sims[l] = { res, n: fx.length, zones: zones(tab), dom };
}
// season simulation in the background worker, so the Table tab never stalls
let simW = null; const simPend = {};
function runSimAsync(l) {
  if (simPend[l]) return; simPend[l] = 1;
  const done = () => { delete simPend[l]; if (tab() === "table") render() };
  try {
    if (simDead) { runSim(l); done(); return }
    if (!simW) { simW = new Worker("fitworker.js"); simW.onmessage = e => { const d = e.data, L = d.sim; if (d.res) sims[L] = Object.assign(sims["_" + L], { res: d.res }); else simLocal(L); delete simPend[L]; delete simJob[L]; if (tab() === "table") render() }; simW.onerror = ev => { ev.preventDefault?.(); simW = null; simDead = true; for (const k in simPend) { simLocal(k); delete simPend[k] } if (tab() === "table") render() } }
    const tb = DB.tables[l], dom = TF.DOM.includes(l), maxG = dom ? 2 * (tb.length - 1) : 8, cnt = {};
    for (const r of tb) cnt[r.id] = r.gp;
    const ids = new Set(tb.map(r => r.id)), fx = [];
    for (const m of leagueMatches(l)) if (m.s !== "post" && ids.has(m.h) && ids.has(m.a) && !/postp|canc/i.test(m.det) && cnt[m.h] < maxG && cnt[m.a] < maxG) { fx.push(m.s === "in" ? Object.assign({}, m, { s: "pre" }) : m); cnt[m.h]++; cnt[m.a]++ }
    sims["_" + l] = { n: fx.length, zones: zones(tb), dom };
    simPost(l, tb, fx);
  } catch (e) { runSim(l); done() }
}
// jobs are kept until the worker answers, so they can run on the page if the worker fails to load
let simDead = false; const simJob = {};
function simPost(key, tb, fx) { simJob[key] = { tb, fx }; if (simDead || !simW) { simLocal(key); delete simPend[key]; return } simW.postMessage({ sim: key, M, tab: tb, fx, n: 10000 }) }
function simLocal(key) { const j = simJob[key]; delete simJob[key]; if (!j) return; try { sims[key] = Object.assign(sims["_" + key] || {}, { res: TF.simulate(M, j.tb, j.fx, 10000) }) } catch (e) { } }
function heat(p, col, x) { return `<td class="heat"${x || ""} style="background:color-mix(in srgb, ${col} ${Math.round(Math.min(1, p) * 85)}%, transparent)">${p >= 0.995 ? "✓" : p < 0.001 ? "–" : pct(p)}</td>` }
function vForecast(tab) {
  if (!sims[league]) { runSimAsync(league); return `<p class="empty">Simulating the rest of the season 10,000 times…</p>` }
  const S = sims[league], rows = S.res.map((r, i) => ({ ...r, row: tab[i] })).sort((a, b) => b.pts - a.pts || b.gd - a.gd);
  const cols = [{ n: S.dom ? "Champion" : "Top spot", f: r => r.pos[0], c: "var(--acc)" }].concat(S.zones.map(z => ({ n: z.n, f: r => z.ranks.reduce((s, k) => s + (r.pos[k - 1] || 0), 0), c: z.c || "#3ddc97" })));
  let h = `<div class="scroll"><table class="fc"><thead><tr><th style="text-align:left">Team</th><th>Pts now</th><th>Proj. pts</th>${cols.map(c => `<th>${esc(c.n)}</th>`).join("")}</tr></thead><tbody>`;
  for (const r of rows) h += `<tr><td class="tn">${tlink(r.id)}</td><td>${r.row.pts}</td><td class="pts">${r.pts.toFixed(1)}</td>${cols.map(c => heat(c.f(r), c.c, xa("f", r.id, c.n, c.f(r)))).join("")}</tr>`;
  return h + `</tbody></table></div><p class="note">From 10,000 simulations of the ${S.n} remaining ${S.dom ? "league" : "league-phase"} matches, each played out with the same model that gives match probabilities. Every simulated season also nudges each team's strength up or down at random, because ratings are uncertain and form changes over a season. Projected points are the average final total. Ties are split by goal difference, then goals scored.</p>`;
}
function rating(id, l) { const mc = M.mc[l] ?? Math.log(1.35), hc = (M.hc[l] || 0) / 2; return { gf: Math.exp(mc + hc + (M.att[id] || 0)), ga: Math.exp(mc + hc + (M.def[id] || 0)) } }
function vStrength(tab) {
  const rows = tab.filter(r => r.id in M.att).map(r => ({ ...r, ...rating(r.id, league) })).sort((a, b) => (b.gf - b.ga) - (a.gf - a.ga));
  const mx = Math.max(...rows.map(r => Math.max(r.gf, r.ga)), 2.2);
  let h = `<div class="bars"><div class="str strh"><span>Team</span><span>Scores per game</span><span>Concedes per game</span></div>`;
  for (const r of rows) h += `<div class="str"><span class="tm">${tlink(r.id)}</span><span class="lane" title="${r.gf.toFixed(2)}"><i class="h" style="width:${r.gf / mx * 100}%"></i></span><span class="lane" title="${r.ga.toFixed(2)}"><i class="a" style="width:${r.ga / mx * 100}%"></i></span></div>`;
  return h + `</div><p class="note">Expected goals scored and conceded per game against an average ${esc(NAME[league])} side, from the model's ratings. Ratings weigh every result since the 2019-20 season across all eleven competitions, their domestic cups and 17 more European leagues, adjust for the strength of each opponent, and count recent matches more. Sorted by expected goal difference; a shorter orange bar is a better defence.</p>`;
}
const PS = [
  ["r", "Kickwise rating", p => p.app >= 3 ? pRating(p, league) : null, 3], ["g", "Goals", p => p.g], ["a", "Assists", p => p.a], ["ga", "Goals + assists", p => p.g + p.a], ["sh", "Shots", p => p.sh], ["sot", "Shots on target", p => p.sot],
  ["acc", "Shots on target %", p => p.sh >= 10 ? p.sot / p.sh : null, 1], ["conv", "Goals per shot", p => p.sh >= 10 ? p.g / p.sh : null, 1], ["gpa", "Goals per appearance", p => p.app >= 5 ? p.g / p.app : null, 2],
  ["fs", "Fouls won", p => p.fs], ["fc", "Fouls committed", p => p.fc], ["yc", "Yellow cards", p => p.yc], ["rc", "Red cards", p => p.rc], ["sv", "Saves", p => p.sv], ["svp", "Save %", p => p.sf >= 20 ? p.sv / p.sf : null, 1]];

/* ---------- Kickwise player rating (from ESPN season stats, no official ratings exist in free data) ---------- */
// per start: goals, assists, shots on target, other shots, fouls won (+); fouls, cards, own goals (-);
// defenders/keepers/midfielders also share their team's goals-conceded rate; keepers: saves and goals conceded.
// Few starts pull a rating toward average. Then each position is centred on 6.6 within its league, so a
// defender is compared with defenders. Scale 3-10.
const rateCache = new Map();
function rawRate(p, l) {
  if (!p || !p.app) return null;
  const n = p.app, s = Math.max(n - (p.sub || 0) * 0.6, 1), d = x => (x || 0) / n;
  const row = (DB.tables[l] || []).find(r => r.id === p.tid), def = 1.35 - (row && row.gp ? row.ga / row.gp : 1.35);
  const raw = p.pos === "G" ? 6.3 + 0.15 * d(p.sv) - 0.45 * (d(p.gc) - 1.35) - d(p.rc) - 0.6 * d(p.og)
    : 6.2 + 1.3 * d(p.g) + 0.9 * d(p.a) + 0.2 * d(p.sot) + 0.05 * d(p.sh - p.sot) + 0.08 * d(p.fs) - 0.06 * d(p.fc) - 0.25 * d(p.yc) - 1.2 * d(p.rc) - 0.6 * d(p.og) + (p.pos === "D" ? 0.7 : p.pos === "M" ? 0.35 : 0.15) * def;
  return 6.2 + (raw - 6.2) * s / (s + 4);
}
function leagueOf(p) { for (const l in DB.players) if ((DB.players[l] || []).includes(p)) return l; return league }
function pRating(p, l) {
  if (!p || !p.app) return null;
  l = l || leagueOf(p);
  const P = DB.players[l] || [], key = l + "|" + P.length;
  let med = rateCache.get(key);
  if (!med) { med = {}; for (const pos of ["G", "D", "M", "F"]) { const R = P.filter(x => x.pos === pos && x.app >= 5).map(x => rawRate(x, l)).sort((a, b) => a - b); med[pos] = R.length ? R[R.length >> 1] : 6.4 } rateCache.set(key, med) }
  const r = 6.6 + (rawRate(p, l) - (med[p.pos] ?? 6.4)) * 1.2;
  return Math.max(3, Math.min(10, r));
}
const rCol = r => r >= 7.5 ? "#1db954" : r >= 7 ? "#7ccf5a" : r >= 6.5 ? "#d4b13a" : r >= 6 ? "#e08a3c" : "#d9534f";
const rBadge = (r, pid) => r == null ? "" : `<span class="rt" style="background:${rCol(r)}" title="Kickwise rating"${pid ? xa("pr", pid) : ""}>${r.toFixed(1)}</span>`;
// player photo from ESPN's image server when online; initials otherwise or when no photo exists
function pPhoto(p, big) {
  const ini = esc(String(p.n || "?").split(/\s+/).map(w => w[0]).filter(Boolean).slice(0, 2).join(""));
  const img = live && !PLAY && /^\d+$/.test(String(p.id)) ? `<img src="https://a.espncdn.com/combiner/i?img=/i/headshots/soccer/players/full/${p.id}.png&w=${big ? 160 : 96}&h=${big ? 116 : 70}&scale=crop" alt="" loading="lazy" onerror="this.remove()">` : "";
  return `<span class="pph${big ? " big" : ""}">${ini}${img}</span>`;
}
let cmp = []; try { cmp = JSON.parse(store.get("tf-cmp") || "[]") } catch (e) { cmp = [] }
const findP = id => { for (const l in DB.players) { const p = (DB.players[l] || []).find(x => x.id === id); if (p) return p } return null };
function compareBlock() {
  const ps = cmp.map(findP).filter(Boolean);
  if (!ps.length) return `<p class="note" style="margin-top:0">Tap ⇄ next to two players to compare them side by side.</p>`;
  if (ps.length === 1) return `<div class="panel"><div class="ph2">Compare <small>pick one more player with ⇄</small></div><p style="margin:0"><b>${esc(ps[0].n)}</b> <small style="color:var(--mute)">${esc(tname(ps[0].tid))}</small> <button type="button" class="tlink" data-cmpclr="1" style="color:var(--mute)">clear</button></p></div>`;
  const [A, B] = ps, per = (p, k) => p.app ? p[k] / p.app : 0, rate = (a, b) => b ? a / b : 0;
  const keeper = A.pos === "G" && B.pos === "G";
  const rows = keeper ? [["Kickwise rating", p => pRating(p), 2], ["Appearances", p => p.app], ["Saves", p => p.sv], ["Saves per game", p => per(p, "sv"), 2], ["Goals conceded", p => p.gc, 0, 1], ["Conceded per game", p => per(p, "gc"), 2, 1], ["Save rate", p => rate(p.sv, p.sv + p.gc), 1]]
    : [["Kickwise rating", p => pRating(p), 2], ["Appearances", p => p.app], ["Goals", p => p.g], ["Assists", p => p.a], ["Goals + assists per game", p => rate(p.g + p.a, p.app), 2], ["Shots", p => p.sh], ["Shots on target", p => p.sot], ["Shot accuracy", p => rate(p.sot, p.sh), 1], ["Goals per shot", p => rate(p.g, p.sh), 1], ["Fouls won", p => p.fs], ["Fouls committed", p => p.fc, 0, 1], ["Yellow cards", p => p.yc, 0, 1], ["Red cards", p => p.rc, 0, 1]];
  const f = (v, d) => d === 1 ? Math.round(v * 100) + "%" : d === 2 ? v.toFixed(2) : v;
  const hd = p => `<div class="cph">${pPhoto(p, true)}<b>${esc(p.n)} ${rBadge(pRating(p), p.id)}</b><small>${esc(tname(p.tid))} · ${esc(p.pos)}${p.age ? " · " + p.age : ""}</small></div>`;
  let h = `<div class="panel cmpp"><div class="ph2">Head to head <button type="button" class="tlink" data-cmpclr="1" style="margin-left:auto;color:var(--mute);font-size:13px;font-family:Inter">clear</button></div><div class="cpt">${hd(A)}<span class="vs">vs</span>${hd(B)}</div>`;
  for (const [lab, fn, d, low] of rows) { const a = fn(A) || 0, b = fn(B) || 0, mx = Math.max(a, b) || 1, wa = a === b ? 0 : (low ? a < b : a > b) ? 1 : 2;
    h += `<div class="cr"><span class="${wa === 1 ? "w" : ""}">${f(a, d)}</span><div class="cb l"><i style="width:${a / mx * 100}%" class="${wa === 1 ? "w" : ""}"></i></div><small>${lab}</small><div class="cb"><i style="width:${b / mx * 100}%" class="${wa === 2 ? "w" : ""}"></i></div><span class="${wa === 2 ? "w" : ""}">${f(b, d)}</span></div>` }
  return h + `<p class="note">League matches this season. Highlighted is the better number (fewer is better for fouls, cards and goals conceded).</p></div>`;
}
function vPlayers() {
  const P = DB.players[league];
  if (!P || !P.length) {
    const L = DB.leaders[league] || { goals: [], assists: [] }, list = ui.p === "a" ? L.assists : L.goals;
    let h = seg("p", ui.p === "a" ? "a" : "g", [["g", "Top scorers"], ["a", "Assists"]]);
    if (!list.length) return h + `<p class="empty">No player stats for this competition yet.</p>`;
    const mx = list[0].v || 1;
    return h + `<div class="bars">` + list.slice(0, 40).map((p, i) => `<div class="br"><span class="n">${i + 1}</span><div class="who">${esc(p.n)}<small>${esc(p.tn)} · ${p.app} apps${p.app ? ` · ${(p.v / p.app).toFixed(2)} per game` : ""}</small></div><span class="v">${p.v}</span><div class="bar"><i style="width:${p.v / mx * 100}%"></i></div></div>`).join("") + `</div><p class="note">ESPN only publishes goal and assist leaders for UEFA competitions.</p>`;
  }
  const h0 = compareBlock();
  const def = PS.find(s => s[0] === ui.p) || PS[0], teams = [...new Set(P.map(p => p.tid))].sort((a, b) => tname(a).localeCompare(tname(b)));
  let h = h0 + `<div class="ctl"><select id="ps" aria-label="Statistic">${PS.map(s => `<option value="${s[0]}"${s[0] === def[0] ? " selected" : ""}>${s[1]}</option>`).join("")}</select><select id="ppos" aria-label="Position"><option value="">All positions</option>${[["F", "Forwards"], ["M", "Midfielders"], ["D", "Defenders"], ["G", "Goalkeepers"]].map(([k, n]) => `<option value="${k}"${ui.pos === k ? " selected" : ""}>${n}</option>`).join("")}</select><select id="pteam" aria-label="Team"><option value="">All teams</option>${teams.map(t => `<option value="${esc(t)}"${ui.team === t ? " selected" : ""}>${esc(tname(t))}</option>`).join("")}</select></div>`;
  const rows = P.filter(p => (!ui.pos || p.pos === ui.pos) && (!ui.team || p.tid === ui.team)).map(p => ({ p, v: def[2](p) })).filter(x => x.v != null && x.v > 0).sort((a, b) => b.v - a.v).slice(0, 60);
  if (!rows.length) return h + `<p class="empty">No players match these filters.</p>`;
  const fmt = v => def[3] === 3 ? rBadge(v) : def[3] === 1 ? Math.round(v * 100) + "%" : def[3] === 2 ? v.toFixed(2) : v;
  h += `<div class="scroll"><table class="pt"><thead><tr><th>#</th><th style="text-align:left">Player</th><th>Apps</th><th>G</th><th>A</th><th class="hs">Shots</th>${def[0] === "r" ? "" : `<th>${esc(def[1])}</th>`}</tr></thead><tbody>`;
  h += rows.map((x, i) => `<tr><td>${i + 1}</td><td class="tn" style="max-width:none"><div class="prow">${pPhoto(x.p)}<div><div><button type="button" class="cmpb" data-cmp="${esc(x.p.id)}" aria-pressed="${cmp.includes(x.p.id)}" aria-label="Compare ${esc(x.p.n)}" title="Compare">⇄</button> <button type="button" class="tlink pn" data-player="${esc(x.p.id)}">${esc(x.p.n)}</button> ${rBadge(x.p.app >= 3 ? pRating(x.p, league) : null, x.p.id)} ${x.p.inj ? `<span class="inj">${esc(x.p.inj)}</span>` : ""}</div><small style="color:var(--mute)">${esc(tname(x.p.tid))} · ${esc(x.p.pos)}${x.p.age ? " · " + x.p.age : ""}</small></div></div></td><td>${x.p.app}${x.p.sub ? `<small style="color:var(--mute)"> (${x.p.sub})</small>` : ""}</td><td>${x.p.g}</td><td>${x.p.a}</td><td class="hs">${x.p.sh}</td>${def[0] === "r" ? "" : `<td class="pts">${fmt(x.v)}</td>`}</tr>`).join("");
  return h + `</tbody></table></div><p class="note">League matches only. Apps in brackets are appearances off the bench. Rate stats need at least 10 shots, 5 appearances or 20 shots faced. <b>Kickwise rating</b> (3 to 10): worked out from this season's league stats per start (goals, assists, shots on target, fouls won, cards, own goals, and for defenders and keepers how few goals their team lets in, plus saves for keepers), then compared with players in the same position in the same league, where 6.6 is average. Few appearances pull a rating toward average. It is not an official match rating.</p>`;
}
function vNews() {
  const N = DB.news[league] || [];
  if (!N.length) return `<p class="empty">No news right now.</p>`;
  return `<div class="news">` + N.map(n => `<a class="nw" href="${esc(/^https:/.test(n.u) ? n.u : "#")}" target="_blank" rel="noopener"><h3>${esc(n.h)}</h3><p>${esc(n.d)}</p><small>ESPN · ${esc(ago(n.t))}</small></a>`).join("") + `</div>`;
}
function vModel() { return `<button type="button" class="star howb" data-how>How Kickwise works, in plain words →</button>` + trackBlock() + vModel0() }
function vModel0() {
  const B = DB.bt, m = B.model, b = B.base;
  let h = `<h2 class="sec" style="margin-top:0">The model picked the right result in ${Math.round(m.acc * 100)}% of ${m.n.toLocaleString("en-GB")} past matches</h2>`;
  h += `<div class="kpi"><div><b>${(B.total || 0).toLocaleString("en-GB")}</b><span>Played matches the model learns from, since the 2019-20 season</span></div><div><b>${Math.round(m.acc * 100)}%</b><span>Most likely result was correct (guessing "home win" every time: ${Math.round(b.acc * 100)}%)</span></div><div><b>${m.logloss.toFixed(3)}</b><span>Log loss, lower is better (base rates only: ${b.logloss.toFixed(3)})</span></div><div><b>${m.brier.toFixed(3)}</b><span>Brier score, lower is better (base rates: ${b.brier.toFixed(3)})</span></div><div><b>${B.mae.toFixed(2)}</b><span>Average miss on a team's goals, from expected goals</span></div></div>`;
  h += `<p class="note">Every prediction in this test was made only with results from before the match: the model was refitted each week from ${esc(new Date(B.from).toLocaleDateString("en-GB", { month: "long", year: "numeric" }))} on and scored on the next week's matches, the way it is used for real. This season alone: ${Math.round(B.season.acc * 100)}% correct across ${B.season.n.toLocaleString("en-GB")} matches.</p>`;
  h += `<h2 class="sec">When it says 60%, it happens about 60% of the time</h2><div class="cal" aria-label="Calibration chart">` + B.calib.map(c => c.n < 30 ? `<div></div>` : `<div title="${c.n} predictions: said ${pct(c.pred)}, happened ${pct(c.obs)}"><i class="d" style="height:${c.pred * 100}%"></i><i class="h" style="height:${c.n ? c.obs * 100 : 0}%"></i></div>`).join("") + `</div><div class="calx">${B.calib.map(c => `<span>${c.bin * 10}–${c.bin * 10 + 10}%</span>`).join("")}</div><div class="legend"><span><i class="d"></i>Predicted chance</span><span><i class="h"></i>How often it happened</span></div>`;
  h += learnBlock();
  if (B.bySeason) h += `<h2 class="sec">Accuracy by season</h2><div class="scroll"><table><thead><tr><th style="text-align:left">Season</th><th>Matches</th><th>Correct</th><th>Log loss</th></tr></thead><tbody>` + Object.entries(B.bySeason).map(([k, v]) => `<tr><td class="tn">${esc(k)}</td><td>${v.n.toLocaleString("en-GB")}</td><td>${Math.round(v.acc * 100)}%</td><td>${v.logloss.toFixed(3)}</td></tr>`).join("") + `</tbody></table></div>`;
  h += `<h2 class="sec">Accuracy by competition</h2><div class="scroll"><table><thead><tr><th style="text-align:left">Competition</th><th>Matches</th><th>Correct</th><th>Log loss</th></tr></thead><tbody>` + TF.COMPS.filter(([k]) => B.per[k]).map(([k, n]) => `<tr><td class="tn">${esc(n)}</td><td>${B.per[k].n}</td><td>${Math.round(B.per[k].acc * 100)}%</td><td>${B.per[k].logloss.toFixed(3)}</td></tr>`).join("") + `</tbody></table></div>`;
  const K = DB.mk;
  if (K && !PLAY) { const best = K.wGrid.reduce((a, b) => b[1] < a[1] ? b : a);
    h += `<h2 class="sec">Against the bookmakers</h2><div class="scroll"><table><thead><tr><th style="text-align:left">On ${K.n.toLocaleString("en-GB")} matches with clean pre-match odds</th><th>Correct</th><th>Log loss</th></tr></thead><tbody><tr><td style="text-align:left">Kickwise model</td><td>${(K.model[1] * 100).toFixed(1)}%</td><td>${K.model[0].toFixed(3)}</td></tr><tr><td style="text-align:left">Bookmakers (average of up to 9, margin removed)</td><td>${(K.market[1] * 100).toFixed(1)}%</td><td>${K.market[0].toFixed(3)}</td></tr><tr><td style="text-align:left">Blend shown in the app (${Math.round(M.w * 100)}% bookmakers)</td><td>${((K.wGrid.find(x => x[0] === 0.9) || best)[2] * 100).toFixed(1)}%</td><td>${(K.wGrid.find(x => x[0] === 0.9) || best)[1].toFixed(3)}</td></tr></tbody></table></div><p class="note">The bookmakers are still more accurate than the model on its own. Their prices include team news, injuries and huge amounts of money, which free data can't match. So when odds exist, the app leans almost fully on them, and uses the model to confirm picks and to cover matches with no odds yet. ESPN's stored odds for September 2023 to November 2025 were updated during or after games, so those seasons are left out of this test.</p>`; }
  // power ranking across Europe
  const dom = {}; for (const l of TF.DOM) for (const r of DB.tables[l] || []) dom[r.id] = l;
  const ref = TF.BIG5.reduce((s, l) => s + (M.mc[l] || 0), 0) / 5;
  const pr = Object.keys(dom).filter(id => id in M.att).map(id => ({ id, l: dom[id], gf: Math.exp(ref + M.att[id]), ga: Math.exp(ref + M.def[id]) })).map(r => ({ ...r, net: r.gf - r.ga })).sort((a, b) => b.net - a.net).slice(0, 30);
  const mx = pr[0] ? pr[0].net : 1;
  h += `<h2 class="sec">Europe's strongest teams right now</h2><div class="bars">` + pr.map((r, i) => `<div class="br"><span class="n">${i + 1}</span><div class="who">${tlink(r.id)}<small>${esc(NAME[r.l])} · scores ${r.gf.toFixed(2)}, concedes ${r.ga.toFixed(2)} per game</small></div><span class="v">${r.net > 0 ? "+" : ""}${r.net.toFixed(2)}</span><div class="bar"><i style="width:${Math.max(2, r.net / mx * 100)}%"></i></div></div>`).join("") + `</div><p class="note">Expected goal difference per game against an average team from the big five leagues on a neutral pitch. European matches link the leagues, so teams from different countries are on one scale.</p>`;
  const P = B.params;
  h += `<h2 class="sec">How it works</h2><div class="note" style="max-width:75ch"><p>Each team gets an attack and a defence rating, plus each competition gets a scoring level and a home advantage. They are fitted to every result since the 2019-20 season in all eleven competitions, their domestic cups and 17 more European leagues (${(M.rows || B.total).toLocaleString("en-GB")} matches in the current fit), with older matches counting less: a match from a year ago counts ${Math.round(Math.exp(-P.xi * 365) * 100)}% as much as one from today. Ratings are pulled gently toward average so a few lucky results don't swing them.</p><p>Ratings learn from shots as well as goals: each team's output in a match counts 60% actual goals and 40% expected goals from shots on target, because shots are a steadier sign of quality than goals. This improved the tested accuracy. Rest days between matches were tested too and did not help, so they are left out.</p><p>A second, independent model runs alongside: an Elo rating for every team, updated after each match by the result and the margin. The app combines the two (70% goals model, 30% Elo), because two different methods make different mistakes and averaging them tested better than either alone.</p><p>Domestic cup games (FA Cup, Copa del Rey and the rest) also feed the ratings, which helps rate teams against lower-division sides and newly promoted clubs. Results from 17 more leagues (third and fourth divisions in England, second divisions in Spain, Germany, Italy, France and the Netherlands, plus the Belgian, Turkish, Scottish, Austrian, Swiss, Danish, Greek, Swedish and Norwegian leagues) feed the ratings too, so promoted teams arrive with a rating already earned. They aren't shown as competitions in the app; adding them raised winner-pick accuracy by about one point in testing. Late in a season, a team that can no longer move into or out of any table zone has its expected goals lowered slightly, since dead-rubber games are played with less at stake. Each league's draw rate is calibrated separately, because some leagues draw more often than the model alone expects. Rest days between matches were tested again with cup games included and still didn't help, so they stay out.</p><p>Once lineups are out (about an hour before kickoff), the goals model also checks who actually starts: it compares the XI with each team's 11 most regular starters over their last 10 games and lowers a side's expected goals for each regular who is missing. This was learned from more than 17,000 lineups since July 2022.</p><p>For a match, the ratings give each side's expected goals. A Dixon-Coles adjusted Poisson model turns those into the chance of every scoreline, and those add up to win, draw and loss chances, goal lines and clean sheets. During a match, it recalculates from the current score and the time left.</p><p>When ESPN shows bookmaker odds for a match, the app removes the bookmaker's margin and blends them in at ${Math.round(P.w * 100)}%, the weight that tested best against ${K ? K.n.toLocaleString("en-GB") : "thousands of"} matches with real odds, because betting markets also price in team news the model can't see, such as injuries and lineups. The accuracy figures at the top are for the model alone.</p><p>Settings were chosen by testing a grid of options on the same walk-forward test: time decay ${P.xi}/day, shrinkage ${P.reg}, low-score adjustment ${P.rho}, ${Math.round(P.shrink * 100)}% pull toward a three-way split.</p></div>`;
  return h;
}
const minOdds = p => !PLAY && p > 0 ? `<b class="mo">Worth it only at odds of ${(1 / p).toFixed(2)} or more</b><br>` : "";
const addBtn = (m, k) => PLAY ? "" : `<button type="button" class="pkadd" data-add="${esc(m.id)}|${k}" aria-pressed="${slip.some(l => l.mid === m.id && l.k === k)}" aria-label="Add to bet builder">+ Slip</button>`;
const pickCache = new Map();
function pickOf(m) { const ck = m.id + (m.lx ? m.lx.join() : "") + (M && M.n || ""); if (pickCache.has(ck) && pickCache.get(ck).M === M) return pickCache.get(ck).r; const p = TF.predict(M, m, { blend: false }).dc, k = p.indexOf(Math.max(...p)), r = { k, p: p[k] }; pickCache.set(ck, { M, r }); return r }
const pickLabel = (m, k) => k === 1 ? "Draw" : esc(tname(k === 0 ? m.h : m.a)) + " to win";
function chanceRight(key, p) {
  const B = DB.easy && DB.easy[key] && DB.easy[key].bins; if (!B) return null;
  let b = Math.min(19, Math.floor(p * 20)), n = 0, hit = 0;
  for (let w = 0; w < 4 && n < 40; w++) for (const k of w ? [b - w, b + w] : [b]) if (B[k]) { n += B[k][0]; hit += B[k][1]; }
  return n >= 20 ? { p: hit / n, n } : null;
}
function vPicksEasy(type) {
  const E = DB.easy, ths = type === "dch" ? [0.75, 0.8, 0.85] : [0.75, 0.8, 0.85];
  if (!ths.map(String).includes(ui.pt)) ui.pt = "0.8";
  const th = +ui.pt, now = Date.now(), wk = now + 8 * 864e5;
  const list = [];
  for (const m of DB.matches) {
    if (m.s !== "pre" || !MAIN.has(m.c) || !canPredict(m) || +new Date(m.t) < now - 3 * 36e5 || +new Date(m.t) > wk) continue;
    const r = TF.predict(M, m, { blend: false });
    if (type === "dch") {
      const d2 = [r.dc[0] + r.dc[1], r.dc[2] + r.dc[1]], k = d2[0] >= d2[1] ? 0 : 1;
      if (m.o) { const m2 = [m.o[0] + m.o[1], m.o[2] + m.o[1]], k2 = m2[0] >= m2[1] ? 0 : 1; if (k2 === k && m2[k] >= th && d2[k] >= th) list.push({ m, lab: `${esc(tname(k ? m.a : m.h))} win or draw`, p: Math.min(m2[k], d2[k]), key: "safeDc", safe: 1, mk: k ? "X2" : "1X" }); }
      else if (d2[k] >= th) list.push({ m, lab: `${esc(tname(k ? m.a : m.h))} win or draw`, p: d2[k], key: "dch", safe: 0, mk: k ? "X2" : "1X" });
    } else {
      if (r.o15 >= th) list.push({ m, lab: "Over 1.5 goals", p: r.o15, key: "o15", safe: 0, mk: "O15" });
      if (1 - r.o35 >= th) list.push({ m, lab: "Under 3.5 goals", p: 1 - r.o35, key: "u35", safe: 0, mk: "U35" });
    }
  }
  list.sort((a, b) => b.safe - a.safe || a.m.t.localeCompare(b.m.t));
  const T = type === "dch" ? (E.safeDc.tiers.find(t => t[0] === th)) : null, T2 = type === "dch" ? E.dch.tiers.find(t => t[0] === th) : null;
  const G1 = E.o15.tiers.find(t => t[0] === th), G2 = E.u35.tiers.find(t => t[0] === th);
  let h = type === "dch"
    ? `<h2 class="sec" style="margin-top:0">Win-or-draw picks were right ${Math.round(T2[2] / T2[1] * 100)}% of the time in testing</h2>`
    : `<h2 class="sec" style="margin-top:0">Goal-line picks: over 1.5 right ${Math.round(G1[2] / G1[1] * 100)}%, under 3.5 right ${G2[1] ? Math.round(G2[2] / G2[1] * 100) : 0}% in testing</h2>`;
  h += `<div class="segl">Only picks rated at least</div>` + seg("pt", ui.pt, ths.map(t => [String(t), `${Math.round(t * 100)}%+`]));
  h += type === "dch"
    ? `<div class="kpi"><div><b>${Math.round(T2[2] / T2[1] * 100)}%</b><span>Model picks right (${T2[1].toLocaleString("en-GB")} tested)</span></div><div><b>${T[1] ? Math.round(T[2] / T[1] * 100) : 0}%</b><span>Safe picks right, model and bookmakers agree (${T[1].toLocaleString("en-GB")} tested)</span></div><div><b>${Math.round(T2[1] / E.n * 100)}%</b><span>Share of matches that qualify</span></div></div><p class="note">A win-or-draw pick backs the stronger side not to lose. It pays less than a straight win, but it is right far more often. Safe picks need the bookmakers to agree.</p>`
    : `<div class="kpi"><div><b>${Math.round(G1[2] / G1[1] * 100)}%</b><span>Over 1.5 goals picks right (${G1[1].toLocaleString("en-GB")} tested)</span></div><div><b>${G2[1] ? Math.round(G2[2] / G2[1] * 100) : "–"}%</b><span>Under 3.5 goals picks right (${G2[1].toLocaleString("en-GB")} tested)</span></div></div><p class="note">Goal-line picks come from the model's expected goals for both teams. Over 1.5 means at least two goals in the match; under 3.5 means three goals or fewer.</p>`;
  h += `<h2 class="sec">Next 8 days · ${list.length} pick${list.length === 1 ? "" : "s"}</h2>`;
  h += list.length ? list.map(x => { const c = chanceRight(x.key, x.p); return `<div class="pkw"><button type="button" class="pk" data-m="${esc(x.m.id)}"><span class="lab">${x.lab} <small style="color:${x.safe ? "var(--home)" : "var(--mute)"};font-weight:600">${x.safe ? "· Safe pick" : x.key === "dch" ? "· Model pick, no odds yet" : ""}</small></span><span class="pp"${xa("pk", x.m.id, x.key, x.k ?? "", x.p)}>${c ? pct(c.p) : pct(x.p)}</span><small>${x.m.lchg ? `<b class="luc">Lineups in · ${esc(x.m.lchg.msg)}</b><br>` : ""}${minOdds(c ? c.p : x.p)}${c ? `Chance it's right: ${pct(c.p)}, from ${c.n.toLocaleString("en-GB")} similar past picks · ` : ""}${esc(tname(x.m.h))} vs ${esc(tname(x.m.a))} · ${esc(NAME[x.m.c])} · ${esc(dayLabel(new Date(x.m.t)))} ${tfmt.format(new Date(x.m.t))}</small></button>${addBtn(x.m, x.mk)}</div>` }).join("") : `<p class="empty">No match in the next 8 days clears the bar yet.</p>`;
  return h + `<p class="note">The big number on each pick is its chance of being right: how often past picks with the same confidence actually came true, not just what the model says. Picks are a guide for fun, not betting advice.</p>`;
}
function vPicks() {
  const P = DB.bt && DB.bt.picks, K = DB.mk; if (!P) return `<p class="empty">Picks need the latest data.</p>`;
  const typeSeg = DB.easy ? `<div class="ctl"><select id="ptype" aria-label="Pick type"><option value="win"${ui.ptype === "win" ? " selected" : ""}>Winner picks</option><option value="dch"${ui.ptype === "dch" ? " selected" : ""}>Win or draw picks (safer)</option><option value="goals"${ui.ptype === "goals" ? " selected" : ""}>Goal-line picks</option>${DB.easy && DB.easy.co ? `<option value="half"${ui.ptype === "half" ? " selected" : ""}>First-half picks</option><option value="corners"${ui.ptype === "corners" ? " selected" : ""}>Corner picks</option><option value="cards"${ui.ptype === "cards" ? " selected" : ""}>Card picks</option>` : ""}<option value="you"${ui.ptype === "you" ? " selected" : ""}>You vs Kickwise</option><option value="roundup"${ui.ptype === "roundup" ? " selected" : ""}>Weekly round-up</option><option value="track"${ui.ptype === "track" ? " selected" : ""}>${PLAY ? "Pick tracker (every pick, right or wrong)" : "Pick tracker (every pick, real prices)"}</option>${PLAY ? "" : `<option value="bets"${ui.ptype === "bets" ? " selected" : ""}>My bets (profit tracker)</option>`}</select></div>` : "";
  if (ui.ptype === "bets" && PLAY) ui.ptype = "win";
  if (ui.ptype === "bets") return typeSeg + vBets();
  if (ui.ptype === "track") return typeSeg + vTrack();
  if (ui.ptype === "roundup") return typeSeg + vRoundup();
  if (ui.ptype === "you") return typeSeg + vYou();
  if (["half", "corners", "cards"].includes(ui.ptype)) { if (DB.easy && DB.easy.co) return typeSeg + vPicksMore(ui.ptype); ui.ptype = "win" }
  if (ui.ptype !== "win" && DB.easy) return typeSeg + vPicksEasy(ui.ptype);
  if (!["0.55", "0.6", "0.65", "0.7"].includes(ui.pt)) ui.pt = "0.55";
  const tiers = P.tiers || [{ th: P.th, n: P.n, hit: P.hit, share: P.share }], T = tiers.find(t => String(t.th) === ui.pt) || tiers[0], th = T.th;
  const S = K && K.safe.find(x => x[0] === th), MT = (P.eloT && P.eloT.find(x => x[0] === th)) || (K && K.modelT.find(x => x[0] === th)), TI = P.tiers.findIndex(t => t.th === th);
  const lgRate = c => { const v = P.byLeague && P.byLeague[c] && P.byLeague[c][TI]; return v && v[0] >= 30 ? v : null };
  const now = Date.now(), wk = now + 8 * 864e5;
  const up = DB.matches.filter(m => m.s === "pre" && MAIN.has(m.c) && canPredict(m) && +new Date(m.t) > now - 3 * 36e5 && +new Date(m.t) < wk).map(m => {
    const pk = pickOf(m);
    if (m.o) { const k = m.o.indexOf(Math.max(...m.o)); if (k === pk.k && m.o[k] >= th && pk.p >= th) return { m, k, p: pred(m).p[k], cp: chanceRight("safeWin", Math.min(m.o[k], pk.p)), safe: 1 }; return null; }
    const e = ELO[m.id]; if (P.eloT && !(e && e[pk.k] >= th)) return null;
    return pk.p >= th ? { m, k: pk.k, p: pk.p, cp: (e && chanceRight("winElo", Math.min(pk.p, e[pk.k]))) || chanceRight("win", pk.p), safe: 0 } : null;
  }).filter(Boolean).sort((a, b) => b.safe - a.safe || a.m.t.localeCompare(b.m.t));
  let h = typeSeg + `<h2 class="sec" style="margin-top:0">${S ? `Safe picks were right ${Math.round(S[2] / S[1] * 100)}% of the time against real bookmaker odds` : `Picks at this bar were right ${Math.round(T.hit / T.n * 100)}% of the time in testing`}</h2>` + `<div class="segl">Only picks rated at least</div>` + seg("pt", String(th), tiers.map(t => [String(t.th), `${Math.round(t.th * 100)}%+`]));
  if (S) h += `<div class="kpi"><div><b>${Math.round(S[2] / S[1] * 100)}%</b><span>Safe picks right: the model and the bookmakers agree, both at ${Math.round(th * 100)}% or more (${S[1].toLocaleString("en-GB")} tested)</span></div><div><b>${Math.round(MT[2] / MT[1] * 100)}%</b><span>Model picks right when the Elo model agrees, for games with no odds yet (${MT[1].toLocaleString("en-GB")} tested)</span></div><div><b>${Math.round(S[1] / K.n * 100)}%</b><span>Share of matches that become a safe pick</span></div></div>`;
  h += `<p class="note">A safe pick needs two independent opinions to agree: Kickwise's model and the bookmakers' prices (margin removed) both give the same result at least ${Math.round(th * 100)}%. When a match has no odds yet, it becomes a model pick only if the separate Elo model also gives the same team at least ${Math.round(th * 100)}%; that double check added about 1 point of accuracy in testing. A higher bar means fewer picks but more of them right. Tested on ${K ? K.n.toLocaleString("en-GB") : ""} matches with clean pre-match odds, each predicted only from earlier results.</p>`;
  h += `<h2 class="sec">Next 8 days · ${up.filter(x => x.safe).length} safe, ${up.filter(x => !x.safe).length} model only</h2><button type="button" class="star sharebtn" data-share="picks">Share top picks as an image</button>`;
  h += up.length ? up.map(x => `<div class="pkw"><button type="button" class="pk" data-m="${esc(x.m.id)}"><span class="lab">${pickLabel(x.m, x.k)} <small style="color:${x.safe ? "var(--home)" : "var(--mute)"};font-weight:600">${x.safe ? "· Safe pick" : "· Model pick, no odds yet"}</small></span><span class="pp"${xa("pk", x.m.id, x.safe ? "safeWin" : "win", x.k, x.p)}>${x.cp ? pct(x.cp.p) : pct(x.p)}</span><small>${x.m.lchg ? `<b class="luc">Lineups in · ${esc(x.m.lchg.msg)}</b><br>` : ""}${minOdds(x.cp ? x.cp.p : x.p)}${x.cp ? `Chance it's right: ${pct(x.cp.p)}, from ${x.cp.n.toLocaleString("en-GB")} similar past picks · ` : ""}${esc(tname(x.m.h))} vs ${esc(tname(x.m.a))} · ${esc(NAME[x.m.c])} · ${esc(dayLabel(new Date(x.m.t)))} ${tfmt.format(new Date(x.m.t))}${lgRate(x.m.c) ? ` · ${esc(NAME[x.m.c])} picks ${Math.round(lgRate(x.m.c)[1] / lgRate(x.m.c)[0] * 100)}% right in tests` : ""}</small></button>${addBtn(x.m, ["H", "D", "A"][x.k])}</div>`).join("") : `<p class="empty">No match in the next 8 days clears the bar yet.</p>`;
  if (P.byLeague) {
    const rows = TF.COMPS.map(([c, n]) => ({ c, n, v: lgRate(c) })).filter(r => r.v).sort((a, b) => b.v[1] / b.v[0] - a.v[1] / a.v[0]);
    h += `<h2 class="sec">Most reliable competitions at this bar</h2><div class="scroll"><table><thead><tr><th style="text-align:left">Competition</th><th>Picks tested</th><th>Right</th></tr></thead><tbody>${rows.map(r => `<tr><td style="text-align:left">${esc(r.n)}</td><td>${r.v[0].toLocaleString("en-GB")}</td><td>${Math.round(r.v[1] / r.v[0] * 100)}%</td></tr>`).join("")}</tbody></table></div><p class="note">LaLiga and the Champions League were above average in both halves of the test. Gaps of a few points between the others can be luck, so use this as a guide, not a rule.</p>`;
  }
  if (K && K.recentSafe) {
    const rec = K.recentSafe.filter(r => Math.min(r[2], r[3]) >= th).slice().reverse(), hits = rec.filter(r => r[4]).length;
    h += `<h2 class="sec">Last ${rec.length} safe picks: ${hits} right, ${rec.length - hits} wrong</h2><div class="rec">${rec.slice().reverse().map(r => `<i class="${r[4] ? "h" : "a"}"></i>`).join("")}</div>`;
    h += rec.slice(0, 20).map(r => { const m = DB.matches.find(x => x.id === r[0]); if (!m) return ""; return `<div class="ev"><span class="mn">${r[4] ? '<b class="hl">✓</b>' : '<b style="color:var(--away)">✗</b>'}</span><span>${pickLabel(m, r[1])} · bookmakers ${pct(r[2])}, model ${pct(r[3])} <small style="color:var(--mute)">· ${esc(tname(m.h))} ${m.hs}–${m.as} ${esc(tname(m.a))} · ${esc(sdfmt.format(new Date(m.t)))}</small></span></div>` }).join("");
  }
  if (P.last10 && P.last10.length) {
    const lab = (m, p) => { const k = p.indexOf(Math.max(...p)); return `${k === 1 ? "Draw" : esc(tname(k === 0 ? m.h : m.a))} ${pct(p[k])}` }, ok = (p, y) => p.indexOf(Math.max(...p)) === y;
    const L = P.last10.map(r => ({ r, m: DB.matches.find(x => x.id === r.id) })).filter(x => x.m && x.r.old);
    const no = L.filter(x => ok(x.r.old, x.r.y)).length, nn = L.filter(x => ok(x.r.nw, x.r.y)).length;
    h += `<h2 class="sec">Last ${L.length} matches: previous model ${no} right, current model ${nn} right</h2><div class="scroll"><table><thead><tr><th style="text-align:left">Match</th><th>Score</th><th>Previous</th><th>Current</th></tr></thead><tbody>${L.map(({ r, m }) => `<tr><td class="tn" style="max-width:none">${esc(tname(m.h))} – ${esc(tname(m.a))}<br><small style="color:var(--mute)">${esc(sdfmt.format(new Date(m.t)))} · ${esc(NAME[m.c])}</small></td><td>${m.hs}–${m.as}</td><td>${ok(r.old, r.y) ? "✓" : "✗"} ${lab(m, r.old)}</td><td>${ok(r.nw, r.y) ? '<b class="hl">✓</b>' : "✗"} ${lab(m, r.nw)}</td></tr>`).join("")}</tbody></table></div><p class="note">Ten matches is too few to judge a model: one surprise result swings it by 10 points.</p>`;
  }
  if (K && !PLAY) h += `<h2 class="sec">Why there are no "value bets"</h2><p class="note">Value bets back a result when the model rates it higher than the bookmaker's price. Tested at the best available price across up to 9 bookmakers, they lost money every way: ${K.value.map(v => `${Math.round(-v[2] * 1000) / 10}% per bet over ${v[1].toLocaleString("en-GB")} bets with a ${Math.round(v[0] * 100)}% edge filter`).join("; ")}. The bookmakers' prices were more accurate than the model, so the app doesn't suggest them.</p>`;
  return h + `<p class="note">The model retrains every day on new results, and these records update with it. Picks are a guide for fun, not betting advice.</p>`;
}
const VIEWS = { picks: vPicks, matches: vMatches, table: vTable, players: vPlayers, news: vNews, model: vModel };
const tab = () => VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : "matches";
function status() {
  const at = live && liveDone[league] ? liveDone[league] : new Date(DB.updated);
  $("status").innerHTML = live && liveDone[league] ? `<span class="dot"></span>Live · ${tfmt.format(at)}` : `<span class="dot off"></span>${navigator.onLine === false ? "Offline · " : ""}Saved ${dkey(at) === dkey(new Date()) ? "" : sdfmt.format(at) + ", "}${tfmt.format(at)}`;
}
let renderHeld = false;
// a background refresh must not rebuild the page while a dropdown in it is open (on a computer that closes the list)
let lastChips = "", lastView = "", lastWhere = "";
function render() {
  const ae = document.activeElement;
  if (ae && ae.tagName === "SELECT" && $("view").contains(ae)) { renderHeld = true; return }
  renderHeld = false;
  for (const a of document.querySelectorAll("nav a")) a.setAttribute("aria-current", a.getAttribute("href") === "#" + tab() ? "page" : "false");
  const chipsH = compOrder().map(([k, n]) => `<button type="button" data-l="${k}" aria-pressed="${k === league}"><i style="background:${CCOL[k]}"></i>${n}${isFC(k) ? `<span class="fcs" aria-label="favourite">★</span>` : ""}</button>`).join("");
  if (chipsH !== lastChips) { lastChips = chipsH; $("chips").innerHTML = chipsH; $("chips").querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "center" }) }
  if (!DB || !M) return;
  const TL = { matches: "Matches", table: "Table", picks: "Picks", players: "Players", news: "News", model: "Model" }, scoped = ["matches", "table", "players", "news"].includes(tab()) && !(tab() === "matches" && (ui.m === "today" || ui.m === "my"));
  const viewH = playw(`<div class="phead"><span class="cm" style="background:${scoped ? CCOL[league] : "var(--acc)"}"></span><div><small>${scoped ? esc(TL[tab()]) : "Kickwise"}</small><h2>${scoped ? esc(NAME[league]) : tab() === "matches" ? (ui.m === "my" ? "My day" : "Today's games") : esc(TL[tab()])}</h2></div></div>` + (scoped ? `<button type="button" class="star cfav" data-cfav="${esc(league)}" aria-pressed="${isFC(league)}">${isFC(league) ? "★ Favourite competition" : "☆ Add " + esc(NAME[league]) + " to favourites"}</button>` : "") + VIEWS[tab()]() + (tab() === "picks" || tab() === "model" ? `<p class="note rg">18+. Kickwise shows predictions from a statistical model. They are estimates, not guarantees, and past results don't promise future ones. Kickwise doesn't take bets or link to bookmakers. If gambling stops being fun, free help is at <a href="https://www.begambleaware.org" target="_blank" rel="noopener">BeGambleAware</a>. <a href="#" data-how>How Kickwise works</a> · <a href="privacy.html" target="_blank" rel="noopener">Privacy policy</a> · <a href="#" data-fbopen>Report a bug or suggest an idea</a> · <a href="#" data-hardreset>App not updating? Clear saved copy</a>${IN_APP ? "" : ` · <a href="download.html" target="_blank" rel="noopener">Get the Android app</a>`}</p>` : ""));
  // only touch the page when something actually changed, so a live refresh doesn't reset hover, focus or images
  if (viewH !== lastView) {
    const where = tab() + "|" + league + "|" + ui.m, v = $("view");
    lastView = viewH; v.innerHTML = viewH;
    if (where !== lastWhere) { lastWhere = where; v.classList.remove("enter"); void v.offsetWidth; v.classList.add("enter") }
  }
  status(); slipBar();
}

/* ---------- match sheet ---------- */
let openId = null;
function statRows(s) {
  return s.stats.map(([lab, a, b, n]) => {
    const x = parseFloat(a) || 0, y = parseFloat(b) || 0, t = x + y || 1, isPct = /Pct/.test(n);
    const f = v => isPct ? (parseFloat(v) <= 1 && n !== "possessionPct" ? Math.round(parseFloat(v) * 100) + "%" : v + "%") : v;
    return `<div class="stl"><b>${esc(f(a))}</b><span>${esc(lab)}</span><b>${esc(f(b))}</b><div class="sbar"><i class="h" style="width:${x / t * 100}%"></i><i class="a" style="width:${y / t * 100}%"></i></div></div>`;
  }).join("");
}
function matrix(p) {
  const g = {}; for (const [x, y, v] of p.grid) g[x + "-" + y] = v;
  const mx = Math.max(...p.grid.map(x => x[2]));
  let h = `<div class="mx"><div class="hd"></div>${[0, 1, 2, 3, 4, "5+"].map(x => `<div class="hd">${x}</div>`).join("")}`;
  for (let i = 0; i < 6; i++) { h += `<div class="hd">${i === 5 ? "5+" : i}</div>`; for (let j = 0; j < 6; j++) { let v = 0; for (const [x, y, q] of p.grid) if ((i < 5 ? x === i : x >= 5) && (j < 5 ? y === j : y >= 5)) v += q; const c = i > j ? "var(--home)" : i < j ? "var(--away)" : "var(--draw)"; h += `<div${i < 5 && j < 5 && v >= 0.005 && openM() ? xa("s", openM().id, i, j) : ""} style="background:color-mix(in srgb, ${c} ${Math.round(v / mx * 80)}%, transparent)">${v >= 0.005 ? Math.round(v * 100) : ""}</div>` } }
  return h + `</div><p class="note">Rows: ${esc(team(openM().h)[0])} goals. Columns: ${esc(team(openM().a)[0])} goals. Numbers are % chances.</p>`;
}
const openM = () => DB.matches.find(x => x.id === openId);
const poisP = (k, l) => { let f = 1; for (let i = 2; i <= k; i++) f *= i; return Math.exp(-l) * l ** k / f };
// what the model said before kickoff: stored by the daily build (walk-forward test), else worked out in a background worker
const preCache = new Map(); let preW = null, preIdx = null;
function preMatch(m) {
  if (preCache.has(m.id)) return preCache.get(m.id);
  if (!preIdx) { preIdx = new Map(); for (const r of (DB.bt && DB.bt.tlog) || []) preIdx.set(r[0], r) }
  const r = preIdx.get(m.id);
  if (r) { const v = { model: [r[5] / 1000, r[6] / 1000, r[7] / 1000], lh: r[10] != null ? r[10] / 100 : null, la: r[11] != null ? r[11] / 100 : null }; preCache.set(m.id, v); return v }
  preCache.set(m.id, null);
  const local = () => { try { const M0 = TF.fit(fitSet(), m.t, { init: M, dr: DB.fit && DB.fit.dr }), p = TF.predict(M0, Object.assign({}, m, { s: "pre" }), { blend: false }); preCache.set(m.id, { model: p.model, lh: p.lh, la: p.la }) } catch (e) { } };
  try {
    if (!preW) { preW = new Worker("fitworker.js"); if (XM.length) preW.postMessage({ xm: XM });
      preW.onmessage = e => { const d = e.data; if (!d.pre) return; if (!d.err) preCache.set(d.pre, { model: d.model, lh: d.lh, la: d.la }); if (openId === d.pre && $("sheet").open && ui.mt === "pred") sheet(d.pre) };
      preW.onerror = ev => { ev.preventDefault?.(); preW = null } }
    preW.postMessage({ pre: m.id, def: TF.DEF, m: DB.matches.filter(x => x.s === "post" && x.t < m.t), t: m.t, init: M, dr: DB.fit && DB.fit.dr, match: Object.assign({}, m, { s: "pre" }) });
  } catch (e) { setTimeout(() => { local(); if (openId === m.id && $("sheet").open) sheet(m.id) }, 50) }
  return null;
}
function predTab(m) {
  if (m.done) {
    const p = preMatch(m);
    if (!p) return `<h3>What the model said before kickoff</h3><p class="empty">Working out the pre-match prediction…</p>`;
    const y = m.hs > m.as ? 0 : m.hs === m.as ? 1 : 2;
    return `<h3>What the model said before kickoff</h3>${probBar(p.model, 1)}<div class="prob"><div><b style="color:var(--home)">${pct(p.model[0])}</b><span>${esc(tname(m.h))}</span></div><div><b>${pct(p.model[1])}</b><span>Draw</span></div><div><b style="color:var(--away)">${pct(p.model[2])}</b><span>${esc(tname(m.a))}</span></div></div><p class="note">${p.lh != null ? `Expected goals before kickoff: ${p.lh.toFixed(2)} – ${p.la.toFixed(2)}. ` : ""}Final score ${m.hs}–${m.as}, which the model gave a ${pct(p.model[y])} chance as a result type${p.lh != null ? ` and about ${pct(poisP(m.hs, p.lh) * poisP(m.as, p.la))} as an exact score` : ""}.</p>`;
  }
  if (!canPredict(m)) return `<p class="empty">No prediction for this match.</p>`;
  const p = pred(m), live = m.s === "in";
  let h = `<h3>${live ? "Live win probability" : "Win probability"}</h3>${probBar(p.p, 1)}<div class="prob"><div${xa("r", m.id, 0)}><b style="color:var(--home)">${pct(p.p[0])}</b><span>${esc(tname(m.h))}</span></div><div${xa("r", m.id, 1)}><b>${pct(p.p[1])}</b><span>Draw</span></div><div${xa("r", m.id, 2)}><b style="color:var(--away)">${pct(p.p[2])}</b><span>${esc(tname(m.a))}</span></div></div><p class="note xhint">Tap any number to see why.</p>`;
  h += youBlock(m);
  h += whyBlock(m);
  h += watchBlock(m) + whatIfBlock(m);
  if (p.blended) h += `<table class="cmp" style="margin-top:10px"><tr><th></th><th>Home</th><th>Draw</th><th>Away</th></tr><tr><td>Goals model</td><td>${pct(p.model[0])}</td><td>${pct(p.model[1])}</td><td>${pct(p.model[2])}</td></tr><tr><td>Bookmaker, margin removed</td><td>${pct(p.market[0])}</td><td>${pct(p.market[1])}</td><td>${pct(p.market[2])}</td></tr><tr><td><b>Kickwise (blend)</b></td><td><b>${pct(p.p[0])}</b></td><td><b>${pct(p.p[1])}</b></td><td><b>${pct(p.p[2])}</b></td></tr></table>`;
  else if (!live) h += `<p class="note">No bookmaker odds for this match yet, so this combines Kickwise's two models only.</p>`;
  if (m.lx) h += `<p class="note">Adjusted for today's lineups: ${esc(tname(m.h))} are missing about ${m.lx[0].toFixed(1)} of their regular starters, ${esc(tname(m.a))} about ${m.lx[1].toFixed(1)}.</p>`;
  h += `<h3>Goals</h3><div class="kv"><div${xa("g", m.id, "xgH")}><b>${p.lh.toFixed(2)}</b><span>${esc(tname(m.h))} expected goals</span></div><div${xa("g", m.id, "xgA")}><b>${p.la.toFixed(2)}</b><span>${esc(tname(m.a))} expected goals</span></div><div${xa("g", m.id, "o15")}><b>${pct(p.o15)}</b><span>Over 1.5 goals</span></div><div${xa("g", m.id, "o25")}><b>${pct(p.o25)}</b><span>Over 2.5 goals</span></div><div${xa("g", m.id, "o35")}><b>${pct(p.o35)}</b><span>Over 3.5 goals</span></div><div${xa("g", m.id, "btts")}><b>${pct(p.btts)}</b><span>Both teams score</span></div><div${xa("g", m.id, "csH")}><b>${pct(p.csH)}</b><span>${esc(tname(m.h))} clean sheet</span></div><div${xa("g", m.id, "csA")}><b>${pct(p.csA)}</b><span>${esc(tname(m.a))} clean sheet</span></div></div>`;
  if (m.s === "pre") h += moreBlock(m);
  h += builderBlock(m);
  h += `<h3>Every scoreline</h3>` + matrix(p);
  return h;
}
function formTab(m, s) {
  const tab = DB.tables[m.c] || [], tr = id => tab.find(r => r.id === id), th = tr(m.h), ta = tr(m.a), rh = rating(m.h, m.c), ra = rating(m.a, m.c);
  let h = `<h3>Head to head numbers</h3><table class="cmp ff">${[["Position", r => r ? "#" + r.rank : "–"], ["Points", r => r ? r.pts : "–"], ["Scored per game", r => r && r.gp ? (r.gf / r.gp).toFixed(2) : "–"], ["Conceded per game", r => r && r.gp ? (r.ga / r.gp).toFixed(2) : "–"]].map(([k, f]) => `<tr><td>${esc(f(th))}</td><th>${k}</th><td>${esc(f(ta))}</td></tr>`).join("")}<tr><td>${rh.gf.toFixed(2)}</td><th>Attack rating</th><td>${ra.gf.toFixed(2)}</td></tr><tr><td>${rh.ga.toFixed(2)}</td><th>Defence rating</th><td>${ra.ga.toFixed(2)}</td></tr><tr><td>${fhtml(form(m.h))}</td><th>Last 5</th><td>${fhtml(form(m.a))}</td></tr></table>`;
  const past = DB.matches.filter(x => x.done && x.id !== m.id && ((x.h === m.h && x.a === m.a) || (x.h === m.a && x.a === m.h))).reverse();
  h += `<h3>Previous meetings</h3>` + (past.length ? past.slice(0, 8).map(x => `<div class="ev"><span class="mn">${esc(sdfmt.format(new Date(x.t)))}</span><span>${esc(tname(x.h))} <b>${x.hs}–${x.as}</b> ${esc(tname(x.a))} <small style="color:var(--mute)">· ${esc(NAME[x.c])}</small></span></div>`).join("") : `<p class="note">No meetings in these competitions since the 2019-20 season.</p>`);
  const news = [m.h, m.a].map(id => ({ id, inj: Object.values(DB.players).flat().filter(p => p.tid === id && p.inj) }));
  if (news.some(x => x.inj.length)) h += `<h3>Team news</h3>` + news.map(x => `<p class="note"><b>${esc(tname(x.id))}:</b> ${x.inj.length ? x.inj.map(p => `${esc(p.n)} (${esc(p.pos)}, ${p.g} goal${p.g === 1 ? "" : "s"}, ${p.a} assists) · ${esc(p.inj)}`).join("; ") : "no reported injuries"}</p>`).join("") + `<p class="note">Injury news isn't in the model's numbers because there is no injury history to test it on. The bookmaker blend picks it up when odds are available.</p>`;
  if (s && s.lf && s.lf.length) h += `<h3>Last five games, all competitions</h3>` + s.lf.map(t => `<p class="note" style="margin-bottom:4px"><b>${esc(tname(t.tid))}</b></p>` + t.g.map(g => `<div class="ev"><span class="mn">${esc(g.r || "")}</span><span>${esc(g.ha || "")} ${esc(g.opp || "")} <b>${esc(g.sc || "")}</b> <small style="color:var(--mute)">${g.t ? esc(sdfmt.format(new Date(g.t))) : ""}</small></span></div>`).join("")).join("");
  return h;
}
function sheetBody(m, s) {
  const t = ui.mt;
  if (t === "prev") return previewTab(m, s);
  if (t === "pred") return (!m.done && canPredict(m) ? `<button type="button" class="star sharebtn" data-share="${esc(m.id)}">Share this prediction</button>` : "") + (s && m.s !== "pre" ? winChart(m, s) : "") + predTab(m);
  if (t === "form") return formTab(m, s);
  if (s === undefined) return `<p class="empty">Loading…</p>`;
  if (!s) return `<p class="empty">Match details for this game aren't in the saved data. They load when the app runs online.</p>`;
  if (t === "stats") return s.stats.length ? `<h3>Match stats</h3>` + statRows(s) + (s.ref ? `<p class="note">Referee: ${esc(s.ref)}${s.att ? " · Attendance " + s.att.toLocaleString("en-GB") : ""}</p>` : "") : `<p class="empty">Stats appear once the match starts.</p>`;
  if (t === "lineups") return s.lu.length && s.lu.some(x => x.xi.length) ? (s.lu.length === 2 && s.lu.every(x => x.xi.length >= 11) ? pitch(m, s) : "") + `<div class="lu">${s.lu.map(x => `<div><h3>${esc(tname(x.side ? m.a : m.h))}</h3><p class="note">${esc(x.f)}</p><ol>${x.xi.map(p => `<li><span class="nm">${esc(p[0])}</span>${esc(p[1])}<small>${esc(p[2])}${p[3] ? " ↓" : ""}</small></li>`).join("")}</ol><p class="note">Bench</p><ol>${x.subs.map(p => `<li><span class="nm">${esc(p[0])}</span>${esc(p[1])}<small>${p[3] ? "↑" : ""}</small></li>`).join("")}</ol></div>`).join("")}</div>` : `<p class="empty">Lineups are usually out about an hour before kickoff.</p>`;
  if (t === "events") return s.ev.length ? timeline(m, s) + s.ev.map(e => `<div class="ev"><span class="mn">${esc(e[0])}</span><span>${e[2] >= 0 ? badge(e[2] ? m.a : m.h) + " " : ""}<b>${esc(e[1])}</b> · ${esc(e[3])}</span></div>`).join("") : `<p class="empty">No goals, cards or substitutions yet.</p>`;
  return "";
}
async function sheet(id) {
  openId = id; const m = openM(); if (!m) return;
  const dt = new Date(m.t), pre = m.s === "pre";
  const draw = s => {
    if (openId !== id) return;
    $("sheet").innerHTML = `<div class="sh"><button class="x" type="button" data-close aria-label="Close">×</button><div class="meta">${esc(NAME[m.c])}${m.r && !TF.DOM.includes(m.c) ? " · " + esc(m.r) : ""}<br>${esc(dfmt.format(dt))} · ${tfmt.format(dt)}${m.v ? " · " + esc(m.v) : ""}</div><div class="vs"><button type="button" class="side tlink" style="display:grid;justify-items:center" data-team="${esc(m.h)}">${badge(m.h, 1)}${esc(tname(m.h))}</button><div class="big">${pre ? "vs" : esc(m.hs) + " – " + esc(m.as)}</div><button type="button" class="side tlink" style="display:grid;justify-items:center" data-team="${esc(m.a)}">${badge(m.a, 1)}${esc(tname(m.a))}</button></div><div class="meta">${m.s === "in" ? `<span class="lv"></span> ${esc(m.clk || "")} · live, updates every 45 s` : esc(m.det)}</div></div><div class="sb"><div class="tabs2 scroll">${[["prev", m.done ? "Preview" : "Preview"], ["pred", "Prediction"], ["stats", "Stats"], ["lineups", "Lineups"], ["events", "Events"], ["form", "Form"]].map(([k, l]) => `<button type="button" data-mt="${k}" aria-pressed="${ui.mt === k}">${l}</button>`).join("")}</div>${playw(sheetBody(m, s))}</div>`;
  };
  draw(undefined); if (!$("sheet").open) $("sheet").showModal();
  const s = await summary(m); sumCache[m.id] = s;
  if (s && !m.done && s.lu && s.lu.length === 2 && DB.xi) { const a = TF.missFor(DB.xi[m.h], s.lu[0].xi.map(p => p[4]).filter(Boolean)), b = TF.missFor(DB.xi[m.a], s.lu[1].xi.map(p => p[4]).filter(Boolean)); if (a != null && b != null && !m.lx) { const k0 = pickOf(m); m.lx = [+a.toFixed(2), +b.toFixed(2)]; lineupRecheck(m, k0) } }
  draw(s);
}
function teamSheet(id) {
  openId = null;
  const l = Object.keys(DB.tables).find(k => TF.DOM.includes(k) && DB.tables[k].some(r => r.id === id)) || league;
  const tab = DB.tables[l] || [], row = tab.find(r => r.id === id), r = rating(id, l);
  const rk = (k) => { const arr = tab.map(x => ({ id: x.id, ...rating(x.id, l) })).sort((a, b) => k === "gf" ? b.gf - a.gf : a.ga - b.ga); return arr.findIndex(x => x.id === id) + 1 };
  const ms = DB.matches.filter(m => m.h === id || m.a === id), res = ms.filter(m => m.done).slice(-6).reverse(), nx = ms.filter(m => m.s !== "post").slice(0, 6);
  const sim = sims[l] && sims[l].res.find(x => x.id === id);
  const pl = (DB.players[l] || []).filter(p => p.tid === id), top = pl.slice().sort((a, b) => (b.g + b.a) - (a.g + a.a)).slice(0, 8), inj = pl.filter(p => p.inj);
  const line = m => { const home = m.h === id, opp = home ? m.a : m.h; let right = m.done ? `<b>${home ? m.hs : m.as}–${home ? m.as : m.hs}</b>` : ""; if (canPredict(m)) { const p = pred(m).p; right = `${pct(home ? p[0] : p[2])} win`; } return `<button type="button" class="ev tlink" style="display:grid;width:100%" data-m="${esc(m.id)}"><span class="mn">${esc(sdfmt.format(new Date(m.t)))}</span><span>${home ? "vs" : "at"} ${esc(tname(opp))} · ${right} <small style="color:var(--mute)">· ${esc(NAME[m.c])}</small></span></button>` };
  let h = `<div class="sh"><button class="x" type="button" data-close aria-label="Close">×</button><div class="vs" style="grid-template-columns:1fr"><div class="side">${badge(id, 1)}<span style="font-size:20px">${esc(tname(id))}</span></div></div><div class="meta">${esc(NAME[l])}${row ? ` · #${row.rank} · ${row.pts} pts from ${row.gp} games` : ""}</div><button type="button" class="star" data-fav="${esc(id)}" aria-pressed="${isFav(id)}">${isFav(id) ? "★ Favourite" : "☆ Add to favourites"}</button>${isFav(id) ? `<button type="button" class="star alb" data-alerts aria-pressed="${alertsOn}" style="margin-left:6px">${alertsOn ? "🔔 Alerts on" : "🔕 Goal alerts"}</button>` : ""}</div><div class="sb">`;
  h += `<h3>Ratings</h3><div class="kv"><div><b>${r.gf.toFixed(2)}</b><span>Expected scored per game (#${rk("gf")} in league)</span></div><div><b>${r.ga.toFixed(2)}</b><span>Expected conceded per game (#${rk("ga")})</span></div>${sim ? `<div><b>${sim.pts.toFixed(1)}</b><span>Projected final points</span></div><div><b>${pct(sim.pos[0])}</b><span>Chance to win the league</span></div>` : ""}</div>`;
  h += `<h3>Form</h3>${fhtml(form(id, 10))}`;
  h += teamAnalytics(id) + trendChart(id);
  { const t = timing(id); if (t.n >= 3) h += `<h3>When goals come <small style="color:var(--mute);font-weight:500">${t.n} games</small></h3>` + bandsChart(t) + kindsTable(t) + `<p class="note">Cards: ${(t.yc / t.n).toFixed(1)} yellow and ${(t.rc / t.n).toFixed(2)} red per game.</p>` }
  if (nx.length) h += `<h3>Next matches</h3>` + nx.map(line).join("");
  if (res.length) h += `<h3>Recent results</h3>` + res.map(line).join("");
  if (top.length) h += `<h3>Top players this league season</h3><table class="cmp"><tr><th style="text-align:left">Player</th><th>Apps</th><th>G</th><th>A</th><th>Shots</th></tr>${top.map(p => `<tr><td><div class="prow">${pPhoto(p)}<span>${esc(p.n)} ${rBadge(p.app >= 3 ? pRating(p, l) : null, p.id)} <small style="color:var(--mute)">${esc(p.pos)}</small></span></div></td><td>${p.app}</td><td>${p.g}</td><td>${p.a}</td><td>${p.sh}</td></tr>`).join("")}</table>`;
  if (inj.length) h += `<h3>Injury list</h3><p class="note">${inj.map(p => esc(p.n) + " (" + esc(p.inj) + ")").join(", ")}</p>`;
  $("sheet").innerHTML = playw(h + `</div>`); if (!$("sheet").open) $("sheet").showModal(); $("sheet").scrollTop = 0;
}

function searchSheet() {
  openId = null;
  $("sheet").innerHTML = `<div class="sb" style="padding-top:16px"><div style="display:flex;gap:8px;align-items:center"><input id="q" type="search" placeholder="Team or player" aria-label="Search teams and players" autocomplete="off" style="font-size:16px;padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--card2);color:var(--ink);flex:1"><button class="x" type="button" data-close aria-label="Close" style="background:none;border:0;color:var(--ink);font-size:22px;width:44px;height:44px">×</button></div><div id="qr"><p class="note">Search any team in the eight competitions, or any league player.</p></div></div>`;
  if (!$("sheet").open) $("sheet").showModal(); $("q").focus();
}
function searchRun(q) {
  q = q.trim().toLowerCase(); if (q.length < 2) { $("qr").innerHTML = ""; return }
  const inComp = {}; for (const [l] of TF.COMPS) for (const r of DB.tables[l] || []) if (!inComp[r.id] || TF.DOM.includes(l)) inComp[r.id] = l;
  const ts = Object.keys(inComp).filter(id => tname(id).toLowerCase().includes(q)).slice(0, 10);
  const ps = Object.values(DB.players).flat().filter(p => p.n.toLowerCase().includes(q)).sort((a, b) => b.app - a.app).slice(0, 15);
  $("qr").innerHTML = (ts.length ? `<h3>Teams</h3>` + ts.map(id => `<button type="button" class="sr" data-team="${esc(id)}">${badge(id)}<span>${esc(tname(id))}</span><small>${esc(NAME[inComp[id]])}</small></button>`).join("") : "") +
    (ps.length ? `<h3>Players</h3>` + ps.map(p => `<button type="button" class="sr" data-team="${esc(p.tid)}">${badge(p.tid)}<span>${esc(p.n)}</span><small>${esc(tname(p.tid))} · ${p.g} G, ${p.a} A</small></button>`).join("") : "") || `<p class="note">Nothing found.</p>`;
}
function timeline(m, s) {
  const ev = s.ev.filter(e => e[2] >= 0 && /goal|card|penalty - scored/i.test(e[1]));
  if (!ev.length) return "";
  const mins = ev.map(e => { const p = String(e[0]).match(/(\d+)(?:'\s*\+\s*(\d+))?/); return p ? Math.min(98, +p[1] + (+p[2] || 0) * 0.3) : 0 });
  const mx = Math.max(95, ...mins);
  return `<div class="tl" aria-label="Match timeline"><div class="mid"></div><div class="ht"></div>${ev.map((e, i) => { const k = /red/i.test(e[1]) ? "r" : /yellow/i.test(e[1]) ? "y" : "g"; return `<i class="${k}" title="${esc(e[0] + " " + e[1] + " · " + e[3])}" style="left:${mins[i] / mx * 100}%;top:${e[2] === 0 ? 25 : 75}%">${k === "g" ? "⚽" : ""}</i>` }).join("")}</div><div class="tlx"><span>${esc(tname(m.h))} above</span><span>HT</span><span>${esc(tname(m.a))} below</span></div>`;
}
function winChart(m, s) {
  const mn = e => { const p = String(e[0]).match(/(\d+)(?:'\s*\+\s*(\d+))?/); return p ? +p[1] + (+p[2] || 0) : 0 };
  const goals = (s.ev || []).filter(e => e[2] >= 0 && /goal|penalty - scored/i.test(e[1]) && !/disallow|miss|saved/i.test(e[1])).map(e => ({ t: mn(e), side: e[2], txt: e[3] })).sort((a, b) => a.t - b.t);
  const now = m.s === "in" ? Math.min(120, parseInt(m.clk) || 0) : Math.max(90, ...goals.map(g => g.t));
  if (!now) return "";
  const pts = [], P0 = TF.predict(M, Object.assign({}, m, { s: "pre", hs: null, as: null }), { blend: false, elo: ELO[m.id] }).p;
  pts.push([0, P0]);
  for (let t = 1; t <= now; t++) {
    const hs = goals.filter(g => g.t <= t && g.side === 0).length, as = goals.filter(g => g.t <= t && g.side === 1).length;
    if (m.s === "post" && t === now) { const y = m.hs > m.as ? 0 : m.hs === m.as ? 1 : 2; pts.push([t, [0, 1, 2].map(i => i === y ? 1 : 0)]); break }
    pts.push([t, TF.predict(M, Object.assign({}, m, { s: "in", clk: String(Math.min(t, 94)), hs, as }), { blend: false }).p]);
  }
  const W = 300, H = 120, X = t => t / Math.max(90, now) * W, Y = v => H - v * H;
  const band = (lo, hi, col) => `<polygon fill="${col}" points="${pts.map(([t, p]) => `${X(t).toFixed(1)},${Y(hi(p)).toFixed(1)}`).join(" ")} ${pts.slice().reverse().map(([t, p]) => `${X(t).toFixed(1)},${Y(lo(p)).toFixed(1)}`).join(" ")}"/>`;
  const last = pts[pts.length - 1][1];
  return `<h3>Win chance through the match</h3><svg class="wc" viewBox="0 0 ${W} ${H + 14}" preserveAspectRatio="none" role="img" aria-label="Win chance over time">${band(() => 0, p => p[0], "var(--home)")}${band(p => p[0], p => p[0] + p[1], "var(--drawbar,#555)")}${band(p => p[0] + p[1], () => 1, "var(--away)")}<line x1="${X(45)}" x2="${X(45)}" y1="0" y2="${H}" stroke="#fff4" stroke-dasharray="3 3"/>${goals.filter(g => g.t <= now).map(g => `<line x1="${X(g.t)}" x2="${X(g.t)}" y1="0" y2="${H}" stroke="#fff" stroke-width="1.2"/><text x="${X(g.t)}" y="${H + 11}" font-size="9" text-anchor="middle" fill="var(--ink)">${g.t}'</text>`).join("")}</svg><div class="pl" style="margin-top:4px"><span>${esc(tname(m.h))} <b>${pct(last[0])}</b></span><span>Draw <b>${pct(last[1])}</b></span><span>${esc(tname(m.a))} <b>${pct(last[2])}</b></span></div><p class="note">Recalculated minute by minute from the score and the time left. White lines are goals; the dashed line is half time. Red cards are not counted yet.</p>`;
}
function pitch(m, s) {
  const row = p => { p = p || ""; return p === "G" ? 0 : /^(CD|SW|LB|RB|D|LWB|RWB)/.test(p) ? 1 : p === "DM" || /^DM/.test(p) ? 2 : /^(CM|LM|RM|M)/.test(p) ? 3 : /^AM/.test(p) ? 4 : 5 };
  const col = p => { p = p || ""; return /^L/.test(p) ? 0.12 : /^R/.test(p) ? 0.88 : /-L$/.test(p) ? 0.32 : /-R$/.test(p) ? 0.68 : 0.5 };
  let h = "";
  s.lu.forEach((x, side) => {
    const c = (team(side ? m.a : m.h)[2] || "3b5272").replace("#", ""), used = {};
    for (const p of x.xi) {
      const r = row(p[2]); let cx = col(p[2]); const key = r + ":" + cx; used[key] = (used[key] || 0) + 1; if (used[key] > 1) cx = Math.min(0.92, cx + 0.16 * (used[key] - 1));
      const y = side === 0 ? 95 - r * 7.6 : 5 + r * 7.6;
      const last = String(p[1] || "").split(" ").slice(-1)[0];
      h += `<div class="pl2" style="left:${cx * 100}%;top:${y}%"><b style="background:#${/^[0-9a-f]{6}$/i.test(c) ? c : "3b5272"}">${esc(p[0])}</b><span>${esc(last)}</span></div>`;
    }
  });
  return `<div class="pitch" aria-label="Lineups on the pitch">${h}</div><p class="note" style="text-align:center">${esc(tname(m.a))} (${esc(s.lu[1] && s.lu[1].f)}) at the top, ${esc(tname(m.h))} (${esc(s.lu[0] && s.lu[0].f)}) at the bottom.</p>`;
}
/* ---------- bet builder ---------- */
const MKTS = [
  ["H", m => `${tname(m.h)} win`, (x, y) => x > y], ["D", () => "Draw", (x, y) => x === y], ["A", m => `${tname(m.a)} win`, (x, y) => x < y],
  ["1X", m => `${tname(m.h)} win or draw`, (x, y) => x >= y], ["X2", m => `${tname(m.a)} win or draw`, (x, y) => x <= y], ["12", () => "Either team wins (no draw)", (x, y) => x !== y],
  ["O15", () => "Over 1.5 goals", (x, y) => x + y > 1], ["O25", () => "Over 2.5 goals", (x, y) => x + y > 2], ["O35", () => "Over 3.5 goals", (x, y) => x + y > 3],
  ["U25", () => "Under 2.5 goals", (x, y) => x + y < 3], ["U35", () => "Under 3.5 goals", (x, y) => x + y < 4], ["U45", () => "Under 4.5 goals", (x, y) => x + y < 5],
  ["BY", () => "Both teams score", (x, y) => x > 0 && y > 0], ["BN", () => "Not both teams score", (x, y) => !(x > 0 && y > 0)],
  ["HS", m => `${tname(m.h)} score`, (x) => x > 0], ["AS", m => `${tname(m.a)} score`, (x, y) => y > 0],
  ["HCS", m => `${tname(m.h)} clean sheet`, (x, y) => y === 0], ["ACS", m => `${tname(m.a)} clean sheet`, (x) => x === 0]];
const MK = Object.fromEntries(MKTS.map(k => [k[0], k]));
let slip = []; try { slip = JSON.parse(store.get("tf-slip") || "[]") } catch (e) { slip = [] }
const saveSlip = () => store.set("tf-slip", JSON.stringify(slip));
function gridOf(m) {
  const r = pred(m), cls = (x, y) => x > y ? 0 : x === y ? 1 : 2, sum = [0, 0, 0];
  for (const [x, y, p] of r.grid) sum[cls(x, y)] += p;
  return r.grid.map(([x, y, p]) => [x, y, p * (sum[cls(x, y)] ? r.p[cls(x, y)] / sum[cls(x, y)] : 1)]);
}
const legProb = (m, keys) => { let t = 0, all = 0; for (const [x, y, p] of gridOf(m)) { all += p; if (keys.every(k => MK[k][2](x, y))) t += p; } return all ? t / all : 0 };
function slipCalc() {
  const by = {}; for (const l of slip) (by[l.mid] ??= []).push(l.k);
  let p = 1; const games = [];
  for (const mid in by) { const m = DB.matches.find(x => x.id === mid); if (!m || m.done || !canPredict(m)) continue; const q = legProb(m, by[mid]); p *= q; games.push({ m, keys: by[mid], p: q }); }
  return { p: games.length ? p : 0, games, legs: games.reduce((s, g) => s + g.keys.length, 0) };
}
function builderBlock(m) {
  if (PLAY || m.done || !canPredict(m)) return "";
  const inSlip = k => slip.some(l => l.mid === m.id && l.k === k);
  return `<h3>Bet builder</h3><p class="note">Tap selections to add them to your builder. Selections in the same match are combined using the full score model, so linked outcomes (like a win and over 1.5 goals) are counted correctly.</p><div class="scs">${MKTS.map(([k, lab]) => `<button type="button" class="bb" data-add="${esc(m.id)}|${k}" aria-pressed="${inSlip(k)}">${esc(lab(m))} · <b>${pct(legProb(m, [k]))}</b></button>`).join("")}</div>`;
}
function slipBar() {
  const el = $("slipbar"); if (!el) return;
  const c = slip.length && DB && M ? slipCalc() : null;
  if (PLAY || !c || !c.legs) { el.hidden = true; document.body.style.paddingBottom = ""; return }
  el.hidden = false; document.body.style.paddingBottom = "72px";
  el.innerHTML = `<button type="button" id="openslip"><span>Bet builder · ${c.legs} selection${c.legs === 1 ? "" : "s"}</span><b>${pct(c.p)}</b></button>`; if (PLAY) el.innerHTML = playw(el.innerHTML);
}
function builderSheet() {
  openId = null; const c = slipCalc();
  let h = `<div class="sh"><button class="x" type="button" data-close aria-label="Close">×</button><div class="meta">Bet builder</div><div class="big" style="font-family:'Barlow Condensed';font-size:52px;font-weight:700;color:var(--acc)">${pct(c.p)}</div><div class="meta">chance that all ${c.legs} selections are right${c.p > 0 ? ` · fair odds ${(1 / c.p).toFixed(2)}` : ""}</div></div><div class="sb">`;
  if (!c.games.length) h += `<p class="empty">Your builder is empty. Open a match and tap selections in its Prediction tab.</p>`;
  for (const g of c.games) {
    h += `<h3>${esc(tname(g.m.h))} vs ${esc(tname(g.m.a))}</h3><p class="note" style="margin-top:0">${esc(dayLabel(new Date(g.m.t)))} ${tfmt.format(new Date(g.m.t))} · ${esc(NAME[g.m.c] || "")} · together ${pct(g.p)}</p>`;
    h += g.keys.map(k => `<div class="ev"><span class="mn"><button type="button" class="tlink" data-del="${esc(g.m.id)}|${k}" aria-label="Remove" style="color:var(--away);font-size:20px">×</button></span><span>${esc(MK[k][1](g.m))} · ${pct(legProb(g.m, [k]))}</span></div>`).join("");
  }
  if (c.games.length) {
    const indep = c.games.reduce((s, g) => s * g.keys.reduce((q, k) => q * legProb(g.m, [k]), 1), 1);
    h += `<p class="note">${c.games.some(g => g.keys.length > 1) && Math.abs(indep - c.p) >= 0.005 ? `Treating every selection as unrelated would give ${pct(indep)}; the score model gives ${pct(c.p)} because selections in the same match move together.` : "Matches are treated as independent, so their chances multiply."} Every extra selection lowers the chance that all of them come true. Fair odds are 1 divided by the chance, with no bookmaker margin. A guide for fun, not betting advice.</p><h3>Track this bet</h3><p class="note" style="margin-top:0">Enter the odds you actually got and your stake. The app settles it when the matches end and keeps a running profit or loss in Picks → My bets. Worth it only at odds of <b>${(1 / c.p).toFixed(2)}</b> or more, by the model's chance.</p><div class="trk"><label>Odds<input id="bodds" type="number" inputmode="decimal" step="0.01" min="1.01" placeholder="${(1 / c.p).toFixed(2)}"></label><label>Stake<input id="bstake" type="number" inputmode="decimal" step="0.5" min="0.1" placeholder="10"></label><button type="button" class="star" id="trackbet" style="background:var(--acc);color:var(--accInk);border-color:var(--acc)">Track bet</button></div><p class="note" id="trkmsg"></p><button type="button" class="star" id="clearslip" style="border-color:var(--line);color:var(--ink)">Clear builder</button>`;
  }
  $("sheet").innerHTML = playw(h + `</div>`); if (!$("sheet").open) $("sheet").showModal();
}
/* ---------- yesterday's picks, How Kickwise works, You vs Kickwise, first-open setup, My day ---------- */
const ymd = d => dkey(d);
function pickResult(p) { if (p.res) return p.res === "won" ? 1 : p.res === "lost" ? 0 : null; const m = DB.matches.find(x => x.id === p.id); if (!m || !m.done || m.hs == null) return null; const y = m.hs > m.as ? 0 : m.hs === m.as ? 1 : 2; return y === p.k ? 1 : 0 }
function yesterdayPicks() {
  const y = new Date(Date.now() - 864e5), k = ymd(y), seen = new Set();
  return (DB.plog || []).filter(p => ymd(new Date(p.t)) === k && !seen.has(p.id) && seen.add(p.id)).map(p => ({ p, r: pickResult(p), m: DB.matches.find(x => x.id === p.id) })).filter(x => x.r != null && x.m);
}
function yestBlock() {
  const Y = yesterdayPicks(); if (!Y.length) return "";
  const n = Y.filter(x => x.r).length, lab = x => x.p.k === 1 ? "Draw" : tname(x.p.k === 0 ? x.p.h : x.p.a) + " to win";
  const row = x => `<button type="button" class="tp" data-m="${esc(x.m.id)}"><span class="yk ${x.r ? "ok" : "no"}" aria-label="${x.r ? "Right" : "Wrong"}">${x.r ? "✓" : "✗"}</span><span class="tpl"><b>${esc(lab(x))}</b><small>${esc(tname(x.m.h))} ${x.m.hs}–${x.m.as} ${esc(tname(x.m.a))} · ${esc(NAME[x.m.c] || "")}</small></span><span class="tpp">${pct(x.p.p)}</span></button>`;
  return `<details class="panel yest"${store.get("tf-yopen") === "1" ? " open" : ""}><summary><span class="ph2">Yesterday's picks</span><span class="ydots" aria-hidden="true">${Y.map(x => `<i class="${x.r ? "ok" : "no"}"></i>`).join("")}</span><b class="yscore">${n}/${Y.length}</b></summary>${Y.slice(0, 10).map(row).join("")}${Y.length > 10 ? `<p class="note">And ${Y.length - 10} more in the track record.</p>` : ""}<p class="note">Every pick is saved before kickoff, so misses stay visible too.</p><button type="button" class="star" data-track>Full track record →</button></details>`;
}
function howSheet() {
  const B = DB.bt || {}, acc = B.model ? pct(B.model.acc) : "about 53%", E = DB.easy || {}, T = (k, i) => { const t = E[k] && E[k].tiers && E[k].tiers[i || 0]; return t && t[1] ? pct(t[2] / t[1]) : "–" };
  const P = B.picks, pk = P && P.n ? pct(P.hit / P.n) : "about 72%";
  const h = `<div class="sh"><button class="x" type="button" data-close aria-label="Close">×</button><div class="meta">About</div><h2 style="margin:4px 0 0">How Kickwise works</h2></div><div class="sb how">
<h3>Where the data comes from</h3><p>Scores, fixtures, tables, lineups, match stats and player stats come from ESPN's public sports data. Kickwise covers ${TF.COMPS.length} competitions and learns from ${(B.total || 69000).toLocaleString("en-GB")} played games, including second divisions and domestic cups, going back to 2019.</p>
<h3>How a prediction is made</h3><p>Every team gets an attack and a defence rating, learned from goals (60%) and shots on target (40%), with recent games counting more. Matching one side's attack against the other's defence, plus home advantage and the league's scoring level, gives each team's expected goals. From those, Kickwise works out the chance of every scoreline, and from the scorelines the win, draw and loss chances, goal lines and both teams to score.</p><p>A second model, an Elo rating that learns from results only, is mixed in at 30%. Once lineups are out, missing regular starters lower a team's chances. ${PLAY ? "Where the market's view is available it is taken into account, because it reacts quickly to team news." : "Where bookmaker odds exist, their margin is removed and they are blended in, because prices react quickly to team news."}</p>
<h3>First half, corners and cards</h3><p>First-half chances use the same expected goals scaled to 45 minutes. Corners and cards come from each team's own record, learned match by match. Corners are close to a coin flip; the app says so.</p>
<h3>How it learns</h3><p>Every morning Kickwise downloads the new results and retrains. Every Sunday it tries small changes to its settings on the last year of games and keeps a change only if it predicts better.</p>
<h3>How it's tested</h3><p>Every number in the Model tab comes from "walk-forward" testing: for each past game, the model only sees what was known before kickoff, exactly like a real prediction. Tested this way the favourite wins ${acc} of the time across all games. Confident picks are right ${pk}, first-half goal picks ${T("hto")}, card picks ${T("cd")} and corner picks ${T("co")}. The "chance it's right" on each pick is how often past picks at that level came true, not just what the model says.</p>
<h3>What it can't do</h3><ul><li>No model calls every game. Even a 70% pick is wrong about three times in ten.</li><li>There is no free official injury list, so absences are spotted from lineups and injury substitutions instead.</li><li>ESPN doesn't name referees, so their card habits can't be used.</li><li>Tests show the model does not beat bookmakers' prices over time. Kickwise is for understanding games, not a way to make money.</li></ul>
<h3>Your privacy</h3><p>No account, no ads, no tracking. Favourites, your own predictions and settings stay on your device. <a href="privacy.html" target="_blank" rel="noopener">Privacy policy</a></p>
<p class="note rg">18+. Predictions are estimates, not guarantees. Free help: <a href="https://www.begambleaware.org" target="_blank" rel="noopener">BeGambleAware</a>.</p></div>`;
  $("sheet").innerHTML = playw(h); if (!$("sheet").open) $("sheet").showModal(); $("sheet").scrollTop = 0;
}
// You vs Kickwise: your own calls, kept on this device only
let you = {}; try { you = JSON.parse(store.get("tf-you") || "{}") } catch (e) { you = {} }
function youSet(id, k) {
  const m = DB.matches.find(x => x.id === id); if (!m || m.s !== "pre" || +new Date(m.t) <= Date.now()) return;
  if (you[id] && you[id].k === k) delete you[id]; else { const pk = pickOf(m); you[id] = { k, mk: pk.k, mp: +pk.p.toFixed(3), t: m.t, c: m.c, h: m.h, a: m.a } }
  store.set("tf-you", JSON.stringify(you));
}
function youBlock(m) {
  if (m.s !== "pre" || +new Date(m.t) <= Date.now()) { const y = you[m.id]; if (!y) return ""; const r = youRes(m.id); return `<div class="you"><b>Your call:</b> ${esc(youLab(y, y.k))}${r ? ` · ${r.me ? "✓ right" : "✗ wrong"} · Kickwise ${r.kw ? "✓" : "✗"}` : " · waiting for the result"}</div>` }
  const y = you[m.id], opt = [[0, tname(m.h)], [1, "Draw"], [2, tname(m.a)]];
  return `<div class="you"><div class="youh"><b>Your call</b><small>Beat Kickwise over the season · <a href="#picks" data-you-page>You vs Kickwise →</a></small></div><div class="youb">${opt.map(([k, l]) => `<button type="button" class="star" data-you="${esc(m.id)}:${k}" aria-pressed="${!!(y && y.k === k)}">${esc(l)}</button>`).join("")}</div>${y ? `<p class="note">Kickwise says ${esc(youLab(y, y.mk))}. ${y.k === y.mk ? "You agree." : "You disagree: if you're right, you win this one."}</p>` : ""}</div>`;
}
const youLab = (y, k) => k === 1 ? "Draw" : tname(k === 0 ? y.h : y.a) + " to win";
function youRes(id) { const y = you[id], m = DB.matches.find(x => x.id === id); if (!y || !m || !m.done || m.hs == null) return null; const r = m.hs > m.as ? 0 : m.hs === m.as ? 1 : 2; return { me: y.k === r, kw: y.mk === r, m } }
function youStats() {
  const S = { n: 0, me: 0, kw: 0, diffMe: 0, diffKw: 0, done: [], open: [] };
  for (const id of Object.keys(you)) { const r = youRes(id); if (r) { S.n++; if (r.me) S.me++; if (r.kw) S.kw++; if (you[id].k !== you[id].mk) { if (r.me) S.diffMe++; if (r.kw) S.diffKw++; } S.done.push({ id, r }) } else if (+new Date(you[id].t) > Date.now() - 864e5 * 3) S.open.push(id) }
  S.done.sort((a, b) => b.r.m.t.localeCompare(a.r.m.t)); S.open.sort((a, b) => you[a].t.localeCompare(you[b].t)); return S;
}
function vYou() {
  const S = youStats();
  let h = `<h2 class="sec" style="margin-top:0">You vs Kickwise</h2>`;
  if (!S.n && !S.open.length) {
    const now = Date.now(), nx = DB.matches.filter(m => m.s === "pre" && MAIN.has(m.c) && canPredict(m) && +new Date(m.t) > now && +new Date(m.t) < now + 8 * 864e5).sort((a, b) => (isFav(b.h) || isFav(b.a)) - (isFav(a.h) || isFav(a.a)) || a.t.localeCompare(b.t)).slice(0, 4);
    return h + `<div class="empty2"><div class="ei">🎯</div><b>Can you beat the model?</b><span>Call any upcoming match: home win, draw or away win. Kickwise's pick is saved next to yours and both are scored at full time. Everything stays on this device.</span></div>${nx.length ? `<h2 class="sec">Make your first call</h2>` + nx.map(card).join("") : ""}`;
  }
  h += `<div class="kpi kpi3"><div><b>${S.me}</b><span>You right</span></div><div><b>${S.kw}</b><span>Kickwise right</span></div><div><b>${S.n}</b><span>Games settled</span></div></div>`;
  h += S.n ? `<p class="note">${S.me > S.kw ? "You're ahead of the model. Nice." : S.me === S.kw ? "Level with the model so far." : "Kickwise is ahead for now."} Where you disagreed with it, you were right ${S.diffMe} times and it was right ${S.diffKw} times.</p><button type="button" class="star sharebtn" data-share="you">Share your score</button>` : `<p class="note">Open any upcoming match, go to Prediction, and make your call: home win, draw or away win. Kickwise's own pick is saved next to yours, and both are scored when the game ends. Everything stays on this device.</p>`;
  if (S.open.length) h += `<h2 class="sec">Waiting for results · ${S.open.length}</h2>` + S.open.slice(0, 30).map(id => { const y = you[id]; return `<button type="button" class="tp" data-m="${esc(id)}"><span class="cm" style="background:${CCOL[y.c] || "var(--mute)"}"></span><span class="tpl"><b>You: ${esc(youLab(y, y.k))}</b><small>Kickwise: ${esc(youLab(y, y.mk))} · ${esc(tname(y.h))} vs ${esc(tname(y.a))} · ${esc(dayLabel(new Date(y.t)))}</small></span></button>` }).join("");
  if (S.done.length) h += `<h2 class="sec">Settled</h2>` + S.done.slice(0, 40).map(({ id, r }) => { const y = you[id]; return `<button type="button" class="tp" data-m="${esc(id)}"><span class="yk ${r.me ? "ok" : "no"}">${r.me ? "✓" : "✗"}</span><span class="tpl"><b>You: ${esc(youLab(y, y.k))}</b><small>Kickwise ${r.kw ? "✓" : "✗"} ${esc(youLab(y, y.mk))} · ${esc(tname(y.h))} ${r.m.hs}–${r.m.as} ${esc(tname(y.a))}</small></span></button>` }).join("");
  return h;
}
// first open: pick your leagues and team
function setupSheet(step) {
  const su = setupSheet.s ??= { c: new Set(fcomps), t: new Set(favs) };
  let h = `<div class="sh"><button class="x" type="button" data-close data-su-skip aria-label="Close">×</button><div class="meta">Welcome</div><h2 style="margin:4px 0 0">${step === 2 ? "Pick your teams" : "Welcome to Kickwise"}</h2></div><div class="sb">`;
  if (step !== 2) {
    h += `<p>Choose the competitions you follow. They'll show first everywhere, and your teams get their own matchday screen.</p><div class="suc">${TF.COMPS.map(([c, n]) => `<button type="button" class="chip" data-su-c="${esc(c)}" aria-pressed="${su.c.has(c)}"><span class="cm" style="background:${CCOL[c]}"></span>${esc(n)}</button>`).join("")}</div>`;
    h += `<div class="sua"><button type="button" class="star" data-su-skip>Skip</button><button type="button" class="star pri" data-su-next>Next</button></div>`;
  } else {
    const cs = su.c.size ? [...su.c] : TF.DOM.slice(0, 5), seen = new Set(), ids = [];
    for (const c of cs) for (const r of DB.tables[c] || []) if (!seen.has(r.id)) { seen.add(r.id); ids.push([r.id, c]) }
    ids.sort((a, b) => tname(a[0]).localeCompare(tname(b[0])));
    h += `<p>Tap your team (or a few). You can change this any time with the ☆ on a team page.</p><input id="suq" class="suq" type="search" placeholder="Find a team" aria-label="Find a team"><div class="suc sut">${ids.map(([id, c]) => `<button type="button" class="chip" data-su-t="${esc(id)}" data-n="${esc(tname(id).toLowerCase())}" aria-pressed="${su.t.has(String(id))}">${badge(id)}${esc(tname(id))}</button>`).join("")}</div>`;
    h += `<div class="sua"><button type="button" class="star" data-su-back>Back</button><button type="button" class="star pri" data-su-done>Done</button></div>`;
  }
  $("sheet").innerHTML = h + `</div>`; if (!$("sheet").open) $("sheet").showModal(); $("sheet").scrollTop = 0;
  const q = $("suq"); if (q) q.oninput = () => { const v = q.value.trim().toLowerCase(); document.querySelectorAll("[data-su-t]").forEach(b => b.hidden = !!v && !b.dataset.n.includes(v)) };
}
function setupDone(save) {
  const su = setupSheet.s; store.set("tf-setup", "1");
  if (save && su) { fcomps = [...su.c]; store.set("tf-fcomp", JSON.stringify(fcomps)); favs = [...su.t].map(String); store.set("tf-favs", JSON.stringify(favs)); if (fcomps.length) { league = fcomps[0]; store.set("tf-league", league) } if (favs.length || fcomps.length) { ui.m = "my"; store.set("tf-mview", "my") } }
  if ($("sheet").open) $("sheet").close(); render();
}
function maybeSetup() { try { if (store.get("tf-setup") || favs.length || fcomps.length) return; if (navigator.webdriver && !/[?&]setup/.test(location.search)) return; setTimeout(() => { if (!$("sheet").open) setupSheet(1) }, 600) } catch (e) { } }
// My day: your teams and leagues today, live scores, today's top picks, your calls
function vMyDay() {
  const now = new Date(), k = dkey(now), mine = m => isFav(m.h) || isFav(m.a) || isFC(m.c) || Object.entries(CUPOF).some(([l, cs]) => isFC(l) && cs.includes(m.c));
  let h = yestBlock();
  if (!favs.length && !fcomps.length) return h + `<div class="panel"><p>Pick your team and leagues and this screen fills with your games, live scores and the day's best picks.</p><button type="button" class="star pri" data-setup>Pick my team and leagues</button></div>` + vToday();
  const T = DB.matches.filter(m => SHOWN.has(m.c) && dkey(new Date(m.t)) === k && mine(m)).sort((a, b) => (b.s === "in") - (a.s === "in") || a.t.localeCompare(b.t));
  const nxt = favs.length ? DB.matches.filter(m => (isFav(m.h) || isFav(m.a)) && m.s === "pre" && dkey(new Date(m.t)) !== k && +new Date(m.t) > +now).slice(0, 3) : [];
  h += `<div class="day yt" style="color:var(--ink)">Your games today <button type="button" class="star alb" data-alerts aria-pressed="${alertsOn}">${alertsOn ? "🔔 Alerts on" : "🔕 Turn on goal alerts"}</button></div>`;
  h += T.length ? T.map(card).join("") : `<div class="empty2"><div class="ei">⚽</div><b>No games for you today</b><span>${nxt.length ? `Next up: ${esc(tname(nxt[0].h))} vs ${esc(tname(nxt[0].a))}, ${esc(dayLabel(new Date(nxt[0].t)))}.` : "None of your teams or leagues play today."}</span></div>`;
  if (nxt.length) h += `<div class="day">Your teams next</div>` + nxt.map(card).join("");
  const tp = DB.matches.filter(m => m.s === "pre" && MAIN.has(m.c) && canPredict(m) && dkey(new Date(m.t)) === k && +new Date(m.t) > +now).map(m => ({ m, pk: pickOf(m) })).filter(x => x.pk.p >= 0.6).sort((a, b) => b.pk.p - a.pk.p).slice(0, 5);
  if (tp.length) h += `<div class="panel"><div class="ph2">Today's top picks</div>${tp.map(({ m, pk }) => { const c = chanceRight("win", pk.p); return `<button type="button" class="tp" data-m="${esc(m.id)}"><span class="cm" style="background:${CCOL[m.c]}"></span><span class="tpl"><b>${pickLabel(m, pk.k)}</b><small>${esc(tname(m.h))} vs ${esc(tname(m.a))} · ${tfmt.format(new Date(m.t))}</small></span><span class="tpp">${pct(c ? c.p : pk.p)}</span></button>` }).join("")}</div>`;
  const S = youStats(); if (S.n || S.open.length) h += `<div class="panel"><div class="ph2">You vs Kickwise <small>${S.me}–${S.kw}</small></div><p class="note">${S.open.length} of your calls waiting for results. <a href="#picks" data-you-page>See your score →</a></p></div>`;
  return h;
}
// sideloaded Android app: tell the user when a newer installer is out (Play builds update through the store)
const APKV = (() => { try { const q = new URLSearchParams(location.search), v = q.get("av"); if (v) store.set("tf-av", v); else if (q.get("src") === "android" && !store.get("tf-av")) store.set("tf-av", "1.1.0"); return store.get("tf-av") || "" } catch (e) { return "" } })();
const verNewer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) } return false };
async function apkCheck() {
  if (PLAY || !APKV) return;
  try {
    const v = await (await fetch("version.json", { cache: "no-store" })).json(); if (!v.android || !verNewer(v.android, APKV) || store.get("tf-apkdis") === v.android || document.querySelector(".apkbar")) return;
    const d = document.createElement("div"); d.className = "apkbar"; d.setAttribute("role", "status");
    d.innerHTML = `<p><b>New Kickwise app ${esc(v.android)}</b><br><small>${esc(v.note || "Fixes and improvements.")}</small></p><a class="star pri" href="download.html" style="text-decoration:none">Update</a><button type="button" class="star" aria-label="Later">Later</button>`;
    d.querySelector("button").onclick = () => { store.set("tf-apkdis", v.android); d.remove() }; document.body.appendChild(d);
  } catch (e) { }
}
/* ---------- share images ---------- */
const cssv = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim() || "#888";
function rr(x, X, Y, W, H, R) { x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath() }
let SHARE_H = 1350; // 1350 = post (4:5), 1920 = story (9:16); story keeps the same layout, centred
function canvasBase(title) {
  const c = document.createElement("canvas"), HH = SHARE_H; c.width = 1080; c.height = HH; const x = c.getContext("2d"), acc = cssv("--acc");
  const g = x.createLinearGradient(0, 0, 1080, HH); g.addColorStop(0, cssv("--c1")); g.addColorStop(1, cssv("--bg0")); x.fillStyle = g; x.fillRect(0, 0, 1080, HH);
  const r = x.createRadialGradient(900, 0, 10, 900, 0, 700); r.addColorStop(0, acc + "33"); r.addColorStop(1, "transparent"); x.fillStyle = r; x.fillRect(0, 0, 1080, HH);
  if (HH > 1350) { const r2 = x.createRadialGradient(150, HH, 10, 150, HH, 800); r2.addColorStop(0, acc + "22"); r2.addColorStop(1, "transparent"); x.fillStyle = r2; x.fillRect(0, 0, 1080, HH); x.fillStyle = "#ffffff99"; x.font = "600 30px Inter, sans-serif"; x.textAlign = "center"; x.fillText("psyh0-code.github.io", 540, HH - 120); x.textAlign = "left"; x.translate(0, (HH - 1350) / 2) }
  rr(x, 70, 70, 76, 76, 20); x.fillStyle = acc; x.fill(); x.strokeStyle = cssv("--accInk"); x.lineWidth = 8; x.lineCap = x.lineJoin = "round"; x.beginPath(); x.moveTo(88, 126); x.lineTo(106, 104); x.lineTo(118, 116); x.lineTo(132, 90); x.stroke();
  x.fillStyle = "#fff"; x.font = "700 58px 'Barlow Condensed', sans-serif"; x.fillText("Kick", 168, 128); const w = x.measureText("Kick").width; x.fillStyle = acc; x.fillText("wise", 168 + w, 128);
  x.fillStyle = "#ffffffaa"; x.font = "600 30px Inter, sans-serif"; x.textAlign = "right"; x.fillText(title, 1010, 122); x.textAlign = "left";
  x.fillStyle = "#ffffff66"; x.font = "500 24px Inter, sans-serif"; x.fillText("Win chances from the Kickwise model · for fun, not betting advice", 70, 1290);
  return { c, x, acc };
}
function fitText(x, t, max, size, weight) { let s = size; do { x.font = `${weight} ${s}px Inter, sans-serif`; s -= 2 } while (x.measureText(t).width > max && s > 18); return t }
function imgMatch(m) {
  const { c, x, acc } = canvasBase(NAME[m.c] || "Prediction"), r = pred(m), dt = new Date(m.t), H = cssv("--home"), A = cssv("--away"), Dd = cssv("--drawbar");
  x.fillStyle = "#ffffffaa"; x.font = "600 32px Inter, sans-serif"; x.textAlign = "center"; x.fillText(`${dayLabel(dt)} · ${tfmt.format(dt)}`, 540, 260);
  const side = (id, cx, p, col) => { const t = team(id), cc = "#" + ((t[2] || "3b5272").replace("#", "")); x.fillStyle = /^#[0-9a-f]{6}$/i.test(cc) ? cc : "#3b5272"; x.beginPath(); x.arc(cx, 420, 90, 0, 7); x.fill(); x.fillStyle = "#fff"; x.font = "800 46px Inter, sans-serif"; x.fillText((t[1] || t[0]).slice(0, 3).toUpperCase(), cx, 437); x.fillStyle = "#fff"; fitText(x, tname(id), 400, 44, 700); x.fillText(tname(id), cx, 580); x.fillStyle = col; x.font = "700 150px 'Barlow Condensed', sans-serif"; x.fillText(pct(p), cx, 740) };
  side(m.h, 280, r.p[0], H); side(m.a, 800, r.p[2], A);
  x.fillStyle = "#ffffff88"; x.font = "600 36px Inter, sans-serif"; x.fillText("vs", 540, 430); x.font = "600 30px Inter, sans-serif"; x.fillText(`Draw ${pct(r.p[1])}`, 540, 740);
  let X0 = 70; const BW = 940; [[r.p[0], H], [r.p[1], Dd], [r.p[2], A]].forEach(([p, col]) => { const w = Math.max(6, p * BW - 6); rr(x, X0, 800, w, 26, 13); x.fillStyle = col; x.fill(); X0 += p * BW });
  const pk = pickOf(m), rows = [["Model pick", pk.p >= 0.55 ? (pk.k === 1 ? "Draw" : tname(pk.k === 0 ? m.h : m.a) + " to win") : "Too close to call"], ["Over 2.5 goals", pct(r.o25)], ["Both teams score", pct(r.btts)], ["Most likely score", `${r.top[0][0]}–${r.top[0][1]}`]];
  x.textAlign = "left"; rows.forEach(([k, v], i) => { const y = 930 + i * 80; rr(x, 70, y - 50, 940, 68, 18); x.fillStyle = "#ffffff0d"; x.fill(); x.fillStyle = "#ffffffaa"; x.font = "500 32px Inter, sans-serif"; x.fillText(k, 100, y - 5); x.textAlign = "right"; x.fillStyle = i === 0 ? acc : "#fff"; x.font = "700 34px Inter, sans-serif"; x.fillText(v, 980, y - 5); x.textAlign = "left" });
  return c;
}
function imgPicks(list) {
  const { c, x, acc } = canvasBase("Top picks");
  x.fillStyle = "#fff"; x.font = "700 84px 'Barlow Condensed', sans-serif"; x.fillText("Kickwise top picks", 70, 290);
  x.fillStyle = "#ffffff99"; x.font = "500 30px Inter, sans-serif"; x.fillText(new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(new Date()), 70, 340);
  list.slice(0, 7).forEach((p, i) => { const y = 400 + i * 120; rr(x, 70, y, 940, 104, 22); x.fillStyle = "#ffffff0f"; x.fill(); x.fillStyle = CCOL[p.m.c] || acc; rr(x, 70, y, 10, 104, 5); x.fill();
    x.fillStyle = "#fff"; fitText(x, p.lab, 680, 38, 700); x.fillText(p.lab, 110, y + 48); x.fillStyle = "#ffffff99"; { const sub = `${tname(p.m.h)} vs ${tname(p.m.a)} · ${dayLabel(new Date(p.m.t))} ${tfmt.format(new Date(p.m.t))}`; fitText(x, sub, 700, 26, 500); x.fillText(sub, 110, y + 86) }
    x.textAlign = "right"; x.fillStyle = acc; x.font = "700 64px 'Barlow Condensed', sans-serif"; x.fillText(pct(p.p), 980, y + 72); x.textAlign = "left" });
  return c;
}
function shareSheet(build, name, fmt) {
  fmt = fmt || store.get("tf-shfmt") || "post"; SHARE_H = fmt === "story" ? 1920 : 1350; shareSheet.last = [build, name];
  let canvas; try { canvas = build() } finally { SHARE_H = 1350 }
  const url = canvas.toDataURL("image/png"), site = "https://psyh0-code.github.io", wa = "https://wa.me/?text=" + encodeURIComponent("Kickwise: free football predictions with tested hit rates " + site);
  $("sheet").innerHTML = `<div class="sh"><button class="x" type="button" data-close aria-label="Close">×</button><div class="meta">Share image</div></div><div class="sb">${seg("shfmt", fmt, [["post", "Post 4:5"], ["story", "Story 9:16"]])}<img src="${url}" alt="Shareable image" style="width:100%;max-width:${fmt === "story" ? 340 : 520}px;margin:0 auto;border-radius:14px;display:block"><div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button type="button" class="star" id="doshare" style="background:var(--acc);color:var(--accInk);border-color:var(--acc)">Share</button><a class="star" id="dodl" download="${esc(name)}.png" href="${url}" style="text-decoration:none;border-color:var(--line);color:var(--ink)">Download</a><a class="star" href="${wa}" target="_blank" rel="noopener" style="text-decoration:none;border-color:var(--line);color:var(--ink)">Send link on WhatsApp</a></div><p class="note">Share opens your phone's share menu, so you can pick WhatsApp, Instagram Stories or any other app. Use Story 9:16 for Instagram and WhatsApp status. If sharing doesn't open, use Download, or press and hold the image to save it.</p></div>`;
  if (!$("sheet").open) $("sheet").showModal();
  $("doshare").onclick = () => canvas.toBlob(async b => { try { const f = new File([b], name + ".png", { type: "image/png" }); if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], title: "Kickwise", text: site }); else $("dodl").click() } catch (e) { } });
}
function imgYou() {
  const S = youStats(), { c, x, acc } = canvasBase("You vs Kickwise");
  x.fillStyle = "#fff"; x.font = "700 92px 'Barlow Condensed', sans-serif"; x.fillText("Me vs Kickwise", 70, 300);
  x.fillStyle = "#ffffff99"; x.font = "500 32px Inter, sans-serif"; x.fillText(`${S.n} games called this season`, 70, 356);
  const box = (X, lab, v, col) => { rr(x, X, 420, 450, 380, 30); x.fillStyle = "#ffffff10"; x.fill(); x.textAlign = "center"; x.fillStyle = col; x.font = "700 200px 'Barlow Condensed', sans-serif"; x.fillText(String(v), X + 225, 660); x.fillStyle = "#ffffffcc"; x.font = "600 36px Inter, sans-serif"; x.fillText(lab, X + 225, 740); x.textAlign = "left" };
  box(70, "Me", S.me, S.me >= S.kw ? acc : "#fff"); box(560, "Kickwise", S.kw, S.kw > S.me ? acc : "#fff");
  x.fillStyle = "#fff"; x.font = "700 52px Inter, sans-serif"; x.textAlign = "center"; x.fillText(S.n ? (S.me > S.kw ? "I'm beating the model" : S.me === S.kw ? "Neck and neck" : "The model leads, for now") : "Game on", 540, 900);
  x.fillStyle = "#ffffff99"; x.font = "500 30px Inter, sans-serif"; x.fillText(`When we disagreed: me ${S.diffMe}, Kickwise ${S.diffKw}`, 540, 960); x.fillText("Think you can beat it? Free on psyh0-code.github.io", 540, 1110); x.textAlign = "left";
  return c;
}
function topPickList() {
  const now = Date.now();
  return DB.matches.filter(m => m.s === "pre" && MAIN.has(m.c) && canPredict(m) && +new Date(m.t) > now && +new Date(m.t) < now + 3 * 864e5).map(m => { const pk = pickOf(m); if (pk.p < 0.6 || (m.o && m.o.indexOf(Math.max(...m.o)) !== pk.k)) return null; return { m, p: pk.p, lab: pk.k === 1 ? "Draw" : tname(pk.k === 0 ? m.h : m.a) + " to win" } }).filter(Boolean).sort((a, b) => b.p - a.p);
}

/* ---------- "Why this prediction": plain-language breakdown of every factor the model uses ---------- */
function whyFactors(m) {
  const p = pred(m), l = m.c, rh = rating(m.h, l), ra = rating(m.a, l), H = tname(m.h), A = tname(m.a), F = [];
  const lgAvg = Math.exp((M.mc[l] ?? Math.log(1.35)) + (M.hc[l] || 0) / 2);
  const str = r => r.gf / r.ga, sh = str(rh), sa = str(ra);
  // 1 team quality
  const better = sh >= sa ? H : A, ratio = Math.max(sh, sa) / Math.min(sh, sa);
  F.push({ k: "Team strength", side: sh >= sa ? 0 : 2, w: Math.min(1, Math.log(ratio) / 1.2), txt: `${esc(H)} score about ${rh.gf.toFixed(1)} and concede ${rh.ga.toFixed(1)} goals a game against an average side; ${esc(A)} ${ra.gf.toFixed(1)} and ${ra.ga.toFixed(1)} (league average ${lgAvg.toFixed(1)}). ${ratio < 1.15 ? "On quality they are close to level." : `${esc(better)} are clearly the stronger team, about ${ratio.toFixed(1)}× on the model's scale.`} Recent games count more than old ones.` });
  // 2 home advantage
  const hf = Math.exp((M.home || 0) + (M.hc[l] || 0) + ((M.ht && M.ht[m.h]) || 0));
  if (!m.neutral) F.push({ k: "Home advantage", side: 0, w: Math.min(1, Math.log(Math.max(hf, 1)) / 0.4), txt: `Playing at home is worth about ${Math.round((hf - 1) * 100)}% more goals for ${esc(H)} in this competition${M.ht && M.ht[m.h] ? ", including their own home record" : ""}.` });
  // 3 form
  const fh = form(m.h), fa = form(m.a), pts = f => f.reduce((s, r) => s + (r === "W" ? 3 : r === "D" ? 1 : 0), 0), ph = pts(fh), pa = pts(fa);
  if (fh.length && fa.length) F.push({ k: "Recent form", side: ph > pa + 2 ? 0 : pa > ph + 2 ? 2 : 1, w: Math.min(1, Math.abs(ph - pa) / 9), txt: `Last five: ${esc(H)} ${fh.join("")} (${ph} pts), ${esc(A)} ${fa.join("")} (${pa} pts). ${Math.abs(ph - pa) <= 2 ? "Similar form." : `${esc(ph > pa ? H : A)} arrive in better shape.`}` });
  // 4 table
  const T = DB.tables[l] || [], th = T.find(r => r.id === m.h), ta = T.find(r => r.id === m.a);
  if (th && ta) F.push({ k: "League table", side: th.rank < ta.rank - 3 ? 0 : ta.rank < th.rank - 3 ? 2 : 1, w: Math.min(1, Math.abs(th.rank - ta.rank) / 12), txt: `${esc(H)} are ${ordinal(th.rank)} with ${th.pts} points from ${th.gp} games, ${esc(A)} ${ordinal(ta.rank)} with ${ta.pts} from ${ta.gp}.` });
  // 5 second model
  const e = ELO[m.id];
  if (e) { const ek = e.indexOf(Math.max(...e)); F.push({ k: "Second opinion (Elo)", side: ek, w: Math.min(1, Math.abs(e[0] - e[2]) * 1.5), txt: `Kickwise's separate Elo model, built only from results, gives ${pct(e[0])} / ${pct(e[1])} / ${pct(e[2])}. It makes up 30% of the model's view${Math.abs(e[0] - p.dc[0]) > 0.08 ? ` and ${e[0] > p.dc[0] ? "rates " + esc(H) : "rates " + esc(A)} higher than the goals model does` : " and agrees with the goals model"}.` }) }
  // 6 lineups
  if (m.lx) { const d = m.lx[1] - m.lx[0]; F.push({ k: "Missing starters", side: d > 0.5 ? 0 : d < -0.5 ? 2 : 1, w: Math.min(1, Math.abs(d) / 3), txt: `From today's lineups, ${esc(H)} are without about ${m.lx[0].toFixed(1)} regular starters and ${esc(A)} about ${m.lx[1].toFixed(1)}.` }) }
  else if (m.s === "pre") F.push({ k: "Missing starters", side: 1, w: 0, txt: `Lineups aren't out yet. Once they are (about an hour before kickoff) the prediction adjusts for missing regulars.` });
  // 7 stakes
  if (m.mo && (m.mo[0] || m.mo[1])) F.push({ k: "What's at stake", side: m.mo[0] && !m.mo[1] ? 2 : m.mo[1] && !m.mo[0] ? 0 : 1, w: 0.3, txt: `${m.mo[0] && m.mo[1] ? "Neither team" : esc(m.mo[0] ? H : A)} ${m.mo[0] && m.mo[1] ? "has" : "has"} little left to play for in the table, which slightly lowers effort in the model.` });
  // 8 bookmakers
  if (p.market) { const bk = p.market.indexOf(Math.max(...p.market)), mk = p.model.indexOf(Math.max(...p.model)); F.push({ k: "Bookmakers", side: bk, w: Math.min(1, Math.abs(p.market[0] - p.market[2]) * 1.5), txt: `With their margin removed, bookmakers price it ${pct(p.market[0])} / ${pct(p.market[1])} / ${pct(p.market[2])}. ${bk === mk ? "They agree with the model on the favourite." : "They disagree with the model on the favourite."} Because they react to team news, their view gets ${Math.round((M.w || 0.9) * 100)}% of the final number.` }) }
  // 9 head to head (context only)
  const past = DB.matches.filter(x => x.done && x.id !== m.id && ((x.h === m.h && x.a === m.a) || (x.h === m.a && x.a === m.h)));
  if (past.length) { let w = 0, d = 0, lo = 0; for (const x of past) { const me = x.h === m.h ? x.hs : x.as, op = x.h === m.h ? x.as : x.hs; me > op ? w++ : me < op ? lo++ : d++ } F.push({ k: "Head to head", side: 1, w: 0, txt: `Since 2019-20: ${esc(H)} ${w} wins, ${d} draws, ${esc(A)} ${lo} wins. Shown for context: tests found old meetings don't add accuracy beyond team strength, so the model doesn't use them.` }) }
  // 10 draw tendency
  if (M.dr && M.dr[l] && Math.abs(M.dr[l] - 1) > 0.03) F.push({ k: "League draw rate", side: 1, w: Math.min(1, Math.abs(M.dr[l] - 1) * 5), txt: `${esc(NAME[l])} games end level ${M.dr[l] > 1 ? "more" : "less"} often than the goals model alone expects, so draws are nudged ${M.dr[l] > 1 ? "up" : "down"} by ${Math.round(Math.abs(M.dr[l] - 1) * 100)}%.` });
  return { p, F };
}
function heroWhy(m) {
  try { const { p, F } = whyFactors(m), top = F.slice().sort((a, b) => b.w - a.w).filter(f => f.w > 0.05).slice(0, 2);
    return `<div class="hwhy"><p>${whyHeadline(m, p)}</p>${top.map(f => `<span>${esc(f.k)}</span>`).join("")}<span class="hmore">Why →</span></div>` } catch (e) { return "" }
}
function ordinal(n) { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]) }
function whyHeadline(m, p) {
  const P = p.p, k = P.indexOf(Math.max(...P)), H = esc(tname(m.h)), A = esc(tname(m.a));
  const who = k === 0 ? H : k === 2 ? A : "A draw";
  const strength = P[k] >= 0.65 ? "clear favourites" : P[k] >= 0.5 ? "favourites" : "slight favourites";
  const lead = k === 1 ? `Kickwise sees this as one of the tighter games: a draw is the single most likely result at ${pct(P[1])}.` : P[k] < 0.42 ? `Too close to call: ${who} edge it at ${pct(P[k])}, with a draw ${pct(P[1])}.` : `${who} are ${strength} at ${pct(P[k])}.`;
  const fs = p.grid && p.grid.find(g => k === 0 ? g[0] > g[1] : k === 2 ? g[1] > g[0] : g[0] === g[1]);
  return `${lead} Expected goals ${p.lh.toFixed(1)}–${p.la.toFixed(1)}${fs ? `; likeliest ${k === 1 ? "draw" : (k === 0 ? H : A) + " win"} ${fs[0]}–${fs[1]}` : ""}.`;
}
function whyBlock(m, full) {
  if (!canPredict(m) || m.done || m.s === "in") return "";
  const { p, F } = whyFactors(m), H = tname(m.h), A = tname(m.a);
  const sideLab = s => s === 0 ? esc(H) : s === 2 ? esc(A) : "Neutral";
  const row = f => `<div class="why"><div class="wk"><b>${f.k}</b><span class="wside s${f.side}">${f.w > 0.05 ? "Favours " + sideLab(f.side) : "Neutral"}</span></div><div class="wbar"><i class="s${f.side}" style="width:${Math.max(4, Math.round(f.w * 100))}%"></i></div><p>${f.txt}</p></div>`;
  const ranked = F.slice().sort((a, b) => b.w - a.w);
  let h = `<div class="panel whyp"><div class="ph2">Why Kickwise thinks this</div><p class="whyh">${whyHeadline(m, p)}</p>${ranked.map(row).join("")}`;
  return h + `<p class="note" style="margin-bottom:0">Bars show how strongly each factor leans one way. Predictions are estimates, not guarantees.</p></div>`;
}

// season splits for a team: every competition this season, home and away
function teamAnalytics(id) {
  const now = new Date(), y0 = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1, from = Date.UTC(y0, 6, 1);
  const G = DB.matches.filter(m => m.done && m.hs != null && (m.h === id || m.a === id) && +new Date(m.t) >= from);
  if (G.length < 3) return "";
  const split = L => { const n = L.length; if (!n) return null; let w = 0, d = 0, gf = 0, ga = 0, cs = 0, fts = 0, bt = 0, o25 = 0;
    for (const m of L) { const me = m.h === id ? m.hs : m.as, op = m.h === id ? m.as : m.hs; me > op ? w++ : me === op && d++; gf += me; ga += op; if (!op) cs++; if (!me) fts++; if (me && op) bt++; if (me + op > 2) o25++ }
    return { n, w, d, l: n - w - d, gf: gf / n, ga: ga / n, cs: cs / n, fts: fts / n, bt: bt / n, o25: o25 / n, ppg: (3 * w + d) / n } };
  const all = split(G), hm = split(G.filter(m => m.h === id)), aw = split(G.filter(m => m.a === id));
  const rows = [["Played", x => x.n], ["Won, drawn, lost", x => `<span style="white-space:nowrap">${x.w}–${x.d}–${x.l}</span>`], ["Points per game", x => x.ppg.toFixed(2)], ["Scored per game", x => x.gf.toFixed(2)], ["Conceded per game", x => x.ga.toFixed(2)], ["Clean sheets", x => pct(x.cs)], ["Failed to score", x => pct(x.fts)], ["Both teams scored", x => pct(x.bt)], ["Over 2.5 goals", x => pct(x.o25)]];
  const c = x => x ? null : "–";
  let h = `<h3>This season in numbers <small style="color:var(--mute);font-weight:500">all competitions</small></h3><div class="scroll"><table class="cmp"><tr><th style="text-align:left"></th><th>All</th><th>Home</th><th>Away</th></tr>${rows.map(([k, f]) => `<tr><td>${k}</td><td><b>${all ? f(all) : "–"}</b></td><td>${hm ? f(hm) : "–"}</td><td>${aw ? f(aw) : "–"}</td></tr>`).join("")}</table></div>`;
  const big = (sgn) => G.map(m => ({ m, d: (m.h === id ? m.hs - m.as : m.as - m.hs) })).filter(x => sgn * x.d > 0).sort((a, b) => sgn * (b.d - a.d))[0];
  const bw = big(1), bl = big(-1), fmtG = x => `${x.m.h === id ? "vs" : "at"} ${esc(tname(x.m.h === id ? x.m.a : x.m.h))} ${x.m.h === id ? x.m.hs : x.m.as}–${x.m.h === id ? x.m.as : x.m.hs}`;
  if (bw || bl) h += `<p class="note">${bw ? `Biggest win: ${fmtG(bw)}. ` : ""}${bl ? `Heaviest defeat: ${fmtG(bl)}.` : ""}</p>`;
  return h;
}
/* ---------- written match preview for every game ---------- */
function seasonSplit(id, filt) {
  const now = new Date(), y0 = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1, from = Date.UTC(y0, 6, 1);
  const L = DB.matches.filter(m => m.done && m.hs != null && (m.h === id || m.a === id) && +new Date(m.t) >= from && (!filt || filt(m)));
  const n = L.length; if (!n) return null; let w = 0, d = 0, gf = 0, ga = 0, cs = 0, fts = 0, bt = 0, o25 = 0;
  for (const m of L) { const me = m.h === id ? m.hs : m.as, op = m.h === id ? m.as : m.hs; me > op ? w++ : me === op && d++; gf += me; ga += op; if (!op) cs++; if (!me) fts++; if (me && op) bt++; if (me + op > 2) o25++ }
  return { n, w, d, l: n - w - d, gf: gf / n, ga: ga / n, cs: cs / n, fts: fts / n, bt: bt / n, o25: o25 / n, ppg: (3 * w + d) / n };
}
function lastGames(id, n) { return DB.matches.filter(m => m.done && m.hs != null && (m.h === id || m.a === id)).slice(-n).reverse() }
function gameLine(id, m) { const home = m.h === id, me = home ? m.hs : m.as, op = home ? m.as : m.hs, r = me > op ? "W" : me < op ? "L" : "D"; return `<span class="fr ${r}">${r}</span> ${me}–${op} ${home ? "vs" : "at"} ${esc(tname(home ? m.a : m.h))}` }
function streak(id) {
  const L = lastGames(id, 10); if (!L.length) return "";
  const res = L.map(m => { const me = m.h === id ? m.hs : m.as, op = m.h === id ? m.as : m.hs; return me > op ? "W" : me < op ? "L" : "D" });
  let k = 1; while (k < res.length && res[k] === res[0]) k++;
  let un = 0; while (un < res.length && res[un] !== "L") un++;
  let ws = 0; while (ws < res.length && res[ws] !== "W") ws++;
  if (k >= 3) return `${k} ${res[0] === "W" ? "wins" : res[0] === "L" ? "defeats" : "draws"} in a row`;
  if (un >= 5) return `unbeaten in ${un === res.length ? un + "+" : un}`;
  if (ws >= 4) return `without a win in ${ws === res.length ? ws + "+" : ws}`;
  return "";
}
function zoneText(l, row) {
  const T = DB.tables[l] || []; if (!row || !T.length || row.grp) return "";
  const n = T.length, at = k => T[k - 1], gap = k => at(k) ? row.pts - at(k).pts : null;
  if (row.rank === 1) { const g = row.pts - (T[1] ? T[1].pts : row.pts); return g > 0 ? `top of the table, ${g} point${g === 1 ? "" : "s"} clear` : "top of the table on goal difference" }
  if (row.rank <= 4) return `${ordinal(row.rank)}, ${-gap(1)} point${gap(1) === -1 ? "" : "s"} off the top`;
  if (row.rank > n - 3) { const safe = at(n - 3); const g = safe ? safe.pts - row.pts : 0; return `${ordinal(row.rank)}, in the relegation places${g > 0 ? `, ${g} point${g === 1 ? "" : "s"} from safety` : ""}` }
  const g4 = gap(4); return `${ordinal(row.rank)}, ${g4 < 0 ? -g4 + " point" + (g4 === -1 ? "" : "s") + " off the top four" : "level with the top four"}`;
}
function previewTab(m, s) {
  const l = m.c, H = tname(m.h), A = tname(m.a), dt = new Date(m.t), T = DB.tables[l] || [], th = T.find(r => r.id === m.h), ta = T.find(r => r.id === m.a);
  const pre = m.s === "pre", can = canPredict(m) && !m.done;
  let h = `<div class="prev">`;
  // intro
  const ctx = [];
  if (th && ta) ctx.push(`${esc(H)} are ${zoneText(l, th)}; ${esc(A)} are ${zoneText(l, ta)}.`);
  if (m.r && !TF.DOM.includes(l)) ctx.push(`Stage: ${esc(m.r)}.`);
  if (m.mo && (m.mo[0] || m.mo[1])) ctx.push(`${m.mo[0] && m.mo[1] ? "Neither side has much left to play for in the table." : `${esc(m.mo[0] ? H : A)} have little left to play for in the table, which can lower intensity.`}`);
  h += `<h3>${pre ? "Match preview" : "Pre-match preview"}</h3><p class="lede">${esc(H)} ${m.neutral ? "meet" : "host"} ${esc(A)} in the ${esc(NAME[l])}${m.v ? ` at ${esc(m.v)}` : ""}, ${esc(dfmt.format(dt))} at ${tfmt.format(dt)}. ${ctx.join(" ")}</p>`;
  // verdict
  if (can) { const p = pred(m); h += `<div class="verdict"><b>Kickwise verdict</b><p>${whyHeadline(m, p)} Over 2.5 goals ${pct(p.o25)}, both teams score ${pct(p.btts)}.</p><button type="button" class="tlink" data-mt="pred">See every factor and scoreline →</button></div>` }
  // team by team
  for (const [id, side] of [[m.h, "home"], [m.a, "away"]]) {
    const nm = tname(id), all = seasonSplit(id), venue = seasonSplit(id, x => side === "home" ? x.h === id : x.a === id), lg = lastGames(id, 5), st = streak(id);
    const P = Object.values(DB.players).flat().filter(p => p.tid === id), scorers = P.slice().sort((a, b) => b.g - a.g || b.a - a.a).filter(p => p.g > 0).slice(0, 2), best = P.filter(p => p.app >= 5).map(p => ({ p, r: pRating(p) })).sort((a, b) => b.r - a.r)[0], inj = P.filter(p => p.inj);
    h += `<div class="pteam"><div class="ptitle">${badge(id)}<b>${esc(nm)}</b><small>${side === "home" ? "Home" : "Away"}</small></div>`;
    const sent = [];
    if (all) sent.push(`This season they have won ${all.w}, drawn ${all.d} and lost ${all.l} of ${all.n} games in all competitions, scoring ${all.gf.toFixed(1)} and conceding ${all.ga.toFixed(1)} a game.`);
    if (venue && venue.n >= 2) sent.push(`${side === "home" ? "At home" : "Away from home"}: ${venue.w}W ${venue.d}D ${venue.l}L, ${pct(venue.cs)} clean sheets, ${pct(venue.o25)} of games over 2.5 goals.`);
    if (st) sent.push(`They come in ${st}.`);
    if (scorers.length) sent.push(`Main goal threat: ${scorers.map(p => `${esc(p.n)} (${p.g} goal${p.g === 1 ? "" : "s"}${p.a ? `, ${p.a} assist${p.a === 1 ? "" : "s"}` : ""})`).join(" and ")}.`);
    if (best && (!scorers.length || best.p.id !== scorers[0].id)) sent.push(`Highest Kickwise rating: ${esc(best.p.n)} (${best.r.toFixed(1)}, ${esc(best.p.pos)}).`);
    if (inj.length) sent.push(`Injury list: ${inj.slice(0, 5).map(p => `${esc(p.n)} (${esc(p.inj)})`).join(", ")}${inj.length > 5 ? ` and ${inj.length - 5} more` : ""}.`);
    h += `<p>${sent.join(" ") || "Not enough games this season to say much yet."}</p>`;
    if (lg.length) h += `<div class="lastg">${lg.map(x => `<div>${gameLine(id, x)} <small>${esc(sdfmt.format(new Date(x.t)))} · ${esc(NAME[x.c] || "")}</small></div>`).join("")}</div>`;
    h += `</div>`;
  }
  // lineups
  if (s && s.lu && s.lu.length === 2 && s.lu[0].xi.length) {
    h += `<h3>Lineups</h3>` + s.lu.map(t => `<p class="note"><b>${esc(tname(t.side === 0 ? m.h : m.a))}${t.f ? " (" + esc(t.f) + ")" : ""}:</b> ${t.xi.map(p => esc(p[1])).join(", ")}</p>`).join("");
    if (m.lx) h += `<p class="note">Compared with their usual starters, ${esc(H)} are missing about ${m.lx[0].toFixed(1)} regulars and ${esc(A)} about ${m.lx[1].toFixed(1)}. The prediction already accounts for this.</p>`;
  } else if (pre) h += `<p class="note">Confirmed lineups usually arrive about an hour before kickoff; the prediction updates when they do.</p>`;
  if (pre) h += availBlock(m) + watchBlock(m);
  h += previewNumbers(m);
  // head to head
  const past = DB.matches.filter(x => x.done && x.id !== m.id && ((x.h === m.h && x.a === m.a) || (x.h === m.a && x.a === m.h))).reverse();
  if (past.length) {
    let w = 0, d = 0, lo = 0, g = 0; for (const x of past) { const me = x.h === m.h ? x.hs : x.as, op = x.h === m.h ? x.as : x.hs; me > op ? w++ : me < op ? lo++ : d++; g += x.hs + x.as }
    const last = past[0];
    h += `<h3>Head to head</h3><p>${past.length} meeting${past.length === 1 ? "" : "s"} since 2019-20: ${esc(H)} ${w} win${w === 1 ? "" : "s"}, ${d} draw${d === 1 ? "" : "s"}, ${esc(A)} ${lo} win${lo === 1 ? "" : "s"}, averaging ${(g / past.length).toFixed(1)} goals. Last time: ${esc(tname(last.h))} ${last.hs}–${last.as} ${esc(tname(last.a))} (${esc(sdfmt.format(new Date(last.t)))}, ${esc(NAME[last.c] || "")}).</p>`;
  } else h += `<h3>Head to head</h3><p>These sides haven't met in the competitions Kickwise covers since 2019-20.</p>`;
  // numbers to know
  const sh = seasonSplit(m.h), sa = seasonSplit(m.a);
  if (sh && sa) h += `<h3>Numbers to know</h3><div class="scroll"><table class="cmp"><tr><th>${esc(H)}</th><th></th><th>${esc(A)}</th></tr>${[["Points per game", x => x.ppg.toFixed(2)], ["Scored per game", x => x.gf.toFixed(2)], ["Conceded per game", x => x.ga.toFixed(2)], ["Clean sheets", x => pct(x.cs)], ["Both teams scored", x => pct(x.bt)], ["Over 2.5 goals", x => pct(x.o25)]].map(([k, f]) => `<tr><td>${f(sh)}</td><th>${k}</th><td>${f(sa)}</td></tr>`).join("")}</table></div>`;
  return h + `<p class="note">Written automatically from ESPN data and Kickwise's model. All competitions this season unless stated.</p></div>`;
}
/* ---------- tap-to-explain: every probability and stat opens a plain-language "why" ---------- */
const xa = (...a) => ` data-x="${esc(a.map(v => encodeURIComponent(String(v))).join(":"))}" tabindex="0" role="button"`;
function calibLine(p) {
  const C = DB.bt && DB.bt.calib; if (!C) return "";
  const b = C.find(c => c.bin === Math.min(9, Math.floor(p * 10)));
  return b && b.n >= 30 ? `<p class="xcal">Track record: across ${b.n.toLocaleString("en-GB")} past predictions in the ${b.bin * 10}–${b.bin * 10 + 10}% range, Kickwise said ${pct(b.pred)} on average and it happened ${pct(b.obs)} of the time.</p>` : "";
}
const xRow = (k, v, note) => `<tr><td>${k}</td><td><b>${v}</b></td>${note != null ? `<td class="xn">${note}</td>` : ""}</tr>`;
function xResult(m, k) {
  const p = pred(m), H = tname(m.h), A = tname(m.a), lab = k === 0 ? `${esc(H)} to win` : k === 2 ? `${esc(A)} to win` : "a draw", e = ELO[m.id];
  let h = `<h3>Why ${pct(p.p[k])} for ${lab}</h3>`;
  h += `<p>The number is built in layers. First, a goals model turns each team's attack and defence ratings (plus home advantage) into expected goals: ${esc(H)} ${p.lh.toFixed(2)}, ${esc(A)} ${p.la.toFixed(2)}. Every possible scoreline gets a chance, and adding up the scorelines where ${k === 1 ? "the teams finish level" : "this side wins"} gives the goals model's number.</p>`;
  if (m.s === "in") h += `<p>The game is live, so only the time left is simulated on top of the current ${m.hs}–${m.as}.</p>`;
  h += `<table class="xt">${xRow("Goals model", pct(p.dc[k]), "from expected goals")}${e ? xRow("Elo model", pct(e[k]), "results only, 30% weight") : ""}${xRow("Kickwise model", pct(p.model[k]), "the two combined")}${p.market ? xRow("Bookmakers", pct(p.market[k]), `margin removed, ${Math.round((M.w || 0.9) * 100)}% weight`) : ""}${xRow("<b>Final</b>", pct(p.p[k]))}</table>`;
  if (m.s === "pre") {
    const { F } = whyFactors(m), up = F.filter(f => f.w > 0.05 && f.side === k), down = F.filter(f => f.w > 0.05 && f.side !== k && f.side !== 1);
    if (up.length) h += `<h4>Pushing it up</h4><ul>${up.map(f => `<li><b>${f.k}:</b> ${f.txt}</li>`).join("")}</ul>`;
    if (down.length) h += `<h4>Holding it down</h4><ul>${down.map(f => `<li><b>${f.k}:</b> ${f.txt}</li>`).join("")}</ul>`;
    const pk = pickOf(m); if (pk.k === k && pk.p >= 0.5) { const c = chanceRight("win", pk.p); if (c) h += `<p class="xcal">As a pick: similar winner picks were right ${pct(c.p)} of the time (${c.n.toLocaleString("en-GB")} tested).</p>` }
  }
  return h + calibLine(p.p[k]);
}
function xGoals(m, key) {
  const p = pred(m), H = tname(m.h), A = tname(m.a), sh = seasonSplit(m.h), sa = seasonSplit(m.a), rh = rating(m.h, m.c), ra = rating(m.a, m.c);
  const L = { o15: ["over 1.5 goals", p.o15, "o25"], o25: ["over 2.5 goals", p.o25, "o25"], o35: ["over 3.5 goals", p.o35, "o25"], btts: ["both teams to score", p.btts, "bt"], csH: [`a ${H} clean sheet`, p.csH, "cs"], csA: [`a ${A} clean sheet`, p.csA, "cs"], xgH: [`${H}'s expected goals`, p.lh], xgA: [`${A}'s expected goals`, p.la] }[key];
  if (!L) return "";
  const isXG = key.startsWith("xg"), v = isXG ? L[1].toFixed(2) : pct(L[1]);
  let h = `<h3>Why ${v} for ${esc(L[0])}</h3>`;
  h += `<p>${esc(H)} score about ${rh.gf.toFixed(2)} and concede ${rh.ga.toFixed(2)} a game against an average side; ${esc(A)} ${ra.gf.toFixed(2)} and ${ra.ga.toFixed(2)}. Matching one side's attack against the other's defence, plus home advantage${m.lx ? ", missing starters" : ""} and the league's scoring level, gives expected goals of ${p.lh.toFixed(2)} for ${esc(H)} and ${p.la.toFixed(2)} for ${esc(A)}.</p>`;
  if (!isXG) h += `<p>From those, the model works out the chance of every scoreline from 0–0 to 10–10 and adds up the ones where ${esc(L[0])} happens.</p>`;
  else h += `<p>Ratings learn from goals (60%) and shots on target (40%), so a team that creates chances but hasn't finished them still gets credit. Recent games count more.</p>`;
  if (sh && sa && L[2]) {
    const f = { o25: x => x.o25, bt: x => x.bt, cs: x => x.cs }[L[2]];
    const nm = L[2] === "o25" ? "games over 2.5 goals" : L[2] === "bt" ? "games where both scored" : "clean sheets";
    h += `<table class="xt">${xRow(esc(H) + ", " + nm, pct(f(sh)), sh.n + " games")}${xRow(esc(A) + ", " + nm, pct(f(sa)), sa.n + " games")}${L[2] === "cs" ? xRow(esc(key === "csH" ? A : H) + " failed to score", pct((key === "csH" ? sa : sh).fts), "") : ""}</table><p class="note">This season, all competitions. The model's number can differ from these raw rates because it adjusts for the strength of each opponent.</p>`;
  }
  if (key === "o15") { const c = chanceRight("o15", p.o15); if (c) h += `<p class="xcal">Over 1.5 picks at this level were right ${pct(c.p)} of the time (${c.n.toLocaleString("en-GB")} tested).</p>` }
  return h + (isXG ? "" : calibLine(L[1]));
}
function xScore(m, i, j) {
  const p = pred(m), H = tname(m.h), A = tname(m.a), g = p.grid.find(x => x[0] === i && x[1] === j), v = g ? g[2] : 0;
  const pois = (k, l) => Math.exp(-l) * Math.pow(l, k) / [1, 1, 2, 6, 24, 120][k];
  return `<h3>Why ${pct(v)} for ${i}–${j}</h3><p>With ${esc(H)} expected to score ${p.lh.toFixed(2)} and ${esc(A)} ${p.la.toFixed(2)}, the chance ${esc(H)} score exactly ${i} is about ${pct(pois(i, p.lh))} and ${esc(A)} exactly ${j} about ${pct(pois(j, p.la))}. Multiplying them gives the scoreline's chance, with a small correction that makes 0–0, 1–0, 0–1 and 1–1 a little more or less likely, because real games end that way slightly differently than pure chance predicts.</p><p>${v > 0 ? `That's roughly 1 in ${Math.max(1, Math.round(1 / v))} games like this one.` : ""} Even the most likely exact score usually happens less than 15% of the time.</p>`;
}
function xPick(m, key, k, pv) {
  const c = chanceRight(key, +pv), lab = key === "dch" || key === "safeDc" ? "win or draw" : key.startsWith("o") || key === "u35" ? "goal line" : key === "hto" || key === "htu" ? "first-half" : key === "co" ? "corner" : key === "cd" ? "card" : "winner";
  let h = `<h3>Why this ${lab} pick shows ${pct(c ? c.p : +pv)}</h3>`;
  h += `<p>The model gives this outcome ${pct(+pv)}. But what matters for a pick is how often picks like it actually came true, so Kickwise looks up every past pick with a similar model chance${key.startsWith("safe") ? " where the bookmakers agreed" : ""}.</p>`;
  if (c) h += `<p class="xcal">${c.n.toLocaleString("en-GB")} similar past picks, ${pct(c.p)} were right. That's the number shown.${PLAY ? "</p>" : ` The fair odds are ${(1 / c.p).toFixed(2)}: lower bookmaker odds than that mean the price is worse than the tested chance.</p>`}`;
  if (key.startsWith("safe")) h += `<p><b>Safe pick</b> means two independent views agree: Kickwise's model and the bookmakers' prices (margin removed) both make this the likely outcome above the bar.</p>`;
  if (!PLAY) h += `<p>Tests show hit rate isn't profit: across tested seasons, even safe picks lost a little money at typical prices.</p>`;
  return h + (m && k !== "" && !isNaN(+k) && canPredict(m) && m.s === "pre" ? xResultFactors(m, +k) : "");
}
function xResultFactors(m, k) { const { F } = whyFactors(m), up = F.filter(f => f.w > 0.05 && f.side === k); return up.length ? `<h4>What backs it</h4><ul>${up.map(f => `<li><b>${f.k}:</b> ${f.txt}</li>`).join("")}</ul>` : "" }
function rateParts(p, l) {
  const n = p.app, s = Math.max(n - (p.sub || 0) * 0.6, 1), d = x => (x || 0) / n, row = (DB.tables[l] || []).find(r => r.id === p.tid), def = 1.35 - (row && row.gp ? row.ga / row.gp : 1.35);
  return p.pos === "G" ? [["Saves", 0.15 * d(p.sv)], ["Goals conceded", -0.45 * (d(p.gc) - 1.35)], ["Red cards", -d(p.rc)], ["Own goals", -0.6 * d(p.og)]]
    : [["Goals", 1.3 * d(p.g)], ["Assists", 0.9 * d(p.a)], ["Shots on target", 0.2 * d(p.sot)], ["Other shots", 0.05 * d(p.sh - p.sot)], ["Fouls won", 0.08 * d(p.fs)], ["Fouls committed", -0.06 * d(p.fc)], ["Yellow cards", -0.25 * d(p.yc)], ["Red cards", -1.2 * d(p.rc)], ["Own goals", -0.6 * d(p.og)], ["Team defence", (p.pos === "D" ? 0.7 : p.pos === "M" ? 0.35 : 0.15) * def]].map(x => [x[0], x[1] * s / (s + 4)]).concat([]).map(x => x);
}
function xRating(pid) {
  const p = findP(pid); if (!p) return "";
  const l = leagueOf(p), r = pRating(p, l), parts = rateParts(p, l).filter(x => Math.abs(x[1]) >= 0.005).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const pos = { G: "goalkeepers", D: "defenders", M: "midfielders", F: "forwards" }[p.pos] || "players";
  return `<h3>Why ${esc(p.n)} is rated ${r.toFixed(1)}</h3><p>Kickwise rates every player from this season's ${esc(NAME[l])} stats, per appearance, then compares them with other ${pos} in the same league, where 6.6 is average. ${p.app} appearance${p.app === 1 ? "" : "s"}${p.sub ? ` (${p.sub} off the bench)` : ""}; fewer starts pull a rating toward average.</p><table class="xt">${parts.map(([k, v]) => xRow(k, (v >= 0 ? "+" : "") + v.toFixed(2), v >= 0 ? "lifts" : "lowers")).join("")}</table><p class="note">Points per appearance before comparing with other ${pos}. ESPN's free data has no passing or tackling numbers, so creative and defensive work off the ball is only partly captured.</p>`;
}
function xForecast(id, lab, v) {
  const S = sims[league], r = S && S.res.find(x => x.id === id), row = (DB.tables[league] || []).find(x => x.id === id), rt = rating(id, league);
  if (!r) return "";
  return `<h3>Why ${pct(+v)}: ${esc(tname(id))}, ${esc(lab)}</h3><p>Kickwise played out the remaining ${S.n} matches 10,000 times. In each run every game is decided by the same model that gives match probabilities, and each team's strength is nudged at random because ratings are never certain. ${esc(tname(id))} finished ${esc(lab.toLowerCase())} in ${pct(+v)} of those seasons.</p><table class="xt">${xRow("Points now", row ? row.pts : "–")}${xRow("Projected final points", r.pts.toFixed(1))}${xRow("Expected scored per game", rt.gf.toFixed(2))}${xRow("Expected conceded per game", rt.ga.toFixed(2))}</table>`;
}
function explainOpen(code) {
  const a = code.split(":").map(decodeURIComponent), t = a[0];
  const m = a[1] && DB.matches.find(x => x.id === a[1]);
  let h = "";
  try {
    if (t === "r" && m) h = xResult(m, +a[2]);
    else if (t === "g" && m) h = xGoals(m, a[2]);
    else if (t === "x" && m) h = xMore(m, a[2]);
    else if (t === "s" && m) h = xScore(m, +a[2], +a[3]);
    else if (t === "pk") h = xPick(m, a[2], a[3], a[4]);
    else if (t === "pr") h = xRating(a[1]);
    else if (t === "f") h = xForecast(a[1], a[2], a[3]);
    else if (t === "sc" && m) h = xScorer(m, a[2], a[3]);
  } catch (e) { h = "" }
  if (!h) return;
  const d = $("tip"); d.innerHTML = `<button class="x" type="button" data-tipclose aria-label="Close">×</button><div class="xb">${playw(h)}<p class="note xfoot">18+. Estimates, not guarantees.</p></div>`;
  if (!d.open) d.showModal(); d.scrollTop = 0;
}

/* ---------- learning over time (Model tab) ---------- */
function learnBlock() {
  const B = DB.bt, BM = B.byMonth || [], H = DB.hist || [], T = DB.tune || [];
  let h = `<h2 class="sec">Learning every day</h2><p class="note" style="max-width:75ch">Every morning Kickwise downloads the latest results, re-learns every team's ratings from ${(B.total || 0).toLocaleString("en-GB")}+ games and re-runs its accuracy test. Once a week it also tries small changes to its own settings on the last 12 months of games and keeps a change only if it predicts better.</p>`;
  if (BM.length >= 3) {
    const W = 640, Hh = 180, pad = 28, xs = i => pad + i * (W - 2 * pad) / (BM.length - 1), lo = 0.44, hi = 0.62, ys = v => Hh - 20 - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo) * (Hh - 40);
    const roll = BM.map((r, i) => { const w = BM.slice(Math.max(0, i - 2), i + 1); const n = w.reduce((a, x) => a + x[1], 0); return w.reduce((a, x) => a + x[2] * x[1], 0) / n });
    const line = arr => arr.map((v, i) => `${i ? "L" : "M"}${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join("");
    const yr = BM.map((r, i) => [r[0], i]).filter(([k]) => k.endsWith("-08"));
    h += `<div class="panel"><div class="ph2">Right result, month by month <small>walk-forward test</small></div><svg viewBox="0 0 ${W} ${Hh}" class="lchart" role="img" aria-label="Monthly accuracy chart">${[0.45, 0.5, 0.55, 0.6].map(v => `<line x1="${pad}" x2="${W - pad}" y1="${ys(v)}" y2="${ys(v)}" class="gl"/><text x="2" y="${ys(v) + 4}" class="gt">${Math.round(v * 100)}%</text>`).join("")}${yr.map(([k, i]) => `<text x="${xs(i)}" y="${Hh - 4}" class="gt" text-anchor="middle">${k.slice(0, 4)}</text>`).join("")}<path d="${line(BM.map(r => r[2]))}" class="lraw"/><path d="${line(roll)}" class="lroll"/></svg><p class="note" style="margin:6px 0 0">Thin line: each month. Gold line: 3-month average. Monthly numbers swing because a month has only a few hundred games.</p></div>`;
  }
  if (H.length) h += `<div class="scroll"><table><thead><tr><th style="text-align:left">Day</th><th>Games learned from</th><th>This season right</th><th>Log loss</th></tr></thead><tbody>${H.slice(-10).reverse().map(e => `<tr><td class="tn">${esc(e.d)}</td><td>${e.games.toLocaleString("en-GB")}</td><td>${pct(e.acc)}</td><td>${e.ll.toFixed(3)}</td></tr>`).join("")}</tbody></table></div>`;
  if (T.length) h += `<h3>Weekly self-tune</h3>` + T.slice(-6).reverse().map(t => `<p class="note"><b>${esc(t.d)}:</b> ${t.change ? `kept <b>${esc(t.change)}</b>, log loss ${t.before.ll.toFixed(4)} → ${t.after.ll.toFixed(4)}, right ${(t.before.acc * 100).toFixed(1)}% → ${(t.after.acc * 100).toFixed(1)}%` : `tried ${t.tried} changes on ${t.n.toLocaleString("en-GB")} games, none beat the current settings (log loss ${t.before.ll.toFixed(4)}), so nothing changed`}.</p>`).join("");
  else h += `<p class="note">The first weekly self-tune runs on Sunday.</p>`;
  return h;
}
/* ---------- public track record: every walk-forward prediction and how it turned out ---------- */
const tr = { c: "", s: "", conf: 0, n: 100 };
function trRows() {
  const L = (DB.bt && DB.bt.tlog) || [];
  return L.map(r => { const p = [r[5], r[6], r[7]].map(v => v / 1000), k = p.indexOf(Math.max(...p)), y = r[8] > r[9] ? 0 : r[8] === r[9] ? 1 : 2; return { id: r[0], c: r[1], d: r[2], h: r[3], a: r[4], p, k, y, hs: r[8], as: r[9], ok: k === y, season: +r[2].slice(5, 7) >= 7 ? +r[2].slice(0, 4) : +r[2].slice(0, 4) - 1 } });
}
function trSummary(R) { const n = R.length, ok = R.filter(r => r.ok).length, c6 = R.filter(r => r.p[r.k] >= 0.6), ok6 = c6.filter(r => r.ok).length; return { n, ok, c6: c6.length, ok6 } }
function trackBlock() {
  const R = trRows(); if (!R.length) return "";
  const cur = Math.max(...R.map(r => r.season)), S = trSummary(R.filter(r => r.season === cur));
  return `<div class="panel trb"><div class="ph2">Track record <small>every prediction, published</small></div><div class="kpi"><div><b>${S.n.toLocaleString("en-GB")}</b><span>Predictions this season, each made before kickoff using only earlier results</span></div><div><b>${pct(S.ok / S.n)}</b><span>Most likely result was right</span></div><div><b>${S.c6 ? pct(S.ok6 / S.c6) : "–"}</b><span>Right when the favourite was 60%+ (${S.c6.toLocaleString("en-GB")} games)</span></div></div><button type="button" class="star" data-track>See every prediction →</button></div>`;
}
function trackSheet() {
  openId = null;
  const all = trRows(), seasons = [...new Set(all.map(r => r.season))].sort((a, b) => b - a);
  if (!tr.s) tr.s = String(seasons[0] || "");
  const R = all.filter(r => (!tr.c || r.c === tr.c) && (!tr.s || r.season === +tr.s) && r.p[r.k] >= tr.conf).reverse(), S = trSummary(R);
  const lab = r => r.k === 1 ? "Draw" : esc(tname(r.k === 0 ? r.h : r.a)) + " win";
  const sel = (id, opts, v) => `<select id="${id}" class="trsel">${opts.map(([k, l]) => `<option value="${k}"${String(v) === String(k) ? " selected" : ""}>${l}</option>`).join("")}</select>`;
  $("sheet").innerHTML = `<div class="sh"><button class="x" type="button" data-close aria-label="Close">×</button><div class="meta">Track record</div></div><div class="sb">
<p class="note" style="margin-top:0">Every match Kickwise predicted in the competitions it shows. Each prediction was made the week before using only results up to then (the same test as the Model tab), and none are removed afterwards.</p>
<div class="ctl">${sel("trc", [["", "All competitions"], ...TF.COMPS], tr.c)}${sel("trs", seasons.map(y => [y, `${y}-${String(y + 1).slice(2)}`]), tr.s)}${sel("trf", [[0, "All predictions"], [0.5, "Favourite 50%+"], [0.6, "Favourite 60%+"], [0.7, "Favourite 70%+"]], tr.conf)}</div>
<div class="kpi"><div><b>${S.n.toLocaleString("en-GB")}</b><span>Predictions</span></div><div><b>${S.n ? pct(S.ok / S.n) : "–"}</b><span>Right</span></div><div><b>${S.n - S.ok}</b><span>Wrong</span></div></div>
<div class="trl">${R.slice(0, tr.n).map(r => `<div class="trr ${r.ok ? "ok" : "no"}"><span class="trd">${esc(sdfmt.format(new Date(r.d)))}</span><span class="trm"><b>${esc(tname(r.h))} ${r.hs}–${r.as} ${esc(tname(r.a))}</b><small>${esc(NAME[r.c])} · said ${lab(r)} ${pct(r.p[r.k])} (H ${pct(r.p[0])} D ${pct(r.p[1])} A ${pct(r.p[2])})</small></span><span class="tri">${r.ok ? "✓" : "✗"}</span></div>`).join("") || `<p class="empty">No predictions match.</p>`}</div>
${R.length > tr.n ? `<button type="button" class="star" data-trmore>Show more (${(R.length - tr.n).toLocaleString("en-GB")} left)</button>` : ""}</div>`;
  if (!$("sheet").open) $("sheet").showModal();
}
/* ---------- favourite-team alerts: kickoff and goals, while Kickwise is open or running in the background ---------- */
let alertsOn = store.get("tf-alerts") === "1";
const alertSeen = {};
async function alertToggle() {
  if (alertsOn) { alertsOn = false; store.set("tf-alerts", "0"); lastView = ""; render(); return }
  if (!("Notification" in window)) { alert("This browser can't show notifications."); return }
  const p = await Notification.requestPermission();
  alertsOn = p === "granted"; store.set("tf-alerts", alertsOn ? "1" : "0"); lastView = ""; render();
  if (alertsOn) notify("Kickwise alerts are on", "You'll get kickoff and goal alerts for your favourite teams while Kickwise is open or in the background.");
}
async function notify(title, body, tag) {
  try { const r = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (r) return r.showNotification(title, { body, tag, icon: "icon-192.png", badge: "icon-192.png" }); new Notification(title, { body, tag, icon: "icon-192.png" }) } catch (e) { }
}
function alertCheck(m, before) {
  if (!alertsOn || !(isFav(m.h) || isFav(m.a))) return;
  const key = m.id, prev = alertSeen[key] || before;
  if (prev && prev.s === "pre" && m.s === "in") notify(`Kick-off: ${tname(m.h)} vs ${tname(m.a)}`, `${NAME[m.c]} · Kickwise: ${tname(m.h)} ${pct(pred(m).p[0])}, draw ${pct(pred(m).p[1])}, ${tname(m.a)} ${pct(pred(m).p[2])}`, key + "ko");
  if (prev && (m.hs > (prev.hs || 0) || m.as > (prev.as || 0)) && m.s !== "pre") { const who = m.hs > (prev.hs || 0) ? m.h : m.a; notify(`⚽ Goal for ${tname(who)}! ${tname(m.h)} ${m.hs}–${m.as} ${tname(m.a)}`, `${m.clk || ""} · ${NAME[m.c]}${m.s === "in" && canPredict(m) ? ` · Win chances now: ${pct(pred(m).p[0])} / ${pct(pred(m).p[1])} / ${pct(pred(m).p[2])}` : ""}`, key + "g" + m.hs + "-" + m.as) }
  if (prev && prev.s === "in" && m.s === "post") notify(`Full time: ${tname(m.h)} ${m.hs}–${m.as} ${tname(m.a)}`, NAME[m.c], key + "ft");
  alertSeen[key] = { s: m.s, hs: m.hs, as: m.as };
}
// light poll: only the current scoreboard of competitions where a favourite team plays soon or now
async function alertPoll() {
  if (!live || !DB) return;
  const now = Date.now(), F = DB.matches.filter(m => (isFav(m.h) || isFav(m.a)) && (m.s === "in" || (m.s === "pre" && +new Date(m.t) - now < 15 * 6e4 && +new Date(m.t) - now > -3 * 36e5)));
  if (!F.length) return;
  const comps = [...new Set(F.map(m => m.c))]; let changed = false;
  for (const c of comps) { try { const j = await getJ(S + c + "/scoreboard"); for (const n of TF.normScoreboard(j, c, DB.teams)) { const o = DB.matches.find(x => x.id === n.id); if (!o) continue; const before = { s: o.s, hs: o.hs, as: o.as }; if (o.s !== n.s || o.hs !== n.hs || o.as !== n.as || o.clk !== n.clk) { Object.assign(o, { s: n.s, hs: n.hs, as: n.as, clk: n.clk, det: n.det, done: n.done }); changed = true } alertCheck(o, before) } } catch (e) { } }
  if (changed) { predCache.clear(); render(); if (openId && $("sheet").open) liveCentreTick(true) }
}
setInterval(alertPoll, 60000);
/* ---------- live match centre: the open match sheet refreshes every 45 s while the game is live ---------- */
let lcBusy = false;
async function liveCentreTick(force) {
  if (lcBusy || !openId || !$("sheet").open || !live) return; const m = openM(); if (!m || (m.s !== "in" && !force)) return;
  lcBusy = true;
  try {
    const sc = $("sheet").scrollTop; delete sumCache[m.id];
    const before = { s: m.s, hs: m.hs, as: m.as };
    const j = await getJ(S + m.c + "/scoreboard").catch(() => null);
    if (j) for (const n of TF.normScoreboard(j, m.c, DB.teams)) if (n.id === m.id) { Object.assign(m, { s: n.s, hs: n.hs, as: n.as, clk: n.clk, det: n.det, done: n.done }); predCache.clear() }
    alertCheck(m, before);
    if (openId === m.id) { await sheet(m.id); $("sheet").scrollTop = sc }
  } finally { lcBusy = false }
}
setInterval(() => liveCentreTick(false), 45000);

// lineup day: once confirmed lineups are in, re-check the pick and flag it if it changed
function lineupRecheck(m, k0) {
  predCache.clear(); pickCache.clear();
  const k1 = pickOf(m), was = k0.p >= 0.55, now = k1.p >= 0.55;
  const lab = k => k.k === 1 ? "Draw" : tname(k.k === 0 ? m.h : m.a);
  let msg = "";
  if (was && (!now || k1.k !== k0.k)) msg = now ? `pick changed: ${lab(k0)} → ${lab(k1)} ${pct(k1.p)}` : `pick dropped: ${lab(k0)} now ${pct(k1.p)}, below the 55% bar`;
  else if (!was && now) msg = `new pick: ${lab(k1)} ${pct(k1.p)}`;
  else if (now && Math.abs(k1.p - k0.p) >= 0.03) msg = `${lab(k1)} ${k1.p > k0.p ? "up" : "down"} ${pct(k0.p)} → ${pct(k1.p)}`;
  m.lchg = { msg: msg || "pick confirmed", changed: !!msg, from: k0.p, to: k1.p };
  if (msg && alertsOn && (isFav(m.h) || isFav(m.a) || was || now)) notify(`Lineups in: ${tname(m.h)} vs ${tname(m.a)}`, msg[0].toUpperCase() + msg.slice(1), m.id + "lu");
}
/* ---------- match events: timing, goal types, discipline, availability ---------- */
const pName = pid => { const p = findP(pid); return p ? p.n : (DB.pn && DB.pn[pid]) || "Unknown player" };
function teamEvents(id) { const out = []; for (const m of DB.matches) { if (m.s !== "post" || (m.h !== id && m.a !== id)) continue; const x = DB.ev && DB.ev[m.id]; if (x) out.push({ m, side: m.h === id ? 0 : 1, x }) } return out }
const GK = { n: "Open play", h: "Header", c: "From a corner", s: "Other set piece", f: "Direct free kick", p: "Penalty", b: "Counter-attack", o: "Own goal" };
function timing(id) {
  const E = teamEvents(id), bf = [0, 0, 0, 0, 0, 0], ba = [0, 0, 0, 0, 0, 0], kf = {}, ka = {}; let yc = 0, rc = 0, ycA = 0;
  for (const { side, x } of E) { for (const [mn, s, k] of x.g) { const b = Math.min(5, Math.floor(Math.max(0, mn - 1) / 15)); if (s === side) { bf[b]++; kf[k] = (kf[k] || 0) + 1 } else { ba[b]++; ka[k] = (ka[k] || 0) + 1 } }
    yc += x.y.filter(e => e[1] === side).length; rc += x.r.filter(e => e[1] === side).length; ycA += x.y.filter(e => e[1] !== side).length }
  return { n: E.length, bf, ba, kf, ka, yc, rc, ycA };
}
function leagueCards(l) { let n = 0, y = 0, r = 0; for (const m of DB.matches) { if (m.c !== l || m.s !== "post") continue; const x = DB.ev && DB.ev[m.id]; if (!x) continue; n++; y += x.y.length; r += x.r.length } return n ? { n, y: y / n / 2, r: r / n / 2 } : null }
function bandsChart(t) {
  const lab = ["1–15", "16–30", "31–45", "46–60", "61–75", "76–90+"], mx = Math.max(1, ...t.bf, ...t.ba);
  return `<div class="bands">${lab.map((l, i) => `<div class="bd"><div class="bdb"><i class="f" style="height:${t.bf[i] / mx * 100}%" title="${t.bf[i]} scored"></i><i class="a" style="height:${t.ba[i] / mx * 100}%" title="${t.ba[i]} conceded"></i></div><small>${l}</small><span>${t.bf[i]}–${t.ba[i]}</span></div>`).join("")}</div><div class="legend"><span><i class="h" style="background:var(--home)"></i>Scored</span><span><i style="background:var(--away)"></i>Conceded</span></div>`;
}
function kindsTable(t) {
  const keys = Object.keys(GK).filter(k => t.kf[k] || t.ka[k]); if (!keys.length) return "";
  const sf = Object.values(t.kf).reduce((a, b) => a + b, 0) || 1, sa = Object.values(t.ka).reduce((a, b) => a + b, 0) || 1;
  return `<table class="cmp"><tr><th style="text-align:left">How goals came</th><th>Scored</th><th>Conceded</th></tr>${keys.map(k => `<tr><td>${GK[k]}</td><td>${t.kf[k] || 0} <small style="color:var(--mute)">${pct((t.kf[k] || 0) / sf)}</small></td><td>${t.ka[k] || 0} <small style="color:var(--mute)">${pct((t.ka[k] || 0) / sa)}</small></td></tr>`).join("")}</table><p class="note">This season, all competitions. Set-piece types come from ESPN's live commentary ("following a corner", "set piece"), so a few may be labelled open play.</p>`;
}
// who may be missing: worked out from free match data (ESPN publishes no injury list for football)
function availability(id, m) {
  const out = [], seen = new Set(), add = (pid, why, sev) => { if (!pid || seen.has(pid)) return; seen.add(pid); out.push({ pid, n: pName(pid), why, sev }) };
  const E = teamEvents(id), last = E[E.length - 1];
  if (last) { const opp = tname(last.side === 0 ? last.m.a : last.m.h), when = sdfmt.format(new Date(last.m.t));
    for (const [, s, pid] of last.x.r) if (s === last.side) add(pid, `Sent off against ${opp} (${when}), likely suspended`, 2);
    for (const [mn, s, pid] of last.x.i) if (s === last.side) add(pid, `Went off injured against ${opp} (${when}, ${mn}')`, 2) }
  const L = (DB.lu5 && DB.lu5[id]) || [];
  if (L.length >= 5) { const cnt = {}; for (const [, , xi] of L) for (const p of xi) cnt[p] = (cnt[p] || 0) + 1; const last2 = new Set(L.slice(-2).flatMap(x => x[2]));
    for (const [p, c] of Object.entries(cnt)) if (c >= Math.ceil(L.length * 0.6) && !last2.has(p)) add(p, `Regular starter (${c} of the last ${L.length}) but not in the last 2 line-ups`, 1) }
  if (m && TF.DOM.includes(m.c) && m.c !== "fra.1") for (const p of (DB.players[m.c] || []).filter(p => p.tid === id && p.yc === 4)) add(p.id, `On 4 yellow cards: one more means a ban`, 0);
  for (const p of Object.values(DB.players).flat().filter(p => p.tid === id && p.inj)) add(p.id, `Listed: ${p.inj}`, 2);
  return out.sort((a, b) => b.sev - a.sev);
}
function availBlock(m) {
  const H = availability(m.h, m), A = availability(m.a, m);
  const row = (id, L) => { const A = L.filter(x => x.sev > 0), Y = L.filter(x => x.sev === 0); return `<p class="note"><b>${esc(tname(id))}:</b> ${A.length ? A.map(x => `${esc(x.n)} <small class="sev s${x.sev}">${esc(x.why)}</small>`).join("; ") : "no absences flagged"}${Y.length ? `<br><small class="sev s1">Card watch (one more yellow means a ban): ${Y.map(x => esc(x.n)).join(", ")}</small>` : ""}</p>` };
  return `<h3>Team news</h3>${row(m.h, H)}${row(m.a, A)}<p class="note">ESPN's free data has no injury list for football, so Kickwise works this out from the last games: players sent off, players who went off injured, and regular starters missing from recent line-ups. It's shown for information; the model only adjusts once confirmed line-ups are out.</p>`;
}
/* ---------- likeliest scorers and top-rated player ---------- */
function scorers(m) {
  const p = pred(m), lu = sumCache[m.id] && sumCache[m.id].lu, res = [];
  const live = m.s === "in", ev = live && sumCache[m.id] && sumCache[m.id].ev || [];
  // live: only the goals still to come count (p.lh/p.la include goals already scored)
  for (const [side, id, lam] of [[0, m.h, live ? Math.max(0, p.lh - (+m.hs || 0)) : p.lh], [1, m.a, live ? Math.max(0, p.la - (+m.as || 0)) : p.la]]) {
    const out = new Set(availability(id, m).filter(x => x.sev >= 2).map(x => x.pid));
    const xi = lu && lu.length === 2 ? new Set(lu.find(t => t.side === side)?.xi.map(q => q[4]).filter(Boolean) || []) : null;
    const P = Object.values(DB.players).flat().filter(q => q.tid === id && q.pos !== "G" && q.app);
    const k = P.length || 1, tot = P.reduce((s, q) => s + q.g, 0);
    for (const q of P) { if (out.has(q.id)) continue; let share = (q.g + 0.15 * (q.app / 10)) / (tot + 0.15 * k); let mins = q.app ? Math.max(0.15, 1 - (q.sub || 0) / q.app * 0.7) : 0.5; if (xi) mins = xi.has(q.id) ? 0.9 : 0.2;
      const sc = ev.filter(e => /goal|penalty - scored/i.test(e[1]) && !/own|disallow|miss|saved/i.test(e[1]) && e[2] === side && e[3].split(", ")[0] === q.n).length;
      res.push({ q, side, sc, p: 1 - Math.exp(-lam * 0.97 * share * mins / 0.75) }) }
  }
  return res.sort((a, b) => b.p - a.p);
}
function watchBlock(m) {
  if (!canPredict(m) || m.done) return "";
  const S = scorers(m); if (!S.length) return "";
  const top = side => S.filter(x => x.side === side).slice(0, 3);
  const best = Object.values(DB.players).flat().filter(q => (q.tid === m.h || q.tid === m.a) && q.app >= 5 && !availability(q.tid, m).some(x => x.pid === q.id && x.sev >= 2)).map(q => ({ q, r: pRating(q) })).sort((a, b) => b.r - a.r)[0];
  const li = x => `<div class="scr">${pPhoto(x.q)}<span><b>${esc(x.q.n)}</b><small>${esc(x.q.pos)} · ${x.q.g} goal${x.q.g === 1 ? "" : "s"} in ${x.q.app} games${x.sc ? ` · <span style="color:var(--home)">scored today${x.sc > 1 ? " ×" + x.sc : ""}</span>` : ""}</small></span><b class="scp"${xa("sc", m.id, x.q.id, x.p.toFixed(3))}>${pct(x.p)}</b></div>`, live = m.s === "in", lbl = live ? "likeliest to score from here" : "likeliest scorers", none = `<p class="note">No squad stats for this team (ESPN only lists squads for the leagues Kickwise covers).</p>`;
  return `<h3>Players to watch</h3><div class="scg"><div><p class="note" style="margin:0 0 6px"><b>${esc(tname(m.h))}</b> ${lbl}</p>${top(0).map(li).join("") || none}</div><div><p class="note" style="margin:0 0 6px"><b>${esc(tname(m.a))}</b> ${lbl}</p>${top(1).map(li).join("") || none}</div></div>${best ? `<p class="note">Highest Kickwise rating on the pitch: <b>${esc(best.q.n)}</b> (${esc(tname(best.q.tid))}) ${rBadge(best.r, best.q.id)}</p>` : ""}`;
}
function xScorer(m, pid, pv) {
  const q = findP(pid), p = pred(m), side = q && q.tid === m.h ? 0 : 1, live = m.s === "in", lam = live ? Math.max(0, side ? p.la - (+m.as || 0) : p.lh - (+m.hs || 0)) : side ? p.la : p.lh;
  if (!q) return "";
  return `<h3>Why ${pct(+pv)} for ${esc(q.n)} to score</h3><p>${esc(tname(q.tid))} are expected to score ${lam.toFixed(2)} ${live ? "more goals in the time left" : "goals"}. ${esc(q.n)} has ${q.g} of the team's league goals this season in ${q.app} appearances${q.sub ? ` (${q.sub} off the bench)` : ""}, so Kickwise gives him that share of the expected goals, scaled by how many minutes he usually plays${sumCache[m.id] && sumCache[m.id].lu ? " and whether he's in today's starting line-up" : ""}.</p><p>The chance of at least one goal is then 1 − e<sup>−(his expected goals)</sup>. Players flagged as sent off or injured are left out.</p><p class="note">Not back-tested yet: treat it as a guide.</p>`;
}
/* ---------- what if a key player is out ---------- */
const whatIf = {};
function regulars(id) { const H = DB.xi && DB.xi[id]; if (!H || H.length < 6) return []; const cnt = {}; for (const x of H) for (const p of x) cnt[p] = (cnt[p] || 0) + 1; return Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 11).map(([p, c]) => ({ p, w: c / H.length })) }
function whatIfBlock(m) {
  if (!canPredict(m) || m.s !== "pre") return "";
  const RH = regulars(m.h), RA = regulars(m.a); if (!RH.length && !RA.length) return "";
  const W = whatIf[m.id] || (whatIf[m.id] = new Set());
  const miss = R => R.filter(r => W.has(r.p)).reduce((s, r) => s + r.w, 0);
  const base = TF.predict(M, m, { blend: false, elo: ELO[m.id] }).p, lx0 = m.lx || [0, 0];
  const alt = W.size ? TF.predict(M, Object.assign({}, m, { lx: [lx0[0] + miss(RH), lx0[1] + miss(RA)] }), { blend: false, elo: ELO[m.id] }).p : base;
  const chips = (id, R) => `<p class="note" style="margin:10px 0 4px"><b>${esc(tname(id))}</b> usual starters</p><div class="wic">${R.map(r => `<button type="button" class="wi" data-wi="${esc(m.id)}|${esc(r.p)}" aria-pressed="${W.has(r.p)}">${esc(pName(r.p))}</button>`).join("")}</div>`;
  const d = i => { const v = alt[i] - base[i]; return Math.abs(v) < 0.005 ? "" : ` <small class="${v > 0 ? "up" : "dn"}">${v > 0 ? "+" : "−"}${Math.round(Math.abs(v) * 100)}</small>` };
  return `<h3>What if…</h3><p class="note" style="margin-top:0">Tap players to take them out and see how the model's chances move.</p><div class="prob wires"><div><b style="color:var(--home)">${pct(alt[0])}</b>${d(0)}<span>${esc(tname(m.h))}</span></div><div><b>${pct(alt[1])}</b>${d(1)}<span>Draw</span></div><div><b style="color:var(--away)">${pct(alt[2])}</b>${d(2)}<span>${esc(tname(m.a))}</span></div></div>${chips(m.h, RH)}${chips(m.a, RA)}<p class="note">Uses the model's tested line-up effect: each missing regular starter lowers a team's expected goals a little, weighted by how often he starts. It's an average effect, so a star player may matter more than this shows. Bookmaker prices aren't included here.</p>`;
}
/* ---------- season simulator: choose results, see the table change ---------- */
const simFix = {};
function simFixtures(l) {
  const tb = DB.tables[l], dom = TF.DOM.includes(l), maxG = dom ? 2 * (tb.length - 1) : 8, cnt = {}; for (const r of tb) cnt[r.id] = r.gp;
  const ids = new Set(tb.map(r => r.id)), fx = [];
  for (const m of leagueMatches(l)) if (m.s !== "post" && ids.has(m.h) && ids.has(m.a) && !/postp|canc/i.test(m.det) && cnt[m.h] < maxG && cnt[m.a] < maxG) { fx.push(m); cnt[m.h]++; cnt[m.a]++ }
  return fx;
}
function vSimulator(tab) {
  const l = league, F = simFix[l] || (simFix[l] = {}), fx = simFixtures(l), key = "c:" + l + ":" + JSON.stringify(F);
  if (!sims[key]) { simCustom(l, key, fx.map(m => { const f = F[m.id]; return Object.assign({}, m, { s: "pre", fix: f === "H" ? [1, 0] : f === "D" ? [1, 1] : f === "A" ? [0, 1] : null }) })) }
  const S = sims[key], B = sims[league];
  let h = `<p class="note" style="margin-top:0">Pick results for upcoming games and Kickwise replays the rest of the season 10,000 times with your results locked in. ${Object.keys(F).length ? `<button type="button" class="tlink" data-simreset>Clear my ${Object.keys(F).length} result${Object.keys(F).length === 1 ? "" : "s"}</button>` : ""}</p>`;
  if (S) { const rows = S.res.map((r, i) => ({ ...r, row: tab[i] })).sort((a, b) => b.pts - a.pts || b.gd - a.gd), zs = S.zones.slice(0, 3);
    h += `<div class="scroll"><table class="fc"><thead><tr><th style="text-align:left">Team</th><th>Proj. pts</th><th>${S.dom ? "Champion" : "Top spot"}</th>${zs.map(z => `<th>${esc(z.n)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => { const b = B && B.res.find(x => x.id === r.id), dv = b ? r.pos[0] - b.pos[0] : 0; return `<tr><td class="tn">${tlink(r.id)}</td><td class="pts">${r.pts.toFixed(1)}</td>${heat(r.pos[0], "var(--acc)")}${zs.map(z => heat(z.ranks.reduce((s, k) => s + (r.pos[k - 1] || 0), 0), z.c || "#3ddc97")).join("")}</tr>` }).join("")}</tbody></table></div>` }
  else h += `<p class="empty">Simulating…</p>`;
  const byDay = {}; for (const m of fx.slice(0, 60)) (byDay[dkey(new Date(m.t))] ??= []).push(m);
  h += `<h3>Upcoming games</h3>` + Object.values(byDay).map(G => `<div class="day">${esc(dayLabel(new Date(G[0].t)))}</div>` + G.map(m => { const p = pred(m).p; return `<div class="simr"><span class="simt">${esc(tname(m.h))} <small>vs</small> ${esc(tname(m.a))}</span><div class="simb">${["H", "D", "A"].map((k, i) => `<button type="button" data-simfix="${esc(m.id)}|${k}" aria-pressed="${F[m.id] === k}">${k === "H" ? "Home" : k === "D" ? "Draw" : "Away"}<small>${pct(p[i])}</small></button>`).join("")}</div></div>` }).join("")).join("");
  return h;
}
function simCustom(l, key, fx) {
  if (simPend[key]) return; simPend[key] = 1;
  try {
    if (!simW && !simDead) runSimAsync(l);
    const tb = DB.tables[l]; sims["_" + key] = { n: fx.length, zones: zones(tb), dom: TF.DOM.includes(l) };
    simPost(key, tb, fx);
  } catch (e) { delete simPend[key] }
}
/* ---------- trends: points against expected points, team and player ---------- */
function trendChart(id) {
  const T = (DB.bt && DB.bt.tlog) || [], now = new Date(), y0 = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1, from = `${y0}-07-01`;
  const R = T.filter(r => r[2] >= from && (r[3] === id || r[4] === id) && TF.DOM.includes(r[1]));
  if (R.length < 4) return "";
  let pts = 0, xp = 0; const A = [], X = [];
  for (const r of R) { const home = r[3] === id, p = [r[5], r[6], r[7]].map(v => v / 1000), me = home ? r[8] : r[9], op = home ? r[9] : r[8]; pts += me > op ? 3 : me === op ? 1 : 0; xp += 3 * (home ? p[0] : p[2]) + p[1]; A.push(pts); X.push(xp) }
  const W = 640, H = 170, pad = 26, mx = Math.max(...A, ...X, 3), xs = i => pad + i * (W - 2 * pad) / Math.max(1, A.length - 1), ys = v => H - 18 - v / mx * (H - 34);
  const line = arr => arr.map((v, i) => `${i ? "L" : "M"}${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join("");
  const diff = pts - xp;
  return `<h3>Points vs expected</h3><svg viewBox="0 0 ${W} ${H}" class="lchart" role="img" aria-label="Points against expected points"><line x1="${pad}" x2="${W - pad}" y1="${ys(0)}" y2="${ys(0)}" class="gl"/><path d="${line(X)}" class="lraw" style="stroke-dasharray:5 4;opacity:1"/><path d="${line(A)}" class="lroll"/><text x="${xs(A.length - 1) - 4}" y="${ys(pts) - 6}" class="gt" text-anchor="end">${pts} pts</text></svg><p class="note">Gold: actual league points. Dashed: points the model expected from its pre-match chances (${xp.toFixed(1)}). ${esc(tname(id))} are ${Math.abs(diff) < 2 ? "right on" : diff > 0 ? `${diff.toFixed(1)} points ahead of` : `${(-diff).toFixed(1)} points behind`} what their games suggested${Math.abs(diff) >= 4 ? diff > 0 ? ", so some luck or finishing may fade" : ", so results may pick up" : ""}.</p>`;
}
function playerSheet(pid) {
  const q = findP(pid); if (!q) return; openId = null;
  const l = leagueOf(q), r = pRating(q, l), G = [];
  for (const m of DB.matches) { const x = DB.ev && DB.ev[m.id]; if (!x) continue; for (const g of x.g) if (g[3] === pid && g[2] !== "o") G.push({ m, mn: g[0], k: g[2] }) }
  const Y = []; for (const m of DB.matches) { const x = DB.ev && DB.ev[m.id]; if (!x) continue; for (const e of x.y) if (e[2] === pid) Y.push(m); for (const e of x.r) if (e[2] === pid) Y.push(m) }
  const byK = {}; for (const g of G) byK[g.k] = (byK[g.k] || 0) + 1;
  $("sheet").innerHTML = `<div class="sh"><button class="x" type="button" data-close aria-label="Close">×</button><div class="vs" style="grid-template-columns:1fr"><div class="side">${pPhoto(q, true)}<span style="font-size:20px">${esc(q.n)} ${rBadge(r, q.id)}</span></div></div><div class="meta">${esc(tname(q.tid))} · ${esc(q.pos)}${q.age ? " · " + q.age : ""}${q.nat ? " · " + esc(q.nat) : ""}</div></div><div class="sb">
<div class="kv"><div><b>${q.app}</b><span>League apps${q.sub ? ` (${q.sub} as sub)` : ""}</span></div><div><b>${q.g}</b><span>Goals</span></div><div><b>${q.a}</b><span>Assists</span></div><div><b>${q.sot}/${q.sh}</b><span>Shots on target / shots</span></div><div><b>${q.yc}</b><span>Yellow cards</span></div><div><b>${q.rc}</b><span>Red cards</span></div></div>
${G.length ? `<h3>Goals this season, all competitions</h3><p class="note">${Object.entries(byK).map(([k, v]) => `${GK[k] || k}: ${v}`).join(" · ")}</p>${G.slice().reverse().map(g => `<div class="ev"><span class="mn">${g.mn}'</span><span>${g.m.h === q.tid ? "vs" : "at"} ${esc(tname(g.m.h === q.tid ? g.m.a : g.m.h))} <small style="color:var(--mute)">· ${esc(sdfmt.format(new Date(g.m.t)))} · ${esc(GK[g.k] || "")}</small></span></div>`).join("")}` : ""}
${xRating(pid)}</div>`;
  if (!$("sheet").open) $("sheet").showModal();
}
/* ---------- weekly round-up ---------- */
function vRoundup() {
  const T = (DB.bt && DB.bt.tlog) || [], now = Date.now(), last = T.length ? +new Date(T[T.length - 1][2]) : now, from = new Date(last - 7 * 864e5).toISOString().slice(0, 10);
  const R = T.filter(r => r[2] > from).map(r => { const p = [r[5], r[6], r[7]].map(v => v / 1000), k = p.indexOf(Math.max(...p)), y = r[8] > r[9] ? 0 : r[8] === r[9] ? 1 : 2; return { r, p, k, y, ok: k === y } });
  const ok = R.filter(x => x.ok).length, conf = R.filter(x => x.p[x.k] >= 0.6), okc = conf.filter(x => x.ok).length;
  const best = R.filter(x => x.ok).sort((a, b) => a.p[a.k] - b.p[b.k])[0], upset = R.filter(x => !x.ok).sort((a, b) => a.p[a.y] - b.p[b.y])[0];
  const lab = (x, k) => k === 1 ? "a draw" : `${esc(tname(k === 0 ? x.r[3] : x.r[4]))} winning`;
  const PL = (DB.plog || []).filter(p => p.res && +new Date(p.t) > last - 7 * 864e5), pw = PL.filter(p => p.res === "won").length;
  let h = `<div class="panel"><div class="ph2">Last week <small>${esc(sdfmt.format(new Date(from)))} – ${esc(sdfmt.format(new Date(last)))}</small></div>`;
  h += R.length ? `<div class="kpi"><div><b>${pct(ok / R.length)}</b><span>Right result in ${R.length} games</span></div><div><b>${conf.length ? pct(okc / conf.length) : "–"}</b><span>When the favourite was 60%+ (${conf.length} games)</span></div><div><b>${PL.length ? `${pw}/${PL.length}` : "–"}</b><span>Logged picks that won</span></div></div>` : `<p class="note">No finished games in the test log yet this week.</p>`;
  if (best) h += `<p class="note"><b>Boldest correct call:</b> ${esc(tname(best.r[3]))} ${best.r[8]}–${best.r[9]} ${esc(tname(best.r[4]))}. Kickwise had ${lab(best, best.k)} at ${pct(best.p[best.k])}, and it happened.</p>`;
  if (upset) h += `<p class="note"><b>Biggest surprise:</b> ${esc(tname(upset.r[3]))} ${upset.r[8]}–${upset.r[9]} ${esc(tname(upset.r[4]))}. The model gave ${lab(upset, upset.y)} only ${pct(upset.p[upset.y])}.</p>`;
  h += `<button type="button" class="star" data-track>Full track record →</button></div>`;
  const up = DB.matches.filter(m => m.s === "pre" && MAIN.has(m.c) && canPredict(m) && +new Date(m.t) > now && +new Date(m.t) < now + 7 * 864e5);
  const str = id => (M.att[id] || 0) - (M.def[id] || 0), big = up.slice().sort((a, b) => str(b.h) + str(b.a) - str(a.h) - str(a.a)).slice(0, 5);
  h += `<h2 class="sec">Biggest games this week</h2>` + (big.map(card).join("") || `<p class="empty">No games in the next 7 days.</p>`);
  const tp = topPickList().slice(0, 5);
  if (tp.length) h += `<h2 class="sec">Strongest picks this week</h2>` + tp.map(x => card(x.m)).join("");
  return h;
}

function previewNumbers(m) {
  const th = timing(m.h), ta = timing(m.a), lc = leagueCards(m.c);
  if (th.n < 3 || ta.n < 3) return "";
  const late = t => t.bf[5] / Math.max(1, t.bf.reduce((a, b) => a + b, 0)), sp = t => ["c", "s", "f", "p", "h"].reduce((s, k) => s + (t.kf[k] || 0), 0) / Math.max(1, Object.values(t.kf).reduce((a, b) => a + b, 0)), spA = t => ["c", "s", "f", "p", "h"].reduce((s, k) => s + (t.ka[k] || 0), 0) / Math.max(1, Object.values(t.ka).reduce((a, b) => a + b, 0));
  return `<h3>Goal timing and set pieces</h3><div class="scroll"><table class="cmp"><tr><th>${esc(tname(m.h))}</th><th></th><th>${esc(tname(m.a))}</th></tr><tr><td>${th.bf.slice(0, 3).reduce((a, b) => a + b, 0)}–${th.ba.slice(0, 3).reduce((a, b) => a + b, 0)}</td><th>First-half goals (for–against)</th><td>${ta.bf.slice(0, 3).reduce((a, b) => a + b, 0)}–${ta.ba.slice(0, 3).reduce((a, b) => a + b, 0)}</td></tr><tr><td>${pct(late(th))}</td><th>Goals after the 75th minute</th><td>${pct(late(ta))}</td></tr><tr><td>${pct(sp(th))}</td><th>Goals from set pieces, penalties or headers</th><td>${pct(sp(ta))}</td></tr><tr><td>${pct(spA(th))}</td><th>Conceded that way</th><td>${pct(spA(ta))}</td></tr><tr><td>${(th.yc / th.n).toFixed(1)}</td><th>Yellow cards per game${lc ? ` (league avg ${lc.y.toFixed(1)})` : ""}</th><td>${(ta.yc / ta.n).toFixed(1)}</td></tr></table></div><p class="note">This season, all competitions. ESPN's free data doesn't name referees, so there's no referee profile; discipline is shown per team instead.</p>`;
}
/* ---------- feedback: bug reports and ideas ---------- */
// where reports go: a Formspree form id (formspree.io/f/<id>); empty = GitHub issue fallback
const FEEDBACK = { formspree: "", repo: "psyh0-code/psyh0-code.github.io" };
let fbKind = "bug";
function fbInfo() {
  return `Page: ${tab()}${tab() === "matches" || tab() === "table" || tab() === "players" ? " / " + league : ""}${openId ? " / match " + openId : ""}\nData: ${DB ? DB.updated : "not loaded"} · ${live ? "live" : "saved copy"}\nScreen: ${innerWidth}x${innerHeight} · ${navigator.userAgent}`;
}
function feedbackSheet() {
  const info = fbInfo(); openId = null;
  const inp = "font:inherit;font-size:16px;padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--card2);color:var(--ink);width:100%;box-sizing:border-box";
  $("sheet").innerHTML = `<div class="sh"><button class="x" type="button" data-close aria-label="Close">×</button><div class="meta">Help make Kickwise better</div></div><div class="sb"><div class="seg" role="group" aria-label="Type" style="margin-bottom:12px"><button type="button" data-fbk="bug" aria-pressed="${fbKind === "bug"}">🐞 Bug</button><button type="button" data-fbk="idea" aria-pressed="${fbKind === "idea"}">💡 Idea</button></div>
<label for="fbmsg" class="note" style="display:block;margin:0 0 6px">${fbKind === "bug" ? "What went wrong? What did you expect to happen?" : "What would make Kickwise better for you?"}</label>
<textarea id="fbmsg" rows="6" maxlength="4000" style="${inp};resize:vertical" placeholder="${fbKind === "bug" ? "e.g. The Picks menu won't open on my laptop" : "e.g. Add a dark-mode widget for my team"}"></textarea>
${FEEDBACK.formspree ? `<label for="fbcontact" class="note" style="display:block;margin:10px 0 6px">Email, if you'd like a reply (optional)</label>
<input id="fbcontact" type="email" autocomplete="email" style="${inp}" placeholder="you@example.com">` : ""}
<details style="margin-top:10px"><summary class="note" style="cursor:pointer">Sent along to help fix bugs (no personal data)</summary><pre id="fbinfo" style="white-space:pre-wrap;font-size:12px;color:var(--mute);margin:6px 0 0">${esc(info)}</pre></details>
<div style="display:flex;gap:8px;margin-top:14px"><button type="button" class="star" id="fbsend" style="background:var(--acc);color:var(--accInk);border-color:var(--acc);flex:1">${FEEDBACK.formspree ? "Send" : "Send on GitHub"}</button></div><p class="note" id="fbstatus" role="status">${FEEDBACK.formspree ? "" : "This opens GitHub with your report filled in. You need a free GitHub account to post it, and reports there are public, so please leave out personal details."}</p></div>`;
  if (!$("sheet").open) $("sheet").showModal();
  $("fbsend").onclick = feedbackSend;
}
async function feedbackSend() {
  const msg = $("fbmsg").value.trim(), contact = ($("fbcontact")?.value || "").trim(), info = $("fbinfo").textContent, st = $("fbstatus");
  if (msg.length < 5) { st.textContent = "Please write a few words first."; $("fbmsg").focus(); return }
  const title = (fbKind === "bug" ? "Bug: " : "Idea: ") + msg.split("\n")[0].slice(0, 70);
  if (FEEDBACK.formspree) {
    $("fbsend").disabled = true; st.textContent = "Sending…";
    try {
      const r = await fetch("https://formspree.io/f/" + FEEDBACK.formspree, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ _subject: "Kickwise " + title, type: fbKind, message: msg, ...(contact ? { email: contact } : {}), info }) });
      if (!r.ok) throw new Error(r.status);
      $("sheet").querySelector(".sb").innerHTML = `<p style="font-size:18px;margin:8px 0">Thanks! 🙌</p><p class="note">Your ${fbKind === "bug" ? "bug report" : "idea"} was sent. ${contact ? "We'll reply by email if we need more details." : ""}</p><button type="button" class="star" data-close>Close</button>`;
      return;
    } catch (e) { $("fbsend").disabled = false; st.textContent = "Couldn't send right now. Check your connection, or send it as a GitHub issue below." }
  }
  const body = `${msg}\n\n---\n${info}`;
  const url = `https://github.com/${FEEDBACK.repo}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  st.innerHTML = `GitHub opened in a new tab. If it didn't, <a href="${url}" target="_blank" rel="noopener">open it here</a>, or <a href="#" id="fbcopy">copy the text</a>.`;
  $("fbcopy").onclick = ev => { ev.preventDefault(); navigator.clipboard?.writeText(title + "\n\n" + body).then(() => { st.textContent = "Copied." }, () => { }) };
  if (!FEEDBACK.formspree) open(url, "_blank", "noopener");
}
/* ---------- pick tracker (logged by the daily job) ---------- */
function vTrack() {
  const L = DB.plog || [], mode = ui.tk || "live", R = L.filter(e => mode === "live" ? !e.bt : e.bt);
  const S = R.filter(e => e.res === "won" || e.res === "lost"), W = S.filter(e => e.res === "won"), P = S.filter(e => e.price);
  const pl = P.reduce((s, e) => s + (e.res === "won" ? e.price - 1 : -1), 0), clv = S.filter(e => e.mk != null && e.cmk != null), beat = clv.filter(e => e.cmk > e.mk);
  const f2 = v => (v < 0 ? "−" : v > 0 ? "+" : "") + Math.abs(v).toFixed(2);
  let h = seg("tk", mode, [["live", "Live log"], ["bt", "This season (tested)"]]);
  if (PLAY) h += `<div class="kpi"><div><b>${S.length ? Math.round(W.length / S.length * 100) + "%" : "–"}</b><span>Picks right (${W.length} of ${S.length} settled)</span></div><div><b>${R.filter(e => !e.res).length}</b><span>Waiting for kick-off or result</span></div></div><p class="note">Every winner pick is logged automatically each morning before kick-off and marked right or wrong after the match. Nothing is edited afterwards.</p>`;
  else {
  h += `<div class="kpi"><div><b>${S.length ? Math.round(W.length / S.length * 100) + "%" : "–"}</b><span>Picks right (${W.length} of ${S.length} settled)</span></div><div><b style="color:${pl >= 0 ? "var(--home)" : "var(--away)"}">${P.length ? f2(pl) : "–"}</b><span>Profit betting 1 unit on each at the best price${mode === "live" ? " when logged" : " at kickoff"}</span></div><div><b>${P.length ? (pl / P.length * 100).toFixed(1) + "%" : "–"}</b><span>Return per bet</span></div>${mode === "live" ? `<div><b>${clv.length ? Math.round(beat.length / clv.length * 100) + "%" : "–"}</b><span>Beat the closing odds (the market moved toward the pick after it was logged)</span></div>` : ""}</div>`;
  h += `<p class="note">${mode === "live" ? "Every winner pick is logged automatically each morning (05:47) before kickoff, with the bookmakers' best price at that moment, and settled after the match. Nothing is edited afterwards. Beating the closing odds more than half the time is the clearest sign of a real edge; below half means the bookmakers knew more." : "The same rules applied to this season's matches, each predicted only from earlier results, at the best closing price. This is the honest track record so far, before live logging started."} Only bet money you can afford to lose.</p>`;
  }
  const open = R.filter(e => !e.res);
  const row = e => { const m = DB.matches.find(x => x.id === e.id) || e, won = e.res === "won", r = e.res === "won" || e.res === "lost";
    const lab = e.k === 1 ? "Draw" : esc(tname(e.k === 0 ? e.h : e.a)) + " to win", mv = e.mk != null && e.cmk != null ? (e.cmk > e.mk ? `<span style="color:var(--home)">▲ odds shortened</span>` : e.cmk < e.mk ? `<span style="color:var(--away)">▼ odds drifted</span>` : "") : "";
    return `<button type="button" class="tp" data-m="${esc(e.id)}"><span class="cm" style="background:${r ? (won ? "var(--home)" : "var(--away)") : "var(--mute)"}"></span><span class="tpl"><b>${lab}</b> <small style="color:var(--mute)">· ${e.type === "safe" ? "safe pick" : "model pick"}</small><small style="display:block">${esc(tname(e.h))} ${e.sc ? e.sc[0] + "–" + e.sc[1] : "vs"} ${esc(tname(e.a))} · ${esc(sdfmt.format(new Date(e.t)))} · model ${pct(e.p)}${!PLAY && e.price ? ` · price ${(+e.price).toFixed(2)}` : ""}${!PLAY && e.cprice && e.cprice !== e.price ? ` → closing ${(+e.cprice).toFixed(2)}` : ""} ${PLAY ? "" : mv}</small></span><span class="tpp" style="font-size:18px;color:${r ? (won ? "var(--home)" : "var(--away)") : "var(--mute)"}">${r ? (won ? (e.price && !PLAY ? f2(e.price - 1) : "Right") : PLAY ? "Wrong" : "−1.00") : e.res === "void" ? "Void" : "Open"}</span></button>` };
  if (open.length) h += `<h2 class="sec">Open picks · ${open.length}</h2><div class="panel">${open.map(row).join("")}</div>`;
  h += `<h2 class="sec">Settled · ${S.length}</h2>` + (S.length ? `<div class="panel">${S.slice().reverse().slice(0, 150).map(row).join("")}</div>` : `<p class="empty">The first logged picks settle after tonight's games.</p>`);
  return h;
}
/* ---------- bet tracker ---------- */
let bets = []; try { bets = JSON.parse(store.get("tf-bets") || "[]") } catch (e) { bets = [] }
const saveBets = () => store.set("tf-bets", JSON.stringify(bets));
function settle(b) {
  let open = false;
  for (const l of b.legs) {
    const m = DB.matches.find(x => x.id === l.mid);
    if (!m || !(m.done && m.s === "post" && m.hs != null)) { open = true; continue }
    if (!MK[l.k][2](m.hs, m.as)) return "lost";
  }
  return open ? "open" : "won";
}
function vBets() {
  const S = bets.map(b => ({ b, st: settle(b) })), done = S.filter(x => x.st !== "open"), won = done.filter(x => x.st === "won");
  const staked = done.reduce((s, x) => s + x.b.stake, 0), ret = won.reduce((s, x) => s + x.b.stake * x.b.odds, 0), pl = ret - staked, pend = S.filter(x => x.st === "open").reduce((s, x) => s + x.b.stake, 0);
  const f2 = v => (v < 0 ? "−" : v > 0 ? "+" : "") + Math.abs(v).toFixed(2);
  let h = `<div class="kpi"><div><b style="color:${pl >= 0 ? "var(--home)" : "var(--away)"}">${f2(pl)}</b><span>Profit or loss on settled bets</span></div><div><b>${staked ? (pl / staked * 100).toFixed(1) + "%" : "–"}</b><span>Return on stakes (${done.length} settled)</span></div><div><b>${done.length ? won.length + "/" + done.length : "–"}</b><span>Bets won</span></div><div><b>${pend.toFixed(2)}</b><span>Staked on ${S.length - done.length} open bet${S.length - done.length === 1 ? "" : "s"}</span></div></div>`;
  h += `<p class="note">To track a bet: tap "+ Slip" on a pick (or add selections in a match's Prediction tab), open the bet builder bar at the bottom, enter the odds you got and your stake. Profit counts the odds you actually took, which is what decides whether you are winning, not the hit rate. Saved only on this device. Only bet money you can afford to lose.</p>`;
  if (!S.length) return h + `<p class="empty">No bets tracked yet.</p>`;
  h += S.slice().reverse().map(({ b, st }) => {
    const legs = b.legs.map(l => { const m = DB.matches.find(x => x.id === l.mid); return m ? `${esc(MK[l.k][1](m))} <small style="color:var(--mute)">(${esc(tname(m.h))} ${m.done && m.hs != null ? m.hs + "–" + m.as : "vs"} ${esc(tname(m.a))})</small>` : "Match no longer in the data" }).join("<br>");
    const r = st === "won" ? b.stake * (b.odds - 1) : st === "lost" ? -b.stake : null;
    return `<div class="bet"><div>${legs}<div class="note" style="margin:4px 0 0">Odds ${b.odds.toFixed(2)} · stake ${b.stake.toFixed(2)} · model chance ${pct(b.p)} · ${esc(sdfmt.format(new Date(b.t)))}</div></div><div class="bst ${st}">${st === "open" ? "Open" : st === "won" ? "Won " + f2(r) : "Lost " + f2(r)}<button type="button" class="tlink" data-delbet="${b.id}" aria-label="Delete bet" style="color:var(--mute);font-size:18px;margin-left:8px">×</button></div></div>`;
  }).join("");
  return h;
}
/* ---------- events ---------- */
document.addEventListener("click", e => {
  const xe = e.target.closest("[data-x]"); if (xe && DB && M) { e.preventDefault(); e.stopPropagation(); explainOpen(xe.dataset.x); return }
  if (e.target.closest("[data-tipclose]")) { $("tip").close(); return }
  const b = e.target.closest("[data-l],[data-seg],[data-m],[data-close],[data-team],[data-mt],[data-fav],[data-add],[data-del],[data-delbet],[data-share],[data-cmp],[data-cmpclr],#refresh,#search,#fb,[data-fbk],[data-fbopen],[data-cfav],[data-track],[data-trmore],[data-alerts],[data-wi],[data-simfix],[data-simreset],[data-player],#openslip,#clearslip,#trackbet"); if (!b) return;
  if (b.dataset.add) { const [mid, k] = b.dataset.add.split("|"), i = slip.findIndex(l => l.mid === mid && l.k === k); if (i >= 0) slip.splice(i, 1); else slip.push({ mid, k }); saveSlip(); b.setAttribute("aria-pressed", i < 0); slipBar(); return }
  if (b.dataset.del) { const [mid, k] = b.dataset.del.split("|"); slip = slip.filter(l => !(l.mid === mid && l.k === k)); saveSlip(); slipBar(); builderSheet(); return }
  if (b.dataset.cmp) { const id = b.dataset.cmp; cmp = cmp.includes(id) ? cmp.filter(x => x !== id) : cmp.concat(id).slice(-2); store.set("tf-cmp", JSON.stringify(cmp)); render(); if (cmp.length === 2) window.scrollTo({ top: 0, behavior: "smooth" }); return }
  if (b.dataset.cmpclr) { cmp = []; store.set("tf-cmp", "[]"); render(); return }
  if (b.dataset.share) { if (b.dataset.share === "picks") shareSheet(() => imgPicks(topPickList()), "kickwise-top-picks"); else if (b.dataset.share === "you") shareSheet(() => imgYou(), "kickwise-you-vs-kickwise"); else { const m = DB.matches.find(x => x.id === b.dataset.share); if (m) shareSheet(() => imgMatch(m), "kickwise-" + tname(m.h) + "-" + tname(m.a)) } return }
  if (b.id === "openslip") { builderSheet(); return }
  if (b.id === "trackbet") {
    const o = parseFloat(String($("bodds").value).replace(",", ".")), st = parseFloat(String($("bstake").value).replace(",", ".")), c = slipCalc();
    if (!(o > 1) || !(st > 0)) { $("trkmsg").textContent = "Enter odds above 1.00 and a stake above 0."; return }
    if (!c.legs) return;
    bets.push({ id: Date.now(), legs: c.games.flatMap(g => g.keys.map(k => ({ mid: g.m.id, k }))), odds: o, stake: st, p: c.p, t: new Date().toISOString() }); saveBets();
    slip = []; saveSlip(); slipBar(); ui.ptype = "bets"; const toPicks = () => { if (location.hash !== "#picks") location.hash = "picks"; render() }; if (backSkip || ($("sheet")._depth && history.state && history.state.kw)) { afterBack = toPicks; $("sheet").close() } else { $("sheet").close(); toPicks() } render(); return
  }
  if (b.dataset.delbet) { if (confirm("Delete this bet from your tracker?")) { bets = bets.filter(x => String(x.id) !== b.dataset.delbet); saveBets(); render() } return }
  if (b.id === "clearslip") { slip = []; saveSlip(); slipBar(); builderSheet(); return }
  if (b.dataset.wi) { const [mid, pid] = b.dataset.wi.split("|"), W = whatIf[mid] || (whatIf[mid] = new Set()); W.has(pid) ? W.delete(pid) : W.add(pid); const sc = $("sheet").scrollTop; sheet(mid).then(() => { $("sheet").scrollTop = sc }); return }
  if (b.dataset.simfix) { const [mid, k] = b.dataset.simfix.split("|"), F = simFix[league] || (simFix[league] = {}); F[mid] === k ? delete F[mid] : F[mid] = k; render(); return }
  if (b.hasAttribute("data-simreset")) { simFix[league] = {}; render(); return }
  if (b.dataset.player) { playerSheet(b.dataset.player); return }
  if (b.hasAttribute("data-track")) { tr.n = 100; trackSheet(); return }
  if (b.hasAttribute("data-trmore")) { const sc = $("sheet").scrollTop; tr.n += 200; trackSheet(); $("sheet").scrollTop = sc; return }
  if (b.hasAttribute("data-alerts")) { alertToggle(); return }
  if (b.dataset.cfav) { toggleFC(b.dataset.cfav); render(); return }
  if (b.dataset.fav) { toggleFav(b.dataset.fav); teamSheet(b.dataset.fav); render(); return }
  if (b.id === "search") { searchSheet(); return }
  if (b.id === "fb" || b.hasAttribute("data-fbopen")) { e.preventDefault(); feedbackSheet(); return }
  if (b.dataset.fbk) { const m = $("fbmsg").value, c = $("fbcontact")?.value; fbKind = b.dataset.fbk; feedbackSheet(); $("fbmsg").value = m; if (c && $("fbcontact")) $("fbcontact").value = c; return }
  if (b.dataset.l) { league = b.dataset.l; store.set("tf-league", league); ui.team = ""; render(); go() }
  else if (b.dataset.seg === "shfmt") { store.set("tf-shfmt", b.dataset.v); if (shareSheet.last) shareSheet(shareSheet.last[0], shareSheet.last[1], b.dataset.v) }
  else if (b.dataset.seg) { ui[b.dataset.seg] = b.dataset.v; if (b.dataset.seg === "m") { store.set("tf-mview", b.dataset.v); if (b.dataset.v === "today" || b.dataset.v === "my") { render(); go(); return } } render() }
  else if (b.dataset.mt) { ui.mt = b.dataset.mt; const m = openM(); if (m) sheet(m.id) }
  else if (b.dataset.m) { const mm = DB.matches.find(x => x.id === b.dataset.m); ui.mt = mm && mm.s === "pre" ? "prev" : "pred"; sheet(b.dataset.m) }
  else if (b.dataset.team) teamSheet(b.dataset.team);
  else if (b.hasAttribute("data-close")) $("sheet").close();
  else if (b.id === "refresh") { if (live === false) live = null; go(true) }
});
document.addEventListener("input", e => { if (e.target.id === "q") searchRun(e.target.value) });
document.addEventListener("focusout", e => { if (e.target.tagName === "SELECT" && renderHeld) setTimeout(render, 0) });
document.addEventListener("change", e => {
  if (["trc", "trs", "trf"].includes(e.target.id)) { tr[{ trc: "c", trs: "s", trf: "conf" }[e.target.id]] = e.target.id === "trf" ? +e.target.value : e.target.value; tr.n = 100; trackSheet(); return }
  if (e.target.tagName === "SELECT") e.target.blur();
  if (e.target.id === "ptype") { ui.ptype = e.target.value; ui.pt = e.target.value === "win" ? "0.55" : e.target.value === "half" ? "0.7" : e.target.value === "corners" ? "0.6" : e.target.value === "cards" ? "0.65" : "0.8"; render(); return }
  if (e.target.id === "ps") ui.p = e.target.value; else if (e.target.id === "ppos") ui.pos = e.target.value; else if (e.target.id === "pteam") ui.team = e.target.value; else return;
  render();
});
// recovery: drop the offline copy (service worker caches) and load everything fresh; localStorage is kept
async function hardReset() { try { for (const k of await caches.keys()) await caches.delete(k); const rs = await navigator.serviceWorker?.getRegistrations?.(); for (const r of rs || []) await r.unregister() } catch (e) { } location.reload() }
document.addEventListener("toggle", e => { if (e.target.classList && e.target.classList.contains("yest")) store.set("tf-yopen", e.target.open ? "1" : "0") }, true);
document.addEventListener("click", e => { if (e.target.closest("[data-hardreset]")) { e.preventDefault(); hardReset() } });
// new features: your calls, How Kickwise works, first-open setup
function goPicks(type) { const f = () => { ui.ptype = type; if (location.hash !== "#picks") location.hash = "picks"; render() }; if ($("sheet").open) { afterBack = f; $("sheet").close(); if (!backSkip) { afterBack = null; f() } } else f() }
document.addEventListener("click", e => {
  const b = e.target.closest("[data-you],[data-you-page],[data-how],[data-setup],[data-su-c],[data-su-t],[data-su-next],[data-su-back],[data-su-done],[data-su-skip]"); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  if (b.dataset.you) { const i = b.dataset.you.lastIndexOf(":"), id = b.dataset.you.slice(0, i); youSet(id, +b.dataset.you.slice(i + 1)); const m = DB.matches.find(x => x.id === id), w = b.closest(".you"); if (m && w) w.outerHTML = youBlock(m); return }
  if (b.hasAttribute("data-you-page")) { goPicks("you"); return }
  if (b.hasAttribute("data-how")) { howSheet(); return }
  if (b.hasAttribute("data-setup")) { setupSheet.s = null; setupSheet(1); return }
  if (b.dataset.suC) { const S = setupSheet.s, c = b.dataset.suC; S.c.has(c) ? S.c.delete(c) : S.c.add(c); b.setAttribute("aria-pressed", S.c.has(c)); return }
  if (b.dataset.suT) { const S = setupSheet.s, t = b.dataset.suT; S.t.has(t) ? S.t.delete(t) : S.t.add(t); b.setAttribute("aria-pressed", S.t.has(t)); return }
  if (b.hasAttribute("data-su-next")) { setupSheet(2); return }
  if (b.hasAttribute("data-su-back")) { setupSheet(1); return }
  if (b.hasAttribute("data-su-done")) { setupDone(true); return }
  if (b.hasAttribute("data-su-skip")) { setupDone(false); return }
}, true);
$("sheet").addEventListener("click", e => { if (e.target === $("sheet")) $("sheet").close() });
// the phone's Back button closes the open sheet or pop-up instead of leaving the app
let backSkip = 0, afterBack = null;
for (const d of [$("sheet"), $("tip")]) {
  const sm = d.showModal.bind(d);
  d.showModal = () => { sm(); try { d._depth = ((history.state && history.state.kw) || 0) + 1; history.pushState({ kw: d._depth }, "") } catch (e) { } };
  d.addEventListener("close", () => { try { if (d._depth && history.state && history.state.kw === d._depth) { backSkip++; history.back() } } catch (e) { } d._depth = 0 });
}
addEventListener("popstate", () => {
  if (backSkip) { backSkip--; if (afterBack) { const f = afterBack; afterBack = null; f() } return }
  const k = (history.state && history.state.kw) || 0;
  for (const d of [$("tip"), $("sheet")]) if (d.open && d._depth > k) d.close();
});
// phones: swipe the sheet down from its top to close it
{ const sh = $("sheet"); let y0 = null;
  sh.addEventListener("touchstart", e => { y0 = sh.scrollTop <= 0 && innerWidth <= 600 ? e.touches[0].clientY : null; sh.style.transition = "" }, { passive: true });
  sh.addEventListener("touchmove", e => { if (y0 == null) return; const dy = e.touches[0].clientY - y0; if (dy > 0 && sh.scrollTop <= 0) sh.style.transform = `translateY(${dy * 0.6}px)`; else sh.style.transform = "" }, { passive: true });
  sh.addEventListener("touchend", e => { if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null; sh.style.transition = "transform .18s ease-out"; sh.style.transform = ""; if (dy > 110 && sh.scrollTop <= 0) sh.close() });
  sh.addEventListener("close", () => { sh.style.transform = ""; sh.style.transition = "" }) }
$("tip").addEventListener("click", e => { if (e.target === $("tip")) $("tip").close() });
document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.dataset && e.target.dataset.x) { e.preventDefault(); explainOpen(e.target.dataset.x) } });
$("sheet").addEventListener("close", () => { openId = null });
addEventListener("online", () => { if (DB) { live = null; go(true) } }); addEventListener("offline", () => { if (DB) status() });
addEventListener("hashchange", () => { render(); scrollTo(0, 0); if (tab() === "players") players() });
async function players() { if (live && !rosterDone[league]) { await liveRosters(league); if (tab() === "players") render() } }
async function go(force) {
  const l = league;
  if (live !== false && tab() === "matches" && (ui.m === "today" || ui.m === "my")) { $("status").textContent = "Updating…"; const got = await Promise.all(TF.COMPS.map(([c]) => liveLeague(c, force))); if (got.some(Boolean)) relearn(); render(); return }
  if (live !== false) { $("status").textContent = "Updating…"; const got = await liveLeague(l, force); if (got) relearn(); }
  if (l === league) { render(); if (tab() === "players") players(); preKick(l) }
}
// right before kickoff: pull confirmed lineups for matches starting within 90 minutes and re-run predictions
async function preKick(l) {
  if (!live) return;
  const now = Date.now(), soon = DB.matches.filter(m => (m.c === l || isFav(m.h) || isFav(m.a)) && m.s === "pre" && !m.lx && +new Date(m.t) - now < 90 * 6e4 && +new Date(m.t) > now - 5 * 6e4);
  let changed = false;
  for (const m of soon.slice(0, 12)) { const s = await summary(m); if (s && s.lu && s.lu.length === 2 && DB.xi) { const a = TF.missFor(DB.xi[m.h], s.lu[0].xi.map(p => p[4]).filter(Boolean)), b = TF.missFor(DB.xi[m.a], s.lu[1].xi.map(p => p[4]).filter(Boolean)); if (a != null && b != null) { const k0 = pickOf(m); m.lx = [+a.toFixed(2), +b.toFixed(2)]; lineupRecheck(m, k0); changed = true; } } delete sumCache[m.id]; }
  if (changed) { predCache.clear(); render() }
}
setInterval(() => {
  if (!live || !DB) return;
  const L = (ui.m === "today" || ui.m === "my") && tab() === "matches" ? DB.matches.filter(m => SHOWN.has(m.c) && dkey(new Date(m.t)) === dkey(new Date())) : matchesFor(league), now = Date.now();
  if (L.some(m => m.s === "in")) go(true);
  else if (L.some(m => m.s === "pre" && +new Date(m.t) - now < 2 * 36e5 && +new Date(m.t) > now)) { if (Date.now() - (liveDone[league] || 0) > 5 * 6e4) go(true); }
}, 60000);
try { if ("serviceWorker" in navigator && location.protocol === "https:" && !/claude/.test(location.hostname)) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => r.update()).catch(() => {});
  // a new version took over: reload once so files and data come from the same version
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && !sessionStorage.getItem("kw-swr")) { sessionStorage.setItem("kw-swr", "1"); location.reload() } }) } } catch (e) { }
(async () => {
  render();
  const fail = msg => { $("view").innerHTML = `<div class="empty"><p>${msg}</p><p><button type="button" class="star sharebtn" data-hardreset>Clear saved copy and reload</button></p><p class="note">This keeps your favourites and bets. It only clears the app's stored copy of its files and match data.</p></div>` };
  try { DB = await loadSnapshot() } catch (e) { fail("Couldn't load the app's data. Check your connection, then try again."); return }
  try { if (DB.mp && !DB.matches) { DB.matches = TF.unpackMatches(DB.mp); delete DB.mp } for (const [l] of TF.COMPS) DB.tables[l] ??= [];
    if (DB.bt && DB.bt.params) Object.assign(TF.DEF, DB.bt.params); unpackX(); TF.prep(DB.matches); TF.motivation(DB.matches); ELO = TF.elo(DB.matches).p; try { SIDE = TF.side(DB.matches) } catch (e) { SIDE = null } refit(true); doneSig = doneSignature(); render(); go(); maybeSetup(); apkCheck();
  } catch (e) { console.error(e); fail("Something went wrong while starting Kickwise, probably an out-of-date saved copy.") }
})();
}
