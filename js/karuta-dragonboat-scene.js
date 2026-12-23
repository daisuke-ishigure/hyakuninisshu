/* かるたドラゴンボートレースの3D（海・コース・鳥居の門・ドラゴンボート・こぐ動き・水しぶき・カメラ）。
   レースの計算は js/karuta-dragonboat-core.js。ここは、その結果（race）を毎フレーム絵にするだけで、勝ち負けには関わらない。
   座標：長さの単位はメートル、y が上、海の高さが 0。ボートは +z が船首、右は −x（core の at() と同じ向き）。
   海は頂点シェーダーで波を作る。同じ波を waveAt() でも計算して、ボートとブイを波に乗せる。 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as C from './karuta-dragonboat-core.js?20261223-11';
import { mats, makeMats, figure, bake, canvasTex, NUMS, HIP, ARM, poseReset, poseCheer, poseSlump, browSad, blinkStep } from './karuta-dragonboat-figure.js?20261223-11';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = C.clamp, lerp = (a, b, t) => a + (b - a) * t;
const ease = p => (p < .5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
const LEN = 9, SEATS = [2.15, 1.1, .05, -1, -2.05];   // 船の長さ・5人の席（前から）
const TEAM = [{ hull: '#d42a3c', dark: '#8f1526', mane: 0xfff3d6, tip: 0xffc21a }, { hull: '#2a5cc8', dark: '#173a8c', mane: 0xff8a2a, tip: 0xffd24a }];

/* ── 波（シェーダーと同じ式） ── */
const WAVES = [[.05, .19, 1.15, .13], [-.16, .11, 1.5, .085], [.31, -.24, 2.1, .045]];   // [kx, kz, 速さ, 高さ]
export const waveAt = (x, z, t) => WAVES.reduce((h, [a, b, w, A]) => h + A * Math.sin(a * x + b * z + w * t), 0);

const WATER_VS = `
uniform float uT; uniform vec2 uC; varying vec3 vP; varying vec2 vG;
void main() {
  vec2 q = position.xz; vec2 p = sign(q) * pow(abs(q), vec2(2.4)) * 760. + uC;
  float h = 0.; vec2 g = vec2(0.);
  ${WAVES.map(([a, b, w, A]) => `{ float f = ${a.toFixed(3)} * p.x + ${b.toFixed(3)} * p.y + ${w.toFixed(3)} * uT; h += ${A.toFixed(3)} * sin(f); g += ${A.toFixed(3)} * cos(f) * vec2(${a.toFixed(3)}, ${b.toFixed(3)}); }`).join('\n  ')}
  vP = vec3(p.x, h, p.y); vG = g; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`;
