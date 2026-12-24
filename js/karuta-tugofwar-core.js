/* 百人一首 かるた海上綱引き（karuta-tugofwar.html）のルールと物理。画面にも three.js にも触れない（node だけで試せる）。
   ・傾き x：＋は前（相手のほう）、−はうしろ。±1 が危険の線。1 をこえた状態が続くと海に落ちる。
     倒れかけた振り子：小さい傾きは自然に、ゆっくりもどる。重心を移すと、ずっと早くもどせる。
   ・綱を引く（heave）と、相手は前へ、自分は反動で少しうしろへ傾く。反動だけで落ちることはない。姿勢が安定しているほど強く引ける（stanceOf）ので、正解しながらバランスを取るといちばん強い。
   ・重心 g：操作（−1 うしろ・1 前）におくれてついてくる。はなすと真ん中へもどる。
   ・綱の目印 d：＋は自分の優勢。劣勢だと、いつも前へ引かれる（何もしないでいると、いずれ落ちる）。優勢なほうが不利になる力は入れない。
   ・踏ん張り：綱の力と揺れを大きくへらすが、スタミナを使い、その間は引く力も落ちる。
   ・相手（コンピューター）も同じ式で動く。おくれて傾きに気づき、少しまちがえながら立て直す。 */
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export const CONFIG = {
  setSize: 20, choices: 3, againAfter: 3, time: 80, last: 20,   // time … 1試合の秒、last … 残りこの秒からラストスパート
  // limit … 1問の秒、mine … 自分が受ける力の倍率、bot … 相手（ok 正解率・t 答えるまでの秒・pull 引く力・mine 相手が受ける力の倍率・react 気づくまでの秒・err 見まちがい・hold 重心の強さ・brace 危ないとき踏ん張る割合）
  difficulty: {
    easy: { limit: 12, mine: .8, bot: { ok: .7, t: [4, 7], pull: .92, react: .3, err: .22, hold: .95, brace: .65, mine: 1.1, seal: [5, 9] } },
    normal: { limit: 9.5, mine: 1, bot: { ok: .9, t: [1.8, 3.8], pull: 1.18, react: .18, err: .12, hold: 1.05, brace: .95, mine: 1.05, seal: [2.5, 5] } },
    hard: { limit: 8, mine: 1.08, bot: { ok: .97, t: [1, 2], pull: 1.6, react: .14, err: .08, hold: 1.1, brace: 1, mine: 1.05, seal: [1, 3] } },
  },
  body: { K: 1.5, soft: .4, damp: 2.6, cog: 3.6, lag: .17, wave: .22, behind: 1.5 },
  pull: { time: 1.15, force: 3.4, back: .8, gain: .11, stance: [.2, .8, .35], wrong: 1.05, idle: .45, own: .72, rush: 1.22 },
  brace: { time: 1.7, cost: .4, regen: .062, force: .32, damp: 2.4, weak: .6 },
  // 大波：first・every … 次の波までの秒、warn … 予告から真ん中に届くまでの秒、speed … 進む速さ、push … 体を押す力、width … 押す長さ（秒）
  surge: { first: [12, 18], every: [13, 20], warn: 2.8, speed: 3.2, push: 4.6, width: .42, at: 1.72, after: 1.7 },
  // あざらし：need … パワーが満タンになる連続正解の数、time … 来てから帰るまでの秒、come … 台に着くまでの秒、beat … よじ登る間かく、lean・jolt … 相手を前へ傾ける力（ずっと・登るたび）
  seal: { need: 3, time: 6.4, come: .9, beat: 1.15, lean: .8, jolt: 2.2 },
  combo: { step: .1, max: 4 },
  danger: 1, fallAfter: 1.35, over: 1.7,
};

