/* 羊たちのおやすみ大作戦のキャラクター：眠れないパンダ・ライオン（ベッドの上）、美女の羊、まわりを回る羊たち。
   顔は、まぶた・ひとみ・まゆ・口を別々に動かせる（rigEye・face）。パンダとライオンの顔つきは js/karuta-figure.js と同じ形・同じ色（そのファイルは使わない・変えない）。
   座標：前が +z、床が y=0。 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, ease = (dt, tau) => 1 - Math.exp(-dt / tau);
export const col = c => new THREE.Color(c);
export function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
/* 形に色をつける（1色か、場所ごとの色）。いくつもの部品を1つの形にまとめるため、色は頂点に持たせる */
export function tint(g, c) {
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const p = g.attributes.position, a = new Float32Array(p.count * 3), one = typeof c === 'function' ? null : col(c);
  for (let i = 0; i < p.count; i++) { const k = one || c(p.getX(i), p.getY(i), p.getZ(i)); a[i * 3] = k.r; a[i * 3 + 1] = k.g; a[i * 3 + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
export const ball = (x, y, z, rx, ry = rx, rz = rx, w = 16, h = 12) => { const g = new THREE.SphereGeometry(1, w, h); g.scale(rx, ry, rz); g.translate(x, y, z); return g; };
/* もこもこの形：たくさんの丸をくっつけたような、つなぎ目のない1つの面 */
export function puff(detail, rx, ry, rz, n, amp, size, seed = 0) {
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const c = []; for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996 + seed; c.push([Math.cos(a) * r, y, Math.sin(a) * r, .85 + .3 * ((i * 7 + 3) % 5) / 4]); }
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let m = 0; for (const q of c) { const d = Math.acos(clamp(x * q[0] + y * q[1] + z * q[2], -1, 1)) / (size * q[3]); if (d < 1) m = Math.max(m, Math.sqrt(1 - d * d) * q[3]); } const r = 1 + amp * m; p.setXYZ(i, x * r * rx, y * r * ry, z * r * rz); }
  g.computeVertexNormals(); return g;
}

/* ── 材質 ── */
let M = null;
export function mats() {
  if (M) return M; const fur = (color, sheenColor, roughness = .62, sheen = .35) => new THREE.MeshPhysicalMaterial({ color, roughness, sheen, sheenColor, sheenRoughness: .5, clearcoat: .12, clearcoatRoughness: .5 }), gloss = (color, roughness = .15) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 1, clearcoatRoughness: .08 }), cloth = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .8, sheen: .3, sheenColor: 0xffffff, sheenRoughness: .7, ...o }), soft = (color, opacity) => new THREE.MeshStandardMaterial({ color, roughness: .9, transparent: true, opacity, depthWrite: false });
  M = {
    pandaW: fur(0xfbfbf8, 0xffffff, .6), pandaB: fur(0x202027, 0x6a6a78, .5), lion: fur(0xf7b23a, 0xffcf70, .55), mane: [fur(0xd9692a, 0xff9a50, .45), fur(0xc2531d, 0xff8040, .45), fur(0xea8a35, 0xffb060, .45)], earIn: fur(0xf9d68f, 0xffffff), muzzle: fur(0xfff1d8, 0xffffff),
    noseL: gloss(0x4a2a1a, .25), white: gloss(0xffffff), irisP: gloss(0x4a2512), irisL: gloss(0x7a4318), irisB: gloss(0x5a49b8), pupil: gloss(0x150b06, .1), shine: new THREE.MeshBasicMaterial({ color: 0xffffff }), browL: fur(0x7a3410, 0xff9050, .5), line: new THREE.MeshStandardMaterial({ color: 0x3a1c12, roughness: .6 }), lineW: new THREE.MeshBasicMaterial({ color: 0xe9e4f2 }),
    mouthIn: new THREE.MeshStandardMaterial({ color: 0x5a1a22, roughness: .7 }), tongue: new THREE.MeshStandardMaterial({ color: 0xf4818f, roughness: .55 }), cheek: soft(0xff86a0, .6), bag: soft(0x7a4a90, .5), pad: new THREE.MeshStandardMaterial({ color: 0xf3a0ab, roughness: .7 }),
    pjP: cloth(0x6fa8dc), pjL: cloth(0x8fc27a), trim: cloth(0xfff6e6), capP: cloth(0x4f79c4), wool: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .95, sheen: .5, sheenColor: 0xffffff, sheenRoughness: .6 }), skin: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .5, clearcoat: .25, clearcoatRoughness: .4 }), skinB: fur(0xffe3cd, 0xffffff, .5), gold: new THREE.MeshStandardMaterial({ color: 0xffd35a, roughness: .3, metalness: .5, emissive: 0x7a5200, emissiveIntensity: .35 }), veil: cloth(0xc9a7ec, { side: THREE.DoubleSide, transparent: true, opacity: .9 }), ribbon: cloth(0xf06a9a, { side: THREE.DoubleSide }),
  }; return M;
}
const _Z = new THREE.Vector3(0, 0, 1), U = new THREE.SphereGeometry(1, 22, 16), Us = new THREE.SphereGeometry(1, 14, 10);   // Us：小さな部品用（part が大きさで選ぶ）
export function onFace(p, dir, depth) { const n = new THREE.Vector3(...dir).normalize(), g = new THREE.Group(); g.position.copy(n).multiplyScalar(depth); g.quaternion.setFromUnitVectors(_Z, n); p.add(g); return g; }
export function part(p, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) { const m = new THREE.Mesh(geo === U && Math.max(sx, sy, sz) < .06 ? Us : geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; p.add(m); return m; }
const _inv = new THREE.Matrix4(), _mm = new THREE.Matrix4();
export function bake(g) {   // 動かない部品を、材質ごとに1つの形にまとめる
  g.updateMatrixWorld(true); _inv.copy(g.matrixWorld).invert(); const by = new Map();
  g.traverse(o => { if (o.isMesh) { const q = o.geometry.clone(); q.deleteAttribute('uv'); q.applyMatrix4(_mm.multiplyMatrices(_inv, o.matrixWorld)); if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(q); } }); [...g.children].forEach(c => g.remove(c));
  by.forEach((l, mat) => { const m = new THREE.Mesh(mergeGeometries(l.map(q => (q.index ? q.toNonIndexed() : q))), mat); m.castShadow = !mat.transparent && !mat.isMeshBasicMaterial; g.add(m); }); return g;
}

/* ── 目：白目・ひとみ・光・まぶた・閉じた目の線。
   lid(a)：0 ぱっちり → .5 半分 → 1 閉じる。look(x, y)：ひとみを動かす（-1〜1） ── */
/* 目がギンギンのとき、白目に出る赤い筋（白目と同じ形に、正面から写す） */
let VEIN = null; function veins() {
  if (VEIN) return VEIN; const g = new THREE.SphereGeometry(1, 28, 20), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * .5 + .5, p.getZ(i) < 0 ? 2 : p.getY(i) * .5 + .5);
  const map = canvasTex(256, 256, c => { c.strokeStyle = '#f0506a'; c.lineCap = 'round'; for (let i = 0; i < 6; i++) { const a = [.15, .62, 2.5, 2.98, 3.7, 5.7][i], k = i % 3; let x = 128 + Math.cos(a) * 122, y = 128 + Math.sin(a) * 122; for (let j = 0; j < 3; j++) { const r = 122 - (j + 1) * (11 + k * 2), b = a + (j % 2 ? .09 : -.09), X = 128 + Math.cos(b) * r, Y = 128 + Math.sin(b) * r; c.lineWidth = 6 - j * 1.4; c.beginPath(); c.moveTo(x, y); c.lineTo(X, Y); if (j === 1) { c.moveTo(X, Y); c.lineTo(128 + Math.cos(b + .2) * (r - 14), 128 + Math.sin(b + .2) * (r - 14)); } c.stroke(); x = X; y = Y; } } });
  return (VEIN = { g, map });
}
const LID = new THREE.SphereGeometry(1, 24, 12, 0, TAU, 0, Math.PI / 2);
export function rigEye(p, dir, depth, s, { iris, lid, line, big = true, lash = 0, wr = 1 }) {
  const m = mats(), g = onFace(p, dir, depth), white = part(g, U, m.white, 0, 0, 0, s * wr, s * 1.08 * wr, s * .42), eye = new THREE.Group(); g.add(eye); white.castShadow = false;
  part(eye, U, iris, 0, -s * .03, s * .1, s * (big ? .86 : .74), s * (big ? .93 : .86), s * .38); part(eye, U, m.pupil, 0, 0, s * .24, s * (big ? .62 : .42), s * (big ? .68 : .5), s * .28); part(eye, U, m.shine, -s * .24, s * .34, s * .47, s * .27, s * .29, s * .08); part(eye, U, m.shine, s * .26, -s * .32, s * .43, s * .13, s * .13, s * .06); eye.children.forEach(c => { c.castShadow = false; });
  const L = new THREE.Mesh(LID, lid), Lg = new THREE.Group(); Lg.scale.set(s * 1.1, s * 1.18, s * .66); Lg.add(L); g.add(Lg);
  const arc = new THREE.Mesh(new THREE.TorusGeometry(s * .8, s * .12, 6, 18, Math.PI), line); arc.rotation.z = Math.PI; arc.scale.y = .5; arc.position.set(0, s * .1, s * .72); g.add(arc);
  const lashes = []; if (lash) for (let i = 0; i < 3; i++) { const q = part(g, U, line, 0, 0, 0, s * .055, s * .3, s * .055); lashes.push([q, i]); }
  const vn = veins(), red = new THREE.Mesh(vn.g, new THREE.MeshBasicMaterial({ map: vn.map, transparent: true, depthWrite: false, opacity: 0 })); red.scale.set(s * 1.012 * wr, s * 1.092 * wr, s * .427); red.visible = false; g.add(red);
  let a = -1, gn = 0; const o = { gin(v) { gn = v; g.scale.setScalar(1 + v * .2); eye.scale.set(1 - v * .2, 1 - v * .2, 1); red.material.opacity = v * .8; red.visible = v > .03 && a < .9; }, lid(v) { v = clamp(v, 0, 1); if (Math.abs(v - a) < .002) return; a = v; const th = lerp(-1.5, 1.45, v); L.rotation.x = th; L.visible = v > .03; arc.visible = v > .9; eye.visible = white.visible = v < .97; const y = lerp(1.08, -.12, v); lashes.forEach(([q, i]) => { const x = lash * (.52 + i * .26); q.position.set(x * s, (y * Math.sqrt(Math.max(0, 1.1 - x * x)) + .1 * (1 - v)) * s, s * (.5 - i * .1)); q.rotation.z = -lash * (.55 + i * .32) * (v > .75 ? -1.6 : 1); }); }, look(x, y) { eye.position.set(x * s * .16, y * s * .14, 0); } }; o.lid(0); return o;
}
function lineArc(w, r, mat, up) { const m = new THREE.Mesh(new THREE.TorusGeometry(w, r, 6, 18, Math.PI * .8), mat); m.rotation.z = up ? Math.PI * .1 : Math.PI * 1.1; return m; }

