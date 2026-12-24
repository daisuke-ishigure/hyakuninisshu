/* 百人一首 かるた海上綱引きの操作。dir … 重心をうつす向き（−1 うしろ・0・1 前）。
   キー（←→・A D）と画面のボタンの両方から入る。はなし忘れが残らないよう、画面を離れたとき・試合が終わったときは release() で全部はなす。 */
const KEYS = { ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1 };
export function createInput({ active, onBrace, onPower }) {
  const held = new Map(), els = [], I = { dir: 0 }; let order = 0;
  const calc = () => { let v = 0, o = -1; held.forEach(h => { if (h.o > o) { o = h.o; v = h.d; } }); I.dir = v; els.forEach(([el, d]) => el.classList.toggle('on', [...held.values()].some(h => h.d === d))); };   // 両方押したら、あとから押したほう
  const down = (id, d) => { if (!held.has(id)) { held.set(id, { d, o: ++order }); calc(); } }, up = id => { if (held.delete(id)) calc(); };
  I.release = () => { held.clear(); calc(); };
  I.button = (el, d) => {
    els.push([el, d]); el.addEventListener('pointerdown', e => { if (e.button || !active()) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (x) { /* とらえられなくても動く */ } down(`p${e.pointerId}`, d); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(k => el.addEventListener(k, e => up(`p${e.pointerId}`))); el.addEventListener('contextmenu', e => e.preventDefault());
  };
  document.addEventListener('keydown', e => {
    if (!active() || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key in KEYS) { e.preventDefault(); if (!e.repeat) down(`k${e.code}`, KEYS[e.key]); } else if (e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); if (!e.repeat) onBrace(); } else if (e.key === 'ArrowUp') { e.preventDefault(); if (!e.repeat) onPower(); }
  });
  document.addEventListener('keyup', e => { up(`k${e.code}`); if (e.key === ' ' && active()) e.preventDefault(); }); window.addEventListener('blur', I.release); document.addEventListener('visibilitychange', () => { if (document.hidden) I.release(); });
  return I;
}