export const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
// 出題の山：20首を切り、まちがえた歌は少しあとにもう一度入れる
export function makeDeck(set) {
  let q = shuffle(set), last = 0;
  return { next() { if (!q.length) { q = shuffle(set); if (q[0] === last) q.push(q.shift()); } return (last = q.shift()); }, again(n) { q = q.filter(x => x !== n); q.splice(Math.min(CONFIG.againAfter - 1, q.length), 0, n); }, peek: () => q[0] };
}
export const choicesFor = (n, set) => shuffle([n, ...shuffle(set.filter(x => x !== n)).slice(0, CONFIG.choices - 1)]);

const fighter = () => ({ x: 0, v: 0, g: 0, input: 0, brace: 0, stam: 1, heaves: [], over: 0, fell: 0, load: 0, hist: [], think: 0, want: 0 });
export function newMatch(diff) { return { D: CONFIG.difficulty[diff], f: [fighter(), fighter()], d: 0, t: 0, left: CONFIG.time, tension: .35, done: null, live: false, power: [0, 0], seal: [null, null], sealWait: 9, surge: null, nextSurge: lerp(...CONFIG.surge.first, Math.random()), combo: 0, idle: 0, best: 0, wave: Math.random() * 9 }; }

/* オンライン対戦：2人とも同じ条件。相手の体は、届いた傾きに合わせて動かす（remote）。大波を決めるのは先に入った人だけ（guest は決めない） */
export function netMatch(limit, guest) { const M = newMatch('normal'); M.D = { limit, mine: 1, bot: { ...M.D.bot, mine: 1, pull: 1 } }; M.remote = true; M.guest = guest; return M; }
export function takeOver(M) { M.remote = M.guest = false; M.D = { ...M.D, bot: { ...CONFIG.difficulty.normal.bot } }; M.nextSurge = Math.max(M.nextSurge, 5); M.f[1].fix = 0; }   // 相手がいなくなったら、コンピューターが代わる
export function setRemote(M, x, v, input, br, stam) { const f = M.f[1]; f.fix = x - f.x; f.v = v; f.input = input; f.brace = br; f.stam = stam; }

/* 正解の引く力：速いほど（fast 0〜1）・続けるほど強い。0.75〜1.8 くらい */
export const fastOf = (t, lim) => clamp(1 - (t - .8) / (lim - 1.6), 0, 1);
export const powerOf = (fast, combo) => (.72 + .56 * fast) * (1 + CONFIG.combo.step * Math.min(CONFIG.combo.max, Math.max(0, combo - 1)));
// 相手の引く力。答えない問題（時間切れ）が続くほど（M.idle）強くなる。あぶない相手（あなた）には初級ほど手をゆるめ、押されているときは強く引く
export function botPower(M, wrong) {
  const me = M.f[0], b = M.D.bot, risk = Math.abs(me.x) > .75 ? lerp(.7, 1, (b.ok - .4) / .33) : 1;
  return (wrong ? CONFIG.pull.wrong : CONFIG.pull.own) * b.pull * risk * (wrong ? 1 + CONFIG.pull.idle * clamp(M.idle - 1, 0, 5) : 1) * (M.d > .45 ? 1.15 : 1) * (.92 + Math.random() * .16);
}
// 1問について、相手が正解するか・何秒で答えるか
export const botPlan = D => ({ ok: Math.random() < D.bot.ok, t: lerp(D.bot.t[0], D.bot.t[1], Math.random()) });

// 姿勢がくずれているほど、引く力が弱くなる（1 → stance[2]）
export const stanceOf = x => { const [a, b, m] = CONFIG.pull.stance; return lerp(1, m, clamp((Math.abs(x) - a) / (b - a), 0, 1)); };
export function heave(M, who, p) {
  const A = M.f[who], q = p * stanceOf(A.x) * (M.left < CONFIG.last ? CONFIG.pull.rush : 1) * (A.brace > 0 ? CONFIG.brace.weak : 1);
  return heaveRaw(M, who, q);
}
export function heaveRaw(M, who, q) {   // q … 姿勢などを計算し終えた力
  const A = M.f[who], B = M.f[1 - who];
  A.heaves.push({ t: 0, p: -q * CONFIG.pull.back }); B.heaves.push({ t: 0, p: q }); M.gain = (M.gain || 0) + (who ? -1 : 1) * q * CONFIG.pull.gain; return q;
}
export function brace(M, who) { const f = M.f[who]; if (f.brace > 0 || f.stam < CONFIG.brace.cost - 1e-6 || f.fell) return false; f.stam -= CONFIG.brace.cost; f.brace = CONFIG.brace.time; return true; }

