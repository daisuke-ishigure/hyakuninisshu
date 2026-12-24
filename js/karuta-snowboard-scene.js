/* 百人一首 スノーボード・ハーフパイプの3D（ハーフパイプ・雪山・空・雪けむり・カメラ・選手の向き）。
   ルールと動きの計算は js/karuta-snowboard-core.js。ここは、その結果（滑り r）を毎フレーム絵にするだけで、得点には関わらない。
   座標：コースのグループ pipe の中では x が横（＋は進む向きの左）・y が底からの高さ・z が下る距離 s。pipe ごと SLOPE だけ下り坂に傾ける。
   コースは終わりがない：雪面・旗・観客・木は同じ並びのくり返しで、選手といっしょに一定の間隔ずつ前へ送る（つなぎ目は見えない）。 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as C from './karuta-snowboard-core.js?20261224-13';
import { figure, applyPose, poseFor, setExpr, canvasTex } from './karuta-snowboard-figure.js?20261224-13';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = C.clamp, lerp = C.lerp, rnd = (a, b) => a + Math.random() * (b - a), smooth = p => p * p * (3 - 2 * p);
const { FLAT, RAD, LIPX, LIPY, EDGE } = C, BODY = .55;   // BODY … 板から体の真ん中まで（回転の中心）
const surfY = x => { const a = Math.abs(x); return a <= FLAT ? 0 : a >= LIPX ? LIPY : RAD - Math.sqrt(Math.max(0, RAD * RAD - (a - FLAT) ** 2)); };
const PERIOD = 40;   // 景色のくり返しの長さ（m）

/* ── 雪けむり・紙ふぶき ── */
const PMAX = 3200;
function makeParticles(parent) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(PMAX * 3), col = new Float32Array(PMAX * 4), size = new Float32Array(PMAX);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 4)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: { value: 600 } },
    vertexShader: 'attribute vec4 aCol; attribute float aSize; uniform float uH; varying vec4 vC; void main(){ vC = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = min(120., aSize * uH * projectionMatrix[1][1] / max(.5, -mv.z)); }',
    fragmentShader: 'varying vec4 vC; void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; gl_FragColor = vec4(vC.rgb, vC.a * (1. - d * d)); \n#include <colorspace_fragment>\n}' });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5; parent.add(pts);
  const list = Array.from({ length: PMAX }, () => ({ life: 0 })); let head = 0;
  return {
    m, clear() { list.forEach(p => { p.life = 0; }); },
    add(x, y, z, vx, vy, vz, life, s, c = [1, 1, 1], a = .85, grav = 7) { Object.assign(list[head], { x, y, z, vx, vy, vz, life, max: life, s, c, a, grav }); head = (head + 1) % PMAX; },
    step(dt) {
      let n = 0;
      for (const p of list) {
        if (p.life <= 0) continue; p.life -= dt; p.vy -= p.grav * dt; const k = 1 - dt * (p.grav < 5 ? 1.3 : .9); p.vx *= k; p.vz *= k; if (p.grav < 5) p.vy = Math.max(p.vy, -1.5);
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.life <= 0 || p.y < surfY(p.x) - .12) { p.life = 0; continue; }
        const q = p.life / p.max; pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z; col[n * 4] = p.c[0]; col[n * 4 + 1] = p.c[1]; col[n * 4 + 2] = p.c[2]; col[n * 4 + 3] = p.a * Math.min(1, q * 1.8); size[n] = p.s * (p.grav >= 5 ? 1.9 - q * .9 : 1); n++;
      }
      g.setDrawRange(0, n); ['position', 'aCol', 'aSize'].forEach(k => { g.attributes[k].needsUpdate = true; });
    },
  };
}

