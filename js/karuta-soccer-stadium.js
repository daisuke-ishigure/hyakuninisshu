/* 百人一首 かるたサッカーのスタジアム（芝・ゴールとゆれるネット・観客席・看板・得点板・ボール・紙ふぶき）。選手とプレーは js/karuta-soccer-scene.js。
   長さの単位はほぼメートル。選手が小さいので、フィールドも小さめ（はば 30・長さ 46）。真ん中が原点で、あなたは -z のゴールへ攻める。 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex } from './karuta-soccer-figure.js?20270101-01';
import { L10 } from './karuta-soccer-core.js?20270101-15';

export const HW = 15, HL = 23, GW = 2.55, GH = 1.98, BALL_R = .17, BOX = { w: 8.2, d: 6.6 }, SMALL = { w: 4.4, d: 2.6 }, SPOT = 4.6, CSS = ['#d42a3c', '#2a5cc8'];
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rnd = (a, b) => a + Math.random() * (b - a), TAU = Math.PI * 2;
const softDot = (a, b) => canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, a); r.addColorStop(.45, b); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });

function grass(k) {   // 上から見た芝と白線。k＝1m あたりの点
  const W = 38, L = 56; return canvasTex(W * k, L * k, g => {
    g.setTransform(k, 0, 0, k, W / 2 * k, L / 2 * k); g.fillStyle = '#4c9a3f'; g.fillRect(-W / 2, -L / 2, W, L); for (let i = -7; i < 7; i++) { g.fillStyle = i % 2 ? '#5fb04c' : '#51a043'; g.fillRect(-HW - 1.4, i * HL * 2 / 12, HW * 2 + 2.8, HL * 2 / 12 + .02); }
    for (let i = 0; i < 26000; i++) { g.fillStyle = i % 2 ? 'rgba(20,70,20,.16)' : 'rgba(215,255,150,.13)'; g.fillRect(rnd(-W / 2, W / 2), rnd(-L / 2, L / 2), .035, rnd(.06, .2)); }
    g.strokeStyle = '#fbfdf6'; g.lineWidth = .12; g.strokeRect(-HW, -HL, HW * 2, HL * 2); g.beginPath(); g.moveTo(-HW, 0); g.lineTo(HW, 0); g.stroke(); g.beginPath(); g.arc(0, 0, 4.1, 0, TAU); g.stroke(); g.fillStyle = '#fbfdf6'; g.beginPath(); g.arc(0, 0, .16, 0, TAU); g.fill();
    [0, Math.PI].forEach(r => { g.save(); g.rotate(r); g.translate(0, -HL); g.strokeRect(-BOX.w, 0, BOX.w * 2, BOX.d); g.strokeRect(-SMALL.w, 0, SMALL.w * 2, SMALL.d); g.beginPath(); g.arc(0, SPOT, .14, 0, TAU); g.fill(); g.beginPath(); const a = Math.asin((BOX.d - SPOT) / 3.7); g.arc(0, SPOT, 3.7, a, Math.PI - a); g.stroke(); [-HW, HW].forEach((x, i) => { g.beginPath(); g.arc(x, 0, .8, i ? Math.PI / 2 : 0, i ? Math.PI : Math.PI / 2); g.stroke(); }); g.restore(); });
  });
}
function ballTexture() {   // 白い球に、十二方向の濃い色の丸みのある五角形
  const f = (1 + Math.sqrt(5)) / 2, V = []; [-1, 1].forEach(a => [-1, 1].forEach(b => { V.push(v3(0, a, b * f), v3(a, b * f, 0), v3(b * f, 0, a)); })); V.forEach(v => v.normalize());
  return canvasTex(512, 256, (g, w, h) => { const im = g.createImageData(w, h), d = v3(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (x + .5) / w * TAU, t = (y + .5) / h * Math.PI; d.set(-Math.cos(p) * Math.sin(t), Math.cos(t), Math.sin(p) * Math.sin(t)); const s = V.map(v => v.dot(d)).sort((a, b) => b - a), o = (y * w + x) * 4; let c = [250, 250, 246]; if (s[0] > .932) c = [32, 40, 74]; else if (s[0] - s[1] < .022) c = [150, 156, 170]; im.data.set([...c, 255], o); } g.putImageData(im, 0, 0); });
}
/* 観客：小さなパンダとライオンを1回だけ描いて絵にし、板に貼って並べる（人数が多くても軽い） */
function fanGeometry(kind, up) {
  const list = [], add = (r, x, y, z, col, sx = 1, sy = 1, sz = 1) => { const g = new THREE.SphereGeometry(r, 18, 14); g.scale(sx, sy, sz); g.translate(x, y, z); const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); list.push(g); }, skin = kind ? '#f7b23a' : '#202027';
  add(.24, 0, .26, 0, CSS[kind], 1, 1.15, .85); [-1, 1].forEach(s => { if (up) { add(.075, s * .36, .72, .1, skin, 1, 2.6, 1); add(.09, s * .4, .98, .12, skin); } else add(.08, s * .26, .32, .1, skin, 1, 1.7, 1); });
  if (kind) { add(.35, 0, .74, -.07, '#d9692a', 1.05, 1.02, .8); add(.27, 0, .74, .06, '#f7b23a'); add(.06, 0, .68, .31, '#4a2a1a', 1, .7, .7); [-1, 1].forEach(s => add(.04, s * .1, .79, .29, '#1a1008', 1, 1.2, .7)); }
  else { add(.3, 0, .74, 0, '#fbfbf8'); [-1, 1].forEach(s => { add(.1, s * .22, .98, -.02, '#202027', 1, 1, .7); add(.085, s * .115, .75, .25, '#202027', .8, 1.1, .5); add(.03, s * .11, .77, .3, '#ffffff', 1, 1, .6); }); add(.045, 0, .67, .29, '#202027', 1, .7, .6); }
  if (up) add(.05, 0, .6, .29, '#7a1f2e', 1.1, .8, .5); const m = mergeGeometries(list); list.forEach(g => g.dispose()); return m;
}
function fanTexture(renderer) {
  const rt = new THREE.WebGLRenderTarget(512, 128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-2.4, 2.4, 1.2, 0, .1, 10); cam.position.z = 5; s.add(new THREE.HemisphereLight(0xffffff, 0x9a8f80, 2.3)); const l = new THREE.DirectionalLight(0xffffff, 1.6); l.position.set(2, 4, 5); s.add(l);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); [0, 1, 2, 3].forEach(i => { const m = new THREE.Mesh(fanGeometry(i >> 1, i & 1), mat); m.position.x = -1.8 + i * 1.2; s.add(m); });
  const c = renderer.getClearColor(new THREE.Color()).clone(), a = renderer.getClearAlpha(); renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(s, cam); renderer.setRenderTarget(null); renderer.setClearColor(c, a); s.traverse(o => o.geometry && o.geometry.dispose()); return rt.texture;
}

