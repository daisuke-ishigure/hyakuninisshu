/* 百人一首 かるたフィギュアスケート（karuta-figure.html）の画面・音・3D。ルール・プログラム・採点・ライオンの AI は js/karuta-figure-core.js。
   - 曲（ビゼー「カルメン」・ショパン「ノクターン」・チャイコフスキー「花のワルツ」・アルゼンチンタンゴ・チャイコフスキー「白鳥の湖」・ヴィヴァルディ「冬」・モーツァルト「アイネ・クライネ・ナハトムジーク」・ロッシーニ「ウィリアム・テル」序曲・パッヘルベル「カノン」から選んだ曲。core の SONGS）を Web Audio で流し、その再生時刻をゲームの時計にする（タブを離れると曲も時計も止まる）。
   - 技の前に出題パネル（上：技・連続正解・残り時間・上の句、下：下の句の札3枚）。時間は曲の時刻で決まっていて、技は曲のアクセントで行う。
   - 3D（three.js）：屋内のアイスリンク・スポットライト・観客。パンダ（桜をイメージしたピンクの衣装・ミニスカート）かライオン（闘牛士の衣装）を選んですべる。ペアでは2匹で1つの演技をする。オンライン対戦（合言葉）ではもう一方を相手がすべる（game.vs。ライオンのロボットと対戦するモードは 2026-12-26 に削除。ロボットは相手の通信が切れたときの代わりだけ）。
     動きはすべて「曲の時刻 t」と技の結果から決める（choreo）。同じ t なら同じ姿になるので、フレームが落ちても曲とずれない。
   - 20首の決め方・入れ替え・「先に20首を見て覚える」・苦手札の記録は、かるたラグビー（js/karuta-rugby.js）と同じ。
   ?debug を付けると window.KF からテストできる（KF.answer(true) など）。 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import * as C from './karuta-figure-core.js?20261227-05';
import { createPair } from './karuta-figure-pair.js?20261227-13';
import { wireQuit, closeQuit, quitOpen } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';
import { askMode } from './quiz-ask.js?20261226-01';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOBILE = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

/* ── 設定（localStorage） ── */
const OPT_KEY = 'karuta-figure-opt', REC_KEY = 'karuta-figure-record';
const OPT_DEFAULT = { song: 'carmen', chara: 'panda', mode: 'free', prog: 'junior', dir: 'kami', kmr: 'off', sound: 'on', voice: 'on' };   // dir：'kami'＝上の句を見て下の句の札を選ぶ（指示書の出し方）／'shimo'＝逆
const OPT_VALUES = { song: C.SONG_KEYS, chara: ['panda', 'lion'], mode: ['free', 'pair'], prog: C.PROGRAM_KEYS, dir: ['kami', 'shimo'], kmr: ['on', 'off'], sound: ['on', 'off'], voice: ['on', 'off'] };
function readJSON(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } }
const opt = Object.assign({ ...OPT_DEFAULT }, (() => { const v = readJSON(OPT_KEY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })());
Object.keys(OPT_VALUES).forEach(k => { if (!OPT_VALUES[k].includes(opt[k])) opt[k] = OPT_DEFAULT[k]; });
// オンライン対戦の間は、先に入った人の設定（game.net.my）で2人とも遊ぶ。opt は自分の設定のまま残す
const my = k => (game.net ? game.net.my[k] : opt[k]);
const REV = () => my('dir') === 'shimo';
const PAIR = () => my('mode') === 'pair';   // ペア：パンダとライオンが2匹で1つの演技をする（動きは js/karuta-figure-pair.js）
const useSong = () => C.setSong(my('song'), PAIR());   // 曲を選ぶ（ペアのときは、ペアのプログラム）
C.setSong(opt.song, opt.mode === 'pair');
// 記録は曲とプログラムごと（カルメンは前からの記録をそのまま使えるよう、プログラムの名前だけ）
const recKey = p => (PAIR() ? `pair:${C.SONG}:${p}` : C.SONG === 'carmen' ? p : `${C.SONG}:${p}`);
// プレイヤーのキャラクター（パンダかライオン）。対戦の相手はもう一方
/* ── 言語：英語版 karuta-figure_en.html は <html lang="en">（同じ js。札と歌は日本語のまま） ── */
const EN = document.documentElement.lang === 'en', LANG = EN ? 'en' : 'ja';
const NAME = EN ? { panda: 'Panda', lion: 'Lion', pair: 'Pair' } : { panda: 'パンダ', lion: 'ライオン', pair: 'ペア' };
const PAIR_NAME = EN ? 'Panda & Lion' : 'パンダ＆ライオン';
const ME = () => (PAIR() ? 'panda' : my('chara')), RIVAL = () => (ME() === 'lion' ? 'panda' : 'lion');   // ペアでは [0] がパンダ、[1] がライオン

/* ── ことば（EN … 英語版、その下が日本語） ── */
const rotEn = r => (r % 1 ? `${Math.floor(r)}½ rotations` : `${r} rotation${r > 1 ? 's' : ''}`);
const T = EN ? {
  el: {
    single: 'Single Jump', double: 'Double Jump', triple: 'Triple Jump', axel3: 'Triple Axel', quad: 'Quad Jump', axel4: 'Quad Axel',
    upright: 'Upright Spin', sit: 'Sit Spin', camel: 'Camel Spin', combo: 'Combination Spin',
    step: 'Step Sequence', spiral: 'Spiral', spread: 'Spread Eagle', inaba: 'Ina Bauer',
    // ペアの技
    sbs1: 'Side-by-Side Single', sbs2: 'Side-by-Side Double', thS2: 'Throw Double Salchow', thS: 'Throw Triple Salchow', thLo: 'Throw Triple Loop', thLz: 'Throw Triple Lutz',
    twist2: 'Double Twist Lift', twist3: 'Triple Twist Lift', twist4: 'Quad Twist Lift', lift: 'Lift', liftP: 'Pair Lift', lift1: 'One-Hand Lift', death: 'Death Spiral', pspin: 'Pair Spin', pcombo: 'Pair Combination Spin',
  },
  size: { small: 'Small', mid: 'Medium', big: 'Big', super: 'Super' },
  prog: { junior: 'Beginner', senior: 'Intermediate', champion: 'Advanced' },
  progName: { junior: 'Junior Program', senior: 'Senior Program', champion: 'Champion Program' },
  progHint: {
    carmen: {
      junior: 'About 3–5 seconds per question. 7 elements, including jumps, spins and an Ina Bauer.',
      senior: 'About 2.5–3 seconds per question. Includes a triple jump and a step sequence.',
      champion: 'About 2–3.5 seconds per question. Take on a quad axel and a quad jump.',
    },
    nocturne: {
      junior: 'About 2.5–5 seconds per question. 9 elements, including a triple axel and an Ina Bauer.',
      senior: 'About 2.5–3 seconds per question. Includes a triple jump, a triple axel and a step sequence.',
      champion: 'About 2.3–3.5 seconds per question. Take on a quad jump, a quad axel and a triple axel.',
    },
    waltz: {
      junior: 'About 3–5 seconds per question. 7 elements, including an Ina Bauer and a double jump at the climax.',
      senior: 'About 2.5–3 seconds per question. Includes a triple jump and a step sequence, and a triple axel at the climax.',
      champion: 'About 2.3–5 seconds per question. Take on a quad jump and land a quad axel at the climax.',
    },
    tango: {
      junior: 'About 2.5–4 seconds per question. 7 elements, including a spiral and an Ina Bauer, ending with a double jump.',
      senior: 'About 2.5–3 seconds per question. A triple jump, a step sequence on the big accents, and a triple axel at the climax.',
      champion: 'About 2.3–3.7 seconds per question. A quad jump and a combination spin, then a quad axel at the climax.',
    },
    swan: {
      junior: 'About 2.5–4 seconds per question. 8 elements, including an Ina Bauer at the big moment, ending with a camel spin.',
      senior: 'About 2.3–3.5 seconds per question. A triple jump, a triple axel and a step sequence, ending with a combination spin.',
      champion: 'About 2.3–4.5 seconds per question. A quad jump, a quad axel and a swan-like spiral, ending with a combination spin.',
    },
    winter: {
      junior: 'About 3–4 seconds per question. 7 elements, including a spiral and an Ina Bauer, ending with a spread eagle.',
      senior: 'About 2–3.5 seconds per question. A triple jump, a step sequence and a triple axel, ending with an upright spin.',
      champion: 'About 2.2–3.5 seconds per question. A quad jump, a combination spin and a quad axel, ending with a camel spin.',
    },
    mozart: {
      junior: 'About 3–4 seconds per question. 7 elements, including a spiral and an Ina Bauer. A double jump as the full orchestra comes in.',
      senior: 'About 2.5–3 seconds per question. A triple jump and a step sequence, then a triple axel as the full orchestra comes in.',
      champion: 'About 2.3–3 seconds per question. A quad jump, then a quad axel as the full orchestra comes in, ending with a combination spin.',
    },
    tell: {
      junior: 'About 2.5–4 seconds per question. 8 elements set to the galloping rhythm, ending with a spread eagle.',
      senior: 'About 2.5–3 seconds per question. A triple jump and a galloping step sequence, ending with a triple axel.',
      champion: 'About 2.4–3 seconds per question. Land a quad jump just as the gallop begins, then take on a quad axel.',
    },
    canon: {
      junior: 'About 2.7–4 seconds per question. 8 elements that grow with the music, ending with a camel spin.',
      senior: 'About 2.7–3.2 seconds per question. A triple jump and a step sequence, with a triple axel at the climax.',
      champion: 'About 2.4–3 seconds per question. A quad jump, a quad axel at the climax, and a quiet spiral to finish.',
    },
    etude: {
      junior: 'About 2.4–4.3 seconds per question. 8 elements to a gentle melody, with a triple jump at the climax.',
      senior: 'About 2.5–3.4 seconds per question. A triple jump and a step sequence, with a triple axel at the climax.',
      champion: 'About 2.3–3.2 seconds per question. A quad jump and a step sequence, with a quad axel at the climax.',
    },
    moon: {
      junior: 'About 3–4 seconds per question. 6 elements, including a spiral and an Ina Bauer, with a double jump at the climax.',
      senior: 'About 2.5–3 seconds per question. A triple jump and a step sequence, with a triple axel at the climax.',
      champion: 'About 2.3–3 seconds per question. A quad jump and an Ina Bauer, with a quad axel at the climax.',
    },
  },
  pairHint: {
    junior: 'About 3–3.5 seconds per question. A triple throw jump, a double twist lift, a pair lift and a death spiral.',
    senior: 'About 3 seconds per question. A triple throw jump, a triple twist lift and a pair lift.',
    champion: 'About 2.5–3 seconds per question. Take on a throw triple Lutz and a one-hand lift.',
  },
  progFull: p => `${T.prog[p]}: ${T.progName[p]}`,
  mode: { free: 'Free Skating', pair: 'Pairs' },
  need: n => `${n} in a row`,
  rotN: rotEn,
  jumpOf: r => (r === 1 ? 'Single Jump' : r === 2 ? 'Double Jump' : r === 3 ? 'Triple Jump' : r === 3.5 ? 'Triple Axel' : r === 4 ? 'Quad Jump' : r === 4.5 ? 'Quad Axel' : `${r}-rotation jump`),
  res: {
    jumpOk: 'landed!', jumpPart: r => `only ${rotEn(r)}…`, jumpFail: 'Fall…',
    inaba: ['', 'Ina Bauer attempt', 'A deep, beautiful Ina Bauer', 'Special Ina Bauer!'], inabaShort: ['Lost balance', 'Attempt', 'Deep & beautiful', 'Special'],
    lv: l => `Level ${l}`, spinFail: 'The spin fell apart…', stepFail: 'Stumbled…', balFail: 'Lost balance…', ok: 'Clean!', liftFail: 'Couldn’t get off the ice…',
  },
  short: { fall: 'Fall', fail: 'Failed', clean: 'Clean', ok: ' (clean)', lv: l => `Level ${l}`, rot: r => `Landed (${rotEn(r)})` },
  ready: 'Ready! Here comes the element', go: 'Here comes the element', left: s => `${s}s left`, sec: s => `${s}s`,
  streak: (n, need) => `${n} / ${need} in a row`,
  qKami: 'Upper verse', qShimo: 'Lower verse',
  ans: 'Answer:', timeUp: 'Time’s up', spd: 'Speed bonus',
  spdLine: (x) => `${x.fast} × +1.0, ${x.good} × +0.5 (total +${x.bonus.toFixed(1)})`,
  get you() { return NAME[PAIR() ? 'pair' : ME()]; }, get cpu() { return NAME[RIVAL()]; }, tes: 'Technical', pcs: 'Components', ded: 'Deductions', total: 'Total',
  pts: ' pts', ptsOf: x => `${x} pts`, colon: ': ', plus: ' + ', minus: ' − ',
  sub: (pts, bv, goe, ded) => `${pts} pts (base ${bv}, GOE ${goe})${ded ? `  deduction −${ded}` : ''}`,
  start: 'Start skating', musicLoad: 'Loading the music…', loading: 'Loading poems…', loadErr: 'Failed to load. Please reload the page.',
  noWebgl: 'This device can’t display the 3D view.', quitAsk: 'Stop skating?',
  soundOn: '♪ Sound on', soundOff: '♪ Sound off',
  intro: (p, vs) => `${vs ? `${NAME[ME()]} VS ${NAME[RIVAL()]}` : PAIR() ? PAIR_NAME : NAME[ME()]}  ${T.progFull(p)}`, music: { carmen: 'Music: Bizet, “Carmen”', nocturne: 'Music: Chopin, “Nocturne”', waltz: 'Music: Tchaikovsky, “Waltz of the Flowers”', tango: 'Music: Argentine Tango', swan: 'Music: Tchaikovsky, “Swan Lake”', winter: 'Music: Vivaldi, “Winter” from The Four Seasons', mozart: 'Music: Mozart, “Eine kleine Nachtmusik”', tell: 'Music: Rossini, “William Tell” Overture', canon: 'Music: Pachelbel, “Canon in D”', etude: 'Music: Chopin, Étude Op. 10, No. 3 (“Tristesse”)', moon: 'Music: Debussy, “Clair de Lune”' },
  end: 'Finished!', kc: 'Kiss and Cry',
  rank: 'Rank', rec: (b) => `Best ${b.toFixed(2)} pts`, noRec: 'no record yet.',
  recLine: (p, R) => `${T.prog[p]} record: <b>${R.best.toFixed(2)}</b> pts`, recNone: p => `${T.prog[p]}: ${T.noRec}`,
  stats: ['Accuracy', 'Avg. answer time', 'Clean elements', 'Failed elements', 'Best streak', 'Questions answered'],
  table: ['Element', 'Result', 'Base', 'GOE', 'Score'],
  get win() { return `The ${NAME[ME()]} wins!`; }, get lose() { return `The ${NAME[RIVAL()]} wins`; }, draw: 'A tie!',
  best: 'New personal best!',
  missed: 'Poems you missed (tap to open the poem page)', noMiss: 'No mistakes. Well done!',
  okList: 'Clean elements', ngList: 'Failed elements (including partly done)', none: 'None', listSep: ', ',
  studyNote: { kami: 'Look at the right card (upper verse) and choose the left card (lower verse).', shimo: 'Look at the right card (lower verse) and choose the left card (upper verse).' },
  lead: { kami: 'Look at the upper verse and choose its lower-verse card from 3.', shimo: 'Look at the lower-verse card and choose its upper verse from 3.' },
  net: {
    wait: w => `Waiting with the password “${w}”…`, joining: 'Connecting…', ready: 'Getting ready…', readyWait: 'Waiting for your opponent to get ready…', empty: 'Enter a password.', copied: 'Link copied', invite: w => `Let’s play Hyakunin Isshu figure skating! Password: ${w}`,
    fail: { full: 'Two other players are already using this password. Please try another one.', version: 'One of you has an old version of the page open. Please both reload the page.', error: 'Could not connect. Please check your connection and try again.' },
    away: 'Your opponent lost connection. Waiting…', gone: 'Your opponent left. A robot is skating instead', waitRes: 'Waiting for your opponent’s score…',
    rec: 'Online matches are not counted in your record.', again: 'Skate again', againWait: 'Waiting for your opponent…', quitAsk: 'Quit? A robot will skate on in your place.', invited: 'The password is filled in. Press “Play with a password”.',
  },
  weakIn: n => `${n} of these poem${n > 1 ? 's are' : ' is'} your weak card${n > 1 ? 's' : ''} (orange frame).`, weakTag: 'Weak card', swapped: n => `Switched to ${n} different poems.`,
  no: (n, name) => `${n}. ${name}`, stamp: 'Correct', board: 'KARUTA FIGURE',
} : {
  el: {
    single: 'シングルジャンプ', double: 'ダブルジャンプ', triple: 'トリプルジャンプ', axel3: 'トリプルアクセル', quad: '4回転ジャンプ', axel4: '4回転半ジャンプ',
    upright: 'アップライトスピン', sit: 'シットスピン', camel: 'キャメルスピン', combo: 'コンビネーションスピン',
    step: 'ステップシークエンス', spiral: 'スパイラル', spread: 'スプレッドイーグル', inaba: 'イナバウアー',
    // ペアの技
    sbs1: '2人でシングルジャンプ', sbs2: '2人でダブルジャンプ', thS2: 'スロー・ダブルサルコウ', thS: 'スロー・トリプルサルコウ', thLo: 'スロー・トリプルループ', thLz: 'スロー・トリプルルッツ',
    twist2: 'ダブルツイストリフト', twist3: 'トリプルツイストリフト', twist4: '4回転ツイストリフト', lift: 'リフト', liftP: 'ペアリフト', lift1: '片手リフト', death: 'デススパイラル', pspin: 'ペアスピン', pcombo: 'ペアコンビネーションスピン',
  },
  size: { small: '小技', mid: '中技', big: '大技', super: '超大技' },
  prog: { junior: '初級', senior: '中級', champion: '上級' },
  progName: { junior: 'ジュニアプログラム', senior: 'シニアプログラム', champion: 'チャンピオンプログラム' },
  progHint: {
    carmen: {
      junior: '1問あたり約3〜5秒。ジャンプ・スピン・イナバウアーなど7つの技。',
      senior: '1問あたり約2.5〜3秒。トリプルジャンプとステップシークエンスが入ります。',
      champion: '1問あたり約2〜3.5秒。4回転半と4回転のジャンプに挑みます。',
    },
    nocturne: {
      junior: '1問あたり約2.5〜5秒。トリプルアクセル・イナバウアーなど9つの技。',
      senior: '1問あたり約2.5〜3秒。トリプルジャンプ・トリプルアクセル・ステップシークエンスが入ります。',
      champion: '1問あたり約2.3〜3.5秒。4回転と4回転半のジャンプ、トリプルアクセルに挑みます。',
    },
    waltz: {
      junior: '1問あたり約3〜5秒。イナバウアーなど7つの技。最後はクライマックスでダブルジャンプ。',
      senior: '1問あたり約2.5〜3秒。トリプルジャンプとステップシークエンス、最後はクライマックスでトリプルアクセル。',
      champion: '1問あたり約2.3〜5秒。4回転ジャンプに挑み、最後はクライマックスで4回転半。',
    },
    tango: {
      junior: '1問あたり約2.5〜4秒。スパイラル・イナバウアーなど7つの技。最後はダブルジャンプ。',
      senior: '1問あたり約2.5〜3秒。トリプルジャンプ、強い音に合わせたステップシークエンス、最後はトリプルアクセル。',
      champion: '1問あたり約2.3〜3.7秒。4回転ジャンプとコンビネーションスピン、最後は4回転半に挑みます。',
    },
    swan: {
      junior: '1問あたり約2.5〜4秒。いちばん大きな所でイナバウアーなど8つの技。最後はキャメルスピン。',
      senior: '1問あたり約2.3〜3.5秒。トリプルジャンプ・トリプルアクセル・ステップシークエンス、最後はコンビネーションスピン。',
      champion: '1問あたり約2.3〜4.5秒。4回転と4回転半のジャンプ、白鳥のようなスパイラル、最後はコンビネーションスピン。',
    },
    winter: {
      junior: '1問あたり約3〜4秒。スパイラル・イナバウアーなど7つの技。最後はスプレッドイーグル。',
      senior: '1問あたり約2〜3.5秒。トリプルジャンプ・ステップシークエンス・トリプルアクセル、最後はアップライトスピン。',
      champion: '1問あたり約2.2〜3.5秒。4回転ジャンプ・コンビネーションスピン・4回転半、最後はキャメルスピン。',
    },
    mozart: {
      junior: '1問あたり約3〜4秒。スパイラル・イナバウアーなど7つの技。曲が一気に大きくなる所でダブルジャンプ。',
      senior: '1問あたり約2.5〜3秒。トリプルジャンプとステップシークエンス、曲が一気に大きくなる所でトリプルアクセル。',
      champion: '1問あたり約2.3〜3秒。4回転ジャンプ、曲が一気に大きくなる所で4回転半、最後はコンビネーションスピン。',
    },
    tell: {
      junior: '1問あたり約2.5〜4秒。馬がかけるようなリズムに乗って8つの技。最後はスプレッドイーグル。',
      senior: '1問あたり約2.5〜3秒。トリプルジャンプ、リズムに乗ったステップシークエンス、最後はトリプルアクセル。',
      champion: '1問あたり約2.4〜3秒。リズムが始まる瞬間に4回転ジャンプで着氷。4回転半にも挑みます。',
    },
    canon: {
      junior: '1問あたり約2.7〜4秒。曲といっしょに少しずつ大きくなる8つの技。最後はキャメルスピン。',
      senior: '1問あたり約2.7〜3.2秒。トリプルジャンプとステップシークエンス、いちばん盛り上がる所でトリプルアクセル。',
      champion: '1問あたり約2.4〜3秒。4回転ジャンプ、いちばん盛り上がる所で4回転半、最後は静かにスパイラル。',
    },
    etude: {
      junior: '1問あたり約2.4〜4.3秒。やさしい旋律に合わせた8つの技。いちばん盛り上がる所でトリプルジャンプ。',
      senior: '1問あたり約2.5〜3.4秒。トリプルジャンプとステップシークエンス、いちばん盛り上がる所でトリプルアクセル。',
      champion: '1問あたり約2.3〜3.2秒。4回転ジャンプとステップシークエンス、いちばん盛り上がる所で4回転半。',
    },
    moon: {
      junior: '1問あたり約3〜4秒。スパイラル・イナバウアーなど6つの技。いちばん盛り上がる所でダブルジャンプ。',
      senior: '1問あたり約2.5〜3秒。トリプルジャンプとステップシークエンス、いちばん盛り上がる所でトリプルアクセル。',
      champion: '1問あたり約2.3〜3秒。4回転ジャンプとイナバウアー、いちばん盛り上がる所で4回転半。',
    },
  },
  pairHint: {
    junior: '1問あたり約3〜3.5秒。スロー・トリプルジャンプ、ダブルツイストリフト、ペアリフト、デススパイラルなど。',
    senior: '1問あたり約3秒。スロージャンプもツイストリフトもトリプルになります。ペアリフトも。',
    champion: '1問あたり約2.5〜3秒。スロー・トリプルルッツと片手リフトに挑みます。',
  },
  progFull: p => `${T.prog[p]}「${T.progName[p]}」`,
  mode: { free: 'フリースケーティング', pair: 'ペア' },
  need: n => `${n}問連続`,
  rotN: r => (r % 1 ? `${Math.floor(r)}回転半` : `${r}回転`),
  jumpOf: r => (r === 1 ? 'シングルジャンプ' : r === 2 ? 'ダブルジャンプ' : r === 3 ? 'トリプルジャンプ' : r === 3.5 ? 'トリプルアクセル' : r === 4 ? '4回転ジャンプ' : r === 4.5 ? '4回転半ジャンプ' : `${r}回転ジャンプ`),
  res: {
    jumpOk: '成功！', jumpPart: r => `${r}回転に…`, jumpFail: '転倒…',
    inaba: ['', 'イナバウアーに挑戦', '深く美しいイナバウアー', 'スペシャルイナバウアー！'], inabaShort: ['バランスをくずした', '挑戦', '深く美しい', 'スペシャル'],
    lv: l => `レベル${l}`, spinFail: 'スピンがくずれた…', stepFail: 'つまずいた…', balFail: 'バランスをくずした…', ok: '成功！', liftFail: '上がらなかった…',
  },
  short: { fall: '転倒', fail: '失敗', clean: '成功', ok: '（成功）', lv: l => `レベル${l}`, rot: r => `成功（${T.rotN(r)}）` },
  ready: '準備OK！　技に入ります', go: '技に入ります', left: s => `あと${s}秒`, sec: s => `${s}秒`,
  streak: (n, need) => `連続正解 ${n} / ${need}`,
  qKami: '上の句', qShimo: '下の句',
  ans: '正解は', timeUp: '時間切れ', spd: 'スピードボーナス',
  spdLine: (x) => `${x.fast}回 +1.0・${x.good}回 +0.5（合計 +${x.bonus.toFixed(1)}点）`,
  get you() { return NAME[PAIR() ? 'pair' : ME()]; }, get cpu() { return NAME[RIVAL()]; }, tes: '技術点', pcs: '演技構成点', ded: '減点', total: '総合得点',
  pts: '点', ptsOf: x => `${x}点`, colon: '：', plus: ' ＋ ', minus: ' − ',
  sub: (pts, bv, goe, ded) => `${pts}点（基礎点 ${bv}・出来栄え ${goe}）${ded ? `　減点 −${ded}` : ''}`,
  start: '演技スタート', musicLoad: '曲を読み込み中…', loading: '歌を読み込み中…', loadErr: '読み込みに失敗しました。ページを読み込み直してください。',
  noWebgl: 'この端末では3Dの画面を表示できません。', quitAsk: '演技をやめますか？',
  soundOn: '♪ 音あり', soundOff: '♪ 音なし',
  intro: (p, vs) => `${vs ? `${NAME[ME()]} VS ${NAME[RIVAL()]}` : PAIR() ? PAIR_NAME : NAME[ME()]}　${T.progFull(p)}`, music: { carmen: '曲：ビゼー「カルメン」', nocturne: '曲：ショパン「ノクターン」', waltz: '曲：チャイコフスキー「花のワルツ」', tango: '曲：アルゼンチンタンゴ', swan: '曲：チャイコフスキー「白鳥の湖」', winter: '曲：ヴィヴァルディ「四季」より「冬」', mozart: '曲：モーツァルト「アイネ・クライネ・ナハトムジーク」', tell: '曲：ロッシーニ「ウィリアム・テル」序曲', canon: '曲：パッヘルベル「カノン」', etude: '曲：ショパン「別れの曲」', moon: '曲：ドビュッシー「月の光」' },
  end: '演技終了！', kc: 'キス・アンド・クライ',
  rank: 'ランク', rec: (b) => `ベスト ${b.toFixed(2)}点`, noRec: 'まだ記録はありません。',
  recLine: (p, R) => `${T.prog[p]}の記録：<b>${R.best.toFixed(2)}</b>点`, recNone: p => `${T.prog[p]}は、${T.noRec}`,
  stats: ['正答率', '平均回答時間', '成功した技', '失敗した技', '最高連続正解', '答えた数'],
  table: ['技', '結果', '基礎点', '出来栄え', '得点'],
  get win() { return `${NAME[ME()]}の勝ち！`; }, get lose() { return `${NAME[RIVAL()]}の勝ち`; }, draw: '同点！',
  best: '自己ベスト更新！',
  missed: 'まちがえた歌（タップで歌のページへ）', noMiss: 'まちがえた歌はありません。お見事！',
  okList: '成功した技', ngList: '失敗した技（一部成功をふくむ）', none: 'なし', listSep: '、',
  studyNote: { kami: '右の札（上の句）を見て、左の札（下の句）を選びます。', shimo: '右の札（下の句）を見て、左の札（上の句）を選びます。' },
  lead: { kami: '上の句を見て、下の句の札を3枚から選びます。', shimo: '下の句の札を見て、上の句を3つから選びます。' },
  net: {
    wait: w => `合言葉「${w}」で、相手を待っています…`, joining: 'つないでいます…', ready: '準備しています…', readyWait: '相手の準備を待っています…', empty: '合言葉を入れてください。', copied: 'リンクをコピーしました', invite: w => `百人一首 かるたフィギュアスケートで対戦しよう！ 合言葉：${w}`,
    fail: { full: 'この合言葉は、ほかの2人が使っています。別の合言葉にしてください。', version: 'どちらかのページが古いようです。2人ともページを読み込み直してください。', error: 'つながりませんでした。通信を確かめて、もう一度お試しください。' },
    away: '相手の通信が切れました。待っています…', gone: '相手がいなくなったので、ロボットが代わっています', waitRes: '相手の得点を待っています…',
    rec: 'オンライン対戦は、成績に数えません。', again: 'もう一度対戦する', againWait: '相手の返事を待っています…', quitAsk: '演技をやめますか？ あなたの代わりにロボットが続けます。', invited: '招待された合言葉が入っています。「合言葉で対戦」を押してください。',
  },
  weakIn: n => `このうち${n}首が、あなたの苦手札です（オレンジの枠）。`, weakTag: '苦手札', swapped: n => `別の${n}首に入れ替えました。`,
  no: (n, name) => `${n}番　${name}`, stamp: '正解', board: 'かるたフィギュア',
};
const elName = k => T.el[k];

/* ── 歌のデータ（かるたラグビーと同じ） ── */
let SONGS = null;
const ALL = Array.from({ length: 100 }, (_, i) => i + 1);
const songOf = n => SONGS[n - 1];
const poetOf = s => (EN ? s.name_en : s.name);
const poemPage = n => `${n}${EN ? '_en' : ''}.html`;
const plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
async function loadData() {
  const r = await fetch('js/hyakunin.json?20261212-01');
  if (!r.ok) throw new Error(r.status);
  const d = await r.json();
  SONGS = ALL.map(n => { const s = d[String(n)]; return { n, yomihuda: s.yomihuda, torihuda: s.torihuda, kimariji: s.kimariji || '', name: plain(s.name), name_en: s.name_en || plain(s.name), modern_en: s.modern_en || '' }; });
}
const kanaLines = n => songOf(n).yomihuda.split('<br>');
const kanaKami = n => kanaLines(n).slice(0, 3).join('　');
const kanaShimo = n => kanaLines(n).slice(3).join('　');
const kamiLines = n => kanaLines(n).slice(0, 3);
const longest = ls => Math.max(...ls.map(l => [...l].length));
const kanaKamiHTML = n => { const cs = [...kanaKami(n)], k = [...(songOf(n).kimariji || '')].length; return `<span class="fg-kmr">${cs.slice(0, k).join('')}</span>${cs.slice(k).join('')}`; };
function kamiVertHTML(n, red = true) {   // 縦書きの上の句。決まり字は赤（問題・答えの札では、設定「決まり字を赤くする」がオンのときだけ）
  let k = red ? [...(songOf(n).kimariji || '')].length : 0;
  return kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="fg-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }).join('<br>');
}

// 出題する20首（かるたラグビーと同じ。「別の20首に入れ替える」まで同じ歌が出る）
const SET_N = C.CONFIG.setSize;
if (!Array.isArray(opt.met)) opt.met = [];
opt.met = [...new Set(opt.met.filter(n => ALL.includes(n)))];
const KA = () => window.KarutaAnalysis;
const weakNums = () => { const ka = KA(); return ka && ka.weakList ? ka.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; };
// 新しい20首：苦手札 → まだ出会っていない歌 → 出会った歌 → 今の20首 の順に選ぶ
const newSet = (now = []) => {
  const weak = weakNums(), rest = ALL.filter(n => !now.includes(n) && !weak.includes(n));
  return [...weak, ...C.shuffle(rest.filter(n => !opt.met.includes(n))), ...C.shuffle(rest.filter(n => opt.met.includes(n))), ...C.shuffle(now.filter(n => !weak.includes(n)))].slice(0, SET_N);
};
if (!Array.isArray(opt.set) || opt.set.length !== SET_N || new Set(opt.set).size !== SET_N || !opt.set.every(n => ALL.includes(n))) opt.set = newSet();
saveJSON(OPT_KEY, opt);

/* ── 音：曲（SONGS の file）と効果音（Web Audio で作る音と、FILE_SND のファイル：拍手・ジャンプ・着氷・転倒・観客の落胆） ── */
let ac = null, master = null, sfx = null, musicGain = null, noiseBuf = null, musicBuf = null, musicSrc = null;
// 曲は選んだものだけ読む（はじめは前に選んだ曲。ほかの曲は、選んだときに読み始める）。デコードした曲はとっておく
const musicArr = {}, musicDec = {}, musicGet = {};
function fetchMusic(k) {
  if (!musicGet[k]) musicGet[k] = fetch(C.SONGS[k].file).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => { musicArr[k] = a; }).catch(() => {});
  return musicGet[k];
}
fetchMusic(opt.song);
function initAudio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC(); master = ac.createGain();
    // いちばん大きい所だけをおさえる（着氷の音を大きくしても、曲と重なって音が割れないように）
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -3; lim.knee.value = 3; lim.ratio.value = 12; lim.attack.value = .003; lim.release.value = .15;
    master.connect(lim); lim.connect(ac.destination);
    sfx = ac.createGain(); sfx.gain.value = .55; sfx.connect(master);
    musicGain = ac.createGain(); musicGain.gain.value = .9; musicGain.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    loadFiles();
  }
  setMute();
  if (ac.state === 'suspended' && !document.hidden) ac.resume();
}
// 出題のモード：ふつう・音なし（js/quiz-ask.js）
const quizAsk = askMode({ quiz: 'fg-quiz', body: 'fg-qbody', opt, heard: () => !!ac && opt.sound !== 'off', now: () => performance.now(), layout: () => layout(), song: n => songOf(n), rev: () => REV(), slim: null });
// 曲が聞こえなくなるので、このゲームだけ歌は読み上げない（音のみのモードもない）
const setMute = () => { if (master) master.gain.value = opt.sound === 'on' ? 1 : 0; };
async function decodeMusic() {   // いま選んでいる曲（C.SONG）を musicBuf に
  const k = C.SONG;
  if (!ac) return (musicBuf = null);
  if (!musicDec[k]) {
    await fetchMusic(k);
    if (musicArr[k]) { try { musicDec[k] = await ac.decodeAudioData(musicArr[k].slice(0)); } catch (e) { /* 曲なしで遊ぶ（時計は performance.now） */ } }
  }
  return (musicBuf = musicDec[k] || null);
}
// 音のファイル：[ファイル名, 音量, キャッシュバスター]。ジャンプ・着氷・転倒はユーザー指定のファイル（読めなかったときは合成の音）
const FILE_SND = { applause: ['applause', .7, '20261214-01'], jump: ['jump', .9, '20261219-01'], landing: ['landing', 1.1, '20261219-01'], fall: ['fall-down', 1, '20261219-01'], aww: ['crowd-disappointment', .9, '20261219-01'],
  // 拍手：うまくいった程度で使い分ける。middle は最初の約1.1秒が無音なので skip から鳴らす。big は音がとても大きい（ずっと最大の音量）ので音量を下げる
  clapM: ['middle-applause', 1.2, '20261219-01', 1.05], clapB: ['big-applause', .3, '20261219-01', 0] };
