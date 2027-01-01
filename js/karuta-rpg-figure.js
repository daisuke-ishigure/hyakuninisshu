/* 百人一首 3D RPG（karuta-rpg.html）の登場人物。
   主人公のパンダ・ライオンは、ほかの3Dゲームと同じ体と顔（js/karuta-dragonboat-figure.js の figure()）に、旅の着物を着せる（そのファイルは変えない）。
   村の動物は、同じ大きさの体に、それぞれの顔・耳・しっぽ・着物をつける。目・まゆ・まばたきの作り方も主人公と同じ。
   座標：前が +z、足の裏が y=0。関節（hip・torso・head・legL… armR）は全員同じ名前なので、動き（pose）は共通。 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mats, makeMats, figure as base, canvasTex, browSad, blinkStep, HIP, THIGH, ARM, HEAD_R as R } from './karuta-dragonboat-figure.js?20261223-11';
export { makeMats, canvasTex, blinkStep };

const V = (...a) => new THREE.Vector3(...a), TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const GEO = {}, geo = (k, make) => GEO[k] || (GEO[k] = make());
const ballG = r => (r < .05 ? geo('b0', () => new THREE.SphereGeometry(1, 9, 7)) : r < .13 ? geo('b1', () => new THREE.SphereGeometry(1, 14, 10)) : geo('b2', () => new THREE.SphereGeometry(1, 24, 17)));   // 小さい玉ほど、あらい形（軽くするため）

/* ── 材質（同じ色は使い回す） ── */
const cache = new Map(), once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
const fur = c => once('f' + c, () => new THREE.MeshPhysicalMaterial({ color: c, roughness: .62, sheen: .35, sheenColor: new THREE.Color(c).lerp(new THREE.Color('#ffffff'), .5), sheenRoughness: .5 }));
const cloth = c => once('c' + c, () => new THREE.MeshStandardMaterial({ color: c, roughness: .82, side: THREE.DoubleSide }));
const gloss = c => once('g' + c, () => new THREE.MeshPhysicalMaterial({ color: c, roughness: .2, clearcoat: 1, clearcoatRoughness: .1 }));
// 着物の柄：麻の葉・縞・格子・青海波・矢絣
function kimono(bg, ink, kind) {
  return once(`k${bg}${ink}${kind}`, () => {
    const t = canvasTex(256, 256, (g, w) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, w); g.strokeStyle = g.fillStyle = ink; g.lineWidth = 5;
      if (kind === 'asa') { const s = 64, h = s * .866; for (let r = -1; r < 6; r++) for (let c = -1; c < 6; c++) { const x = c * s + (r % 2 ? s / 2 : 0), y = r * h; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * s * .58, y + Math.sin(a) * s * .58); g.stroke(); } } }
      if (kind === 'shima') for (let i = 0; i < 8; i++) { g.fillRect(i * 32 + 8, 0, i % 2 ? 5 : 12, w); }
      if (kind === 'koushi') for (let i = 0; i < 6; i++) { g.globalAlpha = .75; g.fillRect(i * 43 + 8, 0, 14, w); g.fillRect(0, i * 43 + 8, w, 14); }
      if (kind === 'nami') for (let r = 0; r < 9; r++) for (let c = -1; c < 5; c++) { const x = c * 64 + (r % 2 ? 32 : 0), y = r * 32; for (const q of [30, 20, 10]) { g.beginPath(); g.arc(x + 32, y + 32, q, Math.PI, 0); g.stroke(); } }
      if (kind === 'ume') for (let i = 0; i < 9; i++) { const x = (i % 3) * 85 + 42 + (Math.floor(i / 3) % 2 ? 42 : 0), y = Math.floor(i / 3) * 85 + 42; for (let k = 0; k < 5; k++) { const a = k * TAU / 5 - Math.PI / 2; for (const X of [x, x - w]) { g.beginPath(); g.arc(X + Math.cos(a) * 11, y + Math.sin(a) * 11, 9, 0, TAU); g.fill(); } } }
      if (kind === 'ya') for (let c = 0; c < 4; c++) for (let r = -1; r < 4; r++) { const x = c * 64, y = r * 80 + (c % 2 ? 40 : 0); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 32, y + 26); g.lineTo(x + 64, y); g.lineTo(x + 64, y + 40); g.lineTo(x + 32, y + 66); g.lineTo(x, y + 40); g.fill(); }
      [[20, 16, .1], [74, 22, .07], [131, 14, .11], [176, 24, .06], [222, 15, .09]].forEach(([x, q, a]) => { const d = g.createLinearGradient(x - q, 0, x + q, 0); d.addColorStop(0, 'rgba(20,10,30,0)'); d.addColorStop(.45, `rgba(20,10,30,${a})`); d.addColorStop(.55, `rgba(255,255,255,${a * .8})`); d.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = d; g.fillRect(x - q, 0, q * 2, w); });   // 布のしわ：うすい影と光
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 1.5); t.anisotropy = 4;
    return new THREE.MeshStandardMaterial({ map: t, roughness: .82, side: THREE.DoubleSide });
  });
}

/* ── 部品 ── */
const put = (p, g, m, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; p.add(o); return o; };
const ball = (p, m, x, y, z, a, b = a, c = a) => put(p, ballG(Math.max(a, b, c)), m, x, y, z, a, b, c);
const group = (p, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
const lathe = (p, m, pts) => put(p, new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(q => new THREE.Vector2(...q))).getPoints(12), 36), m);
const tube = (p, m, pts, r, seg = 24) => put(p, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => V(...q))), seg, r, 8), m);
const onFace = (p, dir, depth) => { const n = V(...dir).normalize(), g = group(p); g.position.copy(n).multiplyScalar(depth); g.quaternion.setFromUnitVectors(V(0, 0, 1), n); return g; };
// 動かない部品を、材質ごとに1つにまとめる
export function merge(g, shadow = true) {
  g.updateMatrixWorld(true); const inv = g.matrixWorld.clone().invert(), by = new Map(), m4 = new THREE.Matrix4();
  g.traverse(o => { if (!o.isMesh) return; let q = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); Object.keys(q.attributes).forEach(k => { if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); }); if (!q.attributes.uv) q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2)); q.applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld)); if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(q); });
  g.clear(); by.forEach((l, mat) => { const m = new THREE.Mesh(mergeGeometries(l), mat); m.castShadow = shadow && !mat.isMeshBasicMaterial; m.receiveShadow = shadow; g.add(m); l.forEach(x => x.dispose()); }); return g;
}
function eye(p, dir, depth, s, iris) {
  const g = onFace(p, dir, depth); ball(g, mats.eyeWhite, 0, 0, 0, s, s * 1.12, s * .42); ball(g, iris || mats.iris, 0, -s * .04, s * .16, s * .78, s * .9, s * .34); ball(g, mats.pupil, 0, -s * .06, s * .3, s * .42, s * .5, s * .22);
  ball(g, mats.shine, s * .26, s * .3, s * .44, s * .26, s * .28, s * .08); ball(g, mats.shine, -s * .22, -s * .3, s * .42, s * .13, s * .13, s * .05);
}
// カエルの目：頭の上のふくらみ（中心と半径）。目・まぶた・にっこり目は、この正面に付ける
const FROG = { x: .16, y: .25, z: .14, r: .122 }, frogEye = (p, s) => group(p, s * FROG.x, FROG.y, FROG.z);
// 太さの変わる管。r … 0（はじめ）〜1（終わり）の太さ
const taper = (p, m, pts, r, seg = 32) => { const c = new THREE.CatmullRomCurve3(pts.map(q => V(...q))), G = new THREE.TubeGeometry(c, seg, 1, 16), a = G.attributes.position, v = V(), o = V(); for (let i = 0; i < a.count; i++) { const u = Math.floor(i / 17) / seg; c.getPointAt(u, o); v.fromBufferAttribute(a, i).sub(o).multiplyScalar(r(u)).add(o); a.setXYZ(i, v.x, v.y, v.z); } put(p, G, m); return c; };
const arc = (p, dir, depth, w, m, up, len = .8) => { const g = onFace(p, dir, depth), o = put(g, new THREE.TorusGeometry(w, .0085, 6, 16, Math.PI * len), m); o.rotation.z = (up ? 0 : Math.PI) + Math.PI * (1 - len) / 2; o.castShadow = false; return o; };

/* 衿・帯・そで（主人公と村の動物で共通）。体はカプセル（半径 .218、高さ 0〜.46） */
const BODY = [[.262, -.02], [.262, .1], [.25, .22], [.222, .33], [.155, .42], [.1, .46]];
// 体の表面の半径。体の形（lathe）と同じ曲線を使うので、衿は体の表面にぴったり沿う
const PROF = new THREE.SplineCurve(BODY.map(q => new THREE.Vector2(...q))).getPoints(12), bodyR = y => { for (let i = 1; i < PROF.length; i++) if (y <= PROF[i].y) { const a = PROF[i - 1], b = PROF[i], t = clamp((y - a.y) / (b.y - a.y || 1), 0, 1); return a.x + (b.x - a.x) * t; } return .1; };
const dark = (c, k = .78) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
/* 衿：体の表面に沿う、うすい布の帯（管のように丸くふくらませない）。side … 1 左前（上に重なる）・-1 右前、k … 上下のずれ、w … はば、lift … 体からの浮き */
const neck = t => [Math.PI - (Math.PI + .62) * t, .428 - .29 * (Math.max(0, t - .42) / .58) ** 1.75];   // 衿の通り道（首のうしろ → 胸もとで打ち合わせ → 帯の下）
function collar(p, mat, k, side, w, lift) {   // 衿の先は、帯（上のはしは y=.17）の下へ入れる
  const N = 40, J = 6, pos = [], uv = [], idx = [], C = []; for (let i = 0; i <= N; i++) { const [a, y] = neck(i / N); C.push([a * side, y + .03 * k]); }
  for (let i = 0; i <= N; i++) {
    const [a, y] = C[i], A = C[Math.max(0, i - 1)], B = C[Math.min(N, i + 1)], R0 = bodyR(y), dx = (B[0] - A[0]) * R0, dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1;
    for (let j = 0; j <= J; j++) { const q = j / J * 2 - 1, o = q * w / 2, a2 = a - dy / L * o / R0, y2 = y + dx / L * o, e = bodyR(y2) + (lift + (side > 0 ? .004 : 0)) * (1 - q ** 6 * .8) - clamp((.2 - y2) / .05, 0, 1) * .03; pos.push(Math.sin(a2) * e, y2, Math.cos(a2) * e); uv.push(i / N, j / J); if (i < N && j < J) { const n = i * (J + 1) + j; idx.push(n, n + 1, n + J + 1, n + 1, n + J + 2, n + J + 1); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(side > 0 ? idx : idx.reverse()); g.computeVertexNormals(); put(p, g, mat);
}
// 胸もと：左右の衿の間に見える、胸の毛
function chest(p, mat) { const N = 14, J = 12, pos = [], uv = [], idx = []; for (let i = 0; i <= N; i++) { const [a, y] = neck(.5 + i / N * (Math.PI / (Math.PI + .62) - .5)); for (let j = 0; j <= J; j++) { const q = a * (j / J * 2 - 1), e = bodyR(y) + .004; pos.push(Math.sin(q) * e, y, Math.cos(q) * e); uv.push(0, 0); if (i < N && j < J) { const n = i * (J + 1) + j; idx.push(n, n + J + 1, n + 1, n + 1, n + J + 1, n + J + 2); } } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); put(p, g, mat); }
// 体のまわりの一部分だけの布（角度 a0 から len）。柄は、体の布とつながる
function wrap(p, m, pts, a0, len) { const g = new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(q => new THREE.Vector2(...q))).getPoints(8), Math.max(2, Math.round(len * 6)), a0, len), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, (a0 + u.getX(i) * len) / TAU); return put(p, g, m); }
/* 着物を着せる（主人公と村の動物で共通）：白い半衿 → 着物の衿（左前が上）→ すその打ち合わせ → 帯と帯じめ。hem … すその形 */
function wear(t, robe, K, hem, skin) {
  const plain = cloth(dark(K.robe[0])), obi = cloth(K.obi), trim = cloth(K.trim), out = d => hem.map(([x, y]) => [x + d, y]), [hx, hy] = hem[hem.length - 1];
  lathe(t, robe, BODY); lathe(t, robe, hem); wrap(t, robe, out(.006), -.42, 2.9); wrap(t, plain, out(.0075), -.46, .07); lathe(t, plain, [[hx + .004, hy], [hx + .002, hy - .006], [hx - .014, hy - .002]]);
  chest(t, skin); collar(t, trim, .1, -1, .05, .005); collar(t, plain, -1.25, -1, .062, .01); collar(t, trim, .1, 1, .05, .007); collar(t, plain, -1.25, 1, .062, .013);
  lathe(t, obi, [[.262, .036], [.273, .048], [.274, .105], [.272, .16], [.258, .176]]); lathe(t, cloth(dark(K.obi, .62)), [[.271, .096], [.2785, .1], [.2785, .11], [.271, .114]]);
}

