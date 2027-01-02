/* 百人一首パズルの 3D 演出（three.js）。盤の後ろの池の景色と、完成したときに舞いならぶ5枚の短冊。
   景色は歌の部立てで変わる：春＝桜、夏＝蛍、秋＝紅葉、冬＝雪、恋・雑・旅・別れ＝月夜の桜。完成した歌の数だけ、池に灯籠がともる。
   ゲームには影響しない：読み込めない・WebGL が使えないときは、karuta-puzzle.js が平面の演出に切りかえる。 */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
// 枝先をつつむ、丸い雲のような散らばり
const puff = e => { const a = Math.random() * 6.283, u = Math.random() * 2 - 1, r = .55 + .45 * Math.random() ** .5, q = Math.sqrt(1 - u * u) * r; return [e.x + Math.cos(a) * q * 1.25, e.y + u * r * .75, e.z + Math.sin(a) * q]; };
const SEASON = {
  spring: { sky: ['#8fbfe0', '#fbe3e6'], water: '#9fc3d3', hill: ['#b9cfd6', '#8fb29b'], leaf: ['#f7bccd', '#fde3ea', '#f093ad'], bit: 'petal', bits: ['#f9c4d3', '#fff0f4'], orb: '#fffbe6', light: 1.15 },
  summer: { sky: ['#0e2b45', '#4d8f8d'], water: '#1d4f5c', hill: ['#2d5a60', '#1c4038'], leaf: ['#3f8a52', '#62a95f', '#2c6b46'], bit: 'firefly', bits: ['#e9ff8a', '#fff6a8'], orb: '#fdf6cf', light: .75 },
  autumn: { sky: ['#4a3460', '#f0a05c'], water: '#83596a', hill: ['#8a5a6c', '#5d3a44'], leaf: ['#d8432c', '#f0892b', '#f3b63a'], bit: 'leaf', bits: ['#e0492d', '#f2a032', '#c22c2c'], orb: '#fff0c2', light: 1 },
  winter: { sky: ['#5f7f9f', '#e6edf2'], water: '#a9c0cd', hill: ['#cfdbe3', '#eaf0f4'], leaf: ['#ffffff', '#e9f1f6', '#dbe7ef'], bit: 'snow', bits: ['#ffffff'], orb: '#ffffff', light: 1.1 },
  night: { sky: ['#15163f', '#6d4f86'], water: '#2a2a5c', hill: ['#3c3768', '#25234a'], leaf: ['#f2b2cb', '#fbd9e5', '#d98bb0'], bit: 'petal', bits: ['#ffd3e0', '#f6a9c3'], orb: '#fff4cf', light: .85 },
};
const canvas2 = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
const tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
const ease = t => 1 - (1 - t) ** 3, back = t => { const c = 1.4, u = t - 1; return 1 + (c + 1) * u ** 3 + c * u ** 2; }, clamp = t => Math.max(0, Math.min(1, t));

