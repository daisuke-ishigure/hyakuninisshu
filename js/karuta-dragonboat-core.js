/* かるたドラゴンボートレース（karuta-dragonboat.html）のルール。画面（DOM・three.js）は使わないので、node だけで動かして確かめられる。
   コース：真ん中の線を1mごとの点で持つ。ボートの位置は、線にそって進んだ距離 s と、線からの横のずれ d（右が＋）、線に対する向き h（右が＋・ラジアン）で表す。
   世界の座標は at(course, s, d)。ψ（psi）＝線の向きで、前は (sinψ, cosψ)、右は (−cosψ, sinψ)。右に曲がると ψ は減る。
   パンダ（あなた）もライオンも、同じ stepBoat・同じ速さの決まりで進む。ライオンだけの特別な加速はない（ライオンの調整は、答える速さ・正解率・炎をねらう割合だけ）。 */

export const CONFIG = {
  setSize: 20, choices: 3, againAfter: 4,
  distances: { short: 400, middle: 650, long: 1000 },
  difficulty: {
    easy:   { limit: 12, half: 10.5, radius: 140, bend: [90, 130], straight: [40, 70], gateEvery: 95, gateHalf: 4.4, center: 1.9, gateSwing: .55, follow: .5, cpu: { acc: .62, min: 4.6, max: 8.6, err: 2.3, fire: 0 } },
    normal: { limit: 9,  half: 9.5,  radius: 95,  bend: [70, 110], straight: [25, 50], gateEvery: 80, gateHalf: 4.1, center: 1.6, gateSwing: .75, follow: .35,  cpu: { acc: .76, min: 2.9, max: 6.2, err: 1.5, fire: .45 } },
    hard:   { limit: 6.5, half: 8.5, radius: 62,  bend: [55, 90],  straight: [12, 30], gateEvery: 66, gateHalf: 3.8, center: 1.3, gateSwing: .95, follow: .2, cpu: { acc: .85, min: 2.1, max: 4.8, err: .9, fire: .55 } },
  },
  boat: {
    len: 8.6, wid: 1.9,                 // ぶつかる大きさ（長さ・幅）
    dash: 2.5, draft: 1, spurt: .7,     // 門の真ん中・引き波・ラストスパートで増える速さ（m/s）
    accel: 1.15, brake: 1.9,            // 速さが変わるのにかかる時間（秒）
    turn: .5, turnLag: .26, maxH: .7,   // 曲がる速さ（ラジアン/秒）・舵のきき始めの遅れ・線に対する向きの上限
    settle: .32,                        // 舵をはなすと、ゆっくりコースの向きにもどる
  },
  /* ギア（1〜3速）：速さ（m/s）・1秒に使うエネルギー・1秒にこぐ回数・こぐ力（見た目）。1速は使わない。なくなると1速にもどる */
  gears: [null, { v: 5.7, use: 0, rate: .82, pow: .15 }, { v: 7.2, use: .075, rate: 1.2, pow: .6 }, { v: 8.9, use: .185, rate: 1.75, pow: 1 }],
  /* エネルギー（0〜1）：ok は答えの速さ（ふつう・速い・とても速い）ごと。満タンになった直後の hold 秒は、ギアを上げていてもへらない */
  energy: { start: .3, ok: [.17, .23, .3], gate: .04, center: .08, orb: .06, buoy: -.05, ng: -.15, late: -.05, hold: 1.5 },
  stumbleSec: 1.8,
  /* 竜の炎：エネルギーが満タンのときに吹け、吹くとゼロになる。竜の首は45度ずつ1周まわり、向いている方へ spread（度）の幅で range m まで届く。
     当たると sink 秒しずみかけて止まる（止まるまでと走り出しも入れて、失う時間がおよそ3秒になる）。そのあと guard 秒は、もう当たらない */
  fire: { sec: 1.1, cool: .45, speed: 42, range: 28, spread: 23, turn: .4, sink: 3, drag: .75, guard: 6, aim: 2.6, stop: 14 },
  rubber: { span: 28, think: .42, acc: .16 },
};

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
export const shuffle = (a, rng = Math.random) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/* ── 出題（かるたラグビーと同じ山札） ── */
export function makeDeck(nums, rng = Math.random) {
  let pool = [], last = null;
  const due = [];   // まちがえた歌：少しあとでもう一度出す { n, k（あと何問で出すか） }
  return {
    again(n, after = CONFIG.againAfter) { if (!due.some(d => d.n === n)) due.push({ n, k: after }); },
    next() {
      due.forEach(d => { d.k--; });
      const i = due.findIndex(d => d.k <= 0 && d.n !== last);
      if (i >= 0) { last = due.splice(i, 1)[0].n; pool = pool.filter(n => n !== last); return last; }
      if (!pool.length) {
        pool = shuffle(nums.slice(), rng);
        if (pool.length > 1 && pool[pool.length - 1] === last) [pool[0], pool[pool.length - 1]] = [pool[pool.length - 1], pool[0]];
      }
      last = pool.pop();
      return last;
    },
  };
}
export function choicesFor(n, nums, rng = Math.random, count = CONFIG.choices) {
  return shuffle([n, ...shuffle(nums.filter(x => x !== n), rng).slice(0, count - 1)], rng);
}

