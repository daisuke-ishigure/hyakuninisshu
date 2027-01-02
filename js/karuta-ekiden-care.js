/* 百人一首 かるた駅伝：たすきをわたしたあと、走り終えたランナーが倒れこみ、仲間が2人で介抱する場面（js/karuta-ekiden-scene.js から使う）。
   倒れ方は PLAN の6種類。続けて同じものが出ないように、ひと通り出るまでくり返さない。体の姿は js/karuta-ekiden-rest.js の表から選ぶ。
   場所は「カメラから見た」位置で決める：x … 画面の右が +、z … カメラに近いほうが +、もとは走者の腰。向き（turn）は 0 がカメラの正面、+ で画面の右を向く。道の反対側で休むとき（k=-1）は、左右をまるごと入れかえる */
import * as THREE from 'three';
import { pose, canvasTex } from './karuta-ekiden-figure.js?20270102-03';
import { rest, restOff } from './karuta-ekiden-rest.js?20270102-03';
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const FACE = -.85;   // カメラの正面を向く角度
const TIME = { arrive: 1.0, up: 3.7, give: 4.35, sip: 4.65, fine: 5.9 };   // 走者が着く・起き上がる・水をわたす・飲む・元気になる（秒）
/* keys … [始まる秒, 姿, うつる秒, 倒れこみか]。turn … 倒れているときの向き、up … 起きたあとの向き。a・b … 仲間の場所 [倒れている間, 起きたあと]（a はタオル、b は水）。drape … タオルを肩にかける秒。touch … 倒れている間に手をあてる所（走者の胸から見た位置） */
const DOWN = { a: [[-.42, -.8], [-.9, -.16]], b: [[.8, -.86], [.92, -.06]] };
const PLAN = {
  flop: { turn: -1.15, up: .1, ...DOWN, drape: 4.15, fan: true, touch: [.16, .24, .16], keys: [[1, 'knees', .3], [1.45, 'sit', .45, 1], [2, 'supine', .45, 1], [3.7, 'sit', .6], [4.5, 'sip', .4], [5.9, 'joy', .4]] },          // しりもちから、大の字
  prone: { turn: 1.25, up: .25, ...DOWN, drape: 2.5, touch: [-.06, .3, -.2], keys: [[1, 'drop', .35, 1], [1.35, 'four', .28], [1.75, 'prone', .42, 1], [3.7, 'four', .5], [4.15, 'heel', .4], [4.55, 'heelSip', .4], [5.9, 'heelJoy', .4]] },   // ひざから、うつぶせ
  four: { turn: .8, up: .2, a: [[-.62, -.72], [-.9, -.16]], b: [[.95, -.5], [.95, -.06]], drape: 2.3, touch: [-.06, .3, -.2], keys: [[1, 'knees', .35], [1.5, 'drop', .35, 1], [1.85, 'four', .35], [2.8, 'bow', .5], [3.7, 'heel', .5], [4.5, 'heelSip', .4], [5.9, 'cheer', .5]] },   // 四つんばい
  sit: { turn: .15, up: .1, a: [[-.9, -.16], [-.9, -.16]], b: [[.92, -.06], [.92, -.06]], drape: 2.4, touch: [-.12, .26, -.2], keys: [[1, 'knees', .35], [1.65, 'sit', .5, 1], [2.9, 'slump', .6], [4.45, 'sip', .45], [5.9, 'joy', .4]] },   // しりもち
  side: { turn: -1.2, up: .1, ...DOWN, drape: 4.15, fan: true, touch: [0, .3, -.18], keys: [[1, 'knees', .3], [1.4, 'sit', .42, 1], [1.9, 'side', .5, 1], [3.7, 'sit', .6], [4.5, 'sip', .4], [5.9, 'cheer', .55]] },   // 横向きにころん
  lean: { turn: .1, up: 0, a: [[-.86, -.04], [-.86, -.04]], b: [[.86, -.04], [.86, -.04]], prop: true, keys: [[.95, 'lean', .4], [2.1, 'sag', .35, 1], [2.75, 'lean', .5], [3.9, 'leanSip', .6], [5.9, 'cheer', .4]] },   // 仲間が両わきから肩をかす
};
export const KINDS = Object.keys(PLAN);
let kit = null;
function careKit() {   // タオル（手に持つ形と、肩にかかった形）と、水のボトル
  if (kit) return kit; const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .95, map: canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = '#4aa3e0'; [.06, .13, .84, .91].forEach(y => g.fillRect(0, h * y, w, h * .035)); }) });
  const wrap = new THREE.Mesh(new THREE.LatheGeometry([[.15, .49], [.25, .47], [.33, .41], [.375, .31], [.39, .18], [.4, .05]].map(([x, y]) => new THREE.Vector2(x, y)), 36, .5, Math.PI * 2 - 1), m), cloth = new THREE.Mesh(new THREE.PlaneGeometry(.62, .42, 8, 1), m), bottle = new THREE.Group(); wrap.scale.z = .86;
  const part = (r0, r1, h, y, c, o = {}) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 16), new THREE.MeshPhysicalMaterial({ color: c, roughness: .2, clearcoat: .6, ...o })); q.position.y = y; q.castShadow = true; bottle.add(q); }; part(.05, .05, .17, 0, '#58b7ee'); part(.051, .051, .07, 0, '#ffffff'); part(.022, .05, .04, .105, '#58b7ee'); part(.025, .025, .035, .14, '#f4f4f4');
  wrap.castShadow = cloth.castShadow = true; return kit = { wrap, cloth, bottle };
}
export function makeCare({ scene, runner, put, puff, blinkStep, reduced }) {
  let c = null, bag = [], last = ''; const T = TIME, _a = v3(), _b = v3(), _c = v3(), hand = [v3(), v3()], wp = (o, out) => o.getWorldPosition(out);
  // 次の倒れ方：ひと通り出るまで同じものを出さない。転びそうになってわたしたとき（trip）は「ころばなくてよかった」と話すので、ばったり倒れるものは出さない
  function next(trip) { const ok = k => k !== last && !(trip && k === 'prone'); if (!bag.some(ok)) bag.push(...KINDS.filter(k => !bag.includes(k)).sort(() => Math.random() - .5)); return last = bag.splice(bag.findIndex(ok), 1)[0]; }
  const spot = ([x, z]) => { const y = FACE; return { s: c.s + x * -Math.sin(y) + z * Math.cos(y), lane: c.lane + (x * Math.cos(y) + z * Math.sin(y)) * c.k }; };
  function start(t, { kind = '', trip = false } = {}) {
    const k = careKit(), side = t.pa.k; kind = PLAN[kind] ? kind : next(trip); c = { kind, P: PLAN[kind], t: 0, a: t.prev, k: side, mir: side < 0, s: t.pa.s + 1.5, lane: side * 3.3, from: { ...t.pa }, help: [2, 3].map(n => runner(t.T, t.kind, n)), hit: new Set(), yaw: [0, 0] };
    c.help.forEach(restOff); restOff(c.a); scene.add(k.cloth, k.bottle); k.wrap.visible = k.cloth.visible = k.bottle.visible = false; c.a.torso.add(k.wrap); return kind;
  }
  function stop() { if (!c) return; c.help.forEach(f => { scene.remove(f.root); }); [kit.wrap, kit.cloth, kit.bottle].forEach(o => o.removeFromParent()); [c.a, ...c.help].forEach(f => { f.eyes.visible = true; f.lids.visible = false; }); c = null; }
  function step(dt, ms, clock) {
    const t = c.t += dt, P = c.P, a = c.a, k = c.k, mir = c.mir, { wrap, cloth, bottle } = kit, near = i => (mir ? 1 - i : i);   // near(0) … 走者の、画面の左がわの手
    /* 走者 */
    const go = sm(0, T.arrive, t), up = sm(T.up + .1, T.up + .9, t), turn = lerp(lerp(0, P.turn, sm(.25, T.arrive + .1, t)), P.up, up); a.root.visible = true;
    put(a, lerp(c.from.s, c.s, go), lerp(c.from.lane, c.lane, go), k * lerp(0, FACE + turn, sm(0, .6, t))); a.root.updateMatrixWorld(true);
    let key = null; P.keys.forEach((q, i) => { if (t >= q[0]) key = i; }); const q = key == null ? null : P.keys[key];
    // 肩をかりるとき：手を、仲間の肩の上にのせる
    const over = P.prop && t > 1 && t < T.fine ? c.help.map((h, i) => { const n = near(i); hand[n].set((i ? -1 : 1) * k * .2, .43, -.02).applyMatrix4(h.torso.matrixWorld); return n; }) && hand : null;
    blinkStep(a, ms); if (q) rest(a, q[1], { dur: q[2], fall: !!q[3], mir, hands: over }, clock, dt); else pose(a, 'jog', { v: 2, effort: 0, tired: true, trip: .35, sash: false }, clock, dt); a.root.updateMatrixWorld(true);
    if (q && q[3] && !c.hit.has(key) && t > q[0] + q[2]) { c.hit.add(key); if (!reduced && !P.prop) { wp(a.hip, _a); for (let i = 0; i < 12; i++) { const r = i / 12 * 6.28; puff(_b.copy(_a).setY(a.root.position.y + .05), v3(Math.cos(r) * 1.1, .35 + Math.random() * .3, Math.sin(r) * 1.1), .45, '#e9dcc0', 1); } } }   // 倒れこんだときの砂ぼこり
    /* 仲間 */
    const glad = sm(T.fine, T.fine + .45, t), draped = P.drape ? sm(P.drape, P.drape + .5, t) : 0, chest = wp(a.torso, v3()); chest.y += .1;
    c.help.forEach((f, i) => {
      const plan = i ? P.b : P.a, t0 = P.prop ? 0 : .1 + i * .2, come = sm(t0, P.prop ? 1 : 1.6 + i * .2, t), move = sm(T.up, T.up + .6, t), A = spot(plan[0]), B = spot(plan[1]), out = [plan[1][0] * (1 + glad * .28), plan[1][1]], G = spot(out), s = lerp(lerp(A.s, B.s, move), G.s, glad), lane = lerp(lerp(A.lane, B.lane, move), G.lane, glad), run = come < .97;
      const S = s + (1 - come) * (i ? 3.2 : -1.6), L = lerp(k * 5.2, lane, come), moving = plan[0] !== plan[1] && move > .02 && move < .98;
      // 体の向き：走者の胸のほう。肩をかすときと、喜ぶときは、カメラのほう
      const dx = lerp(lerp(plan[0][0], plan[1][0], move), out[0], glad), dz = lerp(plan[0][1], plan[1][1], move), lie = P.turn && Math.abs(P.turn) > 1 ? .3 * (1 - move) : 0, want = Math.atan2(lie - dx, -dz), face = lerp(P.prop ? (i ? -.12 : .12) : want, (i ? -1 : 1) * .25, glad), yaw = run && !P.prop ? lerp(Math.atan2(-k, i ? -.8 : .6), k * (FACE + want), sm(.55, .97, come)) : run ? lerp(-k * 1.2, k * (FACE + face), sm(.4, .97, come)) : k * (FACE + face);
      put(f, S, L, yaw); f.root.visible = true; f.root.updateMatrixWorld(true); blinkStep(f, ms);
      if (run) { pose(f, 'jog', { v: 3, carry: !P.prop, sash: false }, clock, dt); f.root.updateMatrixWorld(true); return; }
      if (glad > .25) { rest(f, 'cheer', { dur: .4, mir }, clock, dt); f.root.updateMatrixWorld(true); return; }
      const o = { dur: .45, mir, hands: [null, null], walk: moving ? 1 : 0 }, in1 = near(i ? 0 : 1), out1 = 1 - in1;   // in1 … 走者に近いほうの手（うしろがわ）
      if (P.prop) {   // 走者の背中をささえる。水の係は、あいた手で水を飲ませる
        o.hands[in1] = a.torso.localToWorld(v3((i ? 1 : -1) * k * .12, .12, -.25)); if (i && t > T.give - .3) { o.hands[out1] = mouth(a, _a).clone(); o.twist = -k * .5 * sm(T.give - .3, T.give + .1, t); } rest(f, 'prop', o, clock, dt);
      } else {
        const rub = Math.sin(clock * 6) * .05, tch = P.touch; o.lean = lerp(plan[0] === plan[1] ? 0 : .2, 0, move);
        const back = a.torso.localToWorld(v3(move > .5 ? (i ? 1 : -1) * k * .12 : tch[0] * k, (move > .5 ? .26 : tch[1]) + rub, move > .5 ? -.22 : tch[2]));
        if (!i) {   // タオルの係：あおぐ → 肩にかける → 背中をさする
          if (draped < 1 && P.drape) { const w = P.fan && t < T.up ? Math.sin(clock * 13) * .11 : 0, e = draped; [0, 1].forEach(n => { const sd = n ? 1 : -1; hand[n].set(sd * .24, .62 + w, .42).applyMatrix4(f.root.matrixWorld).lerp(_b.copy(chest).add(_c.set(0, .3, 0)), e * .55); o.hands[n] = hand[n].clone(); }); }
          else { o.hands[in1] = back; o.twist = k * .45; }
        } else if (t < T.give - .7 || t > T.sip + .25) { o.hands[in1] = back; o.twist = -k * .4; }   // 水の係：手をあてて、声をかける
        if (i && t > T.give - .7 && t < T.sip + .25) { o.hands[out1] = v3(k * .42, .6, .42).applyMatrix4(a.root.matrixWorld); o.twist = k * .35; }   // 水をさし出す
        rest(f, 'kneel', o, clock, dt);
      }
      f.root.updateMatrixWorld(true);
    });
    /* タオル */
    const h = c.help[0]; cloth.visible = !!P.drape && t > .1 && draped < .85; wrap.visible = !!P.drape && !cloth.visible && t > P.drape; { const e = sm(.85, 1, draped); wrap.scale.set(.9 + e * .1, 1, .78 + e * .08); }
    if (cloth.visible) { wp(h.arms[0].hand, _a).add(wp(h.arms[1].hand, _b)).multiplyScalar(.5); const fan = P.fan && t > 1.8 && t < T.up; _a.y -= .15 * (1 - draped); wp(a.torso, _b); _b.y += .34; cloth.position.copy(_a).lerp(_b, draped); cloth.position.y += Math.sin(draped * Math.PI) * .12; cloth.rotation.set(-.9 * draped + (fan ? -.5 + Math.cos(clock * 13) * .5 : 0), h.root.rotation.y, 0, 'YXZ'); }
    /* 水のボトル：仲間の手 → 走者の手 → 口もと */
    const giver = c.help[1].arms[near(1)].hand, taker = a.arms[near(1)].hand, g = P.prop ? 0 : sm(T.give, T.sip, t), sip = sm(T.sip, T.sip + .3, t) * (1 - sm(T.fine - .25, T.fine, t)); wp(giver, _a); wp(taker, _b); bottle.position.copy(_a).lerp(_b, g); bottle.position.y += .07; if (sip) bottle.position.lerp(mouth(a, _a), sip);
    bottle.visible = t > .2 && t < T.fine + .05; bottle.rotation.set(-1.9 * sip, a.root.rotation.y + k * 1.05 * sip, 0, 'YXZ');
    /* 汗と、元気がもどったときのきらきら */
    if (!reduced && t > .2 && t < T.fine && Math.random() < dt * 8) { wp(a.head, _a); _a.y += .25; puff(_a, v3((Math.random() - .5) * 1.6, 1.3, (Math.random() - .5) * 1.6), .5, '#7fd0f5', 6); }
    if (!reduced && t > T.fine && !c.glad) { c.glad = true; wp(a.head, _a); for (let i = 0; i < 26; i++) { const r = i / 26 * 6.28; puff(_a, v3(Math.cos(r) * 1.5, 1.5 + Math.random() * 1.4, Math.sin(r) * 1.5), .9, ['#ffd84a', '#ff9ac0', '#ffffff'][i % 3], 3.2); } }
  }
  const mouth = (a, out) => out.set(c.k * .13, -.1, .49).applyMatrix4(a.head.matrixWorld);   // 口の少し前（ボトルは、水の係のほうから横むきにかたむける。顔がかくれない）
  function cam() { const low = c.P.turn && Math.abs(c.P.turn) > .5 ? sm(1, 2, c.t) * (1 - sm(T.up, T.up + 1, c.t)) : 0, p = spot([.2 * low, 0]); return { s: p.s, lane: p.lane, yaw: (2.3 - .25 * sm(0, 7, c.t)) * c.k, high: 1.07 - .14 * low }; }
  return { start, stop, step, cam, get on() { return !!c; }, get who() { return c && c.a; }, get help() { return c ? c.help : []; }, get kind() { return c && c.kind; } };
}