/* 腕（全員共通）：肩 → ひじ → 手。そでは手首まであり、内がわに裏地をつけて、中が空に見えないようにふさぐ。
   a … 肩の関節、返り値 … ひじの関節（肩と同じように、-y が手の方向） */
const UP = ARM / 2, FORE = ARM / 2;
function arm(a, skin, robe, lining) {
  const u = group(a); ball(u, robe, 0, 0, 0, .094, .09, .098); lathe(u, robe, [[.091, .012], [.09, -.06], [.088, -.13], [.086, -UP]]); merge(u);
  const e = group(a, 0, -UP), g = group(e); ball(g, robe, 0, 0, 0, .087, .087, .087); lathe(g, robe, [[.086, 0], [.092, -.045], [.101, -.09], [.108, -.128]]);
  lathe(g, robe, [[.108, -.127], [.1085, -.131], [.105, -.133], [.102, -.128]]); lathe(g, lining, [[.102, -.13], [.096, -.112], [.08, -.098], [.04, -.09]]);   // そで口は、布を折り返しただけにする（白いふちは付けない）
  put(g, geo('fore', () => new THREE.CylinderGeometry(.058, .06, .12, 16)), skin, 0, -.13); ball(g, skin, 0, -FORE - .012, 0, .076, .078, .076); merge(g); return e;
}

// 足と履物。くつは似合わないので、足の指が見える和の履物にする。b … ひざの関節、m … 毛の材質、thong … はなおの材質、kind … zori 草履・geta 下駄・waraji わらじ、bird … 鳥の足
const SOLE = { zori: .03, geta: .062, waraji: .026 };
function foot(b, m, thong, kind = 'zori', k = 1, bird = false) {
  const h = SOLE[kind], y = -(HIP - THIGH), w = .088 * k, l = .142 * k, Z = .046, tan = cloth(kind === 'geta' ? '#a87443' : kind === 'waraji' ? '#d9b869' : '#e2c98c'), edge = cloth(kind === 'geta' ? '#8a5a30' : kind === 'waraji' ? '#b8934a' : '#5a3f2c');
  const G = geo('sole', () => new THREE.CylinderGeometry(1, 1, 1, 30));
  if (kind === 'geta') { put(b, G, tan, 0, y + h - .011, Z, w, .022, l); [.095, -.03].forEach(z => put(b, geo('ha', () => new THREE.BoxGeometry(1, 1, 1)), edge, 0, y + (h - .022) / 2, Z + (z - .03) * k, w * 1.65, h - .02, .03)); }
  else { put(b, G, edge, 0, y + h * .3, Z, w, h * .6, l); put(b, G, tan, 0, y + h * .8, Z, w * .97, h * .42, l * .98); }
  if (bird) [-1, 0, 1].forEach(i => ball(b, m, i * .045, y + h + .02, .06, .024, .02, .07));
  else { ball(b, m, 0, y + h + .042, .03, .076 * k, .048, .112 * k); [-.045, 0, .045].forEach(x => ball(b, m, x * k, y + h + .03, .128 * k - Math.abs(x) * .35, .03 * k, .03, .034 * k)); }
  const t = bird ? .035 : .088, top = [0, y + h + t, .1 * k]; tube(b, thong, [[0, y + h, .158 * k], [0, y + h + t * .72, .138 * k], top], .0105, 8);   // はなお：指の間から、左右へ
  [-1, 1].forEach(q => tube(b, thong, [top, [q * .048 * k, y + h + t * .98, .062 * k], [q * .083 * k, y + h + t * .4, .0], [q * .084 * k, y + h - .004, -.018 * k]], .0125, 14));
  if (kind === 'waraji') put(b, geo('himo', () => new THREE.TorusGeometry(.081, .0125, 6, 26)), thong, 0, y + h + .085, -.004, k).rotation.x = Math.PI / 2 + .12;   // 足首のひも
}

/* ── 主人公：旅の着物・はかま・わらじ・背中の巻物と風呂敷 ── */
const HERO = [{ robe: ['#c8344a', '#e8909a', 'asa'], hak: '#3a3346', trim: '#fff6e4', obi: '#e9b53c', cape: '#f3e3c0' }, { robe: ['#2b5a9e', '#7fa6d8', 'nami'], hak: '#d9cdb4', trim: '#fff6e4', obi: '#d9542f', cape: '#efdcae' }];
export function hero(team) {
  const f = base(team, 9), H = HERO[team], robe = kimono(...H.robe), hak = cloth(H.hak), obi = cloth(H.obi), drop = (o, bad) => [...o.children].forEach(c => { if (c.isMesh && bad(c)) o.remove(c); });
  drop(f.torso, () => true); drop(f.hip, c => c.material === mats.pants[team]);
  [f.foreL, f.foreR] = [f.armL, f.armR].map(a => { drop(a, () => true); return arm(a, team ? mats.lion : mats.pandaB, robe, cloth(dark(H.robe[0], .6))); });
  [f.legL, f.legR].forEach(l => { drop(l, () => true); lathe(l, hak, [[.115, .03], [.128, -.06], [.142, -.15], [.146, -.215]]); });
  [f.kneeL, f.kneeR].forEach(k => { drop(k, () => true); const skin = team ? mats.lion : mats.pandaB; ball(k, skin, 0, -.05, 0, .082, .115, .082); foot(k, skin, obi, 'waraji', 1.06); merge(k); });
  const t = group(f.torso); wear(t, robe, H, [[.258, .06], [.272, -.02], [.29, -.09], [.3, -.13]], team ? mats.lion : mats.pandaB);
  // 背中：巻物と、ふろしき
  const roll = put(t, geo('roll', () => new THREE.CylinderGeometry(.062, .062, .5, 20)), cloth('#f4ead0'), 0, .3, -.27); roll.rotation.z = .95; const cap = s => { const c = put(t, geo('cap', () => new THREE.CylinderGeometry(.03, .03, .09, 12)), mats.mane[2], -Math.sin(.95) * .28 * s, .3 + Math.cos(.95) * .28 * s, -.27); c.rotation.z = .95; }; cap(1); cap(-1);
  const band = put(t, geo('band', () => new THREE.CylinderGeometry(.066, .066, .09, 20)), obi, 0, .3, -.27); band.rotation.z = .95; ball(t, cloth(H.cape), 0, .1, -.27, .15, .12, .1);
  merge(t); f.kind = team ? 'lion' : 'panda'; f.size = 1; finish(f, team ? 'lion' : 'panda', [team ? .33 : .36, team ? .06 : 0], .07); return f;
}

