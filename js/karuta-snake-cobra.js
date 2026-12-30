/* 百人一首 蛇使いゲームのコブラ。体は、背骨の点（カゴの底 0 → 首 N）を毎コマ計算して作る1本の管。首のうしろは、ひらべったく広がる（フード）。
   ダンスは DANCE の関数で、拍 b（1 で1拍）から背骨の形・顔の向き・フードの広がりを決める。だから曲とぴったりそろう。ダンスが変わるときは、前の形と新しい形をまぜてつなぐ。
   座標：カゴの底のまん中が原点、上が +y、カメラのほうが +z。 */
import * as THREE from 'three';
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }, bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
const N = 78, M = 22, R = .125, sin = Math.sin, cos = Math.cos, PI = Math.PI;

/* 背骨を角度から作る：az … 横へのかたむき、ax … 前後のかたむき（s は 0〜1）。len … 長さ */
function chain(out, len, az, ax, x0 = 0, y0 = .06, z0 = 0) { let x = x0, y = y0, z = z0; const d = len / N; for (let i = 0; i <= N; i++) { out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z; const s = i / N, a = az(s), b = ax(s); x += sin(a) * cos(b) * d; y += cos(a) * cos(b) * d; z += sin(b) * d; } }
function through(out, pts, closedTail = 0) { const c = new THREE.CatmullRomCurve3(pts.map(p => v3(...p)), false, 'centripetal'), p = v3(); for (let i = 0; i <= N; i++) { c.getPointAt(i / N, p); p.toArray(out, i * 3); } }
const rest = s => -.42 * bump(s, .42, .2) + .3 * sm(.72, 1, s);   // コブラらしい、胸をはった形

