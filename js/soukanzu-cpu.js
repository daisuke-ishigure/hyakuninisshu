/* 百人一首 人物相関図バトル：コンピューターの考え方。CPU戦でもオンラインでも、これを使う。強さで変わるのは「気づく割合」と「捨てる牌の選び方」。
   人間が何もできないうちに終わらないように、人間の番が min 回来て、関係を links つ作るまで（作れなくても max 回まで）は、上がりになる種類を取らない */
import { KINDS, WIN_KINDS, WIN_BONUS, SET_MAX, JOIN_BONUS, linkOf, near } from './soukanzu-data.js?20261224-20';
import { score, canWin, topOther, joinLinks, setLinks, setBonus, river } from './soukanzu-core.js?20261224-20';

/* hand・claim・pick … 気づく割合、noise … 捨てる牌選びのぶれ、keep … 2人だけのときに、すぐ出さずにためておく割合 */
export const CPU = {
  easy:   { hand: .6,  claim: .3, pick: .2, noise: 8, keep: .05 },
  normal: { hand: .85, claim: .6, pick: .4, noise: 3, keep: .3 },
  hard:   { hand: 1,   claim: .95, pick: .9, noise: 0, keep: .4 },
};
const WAIT = { easy: { min: 5, links: 4, max: 9, lead: 0 }, normal: { min: 4, links: 3, max: 7, lead: 2 }, hard: { min: 4, links: 2, max: 5, lead: 3 } };
function may(st, who, links, level) {
  const o = WAIT[level], hs = st.humans.map((h, i) => h ? i : -1).filter((i) => i >= 0); if (!hs.length) return true;
  const t = Math.min(...hs.map((i) => st.turns[i])), mine = Math.min(...hs.map((i) => score(st, i).links));
  if (st.humans[who] || t >= o.max || (t >= o.min && mine >= o.links)) return true;
  const s = score(st, who), k = new Set(Object.keys(s.counts).filter((c) => s.counts[c])); links.forEach((l) => k.add(l.kind));
  return s.links < mine + o.lead && k.size < WIN_KINDS;
}
const value = (st, who, links) => { const c = score(st, who).counts; return links.reduce((v, l) => v + l.pts + (c[l.kind] ? 0 : 4), 0); };

/* 出せる2〜4人の組をすべて（手牌と、捨て牌1枚まで） */
function sets(hand, far) {
  const seen = new Set(), out = []; let now = hand.map((n) => [n]);
  for (let k = 2; k <= SET_MAX; k++) {
    const next = [];
    now.forEach((t) => [...hand, ...(t.every((n) => hand.includes(n)) ? far : [])].forEach((n) => { if (t.includes(n) || !t.some((x) => linkOf(x, n))) return; const u = [...t, n], key = [...u].sort().join(); if (seen.has(key)) return; seen.add(key); next.push(u); out.push(u); }));
    now = next;
  }
  return out;
}
/* 自分の番の1手 */
export function choose(st, who, level, rand = Math.random) {
  const o = CPU[level] || CPU.normal, p = st.players[who];
  if (canWin(st, who) && (level === 'easy' || score(st, who).total + WIN_BONUS >= topOther(st, who) || !st.wall.length)) return 'w';
  const list = [], add = (act, links, rate, plus = 0) => { if (may(st, who, links, level) && rand() < rate) list.push([value(st, who, links) + plus, act]); };
  sets(p.hand, river(st)).forEach((t) => add(`m.${t.join('.')}`, setLinks(t), t.every((n) => p.hand.includes(n)) ? o.hand : o.pick, setBonus(t.length)));
  p.hand.forEach((a) => p.groups.forEach((g, i) => { const l = joinLinks(g, a); if (l.length) add(`j.${a}.${i}`, l, o.hand * .6, JOIN_BONUS); }));
  if (list.length && st.wall.length > 6 && !list.some(([, a]) => a[0] === 'j' || a.split('.').length > 3) && rand() < o.keep) list.length = 0;   // もう1人来るのを待つ
  if (list.length) return list.sort((a, b) => b[0] - a[0])[0][1];
  // 捨てる：まだ出ていない相方が少ない人から
  const gone = new Set(st.players.flatMap((q) => q.groups.flatMap((g) => g.m))), all = new Set(st.pairs.flatMap((l) => [l.a, l.b]));
  let best = p.hand[0], low = Infinity;
  p.hand.forEach((a) => {
    let v = (rand() - .5) * o.noise; near(a).forEach((b) => { if (all.has(b) && !gone.has(b)) v += KINDS[linkOf(a, b).kind].pts * (p.hand.includes(b) ? 6 : 1); });
    if (v < low) { low = v; best = a; }
  });
  return `d.${best}`;
}
/* いま捨てられた牌をもらうか。もらうなら操作、もらわないなら null */
export function claim(st, who, level, rand = Math.random) {
  if (rand() >= (CPU[level] || CPU.normal).claim) return null;
  const id = st.last.id, p = st.players[who], c = sets(p.hand, [id]).filter((t) => t.includes(id) && may(st, who, setLinks(t), level)).map((t) => [value(st, who, setLinks(t)) + setBonus(t.length), t.filter((n) => n !== id)]).sort((a, b) => b[0] - a[0]);
  return c.length ? `q.${who}.${c[0][1].join('.')}` : null;
}
