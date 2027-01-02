/* A 文字スライドパズル。盤は 3×3・4×4・5×5。入りきらない句は「できている句」として、上の帯に出しておく。余ったマスは、さくらのコマでうめる。 */
import { song, pickOne } from './karuta-puzzle-data.js?20270102-05';
import { makeStage } from './karuta-puzzle-stage.js?20270102-05';
import { scramble, slide, neighbors, isSolved, frozenRows, nextSteps, nextGroup } from './karuta-puzzle-solver.js?20270102-05';
import { L, rm } from './karuta-puzzle-text.js?20270102-05';
import { tipsHTML, adviceHTML } from './karuta-puzzle-tips.js?20270102-05';
const SIZE = { easy: 3, normal: 4, hard: 5 }, STEPS = { easy: 18, normal: 50, hard: 110 }, PAD = '🌸';
// 盤に入れる文字。3×3 は七音の句を1つ、4×4 は下の句、5×5 は初句から四句まで（字余りで入りきらない分は、はじめの文字を先に置いておく）
export function boardLetters(n, diff) {
  const cap = SIZE[diff] ** 2 - 1, ks = song(n).kana.map(k => [...k]), len = a => a.reduce((s, k) => s + ks[k].length, 0); let kus;
  if (diff === 'easy') kus = [pickOne([1, 3, 4])]; else if (diff === 'normal') kus = len([3, 4]) <= cap ? [3, 4] : [2, 3]; else kus = [0, 1, 2, 3];
  const list = kus.flatMap(ku => ks[ku].map((ch, i) => ({ ch, ku, i }))), cells = list.slice(Math.max(0, list.length - cap)); while (cells.length < cap) cells.push({ ch: PAD, ku: -1, i: 0 }); return cells;
}
export function createSlide({ root, n, diff, api }) {
  const N = SIZE[diff], cells = boardLetters(n, diff), want = [...cells.map(c => c.ch), ''], have = cells.map(c => c.ch), first = scramble(N, want, have, STEPS[diff]); let at = [...first], locked = 0, tint = false, token = 0, busy = false, over = false, geo = null, aim = null;
  const stage = makeStage(root, { onTap: id => tap(at.indexOf(id)) });
  cells.forEach((c, t) => stage.piece(t, c.ch === PAD ? '<span class="pz-face"><img src="img/sakura.svg" alt="" draggable="false"></span>' : `<span class="pz-face">${c.ch}${rm(c.ch)}</span>`, `tile ${c.ch === PAD ? 'pad' : ''}`, c.ch === PAD ? L('さくら', 'blossom') : c.ch));
  const okAt = c => at[c] >= 0 && c < want.length - 1 && have[at[c]] === want[c];
  // コツで示したコマ（aim）と行き先の枠。そろったら消す
  function paintAim() {
    if (aim && aim.cells.every(c => okAt(c))) aim = null; root.querySelectorAll('.pz-slot.goal').forEach(e => e.remove()); cells.forEach((c, t) => stage.mark(t, 'aim', !!aim && aim.tiles.includes(t)));
    if (aim && geo) aim.cells.forEach(c => stage.slot(geo.x + (c % N) * geo.s, geo.y + Math.floor(c / N) * geo.s, geo.s, geo.s, 'goal'));
  }
  function paint() {
    paintAim();
    at.forEach((t, c) => { if (t < 0) return; const el = stage.pieces.get(t).el, ok = okAt(c), ku = ok ? cells[c].ku : cells[t].ku; el.classList.toggle('ok', ok); el.classList.toggle('lock', ok && c < locked); for (let k = 0; k < 5; k++) el.classList.toggle(`ku${k}`, ku === k && (ok || tint)); });
    const show = { easy: () => true, normal: l => l.i === 0, hard: () => false }[diff];
    api.strip(song(n).kana.map((k, ku) => `<span class="pz-ku ku${ku}">${[...k].map((ch, i) => { const c = cells.findIndex(x => x.ku === ku && x.i === i), st = c < 0 ? 'given' : okAt(c) ? 'ok' : show({ i }) ? 'dim' : 'off'; return `<i class="${st}">${st === 'off' ? '' : ch}</i>`; }).join('')}</span>`).join(''));
  }
  function place(now) { at.forEach((t, c) => { if (t >= 0) stage.put(t, geo.x + (c % N) * geo.s + geo.g, geo.y + Math.floor(c / N) * geo.s + geo.g, geo.s - geo.g * 2, geo.s - geo.g * 2, now); }); }
  function layout() {
    const { w, h } = stage.size, full = Math.min(w, h, 560), s = Math.floor((full - 12) / N), g = Math.max(1.5, s * .025), x = Math.round((w - s * N) / 2), y = Math.round((h - s * N) / 2); geo = { s, g, x, y }; root.style.setProperty('--fs', `${s * .56}px`); stage.clearSlots();
    want.forEach((ch, c) => { const ku = c < cells.length ? cells[c].ku : -1; stage.slot(x + (c % N) * s + g, y + Math.floor(c / N) * s + g, s - g * 2, s - g * 2, ku >= 0 ? `ku${ku}` : 'none'); }); stage.slot(x - 6, y - 6, s * N + 12, s * N + 12, 'board'); place(true); paintAim();
  }
  function finish() { if (!over && isSolved(at, want, have)) { over = true; at.forEach((t, c) => { if (t >= 0) setTimeout(() => stage.pulse(t, 'flip', 700), c * 45); }); api.done(); return true; } return false; }
  function tap(c) {
    if (over || busy || c < 0) return; const b = at.indexOf(-1), R = v => Math.floor(v / N), line = R(b) === R(c) ? Math.sign(c - b) : b % N === c % N ? Math.sign(c - b) * N : 0;
    if (!line || c < locked) { stage.pulse(at[c], 'shake'); api.snd.ng(); return; }   // 空きと同じ段・列でなければ動かせない
    const was = new Set(at.map((t, i) => (okAt(i) ? i : -1))); let k = 0; for (let p = b; p !== c; p += line) { if (p + line < locked) break; slide(at, p + line); k++; }
    api.move(k); place(); paint(); const fresh = at.findIndex((t, i) => okAt(i) && !was.has(i)); if (fresh >= 0) api.snd.good(fresh % 9); else api.snd.move(); finish();
  }
  function key(e) { const b = at.indexOf(-1), to = { ArrowUp: b + N, ArrowDown: b - N, ArrowLeft: b % N < N - 1 ? b + 1 : -1, ArrowRight: b % N ? b - 1 : -1 }[e.key]; if (to == null) return false; if (to >= 0 && to < N * N) tap(to); return true; }
  function hint(kind) {
    if (over || busy) return false;
    if (kind === 'tint') { if (tint) return false; tint = true; paint(); return true; }
    if (kind === 'fix') {
      locked = frozenRows(at, want, have, N) * N; const path = nextSteps(at, want, have, N, locked); const my = ++token; busy = true; aim = null; root.classList.add('auto');
      const go = () => { if (my !== token) return; if (!path.length) { busy = false; root.classList.remove('auto'); locked = frozenRows(at, want, have, N) * N; paint(); finish(); return; } slide(at, path.shift()); place(); paint(); api.snd.move(); setTimeout(go, 130); }; go(); return true;
    }
    return true;
  }
  paint();
  return { layout, key, hint, par: { easy: { sec: 60, moves: 30 }, normal: { sec: 180, moves: 110 }, hard: { sec: 420, moves: 260 } }[diff], limit: 99, missCost: 0, hints: { tint: L('句を色分け', 'Color the lines'), fix: L('次の文字をそろえて固定', 'Place and lock next'), peek: L('歌を3秒見る', 'See poem for 3 sec') }, get busy() { return busy; },
    // 解き方のコツ：html … 中身、show … 閉じたときに、次のコマと行き先を示す
    tips() { const g = nextGroup(at, want, have, N, locked); return { html: `<div class="pz-now">${adviceHTML(g, have, N)}</div>${tipsHTML(N)}`, show() { aim = g && g.kind !== 'last' ? g : null; paint(); } }; },
    reset() { token++; aim = null; busy = false; root.classList.remove('auto'); at = [...first]; locked = 0; place(); paint(); }, destroy() { token++; stage.destroy(); },
    debug: { N, want, have, get at() { return at; }, tap, neighbors } };
}