/* ── コース ── */
const BACK = 60, FRONT = 220;   // スタートの手前・ゴールの先にも線をのばす
export function makeCourse(dist, D, rng = Math.random) {
  const n = BACK + dist + FRONT + 1, k = new Float32Array(n), x = new Float32Array(n), z = new Float32Array(n), psi = new Float32Array(n);
  const R = ([a, b]) => lerp(a, b, rng());
  // カーブ：左右を交互に（ときどき同じ向きが続く）。強さはなめらかに増えて減る
  let s = 45, side = rng() < .5 ? -1 : 1;
  const bends = [];
  while (s < dist - 45) {
    const len = Math.min(R(D.bend), dist - 25 - s); if (len < 35) break;
    const r = D.radius * lerp(1, 1.5, rng());
    bends.push({ s, len, dir: side, r });
    for (let i = 0; i <= len; i++) k[Math.round(s + i) + BACK] = side / r * Math.sin(Math.PI * i / len) ** 2 * 1.6;
    s += len + R(D.straight); side = rng() < .8 ? -side : side;
  }
  for (let i = 1; i < n; i++) {
    psi[i] = psi[i - 1] - (k[i] + k[i - 1]) / 2;
    const m = (psi[i] + psi[i - 1]) / 2; x[i] = x[i - 1] + Math.sin(m); z[i] = z[i - 1] + Math.cos(m);
  }
  const ox = x[BACK], oz = z[BACK]; for (let i = 0; i < n; i++) { x[i] -= ox; z[i] -= oz; }
  // 門（鳥居）：左右にずらして置く。真ん中を通るとボーナス
  const gates = [], room = D.half - D.gateHalf - .9;
  let gs = 62, side2 = rng() < .5 ? -1 : 1;
  while (gs < dist - 32) { gates.push({ s: gs, d: side2 * room * D.gateSwing * lerp(.45, 1, rng()), half: D.gateHalf, center: D.center }); side2 = -side2; gs += D.gateEvery * lerp(.9, 1.15, rng()); }
  // 金の玉：門と門の間に4つずつ、次の門へ向かう道すじから少しはずして置く
  const orbs = []; let ps = 0, pd = 0;
  gates.forEach((g, i) => { const w = (i % 2 ? 1 : -1) * 1.5; for (let q = 0; q < 4; q++) { const t = .34 + q * .1, e = t * t * (3 - 2 * t); orbs.push({ s: lerp(ps, g.s, t), d: clamp(lerp(pd, g.d, e) + w, -D.half + 1.8, D.half - 1.8), taken: false }); } ps = g.s; pd = g.d; });
  return { orbs, dist, half: D.half, follow: D.follow, k, x, z, psi, n, bends, gates };
}
const idx = (c, s) => clamp(s + BACK, 0, c.n - 1.001);
const mix = (arr, f) => { const i = Math.floor(f), t = f - i; return arr[i] * (1 - t) + arr[i + 1] * t; };
export const curveAt = (c, s) => mix(c.k, idx(c, s));
export function at(c, s, d = 0) {
  const f = idx(c, s), p = mix(c.psi, f);
  return { x: mix(c.x, f) - Math.cos(p) * d, z: mix(c.z, f) + Math.sin(p) * d, psi: p };
}

