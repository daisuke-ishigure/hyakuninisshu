/* 百人一首 スノーボード：ハーフパイプ以外の種目のルールと物理。画面にも three.js にも触れない（node だけで試せる）。
   ・ba ビッグエア：大きなジャンプ台で1回だけ跳ぶ。空中の問題に正解すれば着地できる。ss スロープスタイル：レールとジャンプ台を交互に2つずつ。
   ・sx スノーボードクロス：起伏とカーブのあるコースを同時に滑り、着順を競う。gs パラレル大回転：並んだ赤と青のコースを1本ずつ滑り、合計タイムで競う。
   ・座標：s … 下る向きの距離、x … 横（＋は進む向きの左）、y … 雪面の高さ。技・得点・合図は karuta-snowboard-core.js と同じ。
   ・出題の間は平らな斜面を滑りつづけ、答え終わったら、先のほうにジャンプ台やレールを置く（place）。だから、答える時間が長くても短くても遊べる。 */
import * as C from './karuta-snowboard-core.js?20261225-11';
const { clamp, lerp } = C, sm = q => { q = clamp(q, 0, 1); return q * q * (3 - 2 * q); }, TAU = Math.PI * 2;

// ask … ジャンプ台が見えてくるまでの秒（この間ずっと出題する）、stop … ジャンプ台の何秒前まで出題するか、air … 技の途中でも1問出し、正解なら着地・まちがいなら雪だるま、times … 1回の得点（25点満点）の倍率
export const EVENTS = {
  hp: { air: true, jumps: 4, course: 170 },
  ba: { open: true, jumps: 1, times: 4, air: true, kinds: ['kicker'], dirs: [1], gap: 30, lip: 4.2, ask: { easy: 26, normal: 18, hard: 13 }, stop: 1.45 },
  ss: { open: true, air: true, jumps: 4, course: 700, kinds: ['rail', 'kicker', 'rail', 'kicker'], dirs: [1, 1, -1, -1], gap: 22, lip: 2.6 },
  sx: { open: true, race: true, course: 1000, riders: 4, runs: 1, v: [14, 1.3] },
  gs: { open: true, race: true, course: 500, riders: 2, runs: 2, v: [12, 1.05] },
};
/* 対戦の相手の速さ：ok 正解率・time 1問にかかる秒 */
export const RIVAL = { easy: { ok: .7, time: [5, 8.5] }, normal: { ok: .88, time: [2.5, 4.5] }, hard: { ok: .96, time: [1.3, 2.6] } };

/* ── レールの技：on … 乗るまでに回る角度、off … 降りるときに回る角度（度） ── */
const J = (id, ja, en, on, off, base, lv) => ({ id, ja, en, kind: 'rail', h: 1, rot: on + off, flip: 0, on, off, base, lv, size: lv <= 2 ? 1 : lv <= 5 ? 2 : 3, grab: 'indy' });
export const RAILS = [
  J('r5050', '50-50', '50-50', 0, 0, 12, 1), J('r180', '50-50 180アウト', '50-50 to 180 Out', 0, 180, 18, 2), J('rbs', 'ボードスライド', 'Boardslide', 90, -90, 24, 3), J('rbs270', 'ボードスライド 270アウト', 'Boardslide 270 Out', 90, 270, 32, 4),
  J('r270', '270イン ボードスライド', '270 On Boardslide', 270, 90, 40, 5), J('r270270', '270イン 270アウト', '270 On 270 Out', 270, 270, 52, 6), J('r270450', '270イン 450アウト', '270 On 450 Out', 270, 450, 66, 7), J('r450450', '450イン 450アウト', '450 On 450 Out', 450, 450, 80, 8),
];
const RAIL_LV = { easy: [0, 1, 2, 3, 4, 5], normal: [0, 2, 3, 4, 5, 6], hard: [1, 3, 4, 5, 6, 7] };
// その回の、正解 0〜5 問の技
export const steps = (ev, diff, n) => (EVENTS[ev].kinds && EVENTS[ev].kinds[n] === 'rail' ? RAIL_LV[diff].map(i => RAILS[i]) : C.ladder({ ...C.CONFIG.difficulty[diff], dirs: EVENTS[ev].dirs || C.CONFIG.difficulty[diff].dirs }, n));

