/* 百人一首 かるた駅伝の景色。区間ごとに、道の曲がり・坂・町や海や山を組み立てる（buildLand）。
   道にそった距離 s（その区間の中継所の線が 0、LEG_LEN が次の中継所）と、道の真ん中からの横の位置 side（＋が進む向きの左）で物を置く（at）。
   色だけの物は、近くどうしを1つの形にまとめて軽くする（bag）。景色は区間がかわるたびに作り直し、前のものは dispose で消す。 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LEG_LEN, LEGS, TEAMS } from './karuta-ekiden-core.js?20270101-15';
import { canvasTex, tapeMat, TAPE } from './karuta-ekiden-figure.js?20270101-18';
import { EN, L10 } from './karuta-ekiden-core.js?20270101-15';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const ROAD = 4.6, FROM = -100, TO = LEG_LEN + 100, L = LEG_LEN;
const seeded = n => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
/* 区間ごとの道と空。turn [曲がりの大きさ, 長さ]、y … 高さ、sky … 上・中・地平線・地平線の下の色、fog [色, 近く, 遠く]、sun [色, 強さ, 向き]、crowd … 応援の多さ */
const DAY = { sky: ['#4f9fdc', '#a4d2ef', '#e8f2f4', '#fbe9d2'], fog: [0xcfe4f2, 60, 230], sun: [0xffefd2, 2.4, [-7, 11, -5]], hemi: [0xe6f2ff, 0x9a8f7c, .75] }, NOON = { ...DAY, sky: ['#2f8ddd', '#86c5ef', '#d9eef6', '#eaf2ea'], sun: [0xfff6e2, 2.6, [-5, 13, -3]] };
const SNOW = { sky: ['#7fa9cc', '#b9d1e2', '#e9f0f4', '#f4f7f9'], fog: [0xdfeaf1, 40, 170], sun: [0xf6f4ff, 1.9, [-6, 12, -4]], hemi: [0xeef5ff, 0xb9c2cc, 1] }, LATE = { ...DAY, sky: ['#4a8fd0', '#a9cfe8', '#f6e6cd', '#f8d9ae'], fog: [0xeadfcf, 60, 230], sun: [0xffdda8, 2.6, [-9, 8, -5]] };
const SPEC = [
  { ...DAY, turn: [7, 62], y: () => 0, crowd: .9 }, { ...NOON, turn: [9, 70], y: s => 13 * sm(48, 168, s), crowd: .55 }, { ...NOON, turn: [6, 80], y: () => 0, crowd: .4, bridge: [78, 124] }, { ...NOON, turn: [10, 66], y: s => .5 * Math.sin(clamp(s, 0, L) / L * 6 * Math.PI) ** 2, crowd: .55 }, { ...SNOW, turn: [15, 40], y: s => 27 * sm(8, L - 6, s), crowd: .22 },
  { ...SNOW, turn: [15, 41], y: s => -27 * sm(8, L - 6, s), crowd: .22 }, { ...NOON, turn: [8, 72], y: () => 0, crowd: .4 }, { ...NOON, turn: [10, 60], y: s => 9 * sm(92, 182, s), crowd: .45 }, { ...LATE, turn: [9, 76], y: () => 0, crowd: .6 }, { ...LATE, turn: [5, 70], y: () => 0, crowd: 1 },
];
const tint = (g, c, m) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); if (m) g.applyMatrix4(m); const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const TEX = {}, tex = (k, make) => TEX[k] || (TEX[k] = make()), rep = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
const MATS = {}, std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, ...o }), keep = (k, make) => MATS[k] || (MATS[k] = Object.assign(make(), { userData: { keep: true } }));
const UPV = v3(0, 1, 0), Q = new THREE.Quaternion(), M4 = new THREE.Matrix4();

