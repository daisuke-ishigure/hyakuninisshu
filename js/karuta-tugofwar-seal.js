/* 百人一首 かるた海上綱引きのあざらし。
   頭・胴・前足・尾を「なめらかにつないだ1つの形」として式で書き、その表面を1枚の網目にする（つなぎ目が出ない）。
   中に骨を入れて、首・前足・尾だけを動かす。鼻先が +x、上が +y。 */
import * as THREE from 'three';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ss = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); }, v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* 形の式（負が中・正が外） */
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const egg = (x, y, z, a, b, c) => { const p = Math.hypot(x / a, y / b, z / c), q = Math.hypot(x / (a * a), y / (b * b), z / (c * c)); return q < 1e-6 ? -Math.min(a, b, c) : p * (p - 1) / q; };
const turn = (x, z, a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c + z * s, z * c - x * s]; };
export function shape(x, y, z) {
  const w = Math.abs(z);
  let d = egg(x + .1, y + .01, z, .36, .235, .265);                 // まるい胴
  d = smin(d, egg(x - .13, y - .06, z, .22, .22, .215), .2);        // 胸
  d = smin(d, egg(x - .27, y - .225, z, .215, .2, .215), .16);      // 大きな頭
  d = smin(d, egg(x + .43, y + .05, z, .2, .115, .125), .2);        // 腰
  d = smin(d, egg(x - .455, y - .175, w - .036, .062, .05, .056), .07);   // ふっくらした口もと
  { const [a, b] = turn(x - .17, w - .275, -.55); d = smin(d, egg(a, y + .125 + b * .25, b, .085, .038, .15), .07); }   // 前足
  { const [a, b] = turn(x + .66, w - .06, .5); d = smin(d, egg(a, y + .055, b, .14, .036, .064), .07); }                 // 尾
  return d;
}

/* 式の表面を網目にする（1つの升目に点を1つ置き、となりどうしをつなぐ） */
function skinOf(f, lo, hi, s) {
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / s) + 1), [nx, ny, nz] = n, V = new Float32Array(nx * ny * nz), at = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[at(i, j, k)] = f(lo[0] + i * s, lo[1] + j * s, lo[2] + k * s);
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], ix = [], E = [];
  for (let c = 0; c < 8; c++) for (const b of [1, 2, 4]) if (!(c & b)) E.push([c, c | b]);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let x = 0, y = 0, z = 0, m = 0; const val = c => V[at(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2))];
    for (const [a, b] of E) { const p = val(a), q = val(b); if ((p < 0) === (q < 0)) continue; const t = p / (p - q); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; m++; }
    if (m) { id[at(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + x / m) * s, lo[1] + (j + y / m) * s, lo[2] + (k + z / m) * s); }
  }
  const D = [1, nx, nx * ny];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const p = at(i, j, k); for (let a = 0; a < 3; a++) { const q = V[p] < 0; if (q === (V[p + D[a]] < 0)) continue; const u = D[(a + 1) % 3], v = D[(a + 2) % 3], A = id[p - u - v], B = id[p - v], C = id[p], F = id[p - u]; if (q) ix.push(A, B, C, A, C, F); else ix.push(A, C, B, A, F, C); } }
  const nor = new Float32Array(pos.length), e = .004;
  for (let i = 0; i < pos.length; i += 3) {
    let [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]], g; for (let r = 0; r < 3; r++) { g = v3(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)); const l = g.length() / (2 * e) || 1, d = f(x, y, z) / l; g.normalize(); if (r < 2) { x -= g.x * d * .9; y -= g.y * d * .9; z -= g.z * d * .9; } }
    pos[i] = x; pos[i + 1] = y; pos[i + 2] = z; nor[i] = g.x; nor[i + 1] = g.y; nor[i + 2] = g.z;
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setIndex(ix); return geo;
}

const BONES = [[0, 0, 0], [.16, .12, 0], [.15, -.1, .17], [.15, -.1, -.17], [-.42, -.04, 0]];   // 胴・首・前足2つ・尾
let GEO = null;
function geometry() {
  if (GEO) return GEO; GEO = skinOf(shape, [-.88, -.32, -.52], [.6, .5, .52], .0235);
  const P = GEO.attributes.position, n = P.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), col = new Float32Array(n * 3), back = new THREE.Color(0x93a6ba), pale = new THREE.Color(0xf8f5ee), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), w = Math.abs(z), f = ss(.17, .29, w) * ss(.03, -.05, y) * ss(-.12, .02, x), h = ss(.08, .34, x + (y - .05) * .5) * (1 - f) * ss(-.12, .06, y), t = ss(-.34, -.62, x);
    si.set([0, 1, z > 0 ? 2 : 3, 4], i * 4); sw.set([Math.max(0, 1 - f - h - t), h, f, t], i * 4);
    const face = ss(.3, .4, x) * ss(.36, .26, y), belly = ss(.09, -.12, y); c.copy(back).lerp(pale, clamp(Math.max(face, belly * (1 - f * .6)), 0, 1)); col.set([c.r, c.g, c.b], i * 3);   // 背は うすい灰色、顔とおなかは白
  }
  GEO.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); GEO.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); GEO.setAttribute('color', new THREE.BufferAttribute(col, 3)); return GEO;
}

