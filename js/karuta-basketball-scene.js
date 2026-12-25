/* 百人一首 かるたバスケットボールの3D（体育館・選手・ボール・カメラ・プレーの動き）。勝ち負けの計算は js/karuta-basketball-core.js と画面側で、ここは決まった結果を見せるだけ。
   長さの単位はほぼメートル（選手が小さいので、コートとゴールも小さめ）。コートの真ん中が原点。
   プレーは「攻める側から見た座標」P(x, q, y) で書く：q はゴールの真下からの距離、x は右が＋。あなたは -z のゴール、相手は +z のゴールへ攻める。
   時計 S.t は場面の時計で、S.slow を小さくすると選手とボールだけがゆっくりになる（シュートの問題の間、空中で待つ）。 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeFigure, makeMats, canvasTex, pose, blinkStep, NUMS } from './karuta-basketball-figure.js?20261226-05';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
const easeIO = p => (p < .5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2), easeO = p => 1 - (1 - p) ** 2, TAU = Math.PI * 2;
export const CANCEL = Symbol('cancel');
const HZ = 9.6, HALF_W = 6.6, HALF_L = 10.9, RIM_Y = 2.36, RIM_R = .33, BALL_R = .15, ARC = 5.1, GRAV = 7.2;
const COL = [0xd42a3c, 0x2a5cc8], CSS = ['#d42a3c', '#2a5cc8'];

/* ── 絵 ── */
function floorTexture(EN) {   // 上から見たコート。k＝1m あたりの点
  const k = 74, W = 17, L = 26;
  return canvasTex(W * k, L * k, g => {
    g.setTransform(k, 0, 0, k, W / 2 * k, L / 2 * k); g.fillStyle = '#7a4a26'; g.fillRect(-W / 2, -L / 2, W, L);
    for (let x = -W / 2; x < W / 2; x += .17) { let z = -L / 2 - Math.random() * 2; while (z < L / 2) { const len = rnd(1.1, 2.6), v = rnd(-9, 9); g.fillStyle = `rgb(${214 + v},${158 + v},${96 + v * .8})`; g.fillRect(x, z, .165, len - .012); z += len; } }
    g.fillStyle = 'rgba(84,34,14,.5)'; g.fillRect(-W / 2, -L / 2, W, L); g.globalCompositeOperation = 'source-over';
    g.save(); g.beginPath(); g.rect(-HALF_W, -HALF_L, HALF_W * 2, HALF_L * 2); g.clip(); for (let x = -W / 2; x < W / 2; x += .17) { let z = -L / 2 - Math.random() * 2; while (z < L / 2) { const len = rnd(1.1, 2.6), v = rnd(-10, 10); g.fillStyle = `rgb(${226 + v},${174 + v},${112 + v * .8})`; g.fillRect(x, z, .165, len - .012); z += len; } } g.restore();
    [-1, 1].forEach(s => { g.save(); if (s > 0) g.rotate(Math.PI); g.translate(0, -HZ); g.fillStyle = s < 0 ? 'rgba(42,92,200,.82)' : 'rgba(212,42,60,.82)'; g.fillRect(-1.75, -1.3, 3.5, 5.1);
      g.strokeStyle = '#fdfbf4'; g.lineWidth = .07; g.strokeRect(-1.75, -1.3, 3.5, 5.1); g.beginPath(); g.arc(0, 3.8, 1.35, 0, Math.PI); g.stroke(); g.setLineDash([.2, .16]); g.beginPath(); g.arc(0, 3.8, 1.35, Math.PI, TAU); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.arc(0, 0, .95, 0, Math.PI); g.stroke(); g.beginPath(); g.moveTo(-ARC, -1.3); g.lineTo(-ARC, 0); g.arc(0, 0, ARC, Math.PI, 0, true); g.lineTo(ARC, -1.3); g.stroke(); g.restore(); });
    g.strokeStyle = '#fdfbf4'; g.lineWidth = .08; g.strokeRect(-HALF_W, -HALF_L, HALF_W * 2, HALF_L * 2); g.beginPath(); g.moveTo(-HALF_W, 0); g.lineTo(HALF_W, 0); g.stroke();
    g.fillStyle = '#c4343f'; g.beginPath(); g.arc(0, 0, 1.55, 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#fffaf0'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 1.5px "Noto Serif JP", serif'; g.fillText('百', 0, .08);
    g.fillStyle = 'rgba(253,251,244,.85)'; g.font = '900 .62px "Noto Sans JP", Arial, sans-serif'; [[-1, 0], [1, Math.PI]].forEach(([s, r]) => { g.save(); g.rotate(r); g.translate(0, -HALF_L - .78); g.fillText(s < 0 ? 'HYAKUNIN ISSHU' : 'KARUTA BASKETBALL', 0, 0); g.restore(); });
  });
}
const ballTexture = () => canvasTex(512, 256, (g, w, h) => {
  g.fillStyle = '#e07a2c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 3800; i++) { g.fillStyle = i % 2 ? 'rgba(120,50,10,.22)' : 'rgba(255,190,120,.2)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  g.strokeStyle = '#2a1a12'; g.lineWidth = 7; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); [0, .25, .5, .75, 1].forEach(u => { g.moveTo(u * w, 0); g.lineTo(u * w, h); }); g.stroke();
});
const netTexture = () => canvasTex(512, 160, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#ffffff'; g.lineWidth = 7; const n = 12; g.beginPath(); for (let i = -n; i <= n * 2; i++) { const x = i * w / n; g.moveTo(x, 0); g.lineTo(x + w / n * 2, h); g.moveTo(x, 0); g.lineTo(x - w / n * 2, h); } g.stroke(); });
const softDot = (a, b) => canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, a); r.addColorStop(.45, b); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });

/* 観客：小さなパンダとライオン。少ない面の形を1つにまとめ、InstancedMesh で並べる */
function fanGeometry(kind) {
  const list = [], add = (r, x, y, z, col, sx = 1, sy = 1, sz = 1, seg = 8) => { const g = new THREE.SphereGeometry(r, seg, Math.max(5, seg - 2)); g.scale(sx, sy, sz); g.translate(x, y, z); const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); list.push(g); };
  add(.24, 0, .26, 0, CSS[kind], 1, 1.15, .85); [-1, 1].forEach(s => add(.08, s * .26, .32, .1, kind ? '#f7b23a' : '#202027', 1, 1.7, 1, 6));
  if (kind) { add(.33, 0, .74, -.07, '#d9692a', 1.05, 1.02, .8); add(.27, 0, .74, .06, '#f7b23a'); add(.06, 0, .68, .31, '#4a2a1a', 1, .7, .7, 6); [-1, 1].forEach(s => add(.04, s * .1, .79, .29, '#1a1008', 1, 1.2, .7, 6)); }
  else { add(.3, 0, .74, 0, '#fbfbf8'); [-1, 1].forEach(s => { add(.1, s * .22, .98, -.02, '#202027', 1, 1, .7, 6); add(.085, s * .115, .75, .25, '#202027', .8, 1.1, .5, 6); add(.03, s * .11, .77, .3, '#ffffff', 1, 1, .6, 6); }); add(.045, 0, .67, .29, '#202027', 1, .7, .6, 6); }
  const m = mergeGeometries(list); list.forEach(g => g.dispose()); return m;
}

