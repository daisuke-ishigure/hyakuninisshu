/* 百人一首 かるたバスケットボール（karuta-basketball.html）のルール。画面・音は js/karuta-basketball.js、3D は js/karuta-basketball-scene.js。
   DOM を使わないので、node でそのまま読み込んで勝率を計算できる。数字は CONFIG だけを変えれば調整できる。

   1回の攻撃の流れ（あなたの攻撃も、相手の攻撃も同じ2段階）
   1. 攻める側と守る側が、同時に作戦を選ぶ → 相性 MATCHUP（攻める側から見て +1 有利・0 互角・-1 不利）
   2. 1問目（守りをぬく／止める）
      攻め：正解 → 突破率 breakRate で「フリー（open）」。外れたら、有利・互角なら守りがついたままシュート（tight）、不利ならスティール。まちがい・時間切れ → スティール
      守り：速く正解（cutZone の時間のうち）→ 必ずカット。正解でもおそければ相手は tight で、まちがい・時間切れなら open でシュートへ
   3. 2問目（シュート／ブロック）
      攻め：正解 → シュートの成功率 shotRate。まちがい → 外れる（tight ならブロックされる）
      守り：速く正解 → 必ずシュートをカット。それ以外は、相手のシュートが必ず入る
   4. シュートのとき、ときどきファウル（foulRate）→ フリースロー（1点）
   攻めの率は、速く答えるほど高い。守りは率ではなく、速さだけで決まる。絶好調（連続正解）の攻撃・守りは、相性に関係なく有利になる。 */

export const CONFIG = {
  choices: 3,
  againAfter: 3,          // まちがえた歌は、この問題数のあとにもう一度出る
  zoneStreak: 5,          // この数だけ続けて正解すると、次のプレーは必ず有利
  // 試合の長さ：periods ピリオド。1ピリオドに、両チームが attacks 回ずつ攻める
  length: { short: { periods: 2, attacks: 2 }, normal: { periods: 4, attacks: 2 } },
  pts: { drive: 2, screen: 2, pass: 3, free: 1 },
  // 率はどれも [おそい答え, 速い答え]
  breakRate: { '1': [.72, 1], '0': [.5, .95], '-1': [.28, .75] },
  shot: { drive: { open: [.66, .98], tight: [.32, .74] }, screen: { open: [.58, .92], tight: [.32, .74] }, pass: { open: [.36, .8], tight: [.18, .54] } },
  // 守り：カットできる時間（答える時間のうちの割合）は、難易度の cut × ここの倍率。edge … 1問目の相性（守る側から見て）、chase … 2問目（1問目が正解だった・まちがえた）
  cutBy: { edge: { '1': 1.25, '0': 1, '-1': .75 }, chase: { tight: 1.1, open: .9 } },
  free: [.55, .97],
  foul: { base: .08, screen: .1, press: .14 },   // ファウルになる割合：足し算（スクリーンプレー・ブロック・プレッシャーのとき多い）
  cpuFree: .75,           // 相手のフリースローの入りやすさ（難易度の shot をかける）
  // set … 出題する歌の数。limit … 答える時間（秒）。read … 相手が、あなたの作戦のくせを読む強さ（0 は読まない）。shot … 相手のフリースローの入りやすさ。cut … 守りで「速い」とみなす時間の割合。bonus … あなたの率に足す分（有利で突破するときはへらさない。フリーのシュートは半分）。edge … 相性による差の大きさ。near … 似た札（同じ字で始まる）をまぜる割合
  difficulty: {
    easy: { set: 20, limit: 8, read: 0, shot: .85, cut: .52, bonus: .04, edge: .7, near: 0, tip: { acc: .7, min: 3, max: 6 } },
    normal: { set: 50, limit: 6, read: 1.3, shot: 1.08, cut: .47, bonus: -.13, edge: 1, near: .25, tip: { acc: .88, min: 1.9, max: 3.6 } },
    hard: { set: 100, limit: 4, read: 3, shot: 1.2, cut: .5, bonus: -.25, edge: 1.15, near: .6, tip: { acc: .96, min: 1.1, max: 2.2 } },
  },
};
export const ATTACK = ['drive', 'pass', 'screen'], DEFENSE = ['man', 'zone', 'press'];
/* 相性（指示書の表どおり）。攻める側から見た有利 1・互角 0・不利 -1 */
export const MATCHUP = { drive: { man: 0, zone: 1, press: -1 }, pass: { man: 1, zone: -1, press: 0 }, screen: { man: -1, zone: 1, press: 0 } };

export const shuffle = (a, rng = Math.random) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = ([a, b], s) => a + (b - a) * s;
/* 答えの速さ 0〜1。はじめの 20% の時間は「いちばん速い」とみなす（読む時間） */
export const speedOf = (time, limit) => clamp(1 - (time - limit * .2) / (limit * .8), 0, 1);

/* 率の計算。edge は「あなたから見て」の有利・不利。相性の差は難易度で大きく・小さくなる */
const byEdge = (tbl, edge, sp, D) => { const even = mix(tbl['0'], sp); return even + (mix(tbl[String(edge)], sp) - even) * D.edge; };
export const breakRate = (edge, sp, D) => clamp(byEdge(CONFIG.breakRate, edge, sp, D) + (edge > 0 ? 0 : D.bonus), .05, 1);
/* 守り：この割合までに正解すれば、必ずカットできる */
export const cutZone = (edge, D) => D.cut * CONFIG.cutBy.edge[String(edge)];
export const chaseZone = (level, D) => D.cut * CONFIG.cutBy.chase[level];
export const shotRate = (tac, level, sp, D) => clamp(mix(CONFIG.shot[tac][level], sp) + D.bonus * (level === 'open' ? .5 : 1), .05, .99);
export const freeRate = (sp, D) => clamp(mix(CONFIG.free, sp), .1, .99);
export const cpuFreeRate = D => clamp(CONFIG.cpuFree * D.shot, .3, .95);
export const foulRate = (tac, def) => CONFIG.foul.base + (tac === 'screen' ? CONFIG.foul.screen : 0) + (def === 'press' ? CONFIG.foul.press : 0);

