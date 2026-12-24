/* 百人一首 スノーボード・ハーフパイプ（karuta-snowboard.html）のルールと物理。画面にも three.js にも触れない（node だけで試せる）。
   ・コース：断面は「平らな底（半幅 FLAT）＋丸い壁（半径 RAD）」。w … 底の真ん中から雪面にそって測った横の位置（＋は進む向きの左＝x の＋）、s … 下る向きの距離。
   ・滑り：横の動きは重力でゆれる振り子。正解するほど（gear）下る速さと、壁を上がる高さが増える。
   ・ジャンプの高さ＝ 技の必要高度 × heightRate（正答率・答える速さ・滑る速さ・パワー）× ジャンプの合図のタイミング。必要高度にとどけば技は決まり、とどかなければ転んで雪だるまになる。
   ・操作はジャンプの合図だけ。空中の回転・グラブ・着地は自動（stepAir）。
   ・コンピューターも同じ式・同じ物理で滑る（botQuiz・botJump・botAir は、答えと操作をまねるだけ）。 */
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
const RAD_ = Math.PI / 180;

export const CONFIG = {
  setSize: 20, choices: 3, againAfter: 4, course: 170,   // course … 1本の滑走距離(m)
  // program … 跳ぶ技の順番（小技＝1問・中技＝2問・大技＝3問）、limit … 1問の秒、win … ジャンプの合図の幅の倍率、slow … 壁へ向かうときの時間の進み、ease … 高さのおまけ、
  // bot … 相手（ok 正解率・fast 速さ・err 合図のずれ）
  difficulty: {
    easy: { limit: 12, win: 1.6, slow: .66, ease: .1, program: ['indy', 'melon', 'fs360', 'tail', 'bs360', 'fs540'], bot: { ok: .72, fast: .3, err: 34 } },
    normal: { limit: 9, win: 1.15, slow: .75, ease: .05, program: ['bs360', 'fs540', 'bs540', 'fs720', 'bs720', 'fs1080'], bot: { ok: .8, fast: .45, err: 25 } },
    hard: { limit: 6.5, win: .9, slow: .85, ease: 0, program: ['bs720', 'fs1080', 'bs1080', 'dc1260', 'bs1440', 'dc1620'], bot: { ok: .88, fast: .62, err: 17 } },
  },
  // パワー（加速）：1回で半分使う。gear … 速さの段が上がる量、up … 高さの倍率に足す量。たまる量は ok 正解・fast 速い正解・land 成功・perfect 完ぺき・crash 転倒
  power: { start: .5, cost: .5, gear: 3.5, up: .24, ok: .09, fast: .06, land: .1, perfect: .18, crash: .1 },
  timing: { perfect: [-.06, .14], good: [-.13, .32], watch: 1.15 },   // 縁に着くまでの秒（−は縁をこえたあと）。watch より前の合図は受けつけない
};
Object.values(CONFIG.difficulty).forEach(d => { d.jumps = d.program.length; });

/* ── 技 ──
   size 1小技・2中技・3大技（出題の数と同じ）・h 必要なジャンプ高度(m)・rot 回転(度。＋フロントサイド／−バックサイド)・flip 縦の回転(度)・need 必要な正解数・acc 操作の精度(0〜1、大きいほど正確さがいる)・land 着地で許す角度(度)・
   base 基本点・lv 難易度(1〜10)・grab つかみ方・key グラブの操作の向き */