const FALL_LEAD = .28;   // fall-down.mp3 は氷にぶつかる音が 0.3〜0.6 秒目にあるので、着氷の時刻より少し前から鳴らす
const fileBuf = {};
function loadFiles() {
  Object.entries(FILE_SND).forEach(([k, [f, , v]]) => {
    fetch(`sound/${f}.mp3?${v}`).then(r => r.arrayBuffer()).then(a => ac.decodeAudioData(a)).then(buf => { fileBuf[k] = buf; }).catch(() => {});
  });
}
const audible = () => ac && ac.state === 'running' && opt.sound === 'on';
function playFile(k, vol = 1, rate = 1, dur = 0) {   // dur … その秒数で終わる（最後の .8 秒で小さくする）。0 ならファイルの最後まで
  if (!audible() || !fileBuf[k]) return false;
  const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime, v = FILE_SND[k][1] * vol;
  s.buffer = fileBuf[k]; s.playbackRate.value = rate; g.gain.setValueAtTime(v, t);
  if (dur) { g.gain.setValueAtTime(v, t + Math.max(0, dur - .8)); g.gain.linearRampToValueAtTime(0, t + dur); }
  s.connect(g); g.connect(sfx); s.start(t, FILE_SND[k][3] || 0); if (dur) s.stop(t + dur + .05);
  return true;
}
function tone(freq, dur, { type = 'sine', vol = .15, at = 0, to = null } = {}) {
  if (!audible()) return;
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
  o.connect(g); g.connect(sfx); o.start(t); o.stop(t + dur + .05);
}
function noise(dur, { vol = .2, at = 0, freq = 1200, q = .8, to = null, type = 'bandpass', attack = .005 } = {}) {
  if (!audible()) return;
  const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur); f.Q.value = q;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0008, t + dur);
  s.connect(f); f.connect(g); g.connect(sfx); s.start(t, Math.random()); s.stop(t + dur + .05);
}
/* 刃が氷を削る音：ざらざらしたシャーッという音。細かい強弱を乱数でつけて、氷の表面のざらつきを出す。
   vol … 大きさ（ユーザー要望 2026-12-24：大きめに。まとめて変えるときは CARVE）、low … 低いガリッという成分の割合、hi → lo … 音の明るさの変化 */
const CARVE = 1;
function carve(dur, vol, { at = 0, hi = 5200, lo = 2800, low = .35, attack = .012 } = {}) {
  if (!audible()) return;
  const t = ac.currentTime + at, n = Math.max(8, Math.round(dur * 140)), cv = new Float32Array(n);
  for (let i = 0; i < n; i++) { const q = i / (n - 1) * dur; cv[i] = vol * CARVE * Math.min(1, q / attack) * Math.pow(1 - i / (n - 1), 1.3) * (.5 + .5 * Math.random()); }
  cv[0] = cv[n - 1] = 0;
  const s = ac.createBufferSource(), g = ac.createGain(), h = ac.createBiquadFilter(), k = ac.createBiquadFilter(), b = ac.createBiquadFilter(), bg = ac.createGain();
  s.buffer = noiseBuf; s.loop = true; g.gain.setValueCurveAtTime(cv, t, dur);
  h.type = 'highpass'; h.frequency.value = 2000; k.type = 'peaking'; k.Q.value = .9; k.gain.value = 9; k.frequency.setValueAtTime(hi, t); k.frequency.exponentialRampToValueAtTime(lo, t + dur);
  b.type = 'bandpass'; b.frequency.value = 850; b.Q.value = 1.1; bg.gain.value = low * 2.2;
  s.connect(h); h.connect(k); k.connect(g); s.connect(b); b.connect(bg); bg.connect(g); g.connect(sfx);
  s.start(t, Math.random()); s.stop(t + dur + .03);
}
const SND = {
  select: () => tone(880, .06, { type: 'triangle', vol: .08 }),
  ok: () => { tone(1318, .12, { vol: .16 }); tone(1975, .2, { vol: .12, at: .07 }); },
  fast: () => { tone(2637, .12, { vol: .07, at: .14 }); tone(3136, .18, { vol: .06, at: .21 }); },   // スピードボーナス +1.0 のきらり
  ng: () => { tone(196, .28, { type: 'square', vol: .07 }); tone(185, .28, { type: 'square', vol: .05, at: .02 }); },
  ready: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, .25, { type: 'triangle', vol: .12, at: i * .06 })),
  tick: () => tone(1500, .04, { type: 'square', vol: .05 }),
  jump: () => { if (!playFile('jump')) SND.whoosh(); },
  landing: () => { if (!playFile('landing')) SND.land(); },
  whoosh: () => noise(.35, { vol: .22, freq: 600, to: 2600, q: 1.2 }),
  land: () => {   // 着氷：大きく。低い「ドン」・体が氷に乗る音・エッジが氷をけずる長い「シャーッ」
    tone(110, .28, { vol: .75, to: 45 }); tone(70, .35, { type: 'triangle', vol: .45 });
    noise(.22, { vol: .7, freq: 500, q: .6, type: 'lowpass' });
    noise(.7, { vol: .9, freq: 4500, to: 2500, q: .7, type: 'highpass' });
  },
  fall: () => { tone(70, .3, { type: 'triangle', vol: .3 }); noise(.6, { vol: .25, freq: 3000, to: 800, q: .6 }); noise(.8, { vol: .12, freq: 300, q: .5, at: .1 }); },
  spin: dur => { noise(dur, { vol: .1, freq: 2400, to: 3800, q: 3, attack: .2 }); },
  swish: (k = 0, vol = 1) => {   // スピンの1回転ごとの「ヒュッ」：風を切る音。k が大きいほど少し高く（ジャンプは jump.mp3 があるので鳴らさない）
    noise(.16, { vol: .32 * vol, freq: 700 + 120 * k, to: 2600 + 200 * k, q: 1.4, attack: .04 });
    noise(.1, { vol: .12 * vol, freq: 5000, q: .8, type: 'highpass', attack: .02, at: .03 });
  },
  scrape: () => carve(.24, .42, { low: .15 }),   // ステップのターン
  toe: () => carve(.13, .95, { hi: 3400, lo: 2200, low: 1, attack: .003 }),   // トウピックを氷に突く「ガッ」
  edge: () => carve(.24, .75, { attack: .08, low: .5 }),                      // アクセルの踏み切り：エッジで削りながら
  push: () => carve(.2, .5, { low: .5 }),                                     // けって浮く
  skid: (dur, vol) => carve(dur, vol, { low: .45 }),                          // 着氷のあと流れる「シャーッ」・転倒のすべり
  success: () => { [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, .45, { vol: .1, at: i * .07 })); },
  // 技の拍手：うまくいった程度で。2 … 大技・超大技の成功、出来栄え +4 以上の成功 → 大きな拍手 ／ 1 … ほかの成功、イナバウアーの「深く美しい」など出来栄え +1 以上 → ふつうの拍手 ／ 0 … なし
  clap: lv => { if (lv >= 2) { if (!playFile('clapB', 1, 1, 3.2)) playFile('applause', .8); } else if (lv === 1) { if (!playFile('clapM', 1, 1, 2.6)) playFile('applause', .5); } },
  part: () => tone(660, .3, { type: 'triangle', vol: .1 }),
  aww: () => { if (!playFile('aww')) SND.ooh(); },   // 大きな失敗のときだけ観客の「あぁ〜…」：転倒・イナバウアーでバランスをくずす・スピンがくずれる（ユーザー指定。1問ごとのまちがいや回転不足では鳴らさない）
  ooh: () => { noise(1.2, { vol: .14, freq: 380, to: 260, q: 2, attack: .25 }); },
};
function startMusic() {
  if (!ac || !musicBuf) return false;
  stopMusic();
  musicGain.gain.value = .9 * (C.SONGS[C.SONG].gain || 1);   // 小さく録音された曲は gain で上げる
  musicSrc = ac.createBufferSource(); musicSrc.buffer = musicBuf; musicSrc.connect(musicGain);
  clock.t0 = ac.currentTime + .05; musicSrc.start(clock.t0); smooth.ok = false;
  return true;
}
function stopMusic() { if (musicSrc) { try { musicSrc.stop(); } catch (e) { /* もう止まっている */ } musicSrc.disconnect(); musicSrc = null; } }

/* ── 時計：曲の時刻（秒）。曲がないとき（音を出せない端末）は performance.now で進める。タブを離れると止まる ── */
const clock = { mode: 'none', t0: 0, p0: 0, pausedAt: null, paused: 0 };
function clockStart() {
  if (ac && musicBuf && startMusic()) { clock.mode = 'audio'; return; }
  clock.mode = 'perf'; clock.p0 = performance.now(); clock.paused = 0; clock.pausedAt = document.hidden || (quitOpen() && !game.net) ? performance.now() : null;
}
// ac.currentTime は端末によって 10〜40ms ずつ飛び飛びに進むので、そのまま使うと動きがカクつく。
// performance.now() で前に進め、音楽の時刻へ少しずつ寄せる（大きくずれたときだけ合わせ直す）
// 1フレームの中では、画面が書きかわる時刻（requestAnimationFrame の時刻 frameAt）を使う。処理がいつ始まったかのゆれが、動きに出ないように
const smooth = { t: 0, p: 0, ok: false, n: 0 };
let frameAt = null;
function mt() {
  if (clock.mode === 'audio') {
    const raw = ac.currentTime - clock.t0, now = performance.now();
    if (ac.state !== 'running') { smooth.ok = false; return raw; }
    if (!smooth.ok) { smooth.t = raw; smooth.p = now; smooth.ok = true; smooth.n = 0; return raw; }
    const diff = raw - (smooth.t + (now - smooth.p) / 1000), at = frameAt ?? now;
    if (Math.abs(diff) > .12) { smooth.t = raw; smooth.p = now; smooth.n = 0; }   // 大きくずれた：合わせ直す
    else { const e = Math.max(0, now - smooth.p); smooth.n += e; smooth.t += e / 1000 + diff * Math.min(1, e / (smooth.n < 1500 ? 400 : 2500)); smooth.p = now; }   // はじめは早く、そのあとはゆっくり寄せる
    return smooth.t + (at - now) / 1000;
  }
  if (clock.mode === 'perf') return ((clock.pausedAt ?? performance.now()) - clock.p0 - clock.paused) / 1000;
  return -1;
}
function pauseGame() { if (ac) ac.suspend(); if (clock.mode === 'perf' && clock.pausedAt == null) clock.pausedAt = performance.now(); }
function resumeGame() { if (ac && document.body.classList.contains('game-active')) ac.resume(); if (clock.pausedAt != null) { clock.paused += performance.now() - clock.pausedAt; clock.pausedAt = null; } }
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); else resumeGame(); });

