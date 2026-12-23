/* かるたドラゴンボートレースの選手（パンダ・ライオン）。体・顔・ユニフォーム・まばたき・喜ぶ／肩を落とすポーズは、
   かるたラグビー（js/karuta-rugby.js）から写したもの。大きさ・顔・色は同じ（ラグビーのファイルは使わない・変えない）。
   こぐ動きは js/karuta-dragonboat-scene.js にある。 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const SPECIES = ['panda', 'lion'];
export const NUMS = [9, 10, 12, 13, 11];   // 背番号（前から）
export const mats = {};
const easeIO = p => (p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function makeMats() {
  // 材質：ソフビ人形のような、少しつやのある材質（毛は sheen でやわらかく、目・鼻・スパイクは clearcoat でつやつや）
  const fur = (color, sheenColor, roughness = .62, sheen = .35) => new THREE.MeshPhysicalMaterial({ color, roughness, sheen, sheenColor, sheenRoughness: .5, clearcoat: .15, clearcoatRoughness: .5 });
  const gloss = (color, roughness = .2) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 1, clearcoatRoughness: .08 });
  const cloth = color => new THREE.MeshPhysicalMaterial({ color, roughness: .7, sheen: .25, sheenColor: 0xffffff, sheenRoughness: .7 });
  mats.pandaW = fur(0xfbfbf8, 0xffffff, .6);
  mats.pandaB = fur(0x202027, 0x6a6a78, .5);
  mats.lion = fur(0xf7b23a, 0xffcf70, .55);
  mats.mane = [fur(0xd9692a, 0xff9a50, .42), fur(0xc2531d, 0xff8040, .42), fur(0xea8a35, 0xffb060, .42)];
  mats.earIn = fur(0xf9d68f, 0xffffff, .6);
  mats.muzzle = fur(0xfff1d8, 0xffffff, .6);
  mats.noseL = gloss(0x4a2a1a, .25);
  mats.eyeWhite = gloss(0xffffff, .15);
  mats.iris = gloss(0x7a4318, .15);
  mats.pupil = gloss(0x150b06, .1);
  mats.shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  mats.browL = fur(0x7a3410, 0xff9050, .5);
  mats.mouth = new THREE.MeshStandardMaterial({ color: 0x3a1c12, roughness: .6 });
  mats.cheek = new THREE.MeshStandardMaterial({ color: 0xff8f9e, roughness: .9, transparent: true, opacity: .55, depthWrite: false });
  mats.shorts = cloth(0xf7f6f1);
  mats.pants = [cloth(0x24242b), mats.shorts];   // ズボン：パンダは黒、ライオンは白
  mats.boot = gloss(0x18181e, .3);
  mats.sole = cloth(0xe9e9e9);
  mats.jersey = KIT.map(c => { const m = cloth(0xffffff); m.map = hoopTexture(c); return m; });   // ボーダーシャツ（そでも同じ）
  mats.sock = KIT.map(c => new THREE.MeshPhysicalMaterial({ map: sockTexture(c), roughness: .75, sheen: .2, sheenColor: 0xffffff }));
  const plate = tex => new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: .3, roughness: .7, side: THREE.DoubleSide });
  mats.chest = SPECIES.map(() => Object.fromEntries(NUMS.map(n => [n, plate(chestTexture(n))])));
  mats.back = SPECIES.map((sp, t) => Object.fromEntries(NUMS.map(n => [n, plate(backTexture(sp, n, KIT[t]))])));
}
export const HIP = .34, THIGH = .17, ARM = .36, HEAD_R = .37;
const GEO = {};
function geos() {
  if (GEO.thigh) return GEO;
  const R = HEAD_R;
  const tail = new THREE.CatmullRomCurve3([[0, 0, 0], [.04, -.06, -.1], [.12, -.04, -.22], [.2, .06, -.27], [.24, .16, -.26]].map(p => new THREE.Vector3(...p)));
  Object.assign(GEO, {
    thigh: new THREE.CapsuleGeometry(.1, .06, 8, 16), shin: new THREE.CapsuleGeometry(.08, .05, 8, 16), cuff: new THREE.CapsuleGeometry(.09, .02, 8, 16), joint: new THREE.SphereGeometry(.09, 16, 12),
    pelvis: new THREE.SphereGeometry(.2, 28, 16), round: new THREE.SphereGeometry(1, 16, 12), arm: new THREE.CapsuleGeometry(.075, .22, 6, 14), body: new THREE.CapsuleGeometry(.218, .06, 8, 32),
    sleeve: new THREE.CapsuleGeometry(.095, .05, 8, 16), sleeveRing: new THREE.TorusGeometry(.088, .016, 8, 24), collar: new THREE.TorusGeometry(.12, .028, 10, 28),
    band: new THREE.CylinderGeometry(.216, .228, .11, 40, 1, true),
    head: new THREE.SphereGeometry(R, 32, 22),
    tail: new THREE.TubeGeometry(tail, 24, .026, 10), tailTip: new THREE.SphereGeometry(.065, 16, 12), pandaTail: new THREE.SphereGeometry(.07, 16, 12),
    chest: new THREE.CylinderGeometry(.222, .234, .11, 32, 1, true, -.8, 1.6), back: new THREE.CylinderGeometry(.2, .244, .26, 32, 1, true, Math.PI - .85, 1.7),
    hand: new THREE.SphereGeometry(.078, 16, 12), shorts: new THREE.CylinderGeometry(.218, .205, .11, 32),
  });
  return GEO;
}
// ユニフォームの色：パンダは赤と白、ライオンは青と白のボーダー（画面の文字やバーのチームの色 TEAM_COL とは別）
const KIT = ['#d42a3c', '#2a5cc8'], KIT_TEXT = ['#b81f30', '#1f4aa6'];
// ボーダーシャツ：チームの色と白の横じま（カプセルの縦の向き＝テクスチャの v）
function hoopTexture(col, bands = 10) {
  const t = canvasTex(16, 512, (g, w, h) => { for (let i = 0; i < bands; i++) { g.fillStyle = i % 2 ? '#f7f6f1' : col; g.fillRect(0, Math.round(i * h / bands), w, Math.ceil(h / bands)); } });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
// ソックス：チームの色に白い線2本
function sockTexture(col) {
  const t = canvasTex(64, 256, (g, w, h) => { g.fillStyle = col; g.fillRect(0, 0, w, h); g.fillStyle = '#f7f5ef'; g.fillRect(0, 40, w, 22); g.fillRect(0, 86, w, 22); });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// 胸：白い帯の上の背番号（こい色の数字に白いふち）
function chestTexture(num) {
  return canvasTex(384, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.font = '900 96px "Arial Black", Arial, sans-serif'; g.lineWidth = 14; g.strokeStyle = '#ffffff'; g.strokeText(String(num), w / 2, h / 2 + 6);
    g.fillStyle = '#3a3d4a'; g.fillText(String(num), w / 2, h / 2 + 6);
  });
}
// 背中：上に白い帯とチーム名（チームの色の文字）、その下に大きな背番号（白い数字にこい色のふち）
function backTexture(kind, num, col) {
  const word = kind === 'panda' ? 'PANDA' : 'LIONS';
  return canvasTex(512, 384, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.fillStyle = '#f7f6f1'; g.fillRect(0, 0, w, 120);
    g.font = '900 78px "Arial Black", Arial, sans-serif'; g.fillStyle = KIT_TEXT[kind === 'panda' ? 0 : 1]; g.fillText(word, w / 2, 64, w * .86);
    g.font = '900 190px "Arial Black", Arial, sans-serif'; g.lineWidth = 26; g.strokeStyle = '#2f3140'; g.strokeText(String(num), w / 2, 262);
    g.fillStyle = '#ffffff'; g.fillText(String(num), w / 2, 262);
  });
}
// いくつもの部品（group の中のメッシュ）を、材質ごとに1つの形にまとめる
const _inv = new THREE.Matrix4(), _mm = new THREE.Matrix4();
export function bake(group, { shadow = true } = {}) {
  group.updateMatrixWorld(true); _inv.copy(group.matrixWorld).invert();
  const by = new Map();
  group.traverse(o => { if (o.isMesh) { _mm.multiplyMatrices(_inv, o.matrixWorld); const g = o.geometry.index ? o.geometry.clone() : o.geometry.clone(); g.applyMatrix4(_mm); if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(g); } });
  [...group.children].forEach(c => group.remove(c));
  by.forEach((list, mat) => { const m = new THREE.Mesh(mergeGeometries(list, false), mat); m.castShadow = shadow && !mat.isMeshBasicMaterial; group.add(m); list.forEach(g => g.dispose()); });
}
// 顔の部品を、頭の表面の向き（dir）に、外向きにつける
const _Z = new THREE.Vector3(0, 0, 1);
function onFace(parent, dir, depth) { const n = new THREE.Vector3(...dir).normalize(), g = new THREE.Group(); g.position.copy(n).multiplyScalar(depth); g.quaternion.setFromUnitVectors(_Z, n); parent.add(g); return g; }
function part(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m); return m; }
// 目：白目・茶色のひとみ・黒いひとみ・白い光（2つ）。s は大きさ
function eye(parent, dir, depth, s, whiteRatio = 1) {
  const g = onFace(parent, dir, depth), U = GEO.round;
  part(g, U, mats.eyeWhite, 0, 0, 0, s * whiteRatio, s * 1.12 * whiteRatio, s * .42);
  part(g, U, mats.iris, 0, -s * .04, s * .16, s * .78, s * .9, s * .34);
  part(g, U, mats.pupil, 0, -s * .06, s * .3, s * .42, s * .5, s * .22);
  part(g, U, mats.shine, s * .26, s * .3, s * .44, s * .26, s * .28, s * .08);
  part(g, U, mats.shine, -s * .22, -s * .3, s * .42, s * .13, s * .13, s * .05);
  return g;
}
// まゆ（きりっと：内側が下がる）
function brow(parent, sgn, dir, depth, mat, len = .075) {
  const g = onFace(parent, dir, depth), b = part(g, GEO.round, mat, 0, 0, 0, len, .016, .02);
  b.rotation.z = sgn * .38; b.userData.sgn = sgn; return g;
}
// 口（にっこり）
function smile(parent, dir, depth, w = .045) {
  const g = onFace(parent, dir, depth), m = new THREE.Mesh(new THREE.TorusGeometry(w, .007, 6, 16, Math.PI * .8), mats.mouth);
  m.rotation.z = Math.PI + Math.PI * .1; g.add(m); return g;
}
// 閉じた目（まばたき）：下にふくらむ細い弧。s は目の大きさ（eye と同じ）。ふだんは見えない（blinkStep で出す）
function lid(parent, dir, depth, s, mat) {
  const g = onFace(parent, dir, depth + s * .3), m = new THREE.Mesh(new THREE.TorusGeometry(s * 1.05, .009, 6, 14, Math.PI * .62), mat);
  m.rotation.z = Math.PI * 1.19; m.position.y = s * .75; g.add(m); return g;
}
export function figure(team, num) {
  const sp = SPECIES[team], P = sp === 'panda';
  const G = geos(), R = HEAD_R, add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const root = new THREE.Group(), hip = new THREE.Group(); hip.position.y = HIP; root.add(hip);
  const jersey = mats.jersey[team], pants = mats.pants[team], sock = mats.sock[team], skin = P ? mats.pandaB : mats.lion;
  const leg = x => {
    const thigh = new THREE.Group(); thigh.position.set(x, 0, 0); hip.add(thigh); add(thigh, G.thigh, pants, 0, -.07);
    const knee = new THREE.Group(); knee.position.y = -THIGH; thigh.add(knee);
    add(knee, G.joint, skin);
    add(knee, G.cuff, sock, 0, -.04); add(knee, G.shin, sock, 0, -.085);
    add(knee, G.round, mats.boot, 0, -(HIP - THIGH) + .045, .045).scale.set(.085, .055, .14);   // スパイク
    add(knee, G.round, mats.sole, 0, -(HIP - THIGH) + .012, .045).scale.set(.08, .018, .135);   // 白い底
    return [thigh, knee];
  };
  const [legL, kneeL] = leg(-.11), [legR, kneeR] = leg(.11);
  const torso = new THREE.Group(); hip.add(torso);
  add(torso, G.body, jersey, 0, .22);
  add(hip, G.pelvis, pants, 0, -.01).scale.set(1, .56, .86);
  add(torso, G.shorts, pants, 0, .07);
  add(torso, G.collar, mats.shorts, 0, .44).rotation.x = Math.PI / 2;
  const cl = add(torso, G.chest, mats.chest[team][num], 0, .27), bk = add(torso, G.back, mats.back[team][num], 0, .27);
  cl.castShadow = bk.castShadow = false;
  if (P) add(hip, G.pandaTail, mats.pandaW, 0, .03, -.2);
  else { const tl = new THREE.Group(); tl.position.set(0, .04, -.19); hip.add(tl); add(tl, G.tail, mats.lion); add(tl, G.tailTip, mats.mane[0], .24, .17, -.26); }
  const head = new THREE.Group(); head.position.y = .46 + R * .8; torso.add(head);
  const face = new THREE.Group(); head.add(face);
  // まゆは顔とは別のグループに置く（顔は bake で1つにまとめるので、まゆだけ動かせるように）。ふだんはきりっと、肩を落とすときは八の字
  const brows = [], bw = new THREE.Group(); head.add(bw);
  // 目も顔とは別にまとめる（まばたきのとき、目を消して閉じた目 lids を出す）
  const eyes = new THREE.Group(), lids = new THREE.Group(); lids.visible = false; head.add(eyes, lids);
  const U = G.round;
  if (P) {   // パンダ：白い大きな顔・黒い丸い耳・目のまわりの黒いもよう（下が外へ流れるしずく形）・茶色の大きな目・黒いまゆ・黒い鼻・にっこり口・ほっぺ
    part(face, G.head, mats.pandaW, 0, 0, 0, 1.06, .97, 1);
    [-1, 1].forEach(s => {
      part(face, U, mats.pandaB, s * R * .78, R * .76, -.03, .13, .13, .085);
      const pg = onFace(face, [s * .4, -.02, 1], R * .93); const pt = part(pg, U, mats.pandaB, 0, 0, 0, .088, .12, .03); pt.rotation.z = s * .55;
      eye(eyes, [s * .4, -.0, 1], R * .985, .064, .95); lid(lids, [s * .4, -.0, 1], R * .985, .064 * .95, mats.eyeWhite);   // 閉じた目は黒いもようの上なので白   // 目は黒いもようより手前に出す（もようにうもれて真っ黒に見えないように）
      brows.push(brow(bw, s, [s * .36, .42, 1], R * .985, mats.pandaB, .06).children[0]);
      part(onFace(face, [s * .62, -.36, 1], R * .9), U, mats.cheek, 0, 0, 0, .055, .032, .02);
    });
    part(onFace(face, [0, -.3, 1], R * .9), U, mats.pandaW, 0, 0, 0, .11, .075, .06);
    part(onFace(face, [0, -.2, 1], R * .99), U, mats.pandaB, 0, 0, 0, .05, .033, .03);
    smile(face, [0, -.34, 1], R * 1.0, .035);
  } else {   // ライオン：黄色い顔・まるい玉のたてがみ（顔のまわり2重）・うしろは大きなドーム・まるい耳・茶色の大きな目・まゆ・白い口もと・こげ茶の鼻・にっこり口・ほっぺ
    part(face, G.head, mats.lion, 0, 0, 0, 1.04, .98, 1);
    part(face, G.head, mats.mane[1], 0, .03, -.15, 1.18, 1.16, .95);                     // うしろの大きなドーム
    const ring = (n, rr, z, sz, mats2, off = 0) => { for (let k = 0; k < n; k++) { const a = (k + off) / n * Math.PI * 2, r = rr * (1 + (k % 3 === 0 ? .04 : 0)); part(face, U, mats2[k % mats2.length], Math.cos(a) * r * 1.05, Math.sin(a) * r, z, sz * (k % 2 ? .92 : 1.05)); } };
    ring(16, R * 1.02, -.02, .105, [mats.mane[0], mats.mane[2], mats.mane[1]]);
    ring(14, R * 1.2, -.12, .115, [mats.mane[1], mats.mane[0]], .5);
    [-1, 1].forEach(s => {
      const eg = onFace(face, [s * .66, .8, .25], R * 1.02); part(eg, U, mats.lion, 0, 0, 0, .075, .075, .05); part(eg, U, mats.earIn, 0, 0, .028, .045, .045, .025);
      eye(eyes, [s * .36, .06, 1], R * .955, .07, .88); lid(lids, [s * .36, .06, 1], R * .955, .07 * .88, mats.mouth);
      brows.push(brow(bw, s, [s * .36, .38, 1], R * .99, mats.browL, .065).children[0]);
      part(onFace(face, [s * .17, -.3, 1], R * .96), U, mats.muzzle, 0, 0, 0, .07, .055, .04);
      part(onFace(face, [s * .6, -.3, 1], R * .9), U, mats.cheek, 0, 0, 0, .05, .03, .02);
    });
    part(onFace(face, [0, -.42, 1], R * .93), U, mats.muzzle, 0, 0, 0, .055, .04, .035);
    part(onFace(face, [0, -.18, 1], R * 1.0), U, mats.noseL, 0, 0, 0, .048, .032, .03);
    smile(face, [0, -.33, 1], R * 1.04, .032);
  }
  bake(face); bake(eyes, { shadow: false });
  // 腕：半そでのジャージ（白い線）、その先はパンダは黒い腕、ライオンは黄色い腕。手はにぎりこぶし
  const limb = (x) => {
    const p = new THREE.Group(); p.position.set(x, .34, 0); torso.add(p);
    add(p, G.arm, skin, 0, -ARM / 2); add(p, G.joint, jersey); add(p, G.sleeve, jersey, 0, -.06);
    add(p, G.sleeveRing, mats.shorts, 0, -.13).rotation.x = Math.PI / 2;
    add(p, G.hand, skin, 0, -ARM);
    return p;
  };
  const armL = limb(-.235), armR = limb(.235);
  return { root, hip, torso, head, legL, legR, kneeL, kneeR, armL, armR, brows, eyes, lids, blinkAt: 800 + Math.random() * 4000, blinkEnd: 0, t: Math.random() * 10, team };
}

/* ── ポーズ（前は +z、ひざの曲げは +x＝すねが後ろへ） ── */
export function poseReset(f) {
  f.hip.position.y = HIP; f.hip.rotation.set(0, 0, 0); f.torso.rotation.set(0, 0, 0);
  [f.legL, f.legR, f.armL, f.armR].forEach(l => { l.rotation.order = 'XYZ'; l.rotation.set(0, 0, 0); l.scale.set(1, 1, 1); });
  f.kneeL.rotation.set(0, 0, 0); f.kneeR.rotation.set(0, 0, 0); f.root.position.y = 0;
  f.head.rotation.set(0, 0, 0); f.armL.position.y = f.armR.position.y = .34;   // 肩を落とすポーズで下げた肩も戻す
  browSad(f, 0);
}
export function poseCheer(f, now) {
  poseReset(f); const j = Math.abs(Math.sin(now / 180 + f.t));
  f.root.position.y = j * .38; f.kneeL.rotation.x = f.kneeR.rotation.x = (1 - j) * .8; f.legL.rotation.x = f.legR.rotation.x = -(1 - j) * .4;
  f.armL.rotation.set(-2.95, 0, -.35 - j * .2); f.armR.rotation.set(-2.95, 0, .35 + j * .2);
}
// 肩を落とす（相手のゴールが決まったとき）：ゆっくりうなだれて、ため息のように上下する。v で少しずつ変える
// 0 … 肩を落としてうつむく　1 … ひざに手をついて前かがみ　2 … 肩を落として横を向く
// まゆ：q＝0 きりっと（内側が下がる）→ 1 八の字（内側が上がる、こまり顔）
export function browSad(f, q) { if (f.brows) f.brows.forEach(b => { const g = b.userData.sgn; b.rotation.z = g * (.38 - .72 * q); b.position.y = .012 * q; }); }
export function poseSlump(f, now, t, v) {
  poseReset(f);
  const q = easeIO(Math.max(0, t)), br = Math.sin(now / 560 + f.t) * .035 * q;
  browSad(f, q);
  if (v === 1) {
    f.hip.position.y = HIP - .1 * q; f.torso.rotation.x = .95 * q + br; f.head.rotation.x = -.3 * q;
    f.legL.rotation.set(-.35 * q, 0, -.1 * q); f.legR.rotation.set(-.35 * q, 0, .1 * q); f.kneeL.rotation.x = f.kneeR.rotation.x = .55 * q;
    f.armL.rotation.set(-.95 * q, 0, .12 * q); f.armR.rotation.set(-.95 * q, 0, -.12 * q);
    return;
  }
  f.hip.position.y = HIP - .04 * q; f.torso.rotation.x = .45 * q + br; f.head.rotation.x = (v === 0 ? .22 : .55) * q;   // 0 は顔（八の字のまゆ）が見えるよう、うつむきを浅く
  if (v === 2) f.head.rotation.y = .4 * q;
  f.armL.position.y = f.armR.position.y = .34 - .1 * q + br * .4;   // 肩が下がる
  f.armL.rotation.set(-.12 * q, 0, .1 * q); f.armR.rotation.set(-.12 * q, 0, -.1 * q);
}
// まばたき：2〜6秒ごとに 0.13秒だけ目を閉じる（ときどき2回続けて）。だれも同じ時にならないよう、選手ごとにばらばら
const BLINK_MS = 130;
export function blinkStep(f, now) {
  if (!f.lids) return;
  if (f.blinkEnd) {   // 閉じている。コマ落ちしても、閉じた目が少なくとも1コマは描かれる
    if (now < f.blinkEnd && now > f.blinkEnd - BLINK_MS * 4) return;
    f.blinkEnd = 0; f.eyes.visible = true; f.lids.visible = false;
    f.blinkAt = now + (Math.random() < .15 ? 150 : 2000 + Math.random() * 4000);
  } else if (now >= f.blinkAt) {
    if (now > f.blinkAt + 30000) { f.blinkAt = now + 500 + Math.random() * 4000; return; }   // 時計が大きく飛んだとき
    f.blinkEnd = now + BLINK_MS; f.eyes.visible = false; f.lids.visible = true;
  }
}
