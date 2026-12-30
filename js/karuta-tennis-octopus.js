/* たこテニスのタコ。8本の足のうち、2本（くつをはいた太い足）で立ち、6本でラケットを持つ。
   足は1本ずつ、付け根から手先までの曲線を毎コマ作り直す（Tentacle）。ラケットの位置は、6本それぞれのバネ（stepArm）で目標を追いかけるので、しなって行きすぎてから止まる。
   いちばんの見せ場は、6枚の取り札を見せるポーズ（act='pose'）：体を丸めてためる → 6本を時間差で外へひらく → ラケットの取り札がこちらを向く。形は POSES と SPOTS。
   座標：前が +z、床が y=0、ラケットの番号は 0〜2 が x<0 の側（上・中・下）、3〜5 が x>0 の側。 */
import * as THREE from 'three';
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, TAU = Math.PI * 2;
export function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
export const RIM = ['#e8364f', '#f08a00', '#1f9d55', '#1e78d2', '#8b46c9', '#d6388f'];   // 6本のラケットのふちの色
const SKIN = new THREE.Color('#f0503c'), DARK = new THREE.Color('#d63a30'), PALE = new THREE.Color('#ffd9c4');
const skin = () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .38, clearcoat: .7, clearcoatRoughness: .25, sheen: .3, sheenColor: 0xffb0a0 });

/* ── ラケット ── 原点が持ち手、+y が先、+z が面の表。中心は R_C だけ先にある */
export const R_C = .92; const RX = .64, RY = .68, CW = 312, CH = 438, FUDA = { w: .84, h: .84 * 438 / 312 };
/* 札の字をくっきり見せる：札の絵は TS 倍の細かさで描いておき、画面の1点ごとに、少しずらした4か所を、1段細かい絵から読んで平均する。
   ふつうに貼ると、縮めるときに1段ぼけた絵が使われて、字がにじむ。平均は明るさの見た目（平方根）でとるので、細い線がうすくならない */
const TS = 2, crisp = m => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `
  vec2 cx = dFdx(vMapUv), cy = dFdy(vMapUv); vec3 sum = vec3(0.);
  sum += sqrt(texture2D(map, vMapUv + cx * .125 + cy * .375, -1.).rgb); sum += sqrt(texture2D(map, vMapUv - cx * .125 - cy * .375, -1.).rgb);
  sum += sqrt(texture2D(map, vMapUv + cx * .375 - cy * .125, -1.).rgb); sum += sqrt(texture2D(map, vMapUv - cx * .375 + cy * .125, -1.).rgb);
  sum *= .25; diffuseColor.rgb *= sum * sum;`); }; return m; };