/* ── 3D：屋内のアイスリンク ── */
const RX = 15, RZ = 7.5, RC = 3.6;                 // リンクの半分の長さ・半分の幅・角の丸み（パンダの背の高さは約1.25）
const TRACK = { A: 10.4, B: 4.4, W: .7 };           // すべる道すじ（だ円に少し波をつけた）
const SPEED = 3.7;                                   // すべる速さ（1秒に進む長さ）
let renderer = null, scene = null, camera = null, reflector = null;
const mats = {};
const skaters = [];                                  // [0] プレイヤー（パンダかライオン）、[1] 対戦の相手
const spots = [];                                    // 追いかけるスポットライト（光と、光の筋）
let sweep = [], crowdFlash = null, board = null, boardCtx = null, trackCtx = null, trackTex = null;
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function roundRect(shape, rx, rz, r, hole = false) {
  const s = hole ? new THREE.Path() : shape;
  s.moveTo(-rx + r, -rz); s.lineTo(rx - r, -rz); s.quadraticCurveTo(rx, -rz, rx, -rz + r); s.lineTo(rx, rz - r); s.quadraticCurveTo(rx, rz, rx - r, rz);
  s.lineTo(-rx + r, rz); s.quadraticCurveTo(-rx, rz, -rx, rz - r); s.lineTo(-rx, -rz + r); s.quadraticCurveTo(-rx, -rz, -rx + r, -rz);
  return s;
}
const rrShape = (rx, rz, r) => roundRect(new THREE.Shape(), rx, rz, r);
function ringGeo(rx, rz, r, w, h) {   // リンクのまわりの輪（フェンス・観客席の段）：外 rx+w、内 rx。高さ h（y の上へ）
  const s = rrShape(rx + w, rz + w, r + w); s.holes.push(roundRect(null, rx, rz, r, true));
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 10 }); g.rotateX(-Math.PI / 2); return g;
}
function planeUV(g) {   // 形の座標からリンク全体の UV（左上が x −RX・z −RZ）
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + RX) / (2 * RX), (p.getY(i) + RZ) / (2 * RZ));
  uv.needsUpdate = true; return g;
}
function iceTexture() {   // 氷のもよう：うすい青みの白・赤い中心線・青い線・円（うすく）・細かいけずれ
  return canvasTex(2048, 1024, (g, w, h) => {
    g.fillStyle = 'rgba(236,244,251,.8)'; g.fillRect(0, 0, w, h);
    const X = x => (x + RX) / (2 * RX) * w, Z = z => (z + RZ) / (2 * RZ) * h, S = w / (2 * RX);
    g.globalAlpha = .55;
    g.fillStyle = '#c8102e'; g.fillRect(X(-.1), 0, .2 * S, h);
    g.fillStyle = '#2d5fb8'; [-4.6, 4.6].forEach(x => g.fillRect(X(x) - .14 * S, 0, .28 * S, h));
    g.fillStyle = '#c8102e'; [-12.4, 12.4].forEach(x => g.fillRect(X(x) - .04 * S, Z(-RZ + .9), .08 * S, Z(RZ - .9) - Z(-RZ + .9)));
    g.strokeStyle = '#2d5fb8'; g.lineWidth = .1 * S; g.beginPath(); g.arc(X(0), Z(0), 2.6 * S, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#c8102e'; [[-9.5, -3.6], [-9.5, 3.6], [9.5, -3.6], [9.5, 3.6]].forEach(([x, z]) => { g.beginPath(); g.arc(X(x), Z(z), 2.1 * S, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#c8102e'; g.beginPath(); g.arc(X(x), Z(z), .2 * S, 0, Math.PI * 2); g.fill(); });
    g.globalAlpha = 1;
    // 真ん中に、時雨の百人一首の文字（氷の下にうすく）
    g.save(); g.translate(X(0), Z(0)); g.globalAlpha = .13; g.fillStyle = '#7a1730'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${1.1 * S}px "Noto Serif JP", serif`; g.fillText('時雨の百人一首', 0, 0); g.restore();
    // けずれ
    g.globalAlpha = .1; g.strokeStyle = '#8fa3b8'; g.lineWidth = 1.2;
    for (let i = 0; i < 260; i++) { const x = Math.random() * w, y = Math.random() * h, a = Math.random() * Math.PI, r = 40 + Math.random() * 220; g.beginPath(); g.arc(x, y, r, a, a + .3 + Math.random() * .8); g.stroke(); }
    g.globalAlpha = 1;
  });
}
// フェンスの広告：板（幅 pw × 高さ ph）と同じ縦横比の画像を作り、文字は変形させずに「a　b」を整数回、均等にならべる（端で文字が切れない）
function adTexture(a, b, bg, ca, cb, pw, ph) {
  const ppu = Math.min(4096 / pw, 220), W = Math.round(pw * ppu), H = Math.round(ph * ppu);
  const tx = canvasTex(W, H, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.textBaseline = 'middle';
    g.font = `900 ${Math.round(h * .58)}px "Noto Sans JP", sans-serif`;
    const wa = g.measureText(a).width, wb = g.measureText(b).width, sp = h * 1.1, unit = wa + sp + wb + sp * 1.6;
    const n = Math.max(1, Math.floor(w / unit)), cell = w / n;
    for (let i = 0; i < n; i++) {
      const x = i * cell + (cell - (wa + sp + wb)) / 2;
      g.fillStyle = ca; g.fillText(a, x, h / 2 + h * .03); g.fillStyle = cb; g.fillText(b, x + wa + sp, h / 2 + h * .03);
    }
  });
  return tx;
}
function glowTex(c0, c1) {
  return canvasTex(128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, c0); r.addColorStop(.25, c1); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
}

/* ── キャラクター（かるたラグビーの figure を写して、スケートぐつと衣装に変えた）。
   パンダ＝桜（花びら模様のピンクの、体にぴったりの半そで・花びら形のすその二重のミニスカート・頭に桜の花かざり・白いスケートぐつ）、ライオン＝闘牛士（青に金の刺しゅうの、体にぴったりの上着・白いシャツに赤いネクタイ・
   金のズボン・ピンクのくつ下・黒い帽子・黒いスケートぐつ）。前は +z。腕と脚は付け根で回す。顔は材質ごとに1つの形にまとめる（bake） */
/* 体のつりあいは、実際のスケーターに合わせる。手足は少し短めの日本人の体形（全身を 1 として、脚の付け根 .47・肩 .77・腕と手 .36。およそ 5.3 頭身）で、首も短く（ユーザー要望 2026-12-27）。
   頭は半径 HEAD_R の大きさで作ってから HEAD_S 倍に縮める。腕の長さはいつも同じで、のびちぢみさせない */
const HIP = .64, THIGH = .311, SHIN = HIP - THIGH, ANKLE = .09, UPARM = .236, FORE = .185, HAND = .06, SHO_X = .14, SHO_Y = .395,
  HEAD_R = .37, HEAD_S = .345, HEAD_Y = .583, HAND_S = .44, BLADE = .05;
/* 重力：このリンクの長さ 1 は約 1.1m なので、9.8m/s² は約 8.9。跳ぶ高さは滞空時間から決まる（h = G·T²/8）。別々に決めると、ふわふわ浮いて見える。
   滞空時間は実際の選手と同じくらい（1回転 0.43 秒〜4回転半 0.72 秒） */
const GRAV = 8.9, airTime = R => .34 + .085 * R;
const GEO = {};
function geos() {
  if (GEO.leg) return GEO;
  const R = HEAD_R;
  const tail = new THREE.CatmullRomCurve3([[0, 0, 0], [.04, -.06, -.1], [.12, -.04, -.22], [.2, .06, -.27], [.24, .16, -.26]].map(p => new THREE.Vector3(...p)));
  Object.assign(GEO, {
    // 腕と脚は、付け根から先まで1つにつながった回転体。関節（ひざ・肘）も、つながったまま曲げる（skinGeo・joints）
    leg: skinGeo([[0, -HIP + .066], [.024, -HIP + .072], [.034, -HIP + .092], [.034, -HIP + .13], [.043, -THIGH - .16], [.0455, -THIGH - .1], [.041, -THIGH - .035], [.042, -THIGH], [.047, -THIGH + .05], [.06, -.15], [.068, -.04], [.0665, 0], [.045, .04], [0, .056]], THIGH),
    breech: skinGeo([[0, -THIGH - .064], [.036, -THIGH - .062], [.0465, -THIGH - .055], [.0475, -THIGH - .035], [.047, -THIGH], [.051, -THIGH + .05], [.064, -.15], [.0705, -.04], [.069, 0], [.0467, .0415], [0, .058]], THIGH),   // ひざ下までのズボン（ライオン）
    shin: skinGeo([[0, -HIP + .066], [.024, -HIP + .072], [.034, -HIP + .092], [.034, -HIP + .13], [.043, -THIGH - .16], [.0455, -THIGH - .1], [.0435, -THIGH - .055], [.040, -THIGH - .035], [.032, -THIGH - .02], [0, -THIGH - .015]], THIGH),
    joint: new THREE.SphereGeometry(.085, 16, 12),
    pelvis: bend(new THREE.SphereGeometry(1, 48, 40).scale(...PELVIS).translate(0, -.01, 0)), neckP: neckGeo(.97), neckL: neckGeo(.98), round: new THREE.SphereGeometry(1, 24, 16),
    arm: skinGeo([[0, -UPARM - FORE - .03], [.02, -UPARM - FORE - .025], [.024, -UPARM - FORE], [.0255, -UPARM - FORE + .05], [.033, -UPARM - .06], [.031, -UPARM], [.034, -UPARM + .07], [.039, -.1], [.0425, 0], [.03, .03], [0, .0425]], UPARM),
    armSleeve: skinGeo([[.0245, -UPARM - FORE + .018], [.0275, -UPARM - FORE + .021], [.0282, -UPARM - FORE + .05], [.0352, -UPARM - .06], [.0332, -UPARM], [.0362, -UPARM + .07], [.0412, -.1], [.0447, 0], [.0316, .0316], [0, .0447]], UPARM, true),   // ライオンの上着のそで（手首まで）
    // 衣装は体にぴったり：胴は腰のくびれた1つの形で、帯・シャツ・えりは胴の表面に沿わせたうすい布（bodyShell）。そでは腕の輪郭より .004 だけ外
    body: bend(bodyShell(0, .4595, .0002)), sash: bend(bodyShell(.075, .125, .003)), collar: bend(bodyShell(.415, .444, .003)), jacket: bend(bodyShell(.09, .455, .0001)), waist: bend(bodyShell(0, .1, .0002)),   // ライオンは帯の下で、上着とズボンの腰まわりに分ける（重ねると、反ったときに上着がはみ出す）
    sleeve: new THREE.LatheGeometry(new THREE.SplineCurve([[.0405, -.13], [.0425, -.09], [.0445, -.05], [.0465, 0], [.0329, .0329], [0, .0465]].map(p => new THREE.Vector2(...p))).getSpacedPoints(48).map(p => p.setX(Math.max(0, p.x))), 40),
    hem: new THREE.TorusGeometry(.0402, .003, 8, 32), cuff: new THREE.TorusGeometry(.0262, .0042, 8, 32),
    head: new THREE.SphereGeometry(R, 40, 28),
    tail: new THREE.TubeGeometry(tail, 24, .026, 10), tailTip: new THREE.SphereGeometry(.065, 16, 12),
    front: bend(bodyShell(.1, .43, .002, -.5, 1)),
    skirt: flareHem(petalHem(.111, .215, .125, 10, .022).scale(1, 1, BODY_Z), .125), skirt2: flareHem(petalHem(.12, .23, .11, 10, .018, Math.PI / 10).scale(1, 1, BODY_Z), .11),   // ミニスカート（すそは花びらの形。下の段は花びら半分ずらす）
    boot: bootGeo(), hand: handGeo(), skirtTop: new THREE.CylinderGeometry(.07, .112, .006, 40, 1, true).scale(1, 1, BODY_Z), blade: new THREE.BoxGeometry(.012, .045, .25),
  });
  return GEO;
}
// 胴の輪郭（[半径, 高さ]）：腰から、くびれ、胸、肩へ。前後は BODY_Z 倍にうすくする
const BODY_Z = .78, BODY = [[0, -.07], [.075, -.066], [.11, -.045], [.118, 0], [.111, .05], [.095, .105], [.088, .15], [.095, .21], [.11, .275], [.119, .33], [.117, .37], [.096, .405], [.062, .432], [.043, .45], [0, .46]];
let bodyLine = null;
// 胴の表面から off だけ外に沿う布（高さ y0〜y1、前を 0 として p0 から pl の角度）
function bodyShell(y0, y1, off, p0 = 0, pl = Math.PI * 2) {
  bodyLine ??= new THREE.SplineCurve(BODY.map(p => new THREE.Vector2(...p))).getSpacedPoints(160);
  const at = y => { const i = Math.max(1, bodyLine.findIndex(p => p.y >= y)), a = bodyLine[i - 1], b = bodyLine[i]; return new THREE.Vector2(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y || 1) + off, y); };
  const pts = off ? Array.from({ length: 33 }, (_, i) => at(y0 + (y1 - y0) * i / 32)) : bodyLine.map(p => new THREE.Vector2(Math.max(0, p.x), p.y));
  return new THREE.LatheGeometry(pts, 80, p0, pl).scale(1, 1, BODY_Z);
}
/* 首：えりの中から立ち上がり、上は頭の丸みに接するようにひろがって、段差なく頭につながる。頭は中心で回るので、首をかしげても、接し方は変わらない。
   根もとは胴に合わせて前後をうすく、上へ行くほど丸くする */
function neckGeo(sy) {   // sy … 頭のたての縮み（パンダとライオンで少し違う）
  const r = HEAD_R * HEAD_S, on = x => HEAD_Y - sy * Math.sqrt(r * r - x * x);   // on … 頭の表面（下側）の高さ
  const pts = [[.078, .405], [.0635, .428], [.0555, .4395], [.054, .45], [.0575, .4595], [.067, .4715], [.081, on(.081) - .0016], [.096, on(.096) - .0002], [.104, on(.104) + .003]];
  const g = new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(p => new THREE.Vector2(...p))).getPoints(48), 48, Math.PI), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) { const u = Math.max(0, Math.min(1, (pos.getY(i) - .43) / .06)); pos.setZ(i, pos.getZ(i) * (BODY_Z + (1 - BODY_Z) * u * u * (3 - 2 * u))); }
  const N = g.attributes.normal; for (let i = 0; i < pos.count; i++) {   // 上の端は、頭の丸みと同じ向きの面にして、陰影もつなげる
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), w = sm01((y - .455) / (on(.09) - .455)), hx = x, hy = (y - HEAD_Y) / (sy * sy), hz = z, hl = Math.hypot(hx, hy, hz);
    const nx = N.getX(i) * (1 - w) + hx / hl * w, ny = N.getY(i) * (1 - w) + hy / hl * w, nz = N.getZ(i) * (1 - w) + hz / hl * w, l = Math.hypot(nx, ny, nz) || 1; N.setXYZ(i, nx / l, ny / l, nz / l); }
  return g;
}
// すそが花びらの形になった筒：n 枚の花びら、それぞれの先に桜の花びらのような小さな切れこみ
function petalHem(rTop, rBot, h, n, depth, off = 0) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, n * 12, 8, true), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i); if (y > -h / 2 + 1e-4) continue;
    const a = Math.atan2(pos.getX(i), pos.getZ(i)) + off, u = ((a / (2 * Math.PI) * n) % 1 + 1) % 1;   // 花びらの中の位置 0〜1
    const round = Math.sin(Math.PI * u), notch = Math.max(0, 1 - Math.abs(u - .5) / .07);           // 花びらのふくらみ と 先の切れこみ
    pos.setY(i, y - depth * (round - .45 * notch) + depth * .2);
  }
  g.computeVertexNormals(); return g;
}
// 回ってふくらんだ形（morph）：腰から下へ行くほど広がり、すそが持ち上がる
function flareHem(g, h) {
  const q = g.clone(), P = q.attributes.position;
  for (let i = 0; i < P.count; i++) { const v = Math.max(0, (h / 2 - P.getY(i)) / h), e = 1 + .42 * v * (2 - v); P.setXYZ(i, P.getX(i) * e, P.getY(i) + .3 * h * v * v, P.getZ(i) * e); }
  q.computeVertexNormals(); g.morphAttributes.position = [P]; g.morphAttributes.normal = [q.attributes.normal]; return g;
}
// 輪郭 pts（[半径, 高さ] を下から上へ）をなめらかな曲線でつないで回した形。両端は半径0で閉じる
function limbGeo(pts, seg = 40, open = false) {
  const c = new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y))), p = c.getSpacedPoints(110);
  p.forEach(v => { v.x = Math.max(0, v.x); }); if (!open) p[0].x = 0; p[p.length - 1].x = 0;
  return new THREE.LatheGeometry(p, seg);
}
/* 関節の曲げ：骨を5本（付け根側 0・間の3本・先側 4）使い、間の骨は 1/4・2/4・3/4 だけ曲げる（joints）。1か所で折れず、やせずに、弓なりに丸く曲がる */
const NB = 5, sm01 = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
function weights(g, f) {   // f(y) … 高さ y の所が、先側の骨にどれだけついて行くか（0〜1）
  const n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const w = f(g.attributes.position.getY(i)) * (NB - 1), k = Math.min(NB - 2, Math.floor(w)); si[i * 4] = k; si[i * 4 + 1] = k + 1; sw[i * 4] = 1 - (w - k); sw[i * 4 + 1] = w - k; }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); return g;
}
const skinGeo = (pts, joint, open) => weights(limbGeo(pts, 40, open), y => sm01((-y - joint) / .13 + .5));   // ひざ・肘：上下 .065 で曲がる
const bend = g => weights(g, y => sm01((y + .06) / .23));                                    // 腰から みぞおちまでで、胴をしならせる
// up … 付け根のグループ、low … 関節から先のグループ（まっすぐの姿勢で呼ぶ）。骨を作って、毎フレーム回すもの（f.bends）に加える
function chain(up, low, list) {
  const mid = [1, 2, 3].map(() => { const g = new THREE.Group(); g.position.copy(low.position); up.add(g); return g; }), root = new THREE.Group(); root.position.copy(low.position); up.add(root);
  list.push({ low, mid }); up.updateWorldMatrix(true, true);
  return [root, ...mid, low];
}
function skinned(parent, bones, geo, mat) { const m = new THREE.SkinnedMesh(geo, mat); m.castShadow = true; m.frustumCulled = false; parent.add(m); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton(bones)); return m; }
const _qi = new THREE.Quaternion(), _jm = new THREE.Matrix4(), _js = new THREE.Vector3(1, 1, 1), _jp = new THREE.Vector3(), _jq = new THREE.Quaternion();
/* 付け根のつなぎ目（肩・脚の付け根・手首）：2つの形が近づいた所で、おたがいの表面を少しふくらませて（なめらかな合体 smooth min）、面の向きもまぜる。
   どちらの面も境目で同じ位置・同じ向きになるので、どの姿勢でも、すじも段もなく1つの体に見える。胴・手足の形は式（輪郭の表 fR・細くなる棒 fA/fD・だ円の玉 fE）で持つ。
   kind … 'trunk'（胴の側。手足の棒2本とつなぐ）、'limb'（手足の側。胴とつなぐ）、'palm'（前腕の側。手のひらとつなぐ） */
const FIL_GLSL = `
uniform vec4 fA[2]; uniform vec4 fD[2]; uniform vec3 fG; uniform mat4 fM; uniform float fR[33]; uniform vec3 fE; varying float vFil;
#ifdef FIL_HIP
#define FIL_FLAT smoothstep(0., .7, 1. - dot(n, nB))
#else
#define FIL_FLAT 1.
#endif
void filIn(float d, vec3 nB, float w, inout vec3 p, inout vec3 n) {
  float k = fG.z; d += k * .09;   // 相手を少し細く見て、2つの面を境目で必ず交わらせる（触れるだけだと、細いすき間が見える）
  float h = clamp(1. - abs(d) / k, 0., 1.) * w; if (h <= 0.) return;
  n = normalize(n); vec3 q = mix(n, nB, d > 0. ? .5 * h : 1. - .5 * h); float l = max(length(q), .45);
  p += q * (h * h * k * .25 / max(l * l, .5) * FIL_FLAT) + nB * (smoothstep(0., .55, h) * max(-d, 0.)); n = normalize(q); vFil = max(vFil, h);
}
float torsoR(float y) { float u = clamp((y + .07) / .53, 0., 1.) * 32.; int i = int(min(floor(u), 31.)); return mix(fR[i], fR[i + 1], u - float(i)); }
#ifdef FIL_HIP
float filHip(float y) { return 1. - smoothstep(.045, .1, y); }
#else
float filHip(float y) { return 1.; }
#endif
void fillet(inout vec3 p, inout vec3 n) {
  vFil = 0.; n = normalize(n);
#ifdef FIL_TRUNK
  for (int i = 0; i < 2; i++) { vec3 v = p - fA[i].xyz; float t = dot(v, fD[i].xyz); v -= fD[i].xyz * max(t, 0.); float l = max(length(v), 1e-4); filIn(l - (fA[i].w - fD[i].w * max(t, 0.)), v / l, (1. - smoothstep(fG.x, fG.y, t)) * filHip(p.y), p, n); }
#endif
#if defined(FIL_LIMB) && defined(FIL_HIP)
  vec3 q = (fM * vec4(p, 1.)).xyz, a = (q + vec3(0., .01, 0.)) / fE, b = a / fE; float k0 = length(a), k1 = max(length(b), 1e-4);
  filIn(k0 * (k0 - 1.) / k1, transpose(mat3(fM)) * (b / k1), (1. - smoothstep(fG.x, fG.y, -p.y)) * filHip(q.y), p, n);
#elif defined(FIL_LIMB)
  vec3 q = (fM * vec4(p, 1.)).xyz; float y = clamp(q.y, -.07, .46), rr = max(length(vec2(q.x, q.z / .78)), 1e-4), e = .006, sl = (torsoR(y + e) - torsoR(y - e)) / (2. * e);
  vec3 gr = vec3(q.x / rr, -sl, q.z / (.6084 * rr)); float gl = length(gr), d = (rr - torsoR(y)) / gl, o = q.y - y; if (o != 0.) d = sqrt(max(d, 0.) * max(d, 0.) + o * o);
  filIn(d, transpose(mat3(fM)) * (gr / gl), 1. - smoothstep(fG.x, fG.y, -p.y), p, n);
#endif
#ifdef FIL_PALM
  vec3 q = (fM * vec4(p, 1.)).xyz, a = q / fE, b = a / fE; float k0 = length(a), k1 = max(length(b), 1e-4);
  filIn(k0 * (k0 - 1.) / k1, transpose(mat3(fM)) * (b / k1), 1., p, n);
#endif
}`;
function filMat(mat, kind, G, plain, hip) {   // plain … つなぎ目では、もようをこの色へとかす
  const m = mat.clone(), v4 = () => [new THREE.Vector4(9, 9, 9, .01), new THREE.Vector4(9, 9, 9, .01)];
  const u = m.userData.fil = { fA: { value: v4() }, fD: { value: [new THREE.Vector4(0, -1, 0, 0), new THREE.Vector4(0, -1, 0, 0)] }, fG: { value: new THREE.Vector3(...G) }, fM: { value: new THREE.Matrix4() }, fR: { value: bodyTable() }, fE: { value: new THREE.Vector3(...(hip ? PELVIS : HANDS)) }, fP: { value: new THREE.Color(plain || '#fff') } };
  m.defines = { ...m.defines, ['FIL_' + kind.toUpperCase()]: '' }; if (hip) m.defines.FIL_HIP = '';
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + FIL_GLSL)
      .replace('#include <defaultnormal_vertex>', 'vec3 filP = position;\n#ifdef USE_SKINNING\n{ vec4 sv = bindMatrix * vec4(filP, 1.); filP = (bindMatrixInverse * (boneMatX * sv * skinWeight.x + boneMatY * sv * skinWeight.y)).xyz; }\n#endif\nfillet(filP, objectNormal);\n#include <defaultnormal_vertex>')
      .replace('#include <skinning_vertex>', 'transformed = filP;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFil; uniform vec3 fP;');
    if (plain) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, fP, smoothstep(0., .5, vFil));');
  };
  m.customProgramCacheKey = () => 'fil-' + kind + (hip ? '-h' : '') + (plain ? '-p' : ''); return m;
}
const PELVIS = [.1176, .1008, .0936];   // 腰の下側（だ円の玉の半径。中心は腰の .01 下）
const HANDS = [.132 * HAND_S, .122 * HAND_S, .048 * HAND_S];   // 手のひらの大きさ（だ円の玉の半径）
let _bt = null;
function bodyTable() { if (!_bt) { bodyShell(-.07, .46, 0); _bt = Array.from({ length: 33 }, (_, i) => { const y = -.07 + .53 * i / 32, j = Math.max(1, bodyLine.findIndex(p => p.y >= y - 1e-6)), a = bodyLine[j - 1], b = bodyLine[j]; return Math.max(0, a.x + (b.x - a.x) * Math.min(1, Math.max(0, (y - a.y) / (b.y - a.y || 1)))); }); } return _bt; }
function joints(f) {   // 描く直前に：間の骨を曲げ、つなぎ目の形を今の姿勢に合わせる
  f.bends.forEach(({ low, mid }) => mid.forEach((g, i) => g.quaternion.copy(_qi).slerp(low.quaternion, (i + 1) / (NB - 1))));
  f.fil.forEach(o => {
    const u = o.m.userData.fil;
    if (o.kind === 'trunk') o.limbs.forEach((l, i) => { const g = l.g; u.fA.value[i].set(g.position.x, g.position.y, g.position.z, l.r); _jp.set(0, -1, 0).applyQuaternion(g.quaternion); u.fD.value[i].set(_jp.x, _jp.y, _jp.z, l.s); });
    else if (o.kind === 'limb') { o.g.updateMatrix(); u.fM.value.copy(o.g.matrix); }
    else { const w = o.w, e = o.el;   // 手首：前腕から見た手のひら、手のひらから見た前腕
      _jm.compose(w.position, w.quaternion, _js); e.updateMatrix(); u.fM.value.multiplyMatrices(e.matrix, _jm).invert();
      const h = o.hand.userData.fil; _jq.copy(w.quaternion).invert(); _jp.set(0, -FORE - .006, 0).sub(w.position).applyQuaternion(_jq); h.fA.value[0].set(_jp.x / HAND_S, _jp.y / HAND_S, _jp.z / HAND_S, .024 / HAND_S); _jp.set(0, 1, 0).applyQuaternion(_jq); h.fD.value[0].set(_jp.x, _jp.y, _jp.z, -.03); }
  });
}
const handGeo = () => new THREE.SphereGeometry(1, 36, 24).scale(.132, .122, .048);
// くつ：足首の筒とつま先を、同じ考え方で1つの形につなげておく（足首から見た位置）
function bootGeo() {
  const fy = -ANKLE, K = .05, E = [.044, .04, .108], C0 = [0, fy + .033, .035], n = new THREE.Vector3(), nb = new THREE.Vector3(), q = new THREE.Vector3(), p = new THREE.Vector3();
  const shaft = new THREE.LatheGeometry(new THREE.SplineCurve([[.001, fy + .02], [.034, fy + .022], [.0425, fy + .035], [.0425, fy + .08], [.044, fy + .13], [.0452, fy + .155], [.0435, fy + .1635], [.039, fy + .165], [.032, fy + .158]].map(v => new THREE.Vector2(...v))).getSpacedPoints(60), 36), toe = new THREE.SphereGeometry(1, 40, 28).scale(...E).translate(...C0);
  const dShaft = v => { const y = Math.max(fy + .055, Math.min(fy + .2, v.y)); nb.set(v.x, v.y - y, v.z); const l = nb.length() || 1e-4; nb.divideScalar(l); return l - .0425; };
  const dToe = v => { const a = [(v.x - C0[0]) / E[0], (v.y - C0[1]) / E[1], (v.z - C0[2]) / E[2]], k0 = Math.hypot(...a); nb.set(a[0] / E[0], a[1] / E[1], a[2] / E[2]); const k1 = nb.length() || 1e-4; nb.divideScalar(k1); return k0 * (k0 - 1) / k1; };
  [[shaft, dToe], [toe, dShaft]].forEach(([g, sd]) => { const P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) {
    p.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i).normalize(); const dd = sd(p), h = Math.max(0, 1 - Math.abs(dd) / K); if (!h) continue;
    q.copy(n).lerp(nb, dd > 0 ? h / 2 : 1 - h / 2); const l = Math.max(.45, q.length()); p.addScaledVector(q, h * h * K / 4 / Math.max(.5, l * l)).addScaledVector(nb, h * h * Math.max(0, -dd)); q.normalize(); P.setXYZ(i, p.x, p.y, p.z); N.setXYZ(i, q.x, q.y, q.z); } });
  return mergeGeometries([shaft, toe], false);
}
const _inv = new THREE.Matrix4(), _mm = new THREE.Matrix4();
function bake(group) {
  group.updateMatrixWorld(true); _inv.copy(group.matrixWorld).invert();
  const by = new Map();
  group.traverse(o => { if (o.isMesh) { _mm.multiplyMatrices(_inv, o.matrixWorld); const g = o.geometry.clone(); g.applyMatrix4(_mm); if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(g); } });
  [...group.children].forEach(c => group.remove(c));
  by.forEach((list, mat) => { const m = new THREE.Mesh(mergeGeometries(list, false), mat); m.castShadow = !mat.isMeshBasicMaterial; group.add(m); list.forEach(g => g.dispose()); });
}
const _Z = new THREE.Vector3(0, 0, 1);
function onFace(parent, dir, depth) { const n = new THREE.Vector3(...dir).normalize(), g = new THREE.Group(); g.position.copy(n).multiplyScalar(depth); g.quaternion.setFromUnitVectors(_Z, n); parent.add(g); return g; }
function part(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m; }
// パンダの目：黒目がちで、上に大きな光・下に小さな光。まわりの黒は、丸くて少したれた形
function pandaEye(face, sd) {
  const R = HEAD_R, U = GEO.round, d = PANDA_EYE, pg = onFace(face, [sd * (d.x + .035), d.y - .03, 1], R * .935);
  part(pg, U, mats.pandaB, 0, 0, 0, .1, .118, .034).rotation.z = sd * .6;
  const g = onFace(face, [sd * d.x, d.y, 1], d.d), s = d.s;
  part(g, U, mats.eyeWhite, 0, 0, 0, s, s * 1.08, s * .42); part(g, U, mats.irisP, 0, -s * .03, s * .1, s * .92, s * .98, s * .38); part(g, U, mats.pupil, 0, 0, s * .24, s * .66, s * .72, s * .28);
  part(g, U, mats.shine, -s * .26, s * .36, s * .47, s * .29, s * .31, s * .08); part(g, U, mats.shine, s * .27, -s * .34, s * .42, s * .14, s * .14, s * .06);
}
const PANDA_EYE = { x: .37, y: -.07, d: HEAD_R * .985, s: .068 };
function eye(parent, dir, depth, s, whiteRatio = 1) {
  const g = onFace(parent, dir, depth), U = GEO.round;
  part(g, U, mats.eyeWhite, 0, 0, 0, s * whiteRatio, s * 1.12 * whiteRatio, s * .42);
  part(g, U, mats.iris, 0, -s * .04, s * .16, s * .78, s * .9, s * .34);
  part(g, U, mats.pupil, 0, -s * .06, s * .3, s * .42, s * .5, s * .22);
  part(g, U, mats.shine, s * .26, s * .3, s * .44, s * .26, s * .28, s * .08);
  part(g, U, mats.shine, -s * .22, -s * .3, s * .42, s * .13, s * .13, s * .05);
  return g;
}
/* 表情（まゆと口）：ふだん（やさしい笑顔）・うれしい（まゆを上げて口を大きくあけて笑う）・しょんぼり（まゆをハの字に、口はへの字）。
   顔は bake で1つにまとめるが、まゆと口だけは別にして、演技の終わりに切りかえる（setExpr）。
   パンダ（omega）のふだんの口は「ω」の形で、まゆは出さない */
function expressions(head, o) {
  const groups = {};
  ['normal', 'happy', 'sad'].forEach(k => {
    const g = new THREE.Group(); head.add(g); groups[k] = g; g.visible = k === 'normal';
    if (!(o.omega && k === 'normal')) [-1, 1].forEach(s => {   // パンダのふだんの顔には、まゆを出さない（やさしい顔に）
      const up = k === 'happy' ? .07 : k === 'sad' ? .03 : 0, inX = k === 'sad' ? .9 : 1;
      const bg = onFace(g, [s * o.browX * inX, o.browY + up, 1], o.browD), b = part(bg, GEO.round, o.browM, 0, 0, 0, o.browL, .016, .02);
      b.rotation.z = k === 'happy' ? s * .12 : k === 'sad' ? -s * .55 : -s * .18;   // happy：外側が少し上がる／sad：内側が上がるハの字
    });
    if (k === 'happy') {   // 大きくあけて笑う口（上がまっすぐ・下がまるい）と、ピンクの舌
      const mg = onFace(g, [0, (o.mouthY2 ?? o.mouthY) - .02, 1], (o.mouthD2 ?? o.mouthD) * 1.003);
      const m = new THREE.Mesh(new THREE.CircleGeometry(o.mouthW * (o.omega ? 1.9 : 1.25), 20, Math.PI, Math.PI), mats.mouthIn); mg.add(m);
      const tg = new THREE.Mesh(new THREE.CircleGeometry(o.mouthW * .62, 16, Math.PI, Math.PI), mats.tongue); tg.position.set(0, -o.mouthW * .55, .002); tg.scale.y = .7; mg.add(tg);
    } else if (o.omega && k === 'normal') {   // 「ω」の形の口
      const mg = onFace(g, [0, o.mouthY, 1], o.mouthD);
      [-1, 1].forEach(s => { const m = new THREE.Mesh(new THREE.TorusGeometry(o.mouthW, .0055, 8, 20, Math.PI * .86), mats.mouth); m.rotation.z = Math.PI * 1.07; m.position.set(s * o.mouthW * .97, 0, -.0025); m.rotation.y = s * .18; mg.add(m); });
    } else {
      const sad = k === 'sad', mg = onFace(g, [0, (sad ? o.mouthY2 ?? o.mouthY : o.mouthY) - (sad ? .05 : 0), 1], sad ? o.mouthD2 ?? o.mouthD : o.mouthD), w = sad ? o.mouthW * .8 : o.mouthW;
      const m = new THREE.Mesh(new THREE.TorusGeometry(w, .007, 6, 16, Math.PI * .8), mats.mouth);
      m.rotation.z = k === 'sad' ? Math.PI * .1 : Math.PI + Math.PI * .1;   // sad は上にふくらむ「へ」の字
      mg.add(m);
    }
  });
  return groups;
}
/* まばたき：目は bake で顔にまとめてあるので、目の上に顔と同じ色のまぶたを別に置き、上から下ろす（ふだんは高さ 0 で見えない）。
   ライオンは閉じた目がわかるように、閉じきったときに目の線（下向きの弧）も出す。 */
function lids(head, o) {
  const list = [];
  [-1, 1].forEach(sd => {
    const g = onFace(head, [sd * o.x, o.y, 1], o.d), h = o.s * 1.12 * o.wr * 1.08;
    const pv = new THREE.Group(); pv.position.y = h; g.add(pv); pv.scale.y = .001; pv.visible = false;
    part(pv, GEO.round, o.mat, 0, -h, 0, o.s * o.wr * 1.08, h, o.s * .58).castShadow = false;
    let line = null;
    if (o.line) {
      line = new THREE.Mesh(new THREE.TorusGeometry(o.s * o.wr * .8, .007, 6, 16, Math.PI), o.line);
      line.rotation.z = Math.PI; line.scale.set(1, .4, 1); line.position.set(0, -h * .1, o.s * .6); line.visible = false; g.add(line);
    }
    list.push({ pv, line });
  });
  return list;
}
function blink(f, dt) {
  if (!f.lids) return;
  const b = f.blink ??= { t: 0, next: 1 + Math.random() * 3, dbl: false };
  b.t += dt;
  const D = .16, u = b.t - b.next;
  let a = 0;
  if (u >= 0 && u < D) a = Math.sin(Math.PI * u / D);
  else if (u >= D) { b.t = 0; if (!b.dbl && Math.random() < .2) { b.next = .08; b.dbl = true; } else { b.next = 2 + Math.random() * 3; b.dbl = false; } }   // ときどき2回つづけて
  if (DEBUG && window.KF && KF.blinkHold != null) a = KF.blinkHold;   // テスト：まぶたの位置を決めておく
  f.lids.forEach(({ pv, line }) => { pv.visible = a > .02; pv.scale.y = Math.max(.001, a); if (line) line.visible = a > .8; });
}
function setExpr(f, k) { if (f.expr && f.exprNow !== k) { Object.entries(f.expr).forEach(([n, g]) => { g.visible = n === k; }); f.exprNow = k; } }
function figure(sp) {
  const P = sp === 'panda';
  const G = geos(), R = HEAD_R, add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const bends = [], fil = [], fils = (kind, mat, o, G, plain, hip) => { const m = filMat(mat, kind, G, plain, hip); fil.push({ m, kind, ...o }); return m; };
  const root = new THREE.Group(); root.rotation.order = 'YXZ';
  const hip = new THREE.Group(); hip.position.y = HIP; root.add(hip);
  const skin = P ? mats.pandaB : mats.lion;
  const thighM = P ? mats.pandaB : mats.goldPants, shinM = P ? mats.pandaB : mats.stocking, bootM = P ? mats.bootW : mats.bootB;
  const HG = [.1, .2, .06], leg = x => {
    const thigh = new THREE.Group(); thigh.rotation.order = 'YXZ'; thigh.position.set(x, 0, 0); hip.add(thigh);
    const knee = new THREE.Group(); knee.position.y = -THIGH; thigh.add(knee);
    const bones = chain(thigh, knee, bends); skinned(thigh, bones, P ? G.leg : G.breech, fils('limb', thighM, { g: thigh }, HG, null, true)); if (!P) skinned(thigh, bones, G.shin, shinM);
    const foot = new THREE.Group(); foot.position.y = -SHIN + ANKLE; knee.add(foot);   // 足首：ひざを曲げても刃を氷に平らに置いたり、つま先をのばしたりする（ふだんは 0）
    const fy = -ANKLE;
    add(foot, G.boot, bootM); part(foot, G.round, bootM, 0, .01, 0, .0425);   // 足首の玉：つま先をのばしたときに、くつと脚の間にすきまが出ないように
    add(foot, G.blade, mats.blade, 0, fy - .02, .02);                               // ブレード（刃）
    add(foot, G.round, mats.blade, 0, fy - .005, .14).scale.set(.007, .022, .022);  // トウピック
    return [thigh, knee, foot];
  };
  const [legL, kneeL, footL] = leg(-.066), [legR, kneeR, footR] = leg(.066);
  const torso = new THREE.Group(); hip.add(torso);
  const spine = chain(hip, torso, bends), shell = (geo, mat) => skinned(torso, spine, geo, mat);
  const arms = [], legs = [legL, legR].map(g => ({ g, r: P ? .068 : .0705, s: P ? .045 : .043 })), SH = [.05, .13, .055], plain = P ? '#f189ab' : '#1d3f9e';   // arms はあとで（腕を作ってから）入る
  skinned(hip, spine, G.pelvis, fils('trunk', P ? mats.pandaB : mats.goldPants, { limbs: legs }, HG, null, true));
  let skirt = null;
  if (P) {   // 桜の衣装：花びら模様のピンクの胴・濃いピンクのえりとリボン・花びら形のすその二重のミニスカート（回るとふくらむ）
    shell(G.body, fils('trunk', mats.dress, { limbs: arms }, SH, plain)); shell(G.collar, fils('trunk', mats.lace, { limbs: arms }, SH)); shell(G.sash, mats.lace);
    skirt = new THREE.Group(); skirt.position.y = .05; spine[2].add(skirt);   // 胴のしなりの真ん中の骨につける（帯とスカートの間が開かない）
    add(skirt, G.skirt2, mats.skirtIn, 0, -.058);   // 下の段（白に近いピンク）
    add(skirt, G.skirt, mats.skirt, 0, -.043);      // 上の段（桜もよう）
    add(skirt, G.skirtTop, mats.skirt, 0, .018);     // ふくらんだときに、帯との間のすきまをふさぐ
  } else {   // 闘牛士：青に金の刺しゅうの上着、前は白いシャツに赤いネクタイ、赤い帯
    shell(G.jacket, fils('trunk', mats.jacket, { limbs: arms }, SH, plain)); shell(G.front, fils('trunk', mats.shirt, { limbs: arms }, SH)).castShadow = false;
    skinned(hip, spine, G.waist, fils('trunk', mats.goldPants, { limbs: legs }, HG, null, true)); shell(G.sash, mats.sash); shell(G.collar, fils('trunk', mats.goldPants, { limbs: arms }, SH));
    const tl = new THREE.Group(); tl.position.set(0, .03, -.085); tl.scale.setScalar(.85); hip.add(tl); add(tl, G.tail, mats.lion); add(tl, G.tailTip, mats.mane[0], .24, .17, -.26);
  }
  const head = new THREE.Group(); head.position.y = HEAD_Y; head.scale.setScalar(HEAD_S); torso.add(head);
  add(torso, P ? G.neckP : G.neckL, P ? mats.pandaW : mats.lion);
  const face = new THREE.Group(); head.add(face);
  const U = G.round;
  if (P) {
    part(face, G.head, mats.pandaW, 0, 0, 0, 1.06, .97, 1);
    [-1, 1].forEach(s => {
      part(face, U, mats.pandaB, s * R * .78, R * .76, -.03, .13, .13, .085);
      pandaEye(face, s);
      part(onFace(face, [s * .68, -.42, 1], R * 1.0), U, mats.cheekP, 0, 0, 0, .06, .04, .02);
    });
    part(onFace(face, [0, -.35, 1], R * .9), U, mats.pandaW, 0, 0, 0, .105, .074, .06);   // 口もと
    part(onFace(face, [0, -.255, 1], R * 1.03), U, mats.pandaB, 0, 0, 0, .036, .024, .022);   // 小さな鼻
    // 桜の花かざり（左の耳の下に大きな花ひとつ、そばに小さな花ふたつ）
    const blossom = (g, x, y, sz, rot = 0) => {
      for (let k = 0; k < 5; k++) { const a = rot + k / 5 * Math.PI * 2; const pt = part(g, U, mats.rose, x + Math.sin(a) * sz * .55, y + Math.cos(a) * sz * .55, .02, sz * .42, sz * .55, sz * .16); pt.rotation.z = -a; }
      part(g, U, mats.roseD, x, y, .04, sz * .2, sz * .2, sz * .12);
    };
    const rg = onFace(face, [-.86, .42, .1], R * .98);
    blossom(rg, 0, 0, .13); blossom(rg, .1, .09, .07, .4); blossom(rg, -.06, -.11, .065, .9);
  } else {
    part(face, G.head, mats.lion, 0, 0, 0, 1.04, .98, 1);
    part(face, U, mats.mane[1], 0, .03, -.15, R * 1.18, R * 1.16, R * .95);
    const ring = (n, rr, z, sz, mats2, off = 0) => { for (let k = 0; k < n; k++) { const a = (k + off) / n * Math.PI * 2, r = rr * (1 + (k % 3 === 0 ? .04 : 0)); part(face, U, mats2[k % mats2.length], Math.cos(a) * r * 1.05, Math.sin(a) * r, z, sz * (k % 2 ? .92 : 1.05)); } };
    ring(16, R * 1.02, -.02, .105, [mats.mane[0], mats.mane[2], mats.mane[1]]);
    ring(14, R * 1.2, -.12, .115, [mats.mane[1], mats.mane[0]], .5);
    [-1, 1].forEach(s => {
      const eg = onFace(face, [s * .66, .8, .25], R * 1.02); part(eg, U, mats.lion, 0, 0, 0, .075, .075, .05); part(eg, U, mats.earIn, 0, 0, .028, .045, .045, .025);
      eye(face, [s * .36, .06, 1], R * .955, .07, .88);
      part(onFace(face, [s * .17, -.3, 1], R * .96), U, mats.muzzle, 0, 0, 0, .07, .055, .04);
      part(onFace(face, [s * .6, -.3, 1], R * .9), U, mats.cheek, 0, 0, 0, .05, .03, .02);
    });
    part(onFace(face, [0, -.42, 1], R * .93), U, mats.muzzle, 0, 0, 0, .055, .04, .035);
    part(onFace(face, [0, -.18, 1], R * 1.0), U, mats.noseL, 0, 0, 0, .048, .032, .03);
    // 闘牛士の黒い帽子（モンテラ）：たてがみの上に、左右にふくらんだ形
    [-1, 1].forEach(s => part(face, U, mats.hat, s * .13, R * 1.13, -.06, .15, .085, .13));
    part(face, U, mats.hat, 0, R * 1.18, -.06, .1, .07, .11);
  }
  bake(face);
  const lidList = P ? lids(head, { x: PANDA_EYE.x, y: PANDA_EYE.y, d: PANDA_EYE.d, s: PANDA_EYE.s, wr: 1, mat: mats.pandaB })
                    : lids(head, { x: .36, y: .06, d: R * .955, s: .07, wr: .88, mat: mats.lion, line: mats.browL });
  const expr = expressions(head, P ? { omega: true, browX: .36, browY: .36, browD: R * .985, browM: mats.pandaB, browL: .034, mouthY: -.375, mouthD: R * .9 + .0585, mouthW: .02 }
                                   : { browX: .36, browY: .38, browD: R * .99, browM: mats.browL, browL: .065, mouthY: -.33, mouthD: R * 1.04, mouthW: .032 });
  // 腕：パンダは黒い腕にぴったりの半そで、ライオンは手首までの細い上着のそで（腕と同じ皮なので、肘といっしょに曲がる）と黄色い手
  const limb = x => {
    const p = new THREE.Group(); p.position.set(x, SHO_Y, 0); torso.add(p);
    const el = new THREE.Group(); el.position.y = -UPARM; p.add(el); p.userData.elbow = el; arms.push({ g: p, r: P ? .0465 : .0447, s: P ? .046 : .04 });   // 肘から先
    const bones = chain(p, el, bends), handM = filMat(skin, 'trunk', [9, 10, .03 / HAND_S]);
    {   // 手（パンダもライオンも）：大きめの平たい手のひら。手のひら（+z）にピンクの肉球：真ん中にハートに近い形の大きな1つ、その上に弧を描いて指の4つ
      // 手首（wrist）は毎フレーム、手のひらが体の前を向くように回す（applyPose）
      const w = new THREE.Group(); w.position.y = -FORE - HAND; w.scale.setScalar(HAND_S); el.add(w); p.userData.wrist = w;
      const A = .132, B = .122, Cz = .048;
      add(w, G.hand, handM);
      skinned(p, bones, G.arm, fils('palm', skin, { w, el, hand: handM }, [0, 1, .03])); if (!P) skinned(p, bones, G.armSleeve, fils('limb', mats.jacketS, { g: p }, SH, plain));
      const pad = (x, y, sx, sy) => { const z = Cz * Math.sqrt(Math.max(0, 1 - (x / A) ** 2 - (y / B) ** 2)) - .003; const m = add(w, G.round, mats.pawPad, x, y, z); m.scale.set(sx, sy, .012); m.castShadow = false; return m; };
      pad(-.024, -.006, .034, .032); pad(.024, -.006, .034, .032); pad(0, -.034, .04, .03);   // 大きな肉球（上の2つのふくらみ＋下の丸み）
      [[-.07, .036], [-.026, .07], [.026, .07], [.07, .036]].forEach(([x, y]) => pad(x, y, .025, .029));   // 指の肉球
    }
    if (P) { add(p, G.sleeve, fils('limb', mats.dressS, { g: p }, SH, plain)); add(p, G.hem, mats.lace, 0, -.13).rotation.x = Math.PI / 2; }
    else add(el, G.cuff, mats.goldPants, 0, -FORE + .02).rotation.x = Math.PI / 2;
    return p;
  };
  const armL = limb(-SHO_X), armR = limb(SHO_X);
  scene.add(root);
  return { root, hip, torso, head, legL, legR, kneeL, kneeR, footL, footR, armL, armR, skirt, sp, bends, fil, expr, exprNow: 'normal', lids: lidList };
}

/* ── ポーズ：毎フレーム「なりたい姿」P を作り、今の姿から少しずつ近づける（applyPose）。前は +z。
   脚の rotation.x が負＝前へ、ひざ（knee）の正＝すねが後ろへ。腕の rotation.z は外へ開く向きが左 −・右 ＋。
   すべる脚は右（legR）、上げる脚は左（legL）。腰の高さは、すべる脚の角度から計算して、刃がいつも氷にふれるようにする */
const POSE0 = () => ({ lift: 0, hipY: null, sup: 'R', tx: .2, ty: 0, tz: 0, hdx: 0, hdy: 0, hdz: 0, lL: [0, 0, -.04], lR: [0, 0, .04], kL: .15, kR: .15, fL: 0, fR: 0, lean: 0, aL: [-.2, 0, -.6], aR: [-.2, 0, .6], eL: null, eR: null, bL: null, bR: null, flare: 0, roll: 0, k: 10 });
/* 足のつり合い：支える脚は、ひざを曲げた分だけ太ももを前へ出して刃を氷に平らに置く。上げた脚はつま先をのばし、氷にめりこむときはひざを曲げる。
   両足のときは、長いほうの脚のひざを曲げて高さをそろえる */
// 付け根から、刃のいちばん低い所（かかと側かつま先側）までの高さ。ふつうに立ったときが HIP
const legReach = (l, k, f) => { const a = l[0] + k, q = a + f, sn = Math.sin(q); return (THIGH * Math.cos(l[0]) + (SHIN - ANKLE) * Math.cos(a) + (ANKLE + .0425) * Math.cos(q) + Math.max(-.105 * sn, .145 * sn)) * Math.cos(l[2]) - .0425; };
function balance(P) {
  if (P.hipY != null || P.lift > .001) return;
  const flat = S => { const l = P['l' + S], k = P['k' + S]; if (Math.abs(l[0]) < .01) l[0] = -k * .5; P['f' + S] ||= Math.max(-.95, Math.min(.7, -l[0] - k)); };
  const fold = (S, h, fixed) => { const l = P['l' + S] = [...P['l' + S]]; for (let i = 0; i < 16 && legReach(l, P['k' + S], P['f' + S]) > h + .004; i++) { P['k' + S] += .1; l[0] -= .05; if (fixed) P['f' + S] = -l[0] - P['k' + S]; } };
  P.lL = [...P.lL]; P.lR = [...P.lR];
  if (P.sup === 'both') { flat('L'); flat('R'); const h = Math.min(legReach(P.lL, P.kL, P.fL), legReach(P.lR, P.kR, P.fR)); fold('L', h, true); fold('R', h, true); return; }
  const A = P.sup, B = A === 'R' ? 'L' : 'R'; flat(A);
  P['f' + B] ||= .4; fold(B, legReach(P['l' + A], P['k' + A], P['f' + A]));
}
/* 腕：aL・aR は「肩から手への向き」。肘の曲げ eL・eR（ラジアン、null はふつうの曲げ）だけ曲げ、手の向きが変わらないように二の腕を反対側へ逃がす。
   肘から先が曲がる向きは [内, 上, 前]（bL・bR。null は腕の向きから決める：上げた腕は頭のほうへまるく、横の腕は前へやわらかく）。
   肘と手首は肩より少しおくれて動く（むちのような、しなやかな動き） */
const _ad = new THREE.Vector3(), _au = new THREE.Vector3(), _a1 = new THREE.Vector3(), _a2 = new THREE.Vector3(), _aq = new THREE.Quaternion(), DN = new THREE.Vector3(0, -1, 0), LOW = FORE + HAND;
// ゆっくり動きだして、ゆっくり止まる（行きすぎないばね）。o[key] の今の値と速さ o['v' + key] を進める。kk … 速さ、max … いちばん速いとき（ラジアン/秒）
function glideTo(o, key, to, kk, dt, max = 15) {
  if (dt <= 0) return;
  const w = 2 * kk, x = w * dt, ex = 1 / (1 + x + .48 * x * x + .235 * x * x * x), vk = 'v' + key, lim = max * 2 / w;
  const c = Math.max(-lim, Math.min(lim, o[key] - to)), tg = o[key] - c, tmp = ((o[vk] || 0) + w * c) * dt;
  o[vk] = ((o[vk] || 0) - w * tmp) * ex; o[key] = tg + (c + tmp) * ex;
}
const reachOf = e => Math.sqrt(UPARM * UPARM + LOW * LOW + 2 * UPARM * LOW * Math.cos(e));
function poseArm(arm, a, e, bend, s, k, dt, kk) {
  const u = arm.userData, st = u.st ??= { a: [...a], e: .4, b: new THREE.Vector3(-s, 0, 1), lag: new THREE.Vector3(0, -1, 0) };
  for (let i = 0; i < 3; i++) glideTo(st.a, i, a[i], kk, dt, kk > 20 ? 30 : 11);
  const [x, , z] = st.a; _ad.set(Math.sin(z), -Math.cos(z) * Math.cos(x), -Math.cos(z) * Math.sin(x));
  const inn = Math.max(0, -_ad.x * s), up = Math.max(0, _ad.y), fw = _ad.z;
  e ??= Math.min(1.85, .3 + .5 * up + 2.2 * inn * Math.max(0, 1 - up));
  if (bend) _au.set(-s * bend[0], bend[1], bend[2]); else _au.set(-s * (.35 + .65 * Math.max(up, fw, 0)), .3 * (1 - Math.abs(_ad.y)), Math.max(.1, 1 - Math.max(0, fw)));
  st.b.lerp(_au.normalize(), k * .8); glideTo(st, 'e', e, kk * .85, dt, kk > 20 ? 30 : 11);
  let en = st.e;
  for (let i = 0; i < 18 && en > .05; i++) {   // 手が胴にめりこむときは、肘をのばして外へ出す
    const q = reachOf(en), hx = arm.position.x + _ad.x * q, hy = arm.position.y + _ad.y * q, hz = _ad.z * q;
    const gap = Math.hypot(hx, hz / BODY_Z) - .155; if (hy > .44 || hy < -.1 || gap > 0) break; en -= Math.max(.02, Math.min(.1, -gap * 2));
  }
  en = Math.max(.03, en); en = st.en = st.en == null ? en : st.en + (en - st.en) * (1 - Math.exp(-dt * 16));   // 急にのびないように
  _au.copy(st.b).addScaledVector(_ad, -st.b.dot(_ad)); if (_au.lengthSq() < 1e-4) _au.set(-s * .3, 0, 1).addScaledVector(_ad, -_ad.z); _au.normalize();
  if (st.n) { _au.multiplyScalar(1 - Math.exp(-dt * 16)).addScaledVector(st.n, Math.exp(-dt * 16)); _au.addScaledVector(_ad, -_au.dot(_ad)); if (_au.lengthSq() < 1e-6) _au.set(1, 0, 0).addScaledVector(_ad, -_ad.x); _au.normalize(); st.n.copy(_au); } else st.n = _au.clone();   // 肘の向きが急に裏返らないように
  const ph = Math.atan2(LOW * Math.sin(en), UPARM + LOW * Math.cos(en));
  _a1.copy(_ad).multiplyScalar(Math.cos(ph)).addScaledVector(_au, -Math.sin(ph));            // 二の腕の向き
  _a2.copy(_ad).multiplyScalar(Math.cos(en - ph)).addScaledVector(_au, Math.sin(en - ph));   // 前腕の向き
  arm.quaternion.setFromUnitVectors(DN, _a1);
  u.elbow.quaternion.setFromUnitVectors(DN, _au.copy(_a2).applyQuaternion(_aq.copy(arm.quaternion).invert()));
  // 手のひらを体の前へ向け、動きにおくれてしなる
  const w = u.wrist; _aq.multiplyQuaternions(arm.quaternion, u.elbow.quaternion).invert();
  _wv.set(0, 0, 1).applyQuaternion(_aq);
  if (_wv.x * _wv.x + _wv.z * _wv.z > .02) st.wy = Math.atan2(_wv.x, _wv.z);
  { const r = st.w ??= { y: w.rotation.y, x: 0, z: 0 }; glideTo(r, 'y', r.y + wrapPi((st.wy ?? r.y) - r.y), 16, dt, 30); w.rotation.y = r.y; }
  st.lag.lerp(_a2, 1 - Math.exp(-dt * 9)); _wv.copy(st.lag).applyQuaternion(_aq);
  const c = Math.cos(w.rotation.y), sn = Math.sin(w.rotation.y), lx = _wv.x * c - _wv.z * sn, lz = _wv.x * sn + _wv.z * c;
  glideTo(st.w, 'x', Math.max(-.6, Math.min(.6, -lz * .9)), 22, dt, 30); glideTo(st.w, 'z', Math.max(-.45, Math.min(.45, lx * .7)), 22, dt, 30); w.rotation.x = st.w.x; w.rotation.z = st.w.z;
}
const _wv = new THREE.Vector3();
// 体全体の重心 _mc と、左右の刃が氷にふれる所 _fL・_fR（どれも腰から見た位置）。重さの割合は人の体と同じ（胴 .5・頭 .08・腕 .05 ずつ・脚 .16 ずつ）
const _mc = new THREE.Vector3(), _fL = new THREE.Vector3(), _fR = new THREE.Vector3(), _m1 = new THREE.Vector3(), _m2 = new THREE.Vector3(), _mq = new THREE.Quaternion();
function massCenter(f) {
  _mc.set(0, .2 * .5 + HEAD_Y * .08, 0);
  [f.armL, f.armR].forEach(a => {
    _m1.set(0, -UPARM * .45, 0).applyQuaternion(a.quaternion).add(a.position); _mc.addScaledVector(_m1, .028);
    _m1.set(0, -FORE * .7, 0).applyQuaternion(a.userData.elbow.quaternion); _m1.y -= UPARM; _m1.applyQuaternion(a.quaternion).add(a.position); _mc.addScaledVector(_m1, .022);
  });
  _mc.applyQuaternion(f.torso.quaternion);
  [[f.legL, f.kneeL, f.footL, _fL], [f.legR, f.kneeR, f.footR, _fR]].forEach(([l, kn, ft, out]) => {
    _m1.set(0, -THIGH * .43, 0).applyQuaternion(l.quaternion).add(l.position); _mc.addScaledVector(_m1, .1);
    _m2.set(0, -THIGH, 0).applyQuaternion(l.quaternion).add(l.position); _mq.multiplyQuaternions(l.quaternion, kn.quaternion);
    _m1.set(0, -SHIN * .55, 0).applyQuaternion(_mq).add(_m2); _mc.addScaledVector(_m1, .06);
    out.set(0, -(SHIN - ANKLE), 0).applyQuaternion(_mq).add(_m2); _mq.multiply(ft.quaternion); out.add(_m1.set(0, -ANKLE - .0425, .02).applyQuaternion(_mq));
  });
}
function applyPose(f, P, dt) {
  blink(f, dt); balance(P);
  const k = 1 - Math.exp(-dt * P.k);
  /* 脚・腰・かたむきも、腕や胴と同じばねで動かす（動きだしも止まりぎわも、速さが急に変わらない） */
  const J = f.joint ??= { LX: 0, LY: 0, LZ: 0, RX: 0, RY: 0, RZ: 0, KL: 0, KR: 0, FL: 0, FR: 0, hy: f.hip.position.y, hx: 0, hz: 0, up: 0, rz: 0, fl: 0, gL: 1, gR: 1 }, G = (key, v, kk = P.k, max = 40) => glideTo(J, key, v, kk, dt, max);
  const B = f.body ??= { tx: 0, ty: 0, tz: 0, hdx: 0, hdy: 0, hdz: 0 };   // 胴と頭もばねで動かす。頭は胴より少し早く（目線が先に動く）
  ['tx', 'ty', 'tz', 'hdx', 'hdy', 'hdz'].forEach(n => glideTo(B, n, P[n], P.k * (n[0] === 'h' ? 1.2 : 1), dt));
  f.torso.rotation.set(B.tx, B.ty, B.tz); f.head.rotation.set(B.hdx, B.hdy, B.hdz);
  ['L', 'R'].forEach(S => { const l = P['l' + S]; G(S + 'X', l[0]); G(S + 'Y', l[1]); G(S + 'Z', l[2]); G('K' + S, P['k' + S]); G('F' + S, P['f' + S]); f['leg' + S].rotation.set(J[S + 'X'], J[S + 'Y'], J[S + 'Z']); f['knee' + S].rotation.x = Math.max(0, J['K' + S]); });
  const F = { L: J.FL, R: J.FR };   // 足首の角度（下で、体のかたむきの分をもどす前の値）
  poseArm(f.armL, P.aL, P.eL, P.bL, -1, k, dt, P.k); poseArm(f.armR, P.aR, P.eR, P.bR, 1, k, dt, P.k);
  if (P.hipHard) { J.hy = Math.min(P.hipY, J.hy + dt * 2.5); J.vhy = 0; }
  else if (P.hipY != null) G('hy', P.hipY, P.k * 2.2);
  else {   // 腰の高さは、なめらかに動かしたあとの実際の脚の角度から決める（刃がいつも氷にふれ、めりこまない）
    const rch = (lg, kn, ft) => legReach([lg.rotation.x, 0, lg.rotation.z], kn.rotation.x, ft); G('hy', Math.max(rch(f.legL, f.kneeL, F.L), rch(f.legR, f.kneeR, F.R)), 45);
  }
  f.hip.position.y = J.hy;
  /* 重心：支える足を体の軸の真下に置き、体全体の重心がその足の真上に来るように、足首から体をかたむける（そらす・たおす技でも、倒れない姿勢になる）。
     空中では、重心を通る軸で回る */
  const air = P.lift > .001, ground = !air && P.hipY == null; f.footL.rotation.x = F.L; f.footR.rotation.x = F.R; massCenter(f);
  let ox = 0, oz = 0;
  if (air) { if (!P.free) { ox = -_mc.x; oz = -_mc.z; } } else if (ground) { const a = P.sup === 'L' ? _fL : P.sup === 'R' ? _fR : null; if (a) { ox = -a.x; oz = -a.z; } else { ox = -(_fL.x + _fR.x) / 2; oz = -(_fL.z + _fR.z) / 2; } }
  const H = f.hip.position, lim = (v, m) => Math.max(-m, Math.min(m, v)), kh = Math.min(P.k, 14);
  G('hx', lim(ox, .3), kh); G('hz', lim(oz, .6), kh); H.x = J.hx; H.z = J.hz;
  const T = f.tilt ??= { x: 0, z: 0 }, on = ground && !P.free, W = P.load, mz = W ? (_mc.z + W.w * W.z) / (1 + W.w) : _mc.z, h = Math.max(.3, (W ? (_mc.y + W.w * W.y) / (1 + W.w) : _mc.y) + H.y);   // load … 持ち上げている相手の重さ（w）と位置。2匹を合わせた重心で考える
  glideTo(T, 'x', on ? lim(-Math.atan2(mz + H.z, h), .45) : 0, 7, dt, 3); glideTo(T, 'z', on && P.sup !== 'both' ? lim(Math.atan2(_mc.x + H.x, h), .3) : 0, 7, dt, 3);
  G('gR', ground && P.sup !== 'L' ? 1 : 0, 14); G('gL', ground && P.sup !== 'R' ? 1 : 0, 14); f.footR.rotation.x -= T.x * J.gR * Math.cos(f.legR.rotation.y); f.footL.rotation.x -= T.x * J.gL * Math.cos(f.legL.rotation.y);
  let up = 0; if (ground) { const c = Math.cos(T.x), s = Math.sin(T.x); up = -.0425 - Math.min(...[_fL, _fR].map(v => (v.y + H.y) * c - (v.z + H.z) * s)); }   // かたむけても、低いほうの刃がちょうど氷にふれるように
  G('up', lim(up, .2), 30); f.up = J.up;
  f.root.position.y = BLADE + P.lift + f.up;
  G('rz', P.roll + P.lean); f.root.rotation.z = J.rz + T.z; f.root.rotation.x = T.x;
  if (f.skirt) { G('fl', P.flare); const fl = J.fl; f.skirt.children.forEach(m => { if (m.morphTargetInfluences) m.morphTargetInfluences[0] = Math.max(0, fl); }); }
}

/* ── 道すじ：だ円（すこし波あり）を長さで測り、進んだ長さ s から位置と向きを出す ── */
const PATH = (() => {
  const N = 2048, pts = [], cum = [0];
  const at = u => new THREE.Vector2(TRACK.A * Math.cos(u), TRACK.B * Math.sin(u) + TRACK.W * Math.sin(3 * u));
  for (let i = 0; i <= N; i++) pts.push(at(i / N * Math.PI * 2));
  for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  return { N, pts, cum, len: cum[N] };
})();
function pathAt(s, lane = 0, out = {}) {   // lane … 内側へずらす量（ライオン）
  const L = PATH.len; s = ((s % L) + L) % L;
  let lo = 0, hi = PATH.N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (PATH.cum[m] <= s) lo = m; else hi = m; }
  const u = (lo + (s - PATH.cum[lo]) / Math.max(1e-6, PATH.cum[hi] - PATH.cum[lo])) / PATH.N * Math.PI * 2;   // 折れ線ではなく、曲線の式から位置と向きを出す（向きがカクカク変わらない）
  const tx = -TRACK.A * Math.sin(u), tz = TRACK.B * Math.cos(u) + 3 * TRACK.W * Math.cos(3 * u), tl = Math.hypot(tx, tz) || 1;
  let nx = tz / tl, nz = -tx / tl; const px = TRACK.A * Math.cos(u), pz = TRACK.B * Math.sin(u) + TRACK.W * Math.sin(3 * u);
  if (nx * px + nz * pz < 0) { nx = -nx; nz = -nz; }   // 外向き
  out.x = px - nx * lane; out.z = pz - nz * lane; out.yaw = Math.atan2(tx / tl, tz / tl);
  return out;
}
// カーブで体を内側へかたむける角度：道すじの曲がりぐあいと速さから（前のフレームとの差ではなく、道すじから直に求めるので、ゆれない）
const _c0 = {}, _c1 = {};
function curveLean(t, off = 0) { const s = sAt(Math.max(0, t)) + off, v = (sAt(t + .05) - sAt(Math.max(0, t - .05))) / .1; pathAt(s - .15, 0, _c0); pathAt(s + .15, 0, _c1); return Math.max(-LEAN_MAX, Math.min(LEAN_MAX, Math.atan(-wrapPi(_c1.yaw - _c0.yaw) / .3 * v * v / GRAV))); }
// 曲の時刻 t まで進んだ長さ s(t)。速さはふつう 1、スピンの間は 0、ステップはゆっくり、最初と最後のポーズは止まる。プログラムごとに先に計算する
let motion = null;
// 重い体の速さは急に変わらない：どの変わり目も、時間をかけてなめらかに（空中では変えない）。res … 転んだら、すべりながら遅くなり、立ってからまた速くなる
function buildMotion(tl, res = []) {
  const dt = 1 / 120, n = Math.ceil((C.CONFIG.musicEnd + 5) / dt), S = new Float32Array(n + 1);
  const st = x => ease(Math.max(0, Math.min(1, x))), win = (t, a, b, ra, rb) => st((t - a + ra) / ra) * (1 - st((t - b) / rb));   // a〜b で 1、前後 ra・rb 秒でなめらかに 0 へ
  const v = t => {
    if (t < 1.1) return 0;
    let m = st((t - 1.1) / 1.6) * (1 - st((t - C.CONFIG.finalPose + 1.2) / 1.2));
    for (const it of tl) {
      const k = it.kind;
      if (k === 'spin' || k === 'death') m *= 1 - win(t, it.key, it.end, 1.2, 1.5);
      else if (k === 'pspin') m *= 1 - win(t, it.key, (res[it.i] && !res[it.i].level ? it.key + 1.2 : it.end) - .1, 1.2, 1.3);   // ペアスピンがくずれたら、早めにすべり出す
      else if (k === 'step') m *= 1 - .38 * win(t, it.key + .4, it.end, .8, .8);
      else if (k === 'spiral' || k === 'spread' || k === 'inaba' || k === 'plift') m *= 1 - .15 * win(t, it.key + .3, it.end, .8, .8);
      else if (k === 'jump') m *= 1 + .12 * win(t, it.close + .5, it.key, .5, 1);
      if (res[it.i] && res[it.i].fail && (k === 'jump' || k === 'throw')) m *= 1 - .6 * win(t, it.key + .8, it.key + 1.5, .8, 1.3);
    }
    return m;
  };
  for (let i = 1; i <= n; i++) S[i] = S[i - 1] + v(i * dt) * SPEED * dt;
  motion = { S, dt, s0: PATH.len * .75 };
}
const sAt = t => { if (!motion) return 0; const i = Math.max(0, Math.min(motion.S.length - 2, t / motion.dt)), i0 = Math.floor(i), q = i - i0; return motion.s0 + motion.S[i0] * (1 - q) + motion.S[i0 + 1] * q; };

/* ── 向き：yaw = 道すじの向き ＋ face(t)。face は「後ろ向きになる」「回る」などの変化（ずっと足していく）。
   ジャンプの空中・スピン・ツイズルで回るのも face に足す（反時計回り）。曲の時刻 t だけで決まる */
const ease = p => p * p * (3 - 2 * p);
function faceAt(sk, t) { let f = 0; for (const s of sk.turns) { if (t <= s.t0) continue; const p = Math.min(1, (t - s.t0) / (s.t1 - s.t0)); f += s.d * s.e(p); } return f; }
const wrapPi = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const turnE = p => p * p * p * (p * (6 * p - 15) + 10);   // 向きの変化：回りはじめと終わりの力も、なめらかに
function addTurn(sk, t0, t1, d, e = turnE) { sk.turns.push({ t0, t1, d, e }); }
const turnTo = (sk, t0, t1, target, e = turnE) => addTurn(sk, t0, t1, wrapPi(target - faceAt(sk, t0)), e);
// 速さが、はじめの a でなめらかに上がり、終わりの b でなめらかに下がる回転（0〜1 の割合を返す）
const rampE = (a, b) => p => { p = Math.max(0, Math.min(1, p)); const I = u => u * u * u - u * u * u * u / 2, area = 1 - (a + b) / 2; return (p < a ? a * I(p / a) : p < 1 - b ? a / 2 + p - a : area - b * I((1 - p) / b)) / area; };
// 空中の回転：踏み切りで急に回りだしたり、着氷で急に止まったりしない
const airE = rampE(.22, .16);
const PRE = .1;   // 踏み切りの少し前から、氷の上で回りはじめる（実際のジャンプと同じ）
// スピン：はじめの ru 秒で速くなり、終わりの rd 秒でゆっくり（台形の速さを積分した形）
const trapE = rampE;

/* 技の結果が決まったら（出題を閉じたとき）、その技の向きの変化を予定する。r … judge の結果 */
const SPIN_REV = [1.1, 1.5, 1.9, 2.3, 2.7];   // レベル0〜4の、1秒あたりの回転数
function planElement(sk, it, r) {
  if (!game.vs && sk === skaters[0] && (r.fail && (it.kind === 'jump' || it.kind === 'throw') || it.kind === 'pspin' && !r.level)) {   // 転ぶ：そのあとの速さを計算し直し、最後のポーズの向きも合わせ直す
    buildMotion(game.tl, sk.res); if (game.pair) pair.begin(); else sk.turns.forEach(s => { if (s.lazy && s.lazy.fin) s.lazy.target = finalYaw(sk); });
  }
  if (game.pair) { pair.plan(it, r); return; }
  const E = C.ELEMENTS[it.el];
  if (it.kind === 'jump') {
    const R = r.fail ? 1 : r.rot, A = airTime(R);
    r.air = A; r.takeoff = it.key - A; r.R = R;
    if (!E.axel) turnTo(sk, it.close + .25, it.close + .75, Math.PI);   // 後ろ向きにすべって助走（アクセルは前向きのまま）
    else turnTo(sk, it.close + .25, it.close + .75, 0);
    addTurn(sk, r.takeoff - PRE, it.key + .02, R * Math.PI * 2, airE);
    if (!r.fail) turnTo(sk, it.key + .55, it.key + 1.05, 0);
    else turnTo(sk, it.key + 1.4, it.key + 1.9, 0);
  } else if (it.kind === 'spin') {
    const lv = r.level, rev = SPIN_REV[lv], D = lv ? it.end - it.key : 1.1;
    r.spinEnd = it.key + D; r.rev = rev;
    turnTo(sk, it.key - .7, it.key - .2, 0);
    addTurn(sk, it.key, it.key + D, rev * Math.PI * 2 * D * .78, trapE(.12, .2));
    const te = it.key + D;
    if (it.i < game.tl.length - 1) sk.turns.push({ t0: te + .05, t1: te + .55, d: 0, e: turnE, lazy: { target: Math.PI } });
    if (it.i < game.tl.length - 1) sk.turns.push({ t0: te + .9, t1: te + 1.4, d: 0, e: turnE, lazy: { target: 0 } });
    resolveLazy(sk);
  } else if (it.kind === 'step') {
    const lv = r.level, n = lv ? lv : 1, D = it.end - it.key, beat = C.MUSIC.beat;
    r.twz = [];
    for (let i = 0; i < n; i++) {
      let t0 = it.key + .5 + (D - 1.1) * (n === 1 ? .35 : i / (n - 1)) * .85;
      t0 = C.MUSIC.beat0 + Math.round((t0 - C.MUSIC.beat0) / beat) * beat;   // 拍に合わせる
      if (!lv && i === 0) break;
      addTurn(sk, t0, t0 + .46, Math.PI * 4, x => (1 - Math.cos(Math.PI * x)) / 2); r.twz.push(t0);
    }
    if (!lv) r.stumble = it.key + D * .4;
  } else if (it.kind === 'spread' || it.kind === 'inaba') {   // 横向きにすべる（足を一直線にひらく）
    turnTo(sk, it.key - .45, it.key + .05, Math.PI / 2);
    turnTo(sk, it.end - .15, it.end + .35, 0);
  }
  if (it.i === game.tl.length - 1) resolveLazy(sk, true);
}
// 最初と最後のポーズは、リンクの真ん中（カメラ）のほうを向く
function faceCenter(sk) {
  const q0 = pathAt(sAt(0) + (sk.ds || 0), sk.lane, {}), d0 = wrapPi(Math.atan2(-q0.x, -q0.z) - q0.yaw);
  addTurn(sk, -20, -19.9, d0); addTurn(sk, 1.1, 1.9, -d0);
  const tf = C.CONFIG.finalPose - .7;
  sk.turns.push({ t0: tf, t1: tf + .55, d: 0, e: turnE, lazy: { target: finalYaw(sk), fin: true } });
}
function finalYaw(sk) { const q = pathAt(sAt(C.CONFIG.finalPose) + (sk.ds || 0), sk.lane, {}); return wrapPi(Math.atan2(-q.x, -q.z) - q.yaw); }
function resolveLazy(sk, fin = false) {   // 回ったあとの向きを「後ろ向き」「前向き」にそろえる（それまでの回転を足した結果から、近いほうへ）。最後のポーズの向き（fin）は最後の技のあとで
  sk.turns.forEach(s => { if (s.lazy && (fin || !s.lazy.fin)) { const f = faceAt(sk, s.lazy.fin ? 1e9 : s.t0); s.d = wrapPi(s.lazy.target - f); delete s.lazy; } });   // 最後のポーズは、ほかの回転がすべて終わったあとの向きから
}

/* 技の動き。t は曲の時刻。結果 r が決まっている技だけ */
const ARMS_OUT = [[-.15, 0, -1.35], [-.15, 0, 1.35]];
const akimbo = (P, S) => { P['a' + S] = [-.25, 0, (S === 'L' ? -1 : 1) * .12]; P['e' + S] = 1.75; P['b' + S] = [1, 0, .15]; };   // 手を腰に当てて、肘を横へはる
function itemSpan(it, r) {
  if (game.pair) return pair.span(it);
  if (it.kind === 'jump') return [it.close, it.key + (r && r.fail ? 2.0 : 1.15)];
  const T0 = it.key - C.KIND_TIME[it.kind].pre;
  if (it.kind === 'spin') return [T0, (r && r.spinEnd ? r.spinEnd : it.end) + .75];
  return [T0, it.end + .3];
}
const TOE = .15;   // トウピックを氷に突いてから、体が浮くまでの秒数
// 片ひざを a だけ曲げて沈む（体の真下に足を置き、刃は氷に平ら）
function sink(P, a) { P.lR = [-a, 0, .04]; P.kR = a * 1.95; P.fR = -a * .92; }
function jumpPose(P, it, r, t) {
  const to = r.takeoff, k = it.key, axel = C.ELEMENTS[it.el].axel;
  if (t < to - .55) {   // 助走：後ろ向きにすべる（腕は前と横で「チェック」）
    P.tx = .3; P.kR = .45; P.lL = [.35, 0, -.15]; P.kL = .4; P.aL = [-.8, 0, -.7]; P.aR = [.3, 0, 1.0]; P.hdy = .6;
    if (axel) { P.hdy = 0; P.aL = [-.6, 0, -.9]; P.aR = [.4, 0, .9]; }
  } else if (t < to - TOE) {   // ため：すべる脚のひざを深く曲げて沈み、もう一方の脚を後ろへ大きく引く。腕も後ろへ引く
    const p = ease(Math.min(1, (t - (to - .55)) / (.5 - TOE)));
    sink(P, .25 + .68 * p); P.tx = .3 + .2 * p; P.hdx = -.2 * p;
    P.lL = [.45 + .55 * p, 0, -.12]; P.kL = axel ? .5 : .12; P.fL = axel ? 0 : .35;
    P.aL = [.3 + .5 * p, 0, -.95]; P.aR = [.3 + .5 * p, 0, .95]; P.k = 13;
  } else if (t < to) {   // 踏み切り：トウを氷に突いて（アクセルは、上げる脚を前へふり上げて）、ひざ・足首を一気にのばす。腕を前へふり上げる
    const p = ease((t - (to - TOE)) / TOE);
    sink(P, .93 * (1 - p)); P.fR = -.85 * (1 - p) + .5 * p; P.tx = .5 - .45 * p; P.hdx = -.2; P.k = 30;
    if (axel) { P.lL = [.9 - 2.1 * p, 0, -.1]; P.kL = .4 + .7 * p; } else { P.lL = [.85 - .5 * p, 0, -.05]; P.kL = .02; P.fL = .55; }
    P.aL = [.6 - 2.0 * p, 0, -.6]; P.aR = [.6 - 2.0 * p, 0, .6];
  } else if (t < k) {    // 空中：腕を胸の前で組み、脚をそろえて、まっすぐの軸で回る
    const p = (t - to) / (k - to), up = Math.max(0, 1 - (t - to) / .13), dn = ease(Math.min(1, Math.max(0, 1 - (k - t) / .17)));   // up … 浮いた直後　dn … 降りる準備
    P.lift = .5 * GRAV * (k - to) * (k - to) * p * (1 - p);
    P.hipY = HIP; P.tx = .02; P.lL = [-.2, 0, .1]; P.lR = [.03, 0, -.07]; P.kL = .32; P.kR = .05; P.fL = P.fR = .5;   // つま先までのびる
    P.aL = [-1.4, 0, .75]; P.aR = [-1.4, 0, -.75]; P.eL = P.eR = 1.75; P.bL = P.bR = [.6, .8, 0]; P.hdx = -.1; P.k = 22;   // 肘を曲げて、手を胸に引きつける
    if (up > 0) { P.lL = axel ? [-1.0 * up, 0, 0] : [.35 * up, 0, 0]; P.kL = axel ? 1.0 * up : .1; P.aL = [-1.45, 0, .75 - 1.0 * up]; P.aR = [-1.45, 0, -.75 + 1.0 * up]; }
    if (dn > 0) {   // 降りる足（右）をまっすぐ下へのばし、左ひざを前へ抜き、腕をほどきはじめる
      P.lL = [-.75 * dn, 0, .07 - .2 * dn]; P.kL = .1 + 1.0 * dn; P.lR = [-.06 * dn, 0, -.07 + .1 * dn]; P.fR = .5 - .2 * dn; P.tx = .02 + .13 * dn;
      P.aL = [-1.45 + .5 * dn, 0, .75 - 1.35 * dn]; P.aR = [-1.45 + .5 * dn, 0, -.75 + 1.35 * dn];
    }
    if (r.fail) P.lean = .3 * p * p; else if (!r.ok) P.lean = .1 * p * p;   // うまくいかないジャンプは、空中で軸がかたむく
  } else if (r.fail) {   // 転倒：しりもちをついてすべり、立ち上がる
    const q = t - k;
    if (q < 1.2) {   // 腰は重力で落ちて（自由落下）、しりもちをついたまますべる
      const a = ease(Math.min(1, q / .34)), m = (x, y) => x + (y - x) * a;
      P.hipY = Math.max(.1, HIP - .05 - .5 * GRAV * q * q); P.hipHard = true;
      P.lL = [m(-.4, -1.62), 0, -.25]; P.lR = [m(-.3, -1.95), 0, .25]; P.kL = m(.5, .15); P.kR = m(.5, 1.0); P.tx = -.35 * a; P.hdx = .2 * a;
      P.aL = [m(-.4, .9), 0, m(-1.3, -.5)]; P.aR = [m(-.4, .9), 0, m(1.3, .5)]; P.eL = P.eR = .35; P.k = q < .4 ? 18 : 9;
    } else {   // 深くしゃがんだ形になって、足に体重をのせてから立ち上がる
      const a = ease(Math.min(1, (q - 1.2) / .35)), b = ease(Math.min(1, Math.max(0, (q - 1.5) / .5)));
      P.sup = 'both'; P.kL = P.kR = 2.3 - 1.7 * b; P.lL = [-2.1 + 1.8 * b, 0, -.1]; P.lR = [-2.1 + 1.8 * b, 0, .1]; P.fL = P.fR = -.2 - .1 * b; P.tx = .95 - .6 * b; P.hdx = -.3 + .3 * b; P.aL = [-.9, 0, -.4]; P.aR = [-.9, 0, .4]; P.k = 9;
      if (a < 1) { P.hipY = .1 + .14 * a; P.hipHard = true; }
    }
  } else {               // 着氷：右足で後ろ向きに降りて、左足を後ろへのばし、腕を広げる。成功ならそのあと華やかなポーズ
    // つま先からふれて、ひざが深く沈んで衝撃を受けとめ、のび上がりながら後ろ向きに流れていく。左足は前から後ろへ大きく回す
    const q = t - k, dip = q < .12 ? ease(q / .12) : Math.exp(-(q - .12) * 4.4), w = ease(Math.min(1, q / .36));
    sink(P, .14 + (.62 + .09 * r.R) * dip); if (q < .05) P.fR = .15;
    P.tx = .18 + .36 * dip; P.hdx = -.24 * dip; P.hdy = 0;
    P.lL = [-.75 + 1.8 * w, 0, -.13 - .55 * Math.sin(Math.PI * w) - .1 * w]; P.kL = 1.1 * (1 - w) + .04; P.fL = .45;
    P.aL = [-.15 - .3 * dip, 0, -1.4 + .3 * dip]; P.aR = [-.15 - .3 * dip, 0, 1.4 - .3 * dip];
    P.lean = .13 * Math.exp(-q * 2.6); P.flare = .9 * Math.exp(-q * 5); P.k = q < .16 ? 24 : 13;
    if (r.ok && q > .45) { P.tx = -.05; P.aL = [-.4, 0, -2.5]; P.aR = [-.4, 0, 2.5]; P.hdx = -.35; P.lL = [.8, 0, -.2]; P.k = 7; }
    else if (r.n <= r.need - 2 && q > .15 && q < .7) { P.tz = .25 * Math.sin(q * 22); P.lL = [.2, 0, -.2]; P.sup = 'both'; P.aL = [-.9, 0, -1.7]; P.aR = [.2, 0, 1.1]; }
  }
}
function spinPos(P, pos, q, fail) {   // スピンの姿勢。q … スピンの中の進み（0〜1）
  if (pos === 'upright') {
    P.tx = -.05; P.kR = .05; P.lL = [-.75, 0, .32]; P.kL = 1.5; P.hdx = -.15;
    const up = Math.min(1, q * 1.8);
    P.aL = [-.3 - 2.6 * up, 0, -1.3 + 1.1 * up]; P.aR = [-.3 - 2.6 * up, 0, 1.3 - 1.1 * up];
  } else if (pos === 'sit') {
    P.lR = [-1.5, 0, .05]; P.kR = 1.5; P.lL = [-1.48, 0, -.12]; P.kL = 0; P.tx = .75; P.hdx = -.55;
    P.aL = [-1.25, 0, -.1]; P.aR = [-1.25, 0, .1]; P.eL = P.eR = .45; P.bL = P.bR = [.8, -.4, 0];
  } else {   // camel
    P.lR = [0, 0, 0]; P.kR = 0; P.tx = 1.12; P.lL = [1.6, 0, 0]; P.kL = 0; P.hdx = -1.15;
    P.aL = [0, 0, -1.45]; P.aR = [0, 0, 1.45]; P.eL = P.eR = .15;
  }
  if (fail) { P.tz = .3 * Math.sin(q * 30); P.aL = [-1.2, 0, -1.8]; P.aR = [.3, 0, 1.6]; }
}
function spinPose(P, it, r, t) {
  const E = C.ELEMENTS[it.el];
  if (t < it.key) { P.tx = .4; P.kR = .75; P.lL = [.7, 0, -.4]; P.kL = .2; P.aL = ARMS_OUT[0]; P.aR = ARMS_OUT[1]; return; }   // 入り：深くかがんで大きな円を描く
  if (t < r.spinEnd) {
    const q = (t - it.key) / (r.spinEnd - it.key);
    const npos = r.level >= 3 ? E.pos.length : r.level >= 2 ? Math.min(2, E.pos.length) : 1;
    const pos = E.pos[Math.min(npos - 1, Math.floor(q * npos))];
    spinPos(P, pos, (q * npos) % 1, r.level === 0);
    P.flare = Math.min(1, .25 + .2 * r.level); P.k = 12;
    return;
  }
  P.tx = .3; P.kR = .4; P.lL = [.9, 0, -.3]; P.aL = [-.2, 0, -1.5]; P.aR = [-.2, 0, 1.5]; P.hdx = -.2;   // 出口：後ろ向きにすーっと
  if (r.level === 0) { P.sup = 'both'; P.lL = [.1, 0, -.2]; P.tz = .15; P.aL = [-.9, 0, -1.6]; }
}
function stepPose(P, it, r, t) {
  const b = (t - C.MUSIC.beat0) / C.MUSIC.beat, ph = Math.sin(Math.PI * b);
  P.tx = .35 + .1 * Math.abs(ph); P.kR = .45 + .25 * Math.abs(ph); P.ty = .45 * ph; P.k = 14;
  const fl = Math.floor(b) % 4;
  P.aL = fl < 2 ? [-2.6, 0, -.5] : [-.4, 0, -1.6]; P.aR = fl < 2 ? [.3, 0, 1.1] : [-2.4, 0, .6];
  P.lL = [.4 + .3 * Math.max(0, ph), 0, -.2]; P.kL = .5; P.hdy = -.4 * ph;
  for (const t0 of r.twz || []) if (t >= t0 - .05 && t < t0 + .5) { P.aL = [-2.9, 0, -.2]; P.aR = [-2.9, 0, .2]; P.lL = [-.15, 0, .1]; P.kL = .8; P.tx = 0; P.ty = 0; P.kR = .1; P.hdy = 0; }
  if (r.stumble && t > r.stumble && t < r.stumble + 1.0) { P.tx = .95; P.kR = 1.0; P.sup = 'R'; P.aR = [-.9, 0, .3]; P.aL = [-.5, 0, -1.6]; P.lL = [.3, 0, -.3]; P.ty = 0; P.k = 9; }
}
function spiralPose(P, it, r, t) {
  if (t < it.key) { P.tx = .3; P.kR = .3; P.aL = ARMS_OUT[0]; P.aR = ARMS_OUT[1]; return; }
  const q = (t - it.key) / (it.end - it.key);
  P.kR = 0; P.lR = [0, 0, 0]; P.k = 5;
  if (r.ok) { P.tx = 1.0; P.lL = [1.85, 0, -.05]; P.kL = 0; P.hdx = -.8; P.aL = [-1.5, 0, -.55]; P.aR = [-.1, 0, 1.45]; P.eL = P.eR = .15; }
  else { const w = q < .45; P.tx = w ? .6 : .3; P.lL = w ? [.7, 0, -.2] : [.1, 0, -.15]; P.tz = w ? .22 * Math.sin(q * 40) : 0; P.aL = [-1.1, 0, -1.8]; P.aR = [.2, 0, 1.4]; if (!w) P.sup = 'both'; }
  if (q > .88) { P.tx = .25; P.lL = [.5, 0, -.2]; }
}
function spreadPose(P, it, r, t) {
  if (t < it.key) { P.tx = .25; P.kR = .3; P.aL = ARMS_OUT[0]; P.aR = ARMS_OUT[1]; return; }
  const q = (t - it.key) / (it.end - it.key);
  P.sup = 'both'; P.k = 6;
  if (r.ok || q < .25) { P.lL = [0, 1.25, -.36]; P.lR = [0, -1.25, .36]; P.kL = P.kR = 0; P.tx = -.42; P.hdx = -.4; P.aL = [-.5, 0, -2.1]; P.aR = [-.5, 0, 2.1]; }
  if (!r.ok && q >= .25) { P.lL = [0, .4, -.15]; P.lR = [0, -.4, .15]; P.tz = q < .6 ? .25 * Math.sin(q * 35) : 0; P.tx = .4; P.aL = [-1.0, 0, -1.8]; P.aR = [.3, 0, 1.5]; }
  if (q > .9) { P.lL = [0, 0, -.1]; P.lR = [0, 0, .1]; P.tx = .2; }
}
/* イナバウアー：横向きにすべりながら、前の足（右）のひざを曲げ、後ろの足（左）はまっすぐ横へ伸ばし、上体を後ろへそらす。
   正解の数 d で深さが変わる（1：挑戦＝少しそらす／2：深く美しく＝大きくそらして腕を広げる／3：スペシャル＝頭が下がるほど深くそらし、腕を頭の上から後ろへ流す）。
   0問：入ろうとしてバランスをくずし、両足で立ち直る（減点） */
function inabaPose(P, it, r, t) {
  if (t < it.key) { P.tx = .25; P.kR = .35; P.aL = ARMS_OUT[0]; P.aR = ARMS_OUT[1]; return; }
  const q = (t - it.key) / (it.end - it.key), d = Math.min(3, r.n);
  P.sup = 'both'; P.k = 3.2 + .4 * d;
  const bentLeg = (kR, zR) => {   // 曲げた足の高さに合わせて、伸ばした足の開きを決める（両方の刃が氷につく）
    const a = kR * .62, h = (THIGH * Math.cos(a) + (SHIN - ANKLE) * Math.cos(kR - a) + ANKLE) * Math.cos(zR);
    P.lR = [-a, -1.2, zR]; P.kR = kR; P.fR = a - kR; P.lL = [-.0101, 1.2, -Math.acos(Math.min(1, h / (THIGH + SHIN)))]; P.kL = 0;
  };
  if (d === 0) {
    if (q < .3) { bentLeg(.5, .1); P.tx = -.3; P.aL = [-.4, 0, -1.6]; P.aR = [-.4, 0, 1.6]; }
    else { P.lL = [0, .4, -.15]; P.lR = [0, -.4, .15]; P.kL = P.kR = .3; P.tz = q < .65 ? .28 * Math.sin(q * 36) : 0; P.tx = .45; P.aL = [-1.0, 0, -1.9]; P.aR = [.3, 0, 1.6]; P.k = 8; }
  } else {
    const wave = Math.sin(Math.PI * (t - C.MUSIC.beat0) / C.MUSIC.beat / 2);
    bentLeg(.6 + .33 * d, .08);
    P.tx = -(.25 + .3 * d); P.hdx = -.25 * d;
    if (d === 1) { P.aL = [-.3, 0, -1.5]; P.aR = [-.3, 0, 1.5]; }
    else if (d === 2) { P.aL = [-1.0 - .1 * wave, 0, -2.2]; P.aR = [-1.0 + .1 * wave, 0, 2.2]; }
    else { P.aL = [-2.7 - .15 * wave, 0, -.55]; P.aR = [-2.7 + .15 * wave, 0, .55]; P.flare = .25; }
  }
  if (q > .88) { P.lL = [0, 0, -.1]; P.lR = [0, 0, .1]; P.kL = P.kR = .25; P.tx = .2; P.hdx = 0; P.k = 6; }
}
// 曲の気分に合わせた腕の振り付け（技のない所）。b は拍
function moodArms(P, t, back) {
  const mood = C.moodAt(t), b = (t - C.MUSIC.beat0) / C.MUSIC.beat, s2 = Math.sin(Math.PI * b / 2), s4 = Math.sin(Math.PI * b / 4);
  if (back) { P.aL = [-.7, 0, -1.0 + .2 * s4]; P.aR = [.2, 0, 1.2 - .2 * s4]; P.hdy = .5; return; }
  if (mood === 'light') { P.aL = [-.45 + .3 * s2, 0, -1.05 + .25 * s4]; P.aR = [-.45 - .3 * s2, 0, 1.05 - .25 * s4]; P.hdy = .15 * s4; }
  else if (mood === 'power') {   // フラメンコ風：4拍ごとに片手を頭の上へ、もう片方は腰に
    const side = Math.floor(b / 4) % 2;
    if (side) { P.aL = [-.3, 0, -2.75]; akimbo(P, 'R'); P.hdy = -.35; P.tz = .07; } else { P.aR = [-.3, 0, 2.75]; akimbo(P, 'L'); P.hdy = .35; P.tz = -.07; }
    P.k = 7;
  } else if (mood === 'calm') { P.aL = [-.35, 0, -1.25 - .35 * s4]; P.aR = [-.35, 0, 1.25 + .35 * s4]; P.hdx = -.1; P.k = 5; }
  else if (mood === 'build') { const sec = C.sectionAt(t), u = Math.min(1, (t - sec.from) / Math.min(12, sec.to - sec.from)); P.aL = [-.6 - 1.2 * u * (.5 + .5 * s2), 0, -1.2]; P.aR = [-.2, 0, 1.3 + .4 * u]; P.hdx = -.2 * u; }
  else if (mood === 'serene') {   // ノクターンの導入：8拍かけて、腕を前の低い所から横へゆっくりひらいて、また閉じる（左右は少しずらす）
    const u = (1 - Math.cos(Math.PI * b / 8)) / 2, v = (1 - Math.cos(Math.PI * (b - 1.5) / 8)) / 2;
    P.aL = [-.55 - .45 * u, 0, -.45 - .85 * u]; P.aR = [-.55 - .45 * v, 0, .45 + .85 * v]; P.hdx = .08 - .18 * u; P.hdy = .12 * (u - v); P.k = 3.5;
  } else if (mood === 'flow') {   // ノクターン A：4拍ごとに、つばさのように左右の腕が交互に上がる
    const w = (1 - Math.cos(Math.PI * b / 4)) / 2;
    P.aL = [-.35 - .75 * w, 0, -1.15 - .35 * w]; P.aR = [-.35 - .75 * (1 - w), 0, 1.15 + .35 * (1 - w)]; P.hdy = .25 * (w - .5); P.hdx = -.08; P.k = 4.5;
  } else if (mood === 'soar') {   // ノクターン A′：2小節（8拍）ごとに、片手を高く上げてもう片方を大きく横へ。胸を少しそらす
    const side = Math.floor(b / 8) % 2, sw = Math.sin(Math.PI * b / 4) * .12;
    if (side) { P.aL = [-2.55 - sw, 0, -.75]; P.aR = [-.3, 0, 1.6 + sw]; P.hdy = -.3; } else { P.aR = [-2.55 + sw, 0, .75]; P.aL = [-.3, 0, -1.6 - sw]; P.hdy = .3; }
    P.hdx = -.22; P.k = 5;
  } else if (mood === 'waltz') {   // 花のワルツ：2小節（6拍）かけて片手をまるく頭の上へ、次の2小節でもう片方へ（バランセのように体も左右へゆれる）。big はふくらむ所で大きく
    const A = C.sectionAt(t).big ? 1 : .7, w = (1 - Math.cos(Math.PI * b / 6)) / 2;
    P.aL = [-.45 - .3 * w, 0, -1.15 - 1.45 * A * w]; P.aR = [-.45 - .3 * (1 - w), 0, 1.15 + 1.45 * A * (1 - w)];
    P.tz = .08 * A * (2 * w - 1); P.hdy = .3 * (.5 - w); P.hdx = -.1 * A; P.k = 5;
  } else if (mood === 'swan') {   // 白鳥の湖：腕を横にひろげ、2拍かけてつばさのようにゆっくり上下させる（左右は少しずらす）。big は大きく、体も少し前へ
    const A = C.sectionAt(t).big ? 1 : .6, wl = Math.sin(Math.PI * b / 2), wr = Math.sin(Math.PI * (b - .25) / 2);
    P.aL = [-.25, 0, -1.4 - .55 * A * wl]; P.aR = [-.25, 0, 1.4 + .55 * A * wr]; P.tx += .08 * A; P.hdx = .05 - .12 * A * wl; P.k = 6;
  } else if (mood === 'tango') {   // タンゴ：相手と組むように片手を前へ、もう片方は横に高く。2拍ごとに顔を左右へきっとふる。big の所は4拍ごとに腕を組みかえ、体もかたむける
    const big = C.sectionAt(t).big, side = Math.floor(b / 2) % 2 ? 1 : -1, sw = big && Math.floor(b / 4) % 2;
    const fr = [-1.25, 0, .85], hi = [-.5, 0, 1.75 + (big ? .45 : 0)];
    if (sw) { P.aR = fr; P.aL = [hi[0], 0, -hi[2]]; } else { P.aL = [fr[0], 0, -fr[2]]; P.aR = hi; }
    P.hdy = .45 * side; P.tz = big ? .06 * side : 0; P.hdx = -.12; P.k = 14;
  } else if (mood === 'winter') {   // ヴィヴァルディ「冬」：ふだんは寒さにふるえるように、8分音符でこまかくふるえながら4拍ごとに左右の腕を交互に前へ。
    // big（ヴァイオリンのソロ）は、2拍ごとに片手をななめ上へきっとのばし、もう片方は後ろの下へ。顔は上げた手の方へ
    const tr = Math.sin(Math.PI * 4 * b);
    if (C.sectionAt(t).big) {
      const side = Math.floor(b / 2) % 2 ? 1 : -1, hi = [-.45, 0, 2.35], lo = [.45, 0, .65];
      if (side > 0) { P.aR = [hi[0] + .05 * tr, 0, hi[2]]; P.aL = [lo[0], 0, -lo[2]]; } else { P.aL = [hi[0] + .05 * tr, 0, -hi[2]]; P.aR = lo; }
      P.hdy = -.35 * side; P.hdx = -.2; P.tz = .06 * side; P.k = 16;
    } else {
      const w = (1 - Math.cos(Math.PI * b / 4)) / 2;
      P.aL = [-.7 - .5 * w + .07 * tr, 0, -.85 - .45 * w]; P.aR = [-.7 - .5 * (1 - w) - .07 * tr, 0, .85 + .45 * (1 - w)];
      P.hdy = .2 * (w - .5); P.hdx = .06; P.tz = .015 * tr; P.k = 9;
    }
  } else if (mood === 'mozart') {   // アイネ・クライネ：宮廷のおどりのように、2拍ごとに片手を前へさし出し、もう片方は横でまるく。1拍ごとに軽くはずむ。big は手を高く
    const big = C.sectionAt(t).big, side = Math.floor(b / 2) % 2 ? 1 : -1, hop = Math.abs(Math.sin(Math.PI * b)), A = big ? 1 : .6;
    const fr = [-1.0 - .75 * A, 0, .5], sd = [-.3, 0, 1.15 + .5 * A];
    if (side > 0) { P.aR = fr; P.aL = [sd[0], 0, -sd[2]]; } else { P.aL = [fr[0], 0, -fr[2]]; P.aR = sd; }
    P.hdy = -.22 * side; P.tz = .05 * side; P.hdx = -.12 * A - .06 * hop; P.tx += .06 * hop; P.k = 9;
  } else if (mood === 'gallop') {   // ウィリアム・テル：手綱を持つように両手を前にそろえ、馬がかけるリズムで上下にはずむ。big は4拍ごとに片手を高くかかげる
    const g = Math.abs(Math.sin(Math.PI * b)), side = Math.floor(b / 4) % 2;
    P.aL = [-1.05 - .3 * g, 0, .1]; P.aR = [-1.05 - .3 * g, 0, -.1]; P.eL = P.eR = 1.0 + .45 * g; P.bL = P.bR = [.15, 1, 0]; P.tx += .12 + .08 * g; P.hdx = -.2 - .08 * g; P.k = 15;
    if (C.sectionAt(t).big) { if (side) { P.aR = [-2.7, 0, .55 + .15 * g]; P.eR = .25; P.bR = null; } else { P.aL = [-2.7, 0, -.55 - .15 * g]; P.eL = .25; P.bL = null; } P.hdy = side ? -.2 : .2; }
  } else if (mood === 'canon') {   // カノン：左手のうごきを、2拍おくれて右手が追いかける（追いかけっこの曲のように）。8拍で前から上、横へとまるく回す。big は大きく
    const A = C.sectionAt(t).big ? 1 : .6, arc = x => { const u = (1 - Math.cos(Math.PI * x / 4)) / 2; return [-.4 - .5 * u, 0, .75 + 1.75 * A * u]; };
    const l = arc(b), q = arc(b - 2); P.aL = [l[0], 0, -l[2]]; P.aR = q;
    P.hdy = .16 * (l[2] - q[2]); P.tz = .035 * (q[2] - l[2]); P.hdx = -.08 * A; P.k = 5;
  } else if (mood === 'etude') {   // 別れの曲：去っていく人へ手をのばすように、片手を胸からゆっくり前へさし出し、また胸へもどす。4拍ごとに左右を入れかえる。big は高く、胸をひらいて
    const A = C.sectionAt(t).big ? 1 : .45, side = Math.floor(b / 4) % 2 ? 1 : -1, u = (1 - Math.cos(Math.PI * b / 2)) / 2;
    const go = [-1.0 - .75 * A * u, 0, -.5 + .85 * u], ot = [-.3 - .2 * u, 0, .8 + (.25 + .4 * A) * u];
    if (side > 0) { P.aR = go; P.aL = [ot[0], 0, -ot[2]]; } else { P.aL = [go[0], 0, -go[2]]; P.aR = ot; }
    P.hdy = -.2 * side * u; P.tz = .04 * side * u; P.hdx = .1 - (.12 + .16 * A) * u; P.k = 4.5;
  } else if (mood === 'moon') {   // 月の光：水面から月をすくうように、両手を前の低い所からゆっくり持ち上げてひらき、また低くもどす（8拍）。左右は少しずらす。big は頭の上まで
    const A = C.sectionAt(t).big ? 1 : .5, up = x => (1 - Math.cos(Math.PI * x / 4)) / 2, l = up(b), q = up(b - .7), f = (u, s) => [-.55 - .95 * A * u, 0, s * (.12 + (.75 + .75 * A) * u)];
    P.aL = f(l, -1); P.aR = f(q, 1); P.hdx = .12 - (.2 + .16 * A) * l; P.hdy = .12 * Math.sin(Math.PI * b / 8); P.k = 4.5;
  } else if (mood === 'climax') { const a = Math.abs(Math.sin(Math.PI * b)); P.aL = [-.3, 0, -1.5 - .9 * a]; P.aR = [-.3, 0, 1.5 + .9 * a]; P.hdx = -.25 * a; P.k = 14; }
  else { P.aL = [-.5, 0, -1.4]; P.aR = [-.5, 0, 1.4]; }
}
function glidePose(P, sk, t) {
  const face = faceAt(sk, t), back = Math.cos(face) < 0;
  const b = (t - C.MUSIC.beat0) / C.MUSIC.beat, st = (b / (C.MUSIC.meter || 2)) % 2, s = st % 1, push = Math.sin(Math.PI * s), L = st < 1;   // ひとけりは2拍（3拍子の花のワルツは1小節＝3拍）
  const fr = [-.36 + .95 * push, 0, .32 * push], kf = .72 - .68 * push, ks = .72 - .4 * push;   // のばす脚は、ひざを曲げた所からまっすぐ後ろ横へ押し、また曲げて引きよせる。支える脚は沈んでからのび上がる
  P.tx = (back ? .3 : .27) + .08 * (1 - push);
  if (L) { P.lL = [fr[0], 0, -fr[2]]; P.kL = kf; P.kR = ks; P.sup = 'R'; P.fL = .1 + .4 * push; } else { P.lR = fr; P.kR = kf; P.kL = ks; P.sup = 'L'; P.fR = .1 + .4 * push; }
  P.ty = (L ? 1 : -1) * .12 * push;
  moodArms(P, t, back);
  P.tz += (L ? -1 : 1) * .05 * push;   // 支える足のほうへ体重を移す
}
function openingPose(P, t) {
  const op = C.SONGS[C.SONG].opening;
  if (op === 'mozart') {   // はじめのポーズ（アイネ・クライネ）：片手を胸に当てて軽くおじぎをし、最初の音（1.03）で顔を上げて、両手をはなやかにひらく
    const u = ease(Math.min(1, Math.max(0, (t - .82) / .25)));
    P.sup = 'R'; P.lL = [-.3 + .1 * u, 0, .06]; P.kL = .1; P.kR = .3 - .2 * u; P.tx = .5 - .5 * u; P.hdx = .3 - .5 * u; P.hdy = 0;
    P.aL = [-1.2 + .8 * u, 0, .45 - 2.3 * u]; P.aR = [.2 - .6 * u, 0, .8 + 1.05 * u]; P.k = 11;
    return;
  }
  if (op === 'tell') {   // はじめのポーズ（ウィリアム・テル）：弓を引くように、左手をまっすぐ横へのばし、右手を胸へ引く。顔は的のほう。1 秒で手をはなす
    const u = ease(Math.min(1, Math.max(0, (t - .95) / .2)));
    P.sup = 'both'; P.lL = [0, 0, -.22]; P.lR = [0, 0, .22]; P.kL = P.kR = .12; P.tx = 0; P.hdx = -.08; P.hdy = -.75 + .4 * u; P.tz = .05;
    P.aL = [-.2, 0, -1.62]; P.aR = [-1.35 + 1.0 * u, 0, -.55 + 2.4 * u]; P.eL = .04; P.eR = 1.9 - 1.6 * u; P.bR = [1, .1, 0]; P.k = 12;
    return;
  }
  if (op === 'canon') {   // はじめのポーズ（カノン）：両手を胸の前で合わせて目をふせるようにうつむき、最初の音（1.20）から左手、少しおくれて右手をひらく
    const u = ease(Math.min(1, Math.max(0, (t - .55) / .7))), w = ease(Math.min(1, Math.max(0, (t - .85) / .65)));
    P.sup = 'R'; P.lL = [-.18, 0, .08]; P.kL = .15; P.kR = .08; P.tx = .12 - .1 * u; P.hdx = .32 - .42 * u; P.hdy = .2 * (u - w);
    P.aL = [-1.25 + .7 * u, 0, .5 - 1.8 * u]; P.aR = [-1.25 + .7 * w, 0, -.5 + 1.8 * w]; P.k = 5;
    return;
  }
  if (op === 'moon') {   // はじめのポーズ（月の光）：両手を前の低い所でそろえて水面を見つめ、最初の音（1.27）から、月をすくうように両手を持ち上げて見上げる
    const u = ease(Math.min(1, Math.max(0, (t - .6) / 1.1)));
    P.sup = 'R'; P.lL = [-.25, 0, .06]; P.kL = .15; P.kR = .16 - .08 * u; P.tx = .22 - .2 * u; P.hdx = .38 - .6 * u; P.hdy = 0;
    P.aL = [-.6 - 1.2 * u, 0, .12 - .55 * u]; P.aR = [-.6 - 1.2 * u, 0, -.12 + .55 * u]; P.k = 4;
    return;
  }
  if (op === 'etude') {   // はじめのポーズ（別れの曲）：両手を胸に重ねてうつむき、主題の最初の音（1.20）から、右手をゆっくり前へのばして顔を上げる
    const u = ease(Math.min(1, Math.max(0, (t - .6) / .95)));
    P.sup = 'R'; P.lL = [-.22, 0, .08]; P.kL = .18; P.kR = .1; P.tx = .16 - .1 * u; P.hdx = .34 - .42 * u; P.hdy = .15 - .3 * u;
    P.aL = [-1.3 + .75 * u, 0, .65 - 1.35 * u]; P.aR = [-1.3 - .2 * u, 0, -.65 + 1.0 * u]; P.eL = P.eR = 1.75 - 1.5 * u; P.bL = P.bR = [.6, .8, 0]; P.k = 4.5;
    return;
  }
  if (C.SONGS[C.SONG].opening === 'winter') {   // はじめのポーズ（冬）：両手で肩をだくように腕を胸の前で組み、寒さにふるえる。0.9 秒から腕を前へひらき顔を上げる
    const u = ease(Math.min(1, Math.max(0, (t - .9) / .6))), tr = Math.sin(t * 2 * Math.PI / .306) * (1 - u);
    P.sup = 'both'; P.lL = [0, 0, -.06]; P.kL = P.kR = .25; P.tx = .25 - .15 * u; P.hdx = .3 - .3 * u; P.hdy = 0; P.tz = .02 * tr;
    P.aL = [-1.35 + .55 * u + .06 * tr, 0, .55 - 1.4 * u]; P.aR = [-1.35 + .65 * u - .06 * tr, 0, -.55 + 1.4 * u]; P.k = 9;
    return;
  }
  if (C.SONGS[C.SONG].opening === 'swan') {   // はじめのポーズ（白鳥の湖）：手首を前で低く交差してうつむき、最初の音（1.11）からつばさのように腕をひろげて顔を上げる
    const u = ease(Math.min(1, Math.max(0, (t - .95) / .55)));
    P.sup = 'R'; P.lL = [-.25, 0, .1]; P.kL = .15; P.kR = .1; P.tx = .2 - .15 * u; P.hdx = .4 - .45 * u; P.hdy = 0;
    P.aL = [-.45 + .2 * u, 0, .2 - 1.75 * u]; P.aR = [-.45 + .2 * u, 0, -.2 + 1.75 * u]; P.k = 5;
    return;
  }
  if (C.SONGS[C.SONG].opening === 'tango') {   // はじめのポーズ（タンゴ）：両手を胸の前で交差してうつむき、最初の強い音（0.28）で片手を頭の上へ、もう片方を後ろへはらい、顔をきっと横へ
    const u = ease(Math.min(1, Math.max(0, (t - .22) / .22))), m = (a, z) => a.map((x, i) => x + (z[i] - x) * u);
    P.sup = 'R'; P.lL = [-.4, 0, .12]; P.kL = .1; P.kR = .2;
    P.aL = m([-1.1, 0, .25], [-.3, 0, -2.75]); P.aR = m([-1.1, 0, -.25], [.45, 0, .9]);
    P.tx = .15 - .2 * u; P.hdx = .3 - .4 * u; P.hdy = .5 * u; P.k = 10;
    return;
  }
  if (C.SONGS[C.SONG].opening === 'waltz') {   // はじめのポーズ（花のワルツ）：両手を低く横へひろげ、片足を前に出して首をかしげる。最初の音（1.41）までに右手をまるく頭の上へ
    P.sup = 'R'; P.lL = [-.35, 0, .08]; P.kL = .05; P.kR = .15; P.tx = .1; P.hdx = .1; P.hdy = .25; P.tz = -.05;
    P.aL = [-.15, 0, -.75]; P.aR = [-.15, 0, .75]; P.k = 4;
    if (t > .3) { const u = ease(Math.min(1, (t - .3) / 1.1)); P.aR = [-.15 - .35 * u, 0, .75 + 1.95 * u]; P.aL = [-.15 - .25 * u, 0, -.75 - .55 * u]; P.hdy = .25 - .45 * u; P.hdx = .1 - .3 * u; P.tz = -.05 + .1 * u; }
    return;
  }
  if (C.SONGS[C.SONG].opening === 'nocturne') {   // はじめのポーズ（ノクターン）：両手を前で低くそろえて少しうつむき、最初の和音で腕をふわりと横へひらいて顔を上げる
    P.sup = 'R'; P.lL = [-.2, 0, .1]; P.kL = .18; P.kR = .06; P.tx = .06; P.hdx = .15; P.hdy = -.2;
    P.aL = [-.55, 0, -.28]; P.aR = [-.55, 0, .28]; P.k = 4;
    if (t > .2) { const u = ease(Math.min(1, (t - .2) / 1.3)); P.aL = [-.55 - .7 * u, 0, -.28 - 1.0 * u]; P.aR = [-.55 - .7 * u, 0, .28 + 1.0 * u]; P.hdx = .15 - .4 * u; P.hdy = -.2 + .2 * u; }
    return;
  }
  // はじめのポーズ（カルメン）：片手を頭の上に、もう片方は腰に、顔は横へ。最初の和音ごとに少し動く
  P.sup = 'R'; P.lL = [-.3, 0, .16]; P.kL = .25; P.kR = .08; P.tx = .02; P.tz = -.08; P.hdy = .45; P.hdx = -.12;
  P.aL = [-2.65, 0, -.45]; P.eL = 1.0; akimbo(P, 'R'); P.k = 6;
  if (t > .3 && t < 1.5) { const a = Math.max(0, Math.sin(Math.PI * ((t - .3) / .377))); P.aL = [-2.65 - .15 * a, 0, -.45 - .2 * a]; P.hdy = .45 - .25 * a; }
}
function finalPose(P, t) {
  const en = C.SONGS[C.SONG].ending;
  if (en === 'mozart') {   // 最後のポーズ（アイネ・クライネ）：片足を後ろへ引いて、片手をななめ上へ、もう片方は胸の前へ。宮廷のあいさつのように
    P.sup = 'R'; P.kR = .4; P.lL = [.6, 0, .12]; P.kL = .1; P.tx = .08; P.hdx = -.28; P.hdy = -.3;
    P.aL = [-1.25, 0, .4]; P.aR = [-.5, 0, 2.4]; P.k = 11;
  } else if (en === 'tell') {   // 最後のポーズ（ウィリアム・テル）：大きくふみこんで、弓を引いた形で止まる
    P.sup = 'both'; P.lL = [0, .5, -.42]; P.lR = [0, -.5, .3]; P.kL = 0; P.kR = .35; P.tx = -.08; P.hdx = -.15; P.hdy = -.75; P.tz = .1;
    P.aL = [-.25, 0, -1.95]; P.aR = [-1.35, 0, -.5]; P.eL = .04; P.eR = 1.9; P.bR = [1, .1, 0]; P.k = 16;
  } else if (en === 'canon') {   // 最後のポーズ（カノン）：後ろの足をのばして、両手を頭の上でまるく合わせ、空を見上げる
    P.sup = 'R'; P.kR = .1; P.lL = [.6, 0, -.05]; P.kL = 0; P.tx = -.06; P.hdx = -.38; P.hdy = 0;
    P.aL = [-2.75, 0, -.42]; P.aR = [-2.75, 0, .42]; P.eL = P.eR = 1.0; P.bL = P.bR = [1, 0, 0]; P.k = 4;
  } else if (en === 'moon') {   // 最後のポーズ（月の光）：後ろの足をのばし、両手をそろえてななめ上の月へさしのべて見上げる
    P.sup = 'R'; P.kR = .12; P.lL = [.7, 0, -.06]; P.kL = 0; P.tx = -.02; P.tz = -.06; P.hdx = -.36; P.hdy = -.3;
    P.aL = [-1.45, 0, .3]; P.aR = [-2.1, 0, 1.0]; P.eL = .3; P.eR = .12; P.k = 3.5;   // 左手は顔にかからない高さに
  } else if (en === 'etude') {   // 最後のポーズ（別れの曲）：後ろの足をのばし、片手を遠くへさしのべて見送り、もう片方の手は胸に
    P.sup = 'R'; P.kR = .15; P.lL = [.75, 0, -.06]; P.kL = 0; P.tx = .06; P.hdx = -.26; P.hdy = -.3;
    P.aR = [-1.5, 0, 1.15]; P.eR = .12; P.aL = [-1.35, 0, .7]; P.eL = 1.75; P.bL = [.6, .8, 0]; P.k = 3.5;
  } else if (C.SONGS[C.SONG].ending === 'winter') {   // 最後のポーズ（冬）：最後の和音で、片手をななめ上へつき上げ、もう片方は後ろの下へ。後ろの足をのばして顔は上げた手の方へ
    P.sup = 'R'; P.kR = .3; P.lL = [.8, 0, -.1]; P.kL = 0; P.tx = .15; P.hdx = -.35; P.hdy = .4;
    P.aL = [-2.75, 0, -.55]; P.aR = [.6, 0, .75]; P.k = 16;
  } else if (C.SONGS[C.SONG].ending === 'swan') {   // 最後のポーズ（白鳥の湖）：後ろの足をのばして体を前へたおし、両腕をつばさのように後ろへ。顔は少しふせる
    P.sup = 'R'; P.kR = .25; P.lL = [.95, 0, -.05]; P.kL = 0; P.tx = .5; P.hdx = .3; P.hdy = .2;
    P.aL = [.75, 0, -1.45]; P.aR = [.75, 0, 1.45]; P.k = 6;
  } else if (C.SONGS[C.SONG].ending === 'tango') {   // 最後のポーズ（タンゴ）：前の足をふかく曲げて、後ろの足をのばし、片手をななめ上へつき出し、もう片方は後ろへ。顔は横へ
    P.sup = 'R'; P.kR = .55; P.lL = [.9, 0, -.05]; P.kL = 0; P.tx = .35; P.hdx = -.25; P.hdy = .5;
    P.aL = [-.9, 0, -2.45]; P.aR = [.5, 0, 1.0]; P.k = 12;
  } else if (C.SONGS[C.SONG].ending === 'waltz') {   // 最後のポーズ（花のワルツ）：両手を頭の上で大きくひらき、後ろの足をのばして胸をそらす
    P.sup = 'R'; P.kR = .1; P.lL = [.7, 0, -.1]; P.kL = 0; P.tx = -.15; P.hdx = -.4; P.hdy = 0;
    P.aL = [-2.6, 0, -.95]; P.aR = [-2.6, 0, .95]; P.k = 8;
  } else if (C.SONGS[C.SONG].ending === 'nocturne') {   // 最後のポーズ（ノクターン）：後ろの足をのばして、片手は頭の上でまるく、もう片方は横へやわらかく。顔を上げる
    P.sup = 'R'; P.kR = .1; P.lL = [.95, 0, -.06]; P.kL = 0; P.tx = .18; P.hdx = -.3; P.hdy = -.25;
    P.aL = [-2.7, 0, -.65]; P.aR = [-.55, 0, 1.45]; P.k = 4;
  } else {   // 最後のポーズ（カルメン）：片手を高く、もう片方は後ろへ、胸をそらす
    P.sup = 'R'; P.kR = .12; P.lL = [.55, 0, -.12]; P.kL = .05; P.tx = -.28; P.hdx = -.45; P.hdy = .25;
    P.aL = [-2.95, 0, -.35]; P.aR = [.55, 0, .95]; P.k = 9;
  }
  if (t > C.CONFIG.musicEnd + .4) {   // 終わったら、おじぎをして手をふる
    const q = t - C.CONFIG.musicEnd - .4;
    if (q < 1.4) { P.tx = .85 * Math.sin(Math.PI * Math.min(1, q / 1.4)); P.aL = [.2, 0, -.4]; P.aR = [.2, 0, .4]; P.lL = [0, 0, -.06]; P.hdx = .3; P.sup = 'both'; P.k = 6; }
    else { P.tx = .05; P.hdx = 0; P.aL = [-.3, 0, -.5]; P.aR = [-.25, 0, 2.2]; P.eR = .75 + .45 * Math.sin(q * 7); P.bR = [1, .4, 0]; P.lL = [0, 0, -.06]; P.sup = 'both'; }
  }
}
function choreo(sk, t) {
  const P = POSE0();
  if (t < 0) { openingPose(P, 0); return P; }
  if (t >= C.CONFIG.finalPose - .3) { finalPose(P, t); return P; }
  for (const it of game.tl) {
    const r = sk.res[it.i]; if (!r) continue;
    const [a, b] = itemSpan(it, r);
    if (t >= a && t < b) {
      if (it.kind === 'jump') jumpPose(P, it, r, t);
      else if (it.kind === 'spin') spinPose(P, it, r, t);
      else if (it.kind === 'step') stepPose(P, it, r, t);
      else if (it.kind === 'spiral') spiralPose(P, it, r, t);
      else if (it.kind === 'inaba') inabaPose(P, it, r, t);
      else spreadPose(P, it, r, t);
      return P;
    }
  }
  if (t < 1.5) { openingPose(P, t); return P; }
  glidePose(P, sk, t);
  return P;
}

/* 演技の終わりの表情：ランク S・A はうれしい顔、C はしょんぼり、B はふだんの笑顔（最後のポーズの時には、技の採点も答えもそろっている） */
function endMood(sk) {
  if (DEBUG && window.KF && KF.mood) return KF.mood;   // テスト：表情を決めておく
  const i = skaters.indexOf(sk), ans = i === 0 || game.pair ? game.answers : game.cpuAnswers;
  const r = C.total(game.prog, sk.res.filter(Boolean), ans.length ? ans : [{ ok: false }]).rank;
  return r === 'S' || r === 'A' ? 'happy' : r === 'C' ? 'sad' : 'normal';
}
/* ── 毎フレーム：スケーターの位置・向き・姿 ── */
const _p = {}, LEAN_MAX = .36;   // カーブでは、重力と遠心力がつり合う角度（tan = 速さ×曲がる速さ÷重力）だけ内側へかたむく
function drawTrack(sk, x0, z0, lift, t) {   // 氷のあと（刃が氷にふれている間）。着氷のすぐあとは、深くえぐれて白く太い
  if (!trackCtx || lift >= .02 || t <= 0) { sk.tr = null; return; }
  const x = (x0 + RX) / (2 * RX) * trackCtx.canvas.width, y = (z0 + RZ) / (2 * RZ) * trackCtx.canvas.height;
  if (sk.tr) { const deep = sk.deep > t; trackCtx.strokeStyle = deep ? 'rgba(255,255,255,.95)' : TRACK_COL; trackCtx.lineWidth = deep ? 1 + 2.4 * Math.min(1, sk.deep - t) : 1; trackCtx.beginPath(); trackCtx.moveTo(sk.tr[0], sk.tr[1]); trackCtx.lineTo(x, y); trackCtx.stroke(); trackDirty = true; }
  sk.tr = [x, y];
}
const pair = createPair({ THREE, C, tl: () => game.tl, POSE0, pathAt, sAt, jumpPose, spinPos, glidePose, openingPose, finalPose, applyPose, ease, airE, trapE, HIP, BLADE, UPARM, LOW, GRAV, airTime, PRE, curveLean, glideTo, turnE, res: () => skaters[0].res });
function stepPair(t, dt) {
  const [a, b] = skaters, q = pair.step(a.f, b.f, t, dt), end = t >= C.CONFIG.finalPose - .3 && (game.state === 'play' || game.state === 'end');
  skaters.forEach(sk => {
    const p = sk.f.root.position; sk.f.root.visible = true; sk.yaw = sk.f.root.rotation.y;
    setExpr(sk.f, end ? (sk.mood ??= endMood(sk)) : pair.last.tie.smile ? 'happy' : 'normal');   // 技がうまくいったら、2匹でほほえむ
    sk.dir = [Math.sin(q.yaw), Math.cos(q.yaw)]; stepScrape(sk, dt); drawTrack(sk, p.x, p.z, p.y - BLADE, t);
  });
}
function stepSkaters(t, dt) {
  if (game.pair) { stepPair(t, dt); return; }
  const s = sAt(Math.max(0, t));
  skaters.forEach(sk => {
    if (!sk.on) { sk.f.root.visible = false; return; }
    sk.f.root.visible = true;
    pathAt(s + (sk.ds || 0), sk.lane, _p);
    const prevYaw = sk.yaw ?? _p.yaw;
    const yaw = _p.yaw + faceAt(sk, Math.max(0, t));
    sk.f.root.position.x = _p.x; sk.f.root.position.z = _p.z; sk.f.root.rotation.y = yaw;
    const P = choreo(sk, t);
    setExpr(sk.f, t >= C.CONFIG.finalPose - .3 && (game.state === 'play' || game.state === 'end') ? (sk.mood ??= endMood(sk)) : 'normal');
    // カーブで内側へかたむく（すべっている間だけ）
    const spinV = dt > 0 ? Math.abs(wrapPi(yaw - prevYaw)) / dt : 0; sk.yaw = yaw;
    if (P.lift < .01 && spinV < 12) P.roll = curveLean(t, sk.ds || 0) * Math.cos(faceAt(sk, t));
    P.flare = Math.max(P.flare, Math.min(1, spinV / 14));
    applyPose(sk.f, P, Math.min(.05, dt));
    sk.dir = [Math.sin(_p.yaw), Math.cos(_p.yaw)]; stepScrape(sk, dt);
    drawTrack(sk, _p.x, _p.z, P.lift, t);
  });
}
const TRACK_COL = 'rgba(140,160,185,.5)';
let trackDirty = false, trackFrame = 0;

/* ── 光：スケーターを追いかけるスポットライト（光の筋つき）、クライマックスで動く色の光、観客のフラッシュ ── */
function stepLights(t, real) {
  spots.forEach((sp, i) => {
    const sk = skaters[i]; const on = sk && sk.on;
    sp.light.intensity = on ? 7 : 0; sp.cone.visible = on;   // 光そのものは消さない（光の数が変わるとシェーダーを作り直して止まる）
    if (!on) return;
    const p = sk.f.root.position;
    sp.tgt.lerp(_v1.set(p.x, .5, p.z), 1 - Math.exp(-real * 10));
    sp.light.target.position.copy(sp.tgt);
    const from = sp.light.position, d = _v2.subVectors(sp.tgt, from), len = d.length();
    sp.cone.position.copy(from); sp.cone.scale.set(len * Math.tan(sp.light.angle) * .95, len, len * Math.tan(sp.light.angle) * .95);
    sp.cone.quaternion.setFromUnitVectors(DOWN, d.normalize());
  });
  const mood = t >= 0 ? C.moodAt(t) : 'light', hot = mood === 'climax' ? 1 : mood === 'build' ? .45 : mood === 'power' || mood === 'soar' ? .35 : ['waltz', 'tango', 'swan', 'winter', 'mozart', 'gallop', 'canon', 'etude', 'moon'].includes(mood) ? (C.sectionAt(t).big ? .45 : .2) : mood === 'flow' ? .12 : 0;
  sweep.forEach((s, i) => {
    s.level += ((game.state === 'play' ? hot : 0) - s.level) * (1 - Math.exp(-real * 2));
    s.light.intensity = 4 * s.level;   // visible は切りかえない（光の数が変わると全部のシェーダーを作り直して一瞬止まる）
    const a = t * (i ? .9 : -.7) + i * 2;
    s.light.target.position.set(Math.cos(a) * 9, 0, Math.sin(a * 1.3) * 4.5);
  });
  if (crowdFlash) {
    const n = crowdFlash.geometry.attributes.position.count, col = crowdFlash.geometry.attributes.color;
    const rate = (flashBoost > 0 ? .02 : .0025);
    for (let i = 0; i < n; i++) { const c = col.getX(i); const v = Math.random() < rate ? 1 : c * Math.exp(-real * 14); col.setXYZ(i, v, v, v); }
    col.needsUpdate = true; flashBoost = Math.max(0, flashBoost - real);
  }
}
let flashBoost = 0;
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0);

/* ── 紙ふぶき・花（成功や最後のときにリンクへ投げこむ花束） ── */
const flowers = [];
function throwFlowers(n = 18) {
  if (REDUCED) return;
  for (let i = 0; i < n; i++) {
    const m = new THREE.Group(), paper = new THREE.Mesh(GEO.flower, mats.paper); paper.rotation.x = Math.PI; m.add(paper);
    [[0, .17, 0], [.05, .15, .03], [-.05, .15, .02], [0, .15, -.05]].forEach(([x, y, z], j) => { const b = new THREE.Mesh(GEO.bloom, mats.flowers[(i + j) % mats.flowers.length]); b.position.set(x, y, z); m.add(b); });
    const side = Math.random() < .5 ? -1 : 1, x0 = (Math.random() * 2 - 1) * (RX - 2), z0 = side * (RZ + 2.5);
    const x1 = x0 * .8 + (Math.random() * 2 - 1) * 2, z1 = side * (RZ - 1 - Math.random() * 3);
    m.position.set(x0, 3, z0); scene.add(m);
    flowers.push({ m, x0, z0, x1, z1, t0: performance.now() + Math.random() * 1600, dur: 900 + Math.random() * 500, spin: Math.random() * 10 });
  }
}
function stepFlowers() {
  const now = performance.now();
  flowers.forEach(f => {
    const p = Math.max(0, Math.min(1, (now - f.t0) / f.dur));
    f.m.position.set(f.x0 + (f.x1 - f.x0) * p, 3 + 2.5 * Math.sin(Math.PI * p) - 2.85 * p, f.z0 + (f.z1 - f.z0) * p);
    f.m.rotation.set(p * f.spin, p * f.spin * .7, p < 1 ? p * 3 : Math.PI / 2);
  });
}
function clearFlowers() { flowers.forEach(f => scene.remove(f.m)); flowers.length = 0; }

/* ── 氷のしぶき：削れた氷のかけら（chip：小さく、重く、光る）と、こまかい雪けむり（mist：ふわっと広がって消える）。
   全部を1つの Points で描く。氷の反射には映さない（far のレイヤー） ── */
const ICE_N = MOBILE ? 560 : 1000, ice = { i: 0, p: [], pts: null };
function initIce() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ICE_N * 3), 3)); g.setAttribute('look', new THREE.BufferAttribute(new Float32Array(ICE_N * 3), 3));   // look … 大きさ・濃さ・かけらか（1）けむりか（0）
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: { value: 400 } },
    vertexShader: 'attribute vec3 look; uniform float uH; varying vec2 vL; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vL = look.yz; gl_Position = projectionMatrix * mv; gl_PointSize = look.y > .003 ? max(1.5, look.x * uH * projectionMatrix[1][1] / -mv.z) : 0.; }',
    fragmentShader: 'varying vec2 vL; void main(){ vec2 c = gl_PointCoord * 2. - 1.; float d = vL.y > .5 ? length(c * vec2(1.25, .95)) : length(c); float a = vL.y > .5 ? 1. - smoothstep(.55, .95, d) : pow(max(0., 1. - d), 1.6); if (a * vL.x < .004) discard; gl_FragColor = vec4(mix(vec3(.95, .975, 1.), vec3(1.), vL.y), a * vL.x); }' });
  ice.pts = new THREE.Points(g, m); ice.pts.frustumCulled = false; ice.pts.renderOrder = 3; far(ice.pts); scene.add(ice.pts);
  for (let i = 0; i < ICE_N; i++) ice.p.push({ life: 0 });
}
function fling(chip, x, y, z, vx, vy, vz, size, life) {
  const q = ice.p[ice.i]; ice.i = (ice.i + 1) % ICE_N;
  Object.assign(q, { chip, x, y, z, vx, vy, vz, size, life, max: life, tw: Math.random() * 9 });
}
const rnd = (a, b) => a + Math.random() * (b - a);
// 刃の先（ひざ・足首の動きをふくめた、氷にふれる点）の場所
const _foot = new THREE.Vector3();
function footAt(sk, left, z = 0) { const f = left ? sk.f.footL : sk.f.footR; f.updateWorldMatrix(true, false); return f.localToWorld(_foot.set(0, -ANKLE - .04, z)); }
/* 氷を削る。kind … toe（トウを突く）・push（けって浮く）・land（着氷）・ring（スピンの入りなど、まわりへ）・fall（転倒）。w … 強さ
   すべっていく向き（sk.dir）と、カーブの外側へ、氷がまとまって飛ぶ */
function iceBurst(sk, kind, w = 1) {
  if (REDUCED || !sk || !sk.on || !ice.pts) return;
  const p = kind === 'ring' || kind === 'fall' ? sk.f.root.position : footAt(sk, kind === 'toe', kind === 'toe' || kind === 'push' ? .15 : .05), x = p.x, z = p.z, [dx, dz] = sk.dir || [0, 1], few = MOBILE ? .6 : 1;
  const out = x * dz - z * dx > 0 ? 1 : -1, ox = dz * out, oz = -dx * out;   // カーブの外側
  const set = { toe: [44, 9, .8, 2.8, 1.1, 2.9, .8], push: [58, 16, .4, 2.8, 1.2, 3.4, 1.0], land: [130, 36, 1.2, 4.6, .7, 2.9, 1.6], ring: [18, 8, 0, 0, .5, 1.6, 1.3], fall: [140, 46, 1.2, 4.6, .6, 2.8, 2.0] }[kind];
  const [nc, nm, v0, v1, u0, u1, sd] = set;
  for (let i = 0; i < nc * w * few; i++) {
    const v = rnd(v0, v1) * w, e = (Math.random() < .72 ? 1 : -.7) * rnd(.1, sd), a = Math.random() * 6.283, c = kind === 'ring' ? rnd(.6, 1.8) : 0;
    fling(1, x + rnd(-.04, .04), .02, z + rnd(-.04, .04), dx * v + ox * e + Math.cos(a) * c, rnd(u0, u1) * (.7 + .3 * w), dz * v + oz * e + Math.sin(a) * c, (.009 + .026 * Math.random() ** 2.2), rnd(.5, 1.05));
  }
  for (let i = 0; i < nm * w * few; i++) {
    const v = rnd(v0, v1) * rnd(.4, 1) * w, e = rnd(-.4, 1) * sd * .8;
    fling(0, x + rnd(-.12, .12), .05, z + rnd(-.12, .12), dx * v + ox * e, rnd(.2, .9), dz * v + oz * e, rnd(.13, .27), rnd(.5, 1.0));
  }
}
// 刃や体が氷をこすっている間、出しつづける（着氷のあとの流れ・アクセルの踏み切り・転倒のすべり）
function scrape(sk, dur, rate, body = false) { if (!REDUCED && sk && sk.on) sk.scr = { left: dur, dur, rate: rate * (MOBILE ? .6 : 1), body, acc: 0 }; }
function stepScrape(sk, dt) {
  const c = sk.scr; if (!c || !ice.pts) return;
  c.left -= dt; if (c.left <= 0) { sk.scr = null; return; }
  c.acc += c.rate * dt * c.left / c.dur;
  const [dx, dz] = sk.dir, p = c.body ? sk.f.root.position : footAt(sk, false, -.08), x = p.x, z = p.z, out = x * dz - z * dx > 0 ? 1 : -1, wd = c.body ? .2 : .02;
  for (; c.acc > 1; c.acc--) {
    const e = (Math.random() < .75 ? out : -out) * rnd(.2, 1.3), v = rnd(.8, 3.4), ax = rnd(-wd, wd), chip = Math.random() < .65;
    fling(chip ? 1 : 0, x + ax, .02, z + rnd(-wd, wd), dx * v + dz * e, chip ? rnd(.4, 1.5) : rnd(.1, .5), dz * v - dx * e, chip ? rnd(.008, .022) : rnd(.1, .2), rnd(.3, .75));
  }
}
function stepIce(dt) {
  if (!ice.pts) return;
  const P = ice.pts.geometry.attributes.position, L = ice.pts.geometry.attributes.look; let live = false;
  ice.p.forEach((q, i) => {
    if (q.life <= 0) { if (L.array[i * 3 + 1]) { L.array[i * 3 + 1] = 0; live = true; } return; }
    live = true; q.life -= dt; const k = Math.max(0, q.life / q.max), drag = Math.exp(-dt * (q.chip ? .7 : 1.5));
    q.vx *= drag; q.vz *= drag; q.vy = q.chip ? q.vy - 7.5 * dt : q.vy * drag - .25 * dt;
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    if (q.y < .012) { q.y = .012; if (q.chip) { q.vy = q.vy < -1 ? -q.vy * .22 : 0; q.vx *= .8; q.vz *= .8; } }   // 氷の上に落ちて、少しはねてすべる
    P.setXYZ(i, q.x, q.y, q.z);
    L.setXYZ(i, q.chip ? q.size : q.size * (1 + 1.8 * (1 - k)), q.chip ? Math.min(1, k * 2.5) * (.72 + .28 * Math.sin(q.tw + q.life * 40)) : .42 * k, q.chip);
  });
  if (live) { P.needsUpdate = L.needsUpdate = true; ice.pts.material.uniforms.uH.value = renderer.domElement.height / 2; }
}
/* 氷に残る傷：トウの穴（pick）と、着氷でえぐれた弧（gouge）。だんだんうすくなる */
const scars = [];
function scarTex(kind) {
  return canvasTex(256, 128, (g, w, h) => {
    if (kind === 'pick') {
      const c = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, 56); c.addColorStop(0, 'rgba(255,255,255,1)'); c.addColorStop(.3, 'rgba(250,253,255,.75)'); c.addColorStop(1, 'rgba(240,248,255,0)'); g.fillStyle = c; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,.9)'; for (let i = 0; i < 13; i++) { const a = i * .483 + Math.random() * .3, l = 22 + Math.random() * 38; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + Math.cos(a) * l, h / 2 + Math.sin(a) * l * .9); g.stroke(); }
      g.fillStyle = 'rgba(70,95,125,.85)'; g.beginPath(); g.ellipse(w / 2, h / 2, 13, 6, 0, 0, 7); g.fill();
    } else {
      for (let i = 0; i < 260; i++) { const t = Math.random(), x = 10 + t * 236, y = h / 2 + 26 * (t - .5) ** 2 * 4 - 14 + (Math.random() ** 2) * 26 * (1 - t * .5); g.fillStyle = `rgba(255,255,255,${.25 + Math.random() * .55})`; g.beginPath(); g.arc(x, y, .8 + Math.random() * 3.2 * (1 - t * .6), 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(80,105,135,.75)'; g.lineCap = 'round'; g.lineWidth = 3.5; g.beginPath(); for (let i = 0; i <= 20; i++) { const t = i / 20; g.lineTo(8 + t * 240, h / 2 + 26 * (t - .5) ** 2 * 4 - 16); } g.stroke();
    }
  });
}
function scar(sk, kind) {
  if (!sk || !sk.on || !scene) return;
  mats.scar ??= { pick: scarTex('pick'), gouge: scarTex('gouge') };
  const p = footAt(sk, kind === 'pick', kind === 'pick' ? .15 : 0), [dx, dz] = sk.dir || [0, 1];
  const m = new THREE.Mesh(GEO.scar ??= new THREE.PlaneGeometry(1, .5), new THREE.MeshBasicMaterial({ map: mats.scar[kind], transparent: true, depthWrite: false, opacity: .9 }));
  m.scale.setScalar(kind === 'pick' ? .62 : 1.15); m.rotation.set(-Math.PI / 2, 0, Math.atan2(-dz, dx)); m.position.set(p.x + (kind === 'pick' ? 0 : dx * .5), .006, p.z + (kind === 'pick' ? 0 : dz * .5)); m.renderOrder = 2;
  scene.add(m); scars.push({ m, life: 1 }); if (scars.length > 16) dropScar(0);
}
function dropScar(i) { const c = scars.splice(i, 1)[0]; scene.remove(c.m); c.m.material.dispose(); }
function stepScars(dt) { for (let i = scars.length - 1; i >= 0; i--) { const c = scars[i]; c.life -= dt / 14; c.m.material.opacity = .9 * Math.min(1, c.life * 1.6); if (c.life <= 0) dropScar(i); } }
function clearIce() { while (scars.length) dropScar(0); ice.p.forEach(q => { q.life = 0; }); skaters.forEach(sk => { sk.scr = null; sk.deep = 0; }); cam.kick = null; }

/* ── カメラ：テレビ中継のように、スケーターを横から追う。ジャンプは近く低く、スピンはまわりを回る、最初と最後は正面から。
   主役はいつもプレイヤー（ユーザー要望 2026-12-24）：対戦でもプレイヤーを画面の真ん中に置き、相手は近くにいるときに横に映る ── */
const cam = { pos: new THREE.Vector3(0, 5, 18), look: new THREE.Vector3(0, .6, 0), orbit: 0, px: null, pz: 0, side: 1 };
const _ct = new THREE.Vector3(), _cp = new THREE.Vector3(), _v = new THREE.Vector3();
function stepCamera(t, real) {
  const a = skaters[0], b = skaters[1];
  if (!a) return;
  const pa = game.pair ? pair.center(a.f, b.f) : a.f.root.position;   // ペアは2匹の真ん中を追う
  _ct.set(pa.x, .68 + Math.max(0, pa.y - BLADE) * .5, pa.z);
  let dist = 6.2, h = 2.1, dir = null, kpos = 2.2;
  const vs = b && b.on && !game.pair; if (game.pair) dist += .5;
  let gx = 0, gz = 0, gap = 0;   // プレイヤーから相手への向きと距離
  if (vs) { const pb = b.f.root.position; gx = pb.x - pa.x; gz = pb.z - pa.z; gap = Math.hypot(gx, gz) || 1; gx /= gap; gz /= gap; const k = Math.min(.35, gap * .15); _ct.x += gx * k; _ct.z += gz * k; dist += .4; }   // 相手のいる側をほんの少しだけ広くあける
  const yaw = a.yaw || 0, fx = Math.sin(yaw), fz = Math.cos(yaw);
  const it = game.tl ? game.tl.find(i => { const r = a.res[i.i]; if (!r) return false; const [s0, s1] = itemSpan(i, r); return t >= s0 && t < s1; }) : null;
  const inX = -_ct.x, inZ = -_ct.z, inL = Math.hypot(inX, inZ) || 1, inD = [inX / inL, inZ / inL];   // スケーターからリンクの真ん中への向き
  void fx; void fz;
  if (game.pair && it && t > it.close && t < C.CONFIG.finalPose - .5) {   // ペアの技：全身と高さが入るように、少し引いて横から。その場で回る技は、まわりをゆっくり回る
    const pp = pathAt(sAt(t), 0, {}), still = it.kind === 'death' || it.kind === 'pspin', tall = it.kind === 'twist' || it.kind === 'plift';
    if (still) { cam.orbit += real * .3; const o = Math.sin(cam.orbit) * .6; dir = [inD[0] * Math.cos(o) - inD[1] * Math.sin(o), inD[0] * Math.sin(o) + inD[1] * Math.cos(o)]; }
    else { dir = [Math.cos(pp.yaw), -Math.sin(pp.yaw)]; if (dir[0] * pa.x + dir[1] * pa.z > 0) dir = [-dir[0], -dir[1]]; }
    if (it.kind === 'jump') { const sx = dir[0] + 1.1 * Math.sin(pp.yaw), sz = dir[1] + 1.1 * Math.cos(pp.yaw), sl = Math.hypot(sx, sz); dir = [sx / sl, sz / sl]; }   // ならんで跳ぶときは、重ならないように斜め前から
    dist = tall ? 6.6 : still ? 5 : 6.2; h = tall ? 1.7 : it.kind === 'death' ? 1.7 : 1.4; kpos = 2.6;
    if (tall) _ct.y = Math.max(_ct.y, 1.05 + Math.max(0, pa.y - BLADE) * .35);
  } else if (game.state === 'intro' || t < 1.6) { cam.orbit += real * .3; const o = Math.sin(cam.orbit * .5) * .5; dir = [inD[0] * Math.cos(o) - inD[1] * Math.sin(o), inD[0] * Math.sin(o) + inD[1] * Math.cos(o)]; dist = vs ? 4.6 : game.pair ? 4.7 : 3.8; h = 1.05; kpos = 3; }
  else if (t >= C.CONFIG.finalPose - .5) { dir = inD; dist = vs || game.pair ? 4.9 : 3.7; h = 1.05; kpos = 2.5; if (t > C.CONFIG.musicEnd + 1) { dist = vs || game.pair ? 5.8 : 5.2; h = 1.6; } }
  else if (it && it.kind === 'jump') { const pp = pathAt(sAt(t), 0, {}); dir = [Math.cos(pp.yaw), -Math.sin(pp.yaw)]; if (dir[0] * pa.x + dir[1] * pa.z > 0) dir = [-dir[0], -dir[1]]; dist = vs ? 5.7 : 5.4; h = 1.25; kpos = 2.6; }
  else if (it && it.kind === 'inaba' && t > it.key - .5) { const pp = pathAt(sAt(t), 0, {}), ay = a.f.root.rotation.y, v = _v.set(Math.sin(pp.yaw) + .75 * Math.sin(ay), 0, Math.cos(pp.yaw) + .75 * Math.cos(ay)).normalize(); dir = [v.x, v.z]; dist = vs ? 4.7 : 4.3; h = 1.15; kpos = 2.4; }   // イナバウアー：横向きにすべるので、進む先から少し前に回って（斜め前から）撮ると、そらした姿と顔が見える
  else if (it && it.kind === 'spin' && t > it.key - .2) { cam.orbit += real * .45; const o = Math.sin(cam.orbit) * .9; dir = [inD[0] * Math.cos(o) - inD[1] * Math.sin(o), inD[0] * Math.sin(o) + inD[1] * Math.cos(o)]; dist = vs ? 4.8 : 4.4; h = 1.45; }
  if (!dir) {   // ふだん：リンクの真ん中寄り（手前 +z を少し混ぜる）から
    const v = _v.set(inD[0], 0, inD[1] + .35).normalize(); dir = [v.x, v.z];
    if (it && it.kind === 'step') { dist = vs ? 5.9 : 5.6; h = 1.9; }
  }
  if (vs && gap < dist) {   // 相手がカメラとプレイヤーの間に入らないよう、相手のいる向きから lim ラジアン以上はなれた所へ回りこむ。スピンと最初のポーズは大きくはなれて、相手がプレイヤーより手前で大きく映らないように
    const still = game.state === 'intro' || t < 1.6 || (it && it.kind === 'spin'), lim = t >= C.CONFIG.finalPose - .5 ? 1.2 : still ? 1.6 : 1.2;   // 最後のポーズは顔が見えるように、あまり回りこまない
    const an = Math.atan2(gx * dir[1] - gz * dir[0], gx * dir[0] + gz * dir[1]);
    if (Math.abs(an) > .15) cam.side = Math.sign(an);
    if (Math.abs(an) < lim) { const q = Math.atan2(gz, gx) + cam.side * lim; dir = [Math.cos(q), Math.sin(q)]; }
  }
  if (camera.aspect < 1) { dist *= Math.min(1.9, 1 / Math.pow(camera.aspect, .45)); h += .3; }   // 縦長の画面は横が狭いので、少し引く
  if (game.pair && game.state === 'play') {   // ペア：出題パネルで狭くなっても2匹が切れないように、空いている高さと幅（view.free・view.freeW）に入る所まで引く
    const tall = it && (it.kind === 'plift' || it.kind === 'twist'), need = tall ? 3.7 : it && it.kind === 'throw' ? 3.2 : 2.2, wide = it && it.kind === 'throw' && t > a.res[it.i].takeoff ? 4.3 : it && it.kind === 'death' ? 3.8 : 2.4;
    const far = Math.min(tall ? 13 : 11, Math.max(need / (view.free || 1), wide / (view.freeW || 1)) / (2 * Math.tan(camera.fov * Math.PI / 360)));
    if (far > dist) { h += (far - dist) * .12; dist = far; }
    if (tall) _ct.y = Math.max(_ct.y, 1.35); else if (it && it.kind === 'throw') _ct.y = Math.max(_ct.y, 1.1);
  }
  _cp.set(_ct.x + dir[0] * dist, h, _ct.z + dir[1] * dist);
  // カメラは観客席に入らない（フェンスのすぐ上まで）
  const cx = Math.max(-RX - .2, Math.min(RX + .2, _cp.x)), cz = Math.max(-RZ - .2, Math.min(RZ + .2, _cp.z));
  if (cx !== _cp.x || cz !== _cp.z) { _cp.y += .25 * Math.hypot(cx - _cp.x, cz - _cp.z); _cp.x = cx; _cp.z = cz; }
  // プレイヤーが動いた分だけカメラも一緒に動かす（おくれて画面の端に寄らないように）。そのうえで、ねらいの位置へなめらかに寄る
  if (cam.px != null) { const mx = pa.x - cam.px, mz = pa.z - cam.pz; if (Math.hypot(mx, mz) < 1.5) { cam.pos.x += mx; cam.pos.z += mz; cam.look.x += mx; cam.look.z += mz; } }
  cam.px = pa.x; cam.pz = pa.z;
  ['x', 'y', 'z'].forEach(n => glideTo(cam.pos, n, _cp[n], kpos, real, 60));   // 場面が切りかわっても、カメラの速さは急に変わらない
  cam.pos.x = Math.max(-RX - .2, Math.min(RX + .2, cam.pos.x)); cam.pos.z = Math.max(-RZ - .2, Math.min(RZ + .2, cam.pos.z));
  ['x', 'y', 'z'].forEach(n => glideTo(cam.look, n, _ct[n], 6, real, 60));
  camera.position.copy(cam.pos); camera.lookAt(cam.look);
  if (cam.kick) {   // 着氷の衝撃：画面がほんの少し上下にゆれて、すぐおさまる
    const k = cam.kick; k.t += real; if (k.t > .45) cam.kick = null; else camera.position.y -= k.a * Math.exp(-9 * k.t) * Math.sin(34 * k.t);
  }
  if (DEBUG && window.KF && KF.closeup != null) {   // テスト：スケーター KF.closeup を正面の近くから撮る
    const f = skaters[KF.closeup].f.root, y = f.rotation.y + (KF.closeA || 0), d = KF.closeDist || 1.7;
    const h = KF.closeY || .55; camera.position.set(f.position.x + Math.sin(y) * d, h + (KF.closeDy ?? .2), f.position.z + Math.cos(y) * d); camera.lookAt(f.position.x, h, f.position.z);
  }
}

/* ── 3D の初期化 ── */
// 観客席・天井・得点板はレイヤー1：画面には映すが、氷の反射（Reflector のカメラはレイヤー0だけ）には映さない。反射の描画が軽くなる
const far = o => o.layers.set(1);
function initGL() {
  const canvas = $('fg-canvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(MOBILE ? 1.5 : 2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = MOBILE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x05060d);
  scene.fog = new THREE.Fog(0x05060d, 30, 75);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
  camera = new THREE.PerspectiveCamera(40, 1, .1, 200); camera.layers.enable(1);

  // 材質（かるたラグビーと同じソフビ人形のような質感）
  const fur = (color, sheenColor, roughness = .62, sheen = .35) => new THREE.MeshPhysicalMaterial({ color, roughness, sheen, sheenColor, sheenRoughness: .5, clearcoat: .15, clearcoatRoughness: .5 });
  const gloss = (color, roughness = .2) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 1, clearcoatRoughness: .08 });
  // 衣装：体にそう、のびる布。てかりを出すとよろいに見えるので、つやは布の毛羽（sheen）だけ
  const knit = (color, sheenColor, map = null) => new THREE.MeshPhysicalMaterial({ color, map, roughness: .72, sheen: .6, sheenColor, sheenRoughness: .5, envMapIntensity: .7, side: THREE.DoubleSide });
  const satin = (color, sheenColor, map = null) => new THREE.MeshPhysicalMaterial({ color, map, roughness: .42, sheen: .7, sheenColor, sheenRoughness: .35, clearcoat: .25, clearcoatRoughness: .3, side: THREE.DoubleSide });
  mats.pandaW = fur(0xfbfbf8, 0xffffff, .6); mats.pandaB = fur(0x202027, 0x6a6a78, .5);
  mats.lion = fur(0xf7b23a, 0xffcf70, .55);
  mats.mane = [fur(0xd9692a, 0xff9a50, .42), fur(0xc2531d, 0xff8040, .42), fur(0xea8a35, 0xffb060, .42)];
  mats.earIn = fur(0xf9d68f, 0xffffff, .6); mats.muzzle = fur(0xfff1d8, 0xffffff, .6);
  mats.noseL = gloss(0x4a2a1a, .25); mats.eyeWhite = gloss(0xffffff, .15); mats.iris = gloss(0x7a4318, .15); mats.pupil = gloss(0x150b06, .1);
  mats.shine = new THREE.MeshBasicMaterial({ color: 0xffffff }); mats.browL = fur(0x7a3410, 0xff9050, .5);
  mats.irisP = gloss(0x4a2512, .15); mats.cheekP = new THREE.MeshStandardMaterial({ color: 0xff86a0, roughness: .9, transparent: true, opacity: .62, depthWrite: false });
  mats.mouth = new THREE.MeshStandardMaterial({ color: 0x3a1c12, roughness: .6 });
  mats.mouthIn = new THREE.MeshStandardMaterial({ color: 0x5a1f1c, roughness: .7 }); mats.tongue = new THREE.MeshStandardMaterial({ color: 0xff7f90, roughness: .7 });
  mats.cheek = new THREE.MeshStandardMaterial({ color: 0xff8f9e, roughness: .9, transparent: true, opacity: .55, depthWrite: false });
  // パンダの衣装（桜）：うすいピンクの地に、白と濃いピンクの桜の花と、きらきらの小さな点
  const sakura = canvasTex(256, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#f394b2'); grd.addColorStop(.5, '#ee80a5'); grd.addColorStop(1, '#f394b2'); g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const flower = (x, y, r, c, a0) => {
      g.fillStyle = c;
      for (let k = 0; k < 5; k++) { const a = a0 + k / 5 * Math.PI * 2; g.save(); g.translate(x + Math.sin(a) * r * .55, y - Math.cos(a) * r * .55); g.rotate(a); g.beginPath(); g.ellipse(0, 0, r * .36, r * .55, 0, 0, 7); g.fill();
        g.fillStyle = '#f189ab'; g.beginPath(); g.moveTo(-r * .1, -r * .58); g.lineTo(0, -r * .38); g.lineTo(r * .1, -r * .58); g.fill(); g.fillStyle = c; g.restore(); }
      g.fillStyle = '#e0507a'; g.beginPath(); g.arc(x, y, r * .14, 0, 7); g.fill();
    };
    for (let i = 0; i < 16; i++) { const x = Math.random() * w, y = Math.random() * h, r = 12 + Math.random() * 12, c = Math.random() < .55 ? '#ffe6ee' : '#d94c7c', a = Math.random() * 7;
      [-w, 0, w].forEach(dx => [-h, 0, h].forEach(dy => flower(x + dx, y + dy, r, c, a))); }   // 端でつながるように
    for (let i = 0; i < 200; i++) { g.fillStyle = Math.random() < .4 ? '#ffe9a0' : '#ffffff'; g.globalAlpha = .5 + Math.random() * .5; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, .7 + Math.random() * 1.3, 0, 7); g.fill(); }
    g.globalAlpha = 1;
  });
  sakura.wrapS = sakura.wrapT = THREE.RepeatWrapping; sakura.repeat.set(2, 1.6);
  const sakuraS = sakura.clone(); sakuraS.repeat.set(3, .9); sakuraS.needsUpdate = true;
  mats.dress = knit(0xffffff, 0xffb8cf, sakura);
  const sakuraA = sakura.clone(); sakuraA.repeat.set(1, .5); sakuraA.needsUpdate = true; mats.dressS = knit(0xffffff, 0xffb8cf, sakuraA);   // そで
  mats.skirt = satin(0xffffff, 0xffb8cf, sakuraS);
  mats.skirtIn = satin(0xfbc4d5, 0xffe4ee);                     // スカートの下の段（うすいピンク）
  mats.lace = knit(0xd8336a, 0xff8fb0);                        // えり・腰のリボン・そで口（濃いピンク）
  mats.pawPad = fur(0xf7a3bc, 0xffd6e4, .55);   // パンダの肉球（ピンク）
  mats.rose = fur(0xff9fbe, 0xffd6e4, .5); mats.roseD = fur(0xd8336a, 0xff8fb0, .5);   // 桜の花かざり（花びら・花の中心）
  mats.bootW = gloss(0xf6f4ef, .25); mats.bootB = gloss(0x16161b, .25);
  mats.blade = new THREE.MeshStandardMaterial({ color: 0xe3e9f0, metalness: .95, roughness: .18 });
  const jacketTex = canvasTex(256, 256, (g, w, h) => {   // 闘牛士の上着：青に金のもよう（上下左右でつながる）
    g.fillStyle = '#1d3f9e'; g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = '#f2c14e'; g.lineWidth = 5;
    for (let j = 0; j <= 6; j++) for (let i = -1; i <= 6; i++) { const x = (i + (j % 2) / 2) * w / 6, y = j * h / 6; g.beginPath(); g.arc(x, y, 9, 0, 7); g.stroke(); g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
  });
  jacketTex.wrapS = jacketTex.wrapT = THREE.RepeatWrapping; jacketTex.repeat.set(2, 1.15);
  mats.jacket = knit(0xffffff, 0x8fa8ff, jacketTex); mats.jacket.side = THREE.FrontSide;
  const jacketA = jacketTex.clone(); jacketA.needsUpdate = true;
  jacketA.wrapS = jacketA.wrapT = THREE.RepeatWrapping; jacketA.repeat.set(1, 2); mats.jacketS = knit(0xffffff, 0x8fa8ff, jacketA); mats.jacketS.side = THREE.FrontSide;   // そで
  mats.shirt = new THREE.MeshStandardMaterial({ map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h); g.fillStyle = '#d0102c'; g.beginPath(); g.moveTo(w * .42, 0); g.lineTo(w * .58, 0); g.lineTo(w * .54, h * .7); g.lineTo(w / 2, h * .8); g.lineTo(w * .46, h * .7); g.fill(); g.fillStyle = '#e6c25a'; g.fillRect(0, 0, w * .12, h); g.fillRect(w * .88, 0, w * .12, h); }), roughness: .6, side: THREE.DoubleSide });
  mats.sash = knit(0xc8102e, 0xff6070); mats.sash.side = THREE.DoubleSide;
  mats.gold = new THREE.MeshPhysicalMaterial({ color: 0xf0c04a, metalness: .7, roughness: .3, clearcoat: .5 });
  mats.goldPants = knit(0xe2b13c, 0xfff0b0); mats.goldPants.side = THREE.FrontSide;
  mats.stocking = fur(0xf5a3b7, 0xffd0dc, .6);
  mats.hat = fur(0x18181d, 0x505060, .5);
  mats.flowers = [0xd8102a, 0xffd23a, 0xff7eb0, 0xffffff].map(c => fur(c, 0xffffff, .6));
  initIce();
  GEO.flower = new THREE.ConeGeometry(.08, .26, 10); GEO.bloom = new THREE.SphereGeometry(.05, 10, 8); mats.paper = new THREE.MeshStandardMaterial({ color: 0xf6eef8, roughness: .6 }); geos();

  // 光：会場は暗く、リンクはやわらかく照らし、スケーターにはスポットライト
  scene.add(new THREE.HemisphereLight(0x9fb4ff, 0x10121c, .18));
  [[-8, 14, 6], [8, 14, -6]].forEach(([x, y, z]) => { const l = new THREE.DirectionalLight(0xdfe6ff, .32); l.position.set(x, y, z); scene.add(l); });
  [[-6, 17, 15, 0xfff6e8], [6, 17, 15, 0xffe8f0]].forEach(([x, y, z, c], i) => {
    const light = new THREE.SpotLight(c, 7, 0, .085, .45, 0);
    light.position.set(x, y, z); light.castShadow = i === 0 || !MOBILE; light.shadow.mapSize.set(1024, 1024); light.shadow.bias = -.0004; light.shadow.camera.near = 8; light.shadow.camera.far = 40;
    scene.add(light, light.target);
    const g = new THREE.CylinderGeometry(.02, 1, 1, 32, 1, true); g.translate(0, -.5, 0);
    const coneTex = canvasTex(4, 128, (gg, w, h) => { const r = gg.createLinearGradient(0, 0, 0, h); r.addColorStop(0, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,.04)'); gg.fillStyle = r; gg.fillRect(0, 0, w, h); });
    const cone = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: coneTex, color: c, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    scene.add(cone);
    spots.push({ light, cone, tgt: new THREE.Vector3(0, .5, 0) });
  });
  [0xff2a8a, 0x3ad2ff].forEach((c, i) => { const l = new THREE.SpotLight(c, 0, 0, .32, .6, 0); l.position.set(i ? 10 : -10, 16, i ? -10 : 10); scene.add(l, l.target); sweep.push({ light: l, level: 0 }); });

  // 氷：下に鏡（Reflector）、その上にうすく氷のもようとスケートのあと
  const ice = planeUV(new THREE.ShapeGeometry(rrShape(RX, RZ, RC), 12));
  reflector = new Reflector(ice.clone(), { textureWidth: 1024, textureHeight: 512, color: 0x56606e, clipBias: .003 });
  reflector.rotation.x = -Math.PI / 2; reflector.position.y = -.002; scene.add(reflector);
  const iceTex = iceTexture(); iceTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const iceTop = new THREE.Mesh(ice, new THREE.MeshStandardMaterial({ map: iceTex, transparent: true, roughness: .22, metalness: 0, envMapIntensity: .6 }));
  iceTop.rotation.x = -Math.PI / 2; iceTop.receiveShadow = true; scene.add(iceTop);
  const tc = document.createElement('canvas'); tc.width = 1024; tc.height = 512; trackCtx = tc.getContext('2d');   // 大きいと GPU へ送り直すのが重い
  trackCtx.strokeStyle = TRACK_COL; trackCtx.lineWidth = 1; trackCtx.lineCap = 'round';
  trackTex = new THREE.CanvasTexture(tc); trackTex.anisotropy = 4;
  const tracks = new THREE.Mesh(ice.clone(), new THREE.MeshBasicMaterial({ map: trackTex, transparent: true, depthWrite: false, opacity: .55 }));
  tracks.rotation.x = -Math.PI / 2; tracks.position.y = .003; scene.add(tracks);

  // フェンス（白い板・赤い手すり・広告）と、うすいガラス
  const boardM = new THREE.MeshStandardMaterial({ color: 0xf4f6fa, roughness: .4 });
  scene.add(new THREE.Mesh(ringGeo(RX, RZ, RC, .2, .62), boardM));
  const rail = new THREE.Mesh(ringGeo(RX - .02, RZ - .02, RC, .26, .07), new THREE.MeshStandardMaterial({ color: 0xb82343, roughness: .35 })); rail.position.y = .62; scene.add(rail);
  const kick = new THREE.Mesh(ringGeo(RX - .01, RZ - .01, RC, .02, .1), new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: .5 })); scene.add(kick);
  const ADS = [['時雨の百人一首', 'KARUTA FIGURE', '#ffffff', '#b82343', '#1d3f9e'], ['百人一首', 'かるたフィギュア', '#1d3f9e', '#f2c14e', '#ffffff']];
  const adPlane = (w, x, z, ry, i) => { const tx = adTexture(...ADS[i], w, .46); tx.anisotropy = renderer.capabilities.getMaxAnisotropy(); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, .46), new THREE.MeshStandardMaterial({ map: tx, roughness: .5 })); m.position.set(x, .33, z); m.rotation.y = ry; scene.add(m); };
  adPlane(2 * (RX - RC) - .2, 0, -RZ + .005, 0, 0); adPlane(2 * (RX - RC) - .2, 0, RZ - .005, Math.PI, 1);
  adPlane(2 * (RZ - RC) - .2, -RX + .005, 0, Math.PI / 2, 1); adPlane(2 * (RZ - RC) - .2, RX - .005, 0, -Math.PI / 2, 0);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xcfe4ff, transparent: true, opacity: .08, roughness: .05, depthWrite: false, side: THREE.DoubleSide });
  const gl = new THREE.Mesh(ringGeo(RX + .08, RZ + .08, RC, .03, 1.0), glass); gl.position.y = .69; scene.add(gl);

  // 観客席：段を重ね、観客（小さな形をたくさん。InstancedMesh）を並べる
  const tierM = new THREE.MeshStandardMaterial({ color: 0x1a1c2a, roughness: .9 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 90), new THREE.MeshStandardMaterial({ color: 0x0c0d16, roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -.01; scene.add(floor); far(floor);
  const rows = MOBILE ? 9 : 12, people = [];
  for (let r = 0; r < rows; r++) {
    const d = 3.0 + r * .95, y = .3 + r * .62;
    const tier = new THREE.Mesh(ringGeo(RX + d - .5, RZ + d - .5, RC + d - .5, .95, y), tierM); scene.add(tier); far(tier);
    const ax = RX + d, az = RZ + d, rr = RC + d, per = 2 * (2 * (ax - rr) + 2 * (az - rr)) + 2 * Math.PI * rr, n = Math.floor(per / .62);
    const sh = rrShape(ax, az, rr), pts = sh.getSpacedPoints(n);
    pts.forEach(p => { if (Math.random() < .08) return; people.push([p.x, y, -p.y]); });
  }
  const bodyG = mergeGeometries([new THREE.CapsuleGeometry(.17, .2, 3, 8).translate(0, .3, 0), new THREE.SphereGeometry(.14, 8, 6).translate(0, .66, 0)], false);
  const crowd = new THREE.InstancedMesh(bodyG, new THREE.MeshStandardMaterial({ roughness: .8 }), people.length);
  const PAL = [0xb82343, 0x1d3f9e, 0xf2c14e, 0xffffff, 0x2f9e5a, 0xf08a1c, 0x7a4cc2, 0x333344, 0xe86aa0];
  const mtx = new THREE.Matrix4(), col = new THREE.Color();
  people.forEach(([x, y, z], i) => { mtx.makeRotationY(Math.atan2(-x, -z)); mtx.setPosition(x, y, z); crowd.setMatrixAt(i, mtx); col.setHex(PAL[Math.floor(Math.random() * PAL.length)]).multiplyScalar(.09 + Math.random() * .12); crowd.setColorAt(i, col); });
  scene.add(crowd); far(crowd);
  // カメラのフラッシュ（観客席の上で光る点）
  const fp = [], fc = []; people.forEach(([x, y, z], i) => { if (i % 3) return; fp.push(x, y + .75, z); fc.push(0, 0, 0); });
  const fgeo = new THREE.BufferGeometry(); fgeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fgeo.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
  crowdFlash = new THREE.Points(fgeo, new THREE.PointsMaterial({ size: .35, map: glowTex('rgba(255,255,255,1)', 'rgba(255,255,255,.6)'), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  scene.add(crowdFlash); far(crowdFlash);
  // 天井の照明の列
  const lampG = new THREE.SphereGeometry(.18, 8, 6), lampM = new THREE.MeshBasicMaterial({ color: 0xfff4dc, fog: false });
  const halo = new THREE.SpriteMaterial({ map: glowTex('rgba(255,250,230,.9)', 'rgba(255,240,200,.25)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  for (let i = -4; i <= 4; i++) [-1, 1].forEach(s => { const l = new THREE.Mesh(lampG, lampM); l.position.set(i * 4, 18, s * 9); scene.add(l); const h = new THREE.Sprite(halo); h.scale.setScalar(2.2); h.position.copy(l.position); scene.add(h); far(l); far(h); });
  // 天井からつるした大きな得点板（四面）
  const bc = document.createElement('canvas'); bc.width = 1024; bc.height = 512; boardCtx = bc.getContext('2d');
  const bt = new THREE.CanvasTexture(bc); bt.colorSpace = THREE.SRGBColorSpace;
  board = new THREE.Group(); board.position.set(0, 12.5, 0);
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ map: bt, fog: false })); const a = i * Math.PI / 2; m.position.set(Math.sin(a) * 2.02, 0, Math.cos(a) * 2.02); m.rotation.y = a; board.add(m); }
  board.add(new THREE.Mesh(new THREE.BoxGeometry(4, 3.2, 4), new THREE.MeshStandardMaterial({ color: 0x15151c, roughness: .6 })));
  board.userData.tex = bt; scene.add(board); board.traverse(far); drawBoard();

  // スケーター
  // [0] はプレイヤー、[1] は対戦の相手。パンダとライオンの体は両方作っておき、演技のはじめに選んだほうを [0] にのせる（setCast）
  FIG.panda = figure('panda'); FIG.lion = figure('lion');
  skaters.push({ f: FIG.panda, lane: 0, res: [], turns: [], on: true });
  skaters.push({ f: FIG.lion, lane: .5, ds: -2.4, res: [], turns: [], on: false });   // 相手はプレイヤーの少し後ろ・少し内側（カメラから2人が並んで見える）
}
const FIG = {};
function setCast() {   // 選んだキャラクターを [0]（プレイヤー）、もう一方を [1]（相手）に
  if (!FIG.panda) return;
  skaters[0].f = FIG[ME()]; skaters[1].f = FIG[RIVAL()];
  $('game-section').classList.toggle('lion-me', ME() === 'lion');
  document.querySelectorAll('#fg-score .me, #fg-score .cpu').forEach(e => { e.firstChild.nodeValue = e.classList.contains('me') ? T.you : T.cpu; });
  document.querySelectorAll('.fg-lamprow .me .who, .fg-lamprow .cpu .who').forEach(e => { e.textContent = e.closest('.me') ? T.you : T.cpu; });
}
function drawBoard() {
  if (!boardCtx) return;
  const g = boardCtx, w = 1024, h = 512, vs = game.vs;
  g.fillStyle = '#0d0f1a'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#f2c14e'; g.lineWidth = 10; g.strokeRect(10, 10, w - 20, h - 20);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f2c14e'; g.font = '900 64px "Noto Sans JP", sans-serif';
  g.fillText(T.board, w / 2, 80);
  const row = (y, name, v, c) => { g.fillStyle = c; g.font = '900 78px "Noto Sans JP", sans-serif'; g.textAlign = 'left'; g.fillText(name, 60, y); g.textAlign = 'right'; g.fillStyle = '#ffffff'; g.fillText(v.toFixed(2), w - 60, y); };
  const sc = game.score || [0, 0];
  const col = { panda: '#ff7a8f', lion: '#ffc24a' };   // 名前の色：パンダはピンク、ライオンはオレンジ
  row(vs ? 230 : 290, T.you, sc[0], col[ME()]);
  if (vs) row(380, T.cpu, sc[1], col[RIVAL()]);
  if (board) board.userData.tex.needsUpdate = true;
}

/* ── 画面の大きさ：出題パネルが出ているときは、上下のパネルの間にスケーターが来るようにカメラの中心をずらす ── */
const view = { w: 1, h: 1 };
function layout() {
  const sec = $('game-section'), w = sec.clientWidth, h = sec.clientHeight;
  const H = h + gv.ext(); view.w = w; view.h = H;   // H … iPhone でホームバーの下まで広げたキャンバスの高さ
  // 問題の札は右・答えの札3枚は左に、横1列（ほかの3Dゲームと同じ並び）。4枚が入るいちばん大きな札にする。EX：札のほか（見出し・時間の棒・ランプ・スピードボーナス・下の文）の高さ
  const side = w / h > 1.12 && w >= 520, row = side && h < 560, top = $('fg-top').offsetHeight + 6, gap = side ? (row ? 4 : 8) : 3, EX = (row ? 136 : 190) + quizAsk.h;
  const pw = !side ? w : Math.round(row ? Math.min(680, Math.max(380, w * .62)) : Math.min(720, Math.max(400, w * .54)));
  const qh = Math.floor(Math.max(80, Math.min((pw - (side ? 26 : 10) - 3 * gap - 4) / (quizAsk.card * .7 + 3 * 312 / 438), side ? h - top - 16 - EX : h * (quizAsk.card ? .56 : .62) - EX, quizAsk.cap(260))));
  $('fg-quiz').classList.toggle('side', side); $('fg-quiz').classList.toggle('row', row); view.side = side;
  [['--top', top], ['--pw', pw], ['--ph', qh + EX], ['--gap', gap], ['--qh', qh], ['--cw', Math.floor(qh * 312 / 438)]].forEach(([k, v]) => sec.style.setProperty(k, `${v}px`));
  if (window.FudaFace) window.FudaFace.fit($('fg-choices'));
  if (renderer) {
    renderer.setSize(w, H, false); camera.aspect = w / H; viewDirty = true; viewD = null; applyView();
    if (reflector) { const pr = renderer.getPixelRatio(), k = MOBILE ? .4 : .55; reflector.getRenderTarget().setSize(Math.round(w * pr * k), Math.round(H * pr * k)); }
  }
}
// パネルの位置を読むとレイアウトの計算が起きるので、毎フレームではなく、パネルの大きさや表示が変わったときだけ読む
let viewDirty = true, viewFc = '', viewD = null;
function watchView() {
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => { viewDirty = true; }); ['fg-top', 'fg-qtop', 'fg-call'].forEach(id => ro.observe($(id))); }
  new MutationObserver(() => { viewDirty = true; }).observe($('fg-quiz'), { attributes: true, attributeFilter: ['class'] });
}
function applyView() {
  if (!viewDirty) return;
  viewDirty = false;
  const w = view.w, h = view.h, side = view.side, box = $('fg-qtop'), open = !$('fg-quiz').classList.contains('away');
  // スケーターは、出題パネルのない所（縦長は上、横長は左）の真ん中に映す
  const a = $('fg-top').offsetHeight, b = open && !side ? h - box.offsetTop : 0, fw = open && side ? box.offsetLeft : w;
  const dx = Math.round((fw - w) / 2), d = Math.round((a - b) / 2);
  // 技の結果の文字の位置：真ん中にいるスケーターの顔にかからないように、出題中はその下のほう
  const half = Math.max(side ? 34 : 46, $('fg-call').offsetHeight / 2), fc = open || (side && (h < 560 || game.pair)) ? `${Math.round(h - b - half - 6)}px` : '27%';
  $('game-section').style.setProperty('--fx', `${Math.round(fw / 2)}px`); $('game-section').style.setProperty('--fw', `${fw - 12}px`);
  if (fc !== viewFc) { $('game-section').style.setProperty('--fc', fc); viewFc = fc; }
  const key = `${dx},${d}`;
  if (key === viewD && camera.aspect === w / h) return;
  viewD = key;
  const ax = Math.abs(dx), ay = Math.abs(d);
  view.free = Math.max(.15, (h - a - b) / (h + 2 * ay)); view.freeW = fw / (h + 2 * ay);   // 空いている所の高さと幅（画面の高さを1として）
  if (ax < 2 && ay < 2) camera.clearViewOffset(); else camera.setViewOffset(w + 2 * ax, h + 2 * ay, dx > 0 ? 0 : 2 * ax, d > 0 ? 0 : 2 * ay, w, h);
  camera.fov = w < h ? 52 : 40;
  camera.updateProjectionMatrix();
}
const gv = gameViewport({ relayout: () => relayout(), bg: '#05060d', canvas: '#fg-canvas', fills: ['#fg-result'], tint: { '#fg-quiz': '#f6ecd8' }, css: `
html.gv #fg-quiz:not(.side) #fg-qtop::after { content: ""; position: absolute; left: 0; right: 0; top: 100%; height: var(--ext); background: #f6ecd8; }
html.gv #fg-quiz.away:not(.side) #fg-qtop { transform: translateY(calc(105% + var(--ext))); }
html.gv #fg-quiz.side.away #fg-qtop { transform: translateX(calc(110% + var(--sar))); }` });
function syncViewport() { gv.sync(); }

/* ── ゲームの状態 ── */
const game = { state: 'idle', prog: 'junior', vs: false, pair: false, tl: null, deck: null, q: null, opened: -1, answers: [], stats: null, score: [0, 0], ded: [0, 0], jobs: [], called: new Set(), best: 0, net: null, peer: null, rng: Math.random, wall0: 0 };
function at(t, fn, must = false) { game.jobs.push({ t, fn, must }); }
function runJobs(t) { if (!game.jobs.length) return; const due = game.jobs.filter(j => t >= j.t); if (!due.length) return; game.jobs = game.jobs.filter(j => t < j.t); due.sort((a, b) => a.t - b.t).forEach(j => { if (!game.net || j.must || t - j.t < 1.5) j.fn(); }); }   // オンラインで画面を離れて戻ったとき、過ぎた音はまとめて鳴らさない

/* 上のバー：技の並び（①〜）と得点 */
function renderHud() {
  const tl = game.tl;
  $('fg-els').innerHTML = tl.map(it => {
    const r = skaters[0].res[it.i]; const cls = !r ? (game.opened === it.i ? 'now' : '') : r.ok ? 'ok' : r.fail ? 'ng' : 'part';
    return `<li class="${cls}" title="${elName(it.el)}"><b>${it.i + 1}</b><span>${elName(it.el)}</span></li>`;
  }).join('');
  $('fg-sc0').textContent = game.score[0].toFixed(2);
  $('fg-sc1').textContent = game.score[1].toFixed(2);
  $('fg-score').classList.toggle('vs', game.vs);
  drawBoard();
}
const sizeOf = el => C.SIZE[C.ELEMENTS[el].need];
function lampsHTML(n, need, cls = '') { return Array.from({ length: need }, (_, i) => `<i class="${i < n ? 'on' : ''} ${cls}"></i>`).join(''); }

/* 出題パネルを開く（技 it の出題の時間が始まった） */
function openQuiz(it) {
  game.opened = it.i;
  const q = game.q = { it, streak: 0, misses: 0, times: [], cur: null, nextAt: null, done: false, cpu: !game.vs ? null : game.peer && !game.peer.gone ? peerEl(it.i) : C.simulateCpu(it, C.PROGRAMS[game.prog].cpu), t0: it.open, lastTick: 0 };
  const sz = sizeOf(it.el);
  $('fg-elname').innerHTML = `<em class="sz ${sz}">${T.size[sz]}</em><b>${it.i + 1}. ${elName(it.el)}</b>`;
  $('fg-need').textContent = T.need(it.need);
  $('fg-quiz').classList.remove('away', 'ready'); $('fg-quiz').classList.toggle('vs', game.vs);
  updateLamps();
  renderHud(); layout();
  askNext();
}
function updateLamps() {
  const q = game.q; if (!q) return;
  $('fg-lamps').innerHTML = lampsHTML(q.streak, q.it.need);
  $('fg-streak').textContent = T.streak(q.streak, q.it.need);
  if (q.cpu) { const c = cpuNow(q, mt()); $('fg-clamps').innerHTML = lampsHTML(c, q.it.need, 'c'); }
}
function cpuNow(q, t) {   // ライオンの今の連続正解数
  let n = 0; for (const e of q.cpu.events) { if (q.t0 + e.t > t) break; n = e.ok ? n + 1 : 0; } return Math.min(n, q.it.need);
}
function askNext() {
  const q = game.q; if (!q || q.done) return;
  const n = game.deck.next(), nums = C.choicesFor(n, my('set'), game.rng);
  q.cur = { n, nums, t0: mt() }; q.nextAt = null;
  renderQuestion(n); renderChoices(nums); speedMeter(0, true); quizAsk.show(n);
}
function renderQuestion(n) {
  const el = $('fg-qtext');
  if (REV()) {
    el.className = 'shimo';
    el.innerHTML = `<span class="lb">${T.qShimo}</span><div class="karuta_card fg-qfuda"><p></p></div>`;
    const p = el.querySelector('p'); if (window.FudaFace) window.FudaFace.render(p, songOf(n).torihuda, { vcenter: true, big: true }); else p.innerHTML = songOf(n).torihuda;
  } else {
    el.className = 'kami';
    el.innerHTML = `<span class="lb">${T.qKami}</span><p lang="ja">${kamiVertHTML(n, opt.kmr === 'on')}</p>`; el.style.setProperty('--n', longest(kamiLines(n)));
  }
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}
function renderChoices(nums) {
  const box = $('fg-choices'); box.innerHTML = ''; box.className = REV() ? 'kami' : 'tori';
  nums.forEach((n, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.n = n; b.innerHTML = '<p></p>';
    b.setAttribute('aria-label', `${i + 1}：${(REV() ? kanaKami(n) : kanaShimo(n)).replace(/\s+/g, ' ')}`);
    if (REV()) { b.className = 'fg-choice fg-ckami'; b.style.setProperty('--n', longest(kamiLines(n))); b.querySelector('p').innerHTML = kamiVertHTML(n, opt.kmr === 'on'); }
    else { b.className = 'fg-choice karuta_card'; const p = b.querySelector('p'); if (window.FudaFace) window.FudaFace.render(p, songOf(n).torihuda, { vcenter: true, big: true }); else p.innerHTML = songOf(n).torihuda; }
    b.insertAdjacentHTML('beforeend', `<i class="k">${i + 1}</i>`);
    b.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') { e.preventDefault(); pick(n); } });
    b.addEventListener('click', () => pick(n));
    box.appendChild(b);
  });
}
function pick(n) {
  const q = game.q; if (!q || !q.cur || q.done || q.cur.picked != null) return;
  const t = mt(), time = Math.round((t - q.cur.t0) * 1000) / 1000, ok = n === q.cur.n;   // ミリ秒まで（オンラインの相手の画面と同じ採点になるように）
  q.cur.picked = n; quizAsk.full(); sendNet(`a:${q.it.i}:${ok ? 1 : 0}:${Math.round(time * 1000)}`);
  if (game.net && ac && ac.state !== 'running') ac.resume();
  game.answers.push({ n: q.cur.n, ok, time });
  const S = game.stats; S.q++; if (ok) { S.ok++; S.times.push(time); S.run++; S.best = Math.max(S.best, S.run); } else { S.run = 0; if (!S.missed.includes(q.cur.n)) S.missed.push(q.cur.n); }
  $('fg-choices').querySelectorAll('.fg-choice').forEach(b => {
    const m = Number(b.dataset.n); b.disabled = true;
    if (m === q.cur.n) b.classList.add(ok ? 'ok' : 'answer'); else if (m === n) b.classList.add('ng'); else b.classList.add('dim');
  });
  if (ok) {
    q.streak++; q.times.push(time); SND.ok();
    const sb = C.speedBonus(time);   // スピードボーナス：すぐ得点に足して、メーターの横に「+1.0」などを出す
    if (sb) { game.score[0] = Math.round((game.score[0] + sb) * 100) / 100; $('fg-sc0').textContent = game.score[0].toFixed(2); if (sb === C.CONFIG.speed[0].pts) SND.fast(); }
    speedGot(sb);
    if (q.streak >= q.it.need) { q.done = true; SND.ready(); setTimeout(() => { if (game.q === q) { $('fg-quiz').classList.add('ready'); $('fg-readytxt').textContent = T.ready; } }, 260); }
    else q.nextAt = t + C.CONFIG.feedback;
  } else {
    q.streak = 0; q.misses++; SND.ng(); game.deck.again(q.cur.n); speedGot(null);
    $('fg-ans').innerHTML = `${T.ans}　<span lang="ja">${kanaKamiHTML(q.cur.n)}　${kanaShimo(q.cur.n)}</span>`; $('fg-ans').classList.add('on');
    q.nextAt = t + C.CONFIG.wrongWait;   // まちがえたら、正解を見せて少し待つ（でたらめに連打しても得をしないように）
  }
  updateLamps();
}
/* スピードボーナスのメーター：問題が出てからの秒 e で、右から減っていく（金＝+1.0 の区間、銀＝+0.5 の区間） */
let spdShown = null;
function speedMeter(e, reset) {
  const M = C.SPEED_MAX, u = Math.min(1, Math.max(0, e / M)), sb = C.speedBonus(e);
  const box = $('fg-spd');
  if (reset) box.classList.remove('got', 'miss');
  box.querySelector('.used').style.transform = `scaleX(${u})`;
  if (sb !== spdShown || reset) {
    spdShown = sb;
    const v = $('fg-spdval'); v.textContent = sb ? `+${sb.toFixed(1)}` : '+0';
    v.className = `val ${sb === C.CONFIG.speed[0].pts ? 'g' : sb ? 's' : 'n'}`;
  }
}
function speedGot(sb) {   // 答えたとき：正解なら、もらえた点をはねさせる。まちがいなら灰色に
  const box = $('fg-spd'), v = $('fg-spdval');
  box.classList.remove('got', 'miss'); void box.offsetWidth;
  if (sb == null) { box.classList.add('miss'); v.textContent = '+0'; v.className = 'val n'; spdShown = null; return; }
  box.classList.add('got');
}
/* ── オンライン対戦の相手の演技：相手の画面から届いた答え（game.peer.ev[技の番号]）で技の出来を決める。
   2人は同じ曲を同時にすべり、送り合うのは答えだけ。採点はどちらの画面でも同じ計算になる ── */
const NET_V = 3;   // 2人の画面で採点や時間割が変わる直し（core の数字・PROGRAMS など）をしたら1つ上げる（古いページと対戦させない）
const peerEl = i => (game.peer.ev[i] ??= { peer: true, events: [], closed: false, res: null, sb: 0, called: false });
const runOf = ev => ev.reduce((n, e) => (e.ok ? n + 1 : 0), 0);
const peerDone = () => !game.peer || game.tl.every(it => peerEl(it.i).res);
function addScore(i, x) { game.score[i] = Math.round((game.score[i] + x) * 100) / 100; }
// 出来が決まった技から順に採点して、動きを予定する。自分の出題が閉じるまでは待つ（先に答えが届いていても）
function peerSettle() {
  const G = game.peer; if (!G) return;
  for (const it of game.tl) {
    const d = peerEl(it.i);
    if (d.res) continue;
    if (it.i > game.opened || (game.q && game.q.it === it)) break;
    const n = Math.min(it.need, runOf(d.events));
    if (!d.closed && n < it.need && !G.gone) break;
    const times = d.events.filter(e => e.ok).map(e => e.dt);
    const rc = C.judge(it, { n, misses: d.events.filter(e => !e.ok).length, avg: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null });
    rc.sb = d.sb; d.res = rc;   // 相手のスピードボーナスは、答えが届いたときに足してある（sb は代わりのロボットの分）
    d.events.forEach(e => game.cpuAnswers.push({ ok: e.ok, time: e.dt }));
    const sk = skaters[1], t = mt(), from = sk.turns.length;
    sk.res[it.i] = rc; planElement(sk, it, rc);
    sk.turns.slice(from).forEach(s => { if (s.t0 < t && s.t1 > t) s.t0 = t; });   // 届くのが少しおくれても、向きが急に変わらないように
    if (d.called) { addScore(1, rc.pts + rc.sb - rc.ded); renderHud(); }
  }
  if (game.net && peerDone()) game.net.idle = true;
}
function peerMsg(p) {   // 相手から：a:技:正解か:ミリ秒 … 1問の答え、e:技 … その技の出題が終わった
  const i = Number(p[1]); if (!game.peer || !game.tl[i]) return;
  const d = peerEl(i); if (d.res || d.closed) return;
  if (p[0] === 'e') d.closed = true;
  else {
    const ok = p[2] === '1', dt = Number(p[3]) / 1000;
    d.events.push({ t: 0, ok, dt });
    const sb = ok ? C.speedBonus(dt) : 0;
    if (sb) { addScore(1, sb); $('fg-sc1').textContent = game.score[1].toFixed(2); }
  }
  peerSettle();
}
// 相手がもう戻らない：出題中の技の残りと、これからの技はロボットが代わる
function peerGone() {
  const G = game.peer; if (!G || G.gone) return; G.gone = true;
  const q = game.q;
  if (q && q.cpu && q.cpu.peer && runOf(q.cpu.events) < q.it.need) {
    const from = Math.max(0, mt() - q.t0) + .5;
    for (const e of C.simulateCpu({ need: q.it.need, window: q.it.window - from }, C.PROGRAMS[game.prog].cpu).events) {
      if (runOf(q.cpu.events) >= q.it.need) break;
      q.cpu.events.push({ ...e, t: e.t + from }); q.cpu.sb += e.ok ? C.speedBonus(e.dt) : 0;
    }
  }
  peerSettle();
}

/* 出題を閉じて、技の出来を決める */
function closeQuiz() {
  const q = game.q; if (!q) return;
  game.q = null;
  const it = q.it;
  const avg = q.times.length ? q.times.reduce((a, b) => a + b, 0) / q.times.length : null;
  if (DEBUG && window.KF && KF.force && KF.force[it.i] != null) q.streak = KF.force[it.i];   // テスト：技の出来を決めておく
  const r = C.judge(it, { n: q.streak, misses: q.misses, avg });
  skaters[0].res[it.i] = r; planElement(skaters[0], it, r); if (game.pair) skaters[1].res[it.i] = r;
  sendNet(`e:${it.i}`);
  if (game.vs && q.cpu.peer) peerSettle();
  else if (game.vs) {
    const c = q.cpu, rc = C.judge(it, { n: c.n, misses: c.misses, avg: c.avg });
    c.events.forEach(e => game.cpuAnswers.push({ ok: e.ok, time: e.dt }));
    rc.sb = c.events.reduce((a, e) => a + (e.ok ? C.speedBonus(e.dt) : 0), 0);   // ライオンのスピードボーナス（得点には技の結果と一緒に足す）
    skaters[1].res[it.i] = rc; planElement(skaters[1], it, rc);
    if (game.peer) peerEl(it.i).res = rc;
  }
  quizAsk.full(); $('fg-quiz').classList.add('away'); $('fg-ans').classList.remove('on'); $('fg-choices').innerHTML = '';
  layout(); renderHud();
  scheduleElement(it);
}
/* 技の音・文字・得点を、曲の時刻に合わせて予定する */
function scheduleElement(it) {
  const r = skaters[0].res[it.i], rival = () => (game.vs ? skaters[1].res[it.i] : null);   // オンラインの相手の結果は、少しおくれて届くことがある
  const both = fn => { fn(skaters[0], r); if (game.pair) fn(skaters[1], r); else if (rival()) fn(skaters[1], rival()); };
  // 2人の時刻がちがうこと（回転数で踏み切りの時刻が変わる）は、それぞれの時刻に予定する
  const each = (when, fn) => [0, 1].forEach(i => { if (i && !game.vs && !(game.pair && C.ELEMENTS[it.el].sbs)) return; at(when((i && rival()) || r), () => { let x = i && !game.pair ? rival() : r; if (game.pair && r.fail && it.kind === 'jump' && i !== it.i % 2) x = { ...r, fail: false }; if (x) fn(skaters[i], x); }); });
  let callT;
  if (it.kind === 'twist') {   // ツイストリフト：投げ上げる音 → 回る → 腰を受けとめて、そっと氷へ
    at(r.takeoff - .05, () => { SND.push(); if (r.fail) SND.whoosh(); else SND.jump(); }); each(x => x.takeoff, sk => iceBurst(sk, 'push', .8));
    rotCounter(it, r);
    at(it.key, () => (r.fail ? SND.part() : SND.toe())); at(it.key + .72, () => { SND.skid(.5, .4); iceBurst(skaters[0], 'ring', .6); });
    callT = it.key + .3;
  } else if (it.kind === 'plift') {
    at(it.key - .62, () => SND.whoosh()); at(it.key, () => { if (r.level >= 3) { flashBoost = 1.6; SND.ooh(); } });
    callT = it.key + .9;
  } else if (it.kind === 'death') {
    at(it.key - .3, () => { SND.skid(1.0, .5); both(sk => iceBurst(sk, 'ring', .8)); });
    if (r.level) { at(it.key + 1, () => { SND.skid(1.6, .3); if (r.level >= 3) flashBoost = 1.8; }); at(it.key + 2.2, () => iceBurst(skaters[0], 'ring', .6)); } else at(it.key + .8, () => SND.aww());
    callT = it.key + 1;
  } else if (it.kind === 'jump' || it.kind === 'throw') {
    at(r.takeoff, () => SND.jump());
    // 踏み切り：トウを突いて氷がはね（アクセルは、エッジで氷を削りながら）、けった瞬間にもう一度飛び散る
    const axel = C.ELEMENTS[it.el].axel;
    each(x => x.takeoff - TOE + .03, sk => { if (axel) scrape(sk, .2, 150); else { iceBurst(sk, 'toe'); scar(sk, 'pick'); } });
    at(r.takeoff - TOE + .03, () => (axel ? SND.edge() : SND.toe())); at(r.takeoff, () => SND.push());
    at(it.key + .02, () => (r.fail ? SND.skid(1.2, .6) : SND.skid(r.ok ? .85 : 1.15, .62 + .05 * r.R)));
    each(x => x.takeoff, (sk, x) => iceBurst(sk, 'push', .75 + .1 * x.R));
    each(() => it.key + .012, (sk, x) => {
      if (x.fail) { iceBurst(sk, 'fall'); scrape(sk, 1.15, 110, true); }
      else { iceBurst(sk, 'land', .7 + .13 * x.R); scrape(sk, x.ok ? .7 : 1.0, x.ok ? 95 : 130); scar(sk, 'gouge'); sk.deep = it.key + 1; }
      if (sk === skaters[0] && !REDUCED) cam.kick = { t: 0, a: x.fail ? .075 : .022 + .008 * x.R };
    });
    rotCounter(it, r);
    if (r.fail) at(it.key - FALL_LEAD, () => { r.fallFile = playFile('fall'); });   // 転倒の音（ぶつかる音が着氷の時刻に来るように）
    at(it.key, () => { if (r.fail) { if (!r.fallFile) SND.fall(); SND.aww(); } else SND.landing(); });
    callT = it.key + .25;
  } else if (it.kind === 'spin' || it.kind === 'pspin') {
    at(it.key, () => { SND.spin(Math.max(.8, r.spinEnd - it.key)); SND.skid(.5, .45); both(sk => iceBurst(sk, 'ring', .7)); });
    if (!r.level) at(r.spinEnd, () => SND.aww());   // スピンがくずれた
    spinSwish(it, r);
    callT = it.key + .9;
  } else if (it.kind === 'inaba') {
    const D = it.end - it.key;
    if (r.n >= 3) at(it.key + .9, () => { flashBoost = 2.2; SND.ooh(); });           // スペシャル：観客のカメラのフラッシュがいっせいに
    if (r.fail) at(it.key + D * .3, () => { SND.aww(); both((sk, x) => { if (x.fail) iceBurst(sk, 'ring', .8); }); });
    callT = it.key + 1.2;
  } else {
    if (it.kind === 'step') (r.twz || []).forEach(t0 => at(t0, () => SND.scrape()));
    callT = it.key + .8;
  }
  at(callT, () => { if (game.peer) peerEl(it.i).called = true; elementCall(it, r, rival()); }, true);
}
function resultText(it, r) {
  if (C.ELEMENTS[it.el].rots) return r.ok ? `${elName(it.el)}　${T.res.jumpOk}` : r.fail ? `${elName(it.el)}　${it.kind === 'throw' ? T.res.jumpFail : T.res.liftFail}` : `${elName(it.el)} → ${T.res.jumpPart(r.rot)}`;
  if (it.kind === 'jump' && r.ok && C.ELEMENTS[it.el].sbs) return `${elName(it.el)}　${T.res.jumpOk}`;
  if (['plift', 'death', 'pspin'].includes(it.kind)) return `${elName(it.el)}　${r.level ? T.res.lv(r.level) : it.kind === 'plift' ? T.res.liftFail : it.kind === 'death' ? T.res.balFail : T.res.spinFail}`;
  if (it.kind === 'jump') return r.ok ? `${T.jumpOf(r.rot)} ${T.res.jumpOk}` : r.fail ? `${elName(it.el)}　${T.res.jumpFail}` : `${elName(it.el)} → ${T.res.jumpPart(r.rot)}`;
  if (it.kind === 'spin') return r.level ? `${elName(it.el)}　${T.res.lv(r.level)}` : `${elName(it.el)}　${T.res.spinFail}`;
  if (it.kind === 'step') return r.level ? `${elName(it.el)}　${T.res.lv(r.level)}` : `${elName(it.el)}　${T.res.stepFail}`;
  if (it.kind === 'inaba') return r.n ? T.res.inaba[r.n] : `${elName(it.el)}　${T.res.balFail}`;
  return r.ok ? `${elName(it.el)}　${T.res.ok}` : `${elName(it.el)}　${T.res.balFail}`;
}
const goeTxt = g => (g > 0 ? `+${g}` : `${g}`);
function elementCall(it, r, rc) {
  game.score[0] = Math.round((game.score[0] + r.pts - r.ded) * 100) / 100;
  if (rc) game.score[1] = Math.round((game.score[1] + rc.pts + (rc.sb || 0) - rc.ded) * 100) / 100;
  const cls = r.ok ? 'ok' : r.fail ? 'ng' : 'part';
  const sub = T.sub(r.pts.toFixed(2), r.bv.toFixed(1), goeTxt(r.goe), r.ded);
  const lion = rc ? `<span class="cpu ${rc.ok ? 'ok' : rc.fail ? 'ng' : 'part'}">${T.cpu}${T.colon}${resultShort(it, rc)}　${T.ptsOf(rc.pts.toFixed(2))}</span>` : '';
  call(resultText(it, r), cls, sub + lion);
  if (r.ok) { SND.success(); flashBoost = 1.4; if (r.need >= 3) throwFlowers(4); } else if (r.part) SND.part();
  SND.clap(r.ok && (r.need >= 3 || r.goe >= 4) ? 2 : r.ok || (r.part && r.goe >= 1) ? 1 : 0);
  renderHud();
}
let callTimer = 0;
function call(big, cls, sub = '', ms = 2200) {
  const el = $('fg-call');
  el.className = ''; void el.offsetWidth;
  el.innerHTML = `<span class="big">${big}</span>${sub ? `<span class="sub">${sub}</span>` : ''}`;
  el.className = `on ${cls}`;
  clearTimeout(callTimer); callTimer = setTimeout(() => { el.className = ''; }, ms);
}
// ジャンプの回転数を、回るのに合わせて数える
function rotCounter(it, r) {
  if (r.fail) return;
  const A = r.air, R = r.R, n = Math.ceil(R);
  for (let k = 1; k <= n; k++) {
    const frac = Math.min(1, k / R), tt = r.takeoff - PRE + (it.key + .02 - r.takeoff + PRE) * invAir(frac);
    const label = k === n ? T.rotN(R) : `${k}`;
    at(tt, () => { const el = $('fg-rot'); el.textContent = label; el.className = ''; void el.offsetWidth; el.className = 'on'; tone(600 + k * 140, .1, { type: 'triangle', vol: .08 }); });
  }
  at(it.key + .7, () => { $('fg-rot').className = ''; });
  void A;
}
/* スピン：1回転するごとに「ヒュッ」。回る角度は planElement の addTurn（全体 r.rev × D × .78 回転、速さは trapE(.12, .2)）と同じ */
function spinSwish(it, r) {
  if (it.kind === 'pspin') { pair.laps(it, r).forEach(t => at(t - .06, () => SND.swish(0, .7))); return; }
  const D = r.spinEnd - it.key, N = Math.floor(r.rev * D * .78), e = trapE(.12, .2);
  for (let k = 1; k <= N; k++) {
    const y = k / (r.rev * D * .78); let lo = 0, hi = 1;
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (e(m) < y) lo = m; else hi = m; }
    at(it.key + D * lo - .06, () => SND.swish(0, .7));
  }
}
function invAir(y) { let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (airE(m) < y) lo = m; else hi = m; } return (lo + hi) / 2; }

/* ── 毎フレームのゲームの進み ── */
function stepGame(t) {
  if (game.state !== 'play') return;
  const tl = game.tl;
  const nx = tl[game.opened + 1];
  if (nx && !game.q && t >= nx.open) openQuiz(nx);
  const q = game.q;
  if (q) {
    const left = q.it.close - t;
    if (left <= 0) closeQuiz();
    else {
      if (q.nextAt != null && t >= q.nextAt) { $('fg-ans').classList.remove('on'); askNext(); }
      if (q.cur && q.cur.picked == null && !q.done) speedMeter(t - q.cur.t0);
      const p = Math.max(0, left / q.it.window);
      $('fg-bar').style.setProperty('--p', p);
      $('fg-bar').classList.toggle('hurry', left < 2.5);
      $('fg-left').textContent = T.left(left.toFixed(1));
      const sec = Math.ceil(left); if (!q.done && sec <= 3 && sec !== q.lastTick) { q.lastTick = sec; SND.tick(); }
      if (q.cpu) { const c = cpuNow(q, t); if (c !== q.cpuShown) { q.cpuShown = c; updateLamps(); } }
    }
  }
  runJobs(t);
  if (t >= C.CONFIG.musicEnd && game.state === 'play' && !game.q && game.opened >= tl.length - 1) finish();
}

/* ── 開始・終了 ── */
async function startGame() {
  if (!SONGS) return;
  const net = game.net, gone = () => game.net !== net;   // 準備の間にやめた
  initAudio();
  $('fg-start').disabled = true; $('fg-load').textContent = T.musicLoad;
  if (net) { $('fg-intro').innerHTML = `<p class="t">${T.net.ready}</p>`; $('fg-intro').classList.add('on'); $('fg-result').classList.add('hidden'); $('fg-quiz').classList.add('away'); $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); document.body.classList.add('game-active'); }
  if (ac) await decodeMusic();
  $('fg-start').disabled = false; $('fg-load').textContent = '';
  if (gone()) return;
  $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden');
  document.body.classList.add('game-active'); window.scrollTo(0, 0);
  syncViewport(); showSound();
  if (!renderer) {
    // 看板・得点板の文字はキャンバスに描くので、先にフォントを読みこむ（最大 2 秒待つ）
    if (document.fonts) await Promise.race([Promise.all(['900 40px "Noto Sans JP"'].map(f => document.fonts.load(f, '時雨の百人一首かるたフィギュアKARUTA FIGURE'))).catch(() => {}), new Promise(r => setTimeout(r, 2000))]);
    if (gone()) return;
    try { initGL(); watchView(); } catch (e) { console.error(e); quit(); $('fg-load').textContent = T.noWebgl; return; }
    layout(); warmUp();
  }
  layout();
  if (net) netReady(); else playGame();
}
let introTimer = 0;
function playGame() {
  stopMusic(); clock.mode = 'none';
  if (!looping) { looping = true; lastReal = 0; requestAnimationFrame(frame); }
  const net = game.net;
  useSong(); game.prog = my('prog'); game.vs = my('mode') === 'vs'; game.pair = PAIR();
  // オンライン：2人とも同じ歌・同じ札の並びから始まる（まちがえた歌がもう一度出るので、その後は人によって変わる）
  game.rng = net ? netMod.makeRng(net.seed ^ 0x5bd1e995) : Math.random;
  game.peer = net ? { ev: [], gone: !net.live } : null; if (net) { net.idle = false; net.last = Date.now(); }
  $('fg-again').hidden = false; $('fg-again').disabled = false; $('fg-again').textContent = net ? T.net.again : againLabel;
  game.tl = C.timeline(game.prog); buildMotion(game.tl);
  game.deck = C.makeDeck(my('set'), net ? netMod.makeRng(net.seed) : Math.random); game.q = null; game.opened = -1; game.answers = []; game.cpuAnswers = []; game.jobs = []; game.score = [0, 0];
  game.stats = { q: 0, ok: 0, times: [], missed: [], run: 0, best: 0 };
  setCast();
  skaters.forEach((sk, i) => { sk.res = []; sk.turns = []; sk.on = i === 0 || game.vs || game.pair; if (sk.f) pair.clear(sk.f); sk.tr = null; sk.yaw = null; sk.ps = null; sk.mood = null; setExpr(sk.f, 'normal'); sk.f.root.position.y = BLADE; });
  if (game.pair) pair.begin(); else skaters.forEach(sk => { if (sk.on) faceCenter(sk); });
  if (trackCtx) { trackCtx.clearRect(0, 0, trackCtx.canvas.width, trackCtx.canvas.height); trackTex.needsUpdate = true; }
  clearFlowers(); clearIce();
  $('fg-result').classList.add('hidden'); $('fg-quiz').classList.add('away'); $('fg-call').className = ''; $('fg-rot').className = '';
  renderHud(); layout();
  // 演技の前：プログラムを見せて、少し待ってから曲が始まる
  game.state = 'intro';
  const intro = $('fg-intro');
  intro.innerHTML = `<p class="t">${T.intro(game.prog, game.vs)}</p><p class="m">${T.music[C.SONG]}</p><ol>${game.tl.map(it => `<li><em class="sz ${sizeOf(it.el)}">${T.size[sizeOf(it.el)]}</em>${elName(it.el)}<small>${T.need(it.need)}</small></li>`).join('')}</ol>`;
  intro.classList.add('on');
  clearTimeout(introTimer);
  const tok = ++runId;
  game.wall0 = Date.now() + 4150;   // 曲が始まる時刻（オンラインで2人の曲をそろえる。syncClock）
  introTimer = setTimeout(() => {
    if (tok !== runId) return;
    intro.classList.remove('on');   // 合図の音は鳴らさない（ユーザー指定）
    setTimeout(() => { if (tok !== runId) return; game.state = 'play'; clockStart(); }, 500);
  }, 3600);
}
let runId = 0;
const againLabel = $('fg-again').textContent;
function finish() {
  game.state = 'end'; game.q = null;
  $('fg-quiz').classList.add('away'); layout();
  call(T.end, 'end', '', 2400);
  // 演技の終わりの拍手は成績（ランク）で：S は大きな拍手、A は少し小さく、B はふつうの拍手、C はまばらな拍手
  const rank = C.total(game.prog, skaters[0].res.filter(Boolean), game.answers.length ? game.answers : [{ ok: false }]).rank;
  if (rank === 'S' || rank === 'A') { if (!playFile('clapB', rank === 'S' ? 1.1 : .8, 1, 6.5)) playFile('applause', 1.2); }
  else if (rank === 'B') { if (!playFile('clapM', 1.1, 1, 6.5)) playFile('applause', 1); }
  else playFile('applause', .7);
  flashBoost = 4; throwFlowers(26);
  const tok = runId;
  const lim = Date.now() + 23000; let told = false;
  const show = () => {
    if (tok !== runId || game.state !== 'end') return;
    if (!peerDone()) {   // オンラインの相手の答えがまだ届かない：少し待ち、だめならロボットに代わる
      if (Date.now() < lim) { if (!told) { told = true; $('fg-intro').innerHTML = `<p class="t">${T.net.waitRes}</p>`; $('fg-intro').classList.add('on'); } setTimeout(show, 400); return; }
      if (game.net) game.net.giveUp(); peerGone();
    }
    $('fg-intro').classList.remove('on'); showResult();
  };
  setTimeout(show, 3000);
}
function showResult() {
  const prog = game.prog;
  const res0 = skaters[0].res.filter(Boolean), tot0 = C.total(prog, res0, game.answers);
  let tot1 = null;
  if (game.vs) { const res1 = skaters[1].res.filter(Boolean); tot1 = C.total(prog, res1, game.cpuAnswers.length ? game.cpuAnswers : [{ ok: false }]); }
  // 記録
  opt.met = [...new Set([...opt.met, ...game.answers.map(a => a.n)])]; saveJSON(OPT_KEY, opt);
  const ka = KA(); if (ka && ka.record) ka.record({ took: game.answers.filter(a => a.ok).map(a => a.n), lost: game.answers.filter(a => !a.ok).map(a => a.n) });
  const rec = readJSON(REC_KEY, {}); const R = rec[recKey(prog)] || { best: 0, w: 0, l: 0, d: 0 };
  const net = game.net, newBest = !net && tot0.total > (R.best || 0); if (newBest) R.best = tot0.total;
  let outcome = '';
  if (tot1) { outcome = tot0.total > tot1.total ? 'win' : tot0.total < tot1.total ? 'lose' : 'draw'; }
  if (!net) { rec[recKey(prog)] = R; saveJSON(REC_KEY, rec); }   // オンライン対戦は成績に数えない
  const S = game.stats;
  const pct = S.q ? `${Math.round(S.ok / S.q * 100)}%` : '—';
  const avg = S.times.length ? T.sec((S.times.reduce((a, b) => a + b, 0) / S.times.length).toFixed(2)) : '—';
  const okEl = game.tl.filter(it => skaters[0].res[it.i] && skaters[0].res[it.i].ok), ngEl = game.tl.filter(it => skaters[0].res[it.i] && !skaters[0].res[it.i].ok);
  const rows = game.tl.map(it => { const r = skaters[0].res[it.i]; if (!r) return ''; return `<tr class="${r.ok ? 'ok' : r.fail ? 'ng' : 'part'}"><th>${it.i + 1}. ${elName(it.el)}</th><td>${resultShort(it, r)}</td><td>${r.bv.toFixed(2)}</td><td>${goeTxt(r.goe)}</td><td><b>${r.pts.toFixed(2)}</b></td></tr>`; }).join('');
  const sumBox = (who, x, cls) => `<div class="fg-sum ${cls}"><small>${who}</small><p class="tot">${x.total.toFixed(2)}<span>${T.pts}</span></p><p class="rk rank-${x.rank}">${T.rank} ${x.rank}</p><p class="br">${T.tes} ${x.tes.toFixed(2)}${T.plus}${T.pcs} ${x.pcs.toFixed(2)}${T.plus}${T.spd} ${x.bonus.toFixed(1)}${x.ded ? `${T.minus}${T.ded} ${x.ded}` : ''}</p></div>`;
  const missed = S.missed.map(songItem).join('');
  $('fg-result-title').textContent = tot1 ? T[outcome] : T.kc;
  $('fg-result-body').innerHTML = `
    <div class="fg-sums">${sumBox(T.you, tot0, 'me')}${tot1 ? sumBox(T.cpu, tot1, 'cpu') : ''}</div>
    ${newBest ? `<p class="fg-best">${T.best}</p>` : ''}
    <div class="fg-stats">${[pct, avg, `${okEl.length}`, `${ngEl.length}`, `${S.best}`, `${S.q}`].map((v, i) => `<div><small>${T.stats[i]}</small><b>${v}</b></div>`).join('')}</div>
    <div class="fg-table-wrap"><table class="fg-table"><thead><tr>${T.table.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
    <p class="fg-ellist spd"><b>${T.spd}${T.colon}</b>${T.spdLine(tot0)}</p>
    <p class="fg-ellist"><b>${T.okList}${T.colon}</b>${okEl.map(it => elName(it.el)).join(T.listSep) || T.none}</p>
    <p class="fg-ellist ng"><b>${T.ngList}${T.colon}</b>${ngEl.map(it => elName(it.el)).join(T.listSep) || T.none}</p>
    <p class="fg-rec">${T.progFull(prog)}　${net ? T.net.rec : T.rec(R.best)}</p>
    <h3 class="fg-sub">${missed ? T.missed : T.noMiss}</h3>${missed ? `<ul class="fg-missed">${missed}</ul>` : ''}`;
  const box = document.createElement('div'); $('fg-result-body').appendChild(box);
  if (ka && ka.weakBox) ka.weakBox(box, { lang: LANG, cards: (ns, el) => { el.innerHTML = `<ul class="fg-missed">${ns.filter(n => songOf(n)).map(songItem).join('')}</ul>`; } });
  if (net && !net.live) $('fg-again').hidden = true;   // 相手がもういない
  $('fg-result').classList.remove('hidden'); $('fg-result-body').scrollTop = 0;
  $('fg-again').focus({ preventScroll: true });
}
function resultShort(it, r) {
  const S = T.short;
  if (C.ELEMENTS[it.el].rots) return r.fail ? (it.kind === 'throw' ? S.fall : S.fail) : r.ok ? S.rot(r.rot) : `${T.rotN(r.rot)}`;
  if (it.kind === 'jump') return r.fail ? S.fall : r.ok ? S.rot(r.rot) : `${T.rotN(r.rot)}`;
  if (it.kind === 'inaba') return T.res.inabaShort[r.n] + (r.ok ? S.ok : '');
  if (r.level != null) return r.level ? `${S.lv(r.level)}${r.ok ? S.ok : ''}` : S.fail;
  return r.ok ? S.clean : S.fail;
}
function songItem(n) {
  const s = songOf(n);
  return `<li><a href="${poemPage(n)}" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${EN ? T.no(n, poetOf(s)) : `${n}：${s.name}`}</small><span class="uta" lang="ja">${kanaKamiHTML(n)}　${kanaShimo(n)}</span>${EN && s.modern_en ? `<span class="en">${s.modern_en}</span>` : ''}</span></a></li>`;
}
function quit() {
  closeQuit(); quizAsk.full();
  if (game.net) { const n = game.net; game.net = null; n.leave(); useSong(); showNet(''); $('fg-again').hidden = false; $('fg-again').disabled = false; $('fg-again').textContent = againLabel; }
  game.peer = null;
  runId++; clearTimeout(introTimer); stopMusic(); clock.mode = 'none'; game.state = 'idle'; game.q = null; game.jobs = [];
  if (ac) ac.suspend();
  looping = false;
  document.body.classList.remove('game-active');
  $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); $('fg-result').classList.add('hidden');
  $('fg-intro').classList.remove('on'); $('fg-call').className = '';
  window.scrollTo(0, 0); showStart();
}

