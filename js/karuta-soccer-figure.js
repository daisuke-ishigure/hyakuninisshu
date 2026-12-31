/* 百人一首 かるたサッカーの選手（パンダ・ライオン）。顔・体・手足は、かるたバスケットボールの選手（js/karuta-basketball-figure.js）と同じ形。
   22人を同時に動かすので、1人ぶんの部品（約50個）を「つやのないところ」「つやのあるところ」の2つの SkinnedMesh にまとめ、
   色・ユニフォーム・背番号は、全員で1枚の絵（アトラス）から取る。遠くの選手は、面をへらした形に切りかえる（lod）。
   座標：前が +z、足もとが y=0。右手・右足は -x 側（arms[0]・legs[0]）。 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeFigure as base, makeMats, mats, canvasTex, blinkStep } from './karuta-basketball-figure.js?20261226-05';
export { canvasTex };

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2;
const THIGH = .215, SHIN = .205, UP = .2, FORE = .19, ANKLE = .085, HAND = .74, SHO = [.225, .335]; export const STAND = THIGH + SHIN + ANKLE - .012;
export const SHIRTS = [1, 2, 4, 5, 3, 6, 8, 10, 7, 9, 11];   // 先発の背番号（ゴールキーパー、うしろの4人、真ん中の3人、前の3人）
/* 4つのユニフォーム：0 パンダ・1 ライオン・2 パンダのキーパー・3 ライオンのキーパー */
const KIT = ['#d42a3c', '#2a5cc8', '#1f9a5b', '#7a3fb0'], WHITE = '#f7f6f1', SKIN = ['#202027', '#f7b23a'], SHORTS = ['#d42a3c', '#f7f6f1', '#17171d', '#3f1f66'];
const AW = 2048, BW = 256, BH = 192, CH = 86, SW = 48, SH = 512;   // アトラス：上から、背中（8列3段）・胸（8列3段）・しま（1本 48px）・単色
let atlas = null, matt = null, gloss = null; const swatch = new Map();
const stripX = i => 24 + i * SW, SY = BH * 3 + CH * 3 + 8, PY = SY + SH + 16;
function draw(g) {
  g.clearRect(0, 0, AW, AW); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  for (let k = 0; k < 2; k++) SHIRTS.forEach((_, i) => {
    const n = i + 1, c = k * 11 + n - 1, x = c % 8 * BW, y = Math.floor(c / 8) * BH, col = KIT[k + (n === 1 ? 2 : 0)];
    g.save(); g.translate(x, y); g.scale(.5, .5); g.fillStyle = WHITE; g.fillRect(4, 4, 504, 116); g.font = '900 78px "Arial Black", Arial, sans-serif'; g.fillStyle = col; g.fillText(k ? 'LIONS' : 'PANDA', 256, 64, 440);
    g.font = '900 210px "Arial Black", Arial, sans-serif'; g.lineWidth = 26; g.strokeStyle = '#2f3140'; g.strokeText(n, 256, 256); g.fillStyle = '#ffffff'; g.fillText(n, 256, 256); g.restore();
    g.save(); g.translate(x, BH * 3 + Math.floor(c / 8) * CH); g.scale(.667, .667); g.font = '900 96px "Arial Black", Arial, sans-serif'; g.lineWidth = 14; g.strokeStyle = '#ffffff'; g.strokeText(n, 192, 70); g.fillStyle = '#3a3d4a'; g.fillText(n, 192, 70); g.restore();
  });
  const strip = (i, list) => list.forEach(([a, b, c]) => { g.fillStyle = c; g.fillRect(stripX(i) - SW / 2, SY + a * SH - (a ? 0 : 6), SW, (b - a) * SH + (b === 1 ? 7 : 1)); });
  for (let t = 0; t < 4; t++) { const s = SKIN[t % 2], K = KIT[t], gk = t > 1;
    strip(t * 3, gk ? [[0, 1, K], [.42, .5, WHITE]] : Array.from({ length: 10 }, (_, i) => [i / 10, (i + 1) / 10, i % 2 ? WHITE : K]));
    strip(t * 3 + 1, gk ? [[0, .86, K], [.3, .36, WHITE], [.86, 1, s]] : [[0, .1, K], [.1, .2, WHITE], [.2, .3, K], [.3, .36, WHITE], [.36, 1, s]]);   // キーパーは長そで
    strip(t * 3 + 2, [[0, .47, SHORTS[t]], [.435, .47, t === 1 ? KIT[1] : WHITE], [.47, .58, s], [.58, 1, K], [.63, .67, WHITE], [.7, .74, WHITE]]); }
  swatch.forEach((i, col) => { g.fillStyle = col; g.fillRect((i % 64) * 32, PY + Math.floor(i / 64) * 32, 32, 32); });
}
const uvOf = (x, y) => [x / AW, 1 - y / AW];
function swatchUV(col) { if (!swatch.has(col)) swatch.set(col, swatch.size); const i = swatch.get(col); return uvOf(i % 64 * 32 + 16, PY + Math.floor(i / 64) * 32 + 16); }

/* 腕：肩の丸み → 力こぶ → 細くなって ひじ（うしろに骨の出っぱり）→ ふくらんだ前腕 → 細い手首。断面のだ円をつないだ形で、前（+z）が ひじの曲がる側。
   ひじには、曲がりの半分だけ回る骨（mid）をはさみ、深く曲げてもつぶれないようにする。short … 半そで（すそが腕からうく） */
