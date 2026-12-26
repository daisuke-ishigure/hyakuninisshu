/* 百人一首 かるたボウリング（karuta-bowling.html）の画面。ルール（ピンの数・点・問題の選び方）は js/karuta-bowling-core.js。
   流れ：（スタート画面の「先に15首を見て覚える」#kb-study で、出題される歌を見られる）1フレーム＝3問 → 投球（ボールが転がってピンが倒れる）→ スコア表 → 次のフレーム。5投で終わり。
   3D：three.js（karuta-bowling.html の import map）。レーンは手前（z=0 がファウルライン）から奥（-z）へ。ピンの倒れ方は物理演算のライブラリは使わず、
   1本ずつ「押された向きへ倒れる・はねる・すべる・回る」を簡単に計算している（pinStep）。
   回答時間：選択肢が出てから答えるまで。画面の右上に出し、速さの基準（ゆっくり・ふつう・はやい）で色が変わる。
   ?debug で window.KB（テスト用） */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as C from './karuta-bowling-core.js?20261216-01';
import { wireQuit, closeQuit } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-02';
import { askMode } from './quiz-ask.js?20261226-01';
import { gameVoice } from './game-voice.js?20261226-01';

const $ = id => document.getElementById(id);
const DEBUG = new URLSearchParams(location.search).has('debug');
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ── 文言（英語版 karuta-bowling_en.html は <html lang="en">。札は日本語のまま、説明・表示は英語） ── */
const EN = document.documentElement.lang === 'en';
const T = EN ? {
  frame: n => `Frame ${n}`, left: s => `${s.toFixed(1)}s left`, timeUp: 'Time’s up!', carry: s => `+${s.toFixed(1)}s carried over`, qno: (i, n) => `Q${i} / ${n}`, sec: s => `${s.toFixed(1)}s`,
  ok: 'Correct!', ng: 'Oops!', bonusPts: n => `Bonus +${n} pts`, perfectPts: n => `🎉 Perfect bonus +${n} pts`, met: n => n >= 100 ? '🎉 You have met all 100 poems!' : `Poems you have met: <b>${n}</b>/100`,
  weakTag: 'Weak card', weakIn: n => `${n} of these poem${n > 1 ? 's are' : ' is'} your weak card${n > 1 ? 's' : ''} (orange frame).`,
  studyNote: { shimo: 'Look at the right card (upper verse) and choose the left card (lower verse).', kimariji: 'Look at the right card (the lower verse, as on the grabbing card) and choose the kimariji on the left.' }, swapped: 'Switched to 15 different poems.',
  answerIs: 'The answer was', kimarijiIs: 'The kimariji was',
  pins: n => `${n} pin${n === 1 ? '' : 's'}!`, gutter: 'Gutter…', strike: 'Strike!', run: { 2: 'Double!', 3: 'Turkey!' }, runN: n => `${n} strikes in a row!`,
  why: c => `${c} correct`, allRight: 'All 3 correct!',
  modeHint: { shimo: 'Look at the upper verse and choose the card with its lower verse.', kimariji: 'Look at the grabbing card (lower verse) and choose the kimariji — the opening sounds of its upper verse.' },
  timeHint: std => `${std.limit}s per question (${std.limit * 3}s for 3). Time you save is carried over to the next question.`,
  speedNote: std => `With 1 or 2 correct answers, the number of pins depends on how fast you answered (for 2, the average of the two). With this setting, within ${std.fast}s knocks down the most, within ${std.slow}s the middle number, and slower the fewest. If you don’t answer within ${std.limit}s (plus any carried-over time), it counts as wrong.`,
  best: n => `Your best score: <b>${n}</b>`, noBest: 'Your first game. Go for a strike!',
  soundOn: '🔊 Sound', soundOff: '🔇 Sound', quitAsk: 'Quit the game?',
  loading: 'Loading…', loadErr: 'Failed to load. Please reload the page.', noWebgl: 'This device can’t display the 3D view.',
  total: 'Total', strikes: 'Strikes', correct: 'Correct', rate: 'Accuracy', avgTime: 'Avg. answer time', times: n => `${n}`, of: (a, b) => `${a} / ${b}`,
  pts: 'pts', newBest: 'New best!', missed: 'Poems you missed (tap to open the poem page)', noMiss: 'All correct! Well done!',
  verdict: { perfect: 'Perfect! You are a Hyakunin Isshu master!', master: 'Well done! Master-level skill!', great: 'Great! You know a lot of poems.', good: 'Good job! Go for more strikes next time.', try: 'Nice try! You’ll learn the poems as you play.' },
  speed: k => `⚡ ${k} km/h`, no: (n, name) => `${n}. ${name}`, noL: (n, name) => `${n}. ${name}`,
} : {
  frame: n => `第${n}フレーム`, left: s => `残り${s.toFixed(1)}秒`, timeUp: '時間切れ！', carry: s => `＋${s.toFixed(1)}秒 くりこし`, qno: (i, n) => `${i}問目 / ${n}`, sec: s => `${s.toFixed(1)}秒`,
  ok: '正解！', ng: '残念！', bonusPts: n => `ボーナス ＋${n}点`, perfectPts: n => `🎉 パーフェクトボーナス ＋${n}点`, met: n => n >= 100 ? '🎉 百首すべての歌に出会いました！' : `これまでに出会った歌 <b>${n}</b>/100首`,
  weakTag: '苦手札', weakIn: n => `このうち${n}首が、あなたの苦手札です（オレンジの枠）。`,
  studyNote: { shimo: '右の札（上の句）を見て、左の札（下の句）を選びます。', kimariji: '右の取り札（下の句）を見て、左の決まり字を選びます。' }, swapped: '別の15首に入れ替えました。',
  answerIs: '正解は', kimarijiIs: '決まり字は',
  pins: n => `${n}ピン！`, gutter: 'ガター…', strike: 'ストライク！', run: { 2: 'ダブル！', 3: 'ターキー！' }, runN: n => `${n}連続ストライク！`,
  why: c => `${c}問正解`, allRight: '3問とも正解！',
  modeHint: { shimo: '上の句を見て、下の句の札を選びます。', kimariji: '取り札（下の句）を見て、その歌の上の句の決まり字を選びます。' },
  timeHint: std => `1問${std.limit}秒（3問で${std.limit * 3}秒）。早く答えた残りの時間は次の問題へくりこし。`,
  speedNote: std => `1問・2問正解のときのピンの数は、答えた速さで決まります（2問正解は2問の平均）。いまの設定では、${std.fast}秒以内なら一番多く、${std.slow}秒以内なら真ん中、それより遅いと一番少なくなります。1問${std.limit}秒（前の問題からくりこした時間を足した時間）以内に答えないと、時間切れで不正解です。`,
  best: n => `これまでの最高点：<b>${n}</b>点`, noBest: 'はじめてのゲームです。ストライクをねらおう！',
  soundOn: '🔊 音声', soundOff: '🔇 音声', quitAsk: 'ゲームをやめますか？',
  loading: '読み込み中…', loadErr: '読み込みに失敗しました。ページを読み込み直してください。', noWebgl: 'この端末では3Dの画面を表示できません。',
  total: '合計', strikes: 'ストライク', correct: '正解', rate: '正解率', avgTime: '平均の回答時間', times: n => `${n}回`, of: (a, b) => `${a} / ${b}`,
  pts: '点', newBest: '最高点！', missed: '間違えた歌（タップで歌のページへ）', noMiss: '全問正解！ お見事！',
  verdict: { perfect: 'パーフェクト！ あなたは百人一首の名人です！', master: 'お見事！ 名人級の腕前です！', great: 'すばらしい！ たくさん覚えていますね。', good: 'よくできました！ 次はストライクをもっとねらおう。', try: 'ナイスチャレンジ！ 遊ぶうちに、だんだん覚えられます。' },
  speed: k => `⚡ 時速 ${k}km`, no: (n, name) => `${n}番　${name}`, noL: (n, name) => `${n}：${name}`,
};
const poetOf = s => EN ? s.name_en : plain(s.name);   // 歌人の名前（英語版は hyakunin.json の name_en）
const poemPage = n => `${n}${EN ? '_en' : ''}.html`;

/* ── 設定（localStorage） ── */
const OPT_KEY = 'karuta-bowling-opt', BEST_KEY = 'karuta-bowling-best';
const OPT_DEFAULT = { mode: 'shimo', time: 'normal', sound: 'on', voice: 'on' };
const saved = readJSON(OPT_KEY, {});
const opt = Object.assign({ ...OPT_DEFAULT }, saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {});
delete opt.frames;   // フレーム数を選べたころの設定
// 保存された値が選べるもの以外（古い設定・壊れた値）なら、既定に戻す。そのままだと C.TIME[opt.time] などが見つからず、スタート画面が止まる
const OPT_VALUES = { mode: ['shimo', 'kimariji'], time: Object.keys(C.TIME), sound: ['on', 'off'], voice: ['on', 'ear', 'off'] };
Object.entries(OPT_VALUES).forEach(([k, vs]) => { if (!vs.includes(opt[k])) opt[k] = OPT_DEFAULT[k]; });
// set … 出題する15首。「別の15首に入れ替える」まで、いつも同じ歌が出る（かるた麻雀と同じ。覚えてから遊べるように）
const ALL = Array.from({ length: 100 }, (_, i) => i + 1);
// met … これまでに出会った歌（最後まで遊んだ回の15首。かるた麻雀と同じ）
if (!Array.isArray(opt.met)) opt.met = [];
opt.met = [...new Set(opt.met.filter(n => ALL.includes(n)))];
// 苦手札（js/karuta-analysis.js。この端末のブラウザだけに保存。かるた対戦・決まり字弓矢・かるた麻雀などと共通の記録）
const KA = () => window.KarutaAnalysis;
const weakNums = () => { const ka = KA(); return ka && ka.weakList ? ka.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; };
// 新しい15首：苦手札 → まだ出会っていない歌 → 出会った歌 → 今の15首 の順に選ぶ（入れ替えていけば、7回で100首すべてに出会える）
const newSet = (now = []) => {
  const weak = weakNums(), rest = ALL.filter(n => !now.includes(n) && !weak.includes(n));
  return [...weak, ...C.shuffle(rest.filter(n => !opt.met.includes(n))), ...C.shuffle(rest.filter(n => opt.met.includes(n))), ...C.shuffle(now.filter(n => !weak.includes(n)))].slice(0, C.QUESTIONS);
};
if (!Array.isArray(opt.set) || opt.set.length !== C.QUESTIONS || new Set(opt.set).size !== C.QUESTIONS || !opt.set.every(n => ALL.includes(n))) opt.set = newSet();
saveJSON(OPT_KEY, opt);
const NF = () => C.FRAMES;   // フレーム数（5で固定）
const WRONG_MS = 1800;       // 不正解のとき、正しい札を見せておく時間（ミリ秒）
function readJSON(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } }
const bestKey = () => `${opt.mode}-${opt.time}-f5d10p`;   // 5投・合計点・ダブルのおまけ・いまの時間になってからの最高点
const bestOf = () => (readJSON(BEST_KEY, {})[bestKey()] ?? null);

/* ── 歌のデータ ── */
let SONGS = null, ready = null;
async function loadData() {
  const r = await fetch('js/hyakunin.json?20261212-01');
  if (!r.ok) throw new Error(r.status);
  SONGS = Object.values(await r.json()).map(s => ({ ...s, number: Number(s.number) }));
}
const songOf = n => SONGS.find(s => s.number === n);
const plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
const shimoText = s => plain(s.torihuda.replace(/<br>/g, ' '));   // 取り札の文字（行の切れ目は空白）

/* ── 音（Web Audio。効果音のファイルは sound/、ボールが転がる音・ピンの音はここで作る） ── */
let ac = null, master = null, noiseBuf = null;
const SFX = { applause: ['applause', .8], miss: ['miss', .45], hanabiRen: ['hanabi_renzoku', .8], hanabi: ['hanabi', .55], end: ['wadaiko', .6], gutter: ['low-bell', .7],
  pinFew: ['a-few-pin', 2.4, .07], pinStrike: ['strike', 1.8, .11], cracker: ['cracker', 1.8] };   // ピンが倒れる音（3つ目：音の出だしまでの無音を飛ばす秒数）