/* 景色を作る。idx … 区間（0〜9）、ends … 両はしの門の文字 [今の線, 次の線]、last … 次の線がゴールか */
export function buildLand(idx, { ends, last }) {
  const S = SPEC[idx], G = new THREE.Group(), R = seeded(101 + idx * 37), [amp, per] = S.turn, crowd = [], spinners = [];
  const X = s => amp * Math.sin(s / per), Y = S.y, turn = s => Math.atan2(amp / per * Math.cos(s / per), 1), grade = s => Math.atan2(Y(s + .6) - Y(s - .6), 1.2);
  const at = (s, side = 0, y = 0, out = v3()) => { const h = turn(s); return out.set(X(s) + Math.cos(h) * side, Y(s) + y, s - Math.sin(h) * side); };
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = G) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; }, place = (o, s, side, y = 0, yaw = 0) => { at(s, side, y, o.position); o.rotation.y = turn(s) + yaw; G.add(o); return o; };
  const bags = new Map(), flat = keep('flat', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, flatShading: true }));
  function put(g, c, s, side, y = 0, yaw = 0, sc = 1) { const k = Math.floor((s - FROM) / 44); if (!bags.has(k)) bags.set(k, []); const p = at(s, side, y); bags.get(k).push(tint(g, c, M4.compose(p, Q.setFromAxisAngle(UPV, turn(s) + yaw), typeof sc === 'number' ? v3(sc, sc, sc) : sc))); }

  /* 道にそった帯。a・b は横の位置、ya・yb はその高さ（数か、s の関数） */
  const val = (v, s) => (typeof v === 'function' ? v(s) : v);
  function strip(a, b, ya, yb, mat, uv = 6, from = FROM, to = TO) {
    const pos = [], t = [], ix = [], n = Math.ceil((to - from) / 2), p = v3(); for (let i = 0; i <= n; i++) { const s = lerp(from, to, i / n); [[a, ya], [b, yb]].forEach(([x, y], k) => { at(s, val(x, s), val(y, s), p); pos.push(p.x, p.y, p.z); t.push(k * Math.abs(val(b, s) - val(a, s)) / uv, s / uv); }); if (i < n) { const q = i * 2; ix.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(ix); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; G.add(m); return m;
  }
  // 左（k＝1）と右（k＝-1）の帯。内側 a → 外側 b
  const side = (k, a, b, ya, yb, mat, uv, f, t) => (k > 0 ? strip(a, b, ya, yb, mat, uv, f, t) : strip(s => -val(b, s), s => -val(a, s), yb, ya, mat, uv, f, t)), both = (...q) => [1, -1].forEach(k => side(k, ...q));
  const grain = (key, base, dots, n = 4200, z = 1.6) => tex(key, () => { const r = seeded(7); return rep(canvasTex(256, 256, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { g.fillStyle = dots[Math.floor(r() * dots.length)]; g.fillRect(r() * w, r() * h, z, z); } })); });
  const M = {
    road: keep('road', () => std(0xffffff, { map: grain('road', '#6d7178', ['#7d8188', '#5e6268', '#8a8d92'], 5200), roughness: .95 })), white: keep('white', () => std(0xf4f4ee, { roughness: .7 })), curb: keep('curb', () => std(0xd8d6d0)),
    tile: keep('tile', () => std(0xffffff, { map: rep(canvasTex(128, 128, (g, w) => { g.fillStyle = '#cfc7ba'; g.fillRect(0, 0, w, w); g.strokeStyle = '#b3aa9b'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * 32 + (i % 2) * 16, i * 32); g.lineTo(k * 32 + (i % 2) * 16, i * 32 + 32); g.stroke(); } } })) })),
    pave: keep('pave', () => std(0xbfc4bb)), grass: keep('grass', () => std(0xffffff, { map: grain('grass', '#93a862', ['#a3b670', '#849a55', '#b4b87a'], 5200, 2.4) })), sand: keep('sand', () => std(0xffffff, { map: grain('sand', '#e6d6ae', ['#efe1bd', '#d8c698', '#f4ead0']) })), snow: keep('snow', () => std(0xffffff, { map: grain('snow', '#f3f6f9', ['#ffffff', '#e4ebf2', '#dbe4ec'], 3200, 3) })),
    sea: keep('sea', () => std(0xffffff, { map: grain('sea', '#2f86b8', ['#3f97c6', '#2878aa', '#7fc0dc', '#dff2f7'], 1500, 3), roughness: .28, metalness: .1 })), rail: keep('rail', () => std(0xf2f4f5, { roughness: .5 })),
  };
  const BR = S.bridge, onBridge = (s, m = 0) => !!BR && s > BR[0] - m && s < BR[1] + m;
  strip(-ROAD, ROAD, 0, 0, M.road); [1, -1].forEach(k => strip(k > 0 ? ROAD - .5 : -ROAD + .38, k > 0 ? ROAD - .38 : -ROAD + .5, .012, .012, M.white));
  for (let s = FROM; s < TO; s += 8) { const g = new THREE.PlaneGeometry(.14, 3.4); g.rotateX(-Math.PI / 2); g.rotateX(-grade(s)); put(g, '#f4f4ee', s, 0, .016); }
  [0, L].forEach(s => { const m = new THREE.Mesh(new THREE.PlaneGeometry(ROAD * 2 - 1, .32), M.white); m.geometry.rotateX(-Math.PI / 2); m.receiveShadow = true; place(m, s, 0, .018); });

  /* ── 部品 ── */
  const box = new THREE.BoxGeometry(1, 1, 1), roofG = (() => { const g = new THREE.CylinderGeometry(.707, .707, 1, 4, 1, false, Math.PI / 4); g.rotateZ(Math.PI / 2); g.scale(1, .5, 1); g.deleteAttribute('uv'); const h = new THREE.BufferGeometry(), a = .5, p = [[-a, 0, -a], [a, 0, -a], [a, 0, a], [-a, 0, a], [-a, 1, 0], [a, 1, 0]], f = [[3, 2, 5], [3, 5, 4], [1, 0, 4], [1, 4, 5], [0, 3, 4], [2, 1, 5]]; h.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap(i => p[i]), 3)); h.computeVertexNormals(); return h; })();
  function buildings(rows, from = FROM, to = TO, style = 0) {   // 窓のもようのビル。rows … [道からの距離, 高さの最小, 高さの幅, 幅]
    [['#e6ddd0', '#7f9bb0', '#c9bdab'], ['#b9c6cf', '#506c86', '#98a8b4'], style ? ['#8fb4cc', '#d7ecf7', '#6f98b4'] : ['#c98f74', '#6d8799', '#a96f56']].forEach(([wall, glass, edge], k) => {
      const mat = keep(`wall${k}${style}`, () => std(0xffffff, { map: rep(canvasTex(256, 256, (g, w) => { g.fillStyle = wall; g.fillRect(0, 0, w, w); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = edge; g.fillRect(x * 64 + 9, y * 64 + 11, 46, 40); g.fillStyle = (x * 3 + y * 5 + k) % 7 === 0 ? '#ffe9b8' : glass; g.fillRect(x * 64 + 12, y * 64 + 14, 40, 34); g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(x * 64 + 12, y * 64 + 14, 40, 7); } })) })), out = [];
      [1, -1].forEach(d => { for (let s = from + k * 13 + (d > 0 ? 0 : 7); s < to; s += 39) rows.forEach(([far, lo, range, wid], row) => { const s0 = s + row * 8, h = lo + Math.floor(R() * 5) / 5 * range, w = wid + R() * 1.6, g = box.clone(), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round(w / 6), uv.getY(i) * Math.round(h / 8.5 + .6)); g.applyMatrix4(M4.compose(at(s0, d * (ROAD + far + R() * 1.4), h / 2 - .6), Q.setFromAxisAngle(UPV, turn(s0)), v3(12, h + 1.2, w))); out.push(g); put(box.clone(), '#8d8a86', s0, d * (ROAD + far + .7), h + .2, 0, v3(12.6, .5, w + .4)); }); });
      if (out.length) add(mergeGeometries(out), mat);
    });
  }
  function awnings(from = FROM, to = TO) { [1, -1].forEach(k => { for (let s = from; s < to; s += 5.6) { const g = new THREE.BoxGeometry(1.3, .12, 4.6); g.rotateZ(k * -.32); put(g, ['#c4473d', '#2f7f6b', '#d99a2b', '#38629c', '#efe6d4'][Math.floor(R() * 5)], s, k * (ROAD + 5.9), 2.7); } }); }
  function house(s, d, y = 0, big = 1) { const w = (3.6 + R() * 1.4) * big, h = (R() < .5 ? 2.5 : 4.4) * big, c = ['#efe6d6', '#e0cfb4', '#f4f1ea', '#cfd8dc', '#e7d3c4'][Math.floor(R() * 5)], r = ['#7b4a3c', '#4c5c70', '#5e6a54', '#8a5b3a', '#3f4754'][Math.floor(R() * 5)], yaw = (R() - .5) * .2; put(box.clone(), c, s, d, y + h / 2 - .5, yaw, v3(w, h + 1, w * 1.15)); put(roofG.clone(), r, s, d, y + h, yaw + Math.PI / 2, v3(w * 1.4, 1.5 * big, w * 1.25)); const f = d > 0 ? -1 : 1; for (let k = 0; k < h / 2.1 - .3; k++) [-1, 1].forEach(q => { const g = box.clone(); g.scale(.1, .8, .9); g.translate(f * w / 2, 1.5 + k * 1.9, q * w * .27); put(g, '#6f8ca2', s, d, y, yaw); }); }
  function houses(k, from, to, far = 8.6, y = 0, stepS = 6.4) { for (let s = from; s < to; s += stepS + R() * 1.6) { if (onBridge(s, 10)) continue; house(s, k * (ROAD + far + R() * 1.6), val(y, s)); if (R() < .7) house(s + 3, k * (ROAD + far + 8 + R() * 3), val(y, s) + .2, 1.1); } }
  const ico = r => new THREE.IcosahedronGeometry(r, 1);
  function round(s, d, y = 0, c = '#4f8a58', z = 1) { const g = new THREE.CylinderGeometry(.09, .15, 2.6, 6); g.translate(0, 1.2, 0); put(g, '#6d5442', s, d, y, 0, z); [[0, 3.3, 0, .95], [.45, 2.9, .3, .68], [-.45, 3, -.25, .7], [0, 4, .1, .62]].forEach(([a, b, e, q]) => { const l = ico(q); l.translate(a, b, e); put(l, c, s, d, y, R(), z); }); }
  function pine(s, d, y = 0, z = 1) { const lean = (R() - .5) * .5, g = new THREE.CylinderGeometry(.1, .2, 3.6, 6); g.translate(0, 1.7, 0); g.rotateZ(lean * .4); put(g, '#6b4a35', s, d, y, 0, z); [[0, 3.5, 0, 1.25], [.8, 2.8, .3, .85], [-.8, 3, -.3, .9], [.1, 4.2, .1, .8]].forEach(([a, b, e, q]) => { const l = ico(q); l.scale(1, .42, 1); l.translate(a - lean * 1.2, b, e); put(l, R() < .5 ? '#3c7148' : '#467f52', s, d, y, R() * 3, z); }); }
  function cedar(s, d, y = 0, z = 1, snow = 0) { const g = new THREE.CylinderGeometry(.12, .2, 2, 5); g.translate(0, .6, 0); put(g, '#5c4636', s, d, y, 0, z); [[2.2, 1.5, 2.6], [3.7, 1.2, 2.3], [5.1, .85, 2.1]].forEach(([h, r, q], i) => { const c = new THREE.ConeGeometry(r, q, 7); c.translate(0, h, 0); put(c, ['#2f5d43', '#35684b', '#3c7354'][i], s, d, y, R(), z); if (snow) { const w = new THREE.ConeGeometry(r * .62, q * .5, 7); w.translate(0, h + q * .28, 0); put(w, '#f4f8fb', s, d, y, 0, z); } }); }
  function lamps(gap = 13) { [1, -1].forEach(k => { for (let s = FROM + 10; s < TO; s += gap) { const c = new THREE.CylinderGeometry(.045, .06, 5, 6), b = new THREE.SphereGeometry(.2, 8, 6); put(c, '#59636e', s + (k > 0 ? 0 : 6), k * (ROAD + .9), 2.6); put(b, '#eef0ea', s + (k > 0 ? 0 : 6), k * (ROAD + .9), 5.15); } }); }
  const walk = (k = 0) => (k ? [k] : [1, -1]).forEach(d => { side(d, ROAD, ROAD + .25, .14, .14, M.curb); side(d, ROAD + .25, ROAD + 5.4, .15, .15, M.tile, 3); });
  const shoulder = (mat, k = 0) => (k ? [k] : [1, -1]).forEach(d => side(d, ROAD, ROAD + 5.4, .04, .1, mat));
  function guard(k, from, to, far = .35) { for (let s = from; s < to; s += 3) { const p = new THREE.CylinderGeometry(.05, .05, .8, 6), b = box.clone(); put(p, '#e9edf0', s, k * (ROAD + far), .4); b.rotateX(0); b.applyMatrix4(new THREE.Matrix4().compose(v3(), Q.setFromAxisAngle(v3(1, 0, 0), -grade(s + 1.5)), v3(.07, .24, 3.1))); put(b, '#f4f6f7', s + 1.5, k * (ROAD + far), .68); } }

  /* ── 区間ごとの景色 ── */
  const make = [
    () => { walk(); both(ROAD + 5.4, 75, .1, .1, M.pave); buildings([[12.4, 6, 15, 11], [27, 18, 28, 17]]); awnings(); [1, -1].forEach(k => { for (let s = FROM + 4; s < TO; s += 13) round(s + (k > 0 ? 0 : 6), k * (ROAD + 4.4), .1); }); lamps(); },
    () => { walk(); both(ROAD + 5.4, 75, .1, .1, M.pave); buildings([[12.4, 6, 9, 11], [28, 10, 14, 15]], FROM, 40); awnings(FROM, 40); [1, -1].forEach(k => { houses(k, 46, TO, 9.4); for (let s = 44; s < TO; s += 11) round(s + (k > 0 ? 0 : 5), k * (ROAD + 4.6), .1, '#5d9a58', .9); }); lamps(17); },
    () => {   // 左が海。松並木の先に砂浜。途中で川の河口を大きな橋でわたる
      const dip = s => (onBridge(s) ? -3.2 : .1); side(1, ROAD + 1.4, ROAD + 5.4, dip, dip, M.grass); side(1, ROAD + 5.4, 26, dip, s => (onBridge(s) ? -3.2 : -1.1), M.sand); side(1, 26, 150, -1.15, -1.3, M.sea, 14); side(-1, ROAD + 1.4, ROAD + 5.4, dip, dip, M.grass); side(-1, ROAD + 5.4, 80, dip, dip, M.grass); shoulderShort(); const w = strip(-80, 60, -1.7, -1.7, M.sea, 14, BR[0] - 1, BR[1] + 1); w.receiveShadow = false;
      for (let s = FROM; s < TO; s += 6.5) { if (onBridge(s, 6)) continue; pine(s + R() * 2, ROAD + 6.5 + R() * 4, -.2, .9 + R() * .35); if (R() < .5) pine(s + R() * 4, -(ROAD + 6 + R() * 3), .1, 1); } houses(-1, FROM, TO, 13); guard(1, FROM, TO, 1.2);
      [1, -1].forEach(k => { for (let s = BR[0]; s < BR[1]; s += 2.3) { put(box.clone(), '#dfe8ee', s, k * (ROAD + 1.3), .5, 0, v3(.12, 1.1, .12)); } put2(BR[0], BR[1], k); }); for (let s = BR[0] + 7; s < BR[1]; s += 15) put(box.clone(), '#b9c0c4', s, 0, -1.8, 0, v3(ROAD * 2 + 1.5, 3.4, 1.6)); strip(-ROAD - 1.5, ROAD + 1.5, -.12, -.12, M.curb, 6, BR[0], BR[1]);
      // 沖の小舟と、波打ちぎわ
      side(1, 25.4, 26.6, -1.0, -1.08, M.white); [[30, 60], [95, 48], [150, 72], [190, 52], [230, 80]].forEach(([s, d]) => { const h = new THREE.ConeGeometry(.9, 4.2, 4); h.rotateX(Math.PI / 2); h.scale(1, .4, 1); put(h, '#8a5b3a', s, d, -.9); const f = new THREE.PlaneGeometry(2, 3); put(f, '#fffdf4', s, d, 1.1, .7); const f2 = new THREE.PlaneGeometry(2, 3); put(f2, '#fffdf4', s, d, 1.1, .7 + Math.PI); });
    },
    () => { walk(); both(ROAD + 5.4, 75, .1, .1, M.grass); [1, -1].forEach(k => { houses(k, FROM, TO, 8.8); for (let s = FROM + 3; s < TO; s += 15) (k > 0 ? pine : round)(s, k * (ROAD + 4.6), .1); }); lamps(19); },
    () => mountain(1), () => mountain(-1),
    () => {   // みかん畑と家。遠くに山
      shoulder(M.grass); both(ROAD + 5.4, 75, .1, s => 5 + 1.5 * Math.sin(s / 17), M.grass); [1, -1].forEach(k => { for (let s = FROM; s < TO; s += 4.6) for (let r = 0; r < 4; r++) { const d = ROAD + 8 + r * 4.4 + R() * .6; if (Math.sin(s / 21 + k) > .55 && r < 2) continue; const g = ico(1.25); g.scale(1, .85, 1); const yy = (d - ROAD - 5.4) / 70 * 5; put(g, '#4c8a43', s + r, k * d, yy + .9, R()); for (let q = 0; q < 6; q++) { const a = R() * 6.28, h = R() * .9, o = new THREE.OctahedronGeometry(.17); o.translate(Math.cos(a) * 1.12, .9 + h, Math.sin(a) * 1.12); put(o, '#ff9a1f', s + r, k * d, yy, 0); } } }); for (let s = FROM + 12; s < TO; s += 30) { house(s, ROAD + 9.6, .2); house(s + 15, -(ROAD + 9.6), .2); } },
    () => {   // 右が海ぞい → 後半は坂の町
      walk(1); shoulder(M.grass, -1); side(1, ROAD + 5.4, 75, .1, 3, M.grass); side(-1, ROAD + 5.4, 26, .05, s => -1.1 - Y(s) * .9, M.sand); side(-1, 26, 130, s => -1.15 - Y(s), s => -1.3 - Y(s), M.sea, 14); houses(1, FROM, TO, 9); for (let s = FROM; s < TO; s += 7) { if (s < 90) pine(s, -(ROAD + 6.5 + R() * 3), 0, 1); else if (R() < .8) round(s, -(ROAD + 5.6), 0, '#5d9a58'); if (R() < .4) round(s, ROAD + 5, .1); } guard(-1, FROM, 90, 1); lamps(21);
    },
    () => { walk(); both(ROAD + 5.4, 75, .1, .1, M.pave); [1, -1].forEach(k => { houses(k, FROM, 95, 9); for (let s = FROM + 2; s < TO; s += 12) round(s + (k > 0 ? 0 : 6), k * (ROAD + 4.4), .1, k > 0 ? '#5a9450' : '#b98a3a'); }); buildings([[13, 7, 11, 11], [28, 12, 16, 15]], 104); awnings(104); lamps(15); },
    () => { walk(); both(ROAD + 5.4, 75, .1, .1, M.pave); buildings([[12.6, 15, 16, 12], [28, 34, 34, 18]], FROM, TO, 1); awnings(); [1, -1].forEach(k => { for (let s = FROM + 4; s < TO; s += 13) round(s + (k > 0 ? 0 : 6), k * (ROAD + 4.4), .1, '#d1a02c'); }); lamps(); },
  ];
  function shoulderShort() { [1, -1].forEach(k => side(k, ROAD, ROAD + 1.45, .03, .06, M.curb)); }
  function put2(a, b, k) { for (let s = a; s < b; s += 4) [.55, 1.05].forEach(y => put(box.clone(), '#dfe8ee', s + 2, k * (ROAD + 1.3), y, 0, v3(.08, .08, 4.1))); }
  function mountain(dir) {   // 左は山の斜面、右は谷。杉林と雪
    shoulder(M.snow); side(1, ROAD + 5.4, 14, .1, 3.2, M.snow); side(1, 14, 60, 3.2, 34, M.snow, 9); side(-1, ROAD + 5.4, 16, .05, -3.4, M.snow); side(-1, 16, 80, -3.4, -30, M.snow, 9); guard(-1, FROM, TO, .5);
    for (let s = FROM; s < TO; s += 3.1) { for (let r = 0; r < 3; r++) { if (R() < .22) continue; const d = 14.5 + r * 6 + R() * 4; cedar(s + R() * 2.4, d, 3 + (d - 14) * .67, .9 + R() * .5, R() < .6); } if (R() < .8) { const d = 13 + R() * 12; cedar(s + R() * 2, -d, -1.8 - (d - 10) * .45, .9 + R() * .4, R() < .5); } if (R() < .28) { const g = ico(.5 + R() * .5); g.scale(1.2, .7, 1); put(g, R() < .5 ? '#8b9097' : '#a3a8ad', s, ROAD + 5 + R() * 1.6, .2, R() * 3); } }
    if (dir < 0) [40, 118].forEach(s => { house(s, ROAD + 7.6, .8, .85); });
    // 芦ノ湖側のはし（5区の終わり・6区のはじめ）：湖と赤い鳥居
    const e = dir > 0 ? L + 34 : -34; [-1.5, 1.5].forEach(q => put(new THREE.CylinderGeometry(.18, .2, 5, 8), '#cf3b2a', e + q, -(ROAD + 6.4), 1.6)); put(box.clone(), '#cf3b2a', e, -(ROAD + 6.4), 4.2, 0, v3(.4, .4, 5.2)); put(box.clone(), '#cf3b2a', e, -(ROAD + 6.4), 3.3, 0, v3(.28, .28, 4)); 
  }
  make[idx]();

  /* ── 応援の動物たち ── 同じ形をたくさん並べる。道にそって区切り、近くだけ描く */
  const fans = [];   // 前の列の位置 [道のり, 横]（吹き出しを出すため）
  {
    const KIND = [['#fbfbf8', '#202027'], ['#f7b23a', '#b7501d'], ['#f3efe6', '#e8a9b4'], ['#a9744a', '#7a4e30'], ['#e58b3c', '#fff1d8']], COAT = ['#c33d4c', '#2f5fa8', '#3a8a63', '#e0a32c', '#6e4a96', '#e9e2d4', '#33405a', '#d9779a'], spots = [];
    [1, -1].forEach(k => { for (let s = -46; s < L + 58; s += .92) { const near = Math.min(Math.abs(s), Math.abs(s - L)) < 24, p = near ? Math.max(.75, S.crowd) : S.crowd * (Math.sin(s * .13 + k) > -.2 ? 1 : .4); if (onBridge(s, 1) || R() > p) continue; spots.push([s + R() * .3, k * (ROAD + .95 + R() * .3)]); fans.push(spots[spots.length - 1]); if (R() < p * .75) spots.push([s + .4 + R() * .3, k * (ROAD + 1.95 + R() * .4)]); } });
    const geo = tex('crowd', () => {
      const ball = (r, x, y, z, w, h) => { const g = new THREE.SphereGeometry(r, w, h); g.translate(x, y, z); return g; }, body = new THREE.CapsuleGeometry(.21, .34, 2, 8), pole = new THREE.BoxGeometry(.018, .56, .018), cloth = new THREE.PlaneGeometry(.34, .22); body.translate(0, .4, 0); pole.translate(.3, .98, .2); cloth.translate(.48, 1.15, .2);
      const list = [ball(.28, 0, 1.02, 0, 11, 8), mergeGeometries([-1, 1].map(q => ball(.095, q * .19, 1.24, 0, 6, 5))), mergeGeometries([ball(.036, .1, 1.02, .25, 5, 4), ball(.036, -.1, 1.02, .25, 5, 4), ball(.034, 0, .95, .28, 5, 4)]), body, pole, cloth]; list.forEach(g => { g.userData.keep = true; }); return list;
    });
    const mats = [M.c0 = keep('c0', () => std(0xffffff, { roughness: .7 })), M.c0, keep('c2', () => std(0x1d1712, { roughness: .4 })), M.c0, keep('c4', () => std(0x8a6a44)), keep('flag', () => std(0xffffff, { side: THREE.DoubleSide, map: canvasTex(96, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#e2417a'; for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 - Math.PI / 2; g.beginPath(); g.arc(w / 2 + Math.cos(a) * 12, h / 2 + Math.sin(a) * 12, 9, 0, 7); g.fill(); } g.fillStyle = '#ffd84a'; g.beginPath(); g.arc(w / 2, h / 2, 6, 0, 7); g.fill(); }) }))], BLOCK = 34, c = new THREE.Color();
    for (let c0 = -46; c0 < L + 58; c0 += BLOCK) [0, 1].forEach(half => {
      const mine = spots.filter(([s], i) => i % 2 === half && s >= c0 && s < c0 + BLOCK); if (!mine.length) return; const g = new THREE.Group(), ms = geo.map((q, k) => { const i = new THREE.InstancedMesh(q, mats[k], mine.length); i.frustumCulled = false; g.add(i); return i; });
      mine.forEach(([s, d], i) => { const kd = KIND[Math.floor(R() * KIND.length)], z = .86 + R() * .28; M4.compose(at(s, d, .15), Q.setFromAxisAngle(UPV, turn(s) + (d > 0 ? -1 : 1) * Math.PI / 2 + (R() - .5) * .7), v3(z, z, z)); ms.forEach(m => m.setMatrixAt(i, M4)); if (R() < .4) { M4.scale(v3(0, 0, 0)); ms[4].setMatrixAt(i, M4); ms[5].setMatrixAt(i, M4); } ms[0].setColorAt(i, c.set(kd[0])); ms[1].setColorAt(i, c.set(kd[1])); ms[3].setColorAt(i, c.set(COAT[Math.floor(R() * COAT.length)])); });
      g.userData = { half, s: c0 + BLOCK / 2 }; G.add(g); crowd.push(g);
    });
  }
  /* ── 中継所・スタート・ゴールの門、のぼり、テント ── */
  function gate(s, word, color) {
    const g = new THREE.Group(); [-1, 1].forEach(k => { const m = add(new THREE.CylinderGeometry(.14, .14, 4.6, 12), M.white, k * (ROAD + .3), 2.3, 0, g); m.castShadow = true; });
    const t = canvasTex(1024, 128, (c, w, h) => { c.fillStyle = color; c.fillRect(0, 0, w, h); c.fillStyle = '#ffd84a'; c.fillRect(0, 0, w, 8); c.fillRect(0, h - 8, w, 8); c.fillStyle = '#fff'; c.font = '900 78px "Noto Sans JP", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(word, w / 2, h / 2 + 4); });
    [0, Math.PI].forEach(y => { const m = add(new THREE.PlaneGeometry(ROAD * 2 + .7, 1.2), std(0xffffff, { map: t }), 0, 4.1, y ? -.02 : .02, g); m.rotation.y = y; }); return place(g, s, 0);
  }
  const red = w => /スタート|ゴール|START|FINISH/.test(w); ends.forEach((w, i) => gate(i * L, w, red(w) ? '#b82343' : '#1b4f8f'));
  const pole = new THREE.CylinderGeometry(.025, .025, 2.7, 6), sheet = new THREE.PlaneGeometry(.55, 1.9); [-1, 1].forEach(k => TEAMS.forEach((T, i) => [-20, L - 22].forEach(s0 => { const g = new THREE.Group(); add(pole, M.white, 0, 1.35, 0, g); add(sheet, keep(`nobori${T.id}${T.name}`, () => std(0xffffff, { side: THREE.DoubleSide, map: canvasTex(96, 320, (c, w, h) => { c.fillStyle = T.color; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = '900 62px "Noto Sans JP", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; if (EN) { c.font = '900 76px "Noto Sans JP", sans-serif'; c.translate(w / 2, h / 2); c.rotate(Math.PI / 2); c.fillText(T.name.toUpperCase(), 0, 4); } else [...T.name].forEach((q, n, a) => c.fillText(q, w / 2, h * (n + .5) / a.length * .9 + h * .05)); }) })), .3, 1.65, 0, g); place(g, s0 + i * 3.4, k * (ROAD + .55), .15); })));
  [-1, 1].forEach(k => [6, 11, 16, L + 6, L + 11, L + 16].forEach(s => { const r = new THREE.ConeGeometry(2.3, 1, 4); r.rotateY(Math.PI / 4); put(r, '#ffffff', s, k * (ROAD + 4), 3.15); [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]].forEach(([x, z]) => { const p = new THREE.CylinderGeometry(.04, .04, 2.7, 6); p.translate(x, 1.25, z); put(p, '#cfd3d6', s, k * (ROAD + 4), .1); }); }));
  let tape = null; if (last) { tape = place(new THREE.Mesh(new THREE.PlaneGeometry(6, TAPE.w, 32, 1), tapeMat(true)), L, 0, TAPE.y); tape.material.userData.keep = tapeMat(false).userData.keep = true; }

  bags.forEach(l => { const m = add(mergeGeometries(l), flat); m.castShadow = true; });
  /* ── 遠くの景色 ── カメラについてくるので、近づいても大きさは変わらない */
  const back = new THREE.Group(), far = (g, c, x, y, z) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c, fog: false })); m.position.set(x, y, z); back.add(m); return m; };
  const hill = (a, dist, w, h, c, n = 5) => { const g = new THREE.ConeGeometry(w, h, n); g.rotateY(R() * 3); far(g, c, Math.sin(a) * dist, h / 2 - 9, Math.cos(a) * dist); };
  if ([2, 3, 6, 7].includes(idx)) {   // 白い雪をかぶった富士山
    const a = [2, 3].includes(idx) ? -.16 : Math.PI + .5, d = 330, fuji = (r0, r1, h, y, c) => far(new THREE.CylinderGeometry(r0, r1, h, 28), c, Math.sin(a) * d, y, Math.cos(a) * d); fuji(27, 92, 44, 12, '#7f9fc4'); fuji(9, 27.2, 25, 46.4, '#ffffff'); for (let k = 0; k < 9; k++) { const q = new THREE.ConeGeometry(6, 16, 5); q.rotateX(Math.PI); const b = k / 9 * 6.28; far(q, '#ffffff', Math.sin(a) * d + Math.cos(b) * 28, 28, Math.cos(a) * d + Math.sin(b) * 28); }
  }
  if ([3, 6].includes(idx)) for (let k = 0; k < 16; k++) hill(k / 16 * 6.28 + R() * .3, 300, 60 + R() * 30, 24 + R() * 16, ['#9db6c6', '#8caaba'][k % 2]);
  if ([4, 5].includes(idx)) for (let k = 0; k < 22; k++) hill(k / 22 * 6.28 + R() * .2, 260 + R() * 60, 60 + R() * 34, 62 + R() * 46, ['#c3d3df', '#b1c5d4', '#d6e2ea'][k % 3], 6);
  if ([0, 9].includes(idx)) for (let k = 0; k < 40; k++) { const a = k / 40 * 6.28, h = 24 + R() * 44; far(new THREE.BoxGeometry(18 + R() * 12, h, 14), ['#b4c9d9', '#a7bfd1', '#c3d4e0'][k % 3], Math.sin(a) * 300, h / 2 - 8, Math.cos(a) * 300); }
  return { idx, group: G, back, crowd, fans, S, at, turn, Y, grade, tape, dispose() { [G, back].forEach(r => r.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose(); if (o.material && !o.material.userData.keep) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } })); } };
}
export const gateWords = (first, legs, k) => {   // k 番目の区間の、はじめと終わりの門の文字
  const l = LEGS[first + k], n = LEGS[first + k + 1]; return [k === 0 ? L10(`${l.from}　スタート`, `START  ${l.from}`) : l.id === 6 ? L10('芦ノ湖　復路スタート', 'RETURN START  Lake Ashi') : L10(`${l.from}中継所`, `${l.from} Relay Station`), k === legs - 1 ? L10(`${l.to}　ゴール`, `FINISH  ${l.to}`) : n && n.id === 6 ? L10('芦ノ湖　往路ゴール', 'OUTWARD FINISH  Lake Ashi') : L10(`${l.to}中継所`, `${l.to} Relay Station`)];
};