export function createScene(canvas, { EN = false, reduced = false, sound = () => {}, cards = [] } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); let ratio = Math.min(2, window.devicePixelRatio || 1); renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x141a2c); scene.fog = new THREE.Fog(0x141a2c, 26, 62);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
  const camera = new THREE.PerspectiveCamera(36, 1, .1, 120);
  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x7a4c28, .5));
  const sun = new THREE.DirectionalLight(0xfff4e2, 1.75); sun.position.set(4, 16, 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.radius = 5; Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 2, far: 30 }); scene.add(sun, sun.target);
  const rim1 = new THREE.DirectionalLight(0xbcd2ff, .6); rim1.position.set(-9, 8, -12); const rim2 = new THREE.DirectionalLight(0xffdfb8, .45); rim2.position.set(9, 7, 12); scene.add(rim1, rim2);
  const std = (color, roughness = .6, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o }), aniso = renderer.capabilities.getMaxAnisotropy();
  const put = (geo, mat, x, y, z, parent = scene, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = shadow; parent.add(m); return m; };
  // 床
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(17, 26), new THREE.MeshPhysicalMaterial({ roughness: .5, clearcoat: .18, clearcoatRoughness: .3, envMapIntensity: .42 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; scene.add(fl);
  const paint = () => { const t = floorTexture(EN); t.anisotropy = aniso; if (fl.material.map) fl.material.map.dispose(); fl.material.map = t; fl.material.needsUpdate = true; }; paint(); if (document.fonts) document.fonts.load('900 60px "Noto Serif JP"', '百').then(paint).catch(() => {});
  const out = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), std(0x232c45, .9)); out.rotation.x = -Math.PI / 2; out.position.y = -.03; scene.add(out);
  // LED の看板・スタンド・観客・照明
  const adTex = canvasTex(1024, 64, (g, w, h) => { g.fillStyle = '#101833'; g.fillRect(0, 0, w, h); g.textBaseline = 'middle'; g.font = '900 38px "Noto Sans JP", sans-serif'; const A = EN ? 'SHIGURE NO HYAKUNIN ISSHU' : '時雨の百人一首', B = 'KARUTA BASKETBALL', wa = g.measureText(A).width, wb = g.measureText(B).width, gap = (w - wa - wb) / 2; g.fillStyle = '#ffd65a'; g.fillText(A, gap / 2, h / 2 + 2); g.fillStyle = '#ff9a4a'; g.fillText(B, gap * 1.5 + wa, h / 2 + 2); });
  adTex.wrapS = THREE.RepeatWrapping; adTex.anisotropy = aniso;
  const ads = [], ad = (w, x, z, ry) => { const tx = adTex.clone(); tx.repeat.set(w / 9, 1); tx.needsUpdate = true; ads.push(tx); const m = put(new THREE.PlaneGeometry(w, .56), new THREE.MeshBasicMaterial({ map: tx, side: THREE.DoubleSide }), x, .3, z, scene, false); m.rotation.y = ry; }; ad(26, -8.7, 0, Math.PI / 2); ad(26, 8.7, 0, -Math.PI / 2); ad(17.4, 0, -13.1, 0); ad(17.4, 0, 13.1, Math.PI);
  const fans = [], seats = [[], []], stepMat = std(0x2d3857, .85), geoFans = [fanGeometry(0), fanGeometry(1)];
  const stand = (side, len, at) => { for (let r = 0; r < 6; r++) { const d = at + r * .95, y = .55 + r * .52, box = put(new THREE.BoxGeometry(side[0] ? .95 : len + r * 1.4, .5 + r * .52, side[0] ? len + r * 1.4 : .95), stepMat, side[0] * d, (.5 + r * .52) / 2, side[1] * d, scene, false); box.receiveShadow = false; const n = Math.floor((len + r) / .82); for (let i = 0; i < n; i++) { if (Math.random() < .12) continue; const u = (i - (n - 1) / 2) * .82 + rnd(-.08, .08), x = side[0] ? side[0] * d : u, z = side[0] ? u : side[1] * d; seats[(side[0] ? z > rnd(-3, 3) : side[1] > 0) ? 0 : 1].push({ x, y, z, r: Math.atan2(-side[0], -side[1]) + rnd(-.3, .3) }); } } };
  stand([-1, 0], 23, 9.8); stand([1, 0], 23, 9.8); stand([0, -1], 15, 14.2); stand([0, 1], 15, 14.2);
  const fanMat = new THREE.MeshLambertMaterial({ vertexColors: true }), _o = new THREE.Object3D();
  seats.forEach((list, k) => [0, 1, 2].forEach(ph => { const sub = list.filter((_, i) => i % 3 === ph), im = new THREE.InstancedMesh(geoFans[k], fanMat, sub.length); sub.forEach((s, i) => { _o.position.set(s.x, s.y, s.z); _o.rotation.set(0, s.r, 0); _o.scale.setScalar(rnd(.88, 1.05)); _o.updateMatrix(); im.setMatrixAt(i, _o.matrix); }); im.computeBoundingSphere(); scene.add(im); fans.push({ im, k, ph }); }));
  // 観客席の後ろの壁と、そこに掲げる取り札。20枚とも別の歌（cards は [{ n, torihuda }]。1つの壁に5枚ずつ）
  const wallTex = canvasTex(1024, 384, (g, w, h) => { const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, '#1b2440'); r.addColorStop(.55, '#33426d'); r.addColorStop(1, '#222c4a'); g.fillStyle = r; g.fillRect(0, 0, w, h); for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.06)'; g.fillRect(i * 64, 0, 64, h); } });
  const CW = 312, CH = 438, wallCards = cards.slice(0, 20), sheet = document.createElement('canvas'); sheet.width = CW * 5; sheet.height = CH * 4; const sheetTex = new THREE.CanvasTexture(sheet); sheetTex.colorSpace = THREE.SRGBColorSpace; sheetTex.anisotropy = aniso;
  const drawCards = () => {   // 文字の大きさと位置は、ゲームの取り札（js/fuda-face.js の歌番号なし・vcenter）と同じ計算
    const g = sheet.getContext('2d'), M = 15, cell = (CH - M * 2 - 26) / 5, fs = cell * .9, colW = (CW - M * 2 - 16) / 3; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `500 ${fs}px "Kaisei HarunoUmi", serif`;
    wallCards.forEach((s, k) => { g.save(); g.translate(k % 5 * CW, Math.floor(k / 5) * CH); g.fillStyle = '#2c6b4a'; g.fillRect(0, 0, CW, CH); g.fillStyle = '#fffdf6'; g.fillRect(M, M, CW - M * 2, CH - M * 2); g.fillStyle = '#1c1a18';
      s.torihuda.split(/<br\s*\/?>/i).forEach((line, li) => { const ch = [...line], n = ch.length, flat = n > 5 ? .86 : 1, pitch = n > 5 ? (cell * 4 + fs * (1 - flat)) / (n - 1) : cell, x = CW - M - 8 - colW * (li + .5), y0 = (CH - cell * 5) / 2 + 2 + cell * .5 - fs * (1 - flat) / 2; ch.forEach((t, i) => { g.save(); g.translate(x, y0 + pitch * i); g.scale(1, flat); g.fillText(t, 0, 0); g.restore(); }); }); g.restore(); }); sheetTex.needsUpdate = true;
  }; drawCards(); if (document.fonts) document.fonts.load('500 60px "Kaisei HarunoUmi"', wallCards.map(s => s.torihuda.replace(/<[^>]+>/g, '')).join('')).then(drawCards).catch(() => {});
  const cardMat = new THREE.MeshBasicMaterial({ map: sheetTex, color: 0xdcd8d0, fog: false }), cordMat = new THREE.MeshBasicMaterial({ color: 0xc9a75a });
  [[0, -20, 36, 0], [0, 20, 36, Math.PI], [-17, 0, 42, Math.PI / 2], [17, 0, 42, -Math.PI / 2]].forEach(([x, z, w, ry], k) => {
    const wall = new THREE.Group(); wall.position.set(x, 5.9, z); wall.rotation.y = ry; scene.add(wall); put(new THREE.PlaneGeometry(w, 12), new THREE.MeshBasicMaterial({ map: wallTex, color: 0xb4b9c8 }), 0, 0, 0, wall, false);
    for (let i = 0; i < 5; i++) { const n = k * 5 + i; if (n >= wallCards.length) break; const geo = new THREE.PlaneGeometry(3.6, 3.6 * CH / CW), uv = geo.attributes.uv, u = n % 5, v = 3 - Math.floor(n / 5); for (let a = 0; a < 4; a++) uv.setXY(a, (u + uv.getX(a)) / 5, (v + uv.getY(a)) / 4); const cx = (i - 2) * w / 5.4; put(geo, cardMat, cx, 1.05, .12, wall, false); [-1.2, 1.2].forEach(s => put(new THREE.PlaneGeometry(.06, 2.45), cordMat, cx + s, 4.8, .1, wall, false)); }
  });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), haloMat = new THREE.SpriteMaterial({ map: softDot('rgba(255,250,232,.9)', 'rgba(210,224,255,.16)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: .7 });
  [-6.5, -2.2, 2.2, 6.5].forEach(z => [-4.6, 4.6].forEach(x => { put(new THREE.BoxGeometry(2.6, .16, .7), lampMat, x, 9.4, z, scene, false); const h = new THREE.Sprite(haloMat); h.scale.set(4.4, 4.4, 1); h.position.set(x, 9.3, z); scene.add(h); }));
  const beam = std(0x2a3350, .7); [-8, -4, 0, 4, 8].forEach(z => put(new THREE.BoxGeometry(34, .22, .22), beam, 0, 9.8, z, scene, false));
  // つり下げの電光掲示板
  const bc = document.createElement('canvas'); bc.width = 768; bc.height = 384; const bt = new THREE.CanvasTexture(bc); bt.colorSpace = THREE.SRGBColorSpace; const cube = new THREE.Group(), face = new THREE.MeshBasicMaterial({ map: bt, fog: false }); put(new THREE.BoxGeometry(3.5, 1.9, 3.5), std(0x151a2a, .5), 0, 0, 0, cube, false); [0, 1, 2, 3].forEach(i => { const m = put(new THREE.PlaneGeometry(3.3, 1.65), face, 0, 0, 0, cube, false); m.rotation.y = i * Math.PI / 2; m.position.set(Math.sin(i * Math.PI / 2) * 1.77, 0, Math.cos(i * Math.PI / 2) * 1.77); }); cube.position.set(0, 7.3, 0); scene.add(cube);
  function board({ names = ['', ''], score = [0, 0], head = '' } = {}) {
    const g = bc.getContext('2d'), w = 768, h = 384; g.fillStyle = '#0b1020'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffd65a'; g.font = '900 54px "Noto Sans JP", sans-serif'; g.fillText(head, w / 2, 54, w - 60);
    [0, 1].forEach(i => { const x = w * (i ? .75 : .25); g.fillStyle = CSS[S.kinds[i]]; g.fillRect(x - 165, 100, 330, 72); g.fillStyle = '#fff'; g.font = '900 48px "Noto Sans JP", sans-serif'; g.fillText(names[i], x, 138, 310); g.font = '900 170px "Noto Sans JP", sans-serif'; g.fillText(String(score[i]), x, 284); }); g.fillStyle = '#8fa3d8'; g.font = '900 90px sans-serif'; g.fillText('−', w / 2, 280); bt.needsUpdate = true;
  }
  // ゴール（ボード・リング・ネット・支柱）
  const nt = netTexture(), glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: .34, roughness: .08, side: THREE.DoubleSide, depthWrite: false }), white = std(0xfafafa, .5), orange = new THREE.MeshPhysicalMaterial({ color: 0xff5a1c, roughness: .35, clearcoat: .6, emissive: 0xff3a00, emissiveIntensity: .18 }), steel = std(0x3b465f, .45, { metalness: .5 });
  const hoops = [-1, 1].map((d, k) => {   // hoops[0] … あなたが攻めるゴール（-z）
    const root = new THREE.Group(); root.position.set(0, 0, d * HZ); if (d > 0) root.rotation.y = Math.PI; scene.add(root);   // 中では +z がコートの中
    const bd = new THREE.Group(); bd.position.set(0, RIM_Y + .38, -.46); root.add(bd); put(new THREE.BoxGeometry(1.72, 1.06, .04), glass, 0, 0, 0, bd, false).renderOrder = 2;
    [[0, .53, 1.76, .05], [0, -.53, 1.76, .05], [-.86, 0, .05, 1.1], [.86, 0, .05, 1.1], [0, .06, .56, .035], [0, -.34, .56, .035], [-.28, -.14, .035, .42], [.28, -.14, .035, .42]].forEach(([x, y, w, h]) => put(new THREE.BoxGeometry(w, h, .05), white, x, y, .005, bd));
    const pad = std(COL[k ? 0 : 1], .6); put(new THREE.BoxGeometry(1.76, .09, .09), pad, 0, -.56, 0, bd);
    const ring = new THREE.Group(); ring.position.set(0, RIM_Y, -.42); root.add(ring); const t = put(new THREE.TorusGeometry(RIM_R, .022, 10, 36), orange, 0, 0, .42, ring); t.rotation.x = Math.PI / 2; put(new THREE.BoxGeometry(.2, .05, .14), orange, 0, -.01, .04, ring);
    const ng = new THREE.CylinderGeometry(RIM_R * .98, RIM_R * .62, .44, 24, 8, true); ng.translate(0, -.22, 0); const net = new THREE.Mesh(ng, new THREE.MeshStandardMaterial({ map: nt, transparent: true, alphaTest: .3, side: THREE.DoubleSide, roughness: .8 })); net.position.set(0, 0, .42); net.castShadow = true; ring.add(net);
    put(new THREE.BoxGeometry(.2, .2, 1.75), steel, 0, RIM_Y + .3, -1.35, root); const pole = put(new THREE.BoxGeometry(.32, RIM_Y + .5, .32), steel, 0, (RIM_Y + .5) / 2, -2.15, root); put(new THREE.BoxGeometry(.6, 1.7, .55), pad, 0, .85, -2.12, root); pole.castShadow = true;
    return { root, ring, net, rest: ng.attributes.position.array.slice(), bend: 0, bv: 0, pull: 0, pv: 0, wave: 0 };
  });
  // 選手・ボール
  makeMats(); const squads = [0, 1].map(k => NUMS.map((n, i) => { const f = makeFigure(k, n); f.root.visible = false; scene.add(f.root); return { f, k, i, pos: v3(), y: 0, vy: 0, yaw: 0, pose: 'stand', home: v3(), sway: 0, face: 'ball', path: null, mark: null, off: null, hold: null, side: -1, bp: v3(0, .92, .36), ph: 0, float: false }; }));
  const ref = { f: makeFigure(2, 0), k: 2, i: 5, pos: v3(-1.05, 0, 0), y: 0, vy: 0, yaw: Math.PI / 2, pose: 'stand', home: v3(-1.05, 0, 0), sway: 0, face: 'cam', path: null, mark: null, off: null, hold: null, side: -1, bp: v3(0, .88, .4), ph: 0, float: false }; scene.add(ref.f.root);   // 審判のひつじ
  const bmat = new THREE.MeshPhysicalMaterial({ map: ballTexture(), roughness: .55, clearcoat: .15, emissive: 0xe07a2c, emissiveIntensity: .12 }), ball = put(new THREE.SphereGeometry(BALL_R, 28, 20), bmat, 0, BALL_R, 0);
  const glowTex = softDot('rgba(255,236,170,1)', 'rgba(255,170,60,.5)'), trail = Array.from({ length: 14 }, (_, i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false })); s.scale.setScalar(.42 - i * .02); scene.add(s); return s; }), hist = [];
  // 紙ふぶき
  const CN = 260, cg = new THREE.BufferGeometry(), cp = new Float32Array(CN * 3).fill(-99), cc = new Float32Array(CN * 3), cv = []; cg.setAttribute('position', new THREE.BufferAttribute(cp, 3)); cg.setAttribute('color', new THREE.BufferAttribute(cc, 3)); const conf = new THREE.Points(cg, new THREE.PointsMaterial({ size: .13, vertexColors: true })); conf.frustumCulled = false; scene.add(conf); let confT = 0;
  function confetti(at, n = CN) { if (reduced) return; confT = 4; const cols = [0xffd84a, 0xff6b6b, 0x6bc5ff, 0xb8f36b, 0xffffff, 0xff9cf0]; for (let i = 0; i < n; i++) { cp[i * 3] = at.x + rnd(-.3, .3); cp[i * 3 + 1] = at.y + rnd(0, .3); cp[i * 3 + 2] = at.z + rnd(-.3, .3); const a = rnd(0, TAU), s = rnd(.6, 3.6); cv[i] = [Math.cos(a) * s, rnd(2, 5.6), Math.sin(a) * s, rnd(0, 9)]; new THREE.Color(cols[i % 6]).toArray(cc, i * 3); } cg.attributes.color.needsUpdate = true; }

  /* ── 場面の時計と待ち ── */
  const S = { t: 0, slow: 1, kinds: [0, 1], att: 0, cheer: [0, 0], shake: 0, zoom: 0, cam: { mode: 'intro', pos: v3(7, 4.6, 9), look: v3(0, 1, 0), tp: v3(), tl: v3(), ang: 0, who: null }, view: null };
  let jobs = [], gen = 0;
  const tw = (sec, fn) => { const g = gen; const p = new Promise((res, rej) => { jobs.push({ t0: S.t, sec: Math.max(0, sec), fn, res, rej, g }); if (fn) fn(0); }); p.catch(() => {}); return p; }, wait = sec => tw(sec);
  const me = i => squads[S.kinds[0]][i], side = t => squads[S.kinds[t]], A = i => side(S.att)[i], D = i => side(1 - S.att)[i], dir = () => (S.att ? 1 : -1);
  const P = (x, q, y = 0) => v3(-dir() * x, y, dir() * (HZ - q)), hoop = () => hoops[S.att], qOf = p => HZ - dir() * p.pos.z, xOf = p => -dir() * p.pos.x;
  const all = () => [...side(0), ...side(1)];

  /* ── 選手の動き ── */
  const set = (p, o) => Object.assign(p, o);
  function put2(p, x, q, o = {}) { p.pos.copy(P(x, q)); p.home.copy(p.pos); p.push = v3(); p.path = null; p.y = 0; p.vy = 0; p.float = false; p.f.vx = p.f.vz = 0; set(p, { pose: 'ready', face: 'ball', mark: null, sway: 0, hold: null, sad: 0, reach: null, ...o }); p.yaw = wantYaw(p); }
  // pts … 通る点 [[x, q], …]。sec 秒でなめらかに走る
  function run(p, pts, sec, o = {}) { const c = new THREE.CatmullRomCurve3([p.pos.clone(), ...pts.map(a => P(...a))], false, 'centripetal'); p.mark = null; p.sway = 0; const { ease = easeIO, ...r } = o; set(p, r); p.path = { c, t0: S.t, sec, ease }; p.home.copy(c.points[c.points.length - 1]); return wait(sec); }
  function jump(p, h, o = {}) { p.vy = Math.sqrt(2 * GRAV * h); p.y = .001; set(p, o); return wait(2 * p.vy / GRAV); }
  /* くつのきしむ音：床の上で速さか向きが急に変わったとき（走り出し・急停止・切り返し）と、着地で鳴らす。近い選手ほど大きく、画面の左右から聞こえる */
  let squeakT = -9;
  function floorSound(k, at, v) { const d = _w.copy(at).sub(camera.position).length(); _w.copy(at).project(camera); sound(k, v * clamp(1.25 - d * .045, .5, 1), clamp(_w.x * .6, -.7, .7)); }   // ボールのはずむ音：近いほど大きく
  function squeak(p, v) { if (S.slow < .5 || S.t - (p.sqT ?? -9) < .3 || S.t - squeakT < .07) return; p.sqT = squeakT = S.t; const d = _w.copy(p.pos).sub(camera.position).length(); _w.copy(p.pos).project(camera); sound('squeak', clamp(v, .2, 1) / (1 + (d / 9) ** 2), clamp(_w.x, -1, 1) * .7); }
  const wantYaw = p => { const F = p.face; if (F === 'keep') return p.yaw; if (F === 'move') return p.path ? p.moveYaw ?? p.yaw : p.yaw; const at = F === 'ball' ? ball.position : F === 'hoop' ? hoop().root.position : F === 'cam' ? camera.position : F.pos || F; const x = at.x - p.pos.x, z = at.z - p.pos.z; return x * x + z * z < .04 ? p.yaw : Math.atan2(x, z); };
  const _n = v3(), _l = v3(), _w = v3();
  /* 1) 台本どおりの位置を進める → 2) spread() でほかの選手やカメラをよける → 3) drawPlayer() で体を動かす。
     p.pos … 台本の位置、p.push … よけた分、p.at … 画面に出す位置（pos + push） */
  function movePlayer(p, dt) {
    p.push ??= v3(); p.at ??= p.pos.clone(); p.was ??= v3(); p.was.copy(p.pos); p.wasPush ??= v3(); p.wasPush.copy(p.push);
    if (p.path) { const k = clamp((S.t - p.path.t0) / p.path.sec, 0, 1); p.path.c.getPoint(p.path.ease(k), p.pos); if (k >= 1) p.path = null; }
    else { let to = p.home; if (p.mark) { to = _w.copy(p.mark.pos).lerp(hoop().root.position, p.off ?? .16); const m = _l.copy(to).sub(p.mark.pos).setY(0).length(); const g = gapOf(p, p.mark) + .06; if (m < g) to.copy(p.mark.pos).add(_l.setLength(g)); } if (p.step) to = _w.copy(to).add(p.step); if (p.sway) { to = _w.copy(to); to.x += Math.sin(S.t * 1.3 + p.i * 2.1) * p.sway; to.z += Math.cos(S.t * 1.05 + p.i * 1.7) * p.sway * .8; } _l.copy(to).sub(p.pos); _l.y = 0; const d = _l.length(), m = Math.min(d, Math.max(d * 4, 0) * dt, 3.4 * dt); if (d > .004) p.pos.addScaledVector(_l, m / d); }
    if (p.vy || p.y > 0) { if (!p.float) { p.vy -= GRAV * dt; p.y += p.vy * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; if (p.land) p.land(); p.land = null; p.squash = 1; squeak(p, .75); } } }
    p.squash = Math.max(0, (p.squash || 0) - dt * 3.4);
  }
  /* 選手どうしがめりこまないように間を空け、カメラのすぐ前や、見せたい選手との間に入った選手は横へどかす（消さない）。
     ボールを持つ選手と、カメラが追う選手は動かさず、ほかの選手がよける */
  const WIDE = [.43, .52, .47], gapOf = (a, b) => WIDE[a.k] + WIDE[b.k], _c = v3(), _e = v3();   // 体の幅の半分（パンダ・たてがみのあるライオン・ひつじ）
  function spread(real) {
    const L = [...all(), ref], c = S.cam, C = c.pos, W = c.who, aim = c.mode === 'rim' || c.mode === 'under', jumpCut = c.fresh; c.fresh = false;
    L.forEach(p => { p.push.multiplyScalar(Math.exp(-Math.max(real * S.slow, real * .02) * 3.2)); p.at.copy(p.pos).add(p.push); p.sp = Math.hypot(p.pos.x - p.was.x, p.pos.z - p.was.z) / Math.max(real * S.slow, 1e-4); p.mass = S.b.by === p || p === W && !aim ? 0 : p === S.shooter || p === S.blocker ? .25 : p === ref && p.path == null ? .1 : 1 + Math.min(3, p.sp * .6); });
    const T = W && !aim ? _c.copy(W.at).setY(W.y + 1) : _c.copy(c.look), dx = T.x - C.x, dz = T.z - C.z, len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len, rise = (T.y - C.y) / len, lim = jumpCut ? 9 : real * (S.slow < .5 ? 3.5 : 6);
    if (c.mode !== 'intro' && c.mode !== 'win') L.forEach(p => {   // カメラの前を空ける
      if (!p.mass || p === S.blocker && !aim && (p.at.x - C.x) * ux + (p.at.z - C.z) * uz > 1.9) { p.los = 0; return; } const x = p.at.x - C.x, z = p.at.z - C.z, t = x * ux + z * uz, off = x * uz - z * ux, line = W || aim, near = 1.9, y = C.y + rise * t; let need = 0;
      if (t > -.35 && t < near) need = .62 + Math.max(0, t) * .34; else if (line && t >= near && t < len - .7) need = .74; if (y - t * .36 > p.y + 1.62) need = 0;   // 頭の上を見通せるなら、よけなくてよい
      if (Math.abs(off) >= need) { p.los = 0; return; } const s = p.los || (p.los = off < 0 ? -1 : 1), m = Math.min(lim, Math.abs(s * need - off)) * Math.sign(s * need - off); p.push.x += uz * m; p.push.z -= ux * m; p.at.copy(p.pos).add(p.push);
    });
    const dt = real * S.slow; if (dt > 1e-3 && !jumpCut) for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {   // このまま走るとぶつかる2人は、着く前から少しずつ左右に分かれる
      const a = L[i], b = L[j], vx = (b.pos.x - b.was.x - a.pos.x + a.was.x) / dt, vz = (b.pos.z - b.was.z - a.pos.z + a.was.z) / dt, vv = vx * vx + vz * vz; if (vv < .6 || vv > 900) continue; const x = b.at.x - a.at.x, z = b.at.z - a.at.z, tc = -(x * vx + z * vz) / vv; if (tc <= 0 || tc > .6) continue;
      const near = gapOf(a, b) + .06, sp = Math.sqrt(vv), nx = -vz / sp, nz = vx / sp, off = x * nx + z * nz, k = (near - Math.abs(off)) * Math.min(1, dt / Math.max(tc - .06, dt)) * (off < 0 ? -1 : 1), w = a.mass + b.mass; if (Math.abs(off) >= near || !w) continue;
      a.push.x -= nx * k * a.mass / w; a.push.z -= nz * k * a.mass / w; b.push.x += nx * k * b.mass / w; b.push.z += nz * k * b.mass / w; a.at.copy(a.pos).add(a.push); b.at.copy(b.pos).add(b.push);
    }
    L.forEach(p => { if (p.float) return; const d = p.at.z < 0 ? -1 : 1, q = HZ - d * p.at.z, r = Math.hypot(p.at.x, q); if (q < -.6) p.push.z += d * (q + .6); else if (r < .74 && q > -.6) { const k = (.74 - r) / (r || 1); p.push.x += (r ? p.at.x : .74) * k; p.push.z -= d * Math.max(q, .1) * k; } p.at.copy(p.pos).add(p.push); });   // リングの真下と、ゴールの柱には入らない
    for (let n = 0; n < 10; n++) { let hit = false; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; if (Math.abs(a.y - b.y) > 1.35) continue; let x = b.at.x - a.at.x, z = b.at.z - a.at.z, d = Math.hypot(x, z); const gap = gapOf(a, b) - (a.y || b.y ? .08 : 0); if (d >= gap) continue; if (d < .01) { x = .01; z = 0; d = .01; } hit = true;
      let wa = a.mass, wb = b.mass; if (!wa && !wb) wa = wb = 1; const k = (gap - d + .001) / d / (wa + wb), side = n ? 0 : .35; x *= k; z *= k; a.push.x -= (x - z * side) * wa; a.push.z -= (z + x * side) * wa; b.push.x += (x - z * side) * wb; b.push.z += (z + x * side) * wb; a.at.copy(a.pos).add(a.push); b.at.copy(b.pos).add(b.push);   // 少し横へも動かし、正面からすれちがえるようにする
    } if (!hit) break; }
    if (!jumpCut) L.forEach(p => { if (p.pos.distanceToSquared(p.was) > 1) return; const d = _e.copy(p.push).sub(p.wasPush), m = d.length(), top = real * 7; if (m > top) { p.push.copy(p.wasPush).addScaledVector(d, top / m); p.at.copy(p.pos).add(p.push); } });   // よける速さの上限（急に横へ飛ばない）
  }
  function drawPlayer(p, dt) {
    const q = S.slow < .5 ? 0 : 1, vx = (p.pos.x - p.was.x + (p.push.x - p.wasPush.x) * q) / Math.max(dt, 1e-4), vz = (p.pos.z - p.was.z + (p.push.z - p.wasPush.z) * q) / Math.max(dt, 1e-4); if (vx * vx + vz * vz > .05) p.moveYaw = Math.atan2(vx, vz);
    if (dt > 1e-4 && dt < .06) { const e = 1 - Math.exp(-dt * 12), ax = vx - (p.svx || 0), az = vz - (p.svz || 0), slip = Math.hypot(ax, az); p.svx = (p.svx || 0) + ax * e; p.svz = (p.svz || 0) + az * e; if (!p.y && slip > .75 && !p.slip) squeak(p, slip / 2.2); p.slip = slip > (p.slip ? .45 : .75); }   // slip … 体の勢いと足の動きのずれ
    let dy = wantYaw(p) - p.yaw; dy -= TAU * Math.round(dy / TAU); p.yaw += dy * (1 - Math.exp(-dt * 10)); const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    p.f.root.position.set(p.at.x, p.y, p.at.z); p.f.root.rotation.y = p.yaw; p.f.root.updateMatrix(); p.cmd = p.cmd || { look: [0, 0] };
    const k = p.cmd; k.pose = p.pose; k.vx = vx * c - vz * s; k.vz = vx * s + vz * c; if (dt < 1e-4) k.vx = k.vz = 0; k.y = p.y; k.sad = p.sad; k.load = p.squash * .16 + (p.load || 0); k.hold = p.hold; k.side = p.side; k.ball = null; k.reach = null; if (p.reach) { const e = p.reach, inv = (v, o) => { _w.copy(v).sub(p.f.root.position); return o.set(_w.x * c - _w.z * s, _w.y, _w.x * s + _w.z * c); }; k.reach = inv(e.at || _l.copy(ball.position).add(e.off), e.a ??= v3()); k.reachTo = inv(ball.position, e.b ??= v3()); k.rw = e.w; }
    const B = p.face === 'cam' ? camera.position : S.b.by === p && p !== ref ? hoop().root.position : ball.position; _w.set(B.x, B === ball.position ? B.y : B === camera.position ? B.y : RIM_Y, B.z).sub(p.f.root.position); const lx = _w.x * c - _w.z * s, lz = _w.x * s + _w.z * c; k.look[0] = Math.atan2(lx, lz); if (Math.abs(k.look[0]) > 1.9) k.look[0] = 0; k.look[1] = -Math.atan2(_w.y - 1.25, Math.hypot(lx, lz)) * .8;
    // 持っているボール：足もとから見た点を決め、手はその点へ
    if (S.b.by === p) { if (p.hold === 'dribble') { p.ph += dt / (p.beat || .46); const u = p.ph % 1, h = 4 * u * (1 - u), sx = p.sx = lerp(p.sx ?? p.side, p.side, 1 - Math.exp(-dt * 11)); k.ball = p.bp.set(sx * .37, BALL_R + (.62 - BALL_R) * h, .34 + (p.f.vz > 1 ? .12 : 0)); if (Math.floor(p.ph) !== p.beatN) { p.beatN = Math.floor(p.ph); if (S.slow >= .5) floorSound('dribble', p.pos, 1); } } else { p.bp.lerp(_l.set(...(HOLD[p.hp] || HOLD.chest)), 1 - Math.exp(-dt * (p.hk || 13))); k.ball = p.bp; } }
    pose(p.f, k, S.t, dt); blinkStep(p.f, S.t * 1000);
  }
  const HOLD = { chest: [0, .88, .4], low: [-.24, .62, .3], over: [0, 1.62, .3], shoot: [-.21, 1.62, .27], dunk: [-.17, 1.76, .3], dip: [0, .7, .42], toss: [0, 1.3, .5], hug: [0, .74, .4] };

  /* ── ボール ── */
  S.b = { by: null, mode: 'free', v: v3(), spin: v3(6, 0, 0), from: v3(), to: v3(), t0: 0, sec: 1, h: 1, hot: 0 };
  function give(p, hold = 'dribble', hp = 'chest') { if (S.b.by && S.b.by !== p) S.b.by.hold = null; const q = p.f.root; q.updateMatrixWorld(); p.bp.copy(q.worldToLocal(_l.copy(ball.position))); if (p.bp.length() > 2.2) p.bp.set(...HOLD.chest); p.sx = p.side; S.b.by = p; S.b.mode = 'held'; p.hold = hold; p.hp = hp; p.hk = 13; if (hold === 'dribble') { p.ph = .5; p.beatN = 0; } }
  function free(v) { const b = S.b; if (b.by) b.by.hold = null; b.by = null; b.mode = 'free'; b.v.copy(v || v3()); }
  function fly(to, sec, h, hot = 0) { const b = S.b; if (b.by) b.by.hold = null; b.by = null; b.mode = 'fly'; b.from.copy(ball.position); b.to.copy(to); b.t0 = S.t; b.sec = sec; b.h = h; b.hot = hot; return wait(sec); }
  function stepBall(dt, real) {
    const b = S.b;
    if (b.mode === 'held') { const r = b.by.f.root; r.updateMatrixWorld(); ball.position.copy(r.localToWorld(_l.copy(b.by.cmd.ball || b.by.bp))); if (b.by.hold === 'dribble') ball.rotation.x += dt * 7; }
    else if (b.mode === 'fly') { const k = clamp((S.t - b.t0) / b.sec, 0, 1); ball.position.lerpVectors(b.from, b.to, k); ball.position.y += 4 * b.h * k * (1 - k); ball.rotation.x -= dt * 11; }
    else { b.v.y -= 9.2 * dt; ball.position.addScaledVector(b.v, dt); if (ball.position.y < BALL_R) { ball.position.y = BALL_R; if (b.v.y < -.9) floorSound('bounce', ball.position, clamp(-b.v.y / 5, .2, 1)); b.v.y = b.v.y < -.6 ? Math.min(3.9, -b.v.y * .66) : 0; b.v.x *= .86; b.v.z *= .86; } ball.rotation.x += b.v.z * dt * 5; ball.rotation.z -= b.v.x * dt * 5; ball.position.x = clamp(ball.position.x, -8.3, 8.3); ball.position.z = clamp(ball.position.z, -12.6, 12.6); }
    b.hot = Math.max(0, b.hot - (b.mode === 'fly' ? 0 : real * 2.2)); hist.unshift(ball.position.clone()); if (hist.length > trail.length * 2) hist.pop(); trail.forEach((s, i) => { const h = hist[i * 2 + 1], on = h && b.hot > 0; s.visible = !!on; if (on) { s.position.copy(h); s.material.opacity = b.hot * .5 * (1 - i / trail.length); } });
  }
  /* ネットとリングのゆれ（ばね） */
  function stepHoops(dt) { hoops.forEach(h => { h.bv += (-h.bend * 210 - h.bv * 7) * dt; h.bend += h.bv * dt; h.ring.rotation.x = h.bend; h.pv += (-h.pull * 130 - h.pv * 5.4) * dt; h.pull += h.pv * dt; h.wave = Math.max(0, h.wave - dt * .9); if (Math.abs(h.pull) + Math.abs(h.pv) * .1 + h.wave < .002 && !h.live) return; h.live = Math.abs(h.pull) + Math.abs(h.pv) * .1 + h.wave >= .002; const a = h.net.geometry.attributes.position, r = h.rest; for (let i = 0; i < a.count; i++) { const x = r[i * 3], y = r[i * 3 + 1], z = r[i * 3 + 2], u = -y / .44, k = 1 + Math.sin(u * Math.PI) * h.pull * .9 + u * h.pull * .5; a.setXYZ(i, x * k + Math.sin(S.t * 13 + u * 4) * h.wave * u * .1, y * (1 + h.pull * .75), z * k + Math.cos(S.t * 11 + u * 3) * h.wave * u * .1); } a.needsUpdate = true; }); }
  const swish = (h, f = 1) => { h.pv = 5.4 * f; h.wave = f; h.live = true; };

  /* ── カメラ ── */
  function camera2(real) {
    const c = S.cam, w = c.who, wx = w ? xOf(w) : 0, wq = w ? qOf(w) : 5, wy = w ? w.y : 0, port = S.view && S.view.w < S.view.h * 1.15; c.ang += real; let k = 3.2; const to = (a, b) => { c.tp.copy(P(...a)); c.tl.copy(P(...b)); };
    switch (c.mode) {
      case 'intro': c.tp.set(Math.sin(c.ang * .16 + .6) * 8.2, 3.7, Math.cos(c.ang * .16 + .6) * 9.6); c.tl.set(0, 1.4, 0); break;
      case 'tip': c.tp.set(port ? 3.7 : 4.5, 1.95, .1); c.tl.set(0, 1.15 + clamp(ball.position.y, .8, 2.4) * .25, 0); break;
      case 'play': to([1.5 + Math.sin(c.ang * .3) * .25, port ? 12.4 : 12, 3.1], [.1, 4.4, .75]); break;                        // 攻める人のうしろから、守りとゴールを見る
      case 'def': to([3.3 + Math.sin(c.ang * .3) * .25, -.5, 2.9], [.05, 5.9, .55]); k = 3.6; break;                       // 相手の攻撃：守りのうしろから、向かってくる相手を見る
      case 'follow': to([wx * .55 + 1.5, wq + 4.1, 2.1], [wx * .55, Math.max(.4, wq - 3), 1.15]); k = 4.6; break;
      case 'pass': to([wx * .35 + 2.6 * (wx > 0 ? -1 : 1), wq + 4.4, 2.5], [wx * .8, wq - .3, 1.2]); k = 4.4; break;
      case 'catch': { const a = c.a0, d = (port ? 3.7 : 3.3) - Math.min(.45, c.ang * .45); to([wx + Math.sin(a) * d, wq + Math.cos(a) * d, 1.4], [wx, wq, 1.12 + wy * .6]); k = 6; break; }   // パスを受ける選手を、ボールが来るほうから大きく映す
      case 'hang': { const a = c.a0 + c.ang * .1 * c.turn, d = port ? 3.7 : 3.4; to([wx + Math.sin(a) * d, wq + Math.cos(a) * d, .75 + wy * .4], [wx + (0 - wx) * .12, wq * .9, 1.35 + wy * .75]); k = 7; break; }   // 空中で止まって見える間：低い所からゆっくり回りこむ
      case 'rim': to([1.9 * (c.sg || 1), 3.0, 1.95], [0, .1, 2.12]); k = 6; break;
      case 'under': to([2.7 * (c.sg || 1), 1.35, 1.7], [0, .45, 1.95]); k = 8; break;
      case 'free': to([2.1, 7.7, 2.15], [.1, 1.6, 1.35]); break;
      case 'face': { const f = w.yaw, d = c.d || 2.7; c.tp.set(w.at.x + Math.sin(f + .35) * d, 1.15 + wy, w.at.z + Math.cos(f + .35) * d); c.tl.set(w.at.x, .98 + wy, w.at.z); k = 6; break; }
      case 'win': c.tp.set(Math.sin(.55 * Math.sin(c.ang * .3)) * 5, 1.5, Math.cos(.55 * Math.sin(c.ang * .3)) * 5); c.tl.set(0, .95, 0); break;
    }
    if (c.mode === 'play' || c.mode === 'def') c.tp.y += clamp((c.pos.distanceTo(c.tp) - 1.5) / 6, 0, 1) * 2.2;   // 反対側へ移る間は、選手の頭の上を通る
    const e = c.cut ? 1 : 1 - Math.exp(-real * k); if (c.cut) c.fresh = true; c.cut = false; c.pos.lerp(c.tp, e); c.look.lerp(c.tl, e); { const q = HZ - Math.abs(c.pos.z), m = 1.55 * clamp(Math.min(q + 5, 3.2 - q) / 2.2, 0, 1); if (c.mode !== 'intro' && c.mode !== 'win' && Math.abs(c.pos.x) < m) { c.side = c.side || (c.pos.x < 0 ? -1 : 1); c.pos.x = c.side * m; } else c.side = 0; }   // ゴールの中を通りぬけない
    camera.position.copy(c.pos); if (S.shake > 0 && !reduced) { const a = S.shake * .09; camera.position.x += rnd(-a, a); camera.position.y += rnd(-a, a); } S.shake = Math.max(0, S.shake - real * 2.4); S.zoom = Math.max(0, S.zoom - real * 9); camera.lookAt(c.look);
  }
  /* 空中で止まる場面のカメラの向き：ほかの選手がなるべく間に入らない角度を選ぶ（a0 … はじめの案） */
  function clearAngle(p, a0, turn) {
    const goal = o => (o.path ? o.home : o.pos), xo = o => -dir() * goal(o).x, qo = o => HZ - dir() * goal(o).z, px = xo(p), pq = qo(p), others = all().filter(o => o !== p); let best = null;
    [0, .3, -.3, .6, -.6, .95, -.95, 1.3, -1.3, -2 * a0].forEach(k => [turn, -turn].forEach(t => { let cost = Math.abs(k) * .16 + (t === turn ? 0 : .05); const V = S.view, half = Math.atan(.374 * Math.max(1.15, V ? V.w / V.h : 1.5)); [0, .35, .7].forEach(s => { const a = a0 + k + s * t, dx = -Math.sin(a), dq = -Math.cos(a), cx = px - dx * 3.5, cq = pq - dq * 3.5; if (cq < -1) cost += 2; { const g = Math.atan2(-cx, -cq) - Math.atan2(dx, dq), e = Math.abs(Math.abs(g - TAU * Math.round(g / TAU)) - half); if (e < .2) cost += (.2 - e) * 2; } others.forEach(o => { const x = xo(o) - cx, q = qo(o) - cq, f = x * dx + q * dq, off = Math.abs(x * dq - q * dx), need = f < 2 ? .62 + Math.max(0, f) * .34 : .74; if (f > -.35 && f < 2.8 && off < need) cost += (need - off) * (o === S.blocker ? .5 : 1) + .15; }); }); if (!best || cost < best.cost) best = { cost, a0: a0 + k, turn: t }; }));
    return { a0: best.a0, turn: best.turn };
  }
  /* パス：ボールが手をはなれたら、受ける選手（とられるときは、とる選手）を映す。from … ボールが来る位置 */
  const catchCam = (p, from) => { const t = p.path ? p.home : p.pos, a = Math.atan2(-dir() * (from.x - t.x), -dir() * (from.z - t.z)), s = a < 0 ? -1 : 1; cam('catch', p, true, clearAngle(p, a + s * .3, s)); };
  const cam = (mode, who = null, cut = false, o = {}) => { Object.assign(S.cam, { mode, who, cut, ...(mode !== S.cam.mode ? { ang: 0 } : {}), ...o }); };

  /* ── 並び ── */
  const SPOT = [[0, 7.1], [-4.5, 4.9], [4.5, 4.9], [-3.1, 1.3], [2.3, 2.4]];
  function defend(tac, ms = 0) {
    const zone = [[-1.5, 4.7], [1.5, 4.7], [-2.7, 1.9], [2.7, 1.9], [0, 1.6]], press = [[0, 6.25], [-1.35, 6.1], [3.1, 4.5], [-2.5, 1.5], [1.6, 2.1]];
    side(1 - S.att).forEach((p, i) => { p.pose = { man: 'guard', zone: 'zone', press: 'press' }[tac] || 'guard'; p.face = 'ball'; const to = tac === 'zone' ? zone[i] : tac === 'press' ? press[i] : null; if (to) { p.mark = null; if (ms) run(p, [to], ms); else { p.path = null; p.home.copy(P(...to)); } p.sway = tac === 'zone' ? .3 : .12; } else { p.path = null; p.mark = A(i); p.off = i === 0 ? .155 : .2; p.sway = .06; } });
  }
  /* 攻守の並びにつく。jog … 走って並ぶ（false なら、すぐその場に） */
  async function line(att, { jog = 1.6 } = {}) {
    S.att = att; S.slow = 1; S.cheerPose = null; const order = side(att);
    if (jog) { order.forEach((p, i) => { set(p, { pose: 'stand', face: 'move', hold: S.b.by === p ? p.hold : null, sad: 0, y: 0, vy: 0, float: false }); run(p, [SPOT[i]], jog * rnd(.9, 1.05), { face: 'move' }); }); side(1 - att).forEach((p, i) => { const [x, q] = SPOT[i]; set(p, { sad: 0, hold: null, y: 0, vy: 0, float: false, pose: 'stand' }); run(p, [[x * .8, q * .8]], jog * rnd(.85, 1), { face: 'move' }); }); }
    else { order.forEach((p, i) => put2(p, ...SPOT[i])); side(1 - att).forEach((p, i) => { const [x, q] = SPOT[i]; put2(p, x * .8, q * .8, { pose: 'guard' }); }); }
    if (S.b.by !== A(0)) { ball.position.copy(P(-.35, SPOT[0][1], .6)); A(0).side = -1; give(A(0)); } A(0).hold = 'dribble'; A(0).beat = .5; cam(att ? 'def' : 'play');
    if (jog) await wait(jog); order.forEach((p, i) => { p.face = i ? 'ball' : 'hoop'; p.pose = i ? 'ready' : 'stand'; p.sway = i ? .34 : .16; }); defend('man');
  }
  const idle = () => { [1, 2].forEach(i => { if (Math.random() < .5) A(i).pose = 'call'; }); };

  /* ── 1問目のあと：守りをぬく（level 'open' フリー・'tight' 守りがついてくる） ── */
  const closest = (x, q, not) => { const t = P(x, q); return side(1 - S.att).filter(p => p !== not).reduce((m, p) => (p.pos.distanceTo(t) < m.pos.distanceTo(t) ? p : m)); };   // その場所にいちばん近い守り
  async function advance(tac, level) {
    const o = level === 'open', a = A(0), d = D(0); S.blocker = null;
    if (tac === 'drive') {
      cam(S.att ? 'def' : 'follow', a); a.beat = .3; a.side = 1; run(d, [[-1.25, 6.2]], .42, { pose: 'poke' }); await run(a, [[-.5, 6.7]], .34, { face: 'hoop' });
      a.side = -1; if (o) { d.pose = 'beaten'; run(d, [[-1.5, 5.4]], .5); } else run(d, [[.05, 4.5], [.35, 3.1]], .95, { pose: 'guard' }); sound('whoosh');
      run(D(1), [[-2, 4.2], [-1.4, 3]], 1); run(D(4), o ? [[2.6, 2]] : [[1.0, 1.45]], .85, { pose: o ? 'beaten' : 'tight' }); await run(a, [[.75, 5.7], [1.15, 4.1], [.95, o ? 2.6 : 2.95]], .95, { face: 'move', ease: p => p * (.55 + .45 * p) }); a.face = 'hoop';
    } else if (tac === 'pass') {
      const s = Math.random() < .5 ? 1 : 2, x = s === 1 ? -4.55 : 4.55, r = A(s), g = closest(x * .7, 3, d), side1 = s === 1 ? -1 : 1; a.hold = 'both'; a.hp = 'over'; a.face = r; cam('pass', r); r.pose = 'call'; run(r, [[x * .86, 3.6], [x * .98, 2.85]], .85, { face: 'ball' }); run(g, o ? [[x * .5, 3.4]] : [[x * .72, 2.7]], .85, { pose: o ? 'beaten' : 'guard' }); await wait(.4);
      a.pose = 'overPass'; r.pose = 'catch'; sound('pass'); const t = P(x * .98, 2.85, .98); t.addScaledVector(_w.copy(a.pos).sub(t).setY(0).normalize(), .5); setTimeout0(.12, () => catchCam(r, a.pos)); await fly(t, .62, 1.25, 1); sound('catch'); give(r, 'both', 'chest'); r.pose = 'ready'; r.face = 'hoop'; a.pose = 'stand'; if (!o) run(g, [[x * .83 - side1 * .1, 2.35]], .3, { pose: 'tight' }); S.shooter = r; S.guard = g; await wait(.3); return;
    } else {
      const c = A(4); cam(S.att ? 'def' : 'follow', a); run(c, [[1.9, 5.2], [1.02, 6.2]], .62, { face: 'move' }); a.beat = .4; await wait(.6); c.pose = 'screen'; c.face = d; a.side = 1; a.beat = .3; await wait(.2); a.side = 1;
      run(a, [[.95, 6.9], [1.75, 5.7], [1.5, o ? 3.35 : 3.6]], 1.0, { face: 'move' }); await run(d, [[.28, 6.35]], .3, { pose: 'guard' }); sound('thud'); d.pose = 'beaten'; S.shake = .4; if (o) run(d, [[-.05, 6.0]], .3); else { run(D(4), [[1.7, 2.4]], .6, { pose: 'tight' }); } run(D(1), [[-1, 4.4]], .6); run(c, [[.6, 4.4], [.1, 2.2]], .9, { face: 'move', pose: 'stand' }); await wait(.68); a.face = 'hoop';
    }
    S.shooter = a; S.guard = o ? null : D(4);
  }
  /* ボールをうばわれる（1問目で止められた） */
  async function steal(tac) {
    const a = A(0), d = D(0);
    if (tac === 'pass') { const s = Math.random() < .5 ? 1 : 2, x = s === 1 ? -4.4 : 4.4, r = A(s), g = closest(x * .55, 5.6, d); cam('pass', r); a.hold = 'both'; a.hp = 'over'; a.face = r; r.pose = 'call'; await wait(.38); a.pose = 'overPass'; r.pose = 'catch'; sound('pass'); run(g, [[x * .55, 5.6]], .36, { pose: 'zone' }); fly(P(x * .56, 5.55, 1.35), .5, .7, 1); setTimeout0(.1, () => catchCam(g, a.pos)); await wait(.32); jump(g, .3, { pose: 'block' }); await wait(.18); sound('catch'); S.stealer = g; g.y = Math.max(g.y, .1); give(g, 'both', 'chest'); r.pose = 'stand'; r.sad = 1; }
    else {
      cam(S.att ? 'def' : 'follow', a); if (tac === 'screen') { run(A(4), [[1.4, 5.5]], .4, { face: 'move' }); } a.side = 1; run(a, [[.45, 6.55]], .4); await run(d, [[.2, 5.95]], .3, { pose: 'guard' }); d.pose = 'poke'; sound('whoosh'); await wait(.17); sound('steal'); S.shake = .35;
      const g = closest(-1.35, 5, d), at = P(-1.3, 5.1, BALL_R + .2); fly(at, .42, .35, .6); a.pose = 'beaten'; await run(g, [[-1.35, 5.0]], .42, { face: 'ball', pose: 'guard' }); S.stealer = g; g.side = 1; give(g, 'dribble'); g.beat = .34; run(g, [[-1.8, 6.9], [-1.2, 9.4]], 1.15, { face: 'move', pose: 'stand' });
    }
    side(S.att).forEach(p => { p.sad = 1; if (!p.path) p.pose = 'stand'; });
  }
  /* 2問目の前：シュートのジャンプ。頂点の近くで、ゆっくりになる */
  async function hang(tac, level) {
    const p = S.shooter, g = level === 'tight' ? S.guard : null, near = tac === 'drive', mine = S.att === 0, x = xOf(p), q = qOf(p); p.hold = 'both'; p.hp = 'chest'; p.pose = 'ready'; p.load = .12; await wait(near ? .1 : .2); p.load = 0;
    p.hold = 'shoot'; p.hp = near ? 'dunk' : 'shoot'; p.hk = 11; if (near) run(p, [[x * .5, q - .75], [x * .25, q - (level === 'open' ? 1.25 : .95)]], 1.0, { face: 'hoop', ease: easeO }); jump(p, near ? .62 : .46); sound('jump');
    const b = g || (mine ? null : nearest(p)); S.blocker = b; if (b) { const bx = xOf(p), bq = qOf(p); if (!mine || g) { run(b, [[bx * (near ? .4 : .86), Math.max(.5, bq - (near ? 1.75 : .62))]], .3, { face: p, pose: 'tight' }); setTimeout0(.16, () => jump(b, .36, { pose: 'block' })); } }
    const view = clearAngle(p, S.cam.mode === 'catch' ? S.cam.a0 : tac === 'pass' ? (x > 0 ? -1.0 : 1.0) : mine ? 1.15 : (x > 0 ? 2.2 : -2.2), x > 0 ? -1 : 1), way = P(xOf(p) + Math.sin(view.a0) * 3.5, qOf(p) + Math.cos(view.a0) * 3.5).sub(p.pos).setY(0), now = S.cam.pos.clone().sub(p.pos).setY(0); cam('hang', p, way.angleTo(now) > .9, view);   // 大きく回りこむときは、途中で選手に近づかないように切りかえる
    S.zoom = 3; await wait(near ? .3 : .27); S.slow = .03;
  }
  const nearest = p => side(1 - S.att).reduce((m, d) => (d.pos.distanceTo(p.pos) < m.pos.distanceTo(p.pos) ? d : m)), setTimeout0 = (sec, fn) => { wait(sec).then(fn, () => {}); };
  /* 決まる：kind 'dunk'・'layup'・'jump'・'three' */
  async function make(kind) {
    const p = S.shooter, h = hoop(), top = P(0, 0, RIM_Y + .06); S.slow = 1; const sg = xOf(p) >= 0 ? 1 : -1;
    if (kind === 'dunk') {
      p.float = true; p.path = null; p.hp = 'dunk'; cam('under', p, true, { sg }); S.zoom = 5; const y0 = p.y, a = p.pos.clone(), b = P(sg * .12, p.k ? .9 : .84), grip = P(sg * .12, RIM_R + .03, RIM_Y + .06); sound('shoot', .8); await tw(.46, k => { const e = easeIO(k); p.pos.lerpVectors(a, b, e); p.home.copy(p.pos); p.y = lerp(y0, 1.02, Math.sin(Math.min(1, k * 1.15) * Math.PI / 2)); });
      p.pose = 'slam'; p.hold = null; p.reach = { at: grip, w: 1 }; await fly(top, .07, 0);   // 手はリングの手前のふちをつかむ
      S.b.mode = 'free'; S.b.v.set(0, -6.5, 0); sound('dunk'); swish(h, 1.35); h.bv = 5.5; S.shake = 1.3; S.zoom = 7; S.cheer[S.att] = 1; await wait(.42); p.float = false; p.vy = -.3; p.pose = 'stand'; run(p, [[xOf(p), 1.35]], .42, { face: 'keep', ease: easeO }); tw(.12, k => { if (p.reach) { p.reach.at = grip.clone().add(P(0, 0).sub(P(0, .5)).multiplyScalar(-k)); p.reach.w = 1 - k; } }).then(() => { p.reach = null; }, () => {}); await wait(.42); p.pose = 'guts';
    } else {
      p.pose = 'follow'; sound('shoot'); const near = kind === 'layup', T = near ? .62 : kind === 'three' ? 1.05 : .86; if (!near) cam('rim', p, false, { sg: -sg }); else cam('rim', p, true, { sg });
      await fly(top, T, near ? .55 : kind === 'three' ? 1.75 : 1.25, 1); sound('swish'); swish(h, 1); S.b.mode = 'free'; S.b.v.set(0, -2.1, 0); S.cheer[S.att] = 1; S.zoom = 5; await wait(.55);
    }
    if (S.att === 0) confetti(P(0, .4, 2.4));
  }
  async function miss(tac) {
    const p = S.shooter, h = hoop(), sg = Math.random() < .5 ? -1 : 1; S.slow = 1; p.pose = 'follow'; if (S.b.by === p || S.b.by == null) { cam('rim', p, false, { sg }); sound('shoot'); const at = P(sg * (RIM_R + .02), Math.random() < .5 ? .1 : .3, RIM_Y + .13); await fly(at, tac === 'pass' ? 1.02 : tac === 'drive' ? .6 : .82, tac === 'pass' ? 1.7 : tac === 'drive' ? .5 : 1.2, .7); }
    sound('rim'); h.bv = 1.5; h.wave = .35; h.live = true; const r = D(3), rx = -sg * 1.0; run(r, [[rx, 1.35]], .5, { pose: 'tight', face: 'ball' }); fly(P(rx, 1.2, 1.75), .62, .55); await wait(.36); jump(r, .3, { pose: 'block' }); await wait(.26); sound('catch'); give(r, 'both', 'chest'); r.pose = 'ready'; p.pose = 'stand'; p.sad = 1; S.stealer = r; await wait(.35);
  }
  async function blocked() {
    const p = S.shooter, b = S.blocker || nearest(p); S.slow = 1; if (b.y < .12) { b.vy = 2.1; b.y = .12; } b.pose = 'block'; p.pose = 'follow'; await fly(b.pos.clone().lerp(p.pos, .3).setY(1.62 + b.y), .13, .02, .8); sound('block'); S.shake = .9; S.zoom = 5; S.cheer[1 - S.att] = .8;
    const sx = xOf(p) > 0 ? 1 : -1, q = qOf(p), g = D(1) === b ? D(2) : D(1); fly(P(sx * -2.2, q + 1.7, BALL_R), .55, .7, .5); await run(g, [[sx * -2.25, q + 1.75]], .62, { face: 'ball', pose: 'guard' }); sound('catch'); give(g, 'dribble'); b.pose = 'guts'; p.pose = 'stand'; p.sad = 1; S.stealer = b; await wait(.3);
  }
  /* 得点のあと：決めた選手のガッツポーズとハイタッチ。相手は肩を落とす */
  async function celebrate(cut = true) {
    const p = S.shooter, m = A(p.i === 3 ? 4 : 3); side(1 - S.att).forEach((d, i) => { d.mark = null; d.sway = 0; d.path = null; d.home.copy(d.pos); d.pose = i % 2 ? 'knees' : 'slump'; d.sad = 1; }); side(S.att).forEach(a => { if (a !== p) { a.sway = 0; a.pose = 'cheer'; a.face = p; } });
    p.y = 0; p.vy = 0; p.float = false; p.path = null; p.home.copy(p.pos); if (qOf(p) < 1.6) { p.pos.copy(P(xOf(p) || .3, 1.7)); p.home.copy(p.pos); } S.blocker = null; p.face = 'keep'; p.pose = 'guts'; p.yaw = Math.atan2(P(0, 9).x - p.pos.x, P(0, 9).z - p.pos.z); cam('face', p, cut, { d: 3 }); const q = p.pos.clone().add(v3(Math.sin(p.yaw + 1.9), 0, Math.cos(p.yaw + 1.9)).multiplyScalar(gapOf(p, m) + .06)); m.path = null; m.mark = null; m.push = v3(); m.pos.copy(q); m.home.copy(q); m.pose = 'cheer'; m.face = p; await wait(1.25);
  }
  const mourn = () => { cam('def'); };
  /* フリースロー */
  async function freeSetup(att) {
    S.att = att; S.slow = 1; const p = A(0); [[0, 3.95], [-2.1, 1.6], [2.1, 1.6], [-4, 6.4], [4, 6.4]].forEach((s, i) => put2(A(i), ...s, { pose: i ? 'ready' : 'stand', face: i ? P(0, 2) : 'hoop' })); [[-2.1, .75], [2.1, .75], [-2.1, 2.5], [2.1, 2.5], [1.4, 6.8]].forEach((s, i) => put2(D(i), ...s, { pose: 'ready', face: P(0, 2) }));
    p.side = -1; ball.position.copy(p.pos).add(v3(0, .5, 0)); give(p); p.beat = .62; S.shooter = p; S.blocker = null; cam('free', p, true); await wait(1.5); p.hold = 'both'; p.hp = 'chest'; await wait(.35); p.load = .1;
  }
  async function freeShot(ok) { const p = A(0); p.hold = 'shoot'; p.hp = 'shoot'; await wait(.28); p.load = 0; if (ok) await make('jump'); else await miss('screen'); }
  /* はじまりのジャンプボール：審判のひつじが、2人の間にボールをトスする */
  function refHold() { ref.path = null; ref.push = v3(); ref.pos.set(-1.05, 0, 0); ref.home.copy(ref.pos); ref.face = 'cam'; ref.pose = 'stand'; ref.yaw = Math.PI / 2; ref.y = ref.vy = 0; ref.f.root.position.copy(ref.pos); ref.f.root.rotation.y = ref.yaw; ball.position.set(-.65, .88, 0); give(ref, 'both', 'chest'); }
  function refLeave() { ref.pose = 'stand'; ref.face = 'move'; const c = new THREE.CatmullRomCurve3([ref.pos.clone(), v3(-2.6, 0, 0), v3(-7.55, 0, 0)], false, 'centripetal'); ref.path = { c, t0: S.t, sec: 2.6, ease: easeIO }; ref.home.set(-7.55, 0, 0); wait(2.7).then(() => { ref.face = 'ball'; }, () => {}); }   // トスのあとは、コートの外から試合を見る
  async function tipSetup() {
    S.att = 0; S.slow = 1; [0, 1].forEach(t => { const z = t ? -1 : 1; [[0, .68], [-2.1, -1.5], [2.2, 1.5], [-1.3, 3.6], [1.3, 3.6]].forEach(([x, q], i) => { const p = side(t)[i]; put2(p, 0, 0, { pose: i ? 'ready' : 'stand', face: v3(0, 0, i ? 0 : -z * 3) }); p.pos.set(x, 0, z * q); p.home.copy(p.pos); p.sway = i ? .12 : 0; p.yaw = wantYaw(p); }); }); refHold();
  }
  async function tipOff(win) {   // win … 0 あなた・1 相手
    /* ボールは手が届く高さ hit で触れられる。触れる時刻 T にジャンプの頂点が合うように跳び、勝つほうの右手がボールの手前の下側に当たって、向こう側の味方へはじく */
    const w = side(win), l = side(1 - win), z = win ? -1 : 1, r = w[1], hit = v3(0, 2.27, 0), T = .82, H = .58, up = Math.sqrt(2 * H / GRAV);
    cam('tip', null, true); ref.hp = 'dip'; ref.load = .1; await wait(.32); ref.load = 0; ref.pose = 'toss'; ref.hp = 'toss'; await wait(.13);
    fly(hit, T, .55); sound('pass'); const lean = (p, to, sec) => { p.path = { c: new THREE.LineCurve3(p.pos.clone(), v3(0, 0, to)), t0: S.t, sec, ease: easeO }; p.home.set(0, 0, to); };
    await wait(T - up); [[w[0], H, .4 * z], [l[0], .36, -.6 * z]].forEach(([p, h, to]) => { jump(p, h, { pose: 'tip' }); lean(p, to, up); p.reach = { off: v3(.03, -.105, Math.sign(to) * .15), w: 0 }; tw(up * .75, k => { if (p.reach) p.reach.w = easeIO(k); }); }); sound('jump');
    await wait(up); ball.position.copy(hit); const from = hit.clone(), sweep = v3(-.08, .02, -z * .24); S.b.mode = 'fly'; S.b.from.copy(hit); S.b.to.copy(hit); S.b.t0 = S.t; S.b.sec = 9; S.b.h = 0;
    sound('block'); S.shake = .35; S.zoom = 5; S.slow = .22; l[0].reach = null; w[0].float = true; w[0].vy = 0; await tw(.07, k => { S.b.from.copy(from).addScaledVector(sweep, k * .3); S.b.to.copy(S.b.from); });   // 触れた瞬間を、少しゆっくり見せる。この間はボールが手といっしょに動く
    S.slow = 1; w[0].float = false; w[0].reach.at = from.clone().add(w[0].reach.off).addScaledVector(sweep, 1.1); tw(.34, k => { if (w[0].reach) w[0].reach.w = 1 - easeIO(k); }).then(() => { w[0].reach = null; }, () => {});
    r.pose = 'catch'; r.sway = 0; r.home.copy(r.pos); S.att = win; setTimeout0(.16, () => catchCam(r, v3())); await fly(r.pos.clone().multiplyScalar(1 - .5 / r.pos.length()).setY(.98), .56, .16, .7); sound('catch'); S.att = win; give(r, 'both', 'chest'); r.pose = 'ready'; S.stealer = r; refLeave(); w.forEach(p => { if (p !== r) p.pose = 'cheer'; }); await wait(.6);
  }
  /* 試合の終わり：勝ったチームは真ん中で喜び、最後は相手とあいさつ（引き分けは両チームで） */
  function finale(res) {   // res 0 あなた・1 相手・-1 引き分け
    S.att = 0; S.slow = 1; free(); ball.position.set(1.7, BALL_R, 1.2); [0, 1].forEach(t => side(t).forEach((p, i) => { put2(p, 0, 0); const win = res < 0 || res === t, a = (i / 5) * TAU + (t ? .6 : 0), r = win ? (res < 0 ? 1.7 : 1.15) : 2.7 + (i % 2) * .4; if (win) p.pos.set(Math.sin(a) * r, 0, Math.cos(a) * r); else p.pos.set((i - 2) * 1.35, 0, -3.3 - (i % 2) * .4);   // 負けたチームは後ろにならぶ
       p.home.copy(p.pos); p.pose = win ? (i % 3 === 1 ? 'guts' : 'cheer') : i % 2 ? 'slump' : 'stand'; p.sad = win ? 0 : 1; p.face = 'cam'; })); cam('win', null, true); if (res !== 1) { confetti(v3(0, 2.4, 0)); S.cheer[0] = 1; } if (res) S.cheer[1] = 1;
  }

  /* 答えている間も、選手はその場で細かくステップをふむ（足もとの音も、この動きで鳴る） */
  let stepT = 0;
  function shuffle() { if (S.cam.mode !== 'play' && S.cam.mode !== 'def' || S.slow < 1 || S.t < stepT) return; stepT = S.t + rnd(.45, 1.5); const l = all().filter(p => !p.path && !p.y && S.b.by !== p && (p.mark || p.sway)); if (!l.length) return; const p = l[Math.floor(Math.random() * l.length)], a = rnd(0, TAU), r = rnd(.24, .4), s = v3(Math.cos(a) * r, 0, Math.sin(a) * r); if (p.mark) p.step = s; else { p.base = p.base && p.home.distanceTo(p.base) < .6 ? p.base : p.home.clone(); p.home.copy(p.base).add(s); } }

  /* ── 毎フレーム ── */
  let slowN = 0, frames = 0;
  function update(real) {
    const dt = real * S.slow; S.t += dt; jobs = jobs.filter(x => { if (x.g !== gen) { x.rej(CANCEL); return false; } const k = x.sec ? Math.min(1, (S.t - x.t0) / x.sec) : 1; if (x.fn) x.fn(k); if (k >= 1) { x.res(); return false; } return true; });
    shuffle(); const cast = [...all(), ref]; cast.forEach(p => movePlayer(p, dt)); camera2(real); spread(real); cast.forEach(p => drawPlayer(p, dt)); stepBall(dt, real); stepHoops(Math.min(.02, real)); [0, 1].forEach(t => { S.cheer[t] = Math.max(.1, S.cheer[t] - real * .22); }); const now = performance.now() / 1000; fans.forEach(({ im, k, ph }) => { const l = S.cheer[S.kinds.indexOf(k)]; im.position.y = Math.abs(Math.sin(now * (4.2 + l * 3) + ph * 1.05)) * .3 * l; }); ads.forEach((x, i) => { x.offset.x = (now * .04 * (i % 2 ? 1 : -1)) % 1; });
    if (confT > 0) { confT -= real; for (let i = 0; i < CN; i++) { const v = cv[i]; if (!v) continue; v[1] -= 5.2 * real; v[1] = Math.max(-1.3, v[1]); v[0] *= .985; v[2] *= .985; cp[i * 3] += (v[0] + Math.sin(now * 5 + v[3]) * .4) * real; cp[i * 3 + 1] = Math.max(.02, cp[i * 3 + 1] + v[1] * real); cp[i * 3 + 2] += v[2] * real; } if (confT <= 0) cp.fill(-99); cg.attributes.position.needsUpdate = true; }
    const f = S.cam.who ? S.cam.who.pos : S.cam.mode === 'intro' || S.cam.mode === 'win' || S.cam.mode === 'tip' ? v3() : P(0, 4.4); sun.position.set(f.x + 3, 16, f.z + 2.4); sun.target.position.copy(f); applyView(); renderer.render(scene, camera);
    if (real > .03) slowN++; if (++frames >= 90) { if (slowN > 55 && ratio > 1) { ratio = Math.max(1, ratio - .35); renderer.setPixelRatio(ratio); if (S.view) renderer.setSize(S.view.W, S.view.H, false); } slowN = frames = 0; }   // 重い端末では、画面の細かさを少しずつ下げる
  }
  /* 3Dは、パネルに隠れない所（x, y, w, h）の真ん中に見せる */
  function applyView() { const c = S.view; if (!c) return; const ar = c.w / c.h, half = Math.tan(THREE.MathUtils.degToRad((41 - S.zoom) / 2)) / Math.min(1, ar / 1.15); camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(half * c.H / c.h)); camera.aspect = c.W / c.H; camera.setViewOffset(c.W, c.H, c.W / 2 - (c.x + c.w / 2), c.H / 2 - (c.y + c.h / 2), c.W, c.H); camera.updateProjectionMatrix(); }
  function resize(W, H) { renderer.setSize(W, H, false); }
  function reset(kinds) { gen++; jobs.forEach(x => x.rej(CANCEL)); jobs = []; S.kinds = kinds; S.slow = 1; S.att = 0; confT = 0; cp.fill(-99); cg.attributes.position.needsUpdate = true; squads.forEach(q => q.forEach(p => { p.f.root.visible = true; p.load = 0; })); hoops.forEach((h, i) => { h.root.traverse(() => {}); void i; }); [0, 1].forEach(t => side(t).forEach((p, i) => { put2(p, 0, 0, { pose: 'stand' }); p.pos.set((i - 2) * 1.5, 0, t ? -2.2 : 2.2); p.home.copy(p.pos); p.face = v3(p.pos.x, 0, 0); p.yaw = wantYaw(p); })); free(); refHold(); cam('intro', null, true); }
  return { S, update, resize, reset, board, line, defend, idle, advance, steal, hang, make, miss, blocked, celebrate, mourn, freeSetup, freeShot, tipSetup, tipOff, finale, cam, wait, confetti, project: (v, W, H) => { _w.copy(v).project(camera); return [(_w.x + 1) / 2 * W, (1 - _w.y) / 2 * H]; }, debug: { scene, camera, renderer, ball, squads, hoops, THREE, side, me, ref } };
}