/* 相手の作戦：あなたがこれまでに選んだ回数から、相性のよい作戦を選びやすくする（read が強いほど）。同じ作戦は続きにくい */
function choose(keys, value, last, rng) {
  const w = keys.map(k => Math.exp(value(k)) * (k === last ? .55 : 1)); let r = rng() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < keys.length; i++) if ((r -= w[i]) < 0) return keys[i]; return keys[0];
}
const share = h => { const n = Object.values(h).reduce((a, b) => a + b, 0); return k => (h[k] || 0) / Math.max(2, n); };   // 1回だけでは決めつけない
export const cpuDefense = (m, D, rng = Math.random) => { const p = share(m.hist.atk); return choose(DEFENSE, d => -ATTACK.reduce((s, a) => s + p(a) * MATCHUP[a][d], 0) * D.read, m.last.def, rng); };
export const cpuAttack = (m, D, rng = Math.random) => { const p = share(m.hist.def); return choose(ATTACK, a => DEFENSE.reduce((s, d) => s + p(d) * MATCHUP[a][d], 0) * D.read, m.last.atk, rng); };
export const tipAnswer = (D, rng = Math.random) => ({ ok: rng() < D.tip.acc, time: D.tip.min + (D.tip.max - D.tip.min) * rng() });

/* 試合。order は攻める側（0 あなた・1 相手）の並び。後半は、前半とは逆のチームから攻める */
export function newMatch(first = 0, len = 'normal') {
  const { periods, attacks } = CONFIG.length[len], order = [];
  for (let p = 0; p < periods; p++) for (let i = 0; i < attacks * 2; i++) order.push({ period: p + 1, team: (first + i + (p >= periods / 2 ? 1 : 0)) % 2 });
  return { order, at: 0, periods, score: [0, 0], byPeriod: [Array(periods).fill(0), Array(periods).fill(0)], extra: false, hist: { atk: {}, def: {} }, last: {} };
}
export const current = m => m.order[m.at];
export const leftOf = (m, team) => m.order.slice(m.at).filter(o => o.team === team).length;
export function addScore(m, team, pts) { m.score[team] += pts; const p = current(m).period - 1; m.byPeriod[team][p] = (m.byPeriod[team][p] || 0) + pts; }
export function note(m, kind, k) { m.hist[kind][k] = (m.hist[kind][k] || 0) + 1; }
/* 同点で終わったら、1回だけ延長（1回ずつ攻める） */
export function extraTime(m) { m.extra = true; m.at = m.order.length; const f = 1 - m.order[m.order.length - 1].team; [f, 1 - f].forEach(team => m.order.push({ period: m.periods + 1, team })); }
export const outcome = m => (m.score[0] > m.score[1] ? 'win' : m.score[0] < m.score[1] ? 'lose' : 'draw');

/* 出題の山：set をよく混ぜて順に出し、使い切るまで同じ歌は出さない。残り（left）は次の試合に引きつぐので、100首でもかたよらない。
   まちがえた歌は again で、少しあとにもう一度出す */
export function makeDeck(set, left = [], rng = Math.random) {
  let pool = left.filter(n => set.includes(n)), last = null; const due = [];
  return {
    get left() { return pool; }, again(n) { if (!due.some(d => d.n === n)) due.push({ n, k: CONFIG.againAfter }); },
    // 次に next() で出る歌をのぞく（声の先読み用。出す順は変えない）。オンライン対戦（rng が共通の乱数）では、山が空のときは null
    peek() {
      const d = due.find(x => x.k <= 1 && x.n !== last); if (d) return d.n;
      if (!pool.length) { if (rng !== Math.random) return null; pool = shuffle([...set], rng); if (pool.length > 1 && pool[pool.length - 1] === last) [pool[0], pool[pool.length - 1]] = [pool[pool.length - 1], pool[0]]; }
      return pool[pool.length - 1];
    },
    next() {
      due.forEach(d => { d.k--; }); const i = due.findIndex(d => d.k <= 0 && d.n !== last); if (i >= 0) { last = due.splice(i, 1)[0].n; return last; }
      if (!pool.length) { pool = shuffle([...set], rng); if (pool.length > 1 && pool[pool.length - 1] === last) pool.unshift(pool.pop()); }
      last = pool.pop(); return last;
    },
  };
}
/* 選択肢：正解と、ほかの歌2首。near の割合で、headOf（札の最初の字）が同じまぎらわしい札をまぜる */
export function choicesFor(n, set, near = 0, headOf = null, rng = Math.random) {
  const rest = shuffle(set.filter(x => x !== n), rng), out = [];
  while (out.length < CONFIG.choices - 1) { const like = headOf && rng() < near ? rest.findIndex(x => headOf(x) === headOf(n)) : -1; out.push(rest.splice(like >= 0 ? like : 0, 1)[0]); }
  return shuffle([n, ...out], rng);
}
