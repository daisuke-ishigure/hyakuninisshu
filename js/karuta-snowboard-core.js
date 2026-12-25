/* 百人一首 かるたスノーボード（karuta-snowboard.html）のルールと物理。画面にも three.js にも触れない（node だけで試せる）。
   ・コース：断面は「平らな底（半幅 FLAT）＋丸い壁（半径 RAD）」。w … 底の真ん中から雪面にそって測った横の位置（＋は進む向きの左＝x の＋）、s … 下る向きの距離。
   ・滑り：正解するほど（gear）下る速さと、壁を上がる高さが増える。
   ・ジャンプの高さ＝ 技の必要高度 × heightRate（答える速さ・滑る速さ・パワー）× ジャンプの合図のタイミング。必要高度にとどけば技は決まり、とどかなければ転んで雪だるまになる。
   ・左右の動きはすべて自分で操作する（slide）。答え終わったら、反対の壁を上って勢い flow をため、折り返して、跳ぶ壁の縁からジャンプ（stepDrive）。
   ・自分でするのは、板の向きとジャンプの合図。空中の回転・グラブ・着地は自動（stepAir）。
   ・コンピューターも同じ式・同じ物理で滑る（botQuiz・botJump・botAir は、答えと操作をまねるだけ）。 */
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
const RAD_ = Math.PI / 180;

export const CONFIG = {
  setSize: 20, choices: 3, ask: 5, againAfter: 4, course: 170,   // ask … 1回のジャンプの問題の数、course … 1本の滑走距離(m)
  // levels … 正解が 0〜5 問のときの技の難易度(lv)、dirs … ジャンプごとの回る向き（1 フロントサイド・−1 バックサイド）、limit … 1問の秒、win … ジャンプの合図の幅の倍率、slow … 自分で滑るときの時間の進み、sure … 全問正解なら必ず成功、ease … 高さのおまけ、
  // bot … 相手（ok 正解率・fast 速さ・err 合図のずれ・line 使わない）
  difficulty: {
    easy: { limit: 12, win: 1.6, slow: .6, sure: true, ease: .1, levels: [1, 2, 3, 4, 5, 6], dirs: [1, -1, 1, -1], bot: { ok: .72, fast: .3, err: 34, line: 1.2 } },
    normal: { limit: 7, win: .92, slow: .68, ease: .02, levels: [1, 3, 4, 5, 7, 8], dirs: [1, -1, 1, -1], bot: { ok: .8, fast: .45, err: 25, line: .8 } },
    hard: { limit: 4.5, win: .7, slow: .78, ease: 0, levels: [2, 4, 5, 7, 9, 10], dirs: [1, -1, -1, 1], bot: { ok: .88, fast: .62, err: 17, line: .3 } },
  },
  // パワー（加速）：1回で半分使う。gear … 速さの段が上がる量、up … 高さの倍率に足す量（技も1段上がる）。たまる量は ok 正解・fast 速い正解・land 成功・perfect 完ぺき・crash 転倒
  power: { start: .5, cost: .5, gear: 3.5, up: .12, ok: .04, fast: .03, land: .1, perfect: .18, crash: .1 },
  // 答え終わってから跳ぶまで：aim 矢印の角度（度）、start 始めの勢い、high 反対の壁をここまで上ると勢いがいっぱい（縁の高さの割合）、turnAt 折り返しと数える高さ、power パワーでふえる勢い
  line: { aim: 58, start: .3, high: .6, turnAt: .12, power: .2 },
  timing: { perfect: [-.06, .14], good: [-.13, .32], watch: 1.15 },   // 縁に着くまでの秒（−は縁をこえたあと）。watch より前の合図は受けつけない
};
Object.values(CONFIG.difficulty).forEach(d => { d.jumps = d.dirs.length; });

/* ── 技 ──
   size 1小技・2中技・3大技（出題の数と同じ）・h 必要なジャンプ高度(m)・rot 回転(度。＋フロントサイド／−バックサイド)・flip 縦の回転(度)・need 必要な正解数・acc 操作の精度(0〜1、大きいほど正確さがいる)・land 着地で許す角度(度)・
   base 基本点・lv 難易度(1〜10)・grab つかみ方・key グラブの操作の向き */
