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
const arc = (p, dir, depth, w, m, up, len = .8) => { const g = onFace(p, dir, depth), o = put(g, new THREE.TorusGeometry(w, .0085, 6, 16, Math.PI * len), m); o.rotation.z = (up ? 0 : Math.PI) + Math.PI * (1 - len) / 2; o.castShadow = false; return o; };

/* 衿・帯・そで（主人公と村の動物で共通）。体はカプセル（半径 .218、高さ 0〜.46） */
const BODY = [[.262, -.02], [.262, .1], [.25, .22], [.222, .33], [.155, .42], [.1, .46]];
const bodyR = y => { for (let i = 1; i < BODY.length; i++) if (y <= BODY[i][1]) { const [a, b] = [BODY[i - 1], BODY[i]], t = clamp((y - a[1]) / (b[1] - a[1]), 0, 1); return a[0] + (b[0] - a[0]) * t; } return .1; };
function collar(p, mat, k, side, w = .024) {
  const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14, a = Math.PI * (1 - t) * side - side * .14 * t, y = .4 + .03 * k - Math.max(0, t - .4) ** 1.25 * .52, r = bodyR(y) + .006 + (side > 0 ? .008 : 0); pts.push([Math.sin(a) * r, y, Math.cos(a) * r]); }
  tube(p, mat, pts, w, 30);
}
function sleeve(arm, mat, inner, wide = .115, len = .23) {
  const g = group(arm); put(g, geo(`sl${wide}${len}`, () => { const q = new THREE.CylinderGeometry(.088, wide, len, 20, 1, true); q.translate(0, -len / 2, 0); return q; }), mat, 0, .015); ball(g, mat, 0, 0, 0, .092, .085, .092);
  const rim = put(g, geo(`rm${wide}`, () => new THREE.TorusGeometry(wide - .006, .011, 6, 24)), inner, 0, .015 - len); rim.rotation.x = Math.PI / 2; g.scale.z = 1.12; return g;
}

/* ── 主人公：旅の着物・はかま・脚絆・背中の巻物と風呂敷 ── */
const HERO = [{ robe: ['#c8344a', '#e8909a', 'asa'], hak: '#3a3346', trim: '#fff6e4', obi: '#e9b53c', cape: '#f3e3c0' }, { robe: ['#2b5a9e', '#7fa6d8', 'nami'], hak: '#d9cdb4', trim: '#fff6e4', obi: '#d9542f', cape: '#efdcae' }];
export function hero(team) {
  const f = base(team, 9), H = HERO[team], robe = kimono(...H.robe), hak = cloth(H.hak), trim = cloth(H.trim), obi = cloth(H.obi), drop = (o, bad) => [...o.children].forEach(c => { if (c.isMesh && bad(c)) o.remove(c); });
  drop(f.torso, () => true); drop(f.hip, c => c.material === mats.pants[team]);
  [f.armL, f.armR].forEach(a => { drop(a, c => c.material === mats.jersey[team] || c.material === mats.shorts); sleeve(a, robe, trim, .13, .25); });
  [f.legL, f.legR].forEach(l => { drop(l, () => true); lathe(l, hak, [[.115, .03], [.128, -.06], [.142, -.15], [.146, -.215]]); });
  [f.kneeL, f.kneeR].forEach(k => k.children.forEach(c => { if (c.material === mats.sock[team]) c.material = trim; if (c.material === mats.boot) c.material = cloth('#7a5230'); if (c.material === mats.sole) c.material = cloth('#d9b878'); }));
  const t = group(f.torso); lathe(t, robe, [...BODY]); lathe(t, robe, [[.258, .06], [.272, -.02], [.29, -.09], [.3, -.13]]);
  lathe(t, obi, [[.264, .04], [.274, .08], [.274, .13], [.262, .17]]); ball(t, obi, .06, .105, .275, .05, .035, .03); ball(t, obi, -.02, .1, .28, .05, .035, .03);
  collar(t, trim, 0, -1); collar(t, trim, 0, 1); collar(t, robe, -.9, 1, .02);
  // 背中：巻物と、ふろしき
  const roll = put(t, geo('roll', () => new THREE.CylinderGeometry(.062, .062, .5, 20)), cloth('#f4ead0'), 0, .3, -.27); roll.rotation.z = .95; const cap = s => { const c = put(t, geo('cap', () => new THREE.CylinderGeometry(.03, .03, .09, 12)), mats.mane[2], -Math.sin(.95) * .28 * s, .3 + Math.cos(.95) * .28 * s, -.27); c.rotation.z = .95; }; cap(1); cap(-1);
  const band = put(t, geo('band', () => new THREE.CylinderGeometry(.066, .066, .09, 20)), obi, 0, .3, -.27); band.rotation.z = .95; ball(t, cloth(H.cape), 0, .1, -.27, .15, .12, .1);
  merge(t); f.kind = team ? 'lion' : 'panda'; f.size = 1; finish(f, team ? 'lion' : 'panda', [team ? .33 : .36, team ? .06 : 0], .07); return f;
}

