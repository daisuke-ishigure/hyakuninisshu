/* 百人一首 かるたサッカー（karuta-soccer.html）のルールと計算。画面・3D・音には触らないので、このファイルだけで確かめられる。
   フィールドは、攻める側から見て4つの場所（ZONES）に分ける：0 自陣 → 1 中盤 → 2 敵陣 → 3 ゴール前。1首答えるごとに、プレーが1つ進む。
   攻め：正解すると前へ進む（速いほど大きく）。まちがい・時間切れは、ボールをうばわれる。ゴール前に着くと「シュートの1首」。
   守り：正解するとボールをうばう（速いほど確実で、逆襲になる）。まちがい・時間切れは、相手が前へ進む。相手がゴール前に着くと「守りの1首」。
   結果はここの関数が決めて、プレーの見せ方は js/karuta-soccer-play.js が受けもつ。 */
/* 英語版（*_en.html）：L10(日本語, 英語) で、ページの言語のほうを使う */
export const EN = typeof document !== 'undefined' && document.documentElement.lang === 'en', L10 = (ja, en) => (EN ? en : ja);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
export const shuffle = (a, rnd = Math.random) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
export const ALL = Array.from({ length: 100 }, (_, i) => i + 1), CHOICES = 3, KINDS = { panda: L10('パンダ', 'Pandas'), lion: L10('ライオン', 'Lions') };
export const ZONES = [L10('自陣', 'Own half'), L10('中盤', 'Midfield'), L10('敵陣', 'Attack'), L10('ゴール前', 'Box')], ZONE_U = [-.52, -.04, .4, .74];   // ZONE_U … ゴールからゴールまでを -1〜1 としたときの位置（攻める側から見て）
export const mirror = z => [2, 1, 0, 0][z];   // その場所でボールをうばった側から見た場所

/* 答えの速さ：答える時間のうち、どこまでに答えたか。0 速い・1 ふつう・2 おそい */
export const SPEEDS = [{ to: .34, name: L10('最高のプレー', 'Perfect play'), label: L10('最高', 'Perfect') }, { to: .66, name: L10('ナイスプレー', 'Nice play'), label: L10('ナイス', 'Nice') }, { to: 1, name: L10('ぎりぎりセーフ', 'Just made it'), label: L10('ぎりぎり', 'Just') }];
export const speedOf = (sec, limit) => SPEEDS.findIndex(z => sec / limit <= z.to || z.to === 1);

/* 難易度。set … 出題する歌の数、limit … 答える時間（秒）、shotLimit … シュート・守りの1首の時間、near … 出だしの似た札をまぜる割合
   push … 攻め：速さごとの、前へ進めない割合、two … 速いとき一気に2つ進む割合、goal … 自分のシュートが入る割合（速さごと）
   steal … 守り：速さごとの、うばえる割合（うばえないときは外へ出して、相手のスローイン）、run … まちがえたとき相手が進む数の割合 [0,1,2]、lose … 相手のシュートが入る割合（速さごと、最後はまちがい）
   beat … 正解でも相手に上回られる割合（速さごと。ないときは 0）：攻めは、前へ進めないときにボールを取られる。守りは、うばえないときに相手が1つ前へ進む
   flow … 「流れ」の効きめ（ないときは 1）、wait … 「音のみ」「音なし」では、決まり字が出るまで時計を止めておく（とても短い時間なので） */
export const LEVELS = {
  easy: { name: L10('やさしい', 'Easy'), set: 20, limit: 14, shotLimit: 14, near: 0, push: [0, 0, .2], two: .55, goal: [.96, .82, .55], steal: [1, .92, .65], run: [.22, .72, .06], lose: [0, .06, .2, .62], pk: .5 },
  normal: { name: L10('ふつう', 'Normal'), set: 50, limit: 10, shotLimit: 10, near: .25, push: [0, .14, .5], two: .36, goal: [.86, .58, .28], steal: [.95, .7, .38], run: [.04, .62, .34], lose: [.02, .2, .42, .84], pk: .72 },
  hard: { name: L10('むずかしい', 'Hard'), set: 100, limit: 6.5, shotLimit: 6.5, near: .6, push: [.04, .28, .64], two: .3, goal: [.78, .46, .18], steal: [.88, .52, .24], run: [0, .42, .58], lose: [.08, .32, .6, .94], pk: .85 },
  oni: { name: L10('鬼', 'Oni'), set: 100, limit: 3.5, shotLimit: 3.5, near: .85, push: [.16, .68, .96], two: .14, goal: [.5, .12, .02], steal: [.72, .22, .03], run: [0, .15, .85], lose: [.26, .7, .94, .98], pk: .97, flow: .35, beat: [.5, .85, 1], wait: true },
};
/* 試合の長さ。half … 前半・後半それぞれの秒数（プレー中だけ進む。ゴールの喜びや、ボールを置き直す間は止まる） */
export const LENGTHS = { short: { name: L10('短い', 'Short'), half: 70 }, normal: { name: L10('ふつう', 'Normal'), half: 120 }, long: { name: L10('長い', 'Long'), half: 190 } };

