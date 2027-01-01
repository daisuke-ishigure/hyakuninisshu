/* 百人一首 人物相関図バトル（hyakunin-soukanzu.html）の画面。関係のある2人をそろえる、かるた麻雀風の3Dゲーム。
   3Dの卓・牌・虫眼鏡・手牌・画面の割りつけは、かるた麻雀（js/uta-mahjong.js）から写して作ったもの（あちらのファイルは変えていない）。
   ルールは js/soukanzu-core.js、相手の考え方は js/soukanzu-cpu.js、関係と点は js/soukanzu-data.js、名札の動物（名前とアイコン）は js/soukanzu-animals.js、オンラインは js/soukanzu-net.js（合言葉を使うときだけ読む）。
   席（seat）0〜3 と、画面の場所（side）0 手前・1 右・2 向かい・3 左 は別。オンラインでは、自分の席がいつも手前に来る */
import * as THREE from 'three';
import { KINDS, KEYS, HAND, WIN_KINDS, WIN_BONUS, QUICK_BONUS, JOIN_BONUS, SET_BONUS, SET_MAX, PERSON, ALL, linkOf } from './soukanzu-data.js?20270101-15';
import { makeQuiz, askText, chances, WHERE } from './soukanzu-quiz.js?20270101-15';
import * as C from './soukanzu-core.js?20270101-15';
import * as CPU from './soukanzu-cpu.js?20270101-15';
import { practiceSession, STEPS, LEARNED, BEFORE } from './soukanzu-practice.js?20270101-15';
import { ANIMALS } from './soukanzu-animals.js?20270101-15';
import { portrait } from './soukanzu-portraits.js?20270101-15';
import { ruby } from './soukanzu-ruby.js?20270101-15';
import { play, soundOn, setSound, setSoundSpeed, hushSound, tileAudio, sndClack, sndSlide, sndDraw } from './soukanzu-sound.js?20261224-20';
import { stopFx, sakura, fireworks, bolt, quickFx } from './soukanzu-fx.js?20270101-15';
import { gameViewport } from './game-viewport.js?20261226-03';
import { EN, L10 } from './soukanzu-en.js?20270101-15';

const $ = id => document.getElementById(id);
const CLAIM_MS = { easy: 2600, normal: 2000, hard: 1400 };   // 早取りを待つ時間（ヒント「あり」で、関係のある人を持っているときは2倍）
const THEME = { spring: 0xb5374a, summer: 0x24506b, autumn: 0x9c3a1c, winter: 0x3d5a80 };
const pts = n => L10(`${n}点`, `${n} pt${n === 1 ? '' : 's'}`), nm = n => PERSON[n].name, reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ===== 設定と記録（この端末のブラウザだけ） =====
const opt = { level: 'easy', hint: 'half', sound: 'on', animal: 'panda', speed: 1, deck: 1, found: [], miss: [], best: 0 };   // hint … full（答えの種類も出す）・half（光るだけ）・off、miss … ふり返りでまちがえた関係
try { Object.assign(opt, JSON.parse(localStorage.getItem('soukanzu') || localStorage.getItem('sennen-kyutei-2') || '{}')); } catch (e) { /* 使えないときは既定のまま */ }
if (!Array.isArray(opt.found)) opt.found = [];
if (!Array.isArray(opt.miss)) opt.miss = [];
if (!['full', 'half', 'off'].includes(opt.hint)) opt.hint = 'half';
if (!Number.isInteger(opt.deck)) opt.deck = 1;
const saveOpt = () => { try { localStorage.setItem('soukanzu', JSON.stringify(opt)); } catch (e) { /* 保存できなくてもよい */ } };
const seasonNow = () => ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][new Date().getMonth()];
const hintOn = () => opt.hint !== 'off', tells = () => opt.hint === 'full';   // tells … 関係の種類まで教える
const hintLook = l => tells() ? { c: KINDS[l.kind].color, t: KINDS[l.kind].name } : { c: '#b07a00', t: '？' };
let speed = opt.speed === 2 ? 2 : 1; setSound(opt.sound !== 'off'); setSoundSpeed(speed);

// ===== 局の状態 =====
let st = null, me = 0, ss = null, names = [], faces = [], run = 0;   // st … js/soukanzu-core.js の局、ss … 進め方（CPU戦・オンライン）、run … やめたとき前の流れを止める番号
let game = { season: 'spring' };
const side = seat => (seat - me + 4) % 4, seatAt = s => (s + me) % 4;
const isMe = seat => seat === me;
const meshes = new Map(), hand = new Map(), signs = new Map();       // 卓の牌・手牌・関係の名札
let picks = [], keeps = [];                            // picks … いま選んでいる人たち、keeps … 手牌にためている組（[人物…] の並び。画面だけの印で、ルールには関係しない）
let order = [], drag = null;                           // order … 手牌の並び（動かして変えられる）、drag … 動かしている牌 { id, ids, at, x, y, px, py, pid, moved }
let passed = new Map();                               // この対戦で、出せたのに出さなかった関係（key → [関係, どこで]）
let fresh = [], ask = null, lastSpot = null;
const picked = id => picks.includes(id), keepOf = id => keeps.find(k => k.includes(id));
const reached = new Set();
class Stop extends Error {}
const alive = my => { if (my !== run) throw new Stop(); };
const sleep = ms => new Promise(r => { let left = ms, t = performance.now(); const step = () => { const n = performance.now(); left -= (n - t) * speed; t = n; if (left <= 0) r(); else setTimeout(step, 16); }; setTimeout(step, 16); });   // 別のタブに移っている間も、実際の時間で進む

// ===== 牌の絵 =====
const FW = 224, FH = 314, pics = {};
// 名前の字は、どの人も同じ大きさ（1行に6文字入る大きさ）。6文字までは1行、7文字以上は6文字ずつで改行する
const LINE = 6, NAME = 43, PITCH = 45;
// 印：百人一首の歌人は、白い牌に赤い「百」。ほかの歴史の人物は、青い牌に「史」
const isPoet = n => n <= 100, MARK = { poet: { ch: '百', name: L10('百人一首の歌人', 'Hyakunin Isshu poet'), seal: '#c2272d', edge: '#2c7a56', bg: '#fdfaf0' }, other: { ch: '史', name: L10('歴史の人物', 'historical figure'), seal: '#27457f', edge: '#27457f', bg: '#cfdff5' } }, markOf = n => isPoet(n) ? MARK.poet : MARK.other;
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
// 英語版の名前：横書き。印の下の所（幅 192・高さ 100 まで）に入る、いちばん大きな字にする
function nameLines(g, name) {
  for (let px = 38; ; px -= 2) {
    g.font = `700 ${px}px "Noto Sans", "Noto Sans JP", sans-serif`; const lines = ['']; name.split(' ').forEach(w => { const k = lines.length - 1, t = lines[k] ? `${lines[k]} ${w}` : w; if (!lines[k] || g.measureText(t).width <= 192) lines[k] = t; else lines.push(w); });
    if (px <= 15 || (lines.length * px * 1.1 <= 92 && lines.every(t => g.measureText(t).width <= 192))) return { font: g.font, lines, step: px * 1.1 };
  }
}
function drawFace(n) {
  const c = document.createElement('canvas'); c.width = FW; c.height = FH;
  const g = c.getContext('2d'), name = [...nm(n)], m = markOf(n), en = EN && nameLines(g, nm(n));
  g.fillStyle = m.bg; g.fillRect(0, 0, FW, FH); g.lineWidth = 10; g.strokeStyle = m.edge; roundRect(g, 8, 8, FW - 16, FH - 16, 23); g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const sq = EN ? 40 : 58, sx = EN ? (FW - sq) / 2 : 25, sy = EN ? 22 : 25; g.fillStyle = m.seal; roundRect(g, sx, sy, sq, sq, sq * .15); g.fill(); g.fillStyle = '#fff'; g.font = `700 ${Math.round(sq * .79)}px "Noto Serif JP", serif`; g.fillText(m.ch, sx + sq / 2, sy + sq * .535);
  const cols = []; for (let i = 0; i < name.length; i += LINE) cols.push(name.slice(i, i + LINE));
  const small = !EN && cols[1] && cols[1].length > 3, r = EN ? 64 : small ? 43 : 62, px = EN ? FW / 2 : small ? 62 : 81, py = FH - 24 - r;   // 2行目が長いときだけ、顔を小さくしてよける
  g.fillStyle = '#16130f'; g.font = `700 ${NAME}px "Noto Serif JP", serif`;
  if (EN) { g.font = en.font; en.lines.forEach((t, i) => g.fillText(t, FW / 2, 111 + (i - (en.lines.length - 1) / 2) * en.step)); }
  else cols.forEach((t, k) => t.forEach((ch, i) => g.fillText(ch, 180 - k * 48, 22 + PITCH * (i + .5))));
  g.save(); g.beginPath(); g.arc(px, py, r, 0, 7); g.fillStyle = '#fff'; g.fill(); g.clip(); if (pics[n]) g.drawImage(pics[n], px - r, py - r, r * 2, r * 2); g.restore();
  g.lineWidth = 4; g.strokeStyle = '#8a7a5a'; g.beginPath(); g.arc(px, py, r, 0, 7); g.stroke();
  return c;
}
// 顔の絵を1枚読む。通信のぐあいで失敗したら、少し待って読み直す。先に描いた牌があれば、描き直す
async function loadPic(n) {
  for (let k = 0; k < 4 && !pics[n]; k++) {
    if (k) await new Promise(r => setTimeout(r, 400 * k));
    await new Promise(done => { const im = new Image(); im.width = im.height = 128; im.onload = () => { pics[n] = im; done(); }; im.onerror = done; im.src = portrait(n) + (k && !portrait(n).startsWith('data:') ? `?r=${k}` : ''); });
  }
  if (pics[n] && faceMats.has(n)) { const t = faceMats.get(n).map; t.image = drawFace(n); t.needsUpdate = true; }
}
async function loadPics(list) {
  const imgs = list.filter(n => !pics[n]).map(loadPic);
  const text = [...new Set('百史' + list.map(nm).join('') + KEYS.map(k => KINDS[k].name).join(''))].join('');
  const font = document.fonts ? Promise.all([document.fonts.load('700 43px "Noto Serif JP"', text), EN ? document.fonts.load('700 36px "Noto Sans"') : null, document.fonts.load('700 40px "Noto Sans JP"', text)]).catch(() => {}) : null;
  await Promise.all([...imgs, Promise.race([font, new Promise(r => setTimeout(r, 4000))])]);
}

// ===== 3D の部品 =====
const TW = 1, TH = 1.4, TT = .62;                      // 牌の横・縦・厚み
let renderer, scene, cam, hud, hcam, feltMat, wallMesh, petals, tileGeo, faceGeo, bodyMat, wallTop = 2;
const faceMats = new Map();
function faceMat(id) {
  if (!faceMats.has(id)) {
    const t = new THREE.CanvasTexture(drawFace(id));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    faceMats.set(id, new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  }
  return faceMats.get(id);
}
const BEVEL = .05, CORNER = .12;                        // 牌のふちの面取りと、平らな面の角の丸み
function roundShape(w, h, r) {                         // 角の丸い四角（w・h は半分の長さ）
  const s = new THREE.Shape();
  s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h);
  s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h);
  return s;
}
// 角の丸い平らな板。絵は板いっぱいに貼る
function roundPlane(w, h, r) {
  const g = new THREE.ShapeGeometry(roundShape(w, h, r), 8), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + w) / (w * 2), (p.getY(i) + h) / (h * 2));
  return g;
}
function slab(z0, z1, color) {                         // 角の丸い板（厚み z0〜z1）
  const b = BEVEL, s = roundShape(TW / 2 - b, TH / 2 - b, CORNER);
  const g = new THREE.ExtrudeGeometry(s, { depth: z1 - z0 - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, z0 + b);
  const n = g.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(color);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function joinGeo(a, b) {
  const g = new THREE.BufferGeometry();
  ['position', 'normal', 'color'].forEach(k => {
    const x = a.attributes[k].array, y = b.attributes[k].array, o = new Float32Array(x.length + y.length);
    o.set(x); o.set(y, x.length); g.setAttribute(k, new THREE.BufferAttribute(o, 3));
  });
  return g;
}
function initGL() {
  renderer = new THREE.WebGLRenderer({ canvas: $('um-canvas'), antialias: true, alpha: true });
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene(); hud = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(32, 1, 1, 200);
  hcam = new THREE.OrthographicCamera(0, 1, 0, -1, -500, 500);
  const addLights = (s, shadow) => {
    s.add(new THREE.HemisphereLight(0xffffff, 0xc9b79a, 1.9));
    const d = new THREE.DirectionalLight(0xfff3dd, 1.9);
    if (shadow) {
      d.position.set(-9, 20, 8); d.castShadow = true; d.shadow.mapSize.set(1024, 1024);
      const c = d.shadow.camera; c.left = c.bottom = -17; c.right = c.top = 17; c.far = 50; d.shadow.radius = 4; d.shadow.bias = -.002;
    } else d.position.set(-200, 400, 500);
    s.add(d);
  };
  addLights(scene, true); addLights(hud, false); initLens();
  tileGeo = joinGeo(slab(-TT / 2, -TT / 2 + .24, 0x1f7a52), slab(-TT / 2 + .2, TT / 2, 0xfbf6e6));   // 背は取り札のふちと同じ緑
  faceGeo = roundPlane(TW / 2 - BEVEL, TH / 2 - BEVEL, CORNER);   // 牌の平らな面とぴったり同じ形（四角い板だと角がとがって見える）
  bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42 });
  // 卓（毛氈と木のふち）
  feltMat = new THREE.MeshStandardMaterial({ color: 0xb5374a, roughness: .95 });
  const felt = new THREE.Mesh(new THREE.BoxGeometry(22, .5, 22), feltMat); felt.position.y = -.25; felt.receiveShadow = true; scene.add(felt);
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a2a16, roughness: .55 });
  [[0, 11.35, 23.5, .8], [0, -11.35, 23.5, .8], [11.35, 0, .8, 22], [-11.35, 0, .8, 22]].forEach(([x, z, w, d]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, .9, d), wood); m.position.set(x, -.12, z); m.receiveShadow = m.castShadow = true; scene.add(m);
  });
  const gold = new THREE.Mesh(new THREE.RingGeometry(3.42, 3.5, 4, 1, Math.PI / 4), new THREE.MeshBasicMaterial({ color: 0xe0b84c, transparent: true, opacity: .55 }));
  gold.rotation.x = -Math.PI / 2; gold.position.y = .01; scene.add(gold);
  // 山（まん中に積む。残りの枚数だけ描く）
  wallMesh = new THREE.InstancedMesh(tileGeo, bodyMat, 200); wallMesh.castShadow = wallMesh.receiveShadow = true; wallMesh.frustumCulled = false;
  const m4 = new THREE.Matrix4(), q = quat(X, Math.PI / 2), s = .62;
  for (let i = 0; i < 200; i++) {
    const l = Math.floor(i / 30), k = i % 30;
    m4.compose(new THREE.Vector3((k % 6 - 2.5) * .66, l * .4 + .2, (Math.floor(k / 6) - 2) * .91), q, new THREE.Vector3(s, s, s));
    wallMesh.setMatrixAt(i, m4);
  }
  scene.add(wallMesh);
}
function tileMesh(id, faceUp) {
  const g = new THREE.Group(), body = new THREE.Mesh(tileGeo, bodyMat);
  body.castShadow = body.receiveShadow = true; body.userData.id = id;
  g.add(body); g.userData = { id, body };
  if (faceUp) showFace(g);
  return g;
}
function showFace(g) {
  if (g.userData.face) return;
  const f = new THREE.Mesh(faceGeo, faceMat(g.userData.id)); f.position.z = TT / 2 + .006; g.add(f); g.userData.face = f;
}