/* ── 重い端末では解像度を下げる：演技中に 2 秒ごとに 1 フレームの時間を見て、遅ければ一段下げる ── */
const perf = { from: 0, n: 0, minPr: 1 };
function adapt(now) {
  if (game.state !== 'play' || document.hidden) { perf.from = 0; return; }
  if (!perf.from) { perf.from = now; perf.n = 0; return; }
  perf.n++;
  if (now - perf.from < 2000) return;
  const ms = (now - perf.from) / perf.n; perf.from = 0;
  const pr = renderer.getPixelRatio();
  if (ms > 19 && pr > perf.minPr + .01) { renderer.setPixelRatio(Math.max(perf.minPr, pr - .25)); layout(); }
}
// はじめて出てくるもの（氷の傷・花・色の光）のシェーダーを先に作っておく（演技の途中で一瞬止まらないように）
function warmUp() {
  const tmp = new THREE.Group(); tmp.position.set(0, 1, 0);
  mats.scar ??= { pick: scarTex('pick'), gouge: scarTex('gouge') };
  tmp.add(new THREE.Mesh(GEO.flower, mats.paper), ...mats.flowers.map(m => new THREE.Mesh(GEO.bloom, m)));
  scene.add(tmp);
  skaters.forEach(sk => { sk._v = sk.f.root.visible; sk.f.root.visible = true; });
  try { renderer.compile(scene, camera); } catch (e) { /* なくても動く */ }
  skaters.forEach(sk => { sk.f.root.visible = sk._v; delete sk._v; });
  scene.remove(tmp);
}