/* ── 村の動物 ── */
const KIND = {
  rabbit: { fur: '#f6efe8', in: '#f3b3b8', nose: '#e58a94', muz: '#ffffff', brow: '#c9a28e', robe: ['#f2c9ce', '#d9707f', 'ume'], obi: '#7fae5a', trim: '#fffaf0' },
  cat: { shoe: 'geta', fur: '#fbf3e6', in: '#f0b0a8', nose: '#dd7f86', muz: '#ffffff', brow: '#8a6a52', patch: '#e39a4c', patch2: '#57483f', robe: ['#7a6fb0', '#b9b1de', 'ya'], obi: '#e6c15a', trim: '#fffaf0' },
  bear: { fur: '#8a5a36', in: '#c99365', nose: '#33211a', muz: '#dcb58c', brow: '#4a2d1b', robe: ['#4c6272', '#7d95a4', 'shima'], obi: '#c96f34', trim: '#f0e6d2', size: 1.28 },
  fox: { shoe: 'geta', fur: '#e58a34', in: '#4a3026', nose: '#33211a', muz: '#fff6ea', brow: '#7a3f14', robe: ['#2f6d63', '#7fb8a6', 'koushi'], obi: '#d8553c', trim: '#fffaf0', size: 1.04 },
  owl: { shoe: 'geta', fur: '#9a7a58', in: '#f3e6cf', nose: '#e8a22c', muz: '#f6ead3', brow: '#5a4230', robe: ['#5a4a7a', '#8d7cb4', 'nami'], obi: '#e6d7a8', trim: '#fffaf0', size: 1.05 },
  goat: { fur: '#f7f5ef', in: '#e9c9bd', nose: '#8a7068', muz: '#ffffff', brow: '#dcd6c8', robe: ['#f2efe4', '#d5cfbc', 'asa'], obi: '#7c4a9c', trim: '#7c4a9c' },
  dog: { fur: '#d9a066', in: '#a9713e', nose: '#33211a', muz: '#fff3df', brow: '#7a5230', robe: ['#4f8f7a', '#a9d3c1', 'shima'], obi: '#e2a13a', trim: '#fffaf0' },
  deer: { fur: '#c08552', in: '#eac7a0', nose: '#33211a', muz: '#f6e2c6', brow: '#6a4526', robe: ['#e6b84f', '#f6dd95', 'asa'], obi: '#7a4a86', trim: '#fffaf0' },
  monkey: { fur: '#9a6b45', in: '#f0b79a', nose: '#7a4a3a', muz: '#f3c3a5', brow: '#5a3a24', robe: ['#c9563e', '#ea9a84', 'koushi'], obi: '#35557a', trim: '#fffaf0', size: .92 },
  boar: { fur: '#7d5b43', in: '#c98f78', nose: '#c98476', muz: '#a57f62', brow: '#3f2b1e', robe: ['#b5793a', '#e4b877', 'koushi'], obi: '#4f6d3d', trim: '#fff3dc', size: 1.12 },
  squirrel: { fur: '#b8683a', in: '#e8b08e', nose: '#4a2a1c', muz: '#fff1dc', brow: '#6a3619', robe: ['#8c3f63', '#d891b2', 'ume'], obi: '#e4bd63', trim: '#fffaf0', size: .96 },
  mouse: { fur: '#a9a4ab', in: '#f2b9bd', nose: '#d9818b', muz: '#efeaec', brow: '#6e6870', robe: ['#3f6f8f', '#a8cbdc', 'ya'], obi: '#e0a24a', trim: '#fffaf0', size: .86 },
  turtle: { fur: '#8fae62', in: '#c3d195', nose: '#5b7340', muz: '#c9d79a', brow: '#55693a', robe: ['#8a7a5c', '#b9a985', 'shima'], obi: '#5d4a34', trim: '#f0e6d2' },
  tanuki: { shoe: 'geta', fur: '#9c7a5a', in: '#5a4334', nose: '#2c1e18', muz: '#ead8bf', brow: '#3c2a20', patch: '#4a372b', robe: ['#4b5f45', '#8fa67f', 'nami'], obi: '#c2552f', trim: '#fff6e4', size: 1.08 },
  pig: { fur: '#f3b9b4', in: '#e58f93', nose: '#d9717c', muz: '#f0a3a4', brow: '#b56a66', robe: ['#4f7fae', '#a9c8e4', 'shima'], obi: '#fffaf0', trim: '#fffaf0', size: 1.14, shoe: 'geta' },
  raccoon: { fur: '#9aa0a8', in: '#5a5f68', nose: '#2a2628', muz: '#f3f3f1', brow: '#f3f3f1', patch: '#3f434b', robe: ['#3b8f9a', '#a6dbe0', 'nami'], obi: '#f0c65c', trim: '#fffaf0', size: .98 },
  rooster: { fur: '#fbf7ec', in: '#e9dcc0', nose: '#eaa42c', muz: '#d23b33', brow: '#8a6a52', robe: ['#b03a3a', '#e79a84', 'ya'], obi: '#2f5d6d', trim: '#fffaf0', size: 1.02, shoe: 'geta' },
  frog: { fur: '#7cbf4f', in: '#d9ecae', nose: '#4c8034', muz: '#dcedb2', brow: '#4c8034', robe: ['#7a5a94', '#c5add8', 'asa'], obi: '#e2a13a', trim: '#fffaf0', size: .92, shoe: 'waraji' },
  otter: { fur: '#8a6248', in: '#c99b78', nose: '#33211a', muz: '#f3e0c4', brow: '#4f3424', robe: ['#c9952c', '#f3d98a', 'asa'], obi: '#8c2f4a', trim: '#fff6e4', size: 1.1 },
  mole: { fur: '#6d5f5c', in: '#e9b3ab', nose: '#e88f92', muz: '#93827c', brow: '#463b39', robe: ['#4f7f78', '#a5ccc3', 'koushi'], obi: '#d8893a', trim: '#fff6e4', size: .92, shoe: 'waraji' },
  beaver: { fur: '#94633d', in: '#c99b72', nose: '#2f1f18', muz: '#d9b68c', brow: '#51341f', robe: ['#2f4f86', '#f2efe4', 'ya'], obi: '#c23a34', trim: '#fffaf0', size: 1.08, shoe: 'waraji' },
  kingfisher: { fur: '#2f8fc4', in: '#ef9345', nose: '#2f333c', muz: '#ffffff', brow: '#1c5f88', robe: ['#e8e2cf', '#8fb0bd', 'nami'], obi: '#2f6d8c', trim: '#fffaf0', size: .94, shoe: 'waraji' },
  wolf: { fur: '#7b838f', in: '#c9a6a0', nose: '#24242a', muz: '#eceae4', brow: '#3d434d', robe: ['#3d3a4a', '#8a4a4a', 'koushi'], obi: '#a8412f', trim: '#e9dfc8', size: 1.24, shoe: 'geta' },
  peacock: { fur: '#2f6fb8', in: '#2f9a86', nose: '#5b5148', muz: '#fdfdf8', brow: '#1d3f78', robe: ['#6d3f8c', '#c9a7dd', 'ume'], obi: '#e8b33c', trim: '#fffaf0', size: 1.04, shoe: 'geta' },
  elephant: { fur: '#a3abba', in: '#ecc0ba', nose: '#8b93a3', muz: '#b4bbc8', brow: '#5f6675', robe: ['#c48a24', '#f3dc96', 'koushi'], obi: '#7a3a2a', trim: '#fffaf0', size: 1.3 },
  tiger: { fur: '#f0a03c', in: '#f3c9b0', nose: '#d9857c', muz: '#fff9ee', brow: '#3a2a22', robe: ['#a8322c', '#e39a7c', 'ya'], obi: '#2f2b3a', trim: '#fff3dc', size: 1.22, shoe: 'waraji' },
  crane: { fur: '#fbfbf8', in: '#33323b', nose: '#8a8560', muz: '#d23b33', brow: '#8a8a92', robe: ['#3f7f8a', '#bfe0e0', 'nami'], obi: '#d9553a', trim: '#fffaf0', size: 1.08 },
  sheep: { fur: '#efe0cb', in: '#f0bfb0', nose: '#8a6258', muz: '#f7ebda', brow: '#a08468', wool: '#fffdf6', robe: ['#7fa8d0', '#c3daf0', 'ume'], obi: '#d4699a', trim: '#fffaf0' },
};
const HUES = [null, ['#5b7fb5', '#a9c3e6', 'koushi'], ['#c76a8a', '#efb3c8', 'ume'], ['#6f9c57', '#b9d7a4', 'ya']];
export function animal(kind, { hue = 0, size = 1 } = {}) {
  const K = KIND[kind], S = fur(K.fur), IN = fur(K.in), MZ = fur(K.muz), NOSE = gloss(K.nose), RB = hue && HUES[hue] || K.robe, robe = kimono(...RB), trim = cloth(K.trim), obi = cloth(K.obi);
  const root = new THREE.Group(), hip = group(root, 0, HIP), torso = group(hip), bird = ['owl', 'rooster', 'kingfisher', 'peacock', 'crane'].includes(kind);
  const shoe = K.shoe || 'zori', leg = x => { const th = group(hip, x), kn = group(th, 0, -THIGH), a = group(th), b = group(kn); ball(a, S, 0, -.06, 0, .1, .12, .1); ball(b, bird ? NOSE : S, 0, -.05, 0, bird ? .04 : .078, .1, bird ? .04 : .078); foot(b, bird ? NOSE : S, obi, shoe, 1, bird); merge(a); merge(b); return [th, kn]; };
  const [legL, kneeL] = leg(-.1), [legR, kneeR] = leg(.1);
  // 着物：体・すそ・帯・衿
  const t = group(torso); wear(t, robe, { ...K, robe: RB }, [[.262, .05], [.278, -.03], [.296, -.12], [.302, -.21]], S);
  if (kind === 'cat' || kind === 'rabbit' || kind === 'sheep') { ball(t, obi, -.08, .15, -.28, .1, .07, .04); ball(t, obi, .08, .15, -.28, .1, .07, .04); ball(t, obi, 0, .15, -.3, .035, .04, .03); }
  if (kind === 'bear' || kind === 'rabbit') { const ap = put(t, new THREE.CylinderGeometry(.283, .312, .22, 24, 1, true, -.7, 1.4), cloth(kind === 'bear' ? '#6b4a2e' : '#fffaf0'), 0, -.075); ap.castShadow = false; }   // 前かけ
  merge(t);
  // しっぽ
  const tail = group(hip, 0, .0, -.27);
  const rope = (m, pts, r, seg) => { tube(tail, m, pts, r, seg); ball(tail, m, ...pts[pts.length - 1], r); };   // しっぽ：先を丸くとじる
  if (kind === 'fox') { tube(tail, S, [[0, 0, 0], [.03, .02, -.14], [.05, .14, -.26], [.03, .3, -.3]], .07); ball(tail, S, .045, .15, -.25, .1, .16, .1); ball(tail, MZ, .02, .32, -.29, .075, .12, .075); }
  else if (kind === 'cat') { tube(tail, S, [[0, 0, 0], [.02, -.02, -.12], [.08, .1, -.2], [.06, .26, -.2]], .03); ball(tail, fur(K.patch), .06, .27, -.2, .036); }
  else if (kind === 'dog') rope(S, [[0, 0, 0], [0, .08, -.08], [.02, .18, -.06], [.03, .2, .02]], .042);
  else if (kind === 'squirrel') { tube(tail, S, [[0, 0, 0], [0, .06, -.16], [0, .3, -.27], [0, .56, -.2], [0, .62, -.06]], .085); [[.1, -.2, .12], [.27, -.28, .15], [.45, -.26, .16], [.6, -.13, .13]].forEach(([y, z, q]) => ball(tail, S, 0, y, z, q * .85, q, q)); ball(tail, MZ, 0, .62, -.03, .08, .08, .07); }
  else if (kind === 'tanuki') { ball(tail, S, 0, .02, -.1, .1, .1, .14); ball(tail, fur(K.patch), 0, .07, -.2, .115, .11, .07); ball(tail, S, 0, .11, -.27, .11, .11, .08); ball(tail, fur(K.patch), 0, .16, -.34, .08, .085, .07); }
  else if (kind === 'mouse') rope(IN, [[0, 0, 0], [.05, -.08, -.14], [.16, -.06, -.26], [.24, .1, -.27]], .018);
  else if (kind === 'boar') rope(S, [[0, 0, 0], [.03, .02, -.08], [.0, .09, -.1], [-.03, .05, -.13]], .02);
  else if (kind === 'turtle') { const c = gloss('#5a4a2c'), e = cloth('#8a743f'); ball(tail, S, 0, -.06, -.03, .035, .03, .07); const g = group(tail, 0, .2, .03); g.rotation.x = -.12; ball(g, c, 0, 0, 0, .27, .3, .17); ball(g, e, 0, 0, .05, .295, .325, .09); [[0, .0, 1], [.13, .13, .82], [-.13, .13, .82], [.13, -.13, .82], [-.13, -.13, .82], [0, .22, .66], [0, -.22, .66]].forEach(([x, y, z]) => ball(g, e, x, y, -.16 * z, .055, .055, .022)); }
  else if (kind === 'pig') { const q = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * TAU * 1.4; q.push([Math.cos(a) * .035, Math.sin(a) * .035 + .02, -.02 - i * .009]); } rope(S, q, .017, 30); }
  else if (kind === 'raccoon') [[-.03, -.1, .085, 0], [.0, -.18, .1, 1], [.06, -.25, .105, 0], [.14, -.3, .1, 1], [.23, -.32, .085, 0], [.3, -.31, .06, 1]].forEach(([y, z, q, d]) => ball(tail, d ? fur(K.patch) : S, 0, y, z, q, q * .85, q * .75));
  else if (kind === 'otter') rope(S, [[0, 0, 0], [.02, -.09, -.13], [.04, -.13, -.3], [.05, -.1, -.44]], .062);
  else if (kind === 'rooster') [[-.5, '#2f5d4a'], [-.25, '#3d7a5e'], [0, '#23483a'], [.25, '#3d7a5e'], [.5, '#2f5d4a']].forEach(([a, c], i) => { const h = .34 - Math.abs(a) * .2; rope(fur(c), [[0, .02, 0], [a * .16, h * .7, -.13], [a * .3, h, -.26], [a * .4, h * .78, -.36]], .034, 16); });
  else if (kind === 'frog') { }
  else if (kind === 'elephant') { tube(tail, S, [[0, 0, 0], [.02, -.08, -.08], [.03, -.22, -.1]], .022); ball(tail, fur(K.brow), .03, -.25, -.1, .035, .05, .035); }
  else if (kind === 'tiger') { const q = [[0, 0, 0], [.03, -.03, -.15], [.09, .08, -.27], [.08, .28, -.28]]; tube(tail, S, q, .045); const c = new THREE.CatmullRomCurve3(q.map(v => V(...v))); [.35, .55, .75, .97].forEach((t, i) => { const v = c.getPoint(t); ball(tail, fur(K.brow), v.x, v.y, v.z, i === 3 ? .055 : .049, i === 3 ? .06 : .02, .049); }); }
  else if (kind === 'crane') { ball(tail, S, 0, -.06, -.03, .11, .14, .06); [-.05, 0, .05].forEach(x => { const q = ball(tail, IN, x, -.17, -.07, .035, .11, .03); q.rotation.x = .5; }); }
  else if (kind === 'peacock') { }   // 羽は、下の fan
  else if (kind === 'mole') rope(IN, [[0, 0, 0], [.01, -.02, -.07], [.0, .02, -.12]], .02);
  else if (kind === 'beaver') { const q = ball(tail, cloth('#5a4334'), 0, -.12, -.2, .13, .035, .24); q.rotation.x = -.35; for (let i = -2; i < 3; i++) { const e = put(tail, new THREE.TorusGeometry(.1 - Math.abs(i) * .012, .006, 5, 14, Math.PI), cloth('#7d6250'), 0, -.115 - i * .028, -.2 + i * .075); e.rotation.x = .2; } }
  else if (kind === 'kingfisher') { const w = ball(tail, S, 0, -.1, -.03, .08, .14, .04); w.rotation.x = .5; }
  else if (kind === 'wolf') { tube(tail, S, [[0, 0, 0], [.02, -.04, -.14], [.03, -.16, -.24], [.02, -.3, -.26]], .06); ball(tail, S, .025, -.16, -.23, .1, .15, .1); ball(tail, MZ, .02, -.31, -.26, .06, .08, .06); }
  else if (kind === 'monkey') rope(S, [[0, 0, 0], [.05, -.07, -.13], [.15, -.04, -.21], [.21, .09, -.22], [.17, .21, -.21], [.08, .21, -.2], [.08, .13, -.2]], .024, 36);
  else if (!bird) ball(tail, kind === 'sheep' ? fur(K.wool) : kind === 'deer' ? MZ : S, 0, 0, 0, kind === 'rabbit' ? .085 : .06); else { const w = ball(tail, S, 0, -.12, -.02, .13, .16, .05); w.rotation.x = .5; }
  merge(tail);
  // 頭
  const head = group(torso, 0, .46 + R * .8), face = group(head), eyes = group(head), lids = group(head), bw = group(head), brows = [], ears = []; lids.visible = false;
  const HX = kind === 'owl' ? 1.1 : 1.04; ball(face, S, 0, 0, 0, R * HX, R * .97, R);
  const ear = (x, y, z, rz, build) => { const e = group(head, x, y, z); e.rotation.z = rz; build(e); merge(e); ears.push(e); };
  const cone = (e, m, r, h, y, z = 0, sz = .55) => { const c = put(e, new THREE.ConeGeometry(r, h, 20), m, 0, y, z); c.scale.z = sz; return c; };
  const EY = { owl: [.36, .1, .1], fox: [.4, .06, .062], bear: [.36, .06, .056], cat: [.42, .02, .068], rabbit: [.46, .04, .07], goat: [.42, .08, .055], monkey: [.3, .08, .06], deer: [.5, .08, .068], sheep: [.42, .06, .062], dog: [.4, .06, .064], boar: [.44, .1, .054], squirrel: [.42, .04, .07], mouse: [.38, .02, .064], turtle: [.46, .1, .06], tanuki: [.4, .04, .062], pig: [.42, .06, .056], raccoon: [.4, .04, .064], rooster: [.46, .1, .06], frog: [.46, .72, .064], otter: [.4, .08, .058], mole: [.36, .1, .036], beaver: [.42, .1, .056], kingfisher: [.5, .1, .062], wolf: [.4, .08, .054], peacock: [.48, .08, .058], elephant: [.54, .14, .05], tiger: [.4, .08, .058], crane: [.48, .08, .056] }[kind], [ex, ey, es] = EY;
  const iris = kind === 'owl' ? gloss('#f0a818') : kind === 'cat' ? gloss('#6f9a3c') : kind === 'goat' ? gloss('#7d8ca0') : kind === 'frog' ? gloss('#c98a1e') : ['wolf', 'tiger'].includes(kind) ? gloss('#d9a52c') : mats.iris;
  if (kind === 'owl') [-1, 1].forEach(s => { const d = onFace(face, [s * .36, .06, 1], R * .93); ball(d, MZ, 0, 0, 0, .165, .175, .035); });
  if (kind === 'monkey') { const d = onFace(face, [0, -.05, 1], R * .84); ball(d, MZ, -.09, .06, 0, .13, .15, .06); ball(d, MZ, .09, .06, 0, .13, .15, .06); ball(d, MZ, 0, -.08, .02, .17, .12, .08); }
  if (kind === 'cat') { const p = onFace(face, [.62, .62, .62], R * .9); ball(p, fur(K.patch), 0, 0, 0, .15, .13, .05); const q = onFace(face, [-.75, .6, .3], R * .92); ball(q, fur(K.patch2), 0, 0, 0, .13, .12, .045); }
  if (kind === 'fox') [-1, 1].forEach(s => { const d = onFace(face, [s * .62, -.4, .9], R * .87); ball(d, MZ, 0, 0, 0, .15, .11, .06); });
  if (kind === 'tanuki') [-1, 1].forEach(s => { const d = onFace(face, [s * .46, -.02, 1], R * .94), q = ball(d, fur(K.patch), 0, 0, 0, .125, .095, .035); q.rotation.z = -s * .5; });
  if (kind === 'raccoon') [-1, 1].forEach(s => { const d = onFace(face, [s * .5, .0, 1], R * .94), q = ball(d, fur(K.patch), 0, 0, 0, .15, .09, .035); q.rotation.z = -s * .28; const e = onFace(face, [s * .52, .34, 1], R * .96), w = ball(e, MZ, 0, 0, 0, .12, .03, .025); w.rotation.z = -s * .22; });
  if (kind === 'wolf') { [-1, 1].forEach(s => { const d = onFace(face, [s * .66, -.36, .9], R * .87); ball(d, MZ, 0, 0, 0, .15, .12, .06); const c = put(face, new THREE.ConeGeometry(.07, .17, 10), S, s * R * .9, -.13, .07); c.rotation.z = s * -2.1; const e = onFace(face, [s * .4, .32, 1], R * .955); ball(e, MZ, 0, 0, 0, .05, .035, .025); }); const k = onFace(face, [-.62, -.02, 1], R * .985), q = tube(k, fur('#e9d9d2'), [[-.03, .075, 0], [0, 0, .012], [.02, -.08, 0]], .008, 8); q.castShadow = false; }
  if (kind === 'kingfisher') { [-1, 1].forEach(s => { ball(onFace(face, [s * .85, -.16, .75], R * .9), IN, 0, 0, 0, .12, .1, .06); ball(onFace(face, [s * 1.1, -.12, .3], R * .92), MZ, 0, 0, 0, .06, .09, .05); }); ball(onFace(face, [0, -.52, 1], R * .88), MZ, 0, 0, 0, .17, .11, .06); [0, 1, 2].forEach(i => { const c = put(face, new THREE.ConeGeometry(.045, .2 - i * .03, 8), S, 0, R * (.98 - i * .12), -.12 - i * .11); c.rotation.x = -.75 - i * .3; }); for (let i = 0; i < 12; i++) ball(onFace(face, [Math.sin(i * 2.4) * .7, .75 + (i % 3) * .25, .75 - (i % 4) * .35], R * 1.0), fur('#8fd3ee'), 0, 0, 0, .014, .014, .006); }
  if (kind === 'peacock') { [-1, 1].forEach(s => { ball(onFace(face, [s * .5, .08, 1], R * .95), MZ, 0, 0, 0, .1, .1, .03); }); for (let i = -2; i < 3; i++) { const a = i * .24; tube(face, fur('#1d3f78'), [[0, R * .9, -.02], [Math.sin(a) * .13, R * .9 + .12, -.03], [Math.sin(a) * .28, R * .9 + Math.cos(a) * .25, -.02]], .008, 8); ball(face, gloss('#3fb59a'), Math.sin(a) * .28, R * .9 + Math.cos(a) * .25, -.02, .032, .036, .02); } }
  if (kind === 'elephant') {   // 鼻：つけ根は顔の中から太く出て、先へ細くなる。先は丸くとじ、鼻のあなを二つ
    const g = onFace(face, [0, -.12, 1], R * .93), rad = u => .078 - .036 * Math.min(1, u * 1.15), c = taper(g, S, [[0, .03, -.08], [0, .0, .06], [0, -.11, .15], [0, -.25, .165], [.01, -.35, .2], [.02, -.385, .285]], rad);
    [.36, .47, .58, .69, .8].forEach(u => { const q = put(g, new THREE.TorusGeometry(rad(u) - .001, .0045, 6, 22), NOSE); q.position.copy(c.getPointAt(u)); q.quaternion.setFromUnitVectors(V(0, 0, 1), c.getTangentAt(u)); });
    const e = group(g); e.position.copy(c.getPointAt(1)); e.quaternion.setFromUnitVectors(V(0, 0, 1), c.getTangentAt(1)); ball(e, S, 0, 0, 0, .046, .046, .034); ball(e, IN, 0, 0, .016, .034, .034, .022); [-1, 1].forEach(k => ball(e, NOSE, k * .013, .003, .035, .0075, .01, .005));
    [-1, 1].forEach(k => { taper(g, mats.eyeWhite, [[k * .115, -.1, -.03], [k * .135, -.19, .05], [k * .14, -.225, .13]], u => .026 - .019 * u, 14); ball(g, mats.eyeWhite, k * .14, -.225, .13, .007); });
  }
  if (kind === 'tiger') { const k = fur(K.brow), st = (d, w, h, rz) => { const q = ball(onFace(face, d, R * .985), k, 0, 0, 0, w, h, .014); q.rotation.z = rz; }; st([0, .78, .8], .018, .075, 0); [-1, 1].forEach(s => { st([s * .2, .82, .8], .016, .06, s * -.25); st([s * .98, .12, .62], .075, .016, s * .15); st([s * 1.0, -.12, .6], .085, .017, s * -.05); st([s * .95, -.36, .62], .065, .015, s * -.3); st([s * .62, .82, .3], .017, .07, s * -.4); const e = ball(onFace(face, [s * .44, .38, 1], R * .955), MZ, 0, 0, 0, .06, .04, .025); e.rotation.z = s * -.2; ball(onFace(face, [s * .62, -.42, .9], R * .88), MZ, 0, 0, 0, .13, .1, .06); }); }
  if (kind === 'crane') { const c = ball(face, MZ, 0, R * .74, .06, .2, .1, .2); c.rotation.x = .25; [-1, 1].forEach(s => { ball(onFace(face, [s * 1.0, -.42, .35], R * .9), IN, 0, 0, 0, .1, .12, .06); }); ball(face, IN, 0, -R * .5, -R * .55, .25, .17, .2); }
  if (kind === 'frog') { [-1, 1].forEach(s => ball(face, S, s * FROG.x, FROG.y, FROG.z, FROG.r)); ball(onFace(face, [0, -.42, 1], R * .86), MZ, 0, 0, 0, .25, .13, .08); [-1, 1].forEach(s => ball(onFace(face, [s * .09, .1, 1], R * 1.0), NOSE, 0, 0, 0, .012, .009, .008)); }
  if (kind === 'squirrel') { [-1, 1].forEach(s => ball(onFace(face, [s * .6, -.38, .9], R * .87), MZ, 0, 0, 0, .13, .11, .06)); [-.07, 0, .07].forEach(x => tube(face, fur('#7a3f1f'), [[x, R * .8, .24], [x * 1.1, R * 1.0, .02], [x, R * .84, -.2]], .017)); }
  if (kind === 'boar') for (let i = 0; i < 7; i++) { const a = .5 - i * .28, c = put(face, new THREE.ConeGeometry(.05, .15, 8), fur(K.brow), 0, Math.cos(a) * R * 1.02, Math.sin(a) * R * 1.02); c.rotation.x = a - .35; }
  if (kind === 'deer') [[.12, .8, .55], [-.14, .85, .4], [.03, 1, .1], [.3, .85, .1], [-.3, .9, 0]].forEach(d => ball(onFace(face, d, R * .97), MZ, 0, 0, 0, .026, .026, .012));
  if (kind === 'sheep') { const w = fur(K.wool); for (let i = 0; i < 13; i++) { const a = i / 13 * TAU; ball(face, w, Math.cos(a) * R * .86, R * .42 + Math.sin(a) * R * .58, -.08 + (Math.sin(a) < 0 ? -.1 : .02), .13); } for (let i = 0; i < 9; i++) ball(face, w, (i % 3 - 1) * .17, R * .72 + (i > 5 ? -.02 : .06), .1 - Math.floor(i / 3) * .16, .14); }
  [-1, 1].forEach(s => {
    if (kind === 'frog') { const d = [s * .16, .4, 1]; eye(frogEye(eyes, s), d, FROG.r * .8, es, iris); arc(frogEye(lids, s), d, FROG.r * .93, es, mats.mouth, false, .7); ball(onFace(face, [s * .66, -.3, 1], R * .93), mats.cheek, 0, 0, 0, .05, .03, .02); const m = ball(onFace(frogEye(bw, s), [s * .16, 1.25, 1], FROG.r * 1.02), fur(K.brow), 0, 0, 0, .05, .014, .016); m.rotation.z = s * .38; m.userData.sgn = s; brows.push(m); return; }
    const D = kind === 'owl' ? 1.03 : kind === 'monkey' ? 1.03 : .97; eye(eyes, [s * ex, ey, 1], R * D, es, iris); arc(lids, [s * ex, ey - .02, 1], R * D + es * .3, es * 1.05, kind === 'cat' || kind === 'bear' ? mats.pupil : mats.mouth, false, .7);
    const b = onFace(bw, [s * ex, ey + (kind === 'owl' ? .42 : .36), 1], R * 1.01), m = ball(b, fur(K.brow), 0, 0, 0, kind === 'goat' ? .085 : .058, kind === 'goat' ? .032 : .015, .02); m.rotation.z = s * .38; m.userData.sgn = s; brows.push(m);
    if (!bird) ball(onFace(face, [s * .66, -.3, 1], R * (kind === 'monkey' ? .97 : .93)), mats.cheek, 0, 0, 0, .05, .03, .02);
  });
  // 口もと・鼻
  if (kind === 'owl') { const b = onFace(face, [0, -.06, 1], R * 1.05), c = put(b, new THREE.ConeGeometry(.042, .12, 16), NOSE, 0, -.04, .03); c.rotation.x = Math.PI - .25; }
  else if (kind === 'rooster') { const b = onFace(face, [0, -.1, 1], R * 1.0), c = put(b, new THREE.ConeGeometry(.055, .17, 18), NOSE, 0, -.01, .07); c.rotation.x = Math.PI / 2 + .15; [-1, 1].forEach(s => ball(b, MZ, s * .035, -.12, .02, .036, .07, .026)); [[.16, .06], [.05, .085], [-.07, .08], [-.18, .062]].forEach(([z, q]) => ball(face, MZ, 0, R * .98 - Math.abs(z) * .16 + .03, z, .028, q * 1.25, q)); }
  else if (kind === 'pig') { const b = onFace(face, [0, -.2, 1], R * .95), n = put(b, new THREE.CylinderGeometry(.092, .1, .09, 24), MZ, 0, 0, .04); n.rotation.x = Math.PI / 2; ball(b, MZ, 0, 0, .084, .091, .091, .016); [-1, 1].forEach(s => ball(b, NOSE, s * .034, 0, .097, .015, .026, .008)); }
  else if (kind === 'frog' || kind === 'elephant') { }
  else if (kind === 'peacock') { const b = onFace(face, [0, -.12, 1], R * 1.0), c = put(b, new THREE.ConeGeometry(.042, .14, 16), NOSE, 0, -.02, .05); c.rotation.x = Math.PI / 2 + .3; }
  else if (kind === 'crane') { const b = onFace(face, [0, -.14, 1], R * .98), c = put(b, new THREE.ConeGeometry(.038, .36, 16), NOSE, 0, -.03, .16); c.rotation.x = Math.PI / 2 + .16; }
  else if (kind === 'mole') { const b = onFace(face, [0, -.2, 1], R * .9); ball(b, MZ, 0, 0, .06, .1, .085, .14); ball(b, NOSE, 0, .015, .2, .055, .045, .042); [-1, 1].forEach(s => [-.02, .015].forEach(y => tube(b, mats.browL, [[s * .06, y - .02, .13], [s * .15, y * 1.8 - .02, .13], [s * .22, y * 2.6 - .03, .09]], .0035, 8))); }
  else if (kind === 'beaver') { [-1, 1].forEach(s => ball(onFace(face, [s * .19, -.32, 1], R * .95), MZ, 0, 0, 0, .1, .075, .06)); ball(onFace(face, [0, -.18, 1], R * 1.04), NOSE, 0, 0, 0, .052, .036, .03); const b = onFace(face, [0, -.56, 1], R * 1.0); [-1, 1].forEach(s => put(b, new THREE.BoxGeometry(.034, .062, .016), mats.eyeWhite, s * .0185, .0, .012)); }
  else if (kind === 'kingfisher') { const b = onFace(face, [0, -.12, 1], R * .98), c = put(b, new THREE.ConeGeometry(.05, .34, 16), NOSE, 0, -.02, .15); c.rotation.x = Math.PI / 2 + .1; }
  else if (kind === 'wolf') { const b = onFace(face, [0, -.3, 1], R * .9); ball(b, MZ, 0, 0, .06, .1, .078, .14); ball(b, S, 0, .055, .05, .06, .04, .13); ball(b, NOSE, 0, .05, .185, .04, .03, .027); }
  else if (kind === 'fox') { const b = onFace(face, [0, -.3, 1], R * .9); ball(b, MZ, 0, 0, .05, .085, .07, .13); ball(b, NOSE, 0, .045, .165, .034, .026, .024); }
  else if (kind === 'boar') { const b = onFace(face, [0, -.26, 1], R * .93), n = put(b, new THREE.CylinderGeometry(.088, .11, .15, 20), MZ, 0, 0, .06); n.rotation.x = Math.PI / 2; ball(b, NOSE, 0, 0, .135, .088, .078, .025); [-1, 1].forEach(s => { ball(b, mats.pupil, s * .032, 0, .157, .014, .022, .008); const c = put(b, new THREE.ConeGeometry(.02, .09, 10), mats.eyeWhite, s * .12, -.02, .07); c.rotation.z = -s * .35; }); }
  else if (kind === 'turtle') { ball(onFace(face, [0, -.32, 1], R * .9), MZ, 0, 0, 0, .16, .1, .07); [-1, 1].forEach(s => ball(onFace(face, [s * .08, -.14, 1], R * 1.0), NOSE, 0, 0, 0, .011, .009, .008)); }
  else if (kind === 'monkey') { ball(onFace(face, [0, -.12, 1], R * 1.115), NOSE, 0, 0, 0, .034, .022, .02); }
  else { const k = { bear: 1.35, dog: 1.2, deer: 1.15, goat: 1.15, otter: 1.3, tiger: 1.4 }[kind] || .85; [-1, 1].forEach(s => ball(onFace(face, [s * .16, -.34, 1], R * .95), MZ, 0, 0, 0, .07 * k, .055 * k, .045 * k)); ball(onFace(face, [0, -.42, 1], R * .93), MZ, 0, 0, 0, .06 * k, .045 * k, .045 * k); ball(onFace(face, [0, -.2 - (k > 1 ? .02 : 0), 1], R * (k > 1 ? 1.06 : 1.0)), NOSE, 0, 0, 0, .034 * k, .024 * k, .024); }
  if (['cat', 'otter', 'beaver', 'tiger'].includes(kind)) [-1, 1].forEach(s => [-.05, 0, .05].forEach((y, i) => tube(face, mats.browL, [[s * .15, -.12 + y * .5, .33], [s * .3, -.1 + y * 1.3, .3], [s * .42, -.09 + y * 2, .24]], .0035, 8)));
  if (kind === 'goat') { ball(face, MZ, 0, -R * .98, .22, .1, .2, .09); ball(face, MZ, 0, -R * 1.3, .24, .055, .16, .05); [-1, 1].forEach(s => tube(face, cloth('#b9a684'), [[s * .14, R * .8, .02], [s * .2, R * 1.15, -.06], [s * .26, R * 1.2, -.22], [s * .28, R * .95, -.32]], .04)); }
  if (kind === 'deer') [-1, 1].forEach(s => { const h = cloth('#8a6a48'); tube(face, h, [[s * .12, R * .85, -.02], [s * .2, R * 1.25, -.04], [s * .32, R * 1.5, -.02], [s * .3, R * 1.8, 0]], .02); tube(face, h, [[s * .2, R * 1.25, -.04], [s * .13, R * 1.45, .06]], .016, 8); });
  // 耳
  [-1, 1].forEach(s => {
    if (kind === 'rabbit') ear(s * .13, R * .86, -.02, -s * .14, e => { ball(e, S, 0, .22, 0, .075, .27, .045); ball(e, IN, 0, .22, .028, .042, .2, .025); });
    else if (kind === 'cat') ear(s * .22, R * .74, 0, -s * .35, e => { cone(e, s < 0 ? fur(K.patch2) : fur(K.patch), .13, .22, .07); cone(e, IN, .08, .14, .06, .045, .4); });
    else if (kind === 'fox') ear(s * .23, R * .74, 0, -s * .28, e => { cone(e, S, .14, .32, .11); cone(e, MZ, .085, .2, .08, .05, .4); ball(e, IN, 0, .245, 0, .04, .06, .03); });
    else if (kind === 'owl') ear(s * .25, R * .82, .06, -s * .5, e => cone(e, S, .07, .24, .06, 0, .7));
    else if (kind === 'bear') ear(s * .29, R * .76, -.02, 0, e => { ball(e, S, 0, 0, 0, .115, .115, .07); ball(e, IN, 0, 0, .045, .07, .07, .035); });
    else if (['turtle', 'rooster', 'frog', 'mole', 'kingfisher', 'peacock', 'crane'].includes(kind)) return;
    else if (kind === 'elephant') ear(s * .37, R * .22, -.06, s * .12, e => { const a = ball(e, S, s * .16, .0, 0, .24, .28, .035), b = ball(e, IN, s * .17, -.01, .022, .18, .22, .025); a.rotation.y = b.rotation.y = s * -.35; });
    else if (kind === 'tiger') ear(s * .28, R * .77, -.02, 0, e => { ball(e, fur(K.brow), 0, .01, -.012, .11, .11, .055); ball(e, S, 0, -.02, .01, .1, .095, .05); ball(e, MZ, 0, -.01, .045, .06, .06, .03); });
    else if (kind === 'beaver') ear(s * .3, R * .66, -.04, 0, e => { ball(e, S, 0, 0, 0, .072, .072, .045); ball(e, IN, 0, 0, .03, .042, .042, .02); });
    else if (kind === 'wolf') ear(s * .23, R * .76, -.02, -s * .24, e => { cone(e, S, .12, .29, .1); cone(e, IN, .068, .18, .075, .045, .4); });
    else if (kind === 'pig') ear(s * .24, R * .78, .04, -s * .3, e => { cone(e, S, .12, .2, .05); const c = cone(e, IN, .075, .13, .04, .045, .4); c.rotation.x = .1; });
    else if (kind === 'raccoon') ear(s * .27, R * .76, -.02, -s * .25, e => { ball(e, S, 0, .03, 0, .1, .12, .06); ball(e, MZ, 0, .03, .036, .066, .08, .03); ball(e, IN, 0, .02, .05, .042, .055, .022); });
    else if (kind === 'otter') ear(s * .33, R * .55, -.03, 0, e => { ball(e, S, 0, 0, 0, .07, .07, .045); ball(e, IN, 0, 0, .03, .04, .04, .02); });
    else if (kind === 'mouse') ear(s * .3, R * .8, -.03, -s * .3, e => { ball(e, S, 0, .06, 0, .17, .18, .045); ball(e, IN, 0, .06, .028, .125, .135, .03); });
    else if (kind === 'tanuki') ear(s * .27, R * .78, -.02, -s * .2, e => { ball(e, fur(K.patch), 0, .02, 0, .1, .11, .06); ball(e, MZ, 0, .02, .038, .058, .066, .03); });
    else if (kind === 'boar') ear(s * .26, R * .72, .02, -s * .5, e => { cone(e, S, .1, .22, .08); cone(e, IN, .062, .14, .06, .04, .4); });
    else if (kind === 'squirrel') ear(s * .22, R * .78, 0, -s * .22, e => { ball(e, S, 0, .06, 0, .08, .13, .05); ball(e, IN, 0, .05, .032, .045, .08, .025); cone(e, S, .03, .13, .22); });
    else if (kind === 'monkey') ear(s * .4, 0, 0, 0, e => { ball(e, MZ, 0, 0, 0, .1, .11, .045); });
    else if (kind === 'dog') ear(s * .31, R * .62, .02, s * .35, e => { ball(e, IN, s * .04, -.1, .0, .075, .17, .05); });
    else ear(s * .36, R * (kind === 'deer' ? .55 : .22), -.02, s * (kind === 'deer' ? -1.1 : -1.75), e => { ball(e, S, 0, .1, 0, .06, .14, .04); ball(e, IN, 0, .1, .024, .034, .1, .022); });
  });
  // 頭にのせる物
  let hat = null; if (kind === 'owl') { const h = group(face, 0, R * .92, -.03); lathe(h, cloth('#23222a'), [[.17, 0], [.165, .06], [.14, .18], [.1, .25], [0, .27]]); }
  if (kind === 'bear') { hat = group(head, 0, R * .8, 0); lathe(hat, cloth('#34323d'), [[.45, -.05], [.3, .05], [.12, .17], [0, .21]]); ball(hat, mats.mane[2], 0, .06, .3, .05, .05, .02); merge(hat); }   // 陣笠
  if (kind === 'tanuki' && !hue) { const h = group(face, .02, R * .98, .04); h.rotation.set(-.2, .4, .12); ball(h, cloth('#6f9c4a'), 0, 0, 0, .13, .012, .08); tube(h, cloth('#4f7434'), [[-.12, .012, 0], [0, .018, 0], [.16, .03, 0]], .008); }   // 頭の葉っぱ
  if (kind === 'boar' && !hue) { const h = group(face); [-1, 1].forEach(s => ball(h, cloth('#fff6e4'), s * .035, R * .62, R * .86, .05, .03, .03)); put(h, new THREE.TorusGeometry(R * .9, .035, 8, 40), cloth('#fff6e4'), 0, R * .45, 0).rotation.x = Math.PI / 2 - .12; }   // はちまき
  if (kind === 'pig') { const h = group(face, 0, R * .86, -.03), w = cloth('#fffdf6'); put(h, new THREE.CylinderGeometry(.2, .19, .12, 26), w, 0, .03, 0); [[0, .13, 0, .15], [.12, .12, .03, .11], [-.12, .12, .03, .11], [.05, .13, -.11, .11], [-.06, .13, -.1, .11], [0, .13, .11, .1]].forEach(([x, y, z, q]) => ball(h, w, x, y, z, q, q * .75, q)); }   // 料理長のぼうし
  if (kind === 'raccoon') { const h = group(face), w = cloth('#fffaf0'); put(h, new THREE.TorusGeometry(R * .93, .03, 8, 40), w, 0, R * .5, -.03).rotation.x = Math.PI / 2 - .2; [-1, 1].forEach(s => { const q = ball(h, w, s * .05, R * .92, .22, .06, .035, .03); q.rotation.z = s * .5; }); }   // 手ぬぐい
  if (kind === 'mole') { const h = group(face, 0, R * .5, -.06), w = cloth('#e9c25a'); ball(h, w, 0, .02, 0, R * .96, R * .56, R * .9); const k = put(h, new THREE.TorusGeometry(R * .93, .028, 8, 36), cloth('#b5792c'), 0, .0, .0); k.rotation.x = Math.PI / 2 - .1; }   // 土よけのずきん
  if (kind === 'beaver') { const h = group(face), w = cloth('#fffaf0'); put(h, new THREE.TorusGeometry(R * .93, .032, 8, 40), w, 0, R * .5, -.02).rotation.x = Math.PI / 2 - .15; [-1, 1].forEach(s => { const q = ball(h, w, s * .06, R * .62, R * .86, .07, .03, .03); q.rotation.z = s * .4; }); }   // ねじりはちまき
  if (kind === 'frog') { const h = group(face, 0, R * .93, -.12); h.rotation.x = -.3; put(h, new THREE.ConeGeometry(.27, .15, 28), cloth('#dcb970'), 0, .05, 0); }   // 菅笠
  if (kind === 'otter') { const h = hat = group(head, 0, R * .9, -.03), g2 = gloss('#e8b33c'); lathe(h, g2, [[.17, 0], [.18, .05], [.13, .13], [0, .15]]); ball(h, gloss('#c23a34'), 0, .09, .14, .035, .035, .02); merge(h); }   // 金のかんむり
  if (['peacock', 'elephant', 'tiger'].includes(kind)) {   // 王のかんむり（形と宝石の色が、王ごとにちがう）
    const h = hat = group(head, 0, R * .84, kind === 'peacock' ? -.1 : -.04), g2 = gloss('#e8b33c'), j = gloss({ peacock: '#8a4fc0', elephant: '#3f9a6a', tiger: '#c8322c' }[kind]), q = kind === 'peacock' ? .13 : .19;
    put(h, new THREE.CylinderGeometry(q * 1.08, q, .08, 28, 1, true), once('crown', () => new THREE.MeshPhysicalMaterial({ color: '#e8b33c', roughness: .22, metalness: .5, clearcoat: 1, side: THREE.DoubleSide })), 0, .03, 0); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; const c = put(h, new THREE.ConeGeometry(q * .3, .11, 4), g2, Math.sin(a) * q * 1.05, .11, Math.cos(a) * q * 1.05); c.rotation.y = a; ball(h, i % 2 ? j : g2, Math.sin(a) * q * 1.05, .175, Math.cos(a) * q * 1.05, .02); } ball(h, j, 0, .035, q * 1.06, .036, .036, .02); merge(h);
  }
  if (kind === 'turtle') { const h = group(face, 0, R * .62, -.02); lathe(h, cloth('#4a4034'), [[.31, 0], [.31, .07], [.24, .16], [.1, .2], [0, .21]]); }   // ずきん
  if (kind === 'rabbit' && !hue) { const h = group(face, 0, 0, 0); ball(h, cloth('#c94f5f'), 0, R * .56, -.1, R * .92, R * .5, R * .84); }   // 手ぬぐい
  merge(face); merge(eyes, false); merge(lids, false);
  // 腕（フクロウは羽）
  const limb = s => { const p = group(torso, s * .235, .34), g = group(p); if (bird) { ball(g, S, s * .02, -.17, 0, .055, .23, .13); ball(g, fur(kind === 'owl' ? '#7a5c40' : kind === 'kingfisher' ? '#1f6f9e' : kind === 'peacock' ? '#2a8f86' : K.in), s * .035, -.27, -.01, .045, .16, .1); ball(g, robe, 0, 0, 0, .1, .1, .1); } else p.fore = arm(p, S, robe, cloth(dark(RB[0], .6))); merge(g); return p; };
  const armL = limb(-1), armR = limb(1);
  const f = { root, hip, torso, head, legL, legR, kneeL, kneeR, armL, armR, foreL: armL.fore, foreR: armR.fore, brows, eyes, lids, ears, hat, tail, blinkAt: 800 + Math.random() * 4000, blinkEnd: 0, t: Math.random() * 10, kind, size: (K.size || 1) * size };
  // 兵士の胴（武器を置くまで）
  if (kind === 'bear') { const a = f.armor = group(torso); const plate = gloss('#3b3a44'); for (let i = 0; i < 4; i++) lathe(a, i % 2 ? plate : gloss('#4a4956'), [[.292 - i * .004, .02 + i * .075], [.298 - i * .008, .05 + i * .075], [.282 - i * .012, .095 + i * .075]]); [-1, 1].forEach(s => { ball(a, plate, s * .25, .36, 0, .13, .08, .12); }); lathe(a, cloth('#c23a34'), [[.3, .01], [.305, .028]]); merge(a); }
  if (kind === 'tiger') { const a = f.armor = group(torso), p1 = gloss('#7a1f22'), p2 = gloss('#9a2c28'); for (let i = 0; i < 4; i++) lathe(a, i % 2 ? p1 : p2, [[.292 - i * .004, .02 + i * .075], [.298 - i * .008, .05 + i * .075], [.282 - i * .012, .095 + i * .075]]); [-1, 1].forEach(s => { ball(a, p1, s * .25, .36, 0, .13, .08, .12); ball(a, p2, s * .28, .3, 0, .12, .07, .115); }); lathe(a, gloss('#e8b33c'), [[.3, .01], [.305, .028]]); merge(a); }
  if (kind === 'peacock') {   // 尾羽：f.fan.set(開き 0〜1, 色 0〜1)。ふだんは閉じて、うしろへ流れる
    const g = group(hip, 0, .04, -.24), m1 = new THREE.MeshStandardMaterial({ roughness: .5, side: THREE.DoubleSide }), m2 = m1.clone(), m3 = m1.clone(), fs = []; const col = [['#8d9a86', '#2f9a6a'], ['#a89a78', '#e0a92e'], ['#6f7688', '#2547b0']].map(a => a.map(c => new THREE.Color(c)));
    [[13, 1.0, 0], [12, .74, .02], [9, .5, .04]].forEach(([n, L, z]) => { for (let i = 0; i < n; i++) { const w = group(g, 0, 0, z), a = (i / (n - 1) * 2 - 1); put(w, geo(`fs${L}`, () => { const q = new THREE.PlaneGeometry(.03, L); q.translate(0, L / 2, 0); return q; }), m1); [[.1, .15, m1, 0], [.068, .1, m2, .006], [.04, .056, m3, .012]].forEach(([x, y, m, d]) => { const e = put(w, geo('disc', () => new THREE.CircleGeometry(1, 18)), m, 0, L, d, x, y, 1); e.castShadow = false; }); merge(w, true); fs.push([w, a, L]); } });
    f.fan = { now: 0, set(t, c = t) { f.fan.now = t; g.rotation.x = -2.45 + t * 2.3; fs.forEach(([w, a]) => { w.rotation.z = -a * (.12 + t * 1.42); }); [m1, m2, m3].forEach((m, i) => m.color.lerpColors(col[i][0], col[i][1], c)); } }; f.fan.set(0, 0);
  }
  if (kind === 'goat') { const g = group(armR.fore, 0, -FORE, .02); const st = put(g, new THREE.CylinderGeometry(.02, .026, 1.25, 10), cloth('#8a6238'), 0, .12, .05); ball(g, cloth('#8a6238'), 0, .76, .05, .05); st.castShadow = true; f.staff = g; merge(g); }
  root.scale.setScalar(f.size); finish(f, kind, [ex, ey], es); return f;
}

