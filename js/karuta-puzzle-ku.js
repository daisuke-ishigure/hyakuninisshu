/* B 句並べ替え。縦書きの短冊を、右から初句・二句・三句・四句・結句の順に並べる。つまんで動かすか、2枚を順に押すと入れかわる。
   やさしい … 初句は置いてあり、合った短冊はすぐに決まる。ふつう … 「確かめる」で答え合わせ。むずかしい … ほかの歌の短冊が2枚まざる。 */
import { song, shuffle, fakeKu, RHYTHM, KU_NAME } from './karuta-puzzle-data.js?20270102-07';
import { makeStage } from './karuta-puzzle-stage.js?20270102-07';
import { L, rmLine, showRomaji } from './karuta-puzzle-text.js?20270102-07';
export function createKu({ root, n, diff, api }) {
  const s = song(n), cards = s.kana.map((kana, ku) => ({ ku, kana, kanji: s.kanji[ku], romaji: s.romaji[ku] })); if (diff === 'hard') cards.push(...fakeKu(n, 2, s.kana).map(f => ({ ku: -1, kana: f.kana, kanji: f.kanji, romaji: f.romaji })));
  const M = cards.length, good = (at, p) => p < 5 && cards[at[p]].kana === s.kana[p], start = (() => { for (;;) { const a = diff === 'easy' ? [0, ...shuffle([1, 2, 3, 4])] : shuffle([...cards.keys()]); if (![0, 1, 2, 3, 4].some(p => good(a, p) && !(diff === 'easy' && p === 0))) return a; } })();
  let at = [...start], locked = new Set(diff === 'easy' ? [0] : []), sel = null, over = false, tint = false, spots = [];
  const stage = makeStage(root, { onTap: tap, onDrop: drop, canDrag: id => !over && !locked.has(at.indexOf(id)) });
  cards.forEach((c, i) => stage.piece(i, `<span class="pz-face"><span class="pz-v">${diff === 'easy' ? c.kanji : c.kana}</span>${rmLine(c.romaji)}<em></em></span>`, 'tanzaku', c.kana));
  function paint() { at.forEach((id, p) => { const el = stage.pieces.get(id).el, c = cards[id], ok = locked.has(p) || over; el.classList.toggle('ok', ok && p < 5); el.classList.toggle('sel', sel === id); el.classList.toggle('out', p >= 5); for (let k = 0; k < 5; k++) el.classList.toggle(`ku${k}`, c.ku === k && ok); el.classList.toggle('up', tint && !ok && c.ku >= 0 && c.ku < 3); el.classList.toggle('low', tint && !ok && c.ku > 2); el.querySelector('em').textContent = tint && !ok ? (c.ku < 0 ? L('他の歌', 'Other') : `${c.ku < 3 ? L('上・', 'Upper ') : L('下・', 'Lower ')}${RHYTHM[c.ku]}`) : ''; }); }
  const place = now => at.forEach((id, p) => { const q = spots[p]; stage.put(id, q.x, q.y, q.w, q.h, now); });
  function layout() {
    const { w, h } = stage.size, side = M > 5 && w > h * 1.1, rows = M > 5 && !side ? 2 : 1, gap = Math.min(12, w * .018), cols = side ? M + .5 : 5, top = 26, cw = Math.min((w - gap * 6) / cols - gap, 104), ch = Math.min((h - top) / rows - 30, cw * 4.6, 430), tot = side ? M * (cw + gap) + cw * .5 : 5 * (cw + gap), x0 = (w + tot) / 2, y0 = Math.max(top, (h - rows * (ch + 30)) / 2 + top - 12); stage.clearSlots(); spots = [];
    for (let p = 0; p < M; p++) { const out = p >= 5; let x, y = y0; if (!out) x = x0 - (p + 1) * (cw + gap); else if (side) x = x0 - (p + 1) * (cw + gap) - cw * .5; else { x = w / 2 + (p === 5 ? gap / 2 : -cw - gap / 2); y = y0 + ch + 34; } spots.push({ x, y, w: cw, h: ch }); stage.slot(x, y, cw, ch, out ? 'tray' : `ku${p}`); stage.slot(x - gap / 2, y - 25, cw + gap, 22, 'cap', out ? L('置き場', 'Spare') : `${KU_NAME[p]}<b>${RHYTHM[p]}</b>`); }
    const longest = Math.max(...cards.map(c => [...c.kana].length)); root.style.setProperty('--fs', `${Math.min((ch - 46) / longest / 1.06, cw * (diff === 'easy' ? .44 : .56) * (showRomaji() ? .86 : 1))}px`); root.style.setProperty('--em', `${Math.min(11, cw * .185)}px`); place(true);
  }
  function swap(a, b) {
    if (a === b || locked.has(a) || locked.has(b)) { sel = null; paint(); return; }
    [at[a], at[b]] = [at[b], at[a]]; sel = null; api.move(1); let fresh = false; if (diff === 'easy') [a, b].forEach(p => { if (good(at, p)) { locked.add(p); stage.pulse(at[p], 'hit', 600); fresh = true; } }); if (fresh) api.snd.good(locked.size + 1); else api.snd.move(); place(); paint(); finish();
  }
  function finish() { if (over || ![0, 1, 2, 3, 4].every(p => good(at, p))) return; over = true; paint(); for (let p = 0; p < 5; p++) setTimeout(() => stage.pulse(at[p], 'flip', 700), p * 110); api.done(); }
  function tap(id) { if (over) return; const p = at.indexOf(id); if (locked.has(p)) { stage.pulse(id, 'shake'); return; } if (sel == null) { sel = id; api.snd.pick(); paint(); return; } if (sel === id) { sel = null; paint(); return; } swap(at.indexOf(sel), p); }
  function drop(id, x, y) { const from = at.indexOf(id); let best = from, d = 1e9; spots.forEach((q, p) => { const v = Math.hypot(q.x + q.w / 2 - x, (q.y + q.h / 2 - y) * .5); if (v < d && Math.abs(q.x + q.w / 2 - x) < q.w) { d = v; best = p; } }); swap(from, best); }
  function check() { if (over) return; sel = null; let bad = 0; for (let p = 0; p < 5; p++) if (good(at, p)) { if (!locked.has(p)) { locked.add(p); stage.pulse(at[p], 'hit', 600); } } else { bad++; stage.pulse(at[p], 'shake'); } api.miss(); api.snd.ng(); api.say(bad === 5 ? L('まだ、合っている短冊はありません', 'None are in place yet') : L(`${5 - bad}枚、合っています。あと${bad}枚`, `${5 - bad} in place, ${bad} to go`)); paint(); }
  function hint(kind) {
    if (over) return false; if (kind === 'tint') { if (tint) return false; tint = true; paint(); return true; }
    if (kind === 'fix') { sel = null; let n = 0; for (let p = 0; p < 5; p++) if (good(at, p) && !locked.has(p)) { locked.add(p); stage.pulse(at[p], 'hit', 600); n++; } if (!n) { const p = [0, 1, 2, 3, 4].find(q => !locked.has(q)), from = at.findIndex(id => cards[id].kana === s.kana[p]); [at[p], at[from]] = [at[from], at[p]]; locked.add(p); stage.pulse(at[p], 'hit', 600); } api.snd.good(locked.size + 1); place(); paint(); finish(); return true; }
    return true;
  }
  api.strip(diff === 'easy' ? `<span class="pz-clue"><b>${L('歌の意味', 'In English')}</b>${s.modern}</span>` : ''); paint();
  return { layout, hint, check: diff === 'easy' ? null : check, par: { easy: { sec: 30, moves: 4 }, normal: { sec: 45, moves: 5 }, hard: { sec: 60, moves: 6 } }[diff], limit: 3, missCost: .05, hints: { tint: L('上の句・下の句と音の数', 'Upper/lower & 5-7'), fix: L('正しい句を固定', 'Lock correct ones'), peek: L('歌を3秒見る', 'See poem for 3 sec') },
    reset() { at = [...start]; locked = new Set(diff === 'easy' ? [0] : []); sel = null; place(); paint(); }, destroy() { stage.destroy(); }, debug: { cards, get at() { return at; }, get spots() { return spots; }, want: s.kana, tap } };
}