const ARM = [[-.082, .001, .001, 0], [-.074, .036, .036, 0], [-.05, .066, .066, 0], [-.015, .084, .082, 0], [.025, .084, .083, .001], [.07, .076, .08, .005], [.105, .071, .079, .008], [.14, .064, .071, .006], [.17, .057, .06, .001], [.19, .056, .061, -.005], [.203, .057, .064, -.008], [.218, .058, .061, -.004], [.24, .062, .06, .002], [.268, .063, .059, .004], [.3, .056, .053, .003], [.335, .046, .044, .001], [.365, .04, .038, 0], [.385, .041, .038, 0], [.4, .036, .034, 0], [.406, .001, .001, 0]];
function armGeo(short) {
  const ring = 20, A = UP + FORE, cut = .36 * A, rows = []; ARM.forEach((r, i) => { const q = ARM[i + 1]; if (!q) { rows.push(r); return; } const n = r[0] > .14 && r[0] < .24 ? 2 : 1; for (let k = 0; k < n; k++) rows.push(r.map((v, j) => lerp(v, q[j], k / n))); });
  const at = y => { let i = 0; while (i < ARM.length - 2 && ARM[i + 1][0] < y) i++; const k = clamp((y - ARM[i][0]) / (ARM[i + 1][0] - ARM[i][0]), 0, 1); return ARM[i].map((v, j) => lerp(v, ARM[i + 1][j], k)); };
  if (short) { rows.forEach(r => { if (r[0] > 0 && r[0] < cut) { const k = r[0] / cut; r[1] = lerp(r[1], .09, k); r[2] = lerp(r[2], .092, k); } }); const e = at(cut), L = rows.filter(r => r[0] < cut - .004), R = rows.filter(r => r[0] > cut + .006); L.push([cut - .003, .09, .093, .004], [cut, .086, .089, .004], [cut + .0005, e[1], e[2], e[3]]); rows.length = 0; rows.push(...L, ...R); }
  const P = [], U = [], W = [], I = []; rows.forEach(([y, rx, rz, cz]) => { const w1 = S(UP - .042, UP - .004, y), w2 = S(UP + .004, UP + .042, y); for (let i = 0; i <= ring; i++) { const a = i / ring * TAU; P.push(Math.sin(a) * rx, -y, Math.cos(a) * rz + cz); U.push(i / ring, 1 - clamp(y / A, 0, 1)); W.push(1 - w1, w1 - w2, w2); } });
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < ring; i++) { const a = r * (ring + 1) + i, b = a + ring + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('w3', new THREE.Float32BufferAttribute(W, 3)); g.setIndex(I); g.computeVertexNormals();
  const n = g.attributes.normal; for (let r = 0; r < rows.length; r++) { const a = r * (ring + 1), b = a + ring, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; [a, b].forEach(i => n.setXYZ(i, x / l, y / l, z / l)); } return g;
}
function rearm(f, mesh, short) {   // もとの腕を、上の腕につけかえる。mesh … 形も作る（まとめる前の1回だけ）
  const g = mesh ? armGeo(short) : null; f.arms.forEach(a => {
    a.up.children.filter(o => o.isSkinnedMesh).forEach(o => { a.up.remove(o); if (mesh) { const m = new THREE.Mesh(g, o.material); m.userData.arm = a; a.up.add(m); } });
    a.mid = new THREE.Group(); a.up.add(a.mid); a.mid.position.y = a.low.position.y = -UP; a.hand.position.y = -FORE - .06; a.hand.scale.setScalar(HAND); if (!mesh) return;
    const skin = a.hand.children[0].material, bump = (x, y, z, rx, ry, rz, tilt) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), skin); m.position.set(x, y, z); m.scale.set(rx, ry, rz); m.rotation.z = tilt; a.hand.add(m); };
    a.hand.children[0].scale.set(.112, .112, .05); [[-.074, -.058, .3], [-.026, -.09, .1], [.026, -.09, -.1], [.074, -.058, -.3]].forEach(([x, y, r]) => bump(x, y, .002, .034, .046, .036, -r)); bump(a.s * .112, .018, .016, .034, .054, .034, a.s * .55);   // 指先4本と親指
  });
}