/* ── ジャンプ台とレール ── */
export const RAIL_LEN = 16, RAMP = 15, HILL = 26;
export const newOpen = () => ({ open: true, mode: 'ride', w: 0, x: 0, y: 0, s: 0, vs: 9, vw: 0, v: 9, th: 0, yaw: 0, gear: 0, vx: 0, line: 1, aim: 0, slope: 0, pump: 0, t: 0, side: 1, leg: 1, D: 1, flow: .68, off: 0, carry: 0, e: 9, press: null, air: null, need: false, feat: null, base: 0 });
export function featY(f, s) {
  if (!f) return 0; const z = s - f.s;
  if (f.kind === 'rail') return z > -5 && z <= 0 ? .45 * ((z + 5) / 5) ** 2 : z > 0 && z < 1 ? .45 * (1 - z) : 0;
  const { lip: H, gap: g } = f; if (z < -RAMP || z > g + 2 + HILL) return 0;
  return z <= 0 ? H * ((z + RAMP) / RAMP) ** 2 : z < 1.5 ? lerp(H, H * .3, z / 1.5) : z < g - 7 ? H * .3 : z < g - 1 ? lerp(H * .3, H, sm((z - g + 7) / 6)) : z < g + 2 ? H : H * (1 - sm((z - g - 2) / HILL));
}
/* 左右の動きは、すべて自分で操作する。steer … −1（右へ）〜1（左へ）。離すと、まっすぐ下る。lo・hi … 滑れるはば */
export const sideV = r => 4.4 + .17 * r.vs;
function carve(r, dt, steer, lo, hi) {
  const u = clamp(steer, -1, 1), v = sideV(r); r.vx += (u * v - r.vx) * (1 - Math.exp(-dt * (u ? 7 : 5))); let x = r.x + r.vx * dt; if (x < lo || x > hi) { x = clamp(x, lo, hi); r.vx = 0; } r.x = x;
  r.th = Math.atan2(r.vx, Math.max(6, r.vs)); r.yaw = r.vx / v * 1.9; r.v = Math.hypot(r.vs, r.vx); r.vw = 0;
}
// ジャンプ台・レールの上だけ高い。横にはずれると、わきの斜面をへて平らな雪面になる
export const HALF = { kicker: 4.2, rail: 1.6 };
export function featAt(f, x, s) { const y = featY(f, s); return y ? y * (1 - sm((Math.abs(x - (f.x || 0)) - HALF[f.kind]) / (y * .55 + .3))) : 0; }
/* 次のジャンプ台・レールを、いまの所から左右にずらして置く。自分で曲がって、真ん中に合わせる */
export function place(r, ev, n, rng = Math.random) { const E = EVENTS[ev], k = E.kinds[n], m = k === 'rail' ? 3 : 1.8, side = Math.abs(r.x) > .5 ? -Math.sign(r.x) : rng() < .5 ? 1 : -1; r.feat = { kind: k, s: r.s + clamp(r.vs * 5, 58, 88), gap: E.gap, lip: E.lip, x: side * lerp(m * .5, m, rng()) }; r.mode = 'approach'; r.press = null; r.e = 9; return r.feat; }
/* 真ん中に合っているか：rate … 高さの倍率（0 ははずれ）。tol … 難易度ごとの広さ */
export const TOL = { easy: 1.35, normal: .95, hard: .75 };
export function lineOf(r, diff) { const f = r.feat, d = Math.abs(r.x - f.x), k = TOL[diff]; if (f.kind === 'rail') return d <= .75 * k ? 1 : d <= 1.45 * k ? .95 : 0; return d <= 2 * k ? 1 : d <= HALF.kicker ? .88 : 0; }
export const clearOf = r => !r.feat || r.s > r.feat.s + (r.feat.kind === 'rail' ? RAIL_LEN + 6 : r.feat.gap + 2 + HILL);   // 前のジャンプ台を過ぎたか
function glide(r, dt, to, steer) {
  r.vs += (to - r.vs) * (1 - Math.exp(-dt * (to > r.vs ? 2.5 : .8))); r.s += r.vs * dt; r.t += dt; carve(r, dt, steer, -6.6, 6.6);
  r.slope = (featAt(r.feat, r.x, r.s + .3) - featAt(r.feat, r.x, r.s - .3)) / .6; r.y = featAt(r.feat, r.x, r.s);
}
export function stepRide(r, dt, steer = 0) { glide(r, dt, C.paceOf(r) + 4.5, steer); r.need = false; }
export function stepApproach(r, dt, steer, diff) {
  glide(r, dt, Math.max(14, Math.min(19, C.paceOf(r) + 5)), steer); const f = r.feat, d = f.x - r.x; r.e = (f.s - r.s) / Math.max(6, r.vs); r.line = lineOf(r, diff); r.need = r.line < 1; r.aim = Math.atan2(clamp(d, -4, 4), 5); return r.s >= f.s;
}
const fit = r => { const a = r.air; if (a.trick.kind !== 'rail' && r.line) r.vs = (r.feat.s + r.feat.gap - r.s) / Math.max(.3, a.T - a.t); };   // 着地の坂にちょうど下りるように、進む速さを合わせる
export function launch(r, t, h) {
  C.launch(r, t, r.line ? h : Math.min(h, .4)); if (!r.line) r.air.ok = false;   // 台やレールをはずれたら、技は決まらない
  r.w = 0; r.side = 1; r.vx = 0; r.th = r.yaw = 0; r.base = r.y; if (t.kind === 'rail') { r.air.T = 2.1; r.vs = (RAIL_LEN + 4) / 2.1; } fit(r); return r.air;
}
export function boost(r, h) { const a = r.air; if (!r.line) return; if (a.trick.kind === 'rail') { if (h > a.h) { a.h = h; a.ok = C.reach(a.trick, h); } return; } C.boost(r, h); fit(r); }
export function stepAir(r, dt) {
  const a = r.air, t = a.trick; r.s += r.vs * dt; if (t.kind !== 'rail') return C.stepAir(r, dt);
  if (r.line) r.x += (r.feat.x - r.x) * (1 - Math.exp(-dt * 9));   // レールの真ん中に乗る
  a.t += dt; const p = clamp(a.t / a.T, 0, 1), rad = Math.PI / 180, on = sm(p / .16), off = sm((p - .82) / .17), top = .5; r.base = .45 * (1 - sm(p / .5));
  if (a.slip) { const q = p - a.slip.p; a.leanX = 1.3 * sm(q / .2); a.y = Math.max(0, a.slip.y + .25 * Math.sin(Math.PI * clamp(q / .12, 0, 1)) - 9 * q * q * 2.2); a.vy = -1; a.on = false; a.wp = 0; return q > .05 && a.y <= 0 || p >= 1; }   // 途中の問題をまちがえた：レールから横へ落ちる
  const psi = (a.ok ? t.on * on + t.off * off : t.on * on * .7) * rad; a.wp = (psi - a.psi) / dt; a.psi = psi;
  a.y = p < .16 ? top + .55 * Math.sin(Math.PI * p / .16) * (a.ok ? 1 : .4) - top * (1 - p / .16) : p < .82 ? top : Math.max(0, top * (1 - (p - .82) / .18) + .5 * Math.sin(Math.PI * (p - .82) / .18)); a.vy = p < .5 ? 1 : -1; a.on = p > .16 && p < .82;
  if (!a.ok) { a.leanX = 1.3 * sm((p - .12) / .25); a.y = p < .35 ? a.y : Math.max(0, a.y * (1 - (p - .35) * 9)); if (p > .46) return true; }
  return a.t >= a.T;
}
export function land(r, grade) { const a = r.air; r.mode = 'ride'; r.air = null; r.vx = 0; r.side = 1; if (grade === 'crash') { r.gear = C.SLOWEST; r.vs = Math.min(r.vs, 3); } else { r.vs = Math.max(11, r.vs); if (r.gear > 0) r.gear *= .7; } r.y = featAt(r.feat, r.x, r.s); return a; }

