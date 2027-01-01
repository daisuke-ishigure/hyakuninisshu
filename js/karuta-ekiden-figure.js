/* 百人一首 かるた駅伝の選手（パンダ・ライオン・羊・しか・うさぎ）。顔・体・手足の形は、かるたバスケットボールの選手（js/karuta-basketball-figure.js の makeFigure）をそのまま使い、
   チームの色のユニフォーム・たすきをつける。羊・しか・うさぎは、パンダの体に、RPG の動物（js/karuta-rpg-figure.js の animal）の頭としっぽをつけ、毛の色を変える。走り方（関節の角度）はここで決める。もとのファイルは変えない。
   座標：前が +z、床が y=0。右手は -x 側（arms[0]）。 */
import * as THREE from 'three';
import { makeFigure as base, mats, makeMats, canvasTex, blinkStep, NUMS } from './karuta-basketball-figure.js?20261226-05';
import { browSad } from './karuta-dragonboat-figure.js?20261223-11';
import { animal } from './karuta-rpg-figure.js?20270101-23';
export { makeMats, canvasTex, blinkStep };

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2;
const THIGH = .215, SHIN = .205, UP = .215, HAND = .8, ANKLE = .085, SKIN = { panda: '#202027', lion: '#f7b23a', sheep: '#efe0cb', deer: '#c08552', rabbit: '#f6efe8' };   // 手足の毛の色
export const TALL = { deer: 2.0, rabbit: 2.1 };   // 角や耳の高さ（名札を出す位置）
// たすきの布：「パンダチーム」のように、肩から腰へたて書きで入れる。左半分が胸側、右半分が背中側（帯は腰で折り返すので、背中側は逆向きにかく）
function sashText(g, w, h, T) {
  g.fillStyle = '#fffdf4'; g.fillRect(0, 0, w, h); g.fillStyle = '#e0a51e'; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5); g.fillStyle = T.color; g.font = '900 44px "Noto Sans JP", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (document.documentElement.lang === 'en') { [0, 1].forEach(k => { g.save(); g.translate(w * (.25 + k * .5), h / 2 + 2); if (k) g.rotate(Math.PI); g.fillText(`TEAM ${T.name.toUpperCase()}`, 0, 0, w * .46); g.restore(); }); return; }   // 英語版：帯にそって横書き
  const cs = [...`${T.name}チーム`], p = 43; [0, 1].forEach(k => { g.save(); g.translate(w * (.25 + k * .5), h / 2); if (k) g.rotate(Math.PI); cs.forEach((c, i) => { g.save(); g.translate((i - (cs.length - 1) / 2) * p + 26, 0); if (c !== 'ー') g.rotate(-Math.PI / 2); g.fillText(c, 0, 2); g.restore(); }); g.restore(); });
}
const kits = new Map();
function kitOf(T, sp) {   // チームと動物ごとの布（同じものは使い回す）
  const key = T.id + sp; if (kits.has(key)) return kits.get(key);
  const cloth = o => new THREE.MeshPhysicalMaterial({ roughness: .68, sheen: .25, sheenColor: 0xffffff, sheenRoughness: .7, ...o }), bands = list => canvasTex(16, 512, (g, w, h) => list.forEach(([a, b, c]) => { g.fillStyle = c; g.fillRect(0, a * h, w, (b - a) * h + 1); }));
  const kit = {
    jersey: cloth({ color: T.color }), pants: cloth({ color: 0x23273a }), shoe: new THREE.MeshPhysicalMaterial({ color: T.color, roughness: .4, clearcoat: .4 }),
    leg: cloth({ map: bands([[0, .3, '#23273a'], [.3, .335, T.color], [.335, .74, SKIN[sp]], [.74, 1, '#f7f5ef']]) }), arm: cloth({ map: bands([[0, .24, T.color], [.24, .28, '#f7f6f1'], [.28, 1, SKIN[sp]]]) }),
    sash: new THREE.MeshPhysicalMaterial({ map: canvasTex(832, 64, (g, w, h) => sashText(g, w, h, T)), side: THREE.DoubleSide, roughness: .6, sheen: .6, sheenColor: 0xffffff }),
  };
  kit.skin = new THREE.MeshPhysicalMaterial({ color: SKIN[sp], roughness: .62, sheen: .35, sheenColor: 0xffffff, sheenRoughness: .5 }); kit.sash.map.wrapS = THREE.RepeatWrapping; kits.set(key, kit); return kit;
}