/* ── ボート ── */
export function newBoat(d) {
  return { s: 0, d, h: 0, yaw: 0, v: 0, gear: 1, energy: CONFIG.energy.start, hold: 0, high: 0, boost: 0, dash: 0, combo: 0, best: 0, stumble: 0, phase: 0, rate: .7, top: 0, gate: 0, centers: 0, passed: 0, buoyCool: 0, back: false, knock: 0, held: -1, off: false, done: 0, hits: 0, orbs: 0, draft: 0, spurt: false,
    neck: 0, neckAt: 0, neckGo: 0, neckT: 0, neckQ: 0, shots: 0, breath: 0, breathCool: 0, flame: 0, aim: 0, sink: 0, guard: 0, burns: 0, burned: 0 };   // 竜の首：今の向き（ラジアン・右が＋）・今の段（45度ずつ）・動いている向き・動き始めてからの時間・待っている回数／炎：吹いた回数・吹いている残り・次まで・のびた長さ・ねらっている残り／しずみかけの残り・当たらない残り・当てた回数・当てられた回数
}
// こぐ速さ（1秒に何回）。力が強いほど速くこぐ
export const strokeRate = b => (b.stumble > 0 ? .55 : CONFIG.gears[b.gear].rate + (b.dash > 0 ? .15 : 0));
// 水をかいている間（phase 0〜.48）だけ前に押される。1周の平均は 1
export const pushOf = phase => (phase < .48 ? 1.9 * Math.sin(Math.PI * phase / .48) ** .7 : .12);
export function targetSpeed(b, cfg = CONFIG.boat) {
  let v = b.stumble > 0 ? CONFIG.gears[1].v * .58 : CONFIG.gears[b.gear].v;
  if (b.dash > 0) v += cfg.dash;
  v += cfg.draft * b.draft + (b.spurt ? cfg.spurt : 0);
  return v;
}
/* 1コマ進める。u は舵（−1 左 〜 1 右）。起きたこと（ブイ・門・コースの外）を ev に入れて返す */
export function stepBoat(b, u, dt, course, { rowing = true, follow = course.follow } = {}) {
  const cfg = CONFIG.boat, ev = [], k = curveAt(course, b.s);
  if (b.sink) { b.sink = Math.max(0, b.sink - dt); if (!b.sink) ev.push({ t: 'recover' }); }
  else {
    if (b.gear === 3) b.high += dt;
    b.hold = Math.max(0, b.hold - dt); if (rowing && !b.hold) b.energy = Math.max(0, b.energy - CONFIG.gears[b.gear].use * dt);
    if (!b.energy && b.gear > 1) { b.gear = 1; ev.push({ t: 'empty' }); }
    b.boost += (CONFIG.gears[b.gear].pow - b.boost) * Math.min(1, dt * 2.5);
  }
  b.dash = Math.max(0, b.dash - dt); b.stumble = Math.max(0, b.stumble - dt); b.knock = Math.max(0, b.knock - dt); b.buoyCool = Math.max(0, b.buoyCool - dt);
  // コースから遠くはなれたら、自動でもどる
  if (!b.back && Math.abs(b.d) > course.half + 3.2) { b.back = true; ev.push({ t: 'return' }); }
  if (b.back) { u = steerTo(b, 0, course, 9); if (Math.abs(b.d) < course.half - 2.2) b.back = false; }
  // こぐ
  if (rowing && !b.sink) {
    b.rate += (strokeRate(b) - b.rate) * Math.min(1, dt * 4);
    const p0 = b.phase; b.phase = (b.phase + b.rate * dt) % 1; if (b.phase < p0) ev.push({ t: 'stroke' });
  }
  // 速さ：水をかくたびに押される。大きく曲がると少し遅くなり、コースの外では重くなる
  b.off = Math.abs(b.d) > course.half;
  let vt = rowing && !b.knock ? targetSpeed(b) : 0;
  vt *= 1 - .1 * Math.min(1, Math.abs(b.yaw) / cfg.turn) - .08 * Math.min(1, Math.abs(b.h) / cfg.maxH);
  if (b.off) vt *= .5;
  if (b.knock) b.v *= Math.exp(-dt * 1.6);   // はね返されて下がっている間
  else if (b.sink) b.v *= Math.exp(-dt * CONFIG.fire.drag);
  else if (vt > b.v) b.v += (vt - b.v) * (1 - Math.exp(-dt / cfg.accel)) * pushOf(b.phase);
  else b.v += (vt - b.v) * (1 - Math.exp(-dt / (rowing ? cfg.brake : 3.2)));
  b.top = Math.max(b.top, b.v);
  // 舵：少し遅れてきき始める。止まりかけのときは曲がりにくい
  const grip = clamp(b.v / 4, .25, 1);
  b.yaw += (u * cfg.turn * grip - b.yaw) * (1 - Math.exp(-dt / cfg.turnLag));
  b.h += (b.yaw - k * b.v * Math.cos(b.h) * (1 - follow) - b.h * cfg.settle * (1 - Math.abs(u) * .8)) * dt;
  b.h = clamp(b.h, -cfg.maxH, cfg.maxH);
  // 進む：カーブの内側を通るほど近道
  const s0 = b.s;
  b.s += b.v * Math.cos(b.h) / Math.max(.5, 1 - k * b.d) * dt; if (b.v > 0) b.d += b.v * Math.sin(b.h) * dt;
  if (b.knock) { const g = course.gates[b.held]; if (g) b.h += (clamp((g.d - b.d) * .12, -.4, .4) - b.h) * Math.min(1, dt * 3); }   // へさきを鳥居のほうへ向け直す
  gateWall(b, u, s0, dt, course, ev);
  // ブイ
  if (b.s > 0 && b.s < course.dist && Math.abs(b.d) > course.half - .7 && !b.buoyCool && !b.back) {
    const out = Math.sign(b.d) * b.h > -.03;
    if (out) { b.buoyCool = 1.1; b.v *= .55; b.boost *= .55; b.dash = 0; b.h *= -.35; b.yaw *= .3; b.hits++; addEnergy(b, CONFIG.energy.buoy); ev.push({ t: 'buoy', side: Math.sign(b.d) }); }
  }
  // 金の玉：へさきのあたりで取る。先に通ったほうのもの
  for (const o of course.orbs) if (!o.taken && Math.abs(o.s - b.s - 2) < 2.8 && Math.abs(o.d - b.d) < 1.35) { o.taken = true; b.orbs++; ev.push({ t: 'orb', o }); if (addEnergy(b, CONFIG.energy.orb)) ev.push({ t: 'full' }); }
  // 門
  const g = course.gates[b.gate];
  if (g && b.s >= g.s) {
    const p = (g.s - s0) / Math.max(.0001, b.s - s0), off = Math.abs(b.d - (1 - p) * b.v * Math.sin(b.h) * dt - g.d);
    const q = off <= g.center ? 2 : 1;
    b.gate++; b.passed++; b.held = -1; b.centers += q === 2 ? 1 : 0;
    if (q === 2) b.dash = 2.8;
    if (addEnergy(b, q === 2 ? CONFIG.energy.center : CONFIG.energy.gate)) ev.push({ t: 'full' });
    ev.push({ t: 'gate', q, g });
  }
  if (!b.done && b.s >= course.dist) { b.done = 1; ev.push({ t: 'goal' }); }
  return ev;
}
/* 鳥居：中しか通れない（柱の外側は、浮きの縄でふさがれている）。
   へさきが柱や縄に当たると、はね返されて少し下がる。もう一度当たると、縄にそって鳥居の中へすべるので、動けなくなることはない。
   くぐっている間は、船体が柱をこえて横へ出ない */
