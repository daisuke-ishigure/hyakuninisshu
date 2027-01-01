/* 百人一首野球（karuta-baseball.html）のルールと試合の進み方。画面・音・3D は js/hyakunin-baseball.js。
   ここは DOM を使わないので、node でもそのまま読み込んでテストできる（歌のデータは js/hyakunin.json を画面側で読む）。

   ルール
   - 1打席に1球。キャッチャーのサインで上の句が出る → ピッチャーが下の句を答える（かかった時間を計る）→ ボールを投げる。
   - ボールが飛んでくる間に、バッターに1問（ピッチャーとは別の歌。同じ歌だとピッチャーが答えている間にバッターが考えられて有利になる）。
   - ピッチャーが答えにかかった時間の limitScale 倍（2倍）が、バッターの答える時間になる（速いピッチャーほど、バッターは苦しい）。
     ただし短すぎると読めないので minLimit 秒より短くはせず、maxLimit 秒より長くもしない。ピッチャーが不正解なら wrongLimit 秒。
   - バッターが正解したとき、答えた速さで結果が決まる：時間の 1/5 以内＝ホームラン級、1/3 以内＝ヒット、それより遅い＝ゴロ（守備がとって1塁へ投げてアウト）。
     ホームラン級の当たりは「ホームランチャレンジ」：ボールが飛んでいる間（難易度の hrFlight 秒：やさしい6・ふつう4・むずかしい3）に homerunQuestions 問（3問）。
     全問正解でホームラン、1問でもまちがえる・時間切れならフェンス直撃のヒット、1問も正解できなければ外野フライでアウト（'flyout'）。
     不正解・時間切れ＝三振。ヒットはランナーがみんな1つ進む。ゴロはランナーは進まない。
   - 投げる前・打つ前に作戦を選ぶ：投手は球種（PITCHES）、打者は打ち方（SWINGS）。どちらも相手の作戦を知らないまま選ぶ。
     相性（MATCH）・ピッチャーの速さ（キレ）・慣れ・集中力が、上の 1/5・1/3 にあたる「帯」の幅（tactics）と、打ち損じる確率（miss）を変える。
     帯のどこで答えたかで結果が決まるので、速さが土台で、作戦はその上の補正。
   - 打者は答えずに見送れる（時間切れも見送りと同じ）。ストライクゾーンを外れた球（out。フォークに多い）と、コントロールミス（wild）はボール、入っていればストライク。3ボールでフォアボール。
   - 3アウトで攻守交代。正解し続けると終わらなくなるので、打者一巡（9人）したら3アウトでなくても攻守交代。
   - 2回裏までで勝敗を決める。最終回の裏に後攻が勝ち越したらそこで終わり（サヨナラ）、最終回の表を終えて後攻がリードしていれば裏はしない。
     同点なら引き分け（延長なし）。
   数値はこのファイルの CONFIG を変えれば調整できる。 */

