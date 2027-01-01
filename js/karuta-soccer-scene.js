/* 百人一首 かるたサッカーの3D（22人の動き・ボール・カメラ・プレーの見せ方）。勝ち負けの計算は js/karuta-soccer-core.js で、ここは決まった結果を見せるだけ。
   チームは T＝0 あなた（-z のゴールへ攻める）・1 相手（+z のゴールへ攻める）。場所は「攻める側から見た座標」W(T, x, u) で書く：x は右が＋で -1〜1、u は自分のゴール -1 〜 相手のゴール 1。
   ふだんは brain() が全員の行き先を決める（隊形・寄せ・カバー）。プレーのときだけ、関わる選手を台本（run・pass・shoot など）で動かす。
   時計 S.t は場面の時計で、S.slow を小さくすると選手とボールだけがゆっくりになる。 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { initFigures, makePlayer, pose, SHIRTS, FLIP } from './karuta-soccer-figure.js?20270101-01';
import { makeStadium, HW, HL, GW, GH, BALL_R, SPOT, BOX } from './karuta-soccer-stadium.js?20270101-15';
import { ZONE_U } from './karuta-soccer-core.js?20270101-15';
import { L10 } from './karuta-soccer-core.js?20270101-15';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a), one = a => a[Math.floor(Math.random() * a.length)], TAU = Math.PI * 2, GRAV = 9.2;
export const CANCEL = Symbol('cancel');
// 隊形 4-3-3（攻める側から見た [x, u]）。SHIRTS と同じ順
const SLOT = [[0, -.95], [-.7, -.52], [-.25, -.62], [.25, -.62], [.7, -.52], [-.42, -.16], [0, -.26], [.42, -.12], [-.66, .3], [0, .42], [.66, .3]];

export function createScene(canvas, { reduced = false, sound = () => {}, say = () => {}, onCut = () => {}, cards = [] } = {}) {
  const phone = Math.min(screen.width, screen.height) < 700, renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); let ratio = Math.min(phone ? 1.75 : 2, window.devicePixelRatio || 1), W0 = 1, H0 = 1; renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.06; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose(); const camera = new THREE.PerspectiveCamera(40, 1, .2, 190);
  scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x6fae5a, .75)); const sun = new THREE.DirectionalLight(0xfff2dc, 2.1); sun.castShadow = true; sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048); sun.shadow.bias = -.0008; sun.shadow.normalBias = .02; sun.shadow.radius = 3; Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 4, far: 46 }); scene.add(sun, sun.target);
  initFigures(); const st = makeStadium(renderer, scene, { cards, reduced, low: phone }), { goals, ball, ring } = st;
  const squads = [0, 1].map(k => SHIRTS.map((num, i) => { const f = makePlayer(k, num); scene.add(f.root, f.group); return { f, k, i, num, gk: i === 0, T: k, pos: v3(), vel: v3(), at: v3(), y: 0, vy: 0, yaw: 0, tgt: v3(), spd: 3, auto: true, pose: 'ready', face: null, act: null, stun: 0, path: null, grab: false, sw: Math.random() * 9 }; }));

  const S = { t: 0, slow: 1, kinds: [0, 1], att: 0, carrier: null, scorer: null, assist: null, last: null, mode: 'open', idle: 0, busy: null, cheer: [.1, .1], mood: [.1, .1], hot: 0, live: false, gap: 1.7, sync: 0,
    ball: { mode: 'feet', vel: v3() }, cam: { mode: 'play', pos: v3(12, 9, 20), look: v3(), tp: v3(), tl: v3(), k: 3, fov: 40, tf: 40, ang: 0, who: null, cut: true, shake: 0 }, view: { x: 0, y: 0, w: 1, h: 1 }, rec: false, play: null };
  const side = T => squads[S.kinds[T]], all = () => [...side(0), ...side(1)], sg = T => (T ? 1 : -1), W = (T, x, u, y = 0) => v3((T ? -x : x) * HW, y, sg(T) * u * HL), U = (T, p) => sg(T) * p.z / HL, X = (T, p) => (T ? -p.x : p.x) / HW, goalOf = T => goals[T], goalAt = T => v3(0, 0, sg(T) * HL);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), near = (T, at, not = [], gk = false) => side(T).filter(p => !not.includes(p) && (gk || !p.gk) && p.stun <= 0).sort((a, b) => dist(a.pos, at) - dist(b.pos, at));

  /* ── 場面の時計と待ち ── */
  let jobs = [], gen = 0; const wait = sec => { const p = new Promise((res, rej) => jobs.push({ at: S.t + Math.max(0, sec), res, rej, g: gen })); p.catch(() => {}); return p; }, bg = p => { p.catch(e => { if (e !== CANCEL) console.error(e); }); return p; };
  function reset() { gen++; const old = jobs; jobs = []; old.forEach(o => o.rej(CANCEL)); all().forEach(p => { if (p.path) { const r = p.path; p.path = null; r.rej(CANCEL); } calm(p); }); if (S.ball.rej) S.ball.rej(CANCEL); S.ball.rej = null; S.idle = 0; S.busy = null; S.slow = 1; S.play = null; S.rec = false; }
  function calm(p) { Object.assign(p, { auto: true, pose: 'ready', face: null, act: null, stun: 0, y: 0, vy: 0, grab: false, sad: 0, float: false, spin: 0 }); p.f.sync = undefined; p.f.toss = 0; }

  /* ── 選手 ── */
  const act = (p, name, dur, o = {}) => { p.act = { name, t0: S.t, dur, s: o.s || -1, p: o.p ?? 1 }; if (o.stun) p.stun = o.stun; return wait(dur); };
  function run(p, pts, spd, o = {}) {   // 点を順に走りぬける
    if (p.path) { const r = p.path; p.path = null; r.res(); } p.auto = false; Object.assign(p, o); const q = new Promise((res, rej) => { p.path = { pts: pts.map(a => a.clone()), i: 0, spd, res, rej, end: S.t + 7 }; }); q.catch(() => {}); return q;
  }
  const jump = (p, h) => { p.vy = Math.sqrt(2 * GRAV * h); p.y = .001; };
  const put = (p, at, o = {}) => { if (p.path) { const r = p.path; p.path = null; r.res(); } calm(p); p.pos.copy(at); p.pos.y = 0; p.at.copy(p.pos); p.vel.set(0, 0, 0); p.tgt.copy(p.pos); p.f.vx = p.f.vz = 0; Object.assign(p, o); p.yaw = faceYaw(p); };
  function faceYaw(p) { const F = p.face; if (typeof F === 'number') return F; let at = F === 'cam' ? camera.position : F === 'move' ? null : F ? (F.pos || F.position || F) : null; const sp = Math.hypot(p.vel.x, p.vel.z); if (!at) { if (F === 'move' || sp > (p.strafe ? 4.4 : 1.5)) return sp > .3 ? Math.atan2(p.vel.x, p.vel.z) : p.yaw; at = ball.position; } const x = at.x - p.pos.x, z = at.z - p.pos.z; return x * x + z * z < .05 ? p.yaw : Math.atan2(x, z); }
  const fwd = (p, d, sx = 0, out = v3()) => out.set(p.at.x + Math.sin(p.yaw) * d + Math.cos(p.yaw) * sx, 0, p.at.z + Math.cos(p.yaw) * d - Math.sin(p.yaw) * sx);

  /* 隊形：ボールの場所に合わせて、全員の行き先を決める */
  let roleT = 0, press = null, cover = null; const _w = v3(), _l = v3(), _q = new THREE.Quaternion(), _ax = v3();
  function brain() {
    const T = S.att, D = 1 - T, bu = U(T, ball.position), bx = X(T, ball.position), c = S.carrier;
    if (S.t > roleT) { roleT = S.t + .45; const l = near(D, ball.position, S.lock || []).filter(p => p.auto); if (!press || !l.includes(press) || (l[0] !== press && dist(l[0].pos, ball.position) < dist(press.pos, ball.position) - .7)) press = l[0]; cover = l.find(p => p !== press); }
    side(T).forEach(p => { if (!p.auto || p === c) return; const [sx, su] = SLOT[p.i]; p.pose = p.pose === 'call' && S.t < (p.callT || 0) ? 'call' : 'ready'; p.strafe = false;
      if (p.gk) { p.tgt.copy(W(T, bx * .06, -.9 + Math.max(0, bu) * .1)); p.spd = 2; return; } let u = clamp(su * .6 + bu * .74 + .1, -.84, S.mode === 'open' ? .88 : .8), x = sx * .92 + bx * .1; if (su > .2) u = Math.max(u, Math.min(.84, bu + .12 + su * .2));
      p.tgt.copy(W(T, x + Math.sin(S.t * .5 + p.sw) * .05, u + Math.cos(S.t * .43 + p.sw) * .02)); if (c) { _l.copy(p.tgt).sub(c.pos).setY(0); const m = _l.length(); if (m < 2.8) p.tgt.addScaledVector(_l.multiplyScalar(1 / (m || 1)), 2.8 - m); } const d = dist(p.tgt, p.pos); p.spd = d > 6 ? 6.2 : d > 2.4 ? 4.6 : 2.4; });
    side(D).forEach(p => { if (!p.auto) return; const [sx, su] = SLOT[p.i]; p.strafe = true; p.pose = p.i < 8 || p === press ? 'guard' : 'ready';
      if (p.gk) { const g = goalAt(T); _l.copy(ball.position).sub(g).setY(0); const m = _l.length() || 1; p.tgt.copy(g).addScaledVector(_l, Math.min(1.2, m * .3) / m); p.tgt.x = clamp(p.tgt.x, -GW + .3, GW - .3); p.spd = 3.4; p.pose = bu > .1 ? 'keeper' : 'ready'; p.face = ball; return; }
      if (p === press && c && S.mode === 'open') { const g = goalAt(T); _l.copy(g).sub(c.pos).setY(0).normalize(); p.tgt.copy(c.pos).addScaledVector(_l, S.gap); p.tgt.x += Math.sin(S.t * 1.7 + p.sw) * .35; p.spd = dist(p.pos, p.tgt) > 3 ? 6 : 3.6; return; }
      if (p === cover && S.mode === 'open') { const g = goalAt(T); _l.copy(g).sub(ball.position).setY(0); const m = _l.length() || 1; p.tgt.copy(ball.position).addScaledVector(_l.multiplyScalar(1 / m), Math.min(3.6, m * .5)); p.tgt.x += (p.sw > 4.5 ? 1 : -1) * 1.3; p.spd = 4.4; return; }
      const u = clamp(su * .5 - bu * .66 - .2, -.86, .32), x = sx * .62 - bx * .32; p.tgt.copy(W(D, x, u)); const d = dist(p.tgt, p.pos); p.spd = d > 5 ? 6 : d > 2 ? 4.2 : 2.2; });
  }
  function movePlayer(p, dt) {
    const v = p.vel; let to = p.tgt, spd = p.spd, last = true;
    if (p.stun > 0) { p.stun -= dt; v.multiplyScalar(Math.exp(-dt * (p.drag ?? 3.2))); if (p.stun <= 0) { p.drag = undefined; } }
    else {
      if (p.path) { const h = p.path, a = h.pts[h.i]; to = a; spd = h.spd; last = h.i === h.pts.length - 1; if (dist(a, p.pos) < (last ? .28 : .3 + spd * .08) || S.t > h.end) { if (last) { p.path = null; p.tgt.copy(a); h.res(); } else h.i++; } }
      _l.set(to.x - p.pos.x, 0, to.z - p.pos.z); const d = _l.length(), want = d < .06 ? 0 : last && !p.through ? Math.min(spd, d * 5) : spd; if (d > .001) _l.multiplyScalar(want / d); _l.sub(v); const m = _l.length(), a = (want > 5 ? 20 : 15) * dt; if (m > a) _l.multiplyScalar(a / m); v.add(_l);
    }
    p.pos.addScaledVector(v, dt); if (p.vy || p.y > 0) { if (!p.float) { p.vy -= GRAV * dt; p.y += p.vy * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; } } }
  }
  function spread() {   // 選手どうしがめりこまないように、間を空ける
    const L = all(); for (let n = 0; n < 2; n++) for (let i = 0; i < L.length; i++) for (let k = i + 1; k < L.length; k++) { const a = L[i], b = L[k]; if (a.ghost || b.ghost || Math.abs(a.y - b.y) > 1.1) continue; const x = b.pos.x - a.pos.x, z = b.pos.z - a.pos.z, d2 = x * x + z * z, g = S.tight || (a.k && b.k ? .92 : a.k || b.k ? .86 : .8); if (d2 >= g * g) continue; const d = Math.sqrt(d2) || .01, m = (g - d) / d * .5, wa = a === S.carrier || a.heavy ? .15 : 1, wb = b === S.carrier || b.heavy ? .15 : 1, s = wa + wb; a.pos.x -= x * m * wa * 2 / s; a.pos.z -= z * m * wa * 2 / s; b.pos.x += x * m * wb * 2 / s; b.pos.z += z * m * wb * 2 / s; }
    L.forEach(p => { p.pos.x = clamp(p.pos.x, -HW - 2.1, HW + 2.1); p.pos.z = clamp(p.pos.z, -HL - 2.5, HL + 2.5); p.at.copy(p.pos); });
  }
  function drawPlayer(p, dt) {
    const y = faceYaw(p); let d = y - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); p.yaw += d * (1 - Math.exp(-dt * (p.turn || 11))); const c = Math.cos(p.yaw), s = Math.sin(p.yaw), vx = p.vel.x * c - p.vel.z * s, vz = p.vel.x * s + p.vel.z * c; let a = null;
    if (p.act) { const u = p.act.dur === Infinity ? .5 : (S.t - p.act.t0) / p.act.dur; if (u >= 1) p.act = null; else a = { name: p.act.name, u, s: p.act.s, p: p.act.p }; }
    const at = p.face === 'cam' ? camera.position : ball.position, lx = at.x - p.at.x, lz = at.z - p.at.z, ang = Math.atan2(lx, lz) - p.yaw, f = p.f; f.root.position.x = p.at.x; f.root.position.z = p.at.z; f.root.rotation.y = p.yaw + (p.spin || 0);
    pose(f, { pose: p.pose, act: a, vx, vz, y: p.y, look: [Math.atan2(Math.sin(ang), Math.cos(ang)), clamp((1.2 - at.y) / Math.max(1.5, Math.hypot(lx, lz)) * .7, -.5, .3)], ball: p.grab ? p.grab : null, sad: p.sad }, S.t, dt); if (a && ['slide', 'tumble', 'dive', 'fallback', 'kneeslide', 'lying'].includes(a.name) === false) p.low = 0;
  }

  /* ── ボール ── */
  const B = S.ball; function mode(m, o = {}) { if (B.rej && m !== 'fly') { const r = B.res; B.rej = B.res = null; r(); } Object.assign(B, { mode: m }, o); }
  function take(p) { S.att = p.T; if (S.carrier && S.carrier !== p) { S.carrier.auto = !S.carrier.stun || S.carrier.auto; } if (S.last !== p) { S.assist = S.last && S.last.T === p.T ? S.last : null; S.last = p; } S.carrier = p; p.auto = false; p.tgt.copy(p.pos); p.spd = 2; p.pose = 'dribble'; p.strafe = false; p.face = null; p.grab = false; roleT = 0; mode('feet'); }
  function fly(to, T, { h = 0, curve = 0, home = null, ground = h === 0, y = 0 } = {}) {   // h … 山なりの高さ、curve … 横へのまがり、home … 受け手（足もとへ少し寄せる）
    if (B.rej) { const r = B.res; B.rej = B.res = null; r(); } const q = new Promise((res, rej) => Object.assign(B, { mode: 'fly', from: ball.position.clone(), to: to.clone(), t0: S.t, T, h, curve, home, ground, res, rej })); q.catch(() => {}); if (ground) B.to.y = BALL_R; return q;
  }
  function flyAt(u, out) { const g = B.ground ? u * (1.24 - .24 * u) : u, x = B.to.x - B.from.x, z = B.to.z - B.from.z, m = Math.hypot(x, z) || 1, k = 4 * u * (1 - u); return out.set(lerp(B.from.x, B.to.x, g) + z / m * B.curve * k, lerp(B.from.y, B.to.y, u) + B.h * k, lerp(B.from.z, B.to.z, g) - x / m * B.curve * k); }
  const _b0 = v3(), _b1 = v3();
  function moveBall(dt) {
    const b = ball.position; _b0.copy(b);
    if (B.mode === 'feet' && S.carrier) {
      const p = S.carrier, sp = Math.hypot(p.vel.x, p.vel.z), ph = p.f.ph % 1, k = sp > .6 ? Math.sin(ph * Math.PI) ** 2 : 0; if (sp > 1.2 && ph < B.ph) sound('touch', .3); B.ph = ph; fwd(p, .42 + k * Math.min(.55, sp * .085), .07, _w); b.x += (_w.x - b.x) * (1 - Math.exp(-dt * 20)); b.z += (_w.z - b.z) * (1 - Math.exp(-dt * 20)); b.y += (BALL_R - b.y) * (1 - Math.exp(-dt * 14));
    } else if (B.mode === 'fly') {
      if (B.home) { fwd(B.home, .36, 0, _w); B.to.x += (_w.x - B.to.x) * Math.min(1, dt * 7); B.to.z += (_w.z - B.to.z) * Math.min(1, dt * 7); }
      const u = clamp((S.t - B.t0) / B.T, 0, 1); flyAt(u, b); if (u >= 1) { flyAt(.97, _b1); B.vel.copy(b).sub(_b1).multiplyScalar(1 / (B.T * .03)); B.mode = 'free'; const r = B.res; B.res = B.rej = null; r && r(); }
    } else if (B.mode === 'free') {
      const v = B.vel, sub = 2; for (let i = 0; i < sub; i++) { const h = dt / sub; v.y -= GRAV * h; b.addScaledVector(v, h); if (b.y < BALL_R) { b.y = BALL_R; if (v.y < -1.2) sound('bounce', clamp(-v.y / 8, .1, .7)); v.y = v.y < -.8 ? -v.y * .52 : 0; } if (b.y <= BALL_R + .01) { const f = Math.exp(-h * .9); v.x *= f; v.z *= f; }
        const G = goals[b.z < 0 ? 0 : 1], q = G.local(b); if (q.z > 0 && Math.abs(q.x) < GW + .5 && q.y < GH + .4 && B.inGoal) { const dep = G.depthAt(q.y) - BALL_R; if (q.z > dep) { if (!B.net) { B.net = 1; G.hit(b, v, .62); sound('net', 1); } v.z -= G.dir * (q.z - dep) * 230 * h; const f = Math.exp(-h * 9); v.x *= f; v.y *= f; v.z *= Math.exp(-h * 5); G.push(b, .42); } if (Math.abs(b.x) > GW - BALL_R) { b.x = clamp(b.x, -GW + BALL_R, GW - BALL_R); v.x *= -.25; } if (b.y > GH - BALL_R) { b.y = GH - BALL_R; v.y = -Math.abs(v.y) * .3; } if (q.z < .3 && B.net && v.z * G.dir < 0) v.z *= .5; }
        else { if (Math.abs(b.x) > HW + 2.4 && b.y < .95) { b.x = Math.sign(b.x) * (HW + 2.4); v.x *= -.4; } if (Math.abs(b.z) > HL + 2.8 && b.y < .95) { b.z = Math.sign(b.z) * (HL + 2.8); v.z *= -.4; } } }
    } else if (B.mode === 'hands' && B.by) { const p = B.by; if (B.grip) { p.f.arms[0].hand.getWorldPosition(_w); p.f.arms[1].hand.getWorldPosition(_b1); _w.add(_b1).multiplyScalar(.5); b.lerp(_w, 1 - Math.exp(-dt * 40)); } else { fwd(p, p.grab.z, 0, _w); _w.y = p.y + p.grab.y; b.lerp(_w, 1 - Math.exp(-dt * 26)); } }
    _l.copy(b).sub(_b0); const m = _l.length(); if (m > 1e-4 && B.mode !== 'hands') { _ax.set(_l.z, 0, -_l.x); if (_ax.lengthSq() > 1e-9) ball.quaternion.premultiply(_q.setFromAxisAngle(_ax.normalize(), Math.min(2.4, m / BALL_R))); }
  }
  const hands = (p, o = {}) => { p.grab = v3(0, o.y ?? .92, o.z ?? .38); S.carrier = null; S.att = p.T; S.last = p; mode('hands', { by: p, grip: !!o.grip }); if (o.grip) p.grab = false; };

  /* ── プレーの部品 ── */
  async function kick(p, to, { power = .8, dur = .5 } = {}) { p.face = to.clone(); p.turn = 18; act(p, 'kick', dur, { s: Math.random() < .7 ? -1 : 1, p: power }); await wait(dur * .5); p.turn = 0; p.face = null; sound(power > 1 ? 'shot' : 'kick', clamp(power, .4, 1.2)); if (power > 1) st.puff(p.pos, 10); }
  // a から r へのパス。pt … 受ける場所
  async function pass(a, r, pt, { spd = 11, h = 0, curve = 0, trap = null, keep = false } = {}) {
    const T = clamp(dist(a.pos, pt) / spd, .42, 1.7), d = dist(r.pos, pt); run(r, [pt], clamp(d / (T + .12), 2.4, 7.8), { pose: 'ready', face: null }); if (!keep) { a.path && (a.path.res(), a.path = null); a.tgt.copy(a.pos).addScaledVector(a.vel, .2); } await kick(a, pt, { power: h ? 1 : .62 }); S.carrier = null; if (!keep) { a.auto = true; a.pose = 'ready'; }
    await fly(pt, T, { h, curve, home: r, y: BALL_R }); const tr = trap || (h > 1.5 ? 'chest' : 'trap'); act(r, tr, .36, { s: one([-1, 1]) }); sound('touch', .6); take(r);
  }
  const shift = (T, z) => W(T, clamp(X(T, ball.position) + rnd(-.3, .3), z === 3 ? -.34 : -.62, z === 3 ? .34 : .62), ZONE_U[z] + rnd(-.03, .03));
  /* 相手をかわして走る。n … かわす人数 */
  async function dribble(c, to, spd, n = 1) {
    const D = 1 - c.T, from = c.pos.clone(), pts = [], sx = X(c.T, c.pos) > 0 ? -1 : 1; for (let i = 0; i < n; i++) { const k = (i + 1) / (n + 1), m = from.clone().lerp(to, k); m.x += (i % 2 ? -1 : 1) * sx * (c.T ? -1 : 1) * 1.15; pts.push(m); }
    const L = near(D, from.clone().lerp(to, .5)).slice(0, n); L.forEach((d, i) => bg((async () => { const m = pts[i], g = from.clone().lerp(to, (i + 1) / (n + 1)); run(d, [g], 5.6, { pose: 'guard', strafe: true }); const t = (dist(from, m) - 1.3) / spd; await wait(Math.max(.1, t)); if (d.path) { d.path.res(); d.path = null; } _l.copy(m).sub(d.pos).setY(0).normalize(); d.vel.copy(_l).multiplyScalar(4.2); d.face = Math.atan2(_l.x, _l.z); act(d, one(['slide', 'slide', 'toe', 'fallback']), 1.15, { stun: 1.15, s: one([-1, 1]) }); st.puff(d.pos, 8); sound('slide', .5); await wait(1.2); d.auto = true; d.face = null; })()));
    c.pose = 'dribble'; await run(c, [...pts, to], spd, { through: true }); c.through = false;
  }
  async function safePass() { const T = S.att, c = S.carrier, l = side(T).filter(p => p !== c && !p.gk && p.stun <= 0 && dist(p.pos, c.pos) > 3 && dist(p.pos, c.pos) < 13).sort((a, b) => Math.abs(U(T, a.pos) - S.homeU) - Math.abs(U(T, b.pos) - S.homeU)), r = one(l.slice(0, 3)); if (!r) return; const pt = W(T, clamp(X(T, r.pos), -.72, .72), clamp(U(T, r.pos), S.homeU - .1, S.homeU + .07)); await pass(c, r, pt, { spd: 9.5 }); }
  /* 考えている間：ボールを持ったまま間合いをはかり、ときどき近くの味方へつなぐ */
  function live(on) { const id = on ? ++S.sync : 0; S.idle = id; S.gap = on ? 1.9 : 1.6; if (!on || S.mode !== 'open') return; S.homeU = U(S.att, ball.position);
    bg((async () => { while (S.idle === id) { const c = S.carrier; if (c && !c.path) { c.tgt.copy(W(S.att, clamp(X(S.att, c.pos) + rnd(-.16, .16), -.68, .68), S.homeU + rnd(-.03, .05))); c.spd = 1.5; } await wait(.8); } })());
    if (S.chance) return; bg((async () => { while (S.idle === id) { await wait(rnd(2, 3.4)); if (S.idle !== id || !S.carrier) return; S.busy = bg(safePass()); try { await S.busy; } finally { S.busy = null; } } })()); }
  const settle = async () => { live(false); if (S.busy) await S.busy.catch(() => {}); };

  /* ── 1つのプレー ── */
  const SAY = { pass: L10('ナイスパス！', 'Nice pass!'), drive: L10('ドリブル突破！', 'Dribbled past!'), onetwo: L10('ワンツー！', 'One-two!'), long: L10('ロングパス！', 'Long pass!'), through: L10('スルーパス！', 'Through ball!'), solo: L10('一気に2人ぬいた！', 'Past two at once!'), cross: L10('クロス！', 'Cross!'), hold: L10('前がふさがれている！', 'The way is blocked!'), intercepted: L10('パスをカットされた！', 'The pass was cut off!'), tackled: L10('ボールをうばわれた！', 'Lost the ball!'), steal: L10('ボールをうばった！', 'Won the ball!'), cut: L10('パスカット！', 'Interception!'), clear: L10('外へクリア！', 'Cleared!'), fouled: L10('ファウルをもらった！', 'Won a free kick!'), foul: L10('ファウルをとられた…', 'Foul given away…') };
  async function tackle(D, c, { fall = true, mate = true } = {}) {   // D が c からボールをうばう
    const go = c.pos.clone().addScaledVector(c.vel, .12); await run(D, [go.clone().lerp(D.pos, Math.min(.9, 1.15 / Math.max(1.15, dist(go, D.pos))))], 6.4, { face: null }); _l.copy(ball.position).sub(D.pos).setY(0).normalize(); D.vel.copy(_l).multiplyScalar(mate ? 5 : 2.6); D.face = Math.atan2(_l.x, _l.z); act(D, mate ? 'slide' : 'toe', mate ? 1.1 : .5, { stun: mate ? 1.1 : .2 }); if (mate) { st.puff(D.pos, 12); sound('slide', .7); } await wait(.16); sound('kick', .7); S.carrier = null;
    if (fall) { c.stun = 1.45; c.vel.copy(_l).multiplyScalar(-1.2); act(c, one(['tumble', 'fallback']), 1.45); bg(wait(1.5).then(() => { c.auto = true; })); } else { c.vel.multiplyScalar(.2); c.stun = .6; c.sad = 1; bg(wait(1).then(() => { c.sad = 0; c.auto = true; })); }
    if (!mate) { take(D); return; } const m = near(D.T, ball.position, [D])[0], pt = ball.position.clone().addScaledVector(_l, 1.6).lerp(m.pos, .45); pt.y = 0; run(m, [pt], 6.8); await fly(pt, .5, { h: .3, home: m }); act(m, 'trap', .3); take(m); bg(wait(.8).then(() => { D.auto = true; D.face = null; }));
  }
  async function cutPass(c, D) {   // c のパスを D がさえぎる
    const T = c.T, r = near(T, W(T, X(T, c.pos) * .5, Math.min(.8, U(T, c.pos) + .3)), [c])[0], pt = r.pos.clone(), mid = c.pos.clone().lerp(pt, .56); r.pose = 'call'; r.callT = S.t + 1; run(D, [mid], clamp(dist(D.pos, mid) / .62, 3, 8.2)); await kick(c, pt, { power: .62 }); S.carrier = null; c.auto = true; await fly(mid, Math.max(.4, dist(c.pos, mid) / 11), { home: D }); act(D, 'toe', .4); sound('touch', .8); c.sad = 1; bg(wait(1.2).then(() => { c.sad = 0; })); take(D);
  }
  async function out(x, T) {   // 線の外へ出たボールを、T の選手がスローイン
    const z = clamp(ball.position.z, -HL + 3, HL - 3), at = v3(x * (HW + .15), 0, z); say(L10('スローイン', 'Throw-in')); const p = near(T, at)[0]; await run(p, [at], 6.6); hands(p, { y: 1.5, z: .3 }); p.auto = false; p.pose = 'throwin'; p.face = v3(0, 0, z + sg(T) * 3); await wait(.45);
    const r = near(T, v3(x * (HW - 4.5), 0, z + sg(T) * 1.5), [p])[0], pt = v3(x * (HW - 4.4), 0, z + sg(T) * 1.2); run(r, [pt], 5.4); act(p, 'throw', .5); await wait(.24); p.grab = false; p.pose = 'ready'; p.face = null; sound('kick', .3); await fly(pt.clone().setY(BALL_R), .55, { h: .5, home: r }); act(r, 'trap', .32); take(r); p.auto = true;
  }
  async function goTo(T, z) {   // 次の場所まで、ボールを運ぶ
    const c = S.carrier; if (!c) return; const u = U(T, c.pos), w = ZONE_U[z]; if (Math.abs(u - w) < .16) return; if (w > u) return dribble(c, shift(T, z), S.counter ? 7.4 : 6, 0); const r = near(T, W(T, X(T, c.pos) * .6, w), [c])[0], pt = shift(T, z); return pass(c, r, pt, { spd: 12, h: Math.abs(u - w) > .4 ? 1.6 : 0 });
  }
  async function keeperOut(T, z) {   // ゴールキーパーから味方へ
    const k = side(T)[0]; k.auto = false; k.path = null; k.stun = 0; k.act = null; k.face = v3(0, 0, sg(T) * HL); if (!k.grab) hands(k); k.pose = 'stand'; await run(k, [W(T, X(T, k.pos), -.86)], 3); const pt = W(T, rnd(-.45, .45), ZONE_U[z]), r = near(T, pt, [k])[0]; k.grab = false; const T2 = clamp(dist(k.pos, pt) / 13, .6, 1.6); run(r, [pt], clamp(dist(r.pos, pt) / (T2 + .2), 3, 7)); act(k, 'kick', .5, { p: 1 }); mode('free'); B.vel.set(0, 1, 0); await wait(.25); sound('kick', .9); await fly(pt, T2, { h: z ? 3.4 : 1.6, home: r }); act(r, 'chest', .36); take(r); k.auto = true; k.face = null; k.pose = 'ready';
  }
  /* セットプレーの形にならべる。type … 'kickoff'｜'corner'｜'fk'｜'pk'｜'chance' */
  function cut() { st.clearTrail(); S.cam.cut = true; onCut(); }
  function setup(T, type) {
    reset(); S.att = T; S.mode = type; S.chance = type !== 'kickoff'; S.carrier = null; S.fromCross = false; const D = 1 - T, L = side(T), E = side(D), sx = Math.random() < .5 ? -1 : 1; let at;
    if (type === 'kickoff') { at = v3(); [T, D].forEach(q => side(q).forEach(p => { const [x, u] = SLOT[p.i]; put(p, W(q, x * .85, p.gk ? -.94 : Math.min(q === T ? -.05 : -.2, u * .75 - .22)), { face: ball }); })); put(L[9], W(T, .03, -.03), { face: v3(), auto: false }); put(L[7], W(T, .22, -.03), { face: v3(), auto: false }); }
    else { ball.position.copy(W(T, sx * .3, .6)); S.carrier = null; for (let i = 0; i < 2; i++) brain(); all().forEach(p => put(p, p.tgt.clone())); const mark = (p, x, u, o) => put(p, W(T, x, u), { auto: false, ...o });
      if (type === 'fk') { at = W(T, sx * rnd(.12, .3), .62); const g = goalAt(T); _l.copy(g).sub(at).setY(0).normalize(); const nx = v3(-_l.z, 0, _l.x), w = at.clone().addScaledVector(_l, 3.4), k = Math.sign(at.x) || 1; [2, 3, 5, 6].forEach((i, n) => put(E[i], w.clone().addScaledVector(nx, (n - 1.5) * .82 + (nx.x * k > 0 ? .45 : -.45)), { auto: false, pose: 'wall', face: ball })); [[8, -.5, .72], [10, .5, .72], [7, -.2 * sx - .1, .78], [5, .62 * -sx, .5]].forEach(([i, x, u]) => mark(L[i], x, u, { face: ball })); [[1, -.46, .76], [4, .46, .76], [7, 0, .5]].forEach(([i, x, u]) => mark(E[i], x, u, { face: ball })); put(L[9], at.clone().addScaledVector(_l, -1.7), { auto: false, face: ball }); }
      if (type === 'corner') { at = W(T, sx * .985, .985); [[8, -.16, .8], [10, .12, .76], [7, -.04, .72], [3, .2, .84], [6, .02, .56]].forEach(([i, x, u]) => mark(L[i], x * sx, u, { face: ball })); [[1, -.1, .9], [2, .06, .87], [3, -.02, .82], [4, .24, .91], [5, .12, .84], [6, -.2, .87], [7, .02, .66]].forEach(([i, x, u]) => mark(E[i], x * sx, u, { face: ball })); put(L[9], at.clone().add(v3(Math.sign(at.x) * 1.1, 0, sg(T) * .7)), { auto: false, face: ball }); }
      if (type === 'pk') { at = v3(0, 0, sg(T) * (HL - SPOT)); [T, D].forEach(q => side(q).forEach((p, n) => { if (p.gk) return; const a = (n + (q === T ? .5 : 0) - 5.5) / 11; put(p, v3(a * 17, 0, sg(T) * (HL - BOX.d - 1.2 - Math.abs(Math.sin(n * 2.3)) * 1.8)), { auto: false, face: ball }); })); put(L[9], v3(-.35, 0, sg(T) * (HL - SPOT - 1.9)), { auto: false, face: ball }); put(E[0], v3(0, 0, sg(T) * (HL - .15)), { auto: false, face: ball, pose: 'keeper' }); } }
    at.y = BALL_R; ball.position.copy(at); ball.quaternion.set(0, 0, 0, 1); mode('fixed'); S.taker = L[9]; S.spot = at.clone(); all().forEach(p => { p.yaw = faceYaw(p); }); S.last = L[9]; S.assist = null; S.cam.mode = type === 'kickoff' ? 'play' : type; S.cam.T = T; S.cam.sx = Math.sign(at.x) || 1; cut();
  }
  async function kickoff(T) { setup(T, 'kickoff'); await wait(.7); sound('whistle', 1); const [, , , , , , m, , , f] = side(T), g = side(T)[7]; await kick(f, g.pos, { power: .4 }); await fly(g.pos.clone(), .4, { home: g }); take(g); f.auto = true; S.mode = 'open'; S.chance = false; await pass(g, m, W(T, 0, -.12), { spd: 9 }); }
  /* ゴール前：シュートの1首・守りの1首の間、ゆっくりした動きで待つ */
  function chance(on) { S.chance = on; S.mode = on ? 'open' : S.mode; S.slow = on ? .32 : 1; S.cam.mode = on ? 'shot' : 'play'; if (on) { S.cam.T = S.att; S.spot = ball.position.clone(); S.cam.sx = S.carrier && S.carrier.pos.x > 0 ? 1 : -1; S.gap = 2.2; } }

  /* シュート。end … goal｜catch｜punch｜post｜over｜block、g … 速さ（0 速い） */
  async function shoot(T, end, g, set) {
    const D = 1 - T, k = side(D)[0], gz = sg(T) * HL, G = goalOf(T), flyT = d => d / [21, 15.5, 11][g]; let c = S.carrier || S.taker, how = 'kick'; S.rec = true; recN = 0; S.cam.T = T; S.shooter = c; S.slow = 1; k.auto = false; k.path = null; k.face = v3(0, 0, 0); k.pose = 'keeper'; S.hot = 0;
    const sd = Math.random() < .5 ? -1 : 1, aim = { goal: [sd * rnd(1.45, 2.2), g === 0 ? rnd(.35, 1.6) : rnd(.25, 1.1)], catch: [sd * rnd(.1, 1), rnd(.5, 1.2)], punch: [sd * rnd(1.2, 1.9), rnd(.9, 1.5)], post: [sd * (GW + .06), rnd(.4, 1.4)], over: [sd * rnd(.3, 2.2), rnd(2.75, 3.4)], block: [sd * .8, .6] }[end], at = v3(aim[0], aim[1], gz);
    if (set === 'corner') {   // コーナーキック → ヘディング
      const h = one([side(T)[8], side(T)[10], side(T)[7]]), pt = W(T, X(T, h.pos) * .5, .83); c.face = ball; await run(c, [ball.position.clone().add(v3(Math.sign(ball.position.x) * .45, 0, sg(T) * .28))], 4.5); await kick(c, pt, { power: 1 }); const T2 = 1.05; run(h, [pt], dist(h.pos, pt) / .8 + 1); bg(wait(T2 - .4).then(() => { jump(h, .42); act(h, 'header', .8); h.face = at.clone().setY(0); })); const d = near(D, pt)[0]; bg(wait(T2 - .3).then(() => { jump(d, .3); act(d, 'header', .8); })); S.cam.mode = 'shot'; S.cam.sx = -S.cam.sx; S.shooter = h; await fly(pt.clone().setY(1.72), T2, { h: 1.9, curve: 1.2 * Math.sign(ball.position.x) * -sg(T) }); how = 'header'; c.auto = true; c = h; S.assist = S.taker; sound('head', 1);
    } else if (set) { const go = ball.position.clone().addScaledVector(_l.copy(c.pos).sub(ball.position).setY(0).normalize(), .42); if (set === 'pk') { await wait(.35); } await run(c, [go], 5.2); await kick(c, at, { power: 1.25, dur: .54 }); }
    else { const to = c.pos.clone().lerp(v3(at.x * .3, 0, gz), .14); run(c, [to], 5.4); await wait(.3); if (c.path) { c.path.res(); c.path = null; } await kick(c, at, { power: 1.3, dur: .56 }); }
    S.scorer = S.shooter = c; S.carrier = null; S.hot = [1, .5, .18][g]; S.cam.shake = [.5, .25, .1][g]; const from = ball.position.clone(), d = dist(from, at); let t = Math.max(.26, flyT(d)); const curve = set === 'fk' ? 1.5 * Math.sign(from.x || 1) * sg(T) : how === 'header' ? 0 : rnd(-.7, .7), h = set === 'fk' ? 1.5 : how === 'header' ? .1 : g === 2 ? .5 : .16; if (set === 'fk') { t *= 1.25; [2, 3, 5, 6].forEach(i => { jump(side(D)[i], .42); act(side(D)[i], 'leap', .7); }); }
    if (!reduced && (end === 'goal' || end === 'punch' || end === 'post')) { S.slow = .5; bg(wait(t * .72).then(() => { S.slow = end === 'goal' ? .7 : 1; })); }
    c.auto = false; c.tgt.copy(c.pos); bg(wait(.4).then(() => { c.face = ball; }));
    if (end === 'block') { const m = near(D, from.clone().lerp(at, .35))[0], bt = from.clone().lerp(at, Math.min(.45, 2.6 / d)); m.auto = false; put(m, bt.clone().setY(0).addScaledVector(_l.set(at.x - from.x, 0, at.z - from.z).normalize(), .35), { auto: false, face: from.clone() }); act(m, 'chest', .7); jump(m, .2); await fly(bt.setY(.8), dist(from, bt) / 15, {}); sound('kick', 1); say(L10('体でブロック！', 'Blocked with the body!'), D ? 'bad' : 'gold'); st.puff(m.pos); await fly(k.pos.clone().add(v3(0, .2, -sg(T) * .5)), .9, { h: 1.4 }); act(k, 'smother', .8); hands(k, { y: .4 }); await wait(.45); k.grab.y = .92; S.rec = false; return; }
    // キーパーの動き：ボールの着く場所へとぶ。入るときは、わずかにとどかないか、逆をつかれる
    const dx = at.x - k.pos.x, wrong = end === 'goal' && Math.random() < (set === 'pk' ? .55 : .25), dirX = Math.sign(dx) * (wrong ? -1 : 1) || 1, saved = end === 'catch' || end === 'punch', big = Math.abs(dx) > .75 || end !== 'catch', reachX = Math.max(0, Math.abs(dx) - 1.12) * (end === 'goal' ? .55 : 1), late = end === 'goal' ? .1 : 0, dv = .34, start = Math.max(0, t - dv + late);
    if (end !== 'over' || Math.random() < .6) bg((async () => { await wait(start); if (big) { const T3 = Math.min(dv, t); k.face = v3(k.pos.x, 0, 0); k.yaw = T ? Math.PI : 0; act(k, 'dive', 1.35, { s: (T ? -1 : 1) * dirX, p: clamp(at.y - .55, -.1, .75) }); k.drag = 5; k.vel.set(dirX * reachX / Math.max(.12, T3) * 1.25, 0, 0); k.stun = 1.35; st.puff(k.pos, 8); } else act(k, at.y > 1 ? 'leap' : 'smother', .7); })());
    const to = at.clone(); if (saved) to.z -= sg(T) * .3; await fly(to, t, { h, curve, ground: false });
    if (end === 'goal') { B.inGoal = true; B.net = 0; G.shake(.6); if (B.vel.length() > 15) B.vel.setLength(15); S.slow = reduced ? 1 : .55; return; }
    if (end === 'catch') { sound('catch', 1); say(T ? L10('守りぬいた！ がっちりキャッチ', 'Held firm! Safely caught') : L10('キーパーがキャッチ！', 'Caught by the keeper!'), T ? 'gold' : 'bad'); hands(k, { grip: true }); S.slow = 1; await wait(.8); hands(k, { y: .9 }); }
    if (end === 'punch') { sound('punch', 1); S.slow = 1; say(T ? L10('スーパーセーブ！', 'Super save!') : L10('はじき出された！', 'Pushed away!'), T ? 'gold' : 'bad'); await fly(v3(at.x + Math.sign(at.x) * 3.4, .2, gz + sg(T) * 2), .75, { h: 1.6 }); mode('free'); await wait(.4); }
    if (end === 'post') { sound('post', 1); G.ring = 1; S.slow = 1; S.cam.shake = .5; say(L10('ポスト！！', 'Off the post!!'), T ? 'gold' : 'bad'); await fly(v3(at.x * 1.7, .2, gz - sg(T) * 5.5), .8, { h: 1.3 }); mode('free'); await wait(.5); }
    if (end === 'over') { say(L10('わくの外！', 'Wide!'), T ? 'gold' : 'bad'); mode('free'); await wait(.7); }
    S.rec = false; S.hot = 0; c.act = null; if (end !== 'catch' || Math.random() < .6) { c.pose = one(['headhold', 'knees']); c.sad = 1; } bg(wait(1.5).then(() => { calm(c); })); await wait(.7);
  }

  /* 計算の結果 r（core の resolve）を見せる。m … 答える前の状態、g … 速さ */
  async function play(r, m, g) {
    await settle(); const T = m.mine ? 0 : 1, D = 1 - T; S.slow = 1; S.mood = [.2, .2]; const c = S.carrier, z = r.next.zone; S.counter = !!r.counter; if (r.beat) say(m.mine ? '相手のほうが速い！ うばわれた！' : '相手のほうが速い！ ぬかれた！', 'bad'); else if (SAY[r.play]) say(SAY[r.play], ['intercepted', 'tackled', 'hold', 'foul'].includes(r.play) ? 'bad' : g === 0 ? 'gold' : '');
    if (r.play === 'shot' || r.play === 'cpuShot') { S.mood[S.kinds[T]] = .7; await shoot(T, r.end, g, m.set); if (r.goal != null) return; }
    else {
      S.cam.mode = 'play'; S.chance = false; S.mode = 'open'; const spd = [7.6, 6.6, 5.6][g] ?? 6.2, to = shift(T, r.next.mine === m.mine ? z : m.zone); S.mood[S.kinds[r.next.mine ? 0 : 1]] = r.next.zone >= 2 ? .6 : .35;
      if (r.play === 'drive' || r.play === 'cpuDrive') await dribble(c, to, spd, 1); else if (r.play === 'solo') await dribble(c, to, spd, 2);
      else if (r.play === 'pass' || r.play === 'cpuPass' || r.play === 'long') { const q = near(T, to, [c])[0]; q.pose = 'call'; q.callT = S.t + 1; await pass(c, q, to, { spd: r.play === 'long' ? 14 : [14, 12, 10][g] ?? 12, h: r.play === 'long' ? 3 : 0 }); }
      else if (r.play === 'onetwo') { const q = near(T, c.pos.clone().lerp(to, .45), [c])[0], mid = c.pos.clone().lerp(to, .42); mid.x += Math.sign(q.pos.x - mid.x || 1) * 2; const a = c.pos.clone().lerp(to, .35); await pass(c, q, mid, { spd: 13, keep: true }); run(c, [a, to], 7.6); await pass(q, c, to, { spd: 14 }); }
      else if (r.play === 'through') { const q = near(T, W(T, X(T, to), Math.min(.8, ZONE_U[z] - .1)), [c])[0], fin = shift(T, z), pt = c.pos.clone().lerp(fin, .72); await pass(c, q, pt, { spd: 14 }); await run(q, [fin], 7.6); }
      else if (r.play === 'cross') { const sx = X(T, c.pos) >= 0 ? 1 : -1, wing = W(T, sx * .74, .72); await dribble(c, wing, spd, 1); const pt = W(T, -sx * .1, .74), q = near(T, pt, [c])[0]; await pass(c, q, pt, { spd: 12, h: 2.2, curve: -1 }); }
      else if (r.play === 'hold' || r.play === 'cpuHold') { S.gap = 1.1; await wait(.35); S.homeU = Math.max(-.7, U(T, c.pos) - .04); await safePass(); }
      else if (r.play === 'intercepted' || r.play === 'cut') await cutPass(c, near(D, c.pos.clone().lerp(near(T, W(T, X(T, c.pos) * .5, Math.min(.8, U(T, c.pos) + .3)), [c])[0].pos, .56))[0]);
      else if (r.play === 'tackled' || r.play === 'steal') await tackle(near(D, c.pos)[0], c, { mate: g !== 0 || r.play === 'tackled', fall: g !== 0 || r.play === 'tackled' });
      else if (r.play === 'clear') { const d = near(D, c.pos)[0]; await run(d, [ball.position.clone().lerp(d.pos, .25)], 6.4); act(d, 'toe', .5); sound('kick', .8); S.carrier = null; c.auto = true; const x = Math.sign(ball.position.x) || 1; await fly(v3(x * (HW + 1.3), BALL_R, ball.position.z - sg(T) * 1.5), .6, { h: .5 }); d.auto = true; await out(x, T); }
      else if (r.play === 'fouled' || r.play === 'foul') { const d = near(D, c.pos)[0]; run(c, [c.pos.clone().lerp(goalAt(T), .3)], 5.5); await wait(.35); await tackle(d, c, { mate: true }).catch(e => { throw e; }); sound('whistle', 1); S.carrier = null; mode('free'); await wait(.7); }
    }
    if (r.next.set) { await wait(.2); setup(r.next.mine ? 0 : 1, r.next.set); const n = { corner: L10('コーナーキック', 'Corner kick'), fk: L10('フリーキック', 'Free kick'), pk: L10('ペナルティーキック', 'Penalty kick') }[r.next.set]; say(n, 'big2'); await wait(.8); return; }
    S.mode = 'open'; S.chance = false; S.cam.mode = 'play'; const N = r.next.mine ? 0 : 1; if (r.play === 'shot' || r.play === 'cpuShot') { all().forEach(p => { if (!p.gk && p !== S.scorer) { p.auto = true; p.face = null; } }); await keeperOut(N, z); } else await goTo(N, z); S.counter = false;
  }

  /* ── ゴールの喜び ── */
  const lastV = [null, null]; let lastG = null; const TITLES = { dance: L10('ゆらゆらパンダダンス！', 'The wobbly panda dance!'), heart: L10('両手で、大きなハート！', 'A great big heart!'), roar: L10('勝利のおたけび！', 'A roar of victory!'), kneeslide: L10('ひざですべって大喜び！', 'Sliding on the knees!'), plane: L10('飛行機みたいに飛んでいく！', 'Flying like an airplane!'), flip: L10('後ろ宙返り！', 'A backflip!'), punchair: L10('とび上がってガッツポーズ！', 'A leap and a fist pump!'), circle: L10('全員でジャンプ！', 'Everybody jump!'), toss: L10('みんなで胴上げ！', 'Tossed in the air by the team!'), link: L10('肩を組んでぐるぐる！', 'Round and round, arm in arm!'), line: L10('ならんで決めポーズ！', 'Strike a pose!') };
  const LISTS = [['dance', 'heart', 'kneeslide', 'plane', 'flip'], ['roar', 'punchair', 'kneeslide', 'flip', 'plane']], groups = ['circle', 'toss', 'link', 'line'], other = (l, x) => one(l.filter(v => v !== x));
  function sorrow(T) { side(T).forEach((p, i) => { p.auto = false; p.path = null; p.tgt.copy(p.pos); p.sad = 1; if (!p.stun) p.pose = ['slump', 'headhold', 'knees'][i % 3]; }); }
  function toss(p, on) { if (!on) { p.act = null; p.float = false; p.y = 0; p.ghost = false; return; } p.ghost = true; p.float = true; p.act = { name: 'lying', t0: S.t, dur: Infinity, s: 1, p: 1 }; }
  function ringUp(L, at, r1, r2, n1, o) { L.forEach((p, i) => { const inner = i < n1, n = inner ? n1 : L.length - n1, a = (inner ? i : i - n1 + .5) / n * TAU + .4, r = inner ? r1 : r2; const q = v3(at.x + Math.sin(a) * r, 0, at.z + Math.cos(a) * r); run(p, [q], 7.4, { face: null, pose: 'arms' }).then(() => Object.assign(p, { face: at.clone(), ...(typeof o === 'function' ? o(p, i, inner) : o) })).catch(() => {}); }); }
  async function party(L, at, kind, hero, how, sec) {   // 集まって喜ぶ
    const mates = L.filter(p => p !== hero); hero.heavy = true; S.sync = S.sync + 1;
    if (how === 'toss') { S.tight = .62; ringUp(mates, at, .92, 2.3, 6, (p, i, inner) => (inner ? { pose: 'lift' } : { pose: 'cheer' })); await wait(.9); toss(hero, true); const t0 = S.t, w = 1.15, n = Math.max(2, Math.round(sec / w)); for (let i = 0; i < n; i++) { sound('hey', .9); for (let u = 0; u < 1;) { u = Math.min(1, (S.t - t0 - i * w) / w); const k = Math.sin(u * Math.PI); hero.y = 1.02 + k * 1.15; hero.spin = 0; mates.forEach(p => { p.f.toss = Math.max(0, k); }); await wait(.001); } } toss(hero, false); mates.forEach(p => { p.f.toss = 0; }); hero.pose = 'cheer'; S.tight = 0; }
    else if (how === 'link') { ringUp([hero, ...mates], at, 1.75, 3, 7, () => ({ pose: 'link' })); all().forEach(p => { p.f.sync = 1; }); await wait(.9); const L2 = [hero, ...mates], a0 = L2.map(p => Math.atan2(p.pos.x - at.x, p.pos.z - at.z)), r0 = L2.map(p => dist(p.pos, at)), t0 = S.t; while (S.t - t0 < sec) { const a = (S.t - t0) * .75; L2.forEach((p, i) => { p.path = null; p.auto = false; p.tgt.set(at.x + Math.sin(a0[i] + a) * r0[i], 0, at.z + Math.cos(a0[i] + a) * r0[i]); p.spd = 4; p.face = at; p.pose = 'link'; }); await wait(.03); } }
    else if (how === 'line') { const c = S.cam, look = v3(c.tp.x - at.x, 0, c.tp.z - at.z).normalize(), nx = v3(look.z, 0, -look.x), L2 = [...mates.slice(0, 4), hero, ...mates.slice(4)]; L2.forEach((p, i) => { const k = (i - (L2.length - 1) / 2) * .98, q = at.clone().addScaledVector(nx, k).addScaledVector(look, -Math.abs(k) * .22); run(p, [q], 7.4, { pose: 'arms', face: null }).then(() => { p.face = 'cam'; p.pose = kind ? 'roar' : 'dance'; p.f.sync = p.f.ph; }).catch(() => {}); }); all().forEach(p => { p.f.sync = 3; }); await wait(sec + .6); L2.forEach(p => { p.pose = 'cheer'; }); await wait(.6); }
    else { ringUp(mates, at, 1.3, 2.35, 5, (p, i) => ({ pose: i % 4 === 3 ? 'five' : 'cheer' })); await wait(.6); hero.pose = 'cheer'; hero.face = 'cam'; all().forEach(p => { p.f.sync = 2; }); await wait(sec * .45); mates.forEach(p => { p.pose = p.pose === 'five' ? 'cheer' : one(['cheer', 'cheer', 'five']); }); await wait(sec * .55); }
  }
  async function celebrate(T, { early = () => {} } = {}) {
    const kind = S.kinds[T], L = side(T), h = S.scorer || L[9], gz = sg(T) * HL, G = goalOf(T), sx = Math.sign(ball.position.x) || 1; S.mood = [.05, .05]; S.mood[kind] = 1; S.cheer[kind] = 1; S.hot = 0; S.mode = 'goal';
    S.cam.mode = 'net'; S.cam.sx = -sx; cut(); early(); sound('goal', 1); h.pose = 'arms'; [-4, 4].forEach(x => st.confetti(v3(x, .4, gz - sg(T) * 2.2), kind, 120, .5)); await wait(reduced ? 1 : .72); S.slow = 1; G.shake(1.6); await wait(.35); S.rec = false;
    sorrow(1 - T); const d = side(1 - T)[0]; d.act = null; d.stun = 0; d.pose = 'knees';
    // 場面を切りかえる：得点した選手がコーナーへ走り、仲間が追いかけてくる
    const at = v3(-sx * 9.6, 0, gz - sg(T) * 5.6), from = v3(-sx * 2.2, 0, gz - sg(T) * 8.6), go = at.clone().sub(from).normalize(), v = other(LISTS[kind], lastV[kind]); lastV[kind] = v; h.path = null; put(h, from, { auto: false, pose: v === 'plane' ? 'plane' : 'arms', face: 'move' }); h.vel.copy(go).multiplyScalar(6); const mates = L.filter(p => p !== h && !p.gk);
    mates.forEach((p, i) => { put(p, from.clone().addScaledVector(go, -2.4 - i * .75).add(v3(rnd(-2.2, 2.2), 0, rnd(-1.6, 1.6))), { auto: false, pose: i % 3 ? 'arms' : 'ready', face: 'move' }); p.vel.copy(go).multiplyScalar(5); run(p, [at.clone().addScaledVector(go, v === 'flip' ? -3.5 : -1.7).add(v3(rnd(-1.6, 1.6), 0, rnd(-1.4, 1.4)))], 5.4, { face: 'move', pose: i % 3 ? 'arms' : 'ready' }); }); L[0].auto = false; L[0].pose = 'cheer'; side(1 - T).forEach((p, i) => { if (dist(p.pos, at) < 6) put(p, W(T, (i % 5 - 2) * .2, .3 + (i % 3) * .08), { auto: false, sad: 1, pose: 'slump' }); });
    S.cam.at = at; S.cam.side = 0; S.cam.go = go; S.cam.who = h; S.cam.mode = 'hero'; cut(); if (v === 'plane') say(TITLES.plane, 'gold'); await run(h, [at], 6.6, { face: 'move' }); if (v !== 'plane') say(TITLES[v], 'gold');
    h.face = 'cam'; if (v === 'kneeslide') { h.vel.copy(go).multiplyScalar(4.6); h.stun = 1.4; h.drag = 2.6; act(h, 'kneeslide', 1.4); st.puff(h.pos, 16); sound('slide', .8); await wait(1.35); } else if (v === 'flip') { const D = 1.62; h.pose = 'arms'; h.face = h.pos.clone().addScaledVector(go, 20); S.cam.side = 1; await wait(.3); act(h, 'flip', D); await wait(D * FLIP[0]); st.puff(h.pos, 10); sound('kick', .5); await wait(D * (FLIP[1] - FLIP[0])); st.puff(h.pos, 16); sound('slide', .5); await wait(D * (1 - FLIP[1]) + .04); h.pose = 'arms'; h.face = 'cam'; } else if (v === 'punchair') { for (let i = 0; i < 2; i++) { jump(h, .6); act(h, 'punchair', .72); await wait(.76); } } else if (v === 'plane') { h.pose = 'cheer'; await wait(.4); } else { h.pose = v; await wait(1.5); }
    const how = other(groups, lastG); lastG = how; const c0 = h.pos.clone(); h.tgt.copy(c0); S.cam.at = c0; S.cam.mode = 'orbit'; S.cam.ang = Math.atan2(camera.position.x - c0.x, camera.position.z - c0.z); S.cam.far = how === 'line' ? 8.4 : 7; say(TITLES[how], 'gold'); sound('cheer', 1); st.confetti(v3(c0.x, 2.6, c0.z), kind, 200, 5); if (how !== 'link') h.pose = 'cheer'; await party([h, ...mates], c0, kind, h, how, 2.2); h.heavy = false; S.tight = 0;
  }
  /* もう一度見せる：とっておいた骨の行列を、そのまま描く */
  const FN = 190, BN = 22 * squads[0][0].f.bones.length * 16, rec = { m: null, t: new Float32Array(FN), b: new Float32Array(FN * 7) }; let recN = 0;
  function record() { if (!rec.m) rec.m = new Float32Array(FN * BN); const k = recN % FN, L = all(), bl = BN / 22; L.forEach((p, i) => { p.f.sk.update(); rec.m.set(p.f.sk.boneMatrices.subarray(0, bl), k * BN + i * bl); }); rec.t[k] = S.t; rec.b.set([...ball.position.toArray(), ...ball.quaternion.toArray()], k * 7); recN++; }
  async function replay(T) {
    const n = Math.min(recN, FN); if (n < 20) return; const idx = i => (recN - n + i) % FN, end = rec.t[idx(n - 1)], from = Math.max(rec.t[idx(0)], end - 2.4); if (end - from < .5) return; const L = all(), bl = BN / 22; S.play = { L, t: from, end, hit: 0, T, prev: null, at: 0, sk: L.map(p => p.f.sk) }; L.forEach((p, i) => { const sk = p.f.sk; sk.update = () => { const a = S.play; if (!a) return; const m = sk.boneMatrices, o0 = a.i0 * BN + i * bl, o1 = a.i1 * BN + i * bl; for (let q = 0; q < bl; q++) m[q] = lerp(rec.m[o0 + q], rec.m[o1 + q], a.f); if (sk.boneTexture) sk.boneTexture.needsUpdate = true; }; });
    S.play.idx = idx; S.play.n = n; S.cam.mode = 'replay'; S.cam.sx = Math.sign(rec.b[idx(n - 1) * 7]) || 1; S.cam.T = T; B.net = 0; B.vel.set(0, 0, sg(T) * 13); cut(); try { while (S.play && S.play.t < end) await wait(.02); await wait(.3); } finally { stopReplay(); }
  }
  function stopReplay() { if (!S.play) return; S.play.sk.forEach(sk => { delete sk.update; }); S.play = null; }
  function stepReplay(dt) { const a = S.play; a.t = Math.min(a.end, a.t + dt * .62); let i = a.at; while (i < a.n - 2 && rec.t[a.idx(i + 1)] <= a.t) i++; a.at = i; a.i0 = a.idx(i); a.i1 = a.idx(i + 1); const t0 = rec.t[a.i0], t1 = rec.t[a.i1]; a.f = clamp((a.t - t0) / Math.max(1e-4, t1 - t0), 0, 1); const p = rec.b.subarray(a.i0 * 7, a.i0 * 7 + 7), q = rec.b.subarray(a.i1 * 7, a.i1 * 7 + 7); ball.position.set(lerp(p[0], q[0], a.f), lerp(p[1], q[1], a.f), lerp(p[2], q[2], a.f)); ball.quaternion.set(p[3], p[4], p[5], p[6]); const G = goalOf(a.T), l = G.local(ball.position); if (!a.hit && l.z > G.depthAt(l.y) - .3) { a.hit = 1; G.hit(ball.position, B.vel, .62); sound('net', .8); } }

  /* ── 始まり・ハーフタイム・試合終了 ── */
  async function intro() { reset(); S.mode = 'intro'; S.carrier = null; mode('fixed'); ball.position.set(0, BALL_R, 0); [0, 1].forEach(T => side(T).forEach((p, i) => put(p, v3((i - 5) * 1.05, 0, T ? -1.5 : 1.5), { auto: false, pose: 'stand', face: v3((i - 5) * 1.05, 0, T ? 40 : 40) }))); S.cam.mode = 'intro'; S.cam.ang = 0; S.mood = [.7, .7]; cut(); S.cam.t0 = S.t; await wait(1.5); side(0).forEach(p => { p.pose = 'cheer'; p.f.sync = 0; }); await wait(.9); side(1).forEach(p => { p.pose = 'cheer'; p.f.sync = 1; }); await wait(1); }
  async function half() { reset(); sound('whistle2', 1); S.mode = 'half'; S.carrier = null; mode('free'); all().forEach(p => { p.auto = false; p.tgt.copy(p.pos); p.pose = p.T === 0 ? 'clap' : 'stand'; }); S.cam.mode = 'play'; await wait(1.6); }
  async function finale(win, step = () => {}) {   // win … 0・1、引き分けは null。勝ったチームが全員で喜び、最後は両チームが向かい合って礼をして、握手をする
    reset(); S.mode = 'end'; S.carrier = null; mode('fixed'); ball.position.set(0, BALL_R, 7.4); const both = win == null;
    if (!both) { const L = side(win), kind = S.kinds[win], cap = S.mvp && S.mvp.T === win ? S.mvp : L[9], at = v3(0, 0, 0); L.forEach((p, i) => { const a = i / 11 * TAU; put(p, v3(Math.sin(a) * 4.4, 0, Math.cos(a) * 4.4), { auto: false, pose: 'arms', face: at }); }); put(cap, at, { auto: false, pose: 'cheer', face: 'cam' }); side(1 - win).forEach((p, i) => put(p, v3((i - 5) * 1.25, 0, -8.4 - (i % 3) * .9), { auto: false, sad: 1, pose: ['slump', 'knees', 'headhold', 'slump'][i % 4], face: v3(0, 0, 20) })); S.mood = [.1, .1]; S.mood[kind] = 1; S.cam.at = at; S.cam.mode = 'win'; S.cam.ang = .5; cut(); sound('goal', .9); st.confetti(v3(-3, 2, 0), kind, 230, 5); st.confetti(v3(3, 2, 0), kind, 230, 5); step('win'); await party(L, at, kind, cap, 'toss', 3.4); all().forEach(p => { p.f.sync = 2; }); L.forEach(p => { p.pose = 'cheer'; p.auto = false; p.path = null; p.face = 'cam'; }); st.confetti(v3(0, 3, 0), kind, 230, 7); await wait(1.3); cap.heavy = false; }
    S.tight = 0; S.mood = [.75, .75]; [0, 1].forEach(T => side(T).forEach((p, i) => put(p, v3((i - 5) * 1.12 * (T ? -1 : 1), 0, T ? -.62 : .62), { auto: false, pose: 'stand', face: v3((i - 5) * 1.12 * (T ? -1 : 1), 0, T ? 30 : -30) }))); S.cam.mode = 'bow'; S.cam.at = v3(); cut(); step('bow'); await wait(.5); all().forEach(p => { p.pose = 'bow'; }); await wait(1.15); all().forEach(p => { p.pose = 'shake'; }); sound('cheer', .9); await wait(1.7); all().forEach((p, i) => { p.pose = 'clap'; }); if (both) [0, 1].forEach(k => st.confetti(v3(k ? 3 : -3, 2, 0), k, 200, 6)); await wait(.9); all().forEach(p => { p.face = 'cam'; p.pose = p.T === win || both ? 'cheer' : 'clap'; }); await wait(.4);
  }

  /* ── カメラ ── */
  function aimCam(real) {
    const c = S.cam, V = S.view, wide = c.mode === 'play' && S.wide != null ? S.wide : V.w / V.h > 1.28, b = ball.position, T = S.att, s = sg(T), P = c.tp, L = c.tl; let k = 3.2, f = 40;
    if (c.mode === 'play') { const T = S.att, lead = S.mode === 'kickoff' ? 0 : s * 2.4; if (wide) { P.set(b.x * .45 + 13.2, 8.2, clamp(b.z + lead * .6, -17, 17)); L.set(b.x * .62 - 1.2, .3, clamp(b.z + lead, -18.5, 18.5)); f = 36; } else { P.set(b.x * .72, 8.8, b.z + 10.4 + (T ? 2.2 : 0)); L.set(b.x * .8, .2, b.z - 1.6 + lead * .55); f = 42; } }
    else if (c.mode === 'shot' || c.mode === 'fk' || c.mode === 'pk') { const who = S.rec ? S.shooter : S.carrier, A = c.mode === 'shot' && who ? who.pos : S.spot, g = goalAt(c.T); _l.copy(g).sub(A).setY(0); const m = _l.length() || 1; _l.multiplyScalar(1 / m); const back = c.mode === 'pk' ? 6 : c.mode === 'fk' ? 5.6 : 5.4, sx = c.sx || 1; P.copy(A).addScaledVector(_l, -back); P.x += sx * (wide ? 2 : 1.35); P.y = 3; L.copy(A).lerp(g, .62); L.y = .95; if (B.mode === 'fly' && S.rec) { L.lerp(b, .3); P.addScaledVector(_l, 1.2); } f = wide ? 40 : 46; k = 5; }
    else if (c.mode === 'corner') { const g = W(c.T, 0, .84); _l.copy(S.spot).sub(g).setY(0).normalize(); P.copy(S.spot).addScaledVector(_l, 4.4); P.z -= sg(c.T) * .5; P.y = 2.9; L.copy(g); L.y = .8; if (B.mode === 'fly') L.lerp(b, .4); f = wide ? 40 : 48; k = 5; }
    else if (c.mode === 'net') { const s2 = b.z < 0 ? -1 : 1; P.set(b.x * .25 + c.sx * 2.3, 1.75, s2 * (HL + 4)); L.set(b.x * .85, 1, s2 * (HL - .6)); f = wide ? 50 : 62; k = 4; }
    else if (c.mode === 'hero') { const h = c.who; P.copy(c.at).addScaledVector(c.go, wide ? 4.6 : 5.2); if (c.side) { const q = c.go.x * Math.sign(c.at.z) > 0 ? -1 : 1, r = wide ? 4.9 : 5.6; P.set(c.at.x + c.go.x * r * .26 + c.go.z * q * -r * .96, 0, c.at.z + c.go.z * r * .26 - c.go.x * q * r * .96); } P.y = 1.55;   // 宙返りは、ななめ横から見せる
      L.copy(h.pos).lerp(c.at, .3); L.y = .95; f = wide ? 38 : 46; k = 6; }
    else if (c.mode === 'orbit' || c.mode === 'win') { c.ang += real * (c.mode === 'win' ? .3 : .22); const r = (c.mode === 'win' ? 8.6 : S.cam.far || 7) * (wide ? .86 : 1.18); P.set(clamp(c.at.x + Math.sin(c.ang) * r, -HW - 1.9, HW + 1.9), c.mode === 'win' ? 3 : 2.4, clamp(c.at.z + Math.cos(c.ang) * r, -HL - 2.3, HL + 2.3)); L.copy(c.at); L.y = c.mode === 'win' ? 1.5 : 1.35; f = 40; k = 4; }
    else if (c.mode === 'bow') { P.set(wide ? 9 : 10.4, 3.1, wide ? .9 : .5); L.set(0, .8, 0); f = 42; k = 1.4; }
    else if (c.mode === 'replay') { const s2 = sg(c.T); P.set(c.sx * 5.4, 2.7, s2 * (HL + 2.2)); L.copy(b); L.y = Math.max(.7, b.y); L.lerp(_w.set(0, .8, s2 * (HL - 3)), .35); f = wide ? 44 : 54; k = 7; }
    else if (c.mode === 'intro') { const u = clamp((S.t - c.t0) / 3.4, 0, 1), e = u * u * (3 - 2 * u); P.set(lerp(wide ? -9 : -7, wide ? 4 : 2, e), lerp(6.4, 1.9, e), lerp(17, wide ? 8.6 : 11, e)); L.set(lerp(-2, 0, e), lerp(2.6, 1.25, e), 0); f = 44; k = 9; }
    c.tf = f; if (c.cut) { c.pos.copy(P); c.look.copy(L); c.fov = f; c.cut = false; } else { const q = 1 - Math.exp(-real * k); c.pos.lerp(P, q); c.look.lerp(L, 1 - Math.exp(-real * k * 1.35)); c.fov += (f - c.fov) * q; }
    c.shake = Math.max(0, c.shake - real * 1.6); const sh = reduced ? 0 : c.shake * .14; camera.position.copy(c.pos).add(_w.set(rnd(-sh, sh), rnd(-sh, sh), rnd(-sh, sh))); camera.lookAt(c.look); camera.fov = c.fov; camera.aspect = V.w / V.h; camera.setViewOffset(V.w, V.h, -V.x, -V.y, W0, H0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
  const frustum = new THREE.Frustum(), sph = new THREE.Sphere(v3(), 1.15), pmx = new THREE.Matrix4();
  function detail() {   // 画面の外の選手は描かない。遠くの選手は、面をへらした形
    pmx.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pmx); const k = S.view.h / (2 * Math.tan(camera.fov * Math.PI / 360)), L = all(); let n = 0; const list = L.map(p => { sph.center.set(p.at.x, .8 + p.y, p.at.z); const d2 = (p.at.x - camera.position.x) ** 2 + (p.at.z - camera.position.z) ** 2, m = S.cam.mode, vis = S.play ? true : frustum.intersectsSphere(sph) && !(d2 < (m === 'net' ? 5.5 : 2) && ['net', 'shot', 'fk', 'pk', 'hero', 'orbit', 'corner'].includes(m));   // カメラのすぐ前の選手は描かない
      p.f.group.visible = vis; return { p, vis, px: 1.6 * k / camera.position.distanceTo(sph.center) }; }).sort((a, b) => b.px - a.px); list.forEach(o => { if (o.vis) o.p.f.lod(!S.play && n < (phone ? 6 : 12) && o.px > (o.p.f.lodNow === 0 ? 150 : 170) && ++n ? 0 : 1); });
  }
  let slowN = 0, okN = 0; function pace(ms) { if (ms > 27 && ms < 200) slowN++; else if (++okN > 6) { okN = 0; slowN = Math.max(0, slowN - 1); } if (slowN > 40 && ratio > .9) { slowN = 0; ratio = Math.max(.85, ratio * .82); renderer.setPixelRatio(ratio); renderer.setSize(W0, H0, false); if (ratio < 1.05) { sun.shadow.mapSize.set(1024, 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } } }
  function draw(ms, show = true) {   // show … false なら時間だけ進める（テストの早送り用）
    if (show) pace(ms); const real = Math.min(.05, ms / 1000), dt = real * S.slow; S.t += dt; if (jobs.length) { const go = jobs.filter(j => j.at <= S.t); if (go.length) { jobs = jobs.filter(j => j.at > S.t); go.forEach(j => j.res()); } }
    if (S.play) stepReplay(real); else if (dt > 0) { if (!['intro', 'half', 'end', 'kickoff', 'goal'].includes(S.mode)) brain(); const L = all(); L.forEach(p => movePlayer(p, dt)); spread(); L.forEach(p => drawPlayer(p, dt)); moveBall(dt); if (S.rec) { scene.updateMatrixWorld(); record(); } }
    [0, 1].forEach(k => { S.cheer[k] += (S.mood[k] - S.cheer[k]) * Math.min(1, real * 2); }); st.step(real, S.t, { cheer: S.cheer, hot: B.mode === 'fly' || S.play ? S.hot : 0 }); aimCam(real);
    const c = S.carrier || (S.mode === 'open' ? null : ['corner', 'fk', 'pk'].includes(S.mode) && !S.rec ? S.taker : null); ring.visible = !!c && !S.play; if (c) { ring.position.x = c.at.x; ring.position.z = c.at.z; ring.material.color.setHex(c.T ? 0xffffff : 0xffe14a); const q = 1 + Math.sin(S.t * 6) * .05; ring.scale.set(q, q, 1); }
    _w.copy(S.cam.look).setY(0); if (S.cam.mode === 'play') _w.copy(ball.position).setY(0); sun.target.position.copy(_w); sun.position.set(_w.x + 7, 20, _w.z + 8); if (show) { detail(); renderer.render(scene, camera); }
  }
  function size(w, h) { W0 = w; H0 = h; renderer.setSize(w, h, false); }
  const kinds = k => { if (S.kinds[0] !== k[0]) { S.kinds = [...k]; } st.kinds = S.kinds; [0, 1].forEach(T => side(T).forEach(p => { p.T = T; })); };
  function head(p, out) { _w.set(p.at.x, 1.95 + p.y, p.at.z).project(camera); out.x = (_w.x + 1) / 2 * W0; out.y = (1 - _w.y) / 2 * H0; out.ok = _w.z < 1; return out; }
  // PK 戦の1本
  async function penalty(T, end, g) { await shoot(T, end, g, 'pk'); S.slow = 1; const good = end === 'goal'; S.mood = [.1, .1]; S.mood[S.kinds[good ? T : 1 - T]] = 1; if (good) { S.taker.act = null; S.taker.pose = 'guts'; S.taker.face = 'cam'; S.taker.sad = 0; sound('cheer', .9); await wait(1.4); B.inGoal = false; } }
  return { renderer, scene, camera, S, st, squads, side, size, draw, kinds, board: st.board, setup, kickoff, live, settle, chance, play, celebrate, replay, stopReplay, intro, half, finale, penalty, reset() { stopReplay(); reset(); S.tight = 0; B.inGoal = false; all().forEach(p => { p.heavy = p.ghost = p.through = false; }); }, head, get mvp() { return S.mvp; }, set mvp(p) { S.mvp = p; }, W, U, get ratio() { return ratio; } };
}