/* ── 毎フレーム ── */
let looping = false, lastReal = 0, lastT = null;
function frame(now) {
  if (!looping) return;
  requestAnimationFrame(frame);
  const real = Math.min(.05, (now - (lastReal || now)) / 1000); lastReal = now;
  if (document.hidden) return;
  syncClock();
  frameAt = Math.abs(performance.now() - now) < 100 ? now : null;
  let t = game.state === 'play' || game.state === 'end' ? mt() : -1;
  if (game.state === 'end' && clock.mode === 'none') t = C.CONFIG.musicEnd;
  const dt = lastT == null ? 0 : Math.max(0, Math.min(.1, t - lastT)); lastT = t;
  stepGame(t);
  stepSkaters(t, game.state === 'intro' || game.state === 'idle' ? real : (dt || real * (game.state === 'end' ? 1 : 0)));
  stepLights(t, real); stepIce(real); stepScars(real); stepFlowers();
  stepCamera(t, real);
  if (trackDirty && ++trackFrame % 5 === 0) { trackTex.needsUpdate = true; trackDirty = false; }
  applyView(); frameAt = null;
  skaters.forEach(sk => { if (sk.f.root.visible) joints(sk.f); });
  renderer.render(scene, camera);
  adapt(now);
  const r = $('fg-rot'); if (r.classList.contains('on')) { const p = skaters[0].f.root.position.clone(); p.y += 1.7; p.project(camera); r.style.left = `${(p.x + 1) / 2 * view.w}px`; r.style.top = `${(1 - p.y) / 2 * view.h}px`; }
}