const sfxBuf = {};
function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); loadSounds(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC(); master = ac.createGain(); master.gain.value = opt.sound === 'on' ? 1 : 0; master.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); let b = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = (b + .02 * w) / 1.02; d[i] = w * .5 + b * 3; }   // 白と茶色のまじった雑音
  loadSounds();
}
// 音のファイル（効果音・音楽）を読み込む。音声なしのときは読み込まない（音声ありにしたときに読み込む）
let soundsLoaded = false;
function loadSounds() {
  if (soundsLoaded || !ac || opt.sound !== 'on') return;
  soundsLoaded = true;
  Object.entries(SFX).forEach(([k, [f]]) => {
    fetch(`sound/${f}.mp3`).then(r => r.arrayBuffer()).then(a => ac.decodeAudioData(a)).then(buf => { sfxBuf[k] = buf; }).catch(() => {});
  });
  fetch('sound/bowling.mp3').then(r => r.arrayBuffer()).then(a => ac.decodeAudioData(a)).then(buf => { bgmBuf = buf; if (bgmWant) bgmStart(); }).catch(() => {});
}
// ゲーム中の音楽（sound/bowling.mp3 をくり返し流す）。master を通すので「音なし」で消える
const BGM_VOL = .35;
let bgmBuf = null, bgmSrc = null, bgmGain = null, bgmWant = false;
function bgmStart() {
  bgmWant = true;
  if (!ac || !bgmBuf || bgmSrc) return;   // まだ読み込み中なら、読み込めたときに始める
  bgmGain = ac.createGain(); bgmGain.gain.setValueAtTime(0, ac.currentTime); bgmGain.gain.linearRampToValueAtTime(BGM_VOL, ac.currentTime + .6);
  bgmSrc = ac.createBufferSource(); bgmSrc.buffer = bgmBuf; bgmSrc.loop = true;
  bgmSrc.connect(bgmGain).connect(yomi.bed()); bgmSrc.start();
}
// 別のタブ・アプリに移ったら音を止め、もどったら再開（音楽が裏で鳴り続けないように）
// 時計：確認の画面を出している間と、タブを離れている間は止まる
let pausedAt = null, pausedTotal = 0;
const pnow = () => (pausedAt ?? performance.now()) - pausedTotal;
function pauseGame() { if (pausedAt == null) pausedAt = performance.now(); if (ac) ac.suspend(); }
function resumeGame() { if (pausedAt != null) { pausedTotal += performance.now() - pausedAt; pausedAt = null; } if (ac) ac.resume(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); else resumeGame(); });
function bgmStop(fade = .4) {
  bgmWant = false;
  if (!bgmSrc) return;
  const s = bgmSrc, g = bgmGain, t = ac.currentTime; bgmSrc = bgmGain = null;
  g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + fade); s.stop(t + fade + .05);
}
const soundOn = () => ac && opt.sound === 'on';
// 出題のモード：ふつう・音のみ・音なし（js/quiz-ask.js）
const quizAsk = askMode({ quiz: 'kb-quiz', body: 'kb-qbody', opt, heard: () => !!ac && opt.sound !== 'off', now: () => pnow(), layout: () => layout(), song: n => songOf(n), rev: () => opt.mode === 'kimariji' });
/* 歌の読み上げ（js/game-voice.js）。読んでいる間は音楽を小さくする */
const yomi = gameVoice({ ask: quizAsk, ctx: () => ac, out: () => master, on: () => soundOn() && opt.voice !== 'off', gain: .9, low: .3 });
function play(k) {
  if (!soundOn() || !sfxBuf[k]) return false;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = sfxBuf[k]; g.gain.value = SFX[k][1]; s.connect(g).connect(master); s.start(0, SFX[k][2] || 0);
  return true;
}
function tone(freq, t0, dur, vol, type = 'sine') {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + .008); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
  o.connect(g).connect(master); o.start(t0); o.stop(t0 + dur + .05);
}
function noise(t0, dur, vol, type, freq, q = 1) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
  s.connect(f).connect(g).connect(master); s.start(t0, Math.random()); s.stop(t0 + dur + .05);
}
// 正解：きらっと上がる3つの音（速いほど高い）
function sndCorrect(speed) {
  if (!soundOn()) return;
  const t = ac.currentTime, base = [1046.5, 880, 784][speed] || 880;
  [1, 1.25, 1.5].forEach((m, i) => { tone(base * m, t + i * .07, .35, .18); tone(base * m * 2, t + i * .07, .2, .04, 'triangle'); });
}
const sndTap = () => { if (soundOn()) tone(1400, ac.currentTime, .05, .05, 'triangle'); };
// ボールが転がる音（止めるときは返り値の stop）
function sndRoll() {
  if (!soundOn()) return { stop() {}, gutter() {}, speed() {} };
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 3;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.9, t + .25);
  s.connect(f).connect(g).connect(master); s.start();
  return {
    stop() { const n = ac.currentTime; g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0, n + .35); s.stop(n + .4); },
    gutter() { const n = ac.currentTime; noise(n, .25, .5, 'lowpass', 180); f.frequency.linearRampToValueAtTime(150, n + .3); },
    speed(v) { f.frequency.setTargetAtTime(150 + v * 55, ac.currentTime, .15); },   // 速いほど高い音
  };
}
// 勢いがつく「シュッ」
function sndWhoosh(level) {
  if (!soundOn()) return;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  s.buffer = noiseBuf; f.type = 'bandpass'; f.Q.value = 1.4;
  f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(2400 + level * 600, t + .35);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.55, t + .08); g.gain.exponentialRampToValueAtTime(.001, t + .5);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + .55);
  tone(220 + level * 110, t, .25, .12, 'sawtooth');
}
// 大きな音用の通り道：強く増幅して、割れる手前で tanh で丸める（クラッカーと同じしくみ）。pan：-1 左〜1 右
let crackCurve = null;
function loudBus(drv = 3, pan = 0) {
  if (!crackCurve) { crackCurve = new Float32Array(1024); for (let i = 0; i < 1024; i++) crackCurve[i] = Math.tanh((i / 511.5 - 1) * 3) / Math.tanh(3); }
  const drive = ac.createGain(), shaper = ac.createWaveShaper(), out = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain();
  drive.gain.value = drv; shaper.curve = crackCurve; shaper.oversample = '2x';
  if (out.pan) out.pan.value = pan;
  drive.connect(shaper).connect(out).connect(master);
  return { drive, out };
}
function bgmDuck(level = .1, back = 1.4) {   // 音楽を一瞬小さくして、効果音を目立たせる
  if (!bgmGain) return;
  const n = ac.currentTime; bgmGain.gain.cancelScheduledValues(n); bgmGain.gain.setValueAtTime(BGM_VOL * level, n); bgmGain.gain.linearRampToValueAtTime(BGM_VOL, n + back);
}
function nz(dest, t0, dur, vol, type, freq, q = 1) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
  s.connect(f).connect(g).connect(dest); s.start(t0, Math.random()); s.stop(t0 + dur + .05);
}
function tn(dest, freq, t0, dur, vol, type = 'sine', f1 = 0) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + .004); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
  o.connect(g).connect(dest); o.start(t0); o.stop(t0 + dur + .05);
}
// 木のピンの「カコン」1つ分（高さを少しずつ変える）
function clack(dest, t0, vol) {
  const f = 900 + Math.random() * 900;
  nz(dest, t0, .05 + Math.random() * .04, vol, 'bandpass', f * 2.2, 3);
  tn(dest, f, t0, .09 + Math.random() * .06, vol * .5, 'triangle');
  tn(dest, f * 2.76, t0, .05, vol * .22, 'sine');   // 木らしい、ずれた上の音
}
// ピンに当たる音。strength 0〜1、n 倒れるピンの数（ストライクはとても大きく派手に）
// ストライクは sound/strike.mp3、数本のときは sound/a-few-pin.mp3。読み込み前だけ、作った音で代わりに鳴らす
let pinFileUntil = 0;   // この時刻までは音のファイルが鳴っているので、1本ずつの「カン」は鳴らさない（重ならないように）
function sndCrash(strength, n = 10) {
  if (!soundOn()) return;
  bgmDuck(strength >= 1 ? .08 : .25, strength >= 1 ? 1.8 : 1.1);
  if (play(strength >= 1 ? 'pinStrike' : 'pinFew')) { pinFileUntil = ac.currentTime + 2.6; return; }
  const t = ac.currentTime, big = strength >= 1;
  const c = loudBus(big ? 4 : 2.5 + strength * 1.5), L = loudBus(2.5, -.6), R = loudBus(2.5, .6);
  // ドンッ（ボールが当たる低い音）
  tn(c.drive, big ? 140 : 120, t, big ? .45 : .3, 2.2 * (.5 + strength * .5), 'sine', 38);
  nz(c.drive, t, .2, 1.6, 'lowpass', 500);
  // ガシャーン（いっぺんに弾ける音）
  nz(c.drive, t, .3 + strength * .25, 2 * (.5 + strength * .5), 'bandpass', 1500, .7);
  nz(c.drive, t, .5 + strength * .5, 1.4 * (.4 + strength * .6), 'highpass', 2400);
  for (let i = 0; i < 4; i++) clack(c.drive, t + i * .012, 1.2);
  // カラカラ…（ピンどうしがぶつかり、床で跳ねる音）。倒れる本数が多いほど長く、左右に広がる
  const hits = Math.round(4 + n * (big ? 4 : 2.6)), span = .35 + n * (big ? .1 : .07);
  for (let i = 0; i < hits; i++) {
    const u = Math.pow(Math.random(), 1.6), at = t + .03 + u * span;
    clack(Math.random() < .5 ? L.drive : R.drive, at, (big ? 1 : .75) * (1 - u * .75) * (.6 + Math.random() * .4));
  }
  // ゴロゴロ（ピンが転がって奥へ落ちる余韻）
  nz(c.out, t + .1, .9 + strength * .8, .45 * strength, 'lowpass', 240, 2);
  if (big) { tn(c.drive, 70, t + .02, .7, 1.4, 'sine', 30); nz(c.out, t, 1.6, .5, 'highpass', 5000); }
}
// クラッカーの「パンッ」と、紙テープが舞う「パラパラ」。pan：-1 左〜1 右
function sndCracker(pan = 0, delay = 0) {
  if (!soundOn()) return;
  if (bgmGain) { const n = ac.currentTime; bgmGain.gain.cancelScheduledValues(n); bgmGain.gain.setValueAtTime(BGM_VOL * .1, n); bgmGain.gain.linearRampToValueAtTime(BGM_VOL, n + 1.4); }   // 音楽をほとんど消して、パンッを目立たせる
  // sound/cracker.mp3 を左右の位置をつけて鳴らす（読み込み前だけ、下の作った音で代わりに鳴らす）
  if (sfxBuf.cracker) {
    const s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain();
    s.buffer = sfxBuf.cracker; g.gain.value = SFX.cracker[1]; if (p.pan) p.pan.value = pan;
    s.connect(g).connect(p).connect(master); s.start(ac.currentTime + delay);
    return;
  }
  // とても大きく：強く増幅して、なめらかに割れる手前までつぶす（波形を tanh で丸める）。最後の out が音量
  if (!crackCurve) { crackCurve = new Float32Array(1024); for (let i = 0; i < 1024; i++) crackCurve[i] = Math.tanh((i / 511.5 - 1) * 3) / Math.tanh(3); }
  const t = ac.currentTime + delay, drive = ac.createGain(), shaper = ac.createWaveShaper(), out = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain();
  drive.gain.value = 4; shaper.curve = crackCurve; shaper.oversample = '2x';
  if (out.pan) out.pan.value = pan;
  drive.connect(shaper).connect(out).connect(master);
  const burst = (t0, dur, vol, type, freq, q = 1, dest = drive) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    s.connect(f).connect(g).connect(dest); s.start(t0, Math.random()); s.stop(t0 + dur + .05);
  };
  burst(t, .28, 3, 'highpass', 900);            // パンッ
  burst(t, .12, 2.5, 'bandpass', 2600, .7);
  burst(t, .18, 2, 'bandpass', 1300, .8);
  burst(t, .14, 2, 'lowpass', 800);
  const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(40, t + .16);
  g.gain.setValueAtTime(2.5, t); g.gain.exponentialRampToValueAtTime(.0001, t + .24); o.connect(g).connect(drive); o.start(t); o.stop(t + .26);
  for (let i = 0; i < 22; i++) burst(t + .05 + Math.random() * .5, .03, .5 + Math.random() * .4, 'highpass', 3500 + Math.random() * 3000, 1, out);   // パラパラ（つぶさない）
}
function sndPin() {   // ピンどうしがぶつかる・床に落ちる「カン」
  if (!soundOn() || ac.currentTime < pinFileUntil) return;
  const t = ac.currentTime + Math.random() * .02, b = loudBus(2, Math.random() * 1.2 - .6);
  clack(b.drive, t, .55 + Math.random() * .35);
}

/* ── 3D ── */
const L = 20;                // ファウルラインから1番ピンまで（本物は約18m。長いレーンを速く転がって見えるように）
const LANE_W = 1.06, GUT_W = .24, GUT_D = .085;
const PIN_H = .38, PIN_R = .06, ROW = .2639, GAP = .3048, BALL_R = .109;
const DECK_END = -L - ROW * 3 - .45;   // ピンの台の奥の端（ここから先はピットに落ちる）
const PIN_XZ = [[0, 0], [-1, 1], [1, 1], [-2, 2], [0, 2], [2, 2], [-3, 3], [-1, 3], [1, 3], [3, 3]].map(([x, r]) => [x * GAP / 2, -L - r * ROW]);
const MIRROR = [0, 2, 1, 5, 4, 3, 9, 8, 7, 6];   // 左右反対のピン（0 始まり）
// 倒れるピンの組と、ピンのところでのボールの位置（右側に寄せた形。半分の確率で左右を反対にする）
const PLAN = {
  1: { pins: [10], x: .4 }, 2: { pins: [6, 10], x: .36 }, 3: { pins: [3, 6, 10], x: .3 }, 4: { pins: [3, 6, 9, 10], x: .24 },
  5: { pins: [1, 3, 6, 9, 10], x: .14 }, 6: { pins: [1, 3, 5, 6, 9, 10], x: .1 }, 7: { pins: [1, 2, 3, 5, 6, 9, 10], x: .08 },
  8: { pins: [1, 2, 3, 4, 5, 6, 8, 9], x: .06 }, 9: { pins: [1, 2, 3, 4, 5, 6, 7, 8, 9], x: .06 }, 10: { pins: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], x: .065 },
};

