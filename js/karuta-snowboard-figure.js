/* 百人一首 かるたスノーボードの選手（パンダ・ライオン・ペンギン・ひつじ・ウサギ）と板。体の作りと質感は、かるたフィギュア（js/karuta-figure.js）の体を写して、スノーボードの服に着せかえた
   （そのファイルは使わない・変えない）。
   座標：板の真ん中が原点、y が板の上向き、＋x が板の先（ノーズ）、＋z がつま先側（体の正面）。左足が前のレギュラースタンス。
   ・足（ブーツ）は板に固定。腰の位置を決めると、ひざの曲がりは逆算（ik）で決まるので、足が板からはなれない。
   ・腕は「肩から見た手の位置」で決める。グラブのときは、手の行き先を板のふちに変える（g）。とどかないときは、腰と胴のほうを板へ寄せる。
   ・動きはすべて行きすぎないばね（glide）。急に飛ばない。 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const R = .37, THIGH = .25, SHIN = .24, UPARM = .235, FORE = .235, FOOT = .215, ANKLE = .135, BOARD = { half: .64, wide: .14 };
const SHOULDER = [.215, .33], HIPX = .1, LEG = THIGH + SHIN, ARM = UPARM + FORE;
export const mats = {}, GEO = {};

export function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
export function makeMats() {
  if (mats.pandaW) return;
  const fur = (color, sheenColor, roughness = .62, sheen = .35) => new THREE.MeshPhysicalMaterial({ color, roughness, sheen, sheenColor, sheenRoughness: .5, clearcoat: .15, clearcoatRoughness: .5 });
  const gloss = (color, roughness = .2) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 1, clearcoatRoughness: .08 });
  const cloth = (color, map = null) => new THREE.MeshPhysicalMaterial({ color, map, roughness: .58, sheen: .6, sheenColor: 0xffffff, sheenRoughness: .5, clearcoat: .12, clearcoatRoughness: .5 });
  mats.pandaW = fur(0xf4f4f0, 0xffffff, .6); mats.pandaB = fur(0x202027, 0x6a6a78, .5); mats.lion = fur(0xf7b23a, 0xffcf70, .55);
  mats.mane = [fur(0xd9692a, 0xff9a50, .42), fur(0xc2531d, 0xff8040, .42), fur(0xea8a35, 0xffb060, .42)];
  mats.pengB = fur(0x25324e, 0x7f95c8, .48); mats.pengW = fur(0xfbfbf8, 0xffffff, .6); mats.beak = gloss(0xffa21f, .32); mats.beakLow = gloss(0xe9791a, .35);
  mats.wool = [fur(0xfffaf0, 0xffffff, .85, .6), fur(0xf3eadb, 0xffffff, .85, .6)]; mats.sheep = fur(0xe9bd96, 0xffe6d0, .6); mats.sheepIn = fur(0xeba79a, 0xffd0c8, .6); mats.browS = fur(0x9a7458, 0xffffff, .6);
  mats.rabbit = fur(0xe2cdbd, 0xffffff, .6); mats.rabbitIn = fur(0xf5a9b4, 0xffd6dc, .6); mats.noseP = gloss(0xf0788c, .3); mats.browR = fur(0xa58d7e, 0xffffff, .6); mats.tooth = gloss(0xffffff, .3);
  mats.earIn = fur(0xf9d68f, 0xffffff, .6); mats.muzzle = fur(0xfff1d8, 0xffffff, .6); mats.noseL = gloss(0x4a2a1a, .25);
  mats.eyeWhite = gloss(0xffffff, .15); mats.iris = gloss(0x7a4318, .15); mats.pupil = gloss(0x150b06, .1); mats.shine = new THREE.MeshBasicMaterial({ color: 0xffffff }); mats.browL = fur(0x7a3410, 0xff9050, .5);
  mats.mouth = new THREE.MeshStandardMaterial({ color: 0x3a1c12, roughness: .6 }); mats.mouthIn = new THREE.MeshStandardMaterial({ color: 0x5a1f1c, roughness: .7 }); mats.tongue = new THREE.MeshStandardMaterial({ color: 0xff7f90, roughness: .7 });
  mats.cheek = new THREE.MeshStandardMaterial({ color: 0xff8f9e, roughness: .9, transparent: true, opacity: .55, depthWrite: false });
  // 上着：フード付きの長めの防寒着。赤（青）と白の2色。境目は波の形で、同じ系統の色の波と細いたてじまを重ねる（文字やマークは入れない）
  const wave = (main, light, dark, n, low) => canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = main; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) { const y = h * (i + .35) / n, t = h / n * .52, f = (x, o) => y + o + Math.sin(x / w * 6.283 * 2 + i * 1.9) * h * .075 + Math.sin(x / w * 6.283 + i * 2.7) * h * .06; g.fillStyle = i % 2 ? light : dark; g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, f(x, 0)); for (let x = w; x >= 0; x -= 16) g.lineTo(x, f(x, t * (.7 + .3 * Math.sin(x / w * 6.283 + i)))); g.fill(); }
    const edge = x => h * (1 - low) + Math.sin(x / w * 6.283 * 2 + .6) * h * .05; [[-h * .045, dark], [0, '#f6f5f1']].forEach(([o, c]) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 16) g.lineTo(x, edge(x) + o); g.lineTo(w, h); g.fill(); });   // 下のほうは白
    g.fillStyle = 'rgba(0,0,0,.1)'; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 3, h);
  });
  const shell = (color, map = null) => new THREE.MeshPhysicalMaterial({ color, map, roughness: .66, sheen: .2, sheenColor: 0xffffff, sheenRoughness: .6, side: THREE.DoubleSide });
  mats.wear = [
    { jacket: shell(0xffffff, wave('#e02a24', '#ee4632', '#c81c20', 5, .42)), sleeve: shell(0xffffff, wave('#e02a24', '#ee4632', '#c81c20', 4, .5)), panel: shell(0xe5352b), dark: shell(0xa3141a) },
    { jacket: shell(0xffffff, wave('#1c5fd0', '#3a80ea', '#1449ac', 5, .42)), sleeve: shell(0xffffff, wave('#1c5fd0', '#3a80ea', '#1449ac', 4, .5)), panel: shell(0x2b6cdc), dark: shell(0x0f3482) },
    // ペンギンは黄・ひつじは緑・ウサギは紫
    ...[['#f2b705', '#ffd23c', '#d99a00', 0xf0b400, 0x9a6a00], ['#1f9a5a', '#3cbf78', '#157645', 0x25a463, 0x0d5432], ['#8a4bd0', '#a86ee8', '#6b32ad', 0x9354d8, 0x4a2080]].map(([a, b, c, p, d]) => ({ jacket: shell(0xffffff, wave(a, b, c, 5, .42)), sleeve: shell(0xffffff, wave(a, b, c, 4, .5)), panel: shell(p), dark: shell(d) })),
  ];
  // ポケットなどの布：ふちの縫い目と、ふたの下にできる影を絵で入れる
  const sewn = (color, thread, shade) => canvasTex(256, 160, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h); if (shade) { const q = g.createLinearGradient(0, h * .28, 0, h * .62); q.addColorStop(0, 'rgba(0,0,0,.4)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, h * .28, w, h); }
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 6; g.strokeRect(1, 1, w - 2, h - 2); g.strokeStyle = thread; g.lineWidth = 3; g.setLineDash([9, 6]); g.strokeRect(13, 13, w - 26, h - 26);
  });
  ['#e5352b', '#2b6cdc', '#f0b400', '#25a463', '#9354d8'].forEach((c, i) => Object.assign(mats.wear[i], { pocket: shell(0xffffff, sewn(c, ['#a81a1a', '#1246a4', '#8a5f00', '#0d5a34', '#542495'][i], true)), flap: shell(0xffffff, sewn('#f6f5f1', '#a9adb5')) }));
  mats.wear.forEach(w => Object.assign(w, { white: shell(0xf6f5f1), pants: shell(0x1d2842), knit: shell(0x18223c), glove: shell(0x15161b), boot: shell(0x7b8883), sole: shell(0xb9c1bb) }));
  // 板：表（ビンディング側）は落ち着いた色、裏は空中で見えるので大きな絵
  const base = (bg, a, b, text) => canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? a : b; g.beginPath(); g.moveTo(i * 128 - 90, h); g.lineTo(i * 128 + 10, 0); g.lineTo(i * 128 + 52, 0); g.lineTo(i * 128 - 48, h); g.fill(); }
    g.font = '900 170px "Noto Serif JP", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 22; g.lineJoin = 'round'; g.strokeStyle = bg; g.fillStyle = '#fff'; [...text].forEach((c, i) => { const x = w * (.2 + i * .2); g.strokeText(c, x, h / 2 + 6); g.fillText(c, x, h / 2 + 6); });
  });
  const deck = (bg, l) => canvasTex(512, 128, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = l; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(i % 2 ? 40 + i * 10 : w - 40 - i * 10, h / 2, 44 - i * 9, 0, 7); g.globalAlpha = .35 + i * .12; g.fill(); } g.globalAlpha = 1; });
  const BB = [['#c81e46', '#ffb3c6', '#ff6f91', '#3a1420', '#ff8fae'], ['#123a8c', '#ffc21a', '#2f8be0', '#16244a', '#ffc21a'], ['#1d2a48', '#ffd23c', '#5f7fc4', '#1d2436', '#ffd23c'], ['#12633c', '#c9f2a8', '#3cbf78', '#123826', '#a8e6b8'], ['#5a2a9c', '#ffc2e6', '#a86ee8', '#2c1648', '#ffb3dc']];
  mats.board = BB.map(b => ({ base: new THREE.MeshPhysicalMaterial({ map: base(b[0], b[1], b[2], '百人一首'), roughness: .3, clearcoat: .8, clearcoatRoughness: .15 }), deck: new THREE.MeshPhysicalMaterial({ map: deck(b[3], b[4]), roughness: .45, clearcoat: .4 }), bind: new THREE.MeshStandardMaterial({ color: 0x1c1d24, roughness: .55 }) }));
  mats.snow = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 }); mats.star = new THREE.MeshBasicMaterial({ color: 0xffd23a, toneMapped: false });
  mats.sleeveOf = i => mats.wear[i];
}

/* ── 形の部品（かるたフィギュアと同じ作り方） ── */
function limbGeo(pts, seg = 26) { const open = seg === 48, c = new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y))), p = c.getPoints(56); p.forEach(v => { v.x = Math.max(0, v.x); }); if (!open) { p[0].x = 0; p[p.length - 1].x = 0; } return new THREE.LatheGeometry(p, seg); }
// 関節の上下で、骨0（付け根側）から骨1（先側）へなめらかに重みを移す
function skinGeo(pts, joint) {
  const g = limbGeo(pts), n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const u = clamp((-g.attributes.position.getY(i) - joint) / .12 + .5, 0, 1), w = u * u * (3 - 2 * u); si[i * 4 + 1] = 1; sw[i * 4] = 1 - w; sw[i * 4 + 1] = w; }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); return g;
}
function skinLimb(up, low, geo, mat, ball) {
  up.updateWorldMatrix(true, true); const m = new THREE.SkinnedMesh(geo, mat); m.castShadow = true; m.frustumCulled = false; up.add(m); m.updateMatrixWorld(true);
  m.bind(new THREE.Skeleton([up, low])); const b = new THREE.Mesh(ball, mat); b.castShadow = true; low.add(b);
}
const _inv = new THREE.Matrix4(), _mm = new THREE.Matrix4(), _Z = v3(0, 0, 1);
export function bake(group) {
  group.updateMatrixWorld(true); _inv.copy(group.matrixWorld).invert(); const by = new Map();
  group.traverse(o => { if (o.isMesh) { _mm.multiplyMatrices(_inv, o.matrixWorld); let g = o.geometry.clone(); g.applyMatrix4(_mm); if (g.index) g = g.toNonIndexed(); if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(g); } });
  [...group.children].forEach(c => group.remove(c));
  by.forEach((list, mat) => { const m = new THREE.Mesh(mergeGeometries(list, false), mat); m.castShadow = !mat.isMeshBasicMaterial; group.add(m); list.forEach(g => g.dispose()); });
}
function onFace(parent, dir, depth) { const n = v3(...dir).normalize(), g = new THREE.Group(); g.position.copy(n).multiplyScalar(depth); g.quaternion.setFromUnitVectors(_Z, n); parent.add(g); return g; }
function part(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m; }
function eye(parent, dir, depth, s, wr = 1) {
  const g = onFace(parent, dir, depth), U = GEO.round;
  part(g, U, mats.eyeWhite, 0, 0, 0, s * wr, s * 1.12 * wr, s * .42); part(g, U, mats.iris, 0, -s * .04, s * .16, s * .78, s * .9, s * .34); part(g, U, mats.pupil, 0, -s * .06, s * .3, s * .42, s * .5, s * .22);
  part(g, U, mats.shine, s * .26, s * .3, s * .44, s * .26, s * .28, s * .08); part(g, U, mats.shine, -s * .22, -s * .3, s * .42, s * .13, s * .13, s * .05);
}
function expressions(head, o) {
  const groups = {};
  ['normal', 'happy', 'sad'].forEach(k => {
    const g = new THREE.Group(); head.add(g); groups[k] = g; g.visible = k === 'normal';
    [-1, 1].forEach(s => { const up = k === 'happy' ? .05 : k === 'sad' ? .03 : 0, bg = onFace(g, [s * o.browX * (k === 'sad' ? .9 : 1), o.browY + up, 1], o.browD), b = part(bg, GEO.round, o.browM, 0, 0, 0, o.browL, .016, .02); b.rotation.z = k === 'happy' ? s * .12 : k === 'sad' ? -s * .55 : s * .1; });
    if (o.beak) {   // くちばし：うれしいと下が開く
      const mg = onFace(g, [0, -.2, 1], R * .98), low = part(mg, GEO.round, mats.beakLow, 0, k === 'happy' ? -.05 : -.02, .02, .05, .02, .062); low.rotation.x = k === 'happy' ? .45 : .1; if (k === 'happy') part(mg, GEO.round, mats.tongue, 0, -.028, .02, .034, .014, .045);
    } else if (k === 'happy') {
      const mg = onFace(g, [0, (o.mouthY2 ?? o.mouthY) - .02, 1], (o.mouthD2 ?? o.mouthD) * 1.003); mg.add(new THREE.Mesh(new THREE.CircleGeometry(o.mouthW * 1.25, 20, Math.PI, Math.PI), mats.mouthIn));
      const tg = new THREE.Mesh(new THREE.CircleGeometry(o.mouthW * .62, 16, Math.PI, Math.PI), mats.tongue); tg.position.set(0, -o.mouthW * .55, .002); tg.scale.y = .7; mg.add(tg);
    } else {
      const sad = k === 'sad', mg = onFace(g, [0, (sad ? o.mouthY2 ?? o.mouthY : o.mouthY) - (sad ? .05 : 0), 1], sad ? o.mouthD2 ?? o.mouthD : o.mouthD), m = new THREE.Mesh(new THREE.TorusGeometry(sad ? o.mouthW * .8 : o.mouthW, .007, 6, 16, Math.PI * .8), mats.mouth);
      m.rotation.z = sad ? Math.PI * .1 : Math.PI + Math.PI * .1; mg.add(m);
    }
  });
  return groups;
}
function lids(head, o) {   // まばたき：顔と同じ色のまぶたを上から下ろす
  return [-1, 1].map(sd => {
    const g = onFace(head, [sd * o.x, o.y, 1], o.d), h = o.s * 1.12 * o.wr * 1.08, pv = new THREE.Group(); pv.position.y = h; g.add(pv); pv.scale.y = .001; pv.visible = false;
    part(pv, GEO.round, o.mat, 0, -h, 0, o.s * o.wr * 1.08, h, o.s * .58).castShadow = false; return pv;
  });
}
// 上着の断面 [半径, 高さ] と、上着の丸みにぴったりそう薄い布（ポケット・ふた・前立て）。w 幅・h 高さ・d 真ん中のふくらみ・y0 真ん中の高さ・lift 上着からの浮き
const COAT = [[.236, -.075], [.258, -.085], [.262, -.07], [.25, .02], [.24, .13], [.236, .24], [.222, .32], [.18, .39], [.13, .43], [.1, .44]];
function cloth(w, h, d, y0, lift = 0) {
  const line = new THREE.SplineCurve(COAT.map(q => new THREE.Vector2(...q))).getPoints(120).slice(30), rad = y => { let i = 1; while (i < line.length - 1 && line[i].y < y) i++; const a = line[i - 1], b = line[i]; return a.x + (b.x - a.x) * clamp((y - a.y) / ((b.y - a.y) || 1), 0, 1); };
  const g = new THREE.PlaneGeometry(1, 1, 22, 14), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) * 2, v = p.getY(i) * 2, y = y0 + v * h / 2 * (1 - .05 * u ** 8), k = rad(y) + .0012 + lift + d * Math.sqrt(Math.max(0, (1 - u ** 10) * (1 - v ** 10))), a = u * w / 2 * (1 - .05 * v ** 8) / rad(y0); p.setXYZ(i, Math.sin(a) * k, y, Math.cos(a) * k); }
  g.computeVertexNormals(); return g;
}
// 毛糸の帽子：断面を回して、たての編み目（うね）をつける
function knitGeo(pts, ribs, deep) { const c = new THREE.SplineCurve(pts.map(q => new THREE.Vector2(...q))), g = new THREE.LatheGeometry(c.getPoints(18), ribs * 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), l = Math.hypot(x, z); if (l < .02) continue; const k = 1 + deep * Math.min(1, l / .2) * Math.cos(Math.atan2(z, x) * ribs) / l; p.setX(i, x * k); p.setZ(i, z * k); } g.computeVertexNormals(); return g; }
function geos() {
  if (GEO.round) return GEO;
  const tail = new THREE.CatmullRomCurve3([[0, 0, 0], [.04, -.04, -.1], [.12, -.02, -.22], [.2, .08, -.27], [.24, .18, -.26]].map(p => v3(...p)));
  Object.assign(GEO, {
    round: new THREE.SphereGeometry(1, 24, 16), head: new THREE.SphereGeometry(R, 40, 28),
    leg: skinGeo([[0, -LEG + .012], [.074, -LEG + .012], [.09, -LEG + .03], [.092, -LEG + .08], [.087, -THIGH - .06], [.09, -THIGH], [.097, -.12], [.108, 0], [.0764, .0764], [0, .108]], THIGH), knee: new THREE.SphereGeometry(.087, 20, 14),
    arm: skinGeo([[0, -ARM + .055], [.052, -ARM + .055], [.067, -ARM + .068], [.067, -ARM + .12], [.071, -UPARM], [.079, -.08], [.086, 0], [.061, .061], [0, .086]], UPARM), elbow: new THREE.SphereGeometry(.063, 20, 14),
    coat: limbGeo(COAT, 48), pelvis: new THREE.SphereGeometry(.2, 28, 16),
    collar: new THREE.TorusGeometry(.15, .05, 14, 32), hood: new THREE.SphereGeometry(1, 28, 18), zip: cloth(.045, .44, .004, .155), pocket: cloth(.18, .125, .007, .03), flapBig: cloth(.19, .05, .004, .098, .005), yoke: cloth(.2, .055, .005, .262), wrap: new THREE.LatheGeometry(new THREE.SplineCurve([[.066, -.066], [.08, -.076], [.0875, -.066], [.0865, -.03], [.088, .03], [.088, .075]].map(q => new THREE.Vector2(...q))).getPoints(24), 28),
    cap: knitGeo([[0, .4], [.1, .387], [.2, .346], [.3, .264], [.36, .17], [.388, .08]], 26, .004), brim: knitGeo([[.375, .06], [.398, .05], [.418, .07], [.422, .12], [.41, .168], [.392, .176], [.372, .165]], 52, .007),
    cuff: new THREE.CylinderGeometry(.076, .072, .06, 20), boot: new THREE.CylinderGeometry(.078, .074, .13, 22), box: new THREE.BoxGeometry(1, 1, 1),
    tail: new THREE.TubeGeometry(tail, 24, .026, 10),
  });
  return GEO;
}
// 板：前後がそり上がり、真ん中が少しくびれた形。上の面・下の面・ふち
function boardGeo(face) {
  const N = 44, M = 6, pos = [], uv = [], ix = [], hw = u => BOARD.wide * Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 7)) * (1 - .1 * (1 - u * u)), y = u => .085 * Math.max(0, (Math.abs(u) - .7) / .3) ** 2, th = .022;
  const grid = (yy, flip) => { const o = pos.length / 3; for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const u = Math.sin((i / N - .5) * Math.PI), q = j / M * 2 - 1; pos.push(u * BOARD.half, y(u) + yy, q * hw(u)); uv.push(.5 + u / 2, flip ? .5 + q * .5 : .5 - q * .5); } for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = o + i * (M + 1) + j, b = a + M + 1; flip ? ix.push(a, b, a + 1, b, b + 1, a + 1) : ix.push(a, a + 1, b, b, a + 1, b + 1); } };
  if (face === 'top') grid(th, false); else { grid(0, true); [-1, 1].forEach(s => { const o = pos.length / 3; for (let i = 0; i <= N; i++) { const u = Math.sin((i / N - .5) * Math.PI); [0, th].forEach(t => { pos.push(u * BOARD.half, y(u) + t, s * hw(u)); uv.push(.02, .02); }); } for (let i = 0; i < N; i++) { const a = o + i * 2; s > 0 ? ix.push(a, a + 2, a + 1, a + 2, a + 3, a + 1) : ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } }); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
export const edgeY = u => .085 * Math.max(0, (Math.abs(u) - .7) / .3) ** 2 + .011;

/* ── 選手1人（team 0 パンダ・1 ライオン・2 ペンギン・3 ひつじ・4 ウサギ） ── */
export function figure(team) {
  makeMats(); const G = geos(), P = team !== 1, W = mats.wear[team], Bm = mats.board[team], U = G.round;
  const root = new THREE.Group(), add = (parent, geo, mat, x = 0, y = 0, z = 0) => part(parent, geo, mat, x, y, z);
  // 板とブーツ（1つに固定）
  const board = new THREE.Group(); root.add(board); add(board, boardGeo('top'), Bm.deck); add(board, boardGeo('base'), Bm.base);
  const boots = new THREE.Group(); board.add(boots);
  [-1, 1].forEach(s => {
    const g = new THREE.Group(); g.position.set(s * FOOT, .024, 0); g.rotation.y = s * .2; boots.add(g);
    add(g, G.box, Bm.bind, 0, .006, .0).scale.set(.13, .016, .27); add(g, G.box, W.sole, 0, .024, .01).scale.set(.105, .022, .25); add(g, U, W.boot, 0, .055, .045).scale.set(.07, .05, .1); add(g, G.boot, W.boot, 0, .1, -.015);
    add(g, G.box, Bm.bind, 0, .075, .055).scale.set(.146, .024, .035); add(g, G.box, Bm.bind, 0, .125, .04).scale.set(.14, .024, .07); add(g, G.box, Bm.bind, 0, .12, -.09).scale.set(.12, .16, .018);
  });
  bake(boots);
  const hip = new THREE.Group(); hip.position.y = .5; root.add(hip); add(hip, G.pelvis, W.pants, 0, -.01).scale.set(1, .6, .88);
  const leg = s => { const up = new THREE.Group(), low = new THREE.Group(); up.position.set(s * HIPX, -.01, 0); low.position.y = -THIGH; up.add(low); hip.add(up); skinLimb(up, low, G.leg, W.pants, G.knee); return { up, low, s }; };
  const legs = [leg(-1), leg(1)];
  const torso = new THREE.Group(); hip.add(torso);
  const coat = new THREE.Group(); torso.add(coat); add(coat, G.coat, W.jacket).rotation.y = Math.PI;
  add(coat, G.zip, W.panel);   // 前立て
  [-1, 1].forEach(s => {   // 胸の広いふた・腰の大きなポケットとふた
    [[G.yoke, W.flap], [G.pocket, W.pocket], [G.flapBig, W.flap]].forEach(([geo, mat]) => { add(coat, geo, mat).rotation.y = s * .66; });
  });
  add(coat, G.collar, W.panel, 0, .4, .01).rotation.x = Math.PI / 2 - .12; { const h = add(coat, G.hood, W.panel, 0, .35, -.2); h.scale.set(.2, .13, .1); h.rotation.x = .35; const k = add(coat, G.hood, W.dark, 0, .415, -.19); k.scale.set(.15, .085, .075); k.rotation.x = .35; }
  bake(coat);
  if (team > 1) { const tl = add(hip, U, team === 2 ? mats.pengB : team === 3 ? mats.wool[0] : mats.pandaW, 0, -.02, team === 2 ? -.27 : -.275); if (team === 2) { tl.scale.set(.07, .04, .12); tl.rotation.x = -.45; } else tl.scale.setScalar(.095); }
  if (!P) { const tl = new THREE.Group(); tl.position.set(0, .0, -.19); hip.add(tl); add(tl, G.tail, mats.lion); add(tl, U, mats.mane[0], .24, .19, -.26).scale.setScalar(.065); }
  const head = new THREE.Group(); head.position.y = .45 + R * .8; torso.add(head); const face = new THREE.Group(); head.add(face);
  if (team === 2) {   // ペンギン：紺の頭に、目のまわりからほおへ広がる白い顔。オレンジのくちばし
    part(face, G.head, mats.pengB, 0, 0, 0, 1.05, .98, 1); [-1, 1].forEach(s => { part(onFace(face, [s * .34, -.02, 1], R * .865), U, mats.pengW, 0, 0, 0, .15, .165, .065); eye(face, [s * .39, .02, 1], R * 1.005, .062, .92); part(onFace(face, [s * .62, -.33, 1], R * .955), U, mats.cheek, 0, 0, 0, .05, .032, .02); });
    part(onFace(face, [0, -.38, 1], R * .865), U, mats.pengW, 0, 0, 0, .2, .13, .065); const bk = onFace(face, [0, -.2, 1], R * .98); part(bk, U, mats.beak, 0, 0, .035, .068, .032, .09);
  } else if (team === 3) {   // ひつじ：はだ色の顔のまわりを、もこもこの毛でかこむ。耳は横にたれる
    part(face, G.head, mats.sheep, 0, -.01, .015, .98, .95, .98); part(face, U, mats.wool[1], 0, .02, -.1, R * 1.12, R * 1.08, R * .98);
    [[15, R * 1.0, .02, .092, 0], [13, R * 1.13, -.1, .11, .5], [10, R * 1.02, -.24, .12, .2]].forEach(([n, rr, z, sz, off]) => { for (let k = 0; k < n; k++) { const a = (k + off) / n * Math.PI * 2; if (Math.sin(a) > .62) continue; part(face, U, mats.wool[k % 2], Math.cos(a) * rr * 1.03, Math.sin(a) * rr, z, sz * (k % 2 ? .94 : 1.06)); } });
    [[0, -.05], [.17, .03], [-.17, .03], [.09, -.2], [-.09, -.2], [.25, -.13], [-.25, -.13], [0, .1]].forEach(([x, y], i) => part(face, U, mats.wool[i % 2], x, y, -.1 - Math.sqrt(Math.max(0, .115 - x * x - y * y)), .105));   // うしろの毛
    [-2, -1, 0, 1, 2].forEach(i => part(face, U, mats.wool[Math.abs(i) % 2], i * .083, .185 - Math.abs(i) * .014, .3 - Math.abs(i) * .024, .06));   // 帽子の下から出た前がみ
    [-1, 1].forEach(s => { const eg = new THREE.Group(); eg.position.set(s * .53, .0, .07); eg.rotation.z = s * -.42; eg.rotation.y = s * -.3; face.add(eg); part(eg, U, mats.sheep, 0, 0, 0, .13, .062, .04); part(eg, U, mats.sheepIn, 0, -.004, .024, .092, .04, .022);
      eye(face, [s * .37, -.02, 1], R * .955, .06, .92); part(onFace(face, [s * .6, -.36, 1], R * .9), U, mats.cheek, 0, 0, 0, .05, .032, .02); });
    part(onFace(face, [0, -.36, 1], R * .88), U, mats.muzzle, 0, 0, 0, .105, .08, .05); part(onFace(face, [0, -.26, 1], R * .99), U, mats.noseP, 0, 0, 0, .038, .024, .022);
  } else if (team === 4) {   // ウサギ：長い耳は、帽子の上から外へ出す
    part(face, G.head, mats.rabbit, 0, 0, 0, 1.03, .98, 1);
    [-1, 1].forEach(s => { const eg = new THREE.Group(); eg.position.set(s * .15, .33, -.09); eg.rotation.set(-.16, 0, s * -.2); face.add(eg); part(eg, U, mats.rabbit, 0, .2, 0, .08, .27, .05); part(eg, U, mats.rabbitIn, 0, .21, .03, .046, .2, .03);
      eye(face, [s * .39, 0, 1], R * .97, .066, .93); part(onFace(face, [s * .13, -.33, 1], R * .93), U, mats.pandaW, 0, 0, 0, .066, .052, .045); part(onFace(face, [s * .62, -.32, 1], R * .93), U, mats.cheek, 0, 0, 0, .055, .034, .02); });
    part(onFace(face, [0, -.22, 1], R * .99), U, mats.noseP, 0, 0, 0, .036, .025, .024); [-1, 1].forEach(s => part(onFace(face, [s * .035, -.5, 1], R * .985), G.box, mats.tooth, 0, 0, 0, .022, .034, .012));
  } else if (P) {
    part(face, G.head, mats.pandaW, 0, 0, 0, 1.06, .97, 1);
    [-1, 1].forEach(s => {
      part(face, U, mats.pandaB, s * R * .78, R * .76, -.03, .13, .13, .085); const pt = part(onFace(face, [s * .4, -.02, 1], R * .93), U, mats.pandaB, 0, 0, 0, .088, .12, .03); pt.rotation.z = s * .55;
      eye(face, [s * .4, 0, 1], R * .985, .064, .95); part(onFace(face, [s * .62, -.36, 1], R * .9), U, mats.cheek, 0, 0, 0, .055, .032, .02);
    });
    part(onFace(face, [0, -.3, 1], R * .9), U, mats.pandaW, 0, 0, 0, .11, .075, .06); part(onFace(face, [0, -.2, 1], R * .99), U, mats.pandaB, 0, 0, 0, .05, .033, .03);
  } else {
    part(face, G.head, mats.lion, 0, 0, 0, 1.04, .98, 1); part(face, U, mats.mane[1], 0, .03, -.15, R * 1.18, R * 1.16, R * .95);
    const ring = (n, rr, z, sz, mm, off = 0) => { for (let k = 0; k < n; k++) { const a = (k + off) / n * Math.PI * 2, r = rr * (1 + (k % 3 === 0 ? .04 : 0)); if (Math.sin(a) > .55) continue;   // 帽子の中になる所には置かない
      part(face, U, mm[k % mm.length], Math.cos(a) * r * 1.05, Math.sin(a) * r, z, sz * (k % 2 ? .92 : 1.05)); } };
    ring(16, R * 1.02, -.02, .105, [mats.mane[0], mats.mane[2], mats.mane[1]]); ring(14, R * 1.2, -.12, .115, [mats.mane[1], mats.mane[0]], .5);
    [-1, 1].forEach(s => {
      const eg = new THREE.Group(); eg.position.set(s * .36, .43, -.06); eg.rotation.z = -s * .6; face.add(eg); part(eg, U, mats.lion, 0, 0, 0, .1, .1, .06); part(eg, U, mats.earIn, 0, .01, .036, .062, .062, .03);   // 耳は帽子の外
      eye(face, [s * .36, .06, 1], R * .955, .07, .88); part(onFace(face, [s * .17, -.3, 1], R * .96), U, mats.muzzle, 0, 0, 0, .07, .055, .04); part(onFace(face, [s * .6, -.3, 1], R * .9), U, mats.cheek, 0, 0, 0, .05, .03, .02);
    });
    part(onFace(face, [0, -.42, 1], R * .93), U, mats.muzzle, 0, 0, 0, .055, .04, .035); part(onFace(face, [0, -.18, 1], R), U, mats.noseL, 0, 0, 0, .048, .032, .03);
  }
  // 毛糸の帽子。耳は帽子の外に出す。ライオンはたてがみの上からかぶる
  { const k = new THREE.Group(); face.add(k); add(k, G.cap, W.knit); add(k, G.brim, W.knit); if (team === 3) { k.position.set(0, .075, -.05); k.rotation.x = -.27; k.scale.set(1.1, 1, 1.1); } else if (P) { k.position.set(0, .025, -.015); k.rotation.x = -.3; k.scale.set(1.035, .99, 1); } else { k.position.set(0, .12, -.1); k.rotation.x = -.24; k.scale.set(1.17, 1.02, 1.2); } }
  bake(face);
  const LK = [null, null, { x: .39, y: .02, d: R * 1.005, s: .062, wr: .92, mat: mats.pengB }, { x: .37, y: -.02, d: R * .955, s: .06, wr: .92, mat: mats.sheep }, { x: .39, y: 0, d: R * .97, s: .066, wr: .93, mat: mats.rabbit }][team];
  const lid = LK ? lids(head, LK) : P ? lids(head, { x: .4, y: 0, d: R * .985, s: .064, wr: .95, mat: mats.pandaB }) : lids(head, { x: .36, y: .06, d: R * .955, s: .07, wr: .88, mat: mats.lion });
  const EK = [null, null, { browX: .38, browY: .37, browD: R * 1.03, browM: mats.pengB, browL: .05, mouthY: -.3, mouthD: R, mouthW: .03, beak: true }, { browX: .36, browY: .3, browD: R * .985, browM: mats.browS, browL: .05, mouthY: -.42, mouthD: R * 1.02, mouthW: .03 }, { browX: .37, browY: .37, browD: R * .99, browM: mats.browR, browL: .052, mouthY: -.44, mouthD: R * 1.015, mouthW: .026 }][team];
  const expr = expressions(head, EK || (P ? { browX: .36, browY: .36, browD: R * .985, browM: mats.pandaB, browL: .055, mouthY: -.34, mouthD: R, mouthW: .035, mouthY2: -.33, mouthD2: R * .9 + .058 } : { browX: .36, browY: .36, browD: R * .99, browM: mats.browL, browL: .06, mouthY: -.33, mouthD: R * 1.04, mouthW: .032 }));
  // 腕とミトンの手袋。指（fing）は、板をつかむときに曲げてふちの下へ回す
  const arm = s => {
    const up = new THREE.Group(), low = new THREE.Group(), hand = new THREE.Group(), fing = new THREE.Group(); up.position.set(s * SHOULDER[0], SHOULDER[1], 0); low.position.y = -UPARM; hand.position.y = -FORE; up.add(low); torso.add(up); skinLimb(up, low, G.arm, W.sleeve, G.elbow); low.add(hand);
    add(hand, G.cuff, W.dark, 0, .068); add(up, G.wrap, W.sleeve, 0, -.075); add(hand, U, W.glove).scale.set(.068, .068, .046); add(hand, U, W.glove, -s * .058, .005, .022).scale.set(.026, .045, .026); fing.position.y = -.038; hand.add(fing); add(fing, U, W.glove, 0, -.032, 0).scale.set(.063, .058, .036);
    return { up, low, hand, fing, s };
  };
  const arms = [arm(-1), arm(1)];   // [0] うしろの手（右手・−x）、[1] 前の手（左手・＋x）
  // 転んだときの雪だるま・頭の上の星
  const ball = new THREE.Group(); [[0, 0, 0, 1], [.5, .4, .3, .55], [-.5, .3, -.3, .6], [.1, -.5, .5, .55], [-.2, .5, .5, .5], [.3, -.3, -.6, .55]].forEach(([x, y, z, r]) => add(ball, U, mats.snow, x, y, z).scale.setScalar(r)); bake(ball); ball.visible = false; ball.position.y = .5; root.add(ball);
  const stars = new THREE.Group(); for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283, sh = new THREE.Shape(); for (let k = 0; k < 10; k++) { const q = k / 10 * 6.283, r = k % 2 ? .032 : .075; sh[k ? 'lineTo' : 'moveTo'](Math.sin(q) * r, Math.cos(q) * r); } const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), mats.star); m.material.side = THREE.DoubleSide; m.position.set(Math.cos(a) * .4, 0, Math.sin(a) * .4); m.rotation.y = -a + Math.PI / 2; stars.add(m); } stars.position.y = P ? .5 : .6; stars.visible = false; head.add(stars);
  const cap = part(head, U, mats.snow, 0, P ? .43 : .54, P ? -.12 : -.17, .2, .07, .19); cap.visible = false;   // 頭につもった雪
  return { root, board, hip, torso, head, legs, arms, expr, exprNow: 'normal', lids: lid, ball, stars, cap, team, st: null, blink: { t: 0, next: 1.5 } };
}
export function setExpr(f, k) { if (f.exprNow !== k) { Object.entries(f.expr).forEach(([n, g]) => { g.visible = n === k; }); f.exprNow = k; } }