/* ── スタート画面 ── */
function showStart() {
  document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => {
    const k = row.dataset.opt;
    row.querySelectorAll('.mode-btn').forEach(b => { const on = String(opt[k]) === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); });
  });
  $('fg-lead').textContent = T.lead[opt.dir];
  $('fg-chara').hidden = PAIR();   // ペアは2匹ともすべるので、スケーターは選ばない
  $('fg-prog-hint').textContent = PAIR() ? T.pairHint[opt.prog] : T.progHint[C.SONG][opt.prog];
  $('fg-prog-list').innerHTML = C.timeline(opt.prog).map(it => `<li><em class="sz ${sizeOf(it.el)}">${T.size[sizeOf(it.el)]}</em>${elName(it.el)}<small>${T.need(it.need)}</small></li>`).join('');
  const R = readJSON(REC_KEY, {})[recKey(opt.prog)];
  $('fg-record').innerHTML = R && R.best ? T.recLine(opt.prog, R) : T.recNone(opt.prog);
}
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => {
  const b = e.target.closest('.mode-btn'); if (!b) return;
  opt[row.dataset.opt] = b.dataset.v; quizAsk.pick(row.dataset.opt); saveJSON(OPT_KEY, opt); useSong(); fetchMusic(opt.song); showStart();
  initAudio(); SND.select();
}));
$('fg-start').addEventListener('click', startGame);

