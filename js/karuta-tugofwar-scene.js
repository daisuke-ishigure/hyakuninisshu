/* 百人一首 かるた海上綱引きの3D（海・空・浮き台・綱・選手の動き・水しぶき・カメラ）。
   勝ち負けの計算は js/karuta-tugofwar-core.js。ここは、その結果（M）を毎フレーム絵にするだけで、勝ち負けには関わらない。
   座標：長さの単位はほぼメートル、y が上、海の高さが 0。あなたは −x 側で +x を向き、相手は +x 側で −x を向く。
   海と空の作り方は、かるたドラゴンボートレース（js/karuta-dragonboat-scene.js）から写したもの（そのファイルは変えない）。 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeSeal } from './karuta-tugofwar-seal.js?20261225-14';
import { clamp, lerp, CONFIG, sealClimb } from './karuta-tugofwar-core.js?20261225-14';
import { bake } from './karuta-dragonboat-figure.js?20261223-11';
import { mats, makeMats, canvasTex, makeFigure, pose, handWorld, blinkStep } from './karuta-tugofwar-figure.js?20261225-14';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SURGE = CONFIG.surge, BASE = 1.72, DECK = .3, HALF = [.82, .74];   // 浮き台の真ん中までの距離・上面の高さ・半分の大きさ
const TEAM = [0xd42a3c, 0x2a5cc8];

/* ── 波（シェーダーと同じ式） ── */
const WAVES = [[.05, .19, 1.15, .13], [-.16, .11, 1.5, .085], [.31, -.24, 2.1, .045]];   // [kx, kz, 速さ, 高さ]
// 大波：SW.x がいまの山の位置、SW.a が高さ（0 のときは無し）。横から来て、2つの浮き台を順に持ち上げる
const SW = { x: 0, a: 0, t: 9, dir: 1 }, SWELL = { high: .62, wide: 1.25, slant: .16, deep: 15 };
const swellAt = (x, z) => (SW.a ? SW.a * Math.exp(-(((x - SW.x - z * SWELL.slant) / SWELL.wide) ** 2) - (z / SWELL.deep) ** 2) : 0);
export const waveAt = (x, z, t) => WAVES.reduce((h, [a, b, w, A]) => h + A * Math.sin(a * x + b * z + w * t), swellAt(x, z));

const WATER_VS = `
uniform float uT; uniform vec2 uC, uS; varying vec3 vP; varying vec2 vG; varying float vS;
void main() {
  vec2 q = position.xz; vec2 p = q * 14. + sign(q) * pow(abs(q), vec2(5.)) * 746. + uC;   // 手前ほど細かく分ける（大波をなめらかに見せる）
  float h = 0.; vec2 g = vec2(0.);
  ${WAVES.map(([a, b, w, A]) => `{ float f = ${a.toFixed(3)} * p.x + ${b.toFixed(3)} * p.y + ${w.toFixed(3)} * uT; h += ${A.toFixed(3)} * sin(f); g += ${A.toFixed(3)} * cos(f) * vec2(${a.toFixed(3)}, ${b.toFixed(3)}); }`).join('\n  ')}
  { float e = (p.x - uS.x - p.y * ${SWELL.slant.toFixed(3)}) / ${SWELL.wide.toFixed(3)}; vS = uS.y > 0. ? exp(-e * e - p.y * p.y / ${(SWELL.deep ** 2).toFixed(1)}) : 0.; h += uS.y * vS; g += uS.y * vS * -2. * e / ${SWELL.wide.toFixed(3)} * vec2(1., -${SWELL.slant.toFixed(3)}); }
  vP = vec3(p.x, h, p.y); vG = g; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`;
