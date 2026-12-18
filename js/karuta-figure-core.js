/* 百人一首 かるたフィギュアスケート（karuta-figure.html）のルール・プログラム・採点・ライオンの AI。画面・音・3D は js/karuta-figure.js。
   ここは DOM を使わないので、node でもそのまま読み込んでテストできる。

   ルール
   - 曲（SONGS：ビゼー「カルメン」約63秒／ノクターン約84秒）に合わせて、プログラム（曲ごとの programs）の技を順に行う。setSong で曲を選ぶ。
   - 技の前に、その技の「出題の時間」（window）がある。上の句を見て下の句を3択（CONFIG.choices）から選ぶ（設定で逆にもできる）。
     技の難易度（小技1問・中技2問・大技3問・超大技4問）の数だけ連続で正解すると、技は成功。まちがえると連続正解は0にもどり、次の問題まで2秒待つ（CONFIG.wrongWait）。
     時間切れのときは、その時点の連続正解の数で技の出来が決まる（ジャンプは回転数、スピン・ステップはレベル）。
   - 時間は曲の時刻（秒）で決まっている。技の「時刻」key は曲のアクセント（下の MUSIC）。
     出題の時間は「前の技が終わって少したった時刻」から「この技の準備（助走など）を始める時刻」まで（windowOf）。
   - 採点：基礎点（BV。ジャンプは回転数、スピン・ステップはレベル）×（1＋出来栄え GOE×0.1）。GOE は答えの速さとまちがいの数で −5〜＋5。
     スピードボーナス：正解するたびに、問題が出てから答えるまでの秒数で点を足す（CONFIG.speed。2秒以内 +1.0・4秒以内 +0.5）。
     ジャンプで転倒（0問）とイナバウアーでバランスをくずした（0問）ときは −1点の減点。
   - イナバウアー（大技・3問）：1問で「挑戦」、2問で「深く美しい」、3問で「スペシャル」。正解の数で基礎点が上がる（stage）。最後に演技構成点（PCS：正答率・成功した技の割合・速さ）を足す。
   - 対戦：ライオンも同じプログラムを同時にすべる。ライオンは難易度（プログラム）ごとの速さと正しさで答える（simulateCpu）。 */

export const CONFIG = {
  choices: 3,          // 選択肢の数（正解1＋ほかの歌2。ユーザー指定で3択）
  setSize: 20,         // 出題する歌の数（かるたラグビーと同じ。スタート画面で先に見て覚えられる。まちがいの札もこの中から）
  againAfter: 3,       // まちがえた歌は、この問題数のあとにもう一度出る
  feedback: .38,       // 正解のあと、次の問題が出るまでの秒（曲は止まらない）
  wrongWait: 2,        // まちがえたあと、次の問題が出るまでの秒（正解を見て覚える時間。でたらめに連打しても得をしないように）
  firstOpen: .4,       // 最初の技の出題が始まる曲の時刻
  musicEnd: 61.2,      // 曲の終わり（音が消えるまで）。曲ごとの値を setSong が入れる
  finalPose: 59.5,     // 最後のポーズ（最後の和音）。曲ごとの値を setSong が入れる
  speed: [{ within: 2, pts: 1.0 }, { within: 4, pts: .5 }],   // スピードボーナス：この秒数以内に正解すると pts 点（速いほうから）
};
/* スピードボーナス：答えるまでの秒数 time の正解でもらえる点 */
export const speedBonus = time => { for (const z of CONFIG.speed) if (time <= z.within) return z.pts; return 0; };
export const SPEED_MAX = CONFIG.speed[CONFIG.speed.length - 1].within;

/* 曲ごとのしらべ・プログラムは下の SONGS。いま選んでいる曲のものを MUSIC・PROGRAMS に入れる（setSong） */
export const sectionAt = t => MUSIC.sections.find(s => t >= s.from && t < s.to) || MUSIC.sections[MUSIC.sections.length - 1];
export const moodAt = t => sectionAt(t).mood;

/* 技の種類と時間。
   pre … 技の時刻 key の何秒前に出題を閉じるか（ジャンプは助走と空中の時間。key は着氷）。post … key の何秒後に次の出題を始めるか（技の見せ場のあと）。
   dur … スピン・ステップなどの長さ（秒）。need … 必要な連続正解数（小技1・中技2・大技3・超大技4） */