/* o … { rise 首の高さ, hood, head [うなずき, 横向き, かしげ], yaw 体の向き（s の関数）, tail しっぽの細さ, y ジャンプ, eye 'open'|'happy'|'shock'|'calm' } を書く。g … のり（0〜1。きげん） */
export const DANCE = {
  idle(b, out, o, g) { const a = .16 + g * .3; chain(out, 1.62 + sin(PI * b) * .03, s => a * sin(PI * b / 2 * (g > .75 ? 2 : 1) - 2.6 * s) * sm(.05, .4, s), s => rest(s) + .06 * sin(PI * b - 2 * s)); o.hood = .72 + g * .2; o.head = [.03 * sin(PI * b), .12 * sin(PI * b / 2), -.1 * sin(PI * b / 2 - 1.2)]; },
  kune(b, out, o) { chain(out, 1.92, s => .92 * sin(PI * b - 6 * s) * sm(0, .3, s) * (1 - .45 * s), s => rest(s) * .6 + .12 * sin(TAU * b)); o.head = [.05 * sin(TAU * b), 0, -.3 * sin(PI * b - 5)]; o.eye = 'happy'; },
  kubi(b, out, o) { const q = sin(PI * b), w = Math.sign(q) * Math.abs(q) ** .45; chain(out, 1.72, s => 1.1 * w * (bump(s, .28, .13) - bump(s, .58, .12) * .8), s => rest(s) * .7); o.hood = 1; o.head = [-.02, w * .1, w * .34]; },
  nobi(b, out, o) { const u = .5 - .5 * cos(PI * b); chain(out, lerp(.98, 2.5, u ** .8), s => (1 - u) * .55 * sin(9 * s + PI * b) + u * .1 * sin(TAU * b - 3 * s), s => rest(s) * (1 - u * .8)); o.hood = lerp(1.15, .55, u); o.head = [lerp(.12, -.3, u), 0, .12 * sin(PI * b / 2)]; o.eye = u > .6 ? 'happy' : 'open'; o.thin = lerp(1.14, .86, u); },
  guru(b, out, o) { const w = PI * b, k = sm(0, .7, b); chain(out, 1.75, s => .5 * k * cos(w - 3.4 * s) * sm(0, .3, s), s => .5 * k * sin(w - 3.4 * s) * sm(0, .3, s)); o.yaw = s => w * sm(0, .25, s); o.head = [0, 0, .16 * sin(w)]; o.eye = 'happy'; o.free = 1; },
  haya(b, out, o) { chain(out, 1.8 + .06 * sin(4 * PI * b), s => .62 * sin(4 * PI * b - 8 * s) * sm(0, .25, s), s => rest(s) * .6 + .16 * sin(TAU * b)); o.head = [.1 * sin(4 * PI * b), .25 * sin(PI * b), .2 * sin(4 * PI * b - 1)]; o.eye = 'happy'; o.hood = 1.05; },
  heart(b, out, o) { const p = 1 + .05 * sin(TAU * b), t = .13 * sin(PI * b); through(out, [[0, .06, 0], [0, .42, 0], [.2, .74, 0], [.6, 1.16, .02], [.74, 1.58, .04], [.5, 1.88, .05], [.14, 1.76, .06], [0, 1.5, .1], [-.14, 1.76, .16], [-.5, 1.88, .2], [-.76, 1.6, .24], [-.64, 1.22, .28], [-.34, .92, .32], [-.12, .82, .36]].map(([x, y, z], i) => [x * p + t * (y - .4) * .5, .42 + (y - .42) * (i > 1 ? p : 1), z])); o.hood = .5; o.head = [-.06, 0, .3 + .12 * sin(PI * b)]; o.eye = 'happy'; o.thin = .84; o.free = 1; },
  jump(b, out, o) {   // しゃがむ → 回りながら飛び上がる → カゴにもどる（4拍で1回）
    const c = b % 4, up = clamp((c - .9) / 2.2, 0, 1), y = 4 * up * (1 - up) * 1.25, air = sm(.02, .16, up) * (1 - sm(.84, .98, up)), low = 1 - sm(0, .8, c) * (1 - sm(.8, 1.05, c)), w = TAU * 2 * up, land = c > 3.1 ? sin((c - 3.1) * 7) * .2 * (1 - (c - 3.1)) : 0;
    chain(out, lerp(lerp(.9, 1.75, low), 1.5, air) + land, s => lerp(.12 * sin(TAU * b - 4 * s), 1.02 * cos(w - 9 * s) * (1 - sm(.6, .95, s)), air), s => lerp(rest(s), 1.02 * sin(w - 9 * s) * (1 - sm(.6, .95, s)), air), 0, .06 + y); o.yaw = () => w; o.tail = air; o.hood = lerp(.9, 1.15, air); o.eye = air > .5 ? 'happy' : 'open'; o.head = [lerp(.2, -.12, low), 0, 0]; o.free = 1; },
  eight(b, out, o) { const w = PI * b; chain(out, 1.95, s => .85 * sin(w - 2.4 * s) * sm(.1, .6, s), s => rest(s) * .5 + .5 * sin(2 * w - 4.8 * s) * sm(.1, .6, s)); o.head = [-.1 * sin(2 * w - 4.8), .3 * sin(w - 2.4), -.25 * sin(w - 2.4)]; o.eye = 'happy'; o.hood = 1; },
  legend(b, out, o, g) { const k = Math.floor(b / 4) % 3; DANCE[['guru', 'heart', 'jump'][k]](b % 4 + (k === 0 ? 0 : 0), out, o, g); },
  /* ここから、まちがえたとき */
  shock(b, out, o) { const j = Math.exp(-b * 3); chain(out, 1.95 - .35 * sm(.2, 1, b), s => .1 * sin(60 * b) * j, s => -.5 * bump(s, .6, .3)); o.hood = 1.35; o.eye = 'shock'; o.head = [-.18, 0, 0]; },
  tilt(b, out, o) { const w = sin(PI * b / 2); chain(out, 1.35, s => .22 * bump(s, .8, .2) * w, rest); o.hood = .5; o.head = [.05, .15 * w, .52 * w]; o.eye = 'calm'; },
  hide(b, out, o, g) { const u = sm(.1, .7, b), peek = sm(2.2, 3.2, b) * (.5 + .5 * sin(b * 1.1)) * (g > .3 ? 1 : .5); chain(out, lerp(1.3, .33, u) + peek * .26, () => 0, () => 0, 0, .06, -.15 * u); o.hood = lerp(.9, .12, u); o.eye = b < .5 ? 'shock' : 'calm'; o.head = [0, u * .4 * sin(b * .9), 0]; },
  /* ここから、ハプニング */
  sneeze(b, out, o) { const w = sm(0, 1.45, b), go = sm(1.55, 1.72, b), back = sm(2.1, 3.2, b), k = go * (1 - back), up = w * (1 - go); chain(out, 1.62, s => .1 * sin(26 * b) * up * sm(.4, 1, s), s => rest(s) * (1 - k) - .75 * up * bump(s, .62, .3) + 1.25 * k * sm(.2, .9, s)); o.hood = .7 + .5 * up; o.head = [-.35 * up + .35 * k, 0, 0]; o.eye = b < 1.55 && b > .5 ? 'calm' : k > .3 ? 'shock' : 'open'; },
  grab(b, out, o) { const u = sm(0, .7, b) * (1 - sm(.8, 1.4, b)); chain(out, 1.7 + u * .25, s => -.85 * u * bump(s, .6, .35) + .12 * sin(PI * b) * (1 - u), s => rest(s) * (1 - u * .6) - .2 * u); o.head = [0, -.35 * u, .22 * sin(PI * b) * (1 - u)]; o.eye = b > .8 ? 'happy' : 'open'; },
  knot(b, out, o) { const w = sin(PI * b) * .06, K = Array.from({ length: 19 }, (_, i) => { const t = PI + .42 + i / 18 * (TAU - .84); return [(sin(t) + 2 * sin(2 * t)) * .17, .98 + (cos(t) - 2 * cos(2 * t)) * .15, -sin(3 * t) * .13]; }); through(out, [[0, .06, 0], ...K, [.05, .62, -.3], [.02, 1.15, -.34], [0, 1.5, -.14], [0, 1.66, .06]].map(([x, y, z]) => [x + w * y, y + Math.abs(w) * .4, z])); o.thin = .74; o.hood = .3; o.free = 1; o.eye = b < 1 ? 'shock' : 'calm'; o.head = [.05, .3 * sin(TAU * b / 2), .3 * sin(PI * b)]; },
  gone(b, out, o) { chain(out, .16, () => 0, () => 0); o.hood = 0; },   // 始まる前：カゴの中
};