const ball = new THREE.SphereGeometry(1, 20, 14);
export function makeSeal() {
  const g = new THREE.Group(), bones = BONES.map(([x, y, z], i) => { const b = new THREE.Bone(); b.position.set(x, y, z); if (i) b.userData.rest = b.position.clone(); return b; }); bones.slice(1).forEach(b => bones[0].add(b));
  const skin = new THREE.SkinnedMesh(geometry(), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .5, clearcoat: .35, clearcoatRoughness: .4 })); skin.add(bones[0]); skin.updateMatrixWorld(true); skin.bind(new THREE.Skeleton(bones)); skin.frustumCulled = false; skin.castShadow = true; g.add(skin);
  // 顔：大きな黒い目・小さな鼻・にっこりした口・ほっぺ・ひげ（首の骨につける）
  const head = bones[1], O = BONES[1], std = (color, roughness = .5) => new THREE.MeshStandardMaterial({ color, roughness }), black = new THREE.MeshPhysicalMaterial({ color: 0x101114, roughness: .12, clearcoat: 1 }), white = new THREE.MeshBasicMaterial({ color: 0xffffff }), pink = std(0xf6a9a6, .8), line = std(0x4a4550, .7);
  // 顔の部品は、体の表面にのせる（中心から向きを決めて、表面をさがす）
  const on = (dx, dy, dz, from = [.27, .215, 0]) => { const d = v3(dx, dy, dz).normalize(); let r = 0; for (let i = 0; i < 60; i++) { const s = shape(from[0] + d.x * r, from[1] + d.y * r, from[2] + d.z * r); if (s > -.0005) break; r += Math.max(.002, -s * .7); } return v3(from[0] + d.x * r, from[1] + d.y * r, from[2] + d.z * r); };
  const put = (mat, p, sx, sy, sz, sink = 0) => { const e = .004, n = v3(shape(p.x + e, p.y, p.z) - shape(p.x - e, p.y, p.z), shape(p.x, p.y + e, p.z) - shape(p.x, p.y - e, p.z), shape(p.x, p.y, p.z + e) - shape(p.x, p.y, p.z - e)).normalize(), m = new THREE.Mesh(ball, mat); m.scale.set(sx, sy, sz); m.quaternion.setFromUnitVectors(v3(0, 0, 1), n); m.position.copy(p).addScaledVector(n, -sink); m.position.x -= O[0]; m.position.y -= O[1]; head.add(m); return m; };
  [-1, 1].forEach(s => {
    put(black, on(.78, .16, s * .56), .043, .047, .02, .004); put(white, on(.8, .27, s * .5), .0125, .0125, .008, -.014); put(white, on(.83, .1, s * .57), .006, .006, .005, -.014);
    put(pink, on(.72, -.17, s * .72), .03, .021, .005, .001); put(line, on(.72, .52, s * .4), .014, .008, .004, .001);
    const c = on(.9, -.2, s * .3); for (let k = 0; k < 3; k++) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.0018, .003, .13, 5), white); w.geometry.translate(0, .065, 0); w.quaternion.setFromUnitVectors(v3(0, 1, 0), v3(.18, (1 - k) * .28 - .06, s).normalize()); w.position.set(c.x - O[0], c.y - O[1] + (1 - k) * .013, c.z); head.add(w); }
  });
  put(black, on(1, -.02, 0, [.4, .2, 0]), .025, .018, .014, .002);
  { const p = on(1, -.32, 0, [.4, .19, 0]); [-1, 1].forEach(s => { const m = new THREE.Mesh(new THREE.TorusGeometry(.021, .0035, 6, 12, Math.PI), line); m.rotation.set(0, Math.PI / 2, 0); m.rotation.z = Math.PI; m.rotation.order = 'YXZ'; m.position.set(p.x - O[0] + .001, p.y - O[1] + .004, s * .021); head.add(m); }); }
  g.rotation.order = 'YXZ'; g.visible = false; return { g, skin, head, flip: [bones[2], bones[3]], tail: bones[4] };
}