/* ── 村の動物 ── */
const KIND = {
  rabbit: { fur: '#f6efe8', in: '#f3b3b8', nose: '#e58a94', muz: '#ffffff', brow: '#c9a28e', robe: ['#f2c9ce', '#d9707f', 'ume'], obi: '#7fae5a', trim: '#fffaf0' },
  cat: { fur: '#fbf3e6', in: '#f0b0a8', nose: '#dd7f86', muz: '#ffffff', brow: '#8a6a52', patch: '#e39a4c', patch2: '#57483f', robe: ['#7a6fb0', '#b9b1de', 'ya'], obi: '#e6c15a', trim: '#fffaf0' },
  bear: { fur: '#8a5a36', in: '#c99365', nose: '#33211a', muz: '#dcb58c', brow: '#4a2d1b', robe: ['#4c6272', '#7d95a4', 'shima'], obi: '#c96f34', trim: '#f0e6d2', size: 1.28 },
  fox: { fur: '#e58a34', in: '#4a3026', nose: '#33211a', muz: '#fff6ea', brow: '#7a3f14', robe: ['#2f6d63', '#7fb8a6', 'koushi'], obi: '#d8553c', trim: '#fffaf0', size: 1.04 },
  owl: { fur: '#9a7a58', in: '#f3e6cf', nose: '#e8a22c', muz: '#f6ead3', brow: '#5a4230', robe: ['#5a4a7a', '#8d7cb4', 'nami'], obi: '#e6d7a8', trim: '#fffaf0', size: 1.05 },
  goat: { fur: '#f7f5ef', in: '#e9c9bd', nose: '#8a7068', muz: '#ffffff', brow: '#dcd6c8', robe: ['#f2efe4', '#d5cfbc', 'asa'], obi: '#7c4a9c', trim: '#7c4a9c' },
  dog: { fur: '#d9a066', in: '#a9713e', nose: '#33211a', muz: '#fff3df', brow: '#7a5230', robe: ['#4f8f7a', '#a9d3c1', 'shima'], obi: '#e2a13a', trim: '#fffaf0' },
  deer: { fur: '#c08552', in: '#eac7a0', nose: '#33211a', muz: '#f6e2c6', brow: '#6a4526', robe: ['#e6b84f', '#f6dd95', 'asa'], obi: '#7a4a86', trim: '#fffaf0' },
  monkey: { fur: '#9a6b45', in: '#f0b79a', nose: '#7a4a3a', muz: '#f3c3a5', brow: '#5a3a24', robe: ['#c9563e', '#ea9a84', 'koushi'], obi: '#35557a', trim: '#fffaf0', size: .92 },
  sheep: { fur: '#efe0cb', in: '#f0bfb0', nose: '#8a6258', muz: '#f7ebda', brow: '#a08468', wool: '#fffdf6', robe: ['#7fa8d0', '#c3daf0', 'ume'], obi: '#d4699a', trim: '#fffaf0' },
};
const HUES = [null, ['#5b7fb5', '#a9c3e6', 'koushi'], ['#c76a8a', '#efb3c8', 'ume'], ['#6f9c57', '#b9d7a4', 'ya']];
export function animal(kind, { hue = 0, size = 1 } = {}) {
  const K = KIND[kind], S = fur(K.fur), IN = fur(K.in), MZ = fur(K.muz), NOSE = gloss(K.nose), robe = kimono(...(hue && HUES[hue] || K.robe)), trim = cloth(K.trim), obi = cloth(K.obi), foot = cloth('#7a5230'), sole = cloth('#d9b878');
  const root = new THREE.Group(), hip = group(root, 0, HIP), torso = group(hip), bird = kind === 'owl';
  const leg = x => { const th = group(hip, x), kn = group(th, 0, -THIGH), a = group(th), b = group(kn); ball(a, S, 0, -.06, 0, .1, .12, .1); ball(b, bird ? NOSE : S, 0, -.05, 0, bird ? .04 : .078, .1, bird ? .04 : .078); if (bird) [-1, 0, 1].forEach(i => ball(b, NOSE, i * .045, -(HIP - THIGH) + .02, .06, .024, .02, .07)); else { ball(b, foot, 0, -(HIP - THIGH) + .042, .04, .082, .05, .13); ball(b, sole, 0, -(HIP - THIGH) + .012, .04, .08, .016, .128); } merge(a); merge(b); return [th, kn]; };
  const [legL, kneeL] = leg(-.1), [legR, kneeR] = leg(.1);
  // 着物：体・すそ・帯・衿
  const t = group(torso); lathe(t, robe, BODY); lathe(t, robe, [[.262, .05], [.278, -.03], [.296, -.12], [.3, -.2]]); lathe(t, trim, [[.292, -.195], [.301, -.202], [.303, -.215]]);
  lathe(t, obi, [[.264, .04], [.276, .08], [.276, .14], [.262, .18]]); collar(t, trim, 0, -1); collar(t, trim, 0, 1); collar(t, robe, -.9, 1, .02);
  if (kind === 'cat' || kind === 'rabbit' || kind === 'sheep') { ball(t, obi, -.08, .15, -.28, .1, .07, .04); ball(t, obi, .08, .15, -.28, .1, .07, .04); ball(t, trim, 0, .15, -.3, .035, .04, .03); }
  if (kind === 'bear' || kind === 'rabbit') { const ap = put(t, new THREE.CylinderGeometry(.283, .312, .22, 24, 1, true, -.7, 1.4), cloth(kind === 'bear' ? '#6b4a2e' : '#fffaf0'), 0, -.075); ap.castShadow = false; }   // 前かけ
  merge(t);
  // しっぽ
  const tail = group(hip, 0, .0, -.27);
  if (kind === 'fox') { tube(tail, S, [[0, 0, 0], [.03, .02, -.14], [.05, .14, -.26], [.03, .3, -.3]], .07); ball(tail, S, .045, .15, -.25, .1, .16, .1); ball(tail, MZ, .02, .32, -.29, .075, .12, .075); }
  else if (kind === 'cat') { tube(tail, S, [[0, 0, 0], [.02, -.02, -.12], [.08, .1, -.2], [.06, .26, -.2]], .03); ball(tail, fur(K.patch), .06, .27, -.2, .036); }
  else if (kind === 'dog') tube(tail, S, [[0, 0, 0], [0, .08, -.08], [.02, .18, -.06], [.03, .2, .02]], .042);
  else if (kind === 'monkey') tube(tail, S, [[0, 0, 0], [.04, -.06, -.12], [.14, 0, -.2], [.16, .16, -.18]], .022);
  else if (!bird) ball(tail, kind === 'sheep' ? fur(K.wool) : kind === 'deer' ? MZ : S, 0, 0, 0, kind === 'rabbit' ? .085 : .06); else { const w = ball(tail, S, 0, -.12, -.02, .13, .16, .05); w.rotation.x = .5; }
  merge(tail);
  // 頭
  const head = group(torso, 0, .46 + R * .8), face = group(head), eyes = group(head), lids = group(head), bw = group(head), brows = [], ears = []; lids.visible = false;
  const HX = kind === 'owl' ? 1.1 : 1.04; ball(face, S, 0, 0, 0, R * HX, R * .97, R);
  const ear = (x, y, z, rz, build) => { const e = group(head, x, y, z); e.rotation.z = rz; build(e); merge(e); ears.push(e); };
  const cone = (e, m, r, h, y, z = 0, sz = .55) => { const c = put(e, new THREE.ConeGeometry(r, h, 20), m, 0, y, z); c.scale.z = sz; return c; };
  const EY = { owl: [.36, .1, .1], fox: [.4, .06, .062], bear: [.36, .06, .056], cat: [.42, .02, .068], rabbit: [.46, .04, .07], goat: [.42, .08, .055], monkey: [.3, .08, .06], deer: [.5, .08, .068], sheep: [.42, .06, .062], dog: [.4, .06, .064] }[kind], [ex, ey, es] = EY;
  const iris = kind === 'owl' ? gloss('#f0a818') : kind === 'cat' ? gloss('#6f9a3c') : kind === 'goat' ? gloss('#7d8ca0') : mats.iris;
  if (kind === 'owl') [-1, 1].forEach(s => { const d = onFace(face, [s * .36, .06, 1], R * .93); ball(d, MZ, 0, 0, 0, .165, .175, .035); });
  if (kind === 'monkey') { const d = onFace(face, [0, -.05, 1], R * .84); ball(d, MZ, -.09, .06, 0, .13, .15, .06); ball(d, MZ, .09, .06, 0, .13, .15, .06); ball(d, MZ, 0, -.08, .02, .17, .12, .08); }
  if (kind === 'cat') { const p = onFace(face, [.62, .62, .62], R * .9); ball(p, fur(K.patch), 0, 0, 0, .15, .13, .05); const q = onFace(face, [-.75, .6, .3], R * .92); ball(q, fur(K.patch2), 0, 0, 0, .13, .12, .045); }
  if (kind === 'fox') [-1, 1].forEach(s => { const d = onFace(face, [s * .62, -.4, .9], R * .87); ball(d, MZ, 0, 0, 0, .15, .11, .06); });
  if (kind === 'deer') [[.12, .8, .55], [-.14, .85, .4], [.03, 1, .1], [.3, .85, .1], [-.3, .9, 0]].forEach(d => ball(onFace(face, d, R * .97), MZ, 0, 0, 0, .026, .026, .012));
  if (kind === 'sheep') { const w = fur(K.wool); for (let i = 0; i < 13; i++) { const a = i / 13 * TAU; ball(face, w, Math.cos(a) * R * .86, R * .42 + Math.sin(a) * R * .58, -.08 + (Math.sin(a) < 0 ? -.1 : .02), .13); } for (let i = 0; i < 9; i++) ball(face, w, (i % 3 - 1) * .17, R * .72 + (i > 5 ? -.02 : .06), .1 - Math.floor(i / 3) * .16, .14); }
  [-1, 1].forEach(s => {
    const D = kind === 'owl' ? 1.03 : kind === 'monkey' ? 1.03 : .97; eye(eyes, [s * ex, ey, 1], R * D, es, iris); arc(lids, [s * ex, ey - .02, 1], R * D + es * .3, es * 1.05, kind === 'cat' || kind === 'bear' ? mats.pupil : mats.mouth, false, .7);
    const b = onFace(bw, [s * ex, ey + (kind === 'owl' ? .42 : .36), 1], R * 1.01), m = ball(b, fur(K.brow), 0, 0, 0, kind === 'goat' ? .085 : .058, kind === 'goat' ? .032 : .015, .02); m.rotation.z = s * .38; m.userData.sgn = s; brows.push(m);
    if (!bird) ball(onFace(face, [s * .66, -.3, 1], R * (kind === 'monkey' ? .97 : .93)), mats.cheek, 0, 0, 0, .05, .03, .02);
  });
  // 口もと・鼻
  if (kind === 'owl') { const b = onFace(face, [0, -.06, 1], R * 1.05), c = put(b, new THREE.ConeGeometry(.042, .12, 16), NOSE, 0, -.04, .03); c.rotation.x = Math.PI - .25; }
  else if (kind === 'fox') { const b = onFace(face, [0, -.3, 1], R * .9); ball(b, MZ, 0, 0, .05, .085, .07, .13); ball(b, NOSE, 0, .045, .165, .034, .026, .024); }
  else if (kind === 'monkey') { ball(onFace(face, [0, -.14, 1], R * 1.03), NOSE, 0, 0, 0, .03, .02, .02); }
  else { const k = { bear: 1.35, dog: 1.2, deer: 1.15, goat: 1.15 }[kind] || .85; [-1, 1].forEach(s => ball(onFace(face, [s * .16, -.34, 1], R * .95), MZ, 0, 0, 0, .07 * k, .055 * k, .045 * k)); ball(onFace(face, [0, -.42, 1], R * .93), MZ, 0, 0, 0, .06 * k, .045 * k, .045 * k); ball(onFace(face, [0, -.2 - (k > 1 ? .02 : 0), 1], R * (k > 1 ? 1.06 : 1.0)), NOSE, 0, 0, 0, .034 * k, .024 * k, .024); }
  if (kind === 'cat') [-1, 1].forEach(s => [-.05, 0, .05].forEach((y, i) => tube(face, mats.browL, [[s * .15, -.12 + y * .5, .33], [s * .3, -.1 + y * 1.3, .3], [s * .42, -.09 + y * 2, .24]], .0035, 8)));
  if (kind === 'goat') { ball(face, MZ, 0, -R * .98, .22, .1, .2, .09); ball(face, MZ, 0, -R * 1.3, .24, .055, .16, .05); [-1, 1].forEach(s => tube(face, cloth('#b9a684'), [[s * .14, R * .8, .02], [s * .2, R * 1.15, -.06], [s * .26, R * 1.2, -.22], [s * .28, R * .95, -.32]], .04)); }
  if (kind === 'deer') [-1, 1].forEach(s => { const h = cloth('#8a6a48'); tube(face, h, [[s * .12, R * .85, -.02], [s * .2, R * 1.25, -.04], [s * .32, R * 1.5, -.02], [s * .3, R * 1.8, 0]], .02); tube(face, h, [[s * .2, R * 1.25, -.04], [s * .13, R * 1.45, .06]], .016, 8); });
  // 耳
  [-1, 1].forEach(s => {
    if (kind === 'rabbit') ear(s * .13, R * .86, -.02, -s * .14, e => { ball(e, S, 0, .22, 0, .075, .27, .045); ball(e, IN, 0, .22, .028, .042, .2, .025); });
    else if (kind === 'cat') ear(s * .22, R * .74, 0, -s * .35, e => { cone(e, s < 0 ? fur(K.patch2) : fur(K.patch), .13, .22, .07); cone(e, IN, .08, .14, .06, .045, .4); });
    else if (kind === 'fox') ear(s * .23, R * .74, 0, -s * .28, e => { cone(e, S, .14, .32, .11); cone(e, MZ, .085, .2, .08, .05, .4); ball(e, IN, 0, .245, 0, .04, .06, .03); });
    else if (kind === 'owl') ear(s * .25, R * .82, .06, -s * .5, e => cone(e, S, .07, .24, .06, 0, .7));
    else if (kind === 'bear') ear(s * .29, R * .76, -.02, 0, e => { ball(e, S, 0, 0, 0, .115, .115, .07); ball(e, IN, 0, 0, .045, .07, .07, .035); });
    else if (kind === 'monkey') ear(s * .4, 0, 0, 0, e => { ball(e, MZ, 0, 0, 0, .1, .11, .045); });
    else if (kind === 'dog') ear(s * .31, R * .62, .02, s * .35, e => { ball(e, IN, s * .04, -.1, .0, .075, .17, .05); });
    else ear(s * .36, R * (kind === 'deer' ? .55 : .22), -.02, s * (kind === 'deer' ? -1.1 : -1.75), e => { ball(e, S, 0, .1, 0, .06, .14, .04); ball(e, IN, 0, .1, .024, .034, .1, .022); });
  });
  // 頭にのせる物
  let hat = null; if (kind === 'owl') { const h = group(face, 0, R * .92, -.03); lathe(h, cloth('#23222a'), [[.17, 0], [.165, .06], [.14, .18], [.1, .25], [0, .27]]); }
  if (kind === 'bear') { hat = group(head, 0, R * .8, 0); lathe(hat, cloth('#34323d'), [[.45, -.05], [.3, .05], [.12, .17], [0, .21]]); ball(hat, mats.mane[2], 0, .06, .3, .05, .05, .02); merge(hat); }   // 陣笠
  if (kind === 'rabbit' && !hue) { const h = group(face, 0, 0, 0); ball(h, cloth('#c94f5f'), 0, R * .56, -.1, R * .92, R * .5, R * .84); }   // 手ぬぐい
  merge(face); merge(eyes, false); merge(lids, false);
  // 腕（フクロウは羽）
  const limb = s => { const p = group(torso, s * .235, .34), g = group(p); if (bird) { ball(g, S, s * .02, -.17, 0, .055, .23, .13); ball(g, fur('#7a5c40'), s * .035, -.27, -.01, .045, .16, .1); ball(g, robe, 0, 0, 0, .1, .1, .1); } else { ball(g, S, 0, -.2, 0, .07, .18, .07); ball(g, S, 0, -ARM, 0, .078); sleeve(g, robe, trim, .12); } merge(g); return p; };
  const armL = limb(-1), armR = limb(1);
  const f = { root, hip, torso, head, legL, legR, kneeL, kneeR, armL, armR, brows, eyes, lids, ears, hat, tail, blinkAt: 800 + Math.random() * 4000, blinkEnd: 0, t: Math.random() * 10, kind, size: (K.size || 1) * size };
  // 兵士の胴（武器を置くまで）
  if (kind === 'bear') { const a = f.armor = group(torso); const plate = gloss('#3b3a44'); for (let i = 0; i < 4; i++) lathe(a, i % 2 ? plate : gloss('#4a4956'), [[.292 - i * .004, .02 + i * .075], [.298 - i * .008, .05 + i * .075], [.282 - i * .012, .095 + i * .075]]); [-1, 1].forEach(s => { ball(a, plate, s * .25, .36, 0, .13, .08, .12); }); lathe(a, cloth('#c23a34'), [[.3, .01], [.305, .028]]); merge(a); }
  if (kind === 'goat') { const g = group(armR, 0, -ARM, .02); const st = put(g, new THREE.CylinderGeometry(.02, .026, 1.25, 10), cloth('#8a6238'), 0, .12, .05); ball(g, cloth('#8a6238'), 0, .76, .05, .05); st.castShadow = true; f.staff = g; merge(g); }
  root.scale.setScalar(f.size); finish(f, kind, [ex, ey], es); return f;
}

