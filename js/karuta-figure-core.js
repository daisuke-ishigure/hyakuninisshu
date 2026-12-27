/* 百人一首 かるたフィギュアスケート（karuta-figure.html）のルール・プログラム・採点・ライオンの AI。画面・音・3D は js/karuta-figure.js。
   ここは DOM を使わないので、node でもそのまま読み込んでテストできる。

   ルール
   - 曲（SONGS：ビゼー「カルメン」約63秒／ショパン「ノクターン」約84秒／チャイコフスキー「花のワルツ」約56秒／アルゼンチンタンゴ約58秒／チャイコフスキー「白鳥の湖」約68秒／ヴィヴァルディ「冬」約62秒／モーツァルト「アイネ・クライネ・ナハトムジーク」約61秒／ロッシーニ「ウィリアム・テル」序曲 約60秒／パッヘルベル「カノン」約61秒／ショパン「別れの曲」約74秒／ドビュッシー「月の光」約58秒）に合わせて、プログラム（曲ごとの programs）の技を順に行う。setSong で曲を選ぶ。
   - 技の前に、その技の「出題の時間」（window）がある。上の句を見て下の句を3択（CONFIG.choices）から選ぶ（設定で逆にもできる）。
     技の難易度（小技1問・中技2問・大技3問・超大技4問）の数だけ連続で正解すると、技は成功。まちがえると連続正解は0にもどり、次の問題まで2.5秒待つ（CONFIG.wrongWait）。
     時間切れのときは、その時点の連続正解の数で技の出来が決まる（ジャンプは回転数、スピン・ステップはレベル）。
   - 時間は曲の時刻（秒）で決まっている。技の「時刻」key は曲のアクセント（下の MUSIC）。
     出題の時間は「前の技が終わって少したった時刻」から「この技の準備（助走など）を始める時刻」まで（windowOf）。
   - 採点：基礎点（BV。ジャンプは回転数、スピン・ステップはレベル）×（1＋出来栄え GOE×0.1）。GOE は答えの速さとまちがいの数で −5〜＋5。
     スピードボーナス：正解するたびに、問題が出てから答えるまでの秒数で点を足す（CONFIG.speed。2秒以内 +1.0・4秒以内 +0.5）。
     ジャンプで転倒（0問）とイナバウアーでバランスをくずした（0問）ときは −1点の減点。
   - イナバウアー（大技・3問）：1問で「挑戦」、2問で「深く美しい」、3問で「スペシャル」。正解の数で基礎点が上がる（stage）。最後に演技構成点（PCS：正答率・成功した技の割合・速さ）を足す。
   - オンライン対戦：2人が同じプログラムを同時にすべる。相手の通信が切れたときは、ロボットが代わる。ロボットは難易度（プログラム）ごとの速さと正しさで答える（simulateCpu）。 */

export const CONFIG = {
  choices: 3,          // 選択肢の数（正解1＋ほかの歌2。ユーザー指定で3択）
  setSize: 20,         // 出題する歌の数（かるたラグビーと同じ。スタート画面で先に見て覚えられる。まちがいの札もこの中から）
  againAfter: 3,       // まちがえた歌は、この問題数のあとにもう一度出る
  feedback: .38,       // 正解のあと、次の問題が出るまでの秒（曲は止まらない）
  wrongWait: 2.5,      // まちがえたあと、次の問題が出るまでの秒（正解を見て覚える時間。でたらめに連打しても得をしないように）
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
  // ここからペアの技。key … スロージャンプは着氷、ツイストリフトはキャッチ、リフトは上がりきった時、デススパイラルとペアスピンは回り始め
  throw: { pre: 3, post: .6, after: 2.2 },
  twist: { pre: 3, post: 1, after: 1.7 },
  plift: { pre: 1.3, post: 1.4 },
  death: { pre: 1, post: 1.4 },
  pspin: { pre: .9, post: 1.4 },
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
  /* ペアの技（モード「ペア」だけ。動きは js/karuta-figure-pair.js）。
     rots・bvs … 続けて正解した数ごとの回転数と基礎点（最後が成功）。スロー・ツイストは、正解がたりないと回転数がへる */
  sbs1:     { kind: 'jump', need: 1, rot: 1, sbs: true },
  sbs2:     { kind: 'jump', need: 2, rot: 2, sbs: true },
  thS2:     { kind: 'throw', need: 2, rots: [0, 1, 2], bvs: [0, 1.1, 2.8] },
  thS:      { kind: 'throw', need: 3, rots: [0, 1, 2, 3], bvs: [0, 1.1, 2.8, 5.8] },
  thLo:     { kind: 'throw', need: 3, rots: [0, 1, 2, 3], bvs: [0, 1.1, 3.0, 6.4] },
  thLz:     { kind: 'throw', need: 4, rots: [0, 1, 2, 2.5, 3], bvs: [0, 1.1, 3.2, 5.0, 9.5] },
  twist2:   { kind: 'twist', need: 2, rots: [0, 1, 2], bvs: [0, 1.2, 3.2] },
  twist3:   { kind: 'twist', need: 3, rots: [0, 1, 2, 3], bvs: [0, 1.2, 3.2, 6.2] },
  twist4:   { kind: 'twist', need: 4, rots: [0, 1, 2, 3, 4], bvs: [0, 1.2, 3.2, 6.2, 10.0] },
  lift:     { kind: 'plift', need: 2, dur: 4.6, lv: [1.5, 2.2, 3.0, 3.6] },
  liftP:    { kind: 'plift', need: 2, dur: 4.6, lv: [1.7, 2.5, 3.4, 4.1], press: true },   // ペアリフト：手と手で頭の上へ
  lift1:    { kind: 'plift', need: 3, dur: 4.6, lv: [2.0, 3.0, 4.2, 5.4], one: true },
  death:    { kind: 'death', need: 2, dur: 4.0, lv: [1.5, 2.2, 2.9, 3.5] },
  pspin:    { kind: 'pspin', need: 1, pos: ['camel', 'hug'], dur: 3.4, lv: [1.0, 1.5, 2.0, 2.5] },
  pcombo:   { kind: 'pspin', need: 3, pos: ['camel', 'sit', 'hug'], dur: 3.4, lv: [2.0, 2.5, 3.2, 3.9] },
};