/* ── 関節の計算 ── */
const DN = v3(0, -1, 0), _d = v3(), _p = v3(), _d1 = v3(), _d2 = v3(), _q = new THREE.Quaternion();
// 付け根から目標 T（親の座標）へ、2本の骨 a・b でとどかせる。pole … 関節が出る向き
function ik(up, low, a, b, T, pole) {
  _d.copy(T).sub(up.position); const len = clamp(_d.length(), Math.abs(a - b) + .02, (a + b) * .9985); _d.normalize();
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d)); if (_p.lengthSq() < 1e-6) _p.set(0, 0, 1).addScaledVector(_d, -_d.z); _p.normalize();
  const c = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1); _d1.copy(_d).multiplyScalar(c).addScaledVector(_p, Math.sqrt(1 - c * c)); _d2.copy(_d).multiplyScalar(len).addScaledVector(_d1, -a).normalize();
  up.quaternion.setFromUnitVectors(DN, _d1); low.quaternion.setFromUnitVectors(DN, _d2.applyQuaternion(_q.copy(up.quaternion).invert()));
}
function glide(o, i, to, w, dt) {   // 行きすぎないばね。o.p 今の値・o.v 速さ
  const x = w * dt, ex = 1 / (1 + x + .48 * x * x + .235 * x * x * x), c = o.p[i] - to, tmp = (o.v[i] + w * c) * dt; o.v[i] = (o.v[i] - w * tmp) * ex; o.p[i] = to + (c + tmp) * ex;
}
/* 姿 P：hip 腰の位置・pel 腰の向き・tor 胴の向き・head 頭の向き・hB/hF 肩から見た手の位置（胴の座標）・pB/pF 肘の向き・
   grab { h: 0うしろの手/1前の手, at 板の上の位置, out ふちの外向き }・g つかむ強さ・w ばねの速さ */
