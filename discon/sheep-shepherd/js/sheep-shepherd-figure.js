/* 百人一首 シープ・シェパードの動物たち：羊（まとめて描く InstancedMesh）・牧羊犬（茶と白のボーダーコリー）・羊飼い（パンダ・ライオン）。
   羊飼いの顔と体は js/karuta-dragonboat-figure.js をそのまま使い（そのファイルは変えない）、服の色と麦わら帽子・つえだけを足す。
   座標：前が +z、床が y=0。動きの計算は js/sheep-shepherd-core.js、ここは見た目だけ。 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { figure as base, mats, makeMats, poseReset, poseCheer, browSad, blinkStep, HIP } from './karuta-dragonboat-figure.js?20261223-11';

const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const col = c => new THREE.Color(c);
/* 形に1色（または場所ごとの色）をつける。いくつもの部品を1つの形にまとめるため、色は頂点に持たせる */
export function tint(g, c) {
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const p = g.attributes.position, a = new Float32Array(p.count * 3), one = typeof c === 'function' ? null : col(c);
  for (let i = 0; i < p.count; i++) { const k = one || c(p.getX(i), p.getY(i), p.getZ(i)); a[i * 3] = k.r; a[i * 3 + 1] = k.g; a[i * 3 + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
export const ball = (x, y, z, rx, ry = rx, rz = rx, w = 14, h = 10) => { const g = new THREE.SphereGeometry(1, w, h); g.scale(rx, ry, rz); g.translate(x, y, z); return g; };
/* もこもこの形：たくさんの丸をくっつけたような、つなぎ目のない1つの面 */
export function puff(detail, rx, ry, rz, n, amp, size, seed = 0) {
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const c = []; for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996 + seed; c.push([Math.cos(a) * r, y, Math.sin(a) * r, .85 + .3 * ((i * 7 + 3) % 5) / 4]); }
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let m = 0; for (const q of c) { const d = Math.acos(clamp(x * q[0] + y * q[1] + z * q[2], -1, 1)) / (size * q[3]); if (d < 1) m = Math.max(m, Math.sqrt(1 - d * d) * q[3]); } const r = 1 + amp * m; p.setXYZ(i, x * r * rx, y * r * ry, z * r * rz); }
  g.computeVertexNormals(); return g;
}

/* ── 羊 ── */
const WOOL = col(0xfffaf0), WOOL2 = col(0xe9dccb), SKIN = 0xf0c9a4, DARK = 0x4a3830;
function sheepHead(closed) {
  const L = [], add = (g, c) => L.push(tint(g, c)), eye = (s) => {
    const x = s * .08, y = .035, z = .172;
    if (closed) { const t = new THREE.TorusGeometry(.036, .0085, 6, 12, Math.PI * .8); t.rotateZ(Math.PI * 1.1); t.rotateY(s * .42); t.translate(x, y + .012, z + .012); add(t, 0x2a1a14); return; }
    const put = (g, c) => { g.rotateY(s * .42); g.translate(x, y, z); add(g, c); }; put(ball(0, 0, -.006, .041, .049, .02), 0xffffff); put(ball(0, -.002, .003, .035, .042, .017), 0x3a2318); put(ball(-s * .008, .014, .016, .012, .014, .007), 0xffffff); put(ball(s * .012, -.017, .016, .006, .007, .004), 0xffffff);
  };
  add(ball(0, 0, .03, .155, .165, .175, 22, 16), SKIN); add(ball(0, -.065, .15, .098, .078, .09, 18, 12), 0xf9dfc4);
  add(ball(0, -.035, .236, .032, .02, .014), 0x8a5548); [-1, 1].forEach(s => { eye(s); add(ball(s * .125, -.05, .135, .032, .02, .014), 0xf3a08e); });
  const m = new THREE.TorusGeometry(.024, .0055, 5, 10, Math.PI * .8); m.rotateZ(Math.PI * 1.1); m.translate(0, -.075, .238); add(m, 0x7a4a3c);
  [-1, 1].forEach(s => { const e = ball(0, 0, 0, .1, .046, .03); e.rotateZ(-s * .28); e.translate(s * .215, .035, -.005); add(e, SKIN); const i = ball(0, 0, 0, .072, .029, .014); i.rotateZ(-s * .28); i.translate(s * .218, .034, .02); add(i, 0xf2a9a0); });
  const cap = puff(6, .15, .1, .13, 16, .22, .55, 1).toNonIndexed(); cap.translate(0, .15, -.005); add(cap, (x, y) => WOOL2.clone().lerp(WOOL, clamp((y - .06) / .12, 0, 1)));
  return mergeGeometries(L);
}
export function makeFlock(n) {
  const root = new THREE.Group(), wool = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .95, sheen: .5, sheenColor: 0xffffff, sheenRoughness: .6 }), skin = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .5, clearcoat: .25, clearcoatRoughness: .4 });
  const body = tint(puff(9, .335, .325, .45, 62, .13, .34), (x, y) => WOOL2.clone().lerp(WOOL, clamp((y + .26) / .42, 0, 1)));   // 下のほうは少し暗く
  { const t = puff(4, .075, .085, .075, 8, .2, .7).toNonIndexed(); t.translate(0, .04, -.52); const g = mergeGeometries([body, tint(t, WOOL)]); body.copy(g); }
  // 太もものほうは毛、その下は細い足とひづめ
  const legG = (() => { const p = new THREE.SplineCurve([[0, .05], [.075, .03], [.078, -.06], [.05, -.14], [.043, -.27], [.052, -.3], [.056, -.345], [0, -.35]].map(q => new THREE.Vector2(...q))).getPoints(20); p.forEach(v => { v.x = Math.max(0, v.x); }); p.reverse(); return tint(new THREE.LatheGeometry(p, 12), (x, y) => col(y > -.09 ? 0xefe3d2 : y > -.295 ? SKIN : DARK)); })();
  const mk = (g, m, k) => { const q = new THREE.InstancedMesh(g, m, k); q.castShadow = true; q.receiveShadow = true; q.frustumCulled = false; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(q); return q; };
  const B = mk(body, wool, n), H = mk(sheepHead(false), skin, n), Z = mk(sheepHead(true), skin, n), L = mk(legG, skin, n * 4);
  const tone = [0xffffff, 0xfff6e8, 0xf6efe6, 0xfffdf8, 0xf3e6d6]; for (let i = 0; i < n; i++) B.setColorAt(i, col(tone[i % tone.length]));
  const st = Array.from({ length: n }, (_, i) => ({ down: 0, yaw: 0, pit: 0, rest: 0, chew: i * 1.3, blink: 1 + i * .37 % 3, roll: 0, g: 0 }));
  const M = new THREE.Matrix4(), W = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), one = new THREE.Vector3(), O = new THREE.Matrix4().makeScale(0, 0, 0), local = new THREE.Matrix4();
  const set = (x, y, z, rx, ry, rz, s = 1) => local.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one.setScalar(s));
  const HP = [[-.17, .23, 0], [.17, .23, .5], [-.17, -.25, .5], [.17, -.25, 0]];   // 足：左前・右前・左後ろ・右後ろと、歩くときのずれ
  function update(sheep, ground, t, dt) {
    sheep.forEach((s, i) => {
      const a = st[i], k = r => 1 - Math.exp(-dt / r), rest = s.act === 'rest' && s.v < .05 && s.fear < .06 ? 1 : 0, graze = s.act === 'graze' && s.v < .15 && s.fear < .05 ? 1 : 0;
      a.rest += (rest - a.rest) * k(.35); a.down += (graze - a.down) * k(.28); a.chew += dt * 7;
      const face = s.lookX == null || graze ? 0 : clamp(Math.atan2(Math.sin(s.lookX - s.h), Math.cos(s.lookX - s.h)), -.95, .95) * (s.v < .3 ? 1 : .45); a.yaw += (face - a.yaw) * k(.16); a.roll += (clamp(-s.w * s.v * .035, -.16, .16) - a.roll) * k(.12);
      const run = smooth((s.v - 1.9) / 1.6), go = clamp(s.v / 1.1, 0, 1), ph = s.phase * TAU, hop = s.hop > 0 ? Math.sin(s.hop * Math.PI) * .34 : 0;
      const bob = go * lerp(Math.abs(Math.sin(ph)) * .025, Math.max(0, Math.sin(ph)) * .13, run), pit = run * Math.cos(ph) * .15 * go, sway = (1 - run) * go * Math.sin(ph) * .05;
      const y = ground(s.x, s.z) + hop; W.compose(p.set(s.x, y, s.z), q.setFromEuler(e.set(0, s.h, 0)), one.setScalar(s.size));
      const by = .6 + bob - a.rest * .27 + Math.sin(t * 2 + i) * .004;
      set(0, by, 0, pit + a.down * .06, 0, sway + a.roll, 1); M.multiplyMatrices(W, local); B.setMatrixAt(i, M);
      const nod = a.down, hx = nod * .95 + (nod > .5 ? Math.sin(a.chew) * .05 : 0) + pit * .6 - (s.panic > 0 ? .22 : 0) + a.rest * .1, hy = by + .2 - nod * .33 - a.rest * .04 + Math.sin(ph * 2) * .012 * go;
      set(Math.sin(a.yaw) * .05, hy, .46 + nod * .1 - Math.abs(a.yaw) * .03, hx, a.yaw, sway * .6 + Math.sin(t * .9 + i * 2) * .03, 1.18); M.multiplyMatrices(W, local);
      a.blink -= dt; const shut = a.rest > .6 || a.blink < .12; if (a.blink < 0) a.blink = 1.8 + (i * 1.7 + t) % 3; H.setMatrixAt(i, shut ? O : M); Z.setMatrixAt(i, shut ? M : O);
      HP.forEach(([x, z, o], j) => {   // 歩く：対角の足がそろう。走る：前足と後ろ足がそろう
        const f = lerp(o, z > 0 ? .06 * (x > 0) : .5 + .06 * (x > 0), run), w = Math.sin(ph + f * TAU), lift = Math.max(0, Math.cos(ph + f * TAU)) * .05 * go;
        set(x, .37 + bob * .8 + lift - a.rest * .14, z, -w * lerp(.5, .85, run) * go + (hop ? (z > 0 ? -.5 : .5) * hop * 2 : 0) + a.rest * (z > 0 ? -1.35 : 1.35), 0, 0, 1); M.multiplyMatrices(W, local); L.setMatrixAt(i * 4 + j, M);
      });
    });
    [B, H, Z, L].forEach(m => { m.instanceMatrix.needsUpdate = true; });
  }
  return { root, update, dispose() { [B, H, Z, L].forEach(m => { m.geometry.dispose(); m.dispose(); }); wool.dispose(); skin.dispose(); } };
}