// 関係の名札（そろえた組の前に置く、色のついた札）
const signMats = {};
function signMesh(kind) {
  if (!signMats[kind]) {
    const c = document.createElement('canvas'), k = KINDS[kind]; c.width = 384; c.height = 112; const g = c.getContext('2d');
    g.fillStyle = k.color; roundRect(g, 4, 4, 376, 104, 30); g.fill(); g.lineWidth = 7; g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = '#fff'; g.font = `700 ${EN ? 46 : k.name.length > 5 ? 50 : 66}px "Noto Sans JP", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(k.name, 192, 60);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; signMats[kind] = new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false });
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.92, .56), signMats[kind]), o = new THREE.Group(); o.add(m); return o;
}

// ===== 動き =====
const tweens = new Set();
const ease = t => 1 - (1 - t) ** 3;
const jump = (o, to) => { if (to.p) o.position.copy(to.p); if (to.q) o.quaternion.copy(to.q); if (to.s != null) o.scale.setScalar(to.s); };
document.addEventListener('visibilitychange', () => { if (document.hidden) tweens.forEach(t => { tweens.delete(t); jump(t.o, { p: t.p1, q: t.q1, s: t.s1 }); t.done(); }); });
function tween(o, to, ms, { arc = 0, delay = 0 } = {}) {
  tweens.forEach(t => { if (t.o === o) { tweens.delete(t); t.done(); } });
  if (document.hidden) { jump(o, to); return Promise.resolve(); }   // 画面が見えていないときは描かれないので、すぐに着ける（オンラインで、ほかの人を待たせない）
  return new Promise(done => tweens.add({
    o, t: -delay, ms, arc, done,
    p0: o.position.clone(), q0: o.quaternion.clone(), s0: o.scale.x,
    p1: to.p || o.position.clone(), q1: to.q || o.quaternion.clone(), s1: to.s ?? o.scale.x,
  }));
}
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const quat = (axis, a) => new THREE.Quaternion().setFromAxisAngle(axis, a);
const yaw = side => quat(Y, side * Math.PI / 2);       // 0 手前（あなた）・1 右・2 向かい・3 左
const FLAT = quat(X, -Math.PI / 2);
const at = (side, x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(yaw(side));
const RS = 1.1;                                        // 捨て牌の大きさ
function riverPose(side, i, n) {
  const row = Math.floor(i / 5), rows = Math.ceil(n / 5), pitch = Math.min(1.6, 3.3 / Math.max(1, rows - 1));
  return { p: at(side, (i % 5 - 2) * 1.15, TT * RS / 2 + row * .004, 3.75 + row * pitch), q: yaw(side).multiply(FLAT), s: RS };
}
// そろえた組：組ごとに並べ、組と組の間を少しあける
function groupPoses(sd, groups) {
  const n = groups.reduce((s, x) => s + x.m.length, 0), gap = .38, full = n * 1.04 + gap * (groups.length - 1), k = Math.min(1, 17.2 / full), out = []; let x = -8.6;
  groups.forEach((gr, i) => {
    const w = gr.m.length * 1.04 * k; gr.m.forEach((id, j) => out.push([`t${id}`, id, { p: at(sd, x + (j + .5) * 1.04 * k, TT / 2 + j * .01, 9.05), q: yaw(sd).multiply(FLAT), s: 1 }]));
    const kinds = [...new Set(gr.links.map(l => l.kind))]; kinds.forEach((kind, j) => { const m = kinds.length, s = Math.min(1, w / m / 1.96); out.push([`${seatAt(sd)}.${i}.${kind}`, kind, { p: at(sd, x + (j + .5) * w / m, .05 + j * .006, sd % 2 ? 7.3 : sd ? 8.02 : 10.25), q: FLAT.clone(), s: sd % 2 ? .95 : s }]); });
    x += w + gap * k;
  });
  return out;
}
function handPose(side, k, n) { return { p: at(side, (k - (n - 1) / 2) * 1.15, TH * 1.1 / 2, 10.35), q: yaw(side), s: 1.1 }; }

function addTable(id, faceUp, pose) {
  const g = tileMesh(id, faceUp);
  if (pose) { g.position.copy(pose.p); g.quaternion.copy(pose.q); g.scale.setScalar(pose.s); }
  meshes.set(id, g); scene.add(g);
  return g;
}
// 手牌（hud）の牌を卓（scene）へ移す
function handToTable(id) {
  const src = hand.get(id), g = addTable(id, true);
  if (src) { g.position.copy(fromHand(src)); hud.remove(src); hand.delete(id); } else g.position.set(0, 2, 12);
  g.quaternion.copy(cam.quaternion);
  return g;
}
const wallPose = () => ({ p: new THREE.Vector3(0, wallTop + .4, 0), q: quat(X, Math.PI / 2), s: .62 });
function syncWall() { wallMesh.count = st.wall.length; wallTop = Math.ceil(st.wall.length / 30) * .4; $('um-wall').innerHTML = L10(`<ruby>山<rt>やま</rt></ruby> あと${st.wall.length}枚`, `Tiles left: ${st.wall.length}`); }
function layoutTable(ms = 260) {
  st.players.forEach((p, seat) => {
    const sd = side(seat);
    p.river.forEach((id, i) => { const g = meshes.get(id); if (g && g !== lastSpot) { g.userData.flat = true; tween(g, riverPose(sd, i, p.river.length), ms); } });
    groupPoses(sd, p.groups).forEach(([key, v, pose]) => {
      if (key[0] === 't') { const g = meshes.get(v); if (g) { g.userData.flat = true; tween(g, pose, ms); } return; }
      let s = signs.get(key); if (!s) { s = signMesh(v); s.position.copy(pose.p); s.position.y = 2; s.quaternion.copy(pose.q); s.scale.setScalar(.01); signs.set(key, s); scene.add(s); }
      tween(s, pose, ms);
    });
    if (sd) p.hand.forEach((id, k) => { const g = meshes.get(id); if (g) tween(g, handPose(sd, k, p.hand.length), ms); });
  });
}
// 手牌の並び：自分で決めた順。引いたばかりの牌は、並べ替えるまで右はしに少し離して置く
function handOrder() {
  const h = st.players[me].hand; keeps = keeps.map(k => k.filter(n => h.includes(n))).filter(k => k.length > 1 && C.chain(k));
  order = order.filter(n => h.includes(n)); order.push(...h.filter(n => !order.includes(n)));
  const neu = order.filter(n => fresh.includes(n)); if (neu.length) order = [...order.filter(n => !neu.includes(n)), ...neu];
  return { old: order.filter(n => !neu.includes(n)), neu };
}
let view = { w: 1, h: 1, tile: 60, rows: 1, per: 6, hx: 0, handTop: 0, pad: 10, main: null };
function handSpots() {
  const { old, neu } = handOrder(), all = [...old, ...neu], { hx, h, tile, rows, pad } = view, th = tile * TH, out = new Map();
  const per = rows === 1 ? all.length : Math.max(view.per, Math.ceil(all.length / rows));
  all.forEach((id, i) => {
    const row = Math.floor(i / per), gap = rows === 1 && old.length ? tile * .22 * (neu.includes(id) ? .5 : neu.length ? -.5 : 0) : 0;
    const x = hx + (i % per - (per - 1) / 2) * (tile + 3) + gap;
    const y = h - pad - th / 2 - (rows - 1 - row) * (th + 6);
    out.set(id, { p: new THREE.Vector3(x, -(y - (picked(id) ? tile * .16 : 0)), picked(id) ? 60 : 0), q: quat(X, -.12), s: tile });
  });
  return out;
}
function layoutHand(ms = 200) {
  if (!st) return;
  if (drag && !drag.ids.every(id => st.players[me].hand.includes(id))) drag = null;   // 動かしている間に、時間切れなどで手牌からなくなった
  const spots = handSpots();
  hand.forEach((g, id) => { if (!spots.has(id)) { hud.remove(g); hand.delete(id); } });
  spots.forEach((s, id) => {
    let g = hand.get(id);
    if (!g) {
      g = tileMesh(id, true); g.userData.body.castShadow = g.userData.body.receiveShadow = false;
      g.position.set(s.p.x, s.p.y + view.tile * 1.2, 60); g.quaternion.copy(quat(X, -1.2)); g.scale.setScalar(view.tile * .9);
      hand.set(id, g); hud.add(g);
    }
    if (dragged(id)) followDrag(g, id, s); else tween(g, s, ms);
  });
  showRiver(); showStamps(); showHints(spots); showKeeps(spots);
}

// ===== 虫眼鏡（卓の上の牌を大きく見る） =====
// マウスは牌に乗せている間、指は卓を押さえている間だけ出す。卓を真上から描いた絵（lensRT）を、丸いレンズに貼る
// （真上からなら、手前の山や重なった牌に隠れず、遠くの牌もつぶれない）。
// 向かいや左右の人の牌は逆さ・横向きなので、レンズの中の絵を回して、読める向きにする
let lens = null, lensRT, lensCam;
const lensAt = { on: false, x: 0, y: 0, touch: false, id: null, angle: 0, show: 0, r: 80 };
function initLens() {
  lensRT = new THREE.WebGLRenderTarget(400, 400, { samples: 4 });
  lensRT.texture.colorSpace = THREE.SRGBColorSpace;
  lensCam = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 40); lensCam.up.set(0, 0, -1);
  lens = new THREE.Group(); lens.visible = false; lens.renderOrder = 10;
  const flat = (geo, o) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false, transparent: true, ...o })); lens.add(m); return m; };
  const grip = flat(new THREE.PlaneGeometry(.2, .85), { color: 0x6b3d1e }); grip.position.set(.98, -.98, 0); grip.rotation.z = Math.PI / 4; grip.renderOrder = 11;
  flat(new THREE.CircleGeometry(1.1, 48), { color: 0xd9a520 }).renderOrder = 12;
  flat(new THREE.CircleGeometry(1.03, 48), { color: 0x7a5310 }).renderOrder = 13;
  const glass = flat(new THREE.CircleGeometry(1, 48), { map: lensRT.texture }); glass.renderOrder = 14; lens.userData.glass = glass;
  const shine = flat(new THREE.RingGeometry(.84, .9, 24, 1, 1.9, .9), { color: 0xffffff, opacity: .55 }); shine.renderOrder = 15;
  hud.add(lens);
}
// 画面の点のそばにある、表の見えている卓の牌
function tileNear(x, y) {
  const p = new THREE.Vector3(), v = view.main;
  if (!v || y < view.h - v.y - v.h || y > view.h - v.y || !rayAt(x, y).ray.intersectPlane(new THREE.Plane(Y, -TT), p)) return null;
  let best = null, bd = 1.25;
  meshes.forEach((g, id) => { if (!g.userData.face || !g.userData.flat) return; const d = Math.hypot(g.position.x - p.x, g.position.z - p.z); if (d < bd) { bd = d; best = id; } });
  return best;
}
// その牌が置いてある場所（side）。なければ -1
function seatOf(id) { const i = st.players.findIndex(p => p.river.includes(id) || p.groups.some(x => x.m.includes(id))); return i < 0 ? -1 : side(i); }
function moveLens(x, y, touch) {
  const ok = st && !$('um-poem').classList.contains('on') && $('um-panel').classList.contains('hidden');
  const id = ok ? tileNear(x, y) : null;
  if (id == null) { hideLens(); return; }
  Object.assign(lensAt, { on: true, x, y, touch });
  if (lensAt.id !== id) {
    lensAt.id = id;
    const cap = $('um-lens-cap'); cap.innerHTML = describe(id); cap.classList.add('on');
  }
}
function hideLens() { lensAt.on = false; lensAt.id = null; $('um-lens-cap').classList.remove('on'); $('um-top').classList.remove('faint'); }
function drawLens(dt) {
  if (lensAt.on && (!st || !meshes.has(lensAt.id) || seatOf(lensAt.id) < 0 || $('um-poem').classList.contains('on'))) hideLens();   // 見ている間に牌が動いた
  const L = lensAt, v = view.main;
  L.show += ((L.on ? 1 : 0) - L.show) * Math.min(1, dt * 16);
  lens.visible = L.show > .03;
  if (!lens.visible) return;
  if (L.on) {
    const g = meshes.get(L.id), want = -seatOf(L.id) * Math.PI / 2;   // その人の席の向きの分だけ回すと、読める向きになる
    L.angle += Math.atan2(Math.sin(want - L.angle), Math.cos(want - L.angle)) * Math.min(1, dt * 14);
    L.r = Math.min(105, Math.max(72, view.w * .19));
    // 牌の中心から、指やマウスのほうへ少しだけずらす（なぞると動いて見える）
    const p = new THREE.Vector3(); rayAt(L.x, L.y).ray.intersectPlane(new THREE.Plane(Y, -TT), p);
    const half = 1.02 * g.scale.x;
    lensCam.left = lensCam.bottom = -half; lensCam.right = lensCam.top = half; lensCam.updateProjectionMatrix();
    lensCam.position.set(g.position.x * .75 + p.x * .25, 20, g.position.z * .75 + p.z * .25);
    lensCam.lookAt(lensCam.position.x, 0, lensCam.position.z);
  }
  const size = Math.round(L.r * 2 * renderer.getPixelRatio());
  if (lensRT.width !== size) lensRT.setSize(size, size);
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(lensRT); renderer.setClearColor(feltMat.color, 1); renderer.clear(); renderer.render(scene, lensCam);
  renderer.setRenderTarget(null); renderer.setClearColor(0x000000, 0); renderer.shadowMap.autoUpdate = true;
  // 置く場所：指のときは隠れないように指の上、マウスのときは矢印の少し上
  const lift = L.touch ? L.r + 46 : L.r * .5, m = L.r * 1.15;
  const sx = Math.min(view.w - m, Math.max(m, L.x)), sy = Math.min(view.h - m, Math.max(m, L.y - lift));
  // 上の点数表示に重なるときは、見ている間だけ表示を薄くする
  $('um-top').classList.toggle('faint', L.on && sy - L.r * 1.1 < $('um-top').offsetHeight);
  lens.position.set(sx, -sy, 400); lens.scale.setScalar(L.r * (.6 + .4 * L.show));
  lens.userData.glass.rotation.z = L.angle;
  const cap = $('um-lens-cap'); cap.style.left = `${Math.min(view.w - cap.offsetWidth / 2 - 6, Math.max(cap.offsetWidth / 2 + 6, sx))}px`;
  const below = sy + L.r * 1.15 + 6, over = sy - L.r * 1.15 - cap.offsetHeight - 6;
  cap.style.top = `${L.touch && over > 0 ? over : below}px`;
}
let press = null;                                      // 指で卓を押さえている間 { x, y, t, moved }
function lensHint() {                                  // はじめて場に牌がたまったとき、1回だけ知らせる
  if (opt.lensSeen || !st || C.river(st).length < 4) return;
  opt.lensSeen = 1; saveOpt();
  toast(window.matchMedia('(hover: hover)').matches ? L10('卓の牌にマウスを乗せると、大きく見られます', 'Hover over a tile on the table to see it larger') : L10('卓を指で押さえると、牌を大きく見られます', 'Press and hold on the table to see tiles larger'), 3600);
}

// ===== 画面の大きさ =====
function resize() {
  const box = $('game-section').getBoundingClientRect(), w = box.width, h = box.height;
  if (!renderer || w < 2 || h < 2) return;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(w, h, false);
  const n = HAND + 1;
  // スタンプ欄：横長の画面は卓の左の空き、縦長の画面は手牌のすぐ上に1行
  const wide = w / h > 1.3, phone = !wide && w < 600, aim = $('um-stamps'); aim.classList.toggle('side', wide);
  const name = $('um-hand-name'), low = wide && h <= 480, river = $('um-river');
  name.innerHTML = ruby(L10('あなたの手牌', 'Your hand')); name.classList.toggle('low', low);
  const pad = 10, bar = $('um-bar').offsetHeight + 4, top = $('um-top').offsetHeight + 4;
  let rows = 1, per = n, tile, rc, rw, hx = w / 2;
  if (phone) {
    // スマホの縦画面：下を左右に分けて、左に手牌、右に捨て牌（見比べやすいように）。
    // 手牌の列の数 c と捨て牌の列の数 k を、牌が同じ大きさで、いちばん大きくなるように選ぶ（卓は高さの3割近くを残す）
    const free = h - top - bar - aim.offsetHeight - 5 - name.offsetHeight - pad - Math.max(150, h * .27);
    let best = -1;
    for (const c of [2, 3, 4]) for (const k of [2, 3]) {
      const r = Math.ceil(n / c), t = Math.min(110, (free - 6 * r) / (r * TH + .18), (w - 24 - 7 * k - 3 * c) / (c + k));
      if (t + (k - 2) * 4 > best) { best = t + (k - 2) * 4; tile = t; per = c; rows = r; rc = k; }
    }
    rw = Math.floor(rc * (tile + 4) + (rc - 1) * 3 + 14); hx = (w - rw) / 2 + 2;
  } else {
    tile = Math.min(98, (w - 24) / (n + .35) - 3, h * .17);
    if (tile < 62 && h > w) { rows = 2; per = Math.ceil(n / 2); tile = Math.min(86, (w - 16) / per - 3, h * .115); }   // 縦長の画面は2段にして、字を読みやすく
    // 右の捨て牌の一覧の分だけ、卓を左に寄せる
    rw = Math.round(!wide ? Math.min(200, Math.max(100, w * .29)) : w > 1000 ? 218 : Math.max(112, w * .17)); rc = rw > 160 ? 3 : 2;
  }
  // 「あなたの手牌」の見出し：手牌の列と同じ幅で、すぐ上に置く。低い画面では高さが足りないので、手牌の左に置く
  const rowW = per * (tile + 3) + (rows === 1 ? tile * .22 : 0);
  const bare = rows * (tile * TH + 6) + pad + tile * .18, tiles = bare + (low ? 0 : name.offsetHeight), handH = tiles + (wide ? 0 : aim.offsetHeight + 5);
  $('um-bar').style.bottom = `${handH}px`;
  aim.style.bottom = `${wide ? handH + bar + 6 : tiles}px`;
  name.style.width = low ? '' : `${rowW}px`; name.style.left = low ? '8px' : `${hx - rowW / 2}px`; name.style.right = low ? `${(w + rowW) / 2 + 8}px` : '';
  name.style.bottom = `${low ? pad + tile * TH / 2 : bare}px`;
  $('um-poem').style.bottom = `${wide && h > 780 ? handH : pad}px`;   // スマホや低い画面では手牌に重ねて、そろった上下の牌を隠さない
  $('um-river-list').style.gridTemplateColumns = `repeat(${rc}, minmax(0, 1fr))`;
  river.classList.toggle('phone', phone);
  // スマホの縦画面は右下（見出しを手牌の見出しとそろえる）、ほかは卓の右
  river.style.width = `${rw}px`; river.style.top = `${phone ? h - tiles : top}px`; river.style.bottom = `${phone ? 2 : handH + bar}px`;
  $('um-poem').style.left = wide ? `${(w - rw) / 2}px` : '';
  view = { w, h, tile, rows, per, hx, pad, handTop: h - bare, main: { x: 0, y: handH + bar, w: phone ? w : w - rw, h: Math.max(60, h - handH - bar - top) } };
  hcam.left = 0; hcam.right = w; hcam.top = 0; hcam.bottom = -h; hcam.updateProjectionMatrix();
  fitCamera(view.main);
  if (st) layoutHand(0);
}
// 卓と、向こう側に立っている牌が、ちょうど入る距離までカメラを引く
function fitCamera(v) {
  const asp = v.w / v.h, pitch = THREE.MathUtils.degToRad(asp > 2 ? 41 : asp > 1.3 ? 47 : 56);
  cam.aspect = asp; cam.updateProjectionMatrix();
  const pts3 = [[-11.7, 0, 11.7], [11.7, 0, 11.7], [-11.7, 0, -11.7], [11.7, 0, -11.7], [0, 2, -11.7]].map(p => new THREE.Vector3(...p));
  const edge = $('um-stamps').classList.contains('side') ? Math.min(.985, 1 - 2 * ($('um-stamps').offsetWidth + 14) / v.w) : .985;   // 左のスタンプ欄に卓が重ならないように
  const put = (d, ty) => {
    cam.position.set(0, Math.sin(pitch) * d, Math.cos(pitch) * d + ty); cam.lookAt(0, 0, ty); cam.updateMatrixWorld(); camTy = ty;
    const q = pts3.map(p => p.clone().project(cam));
    return { t: Math.max(...q.map(p => p.y)), b: Math.min(...q.map(p => p.y)), x: Math.max(...q.map(p => Math.abs(p.x))) };
  };
  const centred = d => { let a = -15, b = 15, e; for (let j = 0; j < 16; j++) { const m = (a + b) / 2; e = put(d, m); if (e.t + e.b > 0) b = m; else a = m; } return e; };
  let lo = 24, hi = 200; for (let k = 0; k < 24; k++) { const d = (lo + hi) / 2, e = centred(d); if (e.x < edge && e.t < .97 && e.b > -.97) hi = d; else lo = d; }
  centred(hi);
  camBase = { p: cam.position.clone(), look: new THREE.Vector3(0, 0, camTy) };
  applyLean(0);
}
// 画面の点から卓へのびる線
function rayAt(x, y) {
  const v = view.main, ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(x / v.w * 2 - 1, -(y - (view.h - v.y - v.h)) / v.h * 2 + 1), cam);
  return ray;
}
// 手牌の画面上の位置から見た、卓の手前のあたり（捨て牌が手もとから飛んでいく始点）
function fromHand(g) {
  const p = new THREE.Vector3(), r = rayAt(g.position.x, -g.position.y).ray;
  if (!r.intersectPlane(new THREE.Plane(Y, 2), p) || p.length() > 40) p.set(0, 2, 16);
  return p;
}
// 卓の真ん中の上に、大きく見せる位置
function showPose(dx = 0, k = 1) {
  const v = view.main, s = v.w / v.h > 1.3 ? 4.2 : 5.4, dir = new THREE.Vector3();
  cam.getWorldDirection(dir);
  // k … 3人のときは、少し小さくする
  return { p: cam.position.clone().addScaledVector(dir, cam.position.length() * .6).add(new THREE.Vector3(dx * s * 1.04, dx || k < 1 ? 1.2 : 0, 0)), q: cam.quaternion.clone(), s: s * k };
}

// ===== 季節の景色（花びら・ほたる・もみじ・雪） =====
function setScenery() {
  feltMat.color.setHex(THEME[game.season]);
  $('game-section').dataset.season = game.season;
  if (petals) { scene.remove(petals); petals.geometry.dispose(); petals.material.map.dispose(); petals.material.dispose(); petals = null; }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  if (game.season === 'summer' || game.season === 'winter') {
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 30), col = game.season === 'summer' ? '235,255,120' : '255,255,255';
    r.addColorStop(0, `rgba(${col},1)`); r.addColorStop(.35, `rgba(${col},.8)`); r.addColorStop(1, `rgba(${col},0)`); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  } else if (game.season === 'spring') { g.fillStyle = '#ffc1d4'; g.beginPath(); g.ellipse(32, 32, 13, 24, .6, 0, 7); g.fill(); }
  else { g.font = '44px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🍁', 32, 35); }
  const n = window.innerWidth < 700 ? 26 : 50, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([(Math.random() - .5) * 34, Math.random() * 14, (Math.random() - .5) * 30], i * 3);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  petals = new THREE.Points(geo, new THREE.PointsMaterial({ map, size: .75, transparent: true, depthWrite: false, opacity: .85 }));
  petals.frustumCulled = false;
  scene.add(petals);
}
function movePetals(dt, t) {
  if (!petals) return;
  const a = petals.geometry.attributes.position, fly = game.season === 'summer';
  for (let i = 0; i < a.count; i++) {
    a.array[i * 3] += Math.sin(t * .9 + i) * dt * .7;
    a.array[i * 3 + 1] += fly ? Math.sin(t * .7 + i * 2) * dt * .5 : -dt * (.7 + i % 5 * .16);
    if (a.array[i * 3 + 1] < 0) a.array[i * 3 + 1] = 14;
  }
  a.needsUpdate = true;
  if (fly) petals.material.opacity = .55 + Math.sin(t * 2) * .3;
}

let prev = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, Math.max(0, now - prev) / 1000); prev = now;
  if (!document.body.classList.contains('game-active') || !view.main) return;
  tweens.forEach(t => {
    t.t += dt * 1000 * speed;
    if (t.t < 0) return;
    const k = t.ms <= 0 ? 1 : Math.min(1, t.t / t.ms), e = ease(k);
    t.o.position.lerpVectors(t.p0, t.p1, e); t.o.position.y += Math.sin(Math.PI * e) * t.arc;
    t.o.quaternion.slerpQuaternions(t.q0, t.q1, e); t.o.scale.setScalar(t.s0 + (t.s1 - t.s0) * e);
    if (k === 1) { tweens.delete(t); t.done(); }
  });
  movePetals(dt, now / 1000);
  applyLean(dt);
  const v = view.main;
  drawLens(dt);
  renderer.setViewport(0, 0, view.w, view.h); renderer.clear();
  renderer.setViewport(v.x, v.y, v.w, v.h); renderer.render(scene, cam);
  renderer.clearDepth(); renderer.setViewport(0, 0, view.w, view.h); renderer.render(hud, hcam);
}

// 視点を、捨てる人のほうへ少しだけ寄せる（卓が傾いて見えないように、カメラの向きは変えない）
const lean = { goal: new THREE.Vector3(), cur: new THREE.Vector3() };
let camBase = null, camTy = 0;
function leanTo(sd) { if (!sd || reduced()) lean.goal.set(0, 0, 0); else lean.goal.copy(at(sd, 0, 0, 1)); }
function applyLean(dt) {
  if (!camBase) return;
  lean.cur.lerp(lean.goal, 1 - Math.exp(-dt * 3.2 * speed));
  cam.position.copy(camBase.p).addScaledVector(lean.cur, 1.2); cam.position.lerp(camBase.look.clone().addScaledVector(lean.cur, 1.2), .04 * lean.cur.length()); cam.updateMatrixWorld();
}

// ===== 表示（DOM） =====
let toastT = 0;
function toast(msg, ms = 1900, big = '') {
  const t = $('um-toast'); t.innerHTML = big ? msg : ruby(msg); t.className = big ? `big ${big}` : ''; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms);
}
const say = msg => { $('um-say').innerHTML = msg ? `<span>${ruby(msg)}</span>` : ''; };
const pill = l => `<b class="sk-kind" style="--c:${KINDS[l.kind].color}">${KINDS[l.kind].name}</b>`;
const face = n => `<img src="${portrait(n)}" alt="" width="40" height="40">`;
const nameR = n => EN ? nm(n) : `<ruby>${nm(n)}<rt>${PERSON[n].yomi}</rt></ruby>`;
const who = seat => isMe(seat) ? L10('あなた', 'You') : names[seat];
// そろえた組を、小さな顔と関係の1文字で（名札の中）
const groupChip = g => `<span class="sk-gr">${g.m.map((n, i) => `${C.joinLinks({ m: g.m.slice(0, i) }, n).slice(0, 1).map(l => `<b style="--c:${KINDS[l.kind].color}">${KINDS[l.kind].short}</b>`).join('')}<img src="${portrait(n)}" alt="${nm(n)}" width="22" height="22">`).join('')}</span>`;
function plates() {
  showRiver();
  st.players.forEach((p, seat) => {
    const s = C.score(st, seat), sd = side(seat), el = $(`um-plate-${sd}`);
    el.classList.toggle('turn', st.turn === seat && st.phase === 'turn'); el.classList.toggle('reach', reached.has(seat));
    el.innerHTML = `<span class="um-who"><i>${faces[seat].icon}</i><b class="um-name">${who(seat)}</b><em>${pts(s.total)}</em></span>${sd ? `<span class="sk-grs">${p.groups.length ? [...p.groups].reverse().map(groupChip).join('') : L10('<small>まだなし</small>', '<small>None yet</small>')}</span>` : ''}${reached.has(seat) ? L10('<span class="um-reach">あと1種類</span>', '<span class="um-reach">1 kind to go</span>') : ''}`;
    el.setAttribute('aria-label', L10(`${who(seat)} ${pts(s.total)}。そろえた関係を見る`, `${who(seat)}, ${pts(s.total)}. See the connections made`));
  });
}
function makeButtons(box, list) {
  box.innerHTML = '';
  list.forEach(([label, fn, cls]) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = ruby(label); b.className = `um-btn ${cls || ''}`; b.addEventListener('click', fn); box.appendChild(b); });
}
const buttons = list => makeButtons($('um-btns'), list);
let mustAnswer = false, onClose = null;
function panel(title, body, btns, must = false) {
  if (mustAnswer && !must) return;
  mustAnswer = must; $('um-toast').classList.remove('on');
  $('um-panel-title').innerHTML = ruby(title);
  const b = $('um-panel-body'); b.innerHTML = ''; if (typeof body === 'string') b.innerHTML = body; else b.appendChild(body);
  makeButtons($('um-panel-btns'), btns); $('um-panel').classList.remove('hidden'); b.scrollTop = 0;
}
const closePanel = () => { mustAnswer = false; $('um-panel').classList.add('hidden'); if (onClose) { const f = onClose; onClose = null; f(); } };
const describe = n => `<b>${nameR(n)}</b>${L10('（', ' (')}${markOf(n).name}${L10('）　', ') ')}${ruby(PERSON[n].bio)}`;

// 関係の一覧（1行に2人）。link … 歌人の解説ページへ飛べるようにする
const person = (n, link) => { const t = `${face(n)}<span>${nameR(n)}</span>`; return link && PERSON[n].page ? `<a href="${PERSON[n].page}" target="_blank" rel="noopener">${t}</a>` : `<span class="sk-p">${t}</span>`; };
const tale = l => l.note ? L10(`<p class="sk-tale"><b>逸話</b>${ruby(l.note)}</p>`, `<p class="sk-tale"><b>Legend</b>${ruby(l.note)}</p>`) : '';   // 史実とは分けて見せる
const relRow = (l, { link = false, mark = '', why = '' } = {}) => `<li class="sk-rel${mark ? ` ${mark}` : ''}">${person(l.a, link)}<span class="sk-mid">${pill(l)}<small>${ruby(l.label)}</small></span>${person(l.b, link)}${why ? `<p class="sk-why">${ruby(why)}</p>` : ''}${tale(l)}</li>`;
const relList = (links, o) => links.length ? `<ul class="sk-rels">${links.map(l => relRow(l, typeof o === 'function' ? o(l) : o)).join('')}</ul>` : L10('<p class="um-note">まだ関係がありません</p>', '<p class="um-note">No connections yet</p>');
const linksOf = seat => st.players[seat].groups.flatMap(g => g.links);
const breakdown = s => s.kinds || s.quick ? `<table class="um-table"><tbody>${KEYS.filter(k => s.counts[k]).map(k => `<tr><th><span style="color:${KINDS[k].color}">●</span> ${ruby(KINDS[k].name)} ×${s.counts[k]}</th><td>${s.counts[k] * KINDS[k].pts}</td></tr>`).join('')}${s.quick ? L10(`<tr><th>早取り ×${s.quick}</th><td>+${s.quick * QUICK_BONUS}</td></tr>`, `<tr><th>Quick grabs ×${s.quick}</th><td>+${s.quick * QUICK_BONUS}</td></tr>`) : ''}${[3, 4].filter(n => s.sets[n]).map(n => L10(`<tr><th>${n}人セット ×${s.sets[n]}</th><td>+${s.sets[n] * SET_BONUS[n]}</td></tr>`, `<tr><th>Sets of ${n} ×${s.sets[n]}</th><td>+${s.sets[n] * SET_BONUS[n]}</td></tr>`)).join('')}${s.joins ? L10(`<tr><th>つなげた人 ×${s.joins}</th><td>+${s.joins * JOIN_BONUS}</td></tr>`, `<tr><th>People added ×${s.joins}</th><td>+${s.joins * JOIN_BONUS}</td></tr>`) : ''}${s.bonus ? L10(`<tr><th>上がりボーナス</th><td>+${s.bonus}</td></tr>`, `<tr><th>Bonus for going out</th><td>+${s.bonus}</td></tr>`) : ''}</tbody></table>` : L10('<p class="um-note">まだ関係がありません</p>', '<p class="um-note">No connections yet</p>');
function showSeat(sd) { if (!st) return; const seat = seatAt(sd), s = C.score(st, seat); panel(L10(`${faces[seat].icon} ${who(seat)}の関係　${pts(s.total)}`, `${faces[seat].icon} Connections: ${who(seat)}, ${pts(s.total)}`), relList(linksOf(seat)), [[L10('閉じる', 'Close'), closePanel]]); }
function showAll() { if (!st) return; panel(L10('みんなの関係', 'All connections'), [0, 3, 2, 1].map(sd => { const i = seatAt(sd), s = C.score(st, i); return L10(`<h3 class="um-sub sk-all">${faces[i].icon} ${who(i)} <b>${pts(s.total)}</b>　<small>${s.kinds}種類</small></h3>${relList(linksOf(i))}`, `<h3 class="um-sub sk-all">${faces[i].icon} ${who(i)} <b>${pts(s.total)}</b> <small>${s.kinds} kind${s.kinds === 1 ? '' : 's'}</small></h3>${relList(linksOf(i))}`); }).join(''), [[L10('閉じる', 'Close'), closePanel]]); }

// ===== スタンプ欄（関係の種類。WIN_KINDS 種類で上がれる） =====
let stampKey = '';
const PETAL = '<svg viewBox="0 0 20 24" aria-hidden="true"><path d="M10 23.5C1 18-2 8 5.5 .5L10 7 14.5 .5C22 8 19 18 10 23.5Z"/></svg>', TILT = [-14, 9, -5, 16, -10, 5];
function showStamps() {
  if (!st) return;
  const { counts, kinds } = C.score(st, me), key = KEYS.map(c => counts[c]).join(); if (key === stampKey) return;
  const old = stampKey.split(','), box = $('um-stamps'); stampKey = key;
  box.innerHTML = L10(`<p class="um-stamp-head">スタンプ ${kinds}/${WIN_KINDS}</p>`, `<p class="um-stamp-head">Stamps ${kinds}/${WIN_KINDS}</p>`);
  KEYS.forEach((c, i) => {
    const b = document.createElement('button'), n = counts[c], was = Number(old[i] || 0), K = KINDS[c]; b.type = 'button';
    b.className = `um-stamp${n ? ' on' : ''}${n > was ? ' press' : ''}`; b.style.setProperty('--c', K.color); b.setAttribute('aria-label', L10(`${K.name} ${n}つ`, `${K.name}: ${n}`));
    b.innerHTML = `<span>${K.name.replace(EN ? / (?=& )|(?<=& )|(?<=Court) / : /・|と/, '<br>')}</span><b>${pts(K.pts * Math.max(1, n))}</b><span class="um-petals">${Array.from({ length: Math.min(n, 8) }, (_, k) => `<i${k >= was ? ' class="new"' : ''} style="--r:${TILT[k % 6]}deg">${PETAL}</i>`).join('')}</span>`;
    b.addEventListener('click', () => { const l = linksOf(me).filter(x => x.kind === c); panel(L10(`${K.name}　1つ${pts(K.pts)}`, `${K.name} (${pts(K.pts)} each)`), `<p class="um-note">${ruby(K.about)}</p>${relList(l)}`, [[L10('閉じる', 'Close'), closePanel]]); }); box.appendChild(b);
  });
}
// ヒント：選んだ人（または、いま捨てられた人）と関係のある手牌に、色の枠と関係の名前を出す
function hintFor() { if (!st || !hintOn() || ss.goal) return []; if (ask && st.phase === 'claim') return [st.last.id]; return picks.length < SET_MAX ? picks : []; }
const linkAny = (ns, id) => ns.includes(id) ? null : ns.map(n => linkOf(n, id)).find(Boolean) || null;
function showHints(spots) {
  const box = $('sk-hints'), ns = hintFor(); box.innerHTML = '';
  if (ss && ss.goal && ask) { goalLeft().forEach(id => { const s = spots.get(id); if (!s || dragged(id)) return; const w = view.tile, h = w * TH, d = document.createElement('div'); d.className = 'sk-hint'; d.style.cssText = `--c:#d2570a;left:${s.p.x - w / 2 - 3}px;top:${-s.p.y - h / 2 - 3}px;width:${w + 6}px;height:${h + 6}px`; d.innerHTML = L10('<b>タップ</b>', '<b>Tap</b>'); box.appendChild(d); }); return; }
  if (!ns.length) return;
  spots.forEach((s, id) => {
    const l = linkAny(ns, id); if (!l || dragged(id)) return; const w = view.tile, h = w * TH, d = document.createElement('div');
    d.className = 'sk-hint'; d.style.cssText = `--c:${hintLook(l).c};left:${s.p.x - w / 2 - 3}px;top:${-s.p.y - h / 2 - 3}px;width:${w + 6}px;height:${h + 6}px`; d.innerHTML = `<b>${hintLook(l).t}</b>`; box.appendChild(d);
  });
}

// ためている組：牌の上に、同じ色の帯と人数を出す
function showKeeps(spots) {
  const box = $('sk-keeps'); box.innerHTML = '';
  keeps.forEach((k, i) => k.forEach((id, j) => { const s = spots.get(id); if (!s || dragged(id)) return; const w = view.tile, h = w * TH, d = document.createElement('div'); d.className = `sk-keep k${i % 3}`; d.style.cssText = `left:${s.p.x - w / 2 - 2}px;top:${-s.p.y - h / 2 - 3}px;width:${w + 4}px;height:${h + 5}px`; d.innerHTML = j ? '' : L10(`<b>${k.length}人</b>`, `<b>${k.length}</b>`); box.appendChild(d); }));
}

// ===== プレイヤーの操作 =====
// askMe() … 自分の操作（文字列）を待つ。自分の番か、だれかが捨てた牌をもらえるとき
function askMe() {
  let done; const p = new Promise(r => { done = r; }), a = ask = { done: v => { if (ask !== a) return; ask = null; picks = []; clearInterval(a.t); $('sk-clock').textContent = ''; buttons([]); $('sk-hints').innerHTML = ''; closeField(); done(v); } };
  picks = st.phase === 'turn' && picks.every(n => st.players[me].hand.includes(n)) ? picks : [];   // 相手の番の間に選んでおいた牌は、そのまま使える
  if (ss.limit && st.phase === 'turn') { const end = Date.now() + ss.limit * 1000; a.t = setInterval(() => { const r = Math.ceil((end - Date.now()) / 1000); $('sk-clock').textContent = r <= 20 ? L10(`あと${Math.max(0, r)}秒`, `${Math.max(0, r)}s left`) : ''; if (r <= 0) { const h = st.players[me].hand; a.done(`d.${h.find(n => !keepOf(n)) ?? h[0]}`); }; }, 500); }
  refreshAsk(); return p;
}
askMe.cancel = () => { if (ask) ask.done(null); };
function joinable() { return picks.length !== 1 ? [] : st.players[me].groups.map((g, i) => ({ i, l: C.joinLinks(g, picks[0]) })).filter(x => x.l.length); }
const setPts = ids => C.setLinks(C.chain(ids)).reduce((a, l) => a + l.pts, 0) + C.setBonus(ids.length);
// 選んだ組の説明。「あり」のほかでは、点を言うと種類が分かってしまうので、考えてもらう
const aboutPicks = n => tells() ? `${n < 3 ? L10('2人', 'Pair') : L10(`${n}人セット`, `Set of ${n}`)}${L10(`で`, `: `)}${pts(setPts(picks))}${L10('。', '. ')}` : n < 3 ? L10('この2人は、何の関係かな？ 出すと分かります。', 'How are these two connected? Play them to find out. ') : L10(`${n}人がつながりました。何の関係かな？`, `${n} people are connected. How? `);
const layBtn = n => n < 3 ? L10('2人で出す', 'Play the pair') : L10(`${n}人セットを出す`, `Play the set of ${n}`);
// ===== 練習：次にすることを1つだけ出す（場面は js/soukanzu-practice.js） =====
const goalLeft = () => ss.goal.tiles.filter(n => !picks.includes(n));
const doGoal = () => ask && ask.done(ss.goal.act);
function refreshGoal() {
  const g = ss.goal, t = g.say[picks.length].replace(/\[(\d+)\]/g, (_, n) => `<b>${nameR(n)}</b>`).replace('{who}', st.last ? who(st.last.from) : '').replace(/[^、。]*タップ！/, m => m.length < 12 ? `<span class="sk-nb">${m}</span>` : m.replace('タップ！', '<span class="sk-nb">タップ！</span>'));
  say(L10(`<b class="sk-step">練習 ${g.no}/${STEPS}</b>${t}`, `<b class="sk-step">Practice ${g.no}/${STEPS}</b>${t}`));
  buttons(goalLeft().length || !g.btn ? [] : [[g.btn, doGoal, `${g.win ? 'win' : 'main'} sk-go`]]); layoutHand(140);
}
function tapGoal(n) {
  if (!ask || picks.includes(n)) return;
  const g = ss.goal;
  if (!g.tiles.includes(n)) { play('miss'); toast(goalLeft().length || g.win ? g.miss : L10(`「${g.btn}」を押そう`, `Press “${g.btn}”`), 2400); return; }
  if (!g.btn) { doGoal(); return; }
  picks = [...picks, n]; play('tap'); refreshAsk();
}
function reset() { picks = []; refreshAsk(); }
function lay() { if (ask && picks.length > 1) { const h = st.players[me].hand; ask.done(`m.${[...picks].sort((a, b) => h.includes(b) - h.includes(a)).join('.')}`); } }
function keep() {
  const k = [...picks]; keeps = [...keeps.map(o => o.filter(n => !k.includes(n))), k];
  const at = order.findIndex(n => k.includes(n)), rest = order.filter(n => !k.includes(n)); fresh = fresh.filter(n => !k.includes(n)); order = [...rest.slice(0, snap(rest, at)), ...k, ...rest.slice(snap(rest, at))];
  if (!opt.keepSeen) { opt.keepSeen = 1; saveOpt(); toast(L10('印を付けました。どれか1枚をタップすると、組ごと選べます', 'Marked. Tap any one of them to select the whole group'), 2600); }
  play('tap'); reset();
}
// 自分の番でないとき：選んで、ためる・ばらすだけができる
function refreshIdle() {
  const n = picks.length, same = keeps.some(k => k.length === n && k.every(x => picks.includes(x)));
  if (n) say(n > 1 ? L10(`${aboutPicks(n)}自分の番に出せます`, `${aboutPicks(n)}You can play them on your turn`) : describe(picks[0])); else say(st.turn === me ? '' : L10(`${who(st.turn)}の番です…`, `${who(st.turn)}’s turn…`));
  buttons(n > 1 ? [['✕', reset, 'sk-x'], same ? [L10('ばらす', 'Unmark'), unkeep] : [L10('ためる', 'Save'), keep]] : []); layoutHand(140);
}
const unkeep = () => { keeps = keeps.filter(k => !k.every(x => picks.includes(x))); reset(); };
function refreshAsk() {
  if (!st || st.over) return;
  if (!ask) { refreshIdle(); return; }
  if (ss.goal) { refreshGoal(); return; }
  const list = [];
  if (st.phase === 'claim') { list.push([L10('いらない', 'Not wanted'), () => ask && ask.done('p')]); buttons(list); layoutHand(140); return; }
  const win = C.canWin(st, me), h = st.players[me].hand, n = picks.length;
  if (n > 1) {
    const mine = picks.every(x => h.includes(x)), same = keeps.some(k => k.length === n && k.every(x => picks.includes(x)));
    const more = n < SET_MAX && (hintOn() ? [...h, ...(mine ? C.river(st) : [])].some(x => C.check(st, `m.${lead().join('.')}.${x}`)) : true);
    say(`${aboutPicks(n)}${more ? hintOn() ? L10('光っている人もタップすると、人数がふえて点もふえます！', 'Tap other glowing people too. More people means more points!') : L10('つながる人がいれば、続けてタップ！', 'If anyone else is connected, tap them too!') : mine && n < SET_MAX && !same ? L10('「ためる」で印を付けておくと、あとで組ごと選べます', '“Save” marks them as a group, so you can select them together later') : ''}`);
    list.push(['✕', reset, 'sk-x']);
    if (same) list.push([L10('ばらす', 'Unmark'), unkeep]); else if (mine) list.push([L10('ためる', 'Save'), keep]);
    list.push([layBtn(n), lay, 'main']); buttons(list); $('um-btns').querySelector('.sk-x').setAttribute('aria-label', L10('選び直す', 'Clear')); layoutHand(140); return;
  }
  if (n) {
    const sel = picks[0]; say(describe(sel));
    const js = joinable();
    if (js.length) { const g = js.sort((a, b) => b.l.reduce((s, l) => s + l.pts, 0) - a.l.reduce((s, l) => s + l.pts, 0))[0]; if (hintOn()) list.push([tells() ? L10(`つなげる<small>${KINDS[g.l[0].kind].name}</small>`, `Add on<small>${KINDS[g.l[0].kind].name}</small>`) : L10('つなげる', 'Add on'), () => ask && ask.done(`j.${sel}.${g.i}`), 'join']); }
    if (!hintOn() && st.players[me].groups.length) list.push([L10('つなげる', 'Add on'), () => { const g = joinable()[0]; if (g) ask.done(`j.${sel}.${g.i}`); else { play('miss'); toast(L10('出した組の中に、関係のある人はいません', 'No one in your played groups is connected to this person')); } }]);
    list.push([L10('捨てる', 'Discard'), () => ask && ask.done(`d.${sel}`)]);
  } else {
    const s = C.score(st, me);
    say(win ? `${s.kinds}${L10(`種類そろいました！ 上がるとゲームは終わりで、あなたは`, ` kinds collected! Going out ends the game. You would have `)}${pts(s.total + WIN_BONUS)}${L10(`、相手の一番は`, `, and the best rival has `)}${pts(C.topOther(st, me))}${L10('。', '. ')}${ahead() ? L10('いま上がれば、あなたの勝ちです！', 'Go out now and you win!') : L10('まだ負けています。続けて点をふやそう', 'You are still behind. Keep playing for more points')}` : hintOn() ? L10('あなたの番です。手牌を1枚タップすると、関係のある人が光ります。光った人をタップ！', 'Your turn. Tap a tile in your hand, and people connected to them glow. Tap one of those!') : L10('あなたの番です。手牌と捨て牌から、関係のある人を探そう。なければ、1枚選んで捨てます', 'Your turn. Look for connected people in your hand and the discards. If there are none, choose a tile to discard'));
  }
  if (win) list.unshift([L10('上がる', 'Go out'), goOut, 'win']);
  buttons(list); layoutHand(140);
}
const ahead = () => C.score(st, me).total + WIN_BONUS >= C.topOther(st, me);
// 上がる。点が足りないときは、負けになることを先に伝える
function goOut() {
  if (!ask) return; const a = ask;
  if (ahead()) { a.done('w'); return; }
  panel(L10('いま上がると負けです', 'Going out now means you lose'), `<p class="um-note">${ruby(L10(`上がるとゲームは終わりです。勝つのは、点が一番高い人です。あなたは${pts(C.score(st, me).total + WIN_BONUS)}、相手の一番は${pts(C.topOther(st, me))}です。`, `Going out ends the game, and the highest score wins. You would have ${pts(C.score(st, me).total + WIN_BONUS)}; the best rival has ${pts(C.topOther(st, me))}.`))}</p>`, [[L10('続ける', 'Keep playing'), closePanel, 'main'], [L10('上がる', 'Go out'), () => { closePanel(); a.done('w'); }]]);
}
const lead = () => { const h = st.players[me].hand; return [...picks].sort((a, b) => h.includes(b) - h.includes(a)); };
// 選んでいる人たちに、add を足す（add … 1人、または、ためている組）
function addPick(add) {
  const all = [...new Set([...picks, ...add])], far = all.filter(n => !st.players[me].hand.includes(n)), miss = t => { play('miss'); toast(t, 1400); return false; };
  if (!C.chain(all)) return miss(picks.length > 1 ? L10('この人は、つながりません', 'This person is not connected') : L10('この2人の関係は見つかりません', 'No connection found between these two'));
  if (all.length > SET_MAX) return miss(L10(`1つのセットは、${SET_MAX}人までです`, `A set can have up to ${SET_MAX} people`));
  if (far.length > 1) return miss(L10('捨て牌は、1つのセットに1枚だけ使えます', 'You can use only one discard in a set'));
  picks = all; play('tap'); closeField(); refreshAsk(); return true;
}
// 選んでいる人をもう一度タップ：その人を外す。残りがつながらなくなるときは、選び直し
function dropPick(n) { const left = picks.filter(x => x !== n); picks = left.length && C.chain(left) && left.some(x => st.players[me].hand.includes(x)) ? left : []; if (picks.length === 1 && !st.players[me].hand.includes(picks[0])) picks = []; play('tap'); refreshAsk(); }
function tapHand(n) {
  if (!st) return;
  const k = keepOf(n) || [n];
  if (st.over) return;
  if (ss.goal) { tapGoal(n); return; }
  if (ask && st.phase === 'claim') {
    const act = l => `q.${me}.${l.join('.')}`, ok = [k, [n]].find(l => C.check(st, act(l)));   // ためている組なら、組ごと出す
    if (ok) { if (ok.length < k.length) toast(L10('4人をこえるので、この人だけで出しました', 'That would be more than 4, so only this person was selected'), 1500); ask.done(act(ok)); } else { play('miss'); toast(L10('この2人の関係は見つかりません', 'No connection found between these two'), 900); }
    return;
  }
  if (picks.includes(n)) { dropPick(n); return; }
  if (!picks.length || (picks.length === 1 && !C.chain([...picks, ...k]))) { if (picks.length && !hintOn()) toast(L10('この2人の関係は見つかりません', 'No connection found between these two'), 900); picks = [...k]; play('tap'); refreshAsk(); return; }
  if (!addPick(k) && k.length > 1) toast(L10(`ためている${k.length}人とは、いっしょに出せません`, `They cannot be played with your saved group of ${k.length}`), 1400);
}
function tapRiver(n) {
  if (!ask || !st || st.phase !== 'turn' || C.riverOwner(st, n) < 0) return false;
  if (ss.goal) { tapGoal(n); return true; }
  if (!picks.length) { toast(L10('先に、手牌から1人選んでください', 'First choose someone from your hand')); return true; }
  if (picks.includes(n)) dropPick(n); else addPick([n]);
  return true;
}
const riverEls = new Map(), tileImg = (n, w = 84) => { const im = new Image(); im.src = faceMat(n).map.image.toDataURL(); im.width = w; im.height = Math.round(w * FH / FW); im.alt = nm(n); return im; };
let riverOrder = [];
function mateMark(b, n) {
  const t = st && ask && st.phase === 'turn' && hintOn() && picks.length && picks.every(x => st.players[me].hand.includes(x)) ? linkAny(hintFor(), n) : null;
  b.classList.toggle('mate', !!t); b.classList.toggle('picked', !!st && picks.includes(n)); if (t) { b.style.setProperty('--c', hintLook(t).c); b.dataset.k = hintLook(t).t; } else delete b.dataset.k;
}
function showRiver() {
  const ids = st ? C.river(st) : [], box = $('um-river-list');
  riverOrder = riverOrder.filter(id => ids.includes(id)); ids.forEach(id => { if (!riverOrder.includes(id)) riverOrder.push(id); });
  riverEls.forEach((b, id) => { if (!ids.includes(id)) { b.remove(); riverEls.delete(id); } });
  riverOrder.forEach(id => { if (riverEls.has(id)) return; const b = document.createElement('button'); b.type = 'button'; b.appendChild(tileImg(id)); b.addEventListener('click', () => tapRiver(id)); riverEls.set(id, b); box.prepend(b); box.scrollTop = 0; });
  const last = riverOrder[riverOrder.length - 1]; let first = null;
  riverEls.forEach((b, id) => { b.classList.toggle('last', id === last); mateMark(b, id); });
  [...box.children].some(b => b.classList.contains('mate') && (first = b)); if (first) box.scrollTop = Math.max(0, first.offsetTop - box.offsetTop - 20);   // 光った捨て牌が見えるところまで動かす
}
let fieldOpen = false;
function closeField() { if (fieldOpen) closePanel(); }
function showField() {
  const ids = st ? C.river(st) : []; if (!ids.length) { toast(L10('まだ捨て牌がありません', 'No discards yet')); return; }
  const box = document.createElement('div'); box.className = 'um-grid sk-field';
  [...riverOrder].reverse().forEach(id => { const b = document.createElement('button'); b.type = 'button'; b.appendChild(tileImg(id)); mateMark(b, id); b.addEventListener('click', () => { if (meshes.has(id)) tapRiver(id); }); box.appendChild(b); });
  panel(L10('捨て牌', 'Discards'), box, [[L10('閉じる', 'Close'), closePanel]]); fieldOpen = true; onClose = () => { fieldOpen = false; };
}

const spot = e => { const r = $('um-canvas').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function pointerMove(e) {
  if (!st || !view.main) return;
  const [x, y] = spot(e);
  if (drag) { if (e.pointerId === drag.pid) moveDrag(x, y); return; }
  if (e.pointerType === 'mouse') { moveLens(x, y, false); return; }
  if (!press) return;
  if (Math.hypot(x - press.x, y - press.y) > 8) press.moved = true;
  moveLens(x, y, true);
}
// ===== 手牌の並べ替え（いつでもできる。ためている組は、組ごと動く） =====
const dragged = id => !!drag && drag.moved && drag.ids.includes(id);
// 組の途中には入れない：近いほうの端へずらす
function snap(l, i) { const k = i > 0 && i < l.length && keepOf(l[i - 1]); if (!k || !k.includes(l[i])) return i; const a = l.findIndex(n => k.includes(n)), z = a + l.filter(n => k.includes(n)).length; return i - a < z - i ? a : z; }
function followDrag(g, id, s) { tween(g, { p: new THREE.Vector3(drag.px + (drag.ids.indexOf(id) - drag.at) * (view.tile + 3), -drag.py + view.tile * .2, 90), q: s.q, s: s.s * 1.06 }, 50); }
function moveDrag(x, y) {
  drag.px = x; drag.py = y;
  const first = !drag.moved;
  if (first) { if (Math.hypot(x - drag.x, y - drag.y) < 9) return; drag.moved = true; fresh = []; hideLens(); }
  const rest = order.filter(n => !drag.ids.includes(n)), slots = [...handSpots().entries()]; let to = 0, bd = Infinity;
  slots.forEach(([id, s], i) => { const up = picked(id) ? view.tile * .16 : 0, d = Math.hypot(s.p.x - x, (-s.p.y + up - y) * 1.5); if (d < bd) { bd = d; to = i; } });
  const at = snap(rest, Math.max(0, Math.min(rest.length, to - drag.at)));
  const now = [...rest.slice(0, at), ...drag.ids, ...rest.slice(at)], moved = first || now.join() !== order.join(); order = now;
  if (moved) layoutHand(140); else { const spots = new Map(slots); drag.ids.forEach(id => followDrag(hand.get(id), id, spots.get(id))); }   // 並びが変わったときだけ、ほかの牌を動かす
}
function endDrag(e) {
  const d = drag; if (e.pointerId !== d.pid) return; drag = null;
  if (d.moved) { play('tap'); layoutHand(160); } else if (e.type === 'pointerup' && !$('um-poem').classList.contains('on')) tapHand(d.id);
}
function pointerUp(e) { if (drag) { endDrag(e); return; } const p = press; press = null; if (e.pointerType === 'mouse' || !p) return; hideLens(); if (e.type === 'pointerup' && !p.moved && performance.now() - p.t < 280) tapTable(p.x, p.y); }
function pointerDown(e) {
  if (!st || !view.main || drag) return;
  const [x, y] = spot(e);
  if (y >= view.handTop - view.tile * .1) {
    let best = null, bd = Infinity;
    hand.forEach((g, id) => { const dx = Math.abs(g.position.x - x), dy = Math.abs(-g.position.y - y); if (dx < view.tile * .56 && dy < view.tile * TH * .62 && dx + dy < bd) { bd = dx + dy; best = id; } });
    if (best != null) {
      const ids = keepOf(best) || [best]; drag = { id: best, ids: [...ids], at: ids.indexOf(best), x, y, px: x, py: y, pid: e.pointerId, moved: false };
      try { $('um-canvas').setPointerCapture(e.pointerId); } catch (err) { /* 使えなくてもよい */ }
    }
    return;
  }
  if ($('um-poem').classList.contains('on')) return;   // そろった人を見せている間のタップは「先へ進む」だけ
  if (e.pointerType === 'mouse') { tapTable(x, y); return; }
  press = { x, y, t: performance.now(), moved: false };
  try { $('um-canvas').setPointerCapture(e.pointerId); } catch (err) { /* 使えなくてもよい */ }
  moveLens(x, y, true);
}
function tapTable(x, y) {
  if (!st) return;
  const hit = rayAt(x, y).intersectObjects([...meshes.values()].map(g => g.userData.body), false)[0]; if (!hit) return;
  const id = hit.object.userData.id; if (C.riverOwner(st, id) >= 0) { if (st.phase === 'turn' && ask) tapRiver(id); return; }
  const seat = st.players.findIndex(p => p.groups.some(g => g.m.includes(id))); if (seat >= 0) showSeat(side(seat));
}
function keyDown(e) {
  if (!document.body.classList.contains('game-active') || !$('um-panel').classList.contains('hidden') || !ask) return;
  if (ss.goal) {
    const next = goalLeft()[0], on = e.target.closest && e.target.closest('button');
    if (next && ['ArrowRight', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); tapGoal(next); } else if (!next && ss.goal.btn && !on && ['Enter', ' '].includes(e.key)) { e.preventDefault(); doGoal(); }
    return;
  }
  if (e.key === 'Enter' || e.key === ' ') { if (e.target.closest && e.target.closest('button')) return; if (picks.length > 1) { e.preventDefault(); lay(); } }
  else if (st.phase === 'turn' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { const { old, neu } = handOrder(), l = [...old, ...neu], i = l.indexOf(picks[0]); e.preventDefault(); picks = [l[i < 0 ? 0 : (i + (e.key === 'ArrowRight' ? 1 : l.length - 1)) % l.length]]; refreshAsk(); }
  else if (e.key === 'Escape') reset();
}

// ===== 動物のひとこと =====
const LINES = { meld: [L10('やった！', 'Yes!'), L10('そろった！', 'Got them!'), L10('いただき！', 'Mine!'), L10('よしっ！', 'All right!')], join: [L10('つながった！', 'Connected!'), L10('まだまだ！', 'More to come!')], trio: [L10('セットだ！', 'It’s a set!'), L10('どうだ！', 'How’s that?'), L10('ためておいたんだ！', 'I was saving these!')], claim: [L10('もらった！', 'I’ll take it!'), L10('早取り！', 'Quick grab!'), L10('それ、ほしかった！', 'I wanted that!')], robbed: [L10('しまった！', 'Oh no!'), L10('あっ、それは…', 'Ah, that one…'), L10('くやしい〜', 'So close…')], reach: [L10('あと1種類！', 'One kind to go!'), L10('ふっふっふ', 'Heh heh heh'), L10('もうすぐだ…', 'Almost there…')], praise: [L10('おみごと', 'Well done'), L10('やるね！', 'Nice one!'), L10('うーん…', 'Hmm…'), L10('なかなか！', 'Not bad!')], toss: [L10('これはいらない', 'Don’t need this'), L10('うーん…', 'Hmm…'), L10('これでどうだ', 'How about this?'), L10('えいっ', 'There!')], win: [L10('上がり！', 'I’m out!'), L10('やったー！', 'Hooray!')] };
const bubbleEls = [];
function bubbleEl(i) { if (bubbleEls[i]) return bubbleEls[i]; let box = $('um-bubbles'); if (!box) { box = document.createElement('div'); box.id = 'um-bubbles'; $('game-section').appendChild(box); } const b = document.createElement('div'); b.className = 'um-bubble'; box.appendChild(b); return (bubbleEls[i] = b); }
function placeBubble(i, b) { const r = $(`um-plate-${i}`).getBoundingClientRect(), o = $('game-section').getBoundingClientRect(), cx = r.left - o.left + r.width / 2, half = b.offsetWidth / 2, x = Math.max(half + 4, Math.min(o.width - half - 4, cx)); b.style.left = `${x}px`; b.style.top = `${r.bottom - o.top + 7}px`; b.style.setProperty('--tail', `${cx - x}px`); }
function speak(seat, kind, ms = 1500) { const i = side(seat); if (!i || !st) return; const l = LINES[kind], b = bubbleEl(i); b.textContent = l[Math.floor(Math.random() * l.length)]; b.className = 'um-bubble'; placeBubble(i, b); void b.offsetWidth; b.classList.add('on'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('on'), ms / speed); }
function think(seat, on) { const i = side(seat); if (!i) return; const b = bubbleEl(i); clearTimeout(b._t); if (on) { b.innerHTML = '<i></i><i></i><i></i>'; b.className = 'um-bubble dots'; placeBubble(i, b); void b.offsetWidth; b.classList.add('on'); } else { if (b.classList.contains('dots')) b.classList.remove('on'); } }
const hushAll = () => bubbleEls.forEach(b => { if (b) { clearTimeout(b._t); b.classList.remove('on'); } });

// 決まった時間だけ待つ。画面をタップすると先へ進む
async function orTap(ms) { let skip; const tapped = new Promise(r => { skip = r; }), box = $('game-section'); setTimeout(() => box.addEventListener('pointerdown', skip), 250); await Promise.race([sleep(ms), tapped]); setTimeout(() => box.removeEventListener('pointerdown', skip), 260); }

// ===== 2人がそろったとき =====
async function celebrate(ev, before, my) {
  const seat = ev.who, mine = isMe(seat), s = C.score(st, seat), gain = s.total - before.total, el = $('um-poem'), quick = ev.type === 'claim';
  const size = ev.type === 'join' ? 0 : ev.tiles.length, trio = C.setBonus(size), newKinds = KEYS.filter(k => s.counts[k] && !before.counts[k]), two = ev.type === 'join' ? [ev.tiles[ev.tiles.length - 1]] : ev.tiles;
  const gs = two.map(id => { const g = meshes.get(id) || handToTable(id); showFace(g); g.userData.flat = false; return g; });
  $('um-toast').classList.remove('on'); play(quick ? 'claim' : 'meld'); think(seat, false);
  if (!mine) { speak(seat, quick ? 'claim' : ev.type === 'join' ? 'join' : ev.tiles.length > 2 ? 'trio' : 'meld', 1700); }
  else [1, 2, 3].forEach(k => { if (Math.random() < .35) speak(seatAt(k), 'praise', 1600); });
  layoutHand();
  await Promise.all(gs.map((g, i) => tween(g, gs.length > 2 ? showPose((i - (gs.length - 1) / 2) * (gs.length > 3 ? .66 : .84), gs.length > 3 ? .62 : .8) : showPose(gs.length < 2 ? 0 : i ? .53 : -.53), 380, { arc: 1 }))); alive(my);
  if (mine) {
    const v = view.main, p = gs.reduce((a, g) => a.add(g.position), new THREE.Vector3()).multiplyScalar(1 / gs.length).project(cam), x = (p.x + 1) / 2 * v.w, y = (1 - p.y) / 2 * v.h + view.h - v.y - v.h;
    if (quick) { play('quick'); await Promise.race([quickFx(x, y), new Promise(r => setTimeout(r, 1500))]); alive(my); }
    play('self'); sakura(x, y, gs.length > 2 ? 2 : 1); await sleep(450); alive(my);
  }
  const rel = l => `<div class="sk-found"><span>${face(l.a)}<i>${nameR(l.a)}</i></span><span class="sk-mid">${pill(l)}<small>${ruby(l.label)}</small></span><span>${face(l.b)}<i>${nameR(l.b)}</i></span></div>${tale(l)}`;
  el.classList.toggle('many', ev.links.length > 2);
  el.innerHTML = `${mine ? L10('<div class="um-self">🌸 よくぞ発見しました！ 🌸</div>', '<div class="um-self">🌸 Well found! 🌸</div>') : ''}<div class="um-poem-who">${faces[seat].icon} ${who(seat)}${quick ? L10(' もらった！', ' took it!') : ''} <b>${L10('＋', '+')}${pts(gain)}</b>${quick ? L10(`<span class="um-quick">⚡ 早取り ＋${QUICK_BONUS}点</span>`, `<span class="um-quick">⚡ Quick grab +${QUICK_BONUS}</span>`) : ''}${trio ? L10(`<span class="um-quick sk-trio">${size}人セット ＋${trio}点</span>`, `<span class="um-quick sk-trio">Set of ${size} +${trio}</span>`) : ''}${ev.type === 'join' ? L10(`<span class="um-quick sk-trio">つなげた ＋${JOIN_BONUS}点</span>`, `<span class="um-quick sk-trio">Added on +${JOIN_BONUS}</span>`) : ''}</div>${ev.links.map(rel).join('')}${newKinds.length ? `<div class="sk-new">${newKinds.map(k => L10(`<b style="--c:${KINDS[k].color}">「${KINDS[k].name}」のスタンプ！</b>`, `<b style="--c:${KINDS[k].color}">New stamp: ${KINDS[k].name}!</b>`)).join('')}<small>${s.kinds >= WIN_KINDS ? L10('上がれます！', 'You can go out!') : L10(`あと${WIN_KINDS - s.kinds}種類で上がり`, `${WIN_KINDS - s.kinds} more kind${WIN_KINDS - s.kinds === 1 ? '' : 's'} to go out`)}</small></div>` : ''}`;
  el.classList.add('on'); plates();
  if (mine && ss.kind !== 'practice') ev.links.forEach(l => { if (!opt.found.includes(l.key)) opt.found.push(l.key); });
  await orTap(mine ? 3000 + ev.links.length * 700 : 1900 + ev.links.length * 300);
  el.classList.remove('on'); alive(my);
  layoutTable(280); sndClack(side(seat), .22); if (gs.length > 1) sndClack(side(seat), .3, .8); if (gs.length > 2) sndClack(side(seat), .38, .8);
  await sleep(mine ? 220 : 140); alive(my);
  const near = C.oneAway(st, seat);
  if (near && !reached.has(seat)) { reached.add(seat); play('reach'); toast(mine ? L10('あと1種類で上がり！', 'One more kind to go out!') : L10(`${who(seat)}は、あと1種類で上がり！`, `${who(seat)} needs just one more kind to go out!`), 2000); if (!mine) setTimeout(() => { if (my === run) speak(seat, 'reach', 1800); }, 500); } else if (!near) reached.delete(seat);
  plates();
}

// ===== 1局の流れ =====
async function showDraw(my) {   // 番の人が引いた牌
  const seat = st.turn, got = st.drew, sd = side(seat); syncWall(); plates();
  if (!sd) { leanTo(null); fresh = [...fresh.filter(id => st.players[me].hand.includes(id)), ...got]; layoutHand(240); got.forEach((id, k) => sndDraw(0, k * .09)); if (got.length && !st.wall.length) toast(L10('山がなくなりました。あとは手牌だけで続けます', 'The wall is empty. Play on with the tiles in your hand'), 2400); return; }
  leanTo(sd); say(L10(`${who(seat)}の番です…`, `${who(seat)}’s turn…`)); think(seat, true); got.forEach((id, k) => { sndDraw(sd, k * .09); if (!meshes.has(id)) addTable(id, false, wallPose()); }); layoutTable(220); await sleep(230); alive(my);
}
// 出せたのに出さなかった関係を覚えておく。同じ関係は、見つけやすかったほう（手牌どうし → 早取り → つなげる → 捨て牌）を残す
const EASY = Object.keys(WHERE);
function notePassed() { chances(st, me).forEach(([l, w]) => { const o = passed.get(l.key); if (!o || EASY.indexOf(w) < EASY.indexOf(o[1])) passed.set(l.key, [l, w]); }); }
// 後から自分で出せたものは除く
function lostLinks() { const got = new Set(linksOf(me).map(l => l.key)); return [...passed.values()].filter(([l]) => !got.has(l.key)).sort((a, b) => EASY.indexOf(a[1]) - EASY.indexOf(b[1]) || b[0].pts - a[0].pts); }
function lostHtml() {
  const l = lostLinks(), row = ([x, w]) => relRow(x, { link: true, why: WHERE[w] }), SHOW = 5;
  if (!l.length) return L10('<h3 class="um-sub">出せたのに、出さなかった関係</h3><p class="um-note">ありません。全部見つけました！</p>', '<h3 class="um-sub">Connections you could have played</h3><p class="um-note">None. You found them all!</p>');
  return `<h3 class="um-sub">${L10(`出せたのに、出さなかった関係（`, `Connections you could have played (`)}${l.length}${L10('）', ')')}</h3><ul class="sk-rels">${l.slice(0, SHOW).map(row).join('')}</ul>${l.length > SHOW ? L10(`<details class="sk-more"><summary>ほかの${l.length - SHOW}つも見る</summary><ul class="sk-rels">${l.slice(SHOW).map(row).join('')}</ul></details>`, `<details class="sk-more"><summary>See the other ${l.length - SHOW}</summary><ul class="sk-rels">${l.slice(SHOW).map(row).join('')}</ul></details>`) : ''}`;
}
async function playRound(my) {
  await showDraw(my);
  while (!st.over) {
    const act = await ss.step(st, askMe); alive(my); if (act == null) return;
    const actor = act[0] === 'q' ? Number(act.split('.')[1]) : st.turn, before = C.score(st, actor);
    if (st.phase === 'turn' ? st.turn === me && (act[0] === 'd' || act[0] === 'w') : st.last.from !== me && actor !== me && (act === 'p' || ss.kind === 'cpu')) notePassed();
    const ev = C.apply(st, act);
    if (!ev) { console.error('[soukanzu] 使えない操作', act); return; }
    think(actor, false);
    if (ev.type === 'win') break;
    if (ev.type === 'discard') {   // 卓の上へ大きく見せる（場へ置くのは、だれももらわなかったとき）
      const n = ev.tiles[0], sd = side(ev.who), g = isMe(ev.who) ? handToTable(n) : meshes.get(n); showFace(g); g.userData.flat = false; lastSpot = g; sndSlide(sd); $('sk-hints').innerHTML = '';
      if (!sd) { fresh = []; layoutHand(); say(''); } else { if (Math.random() < .22) speak(ev.who, 'toss', 1100); const can = hintOn() && C.claimers(st).includes(me); say(ss.goal ? L10(`${who(ev.who)}が「${nm(n)}」を捨てました`, `${who(ev.who)} discarded ${nm(n)}`) : can ? L10(`${who(ev.who)}が捨てた「${nm(n)}」と関係のある人がいます。光った手牌をタップ！`, `Someone in your hand is connected to ${nm(n)}, discarded by ${who(ev.who)}. Tap the glowing tile!`) : hintOn() ? L10(`${who(ev.who)}が「${nm(n)}」を捨てました`, `${who(ev.who)} discarded ${nm(n)}`) : L10(`${who(ev.who)}が捨てました。関係のある人がいれば、手牌をタップ！`, `${who(ev.who)} discarded a tile. If anyone in your hand is connected, tap them!`)); layoutTable(); }
      await tween(g, showPose(), sd ? 260 : 220, { arc: 1 }); alive(my); continue;
    }
    const from = lastSpot; lastSpot = null; say('');
    if (ev.type === 'pass') { layoutTable(240); sndClack(side(ev.who), .2); plates(); lensHint(); await sleep(90); if (from) from.userData.flat = true; }
    else { if (ev.type === 'claim') { speak(ev.from, 'robbed', 1700); } await celebrate(ev, before, my); }
    alive(my); leanTo(null); if (!st.over && st.phase === 'turn') await showDraw(my);
  }
}
function clearTable() {
  tweens.forEach(t => t.done()); tweens.clear();
  if (scene) { meshes.forEach(g => scene.remove(g)); signs.forEach(g => scene.remove(g)); hand.forEach(g => hud.remove(g)); }
  meshes.clear(); signs.clear(); hand.clear(); passed.clear(); riverOrder = []; order = []; drag = null; fresh = []; picks = []; keeps = []; if (ask) { clearInterval(ask.t); ask = null; } lastSpot = null; reached.clear(); press = null; stampKey = ''; stopFx(); hushAll(); leanTo(null); if (st) hideLens();
  buttons([]); say(''); $('sk-hints').innerHTML = ''; $('sk-clock').textContent = ''; $('um-poem').classList.remove('on'); mustAnswer = false; $('um-panel').classList.add('hidden'); fieldOpen = false; onClose = null;
}
async function deal(my) {
  clearTable(); st = ss.table || C.newGame({ seed: ss.seed, deck: ss.deck, humans: ss.humans, first: ss.first });
  setScenery(); syncWall(); plates(); showStamps(); fresh = [...(st.turn === me ? st.drew : [])]; say(''); resize(); play('start');
  $('um-poem').innerHTML = ss.goal ? `<div class="um-round-title">${L10(`練習`, `Practice`)}</div><div class="um-poem-en">${ruby(L10('光っている牌をタップしていこう', 'Tap the glowing tiles'))}</div>` : `<div class="um-round-title">${L10(`関係をさがせ！`, `Find the connections!`)}</div><div class="um-poem-en">${ruby(L10('点が一番高い人の勝ち！', 'The highest score wins!'))}<br>${ruby(L10(`だれかが${WIN_KINDS}種類の関係をそろえて上がると、終わり`, `The game ends when someone collects ${WIN_KINDS} kinds and goes out`))}</div>`; $('um-poem').classList.add('on');
  hand.forEach(g => hud.remove(g)); hand.clear();      // resize が置いた手牌を、配る動きつきで置き直す
  const moves = []; for (let k = 0; k < HAND; k++) for (let i = 1; i < 4; i++) { const h = st.players[seatAt(i)].hand; if (h[k] != null) moves.push(tween(addTable(h[k], false, wallPose()), handPose(i, k, HAND), 420, { arc: 1.5, delay: (k * 3 + i) * 34 })); }
  layoutHand(700); await Promise.all(moves); await sleep(ss.goal ? 1200 : 700); alive(my); $('um-poem').classList.remove('on');
  if (!opt.moveSeen && !ss.goal) { opt.moveSeen = 1; saveOpt(); toast(L10('手牌は、いつでも動かせます', 'You can rearrange your hand at any time'), 3000); }
}
// 練習の終わり。成績や、見つけた関係には入れない
async function endPractice(my) {
  plates(); say(''); buttons([]); leanTo(null); opt.drill = 1; saveOpt();
  play('win'); toast(L10('できました！', 'Well done!'), 2600, 'win'); fireworks(); await orTap(2800); alive(my);
  panel(L10('練習は終わりです！', 'Practice complete!'), L10(`<ul class="sk-learned">${LEARNED.map(t => `<li>${ruby(t)}</li>`).join('')}</ul><h3 class="um-sub">対戦の前に</h3><ul class="rules-list">${BEFORE.map(t => `<li>${ruby(t)}</li>`).join('')}</ul>`, `<ul class="sk-learned">${LEARNED.map(t => `<li>${ruby(t)}</li>`).join('')}</ul><h3 class="um-sub">Before you play</h3><ul class="rules-list">${BEFORE.map(t => `<li>${ruby(t)}</li>`).join('')}</ul>`),
    [[L10('対戦を始める', 'Start a game'), () => launch(cpuSession()), 'main'], [L10('もう一度練習', 'Practice again'), ss.again], [L10('最初の画面に戻る', 'Back to the title screen'), quit]], true);
}
// 対戦後のふり返り。点数や勝ち負けには関係しない。戻り値は、結果の画面に出す1行
async function quiz(my) {
  const mine = linksOf(me), others = [0, 1, 2, 3].filter(i => i !== me).flatMap(linksOf), people = st.pairs.flatMap(l => [l.a, l.b]);
  const list = makeQuiz({ mine, others, lost: lostLinks().map(([l]) => l), people, miss: opt.miss }); let good = 0;
  for (let i = 0; i < list.length; i++) {
    const { link, who: a, answer, choices } = list[i], title = L10(`ふり返り ${i + 1}/${list.length}`, `Review ${i + 1}/${list.length}`);
    const head = `<p class="sk-ask">${face(a)}<span><b>${nameR(a)}</b>${ruby(askText(link.kind))}</span></p>`;
    const body = document.createElement('div'), box = document.createElement('div'); body.innerHTML = head; box.className = 'sk-choices'; body.appendChild(box);
    const got = await new Promise(done => {
      choices.forEach(n => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `${face(n)}<span>${nameR(n)}</span>`; b.addEventListener('click', () => done(n)); box.appendChild(b); });
      panel(title, body, [[L10('飛ばす', 'Skip'), () => done(null)]], true);
    });
    alive(my); if (got == null) return '';
    const ok = got === answer; if (ok) good++; play(ok ? 'meld' : 'miss');
    opt.miss = opt.miss.filter(k => k !== link.key); if (!ok) opt.miss.push(link.key); saveOpt();
    await new Promise(done => {
      panel(title, `${head}<p class="sk-judge ${ok ? 'ok' : 'ng'}">${ok ? L10('⭕ 正解！', '⭕ Correct!') : L10(`❌ 正解は、${nameR(answer)}`, `❌ The answer is ${nameR(answer)}`)}</p>${relList([link])}`, [[i < list.length - 1 ? L10('次の問題', 'Next question') : L10('結果を見る', 'See the results'), done, 'main']], true);
    });
    alive(my);
  }
  return list.length ? `<p class="um-note">${good === list.length ? '🎉 ' : ''}${L10(`ふり返り`, `Review:`)} ${list.length}${L10(`問中`, ` questions, `)} <b>${good}${L10(`問`, ``)}</b>${L10(`正解`, ` correct`)}${good < list.length ? L10('。まちがえた関係は、次に出やすくなります', '. The ones you missed will come up more often') : L10('！', '!')}</p>` : '';
}
async function match(my) {
  try {
    await deal(my); await playRound(my); alive(my); if (!st.over) return; if (ss.kind === 'practice') { await endPractice(my); return; }
    plates(); say(''); buttons([]);
    const champs = C.champions(st), won = champs.includes(me), lost = !won && champs.length > 0, mine = C.score(st, me).total, best = opt.best; if (mine > best) opt.best = mine; saveOpt();
    if (st.ended === 'win' && !isMe(st.winner)) speak(st.winner, 'win', 2600);
    leanTo(null);
    play(won ? 'win' : lost ? 'bolt' : 'start');
    if (lost) { toast(L10('ここまでじゃ！', 'It’s over!'), 2600, 'lose'); bolt(view.w / 2, view.h * .5); await sleep(1500); alive(my); play('lose'); await sleep(900); alive(my); }
    if (won) { toast(L10('お見事です！', 'Splendid!'), 3600, 'win'); fireworks(); await orTap(3800); alive(my); }
    await sleep(400); alive(my);
    const review = await quiz(my); alive(my);
    const order = [0, 1, 2, 3].sort((a, b) => C.score(st, b).total - C.score(st, a).total || (b === st.winner) - (a === st.winner));
    const table = order.map(i => { const s = C.score(st, i); return `<section class="${isMe(i) ? 'me' : ''}"><h3>${faces[i].icon} ${who(i)} <b>${pts(s.total)}</b></h3>${breakdown(s)}</section>`; }).join('');
    const btns = [...(ss.again ? [[L10('もう一度', 'Play again'), ss.again, 'main']] : []), [L10('最初の画面に戻る', 'Back to the title screen'), quit]];
    panel(won ? L10('お見事です！', 'Splendid!') : lost ? L10('ここまでじゃ！', 'It’s over!') : L10('引き分け', 'Draw'), `<p class="um-note">${ruby(`${st.ended === 'win' ? L10(`${who(st.winner)}の上がり`, `${who(st.winner)} went out`) : L10('だれも上がりませんでした', 'No one went out')}${champs.length ? `${L10(`。点の一番は、`, `. Top score: `)}${champs.map(who).join(L10('と', ' and '))}${L10(`です`, ``)}` : ''}`)}</p><p class="um-note">${mine > best ? L10('🎉 自己最高記録！', '🎉 New best score!') : L10(`自己最高 ${pts(opt.best)}`, `Your best: ${pts(opt.best)}`)}</p>${review}${ss.kind === 'net' && !ss.again ? L10('<p class="um-note">部屋を作った人が「もう一度」を押すと、続けて遊べます</p>', '<p class="um-note">When the person who made the room presses “Play again”, you can keep playing</p>') : ''}<div class="um-results">${table}</div><h3 class="um-sub">${L10(`あなたが見つけた関係（歌人は、タップで解説ページへ）`, `Connections you found (tap a poet for their page)`)}</h3>${relList(linksOf(me), { link: true })}${lostHtml()}<p class="um-met">${metText()}</p>`, btns, true);
  } catch (e) { if (!(e instanceof Stop)) throw e; }
}

// ===== はじめる・やめる =====
const metText = () => { const n = ALL.filter(l => opt.found.includes(l.key)).length; return n >= ALL.length ? L10(`🎉 ${ALL.length}の関係を、すべて見つけました！`, `🎉 You have found all ${ALL.length} connections!`) : L10(`これまでに見つけた関係 <b>${n}</b>/${ALL.length}`, `Connections found so far: <b>${n}</b>/${ALL.length}`); };
function showMet() { $('um-met-text').innerHTML = metText(); $('um-met-bar').style.width = `${ALL.filter(l => opt.found.includes(l.key)).length / ALL.length * 100}%`; }
async function launch(session) {
  ss = session; me = session.seat; const my = ++run;
  if (session.kind === 'net') { faces = ANIMALS; names = ANIMALS.map((a, i) => a.name + (session.humans[i] ? '' : L10('（CPU）', ' (CPU)'))); }
  else { const mine = ANIMALS.find(a => a.key === opt.animal) || ANIMALS[1]; faces = [mine, ...ANIMALS.filter(a => a !== mine)]; names = faces.map(a => a.name); }
  if (!renderer) { try { initGL(); } catch (e) { console.error(e); renderer = null; alert(L10('この端末・ブラウザでは 3D 表示（WebGL）が使えません。', '3D display (WebGL) is not available on this device or browser.')); quit(); return; } requestAnimationFrame(frame); }
  await loadPics(session.people || C.pickDeck(session.deck).flatMap(l => [l.a, l.b])); if (my !== run) return;
  game = { season: opt.season || seasonNow() };
  $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); document.body.classList.add('game-active'); window.scrollTo(0, 0); syncViewport();
  match(my);
}
// ふり返りでまちがえた関係のうち、今の48人の中にいる2人
function missedPair() { const s = new Set(C.pickDeck(opt.deck).flatMap(l => [l.a, l.b])), l = ALL.filter(x => opt.miss.includes(x.key) && s.has(x.a) && s.has(x.b)); if (!l.length) return []; const x = l[Math.floor(Math.random() * l.length)]; return [x.a, x.b]; }
// CPU戦の進め方（オンラインは js/soukanzu-net.js が同じ形のものを作る）
function cpuSession() {
  const level = opt.level;
  return {
    kind: 'cpu', seat: 0, seed: Math.floor(Math.random() * 2 ** 31), deck: opt.deck, first: missedPair(), level, humans: [true, false, false, false], limit: 0, again: () => launch(cpuSession()),
    async step(s, askFn) {
      if (s.phase === 'turn') { if (s.turn === 0) return askFn(); await sleep(420 + Math.random() * 420); return CPU.choose(s, s.turn, level); }
      const c = C.claimers(s); let act = null;
      if (s.last.from === 0) await sleep(260);
      else if (c.includes(0)) { act = await Promise.race([askFn(), sleep(CLAIM_MS[level] * (hintOn() ? 2 : 1))]); askFn.cancel(); if (act === 'p') act = null; }
      else await sleep(hintOn() ? 650 : CLAIM_MS[level]);
      if (!act) for (const i of c) if (i) { act = CPU.claim(s, i, level); if (act) break; }
      return act || 'p';
    },
  };
}
const drillSession = () => practiceSession({ sleep, again: () => launch(drillSession()) });
const start = () => begin($('start-btn'), cpuSession), drill = () => begin($('sk-drill-btn'), drillSession);
async function begin(btn, make) {
  if (btn.disabled) return; const label = btn.innerHTML; btn.disabled = true; btn.textContent = L10('準備中…', 'Loading…'); tileAudio(); stopNet();
  try { await launch(make()); } catch (e) { console.error(e); alert(L10('データを読み込めませんでした。ページを読み込み直してください。', 'The data could not be loaded. Please reload the page.')); quit(); } finally { btn.disabled = false; btn.innerHTML = label; }
}
function quit() {
  run++; if (renderer) clearTable(); st = null; stopNet(); hushSound(); document.body.classList.remove('game-active');
  $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); window.scrollTo(0, 0); showMet(); showDrill();
}
// 「練習」の入口：まだ遊んだことのない人には大きく、練習や対戦をした人には小さく出す
function showDrill() { $('sk-drill').classList.toggle('first', !opt.drill && !opt.found.length); }
const gv = gameViewport({ relayout: () => syncViewport(), css: `
html.gv:has(#game-section[data-season="spring"]), html.gv body.game-active:has(#game-section[data-season="spring"]) { background: #f3b9cb !important; }
html.gv:has(#game-section[data-season="summer"]), html.gv body.game-active:has(#game-section[data-season="summer"]) { background: #2d6a6a !important; }
html.gv:has(#game-section[data-season="autumn"]), html.gv body.game-active:has(#game-section[data-season="autumn"]) { background: #d98b4b !important; }
html.gv:has(#game-section[data-season="winter"]), html.gv body.game-active:has(#game-section[data-season="winter"]) { background: #a9bfd4 !important; }
html.gv #um-top { padding-top: 4px; }` });
function syncViewport() { gv.sync(); resize(); }

// ===== 先に24組を見て覚える・関係の図鑑 =====
let book = 'deck';
async function openStudy(kind, btn) {
  const label = btn.innerHTML; btn.disabled = true; btn.textContent = L10('準備中…', 'Loading…'); book = kind;
  try { if (kind === 'deck') await loadPics(C.pickDeck(opt.deck).flatMap(l => [l.a, l.b])); } finally { btn.disabled = false; btn.innerHTML = label; }
  renderStudy(); $('um-swap-msg').textContent = ''; document.documentElement.style.overflow = 'hidden'; $('um-study').showModal(); $('um-study-body').scrollTop = 0;
}
function renderStudy() {
  const list = $('um-study-list'), deck = book === 'deck'; list.textContent = '';
  $('um-study-title').innerHTML = ruby(deck ? L10('使う24組を見て覚えよう', 'Study the 24 pairs in play') : L10(`関係の図鑑（${ALL.length}の関係）`, `All Connections (${ALL.length})`)); $('sk-deck-only').hidden = !deck; $('um-study-start').hidden = !deck;
  if (!deck) list.insertAdjacentHTML('beforeend', L10('<p class="um-note">ゲームで見つけた関係には、✓が付きます。</p>', '<p class="um-note">Connections you have found in the game have a ✓.</p>'));
  const src = deck ? C.pickDeck(opt.deck) : ALL;
  KEYS.forEach(k => {
    const l = src.filter(x => x.kind === k); if (!l.length) return;
    list.insertAdjacentHTML('beforeend', `<h3 class="um-sub"><span style="color:${KINDS[k].color}">●</span> ${ruby(KINDS[k].name)}${L10('　', ': ')}${l.length}${deck ? L10('組', ' pairs') : ''}${L10(`（1つ`, ` (each `)}${pts(KINDS[k].pts)}${L10('）', ')')}</h3>`);
    if (!deck) { list.insertAdjacentHTML('beforeend', relList(l, x => ({ link: true, mark: opt.found.includes(x.key) ? 'got' : '' }))); return; }
    const grid = document.createElement('div'); grid.className = 'um-study-grid';
    l.forEach(x => { const c = document.createElement('div'), t = document.createElement('div'); c.className = 'um-study-card'; t.className = 'um-study-tiles'; [x.a, x.b].forEach(n => { const f = drawFace(n); f.setAttribute('aria-hidden', 'true'); t.appendChild(f); }); c.insertAdjacentHTML('beforeend', `<p class="sk-card-rel">${pill(x)} ${ruby(x.label)}</p>`); c.appendChild(t); c.insertAdjacentHTML('beforeend', [x.a, x.b].map(n => `<p class="sk-bio"><b>${PERSON[n].page ? `<a href="${PERSON[n].page}" target="_blank" rel="noopener">${nameR(n)}</a>` : nameR(n)}</b>${L10('　', '. ')}${ruby(PERSON[n].bio)}</p>`).join('')); grid.appendChild(c); });
    list.append(grid);
  });
}
// 別の24組に入れ替える：まだ見つけていない関係と、ふり返りでまちがえた関係が多い組み合わせを選ぶ
async function swapDeck() {
  let best = opt.deck, top = -1; for (let i = 0; i < 24; i++) { const d = 1 + Math.floor(Math.random() * 999999), v = C.pickDeck(d).filter(l => !opt.found.includes(l.key)).length + C.deckLinks(C.pickDeck(d)).filter(l => opt.miss.includes(l.key)).length * 2 + Math.random(); if (d !== opt.deck && v > top) { top = v; best = d; } }
  opt.deck = best; saveOpt(); await loadPics(C.pickDeck(best).flatMap(l => [l.a, l.b])); renderStudy(); const p = $('um-swap-msg'); p.textContent = ''; setTimeout(() => { p.textContent = L10('別の24組に入れ替えました。', 'Switched to 24 different pairs.'); }, 80);
}

// ===== 合言葉でオンライン対戦 =====
let net = null, entering = 0, inLobby = false; const word = $('sk-word'), join = $('sk-join'), werr = $('sk-word-err'), lobbyBox = $('sk-lobby');
function stopNet() { entering++; inLobby = false; if (net) { net.leave(); net = null; } if (lobbyBox.open) lobbyBox.close(); }
word.addEventListener('input', () => { join.disabled = !word.value.trim(); }); word.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && !join.disabled) { e.preventDefault(); enter(); } });
async function enter() {
  tileAudio(); stopNet(); const my = entering; join.disabled = true; werr.textContent = L10('つないでいます…', 'Connecting…');
  const over = t => { if (my !== entering) return; stopNet(); werr.innerHTML = ruby(t); join.disabled = !word.value.trim(); };
  try {
    const N = await import('./soukanzu-net.js?20270101-15'); if (my !== entering) return;
    const room = await N.enterRoom(word.value, opt.level, opt.deck, {
      lobby(s) {
        if (my !== entering) return; werr.textContent = ''; join.disabled = false;
        $('sk-lobby-body').innerHTML = `<p class="um-note">${s.host ? L10('同じ合言葉を、友だちにも入れてもらってください。空いた席には、コンピューターが入ります。', 'Ask your friends to enter the same password. The computer fills any empty seats.') : L10('部屋を作った人が始めるのを待っています。', 'Waiting for the person who made the room to start.')}</p><div class="sk-seats">${ANIMALS.map((a, i) => `<div class="${s.seats[i] ? 'in' : ''}"><i>${a.icon}</i><b>${a.name}</b><small>${i === s.me ? L10('あなた', 'You') : s.seats[i] ? L10('参加しています', 'Joined') : 'CPU'}</small></div>`).join('')}</div>`;
        $('sk-lobby-start').hidden = !s.host; $('sk-lobby-start').disabled = s.seats.filter(Boolean).length < 2; if (!inLobby) { inLobby = true; if (document.body.classList.contains('game-active')) return; lobbyBox.showModal(); }
      },
      start(session) { if (my !== entering) return; if (lobbyBox.open) lobbyBox.close(); launch(session); },
      note(seat, k) {
        if (my !== entering || !st) return; if (k === 'cpu') names[seat] = `${ANIMALS[seat].name}${L10('（CPU）', ' (CPU)')}`;
        if (k === 'host') { ss.again = null; names = ANIMALS.map(a => `${a.name}${L10('（CPU）', ' (CPU)')}`); toast(L10('部屋を作った人との通信が切れました。残りはコンピューターと続けます', 'Lost the connection to the person who made the room. The computer will play the rest'), 3000); } else toast(`${ANIMALS[seat].name}${k === 'away' ? L10('の通信が切れています', ' has lost connection') : k === 'ok' ? L10('がもどりました', ' is back') : L10('が抜けたので、コンピューターが代わります', ' has left, so the computer takes over')}`, 2400);
        if (st && !st.over) plates();
      },
      fail(w) { over({ full: L10('この合言葉の部屋は、いっぱいです。別の合言葉にしてください。', 'This room is full. Please use a different password.'), playing: L10('この合言葉の部屋は、対戦中です。少し待つか、別の合言葉にしてください。', 'A game is in progress in this room. Please wait a little or use a different password.'), version: L10('相手とゲームの版がちがいます。ページを読み込み直してください。', 'The other player has a different version of the game. Please reload the page.'), host: L10('部屋を作った人が抜けました。', 'The person who made the room has left.') }[w] || L10('つながりませんでした。通信を確かめて、もう一度ためしてください。', 'Could not connect. Check your connection and try again.')); },
    });
    if (my !== entering) room.leave(); else net = room;
  } catch (e) { console.warn(e); over(L10('つながりませんでした。通信を確かめて、もう一度ためしてください。', 'Could not connect. Check your connection and try again.')); }
}
join.addEventListener('click', enter);
$('sk-lobby-start').addEventListener('click', () => net && net.start()); $('sk-lobby-leave').addEventListener('click', stopNet); lobbyBox.addEventListener('cancel', e => { e.preventDefault(); stopNet(); });
window.addEventListener('pagehide', () => { if (net) net.leave(); });