/* 大波：M.surge = { t 真ん中に届くまで（負）・過ぎてから（正）の秒, dir 進む向き（1 左から右・-1 右から左） }。向かい合っているので、1人は前へ、もう1人はうしろへ押される */
export const surgeHit = (dir, i) => (i ? 1 : -1) * dir * CONFIG.surge.at / CONFIG.surge.speed;   // その人に当たる時刻
export const surgeWay = (dir, i) => (i ? -dir : dir);   // 押される向き（1 前・-1 うしろ）
function stepSurge(M, dt) {
  const S = CONFIG.surge; if (M.surge) { M.surge.t += dt; if (M.surge.t > S.after) { M.surge = null; M.nextSurge = lerp(...S.every, Math.random()); } return; }
  if (M.guest) return; M.nextSurge -= dt; if (M.nextSurge <= 0 && M.left > S.warn + 2.5) M.surge = { t: -S.warn, dir: Math.random() < .5 ? 1 : -1, ready: false };
}
const surgeForce = (M, i) => { const s = M.surge; return s ? CONFIG.surge.push * surgeWay(s.dir, i) * Math.exp(-(((s.t - surgeHit(s.dir, i)) / CONFIG.surge.width) ** 2)) : 0; };
/* あざらし：続けて正解するとパワーがたまり、満タンで呼べる（自分も相手も同じ）。途中でまちがえると0にもどる。満タンになったら使うまで残る。
   power・seal は [あなた, 相手]。seal[who] は who が呼んだあざらしで、もう1人の浮き台によじ登る */
