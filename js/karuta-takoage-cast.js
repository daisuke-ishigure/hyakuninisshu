/* 百人一首 たこあげの登場するもの：たこ（角だこ・紅白のしっぽ・糸）、犬、宇宙人とUFO。どれも影の計算を使わず、形だけで見せる（スマホで軽くするため）。
   主人公のパンダ・ライオンは js/karuta-takoage-figure.js。座標：前が +z。 */
import * as THREE from 'three';
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, TAU = Math.PI * 2;
export function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .7, ...o }), gloss = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .18, clearcoat: 1, clearcoatRoughness: .1, ...o });
const S1 = new THREE.SphereGeometry(1, 22, 16), S0 = new THREE.SphereGeometry(1, 12, 9);
const add = (p, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); p.add(m); return m; };
const ball = (p, mat, x, y, z, a, b = a, c = a) => add(p, Math.max(a, b, c) < .07 ? S0 : S1, mat, x, y, z, a, b, c), group = (p, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); if (p) p.add(g); return g; };

/* ── たこ ── 幅 KW・高さ KH の角だこ。初日の出と波に、羊（2027年の干支）の絵。わくの色だけ、パンダは赤・ライオンは青。かじられると、ふちが欠ける */
export const KW = 1.9, KH = 2.5;
function kiteArt(g, w, h, lion, torn) {
  const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#c8202f'); sky.addColorStop(.55, '#ef6a3a'); sky.addColorStop(1, '#ffd98a'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
  g.save(); g.translate(w / 2, h * .44); for (let i = 0; i < 24; i++) { g.rotate(TAU / 24); g.fillStyle = i % 2 ? 'rgba(255,246,220,.34)' : 'rgba(255,214,90,.2)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(-w * .12, -h); g.lineTo(w * .12, -h); g.fill(); } g.restore();   // 初日の出の光
  g.fillStyle = '#fff3cf'; g.beginPath(); g.arc(w / 2, h * .44, w * .41, 0, TAU); g.fill();
  const X = w / 2, Y = h * .45, R = w * .3, dot = (x, y, a, b, c, r = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, r, 0, TAU); g.fill(); };
  // 羊（2027年は未年）：もこもこの毛・横にたれた耳・くるっと巻いた角
  for (let i = 0; i < 13; i++) { const a = i / 13 * TAU; dot(X + Math.cos(a) * R * 1.02, Y + Math.sin(a) * R * .96, R * .33, R * .33, '#1d2a55'); } for (let i = 0; i < 13; i++) { const a = i / 13 * TAU; dot(X + Math.cos(a) * R * 1.02, Y + Math.sin(a) * R * .96, R * .29, R * .29, '#ffffff'); } dot(X, Y, R * 1.08, R * 1.02, '#ffffff');
  [-1, 1].forEach(s => { dot(X + s * R * .86, Y + R * .2, R * .34, R * .16, '#1d2a55', s * .42); dot(X + s * R * .85, Y + R * .2, R * .3, R * .12, '#f3b7a0', s * .42); });
  dot(X, Y + R * .14, R * .68, R * .74, '#1d2a55'); dot(X, Y + R * .14, R * .64, R * .7, '#ffe3c4'); [[-.36, -.5, .25], [0, -.6, .3], [.36, -.5, .25]].forEach(([x, y, r]) => dot(X + x * R, Y + y * R, R * r, R * r, '#ffffff'));
  [-1, 1].forEach(s => { g.lineCap = 'round'; [['#1d2a55', .27], ['#e0a53a', .19]].forEach(([c, q]) => { g.strokeStyle = c; g.lineWidth = R * q; g.beginPath(); for (let i = 0; i <= 26; i++) { const u = i / 26, an = -2.2 + u * 5.6, r = R * lerp(.36, .06, u); g.lineTo(X + s * (R * .98 + Math.cos(an) * r), Y - R * .36 + Math.sin(an) * r); } g.stroke(); }); });
  [-1, 1].forEach(s => { dot(X + s * R * .3, Y + R * .1, R * .12, R * .16, '#33201a'); dot(X + s * R * .26, Y + R * .04, R * .045, R * .05, '#fff'); dot(X + s * R * .44, Y + R * .38, R * .13, R * .08, 'rgba(240,90,90,.5)'); });
  g.strokeStyle = '#33201a'; g.lineWidth = w * .013; dot(X, Y + R * .36, R * .1, R * .065, '#d9707f'); g.beginPath(); g.arc(X - R * .1, Y + R * .46, R * .1, .1, Math.PI * .9); g.stroke(); g.beginPath(); g.arc(X + R * .1, Y + R * .46, R * .1, .1, Math.PI * .9); g.stroke();
  // 波と、めでたい文字
  for (let r = 0; r < 4; r++) for (let c = -1; c < 7; c++) { const x = c * w / 5 + (r % 2 ? w / 10 : 0), y = h * .84 + r * h * .052; [[.1, '#1b4f9c'], [.076, '#f7fbff'], [.056, '#1b4f9c'], [.034, '#f7fbff']].forEach(([q, k]) => dot(x, y + h * .03, w * q, w * q, k)); }
  g.fillStyle = '#fff'; g.strokeStyle = '#7d0f1c'; g.lineWidth = w * .03; g.lineJoin = 'round'; g.font = `900 ${w * .17}px "Kaisei HarunoUmi","Noto Serif JP",serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; [['迎', .16], ['春', .84]].forEach(([t, x]) => { g.strokeText(t, w * x, h * .105); g.fillText(t, w * x, h * .105); });
  g.lineWidth = w * .045; g.strokeStyle = lion ? '#1f4fa8' : '#a3141f'; g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth); g.lineWidth = w * .012; g.strokeStyle = '#ffd35a'; g.strokeRect(w * .055, w * .055, w * .89, h - w * .11);
  g.globalCompositeOperation = 'destination-out'; [[1, .8, .15], [.02, .97, .19], [.98, .08, .15]].slice(0, torn).forEach(([x, y, r], i) => { for (let k = 0; k < 9; k++) { const a = k / 9 * TAU + i; g.beginPath(); g.arc(w * x + Math.cos(a) * w * r * .55, h * y + Math.sin(a) * w * r * .55, w * r * .42, 0, TAU); g.fill(); } g.beginPath(); g.arc(w * x, h * y, w * r * .7, 0, TAU); g.fill(); }); g.globalCompositeOperation = 'source-over';
}
/* ひらひらの帯。点（pts）の並びに合わせて、幅 w の帯を毎コマ作り直す */
function ribbon(n, w, mat) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 6), uv = new Float32Array(n * 4), ix = []; for (let i = 0; i < n; i++) { uv.set([0, i / (n - 1), 1, i / (n - 1)], i * 4); if (i < n - 1) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.n = n; m.w = w; return m;
}
const _s = V(), _u = V(), _c = V();
function layRibbon(m, pts, eye, width) {   // eye … カメラの位置（帯の面をカメラへ向ける）
  const a = m.geometry.attributes.position; for (let i = 0; i < m.n; i++) { const p = pts[i], q = pts[Math.min(m.n - 1, i + 1)], o = pts[Math.max(0, i - 1)]; _u.copy(q).sub(o); _c.copy(eye).sub(p); const d = _c.length(); _s.crossVectors(_u, _c).normalize().multiplyScalar((typeof width === 'function' ? width(i / (m.n - 1), d) : width) / 2); a.setXYZ(i * 2, p.x - _s.x, p.y - _s.y, p.z - _s.z); a.setXYZ(i * 2 + 1, p.x + _s.x, p.y + _s.y, p.z + _s.z); } a.needsUpdate = true;
}
export function makeKite(scene, lion) {
  const root = group(scene), body = group(root), tex = [0, 1, 2, 3].map(k => canvasTex(384, 505, (g, w, h) => kiteArt(g, w, h, lion, k))), G = new THREE.PlaneGeometry(KW, KH, 12, 14), rest = G.attributes.position.array.slice();
  const face = new THREE.Mesh(G, new THREE.MeshBasicMaterial({ map: tex[0], alphaTest: .5, side: THREE.DoubleSide, toneMapped: false })); body.add(face); face.renderOrder = 3;
  const bam = std(0xc79a55), bar = (len, x, y, rz) => { const o = add(body, new THREE.CylinderGeometry(.022, .022, len, 8), bam, x, y, -.05); o.rotation.z = rz; }; bar(KH, 0, 0, 0); bar(KW, 0, KH * .46, Math.PI / 2); bar(KW, 0, 0, Math.PI / 2); const dg = Math.hypot(KW, KH) * .97, da = Math.atan2(KW, KH); bar(dg, 0, 0, da); bar(dg, 0, 0, -da);
  const stripes = canvasTex(16, 256, (g, w, h) => { for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#fff8ec' : '#d6223a'; g.fillRect(0, i * h / 12, w, h / 12 + 1); } }), tm = new THREE.MeshBasicMaterial({ map: stripes, side: THREE.DoubleSide, toneMapped: false });
  const tails = [-1, 1, 0].map((s, i) => { const m = ribbon(18, .2, tm), pts = Array.from({ length: 18 }, () => V()); m.renderOrder = 3; scene.add(m); return { m, pts, s, len: i === 2 ? 3.4 : 2.9, on: 1, cut: 0, vel: V() }; });
  const line = ribbon(22, .03, new THREE.MeshBasicMaterial({ color: 0xfffaf0, side: THREE.DoubleSide, transparent: true, opacity: .92, toneMapped: false })), lpts = Array.from({ length: 22 }, () => V()); scene.add(line);
  const bridle = ribbon(3, .02, line.material), bp = [V(), V(), V()]; scene.add(bridle);
  const nextTail = () => [...tails].reverse().find(x => x.on && !x.cut), K = { root, body, line, tails, grab: null, torn: 0, vel: V(), pos: V(), _p: V(), first: true,
    tear(k) { K.torn = clamp(k, 0, 3); face.material.map = tex[K.torn]; }, show(v) { [root, line, bridle, ...tails.map(t => t.m)].forEach(o => { o.visible = v; }); },
    step(dt, t, eye, reel, wind, rough) {   // wind … 風の向きと強さ（-1〜1）、rough … 揺れの大きさ（0〜1）
      const a = G.attributes.position; for (let i = 0; i < a.count; i++) { const x = rest[i * 3] / KW * 2, y = rest[i * 3 + 1] / KH; a.setZ(i, -.16 * x * x + Math.sin(t * (6 + rough * 9) + y * 5 + x) * (.014 + rough * .05) * Math.abs(x)); } a.needsUpdate = true;
      root.updateMatrixWorld(true);
      tails.forEach((q, k) => { if (q.cut) { q.cut += dt; q.vel.y -= dt * 1.2; q.pts.forEach((p, i) => { p.addScaledVector(q.vel, dt); p.x += Math.sin(t * 5 + i * .6) * dt * .5; }); q.m.visible = q.cut < 3; if (q.m.visible) layRibbon(q.m, q.pts, eye, .2); return; }
        q.m.visible = root.visible && q.on > 0; if (!q.m.visible) return; const seg = q.len / 17; body.localToWorld(q.pts[0].set(q.s * KW * .42, -KH * .5, 0));
        for (let i = 1; i < 18; i++) { const p = q.pts[i], o = q.pts[i - 1], u = i / 17; if (K.first) p.set(o.x, o.y - seg, o.z); p.y -= dt * (3.4 + rough); p.x += (wind * (2.2 + rough * 3) * u + Math.sin(t * (4 + rough * 6) - i * .55 + k * 2) * (.6 + rough * 2.2) * u) * dt; p.z += (Math.cos(t * 3 - i * .5 + k) * .5 * u - .4) * dt; _u.copy(p).sub(o).setLength(seg); p.copy(o).add(_u); } layRibbon(q.m, q.pts, eye, .2); });
      { const q = K.grab && nextTail(); if (q) { q.pts.forEach((p, i) => { const u = i / 17; p.copy(q.pts[0]).lerp(K.grab, i ? u : 0); p.y -= Math.sin(u * Math.PI) * .12; p.x += Math.sin(t * 30 + u * 9) * .03 * Math.sin(u * Math.PI); }); layRibbon(q.m, q.pts, eye, .2); } }   // 犬がくわえて引っぱっている
      K.first = false; const c = body.localToWorld(bp[1].set(0, .1, .55)); body.localToWorld(bp[0].set(0, KH * .34, 0)); body.localToWorld(bp[2].set(0, -KH * .3, 0)); layRibbon(bridle, bp, eye, .022);
      const L = c.distanceTo(reel); for (let i = 0; i < 22; i++) { const u = i / 21; lpts[i].copy(c).lerp(reel, u); lpts[i].y -= Math.sin(u * Math.PI) * Math.min(6, L * .07) * (1 - rough * .5); lpts[i].x += Math.sin(u * Math.PI) * wind * L * .03 + Math.sin(t * 7 + u * 9) * .02 * rough; } layRibbon(line, lpts, eye, (u, d) => clamp(d * .0021, .012, .3));
    },
    lose() { const q = nextTail(); if (!q) return; q.cut = .001; q.on = 0; q.vel.set(1.2, 1.2, 0); }, mend() { const q = tails.find(x => !x.on); if (!q) return; q.on = 1; q.cut = 0; q.pts.forEach((p, i) => { p.copy(root.position); p.y -= 1 + i * .1; }); },
    reset() { K.tear(0); tails.forEach(q => { q.on = 1; q.cut = 0; }); K.first = true; } };
  return K;
}

/* ── 犬（柴犬）── 目がくりっとして、しっぽがくるり。首に紅白のひもと鈴 */
export function makeDog() {
  const fur = std(0xe39a4c, { roughness: .8 }), white = std(0xfff6e6, { roughness: .8 }), black = gloss(0x231a16), pink = std(0xff8f9c), red = std(0xd6223a), gold = std(0xffc23a, { metalness: .5, roughness: .3 });
  const root = group(null), hip = group(root, 0, .5, 0), torso = group(hip); ball(torso, fur, 0, .02, 0, .23, .235, .36); ball(torso, white, 0, -.06, .1, .19, .18, .26); ball(torso, fur, 0, .1, .22, .19, .2, .2);
  const neck = group(torso, 0, .2, .3), head = group(neck, 0, .16, .06); ball(head, fur, 0, .06, 0, .265, .245, .24); ball(head, white, 0, -.02, .1, .215, .165, .17); ball(head, white, 0, -.03, .22, .115, .088, .115); ball(head, black, 0, .02, .33, .046, .034, .032);
  [-1, 1].forEach(s => { ball(head, black, s * .11, .1, .208, .04, .05, .026); ball(head, white, s * .098, .12, .232, .013, .014, .008); ball(head, white, s * .1, .19, .19, .045, .028, .03); const e = group(head, s * .17, .24, -.02); e.rotation.z = -s * .32; add(e, new THREE.ConeGeometry(.095, .19, 12), fur, 0, .05, 0, 1, 1, .55); add(e, new THREE.ConeGeometry(.055, .12, 10), pink, 0, .04, .032, 1, 1, .4); ball(head, pink, s * .175, .01, .175, .04, .026, .02); });
  const jaw = group(head, 0, -.075, .17); ball(jaw, std(0x7d2430), 0, .002, .06, .07, .022, .08); const tongue = ball(jaw, pink, 0, -.004, .11, .042, .014, .075); ball(jaw, white, 0, -.022, .055, .08, .026, .085);
  const col = add(neck, new THREE.TorusGeometry(.165, .032, 10, 28), red, 0, -.02, .0); col.rotation.x = 1.25; ball(neck, gold, 0, -.12, .16, .05);
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([s, f]) => { const l = group(hip, s * .13, -.08, f * .22); add(l, new THREE.CapsuleGeometry(.062, .2, 4, 10), fur, 0, -.14); ball(l, white, 0, -.32, .03, .075, .06, .095); return Object.assign(l, { s, f }); });
  const tail = group(hip, 0, .16, -.32); [0, 1, 2, 3, 4, 5].forEach(i => { const a = -.5 + i * .62; ball(tail, i > 3 ? white : fur, 0, .1 + Math.sin(a) * .12, -.03 + Math.cos(a + Math.PI) * .1 + .06, .085 - i * .006); });
  const loot = group(head, 0, -.07, .3); loot.visible = false; [-1, 1].forEach(s => { for (let i = 0; i < 6; i++) add(loot, new THREE.BoxGeometry(.075, .13, .012), i % 2 ? white : red, s * (.05 + i * .055), -.03 - i * .055, Math.sin(i) * .02).rotation.z = s * .7; });   // くわえた たこのしっぽ
  const D = { root, head, loot, ph: 0, now: { run: 0, up: 0, sit: 0, leap: 0, hang: 0, sad: 0, open: 0 },
    step(dt, t, o) {   // run 走る・up 見上げる・sit すわる・leap 飛びつく・hang ぶら下がる・sad しょんぼり・open 口（0〜1）
      const n = D.now; Object.keys(n).forEach(k => { n[k] += ((o[k] || 0) - n[k]) * Math.min(1, dt * 11); }); D.ph += dt * (5 + n.run * 13); const p = D.ph, r = n.run * (1 - n.hang);
      hip.position.y = .5 + Math.abs(Math.sin(p)) * .1 * r - n.sit * .15; hip.rotation.x = Math.sin(p) * .13 * r - n.sit * .55 - n.leap * .85 - n.hang * 1.35; hip.rotation.z = n.hang * Math.sin(t * 5) * .22;
      legs.forEach((l, i) => { l.rotation.x = Math.sin(p + (l.f > 0 ? 0 : 2.4) + (l.s > 0 ? .5 : 0)) * .95 * r + (l.f > 0 ? -1.2 * n.leap - 1 * n.hang + n.sit * .5 : 1 * n.leap + .3 * n.hang - n.sit * 1) + n.hang * Math.sin(t * 17 + i * 1.6) * .55; });
      neck.rotation.x = -n.up * .75 - n.leap * .15 + n.sit * .45 + n.sad * .5 + n.hang * .2; head.rotation.z = (1 - n.run) * Math.sin(t * 1.4) * .12 * (1 - n.hang); jaw.rotation.x = n.open * (.45 + .2 * Math.abs(Math.sin(t * 11))); tongue.position.z = .11 + n.open * .04; tail.rotation.z = Math.sin(t * (n.sad > .5 ? 2 : 15)) * (.5 - n.sad * .42); tail.rotation.x = n.sad * -1.1; }
  };
  return D;
}

/* ── UFO と宇宙人 ── 宇宙人は、色のついたガラスの中にいて見えない（who.visible = false）。わるだくみ（scheme）・攻撃（attack）・びっくり（shock）・くやしい（sulk）・笑う（laugh） */
export function makeAlien() {
  const root = group(null), ship = group(root), skin = gloss(0x7bdc5a, { roughness: .35 }), black = gloss(0x120c1c), metal = std(0xc9d2e4, { metalness: .55, roughness: .28 }), dark = std(0x6a4fc0, { metalness: .3, roughness: .35 }), white = gloss(0xffffff);
  add(ship, new THREE.LatheGeometry([[0, -.34], [.42, -.3], [.95, -.08], [1.32, .04], [1.3, .1], [.86, .2], [.6, .24]].map(p => new THREE.Vector2(...p)), 40), metal); add(ship, new THREE.TorusGeometry(1.3, .05, 10, 48), dark, 0, .07).rotation.x = Math.PI / 2; ball(ship, dark, 0, -.3, 0, .4, .12, .4);
  const lamps = Array.from({ length: 12 }, (_, i) => { const a = i / 12 * TAU; return ball(ship, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), Math.cos(a) * 1.05, -.03, Math.sin(a) * 1.05, .075, .06, .075); });
  const who = group(ship, 0, .24, 0); ball(who, std(0x5b3fb8), 0, .12, 0, .26, .26, .22); const head = group(who, 0, .5, .02); ball(head, skin, 0, .06, 0, .42, .36, .35); ball(head, skin, 0, -.13, .04, .27, .2, .25);
  const eyes = [-1, 1].map(s => { const e = group(head, s * .17, .06, .29); e.rotation.set(0, s * .38, s * -.32); ball(e, black, 0, 0, 0, .115, .15, .06); ball(e, white, -.03, .055, .05, .032, .036, .014); return e; }), brows = [-1, 1].map(s => { const b = add(head, new THREE.CapsuleGeometry(.026, .17, 4, 8), std(0x2f6b25), s * .18, .25, .3); b.sgn = s; return b; });
  const mouth = group(head, 0, -.15, .275), grin = add(mouth, new THREE.TorusGeometry(.1, .026, 8, 20, Math.PI), black); grin.rotation.z = Math.PI; const teeth = add(mouth, new THREE.CircleGeometry(.088, 20, Math.PI, Math.PI), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 0, 0, .012), oh = ball(mouth, black, 0, -.03, .01, .07, .09, .03);
  const ants = [-1, 1].map(s => { const a = group(head, s * .15, .38, 0); a.rotation.z = -s * .35; add(a, new THREE.CylinderGeometry(.015, .02, .26, 8), skin, 0, .13); ball(a, gloss(0xff5fa8), 0, .29, 0, .062); return a; });
  const arms = [-1, 1].map(s => { const a = group(who, s * .23, .22, .06), l = group(a, 0, -.2, 0); add(a, new THREE.CapsuleGeometry(.05, .13, 4, 8), skin, 0, -.1); add(l, new THREE.CapsuleGeometry(.045, .13, 4, 8), skin, 0, -.1); ball(l, skin, 0, -.22, 0, .075); return Object.assign(a, { l, s }); });
  const tears = [-1, 1].map(s => ball(head, new THREE.MeshBasicMaterial({ color: 0x7fd4ff, toneMapped: false }), s * .2, -.05, .33, .04, .06, .03));
  const dome = add(ship, new THREE.SphereGeometry(.82, 28, 14, 0, TAU, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0x4f46a8, roughness: .08, metalness: .25, clearcoat: 1, clearcoatRoughness: .05, emissive: 0x241c66, emissiveIntensity: .6 }), 0, .2, 0, .92, .95, .92); who.visible = false; [[-.3, .5, .1, .5], [-.16, .66, .05, .3]].forEach(([x, y, a, r]) => { const h = ball(ship, new THREE.MeshBasicMaterial({ color: 0xe6ecff, transparent: true, opacity: .75, toneMapped: false }), x * 1.15, y + .13, .62 - (y - .5) * .9, a * .9, a * .5, .02); h.rotation.z = r; });
  const beam = add(ship, new THREE.ConeGeometry(1.5, 4.6, 28, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff27a, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }), 0, -2.6); beam.renderOrder = 4;
  const n = { scheme: 0, attack: 0, shock: 0, sulk: 0, laugh: 0 }, A = { root, ship, act: 'idle', ray: c => beam.material.color.setHex(c),
    step(dt, t) {
      Object.keys(n).forEach(k => { n[k] += ((A.act === k ? 1 : 0) - n[k]) * Math.min(1, dt * 9); }); const lg = Math.max(n.laugh, n.scheme * .6), sh = Math.abs(Math.sin(t * 13)) * lg;
      ship.rotation.set(Math.sin(t * 1.3) * .06 + .1, Math.sin(t * .7) * .12, Math.sin(t * 1.7) * .08 + n.attack * Math.sin(t * 9) * .06 + n.sulk * Math.sin(t * 16) * .12 + n.shock * Math.sin(t * 24) * .16 + n.scheme * Math.sin(t * 7) * .1); ship.position.y = Math.sin(t * 1.9) * .13 + sh * .12; lamps.forEach((l, i) => l.material.color.setHSL((i / 12 + t * (.15 + n.attack)) % 1, .95, Math.sin(t * 6 + i * 1.6) > 0 ? .7 : .5));
      who.position.y = .24 + sh * .05 - n.sulk * .06; head.rotation.set(n.sulk * .32 - n.laugh * .22 + n.scheme * .16, 0, Math.sin(t * 5) * .1 * n.scheme + Math.sin(t * 20) * .12 * n.sulk); head.scale.setScalar(1 + n.shock * .1);
      eyes.forEach(e => e.scale.set(1 + n.shock * .3, 1 + n.shock * .3 - n.scheme * .38 - n.laugh * .45, 1)); brows.forEach(b => { b.rotation.z = Math.PI / 2 + b.sgn * (.42 - (n.sulk + n.shock) * .95); b.position.y = .25 + n.shock * .07; }); const o = Math.max(n.shock, n.sulk); oh.scale.set(.07 * o + .001, .09 * o + .001, .03); grin.scale.setScalar(1.05 * (1 - o) + .001); teeth.scale.set((1 - o) * 1 + .001, (1 - o) * (.75 + sh * .5) + .001, 1);
      ants.forEach((a, i) => { a.rotation.z = (i ? -1 : 1) * (.35 - n.shock * .32 + n.sulk * .75) + Math.sin(t * 6 + i) * .08; }); tears.forEach((q, i) => { q.visible = n.sulk > .5; q.position.y = -.05 - ((t * 1.3 + i * .5) % 1) * .4; });
      const rub = Math.sin(t * 15) * .16 * n.scheme; arms.forEach(a => { a.rotation.set(-.5 - n.scheme * .65 - n.attack * 1 - n.shock * 2 - n.sulk * (1.6 + Math.sin(t * 16 + a.s) * .6) + rub * a.s, 0, a.s * (.45 - n.scheme * .5 + n.shock * .5)); a.l.rotation.set(-.6 - n.scheme * .75 + n.attack * .5 + n.shock * .4, 0, -a.s * n.scheme * .85); });
      beam.material.opacity = n.attack * (.2 + .08 * Math.sin(t * 24)); }
  };
  return A;
}
