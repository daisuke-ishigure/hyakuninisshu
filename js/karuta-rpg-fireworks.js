/* 百人一首 3D RPG の花火。かるたベースボールのホームランの花火（js/hyakunin-baseball.js の skyShell・skyBurst・skyFinale）と同じもの。
   1発ごとに：打ち上げの光の筋 → 閃光（まわりも一瞬明るくなる。画面全体が白く光らないように、ベースボールより弱くする）→ 色の粒がまるく広がる＋白いきらめきの輪。
   球場より近い空に上げるので、大きさは S 倍。上げる場所は、そのときのカメラに映る夜空に合わせる */
import * as THREE from 'three';
const MAX = 7000, S = .3, Z = -36, LOW = 9.5, PAL = [[0xf0c040, 0xffe080, 0xffffff], [0xff6080, 0xff2840, 0xffc0c0], [0x60aaff, 0x3060ff, 0xb0d0ff], [0x50ff80, 0x28b050, 0xb0ffcc], [0xff80f0, 0xff28c0, 0xffc0f0], [0xff8830, 0xff4010, 0xffbb80]];
const rnd = (a, b) => a + Math.random() * (b - a), V = (x, y, z) => new THREE.Vector3(x, y, z), RAD = Math.PI / 180;
export function makeFireworks(scene, view) {   // view() … { eye, look, fov, aspect }
  const pos = new Float32Array(MAX * 3).fill(-999), col = new Float32Array(MAX * 3), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c2 = cv.getContext('2d'), gr = c2.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c2.fillStyle = gr; c2.fillRect(0, 0, 64, 64); const dot = new THREE.CanvasTexture(cv);
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 3.4 * S, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, sizeAttenuation: true })); pts.frustumCulled = false; pts.renderOrder = 5; pts.visible = false; scene.add(pts);
  const light = new THREE.PointLight(0xffffff, 0, 0, 0); light.position.set(0, 18, Z); light.visible = false; scene.add(light);
  let P = [], rockets = [], flashes = [], queue = [], used = 0; const tmp = new THREE.Color();
  const add = (x, y, z, vx, vy, vz, color, decay, drag = 1.1, g = 5) => { if (P.length >= MAX) return; tmp.set(color); P.push({ x, y, z, vx, vy, vz, r: tmp.r, g: tmp.g, b: tmp.b, life: 1, decay, drag, grav: g * S }); };
  // 1発。xr（0〜1、左右）・yr（0〜1、上ほど小さい）
  function shell(xr = rnd(.12, .88), yr = rnd(.1, .7), scale = rnd(1.8, 3.2), snd = null) {
    const { eye, look, fov, aspect } = view(), vh = fov * RAD / 2, hh = Math.atan(Math.tan(vh) * aspect), z = Z - rnd(0, 6), d = eye.z - z, dz = Math.max(.1, eye.z - look.z), low = Math.atan2(LOW - eye.y, d), top = Math.max(low + 12 * RAD, Math.min(62 * RAD, Math.atan2(look.y - eye.y, dz) + vh * .8));
    const el = top - yr * (top - low), slant = d / Math.cos(el), half = Math.min(slant * Math.tan(hh) * .8, 30), cx = eye.x + Math.max(-1, Math.min(1, (look.x - eye.x) / dz)) * d, to = V(cx + (xr - .5) * 2 * half, eye.y + d * Math.tan(el), z), from = V(to.x + rnd(-2, 2), 3, z - 2);
    rockets.push({ from, to, t: 0, T: .55 * Math.min(1.6, Math.max(1, to.y / 18)), scale: scale * Math.max(1, slant / 50), last: from.clone(), snd });
  }
  function burst(c, scale) {
    const pal = PAL[Math.floor(Math.random() * PAL.length)], n = Math.floor(220 + scale * 90), sp0 = (24 + scale * 9) * S;
    for (let i = 0; i < n; i++) { const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, q = Math.sqrt(1 - u * u), sp = (.55 + Math.random() * .45) * sp0; add(c.x, c.y, c.z, q * Math.cos(th) * sp, u * sp, q * Math.sin(th) * sp, pal[i % pal.length], .38 + Math.random() * .3); }
    const ring = Math.floor(26 + scale * 8); for (let i = 0; i < ring; i++) { const a = i / ring * Math.PI * 2, sp = sp0 * (1.15 + Math.random() * .3); add(c.x, c.y, c.z, Math.cos(a) * sp, Math.sin(a) * sp, rnd(-.6, .6), 0xffffff, .75 + Math.random() * .3, 1.4, 3); }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: pal[0], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); s.position.copy(c); s.scale.setScalar(Math.min(17, 36 * S * scale)); scene.add(s); flashes.push({ s, t: 0 }); light.position.copy(c); light.color.setHex(pal[0]); light.intensity = 2.2;
  }
  // 連発（ベースボールと同じ並び・間隔）。縦長の画面では、上のほうにも足す
  function finale() {
    const L = [[.5, .5, 0], [.25, .35, .35], [.75, .35, .65], [.15, .6, .95], [.85, .6, 1.2], [.5, .22, 1.5], [.35, .65, 1.75], [.65, .65, 2]]; if (view().aspect < 1) L.push([.3, .08, .5], [.7, .1, 1.1], [.5, .02, 1.65], [.2, .18, 2.15], [.8, .15, 2.3], [.5, .85, 2.45]);
    L.forEach(([x, y, t]) => queue.push({ t, x, y }));
  }
  function step(dt) {
    queue = queue.filter(q => { if ((q.t -= dt) > 0) return true; shell(q.x, q.y); return false; });
    if (!P.length && !rockets.length && !flashes.length && !used) { pts.visible = false; return; } pts.visible = true;
    rockets = rockets.filter(r => { r.t += dt; const k = Math.min(1, r.t / r.T), e = 1 - (1 - k) * (1 - k), now = r.from.clone().lerp(r.to, e); for (let i = 0; i < 3; i++) { const q = r.last.clone().lerp(now, i / 3); add(q.x, q.y, q.z, rnd(-.2, .2), rnd(-.45, 0), rnd(-.2, .2), 0xffd890, 2.2 + Math.random(), 2, 2); } r.last.copy(now); if (k < 1) return true; burst(r.to, r.scale); if (r.snd) r.snd(); return false; });
    P = P.filter(p => { p.life -= p.decay * dt; if (p.life <= 0) return false; const e = Math.exp(-dt * p.drag); p.vx *= e; p.vy = p.vy * e - p.grav * dt; p.vz *= e; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; return true; });
    flashes = flashes.filter(f => { f.t += dt; f.s.material.opacity = Math.max(0, 1 - f.t / .28) * .6 / Math.max(1, flashes.length); if (f.t < .28) return true; scene.remove(f.s); f.s.material.dispose(); return false; }); light.intensity = Math.max(0, light.intensity - dt * 7);
    const n = P.length; for (let i = 0; i < n; i++) { const p = P[i], a = p.life * p.life * (.75 + Math.random() * .25); pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; col[i * 3] = p.r * a; col[i * 3 + 1] = p.g * a; col[i * 3 + 2] = p.b * a; }
    for (let i = n; i < used; i++) { pos[i * 3 + 1] = -999; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; } used = n; geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
  }
  return { shell, finale, step, light, clear() { queue = []; } };
}