/* 部品を、骨ごと・つやの有無ごとにまとめる */
const proto = [];
const BONES = f => [f.hip, f.torso, f.head, f.eyes, f.lids, ...f.brows, ...f.legs.flatMap(l => [l.up, l.low, l.foot]), ...f.arms.flatMap(a => [a.up, a.mid, a.low, a.hand])];
function prototype(team, gk) {
  const key = team + (gk ? 2 : 0); if (proto[key]) return proto[key];
  const f = base(team, 9); rearm(f, true, !gk); f.lids.visible = true; f.root.updateMatrixWorld(true); const bones = BONES(f), idx = new Map(bones.map((b, i) => [b, i])), lists = [[], []], col = new THREE.Color(), M = { [mats.jersey[team].uuid]: 0 };
  f.root.traverse(o => {
    if (!o.isMesh) return; let b = o; while (b && !idx.has(b)) b = b.parent; if (!b) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld), n = g.attributes.position.count, m = o.material, uv = g.attributes.uv, si = new Uint8Array(n * 4), sw = new Float32Array(n * 4); let part = 0, strip = -1;
    if (o.userData.arm) { const A = o.userData.arm, b3 = [A.up, A.mid, A.low].map(q => idx.get(q)), w = g.attributes.w3; for (let i = 0; i < n; i++) b3.forEach((q, k) => { si[i * 4 + k] = q; sw[i * 4 + k] = w.getComponent(i, k); }); strip = 1; }
    else if (o.isSkinnedMesh) { const L = [...f.legs, ...f.arms].find(l => l.up === o.parent), a = idx.get(L.up), c = idx.get(L.low), w = o.geometry.attributes.skinWeight; for (let i = 0; i < n; i++) { si[i * 4] = a; si[i * 4 + 1] = c; sw[i * 4] = w.getX(i); sw[i * 4 + 1] = w.getY(i); } strip = f.legs.includes(L) ? 2 : 1; }
    else { const i0 = idx.get(b); for (let i = 0; i < n; i++) { si[i * 4] = i0; sw[i * 4] = 1; } if (M[m.uuid] === 0) strip = 0; }
    if (m === mats.chest[team][9]) part = 1; else if (m === mats.back[team][9]) part = 2;
    if (strip >= 0) for (let i = 0; i < n; i++) uv.setXY(i, ...uvOf(stripX(key * 3 + strip), SY + (1 - clamp(uv.getY(i), .002, .998)) * SH));
    else if (!part) { col.copy(m.color); let c = `#${col.getHexString()}`; if (m === mats.pants[team]) c = SHORTS[key]; else if (m === mats.cheek) c = team ? '#fba368' : '#fdc4c8'; else if (gk && f.arms.some(a => a.hand === o.parent && o.material === a.hand.children[0].material)) c = '#f2f2ea'; const [u, v] = swatchUV(c); for (let i = 0; i < n; i++) uv.setXY(i, u, v); }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setAttribute('part', new THREE.BufferAttribute(new Uint8Array(n).fill(part), 1));
    Object.keys(g.attributes).forEach(k => { if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'part'].includes(k)) g.deleteAttribute(k); });
    lists[(m.clearcoat || 0) > .9 || m.isMeshBasicMaterial ? 1 : 0].push(g.index ? g : g.setIndex([...Array(n).keys()]));
  });
  const geo = lists.map(l => mergeGeometries(l)); proto[key] = { near: geo, far: [cluster(geo[0], .06), cluster(geo[1], .032)] }; return proto[key];
}
/* 面をへらす：同じ骨・同じ色の、近い点どうしを1つにまとめ、つぶれた面を消す */
function cluster(g, cell) {
  const p = g.attributes.position, si = g.attributes.skinIndex, uv = g.attributes.uv, nr = g.attributes.normal, part = g.attributes.part, map = new Map(), to = new Uint32Array(p.count), keep = [], out = [];
  for (let i = 0; i < p.count; i++) { const k = part.getX(i) ? `p${i}` : [Math.round(p.getX(i) / cell), Math.round(p.getY(i) / cell), Math.round(p.getZ(i) / cell), si.getX(i), Math.round(uv.getX(i) * AW), Math.round(uv.getY(i) * 60), Math.sign(Math.round(nr.getX(i) * 1.2)), Math.sign(Math.round(nr.getY(i) * 1.2)), Math.sign(Math.round(nr.getZ(i) * 1.2))].join(); let j = map.get(k); if (j == null) { j = keep.length; keep.push(i); map.set(k, j); } to[i] = j; }
  const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const a = to[ix[i]], b = to[ix[i + 1]], c = to[ix[i + 2]]; if (a !== b && b !== c && a !== c) out.push(a, b, c); }
  const r = new THREE.BufferGeometry(); Object.entries(g.attributes).forEach(([k, a]) => { const n = a.itemSize, arr = new a.array.constructor(keep.length * n); keep.forEach((i, j) => { for (let q = 0; q < n; q++) arr[j * n + q] = a.array[i * n + q]; }); r.setAttribute(k, new THREE.BufferAttribute(arr, n)); }); r.setIndex(out); return r;
}
function numbered(g, team, num) {   // 背番号：胸と背中の絵の場所だけを書きかえた uv
  const r = new THREE.BufferGeometry(); Object.entries(g.attributes).forEach(([k, a]) => { if (k !== 'part') r.setAttribute(k, k === 'uv' ? a.clone() : a); }); r.setIndex(g.index); const c = team * 11 + num - 1, uv = r.attributes.uv, part = g.attributes.part;
  for (let i = 0; i < part.count; i++) { const q = part.getX(i); if (!q) continue; const h = q === 2 ? BH : CH, y0 = q === 2 ? Math.floor(c / 8) * BH : BH * 3 + Math.floor(c / 8) * CH; uv.setXY(i, ...uvOf((c % 8 + clamp(uv.getX(i), .01, .99)) * BW, y0 + (1 - clamp(uv.getY(i), .01, .99)) * h)); } return r;
}
export function initFigures() { if (matt) return; makeMats(); [0, 1].forEach(t => [false, true].forEach(k => prototype(t, k))); atlas = canvasTex(AW, AW, draw); atlas.anisotropy = 8;
  matt = new THREE.MeshStandardMaterial({ map: atlas, roughness: .66, alphaTest: .35, side: THREE.DoubleSide, envMapIntensity: .8 }); gloss = new THREE.MeshStandardMaterial({ map: atlas, roughness: .16, envMapIntensity: 1.1 }); }

