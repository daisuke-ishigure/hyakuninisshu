/* C 文字ブロック。ちらばった文字を、句ごとの列のマスへはめていく。押すと次のマスへ飛び、つまめば好きなマスへ置ける。合わない文字は、はね返る。
   やさしい … 下の句だけ（文字が薄く見える）。ふつう … 1首ぜんぶ（句のはじめの文字が薄く見える）。むずかしい … 薄い文字なし、にせの文字が6つまざる。 */
import { letters, song, shuffle, fakeLetters, KU_NAME } from './karuta-puzzle-data.js?20270102-05';
import { makeStage } from './karuta-puzzle-stage.js?20270102-05';
import { L, rm } from './karuta-puzzle-text.js?20270102-05';
export function createBlock({ root, n, diff, api }) {
  const all = letters(n), blocks = shuffle([...all.filter(l => diff !== 'easy' || l.ku > 2).map(l => ({ ch: l.ch, ku: l.ku })), ...(diff === 'hard' ? fakeLetters(6, all.map(l => l.ch)).map(ch => ({ ch, ku: -1 })) : [])]).map(b => ({ ...b, slot: -1, fx: 0, fy: 0, home: null }));
  let fill = all.map(l => (diff === 'easy' && l.ku < 3 ? 'given' : -1)), over = false, tint = false, pos = [], geo = null, slots = [];
  const stage = makeStage(root, { onTap: id => tap(id), onDrop: drop, canDrag: id => !over && blocks[id].slot < 0 });
  blocks.forEach((b, i) => stage.piece(i, `<span class="pz-face" style="--r:${(Math.random() * 22 - 11).toFixed(1)}deg">${b.ch}${rm(b.ch)}</span>`, 'block', b.ch));
  const nextSlot = () => fill.indexOf(-1);
  function paint() {
    const nx = nextSlot(); blocks.forEach((b, i) => { const el = stage.pieces.get(i).el, on = b.slot >= 0, ku = on ? all[b.slot].ku : b.ku; el.classList.toggle('ok', on); for (let k = 0; k < 5; k++) el.classList.toggle(`ku${k}`, ku === k && (on || tint)); el.tabIndex = on ? -1 : 0; });
    slots.forEach((e, i) => e.classList.toggle('next', i === nx));
  }
  function layout() {
    const { w, h } = stage.size, side = w > h * 1.15, cols = Math.max(...song(n).kana.map(k => [...k].length)), s = Math.floor(Math.min((side ? w * .52 : w - 8) / (cols + .15), (side ? h : h * .46) / 5.3, 66)), gw = s * cols, x0 = side ? Math.max(4, w * .27 - gw / 2) : (w - gw) / 2, y0 = side ? (h - s * 5.2) / 2 : 2;
    stage.clearSlots(); slots = []; pos = all.map(l => ({ x: x0 + l.i * s, y: y0 + l.ku * s + (l.ku > 2 ? s * .2 : 0) })); all.forEach((l, i) => { const g = fill[i] === 'given', dim = diff === 'easy' || (diff === 'normal' && l.i === 0); slots.push(stage.slot(pos[i].x + 1.5, pos[i].y + 1.5, s - 3, s - 3, `cell ku${l.ku} ${g ? 'given' : ''}`, g || dim ? l.ch : '')); });
    stage.slot(x0 - 6, y0 - 2, gw + 12, s * 5.2 + 4, 'board');
    const T = side ? { x: w * .55, y: 4, w: w * .45 - 4, h: h - 8 } : { x: 4, y: y0 + s * 5.2 + 12, w: w - 8, h: h - y0 - s * 5.2 - 16 }; let size = 0, tc = 1; for (let c = 3; c <= 12; c++) { const v = Math.min(T.w / c, T.h / Math.ceil(blocks.length / c)); if (v > size) { size = v; tc = c; } } size = Math.min(size, s * 1.5, 76);
    const tr = Math.ceil(blocks.length / tc), b = Math.floor(Math.min(size * .84, s * 1.12)), cw = T.w / tc, chh = Math.min(T.h / tr, size * 1.25), oy = T.y + (T.h - chh * tr) / 2; geo = { s, T, b };
    blocks.forEach((k, i) => { if (!k.home) { k.jx = Math.random() - .5; k.jy = Math.random() - .5; } const last = Math.floor(i / tc) === tr - 1, lack = last ? (tr * tc - blocks.length) * cw / 2 : 0; k.auto = { x: T.x + lack + (i % tc + .5) * cw - b / 2 + k.jx * Math.max(0, cw - b * 1.05), y: oy + (Math.floor(i / tc) + .5) * chh - b / 2 + k.jy * Math.max(0, chh - b * 1.05) }; k.home = k.free ? { x: T.x + k.fx * (T.w - b), y: T.y + k.fy * (T.h - b) } : k.auto; });
    root.style.setProperty('--fs', `${s * .6}px`); root.style.setProperty('--bs', `${b * .6}px`); place(true); paint();
  }
  const placeOne = (i, now) => { const b = blocks[i]; if (b.slot >= 0) stage.put(i, pos[b.slot].x + 1.5, pos[b.slot].y + 1.5, geo.s - 3, geo.s - 3, now); else stage.put(i, b.home.x, b.home.y, geo.b, geo.b, now); }, place = now => blocks.forEach((b, i) => placeOne(i, now));
  function set(i, slot) {
    blocks[i].slot = slot; fill[slot] = i; placeOne(i); stage.pulse(i, 'hit', 500); const ku = all[slot].ku, full = all.every((l, k) => l.ku !== ku || fill[k] !== -1); if (full) { api.snd.line(ku); api.say(L(`${KU_NAME[ku]}「${song(n).kana[ku]}」`, `${KU_NAME[ku]} line: ${song(n).romaji[ku]}`)); } else api.snd.good(all[slot].i + 1); paint();
    if (nextSlot() < 0) { over = true; blocks.forEach((b, k) => { if (b.slot >= 0) setTimeout(() => stage.pulse(k, 'flip', 700), b.slot * 28); else stage.mark(k, 'gone'); }); api.done(); }
  }
  function wrong(i) { api.miss(); api.snd.ng(); stage.pulse(i, 'shake'); }
  function tap(i) { const b = blocks[i]; if (over || b.slot >= 0) return; api.move(1); const nx = nextSlot(); if (all[nx].ch === b.ch) set(i, nx); else wrong(i); }
  function drop(i, x, y) {
    const b = blocks[i]; let best = -1, d = geo.s * .8; pos.forEach((p, k) => { if (fill[k] !== -1) return; const v = Math.hypot(p.x + geo.s / 2 - x, p.y + geo.s / 2 - y); if (v < d) { d = v; best = k; } });
    if (best >= 0) { api.move(1); if (all[best].ch === b.ch) set(i, best); else { placeOne(i); wrong(i); } return; }
    const T = geo.T; if (x > T.x && x < T.x + T.w && y > T.y && y < T.y + T.h) { const c = v => Math.max(0, Math.min(1, v)); b.free = true; b.fx = c((x - geo.b / 2 - T.x) / (T.w - geo.b)); b.fy = c((y - geo.b / 2 - T.y) / (T.h - geo.b)); b.home = { x: T.x + b.fx * (T.w - geo.b), y: T.y + b.fy * (T.h - geo.b) }; } placeOne(i);   // 置き場の中なら、並べておける
  }
  function hint(kind) { if (over) return false; if (kind === 'tint') { if (tint) return false; tint = true; paint(); return true; } if (kind === 'fix') { const nx = nextSlot(), i = blocks.findIndex(b => b.slot < 0 && b.ch === all[nx].ch); set(i, nx); return true; } return true; }
  api.strip(''); const count = all.length - fill.filter(f => f === 'given').length;
  return { layout, hint, par: { sec: count * 2.2, moves: count }, limit: 6, missCost: .03, hints: { tint: L('句を色分け', 'Color the lines'), fix: L('次の文字を置く', 'Place the next one'), peek: L('歌を3秒見る', 'See poem for 3 sec') },
    reset() { blocks.forEach(b => { b.slot = -1; b.free = false; b.home = b.auto; stage.mark(blocks.indexOf(b), 'gone', false); }); fill = fill.map(f => (f === 'given' ? f : -1)); place(); paint(); }, destroy() { stage.destroy(); }, debug: { blocks, all, tap, nextSlot, get pos() { return pos; }, get geo() { return geo; } } };
}