// ===== ボタン =====
document.querySelectorAll('[data-opt]').forEach(row => {
  const key = row.dataset.opt, btns = [...row.querySelectorAll('button')], show = () => btns.forEach(b => { const on = b.dataset.v === (opt[key] || seasonNow()); b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); });
  if (!btns.some(b => b.dataset.v === opt[key])) { if (key === 'season') delete opt[key]; else opt[key] = btns[0].dataset.v; }
  btns.forEach(b => b.addEventListener('click', () => { opt[key] = b.dataset.v; saveOpt(); show(); if (key === 'sound') showSound(); })); row._show = show; show();
});
const showSpeed = () => { $('um-speed').innerHTML = L10(`<span class="um-speed-name">速さ </span>×${speed}`, `<span class="um-speed-name">Speed </span>×${speed}`); $('um-speed').setAttribute('aria-label', L10(`速さ ×${speed}`, `Speed ×${speed}`)); };
const showSound = () => { const on = opt.sound !== 'off', b = $('um-sound'); setSound(on); b.innerHTML = L10(`${on ? '🔊' : '🔇'}<i class="um-speed-name"> 音</i>`, `${on ? '🔊' : '🔇'}<i class="um-speed-name"> Sound</i>`); b.setAttribute('aria-label', `${L10(`音`, `Sound`)} ${on ? L10('あり', 'on') : L10('なし', 'off')}`); document.querySelector('[data-opt="sound"]')._show(); };
showSpeed(); showSound(); showMet(); showDrill(); saveOpt();
$('um-speed').addEventListener('click', () => { speed = opt.speed = speed === 1 ? 2 : 1; setSoundSpeed(speed); saveOpt(); showSpeed(); });
$('um-sound').addEventListener('click', () => { opt.sound = opt.sound === 'off' ? 'on' : 'off'; saveOpt(); showSound(); if (soundOn()) tileAudio(); });
$('start-btn').addEventListener('click', start); $('sk-drill-btn').addEventListener('click', drill);
$('um-study-btn').addEventListener('click', e => openStudy('deck', e.currentTarget)); $('sk-book-btn').addEventListener('click', e => openStudy('all', e.currentTarget));
$('um-swap').addEventListener('click', swapDeck); $('um-study-close').addEventListener('click', () => $('um-study').close()); $('um-study-start').addEventListener('click', () => { $('um-study').close(); start(); });
$('um-study').addEventListener('click', e => { if (e.target === $('um-study')) $('um-study').close(); });
$('um-study').addEventListener('close', () => { if ($('um-study').open) return; $('um-study-list').textContent = ''; document.documentElement.style.overflow = ''; showMet(); });
$('um-quit').addEventListener('click', () => panel(ss.goal ? L10('練習をやめますか？', 'Quit the practice?') : L10('ゲームをやめますか？', 'Quit the game?'), '', [[L10('やめる', 'Quit'), quit, 'main'], [L10('閉じる', 'Close'), closePanel]]));
$('um-rule').addEventListener('click', () => panel(L10('ルール', 'Rules'), $('sk-rule-src').innerHTML, [[L10('閉じる', 'Close'), closePanel]])); $('sk-all-btn').addEventListener('click', showAll);
$('um-field').addEventListener('click', showField);
[0, 1, 2, 3].forEach(i => $(`um-plate-${i}`).addEventListener('click', () => showSeat(i)));
$('um-canvas').addEventListener('pointerdown', pointerDown); $('um-canvas').addEventListener('pointermove', pointerMove); ['pointerup', 'pointercancel'].forEach(k => $('um-canvas').addEventListener(k, pointerUp));
$('um-canvas').addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hideLens(); }); $('um-canvas').addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('keydown', keyDown); window.addEventListener('resize', syncViewport); if (window.visualViewport) window.visualViewport.addEventListener('resize', syncViewport); syncViewport();
if (['localhost', '127.0.0.1'].includes(location.hostname)) window.SK = { get st() { return st; }, get ask() { return ask; }, get me() { return me; }, get view() { return view; }, get picks() { return picks; }, get keeps() { return keeps; }, get order() { return order; }, get drag() { return drag; }, lay, keep, get ss() { return ss; }, hand, C, CPU, opt, drawFace, loadPics, pics, tapHand, tapRiver, get passed() { return passed; }, lostLinks, quit, celebrate, launch, setSpeed: v => { speed = v; }, info: () => renderer.info };