let renderer = null, scene, camera, pins = [], ball, ballShadow, ballGlow, sweeper, deckLight, trail, burst, impact, sparkPts;
const cam = { pos: new THREE.Vector3(0, .62, 2.3), look: new THREE.Vector3(0, .1, -L - .4), tPos: new THREE.Vector3(0, .62, 2.3), tLook: new THREE.Vector3(0, .1, -L - .4), shake: 0, fov: 0, zoom: 1 };
const view = { w: 1, h: 1, rect: { x: 0, y: 0, w: 1, h: 1 }, cur: null };

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// レーンの板（39枚）・スパット（三角の印）・ドット・ファウルライン。キャンバスの上が奥
function laneTexture() {
  const len = L + 1.4;
  return canvasTex(512, 4096, (g, w, h) => {
    const n = 39, bw = w / n;
    for (let i = 0; i < n; i++) {
      const v = 200 + Math.random() * 26;
      g.fillStyle = `rgb(${v + 22},${v - 30},${v - 105})`; g.fillRect(i * bw, 0, bw + 1, h);
      for (let k = 0; k < 40; k++) {   // 木目
        g.strokeStyle = `rgba(120,70,25,${.04 + Math.random() * .06})`; g.lineWidth = 1 + Math.random();
        const x = i * bw + Math.random() * bw; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (Math.random() - .5) * 3, h); g.stroke();
      }
      g.fillStyle = 'rgba(70,35,10,.35)'; g.fillRect(i * bw, 0, 1, h);
    }
    // 板の継ぎ目（ところどころ）
    g.fillStyle = 'rgba(70,35,10,.25)';
    for (let i = 0; i < n; i++) for (let y = Math.random() * 600; y < h; y += 500 + Math.random() * 900) g.fillRect(i * bw, y, bw, 2);
    const zy = z => h - (z / len) * h;   // ファウルラインからの距離 z → キャンバスの y
    // ピンの台（少し明るく）
    g.fillStyle = 'rgba(255,240,215,.22)'; g.fillRect(0, 0, w, zy(L - .3));
    // ドット（ファウルラインから約 0.5m）とスパット（約 2m）
    g.fillStyle = '#5a2e0e';
    [5, 10, 15, 20, 25, 30, 35].forEach(b => { g.beginPath(); g.ellipse((b - .5) * bw, zy(2), 4, 3, 0, 0, 7); g.fill(); });
    [5, 10, 15, 20, 25, 30, 35].forEach((b, i) => {
      const d = 4.6 + Math.abs(i - 3) * .3, y = zy(d), x = (b - .5) * bw;
      g.beginPath(); g.moveTo(x, y - 34); g.lineTo(x - 8, y + 8); g.lineTo(x + 8, y + 8); g.closePath(); g.fill();
    });
    // ピンの位置の印
    g.fillStyle = 'rgba(90,45,15,.55)';
    PIN_XZ.forEach(([x, z]) => { g.beginPath(); g.ellipse((x / LANE_W + .5) * w, zy(-z), 7, 7 * 512 / 4096 * (len / LANE_W) * .9, 0, 0, 7); g.fill(); });
    g.fillStyle = '#3b1d08'; g.fillRect(0, h - 10, w, 10);   // ファウルライン
  });
}
// ピンの奥の幕。3つのレーンにまたがる1枚（えんじ色の地に青海波、「時雨の百人一首」「かるたボウリング」）
const NEXT_X = LANE_W + GUT_W * 2 + .64;                 // 隣のレーンの中心までの距離
const MASK_W = NEXT_X * 2 + 2.6, MASK_H = 1.1;
function maskTexture() {
  return canvasTex(2400, Math.round(2400 * MASK_H / MASK_W), (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#6a0c1f'); gr.addColorStop(1, '#a51d38'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(240,190,110,.17)'; g.lineWidth = 2;
    for (let y = 0, r = 0; y < h + 40; y += 20, r++) for (let x = (r % 2) * 32; x < w + 64; x += 64) for (let k = 1; k <= 3; k++) { g.beginPath(); g.arc(x, y, k * 10, Math.PI, 0); g.stroke(); }
    g.strokeStyle = '#d9b04e'; g.lineWidth = 7; g.strokeRect(16, 16, w - 32, h - 32);
    g.lineWidth = 2; g.strokeRect(30, 30, w - 60, h - 60);
    g.fillStyle = '#f0cf72'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(60,0,10,.7)'; g.shadowBlur = 22;
    g.font = '700 150px "Noto Serif JP", serif'; g.fillText(EN ? 'HYAKUNIN ISSHU' : '時雨の百人一首', w / 2, h * .42);
    g.shadowBlur = 0; g.font = '700 64px "Noto Serif JP", serif'; g.fillStyle = '#fbe7c0'; g.fillText(EN ? 'K A R U T A   B O W L I N G' : 'か る た ボ ウ リ ン グ', w / 2, h * .79);
  });
}
// ボールの模様（深い紅に金のうず。指の穴3つ）
function ballTexture() {
  return canvasTex(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#8e0f2a'); gr.addColorStop(.5, '#b5173a'); gr.addColorStop(1, '#7a0b22'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = i % 4 ? `rgba(230,80,110,${.18 + Math.random() * .2})` : `rgba(240,200,110,${.25 + Math.random() * .25})`;
      g.lineWidth = 4 + Math.random() * 14; g.beginPath();
      let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y);
      for (let k = 0; k < 4; k++) { const x2 = x + (Math.random() - .5) * 500, y2 = y + (Math.random() - .5) * 200; g.quadraticCurveTo(x + (Math.random() - .5) * 300, y + (Math.random() - .5) * 200, x2, y2); x = x2; y = y2; }
      g.stroke();
    }
    g.fillStyle = '#1e0208';
    [[w * .25, h * .3, 22], [w * .31, h * .3, 22], [w * .28, h * .44, 26]].forEach(([x, y, r]) => { g.beginPath(); g.ellipse(x, y, r, r * 1.5, 0, 0, 7); g.fill(); });
  });
}
// ピンの形（回転体）。赤い2本の線は頂点の色で付ける
function pinGeometry() {
  const P = [[0, 0], [.026, 0], [.04, .012], [.054, .06], [.06, .115], [.056, .16], [.043, .205], [.027, .245], [.021, .268], [.024, .29], [.03, .322], [.028, .352], [.018, .374], [0, .38]].map(([r, y]) => new THREE.Vector2(r, y));
  const curve = new THREE.SplineCurve(P), pts = curve.getPoints(48);
  pts[0].set(0, 0); pts[pts.length - 1].set(0, PIN_H);
  const geo = new THREE.LatheGeometry(pts, 28), pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), red = (y > .243 && y < .256) || (y > .262 && y < .275);
    col.set(red ? [.75, .02, .08] : [.97, .96, .94], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  return geo;
}
// 溝（ガター）：半円の樋
function gutterGeometry(len) {
  const s = new THREE.Shape(), r = GUT_W / 2;
  s.absarc(0, 0, r + .012, Math.PI, 0, false); s.lineTo(r, 0); s.absarc(0, 0, r, 0, Math.PI, true); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: 18 });
  g.rotateY(Math.PI); return g;   // 押し出しを -z へ（半円は下向きのまま。床より下にくぼむ）
}