export const KIND_TIME = {
  jump: { pre: 2.6, post: .5 },
  spin: { pre: .6, post: 1.4 },
  step: { pre: .3, post: 1.4 },
  spiral: { pre: .4, post: 1.4 },
  spread: { pre: .4, post: 1.4 },
  inaba: { pre: .4, post: 1.4 },
};
export const SIZE = { 1: 'small', 2: 'mid', 3: 'big', 4: 'super' };
// 基礎点：ジャンプは回転数ごと（ISU の値を子ども向けに丸めた）。スピン・ステップはレベル1〜4（lv）。スパイラル・スプレッドイーグルは成功だけ（bv）
export const JUMP_BV = { 1: 1.0, 2: 2.5, 3: 5.0, 3.5: 8.0, 4: 10.0, 4.5: 12.5 };
export const ELEMENTS = {
  single:   { kind: 'jump', need: 1, rot: 1 },
  double:   { kind: 'jump', need: 2, rot: 2 },
  triple:   { kind: 'jump', need: 3, rot: 3 },
  axel3:    { kind: 'jump', need: 3, rot: 3.5, axel: true },
  quad:     { kind: 'jump', need: 4, rot: 4 },
  axel4:    { kind: 'jump', need: 4, rot: 4.5, axel: true },
  upright:  { kind: 'spin', need: 1, pos: ['upright'], dur: 3.0, lv: [1.0, 1.5, 2.0, 2.5] },
  sit:      { kind: 'spin', need: 2, pos: ['sit'], dur: 3.2, lv: [1.5, 2.0, 2.5, 3.0] },
  camel:    { kind: 'spin', need: 2, pos: ['camel'], dur: 3.2, lv: [1.5, 2.0, 2.5, 3.0] },
  combo:    { kind: 'spin', need: 3, pos: ['camel', 'sit', 'upright'], dur: 3.6, lv: [2.0, 2.5, 3.0, 3.5] },
  step:     { kind: 'step', need: 3, dur: 4.4, lv: [1.5, 2.6, 3.3, 3.9] },
  spiral:   { kind: 'spiral', need: 1, dur: 3.0, bv: 2.0 },
  spread:   { kind: 'spread', need: 1, dur: 3.0, bv: 2.0 },
  inaba:    { kind: 'inaba', need: 3, dur: 3.4, stage: [1.2, 2.4, 4.0] },   // 1問：挑戦／2問：深く美しい／3問：スペシャル（基礎点が高い）
};

/* 曲（SONGS）：曲のファイル・しらべ（MUSIC）・プログラム（programs）・最後のポーズの時刻など。
   プログラム：技（el）と、その技の時刻（key：ジャンプは着氷、ほかは技の始まり）。どれも曲のアクセントに合わせた。
   pcs … 演技構成点の満点。cpu … 対戦の相手の強さ（答える秒数 min〜max と正しさ acc）。同じ難しさなら、どの曲でも同じ強さ。 */
