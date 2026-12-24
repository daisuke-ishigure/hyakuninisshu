/* 百人一首 人物相関図バトルのルール本体（画面・通信とは切り離してある）。かるた麻雀（js/uta-mahjong-core.js）と同じ進み方で、
   「同じ歌の上の句と下の句」の代わりに、「関係のある2人」をそろえる。同じ種（seed）と同じ操作の並びなら、どの画面でも同じ結果になる。

   牌 ＝ 人物の番号。1回に48人（関係のある24組）。手牌は6枚。自分の番のはじめに、7枚になるまで引く（そろえた分はここでもどる）。そろえるのは1つの番に何回でもよく、最後に1枚捨てる。
   操作（文字列）
     m.a.b(.c(.d))  2〜4人をまとめて出す。a は手牌。ほかは手牌か捨て牌で、捨て牌は1枚まで。どの人も、組のだれかと関係があること。3人・4人をまとめて出すと SET_BONUS
     j.a.g  手牌の a を、自分の g 番目の組につなげる（組のだれかと関係があるとき）。1回ごとに JOIN_BONUS
     d.a    a を捨てる               w      上がる（WIN_KINDS 種類そろったとき）
     q.s.a(.b(.c))  席 s が手牌の人たちで、いま捨てられた牌をもらう（早取り。合わせて4人まで）     p  だれももらわない */
import { ALL, KINDS, KEYS, HAND, STARS, WIN_KINDS, WIN_BONUS, QUICK_BONUS, JOIN_BONUS, SET_BONUS, SET_MAX, PAIRS, DECK_LINKS, linkOf } from './soukanzu-data.js?20261224-20';

export const makeRng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const shuffle = (a, rng) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* 使う24組。同じ人は1度だけ。道長と定子の組を先に入れ、あとは種類ごとに決まった数だけ選ぶ。同じ種なら同じ24組 */
const decks = new Map();
export function pickDeck(seed) {
  if (decks.has(seed)) return decks.get(seed);
  const rng = makeRng(seed ^ 0x5bd1e995); let best = null;
  let few = Infinity;
  for (let t = 0; t < 40; t++) {   // 40通りのうち、関係の数が DECK_LINKS にいちばん近いものにする
    const used = new Set(), left = Object.fromEntries(KEYS.map((k) => [k, KINDS[k].deck])), out = [], all = shuffle([...ALL], rng);
    const add = (l) => { if (!l || used.has(l.a) || used.has(l.b) || !left[l.kind]) return; used.add(l.a); used.add(l.b); left[l.kind]--; out.push(l); };
    STARS.forEach((s) => add(all.find((l) => (l.a === s || l.b === s) && !used.has(l.a) && !used.has(l.b))));
    [...KEYS].sort((a, b) => ALL.filter((l) => l.kind === a).length - ALL.filter((l) => l.kind === b).length).forEach((k) => all.forEach((l) => l.kind === k && add(l)));
    const n = Math.abs(deckLinks(out).length - DECK_LINKS) + (PAIRS - out.length) * 100; if (n < few) { few = n; best = out; }
  }
  best.sort((x, y) => KEYS.indexOf(x.kind) - KEYS.indexOf(y.kind)); if (decks.size > 200) decks.clear(); decks.set(seed, best); return best;
}
/* その24組の人どうしの間にある、すべての関係 */
export function deckLinks(pairs) { const s = new Set(pairs.flatMap((l) => [l.a, l.b])); return ALL.filter((l) => s.has(l.a) && s.has(l.b)); }

