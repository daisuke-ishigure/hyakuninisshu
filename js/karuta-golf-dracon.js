/* 百人一首 ドラコンチャレンジ（karuta-golf.html の「ドラコンチャレンジ」）の計算：出題の選び方・回答時間の集計・飛距離・全問正解の判定・弾道・旗包みの軌道。
   画面・音・3D は js/karuta-golf.js、コースの高さや地面の種類は js/karuta-golf-core.js。ここは DOM を使わないので、node でもそのまま試せる。

   ルール（全5問）：
     1問目＝クラブを振り上げる前、2問目＝振り下ろす前。両方正解するとボールに当たる。どちらかをまちがえると空振り（打ち直しは1回だけ）。
     3〜5問目＝ボールが 100・200・300 ヤードを通る所。正解するとさらに飛び、まちがえるとそこで失速して落ちる。
     1度もまちがえずに5問とも正解すると、400ヤード先の旗に当たる「旗包み」でホールインワン。
   数値は DRACON を変えれば調整できる。 */
import * as C from './karuta-golf-core.js?20261219-01';

export const YARD = 0.9144;   // 1ヤード＝0.9144m（コースの座標はメートル）
export const DRACON = {
  questions: 5,        // 問題の数（スイングの2問＋飛んでいる間の3問）
  swing: 2,            // そのうち、ボールに当てるまでの問題
  tries: 2,            // 振れる回数（2＝空振りしても1回だけ打ち直せる）
  goal: 400,           // ティーからピンまで（ヤード）
  gate: 100,           // 飛んでいる間、このヤードごとに出題する
  // ── 飛距離（ヤード）。まちがえた所（100・200・300）＋ coast。答えが速いほど（speedOf の平均）遠くまでのびる
  coast: [25, 80],
  short: [382, 396],   // 打ち直したあとに5問正解したとき（空振りがあるので、旗包みにはならない）
  fastSec: 0.8,        // この秒数以内に答えれば、速さは満点。制限時間いっぱいで0
  gravity: 9.8,
  // ── 相手（CPU）。acc：1問ごとの正しさ（スイングの2問は ＋swingAcc、最大 .95）、min・max：答える速さ（秒）
  swingAcc: .15,
  cpu: { easy: { acc: .55, min: 2.6, max: 6.2 }, normal: { acc: .7, min: 1.7, max: 4.2 }, hard: { acc: .8, min: 1.0, max: 2.4 } },
};

/* ── コース：400ヤードまっすぐ。打球が池や OB に入らないよう、池とバンカーは両わきだけ ── */
export const HOLE = {
  par: 4, name: 'ドラコン', dracon: true, tee: [0, 0],
  fw: [[12, 0, 26], [120, 0, 40], [240, 0, 46], [345, 0, 40]],
  green: { x: 0, y: DRACON.goal * YARD, rx: 15, ry: 13 }, cup: [0, DRACON.goal * YARD],
  bunkers: [[-30, 175, 6, 9, .1], [31, 262, 6, 8, -.2], [-24, 352, 6, 5, .3], [24, 372, 5, 7, 0]],
  ponds: [[44, 150, 13, 34, .05], [-46, 285, 13, 30, -.05]],
  hills: [[0, -3, 24, 3.2], [-68, 90, 30, 7], [70, 230, 28, 8], [-70, 360, 30, 8], [66, 360, 26, 6]],
  slope: 0, gslope: [0, 0], ob: 62, back: 32,
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, p) => a + (b - a) * p;

/* ── 出題：100首から、かさならない5首。seen（最近出た歌）はあと回しにする。使い切ったら、また全部から ── */
export function pickSongs(all, seen = [], rng = Math.random, n = DRACON.questions) {
  const fresh = C.shuffle(all.filter(x => !seen.includes(x)), rng), old = C.shuffle(all.filter(x => seen.includes(x)), rng);
  return [...fresh, ...old].slice(0, n);
}

