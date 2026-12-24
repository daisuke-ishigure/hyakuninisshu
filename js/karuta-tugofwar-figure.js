/* 百人一首 かるた海上綱引きの選手（パンダ・ライオン）。顔・体・ユニフォームは、かるたラグビーと同じ形の js/karuta-dragonboat-figure.js をそのまま使い、
   腕と足だけを、ひじ・ひざの曲がるつなぎ目のない形（スノーボードと同じ作り方）につけかえる。
   座標：前（相手のほう）が +z、浮き台の上面が y=0。足は浮き台に、手は綱につけたまま、体の傾きに合わせてひじとひざの曲がりを逆算する（ik）。 */
import * as THREE from 'three';
import { figure as base, mats, makeMats, canvasTex, browSad, blinkStep } from './karuta-dragonboat-figure.js?20261223-11';
export { mats, makeMats, canvasTex, browSad, blinkStep };

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const THIGH = .215, SHIN = .205, UP = .215, FORE = .215, ANKLE = .085, SHOULDER = [.225, .335];
const PANTS = ['#24242b', '#f7f6f1'], SKIN = ['#202027', '#f7b23a'], KIT = ['#d42a3c', '#2a5cc8'];
const G = {}; let M = null;

function limb(pts, joint) {   // 断面を回した管。関節の上下で骨0から骨1へなめらかに重みを移す。もよう（v）は付け根 1 → 先 0
  const p = new THREE.SplineCurve(pts.map(q => new THREE.Vector2(...q))).getPoints(52); p.forEach(v => { v.x = Math.max(0, v.x); }); p[0].x = p[p.length - 1].x = 0;
  const g = new THREE.LatheGeometry(p, 24), a = g.attributes.position, n = a.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), end = -pts[0][1];
  for (let i = 0; i < n; i++) { const y = -a.getY(i), u = clamp((y - joint) / .11 + .5, 0, 1), w = u * u * (3 - 2 * u); si[i * 4 + 1] = 1; sw[i * 4] = 1 - w; sw[i * 4 + 1] = w; g.attributes.uv.setY(i, 1 - clamp(y / end, 0, 1)); }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); return g;
}
function parts() {
  if (M) return; const L = THIGH + SHIN, A = UP + FORE;
  G.leg = limb([[0, -L - .02], [.055, -L - .012], [.075, -L + .02], [.083, -THIGH - .08], [.084, -THIGH], [.1, -.1], [.106, -.01], [.074, .066], [0, .1]], THIGH);
  G.arm = limb([[0, -A - .01], [.045, -A + .01], [.062, -A + .05], [.068, -UP], [.084, -.13], [.09, -.03], [.066, .06], [0, .088]], UP);
  G.ball = new THREE.SphereGeometry(1, 20, 14); G.ring = new THREE.TorusGeometry(.082, .014, 8, 24);
  const cloth = map => new THREE.MeshPhysicalMaterial({ map, roughness: .66, sheen: .25, sheenColor: 0xffffff, sheenRoughness: .7 }), bands = list => canvasTex(16, 512, (g, w, h) => list.forEach(([a, b, c]) => { g.fillStyle = c; g.fillRect(0, a * h, w, (b - a) * h + 1); }));
  M = [0, 1].map(t => ({
    leg: cloth(bands([[0, .47, PANTS[t]], [.47, .57, SKIN[t]], [.57, 1, KIT[t]], [.63, .68, '#f7f5ef'], [.73, .78, '#f7f5ef']])),
    arm: cloth(bands([[0, .1, KIT[t]], [.1, .2, '#f7f6f1'], [.2, .3, KIT[t]], [.3, .36, '#f7f6f1'], [.36, 1, SKIN[t]]])), skin: t ? mats.lion : mats.pandaB }));
}
const mesh = (parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m; };
function bones(parent, geo, mat, x, y, len) {
  const up = new THREE.Group(), low = new THREE.Group(); up.position.set(x, y, 0); low.position.y = -len; up.add(low); parent.add(up); up.updateWorldMatrix(true, true);
  const m = new THREE.SkinnedMesh(geo, mat); m.castShadow = true; m.frustumCulled = false; up.add(m); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton([up, low])); return { up, low };
}
export function makeFigure(team) {
  parts(); const f = base(team, 9); f.hip.remove(f.legL, f.legR); f.torso.remove(f.armL, f.armR);
  f.legs = [-1, 1].map(s => {
    const l = bones(f.hip, G.leg, M[team].leg, s * .105, -.01, THIGH), foot = new THREE.Group(); f.root.add(foot);
    mesh(foot, G.ball, mats.boot, 0, .058, .03, .084, .058, .135); mesh(foot, G.ball, mats.boot, 0, .09, -.015, .074, .06, .08); mesh(foot, G.ball, mats.sole, 0, .018, .03, .082, .02, .135); return Object.assign(l, { s, foot });
  });
  f.arms = [-1, 1].map(s => { const a = bones(f.torso, G.arm, M[team].arm, s * SHOULDER[0], SHOULDER[1], UP), hand = mesh(a.low, G.ball, M[team].skin, 0, -FORE - .02, 0, .078, .07, .078); return Object.assign(a, { s, hand, at: v3() }); });
  f.now = { lean: -.12, bend: 0, crouch: .05, hz: 0, reach: .36, hy: .2, free: 0, oops: 0 }; f.vel = {}; f.grab = [v3(), v3()]; f.tuck = 0; return f;
}
/* ── 関節の逆算 ── */
const DN = v3(0, -1, 0), _d = v3(), _p = v3(), _a = v3(), _b = v3(), _t = v3(), _pole = v3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
function ik(l, a, b, T, pole) {
  _d.copy(T).sub(l.up.position); const len = clamp(_d.length(), .06, (a + b) * .9985); _d.normalize(); _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
  const c = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1); _a.copy(_d).multiplyScalar(c).addScaledVector(_p, Math.sqrt(1 - c * c)); _b.copy(_d).multiplyScalar(len).addScaledVector(_a, -a).normalize();
  l.up.quaternion.setFromUnitVectors(DN, _a); l.low.quaternion.setFromUnitVectors(DN, _b.applyQuaternion(_q.copy(l.up.quaternion).invert()));
}
function glide(f, k, to, w, dt) { const x = w * dt, ex = 1 / (1 + x + .48 * x * x + .235 * x * x * x), v = f.vel[k] || 0, c = f.now[k] - to, m = (v + w * c) * dt; f.vel[k] = (v - w * m) * ex; f.now[k] = to + (c + m) * ex; }
const HANDS = [v3(), v3()];
/* s：x 傾き（＋前）・g 重心の移動・pull 自分が引いている強さ・yank 引かれている強さ・brace 踏ん張り中・danger 0〜1・look 顔を画面のほうへ向ける角度・air 'fly' 落ちている 'swim' 海から顔を出す・'climb' 筏に這い上がる（f.grab に手をつく所）・'oops' 頭をかく（落ちてしまった照れ。勝って喜んでいるように見せない） 'cheer' 喜ぶ 'sad' がっかり */
export function pose(f, s, t, dt) {
  const n = f.now, d = s.danger, air = s.air, cheer = air === 'cheer', off = !!air, j = cheer ? Math.abs(Math.sin(t * 5.2)) : 0;
  const lean = off ? 0 : -.13 + s.x * (s.x > 0 ? .56 : .42) - s.pull * .16 - s.brace * .1, bend = off ? (air === 'sad' ? .4 : air === 'oops' ? .12 : 0) : clamp(s.x, 0, 1.4) * .3 + clamp(s.x, -1.4, 0) * .1 + s.yank * .22 - s.pull * .14 + s.g * .16 + s.brace * .16;
  glide(f, 'lean', lean, 15, dt); glide(f, 'bend', bend, 13, dt); glide(f, 'crouch', cheer ? .02 + (1 - j) * .07 : off ? .03 : .055 + s.brace * .085 + s.pull * .035 + d * .03, 14, dt); glide(f, 'hz', off ? 0 : s.g * .075 - s.brace * .03, 12, dt);
  glide(f, 'reach', air === 'fly' ? .38 : off ? .3 : .33 + s.yank * .09 + clamp(s.x, 0, 1) * .04 - s.pull * .08 - s.brace * .03, 16, dt); glide(f, 'hy', air === 'fly' ? .26 : off ? .2 : .2 + clamp(-s.x, 0, 1) * .05 - s.brace * .02, 14, dt); glide(f, 'free', off && air !== 'fly' ? 1 : 0, 9, dt); glide(f, 'oops', air === 'oops' ? 1 : 0, 9, dt);
  const shake = off ? 0 : (s.pull * .5 + s.brace * .7 + d * .6), q1 = Math.sin(t * 43) * .008 * shake, q2 = Math.sin(t * 37 + 1) * .012 * shake, h = THIGH + SHIN + ANKLE - .01 - n.crouch;
  f.hip.position.set(q1, Math.max(.285, Math.cos(n.lean) * h - Math.abs(Math.sin(n.lean)) * .05), Math.sin(n.lean) * h * .92 + n.hz); f.hip.rotation.set(n.lean * .55, 0, q2 * .5);
  f.torso.rotation.set(n.lean * .5 + n.bend, d * Math.sin(t * 7) * .12, q2 + d * Math.sin(t * 6.1) * .1); f.head.rotation.set(-(n.lean * .75 + n.bend * .8) + (s.brace ? .16 : 0) + s.pull * .06 + (air === 'sad' ? .35 : air === 'oops' ? .14 : 0), d * Math.sin(t * 7 + 1) * -.1 + s.look, q2 * 2 + n.oops * .24); f.head.position.set(-n.oops * .05, .756 - n.oops * .035, n.oops * .03);
  browSad(f, off ? (cheer ? .25 : air === 'fly' || air === 'sad' ? 1 : air === 'oops' ? .6 : .1) : clamp(d * 1.3 - s.brace, 0, 1)); if (cheer) f.hip.position.y += j * .2; f.hip.updateMatrix(); f.torso.updateMatrix();
  // 足：前後に開いてふんばる。あぶないときは、足をふみかえてよろめく
  _m.copy(f.hip.matrix).invert();
  f.legs.forEach((l, i) => {
    const front = i ? 1 : -1, st = Math.max(0, Math.sin(t * 13 + i * Math.PI)) * d, open = lerp(1, .25, n.free), wide = .13 + s.brace * .025, kick = air === 'fly' ? Math.sin(t * 11 + i * 3.1) * .13 : air === 'swim' ? Math.sin(t * 5 + i * 3.1) * .08 : 0, tuck = air === 'climb' ? f.tuck * (i ? 1 : .75) : 0;
    l.foot.position.set(l.s * wide, st * .075 + (cheer ? j * .2 : 0) + tuck * .2, front * (.17 + s.brace * .05) * open + s.x * .1 * d * Math.sin(t * 6.5 + i * 3) + kick + tuck * .13); l.foot.rotation.set(front < 0 && !off ? st * .5 : cheer ? j * .5 : 0, l.s * .2, 0);
    _t.set(l.foot.position.x, l.foot.position.y + ANKLE, l.foot.position.z - .015).applyMatrix4(_m); ik(l, THIGH, SHIN, _t, _pole.set(l.s * .3, .4, 1));
  });
  // 手：両手で綱をにぎる（[1] が前の手）。海に入るまではなさない。勝って喜ぶときも、前の手は綱をにぎったまま
  f.arms.forEach((a, i) => {
    const w = t * 12 + i * 2.6; HANDS[i].set(a.s * .035, n.hy + (i ? .015 : 0), n.reach + (i ? .045 : -.075)); _t.copy(HANDS[i]);
    const loose = cheer && i ? 0 : n.free; if (loose > .01) { if (air === 'sad') _b.set(a.s * .3, -.08, .06); else if (air === 'climb') _b.copy(f.grab[i]).applyMatrix4(_m).applyMatrix4(_m2.copy(f.torso.matrix).invert()); else if (air === 'oops') { const k = t % 2.2 < 1.5 ? Math.sin(t * 19) : 0; i ? _b.set(.31 + k * .025, .93 - k * .025, f.team ? .22 : .13) : _b.set(a.s * .29, -.07, .06); } else if (air === 'swim') _b.set(a.s * .42, .36 + Math.sin(t * 4 + i) * .04, .2 + Math.cos(t * 4 + i) * .06); else if (cheer) _b.set(a.s * .44, .68 + j * .04, .06); else _b.set(a.s * .46, .5 + Math.sin(w) * .16, .12 + Math.cos(w) * .14); _t.lerp(_b, loose); }
    if (n.free < .5) { _t.applyMatrix4(f.torso.matrix).applyMatrix4(f.hip.matrix); _t.y = Math.max(_t.y, .13); _t.applyMatrix4(_m).applyMatrix4(_m2.copy(f.torso.matrix).invert()); }   // 手は板より下へ行かない
    const ex = i ? n.oops * .17 : 0, len = UP + ex, sc = 1 + ex / FORE; a.low.position.y = -len; a.low.scale.y = sc; a.hand.scale.y = .07 / sc; ik(a, len, FORE + ex, _t,   /* 頭が大きいので、頭をかくときだけ腕を少し長くする */ air === 'oops' && i ? _pole.set(a.s, -.25, 0) : _pole.set(a.s * .75, -.8, -.25)); a.at.copy(_t);
  });
}
export const handWorld = (f, i, out) => f.arms[i].hand.getWorldPosition(out);   // 手の形がある所そのもの（綱はここを通す）
