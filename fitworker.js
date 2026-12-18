// Kickwise: refits the rating model off the main thread so the page never freezes while it learns.
importScripts("core.js");
let XM = [];
onmessage = e => {
  const d = e.data;
  if (d.xm) { XM = d.xm; return }
  if (d.sim) { try { postMessage({ sim: d.sim, res: TF.simulate(d.M, d.tab, d.fx, d.n) }) } catch (err) { postMessage({ sim: d.sim, err: String(err) }) } return }
  if (d.def) Object.assign(TF.DEF, d.def);
  // pre-match view of a finished match: refit as of its kickoff (only when the daily build has no stored prediction)
  if (d.pre) { try { const M0 = TF.fit(XM.length ? d.m.concat(XM) : d.m, d.t, { init: d.init || undefined, dr: d.dr }), p = TF.predict(M0, d.match, { blend: false }); postMessage({ pre: d.pre, model: p.model, lh: p.lh, la: p.la }) } catch (err) { postMessage({ pre: d.pre, err: String(err) }) } return }
  try { postMessage({ id: d.id, M: TF.fit(XM.length ? d.m.concat(XM) : d.m, d.now, { init: d.init || undefined, dr: d.dr }) }) }
  catch (err) { postMessage({ id: d.id, err: String(err && err.message || err) }) }
};