/* 口（話すと動く）・にっこり目・動きの準備 */
const MOUTH = { panda: [-.36, 1.0], lion: [-.36, 1.05], owl: null, fox: [-.68, 1.1], monkey: null, bear: [-.56, 1.06], dog: [-.54, 1.05], deer: [-.5, 1.04], goat: [-.5, 1.04], boar: [-.62, .98], turtle: [-.4, 1.06], tanuki: [-.5, 1.03], pig: [-.56, .98], raccoon: [-.5, 1.02], rooster: null, frog: [-.34, 1.08], otter: [-.57, 1.06], mole: [-.62, .98], beaver: [-.62, .96], kingfisher: null, wolf: [-.78, 1.0], peacock: null, crane: null, elephant: null, tiger: [-.6, 1.07] };
function finish(f, kind, [ex, ey], es) {
  const m = kind in MOUTH ? MOUTH[kind] : [-.44, 1.02];
  if (m) {
    const g = onFace(f.head, [0, m[0], 1], R * m[1]), dark = kind !== 'panda' && kind !== 'lion'; let y0 = -.012, z0 = .004;
    if (dark) {   // 話すときの口を、顔の表面に合わせる。U の形の線は、口もとのふくらみがある動物では、話す口と重なって見えるのでかかない（ほかに口のないカエルとカメだけ）
      f.head.updateWorldMatrix(true, true); const skin = []; f.head.traverse(o => { if (o.isMesh) skin.push(o); });
      const C = f.head.getWorldPosition(V()), on = (x, y) => { const a = g.localToWorld(V(x, y, 0)), d = C.clone().sub(a).normalize(), h = new THREE.Raycaster(a.clone().addScaledVector(d, -.12), d, 0, .4).intersectObjects(skin, false)[0]; return h ? g.worldToLocal(h.point.addScaledVector(d, -.002)) : V(x, y, 0); };
      const q = []; for (let i = 0; i <= 10; i++) { const a = Math.PI * (1.1 + .8 * i / 10); q.push(on(Math.cos(a) * .036, Math.sin(a) * .034).toArray()); }
      if (['frog', 'turtle'].includes(kind)) { f.smile = tube(g, mats.mouth, q, .0062, 26); f.smile.castShadow = false; [q[0], q[10]].forEach(e => ball(f.smile, mats.mouth, ...e, .0062)); } const c = on(0, y0); y0 = c.y; z0 = c.z + .002;
    }
    f.mouth = ball(g, gloss('#a03a3a'), 0, y0, z0, .03, .001, .012); f.mouth.castShadow = false; f.mouth.visible = false;
  }
  if (kind === 'monkey') {   // 猿：口もとのふくらみ（中心 0,-.08,.02、半径 .17,.12,.08）の丸みに沿って、口をかく
    const g = onFace(f.head, [0, -.05, 1], R * .84), z = (x, y) => .02 + .08 * Math.sqrt(Math.max(0, 1 - (x / .17) ** 2 - ((y + .08) / .12) ** 2)), q = []; for (let i = -6; i <= 6; i++) { const x = i / 6 * .055, y = -.132 + .026 * (i / 6) ** 2; q.push([x, y, z(x, y) + .001]); }
    f.smile = tube(g, mats.mouth, q, .0062, 28); f.smile.castShadow = false; [q[0], q[12]].forEach(e => ball(f.smile, mats.mouth, ...e, .0062));
    const o = group(g, 0, -.124, z(0, -.124)); o.rotation.x = .38; f.mouth = ball(o, gloss('#a03a3a'), 0, 0, 0, .036, .001, .01); f.mouth.castShadow = false; f.mouth.visible = false;
  }
  // にっこり目（^ ^）
  f.joy = group(f.head); const D = kind === 'owl' || kind === 'monkey' ? 1.03 : .985; [-1, 1].forEach(s => kind === 'frog' ? arc(frogEye(f.joy, s), [s * .16, .1, 1], FROG.r * .93, es * .9, mats.mouth, true, .75) : arc(f.joy, [s * ex, ey - .04, 1], R * D + es * .3, es * .95, kind === 'panda' ? mats.eyeWhite : mats.mouth, true, .75)); f.joy.visible = false;
  f.now = {}; KEYS.forEach(k => { f.now[k] = 0; });
}