/* ゴールのネット：点ごとに、もとの形からのずれ d と速さ v を持つばね。ボールが当たると、そこからゆれが広がる */
function makeGoal(scene, dir, col, tex) {
  const root = new THREE.Group(); root.position.set(0, 0, dir * HL); if (dir < 0) root.rotation.y = Math.PI; scene.add(root);   // 中では +z がゴールの奥
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .35 }), R = .075, bar = (len, x, y, z, rz) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, len, 14), white); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = true; root.add(m); return m; };
  const posts = new THREE.Group(); root.add(posts); [-1, 1].forEach(s => posts.add(bar(GH + R, s * (GW + R), (GH + R) / 2, 0, 0))); posts.add(bar((GW + R * 2) * 2, 0, GH + R, 0, Math.PI / 2));
  const steel = new THREE.MeshStandardMaterial({ color: 0xc9d2de, roughness: .5 }); [-1, 1].forEach(s => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 1.9, 8), steel); m.position.set(s * (GW + .05), .04, .95); m.rotation.x = Math.PI / 2; root.add(m); });
  const D0 = .85, D1 = 1.85, prof = u => { const a = D0, b = Math.hypot(D1 - D0, GH), s = u * (a + b); return s < a ? [GH + .03, s] : [GH + .03 - (s - a) / b * (GH + .03), D0 + (s - a) / b * (D1 - D0)]; };
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: .82 }), nets = [];
  const sheet = (nu, nv, at, fixed, ru, rv) => {
    const g = new THREE.BufferGeometry(), n = nu * nv, rest = new Float32Array(n * 3), uv = new Float32Array(n * 2), ix = [], w = new Float32Array(n);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * nu + i, p = at(i / (nu - 1), j / (nv - 1)); rest.set(p, k * 3); uv.set([i / (nu - 1) * ru, j / (nv - 1) * rv], k * 2); w[k] = fixed(i / (nu - 1), j / (nv - 1)); if (i && j) ix.push(k, k - 1, k - nu, k - 1, k - nu - 1, k - nu); }
    g.setAttribute('position', new THREE.BufferAttribute(rest.slice(), 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 2; root.add(m); nets.push({ m, nu, nv, n, rest, w, d: new Float32Array(n * 3), v: new Float32Array(n * 3) });
  }, cell = .3;
  sheet(27, 17, (a, b) => { const [y, z] = prof(b); return [(a * 2 - 1) * GW, y, z]; }, (a, b) => Math.min(1, Math.sin(b * Math.PI) * 1.6 + (b > .5 ? .12 : 0)) * Math.min(1, .35 + Math.sin(a * Math.PI) * 1.4), GW * 2 / cell, (D0 + Math.hypot(1, GH)) / cell);
  [-1, 1].forEach(s => sheet(10, 11, (a, b) => { const y = (1 - b) * GH, z = a * (D0 + b * (D1 - D0)); return [s * GW, y, z]; }, (a, b) => Math.sin(a * Math.PI) * Math.min(1, Math.sin(b * Math.PI) * 1.3 + .1), 1.4 / cell, GH / cell));
  let energy = 0; const q = v3();
  const G = {
    root, dir, posts, D0, D1, local: p => q.set(dir < 0 ? -p.x : p.x, p.y, (p.z - dir * HL) * dir), depthAt: y => D0 + (1 - clamp(y / GH, 0, 1)) * (D1 - D0), ring: 0,
    hit(at, vel, power = 1) { const p = G.local(at).clone(), dv = v3(dir < 0 ? -vel.x : vel.x, vel.y, vel.z * dir).multiplyScalar(power); energy = 1; nets.forEach(N => { for (let k = 0; k < N.n; k++) { const e = Math.exp(-((N.rest[k * 3] - p.x) ** 2 + (N.rest[k * 3 + 1] - p.y) ** 2 + (N.rest[k * 3 + 2] - p.z) ** 2) / .55) * N.w[k]; N.v[k * 3] += dv.x * e; N.v[k * 3 + 1] += dv.y * e; N.v[k * 3 + 2] += dv.z * e; } }); },
    shake(a) { energy = 1; nets.forEach(N => { for (let k = 0; k < N.n; k++) { N.v[k * 3 + 2] += a * N.w[k] * Math.sin(N.rest[k * 3] * 3 + N.rest[k * 3 + 1] * 2); N.v[k * 3] += a * .4 * N.w[k] * Math.cos(N.rest[k * 3 + 1] * 4); } }); },
    push(at, r) { const p = G.local(at).clone(); energy = 1; const N = nets[0]; for (let k = 0; k < N.n; k++) { const dx = N.rest[k * 3] + N.d[k * 3] - p.x, dy = N.rest[k * 3 + 1] + N.d[k * 3 + 1] - p.y, h = Math.hypot(dx, dy); if (h < r) { const z = p.z + Math.sqrt(r * r - h * h) * .7 - N.rest[k * 3 + 2]; if (z > N.d[k * 3 + 2] && z < 1.6) N.d[k * 3 + 2] = z; } } },
    step(dt) {
      G.ring = Math.max(0, G.ring - dt * 1.6); posts.position.x = Math.sin(G.ring * 60) * .02 * G.ring; if (energy <= 0) return; energy = 0; const h = Math.min(dt, .033) / 2;
      nets.forEach(N => { const { d, v, nu, nv, n, w } = N; for (let q2 = 0; q2 < 2; q2++) for (let k = 0; k < n; k++) { if (!w[k]) continue; const i = k % nu, l = i ? k - 1 : k, r = i < nu - 1 ? k + 1 : k, u = k >= nu ? k - nu : k, b = k < n - nu ? k + nu : k; for (let c = 0; c < 3; c++) { const o = k * 3 + c, a = (d[l * 3 + c] + d[r * 3 + c] + d[u * 3 + c] + d[b * 3 + c]) / 4 - d[o]; v[o] += (a * 520 - d[o] * 46) * h; v[o] *= 1 - 2.1 * h; d[o] = clamp(d[o] + v[o] * h * w[k], -1.3, 1.3); } }
        const p = N.m.geometry.attributes.position; let e = 0; for (let k = 0; k < n * 3; k++) { p.array[k] = N.rest[k] + d[k]; e = Math.max(e, Math.abs(d[k]), Math.abs(v[k]) * .05); } p.needsUpdate = true; if (e > .004) energy = 1; });
    } };
  return G;
}