const G = (id, ja, en, h, need, base, lv, grab, key, land = 40) => ({ id, ja, en, kind: 'grab', h, rot: 0, flip: 0, need, acc: .3, land, base, lv, grab, key });
const S = (id, ja, en, h, rot, flip, need, acc, land, base, lv, grab) => ({ id, ja, en, kind: flip ? 'cork' : 'spin', h, rot, flip, need, acc, land, base, lv, grab, key: rot > 0 ? 'left' : 'right' });
export const TRICKS = [
  G('indy', 'インディグラブ', 'Indy Grab', 1.5, 2, 12, 1, 'indy', 'down'),
  G('melon', 'メランコリーグラブ', 'Melon Grab', 1.5, 2, 13, 1, 'melon', 'left'),
  G('mute', 'ミュートグラブ', 'Mute Grab', 1.6, 2, 14, 1, 'mute', 'right'),
  G('nose', 'ノーズグラブ', 'Nose Grab', 1.7, 2, 15, 2, 'nose', 'up'),
  G('tail', 'テールグラブ', 'Tail Grab', 1.7, 2, 15, 2, 'tail', 'down'),
  S('fs360', 'フロントサイド360', 'Frontside 360', 2, 360, 0, 2, .35, 60, 21, 3, 'indy'),
  S('bs360', 'バックサイド360', 'Backside 360', 2, -360, 0, 2, .4, 58, 22, 3, 'melon'),
  S('fs540', 'フロントサイド540', 'Frontside 540', 2.4, 540, 0, 3, .45, 54, 28, 4, 'mute'),
  S('bs540', 'バックサイド540', 'Backside 540', 2.4, -540, 0, 3, .5, 52, 29, 4, 'indy'),
  S('fs720', 'フロントサイド720', 'Frontside 720', 2.8, 720, 0, 3, .55, 50, 36, 5, 'tail'),
  S('bs720', 'バックサイド720', 'Backside 720', 2.8, -720, 0, 3, .58, 48, 37, 5, 'mute'),
  S('fs900', 'フロントサイド900', 'Frontside 900', 3.2, 900, 0, 3, .62, 46, 45, 6, 'melon'),
  S('bs900', 'バックサイド900', 'Backside 900', 3.2, -900, 0, 3, .65, 45, 46, 6, 'indy'),
  S('fs1080', 'フロントサイド1080', 'Frontside 1080', 3.7, 1080, 0, 4, .7, 44, 55, 7, 'mute'),
  S('bs1080', 'バックサイド1080', 'Backside 1080', 3.7, -1080, 0, 4, .72, 43, 56, 7, 'tail'),
  S('dc1080', 'フロントサイドダブルコーク1080', 'Frontside Double Cork 1080', 3.9, 1080, 720, 4, .78, 46, 64, 8, 'indy'),
  S('fs1260', 'フロントサイド1260', 'Frontside 1260', 4.2, 1260, 0, 4, .78, 42, 65, 8, 'indy'),
  S('bs1260', 'バックサイド1260', 'Backside 1260', 4.2, -1260, 0, 4, .8, 41, 66, 8, 'melon'),
  S('dc1260', 'フロントサイドダブルコーク1260', 'Frontside Double Cork 1260', 4.3, 1260, 720, 4, .84, 44, 74, 9, 'mute'),
  S('fs1440', 'フロントサイド1440', 'Frontside 1440', 4.7, 1440, 0, 5, .85, 40, 76, 9, 'mute'),
  S('bs1440', 'バックサイド1440', 'Backside 1440', 4.7, -1440, 0, 5, .87, 40, 77, 9, 'indy'),
  S('dc1440', 'フロントサイドダブルコーク1440', 'Frontside Double Cork 1440', 4.9, 1440, 720, 5, .9, 42, 86, 10, 'melon'),
  S('dc1620', 'フロントサイドダブルコーク1620', 'Frontside Double Cork 1620', 5.4, 1620, 720, 5, .95, 42, 98, 10, 'indy'),
];
export const trickOf = id => TRICKS.find(t => t.id === id);
TRICKS.forEach(t => { t.size = t.kind === 'grab' || Math.abs(t.rot) <= 360 ? 1 : t.flip || Math.abs(t.rot) > 720 ? 3 : 2; });
export const askOf = t => t.size;
/* 跳ぶ壁：選手は左足が前（進む向きの右を向いて滑る）。フロントサイドは体の正面の右の壁、バックサイドは背中側の左の壁で跳ぶ。
   つま先側をつかむグラブは、体の正面が見える左の壁。w … 折り返した所（反対の壁へ向かう） */
export const wallOk = (t, w) => (t.rot ? w * t.rot > 0 : !(['indy', 'mute'].includes(t.id) && w > 0));