/* ── とどける物：soup 若菜汁のお椀、onigiri 竹の皮にのせたおにぎり、cloth よごれたふきん。原点は底。食べる物は 'food' という名前にまとめる ── */
export function makeGift(kind) {
  const g = kind === 'onigiri' ? onigiri() : kind === 'cloth' ? fukin() : bowl(); g.traverse(m => { if (m.isMesh && m.material.isMeshStandardMaterial) m.material.envMapIntensity = .45; }); return g;
}
// 半分に割ったおにぎり。s … -1 左、1 右。ふたつを同じ所に置くと、ひとつのおにぎりになる。割れ目に、うめぼしが見える
export function makeHalf(s) {
  const g = new THREE.Group(), P = [[s * .016, 0], [s * .098, 0], [s * .016, .15]], R = [.008, .05, .022], q = new THREE.Shape();
  P.forEach((p, i) => { const to = k => { const o = P[k], d = Math.hypot(o[0] - p[0], o[1] - p[1]); return [p[0] + (o[0] - p[0]) * R[i] / d, p[1] + (o[1] - p[1]) * R[i] / d]; }, A = to((i + 2) % 3), B = to((i + 1) % 3); if (i) q.lineTo(...A); else q.moveTo(...A); q.quadraticCurveTo(p[0], p[1], ...B); });
  put(g, new THREE.ExtrudeGeometry(q, { depth: .05, bevelEnabled: true, bevelThickness: .022, bevelSize: .016, bevelSegments: 5, curveSegments: 8 }), cloth('#fbf9f0'), 0, .024, -.025);
  put(g, new THREE.BoxGeometry(.038, .085, .103), cloth('#1f2a22'), s * .0195, .049, 0); ball(g, cloth('#c23a3f'), s * .004, .1, 0, .009, .02, .02);
  g.traverse(m => { if (m.isMesh) m.material.envMapIntensity = .45; }); return g;
}
function onigiri() {
  const g = new THREE.Group(), leaf = cloth('#c9b06a'), rib = cloth('#a88c48'), food = group(g); food.name = 'food';
  const L = new THREE.PlaneGeometry(.36, .2, 16, 6), a = L.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i) / .18, y = a.getY(i); a.setY(i, y * Math.sqrt(1 - Math.min(1, Math.abs(x)) ** 3.2 * .92)); a.setZ(i, x * x * .035 + (y / .1) ** 2 * .012); } L.computeVertexNormals();
  put(g, L, leaf, 0, .004).rotation.x = -Math.PI / 2; [-.045, 0, .045].forEach(z => tube(g, rib, [[-.13, .026, z * .8], [0, .008 + (z / .1) ** 2 * .012, z], [.13, .026, z * .8]], .0022, 10));
  const tri = (w, h, r) => { const s = new THREE.Shape(), P = [[-w, 0], [w, 0], [0, h]]; P.forEach((p, i) => { const q = P[(i + 2) % 3], n = P[(i + 1) % 3], d = (u, v) => Math.hypot(v[0] - u[0], v[1] - u[1]), A = [p[0] + (q[0] - p[0]) * r / d(p, q), p[1] + (q[1] - p[1]) * r / d(p, q)], B = [p[0] + (n[0] - p[0]) * r / d(p, n), p[1] + (n[1] - p[1]) * r / d(p, n)]; if (i) s.lineTo(...A); else s.moveTo(...A); s.quadraticCurveTo(p[0], p[1], ...B); }); return s; };
  const R = new THREE.ExtrudeGeometry(tri(.098, .165, .05), { depth: .05, bevelEnabled: true, bevelThickness: .022, bevelSize: .016, bevelSegments: 5, curveSegments: 8 }), rice = put(food, R, cloth('#fbf9f0'), 0, .024, -.025);
  put(food, new THREE.BoxGeometry(.075, .085, .103), cloth('#1f2a22'), 0, .049, 0);   // のり
  const rnd = i => { const v = Math.sin(i * 91.7) * 43758.5; return v - Math.floor(v); }; for (let i = 0; i < 26; i++) { const y = .1 + rnd(i) * .06, w = (.175 - y) * .5, b = ball(food, rice.material, (rnd(i + 40) - .5) * 2 * w, y + .012, (i % 2 ? 1 : -1) * .047, .011, .005, .004); b.rotation.z = rnd(i + 80) * 3; }
  return g;
}
function fukin() {   // 青い格子のふきん。両手の上にふわりとかけて、はしがたれている。しみつき
  const g = new THREE.Group(), t = canvasTex(256, 256, (c, w) => {
    c.fillStyle = '#efe6d0'; c.fillRect(0, 0, w, w); c.fillStyle = '#4a7db3'; c.globalAlpha = .5; for (let i = 0; i < 6; i++) { c.fillRect(i * 43 + 10, 0, 21, w); c.fillRect(0, i * 43 + 10, w, 21); }
    [[92, 120, 40, '#7a4a20'], [168, 100, 30, '#97491f'], [150, 176, 34, '#6f5a26'], [62, 196, 22, '#7a4a20'], [212, 170, 20, '#5d3f20'], [120, 60, 18, '#97491f']].forEach(([x, y, q, k]) => { c.fillStyle = k; for (let i = 0; i < 3; i++) { c.globalAlpha = .3; c.beginPath(); c.ellipse(x + i * 3, y - i * 2, q * (1 - i * .2), q * (.8 - i * .12), i, 0, TAU); c.fill(); } }); c.globalAlpha = 1;
  });
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: .95, side: THREE.DoubleSide }), soft = v => (v < 0 ? 0 : v * v / (v + .03));
  [[.4, .34, 0, 0], [.27, .22, .016, .5]].forEach(([w, d, up, k]) => {   // 下の1まいがたれて、上にもう1まい、たたんだ分が重なる
    const G = new THREE.PlaneGeometry(w, d, 34, 28), a = G.attributes.position;
    for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), ex = soft(Math.abs(x) - .1), ey = soft(Math.abs(y) - .07), q = Math.atan2(y, x), e = Math.hypot(ex, ey), f = Math.sin(q * 9 + k) * Math.min(.014, e * .3); a.setXYZ(i, x - Math.sign(x) * ex * .72 + Math.cos(q) * f, y - Math.sign(y) * ey * .72 + Math.sin(q) * f, .012 + up - e * .95 + Math.sin(x * 38 + k * 5) * .003 + Math.cos(y * 44 + x * 12) * .003); }
    G.computeVertexNormals(); put(g, G, m).rotation.set(-Math.PI / 2, 0, k * .2);
  }); return g;
}
function bowl() {   // 若菜汁のお椀
  const g = new THREE.Group(), red = gloss('#a62a1f'), black = cloth('#2b1a16'), leaf = cloth('#4f9a3a');
  lathe(g, red, [[.05, 0], [.054, .012], [.05, .024], [.088, .04], [.118, .072], [.128, .115]]); lathe(g, black, [[.124, .115], [.112, .076], [.08, .05], [.001, .042]]);
  put(g, new THREE.TorusGeometry(.126, .0055, 8, 32), red, 0, .115).rotation.x = Math.PI / 2;
  const soup = group(g); const s = put(soup, new THREE.CircleGeometry(.119, 28), new THREE.MeshStandardMaterial({ color: '#dfe3a8', roughness: .25 }), 0, .098); s.rotation.x = -Math.PI / 2;
  [[.03, .03, .4], [-.045, .02, 1.7], [.01, -.05, 2.8], [-.03, -.03, .9], [.065, -.02, 2.2], [-.005, .07, 0]].forEach(([x, z, a]) => { ball(soup, leaf, x, .1, z, .03, .007, .014).rotation.y = a; });
  soup.name = 'food'; return g;
}
// 大工仕事のあいだ、右手に持つ金づち
export function hammer(f) { const g = group(f.foreR, 0, -FORE - .01, .02), h = put(g, new THREE.CylinderGeometry(.017, .019, .36, 12), cloth('#d2ad62'), 0, 0, .1); h.rotation.x = Math.PI / 2; put(g, new THREE.BoxGeometry(.075, .17, .075), cloth('#59616a'), 0, 0, .27); g.traverse(m => { if (m.isMesh) m.material.envMapIntensity = .45; }); return g; }
/* ── 村の人が、両手でかかえている物（story の crowd の hold）。原点は底の真ん中、左右が x ── */
export function makeLoad(kind) {
  const g = new THREE.Group(), wood = cloth('#9a6a3c'), dark = cloth('#6b4526'), straw = cloth('#d2ad62'), leaf = cloth('#5b9a3e'), soil = cloth('#5a3b26'), white = cloth('#fbf9f0');
  const box = (m, w, h, d, x, y, z) => put(g, new THREE.BoxGeometry(w, h, d), m, x, y, z), cyl = (m, a, b, h, x, y, z) => put(g, new THREE.CylinderGeometry(a, b, h, 18), m, x, y, z), basket = (w, h) => { lathe(g, straw, [[.001, 0], [w * .8, 0], [w * .95, h * .6], [w, h], [w * .93, h], [w * .85, h * .3]]); put(g, new THREE.TorusGeometry(w, .012, 8, 28), dark, 0, h).rotation.x = Math.PI / 2; }, tray = (w, d) => { box(dark, w, .025, d, 0, .012, 0); [-1, 1].forEach(s => { box(dark, w, .05, .02, 0, .025, s * d / 2); box(dark, .02, .05, d, s * w / 2, .025, 0); }); };
  if (kind === 'tools') {   // 大工道具の箱：金づち・のこぎり
    box(wood, .46, .025, .26, 0, .012, 0); [-1, 1].forEach(s => { box(wood, .46, .15, .022, 0, .085, s * .12); box(wood, .022, .24, .24, s * .22, .12, 0); }); const h = cyl(dark, .016, .016, .44, 0, .225, 0); h.rotation.z = Math.PI / 2;
    const k = cyl(straw, .014, .014, .3, -.1, .19, .05); k.rotation.z = .5; const t = box(cloth('#59616a'), .12, .06, .06, -.17, .32, .05); t.rotation.z = .5; const b = box(cloth('#b9c2c8'), .24, .1, .008, .1, .19, -.05); b.rotation.z = .25; }
  if (kind === 'yarn') { basket(.2, .13); [['#b5483f', -.08, .03], ['#3f6f9f', .08, .04], ['#b5483f', .04, -.08], ['#3f6f9f', -.06, -.07], ['#efe4c8', 0, .02]].forEach(([c, x, z], i) => { const y = .15 + (i === 4 ? .07 : 0); ball(g, cloth(c), x, y, z, .075, .07, .075); for (let j = 0; j < 3; j++) put(g, new THREE.TorusGeometry(.074, .005, 5, 22), cloth(c === '#efe4c8' ? '#d8c89c' : c === '#b5483f' ? '#d06a5c' : '#6a97c2'), x, y, z).rotation.set(j * 1.1, j * .9 + i, 0); }); }
  if (kind === 'flag') {   // 二つの国の糸で作った、ひとつの旗。両手で広げて見せる
    const t = canvasTex(256, 160, (c, w, h = 160) => { c.fillStyle = '#b5483f'; c.fillRect(0, 0, 128, 160); c.fillStyle = '#3f6f9f'; c.fillRect(128, 0, 128, 160); c.fillStyle = '#fbf3dc'; for (let i = 0; i < 5; i++) { const a = i * TAU / 5 - Math.PI / 2; c.beginPath(); c.arc(128 + Math.cos(a) * 24, 80 + Math.sin(a) * 24, 20, 0, TAU); c.fill(); } c.fillStyle = '#e0a83c'; c.beginPath(); c.arc(128, 80, 11, 0, TAU); c.fill(); });
    const G = new THREE.PlaneGeometry(.62, .4, 24, 10), a = G.attributes.position; for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin(a.getX(i) * 20) * .014 * (1 - a.getY(i) * 2)); G.computeVertexNormals(); put(g, G, new THREE.MeshStandardMaterial({ map: t, roughness: .9, side: THREE.DoubleSide }), 0, -.1, .06); const r = cyl(dark, .012, .012, .7, 0, .105, .06); r.rotation.z = Math.PI / 2; }
  if (kind === 'seeds') { ball(g, cloth('#d8c39a'), 0, .1, 0, .13, .11, .11); cyl(cloth('#d8c39a'), .075, .045, .07, 0, .225, 0); put(g, new THREE.TorusGeometry(.05, .012, 8, 18), cloth('#c0503f'), 0, .2, 0).rotation.x = Math.PI / 2; for (let i = 0; i < 3; i++) { const q = ball(g, leaf, Math.cos(i * 2.1) * .035, .1 + Math.sin(i * 2.1) * .035, .108, .03, .016, .006); q.rotation.z = i * 2.1; } }
  if (kind === 'sapling') for (let i = 0; i < 5; i++) { const x = (i - 2) * .11, z = i % 2 ? .06 : -.04, h = .24 + (i % 3) * .04; ball(g, cloth('#b9945a'), x, .06, z, .062, .06, .062); ball(g, soil, x, .105, z, .04, .02, .04); cyl(dark, .008, .011, h, x, .1 + h / 2, z); for (let j = 0; j < 7; j++) { const a = j * 2.4 + i, q = ball(g, leaf, x + Math.cos(a) * .045, .17 + j * h * .11, z + Math.sin(a) * .045, .045, .014, .024); q.rotation.set(0, -a, .5); } }
  if (kind === 'beam') { const b = put(g, new THREE.BoxGeometry(1.3, .19, .19), cloth('#c99a62'), 0, .1, 0); b.name = 'beam'; [-1, 1].forEach(s => { box(cloth('#e3c08c'), .012, .17, .17, s * .651, .1, 0); [.03, .055].forEach(r => put(g, new THREE.TorusGeometry(r, .004, 5, 20), dark, s * .659, .1, 0).rotation.y = Math.PI / 2); }); [-.3, 0, .28].forEach((x, i) => box(dark, .4, .004, .006, x, .197, (i - 1) * .05)); }
  if (kind === 'plum') { const q = [[-.28, .02, 0], [-.1, .1, .02], [.08, .24, 0], [.3, .42, .02]]; tube(g, dark, q, .016, 20); tube(g, dark, [[.02, .19, 0], [.02, .32, .03], [-.05, .44, .02]], .01, 12); tube(g, dark, [[-.1, .1, .02], [-.18, .22, .03], [-.17, .33, .02]], .01, 12); [[-.05, .44], [.02, .34], [0, .26], [-.17, .33], [-.18, .24], [.1, .27], [.17, .31], [.23, .38], [.3, .42], [.06, .2]].forEach(([x, y], i) => { const s = group(g, x, y, .035); s.rotation.z = i; for (let k = 0; k < 5; k++) { const a = k * TAU / 5; ball(s, cloth(i % 3 ? '#f4a9bd' : '#fbe3ea'), Math.cos(a) * .026, Math.sin(a) * .026, 0, .021, .021, .009); } ball(s, cloth('#e8c24a'), 0, 0, .008, .01, .01, .008); }); }
  if (kind === 'riceballs') { tray(.56, .34); [-.17, 0, .17].forEach(x => [-.075, .075].forEach(z => { const o = onigiri(), f = o.getObjectByName('food'); f.position.set(x, .03, z); f.scale.setScalar(.78); g.add(f); })); }
  if (kind === 'three') { tray(.5, .26); [-1, 0, 1].forEach(s => { const h = s ? makeHalf(s) : group(g); if (!s) { put(h, new THREE.BoxGeometry(.05, .12, .09), white, 0, .065, 0); put(h, new THREE.BoxGeometry(.052, .07, .094), cloth('#1f2a22'), 0, .045, 0); } h.position.set(s * .11, .025, 0); g.add(h); }); }   // 三つに割ったおにぎり
  if (kind === 'soup') { tray(.46, .3); [-.11, .11].forEach(x => { const b = bowl(); b.position.set(x, .025, 0); b.scale.setScalar(.8); g.add(b); }); }
  g.traverse(m => { if (m.isMesh) { m.castShadow = true; if (m.material.isMeshStandardMaterial) m.material.envMapIntensity = .45; } }); return g;
}
export const palm = (f, s, v) => (s < 0 ? f.foreL : f.foreR).localToWorld(v.set(0, -FORE - .012, 0));   // 手のひらの位置（世界の座標）

