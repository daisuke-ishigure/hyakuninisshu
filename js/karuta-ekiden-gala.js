/* 百人一首 かるた駅伝：1位でゴールしたときの派手な演出（3D）。空が暗くなり、花火・金の噴水・紙テープが上がる。
   位置は、ゴールの線を 0 とした道のり（うしろが −）と、道のまん中からの横のずれで決める。toWorld(s, 横, 高さ, out) が 3D の位置に直す。 */
import * as THREE from 'three';
const MAX = 5200, STRIPS = 160, PAL = [[0xffd24a, 0xfff0b0, 0xffffff], [0xff5a78, 0xff2a48, 0xffc8c8], [0x5ab0ff, 0x3a6cff, 0xc0dcff], [0x5aff90, 0x30c860, 0xc0ffd4], [0xff80f0, 0xff3ac8, 0xffd0f4], [0xff9038, 0xff5018, 0xffcc90]];
const rnd = (a, b) => a + Math.random() * (b - a), v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export function makeGala(scene, toWorld, { reduced = false } = {}) {
  const pos = new Float32Array(MAX * 3).fill(-999), col = new Float32Array(MAX * 3), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g2 = cv.getContext('2d'), gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, '#fff'); gr.addColorStop(.25, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: .62, map: new THREE.CanvasTexture(cv), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false })); pts.frustumCulled = false; pts.renderOrder = 5; pts.visible = false; scene.add(pts);
  // 紙テープ：細長い板が、くるくる回りながら落ちる
  const sm = new THREE.InstancedMesh(new THREE.PlaneGeometry(.06, .3), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), STRIPS); sm.frustumCulled = false; sm.visible = false; scene.add(sm); const strips = []; { const c = new THREE.Color(); for (let i = 0; i < STRIPS; i++) { sm.setColorAt(i, c.set(['#ff4d84', '#ffd84a', '#4aa3ff', '#4fd37e', '#ffffff', '#ff9a3c'][i % 6])); strips.push({ p: v3(0, -99, 0), v: v3(), r: rnd(0, 6), w: rnd(4, 11), life: 0 }); } }
  let P = [], rockets = [], jets = [], queue = [], used = 0, si = 0; const tmp = new THREE.Color(), a = v3(), b = v3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), ONE = v3(1, 1, 1);
  const add = (p, vx, vy, vz, c, decay, drag, grav) => { if (P.length >= MAX) return; tmp.set(c); P.push({ x: p.x, y: p.y, z: p.z, vx, vy, vz, r: tmp.r, g: tmp.g, b: tmp.b, life: 1, decay, drag, grav }); };
  function shell(s = rnd(-42, -26), side = rnd(-15, 15), y = rnd(11, 21), size = rnd(.8, 1.35), snd = null) { rockets.push({ from: toWorld(s, side * .8, 1, v3()), to: toWorld(s, side, y, v3()), t: 0, T: rnd(.45, .65), size, last: toWorld(s, side * .8, 1, v3()), snd }); }
  function burst(p, size) {
    const pal = PAL[Math.floor(Math.random() * PAL.length)], n = Math.round((reduced ? 70 : 250) * size), R = 10.5 * size;
    for (let i = 0; i < n; i++) { const u = Math.random() * 2 - 1, h = Math.random() * 6.283, q = Math.sqrt(1 - u * u), k = R * rnd(.72, 1); add(p, q * Math.cos(h) * k, u * k, q * Math.sin(h) * k, pal[i % 3], rnd(.42, .7), 1.5, 2); }
    for (let i = 0; i < 26; i++) { const h = i / 26 * 6.283; add(p, Math.cos(h) * R * 1.25, Math.sin(h) * R * .5, Math.sin(h) * R * 1.1, 0xffffff, .8, 1.3, 1.6); }
  }
  function popper(s, side, n = 40) { for (let i = 0; i < n; i++) { const q = strips[si++ % STRIPS]; toWorld(s, side, 1, q.p); toWorld(s + rnd(-1, 4), -side * rnd(.05, .9), rnd(6, 11), b); q.v.copy(b).sub(q.p).multiplyScalar(rnd(.9, 1.35)); q.life = rnd(4, 6.5); } }
  const api = {
    get busy() { return P.length + rockets.length + jets.length + queue.length > 0; },
    fountain(sec) { [[.4, -4.1], [.4, 4.1], [7.5, -4.3], [7.5, 4.3]].forEach(([s, side]) => jets.push({ s, side, t: sec, n: 0 })); },   // 道の両わきから上がる、金の噴水
    popper, shell,
    // 1位の演出をまとめて始める。sec … 続ける秒数、on.boom・on.pop … 音を鳴らす所
    start(sec, on = {}) { api.fountain(reduced ? 1.5 : sec); [[.05, -4.2], [.05, 4.2], [1.6, -4.2], [1.9, 4.2], [3.6, -4.2], [3.9, 4.2]].forEach(([t, side]) => { if (t < sec) queue.push({ t, run: () => { popper(3, side); popper(8, side, 24); if (on.pop) on.pop(); } }); });
      if (reduced) { queue.push({ t: .4, run: () => shell() }, { t: 1.8, run: () => shell() }); return; }
      let t = .15, i = 0; for (; t < sec; i++) { const end = t > sec - 2, big = i % 5 === 0; queue.push({ t, run: () => shell(rnd(-42, -26), (big ? rnd(-4, 4) : rnd(3, 15) * (Math.random() < .5 ? -1 : 1)), big ? rnd(14, 19) : rnd(9, 21), big ? 1.7 : rnd(.75, 1.2), on.boom) }); t += end ? .14 : rnd(.24, .42); } },
    clear() { P = []; rockets = []; jets = []; queue = []; strips.forEach(q => { q.life = 0; q.p.y = -99; }); api.step(0); },
    step(dt) {
      queue = queue.filter(q => { if ((q.t -= dt) > 0) return true; q.run(); return false; });
      jets = jets.filter(j => { j.t -= dt; j.n += dt * 95; toWorld(j.s, j.side, .15, a); while (j.n > 1) { j.n--; add(a, rnd(-.75, .75), rnd(7.5, 11), rnd(-.75, .75), Math.random() < .3 ? 0xffffff : 0xffc040, rnd(.75, 1.2), .55, 9); } return j.t > 0; });
      rockets = rockets.filter(r => { r.t += dt; const k = Math.min(1, r.t / r.T); a.copy(r.from).lerp(r.to, 1 - (1 - k) * (1 - k)); for (let i = 0; i < 3; i++) { b.copy(r.last).lerp(a, i / 3); add(b, rnd(-.3, .3), rnd(-.6, 0), rnd(-.3, .3), 0xffd890, 2.4, 2, .6); } r.last.copy(a); if (k < 1) return true; burst(r.to, r.size); if (r.snd) r.snd(); return false; });
      P = P.filter(p => { p.life -= p.decay * dt; if (p.life <= 0) return false; const e = Math.exp(-dt * p.drag); p.vx *= e; p.vy = p.vy * e - p.grav * dt; p.vz *= e; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; return true; });
      const n = P.length; if (n || used) { for (let i = 0; i < n; i++) { const p = P[i], k = Math.min(1, p.life * 1.5) * rnd(.75, 1); pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; col[i * 3] = p.r * k; col[i * 3 + 1] = p.g * k; col[i * 3 + 2] = p.b * k; } for (let i = n; i < used; i++) pos[i * 3 + 1] = -999; used = n; geo.setDrawRange(0, n); geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true; } pts.visible = n > 0;
      let on = false; strips.forEach((q, i) => { if (q.life > 0) { on = true; q.life -= dt; q.v.multiplyScalar(Math.exp(-dt * 1.7)); q.v.y -= 2.6 * dt; q.p.addScaledVector(q.v, dt); q.r += q.w * dt; if (q.life <= 0) q.p.y = -99; } M.compose(q.p, Q.setFromEuler(E.set(q.r, q.r * .6, q.r * .35)), ONE); sm.setMatrixAt(i, M); }); sm.visible = on; if (on) sm.instanceMatrix.needsUpdate = true;
    },
  };
  return api;
}