/* ── ベッドの上のキャラクター（kind：'panda' | 'lion'） ── */
export const HEAD_R = .37;
const POSES = ['swat', 'belly', 'roar', 'stuck', 'hunt', 'slip'];   // アクシデントのときの体の動き（S.acc に入れる）：手ではらう・おなかをなでる・ほえる・枕を取ろうとする・夢で走る・ずり落ちる
export function makePatient(kind) {
  const m = mats(), P = kind === 'panda', R = HEAD_R, root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(); root.add(body); const skin = P ? m.pandaB : m.lion, pj = P ? m.pjP : m.pjL;
  // 胴（パジャマ）と、えり・ボタン
  const tor = new THREE.Group(); body.add(tor); part(tor, U, pj, 0, .2, 0, .34, .4, .29); part(tor, U, pj, 0, .0, .02, .36, .3, .31); [-1, 1].forEach(s => { const c = part(tor, U, m.trim, s * .1, .485, .16, .11, .035, .075); c.rotation.set(.7, 0, -s * .5); }); [.12, .27].forEach(y => part(tor, U, m.trim, 0, y, .3 - Math.abs(y - .1) * .16, .024, .024, .014)); bake(tor);
  head.position.set(0, .8, .03); head.scale.setScalar(1.16); body.add(head); const face = new THREE.Group(); head.add(face);
  part(face, U, P ? m.pandaW : m.lion, 0, 0, 0, R * (P ? 1.06 : 1.04), R * .975, R); const eyes = [], brows = [];
  if (P) {
    [-1, 1].forEach(s => {
      part(face, U, m.pandaB, s * R * .78, R * .76, -.03, .13, .13, .085); part(onFace(face, [s * .405, -.1, 1], R * .935), U, m.pandaB, 0, 0, 0, .1, .118, .034).rotation.z = s * .6;
      eyes.push(rigEye(head, [s * .37, -.07, 1], R * .985, .07, { iris: m.irisP, lid: m.pandaB, line: m.lineW })); part(onFace(face, [s * .68, -.42, 1], R), U, m.cheek, 0, 0, 0, .06, .04, .02);
      const b = part(onFace(head, [s * .36, .36, 1], R * .985), U, m.pandaB, 0, 0, 0, .05, .017, .02); brows.push([b, s]);
    });
    part(onFace(face, [0, -.35, 1], R * .9), U, m.pandaW, 0, 0, 0, .105, .074, .06); part(onFace(face, [0, -.255, 1], R * 1.03), U, m.pandaB, 0, 0, 0, .036, .024, .022);
    // ナイトキャップ：横にたれて、先に白い玉
    const cap = new THREE.Group(); cap.position.set(0, R * .62, -.06); cap.rotation.set(-.3, 0, 0); face.add(cap); { const pts = [[0, 0, 0], [.02, .2, -.02], [.14, .36, -.05], [.32, .34, -.02], [.42, .18, .03]].map(q => new THREE.Vector3(...q)), cv = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(cv, 30, 1, 20), pos = g.attributes.position, c = new THREE.Vector3(); for (let i = 0; i <= 30; i++) { cv.getPointAt(i / 30, c); const r = lerp(.235, .03, Math.pow(i / 30, .75)); for (let j = 0; j <= 20; j++) { const k = i * 21 + j; pos.setXYZ(k, c.x + (pos.getX(k) - c.x) * r, c.y + (pos.getY(k) - c.y) * r, c.z + (pos.getZ(k) - c.z) * r); } } g.computeVertexNormals(); part(cap, g, m.capP); const br = new THREE.TorusGeometry(.232, .045, 12, 36); br.rotateX(Math.PI / 2); part(cap, br, m.trim); part(cap, puff(5, .062, .062, .062, 14, .2, .6), m.trim, .425, .13, .03); }
  } else {
    part(face, U, m.mane[1], 0, .03, -.15, R * 1.18, R * 1.16, R * .95); const ring = (n, rr, z, sz, q, off = 0) => { for (let k = 0; k < n; k++) { const a = (k + off) / n * TAU, r = rr * (1 + (k % 3 === 0 ? .04 : 0)); part(face, U, q[k % q.length], Math.cos(a) * r * 1.05, Math.sin(a) * r, z, sz * (k % 2 ? .92 : 1.05)); } }; ring(16, R * 1.02, -.02, .105, [m.mane[0], m.mane[2], m.mane[1]]); ring(14, R * 1.2, -.12, .115, [m.mane[1], m.mane[0]], .5);
    [-1, 1].forEach(s => {
      const e = onFace(face, [s * .66, .8, .25], R * 1.02); part(e, U, m.lion, 0, 0, 0, .075, .075, .05); part(e, U, m.earIn, 0, 0, .028, .045, .045, .025); eyes.push(rigEye(head, [s * .36, .06, 1], R * .955, .068, { iris: m.irisL, lid: m.lion, line: m.line, big: false }));
      part(onFace(face, [s * .37, -.13, 1], R * .965), U, m.bag, 0, 0, 0, .055, .02, .018); part(onFace(face, [s * .17, -.3, 1], R * .96), U, m.muzzle, 0, 0, 0, .07, .055, .04); part(onFace(face, [s * .6, -.3, 1], R * .9), U, m.cheek, 0, 0, 0, .05, .03, .02);
      const b = part(onFace(head, [s * .36, .38, 1], R * .99), U, m.browL, 0, 0, 0, .065, .018, .022); brows.push([b, s]);
    });
    part(onFace(face, [0, -.42, 1], R * .93), U, m.muzzle, 0, 0, 0, .055, .04, .035); part(onFace(face, [0, -.18, 1], R), U, m.noseL, 0, 0, 0, .048, .032, .03);
    // 額に上げたアイマスク（使っても眠れなかった）
    const mk = onFace(face, [0, .74, 1], R * 1.03); [-1, 1].forEach(s => part(mk, U, m.pjL, s * .082, 0, 0, .1, .07, .028).rotation.set(0, s * .3, -s * .12)); [-1, 1].forEach(s => { const a = lineArc(.036, .007, m.trim, false); a.position.set(s * .082, .012, .03); mk.add(a); });
  }
  bake(face);
  // 口：ふだん（パンダは ω）・への字・あくび（大きさが変わる）
  const mG = onFace(head, P ? [0, -.375, 1] : [0, -.33, 1], P ? R * .9 + .0585 : R * 1.04), smile = new THREE.Group(), frown = lineArc(.03, .007, m.line, true), yawn = new THREE.Group(); mG.add(smile, frown, yawn); if (P) [-1, 1].forEach(s => { const q = new THREE.Mesh(new THREE.TorusGeometry(.02, .0055, 8, 20, Math.PI * .86), m.line); q.rotation.z = Math.PI * 1.07; q.position.set(s * .0194, 0, -.0025); smile.add(q); }); else smile.add(lineArc(.032, .007, m.line, false)); frown.position.y = -.025;
  part(yawn, U, m.mouthIn, 0, 0, 0, .062, .078, .02); part(yawn, U, m.tongue, 0, -.036, .012, .04, .034, .014); yawn.position.set(0, -.035, .004);
  // 鼻ちょうちん
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshPhysicalMaterial({ color: 0xcfeaff, transparent: true, opacity: .5, roughness: .05, clearcoat: 1, depthWrite: false })); const bG = onFace(head, P ? [.09, -.27, 1] : [.09, -.2, 1], R * 1.05); bG.add(bubble);
  bubble.material.onBeforeCompile = q => { q.fragmentShader = q.fragmentShader.replace('#include <opaque_fragment>', 'float rim = pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.); outgoingLight = mix(outgoingLight, vec3(.5, .8, 1.), .35 + rim * .5); diffuseColor.a = .38 + rim * .55;\n#include <opaque_fragment>'); };   // ふちほど濃い水色
  part(bubble, U, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9 }), -.36, .42, .8, .17, .11, .05).castShadow = false;
  // 腕：肩とひじで曲がる
  const arms = [-1, 1].map(s => { const a = new THREE.Group(); a.position.set(s * .27, .37, .03); a.rotation.order = 'YXZ'; body.add(a); const up = new THREE.Group(); a.add(up); part(up, new THREE.CapsuleGeometry(.098, .15, 8, 18), pj, 0, -.1); const f = new THREE.Group(); f.position.y = -.2; a.add(f); part(f, new THREE.CapsuleGeometry(.09, .1, 8, 18), pj, 0, -.06); const cuff = new THREE.TorusGeometry(.082, .02, 8, 22); cuff.rotateX(Math.PI / 2); part(f, cuff, m.trim, 0, -.15); part(f, U, skin, 0, -.215, .01, .088, .095, .075); return { a, f, s }; });
  // パンダが抱く、笹のぬいぐるみ
  let toy = null; if (P) { toy = new THREE.Group(); const g1 = new THREE.MeshStandardMaterial({ color: 0x8fcf66, roughness: .9 }), g2 = new THREE.MeshStandardMaterial({ color: 0x4d9a48, roughness: .9 }); [0, 1, 2, 3].forEach(i => part(toy, new THREE.CapsuleGeometry(.062, .08, 6, 16), g1, 0, (i - 1.5) * .15, 0)); [[1, .24, .5], [-1, .3, .6], [1, .1, .2], [-1, -.2, .1]].forEach(([q, y, z]) => { part(toy, U, g2, q * .13, y, 0, .1, .012, .036).rotation.z = q * z; }); bake(toy); toy.position.set(.02, .3, .42); toy.rotation.set(-.1, 0, -.55); toy.visible = false; body.add(toy); }
  // 足（ふとんの先から、足のうらが見える）
  const feet = [-1, 1].map(s => { const g = new THREE.Group(); part(g, U, skin, 0, 0, 0, .125, .155, .075); part(g, U, P ? m.pad : m.earIn, 0, -.035, .058, .062, .056, .026); [-.066, -.023, .023, .066].forEach((x, i) => part(g, U, P ? m.pad : m.earIn, x, .062 + (i % 3 ? .02 : 0), .054, .021, .025, .02)); bake(g); root.add(g); return { g, s }; });

  /* 状態：sleep 0（ぱっちり）〜1（ぐっすり）、sit 0（寝そべる）〜1（起き上がる）、rage 0〜1（あばれる。いまは使っていない）、toss 0〜1（眠れずに寝返りをうつ）、sigh 0〜1（ほおに手をあてて、ため息）。doze 0〜1（アクシデント中のうたたね）、nose（鼻風船の大きさ。0 なら、ぐっすりのときだけ小さく出る）。yawn()・jolt() は1回きりの動き */
  const S = { sleep: 0, sit: 0, rage: 0, toss: 0, sigh: 0, deep: false, acc: null, munch: false, doze: 0, nose: 0, slipX: 0, look: [0, 0], breath: 0, kick: [0, 0] }, now = { sleep: 0, sit: 0, rage: 0, toss: 0, sigh: 0, turn: 0, lid: 0, gin: 0, deep: 0, yaw: 0, pit: 0, lx: 0, ly: 0 }; let ph = 0, blink = 1.5, yT = 9, jT = 9, nod = 0, droop = 0;
  const K = Object.fromEntries(POSES.map(k => [k, 0])); let accT = 0, hold = 0;   // hold：ぐっすり眠ったときの寝姿（パンダは笹のぬいぐるみを抱く、ライオンは両手を上げる）
  function update(t, dt) {
    accT = S.acc ? accT + dt : 0; POSES.forEach(k => { K[k] += ((S.acc === k ? 1 : 0) - K[k]) * ease(dt, .22); }); hold += ((S.deep && yT > 1.7 ? 1 : 0) - hold) * ease(dt, .45); if (toy) { toy.visible = hold > .02; toy.scale.setScalar(Math.max(.01, hold)); } const rc = accT % 3, rr = K.roar * sm(0, .2, rc) * (1 - sm(1.2, 1.6, rc)); S.slipX = -K.slip * (.36 + Math.sin(t * 5) * .03);
    now.sleep += (S.sleep - now.sleep) * ease(dt, .5); now.sit += (S.sit - now.sit) * ease(dt, .28); now.rage += (S.rage - now.rage) * ease(dt, .2); now.toss += (S.toss - now.toss) * ease(dt, .3); now.sigh += (S.sigh - now.sigh) * ease(dt, .35); now.deep += ((S.deep ? 1 : 0) - now.deep) * ease(dt, .9); yT += dt; jT += dt; const s = now.sleep, rg = now.rage, dp = now.deep, wake = (1 - sm(.1, .75, s)) * (1 - dp) * (1 - S.doze);
    ph += dt * lerp(2.6, 1.35, Math.max(s, dp)); S.breath = Math.sin(ph); const y = yT < 2.4 ? sm(0, .7, yT) * (1 - sm(1.6, 2.3, yT)) : 0, j = jT < 1.2 ? sm(0, .12, jT) * (1 - sm(.55, 1.2, jT)) : 0, ts = now.toss, sg = now.sigh, fid = wake * (1 - rg) * (1 - sg * .6), hf = Math.max(0, Math.sin(t * 1.9)) ** 2 * sg;   // hf：ため息をはく
    { const w = Math.sin(t * 1.55), k = Math.sign(w) * sm(.05, .5, Math.abs(w)), d = k * ts - now.turn; now.turn += d * ease(dt, .16); now.roll = Math.min(1, Math.abs(d) * 1.6); }
    // まぶた：眠いほど重い。うとうとすると、ときどき落ちて、はっと開く
    blink -= dt; if (blink < 0) blink = lerp(3.4, 1.3, s) + Math.random() * 2.4; const bk = blink < .16 ? Math.sin(blink / .16 * Math.PI) : 0; droop += dt * lerp(.3, 1.1, s); const heavy = sm(.3, .85, s) * Math.max(0, Math.sin(droop)) ** 3 * .45; let lid = lerp(lerp(.04, .16, rg), .7, sm(.05, .95, s)) + heavy; lid = Math.max(lid, bk, y * 1.0, dp, S.doze); lid *= 1 - j; now.lid += (lid - now.lid) * ease(dt, bk > .05 || j > .1 ? .02 : .12);
    now.lx += (S.look[0] * wake - now.lx) * ease(dt, .1); now.ly += (S.look[1] * wake - .35 * sm(.4, 1, s) - now.ly) * ease(dt, .12); const gin = clamp((wake - .45) / .55, 0, 1) * (1 - rg) * (1 - y) * (1 - bk); now.gin = gin; eyes.forEach((e, i) => { e.lid(now.lid * (1 - gin * .9)); e.gin(gin); e.look(gin * .16 * Math.sin(t * 31 + i) + clamp(now.lx * 1.2, -1, 1), clamp(now.ly, -1, 1)); });
    // まゆ：機嫌が悪いと内側が下がる。眠いと外側が下がる
    brows.forEach(([b, q]) => { const cross = rg; b.rotation.z = q * lerp(-.32, .5, cross); b.position.y = lerp(.012, -.012, cross) + j * .05 + y * .02; b.visible = !P || cross > .1 || j > .1 || wake > .25; });
    const open = Math.max(y, j * .55, hf * .3, rr * 1.4, K.belly * .22, P ? 0 : hold * (.12 + .16 * Math.max(0, S.breath)), K.stuck * .25, K.slip * .4, S.munch ? .3 + .3 * Math.sin(t * 17) : 0, rg * (.55 + .35 * Math.sin(t * 13))); smile.visible = open < .08 && wake < .5; frown.visible = open < .08 && wake >= .5; yawn.visible = open >= .08; yawn.scale.set(lerp(.55, 1, open), open, 1);
    // 頭：寝そべっているあいだ、落ち着かずに左右を見る。うとうとすると、こくりと落ちる
    nod += ((heavy > .3 ? 1 : 0) - nod) * ease(dt, .35); now.yaw += ((S.look[0] * .5 * wake + Math.sin(t * 1.3) * .1 * fid) - now.yaw) * ease(dt, .18); head.rotation.set(nod * .14 * (1 - dp) - y * .22 - j * .1 + Math.sin(t * 21) * .05 * rg + S.breath * .012, now.yaw + dp * .16 + now.turn * .02 + Math.sin(t * .95) * .22 * sg, Math.sin(t * 17) * .13 * rg + Math.sin(droop * .5) * .1 * s * (1 - dp) + dp * .13 + Math.sin(t * 2.1) * .03 * fid + Math.sin(t * .95) * .1 * sg - now.turn * .12); head.rotation.x += (.1 + hf * .14) * sg + K.belly * .2 - rr * .3 + K.hunt * Math.sin(t * 8) * .06; head.rotation.y += K.stuck * Math.sin(t * 4) * .42; head.rotation.z += K.stuck * Math.sin(t * 5.5) * .1 + rr * Math.sin(t * 26) * .03;
    // 体：もたれている角度
    body.rotation.x = lerp(-.88, -.12, Math.max(now.sit, j * .75, K.stuck * .8, K.belly * .4, rr * .55)) - y * .05 + S.breath * .006 + hf * .07; body.rotation.y = now.turn * .62; body.rotation.z = Math.sin(t * 9) * .08 * rg + K.slip * (.42 + Math.sin(t * 5) * .07); body.position.set(Math.sin(t * 1.1) * .02 * fid + S.slipX * 1.25, Math.abs(Math.sin(t * 9)) * .1 * rg, 0); tor.scale.set(1 + S.breath * .012, 1, 1 + S.breath * .03);
    arms.forEach(({ a, f, s: q }, i) => { const o = i * Math.PI, thump = Math.sin(t * 13 + o), tap = Math.max(0, Math.sin(t * 5.200 + o)) * fid * .16; let x = -.62 - tap, z = q * .1, e = -.95 + tap, yy = -q * .32; x = lerp(x, -1.75 + thump * .95, rg); z = lerp(z, q * .5, rg); e = lerp(e, -.55, rg); yy *= 1 - rg; x = lerp(x, -2.1, j); e = lerp(e, -.5, j); z = lerp(z, q * .55, j); x = lerp(x, -1.62 + hf * .1, sg); e = lerp(e, -1.12, sg); yy = lerp(yy, -q * .1, sg); z = lerp(z, q * .06, sg); const to = (w, X, E, Z, Y = 0) => { x = lerp(x, X, w); e = lerp(e, E, w); z = lerp(z, Z, w); yy = lerp(yy, Y, w); }; to(K.swat, -1.75 + Math.sin(t * 8 + o) * .5, -.7, q * .12); to(K.belly, -.7 + Math.sin(t * 4) * .07, -1.05, Math.cos(t * 4) * .12, -q * .4); to(rr, -2.1, -.5, q * .5); to(K.stuck, -2.45 + Math.sin(t * 7 + o) * .16, -.95, q * .3); to(K.hunt, -1.5 + Math.sin(t * 8 + o) * .7, -.75, q * .06); to(K.slip, -2, -.4, q * (.85 + Math.sin(t * 10 + o) * .3)); if (P) to(hold, -1.02 + S.breath * .03, -1.5, -q * .12, -q * .62); else to(hold, -2.72, -.55, q * .62); if (i) { x = lerp(x, -1.32, y); e = lerp(e, -2.05, y); yy = lerp(yy, -.62, y); z = lerp(z, .12, y); } else { x = lerp(x, -2.75, y); z = lerp(z, -.5, y); e = lerp(e, -.3, y); } a.rotation.set(x + dp * .12, yy, z); f.rotation.x = e; });
    feet.forEach(({ g, s: q }, i) => { const k = Math.sin(t * lerp(3.1, 14, rg) + i * Math.PI) * lerp(.11, .24, rg) * Math.max(fid, rg) + now.roll * .1 * Math.sin(t * 9 + i * 2) * ts + K.hunt * .2 * Math.sin(t * 8 + i * Math.PI) + K.slip * .08 * Math.sin(t * 9 + i * 2); S.kick[i] = Math.max(0, k); g.position.set(q * .2 + S.slipX * .8, .12 + Math.max(0, k) * .55, 1.42); g.rotation.set(-.12 + k * .6, 0, -q * lerp(.2 + Math.sin(t * 2.3 + i) * .1 * fid, .42, Math.max(s, dp))); });
    const b = S.nose > .004 ? S.nose : dp > .7 && yT > 2.3 ? .018 + .05 * (.5 + .5 * Math.sin(ph)) : 0; bubble.visible = b > 0; bubble.scale.setScalar(b); bubble.position.set(b * .5, -b * .95, b * .9);
  }
  const hv = new THREE.Vector3(); return { root, body, head, update, S, now, yawn() { if (yT > 3) yT = 0; }, jolt() { jT = 0; }, headAt: () => head.getWorldPosition(hv) };
}

