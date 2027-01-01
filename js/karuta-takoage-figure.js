/* 百人一首 たこあげの主人公（パンダ・ライオン）。現代の冬服（ダウンジャケット・パーカーのフード・マフラー・ジーンズ・スニーカー・手袋）を着て、たこ糸をあやつる。
   顔と表情は js/karuta-rpg-figure.js の hero() の頭を借りる（そのファイルは変えない）。体・腕・手・糸巻きは、ここで作る。
   座標：前が +z、足もとが y=0。右手は -x 側。左手で糸巻きの持ち手をにぎり、右手で糸をにぎる。
   糸は「糸巻き → 右手のこぶしの中 → たこ」と1本につながる：こぶしの向きを糸の向きに合わせ、糸はこぶしの指の輪の中を通す。
   動き（step の mode）：hold 糸を張って、ときどきクイッと引く・let 糸をくり出す（糸巻きが回る）・haul 大きく何度もたぐる・slack 糸がゆるんであわてる・cheer・sad */
import * as THREE from 'three';
import { hero as headOf, makeMats, pose as facePose } from './karuta-rpg-figure.js?20270101-18';
import { canvasTex, V, clamp, lerp, smooth, TAU } from './karuta-takoage-cast.js?20270101-02';

const THIGH = .215, SHIN = .205, ANKLE = .085, UP = .215, FORE = .205, SHO = [.232, .335], STAND = THIGH + SHIN + ANKLE - .012, GRIP = V(0, -.082, .03);   // GRIP … 手首から見た、こぶしの指の輪の中心
const WEAR = [{ main: '#d8323f', yoke: '#fff3df', hood: '#8d95a3', scarf: ['#ffd35a', '#fff8ea'], glove: '#fff6e4', cuff: '#d8323f', shoe: '#d8323f' }, { main: '#2563c4', yoke: '#ffcf4a', hood: '#e9e4d8', scarf: ['#e6484f', '#fff8ea'], glove: '#fff6e4', cuff: '#2563c4', shoe: '#2563c4' }];
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .8, ...o }), S1 = new THREE.SphereGeometry(1, 20, 14);
const put = (p, g, m, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); p.add(o); return o; }, group = (p, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); if (p) p.add(g); return g; };
const pipe = (pts, r, seg = 14, side = 9) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => V(...q))), seg, r, side, false);

/* 関節で曲がる管（そで・ジーンズ）：rows は [付け根からの長さ, 半径]。joint の前後で、骨0から骨1へ重みを移す */
function limb(rows, joint, blend = .12) {
  const N = 18, P = [], U = [], si = [], sw = [], I = [], end = rows[rows.length - 1][0]; rows.forEach(([y, r]) => { const w = smooth(joint - blend / 2, joint + blend / 2, y); for (let i = 0; i <= N; i++) { const a = i / N * TAU; P.push(Math.sin(a) * r, -y, Math.cos(a) * r); U.push(i / N, 1 - clamp(y / end, 0, 1)); si.push(0, 1, 0, 0); sw.push(1 - w, w, 0, 0); } });
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < N; i++) { const a = r * (N + 1) + i, b = a + N + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(I); g.computeVertexNormals(); return g;
}
function bones(parent, geo, mat, x, y, len) { const up = group(parent, x, y, 0), low = group(up, 0, -len, 0); up.updateWorldMatrix(true, true); const m = new THREE.SkinnedMesh(geo, mat); m.frustumCulled = false; up.add(m); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton([up, low])); return { up, low }; }
const puff = (y, from, step, d) => { const k = ((y - from) / step) % 1; return d * (Math.pow(Math.abs(Math.sin(Math.PI * k)), .55) - 1); };   // ダウンのふくらみ（ぬい目でへこむ）

