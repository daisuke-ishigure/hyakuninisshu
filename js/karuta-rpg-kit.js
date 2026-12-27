/* 百人一首 3D RPG（karuta-rpg.html）の3Dで使う部品：計算・緑の広がりのシェーダー・テクスチャ・形・粒。
   使う所：js/karuta-rpg-scene.js（共通のしくみ）と js/karuta-rpg-land1.js・-land2.js（村ごとの景色）。 */
import * as THREE from 'three';
import { canvasTex } from './karuta-rpg-figure.js?20261227-05';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rng = s => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
// 点 (x,z) から道 paths（[点…]、はば）と広場 plaza までの近さ。0 より小さければ道の上
const segD = (x, z, [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
export const pathDist = (paths, plaza) => (x, z) => { let d = 99; for (const [p, w] of paths) for (let i = 1; i < p.length; i++) d = Math.min(d, segD(x, z, p[i - 1], p[i]) - w / 2); return Math.min(d, Math.hypot(x - plaza.x, (z - plaza.z) * plaza.a / plaza.b) - plaza.a); };

/* ── シェーダーの共通部分 ── */
export const U = { uL: { value: Array.from({ length: 8 }, () => V(0, 0, 0)) }, uT: { value: 0 }, uGrow: { value: 0 }, uPlum: { value: 0 }, uGlow: { value: 0 }, uG0: { value: new THREE.Color() }, uG1: { value: new THREE.Color() } };
const LUSH = `uniform vec3 uL[8]; uniform float uT, uGrow, uPlum, uGlow; uniform vec3 uG0, uG1;
float lush(vec2 p) { float v = 0., w = sin(p.x * 1.7 + sin(p.y * 1.3)) * .35 + sin(p.y * 2.3 - p.x) * .25; for (int i = 0; i < 8; i++) if (uL[i].z > .01) v = max(v, 1. - smoothstep(uL[i].z - 2.2, uL[i].z, distance(p, uL[i].xy) + w)); return v; }`;
export function patch(mat, vs, fs, head = '', flat = false) {   // flat … 草や花びら：裏から見ても、上向きの面として照らす
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, mat.userData.u || {});
    s.vertexShader = `${LUSH}\nvarying float vLu; varying vec3 vWp;\n${head}\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${vs}`);
    s.fragmentShader = `${LUSH}\nvarying float vLu; varying vec3 vWp;\n${head}\n` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${fs}`); if (flat) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('#include <normal_fragment_maps>', '');
  };
  mat.customProgramCacheKey = () => vs + fs + flat; return mat;
}
export const IP = 'vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]); vLu = lush(ip);';

/* ── 絵（テクスチャ） ── */
// 地面の絵。land … 村の形（道・広場・色・paint）、lush … 元気な地面か、荒れた地面か
export function groundTex(size, lush, land) {
  const { paths, plaza: O } = land, col = land.ground[lush ? 1 : 0], pathD = pathDist(paths, O);
  return canvasTex(size, size, (g, w) => {
    const k = w / 96, r = rng(7), X = x => (x + 48) * k, Z = z => (z + 48) * k, blob = (x, z, q, c, a) => { const G = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), q * k); G.addColorStop(0, c); G.addColorStop(1, c.replace(/[\d.]+\)$/, '0)')); g.globalAlpha = a; g.fillStyle = G; g.fillRect(X(x) - q * k, Z(z) - q * k, q * 2 * k, q * 2 * k); g.globalAlpha = 1; };
    g.fillStyle = col.base; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 900; i++) blob(r() * 96 - 48, r() * 96 - 48, 1 + r() * 4, col.spots[i % 3], .34);
    g.lineCap = g.lineJoin = 'round';
    const road = (extra, col) => { g.strokeStyle = g.fillStyle = col; paths.forEach(([p, W]) => { g.lineWidth = (W + extra) * k; g.beginPath(); p.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.stroke(); }); g.beginPath(); g.ellipse(X(O.x), Z(O.z), (O.a + extra / 2) * k, (O.b + extra / 2) * k, 0, 0, 7); g.fill(); };
    g.filter = `blur(${Math.max(1, .16 * k)}px)`; road(.5, col.edge); road(0, col.road); g.filter = 'none';
    for (let i = 0; i < 2600; i++) { const x = r() * 44 - 22, z = r() * 34 - 18; if (pathD(x, z) < -.1) { g.fillStyle = r() < .5 ? 'rgba(255,240,205,.35)' : 'rgba(110,86,54,.3)'; g.beginPath(); g.ellipse(X(x), Z(z), (.03 + r() * .08) * k, (.02 + r() * .05) * k, r() * 3, 0, 7); g.fill(); } }
    land.paint(g, k, X, Z, lush);
    if (!lush && !col.smooth) { g.strokeStyle = 'rgba(70,54,36,.5)'; for (let i = 0; i < 260; i++) { let x = r() * 44 - 22, z = r() * 34 - 18; g.lineWidth = (.02 + r() * .04) * k; g.beginPath(); g.moveTo(X(x), Z(z)); for (let j = 0; j < 4; j++) { x += (r() - .5) * .9; z += (r() - .5) * .9; g.lineTo(X(x), Z(z)); } g.stroke(); } }
    // 山の遠いほうは、こい色に
    for (let i = 0; i < 260; i++) { const x = r() * 96 - 48, z = r() * 96 - 48; if (Math.abs(x) > 22 || z < -17 || z > 15) blob(x, z, 3 + r() * 5, col.far, .4); }
  });
}
export const plankTex = (a, b, n = 6) => { const t = canvasTex(256, 256, (g, w) => { const r = rng(5); for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(i * w / n, 0, w / n + 1, w); g.fillStyle = 'rgba(40,22,10,.55)'; g.fillRect(i * w / n, 0, 3, w); for (let j = 0; j < 9; j++) { g.fillStyle = `rgba(60,34,16,${.08 + r() * .14})`; g.fillRect(i * w / n + r() * w / n, 0, 1 + r() * 2, w); } } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
export const thatchTex = (a, b, c) => { const t = canvasTex(256, 256, (g, w) => { const r = rng(9); g.fillStyle = a; g.fillRect(0, 0, w, w); for (let i = 0; i < 2600; i++) { g.strokeStyle = r() < .5 ? b : c; g.globalAlpha = .55; g.lineWidth = 1 + r() * 1.5; const x = r() * w, y = r() * w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 6, y + 22 + r() * 22); g.stroke(); } g.globalAlpha = 1; }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
export const textTex = (w, h, draw) => { const t = canvasTex(w, h, draw); t.anisotropy = 4; return t; };
/* 心を改めた王の立て札の紙：王の名前・大きな字の言葉・花の印。板の材料（紙の絵）を取りかえて使う */
const DECREE = { tiger: ['征服王', ['戦は', 'やめた'], '#fdece4', '#a8322c'], elephant: ['富の王', ['みんなで', '分けよう'], '#fdf4d6', '#8a5a14'], peacock: ['虚栄の王', ['いつでも', '話そう'], '#f6effc', '#6d3f8c'] };
export const decreeTex = (king, w, h, kids) => { const [name, L, bg, ink] = DECREE[king]; return textTex(w, h, c => {
  c.fillStyle = bg; c.fillRect(0, 0, w, h); c.strokeStyle = ink; c.lineWidth = w * .016; c.strokeRect(w * .03, w * .03, w * .94, h - w * .06); c.textAlign = 'center'; c.fillStyle = ink; c.font = `${h * .15}px ${FONT}`; c.fillText(name, w / 2, h * (kids ? .19 : .235));
  c.fillStyle = '#3a2a1c'; const s = Math.min(w * .2, h * (kids ? .23 : .27)); c.font = `bold ${s}px ${FONT}`; L.forEach((t, i) => c.fillText(t, w / 2, h * (kids ? .41 + i * .245 : .52 + i * .3)));
  if (kids) kids(c, ink);
  [[.12, .17], [.88, .17]].forEach(([x, y]) => { for (let i = 0; i < 5; i++) { const a = i * 1.2566 - 1.5708; c.fillStyle = '#f08aa4'; c.beginPath(); c.arc(w * x + Math.cos(a) * h * .042, h * y + Math.sin(a) * h * .042, h * .034, 0, 7); c.fill(); } c.fillStyle = '#ffe27a'; c.beginPath(); c.arc(w * x, h * y, h * .026, 0, 7); c.fill(); });
}); };
export const FONT = '"Kaisei HarunoUmi","Noto Serif JP",serif';

/* ── 形 ── */
export const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, ...o });
export const add = (p, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; p.add(m); return m; };
export const box = (p, mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < u.count; i++) { const X = Math.abs(n.getX(i)) > .5 ? d : w, Y = Math.abs(n.getY(i)) > .5 ? d : h; u.setXY(i, u.getX(i) * X * .8, u.getY(i) * Y * .8); } return add(p, g, mat, x, y, z, rx, ry, rz); };
export const cyl = (p, mat, r0, r1, h, x, y, z, rx = 0, ry = 0, rz = 0, seg = 14) => add(p, new THREE.CylinderGeometry(r1, r0, h, seg), mat, x, y, z, rx, ry, rz);
export const ball = (p, mat, x, y, z, a, b = a, c = a) => { const m = add(p, new THREE.SphereGeometry(1, 16, 12), mat, x, y, z); m.scale.set(a, b, c); return m; };
export const grp = (p, x = 0, y = 0, z = 0, ry = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g); return g; };
// 四角すい台（屋根）：下 w0×d0、上 w1×d1
export function frus(w0, d0, w1, d1, h) {
  const a = [[-w0, 0, d0], [w0, 0, d0], [w0, 0, -d0], [-w0, 0, -d0]].map(p => p.map((v, i) => (i === 1 ? v : v / 2))), b = [[-w1, h, d1], [w1, h, d1], [w1, h, -d1], [-w1, h, -d1]].map(p => p.map((v, i) => (i === 1 ? v : v / 2)));
  const pos = [], uv = [], face = (p, q, r, s, L, H) => { pos.push(...p, ...q, ...r, ...p, ...r, ...s); uv.push(0, 0, L, 0, L, H, 0, 0, L, H, 0, H); };
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face(a[i], a[j], b[j], b[i], (i % 2 ? d0 : w0) * .5, .6); } face(b[0], b[1], b[2], b[3], w1 * .5, d1 * .5); face(a[3], a[2], a[1], a[0], w0 * .5, d0 * .5);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}

/* ── 粒（煙・湯気・光・花びら・土けむり） ── */
export function makeParticles(scene, N = 520) {
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 4), siz = new Float32Array(N), v = Array.from({ length: N }, () => ({ l: 0 })); let next = 0;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.BufferAttribute(col, 4)); g.setAttribute('aS', new THREE.BufferAttribute(siz, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: { value: 800 } }, vertexShader: 'attribute vec4 aC; attribute float aS; uniform float uH; varying vec4 vC; void main() { vC = aC; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = aS * uH * projectionMatrix[1][1] * .5 / -p.z; }', fragmentShader: 'varying vec4 vC; void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(.5, .12, d)); if (gl_FragColor.a < .01) discard; }' });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 5; scene.add(o); const c = new THREE.Color();
  return { mat: m, add(p, vel, { life = 1, size = .1, grow = 0, color = '#fff', a = 1, g: gr = 0, drag = 0, sway = 0 } = {}) { const i = next; next = (next + 1) % N; Object.assign(v[i], { l: life, L: life, x: vel.x, y: vel.y, z: vel.z, size, grow, a, gr, drag, sway, k: Math.random() * 9 }); pos.set([p.x, p.y, p.z], i * 3); c.set(color); col.set([c.r, c.g, c.b, 0], i * 4); },
    step(dt) { for (let i = 0; i < N; i++) { const q = v[i]; if (q.l <= 0) { siz[i] = 0; continue; } q.l -= dt; q.y -= q.gr * dt; const e = Math.exp(-q.drag * dt); q.x *= e; q.y *= e; q.z *= e; const t = 1 - q.l / q.L, s = q.sway * Math.sin(q.l * 3 + q.k); pos[i * 3] += (q.x + s) * dt; pos[i * 3 + 1] = Math.max(.02, pos[i * 3 + 1] + q.y * dt); pos[i * 3 + 2] += (q.z + s * .5) * dt; siz[i] = q.l > 0 ? q.size + q.grow * t : 0; col[i * 4 + 3] = q.a * Math.min(1, t * 8) * Math.min(1, (1 - t) * 2.5); } g.attributes.position.needsUpdate = g.attributes.aC.needsUpdate = g.attributes.aS.needsUpdate = true; } };
}