export const CONFIG = {
  innings: 1,                  // 1回裏まで（3ストライク制で長くなるので1回）
  extraInnings: 1,             // 同点なら延長（この回数まで。それでも同点なら引き分け）
  homerunWithin: 1 / 5,        // バッターの時間のうち、この割合以内に正解でホームラン
  hitWithin: 1 / 3,            // この割合以内に正解でヒット（それより遅い正解はゴロ）
  outsPerHalf: 3,
  strikesPerOut: 3,            // 3ストライクで三振（まちがい・時間切れが1ストライク。3つ目までは同じバッターにもう1球）
  maxBattersPerHalf: 9,        // 打者一巡でチェンジ（ホームランが続いて回が終わらないのを防ぐ）
  choices: 3,                  // 選択肢の数（正解1＋ほかの歌2）
  homerunQuestions: 3,         // ホームランチャレンジの問題数
  setSize: 20,                 // 出題する歌の数。スタート画面で先に見て覚えられる（かるたボウリングの15首と同じ考え）。まちがいの札もこの中から
  battingOrder: 9,
  ballsPerWalk: 3,             // 3ボールでフォアボール
  minPitch: 2.5,               // 球種・集中力で短くなったときの、バッターの時間の下限
  famMax: 3,                   // 慣れの上限（同じ球種を続けると1ずつ上がり、別の球種を投げると0にもどる）
  focusGain: [16, 20, 25, 30], // 集中力：連続正解1・2・3・4回目以降で増える量（100で満タン）
  focusUses: 2,                // 集中力を使える回数（1試合）
  limitScale: 2,               // バッターの時間＝ピッチャーが答えにかかった時間 × これ
  minLimit: 3,                 // バッターの時間の下限（ピッチャーがどんなに速く答えても、この秒数はある）
  maxLimit: 12,                // バッターの時間の上限（ゆっくり正解しても、まちがいより長くはならない）
  wrongLimit: 12,              // ピッチャーが不正解のとき（投げ遅れも）
  pitcherMax: 10,              // あなたがピッチャーのとき、この秒数を過ぎたら不正解（投げ遅れ）
  // 難易度。batterScale … あなたがバッターのときの答える時間の倍率（やさしいは長め・むずかしいは短め）
  // cpuPitcher / cpuBatter … CPU の答え方。acc＝正解する確率、min〜max＝答えるまでの秒数（この間で一様にばらつく）
  // read … CPU が相手の作戦のくせを読む強さ
  // hrFlight … ホームランチャレンジでボールが飛んでいる秒数（3問の持ち時間）。cpuHomerun … CPU がホームランチャレンジに成功する確率
  difficulty: {
    easy:   { label: 'やさしい', hrFlight: 6, cpuHomerun: 0.3, read: 0.3, batterScale: 1.3,  cpuPitcher: { acc: 0.6,  min: 2.5,  max: 6.0 }, cpuBatter: { acc: 0.65, min: 1.5,  max: 5.0 } },
    normal: { label: 'ふつう', hrFlight: 4, cpuHomerun: 0.4, read: 0.6, batterScale: 1,    cpuPitcher: { acc: 0.7,  min: 1.6,  max: 4.5 }, cpuBatter: { acc: 0.75, min: 1.0,  max: 3.2 } },
    hard:   { label: 'むずかしい', hrFlight: 3, cpuHomerun: 0.5, read: 1, batterScale: 0.85, cpuPitcher: { acc: 0.84, min: 1.25, max: 3.6 }, cpuBatter: { acc: 0.87, min: 0.65, max: 2.6 } },
  },
};

export const shuffle = (a, rng = Math.random) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

const round1 = x => Math.round(x * 10) / 10;

/* ピッチャーの回答 → バッターの時間（秒）＝ピッチャーが答えにかかった時間（下限 minLimit）。不正解なら wrongLimit。
   scale は難易度の倍率（あなたがバッターのときだけ掛ける） */
export function batterLimit(pitchTime, correct, scale = 1, cfg = CONFIG) {
  const base = correct ? Math.min(cfg.maxLimit, Math.max(cfg.minLimit, pitchTime * cfg.limitScale)) : cfg.wrongLimit;
  return round1(base * scale);
}

/* バッターの答え → 打撃結果。time は答えた秒（時間切れは null）、limit はバッターの時間 */
export function atBatResult(correct, time, limit, cfg = CONFIG) {
  if (!correct || time == null || time > limit) return 'strikeout';
  if (time <= limit * cfg.homerunWithin) return 'homerun';
  if (time <= limit * cfg.hitWithin) return 'hit';
  return 'groundout';
}