export const shuffle = (a, rng = Math.random) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
/* ── 出題（ほかのゲームと同じ山札） ── */
export function makeDeck(nums, rng = Math.random) {
  let pool = [], last = null;
  const due = [];   // まちがえた歌：少しあとでもう一度出す
  return {
    again(n, after = CONFIG.againAfter) { if (!due.some(d => d.n === n)) due.push({ n, k: after }); },
    next() {
      due.forEach(d => { d.k--; });
      const i = due.findIndex(d => d.k <= 0 && d.n !== last);
      if (i >= 0) { last = due.splice(i, 1)[0].n; return last; }
      if (!pool.length) {
        pool = shuffle(nums.slice(), rng);
        if (pool.length > 1 && pool[pool.length - 1] === last) [pool[0], pool[pool.length - 1]] = [pool[pool.length - 1], pool[0]];
      }
      last = pool.pop(); return last;
    },
  };
}
export const choicesFor = (n, nums, rng = Math.random, count = CONFIG.choices) => shuffle([n, ...shuffle(nums.filter(x => x !== n), rng).slice(0, count - 1)], rng);

/* ── 答えの成績 q = { asked, ok, fast（正解の速さ 0〜1 の合計） } ── */
export const newQuiz = () => ({ asked: 0, ok: 0, fast: 0, quick: 0, boost: 0, times: [] });
export const speedRank = p => (p <= .34 ? 2 : p <= .62 ? 1 : 0);
export function answer(q, ok, time, limit) { q.asked++; q.times.push(time); if (ok) { q.ok++; q.fast += clamp(1.12 - time / limit, 0, 1); q.quick += speedRank(time / limit) / 2; } return speedRank(time / limit); }
export const accOf = q => (q.asked ? q.ok / q.asked : 0);
export const fastOf = q => (q.ok ? q.fast / q.ok : 0);
/* 必要高度に対する倍率。全問正解なら 1 を少しこえる。まちがい・おそい滑りで下がり、パワー（q.boost）で取りもどせる */
export function heightRate(t, q, gear, D) {
  const loss = [0, .34, .42, .5][t.size], ok = q.ok / t.size;
  return clamp(1 - loss * (1 - ok) + .05 * fastOf(q) * ok + clamp((gear - 3) * .03, -.15, .15) + CONFIG.power.up * (q.boost || 0) + D.ease, .3, 1.6);
}
/* ジャンプの合図：e … 縁に着くまでの秒。緑 perfect・黄 good・赤 early/late */
export function timingOf(e, D) {
  if (e == null) return { rate: .5, grade: 'none' };
  const { perfect: p, good: g } = CONFIG.timing, w = D.win;
  if (e >= p[0] * w && e <= p[1] * w) return { rate: 1.05, grade: 'perfect' };
  if (e >= g[0] * w && e <= g[1] * w) return { rate: .95, grade: e < 0 ? 'late' : 'good' };
  if (e < 0) return { rate: .66, grade: 'late' };
  return { rate: lerp(.82, .55, clamp((e - g[1] * w) / .7, 0, 1)), grade: 'early' };
}

/* ── コースの形 ── */
export const FLAT = 1.9, RAD = 5, TOPA = 82 * RAD_, EDGE = FLAT + RAD * TOPA, LIPX = FLAT + RAD * Math.sin(TOPA), LIPY = RAD * (1 - Math.cos(TOPA)), SLOPE = .24;
export const wallAngle = w => clamp((Math.abs(w) - FLAT) / RAD, 0, TOPA);
export function profile(w) { const a = wallAngle(w), sg = w < 0 ? -1 : 1; return { x: sg * (Math.min(Math.abs(w), FLAT) + RAD * Math.sin(a)), y: RAD * (1 - Math.cos(a)), a, sg }; }