/* ── ゴールのあと：板を横にして、雪をけずって止まる（全種目）。D … 止まるまでの距離、turn … 板が横を向いた度合い 0〜1、lean … 体を山側へたおす度合い 0〜1、done … 止まってから立ち上がる度合い 0〜1 ── */
export function startStop(r, D = clamp(r.vs * .62, 3.5, 12)) { const v = Math.max(5, r.vs); r.brake = { t: 0, T: 2 * D / v, D, s: r.s, v, turn: 0, lean: 0, done: 0 }; r.vx = 0; r.turbo = 0; r.need = false; }
export function stepStop(ev, r, dt) {
  const b = r.brake, k = Math.exp(-dt * 6); b.t += dt; const q = clamp(b.t / b.T, 0, 1); r.s = b.s + b.D * (1 - (1 - q) ** 2); r.vs = b.v * (1 - q); r.v = r.vs; r.t += dt; r.th *= k; r.yaw = (r.yaw || 0) * k; r.pump = (r.pump || 0) * k; r.off = 0; r.fly = false;
  b.turn = sm(b.t / .3); b.lean = b.turn * Math.min(1, (1 - q) * 1.9); b.done = sm((b.t - b.T) / .35);
  if (!r.open) { r.w *= Math.exp(-dt * 2.4); r.vw = 0; } else if (EVENTS[ev].race) { const at = d => raceY(ev, r.x, r.s + d); r.y = at(0); r.slope = (at(.4) - at(-.4)) / .8; } else { r.y = r.feat ? featAt(r.feat, r.x, r.s) : 0; r.slope = 0; }
}