/* ── 回答時間：ミリ秒の整数で持つ ── */
export const toMs = sec => Math.round(sec * 1000);
// answers：[{ ok, ms }]。戻り値 { ok（正解数）, wrong, ms（合計）, streak }
export function tally(answers) { return { ok: answers.filter(a => a.ok).length, wrong: answers.filter(a => !a.ok).length, ms: answers.reduce((s, a) => s + a.ms, 0) }; }

/* ── 1打の進み方と飛距離 ── */
// 1問の速さ（0〜1）
export const speedOf = (ms, limit) => clamp((limit - ms / 1000) / (limit - DRACON.fastSec), 0, 1);
// 答えの並び [{ ok, ms }] から、いまどこまで進んだかを出す（途中でも呼べる）。limit：制限時間（秒）
//   passed：いまのスイングで正解した数、whiffs：空振りの数、hit：当たったか、done：打ち終わったか、hio：旗包み、yards：飛距離
export function playOf(answers, limit) {
  const K = DRACON, t = tally(answers); let passed = 0, whiffs = 0, sp = [], done = false, stop = false;
  for (const a of answers) {
    if (done) break;
    if (a.ok) { passed++; sp.push(speedOf(a.ms, limit)); if (passed === K.questions) done = true; }
    else if (passed < K.swing) { whiffs++; passed = 0; sp = []; if (whiffs >= K.tries) done = true; }
    else { stop = done = true; }
  }
  const hit = passed >= K.swing, hio = passed === K.questions && whiffs === 0, v = sp.length ? sp.reduce((x, y) => x + y, 0) / sp.length : 0;
  const y = !hit || !done ? 0 : hio ? K.goal : stop ? (passed - K.swing + 1) * K.gate + lerp(...K.coast, v) : lerp(...K.short, v);
  return { ...t, passed, whiffs, hit, done, hio, speed: v, yards: Math.round(y * 10) / 10 };
}
// 勝ち負け：飛距離 → 同じなら合計時間の短いほう
export function judge(me, cpu) {
  if (me.hio !== cpu.hio) return me.hio ? 'win' : 'lose';
  if (me.yards !== cpu.yards) return me.yards > cpu.yards ? 'win' : 'lose';
  if (!me.yards) return 'draw';   // 2人とも空振り
  return me.ms < cpu.ms ? 'win' : me.ms > cpu.ms ? 'lose' : 'draw';
}
// 相手の答え（打ち終わるまでの全部を先に決めておく）
export function cpuPlay(diff, limit, rng = Math.random) {
  const c = DRACON.cpu[diff], list = [];
  for (let s = playOf(list, limit); !s.done; s = playOf(list, limit)) {
    const acc = s.passed < DRACON.swing ? Math.min(.95, c.acc + DRACON.swingAcc) : c.acc;
    list.push({ ok: rng() < acc, ms: toMs(c.min + rng() * (c.max - c.min)) });
  }
  return list;
}

/* ── 飛んでいるボール：旗の中央へ向かう放物線。p 0〜1（p＝1/4 が100ヤード）。コースの座標と高さ [x, y, h] ── */
const hangTime = apex => 2 * Math.sqrt(2 * apex / DRACON.gravity);
export const WRAP = {
  apex: 34,                   // 弾道のいちばん高い所（m）
  x: .475, hit: 2.25,         // 旗の中央：ポールからの横のずれ、高さ（m）
  near: .9,                   // ここから旗のそばのカメラ
  close: .986,                // ここから旗のアップ
  ms: { near: 800, hit: 260, wrap: 500, drop: 640, open: 420 },   // 旗の手前・アップで当たるまで・旗がボールを包む（0.5秒）・カップへ落ちる・旗がもどる（ミリ秒）
  depth: .42,                 // 旗がボールに押されてへこむ深さ（m）
  pull: .11,                  // 包んだあと、ポールのすぐ横（カップの真上）までよせる
};
export const flyTime = () => hangTime(WRAP.apex);
export const gateAt = k => DRACON.gate * k / DRACON.goal;
export function flight(p, H = HOLE) {
  const h0 = C.heightAt(H, 0, 0), h1 = C.heightAt(H, ...H.cup) + WRAP.hit;
  return [H.cup[0] * p + WRAP.x * p, H.cup[1] * p, lerp(h0, h1, p) + 4 * WRAP.apex * p * (1 - p)];
}
/* ── 旗に届かない打球：いまの所（flight の p）から yards の所へ落ちて、はねて、転がって止まる。
   stall：失速（横の速さがだんだん落ちる）。戻り値は core の shoot と同じ形（path・land・T・roll・rollT・end・result）＋ hops ── */
