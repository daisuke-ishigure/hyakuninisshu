/* 百人一首 シープ・シェパード（sheep-shepherd.html）：羊の群れと牧羊犬の動きの計算だけのファイル。画面（three.js）は使わない。
   座標：x が右、z が手前（画面の下）。ゴールは奥（-z）。長さの単位はだいたい1メートル。向き h は「前が +z」のときの y 回転（前 = (sin h, cos h)）。

   羊（W.rest が false のとき）：犬が近づくと、反対の方向へ逃げる（近いほど速い）。となりの羊と向きをそろえ、かたまり、ぶつからないように離れ、先頭の羊についていく。
       犬が近づきすぎる・いきおいよくつっこむと、おどろいて（panic）ばらばらに走る。犬が離れるか、ふせると落ち着き、草を食べはじめる。
   犬：指示（左へ回る・右へ回る・進む・落ち着かせる）か、指した場所で動く。羊の群れをつっきらず、外側を回りこむ。柵は飛びこえる。
   作戦を選んで進めるゲームなので、sheep-shepherd.js は W.rest = true にして使う：羊と犬は待っていて、大技（startSpecial）のときだけ動く。犬は群れの先頭に立って導き、追い立てない（lead(W) で、はじめから先頭に置く）。
   W.rest が false のときは、指示（step の「指示」）で犬をいつでも動かせる（はじめの試作の動き。いまの画面では使っていない）。
   makeWorld(stage) → 世界、step(世界, 指示, 秒) → 1コマ進める。できごとは W.events に入る（画面・音が読んで空にする）。 */
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const hyp = Math.hypot, ease = (dt, tau) => 1 - Math.exp(-dt / tau), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
export function rng(seed) { let s = seed >>> 0; return () => { s = s + 0x6d2b79f5 >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ── 動きの調整 ── */
export const TUNE = {
  zone: 6.6,        // 犬がこれより近いと、羊が動きはじめる
  near: 1.9,        // これより近いと、おどろく
  walk: 1.15, trot: 2.15, run: 3.3, flee: 4.8,   // 羊の速さ
  dog: 7.2, creep: 2.6,                        // 犬の速さ（ふだん・しのび足）
};

/* ── ステージ ──
   fences … 柵（折れ線）、banks … 小川の岸（羊は入れない。犬は水しぶきをあげて渡る）、rocks … 岩・木（[x, z, 半径, 種類]）
   path … スタートからゴールまでの道すじ（羊飼いが歩く道・案内・自動テストに使う）、pen … ゴールの囲い（門は手前の辺のまん中）
   turns … ★の目安の「作戦の回数」 */
const pen = (x, z, w = 9, d = 8, gate = 4.2) => ({ x, z, w, d, gate });   // x,z は門のまん中。奥（-z）へ d だけ広がる
const penLines = p => { const a = p.x - p.w / 2, b = p.x + p.w / 2, g = p.gate / 2, e = p.z - p.d; return [[[p.x - g, p.z], [a, p.z], [a, e], [b, e], [b, p.z], [p.x + g, p.z]]]; };
export const STAGES = [
  {
    id: 1, sheep: 5, start: [0, 0], dog: [0, 8], turns: 5, bounds: [-22, 22, -62, 18], pen: pen(0, -46),
    fences: [[[-2.1, -46], [-5, -42], [-6, -32], [-8.5, -24], [-9, -14], [-11, -6], [-11, 8], [-6, 13], [6, 13], [11, 8], [11, -6], [7, -14], [6, -24], [7, -32], [5, -42], [2.1, -46]]],
    path: [[0, 9], [0, 0], [-1, -14], [-1.2, -24], [.4, -33], [0, -42], [0, -52]], rocks: [], banks: [],
  },
  {
    id: 2, sheep: 8, start: [0, 0], dog: [0, 9.5], turns: 6, bounds: [-40, 38, -72, 20], pen: pen(17, -56),
    // 分かれ道：左は池のある行き止まり、右がゴール
    fences: [
      [[14.9, -56], [11.5, -52], [10, -44], [5.5, -36], [0, -30.5], [-5.5, -36], [-10, -43], [-14, -52], [-22, -55], [-30, -51], [-32, -43], [-28, -36], [-20, -33], [-13, -26], [-7, -18], [-9, -9], [-13, -3], [-13, 8], [-7, 14], [7, 14], [13, 8], [13, -3], [9, -9], [7, -18], [13, -26], [19, -35], [21.5, -44], [22, -51], [19.1, -56]]],
    path: [[0, 9], [0, 0], [0, -12], [1.5, -21], [8, -30], [14, -39], [16.4, -48], [17, -53], [17, -62]], rocks: [[-22, -45, 4, 'pond']], banks: [], sign: [0, -27.6],
  },
  {
    id: 3, sheep: 12, start: [-6, 0], dog: [-6, 10.5], turns: 6, bounds: [-34, 36, -78, 22], pen: pen(8, -62, 11, 9, 4.8),
    // 小川：橋をわたる
    fences: [[[5.6, -62], [-2, -58], [-15, -54], [-19, -44], [-17, -36], [-18, -28], [-20, -12], [-18, 6], [-12, 15], [2, 15], [14, 9], [19, -4], [21, -16], [20, -28], [21, -38], [22, -48], [18, -58], [10.4, -62]],
      [[3.2, -25.5], [3.2, -31.7]], [[8.8, -25.5], [8.8, -31.7]]],
    banks: [[[-19.4, -25.6], [-12, -24.6], [-4, -26], [3.2, -25.6]], [[-18, -30.6], [-12, -30], [-4, -31.4], [3.2, -31.6]], [[8.8, -25.6], [14, -26.6], [20.2, -25.6]], [[8.8, -31.6], [14, -32], [20.4, -31]]],
    brook: { x0: -19, x1: 20.5, z: [-28.1, 2.75] }, bridge: { x: 6, z: -28.6, w: 5.6, d: 8 },
    path: [[-6, 10], [-6, 0], [-2, -11], [5, -19], [6, -25], [6, -33], [5, -42], [7, -52], [8, -58], [8, -68]],
    rocks: [[-8, -13, 1.3, 'rock'], [11, -10, 1.5, 'tree'], [-7, -42, 1.5, 'tree'], [14, -44, 1.3, 'rock']],
  },
];

/* ── 世界を作る ── */
const segs = lines => lines.flatMap(l => l.slice(1).map((b, i) => { const a = l[i], dx = b[0] - a[0], dz = b[1] - a[1]; return { ax: a[0], az: a[1], dx, dz, l2: dx * dx + dz * dz || 1e-9 }; }));
export function makeWorld(stage, seed = 1) {
  const R = rng(seed * 7919 + stage.id), p = stage.pen, walls = segs([...stage.fences, ...penLines(p)]), banks = segs(stage.banks);
  const W = {
    stage, R, t: 0, events: [], walls, banks, sheepWalls: [...walls, ...banks], door: segs([[[p.x - p.gate / 2, p.z], [p.x + p.gate / 2, p.z]]])[0], rocks: stage.rocks,
    sheep: [], leader: null, leadT: 0, C: { x: stage.start[0], z: stage.start[1], r: 2, hx: 0, hz: -1, v: 0 }, scares: 0, scareAt: -9, strays: 0, home: 0, done: false, pressure: 0, sp: null, trust: 0, clones: [], rest: false, loose: false, wolf: null, wolfSeen: false, wolfAt: 1, turn: 0, miss: 0,
    dog: { x: stage.dog[0], z: stage.dog[1], h: Math.PI, v: 0, vx: 0, vz: 0, crouch: 0, lie: 0, jump: 0, jt: 0, mode: 'none', side: 0, look: 0, wet: 0, phase: 0, turn: 0, close: 9, air: 0, flip: 0, howl: 0 },
    man: { s: 0, x: stage.dog[0] + 2.7, z: stage.dog[1] - .4, h: Math.PI, v: 0, phase: 0 },
  };
  for (let i = 0; i < stage.sheep; i++) {   // ひまわりの種の並びに、少しばらつきを足して置く
    const a = i * 2.39996, r = 1.15 * Math.sqrt(i + .3);
    W.sheep.push({ i, x: stage.start[0] + Math.cos(a) * r + (R() - .5) * .3, z: stage.start[1] + Math.sin(a) * r + (R() - .5) * .3, h: R() * TAU, v: 0, w: 0, fear: 0, panic: 0, cool: 0, nerve: .88 + R() * .24, size: .93 + R() * .16, act: 'graze', actT: 1 + R() * 5, goal: 0, calm: 0, phase: R(), hop: 0, home: false, stray: 0, lost: false, lookX: 0, spot: null, vx: 0, vz: 0 });
  }
  if (stage.id > 1 && R() < .4) W.wolfAt = 2; measure(W, 0); return W;
}

/* 群れのまん中と広がり。はぐれた羊に引っぱられないよう、離れた羊ほど軽く数える */
function measure(W, dt) {
  const L = W.sheep.filter(s => !s.home), C = W.C; if (!L.length) { C.n = 0; return; }
  let x = C.x, z = C.z;
  for (let k = 0; k < 3; k++) { let sx = 0, sz = 0, sw = 0; for (const s of L) { const d2 = (s.x - x) ** 2 + (s.z - z) ** 2, w = 1 / (1 + d2 / 22); sx += s.x * w; sz += s.z * w; sw += w; } x = sx / sw; z = sz / sw; }
  const k = dt ? ease(dt, .18) : 1; C.x += (x - C.x) * k; C.z += (z - C.z) * k; C.n = L.length;
  const ds = L.map(s => hyp(s.x - C.x, s.z - C.z)).sort((a, b) => a - b), r = Math.min(ds[Math.floor((ds.length - 1) * .85)], 1.6 + 1.05 * Math.sqrt(L.length)); C.r += (Math.max(.6, r) - C.r) * (dt ? ease(dt, .4) : 1);
  let vx = 0, vz = 0; L.forEach(s => { vx += s.vx; vz += s.vz; }); vx /= L.length; vz /= L.length; C.v = hyp(vx, vz);
  if (C.v > .25) { const q = ease(dt, .5); C.hx += (vx / C.v - C.hx) * q; C.hz += (vz / C.v - C.hz) * q; const m = hyp(C.hx, C.hz) || 1; C.hx /= m; C.hz /= m; }
  // 先頭の羊：進む向きにいちばん前の羊。少し前に出たくらいでは替わらない
  let best = null, bv = -1e9; for (const s of L) { if (s.lost) continue; const q = (s.x - C.x) * C.hx + (s.z - C.z) * C.hz + (s === W.leader ? .9 : 0); if (q > bv) { bv = q; best = s; } } W.leader = best;
}
const near = (s, x, z) => { const u = clamp(((x - s.ax) * s.dx + (z - s.az) * s.dz) / s.l2, 0, 1), px = s.ax + s.dx * u, pz = s.az + s.dz * u; return [px, pz, hyp(x - px, z - pz)]; };

/* 羊が仲間のところへ行く向き：川のむこうなら、まず橋のたもとへ、それから橋の上をまっすぐ */
function toward(W, s, x, z) {
  const b = W.stage.bridge; if (!b) return [x - s.x, z - s.z];
  const e = b.d / 2, zone = q => (q > b.z + e - 1 ? 1 : q < b.z - e + 1 ? -1 : 0), a = Math.abs(s.x - b.x) < b.w / 2 ? zone(s.z) : s.z > b.z ? 1 : -1, c = zone(z); if (a === c || a === 0) return a === 0 && c !== 0 ? [(b.x - s.x) * .6, z - s.z] : [x - s.x, z - s.z];
  return Math.abs(s.x - b.x) < b.w / 2 - .9 ? [(b.x - s.x) * .5, -a * 4] : [b.x - s.x, b.z + a * (e + .7) - s.z];
}

/* ── 羊 ── */
function stepSheep(W, dt) {
  const { sheep, dog, C, R, stage } = W, P = stage.pen, n = sheep.length; W.pressure = 0;
  const calmDog = dog.lie > .5, T = TUNE;
  for (const s of sheep) {
    if (s.home) { stepHome(W, s, dt); continue; }
    if (W.sp) { stepLed(W, s, dt); arrive(W, s); continue; }
    if (W.rest) { stepRest(W, s, dt); continue; }
    const dx = s.x - dog.x, dz = s.z - dog.z, d = hyp(dx, dz) || 1e-6, rush = Math.max(0, (dog.vx * dx + dog.vz * dz) / d);
    // 犬のこわさ：近いほど強い。いきおいよく向かってくると遠くからでもこわい。ふせている犬はこわくない
    const zone = (T.zone + .45 * Math.min(rush, 5) - (calmDog ? 3.4 : 0)) * s.nerve, press = W.trust > 0 ? 0 : clamp((zone - d) / (zone - T.near), 0, 1);
    // となりの羊：近い6匹まで
    const nb = []; let sx = 0, sz = 0;
    for (const o of sheep) { if (o === s || o.home) continue; const q = hyp(o.x - s.x, o.z - s.z) || 1e-6; if (q < 7) nb.push([q, o]); if (q < 1.65) { const k = (1.65 - q) / 1.65; sx += (s.x - o.x) / q * k; sz += (s.z - o.z) / q * k; } }
    nb.sort((a, b) => a[0] - b[0]); nb.length = Math.min(6, nb.length);
    let ax = 0, az = 0, cx = 0, cz = 0, mood = 0, cw = 0;
    for (const [q, o] of nb) { const w = 1 / (1 + q * .5); ax += o.vx * w; az += o.vz * w; cx += o.x; cz += o.z; mood += o.fear * w; cw += w; }
    if (nb.length) { ax /= cw; az /= cw; cx = cx / nb.length - s.x; cz = cz / nb.length - s.z; mood /= cw; }
    // こわさは仲間にもうつる（少し弱まって）。上がるのは早く、おさまるのはゆっくり
    const want = s.panic > 0 ? 1 : Math.max(press, mood * .72 - .05); s.fear += (want - s.fear) * ease(dt, want > s.fear ? .28 : calmDog ? .55 : 1.15);
    W.pressure = Math.max(W.pressure, press);
    // おどろく
    s.cool -= dt; if (s.panic > 0) s.panic -= dt;
    else if (s.cool <= 0 && W.trust <= 0 && (d < T.near * s.nerve || d < 3.1 && rush > 4.6)) startle(W, s, 1.3 + R() * .7);
    // ── 進みたい向き ──
    const fx = dx / d, fz = dz / d; let gx = C.x - dog.x, gz = C.z - dog.z; const gd = hyp(gx, gz) || 1; gx /= gd; gz /= gd;
    let Fx = 0, Fz = 0, speed = 0; const busy = s.fear > .1 || s.panic > 0;
    if (s.panic > 0) { Fx = fx * 1.2 + Math.cos(s.goal) * .9; Fz = fz * 1.2 + Math.sin(s.goal) * .9; speed = T.flee; }
    else if (busy) {
      s.calm = 0; const q = press * 1.5;                                     // 自分が逃げたい向きと、群れとして逃げる向きをまぜる
      Fx += (fx * .42 + gx * .58) * q; Fz += (fz * .42 + gz * .58) * q;
      const av = hyp(ax, az); if (av > .1) { const k = .85 * Math.min(1, av / 1.5); Fx += ax / av * k; Fz += az / av * k; }   // 向きをそろえる
      if (stage.bridge) [cx, cz] = toward(W, s, s.x + cx, s.z + cz); const cd = hyp(cx, cz); if (cd > .4) { const k = Math.min(1.1, (cd - .4) * .34); Fx += cx / cd * k; Fz += cz / cd * k; }     // かたまる
      const [Cx, Cz] = toward(W, s, C.x, C.z), Cd = hyp(Cx, Cz); if (Cd > C.r + .5) { const k = Math.min(1.1, (Cd - C.r) * .32); Fx += Cx / Cd * k; Fz += Cz / Cd * k; }
      const L = W.leader; if (L && L !== s && L.fear > .1) { const lx = L.x - C.hx - s.x, lz = L.z - C.hz - s.z, ld = hyp(lx, lz); if (ld > 1 && ld < 9) { Fx += lx / ld * .3; Fz += lz / ld * .3; } }   // 先頭についていく
      speed = s.fear < .55 ? lerp(T.walk * .7, T.trot, s.fear / .55) : lerp(T.trot, T.run, (s.fear - .55) / .45);
      if (Cd > C.r && (Cx * C.hx + Cz * C.hz) > 0) speed *= 1.14;                                                             // おくれた羊は小走り
      if (L === s) speed *= .93;
    } else idle(W, s, dt, cx, cz, nb.length);
    if (!busy) { Fx += s.ix || 0; Fz += s.iz || 0; speed = s.iv || 0; }
    if (busy || speed) { Fx += sx * 1.7 + Math.cos(s.i * 2.4 + W.t * (.5 + s.i % 3 * .13)) * .16; Fz += sz * 1.7 + Math.sin(s.i * 1.7 + W.t * .6) * .16; }   // 少しふらつく
    // 門・橋：近くまで来たら、通り口へ向かいたくなる
    const hint = (x, z, r, k) => { const hx = x - s.x, hz = z - s.z, hd = hyp(hx, hz); if (hd < r && hd > .2 && busy && s.panic <= 0) { Fx += hx / hd * k; Fz += hz / hd * k; } };
    if (s.z > P.z - .5) hint(P.x, P.z - 1.8, 8.5, .75);
    if (stage.bridge) { const b = stage.bridge, e = b.z + b.d / 2; if (s.z > e && s.z < e + 6 && C.hz < .2 && dog.z > s.z) hint(b.x, e - 1.5, 7.5, .7); }
    // 柵・岸・岩：近づいたら、ぶつかる向きの力を消して、沿って進む
    const avoid = (nx, nz, q, reach) => { const k = clamp((reach - q) / reach, 0, 1), into = Fx * nx + Fz * nz; if (into < 0) { const c = Math.min(1, k * 1.6); Fx -= nx * into * c; Fz -= nz * into * c; } const m = k * k * 1.3; if (busy || speed) { Fx += nx * m; Fz += nz * m; } };
    for (const w of W.sheepWalls) { const [px, pz, q] = near(w, s.x, s.z); if (q < 1.7 && q > 1e-4) avoid((s.x - px) / q, (s.z - pz) / q, q, 1.7); }
    for (const [ox, oz, r] of W.rocks) { const q = hyp(s.x - ox, s.z - oz); if (q < r + 1.7) avoid((s.x - ox) / q, (s.z - oz) / q, q - r, 1.7); }
    // ── 体を向けて歩く（横すべりしない） ──
    const Fm = hyp(Fx, Fz); let turnTo = s.h, go = 0;
    if (Fm > .05 && speed > 0) { turnTo = Math.atan2(Fx, Fz); go = speed * Math.min(1, .35 + Fm); }
    else if (s.act === 'look' && s.fear > .02) turnTo = Math.abs(wrap(Math.atan2(-dx, -dz) - s.h)) > 1.9 ? Math.atan2(-dx, -dz) : s.h;
    walkTo(s, turnTo, go, dt, s.panic > 0 ? 8.5 : 3.4 + 3 * s.fear, s.panic > 0 ? 14 : go > s.v ? 5 : 4);
    s.lookX = s.fear > .02 || press > 0 ? Math.atan2(-dx, -dz) : null;     // 顔を犬へ向けたい向き
    if (s.hop > 0) s.hop = Math.max(0, s.hop - dt * 2.4);
    // はぐれた羊
    const far = hyp(s.x - C.x, s.z - C.z); if (far > C.r + 5.5 && n > 1 && !W.home) s.stray += dt; else if (far < C.r + 3.4) { s.stray = 0; if (s.lost) { s.lost = false; W.events.push({ k: 'back', s }); } }
    if (s.stray > 2 && !s.lost) { s.lost = true; W.strays++; W.events.push({ k: 'stray', s }); }
    arrive(W, s);
  }
  // 重ならないように押しもどす（体は前後2つの丸で考える）
  for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = sheep[i], b = sheep[j]; if (Math.abs(a.x - b.x) > 1.6 || Math.abs(a.z - b.z) > 1.6) continue;
    const ax = Math.sin(a.h) * .24, az = Math.cos(a.h) * .24, bx = Math.sin(b.h) * .24, bz = Math.cos(b.h) * .24;
    for (const u of [-1, 1]) for (const w of [-1, 1]) { const ex = b.x + bx * w - a.x - ax * u, ez = b.z + bz * w - a.z - az * u, q = hyp(ex, ez) || 1e-6, o = .82 - q; if (o > 0) { const m = Math.min(o * .5, 3.2 * dt) / q; a.x -= ex * m; a.z -= ez * m; b.x += ex * m; b.z += ez * m; } }
  }
  for (const s of sheep) solid(W, s, .5, s.home);
}
// ゴール：門をくぐったら、囲いの中の羊になる
function arrive(W, s) { const P = W.stage.pen; if (s.z < P.z - 1 && Math.abs(s.x - P.x) < P.w / 2) { s.home = true; s.lost = false; s.panic = 0; s.hop = 1; W.home++; s.act = 'in'; s.actT = 0; W.events.push({ k: 'home', s }); } }
function walkTo(s, turnTo, go, dt, turnMax, acc) {
  const da = wrap(turnTo - s.h), want = clamp(da * 5, -turnMax, turnMax); s.w += (want - s.w) * ease(dt, .09); s.h = wrap(s.h + s.w * dt);
  const aim = go * Math.max(.18, Math.cos(clamp(da, -1.5, 1.5))); s.v += clamp(aim - s.v, -acc * dt, acc * dt); if (s.v < .02 && !go) s.v = 0;
  s.vx = Math.sin(s.h) * s.v; s.vz = Math.cos(s.h) * s.v; s.x += s.vx * dt; s.z += s.vz * dt; s.phase = (s.phase + s.v * dt / lerp(.85, 1.9, clamp((s.v - 1) / 3.6, 0, 1))) % 1;
}
function solid(W, s, r, home) {
  for (const w of home ? [...W.walls, W.door] : W.sheepWalls) { const [px, pz, q] = near(w, s.x, s.z); if (q < r && q > 1e-6) { s.x += (s.x - px) / q * (r - q); s.z += (s.z - pz) / q * (r - q); } }
  for (const [ox, oz, rr] of W.rocks) { const q = hyp(s.x - ox, s.z - oz) || 1e-6; if (q < rr + r) { s.x = ox + (s.x - ox) / q * (rr + r); s.z = oz + (s.z - oz) / q * (rr + r); } }
}
function startle(W, s, sec, spread = true) {
  s.panic = sec; s.cool = sec + 1.8; s.fear = 1; s.hop = 1; s.goal = W.R() * TAU; W.events.push({ k: 'startle', s });
  if (W.t - W.scareAt > 2.6) { W.scares++; W.events.push({ k: 'scare', s }); } W.scareAt = W.t;
  if (spread) for (const o of W.sheep) if (o !== s && !o.home && o.panic <= 0 && o.cool <= 0 && hyp(o.x - s.x, o.z - s.z) < 1.9 && W.R() < .4) startle(W, o, sec * .7, false);
}
// 落ち着いているとき：草を食べる・顔を上げる・少し歩く・休む。仲間から離れていたら、ゆっくりもどる
function idle(W, s, dt, cx, cz, nn) {
  s.calm += dt; s.actT -= dt; s.ix = s.iz = s.iv = 0; const R = W.R, cd = hyp(cx, cz);
  if (s.fear > .03 && s.act !== 'look') { s.act = 'look'; s.actT = .8 + R(); }
  if (s.actT <= 0) {
    const q = R(); if (s.act === 'rest' && q < .6) s.actT = 4 + R() * 6;
    else if (s.calm > 14 && q < .22) { s.act = 'rest'; s.actT = 7 + R() * 8; } else if (q < .55) { s.act = 'graze'; s.actT = 2.5 + R() * 4; } else if (q < .75) { s.act = 'look'; s.actT = 1 + R() * 2; } else { s.act = 'stroll'; s.actT = 1 + R() * 1.6; s.goal = R() * TAU; }
  }
  const D = W.C, [ox, oz] = toward(W, s, D.x, D.z), od = hyp(ox, oz), away = hyp(D.x - s.x, D.z - s.z);
  if (away > D.r + 1.8 || nn === 0 && away > 3) { s.act = 'stroll'; s.actT = .5; s.ix = ox / od; s.iz = oz / od; s.iv = clamp(.5 + (away - D.r) * .3, .95, 2.4); }   // 遠いほど急いで仲間へもどる
  else if (s.act === 'stroll') { s.ix = Math.cos(s.goal) + cx * .3; s.iz = Math.sin(s.goal) + cz * .3; s.iv = .55; }
  else if (cd > 2.6) { s.ix = cx / cd; s.iz = cz / cd; s.iv = .5; }
}
// 作戦を選んでいるあいだ・歌に答えているあいだ：その場で草を食べたり、まわりを見たりして待つ
// 犬と重ならないように、羊が少しよける
function apart(W, s, dt) { const D = W.dog, e = hyp(s.x - D.x, s.z - D.z) || 1e-6; if (e < 1.15 && D.air < .4) { const k = Math.min(1.15 - e, 2.2 * dt); s.x += (s.x - D.x) / e * k; s.z += (s.z - D.z) / e * k; } }
function stepRest(W, s, dt) {
  apart(W, s, dt);
  s.fear += (0 - s.fear) * ease(dt, .6); s.panic = 0; if (threat(W)) { s.act = 'look'; s.actT = 1; s.lookX = Math.atan2(W.wolf.x - s.x, W.wolf.z - s.z); walkTo(s, s.h, 0, dt, 2, 7); solid(W, s, .45); return; }   // オオカミのほうを見ている s.actT -= dt; s.lookX = null; if (s.hop > 0) s.hop = Math.max(0, s.hop - dt * 2.4);
  if (s.actT <= 0 || s.act === 'stroll' || s.act === 'in') { const q = W.R(); s.act = q < .62 ? 'graze' : 'look'; s.actT = 1.5 + W.R() * 4; } let ax = 0, az = 0; for (const o of W.sheep) if (o !== s && !o.home) { const e = hyp(o.x - s.x, o.z - s.z) || 1e-6; if (e < 1) { ax += (s.x - o.x) / e * (1 - e); az += (s.z - o.z) / e * (1 - e); } } s.x += ax * dt * 2; s.z += az * dt * 2; walkTo(s, s.h, 0, dt, 2, 7); solid(W, s, .45);
}
// 囲いの中：空いている場所まで歩いて、草を食べる
function stepHome(W, s, dt) {
  const P = W.stage.pen; if (!s.spot) { const k = W.home - 1, col = Math.max(3, Math.ceil(Math.sqrt(W.stage.sheep * P.w / P.d))), rows = Math.ceil(W.stage.sheep / col), c = k % col, r = Math.floor(k / col); s.spot = [P.x + ((c + .5) / col - .5) * (P.w - 1.6) + (W.R() - .5) * .4, P.z - P.d + 1.2 + (r + .5) / rows * (P.d - 3.4)]; }
  const dx = s.spot[0] - s.x, dz = s.spot[1] - s.z, d = hyp(dx, dz); s.fear += (0 - s.fear) * ease(dt, .8); s.actT -= dt; s.lookX = null; if (s.hop > 0) s.hop = Math.max(0, s.hop - dt * 2.4);
  if (s.act === 'in' && d > .7 && s.actT > -9) { let hx = dx / d, hz = dz / d; for (const o of W.sheep) if (o !== s && o.home) { const q = hyp(o.x - s.x, o.z - s.z) || 1e-6; if (q < 1.3) { hx += (s.x - o.x) / q * (1.3 - q); hz += (s.z - o.z) / q * (1.3 - q); } } walkTo(s, Math.atan2(hx, hz), Math.min(2.4, .7 + d * .6), dt, 5, 5); }
  else { if (s.act === 'in' || s.actT <= 0 && s.act !== 'rest') { const q = W.R(); s.act = q < .6 ? 'graze' : q < .85 ? 'look' : 'rest'; s.actT = 2 + W.R() * 5; } walkTo(s, s.h, 0, dt, 2, 4); }
}

/* ── 牧羊犬 ──
   go（指示）：{ mode: 'none' | 'left' | 'right' | 'push' | 'calm' | 'point', x, z }
   left は上から見て時計回り（手前にいる犬が、画面の左へ回る）、right はその反対 */
function stepDog(W, go, dt) {
  const D = W.dog, C = W.C, T = TUNE, free = W.sheep.filter(s => !s.home); let mode = free.length ? go.mode : 'none', ux = 0, uz = 0, sp = 0, face = null, lie = 0, crouch = 0;
  const cx = D.x - C.x, cz = D.z - C.z, cd = hyp(cx, cz) || 1e-6, nx = cx / cd, nz = cz / cd;
  let close = 99, cs = null; for (const s of free) { const q = hyp(s.x - D.x, s.z - D.z); if (q < close) { close = q; cs = s; } } D.close = close;
  const orbit = (side, R) => {   // 群れの外側を回る。side = 1 で時計回り（画面の左へ）。半径がずれていたら直しながら進む
    const e = clamp((cd - R) / 2.2, -1, 1), tx = -nz * side, tz = nx * side; ux = tx * (1 - Math.abs(e) * .55) - nx * e; uz = tz * (1 - Math.abs(e) * .55) - nz * e; sp = T.dog;
  };
  // 「進め」を長く続けるほど、犬は強気になって速くなる（押しすぎると羊がおどろく。いったん離すと、また静かになる）
  D.hold = mode === 'push' || mode === 'point' && close < 5 ? (D.hold || 0) + dt : Math.max(0, (D.hold || 0) - dt * 4); const bold = smooth(3.4, 6.4, D.hold), creep = lerp(T.creep, 4.7, bold);
  const ring = C.r + 4.4;
  if (mode === 'left' || mode === 'right') orbit(mode === 'left' ? 1 : -1, ring);
  else if (mode === 'push') { ux = -nx; uz = -nz; sp = close > 6.5 ? T.dog * .8 : lerp(creep, T.dog * .8, smooth(4.4, 6.5, close)); crouch = smooth(7, 4.5, close); if (close < 1.35) sp = 0; }
  else if (mode === 'calm') { if (close < 5.2) { ux = nx; uz = nz; sp = 3.4; crouch = .5; if (cs && close < 3) { ux = (D.x - cs.x) / close; uz = (D.z - cs.z) / close; } } else lie = 1; face = Math.atan2(-nx, -nz); }
  else if (mode === 'point') {
    const tx = go.x - D.x, tz = go.z - D.z, td = hyp(tx, tz), off = hyp(go.x - C.x, go.z - C.z);
    // 行き先までの直線が群れを横切るなら、近いほうの外側から回りこむ
    const u = clamp(-(cx * tx + cz * tz) / (td * td || 1), 0, 1), miss = hyp(cx + tx * u, cz + tz * u), into = off < C.r + 1.4;
    if (td < .45) { D.side = 0; sp = 0; }
    else if (!into && miss < C.r + 2.9 && u > .02 && u < .98) { const a = wrap(Math.atan2(go.z - C.z, go.x - C.x) - Math.atan2(cz, cx)); if (!D.side || Math.abs(a) < 2.4) D.side = a > 0 ? 1 : -1; orbit(D.side, Math.max(ring, Math.min(off, ring + 2))); }
    else { D.side = 0; ux = tx / td; uz = tz / td; sp = Math.min(T.dog, 1.2 + td * 2.6); const ahead = cs ? (ux * (cs.x - D.x) + uz * (cs.z - D.z)) / close : -1; if (ahead > .2 && close < 5.4) { sp = Math.min(sp, lerp(into ? Math.max(creep, 4) : creep, T.dog, smooth(3.8, 5.4, close))); crouch = smooth(6.2, 4.2, close); } if (into && close < 1.35) sp = 0; }
  }
  if (mode !== 'point') D.side = 0;
  // 回りこむときは、1匹ずつの羊にも近づきすぎない
  if (mode === 'left' || mode === 'right' || D.side) for (const s of free) { const ex = D.x - s.x, ez = D.z - s.z, q = hyp(ex, ez) || 1e-6; if (q < 4.2) { const k = (4.2 - q) / 4.2 * 1.5; ux += ex / q * k; uz += ez / q * k; } }
  for (const [ox, oz, r, kind] of W.rocks) { if (kind === 'pond') continue; const ex = D.x - ox, ez = D.z - oz, q = hyp(ex, ez) || 1e-6; if (q < r + 1.6 && ux * ex + uz * ez < 0) { const s = ux * -ez + uz * ex > 0 ? 1 : -1, k = (r + 1.6 - q) / 1.6 * 2; ux += (-ez * s / q + ex / q * .5) * k; uz += (ex * s / q + ez / q * .5) * k; } }
  // 小川の中では、水しぶきをあげてゆっくり
  const b = W.stage.brook, B = W.stage.bridge, wet = !!b && Math.abs(D.z - b.z[0]) < b.z[1] - .2 && !(B && Math.abs(D.x - B.x) < B.w / 2) && !D.jump; if (wet && !D.wet) W.events.push({ k: 'splash' }); D.wet = wet ? 1 : 0; if (wet) sp *= .62;
  const um = hyp(ux, uz); let want = D.h;
  if (sp > .05 && um > .01) want = Math.atan2(ux, uz); else if (free.length) want = face ?? Math.atan2(-cx, -cz);
  const back = mode === 'calm' && sp > .05, da = wrap(want - D.h);
  if (back && Math.abs(da) > 1.7) {   // 羊を見たまま、後ろへ下がる
    const f = Math.atan2(-ux, -uz), q = wrap(f - D.h); D.turn += (clamp(q * 5, -5, 5) - D.turn) * ease(dt, .08); D.v += clamp(-2.6 - D.v, -14 * dt, 14 * dt);
  } else {
    const aim = sp * Math.max(.12, Math.cos(clamp(da, -1.5, 1.5))); D.turn += (clamp(da * 7, -8, 8) - D.turn) * ease(dt, .06); if (sp <= .05 && Math.abs(da) < .1) D.turn *= Math.exp(-dt * 14); D.v += clamp(aim - D.v, -17 * dt, 12 * dt);
  }
  if (D.jump) D.turn *= .9;
  D.h = wrap(D.h + D.turn * dt); D.vx = Math.sin(D.h) * D.v; D.vz = Math.cos(D.h) * D.v;
  // 柵：前にあったら飛びこえる
  const sg = Math.sign(D.v) || 1, hx = Math.sin(D.h) * sg, hz = Math.cos(D.h) * sg;
  if (D.jump) { D.jt += dt / .5; if (D.jt >= 1) { D.jump = 0; D.jt = 0; } }
  else if (Math.abs(D.v) > .4) for (const w of W.walls) { const [px, pz, q] = near(w, D.x + hx * .75, D.z + hz * .75); const side = (x, z) => (x - w.ax) * w.dz - (z - w.az) * w.dx; if (q < .5 || side(D.x, D.z) * side(D.x + hx * 1.1, D.z + hz * 1.1) < 0 && near(w, D.x, D.z)[2] < 1.1) { if ((px - D.x) * hx + (pz - D.z) * hz > 0) { D.jump = 1; D.jt = 0; W.events.push({ k: 'jump' }); break; } } }
  const jv = D.jump ? Math.max(0, 5.2 - Math.abs(D.v)) * sg : 0;   // ゆっくりのときも、柵の上で止まらない
  D.x += (D.vx + Math.sin(D.h) * jv) * dt; D.z += (D.vz + Math.cos(D.h) * jv) * dt;
  const q = W.stage.bounds; D.x = clamp(D.x, q[0], q[1]); D.z = clamp(D.z, q[2], q[3]);
  for (const [ox, oz, r, kind] of W.rocks) { const m = hyp(D.x - ox, D.z - oz) || 1e-6; if (kind !== 'pond' && m < r + .45) { D.x = ox + (D.x - ox) / m * (r + .45); D.z = oz + (D.z - oz) / m * (r + .45); } }
  const still = Math.abs(D.v) < .3; D.rest = still ? (D.rest || 0) + dt : 0; if (mode === 'none' && still && close < 9 && D.rest > .35) crouch = .75;
  D.crouch += (crouch - D.crouch) * ease(dt, .16); D.lie += ((lie && still ? 1 : 0) - D.lie) * ease(dt, .16); D.mode = mode;
  D.phase = (D.phase + D.v * dt / lerp(.75, 2.3, clamp((Math.abs(D.v) - 1.5) / 4.5, 0, 1)) + 1) % 1;
  D.look = wrap(Math.atan2(C.x - D.x, C.z - D.z) - D.h);
}

/* ── 作戦と大技 ──
   作戦（plansOf）を1つ選び、歌の問題に全部正解すると、犬が大技を出す。問題が多い作戦ほど遠くまで進む。
   大事な決まり：羊を追い立てない・驚かせない。羊を導くとき、犬はいつも群れの先頭にいて、羊は自分から歩いてついていく。
   すばやい技（gale・bolt・clone）は、オオカミから羊を守るときだけ。オオカミにもぶつからず、追い払うだけ。
   羊を導く：walk … そよ風さんぽ：先頭をゆっくり歩く
             flower … 花の道：犬の通ったあとに花が咲き、羊がついていく
             parade … 虹のパレード：道に虹の門がかかり、羊がうれしそうにはねながらくぐっていく
             call … 集まれコール：道草をしている羊を、やさしくほえて呼び集める（W.loose のとき、導く技の前に入る）
   羊を守る：gale … 疾風ガード、bolt … 稲妻ガード、clone … 分身ガード
   まちがえたとき：stray … 羊が道草を始めて、ゆっくり散らばる。bell … オオカミは、羊飼いが鈴を鳴らして追い払う（羊は無事。気をとられて道草を始める）
   dist … 進む長さ（m）、v … 速さ（羊の早歩きくらい）。速く正解すると boost で長くなる */
export const MOVES = { call: { sec: 3.4 }, walk: { dist: 7, v: 2.5, lead: 2.6 }, flower: { dist: 14.5, v: 3, lead: 3 }, parade: { dist: 23, v: 3.500, lead: 3.4 }, gale: { sec: 2.8 }, bolt: { sec: 3 }, clone: { sec: 3.2 }, stray: { sec: 3.4 }, bell: { sec: 3.6 } }, INTRO = 1.15;
const LEADS = ['walk', 'flower', 'parade'], GUARDS = ['gale', 'bolt', 'clone'], FLEE = { gale: 1.5, bolt: 1.8, clone: 1.5, bell: 1.9 };
const spots = W => { const p = W.stage.path; return [p, project(p, W.C.x, W.C.z), project(p, W.stage.pen.x, W.stage.pen.z)]; };
/* 選べる作戦3つ。オオカミがいるときは守る作戦：1問 追い払うだけ、2問・3問は追い払ってから、そのまま進む */
export const threat = W => !!W.wolf && W.wolf.mode !== 'flee';   // 逃げていくオオカミは数えない
export const plansOf = W => [0, 1, 2].map(i => {
  const w = threat(W), k = w ? [null, 'walk', 'flower'][i] : LEADS[i], kinds = [...(w ? [GUARDS[i]] : W.loose ? ['call'] : []), ...(k ? [k] : [])], d = k ? MOVES[k].dist : 0, [p, s0, g] = spots(W), goal = d > 0 && s0 + d > g - 4, [x, z] = along(p, goal ? g + 1.5 : s0 + d);
  return { q: i + 1, kinds, main: w ? GUARDS[i] : k, dist: Math.round(Math.min(d, g - s0)), goal, x, z };
});
export function lead(W) { const [p, s0] = spots(W), [x, z] = along(p, s0 + W.C.r + 3); W.dog.x = x; W.dog.z = z; W.dog.h = 0; }
export const toGate = W => { const [, s, g] = spots(W); return Math.max(0, Math.round(g - s)); };
export function startSpecial(W, moves, boost = 1) { if (W.sp || W.done || !W.C.n) return false; const D = W.dog; W.sp = { q: [...moves], boost, t: moves[0] === 'stray' || moves[0] === 'bell' ? -.25 : -INTRO }; D.jump = 0; D.jt = 0; begin(W); return true; }
function begin(W) {
  const sp = W.sp, C = W.C, D = W.dog, L = W.sheep.filter(s => !s.home), k = sp.kind = sp.q.shift(), M = MOVES[k], [path, s0, gate] = spots(W); sp.path = path; sp.gate = gate; sp.len = path.reduce((a, q, i) => (i ? a + hyp(q[0] - path[i - 1][0], q[1] - path[i - 1][1]) : 0), 0); sp.x0 = D.x; sp.z0 = D.z; sp.out = 0; sp.cx = C.x; sp.cz = C.z;
  if (GUARDS.includes(k)) { const w = W.wolf || { x: C.x, z: C.z - 8 }; sp.hx = w.x - C.x; sp.hz = w.z - C.z; const m = hyp(sp.hx, sp.hz) || 1; sp.hx /= m; sp.hz /= m; sp.wx = w.x; sp.wz = w.z; sp.room = w.room || 2.9; }
  const cols = k === 'parade' ? 2 : L.length > 5 ? 3 : 2, lineup = LEADS.includes(k), away = k === 'stray' || k === 'bell'; sp.rows = Math.ceil(L.length / cols) * 1.4; if (!lineup && !away && k !== 'call') { sp.sec = M.sec; return; }
  L.map(s => [project(path, s.x, s.z), s]).sort((a, b) => b[0] - a[0]).forEach(([, s], i) => { s.slot = { back: Math.floor(i / cols) * 1.4 + (i % cols % 2) * .5, lat: (i % cols - (cols - 1) / 2) * 1.25, a: i * 2.39996 + W.turn, r: away ? 3 + W.R() * 2.4 : 1.02 * Math.sqrt(i + .3) }; });
  sp.s = Math.min(s0 + C.r * .8, sp.len); if (lineup) { sp.fin = s0 + M.dist * sp.boost > gate - 4; sp.goal = sp.fin ? sp.len : Math.min(sp.len, sp.s + M.dist * sp.boost); }
  sp.sec = lineup ? (sp.goal - sp.s) / M.v + 1.4 + (sp.fin ? 1.2 : 0) : M.sec;
}
// 待っているあいだの犬：群れのほうを向いて、合図を待つ。オオカミがいれば、そちらをにらむ
function stepWait(W, dt) { const D = W.dog, o = threat(W) ? W.wolf : W.C; D.vx = D.vz = 0; D.v *= Math.exp(-dt * 8); if (D.v < .05) D.v = 0; D.wet = D.jump = 0; D.crouch += ((threat(W) ? .45 : 0) - D.crouch) * ease(dt, .3); D.lie *= Math.exp(-dt * 5); W.pressure = 0; const w = clamp(wrap((W.done ? 0 : Math.atan2(o.x - D.x, o.z - D.z)) - D.h) * 4, -4, 4); D.turn = 0; D.h = wrap(D.h + w * dt); D.look = threat(W) ? 0 : Math.sin(W.t * .9) * .3; }
const at = (path, s, lat) => { const [x, z, h] = along(path, Math.max(0, s)); return [x + Math.cos(h) * lat, z - Math.sin(h) * lat, h]; };
/* 群れをつっきらない：犬の置き場所が群れの中に入るときは、外へよける */
const around = (W, x, z, r) => { const C = W.C, dx = x - C.x, dz = z - C.z, d = hyp(dx, dz) || 1e-6; return d < r ? [C.x + dx / d * r, C.z + dz / d * r] : [x, z]; };
const extra = (D, i) => ({ x: D.x, z: D.z, h: D.h, v: 0, phase: i * .23, turn: 0, look: 0, crouch: 0, lie: 0, jump: 0, jt: 0, wet: 0, air: 0, flip: 0, howl: 0 });
function stepSpecial(W, dt) {
  const sp = W.sp, D = W.dog, t0 = sp.t, k = sp.kind, M = MOVES[k], guard = GUARDS.includes(k); sp.t += dt; if (t0 < 0 && sp.t >= 0) W.events.push({ k: 'move', kind: k }); const t = sp.t; D.crouch = D.lie = 0; D.wet = 0; W.pressure = 0;
  if (t < 0) { const o = guard && W.wolf || W.C; D.howl = guard ? 0 : smooth(-INTRO, -INTRO + .35, t) * (1 - smooth(-.2, 0, t)); D.crouch = guard ? .6 : 0; D.v *= Math.exp(-dt * 8); D.h = wrap(D.h + clamp(wrap(Math.atan2(o.x - D.x, o.z - D.z) - D.h), -6 * dt, 6 * dt)); return; }
  D.howl = 0; const px = D.x, pz = D.z; let x = px, z = pz, y = 0, tau = .1, face = null; const turnTo = (o, r = 5) => { face = Math.atan2(o.x - D.x, o.z - D.z); D.h = wrap(D.h + clamp(wrap(face - D.h), -r * dt, r * dt)); };
  if (k === 'stray' || k === 'bell') { turnTo(k === 'bell' && W.wolf || W.C, 3); D.look = Math.sin(t * 2) * .5; }
  else if (k === 'call') { D.howl = Math.max(0, Math.sin(t * 4.2)) * (1 - smooth(2.6, 3, t)); turnTo(W.C, 3); }
  else if (guard) {   // オオカミと群れのあいだに飛びこんで、守る
    const a = Math.atan2(sp.hx, sp.hz), step = smooth(.4, 2, t) * Math.min(1.4, sp.room * .5), side = [Math.cos(a), -Math.sin(a)], G = (f, l) => [sp.wx - sp.hx * (2.7 - f) + side[0] * l, sp.wz - sp.hz * (2.7 - f) + side[1] * l], end = 1 - smooth(M.sec - .7, M.sec - .1, t); tau = .13;
    if (k === 'gale') [x, z] = G(step * .6, Math.sin(t * 8.5) * 2.6 * end); else if (k === 'bolt') { const q = smooth(.15, 1.9, t) * TAU * 2, r = Math.max(1.5, Math.min(2.7, sp.room - .3)); const c = q < TAU * 2 - .01; x = sp.wx - Math.sin(a + q) * r; z = sp.wz - Math.cos(a + q) * r; if (!c) [x, z] = G(0, 0); }
    else { [x, z] = G(step, 0); y = t < .55 ? Math.sin(t / .55 * Math.PI) * .9 : 0; [-2.6, -1.3, 1.3, 2.6].forEach((l, i) => { const c = W.clones[i] ??= extra(D, i); if (t0 < .05) Object.assign(c, { x: D.x, z: D.z, h: D.h }); const [cx, cz] = G(step - Math.abs(l) * .25, l), e = ease(dt, .13), ox = c.x, oz = c.z; c.x += (cx - c.x) * e; c.z += (cz - c.z) * e; c.air = y * .8; move(c, ox, oz, dt, t > .5); if (t > .5) c.h = wrap(c.h + clamp(wrap(a - c.h), -9 * dt, 9 * dt)); c.crouch = smooth(.5, .8, t) * .5; c.on = Math.min(smooth(0, .25, t), 1 - smooth(M.sec - .4, M.sec, t)); }); }
    [x, z] = around(W, x, z, W.C.r + 1.7); if (t > M.sec - .6 || k === 'clone' && t > .5) { turnTo({ x: D.x + sp.hx, z: D.z + sp.hz }, 9); D.crouch = .5; }
  } else {   // 先頭を歩く。群れの後ろや横にいるときは、離れて回りこんでから
    const go = smooth(.7, 1.6, t); sp.s = Math.min(sp.goal, sp.s + M.v * go * dt); const f = sp.s + M.lead * (sp.goal - sp.s < .01 && !sp.fin ? .9 : 1);
    if (sp.fin && f > sp.gate + 2.4) { sp.out += dt; if (!sp.ox) { sp.ox = D.x; sp.oz = D.z; } const P = W.stage.pen, q = smooth(0, 1, sp.out / 1.05); x = lerp(sp.ox, P.x + P.w / 2 + 1.7, q); z = lerp(sp.oz, P.z - 2.6, q); y = Math.sin(clamp(sp.out / 1.05, 0, 1) * Math.PI) * 1.9; tau = .02; if (sp.out > 1.1) turnTo({ x: P.x, z: P.z - 3 }); }   // 門の中へ先に入り、柵を飛びこえて羊に場所をゆずる
    else { const [ax, az] = at(sp.path, f, k === 'walk' ? 0 : Math.sin(t * 2.2) * .35), q = smooth(0, 1.3, t); x = lerp(sp.x0, ax, q); z = lerp(sp.z0, az, q); if (q < 1) [x, z] = around(W, x, z, W.C.r + 1.6); if (k === 'parade') y = Math.abs(Math.sin(t * 5)) * .3; D.look = Math.sin(t * 1.5) * .75; }   // ときどきふり返る
  }
  D.x = lerp(px, x, ease(dt, tau)); D.z = lerp(pz, z, ease(dt, tau)); D.air = y; move(D, px, pz, dt, face !== null);
  if (FLEE[k] && t > FLEE[k] && W.wolf) flee(W);
  if (t >= sp.sec && (!M.dist || sp.s >= sp.goal - .01) && !(sp.fin && W.home < W.sheep.length && t < sp.sec + 6)) { if (k === 'stray' || k === 'bell') W.loose = true; else if (!guard) W.loose = false; W.clones.forEach(c => { c.on = 0; }); if (sp.q.length) { begin(W); sp.t = -.3; } else endSpecial(W); }
}
function move(D, px, pz, dt, back) { const vx = (D.x - px) / dt, vz = (D.z - pz) / dt, v = hyp(vx, vz); D.vx = vx; D.vz = vz; D.v = Math.min(v, 9); if (v > .6 && !back) { const w = wrap(Math.atan2(vx, vz) - D.h), k = clamp(w * ease(dt, .07), -12 * dt, 12 * dt); D.h = wrap(D.h + k); D.turn = k / dt * .4; } else D.turn = 0; D.phase = (D.phase + D.v * dt / 2.1) % 1; }
function endSpecial(W) { const D = W.dog; W.sp = null; D.air = D.flip = D.howl = 0; D.turn = 0; W.clones.forEach(c => { c.on = 0; }); W.events.push({ k: 'moveEnd' }); }
/* 大技のあいだの羊：自分の位置（slot）へ歩いていく。こわがらない（fear は低いまま） */
function stepLed(W, s, dt) {
  const sp = W.sp, q = s.slot, k = sp.kind, lead = LEADS.includes(k); s.panic = 0; s.calm = 0; s.stray = 0; s.lost = false; if (s.hop > 0) s.hop = Math.max(0, s.hop - dt * 2.4);
  if (GUARDS.includes(k)) { stepRest(W, s, dt); return; } s.fear += (.02 - s.fear) * ease(dt, .4); s.act = 'look'; s.actT = 1;
  if (!q || sp.t < 0) { s.lookX = Math.atan2(W.dog.x - s.x, W.dog.z - s.z); walkTo(s, s.h, 0, dt, 3, 6); return; }
  let tx, tz; if (!lead) { tx = sp.cx + Math.cos(q.a) * q.r; tz = sp.cz + Math.sin(q.a) * q.r; } else { [tx, tz] = at(sp.path, sp.s - q.back, q.lat + Math.sin(sp.t * 1.6 - q.back * .6) * .2); if (k === 'parade' && s.hop <= 0 && sp.t > 1.8 && Math.sin(sp.t * 4 - q.back * .9) > .97) s.hop = .999; }
  let [dx, dz] = toward(W, s, tx, tz); const d = hyp(tx - s.x, tz - s.z), m = hyp(dx, dz) || 1; let Fx = dx / m, Fz = dz / m; s.lookX = null;
  for (const o of W.sheep) if (o !== s && !o.home) { const e = hyp(o.x - s.x, o.z - s.z) || 1e-6; if (e < 1.1) { Fx += (s.x - o.x) / e * (1.1 - e) * 1.7; Fz += (s.z - o.z) / e * (1.1 - e) * 1.7; } }
  apart(W, s, dt); const avoid = (nx, nz, e) => { const k = clamp((1.3 - e) / 1.3, 0, 1), into = Fx * nx + Fz * nz; if (into < 0) { const c = Math.min(1, k * 1.6); Fx -= nx * into * c; Fz -= nz * into * c; } Fx += nx * k * k; Fz += nz * k * k; };
  { const D = W.dog, e = hyp(s.x - D.x, s.z - D.z) || 1e-6; if (e < 2.1) avoid((s.x - D.x) / e, (s.z - D.z) / e, e - .8); }
  for (const w of W.sheepWalls) { const [px, pz, e] = near(w, s.x, s.z); if (e < 1.3 && e > 1e-4) avoid((s.x - px) / e, (s.z - pz) / e, e); } for (const [ox, oz, r] of W.rocks) { const e = hyp(s.x - ox, s.z - oz) || 1e-6; if (e < r + 1.3) avoid((s.x - ox) / e, (s.z - oz) / e, e - r); }
  const top = lead ? MOVES[k].v * 1.18 : k === 'call' ? 2.4 : 1.7, sp0 = d < .3 ? 0 : clamp(d * 1.7, 0, top); walkTo(s, sp0 ? Math.atan2(Fx, Fz) : s.h, sp0, dt, 5, 5); if (!lead && k !== 'call' && !sp0) s.act = 'graze';
}

/* ── オオカミ ── 作戦の合間に、柵の外から飛びこんでくることがある（W.wolfAt 回目の作戦のあと、1ステージに1回）。羊には近づかせない */
export function wolfComes(W) {
  if (W.wolf || W.done || W.loose || W.turn < W.wolfAt || W.wolfSeen) return false; const [p, s0, g] = spots(W); if (g - s0 < 9) return false;
  const room = (x, z) => Math.min(2.9, ...W.sheepWalls.map(w => near(w, x, z)[2]), ...W.rocks.map(([a, b, q]) => hyp(x - a, z - b) - q)), dry = z => !(W.stage.brook && Math.abs(z - W.stage.brook.z[0]) < W.stage.brook.z[1] / 2 + 1.5), side = W.R() < .5 ? 1 : -1;
  let best = null; for (const lat of [7.5, 6.6, 5.8, 5.200]) for (const f of [2, 4, 0, 6, -2]) for (const sd of [side, -side]) { const [x, z, h] = at(p, s0 + f, lat * sd); if (hyp(x - W.C.x, z - W.C.z) < W.C.r + 3.2 || !dry(z)) continue; const q = room(x, z); if (q > .9 && (!best || q > best.q + .05)) best = { q, x, z, h, sd }; }
  if (!best) return false; const { q, x, z, h, sd } = best, ox = Math.cos(h) * sd, oz = -Math.sin(h) * sd; W.wolfSeen = true; W.wolf = { room: q, ...extra({ x: x + ox * 7, z: z + oz * 7, h: Math.atan2(-ox, -oz) }, 0), tx: x, tz: z, sx: x + ox * 7, sz: z + oz * 7, ox, oz, t: 0, mode: 'in' }; W.events.push({ k: 'wolf' }); return true;
}
function flee(W) { const w = W.wolf; if (w.mode !== 'flee') { w.mode = 'flee'; w.t = 0; W.events.push({ k: 'flee' }); } }
function stepWolf(W, dt) {
  const w = W.wolf; if (!w) return; w.t += dt; const px = w.x, pz = w.z, C = W.C;
  if (w.mode === 'in') { const q = smooth(0, 1, w.t / 1.1); w.x = lerp(w.sx, w.tx, q); w.z = lerp(w.sz, w.tz, q); w.air = Math.sin(clamp(w.t / 1.1, 0, 1) * Math.PI) * 1.7; move(w, px, pz, dt); if (w.t > 1.15) { w.mode = 'wait'; w.air = 0; } return; }
  if (w.mode === 'flee') { const v = 8 * smooth(.1, .6, w.t); w.x += w.ox * v * dt; w.z += w.oz * v * dt; w.crouch = 0; w.air = Math.max(0, Math.sin(clamp((w.t - .45) / .9, 0, 1) * Math.PI)) * 1.7; move(w, px, pz, dt); if (w.t > 3) W.wolf = null; return; }
  const near = W.sp?.kind === 'bell' ? smooth(0, 1.6, W.sp.t) * 1.2 : 0, a = Math.sin(w.t * 1.1) * .8; w.x = lerp(w.x, w.tx - w.oz * a - w.ox * near, ease(dt, .3)); w.z = lerp(w.z, w.tz + w.ox * a - w.oz * near, ease(dt, .3)); move(w, px, pz, dt, true); const o = W.sp && W.sp.t > 0 && GUARDS.includes(W.sp.kind) ? W.dog : C; w.h = wrap(w.h + clamp(wrap(Math.atan2(o.x - w.x, o.z - w.z) - w.h), -5 * dt, 5 * dt)); w.crouch += (.6 - w.crouch) * ease(dt, .3);
}

/* ── 羊飼い（パンダ・ライオン）：道すじの上を、群れの少し後ろからついていく ── */
export function along(path, s) { for (let i = 1; i < path.length; i++) { const [ax, az] = path[i - 1], [bx, bz] = path[i], l = hyp(bx - ax, bz - az); if (s <= l || i === path.length - 1) { const u = clamp(s / l, 0, 1); return [lerp(ax, bx, u), lerp(az, bz, u), Math.atan2(bx - ax, bz - az)]; } s -= l; } }
export function project(path, x, z) { let best = 0, bd = 1e9, acc = 0; for (let i = 1; i < path.length; i++) { const [ax, az] = path[i - 1], [bx, bz] = path[i], dx = bx - ax, dz = bz - az, l = hyp(dx, dz), u = clamp(((x - ax) * dx + (z - az) * dz) / (l * l), 0, 1), d = hyp(ax + dx * u - x, az + dz * u - z); if (d < bd) { bd = d; best = acc + l * u; } acc += l; } return best; }
function stepMan(W, dt) {
  const M = W.man, p = W.stage.path; const all = W.home === W.sheep.length, end = project(p, W.stage.pen.x, W.stage.pen.z + 2.4), s = all ? end : Math.min(end - 2, Math.max(M.s, project(p, W.C.x, W.C.z) - W.C.r - 3.6)); M.s = Math.max(0, s);
  const [tx, tz] = along(p, M.s), dx = tx + (all ? 3.4 : 2.9) - M.x, dz = tz - M.z, d = hyp(dx, dz), go = d > .8 ? Math.min(3.4, d * .9) : 0; M.v += (go - M.v) * ease(dt, .25);
  const face = go > .1 ? Math.atan2(dx, dz) : Math.atan2(W.C.x - M.x, W.C.z - M.z); M.h = wrap(M.h + clamp(wrap(face - M.h) * 4, -4, 4) * dt); if (d > .01) { M.x += dx / d * M.v * dt; M.z += dz / d * M.v * dt; } M.phase = (M.phase + M.v * dt / 1.5) % 1;
}

export function step(W, go, dt) {
  const n = Math.max(1, Math.ceil(dt / (1 / 60) - 1e-6)), h = dt / n;
  for (let i = 0; i < n; i++) { W.t += h; W.trust -= h; if (W.sp) stepSpecial(W, h); else if (W.rest) stepWait(W, h); else stepDog(W, go, h); stepWolf(W, h); stepSheep(W, h); measure(W, h); stepMan(W, h); }
  if (!W.done && W.home === W.sheep.length) { W.done = true; W.events.push({ k: 'clear' }); }
}

/* ★：ゴールで1つ、作戦の回数が目安以内で1つ、まちがいが1問以内で1つ。点：100点から、目安より1回多いごとに −8、まちがい1問ごとに −7、速い正解1問ごとに ＋2 */
export function score(W, fast = 0) { const s = W.stage, a = W.turn <= s.turns, b = W.miss <= 1; return { stars: 1 + a + b, a, b, points: Math.max(10, 100 - 8 * Math.max(0, W.turn - s.turns) - 7 * W.miss + 2 * fast) }; }

/* 自動で遊ぶ（テスト用）：群れの後ろへ回って、道すじの先へ押す */
export function bot(W, st) {
  const C = W.C, p = W.stage.path, s = project(p, C.x, C.z), [wx, wz] = along(p, s + 6), lost = W.sheep.find(q => q.lost); let ax = wx - C.x, az = wz - C.z, bx = C.x, bz = C.z, r = C.r;
  if (lost) { ax = C.x - lost.x; az = C.z - lost.z; bx = lost.x; bz = lost.z; r = .5; }
  const m = hyp(ax, az) || 1, tx = bx - ax / m * (r + 3.3), tz = bz - az / m * (r + 3.3), D = W.dog, d = hyp(tx - D.x, tz - D.z);
  const al = ((bx - D.x) * ax + (bz - D.z) * az) / (m * (hyp(bx - D.x, bz - D.z) || 1)); st.on = st.on ? al > .8 : al > .95 && d < 3;
  return st.on && !lost ? (D.close > 3.1 ? { mode: 'push' } : { mode: 'none' }) : { mode: 'point', x: tx, z: tz };
}