function initGL() {
  const canvas = $('kb-canvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0e1c); scene.fog = new THREE.Fog(0x0b0e1c, 16, 44);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
  camera = new THREE.PerspectiveCamera(30, 1, .05, 60);

  scene.add(new THREE.HemisphereLight(0xfff1dc, 0x1a1c2c, .55));
  const key = new THREE.DirectionalLight(0xfff3e0, .5); key.position.set(-2, 5, 3); scene.add(key);
  deckLight = new THREE.SpotLight(0xfff4dd, 60, 7, .55, .55, 1.6);
  deckLight.position.set(0, 3.2, -L + 1.2); deckLight.target.position.set(0, 0, -L - .45);
  deckLight.castShadow = true; deckLight.shadow.mapSize.set(1024, 1024); deckLight.shadow.bias = -.0004; deckLight.shadow.camera.near = 1; deckLight.shadow.camera.far = 6;
  scene.add(deckLight, deckLight.target);
  const nearLight = new THREE.SpotLight(0xffe6c8, 18, 6, .7, .6, 1.5); nearLight.position.set(0, 2.6, 1.6); nearLight.target.position.set(0, 0, -1.5); scene.add(nearLight, nearLight.target);

  const aniso = renderer.capabilities.getMaxAnisotropy();
  const laneLen = L + 1.4, laneTex = laneTexture(); laneTex.anisotropy = aniso;
  const laneMat = new THREE.MeshStandardMaterial({ map: laneTex, roughness: .22, metalness: 0, envMapIntensity: .85 });
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W, laneLen), laneMat);
  lane.rotation.x = -Math.PI / 2; lane.position.z = -laneLen / 2; lane.receiveShadow = true; scene.add(lane);
  // 手前の助走路
  const appTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#6b4222'; g.fillRect(0, 0, w, h); for (let i = 0; i < 16; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .12})`; g.fillRect(i * 16, 0, 15, h); } });
  appTex.wrapS = appTex.wrapT = THREE.RepeatWrapping; appTex.repeat.set(6, 2);
  const approach = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), new THREE.MeshStandardMaterial({ map: appTex, roughness: .5 }));
  approach.rotation.x = -Math.PI / 2; approach.position.set(0, -.002, 2.5); scene.add(approach);
  // 溝と、レーンを仕切る台（上に金色の光の線）
  const gutMat = new THREE.MeshStandardMaterial({ color: 0x3b3f52, roughness: .35, metalness: .6 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x1b1e2e, roughness: .6 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffb54a });
  const ggeo = gutterGeometry(laneLen);
  [-1, 1].forEach(sd => {
    const gm = new THREE.Mesh(ggeo, gutMat); gm.position.set(sd * (LANE_W / 2 + GUT_W / 2), 0, 0); gm.receiveShadow = true; scene.add(gm);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(.32, .12, laneLen + 2.4), capMat); cap.position.set(sd * (LANE_W / 2 + GUT_W + .16), .03, -laneLen / 2 + 1.2); scene.add(cap);
    const line = new THREE.Mesh(new THREE.BoxGeometry(.015, .006, laneLen + 2.4), glowMat); line.position.set(sd * (LANE_W / 2 + GUT_W + .03), .093, -laneLen / 2 + 1.2); scene.add(line);
    // ピンの台の横の板（はね返り）
    const kick = new THREE.Mesh(new THREE.BoxGeometry(.04, .5, 1.6), capMat); kick.position.set(sd * (LANE_W / 2 + GUT_W + .02), .25, -L - .5); scene.add(kick);
  });
  // 奥：ピット（暗い）と、上の幕
  const pit = new THREE.Mesh(new THREE.BoxGeometry(LANE_W + GUT_W * 2 + .1, .6, .9), new THREE.MeshStandardMaterial({ color: 0x050608 }));
  pit.position.set(0, -.32, DECK_END - .45); scene.add(pit);
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W + GUT_W * 2 + .2, .7), new THREE.MeshStandardMaterial({ color: 0x07080d, roughness: 1 }));
  curtain.position.set(0, .3, DECK_END - .8); scene.add(curtain);
  const mask = new THREE.Mesh(new THREE.PlaneGeometry(MASK_W, MASK_H), new THREE.MeshBasicMaterial({ map: maskTexture(), fog: false }));
  mask.position.set(0, 1.1, DECK_END - .6); scene.add(mask);
  if (document.fonts) document.fonts.load('700 150px "Noto Serif JP"').then(() => { mask.material.map = maskTexture(); mask.material.needsUpdate = true; }).catch(() => {});
  // 隣のレーン（奥行きと、ボウリング場らしさのため。ピンは立ったまま）
  const pinGeo = pinGeometry(), pinMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .28, clearcoat: 1, clearcoatRoughness: .08 });
  const inst = new THREE.InstancedMesh(pinGeo, pinMat, 20), m4 = new THREE.Matrix4();
  [-1, 1].forEach((sd, k) => {
    const ox = sd * NEXT_X;
    const nl = new THREE.Mesh(lane.geometry, laneMat); nl.rotation.x = -Math.PI / 2; nl.position.set(ox, 0, -laneLen / 2); scene.add(nl);
    [-1, 1].forEach(s2 => { const gm = new THREE.Mesh(ggeo, gutMat); gm.position.set(ox + s2 * (LANE_W / 2 + GUT_W / 2), 0, 0); scene.add(gm); });
    PIN_XZ.forEach(([x, z], i) => { m4.makeTranslation(ox + x, 0, z); inst.setMatrixAt(k * 10 + i, m4); });
  });
  scene.add(inst);

  // ピン10本
  pins = PIN_XZ.map(([x, z], i) => {
    const m = new THREE.Mesh(pinGeo, pinMat); m.castShadow = true; m.receiveShadow = true;
    const g = new THREE.Group(); g.add(m); scene.add(g);
    return { i, g, home: new THREE.Vector3(x, 0, z), st: null };
  });
  // ボール・影・光の輪（正解でたまる力）
  ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 48, 32), new THREE.MeshPhysicalMaterial({ map: ballTexture(), roughness: .2, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.2, emissive: 0xff5a2a, emissiveIntensity: 0 }));
  ball.castShadow = true; scene.add(ball);
  const sh = canvasTex(128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(BALL_R * 3.2, BALL_R * 3.2), new THREE.MeshBasicMaterial({ map: sh, transparent: true, depthWrite: false }));
  ballShadow.rotation.x = -Math.PI / 2; scene.add(ballShadow);
  const gl = canvasTex(256, 256, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, w * .18, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,214,90,0)'); r.addColorStop(.35, 'rgba(255,200,60,.9)'); r.addColorStop(1, 'rgba(255,150,20,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  ballGlow = new THREE.Mesh(new THREE.PlaneGeometry(BALL_R * 7, BALL_R * 7), new THREE.MeshBasicMaterial({ map: gl, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  ballGlow.rotation.x = -Math.PI / 2; scene.add(ballGlow);
  // 勢いの光の尾（ボールの後ろ。速いほど長い）と、正解で勢いがついたときに広がる輪
  const tr = canvasTex(64, 256, (g, w, h) => { const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, 'rgba(255,210,80,.95)'); r.addColorStop(1, 'rgba(255,120,20,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); const c = g.createLinearGradient(0, 0, w, 0); c.addColorStop(0, 'rgba(0,0,0,1)'); c.addColorStop(.5, 'rgba(0,0,0,0)'); c.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = c; g.fillRect(0, 0, w, h); });
  trail = new THREE.Mesh(new THREE.PlaneGeometry(BALL_R * 1.8, 1), new THREE.MeshBasicMaterial({ map: tr, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  trail.rotation.x = -Math.PI / 2; scene.add(trail);
  burst = new THREE.Mesh(new THREE.RingGeometry(BALL_R * 1.1, BALL_R * 1.5, 48), new THREE.MeshBasicMaterial({ color: 0xffd34a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, side: THREE.DoubleSide }));
  burst.rotation.x = -Math.PI / 2; scene.add(burst);
  // ピンに当たったときの衝撃の輪と、火花
  impact = new THREE.Mesh(new THREE.RingGeometry(.3, .42, 64), new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, side: THREE.DoubleSide }));
  impact.rotation.x = -Math.PI / 2; scene.add(impact);
  const dot = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.3, 'rgba(255,255,255,.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARK_N * 3), 3));
  sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SPARK_N * 3), 3));
  sparkPts = new THREE.Points(sg, new THREE.PointsMaterial({ size: .07, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  sparkPts.frustumCulled = false; scene.add(sparkPts);
  // ピンを片づける板
  sweeper = new THREE.Mesh(new THREE.BoxGeometry(LANE_W + GUT_W * 2, .14, .04), new THREE.MeshStandardMaterial({ color: 0x2a2f45, metalness: .5, roughness: .4 }));
  sweeper.visible = false; scene.add(sweeper);
  resetBall(); rackNow();
}

/* ── ピン ── */
function rackNow() { pins.forEach(p => { p.st = null; p.g.visible = true; p.g.position.copy(p.home); p.g.quaternion.identity(); }); }
const Y = new THREE.Vector3(0, 1, 0), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), tmpAxis = new THREE.Vector3();
// 倒れる1本の動き（dt 秒）
function pinStep(p, dt) {
  const s = p.st;
  if (s.kind === 'wobble') {   // 倒れないで揺れるだけ
    s.t += dt; if (s.t < 0) return;
    const a = s.amp * Math.exp(-s.t * 5) * Math.sin(s.t * 26);
    qa.setFromAxisAngle(s.axis, a); p.g.quaternion.copy(qa); return;
  }
  s.t += dt; if (s.t < 0) return;
  if (!s.hit) { s.hit = true; if (s.loud) sndPin(); spawnSparks(s.pos.x, .2, s.pos.z, 8, .7); }   // ピンに当たった火花
  // 傾き（重さで倒れる）
  if (s.rest != null) s.tilt += (s.rest - s.tilt) * Math.min(1, dt * 14);   // 宙から落ちたあと：近いほうの横倒しの向きへ、なめらかに寝かせる
  else {
    s.w += (14 * Math.sin(Math.max(s.tilt, .05)) - s.w * .6) * dt;
    s.tilt += s.w * dt;
    const lim = Math.PI / 2;
    if (s.tilt > lim && !s.air) { s.tilt = lim; if (s.w > 1.5) { s.w = -s.w * .28; if (!s.landed) { s.landed = true; sndPin(); } } else s.w = 0; }
    if (s.air) { s.tilt += s.spinT * dt; }
  }
  // 位置
  s.pos.x += s.v.x * dt; s.pos.z += s.v.z * dt;
  s.vy -= 9.8 * dt; s.pos.y += s.vy * dt;
  const lift = Math.sin(Math.min(s.tilt, Math.PI / 2)) * .055;
  const overPit = s.pos.z < DECK_END || Math.abs(s.pos.x) > LANE_W / 2 + .02;
  const floor = overPit ? -2 : lift;
  if (s.pos.y < floor) {
    s.pos.y = floor;
    if (s.vy < -1) { s.vy = -s.vy * .42; if (s.air) { s.air = false; const t = ((s.tilt % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); s.tilt = t; s.rest = t < Math.PI ? Math.PI / 2 : Math.PI * 1.5; sndPin(); spawnSparks(s.pos.x, .02, s.pos.z, 5, .5); } } else s.vy = 0;
  }
  if (overPit && Math.abs(s.pos.x) > LANE_W / 2 + .02 && s.pos.z > DECK_END) s.pos.y = Math.max(s.pos.y, -GUT_D);   // 溝に落ちたら溝の底で止まる
  const grounded = s.pos.y <= floor + .001 && !s.air;
  const fr = grounded ? 2.2 : .2;
  s.v.multiplyScalar(Math.max(0, 1 - fr * dt));
  // はね返り（横の板）
  const wall = LANE_W / 2 + GUT_W;
  if (Math.abs(s.pos.x) > wall) { s.pos.x = Math.sign(s.pos.x) * wall; s.v.x = -s.v.x * .45; sndPin(); }
  s.yaw += s.yawV * dt; s.yawV *= Math.max(0, 1 - 1.6 * dt);
  // 向き：倒れる向きの軸で傾け、そのあと縦の軸で回す
  tmpAxis.set(s.dir.z, 0, -s.dir.x).normalize();   // 倒れる向き dir に直角な水平の軸
  qa.setFromAxisAngle(tmpAxis, s.tilt); qb.setFromAxisAngle(Y, s.yaw);
  p.g.quaternion.copy(qb).multiply(qa);
  p.g.position.copy(s.pos);
  if (s.pos.y < -.5) p.g.visible = false;
}

/* ── ボール ── */
function resetBall() {
  ball.position.set(0, BALL_R, .35); ball.rotation.set(0, 0, 0); ball.visible = true; ball.scale.setScalar(1);
  ballShadow.position.set(0, .003, .35); ballShadow.visible = true;
  ballGlow.position.set(0, .004, .35);
  if (trail) { trail.material.opacity = 0; burst.material.opacity = 0; }
  const sp = $('kb-speed'); if (sp) sp.textContent = '';
}
let charge = 0, chargeShown = 0;   // 正解でたまる力（0〜3）
function setCharge(n) { charge = n; }

/* ── 投球。ボールは、3問に答えている間（1問の時間×3）ゆっくり転がり、答えるたびに向きが変わる（間違えるほど溝へ寄る）。
   3問目が終わると速くなって、ピンへ向かう（finishRoll。倒れるピンの数に合わせて、最後に向きを決める） ── */
let roll = null;   // 転がっている間の状態。phase：'slow'（問題の間）・'fast'（ピンへ）
const Z0 = .35, Z_SLOW = -L + 3.6;   // 問題の間に進むのは、ここまで（ピンの手前）
// 問題の間の速さ（m/秒）。はじめ V0、正解するたびに BOOST 速く、間違えると DROP 遅く。1問の時間で変える（3秒なら少しゆっくり）
const V0 = 1.6, BOOST = .75, DROP = .25;
function startRoll(total) {
  const sx = Math.random() < .5 ? -1 : 1, k = 6 / total;
  roll = { phase: 'slow', t0: pnow(), total, k, sx, aimX: sx * .065, inGutter: false, snd: sndRoll(), t: 0, hitAt: null, after: 0, slow: 0, v: V0 * k, vt: V0 * k };
  ball.position.x = -sx * .16; cam.zoom = 1;   // 少し反対側から曲がってくる（フック）
}
// 答えたとき：正解は勢いがつく（速くなる・光の輪・音・画面が少し広がる）、間違いは少し遅くなる
function boostRoll(ok, correct) {
  const r = roll; if (!r || r.phase !== 'slow') return;
  if (ok) {
    r.vt += BOOST * r.k; r.burst = 0; cam.kick = .1 + correct * .03; sndWhoosh(correct);
    const el = $('kb-speed'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  } else r.vt = Math.max(.9 * r.k, r.vt - DROP * r.k);
}
function aimRoll(wrong) {
  if (!roll || roll.phase !== 'slow') return;
  roll.aimX = wrong >= C.PER_FRAME ? roll.sx * (LANE_W / 2 + GUT_W / 2) : roll.sx * [.065, .2, .34][wrong];
}
function finishRoll(nPins, speed) {
  return new Promise(resolve => {
    const r = roll; if (!r) { resolve(); return; }
    const gutter = nPins <= 0, plan = PLAN[Math.min(10, Math.max(1, nPins))], flip = r.sx < 0;
    r.fall = gutter ? [] : plan.pins.map(n => flip ? MIRROR[n - 1] : n - 1);
    r.endX = gutter ? r.sx * (LANE_W / 2 + GUT_W / 2) : r.sx * plan.x + (Math.random() - .5) * .02;
    r.gutter = gutter; r.nPins = nPins; r.phase = 'fast'; r.fx0 = ball.position.x; r.fz0 = ball.position.z; r.s = 0;
    r.v = gutter ? 5.5 : 6.6 + (nPins === 10 ? .9 : 0) + (speed === 0 ? .4 : 0);
    r.done = resolve;
  });
}
function rollStep(dt, now) {
  const r = roll; r.t += dt;
  const ox = ball.position.x, oz = ball.position.z, edge = LANE_W / 2 - BALL_R * .4;
  let x = ox, z = oz, y = BALL_R;
  if (r.phase === 'slow') {
    dt = Math.min(.25, (now - (r.last || now)) / 1000); r.last = now;   // 問題の間は実際の時間で進める（重い端末でも、問題の時間とずれないように）
    r.v += (r.vt - r.v) * Math.min(1, dt * 5);
    const room = z - Z_SLOW, v = Math.min(r.v, room / .8 + .15);   // ピンの手前まで来たら、ゆるめる（問題が終わる前にピンに届かないように）
    z = Math.max(Z_SLOW, z - v * dt);
    x += (r.aimX - x) * Math.min(1, dt * 1.3);
  } else {
    r.s += r.v * dt; z = r.fz0 - r.s;
    if (!r.hitAt) {
      const p = Math.min(1, r.s / (r.fz0 + L));
      const e = r.gutter ? (q => q * q * (3 - 2 * q))(Math.min(1, p / .4)) : p * p * (1.6 - .6 * p);   // 奥で曲がる
      x = r.fx0 + (r.endX - r.fx0) * e;
    } else x += r.vx * dt;
  }
  if (Math.abs(x) > edge) { if (!r.inGutter) { r.inGutter = true; r.snd.gutter(); } y = BALL_R - GUT_D * Math.min(1, (Math.abs(x) - edge) / .1); }
  const dx = x - ox, ds = Math.hypot(dx, z - oz);
  ball.position.set(x, y, z);
  if (ds > 1e-5) ball.rotateOnWorldAxis(tmpAxis.set(-1, 0, -dx / ds * .3).normalize(), ds / BALL_R);
  ballShadow.position.set(x, (r.inGutter ? -GUT_D : 0) + .003, z); ballGlow.position.set(x, ballShadow.position.y + .001, z);
  // 光の尾と輪
  const sp = r.phase === 'slow' ? r.v : r.hitAt ? 0 : r.v;
  const len = Math.max(.01, (sp - 1.2) * .35 + chargeShown * .25);
  trail.scale.y = len; trail.position.set(x, ballShadow.position.y + .002, z + len / 2 + BALL_R * .3);
  trail.material.opacity = r.hitAt ? 0 : Math.min(.9, (sp - 1) * .18 + chargeShown * .15);
  if (r.burst != null) {
    r.burst += dt; const u = r.burst / .55;
    burst.position.set(x, BALL_R * .9, z); burst.scale.setScalar(1 + u * 5); burst.material.opacity = Math.max(0, 1 - u);
    if (u >= 1) { r.burst = null; burst.material.opacity = 0; }
  }
  r.snd.speed(sp);
  $('kb-speed').textContent = r.hitAt ? '' : T.speed(Math.round(sp * 7.2));
  if (r.phase !== 'fast') return;
  // ピンに当たる
  if (!r.gutter && !r.hitAt && r.fall.length) {
    const front = Math.max(...r.fall.map(i => PIN_XZ[i][1]));
    if (z <= front + BALL_R + PIN_R) hitPins(r, x, z);
  }
  if (r.hitAt) { r.after += dt; r.v = Math.max(2.2, r.v - 3.5 * dt); }
  if (z < DECK_END) { ball.position.y = Math.max(-.6, BALL_R - (DECK_END - z) * 1.6); ballShadow.visible = false; }   // ピットに落ちる
  // 終わり：ピンが落ち着いたら
  const settled = r.hitAt ? r.after > (r.nPins >= 10 ? 1.9 : 1.5) : z < DECK_END - .6;
  if (settled) { r.snd.stop(); const done = r.done; roll = null; ball.visible = ball.position.y > -.5; done(); }
}
function hitPins(r, bx, bz) {
  r.hitAt = r.t; r.vx = r.sx * .12;
  const strike = r.nPins >= 10, power = strike ? 1.25 : .75 + r.nPins * .05;
  sndCrash(strike ? 1 : Math.min(.85, .3 + r.nPins / 10), r.nPins);
  if (strike) { r.slow = REDUCED ? 0 : .7; cam.shake = .8; flash(.8); cam.zoom = .82; }
  else { cam.shake = .25 + r.nPins * .035; cam.zoom = .93; if (r.nPins >= 6) flash(.35); }
  // 当たったところから火花と衝撃の輪
  spawnSparks(bx, .12, bz - .05, strike ? 90 : 20 + r.nPins * 5, strike ? 1.5 : .9);
  impactAt = { t: 0, x: bx, z: bz - .2, big: strike ? 1.6 : .8 + r.nPins * .06 };
  const fallSet = new Set(r.fall);
  r.fall.forEach(i => {
    const [px, pz] = PIN_XZ[i];
    const dx = px - bx, dz = pz - bz, d = Math.hypot(dx, dz);
    const delay = Math.max(0, (-dz) / 5.5 + Math.abs(dx) * .12 + Math.random() * .04 - .02);
    let dir = new THREE.Vector3(dx * (strike ? 1.4 : 1.1) + (Math.random() - .5) * .3, 0, Math.min(-.25, dz) - .3).normalize();
    const sp = (2 + Math.random() * 1.8) * power * (d < .2 ? 1.4 : 1);
    const air = Math.random() < (strike ? .8 : .3 + r.nPins * .03);   // 宙に舞うピン
    pins[i].st = {
      kind: 'fall', t: -delay, hit: false, loud: Math.random() < .7, tilt: .02, w: (6 + Math.random() * 8) * (strike ? 1.5 : 1.15), dir,
      pos: pins[i].home.clone(), v: dir.clone().multiplyScalar(sp), vy: air ? (strike ? 1.8 + Math.random() * 2.4 : 1 + Math.random() * 1.4) : 0, air, spinT: air ? (Math.random() * 10 + 6) : 0,
      yaw: 0, yawV: (Math.random() - .5) * (strike ? 34 : 18), landed: false,
    };
  });
  // 倒れなかったピンは、近くのピンが倒れると揺れる
  pins.forEach((p, i) => {
    if (fallSet.has(i)) return;
    const near = r.fall.map(j => [j, Math.hypot(PIN_XZ[j][0] - PIN_XZ[i][0], PIN_XZ[j][1] - PIN_XZ[i][1])]).filter(([, d]) => d < .36);
    if (!near.length) return;
    const [j] = near[0], a = new THREE.Vector3(PIN_XZ[i][1] - PIN_XZ[j][1], 0, -(PIN_XZ[i][0] - PIN_XZ[j][0])).normalize();
    p.st = { kind: 'wobble', t: -(.12 + Math.random() * .12), amp: .1 + Math.random() * .07, axis: a };
  });
}
function flash(op = .75) {
  const f = $('kb-flash'); if (REDUCED) return;
  f.style.transition = 'none'; f.style.opacity = String(op);
  requestAnimationFrame(() => { f.style.transition = 'opacity .5s'; f.style.opacity = '0'; });
}

/* ── 火花（金・白・橙の小さな光の粒）と衝撃の輪 ── */
const SPARK_N = 400, SPARK_COL = [[1, .85, .35], [1, 1, .9], [1, .55, .15]];
let sparks = [], impactAt = null;
function spawnSparks(x, y, z, n, pow) {
  if (REDUCED) n = Math.ceil(n / 4);
  for (let i = 0; i < n && sparks.length < SPARK_N; i++) {
    const a = Math.random() * Math.PI * 2, up = Math.random();
    const sp = (1.5 + Math.random() * 3) * pow;
    sparks.push({ x, y, z, vx: Math.cos(a) * sp * (1 - up * .5), vy: (.6 + up * 1.6) * sp * .8, vz: Math.sin(a) * sp * .7 - sp * .25, life: .45 + Math.random() * .6, t: 0, c: SPARK_COL[i % 3] });
  }
}
function sparkStep(dt) {
  const pos = sparkPts.geometry.attributes.position, col = sparkPts.geometry.attributes.color;
  sparks = sparks.filter(p => (p.t += dt) < p.life);
  sparks.forEach((p, i) => {
    p.vy -= 7 * dt; p.vx *= 1 - 1.5 * dt; p.vz *= 1 - 1.5 * dt;
    p.x += p.vx * dt; p.y = Math.max(0, p.y + p.vy * dt); p.z += p.vz * dt;
    const f = 1 - p.t / p.life;
    pos.setXYZ(i, p.x, p.y, p.z); col.setXYZ(i, p.c[0] * f, p.c[1] * f, p.c[2] * f);
  });
  sparkPts.geometry.setDrawRange(0, sparks.length);
  pos.needsUpdate = true; col.needsUpdate = true;
  if (impactAt) {
    impactAt.t += dt; const u = impactAt.t / .6;
    impact.position.set(impactAt.x, .01, impactAt.z); impact.scale.setScalar(.3 + u * 4 * impactAt.big); impact.material.opacity = Math.max(0, 1 - u) * .9;
    if (u >= 1) { impactAt = null; impact.material.opacity = 0; }
  }
}

/* ── ピンを片づけて、新しく並べる ── */
let sweep = null;
function sweepAndRack() {
  return new Promise(resolve => {
    sweeper.visible = true; sweeper.position.set(0, .9, -L + .35);
    sweep = { t: 0, done: resolve, racked: false };
  });
}
function sweepStep(dt) {
  const s = sweep; s.t += dt;
  const t = s.t;
  if (t < .25) sweeper.position.y = .9 - (.9 - .07) * (t / .25);
  else if (t < .75) {
    sweeper.position.z = -L + .35 - (t - .25) / .5 * 1.6;
    pins.forEach(p => {   // 板より奥へ押す
      if (!p.g.visible) return;
      const z = p.g.position.z; if (z > sweeper.position.z - .07) p.g.position.z = sweeper.position.z - .07;
      if (p.g.position.z < DECK_END) { p.g.position.y -= dt * 3; if (p.g.position.y < -.5) p.g.visible = false; }
    });
  } else if (t < 1.0) sweeper.position.y = .07 + (t - .75) / .25 * .9;
  else if (!s.racked) {
    s.racked = true; sweeper.visible = false; rackNow();
    pins.forEach(p => { p.drop = { t: -p.i * .025 }; p.g.position.y = .6; });
  }
  if (s.racked) {
    let all = true;
    pins.forEach(p => {
      if (!p.drop) return; p.drop.t += dt; const u = Math.max(0, p.drop.t) / .35;
      if (u < 1) { all = false; p.g.position.y = .6 * (1 - u * u); } else { p.g.position.y = 0; p.drop = null; }
    });
    if (all) { const d = s.done; sweep = null; d(); }
  }
}

/* ── カメラと画面の大きさ ── */
function layout() {
  const sec = $('game-section'), w = sec.clientWidth || window.innerWidth, h = sec.clientHeight || window.innerHeight;
  const quiz = $('kb-quiz'), top = $('kb-top').offsetHeight + 6;
  const side = w / h > 1.12 && w >= 520, row = side && h < 560;   // row：横長で背の低い画面（スマホの横向き）は、問題の札と選択肢を横に並べる
  quiz.classList.toggle('side', side); quiz.classList.toggle('row', row);
  sec.style.setProperty('--kb-top', `${top}px`);
  // 問題の札は右・答えの札3枚は左に、横1列（ほかの3Dゲームと同じ並び）。4枚が入るいちばん大きな札にする
  const K = 3, gap = side ? (row ? 4 : 8) : 3, EX = quizAsk.h + (row ? 106 : 150); let pw = w, ph = h - top - 16;   // EX：札のほか（見出し・時間の棒・下の文）の高さ
  if (side) { pw = Math.round(row ? Math.min(680, Math.max(380, w * .62)) : Math.min(720, Math.max(400, w * .54))); sec.style.setProperty('--pw', `${pw}px`); }
  const innerW = pw - (side ? 26 : 10) - K * gap - 4;
  const qh = Math.floor(Math.max(80, Math.min(innerW / (quizAsk.card * .7 + K * 312 / 438), side ? ph - EX : h * .56 - EX, quizAsk.cap(260)))), cw = Math.floor(qh * 312 / 438);
  if (!row) ph = Math.round(Math.min(qh + EX + (side ? 24 : 0), h - top - (side ? 16 : 90)));
  sec.style.setProperty('--gap', `${gap}px`); sec.style.setProperty('--ph', `${ph}px`);
  sec.style.setProperty('--cw', `${cw}px`); sec.style.setProperty('--qh', `${qh}px`);
  if (window.FudaFace) { window.FudaFace.fit($('kb-choices')); window.FudaFace.fit($('kb-question')); }
  const H = h + gv.ext();   // iPhone：ホームバーの下まで広げたキャンバスの高さ
  view.w = w; view.h = H;
  view.side = side; view.full = { x: 0, y: top, w, h: h - top }; view.quiz = side ? { x: 0, y: top, w: w - pw - 16, h: h - top } : { x: 0, y: top, w, h: Math.max(80, h - top - ph) };
  if (!view.cur) view.cur = { ...view.quiz };
  if (renderer) { renderer.setSize(w, H, false); }
}
function applyView() {
  const want = $('kb-quiz').classList.contains('away') || !$('kb-result').classList.contains('hidden') ? view.full : view.quiz;
  const k = .12, c = view.cur;
  ['x', 'y', 'w', 'h'].forEach(key => { c[key] += (want[key] - c[key]) * k; });
  const { w, h } = view, ar = c.w / c.h;
  const fovRect = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(ar >= 1.2 ? 15 : 17)) / Math.min(1, ar / 1.2)) * cam.zoom * (1 + (cam.kick || 0));   // kick：勢いがついた瞬間に少し広がる
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(fovRect / 2) * h / c.h));
  camera.aspect = w / h;
  camera.setViewOffset(w, h, w / 2 - (c.x + c.w / 2), h / 2 - (c.y + c.h / 2), w, h);
  camera.updateProjectionMatrix();
}

/* ── 毎フレーム ── */
let last = 0, running = false, camHold = false;   // camHold：投げたあと、結果を出している間はピンの前にいる
function frame() {
  const now = pnow();
  if (!running) return;
  requestAnimationFrame(frame);
  const real = Math.min(.05, (now - (last || now)) / 1000); last = now;
  let dt = real;
  if (roll && roll.slow > 0) { roll.slow -= real; dt = real * .35; }
  if (roll) rollStep(dt, now);
  pins.forEach(p => { if (p.st) pinStep(p, dt); });
  if (sweep) sweepStep(real);
  sparkStep(dt);
  // 力の光（正解の数）
  chargeShown += (charge - chargeShown) * Math.min(1, real * 8);
  const pulse = .75 + .25 * Math.sin(now / 160);
  ballGlow.material.opacity = Math.min(1, chargeShown / 3) * (roll ? .6 : pulse);
  ballGlow.scale.setScalar(.6 + chargeShown * .22);
  ball.material.emissiveIntensity = chargeShown * .12 * (roll ? 1 : pulse);
  if (!roll && !sweep) ball.rotation.y += real * chargeShown * .8;   // 力がたまると回る
  // カメラ：構え → ボールを追う → ピンの前で止まる
  // 縦長の画面では、カメラを高くして上から見る（上に空いた暗いところを減らす）
  const ar = view.cur ? view.cur.w / view.cur.h : 1.5, up = ar < 1 ? (1 - ar) * .9 : 0;
  if (roll && roll.phase === 'slow') {   // 問題の間：低く、すぐ後ろから追う（レーンが流れて、速く見える）
    const bz = ball.position.z;
    cam.tPos.set(ball.position.x * .4, .36 + up * .7, bz + 1.45);
    cam.tLook.set(ball.position.x * .3, .08, bz - 5);
  } else if (roll && !roll.hitAt) {
    const bz = ball.position.z;
    cam.tPos.set(ball.position.x * .35, .5 + up, Math.max(bz + 2.1, -L + 2.25));
    cam.tLook.set(ball.position.x * .25, .1, Math.min(bz - 2.5, -L - .35));
  } else if (roll || camHold) { cam.tPos.set(0, .52 + up, -L + 2.25); cam.tLook.set(0, .1, -L - .4); }   // ピンの前で止まって、結果を見せる
  else { cam.tPos.set(0, .62, 2.3); cam.tLook.set(0, .1, -L - .4); }
  const k = 1 - Math.exp(-real * (roll ? 9 : 3.2));
  cam.kick = Math.max(0, (cam.kick || 0) - real * .35);
  cam.pos.lerp(cam.tPos, k); cam.look.lerp(cam.tLook, k);
  camera.position.copy(cam.pos);
  if (cam.shake > 0) { cam.shake -= real; const a = Math.max(0, cam.shake) * .04; camera.position.x += (Math.random() - .5) * a; camera.position.y += (Math.random() - .5) * a; }
  camera.lookAt(cam.look);
  if (!roll) cam.zoom += (1 - cam.zoom) * Math.min(1, real * 2);
  applyView();
  renderer.render(scene, camera);
  tickTimer(now);
  fxStep(real);
}

/* ── 紙吹雪（ストライク） ── */
let fx = [], fxCtx = null;
function confetti(n) {
  if (REDUCED) return;
  const c = fxCanvas();
  const w = c.clientWidth, h = c.clientHeight;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - .5) * 2.2, s = 6 + Math.random() * 9;
    fx.push({ x: w / 2 + (Math.random() - .5) * w * .3, y: h * .55, vx: Math.cos(a) * s * 60, vy: Math.sin(a) * s * 60, r: Math.random() * 6, vr: (Math.random() - .5) * 12, t: 0,
      sz: 6 + Math.random() * 8, kind: Math.random() < .45 ? 'petal' : 'gold', c: ['#ffd84a', '#ffb000', '#fff3b0', '#f7a8c4', '#ff7aa2'][Math.floor(Math.random() * 5)] });
  }
}
// クラッカー（ストライク）：左右の下の角から、紙テープと紙吹雪を画面の真ん中の上へ向けて飛ばす。1秒ほどでパッと消える（life 秒）
const CRACK_COL = ['#ffd84a', '#ff4d6d', '#4dc9ff', '#7dff7a', '#c77dff', '#ff9f1c', '#ffffff', '#ff7aa2'];
function crackers() {
  if (REDUCED) return;
  const c = fxCanvas(), w = c.clientWidth, h = c.clientHeight, k = Math.max(.75, Math.min(1.5, Math.hypot(w, h) / 1100));
  [[0, -1], [w, 1]].forEach(([x0, side], n) => {
    const base = Math.atan2(-h * .78, -side * w * .5);   // 角から画面の真ん中の上へ
    fx.push({ kind: 'pop', x: x0, y: h, t: -n * .12, r: 0, vr: 0, vx: 0, vy: 0, sz: Math.min(w, h) * .45, c: '#fff6c8' });
    for (let i = 0; i < 26; i++) {   // 紙テープ
      const a = base + (Math.random() - .5) * .75, sp = (900 + Math.random() * 700) * k;
      fx.push({ kind: 'ribbon', x: x0, y: h, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: -n * .12, r: 0, vr: 0, sz: 3 + Math.random() * 2.5,
        life: 1 + Math.random() * .35, len: (70 + Math.random() * 70) * k, hist: [], ph: Math.random() * 7, wf: 9 + Math.random() * 8, c: CRACK_COL[Math.floor(Math.random() * CRACK_COL.length)] });
    }
    for (let i = 0; i < 90; i++) {   // 紙吹雪
      const a = base + (Math.random() - .5) * 1.0, sp = (500 + Math.random() * 900) * k;
      fx.push({ x: x0, y: h, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: Math.random() * 6, vr: (Math.random() - .5) * 16, t: -n * .12, life: .95 + Math.random() * .4,
        sz: 6 + Math.random() * 8, kind: Math.random() < .4 ? 'petal' : 'gold', c: CRACK_COL[Math.floor(Math.random() * CRACK_COL.length)] });
    }
  });
}
function fxStep(dt) {
  if ((!fx.length && !fw.length) || !fxCtx) return;
  const c = $('kb-fx'), w = c.clientWidth, h = c.clientHeight; fxCtx.clearRect(0, 0, w, h);
  fwStep(dt);
  fx = fx.filter(p => p.t < (p.life || 3.2) && p.y < h + 40);
  fx.forEach(p => {
    if (p.t < 0) { p.t += dt; return; }   // 2つ目のクラッカーは少し遅れて
    if (p.kind === 'pop') {   // クラッカーの口の光
      p.t += dt; const u = p.t / .35; if (u >= 1) { p.t = 9; return; }
      const g = fxCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.sz * (.4 + u * .8));
      g.addColorStop(0, `rgba(255,250,220,${.95 * (1 - u)})`); g.addColorStop(.4, `rgba(255,210,90,${.6 * (1 - u)})`); g.addColorStop(1, 'rgba(255,180,60,0)');
      fxCtx.fillStyle = g; fxCtx.fillRect(0, 0, w, h); return;
    }
    if (p.kind === 'ribbon') {   // 紙テープ：くねくね揺れながら、ゆっくり落ちる
      p.t += dt; p.vy += 330 * dt; p.vx *= Math.max(0, 1 - 2.6 * dt); p.vy *= Math.max(0, 1 - 2 * dt); p.x += p.vx * dt; p.y += p.vy * dt;
      p.hist.unshift([p.x + Math.sin(p.t * p.wf + p.ph) * 9, p.y]);
      let d = 0;   // テープの長さ（px）で切る（コマ数が少ない端末でも長くなりすぎないように）
      for (let i = 1; i < p.hist.length; i++) { d += Math.hypot(p.hist[i][0] - p.hist[i - 1][0], p.hist[i][1] - p.hist[i - 1][1]); if (d > p.len) { p.hist.length = i + 1; break; } }
      if (p.hist.length > 40) p.hist.length = 40;
      if (p.hist.length < 2) return;
      fxCtx.save(); fxCtx.globalAlpha = Math.max(0, Math.min(1, ((p.life || 3.2) - p.t) / .25)); fxCtx.strokeStyle = p.c; fxCtx.lineWidth = p.sz; fxCtx.lineCap = 'round'; fxCtx.lineJoin = 'round';
      fxCtx.beginPath(); p.hist.forEach(([x, y], i) => i ? fxCtx.lineTo(x, y) : fxCtx.moveTo(x, y)); fxCtx.stroke(); fxCtx.restore(); return;
    }
    p.t += dt; p.vy += 520 * dt; p.vx *= 1 - .9 * dt; p.vy *= 1 - .6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
    fxCtx.save(); fxCtx.translate(p.x, p.y); fxCtx.rotate(p.r); fxCtx.globalAlpha = Math.max(0, p.life ? Math.min(1, (p.life - p.t) / .25) : Math.min(1, 3.2 - p.t));
    fxCtx.fillStyle = p.c;
    if (p.kind === 'petal') { fxCtx.scale(1, Math.abs(Math.cos(p.r * 1.7)) + .2); fxCtx.beginPath(); fxCtx.ellipse(0, 0, p.sz * .6, p.sz * .35, 0, 0, 7); fxCtx.fill(); }
    else { fxCtx.scale(Math.abs(Math.cos(p.r * 2)) + .15, 1); fxCtx.fillRect(-p.sz / 2, -p.sz / 4, p.sz, p.sz / 2); }
    fxCtx.restore();
  });
  if (!fx.length && !fw.length) { fxCtx.clearRect(0, 0, w, h); c.classList.remove('top'); }
}

