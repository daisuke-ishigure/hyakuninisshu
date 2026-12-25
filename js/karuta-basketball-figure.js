/* 百人一首 かるたバスケットボールの選手（パンダ・ライオン）。顔・体・ユニフォームは、かるたラグビーと同じ形の js/karuta-dragonboat-figure.js をそのまま使い、
   腕と足だけを、ひじ・ひざの曲がるつなぎ目のない形（かるた海上綱引きと同じ作り方）につけかえる。くつはバスケットシューズ。
   座標：前が +z、床が y=0。右手は -x 側（arms[0]）。足は動いた分だけ床を踏んで進む（すべらない）。手は目標の点へ、ひじを逆算してのばす（ik）。 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { figure as base, mats, makeMats, canvasTex, browSad, blinkStep, NUMS } from './karuta-dragonboat-figure.js?20261223-11';
import { figure as snowFigure, mats as snowMats } from './karuta-snowboard-figure.js?20261225-07';   // ひつじ（審判）の頭だけを使う
export { mats, makeMats, canvasTex, blinkStep, NUMS };

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const THIGH = .215, SHIN = .205, UP = .215, FORE = .215, ANKLE = .085, SHOULDER = [.225, .335], TAU = Math.PI * 2;
export const STAND = THIGH + SHIN + ANKLE - .012;
const PANTS = ['#d42a3c', '#f7f6f1', '#24242b'], SKIN = ['#202027', '#f7b23a', '#e9bd96'], KIT = ['#d42a3c', '#2a5cc8', '#24242b'];
const HAND = .8, PALM = [.132, .122, .048];   // 手のひらの大きさ（かるたフィギュアの手と同じ形を、ボールを持てる大きさに縮める）
const G = {}; let M = null;

function limb(pts, joint) {   // 断面を回した管。関節の上下で骨0から骨1へなめらかに重みを移す。もよう（v）は付け根 1 → 先 0
  const p = new THREE.SplineCurve(pts.map(q => new THREE.Vector2(...q))).getPoints(44); p.forEach(v => { v.x = Math.max(0, v.x); }); p[0].x = p[p.length - 1].x = 0;
  const g = new THREE.LatheGeometry(p, 18), a = g.attributes.position, n = a.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), end = -pts[0][1];
  for (let i = 0; i < n; i++) { const y = -a.getY(i), u = clamp((y - joint) / .11 + .5, 0, 1), w = u * u * (3 - 2 * u); si[i * 4 + 1] = 1; sw[i * 4] = 1 - w; sw[i * 4 + 1] = w; g.attributes.uv.setY(i, 1 - clamp(y / end, 0, 1)); }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); return g;
}
let blackPants = null;
function parts() {
  if (M) return; blackPants = mats.pants[0]; mats.pants[0] = blackPants.clone(); mats.pants[0].color.set(PANTS[0]);   // パンダの短パンは赤（審判のひつじは黒のまま）
  const L = THIGH + SHIN, A = UP + FORE;
  G.leg = limb([[0, -L - .02], [.055, -L - .012], [.075, -L + .02], [.083, -THIGH - .08], [.084, -THIGH], [.1, -.1], [.106, -.01], [.074, .066], [0, .1]], THIGH);
  G.arm = limb([[0, -A - .01], [.045, -A + .01], [.062, -A + .05], [.068, -UP], [.084, -.13], [.09, -.03], [.066, .06], [0, .088]], UP);
  // 肉球：かるたフィギュア（js/karuta-figure.js）と同じ形・同じ色。真ん中にハートに近い形の大きな1つ、指先のほうに4つ。1つの形にまとめる
  { const [A, B, C] = PALM, one = (x, y, sx, sy) => { const g = new THREE.SphereGeometry(1, 14, 10); g.scale(sx, sy, .012); g.translate(x, y, C * Math.sqrt(Math.max(0, 1 - (x / A) ** 2 - (y / B) ** 2)) - .003); return g; };
    G.pads = mergeGeometries([one(-.024, .006, .034, .032), one(.024, .006, .034, .032), one(0, .034, .04, .03), ...[[-.07, -.036], [-.026, -.07], [.026, -.07], [.07, -.036]].map(([x, y]) => one(x, y, .025, .029))]); }
  G.ball = new THREE.SphereGeometry(1, 16, 12); G.lace = new THREE.BoxGeometry(1, 1, 1);
  const cloth = map => new THREE.MeshPhysicalMaterial({ map, roughness: .66, sheen: .25, sheenColor: 0xffffff, sheenRoughness: .7 }), bands = list => canvasTex(16, 512, (g, w, h) => list.forEach(([a, b, c]) => { g.fillStyle = c; g.fillRect(0, a * h, w, (b - a) * h + 1); }));
  const stripes = n => canvasTex(512, 16, (g, w, h) => { g.fillStyle = '#f7f6f1'; g.fillRect(0, 0, w, h); g.fillStyle = '#24242b'; for (let i = 0; i < n; i++) g.fillRect(i * w / n, 0, w / n / 2, h); });   // 審判の服のたてじま
  M = [0, 1, 2].map(t => ({
    leg: cloth(bands([[0, .47, PANTS[t]], ...(t ? [] : [[.435, .47, '#f7f6f1']]), [.47, .6, SKIN[t]], [.6, 1, '#f7f5ef'], [.64, .69, KIT[t]]])),
    arm: cloth(bands([[0, .1, KIT[t]], [.1, .2, '#f7f6f1'], [.2, .3, KIT[t]], [.3, .36, '#f7f6f1'], [.36, 1, SKIN[t]]])), skin: [mats.pandaB, mats.lion, null][t],
    shoe: new THREE.MeshPhysicalMaterial({ color: KIT[t], roughness: .42, clearcoat: .4 }), trim: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .5 }) }));
  M[2].shirt = cloth(stripes(12)); M[2].arm = cloth(canvasTex(512, 512, (g, w, h) => { g.fillStyle = SKIN[2]; g.fillRect(0, 0, w, h); g.drawImage(stripes(8).image, 0, 0, w, h * .34); g.fillStyle = '#24242b'; g.fillRect(0, h * .34, w, h * .03); }));
  M.pad = new THREE.MeshPhysicalMaterial({ color: 0xf7a3bc, roughness: .55, sheen: .35, sheenColor: 0xffd6e4, sheenRoughness: .5, clearcoat: .15, clearcoatRoughness: .5 });
}
const mesh = (parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m; };
function bones(parent, geo, mat, x, y, len) {
  const up = new THREE.Group(), low = new THREE.Group(); up.position.set(x, y, 0); low.position.y = -len; up.add(low); parent.add(up); up.updateWorldMatrix(true, true);
  const m = new THREE.SkinnedMesh(geo, mat); m.castShadow = true; m.frustumCulled = false; up.add(m); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton([up, low])); return { up, low };
}
/* ひつじ（審判）：頭は かるたスノーボードのひつじ。毛糸の帽子は外して、頭の上にも同じ毛をのせる。体は選手と同じ作りで、白黒のたてじまの服 */
function dressSheep(f, src) {
  M[2].skin = snowMats.sheep;
  const head = f.head; [...head.children].forEach(c => head.remove(c)); [...src.head.children].forEach(c => { if (c !== src.cap && c !== src.stars) head.add(c); });
  const drop = []; head.traverse(o => { if (o.material === snowMats.wear[3].knit) drop.push(o); }); drop.forEach(o => o.parent.remove(o));
  const wool = [[], []], tuft = (x, y, z, r, i) => { const g = new THREE.SphereGeometry(r, 16, 12); g.translate(x, y, z); wool[i % 2].push(g); };
  [[0, .33, .1, .13], [.15, .3, .1, .115], [-.15, .3, .1, .115], [.08, .37, -.03, .125], [-.08, .37, -.03, .125], [.23, .27, -.03, .12], [-.23, .27, -.03, .12], [0, .34, -.17, .14], [.17, .3, -.16, .125], [-.17, .3, -.16, .125], [.09, .25, .21, .085], [-.09, .25, .21, .085], [0, .42, .04, .1]].forEach((q, i) => tuft(...q, i));
  wool.forEach((l, i) => mesh(head, mergeGeometries(l), snowMats.wool[i]));
  // まばたき：まぶたをまとめて出し入れする（目は顔に固定）
  f.brows = []; f.eyes = new THREE.Group(); f.lids = new THREE.Group(); head.add(f.lids); src.lids.forEach(pv => { pv.visible = true; pv.scale.y = 1; f.lids.add(pv.parent); }); f.lids.visible = false;
  const del = []; f.hip.traverse(o => { if (!o.isMesh) return; if (o.material === mats.pants[0]) o.material = blackPants; else if (o.material === mats.jersey[0]) o.material = M[2].shirt; else if (o.material === mats.chest[0][NUMS[0]] || o.material === mats.back[0][NUMS[0]]) del.push(o); else if (o.material === mats.pandaW && o.parent === f.hip) { o.material = snowMats.wool[0]; o.scale.setScalar(1.35); } }); del.forEach(o => o.parent.remove(o));
}
export function makeFigure(team, num) {
  const sheep = team === 2 ? snowFigure(3) : null; parts(); const f = base(sheep ? 0 : team, sheep ? NUMS[0] : num); if (sheep) dressSheep(f, sheep); f.hip.remove(f.legL, f.legR); f.torso.remove(f.armL, f.armR);
  f.legs = [-1, 1].map(s => {
    const l = bones(f.hip, G.leg, M[team].leg, s * .105, -.01, THIGH), foot = new THREE.Group(); f.root.add(foot);
    mesh(foot, G.ball, M[team].shoe, 0, .066, .035, .082, .056, .132); mesh(foot, G.ball, M[team].shoe, 0, .115, -.02, .074, .062, .076); mesh(foot, G.ball, M[team].trim, 0, .026, .032, .088, .027, .142);
    mesh(foot, G.lace, M[team].trim, 0, .115, .058, .05, .012, .05).rotation.x = .62; return Object.assign(l, { s, foot });
  });
  f.arms = [-1, 1].map(s => { const a = bones(f.torso, G.arm, M[team].arm, s * SHOULDER[0], SHOULDER[1], UP), hand = new THREE.Group(); hand.position.y = -FORE - .035; hand.scale.setScalar(HAND); a.low.add(hand);
    mesh(hand, G.ball, M[team].skin, 0, 0, 0, ...PALM); if (!sheep) mesh(hand, G.pads, M.pad, 0, 0, 0, 1).castShadow = false; return Object.assign(a, { s, hand, at: v3(s * .34, .6, .08) }); });
  f.now = { crouch: .03, lean: 0, roll: 0, twist: 0, wide: .115, sad: 0, tuck: 0, hz: 0 }; f.vel = {}; f.ph = Math.random(); f.stride = 0; f.yaw = 0; f.look = [0, 0]; f.vx = f.vz = 0; return f;
}