/* ── レースのコース：160m ごとに同じ形がくり返す ── */
export const LOOP = 160, GATE = 40, LANE = 5;
const curve = s => 7.5 * Math.sin(s / LOOP * TAU);
export const centre = (ev, s) => (ev === 'sx' ? curve(s) : 0);
export function raceY(ev, x, s) {
  if (ev !== 'sx') return 0; const z = ((s % LOOP) + LOOP) % LOOP, d = x - curve(s), a = Math.abs(d), in_ = 1 - sm((a - 6.2) / 3);
  const wave = z > 14 && z < 50 ? .42 * (1 - Math.cos((z - 14) / 7.2 * TAU)) : 0, table = z > 92 && z < 122 ? 1.7 * sm((z - 92) / 8) * (1 - sm((z - 108) / 14)) : 0;
  return (wave + table) * in_ + d * .15 * Math.sin(s / LOOP * TAU) * in_ + (a > 4.4 ? 1.1 * sm((a - 4.4) / 1.8) * in_ : 0);
}
/* 選手を並べる。k … 何本目か（大回転は、2本目でコースを入れかえる） */
export function grid(ev, k, vs) {
  const n = vs ? EVENTS[ev].riders : 1, lanes = ev === 'sx' ? [-.9, .9, -2.7, 2.7] : k ? [-LANE, LANE] : [LANE, -LANE];
  return Array.from({ length: n }, (_, i) => ({ ...newOpen(), id: i, lane: lanes[i], want: lanes[i], x: lanes[i] + centre(ev, 0), vs: 0, vy: 0, gate: 0, gates: 0, off: 0, turbo: 0, stock: C.CONFIG.power.start, next: 0, time: null, fly: false }));
}
const swing = s => Math.sin((s - GATE / 2) / GATE * Math.PI);
const pathX = (ev, r, s) => (ev === 'sx' ? curve(s) + r.lane : r.lane + 2.3 * swing(s) * sm(s / 14));
// 大回転の旗門：k 番目は s = gateS(k)。dir … 旗の外側（＋は左）を回る。ポールは、コースの真ん中から PIN 離れた所
export const PIN = 1.2, gateS = k => (k + 1) * GATE, gateDir = k => (k % 2 ? -1 : 1), GATES = Math.floor((EVENTS.gs.course - 15) / GATE), MISS = { easy: .9, normal: .4, hard: .2 };
export function shift(r, ok, quick = 0) { if (ok) { r.gear = Math.min(8, r.gear + 1.1 + 1.7 * quick); r.vs += 1.5 + 6.5 * quick; } else { r.gear = Math.max(0, r.gear - 1.3); r.vs *= .8; } }
/* クロスの対戦は早い者勝ち：4人に同じ問題を出し、最初に正しい札を取った人だけが加速する。
   time … 相手1人が答えるまでの秒（決まり字3字の歌のとき）、kmr … 決まり字が1字長いごとに遅くなる秒、miss … お手つきの割合 */
