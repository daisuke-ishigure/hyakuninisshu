/* 百人一首 かるた駅伝の 3D：選手・たすきリレー・カメラ・光。レースの計算は js/karuta-ekiden-core.js、景色は js/karuta-ekiden-land.js、選手の形と動きは js/karuta-ekiden-figure.js。
   レースの位置 s はスタートからの通しの距離。景色は、あなたのいる区間だけを作り（world）、その区間の始まりを 0 とした位置（s − base）で描く。
   1チームに選手は2体。区間ごとに交代で走り、中継所の線の前後で、たすきをわたす。 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LEG_LEN, V0, TEAMS, SHOE, passOf, holdLeft, order, stops } from './karuta-ekiden-core.js?20270101-22';
import { makeRunner, makeMats, canvasTex, blinkStep, pose, makeFx, makeTape, tapeMat, dropSash, TALL } from './karuta-ekiden-figure.js?20270102-02';
import { makeGala } from './karuta-ekiden-gala.js?20270102-02';
import { buildLand, gateWords, ROAD, TO } from './karuta-ekiden-land.js?20270102-02';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const FOES = ['', '', 'sheep', 'deer', 'rabbit'];   // 1番のチームは、あなたが選ばなかったほう（パンダかライオン）
export const kindOf = (i, me) => (i === 0 ? me : i === 1 ? (me === 'lion' ? 'panda' : 'lion') : FOES[i]);
const LANE = [0, 1.25, -1.25, 2.4, -2.4];

export function createScene(canvas, { reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); let ratio = Math.min(2, window.devicePixelRatio || 1); renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.04; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xcfe4f2, 55, 210); { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose(); }
  const camera = new THREE.PerspectiveCamera(40, 1, .1, 900); makeMats();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false })); sky.renderOrder = -10; scene.add(sky);
  const hemi = new THREE.HemisphereLight(0xe6f2ff, 0x9a8f7c, .75), sun = new THREE.DirectionalLight(0xffefd2, 2.4), SUN = v3(-7, 11, -5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02; Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 44 }); scene.add(hemi, sun, sun.target); const RIM = new THREE.SpotLight(0xffd98a, 0, 34, .5, .6, 0); scene.add(RIM, RIM.target);   // RIM … 1位の演出で、選手を照らす

  /* ── 区間の景色を入れかえる ── k … このレースの何番目の区間か */
  let land = null, base = 0, course = { first: 0, legs: 1, half: 0 }, legK = -1;
  function world(k) {
    if (land && land.idx === course.first + k && legK === k) return; if (land) { scene.remove(land.group, land.back); land.dispose(); }
    legK = k; base = k * LEG_LEN; land = buildLand(course.first + k, { ends: gateWords(course.first, course.legs, k), last: k === course.legs - 1 || k + 1 === course.half }); scene.add(land.group, land.back); const S = land.S;
    if (sky.material.map) sky.material.map.dispose(); sky.material.map = canvasTex(16, 512, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); [[0, S.sky[0]], [.36, S.sky[1]], [.49, S.sky[2]], [.53, S.sky[3]], [1, S.sky[3]]].forEach(([p, c]) => q.addColorStop(p, c)); g.fillStyle = q; g.fillRect(0, 0, w, h); }); sky.material.needsUpdate = true;
    gala.clear(); S0.gala = S0.dark = 0; S0.cuts = 0; S0.cutAt = -99; staffs.forEach(f => scene.remove(f.root)); if (land.tape) { if (!staffs.length) staffs = [-1, 1].map(k => Object.assign(makeRunner({ id: 'staff', name: '', color: '#d6142f' }, 'sheep'), { side: k })); staffs.forEach(f => { f.root.rotation.order = 'YXZ'; f.off = f.P = null; f.act = ''; f.root.visible = true; scene.add(f.root); }); }
    scene.fog.color.set(S.fog[0]); scene.fog.near = S.fog[1]; scene.fog.far = S.fog[2]; sun.color.set(S.sun[0]); sun.intensity = S.sun[1]; SUN.set(...S.sun[2]); hemi.color.set(S.hemi[0]); hemi.groundColor.set(S.hemi[1]); hemi.intensity = S.hemi[2];
  }

  /* ── ゴール ── staffs … テープのはしを持つ羊（道の両わき）。S0 … cuts 何チームがテープを切ったか、cutAt その時刻、gala 1位の演出の残り秒、dark 空の暗さ（0〜1） */
  let staffs = []; const S0 = { cuts: 0, cutAt: -99, gala: 0, dark: 0 }, gala = makeGala(scene, (s, side, y, out) => land.at(LEG_LEN + s, side, y, out), { reduced }), NIGHT = new THREE.Color(0x141a3c), _fog = new THREE.Color();
  function stepGoal(race, dt, ms) {
    gala.step(dt); S0.gala = Math.max(0, S0.gala - dt); S0.dark += ((S0.gala > 0 ? 1 : 0) - S0.dark) * Math.min(1, dt * (S0.gala > 0 ? 3.2 : 1.1)); if (S0.dark < .004) S0.dark = 0;
    { const k = S0.dark, L = land.S; sky.material.color.setRGB(1 - .86 * k, 1 - .85 * k, 1 - .66 * k); scene.fog.color.copy(_fog.set(L.fog[0]).lerp(NIGHT, k * .93)); sun.intensity = L.sun[1] * (1 - .8 * k); hemi.intensity = L.hemi[2] * (1 - .62 * k); RIM.intensity = 5.5 * k; if (k) { const u = teams[0].s - base; land.at(u + 7, 5, 8, RIM.position); land.at(u, 0, .8, RIM.target.position); } }
    if (!land.tape) return; const line = base + LEG_LEN, left = teams.filter(t => !t.cut), gone = clock - S0.cutAt, coming = Math.min(99, ...left.map(t => line - t.at));
    const on = !S0.cuts || left.length > 0 && (coming < 1.5 || coming < 7 && gone > .35 || gone > (S0.cuts === 1 ? 2.8 : .7)); land.tape.visible = on; land.tape.material = tapeMat(!S0.cuts);
    if (on) { const p = land.tape.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(clock * 5 + x * 1.9) * .045 * (1 - (x / 3) ** 2)); } p.needsUpdate = true; }   // 風でゆれる
    staffs.forEach(f => { const c = camera.position; put(f, line - .02, f.side * 3.46, -f.side * Math.PI / 2); f.root.visible = Math.hypot(f.root.position.x - c.x, f.root.position.z - c.z) > 2.4; pose(f, on ? 'tape' : 'cheer', { look: on ? f.side * clamp((coming - 2) * .12, 0, .8) * (coming < 40 ? 1 : 0) : 0, sash: false }, clock, dt); blinkStep(f, ms); });
  }
  // 1位でゴールしたときの派手な演出。sec … 続ける秒数
  function celebrate(sec, on) { S0.gala = sec; gala.start(sec, on); }

  /* 正解の加速の光・紙ふぶき */
  const N = 260, pp = new Float32Array(N * 3).fill(-999), pc = new Float32Array(N * 3), pv = Array.from({ length: N }, () => ({ v: v3(), life: 0, g: 0 })), pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('color', new THREE.BufferAttribute(pc, 3));
  const dots = new THREE.Points(pg, new THREE.PointsMaterial({ size: .13, vertexColors: true, transparent: true, depthWrite: false, map: canvasTex(32, 32, g => { const q = g.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, '#fff'); q.addColorStop(.6, '#fff'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 32, 32); }) })); dots.frustumCulled = false; scene.add(dots); let pi = 0; const col = new THREE.Color();
  function puff(p, v, life, c, g = 0) { const k = pi++ % N; pp.set([p.x, p.y, p.z], k * 3); col.set(c); pc.set([col.r, col.g, col.b], k * 3); pv[k].v.copy(v); pv[k].life = life; pv[k].g = g; }
  function stepPuff(dt) { for (let k = 0; k < N; k++) { const q = pv[k]; if (q.life <= 0) continue; q.life -= dt; if (q.life <= 0) { pp[k * 3 + 1] = -999; continue; } q.v.y -= q.g * dt; pp[k * 3] += q.v.x * dt; pp[k * 3 + 1] += q.v.y * dt; pp[k * 3 + 2] += q.v.z * dt; } pg.attributes.position.needsUpdate = pg.attributes.color.needsUpdate = true; }
  const clearPuff = () => { for (let k = 0; k < N; k++) { pv[k].life = 0; pp[k * 3 + 1] = -999; } };

  /* ── 選手 ── */
  let teams = [], allies = [], clock = 0, W = 1, H = 1; const cam = { yaw: 2.5, el: .2, dist: 6, yawTo: 2.5, elTo: .2, distTo: 6, look: v3(), init: false, gap: 0, up: 0 }, S = { mode: 'intro', view: '', party: null, shot: null };
  // 一度作った選手は、次のレースでも使う（n … 同じチームの何体目か）
  const pool = new Map(); function runner(T, kind, n) { const k = `${T.id},${kind},${n}`; let f = pool.get(k); if (!f) { f = makeRunner(T, kind); f.root.rotation.order = 'YXZ'; pool.set(k, f); } Object.assign(f, { P: null, off: null, act: '', sadNow: 0, blinkEnd: 0, blinkAt: 0 }); f.eyes.visible = true; f.lids.visible = false; f.root.visible = true; scene.add(f.root); return f; }
  function setup(me, first, legs) {   // me … 'panda' か 'lion'
    setCare(false);     course = { first, legs, half: legs === 10 ? 5 : 0 }; legK = -1; teams.forEach(t => { dropShoe(t); if (t.tape) t.tape.dispose(); }); [...teams.flatMap(t => t.run), ...allies].forEach(f => scene.remove(f.root)); allies = [];
    teams = TEAMS.map((T, i) => { const kind = kindOf(i, me), run = [0, 1].map(n => runner(T, kind, n)); return { i, T, kind, run, lane: LANE[i], s: 0, at: 0, shoe: null, bare: false, acc: null, tape: null, cut: false }; }); cam.init = false; S.mode = 'intro'; S.view = ''; S.party = null; S.shot = null; clearPuff(); world(0);
  }
  const R = { call: 24, hand: 15, reach: 7, pass: 1.4, wear: 9, stop: 9 }, put = (f, s, lane, yaw = 0) => { const u = s - base; land.at(u, lane, 0, f.root.position); f.root.rotation.set(-land.grade(u) * Math.cos(yaw), land.turn(u) + yaw, 0); };
  // 次の走者の位置（中継所の線から）：前の走者が来るのに合わせて走り出し、たすきを受けとる所でちょうど前にいる
  const nextAt = (d, P) => { if (d < -4) return 0; if (d < P) { const u = (d + 4) / (P + 4); return (P + .82) * u * u * (2 - u); } return d + .82 * (1 - sm(P, P + 6, d)); };
  /* 靴がぬげる：足もとから靴が飛んで、道にころがる。立て直すと消える */
  function dropShoe(t) { if (t.shoe) { scene.remove(t.shoe.g); t.shoe = null; } t.bare = false; }
  function throwShoe(t, f, sash) { dropShoe(t); const g = new THREE.Group(); if (sash) { g.add(dropSash(f)); f.torso.getWorldPosition(g.position); g.position.y += .2; } else { f.shoeParts.forEach(o => { const c = o.clone(); c.visible = true; g.add(c); }); f.legs[0].foot.getWorldPosition(g.position); } g.rotation.copy(f.root.rotation); scene.add(g); const to = land.at(t.at - .35 - (sash ? 1.4 : .95) - base, t.lane - .06, sash ? .02 : .06), k = sash ? .7 : .55; t.shoe = { g, t: 0, k, to, v: to.clone().sub(g.position).divideScalar(k).setY((to.y - g.position.y) / k + 4.5 * k), sash, grade: land.grade(t.at - base) }; t.bare = !sash; }   // 少しうしろに落ちる。sash … 靴ではなく、たすき
  function stepShoe(t, dt) { const q = t.shoe; if (!q || q.t >= q.k) return; q.t += dt; if (q.t >= q.k) { q.g.position.copy(q.to); if (q.sash) q.g.rotation.set(-q.grade, q.g.rotation.y, 0); else q.g.rotation.set(0, q.g.rotation.y, 1.45); return; } q.v.y -= 9 * dt; q.g.position.addScaledVector(q.v, dt); if (q.sash) q.g.rotation.x = -1.3 * (1 - q.t / q.k) + Math.sin(q.t * 16) * .3; else q.g.rotation.x -= dt * 9; }
  /* 走っている姿。靴がぬげているあいだは、止まる → ふりむいて取りにもどる → しゃがんではく → 前を向く */
  function runner1(f, t, m, s, lane, c, dt) {
    if (m.fix >= 1) { put(f, s, lane); return pose(f, c.act || 'run', c, clock, dt); }
    const p = m.fix, yaw = Math.PI * (sm(SHOE.back - .06, SHOE.back + .06, p) + sm(SHOE.on, SHOE.up + .08, p)), Z = SHOE; put(f, s, lane, yaw); if (p > Z.on - .08 && t.bare) dropShoe(t);
    if (m.acc === 'tasuki') {   // たすき：取りにもどる → 拾う → 前を向く。受けとった走者（c.wear）は、拾ったら頭からかける。わたす前の走者は、手に持ったまま走る
      const got = p > .55, on = c.wear && p > .77; if (got && t.shoe) dropShoe(t); if (on) t.worn = true;
      return pose(f, p < Z.back ? 'run' : p < Z.stoop ? 'jog' : p < .62 ? 'pick' : p < Z.up && c.wear ? 'don' : 'wait', { ...c, bare: false, acc: p < Z.back ? 'tasuki' : null, sad: 0, tired: false, effort: 0, v: Math.abs(m.v), sash: on, hold: got && !on ? 0 : null }, clock, dt);
    }
    const o = { ...c, bare: t.bare, acc: null, sad: 0, tired: false, effort: 0, v: Math.abs(m.v) }; pose(f, p < Z.back ? 'run' : p < Z.stoop ? 'jog' : p < Z.up ? 'wear' : 'wait', p < Z.back ? { ...o, acc: 'shoe' } : o, clock, dt);
  }
  function runners(race, dt, ms) {
    if (care) { stepCare(dt, ms); return; }
    const L = LEG_LEN, my = race.teams[0].s; const top = order(race)[0];
    teams.forEach(t => {
      const m = race.teams[t.i], pos = m.s + (m.lag || 0) + m.v * (race.live ? race.frac || 0 : 0), fast = m.state === 'boost' && m.zone === 0 && m.fix >= 1, hurt = { acc: m.acc, bare: false, tired: m.state === 'miss', fast }, j = clamp(Math.round(pos / L), 0, race.legs), d = pos - j * L, line = j * L, mid = j > 0 && j === race.half, goal = j === race.legs || mid && !race.back, from = j === 0 || mid && race.back, P = goal ? R.pass : passOf(m), a = t.run[(j + 1) % 2], b = t.run[j % 2], live = race.t > 0 && m.state !== 'hold', eff = clamp((m.v / V0 - .94) / .45, 0, 1.2), slip = m.slip > 0 ? 1 : 0, hill = land.grade(clamp(pos - base, 0, L)), near = q => { const u = q - base; return u > -92 && u < TO - 6 && Math.abs(q - my) < 90; };
      t.hi = goal ? clamp((t.hi || 0) + (t.i === top ? 1 : -1) * dt * 5, 0, 1) : 0;   // ゴールで万歳するのは、1位のチームだけ（0〜1。競り合いで順位が入れかわっても、なめらかに上げ下げする）
      let as = null, bs = null; t.at = pos; t.held = m.state === 'hold';   // as・bs … 前の走者 a と、受けとる走者 b の位置（いないときは null）
      if (from) {   // スタート（全10区間の復路は、往路の差だけ間をあけて出る。待っているチームは線の所で立ち、番が近づくと構える）
        bs = pos; if (live) runner1(b, t, m, bs - .35, t.lane, { v: m.v, effort: eff, sad: slip, sash: true, hill, ...hurt }, dt); else put(b, bs - .35, t.lane), pose(b, S.mode === 'set' && (m.state !== 'hold' || holdLeft(race, t.i) < 2.4) ? 'set' : 'wait', { sash: true }, clock, dt); t.s = pos;
      } else {
        const inn = sm(-R.call, -R.call + 13, d), edge = (t.lane >= 0 ? 1 : -1) * (ROAD - .35);
        const fum = m.hand === 'slow' && d > -4 ? 1 : 0, trip = m.hand === 'trip' ? (goal ? 0 : sm(-9, -4, d) * (1 - sm(P + .5, P + 5, d))) : 0;   // fum … たすきがもたつく、trip … 転びそうになる
        if (d < P) { t.far = P; t.worn = false; } else t.far = Math.max(d, (t.far || P) + (m.fix < 1 ? dt * 4 : 0));   // far … わたし終えた走者が進んだ所（受けとった走者がたすきを取りにもどっても、いっしょにもどらない）
        if (d < P || (goal && !(d > P))) { as = pos; const h = !goal && d >= -R.hand; runner1(a, t, m, as - .35, t.lane, { act: !goal && d > -R.reach ? 'give' : 'run', v: m.v, effort: eff, sad: slip, sash: !h, hold: h ? 0 : null, hill, ...hurt, fumble: fum, trip, banzai: goal ? sm(-5.5, -3, d) * t.hi : 0 }, dt); }
        else if (d < 60 || goal) {   // わたし終えた走者：道のわきへよけて止まる（ゴールのあとは、1位なら喜び、ほかはひざに手をつく）
          const e = Math.min(1, (t.far - P) / 12), k = t.lane >= 0 ? 1 : -1, out = goal && !t.i ? 0 : e * Math.max(0, 3.8 - Math.abs(t.lane)); as = line + P + R.stop * (1 - (1 - e) * (1 - e)); put(a, as - .35, t.lane + k * out); t.pa = { s: as - .35, lane: t.lane + k * out, k }; pose(a, e < .9 ? 'jog' : goal && t.i === top && (S.party && !t.i || clock - t.cutAt < 5.5) ? 'cheer' : 'knees', { v: V0 * (1 - e), effort: 0, sash: goal, hill: 0, trip: e < .5 ? trip : 0, banzai: goal ? t.hi : 0 }, clock, dt);
        }
        if (!goal && d > -80) {
          const n = nextAt(d, P); bs = line + n; if (d < P) put(b, bs - .35 + (1 - inn) * (2 + t.i * .9), lerp(edge, t.lane + (d < P ? -.42 : -.42 * (1 - sm(0, 7, d - P))), inn), d < -4 ? Math.PI * (1 - sm(-7, -4, d)) : 0);
          if (d < -4) pose(b, inn > 0 && inn < 1 ? 'jog' : d > -R.call ? 'call' : 'wait', { v: 3, look: 0 }, clock, dt);
          else if (d < P) pose(b, 'jog', { v: 2 + (d + 4) * .45, effort: 0, reach: true, hill, fumble: fum, trip: trip * .35 }, clock, dt);
          else runner1(b, t, m, bs - .35, t.lane - .42 * (1 - sm(0, 7, d - P)), { v: m.v, effort: eff, sad: slip, wear: true, sash: t.worn || d > P + R.wear, hold: !t.worn && d <= P + R.wear ? 0 : null, hill, ...hurt, trip: m.fix < 1 ? 0 : trip * .8 }, dt);
        }
        t.s = d < P || goal ? as : bs;
      }
      a.root.visible = as != null && near(as); b.root.visible = bs != null && near(bs); blinkStep(a, ms); blinkStep(b, ms); t.on = near(t.s);
      t.next = d < P && bs != null && b.root.visible ? b : null; t.prev = d >= P && as != null && a.root.visible ? a : null;
      { const f = as != null && t.s === as ? a : b; if (!t.fx) t.fx = makeFx(t.T.color); if (t.fx.g.parent !== f.root) f.root.add(t.fx.g); t.fx.step(fast && live, clock, dt);
        if (fast && t.on && live && !reduced && Math.random() < dt * (t.i ? 12 : 40)) puff(land.at(t.s - .5 - base, t.lane + (Math.random() - .5) * .5, .06), v3((Math.random() - .5) * 1.6, .9 + Math.random(), .6), .6, '#e9e2d2', 1.5);   // けむり
        const fresh = m.acc !== t.acc; if (fresh) { if (stops(m.acc) && t.on) throwShoe(t, f, m.acc === 'tasuki'); else if (!m.acc) dropShoe(t); t.acc = m.acc; } stepShoe(t, dt);
        // 息があがったとき：白い息と汗
        if (t.on && !reduced && (m.state === 'miss' || m.acc) && Math.random() < dt * (t.i ? 5 : 12)) { const u = t.s - base, p = land.at(u + .1, t.lane, 1.12); if (m.state === 'miss' && Math.sin(clock * 9) > 0) puff(p, v3((Math.random() - .5) * .3, .35, m.v * .75), .55, '#ffffff', -.3); else { p.y += .3; puff(p, v3((Math.random() - .5) * 2.2, 1.6, m.v * .6), .5, '#7fd0f5', 6); } } }
      if (t.on && live && m.state === 'boost' && Math.random() < dt * (t.i ? 6 : m.zone === 0 ? 70 : 26) && !reduced) { const p = land.at(t.s - .5 - base, t.lane + (Math.random() - .5) * .7, .15 + Math.random() * 1.1); puff(p, v3(0, .25, 1.2), .5, t.i ? '#ffffff' : Math.random() < .5 ? '#ffd84a' : '#ff9ac0'); }
      // ゴールのテープ：切った走者の胸にかかってなびき、少しすると道に落ちる。あなたの前にゴールしたチームがいても、テープは張り直される
      if (goal && land.tape && d > .12 && !t.cut) { t.cut = true; t.cutAt = clock; const first = !S0.cuts++; S0.cutAt = clock; if (first && t.i && t.on) { gala.fountain(2.4); gala.popper(3, -4.2); gala.popper(3, 4.2); } if (t.on && d < 3) { t.tape = makeTape(first); a.root.add(t.tape.g); } }
      if (t.tape) { const fall = t.tape.age > 1.5; if (fall && t.tape.g.parent === a.root) scene.attach(t.tape.g); if (t.tape.age < 4) t.tape.step(dt, fall); }
    });
    if (S.party) allies.forEach((f, i) => { const q = [[1.15, -.25], [-1.15, -.25], [2.1, .15], [-2.1, .15]][i], k = Math.sign(q[0]), e = sm(R.pass + 6, R.pass + 11.5, race.teams[0].s - S.party.line); put(f, S.party.s + q[1], lerp(k * 5.6, q[0], e), -k * (Math.PI / 2 * (1 - e) + .22)); pose(f, e > .02 && e < .97 ? 'jog' : 'cheer', { v: 3 }, clock, dt);   // 道の両わきから、かけよる
      blinkStep(f, ms); });
  }
  /* ── 走り終えたランナーの介抱 ── たすきをわたしたあと、地図が出る前の短い場面（レースは止めておく）。道のわきで座りこんだ走者 a に、仲間が1人はタオルをかけて背中をさすり、1人は水を飲ませる。
     t … 始まってからの秒。下の CARE の時刻で進む：着く → 座りこむ → タオル → 水をわたす → 元気になる */
  const CARE = { arrive: 1.1, sit: 1.6, towel: 1.9, draped: 2.4, give: 3.0, drink: 3.3, fine: 4.6 }; let care = null, kit = null;
  function careKit() {   // タオル（手に持つ形と、肩にかかった形）と、水のボトル
    if (kit) return kit; const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .95, map: canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = '#4aa3e0'; [.06, .13, .84, .91].forEach(y => g.fillRect(0, h * y, w, h * .035)); }) });
    const wrap = new THREE.Mesh(new THREE.LatheGeometry([[.15, .49], [.25, .47], [.33, .41], [.375, .31], [.39, .18], [.4, .05]].map(([x, y]) => new THREE.Vector2(x, y)), 36, .5, Math.PI * 2 - 1), m), cloth = new THREE.Mesh(new THREE.PlaneGeometry(.72, .46, 8, 1), m), bottle = new THREE.Group(); wrap.scale.z = .86;
    const part = (r0, r1, h, y, c, o = {}) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 16), new THREE.MeshPhysicalMaterial({ color: c, roughness: .2, clearcoat: .6, ...o })); q.position.y = y; q.castShadow = true; bottle.add(q); }; part(.05, .05, .17, 0, '#58b7ee'); part(.051, .051, .07, 0, '#ffffff'); part(.022, .05, .04, .105, '#58b7ee'); part(.025, .025, .035, .14, '#f4f4f4');
    wrap.castShadow = cloth.castShadow = true; return kit = { wrap, cloth, bottle };
  }
  function setCare(on) {
    if (!on) { if (care) { care.help.forEach(f => scene.remove(f.root)); [kit.wrap, kit.cloth, kit.bottle].forEach(o => o.removeFromParent()); care = null; cam.init = false; } return; }
    const t = teams[0], a = t.prev, k = careKit(); if (!a || !t.pa) return; teams.forEach(dropShoe); clearPuff(); S.shot = null; const yaw = -.85, s = t.pa.s + 1.5, lane = t.pa.k * 3.3, F = [Math.sin(yaw) * t.pa.k, Math.cos(yaw)], Q = [Math.cos(yaw) * t.pa.k, -Math.sin(yaw)];   // F … 走者の前、Q … その左（どちらも [横, 道のり]）
    const spot = (q, f) => { const x = Q[0] * q + F[0] * f, z = Q[1] * q + F[1] * f; return { s: s + z, lane: lane + x, yaw: Math.atan2(-x, -z) }; };
    care = { t: 0, a, s, lane, yaw: yaw * t.pa.k, from: t.pa, k: t.pa.k, help: [2, 3].map(n => runner(t.T, t.kind, n)), at: [spot(.86, -.12), spot(-.9, .12)] }; scene.add(k.cloth, k.bottle); k.wrap.visible = false; a.torso.add(k.wrap);
  }
  const _h = v3(), _w = v3();
  function stepCare(dt, ms) {
    const c = care, t = c.t += dt, T = CARE, team = teams[0], { wrap, cloth, bottle } = kit, wp = (o, out) => o.getWorldPosition(out); teams.forEach(q => { q.on = false; q.next = null; q.run.forEach(f => { f.root.visible = false; }); });
    const a = c.a, go = sm(0, T.arrive, t); a.root.visible = true; team.prev = a; put(a, lerp(c.from.s, c.s, go), lerp(c.from.lane, c.lane, go), c.yaw * sm(.5, 1.5, t));
    pose(a, t < T.arrive ? 'jog' : t < T.sit ? 'knees' : t < T.drink ? 'sit' : t < T.fine ? 'drink' : 'fine', { v: 2, effort: 0, tired: t < T.arrive, trip: t < T.arrive ? .35 : 0, sash: false }, clock, dt); blinkStep(a, ms);
    c.help.forEach((f, i) => { const p = c.at[i], glad = sm(T.fine, T.fine + .5, t), e = sm(.1 + i * .25, 1.5 + i * .25, t), run = e < .96; put(f, p.s + (1 - e) * (i ? 3.4 : 1.2) + (p.s - c.s) * glad * .42, lerp(c.k * 5.2, p.lane, e) + (p.lane - c.lane) * glad * .42, run ? lerp(-c.k * Math.PI / 2, p.yaw, e) : lerp(p.yaw, c.yaw, glad * .65)); f.root.visible = true; pose(f, run ? 'jog' : glad > .2 ? 'cheer' : i && t < T.give + .2 ? 'offer' : 'tend', { v: 3, carry: true, sash: false, calm: t > T.fine - .3 }, clock, dt); blinkStep(f, ms); f.root.updateWorldMatrix(true, true); });
    a.root.updateWorldMatrix(true, true); const h = c.help[0], d = sm(T.towel, T.draped, t); cloth.visible = d < .8; wrap.visible = !cloth.visible; { const q = sm(.8, 1, d); wrap.scale.set(.9 + q * .1, 1, .78 + q * .08); }
    if (cloth.visible) { wp(h.arms[0].hand, _h).add(wp(h.arms[1].hand, _w)).multiplyScalar(.5); _h.y -= .16 * (1 - d); wp(a.torso, _w); _w.y += .34; cloth.position.copy(_h).lerp(_w, d); cloth.position.y += Math.sin(d * Math.PI) * .16; cloth.rotation.set(-.9 * d, h.root.rotation.y, 0, 'YXZ'); }
    wp(c.help[1].arms[0].hand, _h); wp(a.arms[0].hand, _w); const g = sm(T.give, T.drink, t), sip = sm(T.drink, T.drink + .25, t) * (1 - sm(T.fine - .2, T.fine, t)); bottle.position.copy(_h).lerp(_w, g); bottle.position.y += .05; if (sip) { wp(a.head, _h); const r = a.root.rotation.y; _h.x += Math.sin(r) * .46; _h.z += Math.cos(r) * .46; _h.y += .02; bottle.position.lerp(_h, sip); } bottle.visible = t < T.fine + .1; bottle.rotation.set(-1.9 * sip, a.root.rotation.y, 0, 'YXZ');
    if (!reduced && t > .2 && t < T.fine && Math.random() < dt * 9) { wp(a.head, _h); _h.y += .25; puff(_h, v3((Math.random() - .5) * 1.6, 1.3, (Math.random() - .5) * 1.6), .5, '#7fd0f5', 6); }   // 汗
    if (!reduced && t > T.fine && !c.glad) { c.glad = true; wp(a.head, _h); for (let i = 0; i < 26; i++) { const q = i / 26 * 6.28; puff(_h, v3(Math.cos(q) * 1.5, 1.5 + Math.random() * 1.4, Math.sin(q) * 1.5), .9, ['#ffd84a', '#ff9ac0', '#ffffff'][i % 3], 3.2); } }   // 元気がもどった
  }
  function careCam(rect) { const c = care, ar = rect.w / rect.h; cam.yaw = (2.3 - .3 * sm(0, 6, c.t)) * c.k; cam.el = .2; place(c.s - base, c.lane, ar < 1 ? .8 : .86, ar < 1 ? 5.6 : 4.4, ar < 1 ? 21 : 19, rect); }

  // ゴールのあと、チームのみんなが集まって喜ぶ
  function half() { teams.forEach(t => { dropShoe(t); if (t.tape) t.tape.dispose(); t.tape = null; t.cut = false; t.acc = null; }); allies.forEach(f => scene.remove(f.root)); allies = []; S.party = null; S.shot = null; S.mode = 'set'; clearPuff(); }   // 復路のスタートの前に、往路のゴールのようすを片づける
  function party() { const line = (land.idx - course.first + 1) * LEG_LEN; S.party = { line, s: line + R.pass + R.stop - .35 }; const t = teams[0]; allies = [2, 3, 4, 5].map(n => runner(t.T, t.kind, n)); t.lane = 0; view('gala'); }
  const me = () => land.at(teams[0].s - base, teams[0].lane, .7);
  // スーパーダッシュ：カメラの画角を広げて、スピード感を出す
  let rush = 0, rushTo = 0; const setRush = v => { rushTo = v; };
  function burst(n = 26) { if (reduced) return; for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; puff(me(), v3(Math.cos(a) * 2.2, 1.2 + Math.random() * 2.2, Math.sin(a) * 2.2 + 4), .7, ['#ffd84a', '#ff9ac0', '#ffffff'][i % 3], 5); } }
  function confetti(v = V0 * .8) { for (let i = 0; i < 120; i++) { const p = land.at(teams[0].s - base + (v ? 1 : -2.5) + Math.random() * 5, (Math.random() - .5) * 6, 3 + Math.random() * 2.4); puff(p, v3((Math.random() - .5) * .8, -.3, v), 3 + Math.random() * 1.5, ['#e2417a', '#ffd84a', '#1f6fd6', '#1f9150', '#fff'][i % 5], .35); } }

  /* ── カメラ ── yaw は、走る向きのうしろが 0、前からが π。先頭のときは前から、追うときはうしろから見る */
  const VIEWS = { intro: [2.62, .2, 6.6], set: [2.3, .12, 5.2], chase: [.36, .33, 6.6], lead: [2.72, .2, 5.4], hurt: [2.3, .4, 5.6], super: [2.28, .1, 4.7], relay: [2.05, .15, 5], after: [2.6, .2, 5.6], goal: [2.75, .17, 6], party: [2.85, .2, 7], gala: [2.95, .02, 9.2] }, focus = v3(), tmp = v3();
  // 視点をかえる。中継カメラ（shot）の間も、ふだんの視点（chase・lead）は裏で選んでおく。ほかの視点になったら、中継カメラをやめる
  function view(name, cut = false) { const v = VIEWS[name]; if (!v) return; if (S.shot && (cut || S.shot.kind !== 'finish' && name !== 'chase' && name !== 'lead')) endShot(); if (S.view !== name) { S.view = name; [cam.yawTo, cam.elTo, cam.distTo] = v; } if (cut) cam.init = false; }
  /* 中継カメラ：ときどき短い間だけ、ほかの所からうつす。テレビのように、ぱっと切りかえる。
     sky … 上空から近くのチーム全体、front … 走ってくる選手を正面から（うしろの集団も入る）、duel … せり合う相手（rival）と自分を、ななめ前から、finish … ゴールの線の先に置いたカメラ。テープと、それを持つ羊と、走ってくる選手を正面から（テープを切って少しすると、ふだんの視点にもどる） */
  function shot(kind, sec, rival = 0) { S.shot = { kind, sec, t: 0, rival, off: null, lane: 0, dist: 0 }; }
  function endShot() { S.shot = null; cam.init = false; }
  function frameShot(rect, dt) {
    const q = S.shot; if (q.kind === 'finish') { const ar = rect.w / rect.h, half = ar < 1 ? 26 : 20; q.t += dt; cam.yaw = 2.98; cam.el = .13; cam.gap = teams[0].s - teams[0].at; if (teams[0].cut && q.sec > 90) q.sec = q.t + (S0.cuts === 1 ? .42 : 1.1); place(LEG_LEN, 0, 1.12, clamp(3.95 / Math.tan(THREE.MathUtils.degToRad(half)) / ar, 8, 14), half, rect); if (q.t >= q.sec) endShot(); return; }
    const m = teams[0], ar = rect.w / rect.h, first = q.off == null, u = reduced ? .5 : Math.min(1, q.t / q.sec), k = first ? 1 : 1 - Math.exp(-dt * 3); q.t += dt;
    const gap = m.s - m.at; cam.gap += (gap - cam.gap) * Math.min(1, dt * 5); const my = m.at + cam.gap, near = teams.filter(t => t.i && t.on); let off, lane, dist, yaw, el, half;
    if (q.kind === 'sky') { const ds = near.map(t => t.s - my).filter(d => Math.abs(d) < 26), a = Math.min(0, ...ds), b = Math.max(0, ...ds); off = (a + b) / 2; lane = 0; dist = clamp(10 + (b - a) * .95, 13, 34) * (1.1 - u * .15); yaw = .5 - u * .3; el = .95; half = 22; }
    else { const r = q.rival ? teams[q.rival] : null, d = r && r.on && Math.abs(r.s - my) < 7 ? r.s - my : 0, rl = d || r && r.on ? r.lane : m.lane; lane = (m.lane + rl) / 2; if (q.kind === 'duel') { off = d / 2; dist = 5 + Math.abs(d) * .9; yaw = 2.35 + u * .4; el = .3; half = 22; } else { off = Math.max(0, d); dist = 9.4 - u * 1.2; yaw = 3.02; el = .13; half = 17; } }
    q.off = first ? off : q.off + (off - q.off) * k; q.lane = first ? lane : q.lane + (lane - q.lane) * k; q.dist = first ? dist : q.dist + (dist - q.dist) * k;
    cam.yaw = yaw; cam.el = el; place(my + q.off - base, q.lane, .86, q.dist * (ar < 1 ? 1.2 : 1), half + (ar < 1 ? 3 : 0), rect); if (q.t >= q.sec) endShot();
  }
  function frameCam(rect, dt) {
    const m = teams[0]; if (!m) return; if (care) { careCam(rect); return; } { const r = S.shot && S.shot.kind === 'sky' ? 20 : 10, c = sun.shadow.camera; if (c.right !== r) { Object.assign(c, { left: -r, right: r, top: r, bottom: -r }); c.updateProjectionMatrix(); } }   // 上空からのときは、影の範囲も広げる
    if (S.shot) return frameShot(rect, dt); const ar = rect.w / rect.h, k = 1 - Math.exp(-dt * 2.6); if (!cam.init) { cam.yaw = cam.yawTo; cam.el = cam.elTo; cam.dist = cam.distTo; }
    cam.yaw += (cam.yawTo - cam.yaw) * k; cam.el += (cam.elTo - cam.el) * k; cam.dist += (cam.distTo - cam.dist) * k; { const up = S.view === 'chase' ? .55 : S.view === 'gala' ? 1.5 : 0; cam.up = cam.init ? cam.up + (up - cam.up) * k : up; }   // 追うときは少し上を見て、空と景色を入れる
    // 走者についていく点。たすきをわたして走者がかわるときの位置の差（gap）だけを、なめらかにつなぐ
    const back = Math.cos(cam.yaw), gap = m.s - m.at; cam.gap = cam.init ? cam.gap + (gap - cam.gap) * Math.min(1, dt * 5) : gap; const s = m.at + cam.gap - base; cam.init = true; place(s, m.lane * .8, .86 + cam.up, cam.dist * (ar < 1 ? 1.12 : 1), (ar < 1 ? 25 : 22) + rush * 11, rect, back * (ar < 1 ? .55 : 1.5) + (S.view === 'relay' ? .45 : 0));
  }
  // カメラを置く：道のりが s の所から dist はなれて見る。half … 画角の半分（度）、fwd … 見る点を前へずらす長さ
  function place(s, lane, high, dist, half, rect, fwd = 0) {
    const back = Math.cos(cam.yaw); land.at(s + fwd, lane, high, focus); cam.look.copy(focus); if (rush > .5 && !reduced && !S.shot) { cam.look.y += Math.sin(clock * 47) * .012; cam.look.x += Math.sin(clock * 39) * .012; }
    const a = land.turn(s) + cam.yaw; tmp.set(-Math.sin(a), 0, -Math.cos(a)); camera.position.copy(cam.look).addScaledVector(tmp, Math.cos(cam.el) * dist);
    const sc = s - back * Math.cos(cam.el) * dist; camera.position.y = Math.max(lerp(cam.look.y, land.Y(sc) + .86, .75) + Math.sin(cam.el) * dist, land.Y(sc) + .7);   // 坂では、カメラのいる所の道の高さに合わせる
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(half)) * H / rect.h)); camera.aspect = W / H; camera.setViewOffset(W, H, W / 2 - (rect.x + rect.w / 2), H / 2 - (rect.y + rect.h / 2), W, H); camera.updateProjectionMatrix(); camera.lookAt(cam.look); camera.updateMatrixWorld();
    sky.position.copy(camera.position); land.back.position.set(camera.position.x, cam.look.y, camera.position.z); sun.target.position.copy(cam.look); sun.position.copy(cam.look).add(SUN);
  }
  // 頭の上の名札の位置（画面の px）。うしろや遠すぎるときは null
  function tag(i) { const t = teams[i]; if (!t.on) return null; land.at(t.s - .35 - base, t.lane, TALL[t.kind] || 1.78, tmp); const far = tmp.distanceTo(camera.position); tmp.project(camera); if (tmp.z > 1 || far > 40) return null; return { x: (tmp.x + 1) / 2 * W, y: (1 - tmp.y) / 2 * H, far }; }

  // カメラに近すぎる相手と、アップの場面（スーパーダッシュ・アクシデント）で自分の手前に重なる相手は、描かない
  const _me = v3(), _ln = v3();
  function hideNear() {
    if (care) return;
    const c = camera.position, close = !S.shot && (S.view === 'super' || S.view === 'hurt'); land.at(teams[0].s - .35 - base, teams[0].lane, .9, _me); _ln.copy(_me).sub(c); const len = _ln.length(); _ln.divideScalar(len);
    teams.forEach(t => { if (t.i) t.run.forEach(f => { if (!f.root.visible) return; tmp.copy(f.root.position); tmp.y += .9; tmp.sub(c); const d = tmp.length(), along = tmp.dot(_ln), off = Math.sqrt(Math.max(0, d * d - along * along)); if (d < (S.shot && S.shot.kind !== 'sky' ? 4.2 : 2.7) || (close || t.held && !S.shot && S.view === 'chase') && along < len - .3 && off < .95) { f.root.visible = false; if (close && t.i) t.on = false; } }); });
  }
  // 沿道の応援：画面に入っている動物を1ぴき選び、頭の上の位置を返す
  function fan(rect, taken) {
    const my = teams[0].s - base, back = Math.cos(cam.yaw), list = []; for (const q of land.fans) { const d = q[0] - my; if (back > 0 ? d < 5 || d > 15 : d < -9 || d > 3) continue; land.at(q[0], q[1], 1.62, tmp); const p = project(); if (p && p.far > 3.5 && p.far < 20 && p.x > rect.x + 40 && p.x < rect.x + rect.w - 40 && p.y > rect.y + 70 && p.y < rect.y + rect.h - 30 && !taken.some(o => Math.abs(o.x - p.x) < 90 && Math.abs(o.y - p.y) < 40)) list.push(q); }
    if (!list.length) return null; const q = list[Math.floor(Math.random() * list.length)]; return land.at(q[0], q[1], 1.62);
  }
  const at3 = v => { tmp.copy(v); return project(); };
  // 吹き出しの位置：who … 'next' 待っている次の走者、'prev' わたし終えた走者、'a0'〜'a3' 優勝して集まった仲間、'h0'・'h1' 介抱する仲間
  function tagOf(who) { const t = teams[0], f = who[0] === 'a' ? allies[+who[1]] : who[0] === 'h' ? care && care.help[+who[1]] : t && t[who]; if (!f) return null; tmp.copy(f.root.position); tmp.y += (TALL[t.kind] || 1.78) + (S.party ? .25 : 0) - (care && care.t > CARE.arrive ? .45 : 0); return project(); }
  function project() { const far = tmp.distanceTo(camera.position); tmp.project(camera); return tmp.z > 1 || far > 40 ? null : { x: (tmp.x + 1) / 2 * W, y: (1 - tmp.y) / 2 * H, far }; }

  let slow = 0, seen = 0, level = 0;   // 重い端末では、絵の細かさと影を少しずつ落とす
  function pace(ms, force) { seen++; if (!force && (seen < 50 || ms > 200)) return; slow = Math.max(0, slow + (ms > 25 ? 1 : -.6)); if ((force || slow > 45) && level < 4) { level++; slow = 0; seen = 0; if (level === 2) { sun.castShadow = false; } else { ratio = Math.max(.8, ratio * .8); renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); } } }
  return {
    setup, half, world(k) { setCare(false); world(k); clearPuff(); seen = 0; }, care: setCare, view, shot, get shooting() { return S.shot && S.shot.kind; }, burst, confetti, party, celebrate, rush: setRush, tag, tagOf, fan, at3, camera, get teams() { return teams; }, get land() { return land; }, set mode(m) { S.mode = m; }, get level() { return level; }, lower() { pace(0, true); }, gl: renderer.getContext(), get info() { return { ...renderer.info.render, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }; },
    size(w, h) { W = w; H = h; renderer.setSize(w, h, false); },
    draw(dt, race, rect, ms, real) {
      clock += dt; rush += (rushTo - rush) * Math.min(1, dt * 5); runners(race, dt, ms); stepGoal(race, dt, ms); stepPuff(dt); const my = teams[0].s - base, front = Math.cos(cam.yaw) < 0; land.crowd.forEach(g => { const { half, s } = g.userData, d = s - my; g.visible = Math.abs(d) < (S.shot ? 60 : 34) || (front ? d < 0 && d > -85 : d > 0 && d < 85); g.position.y = reduced ? 0 : Math.max(0, Math.sin(clock * 7 + half * Math.PI + s)) * .09; });
      pace(real); frameCam(rect, dt); hideNear();   // pace は画面の大きさを変えることがあり、絵が消えるので、描く前に呼ぶ
      renderer.render(scene, camera);
    },
  };
}
