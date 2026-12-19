// Kickwise closed-app alerts. Runs on GitHub Actions every few minutes (see .github/workflows/alerts.yml).
// Reads subscribers from Firestore push/{uid}, watches ESPN scoreboards and sends kick-off, goal, full-time and
// "today's picks" alerts through Firebase Cloud Messaging. Needs the FCM_SERVICE_ACCOUNT secret; without it, it does nothing.
import crypto from "crypto";
const SA = process.env.FCM_SERVICE_ACCOUNT ? JSON.parse(process.env.FCM_SERVICE_ACCOUNT) : null;
if (!SA) { console.log("No FCM_SERVICE_ACCOUNT secret yet: nothing to do."); process.exit(0) }
const PID = SA.project_id, FSB = process.env.FS_BASE || "https://firestore.googleapis.com", FS = `${FSB}/v1/projects/${PID}/databases/(default)/documents`, SITE = "https://psyh0-code.github.io/";
const LEAGUES = ["eng.1", "esp.1", "ger.1", "ita.1", "fra.1", "uefa.champions", "uefa.europa", "uefa.europa.conf", "eng.2", "ned.1", "por.1", "eng.fa", "eng.league_cup", "esp.copa_del_rey", "ger.dfb_pokal", "ita.coppa_italia", "fra.coupe_de_france"];
const RUN_MS = +(process.env.RUN_MS || 270000), POLL_MS = 45000, sleep = ms => new Promise(r => setTimeout(r, ms));
let tok = null, tokAt = 0;
async function token() {
  if (process.env.FAKE_TOKEN) return process.env.FAKE_TOKEN; // tests against the local emulator
  if (tok && Date.now() - tokAt < 50 * 60e3) return tok;
  const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url"), now = Math.floor(Date.now() / 1e3);
  const un = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({ iss: SA.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 });
  const jwt = un + "." + crypto.createSign("RSA-SHA256").update(un).sign(SA.private_key, "base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }) });
  const j = await r.json(); if (!j.access_token) throw new Error("token: " + JSON.stringify(j)); tok = j.access_token; tokAt = Date.now(); return tok;
}
const dec = f => !f ? null : "integerValue" in f ? +f.integerValue : "doubleValue" in f ? +f.doubleValue : "stringValue" in f ? f.stringValue : "booleanValue" in f ? f.booleanValue : "arrayValue" in f ? (f.arrayValue.values || []).map(dec) : "mapValue" in f ? Object.fromEntries(Object.entries(f.mapValue.fields || {}).map(([k, x]) => [k, dec(x)])) : null;
const H = async () => ({ Authorization: "Bearer " + await token(), "Content-Type": "application/json" });
async function subscribers() {
  const out = []; let page = "";
  do { const r = await fetch(`${FS}/push?pageSize=300${page ? "&pageToken=" + page : ""}`, { headers: await H() }); const j = await r.json(); if (!r.ok) throw new Error("subs " + r.status + " " + JSON.stringify(j).slice(0, 200));
    for (const d of j.documents || []) { const f = dec({ mapValue: { fields: d.fields || {} } }); f.doc = d.name; if (f.token) out.push(f) } page = j.nextPageToken || "" } while (page);
  // one entry per device token (a device can have an anonymous and a Google record)
  const by = new Map(); for (const s of out) { const o = by.get(s.token); if (!o || (s.updated || 0) > (o.updated || 0)) by.set(s.token, s) } return [...by.values()];
}
async function getState() { const r = await fetch(`${FS}/state/alerts`, { headers: await H() }); if (r.status === 404) return {}; const j = await r.json(); try { return JSON.parse(dec(j.fields && j.fields.json) || "{}") } catch { return {} } }
async function putState(S) { const cut = Date.now() - 3 * 864e5; for (const k in S) if ((S[k].at || 0) < cut) delete S[k]; await fetch(`${FS}/state/alerts`, { method: "PATCH", headers: await H(), body: JSON.stringify({ fields: { json: { stringValue: JSON.stringify(S) } } }) }) }
let sent = 0, dropped = 0;
async function send(sub, data) {
  const r = await fetch((process.env.FCM_URL || `https://fcm.googleapis.com/v1/projects/${PID}/messages:send`), { method: "POST", headers: await H(), body: JSON.stringify({ message: { token: sub.token, data, webpush: { headers: { Urgency: "high", TTL: "900" } } } }) });
  if (r.ok) { sent++; return }
  const t = await r.text(); if (r.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(t)) { dropped++; await fetch(FSB + "/v1/" + sub.doc, { method: "DELETE", headers: await H() }).catch(() => { }) } else console.log("send failed", r.status, t.slice(0, 200));
}
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, "");
async function board1(lg, d) {
  try { const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg}/scoreboard?dates=${d}`); if (!r.ok) return []; const j = await r.json(); return (j.events || []).map(e => { const c = e.competitions[0], h = c.competitors.find(x => x.homeAway === "home"), a = c.competitors.find(x => x.homeAway === "away"); return { id: e.id, lg, t: e.date, s: c.status.type.state, clk: c.status.displayClock || "", h: h.team.id, a: a.team.id, hn: h.team.shortDisplayName || h.team.displayName, an: a.team.shortDisplayName || a.team.displayName, hs: +h.score || 0, as: +a.score || 0, comp: (j.leagues && j.leagues[0] && j.leagues[0].name) || "" } }) } catch { return [] }
}
// today's games (UTC), plus yesterday's in the first hours after midnight so late games still finish
const board = async lg => { const now = new Date(), L = await board1(lg, ymd(now)); return now.getUTCHours() < 3 ? L.concat(await board1(lg, ymd(new Date(now - 864e5)))) : L };
async function pass(subs, S) {
  const games = (await Promise.all(LEAGUES.map(board))).flat(), teams = new Set(subs.flatMap(s => (s.teams || []).map(String)));
  const mine = games.filter(g => teams.has(String(g.h)) || teams.has(String(g.a))), jobs = [];
  for (const g of mine) {
    const st = S[g.id] || (S[g.id] = { s: g.s, hs: g.hs, as: g.as, at: Date.now(), fresh: 1 }), to = (k, data) => { for (const s of subs) if (s[k] !== false && (s.teams || []).map(String).some(t => t === String(g.h) || t === String(g.a))) jobs.push(send(s, data)) };
    const url = SITE + "?m=" + g.id, first = st.fresh; delete st.fresh;
    if (!first && st.s === "pre" && g.s === "in") to("kick", { title: `Kick-off: ${g.hn} vs ${g.an}`, body: g.comp, tag: g.id + "ko", url });
    if (!first && g.s !== "pre" && (g.hs > st.hs || g.as > st.as)) { const who = g.hs > st.hs ? g.hn : g.an; to("goals", { title: `⚽ Goal for ${who}! ${g.hn} ${g.hs}–${g.as} ${g.an}`, body: `${g.clk} · ${g.comp}`, tag: g.id + "g" + g.hs + "-" + g.as, url }) }
    if (!first && st.s === "in" && g.s === "post") to("goals", { title: `Full time: ${g.hn} ${g.hs}–${g.as} ${g.an}`, body: g.comp, tag: g.id + "ft", url });
    Object.assign(st, { s: g.s, hs: g.hs, as: g.as, at: Date.now() });
  }
  await Promise.all(jobs);
  const soon = games.some(g => g.s === "in" || (g.s === "pre" && +new Date(g.t) - Date.now() < 10 * 60e3 && +new Date(g.t) > Date.now() - 3 * 36e5));
  return soon && mine.length > 0;
}
async function morningPicks(subs, S) {
  // once a day at 08:00-09:59 Ljubljana time: today's picks from the daily model update (push-today.json on the site)
  const lj = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Ljubljana" })), day = lj.toISOString().slice(0, 10);
  if (lj.getHours() < 8 || lj.getHours() > 9 || (S["picks"] && S["picks"].day === day)) return;
  S["picks"] = { day, at: Date.now() };
  let T = null; try { T = await (await fetch(SITE + "push-today.json?d=" + day)).json() } catch { }
  if (!T || T.day !== day || !T.n) return;
  const data = { title: `Today's Kickwise picks: ${T.n}`, body: T.top.join(" · "), tag: "picks" + day, url: SITE + "#picks" };
  await Promise.all(subs.filter(s => s.picks !== false).map(s => send(s, data)));
}
const t0 = Date.now(), subs = await subscribers();
console.log("subscribers", subs.length);
if (!subs.length) process.exit(0);
const S = await getState();
await morningPicks(subs, S);
while (true) { const busy = await pass(subs, S); await putState(S); if (!busy || Date.now() - t0 + POLL_MS > RUN_MS) break; await sleep(POLL_MS) }
console.log("sent", sent, "dropped", dropped);
