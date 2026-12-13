/* 百人一首 かるた麻雀（karuta-mahjong.html・karuta-mahjong_en.html）のルール本体。画面（js/uta-mahjong.js）とは切り離してあり、
   「だれが・何をしたか」だけで局が進む（いまはプレイヤー1人＋ロボット3人。あとで人どうしの対戦にするときも、この形のまま使える）。

   牌：使う歌（20首）× 上の句・下の句。牌の番号 id ＝ 歌番号 × 2 ＋（上の句 0・下の句 1）。相方は id ^ 1。
   手牌：いつも handSize 枚。自分の番に1枚引いて1枚多くなり、1枚捨てて次の人へ。
   歌合わせ：同じ歌の上の句と下の句がそろったら場に出す（＝1首できあがり＝1セット）。減った分は山から引き直す。
   ほかの人が捨てた牌が、手牌の牌の相方なら、その場でもらって歌合わせにできる（そのあと自分の番になり、1枚捨てる）。
   この「早取り」は難しいので、1回ごとに QUICK_BONUS 点（だれでも）。
   場から拾う：自分の番には、場（だれかの捨て牌）にある牌と手牌の相方でも歌合わせにできる。だから捨てた牌も生きている。
   点：1首ごとに、種類の点（POINTS）。同じ種類の2首目からも入る。
   あがり：6種類のうち WIN_KINDS 種類がそろったら、あがれる。あがった人には WIN_BONUS 点。その回はそこで終わる。
   勝ち：点（ボーナスこみ）がいちばん高い人。先にあがっても、点で負ければ負け。同点なら、あがった人の勝ち。
   山がなくなったら、引かずに手牌だけで続ける。だれもあがらないまま全員の手牌がなくなったら流局（できた歌の点は入る） */

export const PLAYERS = 4;
// 歌人の種類。1人1種類だけ。二つに当てはまる人は、点の高いほうに入れる（小野小町・遍昭・喜撰 → 六歌仙、持統天皇 → 天皇）
export const CATS = ['editor', 'tenno', 'rokkasen', 'hime', 'bozu', 'other'];
export const POINTS = { editor: 10, tenno: 7, rokkasen: 6, hime: 5, bozu: 3, other: 2 }   // その他は、そろえる機会が一番多いので2点（1点だと手ごたえが小さい）;
// 特別な1首：97番・権中納言定家。百人一首の編者として、1首だけの種類（editor）にする。必ず使う歌に入る
export const SPECIAL = 97;
export const WIN_KINDS = 3;
export const WIN_BONUS = 5;
export const QUICK_BONUS = 1;   // 捨てられた直後にもらう（早取り）1回ごと
// 早取りの待ち時間（ミリ秒、速さ×1のとき）。弱いほど長く待つ（小学生でも間に合うように）
export const CLAIM_MS = { easy: 2000, normal: 1500, hard: 1000 };
// 使う20首の、種類ごとの歌の数と、手牌の枚数。6種類が必ず入り、3種類を集められるように、数の少ない種類を多めにする
export const DECK = { editor: 1, tenno: 2, rokkasen: 2, hime: 3, bozu: 3, other: 9 };
export const HAND = 5;

// 歌人の種類（人物図鑑 js/zukan.js の「身分・職業」と絵に合わせる）。ここに無い歌は「その他」
const MEMBERS = {
  editor: [SPECIAL],
  tenno: [1, 2, 13, 15, 68, 77, 99, 100],
  rokkasen: [8, 9, 12, 17, 22],                        // 百人一首にいるのは5人（大友黒主はいない）
  hime: [19, 38, 53, 54, 56, 57, 58, 59, 60, 61, 62, 65, 67, 72, 80, 88, 89, 90, 92],
  bozu: [10, 21, 47, 66, 69, 70, 82, 85, 86, 87, 95],
};
const CAT = {};
Object.entries(MEMBERS).forEach(([c, ns]) => ns.forEach(n => { CAT[n] = c; }));