/* ── 花火（正解率80%以上のとき）。kimariji-hanabi.html（js/kimariji-hanabi.js）のクリアの花火と同じ：
   画面のあちこちに8発（閃光・色の粒・白いきらめきの輪）、音は hanabi_renzoku と1発ごとの hanabi。結果の画面の上にも出す ── */
let fw = [], fwTimers = [];
const FW_PAL = [['#f0c040', '#ffe080', '#ffffff'], ['#ff6080', '#ff2840', '#ffc0c0'], ['#60aaff', '#3060ff', '#b0d0ff'],
  ['#50ff80', '#28b050', '#b0ffcc'], ['#ff80f0', '#ff28c0', '#ffc0f0'], ['#ff8830', '#ff4010', '#ffbb80']];
function fxCanvas() {
  const c = $('kb-fx'), dpr = Math.min(2, window.devicePixelRatio || 1);
  if (!fxCtx || c.width !== Math.round(c.clientWidth * dpr) || c.height !== Math.round(c.clientHeight * dpr)) {
    c.width = Math.round(c.clientWidth * dpr); c.height = Math.round(c.clientHeight * dpr); fxCtx = c.getContext('2d'); fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return c;
}
function spawnFirework(cx, cy, scale) {   // js/kimariji-hanabi.js の spawnFirework と同じ（速さは 60fps の1フレームあたり）
  const count = Math.floor(38 + scale * 52), maxSpeed = 2.8 + scale * 5.0, pal = FW_PAL[Math.floor(Math.random() * FW_PAL.length)];
  fw.push({ flash: true, x: cx, y: cy, r: Math.max(8, 18 * scale), life: 1, decay: 1 / (.22 * 60), c: '#ffffff' });   // 閃光
  for (let i = 0; i < count; i++) {   // メインバースト
    const a = Math.random() * Math.PI * 2, sp = (.35 + Math.random() * .9) * maxSpeed;
    fw.push({ x: cx + (Math.random() - .5) * 6, y: cy + (Math.random() - .5) * 6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      r: Math.max(1, (1.2 + Math.random() * 1.8) * Math.min(scale * .7, 1.8)), c: pal[Math.floor(Math.random() * 3)], a0: .95, life: 1, decay: .0045 + Math.random() * .007 });
  }
  const ring = Math.floor(7 + scale * 5);   // スパークルリング
  for (let i = 0; i < ring; i++) {
    const a = i / ring * Math.PI * 2, sp = maxSpeed * (1.15 + Math.random() * .35);
    fw.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 1 + Math.random() * .8, c: '#ffffff', a0: .88, life: 1, decay: .009 + Math.random() * .006 });
  }
}
function fwStep(dt) {
  if (!fw.length) return;
  const f = Math.min(3, dt * 60);   // 60fps の何フレーム分か
  const born = [], bursts = [];
  fxCtx.save(); fxCtx.globalCompositeOperation = 'lighter';
  fw = fw.filter(p => {
    if (p.rocket) {   // 打ち上げの玉：火の粉を残しながら上がり、ねらった高さで開く
      p.vy += ROCKET_G * f; p.x += p.vx * f; p.y += p.vy * f;
      if (Math.random() < .9) born.push({ x: p.x, y: p.y, vx: (Math.random() - .5) * .6, vy: Math.random() * .6, r: 1.1, c: '#ffd890', a0: .8, life: 1, decay: .05 + Math.random() * .04 });
      fxCtx.globalAlpha = 1; fxCtx.fillStyle = '#fff6d0'; fxCtx.beginPath(); fxCtx.arc(p.x, p.y, 2.4, 0, 7); fxCtx.fill();
      if (p.y <= p.ty || p.vy >= 0) { bursts.push(p); return false; }   // 開くのは、粒の一覧を作り直したあと（いま足すと捨てられる）
      return true;
    }
    p.life -= p.decay * f; if (p.life <= 0) return false;
    fxCtx.fillStyle = p.c;
    if (p.flash) { fxCtx.globalAlpha = .9 * p.life; }
    else {
      const ox = p.x, oy = p.y;
      p.vy += (p.g ?? .05) * f; p.vx *= Math.pow(p.drag ?? .994, f); p.vy *= p.drag ? Math.pow(p.drag, f) : 1; p.x += p.vx * f; p.y += p.vy * f;
      fxCtx.globalAlpha = p.a0 * p.life * (p.trail ? 1 : p.life);
      if (p.trail) {   // しだれ（金の尾を引く）
        fxCtx.strokeStyle = p.c; fxCtx.lineWidth = p.r; fxCtx.lineCap = 'round';
        fxCtx.beginPath(); fxCtx.moveTo(ox - (p.x - ox) * 2.5, oy - (p.y - oy) * 2.5); fxCtx.lineTo(p.x, p.y); fxCtx.stroke();
        if (Math.random() < .04 * f) born.push({ x: p.x, y: p.y, vx: 0, vy: .2, r: .9, c: '#fff1b0', a0: .9, life: 1, decay: .04 });   // きらきら落ちる粉
        return true;
      }
    }
    fxCtx.beginPath(); fxCtx.arc(p.x, p.y, p.r, 0, 7); fxCtx.fill();
    return true;
  });
  fxCtx.restore();
  if (born.length && fw.length < FW_MAX) fw.push(...born);
  bursts.forEach(p => p.burst(p.x, p.y));
}
const FW_MAX = 4000;   // 粒の数の上限（重くならないように）
const ROCKET_G = .2;   // 打ち上げの玉の重力（大きいほど速く上がって、早く開く。画面の高さの7割で約1.3秒）
// しだれ花火（金色の長い尾。パーフェクトの最後）
function spawnWillow(cx, cy, scale) {
  const count = Math.floor(70 + scale * 40), maxSpeed = 2.4 + scale * 3.4;
  fw.push({ flash: true, x: cx, y: cy, r: 14 * scale, life: 1, decay: 1 / (.25 * 60), c: '#fff4c0' });
  for (let i = 0; i < count && fw.length < FW_MAX; i++) {
    const a = Math.random() * Math.PI * 2, sp = (.5 + Math.random() * .6) * maxSpeed;
    fw.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 1.6 + Math.random(), c: ['#ffd35a', '#ffb830', '#fff0a0'][i % 3], a0: .9, life: 1, decay: .0032 + Math.random() * .002, g: .028, drag: .975, trail: true });
  }
}
// 二重の輪（外側と内側で色を変える）
function spawnRing2(cx, cy, scale) {
  const [p1, p2] = [FW_PAL[Math.floor(Math.random() * FW_PAL.length)], FW_PAL[Math.floor(Math.random() * FW_PAL.length)]];
  fw.push({ flash: true, x: cx, y: cy, r: 10 * scale, life: 1, decay: 1 / (.18 * 60), c: '#ffffff' });
  [[1, p1, 48], [.55, p2, 30]].forEach(([k, pal, n]) => {
    const sp = (3 + scale * 3.6) * k;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      fw.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 2 + Math.random(), c: pal[i % 3], a0: .95, life: 1, decay: .007 + Math.random() * .003 });
    }
  });
}
function rocket(xr, yr, burst) {   // 下から打ち上げる（xr・yr は開く位置の画面の割合）
  const c = $('kb-fx'), w = c.clientWidth, h = c.clientHeight, tx = w * xr, ty = h * yr;
  const vy = -Math.sqrt(2 * ROCKET_G * (h - ty + 20)) * 1.02;   // ちょうど ty あたりで止まる速さ
  fw.push({ rocket: true, x: tx + (Math.random() - .5) * w * .1, y: h + 10, vx: (Math.random() - .5) * .4, vy, ty, burst });
}
// kimariji-hanabi.js の triggerClear と同じ並び・間で8発
function fireworks() {
  if (REDUCED) return;
  const c = fxCanvas(); c.classList.add('top');
  play('hanabiRen');
  [[.5, .5, 0], [.25, .35, 350], [.75, .35, 650], [.15, .6, 950], [.85, .6, 1200], [.5, .22, 1500], [.35, .65, 1750], [.65, .65, 2000]].forEach(([xr, yr, d]) => {
    fwTimers.push(setTimeout(() => { const w = c.clientWidth, h = c.clientHeight; fxCanvas(); spawnFirework(w * xr, h * yr, 1.8 + Math.random() * 1.4); play('hanabi'); }, d));
  });
}
/* パーフェクト（全問正解）のときの大花火：下から次々に打ち上げ → 二重の輪 → 金のしだれの一斉打ち。結果の画面の上でも少し続く */
function perfectFireworks() {
  if (REDUCED) return;
  const c = fxCanvas(); c.classList.add('top');
  const at = (d, fn) => fwTimers.push(setTimeout(() => { fxCanvas(); fn(c.clientWidth, c.clientHeight); }, d));
  play('hanabiRen'); at(2300, () => play('hanabiRen'));
  const big = (w, h, xr, yr, sc) => { spawnFirework(w * xr, h * yr, sc); play('hanabi'); };
  // 打ち上げ（左右から交互に12発）
  [[.2, .3], [.8, .28], [.5, .18], [.32, .4], [.68, .38], [.12, .22], [.88, .2], [.42, .26], [.58, .3], [.25, .45], [.75, .45], [.5, .32]].forEach(([xr, yr], i) => {
    at(i * 210, () => rocket(xr, yr, (x, y) => { spawnFirework(x, y, 2 + Math.random() * 1.4); play('hanabi'); }));
  });
  // 二重の輪
  [[.3, .3, 2900], [.7, .3, 3050], [.5, .45, 3200]].forEach(([xr, yr, d]) => at(d, (w, h) => { spawnRing2(w * xr, h * yr, 2.2); play('hanabi'); }));
  // 金のしだれを一斉に（画面がぱっと光る）
  at(3700, (w, h) => { [[.15, .25], [.38, .18], [.62, .18], [.85, .25], [.5, .32]].forEach(([xr, yr]) => spawnWillow(w * xr, h * yr, 2.4)); play('hanabiRen'); play('hanabi'); flash(.5); });
  // 結果の画面の上でも、もう少し
  [[.25, .3, 5200], [.75, .28, 5600], [.5, .2, 6000], [.2, .5, 6500], [.8, .5, 6800]].forEach(([xr, yr, d]) => at(d, (w, h) => big(w, h, xr, yr, 2 + Math.random())));
  at(7400, (w, h) => { [[.3, .25], [.7, .25]].forEach(([xr, yr]) => spawnWillow(w * xr, h * yr, 2)); play('hanabi'); });
}
function stopFireworks() { fwTimers.forEach(clearTimeout); fwTimers = []; fw = []; $('kb-fx').classList.remove('top'); }