/* たすき：左の肩から右の腰へ、体にそってまわる帯。体の表面の位置を実際に測って（raycast）作るので、体にうまらない */
let SASH = null, LOOP = null;
function ribbon(pts, normals, width, repeat) {
  const n = pts.length, pos = [], uv = [], idx = [], t = v3(), w = v3();
  for (let i = 0; i <= n; i++) { const k = i % n; t.copy(pts[(k + 1) % n]).sub(pts[(k + n - 1) % n]).normalize(); w.crossVectors(t, normals[k]).normalize().multiplyScalar(width / 2); pos.push(pts[k].x + w.x, pts[k].y + w.y, pts[k].z + w.z, pts[k].x - w.x, pts[k].y - w.y, pts[k].z - w.z); uv.push(i / n * repeat, 0, i / n * repeat, 1); if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function sashGeo(f) {
  if (SASH) return SASH; f.root.updateMatrixWorld(true); const inv = f.torso.matrixWorld.clone().invert(), solid = []; f.hip.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && [mats.jersey[0], mats.jersey[1], mats.pants[0], mats.pants[1], mats.shorts].includes(o.material)) { let p = o, head = false; while (p) { if (p === f.head) head = true; p = p.parent; } if (!head) solid.push(o); } });
  const ray = new THREE.Raycaster(), N = 44, pts = [], nor = [];
  for (let i = 0; i < N; i++) {
    const a = i / N * TAU, y = .225 + .185 * Math.cos(a), dir = v3(Math.cos(a) * .9, 0, Math.sin(a)).normalize(), from = dir.clone().multiplyScalar(1).setY(y).applyMatrix4(f.torso.matrixWorld), to = v3(0, y, 0).applyMatrix4(f.torso.matrixWorld);
    ray.set(from, to.sub(from).normalize()); const hit = ray.intersectObjects(solid, false)[0], p = hit ? hit.point.clone().applyMatrix4(inv) : dir.clone().multiplyScalar(.2).setY(y); p.addScaledVector(dir, .022); pts.push(p); nor.push(dir);
  }
  for (let k = 0; k < 3; k++) { const c = pts.map(p => p.clone()); pts.forEach((p, i) => { const m = c[(i + 1) % N].clone().add(c[(i + N - 1) % N]).multiplyScalar(.5), r = Math.hypot(p.x, p.z); p.lerp(m, .4); const q = Math.hypot(p.x, p.z); if (q < r) { p.x *= r / q; p.z *= r / q; } }); }
  SASH = ribbon(pts, nor, .1, 1); return SASH;
}
function loopGeo() {   // 手に持ったたすき：輪のまま、細長くたれている
  if (LOOP) return LOOP; const N = 36, pts = [], nor = [];
  for (let i = 0; i < N; i++) { const a = i / N * TAU; pts.push(v3(Math.sin(a) * (.035 + .05 * (1 - Math.cos(a)) / 2), -.29 + Math.cos(a) * .3, 0)); nor.push(v3(Math.sin(a), Math.cos(a), 0)); }
  LOOP = ribbon(pts, nor, .1, 1); LOOP.rotateY(Math.PI / 2); return LOOP;
}
let FLAT = null;
// 道に落ちたたすき：平らに広がった輪（選手の布を使う）
export function dropSash(f) {
  if (!FLAT) { const N = 40, pts = [], nor = []; for (let i = 0; i < N; i++) { const a = i / N * TAU, r = 1 + .16 * Math.sin(a * 3 + .6); pts.push(v3(Math.cos(a) * .36 * r, .012 + .022 * (1 + Math.sin(a * 5)), Math.sin(a) * .2 * r)); nor.push(v3(0, 1, 0)); } FLAT = ribbon(pts, nor, .1, 1); }
  const m = new THREE.Mesh(FLAT, f.sash.material); m.castShadow = true; return m;
}
/* 羊・しか・うさぎ：頭（顔・目・まゆ・耳・角）としっぽを、RPG の動物のものにつけかえる */
function dress(f, kind, skin) {
  const a = animal(kind, { hue: 1 }), head = f.head; [...head.children].forEach(c => head.remove(c)); [...a.head.children].forEach(c => head.add(c));   // hue … うさぎの手ぬぐいを外すため
  Object.assign(f, { brows: a.brows, eyes: a.eyes, lids: a.lids, ears: a.ears }); f.eyes.visible = true; f.lids.visible = false;
  [...f.hip.children].forEach(o => { if (o.isMesh && o.material === mats.pandaW) f.hip.remove(o); }); a.tail.position.set(0, .04, -.215); f.hip.add(a.tail);
  f.arms.forEach(r => { r.hand.children[0].material = skin; if (kind !== 'rabbit' && r.hand.children[1]) r.hand.children[1].visible = false; });   // 羊としかに、肉球はない
}
export function makeRunner(T, sp) {
  const kind = sp, wild = kind !== 'panda' && kind !== 'lion', kit = kitOf(T, kind); sp = kind === 'lion' ? 1 : 0; const f = base(sp, NUMS[0]), swap = new Map([[mats.jersey[sp], kit.jersey], [mats.pants[sp], kit.pants]]), plate = [mats.chest[sp][NUMS[0]], mats.back[sp][NUMS[0]]];   // 胸と背中の番号は、たすきが見やすいように外す
  const geo = sashGeo(f);
  f.hip.traverse(o => { if (!o.isMesh) return; if (plate.includes(o.material)) o.visible = false; const m = swap.get(o.material); if (m) o.material = m; });
  f.legs.forEach(l => { l.up.children.forEach(o => { if (o.isSkinnedMesh) o.material = kit.leg; }); l.foot.children.slice(0, 2).forEach(o => { o.material = kit.shoe; }); }); f.arms.forEach(a => a.up.children.forEach(o => { if (o.isSkinnedMesh) o.material = kit.arm; }));
  const skin = wild ? kit.skin : sp ? mats.lion : mats.pandaB; if (wild) dress(f, kind, skin);
  f.sash = new THREE.Mesh(geo, kit.sash); f.sash.castShadow = true; f.torso.add(f.sash);
  f.held = f.arms.map(() => { const g = new THREE.Group(), m = new THREE.Mesh(loopGeo(), kit.sash); m.castShadow = true; g.add(m); g.visible = false; f.root.add(g); return g; });
  // 靴がぬげたとき：右足の靴を消して、はだしを出す。ぬげて飛ぶ靴（shoe）は、場面のほうで動かす
  { const ft = f.legs[0].foot; f.shoeParts = [...ft.children]; f.bare = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), skin); f.bare.position.set(0, .05, .03); f.bare.scale.set(.07, .05, .108); f.bare.castShadow = true; f.bare.visible = false; ft.add(f.bare); }
  f.kind = kind; f.ph = Math.random(); f.P = null; f.off = null; f.act = ''; f.swing = 0; return f;
}