export function makePlayer(team, num) {   // 骨は、まとめる前の選手と同じ Group をそのまま使う
  initFigures(); const f = base(team, 9), P = (rearm(f), prototype(team, num === 1)), tilt = new THREE.Group(), group = new THREE.Group(); f.lids.visible = true; f.root.updateMatrixWorld(true);
  const bones = BONES(f), sk = new THREE.Skeleton(bones), id = new THREE.Matrix4(), add = (g, m, sh) => { const o = new THREE.SkinnedMesh(g, m); o.bind(sk, id); o.frustumCulled = false; o.castShadow = sh; o.receiveShadow = false; group.add(o); return o; };
  const near = [add(numbered(P.near[0], team, num), matt, true), add(P.near[1], gloss, false)], far = [add(numbered(P.far[0], team, num), matt, true), add(P.far[1], gloss, false)];
  const del = []; f.root.traverse(o => { if (o.isMesh) del.push(o); }); del.forEach(o => { if (bones.includes(o)) { o.visible = false; o.castShadow = false; } else o.parent.remove(o); });   // まとめた形だけを描く（まゆは部品そのものが骨なので、かくすだけ）
  [...f.root.children].forEach(c => tilt.add(c)); f.root.add(tilt); Object.assign(f, { tilt, group, sk, bones, num, team, near, far, lodNow: -1 });
  f.now = { crouch: .03, lean: 0, roll: 0, twist: 0, wide: .115, sad: 0, tuck: 0, tx: 0, tz: 0, lift: 0 }; f.vel = {}; f.at0 = [v3(), v3()]; f.up = 0; f.joy = 0;
  f.lod = k => { if (k === f.lodNow) return; f.lodNow = k; f.near.forEach(m => { m.visible = k === 0; }); f.far.forEach(m => { m.visible = k === 1; }); }; f.lod(1); return f;
}

/* ── 関節の逆算 ── */
const DN = v3(0, -1, 0), _d = v3(), _p = v3(), _a = v3(), _b = v3(), _t = v3(), _pole = v3(), _h = v3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _pv = v3();
function ik(l, a, b, T, pole) {
  _d.copy(T).sub(l.up.position); const len = clamp(_d.length(), .06, (a + b) * .9985); _d.normalize(); _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
  const c = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1); _a.copy(_d).multiplyScalar(c).addScaledVector(_p, Math.sqrt(1 - c * c)); _b.copy(_d).multiplyScalar(len).addScaledVector(_a, -a).normalize();
  l.up.quaternion.setFromUnitVectors(DN, _a); l.low.quaternion.setFromUnitVectors(DN, _b.applyQuaternion(_q.copy(l.up.quaternion).invert()));
}
/* 腕は、ひじを ちょうつがいとして曲げる：上腕の前（+z）を曲がる側へ向け、前腕は x 軸まわりだけに回す */
const _hc = v3(), _x = v3(), _y = v3(), _z = v3();
function ikArm(l, a, b, T, pole) {
  _d.copy(T).sub(l.up.position); const len = clamp(_d.length(), .09, a + b - .0004); _d.normalize(); _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
  const c = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1), s = Math.sqrt(1 - c * c), bend = Math.PI - Math.acos(clamp((a * a + b * b - len * len) / (2 * a * b), -1, 1));
  _y.copy(_d).multiplyScalar(-c).addScaledVector(_p, -s); _z.copy(_d).multiplyScalar(s).addScaledVector(_p, -c); _x.crossVectors(_y, _z); l.up.quaternion.setFromRotationMatrix(_m2.makeBasis(_x, _y, _z)); l.low.rotation.set(-bend, 0, 0); l.mid.rotation.set(-bend / 2, 0, 0);
}
function glide(f, k, to, w, dt) { const x = w * dt, ex = 1 / (1 + x + .48 * x * x + .235 * x * x * x), v = f.vel[k] || 0, c = f.now[k] - to, m = (v + w * c) * dt; f.vel[k] = (v - w * m) * ex; f.now[k] = to + (c + m) * ex; }
const S = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, hold = (x, a, b, c, d) => S(a, b, x) * (1 - S(c, d, x)), j = (t, f) => Math.abs(Math.sin(t * 5.4 + (f.sync ?? f.t)));