export function makeStadium(renderer, scene, { cards = [], reduced = false, low = false } = {}) {
  const aniso = renderer.capabilities.getMaxAnisotropy(), std = (color, roughness = .8, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, envMapIntensity: .5, ...o }), put = (g, m, x, y, z, parent = scene) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); parent.add(o); return o; };
  scene.background = canvasTex(8, 512, (g, w, h) => { const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, '#3f8fd8'); r.addColorStop(.6, '#a6d8f4'); r.addColorStop(1, '#e6f5fb'); g.fillStyle = r; g.fillRect(0, 0, w, h); }); scene.fog = new THREE.Fog(0xcfe6f2, 60, 150);
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(38, 56), new THREE.MeshStandardMaterial({ map: grass(low ? 36 : 52), roughness: .95, envMapIntensity: .25 })); lawn.rotation.x = -Math.PI / 2; lawn.receiveShadow = true; lawn.material.map.anisotropy = aniso; scene.add(lawn);
  const out = put(new THREE.PlaneGeometry(200, 200), std(0x8d5a44, .95), 0, -.04, 0); out.rotation.x = -Math.PI / 2;
  // 看板
  const adTex = canvasTex(2048, 96, (g, w, h) => { g.fillStyle = '#0f1c3f'; g.fillRect(0, 0, w, h); g.textBaseline = 'middle'; g.textAlign = 'center'; [['時雨の百人一首', '#ffffff', '#b82343'], [L10('かるたサッカー', 'KARUTA SOCCER'), '#13264f', '#ffd65a'], ['hyakuninisshu.com', '#ffffff', '#1c6b4a'], [L10('百人一首で遊ぼう', 'HYAKUNIN ISSHU'), '#13264f', '#ffffff']].forEach(([t, c, b], i) => { g.fillStyle = b; g.fillRect(i * 512, 0, 512, h); g.fillStyle = c; g.font = '900 54px "Noto Sans JP", sans-serif'; g.fillText(t, i * 512 + 256, h / 2 + 3, 470); }); }); adTex.wrapS = THREE.RepeatWrapping; adTex.anisotropy = aniso;
  const ads = [], ad = (w, x, z, ry) => { const t = adTex.clone(); t.repeat.set(w / 17.2, 1); t.needsUpdate = true; ads.push(t); const m = put(new THREE.PlaneGeometry(w, .8), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide, color: 0xf2f2f2 }), x, .4, z); m.rotation.y = ry; }; ad(52, -HW - 2.7, 0, Math.PI / 2); ad(52, HW + 2.7, 0, -Math.PI / 2); ad(35.4, 0, -HL - 3.1, 0); ad(35.4, 0, HL + 3.1, Math.PI);
  // 観客席（すり鉢型）。ホーム側の半分がパンダ、もう半分がライオン
  const steps = [], seats = [[], []], ROWS = 10; const stand = (sx, sz, len, at) => { for (let r = 0; r < ROWS; r++) { const d = at + r * 1.02, h = .55 + r * .62, g = new THREE.BoxGeometry(sx ? 1.02 : len + r * 2, h, sx ? len + r * 2 : 1.02); g.translate(sx * d, h / 2, sz * d); steps.push(g); const n = Math.floor((len + r * 2) / 1.02); for (let i = 0; i < n; i++) { if (Math.random() < .07) continue; const u = (i - (n - 1) / 2) * 1.02 + rnd(-.09, .09), x = sx ? sx * d : u, z = sx ? u : sz * d; seats[(sx ? z > rnd(-3, 3) : sz > 0) ? 0 : 1].push({ x, y: h, z, r: Math.atan2(-sx, -sz) }); } } };
  stand(-1, 0, 50, HW + 4); stand(1, 0, 50, HW + 4); stand(0, -1, 34, HL + 4.6); stand(0, 1, 34, HL + 4.6); put(mergeGeometries(steps), std(0xc3ccd8, .95), 0, 0, 0); steps.forEach(g => g.dispose());
  const ft = fanTexture(renderer), fanMat = new THREE.MeshBasicMaterial({ map: ft, alphaTest: .5, color: 0xeceae6 }), fanGeo = [0, 1, 2, 3].map(i => { const g = new THREE.PlaneGeometry(1.36, 1.36), uv = g.attributes.uv; g.translate(0, .68, 0); for (let a = 0; a < 4; a++) uv.setX(a, (i + uv.getX(a)) / 4); return g; }); const fans = [], o = new THREE.Object3D();
  seats.forEach((list, k) => [0, 1, 2, 3].forEach(ph => { const sub = list.filter((_, i) => i % 4 === ph), im = new THREE.InstancedMesh(fanGeo[k * 2], fanMat, sub.length); sub.forEach((s, i) => { o.position.set(s.x, s.y, s.z); o.rotation.set(-.16, s.r, 0, 'YXZ'); o.scale.setScalar(rnd(.88, 1.06)); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, new THREE.Color().setScalar(rnd(.86, 1.04))); }); im.computeBoundingSphere(); im.frustumCulled = false; scene.add(im); fans.push({ im, k, ph }); }));
  // スタンドのうしろの壁に、取り札の大きな幕（1枚ずつ別の歌）
  const CW = 312, CH = 438, N = Math.min(16, cards.length), sheet = document.createElement('canvas'); sheet.width = CW * 8; sheet.height = CH * 2; const st = new THREE.CanvasTexture(sheet); st.colorSpace = THREE.SRGBColorSpace; st.anisotropy = aniso;
  const drawCards = () => { const g = sheet.getContext('2d'), M = 15, cell = (CH - M * 2 - 26) / 5, fs = cell * .9, colW = (CW - M * 2 - 16) / 3; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `500 ${fs}px "Kaisei HarunoUmi", serif`;
    cards.slice(0, N).forEach((s, k) => { g.save(); g.translate(k % 8 * CW, (k >> 3) * CH); g.fillStyle = '#2c6b4a'; g.fillRect(0, 0, CW, CH); g.fillStyle = '#fffdf6'; g.fillRect(M, M, CW - M * 2, CH - M * 2); g.fillStyle = '#1c1a18'; s.torihuda.split(/<br\s*\/?>/i).forEach((line, li) => { const ch = [...line], n = ch.length, flat = n > 5 ? .86 : 1, pitch = n > 5 ? (cell * 4 + fs * (1 - flat)) / (n - 1) : cell, x = CW - M - 8 - colW * (li + .5), y0 = (CH - cell * 5) / 2 + 2 + cell * .5 - fs * (1 - flat) / 2; ch.forEach((t, i) => { g.save(); g.translate(x, y0 + pitch * i); g.scale(1, flat); g.fillText(t, 0, 0); g.restore(); }); }); g.restore(); }); st.needsUpdate = true; };
  drawCards(); if (document.fonts) document.fonts.load('500 60px "Kaisei HarunoUmi"', cards.slice(0, N).map(s => s.torihuda.replace(/<[^>]+>/g, '')).join('')).then(drawCards).catch(() => {});
  const wallMat = std(0x34507f, .9), cardMat = new THREE.MeshBasicMaterial({ map: st, color: 0xf0ece4, fog: false }), roof = std(0xf3f5f8, .6);
  // 得点板（両方のゴールうら）
  const bc = document.createElement('canvas'); bc.width = 1024; bc.height = 384; const bt = new THREE.CanvasTexture(bc); bt.colorSpace = THREE.SRGBColorSpace; const face = new THREE.MeshBasicMaterial({ map: bt, fog: false }); let ci = 0;
  [[0, -HL - 15.6, 46, 0], [0, HL + 15.6, 46, Math.PI], [-HW - 15, 0, 66, Math.PI / 2], [HW + 15, 0, 66, -Math.PI / 2]].forEach(([x, z, w, ry], k) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g); put(new THREE.BoxGeometry(w, 13, .6), wallMat, 0, 6.5, -.4, g); put(new THREE.BoxGeometry(w + 3, .5, 7), roof, 0, 13.4, 2.4, g);
    [-1, 1].forEach(e => put(new THREE.BoxGeometry(.4, 6, .4), roof, e * (w / 2 - .4), 10.2, .2, g)); const n = 4; for (let i = 0; i < n; i++) { if (ci >= N) break; const geo = new THREE.PlaneGeometry(3.7, 3.7 * CH / CW), uv = geo.attributes.uv, u = ci % 8, v = 1 - (ci >> 3); ci++; for (let a = 0; a < 4; a++) uv.setXY(a, (u + uv.getX(a)) / 8, (v + uv.getY(a)) / 2); const px = k < 2 ? [-17, -11.4, 11.4, 17][i] : (i - 1.5) * w / 4.4; put(geo, cardMat, px, 10.1, .1, g); }
    if (k < 2) { put(new THREE.BoxGeometry(14.4, 5.6, .5), std(0x151c2e, .5), 0, 10.1, .2, g); put(new THREE.PlaneGeometry(13.8, 5.17), face, 0, 10.1, .5, g); } });
  let kindsNow = [0, 1];
  function board({ names = ['', ''], score = [0, 0], head = '' } = {}) { const g = bc.getContext('2d'), w = 1024, h = 384; g.fillStyle = '#0b1020'; g.fillRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffd65a'; g.font = '900 54px "Noto Sans JP", sans-serif'; g.fillText(head, w / 2, 48, w - 60); [0, 1].forEach(i => { const x = w * (i ? .77 : .23); g.fillStyle = CSS[kindsNow[i]]; g.fillRect(x - 205, 92, 410, 78); g.fillStyle = '#fff'; g.font = '900 54px "Noto Sans JP", sans-serif'; g.fillText(names[i], x, 134, 390); g.font = '900 190px "Noto Sans JP", sans-serif'; g.fillText(String(score[i]), x, 284); }); g.fillStyle = '#8fa3d8'; g.font = '900 100px sans-serif'; g.fillText('−', w / 2, 278); bt.needsUpdate = true; }
  // コーナーの旗
  const pole = std(0xffffff, .5), flag = new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide }), flags = []; [-1, 1].forEach(a => [-1, 1].forEach(b => { put(new THREE.CylinderGeometry(.025, .025, 1.1, 6), pole, a * HW, .55, b * HL); const m = put(new THREE.PlaneGeometry(.42, .28), flag, a * HW, .95, b * HL); m.geometry.translate(.21, 0, 0); flags.push(m); }));
  // ゴールとボール
  const nt = canvasTex(64, 64, (g, w) => { g.clearRect(0, 0, w, w); g.strokeStyle = '#ffffff'; g.lineWidth = 7; g.strokeRect(0, 0, w, w); g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(0, 0, w, w); }); nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.anisotropy = aniso;
  const goals = [makeGoal(scene, -1, 0, nt), makeGoal(scene, 1, 1, nt)];   // goals[0] … あなたが攻めるゴール
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 28, 20), new THREE.MeshPhysicalMaterial({ map: ballTexture(), roughness: .35, clearcoat: .5, envMapIntensity: .9 })); ball.castShadow = true; scene.add(ball);
  const glow = softDot('rgba(255,250,215,1)', 'rgba(255,190,80,.55)'), trail = Array.from({ length: 16 }, (_, i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false })); s.scale.setScalar(.62 - i * .026); scene.add(s); return s; }), hist = [];
  const ring = new THREE.Mesh(new THREE.RingGeometry(.44, .58, 40), new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, opacity: .9, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = .03; ring.renderOrder = 1; scene.add(ring);
  // 芝の切れはし・土けむり
  const PN = 60, pg = new THREE.BufferGeometry(), pp = new Float32Array(PN * 3).fill(-99), pv = Array.from({ length: PN }, () => [0, 0, 0, 0]); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); const turf = new THREE.Points(pg, new THREE.PointsMaterial({ size: .1, color: 0x3c7a2e })); turf.frustumCulled = false; scene.add(turf); let pi = 0, turfT = 0;
  const puff = (at, n = 12, pow = 1) => { turfT = 2; for (let i = 0; i < n; i++) { const k = pi++ % PN; pp.set([at.x + rnd(-.15, .15), .05, at.z + rnd(-.15, .15)], k * 3); const a = rnd(0, TAU), s = rnd(.4, 2) * pow; pv[k] = [Math.cos(a) * s, rnd(1, 3) * pow, Math.sin(a) * s, 1]; } };
  // 紙ふぶき
  const CN = low ? 260 : 460, cg = new THREE.BufferGeometry(), cp = new Float32Array(CN * 3).fill(-99), cc = new Float32Array(CN * 3), cv = Array.from({ length: CN }, () => [0, 0, 0, 0]); cg.setAttribute('position', new THREE.BufferAttribute(cp, 3)); cg.setAttribute('color', new THREE.BufferAttribute(cc, 3)); const conf = new THREE.Points(cg, new THREE.PointsMaterial({ size: .13, vertexColors: true })); conf.frustumCulled = false; scene.add(conf); let confT = 0, ck = 0;
  const TEAM = [['#ff3d55', '#ffffff', '#ffd84a', '#ff9db0'], ['#2f6bff', '#ffffff', '#ffd84a', '#8fd0ff']], _c = new THREE.Color();
  function confetti(at, kind, n = CN, wide = 1) { if (reduced) return; confT = 6; for (let q = 0; q < n; q++) { const i = ck++ % CN; cp.set([at.x + rnd(-.4, .4) * wide, at.y + rnd(0, .4), at.z + rnd(-.4, .4) * wide], i * 3); const a = rnd(0, TAU), s = rnd(.6, 4.4); cv[i] = [Math.cos(a) * s, rnd(3, 8), Math.sin(a) * s, rnd(0, 9)]; _c.set(TEAM[kind][i % 4]).toArray(cc, i * 3); } cg.attributes.color.needsUpdate = true; }
  let fanUp = [-1, -1];
  function step(dt, t, { cheer = [0, 0], hot = 0, wind = 0 }) {   // cheer … 0 パンダの客・1 ライオンの客の盛り上がり
    ads.forEach(a => { a.offset.x = (t * .02) % 1; }); goals.forEach(g => g.step(dt)); flags.forEach((f, i) => { f.rotation.y = Math.sin(t * 2.6 + i) * .4; });
    [0, 1].forEach(k => { const u = cheer[k] > .45 ? 1 : 0; if (u !== fanUp[k]) { fanUp[k] = u; fans.forEach(f => { if (f.k === k) f.im.geometry = fanGeo[k * 2 + u]; }); } }); fans.forEach(f => { const e = cheer[f.k]; f.im.position.y = Math.abs(Math.sin(t * (2 + e * 5) + f.ph * 1.7)) * (.03 + e * .42); });
    hist.unshift(ball.position.clone()); hist.length = Math.min(hist.length, 17); trail.forEach((s, i) => { const p = hist[i + 1]; if (p) s.position.copy(p); s.material.opacity = p && hot > 0 ? hot * .5 * (1 - i / 16) : 0; s.visible = s.material.opacity > .01; });
    if (turfT > 0) { turfT -= dt; pv.forEach((v, k) => { if (!v[3]) return; v[1] -= 9 * dt; pp[k * 3] += v[0] * dt; pp[k * 3 + 1] += v[1] * dt; pp[k * 3 + 2] += v[2] * dt; if (pp[k * 3 + 1] < 0) { v[3] = 0; pp[k * 3 + 1] = -99; } }); pg.attributes.position.needsUpdate = true; }
    if (confT > 0) { confT -= dt; for (let i = 0; i < CN; i++) { const v = cv[i], y = i * 3 + 1; if (cp[y] < -50) continue; v[1] = Math.max(-1.5, v[1] - 6 * dt); v[0] *= 1 - 1.1 * dt; v[2] *= 1 - 1.1 * dt; cp[i * 3] += (v[0] + Math.sin(t * 5 + v[3]) * .7) * dt; cp[y] += v[1] * dt; cp[i * 3 + 2] += v[2] * dt; if (cp[y] < .03) { cp[y] = .03; v[0] = v[2] = 0; } } if (confT <= 0) cp.fill(-99); cg.attributes.position.needsUpdate = true; }
  }
  return { goals, ball, ring, board, confetti, puff, step, clearTrail: () => { hist.length = 0; }, set kinds(k) { kindsNow = k; } };
}