/* 塁とアウトの更新（bases は [1塁, 2塁, 3塁] に走者がいるか）。ヒットは全員が1つ進む（3塁の走者は生還）。三振・ゴロ・フライ（flyout）・バント失敗（buntout）は1アウト（ランナーはそのまま） */
export function advance(bases, result) {
  if (result === 'homerun') return { bases: [false, false, false], runs: 1 + bases.filter(Boolean).length, outs: 0 };
  if (result === 'hit') return { bases: [true, bases[0], bases[1]], runs: bases[2] ? 1 : 0, outs: 0 };
  if (result === 'double') return { bases: [false, true, bases[0]], runs: (bases[1] ? 1 : 0) + (bases[2] ? 1 : 0), outs: 0 };   // 2塁打：全員が2つ進む
  if (result === 'bunt') return { bases: [false, bases[0], bases[1]], runs: bases[2] ? 1 : 0, outs: 1 };                          // 送りバント・スクイズ：打者はアウト、走者が1つ進む
  if (result === 'walk') {   // フォアボール：押し出される走者だけ進む
    const [a, b, c] = bases;
    return { bases: [true, a || b, (a && b) || c], runs: a && b && c ? 1 : 0, outs: 0 };
  }
  return { bases: bases.slice(), runs: 0, outs: 1 };
}

/* ── 投手と打者の駆け引き ── */
/* 球種。kmh … 球速の表示に足す分、time … バッターの時間にかける倍率（小さいほど速い球）、wild … コントロールミスのしやすさ、out … 見送ったときボールになる割合 */
export const PITCHES = {
  straight: { kmh: 0, time: 0.85, wild: 0.03, out: 0.12 },
  curve:    { kmh: -38, time: 1.12, wild: 0.07, out: 0.22 },
  slider:   { kmh: -16, time: 1,    wild: 0.09, out: 0.26 },
  fork:     { kmh: -14, time: 1,    wild: 0.17, out: 0.6 },
};
/* 打ち方。hr・hit・weak … バッターの時間のうち、どの割合までに答えれば「ホームラン級・ヒット・弱い当たり」になるか。miss … 打ち損じる確率。
   power：ヒットは2塁打、weak より遅いと振り遅れ（ストライク）。contact：ふつうのヒット。
   bunt：hit まではセーフティバント（打者もセーフ）、weak までは送りバント、それより遅いと失敗（アウト） */
