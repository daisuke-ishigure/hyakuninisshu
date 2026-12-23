/* 百人一首 むべ山すごろくの3D表示（three.js）。
   ゲームの進行・クイズ・記録は js/mubeyama-sugoroku.js にあり、ここは「見せる」だけ：
   盤（版画）・駒・さいころ・起き上がる絵札・花びら・カメラ・音。
   3Dが使えない機器では読み込みに失敗させ、これまでの平面の画面で遊べるようにする。

   長さの単位：盤の画像 100px ＝ 1。x は右、z は手前、盤の表面が y = 0。 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
// パンダとライオン：かるたドラゴンボートレースの選手と同じもの
import { makeMats, figure, NUMS, poseReset, poseCheer, poseSlump, blinkStep } from './karuta-dragonboat-figure.js?20261223-11';
import { dress, armsRest, costumeStep } from './mubeyama-sugoroku-costume.js?20261224-05';

const BW = 19.2, BD = 13.11, HX = BW / 2, HZ = BD / 2;
const DIE = 1.12, FOV = 30;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const ease = t => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2), outBack = t => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
const rnd = (a, b) => a + Math.random() * (b - a);

/* 絵の人物の「頭の向き」。版画は四方から眺める作りなので、起き上がる絵札では正立するように回す（時計回りの回数 × 90度） */
const turnOf = n => ((n >= 13 && n <= 21) || (n >= 55 && n <= 60) || (n >= 86 && n <= 89) ? 3 : (n >= 23 && n <= 36) || (n >= 61 && n <= 72) || (n >= 90 && n <= 96) ? 2 : (n >= 37 && n <= 42) || (n >= 73 && n <= 77) || (n >= 97 && n <= 100) ? 1 : 0);