/* スーパーダッシュの飾り：足のうず（左右）と、うしろへのびる光の帯。選手の root につけて、on の度合い（0〜1）で出す */
let FX = null; const fxMats = new Map();
export function makeFx(color) {
  if (!FX) {
    const whirl = canvasTex(256, 256, (g, w) => { g.clearRect(0, 0, w, w); g.lineCap = 'round'; for (let i = 0; i < 9; i++) { const r = 34 + i * 10, a = i * 1.7; g.strokeStyle = i % 3 ? 'rgba(255,255,255,.95)' : 'rgba(255,190,40,.95)'; g.lineWidth = 9 - i * .4; g.beginPath(); g.arc(w / 2, w / 2, r, a, a + 2.1 + (i % 2)); g.stroke(); } });
    const trail = canvasTex(256, 64, (g, w, h) => { const q = g.createLinearGradient(0, 0, w, 0); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(.6, 'rgba(255,255,255,.65)'); q.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = q; for (let i = 0; i < 7; i++) { const y = 3 + i * 9, x = (i * 53) % 90; g.fillRect(x, y, w - x, i % 2 ? 3 : 6); } });
    FX = { whirl, trail, disc: new THREE.PlaneGeometry(.92, .92), band: new THREE.PlaneGeometry(3.6, .95) };
  }
  const mat = (map, c) => { const k = map.uuid + c; if (!fxMats.has(k)) fxMats.set(k, new THREE.MeshBasicMaterial({ map, color: c, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); return fxMats.get(k); }, g = new THREE.Group(), add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  const discs = [-1, 1].map(s => { const o = add(FX.disc, mat(FX.whirl, '#ffffff'), s * .17, .4, .02); o.rotation.order = 'YXZ'; o.rotation.y = Math.PI / 2; return o; }), bands = [[-.3, .62, color], [.3, .62, '#ffd23a'], [0, 1.02, '#ffffff']].map(([x, y, c]) => { const o = add(FX.band, mat(FX.trail, c), x, y, -1.95); o.rotation.y = -Math.PI / 2; return o; }); g.visible = false;
  return { g, now: 0, step(on, t, dt) { this.now += ((on ? 1 : 0) - this.now) * Math.min(1, dt * 9); const k = this.now; g.visible = k > .03; if (!g.visible) return; discs.forEach((o, i) => { o.rotation.z = -t * 34 + i; o.scale.setScalar(.6 + k * .4 + Math.sin(t * 40 + i) * .04); }); bands.forEach((o, i) => { o.scale.set(k * (1 + Math.sin(t * 23 + i * 2) * .14), 1, 1); o.position.z = -.15 - 1.8 * o.scale.x; }); } };
}

/* ゴールのテープ。切ったあとは、胸にかかったまま両はしがうしろへなびき、しばらくすると道に落ちる（座標は選手の root から見た位置） */
// 1位のテープは、赤地に金のふちと星。2位からは、白いテープ（win … 1位か）
const tapeMap = () => canvasTex(1024, 64, (g, w, h) => { g.fillStyle = '#d6142f'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffcf3a'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); for (let i = 0; i < 16; i++) { const x = (i + .5) * w / 16; g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 6.5 : 16, a = k * Math.PI / 5 - Math.PI / 2; g.lineTo(x + Math.cos(a) * r * .8, h / 2 + Math.sin(a) * r); } g.fill(); } });
export const TAPE = { y: .84, w: .2 }; const tapeMats = []; export const tapeMat = win => tapeMats[+win] || (tapeMats[+win] = new THREE.MeshStandardMaterial({ map: win ? tapeMap() : null, side: THREE.DoubleSide, roughness: .7, emissive: 0xffffff, emissiveMap: null, emissiveIntensity: win ? 0 : .12 }));
export function makeTape(win) {
  const N = 40, pos = new Float32Array((N + 1) * 6), uv = [], idx = []; for (let i = 0; i <= N; i++) { uv.push(0, 0, 0, 1); if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); const g = new THREE.Mesh(geo, tapeMat(win)); g.frustumCulled = false; g.castShadow = true;
  let age = 0, fall = 0; return { g, get age() { return age; }, step(dt, falling) {
    age += dt; if (falling) fall = Math.min(1, fall + dt * 1.5); const p = 1 - (1 - Math.min(1, age / .4)) ** 2, a = .1 + p * 1.12, k = 1 - fall, tilt = fall * Math.PI / 2, hw = TAPE.w / 2;
    for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1, s = Math.sign(u), r = Math.abs(u) * 2.3, q = Math.max(0, r - .2), wave = Math.sin(q * 5 - age * 19 + s) * .13 * Math.min(1, q) * k, x = s * (Math.min(r, .2) + q * Math.cos(a) + wave * .8), z = .27 - q * Math.sin(a) - (r < .2 ? 0 : .05 * Math.min(1, q * 6)), y = Math.max(.04, lerp(TAPE.y - q * .08 + wave, .04, fall * fall)); pos.set([x, y - hw * Math.cos(tilt), z - hw * Math.sin(tilt), x, y + hw * Math.cos(tilt), z + hw * Math.sin(tilt)], i * 6); }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
  }, dispose() { g.removeFromParent(); geo.dispose(); } };
}

/* ── 動き ── 関節の角度を並べた表 P を毎コマ作る。動きが変わるときは、前の姿との差を少しずつ消して、なめらかにつなぐ */
const KEYS = { th: [[0, .5], [.14, .12], [.34, -.5], [.44, -.42], [.6, .3], [.76, .92], [.88, .8]], kn: [[0, .18], [.14, .5], [.32, .2], [.44, .95], [.58, 1.75], [.74, 1.3], [.88, .35]] };
function curve(ks, u) {   // くり返す曲線（Catmull-Rom）
  u -= Math.floor(u); const n = ks.length; let i = n - 1; while (i > 0 && ks[i][0] > u) i--; const g = k => { const j = ((k % n) + n) % n; return [ks[j][0] + Math.floor(k / n), ks[j][1]]; }, [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)], q = (u - b[0]) / (c[0] - b[0]), m1 = (c[1] - a[1]) / (c[0] - a[0]) * (c[0] - b[0]), m2 = (d[1] - b[1]) / (d[0] - b[0]) * (c[0] - b[0]), q2 = q * q, q3 = q2 * q;
  return (2 * q3 - 3 * q2 + 1) * b[1] + (q3 - 2 * q2 + q) * m1 + (-2 * q3 + 3 * q2) * c[1] + (q3 - q2) * m2;
}
// 並び：17-18 腕の内向き,
//       0 前かがみ, 1 ひねり, 2 浮き, 3-4 もも, 5-6 ひざ, 7-8 腕の前後, 9-10 腕の開き, 11-12 ひじ, 13 顔の縦, 14 顔の横, 15 こまり顔, 16 体の横かたむき
function target(f, act, c, t) {
  const P = new Array(19).fill(0), br = Math.sin(t * 2.2 + f.t) * .02;
  if (act === 'run' || act === 'give' || act === 'jog') {
    const e = clamp(c.effort || 0, 0, 1.4), amp = act === 'jog' ? .72 : .86 + e * .22, hill = c.hill || 0;
    P[0] = .13 + e * .1 + hill * .9; P[1] = Math.sin(f.ph * TAU) * -.2 * amp; P[2] = Math.max(0, Math.sin(f.ph * TAU * 2 - .5)) * .065 * amp;
    [0, 1].forEach(i => { const u = f.ph + i * .5; P[3 + i] = curve(KEYS.th, u) * amp + Math.max(0, hill) * .25; P[5 + i] = Math.max(.05, curve(KEYS.kn, u) * (act === 'jog' ? .75 : .92 + e * .1)); const sw = Math.cos((u + .02) * TAU); P[7 + i] = .1 + sw * .85 * amp; P[9 + i] = .2; P[11 + i] = 1.5 - sw * .25; });
    P[13] = -.06; P[14] = c.look || 0; P[15] = c.sad || 0; P[16] = Math.sin(f.ph * TAU) * .03;
    const st = Math.sin(f.ph * TAU);
    if (c.sad > .5) { P[0] += .22 + Math.sin(t * 13) * .08; P[16] = Math.sin(t * 9) * .2; P[9] = P[10] = .6; P[11] = P[12] = .8; }   // まちがえて、よろける
    if (c.tired) { const b = Math.sin(t * 9); P[0] += .2 + b * .07; P[13] = -.3 - b * .1; P[2] *= .4; [7, 8].forEach(i => { P[i] = P[i] * .55 + .1; }); P[11] = P[12] = .95 + b * .1; P[15] = Math.max(P[15], .75); }   // 息があがる：あごが上がり、肩で息をする
    if (c.acc === 'side') { P[0] += .2; P[16] = .24 + st * .05; P[7] = .12; P[9] = .5; P[11] = 1.95; P[17] = 1.25; P[15] = 1; P[13] = .06; }   // 横腹：手で右の横腹をおさえて、体をまげる
    if (c.acc === 'cramp') { P[3] = P[3] * .28 + .08; P[5] = .1; P[2] += Math.max(0, Math.sin(f.ph * TAU + 2)) * .06; P[0] += .26; P[16] = .1 + st * .17; P[7] = -.42; P[9] = .1; P[11] = .25; P[8] *= .6; P[10] = .75; P[15] = 1; P[13] = .16; }   // 足がつる：右足がのびたまま、引きずる
    if (c.acc === 'shoe') { P[16] = st * .15; P[2] += Math.max(0, st) * .05; P[5] += .15; P[9] = P[10] = .6; P[11] = P[12] = .9; P[15] = .85; P[13] = .2; }   // 靴がぬげる：はだしの足をかばって、ひょこひょこ走る
    if (c.acc === 'tasuki') { P[0] += .12; P[7] = -.5; P[11] = 1.9; P[17] = .9; P[13] = .28; P[15] = 1; }   // たすきが落ちた：胸に手をあてて、あわてる
    if (c.trip) { const w = Math.sin(t * 15), q = c.trip; P[0] += (.5 + w * .1) * q; P[16] = Math.sin(t * 8) * .24 * q; P[8] = lerp(P[8], -1.5 + Math.sin(t * 17) * 1.1, q); P[10] = lerp(P[10], 1.15, q); P[12] = lerp(P[12], .3, q); if (act !== 'give') { P[7] = lerp(P[7], -1.5 + Math.cos(t * 17) * 1.1, q); P[9] = lerp(P[9], 1.1, q); P[11] = lerp(P[11], .3, q); } P[15] = Math.max(P[15], q); P[13] = -.15; }   // 転びそうになって、うでをふり回す
    if (c.fast) { P[0] = .4 + hill * .6; P[2] = .07 + Math.sin(t * 31) * .012; P[1] = st * -.34; P[3] = P[3] * 1.35 + .25; P[4] = P[4] * 1.35 + .25; [0, 1].forEach(i => { const sw = Math.cos((f.ph + i * .5 + .02) * TAU); P[7 + i] = -.12 + sw * 1.5; P[9 + i] = .24; P[11 + i] = 1.5 - sw * .45; }); P[13] = -.08; P[15] = 0; }   // スーパーダッシュ：前かがみで、うでを前後に大きくふり、足は目に見えない速さで回る
    if (c.banzai) { const q = c.banzai; [[0, .02], [7, -2.8 + st * .1], [8, -2.8 - st * .1], [9, .42], [10, .42], [11, .1], [12, .1], [13, -.16], [15, 0], [16, st * .04], [17, 0]].forEach(([i, v]) => { P[i] = lerp(P[i], v, q); }); }   // ゴール：両うでを高く上げて、万歳
    if (act === 'give') { const w = c.fumble ? Math.sin(t * 12) : 0; P[7] = -1.8 + w * .32; P[9] = .06 + Math.max(0, Math.cos(t * 9)) * .4 * (c.fumble || 0); P[11] = .15 + Math.abs(w) * .3; P[17] = 0; P[0] += .08; if (c.fumble) P[15] = .8; }   // 右手で、たすきを前へさし出す
    if (act === 'jog' && c.reach) { const w = c.fumble ? Math.sin(t * 13 + 1) : 0; P[7] = 1.05 + w * .35; P[9] = .3 + Math.cos(t * 10) * .22 * (c.fumble || 0); P[11] = .12 + Math.abs(w) * .4; P[14] = -1.05; P[1] = -.42; if (c.fumble) P[15] = .8; }   // うしろへ手をのばしてもらう
    if (c.hold && act !== 'give') { P[11] = 1.35; }
    if (c.carry) { P[7] = P[8] = -1.15; P[9] = P[10] = .1; P[11] = P[12] = .55; P[15] = .5; }   // タオルや水を、両手で前に持って走る
    return P;
  }
  P[9] = P[10] = .2; P[11] = P[12] = .35; P[0] = .03 + br; P[14] = c.look || 0;
  if (act === 'set') { P[0] = .34; P[3] = .55; P[4] = -.32; P[5] = .75; P[6] = .35; P[7] = .75; P[8] = -.75; P[11] = P[12] = 1.35; P[13] = .02; }   // スタートの構え
  if (act === 'wait') { P[0] = .12 + br; P[3] = .28; P[4] = -.12; P[5] = .35; P[6] = .25; P[7] = -.1; P[8] = -.35; P[11] = .9; P[12] = 1.1; }
  if (act === 'call') { const j = Math.abs(Math.sin(t * 6 + f.t)); P[2] = j * .1; P[3] = P[4] = (1 - j) * .3; P[5] = P[6] = (1 - j) * .6; P[8] = -2.7 + Math.sin(t * 12) * .25; P[10] = .35; P[12] = .25; }   // 手をふって呼ぶ
  if (act === 'cheer') { const j = Math.abs(Math.sin(t * 5.4 + f.t)); P[2] = j * .26; P[3] = P[4] = (1 - j) * .35; P[5] = P[6] = (1 - j) * .7; P[7] = P[8] = -2.65 - j * .2; P[9] = P[10] = .45; P[11] = P[12] = .2; }
  if (act === 'knees') { const b = Math.sin(t * 5 + f.t) * .05; P[0] = .85 + b; P[3] = P[4] = .75; P[5] = P[6] = .7; P[7] = P[8] = -.95; P[9] = P[10] = .12; P[11] = P[12] = .25; P[13] = .1; P[15] = .7; }   // 走り終えて、ひざに手をつく
  if (act === 'wear') { const b = Math.sin(t * 11); P[0] = .62 + b * .03; P[3] = 1.5; P[4] = 1.05; P[5] = 1.95; P[6] = 2.1; P[7] = -.75 + b * .12; P[8] = -.95 - b * .12; P[9] = .02; P[10] = -.12; P[11] = .35; P[12] = .45; P[13] = .25; P[15] = .7; }   // しゃがんで靴をはく
  if (act === 'pick') { P[0] = 1.25; P[3] = 1.25; P[4] = .75; P[5] = 1.5; P[6] = 1.6; P[7] = -1.25; P[8] = .35; P[9] = .05; P[10] = .3; P[11] = .05; P[12] = .6; P[13] = .25; P[15] = .7; }   // しゃがんで、右手で落ちたたすきを拾う
  if (act === 'don') { const b = Math.sin(t * 12) * .08; P[0] = .02; P[7] = -2.75 + b; P[8] = -2.6 - b; P[9] = P[10] = .25; P[11] = P[12] = .45; P[13] = -.05; P[15] = .4; }   // 両うでを上げて、たすきを頭からかける
  if (act === 'tape') { P[2] = 0; P[7] = P[8] = -1.28 + br; P[9] = P[10] = -.06; P[11] = P[12] = .1; P[13] = .04; P[14] = c.look || 0; }   // ゴールのテープのはしを、両手で前に持つ
  /* 走り終えたランナーの介抱：sit 座りこんで肩で息をする、drink 水を飲む、fine 元気がもどって、こぶしを上げる、tend しゃがんで背中をさする、offer しゃがんで水をさし出す */
  if (act === 'sit' || act === 'drink' || act === 'fine') {
    const b = Math.sin(t * (act === 'sit' ? 7 : 3)); P[0] = -.1 + b * .04; P[2] = .03; P[3] = 1.42; P[4] = 1.38; P[5] = .5; P[6] = .42; P[7] = P[8] = .7; P[9] = P[10] = .4; P[11] = P[12] = .06; P[13] = -.2 - b * .05; P[15] = act === 'sit' ? .85 : 0;
    if (act === 'drink') { P[7] = -1.85; P[9] = .05; P[11] = 1.05; P[17] = .5; P[13] = -.34 + Math.sin(t * 9) * .02; }
    if (act === 'fine') { const w = Math.sin(t * 10) * .14; P[7] = -2.5 + w; P[8] = -2.5 - w; P[9] = P[10] = .75; P[11] = P[12] = .2; P[13] = -.1; }
  }
  if (act === 'tend' || act === 'offer') { const b = Math.sin(t * 8); P[0] = .3; P[3] = 1.5; P[4] = 1.0; P[5] = 1.95; P[6] = 2.1; P[7] = -1.15 + b * .14; P[8] = -1.0 - b * .14; P[9] = P[10] = .04; P[11] = P[12] = .35; P[13] = .05; P[15] = c.calm ? 0 : .6; if (act === 'offer') { P[7] = -1.45; P[11] = .1; P[8] = -.5; P[12] = .8; } }
  if (act === 'bow') { P[0] = .95; P[7] = P[8] = .1; P[13] = .2; }
  return P;
}
const _m = new THREE.Matrix4(), _a = v3(), _b = v3(), _q = new THREE.Quaternion();
/* 1コマ。act … 動きの名前、c … { v（速さ）, effort（がんばり 0〜1）, hill（坂。上りが +）, look, reach, hold（手に持つたすき 0 右・1 左・null）, sash（体にかけているか）, sad（よろける）, tired（息があがる）, acc（アクシデント）, bare（右足がはだし）, fumble（たすきがもたつく）, trip（転びそうな度合い 0〜1）, fast（スーパーダッシュ）, banzai（万歳の度合い 0〜1） } */
export function pose(f, act, c, t, dt) {
  const moving = act === 'run' || act === 'give' || act === 'jog'; if (moving) f.ph += dt * (c.fast ? 4.2 : clamp(1.35 + (c.v || 0) * .235, 1.2, 3.1));
  const T = target(f, act, c, t), tag = act + (c.reach ? 'r' : '') + (c.acc || '') + (c.tired ? 't' : '') + (c.trip ? 'x' : '') + (c.sad > .5 ? 's' : '') + (c.fast ? 'f' : ''); if (f.act !== tag) { f.off = f.P ? f.P.map((v, i) => v - T[i]) : null; f.act = tag; }
  if (f.off) { const k = Math.exp(-dt * 9); let m = 0; f.off = f.off.map(v => { const q = v * k; m = Math.max(m, Math.abs(q)); return q; }); if (m < .004) f.off = null; }
  f.sadNow = (f.sadNow || 0) + ((T[15]) - (f.sadNow || 0)) * Math.min(1, dt * 7);
  const P = f.off ? T.map((v, i) => v + f.off[i]) : T; f.P = P;
  f.hip.position.set(0, 0, 0); f.hip.rotation.set(P[0] * .35, P[1] * -.5, P[16] * .4); f.torso.rotation.set(P[0] * .65, P[1], P[16] * .6); f.head.rotation.set(-P[0] * .85 + P[13], P[14] - P[1] * .5, -P[16] * .6); browSad(f, clamp(f.sadNow, 0, 1)); if (f.ears) f.ears.forEach((e, i) => { e.rotation.x = -.1 - f.sadNow * .35 + (moving ? Math.sin(f.ph * TAU * 2 + i * .4) * .09 : 0); });   // 走ると耳がゆれ、しょんぼりすると後ろへたれる
  f.hip.updateMatrix(); let low = 1e9;
  f.legs.forEach((l, i) => {
    const th = P[3 + i], kn = Math.max(0, P[5 + i]); l.up.rotation.set(-th, 0, 0); l.low.rotation.set(kn, 0, 0);
    _a.set(l.up.position.x, l.up.position.y - Math.cos(th) * THIGH - Math.cos(th - kn) * SHIN, Math.sin(th) * THIGH + Math.sin(th - kn) * SHIN).applyMatrix4(f.hip.matrix); l.at2 = (l.at2 || v3()).copy(_a);
    const u = f.ph + i * .5, fr = u - Math.floor(u), tilt = kn - th + P[0] * .35, flat = moving ? clamp(Math.min(Math.abs(fr - .02), Math.abs(fr - 1.02)) < .2 ? .12 : 1, 0, 1) : .12; l.pitch = (l.pitch || 0) + (clamp(tilt * .8 * flat, -.3, 1.25) - (l.pitch || 0)) * Math.min(1, dt * 22);
    low = Math.min(low, _a.y);
  });
  const y = ANKLE - low + P[2]; f.hip.position.y = y;
  f.legs.forEach(l => { const r = l.pitch; l.foot.rotation.set(r, l.s * (moving ? .05 : .22), 0); l.foot.position.set(l.at2.x, l.at2.y + y - ANKLE * Math.cos(r) + .015 * Math.sin(r), l.at2.z - ANKLE * Math.sin(r) + .015); });
  f.arms.forEach((a, i) => { a.up.scale.set(1, 1, 1); a.low.scale.y = 1; a.low.position.y = -UP; a.hand.scale.setScalar(HAND); a.up.rotation.set(P[7 + i], -a.s * P[17 + i], a.s * P[9 + i]); a.low.rotation.set(-Math.max(0, P[11 + i]), 0, 0); a.hand.rotation.y = a.s * -1.35; });
  { const off = !!c.bare; if (f.bare.visible !== off) { f.bare.visible = off; f.shoeParts.forEach(o => { o.visible = !off; }); } }
  f.sash.visible = !!c.sash;
  f.held.forEach((h, i) => { h.visible = c.hold === i; if (!h.visible) return; f.root.updateWorldMatrix(true, true); f.arms[i].hand.getWorldPosition(_b); f.root.worldToLocal(_b); h.position.copy(_b); const sw = clamp((c.v || 0) * .13, 0, .85) + Math.sin(t * 11) * .16; h.rotation.set(sw, 0, Math.sin(t * 7.3) * .1); });
}