export const SWINGS = {
  power:   { hr: 0.17, hit: 0.27, weak: 0.6,  miss: 0.24 },
  contact: { hr: 0.08, hit: 0.39, weak: 1,    miss: 0.04 },
  bunt:    { hr: 0,    hit: 0.2,  weak: 0.75, miss: 0.04 },
};
/* 相性。k … 帯の幅の倍率（1より大きいと打者が有利）、miss … 打ち損じる確率に足す分 */
export const MATCH = {
  straight: { power: { k: 1.2,  miss: 0.06 }, contact: { k: 1,    miss: 0 },    bunt: { k: 0.78, miss: 0.08 } },
  curve:    { power: { k: 0.78, miss: 0.1 },  contact: { k: 0.8,  miss: 0.08 }, bunt: { k: 1,    miss: 0 } },
  slider:   { power: { k: 0.8,  miss: 0.2 },  contact: { k: 0.88, miss: 0.16 }, bunt: { k: 1.05, miss: 0 } },
  fork:     { power: { k: 0.74, miss: 0.2 },  contact: { k: 0.82, miss: 0.12 }, bunt: { k: 0.75, miss: 0.12 } },
};
// 画面に出す有利・不利（打者から見て）：1＝有利・0＝互角・-1＝不利
export const edgeOf = (pitch, swing) => { const k = MATCH[pitch][swing].k; return k >= 1.04 ? 1 : k <= 0.83 ? -1 : 0; };

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/* ピッチャーのキレ 0〜1：1.5秒以内の正解で1、6秒で0。まちがいは0 */
export const sharpness = (time, correct) => (correct ? clamp((6 - time) / 4.5, 0, 1) : 0);
/* ピッチャーの時間の棒の区切り（秒）：最高の球・よい球・甘い球・危ない球。1.5秒と6秒は、キレとバッターの時間が変わらなくなる境目 */
export const PITCH_GRADES = [1.5, 3, 6, CONFIG.pitcherMax];
/* 当たりの段：3＝ホームラン級・2＝2塁打（power）／ヒット・1＝ゴロ（弱い当たり）・0＝振り遅れ。r … 答えるまでの割合（0〜1） */
export const levelOf = (z, r) => (r <= z.hr ? 3 : r <= z.hit ? 2 : r <= z.weak ? 1 : 0);
/* 打ち損じる確率：r が小さいほど起きにくい。ヒットの帯（contact・bunt の2段目）では起きない（速く正解したのにアウトやストライクにしないため） */
export const missChance = (z, r) => (levelOf(z, r) === 2 && z.swing !== 'power' ? 0 : z.miss * (0.5 + r));
/* 球種を加えたバッターの時間。focus … ピッチャーが集中力を使った */
export function pitchLimit(base, pitch, focus = false, cfg = CONFIG) {
  return round1(Math.max(cfg.minPitch, base * PITCHES[pitch].time * (focus ? 0.85 : 1)));
}
/* コントロールミスになる確率 */
export function wildChance(pitch, time, correct, focus = false) {
  if (focus) return 0;
  return PITCHES[pitch].wild * (1.4 - sharpness(time, correct)) + (correct ? 0 : 0.08);
}
/* ストライクゾーンを外れる確率（見送ればボール）。速く正解した投手ほど外れにくい。フォークは、もともと低めに外して振らせる球なので変わらない */
export function outChance(pitch, time, correct, focus = false) {
  const o = PITCHES[pitch].out;
  return focus ? o * 0.5 : pitch === 'fork' ? o : o * (1.4 - 0.8 * sharpness(time, correct));
}
/* この1球の帯と打ち損じの確率。fam … 慣れ（0〜famMax）、pitFocus / batFocus … 集中力を使ったか */
export function tactics({ pitch, swing, sharp = 0.5, fam = 0, wild = false, out = false, pitFocus = false, batFocus = false }) {
  const S = SWINGS[swing], m = MATCH[pitch][swing], cut = (0.55 + 0.6 * sharp) * (pitFocus ? 1.35 : 1);
  let k = m.k < 1 ? 1 - (1 - m.k) * cut : m.k, miss = S.miss + m.miss * cut;
  if (pitFocus) { k *= 0.88; miss += 0.06; }
  if (wild) { k = Math.max(k, 1) * 1.2; miss = 0; }
  k *= 1 + 0.07 * fam; miss -= 0.04 * fam;
  if (batFocus) { k = Math.max(k, 0.9) * 1.3; miss *= 0.3; }
  const hr = Math.min(0.5, S.hr * k), hit = Math.min(0.75, Math.max(hr, S.hit * k));
  return { pitch, swing, wild, out: out || wild, hr, hit, weak: S.weak >= 1 ? 1 : clamp(S.weak * k, hit, 0.92), miss: clamp(miss, 0, 0.45) };
}
/* 送りバントに意味があるか：ランナーがいて、2アウトではない */
export const canSacrifice = (bases, outs, cfg = CONFIG) => bases.some(Boolean) && outs < cfg.outsPerHalf - 1;
/* 1球の結果。res … 'homerun'（チャレンジへ）・'double'・'hit'・'groundout'・'bunt'・'buntout'・'strike'・'ball'
   why … 'wrong'・'timeup'（答えのまちがい・時間切れ）、'take'（見送り）、'late'（振り遅れ）、'whiff'（打ち損じて空振り）、'mishit'（打ち損じて1段下がった）、'' */
export function resolvePitch(z, { correct, time, limit, bases, outs, take = false }, rng = Math.random) {
  const inTime = time != null && time <= limit;
  if (take || !inTime) return { res: z.out ? 'ball' : 'strike', why: take ? 'take' : 'timeup' };
  if (!correct) return { res: z.wild ? 'ball' : 'strike', why: 'wrong' };
  const r = time / limit;
  const lv = levelOf(z, r);
  if (lv === 0) return z.swing === 'bunt' ? { res: 'buntout', why: 'late' } : { res: 'strike', why: 'late' };
  const hit = z.swing === 'power' ? 'double' : 'hit';
  if (rng() < missChance(z, r)) {   // 打ち損じ：ホームラン級・2塁打は1段下がる（必ず塁に出られる）。ゴロの帯では空振り
    if (lv === 1) return { res: 'strike', why: 'whiff' };
    return { res: lv === 3 ? hit : 'hit', why: 'mishit' };
  }
  if (z.swing === 'bunt') return { res: lv >= 2 ? 'hit' : canSacrifice(bases, outs) ? 'bunt' : 'buntout', why: '' };
  return { res: lv === 3 ? 'homerun' : lv === 2 ? hit : 'groundout', why: '' };
}

