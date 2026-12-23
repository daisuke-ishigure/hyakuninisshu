/* むべ山すごろくの衣装：ドラゴンボートと同じパンダ・ライオン（karuta-dragonboat-figure.js の figure()）の
   ユニフォームをはずして、百人一首の歌人のような和装を着せる。色と形は歌人の絵に合わせた。
   パンダ … 女性の装い（十二単。色は img/9.svg と同じ）：丸い文様の表着、前のあきから見える朱の袴、何枚も重ねた衿・ふち・そで口、
            前に垂れる朱のひも、絵のある白い裳、たたんだ檜扇。頭はパンダのまま（髪はつけない）
   ライオン … 男性の装い（束帯のような姿）：うしろへ纓の垂れる冠、丸い衿の長い袍（濃い紫に織りの文様）、
            朱の格子の帯と前の垂れ、太刀、白い袴に朱のふち、浅沓、手に笏 */
import * as THREE from 'three';
import { mats, canvasTex, bake, HEAD_R as R } from './karuta-dragonboat-figure.js?20261223-11';

const M = {}, V = (...a) => new THREE.Vector3(...a);
const flat = g => (g.index ? g.toNonIndexed() : g);   // bake は、形の持ち方がそろっていないとまとめられない
// 布：絵（SVG）と同じ色に見えるように、色の多くを自分で光らせて（emissive）、照明の色かぶりと露出の影響をおさえる。残りで陰をつける
const GLOW = .5, LIT = .27;
function cloth(color, map) {
  const m = new THREE.MeshStandardMaterial({ color, map: map || null, roughness: 1, side: THREE.DoubleSide, toneMapped: false, emissive: color, emissiveMap: map || null, emissiveIntensity: GLOW }); m.color.multiplyScalar(LIT); return m;
}
// 縞：地の色に、絵の輪かくのような黒い線。n は線の数、along＝true なら高さの向きに並べる（横じま）
function lines(base, n, along, ink = '#2c2a28', wide = 7) {
  const t = canvasTex(along ? 16 : 512, along ? 128 : 16, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); g.fillStyle = ink; for (let i = 0; i < n; i++) along ? g.fillRect(0, (i + .5) * h / n - wide / 2, w, wide) : g.fillRect((i + .5) * w / n - 2, 0, 4, h); });
  t.anisotropy = 4; return t;
}
// パンダの色（img/9.svg の値）。ここを変えれば、全体の色が変わる
const LADY = { outer: '#8fbfbf', gold: '#d6c776', red: '#e66e5d', white: '#f2f0d9', cord: '#c94f40', pine: '#5f8f6a' };
// ライオンの色
const LORD = { robe: '#5b3448', motif: '#7d5268', red: '#d0452f', sash: '#efe3bd' };
// 袍の織りの文様（輪つなぎ）
function woven(base, ink) {
  const t = canvasTex(256, 256, (g, w) => {
    g.fillStyle = base; g.fillRect(0, 0, w, w); g.strokeStyle = g.fillStyle = ink; g.lineWidth = 9;
    [[0, 0], [w, 0], [0, w], [w, w], [w / 2, w / 2]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 88, 0, 7); g.stroke(); g.lineWidth = 5; g.beginPath(); g.arc(x, y, 60, 0, 7); g.stroke(); g.lineWidth = 9; for (let i = 0; i < 4; i++) { g.save(); g.translate(x, y); g.rotate(i * Math.PI / 2 + .785); g.beginPath(); g.ellipse(0, -26, 11, 22, 0, 0, 7); g.fill(); g.restore(); } });
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
// 帯：生成りの地に朱の斜め格子。n は横のくり返し（1 のときは縦長の垂れ）
function lattice(base, ink, n) {
  const up = n === 1, W = up ? 64 : 1024, H = up ? 320 : 64;
  return canvasTex(W, H, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, W, H); g.strokeStyle = ink; g.lineWidth = 6; const k = up ? 5 : n;
    for (let i = 0; i < k; i++) { g.beginPath(); if (up) { const a = i * H / k, b = a + H / k; g.moveTo(8, a); g.lineTo(W - 8, b); g.moveTo(W - 8, a); g.lineTo(8, b); } else { const a = i * W / k, b = a + W / k; g.moveTo(a, 8); g.lineTo(b, H - 8); g.moveTo(b, 8); g.lineTo(a, H - 8); } g.stroke(); }
    g.lineWidth = 5; g.strokeStyle = '#c9a24a'; g.strokeRect(2, 2, W - 4, H - 4);
  });
}
// 表着の丸い文様
function crests(base, ink) {
  const t = canvasTex(256, 256, (g, w) => {
    g.fillStyle = base; g.fillRect(0, 0, w, w); g.fillStyle = g.strokeStyle = ink; g.lineWidth = 5;
    [[64, 64], [192, 192]].forEach(([x, y]) => { g.save(); g.translate(x, y); g.beginPath(); g.arc(0, 0, 36, 0, 7); g.stroke(); for (let i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.ellipse(0, -18, 7, 12, 0, 0, 7); g.fill(); } g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill(); g.restore(); });
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
// 裳の絵：白い地に、すそは水色の波、松と金の霞（v＝0 が腰の側、1 がすそ）
function trainArt(C) {
  const t = canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = C.white; g.fillRect(0, 0, w, h); const sea = g.createLinearGradient(0, h * .62, 0, h); sea.addColorStop(0, C.white); sea.addColorStop(.45, C.outer); sea.addColorStop(1, '#5e9ea6'); g.fillStyle = sea; g.fillRect(0, h * .62, w, h * .38);
    g.strokeStyle = C.white; g.lineWidth = 4; for (let k = 0; k < 3; k++) for (let x = (k % 2) * 40; x < w; x += 80) { g.beginPath(); g.arc(x, h * (.84 + k * .07), 30, Math.PI, 0); g.stroke(); }
    [[120, .5], [330, .6], [520, .46], [720, .6], [900, .5]].forEach(([x, y], i) => { y *= h; g.fillStyle = C.gold; g.beginPath(); g.ellipse(x + 60, y + 34, 95, 11, 0, 0, 7); g.fill(); g.strokeStyle = '#7a5a40'; g.lineWidth = 10; g.beginPath(); g.moveTo(x, y + 30); g.quadraticCurveTo(x + 14, y, x - 6, y - 26); g.stroke(); g.fillStyle = C.pine; [[-34, -12, 40], [30, -26, 38], [-4, -50, 42]].forEach(([a, b, q]) => { g.beginPath(); g.ellipse(x + a, y + b, q, 14, 0, 0, 7); g.fill(); }); });
  });
  t.anisotropy = 4; return t;
}
function init() {
  if (M.done) return; M.done = true;
  // パンダ：img/9.svg の色
  const C = LADY; M.teal = cloth(C.outer); M.crest = cloth(0xffffff, crests(C.outer, C.white)); M.gold = cloth(C.gold); M.coral = cloth(C.red); M.deep = cloth(C.cord); M.white = cloth(C.white);
  M.pleats = cloth(0xffffff, lines(C.red, 26, false, '#b9483a')); M.mo = cloth(0xffffff, lines(C.white, 9, false, '#cfcab0')); M.train = cloth(0xffffff, trainArt(C)); M.wood = cloth(0xc9a56a); M.ivory = cloth(0xecd9a8);
  M.robe = cloth(LORD.robe); M.robeP = cloth(0xffffff, woven(LORD.robe, LORD.motif)); M.lining = cloth(LORD.red); M.sash = cloth(0xffffff, lattice(LORD.sash, LORD.red, 14)); M.tare = cloth(0xffffff, lattice(LORD.sash, LORD.red, 1)); M.straw = cloth('#c9a24a'); M.pure = cloth('#f7f5ef');
  M.line = new THREE.MeshStandardMaterial({ color: 0x2c2a28, roughness: .8 });
  M.lacquer = new THREE.MeshPhysicalMaterial({ color: 0x1b1b1f, roughness: .4, clearcoat: .6, clearcoatRoughness: .3, side: THREE.DoubleSide });
}

const add = (p, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(flat(geo), mat); m.position.set(x, y, z); p.add(m); return m; };
const group = (p, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
const ball = (p, mat, x, y, z, a, b = a, c = a) => { const m = add(p, new THREE.SphereGeometry(1, 20, 14), mat, x, y, z); m.scale.set(a, b, c); return m; };
// 回転体（すそ・身ごろ）。pts は [半径, 高さ]
function lathe(p, mat, pts, from = 0, len = Math.PI * 2) {
  const c = new THREE.SplineCurve(pts.map(q => new THREE.Vector2(...q))); return add(p, new THREE.LatheGeometry(c.getPoints(14), 48, from, len), mat);
}
// 前のあいた衣。あきの幅（正面からの角度）は上 g0 から下 g1 へ変わる。from〜 を指定すると、その範囲だけの布になる
function wrap(p, mat, pts, g0, g1, reps = 1, repsV = 1, back = false) {
  const c = new THREE.SplineCurve(pts.map(q => new THREE.Vector2(...q))), n = 64, m = 12, pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const t = j / m, q = c.getPoint(t), gp = g0 + (g1 - g0) * t, half = back ? gp : Math.PI - gp, a = Math.PI + (i / n * 2 - 1) * half; pos.push(Math.sin(a) * q.x, q.y, Math.cos(a) * q.x); uv.push(i / n * reps, (1 - t) * repsV); }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return add(p, g, mat);
}
// 大きなそで：腕の向き（-y）に沿った厚みのある布。たもとは -z の側（腕を前に出すと下になる側）へ垂れる
const LEN = .335, SLOPE = dr => y => -.1 - dr * Math.min(1, Math.max(0, (-y + .03) / (LEN * .8)));
function sleeve(p, mat, y0, y1, thick, dr = .2) {
  const slope = SLOPE(dr);
  const s = new THREE.Shape(), z = .1; s.moveTo(z, y0); s.lineTo(z + .015, y1); s.lineTo(slope(y1) + .03, y1); s.quadraticCurveTo(slope(y1), y1, slope(y1), Math.min(y0, y1 + .03));
  if (y0 > -.2) s.lineTo(slope(-.2), -.2); s.lineTo(slope(y0), y0); s.closePath();
  const b = Math.min(.045, (y0 - y1) * .4), g = new THREE.ExtrudeGeometry(s, { depth: thick - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b * .5, bevelSegments: 4, curveSegments: 6 });
  g.translate(0, 0, -(thick - b * 2) / 2); g.rotateY(-Math.PI / 2); if (mat === M.crest || mat === M.robeP) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 3.4 + .1, u.getY(i) * 3.4 + .35); } return add(p, g, mat);
}
// 身ごろの半径（胴の高さ y のところ）
const BODY = [[.3, -.06], [.285, .06], [.262, .2], [.225, .33], [.15, .43], [.1, .47]];
const bodyR = y => { for (let i = 1; i < BODY.length; i++) if (y <= BODY[i][1]) { const [a, b] = [BODY[i - 1], BODY[i]], t = Math.max(0, (y - a[1]) / (b[1] - a[1])); return a[0] + (b[0] - a[0]) * t; } return .1; };
// 衿：首のうしろから肩を通り、胸の前で合わさる。k が大きいほど内側
function collar(p, mat, k, side, w = .03) {
  const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14, a = Math.PI * (1 - t) * side - side * .1 * t, y = (.36 + .055 * k) - Math.max(0, t - .4) ** 1.25 * .56, r = bodyR(y) + .008 + (side > 0 ? .008 : 0); pts.push(V(Math.sin(a) * r, y, Math.cos(a) * r)); }
  add(p, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, w, 8), mat);
}
// 布のしわ：絵と同じ黒い細い線。pts は [向き（正面が 0）, 高さ, 半径]
function fold(p, pts, w = .0055) { add(p, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([a, y, r]) => V(Math.sin(a) * r, y, Math.cos(a) * r))), 14, w, 5), M.line); }
// 棒：a から b へ
function rod(p, mat, a, b, r0, r1 = r0) { const A = V(...a), B = V(...b), m = add(p, new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), 8), mat); m.position.copy(A).lerp(B, .5); m.quaternion.setFromUnitVectors(V(0, 1, 0), B.sub(A).normalize()); return m; }