const BOW = 4.2, BEAM = .8;   // ボートの真ん中からへさきまで・船の幅の半分＋すき間
export const gateRoom = g => g.half - BEAM;
function gateWall(b, u, s0, dt, course, ev) {
  for (let i = Math.max(0, b.gate - 1); i <= b.gate && i < course.gates.length; i++) {
    const g = course.gates[i], room = gateRoom(g), rel = g.s - b.s; if (Math.abs(rel) > BOW) continue;
    const off = b.d + rel * Math.sin(b.h) - g.d; if (Math.abs(off) <= room) continue;
    const sd = Math.sign(off);
    if (g.s - s0 >= BOW - .001) {   // 正面から当たった：進めない
      b.s = g.s - BOW;
      if (b.held !== i) { b.held = i; b.knock = .8; b.v = -clamp(b.v * .4, 1, 2.6); b.boost *= .5; b.dash = 0; b.hits++; addEnergy(b, CONFIG.energy.buoy); ev.push({ t: 'wall', post: Math.abs(off) < g.half + 1.1, side: sd, g }); }
      else { b.v = Math.min(b.v, 1.4); b.d -= sd * (1.5 + clamp(-sd * u, -.5, 1) * 1.3) * dt; b.h += (-sd * .15 - b.h) * Math.min(1, dt * 4); }
    } else {                        // くぐる途中で柱にこすった
      b.d -= sd * (Math.abs(off) - room); if (sd * b.h > 0) b.h *= .2;
      if (!b.buoyCool) { b.buoyCool = 1.1; b.v *= .6; b.boost *= .7; b.hits++; ev.push({ t: 'wall', post: true, side: sd, g }); }
    }
  }
}
// 目標の横位置 td に向けて舵を切る（ライオンの操縦と、自動でもどるとき）
export function steerTo(b, td, course, look = 15) {
  const want = clamp(Math.atan2(td - b.d, look), -.5, .5), k = curveAt(course, b.s + b.v * .3);
  return clamp((want - b.h) * 2.6 + k * b.v * (1 - course.follow) / CONFIG.boat.turn - b.yaw * .25, -1, 1);
}
// 2そうが並んで近づきすぎたら、たがいに押し合う
export function bump(a, b, dt) {
  const L = CONFIG.boat.len * .94, W = CONFIG.boat.wid, ds = a.s - b.s, dd = a.d - b.d;
  if (Math.abs(ds) > L || Math.abs(dd) > W) return false;
  const sg = dd >= 0 ? 1 : -1, f = (W - Math.abs(dd)) * Math.min(1, dt * 9) * .5;
  a.d += sg * f; b.d -= sg * f; a.h += (sg * .12 - a.h) * Math.min(1, dt * 3); b.h += (-sg * .12 - b.h) * Math.min(1, dt * 3);
  return true;
}