/* ── 腕の動き：肩の角度（x 前後・z 左右）、b ひじの曲げ、i 前腕を内がわへ向ける角度。
   ひじと手が、胴や頭に入ってしまうときは、外へ押し出してから向きを決める（どの動きの途中でも、めりこまない） ── */
const SHY = .34, HY = .75, AQ = new THREE.Quaternion(), BQ = new THREE.Quaternion(), AE = new THREE.Euler(), DOWN = V(0, -1, 0), YUP = V(0, 1, 0), d0 = V(), el = V(), ha = V(), dU = V(), dF = V(), SH = V();
const waist = y => (y < -.13 ? .3 : y < .17 ? .283 : y < .42 ? .283 - (y - .17) * .46 : 0);
function push(v, rad, side, plus) {
  const m = waist(v.y) + plus; if (m > rad * .2 + plus) { const r = m + rad, d = Math.hypot(v.x, v.z); if (d < r) { if (d < .02) v.set(side * r, v.y, 0); else { v.x *= r / d; v.z *= r / d; } } }
  const hy = v.y - HY, q = Math.hypot(v.x, hy, v.z), R2 = R + rad * .9; if (q < R2) { const k = R2 / (q || 1); v.x *= k; v.y = HY + hy * k; v.z *= k; }
}
function limbPose(a, e, side, x, z, b, i, plus) {
  AE.set(x, 0, z); AQ.setFromEuler(AE); SH.set(side * .235, SHY, 0); dU.copy(DOWN).applyQuaternion(AQ); d0.copy(dU);
  dF.set(0, -Math.cos(b), Math.sin(b)).applyQuaternion(AQ).applyAxisAngle(YUP, -side * i); el.copy(dU).multiplyScalar(UP).add(SH);
  for (let k = 0; k < 4; k++) { push(el, .088, side, plus); dU.copy(el).sub(SH).normalize(); el.copy(dU).multiplyScalar(UP).add(SH); }
  ha.copy(dF).multiplyScalar(FORE).add(el); for (let k = 0; k < 5; k++) { push(ha, .1, side, plus); dF.copy(ha).sub(el).normalize(); ha.copy(dF).multiplyScalar(FORE).add(el); }
  if (!e) { dU.copy(ha).sub(SH).normalize(); a.quaternion.setFromUnitVectors(d0, dU).multiply(AQ); return; }   // 羽は、1まいのまま
  BQ.setFromUnitVectors(d0, dU).multiply(AQ); a.quaternion.copy(BQ); dF.applyQuaternion(BQ.invert()); e.quaternion.setFromUnitVectors(DOWN, dF);
}