function skinTex() {
  const c = document.createElement('canvas'), W = c.width = 512, H = c.height = 2048, g = c.getContext('2d');
  const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, '#12c29a'); q.addColorStop(.6, '#14bd97'); q.addColorStop(1, '#0fb093'); g.fillStyle = q; g.fillRect(0, 0, W, H);
  // 背中（左右の端が、うしろのまん中）：金のひし形
  for (let i = 0; i < 24; i++) { const y = H - (i + .5) * H / 24; [0, W].forEach(x => { [['#ffd35c', 62, 40], ['#0a6f64', 42, 26], ['#ff7f6a', 18, 11]].forEach(([col, a, b]) => { g.fillStyle = col; g.beginPath(); g.moveTo(x - a, y); g.lineTo(x, y - b); g.lineTo(x + a, y); g.lineTo(x, y + b); g.fill(); }); }); [.17, .83].forEach(k => { g.fillStyle = '#5fdcb4'; g.beginPath(); g.ellipse(W * k, y + H / 48, 9, 7, 0, 0, TAU); g.fill(); }); }
  // おなか：クリーム色に、横のすじ
  [.27, .73].forEach(k => { for (let i = 0; i < 24; i++) { const y = H - (i + .02) * H / 24; [['#ffd35c', 25, 30], ['#0a7d6c', 15, 18], ['#ff7f6a', 7, 8]].forEach(([col, a, b]) => { g.fillStyle = col; g.beginPath(); g.moveTo(W * k - a, y); g.lineTo(W * k, y - b); g.lineTo(W * k + a, y); g.lineTo(W * k, y + b); g.fill(); }); } });
  const L = W * .375, D = W * .625; g.fillStyle = '#ffcf5a'; g.fillRect(L - 7, 0, D - L + 14, H); const e = g.createLinearGradient(L, 0, D, 0); e.addColorStop(0, '#ffe9b0'); e.addColorStop(.5, '#fff8dd'); e.addColorStop(1, '#ffe9b0'); g.fillStyle = e; g.fillRect(L, 0, D - L, H); g.strokeStyle = 'rgba(214,150,60,.5)'; g.lineWidth = 5; for (let y = 10; y < H; y += 34) { g.beginPath(); g.moveTo(L, y); g.quadraticCurveTo(W / 2, y + 13, D, y); g.stroke(); }
  // フードの内側：桃色のもよう
  [[.115, 1], [.165, .8]].forEach(([k, a]) => { g.strokeStyle = `rgba(240,90,110,${a})`; g.lineWidth = 17; g.lineCap = 'round'; g.beginPath(); g.moveTo(L + 16, H * k); g.quadraticCurveTo(W / 2, H * k + 34, D - 16, H * k); g.stroke(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
let SKIN = null, MAT = null, U = null;
function mats() {
  if (MAT) return MAT; SKIN = new THREE.MeshPhysicalMaterial({ map: skinTex(), roughness: .36, clearcoat: .75, clearcoatRoughness: .25, sheen: .3, sheenColor: 0x9fffd8 }); U = new THREE.SphereGeometry(1, 28, 20); const gloss = (color, r = .12) => new THREE.MeshPhysicalMaterial({ color, roughness: r, clearcoat: 1, clearcoatRoughness: .06 }), flat = color => new THREE.MeshBasicMaterial({ color });
  return (MAT = { green: new THREE.MeshPhysicalMaterial({ color: 0x10b48f, roughness: .36, clearcoat: .75, clearcoatRoughness: .25, sheen: .3, sheenColor: 0x9fffd8 }), cream: new THREE.MeshPhysicalMaterial({ color: 0xfff0c4, roughness: .45, clearcoat: .5 }), white: gloss(0xffffff), iris: gloss(0xffa21a), pupil: gloss(0x1a0d1f, .08), shine: flat(0xffffff), line: new THREE.MeshStandardMaterial({ color: 0x3b1a2a, roughness: .5 }), mouth: new THREE.MeshStandardMaterial({ color: 0x8e1f38, roughness: .5, side: THREE.DoubleSide }), tongue: new THREE.MeshPhysicalMaterial({ color: 0xff4d6d, roughness: .35, clearcoat: .6 }), cheek: new THREE.MeshStandardMaterial({ color: 0xff7f96, roughness: .9, transparent: true, opacity: .7, depthWrite: false }), gold: new THREE.MeshPhysicalMaterial({ color: 0xffc83d, roughness: .22, metalness: .75, clearcoat: .6 }), ruby: gloss(0xe0224f) });
}
function makeHead() {
  const m = mats(), root = new THREE.Group(), add = (p, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = !mat.isMeshBasicMaterial && !mat.transparent; p.add(o); return o; };
  add(root, U, m.green, 0, .075, .03, .262, .232, .26); add(root, U, m.green, 0, -.005, .17, .185, .115, .2); add(root, U, m.cream, 0, -.055, .15, .172, .088, .185);   // 頭・鼻先・あご
  [-1, 1].forEach(s => { add(root, U, m.line, s * .042, .045, .357, .011, .014, .008); add(root, U, m.cheek, s * .185, .012, .24, .05, .034, .024).rotation.y = s * .75; });
  const eyes = [-1, 1].map(s => { const g = new THREE.Group(); g.position.set(s * .118, .148, .213); g.rotation.set(-.1, s * .26, 0); root.add(g); const open = new THREE.Group(), ball = new THREE.Group(); g.add(open); add(open, U, m.white, 0, 0, 0, .104, .116, .07); open.add(ball); add(ball, U, m.iris, 0, 0, .034, .07, .08, .045); const pu = add(ball, U, m.pupil, 0, 0, .053, .046, .06, .034); add(ball, U, m.shine, .024, .034, .08, .02, .023, .008); add(ball, U, m.shine, -.02, -.026, .083, .01, .01, .005);
    const lid = add(g, new THREE.SphereGeometry(1, 22, 10, 0, TAU, 0, PI / 2), m.green, 0, 0, 0, .112, .124, .082), shut = new THREE.Group(); g.add(shut); add(shut, U, m.green, 0, 0, 0, .108, .118, .072); const arc = add(shut, new THREE.TorusGeometry(.062, .0145, 8, 20, PI * .84), m.line, 0, -.026, .066); arc.rotation.z = PI * .08; return { s, g, open, ball, pu, lid, arc, shut }; });
  const mouth = new THREE.Group(); mouth.position.set(0, -.01, .352); root.add(mouth); const sp = new THREE.CatmullRomCurve3([[-.142, .03, -.095], [-.105, -.012, -.042], [-.05, -.028, .002], [0, -.031, .012], [.05, -.028, .002], [.105, -.012, -.042], [.142, .03, -.095]].map(p => v3(...p))), smile = add(mouth, new THREE.TubeGeometry(sp, 40, .0085, 8), m.line); const openM = add(mouth, U, m.mouth, 0, -.05, -.012, .05, .038, .03), tongue = new THREE.Group(); tongue.position.set(0, -.035, -.0); mouth.add(tongue);
  const tg = new THREE.Shape(); tg.moveTo(-.012, 0); tg.lineTo(-.012, .12); tg.lineTo(-.036, .178); tg.lineTo(-.02, .178); tg.lineTo(0, .142); tg.lineTo(.02, .178); tg.lineTo(.036, .178); tg.lineTo(.012, .12); tg.lineTo(.012, 0); const tm = add(tongue, new THREE.ExtrudeGeometry(tg, { depth: .008, bevelEnabled: false }), m.tongue); tm.rotation.x = PI / 2 + .25;
  // 頭の飾り：金の輪と赤い宝石
  const band = add(root, new THREE.TorusGeometry(.2, .017, 8, 40), m.gold, 0, .228, -.005); band.rotation.x = PI / 2 - .2; band.scale.set(.96, .96, 1); add(root, U, m.gold, 0, .268, .186, .042, .05, .02); add(root, U, m.ruby, 0, .268, .2, .027, .034, .018);
  return { root, eyes, smile, openM, tongue };
}
/* 金の蛇：もようはそのまま、色だけ金にする */
let GOLD = null; function goldMats() { if (GOLD) return GOLD; const s = SKIN.map.image, c = document.createElement('canvas'); c.width = s.width / 2; c.height = s.height / 2; const g = c.getContext('2d'); g.drawImage(s, 0, 0, c.width, c.height); g.globalCompositeOperation = 'color'; g.fillStyle = '#ffbe2e'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'screen'; g.fillStyle = 'rgba(255,170,20,.45)'; g.fillRect(0, 0, c.width, c.height); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const k = { roughness: .2, metalness: .45, clearcoat: 1, clearcoatRoughness: .1, envMapIntensity: 1.1, emissive: 0x7a4300, emissiveIntensity: .35 }; return (GOLD = { skin: new THREE.MeshPhysicalMaterial({ map: t, ...k }), head: new THREE.MeshPhysicalMaterial({ color: 0xffbe2e, ...k }) }); }
export function makeCobra() {
  const m = mats(), root = new THREE.Group(), g = new THREE.BufferGeometry(), nV = (N + 1) * (M + 1), pos = new Float32Array(nV * 3), nor = new Float32Array(nV * 3), uv = new Float32Array(nV * 2), idx = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const k = i * (M + 1) + j; uv[k * 2] = j / M; uv[k * 2 + 1] = i / N; if (i < N && j < M) idx.push(k, k + M + 1, k + 1, k + 1, k + M + 1, k + M + 2); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); const body = new THREE.Mesh(g, SKIN); body.castShadow = true; body.receiveShadow = true; body.frustumCulled = false; const H = makeHead(); root.add(body, H.root);
  const cur = new Float32Array((N + 1) * 3), old = new Float32Array((N + 1) * 3), tmp = new Float32Array((N + 1) * 3), T = v3(), F = v3(), X = v3(), Z = v3(), c = v3(), Y = v3(0, 1, 0), mt = new THREE.Matrix4(), q = new THREE.Quaternion(), qh = new THREE.Quaternion(), e = new THREE.Euler();
  const S = { act: 'gone', from: 0, prev: null, mix: 1, g: .5, hood: 0, thin: 1, tail: 0, yaw: 0, head: [0, 0, 0], free: 0, blink: 2, eye: 'calm', open: 0, tongue: 0, look: [0, 0], y: 0 };
  const base = () => ({ hood: .9, head: [0, 0, 0], yaw: null, tail: 0, thin: 1, eye: 'open', free: 0 });
  function act(name, b, mix = .3) { old.set(cur); S.prev = true; S.mix = 0; S.mixT = mix; S.act = name; S.from = b; }
  /* b … いまの拍、dt … 秒、look … 顔を向ける向き [横, 縦] */
  function step(b, dt, t) {
    const o = base(); DANCE[S.act](Math.max(0, b - S.from), tmp, o, S.g); S.mix = Math.min(1, S.mix + dt / (S.mixT || .3)); const k = S.mix * S.mix * (3 - 2 * S.mix); for (let i = 0; i < cur.length; i++) cur[i] = k < 1 ? old[i] + (tmp[i] - old[i]) * k : tmp[i];
    const a = 1 - Math.exp(-dt * 16); S.hood += (o.hood - S.hood) * a; S.thin += (o.thin - S.thin) * a; S.tail += (o.tail - S.tail) * (1 - Math.exp(-dt * 30)); for (let i = 0; i < 3; i++) S.head[i] += (o.head[i] - S.head[i]) * (1 - Math.exp(-dt * 22));
    { let y = o.yaw ? o.yaw(1) : 0; const now = S.yaw; if (!o.yaw) y = Math.round(now / TAU) * TAU; S.yaw = o.yaw ? now + (y - now) * (k < 1 ? k : 1) : now + (y - now) * (1 - Math.exp(-dt * 7)); }
    // 管を作る
    for (let i = 0; i <= N; i++) {
      const s = i / N, p = Math.max(0, i - 1) * 3, n = Math.min(N, i + 1) * 3; T.set(cur[n] - cur[p], cur[n + 1] - cur[p + 1], cur[n + 2] - cur[p + 2]).normalize(); c.fromArray(cur, i * 3); const w = S.yaw * sm(0, .3, s); F.set(sin(w), 0, cos(w)); if (Math.abs(T.dot(F)) > .97) F.y += .3; { const a = Math.max(0, i - 7) * 3, d = Math.min(N, i + 7) * 3; X.set(cur[d] - cur[a], cur[d + 1] - cur[a + 1], cur[d + 2] - cur[a + 2]).normalize().lerp(T, 1 - .8 * bump(s, .82, .2)).cross(F).normalize(); }   // フードは、向きをなだらかにして、ふちがとがらないようにする
       Z.crossVectors(X, T);
      const hd = bump(s, .82, .115) * S.hood, r = R * S.thin * lerp(1.12, .8, s) * lerp(1, sm(-.02, .4, s) * (1 - .0 * s), S.tail) * (1 - .25 * bump(s, 1, .05)), rx = r + hd * .285, rz = r * (1 - .42 * Math.min(1, hd));
      for (let j = 0; j <= M; j++) { const u = (j / M - .5) * TAU, cx = -sin(u), cz = cos(u), v = (i * (M + 1) + j) * 3, bx = cx * rx, bz = cz * rz + hd * .07 * cx * cx; pos[v] = c.x + X.x * bx + Z.x * bz; pos[v + 1] = c.y + X.y * bx + Z.y * bz; pos[v + 2] = c.z + X.z * bx + Z.z * bz; const nx = cx / rx, nz = cz / rz, l = Math.hypot(nx, nz) || 1; nor[v] = (X.x * nx + Z.x * nz) / l; nor[v + 1] = (X.y * nx + Z.y * nz) / l; nor[v + 2] = (X.z * nx + Z.z * nz) / l; }
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
    // 頭：首の向きに少しだけついていき、顔はなるべく前を見る
    c.fromArray(cur, N * 3); mt.makeBasis(X, T, Z); q.setFromRotationMatrix(mt); qh.setFromAxisAngle(Y, S.yaw); q.slerp(qh, o.free ? .92 : .72); e.set(S.head[0] - S.look[1], S.head[1] + S.look[0], S.head[2], 'YXZ'); q.multiply(qh.setFromEuler(e)); H.root.quaternion.copy(q); H.root.position.copy(c).add(X.set(0, .045, .02).applyQuaternion(q)); H.root.scale.setScalar(1.12);
    // 表情
    S.eye = o.eye; const happy = o.eye === 'happy', shock = o.eye === 'shock'; S.blink -= dt; if (S.blink < -.13) S.blink = 1.6 + Math.random() * 3.2; const shut = S.blink < 0 ? 1 : 0, lid = o.eye === 'calm' ? .42 : happy || shock ? 0 : .16; H.eyes.forEach(q => { q.open.visible = !happy && !shut; q.shut.visible = happy || !!shut; q.arc.rotation.z = shut && !happy ? PI * 1.08 : PI * .08; q.arc.position.y = shut && !happy ? .03 : -.026; q.lid.visible = !happy && !shut; q.lid.rotation.x = lerp(-1.45, .2, lid); q.pu.scale.set(shock ? .02 : .046, shock ? .026 : .06, .034); const z = shock ? 1.2 : 1; q.open.scale.setScalar(z); q.ball.position.set(clamp(S.look[0], -.5, .5) * .05, clamp(S.look[1], -.5, .5) * .05, 0); });
    const op = shock ? 1 : happy ? .8 : 0; S.open += (op - S.open) * Math.min(1, dt * 14); H.openM.visible = S.open > .05; H.openM.scale.set(.05 * (shock ? .8 : 1.15), .046 * S.open, .03); H.smile.visible = !shock; const tg = !shock && S.act !== 'hide' && (t % 2.9) < .5 ? sin((t % 2.9) / .5 * PI) : 0; H.tongue.visible = tg > .02; H.tongue.scale.set(1, 1, 1); H.tongue.children[0].scale.set(1, tg * (1 + .1 * sin(t * 50)), 1);
  }
  function gold(on) { const G = goldMats(); body.material = on ? G.skin : SKIN; H.root.traverse(o => { if (o.material === m.green || o.material === G.head) o.material = on ? G.head : m.green; }); }
  return { root, S, act, step, gold, head: H.root, top: out => out.set(0, .42, 0).applyMatrix4(H.root.matrixWorld), body };
}