const CPU = { junior: { acc: .78, min: 2.4, max: 4.6 }, senior: { acc: .86, min: 1.8, max: 3.5 }, champion: { acc: .92, min: 1.3, max: 2.7 } };
const PCS = { junior: 10, senior: 15, champion: 20 };
const prog = (lv, list) => ({ pcs: PCS[lv], cpu: CPU[lv], list });
export const SONGS = {
  /* ビゼー「カルメン」（sound/figure_music.mp3）。約63秒・1分間に約159拍（拍 = 0.315 + 0.377 × n 秒）・ヘ長調。
     A 0〜12 軽やか ／ A′ 12〜22 力強く華やか（12.0 にシンバル）／ B 22〜36 間のある展開 ／ B′ 36〜48 盛り上がりへ ／
     クライマックス 48〜56 いちばん激しい ／ 終わり 56〜60.3（59.5・59.9・60.3 に最後の和音）。
     ジャンプは強いアクセント（シンバル・クライマックスの入り）に着氷、スピンは A′・B の伸びやかな所、ステップは盛り上がりへ向かう所、
     イナバウアーは B（22〜36）の伸びやかな所。最後はスピンで終わり、最後の和音（59.5）でポーズ。
     イナバウアー（3問）を入れたので、1問あたりの時間が短くなりすぎないよう、初級はダブルジャンプ、中級はスプレッドイーグル、上級はステップシークエンスと入れ替えた。 */
  carmen: {
    file: 'sound/figure_music.mp3?20261218-01', musicEnd: 61.2, finalPose: 59.5, opening: 'carmen', ending: 'carmen',
    music: {
      beat: .377, beat0: .315,
      sections: [
        { from: 0, to: 12, mood: 'light' }, { from: 12, to: 22, mood: 'power' }, { from: 22, to: 36, mood: 'calm' },
        { from: 36, to: 48, mood: 'build' }, { from: 48, to: 56, mood: 'climax' }, { from: 56, to: 61.2, mood: 'finale' },
      ],
      accents: [4.46, 7.48, 12.00, 14.26, 15.77, 19.17, 21.05, 21.80, 24.82, 27.84, 30.85, 32.74, 33.87, 35.38, 36.88, 39.90, 42.92, 45.93, 47.06, 48.95, 50.83, 53.85, 55.36, 59.50],
    },
    programs: {
      junior: prog('junior', [
        { el: 'single', key: 7.48 }, { el: 'upright', key: 14.26 }, { el: 'inaba', key: 24.82 }, { el: 'spiral', key: 30.85 },
        { el: 'sit', key: 39.90 }, { el: 'spread', key: 45.93 }, { el: 'camel', key: 55.36 },
      ]),
      senior: prog('senior', [
        { el: 'triple', key: 12.00 }, { el: 'sit', key: 19.17 }, { el: 'inaba', key: 27.84 }, { el: 'double', key: 36.88 },
        { el: 'step', key: 47.06 }, { el: 'camel', key: 55.36 },
      ]),
      champion: prog('champion', [
        { el: 'axel4', key: 14.26 }, { el: 'camel', key: 21.80 }, { el: 'inaba', key: 30.85 }, { el: 'quad', key: 42.92 },
        { el: 'combo', key: 55.36 },
      ]),
    },
  },
  /* ノクターン（sound/nocturne.mp3）。約84秒・1分間に160拍（拍 = 0.21 + 0.375 × n 秒）・ヘ長調。js で調べた結果：
     導入 0〜18.2 ピアノの静かな導入（6拍ごとに和音：4.71・6.96・9.21・11.46・14.46）／ A 18.2〜36.2 18.2 で明るく華やかになり、流れるように ／
     B 36.2〜54.2 盛り上がりへ（12拍＝4.5秒ごとの強い音：24.21・28.71・33.21・37.71・42.21・46.71・51.21…。いちばん強いのは 42.21）／
     A′ 54.2〜72.2 もう一度明るく、大きく（64.71 が2番目に強い）／ 終わり 72.2〜76.6 いちばん華やか（75.21・76.34）／
     最後の和音 77.46（このあと 78.59 にもう一度、81秒ごろに音が消える）。
     どのプログラムにも、トリプルアクセル・イナバウアー（28.71）・アップライトスピンを入れる。
     ジャンプは強い音に着氷（初級・中級のトリプルアクセルはいちばん強い 42.21・46.71、上級の4回転は 18.2 の明るくなる所）。
     1問あたりの時間はカルメンと同じくらい（初級 約3.4秒・中級 約2.9秒・上級 約2.8秒）。 */
  nocturne: {
    file: 'sound/nocturne.mp3?20261219-01', musicEnd: 80.6, finalPose: 77.46, opening: 'nocturne', ending: 'nocturne',
    music: {
      beat: .375, beat0: .21,
      sections: [
        { from: 0, to: 18.2, mood: 'serene' }, { from: 18.2, to: 36.2, mood: 'flow' }, { from: 36.2, to: 54.2, mood: 'build' },
        { from: 54.2, to: 72.2, mood: 'soar' }, { from: 72.2, to: 76.6, mood: 'climax' }, { from: 76.6, to: 84.1, mood: 'finale' },
      ],
      accents: [4.71, 6.96, 9.21, 11.46, 14.46, 18.21, 24.21, 28.71, 33.21, 37.71, 42.21, 46.71, 51.21, 55.71, 60.21, 64.71, 69.21, 72.21, 73.71, 75.21, 76.34, 77.46],
    },
    programs: {
      junior: prog('junior', [
        { el: 'single', key: 6.96 }, { el: 'upright', key: 11.46 }, { el: 'spiral', key: 18.21 }, { el: 'inaba', key: 28.71 },
        { el: 'axel3', key: 42.21 }, { el: 'sit', key: 51.21 }, { el: 'double', key: 60.21 }, { el: 'camel', key: 69.21 },
        { el: 'spread', key: 73.71 },
      ]),
      senior: prog('senior', [
        { el: 'triple', key: 11.46 }, { el: 'sit', key: 18.21 }, { el: 'inaba', key: 28.71 }, { el: 'upright', key: 33.21 },
        { el: 'axel3', key: 46.71 }, { el: 'step', key: 55.71 }, { el: 'double', key: 64.71 }, { el: 'camel', key: 72.21 },
      ]),
      champion: prog('champion', [
        { el: 'upright', key: 4.71 }, { el: 'quad', key: 18.21 }, { el: 'inaba', key: 28.71 }, { el: 'axel4', key: 42.21 },
        { el: 'axel3', key: 55.71 }, { el: 'step', key: 64.71 }, { el: 'combo', key: 73.71 },
      ]),
    },
  },
};
export const SONG_KEYS = Object.keys(SONGS);
export let MUSIC = null, PROGRAMS = null, SONG = null;
/* 曲を選ぶ：MUSIC・PROGRAMS・CONFIG.musicEnd・CONFIG.finalPose をその曲のものにする（ほかのファイルは C.MUSIC などをそのまま読めばよい） */
export function setSong(key) {
  SONG = SONGS[key] ? key : 'carmen';
  const S = SONGS[SONG];
  MUSIC = S.music; PROGRAMS = S.programs; CONFIG.musicEnd = S.musicEnd; CONFIG.finalPose = S.finalPose;
}
setSong('carmen');
export const PROGRAM_KEYS = ['junior', 'senior', 'champion'];