export function createWorld(cv) {
  const R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'low-power' }); R.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42, 1, .1, 200), hemi = new THREE.HemisphereLight('#ffffff', '#8d7f95', 1.7), sun = new THREE.DirectionalLight('#fff3dc', 1.6); sun.position.set(-5, 9, 7); scene.add(hemi, sun); scene.fog = new THREE.Fog('#ffffff', 16, 62);
  // 空（上から下へのぼかし）
  const skyC = canvas2(4, 256, () => { }), skyT = tex(skyC); scene.background = skyT;
  // 池：青海波の模様が、ゆっくり流れる
  const wave = tex(canvas2(256, 128, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.lineWidth = 2; for (let row = 0; row < 6; row++) for (let i = -1; i < 5; i++) { const x = i * 64 + (row % 2) * 32, y = row * 32 - 16; [30, 21, 12].forEach((r, k) => { g.beginPath(); g.arc(x + 32, y + 32, r, Math.PI, 0); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = `rgba(70,80,120,${.2 - k * .04})`; g.stroke(); }); } })); wave.wrapS = wave.wrapT = THREE.RepeatWrapping; wave.repeat.set(26, 30); wave.anisotropy = 4;
  const pondM = new THREE.MeshStandardMaterial({ map: wave, roughness: .35, metalness: .25 }), pond = new THREE.Mesh(new THREE.PlaneGeometry(90, 70), pondM); pond.rotation.x = -Math.PI / 2; pond.position.z = -22; scene.add(pond);
  // 遠くの山
  const hills = [0, 1].map(k => { const s = new THREE.Shape(); s.moveTo(-50, -1); for (let i = 0; i <= 60; i++) { const x = -50 + i * 100 / 60; s.lineTo(x, (k ? 1.6 : 3.4) + Math.sin(x * .19 + k * 2) * (k ? .9 : 1.9) + Math.sin(x * .47 + k) * .6); } s.lineTo(50, -1); const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ fog: false })); m.position.z = k ? -40 : -48; scene.add(m); return m; });
  // 月（日）と、そのにじみ
  const orb = new THREE.Mesh(new THREE.CircleGeometry(2.5, 48), new THREE.MeshBasicMaterial({ fog: false })), halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(canvas2(128, 128, (g) => { const a = g.createRadialGradient(64, 64, 8, 64, 64, 64); a.addColorStop(0, 'rgba(255,255,255,.75)'); a.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = a; g.fillRect(0, 0, 128, 128); })), transparent: true, depthWrite: false, fog: false })); halo.scale.set(13, 13, 1); orb.position.set(4, 11.5, -46); halo.position.set(4, 11.5, -45.8); scene.add(orb, halo);
  // 鳥居
  const torii = new THREE.Group(), red = new THREE.MeshStandardMaterial({ color: '#c8402c', roughness: .7 }), black = new THREE.MeshStandardMaterial({ color: '#33262b' }), box = (w, h, d, x, y, m = red) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, 0); torii.add(b); return b; };
  [-1.5, 1.5].forEach(x => { const c = new THREE.Mesh(new THREE.CylinderGeometry(.16, .21, 4, 14), red); c.position.set(x, 1.7, 0); c.rotation.z = x > 0 ? .035 : -.035; c.rotation.z *= 1; torii.add(c); box(.52, .4, .52, x * 1.03, .1, black); }); box(3.7, .2, .2, 0, 2.85); box(4.7, .26, .36, 0, 3.72); box(4.9, .13, .46, 0, 3.91, black); box(.26, .7, .14, 0, 3.28); torii.position.set(-2.6, 0, -19); torii.rotation.y = .28; scene.add(torii);
  // 左右の木：幹と枝、葉（花）のかたまり
  const bark = new THREE.MeshStandardMaterial({ color: '#57413d', roughness: 1 }), leafM = new THREE.MeshStandardMaterial({ roughness: .9, side: THREE.DoubleSide }), LEAF = 1500, leaves = new THREE.InstancedMesh(blossom(), leafM, LEAF), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), limb = (a, b, r) => { const c = new THREE.CatmullRomCurve3([a, a.clone().lerp(b, .5).add(new THREE.Vector3(0, .35, 0)), b]); scene.add(new THREE.Mesh(new THREE.TubeGeometry(c, 10, r, 7), bark)); };
  // 花・葉の1房：5枚の花びらを、少しすぼめた形
  function blossom() { const v = [], ix = []; for (let i = 0; i < 5; i++) { const a = i * 1.2566, p = (r, d, z) => [Math.cos(a + d) * r, Math.sin(a + d) * r, z]; const b = v.length / 3; v.push(0, 0, 0, ...p(.13, -.5, .05), ...p(.21, 0, .07), ...p(.13, .5, .05)); ix.push(b, b + 1, b + 2, b, b + 2, b + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; }
  const seeds = []; [-1, 1].forEach(side => { const base = new THREE.Vector3(side * 5.2, -.4, -7), top = new THREE.Vector3(side * 4.5, 4.4, -7.4); limb(base, top, .3); for (let i = 0; i < 6; i++) { const end = new THREE.Vector3(side * (4.6 - i * .62 + (i % 2) * .5), 5 + (i % 3) * .75, -7.2 + (i % 3 - 1) * 1.1); limb(top.clone().lerp(base, .12 * (i % 3)), end, .1); for (let k = 0; k < LEAF / 12 | 0; k++) seeds.push([...puff(end), .7 + Math.random() * .8]); } });
  leaves.count = seeds.length; seeds.forEach((s, i) => { E.set(s[0] * 9, s[1] * 7, s[2]); leaves.setMatrixAt(i, M.compose(V.set(s[0], s[1], s[2]), Q.setFromEuler(E), S.setScalar(s[3]))); }); scene.add(leaves);
  // 灯籠：完成した歌の数だけ
  const LANT = 24, paper = new THREE.InstancedMesh(new THREE.BoxGeometry(.5, .56, .5), new THREE.MeshBasicMaterial({ color: '#ffd98a' }), LANT), base = new THREE.InstancedMesh(new THREE.BoxGeometry(.74, .1, .74), new THREE.MeshStandardMaterial({ color: '#4c3428' }), LANT); paper.count = base.count = 0; paper.frustumCulled = base.frustumCulled = false; scene.add(paper, base);
  const spot = i => { const a = (i * .618) % 1, b = (i * .382 + .2) % 1; return [(a - .5) * (9 + b * 9), -5.5 - b * 13]; };
  // 花びら・紅葉・雪・蛍：ふだん舞うものと、完成したときに湧き上がるもの
  const shapeOf = { petal: [[0, -1], [.62, -.25], [.5, .6], [.14, .95], [0, .72], [-.14, .95], [-.5, .6], [-.62, -.25]], leaf: [[0, -1], [.18, -.3], [.85, -.5], [.52, .02], [.95, .38], [.35, .34], [0, 1], [-.35, .34], [-.95, .38], [-.52, .02], [-.85, -.5], [-.18, -.3]] }, geoOf = k => { if (!shapeOf[k]) return new THREE.CircleGeometry(.5, 10); const s = new THREE.Shape(); shapeOf[k].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); return new THREE.ShapeGeometry(s); };
  const GEO = Object.fromEntries(['petal', 'leaf', 'snow', 'firefly'].map(k => [k, geoOf(k)])), BITS = 260, IDLE = 70, bitM = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }), bits = new THREE.InstancedMesh(GEO.petal, bitM, BITS); bits.frustumCulled = false; scene.add(bits);
  const P = Array.from({ length: BITS }, (_, i) => ({ x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, a: Math.random() * 6, s: Math.random() * 6, r: .05 + Math.random() * .06, live: i < IDLE })), born = (p, high) => { p.x = (Math.random() - .5) * 13; p.y = high ? 7.5 : Math.random() * 7.5; p.z = -7 + Math.random() * 8; p.vx = .12 + Math.random() * .25; p.vy = -.35 - Math.random() * .35; p.vz = 0; p.burst = false; }; P.forEach(p => p.live && born(p));
  const col = new THREE.Color(); let season = SEASON.night, free = null, W = 1, H = 1;
  function setSeason(theme) {
    season = SEASON[theme] || SEASON.night; const g = skyC.getContext('2d'), a = g.createLinearGradient(0, 0, 0, 170); a.addColorStop(0, season.sky[0]); a.addColorStop(1, season.sky[1]); g.fillStyle = a; g.fillRect(0, 0, 4, 256); skyT.needsUpdate = true; scene.fog.color.set(season.sky[1]); pondM.color.set(season.water); hills.forEach((h, k) => h.material.color.set(season.hill[k])); orb.material.color.set(season.orb); halo.material.color.set(season.orb); hemi.intensity = 1.9 * season.light; sun.intensity = 1.7 * season.light;
    for (let i = 0; i < leaves.count; i++) leaves.setColorAt(i, col.set(season.leaf[i * 7 % season.leaf.length])); leaves.instanceColor.needsUpdate = true; bits.geometry = GEO[season.bit]; for (let i = 0; i < BITS; i++) bits.setColorAt(i, col.set(season.bits[i % season.bits.length])); bits.instanceColor.needsUpdate = true;
  }
  // 5枚の短冊
  const strips = new THREE.Group(); scene.add(strips); let show = null; const BW = .78, BH = 3.9, GAP = .14;
  const INK = ['#c75b7a', '#b8862b', '#4f8a63', '#4377a5', '#7a5aa6'];
  const face = (text, k) => tex(canvas2(192, 960, (g, w, h) => {
    g.fillStyle = '#fffaf0'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(190,160,90,.16)'; for (let i = 0; i < 60; i++) { g.beginPath(); const x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); g.lineTo(x + Math.random() * 30 - 15, y + Math.random() * 30); g.stroke(); }
    g.fillStyle = INK[k]; g.fillRect(0, 0, w, 20); g.fillRect(0, h - 20, w, 20); g.globalAlpha = .13; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(w * (i % 2 ? .82 : .15), h * (.14 + i * .2), 46, 0, 7); g.fill(); } g.globalAlpha = 1; g.strokeStyle = '#c9a24a'; g.lineWidth = 5; g.strokeRect(9, 9, w - 18, h - 18);
    const cs = [...text], fs = Math.min(124, (h - 110) / cs.length / 1.04); g.fillStyle = '#1d1712'; g.font = `500 ${fs}px "Kaisei HarunoUmi", "Noto Serif JP", serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; const y0 = h / 2 - (cs.length - 1) * fs * 1.04 / 2; cs.forEach((c, i) => g.fillText(c, w / 2, y0 + i * fs * 1.04)); }));
  const backT = tex(canvas2(64, 320, (g, w, h) => { g.fillStyle = '#b82343'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e7c46a'; g.lineWidth = 3; g.strokeRect(4, 4, w - 8, h - 8); for (let y = 40; y < h; y += 60) { g.beginPath(); for (let i = 0; i < 5; i++) { const a = i * 1.2566 - 1.57; g.moveTo(w / 2, y); g.arc(w / 2 + Math.cos(a) * 8, y + Math.sin(a) * 8, 6, 0, 7); } g.stroke(); } })), edge = new THREE.MeshStandardMaterial({ color: '#e7d3a0' });
  function clearStrips() { strips.children.slice().forEach(m => { m.material[4].map.dispose(); m.material[4].dispose(); m.material[5].dispose(); m.geometry.dispose(); strips.remove(m); }); edge.depthTest = true; edge.transparent = false; show = null; }
  function showPoem(kanji) { clearStrips(); kanji.forEach((t, k) => { const m = new THREE.Mesh(new THREE.BoxGeometry(BW, BH, .05), [edge, edge, edge, edge, new THREE.MeshBasicMaterial({ map: face(t, k), fog: false }), new THREE.MeshBasicMaterial({ map: backT, fog: false })]); m.userData = { k, sx: (Math.random() - .5) * 9, sy: -4 - Math.random() * 3 }; m.visible = false; strips.add(m); }); show = { t: 0 }; burst(150); }
  function burst(n = 60) { let k = 0; for (let i = IDLE; i < BITS && k < n; i++) { const p = P[i]; if (p.live) continue; k++; const a = Math.random() * 6.28, v = 1.2 + Math.random() * 3; Object.assign(p, { live: true, burst: true, x: Math.cos(a) * .6, y: 1 + Math.random(), z: -3 + Math.random() * 3, vx: Math.cos(a) * v, vy: 3.2 + Math.random() * 3.6, vz: Math.sin(a) * 1.2, r: .06 + Math.random() * .07 }); } }
  function lantern(n) { paper.count = base.count = Math.min(LANT, n); }
  // free … 短冊を見せる所（画面の中の四角。px）。そこに収まる大きさと位置にする
  function fitStrips() {
    const D = 7.2, hh = Math.tan(cam.fov * Math.PI / 360) * D, hw = hh * cam.aspect, r = free || { x: 0, y: 0, w: W, h: H }, px = hh * 2 / H, tw = 5 * BW + 4 * GAP, sc = Math.min(r.w * .9 * px / tw, r.h * .86 * px / BH); strips.position.set(((r.x + r.w / 2) / W * 2 - 1) * hw, (1 - (r.y + r.h / 2) / H * 2) * hh, -D).applyMatrix4(cam.matrixWorld); strips.quaternion.copy(cam.quaternion); strips.scale.setScalar(sc);
  }
  function resize() { W = cv.clientWidth || 1; H = cv.clientHeight || 1; R.setSize(W, H, false); cam.aspect = W / H; cam.fov = W < H ? 54 : 42; cam.updateProjectionMatrix(); }
  let raf = 0, last = 0, T = 0, on = false;
  function frame(now) {
    if (!on) return; raf = requestAnimationFrame(frame); const gap = now - last; if (gap < (show ? 14 : 30)) return; last = now; const dt = Math.min(.06, gap / 1000); T += dt;   // 遊んでいる間は 30 コマ、完成の場面はなめらかに
    cam.position.set(Math.sin(T * .16) * .45, 2.5 + Math.sin(T * .21) * .1, 4.2); cam.lookAt(0, 2.75, -8); cam.updateMatrixWorld(); wave.offset.y = T * .012; wave.offset.x = Math.sin(T * .2) * .02;
    for (let i = 0; i < paper.count; i++) { const [x, z] = spot(i), y = Math.sin(T * 1.1 + i) * .03, a = i + Math.sin(T * .3 + i) * .2; Q.setFromEuler(E.set(0, a, 0)); paper.setMatrixAt(i, M.compose(V.set(x, .38 + y, z), Q, S.setScalar(1))); base.setMatrixAt(i, M.compose(V.set(x, .06 + y, z), Q, S)); } paper.instanceMatrix.needsUpdate = base.instanceMatrix.needsUpdate = true;
    const fly = season.bit === 'firefly'; P.forEach((p, i) => {
      if (!p.live) { bits.setMatrixAt(i, M.makeScale(0, 0, 0)); return; } p.a += dt * 1.6; if (p.burst) { p.vy -= dt * 3.1; p.vx *= 1 - dt * .9; p.vz *= 1 - dt * .9; if (p.vy < -.7) p.vy = -.7; } let sz = p.r; if (fly && !p.burst) { p.x += Math.sin(T * .7 + p.s * 3) * dt * .35; p.y += Math.cos(T * .6 + p.s) * dt * .3; sz *= .5 * (.35 + .65 * Math.max(0, Math.sin(T * 1.7 + p.s))); } else { p.x += (p.vx + Math.sin(T * 1.2 + p.s) * .3) * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (season.bit === 'snow' || fly) sz *= .6; }
      if (p.y < 0) { if (p.burst) { p.live = false; p.burst = false; } else born(p, true); } const flat = season.bit === 'snow' || fly; if (flat) Q.copy(cam.quaternion); else Q.setFromEuler(E.set(p.a, p.a * .7 + p.s, p.a * .4)); bits.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q, S.setScalar(sz))); }); bits.instanceMatrix.needsUpdate = true;
    if (show) { show.t += dt; fitStrips(); strips.children.forEach(m => { const { k, sx, sy } = m.userData, t = clamp((show.t - k * .2) / 1.15), e = ease(t), home = (2 - k) * (BW + GAP), idle = clamp(show.t - 2.4); m.visible = t > 0; if (t >= 1 && !m.renderOrder) { m.renderOrder = 5; m.material.forEach(x => { x.depthTest = false; x.transparent = true; }); }   // 並びおわったら、花びらが文字を隠さないように、いちばん手前に描く
      m.position.set(home + (sx - home) * (1 - e), sy * (1 - back(t)) + Math.sin(T * 1.3 + k * .8) * .05 * idle, (1 - e) * 2.2 + Math.sin(T + k) * .04 * idle); m.rotation.set((1 - e) * 1.2, (1 - e) * (Math.PI * 3) + Math.sin(T * .9 + k * .7) * .1 * idle, (1 - e) * (k - 2) * .4); }); }
    R.render(scene, cam);
  }
  setSeason('night'); resize();
  return {
    season: setSeason, lantern, burst, resize, showPoem, hidePoem: clearStrips, setFree(r) { free = r; },
    start() { if (!on) { on = true; last = 0; raf = requestAnimationFrame(frame); } }, stop() { on = false; cancelAnimationFrame(raf); },
    info: () => ({ calls: R.info.render.calls, tris: R.info.render.triangles, strips: strips.children.length, lanterns: paper.count }),
  };
}