/* ── 合言葉でオンライン対戦（通信は js/karuta-baseball-net.js：かるたベースボールと共用。押したときだけ読み込む） ── */
let netMod = null, joining = null;   // joining … 相手を待っている間だけ { cancel }
function showNet(k) { const el = $('fg-net'); el.className = k || ''; el.textContent = k === 'away' || k === 'gone' ? T.net[k] : ''; }
const sendNet = s => { if (game.net && game.net.live) game.net.send(s); };
function netStart(s) {
  joining = null; $('fg-wait').close();
  const c = s.cfg, chara = s.role === 'a' ? c.chara : c.chara === 'lion' ? 'panda' : 'lion';   // 後から入った人は、もう片方のスケーター
  game.net = { my: { song: c.song, prog: c.prog, dir: c.dir, set: c.set, chara, mode: 'vs' }, seed: s.seed, get live() { return s.live; }, send: s.send, recv: s.recv, giveUp: s.giveUp, leave: s.leave, ready: false, peerReady: false, again: false, peerAgain: false, idle: false, last: Date.now() };
  useSong(); showNet(''); netLoop(game.net); startGame();
}
async function netLoop(n) {   // 相手から届いたものを順に受けとる
  for (;;) {
    const s = await n.recv(true);
    if (game.net !== n) return;
    if (s == null) { if (n.ready && !game.peer) playGame(); else peerGone(); return; }
    n.last = Date.now();
    const p = s.split(':');
    if (p[0] === 'g') { n.peerReady = true; netGo(); }
    else if (p[0] === 'r') { n.peerAgain = true; netRematch(); }
    else peerMsg(p);
  }
}
// 曲と3Dの準備ができたら知らせて、2人ともできたら始める
function netReady() {
  const n = game.net; n.ready = true;
  if (!n.live) { playGame(); return; }
  sendNet('g');
  if (!n.peerReady) { $('fg-intro').innerHTML = `<p class="t">${T.net.readyWait}</p>`; $('fg-intro').classList.add('on'); }
  netGo();
}
function netGo() { const n = game.net; if (n.ready && n.peerReady && !game.peer) playGame(); }
function netRematch() {   // 2人とも「もう一度」を押したら、出題を変えて始める
  const n = game.net; if (!n.again || !n.peerAgain) return;
  n.again = n.peerAgain = false; n.seed = (Math.imul(n.seed, 31) + 7) >>> 0; playGame();
}
// つながっているのに長い間なにも届かない（アプリを切り替えたままなど）ときは、ロボットに代わる
let netTick = Date.now();
setInterval(() => {
  const now = Date.now(), slept = now - netTick > 5000, n = game.net; netTick = now;
  if (!n || !n.live) return;
  if (slept || n.idle) n.last = now; else if (now - n.last > 75000) n.giveUp();
}, 1000);
/* 2人の曲の時刻をそろえる：画面を離れていた・音が止まったときも、実際の時刻（game.wall0）に追いつく */
function syncClock() {
  if (!game.net || game.state !== 'play') return;
  const wall = (Date.now() - game.wall0) / 1000, ok = ac && musicBuf && ac.state === 'running';
  if (clock.mode === 'audio' && ok && Math.abs(wall - mt()) < .5) return;
  if (clock.mode === 'perf' && !ok && Math.abs(wall - mt()) < .5) return;
  stopMusic(); skaters.forEach(sk => { sk.tr = null; sk.ps = null; });
  if (ok) {
    musicGain.gain.value = .9 * (C.SONGS[C.SONG].gain || 1);   // 小さく録音された曲は gain で上げる
  musicSrc = ac.createBufferSource(); musicSrc.buffer = musicBuf; musicSrc.connect(musicGain);
    clock.mode = 'audio'; clock.t0 = ac.currentTime - wall; smooth.ok = false; musicSrc.start(0, Math.max(0, wall));
  } else { clock.mode = 'perf'; clock.p0 = performance.now() - wall * 1000; clock.paused = 0; clock.pausedAt = null; }
}
async function netJoin() {
  if (!SONGS || joining) return;
  const box = $('fg-word'), word = box.value.trim().slice(0, 50), err = $('fg-word-err'); err.textContent = '';
  if (!word) { err.textContent = T.net.empty; box.focus(); return; }
  initAudio(); SND.select();   // 相手が来たときに音が出るように、押したときに用意する
  $('fg-wait-msg').textContent = T.net.joining; $('fg-invite').hidden = true; $('fg-wait').showModal();
  const me = joining = { cancel() {} };
  const fail = why => { if (joining !== me) return; joining = null; $('fg-wait').close(); err.textContent = T.net.fail[why] || T.net.fail.error; };
  try {
    netMod = netMod || await import('./karuta-baseball-net.js?20261220-02');
    if (joining !== me) return;
    const cfg = { v: NET_V, song: opt.song, prog: opt.prog, dir: opt.dir, chara: opt.chara, set: opt.set };
    const room = await netMod.joinRoom(word, cfg, NET_V, {
      start: s => { if (joining === me) netStart(s); else s.leave(); },
      wait: () => { if (joining === me) { $('fg-wait-msg').textContent = T.net.wait(word); $('fg-invite').hidden = false; } },
      state: k => { if (!game.net) return; showNet(k); if (k === 'gone' && !$('fg-result').classList.contains('hidden')) $('fg-again').hidden = true; },
      fail,
    }, 'karuta-figure');
    if (joining === me) me.cancel = room.cancel; else if (!game.net) room.cancel();
  } catch (e) { console.error(e); fail('error'); }
}
$('fg-join').addEventListener('click', netJoin);
$('fg-word').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); netJoin(); } });
$('fg-wait').addEventListener('close', () => { if (joining) { const j = joining; joining = null; j.cancel(); } });   // やめる・Esc
$('fg-wait-cancel').addEventListener('click', () => $('fg-wait').close());
$('fg-invite').addEventListener('click', async () => {   // 合言葉の入ったリンクを送る（スマホは共有メニュー、パソコンはコピー）
  const word = $('fg-word').value.trim().slice(0, 50), url = `${location.origin}${location.pathname}?room=${encodeURIComponent(word)}`, text = T.net.invite(word);
  try {
    if (navigator.share) { await navigator.share({ title: document.title, text, url }); return; }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    const b = $('fg-invite'), label = b.textContent; b.textContent = T.net.copied; setTimeout(() => { b.textContent = label; }, 2000);
  } catch (e) { if (e && e.name !== 'AbortError') prompt(T.net.copied, url); }
});
if (params.get('room')) {   // 招待のリンクから開いた：合言葉を入れておく（音を鳴らすため、入るのはボタンを押してから）
  $('fg-word').value = params.get('room').slice(0, 50); $('fg-word-err').textContent = T.net.invited;
  setTimeout(() => $('fg-online').scrollIntoView({ block: 'center' }), 300);
}