/* 慣れ：同じ球種を続けた回数 − 1（最初の1球は0）。別の球種を投げると0にもどる。p は { last, run } */
export function usePitch(p, pitch, cfg = CONFIG) {
  if (p.last === pitch) p.run++; else { p.last = pitch; p.run = 0; }
  return Math.min(cfg.famMax, p.run);
}

/* 集中力ゲージ */
export const newFocus = () => ({ v: 0, streak: 0, uses: CONFIG.focusUses, armed: false });
export function addFocus(f, correct, cfg = CONFIG) {
  if (!correct) { f.streak = 0; return 0; }
  f.streak++;
  if (!f.uses) return 0;
  const add = cfg.focusGain[Math.min(f.streak, cfg.focusGain.length) - 1], v = Math.min(100, f.v + add), d = v - f.v;
  f.v = v; return d;
}
export const focusReady = f => f.v >= 100 && f.uses > 0 && !f.armed;
export function fireFocus(f) { if (!focusReady(f)) return false; f.v = 0; f.uses--; f.armed = true; return true; }

/* CPU の作戦。相手（あなた）のこれまでの選び方 hist（新しいものが後ろ）の、最近6回の割合を見て少しだけ寄せる。read … 難易度ごとの読みの強さ */
const share = (hist, key) => { const h = hist.slice(-6); return h.length ? h.filter(x => x === key).length / Math.max(4, h.length) : 0; };
function pickWeighted(w, rng) {
  const e = Object.entries(w).map(([k, v]) => [k, Math.max(0.02, v)]), sum = e.reduce((a, [, v]) => a + v, 0);
  let x = rng() * sum;
  for (const [k, v] of e) { x -= v; if (x <= 0) return k; }
  return e[e.length - 1][0];
}
export function cpuChoosePitch({ hist = [], prev = {}, strikes = 0, balls = 0, bases = [], outs = 0, read = 0.6 }, rng = Math.random) {
  const pw = share(hist, 'power') * read, ct = share(hist, 'contact') * read, bt = share(hist, 'bunt') * read;
  const w = { straight: 1.1, curve: 1, slider: 1, fork: 0.8 };
  w.straight += -0.9 * pw + 0.5 * ct + 1.4 * bt;
  w.curve += 0.5 * pw + 0.5 * ct - 0.6 * bt;
  w.slider += 0.9 * pw + 0.4 * ct - 0.6 * bt;
  w.fork += 0.8 * pw + 0.3 * ct + 0.8 * bt;
  if (strikes === 2) w.fork += 0.7 * read;                                           // 追いこんだら落ちる球
  if (balls >= 2) { w.straight += 0.6 * read; w.fork *= 0.5; }                       // ボールが多いときは、入りやすい球
  if (bases[2] && outs < 2) w.straight += 0.4 * read;                                // スクイズの警戒
  if (prev.last) w[prev.last] *= [0.75, 0.4, 0.2, 0.1][Math.min(3, prev.run)];       // 同じ球を続けすぎない
  return pickWeighted(w, rng);
}
/* CPU の打者が見送るか。外れるかどうかは知らずに、球種とカウントだけで決める */
export function cpuTakes({ pitch, wild = false, strikes = 0, balls = 0, read = 0.6 }, rng = Math.random) {
  let p = pitch === 'fork' ? 0.2 + 0.2 * read : wild ? 0.2 : 0.08;
  if (balls >= CONFIG.ballsPerWalk - 1) p += 0.15;   // あと1つでフォアボール
  if (strikes === CONFIG.strikesPerOut - 1) p *= 0.5; // 追いこまれたら振る
  return rng() < p;
}
export function cpuChooseSwing({ hist = [], strikes = 0, bases = [], outs = 0, diff = 0, read = 0.6 }, rng = Math.random) {
  const st = share(hist, 'straight') * read, br = (share(hist, 'curve') + share(hist, 'slider') + share(hist, 'fork')) * read;
  const w = { power: 1, contact: 1.1, bunt: 0.08 };
  w.power += 1.3 * st - 0.4 * br; w.contact += 0.5 * br;
  if (strikes === 2) { w.power *= 0.7; w.contact += 0.4 * read; }                    // 追いこまれたら当てにいく
  if (diff < -1) w.power += 0.3;                                                     // 負けているときは長打ねらい（diff … 自分の点 − 相手の点）
  if (canSacrifice(bases, outs)) w.bunt = (bases[2] ? 0.55 : bases[1] ? 0.3 : 0.4) * (diff >= -1 ? 1 : 0.4) * (strikes === 2 ? 0.3 : 1);
  return pickWeighted(w, rng);
}

