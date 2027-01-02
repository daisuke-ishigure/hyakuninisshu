/* 百人一首 かるた駅伝：走り終えたランナーが倒れこむ・休む・立ち上がる動きと、介抱する仲間の動き。
   走る動き（js/karuta-ekiden-figure.js の pose）は「足が地面につく高さ」で腰を決めるので、座る・寝る姿では体が宙に浮く。
   ここでは、腰の位置と向き・両足・両手の置き場所を決めて、ひざとひじは逆算（ik）で曲げる。おしりや背中は、地面にうまらない高さまで持ち上げる（ground）。
   座標は選手の root から見た位置：前が +z、地面が y=0、右が -x。左右の順は [右, 左]。 */
import * as THREE from 'three';
import { browSad } from './karuta-dragonboat-figure.js?20261223-11';
const THIGH = .215, SHIN = .205, UP = .215, FORE = .25, ANKLE = .085, HAND = .8;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FLAT = [0, 0], BACK = [2.85, 0], HEEL = [-1.25, .3];   // 足の向き [縦, 外向き]：地面にべったり・つま先をうしろへのばして甲をつける・かかとをつけてつま先を上げる
const same = (x, y, z) => [[-x, y, z], [x, y, z]];
/* 姿の表。hip 腰の位置、rot 腰の向き [前かがみ, ひねり, 横]、tor 胸、head 頭、feet 足首、toe 足の向き、knee ひざの向く方、hands 手、elbow ひじの向く方、sad こまり顔、pant 息の荒さ、shut 目をとじる */
const POSE = {
  stand: { hip: [0, .5, 0], rot: [0, 0, 0], tor: [.04, 0, 0], head: [0, 0, 0], feet: same(.12, .085, 0), toe: FLAT, knee: same(.1, 0, 1), hands: same(.38, .5, .1), elbow: same(.5, 0, -1) },
  cheer: { hip: [0, .5, 0], rot: [0, 0, 0], tor: [-.06, 0, 0], head: [-.12, 0, 0], feet: same(.14, .085, 0), toe: FLAT, knee: same(.1, 0, 1), hands: same(.5, 1.2, .05), elbow: same(1, 0, -.2), hop: 1 },
  knees: { hip: [0, .44, -.1], rot: [.35, 0, 0], tor: [.55, 0, 0], head: [-.55, 0, 0], feet: same(.15, .085, 0), toe: FLAT, knee: same(.2, 0, 1), hands: same(.18, .36, .15), elbow: same(1, 0, -.3), sad: .8, pant: 1 },
  drop: { hip: [0, .31, -.02], rot: [.1, 0, 0], tor: [.35, 0, 0], head: [-.1, 0, 0], feet: same(.12, .095, -.22), toe: BACK, knee: same(.1, -.4, 1), hands: same(.3, .3, .2), elbow: same(.6, 0, -1), sad: 1, pant: 1 },
  four: { hip: [0, .33, -.22], rot: [.95, 0, 0], tor: [.28, 0, 0], head: [-.66, 0, 0], feet: same(.13, .095, -.44), toe: BACK, knee: same(.1, -.5, 1), hands: same(.27, .06, .2), elbow: same(1, 0, -.4), sad: 1, pant: 1.3 },
  bow: { hip: [0, .3, -.26], rot: [1.0, 0, 0], tor: [.55, 0, 0], head: [-.35, .25, 0], feet: same(.13, .095, -.44), toe: BACK, knee: same(.1, -.5, 1), hands: same(.3, .06, .36), elbow: same(1, .2, -.2), sad: 1, pant: 1, shut: 1 },
  prone: { hip: [0, .15, 0], rot: [1.42, 0, 0], tor: [-.12, 0, 0], head: [.05, -1.15, 0], feet: [[-.14, .09, -.43], [.17, .09, -.41]], toe: BACK, knee: same(.3, -1, 0), hands: [[-.5, .07, .58], [.42, .07, .2]], elbow: same(1, .3, 0), sad: .8, pant: .8, shut: 1 },
  supine: { hip: [0, .15, 0], rot: [-1.42, 0, 0], tor: [.12, 0, 0], head: [.12, .12, 0], feet: [[-.24, .09, .41], [.14, .085, .22]], toe: [[-1.3, .5], [0, .2]], knee: [[-.3, 1, 0], [.15, 1, .3]], hands: same(.6, .07, -.5), elbow: same(.2, 1, .6), sad: .7, pant: 1.3, shut: 1 },
  side: { hip: [0, .17, 0], rot: [-1.42, 1.25, 0], tor: [.06, .1, .12], head: [.1, .1, .1], feet: [[.16, .2, .36], [.2, .1, .28]], toe: [[-1.2, 1.2], [-1.2, 1.2]], knee: [[1, .3, .1], [1, 0, .1]], hands: [[.4, .1, -.22], [.5, .07, -.42]], elbow: [[1, .6, .3], [1, 0, .4]], sad: .9, pant: 1, shut: 1 },
  sit: { hip: [0, .1, 0], rot: [-.28, 0, 0], tor: [-.05, 0, 0], head: [-.1, 0, 0], feet: [[-.2, .09, .41], [.19, .085, .3]], toe: [HEEL, FLAT], knee: same(.15, 1, .3), hands: same(.36, .06, -.27), elbow: same(.3, 0, -1), sad: .9, pant: 1.2 },
  slump: { hip: [0, .1, 0], rot: [-.02, 0, 0], tor: [.3, 0, 0], head: [.22, 0, 0], feet: same(.2, .085, .3), toe: FLAT, knee: same(.25, 1, .3), hands: same(.27, .32, .2), elbow: same(1, 0, 0), sad: 1, pant: 1, shut: 1 },
  sip: { hip: [0, .1, 0], rot: [-.1, 0, 0], tor: [.02, 0, 0], head: [-.2, 0, 0], feet: [[-.18, .085, .3], [.2, .09, .4]], toe: [FLAT, HEEL], knee: same(.2, 1, .3), hands: [[-.24, .3, .18], [.1, .66, .4]], elbow: [[-1, 0, 0], [1, -.3, 0]] },
  joy: { hip: [0, .1, 0], rot: [-.1, 0, 0], tor: [0, 0, 0], head: [-.1, 0, 0], feet: [[-.18, .085, .3], [.2, .09, .4]], toe: [FLAT, HEEL], knee: same(.2, 1, .3), hands: same(.5, .84, .1), elbow: same(1, 0, -.2), wave: 1 },
  heel: { hip: [0, .28, -.14], rot: [.05, 0, 0], tor: [.16, 0, 0], head: [0, 0, 0], feet: same(.12, .095, -.24), toe: BACK, knee: same(.3, -.2, 1), hands: same(.17, .3, .1), elbow: same(1, 0, -.3), sad: .8, pant: 1 },
  heelSip: { hip: [0, .28, -.14], rot: [0, 0, 0], tor: [.02, 0, 0], head: [-.2, 0, 0], feet: same(.12, .095, -.24), toe: BACK, knee: same(.3, -.2, 1), hands: [[-.17, .3, .1], [.1, .84, .26]], elbow: [[-1, 0, -.3], [1, -.3, 0]] },
  heelJoy: { hip: [0, .31, -.03], rot: [0, 0, 0], tor: [-.03, 0, 0], head: [-.12, 0, 0], feet: same(.12, .095, -.22), toe: BACK, knee: same(.2, -.3, 1), hands: same(.5, 1.02, .05), elbow: same(1, 0, -.2), wave: 1 },
  lean: { hip: [0, .4, -.04], rot: [.22, 0, 0], tor: [.3, 0, .06], head: [.2, .1, .1], feet: [[-.12, .085, .06], [.13, .085, -.14]], toe: FLAT, knee: same(-.05, 0, 1), hands: same(.68, .84, 0), elbow: same(1, 1, -.5), sad: 1, pant: 1.2, shut: 1 },
  sag: { hip: [0, .31, -.06], rot: [.3, 0, .05], tor: [.3, 0, .08], head: [.25, .15, .1], feet: [[-.12, .085, .08], [.13, .085, -.18]], toe: FLAT, knee: same(-.05, 0, 1), hands: same(.68, .84, 0), elbow: same(1, 1, -.5), sad: 1, pant: 1.2, shut: 1 },
  leanSip: { hip: [0, .48, 0], rot: [.05, 0, 0], tor: [.06, 0, 0], head: [-.2, 0, 0], feet: same(.13, .085, 0), toe: FLAT, knee: same(.05, 0, 1), hands: same(.68, .86, 0), elbow: same(1, 1, -.5) },
  // ここから仲間：片ひざをついて世話をする、立って肩をかす
  kneel: { hip: [0, .33, -.04], rot: [.08, 0, 0], tor: [.2, 0, 0], head: [.1, 0, 0], feet: [[-.12, .095, -.25], [.15, .085, .17]], toe: [BACK, FLAT], knee: [[-.1, -.5, 1], [.3, 1, 1]], hands: same(.2, .45, .35), elbow: same(1, -.3, -.3), sad: .5 },
  prop: { hip: [0, .47, 0], rot: [.05, 0, 0], tor: [.08, 0, 0], head: [0, 0, 0], feet: same(.15, .085, 0), toe: FLAT, knee: same(.2, 0, 1), hands: same(.38, .5, .15), elbow: same(1, -.3, -.3), sad: .5 },
};
// 表を、数を並べた列（43個）にする。0-2 腰の位置 3-5 腰の向き 6-8 胸 9-11 頭 12-17 足首 18-21 足の向き 22-27 ひざ 28-33 手 34-39 ひじ 40 こまり顔 41 息 42 はね 43 手をふる
const two = t => (Array.isArray(t[0]) ? t : [t, t]), flat = p => [...p.hip, ...p.rot, ...p.tor, ...p.head, ...p.feet.flat(), ...two(p.toe).flat(), ...p.knee.flat(), ...p.hands.flat(), ...p.elbow.flat(), p.sad || 0, p.pant || 0, p.hop || 0, p.wave || 0];
const LIST = Object.fromEntries(Object.entries(POSE).map(([k, p]) => [k, flat(p)]));
// 左右を入れかえた姿（道の反対側で休むとき）
const nx = ([x, y, z]) => [-x, y, z], ny = ([x, y, z]) => [x, -y, -z], sw = ([a, b]) => [nx(b), nx(a)];
const MIRROR = Object.fromEntries(Object.entries(POSE).map(([k, p]) => [k, flat({ ...p, hip: nx(p.hip), rot: ny(p.rot), tor: ny(p.tor), head: ny(p.head), feet: sw(p.feet), toe: [...two(p.toe)].reverse(), knee: sw(p.knee), hands: sw(p.hands), elbow: sw(p.elbow) })]));

