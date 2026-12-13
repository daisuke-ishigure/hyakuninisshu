/* 百人一首 かるた ボウリング（karuta-bowling.html）のルール本体。画面（js/karuta-bowling.js）とは切り離してあり、
   Node でも動く（点の計算・ピンの数・問題の選び方を、画面なしで確かめられる）。

   1フレーム＝3問＝1投。正解の数と、正解した問題の回答時間で、倒れるピンの数が決まる（pinsFor）。
     0問 … 0本（ガター）
     1問 … 回答時間に応じて 1〜3本（速いほど多い）
     2問 … 2問の回答時間の平均に応じて 4〜6本
     3問 … 時間に関係なく 10本（ストライク）
   回答時間：選択肢が出てから答えるまで（秒）。1問に答えられるのは limit 秒まで（3問で limit×3 秒。そのあいだボールが転がる）。
   時間切れは不正解。速さの基準（fast・slow）と limit は TIME の3段階から選ぶ。
   点（scoreOf）：倒したピンの数の合計。ストライクが続いたら（ダブル以上）、2回目からのストライクごとに＋10点（DOUBLE_BONUS。本物のボウリングの、続くストライクの重みに近づけた）。
     投げるのは5回（5フレーム）で固定。全部ストライク（＝全問正解）のときは、パーフェクトボーナス＋10点（PERFECT_BONUS）。50＋10×4＋10＝100点（MAX_SCORE）。
   出題する歌は 5投×3問＝15首（QUESTIONS）。まちがいの選択肢も、同じ15首から出す（15首の札を見覚えただけでは当てられないように）。
   数を変えてバランスを調整するときは、PINS・TIME・FRAMES を変える。 */

export const FRAMES = 5;               // 投げる回数（フレーム数）。固定
export const PER_FRAME = 3;            // 1投の問題の数
export const STRIKE = 10;
export const QUESTIONS = FRAMES * PER_FRAME;   // 1ゲームで出題する歌の数（15首）
export const DOUBLE_BONUS = 10;                // ダブル以上のストライク1回ごとのおまけ
export const PERFECT_BONUS = 10;               // 全部ストライク（全問正解）のおまけ
export const MAX_SCORE = FRAMES * STRIKE + (FRAMES - 1) * DOUBLE_BONUS + PERFECT_BONUS;   // 100点
// 正解の数 → 倒れるピン。[速い, ふつう, ゆっくり] の順。0問と3問は時間に関係ない
export const PINS = { 0: [0, 0, 0], 1: [3, 2, 1], 2: [6, 5, 4], 3: [10, 10, 10] };
// 回答時間（秒）。limit … 1問に答えられる時間。fast 以内なら「速い」、slow 以内なら「ふつう」、それより遅いと「ゆっくり」
export const TIME = {
  easy: { limit: 5, fast: 2.5, slow: 3.7 },     // ゆっくり（小さい子・はじめての人）
  normal: { limit: 3, fast: 1.5, slow: 2.2 },   // ふつう（3問で9秒）
  hard: { limit: 1.5, fast: .7, slow: 1.1 },    // はやい（覚えている人）
};

// 回答時間 t（秒）の速さ：0 速い・1 ふつう・2 ゆっくり
export const speedOf = (t, std) => t <= std.fast ? 0 : t <= std.slow ? 1 : 2;

// 1投の3問 answers = [{ ok, t }] → { pins, correct, speed（正解した問題の平均の速さ。正解なしは null）, avg（平均の秒） }
export function pinsFor(answers, std) {
  const ok = answers.filter(a => a.ok), n = ok.length;
  if (!n) return { pins: PINS[0][0], correct: 0, speed: null, avg: null };
  const avg = ok.reduce((s, a) => s + a.t, 0) / n, speed = speedOf(avg, std);
  return { pins: PINS[n][n === PER_FRAME ? 0 : speed], correct: n, speed, avg };
}

/* 点。throws … 投球ごとの倒したピンの数。
   返り値：frames … フレームごとの { pins, strike, bonus（ダブル以上のおまけ。最後のフレームは全部ストライクならパーフェクトボーナスも）, score（そのフレームまでの合計） }、total … 合計、over … ゲームが終わったか、next … 次の投球（{ frame }） */
export function scoreOf(throws) {
  let total = 0;
  const frames = [];
  for (let f = 0; f < FRAMES; f++) {
    if (f >= throws.length) { frames.push({ pins: null, strike: false, score: null }); continue; }
    const pins = throws[f], strike = pins === STRIKE;
    let bonus = strike && f > 0 && throws[f - 1] === STRIKE ? DOUBLE_BONUS : 0;
    if (f === FRAMES - 1 && throws.slice(0, FRAMES).every(p => p === STRIKE)) bonus += PERFECT_BONUS;
    frames.push({ pins, strike, bonus, score: total += pins + bonus });
  }
  const over = throws.length >= FRAMES;
  return { frames, total, over, next: over ? null : { frame: throws.length + 1 } };
}

// 続けてストライク（今の投球までの連続数）。2 ダブル・3 ターキー
export function strikeRun(throws) {
  let n = 0;
  for (let i = throws.length - 1; i >= 0 && throws[i] === STRIKE; i--) n++;
  return n;
}

export function shuffle(a, rng = Math.random) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* 出題の順。最近出た歌（recent：新しい順の歌番号）は後回しにして、同じ歌が続けて出ないようにする */
export function deckOrder(nums, recent = [], rng = Math.random) {
  const r = new Set(recent);
  return [...shuffle(nums.filter(n => !r.has(n)), rng), ...shuffle(nums.filter(n => r.has(n)), rng)];
}

// 上の句の読み（旧仮名。<br> なし）と、画面に出す決まり字。
// 決まり字は上の句の先頭の文字（hyakunin.json の kimariji の長さ分）を使う（78番は kimariji が「あわぢ」、上の句が「あはぢ」なので、上の句にそろえる）
export const kamiKana = s => s.yomihuda.split('<br>').slice(0, 3).join('');
export const kimarijiOf = s => kamiKana(s).slice(0, s.kimariji.length);

/* 選択肢3つ（正解1つ＋ほかの歌から2つ）。mode … 'shimo'（下の句の取り札）・'kimariji'（決まり字）。
   決まり字は、頭の音が同じものを優先して紛らわしくする（正解の上の句の頭と一致してしまうものは除く） */
export function choicesFor(song, all, mode, rng = Math.random) {
  const others = shuffle(all.filter(s => s.number !== song.number), rng);
  let wrong;
  if (mode === 'kimariji') {
    const kami = kamiKana(song), k = kimarijiOf(song);
    const ok = others.filter(s => !kami.startsWith(kimarijiOf(s)) && kimarijiOf(s) !== k);
    const near = n => ok.filter(s => kimarijiOf(s).slice(0, n) === k.slice(0, n));
    wrong = [...near(2), ...near(1), ...ok].filter((s, i, a) => a.indexOf(s) === i).slice(0, 2);
  } else {
    wrong = others.slice(0, 2);
  }
  return shuffle([song, ...wrong], rng);
}

// ゲーム終了のひとこと（合計点で。満点は 100点）
export function verdict(total) {
  if (total >= MAX_SCORE) return 'perfect';
  if (total >= FRAMES * 10) return 'master';   // 50点以上
  if (total >= FRAMES * 5) return 'great';
  if (total >= FRAMES * 2.5) return 'good';
  return 'try';
}