/* 試合の状態。half 0＝表（先攻の攻撃）・1＝裏（後攻の攻撃）。score・line は [先攻, 後攻] */
export function newGame({ innings = CONFIG.innings, playerFirst = true } = {}) {
  const g = {
    innings, playerFirst, inning: 1, half: 0, outs: 0, bases: [false, false, false],
    score: [0, 0], line: [[], []], order: [0, 0], pa: 0, over: false, walkoff: false, skippedBottom: false,
  };
  g.line[0][0] = 0;
  return g;
}

export const playerBatting = g => (g.half === 0) === g.playerFirst;
export const battingTeam = g => g.half;            // 0＝先攻・1＝後攻
export const playerTeam = g => (g.playerFirst ? 0 : 1);

/* 1打席の結果を試合に反映する。戻り値：その打席で何が起きたか */
export function applyAtBat(g, result) {
  if (g.over) throw new Error('試合は終わっています');
  const t = g.half, i = g.inning - 1;
  const r = advance(g.bases, result);
  g.bases = r.bases; g.outs += r.outs;
  g.score[t] += r.runs; g.line[t][i] = (g.line[t][i] || 0) + r.runs;
  g.order[t] = (g.order[t] + 1) % CONFIG.battingOrder; g.pa++;
  const ev = { result, runs: r.runs, outs: g.outs, change: false, cycle: false, over: false, walkoff: false };
  // 最終回以降の裏で後攻が勝ち越したら、その場で試合終了（サヨナラ）
  if (t === 1 && g.inning >= g.innings && g.score[1] > g.score[0]) {
    g.over = true; g.walkoff = true; ev.over = true; ev.walkoff = true; return ev;
  }
  if (g.outs >= CONFIG.outsPerHalf || g.pa >= CONFIG.maxBattersPerHalf) {
    ev.change = true; ev.cycle = g.outs < CONFIG.outsPerHalf; endHalf(g); ev.over = g.over;
  }
  return ev;
}

/* 3アウト：攻守交代（または試合終了） */
export function endHalf(g) {
  const i = g.inning - 1;
  if (g.half === 0) {
    // 最終回の表が終わって後攻がリードしていれば、裏はしない
    if (g.inning >= g.innings && g.score[1] > g.score[0]) { g.over = true; g.skippedBottom = true; g.line[1][i] = 'X'; }
    else { g.half = 1; g.line[1][i] = g.line[1][i] || 0; }
  } else if (g.inning >= g.innings && (g.score[0] !== g.score[1] || g.inning >= g.innings + CONFIG.extraInnings)) {
    g.over = true;   // 最終回の裏が終わった（同点なら延長。延長の回も終わったら引き分け）
  } else {
    g.inning++; g.half = 0; g.line[0][g.inning - 1] = 0;
  }
  g.outs = 0; g.pa = 0; g.bases = [false, false, false];
}