export const catOf = n => CAT[n] || 'other';
// 牌に描く種類。編者（定家）の牌は金色の特別な札なので（ユーザーの希望、2026-12-12）、牌でも「編者」と出す
export const faceCat = n => catOf(n);
export const poemOf = id => id >> 1;
export const isUpper = id => (id & 1) === 0;
export const mateOf = id => id ^ 1;

export function shuffle(a, rng = Math.random) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export const newOrder = (rng = Math.random) => shuffle(Array.from({ length: 100 }, (_, i) => i + 1), rng);
// 使う歌。order（1〜100 を並べ替えたもの）の前から、種類ごとに決まった数だけ取る
export const pickPoems = order => CATS.flatMap(c => order.filter(n => catOf(n) === c).slice(0, DECK[c])).sort((a, b) => a - b);
// 別の歌に入れ替える：苦手札 → まだ出会っていない歌 → 出会った歌 → いまの20首 の順に並べ直す（7回ほどで100首すべてに出会える）。
// met … 出会った歌。weak … 苦手札（js/karuta-analysis.js の weakList の順。ほかのゲームと共通の記録）。種類ごとの数（DECK）を超える分は入らない
export function nextOrder(order, met, rng = Math.random, weak = []) {
  const w = weak.filter(n => order.includes(n)), now = new Set(pickPoems(order)), rest = order.filter(n => !now.has(n) && !w.includes(n));
  return [...w, ...rest.filter(n => !met.includes(n)), ...rest.filter(n => met.includes(n)), ...shuffle([...now].filter(n => !w.includes(n)), rng)];
}

export function scoreOf(poems) {
  const counts = Object.fromEntries(CATS.map(c => [c, 0]));
  poems.forEach(n => { counts[catOf(n)]++; });
  return { counts, kinds: CATS.filter(c => counts[c]).length, total: CATS.reduce((s, c) => s + counts[c] * POINTS[c], 0) };
}

// 組の牌の引きやすさ：手牌に組がないとき、山から手牌の相方を引く割合 [プレイヤー, 相手]。0 なら、まったくの運だけ。
// 効くのは、1つの番の最初に引くときだけ（続けて何組もそろって、相手が何もしないうちに終わるのを防ぐ）
// 小学生が飽きないように、プレイヤーには多めに来る。相手は、まったくの運だけ
export const LUCK = [.8, 0];