/* 続けるポーズ。c しゃがむ・l 前かがみ・w 足の幅・h(s, t, f) 両手の行き先（足もとから見た位置。s＝-1 右手・1 左手）・hop その場ではねる・run 走るときも腕をふらない */
const POSES = {
  stand: { c: .04, l: .04, w: .12, h: (s, t, f) => [s * .35, .56 + Math.sin(t * 2 + f.t) * .012, .1] },
  ready: { c: .09, l: .16, w: .16, h: (s, t, f) => [s * .4, .68 + Math.sin(t * 2.6 + f.t) * .02, .24] },
  guard: { c: .13, l: .16, w: .21, h: (s, t, f) => [s * .5, .72 + Math.sin(t * 3.4 + f.t + s) * .05, .2] },          // 守り：腰を落とす
  dribble: { c: .07, l: .16, w: .13, h: (s, t, f) => [s * .46, .76 + Math.sin(t * 3 + f.t + s) * .03, .12] },
  call: { c: .06, l: .06, w: .15, h: (s, t, f) => (s > 0 ? [.42, 1.4 + Math.sin(t * 8 + f.t) * .08, .1] : [-.38, .68, .22]) },   // パスちょうだい
  keeper: { c: .13, l: .2, w: .24, h: (s, t, f) => [s * .5, .74 + Math.sin(t * 5 + f.t) * .05, .32] },
  throwin: { c: .02, l: -.12, w: .13, h: s => [s * .17, 1.62, -.02], run: 1 },
  wall: { c: .03, l: .06, w: .11, h: s => [s * .09, .5, .26], run: 1 },
  cheer: { c: .02, l: -.05, w: .15, h: (s, t, f) => [s * .47, 1.4 + j(t, f) * .12, .08], hop: 1, run: 1 },             // 両手を上げてはねる（ばんざい）
  arms: { c: .02, l: -.08, w: .16, h: (s, t, f) => [s * .52, 1.42 + Math.sin(t * 9 + f.t) * .05, .06], run: 1 },       // 両手を上げて走る
  plane: { c: .05, l: .22, w: .13, h: (s, t) => [s * .74, .92 + s * Math.sin(t * 3.4) * .2, -.05], roll: t => Math.sin(t * 3.4) * .3, run: 1 },   // 飛行機
  guts: { c: .08, l: .02, w: .19, h: (s, t, f) => (s < 0 ? [-.34, 1.05 + j(t * 1.3, f) * .25, .28] : [.33, .62, .24]), run: 1 },
  five: { c: .03, l: .06, w: .14, h: s => (s < 0 ? [-.18, 1.42, .46] : [.34, .6, .08]), run: 1 },                      // ハイタッチ
  clap: { c: .04, l: .04, w: .14, h: (s, t, f) => [s * (.05 + j(t * 1.5, f) * .17), 1.02, .42], run: 1 },
  dance: { c: .09, l: .02, w: .17, h: (s, t) => { const k = Math.sin(t * 7.2); return [s * .42 + k * .16, 1.04 + s * k * .3, .26]; }, roll: t => Math.sin(t * 7.2) * .24, run: 1 },   // パンダ：左右にゆれておどる
  roar: { c: .1, l: -.2, w: .25, h: (s, t) => [s * .52, 1.06 + Math.sin(t * 22 + s) * .014, .24], run: 1, up: .38 },     // ライオン：胸をはってほえる
  heart: { c: .04, l: -.02, w: .13, h: (s, t) => [s * .085, .98 + Math.sin(t * 5) * .03, .4], roll: t => Math.sin(t * 3.4) * .14, run: 1 },   // パンダ：胸の前で、両手を合わせてハート
  lift: { c: .06, l: -.08, w: .19, h: (s, t, f) => [s * .2, 1.24 + (f.toss || 0) * .3, .4], run: 1 },                    // 胴上げ：下からささえる
  link: { c: .05, l: .1, w: .15, h: s => [s * .6, .86, .12], hop: 1, run: 1 },                                          // 肩を組む
  slump: { c: .05, l: .4, w: .13, h: (s, t, f) => [s * .27, .42 + Math.sin(t * 1.7 + f.t) * .012, .16], sad: 1 },
  knees: { c: .13, l: .74, w: .2, h: s => [s * .17, .37, .24], sad: 1, run: 1 },
  headhold: { c: .04, l: .1, w: .13, h: s => [s * .3, 1.36, .06], sad: 1, run: 1 },                                     // 頭をかかえる
  bow: { c: .02, l: .86, w: .09, h: s => [s * .2, .42, .22], run: 1 },
  shake: { c: .03, l: .16, w: .12, h: (s, t) => (s < 0 ? [-.06, .78 + Math.sin(t * 11) * .035, .5] : [.33, .55, .08]), run: 1 },   // 握手
};
const JOY = new Set(['cheer', 'arms', 'plane', 'guts', 'five', 'clap', 'dance', 'heart', 'lift', 'link', 'shake']);   // うれしいとき：まゆをゆるめる
/* 1回だけの動き。u は 0〜1、s は使う足・向き（-1 右・1 左）。返すもの：c しゃがむ・l 前かがみ・tw ひねり・tx 前後のたおれ・tz 横のたおれ・lift 体の高さ・feet [右足, 左足]（[x, y, z, つま先の上下]）と重み fw・hands [右手, 左手] と重み hw・sad */
const two = (s, a, b) => (s < 0 ? [a, b] : [b, a]);
const keys = (u, list) => { let i = 0; while (i < list.length - 2 && list[i + 1][0] < u) i++; const a = list[i], b = list[i + 1], k = S(a[0], b[0], u); return a.slice(1).map((v, n) => lerp(v, b[n + 1], k)); };   // [時, 値…] の間をなめらかにつなぐ
export const FLIP = [.355, .8];   // 後ろ宙返りで、足が地面をはなれるとき・着くとき
export const ACTS = {
  kick(u, s, p) {   // u＝.5 でボールに当たる。p は強さ
    const back = hold(u, 0, .3, .34, .5), go = S(.36, .56, u) * (1 - S(.68, 1, u)), z = lerp(.02 - back * .5 * p, .3 + .2 * p, go), y = back * .24 * p + S(.5, .68, u) * (1 - S(.7, 1, u)) * .4 * p;
    return { c: .06 + back * .05, l: .1 - back * .06 * p + go * .1 - S(.55, .7, u) * .22 * p * (1 - S(.75, 1, u)), tw: s * (back * -.35 + go * .45) * p, feet: two(s, [s * .07, Math.max(0, y), z, back * 1 - go * .5], [-s * .13, 0, .02, 0]), fw: hold(u, 0, .12, .8, 1), hands: two(s, [s * .46, .66 + go * .1, .1 - go * .34 * p + back * .3], [-s * .55, .86, .12 + go * .4 * p - back * .3]), hw: hold(u, 0, .2, .75, 1) };
  },
  header: u => ({ c: .02, l: lerp(-.34, .5, S(.36, .54, u)) * (1 - S(.7, 1, u)), feet: [[-.12, .12, -.24, .7], [.12, .1, -.2, .7]], fw: hold(u, .1, .3, .6, .85), hands: [[-.5, .95, .1], [.5, .95, .1]], hw: hold(u, 0, .2, .7, 1) }),
  chest: u => ({ c: .05, l: -.26 * hold(u, 0, .3, .55, 1), hands: [[-.55, .86, -.08], [.55, .86, -.08]], hw: hold(u, 0, .3, .6, 1) }),
  trap: (u, s) => ({ c: .07, l: .04, feet: two(s, [s * .08, .1 * hold(u, 0, .35, .5, .9), .3, -.3], [-s * .13, 0, -.02, 0]), fw: hold(u, 0, .3, .6, 1) }),
  toe: (u, s) => ({ c: .16, l: .1, tw: s * -.2, feet: two(s, [s * .04, .02, .56, -.3], [-s * .16, 0, -.14, .2]), fw: hold(u, 0, .3, .6, 1), hands: [[-.55, .8, .1], [.55, .8, .1]], hw: hold(u, 0, .3, .7, 1) }),   // 足をのばしてボールをつつく
  slide: (u, s) => { const k = hold(u, 0, .16, .72, 1); return { c: .04 + k * .27, l: -.78 * k, tw: s * .2 * k, feet: two(s, [s * .05, .05, .6, -.5], [-s * .2, .03, .2, .2]), fw: k, hands: two(s, [s * .5, .62, .26], [-s * .5, .14, -.34]), hw: k }; },
  tumble: u => { const k = hold(u, 0, .22, .6, .95); return { c: .04 + S(.55, .7, u) * (1 - S(.8, 1, u)) * .16, l: .1 * k, tx: 1.42 * k, lift: -.3 * k, feet: [[-.13, .03, -.03, .5 * k], [.13, .03, -.05, .5 * k]], fw: k * .8, hands: [[-.34, 1.42, .18], [.34, 1.42, .18]], hw: k, sad: k }; },   // つまずいて前へたおれる
  fallback: u => { const k = hold(u, 0, .24, .6, .95); return { c: .05 + k * .24, l: -.5 * k, feet: [[-.18, .1 * k, .42, -.3], [.18, .2 * k, .36, -.3]], fw: k, hands: [[-.44, .16, -.3], [.44, .16, -.3]], hw: k, sad: k }; },   // しりもち
  dive: (u, s, p) => { const k = S(.04, .24, u) * (1 - S(.8, 1, u)), land = S(.42, .56, u); return { c: .02 + S(.76, .86, u) * (1 - S(.92, 1, u)) * .2, l: -.04, tz: -s * 1.34 * k, lift: k * (lerp(p, -.29, land) + Math.sin(clamp(u / .5, 0, 1) * Math.PI) * .12), feet: [[-.12, .05, -.05, .8], [.12, .12, -.12, .8]], fw: k, hands: [[-.15, 1.72, .16], [.15, 1.72, .16]], hw: S(0, .16, u) * (1 - S(.7, .9, u)), reach: .22 }; },   // 横っ飛び。s 1 … 左へ
  leap: u => ({ c: .01, l: -.06, feet: [[-.12, .1, -.2, .8], [.12, .16, .06, .5]], fw: hold(u, .05, .25, .6, .85), hands: [[-.12, 1.74, .2], [.12, 1.74, .2]], hw: hold(u, 0, .2, .7, 1), reach: .22 }),   // 上へとんで手をのばす
  smother: u => { const k = hold(u, 0, .24, .85, 1); return { c: .04 + .2 * k, l: .7 * k, hands: [[-.13, .2, .5], [.13, .2, .5]], hw: k }; },   // しゃがんでつかむ
  throw: u => ({ c: .02, l: lerp(-.26, .34, S(.3, .55, u)) * (1 - S(.75, 1, u)), hands: [[-.16, lerp(1.62, 1.3, S(.3, .6, u)), lerp(-.16, .5, S(.3, .55, u))], [.16, lerp(1.62, 1.3, S(.3, .6, u)), lerp(-.16, .5, S(.3, .55, u))]], hw: 1 - S(.75, 1, u) }),
  kneeslide: u => { const k = hold(u, 0, .12, .84, 1); return { c: .03 + k * .2, l: -.22 * k, feet: [[-.15, .02, -.3, 1.3], [.15, .02, -.3, 1.3]], fw: k, hands: [[-.6, 1.3, .06], [.6, 1.3, .06]], hw: k, up: .3 * k }; },   // ひざですべる
  flip: u => {   // 後ろ宙返り：うでを上げる → しゃがんで うでを後ろへ引く → うでをふり上げながら地面をける（つま先まで のびきる）→ ひざをかかえて回る → ひざを曲げて着地 → 立つ
    const x = clamp((u - FLIP[0]) / (FLIP[1] - FLIP[0]), 0, 1), [c, l, up] = keys(u, [[0, .03, .04, 0], [.1, -.02, -.08, .1], [.24, .235, .6, 0], [.285, .225, .48, .05], [.352, -.045, -.26, .3], [.42, -.01, -.2, .3], [.52, .03, .6, -.1], [.66, .03, .56, -.1], [.76, .02, .1, 0], [.8, .05, .2, 0], [.86, .2, .56, .1], [.9, .185, .48, .1], [1, .03, -.06, 0]]);
    const [hx, hy, hz] = keys(u, [[0, .34, .6, .1], [.1, .3, 1.3, .3], [.17, .37, .85, .4], [.25, .38, .5, -.32], [.28, .38, .5, -.3], [.315, .36, .72, .3], [.355, .27, 1.34, .3], [.43, .27, 1.34, .24], [.52, .17, .56, .34], [.66, .17, .56, .34], [.75, .46, 1, .22], [.83, .45, .86, .36], [.9, .42, .74, .34], [1, .5, 1.32, .06]]);
    const [fx, fy, fz, fr] = keys(u, [[.25, .13, 0, 0, 0], [.3, .13, .004, 0, .06], [.352, .12, .068, -.01, .7], [.42, .1, .06, -.08, .95], [.52, .1, .34, .2, .25], [.66, .1, .34, .2, .25], [.76, .12, .02, .08, -.06], [.8, .13, 0, .05, 0]]);
    return { c, l, up, piv: .68, hz: -.09 * hold(u, .1, .24, .28, .35) - .07 * hold(u, .8, .86, .9, 1), tx: -TAU * (.24 * x + .76 * S(.08, .86, x)), lift: 2.5 * x * (1 - x), feet: [[-fx, fy, fz, fr], [fx, fy, fz, fr]], fw: hold(u, .22, .25, .8, .9), hands: [[-hx, hy, hz], [hx, hy, hz]], hw: hold(u, 0, .06, .97, 1) };
  },
  punchair: u => ({ c: .02, l: -.08, tw: -.3, feet: [[-.12, .1, -.22, .8], [.12, .3, .1, .3]], fw: hold(u, .08, .25, .6, .85), hands: [[-.16, 1.72, .16], [.42, .74, .2]], hw: hold(u, 0, .18, .8, 1) }),   // とび上がってこぶしをつき上げる
  lying: () => ({ c: 0, tx: -1.5, lift: 0, feet: [[-.2, .04, .05, .3], [.2, .04, -.02, .3]], fw: 1, hands: [[-.62, 1.2, .1], [.62, 1.2, .1]], hw: 1 }),   // 胴上げされている人
};
/* 1コマ。c：{ pose, act: { name, u, s, p }, vx, vz（足もとから見た速さ m/秒）, y, look [横, 縦], ball（手で持つボールの位置。足もとから見た点） } */
export function pose(f, c, t, dt) {
  const P = POSES[c.pose] || POSES.stand, n = f.now, sp = Math.hypot(c.vx, c.vz), run = clamp((sp - .5) / 2.4, 0, 1), air = clamp(c.y / .22, 0, 1), hop = P.hop && !c.y ? j(t, f) : 0, A = c.act ? ACTS[c.act.name](c.act.u, c.act.s || -1, c.act.p ?? 1) : null, k2 = A ? 60 : 13;
  f.vx = lerp(f.vx, c.vx, 1 - Math.exp(-dt * 9)); f.vz = lerp(f.vz, c.vz, 1 - Math.exp(-dt * 9)); const ax = clamp((c.vx - f.vx) * .05, -.2, .2), az = clamp((c.vz - f.vz) * .05, -.24, .24);
  glide(f, 'crouch', A && A.c != null ? A.c : air ? .01 : P.c * (1 - run * .3) + run * .03 + (P.hop ? (1 - hop) * .05 : 0), A ? 34 : 15, dt);
  glide(f, 'lean', A && A.l != null ? A.l : P.l * (1 - run * .3) + clamp(f.vz, -3, 7) * .042 + az, A ? 34 : 12, dt); glide(f, 'roll', A ? 0 : -clamp(f.vx, -4, 4) * .035 - ax + (P.roll ? P.roll(t + (f.sync ?? f.t)) : 0), 11, dt); glide(f, 'twist', A && A.tw != null ? A.tw : 0, A ? 34 : 12, dt);
  glide(f, 'wide', P.w, 11, dt); const sad = Math.max(P.sad || 0, c.sad ? 1 : 0, A && A.sad || 0); glide(f, 'sad', sad, 6, dt); glide(f, 'tuck', A ? 0 : air, 16, dt); n.tx = A && A.tx != null ? A.tx : lerp(n.tx, 0, Math.min(1, dt * k2)); n.tz = A && A.tz != null ? A.tz : lerp(n.tz, 0, Math.min(1, dt * k2)); n.lift = A && A.lift != null ? A.lift : lerp(n.lift, 0, Math.min(1, dt * k2)); if (Math.abs(n.tx) > Math.PI && !A) n.tx = 0;
  const L = clamp(.2 + sp * .125, .2, .72); f.ph += (sp * dt) / (L * 2); if (sp < .12) f.ph += (Math.round(f.ph * 2) / 2 - f.ph) * Math.min(1, dt * 8);
  const amp = clamp(sp / .5, 0, 1), ux = sp > .05 ? c.vx / sp : 0, uz = sp > .05 ? c.vz / sp : 1, bob = Math.abs(Math.sin(f.ph * TAU)) * .035 * run;
  f.root.position.y = c.y; f.tilt.rotation.set(n.tx, 0, n.tz); f.tilt.position.copy(_pv.set(0, A && A.piv || .5, 0)).sub(_pv.applyEuler(f.tilt.rotation)); f.tilt.position.y += n.lift;
  f.hip.position.set(0, STAND - n.crouch + bob + hop * .24, A && A.hz || 0); f.hip.rotation.set(n.lean * .3, Math.sin(f.ph * TAU) * .1 * run, n.roll * .5);
  f.torso.rotation.set(n.lean * .7, n.twist + Math.sin(f.ph * TAU) * -.16 * run, n.roll * .5 + (c.pose === 'stand' ? Math.sin(t * 1.3 + f.t) * .012 : 0));
  f.look[0] += (clamp(c.look[0], -1.05, 1.05) - f.look[0]) * Math.min(1, dt * 8); f.look[1] += (clamp(c.look[1], -.62, .5) - f.look[1]) * Math.min(1, dt * 8); f.up += (((A && A.up) || P.up || 0) - f.up) * Math.min(1, dt * 8);
  f.head.rotation.set(-n.lean * .85 * (1 - n.sad * .8) + f.look[1] * (1 - n.sad) + n.sad * .24 - f.up, (f.look[0] - n.twist * .8) * (1 - n.sad * .7), -n.roll * .5); f.joy += ((JOY.has(c.pose) && !sad ? 1 : 0) - f.joy) * Math.min(1, dt * 7); f.brows.forEach(b => { const g = b.userData.sgn; b.rotation.z = g * (.38 - .72 * n.sad - .3 * f.joy); });
  blinkStep(f, t * 1000); f.eyes.scale.setScalar(f.eyes.visible ? 1 : .001); f.lids.scale.setScalar(f.eyes.visible ? .001 : 1);
  f.hip.updateMatrix(); f.torso.updateMatrix(); _m.copy(f.hip.matrix).invert(); const fw = A && A.feet ? A.fw : 0;
  f.legs.forEach((l, i) => {
    let u = f.ph + i * .5; u -= Math.floor(u); let off, up = 0;
    if (u < .5) off = L * (.5 - u * 2); else { const q = (u - .5) * 2, e = q * q * (3 - 2 * q); off = L * (e - .5); up = Math.sin(q * Math.PI) * (.05 + run * .2); }
    const stag = (1 - amp) * (i ? .06 : -.05), tk = n.tuck, F = fw ? A.feet[i] : null; let x = lerp(l.s * n.wide + ux * off * amp, l.s * .11, tk), y = up * amp + hop * .24 + tk * (i ? .1 : .02), z = lerp(uz * off * amp + stag, i ? .1 : -.16, tk), r = up * amp * (uz > -.2 ? 2.4 : -1) + tk * (i ? .35 : .75) + hop * .5;
    if (F) { x = lerp(x, F[0], fw); y = lerp(y, F[1], fw); z = lerp(z, F[2], fw); r = lerp(r, F[3], fw); }
    l.foot.position.set(x, y, z); l.foot.rotation.set(r, l.s * (.18 + n.wide * .7) * (1 - run), 0); _t.set(x, y + ANKLE, z - .015).applyMatrix4(_m); ik(l, THIGH, SHIN, _t, _pole.set(l.s * .35, .4, 1));
    const reach = _t.distanceTo(l.up.position) - (THIGH + SHIN); if (reach > .004) { _t.sub(l.up.position).setLength(THIGH + SHIN).add(l.up.position).applyMatrix4(f.hip.matrix); l.foot.position.set(_t.x, _t.y - ANKLE, _t.z + .015); }   // 足が体からはなれないように
  });
  _m.premultiply(_m2.copy(f.torso.matrix).invert()); const hw = A && A.hands ? A.hw : 0;
  f.arms.forEach((a, i) => {
    const s = a.s, B = c.ball, sw = Math.sin(f.ph * TAU) * (i ? -1 : 1); let k = A ? 26 : 14; _h.set(...P.h(s, t + (f.sync || 0), f)); if (hop) _h.y += hop * .24;
    if (run > 0 && !P.run) _h.lerp(_t.set(s * .33, .7 + Math.max(0, sw) * .22, sw * .38), run * (c.pose === 'dribble' ? .6 : 1));
    if (hw) _h.lerp(_t.set(...A.hands[i]), hw); if (B) { _h.set(B.x + s * .17, B.y - .02, B.z - .03); k = 34; }
    a.at.lerp(_h, 1 - Math.exp(-dt * k)); _t.copy(a.at).applyMatrix4(_m);
    const raise = S(-.12, .34, _t.y - SHO[1]); a.up.position.set(s * (SHO[0] + .004 * raise), SHO[1] + .05 * raise, 0);   // 腕を上げると、肩も上がる
    const L0 = UP + FORE, most = B ? 1.3 : 1 + ((A && A.reach) || 0) * hw, far = _t.distanceTo(a.up.position), ex = clamp(far * 1.02, L0, L0 * most) / L0, lim = L0 * ex * (most > 1.01 ? .995 : .965); if (far > lim) _t.sub(a.up.position).multiplyScalar(lim / far).add(a.up.position);
    if (!B) for (let q = 0; q < 4; q++) { _hc.copy(_t).sub(f.head.position); const d = _hc.length(), R = f.team ? .43 : .4; if (d >= R) break; _hc.x += s * .02; _t.copy(f.head.position).addScaledVector(_hc.normalize(), R); const e = _t.distanceTo(a.up.position); if (e > lim) _t.sub(a.up.position).multiplyScalar(lim / e).add(a.up.position); }   // 手が頭にめりこまないよう、頭の外へよける
      // 届かない所へは、向きだけ合わせる（のびるのは、とびつくときに少しだけ）
    a.low.position.y = a.mid.position.y = -UP * ex; a.low.scale.y = ex; a.hand.scale.y = HAND / ex; ikArm(a, UP * ex, FORE * ex, _t, _pole.set(s * .8, -.75, -.3));
    const open = clamp((a.at.y - .68) / .16, 0, 1); if (B) _t.set(B.x, B.y, B.z).sub(a.at); else _t.set(-s * (1 - open), 0, open + .05);
    _q.copy(f.hip.quaternion).multiply(f.torso.quaternion).multiply(a.up.quaternion).multiply(a.low.quaternion).invert(); _t.applyQuaternion(_q); if (_t.x * _t.x + _t.z * _t.z > .0006) { const d = Math.atan2(_t.x, _t.z) - a.hand.rotation.y; a.hand.rotation.y += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt * 16)); }
  });
}