/* ───────── 音（さいころが当たる音・駒の足音だけ） ───────── */
function makeSound() {
  let ac = null, on = true, buf = null;
  try { on = localStorage.getItem('sgr_mubeyama_sound') !== 'off'; } catch (e) { /* 保存できなくても遊べる */ }
  const unlock = () => {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    if (!ac) { ac = new AC(); buf = ac.createBuffer(1, ac.sampleRate * .3, ac.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    if (ac.state === 'suspended') ac.resume();
  };
  // 木を打つ音：短い雑音を、せまい音の高さだけ通す
  const knock = (vol, freq, len = .07) => {
    if (!ac || !on || document.hidden || vol < .01) return;
    const t = ac.currentTime;
    [[freq, 1, 5], [freq * 2.4, .5, 3]].forEach(([f, k, Q]) => {
      const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; b.type = 'bandpass'; b.frequency.value = f * rnd(.94, 1.06); b.Q.value = Q;
      g.gain.setValueAtTime(Math.min(1, vol) * k * 2.2, t); g.gain.exponentialRampToValueAtTime(.001, t + len); s.connect(b); b.connect(g); g.connect(ac.destination); s.start(t, Math.random() * .15, len + .02);
    });
  };
  return { unlock, knock, get on() { return on; }, toggle() { on = !on; try { localStorage.setItem('sgr_mubeyama_sound', on ? 'on' : 'off'); } catch (e) { /* 同上 */ } if (on) unlock(); return on; } };
}

/* ───────── さいころの動き：立方体の落下・はね返り・転がりを先に計算し、その記録をなぞる ─────────
   目は先に決まっている（ふつうの乱数）。計算で上に来た面が、その目になるように、面の割り当てだけを回す。 */
const CORNERS = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) CORNERS.push([x * DIE / 2, y * DIE / 2, z * DIE / 2]);
function simulate(from, vel, spin, q0, box) {
  const p = [from.x, from.y, from.z], v = [vel.x, vel.y, vel.z], w = [spin.x, spin.y, spin.z]; let q = [q0.x, q0.y, q0.z, q0.w];
  const DT = 1 / 240, G = -30, inv = 6 / (DIE * DIE), rec = [], hits = []; let still = 0, last = -1;
  const planes = [[0, 1, 0, 0], [1, 0, 0, box.x0], [-1, 0, 0, -box.x1], [0, 0, 1, box.z0], [0, 0, -1, -box.z1]];
  const rot = c => { const [x, y, z, s] = q, tx = 2 * (y * c[2] - z * c[1]), ty = 2 * (z * c[0] - x * c[2]), tz = 2 * (x * c[1] - y * c[0]); return [c[0] + s * tx + y * tz - z * ty, c[1] + s * ty + z * tx - x * tz, c[2] + s * tz + x * ty - y * tx]; };
  const push = (r, n, j) => { for (let i = 0; i < 3; i++) v[i] += n[i] * j; w[0] += (r[1] * n[2] - r[2] * n[1]) * j * inv; w[1] += (r[2] * n[0] - r[0] * n[2]) * j * inv; w[2] += (r[0] * n[1] - r[1] * n[0]) * j * inv; };
  const mass = (r, n) => { const a = r[1] * n[2] - r[2] * n[1], b = r[2] * n[0] - r[0] * n[2], c = r[0] * n[1] - r[1] * n[0]; return 1 + (a * a + b * b + c * c) * inv; };
  for (let i = 0; i < 240 * 4; i++) {
    if (i % 2 === 0) rec.push([p[0], p[1], p[2], q[0], q[1], q[2], q[3]]);
    v[1] += G * DT; let touch = false;
    for (const pl of planes) {
      let deep = 0;
      for (const c of CORNERS) {
        const r = rot(c), d = pl[3] - ((p[0] + r[0]) * pl[0] + (p[1] + r[1]) * pl[1] + (p[2] + r[2]) * pl[2]); if (d <= 0) continue;
        touch = true; deep = Math.max(deep, d);
        const u = [v[0] + w[1] * r[2] - w[2] * r[1], v[1] + w[2] * r[0] - w[0] * r[2], v[2] + w[0] * r[1] - w[1] * r[0]], vn = u[0] * pl[0] + u[1] * pl[1] + u[2] * pl[2]; if (vn >= 0) continue;
        const j = -(1 + (vn < -1.2 ? .42 : 0)) * vn / mass(r, pl); push(r, pl, j);
        if (vn < -1.6 && i - last > 10) { hits.push([i * DT, Math.min(1, -vn / 13)]); last = i; }
        const t = [u[0] - vn * pl[0], u[1] - vn * pl[1], u[2] - vn * pl[2]], tl = Math.hypot(...t); if (tl > 1e-4) { const tn = t.map(e => e / tl); push(r, tn, -Math.min(.42 * j, tl / mass(r, tn))); }
      }
      if (deep) for (let k = 0; k < 3; k++) p[k] += pl[k] * deep * .4;
    }
    if (touch) for (let k = 0; k < 3; k++) w[k] *= .994;
    for (let k = 0; k < 3; k++) p[k] += v[k] * DT;
    const [x, y, z, s] = q, h = DT / 2; q = [x + h * (w[0] * s + w[1] * z - w[2] * y), y + h * (w[1] * s + w[2] * x - w[0] * z), z + h * (w[2] * s + w[0] * y - w[1] * x), s - h * (w[0] * x + w[1] * y + w[2] * z)];
    const l = Math.hypot(...q); q = q.map(e => e / l);
    still = Math.hypot(...v) < .35 && Math.hypot(...w) < .5 ? still + 1 : 0; if (still > 14) break;
  }
  const Q = new THREE.Quaternion(...q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(Q.clone().invert()), a = [Math.abs(up.x), Math.abs(up.y), Math.abs(up.z)], k = a.indexOf(Math.max(...a));
  const face = new THREE.Vector3().setComponent(k, Math.sign(up.getComponent(k)));
  // 最後のわずかな傾きを、ぴったり平らにする
  const flat = new THREE.Quaternion().setFromUnitVectors(face.clone().applyQuaternion(Q), new THREE.Vector3(0, 1, 0)).multiply(Q);
  return { rec, hits, face, flat, end: new THREE.Vector3(p[0], DIE / 2, p[2]), ok: still > 14 && a[k] > .985, dur: rec.length / 120 };
}

export async function createBoard({ host, coords, image, onSquare, onDie, onView }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });   // 使えないときは、ここで失敗する
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement; canvas.className = 'sgr-canvas'; canvas.setAttribute('aria-hidden', 'true'); host.prepend(canvas);
  const load = src => new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ng(new Error(src)); i.src = src; });
  const [art, imgCherry, imgMaple] = await Promise.all([load(image), load('img/cherry.webp'), load('img/maple_leaf.webp')]);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, snd = makeSound();

  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x8d8453);
  const cam = new THREE.PerspectiveCamera(FOV, 1, .5, 120), tmpCam = new THREE.PerspectiveCamera(FOV, 1, .5, 120);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
  // 明るさ：版画の色がそのまま見えるように、まわりの光を強くしすぎない
  scene.add(new THREE.HemisphereLight(0xffffff, 0xe6dcc4, 1.25));
  const sun = new THREE.DirectionalLight(0xfff4e2, 1.55); sun.position.set(-7, 15, -4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -.0004; sun.shadow.normalBias = .02;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 11, bottom: -11, near: 1, far: 40 }); scene.add(sun);

  /* 盤：版画＋マスの番号を1枚の絵にして貼る */
  const at = n => { const c = coords[n]; return { x: (c.left + c.width / 2) / 100 * BW - HX, z: (c.top + c.height / 2) / 100 * BD - HZ, w: c.width / 100 * BW, h: c.height / 100 * BD }; };
  const cv = document.createElement('canvas'); cv.width = art.naturalWidth; cv.height = art.naturalHeight; const cg = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  function paint(from) {
    const W = cv.width, H = cv.height; cg.drawImage(art, 0, 0, W, H); cg.textBaseline = 'middle'; cg.textAlign = 'center'; cg.font = '700 23px "Noto Sans JP", sans-serif';
    Object.values(coords).forEach(c => {
      const x = c.left / 100 * W, y = c.top / 100 * H, w = c.width / 100 * W, h = c.height / 100 * H;
      if (c.index < from) { cg.fillStyle = 'rgba(48,40,30,.6)'; cg.fillRect(x, y, w, h); }
      if (c.index === 0 || c.index === 101) return;
      const s = String(c.index), tw = 13 + s.length * 13; cg.fillStyle = 'rgba(38,22,14,.8)'; cg.beginPath(); cg.roundRect ? cg.roundRect(x + 3, y + h - 32, tw, 28, 6) : cg.rect(x + 3, y + h - 32, tw, 28); cg.fill(); cg.fillStyle = '#fff'; cg.fillText(s, x + 3 + tw / 2, y + h - 17);
    });
    tex.needsUpdate = true;
  }
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(BW, BD), new THREE.MeshStandardMaterial({ map: tex, roughness: .92, envMapIntensity: .35 })); paper.rotation.x = -Math.PI / 2; paper.receiveShadow = true; scene.add(paper);
  const slab = new THREE.Mesh(new RoundedBoxGeometry(BW + .5, .56, BD + .5, 4, .1), new THREE.MeshPhysicalMaterial({ color: 0x2a1410, roughness: .3, clearcoat: 1, clearcoatRoughness: .2 })); slab.position.y = -.295; slab.castShadow = slab.receiveShadow = true; scene.add(slab);
  // 畳：い草の目を描いた絵をくり返す
  const tc = document.createElement('canvas'); tc.width = tc.height = 256; const tg = tc.getContext('2d'); tg.fillStyle = '#b9ac6c'; tg.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) for (let x = 0; x < 256; x += 16) { const k = rnd(-14, 14), o = (y / 4 % 2) * 8; tg.fillStyle = `rgb(${188 + k},${175 + k},${112 + k})`; tg.fillRect(x + o, y, 15, 3); tg.fillStyle = 'rgba(90,78,36,.35)'; tg.fillRect(x + o + 15, y, 1, 4); }
  const tt = new THREE.CanvasTexture(tc); tt.colorSpace = THREE.SRGBColorSpace; tt.wrapS = tt.wrapT = THREE.RepeatWrapping; tt.repeat.set(26, 26); tt.anisotropy = 8;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ map: tt, roughness: 1, envMapIntensity: .3 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -.57; floor.receiveShadow = true; scene.add(floor);
  [-13.5, 13.5].forEach(x => { const m = new THREE.Mesh(new THREE.BoxGeometry(.9, .03, 90), new THREE.MeshStandardMaterial({ color: 0x2f4a3a, roughness: .9 })); m.position.set(x, -.565, 0); m.receiveShadow = true; scene.add(m); });

  /* 光るマス：いる場所（青）・通り道と行き先（金） */
  const flatPlane = new THREE.PlaneGeometry(1, 1); flatPlane.rotateX(-Math.PI / 2);
  const ringTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); [[22, .16], [15, .35], [9, 1]].forEach(([w, a]) => { g.strokeStyle = `rgba(255,255,255,${a})`; g.lineWidth = w; g.strokeRect(12, 12, 104, 104); }); return new THREE.CanvasTexture(c); })();
  const glow = (color, fill) => { const m = new THREE.Mesh(flatPlane, new THREE.MeshBasicMaterial({ color, map: fill ? null : ringTex, transparent: true, depthWrite: false, opacity: 0, toneMapped: false })); m.visible = false; scene.add(m); return m; };
  const here = glow(0x2f8bff), goal = glow(0xffb300), steps = Array.from({ length: 7 }, () => glow(0xffc62e, true));
  const cover = (m, n, y, k = 1) => { const a = at(n); m.position.set(a.x, y, a.z); m.scale.set(a.w * k, 1, a.h * k); m.visible = true; };

  /* さいころ */
  const die = new THREE.Group(), dieBody = new THREE.Mesh(new RoundedBoxGeometry(DIE, DIE, DIE, 6, .17), new THREE.MeshPhysicalMaterial({ color: 0xfffaf0, roughness: .28, clearcoat: .9, clearcoatRoughness: .15 })); dieBody.castShadow = true; die.add(dieBody); scene.add(die);
  const NORMAL = { 1: [0, 1, 0], 6: [0, -1, 0], 2: [0, 0, 1], 5: [0, 0, -1], 3: [1, 0, 0], 4: [-1, 0, 0] }, PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  const red = new THREE.MeshPhysicalMaterial({ color: 0xc4162f, roughness: .35, clearcoat: 1 }), ink = new THREE.MeshPhysicalMaterial({ color: 0x1d1a1c, roughness: .35, clearcoat: 1 }), pipGeo = new THREE.SphereGeometry(1, 20, 10);
  for (const f in NORMAL) { const g = new THREE.Group(); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...NORMAL[f])); PIPS[f].forEach(([x, y]) => { const p = new THREE.Mesh(pipGeo, f === '1' ? red : ink), r = f === '1' ? .2 : .115; p.scale.set(r, r, .012); p.position.set(x * .31, y * .31, DIE / 2 + .001); g.add(p); }); die.add(g); }
  const dieRing = glow(0xffd84a); let dieState = 'hidden', dieHome = new THREE.Vector3(), dieAnim = null, dieUp = 0;

  /* 起き上がる絵札（クイズに出ている歌人の絵） */
  const card = new THREE.Group(), cardCv = document.createElement('canvas'); cardCv.width = 512; cardCv.height = 640; const cardTex = new THREE.CanvasTexture(cardCv); cardTex.colorSpace = THREE.SRGBColorSpace; cardTex.anisotropy = 8;
  const cardIn = new THREE.Group(); card.add(cardIn); card.visible = false; scene.add(card);
  const back = new THREE.MeshPhysicalMaterial({ color: 0xc79a35, roughness: .35, metalness: .5 }), face = new THREE.MeshStandardMaterial({ map: cardTex, roughness: .8, envMapIntensity: .4, emissive: 0xffffff, emissiveMap: cardTex, emissiveIntensity: .22 });
  const cardMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, .05), [back, back, back, back, face, back]); cardMesh.castShadow = true; cardIn.add(cardMesh); let cardS = null;
  function drawCard(n) {
    const c = coords[n], k = turnOf(n), W = art.naturalWidth, H = art.naturalHeight, sx = c.left / 100 * W + 3, sy = c.top / 100 * H + 3, sw = c.width / 100 * W - 6, sh = c.height / 100 * H - 6, w = k % 2 ? sh : sw, h = k % 2 ? sw : sh, s = 640 / h;
    cardCv.height = 640; cardCv.width = Math.round(w * s); const g = cardCv.getContext('2d'); g.translate(cardCv.width / 2, 320); g.rotate(k * Math.PI / 2); g.scale(s, s); g.drawImage(art, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
    g.setTransform(1, 0, 0, 1, 0, 0); g.strokeStyle = '#d9ad3f'; g.lineWidth = 16; g.strokeRect(8, 8, cardCv.width - 16, 624); cardTex.dispose(); cardTex.needsUpdate = true; return w / h;
  }

  /* 花びら・紅葉：盤の上に舞い落ちて、しばらく積もる */
  const MAXP = 170, petalGeo = new THREE.PlaneGeometry(1, 1), dummy = new THREE.Object3D();
  const swarm = (img, color) => { const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; const m = new THREE.InstancedMesh(petalGeo, new THREE.MeshStandardMaterial({ map: t, color, alphaTest: .4, side: THREE.DoubleSide, roughness: .8 }), MAXP); m.castShadow = true; m.frustumCulled = false; m.visible = false; scene.add(m); return { m, list: [] }; };
  const petals = { cherry: swarm(imgCherry, 0xffc9da), maple: swarm(imgMaple, 0xffffff) };

  /* ───────── カメラ ───────── */
  let W = 1, H = 1, mode = 'auto', cur = { x: 0, z: 0, d: 40 }, user = null, focus = null, insets = () => ({ l: 0, t: 0, r: W, b: H }), intro = 0, lean = 0;
  const elev = () => (isClose() ? 1.03 : 1.07);   // 見下ろす角度（ラジアン）
  let fitD = 30, nearD = 20, fitZ = 0, preferNear = false;
  const isClose = () => (mode === 'auto' ? preferNear : mode === 'near');
  const aim = (c, x, z, d, e) => { c.position.set(x, Math.sin(e) * d, z + Math.cos(e) * d); c.lookAt(x, 0, z); c.updateMatrixWorld(); };
  const ppu = d => H / (2 * d * Math.tan(FOV * Math.PI / 360));
  const V = new THREE.Vector3(), toPx = (c, x, y, z) => { V.set(x, y, z).project(c); return { x: (V.x + 1) / 2 * W, y: (1 - V.y) / 2 * H }; };
  function resize() {
    W = host.clientWidth || innerWidth; H = host.clientHeight || innerHeight; renderer.setSize(W, H, false); cam.aspect = tmpCam.aspect = W / H; cam.updateProjectionMatrix(); tmpCam.updateProjectionMatrix();
    // 全体：盤の四すみが画面に入る、いちばん近い距離
    const e = 1.07, M = 6; let lo = 8, hi = 110;
    for (let i = 0; i < 26; i++) {
      const d = (lo + hi) / 2; fitZ = 0; for (let k = 0; k < 4; k++) { aim(tmpCam, 0, fitZ, d, e); const a = toPx(tmpCam, 0, 0, -HZ).y, b = toPx(tmpCam, 0, 0, HZ).y; fitZ += ((a + b) / 2 - H / 2) / (ppu(d) * Math.sin(e)); }
      aim(tmpCam, 0, fitZ, d, e); const a = toPx(tmpCam, -HX, 0, HZ), b = toPx(tmpCam, 0, 0, -HZ); if (a.x >= M && a.y <= H - M && b.y >= M) hi = d; else lo = d;
    }
    fitD = hi;
    // 近く：盤が画面の上から下までをおおう距離（マスが小さくなりすぎないように）
    const need = Math.max(64, H / (BD * .9 * Math.sin(1.03))); nearD = Math.min(fitD * .8, H / (2 * need * Math.tan(FOV * Math.PI / 360))); preferNear = ppu(fitD) < 46;
    if (dieState === 'wait') placeDie();
  }
  // 目標の位置：見せたい点（focus）が、案内やクイズに隠れない範囲に入るようにずらす
  function goalView() {
    const close = isClose(), e = elev(); let d = close ? nearD : fitD, x = 0, z = close ? 0 : fitZ;
    if (user) { d = user.d; x = user.x; z = user.z; } else if (close && focus) { x = focus.vx ?? focus.x; z = focus.vz ?? focus.z; }   // 進む先が少し多めに見えるように
    if (lean && !close && !user) { d *= 1 - .2 * lean; x = lerp(x, die.position.x, .5 * lean); z = lerp(z, die.position.z, .45 * lean); }
    const k = ppu(d), hw = W / k / 2, hh = H / k / Math.sin(e) / 2;
    if (d < fitD * .97) { const mx = Math.max(0, HX + .25 - hw * .93), mz = Math.max(0, HZ + .25 - hh * .9); x = clamp(x, -mx, mx); z = clamp(z, -mz + (mz ? 0 : fitZ), mz + (mz ? 0 : fitZ)); }
    if (focus && !user && !lean) {
      // クイズが中央に出ている間は、そのまわりの上下左右（open）のうち、盤をいちばん動かさずにすむところへ
      const all = insets(), wide = (all.open || [all]).filter(r => r.b - r.t > 105 && r.r - r.l > 110); let best = null;
      for (const r of wide.length ? wide : [(all.open || [all]).sort((a, b) => (b.b - b.t) - (a.b - a.t))[0]]) {
        const padX = Math.min(60, (r.r - r.l) * .3), bot = r.b - 22, top = Math.min(bot, r.t + (focus.tall || 1.7) * k * .62); let qx = x, qz = z;
        for (let i = 0; i < 3; i++) { aim(tmpCam, qx, qz, d, e); const p = toPx(tmpCam, focus.x, 0, focus.z), dx = p.x < r.l + padX ? p.x - r.l - padX : p.x > r.r - padX ? p.x - r.r + padX : 0, dy = p.y > bot ? p.y - bot : p.y < top ? p.y - top : 0; if (!dx && !dy) break; qx += dx / k; qz += dy / (k * Math.sin(e)); }
        const m = Math.hypot(qx - x, qz - z); if (!best || m < best.m) best = { x: qx, z: qz, m };
      }
      x = best.x; z = best.z;
    }
    return { x, z, d };
  }

  /* ───────── 駒 ───────── */
  let pieces = [], active = 0, anims = [];
  const run = (ms, fn, done) => { const a = { t: 0, ms, fn, done }; anims.push(a); return a; };
  function slot(p) {
    const same = pieces.filter(q => q.pos === p.pos), i = same.indexOf(p), n = same.length, a = at(p.pos), goalSq = p.pos === 101, start = p.pos === 0;
    if (n === 1) return new THREE.Vector3(a.x, 0, a.z + (goalSq ? .7 : a.h * .12));
    if (goalSq) return new THREE.Vector3(a.x + (i - (n - 1) / 2) * 1.1, 0, a.z + .7);
    const col = 2, rows = Math.ceil(n / col), dx = .84, dz = Math.min(.7, 1.4 / rows); return new THREE.Vector3(a.x + (start ? (i % 2) * dx + .06 : (i % 2 - .5) * dx), 0, a.z + (Math.floor(i / col) - (rows - 1) / 2) * dz + .1);
  }
  const small = p => (pieces.filter(q => q.pos === p.pos).length > 1 ? .84 : 1);
  const lookAtPiece = () => { const p = pieces[active]; if (p) { const a = at(p.pos), b = at(Math.min(101, p.pos + 5)); focus = { x: a.x + (p.pos === 0 && pieces.length > 1 ? .75 : 0), z: a.z, vx: lerp(a.x, b.x, .5), vz: lerp(a.z, b.z, .5) }; } };

  // 動物は2ひきだけなので、一度作ったら使いまわす
  const zoo = [], LEAN = -.5;   // LEAN：体ごと後ろへ傾ける。見下ろす画面でも、頭だけでなく体まで見えるように
  function animal(team) {
    if (zoo[team]) return zoo[team]; if (!zoo.made) { makeMats(); zoo.made = true; }
    const g = new THREE.Group(), body = new THREE.Group(), f = dress(figure(team, NUMS[0])); f.root.scale.setScalar(1.1); body.rotation.x = LEAN; body.add(f.root); g.add(body); g.userData.body = body; return (zoo[team] = { g, f });
  }
  // しぐさ：待つ（息をして、番のときは小さく体をゆらす）・歩く・喜ぶ・肩を落とす。上から見ても顔が見えるように、少し見上げる
  const LOOK = -.36;
  function pose(p, i, now, dt) {
    const f = p.f, turn = i === active && dieState === 'wait'; let sway = 0; blinkStep(f, now);
    if (p.mood && p.mood.goal) { poseCheer(f, now); f.head.rotation.x = LOOK * .8; } else if (p.mood && !p.mood.ok) { poseSlump(f, now, Math.min(1, (clock - p.mood.at) / .6), 0); } else {
      poseReset(f); f.head.rotation.x = LOOK; const b = Math.sin(clock * 2.1 + i * 2); f.torso.scale.y = 1 + b * .012; armsRest(f, b); if (p.mood) f.head.rotation.x += .2 * Math.sin(Math.min(1, (clock - p.mood.at) / 1.1) * Math.PI * 2) ** 2;   /* 正解：万歳はせず、静かに2回うなずく */
      if (turn) { const w = Math.sin(clock * 3.2); f.hip.rotation.z = w * .05; f.head.rotation.z = w * .1; f.armR.rotation.set(-2.5, 0, .5 + Math.sin(clock * 9) * .28 * Math.max(0, Math.sin(clock * 1.1))); if (Math.sin(clock * 1.1) < 0) f.armR.rotation.set(-.85, 0, -.16); }
      if (p.air) { const s = p.foot ? 1 : -1, a = p.air; f.legL.rotation.x = -s * a * .8; f.legR.rotation.x = s * a * .8; f.kneeL.rotation.x = a * (s > 0 ? .5 : .9); f.kneeR.rotation.x = a * (s > 0 ? .9 : .5); f.armL.rotation.x += s * a * .3; f.armR.rotation.x -= s * a * .3; sway = s * a; }
      if (p.warp != null && p.warp < 1) { f.armL.rotation.set(-2.9, 0, -.3); f.armR.rotation.set(-2.9, 0, .3); }
    }
    const to = p.busy || (p.walkEnd || 0) > clock ? p.yawTo || 0 : 0; p.yaw += (to - p.yaw) * (1 - Math.exp(-dt * 11)); f.root.rotation.y = p.yaw; costumeStep(f, sway, LEAN);
  }

  /* さいころを置く場所：見えている範囲の中で、駒から離れたところ */
  function region() {
    const g = goalView(), k = ppu(g.d), e = elev(), r = insets(), cx = g.x + ((r.l + r.r) / 2 - W / 2) / k, cz = g.z + ((r.t + r.b) / 2 - H / 2) / (k * Math.sin(e)), hx = Math.min(6, (r.r - r.l) / k / 2 - .25), hz = Math.min(4.2, (r.b - r.t) / k / Math.sin(e) / 2 - .5);
    const b = { x0: Math.max(-HX + .1, cx - hx), x1: Math.min(HX - .1, cx + hx), z0: Math.max(-HZ + .1, cz - hz), z1: Math.min(HZ - .1, cz + hz) };
    if (b.x1 - b.x0 < 4) { const m = clamp((b.x0 + b.x1) / 2, -HX + 2.1, HX - 2.1); b.x0 = m - 2; b.x1 = m + 2; } if (b.z1 - b.z0 < 4) { const m = clamp((b.z0 + b.z1) / 2, -HZ + 2.1, HZ - 2.1); b.z0 = m - 2; b.z1 = m + 2; }
    return b;
  }
  function placeDie() {
    const b = region(), p = pieces[active], c = p ? slot(p) : new THREE.Vector3(99, 0, 99), mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2, wx = (b.x1 - b.x0) * .22, wz = (b.z1 - b.z0) * .24;
    let best = null, bd = -1; for (const [x, z] of [[0, 0], [-1, 1], [1, 1], [-1, -1], [1, -1], [0, 1], [0, -1]]) { const q = [mx + x * wx, mz + z * wz], d = Math.min(2.6, Math.hypot(q[0] - c.x, q[1] - c.z)); if (d > bd + .01) { bd = d; best = q; } }
    dieHome.set(best[0], 1.75, best[1]);
  }

  const api = {
    canvas, sound: snd,
    set insets(f) { insets = f; },
    start(players, from) {
      pieces.forEach(p => scene.remove(p.g)); anims = [];
      pieces = players.map(p => { const a = animal(p.emoji === '🦁' ? 1 : 0); a.g.userData.body.rotation.set(LEAN, 0, 0); scene.add(a.g); return { g: a.g, f: a.f, pos: p.pos, s: 1, busy: false, yaw: 0, mood: null }; }); pieces.forEach(p => { p.g.position.copy(slot(p)); p.s = small(p); });
      paint(from); active = 0; mode = 'auto'; user = null; lean = 0; card.visible = false; cardS = null; api.clearPath(); dieState = 'hidden'; die.visible = false; dieRing.visible = false; Object.values(petals).forEach(s => { s.list = []; s.m.visible = false; });
      snd.unlock(); on = true; resize(); lookAtPiece(); onView && onView(isClose()); const g = goalView();
      if (calm) { cur = g; } else { cur = { x: 0, z: -2, d: fitD * 1.5 }; intro = 1.5; }
      last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
    },
    stop() { on = false; cancelAnimationFrame(raf); anims = []; },
    turn(i, pending) { active = i; user = null; lookAtPiece(); cover(here, pieces[i].pos, .02, 1.06); api.clearPath(); if (pending != null) cover(goal, pending, .025, 1.06); dieState = pending != null ? 'hidden' : 'wait'; if (dieState === 'wait') { placeDie(); if (!die.visible) { die.visible = true; die.position.copy(dieHome).setY(6); } dieAnim = null; } else die.visible = false; },
    dieHide() { dieState = 'hidden'; die.visible = false; dieRing.visible = false; },
    dieWait() { user = null; dieState = 'wait'; die.visible = true; placeDie(); },
    // さいころを振る。dir：指ではじいた向き（なければおまかせ）
    roll(value, dir) {
      user = null; dieState = 'roll'; die.visible = true; dieRing.visible = false; placeDie(); const box = region(), p0 = die.position.clone(), me = pieces[active], keep = [];
      for (let n = me.pos; n <= Math.min(101, me.pos + 6); n++) keep.push(at(n));
      const stand = pieces.map(p => p.g.position); let best = null, score = 1e9;
      for (let i = 0; i < 70 && score > 0; i++) {
        const a = dir ? Math.atan2(dir.z, dir.x) + rnd(-.5, .5) : rnd(0, Math.PI * 2), sp = rnd(5, 9), from = new THREE.Vector3(clamp(p0.x, box.x0 + 1.2, box.x1 - 1.2), 2.6, clamp(p0.z, box.z0 + 1.2, box.z1 - 1.2)), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(0, 6), rnd(0, 6), rnd(0, 6)));
        const s = simulate(from, new THREE.Vector3(Math.cos(a) * sp, rnd(1, 4), Math.sin(a) * sp), new THREE.Vector3(Math.sin(a) * rnd(9, 17), rnd(-7, 7), -Math.cos(a) * rnd(9, 17)), q, box); if (!s.ok) continue;
        let c = s.dur < .9 ? 2 : s.dur > 3 ? 2 : 0; if (s.rec.some(f => f[1] < 2.2 && stand.some(m => Math.hypot(f[0] - m.x, f[2] - m.z) < 1.05))) c += 8; if (!isClose() && Math.abs(s.end.x) < 2.7 && s.end.z > -.6 && s.end.z < 2.6) c += 3; if (keep.some(k => Math.hypot(s.end.x - k.x, s.end.z - k.z) < 1.15)) c += 3;
        if (c < score) { score = c; best = s; best.q0 = q; best.from = from; }
      }
      if (!best) { best = { rec: [[p0.x, DIE / 2, p0.z, 0, 0, 0, 1]], hits: [], face: new THREE.Vector3(0, 1, 0), flat: new THREE.Quaternion(), end: new THREE.Vector3(p0.x, DIE / 2, p0.z), dur: .1, q0: new THREE.Quaternion(), from: p0 }; }
      const R = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...NORMAL[value]), best.face), qs = die.quaternion.clone(), q0 = best.q0.clone().multiply(R), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), axis = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), WIND = .32; let hi = 0;
      return new Promise(res => {
        run((WIND + best.dur + .45) * 1000, (_, s) => {
          if (s < WIND) { const k = ease(s / WIND); die.position.lerpVectors(p0, best.from, k); die.quaternion.slerpQuaternions(qs, q0, k).multiply(qa.setFromAxisAngle(axis, k * Math.PI * 4)); return; }   // 手の中でひと振り
          const t = s - WIND, f = Math.min(best.rec.length - 1, t * 120), i = Math.floor(f), A = best.rec[i], B = best.rec[Math.min(best.rec.length - 1, i + 1)], u = f - i;
          while (hi < best.hits.length && best.hits[hi][0] <= t) { snd.knock(.15 + best.hits[hi][1] * .75, 620, .08); hi++; }
          die.position.set(lerp(A[0], B[0], u), lerp(A[1], B[1], u), lerp(A[2], B[2], u)); qa.set(A[3], A[4], A[5], A[6]); qb.set(B[3], B[4], B[5], B[6]); die.quaternion.slerpQuaternions(qa, qb, u);
          const c = clamp((t - best.dur + .12) / .16, 0, 1); if (c) { die.quaternion.slerp(best.flat, c); die.position.lerp(best.end, c); } die.quaternion.multiply(R);
          lean = clamp(Math.min(t * 2.2, (best.dur + .45 - t) * 4), 0, 1) * (calm ? 0 : 1);
          if (t > best.dur) { dieRing.visible = true; dieRing.position.set(best.end.x, .03, best.end.z); const z = 1.5 + (t - best.dur) * 2.4; dieRing.scale.set(z, 1, z); dieRing.material.opacity = 1 - (t - best.dur) / .45; }
        }, () => { lean = 0; dieRing.visible = false; dieState = 'rest'; res(); });
      });
    },
    clearPath() { goal.visible = false; steps.forEach(s => { s.visible = false; }); },
    path(from, to, warp) { api.clearPath(); if (!warp) for (let n = from + 1, i = 0; n < to && i < steps.length; n++, i++) { cover(steps[i], n, .015, .94); steps[i].userData.k = i; } cover(goal, to, .025, 1.06); },
    // クイズ：歌人の絵が盤から起き上がる
    quiz(n) {
      user = null; const a = at(n), ar = drawCard(n), h = clamp(105 / ppu(isClose() ? nearD : fitD), 1.7, 3), w = h * ar; cardMesh.scale.set(w, h, 1); cardMesh.position.set(0, h / 2, 0); cardMesh.geometry.computeBoundingSphere();
      card.position.set(clamp(a.x, -HX + w / 2, HX - w / 2), .02, a.z - .1); card.visible = true; cardS = { open: 0, to: 1, spin: 0, ok: null }; focus = { x: a.x, z: a.z, tall: h + .6 };
      if (Math.hypot(die.position.x - a.x, die.position.z - a.z) < 1.6) { die.visible = false; dieState = 'hidden'; }
    },
    answer(ok) { pieces[active].mood = { ok, at: clock }; if (cardS) { cardS.ok = ok; if (ok) cardS.spin = 1; else cardS.to = .08; } },
    quizEnd() { if (pieces[active]) pieces[active].mood = null; if (cardS) cardS.to = 0; lookAtPiece(); },
    place(i, pos) { const p = pieces[i]; p.pos = pos; p.g.position.copy(slot(p)); },
    hop(i, pos, ms) {
      const p = pieces[i], a = p.g.position.clone(); p.pos = pos; p.busy = true; p.foot = !p.foot; const b = slot(p), dur = Math.min(ms * .92, 260); cover(here, pos, .02, 1.06); lookAtPiece(); steps.forEach(s => { const c = at(pos); if (s.visible && Math.hypot(s.position.x - c.x, s.position.z - c.z) < .1) s.visible = false; });
      run(dur, k => { p.g.position.lerpVectors(a, b, k); p.g.position.y = Math.sin(k * Math.PI) * .75; p.yawTo = clamp(Math.atan2(b.x - a.x, b.z - a.z), -1.25, 1.25); p.air = Math.sin(k * Math.PI); }, () => { p.g.position.copy(b); p.air = 0; p.busy = false; p.walkEnd = clock + .3; snd.knock(.3, 420, .05); run(130, k => { const s = 1 - Math.sin(k * Math.PI) * .14; p.squash = s; }, () => { p.squash = 1; }); });
    },
    // ワープ：くるくる回って舞い上がり、行き先に降りる
    warp(i, pos) {
      const p = pieces[i], a = p.g.position.clone(), b0 = p.g.userData.body; p.busy = true;
      return new Promise(res => { run(520, k => { p.g.position.y = ease(k) * 7; b0.rotation.y = k * k * Math.PI * 6; p.warp = 1 - k * k * .7; }, () => { p.pos = pos; cover(here, pos, .02, 1.06); lookAtPiece(); const b = slot(p); run(620, k => { p.g.position.set(b.x, 7 * Math.pow(1 - k, 2), b.z); b0.rotation.y = Math.pow(1 - k, 2) * Math.PI * 6; p.warp = .3 + .7 * k; }, () => { p.g.position.copy(b); b0.rotation.y = 0; p.warp = 1; p.busy = false; snd.knock(.6, 320, .09); res(); }); }); });
    },
    cheer(i) { pieces[i].mood = { ok: true, goal: true, at: clock }; },
    petals(kind) {
      const s = petals[kind], n = calm ? 40 : kind === 'cherry' ? 160 : 70, k = isClose() ? { x: cur.x, w: 6 } : { x: 0, w: 11 };
      s.list = Array.from({ length: n }, () => ({ x: k.x + rnd(-k.w, k.w), z: rnd(-7, 7), y: isClose() ? rnd(4, 11) : rnd(6, 15), v: rnd(1.7, 3.1), s: kind === 'cherry' ? rnd(.22, .4) : rnd(.4, .7), a: rnd(0, 6.3), b: rnd(1.5, 3.5), r: rnd(0, 6.3), life: rnd(2, 4) })); s.m.visible = true;
    },
    get close() { return isClose(); },
    toggleView() { mode = isClose() ? 'fit' : 'near'; user = null; if (dieState === 'wait') placeDie(); return isClose(); },
    resize,
    debug: { die, cam, pieces: () => pieces, simulate, region, focus: () => focus, state: () => dieState, toPx: (x, y, z) => toPx(cam, x, y, z), at },
  };

  /* ───────── 毎コマ ───────── */
  let on = false, raf = 0, last = 0, clock = 0; const spin = new THREE.Quaternion(), eul = new THREE.Euler();
  function tick(now) {
    if (!on) return; raf = requestAnimationFrame(tick); const dt = Math.min(.05, (now - last) / 1000); last = now; clock += dt;
    for (const a of [...anims]) { a.t += dt * 1000; const k = Math.min(1, a.t / a.ms); a.fn(k, a.t / 1000); if (k >= 1) { anims.splice(anims.indexOf(a), 1); a.done && a.done(); } }
    pieces.forEach((p, i) => { if (!p.busy) { const t = slot(p), k = 1 - Math.exp(-dt * 9); p.g.position.lerp(t, k); } pose(p, i, now, dt); p.s = lerp(p.s, small(p), 1 - Math.exp(-dt * 9)); const s = p.s * (p.warp ?? 1), q = p.squash ?? 1; p.g.scale.set(s * (2 - q), s * q, s * (2 - q)); });
    if (dieState === 'wait') { const k = 1 - Math.exp(-dt * 6); V.copy(dieHome); V.y += Math.sin(clock * 2.2) * .14; die.position.lerp(V, k); eul.set(.62 + Math.sin(clock * .7) * .25, clock * .9, .35); die.quaternion.slerp(spin.setFromEuler(eul), k); dieRing.visible = true; dieRing.position.set(dieHome.x, .03, dieHome.z); const z = 1.7 + Math.sin(clock * 4) * .14; dieRing.scale.set(z, 1, z); dieRing.material.opacity = .75; }
    const pulse = .72 + Math.sin(clock * 5) * .28; here.material.opacity = pulse; goal.material.opacity = pulse; steps.forEach(s => { s.material.opacity = .2 + Math.max(0, Math.sin(clock * 5 - (s.userData.k || 0) * .8)) * .32; });
    if (cardS) { cardS.open += (cardS.to - cardS.open) * (1 - Math.exp(-dt * 8)); if (cardS.spin > 0) cardS.spin = Math.max(0, cardS.spin - dt / .8); cardIn.rotation.set(-Math.PI / 2 + cardS.open * (Math.PI / 2 - .3), 0, 0); cardIn.rotation.order = 'YXZ'; cardIn.rotation.y = ease(1 - cardS.spin) * (cardS.ok ? Math.PI * 2 : 0); if (cardS.to === 0 && cardS.open < .03) { card.visible = false; cardS = null; } }
    for (const key in petals) {
      const s = petals[key]; if (!s.m.visible) continue; let alive = 0;
      for (let i = 0; i < MAXP; i++) { const p = s.list[i]; if (!p || p.life <= 0) { dummy.scale.setScalar(0); } else { alive++; if (p.y > .03) { p.y -= p.v * dt; p.a += dt * p.b; dummy.position.set(p.x + Math.sin(p.a) * .6, Math.max(.03, p.y), p.z + Math.cos(p.a * .7) * .4); dummy.rotation.set(-Math.PI / 2 + Math.sin(p.a) * .9, p.r + p.a * .5, Math.cos(p.a) * .8); if (p.y <= .03) { p.fx = dummy.position.x; p.fz = dummy.position.z; } } else { p.life -= dt; dummy.position.set(p.fx, .03 + i * .0003, p.fz); dummy.rotation.set(-Math.PI / 2, 0, p.r); } dummy.scale.setScalar(p.s * Math.min(1, p.life * 2)); } dummy.updateMatrix(); s.m.setMatrixAt(i, dummy.matrix); }
      s.m.instanceMatrix.needsUpdate = true; if (!alive) s.m.visible = false;
    }
    const g = goalView(), k = 1 - Math.exp(-dt * (intro > 0 ? 2.6 : drag ? 30 : 4.2)); intro = Math.max(0, intro - dt); cur.x += (g.x - cur.x) * k; cur.z += (g.z - cur.z) * k; cur.d += (g.d - cur.d) * k; aim(cam, cur.x, cur.z, cur.d, elev());
    renderer.render(scene, cam);
  }

  /* ───────── 指・マウス：ずらす・広げる・押す ───────── */
  const pts = new Map(); let drag = false, moved = 0, tapped = false, dieGrab = null, pinch = 0; const ray = new THREE.Raycaster(), nd = new THREE.Vector2();
  const hit = (x, y) => { const r = canvas.getBoundingClientRect(); nd.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2); ray.setFromCamera(nd, cam); if (die.visible && dieState === 'wait' && ray.ray.distanceToPoint(die.position) < DIE * .85) return { die: true }; const h = ray.intersectObject(paper)[0]; if (!h) return {}; const u = h.uv.x * 100, v = (1 - h.uv.y) * 100, c = Object.values(coords).find(o => u >= o.left && u <= o.left + o.width && v >= o.top && v <= o.top + o.height); return { sq: c ? c.index : null }; };
  const take = () => { if (!user) user = { ...goalView() }; };
  const settle = () => { user.d = clamp(user.d, Math.min(nearD, fitD) * .62, fitD * 1.02); const hw = W / ppu(user.d) / 2; user.x = clamp(user.x, -Math.max(0, HX + 1 - hw), Math.max(0, HX + 1 - hw)); user.z = clamp(user.z, -HZ, HZ); };
  canvas.addEventListener('pointerdown', e => { if (pts.size > 1) return; canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) { moved = 0; tapped = false; dieGrab = hit(e.clientX, e.clientY).die ? { x: e.clientX, y: e.clientY } : null; } else { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); dieGrab = null; } });
  canvas.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') { const h = hit(e.clientX, e.clientY); canvas.style.cursor = h.die || h.sq != null ? 'pointer' : 'grab'; } return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.hypot(dx, dy); if (dieGrab || dieState === 'roll' || moved < 8) return; drag = true; take(); const k = ppu(user.d);
    if (pts.size === 1) { user.x -= dx / k; user.z -= dy / (k * Math.sin(elev())); } else { const [a, b] = [...pts.values()], n = Math.hypot(a.x - b.x, a.y - b.y); user.d *= pinch / Math.max(20, n); pinch = n; } settle();
  });
  const up = e => {
    const p = pts.get(e.pointerId); if (!p) return; const multi = pts.size > 1; pts.delete(e.pointerId); if (pts.size) return; const was = drag; drag = false; if (e.type === 'pointercancel') { dieGrab = null; return; }
    if (dieGrab) { const dx = e.clientX - dieGrab.x, dy = e.clientY - dieGrab.y; dieGrab = null; onDie(Math.hypot(dx, dy) > 24 ? { x: dx, z: dy } : null); return; }
    if (was || multi || moved >= 8) { if (dieState === 'wait') placeDie(); return; } tapped = true;
  };
  // マスを開くのは click で行う（pointerup で開くと、続けて起きる click が、開いた画面の背景を押したことになって閉じてしまう）
  canvas.addEventListener('click', e => { if (!tapped) return; tapped = false; const h = hit(e.clientX, e.clientY); if (h.sq != null) onSquare(h.sq); });
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); if (dieState === 'roll') return; take(); user.d *= Math.exp(clamp(e.deltaY, -120, 120) * .0016); settle(); }, { passive: false });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); });
  return api;
}