/* ── スコア表 ── */
function boardHTML(throws, nowFrame, popFrame) {
  const sc = C.scoreOf(throws);
  const mark = (p, f) => p == null ? '' : p === C.STRIKE ? '<em class="x">X</em>' : p === 0 ? '<em class="g">G</em>' : `<em>${p}</em>`;
  const cells = sc.frames.map((f, i) => {
    const marks = mark(f.pins);
    return `<div class="kb-f${nowFrame === i + 1 ? ' now' : ''}${popFrame === i + 1 ? ' pop' : ''}"><i>${i + 1}</i><b>${marks}</b><span>${f.score ?? ''}</span></div>`;
  }).join('');
  return `${cells}<div class="kb-f tot"><i>${T.total}</i><span>${sc.total}</span></div>`;
}
function drawBoard(pop = null) {
  const sc = C.scoreOf(game.throws), nx = sc.next;
  $('kb-board').style.gridTemplateColumns = `repeat(${NF()}, minmax(0, 1fr)) minmax(0, 1.5fr)`;
  $('kb-board').innerHTML = boardHTML(game.throws, nx ? nx.frame : null, pop);
}

/* ── 出題 ── */
let game = null, run = 0, q = null;
function lamps(answers, now) {
  $('kb-lamps').innerHTML = [0, 1, 2].map(i => `<i class="${i < answers.length ? (answers[i].ok ? 'ok' : 'ng') : i === now ? 'now' : ''}"></i>`).join('');
}
function nextSong() {   // 一覧で見せた15首を順に出す
  const n = game.set[game.di++ % game.set.length]; game.asked.push(n); return songOf(n);
}
/* 1問。答える時間は lim 秒（1問の時間＋前の問題の残り時間の繰り越し carry）。答えたら、すぐ次の問題へ（残りは次へ繰り越す）。
   時間内に答えないと時間切れ（不正解）。返り値 { ok, t（答えた秒。時間切れは lim）, n（歌番号）} */