// 細長い帯状の形（裳の帯・冠の纓）：path に沿って、はば w(t)、厚み d の楕円の断面をつなぐ
function strand(p, mat, path, w, d) {
  const c = new THREE.CatmullRomCurve3(path.map(q => V(...q))), n = 28, m = 12, pos = [], idx = [];
  for (let i = 0; i <= n; i++) { const t = i / n, o = c.getPoint(t), tg = c.getTangent(t), nx = V(1, 0, 0), nz = V().crossVectors(nx, tg).normalize(); for (let j = 0; j <= m; j++) { const a = j / m * Math.PI * 2, x = Math.cos(a) * w(t), z = Math.sin(a) * d * (i === n || i === 0 ? .1 : 1); pos.push(o.x + x, o.y + nz.y * z, o.z + nz.z * z); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); g.computeVertexNormals(); return add(p, g, mat);
}

function undress(f) {
  const drop = (o, keep) => [...o.children].forEach(c => { if (!keep(c)) o.remove(c); });
  drop(f.hip, c => c === f.legL || c === f.legR || c === f.torso);   // 腰・しっぽ（衣の中）
  drop(f.torso, c => c === f.head || c === f.armL || c === f.armR);
  [f.armL, f.armR].forEach(a => drop(a, c => c === a.children[a.children.length - 1]));   // 手だけ残す
  [f.legL, f.legR].forEach(l => drop(l, c => !c.isMesh)); [f.kneeL, f.kneeR].forEach(k => drop(k, c => c.material === mats.boot));
}

function lady(f) {
  // 盤の照明は明るく、白い顔がまっ白にとんで丸みが消えるので、毛の白をおさえる
  mats.pandaW.color.set('#c9c7c2'); mats.pandaW.sheen = .1; mats.pandaW.clearcoat = 0; mats.pandaW.roughness = .85;
  f.legL.visible = f.legR.visible = false;   // 長いすその中
  const skirt = f.skirt = group(f.hip), s = group(skirt), H = -.325;
  // 前に見える朱の袴と、その外へ何枚も重ねた衣（内側ほど前のあきがせまく、すそが長い）
  lathe(s, M.pleats, [[.24, .06], [.31, -.06], [.38, -.2], [.44, H]]);
  [M.gold, M.white, M.coral, M.white, M.gold].forEach((m, i) => wrap(s, m, [[.262 + i * .006, .08], [.335 + i * .006, -.06], [.42 + i * .005, -.2], [.525 - i * .004, H + .01 + i * .016]], .26 + i * .05, .5 + i * .075));
  wrap(s, M.crest, [[.296, .09], [.37, -.06], [.45, -.2], [.512, H + .095]], .52, .9, 9, 2.2);
  // 前に垂れる朱のひも
  [-1, 1].forEach(sd => { const q = add(s, new THREE.BoxGeometry(.05, .3, .012), M.deep, sd * .034, -.09, .372); q.rotation.set(-.42, 0, sd * .06); });
  // 裳：腰からうしろへ。床に広がるすそ（train）は、体をうしろへ傾けても盤の上に寝るよう、別に動かす
  wrap(s, M.mo, [[.31, .1], [.385, -.06], [.465, -.2], [.54, H + .02]], .8, .95, 1, 1, true);
  const tr = f.train = group(skirt, 0, H, -.36), tg = group(tr);
  [[M.gold, .99, 1.02, .004], [M.coral, 1.03, 1.0, .008]].forEach(([m, a, k, y]) => wrap(tg, m, [[.3, .1], [.5, .04 + y], [.7, .012 + y], [.86 * k, y]], a, a, 1, 1, true));
  wrap(tg, M.train, [[.31, .12], [.5, .056], [.7, .028], [.84, .02]], .92, .92, 1, 1, true);
  [-1, 1].forEach(sd => { const q = group(tg); q.rotation.y = sd * .74; [[M.coral, .1, 0], [M.white, .07, .006]].forEach(([m, w, y]) => strand(q, m, [[0, .16 + y, -.31], [0, .085 + y, -.5], [0, .052 + y, -.7], [0, .045 + y, -.84]], () => w / 2, .006)); });   // 裳の引腰（朱のふちの帯）
  tg.position.z = .36;
  const b = group(f.torso); lathe(b, M.teal, BODY);
  for (let i = b.children.length; i--;) { const c = b.children[i]; c.material = M.crest; const u = c.geometry.attributes.uv; for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) * 6 + .25, u.getY(k) * 1.9 + .1); }
  // 重ねた衿：外から内へ
  [M.gold, M.white, M.coral, M.white, M.gold, M.white].forEach((m, k) => [-1, 1].forEach(sd => collar(b, m, k * .5 - .35, sd, .0175)));
  const w = add(b, new THREE.TorusGeometry(.297, .02, 8, 48), M.white, 0, .05); w.rotation.x = Math.PI / 2; w.scale.z = 1.4; [-1, 1].forEach(sd => { const l = ball(b, M.deep, sd * .04, .05, .325, .045, .024, .02); l.rotation.z = sd * .3; });   // 腰の白い帯と、朱のひもの結び目
  [f.armL, f.armR].forEach(a => {   // そで：文様の表着 → 重ねの細い縞 → 大きくのぞく黄土の裏地
    const g = group(a), D = .29; sleeve(g, M.crest, .07, -LEN + .09, .22, D);
    [M.white, M.coral, M.white, M.coral].forEach((m, i) => sleeve(g, m, -LEN + .11 - i * .016, -LEN + .078 - i * .016, .212 - i * .008, D)); sleeve(g, M.gold, -LEN + .05, -LEN - .012, .17, D);
    ball(g, M.teal, 0, .02, 0, .1, .09, .11); bake(g); a.children[0].position.y = -.385;
  });
  // たたんだ檜扇を、両手で横に持つ
  const fan = f.prop = group(f.armL, 0, -.385, .07); for (let i = 0; i < 3; i++) { const q = add(fan, new THREE.BoxGeometry(.36, .036, .014), i % 2 ? M.white : M.wood, .13, .004 * i, .014 * i); q.rotation.z = .02 * i; }
  [s, tg, b].forEach(g => bake(g)); bake(fan);
}