/* ── 滑り ── */
const GR = 9.8, MU = .035;
export const AIR_G = 6;                      // 空中の重力は少し軽くして、回転を見せる時間をとる
export const airTime = h => 2 * Math.sqrt(2 * h / AIR_G);
const speedFor = y => Math.sqrt(2 * GR * y);
export const newRide = (side = 1) => ({ mode: 'ride', w: -side * (FLAT + RAD * .9), vw: side * .6, s: 0, vs: 4.6, gear: 0, charge: 0, pump: 0, t: 0, side: 0, air: null, lean: 0 });
const speedOf = r => Math.hypot(r.vw, r.vs);
// charge（0〜1）は「どれだけ勢いがついたか」。問題の間は壁の 32%〜80% の高さまで上がる
export const cruise = charge => speedFor(LIPY * lerp(.3, .78, clamp(charge, 0, 1)));
function stepWall(r, dt, vT) {
  const a = wallAngle(r.w), sg = r.w < 0 ? -1 : 1;
  r.vw += (-sg * GR * Math.sin(a) - MU * r.vw) * dt;
  // パンプ：底と壁の下のほうで、ねらいの速さへ体の曲げのばしで近づける
  const y = RAD * (1 - Math.cos(a)), want = Math.sqrt(Math.max(.5, vT * vT - 2 * GR * y)), dir = r.vw < 0 ? -1 : 1, k = a < .75 ? 2.6 : 0;
  if (k) r.vw += (dir * want - r.vw) * (1 - Math.exp(-k * dt));
  r.pump += ((a > .05 && a < 1 ? 1 : 0) - r.pump) * (1 - Math.exp(-dt * 7));
  r.w += r.vw * dt; r.s += r.vs * dt; r.t += dt;
}
// 下る速さ：正解するたびに gear が上がって一気に加速し、まちがえると下がる。成功した着地で 0.7 倍、雪だるまになるといちばん下まで落ちる
export const GEAR = 8, SLOWEST = -2, paceOf = r => 4.4 + r.gear * 1.15, gearIn = (r, v) => { r.gear = clamp(r.gear + v, SLOWEST, GEAR); return r.gear; };
export function shift(r, ok, fast = 0) { if (ok) r.vs = Math.min(17, r.vs + 2.6); return gearIn(r, ok ? 1.6 + .6 * fast : -1.3); }
export function power(r, q) { q.boost = (q.boost || 0) + 1; r.vs = Math.min(18, r.vs + 5); return gearIn(r, CONFIG.power.gear); }
export function stepRide(r, dt) {
  const to = paceOf(r); r.vs += (to - r.vs) * (1 - Math.exp(-dt * (to > r.vs ? 3 : 1))); r.charge = clamp((r.gear + 1) / 7, 0, 1);
  stepWall(r, dt, cruise(r.charge));
  if (Math.abs(r.w) > EDGE - .5 && r.vw * r.w > 0) r.vw = 0;   // 問題の間は縁を越えない
}
/* 縁へ向かう：壁の上で折り返した所から始める。縁に着くまでの秒を先に数えておく（同じ計算をなぞる） */
export function startApproach(r, h) {
  const vLip = Math.sqrt(2 * AIR_G * h), v0 = Math.sqrt(vLip * vLip + 2 * GR * LIPY);
  Object.assign(r, { mode: 'approach', vT: v0, vLip, h, side: r.w < 0 ? 1 : -1, press: null, e: 0 });
  const q = { ...r }; let n = 0; while (n < 900 && q.w * q.side < EDGE) { stepWall(q, 1 / 120, q.vT); n++; }
  r.e = r.total = n / 120;
}
export function stepApproach(r, dt) { r.vs += (Math.min(r.vs, 10) - r.vs) * (1 - Math.exp(-dt * 2.2)); stepWall(r, dt, r.vT); r.e -= dt; return r.w * r.side >= EDGE; }