const LUCK = .4;   // 手牌に組がない人（人間だけ）が引くとき、関係のある牌が来る割合。小学生が飽きないように
export function newGame({ seed, deck, humans = [true, false, false, false], dealer = 0, first = [] }) {
  const st = { rng: makeRng(seed), pairs: pickDeck(deck), humans, log: 0, turn: dealer, phase: 'turn', last: null, over: false, ended: null, winner: -1, turns: [0, 0, 0, 0], drew: [],
    players: Array.from({ length: 4 }, () => ({ hand: [], groups: [], river: [], quick: 0, joins: 0 })) };
  st.wall = shuffle(st.pairs.flatMap((l) => [l.a, l.b]), st.rng);
  for (let k = 0; k < HAND; k++) st.players.forEach((p) => p.hand.push(st.wall.pop()));
  humans.forEach((h, i) => {   // 人間の手牌には、はじめから1組入れておく
    const p = st.players[i]; if (!h || pairsOf(p.hand).length) return;
    for (let j = 0; j < p.hand.length; j++) { const w = st.wall.findIndex((n) => p.hand.some((x) => linkOf(x, n))); if (w < 0) return; const n = st.wall[w], k = p.hand.findIndex((x) => !linkOf(x, n)); if (k < 0) return; [p.hand[k], st.wall[w]] = [n, p.hand[k]]; if (pairsOf(p.hand).length) return; }
  });
  // first … 席0の手牌に、はじめから入れておく人たち（CPU戦だけ。前のふり返りでまちがえた2人をもう一度出す）
  first.forEach((n) => {
    const me = st.players[0].hand, k = me.findIndex((x) => !first.includes(x)), from = [st.wall, ...st.players.slice(1).map((p) => p.hand)].find((l) => l.includes(n));
    if (from && k >= 0) { from[from.indexOf(n)] = me[k]; me[k] = n; }
  });
  begin(st, true);
  return st;
}
export function pairsOf(h) { const out = []; h.forEach((a, i) => h.slice(i + 1).forEach((b) => { const l = linkOf(a, b); if (l) out.push(l); })); return out; }
export const river = (st) => st.players.flatMap((p) => p.river);
export const riverOwner = (st, n) => st.players.findIndex((p) => p.river.includes(n));

/* 番の人が引く。手牌も山もない人は飛ばす。全員なくなったら、おしまい */
function begin(st, fresh) {
  st.phase = 'turn'; st.drew = [];
  for (let i = 0; i < 4; i++) {
    const p = st.players[st.turn];
    while (fresh && p.hand.length < HAND + 1 && st.wall.length) {
      let k = -1;
      if (!st.drew.length && st.humans[st.turn] && !pairsOf(p.hand).length && st.rng() < LUCK) k = st.wall.findIndex((n) => p.hand.some((x) => linkOf(x, n)));
      const n = k >= 0 ? st.wall.splice(k, 1)[0] : st.wall.pop(); p.hand.push(n); st.drew.push(n);
    }
    if (p.hand.length) { if (fresh) st.turns[st.turn]++; return; }
    st.turn = (st.turn + 1) % 4; fresh = true;
  }
  st.over = true; st.ended = 'draw'; st.phase = 'over';
}
export function score(st, i) {
  const p = st.players[i], counts = Object.fromEntries(KEYS.map((k) => [k, 0])); let base = 0;
  p.groups.forEach((g) => g.links.forEach((l) => { counts[l.kind]++; base += l.pts; }));
  const bonus = st.winner === i ? WIN_BONUS : 0, sets = { 3: 0, 4: 0 }; p.groups.forEach((g) => { if (g.set > 2) sets[g.set]++; });   // sets … まとめて出した、3人・4人セットの数（後からつなげた人は数えない）
  const setPts = sets[3] * SET_BONUS[3] + sets[4] * SET_BONUS[4];
  return { counts, base, kinds: KEYS.filter((k) => counts[k]).length, links: p.groups.reduce((s, g) => s + g.links.length, 0), quick: p.quick, joins: p.joins, bonus, sets, total: base + bonus + p.quick * QUICK_BONUS + p.joins * JOIN_BONUS + setPts };
}
export const canWin = (st, i) => !st.over && score(st, i).kinds >= WIN_KINDS;
export const setBonus = (n) => SET_BONUS[n] || 0;
export const topOther = (st, i) => Math.max(...st.players.map((p, k) => k === i ? 0 : score(st, k).total));
/* 全員がつながる順に並べる。つながらない人がいたら null */
export function chain(ids) {
  const out = [ids[0]], rest = ids.slice(1);
  while (rest.length) { const i = rest.findIndex((n) => out.some((x) => linkOf(x, n))); if (i < 0) return null; out.push(rest.splice(i, 1)[0]); }
  return out;
}
export const setLinks = (ids) => ids.flatMap((n, i) => joinLinks({ m: ids.slice(0, i) }, n));
export const joinLinks = (g, n) => g.m.map((x) => linkOf(x, n)).filter(Boolean);
/* いま捨てられた牌をもらえる席 */
export const claimers = (st) => st.phase !== 'claim' ? [] : [1, 2, 3].map((k) => (st.last.from + k) % 4).filter((s) => st.players[s].hand.some((n) => linkOf(n, st.last.id)));