/* 連続正解：3つで「流れ」が来る。前へ進めない・入らない・うばえない割合がへる */
export const FLOW = 3, flow = s => (s >= 7 ? .5 : s >= 5 ? .62 : s >= FLOW ? .78 : 1);
const pick = (w, rnd) => { let r = rnd() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < w.length; i++) if ((r -= w[i]) < 0) return i; return w.length - 1; };

/* 1首の結果。m … { mine, zone, set }（mine … 自分がボールを持っている、set … null｜'corner'｜'fk'｜'pk'）、ok、g … 速さ、streak … 答えたあとの連続正解
   返すもの：{ play, ...} と、次の状態 next { mine, zone, set }。goal … 0 自分・1 相手 */
export function resolve(L, m, ok, g, streak, rnd = Math.random) {
  const f = ok ? 1 - (1 - flow(streak)) * (L.flow ?? 1) : 1, chance = m.set || m.zone === 3, at = (mine, zone, set = null) => ({ mine, zone, set });
  if (m.mine && !chance) {
    if (!ok) return { play: rnd() < .5 ? 'intercepted' : 'tackled', next: at(false, mirror(m.zone)) };
    if (rnd() < L.push[g] * f) return L.beat && rnd() < L.beat[g] ? { play: rnd() < .5 ? 'intercepted' : 'tackled', beat: true, next: at(false, mirror(m.zone)) } : { play: 'hold', next: at(true, m.zone) };
    if (m.zone === 2 && rnd() < .13) return { play: 'fouled', next: at(true, 3, rnd() < .25 ? 'pk' : 'fk') };
    const two = m.zone < 2 && g === 0 && rnd() < L.two / f; return { play: two ? (rnd() < .5 ? 'through' : 'solo') : m.zone === 2 ? ['cross', 'onetwo', 'drive'][pick([1, 1, 1.2], rnd)] : ['pass', 'onetwo', 'drive', 'long'][pick(g === 0 ? [1, 1.4, 1.6, .7] : g === 1 ? [1.6, 1, 1, .8] : [2, .4, .5, .4], rnd)], next: at(true, m.zone + (two ? 2 : 1)) };
  }
  if (m.mine) {
    const pkUp = m.set === 'pk' ? .5 : 1; if (ok && rnd() < 1 - (1 - L.goal[g]) * f * pkUp) return { play: 'shot', end: 'goal', goal: 0, next: at(false, 1) };
    if (!ok) return { play: 'shot', end: rnd() < .6 || m.set ? 'over' : 'block', next: at(false, 0) };
    const e = pick([1.1, 1.2, .5], rnd); return { play: 'shot', end: ['catch', 'punch', 'post'][e], next: e === 1 && m.set !== 'pk' ? at(true, 3, 'corner') : at(false, 0) };
  }
  if (!chance) {
    if (!ok) { const n = pick(L.run, rnd), z = Math.min(3, m.zone + n); if (n && m.zone === 2 && rnd() < .12) return { play: 'foul', next: at(false, 3, 'fk') }; return { play: n === 0 ? 'cpuHold' : n === 2 || rnd() < .4 ? 'cpuDrive' : 'cpuPass', next: at(false, z) }; }
    if (rnd() < 1 - (1 - L.steal[g]) * f) { const z = mirror(m.zone); return { play: g === 0 ? 'steal' : rnd() < .5 ? 'cut' : 'steal', counter: g === 0, next: at(true, Math.min(2, z + (g === 0 ? 1 : 0))) }; }
    if (L.beat && rnd() < L.beat[g]) return { play: rnd() < .4 ? 'cpuDrive' : 'cpuPass', beat: true, next: at(false, Math.min(3, m.zone + 1)) };
    return { play: 'clear', next: at(false, m.zone) };
  }
  const p = ok ? L.lose[g] * f : m.set === 'pk' ? Math.min(.95, L.lose[3] + .1) : L.lose[3]; if (rnd() < p) return { play: 'cpuShot', end: 'goal', goal: 1, next: at(true, 1) };
  if (ok) { const e = g === 0 ? pick([1, m.set ? 0 : .8, .5], rnd) : pick([1, m.set ? 0 : .3, 1], rnd), corner = e === 2 && g > 0 && m.set !== 'corner' && m.set !== 'pk' && rnd() < .45; return { play: 'cpuShot', end: ['catch', 'block', 'punch'][e], super: g === 0, next: corner ? at(false, 3, 'corner') : at(true, g === 0 ? 1 : 0) }; }
  return { play: 'cpuShot', end: ['over', 'post', 'catch'][pick([1.4, .6, 1], rnd)], next: at(true, 0) };
}
/* PK戦：3人ずつ。決着がつかなければ1人ずつ続ける */
export const PK_N = 3;
export const pkMine = (L, ok, g, streak, rnd = Math.random) => (ok ? (rnd() < 1 - (1 - L.goal[g]) * .5 * flow(streak) ? 'goal' : rnd() < .7 ? 'catch' : 'post') : rnd() < .5 ? 'over' : 'catch');
export const pkFoe = (L, ok, g, rnd = Math.random) => (rnd() < (ok ? [.04, .2, .42][g] * (L.pk + .3) : Math.min(.96, L.pk + .15)) ? 'goal' : ok ? (rnd() < .6 ? 'catch' : 'punch') : 'over');
export function pkState(a, b) {   // a, b … true/false の配列（自分・相手）。勝負がついたら 0（自分の勝ち）・1（相手の勝ち）
  const s = x => x.filter(Boolean).length, A = s(a), B = s(b); if (a.length <= PK_N && b.length <= PK_N) { if (A > B + (PK_N - b.length)) return 0; if (B > A + (PK_N - a.length)) return 1; }
  return a.length >= PK_N && a.length === b.length && A !== B ? (A > B ? 0 : 1) : null;
}