/* 勝敗（あなたから見て）：'win' | 'lose' | 'draw' */
export function outcome(g) {
  const me = playerTeam(g), you = 1 - me;
  if (g.score[me] > g.score[you]) return 'win';
  if (g.score[me] < g.score[you]) return 'lose';
  return 'draw';
}

/* 出題の山：100首をよく混ぜて順に出す。使い切ったら混ぜ直す。同じ歌が続けて出ないようにする */
export function makeDeck(nums, rng = Math.random) {
  let pool = [], last = null;
  return {
    // 次に next() で出る歌をのぞく（声の先読み用。出す順は変えない）。オンライン対戦（rng が共通の乱数）では、山が空のときは null
    peek() {
      if (!pool.length) { if (rng !== Math.random) return null; pool = shuffle([...nums], rng); if (pool.length > 1 && pool[pool.length - 1] === last) [pool[0], pool[pool.length - 1]] = [pool[pool.length - 1], pool[0]]; }
      return pool[pool.length - 1];
    },
    next() {
      if (!pool.length) {
        pool = shuffle(nums.slice(), rng);
        // pop() で後ろから出すので、最後の要素が直前の歌なら先頭と入れ替える
        if (pool.length > 1 && pool[pool.length - 1] === last) [pool[0], pool[pool.length - 1]] = [pool[pool.length - 1], pool[0]];
      }
      last = pool.pop();
      return last;
    },
  };
}

/* 選択肢（CONFIG.choices 択）：正解の歌と、ほかの歌からランダムに（choices−1）首 */
export function choicesFor(n, nums, rng = Math.random, count = CONFIG.choices) {
  const others = shuffle(nums.filter(x => x !== n), rng).slice(0, count - 1);
  return shuffle([n, ...others], rng);
}

/* CPU の答え：{ correct, time }（time は答えるまでの秒数） */
export function cpuAnswer(prof, rng = Math.random) {
  return { correct: rng() < prof.acc, time: round1(prof.min + (prof.max - prof.min) * rng()) };
}

/* CPU がバッターのとき：{ correct, time（答えた秒。時間切れは null）}。時間 limit を過ぎたら時間切れ */
export function cpuBat(prof, limit, rng = Math.random) {
  const a = cpuAnswer(prof, rng), inTime = a.time <= limit;
  return { correct: a.correct && inTime, time: inTime ? a.time : null };
}

/* CPU のホームランチャレンジ：[{ correct, time（秒。時間切れは null）}…] と success。
   成功する確率は prof.cpuHomerun（難易度ごと）。成功なら3問とも flight の 18〜30% ずつで正解（合計は flight 以内）。
   失敗なら、何問目かで まちがえる か 時間切れ */
export function cpuHomerunChallenge(prof, flight, n = CONFIG.homerunQuestions, rng = Math.random) {
  const r2 = x => Math.round(x * 100) / 100, ok = () => ({ correct: true, time: r2(flight * (0.18 + 0.12 * rng())) });
  if (rng() < prof.cpuHomerun) return { success: true, answers: Array.from({ length: n }, ok) };
  const k = Math.floor(rng() * n), answers = Array.from({ length: k }, ok);
  answers.push(rng() < 0.6 ? { correct: false, time: r2(flight * (0.12 + 0.15 * rng())) } : { correct: false, time: null });
  return { success: false, answers };
}

/* 球速（km/h）の見せ方：バッターの時間が短いほど速い（3秒→165km/h、12秒→110km/h くらい） */
export function speedKmh(limit) {
  return Math.round(Math.max(90, Math.min(168, 184 - limit * 6.2)));
}
/* 球種と集中力を加えた球速の見せ方（base は球種をかける前のバッターの時間） */
export const pitchKmh = (base, pitch, focus = false) => Math.max(80, speedKmh(base) + PITCHES[pitch].kmh + (focus ? 7 : 0));