export const GRAB = { easy: { time: [7, 11.4], kmr: .35, miss: .3 }, normal: { time: [3, 6], kmr: .3, miss: .15 }, hard: { time: [1.7, 3.6], kmr: .2, miss: .08 } };
// 相手3人の答え方を、早い順に決める：id … 選手、t … 答えるまでの秒、ok … 正解か
export function grabPlan(diff, len, limit, rng = Math.random) {
  const P = GRAB[diff], add = (clamp(len, 1, 6) - 3) * P.kmr;
  return [1, 2, 3].map(id => ({ id, t: clamp(lerp(P.time[0], P.time[1], rng()) + add, 1.2, limit - .3), ok: rng() >= P.miss })).sort((a, b) => a.t - b.t);
}
// あなたがお手つきをしたら、残りの相手は早めに答える（待ち時間を短くする）
export function hurry(plan, now) { if (!plan.length) return; const d = Math.max(0, plan[0].t - now - .9); plan.forEach(p => { p.t -= d; }); }
// 札を取った人の加速。place（1〜4位）が後ろの人ほど大きい
export function take(r, quick, place) { const k = 1.15 + .2 * (place - 1); r.gear = Math.min(8, r.gear + (1.1 + 1.7 * quick) * k); r.vs += (1.5 + 6.5 * quick) * k; }
export function fault(r) { r.gear = Math.max(0, r.gear - .7); r.vs *= .9; }   // お手つきは少しだけ減速
export function turbo(r) { r.turbo = 3; r.vs += 5; }
/* steer が数なら、自分で曲がる選手（あなた）。null ならコンピューター。出来事を返す：'gate' 旗門を通った・'miss' 旗門をはずした・'bump' ぶつかった */
export function stepRacer(ev, r, all, dt, steer = null, diff = 'normal') {
  const me_ = steer != null; let out = null;
  const E = EVENTS[ev], me = all[0], help = !r.id ? 1 : ev === 'sx' ? 1 + clamp((me.s - r.s) * .0024, -.05, .22) : 1 + clamp((me.s - r.s) * .0014, -.05, .05), to = (E.v[0] + E.v[1] * r.gear + (r.turbo > 0 ? 6 : 0)) * help * (r.time != null ? .8 : 1) * (1 - .45 * r.off);
  r.turbo = Math.max(0, r.turbo - dt); r.gear = Math.max(0, r.gear - .24 * dt); r.vs += (to - r.vs) * (1 - Math.exp(-dt * (to > r.vs ? 1.6 : .9))); r.s += r.vs * dt; r.t += dt; r.v = r.vs;
  if (ev === 'sx' && !me_) {   // 前に人がいたら、よけて追いこす
    for (const o of all) { if (o === r) continue; const ds = o.s - r.s, dx = r.lane - o.lane; if (Math.abs(ds) < 3.2 && Math.abs(dx) < 1.25) { const side = Math.sign(dx) || (r.id % 2 ? 1 : -1); if (ds > -.4) r.want = clamp(o.lane + side * 1.5, -3.8, 3.8); else r.want = clamp(r.lane + side * .2, -3.8, 3.8); } }
    r.lane += clamp(r.want - r.lane, -2.6 * dt, 2.6 * dt);
  }
  if (me_) {   // コースの外の深い雪（off）に入ると、遅くなる
    const c = ev === 'sx' ? curve(r.s) : k0(r), lim = ev === 'sx' ? 7 : 4.6, edge = ev === 'sx' ? 4.6 : 3.9; carve(r, dt, steer, c - lim, c + lim); r.lane = ev === 'sx' ? r.x - c : r.lane; r.off = sm((Math.abs(r.x - c) - edge) / 1.1);
    if (ev === 'sx') { for (const o of all) { const ds = o.s - r.s, dx = r.x - o.x; if (o !== r && Math.abs(ds) < 1.1 && Math.abs(dx) < .8 && !(r.bump > 0)) { r.bump = 1.2; r.vx = (Math.sign(dx) || 1) * 5; if (ds > 0) r.vs *= .85; out = 'bump'; } } r.bump = Math.max(0, (r.bump || 0) - dt); const g = curve(r.s + 7), d = g - r.x; r.need = Math.abs(r.lane) > 3.8; r.aim = Math.atan2(clamp(d, -5, 5), 7); }
    else {
      if (r.gate < GATES && r.s >= gateS(r.gate)) { const ok = (r.x - c) * gateDir(r.gate) > PIN - MISS[diff]; r.gate++; if (ok) r.gates++; else { r.gear = Math.max(0, r.gear - .9); r.vs *= .74; } out = ok ? 'gate' : 'miss'; }
      const d = r.gate < GATES ? c + gateDir(r.gate) * 2.1 - r.x : 0; r.need = r.gate < GATES && d * gateDir(r.gate) > .7; r.aim = r.gate < GATES ? Math.atan2(clamp(d, -4, 4), 6) : 0;
    }
  } else { const x = pathX(ev, r, r.s), th = Math.atan2(pathX(ev, r, r.s + .5) - pathX(ev, r, r.s - .5), 1); r.yaw += ((th - r.th) / dt - r.yaw) * (1 - Math.exp(-dt * 9)); r.th = th; r.x = x; }
  const x = r.x, at = d => (me_ ? r.x + r.vx / Math.max(6, r.vs) * d : pathX(ev, r, r.s + d));
  const g = raceY(ev, x, r.s), up = (raceY(ev, at(.4), r.s + .4) - raceY(ev, at(-.4), r.s - .4)) / .8;   // 速いと、こぶの先で体が浮く
  if (r.fly) { r.vy -= 13 * dt; r.y += r.vy * dt; if (r.y <= g) { r.y = g; r.fly = false; r.hit = Math.min(1, -r.vy / 6); } }
  else { const v = up * r.vs; if (r.vy - v > 1.1 && r.vy > .6 && g < r.y + .02) { r.fly = true; r.y += r.vy * dt; } else { r.y = g; r.vy = v; } }
  r.slope += ((r.fly ? clamp(r.vy / Math.max(6, r.vs), -.5, .5) : up) - r.slope) * (1 - Math.exp(-dt * 12)); return out;
}
const k0 = r => r.lane;
// 手本どおりに曲がる（テスト用）
export const autoSteer = (ev, r) => { if (ev === 'sx') return clamp((curve(r.s + r.vs * .25) - r.x) * .9 + (curve(r.s + 1) - curve(r.s)) * r.vs / sideV(r), -1, 1); if (ev === 'gs') { const c = r.gate < GATES ? r.lane + gateDir(r.gate) * 2.2 : r.lane; return clamp((c - r.x) * 1.2, -1, 1); } return r.feat && r.mode === 'approach' ? clamp((r.feat.x - r.x) * 1.2, -1, 1) : 0; };
// モグラを出す所。大回転は、コースを横切る旗と旗の間
export function moleAt(ev, r, lead, rng = Math.random) { let s = r.s + lead; const j = (rng() - .5) * 1.6; if (ev === 'gs') { s = Math.ceil(s / GATE - .5) * GATE + GATE / 2; return { s, x: r.lane + j * .8 }; } return { s, x: ev === 'sx' ? curve(s) + clamp(r.x - curve(r.s) + j, -4, 4) : clamp(r.x + j, -5, 5) }; }
// コンピューター：自分のペースで1問ずつ答える
export function stepRival(ev, r, diff, dt, rng = Math.random) {
  const P = RIVAL[diff]; r.next -= dt; if (r.next > 0 || r.time != null) return null; const first = !r.t || r.t < .1; r.next = lerp(P.time[0], P.time[1], rng()) + .8 + (r.id - 1) * .15; if (first) return null;
  const ok = rng() < P.ok, k = clamp(1 - (r.next - P.time[0]) / (P.time[1] - P.time[0] + 1), 0, 1); shift(r, ok, k * .6); if (ok) r.stock = Math.min(1, r.stock + .05); if (r.stock >= .5 && rng() < .3) { r.stock -= .5; turbo(r); return 'turbo'; } return ok ? 'ok' : 'ng';
}
