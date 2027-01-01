/* 百人一首 人物相関図バトル：対戦後の「ふり返り3問」を作る（画面とは切り離してある）。
   「Aの親子は、だれ？」の形の3択。関係の名前を選ばせる形にしないのは、「仲間」で「親せき」でもある2人など、正解が2つになることがあるため。
   まちがいの2人は、Aとの関係がデータに1つもなく、時代も離れた人から選ぶ（本当は関係のある人を「まちがい」にしないように） */
import { ALL, PERSON, linkOf } from './soukanzu-data.js?20270101-15';
import { LINKS } from './soukanzu-people.js?20261224-20';
import { L10 } from './soukanzu-en.js?20270101-15';

export const QUIZ = 3;

/* いま席 me が出せる関係 [関係, どこで]。自分の番に捨てる直前か、だれかが捨てた牌をもらわなかったときに調べる */
export const WHERE = { hand: L10('2人とも手牌にいた', 'Both were in your hand'), claim: L10('捨てられた直後に、もらえた', 'You could have taken them right after the discard'), join: L10('出した組に、つなげられた', 'They could have been added to a group you played'), river: L10('捨て牌にいた', 'They were in the discards') };
export function chances(st, me) {
  const p = st.players[me], out = [], add = (a, b, where) => { const l = linkOf(a, b); if (l) out.push([l, where]); };
  if (st.phase === 'claim') { p.hand.forEach((n) => add(n, st.last.id, 'claim')); return out; }
  p.hand.forEach((a, i) => p.hand.slice(i + 1).forEach((b) => add(a, b, 'hand')));
  p.hand.forEach((a) => p.groups.forEach((g) => g.m.forEach((b) => add(a, b, 'join'))));
  p.hand.forEach((a) => st.players.forEach((q) => q.river.forEach((b) => add(a, b, 'river'))));
  return out;
}
const ASK = {
  oya: [L10('の親か子は、だれ？', ': who is their parent or child?')], shin: [L10('の兄弟か親せきは、だれ？', ': who is their sibling or relative?')], fufu: [L10('の夫婦・恋人の相手は、だれ？', ': who is their spouse or lover?')], nushi: [L10('と「仕える」関係の人は、だれ？', ': who is linked to them by court service?')],
  shi: [L10('と、先生と弟子の関係の人は、だれ？', ': who is their teacher or pupil?')], tomo: [L10('の仲間は、だれ？', ': who is their friend?')], riv: [L10('のライバルは、だれ？', ': who is their rival?')]
};
export const askText = (kind) => ASK[kind][0];

/* ゲームに出さない関係もふくめて、つながりのある相手 */
const KNOWN = {}; const tie = (a, b) => { (KNOWN[a] = KNOWN[a] || new Set()).add(b); (KNOWN[b] = KNOWN[b] || new Set()).add(a); };
LINKS.forEach(([a, b]) => tie(a, b)); ALL.forEach((l) => tie(l.a, l.b));
/* 時代の目安：歌人は番号（だいたい時代順）、ほかの人物は、つながりのある歌人の番号の平均 */
const GAP = 15, when = (n) => { if (n <= 100) return n; const p = [...(KNOWN[n] || [])].filter((x) => x <= 100); return p.length ? p.reduce((s, x) => s + x, 0) / p.length : null; };
export const apart = (a, b) => !(KNOWN[a] && KNOWN[a].has(b)) && when(a) !== null && when(b) !== null && Math.abs(when(a) - when(b)) >= GAP;

/* 一族：親子・兄弟・親せきをたどった集まり。藤原氏と、皇室（皇室から分かれた源氏・平氏・在原氏などをふくむ）は、それぞれ1つにまとめる。遠い子孫も「親せき」と言えるので、親せきの問題では、同じ一族を「まちがい」にしない */
const FUJIWARA = [25, 27, 44, 45, 53, 57, 62, 63, 64, 76, 79, 81, 83, 87, 88, 90, 91, 94, 95, 96, 97, 98, 103], ROYAL = [12, 14, 16, 17, 39, 40, 66], CLAN = {}, root = (n) => CLAN[n] === undefined || CLAN[n] === n ? n : root(CLAN[n]), join = (a, b) => { CLAN[root(a)] = root(b); };
LINKS.forEach(([a, b, t]) => { if (['oya', 'sib', 'kin'].includes(t)) join(a, b); }); ALL.forEach((l) => { if (l.kind === 'oya' || l.kind === 'shin') join(l.a, l.b); });
Object.values(PERSON).forEach(({ n, ja: name }) => { if (name.startsWith('藤原') || FUJIWARA.includes(n)) join(n, 101); if (/天皇|親王|^源|^平/.test(name) || ROYAL.includes(n)) join(n, 104); });
const sameClan = (a, b) => root(a) === root(b);

const mix = (l, rand) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/* 「待賢門院」と「待賢門院堀川」のように、名前だけで答えが分かる組は出さない */
const hintName = (l) => { const a = PERSON[l.a].ja, b = PERSON[l.b].ja; return a.includes(b) || b.includes(a); };
/* lost … 出せたのに出さなかった関係（見つけやすかった順）、mine … 自分が見つけた関係、others … 相手が見つけた関係、people … 使った48人、miss … 前にまちがえた関係の key。
   前にまちがえたもの → 出さなかったもの2つ → 自分の → 残りの出さなかったもの → 相手の、の順に選び、同じ人・同じ種類はなるべく続けない。戻り値 [{ link, who, answer, choices }] */
export function makeQuiz({ mine, others, lost = [], people, miss = [], rand = Math.random }) {
  const seen = new Set(), pool = [...lost.map((l, i) => [l, i < 2 ? 1 : 3]), ...mix(mine, rand).map((l) => [l, 2]), ...mix(others, rand).map((l) => [l, 4])].filter(([l]) => !hintName(l) && !seen.has(l.key) && seen.add(l.key))
    .map(([l, r]) => [l, miss.includes(l.key) ? 0 : r]).sort((a, b) => a[1] - b[1]);
  const out = [], kinds = new Set(), used = new Set();
  for (const strict of [true, false]) for (const [l] of pool) {
    if (out.length >= QUIZ) break;
    if (out.some((q) => q.link === l) || (strict && (kinds.has(l.kind) || used.has(l.a) || used.has(l.b)))) continue;
    for (const [who, answer] of mix([[l.a, l.b], [l.b, l.a]], rand)) {
      const wrong = mix(people.filter((n) => n !== who && n !== answer && apart(who, n) && !(l.kind === 'shin' && sameClan(who, n))), rand).slice(0, 2); if (wrong.length < 2) continue;
      out.push({ link: l, who, answer, choices: mix([answer, ...wrong], rand) }); kinds.add(l.kind); used.add(l.a); used.add(l.b); break;
    }
  }
  return out;
}