const WATER_FS = `
uniform float uT; uniform sampler2D uN; uniform vec4 uB[2]; uniform vec2 uS[2]; uniform vec3 uSun; varying vec3 vP; varying vec2 vG;
void main() {
  vec2 p = vP.xz; vec3 V = cameraPosition - vP; float dist = length(V); V /= dist;
  vec4 a = texture2D(uN, p * .061 + vec2(.021, .013) * uT), b = texture2D(uN, p * .147 + vec2(-.031, .024) * uT), c = texture2D(uN, p * .017 + vec2(.004, -.006) * uT);
  float far = smoothstep(30., 260., dist);
  vec2 d = (a.xy + b.xy - 1.) * mix(.62, .16, far) + (c.xy - .5) * .3 - vG * 1.6;
  vec3 N = normalize(vec3(d.x, 1., d.y));
  float fres = .03 + .97 * pow(1. - max(dot(N, V), 0.), 4.5);
  vec3 deep = vec3(.004, .15, .30), shallow = vec3(.015, .50, .56);
  vec3 col = mix(deep, shallow, clamp(.42 + (c.z - .5) * 1.1 + vP.y * .9 + d.y * .22, 0., 1.));
  vec3 R = reflect(-V, N); vec3 sky = mix(vec3(.62, .85, .96), vec3(.12, .42, .80), clamp(R.y * 1.5, 0., 1.));
  col = mix(col, sky, clamp(fres, 0., .8));
  float sp = max(dot(R, uSun), 0.); col += vec3(1., .93, .75) * (pow(sp, 420.) * 2.6 + pow(sp, 40.) * .12);
  float foam = smoothstep(.74, .92, a.z * .55 + b.z * .5 + vP.y * .45) * .13 * (1. - far);
  for (int i = 0; i < 2; i++) {
    vec2 r = p - uB[i].xy, f = uB[i].zw; float lf = dot(r, f), lr = abs(dot(r, vec2(-f.y, f.x))), sp2 = clamp(uS[i].x / 8., 0., 1.5);
    float e = length(vec2(lf / 4.7, lr / .95)), n = a.z * .6 + b.z * .6;
    col *= 1. - .45 * (1. - smoothstep(.8, 1.7, e));                                    // 船のかげ
    foam += smoothstep(1.75, 1.02, e) * smoothstep(.25, .8, n + .25) * sp2 * .8;          // 船べりの白い波
    float bk = 4. - lf; if (bk > 0. && bk < 34.) {                                       // うしろに広がる航跡
      float w = .55 + bk * (.13 + .03 * uS[i].y), fade = (1. - bk / 34.) * sp2;
      foam += exp(-pow((lr - w) / (.22 + bk * .022), 2.)) * fade * smoothstep(.3, .85, n + .12) * 1.0;
      if (lf < -3.6) foam += smoothstep(w, w * .2, lr) * fade * smoothstep(.55, 1.05, n) * (.42 + .4 * uS[i].y);
    }
  }
  col = mix(col, vec3(.95, .99, 1.), clamp(foam, 0., .92));
  col = mix(col, vec3(.60, .83, .93), smoothstep(120., 640., dist));
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// 波もようの絵：くり返しても、つなぎ目が出ない（整数回の波だけを重ねる）。xy＝面のかたむき、z＝高さ
function rippleTex(n = 256) {
  const H = new Float32Array(n * n), w = [];
  for (let i = 0; i < 34; i++) { const f = 2 + Math.random() * 13, a = Math.random() * 6.283; w.push([Math.round(Math.cos(a) * f), Math.round(Math.sin(a) * f), Math.random() * 6.283, 1 / (f + 2)]); }
  let lo = 1e9, hi = -1e9;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let h = 0; for (const [a, b, p, m] of w) h += m * (1 - Math.abs(Math.sin(((a * x + b * y) / n) * Math.PI * 2 + p))); H[y * n + x] = h; lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const d = new Uint8Array(n * n * 4), at = (x, y) => (H[((y + n) % n) * n + (x + n) % n] - lo) / (hi - lo);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4; d[i] = clamp(128 + (at(x + 1, y) - at(x - 1, y)) * 900, 0, 255); d[i + 1] = clamp(128 + (at(x, y + 1) - at(x, y - 1)) * 900, 0, 255); d[i + 2] = at(x, y) * 255; d[i + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

/* ── 形の部品 ── */
const mesh = (geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); return m; };
// 曲線にそって太さが変わる管（首・角・ひげ・しっぽ）
function taper(pts, rad, seg = 24, side = 12) {
  const cv = new THREE.CatmullRomCurve3(pts.map(p => v3(...p))), fr = cv.computeFrenetFrames(seg, false), pos = [], uv = [], ix = [];
  for (let i = 0; i <= seg; i++) { const t = i / seg, P = cv.getPointAt(t), r = rad(t); for (let j = 0; j <= side; j++) { const a = j / side * Math.PI * 2, c = Math.cos(a) * r, s = Math.sin(a) * r; pos.push(P.x + fr.normals[i].x * c + fr.binormals[i].x * s, P.y + fr.normals[i].y * c + fr.binormals[i].y * s, P.z + fr.normals[i].z * c + fr.binormals[i].z * s); uv.push(j / side * 2, t * 4); } }
  for (let i = 0; i < seg; i++) for (let j = 0; j < side; j++) { const a = i * (side + 1) + j, b = a + side + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
// 船体：前後が細く、へさきと ともが反り上がった舟
const half = t => .66 * Math.max(0, Math.sin(Math.PI * clamp(t, 0, 1))) ** .5 + .04, gun = t => .46 + .5 * Math.abs(2 * t - 1) ** 3.2, keel = t => -.34 + .78 * Math.abs(2 * t - 1) ** 3.4;
function hullGeo() {
  const pos = [], uv = [], ix = [], n = 40, m = 14;
  for (let i = 0; i <= n; i++) { const t = i / n; for (let j = 0; j <= m; j++) { const a = Math.PI * j / m, y = gun(t) - (gun(t) - keel(t)) * Math.sin(a) ** .75; pos.push(half(t) * Math.cos(a) * (1 + .08 * (1 - Math.sin(a))), y, (t - .5) * LEN); uv.push(t * 9, j / m * 2); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const scaleTex = (base, dark) => {   // うろこ
  const t = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let r = -1; r < 5; r++) for (let c = -1; c < 5; c++) { const x = c * 32 + (r % 2 ? 16 : 0), y = r * 32; g.beginPath(); g.arc(x + 16, y, 19, 0, Math.PI); g.fillStyle = 'rgba(255,255,255,.10)'; g.fill(); g.lineWidth = 3.5; g.strokeStyle = dark; g.stroke(); g.beginPath(); g.arc(x + 16, y, 14, .5, Math.PI - .5); g.lineWidth = 2; g.strokeStyle = 'rgba(255,214,110,.75)'; g.stroke(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
};

const B = {};   // ボートの材質と形（2そうで使い回す）
function boatParts() {
  if (B.ball) return B;
  const std = (color, roughness = .5, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
  B.ball = new THREE.SphereGeometry(1, 22, 14); B.cone = new THREE.ConeGeometry(1, 1, 10); B.box = new THREE.BoxGeometry(1, 1, 1);
  B.gold = new THREE.MeshPhysicalMaterial({ color: 0xffbd2e, roughness: .28, metalness: .45, clearcoat: .7, clearcoatRoughness: .2 });
  B.wood = std(0xb87a45, .7); B.deck = std(0x7a4a28, .85, { side: THREE.DoubleSide }); B.ivory = std(0xfffaf0, .35); B.mouth = std(0xb3162a, .6); B.tongue = std(0xff6f80, .5);
  B.eyeW = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .12, clearcoat: 1 }); B.pupil = new THREE.MeshPhysicalMaterial({ color: 0x120a08, roughness: .08, clearcoat: 1 }); B.shaft = std(0xe2b274, .55);
  B.hullGeo = hullGeo(); B.cap = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  return B;
}
/* 竜の頭（+z が正面）。口を開け、角・たてがみ・長いひげ。頭は首の上で1周回るので、首（userData.neck）は別にして船につける */
function dragonHead(team) {
  const P = boatParts(), g = new THREE.Group(), neck = new THREE.Group(), skin = P.skin[team], add = (geo, mat, ...a) => { const m = mesh(geo, mat, ...a); g.add(m); return m; };
  neck.add(mesh(taper([[0, -1.28, -.62], [0, -.86, -.16], [0, -.42, -.16], [0, .1, 0]], t => .36 - .04 * t, 20, 18), skin));
  add(P.ball, skin, 0, .12, .02, .46, .4, .5);                                          // 頭
  add(P.ball, skin, 0, .1, .56, .33, .23, .5);                                          // 上あご
  add(P.ball, skin, 0, .16, .95, .27, .19, .2);                                         // 鼻先
  add(P.ball, P.mouth, 0, -.06, .5, .27, .14, .45);                                     // 口の中
  const jaw = new THREE.Group(); jaw.position.set(0, -.12, .12); jaw.rotation.x = .38; g.add(jaw);
  jaw.add(mesh(P.ball, skin, 0, -.06, .42, .26, .11, .48), mesh(P.ball, P.tongue, 0, .035, .42, .14, .045, .4));
  for (let i = 0; i < 4; i++) [-1, 1].forEach(s => {
    const z = .32 + i * .19, big = i === 3 ? 1.6 : 1, u = add(P.cone, P.ivory, s * (.25 - i * .022), -.08 - .05 * big, z + .1, .04 * big, -.13 * big, .04 * big); u.rotation.z = s * .1;
    jaw.add(mesh(P.cone, P.ivory, s * (.2 - i * .02), .08, z - .1, .034, .11, .034));
  });
  [-1, 1].forEach(s => {
    add(P.ball, P.gold, s * .13, .27, 1.06, .085, .075, .075); add(P.ball, P.pupil, s * .135, .28, 1.12, .036, .034, .034);   // 鼻の穴
    add(P.ball, P.eyeW, s * .27, .3, .36, .17, .18, .15); add(P.ball, P.iris[team], s * .315, .3, .46, .1, .115, .07); add(P.ball, P.pupil, s * .33, .3, .51, .045, .085, .035); add(P.ball, P.eyeW, s * .295, .365, .52, .03);
    const br = add(P.ball, P.gold, s * .27, .47, .37, .22, .06, .13); br.rotation.set(.25, 0, s * .5);                       // まゆ：つり上げる
    add(taper([[s * .2, .42, -.02], [s * .34, .78, -.2], [s * .3, 1.12, -.52], [s * .46, 1.36, -.82]], t => .085 * (1 - t) + .014, 18, 8), P.gold);   // 角
    add(taper([[s * .32, .84, -.24], [s * .5, .98, -.2], [s * .58, 1.18, -.26]], t => .05 * (1 - t) + .01, 10, 7), P.gold);
    add(taper([[s * .26, .1, 1.0], [s * .62, .02, 1.12], [s * .92, .34, .8], [s * 1.24, .22, .42], [s * 1.42, .5, .1]], t => .032 * (1 - t) + .008, 26, 7), P.gold);   // 長いひげ
    const ear = add(P.cone, skin, s * .5, .3, -.12, .13, .42, .06); ear.rotation.set(-.4, 0, s * -1.15);
    for (let i = 0; i < 7; i++) { const a = -.5 + i * .42, m = add(P.cone, i % 2 ? P.tip[team] : P.mane[team], s * Math.cos(a) * .4, .1 + Math.sin(a) * .4, -.3 - (i % 2) * .08, .13, .62, .1); m.rotation.set(-1.15, 0, s * (a - Math.PI / 2) * .8, 'ZXY'); }
  });
  for (let i = 0; i < 6; i++) { const m = add(P.cone, i % 2 ? P.tip[team] : P.mane[team], 0, .5 - i * .29, -.4 - (i > 1 ? .02 : 0) - i * .055, .1, .5 - i * .02, .16); m.rotation.x = -1.0 - i * .06; if (i > 1) neck.add(m); }   // 首のうしろ
  for (let i = -1; i <= 1; i++) { const m = add(P.cone, P.mane[team], i * .1, -.36, .46, .06, .4, .06); m.rotation.x = Math.PI - .35; }                   // あごひげ
  add(P.ball, P.gold, 0, .5, .3, .075, .075, .06);
  g.scale.setScalar(1.12); neck.scale.setScalar(1.12); g.userData.neck = neck; return g;
}
/* ボート1そう：船体・竜・しっぽ・5人・パドル。team 0＝パンダ・1＝ライオン */
function makeBoat(team) {
  const P = boatParts(), root = new THREE.Group(), body = new THREE.Group(), stat = new THREE.Group(); root.add(body); body.add(stat);
  stat.add(mesh(P.hullGeo, P.hull[team]));
  const rail = s => { const pts = []; for (let i = 0; i <= 20; i++) { const t = .012 + i / 20 * .976; pts.push([s * half(t) * 1.08, gun(t), (t - .5) * LEN]); } return taper(pts, () => .045, 40, 8); };
  stat.add(mesh(rail(1), P.gold), mesh(rail(-1), P.gold));
  // 船の口をふさぐ見えないふた：海より先に奥行きだけ書いて、船の中に波が入って見えるのを防ぐ
  const cp = [], ci = []; for (let i = 0; i <= 30; i++) { const t = i / 30, y = gun(t) - .03, z = (t - .5) * LEN; cp.push(-half(t) * 1.04, y, z, half(t) * 1.04, y, z); if (i < 30) { const a = i * 2; ci.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setIndex(ci); const cap = new THREE.Mesh(cg, P.cap); cap.renderOrder = 1;
  // 床：高さ .16 の船体の内側の幅に、ぴったり合わせる（前後の船底は床より高いので、そこまで床をのばすと下へつき出る）
  const T0 = .5 - .5 * ((.16 + .34) / .78) ** (1 / 3.4), inner = t => { const s = Math.min(1, (gun(t) - .16) / (gun(t) - keel(t))) ** (1 / .75); return half(t) * Math.sqrt(Math.max(0, 1 - s * s)) * (1 + .08 * (1 - s)) * .995; };
  const dk = new THREE.Shape(), N = 30, tt = i => T0 + (1 - 2 * T0) * i / N; for (let i = 0; i <= N; i++) dk[i ? 'lineTo' : 'moveTo'](inner(tt(i)), (tt(i) - .5) * LEN); for (let i = N; i >= 0; i--) dk.lineTo(-inner(tt(i)), (tt(i) - .5) * LEN);
  const dg = new THREE.ShapeGeometry(dk); dg.rotateX(Math.PI / 2); stat.add(mesh(dg, P.deck, 0, .16, 0));
  SEATS.forEach(z => stat.add(mesh(P.box, P.wood, 0, .3, z - .06, 1.18, .07, .3)));
  // しっぽ
  const tail = taper([[0, .62, -4.1], [0, 1.02, -4.62], [0, 1.62, -4.72], [0, 1.98, -4.36], [0, 1.86, -4.06]], t => .2 * (1 - t) + .05, 24, 12); stat.add(mesh(tail, P.skin[team]));
  [[1.05, -4.8, -.9], [1.45, -4.95, -1.3], [1.85, -4.82, -.5], [2.1, -4.5, 0]].forEach(([y, z, r], i) => { const m = mesh(P.cone, i % 2 ? P.tip[team] : P.mane[team], 0, y, z, .07, .42, .16); m.rotation.x = r; stat.add(m); });
  bake(stat); stat.children.forEach(m => { m.receiveShadow = true; });
  const head = dragonHead(team); bake(head); head.position.set(0, 1.72, 4.62); head.rotation.order = 'YXZ'; const neck = head.userData.neck; bake(neck); neck.position.copy(head.position); body.add(head, neck);
  body.add(cap);
  // こぎ手とパドル（左右交互）
  const crew = SEATS.map((z, i) => {
    const f = figure(team, NUMS[i]), side = i % 2 ? -1 : 1; f.root.position.set(-side * .1, .36 - HIP, z); body.add(f.root);
    const pd = new THREE.Group(); pd.add(mesh(P.shaftGeo, P.shaft, 0, -.6, 0), mesh(P.bladeGeo, P.blade[team], 0, -1.32, 0), mesh(P.ball, P.gold, 0, 0, 0, .05)); pd.children.forEach(m => { m.castShadow = true; }); body.add(pd);
    return { f, side, z, pd, wet: false, tip: v3() };
  });
  return { team, root, body, head, crew, roll: 0, pitch: 0, desync: 0 };
}
const _a = v3(), _b = v3(), _c = v3(), _q = new THREE.Quaternion(), DOWN = v3(0, -1, 0);
// 腕：肩から手の位置（船の中の座標）へまっすぐのばす。遠いときは少しだけのびる
function reach(f, arm, target) {
  _a.copy(target); f.root.parent.localToWorld(_a); f.torso.worldToLocal(_a); _a.sub(arm.position);
  const d = _a.length(); arm.quaternion.setFromUnitVectors(DOWN, _a.divideScalar(d)); arm.scale.set(1, clamp(d / ARM, .75, 1.75), 1);
}
// ベンチに座る足：ももは前へ、ひざから下は床へ。足を少し開いてふんばる
function sit(f, push = 0) { f.legL.rotation.set(-1.42, 0, -.16); f.legR.rotation.set(-1.42, 0, .16); f.kneeL.rotation.x = f.kneeR.rotation.x = 1.3 - push * .25; }
/* こぐ：p 0〜.48 は水をかく（前から後ろへ）、.48〜1 は水から上げて前へもどす。power で上体の動きが大きくなる */
function row(c, p, power, now) {
  const f = c.f, drive = p < .48, k = drive ? Math.cos(Math.PI * p / .48) : -Math.cos(Math.PI * (p - .48) / .52), lift = drive ? 0 : Math.sin(Math.PI * (p - .48) / .52), s = c.side;
  poseReset(f); sit(f, drive ? 1 - (k + 1) / 2 : 0);
  f.torso.rotation.set(.2 + (.17 + .16 * power) * k, s * .22 * k, 0); f.head.rotation.x = -.16 - .1 * k; f.head.rotation.y = -s * .12 * k;
  f.hip.position.y = HIP + (drive ? 0 : lift * .03 * (1 + power));
  const top = _b.set(s * (.1 + .06 * lift), .92 + .16 * lift, c.z + .46 + .12 * k), tip = _c.set(s * (1.02 + .08 * lift), -.36 + .5 * lift, c.z + .22 + (.5 + .16 * power) * k);
  c.pd.position.copy(top); c.pd.quaternion.setFromUnitVectors(DOWN, tip.sub(top).normalize());
  f.root.updateWorldMatrix(true, true);
  const outer = s > 0 ? f.armR : f.armL, inner = s > 0 ? f.armL : f.armR;   // armR は +x 側
  const grip = _b.clone(); reach(f, inner, grip); grip.addScaledVector(_c, .55); reach(f, outer, grip);
  c.tip.copy(c.pd.position).addScaledVector(_c, 1.5);
  const wet = drive && p > .03, hit = wet && !c.wet; c.wet = wet; return hit;
}

/* ── 水しぶき・紙ふぶき ── */
const PMAX = 1700;
function makeParticles(scene) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(PMAX * 3), col = new Float32Array(PMAX * 4), size = new Float32Array(PMAX);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 4)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: { value: 600 } },
    vertexShader: 'attribute vec4 aCol; attribute float aSize; uniform float uH; varying vec4 vC; void main(){ vC = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = min(90., aSize * uH * projectionMatrix[1][1] / max(.5, -mv.z)); }',
    fragmentShader: 'varying vec4 vC; void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; gl_FragColor = vec4(vC.rgb, vC.a * (1. - d * d)); \n#include <colorspace_fragment>\n}' });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts);
  const list = Array.from({ length: PMAX }, () => ({ life: 0 })); let head = 0;
  return {
    m,
    add(x, y, z, vx, vy, vz, life, s, r = 1, gr = 1, b = 1, a = .9, grav = 9.5) { Object.assign(list[head], { x, y, z, vx, vy, vz, life, max: life, s, r, g: gr, b, a, grav }); head = (head + 1) % PMAX; },
    clear() { list.forEach(p => { p.life = 0; }); },
    step(dt) {
      let n = 0;
      for (const p of list) {
        if (p.life <= 0) continue;
        p.life -= dt; p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.grav < 5) { p.vx *= 1 - dt * 1.2; p.vz *= 1 - dt * 1.2; p.vy = Math.max(p.vy, -1.6); }
        if (p.life <= 0 || p.y < -.25) { p.life = 0; continue; }
        const q = p.life / p.max; pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z;
        col[n * 4] = p.r; col[n * 4 + 1] = p.g; col[n * 4 + 2] = p.b; col[n * 4 + 3] = p.a * Math.min(1, q * 2); size[n] = p.s * (p.grav > 5 ? 1.5 - q * .5 : 1); n++;
      }
      g.setDrawRange(0, n); ['position', 'aCol', 'aSize'].forEach(k => { g.attributes[k].needsUpdate = true; });
    },
  };
}

/* ── 全体 ── */
export function createScene(canvas, { reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  let ratio = Math.min(2, window.devicePixelRatio || 1); renderer.setPixelRatio(ratio);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xa9d9ec, 120, 640);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
  const camera = new THREE.PerspectiveCamera(45, 1, .1, 1500), SUN = v3(-.42, .62, .66).normalize();
  // 空：青空と雲・水平線のもや
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 40, 20), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false, map: canvasTex(2048, 1024, (g, w, h) => {
    const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, '#1f78cf'); r.addColorStop(.3, '#4fa9ea'); r.addColorStop(.455, '#a9ddf5'); r.addColorStop(.5, '#d9f1f8'); r.addColorStop(.52, '#cfeaf3'); r.addColorStop(1, '#cfeaf3'); g.fillStyle = r; g.fillRect(0, 0, w, h);
    for (let c = 0; c < 26; c++) {
      const cx = Math.random() * w, cy = h * (.27 + Math.random() * .19), s = 16 + (h * .47 - cy) * .24 + Math.random() * 12;
      for (let i = 0; i < 26; i++) { const x = cx + (Math.random() - .5) * s * 6.5, y = cy + (Math.random() - .7) * s * .9, q = s * (.5 + Math.random() * .8); [x, x - w, x + w].forEach(X => { const gr = g.createRadialGradient(X, y - q * .2, 0, X, y, q); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(X - q, y - q, q * 2, q * 2); }); }
    }
  }) }));
  sky.renderOrder = -10; scene.add(sky);
  scene.add(new THREE.HemisphereLight(0xd8f0ff, 0x2f8aa0, .75));
  const sun = new THREE.DirectionalLight(0xfff2d8, 2.3); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 80 }); scene.add(sun, sun.target);
  // 海
  const water = new THREE.Mesh((() => { const g = new THREE.PlaneGeometry(2, 2, 150, 150); g.rotateX(-Math.PI / 2); return g; })(), new THREE.ShaderMaterial({ vertexShader: WATER_VS, fragmentShader: WATER_FS,
    uniforms: { uT: { value: 0 }, uC: { value: new THREE.Vector2() }, uN: { value: rippleTex() }, uSun: { value: SUN }, uB: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uS: { value: [new THREE.Vector2(), new THREE.Vector2()] } } }));
  water.frustumCulled = false; water.renderOrder = 2; scene.add(water); const U = water.material.uniforms;

  makeMats();
  const P = boatParts(), phys = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .38, clearcoat: .6, clearcoatRoughness: .25, ...o });
  P.hull = TEAM.map(t => phys(0xffffff, { map: scaleTex(t.hull, t.dark), side: THREE.DoubleSide, shadowSide: THREE.FrontSide })); P.skin = TEAM.map(t => { const m = phys(0xffffff, { map: scaleTex(t.hull, t.dark) }); return m; });
  P.mane = TEAM.map(t => phys(t.mane, { roughness: .6, clearcoat: .1 })); P.tip = TEAM.map(t => phys(t.tip, { roughness: .5, clearcoat: .2 }));
  P.iris = TEAM.map(() => new THREE.MeshPhysicalMaterial({ color: 0xffa21a, roughness: .15, clearcoat: 1, emissive: 0xff6a00, emissiveIntensity: .15 }));
  P.blade = TEAM.map(t => phys(t.hull, { roughness: .45 })); P.shaftGeo = new THREE.CylinderGeometry(.03, .03, 1.2, 8); P.bladeGeo = (() => { const g = new THREE.CapsuleGeometry(.12, .3, 4, 12); g.scale(1, 1, .22); return g; })();
  const boats = [makeBoat(0), makeBoat(1)]; boats.forEach((b, i) => { b.who = i; scene.add(b.root); });   // boats[0] があなた・[1] が相手（who）。team は見た目（0＝パンダ・1＝ライオン）
  const parts = makeParticles(scene);

  /* コースの物：レースごとに作り直す */
  const std = (color, roughness = .7, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
  const M = { shu: phys(0xe03a1e, { roughness: .45 }), black: std(0x22222a, .5), white: std(0xfafafa, .6), stone: std(0xb9b4a8, .9), land: std(0x4f9b45, .95, { flatShading: false }), land2: std(0x3c8240, .95), sand: std(0xecd9a6, .95), trunk: std(0x7a5233, .9), leaf: std(0x2f7a3a, .9), leaf2: std(0x3f9448, .9), sakura: std(0xffb7cc, .9, { emissive: 0xff8fb0, emissiveIntensity: .28 }), wood: std(0xc79a62, .8) };
  const chevron = (() => { const t = canvasTex(128, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.lineWidth = 40; g.strokeStyle = 'rgba(200,60,0,.55)'; g.lineJoin = 'round'; g.lineCap = 'round'; for (let i = 0; i < 2; i++) { const y = 30 + i * 128; g.beginPath(); g.moveTo(22, y + 62); g.lineTo(w / 2, y); g.lineTo(w - 22, y + 62); g.stroke(); g.lineWidth = 28; g.strokeStyle = '#ffe02e'; g.stroke(); g.lineWidth = 40; g.strokeStyle = 'rgba(200,60,0,.55)'; } }); t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 4); t.anisotropy = 8; return t; })();
  const G = { box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 18), ball: new THREE.SphereGeometry(1, 20, 14), cone: new THREE.ConeGeometry(1, 1, 9), hill: new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2) };
  M.orb = new THREE.MeshStandardMaterial({ color: 0xffc928, roughness: .2, metalness: .3, emissive: 0xff9a00, emissiveIntensity: .55 }); M.ring = new THREE.MeshBasicMaterial({ color: 0xfff2a8, toneMapped: false });
  // イルカ：ときどき、ボートの横で跳ねる
  const dolphins = [0, 1, 2].map(() => {
    const g = new THREE.Group(), gr = phys(0x5b86a8, { roughness: .3 }), wh = phys(0xe8f1f6, { roughness: .35 }), fin = (x, y, z, sx, sy, sz, rx, rz) => { const m = mesh(G.cone, gr, x, y, z, sx, sy, sz); m.rotation.set(rx, 0, rz); g.add(m); };
    g.add(mesh(taper([[0, -.12, -1.25], [0, .02, -.6], [0, .06, .1], [0, 0, .75], [0, -.06, 1.05]], t => .33 * Math.sin(Math.PI * (.1 + t * .8)) ** .8 + .02, 22, 14), gr), mesh(G.ball, wh, 0, -.13, .2, .22, .2, .62), mesh(G.ball, gr, 0, -.08, 1.08, .09, .07, .22)); [-1, 1].forEach(s => g.add(mesh(G.ball, M.black, s * .2, .06, .72, .035)));
    fin(0, .45, -.1, .06, .42, .2, -.5, 0); [-1, 1].forEach(s => { fin(s * .36, -.12, .3, .16, .46, .05, .3, s * -2.2); fin(s * .22, -.12, -1.36, .16, .46, .05, -.3, s * -1.4); }); bake(g); g.visible = false; scene.add(g); return { m: g, on: false, t: 0, s: 0, d: 0 };
  });
  let orbs = null, world = null, race = null, gates = [], buoys = null, crowd = null, clock = 0;
  const own = m => { m.userData.own = true; return m; };
  function place(o, s, d, y = 0) { const p = C.at(race.course, s, d); o.position.set(p.x, y, p.z); o.rotation.y = p.psi; return p; }
  // 文字の横断幕（スタート・ゴール）
  const banner = (text, bg, checker) => canvasTex(1024, 160, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (checker) for (let x = 0; x < 32; x++) for (let y = 0; y < 5; y++) if (x < 7 || x > 24) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 32, y * 32, 32, 32); }
    g.fillStyle = '#fff'; g.font = '900 118px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 16; g.lineJoin = 'round'; g.strokeStyle = 'rgba(60,0,10,.85)'; g.strokeText(text, w / 2, h / 2 + 6); g.fillText(text, w / 2, h / 2 + 6);
  });
  function torii(g) {   // 門：海に立つ鳥居。前の水面に、真ん中を示す金の矢印
    const o = new THREE.Group(), w = g.half + .34, H = 6.2, st = new THREE.Group(); o.add(st);
    [-1, 1].forEach(s => { const p = mesh(G.cyl, M.shu, s * w, H / 2 - .8, 0, .3, H + .6, .3); p.rotation.z = s * .035; st.add(p, mesh(G.cyl, M.black, s * (w + .1), .15, 0, .4, 1.2, .4)); });
    st.add(mesh(G.box, M.shu, 0, H - 1.05, 0, w * 2 + 1.5, .34, .3), mesh(G.box, M.shu, 0, H - .5, 0, .5, .9, .22), mesh(G.box, B.gold, 0, H - .55, -.14, .34, .6, .06));
    for (let i = -6; i <= 6; i++) { const x = i / 6, y = H + .2 + .42 * x * x; st.add(mesh(G.box, M.shu, x * (w + 1.15), y, 0, (w + 1.15) / 5.6, .36, .5), mesh(G.box, M.black, x * (w + 1.25), y + .26, 0, (w + 1.25) / 5.6, .18, .7)); }
    // 柱の外側：浮きと赤白の縄でふさぐ（ここは通れない）。コースの右は −x
    const ch = race.course.half + 3.6; [[1, ch + g.d], [-1, ch - g.d]].forEach(([s, end]) => {
      const a = w + .35, L = end - a; if (L < .4) return;
      [.55, 1.05].forEach((y, i) => { const n = Math.ceil(L / .8); for (let q = 0; q < n; q++) { const r = mesh(G.cyl, (q + i) % 2 ? M.white : M.shu, s * (a + (q + .5) * L / n), y, 0, .055, L / n, .055); r.rotation.z = Math.PI / 2; st.add(r); } });
      const m = Math.max(1, Math.round(L / 1.5)); for (let q = 0; q <= m; q++) { const x = s * (a + q * L / m); st.add(mesh(G.ball, q % 2 ? M.white : M.shu, x, .12, 0, .36, .34, .36), mesh(G.cyl, M.white, x, .7, 0, .06, 1, .06)); }
    });
    bake(st);
    const tex = chevron.clone(); tex.needsUpdate = true;
    const mt = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: .85, side: THREE.DoubleSide, toneMapped: false }), lane = mesh(new THREE.PlaneGeometry(g.center * 2, 24), mt, 0, .36, -11); lane.rotation.x = Math.PI / 2; own(lane); o.add(lane);
    o.userData = { lane: mt, tex, g, flash: 0 }; return o;
  }
  function build(R) {
    race = R; const c = R.course;
    if (world) { scene.remove(world); world.traverse(o => { if (o.isInstancedMesh) { o.dispose(); o.geometry.dispose(); } if (o.userData.own || o.parent?.userData.baked) { o.geometry?.dispose(); } if (o.material?.userData?.own) { o.material.map?.dispose(); o.material.dispose(); } }); gates.forEach(g => { g.userData.tex.dispose(); g.userData.lane.dispose(); }); }
    world = new THREE.Group(); scene.add(world); parts.clear();
    gates = c.gates.map(g => { const o = torii(g); place(o, g.s, g.d); world.add(o); o.children[0].userData.baked = true; return o; });
    // ブイ：左は赤、右は黄色（進む向きに見て）
    const bs = []; for (let s = -14; s <= c.dist + 10; s += 7) [-1, 1].forEach(sd => { const p = C.at(c, s, sd * c.half); bs.push({ x: p.x, z: p.z, s, sd, k: Math.random() * 6, hit: 0 }); });
    const bm = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.36, .34, 6, 16), new THREE.MeshPhysicalMaterial({ roughness: .35, clearcoat: .7 }), bs.length), tm = new THREE.InstancedMesh(new THREE.CylinderGeometry(.37, .37, .16, 16), M.white, bs.length);
    bs.forEach((b, i) => bm.setColorAt(i, new THREE.Color(b.sd < 0 ? 0xf0341f : 0xffb400))); bm.frustumCulled = tm.frustumCulled = false; world.add(bm, tm); buoys = { bs, bm, tm };
    // スタートとゴールの大きな横断幕
    [[4.3, 'START', '#1c7a58', false], [c.dist + 4.3, 'GOAL', '#b82343', true]].forEach(([s, text, bg, ck]) => {
      const o = new THREE.Group(), w = c.half + 1.4; [-1, 1].forEach(q => { const p = mesh(G.cyl, M.white, q * w, 4.6, 0, .26, 10.4, .26); p.castShadow = true; o.add(p, mesh(G.ball, B.gold, q * w, 9.95, 0, .42), mesh(G.cyl, M.stone, q * w, 0, 0, 1.1, .8, 1.1)); });
      const mt = new THREE.MeshBasicMaterial({ map: banner(text, bg, ck), side: THREE.FrontSide, toneMapped: false }); mt.userData.own = true;
      [0, Math.PI].forEach(r => { const b = own(mesh(new THREE.PlaneGeometry(w * 2, w * .33), mt, 0, 8.1, r ? -.04 : .04)); b.rotation.y = r; o.add(b); }); place(o, s, 0); world.add(o);
      if (ck) { const mt2 = new THREE.MeshBasicMaterial({ transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide, map: canvasTex(512, 64, (g, W, H) => { for (let x = 0; x < 32; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#fff' : '#c8102e'; g.fillRect(x * 16, y * 16, 16, 16); } }) }); mt2.userData.own = true; const l = own(mesh(new THREE.PlaneGeometry(c.half * 2, 1.7), mt2, 0, .32, 0)); l.rotation.x = -Math.PI / 2; o.add(l); }
    });
    // 応援の人（パンダとライオン）：浮き桟橋の上。スタートの左右とゴールの左右
    const seats = []; [[2, -1], [2, 1], [Math.round(c.dist * .5), -1], [Math.round(c.dist * .5), 1], [c.dist + 1, -1], [c.dist + 1, 1]].forEach(([s, sd]) => {
      const o = new THREE.Group(), d = sd * (c.half + 5.4); [0, 1, 2].forEach(r => { const b = mesh(G.box, M.wood, sd * r * -1.05, .35 + r * .5, 0, 1.05, .9 + r * 1, 26); b.receiveShadow = true; o.add(b); }); place(o, s, d); world.add(o);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 16; i++) { const p = C.at(c, s + (i - 7.5) * 1.55, d + sd * r * 1.05); seats.push({ s, x: p.x, z: p.z, y: .82 + r, yaw: p.psi + sd * Math.PI / 2, t: Math.random() < .5 ? 0 : 1, k: Math.random() * 6 }); }
      for (let i = 0; i < 6; i++) { const f = new THREE.Group(), fl = own(mesh(new THREE.PlaneGeometry(.95, 3.2), i % 2 ? M.flagB : M.flagA, .5, 3.6, 0)); f.add(mesh(G.cyl, M.white, 0, 2.6, 0, .04, 5.4, .04), fl); const p = C.at(c, s + (i - 2.5) * 4.6, d + sd * 3.4); f.position.set(p.x, .4, p.z); f.rotation.y = p.psi; world.add(f); }
    });
    const im = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, seats.length); m.frustumCulled = false; world.add(m); return m; };
    const cb = im(new THREE.CapsuleGeometry(.24, .3, 4, 10), std(0xffffff, .8)), ch = im(new THREE.SphereGeometry(.36, 16, 12), std(0xffffff, .8)), ce = im((() => { const e = [-1, 1].map(s => { const g = new THREE.SphereGeometry(.13, 8, 6); g.translate(s * .27, .28, -.02); return g; }); return mergeGeometries(e); })(), std(0xffffff, .8)), cy = im((() => { const e = [-1, 1].map(s => { const g = new THREE.SphereGeometry(.075, 8, 6); g.translate(s * .13, .03, .31); return g; }); return mergeGeometries(e); })(), std(0x1d1a18, .4));
    seats.forEach((q, i) => { cb.setColorAt(i, new THREE.Color(q.t ? 0x2a5cc8 : 0xd42a3c)); ch.setColorAt(i, new THREE.Color(q.t ? 0xf7b23a : 0xffffff)); ce.setColorAt(i, new THREE.Color(q.t ? 0xd9692a : 0x202027)); });
    crowd = { first: true, seats, list: [[cb, .3], [ch, .85], [ce, .85], [cy, .85]] };
    const oa = new THREE.InstancedMesh(new THREE.SphereGeometry(.36, 18, 12), M.orb, c.orbs.length), ob = new THREE.InstancedMesh(new THREE.TorusGeometry(.56, .045, 8, 28), M.ring, c.orbs.length); oa.frustumCulled = ob.frustumCulled = false; world.add(oa, ob);
    orbs = { a: oa, b: ob, list: c.orbs.map(o => { const p = C.at(c, o.s, o.d); return { o, x: p.x, z: p.z }; }) };
    orbs.list.forEach((o, i) => { _m.position.set(o.x, .75, o.z); _m.rotation.set(0, 0, 0); _m.scale.setScalar(1); _m.updateMatrix(); oa.setMatrixAt(i, _m.matrix); ob.setMatrixAt(i, _m.matrix); });
    dolphins.forEach(q => { q.on = false; q.m.visible = false; });
    // 島：コースから離れた所だけに置く
    const trees = [], pines = [];
    for (let i = 0, n = 0; i < 90 && n < 17; i++) {
      const s = -20 + Math.random() * (c.dist + 200), sd = Math.random() < .5 ? -1 : 1, r = 9 + Math.random() * 20, p = C.at(c, s, sd * (c.half + r + 16 + Math.random() * 70)); let ok = true;
      for (let q = -30; q < c.dist + 60; q += 6) { const e = C.at(c, q); if (Math.hypot(e.x - p.x, e.z - p.z) < c.half + r * 1.35 + 9) { ok = false; break; } } if (!ok) continue; n++;
      const isl = new THREE.Group(); isl.position.set(p.x, -.3, p.z); isl.rotation.y = Math.random() * 6; isl.add(mesh(G.hill, M.sand, 0, 0, 0, r * 1.22, 1.5, r * 1.12), mesh(G.hill, n % 2 ? M.land : M.land2, 0, .3, 0, r, r * (.34 + Math.random() * .3), r * .9)); const hy = isl.children[1].scale.y;
      if (r > 16) isl.add(mesh(G.hill, M.land2, r * .5, .2, r * .2, r * .62, hy * 1.35, r * .6)); world.add(isl);
      for (let k = 0; k < r * 1.1; k++) { const a = Math.random() * 6.28, q = Math.sqrt(Math.random()) * .88, y = hy * Math.sqrt(1 - q * q); (Math.random() < .3 ? trees : pines).push([p.x + Math.cos(a + isl.rotation.y) * q * r * .9, y - .5, p.z - Math.sin(a + isl.rotation.y) * q * r * .86, .8 + Math.random() * .8]); }
    }
    const inst = (geo, mat, list, y, sy = 1) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); m.count = list.length; const o = new THREE.Object3D(); list.forEach(([a, b, d, k], i) => { o.position.set(a, b + y * k, d); o.scale.set(k, k * sy, k); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.frustumCulled = false; world.add(m); };
    const pine = mergeGeometries([[1.7, 2.2, 2.2], [1.35, 2, 3.5], [.95, 1.8, 4.7]].map(([r, h, y]) => { const g = new THREE.ConeGeometry(r, h, 8); g.translate(0, y, 0); return g; }));
    inst(new THREE.CylinderGeometry(.18, .28, 2, 6), M.trunk, [...pines, ...trees], 1); inst(pine, M.leaf, pines, 0); inst(mergeGeometries([[0, 2.9, 0, 1.6], [1, 2.4, .3, 1.1], [-.9, 2.5, -.3, 1.2]].map(([x, y, z, r]) => { const g = new THREE.SphereGeometry(r, 10, 8); g.translate(x, y, z); return g; })), M.sakura, trees, 0);
    // 遠くの山
    const mid = C.at(c, c.dist / 2); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283 + Math.random() * .2, r = 640 + Math.random() * 120, m = mesh(G.hill, M.far, mid.x + Math.cos(a) * r, -4, mid.z + Math.sin(a) * r, 90 + Math.random() * 80, 34 + Math.random() * 52, 60); m.rotation.y = -a + Math.PI / 2; world.add(m); }
    boats.forEach((b, i) => { b.roll = b.pitch = b.desync = 0; b.crew.forEach(r => { r.wet = false; }); pose(b, i ? R.cpu : R.me, 0); });
    snap = true;
  }
  M.far = new THREE.MeshBasicMaterial({ color: 0x8dbdcc, fog: false, toneMapped: false });
  const nobori = (text, bg) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .8, map: canvasTex(128, 430, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '900 78px "Noto Sans JP", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; [...text].forEach((ch, i) => g.fillText(ch, w / 2, 56 + i * (h - 112) / (text.length - 1))); }) });
  M.flagA = nobori('百人一首', '#d42a3c'); M.flagB = nobori('かるた', '#2a5cc8');

  /* ボートを波に乗せて置く */
  const mood = [null, null];   // 'cheer'・'sad'：ゴールのあと
  let moodAt = 0;
  function pose(b, S, dt) {
    const c = race.course, p = C.at(c, S.s, S.d), yaw = p.psi - S.h, fx = Math.sin(yaw), fz = Math.cos(yaw), k = dt ? 1 - Math.exp(-dt * 6) : 1;
    const hC = waveAt(p.x, p.z, clock), hF = waveAt(p.x + fx * 4, p.z + fz * 4, clock), hB = waveAt(p.x - fx * 4, p.z - fz * 4, clock), hR = waveAt(p.x - fz * 1.2, p.z + fx * 1.2, clock), push = C.pushOf(S.phase);
    b.sunk = (b.sunk || 0) + ((S.sink > .5 ? 1 : 0) - (b.sunk || 0)) * (dt ? 1 - Math.exp(-dt * (S.sink > .5 ? 3.2 : 4.5)) : 1);
    b.root.position.set(p.x, (hC + hF + hB) / 3 * .8 + .02 + S.v * .006 - b.sunk * .46, p.z); b.root.rotation.set(0, yaw, 0);
    b.pitch += ((hB - hF) / 8 * .9 - S.v * .003 - (S.gear > 2 ? .035 : 0) - (push - .7) * .008 - b.pitch) * k; b.roll += (S.yaw * .2 + (hR - hC) * .25 + (S.stumble > 0 ? Math.sin(clock * 9) * .035 : 0) - b.roll) * k;
    b.body.rotation.set(b.pitch - b.sunk * (.1 + Math.sin(clock * 3.1) * .03), 0, b.roll + b.sunk * Math.sin(clock * 4.3) * .17);
    b.head.rotation.x = Math.sin(clock * 1.7 + b.team) * .03 + (push - .7) * .03; 
    // 首は、決めた向き（45度ずつ）へ。炎はその方へのびる
    const foe = b.who ? race.me : race.cpu, hot = S.breath > 0 || S.aim > 0, lock = hot && C.locked(S, foe);
    b.head.rotation.y = -S.neck - S.yaw * .3;
    U.uB.value[b.who].set(p.x, p.z, fx, fz); U.uS.value[b.who].set(S.v, S.gear > 2 ? 1 : 0);
    // こぎ手
    b.desync += ((S.stumble > 0 ? 1 : 0) - b.desync) * Math.min(1, dt * (S.stumble > 0 ? 9 : 3)); const now = clock * 1000, m = mood[b.who];
    b.crew.forEach((r, i) => {
      blinkStep(r.f, now);
      if (S.sink > 0 && !m) {   // しずみかけ：こぐのをやめて、立ち上がってあわてる
        poseCheer(r.f, now * 1.25 + i * 130); browSad(r.f, 1); r.f.root.position.y = r.f.root.position.y * .3 + .17; r.f.root.position.z = r.z + .34;
        r.pd.position.set(r.side * .42, .5, r.z + .1); r.pd.rotation.set(-1.45, 0, 0); r.wet = false; return;
      }
      if (m) {
        const q = Math.min(1, (clock - moodAt) / .7); if (m === 'cheer') { poseCheer(r.f, now); r.f.root.position.y = r.f.root.position.y * .55 + .17; r.f.root.position.z = r.z + .34 * ease(q); } else { poseSlump(r.f, now, q, i % 3 === 1 ? 2 : 0); sit(r.f); r.f.root.position.y = .36 - HIP; browSad(r.f, q); }
        r.pd.position.set(-r.side * .1 + r.side * .52, .5, r.z + .1); r.pd.rotation.set(-1.45, 0, 0); return;   // パドルは船べりに置く
      }
      r.f.root.position.z = r.z; const ph = (S.phase + b.desync * (i * .23 + .1) + 1) % 1, hit = row(r, ph, clamp(S.boost + (S.gear > 2 ? .6 : 0), 0, 1.4), now);
      r.f.root.position.y += .36 - HIP; if (S.stumble > 0) browSad(r.f, 1);
      if (hit && dt && S.v > .5) { const w = b.body.localToWorld(r.tip.clone()), n = S.gear > 2 ? 7 : 3 + Math.round(S.boost * 2); for (let j = 0; j < n; j++) { const sd = r.side; parts.add(w.x, .12, w.z, fz * sd * (.4 + Math.random() * 1.3) - fx * Math.random() * 1.4, 1.3 + Math.random() * (1.4 + S.boost), -fx * sd * (.4 + Math.random() * 1.3) - fz * Math.random() * 1.4, .55 + Math.random() * .3, .13 + Math.random() * .1, 1, 1, 1, .85); } }
    });
    // へさきの波
    if (dt && S.v > 3 && Math.random() < dt * (S.gear > 2 ? 60 : S.v * 3.2)) { const sd = Math.random() < .5 ? -1 : 1, t = S.gear > 2; parts.add(p.x + fx * 4 + fz * sd * .3, .15, p.z + fz * 4 - fx * sd * .3, fz * sd * (1.3 + Math.random() * 1.6) + fx * S.v * .45, 1.2 + Math.random() * (t ? 2.6 : 1.1), -fx * sd * (1.3 + Math.random() * 1.6) + fz * S.v * .45, .6, .16 + Math.random() * .16, 1, t && Math.random() < .3 ? .86 : 1, t && Math.random() < .3 ? .4 : 1, .85); }
    if (dt && S.breath > 0) breath(b, S, foe, lock, yaw - S.neck, yaw, dt);
    if (dt && S.aim > 0 && Math.random() < dt * 40) { const h = b.head.localToWorld(v3(0, -.02, 1.15)); parts.add(h.x, h.y, h.z, fx * S.v + (Math.random() - .5) * 2, .6 + Math.random() * 1.4, fz * S.v + (Math.random() - .5) * 2, .45, .3 + Math.random() * .3, 1, .4 + Math.random() * .4, .08, .9, 1); }   // ねらっている間、口から火の粉
    // 炎をあびたあと：船に火と煙が残り、まわりに水があふれる
    if (dt && S.sink > 0) {
      const f = S.sink / C.CONFIG.fire.sink, on = (l, w) => [p.x + fx * l + fz * w, p.z + fz * l - fx * w];
      if (Math.random() < dt * 60 * f) { const [x, z] = on((Math.random() - .5) * 7, (Math.random() - .5) * 1.2); parts.add(x, .5, z, (Math.random() - .5) * .8, 1.6 + Math.random() * 1.6, (Math.random() - .5) * .8, .5, .4 + Math.random() * .4, 1, .4 + Math.random() * .4, .06, .85, 1); }
      if (Math.random() < dt * 26) { const [x, z] = on((Math.random() - .5) * 6, (Math.random() - .5)), k = .25 + Math.random() * .2; parts.add(x, 1, z, (Math.random() - .5) * .8, 1.6 + Math.random(), (Math.random() - .5) * .8, 1.5, .8 + Math.random() * .7, k, k, k, b.who ? .5 : .3, -.6); }
      if (Math.random() < dt * 60) { const sd = Math.random() < .5 ? -1 : 1, [x, z] = on((Math.random() - .5) * 7.5, sd); parts.add(x, .1, z, fz * sd * Math.random() * 1.5, 1.4 + Math.random() * 1.8, -fx * sd * Math.random() * 1.5, .6, .16 + Math.random() * .16); }
    }
    // エネルギーが満タンになった：竜が空へ火をはく
    if (dt && b.flare > 0 && !hot) { b.flare -= dt; const h = b.head.localToWorld(v3(0, -.02, 1.15)); for (let i = 0; i < 8; i++) { const w = .5 + Math.random() * .8; parts.add(h.x, h.y, h.z, fx * (S.v + 5 + Math.random() * 6) + (Math.random() - .5) * 4, 2.4 + Math.random() * 3.6, fz * (S.v + 5 + Math.random() * 6) + (Math.random() - .5) * 4, .55 + Math.random() * .35, .4 + w * .5, 1, .35 + Math.random() * .5, .06, .8, 1); } }
    P.iris[b.team].emissiveIntensity = S.energy >= 1 || hot ? 2.2 + Math.sin(clock * 20) * .6 : .15;
  }
  // 炎：口から相手の船（いなければ向いている方）へ、のびながら太くなる
  function breath(b, S, foe, lock, yaw, run, dt) {
    const h = b.head.localToWorld(v3(0, -.02, 1.15)), F = C.CONFIG.fire, q = lock ? C.at(race.course, foe.s + 1, foe.d) : null;
    const to = q ? v3(q.x, .9, q.z) : v3(h.x + Math.sin(yaw) * F.range * .8, .7, h.z + Math.cos(yaw) * F.range * .8), len = Math.max(2, Math.hypot(to.x - h.x, to.z - h.z)), life = .28 + len * .016, dx = (to.x - h.x) / life * 1.25, up = Math.cos(yaw - run) < -.3 ? 9 : .4, dy = (to.y - h.y) / life + up * life / 2, dz = (to.z - h.z) / life * 1.25;
    b.jet = (b.jet || 0) + dt * 620; const n = Math.floor(b.jet); b.jet -= n; const vx = Math.sin(run) * S.v, vz = Math.cos(run) * S.v;   // うしろへ吹くときは、自分の船のこぎ手をこえるように山なりに
    for (let i = 0; i < n; i++) { const k = Math.random(), sp = len * .075 / life, hotc = Math.random(), sc = (hotc < .3 ? .5 : .8) + len * .022 * Math.random(); parts.add(h.x + dx * dt * k, h.y + dy * dt * k, h.z + dz * dt * k, dx + (Math.random() - .5) * sp + vx * .8, dy + (Math.random() - .35) * sp, dz + (Math.random() - .5) * sp + vz * .8, life * (.75 + Math.random() * .35), sc, 1, hotc < .3 ? .88 : .3 + hotc * .35, hotc < .3 ? .42 : .04, .85, up); }
    if (!b.who && !reduced) cam.shake = Math.max(cam.shake, .22);
  }
  const _m = new THREE.Object3D();
  function stepWorld(dt) {
    const near = race.me.s;
    buoys.bs.forEach((b, i) => { if (Math.abs(b.s - near) > 170 && b.set) return; b.set = true; b.hit = Math.max(0, b.hit - dt * 1.4); const y = waveAt(b.x, b.z, clock); _m.position.set(b.x, y + .22, b.z); _m.rotation.set(Math.sin(clock * 1.7 + b.k) * .14 + b.hit * Math.sin(clock * 15) * .7, 0, Math.cos(clock * 1.4 + b.k) * .14 + b.hit * .6); _m.scale.setScalar(1); _m.updateMatrix(); buoys.bm.setMatrixAt(i, _m.matrix); buoys.tm.setMatrixAt(i, _m.matrix); });
    buoys.bm.instanceMatrix.needsUpdate = buoys.tm.instanceMatrix.needsUpdate = true; if (!buoys.col) { buoys.col = true; buoys.bm.instanceColor.needsUpdate = true; }
    gates.forEach(o => { const u = o.userData; u.tex.offset.y = -clock * .9 % 1; u.flash = Math.max(0, u.flash - dt * 1.3); const ahead = u.g.s - near; u.lane.opacity = u.done ? u.flash : clamp((110 - ahead) / 40, 0, .9) * (.8 + Math.sin(clock * 5) * .15); u.lane.color.setRGB(1 + u.flash * 1.5, 1 + u.flash * 1.5, 1 + u.flash); });
    if (crowd.first || crowd.seats.some(q => Math.abs(q.s - near) < 90)) { crowd.seats.forEach((q, i) => { if (!crowd.first && Math.abs(q.s - near) > 90) return; const j = Math.abs(Math.sin(clock * 4.4 + q.k)) * .32; crowd.list.forEach(([m, y]) => { _m.position.set(q.x, q.y + y + j, q.z); _m.rotation.set(0, q.yaw, 0); _m.scale.setScalar(1); _m.updateMatrix(); m.setMatrixAt(i, _m.matrix); }); }); crowd.list.forEach(([m]) => { m.instanceMatrix.needsUpdate = true; }); crowd.first = false; }
    // 金の玉とイルカ
    orbs.list.forEach((o, i) => { if (o.gone || Math.abs(o.o.s - near) > 150) return; const y = waveAt(o.x, o.z, clock) + .75 + Math.sin(clock * 3 + i) * .12; if (o.o.taken) { o.gone = true; for (let q = 0; q < 14; q++) parts.add(o.x, y, o.z, (Math.random() - .5) * 5, 1 + Math.random() * 3, (Math.random() - .5) * 5, .7, .14, 1, .85, .25, 1, 4); } _m.position.set(o.x, y, o.z); _m.rotation.set(0, clock * 2.4 + i, 0); _m.scale.setScalar(o.gone ? 0 : 1); _m.updateMatrix(); orbs.a.setMatrixAt(i, _m.matrix); orbs.b.setMatrixAt(i, _m.matrix); }); orbs.a.instanceMatrix.needsUpdate = orbs.b.instanceMatrix.needsUpdate = true;
    dolphins.forEach(q => { if (!q.on) return; q.t += dt / 1.45; if (q.t < 0) return; if (q.t >= 1) { q.on = false; q.m.visible = false; return; } const p = C.at(race.course, q.s + q.t * 13, q.d), y = -1.1 + Math.sin(q.t * Math.PI) * 3.5; q.m.visible = true; q.m.position.set(p.x, y, p.z); q.m.rotation.set(-Math.cos(q.t * Math.PI) * 1.05, p.psi, 0, 'YXZ'); if ((q.t < .22 || q.t > .78) && y > -.4 && y < .9) for (let k = 0; k < 4; k++) parts.add(p.x, .1, p.z, (Math.random() - .5) * 3, 1.5 + Math.random() * 2.5, (Math.random() - .5) * 3, .7, .2); });
  }

  /* ── カメラ ── */
  const cam = { mode: 'race', t: 0, dur: 1, pos: v3(), look: v3(), fov: 0, shake: 0, hot: 0, rear: 0, hold: 0, side: 1 }; let snap = true, wide = false;
  function setCam(mode, dur = 1) { cam.mode = mode; cam.t = 0; cam.dur = dur; if (mode === 'intro') snap = true; }
  function raceEye(outP, outL) {
    const me = race.me, c = race.course, left = race.course.dist - me.s, fin = clamp((75 - left) / 55, 0, 1), bk = lerp(8.9, 11, fin) + (me.gear > 2 ? 1.2 : 0), y = lerp(4.5, 3.3, fin), a = C.at(c, me.s - bk, me.d - me.h * bk * .45), b = C.at(c, me.s + 9, me.d + me.h * 6);
    outP.set(a.x, y, a.z); outL.set(b.x, .75 - (wide ? .75 : 0), b.z);
    const f = race.cpu;
    // 前の相手へ炎を吹いている間と当てた直後は、斜め上から相手の船を見せる
    if (cam.hot > .01) { const w = cam.hot, gap = clamp(f.s - me.s, 0, 24), e = C.at(c, me.s - 4.6, me.d + cam.side * 5.4), q = C.at(c, me.s + 4 + gap * .55, lerp(me.d, f.d, .55)); outP.lerp(v3(e.x, y + .7, e.z), w); outL.lerp(v3(q.x, .9 - (wide ? .75 : 0), q.z), w); }
    // 首をうしろへ向けたら、2そうとも見える所まで下がる（向きは前のままなので、舵はいつもどおり取れる）
    if (cam.rear > .01) { const w = cam.rear, back = clamp(me.s - f.s, 0, 28), e = C.at(c, me.s - back - 10.5, lerp(me.d, f.d, .6)), q = C.at(c, me.s - back * .45 + 5, lerp(me.d, f.d, .4)); outP.lerp(v3(e.x, 5.6, e.z), w); outL.lerp(v3(q.x, .9 - (wide ? .75 : 0), q.z), w); }
  }
  const P1 = v3(), L1 = v3(), P2 = v3(), L2 = v3();
  function stepCam(dt) {
    cam.hold = Math.max(0, cam.hold - dt); const me0 = race.me, gap0 = race.cpu.s - me0.s, act = me0.breath > 0 || cam.hold > 0, ez = 1 - Math.exp(-dt * 5), rear = gap0 < -5 && gap0 > -34 && (act || Math.cos(me0.neck) < -.5);
    if (act && cam.hot < .05) cam.side = me0.d > 0 ? -1 : 1; cam.hot += ((act && gap0 > 5 ? 1 : 0) - cam.hot) * ez; cam.rear += ((rear ? 1 : 0) - cam.rear) * ez * .7;
    cam.t += dt; const c = race.course, q = clamp(cam.t / cam.dur, 0, 1); let k = 1 - Math.exp(-dt * 7);
    if (cam.mode === 'intro') {   // 竜の顔を正面から見せて、うしろへ回る
      raceEye(P2, L2); const mid = (race.me.s + race.cpu.s) / 2, me = race.me;
      if (q < .42) { const u = q / .42, a = C.at(c, mid + 12.5 - u * 2, me.d * (1.9 - u * .9)); P1.set(a.x, 1.5 + u * .7, a.z); const b = C.at(c, mid + 3.5, me.d * .55); L1.set(b.x, 1.7, b.z); }
      else { const u = ease((q - .42) / .58), a = C.at(c, me.s + 10.5 * Math.cos(u * Math.PI) - 0 * u, me.d + Math.sign(me.d) * Math.sin(u * Math.PI) * 9); P1.set(a.x, 2.2 + Math.sin(u * Math.PI) * 1.8 + u * 2.3, a.z); const b = C.at(c, me.s + 3.5 + u * 5.5, me.d * (.55 + .45 * u)); L1.set(b.x, 1.7 - u * .95, b.z); }
      k = 1;
    } else if (cam.mode === 'goal') {   // ゴールの線の横から、2そうが入ってくるのを見る
      const a = C.at(c, c.dist + 10, -Math.sign(race.me.d - race.cpu.d || 1) * -(c.half * .62)); P1.set(a.x, 2.6, a.z); const b = C.at(c, race.me.s + 1.5, race.me.d); L1.set(b.x, 1.3, b.z); k = 1 - Math.exp(-dt * 4);
    } else if (cam.mode === 'party') {   // 結果：自分のボートのまわりをゆっくり回る
      const me = race.me, a = C.at(c, me.s + 7.6 * Math.cos(cam.t * .16 + .5), me.d + (me.d >= race.cpu.d ? 7.2 : -7.2) * Math.sin(cam.t * .16 + .5)); P1.set(a.x, 3.1, a.z); const b = C.at(c, me.s + 1.2, me.d); L1.set(b.x, 1.15, b.z); k = 1 - Math.exp(-dt * 3.2);
    } else raceEye(P1, L1);
    if (snap) { k = 1; snap = false; }
    cam.pos.lerp(P1, k); cam.look.lerp(L1, cam.mode === 'race' ? Math.min(1, k * 1.2) : k);
    cam.shake = Math.max(0, cam.shake - dt * 2.2); camera.position.copy(cam.pos); if (cam.shake && !reduced) { camera.position.x += Math.sin(clock * 71) * cam.shake * .16; camera.position.y += Math.sin(clock * 83) * cam.shake * .12; }
    camera.position.y = Math.max(camera.position.y, .9); camera.up.set(0, 1, 0); camera.lookAt(cam.look);
    if (!reduced && cam.mode === 'race') camera.rotateZ(-race.me.yaw * .07);
    const wantF = cam.mode === 'race' ? (race.me.gear > 2 ? 8 : race.me.gear > 1 ? 3 : race.me.dash > 0 ? 4 : 0) + clamp((race.me.v - 5) * .9, 0, 4) : 0; cam.fov += (wantF * (reduced ? .4 : 1) - cam.fov) * (1 - Math.exp(-dt * 3));
  }
  // 画面の中の見せる四角（rect）に、ちょうどよく収まるようにする
  function aim(rect, W, H) {
    const ar = rect.w / rect.h; wide = ar >= 1.05; const base = ar >= 1.2 ? 28 : 27, f = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(base + cam.fov * .5)) / Math.min(1, Math.max(.62, ar / 1.15)));
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(f / 2) * H / rect.h)); camera.aspect = W / H; camera.setViewOffset(W, H, W / 2 - (rect.x + rect.w / 2), H / 2 - (rect.y + rect.h / 2), W, H); camera.updateProjectionMatrix();
    parts.m.uniforms.uH.value = H * ratio * .5;
  }
  // 動きが重い端末では、絵のこまかさ（解像度）と影を少しずつ落とす
  let slow = 0, seen = 0, level = 0;
  function pace(ms) {
    seen++; if (seen < 40 || ms > 200) return; slow += (ms > 24 ? 1 : -.6); slow = Math.max(0, slow);
    if (slow > 45 && level < 4) { level++; slow = 0; seen = 0; if (level === 2) { renderer.shadowMap.enabled = false; sun.castShadow = false; scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); }); } else { ratio = Math.max(.8, ratio * .8); renderer.setPixelRatio(ratio); } }
  }
  const boatOf = who => (who ? race.cpu : race.me), burst = (who, n, power, tint) => { const S = boatOf(who), p = C.at(race.course, S.s, S.d), yaw = p.psi - S.h, fx = Math.sin(yaw), fz = Math.cos(yaw); for (let i = 0; i < n; i++) { const l = (Math.random() - .5) * 7.5, sd = Math.random() < .5 ? -1 : 1, w = .85; parts.add(p.x + fx * l + fz * sd * w, .1, p.z + fz * l - fx * sd * w, fz * sd * (.5 + Math.random() * 1.6) + fx * S.v * .5, (1.6 + Math.random() * 2.4) * power, -fx * sd * (.5 + Math.random() * 1.6) + fz * S.v * .5, .7 + Math.random() * .4, .16 + Math.random() * .2, ...(tint && Math.random() < .5 ? tint : [1, 1, 1]), .85); } };
  return {
    build, setCam, camera, renderer,
    setTeam(team) { boats.sort((a, b) => (a.team === team ? 0 : 1) - (b.team === team ? 0 : 1)).forEach((b, i) => { b.who = i; b.flare = 0; }); },   // あなたのチームを選ぶ（build の前に呼ぶ）
    get level() { return level; }, get info() { return renderer.info.render; },
    size(w, h) { renderer.setSize(w, h, false); },
    setMood(who, m) { mood[who] = m; moodAt = clock; }, clearMood() { mood[0] = mood[1] = null; },
    splash(who, rank) { burst(who, 26 + rank * 16, .9 + rank * .25); if (!who) cam.shake = Math.max(cam.shake, .12 + rank * .1); },
    full(who) { boats[who].flare = .7; if (!who) cam.shake = .4; }, gear(who, g) { burst(who, 14 + g * 22, .7 + g * .32, g > 2 ? [1, .8, .25] : null); if (!who) cam.shake = Math.max(cam.shake, .1 * g); },
    burn(who) { const S = boatOf(who), p = C.at(race.course, S.s, S.d); burst(who, 70, 2, [1, .55, .1]); for (let i = 0; i < 90; i++) { const a = Math.random() * 6.283, v = 2 + Math.random() * 5; parts.add(p.x, .9, p.z, Math.cos(a) * v, 1 + Math.random() * 5, Math.sin(a) * v, .5 + Math.random() * .5, .5 + Math.random() * .7, 1, .3 + Math.random() * .55, .06, .9, 2); } cam.shake = who ? .7 : 1.3; if (who) cam.hold = 1.5; },
    quench() { burst(0, 120, 2.1); const S = race.cpu, h = boats[1].head.localToWorld(v3(0, 0, 1.1)); for (let i = 0; i < 40; i++) parts.add(h.x, h.y, h.z, (Math.random() - .5) * 3 + Math.sin(boats[1].root.rotation.y) * S.v, 1 + Math.random() * 2, (Math.random() - .5) * 3 + Math.cos(boats[1].root.rotation.y) * S.v, .9, .6 + Math.random() * .6, .92, .95, 1, .6, 0); cam.shake = .5; },
    buoy(who, side) { const S = boatOf(who); let bi = null, bd = 1e9; buoys.bs.forEach(b => { if (b.sd !== side) return; const e = Math.abs(b.s - S.s - 2); if (e < bd) { bd = e; bi = b; } }); if (bi) { bi.hit = 1; for (let i = 0; i < 18; i++) parts.add(bi.x, .2, bi.z, (Math.random() - .5) * 3, 1.5 + Math.random() * 2.5, (Math.random() - .5) * 3, .7, .2); } if (!who) cam.shake = .6; },
    wall(who, side, post, g) { const S = boatOf(who), p = C.at(race.course, g.s, S.d + side * .2); for (let i = 0; i < 34; i++) parts.add(p.x + (Math.random() - .5) * 1.4, .3, p.z + (Math.random() - .5) * 1.4, (Math.random() - .5) * 4, 1.6 + Math.random() * 3, (Math.random() - .5) * 4, .8, .18 + Math.random() * .12); if (!who) cam.shake = post ? 1 : .6; },
    gate(g, q, who) { const o = gates.find(x => x.userData.g === g); if (!o) return; if (!who) o.userData.done = true; if (q === 2) { if (!who) o.userData.flash = 1; const p = C.at(race.course, g.s, g.d); for (let i = 0; i < 46; i++) parts.add(p.x + (Math.random() - .5) * g.half * 1.6, 1 + Math.random() * 4, p.z + (Math.random() - .5) * 2, (Math.random() - .5) * 3, 1 + Math.random() * 3, (Math.random() - .5) * 3, 1 + Math.random() * .5, .12 + Math.random() * .12, 1, .78, .15, 1, 4); } },
    dolphins(side) { const me = race.me; dolphins.forEach((q, i) => { if (q.on) return; Object.assign(q, { on: true, t: -i * .22, s: me.s + 7 + i * 1.5, d: clamp(me.d + side * (5 + i * 1.5), -race.course.half - 7, race.course.half + 7) }); }); },
    crowdNear() { return crowd ? crowd.seats.reduce((m, q) => Math.min(m, Math.abs(q.s - race.me.s)), 999) : 999; },
    confetti() { const S = race.me, p = C.at(race.course, S.s, S.d), cs = [[1, .25, .3], [1, .8, .1], [.2, .6, 1], [.3, .9, .4], [1, .5, .8]]; for (let i = 0; i < 220; i++) parts.add(p.x + (Math.random() - .5) * 13, 4 + Math.random() * 6, p.z + (Math.random() - .5) * 13, (Math.random() - .5) * 2.5, Math.random() * 2, (Math.random() - .5) * 2.5, 3.5 + Math.random() * 2, .1 + Math.random() * .08, ...cs[i % 5], 1, 1.4); },
    draw(dt, rect, W, H, real) {
      clock += dt; U.uT.value = clock; pose(boats[0], race.me, dt); pose(boats[1], race.cpu, dt); stepWorld(dt); parts.step(dt); stepCam(dt); aim(rect, W, H);
      U.uC.value.set(camera.position.x, camera.position.z); sky.position.set(camera.position.x, 0, camera.position.z);
      const f = boats[0].root.position; sun.target.position.copy(f); sun.position.copy(f).addScaledVector(SUN, 34); renderer.render(scene, camera); if (real) pace(real);
    },
  };
}