/* ── 羊 ── */
const WOOL = col(0xfffaf0), WOOL2 = col(0xe3d6cf), SKIN = 0xf0c9a4, DARK = 0x4a3830; let SG = null;
const legLathe = c => { const p = new THREE.SplineCurve([[0, .05], [.075, .03], [.078, -.06], [.05, -.14], [.043, -.27], [.052, -.3], [.056, -.345], [0, -.35]].map(q => new THREE.Vector2(...q))).getPoints(20); p.forEach(v => { v.x = Math.max(0, v.x); }); p.reverse(); return tint(new THREE.LatheGeometry(p, 12), (x, y) => col(y > -.09 ? c[0] : y > -.295 ? c[1] : c[2])); };
function sheepGeo() {
  if (SG) return SG; const body = (() => { const b = tint(puff(9, .335, .325, .45, 62, .13, .34), (x, y) => WOOL2.clone().lerp(WOOL, clamp((y + .26) / .42, 0, 1))), t = puff(4, .075, .085, .075, 8, .2, .7); t.translate(0, .04, -.52); return mergeGeometries([b, tint(t, WOOL)]); })();
  const L = [], add = (g, c) => L.push(tint(g, c)); add(ball(0, 0, .03, .155, .165, .175, 22, 16), SKIN); add(ball(0, -.065, .15, .098, .078, .09, 18, 12), 0xf9dfc4); add(ball(0, -.035, .236, .032, .02, .014), 0x8a5548); [-1, 1].forEach(s => { add(ball(s * .125, -.05, .135, .032, .02, .014), 0xf3a08e); const e = ball(0, 0, 0, .1, .046, .03); e.rotateZ(-s * .28); e.translate(s * .215, .035, -.005); add(e, SKIN); const i = ball(0, 0, 0, .072, .029, .014); i.rotateZ(-s * .28); i.translate(s * .218, .034, .02); add(i, 0xf2a9a0); });
  const cap = puff(6, .15, .1, .13, 16, .22, .55, 1); cap.translate(0, .15, -.005); add(cap, (x, y) => WOOL2.clone().lerp(WOOL, clamp((y - .06) / .12, 0, 1)));
  const set = f => { const l = []; [-1, 1].forEach(s => f(s, (g, c) => { g.rotateY(s * .42); g.translate(s * .08, .035, .172); l.push(tint(g, c)); })); return mergeGeometries(l); };
  const open = set((s, a) => { a(ball(0, 0, -.006, .041, .049, .02), 0xffffff); a(ball(0, -.002, .003, .035, .042, .017), 0x3a2318); a(ball(-s * .008, .014, .016, .012, .014, .007), 0xffffff); a(ball(s * .012, -.017, .016, .006, .007, .004), 0xffffff); }), arc = up => set((s, a) => { const t = new THREE.TorusGeometry(.034, .0085, 6, 14, Math.PI * .8); t.rotateZ(up ? Math.PI * .1 : Math.PI * 1.1); t.translate(0, up ? -.01 : .012, .012); a(t, 0x2a1a14); });
  const mouth = up => { const m = new THREE.TorusGeometry(.024, .0055, 5, 10, Math.PI * .8); m.rotateZ(up ? Math.PI * .1 : Math.PI * 1.1); m.translate(0, up ? -.1 : -.075, .236); return tint(m, 0x7a4a3c); }, laugh = tint(ball(0, -.088, .222, .034, .03, .02), 0x8a2f3a);
  return (SG = { body, head: mergeGeometries(L), open, joy: arc(true), shut: arc(false), smile: mouth(false), sad: mouth(true), laugh, brow: (() => { const l = [-1, 1].map(s => { const b = ball(0, 0, 0, .03, .007, .008); b.rotateZ(-s * .5); b.translate(s * .08, .105, .178); return tint(b, 0x7a5a48); }); return mergeGeometries(l); })(), leg: legLathe([0xefe3d2, SKIN, DARK]) });
}
const HP = [[-.17, .23, 0], [.17, .23, .5], [-.17, -.25, .5], [.17, -.25, 0]];
export function makeSheep(i = 0) {
  const g = sheepGeo(), m = mats(), root = new THREE.Group(), rig = new THREE.Group(), body = new THREE.Mesh(g.body, m.wool), head = new THREE.Group(); root.add(rig); rig.add(body, head); const mk = (p, q, k) => { const o = new THREE.Mesh(q, k); o.castShadow = true; p.add(o); return o; }; body.castShadow = body.receiveShadow = true; mk(head, g.head, m.skin); const F = {}; ['open', 'joy', 'shut', 'smile', 'sad', 'laugh', 'brow'].forEach(k => { F[k] = mk(head, g[k], m.skin); F[k].castShadow = false; }); head.scale.setScalar(1.18);
  const legs = HP.map(([x, z]) => { const l = mk(rig, g.leg, m.skin); l.position.set(x, .37, z); return l; }); let ph = i * .37, blink = 1 + i * .7 % 3, sad = 0, yaw = 0;
  /* s：{ x, z, h（向き）, v（速さ）, y（高さ）, mood: 'calm'|'joy'|'sad', look（顔の横向き）, pitch（とぶときの傾き） } */
  function update(s, t, dt) {
    ph = (ph + s.v * dt / lerp(.85, 1.7, sm(1, 3.4, s.v))) % 1; const w = ph * TAU, run = sm(1.7, 3.2, s.v), go = clamp(s.v / .9, 0, 1), air = sm(.05, .3, s.y || 0); sad += ((s.mood === 'sad' ? 1 : 0) - sad) * ease(dt, .25); yaw += (clamp(s.look || 0, -1, 1) - yaw) * ease(dt, .15); blink -= dt; if (blink < 0) blink = 2 + Math.random() * 3; const shut = blink < .13, joy = s.mood === 'joy' || !!s.happy;
    const bob = go * lerp(Math.abs(Math.sin(w)) * .03, Math.max(0, Math.sin(w)) * .14, run) * (1 - air), pit = run * Math.cos(w) * .13 * go * (1 - air); root.position.set(s.x, s.y || 0, s.z); root.rotation.set(0, s.h, 0); rig.rotation.x = s.pitch || 0;
    body.position.y = .6 + bob - sad * .03; body.rotation.set(pit, 0, Math.sin(w) * .05 * go * (1 - run)); body.scale.y = 1 + Math.sin(t * 2.1 + i) * .008; head.position.set(Math.sin(yaw) * .05, .8 + bob - sad * .15, .46 + sad * .05); head.rotation.set(pit * .5 + sad * .42 - (joy ? .16 : 0) + (s.nod || 0), yaw, Math.sin(t * .9 + i * 2) * .04 + (joy ? Math.sin(t * 7 + i) * .1 : 0));
    F.open.visible = !shut && !joy; F.shut.visible = shut && !joy; F.joy.visible = joy; F.smile.visible = sad < .5 && !joy; F.laugh.visible = joy; F.sad.visible = F.brow.visible = sad >= .5; HP.forEach(([x, z, o], j) => { const f = lerp(o, z > 0 ? .06 * (x > 0) : .5 + .06 * (x > 0), run), k = Math.sin(w + f * TAU), l = legs[j]; l.position.y = .37 + bob * .8 + Math.max(0, Math.cos(w + f * TAU)) * .05 * go * (1 - air); l.rotation.x = lerp(-k * lerp(.5, .85, run) * go, z > 0 ? -1 : 1, air); });
  }
  root.scale.setScalar(.72); return { root, update };
}

