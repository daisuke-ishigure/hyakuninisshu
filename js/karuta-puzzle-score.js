/* 百人一首パズルの得点と記録。記録は、この端末のブラウザ（localStorage の karuta-puzzle-record）だけに残す。
   { best: { 'slide-easy': { score, time, moves, clears, streak, solved } }, done: [完成した歌の番号], total } */
export const MODES = ['slide', 'ku', 'block', 'time'], DIFFS = ['easy', 'normal', 'hard'];
const KEY = 'karuta-puzzle-record', BASE = { easy: 1000, normal: 2000, hard: 3000 };
export const HINT_COST = { tint: 5, fix: 10, peek: 15 };   // ヒント1回で引く割合（％）
/* 1首の得点：難しさごとの満点から、目安（par）より多くかかった時間・手数と、ヒント・まちがいの分を引く。いちばん低くても満点の1割 */
export function songScore({ diff, sec, moves, par, cost, misses, missCost }) {
  const over = (v, p) => Math.max(0, v / p - 1), cut = Math.min(.3, over(sec, par.sec) * .1) + Math.min(.25, over(moves, par.moves) * .1) + cost / 100 + misses * missCost;
  return Math.round(BASE[diff] * Math.max(.1, 1 - cut) / 10) * 10;
}
export const starsOf = (score, diff) => { const r = score / BASE[diff]; return r >= .9 ? 3 : r >= .6 ? 2 : 1; };
// 苦手札にするか：あきらめた、ヒントをたくさん使った、何度もまちがえた歌は「できなかった」
export const isOwn = ({ gaveUp, hints, misses, limit }) => !gaveUp && hints < 3 && misses < limit;
/* タイムアタックの1首：速さと手数（よけいに押した数）で決まり、連続正解で最大2倍 */
export const comboRate = c => 1 + Math.min(10, Math.max(0, c - 1)) * .1;
export function rushScore({ diff, sec, par, extra, combo }) { return Math.round((({ easy: 100, normal: 150, hard: 200 })[diff] + Math.max(0, Math.round((par - sec) * 12)) - extra * 10) * comboRate(combo) / 10) * 10; }

const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && typeof v === 'object' && !Array.isArray(v)) return { best: v.best && typeof v.best === 'object' ? v.best : {}, done: Array.isArray(v.done) ? [...new Set(v.done.filter(n => Number.isInteger(n) && n > 0 && n < 101))] : [] }; } catch (e) { /* 読めないときは、新しく始める */ } return { best: {}, done: [] }; };
const write = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } };
export const bestOf = (mode, diff) => read().best[`${mode}-${diff}`] || null, doneList = () => read().done;
// 結果を足して、新しくなった記録の名前（score・time・moves・streak・solved）を返す
export function saveResult(mode, diff, { score, time = null, moves = null, streak = 0, solved = null, nums = [], clears = 0 }) {
  const all = read(), k = `${mode}-${diff}`, b = all.best[k] || { clears: 0 }, fresh = [], up = (name, v, better) => { if (v == null) return; if (b[name] == null || better(v, b[name])) { if (b[name] != null || name === 'score') fresh.push(name); b[name] = v; } }, more = (x, y) => x > y, less = (x, y) => x < y;
  if (score > 0) up('score', score, more); up('time', time, less); up('moves', moves, less); up('streak', streak, more); up('solved', solved, more);
  b.clears = (b.clears || 0) + clears; all.best[k] = b; all.done = [...new Set([...all.done, ...nums])].sort((x, y) => x - y); write(all); return fresh;
}
export const clock = sec => { const s = Math.max(0, Math.floor(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