export function buildFall(p, yards, stall = true, rng = Math.random, H = HOLE) {
  const [x0, y0, h0] = flight(p, H), D = yards * YARD, ex = x0 + (rng() * 2 - 1) * (stall ? 6 : 2), end = [ex, Math.sqrt(D * D - ex * ex)];
  const rem = end[1] - y0, rollL = Math.min(9, rem * .2), k = 1 - rollL / rem, land = [lerp(x0, ex, k), lerp(y0, end[1], k)], h1 = C.heightAt(H, ...land);
  const T = hangTime((h0 - h1) * 1) / 2, N = 50, path = [], pw = stall ? 1.5 : 1;
  for (let i = 0; i <= N; i++) { const t = i / N, u = 1 - (1 - t) ** pw; path.push([lerp(x0, land[0], u), lerp(y0, land[1], u), lerp(h0, h1, t * t), t * T]); }
  const rollT = 1 + rollL / 9, roll = [];
  for (let i = 0; i <= 40; i++) { const u = 1 - (1 - i / 40) ** 2; roll.push([lerp(land[0], end[0], u), lerp(land[1], end[1], u), T + rollT * i / 40]); }
  const hops = []; let t0 = 0, hh = 1.5;
  while (hh > .05 && hops.length < 4) { const d = hangTime(hh); if (t0 + d > rollT * .9) { if (hops.length) break; hh *= .5; continue; } hops.push({ t0, d, h: hh }); t0 += d; hh *= .34; }
  return { club: 'driver', path, land, T, roll, rollT, end, carry: Math.hypot(...land), hops, result: C.surfaceAt(H, ...end), miss: null };
}
// はねる高さ：落ちてから s 秒のとき
export function hopAt(hops, s) { const p = hops.find(q => s >= q.t0 && s < q.t0 + q.d); if (!p) return 0; const u = (s - p.t0) / p.d; return 4 * p.h * u * (1 - u); }

/* ── 旗包み（t 0〜1 が 0.5秒）：ボールが旗の中央にめりこみ、旗がボールを包みながらポールによる。
   ピンの根もとが原点。x＝右、y＝高さ、z＝奥（ボールの進む向き）。q：旗がボールを包んだ度合い ── */
const io = p => p * p * (3 - 2 * p);
export function wrapCatch(t) {
  const push = t < .35 ? Math.sin(t / .35 * Math.PI / 2) : 1 - .8 * io((t - .35) / .65);   // めりこんで、旗に引きもどされる
  return { x: lerp(WRAP.x, WRAP.pull, io(clamp((t - .3) / .7, 0, 1))), y: WRAP.hit, z: WRAP.depth * push, q: io(clamp((t - .06) / .64, 0, 1)) };
}
// 旗の1点（もとの位置 bx・by：ポールからの横、旗の中央からの高さ）が、ボールを包むときにどこへ行くか。戻り値は旗の座標 [x, y, z（手前が＋）]
export function flagPoint(bx, by, s, R) {
  const dx = bx - WRAP.x, rho = Math.hypot(dx, by), th = Math.min(rho / R, 2.9), k = rho > 1e-6 ? Math.sin(th) * R / rho : 1;   // 旗の中央がボールの奥側、ふちが手前へまわりこむ
  const push = Math.exp(-((rho / .3) ** 2)), pole = io(clamp(bx / .22, 0, 1));   // ポールにとめた側は動かない
  const flat = [bx * lerp(1, .6, s.q), by, -s.z * push], bag = [s.x + dx * k, by * k, -s.z - Math.cos(th) * R], w = s.q * pole;
  return [0, 1, 2].map(i => lerp(flat[i], bag[i], w));
}
