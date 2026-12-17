// Kickwise: refits the rating model off the main thread so the page never freezes while it learns.
importScripts("core.js");
let XM = [];
onmessage = e => {
  const d = e.data;
  if (d.xm) { XM = d.xm; return }
  try { postMessage({ id: d.id, M: TF.fit(XM.length ? d.m.concat(XM) : d.m, d.now, { init: d.init || undefined, dr: d.dr }) }) }
  catch (err) { postMessage({ id: d.id, err: String(err && err.message || err) }) }
};