function ask(idx, answers, my, lim, carry = 0) {
  return new Promise(resolve => {
    const song = nextSong();
    // まちがいの選択肢も、同じ15首から（足りないときだけ、100首から）
    let choices = C.choicesFor(song, game.set.map(songOf), opt.mode);
    if (choices.length < 3) choices = C.choicesFor(song, SONGS, opt.mode);
    $('kb-qno').textContent = T.qno(idx + 1, C.PER_FRAME); lamps(answers, idx);
    if (!game.keepMsg) $('kb-msg').innerHTML = '';   // 前の問題が時間切れのときは、その正解を残しておく
    game.keepMsg = false;
    // 問題の札。下の句モードは上の句（読み札のように縦書き）、決まり字モードは取り札（下の句）。答える時間が短いので、はじめから全部出す
    const tori = opt.mode === 'kimariji';
    $('kb-question').classList.toggle('tori', tori);
    if (tori) {
      const p = $('kb-tori').querySelector('p');
      if (window.FudaFace) window.FudaFace.render(p, song.torihuda, { vcenter: true, big: true }); else p.innerHTML = song.torihuda;
      $('kb-kami').innerHTML = '';
    } else { const ls = song.yomihuda.split('<br>').slice(0, 3); $('kb-kami').style.setProperty('--n', Math.max(...ls.map(l => [...l.replace(/<[^>]+>/g, '')].length))); } if (!$('kb-question').classList.contains('tori')) $('kb-kami').innerHTML = song.yomihuda.split('<br>').slice(0, 3).map(l => `<span class="on">${l}</span>`).join('<br>');
    yomi.read(song.number, tori, () => game.set[game.di % game.set.length]);
    // 選択肢
    const box = $('kb-choices'); box.innerHTML = '';
    const btns = choices.map((s, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'kb-choice';
      if (opt.mode === 'kimariji') {
        const k = C.kimarijiOf(s); b.classList.add('kima'); b.innerHTML = `<span class="${k.length > 4 ? 'long' : ''}">${k}</span>`;
        b.setAttribute('aria-label', k);
      } else {
        b.classList.add('karuta_card'); b.innerHTML = '<p></p>'; b.setAttribute('aria-label', shimoText(s));
        if (window.FudaFace) window.FudaFace.render(b.querySelector('p'), s.torihuda, { vcenter: true, big: true }); else b.querySelector('p').innerHTML = s.torihuda;
      }
      b.addEventListener('click', () => pick(i));
      box.appendChild(b); return b;
    });
    let result = null;
    // t0：選択肢が画面に出た最初のフレームで決める（tickTimer）。end：時間が終わったら次へ
    let ended = false;
    q = { t0: null, stopped: null, lim, carry, pick, end() { if (ended) return; ended = true; if (run === my) { q = null; resolve(result); } } };
    $('kb-timer').className = '';
    if (carry >= .05) $('kb-msg').insertAdjacentHTML('beforeend', `<span class="kb-carry">${T.carry(carry)}</span>`);
    function pick(i) {   // i < 0 は時間切れ
      if (!q || q.stopped != null || run !== my) return;
      if (q.t0 == null) q.t0 = pnow(); yomi.stop();
      const t = i < 0 ? lim : Math.min(lim, (pnow() - q.t0) / 1000); q.stopped = t; tickTimer(pnow(), true);
      const ok = i >= 0 && choices[i].number === song.number, sp = C.speedOf(t, C.TIME[opt.time]);
      btns.forEach(b => { b.disabled = true; });
      const right = btns[choices.indexOf(song)];
      if (ok) {
        btns[i].classList.add('ok'); btns[i].insertAdjacentHTML('beforeend', `<span class="kb-stamp">${T.ok}</span>`);
        btns.forEach((b, j) => { if (j !== i) b.classList.add('dim'); });
        $('kb-msg').innerHTML = `<span><b class="ok">${T.ok}</b>${T.sec(t)}<br><small>${T.no(song.number, poetOf(song))}</small></span>`;
        sndCorrect(sp); setCharge(answers.filter(a => a.ok).length + 1); boostRoll(true, answers.filter(a => a.ok).length + 1);
      } else {
        if (i >= 0) btns[i].classList.add('ng');
        right.classList.add('answer');
        const q = x => EN ? ` “<span class="ans" lang="ja">${x}</span>”` : `「<span class="ans">${x}</span>」`;   // 英語版は “ ” でくくる
        const ans = opt.mode === 'kimariji' ? T.kimarijiIs + q(C.kimarijiOf(song)) : T.answerIs + q(shimoText(song));
        $('kb-msg').innerHTML = `<span><b class="ng">${i < 0 ? T.timeUp : T.ng}</b>${ans}<br><small>${T.no(song.number, poetOf(song))}</small></span>`;
        play('miss'); boostRoll(false);
        game.missed.push(song.number);
        game.keepMsg = true;   // 正解を次の問題の間も残す
      }
      lamps([...answers, { ok }], -1);
      result = { ok, t, n: song.number };
      const cur = q; setTimeout(() => cur.end(), ok ? 280 : WRONG_MS);   // 正解は少しだけ見せてすぐ次へ。不正解は正しい札を覚えられるように長めに見せる（この間は時間に数えない）
    }
  });
}
// 残り時間の表示と、時間切れ・時間の終わり（毎フレーム）
function tickTimer(now, force) {
  if (!q) return;
  if (q.t0 == null) q.t0 = now;   // 選択肢が出てから最初に描いたとき（ここから数える）
  const el = $('kb-timer'), bar = $('kb-bar'), e = (now - q.t0) / 1000, lim = q.lim;
  bar.style.transform = `scaleX(${Math.max(0, 1 - e / lim)})`;
  if (q.stopped == null || force) {
    const t = q.stopped ?? e, sp = C.speedOf(t, C.TIME[opt.time]);
    el.textContent = q.stopped != null ? `⏱ ${T.sec(t)}` : `⏱ ${T.left(Math.max(0, lim - e))}`;
    el.className = `${sp ? `s${sp}` : ''}${q.stopped != null ? ' stop' : ''}`;
    bar.className = sp ? `s${sp}` : '';
  }
  if (force) return;
  if (e >= lim && q.stopped == null) q.pick(-1);
}

/* ── 投球の結果の大きな文字 ── */
// ターキーの七面鳥（左右の2枚）。ダブルを取ったら先に読み込んでおく（ターキーのときにすぐ出るように）
const TURKEY_IMG = ['left', 'right'].map(side => `<img class="kb-turkey ${side}" src="img/turkey_${side}.webp" width="${side === 'left' ? 595 : 603}" height="756" alt="" aria-hidden="true">`).join('');
let turkeyLoaded = false;
function preloadTurkey() { if (turkeyLoaded) return; turkeyLoaded = true; ['left', 'right'].forEach(side => { new Image().src = `img/turkey_${side}.webp`; }); }
function callout(res, runN, bonusNo) {
  const el = $('kb-call');
  let cls, html;
  if (res.pins >= C.STRIKE) {
    cls = 'strike'; html = `<div class="big">${T.strike}</div><div class="sub">${runN >= 4 ? T.runN(runN) : T.run[runN] || T.allRight}</div>${runN >= 2 ? `<div class="sub bonus">${T.bonusPts(C.DOUBLE_BONUS)}</div>` : ''}${runN >= C.FRAMES ? `<div class="sub bonus perfect">${T.perfectPts(C.PERFECT_BONUS)}</div>` : ''}`;
    if (runN === 3) html += TURKEY_IMG;   // ターキー：左右から七面鳥がおどり出る
  } else if (res.pins <= 0) {
    // ガター：文字を1字ずつに分ける（右下がりにカクッと傾いたあと、ばらばらに落ちる。css/karuta-bowling.css の kb-gfall）
    const chars = [...T.gutter].map((ch, i) => `<span style="--i:${i};--dx:${Math.round((Math.random() - .5) * 60)}px;--r:${Math.round((Math.random() - .3) * 140)}deg">${ch === ' ' ? '&nbsp;' : ch}</span>`).join('');
    cls = 'gutter'; html = `<div class="big" aria-label="${T.gutter}">${chars}</div><div class="sub">${T.why(0)}</div>`;
  }
  else { cls = 'pins'; html = `<div class="big">${T.pins(res.pins)}</div><div class="sub">${T.why(res.correct)}</div>`; }
  el.className = cls; el.innerHTML = html;
  return new Promise(resolve => {
    const ms = cls === 'strike' ? (runN === 3 || runN >= C.FRAMES ? 2600 : 1900) : cls === 'gutter' ? 1600 : 1200;   // ガターは文字が落ちきるまで
    let done = false;
    const end = () => { if (done) return; done = true; el.classList.add('out'); setTimeout(() => { el.className = ''; el.innerHTML = ''; resolve(); }, 300); };
    setTimeout(end, ms);
    $('game-section').addEventListener('pointerdown', end, { once: true });   // タップで先へ
  });
}

/* ── ゲームの流れ ── */
async function playGame(my) {
  game = { throws: [], missed: [], answers: [], set: C.shuffle([...opt.set]), di: 0, asked: [] };
  drawBoard(); layout(); setCharge(0); rackNow(); resetBall();
  $('kb-quiz').classList.remove('away');
  bgmStart();
  await wait(400); if (run !== my) return;
  for (;;) {
    const sc = C.scoreOf(game.throws); if (sc.over) break;
    $('kb-frame').textContent = T.frame(sc.next.frame);
    drawBoard();
    // ボールを転がしながら3問
    const answers = [], lim = C.TIME[opt.time].limit; let carry = 0;
    startRoll(lim * C.PER_FRAME);
    for (let i = 0; i < C.PER_FRAME; i++) {
      const a = await ask(i, answers, my, lim + carry, carry); if (run !== my) return;
      carry = Math.max(0, lim + carry - a.t);   // 早く答えた分は次の問題へ
      answers.push(a); game.answers.push(a); aimRoll(answers.filter(x => !x.ok).length);
    }
    const res = C.pinsFor(answers, C.TIME[opt.time]);
    $('kb-quiz').classList.add('away'); q = null; game.keepMsg = false;
    camHold = true;
    await finishRoll(res.pins, res.speed); if (run !== my) return;
    game.throws.push(res.pins);
    const runN = C.strikeRun(game.throws);
    if (runN === 2) preloadTurkey();
    if (res.pins >= C.STRIKE) { sndCracker(-.7); sndCracker(.7, .12); play('applause'); crackers(); flash(.55); }
    else if (res.pins <= 0) play('gutter');
    drawBoard(Math.min(game.throws.length, NF()));   // いま投げたフレームの点を目立たせる
    await callout(res, runN); if (run !== my) return;
    setCharge(0); camHold = false;
    const after = C.scoreOf(game.throws);
    if (after.over) break;
    resetBall();
    await sweepAndRack(); if (run !== my) return;   // ピンを並べ直してから、次の投球（ボールがすぐ転がり始めるので）
    $('kb-quiz').classList.remove('away');
  }
  // 終わり
  game.asked.forEach(n => { if (!opt.met.includes(n)) opt.met.push(n); }); saveJSON(OPT_KEY, opt);   // 最後まで遊んだら「出会った歌」に入れる
  // 苦手札の記録（js/karuta-analysis.js の record）：正解した歌は「取れた」、不正解・時間切れの歌は「取れなかった」
  const ka = KA();
  if (ka && ka.record) ka.record({ took: game.answers.filter(a => a.ok).map(a => a.n), lost: game.answers.filter(a => !a.ok).map(a => a.n) });
  const perfect = game.throws.length >= C.FRAMES && game.throws.slice(0, C.FRAMES).every(p => p === C.STRIKE);
  if (perfect && !REDUCED) {   // パーフェクト：大花火（打ち上げ・二重の輪・金のしだれ）を見せてから結果
    perfectFireworks(); await wait(4600); if (run !== my) return;
  } else if (rateOf() >= 80 && !REDUCED) {   // 正解率80%以上：花火を上げてから結果（花火は結果の画面の上でも続く）
    fireworks(); await wait(2600); if (run !== my) return;
  }
  showResult();
}
const wait = ms => new Promise(r => setTimeout(r, ms));