export class Round {
  constructor({ poems, handSize = HAND, dealer = 0, rng = Math.random, luck = LUCK }) {
    this.rng = rng; this.luck = luck;
    this.deck = poems;
    this.handSize = handSize;
    this.wall = shuffle(poems.flatMap(n => [n * 2, n * 2 + 1]), rng);
    this.players = Array.from({ length: PLAYERS }, () => ({ hand: [], poems: [], river: [], quick: 0 }));
    for (let k = 0; k < this.handSize; k++) this.players.forEach(p => p.hand.push(this.wall.pop()));
    if (luck[0]) this.firstPair(0);
    this.newTurn = true;         // この番で、まだ引いていない
    this.turn = dealer;
    this.turns = Array(PLAYERS).fill(0);   // それぞれに、何回番が来たか
    this.phase = 'draw';        // draw → discard → claim →（draw か、もらった人の draw）… → over
    this.last = null;           // いま捨てられた牌 { id, from }
    this.winner = null;
    this.ended = null;          // 'win' | 'draw'
  }
  // 配られた手牌に組がなければ、1枚を、山にある相方と入れかえて、1組入れておく
  firstPair(who) {
    const h = this.players[who].hand, i = this.pairsIn(who).length ? -1 : this.wall.findIndex(id => h.includes(mateOf(id)));
    if (i < 0) return;
    const k = h.findIndex(id => id !== mateOf(this.wall[i]));
    [h[k], this.wall[i]] = [this.wall[i], h[k]];
  }
  // 山から1枚。手牌に組がなければ、LUCK の割合で、手牌の相方が来る
  takeFor(who) {
    const h = this.players[who].hand, w = this.wall;
    if (this.newTurn && !this.pairsIn(who).length && this.rng() < this.luck[who ? 1 : 0]) {
      const i = w.findIndex(id => h.includes(mateOf(id)));
      if (i >= 0) return w.splice(i, 1)[0];
    }
    return w.pop();
  }
  // 手番の人が handSize + 1 枚になるまで引く。引いた牌を返す。山がなければ引かずに続け、手牌のある人へ番を回す。
  // 全員の手牌がなくなったら、おしまい
  draw() {
    const p = this.players[this.turn], got = [], first = this.newTurn;
    while (p.hand.length < this.handSize + 1 && this.wall.length) {
      const id = this.takeFor(this.turn);
      p.hand.push(id); got.push(id);
    }
    this.newTurn = !p.hand.length;
    if (p.hand.length) { this.phase = 'discard'; if (first) this.turns[this.turn]++; }
    else if (this.players.every(q => !q.hand.length)) { this.phase = 'over'; this.ended = 'draw'; }
    else this.turn = (this.turn + 1) % PLAYERS;
    return got;
  }
  pairsIn(who) {
    const h = this.players[who].hand;
    return h.filter(id => isUpper(id) && h.includes(mateOf(id))).map(poemOf);
  }
  // 手牌の2枚で歌合わせ
  meld(a, b) {
    const p = this.players[this.turn];
    if (this.phase !== 'discard' || mateOf(a) !== b || !p.hand.includes(a) || !p.hand.includes(b)) return false;
    p.hand = p.hand.filter(id => id !== a && id !== b);
    p.poems.push(poemOf(a));
    this.phase = 'draw';
    return true;
  }
  // 場にある牌（全員の捨て牌）
  river() { return this.players.flatMap(p => p.river); }
  // 牌 id が場にあるなら、だれの捨て牌か（なければ -1）
  riverOwner(id) { return this.players.findIndex(p => p.river.includes(id)); }
  pickable(who) { return this.players[who].hand.filter(id => this.riverOwner(mateOf(id)) >= 0); }
  // 手牌の id と、場にあるその相方で歌合わせ
  pick(id) {
    const p = this.players[this.turn], owner = this.riverOwner(mateOf(id));
    if (this.phase !== 'discard' || !p.hand.includes(id) || owner < 0) return false;
    p.hand = p.hand.filter(x => x !== id);
    const q = this.players[owner];
    q.river = q.river.filter(x => x !== mateOf(id));
    p.poems.push(poemOf(id));
    this.phase = 'draw';
    return true;
  }
  discard(id) {
    const p = this.players[this.turn];
    if (this.phase !== 'discard' || !p.hand.includes(id)) return false;
    p.hand = p.hand.filter(x => x !== id);
    p.river.push(id);
    this.last = { id, from: this.turn };
    this.phase = 'claim';
    return true;
  }
  // いま捨てられた牌の相方を持っている人（相方は1枚しかないので、多くても1人）
  claimer() {
    if (this.phase !== 'claim') return -1;
    return this.players.findIndex((p, i) => i !== this.last.from && p.hand.includes(mateOf(this.last.id)));
  }
  claim(who) {
    if (this.claimer() !== who) return false;
    const { id, from } = this.last, p = this.players[who];
    this.players[from].river.pop();
    p.hand = p.hand.filter(x => x !== mateOf(id));
    p.poems.push(poemOf(id)); p.quick++;
    this.turn = who; this.newTurn = true;
    this.last = null;
    this.phase = 'draw';
    return true;
  }
  pass() {
    if (this.phase !== 'claim') return false;
    this.turn = (this.last.from + 1) % PLAYERS; this.newTurn = true;
    this.last = null;
    this.phase = 'draw';
    return true;
  }
  // 点。あがった人のボーナスと、早取りのボーナスをふくめる。quick … 早取りした回数
  score(who) {
    const p = this.players[who], s = scoreOf(p.poems), bonus = this.winner === who ? WIN_BONUS : 0;
    return { ...s, bonus, quick: p.quick, total: s.total + bonus + p.quick * QUICK_BONUS };
  }
  canWin(who) { return this.phase !== 'over' && this.score(who).kinds >= WIN_KINDS; }
  // あと1種類で「あがり」にとどくか（まだ持っていない種類の歌が残っているときだけ）
  oneAway(who) {
    const { counts, kinds } = this.score(who), done = new Set(this.players.flatMap(p => p.poems));
    return kinds === WIN_KINDS - 1 && this.deck.some(n => !done.has(n) && !counts[catOf(n)]);
  }
  win(who) {
    if (!this.canWin(who)) return false;
    this.phase = 'over'; this.ended = 'win'; this.winner = who;
    return true;
  }
  // who のほかで、いちばん高い点
  topOther(who) { return Math.max(...this.players.map((p, i) => i === who ? 0 : this.score(i).total)); }
  // いまあがれば勝てるか（同点なら、あがった人の勝ち）
  winsNow(who) { return this.canWin(who) && this.score(who).total + WIN_BONUS >= this.topOther(who); }
  result() {
    return this.players.map((p, i) => ({ who: i, poems: p.poems, ...this.score(i) }));
  }
  // この回に勝った人。同点なら、あがった人だけ。その中にあがった人がいなければ、同点の全員（だれも点がなければ、だれもいない）
  champions() {
    const all = this.players.map((p, i) => this.score(i).total), top = Math.max(...all);
    const best = all.flatMap((t, i) => t === top && top > 0 ? [i] : []);
    return best.includes(this.winner) ? [this.winner] : best;
  }
}

