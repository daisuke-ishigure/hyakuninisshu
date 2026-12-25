/* 百人一首 スノーボード：ハーフパイプ以外の種目の景色（広い斜面・ジャンプ台・レール・旗門・ゴール）。karuta-snowboard-scene.js から使う。
   景色は 160m ごとに同じ形をくり返し、進んだぶんだけ前へずらす。ジャンプ台とレールは、答え終わってから先のほうに置く（set feature）。 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as L from './karuta-snowboard-slope.js?20261225-09';

const rnd = (a, b) => a + Math.random() * (b - a), P = L.LOOP, SPANS = [-1, 0, 1, 2], sm = q => { q = Math.max(0, Math.min(1, q)); return q * q * (3 - 2 * q); };
const lump = (x, s) => { const k = sm((Math.abs(x) - 15) / 14); return k * (1.4 + Math.sin(s / P * 25.13 + x * .13) * .9 + Math.sin(s / P * 50.26 - x * .21) * .5 + Math.max(0, Math.abs(x) - 30) * .12); };   // コースの外のなだらかな雪の山
const COLS = [0xd42a3c, 0x2a5cc8];

export function createSlope({ parent, snowTex, canvasTex, std, nobori, crowdAt }) {
  const root = new THREE.Group(); root.visible = false; parent.add(root); const sets = {}; let now = null, ev = null, feat = null, featG = null, rise = 1, gate = null;
  const o = new THREE.Object3D(), snow = () => new THREE.MeshStandardMaterial({ map: snowTex, color: 0xffffff, emissive: 0xc4dcff, emissiveMap: snowTex, emissiveIntensity: .3, roughness: .8, envMapIntensity: .5 });
  const flat = (color, k = .6) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: k, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = (into, pos, ix, mat, uv = null) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); if (uv) g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; into.add(m); return m; };
  const inst = (into, geo, mat, list, shadow = false) => { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([x, y, z, k = 1, ry = 0], i) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.setScalar(k); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.frustumCulled = false; m.castShadow = shadow; into.add(m); return m; };
  const each = list => SPANS.flatMap(b => list.map(([x, y, z, ...r]) => [x, y, z + b * P, ...r])), Y = (e, x, s) => L.raceY(e, x, s) + lump(x - L.centre(e, s), s);
  function build(e) {
    const g = new THREE.Group(), race = !!L.EVENTS[e].race, wavy = e === 'sx', c = s => L.centre(e, s);
    {   // 雪面。x はコースの真ん中からの位置
      const xs = []; for (let x = 0; x <= 9; x += wavy ? .6 : 3) xs.push(x); [11, 14, 18, 23, 30, 42, 60, 95].forEach(x => xs.push(x)); const X = [...xs.slice(1).map(x => -x).reverse(), ...xs], dz = wavy ? 1 : 5, z0 = -40, rows = Math.round(300 / dz), pos = [], uv = [], ix = [], n = X.length;
      for (let r = 0; r <= rows; r++) { const z = z0 + r * dz; X.forEach(x => { const w = x + c(z); pos.push(w, Y(e, w, z), z); uv.push(w / 5, z / 5); }); }
      for (let r = 0; r < rows; r++) for (let i = 0; i < n - 1; i++) { const a = r * n + i, d = a + n; ix.push(a, d, a + 1, a + 1, d, d + 1); }
      mesh(g, pos, ix, snow(), uv).receiveShadow = true;
    }
    {   // コースの両わきの線と、10m ごとの横の線
      const pos = [], ix = [], quad = (a, b, x, y) => { const k = pos.length / 3; [a, b, x, y].forEach(p => pos.push(...p)); ix.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }, W = race ? (wavy ? 5 : 10) : 6, p = (x, z) => [x + c(z), Y(e, x + c(z), z) + (wavy ? .07 : .02), z];
      for (let z = -40; z < 250; z += wavy ? 1 : 2) [-W, W, ...(e === 'gs' ? [0] : [])].forEach(x => quad(p(x - .09, z), p(x - .09, z + (wavy ? 1 : 2)), p(x + .09, z), p(x + .09, z + (wavy ? 1 : 2))));
      if (!wavy) for (let z = -40; z < 250; z += 10) quad(p(-W, z - .07), p(-W, z + .07), p(W, z - .07), p(W, z + .07)); mesh(g, pos, ix, flat(0x3d8fe0)).renderOrder = 1;
    }
    {   // 木
      const t = Array.from({ length: 90 }, (_, i) => { const z = Math.random() * P, x = (i % 2 ? 1 : -1) * (21 + Math.random() ** 1.5 * 62) + c(z); return [x, Y(e, x, z) - .6, z, rnd(.9, 1.9), Math.random() * 6]; }), T = each(t);
      const cone = (r, h, y) => { const q = new THREE.ConeGeometry(r, h, 8); q.translate(0, y, 0); return q; }, tr = new THREE.CylinderGeometry(.2, .3, 1.6, 6); tr.translate(0, .6, 0);
      inst(g, mergeGeometries([cone(1.7, 2.2, 2), cone(1.35, 2, 3.3), cone(.95, 1.8, 4.5)]), std(0x2d5f4c, .95), T); inst(g, mergeGeometries([cone(1.25, 1.5, 2.55), cone(1, 1.35, 3.8), cone(.75, 1.4, 4.85)]), std(0xf4f9ff, .9), T); inst(g, tr, std(0x5d4433, .95), T);
    }
    const EDGE = race ? 12.4 : 8.5;
    {   // のぼり
      const A = [], B = [], pole = []; for (let i = 0; i < 8; i++) [-1, 1].forEach(s => { const z = i * 20 + 6, x = s * EDGE + c(z), y = Y(e, x, z); pole.push([x, y + 1.8, z]); (i % 2 ? A : B).push([x, y + 2.15, z + .45, 1, s > 0 ? -Math.PI / 2 : Math.PI / 2]); });
      const fg = new THREE.PlaneGeometry(.8, 2.7); inst(g, new THREE.CylinderGeometry(.03, .03, 3.6, 6), std(0xffffff, .5), each(pole)); inst(g, fg, nobori('百人一首', '#d42a3c'), each(A)); inst(g, fg, nobori('かるた', '#2a5cc8'), each(B));
    }
    const seats = []; for (let b = 0; b < 4; b++) [-1, 1].forEach(s => { for (let i = 0; i < 13; i++) { const z = b * 40 + 12 + i * 1.5 + rnd(-.3, .3), x = s * (EDGE + 1.4 + i % 2 * 1) + c(z); seats.push([x, Y(e, x, z), z]); } }); const crowd = crowdAt(g, seats, [-1, 0, 1], P);
    if (race) {   // 旗門：三角の旗。大回転は左のコースが赤・右が青、クロスは両わきに赤と青
      const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-.55, .12, 0, .55, .12, 0, -.55, 1.25, 0], 3)); tri.setIndex([0, 1, 2]); tri.computeVertexNormals(); const pole = new THREE.CylinderGeometry(.035, .035, 1.4, 6), R = [[], []], po = [];
      for (let k = 0; k < P / L.GATE; k++) { const z = (k + 1) * L.GATE, s = L.gateDir(k); if (e === 'gs') [0, 1].forEach(i => { const x = (i ? -L.LANE : L.LANE) + s * (L.PIN - .55); R[i].push([x, 0, z, 1, s > 0 ? Math.PI : 0]); po.push([x + s * .55, .7, z]); }); else [0, 1].forEach(i => { const x = (i ? 1 : -1) * 6.9 + c(z); R[i].push([x, Y(e, x, z), z, 1.2, i ? Math.PI : 0]); po.push([x + (i ? .6 : -.6), Y(e, x, z) + .8, z]); }); }
      R.forEach((l, i) => inst(g, tri, new THREE.MeshStandardMaterial({ color: COLS[i], side: THREE.DoubleSide, roughness: .6, emissive: COLS[i], emissiveIntensity: .25 }), each(l))); inst(g, pole, std(0xffffff, .5), each(po));
    }
    g.visible = false; root.add(g); return { g, crowd };
  }
  /* ── ジャンプ台・レール ── */
  function buildFeature(f) {
    const g = new THREE.Group(), blue = flat(0x2f7fe0, .85);
    if (f.kind === 'rail') {
      const len = L.RAIL_LEN, red = std(0xd42a3c, .35, { metalness: .3 }), grey = std(0x5b6b80, .5); [-.16, .16].forEach(x => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, len, 10), red); m.rotation.x = Math.PI / 2; m.position.set(x, .44, len / 2 + 1); m.castShadow = true; g.add(m); });
      for (let i = 0; i <= 5; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(.42, .42, .1), grey); m.position.set(0, .2, 1.2 + i * (len - .6) / 5); g.add(m); }
    }
    const W = f.kind === 'rail' ? 1.6 : 4.2, z0 = f.kind === 'rail' ? -5 : -L.RAMP, z1 = f.kind === 'rail' ? 1 : f.gap + 2 + L.HILL, X = [-W - 2.4, -W, -W / 2, 0, W / 2, W, W + 2.4], n = X.length, pos = [], uv = [], ix = [], F = { ...f, s: 0 }, zs = []; for (let z = z0; z < z1; z += .75) zs.push(z); [0, .02, 1.5, z1].forEach(z => zs.push(z)); zs.sort((a, b) => a - b);
    zs.forEach(z => X.forEach((x, i) => { const y = L.featY(F, z), side = i === 0 || i === n - 1; pos.push(side ? Math.sign(x) * (W + y * .55 + .05) : x, side ? -.05 : y + .015, z); uv.push(x / 5, z / 5); })); for (let r = 0; r < zs.length - 1; r++) for (let i = 0; i < n - 1; i++) { const a = r * n + i, d = a + n; ix.push(a, d, a + 1, a + 1, d, d + 1); }
    const m = mesh(g, pos, ix, snow(), uv); m.receiveShadow = m.castShadow = true; m.material.side = THREE.DoubleSide;
    {   // 縁の青い線と、着地の坂の目じるし
      const p = [], q = [], quad = (a, b) => { const k = p.length / 3; [[-W, a], [W, a], [-W, b], [W, b]].forEach(([x, z]) => p.push(x, L.featY(F, z) + .04, z)); q.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }; quad(-.5, -.02); if (f.kind !== 'rail') { quad(-8, -7.8); [2, 7, 12, 17].forEach(d => quad(f.gap + d, f.gap + d + .25)); } mesh(g, p, q, blue).renderOrder = 2;
    }
    if (f.kind !== 'rail') [-1, 1].forEach(s => [COLS[0], COLS[1]].forEach((c, i) => { const h = 2.6, q = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, h, 8), std(c, .5)); q.position.set(s * (W + .25), L.featY(F, i ? 0 : -7) + h / 2 - .4, i ? -.1 : -7); g.add(q); }));   // 飛び出しの目じるし
    return g;
  }
  const drop = g => { if (!g) return; g.traverse(m => { if (m.geometry) m.geometry.dispose(); }); g.parent.remove(g); };
  /* ── スタートとゴールの門 ── */
  const arch = (label, color) => {
    const g = new THREE.Group(), W = 11, red = std(color, .5); [-1, 1].forEach(s => { const q = new THREE.Mesh(new THREE.CylinderGeometry(.2, .24, 7, 12), red); q.position.set(s * W, 3.2, 0); q.castShadow = true; g.add(q); });
    const t = canvasTex(1024, 128, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#1c2436'; for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 && (i < 8 || i > 23)) c.fillRect(i * 32, j * 32, 32, 32); c.fillStyle = `#${color.toString(16).padStart(6, '0')}`; c.fillRect(256, 0, 512, h); c.fillStyle = '#fff'; c.font = '900 100px "Noto Sans JP", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(label, w / 2, h / 2 + 8); });
    const b = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, W / 4), new THREE.MeshStandardMaterial({ map: t, roughness: .7, side: THREE.DoubleSide })); b.rotation.y = Math.PI; b.position.y = 5.8; g.add(b); const l = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, .7), flat(color, .9)); l.rotation.x = -Math.PI / 2; l.position.y = .04; l.renderOrder = 2; g.add(l); g.visible = false; root.add(g); return g;
  };
  return {
    get on() { return !!now; },
    y: (x, s) => (feat ? L.featAt(feat, x, s) : 0) + (ev ? Y(ev, x, s) : 0), centre: s => (ev ? L.centre(ev, s) : 0),
    use(e) { ev = L.EVENTS[e].open ? e : null; if (now) now.g.visible = false; now = null; drop(featG); featG = feat = null; root.visible = !!ev; if (!ev) return; if (!gate) gate = { start: arch('START', 0x2a5cc8), goal: arch('GOAL', 0xd42a3c) }; const k = L.EVENTS[e].race ? e : 'flat'; now = sets[k] = sets[k] || build(e); now.g.visible = true; gate.start.visible = gate.goal.visible = false; },
    clear() { drop(featG); featG = feat = null; if (gate) gate.start.visible = gate.goal.visible = false; },
    feature(f) { drop(featG); feat = f; featG = buildFeature(f); featG.position.set(f.x || 0, 0, f.s); featG.scale.y = .02; rise = 0; root.add(featG); },
    start(z) { gate.start.position.set(L.centre(ev, z), 0, z); gate.start.visible = true; }, goal(z) { gate.goal.position.set(L.centre(ev, z), 0, z); gate.goal.visible = true; },
    step(s, dt, clock, joy) { if (!now) return; now.g.position.z = Math.floor(s / P) * P; if (featG && rise < 1) { rise = Math.min(1, rise + dt * 1.6); featG.scale.y = .02 + .98 * sm(rise); } now.crowd.joy = joy; now.crowd.step(clock); },
  };
}