/* 口（話すと動く）・にっこり目・動きの準備 */
const MOUTH = { panda: [-.36, 1.0], lion: [-.36, 1.05], owl: null, fox: [-.55, 1.1], monkey: [-.36, 1.04], bear: [-.5, 1.06], dog: [-.5, 1.05], deer: [-.5, 1.04], goat: [-.5, 1.04] };
function finish(f, kind, [ex, ey], es) {
  const m = kind in MOUTH ? MOUTH[kind] : [-.44, 1.02];
  if (m) { const g = onFace(f.head, [0, m[0], 1], R * m[1]); if (kind !== 'panda' && kind !== 'lion') { f.smile = put(g, new THREE.TorusGeometry(.034, .0065, 6, 14, Math.PI * .8), mats.mouth); f.smile.rotation.z = Math.PI * 1.1; f.smile.castShadow = false; } f.mouth = ball(g, gloss('#a03a3a'), 0, -.012, .004, .03, .001, .012); f.mouth.castShadow = false; f.mouth.visible = false; }
  // にっこり目（^ ^）
  f.joy = group(f.head); const D = kind === 'owl' || kind === 'monkey' ? 1.03 : .985; [-1, 1].forEach(s => arc(f.joy, [s * ex, ey - .04, 1], R * D + es * .3, es * .95, kind === 'panda' ? mats.eyeWhite : mats.mouth, true, .75)); f.joy.visible = false;
  f.now = {}; KEYS.forEach(k => { f.now[k] = 0; });
}