export function addPower(M, who, ok) { const n = CONFIG.seal.need; if (M.power[who] >= n) return false; M.power[who] = ok ? M.power[who] + 1 : 0; return M.power[who] >= n; }
export function callSeal(M, who) { if (M.seal[who] || M.power[who] < CONFIG.seal.need || M.f[1 - who].fell) return false; M.power[who] = 0; M.seal[who] = { t: 0 }; return true; }
// よじ登りぐあい（0〜1）。t は来てからの秒
export const sealClimb = t => { const S = CONFIG.seal; return t < S.come || t > S.time ? 0 : Math.sin(Math.PI * (((t - S.come) / S.beat) % 1)) ** 2; };
const sealForce = (M, i) => { const s = M.seal[1 - i]; return s && s.t > CONFIG.seal.come ? CONFIG.seal.lean + CONFIG.seal.jolt * sealClimb(s.t) : 0; };
// 相手は、満タンになってから少し待って呼ぶ（強いほど早い）
function botSeal(M, dt) { if (M.power[1] < CONFIG.seal.need || M.seal[1]) { M.sealWait = lerp(...M.D.bot.seal, Math.random()); return; } M.sealWait -= dt; if (M.sealWait <= 0 && M.left > 2) callSeal(M, 1); }
function stepBody(M, i, dt) {
  const f = M.f[i], B = CONFIG.body, adv = i ? -M.d : M.d, br = f.brace > 0, x = f.x, mul = (br ? CONFIG.brace.force : 1) * (i ? M.D.bot.mine : M.D.mine);
  f.g += (clamp(f.input, -1, 1) - f.g) * (1 - Math.exp(-dt / B.lag));
  let F = 0; f.heaves = f.heaves.filter(h => { h.t += dt; if (h.t >= CONFIG.pull.time) return false; F += h.p * (h.p < 0 ? clamp(1 + x / .9, 0, 1) : 1) * Math.sin(Math.PI * h.t / CONFIG.pull.time) * CONFIG.pull.force; return true; });   // 自分の反動は、うしろへ傾くほど弱まる（正解しただけでは落ちない）
  f.load = F * mul;
  const w = B.wave * (Math.sin(M.t * 1.7 + M.wave + i * 2.1) + .6 * Math.sin(M.t * 2.9 + i)), bias = Math.max(0, -adv) * B.behind;
  const a = -B.K * x + B.K * B.soft * x ** 3 + B.cog * f.g + (F + bias + w + surgeForce(M, i) + sealForce(M, i)) * mul - B.damp * (br ? CONFIG.brace.damp : 1) * f.v;
  f.v += a * dt; f.x += f.v * dt; if (f.fix) { const k = f.fix * Math.min(1, dt * 9); f.x += k; f.fix -= k; } f.brace = Math.max(0, f.brace - dt); if (!br) f.stam = Math.min(1, f.stam + CONFIG.brace.regen * dt);
  const r = Math.abs(f.x); f.over = r > CONFIG.danger ? f.over + dt * (1 + (r - 1) * 2.5) : Math.max(0, f.over - dt * 1.5);
  if (M.remote && i) { f.x = clamp(f.x, -1.6, 1.6); return; }   // 相手が落ちたかどうかは、相手の画面が決める
  if (f.over >= CONFIG.fallAfter || r >= CONFIG.over) f.fell = Math.sign(f.x);
}
// 相手の体の動かし方：少し前の傾きを見て、これから倒れるほうと反対へ重心を移す
export function stepBot(M, dt, i = 1, b = M.D.bot) {
  const f = M.f[i]; f.hist.push([M.t, f.x, f.v]); while (f.hist.length > 2 && f.hist[1][0] < M.t - b.react) f.hist.shift();
  if (M.surge && !M.surge.ready && M.surge.t > surgeHit(M.surge.dir, i) - .7) { M.surge.ready = true; if (Math.random() < b.brace) brace(M, i); }   // 大波にそなえる
  f.think -= dt; if (f.think > 0) return; f.think = .09 + Math.random() * .08;
  const [, x, v] = f.hist[0], u = x + v * .5 + (Math.random() - .5) * 2 * b.err; f.input = Math.abs(u) < .13 ? 0 : -Math.sign(u) * clamp(Math.abs(u) * 2.2, .35, 1) * b.hold;
  if (Math.abs(u) > .85 && f.brace <= 0 && Math.random() < b.brace * .5) brace(M, i);
}
/* 1/60 秒ずつ進める。返り値：落ちた人（0・1）、時間切れ 'time'、なければ null */
export function step(M, dt, bot = true) {
  M.t += dt; bot = bot && !M.remote; if (bot && !M.f[1].fell) stepBot(M, dt);
  if (M.gain) { const g = M.gain * Math.min(1, dt * 2.6); M.d = clamp(M.d + g, -1, 1); M.gain -= g; if (Math.abs(M.gain) < 1e-4) M.gain = 0; }
  if (M.live) { M.d -= M.d * .022 * dt; M.left = Math.max(0, M.left - dt); stepSurge(M, dt); if (bot) botSeal(M, dt); [0, 1].forEach(w => { const s = M.seal[w]; if (s && (s.t += dt) > CONFIG.seal.time) M.seal[w] = null; }); }
  [0, 1].forEach(i => stepBody(M, i, dt)); const pull = Math.abs(M.f[0].load) + Math.abs(M.f[1].load); M.tension += (clamp(.32 + pull * .17 + Math.abs(M.d) * .14, 0, 1) - M.tension) * Math.min(1, dt * 8);
  if (!M.live) return null; const a = M.f[0].fell, b = M.f[1].fell; if (a || b) return a && b ? (Math.abs(M.f[0].x) > Math.abs(M.f[1].x) ? 0 : 1) : a ? 0 : 1;
  return M.left <= 0 ? 'time' : null;
}
export const verdict = M => (M.d > .05 ? 'win' : M.d < -.05 ? 'lose' : 'draw');   // 時間切れ：綱の目印で決める
export const levelOf = x => { const r = Math.abs(x); return r < .5 ? 0 : r < .82 ? 1 : 2; };   // 0 緑・1 黄・2 赤