/* 取り札の表。ほかのゲームの札（js/fuda-face.js の big・vcenter）と同じ寸法と計算で、絵として描く */
function drawFuda(c, torihuda) {
  const M = 15, cell = (CH - M * 2 - 16) / 5, fs = cell * .98, colW = (CW - M * 2 - 16) / 3, top = (CH - cell * 5) / 2 + 2; let ls = String(torihuda).split(/<br\s*\/?>/i).map(t => [...t.replace(/<[^>]+>/g, '').trim()]).filter(l => l.length); if (ls.length !== 3) { const a = ls.flat(); ls = [a.slice(0, 5), a.slice(5, 10), a.slice(10)]; }
  c.fillStyle = '#2b6a45'; c.fillRect(0, 0, CW, CH); c.fillStyle = '#fffdf5'; c.fillRect(M, M, CW - M * 2, CH - M * 2); c.fillStyle = '#16130f'; c.font = `500 ${fs}px "Kaisei HarunoUmi", serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  ls.forEach((l, k) => { const n = l.length, flat = n > 5 ? .86 : 1, pitch = n > 5 ? (cell * 4 + fs * (1 - flat)) / (n - 1) : cell, x = CW - M - 8 - colW * (k + .5), y0 = top + cell * .5 - fs * (1 - flat) / 2; l.forEach((t, i) => { c.save(); c.translate(x, y0 + pitch * i); c.scale(1, flat); c.fillText(t, 0, 0); c.restore(); }); });
}
/* 頭とのぶつかりを調べるための、ラケットの上の点（わく・ガット・持ち手） */
export const RACKET_PTS = [...Array.from({ length: 22 }, (_, i) => { const a = i / 22 * TAU; return v3(Math.cos(a) * (RX + .08), R_C + Math.sin(a) * (RY + .08), 0); }), ...Array.from({ length: 8 }, (_, i) => { const a = i / 8 * TAU; return v3(Math.cos(a) * RX * .55, R_C + Math.sin(a) * RY * .55, 0); }), v3(0, R_C, 0), v3(0, .3, 0), v3(0, .15, 0), v3(0, 0, 0), v3(0, -.2, 0)];
export function makeRacket(color, label = false) {
  const g = new THREE.Group(), rim = new THREE.MeshPhysicalMaterial({ color, roughness: .3, clearcoat: 1, emissive: color, emissiveIntensity: 0 }), add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  const hoop = add(new THREE.TorusGeometry(1, .085, 10, 40), rim, 0, R_C, 0); hoop.scale.set(RX, RY, .7);
  const net = canvasTex(128, 128, (c, w) => { c.strokeStyle = '#fff'; c.lineWidth = 3; for (let i = 4; i < w; i += 12) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, w); c.moveTo(0, i); c.lineTo(w, i); c.stroke(); } });
  const str = add(new THREE.CircleGeometry(1, 32), new THREE.MeshStandardMaterial({ map: net, transparent: true, alphaTest: .25, side: THREE.DoubleSide, roughness: .6 }), 0, R_C, 0); str.scale.set(RX * .96, RY * .96, 1); str.castShadow = false;
  add(new THREE.CylinderGeometry(.045, .05, .3, 10), rim, 0, .2, 0); add(new THREE.CylinderGeometry(.062, .068, .34, 12), new THREE.MeshStandardMaterial({ color: 0x33302e, roughness: .9 }), 0, -.05, 0);
  const out = { g, rim, hoop, str };
  // ガット：ボールが当たると、まん中がへこんで、ふるえてもどる
  const sp = str.geometry.attributes.position; let bend = 0, bt = 9; out.hit = (k = 1) => { bend = .3 * k; bt = 0; }; out.step = dt => { if (bt > .6) return; bt += dt; sp.setZ(0, bt > .6 ? 0 : bend * Math.cos(bt * 55) * Math.exp(-bt * 9)); sp.needsUpdate = true; };
  if (label) {
    const cv = document.createElement('canvas'); cv.width = CW * TS; cv.height = CH * TS; cv.getContext('2d').scale(TS, TS); const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(FUDA.w, FUDA.h), crisp(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }))); plate.visible = false; g.add(plate);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.9), new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, (c, w) => { const q = c.createRadialGradient(64, 64, 20, 64, 64, 64); q.addColorStop(0, 'rgba(255,240,130,1)'); q.addColorStop(.55, 'rgba(255,205,40,.75)'); q.addColorStop(1, 'rgba(255,190,20,0)'); c.fillStyle = q; c.fillRect(0, 0, w, w); }), transparent: true, depthWrite: false, toneMapped: false, opacity: 0 })); halo.position.set(0, R_C, -.08); g.add(halo);
    Object.assign(out, { plate, halo, write(torihuda) { drawFuda(cv.getContext('2d'), torihuda); tex.needsUpdate = true; } });
  }
  return out;
}

/* ── 足 ── 3次ベジエ曲線にそった管。先は、ラケットの持ち手に巻きつく（coil）。裏側は白っぽく、吸盤がつく */
const N = 20, K = 9, M = 10, _t = v3(), _u = v3(), _s = v3(), _p = v3(), _q = v3(), _e1 = v3(), _e2 = v3(), _m4 = new THREE.Matrix4(), _qt = new THREE.Quaternion(), _sc = v3(), UP = v3(0, 1, 0);
class Tentacle {
  constructor(mat, r0, r1, coil, cups, off) {
    this.r0 = r0; this.r1 = r1; this.coil = coil; this.n = coil ? N + K : N; this.cups = cups; this.off = off; this.c = Array.from({ length: this.n }, () => v3());
    const n = this.n, pos = new Float32Array((n * (M + 1) + 1) * 3), nor = new Float32Array(pos.length), col = new Float32Array(pos.length), idx = [], k = new THREE.Color();
    for (let i = 0; i < n; i++) for (let j = 0; j <= M; j++) { const a = j / M * TAU, under = sm(.35, .8, Math.cos(a)); k.copy(SKIN).lerp(DARK, .5 * sm(.2, .9, -Math.cos(a))).lerp(PALE, under); k.toArray(col, (i * (M + 1) + j) * 3); if (i < n - 1 && j < M) { const q = i * (M + 1) + j; idx.push(q, q + 1, q + M + 1, q + 1, q + M + 2, q + M + 1); } }
    const tip = n * (M + 1); SKIN.toArray(col, tip * 3); for (let j = 0; j < M; j++) idx.push(tip - M - 1 + j, tip - M + j, tip);
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); this.pos = pos; this.nor = nor;
    this.mesh = new THREE.Mesh(g, mat); this.mesh.castShadow = true; this.mesh.frustumCulled = false;
  }
  // a … 付け根、b・c … 途中の引っぱり、d … 手先、dir … 持ち手の向き、ref … 吸盤の向き、w … くねり（大きさと位相）
  update(a, b, c, d, dir, ref, amp, ph) {
    const C = this.c;
    for (let i = 0; i < N; i++) { const t = i / (N - 1), u = 1 - t, k = C[i]; k.set(0, 0, 0).addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t); const w = Math.sin(t * Math.PI) * amp; k.x += Math.sin(t * 7 + ph) * w; k.y += Math.cos(t * 6 + ph * 1.3) * w; k.z += Math.sin(t * 5 + ph * .8) * w; }
    if (this.coil) { _e1.copy(C[N - 1]).sub(C[N - 3]).cross(dir); if (_e1.lengthSq() < 1e-5) _e1.set(1, 0, 0).cross(dir); _e1.normalize(); _e2.crossVectors(dir, _e1).normalize(); for (let j = 0; j < K; j++) { const f = (j + 1) / K * TAU * 1.45, r = .085 * Math.min(1, (j + 1) / 2); C[N + j].copy(d).addScaledVector(dir, (j + 1) * .03 - .06).addScaledVector(_e1, Math.sin(f) * r).addScaledVector(_e2, (1 - Math.cos(f)) * -r * .5 + Math.cos(f) * r * .5); } }
    const { pos, nor, n } = this, cup = this.cups; let q = 0, cu = this.off;
    for (let i = 0; i < n; i++) {
      _t.copy(C[Math.min(n - 1, i + 1)]).sub(C[Math.max(0, i - 1)]).normalize(); _u.copy(i ? _u : ref); if (i < N) _u.lerp(ref, .35); _u.addScaledVector(_t, -_u.dot(_t)); if (_u.lengthSq() < 1e-4) _u.set(0, 0, 1).addScaledVector(_t, -_t.z); _u.normalize(); _s.crossVectors(_t, _u);
      const l = i / (n - 1), r = lerp(this.r0, this.r1, 1 - (1 - l) ** 1.5) * (i >= N ? lerp(1, .55, (i - N) / K) : 1);
      for (let j = 0; j <= M; j++, q += 3) { const an = j / M * TAU, x = Math.cos(an), y = Math.sin(an); for (let k = 0; k < 3; k++) { const e = _u.getComponent(k) * x + _s.getComponent(k) * y; nor[q + k] = e; pos[q + k] = C[i].getComponent(k) + e * r; } }
      if (i > 2 && i < N - 1 && i % 2) { _qt.setFromUnitVectors(UP, _u); for (const sd of [-1, 1]) { _p.copy(C[i]).addScaledVector(_u, r * .86).addScaledVector(_s, sd * r * .42); _sc.set(r * .33, r * .2, r * .33); cup.setMatrixAt(cu++, _m4.compose(_p, _qt, _sc)); } }
    }
    _p.copy(C[n - 1]).addScaledVector(_t, .03).toArray(pos, q); _t.toArray(nor, q); this.g.attributes.position.needsUpdate = this.g.attributes.normal.needsUpdate = true;
  }
}
const CUPS = 16;   // 足1本の吸盤の数

/* ── 取り札を見せるポーズ ── ラケットは BIG 倍に大きくなる。SPOTS：ラケットの面の中心（タコの足もとから。x は外向きが＋）。広い画面と、たて長の画面。面どうしの間は 2.14 より離す（札が重ならない）
   POSES：決め方の種類。turn … 6本それぞれの、持ち手の向きのずらし（度）、roll … 体のかたむき、leg … ふみ出す足 */
const BIG = 1.4; export const SPOTS = { wide: [[1.12, 4.62], [2.92, 3.4], [2.36, 1.28]], tall: [[1.1, 5.52], [1.6, 3.42], [1.6, 1.24]] };
const DIRS = [[72, 26, -14], [80, 46, 20]];   // 持ち手から面への向き（度。0 が真横、90 が真上）
const POSES = [
  { turn: [0, 0, 0, 0, 0, 0], roll: 0, leg: 0 },                  // 扇びらき
  { turn: [24, 18, -20, -10, -16, 14], roll: .13, leg: 1 },       // 見得を切る（右へかたむく）
  { turn: [-10, -16, 14, 24, 18, -20], roll: -.13, leg: -1 },     // 見得を切る（左へかたむく）
  { turn: [-14, 22, 16, -14, 22, 16], roll: 0, leg: 2 },          // 四股をふむ
  { turn: [26, -20, -24, 26, -20, -24], roll: 0, leg: 0 },        // 招きだこ
];
export const EXTENT = { wide: { w: 8.2, y1: 5.75 }, tall: { w: 5.75, y1: 6.65 } };

export function makeOctopus() {
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), mat = skin(), add = (p, geo, m, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; p.add(o); return o; }; root.add(body); body.add(head);
  /* 頭：上がふくらんだ大きな丸。下へいくほど細く、足の付け根へつながる */
  const surf = (nx, ny, nz) => { const k = 1.16 - .24 * sm(.35, -.35, ny) + .1 * sm(-.45, -.9, ny), back = nz < 0 ? 1.12 : 1; return [nx * .86 * k, 1.05 + ny * (ny < 0 ? .86 : 1.06), nz * .78 * k * back]; };
  { const g = new THREE.SphereGeometry(1, 48, 36), p = g.attributes.position, c = new Float32Array(p.count * 3), k = new THREE.Color(); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, ...surf(x, y, z)); k.copy(SKIN).lerp(DARK, sm(.3, 1, y) * .55 + sm(.2, -.9, z) * .3).lerp(PALE, .28 * sm(-.15, -.8, y) * sm(0, .8, z)); k.toArray(c, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); add(head, g, mat); }
  /* 胴体：頭の下の、丸いおなか。6本の足と立つ足の付け根を中に包んで、すき間が見えないようにする */
  const belly = (() => { const g = new THREE.SphereGeometry(1, 40, 28), p = g.attributes.position, c = new Float32Array(p.count * 3), k = new THREE.Color(); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), w = 1 + .1 * sm(.5, -.4, y); p.setXYZ(i, x * .56 * w, y * .46, z * .5 * w); k.copy(SKIN).lerp(DARK, sm(.2, -.9, z) * .3 + sm(.3, .85, y) * .35).lerp(PALE, .5 * sm(.45, .95, z)); k.toArray(c, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); return add(body, g, mat, 0, .04, .02); })();
  const spot = new THREE.MeshPhysicalMaterial({ color: 0xff8d72, roughness: .4, clearcoat: .6 }), U = new THREE.SphereGeometry(1, 24, 18); [[-.45, .82, .36, .1], [-.2, .93, .3, .065], [.52, .76, .4, .085], [.3, .9, .32, .05], [-.62, .7, .34, .055]].forEach(([x, y, z, r]) => { const l = Math.hypot(x, y, z), o = add(head, U, spot, ...surf(x / l, y / l, z / l), r, r, r * .3); o.lookAt(v3(x, y + .3, z).multiplyScalar(9)); o.castShadow = false; });
  /* ねじりはちまき */
  const twist = canvasTex(256, 32, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.strokeStyle = '#2a62c4'; c.lineWidth = 9; for (let i = -2; i < 14; i++) { c.beginPath(); c.moveTo(i * 21.33, 40); c.lineTo(i * 21.33 + 30, -8); c.stroke(); } }); twist.wrapS = THREE.RepeatWrapping; twist.repeat.set(3, 1); const clothM = new THREE.MeshStandardMaterial({ map: twist, roughness: .85 }), band = new THREE.Group(); head.add(band); band.position.y = 1.46; band.rotation.x = -.16;
  const ring = add(band, new THREE.TorusGeometry(1, .085, 12, 56), clothM); ring.rotation.x = Math.PI / 2; ring.scale.set(.93, .87, 1); add(band, U, clothM, .6, .04, .68, .13, .12, .11); [[.78, .15, .7, -.8], [.46, .19, .8, .5]].forEach(([x, y, z, r]) => { const o = add(band, new THREE.ConeGeometry(.095, .26, 10), new THREE.MeshStandardMaterial({ color: r < 0 ? 0xffffff : 0x2a62c4, roughness: .85 }), x, y, z); o.rotation.z = Math.PI + r; });
  /* 目・まゆ・ほお・口 */
  const white = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .15, clearcoat: 1 }), black = new THREE.MeshPhysicalMaterial({ color: 0x1b0f12, roughness: .1, clearcoat: 1 }), shine = new THREE.MeshBasicMaterial({ color: 0xffffff }), lidM = new THREE.MeshPhysicalMaterial({ color: 0xdf4334, roughness: .4, clearcoat: .6 }), browM = new THREE.MeshStandardMaterial({ color: 0x6d1420, roughness: .7 });
  const eyes = [-1, 1].map(s => { const g = new THREE.Group(); g.position.set(s * .33, .98, .7); g.rotation.y = s * .3; head.add(g); add(g, U, white, 0, 0, 0, .23, .25, .13).castShadow = false; const eye = new THREE.Group(); g.add(eye); add(eye, U, black, 0, 0, .075, .13, .15, .075); add(eye, U, shine, -.045, .06, .14, .04, .045, .02); add(eye, U, shine, .05, -.05, .14, .02, .02, .012); eye.children.forEach(o => { o.castShadow = false; }); const lid = add(g, new THREE.SphereGeometry(1, 20, 10, 0, TAU, 0, Math.PI / 2), lidM, 0, 0, 0, .25, .27, .165); lid.castShadow = false; const brow = add(g, new THREE.CapsuleGeometry(.032, .2, 4, 8), browM, 0, .32, .1); brow.rotation.z = Math.PI / 2; brow.castShadow = false; return { s, g, eye, lid, brow }; });
  const cheek = new THREE.MeshStandardMaterial({ color: 0xff9aa8, roughness: .9, transparent: true, opacity: .75, depthWrite: false }); [-1, 1].forEach(s => { const o = add(head, U, cheek, s * .53, .7, .56, .13, .085, .05); o.rotation.y = s * .6; o.castShadow = false; });
  const mouth = new THREE.Group(); mouth.position.set(0, .6, .66); head.add(mouth); const lip = new THREE.MeshPhysicalMaterial({ color: 0xff8f7a, roughness: .35, clearcoat: .7 }), tube = add(mouth, new THREE.CylinderGeometry(.1, .15, .2, 20), lip, 0, 0, .06); tube.rotation.x = Math.PI / 2; add(mouth, new THREE.TorusGeometry(.095, .04, 10, 24), lip, 0, 0, .17); add(mouth, new THREE.CircleGeometry(.08, 20), new THREE.MeshBasicMaterial({ color: 0x5a141c }), 0, 0, .175).castShadow = false;
  /* 6本の足とラケット、立つための2本の足とくつ */
  const cupMat = new THREE.MeshStandardMaterial({ color: 0xfff0e4, roughness: .5 }), cups = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), cupMat, CUPS * 8); cups.frustumCulled = false; root.add(cups);
  const arms = RIM.map((c, i) => { const s = i < 3 ? -1 : 1, row = i % 3, t = new Tentacle(mat, .2, .07, true, cups, i * CUPS), rk = makeRacket(c, true); root.add(t.mesh, rk.g); return { i, s, row, t, rk, x: v3(s, 1.4, .5), xs: v3(s, 1.4, .5), v: v3(), d: v3(s * .5, .8, 0).normalize(), dv: v3(), n: v3(0, 0, 1), nv: v3(), T: v3(), D: v3(), F: v3(0, 0, 1), k: 40, c: 10, show: 0, lit: 0, dim: 0, sc: 1, ph: i * 1.7 }; });
  const shoeM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .4, clearcoat: .5 }), sole = new THREE.MeshStandardMaterial({ color: 0x1e78d2, roughness: .7 }), sock = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 });
  const legs = [-1, 1].map((s, i) => { const t = new Tentacle(mat, .24, .13, false, cups, (6 + i) * CUPS), shoe = new THREE.Group(); root.add(t.mesh, shoe); add(shoe, U, shoeM, 0, .11, .08, .17, .12, .27); add(shoe, U, sole, 0, .045, .08, .18, .055, .285); add(shoe, new THREE.CylinderGeometry(.145, .14, .16, 18), sock, 0, .24, -.06); add(shoe, new THREE.TorusGeometry(.145, .02, 6, 20), sole, 0, .29, -.06).rotation.x = Math.PI / 2; return { s, t, shoe, f: v3(s * .52, 0, .1) }; });

  const S = { act: 'idle', t: 0, time: 0, pose: 0, tall: 0, pick: -1, dir: 0, lean: 0, y: 0, yv: 0, sq: 1, sqv: 0, roll: 0, yaw: 0, px: 0, pz: 0, spd: 0, step: 0, mood: { brow: 0, lid: .08, kiss: 1, x: 0, y: 0 }, blink: 2, rage: 0, hot: 0, order: [0, 1, 2, 3, 4, 5] };
  const O = { root, S, arms, head,
    act(name, o = {}) { S.act = name; S.t = 0; Object.assign(S, o); if (name === 'pose') { S.pose = o.pose ?? Math.floor(Math.random() * POSES.length); S.order = [[0, 3, 1, 4, 2, 5], [2, 5, 1, 4, 0, 3], [0, 1, 2, 5, 4, 3]][S.pose % 3]; } if (name !== 'pose' && name !== 'hit') arms.forEach(a => { a.want = 0; a.glow = 0; }); },
    write(words, fresh = -1) { arms.forEach((a, i) => { a.late = i === fresh ? .22 : 0; a.rk.write(words[i]); a.want = 1; a.glow = 0; a.dim = 0; a.show = 0; }); },
    fade(i) { arms[i].dim = .62; },
    glow(i, k = 1) { arms.forEach((a, j) => { a.glow = j === i ? k : 0; a.dim = j === i ? 0 : .55; }); },
    rage(on, now = false) { S.rage = on ? 1 : 0; if (now) S.hot = S.rage; },   // 本気：体が赤くなり、まゆがつり上がる
    top(out) { return out.set(0, 2.12, 0).applyMatrix4(head.matrixWorld); },   // 頭のてっぺん（ボールがはずむ所）
    step,
  };
  const CENTER = .92;
  function target(a, t) {   // 腕ごとの目標：T 面の中心、D 持ち手から面への向き、F 面の向き
    const { s, row, i } = a, w = Math.sin(S.time * 1.9 + a.ph), w2 = Math.cos(S.time * 1.5 + a.ph * 1.7); a.k = 46; a.c = 10; let act = S.act;
    const dir = (deg, z = 0) => a.D.set(s * Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180), z).normalize();
    if (act === 'pose') {
      const at = .4 + S.order.indexOf(i) * .05;
      if (t < at) { a.T.set(s * (.42 + row * .12), 1.0 + (2 - row) * .3, .95 - row * .1); dir(120 - row * 20, .1); a.F.set(s * .8, .1, .5).normalize(); a.k = 130; a.c = 17; a.show = 0; return; }   // ため：6本を体の前にまるめる
      const P = POSES[S.pose], q = S.tall, W = SPOTS.wide[row], Z = SPOTS.tall[row]; a.T.set(s * lerp(W[0], Z[0], q), lerp(W[1], Z[1], q) + w * .028, .55 + row * .2); a.T.x += w2 * .022;
      dir(lerp(DIRS[0][row], DIRS[1][row], q) + P.turn[i] * (row ? 1 - q * .55 : 1) + w * 2.4, .06 + row * .12 + q * (row === 1 ? .3 : .1)); a.F.set(-s * .05, .02, 1).normalize(); a.k = 210; a.c = t < at + .5 ? 13 : 20; return;
    }
    if (act === 'hit') {   // 選ばれた足だけが、大きくふりかぶって打つ。ほかの5本は、反動で引く
      if (i === S.pick) { a.k = 420; a.c = 30; if (t < .3) { a.T.set(s * 1.5, 3.3, -.85); dir(75, -.75); a.F.set(0, .5, 1).normalize(); } else if (t < .52) { a.T.set(s * .55, 3.28, .85); dir(88, .4); a.F.set(-s * .2, -.15, 1).normalize(); a.k = 900; a.c = 46; } else { a.T.set(-s * .75, 1.5, 1.35); dir(200, .5); a.F.set(-s * .4, -.7, .6).normalize(); a.k = 240; a.c = 26; } return; }
      a.T.set(s * (1.35 + (row === 1 ? .35 : 0)), 2.2 - row * .62, .1 - .35 * sm(.2, .4, t)); dir(35 - row * 35); a.F.set(s * .4, 0, 1).normalize(); a.k = 80; a.c = 12; return;
    }
    if (act === 'smash') {   // 6本いっせいのスマッシュ
      a.k = 420; a.c = 30; const f = (i - 2.5) * .34; if (t < .42) { a.T.set(f * 1.5, 3.75 - Math.abs(f) * .5, -.7); dir(90, -.5); a.F.set(0, .4, 1).normalize(); } else if (t < .62) { a.T.set(f, 3.1 - row * .15, 1.0); dir(90, .7); a.F.set(0, -.3, 1).normalize(); a.k = 900; a.c = 46; } else { a.T.set(f * 2.2, .9 + row * .25, 1.35); dir(-20, .6); a.F.set(0, -.6, .8).normalize(); a.k = 220; a.c = 24; } return;
    }
    if (act === 'miss') { const near = s === (S.dir < 0 ? -1 : 1); if (near) { a.T.set(s * (1.9 + row * .45), 1.3 - row * .42 + w * .05, .7); dir(-5 - row * 8); } else { a.T.set(s * (1.0 + row * .1), 2.5 - row * .5, -.2); dir(60); } a.F.set(0, .3, 1).normalize(); a.k = 150; a.c = 16; return; }
    if (act === 'sad') { a.T.set(s * (.95 + row * .42), .5 + w * .02, .75 - row * .5); dir(-38 + row * 8, .3); a.F.set(0, .8, .5).normalize(); a.k = 32; a.c = 9; return; }
    if (act === 'happy') { const b = Math.sin(S.time * 9 + a.ph); a.T.set(s * (1.0 + row * .5), 3.4 - row * .85 + b * .3, .3); dir(78 - row * 30 + b * 22); a.F.set(b * .3, 0, 1).normalize(); a.k = 120; a.c = 13; return; }
    const run = clamp(S.spd / 3, 0, 1);   // ふだん・走っているとき
    a.T.set(s * (1.12 + (row === 1 ? .42 : row * .08)) + w * .07 - clamp(S.px, -3, 3) * .1, [2.05, 1.5, .82][row] + w2 * .08 + run * .12 * Math.sin(S.time * 13 + a.ph), .52 - row * .12 + w * .06); dir([52, 14, -22][row] + w2 * 9); a.F.set(s * .35 + w * .12, .15, 1).normalize(); if (act === 'track') { a.T.y += .15; a.T.z += .15; }
  }
  /* ラケットが頭をつきぬけないように、頭のまん中から外へ、ちょうど出るところまでずらす。頭の形は surf と同じ（はちまきとわくの太さの分、少し大きめ） */
  const hm = new THREE.Matrix4(), hp = v3(), hu = v3(), hs = v3(), PAD = 1.12, inHead = (x, y, z) => { y = (y - 1.05) / PAD; const ny = y / (y < 0 ? .86 : 1.06), r = 1 - ny * ny; if (r <= 0) return false; const k = (1.16 - .24 * sm(.35, -.35, ny) + .1 * sm(-.45, -.9, ny)) * PAD; return (x / (.86 * k)) ** 2 + (z / (.78 * k * (z < 0 ? 1.12 : 1))) ** 2 < r; };
  function clearHead(a) {
    const g = a.rk.g; g.updateMatrix(); hm.copy(head.matrixWorld).invert().multiply(root.matrixWorld).multiply(g.matrix); hu.copy(RACKET_PTS[30]).applyMatrix4(hm); hu.y -= 1.05; if (hu.lengthSq() < 1e-4) hu.set(0, 0, 1); hu.normalize(); let t = 0;
    for (const q of RACKET_PTS) { hp.copy(q).applyMatrix4(hm); const at = d => inHead(hp.x + hu.x * d, hp.y + hu.y * d, hp.z + hu.z * d); if (!at(t)) continue; let lo = t, hi = t + .25; while (hi < 4 && at(hi)) { lo = hi; hi += .25; } for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (at(m)) lo = m; else hi = m; } t = hi; }
    a.xs.copy(a.x); if (!t) return; hs.copy(hu).multiplyScalar(t).applyMatrix4(hm.copy(head.matrixWorld).setPosition(0, 0, 0)); g.position.add(hs); a.xs.add(hs);
  }
  const HUB = 1.02, ba = v3(), bb = v3(), bc = v3(), bd = v3(), ref = v3(), X = v3(), Z = v3(), mm = new THREE.Matrix4(), lq = new THREE.Quaternion();
  const spring = (x, v, T, k, c, dt) => { v.x += ((T.x - x.x) * k - v.x * c) * dt; v.y += ((T.y - x.y) * k - v.y * c) * dt; v.z += ((T.z - x.z) * k - v.z * c) * dt; x.addScaledVector(v, dt); };
  function step(dt, still = false) {
    if (S.act === 'hit' && S.t > .1) { arms.forEach(a => { a.want = 0; if (S.t > .7) a.glow = 0; }); if (S.t > 1.2) O.act('idle'); }
    const n = Math.max(1, Math.ceil(dt / .0125)), h = dt / n; for (let q = 0; q < n; q++) sub(h, still);
    const t = S.t, P = S.act === 'pose' && t > .4 ? POSES[S.pose] : null;
    S.hot += (S.rage - S.hot) * Math.min(1, dt * 3); mat.color.setRGB(1, 1 - .5 * S.hot, 1 - .55 * S.hot);
    // 体：ためるときは縮み、ひらくときはのび上がる
    const crouch = S.act === 'pose' && t < .4 ? sm(0, .22, t) : S.act === 'smash' && t < .42 ? sm(0, .3, t) * .8 : S.act === 'sad' ? .75 : S.act === 'miss' ? .7 : P && P.leg === 2 ? .3 : 0, breathe = Math.sin(S.time * 2.3) * .018;
    const by = HUB - .3 * crouch + S.y + breathe + Math.abs(Math.sin(S.step)) * .07 * clamp(S.spd, 0, 1);
    body.position.set(clamp(S.px, -4, 4) * .05 + (S.act === 'miss' ? S.dir * .45 : 0), by, S.act === 'hit' && t > .3 ? .2 : 0); body.rotation.set(S.act === 'smash' && t > .42 ? .35 * (1 - sm(.7, 1.2, t)) : S.act === 'hit' ? (t < .3 ? -.14 : .2 * (1 - sm(.5, .9, t))) : S.act === 'sad' ? .16 : 0, S.yaw, S.roll);
    head.scale.set(1 / Math.sqrt(S.sq), S.sq, 1 / Math.sqrt(S.sq)); belly.scale.copy(head.scale); face(dt, t); root.updateMatrixWorld(true);
    // 立つ2本の足：動くときは、交互にふみかえる
    legs.forEach((l, i) => { const u = S.step + i * Math.PI, mv = clamp(S.spd / 1.5, 0, 1), wide = S.act === 'miss' ? .28 : P ? (P.leg === 2 ? .34 : P.leg === l.s ? .42 : .12) : S.act === 'sad' ? .1 : 0; l.f.set(l.s * (.5 + wide) + Math.cos(u) * .3 * mv * Math.sign(S.px || 1), Math.max(0, Math.sin(u)) * .24 * mv + Math.max(0, S.y) * .75, .1 + (P && P.leg === l.s ? .22 : 0)); l.shoe.position.copy(l.f); l.shoe.rotation.set(P && P.leg === l.s ? -.25 : 0, l.s * .35, 0);
      ba.set(l.s * .3, .12, 0).applyMatrix4(body.matrixWorld); root.worldToLocal(ba); bd.copy(l.f); bd.y += .27; bd.z -= .06; bb.copy(ba); bb.x += l.s * (.3 + crouch * .4); bb.y -= .12; bc.copy(bd); bc.x += l.s * (.1 + crouch * .35); bc.y += .32; l.t.update(ba, bb, bc, bd, UP, ref.set(l.s * -.5, -.2, .75), .012, S.time * 2 + i); });
    arms.forEach(a => {
      const { rk, s, row } = a, big = S.act === 'pose' && t > .4 ? BIG : S.act === 'hit' && t < .55 ? 1.2 : 1; a.sc += (big - a.sc) * Math.min(1, dt * 12); rk.g.scale.setScalar(a.sc); rk.step(dt); X.crossVectors(a.d, a.n).normalize(); Z.crossVectors(X, a.d).normalize(); mm.makeBasis(X, a.d, Z); rk.g.quaternion.setFromRotationMatrix(mm); rk.g.position.copy(a.x).addScaledVector(a.d, -CENTER * a.sc); clearHead(a);
      ba.set(s * (.44 - row * .05), .2 - row * .05, .3 - row * .26).applyMatrix4(body.matrixWorld); root.worldToLocal(ba); bd.copy(rk.g.position); const len = ba.distanceTo(bd); bb.copy(ba); bb.x += s * len * [.72, .6, .45][row]; bb.y -= len * [.16, .1, .2][row]; bb.z += .1; bc.copy(bd).addScaledVector(a.d, -len * .42); if (row === 0) bc.x += s * .12; a.t.update(ba, bb, bc, bd, a.d, ref.set(-s * .8, -.62, .22), .035 + .03 * Math.min(1, a.v.length() * .2), S.time * 2.1 + a.ph);
      // 文字の板：ラケットがどちらを向いても、文字はまっすぐ立てる
      a.show += ((a.want && S.act !== 'pose' ? 1 : a.want && S.t > .46 + (a.late || 0) ? 1 : 0) - a.show) * Math.min(1, dt * 14); const p = rk.plate; p.visible = a.show > .03; if (p.visible) { lq.copy(rk.g.quaternion).invert(); p.quaternion.copy(lq).multiply(_qt.setFromUnitVectors(_t.set(0, 0, 1), Z)); p.scale.setScalar(a.show * (1 + a.lit * .07 * (1 + Math.sin(S.time * 12)))); p.position.set(0, CENTER, .09); }
      a.lit += ((a.glow || 0) - a.lit) * Math.min(1, dt * 10); rk.rim.emissiveIntensity = a.lit * 1.3; rk.halo.material.opacity = a.lit * .95; rk.halo.visible = a.lit > .02; const k = 1 - a.dim * (a.want ? 1 : 0); p.material.color.setScalar(k);
    });
    cups.instanceMatrix.needsUpdate = true;
  }
  function sub(h, still) {
    S.t += h; S.time += h; const t = S.t; arms.forEach(a => { target(a, t); spring(a.x, a.v, a.T, a.k, a.c, h); spring(a.d, a.dv, a.D, a.k, a.c, h); spring(a.n, a.nv, a.F, a.k * .8, a.c, h); a.d.normalize(); a.n.normalize(); });
    // 頭ののびちぢみと、とび上がり
    const T = S.act === 'pose' ? (t < .4 ? .78 : 1.06) : S.act === 'sad' ? .88 : S.act === 'smash' ? (t < .42 ? .84 : 1.04) : 1; S.sqv += ((T - S.sq) * 260 - S.sqv * 13) * h; S.sq = clamp(S.sq + S.sqv * h, .6, 1.35);
    if (!still && ((S.act === 'pose' && t >= .4 && t - h < .4) || (S.act === 'happy' && S.y <= 0))) S.yv = S.act === 'pose' ? 2.6 : 2.2; S.yv -= 15 * h; S.y += S.yv * h; if (S.y < 0) { if (S.yv < -1) S.sqv -= 2.2; S.y = 0; S.yv = 0; }
    const P = S.act === 'pose' && t > .4 ? POSES[S.pose] : null, side = S.pick < 3 ? -1 : 1, roll = P ? P.roll : S.act === 'miss' ? S.dir * -.38 : S.act === 'happy' ? Math.sin(S.time * 9) * .12 : S.act === 'hit' ? side * (t < .3 ? -.12 : .16) * (1 - sm(.6, 1, t)) : -clamp(S.px, -4, 4) * .05, yaw = S.act === 'hit' ? side * (t < .3 ? .5 : -.45) * (1 - sm(.6, 1, t)) : 0; S.roll += (roll - S.roll) * Math.min(1, h * 11); S.yaw += (yaw - S.yaw) * Math.min(1, h * 16); S.step += h * (S.spd > .3 ? 13 : 0);
  }
  function face(dt, t) {
    const m = S.mood, a = S.act, G = a === 'pose' ? (t < .4 ? { brow: -.3, lid: .55, kiss: .7 } : { brow: -.42, lid: 0, kiss: 1.3 }) : a === 'sad' ? { brow: .5, lid: .4, kiss: .7 } : a === 'miss' ? { brow: .45, lid: 0, kiss: 1.25 } : a === 'smash' || a === 'hit' ? { brow: -.5, lid: .12, kiss: 1.1 } : a === 'happy' ? { brow: .1, lid: .72, kiss: 1.2 } : { brow: 0, lid: .1, kiss: 1 }; if (S.rage && a !== 'sad' && a !== 'miss') { G.brow = -.62; G.lid = Math.max(G.lid, .2); } Object.keys(G).forEach(k => { m[k] += (G[k] - m[k]) * Math.min(1, dt * 13); });
    S.blink -= dt; if (S.blink < -.16) S.blink = 1.6 + Math.random() * 3; const shut = S.blink < 0 ? 1 : 0, lx = S.look ? S.look.x : 0, ly = S.look ? S.look.y : 0; m.x += (lx - m.x) * Math.min(1, dt * 9); m.y += (ly - m.y) * Math.min(1, dt * 9);
    eyes.forEach(e => { const l = Math.max(m.lid, shut); e.lid.rotation.x = lerp(-1.5, .12, l); e.brow.rotation.z = Math.PI / 2 - e.s * m.brow; e.brow.position.y = .32 - Math.max(0, -m.brow) * .05; e.eye.position.set(m.x * .06, m.y * .07, 0); }); mouth.scale.set(m.kiss, m.kiss, m.kiss * (1 + Math.sin(S.time * 5) * .04));
  }
  return O;
}
