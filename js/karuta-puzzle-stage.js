/* 百人一首パズルの盤面。コマ・札・ブロックは、どのモードでも Piece で、位置はここで動かす（transform なので、なめらかに動く）。
   stage.slot(x, y, w, h, cls, html) … 置く所の枠、stage.piece(id, html, cls) … 動かす物、stage.put(id, x, y, w, h) … 動かす
   onTap(id) … 押した、onDrop(id, x, y) … つまんで放した（x・y は盤面の中での真ん中の位置）、canDrag(id) … つまめるか */
export function makeStage(root, { onTap, onDrop = null, canDrag = () => false }) {
  root.innerHTML = ''; const pieces = new Map(); let drag = null, dead = false;
  const show = p => { p.el.style.transform = `translate(${p.x}px, ${p.y}px)`; };
  const stage = {
    root, pieces,
    get size() { return { w: root.clientWidth, h: root.clientHeight }; },
    slot(x, y, w, h, cls = '', html = '') { const e = document.createElement('div'); e.className = `pz-slot ${cls}`; e.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`; e.innerHTML = html; root.prepend(e); return e; },
    clearSlots() { root.querySelectorAll('.pz-slot').forEach(e => e.remove()); },
    piece(id, html, cls, label) {
      const el = document.createElement('button'); el.type = 'button'; el.className = `pz-piece ${cls}`; el.innerHTML = html; if (label) el.setAttribute('aria-label', label);
      const p = { id, el, x: 0, y: 0, w: 0, h: 0 }; pieces.set(id, p); root.append(el);
      el.addEventListener('pointerdown', e => down(e, p)); el.addEventListener('click', e => { if (!e.detail && !dead) onTap(id); });   // キーボードの Enter・スペース
      return el;
    },
    put(id, x, y, w, h, now = false) {
      const p = pieces.get(id); if (!p) return; const size = p.w !== w || p.h !== h; if (drag && drag.p === p) endDrag();
      if (now || size) p.el.classList.add('still'); Object.assign(p, { x, y, w, h }); if (size) { p.el.style.width = `${w}px`; p.el.style.height = `${h}px`; } show(p); if (now || size) { void p.el.offsetWidth; p.el.classList.remove('still'); }
    },
    remove(id) { const p = pieces.get(id); if (p) { p.el.remove(); pieces.delete(id); } },
    mark(id, cls, on = true) { const p = pieces.get(id); if (p) p.el.classList.toggle(cls, on); },
    pulse(id, cls, ms = 450) { const p = pieces.get(id); if (!p) return; p.el.classList.remove(cls); void p.el.offsetWidth; p.el.classList.add(cls); setTimeout(() => p.el.classList.remove(cls), ms); },
    cancelDrag() { if (drag) { const p = drag.p; endDrag(); show(p); } },
    destroy() { dead = true; if (drag) endDrag(); off(); pieces.clear(); root.innerHTML = ''; },
  };
  function down(e, p) {
    if (dead || e.button || drag) return; e.preventDefault(); p.el.focus({ preventScroll: true });
    drag = { p, id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved) { if (Math.hypot(dx, dy) < 7) return; drag.moved = true; if (canDrag(drag.p.id)) { drag.on = true; drag.p.el.classList.add('drag'); } }
    if (drag.on) { drag.dx = dx; drag.dy = dy; drag.p.el.style.transform = `translate(${drag.p.x + dx}px, ${drag.p.y + dy}px) scale(1.06)`; }
  }
  function endDrag() { if (!drag) return; drag.p.el.classList.remove('drag'); drag = null; }
  function up(e) {
    if (!drag || e.pointerId !== drag.id) return; const d = drag, p = d.p; endDrag(); if (dead) return;
    if (e.type === 'pointercancel') { show(p); return; }
    if (d.on) { show(p); if (onDrop) onDrop(p.id, p.x + d.dx + p.w / 2, p.y + d.dy + p.h / 2); } else onTap(p.id, d.moved ? { dx: e.clientX - d.x, dy: e.clientY - d.y } : null);
  }
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  const off = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  return stage;
}