export const POSE0 = () => ({ hip: [0, .5, -.02], pel: [.05, .15, 0], tor: [.18, .3, 0], head: [-.1, .55, 0], hB: [-.3, -.18, .14], hF: [.32, -.12, .12], pB: [-.4, -.5, -.6], pF: [.4, -.5, -.6], grab: null, g: 0, w: 14 });
const KEYS = [['hip', 3], ['pel', 3], ['tor', 3], ['head', 3], ['hB', 3], ['hF', 3]];
const _T = v3(), _pole = v3(), _hp = v3(), _qH = new THREE.Quaternion(), _qT = new THREE.Quaternion(), _iH = new THREE.Quaternion(), _iT = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _a = v3(), _b = v3(), _c = v3(), _m = new THREE.Matrix4(), _qg = new THREE.Quaternion(), _qf = new THREE.Quaternion(), _g = v3(), _o = v3();
const quat = (q, a) => q.setFromEuler(_e.set(a[0], a[1], a[2], 'YXZ'));
export function applyPose(f, P, dt) {
  const s = f.st ??= { p: [], v: [], g: [0, 0], gt: null }; let i = 0; const first = !s.p.length;
  KEYS.forEach(([k, n]) => { for (let j = 0; j < n; j++, i++) { if (first) { s.p[i] = P[k][j]; s.v[i] = 0; } else glide(s, i, P[k][j], P.w * (k === 'head' ? 1.2 : 1), dt); } });
  const V = k => s.p.slice(k * 3, k * 3 + 3), hip = V(0); quat(_qH, V(1)); quat(_qT, V(2)).premultiply(_qH); _iH.copy(_qH).invert(); _iT.copy(_qT).invert(); _hp.set(...hip);
  if (P.grab) s.gt = P.grab; const eg = 1 - Math.exp(-dt * 16); [0, 1].forEach(h => { s.g[h] += ((P.grab && P.grab.h === h ? P.g : 0) - s.g[h]) * eg; });
  // 腰：足とグラブの両方がとどく所へ寄せる
  const G = s.gt, gw = G ? s.g[G.h] : 0; if (G) _g.set(...G.at).addScaledVector(_o.set(...G.out).normalize(), .034);
  for (let n = 0; n < 7; n++) {
    if (gw > .02) { _a.set((G.h ? 1 : -1) * SHOULDER[0], SHOULDER[1], 0).applyQuaternion(_qT).add(_hp); _b.copy(_g).sub(_a); const over = _b.length() - ARM * .97; if (over > 0) _hp.addScaledVector(_b.normalize(), over * gw); }
    f.legs.forEach(({ s: sd }) => { _a.set(sd * HIPX, -.01, 0).applyQuaternion(_qH).add(_hp); _b.set(sd * FOOT, ANKLE, -.015).sub(_a); const L = _b.length(), over = L - LEG * .985, near = .17 - L; if (over > 0) _hp.addScaledVector(_b.normalize(), over); else if (near > 0) _hp.addScaledVector(_b.normalize(), -near); });
    _hp.y = Math.max(_hp.y, .27);
  }
  f.hip.position.copy(_hp); f.hip.quaternion.copy(_qH); quat(f.torso.quaternion, V(2)); quat(f.head.quaternion, V(3));
  f.legs.forEach(l => { _T.set(l.s * FOOT, ANKLE, -.015).sub(_hp).applyQuaternion(_iH); _pole.set(l.s * .42, .1, 1).applyQuaternion(_iH); ik(l.up, l.low, THIGH, SHIN, _T, _pole); });
  f.arms.forEach((a, h) => {
    const g = s.g[h], off = V(4 + h); _T.set(...off); const L = _T.length(); if (L > ARM * .985) _T.multiplyScalar(ARM * .985 / L); _T.add(a.up.position);
    if (g > .001 && G) { _a.copy(_g).sub(_hp).applyQuaternion(_iT); _T.lerp(_a, g); }
    // 手が胴の中に入らないように外へ出す
    const r = Math.hypot(_T.x, _T.z); if (_T.y > -.1 && _T.y < .42 && r < .29) { const k = .29 / Math.max(.02, r); _T.x *= k; _T.z *= k; }
    _pole.set(...(h ? P.pF : P.pB)); ik(a.up, a.low, UPARM, FORE, _T, _pole);
    // 手の向き：ふだんは腕の先へまっすぐ・手のひらは下。つかむときは手のひらを板へ向ける
    _q.copy(_qT).multiply(a.up.quaternion).multiply(a.low.quaternion).invert(); _c.set(0, -.8, .6).applyQuaternion(_q); _qf.setFromAxisAngle(_a.set(0, 1, 0), Math.atan2(_c.x, _c.z));
    if (g > .001 && G) { _o.set(...G.out).normalize(); _b.set(0, 1, 0).addScaledVector(_o, .35 - _o.y).normalize(); _c.copy(_o).negate().addScaledVector(_b, _o.dot(_b)).normalize(); _a.crossVectors(_b, _c); _m.makeBasis(_a, _b, _c); _qg.setFromRotationMatrix(_m).premultiply(_q); _qf.slerp(_qg, g); }
    a.hand.quaternion.copy(_qf); a.fing.rotation.x = -.35 - 1.25 * g;
  });
  const b = f.blink; b.t += dt; const u = b.t - b.next; let c = 0; if (u >= 0 && u < .16) c = Math.sin(Math.PI * u / .16); else if (u >= .16) { b.t = 0; b.next = 2 + Math.random() * 3; } f.lids.forEach(p => { p.visible = c > .02; p.scale.y = Math.max(.001, c); });
  return gw;
}
// つかんでいる手と、板のふちの点との距離（テスト用）
export function gripGap(f) { const G = f.st && f.st.gt; if (!G) return null; f.root.updateMatrixWorld(true); const p = f.arms[G.h].hand.getWorldPosition(v3()); f.root.worldToLocal(p); return p.distanceTo(v3(...G.at)); }