/* 手袋の手。手首が原点、指先が -y、手のひらが +z。4本の指は x 軸のまわりに輪を作る（輪の中心が GRIP）。th … 親指のある側（x の向き） */
function makeHand(parent, m, th) {
  const h = group(parent, 0, -FORE, 0), fingers = [], glove = std(m.glove, { roughness: .95 }), rib = std(m.cuff, { roughness: .95 }), dot = std('#ff9db4', { roughness: .6 });
  put(h, new THREE.CylinderGeometry(.052, .05, .05, 18), rib, 0, .002, 0); put(h, new THREE.TorusGeometry(.05, .009, 8, 20), rib, 0, -.022, 0).rotation.x = Math.PI / 2;
  put(h, S1, glove, 0, -.062, -.008, .062, .054, .036);
  const { y, z } = GRIP, r = .036; [-.044, -.015, .015, .044].forEach((x, i) => { const g = group(h, x, y - .004, -.012), pts = []; for (let k = 0; k <= 7; k++) { const a = lerp(2.75, 6.35, k / 7); pts.push([0, Math.sin(-a) * r * -1 * (i === 3 || i === 0 ? .92 : 1) + .004, z + .012 + Math.cos(a) * r]); }   // 手の甲 → 前 → 手のひら側へ巻く
    const F = put(g, pipe(pts, .0175), glove); put(g, S1, glove, ...pts[7], .0175); put(g, S1, glove, ...pts[0], .019); F.userData.i = i; fingers.push(g); });
  const T = [[th * .05, -.04, .0], [th * .062, -.052, .034], [th * .046, -.07, .066], [th * .014, -.078, .078]]; put(h, pipe(T, .0195), glove); put(h, S1, glove, ...T[3], .0195); put(h, S1, glove, ...T[0], .022);
  put(h, S1, dot, 0, -.056, -.043, .02, .017, .005); return { h, fingers };
}
/* 糸：点の並びに合わせて、細い管を毎コマ作り直す */
function cord(parent, n, mat) { const S = 5, g = new THREE.BufferGeometry(), I = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * S * 3), 3)); for (let i = 0; i < n - 1; i++) for (let k = 0; k < S; k++) { const a = i * S + k, b = i * S + (k + 1) % S; I.push(a, a + S, b, b, a + S, b + S); } g.setIndex(I); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; parent.add(m); m.n = n; return m; }
const _d = V(), _p = V(), _a = V(), _b = V(), _t = V(), _x = V(), _y = V(), _z = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), DN = V(0, -1, 0);
function layCord(m, pts, r) { const a = m.geometry.attributes.position; for (let i = 0; i < m.n; i++) { _d.copy(pts[Math.min(m.n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize(); _x.set(1, 0, 0); if (Math.abs(_d.x) > .9) _x.set(0, 0, 1); _y.crossVectors(_d, _x).normalize(); _z.crossVectors(_d, _y); for (let k = 0; k < 5; k++) { const w = k / 5 * TAU, c = Math.cos(w) * r, s = Math.sin(w) * r; a.setXYZ(i * 5 + k, pts[i].x + _y.x * c + _z.x * s, pts[i].y + _y.y * c + _z.y * s, pts[i].z + _y.z * c + _z.z * s); } } a.needsUpdate = true; }
function ik(l, a, b, T, pole) {   // 2本の骨で T へとどかせる。とどかないときは、のばさずに向きだけ合わせる
  _d.copy(T).sub(l.up.position); const len = clamp(_d.length(), .08, (a + b) * .998); _d.normalize(); _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize(); const c = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1);
  _a.copy(_d).multiplyScalar(c).addScaledVector(_p, Math.sqrt(1 - c * c)); _b.copy(_d).multiplyScalar(len).addScaledVector(_a, -a).normalize(); l.up.quaternion.setFromUnitVectors(DN, _a); l.low.quaternion.setFromUnitVectors(DN, _b.applyQuaternion(_q.copy(l.up.quaternion).invert()));
}

export function makeFlyer(lion) {
  makeMats(); const m = WEAR[lion ? 1 : 0], face = headOf(lion ? 1 : 0), root = group(null), hip = group(root, 0, STAND, 0), torso = group(hip, 0, 0, 0), f = { root, face, head: face.head, tug: 0, spin: 0, grip: V(), dir: V(0, .8, .6), up: 0 };
  /* 服 */
  const down = std(m.main, { roughness: .5 }), yoke = std(m.yoke, { roughness: .5 }), rib = std(new THREE.Color(m.main).multiplyScalar(.62)), hoodM = std(m.hood, { roughness: .95 });
  const R = y => (y < .0 ? lerp(.236, .262, smooth(-.09, 0, y)) : y < .24 ? .262 : lerp(.262, .13, Math.pow(smooth(.24, .5, y), 1.25))), body = (a, b) => { const q = []; for (let i = 0; i <= 40; i++) { const y = lerp(a, b, i / 40); q.push(new THREE.Vector2(R(y) + puff(y, -.085, .0765, .026), y)); } return new THREE.LatheGeometry(q, 36); };
  put(torso, body(-.085, .221), down).scale.z = .93; put(torso, body(.221, .46), yoke).scale.z = .93; { const h = put(torso, new THREE.TorusGeometry(.226, .022, 10, 36), rib, 0, -.09, 0); h.rotation.x = Math.PI / 2; h.scale.y = .93; }
  { const z = [], y0 = -.085; for (let i = 0; i <= 12; i++) { const y = lerp(y0, .4, i / 12); z.push([0, y, (R(y) + .004) * .93]); } put(torso, pipe(z, .0085, 30, 6), std('#f2f2f2', { metalness: .4, roughness: .35 })); put(torso, S1, std('#c9ccd2', { metalness: .6, roughness: .3 }), 0, .33, z[10][2] + .014, .011, .02, .008); }
  [-1, 1].forEach(s => { const y = .04, k = put(torso, new THREE.CapsuleGeometry(.008, .085, 4, 8), rib, s * .15, y, Math.sqrt(.262 ** 2 - .15 ** 2) * .93 + .004); k.rotation.set(.0, s * .6, s * -.3); });   // ポケット
  { const h = put(torso, new THREE.TorusGeometry(.15, .062, 12, 26, Math.PI * 1.15), hoodM, 0, .44, -.045); h.rotation.set(Math.PI / 2 + .35, 0, Math.PI * .925 + Math.PI / 2 - Math.PI / 2); h.scale.set(1.1, 1, 1); put(torso, S1, hoodM, 0, .36, -.2, .15, .13, .075); }   // 背中にたれたフード
  const knit = canvasTex(256, 32, (g, w, h) => { for (let i = 0; i < 16; i++) { g.fillStyle = m.scarf[i % 4 < 2 ? 0 : 1]; g.fillRect(i * w / 16, 0, w / 16 + 1, h); } g.fillStyle = 'rgba(0,0,0,.09)'; for (let i = 0; i < 64; i++) g.fillRect(i * 4, 0, 1.4, h); }), sm = new THREE.MeshStandardMaterial({ map: knit, roughness: .95 });
  { const s = put(torso, new THREE.TorusGeometry(.17, .055, 12, 36), sm, 0, .43, .01); s.rotation.x = Math.PI / 2 - .12; s.scale.set(1.08, 1.02, .85); f.tail = group(torso, .115, .41, .185); const e = put(f.tail, new THREE.CapsuleGeometry(.05, .15, 6, 14), sm, 0, -.09, .012); e.scale.z = .42; for (let i = 0; i < 5; i++) put(f.tail, new THREE.CylinderGeometry(.006, .004, .04, 5), std(m.scarf[0]), -.034 + i * .017, -.225, .014); }
  const denim = canvasTex(128, 256, (g, w, h) => { g.fillStyle = '#3f618f'; g.fillRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(10,20,50,.09)'; g.fillRect(Math.random() * w, Math.random() * h, 1, 7); } g.fillStyle = 'rgba(190,212,240,.24)'; g.fillRect(w * .42, h * .3, w * .16, h * .4); g.strokeStyle = '#d99a48'; g.setLineDash([5, 3]); [[.25], [.75]].forEach(([x]) => { g.beginPath(); g.moveTo(w * x, 0); g.lineTo(w * x, h); g.stroke(); }); g.fillStyle = '#a9c1de'; g.fillRect(0, h * .9, w, h * .1); }), jeans = new THREE.MeshStandardMaterial({ map: denim, roughness: .9 });
  put(hip, S1, std('#3f618f', { roughness: .9 }), 0, -.02, 0, .222, .13, .2); const L = THIGH + SHIN, leg = limb([[-.06, .05], [-.03, .1], [.03, .118], [.1, .112], [.17, .1], [.2, .096], [.225, .096], [.28, .096], [.34, .095], [.378, .094], [.38, .104], [.424, .105], [.426, .07]], THIGH), white = std('#ffffff', { roughness: .45 }), shoe = std(m.shoe, { roughness: .5 }), sole = std('#f3efe4', { roughness: .7 });
  f.legs = [-1, 1].map(s => { const l = bones(hip, leg, jeans, s * .105, -.02, THIGH), foot = group(root); put(foot, S1, white, 0, .064, .035, .08, .054, .13); put(foot, S1, white, 0, .105, -.022, .068, .056, .074); put(foot, S1, sole, 0, .024, .034, .088, .026, .142); put(foot, S1, sole, 0, .048, .13, .058, .032, .045); [-1, 1].forEach(k => { const b = put(foot, new THREE.CapsuleGeometry(.009, .055, 4, 6), shoe, k * .074, .075, .02); b.rotation.set(.9, 0, 0); }); [0, 1, 2].forEach(i => { put(foot, new THREE.CapsuleGeometry(.0055, .05, 3, 6), shoe, 0, .124 - i * .012, .052 + i * .026).rotation.z = Math.PI / 2; }); return Object.assign(l, { s, foot }); });
  /* 腕と手 */
  const rows = []; rows.push([-.075, .012], [-.06, .06]); for (let i = 0; i <= 44; i++) { const y = lerp(-.04, .372, i / 44); rows.push([y, lerp(.108, .074, smooth(0, .37, y)) * smooth(-.09, -.02, y) + puff(y, -.04, .0687, .02)]); } rows.push([.376, .054], [.41, .05], [.412, .02]); const sleeve = limb(rows, UP, .13);
  f.arms = [-1, 1].map(s => { const a = bones(torso, sleeve, down, s * SHO[0], SHO[1], UP), H = makeHand(a.low, m, s < 0 ? -1 : 1); return Object.assign(a, { s, ...H, at: V(s * .2, .7, .35), q: new THREE.Quaternion(), open: 0 }); });
  if (lion) { put(hip, pipe([[0, -.02, -.2], [0, -.06, -.33], [.05, .04, -.44], [.1, .2, -.45]], .02), std('#f7b23a')); put(hip, S1, std('#b5521c', { roughness: .95 }), .11, .24, -.45, .055, .075, .055); } else put(hip, S1, std('#ffffff', { roughness: .95 }), 0, .0, -.235, .06, .06, .05);
  torso.add(face.head); const HY = face.head.position.y, HZ = face.head.position.z;
  /* 糸巻き：左手の中を持ち手が通り、内がわ（右手の側）で胴が回る */
  const reel = f.reel = group(root), drum = group(reel, 0, 0, 0), wood = std('#c98d4c', { roughness: .55 }), dark = std('#8a5a2c', { roughness: .55 }), str = std('#d9b67a', { roughness: .85 }), ax = (g, r, len, x, mt, seg = 20) => { const o = put(g, new THREE.CylinderGeometry(r, r, len, seg), mt, x, 0, 0); o.rotation.z = Math.PI / 2; return o; };
  ax(reel, .017, .34, .09, dark, 12); ax(reel, .024, .014, .26, dark, 14); ax(drum, .036, .13, -.02, wood); [-.088, .048].forEach(x => { ax(drum, .096, .014, x, wood, 26); ax(drum, .1, .005, x, std(m.main), 26); }); for (let i = 0; i < 7; i++) { const o = put(drum, new THREE.TorusGeometry(.055 + Math.sin(i / 6 * Math.PI) * .009, .0125, 8, 26), str, -.07 + i * .0167, 0, 0); o.rotation.y = Math.PI / 2; } [0, 1, 2, 3].forEach(i => { const a = i / 4 * TAU; put(drum, S1, dark, -.097, Math.cos(a) * .062, Math.sin(a) * .062, .004, .014, .014); }); { const k = put(drum, S1, dark, -.115, .062, 0, .022, .013, .013); k.name = 'crank'; }
  const line = new THREE.MeshBasicMaterial({ color: '#c9a262', toneMapped: false }), slackL = cord(root, 14, line), upL = cord(root, 9, line), P1 = Array.from({ length: 14 }, () => V()), P2 = Array.from({ length: 9 }, () => V()); upL.visible = false; f.near = upL;   // near … アップのときだけ見せる、こぶしから上の糸
  const g = { r: V(-.12, .9, .42), l: V(.2, .62, .34), lean: 0, crouch: .03, slack: 0, open: 0, back: 0 }, w1 = V(), w2 = V(), ex = V(), axis = V(), hq = new THREE.Quaternion(), inv = new THREE.Matrix4(), tq = new THREE.Quaternion();

  /* 手を置く：C こぶしの中心（足もとから見た点）、X・Z 手の x 軸（指の輪の軸）と、手のひらの向き */
  function grab(a, C, X, Zhint) {
    _x.copy(X).normalize(); _z.copy(Zhint).addScaledVector(_x, -Zhint.dot(_x)).normalize(); _y.crossVectors(_z, _x); hq.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); w1.copy(GRIP).applyQuaternion(hq); w1.subVectors(C, w1).applyMatrix4(inv); ik(a, UP, FORE, w1, w2.set(a.s * .75, -.8, -.35));
    tq.copy(hip.quaternion).multiply(torso.quaternion).multiply(a.up.quaternion).multiply(a.low.quaternion).invert(); a.h.quaternion.copy(tq.multiply(hq)); a.fingers.forEach((q, i) => { q.rotation.x = -a.open * (.35 + .08 * i); });
  }
  f.step = (dt, t, o) => {
    const M = o.mode, wind = o.wind || 0, k = (q, s = 12) => 1 - Math.exp(-dt * s); let R3 = [-.19, .93, .38], L3 = [.21, .6, .33], tug = 0, spin = 0, slack = 0, open = 0, lean = -.07 - wind * .12, crouch = .035 + wind * .03, sp = 13;
    if (M === 'hold') { const c = (t * (.44 + wind * .3)) % 1; tug = smooth(0, .11, c) * (1 - smooth(.26, .62, c)); R3 = [lerp(-.19, -.21, tug), lerp(.95, .7, tug), lerp(.38, .32, tug)]; open = smooth(.3, .4, c) * (1 - smooth(.55, .64, c)) * .5; slack = tug; }   // クイッと引いて、ゆっくりもどす
    else if (M === 'let') { spin = 26; R3 = [-.18 + Math.sin(t * 9) * .012, .98 + Math.sin(t * 13) * .018, .39]; open = .85; lean = .03; }
    else if (M === 'haul') { const c = (t * 1.75) % 1; tug = smooth(0, .42, c) * (1 - smooth(.5, .95, c)); R3 = [lerp(-.18, -.23, tug), lerp(.99, .6, tug), lerp(.39, .26, tug)]; open = smooth(.48, .56, c) * (1 - smooth(.86, .96, c)); spin = -15 * (1 - tug); slack = tug * 1.1; lean = -.13 - tug * .16; crouch = .075 + tug * .035; sp = 24; }   // 大きくたぐる
    else if (M === 'slack') { slack = 1; R3 = [-.13 + Math.sin(t * 7) * .05, .84 + Math.sin(t * 9) * .04, .36]; spin = -20; lean = -.02; crouch = .05; }
    else if (M === 'cheer') { const j = Math.abs(Math.sin(t * 5.5)); R3 = [-.4, 1.12 + j * .08, .12]; L3 = [.36, .92 + j * .08, .2]; lean = -.05; crouch = .02; }
    else if (M === 'sad') { R3 = [-.17, .62, .3]; L3 = [.19, .55, .32]; lean = .13; crouch = .05; slack = .5; }
    g.r.lerp(_t.set(...R3), k(0, sp)); g.l.lerp(_t.set(...L3), k(0, 10)); g.lean += (lean - g.lean) * k(0, 9); g.crouch += (crouch - g.crouch) * k(0, 10); g.slack += (slack - g.slack) * k(0, 16); g.open += (open - g.open) * k(0, 16); f.tug += (tug - f.tug) * k(0, 18); f.spin += (spin - f.spin) * k(0, 8); drum.rotation.x += f.spin * dt;
    const br = Math.sin(t * 2) * .006, sway = Math.sin(t * 1.4) * .012 + Math.sin(t * 5) * .014 * wind; hip.position.set(sway, STAND - g.crouch + br, -g.crouch * .6 - f.tug * .02); hip.rotation.set(g.lean * .35, 0, 0); torso.rotation.set(g.lean * .65, -f.tug * .1, sway * .8);
    facePose(face, 'idle', o.mood || 'happy', t, dt, {}); f.head.position.set(0, HY, HZ); f.head.rotation.set(M === 'sad' ? .3 : (o.look ?? -.3) - g.lean * .8, M === 'sad' ? 0 : Math.sin(t * .9) * .05, 0); f.tail.rotation.set(.05 + Math.sin(t * 3) * .05, 0, .1 + Math.sin(t * 2.3) * (.06 + wind * .3) + wind * .25);
    hip.updateMatrix(); torso.updateMatrix(); inv.copy(hip.matrix).invert(); f.legs.forEach((l, i) => { const st = M === 'haul' ? Math.max(0, Math.sin(t * 11 + i * Math.PI)) * .035 : 0; l.foot.position.set(l.s * (.125 + g.crouch * .4), st, l.s < 0 ? -.085 : .075); l.foot.rotation.set(0, l.s * .3, 0); _t.set(l.foot.position.x, st + ANKLE, l.foot.position.z - .012).applyMatrix4(inv); ik(l, THIGH, SHIN, _t, w2.set(l.s * .3, .3, 1)); });
    inv.premultiply(_m.copy(torso.matrix).invert());
    // 左手と糸巻き
    const lt = f.spin * .0012 * Math.sin(t * 31); w1.set(1, .1 + lt, -.16).normalize(); grab(f.arms[1], g.l, _t.copy(w1).negate(), _p.set(0, -1, .25).clone()); reel.quaternion.setFromUnitVectors(_t.set(1, 0, 0), w1); reel.position.copy(g.l).addScaledVector(w1, -.185);
    // 右手：こぶしの輪の向き＝糸の向き
    ex.set(-.02 + Math.sin(drum.rotation.x * .11) * .042, .03, .056).applyQuaternion(reel.quaternion).add(reel.position); if (o.dir) f.dir.lerp(o.dir, k(0, 8)).normalize(); axis.copy(g.r).sub(ex).normalize().multiplyScalar(.35).addScaledVector(f.dir, .65).normalize(); const a = f.arms[0]; a.open = g.open; grab(a, g.r, _t.copy(axis).negate(), V(1, 0, -.15));
    a.h.updateWorldMatrix(true, false); f.grip.copy(GRIP); a.h.localToWorld(f.grip); root.worldToLocal(f.grip);   // 実際のこぶしの中心（とどかないときも、糸は手からはなれない）
    const C = f.grip, trem = Math.sin(t * 47) * .0016 * (1 - g.slack); for (let i = 0; i < 12; i++) { const u = i / 11; P1[i].copy(ex).lerp(w2.copy(C).addScaledVector(axis, -.055), u); const h = Math.sin(u * Math.PI); P1[i].y -= h * g.slack * .2; P1[i].z += h * g.slack * .05; P1[i].x += h * trem; } P1[12].copy(C); P1[13].copy(C).addScaledVector(axis, .055); layCord(slackL, P1, .0052);
    f.out = f.out || V(); f.out.copy(P1[13]); root.updateMatrixWorld(true); f.outWorld = root.localToWorld((f.outWorld || V()).copy(f.out));
    for (let i = 0; i < 9; i++) { const u = i / 8; P2[i].copy(P1[13]).addScaledVector(axis, u * .25).addScaledVector(f.dir, u * u * 7); P2[i].x += Math.sin(t * 40) * .003 * Math.sin(u * Math.PI); } layCord(upL, P2, .0052);
  };
  return f;
}