const DN = v3(0, -1, 0), _a = v3(), _b = v3(), _d = v3(), _p = v3(), _t = v3(), _o = v3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _k = new THREE.Matrix4();
function ik(l, a, b, T, pole) {   // 付け根から T へ、pole の向きに関節を曲げてとどかせる
  _d.copy(T).sub(l.up.position); const len = clamp(_d.length(), Math.abs(a - b) + .05, (a + b) * .998); _d.normalize(); _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
  const c = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1); _a.copy(_d).multiplyScalar(c).addScaledVector(_p, Math.sqrt(1 - c * c)); _b.copy(_d).multiplyScalar(len).addScaledVector(_a, -a).normalize();
  l.up.scale.set(1, 1, 1); l.low.scale.set(1, 1, 1); l.low.position.y = -a; l.up.quaternion.setFromUnitVectors(DN, _a); l.low.quaternion.setFromUnitVectors(DN, _b.applyQuaternion(_r.copy(l.up.quaternion).invert())); l.up.updateMatrix(); l.low.updateMatrix();
}
// 体を3つの丸い形とみて、いちばん低い所の高さ（root から見た高さ）
const BODY = [[[0, -.01, 0], [.2, .11, .17]], [[0, .2, 0], [.215, .22, .2]]];
const lowest = (m, [c, r]) => { const e = m.elements; return c[0] * e[1] + c[1] * e[5] + c[2] * e[9] + e[13] - Math.hypot(r[0] * e[1], r[1] * e[5], r[2] * e[9]); };
// 今の姿を、同じ数の列に読みとる（走る動きからつなぐとき）
function read(f) {
  f.root.updateMatrixWorld(true); const inv = _m.copy(f.root.matrixWorld).invert(), at = o => { o.getWorldPosition(_t).applyMatrix4(inv); return [_t.x, _t.y, _t.z]; }, rot = o => [o.rotation.x, o.rotation.y, o.rotation.z], foot = f.legs.map(l => { _t.set(0, -SHIN, 0).applyMatrix4(l.low.matrixWorld).applyMatrix4(inv); return [_t.x, _t.y, _t.z]; });
  return [...f.hip.position.toArray(), ...rot(f.hip), ...rot(f.torso), ...rot(f.head), ...foot.flat(), ...f.legs.flatMap(l => [l.foot.rotation.x, 0]), ...same(.1, 0, 1).flat(), ...f.arms.flatMap(a => at(a.hand)), ...same(.6, 0, -1).flat(), f.sadNow || 0, 1, 0, 0];
}
/* 1コマ。name … 姿の名前、o … { dur（前の姿からうつる秒）, fall（倒れこむ：だんだん速く）, hands（手の行き先を、世界の座標で指定 [右, 左]。null は表のまま）, look [縦, 横]（頭の向きを足す）, twist（胸のひねりを足す）, lean（前かがみを足す）, mir（左右を入れかえる）, walk（その場で足ぶみ 0〜1。場所をうつるとき） } */
export function rest(f, name, o, t, dt) {
  const s = f.rest || (f.rest = { name: '', from: null, now: null, at: 0, hold: [0, 0], to: [v3(), v3()] });
  if (s.name !== name) { s.from = s.now ? s.now.slice() : read(f); s.name = name; s.at = 0; } s.at += dt;
  const T = (o.mir ? MIRROR : LIST)[name], u = clamp(s.at / (o.dur || .5), 0, 1), w = o.fall ? u * u * (1.6 - .6 * u) : u * u * (3 - 2 * u), X = s.now = s.from.map((v, i) => v + (T[i] - v) * w);
  const pant = X[41], b = Math.sin(t * 7.5 + f.t) * pant, hop = X[42] * Math.abs(Math.sin(t * 5.4 + f.t)), wave = (X[43] + X[42]) * Math.sin(t * 10 + f.t) * .05;
  f.hip.position.set(X[0], X[1] + b * .004 + hop * .2, X[2]); f.hip.rotation.set(X[3], X[4], X[5]); f.torso.rotation.set(X[6] + b * .035 + (o.lean || 0), X[7] + (o.twist || 0), X[8]); f.head.rotation.set(X[9] - b * .05 + (o.look ? o.look[0] : 0), X[10] + (o.look ? o.look[1] : 0) - (o.twist || 0) * .6, X[11]);
  // 倒れて着いたとき、体が少しだけはずむ
  if (o.fall && u >= 1) { const q = s.at - o.dur; f.hip.position.y += Math.max(0, Math.sin(q * 16)) * .035 * Math.exp(-q * 9); }
  f.hip.updateMatrix(); f.torso.updateMatrix(); _n.multiplyMatrices(f.hip.matrix, f.torso.matrix); const low = Math.min(lowest(f.hip.matrix, BODY[0]), lowest(_n, BODY[1])) - .005; if (low < 0) { f.hip.position.y -= low; f.hip.updateMatrix(); _n.multiplyMatrices(f.hip.matrix, f.torso.matrix); }
  _m.copy(f.hip.matrix).invert(); _q.setFromRotationMatrix(_m);
  f.legs.forEach((l, i) => {
    const k = 12 + i * 3, n = 22 + i * 3; _e.set(X[18 + i * 2] + hop * .5, l.s * (.2 + X[19 + i * 2]), 0); l.foot.quaternion.setFromEuler(_e); const e = _k.makeRotationFromQuaternion(l.foot.quaternion).elements, sole = Math.hypot(.05 * e[5], .142 * e[9], .088 * e[1]) + .035 * e[5] - .05 * e[9];   // sole … 靴が地面にうまらない、足首の高さ
    const st = o.walk ? Math.sin(t * 17 + i * Math.PI) * o.walk : 0; _t.set(X[k], Math.max(sole, X[k + 1]) + hop * .2 + Math.max(0, st) * .07, X[k + 2] + (o.walk ? Math.cos(t * 17 + i * Math.PI) * .06 * o.walk : 0)).applyMatrix4(_m); ik(l, THIGH, SHIN, _t, _o.set(X[n], X[n + 1], X[n + 2]).applyQuaternion(_q));
    _k.multiplyMatrices(f.hip.matrix, l.up.matrix).multiply(l.low.matrix); _t.set(0, -SHIN, 0).applyMatrix4(_k); l.pitch = X[18 + i * 2]; l.foot.position.copy(_t).sub(_o.set(0, ANKLE, -.015).applyQuaternion(l.foot.quaternion));
  });
  _m.copy(_n).invert(); _q.setFromRotationMatrix(_m); let inv = null;
  f.arms.forEach((a, i) => {
    const k = 28 + i * 3, n = 34 + i * 3, h = o.hands && o.hands[i]; s.hold[i] += ((h ? 1 : 0) - s.hold[i]) * Math.min(1, dt * 7); if (h) { if (!inv) inv = _k.copy(f.root.matrixWorld).invert(); s.to[i].copy(h).applyMatrix4(inv); }
    _t.set(X[k] + wave * a.s, X[k + 1] + hop * .25 + Math.abs(wave), X[k + 2]).lerp(s.to[i], s.hold[i]); _t.y = Math.max(.06, _t.y); _t.applyMatrix4(_m); ik(a, UP, FORE, _t, _o.set(X[n], X[n + 1], X[n + 2]).applyQuaternion(_q)); a.hand.scale.setScalar(HAND); a.hand.rotation.y = a.s * -1.35;
  });
  f.sadNow = X[40]; browSad(f, clamp(X[40], 0, 1)); if (f.ears) f.ears.forEach(e => { e.rotation.x = -.1 - X[40] * .35; }); f.sash.visible = false; f.held.forEach(h => { h.visible = false; }); f.P = f.off = null; f.act = '';
  if (POSE[name].shut && u > .8) { f.eyes.visible = false; f.lids.visible = true; }
}
export const restOff = f => { f.rest = null; };
export const POSES = Object.keys(POSE);
