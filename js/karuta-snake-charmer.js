/* 百人一首 蛇使いゲームの蛇使い（パンダ・ライオン）。顔と体は、かるたバスケットボールの選手（js/karuta-basketball-figure.js の makeFigure）をそのまま使い、
   ターバン・ベスト・首かざり・だぼだぼのズボンを着せて、あぐらをかかせ、笛（プーンギ）を持たせる。もとのファイルは変えない。座標：前が +z、床が y=0。右手は -x 側（arms[0]）。 */
import * as THREE from 'three';
import { makeFigure, mats, makeMats, blinkStep, NUMS } from './karuta-basketball-figure.js?20261226-05';
import { browSad } from './karuta-dragonboat-figure.js?20261223-11';
import { L10 } from './karuta-snake-core.js?20270101-15';
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2, sin = Math.sin, PI = Math.PI;
const THIGH = .215, SHIN = .205, UP = .215, HAND = .8;
export const KINDS = { panda: { name: L10('パンダ', 'Panda'), team: 0, turban: 0xd81f5c, vest: 0x7a2bb5, pants: 0xff9a1f }, lion: { name: L10('ライオン', 'Lion'), team: 1, turban: 0x1f63d6, vest: 0xb3213f, pants: 0xf6efe0 } };
const add = (p, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; p.add(o); return o; };
const cloth = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .62, sheen: .5, sheenColor: 0xffffff, sheenRoughness: .5, ...o });
let gold = null;