/* ── 答え・エネルギー・ギア ── */
// 答えの速さ（3段階）：とても速い 2・速い 1・ふつう 0
export const speedRank = (time, limit) => { const r = time / limit; return r <= .34 ? 2 : r <= .62 ? 1 : 0; };
export const comboMul = c => Math.min(1.5, 1 + .1 * Math.max(0, c - 1));
// 満タンになったときだけ true
export function addEnergy(b, v) {
  const was = b.energy; b.energy = clamp(b.energy + v, 0, 1);
  if (b.energy < 1 || v <= 0) return false; b.hold = CONFIG.energy.hold; return was < 1;
}
export function setGear(b, g) { g = clamp(g, 1, 3); if (g === b.gear || (g > 1 && b.energy < .02) || b.done) return false; b.gear = g; return true; }
export function answerOk(b, time, limit) {
  const rank = speedRank(time, limit); b.combo++; b.best = Math.max(b.best, b.combo); b.stumble = 0;
  const gain = CONFIG.energy.ok[rank] * comboMul(b.combo); return { rank, gain, full: addEnergy(b, gain) };
}
export function answerNg(b) { b.combo = 0; b.stumble = CONFIG.stumbleSec; addEnergy(b, CONFIG.energy.ng); }
export function answerLate(b) { b.combo = 0; addEnergy(b, CONFIG.energy.late); }

