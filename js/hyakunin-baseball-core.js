/* 百人一首野球（hyakunin-baseball.html）のルールと試合の進み方。画面・音・3D は js/hyakunin-baseball.js。
   ここは DOM を使わないので、node でもそのまま読み込んでテストできる（歌のデータは js/hyakunin.json を画面側で読む）。

   ルール
   - 1打席に1球。キャッチャーのサインで上の句が出る → ピッチャーが下の句を答える（かかった時間を計る）→ ボールを投げる。
   - ボールが飛んでくる間に、バッターに1問（ピッチャーとは別の歌。同じ歌だとピッチャーが答えている間にバッターが考えられて有利になる）。
   - ピッチャーが答えにかかった時間の limitScale 倍（2倍）が、バッターの答える時間になる（速いピッチャーほど、バッターは苦しい）。
     ただし短すぎると読めないので minLimit 秒より短くはせず、maxLimit 秒より長くもしない。ピッチャーが不正解なら wrongLimit 秒。
   - バッターが正解したとき、答えた速さで結果が決まる：時間の 1/5 以内＝ホームラン級、1/3 以内＝ヒット、それより遅い＝ゴロ（守備がとって1塁へ投げてアウト）。
     ホームラン級の当たりは「ホームランチャレンジ」：ボールが飛んでいる間（難易度の hrFlight 秒：初級6・中級4・上級3）に homerunQuestions 問（3問）。
     全問正解でホームラン、1問でもまちがえる・時間切れならフェンス直撃のヒット、1問も正解できなければ外野フライでアウト（'flyout'）。
     不正解・時間切れ＝三振。ヒットはランナーがみんな1つ進む。ゴロはランナーは進まない。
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
  limitScale: 2,               // バッターの時間＝ピッチャーが答えにかかった時間 × これ
  minLimit: 3,                 // バッターの時間の下限（ピッチャーがどんなに速く答えても、この秒数はある）
  maxLimit: 12,                // バッターの時間の上限（ゆっくり正解しても、まちがいより長くはならない）
  wrongLimit: 12,              // ピッチャーが不正解のとき（投げ遅れも）
  pitcherMax: 10,              // あなたがピッチャーのとき、この秒数を過ぎたら不正解（投げ遅れ）
  // 難易度。batterScale … あなたがバッターのときの答える時間の倍率（初級は長め・上級は短め）
  // cpuPitcher / cpuBatter … CPU の答え方。acc＝正解する確率、min〜max＝答えるまでの秒数（この間で一様にばらつく）
  // hrFlight … ホームランチャレンジでボールが飛んでいる秒数（3問の持ち時間）。cpuHomerun … CPU がホームランチャレンジに成功する確率
  difficulty: {
    easy:   { label: '初級', hrFlight: 6, cpuHomerun: 0.3, batterScale: 1.3,  cpuPitcher: { acc: 0.6,  min: 2.5,  max: 6.0 }, cpuBatter: { acc: 0.65, min: 1.5,  max: 5.0 } },
    normal: { label: '中級', hrFlight: 4, cpuHomerun: 0.4, batterScale: 1,    cpuPitcher: { acc: 0.7,  min: 1.6,  max: 4.5 }, cpuBatter: { acc: 0.75, min: 1.0,  max: 3.2 } },
    hard:   { label: '上級', hrFlight: 3, cpuHomerun: 0.5, batterScale: 0.85, cpuPitcher: { acc: 0.84, min: 1.25, max: 3.6 }, cpuBatter: { acc: 0.87, min: 0.65, max: 2.6 } },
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

/* 塁とアウトの更新（bases は [1塁, 2塁, 3塁] に走者がいるか）。ヒットは全員が1つ進む（3塁の走者は生還）。三振・ゴロ・フライ（flyout）は1アウト（ランナーはそのまま） */
export function advance(bases, result) {
  if (result === 'homerun') return { bases: [false, false, false], runs: 1 + bases.filter(Boolean).length, outs: 0 };
  if (result === 'hit') return { bases: [true, bases[0], bases[1]], runs: bases[2] ? 1 : 0, outs: 0 };
  return { bases: bases.slice(), runs: 0, outs: 1 };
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