/* 笛（プーンギ）：吹き口 → ひょうたん → 2本の管。原点が吹き口、-y が先 */
function pungi() {
  const g = new THREE.Group(), wood = new THREE.MeshPhysicalMaterial({ color: 0xc87a2c, roughness: .32, clearcoat: .9 }), dark = new THREE.MeshPhysicalMaterial({ color: 0x6b3514, roughness: .4, clearcoat: .6 }), red = new THREE.MeshPhysicalMaterial({ color: 0xd8213f, roughness: .4, clearcoat: .6 });
  const pts = [[0, .01], [.02, .01], [.018, -.05], [.03, -.075], [.075, -.12], [.092, -.17], [.075, -.22], [.045, -.25], [0, -.255]].map(p => new THREE.Vector2(...p)).reverse(); add(g, new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(40).map(p => { p.x = Math.max(0, p.x); return p; }), 28), wood); add(g, new THREE.TorusGeometry(.089, .011, 8, 32), gold, 0, -.17).rotation.x = PI / 2; add(g, new THREE.TorusGeometry(.032, .008, 8, 24), gold, 0, -.073).rotation.x = PI / 2;
  [-1, 1].forEach(s => { add(g, new THREE.CylinderGeometry(.019, .023, .36, 14), dark, s * .027, -.42); [-.27, -.33, -.59].forEach(y => { add(g, new THREE.TorusGeometry(.024, .007, 6, 18), y === -.33 ? red : gold, s * .027, y).rotation.x = PI / 2; }); for (let i = 0; i < 4; i++) add(g, new THREE.SphereGeometry(.006, 8, 6), gold, s * .027, -.39 - i * .045, .021); });
  return g;
}
function turban(color, lion) {
  const g = new THREE.Group(), m = cloth(color), m2 = cloth(new THREE.Color(color).multiplyScalar(.78)), T = (r, t, y, rx, rz, k) => { const o = add(g, new THREE.TorusGeometry(r, t, 14, 44), k ? m2 : m, 0, y); o.rotation.set(PI / 2 + rx, rz, 0); o.scale.set(1, 1, 1.05); };
  const w = lion ? 1.13 : 1; T(.262, .066, .0, .1, .12, 0); T(.262, .064, .035, -.05, -.16, 1); T(.236, .068, .09, .1, .16, 0); T(.2, .07, .14, -.06, -.14, 1); T(.14, .075, .185, .06, .12, 0); add(g, new THREE.SphereGeometry(1, 24, 16), m, 0, .13, 0, .235, .145, .235); add(g, new THREE.SphereGeometry(1, 16, 12), m2, 0, .27, 0, .06, .045, .06);
  add(g, new THREE.SphereGeometry(1, 20, 14), gold, 0, .075, .305, .056, .064, .024); add(g, new THREE.SphereGeometry(1, 18, 12), new THREE.MeshPhysicalMaterial({ color: 0x19c3e6, roughness: .08, clearcoat: 1 }), 0, .075, .322, .036, .043, .022);   // 宝石
  const f = new THREE.Group(); f.position.set(0, .12, .29); f.rotation.x = -.18; g.add(f); [['#1a9d6b', .12, .2, 0], ['#ffd23f', .078, .15, .012], ['#1f63d6', .046, .1, .022]].forEach(([c, a, b, z]) => { add(f, new THREE.SphereGeometry(1, 20, 14), new THREE.MeshPhysicalMaterial({ color: c, roughness: .4, sheen: 1, sheenColor: 0xffffff }), 0, .13, z, a * .62, b * .72, .012); });   // くじゃくの羽
  g.scale.setScalar(w); return g;
}
export function makeCharmer(kind) {
  if (!mats.pandaW) makeMats(); gold = gold || new THREE.MeshPhysicalMaterial({ color: 0xffc23a, roughness: .24, metalness: .7, clearcoat: .6 });
  const K = KINDS[kind], P = kind === 'panda', f = makeFigure(K.team, NUMS[0]), vest = cloth(K.vest), white = cloth(0xfff8ea), pants = cloth(K.pants), skin = P ? mats.pandaB : mats.lion, plate = [mats.chest[K.team][NUMS[0]], mats.back[K.team][NUMS[0]]];
  f.hip.traverse(o => { if (!o.isMesh) return; if (plate.includes(o.material)) o.visible = false; else if (o.material === mats.jersey[K.team]) o.material = vest; else if (o.material === mats.pants[K.team]) o.material = pants; else if (o.material === mats.shorts) o.material = gold; });
  f.legs.forEach(l => { l.up.children.forEach(o => { if (o.isSkinnedMesh) o.material = pants; }); l.foot.children.slice().forEach(o => l.foot.remove(o)); const u = new THREE.SphereGeometry(1, 18, 12), shoe = new THREE.MeshPhysicalMaterial({ color: 0xd8213f, roughness: .35, clearcoat: .7 }); add(l.foot, u, shoe, 0, .055, .02, .066, .052, .115); const tip = add(l.foot, new THREE.TorusGeometry(.042, .02, 10, 18, PI * 1.25), shoe, 0, .095, .125); tip.rotation.set(0, -PI / 2, -PI * .62); add(l.foot, u, gold, 0, .118, .186, .02); });   // つま先のまるまった靴
  const sleeve = new THREE.MeshPhysicalMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = 16; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#fff8ea'; g.fillRect(0, 0, 16, 256); g.fillStyle = '#ffc23a'; g.fillRect(0, 104, 16, 13); g.fillStyle = P ? '#202027' : '#f7b23a'; g.fillRect(0, 117, 16, 139); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })(), roughness: .6, sheen: .4, sheenColor: 0xffffff });
  f.arms.forEach(a => { a.up.children.forEach(o => { if (o.isSkinnedMesh) o.material = sleeve; }); const br = add(a.low, new THREE.TorusGeometry(.068, .014, 8, 26), gold, 0, -.165); br.rotation.x = PI / 2; });
  // ベストの前を開けて、白い服と金のふちを見せる。腰には帯
  const front = add(f.torso, new THREE.CylinderGeometry(.223, .229, .3, 24, 1, true, -.36, .72), white, 0, .25); front.material.side = THREE.DoubleSide; [-1, 1].forEach(s => { const o = add(f.torso, new THREE.CapsuleGeometry(.0125, .28, 4, 10), gold, s * .083, .25, .212); o.rotation.z = s * -.03; }); const belt = add(f.torso, new THREE.TorusGeometry(.212, .042, 12, 40), cloth(K.turban), 0, .1); belt.rotation.x = PI / 2; belt.scale.set(1, 1, .95);
  for (let i = 0; i < 15; i++) { const a = lerp(-1.25, 1.25, i / 14), o = add(f.torso, new THREE.SphereGeometry(1, 12, 10), i === 7 ? new THREE.MeshPhysicalMaterial({ color: 0xe0224f, roughness: .1, clearcoat: 1 }) : gold, sin(a) * .185, .4 - Math.cos(a) * .115, .125 + Math.cos(a) * .125, i === 7 ? .032 : .018); o.castShadow = false; }
  const tb = turban(K.turban, !P); tb.position.set(0, P ? .235 : .25, P ? -.035 : -.02); tb.rotation.x = -.16; f.head.add(tb);
  const pipe = new THREE.Group(), pg = pungi(); pipe.add(pg); pipe.position.set(0, P ? -.115 : -.135, P ? .385 : .4); f.head.add(pipe); Object.assign(f, { pipe, pg, tb, tbHome: { p: tb.position.clone(), r: tb.rotation.clone(), s: tb.scale.x }, kind, play: 1, joy: 0, sad: 0, at: null }); return f;
}
const DN = v3(0, -1, 0), _d = v3(), _p = v3(), _a = v3(), _b = v3(), _t = v3(), _pole = v3(), _q = new THREE.Quaternion(), _inv = new THREE.Matrix4();
function ik(l, a, b, T, pole) { _d.copy(T).sub(l.up.position); const len = clamp(_d.length(), .06, (a + b) * .9985); _d.normalize(); _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize(); const c = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1); _a.copy(_d).multiplyScalar(c).addScaledVector(_p, Math.sqrt(1 - c * c)); _b.copy(_d).multiplyScalar(len).addScaledVector(_a, -a).normalize(); l.up.quaternion.setFromUnitVectors(DN, _a); l.low.quaternion.setFromUnitVectors(DN, _b.applyQuaternion(_q.copy(l.up.quaternion).invert())); }
/* 1コマ。b … 拍、play … 吹いている（0〜1）、joy … 喜んで両手を上げる、sad … びっくりして体を引く */
export function stepCharmer(f, b, dt, ms, { play = 1, joy = 0, sad = 0, wild = 0, look = 0 } = {}) {
  const k = (v, to, r = 8) => v + (to - v) * (1 - Math.exp(-dt * r)); f.play = k(f.play, play * (1 - joy)); f.joy = k(f.joy, joy, 9); f.sad = k(f.sad, sad, 12); const P = f.play, J = f.joy, w = lerp(.55, 1.25, wild), beat = Math.abs(sin(PI * b)), sw = sin(PI * b / 2);
  f.hip.position.set(0, .185 + beat * .018 * (P + J * 2), 0); f.hip.rotation.set(0, 0, sw * .035 * w); f.torso.rotation.set(.05 - f.sad * .28 + J * -.06 + sin(PI * b) * .03 * P, sw * .16 * w * P, sw * .1 * w); f.head.rotation.set(.02 - f.sad * .12 - J * .12 + sin(TAU * b) * .035 * w, look + sw * .16 * w * P, -sw * .13 * w); f.root.updateMatrixWorld(true); _inv.copy(f.hip.matrixWorld).invert();
  f.legs.forEach((l, i) => { const s = l.s; l.foot.position.set(-s * .115, i ? .015 : .05, i ? .3 : .235); l.foot.rotation.set(0, -s * 1.25, s * .1); _t.set(-s * .1, i ? .085 : .12, i ? .29 : .225).applyMatrix4(f.root.matrixWorld).applyMatrix4(_inv); ik(l, THIGH, SHIN, _t, _pole.set(s * 1, .12, .35)); });
  f.pipe.rotation.set(lerp(-.62, -.5, P) + sin(PI * b) * .05 * P, 0, sw * .06); f.pg.position.y = 0; const drop = J; f.pipe.position.y = (f.kind === 'panda' ? -.115 : -.135) - drop * .16; f.pipe.rotation.x -= drop * .25;
  f.pipe.updateMatrixWorld(true); _inv.copy(f.torso.matrixWorld).invert();
  f.arms.forEach((a, i) => { const s = a.s, y = -.37 - (i ? .1 : 0); _t.set(s * .075, y + sin(b * TAU * 2 + i) * .006 * P, -.02).applyMatrix4(f.pipe.matrixWorld).applyMatrix4(_inv); if (J > .01) { const h = _p.set(s * .43, .86 + Math.abs(sin(PI * b + i * .6)) * .1, .16); _t.lerp(h, i || f.wave ? J : J * (f.oneHand ? 0 : 1)); }
    const need = clamp(_t.distanceTo(a.up.position) * 1.01, UP * 2, UP * 2 * 1.75), ex = need / (UP * 2); a.low.position.y = -UP * ex; a.low.scale.y = ex; a.hand.scale.y = HAND / ex; ik(a, UP * ex, UP * ex, _t, _pole.set(s * .9, -.7, -.15));
    _a.set(-s * (1 - J), 0, .35 + J).applyQuaternion(_q.copy(f.hip.quaternion).multiply(f.torso.quaternion).multiply(a.up.quaternion).multiply(a.low.quaternion).invert()); a.hand.rotation.y = Math.atan2(_a.x, _a.z); });
  browSad(f, .45 + f.sad * .55); blinkStep(f, ms);   // やさしい顔
}