/* ── 竜の首 ── */
const STEP = Math.PI / 4;
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const easeIO = t => (t < .5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);
export function turnNeck(b, dir) { b.neckQ = clamp(b.neckQ + Math.sign(dir), -4, 4); }   // 動いている間に押した分は、続けて回る
function stepNeck(b, dt) {
  if (!b.neckGo) { if (!b.neckQ) return; b.neckGo = Math.sign(b.neckQ); b.neckQ -= b.neckGo; b.neckT = 0; }
  b.neckT = Math.min(1, b.neckT + dt / CONFIG.fire.turn); b.neck = (b.neckAt + b.neckGo * easeIO(b.neckT)) * STEP;
  if (b.neckT >= 1) { b.neckAt += b.neckGo; b.neckGo = 0; b.neck = b.neckAt * STEP; }
}

/* ── 竜の炎 ── */
export const canBreathe = b => b.energy >= 1 && !b.breath && !b.breathCool && !b.aim && !b.sink && !b.done;
export function breathe(b) { if (!canBreathe(b)) return false; b.breath = CONFIG.fire.sec; b.flame = 0; b.energy = b.hold = 0; b.shots++; return true; }
/* 竜の頭（へさき）から見た相手の船：向き a（船の前が0・右が＋）・いちばん近い所までの長さ far・首をあと何段回すと届くか turn（0 なら今の向きで届く）。
   船は長いので、船体のどこかに炎が届けば当たり */
const HEAD = 4.6, HULL = [-4, -2, 0, 2, 4];
export function sight(b, t) {
  const ps = HULL.map(l => { const x = t.s + l - b.s - HEAD, y = t.d + Math.sin(t.h) * l - b.d - Math.sin(b.h) * HEAD; return { a: wrap(Math.atan2(y, x) - b.h), r: Math.hypot(x, y) }; });
  const far = Math.min(...ps.map(p => p.r)), sp = CONFIG.fire.spread * Math.PI / 180, on = n => ps.some(p => p.r <= CONFIG.fire.range && Math.abs(wrap(p.a - n)) <= sp);
  const c = ps[2].a; if (on(b.neck)) return { a: c, far, turn: 0 };
  const e = wrap(ps[2].a - b.neck), k = Math.round(e / STEP); return { a: c, far, turn: k || Math.sign(e) || 1 };
}
export const locked = (b, t) => !sight(b, t).turn;
const burnable = (R, t) => !t.done && !t.sink && !t.guard && R.course.dist - t.s > CONFIG.fire.stop;   // ゴールのすぐ手前では当たらない
function stepFire(R, b, t, who, dt, out) {
  const F = CONFIG.fire; stepNeck(b, dt); b.breathCool = Math.max(0, b.breathCool - dt); if (!b.sink) b.guard = Math.max(0, b.guard - dt);
  if (b.aim) { b.aim = Math.max(0, b.aim - dt); if (b.sink || b.done) b.aim = 0; else if (!b.aim) { b.breath = F.sec; b.flame = b.energy = b.hold = 0; b.shots++; out.push({ t: 'breath', who }); } }
  if (!b.breath) return;
  b.breath = Math.max(0, b.breath - dt); b.flame = Math.min(F.range, b.flame + F.speed * dt);
  if (burnable(R, t) && locked(b, t) && sight(b, t).far <= b.flame) {
    t.sink = F.sink; t.guard = F.guard; t.boost *= .4; t.dash = t.stumble = 0; t.burned++; b.burns++; b.breath = Math.min(b.breath, .35); out.push({ t: 'burn', who });
  }
  if (!b.breath) { b.breathCool = F.cool; b.flame = 0; }
}
// ライオンにねらわれている間に正解すると、力強い水しぶきで炎を消せる
export function quench(R) { const c = R.cpu; if (R.me.sink || !(c.aim || c.breath)) return false; c.aim = c.breath = c.flame = c.energy = 0; return true; }