/* ── グラブ：板のどこを、どちらの手でつかむか。技ごとに体の形も変える ── */
const W0 = BOARD.wide * .92;
export const GRABS = {
  // うしろの手で、足の間のつま先側
  indy: { grab: { h: 0, at: [-.03, .012, W0], out: [0, 0, 1] }, hip: [-.02, .36, -.1], pel: [.35, -.1, .05], tor: [.62, .25, .18], head: [-.45, .5, 0], other: [.36, .2, -.08] },
  // 前の手で、足の間のかかと側。体を前の足のほうへたおし、板を背中側へ引く
  melon: { grab: { h: 1, at: [.03, .012, -W0], out: [0, 0, -1] }, hip: [.04, .34, .1], pel: [-.28, .35, -.12], tor: [.0, .35, -.42], head: [-.05, .35, .3], other: [-.3, .3, .1] },
  // 前の手で、前の足のそばのつま先側。板を横へひねる
  mute: { grab: { h: 1, at: [.06, .012, W0], out: [0, 0, 1] }, hip: [.05, .36, -.1], pel: [.35, -.3, -.05], tor: [.66, -.35, -.2], head: [-.45, .1, 0], other: [-.34, .24, -.12] },
  // 前の手で板の先。前のひざを引きつけ、うしろの足をのばす
  nose: { grab: { h: 1, at: [BOARD.half * .97, edgeY(.97), 0], out: [1, .35, 0] }, hip: [.13, .37, -.03], pel: [.12, .25, -.32], tor: [.3, .3, -.62], head: [-.2, .2, .45], other: [-.38, .16, .05] },
  // うしろの手で板のうしろ。前の足をのばす
  tail: { grab: { h: 0, at: [-BOARD.half * .97, edgeY(.97), 0], out: [-1, .35, 0] }, hip: [-.13, .37, -.03], pel: [.12, -.2, .32], tor: [.28, -.1, .62], head: [-.2, .75, -.4], other: [.38, .16, .05] },
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// けり上げた瞬間：うしろの足にのって伸び上がり、両腕をふり上げる。dir … 回る向き（肩と顔を先に回す）
const popPose = d => ({ hip: [-.05, .6, 0], pel: [0, .2 + d * .12, 0], tor: [-.1, .3 + d * .55, .07], head: [-.22, .42 + d * .5, 0], hB: [-.28, .36, .1 + d * .08], hF: [.3, .4, .14 - d * .08] });
/* 場面から姿を作る。S：{ mode, crouch 0〜1, speed, lean, air:{ grab, name, spin(回る速さの向き −1〜1), p(空中の進み 0〜1), far(着地まで) }, hit 着地のしずみ, t } */
/* ── ゴール後の喜びのダンス：t … その踊りが始まってからの秒。P.up 体を持ち上げる高さ・P.turn 体の向き・P.side 横へのずれ（scene が選手を置くときに使う） ── */
export const DANCE_SEC = 2.4;
const beat = (t, v) => Math.abs(Math.sin(t * v)), OUT = P => { P.pB = [-1, -.2, .1]; P.pF = [1, -.2, .1]; };
export const DANCES = [
  // ばんざいで跳ねる
  (P, t) => { const b = beat(t, 5.2); P.w = 18; P.hip = [0, .46 + .14 * b, 0]; P.pel = [.05, 0, 0]; P.tor = [-.05, Math.sin(t * 2.6) * .22, Math.sin(t * 5.2) * .06]; P.head = [-.1, Math.sin(t * 2.6) * .15, 0]; P.hB = [-.3, .3 + .09 * b, .16]; P.hF = [.3, .3 + .09 * b, .16]; OUT(P); P.up = b * .1; },
  // しゃがんでためて、1回転ジャンプ → 決めポーズ
  (P, t) => {
    const q = clamp((t - .45) / .85, 0, 1), air = Math.sin(Math.PI * q), pre = t < .45 ? Math.sin(Math.PI * t / .9) : 0, end = clamp((t - 1.3) / .25, 0, 1); P.w = 22; P.pel = [.05 + .2 * pre, 0, 0]; P.head = [-.1 - .15 * pre, 0, .12 * end]; P.hip = [0, .56 - .24 * pre - .05 * end, -.06 * pre]; P.tor = [.02 + .3 * pre, 0, -.12 * end];
    P.hB = t < .45 ? [-.32, -.3, -.2] : [-.2 - .1 * end, .02 + .02 * end, .3 - .16 * end]; P.hF = t < .45 ? [.32, -.3, -.2] : end ? [.27, .37, .1] : [.2, .02, .3]; OUT(P); P.up = air * .62; P.turn = Math.PI * 2 * q * q * (3 - 2 * q);
  },
  // 片手ずつ、ななめ上を指さす
  (P, t) => { const s = Math.sin(t * 5.2) > 0 ? 1 : -1, b = beat(t, 5.2); P.w = 17; P.hip = [s * .07, .5 + .04 * b, 0]; P.pel = [.04, 0, -s * .1]; P.tor = [0, s * -.18, s * -.1]; P.head = [-.12, s * .3, s * .1]; const hi = [.33, .33, .1], lo = [.27, -.26, .1]; P.hF = s > 0 ? hi : lo; P.hB = (s > 0 ? lo : hi).map((v, i) => (i ? v : -v)); OUT(P); },
  // 両手を上げて、左右にゆったりゆれる
  (P, t) => { const w = Math.sin(t * 3.9), b = beat(t, 3.9); P.w = 13; P.hip = [w * .08, .54 - .05 * b, 0]; P.pel = [.03, 0, -w * .1]; P.tor = [-.03, 0, -w * .2]; P.head = [-.1, 0, -w * .16]; P.hB = [-.31 + w * .06, .33 + w * -.05, .1]; P.hF = [.31 + w * .06, .33 + w * .05, .1]; OUT(P); P.side = w * .07; },
  // ガッツポーズ：こぶしを引く × 3、最後に両手をつき上げる
  (P, t) => { const c = t % .6, d = t < 1.8 ? clamp(c / .16, 0, 1) * (1 - clamp((c - .42) / .18, 0, 1)) : 0, end = clamp((t - 1.8) / .15, 0, 1); P.w = 24; P.hip = [0, .55 - .11 * d + .04 * end, 0]; P.pel = [.05, 0, 0]; P.tor = [.02 + .06 * d - .1 * end, 0, 0]; P.head = [-.08 - .1 * d - .1 * end, 0, 0]; const y = .3 - .36 * d + .05 * end, x = .31 - .04 * d, z = .14 + .1 * d - .04 * end; P.hB = [-x, y, z]; P.hF = [x, y, z]; P.pB = [-.6, -1, -.4]; P.pF = [.6, -1, -.4]; P.up = end * Math.sin(Math.PI * clamp((t - 1.8) / .5, 0, 1)) * .22; },
  // 手拍子をしながら、ひざではずむ
  (P, t) => { const c = beat(t, 4.4), s = Math.sin(t * 4.4); P.w = 24; P.hip = [s * .07, .46 + .11 * c, 0]; P.pel = [.05, 0, 0]; P.tor = [0, s * .2, -s * .1]; P.head = [-.1, s * .15, -s * .16]; const x = .46 * c; P.hB = [.14 - x, .04 + .22 * c, .4 - .24 * c]; P.hF = [-.14 + x, .04 + .22 * c, .4 - .24 * c]; P.pB = [-1, -.6, 0]; P.pF = [1, -.6, 0]; P.up = c * .07; },
  // 腰をひねって、腕を左右にふる
  (P, t) => { const w = Math.sin(t * 5.2); P.w = 20; P.hip = [w * .06, .5 - .08 * Math.abs(w), 0]; P.pel = [.05, w * .5, 0]; P.tor = [.02, -w * 1.15, w * .08]; P.head = [-.1, w * .6, w * .1]; P.hB = [-.3, .02 - .2 * w, .22 + .1 * w]; P.hF = [.3, .02 + .2 * w, .22 - .1 * w]; P.pB = [-.8, -.8, -.4]; P.pF = [.8, -.8, -.4]; },
];
export const PALS = [
  (P, t) => { const w = Math.sin(t * 3); P.hip = [0, .54 + .035 * Math.abs(w), 0]; P.tor = [0, 0, w * .03]; P.head = [-.06, 0, w * .09]; P.up = Math.abs(w) * .03; P.side = w * .035; },   // ゆったりゆれる
  (P, t, i) => { const h = Math.max(0, Math.sin(t * 5.2 - i * .85)); P.w = 20; P.hip = [0, .5 + .07 * h, 0]; P.head = [-.06 - .1 * h, 0, 0]; P.up = h * .17; },   // 左から順に跳ねる（ウェーブ）
  (P, t) => { const w = Math.sin(t * 4.6), f = Math.max(0, w); P.hip = [0, .54 - .1 * f, -.05 * f]; P.pel = [.02 + .16 * f, 0, 0]; P.tor = [.24 * f - .08 * Math.max(0, -w), 0, 0]; P.head = [-.06 - .22 * f, 0, 0]; },   // そろっておじぎをするようにはずむ
  (P, t) => { const w = Math.sin(t * 2.6), h = beat(t, 5.2); P.w = 18; P.hip = [w * .03, .5 + .05 * h, 0]; P.pel = [.02, 0, -w * .06]; P.head = [-.06, w * .2, -w * .14]; P.up = h * .1; P.side = w * .2; },   // 左右へ動きながら、そろって跳ねる
];
export function poseFor(S) {
  const P = POSE0(), sway = Math.sin(S.t * 2.1) * .02;
  if (S.mode === 'ride') {   // 滑り：ひざをやわらかく曲げ、前を見て、腕は低く広げてつり合いをとる
    const c = S.crouch, l = S.lean; P.w = 11;
    P.hip = [.01, .54 - .2 * c, -.03 - .07 * c + l * .05]; P.pel = [.08 + .16 * c, .25, 0]; P.tor = [.14 + .16 * c - l * .18, .35, -.04]; P.head = [-.12 - .24 * c, .62, 0];
    P.hB = [-.34, -.16 + .1 * c + sway + Math.max(0, l) * .16, .04 - .12 * c]; P.hF = [.35, -.12 + .08 * c - sway + Math.max(0, -l) * .16, .16];
    // 縁の手前：深くしずんで腕を引き、回る向きと反対へ肩をひねってためる（load）→ 合図があれば、縁でいっきに伸び上がる（ext）
    const L = S.load || 0, E = S.ext || 0, d = S.dir || 0;
    if (L) { P.w = 13; P.hip[1] -= .08 * L; P.hip[2] -= .03 * L; P.tor[0] += .12 * L; P.tor[1] -= d * .6 * L; P.pel[1] -= d * .15 * L; P.head[0] -= .1 * L; P.head[1] += d * .35 * L; P.hB = mix(P.hB, [-.33, -.3, -.24], L); P.hF = mix(P.hF, [.32, -.3, -.12], L); }
    if (E) { const q = popPose(d); P.w = 13 + 13 * E; Object.keys(q).forEach(k => { P[k] = mix(P[k], q[k], E); }); } return P;
  }
  if (S.mode === 'pop') {   // 縁でけり上げる：体をのばして腕をふり上げる
    P.w = 26; return Object.assign(P, popPose(S.dir || 0));
  }
  if (S.mode === 'air') {
    const a = S.air, up = Math.min(1, a.p / .16), g = a.g, sp = a.spin, tuck = Math.max(Math.min(1, Math.abs(sp)), a.tuck || 0), d = GRABS[a.name] || GRABS.indy; P.w = 15;
    // つかんでいない間：腕を広げてつり合いをとる。回るときは体を小さくして、回る向きへ腕と顔をまわす
    P.hip = [0, .5 - .1 * tuck - .06 * Math.sin(Math.PI * a.p), -.05]; P.pel = [.18, .1 + sp * .15, 0]; P.tor = [.25 + .12 * tuck, .1 + sp * .42, 0]; P.head = [-.2, .2 + sp * .75, 0];
    P.hB = mix([-.4, .14 + Math.sin(S.t * 5) * .03, -.02], [-.18, .02, sp > 0 ? .34 : .16], tuck * .8); P.hF = mix([.4, .16 - Math.sin(S.t * 5) * .03, .04], [.2, .04, sp > 0 ? .1 : .34], tuck * .8);
    if (g > .01) { P.hip = mix(P.hip, d.hip, g); P.pel = mix(P.pel, d.pel, g); P.tor = mix(P.tor, d.tor, g); P.head = mix(P.head, d.head, g); P[d.grab.h ? 'hB' : 'hF'] = mix(P[d.grab.h ? 'hB' : 'hF'], d.other, g); P.grab = d.grab; P.g = g; if (d.grab.h) P.pF = [.7, .1, d.grab.at[2] < 0 ? -.6 : .2]; else P.pB = [-.7, .1, .2]; }
    if (a.bad) { const k = clamp((a.p - .4) / .25, 0, 1), q = S.t * 12; P.hB = mix(P.hB, [-.36, .2 + .2 * Math.sin(q), .2 * Math.cos(q)], k); P.hF = mix(P.hF, [.36, .2 + .2 * Math.cos(q), .2 * Math.sin(q)], k); P.tor[2] += k * (.3 + .1 * Math.sin(q)); P.g *= 1 - k; }   // 高さが足りない：腕を回してあわてる
    if (up < 1) { P.hip[1] = .6 + (P.hip[1] - .6) * up; P.w = 20; }
    if (a.far < .3 && g < .3) { const k = 1 - a.far / .3; P.hip = mix(P.hip, [0, .56, -.02], k); P.hB = mix(P.hB, [-.42, .05, .02], k); P.hF = mix(P.hF, [.42, .05, .06], k); P.head = mix(P.head, [.25, .5, 0], k); P.tor = mix(P.tor, [.2, .3, 0], k); }   // 着地の前：足をのばして雪面をむかえる
    return P;
  }
  if (S.mode === 'land') {   // ひざを深く曲げて受けとめ、ゆっくりもどす。hand … 手をつく
    const k = S.hit, b = Math.sin(Math.PI * clamp((.5 - k) / .37, 0, 1)); P.w = k > .5 ? 24 : 11; P.hip = [0, .54 - .25 * k + .06 * b, -.04 - .1 * k]; P.pel = [.08 + .24 * k, .2, 0]; P.tor = [.18 + .2 * k, .3, 0]; P.head = [-.12 - .3 * k, .5, 0]; P.hB = [-.4, .02 + .12 * k, .02]; P.hF = [.4, .02 + .14 * k, .1];
    if (S.hand) { const w = Math.sin(S.t * 17) * .1 * k; P.tor[2] = .5 * k + w; P.pel[2] = w * .5; P.hB = [-.36, -.28, -.1 * k]; P.hF = [.3, .34 * k + w, .1]; } return P;
  }
  if (S.mode === 'fall') { P.w = 16; const q = S.t * 13; P.hip = [0, .45, 0]; P.tor = [.4 * Math.sin(q), .3, .4 * Math.cos(q)]; P.head = [.2, 0, .3 * Math.sin(q)]; P.hB = [-.36, .22 * Math.sin(q * 1.1), .2 * Math.cos(q)]; P.hF = [.36, .22 * Math.cos(q), .2 * Math.sin(q * 1.2)]; return P; }
  if (S.mode === 'sit') { P.w = 9; const q = Math.sin(S.t * 4); P.hip = [0, .3, -.3]; P.pel = [-.1, 0, 0]; P.tor = [.2, .1, q * .08]; P.head = [.12, q * .3, q * .22]; P.hB = [-.28, -.3, -.12]; P.hF = [.28, -.3, -.12]; return P; }   // しりもちをついて目を回す
  if (S.mode === 'stop') {   // ゴールで板を横にして止まる：深くしゃがみ、うしろの手を雪へのばす → 止まったら立ち上がり、片手をつき上げる
    const k = S.k, e = S.done; P.w = 17; P.hip = [0, .55 - .17 * k, -.05 - .08 * k]; P.pel = [.06 + .08 * k, 0, 0]; P.tor = [.05 + .06 * k - .1 * e, -.15 * k, -.16 * k + .06 * e]; P.head = [-.1 - .34 * k - .06 * e, .12 * k, .08 * e];
    P.hB = mix([-.36, -.2 - .16 * k, .16 + .1 * k], [-.25, -.3, .1], e); P.hF = mix([.38, .04 + .16 * k, -.04], [.29, .37, .1], e); if (e > .5) P.pF = [1, -.2, .1]; return P;
  }
  if (S.mode === 'dance') { DANCES[S.k](P, S.t); return P; }
  if (S.mode === 'pals') {   // 肩を組む。l・r … となりの人までの横の長さ（0 なら、いちばん外側なので手を上げる）、k … 踊りの種類、i … 左から何人目か
    const q = Math.sin(S.t * 9) * .06; P.w = 16; P.pel = [.02, 0, 0]; P.tor = [0, 0, 0]; P.head = [-.06, 0, 0]; PALS[S.k || 0](P, S.t, S.i || 0);
    P.hB = S.l ? [-(S.l - .33), .05, .1] : [-.27 + q, .36, .12]; P.hF = S.r ? [S.r - .33, .09, -.1] : [.27 + q, .36, .12]; P.pB = S.l ? [-.2, -1, -.3] : [-1, -.2, .1]; P.pF = S.r ? [.2, -1, -.3] : [1, -.2, .1]; return P;
  }
  if (S.mode === 'sad') { const b = Math.sin(S.t * 1.7); P.w = 5; P.hip = [0, .47, -.06]; P.pel = [.2, 0, 0]; P.tor = [.42 + b * .03, 0, 0]; P.head = [.42, b * .22, 0]; P.hB = [-.17, -.4, .1 + b * .02]; P.hF = [.17, -.4, .1 - b * .02]; return P; }
  if (S.mode === 'wait') { const b = Math.sin(S.t * 2); P.w = 8; P.hip = [0, .56 + b * .006, -.01]; P.pel = [.03, 0, 0]; P.tor = [.06, .1 + b * .06, 0]; P.head = [0, b * .2, 0]; P.hB = [-.24, -.3, .08]; P.hF = [.24, -.3, .08]; return P; }
  return P;
}
