/* D タイムアタックの1首。ばらばらの5句を、初句から順に押していく。1枚ずつ、上の列へ飛んでいく。
   やさしい … 初句は置いてある（漢字まじり）。ふつう … 5句（かな）。むずかしい … ほかの歌の句が2枚まざる。 */
import { song, shuffle, fakeKu, RHYTHM } from './karuta-puzzle-data.js?20270102-07';
import { makeStage } from './karuta-puzzle-stage.js?20270102-07';
import { rmLine } from './karuta-puzzle-text.js?20270102-07';
export function createRush({ root, n, diff, api }) {
  const s = song(n), cards = shuffle([...s.kana.map((kana, ku) => ({ kana, kanji: s.kanji[ku], ku, romaji: s.romaji[ku] })).slice(diff === 'easy' ? 1 : 0), ...(diff === 'hard' ? fakeKu(n, 2, s.kana).map(f => ({ kana: f.kana, kanji: f.kanji, ku: -1, romaji: f.romaji })) : [])]).map(c => ({ ...c, at: -1 })); let next = diff === 'easy' ? 1 : 0, over = false, rows = [], tray = [];
  const text = (kana, kanji) => (diff === 'easy' ? kanji : kana), stage = makeStage(root, { onTap: tap }); cards.forEach((c, i) => stage.piece(i, `<span class="pz-face"><span>${text(c.kana, c.kanji)}</span>${rmLine(c.romaji)}</span>`, 'bar', c.kana));
  const place = now => cards.forEach((c, i) => { const q = c.at >= 0 ? rows[c.at] : tray[i]; stage.put(i, q.x, q.y, q.w, q.h, now); });
  function paint() { cards.forEach((c, i) => { const el = stage.pieces.get(i).el; el.classList.toggle('ok', c.at >= 0); for (let k = 0; k < 5; k++) el.classList.toggle(`ku${k}`, c.at === k); }); root.querySelectorAll('.pz-slot.row').forEach(e => e.classList.toggle('next', Number(e.dataset.ku) === next)); }
  function layout() {
    const { w, h } = stage.size, side = w > h * 1.15, rh = Math.min((side ? h : h * .5) / 5.2, 62), rw = Math.min(side ? w * .5 : w - 8, 400), x0 = side ? w * .25 - rw / 2 : (w - rw) / 2, y0 = side ? (h - rh * 5) / 2 : 2, ind = rw * .1; stage.clearSlots(); rows = [0, 1, 2, 3, 4].map(k => ({ x: x0 + (k > 2 ? ind : 0), y: y0 + k * rh + 2, w: rw - ind, h: rh - 5 })); rows.forEach((q, k) => { const g = diff === 'easy' && k === 0; stage.slot(q.x, q.y, q.w, q.h, `row ku${k} ${g ? 'given' : ''}`, g ? `<span>${text(s.kana[0], s.kanji[0])}</span>${rmLine(s.romaji[0])}` : `<small>${RHYTHM[k]}</small>`).dataset.ku = k; });
    const T = side ? { x: w * .52, y: 4, w: w * .48 - 4, h: h - 8 } : { x: 4, y: y0 + rh * 5 + 12, w: w - 8, h: h - rh * 5 - 20 }, tr = Math.ceil(cards.length / 2), cw = Math.min(T.w / 2, 250), ch = Math.min(T.h / tr, 84), ox = T.x + (T.w - cw * 2) / 2, oy = T.y + (T.h - ch * tr) / (side ? 2 : 4); tray = cards.map((c, i) => ({ x: ox + (i === cards.length - 1 && cards.length % 2 ? cw / 2 : (i % 2) * cw) + 4, y: oy + Math.floor(i / 2) * ch + 4, w: cw - 8, h: ch - 8 }));
    const L = diff === 'easy' ? 9 : 8.6; root.style.setProperty('--fs', `${Math.min((cw - 8) / L, rh * .55, 30)}px`); root.style.setProperty('--rm', `${Math.min(11, (cw - 14) / (Math.max(...cards.map(c => c.romaji.length)) * .66))}px`); place(true); paint();
  }
  function put(i) { cards[i].at = next; next++; stage.pieces.get(i).el.style.zIndex = 5; place(); paint(); stage.pulse(i, 'hit', 400); api.snd.good(next); if (next > 4) { over = true; cards.forEach((c, k) => { if (c.at >= 0) setTimeout(() => stage.pulse(k, 'flip', 600), c.at * 50); else stage.mark(k, 'gone'); }); api.done(); } }
  function tap(i) { const c = cards[i]; if (over || c.at >= 0) return; api.move(1); if (c.kana === s.kana[next]) put(i); else { stage.pulse(i, 'shake'); api.snd.ng(); api.miss(); } }
  return { layout, par: { easy: 8, normal: 10, hard: 13 }[diff], need: cards.filter(c => c.ku >= 0).length, hint() { if (over) return false; const i = cards.findIndex(c => c.at < 0 && c.kana === s.kana[next]); stage.pulse(i, 'glow', 900); return true; }, destroy() { stage.destroy(); }, debug: { cards, tap, get next() { return next; }, want: s.kana } };
}