const round2 = x => Math.round(x * 100) / 100;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* プログラムの時間割：それぞれの技の { el, key, need, open（出題を始める時刻）, close（出題を閉じる時刻）, end（技が終わる時刻） } */
export function timeline(prog) {
  const P = PROGRAMS[prog];
  let open = CONFIG.firstOpen;
  return P.list.map(({ el, key }, i) => {
    const E = ELEMENTS[el], T = KIND_TIME[E.kind];
    const close = key - T.pre;
    const last = i === P.list.length - 1;
    const end = E.kind === 'jump' ? key + 1.2 : Math.min(last ? CONFIG.finalPose - .3 : 99, key + (E.dur || 3));
    const item = { i, el, key, need: E.need, kind: E.kind, open, close, end, window: close - open };
    open = key + T.post;
    return item;
  });
}

/* 技の出来：n … 時間切れ（または必要数に届いた）ときの連続正解数 */
export const levelOf = (n, need) => (n >= need ? 4 : n <= 0 ? 0 : Math.max(1, 4 - (need - n)));
export function jumpRot(el, n) {
  const E = ELEMENTS[el];
  if (n >= E.need) return E.rot;
  return Math.max(0, n);     // 指示書どおり：4回転半で3問なら3回転、2問なら2回転…。0問は転倒
}
/* 答えの速さ（0〜1）：avg … 正解までの平均秒。target … この技の「1問あたりの持ち時間」（window ÷ need） */
export const speedScore = (avg, target) => (avg == null ? 0 : clamp((target - avg) / (target * .7), 0, 1));

/* 技の採点。r … { n（連続正解数）, misses（まちがえた数）, avg（正解までの平均秒。なければ null） }。
   戻り値 { el, kind, n, need, ok（成功）, part（一部成功）, fail, rot（ジャンプの回転数）, level, bv, goe, pts, ded（減点）, speed } */
export function judge(item, r) {
  const E = ELEMENTS[item.el], need = E.need, n = Math.min(need, r.n), s = speedScore(r.avg, item.window / need);
  const ok = n >= need, fail = n <= 0, part = !ok && !fail;
  let bv = 0, rot = null, level = null, ded = 0;
  if (E.kind === 'jump') { rot = jumpRot(item.el, n); bv = fail ? 0 : JUMP_BV[rot] || 0; if (fail) ded = 1; }
  else if (E.lv) { level = levelOf(n, need); bv = level ? E.lv[level - 1] : 0; }
  else if (E.stage) { bv = n ? E.stage[n - 1] : 0; if (fail) ded = 1; }
  else bv = ok ? E.bv : 0;
  let goe;
  if (ok) goe = clamp(Math.round(1 + 4 * s) - r.misses, -2, 5);
  else if (part && E.stage) goe = clamp(Math.round(2 * s) - r.misses, -2, 2);   // イナバウアーの「挑戦」「深く美しい」は失敗ではない
  else if (part) goe = clamp(Math.round(-1 + 2 * s) - r.misses - (E.kind === 'jump' && n <= need - 2 ? 1 : 0), -3, 1);
  else goe = E.kind === 'jump' ? -5 : -3;
  const pts = round2(Math.max(0, bv * (1 + goe / 10)));
  return { el: item.el, kind: E.kind, n, need, ok, part, fail, rot, level, bv, goe, pts, ded, speed: s };
}
/* 満点の目安（全部成功・GOE +5・PCS 満点・全問がいちばん速いスピードボーナス） */
export const maxTotal = prog => round2(timeline(prog).reduce((a, it) => { const E = ELEMENTS[it.el]; const bv = E.kind === 'jump' ? JUMP_BV[E.rot] : E.lv ? E.lv[3] : E.stage ? E.stage[E.stage.length - 1] : E.bv; return a + bv * 1.5 + it.need * CONFIG.speed[0].pts; }, 0) + PROGRAMS[prog].pcs);