/* ── 牧羊犬 ── */
const BROWN = col(0x9a4f22), BROWN2 = col(0x6e3414), WHITE = col(0xfffaf2), CREAM = col(0xf1dfc8), DOG = [BROWN, BROWN2, WHITE];
/* 輪切りをつないだ、なめらかな形。rings: [z, 高さ, 横の半径, 縦の半径]。w(z) を渡すと骨の重みもつける */
function loft(rings, paint, seg = 24, steps = 34) {
  const cv = new THREE.CatmullRomCurve3(rings.map(r => new THREE.Vector3(r[0], r[1], 0)), false, 'centripetal'), cr = new THREE.CatmullRomCurve3(rings.map(r => new THREE.Vector3(r[2], r[3], 0)), false, 'centripetal');
  const pos = [], idx = []; for (let i = 0; i <= steps; i++) { const t = i / steps, c = cv.getPoint(t), r = cr.getPoint(t), end = i === 0 || i === steps ? 0 : 1; for (let j = 0; j < seg; j++) { const a = j / seg * TAU; pos.push(Math.cos(a) * Math.max(0, r.x) * end, c.y + Math.sin(a) * Math.max(0, r.y) * end, c.x); } }
  for (let i = 0; i < steps; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(rings[0][0] < rings[rings.length - 1][0] ? idx : idx.reverse()); g.computeVertexNormals();
  const p = g.attributes.position, k = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const c = paint(p.getX(i), p.getY(i), p.getZ(i)); k[i * 3] = c.r; k[i * 3 + 1] = c.g; k[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(k, 3)); return g;
}
const mixc = (a, b, t) => a.clone().lerp(b, smooth(t));
/* wolf = true はオオカミ：灰色で、耳がぴんと立ち、バンダナなし。こわすぎない顔（目は金色） */
export function makeDog(wolf = false) {
  const BROWN = wolf ? col(0x6d7684) : DOG[0], BROWN2 = wolf ? col(0x464e5c) : DOG[1], WHITE = wolf ? col(0xd9dde2) : DOG[2];
  const fur = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .62, sheen: .4, sheenColor: 0xffe2c8, sheenRoughness: .5 }), gloss = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .18, clearcoat: 1, clearcoatRoughness: .1 }), cloth = new THREE.MeshPhysicalMaterial({ color: 0x1f9e94, roughness: .7, sheen: .3, sheenColor: 0xffffff, side: THREE.DoubleSide });
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), jaw = new THREE.Group(); root.add(body);
  const mesh = (p, g, m) => { const q = new THREE.Mesh(g, m); q.castShadow = true; p.add(q); return q; };
  // 胴：胸は深く、おなかは細く。背中は茶、首まわりと胸・おなかは白
  mesh(body, loft([[-.47, .02, 0, 0], [-.44, .02, .09, .1], [-.34, .01, .152, .165], [-.15, .0, .148, .155], [.05, -.015, .165, .19], [.2, -.005, .172, .2], [.32, .07, .145, .165], [.42, .17, .11, .125], [.5, .24, .07, .08], [.53, .26, 0, 0]],
    (x, y, z) => { const neck = 1 - Math.abs(z - .33) / .13, belly = (-.055 - y + Math.max(0, z - .1) * .3) / .06; return mixc(mixc(BROWN, BROWN2, (y - .08) / .1), WHITE, Math.max(neck * 2.2, belly)); }), fur);
  // 首のバンダナ
  { const t = new THREE.TorusGeometry(.136, .021, 10, 30); t.rotateX(-.95); t.translate(0, .1, .345); if (!wolf) mesh(body, t, cloth); const s = new THREE.Shape(); s.moveTo(-.1, 0); s.quadraticCurveTo(0, .025, .1, 0); s.lineTo(0, -.15); const b = new THREE.ShapeGeometry(s, 6); b.rotateX(-.3); b.translate(0, .005, .447); if (!wolf) mesh(body, b, cloth); }
  // 頭
  head.position.set(0, .27, .46); body.add(head);
  mesh(head, loft([[-.15, .03, 0, 0], [-.135, .03, .08, .08], [-.05, .04, .148, .142], [.045, .03, .148, .138], [.115, .002, .108, .098], [.175, -.022, .072, .062], [.24, -.03, .056, .05], [.272, -.03, .032, .032], [.282, -.03, 0, 0]],
    (x, y, z) => { const blaze = 1.25 - Math.abs(x) / (.026 + Math.max(0, z - .02) * .32), muz = (z - .135) / .03, low = (-.055 - y) / .03; return mixc(mixc(BROWN, BROWN2, (y - .1) / .06), WHITE, Math.max(y > -.02 || z > .1 ? blaze : 0, muz, z > -.02 ? low : 0)); }, 26, 34), fur);
  const eyes = new THREE.Group(), lids = new THREE.Group(); head.add(eyes, lids); lids.visible = false;
  const eg = [], lg = []; [-1, 1].forEach(s => {
    const turn = g => { g.rotateX(-.1); g.rotateY(s * .52); g.translate(s * .082, .062, .096); return g; };
    eg.push(tint(turn(ball(0, 0, 0, .036, .042, .02)), 0xffffff), tint(turn(ball(0, -.001, .009, .0305, .037, .017)), wolf ? 0xe0a21c : 0x5a2f12), tint(turn(ball(0, 0, .018, .018, .022, .011)), 0x140a06), tint(turn(ball(-s * .006, .013, .026, .0105, .012, .005)), 0xffffff));
    const l = new THREE.TorusGeometry(.031, .0065, 6, 12, Math.PI * .8); l.rotateZ(Math.PI * 1.1); lg.push(tint(turn(l.translate(0, .012, .014)), 0x2a1408));
  }); mesh(eyes, mergeGeometries(eg), gloss).castShadow = false; mesh(lids, mergeGeometries(lg), gloss);
  mesh(head, mergeGeometries([tint(ball(0, -.012, .276, .03, .023, .02), 0x1a1210)]), gloss);
  jaw.position.set(0, -.062, .12); head.add(jaw); mesh(jaw, mergeGeometries([tint(ball(0, -.008, .05, .05, .02, .085), 0xfffaf2), tint(ball(0, .006, .055, .036, .008, .072), 0x9c3f45)]), fur); const tongue = mesh(jaw, tint(ball(0, .012, .095, .026, .008, .06), 0xf47f8e), fur);
  const ears = [-1, 1].map(s => { const e = new THREE.Group(); e.position.set(s * .098, .13, -.03); head.add(e); const g = loft([[0, 0, 0, 0], [.012, 0, .05, .03], [.065, 0, .044, .024], [.115, .004, .025, .016], [.15, .022, .009, .009], [.158, .03, 0, 0]], (x, y, z) => mixc(BROWN, BROWN2, z / .12), 14, 14); g.rotateX(-Math.PI / 2 + .1); mesh(e, g, fur); e.rotation.set(0, s * .35, -s * .42); return e; });
  // 骨のある管（足・しっぽ）：関節のところでなめらかに曲がる
  const skin = (parent, g, axis, lens) => { const bones = [new THREE.Bone()]; lens.forEach(l => { const b = new THREE.Bone(); b.position[axis] = -l; bones[bones.length - 1].add(b); bones.push(b); }); const p = g.attributes.position, si = new Uint16Array(p.count * 4), sw = new Float32Array(p.count * 4), at = []; let c = 0; lens.forEach(l => { c += l; at.push(c); });
    for (let i = 0; i < p.count; i++) { const d = -p[axis === 'y' ? 'getY' : 'getZ'](i); let k = 0; while (k < at.length && d > at[k] + .035) k++; const u = k < at.length ? smooth((d - at[k] + .035) / .07) : 0; si[i * 4] = k; si[i * 4 + 1] = Math.min(k + 1, bones.length - 1); sw[i * 4] = 1 - u; sw[i * 4 + 1] = u; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); const m = new THREE.SkinnedMesh(g, fur); m.castShadow = true; m.frustumCulled = false; parent.add(m); m.add(bones[0]); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton(bones)); return bones; };
  const UP = .225, LOW = .215;
  const legG = hind => { const r = loft([[-.47, 0, 0, 0], [-.46, .016, .048, .06], [-.425, .01, .044, .052], [-.36, 0, .034, .035], [-.2, 0, .04, .043], [-.1, 0, hind ? .068 : .058, hind ? .092 : .072], [0, 0, hind ? .075 : .064, hind ? .11 : .09], [.07, 0, .04, .06], [.09, 0, 0, 0]], () => WHITE, 14, 26); r.rotateX(-Math.PI / 2); const p = r.attributes.position, c = r.attributes.color; for (let i = 0; i < p.count; i++) { const k = hind ? mixc(WHITE, BROWN, (p.getY(i) + .25) / .1) : WHITE; c.setXYZ(i, k.r, k.g, k.b); } return r; };
  const legs = [[-.09, .22, 0], [.09, .22, 0], [-.09, -.3, 1], [.09, -.3, 1]].map(([x, z, hind]) => { const g = new THREE.Group(); g.position.set(x, -.06, z); body.add(g); return { b: skin(g, legG(hind), 'y', [UP, LOW]), x, z, hind }; });
  const tg = new THREE.Group(); tg.position.set(0, .06, -.42); body.add(tg);
  const tail = skin(tg, loft([[.04, 0, 0, 0], [.02, 0, .03, .03], [-.08, 0, .045, .05], [-.2, 0, .062, .072], [-.32, 0, .055, .064], [-.42, 0, .03, .034], [-.46, 0, 0, 0]], (x, y, z) => mixc(BROWN, WHITE, (-.29 - z) / .06), 14, 26), 'z', [.13, .13, .12]);
  // 足先を (z, y) に置く：付け根からの2本の骨の角度を逆算する。bend は、ひざの曲がる向き
  const reach = (l, z, y, bend) => { const d = clamp(Math.hypot(z, y), .06, UP + LOW - .002), a = Math.atan2(z, -y), k = Math.acos(clamp((UP * UP + d * d - LOW * LOW) / (2 * UP * d), -1, 1)), n = Math.PI - Math.acos(clamp((UP * UP + LOW * LOW - d * d) / (2 * UP * LOW), -1, 1)); l.b[0].rotation.x = -(a + bend * k); l.b[1].rotation.x = bend * n; };
  let wag = 0, blink = 2, pant = 0, hy = 0; const S = wolf ? 1.5 : 1.22; root.scale.setScalar(S);
  function update(D, ground, t, dt, happy = 0) {
    const v = Math.abs(D.v), go = clamp(v / 1.2, 0, 1), run = smooth((v - 2.6) / 2.4), ph = D.phase * TAU, cr = D.crouch, lie = D.lie, fly = clamp(D.air || 0, 0, 1), howl = D.howl || 0, air = D.jump ? Math.sin(Math.PI * D.jt) : 0, k = r => 1 - Math.exp(-dt / r);
    root.position.set(D.x, ground(D.x, D.z) + air * 1.15 + (D.air || 0) - (D.wet ? .16 : 0), D.z); root.rotation.set(0, D.h, 0);
    const H = lerp(lerp(.5, .37, cr), .19, lie), bob = go * lerp(Math.abs(Math.sin(ph * 1)) * .018, Math.sin(ph) * .055, run);
    body.position.y = H + bob; body.rotation.x = run * go * Math.cos(ph) * .13 * (1 - cr * .7) + (D.jump ? -Math.cos(Math.PI * D.jt) * .5 : 0) + cr * .05 * (1 - lie) - (D.flip || 0) - howl * .16; body.rotation.z = clamp(-D.turn * v * .012, -.22, .22);
    legs.forEach((l, i) => {
      const f = lerp([0, .5, .5, 0][i], [0, .12, .5, .62][i], run), a = ph + f * TAU, st = lerp(.11, .235, run) * go, z0 = l.hind ? -.02 : .015, y = -(H - .06 + bob - .045);
      let z = z0 - Math.cos(a) * st * Math.sign(D.v || 1), up = Math.max(0, Math.sin(a)) * lerp(.06, .13, run) * go;
      if (D.jump) { z = lerp(z, l.hind ? -.24 : .2, air); up = lerp(up, .16, air); }
      if (fly) { z = lerp(z, l.hind ? -.2 : .18, fly); up = lerp(up, .17, fly); }
      reach(l, lerp(z, l.hind ? .13 : .2, lie), y + up, l.hind ? 1 : -1);
    });
    wag += dt * (happy ? 15 : lerp(5, 11, go)); const w = Math.sin(wag) * (happy ? .55 : lerp(.22, .12, run)) * (1 - cr * .8), th = happy ? .75 : wolf ? lerp(-.5, .1, run) : lerp(lerp(-.45, .22, run), -.75, Math.max(cr, lie));
    tail[0].rotation.set(th, w, 0); tail[1].rotation.set(happy ? .3 : .12, w * .7, 0); tail[2].rotation.set(happy ? .3 : .28, w * .6, 0);
    hy += (clamp(D.look, -.9, .9) * (run > .7 ? .5 : 1) - hy) * k(.14); head.position.y = .27 - cr * .1 - lie * .02; head.rotation.set((fly ? 0 : -body.rotation.x * .75) - howl * .75 + cr * .06 + Math.sin(t * 1.7) * .02 * (1 - go), hy, Math.sin(t * .8) * .05 * (1 - go) * (1 - cr));
    pant += (((v > 2.5 && cr < .4) || happy || lie > .5 || howl > .3 ? 1 : 0) - pant) * k(.2); jaw.rotation.x = pant * (.3 + Math.sin(t * 17) * .06); tongue.position.z = pant * .03; tongue.visible = pant > .2;
    ears.forEach((e, i) => { const s = i ? 1 : -1; e.rotation.x = -run * .55 - Math.sin(ph) * .12 * run - cr * .12; e.rotation.z = -s * (wolf ? .1 + cr * .1 : .42 + run * .2 + cr * .18); });
    blink -= dt; const shut = blink < .13; if (blink < 0) blink = 2 + Math.random() * 3; eyes.visible = !shut; lids.visible = shut;
  }
  return { root, body, update };
}