/* ── 先に20首を見て覚える（かるたラグビーと同じ） ── */
function renderStudy() {
  const list = $('fg-study-list'); list.textContent = '';
  const ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(LANG).note : null;
  const nWeak = opt.set.filter(n => weak.has(n)).length;
  if (nWeak) list.insertAdjacentHTML('beforeend', `<p class="fg-weak-in">${T.weakIn(nWeak)}</p>`);
  [...opt.set].sort((a, b) => a - b).forEach(n => {
    const s = songOf(n), card = document.createElement('div'), pair = document.createElement('div');
    card.className = 'fg-study-card'; pair.className = 'fg-study-pair'; pair.setAttribute('aria-hidden', 'true');
    const w = weak.get(n);
    if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', `<p class="fg-weak-tag"><b>${T.weakTag}</b>${note ? note(w.ok, w.recent) : ''}</p>`); }
    const q = document.createElement('div'); q.className = 'fg-sfuda fg-skami'; q.style.setProperty('--n', longest(kamiLines(n))); q.innerHTML = `<p>${kamiVertHTML(n)}</p>`;
    const ans = document.createElement('div'), p = document.createElement('p'); ans.className = 'karuta_card fg-sfuda'; ans.appendChild(p);
    if (window.FudaFace) window.FudaFace.render(p, s.torihuda, { vcenter: true, big: true }); else p.innerHTML = s.torihuda;
    if (REV()) pair.append(q, ans); else pair.append(ans, q);
    card.appendChild(pair);
    card.insertAdjacentHTML('beforeend', `<p class="fg-study-uta" lang="ja"><span>${kanaKamiHTML(n)}</span>　<span>${kanaShimo(n)}</span></p>${EN && s.modern_en ? `<p class="fg-study-en">${s.modern_en}</p>` : ''}<p class="fg-study-poet"><a href="${poemPage(n)}" target="_blank" rel="noopener">${T.no(n, poetOf(s))}</a></p>`);
    list.appendChild(card);
  });
}
function openStudy() {
  if (!SONGS) return;
  $('fg-study-note').textContent = T.studyNote[opt.dir];
  renderStudy(); $('fg-swap-msg').textContent = '';
  document.documentElement.style.overflow = 'hidden'; $('fg-study').showModal(); $('fg-study-body').scrollTop = 0;
}
$('fg-study-btn').addEventListener('click', () => { initAudio(); SND.select(); openStudy(); });
$('fg-swap').addEventListener('click', () => {
  opt.set = newSet(opt.set); saveJSON(OPT_KEY, opt); renderStudy(); $('fg-study-body').scrollTop = 0; SND.select();
  const m = $('fg-swap-msg'); m.textContent = ''; setTimeout(() => { m.textContent = T.swapped(SET_N); }, 80);
});
$('fg-study-close').addEventListener('click', () => $('fg-study').close());
$('fg-study-start').addEventListener('click', () => { $('fg-study').close(); startGame(); });
$('fg-study').addEventListener('click', e => { if (e.target === $('fg-study')) $('fg-study').close(); });
$('fg-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; });

function showSound() { $('fg-sound').textContent = opt.sound === 'on' ? T.soundOn : T.soundOff; $('fg-sound').setAttribute('aria-pressed', String(opt.sound === 'on')); }
wireQuit($('fg-quit'), { text: () => (game.net && game.net.live ? T.net.quitAsk : T.quitAsk), now: () => !$('fg-result').classList.contains('hidden') || game.state === 'idle', pause: () => { if (!game.net) pauseGame(); }, resume: resumeGame, onQuit: quit });
$('fg-again').addEventListener('click', () => {
  if (game.net) { const n = game.net, b = $('fg-again'); if (n.again || !n.live) return; n.again = true; b.disabled = true; b.textContent = T.net.againWait; sendNet('r'); initAudio(); netRematch(); return; }
  $('fg-result').classList.add('hidden'); initAudio(); playGame(); });
$('fg-back').addEventListener('click', quit);
$('fg-sound').addEventListener('click', () => { opt.sound = opt.sound === 'on' ? 'off' : 'on'; saveJSON(OPT_KEY, opt); initAudio(); setMute(); if (opt.sound !== 'on') quizAsk.muted(); showSound(); SND.select(); });
document.addEventListener('keydown', e => {
  if (!document.body.classList.contains('game-active') || e.altKey || e.ctrlKey || e.metaKey) return;
  const i = '123'.slice(0, C.CONFIG.choices).indexOf(e.key);
  if (i >= 0 && game.q && game.q.cur) { const b = $('fg-choices').querySelectorAll('.fg-choice')[i]; if (b && !b.disabled) { e.preventDefault(); pick(Number(b.dataset.n)); } }
});
const relayout = () => { syncViewport(); if (document.body.classList.contains('game-active')) layout(); };
window.addEventListener('resize', relayout);
if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
$('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#fg-result-body')) e.preventDefault(); }, { passive: false });

/* ── 起動 ── */
showStart();
$('fg-load').textContent = T.loading;
loadData().then(() => { $('fg-start').disabled = false; $('fg-join').disabled = false; $('fg-study-btn').disabled = false; $('fg-load').textContent = ''; }).catch(() => { $('fg-load').textContent = T.loadErr; });

if (DEBUG) {
  window.KF = {
    C, game, opt, skaters, pair, get t() { return mt(); }, get q() { return game.q; },
    answer(right) { const q = game.q; if (!q || !q.cur || q.cur.picked != null || q.done) return false; pick(right ? q.cur.n : q.cur.nums.find(x => x !== q.cur.n)); return true; },
    start: startGame, quit, cam, stepSkaters, planElement, buildMotion, faceCenter, mass(f) { massCenter(f); return [_mc, _fL, _fR]; }, get camera() { return camera; }, pause() { if (ac) ac.suspend(); }, resume() { if (ac) ac.resume(); }, seek(sec) { if (clock.mode === 'audio') { stopMusic(); musicSrc = ac.createBufferSource(); musicSrc.buffer = musicBuf; musicSrc.connect(musicGain); clock.t0 = ac.currentTime - sec; musicSrc.start(0, sec); } else if (clock.mode === 'perf') clock.p0 = performance.now() - sec * 1000 - clock.paused; },
  };
}