/* ── 空中 ── */
export function launch(r, t, h) {
  r.w = r.side * EDGE; r.mode = 'air';
  r.air = { trick: t, h, T: airTime(h), ok: reach(t, h), t: 0, y: 0, vy: Math.sqrt(2 * AIR_G * h), psi: 0, wp: 0, phi: 0, leanX: 0, grab: 0 }; return r.air;
}
export const reach = (t, h) => h >= t.h - .05;   // 必要な高さにとどいたか
// 縁をこえた直後の合図（おそめ）：その場の高さから、h まで上がる勢いに変える
export function boost(r, h) { const a = r.air; if (h <= a.h) return; a.vy = Math.sqrt(2 * AIR_G * Math.max(.05, h - a.y)); a.h = h; a.T = a.t + (a.vy + Math.sqrt(2 * AIR_G * h)) / AIR_G; a.ok = reach(a.trick, h); }
// 着地：来た壁を下りていく。転んだときは勢いがなくなる
export function land(r, grade) { const a = r.air; r.mode = 'ride'; r.w = r.side * EDGE; r.vw = -r.side * Math.sqrt(2 * AIR_G * a.h) * (grade === 'crash' ? .3 : .95); r.air = null; r.pump = 0; if (grade === 'crash') { r.gear = SLOWEST; r.vs = Math.min(r.vs, 2.6); } else if (r.gear > 0) r.gear *= .7; }
const ease = q => q * .72 + .28 * q * q * (3 - 2 * q);
/* 空中は自動：高さが足りていれば着地の少し前に回りきって板をまっすぐにもどす。足りないと、回っている途中で雪面に着いてしまう */
export function stepAir(r, dt) {
  const a = r.air, t = a.trick; a.t += dt; a.vy -= AIR_G * dt; a.y = Math.max(0, a.vy * dt + a.y); const p = clamp(a.t / a.T, 0, 1), e = ease(a.ok ? clamp((p - .03) / .87, 0, 1) : p * .7), psi = t.rot * RAD_ * e;
  a.wp = (psi - a.psi) / dt; a.psi = psi; a.phi = t.flip * RAD_ * e; if (!a.ok) a.leanX = .75 * p * p;
  const on = t.kind === 'grab' ? p > .1 && (p < .8 || !a.ok) : p > .2 && p < .76; a.grab += ((on ? 1 : 0) - a.grab) * (1 - Math.exp(-dt * (on ? 10 : 13)));
  return a.t >= a.T;
}
/* 着地の判定。grade：perfect 完ぺき（緑の合図で跳び、全問正解）／clean 成功／crash 高さが足りずに転倒 */
export function judge(r, q, timing) {
  const a = r.air, t = a.trick; return { trick: t, h: a.h, rot: a.ok ? t.rot : 0, flip: a.ok ? t.flip / 360 : 0, ok: a.ok, timing, grade: !a.ok ? 'crash' : timing === 'perfect' && q.ok === t.size ? 'perfect' : 'clean' };
}

/* ── 得点：1本の満点は100点。技の基本点の割合で100点を配り、1つの技の中は 技の成功6割・正解2割・答える速さ1割・ジャンプの合図1割 ── */
Object.values(CONFIG.difficulty).forEach(d => {
  const b = d.program.map(id => trickOf(id).base), sum = b.reduce((x, y) => x + y, 0), raw = b.map(x => x / sum * 100); d.points = raw.map(Math.floor);
  raw.map((x, i) => [x % 1, i]).sort((x, y) => y[0] - x[0]).slice(0, 100 - d.points.reduce((x, y) => x + y, 0)).forEach(([, i]) => { d.points[i]++; });
});
export function score(j, q, max) {
  const n = j.trick.size, k = j.ok ? 1 : .5, A = Math.round(max * .2), F = Math.round(max * .1), J = Math.round(max * .1);
  const p = { trick: j.ok ? max - A - F - J : 0, acc: Math.floor(A * q.ok / n * k + 1e-6), fast: Math.floor(F * q.quick / n * k + 1e-6), jump: j.ok ? (j.timing === 'perfect' ? J : j.timing === 'good' || j.timing === 'late' ? Math.floor(J / 2) : 0) : 0 };
  return { p, max, total: p.trick + p.acc + p.fast + p.jump };
}
export const chargeOf = j => CONFIG.power[j.grade === 'crash' ? 'crash' : j.grade === 'perfect' ? 'perfect' : 'land'];
export const rankOf = total => (total >= 90 ? 'S' : total >= 75 ? 'A' : total >= 55 ? 'B' : 'C');