const G = (id, ja, en, h, need, base, lv, grab, key, land = 40) => ({ id, ja, en, kind: 'grab', h, rot: 0, flip: 0, need, acc: .3, land, base, lv, grab, key });
const S = (id, ja, en, h, rot, flip, need, acc, land, base, lv, grab) => ({ id, ja, en, kind: flip ? 'cork' : 'spin', h, rot, flip, need, acc, land, base, lv, grab, key: rot > 0 ? 'left' : 'right' });
// 縦回転の技。way … 1 前へ・−1 後ろへ、side … 回る軸のななめの度合い（0 まっすぐ前後、大きいほど体を横へたおして回る）
const F = (id, ja, en, h, rot, flip, way, side, base, lv, grab) => ({ id, ja, en, kind: 'flip', h, rot, flip, way, side, need: 3, acc: .6, land: 50, base, lv, grab, key: 'up' });
export const TRICKS = [
  F('frontflip', 'フロントフリップ', 'Front Flip', 2.4, 0, 360, 1, 0, 29, 4, 'indy'),
  F('backflip', 'バックフリップ', 'Backflip', 2.4, 0, 360, -1, 0, 29, 4, 'melon'),
  F('rodeo540', 'ロデオ540', 'Rodeo 540', 2.8, 540, 360, -1, .7, 38, 5, 'mute'),
  F('misty', 'ミスティー・フリップ', 'Misty Flip', 2.8, -540, 360, 1, .7, 38, 5, 'indy'),
  F('mctwist', 'マックツイスト', 'McTwist', 3.2, -540, 360, 1, .25, 47, 6, 'mute'),
  F('haakon', 'ハーコンフリップ', 'Haakon Flip', 3.7, 720, 360, -1, .4, 56, 7, 'indy'),
  F('dback', 'ダブルバックフリップ', 'Double Backflip', 4.2, 0, 720, -1, 0, 66, 8, 'melon'),
  F('dfront', 'ダブルフロントフリップ', 'Double Front Flip', 4.2, 0, 720, 1, 0, 66, 8, 'indy'),
  F('dmc1260', 'ダブルマックツイスト1260', 'Double McTwist 1260', 5.2, -1260, 720, 1, .25, 90, 10, 'mute'),
  S('cork720', 'コーク720', 'Cork 720', 3.1, 720, 360, 3, .6, 50, 46, 6, 'indy'),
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
TRICKS.forEach(t => { t.size = t.lv <= 3 ? 1 : t.lv <= 5 ? 2 : 3; });
/* 正解した数で技が決まる：1回のジャンプの技の段（0〜5問正解）を作る。段の中では回る向きをそろえ、跳ぶ壁が途中で変わらないようにする */
const STEPS = {
  1: { 1: ['melon'], 2: ['tail', 'nose'], 3: ['fs360'], 4: ['fs540', 'backflip'], 5: ['rodeo540', 'fs720'], 6: ['cork720', 'fs900'], 7: ['haakon', 'fs1080'], 8: ['dback', 'dc1080'], 9: ['dc1260'], 10: ['dc1440', 'dc1620'] },
  '-1': { 1: ['indy', 'mute'], 2: ['nose', 'tail'], 3: ['bs360'], 4: ['frontflip', 'bs540'], 5: ['bs720', 'misty'], 6: ['mctwist', 'bs900'], 7: ['bs1080'], 8: ['dfront', 'bs1260'], 9: ['bs1260', 'bs1440'], 10: ['dmc1260'] },
};
export function ladder(D, n) { const dir = D.dirs[n], k = D.dirs.slice(0, n).filter(d => d === dir).length; return D.levels.map(l => { const a = STEPS[dir][l]; return trickOf(a[k % a.length]); }); }
export const stepOf = q => Math.min(CONFIG.ask, q.ok + q.boost);   // いまの段。パワーを使うと1段上がる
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
/* 必要高度に対する倍率。まちがえても技がやさしくなるだけで、高さはあまり変わらない。速い答え・滑る速さ・パワーで少し上がる */
export const heightRate = (q, gear, D) => clamp(1 + .05 * fastOf(q) * accOf(q) + clamp((gear - 3) * .02, -.08, .1) + CONFIG.power.up * q.boost + D.ease, .3, 1.6);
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
// charge（0〜1）は「どれだけ勢いがついたか」。問題の間は、壁の 30%〜78% の高さまで上がれる
export const cruise = charge => speedFor(LIPY * lerp(.3, .78, clamp(charge, 0, 1)));
/* 左右の動きは、すべて自分で操作する。steer … −1（右へ）〜1（左へ）。
   押している間は、そのほうへカーブして壁を上る。上るほど遅くなり、vT で決まる高さより上へは行けない。離すと、重さで底へもどって、まっすぐ下る */
function slide(r, dt, steer, vT) {
  const a = wallAngle(r.w), sg = r.w < 0 ? -1 : 1, y = RAD * (1 - Math.cos(a)), g = -sg * GR * Math.sin(a), u = clamp(steer, -1, 1), E = Math.sqrt(Math.max(0, vT * vT - 2 * GR * y));
  if (Math.abs(u) > .08) r.vw += (u * Math.max(E, u * sg < 0 ? 4 : 0) - r.vw) * (1 - Math.exp(-dt * 6)) + g * .3 * dt; else r.vw += (g * .8 - r.vw * (a > 0 ? 1.1 : 2.4)) * dt;
  r.w += r.vw * dt; r.s += r.vs * dt; r.t += dt; r.pump += ((a > .05 && a < 1 ? 1 : 0) - r.pump) * (1 - Math.exp(-dt * 7));
  const th = Math.atan2(r.vw, Math.max(1, r.vs)); r.yaw = (r.yaw || 0) + ((th - (r.th || 0)) / dt - (r.yaw || 0)) * (1 - Math.exp(-dt * 9)); r.th = th; r.v = Math.hypot(r.vw, r.vs);
}
// 下る速さ：正解するたびに gear が上がって一気に加速し、まちがえると下がる。成功した着地で 0.7 倍、雪だるまになるといちばん下まで落ちる
export const GEAR = 8, SLOWEST = -2, paceOf = r => 4.4 + r.gear * 1.7, gearIn = (r, v) => { r.gear = clamp(r.gear + v, SLOWEST, GEAR); return r.gear; };
// 答えの速さ 0〜1：すぐに答えるほど 1 に近い。加速の大きさは、これで決まる（段階でなく、なめらかに変わる）
export const quickOf = (time, limit) => clamp((.85 - time / limit) / .73, 0, 1);
export function shift(r, ok, quick = 0) { if (ok) r.vs = Math.min(26, r.vs + 2.5 + 8 * quick); return gearIn(r, ok ? .7 + 1.1 * quick : -1); }
export function power(r, q) { q.boost = (q.boost || 0) + 1; r.vs = Math.min(28, r.vs + 9); if (r.mode === 'approach') r.flow = Math.min(1, r.flow + CONFIG.line.power); return gearIn(r, CONFIG.power.gear); }
export function stepRide(r, dt, steer = 0) {
  const to = paceOf(r); r.vs += (to - r.vs) * (1 - Math.exp(-dt * (to > r.vs ? 3 : .9))); r.charge = clamp((r.gear + 1) / 7, 0, 1); slide(r, dt, steer, cruise(r.charge));
  if (Math.abs(r.w) > EDGE - .5) { r.w = clamp(r.w, -EDGE + .5, EDGE - .5); if (r.vw * r.w > 0) r.vw = 0; }   // 問題の間は縁を越えない
}
/* ── 答え終わってから跳ぶまで ──
   leg 0：跳ぶ壁と反対の壁（−side）を上って勢い flow をためる。高く上るほどふえる。 leg 1：折り返して、跳ぶ壁（side）を縁まで上る。
   どちらも自分で曲がる。aim … 矢印の向き（ラジアン）、need … まだそちらへ向いていない、e … このまま滑ると縁に着くまでの秒 */
export const startDrive = (r, h, side) => { Object.assign(r, { mode: 'approach', side, leg: 0, vT: Math.hypot(Math.sqrt(2 * AIR_G * h), speedFor(LIPY)), h, press: null, e: 9, peak: 0, turnY: 0, flow: CONFIG.line.start, need: false, aim: 0, zone: 'down', off: 0 }); };
export const lineRate = f => (f < .68 ? lerp(.4, 1, clamp(f, 0, 1) / .68) : lerp(1, 1.08, (Math.min(1, f) - .68) / .32));   // 勢い → 高さの倍率
// 跳べる高さ。plan … 答えで決まる高さ、rate … 合図の倍率。「やさしい」（sure）は、全問正解なら必要な高さを下回らない
export const jumpH = (r, plan, rate, t, q, D) => { const h = plan * lineRate(r.flow) * rate; return D.sure && q.ok >= CONFIG.ask ? Math.max(h, t.h) : h; };
const HOLD = .35;   // 縁の直前と、合図を出したあとは、手がぶれても縁まで上りきる（スマホを振ると傾きが乱れるため）
export function stepDrive(r, dt, steer) {
  const Li = CONFIG.line, to = 4.6 + Math.max(0, r.gear) * .8; r.vs += (to - r.vs) * (1 - Math.exp(-dt * 1.1)); const hold = r.leg === 1 && (r.press != null || r.e < HOLD), u = hold ? r.side : steer; slide(r, dt, u, r.vT * lerp(.96, 1.03, r.flow));
  const y = RAD * (1 - Math.cos(wallAngle(r.w))) / LIPY, far = r.w * r.side < 0; if (far && y > r.peak) { r.flow = Math.min(1, r.flow + (Math.min(y, Li.high) - Math.min(r.peak, Li.high)) / Li.high * (1 - Li.start)); r.peak = y; }
  if (!r.leg && r.peak > Li.turnAt && r.vw * r.side > .4) { r.leg = 1; r.turnY = r.peak; }
  if (!r.leg || far) r.w = clamp(r.w, -EDGE + .1, EDGE - .1);
  const dir = r.leg || r.flow > .93 ? r.side : -r.side; r.aim = dir * Li.aim * RAD_; r.need = r.vw * dir < .6; r.zone = r.w * dir > 0 ? 'up' : 'down';
  r.e = 9; if (r.leg && !far && r.vw * r.side > 0) { const q = { ...r }; let n = 0; while (n < 48 && q.w * q.side < EDGE) { slide(q, 1 / 30, u, r.vT * lerp(.96, 1.03, r.flow)); n++; } if (n < 48) r.e = n / 30 - (q.w * q.side - EDGE) / Math.max(1, Math.abs(q.vw)); }
  return r.leg === 1 && r.w * r.side >= EDGE;
}
// 矢印のほうへ曲がる（テスト用）
export const autoSteer = r => (r.need || r.leg || r.flow < .93 ? Math.sign(r.aim) : 0);

/* ── モグラ：ときどき、進むさきに顔を出す。当たると大きく遅くなる ──
   every … 次に出るまでの秒、lead … 何秒ぶん先に出るか、wide … 当たる幅の半分 */
export const MOLE = { easy: { every: [10, 15], lead: 2.8, wide: .8 }, normal: { every: [6, 9.5], lead: 2.2, wide: 1.05 }, hard: { every: [4, 6.5], lead: 1.85, wide: 1.15 } };
export const moleWait = (d, rng = Math.random) => lerp(MOLE[d].every[0], MOLE[d].every[1], rng());
export const moleLead = (r, d) => Math.max(15, r.vs * MOLE[d].lead);
export function moleHit(r) { r.vs *= .4; gearIn(r, -1.4); r.gear = Math.max(r.open ? 0 : SLOWEST, r.gear); }

/* ── 空中 ── */
export function launch(r, t, h) {
  r.w = r.side * EDGE; r.mode = 'air';
  r.air = { trick: t, h, T: airTime(h), ok: reach(t, h), t: 0, y: 0, vy: Math.sqrt(2 * AIR_G * h), psi: 0, wp: 0, phi: 0, leanX: 0, grab: 0 }; return r.air;
}
// 空中でバランスをくずす（技の途中の問題をまちがえたとき）：回りきれないまま、かたむいて落ちる
export function slip(a) { a.ok = false; a.slip = { p: clamp(a.t / a.T, 0, 1), e: a.e || 0, y: a.y }; }
export const reach = (t, h) => h >= t.h - .05;   // 必要な高さにとどいたか
// 縁をこえた直後の合図（おそめ）：その場の高さから、h まで上がる勢いに変える
export function boost(r, h) { const a = r.air; if (h <= a.h) return; a.vy = Math.sqrt(2 * AIR_G * Math.max(.05, h - a.y)); a.h = h; a.T = a.t + (a.vy + Math.sqrt(2 * AIR_G * h)) / AIR_G; a.ok = reach(a.trick, h); }
// 着地：来た壁を下りていく。転んだときは勢いがなくなる
export function land(r, grade) { const a = r.air; r.mode = 'ride'; r.w = r.side * EDGE; r.vw = -r.side * Math.sqrt(2 * AIR_G * a.h) * (grade === 'crash' ? .3 : .95); r.air = null; r.pump = 0; if (grade === 'crash') { r.gear = SLOWEST; r.vs = Math.min(r.vs, 2.6); } else if (r.gear > 0) r.gear *= .7; }
const ease = q => q * .72 + .28 * q * q * (3 - 2 * q);
/* 空中は自動：高さが足りていれば着地の少し前に回りきって板をまっすぐにもどす。足りないと、回っている途中で雪面に着いてしまう */
export function stepAir(r, dt) {
  const a = r.air, t = a.trick; a.t += dt; a.vy -= AIR_G * dt; a.y = Math.max(0, a.vy * dt + a.y); const p = clamp(a.t / a.T, 0, 1), e = a.slip ? Math.min(.92, a.slip.e + (p - a.slip.p) * .45) : ease(a.ok ? clamp((p - .03) / .87, 0, 1) : p * .7), psi = t.rot * RAD_ * e;
  a.wp = (psi - a.psi) / dt; a.psi = psi; a.phi = t.flip * RAD_ * e; a.e = e; if (a.slip) a.leanX = .8 * ((p - a.slip.p) / Math.max(.05, 1 - a.slip.p)) ** 2; else if (!a.ok) a.leanX = .75 * p * p;
  const on = t.kind === 'grab' ? p > .1 && (p < .8 || !a.ok) : p > .2 && p < .76; a.grab += ((on ? 1 : 0) - a.grab) * (1 - Math.exp(-dt * (on ? 10 : 13)));
  return a.t >= a.T;
}
/* 着地の判定。grade：perfect 完ぺき（緑の合図で跳んだ）／clean 成功／crash 高さが足りずに転倒 */
export function judge(r, q, timing) {
  const a = r.air, t = a.trick; return { trick: t, h: a.h, rot: a.ok ? t.rot : 0, flip: a.ok ? t.flip / 360 : 0, ok: a.ok, timing, grade: !a.ok ? 'crash' : timing === 'perfect' ? 'perfect' : 'clean' };
}

/* ── 得点：1本の満点は100点。4回のジャンプで25点ずつ。1回の中は 技15（難しい技ほど多い）・正解5・答える速さ2・ジャンプの合図3 ── */
export const PART = { trick: 15, acc: 5, fast: 2, jump: 3 };
export function score(j, q, top) {   // top … その難易度でいちばん上の段の技
  const n = CONFIG.ask, k = j.ok ? 1 : .5;
  const p = { trick: j.ok ? Math.round(PART.trick * Math.min(1, j.trick.base / top.base)) : 0, acc: Math.floor(PART.acc * Math.min(1, q.ok / n) * k), fast: Math.round(PART.fast * Math.min(1, q.quick / n) * k), jump: j.ok ? (j.timing === 'perfect' ? PART.jump : j.timing === 'good' || j.timing === 'late' ? 1 : 0) : 0 };
  return { p, max: 25, total: p.trick + p.acc + p.fast + p.jump };
}
export const chargeOf = j => CONFIG.power[j.grade === 'crash' ? 'crash' : j.grade === 'perfect' ? 'perfect' : 'land'];
export const rankOf = total => (total >= 90 ? 'S' : total >= 75 ? 'A' : total >= 55 ? 'B' : 'C');

/* ── コンピューター（同じルールで滑る） ── */
export const gauss = rng => (rng() + rng() + rng() + rng() - 2) * 1.1;
export function botQuiz(D, rng = Math.random) { const q = newQuiz(); for (let i = 0; i < CONFIG.ask; i++) { const p = clamp(.95 - D.bot.fast * .8 + (rng() - .5) * .4, .12, 1); q.plan = [...(q.plan || []), [rng() < D.bot.ok, p * D.limit]]; } return q; }
export const botPress = (D, rng = Math.random) => clamp(.04 + gauss(rng) * D.bot.err * .0042 * D.win, -.15, .6);
// パワーを使うか：全部答えたあと、まだ上の技があるときに使う
export const botPower = (q, stock) => stock >= CONFIG.power.cost - 1e-6 && stepOf(q) < CONFIG.ask;
/* 1人の1本を最後まで計算する（難しさの調整とテスト用） */
export function simRun(D, bot, rng = Math.random, usePower = true) {
  const B = { ...D, bot }, r = newRide(), out = { total: 0, crash: 0, power: 0, list: [] }; let stock = CONFIG.power.start;
  D.dirs.forEach((dir, n) => {
    const L = ladder(D, n), q = botQuiz(B, rng); q.plan.forEach(([ok, time]) => { const k = answer(q, ok, time, D.limit) / 2; shift(r, ok, quickOf(time, D.limit)); if (ok) stock = Math.min(1, stock + CONFIG.power.ok + CONFIG.power.fast * k); });
    if (usePower && botPower(q, stock)) { stock -= CONFIG.power.cost; power(r, q); out.power++; }
    const t = L[stepOf(q)];
    const tm = timingOf(botPress(B, rng), D), plan = t.h * heightRate(q, r.gear, D); r.w = 0; r.vw = 0; startDrive(r, plan, -dir); while (!stepDrive(r, 1 / 60, autoSteer(r))); launch(r, t, jumpH(r, plan, tm.rate, t, q, D)); while (!stepAir(r, 1 / 60));
    const j = judge(r, q, tm.grade); land(r, j.grade); if (!j.ok) out.crash++; stock = Math.min(1, stock + chargeOf(j)); const s = score(j, q, L[CONFIG.ask]); out.total += s.total; out.list.push(j.grade);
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