/* ── 美女の羊：二本足で立ち、すみれ色のショールをまとい、花かんむりと、月のつえ ── */
export function makeBeauty() {
  const m = mats(), root = new THREE.Group(), rig = new THREE.Group(), head = new THREE.Group(); root.add(rig); const PK = col(0xfff1f5), PK2 = col(0xf0bfd3), wool = (g, lo, hi) => { const q = new THREE.Mesh(tint(g, (x, y) => PK2.clone().lerp(PK, clamp((y - lo) / (hi - lo), 0, 1))), m.wool); q.castShadow = true; return q; };
  // 毛のドレス：すそへ広がる、もこもこの形。すき間から細い足
  const skirt = wool(puff(9, .36, .3, .33, 70, .12, .32), -.3, .1); skirt.position.y = .5; const waist = wool(puff(7, .215, .25, .2, 40, .1, .38, 2), -.3, .05); waist.position.y = .84; rig.add(skirt, waist); const legs = [-1, 1].map(s => { const l = new THREE.Mesh(legLathe([0xfff1f5, 0xffe3cd, 0x8a5a6a]), m.skin); l.position.set(s * .12, .35, .02); l.castShadow = true; rig.add(l); return l; });
  // ショールと、胸のリボン・宝石
  const deco = new THREE.Group(); rig.add(deco); { const g = new THREE.CylinderGeometry(.15, .3, .26, 40, 6, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = (.13 - p.getY(i)) / .26, r = 1 + Math.sin(a * 9) * .05 * k; p.setX(i, p.getX(i) * r); p.setZ(i, p.getZ(i) * r * .92); p.setY(i, p.getY(i) - Math.max(0, Math.sin(a)) * .06 * k); } g.computeVertexNormals(); part(deco, g, m.veil, 0, .98, 0); [-1, 1].forEach(s => { part(deco, U, m.ribbon, s * .066, 1.05, .19, .068, .042, .026).rotation.z = s * .35; part(deco, U, m.ribbon, s * .035, .985, .215, .022, .06, .014).rotation.z = s * .3; }); part(deco, U, m.gold, 0, 1.05, .212, .03, .03, .022); }
  bake(deco);
  head.position.set(0, 1.3, .02); head.scale.setScalar(1.32); rig.add(head); const face = new THREE.Group(); head.add(face); part(face, U, m.skinB, 0, 0, .02, .172, .172, .168); part(face, U, m.muzzle, 0, -.07, .13, .078, .058, .07); part(face, U, m.tongue, 0, -.043, .2, .021, .014, .01);
  [-1, 1].forEach(s => { const e = part(face, U, m.skinB, s * .215, .01, -.02, .1, .042, .03); e.rotation.z = -s * .5; part(face, U, m.pad, s * .218, .008, .004, .07, .026, .014).rotation.z = -s * .5; part(onFace(face, [s * .72, -.3, 1], .172), U, m.cheek, 0, 0, 0, .036, .022, .012); part(face, U, m.gold, s * .29, -.085, .0, .016, .024, .014); });
  // 花かんむり
  const petal = (x, y, z, c, k) => { const g = onFace(face, [x, y, z], .205); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; part(g, U, c, Math.cos(a) * .024 * k, Math.sin(a) * .024 * k, .012, .02 * k, .02 * k, .01); } part(g, U, m.gold, 0, 0, .02, .013 * k, .013 * k, .01); }; [[-.8, .75, .42, m.veil, .95], [-.42, .95, .62, m.trim, 1], [0, 1, .7, m.ribbon, 1.35], [.42, .95, .62, m.trim, 1], [.8, .75, .42, m.veil, .95]].forEach(q => petal(...q)); bake(face);
  const hair = wool(puff(7, .185, .13, .17, 26, .2, .5, 1), -.05, .1); hair.position.set(0, .125, -.05); head.add(hair); const curls = [-1, 1].map(s => { const g = new THREE.Group(); g.position.set(s * .165, .03, -.02); head.add(g); [[.02, -.09, .058], [.03, -.17, .05], [.018, -.24, .04]].forEach(([x, y, r], i) => { const q = wool(puff(5, r, r, r, 10, .22, .7, i), -r, r); q.position.set(s * x, y, 0); g.add(q); }); return g; });
  const eyes = [-1, 1].map(s => rigEye(head, [s * .44, .06, 1], .172, .046, { iris: m.irisB, lid: m.skinB, line: m.line, lash: s })); const mouth = lineArc(.021, .005, m.line, false), talk = part(head, U, m.mouthIn, 0, -.094, .188, .022, .016, .008); mouth.position.set(0, -.078, .199); head.add(mouth);
  const arms = [-1, 1].map(s => { const a = new THREE.Group(); a.position.set(s * .19, .97, .02); a.rotation.order = 'YXZ'; rig.add(a); part(a, new THREE.CapsuleGeometry(.042, .15, 6, 14), m.skinB, 0, -.1); const f = new THREE.Group(); f.position.y = -.2; a.add(f); part(f, new THREE.CapsuleGeometry(.037, .11, 6, 14), m.skinB, 0, -.07); part(f, U, m.pad, 0, -.165, 0, .045, .048, .042); const c = wool(puff(4, .05, .036, .05, 10, .2, .6), -.03, .03); c.position.y = -.12; f.add(c); return { a, f, s }; });
  // つえ：先に三日月と星
  const wand = new THREE.Group(); { const s = new THREE.Shape(); s.absarc(0, 0, .115, .6, TAU - .6, false); s.absarc(.062, 0, .088, TAU - .78, .78, true); const g = new THREE.ExtrudeGeometry(s, { depth: .03, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 2, curveSegments: 24 }); g.translate(0, 0, -.015); part(wand, g, m.gold, 0, .56, 0); part(wand, new THREE.CylinderGeometry(.014, .017, .86, 12), m.trim, 0, .02, 0); const st = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + Math.PI / 2, r = i % 2 ? .022 : .052; st[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } const sg = new THREE.ExtrudeGeometry(st, { depth: .016, bevelEnabled: true, bevelSize: .005, bevelThickness: .005, bevelSegments: 2 }); part(wand, sg, m.gold, .052, .56, 0); } arms[1].f.add(wand); wand.position.set(0, -.165, .03);
  const S = { x: 0, z: 0, y: 0, h: 0, mood: 'calm', cast: 0, talk: 0, sing: 0, walk: 0, look: 0 }; let blink = 2, j = 0, c0 = 0, sd = 0, pt = 0, op = 0, sg = 0; const tip = new THREE.Vector3();
  function update(t, dt) {
    blink -= dt; if (blink < 0) blink = 2.4 + Math.random() * 3; j += ((S.mood === 'joy' ? 1 : 0) - j) * ease(dt, .15); sd += ((S.mood === 'worry' ? 1 : 0) - sd) * ease(dt, .2); S.cast = Math.max(0, S.cast - dt); S.talk = Math.max(0, S.talk - dt); c0 += ((S.cast > 0 ? 1 : 0) - c0) * ease(dt, .1); pt += ((S.mood === 'teach' ? 1 : 0) - pt) * ease(dt, .2); const hop = j * Math.abs(Math.sin(t * 5.200)) * .14, w = Math.sin(t * 8) * S.walk;
    root.position.set(S.x, S.y + hop, S.z); root.rotation.y = S.h; rig.rotation.z = Math.sin(t * 1.4) * .025 + w * .03; rig.scale.y = 1 + Math.sin(t * 2) * .006; const lid = blink < .15 ? Math.sin(blink / .15 * Math.PI) : 0; eyes.forEach(e => { e.lid(Math.max(lid, lerp(.08, 0, j), c0 * .25 * (1 - j))); e.look(S.look, 0); }); const tk = S.talk > 0 ? .5 + .5 * Math.sin(t * 15) : 0; op += (S.sing - op) * ease(dt, S.sing > op ? .03 : .07); sg += ((S.sing > .08 ? 1 : 0) - sg) * ease(dt, S.sing > .08 ? .15 : .6);   // op：歌の読み上げの声に合わせた口の開き、sg：読んでいる間は1
    const wide = Math.max(tk * .6, j * .55, op); talk.visible = wide > .08; talk.scale.set(lerp(.018, .03, wide), .036 * wide + .003, .014); talk.position.y = -.086 - .016 * wide; mouth.visible = !talk.visible;
    head.rotation.set(sd * .14 - c0 * .1 - sg * .06 - op * .05 + Math.sin(t * 1.7) * .02, S.look * .35, Math.sin(t * 1.1) * .05 + j * Math.sin(t * 5.200) * .08 + sd * .1); curls.forEach((g, i) => { g.rotation.z = Math.sin(t * 2.4 + i * 2) * .07 + (i ? 1 : -1) * hop * .8; }); legs.forEach((l, i) => { l.rotation.x = (i ? -w : w) * .5; });
    const L = arms[0], Rr = arms[1]; L.a.rotation.set(lerp(lerp(lerp(-.45, -1.35 + Math.sin(t * 2.6) * .16, pt), -1.6, c0), -2.6, j) - sd * .5, 0, lerp(lerp(lerp(-.32, -.5, pt), -.45, c0), -.35, j) + sd * .5); L.f.rotation.x = lerp(lerp(lerp(-.8, -.5, pt), -.2, c0), -.2, j) - sd * 1.2; Rr.a.rotation.set(lerp(lerp(-.55, -1.45 + Math.sin(t * 7) * .1, c0), -2.3 + Math.sin(t * 10) * .15, j), 0, lerp(lerp(.62, .5 + Math.sin(t * 7) * .22, c0), .6, j)); Rr.f.rotation.x = lerp(lerp(-.7, -.35, c0), -.3, j); wand.rotation.set(-(Rr.a.rotation.x + Rr.f.rotation.x) * lerp(.92, .55, Math.max(c0, j)), 0, -.62);
  }
  return { root, update, S, tip: () => { wand.updateWorldMatrix(true, false); return wand.localToWorld(tip.set(0, .56, 0)); } };
}