/* ── 動き。act … idle・walk・talk・cheer・bow・sit・work・clap・wave・look・give・float。mood … sad・happy・oops・angry・talk ── */
export const WEAVE = 2.6;   // はた織りの1往復（秒）。機（はた）の動きは js/karuta-rpg-land2.js
const KEYS = ['y', 'hx', 'tx', 'ty', 'tz', 'dx', 'dy', 'dz', 'lL', 'lR', 'kL', 'kR', 'aLx', 'aLz', 'aRx', 'aRz', 'bL', 'bR', 'iL', 'iR', 'sad', 'up'], P = {};
export function pose(f, act, mood, t, dt, o = {}) {
  const w = t + f.t; KEYS.forEach(k => { P[k] = 0; }); P.aLz = -.16; P.aRz = .16; P.bL = P.bR = .32; P.sad = .55; let sp = 11; const br = Math.sin(w * 1.9);
  P.tx = br * .012; P.dx = -br * .012; P.aLx = br * .03; P.aRx = -br * .03;
  if (act === 'walk') { const v = o.speed || 1, q = o.phase || 0, s = Math.sin(q), a = .55 + .3 * v; sp = 24; P.lL = s * a; P.lR = -s * a; P.kL = Math.max(0, -Math.cos(q)) * .95 * a; P.kR = Math.max(0, Math.cos(q)) * .95 * a; P.aLx = -s * a * .8; P.aRx = s * a * .8; P.bL = .55 + s * -.2; P.bR = .55 + s * .2; P.up = Math.abs(Math.cos(q)) * .045 * v; P.tx = .08 + .07 * v; P.dx = -.08; P.ty = s * .08; P.tz = s * .025; }
  if (act === 'talk') { P.aRx = -.5 + Math.sin(w * 3.1) * .16; P.aRz = .14; P.bR = 1.15 + Math.sin(w * 3.1 + .6) * .28; P.iR = .25; P.dx = Math.sin(w * 3.3) * .05; P.dz = Math.sin(w * 1.7) * .05; }
  if (act === 'cheer') { const j = Math.abs(Math.sin(w * 5.2)); sp = 26; P.up = j * .26; P.kL = P.kR = (1 - j) * .7; P.lL = P.lR = -(1 - j) * .35; P.y = -(1 - j) * .035; P.aLx = P.aRx = -2.8; P.aLz = -.3 - j * .2; P.aRz = .3 + j * .2; P.bL = P.bR = .15; P.dx = -.12; }
  if (act === 'bow') { P.tx = .75; P.dx = .25; P.aLx = P.aRx = -.4; P.bL = P.bR = .8; P.iL = P.iR = .7; }
  if (act === 'sit') { P.y = -.2; P.lL = P.lR = -1.45; P.kL = P.kR = .35; P.lL -= .05; P.tx = .1 + br * .012; P.aLx = P.aRx = -.5; P.bL = P.bR = .6; P.iL = P.iR = .45; }
  if (act === 'work') { const k = Math.sin(w * 6.5); sp = 20; P.tx = .3; P.aRx = -1.25 + k * .65; P.bR = .55 - k * .25; P.aLx = -.6; P.bL = .8; P.iL = .4; P.dx = -.1; P.lL = -.15; P.lR = .2; }
  if (act === 'weave') { const u = w / WEAVE % 1, s = u < .5 ? 1 : -1, v = u * 2 % 1, th = Math.sin(Math.PI * clamp(v / .4, 0, 1)), hit = Math.sin(Math.PI * clamp((v - .45) / .4, 0, 1)); sp = 22; P.tx = .2 - hit * .1; P.dx = .1; P.dy = s * (.5 - clamp(v / .4, 0, 1)) * .3; P.aLx = P.aRx = -1.15 + hit * .3; P.bL = P.bR = .35 + hit * .75; P.iL = P.iR = .25; if (s > 0) P.aRz = .16 + th * .45; else P.aLz = -.16 - th * .45; }   // はたを織る：杼（ひ）を左右に通しては、手前へトントンと打つ
  if (act === 'dig') { const k = Math.sin(w * 2.4); P.tx = .62 + k * .07; P.aLx = -1.0 + k * .25; P.aRx = -1.0 - k * .25; P.dx = -.25; P.kL = P.kR = .45; P.lL = P.lR = -.55; P.y = -.02; }
  if (act === 'clap') { const k = Math.max(0, Math.sin(w * 8.5)); sp = 26; P.aLx = P.aRx = -1.5; P.bL = P.bR = .4; P.iL = P.iR = .15 + k * .5; P.aLz = -.2 + k * .75; P.aRz = .2 - k * .75; P.dx = -.04 + k * .03; P.dz = Math.sin(w * 1.3) * .05; }   // 拍手
  if (act === 'wave') { sp = 18; P.aRx = -2.7; P.aRz = .3 + Math.sin(w * 9) * .32; P.dz = -.08; P.dx = -.08; }
  if (act === 'look') { P.dx = -.42; P.tx = -.06; P.aLz = -.1; P.aRz = .1; }   // 空を見上げる
  if (act === 'give') { P.aLx = P.aRx = -.85; P.bL = P.bR = .6; P.iL = P.iR = .35; P.tx = .08; }
  if (act === 'idle' && o.wait) { P.dy = Math.sin(w * .5) * .4; P.dx = -.05; }
  if (o.perch) { P.y = -.1; P.lL = P.lR = -1.3; P.kL = P.kR = 1.05; }   // 台に腰かけている
  if (mood === 'sad') { P.sad = 1; if (act !== 'walk' && act !== 'look') { P.dx += .2; P.tx += .1; } if (act === 'idle' || act === 'talk') { P.aLx *= .3; P.aRx *= .3; P.aLz = -.06; P.aRz = .06; } }
  if (mood === 'oops') { P.sad = .7; P.dx -= .1; P.up += Math.max(0, 1 - (o.since ?? 9) * 4) * .1; }
  if (mood === 'angry') { P.sad = -.35; P.dx += .06; if (act === 'idle' || act === 'talk') { P.aLx = P.aRx = -.42; P.aLz = -.12; P.aRz = .12; P.bL = P.bR = 1.2; P.iL = P.iR = 1.25; } }
  if (mood === 'happy') { P.sad = .36; if (act !== 'cheer') P.dx -= .04; }
  if (o.carry) { const u = o.carry === 'sip'; P.aLx = P.aRx = u ? -1.9 : -1.4; P.aLz = -.2; P.aRz = .2; P.bL = P.bR = u ? .02 : .1; P.iL = P.iR = 1; if (u) { P.dx = .16; P.dy = 0; } }   // 両手で、お椀を持つ・飲む
  P.dy += o.look || 0;
  const n = f.now, e = 1 - Math.exp(-dt * sp); KEYS.forEach(k => { n[k] += (P[k] - n[k]) * e; });
  f.hip.position.y = HIP + n.y; f.hip.rotation.x = n.hx; f.torso.rotation.set(n.tx, n.ty, n.tz); f.head.rotation.set(n.dx, n.dy - n.ty * .8, n.dz - n.tz);
  f.legL.rotation.x = n.lL; f.legR.rotation.x = n.lR; f.kneeL.rotation.x = n.kL; f.kneeR.rotation.x = n.kR; const thick = f.armor && f.armor.visible ? .018 : 0; limbPose(f.armL, f.foreL, -1, n.aLx, n.aLz, n.bL, n.iL, thick); limbPose(f.armR, f.foreR, 1, n.aRx, n.aRz, n.bR, n.iR, thick); if (f.staff) f.staff.quaternion.copy(f.torso.quaternion).multiply(f.armR.quaternion).multiply(f.foreR.quaternion).invert();   // つえは、いつもまっすぐ
  f.up = n.up * f.size;
  browSad(f, n.sad);
  const joy = (mood === 'happy' && Math.sin(w * .9) > -.55) || act === 'cheer'; f.joy.visible = joy; if (joy) f.eyes.visible = f.lids.visible = false; else if (!f.blinkEnd) f.eyes.visible = true; if (!joy) blinkStep(f, t * 1000);
  if (f.mouth) { const on = o.talking, q = on ? .35 + .65 * Math.abs(Math.sin(w * 13) * Math.sin(w * 5.3 + 1)) : 0; f.mouth.visible = on; f.mouth.scale.y = .004 + .026 * q; if (f.smile) f.smile.visible = !on; }
  if (f.ears && f.ears.length) f.ears.forEach((x, i) => { x.rotation.x = Math.max(0, n.sad) * (f.kind === 'rabbit' ? -.75 : -.3) + (Math.sin(w * 1.3 + i * 2) > .96 ? .22 : 0); });
  if (f.tail && ['fox', 'cat', 'dog', 'monkey', 'mouse', 'tanuki', 'squirrel', 'wolf', 'tiger', 'elephant'].includes(f.kind)) f.tail.rotation.y = Math.sin(w * (mood === 'happy' || act === 'cheer' ? 9 : 1.8)) * (mood === 'sad' ? .05 : .32);
}