function lord(f) {
  const skirt = f.skirt = group(f.hip), s = group(skirt);
  // 長い袍：足首の近くまで。すそから朱の裏地が少しのぞく
  lathe(s, M.lining, [[.25, .04], [.32, -.08], [.372, -.205]]);
  const sk = lathe(s, M.robeP, [[.262, .09], [.315, -.01], [.345, -.1], [.378, -.192]]), rp = (m, x, y) => { const u = m.geometry.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * x, u.getY(i) * y + .2); }; rp(sk, 9, 1.35);
  [-1.45, 1.45].forEach(a => fold(s, [[a, .02, .31], [a, -.09, .347], [a, -.19, .382]], .006));   // 両わきのあき
  // 白い袴（すそに朱のふち）と浅沓
  [[f.legL, f.kneeL], [f.legR, f.kneeR]].forEach(([l, k]) => { const a = group(l), b = group(k); ball(a, M.pure, 0, -.09, 0, .125, .12, .13); lathe(b, M.pure, [[.1, .04], [.128, -.02], [.138, -.088]]); lathe(b, M.lining, [[.137, -.085], [.142, -.108]]); bake(a); bake(b); });
  const b = group(f.torso); rp(lathe(b, M.robeP, BODY), 7, 1.9);
  // 丸い衿。内側に白と朱の衣
  [[.395, .19, M.robe, .028], [.43, .158, M.lining, .02], [.452, .145, M.pure, .02]].forEach(([y, r, m, t]) => { const q = add(b, new THREE.TorusGeometry(r, t, 10, 40), m, 0, y, .012); q.rotation.x = Math.PI / 2 + .12; });
  // 朱の格子の帯と、前に長く垂れる同じ布
  add(b, new THREE.CylinderGeometry(.294, .302, .085, 48, 1, true), M.sash, 0, .055);
  const t = group(s, .02, .05, .31); t.rotation.x = -.27; add(t, new THREE.BoxGeometry(.105, .27, .014), M.tare, 0, -.12, .012); const kn = add(t, new THREE.BoxGeometry(.12, .06, .03), M.sash, 0, .008, .014); kn.geometry.attributes.uv.needsUpdate = true;
  // 太刀：左の腰に
  rod(b, M.lacquer, [.345, .03, .1], [.44, -.1, -.5], .026, .02); [-.12, -.36].forEach(z => ball(b, M.straw, .345 + (.1 - z) * .158, .03 - (.1 - z) * .216, z, .032, .032, .018)); rod(b, M.pure, [.342, .035, .12], [.318, .072, .32], .023); ball(b, M.straw, .317, .074, .325, .03); const tb = add(b, new THREE.CylinderGeometry(.045, .045, .02, 20), M.straw, .343, .034, .115); tb.rotation.x = Math.PI / 2 - .18;
  [f.armL, f.armR].forEach(a => { const g = group(a), D = .22; sleeve(g, M.robeP, .07, -LEN + .02, .22, D); sleeve(g, M.lining, -LEN + .05, -LEN + .006, .185, D); sleeve(g, M.pure, -LEN + .04, -LEN - .008, .165, D); ball(g, M.robe, 0, .02, 0, .1, .09, .11); bake(g); a.children[0].position.y = -.385; });
  // 冠：額、うしろの高い巾子、よこの簪、うしろへまっすぐ垂れる纓
  const h = group(f.head, 0, R * 1.2, -.06); h.rotation.x = -.08;
  lathe(h, M.lacquer, [[.2, -.06], [.205, .02], [.18, .075], [.1, .1], [.001, .105]]); const rim = add(h, new THREE.TorusGeometry(.203, .014, 8, 40), M.lacquer, 0, -.03); rim.rotation.x = Math.PI / 2;
  const kj = add(h, new THREE.CapsuleGeometry(.08, .13, 8, 20), M.lacquer, 0, .13, -.07); kj.scale.set(1.2, 1, .8); rod(h, M.lacquer, [-.2, .08, -.07], [.2, .08, -.07], .014);
  strand(h, M.lacquer, [[0, .13, -.13], [0, .19, -.24], [0, .13, -.4], [0, -.12, -.5], [0, -.42, -.52], [0, -.7, -.48]], t => .05 + .035 * t, .008);
  // 笏：手に立てて持つ
  const sh = new THREE.Shape(); sh.moveTo(-.026, -.09); sh.lineTo(-.038, .27); sh.quadraticCurveTo(0, .31, .038, .27); sh.lineTo(.026, -.09); sh.closePath();
  const shaku = f.prop = group(f.armL, 0, -.385, .06); add(shaku, new THREE.ExtrudeGeometry(sh, { depth: .012, bevelEnabled: true, bevelThickness: .004, bevelSize: .004, bevelSegments: 2 }), M.ivory);
  [s, b, h].forEach(q => bake(q)); bake(shaku);
}

export function dress(f) { init(); undress(f); (f.team ? lord : lady)(f); armsRest(f, 0); return f; }
// ふだんの腕：両手を胸の前へ出して、そでをゆったり垂らす。b は呼吸（-1〜1）
export function armsRest(f, b) {
  f.armL.rotation.set(-.95 - b * .03, 0, .12); f.armR.rotation.set(-.85 + b * .03, 0, -.16);
}
// 手の笏・扇は、腕がどこを向いても立てて持つ。すそは歩みに合わせてゆれる
export function costumeStep(f, sway, lean = 0) {
  if (f.train) f.train.rotation.x = -lean * Math.cos(f.root.rotation.y);
  if (f.prop) { f.prop.rotation.x = -f.armL.rotation.x - .1; f.prop.rotation.z = -f.armL.rotation.z * .8 + (f.team ? Math.max(0, f.torso.rotation.x) * 2.4 : 0); }   // うなだれたときは笏を横へ倒す
  f.skirt.rotation.set(-Math.abs(sway) * .05, sway * .16, sway * .05);
}