// 歌の一覧（番号：歌人、その下に歌。タップで歌のページ）。結果の「間違えた歌」と「あなたの苦手札」に使う
const songList = ns => `<ul class="kb-missed">${ns.map(nm => {
  const s = songOf(nm);
  return `<li><a href="${poemPage(nm)}" target="_blank" rel="noopener"><img src="img/z${String(nm).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${T.noL(nm, poetOf(s))}</small><span class="uta" lang="ja">${plain(s.first).replace(/<br>/g, ' ')}　${plain(s.second).replace(/<br>/g, ' ')}</span>${EN ? `<span class="en">${s.modern_en}</span>` : ''}</span></a></li>`;
}).join('')}</ul>`;
const rateOf = () => game.answers.length ? Math.round(game.answers.filter(a => a.ok).length / game.answers.length * 100) : 0;
function showResult() {
  const sc = C.scoreOf(game.throws), total = sc.total;
  const strikes = game.throws.filter(p => p === C.STRIKE).length;
  const right = game.answers.filter(a => a.ok), n = game.answers.length;
  const rate = n ? Math.round(right.length / n * 100) : 0;
  const avg = right.length ? right.reduce((s, a) => s + a.t, 0) / right.length : null;
  const bests = readJSON(BEST_KEY, {}), old = bests[bestKey()] ?? null, isBest = old == null || total > old;
  if (isBest) { bests[bestKey()] = total; saveJSON(BEST_KEY, bests); }
  const missed = [...new Set(game.missed)];
  const list = missed.length ? `<h3 class="kb-sub">${T.missed}</h3>${songList(missed)}` : `<p class="kb-verdict">${T.noMiss}</p>`;
  $('kb-result-body').innerHTML = `<p class="kb-total"><b>${total}</b><small>${T.pts}</small>${isBest && total > 0 ? `<span class="kb-newbest">${T.newBest}</span>` : ''}</p>
    <p class="kb-verdict">${T.verdict[C.verdict(total)]}</p>
    <div class="kb-stats"><div><small>${T.strikes}</small><b>${T.times(strikes)}</b></div><div><small>${T.correct}</small><b>${T.of(right.length, n)}</b></div><div><small>${T.rate}</small><b>${rate}%</b></div><div><small>${T.avgTime}</small><b>${avg == null ? '-' : T.sec(avg)}</b></div></div>
    ${list}<div id="kb-weak"></div>`;
  // あなたの苦手札（これまでの記録から。js/karuta-analysis.js の weakBox）。間違えた歌と同じ一覧で並べる
  const ka = KA();
  if (ka && ka.weakBox) ka.weakBox($('kb-weak'), { lang: EN ? 'en' : 'ja', cards: (ns, box) => { box.innerHTML = songList(ns.filter(n => songOf(n))); } });
  $('kb-result').classList.remove('hidden'); $('kb-result-body').scrollTop = 0;
  bgmStop(1.2); play('end');
  if (total >= 50) confetti(200);
}

/* ── 始める・やめる ── */
async function start() {
  const btn = $('start-btn'), label = btn.textContent;
  btn.disabled = true; btn.textContent = T.loading;
  initAudio();
  try {
    await (ready || (ready = loadData()));
    if (!renderer) { try { initGL(); renderer.compile(scene, camera); } catch (e) { console.error(e); renderer = null; alert(T.noWebgl); return; } }   // 最初に重い準備をすませる（回答時間に入らないように）
  } catch (e) { ready = null; alert(T.loadErr); return; } finally { btn.disabled = false; btn.textContent = label; }
  $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); $('kb-result').classList.add('hidden');
  document.body.classList.add('game-active'); window.scrollTo(0, 0);
  syncViewport(); view.cur = null; layout(); showSound();
  if (!running) { running = true; last = 0; requestAnimationFrame(frame); }
  playGame(++run);
}
function quit() {
  closeQuit(); yomi.stop();
  run++; q = null; roll = null; sweep = null; fx = []; stopFireworks(); bgmStop(); running = false; camHold = false;
  document.body.classList.remove('game-active');
  $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); $('kb-call').className = ''; $('kb-call').innerHTML = '';
  window.scrollTo(0, 0); showStart();
}
function again() { stopFireworks(); camHold = false; $('kb-result').classList.add('hidden'); rackNow(); resetBall(); playGame(++run); }
function showSound() { $('kb-sound').textContent = opt.sound === 'on' ? T.soundOn : T.soundOff; $('kb-sound').setAttribute('aria-pressed', String(opt.sound === 'on')); }
const relayout = () => { syncViewport(); if (document.body.classList.contains('game-active')) layout(); };
const gv = gameViewport({ relayout: () => relayout(), bg: '#0b0e1c', canvas: '#kb-canvas', panels: { '#kb-quiz': '#f6ecd8' }, fills: ['#kb-flash', '#kb-result'] });
function syncViewport() {   // iOS Safari の 100dvh のずれ対策（js/uta-mahjong.js と同じ）
  gv.sync();
}

/* ── スタート画面 ── */
function showStart() {
  document.querySelectorAll('.diff-row[data-opt]').forEach(row => row.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('selected', b.dataset.v === opt[row.dataset.opt])));
  const std = C.TIME[opt.time];
  $('kb-mode-hint').textContent = T.modeHint[opt.mode];
  $('kb-time-hint').textContent = T.timeHint(std);
  $('kb-speed-note').textContent = T.speedNote(std);
  const b = bestOf(); $('kb-best').innerHTML = b == null ? T.noBest : T.best(b);
  $('kb-met-text').innerHTML = T.met(opt.met.length); $('kb-met-bar').style.width = `${opt.met.length}%`;
}
document.querySelectorAll('.diff-row[data-opt]').forEach(row => row.addEventListener('click', e => {
  const b = e.target.closest('.mode-btn'); if (!b) return;
  opt[row.dataset.opt] = b.dataset.v; quizAsk.pick(row.dataset.opt); saveJSON(OPT_KEY, opt); showStart();
}));
$('start-btn').addEventListener('click', start);
wireQuit($('kb-quit'), { text: T.quitAsk, pause: pauseGame, resume: resumeGame, onQuit: quit });
$('kb-sound').addEventListener('click', () => {
  opt.sound = opt.sound === 'on' ? 'off' : 'on'; saveJSON(OPT_KEY, opt); showSound(); showStart();
  initAudio(); if (opt.sound !== 'on') { yomi.stop(); quizAsk.muted(); } if (master) master.gain.value = opt.sound === 'on' ? 1 : 0; sndTap();
});
$('kb-again').addEventListener('click', again);
$('kb-back').addEventListener('click', quit);
// 先に15首を見て覚える（スタート画面）。ゲームで出るのはこの15首だけ
async function openStudy() {
  const btn = $('kb-study-btn'), label = btn.textContent;
  btn.disabled = true; btn.textContent = T.loading;
  try { await (ready || (ready = loadData())); } catch (e) { ready = null; alert(T.loadErr); return; } finally { btn.disabled = false; btn.textContent = label; }
  renderStudy(); $('kb-swap-msg').textContent = '';
  document.documentElement.style.overflow = 'hidden'; $('kb-study').showModal(); $('kb-study-body').scrollTop = 0;
}
// 札を対にして並べる（ゲームと同じ札）。右が問題の札、左が答えの札
//   下の句モード：右 上の句（読み札のように縦書き）・左 取り札（下の句）
//   決まり字モード：右 取り札（下の句）・左 決まり字
function renderStudy() {
  const kima = opt.mode === 'kimariji', list = $('kb-study-list');
  $('kb-study-note').textContent = T.studyNote[opt.mode];
  list.textContent = '';
  // 苦手札（js/karuta-analysis.js。ほかのゲームと共通の記録）は枠の色を変え、印と最近の成績を出す（かるた麻雀と同じ）
  const ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(EN ? 'en' : 'ja').note : null;
  const nWeak = opt.set.filter(n => weak.has(n)).length;
  if (nWeak) list.insertAdjacentHTML('beforeend', `<p class="kb-weak-in">${T.weakIn(nWeak)}</p>`);
  [...opt.set].sort((a, b) => a - b).forEach(nm => {
    const s = songOf(nm), card = document.createElement('div'), pair = document.createElement('div');
    card.className = 'kb-study-card'; pair.className = 'kb-study-pair'; pair.setAttribute('aria-hidden', 'true');   // 歌は下に文字でも出すので、読み上げソフトには出さない
    const w = weak.get(nm);
    if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', `<p class="kb-weak-tag"><b>${T.weakTag}</b>${note ? note(w.ok, w.recent) : ''}</p>`); }
    const tori = () => { const d = document.createElement('div'), p = document.createElement('p'); d.className = 'karuta_card kb-sfuda'; d.appendChild(p); if (window.FudaFace) window.FudaFace.render(p, s.torihuda, { vcenter: true, big: true }); else p.innerHTML = s.torihuda; return d; };
    let q, ans;
    if (kima) {
      q = tori();
      const k = C.kimarijiOf(s); ans = document.createElement('div'); ans.className = 'kb-sfuda kb-skima'; ans.innerHTML = `<span class="${k.length > 4 ? 'long' : ''}">${k}</span>`;
    } else {
      q = document.createElement('div'); q.className = 'kb-sfuda kb-skami';
      const ls = s.yomihuda.split('<br>').slice(0, 3);
      q.style.setProperty('--n', Math.max(...ls.map(l => [...l].length)));   // 一番長い行の字数（それに合わせて、できるだけ大きく）
      q.innerHTML = `<p>${ls.join('<br>')}</p>`;
      ans = tori();
    }
    pair.append(ans, q);   // 縦書きの札なので、右から読む：右に問題・左に答え
    card.appendChild(pair);
    card.insertAdjacentHTML('beforeend', `<p class="kb-study-uta" lang="ja"><span>${plain(s.first).replace(/<br>/g, ' ')}</span>　<span>${plain(s.second).replace(/<br>/g, ' ')}</span></p>${EN ? `<p class="kb-study-en">${s.modern_en}</p>` : ''}<p class="kb-study-poet"><a href="${poemPage(nm)}" target="_blank" rel="noopener">${T.noL(nm, poetOf(s))}</a></p>`);
    list.appendChild(card);
  });
}
function swapSet() {
  opt.set = newSet(opt.set); saveJSON(OPT_KEY, opt); renderStudy(); $('kb-study-body').scrollTop = 0;
  const p = $('kb-swap-msg'); p.textContent = ''; setTimeout(() => { p.textContent = T.swapped; }, 80);   // 続けて押しても、変わったことが分かるように
}
$('kb-study-btn').addEventListener('click', openStudy);
$('kb-swap').addEventListener('click', swapSet);
$('kb-study-close').addEventListener('click', () => $('kb-study').close());
$('kb-study-start').addEventListener('click', () => { $('kb-study').close(); start(); });
$('kb-study').addEventListener('click', e => { if (e.target === $('kb-study')) $('kb-study').close(); });   // 外側をタップしたら閉じる
$('kb-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; });
// キーボード：1・2・3 で選ぶ
document.addEventListener('keydown', e => {
  if (!q || q.stopped != null || e.repeat) return;
  const i = ['1', '2', '3'].indexOf(e.key); if (i >= 0) { e.preventDefault(); q.pick(i); }
});
window.addEventListener('resize', () => { syncViewport(); if (document.body.classList.contains('game-active')) layout(); });
if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { syncViewport(); if (document.body.classList.contains('game-active')) layout(); });
// ゲーム中は、ページがスクロールしたり拡大したりしないようにする（結果の一覧はスクロールできる）
$('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#kb-result-body')) e.preventDefault(); }, { passive: false });
syncViewport(); showStart();

if (DEBUG) window.KB = { C, get game() { return game; }, get q() { return q; }, pick: i => q && q.pick(i), answer: ok => { if (!q) return; const btns = [...document.querySelectorAll('.kb-choice')]; const song = game && songOf(game.asked[game.asked.length - 1]); const i = btns.findIndex(b => (b.getAttribute('aria-label') || '') === (opt.mode === 'kimariji' ? C.kimarijiOf(song) : shimoText(song))); q.pick(ok ? i : (i + 1) % 3); }, opt, ballZ: () => ball ? +ball.position.z.toFixed(2) : null, fireworks, perfectFireworks, fwN: () => fw.length, fxN: () => fx.length };