/* ── 関節の逆算 ── */
const DN = v3(0, -1, 0), _d = v3(), _p = v3(), _a = v3(), _b = v3(), _t = v3(), _pole = v3(), _h = v3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
function ik(l, a, b, T, pole) {
  _d.copy(T).sub(l.up.position); const len = clamp(_d.length(), .06, (a + b) * .9985); _d.normalize(); _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
  const c = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1); _a.copy(_d).multiplyScalar(c).addScaledVector(_p, Math.sqrt(1 - c * c)); _b.copy(_d).multiplyScalar(len).addScaledVector(_a, -a).normalize();
  l.up.quaternion.setFromUnitVectors(DN, _a); l.low.quaternion.setFromUnitVectors(DN, _b.applyQuaternion(_q.copy(l.up.quaternion).invert()));
}
function glide(f, k, to, w, dt) { const x = w * dt, ex = 1 / (1 + x + .48 * x * x + .235 * x * x * x), v = f.vel[k] || 0, c = f.now[k] - to, m = (v + w * c) * dt; f.vel[k] = (v - w * m) * ex; f.now[k] = to + (c + m) * ex; }

/* ポーズごとの、しゃがむ深さ・前かがみ・足の幅と、両手の行き先（足もとから見た位置。s＝-1 右手・1 左手） */
const j = (t, f) => Math.abs(Math.sin(t * 5.4 + f.t));
const POSES = {
  stand: { c: .04, l: .04, w: .12, h: (s, t, f) => [s * .35, .56 + Math.sin(t * 2 + f.t) * .012, .1] },
  ready: { c: .1, l: .16, w: .17, h: (s, t, f) => [s * .36, .66 + Math.sin(t * 2.6 + f.t) * .02, .3] },
  guard: { c: .14, l: .15, w: .24, h: (s, t, f) => [s * .56, .84 + Math.sin(t * 3.4 + f.t + s) * .08, .26] },       // マンツーマン：腰を落として両手を広げる
  zone: { c: .1, l: .08, w: .22, h: (s, t, f) => [s * .54, 1.12 + Math.sin(t * 3 + f.t + s) * .07, .18] },          // ゾーン：両手を上げてパスの道をふさぐ
  press: { c: .13, l: .28, w: .2, h: (s, t, f) => [s * .3, .74 + Math.sin(t * 7 + f.t + s * 1.6) * .1, .5 + Math.cos(t * 7 + s) * .07] },   // プレッシャー：前に出て手をのばす
  screen: { c: .07, l: -.03, w: .25, h: s => [s * -.07, .8 + s * .03, .3] },                                         // スクリーン：足を広げ、胸の前で腕を組んで動かない
  call: { c: .1, l: .08, w: .17, h: (s, t, f) => (s > 0 ? [.46, 1.34 + Math.sin(t * 8 + f.t) * .07, .12] : [-.3, .72, .34]) },   // パスちょうだい
  catch: { c: .08, l: .08, w: .15, h: s => [s * .14, .98, .52] },
  chestPass: { c: .06, l: .26, w: .15, h: s => [s * .13, .9, .7] },
  overPass: { c: .04, l: .2, w: .14, h: s => [s * .16, 1.36, .56] },
  follow: { c: .0, l: -.05, w: .12, h: s => (s < 0 ? [-.27, 1.5, .4] : [.34, 1.02, .34]) },                          // シュートを放したあと、手首を返して残す
  slam: { c: .02, l: .22, w: .16, h: s => (s < 0 ? [-.2, 1.36, .56] : [.42, .95, .2]) },
  block: { c: .0, l: -.03, w: .15, h: (s, t) => [s * .27, 1.53 + Math.sin(t * 9 + s) * .02, .26] },
  tight: { c: .06, l: .02, w: .2, h: (s, t, f) => [s * .3, 1.42 + Math.sin(t * 6 + f.t + s) * .05, .28] },
  poke: { c: .16, l: .5, w: .22, h: s => (s < 0 ? [-.1, .62, .82] : [.44, .72, -.06]) },                             // ボールへ手をのばす
  beaten: { c: .13, l: -.16, w: .26, h: (s, t) => [s * .58, .98 + Math.sin(t * 16 + s) * .06, .1] },                // ぬかれてよろめく
  cheer: { c: .02, l: -.05, w: .15, h: (s, t, f) => [s * .47, 1.34 + j(t, f) * .1, .08], hop: 1 },
  guts: { c: .08, l: .02, w: .19, h: (s, t, f) => (s < 0 ? [-.34, 1.0 + j(t * 1.3, f) * .2, .28] : [.33, .62, .24]) },
  five: { c: .03, l: .06, w: .14, h: s => (s < 0 ? [-.2, 1.34, .5] : [.34, .6, .08]) },                            // ハイタッチ
  slump: { c: .05, l: .4, w: .13, h: (s, t, f) => [s * .27, .42 + Math.sin(t * 1.7 + f.t) * .012, .16], sad: 1 },
  knees: { c: .13, l: .74, w: .2, h: s => [s * .17, .37, .24], sad: 1 },
  toss: { c: .0, l: -.04, w: .16, h: s => [s * .5, 1.42, .2] },                                                    // 審判：両手でボールを真上へ上げる
  tip: { c: .0, l: .0, w: .13, h: s => (s < 0 ? [-.2, 1.62, .24] : [.36, .8, .12]) },
};
/* 1コマ。c：{ pose, face, vx, vz（足もとから見た速さ m/秒）, y（床からの高さ）, look [横, 縦]（顔の向き）, ball（ボールの位置。足もとから見た点。手がついていく）, hold 'both'｜'dribble'｜'shoot', side（ドリブルの手 -1 右・1 左）, sad } */
export function pose(f, c, t, dt) {
  const P = POSES[c.pose] || POSES.stand, n = f.now, sp = Math.hypot(c.vx, c.vz), run = clamp((sp - .5) / 2.2, 0, 1), air = clamp(c.y / .22, 0, 1), hop = P.hop && !c.y ? j(t, f) : 0;
  f.vx = lerp(f.vx, c.vx, 1 - Math.exp(-dt * 9)); f.vz = lerp(f.vz, c.vz, 1 - Math.exp(-dt * 9));
  const ax = clamp((c.vx - f.vx) * .05, -.18, .18), az = clamp((c.vz - f.vz) * .05, -.22, .22);   // 走り出し・止まるときの体のかたむき
  glide(f, 'crouch', air ? .01 : Math.max(P.c * (1 - run * .3), c.load || 0) + run * .03 + (P.hop ? (1 - hop) * .05 : 0), 15, dt);
  glide(f, 'lean', P.l * (1 - run * .35) + clamp(f.vz, -3, 5) * .05 + az, 12, dt); glide(f, 'roll', -clamp(f.vx, -4, 4) * .035 - ax, 11, dt);
  glide(f, 'twist', c.hold === 'dribble' ? c.side * -.16 : c.hold === 'shoot' || c.pose === 'follow' || c.pose === 'slam' ? .2 : c.pose === 'poke' ? .45 : 0, 12, dt);
  glide(f, 'wide', P.w, 11, dt); glide(f, 'sad', P.sad || c.sad ? 1 : 0, 6, dt); glide(f, 'tuck', air, 16, dt);
  const L = clamp(.2 + sp * .125, .2, .62);   // 1歩の長さ。足は、床についている間は体が進んだ分だけうしろへ残る
  f.ph += (sp * dt) / (L * 2); if (sp < .12) f.ph += (Math.round(f.ph * 2) / 2 - f.ph) * Math.min(1, dt * 8);
  const amp = clamp(sp / .5, 0, 1), ux = sp > .05 ? c.vx / sp : 0, uz = sp > .05 ? c.vz / sp : 1, bob = Math.abs(Math.sin(f.ph * TAU)) * .035 * run;
  f.root.position.y = c.y; f.hip.position.set(0, STAND - n.crouch + bob + hop * .2, n.hz); f.hip.rotation.set(n.lean * .3, Math.sin(f.ph * TAU) * .1 * run, n.roll * .5);
  f.torso.rotation.set(n.lean * .7, n.twist + Math.sin(f.ph * TAU) * -.16 * run, n.roll * .5 + (c.pose === 'stand' ? Math.sin(t * 1.3 + f.t) * .012 : 0));
  f.look[0] += (clamp(c.look[0], -1.05, 1.05) - f.look[0]) * Math.min(1, dt * 8); f.look[1] += (clamp(c.look[1], -.62, .5) - f.look[1]) * Math.min(1, dt * 8);
  f.head.rotation.set(-n.lean * .85 * (1 - n.sad * .8) + f.look[1] * (1 - n.sad) + n.sad * .24, (f.look[0] - n.twist * .8) * (1 - n.sad * .7), -n.roll * .5); browSad(f, clamp(n.sad + (c.pose === 'beaten' ? .8 : 0), 0, 1));
  f.hip.updateMatrix(); f.torso.updateMatrix(); _m.copy(f.hip.matrix).invert();
  f.legs.forEach((l, i) => {
    let u = f.ph + i * .5; u -= Math.floor(u); let off, up = 0;
    if (u < .5) off = L * (.5 - u * 2); else { const q = (u - .5) * 2, e = q * q * (3 - 2 * q); off = L * (e - .5); up = Math.sin(q * Math.PI) * (.05 + run * .15); }
    const stag = (1 - amp) * (i ? .06 : -.05), tk = n.tuck, x = l.s * n.wide + ux * off * amp, z = uz * off * amp + stag;
    l.foot.position.set(lerp(x, l.s * .11, tk), up * amp + hop * .2 + tk * (i ? .1 : .02), lerp(z, i ? .1 : -.16, tk));
    l.foot.rotation.set(up * amp * (uz > -.2 ? 2.4 : -1) + tk * (i ? .35 : .75) + hop * .5, l.s * (.18 + n.wide * .7) * (1 - run), 0);
    _t.set(l.foot.position.x, l.foot.position.y + ANKLE, l.foot.position.z - .015).applyMatrix4(_m); ik(l, THIGH, SHIN, _t, _pole.set(l.s * .35, .4, 1));
  });
  _m.premultiply(_m2.copy(f.torso.matrix).invert());
  f.arms.forEach((a, i) => {
    const s = a.s, B = c.ball, sw = Math.sin(f.ph * TAU) * (i ? -1 : 1); let k = 14; _h.set(...P.h(s, t, f)); if (hop) _h.y += hop * .2;
    if (run > 0 && (c.pose === 'stand' || c.pose === 'ready' || c.pose === 'call')) _h.lerp(_t.set(s * .33, .68 + Math.max(0, sw) * .2, sw * .34), run);   // 走るときは腕をふる
    if (c.reach && s < 0) { _h.lerp(c.reach, c.rw); k = 14 + 46 * c.rw; }   // ボールへ手をのばす（ジャンプボール）
    if (B) {
      if (c.hold === 'both') { _h.set(B.x + s * .17, B.y - .03, B.z - .03); k = 30; }
      else if (c.hold === 'shoot') { if (s < 0) _h.set(B.x - .02, B.y - .13, B.z - .07); else _h.set(B.x + .32, B.y - .34, B.z + .05); k = 30; }
      else if (c.hold === 'dribble') { if (s === c.side) { _h.set(B.x, Math.max(B.y + .17, .6), B.z - .04); k = 34; } else _h.set(s * .38, .82, .38); }
    }
    a.at.lerp(_h, 1 - Math.exp(-dt * k)); _t.copy(a.at).applyMatrix4(_m);
    const need = clamp(_t.distanceTo(a.up.position) * 1.02, UP + FORE, (UP + FORE) * (c.reach && s < 0 ? 1.72 + .28 * c.rw : 1.72)), ex = need / (UP + FORE);   // 頭が大きいので、頭の上へのばすときだけ腕を少し長くする
    a.low.position.y = -UP * ex; a.low.scale.y = ex; a.up.scale.set(1, 1, 1); a.hand.scale.y = HAND / ex; ik(a, UP * ex, FORE * ex, _t, _pole.set(s * .8, -.75, -.3));
    // 手のひらの向き：ボールを持つ手はボールへ、上げた手・守りの手は前へ、下ろした手は体のほうへ
    const held = B && (c.hold !== 'dribble' || s === c.side), open = clamp((a.at.y - .68) / .16, 0, 1); if (held) _t.set(B.x, B.y, B.z).sub(a.at); else if (c.reach && s < 0) _t.copy(c.reachTo).sub(a.at); else _t.set(-s * (1 - open), 0, open + .05);
    _q.copy(f.hip.quaternion).multiply(f.torso.quaternion).multiply(a.up.quaternion).multiply(a.low.quaternion).invert(); _t.applyQuaternion(_q);
    if (_t.x * _t.x + _t.z * _t.z > .0006) { const d = Math.atan2(_t.x, _t.z) - a.hand.rotation.y; a.hand.rotation.y += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt * 16)); }
  });
}