export function createScene(canvas, { reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  let ratio = Math.min(2, window.devicePixelRatio || 1); renderer.setPixelRatio(ratio);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xc4dcf0, 60, 230);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .55; pm.dispose();
  const camera = new THREE.PerspectiveCamera(42, 1, .1, 3200), pipe = new THREE.Group(); pipe.rotation.x = C.SLOPE; scene.add(pipe);
  const SUN = v3(.5, .74, -.42).normalize();
  scene.add(new THREE.HemisphereLight(0xdbeaff, 0xb9cde6, 1.15));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02; Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 60 }); scene.add(sun, sun.target);

  /* ── 遠くの景色：カメラといっしょに動く ── */
  const far = new THREE.Group(); scene.add(far);
  const cloudBlob = (g, x, y, r, a, w) => [x, x - w, x + w].forEach(X => { const q = g.createRadialGradient(X, y, 0, X, y, r); q.addColorStop(0, `rgba(255,255,255,${a})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(X - r, y - r, r * 2, r * 2); });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2600, 40, 20), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false, map: canvasTex(2048, 1024, (g, w, h) => {
    const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, '#0f57b4'); r.addColorStop(.28, '#2f86dc'); r.addColorStop(.43, '#7dbdf0'); r.addColorStop(.5, '#cfe6f6'); r.addColorStop(1, '#dcebf6'); g.fillStyle = r; g.fillRect(0, 0, w, h);
    for (let c = 0; c < 20; c++) { const cx = Math.random() * w, cy = h * rnd(.24, .43), s = rnd(12, 34); for (let i = 0; i < 24; i++) cloudBlob(g, cx + rnd(-4, 4) * s, cy + rnd(-.5, .4) * s, s * rnd(.5, 1.2), .3, w); }
  }) })); sky.renderOrder = -10; far.add(sky);
  // 山なみ：起伏（ノイズの重ね合わせ）を方角ごとに手前から奥へたどり、見える斜面だけを1枚の帯に描いて、筒の内側に貼る
  {
    const perm = Array.from({ length: 256 }, (_, i) => i); let sd = 7; for (let i = 255; i > 0; i--) { sd = (sd * 16807) % 2147483647; const j = sd % (i + 1); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    const GX = perm.map(v => Math.cos(v / 256 * 6.28318)), GY = perm.map(v => Math.sin(v / 256 * 6.28318)), at = (x, y) => perm[(perm[x & 255] + y) & 255];
    const noise = (x, y) => { const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, U = u * u * (3 - 2 * u), V = v * v * (3 - 2 * v), d = (i, j) => { const k = at(X + i, Y + j); return GX[k] * (u - i) + GY[k] * (v - j); }, a = d(0, 0), b = d(0, 1); return a + (d(1, 0) - a) * U + (b + (d(1, 1) - b) * U - a - (d(1, 0) - a) * U) * V; };
    const height = (x, z, r, oct) => { let h = 0, amp = .56, f = 1 / 520, w = 1; for (let o = 0; o < oct; o++) { const n = 1 - Math.min(1, Math.abs(noise(x * f + 31.7 + o * 9, z * f - 12.3)) * 1.9), q = n * n * w; h += q * amp; w = Math.min(1, q * 1.7); amp *= .5; f *= 2.07; } return -330 + clamp((r - 480) / 900, 0, 1) * 150 + h * (300 + clamp((r - 480) / 900, 0, 1) * 200); };
    const W = 2560, HH = 640, LO = -.34, HI = .28, L = [.62, .55, -.56], D = new Uint8Array(W * HH * 4), TX = new THREE.DataTexture(D, W, HH); {
      for (let i = 0; i < D.length; i += 4) { D[i] = 205; D[i + 1] = 224; D[i + 2] = 244; }   // 空の部分も明るい色にして、稜線のふちが黒ずまないようにする
      const mix = (a, b, k) => a + (b - a) * k;
      for (let i = 0; i < W; i++) {
        const a = i / W * 6.28318, sx = Math.sin(a), cz = Math.cos(a); let top = HH, last = null, edge = 0;   // top：ここより下はもう描いた
        for (let r = 480; r < 2100 && top > 0; r *= 1.006) {
          const x = sx * r, z = cz * r, h = height(x, z, r, 7), fy = (HI - h / r) / (HI - LO) * HH, y = Math.floor(fy); if (y >= top) continue;
          const e = r * .004, nx = (h - height(x + e, z, r, 7)) / e, nz = (h - height(x, z + e, r, 7)) / e, l = 1 / Math.sqrt(nx * nx + nz * nz + 1), lit = clamp((nx * L[0] + L[1] + nz * L[2]) * l * .95 + .22, 0, 1), rock = clamp((.66 - l) * 5 + noise(x * .05, z * .05) * 1.6, 0, 1) * .5, fog = clamp((r - 480) / 2600, 0, .6) + (1 - clamp((r - 480) / 2600, 0, .6)) * clamp(1 - (h + 330) / 260, 0, 1) * .85;
          const c = [mix(mix(120, 255, lit), mix(66, 126, lit), rock), mix(mix(160, 253, lit), mix(84, 128, lit), rock), mix(mix(214, 250, lit), mix(116, 140, lit), rock)], q = [196, 222, 242]; for (let k = 0; k < 3; k++) c[k] = mix(c[k], q[k], fog); last = last || c;
          for (let Y = Math.max(0, y); Y < top; Y++) { const o = (Y * W + i) * 4, t = (top - Y) / (top - y); for (let k = 0; k < 3; k++) D[o + k] = mix(last[k], c[k], t); D[o + 3] = 255; } top = Math.max(0, y); last = c; edge = 1 - (fy - y);
        }
        if (top < HH) D[(top * W + i) * 4 + 3] = edge * 255;
      }
    } TX.colorSpace = THREE.SRGBColorSpace; TX.flipY = true; TX.magFilter = TX.minFilter = THREE.LinearFilter; TX.needsUpdate = true; TX.wrapS = THREE.RepeatWrapping; TX.anisotropy = 4;
    const R = 1700, m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, (HI - LO) * R, 96, 1, true), new THREE.MeshBasicMaterial({ map: TX, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false })); m.renderOrder = -9; far.add(m);
  }
  // 雲の海
  const sea = new THREE.Mesh(new THREE.RingGeometry(240, 1500, 48, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, opacity: .95, map: canvasTex(1024, 1024, (g, w, h) => { for (let i = 0; i < 420; i++) { const a = Math.random() * 6.283, r = rnd(.2, .46) * w; cloudBlob(g, w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, rnd(18, 60), .5, 1e5); } }) })); sea.rotation.x = -Math.PI / 2; sea.position.y = -190; sea.renderOrder = -8; far.add(sea);

  /* ── ハーフパイプ：左右の雪原までを1枚の面で作る ── */
  const world = new THREE.Group(); pipe.add(world);
  const snowTex = (() => {
    const t = canvasTex(1024, 1024, (g, w, h) => {
      g.fillStyle = '#eef4fb'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) { g.fillStyle = `rgba(120,160,205,${rnd(.05, .13)})`; g.fillRect(0, y, w, rnd(1, 3)); }   // 圧雪車のすじ（コースを横切る向き）
      for (let i = 0; i < 9000; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.55)' : 'rgba(110,150,200,.13)'; const s = rnd(1, 4); g.fillRect(Math.random() * w, Math.random() * h, s, s); }
      g.lineCap = 'round'; for (let i = 0; i < 34; i++) { const x = rnd(0, w), y = rnd(0, h); [0, h, -h].forEach(o => { g.strokeStyle = 'rgba(105,150,205,.17)'; g.lineWidth = 5; g.beginPath(); g.moveTo(x, y + o); g.quadraticCurveTo(x + 130, y + 90 + o, x + 300, y + 60 + o); g.stroke(); }); }   // 前の選手のすべったあと
    }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
  })();
  const cross = (() => {   // 断面 [x, y, 法線x, 法線y, 横の長さ]
    const o = [], half = []; for (let i = 0; i <= 4; i++) half.push([FLAT * i / 4, 0, 0, 1]); for (let i = 1; i <= 22; i++) { const a = C.TOPA * i / 22; half.push([FLAT + RAD * Math.sin(a), RAD * (1 - Math.cos(a)), -Math.sin(a), Math.cos(a)]); }
    half.push([LIPX + .001, LIPY, -.7, .7], [LIPX + .16, LIPY + .1, 0, 1], [LIPX + 2, LIPY + .1, 0, 1], [LIPX + 6.5, LIPY + .1, 0, 1], [LIPX + 8, LIPY - .3, .4, .9], [LIPX + 13, LIPY - 3, .4, .9], [LIPX + 22, LIPY - 4.2, 0, 1], [LIPX + 40, LIPY - 3, 0, 1], [LIPX + 70, LIPY + 2, 0, 1], [LIPX + 120, LIPY + 12, 0, 1]);
    for (let i = half.length - 1; i > 0; i--) { const [x, y, a, b] = half[i]; o.push([-x, y, -a, b]); } half.forEach(h => o.push(h)); let l = 0; o.forEach((p, i) => { if (i) l += Math.hypot(p[0] - o[i - 1][0], p[1] - o[i - 1][1]); p.push(l); }); return o;
  })();
  {
    const pos = [], nor = [], uv = [], ix = [], n = cross.length, rows = 50, Z0 = -40, DZ = 5;
    for (let r = 0; r <= rows; r++) { const z = Z0 + r * DZ; cross.forEach(([x, y, a, b, l]) => { const k = clamp((Math.abs(x) - LIPX - 14) / 16, 0, 1), w = k * (Math.sin(z / PERIOD * 6.283 + x * .09) * 1.5 + Math.sin(z / PERIOD * 12.566 - x * .21) * .7); pos.push(x, y + w, z); nor.push(a - k * .1 * Math.cos(z / PERIOD * 6.283 + x * .09), b, -k * .24 * Math.cos(z / PERIOD * 6.283 + x * .09)); uv.push(l / 5, z / 5); }); }
    for (let r = 0; r < rows; r++) for (let c = 0; c < n - 1; c++) { const a = r * n + c, d = a + n; ix.push(a, d, a + 1, a + 1, d, d + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: snowTex, color: 0xffffff, emissive: 0xc4dcff, emissiveMap: snowTex, emissiveIntensity: .3, roughness: .8, envMapIntensity: .5 })); m.receiveShadow = true; m.frustumCulled = false; world.add(m);
    // 青い線：縁にそう2本と、10m ごとにパイプを横切る線（本物のハーフパイプと同じ、雪にかいた目じるし）
    const lp = [], li = []; const quad = (a, b, c, d) => { const o = lp.length / 3; [a, b, c, d].forEach(p => lp.push(...p)); li.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); };
    [-1, 1].forEach(s => quad([s * (LIPX + .05), LIPY + .06, Z0], [s * (LIPX + .05), LIPY + .06, 210], [s * (LIPX + .3), LIPY + .125, Z0], [s * (LIPX + .3), LIPY + .125, 210]));
    for (let z = Z0; z < 210; z += 10) for (let c = 0; c < cross.length - 1; c++) { const A = cross[c], B = cross[c + 1]; if (Math.max(Math.abs(A[0]), Math.abs(B[0])) > LIPX + .01) continue; const e = .012; quad([A[0] + A[2] * e, A[1] + A[3] * e, z - .07], [A[0] + A[2] * e, A[1] + A[3] * e, z + .07], [B[0] + B[2] * e, B[1] + B[3] * e, z - .07], [B[0] + B[2] * e, B[1] + B[3] * e, z + .07]); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setIndex(li); const lm = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: 0x3d8fe0, transparent: true, opacity: .55, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); lm.frustumCulled = false; lm.renderOrder = 1; world.add(lm);
  }
  // 木・旗・横断幕・観客：40m ごとに同じ並び
  const std = (color, roughness = .8, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o }), cyl = new THREE.CylinderGeometry(1, 1, 1, 10), _o = new THREE.Object3D(), groundY = x => { const a = Math.abs(x) - LIPX, t = [[8, -.3], [13, -3], [22, -4.2], [40, -3], [70, 2], [120, 12]]; for (let i = 1; i < t.length; i++) if (a <= t[i][0]) return LIPY + lerp(t[i - 1][1], t[i][1], clamp((a - t[i - 1][0]) / (t[i][0] - t[i - 1][0]), 0, 1)); return LIPY + 12; };
  const inst = (geo, mat, list, shadow = false) => { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([x, y, z, k, ry = 0], i) => { _o.position.set(x, y, z); _o.rotation.set(0, ry, 0); _o.scale.setScalar(k); _o.updateMatrix(); m.setMatrixAt(i, _o.matrix); }); m.frustumCulled = false; m.castShadow = shadow; world.add(m); return m; };
  const BLOCKS = [-1, 0, 1, 2, 3, 4], repeat = list => BLOCKS.flatMap(b => list.map(([x, y, z, ...r]) => [x, y, z + b * PERIOD, ...r]));
  {
    const t = []; for (let i = 0; i < 46; i++) { const s = i % 2 ? 1 : -1, x = s * (LIPX + 15 + Math.random() ** 1.5 * 85), z = Math.random() * PERIOD; t.push([x, groundY(x) - .6, z, rnd(.8, 1.8), Math.random() * 6]); }
    const cone = (r, h, y) => { const g = new THREE.ConeGeometry(r, h, 9); g.translate(0, y, 0); return g; };
    const L = repeat(t); inst(mergeGeometries([cone(1.7, 2.2, 2), cone(1.35, 2, 3.3), cone(.95, 1.8, 4.5)]), std(0x2d5f4c, .95), L); inst(mergeGeometries([cone(1.25, 1.5, 2.55), cone(1, 1.35, 3.8), cone(.75, 1.4, 4.85)]), std(0xf4f9ff, .9), L); const tr = new THREE.CylinderGeometry(.2, .3, 1.6, 7); tr.translate(0, .6, 0); inst(tr, std(0x5d4433, .95), L);
  }
  const nobori = (text, bg) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .8, map: canvasTex(128, 430, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '900 78px "Noto Sans JP", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; [...text].forEach((ch, i) => g.fillText(ch, w / 2, 56 + i * (h - 112) / (text.length - 1))); }) });
  {
    const A = [], Bb = [], pole = []; for (let i = 0; i < 4; i++) [-1, 1].forEach(s => { const x = s * (LIPX + 6.6), z = i * 10 + 5; pole.push([x, LIPY + 1.8, z, 1]); (i % 2 ? A : Bb).push([x, LIPY + 2.15, z + .45, 1, s > 0 ? -Math.PI / 2 : Math.PI / 2]); });
    const fg = new THREE.PlaneGeometry(.8, 2.7), pg = new THREE.CylinderGeometry(.03, .03, 3.6, 7); inst(pg, std(0xffffff, .5), repeat(pole)); inst(fg, nobori('百人一首', '#d42a3c'), repeat(A)); inst(fg, nobori('かるた', '#2a5cc8'), repeat(Bb));
    const ban = canvasTex(1024, 128, (g, w, h) => { g.fillStyle = '#15346f'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '900 84px "Noto Sans JP", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('HYAKUNIN ISSHU  HALFPIPE', w / 2, h / 2 + 6); g.fillStyle = '#ffd24a'; g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8); });
    const bg = new THREE.PlaneGeometry(9, 1.1); inst(bg, new THREE.MeshStandardMaterial({ map: ban, roughness: .7 }), repeat([-1, 1].map(s => [s * (LIPX + 2.6), LIPY + .65, 20, 1, s > 0 ? -Math.PI / 2 : Math.PI / 2])));
  }
  const crowd = (() => {
    const q = []; [-1, 1].forEach(s => { for (let i = 0; i < 24; i++) { const row = i % 3; q.push([s * (LIPX + 3.4 + row * .95), LIPY + .1 + row * .28, 8 + (i / 24) * 24 + rnd(-.3, .3), Math.random() < .5 ? 0 : 1, Math.random() * 6]); } });
    const seats = [-1, 0, 1, 2].flatMap(b => q.map(([x, y, z, t, k]) => ({ x, y, z: z + b * PERIOD, t, k }))), im = (geo, col) => { const m = new THREE.InstancedMesh(geo, std(0xffffff, .8), seats.length); seats.forEach((p, i) => m.setColorAt(i, new THREE.Color(col[p.t]))); m.frustumCulled = false; world.add(m); return m; };
    const pair = (r, x, y, z) => mergeGeometries([-1, 1].map(s => { const g = new THREE.SphereGeometry(r, 9, 7); g.translate(s * x, y, z); return g; }));
    const list = [[im(new THREE.CapsuleGeometry(.23, .3, 4, 10), [0xd42a3c, 0x2a5cc8]), .35], [im(new THREE.SphereGeometry(.34, 16, 12), [0xffffff, 0xf7b23a]), .9], [im(pair(.13, .26, .27, -.02), [0x202027, 0xd9692a]), .9], [im(pair(.065, .13, .03, .3), [0x1d1a18, 0x1d1a18]), .9]];
    return { list, seats, joy: 0, step(clock) { const h = .12 + this.joy * .4, sp = 4 + this.joy * 3; seats.forEach((p, i) => { const j = Math.abs(Math.sin(clock * sp + p.k)) * h; list.forEach(([m, y]) => { _o.position.set(p.x, p.y + y + j, p.z); _o.rotation.set(0, p.x > 0 ? -Math.PI / 2 : Math.PI / 2, 0); _o.scale.setScalar(1); _o.updateMatrix(); m.setMatrixAt(i, _o.matrix); }); }); list.forEach(([m]) => { m.instanceMatrix.needsUpdate = true; }); } };
  })();
  // 空気の中できらきら光る細かい雪
  const FL = 260, flake = (() => { const g = new THREE.BufferGeometry(), p = new Float32Array(FL * 3); for (let i = 0; i < FL; i++) { p[i * 3] = rnd(-9, 9); p[i * 3 + 1] = rnd(0, 12); p[i * 3 + 2] = rnd(0, 26); } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const m = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: .045, transparent: true, opacity: .85, depthWrite: false, fog: false })); m.frustumCulled = false; pipe.add(m); return m; })();

  // ゴール：パイプを横切る赤い線と、上にかかる門。最後のジャンプのあとだけ出す
  const goal = new THREE.Group(); goal.visible = false; pipe.add(goal);
  {
    const p = [], ix = [], L = cross.filter(c => Math.abs(c[0]) <= LIPX + .3); L.forEach(([x, y, a, b]) => p.push(x + a * .02, y + b * .02, -.35, x + a * .02, y + b * .02, .35)); for (let i = 0; i < L.length - 1; i++) { const o = i * 2; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xd42a3c, side: THREE.DoubleSide, transparent: true, opacity: .9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.renderOrder = 2; goal.add(m);
    const W = LIPX + 1, red = std(0xd42a3c, .5); [-1, 1].forEach(s => { const q = new THREE.Mesh(new THREE.CylinderGeometry(.2, .24, 5, 14), red); q.position.set(s * W, LIPY + 2.4, 0); q.castShadow = true; goal.add(q); });
    const ban = canvasTex(1024, 128, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#1c2436'; for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 && (i < 8 || i > 23)) c.fillRect(i * 32, j * 32, 32, 32); c.fillStyle = '#d42a3c'; c.fillRect(256, 0, 512, h); c.fillStyle = '#fff'; c.font = '900 100px "Noto Sans JP", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('GOAL', w / 2, h / 2 + 8); });
    const b = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, W / 4), new THREE.MeshStandardMaterial({ map: ban, roughness: .7, side: THREE.DoubleSide })); b.rotation.y = Math.PI; b.position.set(0, LIPY + 4.1, 0); goal.add(b);
  }

  const parts = makeParticles(pipe);
  const riders = [figure(0), figure(1)]; riders.forEach(f => { pipe.add(f.root); f.root.visible = false; });

  /* ── 板のあと（すべった線） ── */
  const TN = 220, trail = (() => {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(TN * 6), ix = []; for (let i = 0; i < TN - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x7fa6d2, transparent: true, opacity: .5, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.frustumCulled = false; m.renderOrder = 2; pipe.add(m); const pts = [];
    return {
      clear() { pts.length = 0; g.setDrawRange(0, 0); },
      add(p, side, w, cut) { const l = pts[pts.length - 1]; if (l && !cut && l.c.distanceToSquared(p) < .03) return; if (pts.length >= TN) pts.shift(); pts.push({ c: p.clone(), a: p.clone().addScaledVector(side, w), b: p.clone().addScaledVector(side, -w), cut });
        pts.forEach((q, i) => { const n = pts[i + 1], z = q.cut || (n && n.cut && false); const A = z ? q.c : q.a, B = z ? q.c : q.b; pos.set([A.x, A.y, A.z, B.x, B.y, B.z], i * 6); }); g.attributes.position.needsUpdate = true; g.setDrawRange(0, Math.max(0, pts.length - 1) * 6); },
      lift() { const l = pts[pts.length - 1]; if (l) l.lift = true; }, pts,
    };
  })();

  /* ── 選手を置く ── */
  let clock = 0, who = 0, ride = null, party = null;
  const Q = { q: new THREE.Quaternion(), sw: 0, swT: null, hit: 0, hand: false, fall: null, pop: 0, lean: 0, turn: 0, face: 0, cap: 0, power: 0 };
  const X = v3(), Y = v3(), Z = v3(), N0 = v3(), F0 = v3(), PO = v3(), U1 = v3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), UP = v3(0, 1, 0), AZ = v3(0, 0, 1);
  const basis = (f, u, out) => { X.copy(f).normalize(); Y.copy(u).addScaledVector(X, -u.dot(X)).normalize(); Z.crossVectors(X, Y); return out.setFromRotationMatrix(_m.makeBasis(X, Y, Z)); };
  function surface(r) { const p = C.profile(r.w); PO.set(p.x, p.y, r.s); N0.set(-p.sg * Math.sin(p.a), Math.cos(p.a), 0); F0.set(Math.cos(p.a) * r.vw, p.sg * Math.sin(p.a) * r.vw, r.vs); return p; }
  function airPose(r) {   // 空中の向き。psi … 回った角度（core）。つねに、飛び出した向きから始まり、着地する壁の向きに合って終わる
    const a = r.air, t = a.trick, p = clamp(a.t / a.T, 0, 1), sd = r.side, v = Math.sqrt(2 * C.AIR_G * a.h), a0 = Math.atan2(r.vs, v), e = smooth(p), grab = t.kind === 'grab';
    const H = grab ? a0 + (Math.PI - 2 * a0) * e : a0 - sd * a.psi - 2 * a0 * e, up = Math.sin(Math.PI * p) ** .8, big = Math.min(1, Math.abs(t.rot) / 1080);
    N0.set(-sd, 0, 0).applyAxisAngle(AZ, -sd * (Math.PI / 2 - C.TOPA)); U1.copy(N0).multiplyScalar(1 - .6 * up).addScaledVector(UP, .6 * up).addScaledVector(AZ, Math.sin(p * Math.PI * 2) * .22 * big).normalize();
    _q2.setFromUnitVectors(N0, U1); F0.set(0, Math.cos(H), Math.sin(H)).applyQuaternion(_q2); basis(F0, U1, _q);
    if (a.leanX) _q.multiply(_q2.setFromAxisAngle(v3(0, 0, 1), -a.leanX * .8));
    if (a.t < .4) _q.multiply(_q2.setFromAxisAngle(AZ, .32 * Math.sin(Math.PI * clamp(a.t / .4, 0, 1))));   // けり上げた直後は、板の先が先に上がる
    if (a.phi) _q.premultiply(_q2.setFromAxisAngle(v3(.18, 0, 1).normalize(), sd * a.phi));
    PO.set(sd * (LIPX - .3 * Math.sin(Math.PI * p)), LIPY + a.y, r.s).addScaledVector(N0, BODY); return { p, a, grab };
  }
  const spray = (n, x, y, z, dir, pw, o = {}) => { if (!reduced) n = Math.round(n * 2); for (let i = 0; i < n; i++) parts.add(x + rnd(-.25, .25), y + rnd(0, .1), z + rnd(-.3, .3), dir.x * pw * rnd(.4, 1.2) + rnd(-1, 1) * pw * .35, dir.y * pw * rnd(.4, 1.3) + rnd(0, 1) * pw * .3, dir.z * pw * rnd(.4, 1.2) + rnd(-1, 1) * pw * .35, rnd(.5, 1.25), rnd(.14, .42) * (o.big || 1), o.c && Math.random() < .5 ? o.c : [1, 1, 1], .8); };
  let sprayAcc = 0, dropAcc = 0;
  function placeRider(dt) {
    const f = riders[who], r = ride, S = { mode: 'ride', t: clock, crouch: 0, lean: 0 }; if (!r) return;
    Q.hit *= Math.exp(-dt * 3.4); Q.pop = Math.max(0, Q.pop - dt); Q.cap = Math.max(0, Q.cap - dt); f.cap.visible = Q.cap > 0; f.ball.visible = f.stars.visible = false; let ex = 'normal';
    if (r.mode === 'air') {
      const { p, a, grab } = airPose(r); Q.q.slerp(_q, 1 - Math.exp(-dt * 34)); f.root.quaternion.copy(Q.q); f.root.position.copy(PO).addScaledVector(Y.set(0, 1, 0).applyQuaternion(Q.q), -BODY);
      const spin = grab ? 0 : clamp(a.wp / 9, -1, 1); S.mode = Q.pop > 0 ? 'pop' : 'air'; S.dir = r.press != null ? Math.sign(a.trick.rot) : 0; S.air = { name: a.trick.grab, g: a.grab, spin, p, far: a.T - a.t, bad: !a.ok }; if (a.grab > .7 && a.ok) ex = 'happy';
      // 板にのった雪が、上がるにつれてこぼれ落ちる
      if (a.t < .8 && a.vy > -1) { dropAcc += dt * 150 * (1 - a.t / .8) * (reduced ? .4 : 1); X.set(1, 0, 0).applyQuaternion(Q.q); while (dropAcc > 1) { dropAcc--; const u = rnd(-.75, .75), c = f.root.position; parts.add(c.x + X.x * u, c.y + X.y * u - .03, c.z + X.z * u, -r.side * rnd(-.2, .7), a.vy * rnd(.35, .8), r.vs * rnd(.7, 1) + rnd(-.4, .4), rnd(.5, 1.1), rnd(.05, .2), [1, 1, 1], .85, 9); } }
    } else {
      const p = surface(r), v = Math.abs(r.vw), tilt = .42 * Math.sin(p.a) * clamp(1 - v / 7, 0, 1); surface(r); U1.copy(N0).addScaledVector(UP, tilt).normalize();
      if (Q.swT != null) { Q.swT += dt; if (Q.swT > .7 && Math.abs(r.w) < FLAT * 1.6) { Q.sw = Math.max(0, Q.sw - dt * 5.2); if (Q.sw === 0) Q.swT = null; } }
      if (Q.sw) F0.applyAxisAngle(U1, Q.sw); basis(F0, U1, _q);
      const fall = Q.fall;
      if (fall) {
        fall.t += dt; ex = 'sad';
        if (fall.t < 1.5) {   // 雪だるまになって転がる
          const g = smooth(clamp(fall.t / .9, 0, 1)), rad = .28 + .5 * g; fall.a += dt * (5 + 5 * g); _q2.setFromAxisAngle(X.set(0, 0, 1).cross(N0).normalize().applyAxisAngle(N0, r.side * .9), fall.a); _q.premultiply(_q2); Q.q.slerp(_q, 1 - Math.exp(-dt * 26)); f.root.quaternion.copy(Q.q);
          f.root.position.copy(PO).addScaledVector(N0, Math.max(.45, rad)).addScaledVector(Y.set(0, 1, 0).applyQuaternion(Q.q), -.5); f.ball.visible = fall.t > .12; f.ball.scale.setScalar(rad * .8); S.mode = 'fall'; S.t = fall.t; if (Math.random() < dt * 60) spray(3, PO.x, PO.y, PO.z, N0, 2.8);
        } else {
          if (!fall.burst) { fall.burst = true; Q.cap = 4.5; spray(130, PO.x + N0.x * .5, PO.y + N0.y * .5, PO.z, N0, 4.2, { big: 1.5 }); if (fall.cb) fall.cb(); }
          Q.q.slerp(_q, 1 - Math.exp(-dt * 12)); f.root.quaternion.copy(Q.q); f.root.position.copy(PO); S.mode = 'sit'; f.stars.visible = true; f.stars.rotation.y = clock * 5; if (fall.t > 2.5) { Q.fall = null; Q.hit = .5; }
        }
      } else {
        Q.q.slerp(_q, 1 - Math.exp(-dt * 13)); f.root.quaternion.copy(Q.q); f.root.position.copy(PO).addScaledVector(N0, .02 + Math.sin(tilt * .5) * .12);
        const ap = r.mode === 'approach' ? clamp(1 - r.e / 1.1, 0, 1) : 0; S.crouch = clamp(r.pump * .75 + ap * .6 + .1, 0, 1); if (r.mode === 'approach') { S.dir = r.dir || 0; S.ext = r.press != null ? smooth(clamp(1 - r.e / .15, 0, 1)) : 0; S.load = smooth(clamp(1 - (r.e - .12) / .6, 0, 1)) * (1 - S.ext); } S.lean = clamp(-p.sg * tilt * 2 * Math.sign(r.vw || 1), -1, 1);
        if (Q.pop > 0) S.mode = 'pop'; else if (Q.hit > .13) { S.mode = 'land'; S.hit = Q.hit; S.hand = Q.hand && Q.hit > .2; }
        // 雪けむりと、板のあと
        const wash = clamp(tilt * 2.2 + Math.max(0, r.vs - 4) * .16 + cam.kick * 1.6 + Q.hit * 2 + r.pump * .35 + ap * .4 + (Q.sw && Q.sw < 3.1 ? 1 : 0), .2, 3); sprayAcc += dt * wash * 130 * (reduced ? .4 : 1); while (sprayAcc > 1) { sprayAcc--; X.copy(F0).normalize(); parts.add(PO.x - X.x * .45 + rnd(-.12, .12), PO.y - X.y * .45, PO.z - X.z * .45 + rnd(-.12, .12), N0.x * rnd(.6, 2) - UP.x + X.x * 1.2 + rnd(-.5, .5), N0.y * rnd(.5, 1.6) * (1 + wash * .55) - Math.sin(p.a) * wash * .9, X.z * 2 + r.vs * .25 + rnd(-.8, .8), rnd(.4, 1.05), rnd(.1, .3) * (1 + wash * .32), [1, 1, 1], .66); }
        Z.crossVectors(X.copy(F0).normalize(), N0); trail.add(PO.addScaledVector(N0, .02), Z, .05 + tilt * .14, Q.cut); Q.cut = false;
      }
    }
    if (Q.joy > 0) { Q.joy -= dt; ex = 'happy'; } if (Q.gloom > 0) { Q.gloom -= dt; ex = 'sad'; } setExpr(f, ex);
    applyPose(f, poseFor(S), Math.min(dt, .05));
  }
  function placeParty(dt) {
    riders.forEach((f, i) => { const m = party.mood[i]; f.root.visible = !!m; if (!m) return; const both = party.mood[0] && party.mood[1], x = both ? (i ? .85 : -.85) : 0; f.root.position.set(x, .02, party.s); f.root.quaternion.setFromAxisAngle(UP, Math.PI + (both ? (i ? .16 : -.16) : 0)); f.ball.visible = f.stars.visible = f.cap.visible = false; setExpr(f, m === 'cheer' ? 'happy' : m === 'sad' ? 'sad' : 'normal'); applyPose(f, poseFor({ mode: m, t: clock + i * .4 }), Math.min(dt, .05)); if (m === 'cheer') f.root.position.y += Math.abs(Math.sin((clock + i * .4) * 5.2)) * .1; });
  }

  /* ── カメラ：選手の位置 s からの相対の位置で追う ── */
  const cam = { mode: 'ride', t: 0, pos: v3(0, 3, -6), look: v3(), shake: 0, fov: 0, kick: 0, dur: 1, dip: 0, dv: 0 }; let snap = true; const P1 = v3(), L1 = v3(), P2 = v3(), L2 = v3();
  function eye(P, L) {
    const r = ride, p = C.profile(r.w);
    if (r.mode === 'air') { const a = r.air, y = LIPY + a.y, back = 1 + a.h * .1, g = a.trick.kind === 'grab' ? Math.sin(Math.PI * clamp(a.t / a.T, 0, 1)) : 0; P.set(r.side * (1.7 - a.h * .12 - g * 1.5), 3.2 + a.y * .62 + g * .5, -5.4 * back + g * 3.6);   // グラブは、つかむ手が見えるように横へ回りこむ
      L.set(r.side * (LIPX - .75), y + .45, .25); }
    else if (r.mode === 'approach') { const k = clamp(p.y / LIPY, 0, 1); P.set(lerp(p.x * .4, r.side * .9, k), 2.7 + p.y * .2, -5.9); L.set(lerp(p.x * .85, p.x - r.side * .3, k), p.y + .75, .9); }
    else { P.set(p.x * .42, 3 + p.y * .3, -5.9); L.set(p.x * .84, p.y * .82 + .75, 1.1); }
  }
  function stepCam(dt) {
    cam.t += dt; const q = clamp(cam.t / cam.dur, 0, 1); let s = ride ? ride.s : 0, k = 1 - Math.exp(-dt * (ride && ride.mode === 'air' ? 5.5 : 4.6));
    if (party) { s = party.s; const a = .28 * Math.sin(cam.t * .32), d = party.mood[0] && party.mood[1] ? 5.2 : 3.9; P1.set(Math.sin(a) * d, 1.35, -Math.cos(a) * d); L1.set(0, .82, 0); if (cam.t < .05) snap = true; k = 1 - Math.exp(-dt * 3); }
    else if (cam.mode === 'intro') { eye(P2, L2); const p = C.profile(ride.w), u = smooth(clamp((q - .35) / .65, 0, 1)), an = lerp(2.75, 0, u) * -Math.sign(ride.w); P1.set(p.x + Math.sin(an) * lerp(3.4, 0, u) * 1, p.y + lerp(1.3, 0, u), Math.cos(an) * -lerp(3.4, 5.9, u)); P1.lerp(P2, u); L1.set(p.x, p.y + .75, 0).lerp(L2, u); k = 1; }
    else eye(P1, L1);
    if (snap) { k = 1; snap = false; } cam.pos.lerp(P1, k); cam.look.lerp(L1, Math.min(1, k * 1.5)); cam.shake = Math.max(0, cam.shake - dt * 2);
    P2.copy(cam.pos); P2.y = Math.max(P2.y, surfY(P2.x) + .5); if (cam.shake && !reduced) { P2.x += Math.sin(clock * 71) * cam.shake * .13; P2.y += Math.sin(clock * 83) * cam.shake * .13; } if (!reduced) { const u = Math.min(dt, .04); cam.dv += (-cam.dip * 95 - cam.dv * 13) * u; cam.dip += cam.dv * u; P2.y = Math.max(P2.y + cam.dip, surfY(P2.x) + .4); } P2.z += s; L2.copy(cam.look); L2.z += s;
    pipe.updateMatrixWorld(); camera.position.copy(pipe.localToWorld(P2)); camera.up.set(0, 1, 0); camera.lookAt(pipe.localToWorld(L2)); if (!reduced && ride && !party) camera.rotateZ(clamp(-ride.vw * .008, -.06, .06));
    cam.kick = Math.max(0, cam.kick - dt * (cam.kick > 1 ? .9 : 1.3)); const wf = party ? -4 : ride ? (ride.mode === 'approach' ? 5 : 0) + clamp((ride.vs - 5) * .9, -2, 8) + Math.min(1.6, cam.kick) * 13 : 0;   // 速いほど広く映して、流れる景色を増やす
    cam.fov += (wf * (reduced ? .4 : 1) - cam.fov) * (1 - Math.exp(-dt * (cam.kick > .5 ? 9 : 3)));
  }
  function aim(rect, W, H) {   // 見せる四角の真ん中に選手が来るようにする
    const ar = rect.w / rect.h, f = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(36 + cam.fov) / 2) / Math.min(1, Math.max(party ? .5 : .74, ar / 1.05)));
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(f / 2) * H / rect.h)); camera.aspect = W / H; camera.setViewOffset(W, H, W / 2 - (rect.x + rect.w / 2), H / 2 - (rect.y + rect.h / 2), W, H); camera.updateProjectionMatrix(); parts.m.uniforms.uH.value = H * ratio * .5;
  }
  let slow = 0, seen = 0, level = 0;   // 重い端末では、絵のこまかさと影を少しずつ落とす
  function pace(ms) {
    seen++; if (seen < 40 || ms > 200) return; slow = Math.max(0, slow + (ms > 24 ? 1 : -.6));
    if (slow > 45 && level < 4) { level++; slow = 0; seen = 0; if (level === 2) { renderer.shadowMap.enabled = false; sun.castShadow = false; scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); }); } else { ratio = Math.max(.8, ratio * .8); renderer.setPixelRatio(ratio); } }
  }
  const CONF = [[1, .25, .3], [1, .8, .1], [.2, .6, 1], [.3, .9, .4], [1, .5, .8]];
  const api = {
    renderer, camera, riders, parts, get level() { return level; }, get info() { return renderer.info.render; }, get V() { return Q; },
    size(w, h) { renderer.setSize(w, h, false); },
    setTeam(t) { riders.sort((a, b) => (a.team === t ? 0 : 1) - (b.team === t ? 0 : 1)); },   // [0] あなた・[1] 相手
    // 滑る人を決める（はじめ・交代のとき）
    start(w, r, intro = false) { who = w; ride = r; party = null; riders.forEach((f, i) => { f.root.visible = i === w; f.st = null; }); Object.assign(Q, { sw: 0, swT: null, hit: 0, hand: false, fall: null, pop: 0, cap: 0, joy: 0, gloom: 0, cut: true }); trail.clear(); parts.clear(); goal.visible = false; surface(r); basis(F0, N0, Q.q); cam.mode = intro ? 'intro' : 'ride'; cam.t = 0; cam.dur = 3.4; snap = true; },
    setCam(m, dur = 1) { cam.mode = m; cam.t = 0; cam.dur = dur; },
    launch(good, size = 1) { Q.pop = good ? .22 : .1; cam.dv += good ? 2.2 : .8; surface(ride); for (let i = 0; i < (good ? 34 : 12); i++) parts.add(ride.side * (LIPX - rnd(0, .25)), LIPY + rnd(-.1, .1), ride.s + rnd(-.8, .4), -ride.side * rnd(-.3, 1.6), rnd(1.5, 5), ride.vs * rnd(.3, .9), rnd(.7, 1.3), rnd(.05, .11), [.93, .97, 1], 1, 12);   // 縁からくずれた雪のかけら
      spray((good ? 70 : 30) + size * 25, ride.side * LIPX, LIPY, ride.s, v3(-ride.side * .45, .9, .7), good ? 6 : 3.6, { big: .62 + size * .08 }); if (good) cam.shake = Math.max(cam.shake, .25); },
    landed(grade, lv, h = 2) {   // ride はもう着地して、来た壁の上にいる
      surface(ride); X.set(1, 0, 0).applyQuaternion(Q.q); const back = X.dot(F0) < 0; Q.sw = back ? Math.PI : 0; Q.swT = back ? 0 : null; Q.cut = true; Q.hand = grade === 'sketchy';
      if (grade === 'crash') { Q.fall = { t: 0, a: 0 }; Q.gloom = 3; } else { Q.hit = clamp(.78 + h * .06, .8, 1.08); if (grade !== 'sketchy') Q.joy = 2.2; }
      spray(grade === 'crash' ? 150 : 80 + lv * 6, PO.x, PO.y, PO.z, v3(N0.x * .8, .5, .6), grade === 'crash' ? 5 : 4.4, { big: 1.35, c: grade === 'perfect' ? [1, .86, .35] : null }); cam.shake = grade === 'crash' ? 1.1 : .75; cam.dv -= 2 + Math.min(5, h) * .7; crowd.joy = grade === 'crash' ? 0 : grade === 'sketchy' ? .4 : 1;
      if (grade === 'perfect' || (grade === 'clean' && lv >= 6)) api.confetti(90);
    },
    grabbed() { const f = riders[who], p = f.arms[f.st && f.st.gt ? f.st.gt.h : 0].hand.getWorldPosition(v3()); pipe.worldToLocal(p); for (let i = 0; i < 16; i++) parts.add(p.x, p.y, p.z, rnd(-2, 2), rnd(-1, 2.4), rnd(-2, 2) + ride.vs, .5, rnd(.06, .14), i % 2 ? [1, .85, .3] : [1, 1, 1], 1, 3); },
    onBurst(fn) { if (Q.fall) Q.fall.cb = fn; }, get falling() { return !!Q.fall; },
    confetti(n = 200) { const s = party ? party.s : ride.s, y = party ? 2.4 : ride.mode === 'air' ? LIPY + 3 : C.profile(ride.w).y + 2.4, x = party ? 0 : C.profile(ride.w).x * .8; for (let i = 0; i < n; i++) parts.add(x + rnd(-3.2, 3.2), y + rnd(0, 2.6), s + rnd(-2, 4), rnd(-1.4, 1.4), rnd(0, 2), rnd(-1, 1) + (party ? 0 : ride.vs), rnd(2, 3.6), rnd(.06, .13), CONF[i % 5], 1, 1.4); },
    // 加速：k … 1 正解・2.2 パワー。雪のかたまりをうしろへけり出し、景色が一気に流れる
    boost(k = 1) { cam.kick = Math.max(cam.kick, k); cam.shake = Math.max(cam.shake, k > 1 ? .8 : .3); surface(ride); X.copy(F0).normalize(); for (const s of [-1, 1]) spray(k > 1 ? 90 : 45, PO.x - X.x * .5, PO.y - X.y * .5, PO.z - X.z * .5, v3(N0.x * .7 - X.x * .6, N0.y * .9, -X.z * .9 + s * .25), k > 1 ? 6.5 : 4.6, { big: k > 1 ? 1.5 : 1.2, c: k > 1 ? [.6, .85, 1] : null }); if (k > 1) crowd.joy = 1; },
    slow() { cam.kick = 0; }, get kick() { return Math.min(1, cam.kick); },
    whirl() { const f = riders[who].root.position; for (let i = 0; i < 14; i++) { const a = Math.random() * 6.283; parts.add(f.x + Math.cos(a) * .5, f.y + .3 + rnd(-.2, .3), f.z + Math.sin(a) * .5, -Math.sin(a) * 3.2, rnd(-.4, 1.4), Math.cos(a) * 3.2 + ride.vs, rnd(.4, .9), rnd(.1, .22), [1, 1, 1], .8, 4); } },   // 回るたびに、板から雪が散る
    joy(v) { crowd.joy = v; }, goal(z) { goal.position.z = z; goal.visible = true; },
    // 結果：底に立って、勝った人は喜び、負けた人は肩を落とす。mood … [あなた, 相手]（null は出さない）
    finish(mood) { party = { s: (ride ? ride.s : 0) + 6, mood }; riders.forEach(f => { f.st = null; }); trail.clear(); cam.t = 0; cam.shake = 0; crowd.joy = 1; },
    draw(dt, rect, W, H, real, still = 0) {
      clock += dt; crowd.joy = Math.max(party ? .7 : 0, crowd.joy - dt * .28); if (party) placeParty(dt); else placeRider(dt); const s = party ? party.s : ride ? ride.s : 0;
      world.position.z = Math.floor(s / PERIOD) * PERIOD; crowd.step(clock); parts.step(dt); stepCam(dt); aim(rect, W, H);
      { const p = flake.geometry.attributes.position, a = p.array; for (let i = 0; i < FL; i++) { a[i * 3] += Math.sin(clock * .7 + i) * dt * .25; a[i * 3 + 1] -= dt * (.35 + (i % 5) * .09); if (a[i * 3 + 1] < 0) a[i * 3 + 1] += 12; let z = a[i * 3 + 2]; while (z < s - 7) z += 26; while (z > s + 19) z -= 26; a[i * 3 + 2] = z; } p.needsUpdate = true; }
      far.position.copy(camera.position); const t = pipe.localToWorld(party ? P1.set(0, .6, s) : riders[who].root.position.clone()); sun.target.position.copy(t); sun.position.copy(t).addScaledVector(SUN, 26); renderer.render(scene, camera); if (real) pace(real);
    },
  };
  return api;
}
