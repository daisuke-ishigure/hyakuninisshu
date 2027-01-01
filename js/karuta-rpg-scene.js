/* 百人一首 3D RPG（karuta-rpg.html）の3D：人の動き・カメラ・空と光・景色の変化の、どの村にも共通のしくみ。物語の進行は js/karuta-rpg.js。
   村ごとの景色は js/karuta-rpg-land1.js・-land2.js（道・家・木・その村だけの動き act）。部品は js/karuta-rpg-kit.js、登場人物は js/karuta-rpg-figure.js。
   村をうつるときは dispose() して createScene() を作り直す（描画の土台 renderer は使い回す）。
   座標：1 が約1m、x は東、z は南（カメラは南から見下ろす）、y=0 が地面。歩ける範囲は BOUND。
   景色の変化：緑の広がりは「中心と半径」の組（uL）で表し、地面・草・花・木のシェーダーが同じ式 lush() で見る。歌がそろうと、その人の足もとから半径が広がる。
   村全体の明るさ（空・日ざし・かすみ）は happy（0〜1）で決まる。 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeMats, hero as makeHero, animal, pose, merge, canvasTex, makeGift, makeHalf, makeLoad, hammer, palm } from './karuta-rpg-figure.js?20270101-23';
import { V, clamp, lerp, smooth, rng, U, patch, IP, pathDist, groundTex, plankTex, thatchTex, textTex, decreeTex, FONT, std, add, box, cyl, ball, grp, frus, makeParticles } from './karuta-rpg-kit.js?20270101-23';
import { land1 } from './karuta-rpg-land1.js?20270101-23';
import { land2 } from './karuta-rpg-land2.js?20270101-23';
import { land3 } from './karuta-rpg-land3.js?20270101-23';
import { land4 } from './karuta-rpg-land4.js?20270101-23';
import { land5 } from './karuta-rpg-land5.js?20270101-23';

export const CANCEL = Symbol('cancel');
export const BOUND = { x0: -19, x1: 19.4, z0: -13.2, z1: 12.6 };
export const LANDS = { 1: land1, 2: land2, 3: land3, 4: land4, 5: land5 }; let renderer = null;

export function createScene(canvas, { story, mobile = false, reduced = false, onStep = () => {} }) {
  const land = LANDS[story.id], { hill, houses: HOUSES } = land, pathD = pathDist(land.paths, land.plaza); HOUSES.forEach(o => { o.fix = 0; o.open = false; });
  if (!renderer) renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); let ratio = Math.min(mobile ? 1.75 : 2, devicePixelRatio || 1);
  renderer.setPixelRatio(ratio); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose(); }
  scene.fog = new THREE.Fog(0xcbb89a, 26, 78); const camera = new THREE.PerspectiveCamera(38, 1, .3, 260);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8a7a58, .7), sun = new THREE.DirectionalLight(0xffffff, 2); sun.castShadow = true; sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .03; Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 60 }); scene.add(hemi, sun, sun.target);
  const fx = makeParticles(scene), rnd = (a, b) => a + Math.random() * (b - a), R = rng(42);
  const colliders = [], block = (x, z, r) => { const c = { x, z, r }; colliders.push(c); return c; }, wall = (x, z, w, d) => { const c = { x, z, w: w / 2, d: d / 2 }; colliders.push(c); return c; };

  /* 空と月 */
  const skyU = { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, n: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: skyU, vertexShader: 'varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 a, b; uniform float n; varying vec3 d; float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); } float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() { vec3 v = normalize(d); vec3 c = mix(b, a, smoothstep(0., .55, v.y)); vec2 q = v.xz / (v.y + .18) * 1.6; float cl = ns(q) * .5 + ns(q * 2.1) * .3 + ns(q * 4.3) * .2; c = mix(c, mix(vec3(1.), b, .35), smoothstep(.5, .78, cl) * .55 * smoothstep(.02, .2, v.y) * (1. - n * .85));
      vec2 s = v.xy * 90.; float st = step(.985, h(floor(s))) * smoothstep(.45, .1, length(fract(s) - .5)); c += st * n * smoothstep(.05, .3, v.y); gl_FragColor = vec4(c, 1.); #include <colorspace_fragment>
      }` })); sky.material.fragmentShader = sky.material.fragmentShader.replace('gl_FragColor = vec4(c, 1.); #include', 'gl_FragColor = vec4(c, 1.);\n#include'); sky.renderOrder = -10; scene.add(sky);
  /* 月の絵：餅をつくうさぎ（左：きねをふり上げる・右：つく）。2つの絵を、つくリズムで切りかえる */
  const moonTex = canvasTex(1024, 512, g => { g.fillStyle = '#fff3c4'; g.fillRect(0, 0, 1024, 512); [0, 1].forEach(hit => {
    g.save(); g.beginPath(); g.rect(hit * 512, 0, 512, 512); g.clip(); g.translate(hit * 512, 0); const el = (x, y, a, b, r = 0) => { g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fill(); }, bar = (x0, y0, x1, y1, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    g.fillStyle = 'rgba(226,204,146,.4)'; [[110, 120, 40], [400, 110, 46], [90, 300, 30], [430, 270, 28]].forEach(([x, y, r]) => el(x, y, r, r)); el(256, 430, 190, 34);
    g.fillStyle = g.strokeStyle = '#c9a154'; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(286, 330); g.lineTo(402, 330); g.quadraticCurveTo(396, 366, 366, 378); g.lineTo(366, 396); g.quadraticCurveTo(396, 404, 400, 428); g.lineTo(288, 428); g.quadraticCurveTo(292, 404, 322, 396); g.lineTo(322, 378); g.quadraticCurveTo(292, 366, 286, 330); g.fill();   // うす
    g.fillStyle = '#fffbea'; el(344, 328, 46, hit ? 9 : 15);   // もち
    g.fillStyle = '#c9a154'; const d = hit ? 12 : 0; el(172, 356, 52, 66, .12); el(128, 392, 17, 16); el(168, 420, 58, 15); el(198 + d, 262 + d * .6, 41, 36, .1); el(172 + d, 190 + d, 14, 48, -.28 - hit * .16); el(204 + d, 186 + d, 14, 48, .06 - hit * .16); g.fillStyle = '#fff3c4'; el(214 + d, 256 + d * .6, 5, 6);   // うさぎ
    if (hit) { bar(196, 330, 352, 252, 13); bar(188, 322, 246, 300, 22); bar(352, 226, 352, 314, 34); } else { bar(206, 330, 300, 184, 13); bar(192, 322, 236, 286, 22); bar(262, 160, 338, 208, 34); }   // きね
    g.restore(); }); }); moonTex.repeat.set(.5, 1); moonTex.anisotropy = 4;
  const moon = grp(scene, land.moonX ?? 9, 14, -88); { const m = new THREE.Mesh(new THREE.CircleGeometry(5.2, 48), new THREE.MeshBasicMaterial({ fog: false, transparent: true, toneMapped: false, map: moonTex })), h = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), new THREE.MeshBasicMaterial({ fog: false, transparent: true, depthWrite: false, toneMapped: false, map: canvasTex(256, 256, (g, w) => { const q = g.createRadialGradient(128, 128, 30, 128, 128, 128); q.addColorStop(0, 'rgba(255,240,190,.75)'); q.addColorStop(.4, 'rgba(255,232,170,.2)'); q.addColorStop(1, 'rgba(255,232,170,0)'); g.fillStyle = q; g.fillRect(0, 0, w, w); }) })); h.position.z = -.2; moon.add(h, m); moon.visible = false; }

  /* 地面 */
  const TS = mobile ? 1536 : 2048, dry = groundTex(TS, false, land), wet = groundTex(TS, true, land); dry.anisotropy = wet.anisotropy = 8;
  const noiseT = canvasTex(256, 256, (g, w) => { const d = g.createImageData(w, w), r = rng(3); for (let i = 0; i < w * w; i++) { const v = 150 + r() * 90; d.data.set([v, v, v, 255], i * 4); } g.putImageData(d, 0, 0); }); noiseT.wrapS = noiseT.wrapT = THREE.RepeatWrapping;
  const groundM = std(0xffffff, { map: dry, roughness: 1 }); groundM.userData.u = { uWet: { value: wet }, uNo: { value: noiseT } };
  patch(groundM, 'vWp = (modelMatrix * vec4(position, 1.)).xyz;', `float lu = lush(vWp.xz); vec3 A = diffuseColor.rgb, B = texture2D(uWet, vMapUv).rgb; diffuseColor.rgb = mix(A, B, lu) * (.74 + .4 * texture2D(uNo, vWp.xz * .31).r * texture2D(uNo, vWp.xz * .07).r * 1.5); diffuseColor.rgb += vec3(1., .85, .35) * uGlow * 1.4 * smoothstep(0., .5, lu) * smoothstep(1., .5, lu);`, 'uniform sampler2D uWet, uNo;');
  { const g = new THREE.PlaneGeometry(96, 96, 96, 96); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, hill(x, z) - land.dent(x, z)); } g.computeVertexNormals(); const m = new THREE.Mesh(g, groundM); m.receiveShadow = true; scene.add(m); }

  /* 草・花・木 */
  const free = (x, z, m = .15) => land.free(x, z, m); U.uG0.value.setRGB(...land.grass[0]); U.uG1.value.setRGB(...land.grass[1]);
  const grassG = (() => { const pos = [], n = 5; for (let i = 0; i < n; i++) { const a = i / n * 6.28 + .4, c = Math.cos(a), s = Math.sin(a), w = .032, h = .2 + (i % 3) * .06, L = .11; pos.push(c * .02 - s * w, 0, s * .02 + c * w, c * .02 + s * w, 0, s * .02 - c * w, c * L, h, s * L); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); return g; })();
  const grassM = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1 }), `${IP} transformed.y *= mix(.4, 1.15, vLu); transformed.xz += sin(uT * 1.7 + ip.x * .8 + ip.y * .6) * .05 * position.y / .3; vWp = position;`, 'diffuseColor.rgb = mix(uG0, uG1, vLu) * (.55 + vWp.y * 2.4);', '', true);
  const inst = (geo, mat, list, shadow = false) => { const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(), c = new THREE.Color(); list.forEach(([x, y, z, s, ry = 0, col], i) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (col) m.setColorAt(i, c.set(col)); }); m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m; };
  { const l = []; let guard = 0; while (l.length < (mobile ? 6500 : 11000) && guard++ < 60000) { const x = R() * 48 - 24, z = R() * 38 - 20; if (free(x, z) && R() < .35 + .65 * (Math.sin(x * .9) * Math.cos(z * .8) * .5 + .5)) l.push([x, hill(x, z), z, .5 + R() * .6, R() * 6]); } inst(grassG, grassM, l); }
  const flowerG = (() => { const pos = [], col = []; const tri = (a, b, c, k) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) col.push(...k); }; for (let i = 0; i < 5; i++) { const a = i * 1.2566, p = (r, q, y) => [Math.cos(a + q) * r, y, Math.sin(a + q) * r]; tri([0, .2, 0], p(.085, .42, .225), p(.1, 0, .235), [1, 1, 1]); tri([0, .2, 0], p(.1, 0, .235), p(.085, -.42, .225), [1, 1, 1]); tri([0, .222, 0], p(.03, .63, .225), p(.03, -.63, .225), [1, .8, .1]); } tri([-.008, 0, 0], [.008, 0, 0], [0, .2, 0], [.25, .5, .15]); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); return g; })();
  const flowerM = patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .8 }), `${IP} transformed *= smoothstep(.45, 1., vLu) * (1. + .06 * sin(uT * 2. + ip.x * 3.));`, '', '', true);
  { const l = [], cs = land.flowers; let guard = 0; while (l.length < (mobile ? 520 : 820) && guard++ < 9000) { const cx = R() * 42 - 21, cz = R() * 30 - 15, c = cs[Math.floor(R() * cs.length)]; for (let i = 0; i < 7; i++) { const x = cx + (R() - .5) * 1.6, z = cz + (R() - .5) * 1.4; if (free(x, z)) l.push([x, hill(x, z), z, .55 + R() * .5, R() * 6, c]); } } inst(flowerG, flowerM, l); }
  const M = { wood: std(0xffffff, { map: plankTex('#9c6b3f', '#8a5c34') }), old: std(0xffffff, { map: plankTex('#6d5a48', '#5a4a3b') }), beam: std(0x5f3f26), dark: std(0x3f342b), char: std(0x2a2522), plaster: std(0xf3ead6), stone: std(0xa9a499), stone2: std(0x8b877d), thatch: std(0xffffff, { map: thatchTex('#b08a4c', '#d9b670', '#7d5c2e'), roughness: 1 }), thatchOld: std(0xffffff, { map: thatchTex('#6a5b48', '#857558', '#43392d'), roughness: 1 }), tile: std(0x4a5563, { roughness: .55 }), shu: std(0xd9432a, { roughness: .5 }), gold: std(0xe8b33c, { metalness: .5, roughness: .35 }), white: std(0xfffaf0), iron: std(0x35353c, { metalness: .4, roughness: .5 }), straw: std(0xd8b469), red: std(0xb5303a), bark: std(0x5d4330), rope: std(0xe9dcb4) };
  const canopyM = patch(std(0xffffff, { roughness: 1 }), `${IP} float cy = ${'1.75'}; vec3 cc = vec3(0., cy, 0.); transformed = cc + (transformed - cc) * mix(.62, 1., vLu); transformed.x += sin(uT + ip.x) * .03 * transformed.y; vWp = position;`, `diffuseColor.rgb = mix(vec3(${land.dryTree || '.42, .34, .21'}), diffuseColor.rgb, vLu) * (.72 + .22 * vWp.y * .6);`);
  const cedarM = patch(std(0xffffff, { roughness: 1 }), `${IP} transformed.xz *= mix(.6, 1., vLu); vWp = position;`, `diffuseColor.rgb = mix(vec3(${land.dryTree || '.36, .31, .2'}), diffuseColor.rgb, vLu) * (.7 + .16 * vWp.y);`);
  const merged = build => { const g = new THREE.Group(); build(g); merge(g); return g.children[0].geometry; };
  const broadG = merged(g => [[0, 1.75, 0, .78], [.5, 1.5, .15, .5], [-.5, 1.55, .1, .54], [.1, 1.5, .5, .5], [-.1, 1.6, -.5, .52], [.15, 2.2, 0, .5]].forEach(([x, y, z, r]) => add(g, new THREE.IcosahedronGeometry(r, mobile ? 1 : 2), M.bark, x, y, z))), trunkG = merged(g => { cyl(g, M.bark, .14, .09, 1.5, 0, .75, 0); cyl(g, M.bark, .06, .03, .8, .2, 1.4, .05, 0, 0, -.6, 8); cyl(g, M.bark, .06, .03, .8, -.2, 1.5, 0, 0, 0, .6, 8); });
  const cedarG = merged(g => [[.95, 1.3, 1.1], [.78, 1.2, 1.75], [.58, 1.1, 2.4], [.36, .9, 3.0]].forEach(([r, h, y]) => add(g, new THREE.ConeGeometry(r, h, 14), M.bark, 0, y, 0)));
  { const b = [], c = [], t = []; for (let i = 0; i < 175; i++) { const a = R() * 6.283, d = 1 + R() * .75, x = Math.cos(a) * 23.5 * d, z = Math.sin(a) * 18.5 * d - 1; if (land.noTree(x, z)) continue; const s = 1 + R() * .9, y = hill(x, z) - .1; (R() < .45 ? c : b).push([x, y, z, s, R() * 6, land.broad[i % land.broad.length]]); }
    land.trees.forEach(([x, z], i) => { (i % 3 ? b : c).push([x, 0, z, 1.15 + R() * .3, R() * 6, land.broad[1]]); block(x, z, .45); });
    c.forEach(q => { q[5] = land.cedar[Math.floor(q[3] * 10) % 3]; }); b.concat(c).forEach(q => t.push(q.slice(0, 5))); inst(broadG, canopyM, b, true); inst(cedarG, cedarM, c, true); inst(trunkG, M.bark, t, true); }


  const world = grp(scene), live = [];   // world … 動かない物（最後にまとめる）
  const lanterns = [];   // ちょうちん（夜に光る）
  /* 家：こわれた姿と、直した姿 */
  function house(o, inn) {
    const { x, z, w, d } = o, good = grp(scene, x, 0, z), bad = grp(scene, x, 0, z), h = inn ? 1.75 : 1.5; wall(x, z, w + .1, d + .1);
    const body = (g, wd, pl) => { box(g, M.stone2, w + .2, .16, d + .2, 0, .08, 0); [-1, 0, 1].forEach(i => [-1, 1].forEach(j => box(g, M.beam, .13, h, .13, i * (w / 2 - .05), h / 2 + .1, j * (d / 2 - .05)))); box(g, pl, w - .1, h, .08, 0, h / 2 + .12, -d / 2 + .06); [-1, 1].forEach(s => box(g, pl, .08, h, d - .1, s * (w / 2 - .06), h / 2 + .12, 0)); box(g, wd, w, .16, .16, 0, h + .12, d / 2 - .05); };
    body(good, M.wood, M.plaster); const shoji = std(0xffffff, { map: textTex(256, 128, (g, a, b) => { g.fillStyle = '#fff4d8'; g.fillRect(0, 0, a, b); g.strokeStyle = '#7a5230'; g.lineWidth = 5; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * a / 8, 0); g.lineTo(i * a / 8, b); g.stroke(); } for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, i * b / 4); g.lineTo(a, i * b / 4); g.stroke(); } }), emissive: 0xffb84a, emissiveIntensity: 0 }); shoji.emissiveMap = shoji.map;
    const sw = w * (inn ? .3 : .42), sx = inn ? -w * .28 : -w * .2; add(good, new THREE.PlaneGeometry(sw, h * .72), shoji, sx, h * .5 + .14, d / 2 - .04); box(good, M.wood, w - sw - .5, h * .95, .06, inn ? w * .3 : w * .27, h / 2 + .1, d / 2 - .07); if (inn) { const nb = good.children.length; good.children[nb - 1].scale.x = .5; }
    box(good, M.wood, w + .1, .1, .5, 0, .2, d / 2 + .22);
    [[w + 1.2, d + 1.2, w + .35, d + .2, .34], [w + .35, d + .2, w - .5, d - 1.1, .52], [w - .5, d - 1.1, w - 1, .5, .46]].reduce((y, [a, b, c, e, H]) => { add(good, frus(a, b, c, e, H), M.thatch, 0, y, 0); return y + H; }, h - .02); cyl(good, M.beam, .09, .09, w - .7, 0, h + 1.36, 0, 0, 0, Math.PI / 2); [-1, 0, 1].forEach(i => box(good, M.beam, .09, .5, .09, i * (w * .28), h + 1.38, 0, .6)); [-1, 0, 1].forEach(i => box(good, M.beam, .09, .5, .09, i * (w * .28), h + 1.38, 0, -.6));
    let lamps = null;
    if (inn) {   // 宿の看板・のれん・ちょうちん
      const sign = textTex(128, 256, (g, a, b) => { g.fillStyle = '#5a3a20'; g.fillRect(0, 0, a, b); g.fillStyle = '#ffe9b8'; g.font = `108px ${FONT}`; g.textAlign = 'center'; g.fillText('お', a / 2, 112); g.fillText('宿', a / 2, 224); }); box(good, M.beam, .5, .95, .05, w * .47, 1.45, d / 2 + .5); add(good, new THREE.PlaneGeometry(.42, .86), std(0xffffff, { map: sign }), w * .47, 1.45, d / 2 + .53);
      const nt = textTex(384, 128, (g, a, b) => { g.fillStyle = '#2f5d8c'; g.fillRect(0, 0, a, b); g.fillStyle = '#fff'; [['お', 64], ['や', 192], ['ど', 320]].forEach(([c, q]) => { g.font = `84px ${FONT}`; g.textAlign = 'center'; g.fillText(c, q, 92); }); g.clearRect(126, 40, 4, 90); g.clearRect(254, 40, 4, 90); }); const no = o.noren = add(scene, new THREE.PlaneGeometry(1.5, .5, 12, 4), std(0xffffff, { map: nt, side: THREE.DoubleSide, transparent: true }), x + .25, h - .28, z + d / 2 + .08); no.visible = false; const p0 = no.geometry.attributes.position.array.slice(); live.push(t => { const p = no.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(t * 2 + p0[i * 3] * 3) * .05 * (.25 - p0[i * 3 + 1])); p.needsUpdate = true; });
      lamps = [-1, 1].map(s => { const l = lantern(good, s * (w / 2 + .15), h - .22, d / 2 + .45); return l; });
    }
    merge(good);
    // こわれた姿
    box(bad, M.stone2, w + .2, .16, d + .2, 0, .08, 0); [[-1, -1, 1, 0], [1, -1, .8, .1], [-1, 1, .55, -.12], [1, 1, .95, .05], [0, -1, 1, 0]].forEach(([i, j, k, r]) => box(bad, M.char, .13, h * k, .13, i * (w / 2 - .05), h * k / 2 + .1, j * (d / 2 - .05), 0, 0, r)); box(bad, M.old, w * .55, h * .75, .08, -w * .2, h * .375 + .12, -d / 2 + .06); box(bad, M.old, w * .28, h * .4, .08, w * .3, h * .2 + .12, -d / 2 + .06, 0, 0, .06); box(bad, M.old, .08, h * .5, d * .55, -w / 2 + .06, h * .25 + .1, -.2);
    const rf = grp(bad, -w * .16, h * .74, -.1); rf.rotation.set(.16, .04, .3); add(rf, frus(w * .84, d + .7, w * .4, .6, .72), M.thatchOld); box(bad, M.thatchOld, w * .44, .14, d * .72, w * .29, .36, .35, .1, .25, -.24); [[.3, .1, 1.1], [1.1, .5, .5], [-.5, 1.1, 1.3], [.9, 1.4, .2]].forEach(([a, b, r]) => box(bad, M.char, 1.7, .1, .1, a, .34, b - .3, 0, r, .16)); [[1.5, 1.1], [.6, 1.3], [-1.1, 1.2], [1.8, .4]].forEach(([a, b], i) => ball(bad, M.stone2, a, .16, b, .2 - i * .02, .15, .18)); merge(bad);
    good.visible = false; return Object.assign(o, { good, bad, shoji, lamps, fix: 0, inn });
  }
  function lantern(p, x, y, z, big = 1) { const m = std(0xf0703a, { emissive: 0xff8a2a, emissiveIntensity: 0 }); lanterns.push(m); const g = grp(scene, p === scene ? x : p.position.x + x, y, p === scene ? z : p.position.z + z); const b = ball(g, m, 0, 0, 0, .15 * big, .2 * big, .15 * big); [-1, 1].forEach(s => cyl(g, M.char, .08 * big, .08 * big, .045, 0, s * .19 * big, 0)); b.castShadow = false; g.userData.m = m; return g; }
  const flameG = new THREE.ConeGeometry(.13, .42, 10), flameM = new THREE.MeshBasicMaterial({ color: 0xffa52e, toneMapped: false, transparent: true, opacity: .9 }), flameM2 = new THREE.MeshBasicMaterial({ color: 0xffe07a, toneMapped: false }); const flame = (x, z, s) => { const g = grp(scene, x, 0, z); [[0, 0], [.13, .05], [-.12, .04], [.02, -.12]].forEach(([a, b], i) => { const m = new THREE.Mesh(flameG, i ? flameM : flameM2); m.position.set(a, .22, b); g.add(m); }); g.scale.setScalar(s); live.push(t => g.children.forEach((m, i) => { m.scale.set(1, .8 + Math.sin(t * 11 + i * 2) * .25, 1); m.rotation.z = Math.sin(t * 7 + i) * .12; })); return g; };

  /* 蝶 */
  const bf = Array.from({ length: 7 }, (_, i) => { const g = grp(scene), m = std([0xfff06a, 0xffffff, 0x9fd0ff][i % 3], { side: THREE.DoubleSide }), w = [-1, 1].map(s => { const p = grp(g); const q = new THREE.Mesh(new THREE.CircleGeometry(.07, 10), m); q.rotation.x = -Math.PI / 2; q.position.x = s * .065; p.add(q); return [p, s]; }); g.visible = false; return { g, w, a: i * 2.1, cx: rnd(-12, 12), cz: rnd(-4, 9) }; });
  live.push(t => bf.forEach((b, i) => { if (!b.g.visible) return; const a = t * .5 + b.a; b.g.position.set(b.cx + Math.sin(a) * 2.2 + Math.sin(a * 2.3) * .5, .8 + Math.sin(a * 3) * .3, b.cz + Math.cos(a * 1.3) * 1.8); b.g.rotation.y = a * 1.2; b.w.forEach(([p, s]) => { p.rotation.z = s * Math.sin(t * 15 + i) * .9; }); }));

  /* ── 人 ── */
  makeMats(); const people = new Map(), shadowG = new THREE.CircleGeometry(.34, 24), shadowM = new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: .18, depthWrite: false });
  function person(id, f, x, z, ry = 0) { const h = grp(scene, x, 0, z, ry); h.add(f.root); const s = new THREE.Mesh(shadowG, shadowM); s.rotation.x = -Math.PI / 2; s.position.y = .02; s.scale.setScalar(f.size); h.add(s); const p = { id, f, h, x, z, ry, face: ry, act: 'idle', mood: '', talking: false, phase: 0, speed: 0, since: 9, to: null, r: .36 * f.size, vis: true, look: 0, sit: false }; people.set(id, p); return p; }
  story.people.forEach(p => person(p.id, animal(p.kind, p.look3d), ...land.home[p.id])); person('elder', animal('goat'), ...land.home.elder); Object.entries(story.extra || {}).forEach(([id, e]) => person(id, animal(e.kind, e.look3d), ...e.home)); story.crowd.forEach((c, i) => { const f = animal(c.kind, { hue: c.hue }), p = person(`c${i}`, f, c.x, c.z, i % 2 ? .4 : -.3); p.home = [c.x, c.z]; if (c.plain) [f.armor, f.hat].forEach(o => { if (o) o.visible = false; }); });
  let me = null; const solids = () => [...people.values()].filter(p => p !== me && p.vis);
  function setHero(team) { if (me) { scene.remove(me.h); people.delete('me'); } const s = story.start; me = person('me', makeHero(team === 'lion' ? 1 : 0), s.x, s.z, s.ry); me.h.traverse(m => { if (m.isMesh && m.material.isMeshStandardMaterial) m.material.envMapIntensity = .45; }); }
  // 主人公を選ぶ画面：神社の前に、パンダとライオンがならぶ
  function heroes(on) { ['h0', 'h1'].forEach((k, i) => { const p = people.get(k); if (p) { scene.remove(p.h); people.delete(k); } if (on) person(k, makeHero(i), -15 + (i ? .85 : -.85), -4.3, i ? -.18 : .18); }); if (me) show(me, !on); if (on) { const p = people.get('elder'); show(p, false); camera2.shot([-15, 1.75, 1.2], [-15, .95, -4.5]); camera2.cut(); } else show(people.get('elder'), true); }
  const show = (p, on) => { p.vis = on; p.h.visible = on; };
  const turn = (p, x, z) => { p.face = Math.atan2(x - p.x, z - p.z); };

  /* ── 時間の仕事（tween・wait・walk）。やめると CANCEL で全部止まる ── */
  let jobs = [], clock = 0;
  const job = step => new Promise((ok, ng) => { jobs.push({ step, ok, ng }); });
  function tween(sec, fn) { let t = 0; return job(dt => { t = Math.min(1, t + dt / sec); fn(t * t * (3 - 2 * t)); return t >= 1; }); }
  const wait = sec => tween(sec, () => {});
  function walk(id, x, z, speed = 2.6, through = true) { const p = typeof id === 'string' ? people.get(id) : id; p.to = { x, z, speed, through }; let stuck = 0, lx = p.x, lz = p.z; return job(dt => { if (!p.to || p.to.x !== x || p.to.z !== z) return true; stuck = Math.hypot(p.x - lx, p.z - lz) < speed * dt * .2 ? stuck + dt : 0; lx = p.x; lz = p.z; if (stuck > .7) { p.to = null; return true; } return false; }); }
  function cancel() { const j = jobs; jobs = []; j.forEach(q => q.ng(CANCEL)); people.forEach(p => { p.to = null; }); }

  const puff = (x, z, n, k = 1) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28); fx.add(V(x + Math.cos(a) * .3 * k, rnd(.05, .5), z + Math.sin(a) * .3 * k), V(Math.cos(a) * rnd(.4, 1.4) * k, rnd(.3, 1.1), Math.sin(a) * rnd(.4, 1.4) * k), { life: rnd(.7, 1.3), size: .22 * k, grow: .5 * k, color: '#cbb894', a: .5, drag: 2.5 }); } };
  const glitter = (x, z, n, y = .3, c = ['#ffe27a', '#fff6cf', '#ffc6d8']) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), r = rnd(0, .7); fx.add(V(x + Math.cos(a) * r, y + rnd(0, .4), z + Math.sin(a) * r), V(Math.cos(a) * .3, rnd(.7, 1.9), Math.sin(a) * .3), { life: rnd(.8, 1.7), size: rnd(.06, .14), color: c[i % c.length], drag: 1.2 }); } };

  // 光の道案内：from から to へ、光のつぶが弧をえがいて飛ぶ
  function guide(a, b) { const [x0, z0] = [people.get(a).x, people.get(a).z], q = people.get(b); return tween(2.6, t => { const x = lerp(x0, q.x, t), z = lerp(z0, q.z, t), y = 1.2 + Math.sin(Math.PI * t) * 2.4; for (let i = 0; i < 3; i++) fx.add(V(x + rnd(-.1, .1), y + rnd(-.1, .1), z + rnd(-.1, .1)), V(rnd(-.15, .15), rnd(-.3, .1), rnd(-.15, .15)), { life: rnd(1, 2.2), size: rnd(.08, .2), color: ['#ffe27a', '#fff6cf', '#ffd0dc'][i], drag: 1 }); }).then(() => glitter(q.x, q.z, 20, 1)); }

  /* ── 景色 ── */
  const env = { happy: 0, to: 0, night: 0, nightTo: 0, dusk: 0, duskTo: 0, snow: false, fest: false, smoke: true }, C = (...h) => h.map(x => new THREE.Color(x));
  const SKY = { top: C('#8a8a90', '#3f97de'), low: C('#d9c19c', '#d6eef6'), fog: C('#cdbb9d', '#c4e2ea'), sun: C('#ffd9a8', '#fff1d6'), gnd: C('#8a7350', '#7f9a55') }, NIGHT = { top: new THREE.Color('#0b1638'), low: new THREE.Color('#33497e'), fog: new THREE.Color('#2a3a63'), sun: new THREE.Color('#a9c4ff') }, DUSK = { top: new THREE.Color('#d98a78'), low: new THREE.Color('#ffa45c'), fog: new THREE.Color('#e9a980'), sun: new THREE.Color('#ff9d5c') }, _c = new THREE.Color();
  Object.entries(land.sky || {}).forEach(([k, c]) => SKY[k][0].set(c));   // 歌がそろう前の空の色（村ごと）
  let above = false;   // 全体を見ているところか（霧を遠くへ下げる）
  function setEnv() { const h = env.happy, n = env.night, mix = (k, t) => t.lerpColors(SKY[k][0], SKY[k][1], h).lerp(DUSK[k] || SKY[k][1], DUSK[k] ? env.dusk : 0).lerp(NIGHT[k] || SKY[k][1], NIGHT[k] ? n : 0); mix('top', skyU.a.value); mix('low', skyU.b.value); skyU.n.value = n; mix('fog', scene.fog.color); mix('sun', sun.color); sun.intensity = lerp(lerp(1.7, 2.35, h), .8 * (land.dark || 1), n); hemi.intensity = lerp(lerp(.5, .62, h), .34 * (land.dark || 1), n); hemi.color.copy(skyU.b.value).lerp(_c.set('#ffffff'), .5); mix('gnd', hemi.groundColor); renderer.toneMappingExposure = lerp(.9, .92, h) * (1 - n * (land.gloom || 0)); scene.fog.near = above ? 130 : lerp(20, 34, h); scene.fog.far = above ? 330 : lerp(66, 98, h);
    const glow = .35 + n * 2.2; HOUSES.forEach(o => { o.shoji.emissiveIntensity = o.fix ? n * .9 + (o.inn && o.open ? .28 : 0) : 0; }); lanterns.forEach(m => { m.emissiveIntensity = glow; }); here.light(n); moon.visible = n > .02; moon.children.forEach((m, i) => { m.material.opacity = n; }); moon.position.y = lerp(4, env.moonY || land.moonY || 23, smooth(.1, 1, n)); }
  const L0 = land.base; U.uL.value.forEach(u => u.set(0, 0, 0)); U.uL.value[0].set(...L0); U.uGrow.value = U.uPlum.value = U.uGlow.value = 0;
  // 歌がそろった人の足もとから、緑が広がる
  function bloom(id, fast) { const [x, z, rad, k] = land.bloom[id], u = U.uL.value[k]; u.set(x, z, u.z); if (fast) { u.z = rad; return Promise.resolve(); } sun.shadow.needsUpdate = true; return tween(rad > 30 ? 4.6 : 3.4, t => { u.z = .1 + rad * t; U.uGlow.value = Math.sin(Math.PI * t) * 1.1; if (Math.random() < .8) { const a = rnd(0, 6.28), r = u.z * rnd(.75, 1); fx.add(V(x + Math.cos(a) * r, .2, z + Math.sin(a) * r), V(0, rnd(.6, 1.6), 0), { life: 1.2, size: .13, color: ['#ffe27a', '#ffffff', '#c8f08a'][Math.floor(Math.random() * 3)] }); } }).then(() => { U.uGlow.value = 0; }); }
  const setHappy = (v, fast) => { env.to = v; if (fast) env.happy = v; };
  const act = {
    fix(i, fast) { const o = HOUSES[i]; if (o.fix) return null; o.fix = 1; o.good.visible = true; if (fast) { o.bad.visible = false; return null; } puff(o.x, o.z + 1.2, 26, 2); return tween(.9, t => { o.bad.scale.set(1, 1 - t, 1); const s = t < .7 ? t / .7 * 1.08 : 1.08 - (t - .7) / .3 * .08; o.good.scale.set(1, Math.max(.01, s), 1); }).then(() => { o.bad.visible = false; glitter(o.x, o.z + 1.6, 24, 1); }); },
    night: v => { env.nightTo = v; }, dusk: v => { env.duskTo = v; }, snow: on => { env.snow = on; }, butterflies: n => bf.forEach((b, i) => { b.g.visible = i < n; }),
    seat(id, x, z, ry, a) { const p = people.get(id); Object.assign(p, { x, z, ry, face: ry, rest: a || 'idle' }); p.h.position.set(x, 0, z); if (id === 'me') { cam.yaw = 0; cam.near = 1; } },
  };

  /* ── カメラ ── */
  const cam = { mode: 'follow', p: V(0, 9, 14), l: V(), tp: V(), tl: V(), k: 4, pad: 0, padNow: 0, who: null, shake: 0, yaw: 0, near: 1 }; let W = 1, H = 1, tall = false;
  function follow() { const d = tall ? 15.6 : 13.4; cam.tl.set(clamp(me.x, -15.5, 16), .7, clamp(me.z, -11.6, 10.6)); cam.tp.set(cam.tl.x, cam.tl.y + d * .63, cam.tl.z + d * .775); cam.k = 5; }
  const spin = (x, z, a) => [x * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - x * Math.sin(a)];
  function talkCam(p) { const mx = (me.x + p.x) / 2, mz = (me.z + p.z) / 2, y = .78 * Math.max(1, p.f.size * .95), d = (tall ? 7.3 : 4.4) * cam.near, [ox, oz] = spin(.25, d * .98, cam.yaw); cam.tl.set(mx, y, mz); cam.tp.set(mx + ox, y + d * .22, mz + oz); cam.k = 4.5; }
  const stand = (p, a) => { const [x, z] = spin(-1.1 - p.r * .5, .42, a); return [p.x + x, p.z + z]; };
  // 会話の向き：二人の顔が木・家・ほかの人にかくれない角度をえらぶ（まず正面、だめなら左右へ少しずつ回し、最後はカメラを近づける）
  const stuck = (x, z, m) => colliders.some(q => !q.off && (q.ea ? Math.hypot((x - q.x) / (q.ea + m), (z - q.z) / (q.eb + m)) < 1 : q.r ? Math.hypot(x - q.x, z - q.z) < q.r + m : Math.abs(x - q.x) < q.w + m && Math.abs(z - q.z) < q.d + m));   // 物に当たる場所か
  const eyeRay = new THREE.Raycaster();
  const blockers = (...qs) => { scene.updateMatrixWorld(true); const own = new Set(), ms = []; qs.forEach(q => q.h.traverse(o => own.add(o))); scene.traverseVisible(o => { if (o.isMesh && !own.has(o) && !o.material.isShaderMaterial && !(o.material.transparent && o.material.opacity < .4)) ms.push(o); }); return ms; };
  const headY = p => p.f.head.getWorldPosition(V()).y, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function seen(p, from, ms) { const y = headY(p), a = Math.atan2(from.x - p.x, from.z - p.z); let n = 0; for (const u of [-.22, 0, .22]) { const [dx, dz] = spin(u, .42 * p.f.size, a), d = V(p.x + dx, y, p.z + dz).sub(from), L = d.length(); eyeRay.set(from, d.normalize()); eyeRay.near = .3; eyeRay.far = L; if (!eyeRay.intersectObjects(ms, false).length) n++; } return n; }
  // セリフごと：話す人の顔が見えるようにする。後ろ向きなら振りむき、画面の外や物のかげなら、その人が見える所へカメラを移す
  const probe = new THREE.PerspectiveCamera(); let turned = null, again = null;
  function speak(id, re) {   // re … おじぎなどが終わったころの、確かめ直し
    const p = people.get(id); again = p && !re ? { id, t: .45 } : null; if (turned && turned.p !== p) { if (turned.p.face === turned.to) turned.p.face = turned.from; turned = null; } if (!p || !p.vis || !me || env.still) return;   // env.still … みんなで空を見上げている間は、カメラを動かさない
    aim(); p.h.visible = true; const ms = blockers(p), y = headY(p); probe.copy(camera, false); probe.position.copy(cam.tp); probe.lookAt(cam.tl); probe.setViewOffset(W, H, 0, cam.pad / 2, W, H); probe.updateMatrixWorld(true);
    const n = V(p.x, y, p.z).project(probe), inside = Math.abs(n.x) < .86 && n.y < .9 && n.y > -1 + 2 * cam.pad / H + .12 && n.z < 1; let a = Math.atan2(cam.tp.x - p.x, cam.tp.z - p.z);
    if (!inside || seen(p, cam.tp, ms) < 2) {
      const d = tall ? 5.6 : 3.9, ty = .8 * Math.max(1, p.f.size * .95); let best = null, top = -1;
      // 手前の人が大きくかぶる所は、後まわし。低い所からで無理なら、上から見る
      const crowd = at => { let c = 0; people.forEach(q => { if (q !== p && q.vis && Math.hypot(q.x - at.x, headY(q) - at.y, q.z - at.z) < 2.3 * (q.f.size || 1)) c++; }); return c; };
      // みんなで並んでいる場（party）：正面の側から。前の人にかくれるなら、少しずつ高くする
      if (p.rest === 'party') for (const [k, up] of [[1, .2], [1, .4], [.85, .6], [.85, .85]]) { for (const da of [0, .35, -.35, .7, -.7, 1.05, -1.05]) { const [x, z] = spin(0, d * k, da), at = V(p.x + x, ty + d * k * up, p.z + z), c = seen(p, at, ms) - Math.min(2, crowd(at) * .8); if (c > top) { top = c; best = [at, da]; } if (c === 3) break; } if (top === 3) break; }
      if (top < 2) for (const [k, up] of [[1, .2], [.7, .2], [1, .5], [.8, .6]]) { for (const da of [0, .35, -.35, .7, -.7, 1.05, -1.05, 1.4, -1.4, 1.9, -1.9, 2.5, -2.5, Math.PI]) { const [x, z] = spin(0, d * k, a + da), at = V(p.x + x, ty + d * k * up, p.z + z), c = seen(p, at, ms) - Math.min(2, crowd(at) * .8); if (c > top) { top = c; best = [at, a + da]; } if (c === 3) break; } if (top === 3) break; }
      const far = cam.tp.distanceTo(best[0]) > 5; cam.mode = 'shot'; cam.tp.copy(best[0]); cam.tl.set(p.x, ty, p.z); cam.k = 4; a = best[1]; if (far) { cam.p.copy(cam.tp); cam.l.copy(cam.tl); }
    }
    const off = wrap(a - p.face); if (Math.abs(off) > 1 && !p.keep) { const from = p.face; p.face = a - Math.sign(off) * .6; turned = { p, from, to: p.face }; }
  }
  function talkView(p) {
    const ms = blockers(p, me);
    const hp = p.f.head.getWorldPosition(V()).y, hm = me.f.head.getWorldPosition(V()).y, x0 = me.x, z0 = me.z; let best = [0, 1], top = -9;
    for (const near of [1, .72]) for (const a of [0, .3, -.3, .6, -.6, .9, -.9, 1.2, -1.2, 1.6, -1.6]) {
      const [x, z] = stand(p, a); const hit = stuck(x, z, .34); if (a && hit) continue;
      me.x = x; me.z = z; cam.yaw = a; cam.near = near; talkCam(p); let n = 0;
      for (const [cx, cy, cz] of [[p.x, hp, p.z], [x, hm, z]]) for (const [u, v] of [[-.24, .04], [.24, .04], [0, -.16]]) { const [dx, dz] = spin(u, .36, a), d = V(cx + dx, cy + v, cz + dz).sub(cam.tp), L = d.length(); eyeRay.set(cam.tp, d.normalize()); eyeRay.near = .3; eyeRay.far = L; if (!eyeRay.intersectObjects(ms, false).length) n++; }
      if (hit) n -= 4; if (n > top) { top = n; best = [a, near]; } if (n === 6) break;
    }
    me.x = x0; me.z = z0; [cam.yaw, cam.near] = best;
  }
  /* 全体を見る：歩ける範囲（BOUND）が全部画面に入る高さから見下ろす。遠くまで見えるように、霧と影の範囲も広げる */
  
  function overview() { const el = (tall ? 66 : 54) * Math.PI / 180, w = BOUND.x1 - BOUND.x0 + 1, h = BOUND.z1 - BOUND.z0 + 4, t = Math.tan(camera.fov * Math.PI / 360), d = Math.max(w / 2 / t / (W / H) + h / 2 * Math.cos(el), h / 2 * Math.sin(el) / t / .78 + h / 2 * Math.cos(el)); cam.tl.set((BOUND.x0 + BOUND.x1) / 2, 0, (BOUND.z0 + BOUND.z1) / 2 - (tall ? 0 : 1.2)); cam.tp.set(cam.tl.x, Math.sin(el) * d, cam.tl.z + Math.cos(el) * d); cam.k = 3.4; }
  function wide(on) { if (above === on) return; above = on; const c = sun.shadow.camera, r = on ? 27 : 13; Object.assign(c, { left: -r, right: r, top: r, bottom: -r, far: on ? 90 : 60 }); c.updateProjectionMatrix(); sun.shadow.needsUpdate = true; }
  const camera2 = { follow() { cam.mode = 'follow'; }, over() { cam.mode = 'over'; }, talk(id) { const p = people.get(id); if (cam.who !== p) { cam.yaw = 0; cam.near = 1; } cam.mode = 'talk'; cam.who = p; }, shot(p, l, k = 3) { cam.mode = 'shot'; cam.tp.set(...p); cam.tl.set(...l); cam.k = k; if (tall) { const v = cam.tp.clone().sub(cam.tl); cam.tp.copy(cam.tl).addScaledVector(v, 1.3); } }, cut() { aim(); cam.p.copy(cam.tp); cam.l.copy(cam.tl); }, pad(px) { cam.pad = px; } };
  function aim() { if (cam.mode === 'follow' && me) follow(); else if (cam.mode === 'talk') talkCam(cam.who); else if (cam.mode === 'over') overview(); wide(cam.mode === 'over'); }
  // 話すときの立ち位置：カメラから見て、主人公は左の手前、相手は右。二人とも、顔がこちらに見える向き
  async function meet(id) { const p = people.get(id); people.forEach(q => { q.to = null; }); p.speed = 0; p.rest0 = p.face; camera2.talk(id); talkView(p); const [x, z] = stand(p, cam.yaw); await walk('me', x, z, 3.4, true); me.x = x; me.z = z; me.face = cam.yaw + .92; p.face = cam.yaw - .62; }
  // 村の人が、主人公のところへ歩いてくる（お手伝いのお礼）。通れる道がなければ、すぐ近くにあらわれる。backHome で元の所へ
  const clear = (a, b) => ![0, .25, .5, .75, 1].some(t => stuck(lerp(a[0], b[0], t), lerp(a[1], b[1], t), .3));
  async function visit(id) {
    const p = people.get(id), d = Math.hypot(p.x - me.x, p.z - me.z), a0 = Math.atan2(p.x - me.x, p.z - me.z), at = (a, r) => [me.x + Math.sin(a) * r, me.z + Math.cos(a) * r]; p.to = null; p.rest = null;
    const A = Array.from({ length: 16 }, (_, i) => a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .393), a = A.find(q => clear(at(q, 1.5), at(q, 4))) ?? A.find(q => !stuck(...at(q, 1.5), .3)) ?? a0, far = clear(at(a, 1.5), at(a, 4)) ? 4 : 1.6;
    if (d > 2) { if (!(d < 7 && clear([p.x, p.z], at(a, 1.5)))) { [p.x, p.z] = at(a, far); p.h.position.set(p.x, 0, p.z); puff(p.x, p.z, 8); } await walk(p, ...at(a, 1.5), 3.6); } turn(p, me.x, me.z); turn(me, p.x, p.z);
  }
  async function backHome(id) { const p = people.get(id), h = p.home; if (clear([p.x, p.z], h)) { await walk(p, h[0], h[1], 2.2); return; } await wait(1.2); puff(p.x, p.z, 8); [p.x, p.z] = h; p.h.position.set(p.x, 0, p.z); }
  function part() { const p = cam.who; if (p) p.face = p.ry; camera2.follow(); }

  /* ── 動き ── */
  const DECK = .01;
  function collide(p) { for (let k = 0; k < 2; k++) { for (const c of colliders) { if (c.off) continue; if (c.ea) { const dx = p.x - c.x, dz = p.z - c.z, q = Math.hypot(dx / (c.ea + p.r), dz / (c.eb + p.r)); if (q < 1 && q > 0) { p.x = c.x + dx / q; p.z = c.z + dz / q; } } else if (c.r) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + p.r; if (d < m) { const q = d || 1; p.x = c.x + dx / q * m; p.z = c.z + dz / q * m; } } else { const dx = p.x - c.x, dz = p.z - c.z, ox = c.w + p.r - Math.abs(dx), oz = c.d + p.r - Math.abs(dz); if (ox > 0 && oz > 0) { if (ox < oz) p.x += Math.sign(dx || 1) * ox; else p.z += Math.sign(dz || 1) * oz; } } } if (p === me) for (const q of solids()) { const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz), m = q.r + p.r; if (d < m && d > 0) { p.x = q.x + dx / d * m; p.z = q.z + dz / d * m; } } } p.x = clamp(p.x, BOUND.x0, BOUND.x1); p.z = clamp(p.z, BOUND.z0, BOUND.z1); }
  let quick = 1;   // 主人公の足の速さ（勇気が上がると速くなる）
  /* お祝いの場（rest が 'party'）：みんなで同じ動きをせず、一人ずつ、となりの人と話す・拍手する・手をふる・にこにこ見ている */
  function party(p, dt) {
    const q = p.pt || (p.pt = { t: rnd(.3, 2.5), act: 'idle', look: 0 }); if ((q.t -= dt) > 0) return q.act;
    let near = null, best = 2.1; people.forEach(o => { const d = Math.hypot(o.x - p.x, o.z - p.z); if (o !== p && o.vis && d < best) { best = d; near = o; } });
    const r = Math.random(), to = () => { let a = Math.atan2(near.x - p.x, near.z - p.z) - p.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); return clamp(a, -.6, .6); };
    if (near && r < .5) Object.assign(q, { act: 'talk', t: rnd(2, 3.6), look: to() }); else if (r < .56) Object.assign(q, { act: 'clap', t: rnd(1.4, 2.6), look: 0 }); else if (r < .64) Object.assign(q, { act: 'wave', t: rnd(1.1, 1.7), look: 0 }); else Object.assign(q, { act: 'idle', t: rnd(1.8, 4), look: near && r < .92 ? to() : 0 });
    return q.act;
  }
  /* とどける物（章に1つ。story の gift）：who … 持つ人、put … 置いた所。持つ人や置く所が変わると、前の所からなめらかに動く */
  const bowl = { g: null, who: null, put: null, key: '', k: 1, sec: .6, from: V(), full: true, kind: (story.people.find(p => typeof p.gift === 'string') || {}).gift }, bA = V(), bB = V(), LIFT = { soup: .012, onigiri: .055, cloth: .062 };
  function hold(p, sec = .6) { if (!bowl.kind) return; if (!bowl.g) { bowl.g = makeGift(bowl.kind); scene.add(bowl.g); } if (!p) { bowl.g.visible = false; bowl.who = bowl.put = null; bowl.key = ''; return; } if (!bowl.g.visible) bowl.key = ''; bowl.g.visible = true; bowl.who = p.x === undefined || !p.f ? null : p; bowl.put = bowl.who ? null : p; bowl.sec = sec; }
  const bowlFull = v => { bowl.full = v; const f = bowl.g && bowl.g.getObjectByName('food'); if (f) f.visible = v; };
  const busy = p => p === me && ['work', 'dig', 'cheer'].includes(p.act);   // お手伝いの間は、しまっておく（地面には置かない）
  const carry = p => (p.load && p.load.visible || p.reach || p.snack || bowl.who === p && !busy(p) ? (p.sip ? 'sip' : 'hold') : null);
  function bowlStep(dt) {
    if (!bowl.who && !bowl.put) return; const p = bowl.who, down = p && busy(p), key = p ? p.id + (down ? '-' : '') : 'put'; const to = bA;
    if (p && !down) { p.h.updateWorldMatrix(true, true); palm(p.f, -1, to); palm(p.f, 1, bB); to.add(bB).multiplyScalar(.5); to.y += LIFT[bowl.kind]; const a = p.ry0 ?? p.ry; to.x += Math.sin(a) * .02; to.z += Math.cos(a) * .02; }
    else if (p) { const a = (p.ry0 ?? p.ry) + 1.5; to.set(p.x + Math.sin(a) * .5, .02, p.z + Math.cos(a) * .5); } else to.set(bowl.put.x, bowl.put.y || .02, bowl.put.z);
    if (key !== bowl.key) { bowl.k = bowl.key ? 0 : 1; bowl.from.copy(bowl.g.position); bowl.key = key; }
    bowl.g.visible = !down; bowl.k = Math.min(1, bowl.k + dt / bowl.sec); const u = bowl.k * bowl.k * (3 - 2 * bowl.k); bowl.g.position.copy(bowl.from).lerp(to, u); bowl.g.position.y += Math.sin(u * Math.PI) * .05; bowl.g.rotation.set(p && p.sip ? (bowl.kind === 'soup' ? -.5 : -.2) : 0, p ? p.ry0 ?? p.ry : 0, 0, 'YXZ');
    if (bowl.full && bowl.g.visible && bowl.kind !== 'cloth' && Math.random() < dt * 5) fx.add(bB.copy(bowl.g.position).add(V(rnd(-.05, .05), .14, rnd(-.05, .05))), V(rnd(-.04, .04), rnd(.22, .36), 0), { life: 1.1, size: .07, grow: .14, color: '#ffffff', a: .32 });
  }
  // 大きな物を両手でかかえて運ぶ（p.load）。ほかの人にわたすと、なめらかに動く
  function load(id, g) { people.forEach(p => { if (p.load === g) p.load = null; }); if (id) people.get(id).load = g; g.visible = true; g.userData.k = g.userData.on ? 0 : 1; g.userData.on = !!id; g.userData.from = g.position.clone(); }
  // 村の人の持ち物（story の crowd の hold：歌の数 → 物）。両手を使うときと、みんなで集まる場では、しまう
  const held = new Map();
  function crowdHold(n) { story.crowd.forEach((c, i) => { if (!c.hold) return; const p = people.get(`c${i}`), k = c.hold[n]; if (p.load) p.load.visible = false; p.load = null; if (!k) return; const key = i + k; if (!held.has(key)) { const g = makeLoad(k); merge(g); g.userData = { k: 1, from: V(), own: true }; scene.add(g); held.set(key, g); } p.load = held.get(key); }); }
  // 物を出して、その人に持たせる（kind なし … しまう）
  function give(id, kind) { const p = people.get(id); if (p.load) { p.load.visible = false; p.load = null; } if (!kind) return; const key = id + kind; if (!held.has(key)) { const g = makeLoad(kind); merge(g); g.userData = { k: 1, from: V() }; scene.add(g); held.set(key, g); } p.load = held.get(key); p.load.visible = true; }
  const BUILD = { 1: ['bear'], 2: ['c3'], 5: ['elephant', 'tiger'] }[story.id] || [];   // 大工仕事をする人：金づちを持つ（きららは翼なので、持たない）
  function loadStep(dt) { people.forEach(p => { const g = p.load; if (g && g.userData.own) g.visible = p.vis && !(p.reach || p.snack || bowl.who === p || env.nightTo || p.rest === 'party' || !['idle', 'talk', 'look'].includes(p.act)); });
    people.forEach(p => { const g = p.load; if (!g || !g.visible) return; p.h.updateWorldMatrix(true, true); palm(p.f, -1, bA); palm(p.f, 1, bB); bA.add(bB).multiplyScalar(.5); const a = p.ry0 ?? p.ry, q = g.userData; bA.x += Math.sin(a) * .1; bA.z += Math.cos(a) * .1; bA.y -= p.f.size < 1.1 ? .2 : .05; q.k = Math.min(1, q.k + dt / .8); const u = q.k * q.k * (3 - 2 * q.k); g.position.copy(q.from).lerp(bA, u); g.rotation.y += Math.atan2(Math.sin(a - g.rotation.y), Math.cos(a - g.rotation.y)) * (q.k < 1 ? Math.min(1, dt * 6) : 1); }); }
  function step(dt, input = null) {
    clock += dt; U.uT.value = clock; if (moon.visible) moonTex.offset.x = clock % 1.7 < 1.15 ? 0 : .5; const done = []; jobs = jobs.filter(j => { let e = false; try { e = j.step(dt); } catch (x) { e = true; } if (e) done.push(j); return !e; });
    people.forEach(p => {
      if (!p.vis) return; p.h.visible = cam.mode === 'shot' || p === me || Math.hypot(p.x - cam.l.x, (p.z - cam.l.z) * .8) < 17; let vx = 0, vz = 0; p.since += dt;
      if (p.to) { const dx = p.to.x - p.x, dz = p.to.z - p.z, d = Math.hypot(dx, dz), s = p.to.speed; if (d <= s * dt + .02) { p.x = p.to.x; p.z = p.to.z; p.to = null; } else { vx = dx / d * s; vz = dz / d * s; } }
      else if (p === me && input && (input.x || input.z)) { vx = input.x * 4.3 * quick; vz = input.z * 4.3 * quick; }
      const v = Math.hypot(vx, vz); p.speed += (v - p.speed) * (1 - Math.exp(-dt * 14));
      if (v > .05) { const free = p === me && !(p.to && p.to.through); p.x += vx * dt; p.z += vz * dt; if (free) collide(p); p.face = Math.atan2(vx, vz); const a = p.phase; p.phase += dt * (5.4 + v * 1.75) / Math.sqrt(p.f.size); if (p === me && Math.floor(a / Math.PI) !== Math.floor(p.phase / Math.PI)) { onStep(); if (v > 3) fx.add(V(p.x, .05, p.z), V(rnd(-.2, .2), .25, rnd(-.2, .2)), { life: .5, size: .1, grow: .22, color: '#d8c8a2', a: .3 }); } }
      let da = p.face - p.ry0; if (p.ry0 === undefined) { p.ry0 = p.ry; da = 0; } da = Math.atan2(Math.sin(da), Math.cos(da)); p.ry0 += da * (1 - Math.exp(-dt * 12)); p.h.rotation.y = p.ry0; p.h.position.set(p.x, p.x > 20 ? hill(p.x, p.z) : 0, p.z); p.f.root.position.y = (p.f.up || 0);
      const mv = p.speed > .25; let ac = mv ? 'walk' : p.act !== 'idle' ? p.act : cam.mode === 'talk' && cam.who === p && p.rest !== 'sit' && !p.keep ? 'idle' : p.rest === 'party' ? (p.talking ? 'talk' : party(p, dt)) : p.rest || 'idle'; let look = p.rest === 'party' && !mv && p.act === 'idle' && !p.talking && p.pt ? p.pt.look : p.look; if (!mv && p !== me && cam.mode === 'follow' && me) { const dx = me.x - p.x, dz = me.z - p.z; if (Math.hypot(dx, dz) < 3.2 && !p.rest) { const a = Math.atan2(dx, dz) - p.ry0; look = clamp(Math.atan2(Math.sin(a), Math.cos(a)), -.9, .9); } }
      pose(p.f, ac, p.mood, clock, dt, { speed: clamp(p.speed / 4.3, .35, 1.1), phase: p.phase, talking: p.talking, look, since: p.since, wait: p.id === 'cat', carry: carry(p), perch: p.rest === 'weave' && !mv }); p.weaving = ac === 'weave'; if (p.hammer || ac === 'work' && BUILD.includes(p.id)) { p.hammer = p.hammer || hammer(p.f); p.hammer.visible = ac === 'work'; }
    }); bowlStep(dt); loadStep(dt); snackStep();
    // 村の人：ときどき、少し歩く
    if (cam.mode === 'follow') story.crowd.forEach((c, i) => { const p = people.get(`c${i}`); if (!p.vis || p.to || env.fest && p.rest === 'party') return; p.idle = (p.idle ?? rnd(2, 7)) - dt; if (p.idle < 0 && me && Math.hypot(me.x - p.x, me.z - p.z) > 2) { p.idle = rnd(4, 9); const x = p.home[0] + rnd(-1.2, 1.2), z = p.home[1] + rnd(-.9, .9); if (![.25, .5, .75, 1].some(t => stuck(lerp(p.x, x, t), lerp(p.z, z, t), .5))) p.to = { x, z, speed: 1.1 }; } });
    done.forEach(j => j.ok());
    env.happy += (env.to - env.happy) * (1 - Math.exp(-dt * .9)); env.night += clamp(env.nightTo - env.night, -dt * .55, dt * .55); env.dusk += clamp(env.duskTo - env.dusk, -dt * .5, dt * .5); setEnv(); live.forEach(f => f(clock, dt));
    here.tick(dt, reduced);
    if (env.snow && me) for (let i = 0; i < 2; i++) if (Math.random() < dt * 26) fx.add(V(me.x + rnd(-10, 10), rnd(4, 7), me.z + rnd(-9, 8)), V(rnd(-.25, .1), rnd(-.95, -.6), 0), { life: 7, size: rnd(.07, .13), color: '#ffffff', a: .95, sway: .35 });
    if (again && (again.t -= dt) < 0) speak(again.id, true);
    fx.step(dt); aim(); const e = 1 - Math.exp(-dt * cam.k); cam.p.lerp(cam.tp, e); cam.l.lerp(cam.tl, e); camera.position.copy(cam.p); camera.lookAt(cam.l); cam.padNow += (cam.pad - cam.padNow) * (1 - Math.exp(-dt * 8)); camera.setViewOffset(W, H, 0, cam.padNow / 2, W, H); sky.position.copy(cam.p);
    const s = cam.mode === 'shot' || above ? cam.l : me ? V(me.x, 0, me.z) : V(); sun.target.position.copy(s); sun.position.set(s.x - 9, 17, s.z + 9); if (above) sun.position.set(s.x - 18, 34, s.z + 18); if (env.night > .5) sun.position.set(s.x + 5, 17, s.z + 3);
  }
  function resize(w, h) { W = w; H = h; tall = h > w; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); fx.mat.uniforms.uH.value = h * ratio; }
  const _v = V(); const screen = (x, y, z) => { _v.set(x, y, z).project(camera); return { x: (_v.x + 1) / 2 * W, y: (1 - _v.y) / 2 * H, on: _v.z < 1 && Math.abs(_v.x) < 1 && Math.abs(_v.y) < 1, back: _v.z >= 1 }; };
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(V(0, 1, 0), 0); function ground(px, py) { ray.setFromCamera({ x: px / W * 2 - 1, y: 1 - py / H * 2 }, camera); const p = ray.ray.intersectPlane(plane, V()); return p && { x: p.x, z: p.z }; }

  /* 村だけの物（land.build）。K … 村のファイルにわたす道具 */
  // 王の立て札の紙。心を改めた王（kings）の分だけ、新しい文の紙に取りかえる
  const notes = [], note = (king, o, kids) => { const mat = std(0xffffff, o); notes.push({ king, mat, old: mat.map, kids }); return mat; }, decrees = kings => notes.forEach(q => { const on = kings.includes(q.king); if (on && !q.now) q.now = decreeTex(q.king, q.old.image.width, q.old.image.height, q.kids); q.mat.map = on ? q.now : q.old; });
  const K = { note, load, scene, world, M, live, block, wall, colliders, R, rnd, mobile, inst, merged, broadG, cedarG, trunkG, house, lantern, flame, fx, tween, wait, puff, glitter, people, env, cam, view: () => ({ eye: cam.tp, look: cam.tl, fov: camera.fov, aspect: W / H }), show, act, homes: story.crowd.map(c => [c.x, c.z]), get me() { return me; } };
  const here = land.build(K); Object.assign(act, here.act); merge(world);
  /* お手伝いの物 */
  const deeds = {}; story.deeds.forEach(d => {
    if (d.kind === 'rubble') { const k = d.big ? 1.5 : 1, g = grp(scene, d.x, 0, d.z); [[0, .16, 0, .34], [.32, .13, .14, .25], [-.3, .13, .1, .26], [.06, .36, .02, .24], [-.1, .12, .34, .2]].forEach(([x, y, z, r], i) => ball(g, i % 2 ? M.stone : M.stone2, x, y, z, r, r * .8, r)); [[.1, .4, .3], [-.3, .28, 1.4], [.2, .26, -1]].forEach(([x, y, r]) => box(g, M.char, 1.2, .09, .12, x, y, 0, 0, r, .3)); merge(g); g.scale.setScalar(k); const c = block(d.x, d.z, .62 * k); deeds[d.id] = { d, done(fast) { c.off = true; if (fast) { g.visible = false; return; } tween(.8, t => { g.scale.setScalar(k * (1 - t)); g.position.y = -t * .3; }).then(() => { g.visible = false; }); puff(d.x, d.z, 16, k); } }; }
    if (d.kind === 'flower') { const g = grp(scene, d.x, 0, d.z), cs = [0xff7f9a, 0xffc93c, 0xffffff, 0xb58af0], st = std(0x6b7a3a), hs = []; for (let i = 0; i < 9; i++) { const a = i * 2.4, r = .1 + i * .045, h = grp(g, Math.cos(a) * r, 0, Math.sin(a) * r); cyl(h, st, .012, .01, .42, 0, .21, 0, 0, 0, 0, 6); const f = grp(h, 0, .42, 0), m = std(0x8a7350); for (let k = 0; k < 6; k++) { const b = k * 1.047; ball(f, m, Math.cos(b) * .065, 0, Math.sin(b) * .065, .05, .02, .04); } ball(f, M.gold, 0, .015, 0, .032); ball(h, st, .05, .14, 0, .07, .012, .03); h.rotation.set(Math.sin(a) * .9, 0, Math.cos(a) * -.9); hs.push([h, f, m, new THREE.Color(cs[i % 4]), h.rotation.clone(), new THREE.Color(0x8a7350)]); } const set = t => { hs.forEach(([h, f, m, c, r, o], i) => { const q = smooth(i * .05, .55 + i * .05, t); h.rotation.set(r.x * (1 - q * .8), 0, r.z * (1 - q * .8)); f.scale.setScalar(.7 + q * .75); m.color.lerpColors(o, c, q); }); st.color.setHex(0x6b7a3a).lerp(new THREE.Color(0x4f9a35), t); }; set(0); deeds[d.id] = { d, done(fast) { if (fast) set(1); else { tween(1.3, set); for (let i = 0; i < 22; i++) fx.add(V(d.x + rnd(-.4, .4), rnd(.9, 1.3), d.z + rnd(-.4, .4)), V(0, -.4, 0), { life: .8, size: .06, color: '#a8e0ff', g: 3 }); glitter(d.x, d.z, 14); } } }; }
    if (here.deeds[d.kind]) deeds[d.id] = here.deeds[d.kind](d);
  });

  /* 歌の木（百首の旅）：1首そろうごとに、枝に短ざくが下がり、花がさく。list … そろった歌の始まりの言葉（そろった順） */
  const songT = land.songTree && (() => {
    const [tx, tz] = land.songTree, N = 15, g = grp(scene, tx, 0, tz), wood = grp(g), tips = [], c = block(tx, tz, .4); c.off = true; g.visible = false; const curve = (pts, r) => { const q = new THREE.CatmullRomCurve3(pts.map(p => V(...p))); const G = new THREE.TubeGeometry(q, 16, r, 8), o = G.attributes.position; for (let i = 0; i <= 16; i++) { const m = q.getPointAt(i / 16), k = 1 - .82 * (i / 16) ** 1.4; for (let j = 0; j <= 8; j++) { const n = i * 9 + j; o.setXYZ(n, m.x + (o.getX(n) - m.x) * k, m.y + (o.getY(n) - m.y) * k, m.z + (o.getZ(n) - m.z) * k); } } G.computeVertexNormals(); add(wood, G, M.bark); return q; };
    curve([[0, 0, 0], [.08, .5, .02], [-.05, 1.0, 0], [.02, 1.6, .02], [.06, 2.7, 0]], .15); for (let i = 0; i < 6; i++) { const a = -1.57 + (i - 2.5) * .62, h = 1.25 + (i % 3) * .3; [1, -1].forEach(s => { if (s < 0 && i % 2) return; const x = Math.sin((i - 2.5) * .9) * 1.45, z = s * (.35 + (i % 2) * .4); curve([[0, h - .2, 0], [x * .45, h + .35, z * .5], [x, h + .62 + (i % 2) * .3, z]], .075); }); } merge(wood);
    // 短ざくの場所：手前から見て、重ならないように3段
    for (let i = 0; i < N; i++) { const row = i % 3, k = Math.floor(i / 3), x = (k - 2) * .62 + (row - 1) * .2; tips.push(V(x, [1.95, 2.55, 3.05][row] - Math.abs(k - 2) * .1, [.72, .5, .2][row] - Math.abs(k - 2) * .08)); } const order = [7, 3, 11, 6, 1, 13, 8, 4, 10, 0, 14, 5, 9, 2, 12].map(i => tips[i]);
    const petal = merged(h => { for (let i = 0; i < 5; i++) { const a = i * 1.2566, q = add(h, new THREE.SphereGeometry(.06, 5, 4), M.white, Math.cos(a) * .06, 0, Math.sin(a) * .06); q.scale.set(1, .5, 1); } add(h, new THREE.SphereGeometry(.035, 5, 4), M.white, 0, .03, 0); }), pm = ['#ffd9e4', '#ffb3c8', '#fff3f6'].map(k => std(k, { roughness: .7 })), rt = rng(11);
    const cl = order.map(p => { const o = grp(g, p.x, p.y, p.z); for (let i = 0; i < 24; i++) { const a = rt() * 6.283, r = Math.sqrt(rt()) * .52, m = add(o, petal, pm[i % 3], Math.cos(a) * r, (rt() - .35) * .5, Math.sin(a) * r - .16, rt() * 3, rt() * 3, 0); m.scale.setScalar(.8 + rt() * .6); } merge(o); o.visible = false; return o; });
    const PAPER = ['#fff6dc', '#ffd9d9', '#dcefff', '#e3f5d4', '#f0e2ff'], strips = [], strip = (i, t) => { const p = order[i], o = grp(g, p.x * 1.06, p.y - .26, p.z + .52), tex = textTex(64, 224, (q, a, b) => { q.fillStyle = PAPER[i % 5]; q.fillRect(0, 0, a, b); q.strokeStyle = '#c9a24a'; q.lineWidth = 4; q.strokeRect(3, 3, a - 6, b - 6); q.fillStyle = '#33291f'; q.textAlign = 'center'; const s = Math.min(38, 196 / [...t].length); q.font = `${s}px ${FONT}`; [...t].forEach((k, j) => q.fillText(k, a / 2, 14 + s * (j + .86))); }); cyl(o, M.rope, .008, .008, .16, 0, 0, 0, 0, 0, 0, 5); const m = add(o, new THREE.PlaneGeometry(.2, .7), std(0xffffff, { map: tex, side: THREE.DoubleSide }), 0, -.42, 0); m.material.envMapIntensity = .45; o.userData.k = i; strips.push(o); return o; };
    live.push(t => { if (g.visible) strips.forEach(o => { o.rotation.z = Math.sin(t * 1.4 + o.userData.k) * .06; o.rotation.y = Math.sin(t * .9 + o.userData.k * 2) * .22; }); });
    function set(on, list, grow) {   // grow … 最後の1首を、今さかせる
      g.visible = on; c.off = !on; while (strips.length > list.length) { const o = strips.pop(); o.traverse(m => { if (m.isMesh && m.material.map) { m.material.map.dispose(); m.material.dispose(); m.geometry.dispose(); } }); g.remove(o); }
      while (strips.length < Math.min(N, list.length)) strip(strips.length, list[strips.length]); cl.forEach((o, i) => { o.visible = i < list.length; o.scale.setScalar(1); }); if (!grow || !list.length) return Promise.resolve();
      const i = list.length - 1, o = cl[i], s = strips[i]; glitter(tx + order[i].x, tz + order[i].z, 26, order[i].y - .3, ['#ffb3c8', '#ffe27a', '#ffffff']); return tween(1.3, t => { o.scale.setScalar(Math.max(.01, t)); s.scale.set(1, Math.max(.01, t), 1); });
    }
    return { set, x: tx, z: tz };
  })();

  /* 百首の灯（100首の結び）：歌の始まりの言葉を書いた100の灯が、広場から夜空へのぼり（rise）、橋の形にならぶ（arch）。1つの形にまとめて、1回で描く */
  function lights(list, narrow) {
    const N = list.length, A = 20, CW = 64, CH = 208, tex = textTex(A * CW, Math.ceil(N / A) * CH, g => { list.forEach((t, i) => { const x = (i % A) * CW, y = Math.floor(i / A) * CH, q = g.createLinearGradient(0, y, 0, y + CH); q.addColorStop(0, '#fff6d2'); q.addColorStop(.6, '#ffdc8a'); q.addColorStop(1, '#ff9f3e'); g.fillStyle = q; g.beginPath(); g.roundRect(x + 5, y + 5, CW - 10, CH - 10, 12); g.fill(); g.strokeStyle = '#c2571c'; g.lineWidth = 3; g.stroke(); const c = [...t], s = Math.min(38, (CH - 34) / c.length), y0 = y + (CH - s * c.length) / 2; g.fillStyle = '#3a2212'; g.textAlign = 'center'; g.font = `${s}px ${FONT}`; c.forEach((k, j) => g.fillText(k, x + CW / 2, y0 + s * (j + .86))); }); });
    const P = new Float32Array(N * 12), uv = [], ix = [], rows = Math.ceil(N / A); list.forEach((_, i) => { const u = (i % A) / A, v = 1 - Math.floor(i / A) / rows; uv.push(u, v, u + 1 / A, v, u + 1 / A, v - 1 / rows, u, v - 1 / rows); ix.push(i * 4, i * 4 + 3, i * 4 + 1, i * 4 + 1, i * 4 + 3, i * 4 + 2); });
    const G = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(P, 3); G.setAttribute('position', at); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setIndex(ix); const mesh = new THREE.Mesh(G, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false })); mesh.frustumCulled = false; mesh.renderOrder = 3; scene.add(mesh);
    // 橋の形：横長の画面は20列×5段、縦長は10列×10段
    const C = narrow ? 10 : 20, L = Math.ceil(N / C), S = narrow ? .98 : 1.36, q = Array.from({ length: N }, (_, i) => { const c = i % C, r = Math.floor(i / C), k = C > 1 ? c / (C - 1) * 2 - 1 : 0, a = i * 2.4, d = 1.5 + (i % 9) * .55; return { x0: Math.cos(a) * d, z0: 1 + Math.sin(a) * d * .7, xm: k * (narrow ? 5.4 : 15) + Math.sin(i * 7.1), ym: 5 + ((i * 37) % 100) / 100 * (narrow ? 17 : 11), x1: k * (narrow ? 5.0 : 15.4), y1: (L - 1 - r) * S * 1.72 + (narrow ? 6.2 : 7.6) - k * k * (narrow ? 3.4 : 7.4), z1: -21, d: ((i * 61) % 100) / 100 }; }); let up = 0, br = 0;
    const draw = t => { q.forEach((o, i) => { const e = smooth(o.d * .55, o.d * .55 + .45, up), b = smooth(o.d * .3, .7 + o.d * .3, br), s = S * .5 * lerp(.12, 1, e) * (e > 0 ? 1 : 0), x = lerp(lerp(o.x0, o.xm, e), o.x1, b) + Math.sin(t * .7 + i) * .14 * (1 - b), y = lerp(lerp(.8, o.ym, e), o.y1, b) + Math.sin(t * .9 + i * 1.7) * .12, z = lerp(o.z0, o.z1, e), a = Math.sin(t * 1.1 + i * 2.1) * .07, ca = Math.cos(a), sa = Math.sin(a); [[-.5, 1.62], [.5, 1.62], [.5, -1.62], [-.5, -1.62]].forEach(([px, py], j) => { const X1 = px * s, Y1 = py * s; P[(i * 4 + j) * 3] = x + X1 * ca - Y1 * sa; P[(i * 4 + j) * 3 + 1] = y + X1 * sa + Y1 * ca; P[(i * 4 + j) * 3 + 2] = z; }); }); at.needsUpdate = true; };
    live.push(draw); draw(0); return { rise: sec => tween(sec, t => { up = t; }), arch: sec => tween(sec, t => { br = t; }), fade: sec => tween(sec, t => { mesh.material.opacity = 1 - t; mesh.visible = t < 1; }) };
  }
  // ほかの村から来た人（100首の結び）
  function guest(p, x, z, ry = 0) { const q = person(p.id, animal(p.kind, p.look3d), x, z, ry); dim(q.h); return q; }

  /* 進みぐあいに合わせて、村をその姿にする（続きから・はじめから） */
  // 村の人がふえる（歌がそろうと、見えていない人が出てくる）
  const crowd = n => { crowdHold(n); story.crowd.forEach((c, i) => { const p = people.get(`c${i}`); if (!p.vis && n >= c.at) { [p.x, p.z] = p.home; p.h.position.set(p.x, 0, p.z); show(p, true); puff(p.x, p.z, 8); } p.mood = n ? 'happy' : 'sad'; }); };
  // 手わたす：二人が向き合って近づき、とどける物が手から手へ移る。終わると、話すときの立ち位置にもどる
  async function pass(from, to) {
    const a = people.get(from), b = people.get(to), other = a === me ? b : a, x0 = me.x, z0 = me.z, fa = a.face, fb = b.face, d = Math.hypot(x0 - other.x, z0 - other.z) || 1, D = .52 * (a.f.size + b.f.size), x1 = other.x + (x0 - other.x) / d * D, z1 = other.z + (z0 - other.z) / d * D;
    const go = (x, z) => { const p = [me.x, me.z]; return tween(.45 / quickT, t => { me.x = lerp(p[0], x, t); me.z = lerp(p[1], z, t); }); };
    if (bowl.who !== a) hold(a, .4); turn(a, b.x, b.z); turn(b, a.x, a.z); await go(x1, z1); b.reach = true; await wait(.35 / quickT); hold(b, .7 / quickT); await wait(.8 / quickT); b.reach = false; await wait(.25 / quickT); a.face = fa; b.face = fb; await go(x0, z0);
  }
  async function sip(id) { const p = people.get(id); p.sip = true; await wait(1.5 / quickT); bowlFull(false); p.sip = false; await wait(.35 / quickT); }
  /* おにぎりを半分こする：take 手に持つ → split 割って、片方を手わたす → eat ふたりで食べる */
  let snack = null; const sA = V(), sB = V();
  const noSnack = () => { if (snack) { scene.remove(snack.leaf); snack.half.forEach(h => scene.remove(h.g)); [snack.a, snack.b].forEach(p => { if (p) p.snack = p.sip = false; }); snack = null; } };
  const hands = (p, v) => { p.h.updateWorldMatrix(true, true); palm(p.f, -1, v); palm(p.f, 1, sB); return v.add(sB).multiplyScalar(.5); };
  function snackStep() {
    if (!snack) return; const at = (g, p, up, off, pass) => { hands(p, sA); const y = p.ry0 ?? p.ry; sA.x += Math.cos(y) * off; sA.z -= Math.sin(y) * off; sA.y += up; if (p === snack.b) { sA.x += Math.sin(y) * .05; sA.z += Math.cos(y) * .05; } if (pass) { hands(snack.a, g.position); g.position.y += up + Math.sin(pass.k * Math.PI) * .05; const u = pass.k; const y2 = snack.a.ry0 ?? snack.a.ry; g.position.x += Math.cos(y2) * pass.off; g.position.z -= Math.sin(y2) * pass.off; g.position.lerp(sA, u); } else g.position.copy(sA); g.rotation.set(p.sip ? -.2 : 0, y, 0, 'YXZ'); };
    at(snack.leaf, snack.a, .055, 0); snack.half.forEach((h, i) => { const s = i ? 1 : -1, o = s * .055 * snack.open; if (i && snack.k > 0) at(h.g, snack.b, .06, .06 * snack.b.f.size, snack.k < 1 ? { k: snack.k, off: o } : null); else at(h.g, snack.a, .055, o + (i ? 0 : .05 * snack.k)); h.g.scale.setScalar(Math.max(.001, snack.size)); });
  }
  const share = {
    take(id) { noSnack(); const A = id ? people.get(id) : me; const leaf = makeGift('onigiri'); leaf.getObjectByName('food').visible = false; snack = { a: A, b: null, leaf, half: [-1, 1].map(s => ({ g: makeHalf(s) })), open: 0, k: 0, size: 1 }; A.snack = true; scene.add(leaf, ...snack.half.map(h => h.g)); snackStep(); },
    async split(id) {
      const q = snack, A = q.a, b = q.b = people.get(id), x0 = A.x, z0 = A.z, fa = A.face, fb = b.face, d = Math.hypot(x0 - b.x, z0 - b.z) || 1, D = .52 * (A.f.size + b.f.size), ease = t => t * t * (3 - 2 * t);
      await tween(.5 / quickT, t => { q.open = ease(t); }); for (let i = 0; i < 6; i++) fx.add(V().copy(q.leaf.position).add(V(rnd(-.03, .03), .1, rnd(-.03, .03))), V(rnd(-.2, .2), rnd(.3, .6), rnd(-.2, .2)), { life: .7, size: .03, color: '#ffffff', g: 2.4 }); await wait(.7 / quickT);
      turn(A, b.x, b.z); turn(b, x0, z0); const go = (x, z) => { const p = [A.x, A.z]; return tween(.45 / quickT, t => { A.x = lerp(p[0], x, t); A.z = lerp(p[1], z, t); }); };
      await go(b.x + (x0 - b.x) / d * D, b.z + (z0 - b.z) / d * D); b.snack = true; await wait(.35 / quickT); await tween(.7 / quickT, t => { q.k = ease(t); }); q.k = 1; await wait(.3 / quickT); A.face = fa; b.face = fb; await go(x0, z0);
    },
    async eat() { const q = snack; for (const s of [.66, 0]) { q.a.sip = q.b.sip = true; await wait(1 / quickT); const s0 = q.size; await tween(.25 / quickT, t => { q.size = lerp(s0, s, t); }); q.a.sip = q.b.sip = false; await wait(.55 / quickT); } noSnack(); },
  };
  let quickT = 1; const giftT = { hold: id => hold(id && people.get(id)), pass, sip, put: (x, z) => hold({ x, z }, .7), full: bowlFull, fast: v => { quickT = v; }, get who() { return bowl.who && bowl.who.id; } };
  function restore({ solved, deeds: dd, happy, pos, songs = [], kings = [], gift = false }) {
    decrees(kings);
    cancel(); const n = solved.length; U.uL.value.forEach((u, i) => { if (i) u.set(0, 0, 0); }); U.uGrow.value = U.uPlum.value = U.uGlow.value = 0;
    people.forEach(p => { if (p !== me) Object.assign(p, { mood: '', act: 'idle', rest: null, to: null, talking: false, look: 0 }); }); Object.keys(story.extra || {}).forEach(k => show(people.get(k), false));
    Object.entries(land.home).forEach(([k, [x, z, r]]) => act.seat(k, x, z, r)); here.reset(n, pos); if (songT) songT.set(n === story.people.length, songs);
    solved.forEach(k => { bloom(k, true); const p = people.get(k); p.mood = 'happy'; p.rest = null; here.settle(k); }); story.crowd.forEach((c, i) => { const p = people.get(`c${i}`); [p.x, p.z] = p.home; show(p, n >= c.at); p.mood = n ? 'happy' : 'sad'; }); crowdHold(n); dd.forEach(id => deeds[id] && deeds[id].done(true)); setHappy(happy, true); env.still = false; env.night = env.nightTo = env.dusk = env.duskTo = 0;
    const s = pos || story.start; Object.assign(me, { x: s.x, z: s.z, ry: s.ry || 0, face: s.ry || 0, act: 'idle', mood: '' }); people.forEach(p => { p.reach = p.sip = false; }); hold(null); noSnack(); bowlFull(true); if (gift) hold(me); collide(me); camera2.follow(); setEnv(); camera2.cut();
  }
  if (here.ready) here.ready();
  const dim = o => o.traverse(m => { if (m.isMesh && m.material.isMeshStandardMaterial) m.material.envMapIntensity = .45; }); dim(scene);
  setHero('panda'); restore({ solved: [], deeds: [], happy: 0, pos: null });
  function dispose() { cancel(); const geos = new Set(), mt = new Set(); scene.traverse(o => { if (o.geometry) geos.add(o.geometry); if (o.material) [].concat(o.material).forEach(m => mt.add(m)); if (o.isInstancedMesh) o.dispose(); }); geos.forEach(q => q.dispose()); mt.forEach(m => { ['map', 'emissiveMap'].forEach(k => { if (m[k]) m[k].dispose(); }); m.dispose(); }); [wet, noiseT, scene.environment].forEach(t => t.dispose()); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } renderer.renderLists.dispose(); }
  act.home = k => act.seat(k, ...land.home[k]); act.settle = k => here.settle(k);
  return { give, decrees, id: story.id, dispose, crowd, heroes, step, render: () => renderer.render(scene, camera), resize, setHero, restore, people, get me() { return me; }, walk, wait, tween, cancel, turn, show, camera: camera2, get yaw() { return cam.yaw; }, speak, meet, visit, backHome, part, bloom, guide, setHappy, act, deed: (id, f) => deeds[id].done(f), setQuick: v => { quick = v; }, get quick() { return quick; }, glitter, puff, screen, ground, env, songs: songT, gift: giftT, share, lights, guest, compile: () => renderer.compile(scene, camera), setRatio(k) { ratio = k; renderer.setPixelRatio(k); resize(W, H); }, get ratio() { return ratio; }, info: () => renderer.info.render, collide };
}