/* 曲（SONGS）：曲のファイル・しらべ（MUSIC）・プログラム（programs）・最後のポーズの時刻など。
   プログラム：技（el）と、その技の時刻（key：ジャンプは着氷、ほかは技の始まり）。どれも曲のアクセントに合わせた。
   pcs … 演技構成点の満点。cpu … 相手の代わりのロボットの強さ（答える秒数 min〜max と正しさ acc）。同じ難しさなら、どの曲でも同じ強さ。 */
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
  /* ショパン「ノクターン」（sound/nocturne.mp3）。約84秒・1分間に160拍（拍 = 0.21 + 0.375 × n 秒）・ヘ長調。js で調べた結果：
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
  /* チャイコフスキー「花のワルツ」（sound/waltz-of-flowers.mp3）。約56秒・3拍子（1拍 約0.296秒、1小節 約0.89秒）。js で調べた結果：
     導入 0〜12 静かな導入（1.41・2.69・3.99・7.73・9.06）／ ワルツ 12.26 でワルツが始まり、18.25 から大きく ／
     24〜26.4 で一息、26.56 からもう一度。28.3 から大きく、32.58 で強く ／ 38.4〜40.7 静か ／
     40.7〜46.2 盛り上がりへ（41.35・44.49）／ クライマックス 46.2〜51.2（46.18・48.18・51.20 がいちばん大きい）／
     最後の和音 51.90・52.34・52.94（53.7 秒ごろに音が消える）。
     ジャンプの最初はワルツの始まり 12.26 に着氷（中級・上級）、最後のジャンプはどのプログラムも 51.20 に着氷して、最後の和音 52.94 でポーズ。
     イナバウアーはもう一度大きくなる 28.33。1問あたりの時間はカルメン・ノクターンと同じくらい（初級 約3.2秒・中級 約2.8秒・上級 約2.6秒）。 */
  waltz: {
    file: 'sound/waltz-of-flowers.mp3?20261219-01', musicEnd: 53.8, finalPose: 52.94, opening: 'waltz', ending: 'waltz',
    music: {
      beat: .296, beat0: .215, meter: 3,
      sections: [
        { from: 0, to: 12, mood: 'serene' }, { from: 12, to: 18.2, mood: 'waltz' }, { from: 18.2, to: 24, mood: 'waltz', big: true },
        { from: 24, to: 26.4, mood: 'calm' }, { from: 26.4, to: 32.5, mood: 'flow' }, { from: 32.5, to: 38.4, mood: 'waltz', big: true },
        { from: 38.4, to: 40.7, mood: 'calm' }, { from: 40.7, to: 46.2, mood: 'build' }, { from: 46.2, to: 51.6, mood: 'climax' },
        { from: 51.6, to: 56.6, mood: 'finale' },
      ],
      accents: [1.41, 2.69, 3.99, 7.73, 9.06, 12.26, 14.65, 18.25, 23.59, 26.56, 28.33, 29.91, 32.58, 36.13, 37.89, 41.35, 44.49, 46.18, 48.18, 51.20, 51.90, 52.34, 52.94],
    },
    programs: {
      junior: prog('junior', [
        { el: 'single', key: 7.73 }, { el: 'upright', key: 12.26 }, { el: 'spiral', key: 18.25 }, { el: 'inaba', key: 28.33 },
        { el: 'sit', key: 36.13 }, { el: 'spread', key: 41.35 }, { el: 'double', key: 51.20 },
      ]),
      senior: prog('senior', [
        { el: 'triple', key: 12.26 }, { el: 'sit', key: 18.25 }, { el: 'inaba', key: 28.33 }, { el: 'step', key: 37.89 },
        { el: 'axel3', key: 51.20 },
      ]),
      champion: prog('champion', [
        { el: 'quad', key: 12.26 }, { el: 'upright', key: 18.25 }, { el: 'inaba', key: 28.33 }, { el: 'combo', key: 37.89 },
        { el: 'axel4', key: 51.20 },
      ]),
    },
  },
  /* アルゼンチンタンゴ（sound/argentine-tango.mp3）。約58秒。28 秒からは1分間に約116拍（拍 = 0.169 + 0.5165 × n 秒）。js で調べた結果：
     導入 0〜14 強い音で始まるドラマチックな導入（0.28・2.21・6.87・11.12・11.74・12.50）／ 14〜20.6 速いかけあがり ／
     20.77・21.80・22.85 に大きな3つの音（21.80 がいちばん強い）／ 23.4〜28 しずか ／
     タンゴ 28.01 からタンゴのリズム（30.12・31.15・32.73）、35.8 から大きく（36.84・38.38・42.48・45.04）／
     クライマックス 47〜52.9（48.68・49.75・50.78 が強い）／ 最後の音 52.86（このあと 55 秒ごろまでひびく）。
     ジャンプは強い音に着氷（最初のジャンプは 6.87・11.74・12.50、最後のジャンプはどのプログラムも 50.78）、最後の音でポーズ。
     中級のステップシークエンスと上級のコンビネーションスピンは大きな3つの音に合わせた。イナバウアーはタンゴのリズムの中（30.12・31.15）。
     1問あたりの時間はほかの曲と同じくらい（初級 約3.2秒・中級 約2.8秒・上級 約2.6秒）。 */
  tango: {
    file: 'sound/argentine-tango.mp3?20261219-01', musicEnd: 55, finalPose: 52.86, opening: 'tango', ending: 'tango',
    music: {
      beat: .5165, beat0: .169,
      sections: [
        { from: 0, to: 14, mood: 'tango' }, { from: 14, to: 20.6, mood: 'light' }, { from: 20.6, to: 23.4, mood: 'power' },
        { from: 23.4, to: 28, mood: 'calm' }, { from: 28, to: 35.7, mood: 'tango' }, { from: 35.7, to: 47, mood: 'tango', big: true },
        { from: 47, to: 52.9, mood: 'climax' }, { from: 52.9, to: 58, mood: 'finale' },
      ],
      accents: [0.28, 2.21, 6.87, 11.12, 11.74, 12.50, 15.88, 19.92, 20.77, 21.80, 22.85, 26.40, 28.01, 30.12, 31.15, 32.73, 36.84, 38.38, 42.48, 45.04, 48.68, 49.75, 50.78, 52.86],
    },
    programs: {
      junior: prog('junior', [
        { el: 'single', key: 6.87 }, { el: 'upright', key: 11.12 }, { el: 'spiral', key: 15.88 }, { el: 'spread', key: 20.77 },
        { el: 'inaba', key: 30.12 }, { el: 'sit', key: 38.38 }, { el: 'double', key: 50.78 },
      ]),
      senior: prog('senior', [
        { el: 'triple', key: 11.74 }, { el: 'step', key: 20.77 }, { el: 'inaba', key: 30.12 }, { el: 'sit', key: 38.38 },
        { el: 'axel3', key: 50.78 },
      ]),
      champion: prog('champion', [
        { el: 'quad', key: 12.50 }, { el: 'combo', key: 21.80 }, { el: 'inaba', key: 31.15 }, { el: 'upright', key: 36.84 },
        { el: 'axel4', key: 50.78 },
      ]),
    },
  },
  /* チャイコフスキー「白鳥の湖」（sound/swan-lake.mp3）。約68秒・1拍 約0.644秒（拍 = 0.092 + 0.644 × n 秒）。js で調べた結果：
     主題 1.11〜22 静かに白鳥の主題（強めの音：6.28・9.35・11.06・13.69・15.98・19.29）／
     大きく 22.6〜43 主題が大きく、はげしく（22.64・25.21・27.43・29.68・32.88・34.75・37.50・39.72・41.29。いちばん大きいのは 29.68・34.75 あたり）／
     しずか 43〜47.5（43.80）／ もう一度 47.5〜55（47.73・49.35・50.62）／ 終わりへ 55〜63.7（55.17・57.77・59.98・61.27）／
     最後の音 63.74（このあと 65 秒ごろに音が消える）。
     ジャンプは強い音に着氷、イナバウアーはいちばん大きい所（初級 27.43、中級・上級 29.68）、上級の4回転半は 43.80。
     最後はどのプログラムも 59.98 からのスピンで終わり、最後の音でポーズ。上級は白鳥のようなスパイラルも入れた。
     1問あたりの時間はほかの曲と同じくらい（初級 約3.4秒・中級 約2.8秒・上級 約2.8秒）。 */
  swan: {
    file: 'sound/swan-lake.mp3?20261219-01', musicEnd: 65.4, finalPose: 63.74, opening: 'swan', ending: 'swan',
    music: {
      beat: .644, beat0: .092,
      sections: [
        { from: 0, to: 22.4, mood: 'swan' }, { from: 22.4, to: 43, mood: 'swan', big: true }, { from: 43, to: 47.5, mood: 'serene' },
        { from: 47.5, to: 55, mood: 'flow' }, { from: 55, to: 63.7, mood: 'swan', big: true }, { from: 63.7, to: 68.1, mood: 'finale' },
      ],
      accents: [1.11, 6.28, 9.35, 11.06, 13.69, 15.98, 19.29, 22.64, 25.21, 27.43, 29.68, 32.88, 34.75, 37.50, 39.72, 41.29, 43.80, 47.73, 49.35, 50.62, 55.17, 57.77, 59.98, 61.27, 63.74],
    },
    programs: {
      junior: prog('junior', [
        { el: 'single', key: 6.28 }, { el: 'upright', key: 11.06 }, { el: 'spiral', key: 15.98 }, { el: 'inaba', key: 27.43 },
        { el: 'sit', key: 34.75 }, { el: 'spread', key: 39.72 }, { el: 'double', key: 50.62 }, { el: 'camel', key: 59.98 },
      ]),
      senior: prog('senior', [
        { el: 'triple', key: 11.06 }, { el: 'sit', key: 19.29 }, { el: 'inaba', key: 29.68 }, { el: 'step', key: 39.72 },
        { el: 'axel3', key: 50.62 }, { el: 'combo', key: 59.98 },
      ]),
      champion: prog('champion', [
        { el: 'quad', key: 13.69 }, { el: 'camel', key: 19.29 }, { el: 'inaba', key: 29.68 }, { el: 'axel4', key: 43.80 },
        { el: 'spiral', key: 49.35 }, { el: 'combo', key: 59.98 },
      ]),
    },
  },
  /* ヴィヴァルディ「四季」より「冬」第1楽章（sound/vivaldi-winter.mp3）。約62秒・8分音符 約0.306秒（拍 = 0.035 + 0.612 × n 秒。はじめの 19 秒は少しゆっくり）。js で調べた結果：
     導入 0〜19.2 ふるえるようなきざみが少しずつ重なる（強めの音：3.56・6.14・10.92・12.72・13.04・13.67・14.79・15.73・16.85）／
     ソロ 19.2〜44 ヴァイオリンが大きく速く（21.22・23.93・26.07・28.44・30.87・33.03・34.86・36.96・38.53・40.66・42.21）／
     しずか 44〜47（44.46・46.18）／ クライマックス 47〜53.5（48.70 がいちばん強い・50.23・51.76・53.22）／
     53.5〜54.5 一度とぎれる ／ 終わりへ 54.5〜58.9（55.22・56.88・58.04）／ 最後の和音 58.89（60 秒ごろに音が消える）。
     ジャンプは強い音に着氷、イナバウアーはソロの中（28.44・30.87）。最後のジャンプは 48.70（初級は 50.23）。
     とぎれたあとの 55.22 で最後の技（初級はスプレッドイーグル、中級・上級はスピン）、最後の和音でポーズ。
     1問あたりの時間はほかの曲と同じくらい（初級 約3.7秒・中級 約2.8秒・上級 約2.8秒）。 */
  winter: {
    file: 'sound/vivaldi-winter.mp3?20261219-01', musicEnd: 60.6, finalPose: 58.89, opening: 'winter', ending: 'winter',
    music: {
      beat: .612, beat0: .035,
      sections: [
        { from: 0, to: 19.2, mood: 'winter' }, { from: 19.2, to: 44, mood: 'winter', big: true }, { from: 44, to: 47, mood: 'calm' },
        { from: 47, to: 53.5, mood: 'climax' }, { from: 53.5, to: 54.6, mood: 'calm' }, { from: 54.6, to: 58.9, mood: 'winter', big: true },
        { from: 58.9, to: 62, mood: 'finale' },
      ],
      accents: [3.56, 6.14, 10.92, 12.72, 13.04, 13.67, 14.79, 15.73, 16.85, 19.30, 21.22, 23.93, 26.07, 28.44, 30.87, 33.03, 34.86, 36.96, 38.53, 40.66, 42.21, 44.46, 46.18, 47.00, 48.70, 50.23, 51.76, 53.22, 55.22, 56.88, 58.04, 58.89],
    },
    programs: {
      junior: prog('junior', [
        { el: 'single', key: 6.14 }, { el: 'upright', key: 10.92 }, { el: 'spiral', key: 15.73 }, { el: 'inaba', key: 28.44 },
        { el: 'sit', key: 38.53 }, { el: 'double', key: 50.23 }, { el: 'spread', key: 55.22 },
      ]),
      senior: prog('senior', [
        { el: 'triple', key: 13.04 }, { el: 'step', key: 21.22 }, { el: 'inaba', key: 30.87 }, { el: 'sit', key: 38.53 },
        { el: 'axel3', key: 48.70 }, { el: 'upright', key: 55.22 },
      ]),
      champion: prog('champion', [
        { el: 'quad', key: 13.67 }, { el: 'combo', key: 21.22 }, { el: 'inaba', key: 30.87 }, { el: 'axel4', key: 48.70 },
        { el: 'camel', key: 55.22 },
      ]),
    },
  },
  /* モーツァルト「アイネ・クライネ・ナハトムジーク」第1楽章（sound/mozart-eine-kleine-nachtmusik.mp3）。約61秒・1分間に120拍（拍 = 0.04 + 0.5 × n 秒）。js で調べた結果：
     主題 1.03〜9 2秒ごとに力強く（1.03・3.04・5.04・7.04・9.03）／ 9〜20 軽やかなきざみ（11.54・14.29・16.79・17.53・18.53・19.55）／
     20〜38 とても静か（25.05・27.04・29.06・35.04・37.05）／ 38〜49 少しずつ盛り上がる（38.31）／
     49.80 で一気に大きく（53.80・56.80・57.30）／ 終わりの和音 58.80・59.81・60.69（62 秒ごろに音が消える）。
     どのプログラムも、いちばんはなやかになる 49.80 に大きなジャンプで着氷。イナバウアーは静かな所。最後はスピンで終わり、最後の和音でポーズ。
     録音が小さいので、曲の音量を上げる（gain）。1問あたりの時間はほかの曲と同じくらい（初級 約3.5秒・中級 約2.8秒・上級 約2.7秒）。 */
  mozart: {
    file: 'sound/mozart-eine-kleine-nachtmusik.mp3?20261224-01', gain: 2.3, musicEnd: 62.4, finalPose: 60.69, opening: 'mozart', ending: 'mozart',
    music: {
      beat: .5, beat0: .04,
      sections: [
        { from: 0, to: 9, mood: 'mozart', big: true }, { from: 9, to: 20.2, mood: 'mozart' }, { from: 20.2, to: 29, mood: 'serene' },
        { from: 29, to: 38, mood: 'mozart' }, { from: 38, to: 49.6, mood: 'build' }, { from: 49.6, to: 60.6, mood: 'mozart', big: true },
        { from: 60.6, to: 64, mood: 'finale' },
      ],
      accents: [1.03, 3.04, 5.04, 7.04, 9.03, 10.79, 11.54, 12.78, 14.29, 16.79, 17.53, 18.53, 19.55, 25.05, 27.04, 29.06, 35.04, 37.05, 38.31, 42.42, 49.80, 53.80, 56.80, 57.30, 57.80, 58.80, 59.81, 60.69],
    },
    programs: {
      junior: prog('junior', [
        { el: 'single', key: 7.04 }, { el: 'upright', key: 11.54 }, { el: 'spiral', key: 16.79 }, { el: 'inaba', key: 29.06 },
        { el: 'sit', key: 38.31 }, { el: 'double', key: 49.80 }, { el: 'camel', key: 57.30 },
      ]),
      senior: prog('senior', [
        { el: 'triple', key: 11.54 }, { el: 'sit', key: 18.53 }, { el: 'inaba', key: 29.06 }, { el: 'step', key: 38.31 },
        { el: 'axel3', key: 49.80 }, { el: 'camel', key: 57.30 },
      ]),
      champion: prog('champion', [
        { el: 'quad', key: 14.29 }, { el: 'spiral', key: 17.53 }, { el: 'inaba', key: 27.04 }, { el: 'camel', key: 35.04 },
        { el: 'axel4', key: 49.80 }, { el: 'combo', key: 57.80 },
      ]),
    },
  },
  /* ロッシーニ「ウィリアム・テル」序曲（sound/william-tell.mp3）。約60秒・馬がかけるリズム（拍 = 0.13 + 0.3943 × n 秒）。js で調べた結果：
     はじめ 0.5〜13.2 だんだん大きく（3.63・5.01・6.59・10.15・10.74・11.53）／ 13.3〜14.4 音が途切れる ／
     14.48 から馬がかけるリズム（16.47・17.64・20.41・23.99）／ 27.11 から大きく（29.88 のあたりがいちばん大きい・35.24・36.98）／
     39.2〜44.2 小さく ／ 44.29 でまた大きく ／ 45.7〜52 小さい所から盛り上がり、52.18 に強い一打（54.33・55.92・56.69）／
     終わりの和音 58.37・59.17（60 秒で音が消える）。
     上級の4回転は、音が途切れた中で踏み切り、リズムが始まる 14.48 に着氷。44.29 は大きくなる所（初級ダブル・上級4回転半）、中級のトリプルアクセルは 56.69。
     録音が小さいので、曲の音量を上げる（gain）。1問あたりの時間はほかの曲と同じくらい（初級 約3.1秒・中級 約2.7秒・上級 約2.7秒）。 */
  tell: {
    file: 'sound/william-tell.mp3?20261224-01', gain: 2.3, musicEnd: 60.8, finalPose: 59.17, opening: 'tell', ending: 'tell',
    music: {
      beat: .3943, beat0: .13,
      sections: [
        { from: 0, to: 13.3, mood: 'soar' }, { from: 13.3, to: 14.4, mood: 'calm' }, { from: 14.4, to: 27, mood: 'gallop' },
        { from: 27, to: 39.2, mood: 'gallop', big: true }, { from: 39.2, to: 44.2, mood: 'gallop' }, { from: 44.2, to: 46, mood: 'gallop', big: true },
        { from: 46, to: 52, mood: 'gallop' }, { from: 52, to: 59.1, mood: 'gallop', big: true }, { from: 59.1, to: 63.5, mood: 'finale' },
      ],
      accents: [0.47, 1.85, 3.63, 5.01, 6.59, 10.15, 10.74, 11.53, 14.48, 16.47, 17.64, 19.41, 20.41, 23.99, 25.72, 27.11, 29.08, 29.88, 32.45, 35.24, 36.98, 44.29, 46.55, 50.00, 52.18, 54.33, 55.92, 56.69, 58.37, 59.17],
    },
    programs: {
      junior: prog('junior', [
        { el: 'single', key: 6.59 }, { el: 'upright', key: 10.74 }, { el: 'spiral', key: 16.47 }, { el: 'inaba', key: 27.11 },
        { el: 'sit', key: 35.24 }, { el: 'double', key: 44.29 }, { el: 'camel', key: 52.18 }, { el: 'spread', key: 56.69 },
      ]),
      senior: prog('senior', [
        { el: 'triple', key: 11.53 }, { el: 'sit', key: 17.64 }, { el: 'inaba', key: 27.11 }, { el: 'step', key: 36.98 },
        { el: 'camel', key: 44.29 }, { el: 'axel3', key: 56.69 },
      ]),
      champion: prog('champion', [
        { el: 'quad', key: 14.48 }, { el: 'sit', key: 20.41 }, { el: 'inaba', key: 29.88 }, { el: 'axel4', key: 44.29 },
        { el: 'combo', key: 54.33 },
      ]),
    },
  },
  /* パッヘルベル「カノン」ニ長調（sound/canon-d.mp3）。約61秒。はじめは1拍 約0.59秒、40 秒からは 約0.63秒（拍 = 0.552 + 0.632 × n 秒）。js で調べた結果：
     0〜20 低い音の上に、静かに声部が重なっていく（1.20・3.61・6.04・8.31・10.74・11.92・16.44・18.87）／
     20〜27 少し厚く（20.67・21.75・23.94）／ 27〜40 大きく（29.19・31.42・34.61）／
     40.28 から全体がひびく（42.98・45.89・50.58・52.78。いちばん強いのは 53.71・55.89）／ 最後の和音 60.05（62 秒ごろに音が消える）。
     大きなジャンプは 50.58（初級）・53.71（中級・上級）。上級はスパイラルで静かに終わる。
     1問あたりの時間はほかの曲と同じくらい（初級 約3.1秒・中級 約3.0秒・上級 約2.6秒）。 */
  canon: {
    file: 'sound/canon-d.mp3?20261224-01', gain: 1.35, musicEnd: 61.9, finalPose: 60.05, opening: 'canon', ending: 'canon',
    music: {
      beat: .632, beat0: .552,
      sections: [
        { from: 0, to: 27, mood: 'canon' }, { from: 27, to: 52, mood: 'canon', big: true }, { from: 52, to: 60, mood: 'soar' }, { from: 60, to: 65, mood: 'finale' },
      ],
      accents: [1.20, 3.61, 4.77, 6.04, 8.31, 10.74, 11.92, 13.04, 16.44, 17.62, 18.87, 20.67, 21.75, 23.94, 27.23, 29.19, 31.42, 32.38, 34.61, 36.39, 40.28, 42.98, 45.89, 48.41, 50.58, 52.78, 53.71, 55.89, 57.11, 57.55, 58.68, 60.05],
    },
    programs: {
      junior: prog('junior', [
        { el: 'single', key: 6.04 }, { el: 'upright', key: 10.74 }, { el: 'spiral', key: 16.44 }, { el: 'sit', key: 23.94 },
        { el: 'inaba', key: 34.61 }, { el: 'spread', key: 40.28 }, { el: 'double', key: 50.58 }, { el: 'camel', key: 57.11 },
      ]),
      senior: prog('senior', [
        { el: 'triple', key: 11.92 }, { el: 'sit', key: 18.87 }, { el: 'inaba', key: 29.19 }, { el: 'step', key: 40.28 },
        { el: 'axel3', key: 53.71 }, { el: 'upright', key: 57.55 },
      ]),
      champion: prog('champion', [
        { el: 'camel', key: 6.04 }, { el: 'quad', key: 20.67 }, { el: 'inaba', key: 29.19 }, { el: 'combo', key: 40.28 },
        { el: 'axel4', key: 53.71 }, { el: 'spiral', key: 57.11 },
      ]),
    },
  },
  /* ショパン「別れの曲」（練習曲 作品10-3・ホ長調）。全曲は約3分47秒（sound/chopin-wakarenokyoku.mp3）と長いので、有名な主題が一度おだやかに終わる所までの約74秒を、
     音質を変えずに切り出した sound/chopin-wakarenokyoku-short.mp3 を使う（もとの 0.73〜74.53 秒）。テンポはゆれる（8分音符 約0.84秒）。js で調べた結果：
     1.20 主題のはじまり、静かに（4.30・8.04・13.08・17.06）／ 20〜26 小さな山（23.06）／ 29.86 主題をもう一度（34.30・38.40）／
     41〜54 だんだん大きく（45.68・49.22・52.06・53.98）／ いちばん大きいのは 55.04〜57.84 ／ 58 から急に静かになり（60.20・63.16・66.92）、最後の和音 71.02（73.8 秒で音が消える）。
     大きなジャンプは、どのプログラムも 55.04 に着氷。録音がとても小さいので gain で上げる。 */
  etude: {
    file: 'sound/chopin-wakarenokyoku-short.mp3?20261227-01', gain: 3, musicEnd: 73.4, finalPose: 71.02, opening: 'etude', ending: 'etude',
    music: {
      beat: .84, beat0: 1.64,
      sections: [
        { from: 0, to: 41.2, mood: 'etude' }, { from: 41.2, to: 53.9, mood: 'etude', big: true }, { from: 53.9, to: 59, mood: 'soar' }, { from: 59, to: 70.6, mood: 'etude' }, { from: 70.6, to: 77, mood: 'finale' },
      ],
      accents: [1.64, 4.30, 6.06, 8.04, 9.74, 11.14, 13.08, 14.74, 17.06, 20.36, 23.06, 24.24, 26.42, 29.86, 32.04, 34.30, 35.64, 38.40, 41.26, 43.52, 45.68, 49.22, 52.06, 53.98, 55.04, 57.84, 60.20, 63.16, 65.28, 66.92, 71.02],
    },
    programs: {
      junior: prog('junior', [
        { el: 'single', key: 6.06 }, { el: 'sit', key: 14.74 }, { el: 'upright', key: 20.36 }, { el: 'inaba', key: 32.04 },
        { el: 'double', key: 43.52 }, { el: 'triple', key: 55.04 }, { el: 'spiral', key: 60.20 }, { el: 'camel', key: 66.92 },
      ]),
      senior: prog('senior', [
        { el: 'triple', key: 13.08 }, { el: 'camel', key: 20.36 }, { el: 'inaba', key: 29.86 }, { el: 'spiral', key: 34.30 },
        { el: 'step', key: 43.52 }, { el: 'axel3', key: 55.04 }, { el: 'combo', key: 65.28 },
      ]),
      champion: prog('champion', [
        { el: 'camel', key: 6.06 }, { el: 'quad', key: 20.36 }, { el: 'inaba', key: 29.86 }, { el: 'step', key: 41.26 },
        { el: 'axel4', key: 55.04 }, { el: 'combo', key: 63.16 },
      ]),
    },
  },  /* ドビュッシー「月の光」（ベルガマスク組曲 第3曲・sound/Debussy-clair-de-lune.mp3）。約64秒のうち、音があるのは約58秒まで。ゆっくり流れ、テンポはゆれる（1拍 約1.34秒。動きはその半分の .67 秒で数える）。js で調べた結果：
     1.27 静かなはじまり（3.51・5.35・9.33・11.61・13.41・17.05）／ 21〜30 和音がゆっくり動く（21.39・24.37・27.35・28.91）／
     30.55〜43 分散和音が流れだす（35.71・37.05）／ 43.55・44.89・46.27 と高くなり、いちばん響くのは 47.71 ／ 52.11 からおさまって、最後の和音 53.55。
     フリーの最後のジャンプは、どのプログラムも 47.71 に着氷。録音がとても小さいので gain で上げる。 */
  moon: {
    file: 'sound/Debussy-clair-de-lune.mp3?20261227-01', gain: 5, musicEnd: 56.6, finalPose: 53.55, opening: 'moon', ending: 'moon',
    music: {
      beat: .67, beat0: 1.27,
      sections: [
        { from: 0, to: 30.5, mood: 'moon' }, { from: 30.5, to: 43.5, mood: 'moon', big: true }, { from: 43.5, to: 51.8, mood: 'soar' }, { from: 51.8, to: 60, mood: 'finale' },
      ],
      accents: [1.27, 2.05, 3.51, 5.35, 6.25, 9.33, 10.27, 11.61, 13.41, 15.63, 17.05, 18.61, 19.99, 21.39, 22.97, 24.37, 26.29, 27.35, 28.91, 30.55, 32.41, 34.05, 35.71, 37.05, 38.45, 40.85, 43.55, 44.89, 46.27, 47.71, 49.87, 52.11, 53.55],
    },
    programs: {
      junior: prog('junior', [
        { el: 'single', key: 6.25 }, { el: 'upright', key: 10.27 }, { el: 'spiral', key: 15.63 }, { el: 'inaba', key: 27.35 }, { el: 'sit', key: 37.05 }, { el: 'double', key: 47.71 },
      ]),
      senior: prog('senior', [
        { el: 'spiral', key: 3.51 }, { el: 'triple', key: 17.05 }, { el: 'inaba', key: 26.29 }, { el: 'step', key: 35.71 }, { el: 'axel3', key: 47.71 },
      ]),
      champion: prog('champion', [
        { el: 'upright', key: 3.51 }, { el: 'quad', key: 18.61 }, { el: 'inaba', key: 27.35 }, { el: 'camel', key: 34.05 }, { el: 'axel4', key: 47.71 },
      ]),
    },
  },
};
/* ペアのプログラム（モード「ペア」）：ひとりのプログラムとは技も時刻も別。どの曲・どの級にも、スロージャンプ・ツイストリフト・リフト（初級・中級はペアリフト liftP、上級は片手リフト lift1）・デススパイラル・ペアスピンのうち4つ以上を入れた
   （スローは、初級がサルコウかループ、中級がサルコウ・ループ・ルッツのどれか、上級はどの曲もトリプルルッツ）。
   時刻は曲のアクセント（MUSIC.accents）から、1問あたりの時間がひとりのときとそろい（初級 約3.3秒・中級 約2.9秒・上級 約2.7秒）、前の技が終わってから次の技に入れるように選んだ。 */
