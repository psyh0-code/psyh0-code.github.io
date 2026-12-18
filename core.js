/* Topflight core: ESPN normalisers + prediction model. Shared by the page and the build script. */
(function (root) {
const C = {};
C.COMPS = [["eng.1","Premier League"],["esp.1","LaLiga"],["ger.1","Bundesliga"],["ita.1","Serie A"],["fra.1","Ligue 1"],["uefa.champions","Champions League"],["uefa.europa","Europa League"],["uefa.europa.conf","Conference League"],["eng.2","Championship"],["ned.1","Eredivisie"],["por.1","Primeira Liga"]];
C.DOM = ["eng.1","esp.1","ger.1","ita.1","fra.1","eng.2","ned.1","por.1"];
C.BIG5 = C.DOM.slice(0, 5);
const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
function ml2p(v) { v = parseFloat(v); if (!isFinite(v) || !v) return null; return v > 0 ? 100 / (v + 100) : -v / (-v + 100); }

/* ---------- normalisers ---------- */
C.normScoreboard = function (j, comp, teams) {
  const out = [];
  for (const ev of j.events || []) {
    const c = ev.competitions && ev.competitions[0]; if (!c) continue;
    const side = w => (c.competitors || []).find(x => x.homeAway === w) || {};
    const H = side("home"), A = side("away");
    for (const s of [H, A]) { const t = s.team; if (t && t.id) teams[t.id] = [t.shortDisplayName || t.displayName, t.abbreviation || "", t.color || (teams[t.id] && teams[t.id][2]) || ""]; }
    const st = (c.status && c.status.type) || {};
    let o = null; const od = c.odds && c.odds[0];
    if (od) {
      const ml = od.moneyline || {}, pk = x => x && ((x.close && x.close.odds) || (x.open && x.open.odds));
      const h = ml2p(pk(ml.home)), a = ml2p(pk(ml.away)), d = ml2p(pk(ml.draw) || (od.drawOdds && od.drawOdds.moneyLine));
      if (h && a && d) { const s = h + d + a; o = [+(h / s).toFixed(4), +(d / s).toFixed(4), +(a / s).toFixed(4)]; }
    }
    const state = st.state || "pre";
    const sx = (t, n) => { const v = ((t.statistics || []).find(x => x.name === n) || {}).displayValue; return v == null || v === "" ? null : +v; };
    out.push({ id: ev.id, c: comp, t: ev.date, s: state, done: !!st.completed, det: st.shortDetail || "", clk: (c.status && c.status.displayClock) || "",
      h: H.team && H.team.id, a: A.team && A.team.id,
      hs: state === "pre" ? null : num(H.score), as: state === "pre" ? null : num(A.score),
      sh: state === "post" ? [sx(H, "totalShots"), sx(A, "totalShots"), sx(H, "shotsOnTarget"), sx(A, "shotsOnTarget")] : null,
      xs: state === "post" ? C.extraStats(c, H, A) : undefined,
      o, r: (c.notes && c.notes[0] && c.notes[0].headline) || "", v: (c.venue && c.venue.fullName) || "" });
  }
  return out;
};
C.normStandings = function (j) {
  const rows = [], ch = j.children || [];
  for (const g of ch) for (const e of (g.standings && g.standings.entries) || []) {
    const sv = n => { const s = (e.stats || []).find(x => x.name === n); return s ? +s.value : 0; };
    rows.push({ grp: ch.length > 1 ? g.name : "", id: e.team.id, rank: sv("rank"), gp: sv("gamesPlayed"), w: sv("wins"), d: sv("ties"), l: sv("losses"), gf: sv("pointsFor"), ga: sv("pointsAgainst"), gd: sv("pointDifferential"), pts: sv("points"), note: (e.note && e.note.description) || "", nc: (e.note && e.note.color) || "" });
  }
  rows.sort((a, b) => a.grp.localeCompare(b.grp) || a.rank - b.rank);
  return rows;
};
C.normNews = j => (j.articles || []).map(a => ({ h: a.headline, d: (a.description || "").slice(0, 240), t: a.published, u: (a.links && a.links.web && a.links.web.href) || "" }));
C.normLeaders = function (j) {
  const f = k => (((j.stats || []).find(s => s.name === k) || {}).leaders || []).slice(0, 40).map(x => {
    const st = (x.athlete && x.athlete.statistics) || [], g = n => +(((st.find(s => s.name === n)) || {}).value || 0);
    return { n: x.athlete && x.athlete.displayName, tid: x.athlete && x.athlete.team && x.athlete.team.id, tn: x.athlete && x.athlete.team && x.athlete.team.displayName, v: +x.value, app: g("appearances") };
  });
  return { goals: f("goalsLeaders"), assists: f("assistsLeaders") };
};
C.normRoster = function (j, tid) {
  const out = [];
  for (const a of j.athletes || []) {
    const s = {}; for (const c of (a.statistics && a.statistics.splits && a.statistics.splits.categories) || []) for (const x of c.stats || []) s[x.name] = +x.value;
    if (!s.appearances) continue;
    out.push({ id: a.id, n: a.displayName, tid, pos: (a.position && a.position.abbreviation) || "", age: a.age || null, nat: a.citizenship || "", inj: (a.injuries || []).length ? ((a.injuries[0].status) || "Injured") : "",
      app: s.appearances || 0, sub: s.subIns || 0, g: s.totalGoals || 0, a: s.goalAssists || 0, sh: s.totalShots || 0, sot: s.shotsOnTarget || 0, off: s.offsides || 0,
      fc: s.foulsCommitted || 0, fs: s.foulsSuffered || 0, yc: s.yellowCards || 0, rc: s.redCards || 0, og: s.ownGoals || 0, sv: s.saves || 0, sf: s.shotsFaced || 0, gc: s.goalsConceded || 0 });
  }
  return out;
};
C.normSummary = function (j) {
  const box = ((j.boxscore && j.boxscore.teams) || []);
  const want = ["possessionPct","totalShots","shotsOnTarget","wonCorners","accuratePasses","totalPasses","passPct","foulsCommitted","yellowCards","redCards","offsides","saves","effectiveTackles","totalTackles","interceptions","effectiveClearance","totalCrosses","accurateCrosses","totalLongBalls","blockedShots"];
  const lab = {}, val = [{}, {}];
  const hi = box.findIndex(b => (b.homeAway || "") === "home");
  box.forEach((b, i) => { const k = hi === -1 ? i : (i === hi ? 0 : 1); for (const s of b.statistics || []) { lab[s.name] = s.label; val[k][s.name] = s.displayValue; } });
  const stats = want.filter(n => n in val[0] || n in val[1]).map(n => [lab[n], val[0][n] || "0", val[1][n] || "0", n]);
  const comp = j.header && j.header.competitions && j.header.competitions[0];
  const homeId = comp && ((comp.competitors || []).find(c => c.homeAway === "home") || {}).id;
  const ev = (j.keyEvents || []).filter(k => k.type && /goal|card|substitution|penalty/i.test(k.type.text || ""))
    .map(k => [(k.clock && k.clock.displayValue) || "", k.type.text, k.team ? (k.team.id === homeId ? 0 : 1) : -1, ((k.participants || []).map(p => p.athlete && p.athlete.displayName).filter(Boolean)).join(", ") || (k.text || "").slice(0, 80)]);
  const lu = (j.rosters || []).map(r => ({ side: r.homeAway === "home" ? 0 : 1, f: r.formation || "", xi: (r.roster || []).filter(p => p.starter).map(p => [p.jersey || "", p.athlete && p.athlete.displayName, (p.position && p.position.abbreviation) || "", p.subbedOut ? 1 : 0, p.athlete && p.athlete.id]),
    subs: (r.roster || []).filter(p => !p.starter).map(p => [p.jersey || "", p.athlete && p.athlete.displayName, (p.position && p.position.abbreviation) || "", p.subbedIn ? 1 : 0]) })).sort((a, b) => a.side - b.side);
  const h2h = [];
  for (const g of (j.headToHeadGames || [])) for (const e of g.events || []) h2h.push(e);
  const ss = [];
  for (const s of (j.seasonseries || [])) for (const e of s.events || []) ss.push({ t: e.date, h: (e.competitors || []).find(c => c.homeAway === "home"), a: (e.competitors || []).find(c => c.homeAway === "away") });
  const series = ss.filter(x => x.h && x.a).map(x => ({ t: x.t, h: x.h.team && x.h.team.id, a: x.a.team && x.a.team.id, hs: x.h.score, as: x.a.score }));
  const lf = (j.lastFiveGames || []).map(t => ({ tid: t.team && t.team.id, g: (t.events || []).map(e => ({ t: e.gameDate, r: e.gameResult, sc: e.score, opp: e.opponent && (e.opponent.displayName || e.opponent.abbreviation), ha: e.atVs })) }));
  const info = j.gameInfo || {};
  return { stats, ev, lu, series, lf, ref: ((info.officials || [])[0] || {}).displayName || "", att: info.attendance || 0 };
};

/* ---------- compact match list for the website download (about a third of the size) ---------- */
// row: [id, comp index, minutes since 2019-01-01, state 0 pre / 1 in / 2 post, home id, away id, home goals, away goals,
//       shots [h, a, h on target, a on target] or 0, flags (1 cup, 2 "done" differs from state), {any other fields}]
C.packMatches = function (ms) {
  const cs = [...new Set(ms.map(m => m.c))], D0 = Date.UTC(2019, 0, 1);
  return { c: cs, r: ms.map(m => { const { id, c, t, s, done, h, a, hs, as, sh, cup, rh, ra, mo, xs, ...x } = m;
    const r = [+id, cs.indexOf(c), Math.round((Date.parse(t) - D0) / 6e4), s === "post" ? 2 : s === "in" ? 1 : 0, h ? +h : 0, a ? +a : 0, hs ?? null, as ?? null, sh || 0, (cup ? 1 : 0) | (!!done !== (s === "post") ? 2 : 0)];
    if (Object.keys(x).length || xs) r.push(Object.keys(x).length ? x : 0); if (xs) r.push(xs); return r; }) };
};
C.unpackMatches = function (P) {
  const D0 = Date.UTC(2019, 0, 1);
  return P.r.map(r => { const s = r[3] === 2 ? "post" : r[3] === 1 ? "in" : "pre", m = { id: String(r[0]), c: P.c[r[1]], t: new Date(D0 + r[2] * 6e4).toISOString().slice(0, 16) + "Z", s, done: (s === "post") !== !!(r[9] & 2), h: r[4] ? String(r[4]) : null, a: r[5] ? String(r[5]) : null, hs: r[6], as: r[7] };
    if (r[8]) m.sh = r[8]; if (r[9] & 1) m.cup = 1; if (r[10]) Object.assign(m, r[10]); if (r[11]) m.xs = r[11]; return m; });
};
/* ---------- extra markets: first half, corners, cards ---------- */
// xs = [first-half goals home, away, corners home, away, cards home, away]; null where ESPN's data is missing or doesn't add up
C.extraStats = function (c, H, A) {
  const d = c.details || [], g = [0, 0], ht = [0, 0], cd = [0, 0];
  for (const x of d) { const side = x.team && x.team.id === (H.team && H.team.id || H.id) ? 0 : 1, mn = parseInt((x.clock && x.clock.displayValue) || "0", 10) || 0;
    if (x.scoringPlay) { g[side]++; if (mn <= 45) ht[side]++; } else if (x.yellowCard || x.redCard) cd[side]++; }
  const sc = [num(H.score), num(A.score)], okG = d.length && g[0] === sc[0] && g[1] === sc[1];
  const st = (t, n) => { const v = ((t.statistics || []).find(x => x.name === n) || {}).displayValue; return v == null || v === "" ? null : +v; };
  const co = [st(H, "wonCorners"), st(A, "wonCorners")], coOk = co[0] != null && co[1] != null && co[0] + co[1] > 0;
  const cdOk = d.length > 0;
  if (!okG && !coOk && !cdOk) return undefined;
  return [okG ? ht[0] : null, okG ? ht[1] : null, coOk ? co[0] : null, coOk ? co[1] : null, cdOk ? cd[0] : null, cdOk ? cd[1] : null];
};
// Team corner and card ratings, learned match by match (walk-forward). Tested on 2024-25 onwards after tuning on earlier seasons.
C.SIDE = { k: 0.01, kl: 0.01, rCo: 20, rCd: 12, gam: 0.5, fHt: 0.45, min: 5 };
C.side = function (matches, cb) {
  const P = C.SIDE, S = { co: { T: {}, L: {}, i: 2, h0: 5.2, a0: 4.2 }, cd: { T: {}, L: {}, i: 4, h0: 2.1, a0: 2.2 } };
  for (const m of matches) {
    if (!m.h || !m.a || m.x) continue;
    if (cb && m.s === "post") cb(m, C.sidePred(S, m));
    const v = m.xs; if (!v || m.s !== "post") continue;
    for (const key of ["co", "cd"]) {
      const R = S[key], a = v[R.i], b = v[R.i + 1]; if (a == null || b == null) continue;
      if (key === "cd" && m.cup && a + b === 0) continue;
      const lg = R.L[m.c] ??= { h: R.h0, a: R.a0 }, H = R.T[m.h] ??= { f: 1, a: 1, n: 0 }, A = R.T[m.a] ??= { f: 1, a: 1, n: 0 };
      if (!m.cup) { lg.h += P.kl * (a - lg.h); lg.a += P.kl * (b - lg.a); }
      const eh = lg.h * A.a, ea = lg.a * H.a;
      H.f += P.k * (a / eh - H.f); A.a += P.k * (a / (lg.h * H.f) - A.a);
      A.f += P.k * (b / ea - A.f); H.a += P.k * (b / (lg.a * A.f) - H.a);
      H.n++; A.n++;
    }
  }
  return S;
};
C.sidePred = function (S, m) {
  const o = {};
  for (const key of ["co", "cd"]) {
    const R = S[key], lg = R.L[m.c] || { h: R.h0, a: R.a0 }, H = R.T[m.h], A = R.T[m.a];
    if (!H || !A || H.n < C.SIDE.min || A.n < C.SIDE.min) continue;
    o[key] = [lg.h * H.f * A.a, lg.a * A.f * H.a, Math.min(H.n, A.n)];
  }
  return o;
};
// chance of more than `line` (negative binomial, dispersion r)
C.nbOver = function (mu, r, line) { const p = r / (r + mu); let lp = r * Math.log(p), s = Math.exp(lp); for (let k = 1; k <= Math.floor(line); k++) { lp += Math.log((k - 1 + r) / k) + Math.log(1 - p); s += Math.exp(lp); } return 1 - s; };
// card count leans up in close games (|home win - away win| small)
C.cardMean = (mh, ma, dc) => { const f = dc ? Math.exp(C.SIDE.gam * (0.3 - Math.abs(dc[0] - dc[2]))) : 1; return [mh * f, ma * f]; };
C.half = function (lh, la) {
  const f = C.SIDE.fHt, a = lh * f, b = la * f, F = [1, 1, 2, 6, 24, 120, 720, 5040], po = (k, l) => Math.exp(-l) * Math.pow(l, k) / F[k];
  const p = [0, 0, 0]; let o05 = 0, o15 = 0, t = 0;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const q = po(i, a) * po(j, b); t += q; p[i > j ? 0 : i === j ? 1 : 2] += q; if (i + j > 0) o05 += q; if (i + j > 1) o15 += q; }
  return { p: p.map(x => x / t), o05: o05 / t, o15: o15 / t, lh: a, la: b };
};
/* ---------- model ---------- */
// days since each team's previous match (in these competitions), stored on the match as rh/ra
C.prep = function (matches) {
  const last = {};
  for (const m of matches) { const t = +new Date(m.t); m.rh = last[m.h] ? (t - last[m.h]) / 864e5 : 14; m.ra = last[m.a] ? (t - last[m.a]) / 864e5 : 14; if (m.s !== "pre" || true) { last[m.h] = t; last[m.a] = t; } }
  return matches;
};
const tired = d => (d < 3.5 ? 1 : 0);
const restOff = (P, m) => P.beta ? P.beta * (tired(m.ra || 14) - tired(m.rh || 14)) : 0;
// Dixon-Coles goals model: log(lam_home) = mu + mc[comp] + home + hc[comp] + att[h] + def[a]
// fitted by weighted, L2-regularised Poisson likelihood with exponential time decay.
C.DEF = { xi: 0.002, reg: 3, rho: -0.03, w: 0.9, window: 3000, newb: 0, shrink: 0.05, alpha: 0.6, ksot: 0.348, beta: 0, wLate: 0.9, vElo: 0.3, g: 0.025, cupFit: true, delta: 0.1, kdr: 100, regH: 60 };
const DAY = 864e5;
C.fit = function (matches, asOf, P) {
  P = Object.assign({}, C.DEF, P || {});
  const T = +new Date(asOf), rows = [];
  for (const m of matches) {
    if (m.s !== "post" || m.hs == null || !m.h || !m.a || (m.cup && !P.cupFit)) continue;
    const t = +new Date(m.t); if (t >= T) continue;
    const age = (T - t) / DAY; if (age > P.window) continue;
    let gx = m.hs, gy = m.as;
    if (P.alpha < 1 && m.sh && m.sh[2] != null && m.sh[3] != null) { gx = P.alpha * m.hs + (1 - P.alpha) * P.ksot * m.sh[2]; gy = P.alpha * m.as + (1 - P.alpha) * P.ksot * m.sh[3]; }
    const ro = restOff(P, m);
    rows.push([m.h, m.a, gx, gy, Math.exp(-P.xi * age), m.c, ro, m.cup ? 1 : 0]);
  }
  const att = {}, def = {}, mc = {}, hc = {}, n = {};
  const I = P.init || { att: {}, def: {}, mc: {}, hc: {} };
  for (const r of rows) { for (const id of [r[0], r[1]]) { att[id] = I.att[id] || 0; def[id] = I.def[id] || 0; } mc[r[5]] = I.mc[r[5]] ?? Math.log(1.35); hc[r[5]] = I.hc[r[5]] ?? 0.2; n[r[0]] = (n[r[0]] || 0) + r[4]; n[r[1]] = (n[r[1]] || 0) + r[4]; }
  const mu = 0, home = 0, newbie = {}, mainT = {};
  for (const r of rows) if (!r[7]) { mainT[r[0]] = 1; mainT[r[1]] = 1; }
  // promoted / new teams: first seen in a domestic league well after the data starts -> prior below average
  if (P.newb) { const first = {}, t0 = Math.min(...matches.map(m => +new Date(m.t))); for (const m of matches) if (C.DOM.includes(m.c) && m.s === "post") for (const id of [m.h, m.a]) first[id] = Math.min(first[id] || Infinity, +new Date(m.t));
    for (const id in first) if (first[id] - t0 > 200 * DAY) newbie[id] = 1; }
  // block coordinate Newton: competition level, home edge, attack, defence
  const ht = {}; if (P.regH) for (const r of rows) ht[r[0]] = (P.init && P.init.ht && P.init.ht[r[0]]) || 0;
  const npass = P.regH ? 5 : 4;
  for (let it = 0, NI = P.init ? 12 : 40; it < NI; it++) for (let pass = 0; pass < npass; pass++) {
    const g = {}, H = {};
    const add = (k, gr, he) => { g[k] = (g[k] || 0) + gr; H[k] = (H[k] || 0) + he; };
    for (const [h, a, x, y, w, c, ro] of rows) {
      const tH = ht[h] || 0, lh = Math.exp(mc[c] + hc[c] + att[h] + def[a] + ro + tH), la = Math.exp(mc[c] + att[a] + def[h] - ro - tH);
      const rh = w * (x - lh), ra = w * (y - la), ih = w * lh, ia = w * la;
      if (pass === 0) add(c, rh + ra, ih + ia);
      else if (pass === 1) add(c, rh, ih);
      else if (pass === 2) { add(h, rh, ih); add(a, ra, ia); }
      else if (pass === 3) { add(a, rh, ih); add(h, ra, ia); }
      else add(h, rh - ra, ih + ia);
    }
    if (pass === 0) for (const c in mc) mc[c] += g[c] / (H[c] + 1e-9);
    else if (pass === 1) for (const c in hc) hc[c] += g[c] / (H[c] + 1e-9);
    else if (pass === 4) { for (const k in ht) ht[k] += (g[k] - P.regH * ht[k]) / (H[k] + P.regH); }
    else { const X = pass === 2 ? att : def, sg = pass === 2 ? -1 : 1; for (const k in X) { const m0 = newbie[k] ? sg * P.newb : (P.lowPrior && !mainT[k]) ? sg * P.lowPrior : 0; X[k] += (g[k] - P.reg * (X[k] - m0)) / (H[k] + P.reg); } }
  }
  return { mu, home, mc, hc, att, def, ht, n, rho: P.rho, w: P.w, wLate: P.wLate, shrink: P.shrink, beta: P.beta, vElo: P.vElo, g: P.g, delta: P.delta, dr: P.dr, asOf: T, rows: rows.length };
};
const FACT = [1]; for (let i = 1; i < 25; i++) FACT[i] = FACT[i - 1] * i;
const pois = (k, l) => Math.exp(-l) * Math.pow(l, k) / FACT[k];
C.lambdas = function (M, m) {
  const ah = M.att[m.h] || 0, dh = M.def[m.h] || 0, aa = M.att[m.a] || 0, da = M.def[m.a] || 0, c = m.c;
  const base = M.mu + (M.mc[c] || 0);
  const ro = ((M.ht && M.ht[m.h]) || 0) + restOff(M, m) + (m.lx && M.g ? M.g * (m.lx[1] - m.lx[0]) : 0) + (m.mo && M.delta ? M.delta * (m.mo[1] - m.mo[0]) : 0);
  return [Math.exp(base + M.home + (M.hc[c] || 0) + ah + da + ro), Math.exp(base + aa + dh - ro)];
};
// probabilities from the model, optionally live (current score + minute) and blended with the market
C.predict = function (M, m, opts) {
  opts = opts || {};
  let [lh, la] = C.lambdas(M, m); let gh = 0, ga = 0, rho = M.rho;
  const live = m.s === "in";
  if (live) { const min = Math.min(95, parseInt(m.clk) || 0), f = Math.max(0.02, (95 - min) / 95); lh *= f; la *= f; gh = m.hs || 0; ga = m.as || 0; rho = 0; }
  const N = 11, grid = []; let ph = 0, pd = 0, pa = 0, o15 = 0, o25 = 0, o35 = 0, btts = 0, csH = 0, csA = 0, tot = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    let p = pois(i, lh) * pois(j, la);
    if (i === 0 && j === 0) p *= 1 - lh * la * rho; else if (i === 0 && j === 1) p *= 1 + lh * rho; else if (i === 1 && j === 0) p *= 1 + la * rho; else if (i === 1 && j === 1) p *= 1 - rho;
    const x = gh + i, y = ga + j; tot += p;
    if (x > y) ph += p; else if (x === y) pd += p; else pa += p;
    if (x + y > 1) o15 += p; if (x + y > 2) o25 += p; if (x + y > 3) o35 += p; if (x > 0 && y > 0) btts += p; if (y === 0) csH += p; if (x === 0) csA += p;
    grid.push([x, y, p]);
  }
  grid.sort((a, b) => b[2] - a[2]);
  let raw = [ph / tot, pd / tot, pa / tot];
  const dr = !live && M.dr && M.dr[m.c]; if (dr) { raw[1] *= dr; const t = raw[0] + raw[1] + raw[2]; raw = raw.map(v => v / t); }
  const sk = live ? 0 : (M.shrink || 0), model = raw.map(p => (1 - sk) * p + sk / 3);
  const dc = model.slice();
  if (opts.elo && M.vElo && !live) { const v = M.vElo; for (let i = 0; i < 3; i++) model[i] = (1 - v) * model[i] + v * opts.elo[i]; }
  let fin = model, blended = false;
  if (!live && m.o && opts.blend !== false) { const hrs = (+new Date(m.t) - Date.now()) / 36e5, w = hrs < 6 ? (M.wLate || M.w) : M.w; fin = model.map((p, i) => (1 - w) * p + w * m.o[i]); blended = true; }
  return { p: fin, model, dc, market: m.o || null, blended, lh: lh + gh, la: la + ga, o15: o15 / tot, o25: o25 / tot, o35: o35 / tot, btts: btts / tot, csH: csH / tot, csA: csA / tot,
    top: grid.slice(0, 8).map(g => [g[0], g[1], g[2] / tot]), grid: grid.map(g => [g[0], g[1], g[2] / tot]) };
};
// sample one scoreline from the model (for season simulation)
C.sampler = function (M, m) {
  const r = C.predict(M, Object.assign({}, m, { s: "pre", o: null }), { blend: false });
  const g = r.grid.filter(x => x[2] > 1e-6); let acc = 0; const cum = g.map(x => (acc += x[2]));
  // if market odds exist, reweight outcome classes toward the blended H/D/A
  if (m.o) { const tgt = r.model.map((p, i) => (1 - M.w) * p + M.w * m.o[i]); const k = [tgt[0] / r.model[0], tgt[1] / r.model[1], tgt[2] / r.model[2]]; acc = 0; for (let i = 0; i < g.length; i++) { const c = g[i][0] > g[i][1] ? 0 : g[i][0] === g[i][1] ? 1 : 2; acc += g[i][2] * k[c]; cum[i] = acc; } }
  return () => { const u = Math.random() * acc; let lo = 0, hi = cum.length - 1; while (lo < hi) { const md = (lo + hi) >> 1; if (cum[md] < u) lo = md + 1; else hi = md; } return g[lo]; };
};
// Monte Carlo of the rest of a competition's table. Each simulated season also draws a random
// shift in every team's strength (sigma), so the forecast reflects that ratings are uncertain and change.
C.simulate = function (M, table, fixtures, n, sigma) {
  n = n || 10000; sigma = sigma == null ? 0.15 : sigma;
  const ids = table.map(r => r.id), idx = {}; ids.forEach((id, i) => (idx[id] = i));
  const fx = fixtures.filter(m => m.h in idx && m.a in idx).map(m => { const [lh, la] = C.lambdas(M, m); return [idx[m.h], idx[m.a], lh, la, m.fix || null]; });  // m.fix = [home goals, away goals] for a result chosen by the user
  const T = ids.length, pos = Array.from({ length: T }, () => new Float64Array(T)), ptsSum = new Float64Array(T), gdSum = new Float64Array(T);
  const P = new Float64Array(T), G = new Float64Array(T), F = new Float64Array(T), D = new Float64Array(T), order = ids.map((_, i) => i);
  const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const poisson = l => { const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= Math.random(); } while (p > L); return k - 1; };
  for (let s = 0; s < n; s++) {
    for (let i = 0; i < T; i++) { P[i] = table[i].pts; G[i] = table[i].gd; F[i] = table[i].gf; D[i] = sigma * gauss(); }
    for (const [h, a, lh, la, fix] of fx) { const k = Math.exp(D[h] - D[a]); const x = fix ? fix[0] : poisson(lh * k), y = fix ? fix[1] : poisson(la / k); G[h] += x - y; G[a] += y - x; F[h] += x; F[a] += y; if (x > y) P[h] += 3; else if (x < y) P[a] += 3; else { P[h]++; P[a]++; } }
    order.sort((i, j) => P[j] - P[i] || G[j] - G[i] || F[j] - F[i] || Math.random() - 0.5);
    for (let r = 0; r < T; r++) pos[order[r]][r]++;
    for (let i = 0; i < T; i++) { ptsSum[i] += P[i]; gdSum[i] += G[i]; }
  }
  return ids.map((id, i) => ({ id, pts: ptsSum[i] / n, gd: gdSum[i] / n, pos: Array.from(pos[i], v => v / n), left: fx.filter(f => f[0] === i || f[1] === i).length }));
};
// Elo-style second model: one rating per team across all competitions, updated match by match
// (goal-margin weighted). Each match gets the probabilities from ratings before it was played.
C.ELO = { K: 22, H: 65, s: 0.0058, c: 0.55, newR: 1450 };
// Elo for second-tier games (Championship) runs in its own pool: a promoted side's Championship wins
// would otherwise inflate its rating in the top flight (tested: Premier League log loss 0.9827 -> 0.9794)
C.ELO2 = ["eng.2"]; C.ELO1 = ["eng.1"];  // only the top flight above it uses the separate pool (UEFA games were better with one pool)
C.elo = function (matches, P) {
  if (P && P.pool) return C.elo1(matches, P);
  const all = C.elo1(matches, P), top = C.elo1(matches.map(m => C.ELO2.includes(m.c) ? Object.assign({}, m, { cup: 1 }) : m), P), p = {};
  for (const m of matches) { const x = C.ELO1.includes(m.c) ? top.p[m.id] : all.p[m.id]; if (x) p[m.id] = x; }
  return { R: top.R, R2: all.R, p };
};
C.elo1 = function (matches, P) {
  P = Object.assign({}, C.ELO, P || {});
  const R = {}, out = {}, get = id => (R[id] ?? (R[id] = P.newR));
  for (const m of matches) {
    if (!m.h || !m.a || (m.cup && !P.cupElo)) continue;
    const d = get(m.h) + (P.H) - get(m.a);
    const ph = 1 / (1 + Math.exp(-(P.s * d - P.c))), pa = 1 / (1 + Math.exp(-(-P.s * d - P.c)));
    out[m.id] = [ph, Math.max(0.02, 1 - ph - pa), pa];
    if (m.s === "post" && m.hs != null) {
      const gd = Math.abs(m.hs - m.as), G = gd <= 1 ? 1 : gd === 2 ? 1.5 : (11 + gd) / 8;
      const we = 1 / (1 + Math.pow(10, -d / 400)), w = m.hs > m.as ? 1 : m.hs === m.as ? 0.5 : 0;
      const dl = P.K * G * (w - we); R[m.h] += dl; R[m.a] -= dl;
    }
  }
  for (const k in out) { const p = out[k], t = p[0] + p[1] + p[2]; out[k] = p.map(v => v / t); }
  return { R, p: out };
};
// "who actually plays": how much of a team's regular starting XI (last 10 lineups) is missing
C.missFor = function (H, xi) {
  if (!H || H.length < 6 || !xi || xi.length < 11) return null;
  const cnt = {}; for (const x of H) for (const p of x) cnt[p] = (cnt[p] || 0) + 1;
  const set = new Set(xi); return Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 11).filter(([p]) => !set.has(p)).reduce((s, [, c]) => s + c / H.length, 0);
};
C.lineups = function (matches, LU) {
  const hist = {};
  for (const m of matches) { const L = LU[m.id]; if (!L || !L.h || !L.a) continue;
    const a = C.missFor(hist[m.h], L.h), b = C.missFor(hist[m.a], L.a);
    if (a != null && b != null) m.lx = [+a.toFixed(2), +b.toFixed(2)];
    for (const [t, xi] of [[m.h, L.h], [m.a, L.a]]) if (xi.length >= 11) { (hist[t] ??= []).push(xi); if (hist[t].length > 10) hist[t].shift(); } }
  return hist;
};
// match stakes: late in a domestic season, flag a side that can no longer move into or out of
// any zone (title, top 4, top 6, relegation) as having nothing to play for (m.mo = [home, away])
C.motivation = function (matches) {
  const season = t => { const y = +t.slice(0, 4), mo = +t.slice(5, 7); return mo >= 7 ? y : y - 1; };
  const groups = {};
  for (const m of matches) if (C.DOM.includes(m.c) && m.h && m.a) (groups[m.c + season(m.t)] ??= []).push(m);
  for (const g of Object.values(groups)) {
    const teams = new Set(); for (const m of g) { teams.add(m.h); teams.add(m.a); }
    const T = teams.size, N = 2 * (T - 1); if (T < 16) continue;
    const pts = {}, gp = {}; for (const t of teams) { pts[t] = 0; gp[t] = 0; }
    const bounds = [1, 4, 6, T - 3];
    for (const m of g) {
      const flag = id => {
        const rem = N - gp[id]; if (rem > 6 || rem <= 0) return 0;
        const order = [...teams].sort((a, b) => pts[b] - pts[a]), r = order.indexOf(id) + 1;
        for (const b of bounds) {
          if (r > b) { const tgt = order[b - 1]; if (pts[id] + 3 * rem >= pts[tgt]) return 0; }
          else { const ch = order[b]; if (!ch) continue; if (pts[ch] + 3 * (N - gp[ch]) >= pts[id]) return 0; }
        }
        return 1;
      };
      m.mo = [flag(m.h), flag(m.a)];
      if (m.s === "post" && m.hs != null) { gp[m.h]++; gp[m.a]++; if (m.hs > m.as) pts[m.h] += 3; else if (m.hs < m.as) pts[m.a] += 3; else { pts[m.h]++; pts[m.a]++; } }
    }
  }
  return matches;
};
// league draw rates: scale draw chances per competition by observed/predicted draws (walk-forward by season)
C.drawAdjust = function (bt, k) {
  k = k || C.DEF.kdr;
  const season = t => { const y = +t.slice(0, 4), mo = +t.slice(5, 7); return mo >= 7 ? y : y - 1; };
  const acc = {}, adj = (p, f) => { const q = p.slice(); q[1] *= f; const t = q[0] + q[1] + q[2]; return q.map(v => v / t); };
  for (const sz of [...new Set(bt.map(r => season(r.t)))].sort()) {
    const rows = bt.filter(r => season(r.t) === sz);
    for (const r of rows) { const A = acc[r.c] || [0, 0, 0, 0]; r.model = adj(r.model, (A[0] + k) / (A[1] + k)); r.dc = adj(r.dc, (A[2] + k) / (A[3] + k)); r._m = r._m; }
    for (const r of rows) { const A = (acc[r.c] ??= [0, 0, 0, 0]); A[0] += r.y === 1 ? 1 : 0; A[1] += r.model[1]; A[2] += r.y === 1 ? 1 : 0; A[3] += r.dc[1]; }
  }
  return Object.fromEntries(Object.entries(acc).map(([c, A]) => [c, +((A[0] + k) / (A[1] + k)).toFixed(4)]));
};
C.combine = (a, b, v) => a.map((x, i) => (1 - v) * x + v * b[i]);
// walk-forward backtest: refit weekly, predict the next week's matches
C.backtest = function (matches, from, to, P, opts) {
  opts = opts || {};
  const post = matches.filter(m => m.s === "post" && m.hs != null && !m.cup && m.t >= from && m.t < to).sort((a, b) => a.t.localeCompare(b.t));
  const out = []; let i = 0, prev = null;
  while (i < post.length) {
    const d0 = new Date(post[i].t); d0.setUTCHours(0, 0, 0, 0); const wk = +d0 + 7 * DAY;
    const M = C.fit(matches, d0.toISOString(), Object.assign({}, P, { init: prev })); prev = M;
    while (i < post.length && +new Date(post[i].t) < wk) {
      const m = post[i++], r = C.predict(M, m, { blend: false, elo: opts.elo && opts.elo[m.id] }), y = m.hs > m.as ? 0 : m.hs === m.as ? 1 : 2;
      out.push({ id: m.id, c: m.c, t: m.t, y, model: r.model, dc: r.dc, market: m.o, lh: r.lh, la: r.la, hs: m.hs, as: m.as, nh: M.n[m.h] || 0, na: M.n[m.a] || 0 });
    }
  }
  return out;
};
C.score = function (bt, key, w) {
  let ll = 0, br = 0, hit = 0, k = 0;
  for (const r of bt) {
    let p = key === "model" ? r.model : key === "market" ? r.market : r.market ? r.model.map((v, i) => (1 - w) * v + w * r.market[i]) : null;
    if (!p) continue;
    const q = Math.max(1e-6, p[r.y]); ll -= Math.log(q); br += p.reduce((s, v, i) => s + (v - (i === r.y ? 1 : 0)) ** 2, 0);
    const mx = p.indexOf(Math.max(...p)); if (mx === r.y) hit++; k++;
  }
  return { n: k, logloss: ll / k, brier: br / k, acc: hit / k };
};
C.calib = function (bt, key, w) {
  const B = Array.from({ length: 10 }, () => [0, 0]);
  for (const r of bt) { const p = key === "model" ? r.model : r.market ? r.model.map((v, i) => (1 - w) * v + w * r.market[i]) : null; if (!p) continue; for (let i = 0; i < 3; i++) { const b = Math.min(9, Math.floor(p[i] * 10)); B[b][0] += p[i]; B[b][1] += (r.y === i ? 1 : 0); B[b].n = (B[b].n || 0) + 1; } }
  return B.map((b, i) => ({ bin: i, n: b.n || 0, pred: b.n ? b[0] / b.n : 0, obs: b.n ? b[1] / b.n : 0 }));
};
if (typeof module !== "undefined") module.exports = C; else root.TF = C;
})(this);