/* ── 羊飼い（team 0 パンダ・1 ライオン） ── */
let ready = false;
export function makeMan(team) {
  if (!ready) { makeMats(); ready = true; mats.jersey.forEach((m, i) => { m.map = null; m.color.set([0xf3e3c3, 0x3f78c2][i]); m.needsUpdate = true; }); mats.pants.forEach((m, i) => m.color.set([0xb8434a, 0x7a5634][i])); mats.sock.forEach((m, i) => { m.map = null; m.color.set([0x202027, 0xf7b23a][i]); m.needsUpdate = true; }); }
  const f = base(team, 10), del = []; f.hip.traverse(o => { if (o.isMesh && (o.material === mats.chest[team][10] || o.material === mats.back[team][10])) del.push(o); }); del.forEach(o => o.parent.remove(o));
  const straw = new THREE.MeshStandardMaterial({ color: 0xe9c56b, roughness: .85, side: THREE.DoubleSide }), band = new THREE.MeshStandardMaterial({ color: [0xb82343, 0x2f5fa8][team], roughness: .7 }), wood = new THREE.MeshStandardMaterial({ color: 0x9a6a3a, roughness: .8 });
  const hat = new THREE.Group(), add = (p, g, m) => { const q = new THREE.Mesh(g, m); q.castShadow = true; p.add(q); return q; }, w = team ? .45 : .37;
  add(hat, new THREE.LatheGeometry([[0, .19], [.11, .186], [.18, .16], [.215, .09], [.228, .012], [.26, 0], [w * .84, -.012], [w, .01], [w, .022], [w * .8, .006]].map(q => new THREE.Vector2(...q)), 40), straw); add(hat, new THREE.CylinderGeometry(.224, .234, .05, 36, 1, true), band).position.y = .045;
  hat.position.set(0, team ? .48 : .325, team ? -.06 : -.04); hat.rotation.x = -.16; hat.scale.setScalar(team ? 1.12 : 1); f.head.add(hat);
  // つえ：持つほうの手の先に、まっすぐ立てる
  const crook = new THREE.Group(); { const p = new THREE.CatmullRomCurve3([[0, -.62, 0], [0, .1, 0], [0, .66, 0], [.01, .84, 0], [.09, .93, 0], [.18, .87, 0], [.17, .76, 0]].map(q => new THREE.Vector3(...q))); add(crook, new THREE.TubeGeometry(p, 40, .02, 8), wood); } f.root.add(crook);
  let point = 0, aim = 0, up = 0; f.root.scale.setScalar(1.18); const v = new THREE.Vector3();
  /* cmd：指示を出しているあいだ、あいている手で合図する（left・right は横、push は前、calm は手のひらを下へ） */
  function update(M, ground, t, dt, cmd, cheer) {
    f.root.rotation.y = M.h; const now = t * 1000;
    if (cheer) { poseCheer(f, now); browSad(f, .55); f.root.position.set(M.x, ground(M.x, M.z) + f.root.position.y, M.z); }
    else {
      poseReset(f); browSad(f, .55); f.root.position.set(M.x, ground(M.x, M.z), M.z); const go = clamp(M.v / 1.2, 0, 1), s = Math.sin(M.phase * TAU), c = Math.cos(M.phase * TAU);
      f.legL.rotation.x = -s * .62 * go; f.legR.rotation.x = s * .62 * go; f.kneeL.rotation.x = Math.max(0, c) * .8 * go; f.kneeR.rotation.x = Math.max(0, -c) * .8 * go; f.hip.position.y = HIP + Math.abs(c) * .02 * go; f.torso.rotation.y = s * .07 * go; f.torso.rotation.z = Math.sin(t * 1.5) * .012;
      const k = 1 - Math.exp(-dt / .1), on = cmd && cmd !== 'none' ? 1 : 0; point += (on - point) * k; const want = { left: 1.25, right: -1.25, push: 0, point: 0, calm: 0 }[cmd] ?? 0; aim += (want - aim) * k; up += ((cmd === 'calm' ? 1 : 0) - up) * k;
      f.armL.rotation.order = 'YXZ'; f.armL.rotation.set(lerp(s * .55 * go, lerp(-1.65, -1.05 + Math.sin(t * 6) * .16, up), point), aim * point * -1, lerp(-.14, 0, point)); f.armR.rotation.set(-.62 + s * .08 * go, 0, .2); f.head.rotation.y = aim * point * -.25;
    }
    f.root.updateMatrixWorld(true); f.armR.localToWorld(v.set(0, -.36, 0)); f.root.worldToLocal(v); crook.position.copy(v); crook.rotation.z = -.06; blinkStep(f, now);
  }
  return { root: f.root, update, f };
}