/* 総合得点。results … judge の結果の配列。answers … { ok, time } の配列（正答率とスピードボーナス）。
   戻り値 { tes, pcs, bonus（スピードボーナス）, fast（いちばん速いボーナスの回数）, good（2番目の回数）, ded, total, rank, pct } */
export function total(prog, results, answers) {
  const tes = round2(results.reduce((a, r) => a + r.pts, 0));
  const ded = results.reduce((a, r) => a + r.ded, 0);
  const acc = answers.length ? answers.filter(a => a.ok).length / answers.length : 0;
  const clean = results.length ? results.filter(r => r.ok).length / results.length : 0;
  const spd = results.length ? results.reduce((a, r) => a + r.speed, 0) / results.length : 0;
  const pcs = round2(PROGRAMS[prog].pcs * (.5 * acc + .3 * clean + .2 * spd));
  const sb = answers.filter(a => a.ok).map(a => speedBonus(a.time ?? Infinity));
  const bonus = round2(sb.reduce((a, b) => a + b, 0));
  const fast = sb.filter(b => b === CONFIG.speed[0].pts).length, good = sb.filter(b => b > 0 && b < CONFIG.speed[0].pts).length;
  const tot = round2(Math.max(0, tes + pcs + bonus - ded));
  const pct = tot / maxTotal(prog);
  return { tes, pcs, bonus, fast, good, ded, total: tot, pct, rank: rankOf(pct) };
}
export const rankOf = pct => (pct >= .85 ? 'S' : pct >= .65 ? 'A' : pct >= .45 ? 'B' : 'C');

/* ライオンの答え方を先に決めておく（出題の時間 window 秒の中で、何秒後に正解・まちがいをするか）。
   戻り値 { events: [{ t, ok }], n（終わったときの連続正解数）, misses, avg } */
export function simulateCpu(item, prof, rng = Math.random) {
  const need = item.need, ev = [], times = [];
  let t = 0, streak = 0, misses = 0, since = 0;
  for (;;) {
    const dt = prof.min + (prof.max - prof.min) * rng();
    if (t + dt > item.window) break;
    t += dt; since += dt;
    const ok = rng() < prof.acc;
    ev.push({ t: round2(t), ok, dt: round2(dt) });   // dt … この問題に答えるまでの秒（スピードボーナス）
    if (ok) { streak++; times.push(since); since = 0; if (streak >= need) break; }
    else { streak = 0; misses++; since = 0; }
    t += ok ? CONFIG.feedback : CONFIG.wrongWait;
  }
  return { events: ev, n: streak, misses, avg: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null };
}

export const shuffle = (a, rng = Math.random) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
/* 出題の山：歌をよく混ぜて順に出す。使い切ったら混ぜ直す。同じ歌が続けて出ない。まちがえた歌は againAfter 問あとにもう一度（かるたラグビーと同じ） */
export function makeDeck(nums, rng = Math.random) {
  let pool = [], last = null;
  const due = [];
  return {
    again(n, after = CONFIG.againAfter) { if (!due.some(d => d.n === n)) due.push({ n, k: after }); },
    next() {
      due.forEach(d => { d.k--; });
      const i = due.findIndex(d => d.k <= 0 && d.n !== last);
      if (i >= 0) { last = due.splice(i, 1)[0].n; return last; }
      if (!pool.length) {
        pool = shuffle(nums.slice(), rng);
        if (pool.length > 1 && pool[pool.length - 1] === last) [pool[0], pool[pool.length - 1]] = [pool[pool.length - 1], pool[0]];
      }
      last = pool.pop();
      return last;
    },
  };
}
export function choicesFor(n, nums, rng = Math.random, count = CONFIG.choices) {
  const others = shuffle(nums.filter(x => x !== n), rng).slice(0, count - 1);
  return shuffle([n, ...others], rng);
}