/* ── 動き。act … idle・walk・talk・cheer・bow・sit・work・dance・wave・look・give・float。mood … sad・happy・oops・angry・talk ── */
const KEYS = ['y', 'hx', 'tx', 'ty', 'tz', 'dx', 'dy', 'dz', 'lL', 'lR', 'kL', 'kR', 'aLx', 'aLz', 'aRx', 'aRz', 'sad', 'up'], P = {};
export function pose(f, act, mood, t, dt, o = {}) {
  const w = t + f.t; KEYS.forEach(k => { P[k] = 0; }); P.aLz = -.16; P.aRz = .16; P.sad = .55; let sp = 11; const br = Math.sin(w * 1.9);
  P.tx = br * .012; P.dx = -br * .012; P.aLx = br * .03; P.aRx = -br * .03;
  if (act === 'walk') { const v = o.speed || 1, q = o.phase || 0, s = Math.sin(q), a = .55 + .3 * v; sp = 24; P.lL = s * a; P.lR = -s * a; P.kL = Math.max(0, -Math.cos(q)) * .95 * a; P.kR = Math.max(0, Math.cos(q)) * .95 * a; P.aLx = -s * a * .95; P.aRx = s * a * .95; P.up = Math.abs(Math.cos(q)) * .045 * v; P.tx = .08 + .07 * v; P.dx = -.08; P.ty = s * .08; P.tz = s * .025; }
  if (act === 'talk') { P.aRx = -.85 + Math.sin(w * 3.1) * .22; P.aRz = .1; P.dx = Math.sin(w * 3.3) * .05; P.dz = Math.sin(w * 1.7) * .05; }
  if (act === 'cheer') { const j = Math.abs(Math.sin(w * 5.2)); sp = 26; P.up = j * .26; P.kL = P.kR = (1 - j) * .7; P.lL = P.lR = -(1 - j) * .35; P.y = -(1 - j) * .035; P.aLx = P.aRx = -2.8; P.aLz = -.3 - j * .2; P.aRz = .3 + j * .2; P.dx = -.12; }
  if (act === 'bow') { P.tx = .75; P.dx = .25; P.aLx = P.aRx = -.55; P.aLz = .08; P.aRz = -.08; }
  if (act === 'sit') { P.y = -.2; P.lL = P.lR = -1.45; P.kL = P.kR = .35; P.lL -= .05; P.tx = .1 + br * .012; P.aLx = P.aRx = -.75; P.aLz = .06; P.aRz = -.06; }
  if (act === 'work') { const k = Math.sin(w * 6.5); sp = 20; P.tx = .3; P.aRx = -1.5 + k * .75; P.aLx = -.95; P.dx = -.1; P.lL = -.15; P.lR = .2; }
  if (act === 'dig') { const k = Math.sin(w * 2.4); P.tx = .62 + k * .07; P.aLx = -1.0 + k * .25; P.aRx = -1.0 - k * .25; P.dx = -.25; P.kL = P.kR = .45; P.lL = P.lR = -.55; P.y = -.02; }
  if (act === 'dance') { const b = w * 4.4, k = Math.sin(b), j = Math.abs(Math.cos(b)); sp = 20; P.up = j * .06; P.tz = k * .12; P.dz = -k * .16; P.ty = k * .3; P.aLx = -1.7 - k * .9; P.aRx = -1.7 + k * .9; P.aLz = -.35; P.aRz = .35; P.lL = Math.max(0, k) * -.5; P.kL = Math.max(0, k) * .8; P.lR = Math.max(0, -k) * -.5; P.kR = Math.max(0, -k) * .8; }
  if (act === 'wave') { sp = 18; P.aRx = -2.7; P.aRz = .3 + Math.sin(w * 9) * .32; P.dz = -.08; P.dx = -.08; }
  if (act === 'look') { P.dx = -.42; P.tx = -.06; P.aLz = -.1; P.aRz = .1; }   // 空を見上げる
  if (act === 'give') { P.aLx = P.aRx = -1.35; P.aLz = .14; P.aRz = -.14; P.tx = .08; }
  if (act === 'idle' && o.wait) { P.dy = Math.sin(w * .5) * .4; P.dx = -.05; }
  if (mood === 'sad') { P.sad = 1; if (act !== 'walk' && act !== 'look') { P.dx += .2; P.tx += .1; } if (act === 'idle' || act === 'talk') { P.aLx *= .3; P.aRx *= .3; P.aLz = -.06; P.aRz = .06; } }
  if (mood === 'oops') { P.sad = .7; P.dx -= .1; P.up += Math.max(0, 1 - (o.since ?? 9) * 4) * .1; }
  if (mood === 'angry') { P.sad = -.35; P.dx += .06; if (act === 'idle' || act === 'talk') { P.aLx = P.aRx = -.75; P.aLz = .55; P.aRz = -.55; } }
  if (mood === 'happy') { P.sad = .36; if (act !== 'cheer') P.dx -= .04; }
  P.dy += o.look || 0;
  const n = f.now, e = 1 - Math.exp(-dt * sp); KEYS.forEach(k => { n[k] += (P[k] - n[k]) * e; });
  f.hip.position.y = HIP + n.y; f.hip.rotation.x = n.hx; f.torso.rotation.set(n.tx, n.ty, n.tz); f.head.rotation.set(n.dx, n.dy - n.ty * .8, n.dz - n.tz);
  f.legL.rotation.x = n.lL; f.legR.rotation.x = n.lR; f.kneeL.rotation.x = n.kL; f.kneeR.rotation.x = n.kR; f.armL.rotation.set(n.aLx, 0, n.aLz); f.armR.rotation.set(n.aRx, 0, n.aRz); if (f.staff) f.staff.rotation.x = -n.aRx - n.tx; f.up = n.up * f.size;
  browSad(f, n.sad);
  const joy = (mood === 'happy' && Math.sin(w * .9) > -.55) || act === 'cheer' || act === 'dance'; f.joy.visible = joy; if (joy) f.eyes.visible = f.lids.visible = false; else if (!f.blinkEnd) f.eyes.visible = true; if (!joy) blinkStep(f, t * 1000);
  if (f.mouth) { const on = o.talking, q = on ? .35 + .65 * Math.abs(Math.sin(w * 13) * Math.sin(w * 5.3 + 1)) : 0; f.mouth.visible = on; f.mouth.scale.y = .004 + .026 * q; if (f.smile) f.smile.visible = !on || mood !== 'sad'; }
  if (f.ears && f.ears.length) f.ears.forEach((x, i) => { x.rotation.x = Math.max(0, n.sad) * (f.kind === 'rabbit' ? -.75 : -.3) + (Math.sin(w * 1.3 + i * 2) > .96 ? .22 : 0); });
  if (f.tail && ['fox', 'cat', 'dog', 'monkey'].includes(f.kind)) f.tail.rotation.y = Math.sin(w * (mood === 'happy' || act === 'cheer' || act === 'dance' ? 9 : 1.8)) * (mood === 'sad' ? .05 : .32);
}
