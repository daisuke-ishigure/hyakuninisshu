/* 百人一首 たこテニス（karuta-tennis.html）のルールと計算。画面・3D には触らないので、このファイルだけで確かめられる。
   ルール：上の句を聞いて、タコの6本のラケットから、合う取り札を選ぶ。ボールはコートの右半分か左半分に飛んでくる。正解しても、キャラが同じ側にいないと、空振りになる。誤答・時間切れも空振り。空振りはタコの得点。
           打ち返すと、答えの速さに応じてパワー（SPEEDS）がたまる。FULL になるまではタコも必ず打ち返し、FULL になった返球にはタコがとどかず、こちらの得点。
           速い答えだけなら3回、中くらいだけなら4回、遅い答えだけなら5回で FULL になる。smash 秒以内の正解は、1回で FULL。誤答・時間切れには、タコがスマッシュを打つ。アウトやネットはない。
   座標（メートル）：x が左右、z が前後。ネットが z=0、プレイヤーは z>0 の側、タコは z<0 の側。 */
/* 英語版（*_en.html）：L10(日本語, 英語) で、ページの言語のほうを使う */
export const EN = typeof document !== 'undefined' && document.documentElement.lang === 'en', L10 = (ja, en) => (EN ? en : ja);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
export const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
export const COURT = { HW: 3.9, HL: 9.5, NET: .95 }, HOME = -7.2, PLAYER_Z = 8.8;   // HW … コートの幅の半分、HL … ネットからうしろのラインまで
export const SET = 20, RACKETS = 6;
/* limit … 答える時間（秒）、hint3 … この秒数がたつと、まちがいの札を3枚暗くする（0 はなし）、like … 読み始めが同じ歌をまぜる（1点の最初は2枚まで。そのあとは、入れ替わる札にまざる）、fly … ボールが届くまでの秒数（ラリーが続くと速くなる）
   smash … 読み上げが始まってから、この秒数以内の正解は、プレイヤーのスマッシュ（1回で FULL になる）
   pace … 「速い」「ふつう」になる秒数 */
export const LEVELS = { easy: { limit: 20, hint3: 11, like: false, fly: 2, smash: 3, pace: [6, 12] }, normal: { limit: 15, hint3: 0, like: false, fly: 1.55, smash: 2, pace: [5, 10] }, hard: { limit: 10, hint3: 0, like: true, fly: 1.3, smash: 1, pace: [3.5, 7] } };
/* 答えの速さと、たまるパワー。FULL は 20×3 = 15×4 = 12×5 */
export const FULL = 60, SPEEDS = [{ name: L10('速い！', 'Fast!'), power: 20 }, { name: L10('ふつう', 'Normal'), power: 15 }, { name: L10('ゆっくり', 'Slow'), power: 12 }];
export const speedOf = (L, sec) => (sec <= L.pace[0] ? 0 : sec <= L.pace[1] ? 1 : 2);
export const leftHits = power => ({ min: Math.ceil((FULL - power) / SPEEDS[0].power), max: Math.ceil((FULL - power) / SPEEDS[2].power) });   // 得点まで、あと何回か
export const LENGTHS = { one: { win: 1 }, three: { win: 2 } };   // 何ゲーム先に取れば勝ちか
export const flyTime = (L, rally, rage = false) => Math.max(1, L.fly * .95 ** rally * (rage ? .86 : 1));
/* 本気のタコ：あと1点でゲームを取られるとき。球が速くなり、読み始めが同じ歌の札がまざる（むずかしいは、もともとまざる） */
export const isRage = s => s.p[0] === 3, rageLevel = L => ({ ...L, like: true });

/* ── ボールの行き先 ── */
/* ボールが来る側：-1 … 左半分、1 … 右半分。プレイヤーは、いつもどちらかの半分（まん中から STAND の所）に立つ。ボールと同じ側にいれば打てる */
export const STAND = 1.9, side = (rnd = Math.random) => (rnd() < .5 ? -1 : 1);
export function returnTo(ox, last, rnd = Math.random) {   // 返球の行き先。ふだんは、タコが打ち返せる所。last … 得点になる返球は、タコから遠いすみ
  if (last) return { x: (ox > 0 ? -1 : ox < 0 ? 1 : rnd() < .5 ? -1 : 1) * 3.3, z: -8.4 }; return { x: (rnd() * 2 - 1) * 1.8, z: HOME + rnd() * 1.2 - .4 };
}

/* ── 点数 ── テニスの数え方。40-40 は、次の1点で決まり */
export const PT = ['0', '15', '30', '40'];
export const newScore = win => ({ win, p: [0, 0], g: [0, 0], over: null });
export function point(s, who) {   // 返す値：'point'・'game'・'match'
  if (++s.p[who] < 4) return 'point'; s.p = [0, 0]; if (++s.g[who] < s.win) return 'game'; s.over = who; return 'match';
}
export const deuce = s => s.p[0] === 3 && s.p[1] === 3;

/* ── 出題 ── 20首をまぜて順に出し、使いきったらまたまぜる。まちがえた歌は、少しあとにもう一度出す */
export function deck(set) {
  let q = shuffle(set), last = null;
  return { next() { if (!q.length) q = shuffle(set); else if (q.length === 1 && q[0] === last) q.push(...shuffle(set.filter(x => x !== last))); if (q.length > 1 && q[0] === last) q.push(q.shift()); return (last = q.shift()); }, again(n) { if (!q.includes(n)) q.splice(Math.min(3, q.length), 0, n); }, first(list) { return q.find(x => x !== last && list.includes(x)) ?? null; }, take(n) { q = q.filter(x => x !== n); last = n; return n; } };   // first … list のうち、いちばん早く出る予定の歌、take … その歌を出したことにする
}
/* 6本のラケットの取り札：正解と、ほかの5首。like … 読み始めが同じ歌（決まり字の出だしが同じ）を先に選ぶ。kimariji(n) … 決まり字 */
export function rackets(n, set, L, kimariji) {
  const all = Array.from({ length: 100 }, (_, i) => i + 1).filter(x => x !== n), mine = shuffle(set.filter(x => x !== n)); let rest = mine;
  if (L.like) { const k = kimariji(n), same = m => shuffle(all.filter(x => kimariji(x).slice(0, m) === k.slice(0, m))); const near = [...new Set([...same(2), ...same(1)])]; rest = [...new Set([...near.slice(0, 2), ...mine])]; }
  return shuffle([n, ...rest.slice(0, RACKETS - 1)]);
}
/* ラリーの次の問題：打ったラケット（slot）の札だけを入れ替え、ほかの5枚はそのまま。だから、覚えていれば読まれた瞬間に取れる。
   次の正解は、たいてい残りの5枚から。ときどき、新しい札が正解になる（どちらとも決めつけられない） */
export function nextRackets(six, slot, D, set, L, kimariji, rnd = Math.random) {
  const rest = six.filter((x, i) => i !== slot), out = [...six], held = D.first(rest); let n = held != null && rnd() < .8 ? D.take(held) : D.next(); if (n === six[slot]) n = held != null ? D.take(held) : D.next();
  if (rest.includes(n)) { const free = x => x !== six[slot] && !rest.includes(x), k = kimariji(n), near = L.like ? shuffle(Array.from({ length: 100 }, (_, i) => i + 1).filter(x => free(x) && kimariji(x)[0] === k[0])) : []; out[slot] = near.length && rnd() < .5 ? near[0] : shuffle(set.filter(free))[0]; } else out[slot] = n;
  return { n, six: out };
}