/* ── コンピューター（同じルールで滑る） ── */
export const gauss = rng => (rng() + rng() + rng() + rng() - 2) * 1.1;
export function botQuiz(t, D, rng = Math.random) { const q = newQuiz(); for (let i = 0; i < t.size; i++) { const p = clamp(.95 - D.bot.fast * .8 + (rng() - .5) * .4, .12, 1); q.plan = [...(q.plan || []), [rng() < D.bot.ok, p * D.limit]]; } return q; }
export const botPress = (D, rng = Math.random) => clamp(.04 + gauss(rng) * D.bot.err * .0042 * D.win, -.15, .6);
// パワーを使うか：全部答えたあと、緑の合図でもとどきそうにないときだけ使う
export const botPower = (t, q, r, D, stock) => stock >= CONFIG.power.cost - 1e-6 && heightRate(t, q, r.gear, D) < 1.0;
/* 1人の1本を最後まで計算する（難しさの調整とテスト用） */
export function simRun(D, bot, rng = Math.random, usePower = true) {
  const B = { ...D, bot }, r = newRide(), out = { total: 0, crash: 0, power: 0, list: [] }; let stock = CONFIG.power.start;
  D.program.forEach((id, n) => {
    const t = trickOf(id), q = botQuiz(t, B, rng); q.plan.forEach(([ok, time]) => { const k = answer(q, ok, time, D.limit) / 2; shift(r, ok, k); if (ok) stock = Math.min(1, stock + CONFIG.power.ok + CONFIG.power.fast * k); });
    if (usePower && botPower(t, q, r, D, stock)) { stock -= CONFIG.power.cost; power(r, q); out.power++; }
    const tm = timingOf(botPress(B, rng), D); r.side = 1; launch(r, t, t.h * heightRate(t, q, r.gear, D) * tm.rate); while (!stepAir(r, 1 / 60));
    const j = judge(r, q, tm.grade); land(r, j.grade); if (!j.ok) out.crash++; stock = Math.min(1, stock + chargeOf(j)); const s = score(j, q, D.points[n]); out.total += s.total; out.list.push(j.grade);
  }); return out;
}
export { speedOf };

/* ── スマホの傾き ── */
export const SENS = { low: { full: 30, acc: 8.5, rate: 260 }, mid: { full: 22, acc: 6, rate: 185 }, high: { full: 15, acc: 4, rate: 125 } };
// 端末の傾き（beta・gamma・画面の回転）から、画面の左右の傾き roll と、手前・奥の傾き pitch（度）。画面の下を手前へ引く（上を起こす）と pitch が増える
export function tiltOf(beta, gamma, angle = 0) {
  const b = beta * RAD_, g = gamma * RAD_, a = angle * RAD_, ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), uz = Math.cos(b) * Math.cos(g);
  const x = ux * Math.cos(a) - uy * Math.sin(a), y = ux * Math.sin(a) + uy * Math.cos(a);
  return { roll: Math.asin(clamp(-x, -1, 1)) / RAD_, pitch: Math.atan2(y, uz) / RAD_ };
}
/* ジャンプの検出：重力をならして引いた「上向きの加速度」と、画面の上を起こす速さ（度/秒）の合計が、感度の線をこえた瞬間。
   角度そのものは見ない。加速度の変化が小さいとき（ゆっくり起こしただけ）は反応しない */
export function makeFlick() {
  let g = null, cool = 0;
  return {
    reset() { g = null; cool = 0; },
    feed(ax, ay, az, pitchRate, dt, sens) {
      if (!g) { g = [ax, ay, az]; return 0; }
      const k = 1 - Math.exp(-dt / .35), l = [ax - g[0], ay - g[1], az - g[2]], m = Math.hypot(...g) || 1, up = (l[0] * g[0] + l[1] * g[1] + l[2] * g[2]) / m, all = Math.hypot(...l);
      g = g.map((v, i) => v + l[i] * k); cool -= dt;
      const S2 = SENS[sens], power = Math.max(up, all * .55) / S2.acc * .75 + Math.max(0, pitchRate) / S2.rate * .5;
      if (cool <= 0 && all > S2.acc * .4 && (up > S2.acc * .25 || pitchRate > S2.rate * .5) && power >= 1) { cool = .45; return power; }
      return 0;
    },
  };
}