/* ── ライオンチーム ── */
export function newRival(D, rng = Math.random) { return { D, rng, wait: 1.2 + rng() * 1.2, err: 0, errGate: -1, chance: false, plan: '', far: 0, look: 0 }; }
/* lead：あなたが何m前にいるか。前にいるほど、ライオンは少しだけ速く・正しく答える（うしろなら少しゆっくり）。差が大きくても効き目に上限がある */
export function rivalThink(r, b, lead, dt) {
  const c = r.D.cpu, R = CONFIG.rubber;
  r.wait -= dt; if (r.wait > 0) return null;
  const a = clamp(lead / R.span, -1, 1), acc = clamp(c.acc + R.acc * a + (r.chance ? .1 : 0), .3, .96);
  const t = r.think || lerp(c.min, c.max, .5), ok = r.rng() < acc; r.chance = false;
  if (ok) answerOk(b, t, r.D.limit); else answerNg(b);
  r.think = Math.min(r.D.limit, lerp(c.min, c.max, (r.rng() + r.rng()) / 2) * (1 - R.think * a));
  r.wait = r.think + (ok ? .9 : 1.7);
  return { ok };
}
/* ギアと首：エネルギーをギアに使うか（'go'）、炎のためにためるか（'fire'）を、使い切るたびに決め直す */
function rivalDrive(R, dt, out) {
  const { rival: r, cpu: b, me } = R, left = R.course.dist - b.s, near = Math.abs(me.s - b.s) < 34;
  if (!r.plan || (r.plan === 'go' && b.energy < .03)) r.plan = r.rng() < r.D.cpu.fire && near && left > 160 ? 'fire' : 'go';
  if (r.plan === 'fire' && (left < 70 || (r.far = near ? 0 : r.far + dt) > 4 || me.done)) r.plan = 'go';
  if (b.aim || b.breath) return; if (b.shots !== (r.shots || 0)) { r.shots = b.shots; r.plan = ''; return; }
  if (r.plan === 'fire') {
    setGear(b, 1); r.look -= dt; if (b.energy < .6 || r.look > 0 || b.neckGo || b.neckQ) return;
    const t = sight(b, me).turn; if (t) { turnNeck(b, t); r.look = .25; } else if (canBreathe(b) && burnable(R, me)) { b.aim = CONFIG.fire.aim; out.push({ t: 'aim', who: 1 }); }
  } else if (b.gear === 1 ? b.energy > .3 || left < 90 : false) setGear(b, b.energy > .62 || left < 110 ? 3 : 2);
}
export function rivalSteer(r, b, me, course) {
  if (r.errGate !== b.gate) { r.errGate = b.gate; const m = r.D.gateHalf - BEAM - .7; r.err = clamp((r.rng() + r.rng() + r.rng() - 1.5) * r.D.cpu.err * 1.35, -m, m); }   // 門ごとに、ねらいが少しずれる
  const g = course.gates[b.gate], far = g ? g.s - b.s : 1e9;
  let td = g && far < 70 ? g.d + r.err : clamp(Math.sign(curveAt(course, b.s + 12)) * course.half * .25, -3, 3);
  if (Math.abs(b.s - me.s) < 11 && Math.abs(td - me.d) < 2.3) td = me.d + (b.d >= me.d ? 2.4 : -2.4);   // 並んでいるときは、ぶつからないように横をあける
  if (g && far < 45) td = clamp(td, g.d - gateRoom(g) + .4, g.d + gateRoom(g) - .4);   // 鳥居の近くでは、必ず中へ
  td = clamp(td, -course.half + 1.8, course.half - 1.8);
  return steerTo(b, td, course, clamp(far * .5, 9, 20));
}