const WATER_FS = `
uniform float uT; uniform sampler2D uN; uniform vec3 uB[2]; uniform vec3 uR; uniform vec3 uSun; uniform vec2 uS; varying vec3 vP; varying vec2 vG; varying float vS;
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
  for (int i = 0; i < 2; i++) {   // 浮き台：まわりの白い波と、下のかげ
    vec2 r = abs(p - uB[i].xy) - vec2(.78, .7); float e = length(max(r, 0.)) + min(max(r.x, r.y), 0.), n = a.z * .6 + b.z * .6;
    col *= 1. - .5 * (1. - smoothstep(-.1, .45, e)); foam += smoothstep(.34 + uB[i].z * .3, .02, e + (n - .6) * .35) * smoothstep(.3, .85, n + .22) * (.5 + uB[i].z * .45);
    float rr = length(p - uB[i].xy) - 1.05, ph = fract(uT * .9); foam += uB[i].z * .4 * smoothstep(.16, .0, abs(rr - .1 - ph * 1.1 + (n - .6) * .3)) * (1. - ph) * smoothstep(.35, .8, n + .1);
  }
  if (uS.y > 0.) { float k = clamp(uS.y * 1.7, 0., 1.); foam += k * (smoothstep(.86, 1.02, vS + (a.z - .5) * .3) * smoothstep(.42, .78, b.z * .6 + a.z * .4 + .12) * .85 + smoothstep(.4, .95, vS) * smoothstep(.66, .9, a.z) * .4); }   // 大波の山の白い泡
  if (uR.z >= 0.) { float q = length(p - uR.xy), k = uR.z; foam += (smoothstep(.34, .0, abs(q - k * 1.9)) + .8 * smoothstep(.22, .0, abs(q - k * 1.05))) * max(0., 1. - k / 2.6) * smoothstep(.1, .7, b.z + .25) * 1.2; foam += smoothstep(1.1, .1, q) * max(0., 1. - k / 1.6) * .9; }   // 落ちた所の輪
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
const std = (color, roughness = .7, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o }), phys = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .4, clearcoat: .6, clearcoatRoughness: .25, ...o });
const G = { box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 24), ball: new THREE.SphereGeometry(1, 20, 14), hill: new THREE.SphereGeometry(1, 30, 12, 0, Math.PI * 2, 0, Math.PI / 2) };
const woodTex = () => canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#d9a866'; g.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { const y = Math.random() * h; g.strokeStyle = `rgba(${110 + Math.random() * 40 | 0},70,30,${.1 + Math.random() * .2})`; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * .3, y + Math.random() * 10 - 5, w * .6, y + Math.random() * 10 - 5, w, y); g.stroke(); } });
/* 浮き台：板を並べた台・両わきの丸い浮き・チームの色のふちとのぼり */
function makeRaft(team, M) {
  const g = new THREE.Group(), st = new THREE.Group(), [hx, hz] = HALF, n = 6, w = hz * 2 / n; g.add(st);
  for (let i = 0; i < n; i++) st.add(mesh(G.box, M.wood[i % 2], 0, DECK - .035, -hz + w * (i + .5), hx * 2, .07, w * .93));
  [-1, 1].forEach(s => { st.add(mesh(G.box, M.beam, s * hx * .62, DECK - .11, 0, .1, .09, hz * 1.96), mesh(G.box, M.team[team], s * (hx + .012), DECK - .045, 0, .05, .12, hz * 2 + .06)); });
  [-1, 0, 1].forEach(s => { const c = mesh(G.cyl, M.float[team], 0, .06, s * hz * .74, .15, hx * 1.9, .15); c.rotation.z = Math.PI / 2; st.add(c); [-.55, .55].forEach(x => { const r = mesh(G.cyl, M.white, x, .06, s * hz * .74, .157, .07, .157); r.rotation.z = Math.PI / 2; st.add(r); }); });
  st.add(mesh(G.cyl, M.white, -hx + .08, DECK + .62, -hz + .08, .018, 1.3, .018), mesh(G.ball, M.gold, -hx + .08, DECK + 1.29, -hz + .08, .04)); bake(st); st.children.forEach(m => { m.receiveShadow = true; });
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(.5, .32, 10, 4), M.flag[team]); flag.geometry.translate(-.25, 0, 0); flag.position.set(-hx + .07, DECK + 1.08, -hz + .08); flag.castShadow = true; g.add(flag); g.userData.flag = flag; g.userData.rest = flag.geometry.attributes.position.array.slice(); return g;
}
/* 綱：毎フレーム、点の列にそって管を作り直す（形の数は変えない） */
const SEG = 72, SIDE = 9;
// 綱の区切り：[点の数, 元の長さ]＝しっぽ・手のあいだ・海の上・相手の手のあいだ・相手のしっぽ。手の位置にかならず点を置き、もようは元の長さで決めるので、綱が手の中をすべらない（引くと、間が伸びる）
const PARTS = [[10, .8], [6, .14], [40, 2.3], [6, .14], [10, .8]], KNOT = (() => { const out = [[0, 0, 0]]; let v = 0; PARTS.forEach(([n, l], k) => { for (let i = 1; i <= n; i++) out.push([k, i / n, v + l * i / n]); v += l; }); return out; })();
function makeRope() {
  const n = (SEG + 1) * (SIDE + 1), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), ix = []; for (let i = 0; i < SEG; i++) for (let j = 0; j < SIDE; j++) { const a = i * (SIDE + 1) + j, b = a + SIDE + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix);
  const map = canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#e8c98a'; c.fillRect(0, 0, w, h); for (let i = -2; i < 4; i++) { c.strokeStyle = '#8f6a34'; c.lineWidth = 5; c.beginPath(); c.moveTo(i * 32 - 8, h + 4); c.lineTo(i * 32 + 40, -4); c.stroke(); c.strokeStyle = 'rgba(255,240,200,.7)'; c.lineWidth = 4; c.beginPath(); c.moveTo(i * 32 + 6, h + 4); c.lineTo(i * 32 + 54, -4); c.stroke(); } }); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 4;
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: .85 })); m.castShadow = true; m.frustumCulled = false; const T = v3(), N = v3(), B = v3(), UP = v3(0, 1, 0), C = Array.from({ length: SEG + 1 }, () => v3());
  m.userData.set = (at, rad) => {
    for (let i = 0; i <= SEG; i++) at(KNOT[i][0], KNOT[i][1], C[i]);
    for (let i = 0; i <= SEG; i++) {
      T.copy(C[Math.min(SEG, i + 1)]).sub(C[Math.max(0, i - 1)]).normalize(); B.crossVectors(T, UP).normalize(); N.crossVectors(B, T);
      for (let j = 0; j <= SIDE; j++) { const a = j / SIDE * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = i * (SIDE + 1) + j; for (let q = 0; q < 3; q++) { const e = 'xyz'[q], v = N[e] * c + B[e] * s; nor[k * 3 + q] = v; pos[k * 3 + q] = C[i][e] + v * rad; } uv[k * 2] = j / SIDE * 2; uv[k * 2 + 1] = KNOT[i][2] * 7; }
    }
    ['position', 'normal', 'uv'].forEach(k => { g.attributes[k].needsUpdate = true; });
  }; return m;
}

/* ── 水しぶき ── */
const PMAX = 900;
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
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xa9d9ec, 120, 640); { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose(); }
  const camera = new THREE.PerspectiveCamera(30, 1, .1, 1500), SUN = v3(-.45, .72, .52).normalize();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 40, 20), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false, map: canvasTex(2048, 1024, (g, w, h) => {
    const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, '#1f78cf'); r.addColorStop(.3, '#4fa9ea'); r.addColorStop(.455, '#a9ddf5'); r.addColorStop(.5, '#d9f1f8'); r.addColorStop(.52, '#cfeaf3'); r.addColorStop(1, '#cfeaf3'); g.fillStyle = r; g.fillRect(0, 0, w, h);
    for (let c = 0; c < 26; c++) {
      const cx = Math.random() * w, cy = h * (.27 + Math.random() * .19), s = 16 + (h * .47 - cy) * .24 + Math.random() * 12;
      for (let i = 0; i < 26; i++) { const x = cx + (Math.random() - .5) * s * 6.5, y = cy + (Math.random() - .7) * s * .9, q = s * (.5 + Math.random() * .8); [x, x - w, x + w].forEach(X => { const gr = g.createRadialGradient(X, y - q * .2, 0, X, y, q); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(X - q, y - q, q * 2, q * 2); }); }
    }
  }) }));
  sky.renderOrder = -10; scene.add(sky); scene.add(new THREE.HemisphereLight(0xd8f0ff, 0x2f8aa0, .8));
  const sun = new THREE.DirectionalLight(0xfff2d8, 2.3); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02; Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 3.4, bottom: -3.4, near: 1, far: 40 }); sun.position.copy(SUN).multiplyScalar(18); scene.add(sun, sun.target);
  const water = new THREE.Mesh((() => { const g = new THREE.PlaneGeometry(2, 2, 130, 130); g.rotateX(-Math.PI / 2); return g; })(), new THREE.ShaderMaterial({ vertexShader: WATER_VS, fragmentShader: WATER_FS, uniforms: { uT: { value: 0 }, uC: { value: new THREE.Vector2() }, uN: { value: rippleTex() }, uSun: { value: SUN }, uB: { value: [v3(), v3()] }, uR: { value: v3(0, 0, -1) }, uS: { value: new THREE.Vector2() } } }));
  water.frustumCulled = false; scene.add(water); const U = water.material.uniforms;

  makeMats();
  const M = { wood: [std(0xffffff, .75, { map: woodTex() }), std(0xeedcc0, .75, { map: woodTex() })], beam: std(0x8a5a30, .85), white: std(0xfafafa, .55), gold: phys(0xffbd2e, { metalness: .4 }), team: TEAM.map(c => phys(c)), float: TEAM.map(c => phys(c, { roughness: .3 })), shu: phys(0xe03a1e, { roughness: .45 }), black: std(0x22222a, .5), sand: std(0xecd9a6, .95), land: std(0x4f9b45, .95), land2: std(0x3c8240, .95), far: std(0x7fb0b8, 1), hull: std(0xf4f1e8, .6),
    flag: ['#d42a3c', '#2a5cc8'].map(c => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .8, map: canvasTex(128, 80, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.beginPath(); g.arc(w / 2, h / 2, 24, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(w / 2, h / 2, 13, 0, 7); g.fill(); }) })) };
  /* 遠くの景色：島・海に立つ鳥居・大漁旗の船 */
  const world = new THREE.Group(); scene.add(world);
  [[-62, -120, 26, 0], [-20, -190, 46, 1], [58, -150, 34, 0], [120, -120, 24, 1], [-140, -90, 30, 1], [96, -260, 60, 0], [-110, -280, 70, 0]].forEach(([x, z, r, k]) => { world.add(mesh(G.hill, M.sand, x, -.4, z, r * 1.12, 1.7, r), mesh(G.hill, k ? M.land : M.land2, x, .2, z, r, r * .36, r * .8), mesh(G.hill, k ? M.land2 : M.land, x + r * .45, 0, z + 2, r * .55, r * .5, r * .5)); });
  [[-260, 60], [-90, 95], [70, 80], [230, 110]].forEach(([x, r]) => world.add(mesh(G.hill, M.far, x, -2, -420, r * 1.7, r * .55, r * .5)));
  { const t = new THREE.Group(), H = 7; t.position.set(-7, 0, -62); [-1, 1].forEach(s => t.add(mesh(G.cyl, M.shu, s * 2.9, H / 2 - .8, 0, .32, H + .6, .32), mesh(G.cyl, M.black, s * 2.9, .1, 0, .42, 1.1, .42))); t.add(mesh(G.box, M.shu, 0, H - 1.3, 0, 7.4, .38, .32), mesh(G.box, M.shu, 0, H - .7, 0, .5, .9, .24), mesh(G.box, M.gold, 0, H - .75, .15, .34, .6, .06)); for (let i = -6; i <= 6; i++) { const x = i / 6, y = H + .1 + .42 * x * x; t.add(mesh(G.box, M.shu, x * 4.1, y, 0, .75, .38, .52), mesh(G.box, M.black, x * 4.25, y + .27, 0, .78, .18, .72)); } t.rotation.y = .18; world.add(t); }
  bake(world, { shadow: false });
  const COLORS = ['#e23b3b', '#ffd21f', '#2f8be0', '#35a35a', '#ff8a2a'], pennant = canvasTex(256, 32, (g, w, h) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 8; i++) { g.fillStyle = COLORS[i % 5]; g.beginPath(); g.moveTo(i * 32 + 2, 0); g.lineTo(i * 32 + 30, 0); g.lineTo(i * 32 + 16, 30); g.fill(); } }), ships = [[10, -24, .5], [22, -40, -.4], [-26, -30, .9]].map(([x, z, r], i) => {
    const b = new THREE.Group(); b.position.set(x, 0, z); b.rotation.y = r; const h = mesh(G.ball, i % 2 ? M.team[1] : M.team[0], 0, .1, 0, 2.6, .8, .85), c = mesh(G.ball, M.hull, 0, .42, 0, 2.45, .5, .78); b.add(h, c, mesh(G.box, M.hull, -.7, 1.1, 0, 1.1, 1, .9), mesh(G.box, M.team[i % 2], -.7, 1.66, 0, 1.3, .12, 1.1), mesh(G.cyl, M.white, .9, 1.7, 0, .05, 2.6, .05)); bake(b, { shadow: false });
    [[-.7, 1.7, 1.7, .4], [1.6, 1.7, 1.6, -.6]].forEach(([px, py, w, rz]) => { const f = new THREE.Mesh(new THREE.PlaneGeometry(w, .34), new THREE.MeshBasicMaterial({ map: pennant, transparent: true, side: THREE.DoubleSide, alphaTest: .4 })); f.position.set(px + .3, py + .55, 0); f.rotation.z = rz; b.add(f); }); scene.add(b); return b; });
  // 真ん中の目印のブイ（この線より、綱の赤い布がどちらにあるかで、優勢が分かる）
  const buoy = new THREE.Group(); buoy.add(mesh(G.ball, M.gold, 0, .02, 0, .2, .16, .2), mesh(G.cyl, M.white, 0, .5, 0, .02, 1, .02)); { const f = mesh(G.box, M.gold, 0, .94, 0, .1, .1, .1); f.rotation.set(.8, .6, 0); buoy.add(f); } bake(buoy); scene.add(buoy);
  const rope = makeRope(); scene.add(rope); const ribbon = new THREE.Group(); ribbon.add(mesh(G.ball, M.shu, 0, 0, 0, .062)); [-1, 1].forEach(s => { const m = mesh(G.box, M.shu, 0, -.13, s * .025, .07, .24, .012); m.rotation.x = s * -.18; ribbon.add(m); }); ribbon.traverse(o => { o.castShadow = true; }); scene.add(ribbon);
  const parts = makeParticles(scene), rnd = (a, b) => a + Math.random() * (b - a);

  /* あざらし：seals[i] は side[i] の浮き台（＝もう1人が呼んだ）へ泳いで来て、内がわのふちによじ登っては、すべり落ちる */
  const SE = CONFIG.seal, seals = [0, 1].map(() => { const o = makeSeal(); scene.add(o.g); return Object.assign(o, { t: -1, c: 0 }); });
  function stepSeal(dt, X, i) {
    const S = seals[i], now = X.seal[1 - i], on = now && !ended; if (on) S.t = now.t; else if (S.t >= 0) S.t = S.t < SE.time ? SE.time : S.t + dt; if (S.t < 0) return;
    const t = S.t, s = side[i], k = s.dir, out = ease((t - SE.time) / .9), come = ease(t / SE.come), was = S.c, c = on ? sealClimb(t) : was * Math.exp(-dt * 7), sink = .75 * out + .5 * (1 - ease(t / .35)); S.c = c; if (out >= 1) { S.t = -1; S.c = 0; S.g.visible = false; return; }
    const x = k * (lerp(1.8, 1.42, come) - .4 * ease((c - .25) / .75) + .5 * out), z = lerp(1.7, i ? .3 : .62, come) + .9 * out, y = lerp(-.1, .1, come) + .5 * ease(c / .6) - sink + Math.sin(clock * 5) * .02;
    S.g.visible = true; s.raft.updateMatrixWorld(true); S.g.position.copy(s.raft.localToWorld(_g.set(x, y, z))); if (c < .15) S.g.position.y = lerp(S.g.position.y, waveAt(S.g.position.x, S.g.position.z, clock) + .04 - sink, 1 - c / .15);
    const yaw = (k < 0 ? 0 : Math.PI) - k * ((1 - come) * -1.1 - out * 1.2) - .42 * come * (1 - out);   /* 2頭が同時に来てもぶつからないよう、ななめに登る */ S.g.rotation.set(0, yaw, .42 + .28 * Math.sin(Math.PI * c) - .35 * c - .7 * out);
    S.head.rotation.set(Math.sin(clock * 7) * .06, Math.sin(clock * 2.6) * .26 + (i ? .1 : .75), .1 - .16 * c);   // ときどき、こちら（カメラ）も見る
    S.flip.forEach((p, q) => { p.rotation.set(0, 0, Math.sin(clock * (c > .05 ? 15 : 8) + q * Math.PI) * (.2 + .3 * c) + .1); }); S.tail.rotation.set(0, Math.sin(clock * 9) * .35, Math.sin(clock * 7) * .18);
    const p = S.g.position; if (Math.random() < dt * (14 + 26 * c)) splash(p.x + k * .3, p.z + rnd(-.2, .3), 3, .45); if (was > .5 && c <= .5) { splash(p.x, p.z, 16, .7); if (!reduced) camS.shake = Math.max(camS.shake, i ? .12 : .25); }
  }

  /* 選手2人：side[0] あなた（−x 側）・side[1] 相手。team は見た目 */
  let side = [], clock = 0, tens = .3, shudder = 0, camS = { shake: 0, zoom: 0, focus: null, k: 0 }, W = 1, H = 1, fitKey = '', fit = { dist: 9, az: 0 }, ended = null, onSplash = null, onSafe = null;
  function setTeam(t) {
    side.forEach(s => scene.remove(s.raft, s.f.root));
    side = [t, 1 - t].map((team, i) => { const raft = makeRaft(team, M), f = makeFigure(team), dir = i ? -1 : 1, spin = new THREE.Group(); raft.rotation.order = 'YXZ'; f.root.position.y = DECK; spin.rotation.y = dir * Math.PI / 2; const holder = new THREE.Group(); holder.add(spin); spin.add(f.root); scene.add(raft); raft.add(holder); return { team, raft, f, spin, holder, dir, tilt: 0, tv: 0, roll: 0, rv: 0, y: 0, x: -dir * BASE, pull: 0, yank: 0, brace: 0, danger: 0, fall: null, air: null, s: {}, drop: 0, sweat: 0 }; });
  }
  function reset() { side.forEach(s => { if (s.f.root.parent !== s.spin) s.spin.add(s.f.root); s.f.root.position.set(0, DECK, 0); s.f.root.rotation.set(0, 0, 0, 'XYZ'); s.f.tuck = 0; s.f.root.visible = true; s.f.now.free = s.f.now.oops = 0; s.f.vel = {}; Object.assign(s, { tilt: 0, tv: 0, roll: 0, rv: 0, x: -s.dir * BASE, pull: 0, yank: 0, brace: 0, danger: 0, fall: null, air: null, drop: 0, cheerAt: 0 }); }); parts.clear(); U.uR.value.z = -1; SW.a = 0; SW.t = 9; seals.forEach(o => { o.t = -1; o.c = 0; o.g.visible = false; }); U.uS.value.set(0, 0); ended = null; tens = .3; shudder = 0; Object.assign(camS, { shake: 0, zoom: 0, focus: null, k: 0 }); }
  const splash = (x, z, n, pw) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), r = rnd(.2, 1) * pw; parts.add(x + Math.cos(a) * .15 * pw, .05, z + Math.sin(a) * .15 * pw, Math.cos(a) * r * 1.1, rnd(1.4, 3.6) * Math.sqrt(pw), Math.sin(a) * r * 1.1, rnd(.6, 1.3), rnd(.035, .1), .93, .98, 1, .9, 7.5); } };
  /* 突き抜けを防ぐ：体を球の集まりとみなし、2つの浮き台の箱に入っていたら、体ごと外へ押し出す。綱は板の上にのせる */
  const BOX = [HALF[0] + .05, HALF[1] + .06], _c = v3(), _n = v3(), _nq = new THREE.Quaternion();
  const ballsOf = s => { const f = s.f; return [[f.head, s.team ? .52 : .42], [f.torso, .24], [f.hip, .22], [f.arms[0].hand, .08], [f.arms[1].hand, .08], [f.legs[0].low, .1], [f.legs[1].low, .1], [f.legs[0].foot, .12], [f.legs[1].foot, .12]]; };
  function pushOut(s, upOnly) {
    const r = s.f.root; for (let k = 0; k < 3; k++) { let moved = false; r.updateWorldMatrix(true, true);
      for (const R of side) for (const [o, rad] of ballsOf(s)) {
        o.getWorldPosition(_c); if (o === s.f.torso) _c.y += .02; R.raft.worldToLocal(_c); const dx = BOX[0] + rad - Math.abs(_c.x), dz = BOX[1] + rad - Math.abs(_c.z), dy = DECK + rad - _c.y; if (dx <= 0 || dz <= 0 || dy <= 0 || _c.y < -.9) continue;
        if (upOnly || dy < Math.min(dx, dz)) _n.set(0, dy, 0); else if (dz <= dx || s.fall.mode === 'swim') _n.set(0, 0, _c.z < -.2 ? -dz : dz); else _n.set(Math.sign(_c.x) * dx, 0, 0);
        _n.applyQuaternion(R.raft.quaternion); if (r.parent !== scene) _n.applyQuaternion(r.parent.getWorldQuaternion(_nq).invert()); r.position.add(_n); if (r.parent === scene && s.fall.v) { if (_n.y > 0 && s.fall.v.y < 0) s.fall.v.y *= .3; } r.updateWorldMatrix(true, true); moved = true;
      } if (!moved) break; }
  }
  const onDeck = (p, rad) => { for (const s of side) { _c.copy(p); s.raft.worldToLocal(_c); const out = Math.max(Math.abs(_c.x) - HALF[0] - .05, Math.abs(_c.z) - HALF[1] - .04), top = DECK + rad + .004 - Math.max(0, out) * 2.2; if (out < .14 && _c.y < top && _c.y > -.6) { _c.y = top; p.copy(s.raft.localToWorld(_c)); } } };
  // 海に落ちる：足場をふみはずしてたおれ、放り出される。水しぶきのあと、すぐ自分の浮き台のそばに顔を出し、這い上がって頭をかく（おぼれているようにも、勝ったようにも見せない）
  const ease = q => { const k = clamp(q, 0, 1); return k * k * (3 - 2 * k); }, _g = v3();
  function stepFall(s, dt) {
    const F = s.fall, r = s.f.root; F.t += dt; const wd = s.dir * F.way;   // wd … 世界の x のどちらへ落ちるか
    if (F.mode === 'tip') { F.a += (F.va += dt * 13) * dt; r.rotation.x = F.way * F.a * (F.way > 0 ? .8 : .7); r.position.z = F.way * Math.min(.42, F.a * .5); if (F.a > .75) { F.mode = 'fly'; s.air = 'fly'; scene.attach(r); F.v = v3(wd * (F.way > 0 ? 1.15 : 2.5), 2.7, F.way > 0 ? 1.75 : .7); F.q = r.quaternion.clone(); F.r = 0; F.w = F.va * .75 + 1.3; } }
    else if (F.mode === 'fly') { F.v.y -= 8.2 * dt; r.position.addScaledVector(F.v, dt); F.r += F.w * dt; r.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), -wd * Math.min(F.r, 1.25))).multiply(F.q); if (r.position.y < -.25) { F.mode = 'under'; F.t = 0; r.visible = false; splash(r.position.x, r.position.z, reduced ? 70 : 190, 1.5); U.uR.value.set(r.position.x, r.position.z, 0); camS.shake = 1; if (onSplash) onSplash(); } }
    else {   // ここからは、自分の浮き台から見た場所（X・Y・Z）で動かす。Z ＋1.45 が浮き台の手前の海、＋.25 が台の上
      const X = s.dir * .12; let Y = 0, Z = 1.45, yaw = 0, pitch = 0; const sea = waveAt(s.x, 1.4, clock) - .8 - s.raft.position.y;
      if (F.mode === 'under') { if (F.t < .4) return; F.mode = 'swim'; F.t = 0; s.air = 'swim'; r.visible = true; r.rotation.order = 'YXZ'; splash(s.x + X, 1.45, 60, .8); }
      if (F.mode === 'swim') { Y = sea - .5 * (1 - ease(F.t / .3)); yaw = Math.PI * ease((F.t - .4) / .35); if (F.t > .8) { F.mode = 'climb'; F.t = 0; s.air = 'climb'; } }
      else if (F.mode === 'climb') {   // 手をつく → 体を持ち上げる → 足を台にのせる
        const q = F.t / 1.35, u = ease(q / .5), w = ease((q - .42) / .33), up = ease((q - .72) / .28); yaw = Math.PI; Y = lerp(sea, -.12, u) + (DECK + .12) * w; Z = lerp(lerp(1.45, 1.2, u), .92, w) - .67 * up; pitch = .62 * ease(q / .55) * (1 - up); s.f.tuck = Math.sin(clamp((q - .3) / .7, 0, 1) * Math.PI);
        if (Math.random() < dt * 26) splash(s.x + X + rnd(-.3, .3), 1.25, 3, .45); if (q >= 1) { F.mode = 'up'; F.t = 0; s.air = 'oops'; s.f.tuck = 0; if (onSafe) onSafe(side.indexOf(s)); }
      } else { Y = DECK; Z = .25; yaw = Math.PI * (1 - ease(F.t / .4)) + (F.t > .4 && F.t < 1 ? Math.sin((F.t - .4) * 42) * .16 : 0); if (F.t > .4 && F.t < 1) for (let k = 0; k < 2; k++) { const a = rnd(0, 6.28); parts.add(s.x + X + Math.cos(a) * .3, s.raft.position.y + rnd(.7, 1.6), Z + Math.sin(a) * .3, Math.cos(a) * 1.8, rnd(.4, 1.4), Math.sin(a) * 1.8, .5, rnd(.03, .06), .85, .95, 1, .9, 7); } }
      s.raft.updateMatrixWorld(true); r.position.copy(s.raft.localToWorld(_g.set(X, Y, Z))); r.rotation.set(pitch, yaw + (F.mode === 'up' ? -s.dir * .15 : 0), 0); if (F.mode === 'climb') { pushOut(s, true); r.updateWorldMatrix(true, true); s.f.arms.forEach((m, i) => { _g.set(X - m.s * .24, DECK + .09, .56); r.worldToLocal(s.raft.localToWorld(_g)); s.f.grab[i].copy(_g); }); }
      return;
    }
    pushOut(s, F.mode === 'tip');
  }
  const h0 = v3(), h1 = v3(), h2 = v3(), h3 = v3(), e0 = v3(), e1 = v3(), _v = v3();
  function stepRope(dt, d) {
    const [A, B] = side, wob = shudder * Math.sin(clock * 46) * .05, sag = lerp(.3, .012, clamp(tens * 1.25, 0, 1)) + (A.drop + B.drop) * .2;
    [[A, h1, h0, e0], [B, h2, h3, e1]].forEach(([s, front, back, end]) => {
      end.set(s.x - s.dir * .5, s.raft.position.y + DECK + .03, lerp(.42, -.5, s.drop));
      if (s.drop > 0) { _v.set(s.x + s.dir * .55, s.raft.position.y + DECK + .05, -.42); front.copy(s.held).lerp(_v, s.drop); _v.x -= s.dir * .35; back.copy(front).lerp(_v, .9); return; }   // 海に入ったら手をはなし、綱は浮き台の上に残る
      handWorld(s.f, 1, front); handWorld(s.f, 0, back); if (s.air === 'cheer') { _v.copy(front); _v.x -= s.dir * .09; _v.y -= .06; back.lerp(_v, clamp(s.f.now.free * 1.6, 0, 1)); } (s.held || (s.held = v3())).copy(front);
    });
    const tail = (end, hand, q, o, k) => { o.copy(end).lerp(hand, q); const b = Math.sin(q * Math.PI); o.y -= b * .1; o.z += b * .2 * (1 - k); };   // 体と足のわきを通す
    const P = (k, q, o) => {   // k 0 しっぽ・1 手のあいだ・2 海の上・3 相手の手のあいだ・4 しっぽ、q その中の位置（0〜1）
      if (k === 0) tail(e0, h0, q, o, A.drop); else if (k === 1) o.copy(h0).lerp(h1, q); else if (k === 3) o.copy(h2).lerp(h3, q); else if (k === 4) tail(e1, h3, 1 - q, o, B.drop);
      else { const sn = Math.sin(q * Math.PI); o.copy(h1).lerp(h2, q); o.y -= sag * sn; o.y += wob * Math.sin(q * Math.PI * 3) + Math.sin(clock * 2.3 + q * 5) * .008 * sn; o.z += wob * .6 * Math.sin(q * Math.PI * 2); }
      onDeck(o, .034);
    };
    rope.userData.set(P, lerp(.036, .029, tens)); P(2, .5, ribbon.position); P(2, .53, _v); ribbon.rotation.set(Math.sin(clock * 3) * .15 + wob * 6, 0, Math.atan2(_v.y - ribbon.position.y, _v.x - ribbon.position.x));   // 赤い目印は綱の真ん中に結んである
    if (tens > .75 && Math.random() < dt * 22) parts.add(ribbon.position.x + rnd(-.5, .5), ribbon.position.y, ribbon.position.z, 0, .3, rnd(-.2, .2), .5, .025, .9, .97, 1, .8, 6);
  }
  /* カメラ：見せたい所（rect）に、2つの浮き台と選手がちょうど入る距離をさがす */
  const KEYS = [[-2.72, -.08, .8], [-2.72, 1.95, .3], [2.72, -.08, .8], [2.72, 1.95, .3], [-2.95, 1.35, -.66], [2.85, 1.35, -.66]].map(p => v3(...p)), CT = v3(0, .78, 0);
  function place(dist, az, el, target) { camera.position.set(target.x + Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, target.z + Math.cos(az) * Math.cos(el) * dist); camera.lookAt(target); camera.updateMatrixWorld(); }
  const EL = .2;
  function aim(rect) {
    const key = [rect.x, rect.y, rect.w, rect.h, W, H].map(Math.round).join(); if (key === fitKey) return; fitKey = key; const ar = rect.w / rect.h, base = 26; fit.az = ar < 1.5 ? -lerp(.42, .2, clamp((ar - .8) / .7, 0, 1)) : -.16;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(base / 2)) * H / rect.h)); camera.aspect = W / H; camera.clearViewOffset(); camera.updateProjectionMatrix();
    let a = 3, b = 40; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; place(m, fit.az, EL, CT); const ok = KEYS.every(p => { _v.copy(p).project(camera); return Math.abs(_v.x) * W / rect.w < .985 && Math.abs(_v.y) * H / rect.h < .97; }); if (ok) b = m; else a = m; } fit.dist = b;
    camera.setViewOffset(W, H, W / 2 - (rect.x + rect.w / 2), H / 2 - (rect.y + rect.h / 2), W, H); camera.updateProjectionMatrix(); parts.m.uniforms.uH.value = H * ratio * .5;
  }
  let slow = 0, seen = 0, level = 0;   // 動きが重い端末では、絵のこまかさ（解像度）と影を少しずつ落とす
  function pace(ms) {
    seen++; if (seen < 40 || ms > 200) return; slow = Math.max(0, slow + (ms > 24 ? 1 : -.6));
    if (slow > 45 && level < 4) { level++; slow = 0; seen = 0; fitKey = ''; if (level === 2) { renderer.shadowMap.enabled = false; sun.castShadow = false; scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); }); } else { ratio = Math.max(.8, ratio * .8); renderer.setPixelRatio(ratio); } }
  }
  const ct = v3(); let thinking = 0;
  return {
    setTeam, reset, onSplash(f) { onSplash = f; }, onSafe(f) { onSafe = f; }, get level() { return level; },
    size(w, h) { W = w; H = h; renderer.setSize(w, h, false); fitKey = ''; },
    heave(i, p) { side[i].pull = Math.min(1.3, p); side[1 - i].yank = Math.min(1.3, p); shudder = Math.min(1, .35 + p * .5); if (!reduced) { camS.shake = Math.max(camS.shake, p * .22); camS.zoom = p * .5; } const s = side[1 - i]; splash(s.x + s.dir * .8, rnd(-.4, .6), 16, .6); },
    think(on) { thinking = on; }, miss(i) { side[i].miss = 1; },   // 相手が考えているとき首をかしげ、まちがえると首をふる
    headTop(i) { side[i].f.head.getWorldPosition(_v); _v.y += .52; _v.project(camera); return { x: (_v.x + 1) / 2 * W, y: (1 - _v.y) / 2 * H }; },
    get sealsOut() { return seals.filter(o => o.t >= 0).length; },
    surgeHit(i, dir) { const s = side[i], x = s.x - dir * .85; for (let k = -1; k <= 1; k++) splash(x, k * .5, reduced ? 10 : 26, .95); if (!reduced) camS.shake = Math.max(camS.shake, .5); },   // 大波が浮き台に当たる
    fall(i, way) { const s = side[i]; s.cheerAt = 0; s.fall = { mode: 'tip', t: 0, a: Math.abs(s.f.now.lean) * .5, va: 1.1, way }; camS.focus = i; },
    end(res) { ended = res; if (res === 'win' || res === 'lose') { const w = side[res === 'win' ? 0 : 1]; w.cheerAt = clock + 1; } },
    confetti() { const c = [[1, .3, .35], [1, .85, .2], [.3, .65, 1], [.4, .85, .5], [1, 1, 1]]; for (let i = 0; i < (reduced ? 50 : 170); i++) { const k = c[i % 5]; parts.add(rnd(-3, 3), rnd(2.4, 3.6), rnd(-1.2, 1.6), rnd(-.5, .5), rnd(-.2, .9), rnd(-.4, .4), rnd(2, 4), rnd(.05, .09), k[0], k[1], k[2], 1, 1.3); } },
    draw(dt, X, rect, real) {   // X：計算の結果（core の M）
      if (!side.length || !X) return; clock += dt; U.uT.value = clock;
      { const sv = X.surge; if (sv && !ended) { SW.t = sv.t; SW.dir = sv.dir; } else SW.t += dt; SW.x = SW.dir * SW.t * SURGE.speed; SW.a = SWELL.high * clamp((SURGE.warn + SW.t) / .6, 0, 1) * clamp((3.2 - SW.t) / 1.2, 0, 1); U.uS.value.set(SW.x, SW.a);
        if (SW.a && Math.random() < dt * 40) { const z = rnd(-2.2, 2.2); parts.add(SW.x + z * SWELL.slant, waveAt(SW.x + z * SWELL.slant, z, clock) + .03, z, SW.dir * rnd(1, 2.6), rnd(.4, 1.5), rnd(-.3, .3), .7, rnd(.03, .07), .95, .99, 1, .85, 5); } } const d = X.d; tens += ((ended ? .1 : X.tension) - tens) * Math.min(1, dt * 9); shudder *= Math.exp(-dt * 3.2);
      side.forEach((s, i) => {
        const b = X.f[i], on = !ended || !s.fall, gone = !!s.fall, x = gone ? 0 : b.x, adv = i ? -d : d, dang = gone ? 0 : clamp((Math.abs(b.x) - .55) / .5, 0, 1), up = ended ? 0 : 1;
        s.danger += (dang * up - s.danger) * Math.min(1, dt * 8); s.pull *= Math.exp(-dt * 2.6); s.yank *= Math.exp(-dt * 2.8); s.brace += ((b.brace > 0 && !ended ? 1 : 0) - s.brace) * Math.min(1, dt * 14);
        s.x += (-s.dir * (BASE + (adv > 0 ? .3 : .6) * adv) - s.x) * Math.min(1, dt * 5);
        // 浮き台：重心と綱の力でかたむき、行きすぎながらもどる。あぶないほど激しくゆれる
        const wv = waveAt(s.x, 0, clock), sl = (waveAt(s.x + .8, 0, clock) - waveAt(s.x - .8, 0, clock)) / 1.6, sr = (waveAt(s.x, .7, clock) - waveAt(s.x, -.7, clock)) / 1.4, hit = gone && s.fall.mode === 'tip' ? s.fall.way * .5 : 0;
        const want = -s.dir * (seals[i].c * .2 + (X.seal[1 - i] && !ended && seals[i].t > SE.come ? .05 : 0) + x * .13 + (up ? b.load * .018 + b.g * .035 : 0) + hit) + sl * 1.3 + s.danger * Math.sin(clock * 10.5 + i) * .06, wr = -sr * 1.3 + (gone && s.fall.mode === 'climb' ? .2 * Math.sin(clamp(s.fall.t / 1.35, 0, 1) * Math.PI) : 0) + s.danger * Math.sin(clock * 8.3 + i * 2) * .06;
        s.tv += ((want - s.tilt) * 60 - s.tv * 5) * dt; s.tilt += s.tv * dt; s.rv += ((wr - s.roll) * 50 - s.rv * 5) * dt; s.roll += s.rv * dt; s.y += (wv - .03 + s.danger * Math.sin(clock * 9) * .025 - s.y) * Math.min(1, dt * (SW.a ? 13 : 7));
        s.raft.position.set(s.x, s.y, 0); s.raft.rotation.set(s.roll, 0, s.tilt); const spd = Math.abs(s.tv) * 1.1 + s.danger; U.uB.value[i].set(s.x, 0, clamp(spd, 0, 1.2));
        if (s.danger > .35 && Math.random() < dt * 34 * s.danger) splash(s.x + Math.sign(b.x) * s.dir * rnd(.6, .95), rnd(-.6, .8), 5, .5);
        if (ended) { if (s.cheerAt && clock > s.cheerAt) { s.air = 'cheer'; } else if (ended === 'draw' && !gone) s.air = null; } if (gone && s.fall.mode !== 'tip' && s.fall.mode !== 'fly') s.drop = Math.min(1, s.drop + dt * 4.5);
        pose(s.f, { x: x * up, g: up * b.g * (gone ? 0 : 1), pull: up ? Math.min(1, s.pull) : 0, yank: up ? Math.min(1, s.yank) : 0, brace: s.brace, danger: s.danger, look: -s.dir * (s.air === 'cheer' ? .75 : .42), air: s.air }, clock + i * 1.7, dt); s.miss = Math.max(0, (s.miss || 0) - dt / .9); s.mull = (s.mull || 0) + ((i && !ended ? thinking : 0) - (s.mull || 0)) * Math.min(1, dt * 6); if (!ended) { s.f.head.rotation.z += s.mull * .13 * Math.sin(clock * 1.9); s.f.head.rotation.y += Math.sin(s.miss * 19) * .4 * s.miss; } blinkStep(s.f, performance.now());
        if (s.fall) stepFall(s, dt); stepSeal(dt, X, i); const fl = s.raft.userData.flag, p = fl.geometry.attributes.position, r = s.raft.userData.rest; for (let k = 0; k < p.count; k++) { const q = -r[k * 3] / .5; p.setZ(k, Math.sin(clock * 6 - q * 5) * .06 * q); p.setY(k, r[k * 3 + 1] - q * q * .04); } p.needsUpdate = true;
        if (s.danger > .45 && !gone) { s.sweat += dt; if (s.sweat > .16) { s.sweat = 0; s.f.head.getWorldPosition(_v); const a = rnd(-1, 1); parts.add(_v.x + a * .3, _v.y + .3, _v.z + .25, a * 1.2, rnd(1, 1.8), .4, .6, .05, .55, .85, 1, .95, 6); } }
      });
      scene.updateMatrixWorld(true); stepRope(dt, d); buoy.position.set(0, waveAt(0, -.75, clock), -.75); buoy.rotation.z = Math.sin(clock * 1.3) * .07; ships.forEach((b, i) => { b.position.y = waveAt(b.position.x, b.position.z, clock); b.rotation.z = Math.sin(clock * .8 + i) * .03; });
      if (U.uR.value.z >= 0) { U.uR.value.z += dt; if (U.uR.value.z > 2.7) U.uR.value.z = -1; } parts.step(dt);
      // カメラ
      aim(rect); camS.shake *= Math.exp(-dt * 3); camS.zoom *= Math.exp(-dt * 3); camS.k += ((camS.focus != null ? 1 : 0) - camS.k) * Math.min(1, dt * 2.2); const dg = Math.max(side[0].danger * .035, camS.shake * .07) * (reduced ? 0 : 1);
      ct.copy(CT); let z = fit.dist * (1 - camS.zoom * .035); if (camS.k > .01) { const s = side[camS.focus], tx = s.fall && s.fall.mode !== 'tip' ? s.f.root.position.x : s.x; ct.x = lerp(0, clamp(tx * .3, -.7, .7), camS.k); ct.y = lerp(.78, rect.w > rect.h * 1.3 ? .9 : .55, camS.k); z *= 1 + (rect.w > rect.h * 1.3 ? .2 : -.04) * camS.k; }
      ct.x += Math.sin(clock * 31) * dg; ct.y += Math.sin(clock * 27 + 1) * dg + waveAt(0, 9, clock) * .1; place(z, fit.az + Math.sin(clock * .23) * .025, EL + Math.sin(clock * .31) * .012, ct); U.uC.value.set(0, 0); sky.position.set(camera.position.x, 0, camera.position.z); renderer.render(scene, camera); if (real) pace(real);
    },
    debug: { seals, rope, handWorld, PARTS, HALF, DECK, ballsOf, get side() { return side; }, camera, renderer },
  };
}