/* 出題する歌。weak … 苦手札。「苦手札を優先」は、苦手札（set の半分まで）→ まだ出会っていない歌 → ほかの歌 */
export function pickSet(count, { weak = [], met = [], now = [], first = true } = {}, rnd = Math.random) {
  if (count >= 100) return [...ALL]; const w = first ? shuffle(weak, rnd).slice(0, Math.ceil(count / 2)) : [], rest = shuffle(ALL.filter(n => !w.includes(n)), rnd), key = n => (now.includes(n) ? 2 : 0) + (first && met.includes(n) ? 1 : 0);
  return [...w, ...rest.sort((a, b) => key(a) - key(b))].slice(0, count).sort((a, b) => a - b);
}
/* 出す順番：set をまぜて順に出し、使い切るまで同じ歌は出さない。苦手札は、少し早めに出やすい。まちがえた歌は、4問あとにもう一度出す */
export function makeDeck(set, weak = [], rnd = Math.random) {
  let pool = [], last = null; const due = [], fill = () => { pool = [...set].map(n => ({ n, k: rnd() ** (weak.includes(n) ? .45 : 1) })).sort((a, b) => a.k - b.k).map(x => x.n); if (pool.length > 1 && pool[pool.length - 1] === last) pool.unshift(pool.pop()); };
  return { again(n) { if (!due.some(d => d.n === n)) due.push({ n, k: 4 }); }, peek() { const d = due.find(x => x.k <= 1 && x.n !== last); if (d) return d.n; if (!pool.length) fill(); return pool[pool.length - 1]; }, next() { due.forEach(d => { d.k--; }); const i = due.findIndex(d => d.k <= 0 && d.n !== last); if (i >= 0) return (last = due.splice(i, 1)[0].n); if (!pool.length) fill(); return (last = pool.pop()); } };
}
/* 選択肢：正解と、ほかの2首（出題する歌の中から）。near の割合で、headOf（問題の句の出だし）が同じ歌をまぜる */
export function choicesFor(n, set, near = 0, headOf = null, rnd = Math.random) { const rest = shuffle(set.filter(x => x !== n), rnd), out = []; while (out.length < CHOICES - 1) { const i = headOf && rnd() < near ? rest.findIndex(x => headOf(x) === headOf(n)) : -1; out.push(rest.splice(Math.max(0, i), 1)[0]); } return shuffle([n, ...out], rnd); }
export const minute = (half, t, len) => (half ? 45 : 0) + Math.min(45, Math.floor(t / len * 45) + 1), extra = (t, len) => Math.max(0, Math.ceil((t - len) / len * 45));
export const outcome = s => (s[0] > s[1] ? 'win' : s[0] < s[1] ? 'lose' : 'draw');