const ids = (list) => list.map(Number), same = (l) => new Set(l).size !== l.length;
export function check(st, act) {
  const [k, ...v] = String(act).split('.'), p = st.players[st.turn];
  if (st.over) return false;
  if (st.phase === 'claim') {
    if (k === 'p') return true;
    const [s, ...h] = ids(v), q = st.players[s];
    return k === 'q' && s !== st.last.from && !!q && h.length > 0 && h.length < SET_MAX && !same(h) && h.every((n) => q.hand.includes(n)) && !!chain([st.last.id, ...h]);
  }
  if (k === 'w') return canWin(st, st.turn);
  const a = ids(v); if (!p.hand.includes(a[0])) return false;
  if (k === 'd') return true;
  if (k === 'm') { const far = a.filter((n) => !p.hand.includes(n)); return a.length > 1 && a.length <= SET_MAX && !same(a) && far.length < 2 && far.every((n) => riverOwner(st, n) >= 0) && !!chain(a); }
  if (k === 'j') return !!p.groups[a[1]] && joinLinks(p.groups[a[1]], a[0]).length > 0;
  return false;
}
/* 操作を1つ進める。戻り値は画面に見せるための出来事 { type, who, tiles, links, group } */
export function apply(st, act) {
  if (!check(st, act)) return null;
  const [k, ...v] = String(act).split('.'), a = ids(v); st.log++;
  if (k === 'p') { const from = st.last.from; st.last = null; st.turn = (from + 1) % 4; begin(st, true); return { type: 'pass', who: from }; }
  const who = k === 'q' ? a.shift() : st.turn, p = st.players[who], out = (l) => { p.hand = p.hand.filter((n) => !l.includes(n)); };
  if (k === 'q') {
    const { id, from } = st.last, tiles = chain([...a, id]) || chain([id, ...a]), links = setLinks(tiles);
    st.players[from].river.pop(); out(tiles); p.groups.push({ m: tiles.slice(), links: links.slice(), set: tiles.length }); p.quick++;
    st.last = null; st.turn = who; begin(st, true);
    return { type: 'claim', who, from, tiles, links, group: p.groups.length - 1 };
  }
  if (k === 'w') { st.over = true; st.ended = 'win'; st.winner = who; st.phase = 'over'; return { type: 'win', who }; }
  if (k === 'd') { out(a); p.river.push(a[0]); st.last = { id: a[0], from: who }; st.phase = 'claim'; return { type: 'discard', who, tiles: a }; }
  if (k === 'j') {
    const g = p.groups[a[1]], links = joinLinks(g, a[0]), tiles = [...g.m, a[0]]; g.m.push(a[0]); g.links.push(...links); p.joins++; out([a[0]]); begin(st, false);
    return { type: 'join', who, tiles, links, group: a[1] };
  }
  const tiles = chain(a), links = setLinks(tiles);
  tiles.forEach((n) => { const o = riverOwner(st, n); if (o >= 0) st.players[o].river = st.players[o].river.filter((x) => x !== n); });
  out(tiles); p.groups.push({ m: tiles.slice(), links: links.slice(), set: tiles.length }); begin(st, false);
  return { type: 'meld', who, tiles, links, group: p.groups.length - 1 };
}
/* あと1種類で上がれるか */
export const oneAway = (st, i) => !st.over && score(st, i).kinds === WIN_KINDS - 1;
/* 勝った人。同点なら、上がった人。それもいなければ、同点の全員 */
export function champions(st) {
  const all = st.players.map((p, i) => score(st, i).total), top = Math.max(...all), best = all.flatMap((t, i) => t === top && top > 0 ? [i] : []);
  return best.includes(st.winner) ? [st.winner] : best;
}