/* ── レース ── */
export function newRace(distKey, diff, rng = Math.random) {
  const D = CONFIG.difficulty[diff], course = makeCourse(CONFIG.distances[distKey], D, rng), side = rng() < .5 ? 1 : -1;
  return { D, course, me: newBoat(2.6 * side), cpu: newBoat(-2.6 * side), rival: newRival(D, rng), time: 0, first: null, tMe: 0, tCpu: 0 };
}
/* 引き波：前のボートのすぐうしろ（8〜20m・ほぼ真うしろ）につくと、少し速くなる。2そうとも同じ決まり */
function drafting(a, b, dt) {
  const gap = b.s - a.s, on = gap > 8 && gap < 20 && Math.abs(a.d - b.d) < 1.6 && !a.done, was = a.draft > .5;
  a.draft = clamp(a.draft + (on ? 2 : -1.5) * dt, 0, 1); return !was && a.draft > .5;
}
export const SPURT = 100;   // 先頭が残り100mになったら、2そうともラストスパート
export function stepRace(R, u, dt, { autoMe = false } = {}) {
  R.time += dt;
  const { me, cpu, course } = R, out = [];
  if (drafting(me, cpu, dt)) out.push({ t: 'draft', who: 0 }); drafting(cpu, me, dt);
  if (!me.spurt && course.dist - Math.max(me.s, cpu.s) < SPURT) { me.spurt = cpu.spurt = true; out.push({ t: 'spurt' }); }
  const a = stepBoat(me, me.done || autoMe ? steerTo(me, me.done ? 3 * Math.sign(me.d || 1) : 0, course) : u, dt, course, { rowing: !me.done });
  if (!cpu.done) { const th = rivalThink(R.rival, cpu, me.s - cpu.s, dt); if (th) out.push({ t: 'rival', ok: th.ok, who: 1 }); }
  const b = stepBoat(cpu, cpu.done ? steerTo(cpu, 3 * Math.sign(cpu.d || 1), course) : rivalSteer(R.rival, cpu, me, course), dt, course, { rowing: !cpu.done });
  a.forEach(e => out.push({ ...e, who: 0 })); b.forEach(e => out.push({ ...e, who: 1 }));
  // ギア・首・炎。ライオンも同じ決まり。ねらいをつけてから吹く（初級では吹かない）
  if (!cpu.done) rivalDrive(R, dt, out);
  stepFire(R, me, cpu, 0, dt, out); stepFire(R, cpu, me, 1, dt, out);
  if (bump(me, cpu, dt)) out.push({ t: 'bump' });
  // ゴールの時刻は、1コマの途中で線をこえた分まで計算する（同じコマで着いても順位が決まる）
  const cross = x => R.time - Math.min(dt, (x.s - course.dist) / Math.max(1, x.v));
  if (me.done && !R.tMe) R.tMe = cross(me);
  if (cpu.done && !R.tCpu) R.tCpu = cross(cpu);
  if (!R.first && (R.tMe || R.tCpu)) R.first = R.tMe && (!R.tCpu || R.tMe <= R.tCpu) ? 'me' : 'cpu';
  return out;
}
export const remain = (R, b) => Math.max(0, R.course.dist - b.s);

/* ── 傾き・舵の計算（js/karuta-dragonboat-input.js が使う） ── */
// スマホの向き（deviceorientation の beta・gamma と画面の向き angle）から、画面の右がどれだけ下がっているか（度）。
// 重力の向きから求めるので、立てて持っても寝かせて持っても同じように使える
export function rollOf(beta, gamma, angle = 0) {
  const r = Math.PI / 180, b = beta * r, g = gamma * r, a = angle * r;
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b);   // 「上」の向きを、端末の x・y で見たもの
  return Math.asin(clamp(-(ux * Math.cos(a) - uy * Math.sin(a)), -1, 1)) / r;
}
export const SENS = { low: 32, mid: 24, high: 17 };   // 舵がいっぱいになる角度
// 角度 → 舵（−1〜1）。3度までは動かさない（遊び）。小さな傾きはおだやかに、大きな傾きでしっかり曲がる
export function tiltToSteer(deg, full = SENS.mid, dead = 3) {
  const a = Math.abs(deg); if (a <= dead) return 0;
  return Math.sign(deg) * Math.min(1, (a - dead) / (full - dead)) ** 1.35;
}