/* ロボットが待つ決まり。プレイヤーが何もできないうちに、ロボットがあがって終わるのを防ぐ。
   プレイヤーの番が min 回来て、poems 首そろえるまで（そろわなくても max 回来るまで）は、
   ロボットは「3種類めの歌」を取らない（取れば、あがれてしまう）。歌の数も、プレイヤーより lead 首多いところで止まる。
   数は、Node で1局を何千回も動かして決めた（どの強さでも、3番以内に負けるのは 1% 以下） */
export const WAIT = {
  easy: { min: 4, poems: 2, max: 8, lead: 1 },
  normal: { min: 4, poems: 2, max: 7, lead: 1 },
  hard: { min: 4, poems: 2, max: 6, lead: 2 },
};
export function cpuMay(round, who, n, level) {
  const o = WAIT[level], t = round.turns[0], mine = round.players[0].poems.length, p = round.players[who].poems;
  if (t >= o.max || (t >= o.min && mine >= o.poems)) return true;
  return p.length < mine + o.lead && scoreOf([...p, n]).kinds < WIN_KINDS;
}
/* ロボット。気づく割合（0〜1）… hand 手牌の中の組／claim いま捨てられた牌の相方が手牌にある／pick 場に残っている捨て牌の相方が手牌にある。
   捨て牌は見落としやすく、強さの差が大きい。noise … 捨て牌選びのぶれ。
   like … 好みの種類（その種類の牌を残したがる） */
export const CPU = {
  easy: { hand: .6, claim: .35, pick: .2, noise: 8 },
  normal: { hand: .9, claim: .65, pick: .4, noise: 3 },
  hard: { hand: 1, claim: 1, pick: 1, noise: 0 },
};
// 牌の値打ち：この歌の点 ＋ まだ持っていない種類なら、あがりに近づく分 ＋ 好み
export function tileValue(round, who, id, like = null) {
  const c = catOf(poemOf(id));
  return POINTS[c] + (round.score(who).counts[c] ? 0 : 4) + (c === like ? 2.5 : 0);
}
export function cpuDiscard(round, who, level, like = null) {
  const o = CPU[level], h = round.players[who].hand;
  let best = h[0], low = Infinity;
  h.forEach(id => {
    let v = tileValue(round, who, id, like) + (round.rng() - 0.5) * o.noise;
    if (h.includes(mateOf(id))) v += 100;                    // 見落としている組も、崩しはしない
    if (v < low) { low = v; best = id; }
  });
  return best;
}
// あがれるとき、あがるか。「よわい」はすぐにあがる。ほかは、点で勝てるときだけ
export const cpuWins = (round, who, level) => level === 'easy' ? round.canWin(who) : round.winsNow(who);
export const cpuNotices = (round, level, where) => round.rng() < CPU[level][where];   // where … 'hand'・'claim'・'pick'