export const PAIR_PROGRAMS = {
  carmen: {
    junior: prog('junior', [{ el: 'thS', key: 14.26 }, { el: 'pspin', key: 19.17 }, { el: 'twist2', key: 30.85 }, { el: 'death', key: 39.90 }, { el: 'sbs1', key: 47.06 }, { el: 'liftP', key: 55.36 }]),
    senior: prog('senior', [{ el: 'twist3', key: 12.00 }, { el: 'thLo', key: 24.82 }, { el: 'liftP', key: 32.74 }, { el: 'sbs2', key: 42.92 }, { el: 'pspin', key: 47.06 }, { el: 'death', key: 55.36 }]),
    champion: prog('champion', [{ el: 'thLo', key: 12.00 }, { el: 'death', key: 19.17 }, { el: 'twist3', key: 30.85 }, { el: 'thLz', key: 45.93 }, { el: 'lift1', key: 55.36 }]),
  },
  nocturne: {
    junior: prog('junior', [{ el: 'sbs1', key: 6.96 }, { el: 'twist2', key: 18.21 }, { el: 'sbs2', key: 28.71 }, { el: 'pspin', key: 33.21 }, { el: 'liftP', key: 42.21 }, { el: 'thLo', key: 55.71 }, { el: 'lift', key: 64.71 }, { el: 'death', key: 73.71 }]),
    senior: prog('senior', [{ el: 'death', key: 6.96 }, { el: 'pcombo', key: 18.21 }, { el: 'thS2', key: 28.71 }, { el: 'twist3', key: 42.21 }, { el: 'thS', key: 55.71 }, { el: 'sbs2', key: 64.71 }, { el: 'liftP', key: 72.21 }]),
    champion: prog('champion', [{ el: 'death', key: 6.96 }, { el: 'lift1', key: 18.21 }, { el: 'thLz', key: 33.21 }, { el: 'twist4', key: 46.71 }, { el: 'pspin', key: 51.21 }, { el: 'thS', key: 64.71 }, { el: 'liftP', key: 72.21 }]),
  },
  waltz: {
    junior: prog('junior', [{ el: 'liftP', key: 7.73 }, { el: 'twist2', key: 18.25 }, { el: 'death', key: 26.56 }, { el: 'thS', key: 41.35 }, { el: 'pspin', key: 46.18 }]),
    senior: prog('senior', [{ el: 'pspin', key: 3.99 }, { el: 'liftP', key: 12.26 }, { el: 'thLz', key: 28.33 }, { el: 'twist3', key: 41.35 }, { el: 'death', key: 48.18 }]),
    champion: prog('champion', [{ el: 'pspin', key: 3.99 }, { el: 'thLz', key: 18.25 }, { el: 'lift1', key: 28.33 }, { el: 'twist3', key: 41.35 }, { el: 'death', key: 48.18 }]),
  },
  tango: {
    junior: prog('junior', [{ el: 'thLo', key: 12.50 }, { el: 'liftP', key: 20.77 }, { el: 'pspin', key: 26.40 }, { el: 'twist2', key: 36.84 }, { el: 'death', key: 45.04 }]),
    senior: prog('senior', [{ el: 'thLo', key: 11.74 }, { el: 'pspin', key: 15.88 }, { el: 'twist3', key: 30.12 }, { el: 'death', key: 36.84 }, { el: 'liftP', key: 45.04 }]),
    champion: prog('champion', [{ el: 'twist3', key: 11.12 }, { el: 'pspin', key: 15.88 }, { el: 'thLz', key: 31.15 }, { el: 'death', key: 38.38 }, { el: 'lift1', key: 48.68 }]),
  },
  swan: {
    junior: prog('junior', [{ el: 'death', key: 9.35 }, { el: 'pspin', key: 15.98 }, { el: 'twist2', key: 27.43 }, { el: 'sbs1', key: 34.75 }, { el: 'thLo', key: 49.35 }, { el: 'liftP', key: 57.77 }]),
    senior: prog('senior', [{ el: 'twist3', key: 13.69 }, { el: 'liftP', key: 22.64 }, { el: 'pcombo', key: 34.75 }, { el: 'thS', key: 49.35 }, { el: 'death', key: 57.77 }]),
    champion: prog('champion', [{ el: 'lift1', key: 11.06 }, { el: 'thLz', key: 27.43 }, { el: 'twist4', key: 43.80 }, { el: 'pspin', key: 49.35 }, { el: 'death', key: 57.77 }]),
  },
  winter: {
    junior: prog('junior', [{ el: 'twist2', key: 10.92 }, { el: 'death', key: 19.30 }, { el: 'liftP', key: 28.44 }, { el: 'thS', key: 42.21 }, { el: 'sbs1', key: 48.70 }, { el: 'pspin', key: 53.22 }]),
    senior: prog('senior', [{ el: 'thLz', key: 15.73 }, { el: 'twist3', key: 28.44 }, { el: 'death', key: 36.96 }, { el: 'liftP', key: 46.18 }, { el: 'pspin', key: 51.76 }]),
    champion: prog('champion', [{ el: 'twist3', key: 10.92 }, { el: 'lift1', key: 21.22 }, { el: 'sbs2', key: 30.87 }, { el: 'thLz', key: 44.46 }, { el: 'pcombo', key: 53.22 }]),
  },
  mozart: {
    junior: prog('junior', [{ el: 'liftP', key: 9.03 }, { el: 'sbs1', key: 16.79 }, { el: 'twist2', key: 27.04 }, { el: 'death', key: 35.04 }, { el: 'thS', key: 49.80 }, { el: 'pspin', key: 53.80 }]),
    senior: prog('senior', [{ el: 'liftP', key: 7.04 }, { el: 'sbs2', key: 16.79 }, { el: 'twist3', key: 29.06 }, { el: 'death', key: 37.05 }, { el: 'thLo', key: 49.80 }, { el: 'pspin', key: 53.80 }]),
    champion: prog('champion', [{ el: 'thLz', key: 14.29 }, { el: 'twist3', key: 27.04 }, { el: 'lift1', key: 37.05 }, { el: 'thLo', key: 49.80 }, { el: 'death', key: 56.80 }]),
  },
  tell: {
    junior: prog('junior', [{ el: 'sbs1', key: 6.59 }, { el: 'thLo', key: 20.41 }, { el: 'twist2', key: 29.88 }, { el: 'pspin', key: 35.24 }, { el: 'death', key: 44.29 }, { el: 'liftP', key: 54.33 }]),
    senior: prog('senior', [{ el: 'pcombo', key: 10.74 }, { el: 'twist3', key: 23.99 }, { el: 'thS', key: 36.98 }, { el: 'death', key: 44.29 }, { el: 'liftP', key: 52.18 }]),
    champion: prog('champion', [{ el: 'death', key: 6.59 }, { el: 'thLz', key: 20.41 }, { el: 'twist4', key: 35.24 }, { el: 'lift1', key: 46.55 }, { el: 'pspin', key: 52.18 }]),
  },
  canon: {
    junior: prog('junior', [{ el: 'pspin', key: 4.77 }, { el: 'sbs1', key: 11.92 }, { el: 'liftP', key: 20.67 }, { el: 'twist2', key: 31.42 }, { el: 'thS', key: 45.89 }, { el: 'death', key: 53.71 }]),
    senior: prog('senior', [{ el: 'thLz', key: 16.44 }, { el: 'twist3', key: 29.19 }, { el: 'pspin', key: 34.61 }, { el: 'death', key: 42.98 }, { el: 'liftP', key: 52.78 }]),
    champion: prog('champion', [{ el: 'sbs2', key: 8.31 }, { el: 'twist3', key: 20.67 }, { el: 'thLz', key: 34.61 }, { el: 'pcombo', key: 42.98 }, { el: 'lift1', key: 53.71 }]),
  },
  etude: {
    junior: prog('junior', [{ el: 'pspin', key: 4.30 }, { el: 'death', key: 13.08 }, { el: 'sbs2', key: 24.24 }, { el: 'twist2', key: 34.30 }, { el: 'sbs1', key: 41.26 }, { el: 'thLo', key: 55.04 }, { el: 'liftP', key: 63.16 }]),
    senior: prog('senior', [{ el: 'liftP', key: 8.04 }, { el: 'twist3', key: 20.36 }, { el: 'thS2', key: 29.86 }, { el: 'pcombo', key: 41.26 }, { el: 'thS', key: 55.04 }, { el: 'death', key: 63.16 }]),
    champion: prog('champion', [{ el: 'sbs2', key: 8.04 }, { el: 'lift1', key: 17.06 }, { el: 'thS', key: 29.86 }, { el: 'twist3', key: 41.26 }, { el: 'thLz', key: 55.04 }, { el: 'pcombo', key: 65.28 }]),
  },
  moon: {
    junior: prog('junior', [{ el: 'thLo', key: 13.41 }, { el: 'death', key: 21.39 }, { el: 'pspin', key: 27.35 }, { el: 'twist2', key: 38.45 }, { el: 'liftP', key: 47.71 }]),
    senior: prog('senior', [{ el: 'thLo', key: 11.61 }, { el: 'twist3', key: 24.37 }, { el: 'pspin', key: 28.91 }, { el: 'death', key: 37.05 }, { el: 'liftP', key: 46.27 }]),
    champion: prog('champion', [{ el: 'death', key: 6.25 }, { el: 'twist3', key: 18.61 }, { el: 'lift1', key: 28.91 }, { el: 'thLz', key: 43.55 }, { el: 'pspin', key: 47.71 }]),
  },
};
export const SONG_KEYS = Object.keys(SONGS);
export let MUSIC = null, PROGRAMS = null, SONG = null;
/* 曲を選ぶ：MUSIC・PROGRAMS・CONFIG.musicEnd・CONFIG.finalPose をその曲のものにする（ほかのファイルは C.MUSIC などをそのまま読めばよい） */
export function setSong(key, pair = false) {   // pair … ペアのプログラム
  SONG = SONGS[key] ? key : 'carmen';
  const S = SONGS[SONG];
  MUSIC = S.music; PROGRAMS = pair ? PAIR_PROGRAMS[SONG] : S.programs; CONFIG.musicEnd = S.musicEnd; CONFIG.finalPose = S.finalPose;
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
    const end = E.kind === 'jump' ? key + 1.2 : T.after ? key + T.after : Math.min(last ? CONFIG.finalPose - (['plift', 'death', 'pspin'].includes(E.kind) ? .8 : .3) : 99, key + (E.dur || 3));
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
  else if (E.rots) { rot = E.rots[n]; bv = E.bvs[n]; if (fail && E.kind === 'throw') ded = 1; }   // スロージャンプ・ツイストリフト
  else if (E.lv) { level = levelOf(n, need); bv = level ? E.lv[level - 1] : 0; }
  else if (E.stage) { bv = n ? E.stage[n - 1] : 0; if (fail) ded = 1; }
  else bv = ok ? E.bv : 0;
  let goe;
  if (ok) goe = clamp(Math.round(1 + 4 * s) - r.misses, -2, 5);
  else if (part && E.stage) goe = clamp(Math.round(2 * s) - r.misses, -2, 2);   // イナバウアーの「挑戦」「深く美しい」は失敗ではない
  else if (part) goe = clamp(Math.round(-1 + 2 * s) - r.misses - ((E.kind === 'jump' || E.rots) && n <= need - 2 ? 1 : 0), -3, 1);
  else goe = E.kind === 'jump' || E.kind === 'throw' ? -5 : -3;
  const pts = round2(Math.max(0, bv * (1 + goe / 10)));
  return { el: item.el, kind: E.kind, n, need, ok, part, fail, rot, level, bv, goe, pts, ded, speed: s };
}
/* 満点の目安（全部成功・GOE +5・PCS 満点・全問がいちばん速いスピードボーナス） */
export const maxTotal = prog => round2(timeline(prog).reduce((a, it) => { const E = ELEMENTS[it.el]; const bv = E.kind === 'jump' ? JUMP_BV[E.rot] : E.bvs ? E.bvs[E.bvs.length - 1] : E.lv ? E.lv[3] : E.stage ? E.stage[E.stage.length - 1] : E.bv; return a + bv * 1.5 + it.need * CONFIG.speed[0].pts; }, 0) + PROGRAMS[prog].pcs);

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
    // 次に next() で出る歌をのぞく（声の先読み用。出す順は変えない）。オンライン対戦（rng が共通の乱数）では、山が空のときは null
    peek() {
      const d = due.find(x => x.k <= 1 && x.n !== last); if (d) return d.n;
      if (!pool.length) { if (rng !== Math.random) return null; pool = shuffle([...nums], rng); if (pool.length > 1 && pool[pool.length - 1] === last) [pool[0], pool[pool.length - 1]] = [pool[pool.length - 1], pool[0]]; }
      return pool[pool.length - 1];
    },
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
