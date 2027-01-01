/* 百人一首 かるたゴルフ（karuta-golf.html）の画面・音・3D・ラウンドの流れ。ルール・コース・ボールの物理は js/karuta-golf-core.js、歌は js/hyakunin.json。
   かるたラグビー（js/karuta-rugby.js）と同じ作り：three.js の3D、出題パネル（3択）、設定、先に20首を見て覚える、苦手札。
   キャラクター（パンダ・ライオン）の作り方はかるたラグビーから写して、ポロシャツとゴルフクラブにした（かるたラグビーのファイルは使わない・変えない）。
   座標：コース（core）は x が左右・y が前。3D では X＝x、Z＝−y、高さ Y＝heightAt(x, y)。
   1打の流れ（shotTurn）：クラブと向きを決める（aimPhase）→ 問題（quiz）→ スイングとボールの飛び・転がり（animateShot）→ 結果の文字（shotCall）。
   あなたが1ホールを終えたら、相手（もう一方のキャラクター）が同じホールを回る（cpuHole。「とばす」で飛ばせる）→ スコアカード → 次のホール。
   遊び方は2つ（opt.mode）：'dracon'＝ドラコンチャレンジ（5問で1打。playDracon。計算は js/karuta-golf-dracon.js）、'round'＝3ホールを回る（playGame）。
   ?debug で window.KG（テスト用）、?debug&fast=8 で時間を8倍速にできる。 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as C from './karuta-golf-core.js?20270101-11';
import * as X from './karuta-golf-dracon.js?20270101-11';
import { wireQuit, closeQuit } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';
import { askMode } from './quiz-ask.js?20261226-01';
import { gameVoice } from './game-voice.js?20261226-01';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const SPEED = DEBUG ? Math.max(.1, Number(params.get('fast')) || 1) : 1;
const CANCEL = Symbol('cancel');
const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'karuta-golf-opt', REC_KEY = 'karuta-golf-record';
const OPT_DEFAULT = { mode: 'dracon', diff: 'normal', chara: 'panda', sound: 'on', voice: 'on', dir: 'kami', kmr: 'off' };   // dir：かるたラグビーと同じ（'shimo'＝下の句の札を見て上の句を選ぶ／'kami'＝上の句を見て下の句の札を選ぶ）
const OPT_VALUES = { mode: ['dracon', 'round'], diff: Object.keys(C.CONFIG.difficulty), chara: ['panda', 'lion'], sound: ['on', 'off'], voice: ['on', 'ear', 'off'], dir: ['kami', 'shimo'], kmr: ['on', 'off'] };
function readJSON(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } }
const opt = Object.assign({ ...OPT_DEFAULT }, (() => { const v = readJSON(OPT_KEY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })());
// 出題の初期設定を「上の句 → 下の句」に変えた（2026-12-26）。前の初期設定が保存されている人も、1回だけ切りかえる
if (!opt.kami1) { opt.kami1 = 1; opt.dir = 'kami'; }
Object.entries(OPT_VALUES).forEach(([k, vs]) => { if (!vs.includes(opt[k])) opt[k] = OPT_DEFAULT[k]; });
const D = () => C.CONFIG.difficulty[opt.diff];
const DL = k => T.diffLabel[k || opt.diff];
const DRA = () => opt.mode === 'dracon';
const REV = () => !DRA() && opt.dir === 'shimo';   // ドラコンは、いつも上の句 → 下の句
const ME = () => opt.chara, RIVAL = () => (opt.chara === 'panda' ? 'lion' : 'panda');
// 歌はすべてひらがな（読み札の表記）で見せる。上の句は頭から決まり字の字数を赤い文字に（かるたラグビーと同じ）
const kanaLines = n => songOf(n).yomihuda.split('<br>');
const kanaKami = n => kanaLines(n).slice(0, 3).join('　');
const kanaShimo = n => kanaLines(n).slice(3).join('　');
const kanaKamiHTML = n => { const cs = [...kanaKami(n)], k = [...(songOf(n).kimariji || '')].length; return `<span class="kg-kmr">${cs.slice(0, k).join('')}</span>${cs.slice(k).join('')}`; };
const ansOf = n => (REV() ? kanaKami(n) : kanaShimo(n));
const kamiLines = n => songOf(n).yomihuda.split('<br>').slice(0, 3);
function kamiHTML(n) {
  let k = opt.kmr === 'on' ? [...(songOf(n).kimariji || '')].length : 0;
  return kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="kg-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }).join('<br>');
}
const longest = ls => Math.max(...ls.map(l => [...l].length));

/* ── 文言（札は日本語のまま） ── */
const EN = document.documentElement.lang === 'en';
const fm = d => (d < 10 ? d.toFixed(1) : String(Math.round(d)));
const T = {
  board: '時雨の百人一首 かるたゴルフ', name: { panda: 'パンダ', lion: 'ライオン' }, you: '（あなた）', stamp: '正解',
  soundOn: '🔊 音声', soundOff: '🔇 音声',
  holeNo: (n, all) => `${n}/${all}番`, holeInfo: (par, m) => `パー${par}・${m}m`,
  bar: ['ナイスショット', 'ショット'], sec: x => `⏱ ${x}秒`, of: (e, l) => `⏱ ${e} / ${l}秒`,
  role: { tee: 'ティーショット', shot: 'ショット', putt: 'パット' },
  club: { driver: 'ドライバー', iron: 'アイアン', wedge: 'ウェッジ', putter: 'パター' },
  clubSub: { driver: '遠くへ・曲がりやすい', iron: 'まん中', wedge: '近く・正確', putter: '転がす' },
  clubMax: k => (k === 'putter' ? 'グリーン' : `${C.CLUBS[k].max}m`),
  toCup: d => `${fm(d)}m`,
  lie: { tee: 'ティー', with: '順目（よく飛ぶ・転がる）', against: '逆目（少し飛ばない）', rough: 'ラフ（飛びにくい）', bunker: 'バンカー（飛びにくい）', greenW: '順目（よく転がる）', greenA: '逆目（転がりにくい）' },
  wind: { tail: '追い風', head: '向かい風', right: '右への横風', left: '左への横風', calm: '無風' },
  windVal: (s, k) => (k === 'calm' ? '無風' : `${s.toFixed(1)}m/s ${T.wind[k]}`),
  elevL: '高低差', slopeL: '傾き',
  elev: d => (Math.abs(d) < 1 ? 'ほぼ平ら' : d > 0 ? `打ち上げ +${Math.round(d)}m` : `打ち下ろし ${Math.round(d)}m`),
  slope: s => (Math.abs(s) < .004 ? 'ほぼまっすぐ' : `${s > 0 ? '左' : '右'}へ曲がる${Math.abs(s) > .014 ? '（大きく）' : ''}`),
  aim: (off, cup) => (Math.abs(off) < .05 ? `${cup ? 'カップ' : 'ねらい'}へまっすぐ` : `${cup ? 'カップ' : 'ねらい'}の${off > 0 ? '右' : '左'}へ ${fm(Math.abs(off))}m`),
  go: '打つ！',
  okIn: t => `${t}秒で正解！`, wrong: 'まちがい', timeUp: '時間切れ', answerIs: x => `　正解は「<span class="ans">${x}</span>」`,
  again: 'この歌は、すぐにもう一度出るよ', revenge: '🔁 さっきの歌！',
  nice: 'ナイスショット！', fair: 'フェアウェイ', rough: 'ラフ', bunker: 'バンカー', onGreen: 'ナイスオン！', pinClose: 'ピンそば！', fringe: 'グリーンのそば',
  water: '池ポチャ…', ob: 'OB', penalty: '1打罰', waterSub: '1打罰・池の手前から', obSub: '1打罰・打ち直し', close: 'おしい！',
  miss: { slice: 'スライス…', hook: 'フック…', top: 'トップ…', duff: 'ダフリ…', push: '強すぎた…', pull: '弱すぎた…' },
  missSub: 'まちがえると、ミスショット', cupIn: 'カップイン！', ok: 'OK！', okSub: 'カップのすぐそば。1打たして終わり', gaveUp: 'ここまで', gaveUpSub: p => `パー＋${p}で終わり`,
  score: { ace: 'ホールインワン！！', albatross: 'アルバトロス！！', eagle: 'イーグル！！', birdie: 'バーディー！', par: 'パー', bogey: 'ボギー', double: 'ダブルボギー', triple: 'トリプルボギー', over: n => `+${n}` },
  scoreLabel: (name, d) => (name === 'over' ? `+${d}` : T.score[name]),
  strokes: n => `${n}打`, toPar: d => (d === 0 ? '±0' : d > 0 ? `+${d}` : `${d}`),
  holeCall: n => `${n}番ホール`, holeSub: (par, m, nm) => `パー${par}・${m}m　${nm}`,
  cpuTurn: nm => `${nm}のプレー`, cpuSub: '同じホールを回ります', cpuDone: (nm, s, lbl) => `${nm}：${s}打（${lbl}）`, skip: 'とばす ▶▶',
  card: n => `${n}番ホール 終了`, cardGo: '次のホールへ', cardLast: '結果を見る', par: 'パー', total: '合計', hole: n => `${n}`,
  outcome: { win: 'あなたの勝ち！', lose: (nm) => `${nm}の勝ち`, draw: '引き分け' },
  result: (a, b, pa, pb) => `あなた ${a}打（${pa}）　相手 ${b}打（${pb}）`,
  stats: ['正解', '正解率', '平均の時間', 'ナイスショット', 'パット', '最高の連続正解', '問題', 'バーディー以上'],
  rec: (l, r) => `${l}の成績：${r.w}勝 ${r.l}敗 ${r.d}分`, missed: 'まちがえた歌（タップで歌のページへ）', noMiss: 'まちがえた歌はありません。お見事！',
  diffLabel: { easy: 'やさしい', normal: 'ふつう', hard: 'むずかしい' },
  diffHint: { easy: '答える時間は8秒。風は弱めです。', normal: '答える時間は6秒です。', hard: '答える時間は4秒。風が強めです。' },
  charaHint: { panda: '相手はライオンです。', lion: '相手はパンダです。' },
  recStart: (l, r) => `${l}の成績：<b>${r.w}</b>勝 <b>${r.l}</b>敗 <b>${r.d}</b>分`, noRec: l => `${l}は、まだ回っていません。`,
  lead: { kami: '上の句を見て、下の句の札を選びます。', shimo: '下の句の札を見て、上の句を選びます。' },
  studyNote: { kami: '右の札（上の句）を見て、左の札（下の句）を選びます。', shimo: '右の札（下の句）を見て、左の札（上の句）を選びます。' },
  noWebgl: 'この端末では3Dの画面を表示できません。', weakIn: n => `このうち${n}首が、あなたの苦手札です（オレンジの枠）。`, weakTag: '苦手札',
  swapped: n => `別の${n}首に入れ替えました。`, quitAsk: 'ラウンドをやめますか？', loading: '歌を読み込み中…', loadErr: '読み込みに失敗しました。ページを読み込み直してください。', no: (n, name) => `${n}番　${name}`,
  tipLabel: 'はじめての場面', tipOk: 'わかった',
  tips: {
    aim: ['クラブと向きを決めよう', 'クラブを選び、◀ ▶ か画面のドラッグで向きを決めて「打つ」。白い輪が落ちる所です。問題に速く正解するほど、ねらい通りに飛びます。'],
    putt: ['パット', 'グリーンの傾きで、ボールは低いほうへ曲がります。白い矢印が下る向きです。少し高いほうをねらいましょう。'],
    wind: ['横風', '横風があると、ボールは風下へ流されます。風上をねらいましょう。'],
  },
};
const poetOf = s => s.name;
const poemPage = n => `${n}.html`;
const LANG = 'ja';

/* ── 歌のデータ ── */
let SONGS = null;
const ALL = Array.from({ length: 100 }, (_, i) => i + 1);
const songOf = n => SONGS[n - 1];
const plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
async function loadData() {
  const r = await fetch('js/hyakunin.json?20261212-01');
  if (!r.ok) throw new Error(r.status);
  const d = await r.json();
  SONGS = ALL.map(n => { const s = d[String(n)]; return { n, first: s.first, second: s.second, yomihuda: s.yomihuda, torihuda: s.torihuda, kimariji: s.kimariji || '', name: plain(s.name), name_en: s.name_en || plain(s.name), modern_en: s.modern_en || '' }; });
}
// 出題する20首（かるたラグビーと同じ。「別の20首に入れ替える」まで同じ歌が出る）
const SET_N = C.CONFIG.setSize;
if (!Array.isArray(opt.met)) opt.met = [];
opt.dseen = Array.isArray(opt.dseen) ? [...new Set(opt.dseen.filter(n => ALL.includes(n)))] : [];   // ドラコンで最近出た歌（あと回しにする）
opt.met = [...new Set(opt.met.filter(n => ALL.includes(n)))];
const KA = () => window.KarutaAnalysis;
const weakNums = () => { const ka = KA(); return ka && ka.weakList ? ka.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; };
const newSet = (now = []) => {
  const weak = weakNums(), rest = ALL.filter(n => !now.includes(n) && !weak.includes(n));
  return [...weak, ...C.shuffle(rest.filter(n => !opt.met.includes(n))), ...C.shuffle(rest.filter(n => opt.met.includes(n))), ...C.shuffle(now.filter(n => !weak.includes(n)))].slice(0, SET_N);
};
if (!Array.isArray(opt.set) || opt.set.length !== SET_N || new Set(opt.set).size !== SET_N || !opt.set.every(n => ALL.includes(n))) opt.set = newSet();
saveJSON(OPT_KEY, opt);

/* ── 時計（タブを離れている間は止まる。?debug&fast で速くできる） ── */
let pausedAt = null, pausedTotal = 0;
const gnow = () => ((pausedAt ?? performance.now()) - pausedTotal) * SPEED;
function pauseGame() { if (pausedAt == null) pausedAt = performance.now(); if (ac) ac.suspend(); }
function resumeGame() { if (pausedAt != null) { pausedTotal += performance.now() - pausedAt; pausedAt = null; } if (ac && opt.sound === 'on') ac.resume(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { pauseGame(); if (ac) ac.suspend(); } else resumeGame(); });

/* ── 音（打つ音などは Web Audio で作る。拍手・落胆の声・鳥の声・スイングの音はファイル sound/*.mp3） ── */
let ac = null, master = null, noiseBuf = null;
function initAudio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC(); master = ac.createGain(); master.gain.value = .5; master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
  loadFiles();
}
const soundOn = () => ac && opt.sound === 'on' && !document.hidden;
// 出題のモード：ふつう・音のみ・音なし（js/quiz-ask.js）
const quizAsk = askMode({ quiz: 'kg-quiz', body: 'kg-qbody', opt, heard: () => !!ac && opt.sound !== 'off', now: () => gnow(), layout: () => layout(), song: n => songOf(n), rev: () => REV() });
/* 歌の読み上げ（js/game-voice.js） */
const yomi = gameVoice({ ask: quizAsk, ctx: () => ac, out: () => master, on: () => soundOn() && opt.voice !== 'off' });
// [ファイル名, 音量]
const FILE_SND = { applause: ['applause', .8], clapM: ['middle-applause', 1.1], clapB: ['big-applause', .5], aww: ['crowd-disappointment', .85], swing: ['swing', .7], bird: ['uguisu', .35], bird2: ['mejiro', .35], charge: ['charge', .8], victory: ['victory', 1], wind: ['strong-wind', .3] };
const fileBuf = {};
let filesLoaded = false;
function loadFiles() {
  if (filesLoaded || !ac || opt.sound !== 'on') return;
  filesLoaded = true;
  Object.entries(FILE_SND).forEach(([k, [f]]) => {
    fetch(`sound/${f}.mp3?20261219-01`).then(r => r.arrayBuffer()).then(a => ac.decodeAudioData(a)).then(buf => { fileBuf[k] = buf; }).catch(() => {});
  });
}
// dur（秒）をわたすと、その長さで（最後の .8 秒で小さくして）止める
function playFile(k, { vol = 1, dur = 0, rate = 1 } = {}) {
  if (!soundOn()) return true;
  if (!fileBuf[k]) return false;
  const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime, v = FILE_SND[k][1] * vol;
  s.buffer = fileBuf[k]; s.playbackRate.value = rate; g.gain.setValueAtTime(v, t);
  s.connect(g); g.connect(master); s.start(t);
  if (dur) { g.gain.setValueAtTime(v, t + Math.max(0, dur - .8)); g.gain.linearRampToValueAtTime(0, t + dur); s.stop(t + dur + .05); }
  return true;
}
function tone(freq, dur, { type = 'square', vol = .12, at = 0, to = null } = {}) {
  if (!soundOn()) return;
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02);
}
// 打つ音：短く高い音がすぐ消える（ドライバーは「カーン」、アイアンは「カッ」、パターは「コツン」）
function ping(freq, dur, vol, at = 0) {
  if (!soundOn()) return;
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * .82, t + dur);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02);
}
function noise(dur, { vol = .2, at = 0, freq = 1200, q = .8, to = null, attack = .005, type = 'bandpass' } = {}) {
  if (!soundOn()) return;
  const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.linearRampToValueAtTime(0, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + .02);
}
const notes = (list, step, opts = {}) => list.forEach((f, i) => f && tone(f, step * .95, { ...opts, at: (opts.at || 0) + i * step }));
const SND = {
  select: () => tone(1320, .05, { vol: .08 }),
  ok: () => { tone(988, .07, { vol: .1 }); tone(1319, .07, { vol: .1, at: .07 }); tone(1976, .14, { vol: .08, at: .14 }); },
  ng: () => tone(160, .3, { vol: .12 }),
  tick: () => tone(1760, .03, { vol: .06 }),
  swing: () => { if (!playFile('swing')) noise(.35, { vol: .16, freq: 500, to: 2400, q: 1.4, attack: .2 }); },
  hit: (club, miss) => {
    if (club === 'putter') { ping(1100, .09, .35); ping(2300, .04, .12); return; }
    const f = club === 'driver' ? 2100 : club === 'iron' ? 1500 : 1250, v = miss === 'top' || miss === 'duff' ? .25 : .5;
    ping(f, club === 'driver' ? .22 : .12, v); ping(f * 1.9, .06, v * .35); noise(.05, { vol: .35, freq: 3500, q: .7 });
    if (miss === 'duff') noise(.18, { vol: .3, freq: 300, q: .6, type: 'lowpass' });
  },
  land: () => noise(.1, { vol: .18, freq: 260, q: .7, type: 'lowpass' }),
  sand: () => noise(.35, { vol: .3, freq: 2200, q: .5, attack: .01 }),
  splash: () => { tone(620, .18, { type: 'sine', vol: .2, to: 180 }); noise(.7, { vol: .3, freq: 900, to: 260, q: .6 }); },
  tree: () => { noise(.3, { vol: .25, freq: 1800, q: .4 }); noise(.12, { vol: .2, freq: 500, q: .8, at: .08 }); },
  cup: () => { ping(1500, .12, .35); ping(2250, .1, .2, .05); tone(420, .12, { type: 'sine', vol: .25, at: .12, to: 300 }); },
  tap: () => { ping(1100, .07, .25); },
  ooh: () => noise(1.3, { vol: .12, freq: 700, q: .5, attack: .3 }),
  clap: lv => { if (lv >= 2) { if (!playFile('clapB', { dur: 4 })) playFile('applause'); } else if (lv === 1) { if (!playFile('clapM', { dur: 3 })) playFile('applause'); } else playFile('applause', { vol: .7, dur: 3 }); },
  aww: () => playFile('aww', { dur: 3 }),
  bird: () => playFile(Math.random() < .5 ? 'bird' : 'bird2', { dur: 4.5 }),
  fanfare: () => { notes([523, 659, 784, 1047, 0, 784, 1047, 1319], .1, { vol: .12 }); notes([262, 330, 392, 523, 0, 392, 523, 659], .1, { vol: .07, type: 'triangle' }); },
  chime: () => notes([784, 988, 1175], .09, { vol: .1, type: 'triangle' }),
  down: () => notes([523, 415, 330], .1, { vol: .1, type: 'triangle' }),
  lose: () => notes([392, 370, 349, 330, 0, 262], .2, { vol: .1, type: 'triangle' }),
  win: () => { notes([523, 523, 523, 659, 0, 587, 659, 0, 784, 784, 1047], .12, { vol: .12 }); notes([262, 0, 262, 330, 0, 294, 330, 0, 392, 392, 523], .12, { vol: .07, type: 'triangle' }); },
  // ドラコン：芯でとらえた低い響き・風を切って飛ぶ音・力をためる・旗がはためく・ホールインワン
  boom: v => { noise(.4, { vol: .5 * v, freq: 130, to: 50, q: .5, type: 'lowpass' }); noise(.12, { vol: .3 * v, freq: 2600, to: 900, q: .5 }); },
  fly: s => { noise(s, { vol: .1, freq: 1500, to: 420, q: .8, attack: .15 }); playFile('wind', { dur: s }); },
  charge: () => playFile('charge'),
  flap: s => { for (let i = 0; i < s * 9; i++) noise(.09, { vol: .22 * (1 - i / (s * 11)), freq: 480 + (i % 3) * 160, q: .6, at: i / 9, type: 'lowpass' }); },
  victory: () => { if (!playFile('victory')) SND.win(); },
  fire: () => noise(.5, { vol: .18, freq: 400, to: 120, q: .7 }),
  gust: s => noise(1.6, { vol: Math.min(.12, .02 + s * .015), freq: 500, to: 900, q: .4, attack: .5 }),
};
// 音でエラーが起きても、ゲームは止めない
Object.keys(SND).forEach(k => { const f = SND[k]; SND[k] = (...a) => { try { return f(...a); } catch (e) { console.warn('sound', k, e); } }; });

/* ── 3D ── */
let renderer = null, scene = null, camera = null, ball = null, ballShadow = null, trail = [], teePeg = null;
const mats = {};
const figs = { panda: null, lion: null };   // { f, act, sp }
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, p) => a + (b - a) * p;
const ease = p => 1 - (1 - p) * (1 - p);
const easeIO = p => (p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
const clamp01 = p => Math.max(0, Math.min(1, p));
// コースの座標 → 3D の点
let HOLE = null;   // いまのホール（core の HOLES の1つ）
const hAt = (x, y) => C.heightAt(HOLE, x, y);
const W3 = (x, y, up = 0) => v3(x, hAt(x, y) + up, -y);
const BALL_R = .1;

/* キャラクター（2頭身のマスコット。かるたラグビーの選手と同じ作り）。ポロシャツ（パンダは赤、ライオンは青）・白い襟・長ズボン・白いゴルフシューズ。
   腕は肩・ひじ・手首の2節。クラブを持つときは、先にクラブの位置を決めて、両手がグリップに届くように腕を曲げる（gripHands）。前は +z、打つ向きは +x（左手＝armR の側） */
const HIP = .41, THIGH = .18, SHIN = .18, ANKLE = HIP - THIGH - SHIN, ARM = .42, HEAD_R = .37;   // 足首の高さ ANKLE まで、ももとすねは同じ長さ
const GEO = {};
function geos() {
  if (GEO.thigh) return GEO;
  const R = HEAD_R;
  const tail = new THREE.CatmullRomCurve3([[0, 0, 0], [.04, -.06, -.1], [.12, -.04, -.22], [.2, .06, -.27], [.24, .16, -.26]].map(p => new THREE.Vector3(...p)));
  Object.assign(GEO, {
    thigh: new THREE.CapsuleGeometry(.095, .1, 8, 18), shin: new THREE.CapsuleGeometry(.078, .1, 8, 18), knee: new THREE.SphereGeometry(.09, 18, 12), joint: new THREE.SphereGeometry(.09, 16, 12),
    pelvis: new THREE.SphereGeometry(.2, 28, 16), round: new THREE.SphereGeometry(1, 24, 16), body: new THREE.CapsuleGeometry(.218, .06, 8, 32),
    sleeveRing: new THREE.TorusGeometry(.076, .02, 10, 26), collar: new THREE.TorusGeometry(.12, .032, 10, 28),
    head: new THREE.SphereGeometry(R, 40, 28),
    tail: new THREE.TubeGeometry(tail, 24, .026, 10), tailTip: new THREE.SphereGeometry(.065, 16, 12), pandaTail: new THREE.SphereGeometry(.07, 16, 12),
    shorts: new THREE.CylinderGeometry(.218, .205, .11, 32), belt: new THREE.CylinderGeometry(.222, .222, .035, 32),
    shaft: new THREE.CylinderGeometry(.011, .014, 1, 12), grip: new THREE.CylinderGeometry(.024, .019, .31, 14),
  });
  return GEO;
}
const SHIRT = { panda: 0xd42a3c, lion: 0x2a5cc8 }, TEAM_CSS = { panda: '#2f9e5a', lion: '#f08a1c' };
const _inv = new THREE.Matrix4(), _mm = new THREE.Matrix4();
function bake(group, { shadow = true } = {}) {
  group.updateMatrixWorld(true); _inv.copy(group.matrixWorld).invert();
  const by = new Map();
  group.traverse(o => { if (o.isMesh) { _mm.multiplyMatrices(_inv, o.matrixWorld); const g = o.geometry.clone(); g.applyMatrix4(_mm); if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(g); } });
  [...group.children].forEach(c => group.remove(c));
  by.forEach((list, mat) => { const m = new THREE.Mesh(mergeGeometries(list, false), mat); m.castShadow = shadow && !mat.isMeshBasicMaterial; group.add(m); list.forEach(g => g.dispose()); });
}
const _Z = new THREE.Vector3(0, 0, 1), _DN = new THREE.Vector3(0, -1, 0), _UP = new THREE.Vector3(0, 1, 0);
function onFace(parent, dir, depth) { const n = new THREE.Vector3(...dir).normalize(), g = new THREE.Group(); g.position.copy(n).multiplyScalar(depth); g.quaternion.setFromUnitVectors(_Z, n); parent.add(g); return g; }
function part(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m); return m; }
function eye(parent, dir, depth, s, whiteRatio = 1) {
  const g = onFace(parent, dir, depth), U = GEO.round;
  part(g, U, mats.eyeWhite, 0, 0, 0, s * whiteRatio, s * 1.12 * whiteRatio, s * .42);
  part(g, U, mats.iris, 0, -s * .04, s * .16, s * .78, s * .9, s * .34);
  part(g, U, mats.pupil, 0, -s * .06, s * .3, s * .42, s * .5, s * .22);
  part(g, U, mats.shine, s * .26, s * .3, s * .44, s * .26, s * .28, s * .08);
  part(g, U, mats.shine, -s * .22, -s * .3, s * .42, s * .13, s * .13, s * .05);
  return g;
}
function brow(parent, sgn, dir, depth, mat, len = .075) {
  const g = onFace(parent, dir, depth), b = part(g, GEO.round, mat, 0, 0, 0, len, .016, .02);
  b.rotation.z = sgn * .38; b.userData.sgn = sgn; return g;
}
function smile(parent, dir, depth, w = .045) {
  const g = onFace(parent, dir, depth), m = new THREE.Mesh(new THREE.TorusGeometry(w, .007, 6, 16, Math.PI * .8), mats.mouth);
  m.rotation.z = Math.PI + Math.PI * .1; g.add(m); return g;
}
/* ミトンの手：いくつかの丸い棒をなめらかにつないだ、ひとつながりの形。
   クラブは x 軸（＋がヘッドの側）を通る。y 軸＝ひじの側に手のひら。手前（左右で z が反対）に親指がクラブを横切ってのり、下側に指のふくらみ、指先はクラブの裏から回る。
   手首の向き（腕が手に入る角度 MIT_A）ごとの形を先に作っておき、bendArm でその間をつなぐ。こうすると、どのポーズでも腕と手の間に継ぎ目が出ない */
const PALM = { y: .044, z: .006, r: .055 }, MIT_A = [-80, -55, -30, -5, 20, 45, 70].map(a => a * Math.PI / 180), MIT_W = 44, MIT_H = 32;
function mittenShapes() {
  if (GEO.mit) return GEO.mit;
  const V = (x, y, z) => new THREE.Vector3(x, y, z), ab = V(), ap = V(), d = V(), q = V(), C0 = V(.006, .026, -.02), e = .0015;
  const bar = (p, [a, b, r]) => { ab.subVectors(b, a); ap.subVectors(p, a); return ap.addScaledVector(ab, -clamp01(ap.dot(ab) / ab.lengthSq())).length() - r; };
  const join = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k / 4; };
  const dirs = new THREE.SphereGeometry(1, MIT_W, MIT_H).attributes.position;
  GEO.mit = MIT_A.map(th => {
    const w = V(Math.sin(th), Math.cos(th), -PALM.z / .2).normalize(), C = V(0, PALM.y, PALM.z);
    const arm = [C, C.clone().addScaledVector(w, .055), PALM.r];
    const fist = [V(.032, .054, -.06), V(.034, .012, -.062), .057], tips = [V(-.01, -.036, -.018), V(.026, -.036, -.018), .03];
    const thumb = [C.clone().addScaledVector(w, .02).add(V(.004, 0, .02)), V(.02, -.034, .026), .029];
    const sdf = p => join(join(join(bar(p, arm), bar(p, fist), .035), bar(p, tips), .03), bar(p, thumb), .012);
    const P = new Float32Array(dirs.count * 3), N = new Float32Array(dirs.count * 3);
    for (let i = 0; i < dirs.count; i++) {
      d.fromBufferAttribute(dirs, i).normalize(); let r = .2;
      for (let n = 0; n < 60; n++) { const v = sdf(q.copy(C0).addScaledVector(d, r)); if (v < .0004) break; r -= v * .8; }
      q.copy(C0).addScaledVector(d, r); q.toArray(P, i * 3);
      const gr = ['x', 'y', 'z'].map(ax => { q[ax] += e; const a = sdf(q); q[ax] -= 2 * e; const b = sdf(q); q[ax] += e; return a - b; });
      d.set(...gr).normalize().toArray(N, i * 3);
    }
    return { P, N };
  });
  return GEO.mit;
}
const _hw = new THREE.Vector3(), _hq = new THREE.Quaternion();
// 手の形を、手首の向き th に合わせる（左手 side 1、右手 side -1 は z を裏返す）
function shapeHand(mesh, th, side) {
  const K = mittenShapes(), n = K.length - 1; let i = 0; while (i < n - 1 && th > MIT_A[i + 1]) i++;
  const t = clamp01((th - MIT_A[i]) / (MIT_A[i + 1] - MIT_A[i])), a = K[i], b = K[i + 1], g = mesh.geometry.attributes, W = MIT_W + 1;
  for (let r = 0; r <= MIT_H; r++) for (let c = 0; c < W; c++) {
    const k = (r * W + c) * 3, m = (r * W + (side > 0 ? c : MIT_W - c)) * 3;
    for (let j = 0; j < 3; j++) { const f = j === 2 ? side : 1; g.position.array[k + j] = f * lerp(a.P[m + j], b.P[m + j], t); g.normal.array[k + j] = f * lerp(a.N[m + j], b.N[m + j], t); }
  }
  g.position.needsUpdate = g.normal.needsUpdate = true;
}
// ゴルフクラブ：原点がグリップの端。下（−y）へのび、先にヘッド（クラブごとに形がちがう）。打つ向き（+x）に顔、つま先は前（+z）
function makeClub() {
  const G = geos(), grp = new THREE.Group();
  const add = (parent, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m; };
  add(grp, G.grip, mats.gripM, 0, -.155, 0);
  const shaft = add(grp, G.shaft, mats.steel, 0, 0, 0), heads = {}, box = new THREE.BoxGeometry(1, 1, 1);
  const hd = k => { const g = new THREE.Group(); grp.add(g); heads[k] = g; return g; };
  let g = hd('driver'); add(g, G.round, mats.dHead, -.03, 0, .05, .075, .05, .1); add(g, G.joint, mats.dHead, 0, .035, 0, .22, .45, .22);
  g = hd('iron'); add(g, box, mats.steelHead, 0, -.005, .05, .028, .068, .115);
  g = hd('wedge'); add(g, box, mats.steelHead, 0, -.005, .045, .034, .078, .1).rotation.z = .35;
  g = hd('putter'); add(g, box, mats.steelHead, 0, -.01, .05, .05, .04, .13);
  grp.userData = { shaft, heads };
  return grp;
}
function clubLen(f, L) {
  const { shaft, heads } = f.club.userData; shaft.scale.y = L; shaft.position.y = -L / 2;
  Object.values(heads).forEach(h => { h.position.y = -L; h.rotation.x = LIE; });
}
function setClub(f, k) {
  const { heads } = f.club.userData; Object.entries(heads).forEach(([kk, g]) => { g.visible = kk === k; });
  f.clubKey = k;
}
function figure(sp) {
  const P = sp === 'panda';
  const G = geos(), R = HEAD_R, add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const root = new THREE.Group(), hip = new THREE.Group(); hip.position.y = HIP; root.add(hip);
  const shirt = mats.shirt[sp], pants = mats.pants[sp], skin = P ? mats.pandaB : mats.lion;
  const leg = x => {
    const thigh = new THREE.Group(); thigh.position.set(x, 0, 0); hip.add(thigh); add(thigh, G.thigh, pants, 0, -.08);
    const knee = new THREE.Group(); knee.position.y = -THIGH; thigh.add(knee);
    add(knee, G.knee, pants); add(knee, G.shin, pants, 0, -.08);
    const foot = new THREE.Group(); foot.position.y = -SHIN; knee.add(foot);   // 足首：かかとを上げたり、足の裏を地面につけたままひざを曲げたりできる
    add(foot, G.round, mats.shoe, 0, -ANKLE + .045, .045).scale.set(.088, .056, .14);   // 白いゴルフシューズ
    add(foot, G.round, mats.sole[sp], 0, -ANKLE + .012, .045).scale.set(.083, .018, .135);
    return [thigh, knee, foot];
  };
  const [legL, kneeL, footL] = leg(-.11), [legR, kneeR, footR] = leg(.11);
  const torso = new THREE.Group(); hip.add(torso);
  add(torso, G.body, shirt, 0, .22);
  add(hip, G.pelvis, pants, 0, -.01).scale.set(1, .56, .86);
  add(torso, G.shorts, pants, 0, .07);
  add(torso, G.belt, mats.belt, 0, .125);
  add(torso, G.collar, mats.collar, 0, .44).rotation.x = Math.PI / 2;
  [-1, 1].forEach(s => { const fl = add(torso, G.round, mats.collar, s * .05, .42, .15); fl.scale.set(.05, .03, .02); fl.rotation.z = s * .5; });   // 襟の先
  if (P) add(hip, G.pandaTail, mats.pandaW, 0, .03, -.2);
  else { const tl = new THREE.Group(); tl.position.set(0, .04, -.19); hip.add(tl); add(tl, G.tail, mats.lion); add(tl, G.tailTip, mats.mane[0], .24, .17, -.26); }
  const head = new THREE.Group(); head.position.y = .46 + R * .8; torso.add(head);
  const face = new THREE.Group(); head.add(face);
  const brows = [], bw = new THREE.Group(); head.add(bw);
  const U = G.round;
  if (P) {
    part(face, G.head, mats.pandaW, 0, 0, 0, 1.06, .97, 1);
    [-1, 1].forEach(s => {
      part(face, U, mats.pandaB, s * R * .78, R * .76, -.03, .13, .13, .085);
      const pg = onFace(face, [s * .4, -.02, 1], R * .93); const pt = part(pg, U, mats.pandaB, 0, 0, 0, .088, .12, .03); pt.rotation.z = s * .55;
      eye(face, [s * .4, -.0, 1], R * .985, .064, .95);
      brows.push(brow(bw, s, [s * .36, .42, 1], R * .985, mats.pandaB, .06).children[0]);
      part(onFace(face, [s * .62, -.36, 1], R * .9), U, mats.cheek, 0, 0, 0, .055, .032, .02);
    });
    part(onFace(face, [0, -.3, 1], R * .9), U, mats.pandaW, 0, 0, 0, .11, .075, .06);
    part(onFace(face, [0, -.2, 1], R * .99), U, mats.pandaB, 0, 0, 0, .05, .033, .03);
    smile(face, [0, -.34, 1], R * 1.0, .035);
  } else {
    part(face, G.head, mats.lion, 0, 0, 0, 1.04, .98, 1);
    part(face, U, mats.mane[1], 0, .03, -.15, R * 1.18, R * 1.16, R * .95);
    const ring = (n, rr, z, sz, mats2, off = 0) => { for (let k = 0; k < n; k++) { const a = (k + off) / n * Math.PI * 2, r = rr * (1 + (k % 3 === 0 ? .04 : 0)); part(face, U, mats2[k % mats2.length], Math.cos(a) * r * 1.05, Math.sin(a) * r, z, sz * (k % 2 ? .92 : 1.05)); } };
    ring(16, R * 1.02, -.02, .105, [mats.mane[0], mats.mane[2], mats.mane[1]]);
    ring(14, R * 1.2, -.12, .115, [mats.mane[1], mats.mane[0]], .5);
    [-1, 1].forEach(s => {
      const eg = onFace(face, [s * .66, .8, .25], R * 1.02); part(eg, U, mats.lion, 0, 0, 0, .075, .075, .05); part(eg, U, mats.earIn, 0, 0, .028, .045, .045, .025);
      eye(face, [s * .36, .06, 1], R * .955, .07, .88);
      brows.push(brow(bw, s, [s * .36, .38, 1], R * .99, mats.browL, .065).children[0]);
      part(onFace(face, [s * .17, -.3, 1], R * .96), U, mats.muzzle, 0, 0, 0, .07, .055, .04);
      part(onFace(face, [s * .6, -.3, 1], R * .9), U, mats.cheek, 0, 0, 0, .05, .03, .02);
    });
    part(onFace(face, [0, -.42, 1], R * .93), U, mats.muzzle, 0, 0, 0, .055, .04, .035);
    part(onFace(face, [0, -.18, 1], R * 1.0), U, mats.noseL, 0, 0, 0, .048, .032, .03);
    smile(face, [0, -.33, 1], R * 1.04, .032);
  }
  bake(face);
  // 腕：sw（肩の高さ）の中に。肩の白いふち・手まで1本につながった腕（bendArm で毎回曲げる）・手（にぎった形。クラブは手の x 軸の向きに通る）
  const sw = new THREE.Group(); sw.position.y = .34; torso.add(sw);
  const limb = x => {
    const p = new THREE.Group(); p.position.set(x, 0, 0); sw.add(p);
    add(p, G.joint, shirt); add(p, G.sleeveRing, mats.collar, 0, -.06).rotation.x = Math.PI / 2;
    const tube = add(p, new THREE.CylinderGeometry(1, 1, 1, 18, 14, true), skin); tube.frustumCulled = false;
    const el = new THREE.Group(); p.add(el);
    const hand = new THREE.Group(); el.add(hand);
    const mit = add(hand, new THREE.SphereGeometry(1, MIT_W, MIT_H), skin); mit.frustumCulled = false;
    p.userData = { tube, el, hand, mit, len: 0, side: Math.sign(x) };
    armLen(p, ARM / 2);
    return p;
  };
  const armL = limb(-.235), armR = limb(.235);
  const club = makeClub(); root.add(club);
  scene.add(root);
  const f = { root, hip, torso, head, legL, legR, kneeL, kneeR, footL, footR, armL, armR, sw, club, grip: { H: v3(0, 0, 0), D: v3(0, -1, 0), L: .6 }, brows, t: Math.random() * 10, sp, yaw: 0 };
  setClub(f, 'driver');
  return f;
}
// 腕の長さ：上腕と前腕を同じ長さ h にする
function armLen(arm, h) {
  const u = arm.userData; u.len = h; u.el.position.y = -h; u.hand.position.y = -h;
}
// 肩 → ひじ → 手首を1本の曲線（3次ベジェ。制御点は、どちらもひじの近く）でつなぎ、腕の形をその曲線に沿わせる。ひじで曲がって見えて、継ぎ目は出ない
const ELBOW = .8;   // 1に近いほど、ひじで急に曲がる
const ARM_R = [.07, .07, PALM.r - .001];   // 太さ：肩・ひじ・手首
const _b1 = new THREE.Vector3(), _b2 = new THREE.Vector3(), _bt = new THREE.Vector3(), _bu = new THREE.Vector3(), _bw = new THREE.Vector3();
function bendArm(arm) {
  const { tube, el, hand, mit, side, len } = arm.userData, P = tube.geometry.attributes.position, N = tube.geometry.attributes.normal, seg = 18, rows = 14;
  _b1.set(0, -len, 0); _b2.set(0, PALM.y, PALM.z * side).applyQuaternion(hand.quaternion).add(hand.position).applyQuaternion(el.quaternion).add(_b1);   // 手のひらの中心まで（同じ太さの丸につながるので継ぎ目が出ない）
  _hw.copy(_b1).sub(_b2).applyQuaternion(_hq.copy(el.quaternion).multiply(hand.quaternion).invert()); shapeHand(mit, Math.atan2(_hw.x, _hw.y), side);
  for (let r = 0; r <= rows; r++) {
    const t = r / rows, k = 1 - t, R = k * k * ARM_R[0] + 2 * k * t * ARM_R[1] + t * t * ARM_R[2];
    const b1 = 3 * k * k * t * ELBOW + 3 * k * t * t * ELBOW, b2 = 3 * k * t * t * (1 - ELBOW) + t * t * t;
    const d1 = 3 * k * k * ELBOW - 3 * t * t * ELBOW, d2 = 6 * k * t * (1 - ELBOW) + 3 * t * t * ELBOW;
    _bt.copy(_b1).multiplyScalar(d1).addScaledVector(_b2, d2).normalize();   // 曲線の向き
    _bu.set(1, 0, 0).addScaledVector(_bt, -_bt.x).normalize(); _bw.crossVectors(_bt, _bu);
    const cx = b1 * _b1.x + b2 * _b2.x, cy = b1 * _b1.y + b2 * _b2.y, cz = b1 * _b1.z + b2 * _b2.z;
    for (let i = 0; i <= seg; i++) {
      const a = -i / seg * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), n = r * (seg + 1) + i, nx = _bu.x * c + _bw.x * q, ny = _bu.y * c + _bw.y * q, nz = _bu.z * c + _bw.z * q;
      N.setXYZ(n, nx, ny, nz); P.setXYZ(n, cx + nx * R, cy + ny * R, cz + nz * R);
    }
  }
  P.needsUpdate = N.needsUpdate = true;
}
const BALL_OFF = v3(.2, 0, .69);   // ボールの位置（キャラクターから見て）
const HANDS = .155;                // グリップの端から、両手のまん中まで
/* ── ポーズ（かるたラグビーと同じ書き方） ── */
function browSad(f, q) { if (f.brows) f.brows.forEach(b => { const g = b.userData.sgn; b.rotation.z = g * (.38 - .72 * q); b.position.y = .012 * q; }); }
function poseReset(f) {
  f.hip.position.y = HIP; f.hip.rotation.set(0, 0, 0); f.torso.rotation.set(0, 0, 0); f.sw.rotation.set(0, 0, 0);
  [f.legL, f.legR, f.armL, f.armR].forEach(l => { l.rotation.order = 'XYZ'; l.rotation.set(0, 0, 0); });
  [f.armL, f.armR].forEach(a => { const u = a.userData; armLen(a, ARM / 2); u.el.quaternion.identity(); u.hand.rotation.set(0, -Math.PI / 2, 0); });   // 手をおろすと親指は前
  [f.kneeL, f.kneeR, f.footL, f.footR].forEach(l => l.rotation.set(0, 0, 0)); f.hip.position.x = f.hip.position.z = 0; f.root.position.y = f.ground || 0;
  f.head.rotation.set(0, 0, 0); f.sw.position.y = .34;
  browSad(f, 0);
}
/* 足の裏を地面につけたまま、腰の位置に合わせてひざを曲げる。x・z：足の位置（体から見て）、yaw：つま先の向き、heel：かかとの上がり（ラジアン。つま先が支点）、lift：足ごと持ち上げる高さ */
const _la = new THREE.Vector3(), _lb = new THREE.Vector3(), _lq = new THREE.Quaternion(), _lh = new THREE.Quaternion(), _lf = new THREE.Quaternion(), _le = new THREE.Euler(0, 0, 0, 'YXZ'), TOE = .13;
function plantLeg(f, side, { x = .13, z = 0, yaw = .25, heel = 0, lift = 0 } = {}) {
  const [thigh, knee, foot] = side > 0 ? [f.legR, f.kneeR, f.footR] : [f.legL, f.kneeL, f.footL];
  _lf.setFromEuler(_le.set(heel, side * yaw, 0));
  // 足首の位置：つま先を地面に置いて、かかとを上げた分だけ動く
  _la.set(0, ANKLE, -TOE).applyQuaternion(_lf); _lb.set(0, 0, TOE).applyAxisAngle(_UP, side * yaw);
  _la.add(_lb); _la.x += side * x; _la.z += z; _la.y += lift;
  _lh.copy(f.hip.quaternion).invert(); _la.sub(f.hip.position).applyQuaternion(_lh).sub(thigh.position);
  const d = Math.min(_la.length(), THIGH + SHIN - .001), n = _la.normalize(), bend = Math.sqrt(Math.max(0, THIGH * THIGH - d * d / 4));
  const pole = _lb.set(side * .35, .1, 1).applyQuaternion(_lh); pole.addScaledVector(n, -pole.dot(n)).normalize();
  const K = pole.multiplyScalar(bend).addScaledVector(n, d / 2), A = n.multiplyScalar(d).sub(K).normalize();   // ひざの位置・すねの向き
  thigh.quaternion.setFromUnitVectors(_DN, K.normalize());
  knee.quaternion.setFromUnitVectors(_DN, A.applyQuaternion(_lq.copy(thigh.quaternion).invert()));
  foot.quaternion.copy(_lq.copy(f.hip.quaternion).multiply(thigh.quaternion).multiply(knee.quaternion).invert()).multiply(_lf);
}
const plant = (f, o) => { plantLeg(f, -1, o); plantLeg(f, 1, o); };
/* スイングの動き。p（時間 0〜1）ごとの姿：
   [p, 両手のまん中 x, y, z, クラブの向き x, y, z, 上体のひねり, 腰のひねり, 前かがみ, 顔の左右, 顔の上下, 右足のかかと, クラブの長さの倍率（フィニッシュで背中側からヘッドがのぞくように少しのばす）]
   .55＝トップ、.66＝インパクト、1＝フィニッシュ。間はなめらかにつなぐ（はじめ・トップ・おわりで止まる） */
const HEAD_AT = v3(.05, .05, .68), HAND_AT = v3(.01, .4, .39);   // 構え：ヘッドと両手の位置
const _a0 = HEAD_AT.clone().sub(HAND_AT), CLUB_L = _a0.length() + HANDS; _a0.normalize();
const LIE = Math.atan2(_a0.z, -_a0.y);   // 構えたとき、ヘッドの底が地面と平らになる角度
const SWING = [
  [0, HAND_AT.x, HAND_AT.y, HAND_AT.z, _a0.x, _a0.y, _a0.z, 0, 0, .25, 0, .12, 0, 1],
  [.17, -.2, .42, .38, -.75, -.45, .42, -.36, -.08, .34, .3, .2, 0, 1],
  [.34, -.4, .54, .32, -.85, .35, .25, -.7, -.16, .34, .6, .2, 0, 1],
  [.55, -.5, .72, .26, .08, 1, .0, -.95, -.24, .34, .85, .16, 0, 1],
  [.615, -.16, .44, .38, -.8, -.5, .3, -.35, -.02, .34, .3, .2, .05, 1],
  [.66, .04, .46, .39, _a0.x, _a0.y, _a0.z, .08, .1, .34, -.12, .2, .15, 1],
  [.72, .25, .46, .38, .8, -.2, .3, .3, .2, .28, -.3, .16, .35, 1],
  [.80, .44, .66, .34, .6, .75, -.15, .42, .3, .2, -.5, .08, .65, 1],
  [.89, .47, .78, .32, .0, .35, -.9, .52, .38, .12, -.75, 0, .9, 1.12],
  [1, .41, .82, .27, -.53, -.22, -.81, .55, .42, .08, -.9, -.02, 1, 1.62],
];
// 体重の移動：[p, 腰の左右（＋が打つ向き）, 腰の沈み, 左足のかかとの浮き]
const WEIGHT = [[0, 0, .075, 0], [.34, -.05, .07, .15], [.55, -.075, .075, .5], [.615, .0, .105, 0], [.66, .05, .06, 0], [.8, .1, .03, 0], [1, .125, .025, 0]];
function weightAt(p) {
  let i = 1; while (i < WEIGHT.length - 1 && WEIGHT[i][0] < p) i++;
  const a = WEIGHT[i - 1], b = WEIGHT[i], t = easeIO(clamp01((p - a[0]) / (b[0] - a[0])));
  return [1, 2, 3].map(j => lerp(a[j], b[j], t));
}
const STOPS = new Set([0, .55, 1]);
const SLOPE = SWING.map((k, i) => k.map((v, j) => (j === 0 || STOPS.has(k[0]) ? 0 : (SWING[i + 1][j] - SWING[i - 1][j]) / (SWING[i + 1][0] - SWING[i - 1][0]))));
function swingAt(p) {
  let i = 1; while (i < SWING.length - 1 && SWING[i][0] < p) i++;
  const a = SWING[i - 1], b = SWING[i], h = b[0] - a[0], t = clamp01((p - a[0]) / h), t2 = t * t, t3 = t2 * t;
  return a.map((v, j) => (2 * t3 - 3 * t2 + 1) * v + (t3 - 2 * t2 + t) * h * SLOPE[i - 1][j] + (3 * t2 - 2 * t3) * b[j] + (t3 - t2) * h * SLOPE[i][j]);
}
function setSwing(f, k) {
  // 腰：構えでひざを曲げて落とし、トップで右足（奥）に乗り、切り返しでさらに沈んで、打つときに伸び上がりながら左足へ乗りきる
  const [sx, dip, kick] = weightAt(k[0]);
  f.hip.position.set(sx, HIP - dip, -.03 * (1 - k[12])); f.hip.rotation.y = k[8];
  f.torso.rotation.set(k[9], k[7], 0); f.head.rotation.set(k[11], k[10], 0);
  plantLeg(f, 1, { x: .15, yaw: .35, heel: kick * .5 });
  plantLeg(f, -1, { x: .15 - k[12] * .02, yaw: .2 - k[12] * 1.1, heel: k[12] * 1.15 });
  f.grip.H.set(k[1], k[2], k[3]); f.grip.D.set(k[4], k[5], k[6]).normalize(); f.grip.L = CLUB_L * k[13]; f.grip.bend = .1 * k[12];
  f.grip.fold = .12 * smoothBump(k[0], .12, .55, .66) + .05 * k[12];   // 奥の腕（右腕）は、トップでひじをたたむ
}
const smoothBump = (p, a, m, b) => (p <= a || p >= b ? 0 : easeIO(p < m ? (p - a) / (m - a) : (b - p) / (b - m)));
// 構え：ひざを軽く曲げ、上体を前に倒して、両手でクラブをにぎる。waggle で少しクラブを揺らす
function poseAddress(f, now, waggle = true, putt = false) {
  if (putt) { posePutt(f, waggle ? Math.sin(now / 340 + f.t) * .015 : 0); return; }
  poseReset(f); setSwing(f, SWING[0]);
  if (waggle) { const w = Math.sin(now / 340 + f.t) * .03; f.grip.D.x -= .03 + w; f.grip.D.normalize(); f.grip.H.x -= w * .3; f.hip.position.y += Math.sin(now / 700) * .004; }
}
// パター：肩を支点に、両手とクラブがいっしょに振り子で動く（a＝振りの角度）
const PUTT_TOP = v3(.02, .95, .2);
function posePutt(f, a) {
  poseReset(f); setSwing(f, SWING[0]);
  f.torso.rotation.set(.32, a * .35, 0); f.head.rotation.set(.22, -a * .35, 0);
  const tn = q => q.clone().sub(PUTT_TOP).applyAxisAngle(_Z, a).add(PUTT_TOP), H = tn(HAND_AT), E = tn(HEAD_AT);
  f.grip.H.copy(H); f.grip.D.copy(E.sub(H).normalize());
}
// スイング：p 0〜1。putt はパターの小さな振り子
const IMPACT = { full: .66, putt: .56 };
// 旗包みのスイング：トップで長くため、左足を高く上げて、ふみこんで一気に振りぬく。hit：打つ瞬間（時間の割合）
const SUPER = { top: .3, step: .66, hit: .78 };
function poseSuper(f, t) {
  const { top, step, hit } = SUPER, p = t < top ? .55 * easeIO(t / top) : t < step ? .55 : t < hit ? lerp(.55, IMPACT.full, ((t - step) / (hit - step)) ** 1.6) : lerp(IMPACT.full, 1, ease((t - hit) / (1 - hit)));
  poseReset(f); setSwing(f, swingAt(p));
  const up = t < step ? easeIO(clamp01((t - top) / .2)) : 1 - easeIO(clamp01((t - step) / (hit - step) * 1.5)), tr = t > top && t < step ? Math.sin(t * 260) * .006 : 0;
  f.hip.position.x -= .05 * up; f.hip.position.y += .02 * up; f.torso.rotation.y -= .12 * up; f.grip.H.x += tr; f.grip.H.y += tr;
  if (up > 0) { plantLeg(f, -1, { x: .1, yaw: .1 }); plantLeg(f, 1, { x: .16 - .02 * up, z: .06 * up, yaw: .35, lift: .2 * up, heel: .35 * up }); }
}
function poseSwing(f, p, putt = false, power = 1) {
  if (putt) {
    const amp = .1 + .2 * Math.min(1, power * 1.6);
    posePutt(f, p < .45 ? -amp * easeIO(p / .45) : p < .7 ? lerp(-amp, amp * 1.2, (p - .45) / .25) : amp * 1.2);
    return;
  }
  poseReset(f); setSwing(f, swingAt(p));
}
function poseStand(f, now) {   // 立って見る：クラブは持たない
  poseReset(f); const b = Math.sin(now / 520 + f.t) * .01;
  f.hip.position.y = HIP + b; f.armL.rotation.set(-.08, 0, -.12); f.armR.rotation.set(-.08, 0, .12);
  f.hip.position.y -= .02; plant(f, { x: .12 });
}
// 拍手：両手を胸の前で打ち合わせる
function poseClap(f, now) {
  poseReset(f); const s = Math.max(0, Math.sin(now / 85 + f.t));
  f.armL.rotation.set(-1.15, 0, .42 + .32 * s); f.armR.rotation.set(-1.15, 0, -(.42 + .32 * s));
  f.head.rotation.x = -.05; f.hip.position.y = HIP - .03 - .012 * s; plant(f, { x: .13 });
}
// 万歳（ライオンは手がたてがみに隠れないよう、腕を外・前へ出す。かるたフィギュアの maneArm と同じ）
const MANE_X = .55, MANE_Z = .4;
function maneArm(a, s) {
  const [x, y, z] = a, c = Math.cos(z), dx = Math.sin(z) * s, dy = -c * Math.cos(x), dz = -c * Math.sin(x);
  const w = Math.min(1, Math.max(0, (dy - .1) / .25)); if (!w || (dx >= MANE_X && dz >= MANE_Z)) return a;
  let nx = dx + w * Math.max(0, MANE_X - dx), nz = dz + w * Math.max(0, MANE_Z - dz), ny = Math.sqrt(Math.max(0, 1 - nx * nx - nz * nz));
  ny = Math.max(ny, Math.min(dy, .2)); const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
  const zz = Math.abs(z) > Math.PI / 2 ? Math.PI - Math.asin(nx) : Math.asin(nx), cc = Math.cos(zz);
  return [Math.atan2(-nz / cc, -ny / cc), y, s * zz];
}
function setArm(f, arm, r, s) { if (f.sp === 'lion') arm.rotation.set(...maneArm(r, s)); else arm.rotation.set(...r); }
function poseCheer(f, now) {
  poseReset(f); const j = Math.abs(Math.sin(now / 180 + f.t));
  f.root.position.y = (f.ground || 0) + j * .34; f.kneeL.rotation.x = f.kneeR.rotation.x = (1 - j) * .8; f.legL.rotation.x = f.legR.rotation.x = -(1 - j) * .4; f.footL.rotation.x = f.footR.rotation.x = -(1 - j) * .4 + j * .5;
  setArm(f, f.armL, [-2.95, 0, -.35 - j * .2], -1); setArm(f, f.armR, [-2.95, 0, .35 + j * .2], 1);
}
// ガッツポーズ：片手のこぶしを引く
function poseFist(f, now, t) {
  poseReset(f); const q = ease(Math.min(1, t * 3)), w = Math.sin(now / 120) * .05 * q;
  f.torso.rotation.x = .12 * q; f.hip.position.y = HIP - .02 - .07 * q; plant(f, { x: .12 + .05 * q });
  f.armR.rotation.set(-.95 * q + w, 0, .25); f.armR.userData.el.rotation.x = -1.7 * q; f.armL.rotation.set(-.2, 0, -.3); f.armL.userData.el.rotation.x = -1.1 * q;
}
// 肩を落とす：うなだれて、まゆは八の字
function poseSlump(f, now, t) {
  poseReset(f);
  const q = easeIO(Math.min(1, Math.max(0, t))), br = Math.sin(now / 560 + f.t) * .035 * q;
  browSad(f, q);
  f.hip.position.y = HIP - .015 - .06 * q; f.torso.rotation.x = .45 * q + br; f.head.rotation.x = .3 * q; plant(f, { x: .12 });
  f.sw.position.y = .34 - .1 * q + br * .4;
  f.armL.rotation.set(-.12 * q, 0, .1 * q); f.armR.rotation.set(-.12 * q, 0, -.1 * q);
}
// 歩く
function poseWalk(f, ph) {
  poseReset(f); const s = Math.sin(ph);
  f.root.position.y = (f.ground || 0) + Math.abs(Math.cos(ph)) * .03;
  f.legL.rotation.x = s * .6; f.legR.rotation.x = -s * .6; f.kneeL.rotation.x = .15 + .6 * Math.max(0, s); f.kneeR.rotation.x = .15 + .6 * Math.max(0, -s);
  f.armL.rotation.x = -s * .7; f.armR.rotation.x = s * .7;
}

// 両手でにぎる：クラブを f.grip の位置に置き、左手（armR）をグリップの端の側、右手（armL）をそのすぐ先に。ひじは下・外へ曲がる
const _NS = new THREE.Vector3(0, .8, .6), _gx = v3(0, 0, 0), _gy = v3(0, 0, 0), _gz = v3(0, 0, 0), _gm = new THREE.Matrix4(), _gq = new THREE.Quaternion();
function gripHands(f) {
  const { H, D, L } = f.grip;
  if (f.sp === 'lion') { const q = clamp01((H.y - .42) / .3); H.x *= 1 + .1 * q; H.z += .07 * q; }   // たてがみに手がかくれないように
  f.club.position.copy(H).addScaledVector(D, -HANDS); clubLen(f, L);
  _gx.crossVectors(_NS, D).normalize(); _gy.copy(D).negate(); _gz.crossVectors(_gx, _gy);
  f.club.quaternion.setFromRotationMatrix(_gm.makeBasis(_gx, _gy, _gz));
  f.root.updateMatrixWorld(true);
  [[f.armR, HANDS - .057], [f.armL, HANDS + .057]].forEach(([arm, k]) => {
    const u = arm.userData, T = f.sw.worldToLocal(f.club.localToWorld(v3(0, -k, 0))).sub(arm.position), d = T.length(), h = Math.max(ARM / 2, d * (.504 + (arm === f.armR ? f.grip.bend || 0 : f.grip.fold || 0))), n = T.clone().normalize();
    const pole = v3(u.side * .6, -1, -.25); pole.addScaledVector(n, -pole.dot(n)).normalize();
    const E = n.multiplyScalar(d / 2).addScaledVector(pole, Math.sqrt(h * h - d * d / 4));
    armLen(arm, h);
    arm.quaternion.setFromUnitVectors(_DN, E.clone().normalize());
    u.el.quaternion.setFromUnitVectors(_DN, T.sub(E).normalize().applyQuaternion(_gq.copy(arm.quaternion).invert()));
    // 手：クラブの軸をにぎる向きに（指は前腕の反対側に巻く）
    arm.updateWorldMatrix(false, true); u.el.getWorldQuaternion(_gq).invert();
    const X = v3(0, -1, 0).transformDirection(f.club.matrixWorld).applyQuaternion(_gq), Y = v3(0, 1, 0); Y.addScaledVector(X, -Y.dot(X)).normalize();
    u.hand.quaternion.setFromRotationMatrix(_gm.makeBasis(X, Y, v3(0, 0, 0).crossVectors(X, Y)));
  });
}

/* キャラクターの動き act：{ kind, t0, dur, ... }。'address'・'swing'・'finish'・'stand'・'clap'・'cheer'・'fist'・'slump'・'walk' */
function act(p, kind, o = {}) { p.act = { kind, t0: gnow(), dur: 600, ...o }; }
function faceYaw(f, yaw) { f.yaw = yaw; f.root.rotation.set(0, yaw, 0); }
function faceTo(f, wx, wz) { const r = f.root.position, dx = wx - r.x, dz = wz - r.z; if (dx * dx + dz * dz > 1e-4) f.yaw = Math.atan2(dx, dz); f.root.rotation.set(0, f.yaw, 0); }
function stepFigures(now) {
  Object.values(figs).forEach(p => {
    if (!p) return;
    const f = p.f, a = p.act || { kind: 'stand' }, t = a.dur ? Math.min(1, (now - a.t0) / a.dur) : 1;
    f.club.visible = ['address', 'swing', 'finish'].includes(a.kind);
    if (a.look) faceTo(f, a.look.x, a.look.z); else f.root.rotation.set(0, f.yaw || 0, 0);
    switch (a.kind) {
      case 'address': poseAddress(f, now, true, a.putt); gripHands(f); break;
      case 'swing': if (a.p != null) { poseSwing(f, a.p); if (a.hold) { const q = Math.sin(now / 90) * .004; f.grip.H.x += q; f.grip.H.y += Math.sin(now / 420) * .012; } } else if (a.super) poseSuper(f, t); else poseSwing(f, t, a.putt, a.power); gripHands(f); break;
      case 'finish': poseSwing(f, 1, a.putt, a.power); gripHands(f); break;
      case 'clap': poseClap(f, now); break;
      case 'cheer': poseCheer(f, now); break;
      case 'fist': poseFist(f, now, (now - a.t0) / 1000); break;
      case 'slump': poseSlump(f, now, t); break;
      case 'walk': { const pos = a.from.clone().lerp(a.to, t); f.ground = pos.y; f.root.position.set(pos.x, pos.y, pos.z); if (t < 1) { faceTo(f, a.to.x, a.to.z); poseWalk(f, now / 110 + f.t); } else poseStand(f, now); break; }
      default: poseStand(f, now);
    }
    bendArm(f.armL); bendArm(f.armR);
  });
}
// キャラクターをボールの所へ：打つ向き dir（コースの角度）に向かって、ボールが足の前・左寄りに来るように立つ
function placeGolfer(p, bx, by, dir) {
  const wx = Math.sin(dir), wz = -Math.cos(dir), yaw = Math.atan2(-wz, wx), c = Math.cos(yaw), s = Math.sin(yaw);
  const B = W3(bx, by);
  const ox = BALL_OFF.x * c + BALL_OFF.z * s, oz = -BALL_OFF.x * s + BALL_OFF.z * c;
  const rx = B.x - ox, rz = B.z - oz, ry = hAt(rx, -rz);
  p.f.ground = ry; p.f.root.position.set(rx, ry, rz); faceYaw(p.f, yaw);
}
// 打つ人の横・うしろで見ている所
function placeWatcher(p, bx, by, dir) {
  const ux = Math.sin(dir), uy = Math.cos(dir), x = bx - ux * 3.2 - uy * 2.6, y = by - uy * 3.2 + ux * 2.6;
  p.f.ground = hAt(x, y); p.f.root.position.copy(W3(x, y)); p.act = { kind: 'stand', t0: gnow(), dur: 0, look: W3(bx, by) };
}

/* ── 空・光・遠くの山（最初に1回）と、ホールごとのコース（buildHole） ── */
function initGL() {
  const canvas = $('kg-canvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcfe2f0, 260, 1100);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
  camera = new THREE.PerspectiveCamera(40, 1, .1, 2400);
  // 青空（上はこい青、地平線は白っぽく）
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, map: canvasTex(8, 256, (g, w, h) => {
    const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, '#2f6fc4'); r.addColorStop(.32, '#6aa6e6'); r.addColorStop(.49, '#d6e8f5'); r.addColorStop(.52, '#cfe2f0'); r.addColorStop(1, '#cfe2f0'); g.fillStyle = r; g.fillRect(0, 0, w, h);
  }) }));
  scene.add(sky); st.sky = sky;
  // 雲
  const cloudTex = canvasTex(256, 128, (g, w, h) => {
    for (let i = 0; i < 26; i++) { const x = w * (.15 + Math.random() * .7), y = h * (.45 + Math.random() * .25), r = 14 + Math.random() * 26, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
  });
  st.clouds = [];
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false, opacity: .9 }));
    const a = Math.random() * Math.PI * 2, R = 900 + Math.random() * 300; s.position.set(Math.cos(a) * R, 160 + Math.random() * 180, Math.sin(a) * R); s.scale.set(320 + Math.random() * 200, 140 + Math.random() * 60, 1);
    scene.add(s); st.clouds.push(s);
  }
  // 遠くの山（ぼんやり）
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x6d8f7a, roughness: 1, flatShading: true });
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2 + Math.random() * .2, R = 950 + Math.random() * 250, h = 70 + Math.random() * 130;
    const m = new THREE.Mesh(new THREE.ConeGeometry(160 + Math.random() * 140, h, 7), hillMat); m.position.set(Math.cos(a) * R, h / 2 - 8, Math.sin(a) * R - 200); scene.add(m);
  }
  const outer = new THREE.Mesh(new THREE.CircleGeometry(1400, 48), new THREE.MeshStandardMaterial({ color: 0x3b6a32, roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.set(0, -3, -250); scene.add(outer);
  scene.add(new THREE.HemisphereLight(0xdcecff, 0x4d6b2c, .85));
  const sun = new THREE.DirectionalLight(0xfff3dc, 2.3); sun.position.set(-40, 80, 30);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02;
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 5, far: 260 }); scene.add(sun, sun.target);
  st.sun = sun;
  const fill = new THREE.DirectionalLight(0xbcd2ff, .35); fill.position.set(50, 30, -40); scene.add(fill);

  // 材質（かるたラグビーと同じ、ソフビ人形のような材質）
  const fur = (color, sheenColor, roughness = .62, sheen = .35) => new THREE.MeshPhysicalMaterial({ color, roughness, sheen, sheenColor, sheenRoughness: .5, clearcoat: .15, clearcoatRoughness: .5 });
  const gloss = (color, roughness = .2) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 1, clearcoatRoughness: .08 });
  const cloth = color => new THREE.MeshPhysicalMaterial({ color, roughness: .7, sheen: .25, sheenColor: 0xffffff, sheenRoughness: .7 });
  mats.pandaW = fur(0xfbfbf8, 0xffffff, .6);
  mats.pandaB = fur(0x202027, 0x6a6a78, .5);
  mats.lion = fur(0xf7b23a, 0xffcf70, .55);
  mats.mane = [fur(0xd9692a, 0xff9a50, .42), fur(0xc2531d, 0xff8040, .42), fur(0xea8a35, 0xffb060, .42)];
  mats.earIn = fur(0xf9d68f, 0xffffff, .6);
  mats.muzzle = fur(0xfff1d8, 0xffffff, .6);
  mats.noseL = gloss(0x4a2a1a, .25);
  mats.eyeWhite = gloss(0xffffff, .15);
  mats.iris = gloss(0x7a4318, .15);
  mats.pupil = gloss(0x150b06, .1);
  mats.shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  mats.browL = fur(0x7a3410, 0xff9050, .5);
  mats.mouth = new THREE.MeshStandardMaterial({ color: 0x3a1c12, roughness: .6 });
  mats.cheek = new THREE.MeshStandardMaterial({ color: 0xff8f9e, roughness: .9, transparent: true, opacity: .55, depthWrite: false });
  mats.collar = cloth(0xf7f6f1);
  mats.shirt = { panda: cloth(SHIRT.panda), lion: cloth(SHIRT.lion) };
  mats.pants = { panda: cloth(0xf3f1ea), lion: cloth(0x2b3346) };
  mats.belt = gloss(0x2a2420, .4);
  mats.shoe = gloss(0xf7f7f4, .3);
  mats.sole = { panda: gloss(0xd42a3c, .4), lion: gloss(0x2a5cc8, .4) };
  mats.steel = new THREE.MeshStandardMaterial({ color: 0xd8dde4, metalness: .9, roughness: .25 });
  mats.steelHead = new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: .95, roughness: .18 });
  mats.dHead = gloss(0x1b1d24, .2);
  mats.gripM = new THREE.MeshStandardMaterial({ color: 0x222226, roughness: .8 });
  mats.white = new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: .55 });

  // キャラクター（あなた・相手）
  figs.panda = { f: figure('panda'), act: null, sp: 'panda' };
  figs.lion = { f: figure('lion'), act: null, sp: 'lion' };
  // ボール・影・光の尾・ティー
  const dimple = canvasTex(1024, 512, (g, w, h) => {   // くぼみ（緯度ごとに数を変えて、同じくらいの間隔に並べる）
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); const rows = 17, rr = h / rows * .4;
    for (let i = 0; i < rows; i++) {
      const y = (i + .5) * h / rows, sn = Math.sin(y / h * Math.PI), n = Math.max(3, Math.round(rows * 2 * sn));
      for (let k = -1; k <= n; k++) { const x = (k + (i % 2) * .5) * w / n; g.save(); g.translate(x, y); g.scale(1 / sn, 1); const gr = g.createRadialGradient(0, 0, 0, 0, 0, rr); gr.addColorStop(0, '#555'); gr.addColorStop(.6, '#888'); gr.addColorStop(1, '#fff'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rr, 0, 7); g.fill(); g.restore(); }
    }
  });
  dimple.colorSpace = THREE.NoColorSpace;
  ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 36, 24), new THREE.MeshPhysicalMaterial({ bumpMap: dimple, bumpScale: 1.2, color: 0xffffff, roughness: .35, clearcoat: .8, clearcoatRoughness: .2, emissive: 0xffffff, emissiveIntensity: .12 }));
  ball.castShadow = true; scene.add(ball);
  teePeg = new THREE.Mesh(new THREE.CylinderGeometry(.03, .012, .12, 10), new THREE.MeshPhysicalMaterial({ color: 0xffd23a, roughness: .4, clearcoat: .6 }));
  teePeg.castShadow = true; scene.add(teePeg);
  const sh = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(.5, .5), new THREE.MeshBasicMaterial({ map: sh, transparent: true, depthWrite: false }));
  ballShadow.rotation.x = -Math.PI / 2; scene.add(ballShadow);
  const glow = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.4, 'rgba(230,245,255,.55)'); r.addColorStop(1, 'rgba(200,230,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  trail = Array.from({ length: 14 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, opacity: 0 }));
    s.scale.setScalar(.5 - i * .025); s.visible = false; scene.add(s); return s;
  });
  initAimMarks();
  initParts();
}

/* ホールのコース：地面（高さは core の heightAt、色の絵は core の surfaceWith で描く）・池の水面・木・旗とカップ・ティーマーカー・看板・グリーンの傾きの矢印 */
const course = { group: null, tex: null, img: null, rect: null, flag: null, arrows: null };
const hash = (i, j) => { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
// なめらかなむら（cell m ごとの乱数を、なめらかにつなぐ）
function vnoise(x, y, cell) {
  const u = x / cell, v = y / cell, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv - .5;
}
function holeRect(H) {
  let x0 = Infinity, x1 = -Infinity; const y0 = -40, y1 = H.green.y + H.back + 34;
  for (let y = y0; y <= y1; y += 4) { const c = C.centerAt(H, y); x0 = Math.min(x0, c - H.ob - 36); x1 = Math.max(x1, c + H.ob + 36); }
  return { x0, y0, W: x1 - x0, L: y1 - y0 };
}
function paintHole(H, R) {
  const res = Math.max(.25, R.L / 2048), cw = Math.round(R.W / res), ch = Math.round(R.L / res);
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const g = cv.getContext('2d'), img = g.createImageData(cw, ch), d = img.data;
  const ge = C.greenEll(H);
  for (let j = 0; j < ch; j++) {
    const y = R.y0 + R.L - (j + .5) * res, row = C.rowInfo(H, y), stripe = Math.floor(y / 7) & 1;
    for (let i = 0; i < cw; i++) {
      const x = R.x0 + (i + .5) * res, s = C.surfaceWith(H, x, y, row), n = hash(i, j) - .5, n2 = vnoise(x, y, 7) * 1.3 + vnoise(x, y, 2.2) * .7;
      let r, gg, b;
      switch (s) {
        case 'ob': r = 50; gg = 88; b = 42; r += n2 * 14; gg += n2 * 18; break;
        case 'rough': r = 76; gg = 126; b = 50; r += n2 * 12; gg += n2 * 14 + n * 8; break;
        case 'fairway': if (stripe) { r = 112; gg = 176; b = 70; } else { r = 98; gg = 160; b = 60; } gg += n * 6 + n2 * 6; break;
        case 'fringe': r = 100; gg = 168; b = 70; gg += n * 5; break;
        case 'green': { const ck = (Math.floor(x / 2.5) + Math.floor(y / 2.5)) & 1; r = ck ? 112 : 104; gg = ck ? 188 : 180; b = ck ? 82 : 76; gg += n * 3; break; }
        case 'tee': { const sx = Math.floor(x / 1.5) & 1; r = sx ? 110 : 100; gg = sx ? 176 : 166; b = 68; break; }
        case 'bunker': { let e = 9; for (const bb of H.bunkers) e = Math.min(e, C.ellV(x, y, bb)); if (e > .84) { r = 196; gg = 176; b = 128; } else { r = 232; gg = 214; b = 168; } r += n * 14; gg += n * 12; b += n * 10; break; }
        case 'water': { let e = 9; for (const p of H.ponds) e = Math.min(e, C.ellV(x, y, p)); if (e > .86) { r = 84; gg = 104; b = 60; } else { r = 36; gg = 86; b = 116; } break; }
        default: r = 80; gg = 130; b = 50;
      }
      if (s === 'green' || s === 'fringe' || s === 'fairway' || s === 'tee') { r *= .86; gg *= .86; b *= .68; }   // 芝の色を少し深く
      const k = (j * cw + i) * 4; d[k] = r; d[k + 1] = gg; d[k + 2] = b; d[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // グリーンのふち（カラー）を少しくっきり
  void ge;
  return cv;
}
function disposeGroup(gp) { gp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); } }); scene.remove(gp); }
function buildHole(hi, H = C.HOLES[hi]) {
  HOLE = H; DR.tag = null; DR.crowd = [];
  if (course.group) disposeGroup(course.group);
  const gp = new THREE.Group(); scene.add(gp); course.group = gp;
  const R = holeRect(H); course.rect = R;
  const cv = paintHole(H, R); course.img = cv;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy(); tex.minFilter = THREE.LinearMipmapLinearFilter;
  const nx = Math.round(R.W / 1.6), ny = Math.round(R.L / 1.6);
  const geo = new THREE.PlaneGeometry(R.W, R.L, nx, ny), pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const x = R.x0 + R.W / 2 + pos.getX(i), y = R.y0 + R.L / 2 + pos.getY(i); pos.setZ(i, C.heightAt(H, x, y)); }
  geo.rotateX(-Math.PI / 2); geo.computeVertexNormals();
  const gmat = new THREE.MeshStandardMaterial({ map: tex, roughness: .95 });
  // 近くの芝に細かい葉の模様を重ねる（緑の所だけ。遠くは自然に消える）
  gmat.onBeforeCompile = sh => {
    sh.uniforms.uGrass = { value: grassTex() }; sh.uniforms.uRep = { value: new THREE.Vector2(R.W / 1.1, R.L / 1.1) };
    sh.fragmentShader = 'uniform sampler2D uGrass; uniform vec2 uRep;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float gk = smoothstep(1.0, 1.25, diffuseColor.g / max(.001, diffuseColor.r)) * step(diffuseColor.b * 1.2, diffuseColor.g);
      diffuseColor.rgb *= mix(1.0, .1 + 1.7 * texture2D(uGrass, vMapUv * uRep).r, gk);`);
  };
  const ground = new THREE.Mesh(geo, gmat);
  ground.position.set(R.x0 + R.W / 2, 0, -(R.y0 + R.L / 2)); ground.receiveShadow = true; gp.add(ground);
  // 池の水面
  H.ponds.forEach((p, i) => {
    const lv = C.waterLevel(H, i), m = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshPhysicalMaterial({ color: 0x2f7fb3, roughness: .08, metalness: .1, transparent: true, opacity: .82, clearcoat: 1 }));
    m.rotation.x = -Math.PI / 2; m.scale.set(p[2] * 1.02, p[3] * 1.02, 1); m.rotation.z = p[4] || 0; m.position.set(p[0], lv, -p[1]);
    const g2 = new THREE.Group(); g2.add(m); gp.add(g2); m.userData.water = true;
  });
  // 木（OB の外。丸い木と松）
  const rng = (() => { let s = 1234 + hi * 77; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
  const spots = [];
  for (let y = -30; y < H.green.y + H.back + 28; y += 5) {
    const c = C.centerAt(H, Math.min(y, H.green.y)); [-1, 1].forEach(s => { for (let k = 0; k < 2; k++) spots.push([c + s * (H.ob + 3 + rng() * 26), y + rng() * 5]); });
  }
  for (let x = H.green.x - 70; x < H.green.x + 70; x += 5) spots.push([x + rng() * 4, H.green.y + H.back + 3 + rng() * 22]);
  const nT = spots.length, trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(.22, .34, 2.6, 7), new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: .9 }), nT);
  const leafGeo = mergeGeometries([new THREE.IcosahedronGeometry(1, 1).translate(0, 0, 0)]);
  const round = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85, flatShading: true }), nT);
  const pine = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 2.4, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85, flatShading: true }), nT);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  let nr = 0, np = 0;
  spots.forEach(([x, y], i) => {
    const h0 = hAt(x, y), s = .8 + rng() * .7;
    M.compose(v3(x, h0 + 1.3 * s, -y), q, v3(s, s, s)); trunk.setMatrixAt(i, M);
    if (rng() < .62) { const r = (2.2 + rng() * 1.4) * s; M.compose(v3(x, h0 + 2.6 * s + r * .7, -y), q.setFromAxisAngle(v3(0, 1, 0), rng() * 6), v3(r, r * .85, r)); round.setMatrixAt(nr, M); round.setColorAt(nr++, col.setHSL(.27 + rng() * .06, .45 + rng() * .15, .24 + rng() * .1)); }
    else { const r = (1.8 + rng() * .8) * s; M.compose(v3(x, h0 + 2.4 * s + r * 1.3, -y), q.identity(), v3(r, r * 1.6, r)); pine.setMatrixAt(np, M); pine.setColorAt(np++, col.setHSL(.33 + rng() * .04, .4, .18 + rng() * .06)); }
  });
  round.count = nr; pine.count = np;
  [trunk, round, pine].forEach(m => { m.castShadow = true; gp.add(m); });
  // カップ（黒い穴と白いふち）と旗
  const [cx, cy] = H.cup, ch = hAt(cx, cy);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(.16, 28), new THREE.MeshBasicMaterial({ color: 0x0d0d0d }));
  hole.rotation.x = -Math.PI / 2; hole.position.set(cx, ch + .012, -cy); gp.add(hole);
  const lip = new THREE.Mesh(new THREE.RingGeometry(.16, .2, 28), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  lip.rotation.x = -Math.PI / 2; lip.position.set(cx, ch + .011, -cy); gp.add(lip);
  const poleTex = canvasTex(8, 64, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#d42a3c'; g.fillRect(0, i * h / 8, w, h / 8); } });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.028, .028, 2.6, 8), new THREE.MeshStandardMaterial({ map: poleTex, roughness: .5 }));
  pole.position.set(cx, ch + 1.3, -cy); pole.castShadow = true; gp.add(pole);
  const flagTex = canvasTex(128, 84, (g, w, h) => { g.fillStyle = '#e8303f'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '900 60px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(H.dracon ? '百' : String(hi + 1), w / 2, h / 2 + 3); });
  const fgeo = new THREE.PlaneGeometry(.95, .62, ...(H.dracon ? [30, 20] : [12, 4])); fgeo.translate(.475, 0, 0);
  const flag = new THREE.Mesh(fgeo, new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: .7 }));
  const fg = new THREE.Group(); fg.position.set(cx, ch + 2.25, -cy); fg.add(flag); flag.castShadow = true; gp.add(fg);
  course.flag = { g: fg, m: flag, base: fgeo.attributes.position.array.slice() };
  // ティーマーカー（2つ）と看板
  (H.dracon ? [-5.2, 5.2] : [-2.6, 2.6]).forEach(dx => { const m = new THREE.Mesh(new THREE.SphereGeometry(.16, 16, 12), new THREE.MeshPhysicalMaterial({ color: 0x2f6fd8, roughness: .3, clearcoat: .7 })); m.position.copy(W3(H.tee[0] + dx, H.tee[1] + 1.2, .1)); m.castShadow = true; gp.add(m); });
  const sign = canvasTex(512, 300, (g, w, h) => {
    g.fillStyle = '#1f5a34'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f3e3b0'; g.lineWidth = 10; g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#f3e3b0'; g.textAlign = 'center'; g.font = '900 96px "Noto Sans JP", sans-serif'; g.fillText(H.dracon ? 'ドラコン' : `${hi + 1}番`, w / 2, 112);
    g.font = '900 62px "Noto Sans JP", sans-serif'; g.fillText(H.dracon ? `${X.DRACON.goal}ヤード` : `パー${H.par}　${C.holeLength(H)}m`, w / 2, 200); g.font = '700 38px "Noto Sans JP", sans-serif'; g.fillText(H.dracon ? '時雨の百人一首' : H.name, w / 2, 262);
  });
  const sb = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.3), new THREE.MeshStandardMaterial({ map: sign, roughness: .7 }));
  const sp = W3(H.tee[0] - 7, H.tee[1] - 3); sb.position.set(sp.x, sp.y + 1.5, sp.z); sb.rotation.y = .5; gp.add(sb);
  const legM = new THREE.MeshStandardMaterial({ color: 0x5a3c22 }); [-.9, .9].forEach(dx => { const l = new THREE.Mesh(new THREE.BoxGeometry(.1, 1.2, .1), legM); l.position.set(sp.x + dx * Math.cos(.5), sp.y + .6, sp.z - dx * Math.sin(.5)); gp.add(l); });
  // グリーンの傾き：下る向きの白い矢印（パットのときだけ見せる）
  const ag = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, .45), new THREE.Vector2(.28, 0), new THREE.Vector2(.1, 0), new THREE.Vector2(.1, -.4), new THREE.Vector2(-.1, -.4), new THREE.Vector2(-.1, 0), new THREE.Vector2(-.28, 0)]));
  ag.rotateX(-Math.PI / 2);
  const pts = [];
  for (let x = H.green.x - H.green.rx; x <= H.green.x + H.green.rx; x += 2.4) for (let y = H.green.y - H.green.ry; y <= H.green.y + H.green.ry; y += 2.4) if (C.ellV(x, y, C.greenEll(H)) < .85 && Math.hypot(x - cx, y - cy) > .8) pts.push([x, y]);
  const arrows = new THREE.InstancedMesh(ag, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .4, depthWrite: false }), pts.length);
  pts.forEach(([x, y], i) => { const [gx, gy] = C.gradAt(H, x, y), a = Math.atan2(-gx, -gy), s = .45 + Math.min(.8, Math.hypot(gx, gy) * 28); M.compose(v3(x, hAt(x, y) + .03, -y), q.setFromAxisAngle(v3(0, 1, 0), Math.PI + a), v3(s, 1, s)); arrows.setMatrixAt(i, M); });
  arrows.visible = false; gp.add(arrows); course.arrows = arrows;
  if (H.dracon) draconDecor(gp, H);
  drawMapBase();
}
// 旗：風下へなびく（風が強いほど大きく）
let _grass = null;
function grassTex() {
  if (_grass) return _grass;
  _grass = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); g.lineCap = 'round';
    for (let i = 0; i < 9000; i++) {
      const x = Math.random() * w, y = Math.random() * h, a = Math.random() * Math.PI * 2, l = 5 + Math.random() * 9, v = 70 + Math.random() * 116 | 0;
      g.strokeStyle = `rgba(${v},${v},${v},.55)`; g.lineWidth = 1 + Math.random() * 1.4;
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { if (x + ox < -16 || x + ox > w + 16 || y + oy < -16 || y + oy > h + 16) continue; g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke(); }
    }
  });
  _grass.colorSpace = THREE.NoColorSpace; _grass.wrapS = _grass.wrapT = THREE.RepeatWrapping; _grass.anisotropy = 8;
  return _grass;
}
function stepFlag(now) {
  const fl = course.flag; if (!fl) return;
  const w = game.wind || { a: 0, s: 1 }, k = Math.min(1, .25 + w.s / 6);
  fl.g.rotation.y = Math.atan2(Math.cos(w.a), Math.sin(w.a));
  const p = fl.m.geometry.attributes.position, b = fl.base;
  if (course.wrap) {   // 旗包み：旗の中央がボールに押されてへこみ、まわりがボールを包む（X.flagPoint）
    fl.g.rotation.y = 0; fl.bent = true;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...X.flagPoint(b[i * 3], b[i * 3 + 1], course.wrap, BALL_R * 1.35));
    p.needsUpdate = true; fl.m.geometry.computeVertexNormals(); return;
  }
  for (let i = 0; i < p.count; i++) { const x = b[i * 3]; p.setX(i, x); p.setZ(i, Math.sin(x * 6 - now / (140 - k * 60)) * .08 * x * (.4 + k)); p.setY(i, b[i * 3 + 1] - x * (1 - k) * .5); }
  p.needsUpdate = true;
}

/* ── ねらいの印（地面の上の点線と白い輪・遠くからも見える光の柱） ── */
const aimMarks = {};
function initAimMarks() {
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(60 * 3), 3));
  aimMarks.line = new THREE.Line(lg, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: .6, gapSize: .45, transparent: true, opacity: .95, depthTest: false }));
  aimMarks.line.renderOrder = 5; aimMarks.line.frustumCulled = false;
  aimMarks.ring = new THREE.Mesh(new THREE.RingGeometry(.86, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .95, depthTest: false, side: THREE.DoubleSide }));
  aimMarks.ring.rotation.x = -Math.PI / 2; aimMarks.ring.renderOrder = 6;
  aimMarks.dot = new THREE.Mesh(new THREE.CircleGeometry(.16, 20), new THREE.MeshBasicMaterial({ color: 0xffd23a, depthTest: false }));
  aimMarks.dot.rotation.x = -Math.PI / 2; aimMarks.dot.renderOrder = 7;
  aimMarks.beam = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, 14, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: .16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  [aimMarks.line, aimMarks.ring, aimMarks.dot, aimMarks.beam].forEach(m => { m.visible = false; scene.add(m); });
}
function showAim(on) { [aimMarks.line, aimMarks.ring, aimMarks.dot, aimMarks.beam].forEach(m => { m.visible = on; }); }
// from から dir の向きに len（m）の点線、その先に半径 rr（m）の輪
function setAim(from, dir, len, rr, putt) {
  const p = aimMarks.line.geometry.attributes.position, ux = Math.sin(dir), uy = Math.cos(dir);
  for (let i = 0; i < 60; i++) { const t = i / 59, x = from[0] + ux * len * t, y = from[1] + uy * len * t; p.setXYZ(i, x, hAt(x, y) + .08 + (putt ? 0 : Math.sin(t * Math.PI) * Math.min(6, len * .03)), -y); }
  p.needsUpdate = true; aimMarks.line.computeLineDistances();
  aimMarks.line.material.dashSize = putt ? .25 : Math.max(.6, len / 60); aimMarks.line.material.gapSize = aimMarks.line.material.dashSize * .7;
  const ex = from[0] + ux * len, ey = from[1] + uy * len, E = W3(ex, ey, .05);
  aimMarks.ring.position.copy(E); aimMarks.ring.scale.setScalar(rr); aimMarks.dot.position.copy(E); aimMarks.dot.scale.setScalar(putt ? .7 : Math.max(1, rr * .3));
  aimMarks.beam.position.set(E.x, E.y + 7, E.z); aimMarks.beam.scale.set(Math.max(.3, rr * .12), 1, Math.max(.3, rr * .12)); aimMarks.beam.visible = !putt && len > 40;
  st.aimEnd = E;
}

/* ── 3D の小さなつぶ（水しぶき・砂・芝・打った瞬間の光） ── */
const parts = { pts: null, pos: null, col: null, list: [], MAX: 900, ripples: [] };
function initParts() {
  const g = new THREE.BufferGeometry(); parts.pos = new Float32Array(parts.MAX * 3); parts.col = new Float32Array(parts.MAX * 3);
  for (let i = 0; i < parts.MAX; i++) parts.pos[i * 3 + 1] = -999;
  g.setAttribute('position', new THREE.BufferAttribute(parts.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(parts.col, 3));
  const dot = canvasTex(32, 32, (gg, w) => { const r = gg.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.5, 'rgba(255,255,255,.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); gg.fillStyle = r; gg.fillRect(0, 0, w, w); });
  parts.pts = new THREE.Points(g, new THREE.PointsMaterial({ size: .16, map: dot, vertexColors: true, transparent: true, depthWrite: false }));
  parts.pts.frustumCulled = false; scene.add(parts.pts);
}
function burst(p, kind, n = 40) {
  const cols = { water: [0xdff3ff, 0x9ad4f5, 0xffffff], sand: [0xe8d4a0, 0xd6bd80, 0xf5e8c4], turf: [0x5aa83c, 0x6b4a2e, 0x7fc456], spark: [0xffffff, 0xfff2b0, 0xffe070], gold: [0xffe27a, 0xffb800, 0xffffff], tree: [0x3f7a2e, 0x5a9a3a, 0x6b4a2e] }[kind];
  const up = { water: 6, sand: 3.4, turf: 2.6, spark: 2, gold: 2.6, tree: 2 }[kind], sp = { water: 2.2, sand: 1.8, turf: 1.6, spark: 3.5, gold: 2.4, tree: 2.4 }[kind];
  for (let i = 0; i < n; i++) {
    if (parts.list.length >= parts.MAX) break;
    const a = Math.random() * Math.PI * 2, r = Math.random() * sp, c = new THREE.Color(cols[i % cols.length]);
    parts.list.push({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * r, vy: up * (.5 + Math.random() * .7), vz: Math.sin(a) * r, r: c.r, g: c.g, b: c.b, lit: kind === 'gold', life: 1, decay: .8 + Math.random() * .6 });
  }
}
function ripple(p) {
  const m = new THREE.Mesh(new THREE.RingGeometry(.8, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.copy(p); scene.add(m); parts.ripples.push({ m, t: 0 });
}
function stepParts(dt) {
  parts.list = parts.list.filter(p => { p.life -= p.decay * dt; if (p.life <= 0) return false; p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; return true; });
  const P = parts.pos, Cc = parts.col, n = parts.list.length;
  for (let i = 0; i < n; i++) { const p = parts.list[i], a = p.lit ? 1 : Math.min(1, p.life * 1.6); P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z; Cc[i * 3] = p.r * a; Cc[i * 3 + 1] = p.g * a; Cc[i * 3 + 2] = p.b * a; }
  for (let i = n; i < (parts.used || 0); i++) P[i * 3 + 1] = -999;
  parts.used = n; parts.pts.geometry.attributes.position.needsUpdate = true; parts.pts.geometry.attributes.color.needsUpdate = true;
  parts.ripples = parts.ripples.filter(r => { r.t += dt; const s = .3 + r.t * 3.2; r.m.scale.set(s, s, 1); r.m.material.opacity = Math.max(0, .8 - r.t * .7); if (r.t > 1.2) { scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); return false; } return true; });
}

/* ── ボール（止まっている・飛んでいる・転がっている）とカメラ ── */
const st = {
  ball: { mode: 'rest', x: 0, y: 0, tee: false },   // 'rest'（コースの点 x, y）| 'shot'（r：core の shoot の結果、t0、fast）| 'hidden'
  cam: { mode: 'free', pos: v3(0, 30, 40), look: v3(0, 0, 0), tPos: v3(), tLook: v3(), shake: 0, dir: 0, at: [0, 0], fix: null, follow: true },
  hist: [], sun: null, aimEnd: null,
};
// 飛んでいる・転がっているボールの、いまの位置（コースの座標 x, y と高さ h）
function shotPos(b, t) {
  const r = b.r;
  if (t < r.T) {
    const P = r.path; let i = 1; while (i < P.length - 1 && P[i][3] < t) i++;
    const a = P[i - 1], c = P[i], k = (t - a[3]) / Math.max(1e-6, c[3] - a[3]);
    return { x: lerp(a[0], c[0], k), y: lerp(a[1], c[1], k), h: lerp(a[2], c[2], k) + BALL_R, fly: true };
  }
  const Rr = r.roll;
  if (!Rr.length) return { x: r.end[0], y: r.end[1], h: hAt(r.end[0], r.end[1]) + BALL_R, done: true };
  let i = 1; while (i < Rr.length - 1 && Rr[i][2] < t) i++;
  const a = Rr[i - 1], c = Rr[Math.min(i, Rr.length - 1)], k = clamp01((t - a[2]) / Math.max(1e-6, c[2] - a[2]));
  const x = lerp(a[0], c[0], k), y = lerp(a[1], c[1], k), since = t - r.T;
  let bounce = 0;
  if (r.hops) bounce = X.hopAt(r.hops, since);
  else if (r.club !== 'putter' && since < .9) { const e = 1 - since / .9; bounce = Math.abs(Math.sin(since * Math.PI / .3)) * .55 * e * e * Math.min(1, r.carry / 60); }
  const done = t >= r.T + r.rollT;
  let h = hAt(x, y) + BALL_R + bounce;
  if (done && r.result === 'cup') h -= Math.min(.2, (t - r.T - r.rollT) * 1.5);   // カップに落ちる
  return { x, y, h, fly: false, done };
}
function stepBall() {
  const b = st.ball, now = gnow();
  let x, y, h, fly = false;
  if (b.mode === 'shot') {
    const t = (now - b.t0) / 1000 * (b.fast || 1), p = shotPos(b, t); x = p.x; y = p.y; h = p.h; fly = p.fly; b.cur = p;
  } else if (b.mode === 'free') { x = b.x; y = b.y; h = b.h; fly = b.fly; }
  else { x = b.x; y = b.y; h = HOLE ? hAt(x, y) + BALL_R + (b.tee ? .07 : 0) : BALL_R; }
  ball.visible = b.mode !== 'hidden'; ball.position.set(x, h, -y);
  if (teePeg) { teePeg.visible = b.mode !== 'hidden' && !!b.tee; if (HOLE) teePeg.position.set(b.x, hAt(b.x, b.y) + .04, -b.y); }
  const far = Math.max(1, camera.position.distanceTo(ball.position) / 14);
  ball.scale.setScalar(Math.min(DR.phase ? 9 : 3.2, far));
  const gh = HOLE ? hAt(x, y) : 0;
  ballShadow.visible = ball.visible; ballShadow.position.set(x, gh + .02, -y); ballShadow.scale.setScalar(Math.min(3, far) * (1 + Math.min(2, (h - gh) / 15)));
  ballShadow.material.opacity = Math.max(.12, 1 - (h - gh) / 30);
  st.hist.unshift(ball.position.clone()); if (st.hist.length > 28) st.hist.length = 28;
  trail.forEach((s, i) => {
    const p = st.hist[Math.min(st.hist.length - 1, i * 2 + 1)];
    s.visible = fly && !!p; if (p) s.position.copy(p);
    s.scale.setScalar((.5 - i * .025) * Math.min(3, far));
    s.material.opacity = fly ? .7 * (1 - i / trail.length) : 0;
  });
}
// カメラ：'address'（打つ人のうしろ。ねらう所へ）・'putt'・'chase'（飛ぶボールを追う）・'land'（落ちる所で待つ）・'hero'（キャラクターを前から）・'free'（tPos・tLook を直接）
const dirW = a => v3(Math.sin(a), 0, -Math.cos(a));
function stepCamera(real) {
  const c = st.cam, B = ball.position, d = dirW(c.dir), rt = v3(Math.cos(c.dir), 0, Math.sin(c.dir)), [ax, ay] = c.at, A = HOLE ? W3(ax, ay) : v3(0, 0, 0);
  // rt：打つ向きの右（打つ人はボールの左に立つので、カメラは少し右に寄せて、打つ人に隠れないようにする）
  switch (c.mode) {
    case 'address': c.tPos.copy(A).addScaledVector(d, -5.2).addScaledVector(rt, .8).add(v3(0, 2.0, 0)); c.tLook.copy(A).addScaledVector(d, 26).add(v3(0, .2, 0)); break;
    // 打つ人の斜め前から、スイングの全身を見せる
    case 'swing': c.tPos.copy(A).addScaledVector(d, -1.95).addScaledVector(rt, 1.5).add(v3(0, 1.6, 0)); c.tLook.copy(A).addScaledVector(d, -.08).addScaledVector(rt, -.45).add(v3(0, .62, 0)); break;
    case 'aim': c.tPos.copy(A).addScaledVector(d, -6.4).addScaledVector(rt, 1).add(v3(0, 2.9, 0)); c.tLook.copy(A).addScaledVector(d, 32); break;
    case 'putt': { const L = Math.min(c.len || 5, 12); c.tPos.copy(A).addScaledVector(d, -3.2 - L * .2).addScaledVector(rt, .9).add(v3(0, 1.9 + L * .1, 0)); c.tLook.copy(A).addScaledVector(d, Math.max(2.5, L * .75)); break; }
    case 'chase': { c.tPos.copy(B).addScaledVector(d, -9).add(v3(0, 3.2, 0)); c.tLook.copy(B).addScaledVector(d, 6); break; }
    case 'land': c.tPos.copy(c.fix); c.tLook.copy(B); break;
    // ドラコンの出題中：2人をななめ前から
    case 'duel': c.tPos.copy(A).addScaledVector(d, 1.5).addScaledVector(rt, 4.4).add(v3(0, 1.55, 0)); c.tLook.copy(A).addScaledVector(d, -1.15).addScaledVector(rt, -.6).add(v3(0, .6, 0)); break;
    case 'hero': { const f = c.hero.root.position, yaw = c.hero.yaw + (c.heroSide || 0); c.tPos.set(f.x + Math.sin(yaw) * 3.8, f.y + 1.3, f.z + Math.cos(yaw) * 3.8); c.tLook.set(f.x, f.y + .65, f.z); break; }
    case 'free': default: break;
  }
  const rate = c.mode === 'chase' ? (DR.phase ? 34 : 7) : c.mode === 'land' ? (DR.phase ? 14 : 5) : c.mode === 'hero' ? 3 : 2.8;
  const k = c.snap ? 1 : 1 - Math.exp(-real * rate); c.snap = false;
  c.pos.lerp(c.tPos, k); c.look.lerp(c.tLook, k);
  // 地面にもぐらない
  if (HOLE) { const gy = hAt(c.pos.x, -c.pos.z) + .5; if (c.pos.y < gy) c.pos.y = gy; }
  camera.position.copy(c.pos);
  if (c.shake > 0) { c.shake -= real; const a = Math.max(0, c.shake) * .25; camera.position.x += (Math.random() - .5) * a; camera.position.y += (Math.random() - .5) * a; }
  camera.lookAt(c.look);
}
function camTo(mode, o = {}) { Object.assign(st.cam, { mode, ...o }); }
function cutTo(mode, o = {}) { camTo(mode, o); st.cam.snap = true; stepCamera(0); st.cam.pos.copy(st.cam.tPos); st.cam.look.copy(st.cam.tLook); }

/* ── 画面の大きさ（かるたラグビーの layout と同じ：縦長は下に、横長は右に出題パネル。3D はパネルのない所の真ん中に見せる） ── */
const view = { w: 1, h: 1, quiz: null, shot: null, full: null, cur: null };
function layout() {
  const sec = $('game-section'), w = sec.clientWidth || window.innerWidth, h = sec.clientHeight || window.innerHeight;
  const quiz = $('kg-quiz'), shot = $('kg-shot'), top = $('kg-top').offsetHeight + 6;
  const side = w / h > 1.12 && w >= 520, row = side && h < 560;
  quiz.classList.toggle('side', side); quiz.classList.toggle('row', row); shot.classList.toggle('side', side);
  sec.style.setProperty('--kg-top', `${top}px`);
  // 問題の札は右・答えの札3枚は左に、横1列（ほかの3Dゲームと同じ並び）。4枚が入るいちばん大きな札にする
  const K = C.CONFIG.choices, gap = side ? (row ? 4 : 8) : 3, EX = quizAsk.h + (row ? 106 : 152); let pw = w, ph = h - top - 16;   // EX：札のほか（見出し・時間の棒・下の文）の高さ
  if (side) { pw = Math.round(row ? Math.min(680, Math.max(380, w * .62)) : Math.min(720, Math.max(400, w * .54))); sec.style.setProperty('--pw', `${pw}px`); }
  const sw = side ? Math.round(Math.min(400, Math.max(300, w * .34))) : w; sec.style.setProperty('--sw', `${sw}px`);
  const innerW = pw - (side ? 26 : 10) - K * gap - 4;
  const qh = Math.floor(Math.max(80, Math.min(innerW / (quizAsk.card * .7 + K * 312 / 438), side ? ph - EX : h * .56 - EX, quizAsk.cap(260)))), cw = Math.floor(qh * 312 / 438);
  if (!row) ph = Math.round(Math.min(Math.max(qh + EX + (side ? 24 : 0), 280), h - top - (side ? 16 : 90)));
  sec.style.setProperty('--gap', `${gap}px`); sec.style.setProperty('--ph', `${ph}px`);
  sec.style.setProperty('--cw', `${cw}px`); sec.style.setProperty('--qh', `${qh}px`);
  if (window.FudaFace) window.FudaFace.fit($('kg-choices'));
  const fx = $('kg-fx'); fx.width = w; fx.height = h;
  const H = h + gv.ext();   // iPhone：ホームバーの下まで広げたキャンバスの高さ
  view.w = w; view.h = H;
  view.full = { x: 0, y: top, w, h: h - top };
  view.quiz = side ? { x: 0, y: top, w: w - pw - 16, h: h - top } : { x: 0, y: top, w, h: Math.max(80, h - top - ph) };
  if (DRA()) { const yh = Math.min(64, view.quiz.h * .3); view.quiz.y += yh; view.quiz.h -= yh; }   // ドラコン：飛距離の表示の下に2人を見せる
  const sh = shot.offsetHeight || 200;
  view.shot = side ? { x: 0, y: top, w: w - sw - 16, h: h - top } : { x: 0, y: top, w, h: Math.max(120, h - top - sh) };
  if (!view.cur) view.cur = { ...view.full };
  if (renderer) renderer.setSize(w, H, false);
  drawMap();
}
function applyView() {
  const want = !$('kg-quiz').classList.contains('away') ? view.quiz : !$('kg-shot').classList.contains('away') ? view.shot : view.full;
  const c = view.cur; ['x', 'y', 'w', 'h'].forEach(key => { c[key] += (want[key] - c[key]) * .12; });
  const { w, h } = view, ar = c.w / c.h;
  const base = ar >= 1.2 ? 22 : 26;
  const fovRect = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(base)) / Math.min(1, ar / 1.2));
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(fovRect / 2) * h / c.h));
  camera.aspect = w / h;
  camera.setViewOffset(w, h, w / 2 - (c.x + c.w / 2), h / 2 - (c.y + c.h / 2), w, h);
  camera.updateProjectionMatrix();
}
const gv = gameViewport({ relayout: () => relayout(), bg: '#0b1020', canvas: '#kg-canvas', panels: { '#kg-quiz': '#f6ecd8', '#kg-shot': '#f6ecd8' }, fills: ['#kg-flash', '#kg-result', '#kg-tip', '#kg-card'] });
function syncViewport() { gv.sync(); }

/* ── ホールの見取り図（左上）：コースの絵を縮めて、ボール・ねらいの線と輪・カップ・相手のボール ── */
let mapBase = null;
function drawMapBase() {
  const R = course.rect, img = course.img; if (!R || !img) return;
  // ホールの中心線のまわりだけ（OB の外は少しだけ）
  const H = HOLE, pad = 14;
  let x0 = Infinity, x1 = -Infinity; for (let y = -10; y <= H.green.y + 20; y += 4) { const c = C.centerAt(H, y); x0 = Math.min(x0, c - H.ob + 12); x1 = Math.max(x1, c + H.ob - 12); }
  const y0 = -12, y1 = H.green.y + 22;
  mapBase = { x0: x0 - pad, x1: x1 + pad, y0, y1, R };
}
function drawMap() {
  const cv = $('kg-map'); if (!cv || !mapBase || cv.hidden) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), cw = cv.clientWidth, chh = cv.clientHeight; if (!cw) return;
  if (cv.width !== Math.round(cw * dpr)) { cv.width = Math.round(cw * dpr); cv.height = Math.round(chh * dpr); }
  const g = cv.getContext('2d'), M = mapBase, R = M.R, img = course.img;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, cw, chh);
  const sx = cw / (M.x1 - M.x0), sy = chh / (M.y1 - M.y0), s = Math.min(sx, sy), ox = (cw - (M.x1 - M.x0) * s) / 2, oy = (chh - (M.y1 - M.y0) * s) / 2;
  const P = (x, y) => [ox + (x - M.x0) * s, oy + (M.y1 - y) * s];
  // 絵の切り出し（コースの絵は上が y の大きいほう）
  const kx = img.width / R.W, ky = img.height / R.L;
  g.drawImage(img, (M.x0 - R.x0) * kx, (R.y0 + R.L - M.y1) * ky, (M.x1 - M.x0) * kx, (M.y1 - M.y0) * ky, ox, oy, (M.x1 - M.x0) * s, (M.y1 - M.y0) * s);
  g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1; g.strokeRect(ox + .5, oy + .5, (M.x1 - M.x0) * s - 1, (M.y1 - M.y0) * s - 1);
  // カップと旗
  const [cx, cy] = P(...HOLE.cup); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy - 9); g.stroke(); g.fillStyle = '#e8303f'; g.fillRect(cx, cy - 9, 6, 4);
  // 相手のボール（相手のプレー中）
  // ねらい
  const a = game.aimView;
  if (a) {
    const [bx, by] = P(a.from[0], a.from[1]), [ex, ey] = P(a.end[0], a.end[1]);
    g.strokeStyle = '#ffd23a'; g.lineWidth = 1.6; g.setLineDash([3, 2]); g.beginPath(); g.moveTo(bx, by); g.lineTo(ex, ey); g.stroke(); g.setLineDash([]);
    g.strokeStyle = '#fff'; g.lineWidth = 1.4; g.beginPath(); g.arc(ex, ey, Math.max(3, a.rr * s), 0, Math.PI * 2); g.stroke();
  }
  // ボール
  const b = st.ball, bp = b.mode === 'shot' && b.cur ? [b.cur.x, b.cur.y] : [b.x, b.y];
  if (b.mode !== 'hidden') { const [x, y] = P(bp[0], bp[1]); g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 1; g.beginPath(); g.arc(x, y, 3.2, 0, Math.PI * 2); g.fill(); g.stroke(); }
}

/* ── 2D の効果（花火・紙ふぶき・スピードの線） ── */
let fxList = [], lines = null;
function speedLines(ms) { if (!REDUCED) lines = { t0: gnow(), ms }; }
function firework(xr, yr) {
  if (REDUCED) return;
  const cv = $('kg-fx'), x = cv.width * xr, y = cv.height * yr, cols = ['#ffd84a', '#ff6b6b', '#6bc5ff', '#b8f36b', '#ffffff', '#ff9cf0'];
  const c1 = cols[Math.floor(Math.random() * cols.length)], c2 = cols[Math.floor(Math.random() * cols.length)], n = 70, sp = Math.min(cv.width, cv.height) * .007;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, v = sp * (.7 + Math.random() * .5); fxList.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: i % 2 ? c1 : c2, life: 1, s: 4 }); }
  SND.fire();
}
function confetti(n = 140) {
  if (REDUCED) return;
  const cv = $('kg-fx'), cols = ['#ffd84a', '#ff6b6b', '#6bc5ff', '#b8f36b', '#ffffff', '#ff9cf0'];
  for (let i = 0; i < n; i++) fxList.push({ x: Math.random() * cv.width, y: -10 - Math.random() * cv.height * .4, vx: rnd(-1, 1), vy: rnd(1.5, 3.5), c: cols[i % cols.length], life: 1.8, s: 6, conf: true, r: Math.random() * 6 });
}
function fxStep(ms) {
  const cv = $('kg-fx'), g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
  if (lines) {
    const p = (gnow() - lines.t0) / lines.ms;
    if (p >= 1) lines = null;
    else {
      const c = view.cur, cx = c.x + c.w / 2, cy = c.y + c.h * .5, R = Math.hypot(c.w, c.h) * .6;
      g.save(); g.globalAlpha = Math.sin(p * Math.PI) * .5; g.strokeStyle = '#fff'; g.lineWidth = 2;
      for (let i = 0; i < 46; i++) { const a = (i / 46) * Math.PI * 2 + i * 1.7, r0 = R * (.32 + ((i * 37) % 10) / 40); g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); }
      g.restore();
    }
  }
  const k = ms / 16.7;
  fxList = fxList.filter(f => { f.x += f.vx * k; f.y += f.vy * k; if (f.conf) { f.vx += Math.sin(f.y / 30 + f.r) * .03 * k; f.life -= .005 * k; } else { f.vy += .05 * k; f.vx *= .985; f.life -= .012 * k; } return f.life > 0 && f.y < cv.height + 20; });
  fxList.forEach(f => { g.globalAlpha = Math.max(0, Math.min(1, f.life)); g.fillStyle = f.c; if (f.conf) { g.save(); g.translate(f.x, f.y); g.rotate(f.y / 20 + f.r); g.fillRect(-3, -1.5, 6, 3); g.restore(); } else g.fillRect(f.x - 2, f.y - 2, 4, 4); });
  g.globalAlpha = 1;
}
function flash(op = .7) { const el = $('kg-flash'); el.style.transition = 'none'; el.style.opacity = op; requestAnimationFrame(() => { el.style.transition = 'opacity .5s'; el.style.opacity = 0; }); }

/* ── 動き（tween）。ラウンドをやめると、待っているものは CANCEL で止まる ── */
let run = 0;
const tweens = new Set();
function tween(ms, fn) {
  const tok = run;
  return new Promise(res => { tweens.add({ t0: gnow(), ms: Math.max(0, ms), fn, res, tok }); if (fn) fn(0); })
    .then(() => { if (tok !== run) throw CANCEL; });
}
const wait = ms => tween(ms, null);
function stepTweens() {
  const now = gnow();
  for (const tw of [...tweens]) {
    if (tw.tok !== run) { tweens.delete(tw); tw.res(); continue; }
    const p = tw.ms ? Math.min(1, (now - tw.t0) / tw.ms) : 1;
    if (tw.fn) tw.fn(p);
    if (p >= 1) { tweens.delete(tw); tw.res(); }
  }
}
// 相手のプレー中は「とばす」で待ち時間を終わらせる
let skipping = false;
const skipHooks = new Set();
function swait(ms) {
  if (skipping) return Promise.resolve();
  const tok = run;
  return new Promise((res, rej) => {
    let done = false;
    const end = () => { if (done) return; done = true; skipHooks.delete(end); if (tok !== run) rej(CANCEL); else res(); };
    skipHooks.add(end);
    wait(ms).then(end, () => { if (done) return; done = true; skipHooks.delete(end); rej(CANCEL); });
  });
}

/* ── 出題パネル（かるたラグビーと同じ見せ方。選択肢は3枚） ── */
const game = { deck: null, set: ALL, asked: [], answers: [], stats: null, state: '', me: [], cpu: [], hole: 0, wind: null, aimView: null };
let asking = null;
const ui = { timer: null };
function setRole(text, kind = 'me') { const el = $('kg-role'); el.textContent = text; el.className = kind === 'me' ? '' : kind; }
function setMsg(html) { $('kg-msg').innerHTML = html; }
function poemHTML(n) {
  const s = songOf(n);
  let k = [...(s.kimariji || '')].length;
  const kami = kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="kg-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }).join('<br>');
  return `<div class="kg-pset"><div class="kg-pfuda kg-pkami" style="--n:${longest(kamiLines(n))}"><p lang="ja">${kami}</p></div><div class="karuta_card kg-pfuda kg-ptori" data-n="${n}" lang="ja"><p></p></div></div><p class="nm">${poetOf(s)}</p>`;
}
function fillTori(root) {
  root.querySelectorAll('.kg-ptori').forEach(el => { const t = songOf(Number(el.dataset.n)).torihuda, p = el.querySelector('p'); if (window.FudaFace) window.FudaFace.render(p, t, { vcenter: true, big: true }); else p.innerHTML = t; });
}
function showPoem(n, ok) { const el = $('kg-poem'); el.className = ok ? 'ok' : 'ng'; el.innerHTML = poemHTML(n); el.hidden = false; fillTori(el); }
function hidePoem() { $('kg-poem').hidden = true; }
// 連続正解のランプ（5つ。いまの連続正解の数だけ光る）
function lamps() { const s = game.stats ? game.stats.streak % 5 : 0, full = game.stats && game.stats.streak && s === 0; $('kg-lamps').innerHTML = Array.from({ length: 5 }, (_, i) => `<i class="${full || i < s ? 'ok' : i === s ? 'now' : ''}"></i>`).join(''); }
function showQuestion(n, tag) {
  const q = $('kg-question'); hidePoem();
  if (n == null) { q.classList.add('empty'); $('kg-kami').innerHTML = ''; q.querySelector('.tag')?.remove(); return; }
  q.classList.toggle('shimo', REV());
  if (REV()) {
    let f = q.querySelector('.kg-qfuda');
    if (!f) { f = document.createElement('div'); f.className = 'karuta_card kg-qfuda'; f.innerHTML = '<p></p>'; q.prepend(f); }
    $('kg-kami').innerHTML = '';
    if (window.FudaFace) window.FudaFace.render(f.querySelector('p'), songOf(n).torihuda, { vcenter: true, big: true }); else f.querySelector('p').innerHTML = songOf(n).torihuda;
  } else {
    $('kg-kami').innerHTML = kamiHTML(n); q.style.setProperty('--n', longest(kamiLines(n)));
  }
  q.classList.remove('empty');
  let t = q.querySelector('.tag'); if (!t) { t = document.createElement('span'); t.className = 'tag'; q.appendChild(t); }
  t.textContent = tag;
  q.classList.remove('pop'); void q.offsetWidth; q.classList.add('pop');
  yomi.read(n, REV(), () => (DRA() ? game.asked[DR.me.length + 1] : game.deck && game.deck.peek()));
}
function renderChoices(nums) {
  const box = $('kg-choices'); box.innerHTML = '';
  nums.forEach((n, i) => {
    const s = songOf(n), b = document.createElement('button');
    b.type = 'button'; b.dataset.n = n; b.innerHTML = '<p></p>';
    b.setAttribute('aria-label', `${i + 1}：${ansOf(n).replace(/\s+/g, ' ')}`); b.disabled = true;
    if (REV()) { b.className = 'kg-choice kg-ckami'; b.style.setProperty('--n', longest(kamiLines(n))); b.querySelector('p').innerHTML = kamiHTML(n); }
    else {
      b.className = 'kg-choice karuta_card';
      if (window.FudaFace) window.FudaFace.render(b.querySelector('p'), s.torihuda, { vcenter: true, big: true }); else b.querySelector('p').innerHTML = s.torihuda;
    }
    b.addEventListener('click', () => pick(n));
    box.appendChild(b);
  });
}
function markChoices(correct, picked) {
  yomi.stop();
  $('kg-choices').querySelectorAll('.kg-choice').forEach(b => {
    const n = Number(b.dataset.n); b.disabled = true;
    if (n === correct && picked === correct) { b.classList.add('ok'); b.insertAdjacentHTML('beforeend', `<span class="kg-stamp">${T.stamp}</span>`); }
    else if (n === correct) b.classList.add('answer');
    else if (n === picked) b.classList.add('ng');
    else b.classList.add('dim');
  });
}
function ask(nums, correct, lim) {
  renderChoices(nums);
  const tok = run;
  return new Promise(res => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (tok !== run) { res(null); return; }
      $('kg-choices').querySelectorAll('.kg-choice').forEach(b => { b.disabled = false; });
      asking = { res, t0: gnow(), lim, correct };
      ui.timer = { t0: asking.t0, lim };
    }));
  }).then(r => { if (tok !== run || r == null) throw CANCEL; return r; });
}
function pick(n) {
  if (!asking) return;
  const a = asking; asking = null;
  const time = (gnow() - a.t0) / 1000;
  ui.timer = { ...ui.timer, stop: time };
  SND.select();
  a.res({ pick: n, time, timeout: false });
}
function timeUp() {
  if (!asking) return;
  const a = asking; asking = null;
  ui.timer = { ...ui.timer, stop: a.lim };
  a.res({ pick: null, time: a.lim, timeout: true });
}
let lastTick = 0;
const barHTML = b => `<i class="z big">${b[0]}</i><i class="z ok">${b[1]}</i><b class="needle"></b>`;
// 時間の棒：針が「ナイスショット（はじめの 1/3）・ショット」の帯の上を進む（かるたラグビーの攻撃と同じ）
function updateTimer() {
  const el = $('kg-timer'), bar = $('kg-bar'), t = ui.timer;
  if (bar.dataset.mode !== opt.mode) { bar.dataset.mode = opt.mode; bar.innerHTML = barHTML(DRA() ? TD.bar : T.bar); }
  if (!t) { el.textContent = ''; el.className = ''; bar.className = ''; bar.style.setProperty('--p', 0); return; }
  const e = t.stop != null ? t.stop : (gnow() - t.t0) / 1000, r = Math.min(1, e / t.lim), left = t.lim - e;
  el.textContent = t.stop != null ? T.sec(t.stop.toFixed(DRA() ? 3 : 2)) : T.of(e.toFixed(1), t.lim);
  el.className = `${r <= C.CONFIG.fastWithin ? '' : 's1'}${t.stop != null ? ' stop' : ''}`;
  bar.className = `zone${t.stop != null ? ' stop' : ''}`; bar.style.setProperty('--p', r);
  if (t.stop == null) {
    const sec = Math.ceil(left); if (left > 0 && sec <= 3 && sec !== lastTick) { lastTick = sec; SND.tick(); }
    if (e >= t.lim) timeUp();
  }
}

/* ── スコアボード（上） ── */
function updateHud() {
  const H = C.HOLES[game.hole] || C.HOLES[0];
  $('kg-holeno').textContent = T.holeNo(game.hole + 1, C.HOLES.length);
  $('kg-holeinfo').textContent = T.holeInfo(H.par, C.holeLength(H));
  const pars = C.HOLES.map(h => h.par);
  const row = (sp, arr, cur, you) => {
    const done = arr.filter(v => v != null), tp = C.toPar(done, pars.slice(0, done.length));
    return `<tr class="${sp}${you ? ' me' : ''}"><td class="tm"><i></i>${T.name[sp]}${you ? `<span class="yo">${T.you}</span>` : ''}</td><td class="now">${cur != null ? T.strokes(cur) : ''}</td><td class="run">${done.length ? T.toPar(tp) : '—'}</td></tr>`;
  };
  $('kg-score').querySelector('tbody').innerHTML = row(ME(), game.me, game.curMe, true) + row(RIVAL(), game.cpu, game.curCpu, false);
}
function showSound() { $('kg-sound').textContent = opt.sound === 'on' ? T.soundOn : T.soundOff; $('kg-sound').setAttribute('aria-pressed', String(opt.sound === 'on')); }

/* はじめてのヒント（この端末で1回ずつ。「わかった」か10秒で閉じる） */
const TIP_KEY = 'karuta-golf-tips';
let tipEnd = null;
async function tip(k) {
  const tok = run, seen = readJSON(TIP_KEY, {}), t = T.tips[k];
  if (!t || seen[k]) return;
  seen[k] = 1; saveJSON(TIP_KEY, seen);
  const el = $('kg-tip');
  el.innerHTML = `<div class="in"><span class="lb">${T.tipLabel}</span><b>${t[0]}</b><p>${t[1]}</p><button type="button">${T.tipOk}</button></div>`;
  el.hidden = false;
  await new Promise(res => {
    let done = false; const end = () => { if (done) return; done = true; tipEnd = null; res(); };
    tipEnd = end; const b = el.querySelector('button'); b.addEventListener('click', end); b.focus({ preventScroll: true }); wait(10000).then(end, end);
  });
  el.hidden = true; el.innerHTML = '';
  if (tok !== run) throw CANCEL;
}
const tipClose = () => { if (tipEnd) tipEnd(); };
// 大きな文字（ナイスショット！・バーディー！ など）。「｜」はスマホのときだけ改行
async function call(big, cls, ms, sub = '', w = wait) {
  const el = $('kg-call');
  const spBr = x => String(x).replace(/｜/g, '<br class="sp">');
  el.className = cls; el.innerHTML = `<div class="big">${spBr(big)}</div>${sub ? `<div class="sub">${spBr(sub)}</div>` : ''}`;
  const bg = el.querySelector('.big');
  const fit = () => {
    const maxW = el.clientWidth * .94, wd = bg.scrollWidth;
    if (wd > maxW) bg.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(bg).fontSize) * maxW / wd)}px`;
    const sb = el.querySelector('.sub'), top = bg.offsetTop, bottom = sb ? sb.offsetTop + sb.offsetHeight : top + bg.offsetHeight;
    el.style.setProperty('--kg-bh', `${bottom - top}px`); el.style.setProperty('--kg-bc', `${(top + bottom) / 2}px`);
  };
  fit();
  const ro = window.ResizeObserver ? new ResizeObserver(fit) : null; if (ro) [bg, el.querySelector('.sub'), el].forEach(x => x && ro.observe(x));
  try { await w(ms); } finally { if (ro) ro.disconnect(); el.className = ''; el.innerHTML = ''; el.style.removeProperty('--kg-bh'); el.style.removeProperty('--kg-bc'); }
}

/* ── 出題（1打に1問）。戻り値 { n, ok, time（正解した秒）, timeout } ── */
async function quiz(tag, role) {
  const n = game.deck.next(); game.asked.push(n);
  const lim = D().limit;
  setRole(role); lamps();
  showQuestion(n, tag); setMsg(game.again.delete(n) ? `<b class="y">${T.revenge}</b>` : '');
  $('kg-quiz').classList.remove('away');
  const r = await ask(C.choicesFor(n, game.set), n, lim);
  const ok = !r.timeout && r.pick === n, S = game.stats;
  markChoices(n, r.pick);
  S.q++; if (ok) { S.ok++; S.times.push(r.time); S.streak++; S.best = Math.max(S.best, S.streak); } else { S.streak = 0; if (!S.missed.includes(n)) S.missed.push(n); }
  game.answers.push({ n, ok }); lamps();
  if (ok) SND.ok(); else SND.ng();
  if (!ok) { game.deck.again(n); game.again.add(n); }
  setMsg(ok ? `<span><b class="ok">○</b>${T.okIn(r.time.toFixed(1))}</span>` : `<span><b class="ng">×</b>${r.timeout ? T.timeUp : T.wrong}${T.answerIs(ansOf(n))}<br><small>${T.again}</small></span>`);
  showPoem(n, ok);
  await wait(ok ? 1300 : 2500);
  hideQuiz();
  return { n, ok, time: r.time, timeout: r.timeout, lim };
}
function hideQuiz() { $('kg-quiz').classList.add('away'); ui.timer = null; hidePoem(); }

/* ── ショットの設定（クラブ・向き）。戻り値 { club, dir, power, target } ── */
let aimWait = null;
const ROLE = (first, club) => (club === 'putter' ? T.role.putt : first ? T.role.tee : T.role.shot);
function lineSlope(H, from, to) {   // パットの線の横の傾き（＋は右が高い＝ボールは左へ曲がる）
  const dir = C.aimAngle(from, to); let side = 0; const n = 6;
  for (let i = 1; i <= n; i++) { const t = i / (n + 1), x = lerp(from[0], to[0], t), y = lerp(from[1], to[1], t), [gx, gy] = C.gradAt(H, x, y); side += gx * Math.cos(dir) - gy * Math.sin(dir); }
  return side / n;
}
function aimPhase(ctx) {
  const { H, pos, surf, lie, first } = ctx, wind = game.wind, toCup = C.dist(pos, H.cup);
  const ok = C.clubsFor(surf, toCup);
  const s = { club: C.suggestClub(H, pos, surf, wind), off: 0 };
  if (!ok.includes(s.club)) s.club = ok[0];
  const box = $('kg-clubs'); box.innerHTML = '';
  C.CLUB_KEYS.forEach((k, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'kg-club'; b.dataset.k = k; b.setAttribute('role', 'radio');
    b.innerHTML = `<span class="no">${i + 1}</span><b>${T.club[k]}</b><small>${T.clubMax(k)}</small>`;
    b.disabled = !ok.includes(k);
    b.addEventListener('click', () => { if (!b.disabled) { setClubSel(k); SND.select(); } });
    box.appendChild(b);
  });
  const me = figs[ME()];
  const setClubSel = k => { s.club = k; s.off = 0; setClub(me.f, k); refresh(true); };
  const refresh = (clubChanged = false) => {
    const putt = s.club === 'putter';
    s.target = C.aimPoint(H, pos, s.club, wind);
    const d = C.dist(pos, s.target), base = C.aimAngle(pos, s.target);
    s.dir = base + Math.atan2(s.off, d);
    const c = C.CLUBS[s.club];
    if (!putt) s.power = C.powerFor(H, pos, s.club, d, lie, wind, s.dir);
    const carry = putt ? d : C.guideCarry(H, pos, s.club, s.power, lie, wind, s.dir);
    // 輪の大きさ：そのクラブで、ふつうの速さで正解したときのばらつき
    const rr = putt ? .35 : Math.max(1.2, carry * Math.tan(c.spread * .8 * Math.PI / 180) * 1.6);
    setAim(pos, s.dir, carry, rr, putt); showAim(true);
    game.aimView = { from: pos, end: [pos[0] + Math.sin(s.dir) * carry, pos[1] + Math.cos(s.dir) * carry], rr };
    box.querySelectorAll('.kg-club').forEach(b => { const on = b.dataset.k === s.club; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    // 情報
    $('kg-i-dist').textContent = T.toCup(toCup);
    const wk = C.windKind(wind, s.dir);
    $('kg-i-wind').textContent = T.windVal(wind.s, wk);
    $('kg-wind').style.setProperty('--a', `${(wind.a - s.dir) * 180 / Math.PI}deg`);
    $('kg-wind').classList.toggle('calm', wk === 'calm'); $('kg-wind').dataset.s = wind.s >= 4.5 ? '3' : wind.s >= 2.5 ? '2' : '1';
    $('kg-wind').setAttribute('aria-label', T.windVal(wind.s, wk));
    $('kg-i-lie').textContent = T.lie[lie];
    if (putt) { $('kg-i-elevl').textContent = T.slopeL; $('kg-i-elev').textContent = T.slope(lineSlope(H, pos, H.cup)); }
    else { const e = game.aimView.end; $('kg-i-elevl').textContent = T.elevL; $('kg-i-elev').textContent = T.elev(hAt(e[0], e[1]) - hAt(pos[0], pos[1])); }
    $('kg-aimtxt').textContent = T.aim(s.off, s.target[0] === H.cup[0] && s.target[1] === H.cup[1]);
    course.arrows.visible = putt || surf === 'green';
    // カメラ
    if (clubChanged) camTo(putt ? 'putt' : 'aim', { at: pos, dir: s.dir, len: carry });
    else Object.assign(st.cam, { dir: s.dir, len: carry });
    placeGolfer(me, pos[0], pos[1], s.dir); act(me, 'address', { putt });
    drawMap();
  };
  const nudge = k => { const d = C.dist(pos, s.target), step = s.club === 'putter' ? Math.max(.05, d * .012) : Math.max(.5, d * .012); s.off += k * step; const lim = Math.max(1.5, d * .8); s.off = Math.max(-lim, Math.min(lim, s.off)); refresh(); };
  setClub(me.f, s.club);
  refresh(true);
  $('kg-shot').classList.remove('away'); layout();
  $('kg-map').hidden = false; drawMap();
  return new Promise((res, rej) => {
    const go = () => {
      if (!aimWait) return;
      aimWait = null; $('kg-shot').classList.add('away'); showAim(false); SND.select();
      if (s.club === 'putter') s.power = C.powerFor(H, pos, 'putter', C.dist(pos, s.target), lie, wind, s.dir);
      res({ club: s.club, dir: s.dir, power: s.power, target: s.target });
    };
    aimWait = { go, nudge, club: k => { if (ok.includes(k)) { setClubSel(k); SND.select(); } }, drag: px => { const d = C.dist(pos, s.target); s.off += px * Math.max(.004, d / 380) * (s.club === 'putter' ? .7 : 1); const lim = Math.max(1.5, d * .8); s.off = Math.max(-lim, Math.min(lim, s.off)); refresh(); }, rej, s };
    $('kg-go').onclick = go;
  });
}
function cancelAim() { if (aimWait) { const w = aimWait; aimWait = null; w.rej(CANCEL); } $('kg-shot').classList.add('away'); showAim(false); }
// ◀ ▶：押している間はくり返す
['kg-left', 'kg-right'].forEach((id, i) => {
  const el = $(id); let tm = null;
  const stop = () => { clearInterval(tm); tm = null; };
  el.addEventListener('pointerdown', e => { e.preventDefault(); if (!aimWait) return; aimWait.nudge(i ? 1 : -1); stop(); tm = setInterval(() => { if (aimWait) aimWait.nudge(i ? 1 : -1); else stop(); }, 90); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => el.addEventListener(ev, stop));
});
// 画面のドラッグで向きを変える
(() => {
  const cv = $('kg-canvas'); let px = null;
  cv.addEventListener('pointerdown', e => { if (!aimWait) return; px = e.clientX; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (px == null || !aimWait) return; const dx = e.clientX - px; px = e.clientX; aimWait.drag(dx); });
  ['pointerup', 'pointercancel'].forEach(ev => cv.addEventListener(ev, () => { px = null; }));
})();

/* ── 打つ：スイング → ボールが飛ぶ（カメラが追う）→ 落ちる → 転がる ── */
async function animateShot(p, r, { fast = 1, cpu = false, power = 1 } = {}) {
  const putt = r.club === 'putter', f = p.f, dur = (putt ? 1250 : 1500) / fast;
  const W = cpu ? swait : wait;
  const tee = !!st.ball.tee;
  act(p, 'swing', { dur, putt, power });
  if (!putt) cutTo('swing', { at: r.path[0], dir: C.aimAngle(r.path[0], r.land) });
  if (!putt) setTimeout(() => SND.swing(), dur * .5 / SPEED);
  await W(dur * (putt ? IMPACT.putt : IMPACT.full));
  SND.hit(r.club, r.miss);
  const B0 = W3(r.path[0][0], r.path[0][1], .05);
  if (!putt) { burst(B0, surfOf(r.path[0]) === 'bunker' ? 'sand' : 'turf', 26); burst(B0.clone().add(v3(0, .1, 0)), 'spark', 10); st.cam.shake = .12; }
  st.ball = { mode: 'shot', r, t0: gnow(), fast, tee, x: r.path[0][0], y: r.path[0][1] }; st.hist = [];
  if (!cpu && !putt && !r.miss && r.carry > 60) speedLines(500);
  const shotDir = C.aimAngle(r.path[0], putt ? r.end : r.land);
  if (!putt) {
    // フィニッシュまで見せてから、飛ぶボールを追う。落ちる少し前に、落ちる所の横から見るカメラへ
    const T1 = r.T * 1000 / fast, hold = Math.min(820 / fast, T1 * .5);
    await W(hold);
    cutTo('chase', { dir: shotDir });
    await W(Math.max(0, T1 * .62 - hold));
    act(p, 'finish', { putt, power });
    const L = W3(r.land[0], r.land[1]), side = v3(Math.cos(shotDir), 0, Math.sin(shotDir));
    const fix = L.clone().addScaledVector(dirW(shotDir), 9).addScaledVector(side, -12).add(v3(0, 5.5, 0));
    cutTo('land', { fix });
    await W(T1 * .38);
    landFx(r);
  } else {
    act(p, 'finish', { putt });
    camTo('putt', { at: r.path[0], dir: shotDir, len: C.dist(r.path[0], HOLE.cup) });
  }
  if (r.result !== 'water' && r.result !== 'ob' && r.rollT > 0) await W(r.rollT * 1000 / fast);
  if (r.result === 'cup') { SND.cup(); burst(W3(...HOLE.cup, .1), 'spark', 24); await W(500 / fast); }
  st.ball = { mode: r.result === 'water' || r.result === 'cup' ? 'hidden' : 'rest', x: r.end[0], y: r.end[1] };
}
const surfOf = p => C.surfaceAt(HOLE, p[0], p[1]);
function landFx(r) {
  const L = W3(r.land[0], r.land[1]), s = C.surfaceAt(HOLE, r.land[0], r.land[1]);
  if (s === 'water') { const i = HOLE.ponds.findIndex(p => C.ellV(r.land[0], r.land[1], p) < 1), lv = i >= 0 ? C.waterLevel(HOLE, i) : L.y; const P = v3(L.x, lv + .02, L.z); burst(P, 'water', 70); ripple(P); SND.splash(); }
  else if (s === 'bunker') { burst(L, 'sand', 40); SND.sand(); }
  else if (s === 'ob') { burst(L.clone().add(v3(0, 2, 0)), 'tree', 30); SND.tree(); }
  else { burst(L, 'turf', 10); SND.land(); }
}

/* ── 1打（あなた）。戻り値：ホールの状態を進めたあとの { done（カップに入った）} ── */
async function shotTurn(pl) {
  const H = HOLE, { surf, lie } = C.lieOf(H, pl.pos, pl.first);
  const me = figs[ME()], rv = figs[RIVAL()];
  st.ball = { mode: 'rest', x: pl.pos[0], y: pl.pos[1], tee: pl.first };
  const dir0 = C.aimAngle(pl.pos, H.cup);
  placeGolfer(me, pl.pos[0], pl.pos[1], dir0); placeWatcher(rv, pl.pos[0], pl.pos[1], dir0);
  if (surf === 'green' && C.dist(pl.pos, H.cup) <= C.CONFIG.okDist) {   // OK：1打たして終わり
    cutTo('putt', { at: pl.pos, dir: dir0, len: 2 });
    act(me, 'address', { putt: true }); setClub(me.f, 'putter');
    pl.strokes++; game.curMe = pl.strokes; updateHud();
    SND.tap(); await call(T.ok, 'good', 1300, T.okSub);
    st.ball = { mode: 'hidden', x: H.cup[0], y: H.cup[1] };
    return { done: true };
  }
  cutTo(surf === 'green' ? 'putt' : 'aim', { at: pl.pos, dir: dir0, len: C.dist(pl.pos, H.cup) });
  if (pl.firstShotOfRound) { pl.firstShotOfRound = false; await tip('aim'); }
  if (surf === 'green' && !pl.puttTip) { pl.puttTip = true; tip('putt').catch(() => {}); }
  const wk = C.windKind(game.wind, dir0);
  if ((wk === 'left' || wk === 'right') && game.wind.s >= 3 && surf !== 'green') tip('wind').catch(() => {});
  if (game.wind.s >= 3 && surf !== 'green') SND.gust(game.wind.s);
  const a = await aimPhase({ H, pos: pl.pos, surf, lie, first: pl.first });
  tipClose();
  setClub(me.f, a.club);
  cutTo(a.club === 'putter' ? 'putt' : 'address', { at: pl.pos, dir: a.dir, len: C.dist(pl.pos, H.cup) });
  act(me, 'address', { putt: a.club === 'putter' });
  const role = ROLE(pl.first, a.club);
  const q = await quiz(role, `${role}・${T.club[a.club]}`);
  const qq = q.ok ? { ok: true, m: C.accuracyOf(q.time, q.lim) } : { ok: false, m: 1.2, miss: C.missShot(a.club) };
  const r = C.shoot(H, pl.pos, a.club, a.dir, a.power, qq, game.wind, lie);
  if (a.club === 'putter') game.stats.putts++;
  pl.strokes++; game.curMe = pl.strokes; updateHud(); game.aimView = null; drawMap();
  await animateShot(me, r, { power: a.power });
  const nice = q.ok && q.time <= q.lim * C.CONFIG.fastWithin;
  if (nice && !r.miss && (r.result === 'fairway' || r.result === 'green' || r.result === 'cup') && a.club !== 'putter') game.stats.nice++;
  await shotCall(r, { nice, me: true, putt: a.club === 'putter', from: pl.pos, strokes: pl.strokes, par: H.par });
  if (r.result === 'cup') return { done: true };
  if (r.result === 'water') { pl.strokes++; game.curMe = pl.strokes; updateHud(); pl.pos = C.dropFromWater(H, pl.pos, r.end); pl.first = false; }
  else if (r.result === 'ob') { pl.strokes++; game.curMe = pl.strokes; updateHud(); /* 同じ所から打ち直し（ティーならティーから） */ }
  else { pl.pos = r.end; pl.first = false; }
  game.wind = C.shiftWind(game.wind, opt.diff);
  return { done: false };
}
// 打ったあとの大きな文字と、観客の声・キャラクターの動き
async function shotCall(r, o) {
  const me = figs[ME()], rv = figs[RIVAL()];
  const H = HOLE, dc = C.dist(r.end, H.cup);
  if (r.miss) { await call(T.miss[r.miss], 'miss', 1200, o.putt ? '' : T.missSub); }
  if (r.result === 'cup') { if (o.strokes > 1) await call(T.cupIn, 'gold small', 1400); return; }
  if (r.result === 'water') { SND.aww(); act(me, 'slump', { dur: 900 }); await call(T.water, 'miss', 1900, T.waterSub); return; }
  if (r.result === 'ob') { SND.aww(); act(me, 'slump', { dur: 900 }); await call(T.ob, 'miss', 1900, T.obSub); return; }
  if (o.putt) {
    // おしい：カップのすぐ近くを通った
    let near = 9; r.roll.forEach(pt => { near = Math.min(near, Math.hypot(pt[0] - H.cup[0], pt[1] - H.cup[1])); });
    if (near < .35 && dc > .2) { SND.ooh(); await call(T.close, 'event', 1100); }
    return;
  }
  if (r.result === 'green') {
    const big = dc < 3;
    SND.clap(big ? 2 : 1); act(me, 'fist'); act(rv, 'clap', { look: rv.act && rv.act.look });
    await call(big ? T.pinClose : T.onGreen, 'good', 1500, T.toCup(dc));
    return;
  }
  if (r.result === 'fairway' && o.nice && !r.miss) { SND.clap(0); act(rv, 'clap', { look: rv.act && rv.act.look }); await call(T.nice, 'good', 1300); return; }
  const nm = { fairway: T.fair, rough: T.rough, bunker: T.bunker, fringe: T.fringe }[r.result] || '';
  if (nm) await call(nm, r.result === 'fairway' || r.result === 'fringe' ? 'event' : 'event cpu', 1100, `${T.toCup(dc)}`);
}

/* ── ホール ── */
async function holeIntro(hi, title, sub) {
  const H = HOLE;
  // 上空から、グリーン → ティーへ（ホールの全体を見せる）
  const G = W3(H.green.x, H.green.y), Tt = W3(H.tee[0], H.tee[1]);
  camTo('free'); st.cam.pos.set(G.x + 30, G.y + 60, G.z - 40); st.cam.look.copy(G); st.cam.tPos.copy(st.cam.pos); st.cam.tLook.copy(G);
  st.ball = { mode: 'rest', x: H.tee[0], y: H.tee[1], tee: true };
  SND.bird();
  const callP = call(title || T.holeCall(hi + 1), 'hole', 2600, sub || T.holeSub(H.par, C.holeLength(H), H.name)); callP.catch(() => {});   // 途中でやめたとき
  await tween(3000, p => {
    const e = easeIO(p), pos = new THREE.Vector3().lerpVectors(v3(G.x + 30, G.y + 60, G.z - 40), v3(Tt.x - 4, Tt.y + 26, Tt.z + 34), e);
    const look = new THREE.Vector3().lerpVectors(G, W3(H.tee[0], H.tee[1] + 90), e);
    st.cam.tPos.copy(pos); st.cam.tLook.copy(look); st.cam.pos.copy(pos); st.cam.look.copy(look);
  });
  await callP;
}
async function playHoleMe(hi) {
  const H = C.HOLES[hi], maxS = H.par + C.CONFIG.maxOver;
  const pl = { pos: H.tee.slice(), strokes: 0, first: true, firstShotOfRound: hi === 0, puttTip: !!readJSON(TIP_KEY, {}).putt };
  game.curMe = 0; game.curCpu = null; updateHud();
  game.wind = C.rollWind(opt.diff);
  while (true) {
    if (pl.strokes >= maxS) { await call(T.gaveUp, 'miss', 1600, T.gaveUpSub(C.CONFIG.maxOver)); pl.strokes = maxS; break; }
    const r = await shotTurn(pl);
    if (r.done) break;
  }
  game.me[hi] = pl.strokes; game.curMe = null; updateHud();
  await scoreCall(figs[ME()], pl.strokes, H.par, true);
}
// ホールのスコアの文字と演出
async function scoreCall(p, strokes, par, mine) {
  const name = C.scoreName(strokes, par), d = strokes - par, lbl = T.scoreLabel(name, d), other = figs[p.sp === 'panda' ? 'lion' : 'panda'];
  const look = p.f.root.position.clone(); look.y = 0;
  camTo('hero', { hero: p.f, heroSide: 0 }); faceYaw(p.f, Math.atan2(camera.position.x - p.f.root.position.x, camera.position.z - p.f.root.position.z));
  if (name === 'ace' || name === 'albatross' || name === 'eagle' || name === 'birdie') {
    act(p, 'cheer'); act(other, 'clap', { look: p.f.root.position.clone() });
    if (mine) { game.stats.birdies++; }
    if (name === 'birdie') { SND.fanfare(); SND.clap(2); if (mine) { firework(.3, .25); setTimeout(() => firework(.7, .22), 400 / SPEED); } }
    else { SND.win(); SND.clap(2); flash(.5); confetti(mine ? 180 : 90); if (mine) { firework(.3, .25); setTimeout(() => firework(.7, .22), 350 / SPEED); setTimeout(() => firework(.5, .15), 700 / SPEED); } }
    await call(lbl, 'gold', 2600, T.strokes(strokes), mine ? wait : swait);
  } else if (name === 'par') {
    act(p, 'fist'); SND.chime(); SND.clap(1);
    await call(lbl, 'good', 1800, T.strokes(strokes), mine ? wait : swait);
  } else {
    act(p, 'slump', { dur: 1000 }); SND.down();
    await call(lbl, d >= 2 ? 'miss' : 'event', 1800, T.strokes(strokes), mine ? wait : swait);
  }
}
// 相手のプレー：同じホールを（速く）回る。「とばす」で最後まで飛ばせる
async function cpuHole(hi) {
  const H = C.HOLES[hi], cpu = D().cpu, lim = D().limit, rv = figs[RIVAL()], me = figs[ME()];
  const res = C.playHole(H, opt.diff, () => C.cpuAnswer(cpu, lim), cpu.read);
  game.curCpu = 0; updateHud();
  skipping = false; $('kg-skip').hidden = false; $('kg-map').hidden = false;
  await call(T.cpuTurn(T.name[RIVAL()]), 'event cpu', 1600, T.cpuSub, swait);
  let n = 0;
  for (const s of res.shots) {
    if (skipping) break;
    const from = s.from, dir = s.okPutt ? C.aimAngle(from, H.cup) : C.aimAngle(from, s.land && s.club !== 'putter' ? s.land : s.end);
    placeGolfer(rv, from[0], from[1], dir); placeWatcher(me, from[0], from[1], dir);
    st.ball = { mode: 'rest', x: from[0], y: from[1], tee: n === 0 || (s.from[0] === H.tee[0] && s.from[1] === H.tee[1]) };
    n++;
    if (s.okPutt) { setClub(rv.f, 'putter'); act(rv, 'address', { putt: true }); cutTo('putt', { at: from, dir, len: 2 }); game.curCpu = n; updateHud(); SND.tap(); await swait(700); continue; }
    setClub(rv.f, s.club); act(rv, 'address', { putt: s.club === 'putter' });
    cutTo(s.club === 'putter' ? 'putt' : 'address', { at: from, dir, len: C.dist(from, H.cup) });
    await swait(500);
    if (skipping) break;
    game.curCpu = n; updateHud();
    await animateShot(rv, s, { fast: s.club === 'putter' ? 1.6 : 2.2, cpu: true });
    if (skipping) break;
    if (s.result === 'water' || s.result === 'ob') { SND.aww(); await call(s.result === 'water' ? T.water : T.ob, 'miss', 1100, T.penalty, swait); n++; game.curCpu = n; updateHud(); }
    else if (s.result === 'green' && s.club !== 'putter') SND.clap(0);
    await swait(250);
  }
  $('kg-skip').hidden = true;
  const total = res.strokes;
  game.cpu[hi] = total; game.curCpu = null; updateHud();
  st.ball = { mode: 'hidden', x: H.cup[0], y: H.cup[1] };
  // 最後：カップのそばで、相手の結果
  placeGolfer(rv, H.cup[0] - 1.2, H.cup[1] - 1.2, C.aimAngle([H.cup[0] - 1.2, H.cup[1] - 1.2], H.cup)); placeWatcher(me, H.cup[0] - 1.2, H.cup[1] - 1.2, 0);
  const was = skipping; skipping = false;
  await scoreCall(rv, total, H.par, false);
  void was;
}
// ホールの終わりのスコアカード
function scorecardHTML(final = false) {
  const pars = C.HOLES.map(h => h.par), sum = a => a.reduce((x, y) => x + (y || 0), 0);
  const cell = (s, p) => { if (s == null) return '<td>—</td>'; const nm = C.scoreName(s, p); return `<td class="sc ${nm}">${s}</td>`; };
  const row = (sp, arr, you) => `<tr class="${sp}"><th><i></i>${T.name[sp]}${you ? T.you : ''}</th>${pars.map((p, i) => cell(arr[i], p)).join('')}<td class="tot">${sum(arr)}<small>${T.toPar(C.toPar(arr.filter(v => v != null), pars.slice(0, arr.filter(v => v != null).length)))}</small></td></tr>`;
  return `<table class="kg-sc"><thead><tr><th></th>${pars.map((p, i) => `<th>${T.hole(i + 1)}</th>`).join('')}<th>${T.total}</th></tr><tr class="par"><th>${T.par}</th>${pars.map(p => `<td>${p}</td>`).join('')}<td>${sum(pars)}</td></tr></thead><tbody>${row(ME(), game.me, true)}${row(RIVAL(), game.cpu, false)}</tbody></table>${final ? '' : `<p class="kg-sc-note"><span class="sc birdie">　</span>バーディー以上　<span class="sc bogey">　</span>ボギー以下</p>`}`;
}
function showCard(hi) {
  const last = hi === C.HOLES.length - 1;
  $('kg-card-title').textContent = T.card(hi + 1);
  $('kg-card-body').innerHTML = scorecardHTML();
  $('kg-card-go').textContent = last ? T.cardLast : T.cardGo;
  $('kg-card').classList.remove('hidden'); $('kg-card-go').focus({ preventScroll: true });
  const tok = run;
  return new Promise((res, rej) => {
    cardWait = () => { cardWait = null; $('kg-card').classList.add('hidden'); SND.select(); res(); };
    $('kg-card-go').onclick = () => { if (cardWait) cardWait(); };
    if (tok !== run) rej(CANCEL);
  }).then(() => { if (tok !== run) throw CANCEL; });
}
let cardWait = null;

/* ── ラウンド ── */
async function playGame() {
  const tok = ++run; DR.phase = ''; $('kg-yard').hidden = true;
  game.set = [...opt.set]; game.deck = C.makeDeck(game.set); game.asked = []; game.answers = []; game.me = []; game.cpu = []; game.hole = 0;
  game.stats = { q: 0, ok: 0, times: [], streak: 0, best: 0, missed: [], nice: 0, putts: 0, birdies: 0 };
  game.again = new Set(); game.aimView = null;
  $('kg-result').classList.add('hidden'); $('kg-card').classList.add('hidden'); $('kg-call').className = ''; $('kg-call').innerHTML = '';
  try {
    for (let hi = 0; hi < C.HOLES.length; hi++) {
      game.hole = hi; game.state = 'hole';
      buildHole(hi); updateHud(); $('kg-map').hidden = true;
      Object.values(figs).forEach(p => { p.act = null; });
      placeGolfer(figs[ME()], HOLE.tee[0], HOLE.tee[1], 0); placeWatcher(figs[RIVAL()], HOLE.tee[0], HOLE.tee[1], 0);
      await holeIntro(hi); if (tok !== run) return;
      $('kg-map').hidden = false; layout();
      game.state = 'me'; await playHoleMe(hi);
      game.state = 'cpu'; await cpuHole(hi);
      game.state = 'card'; await showCard(hi);
    }
  } catch (e) {
    if (e === CANCEL) return;
    throw e;
  }
  gameSet();
}
function gameSet() {
  const res = C.outcome(game.me, game.cpu);
  game.asked.forEach(n => { if (!opt.met.includes(n)) opt.met.push(n); }); saveJSON(OPT_KEY, opt);
  const ka = KA();
  if (ka && ka.record) ka.record({ took: game.answers.filter(a => a.ok).map(a => a.n), lost: game.answers.filter(a => !a.ok).map(a => a.n) });
  SND[res === 'lose' ? 'lose' : 'win']();
  if (res === 'win') { SND.clap(2); confetti(160); firework(.3, .25); setTimeout(() => firework(.7, .22), 400 / SPEED); setTimeout(() => firework(.5, .15), 800 / SPEED); }
  const me = figs[ME()], rv = figs[RIVAL()];
  act(me, res === 'win' ? 'cheer' : res === 'lose' ? 'slump' : 'stand', { dur: 1000 }); act(rv, res === 'lose' ? 'cheer' : res === 'win' ? 'clap' : 'stand', { dur: 1000, look: me.f.root.position.clone() });
  const rec = readJSON(REC_KEY, {}); const r = rec[opt.diff] || { w: 0, l: 0, d: 0 };
  r[res === 'win' ? 'w' : res === 'lose' ? 'l' : 'd']++; rec[opt.diff] = r; saveJSON(REC_KEY, rec);
  showResult(res, r);
}
function songItem(n) {
  const s = songOf(n);
  return `<li><a href="${poemPage(n)}" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${n}：${s.name}</small><span class="uta" lang="ja">${kanaKamiHTML(n)}　${kanaShimo(n)}</span></span></a></li>`;
}
function showResult(res, r) {
  const S = game.stats, pars = C.HOLES.map(h => h.par), sum = a => a.reduce((x, y) => x + y, 0);
  const pct = S.q ? `${Math.round(S.ok / S.q * 100)}%` : '—';
  const avg = S.times.length ? `${(S.times.reduce((a, b) => a + b, 0) / S.times.length).toFixed(1)}秒` : '—';
  const missed = S.missed.map(songItem).join('');
  const a = sum(game.me), b = sum(game.cpu);
  $('kg-result-body').innerHTML = `
    <p class="kg-outcome ${res}">${res === 'lose' ? T.outcome.lose(T.name[RIVAL()]) : T.outcome[res]}<small>${T.result(a, b, T.toPar(C.toPar(game.me, pars)), T.toPar(C.toPar(game.cpu, pars)))}</small></p>
    ${scorecardHTML(true)}
    <div class="kg-stats">
      ${[S.ok, pct, avg, S.nice, S.putts, S.best, S.q, S.birdies].map((v, i) => `<div><small>${T.stats[i]}</small><b>${v}</b></div>`).join('')}
    </div>
    <p class="kg-rec">${T.rec(DL(), r)}</p>
    <h3 class="kg-sub">${missed ? T.missed : T.noMiss}</h3>${missed ? `<ul class="kg-missed">${missed}</ul>` : ''}`;
  const ka = KA(), box = document.createElement('div'); $('kg-result-body').appendChild(box);
  if (ka && ka.weakBox) ka.weakBox(box, { lang: LANG, cards: (ns, el) => { el.innerHTML = `<ul class="kg-missed">${ns.filter(n => songOf(n)).map(songItem).join('')}</ul>`; } });
  $('kg-result-title').textContent = 'ホールアウト'; $('kg-again').textContent = 'もう1ラウンド';
  $('kg-result').classList.remove('hidden'); $('kg-result-body').scrollTop = 0;
  $('kg-again').focus({ preventScroll: true });
}

/* ── ドラコンチャレンジ。ルールの判定・飛距離・弾道・旗包みの形は js/karuta-golf-dracon.js ──
   流れ：コースの紹介 → 相手の1打 → あなたの1打 → 結果
   1打：1問目 → 振り上げる → 2問目 → 振り下ろす（当たる・空振り）→ 100・200・300ヤードで1問ずつ → 旗包み・落ちる */
const DREC_KEY = 'karuta-golf-dracon-record';
const DR = { me: [], cpu: [], cpuAll: [], gate: 0, hover: null, phase: '', live: null, tag: null, crowd: [], cheer: false };
const yd = v => v.toFixed(1), sec3 = ms => (ms / 1000).toFixed(3);
const TD = {
  no: (i, n) => `${i}/${n}問`, goal: g => `${g}ヤード`, sec: ms => `${sec3(ms)}秒`,
  bar: ['速い', 'ふつう'], tag: '上の句', intro: 'ドラコン対決', introSub: g => `${g}ヤード先の旗をねらえ！`,
  gates: ['振り上げる前', '振り下ろす前', '100ヤード', '200ヤード', '300ヤード'], whiff: '空振り！', redo: 'もう1回だけ打てます', noRedo: '記録は0ヤード',
  okIn: ms => `${sec3(ms)}秒で正解！`, rival: (sp, a) => `${sp === 'panda' ? '🐼' : '🦁'} <b class="${a.ok ? 'ok' : 'ng'}">${a.ok ? '○' : '×'}</b> ${sec3(a.ms)}秒`,
  fly: '飛距離', left: v => `ゴールまで あと ${yd(v)}ヤード`, reach: 'ピンにとどく！', unit: 'ヤード',
  shot: nm => `${nm}のショット`, wrap: '旗包み', wrapSub: '全問正解！', hio: 'HOLE IN ONE!', hioSub: 'ホールインワン',
  yards: v => `${yd(v)}ヤード`, big: 'ビッグドライブ！', best: '自己ベスト！',
  title: '結果', again: 'もう一度', head: ['正解', '合計時間', '飛距離'], q: n => `${n}問`, ace: 'ホールインワン',
  res: { win: 'あなたの勝ち！', lose: nm => `${nm}の勝ち`, draw: '引き分け' }, byTime: '2人ともホールインワンなので、合計時間の短いほうが勝ち',
  stats: ['平均の時間', 'いちばん速い', '自己ベスト', '旗包み'], times: n => `${n}回`, songs: '出題された歌（タップで歌のページへ）',
  rec: (l, r) => `${l}の成績：${r.w}勝 ${r.l}敗 ${r.d}分`, recStart: (l, r) => `${l}の成績：<b>${r.w}</b>勝 <b>${r.l}</b>敗 <b>${r.d}</b>分　自己ベスト <b>${yd(r.best)}</b>ヤード${r.hio ? `　旗包み <b>${r.hio}</b>回` : ''}`,
  noRec: l => `${l}は、まだ記録がありません。`, quit: 'ドラコンをやめますか？',
  diffHint: { easy: '1問8秒。相手はゆっくりです。', normal: '1問6秒です。', hard: '1問4秒。相手も速く答えます。' },
};
// 上の表示：何問目か・ゴールまでの距離、2人の○×と合計時間
function draconHud() {
  const n = X.DRACON.questions, lim = D().limit;
  $('kg-holeno').textContent = TD.no(Math.min(n, DR.gate + 1), n); $('kg-holeinfo').textContent = TD.goal(X.DRACON.goal);
  const row = (sp, a, you, done) => {
    const t = X.playOf(a, lim), ls = a.map(x => (x.ok ? '<i class="ok">○</i>' : '<i class="ng">×</i>')).join('') + (t.done ? '' : '<i>・</i>'.repeat(n - t.passed));
    return `<tr class="${sp}${you ? ' me' : ''}"><td class="tm"><i></i>${T.name[sp]}</td><td class="ox">${ls}</td><td class="run">${done != null ? `${yd(done)}<small>yd</small>` : a.length ? `${sec3(t.ms)}<small>秒</small>` : '—'}</td></tr>`;
  };
  $('kg-score').querySelector('tbody').innerHTML = row(ME(), DR.me, true, DR.doneMe) + row(RIVAL(), DR.cpu, false, DR.doneCpu);
}
// 飛距離の表示：飛んでいる間、ボールの位置から毎フレーム
function showYards(v, label, sub) {
  const el = $('kg-yard'), g = X.DRACON.goal; el.hidden = false;
  el.classList.toggle('full', v >= g);
  $('kg-yard-l').textContent = label; $('kg-yard-n').textContent = yd(v); $('kg-yard-s').textContent = sub ?? (v >= g ? TD.reach : TD.left(g - v));
  el.style.setProperty('--y', Math.min(1, v / g));
}
const putBall = q => { const [x, y, h] = X.flight(q); st.ball = { mode: 'free', x, y, h, fly: true, tee: q < .02 }; };
// 出題中のボール：ほとんど止まって見えるくらい、ゆっくり進む
const hoverQ = () => DR.hover.q + .01 * (1 - Math.exp(-(gnow() - DR.hover.t0) / 2500));
function stepDracon() {
  if (DR.hover) putBall(hoverQ());
  if (!DR.live) return;
  const b = ball.position, v = Math.min(DR.live.max, Math.hypot(b.x, b.z) / X.YARD);
  DR.live.v = Math.max(DR.live.v, v); showYards(DR.live.v, TD.fly);
}
// コースの飾り：100・200・300ヤードの線と数字、ピンの上の「400」、観客
function draconDecor(gp, H) {
  const flat = (w, l, seg, y0, mat) => {
    const g = new THREE.PlaneGeometry(w, l, seg, 4), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, C.heightAt(H, p.getX(i), y0 + p.getY(i)) + .06);
    g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, mat); m.position.set(0, 0, -y0); m.receiveShadow = true; gp.add(m);
  };
  [100, 200, 300].forEach(v => {
    const y = v * X.YARD, line = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .8, depthWrite: false });
    flat(C.fairwayAt(H, y).w, .5, 24, y, line);
    flat(17, 11, 8, y + 7.5, new THREE.MeshBasicMaterial({ transparent: true, opacity: .85, depthWrite: false, map: canvasTex(512, 330, (g, w, h) => { g.fillStyle = '#fff'; g.font = '900 250px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(v), w / 2, h / 2 + 12, w - 20); }) }));
  });
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true, sizeAttenuation: false, fog: false, map: canvasTex(256, 160, (g, w) => {
    g.fillStyle = '#c8102e'; g.beginPath(); g.roundRect(8, 8, w - 16, 104, 24); g.fill(); g.beginPath(); g.moveTo(w / 2 - 22, 110); g.lineTo(w / 2 + 22, 110); g.lineTo(w / 2, 154); g.fill();
    g.fillStyle = '#fff'; g.font = '900 78px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(X.DRACON.goal), w / 2, 64); }) }));
  tag.center.set(.5, 0); tag.scale.set(.075, .047, 1); tag.position.set(H.cup[0], hAt(...H.cup) + 3, -H.cup[1]); tag.renderOrder = 9; gp.add(tag); DR.tag = tag;
  // 観客：グリーンのまわり（ティーの側はあけておく）と、ティーの両わき
  const spots = [], rng = (() => { let s = 77; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
  for (let ring = 0; ring < 3; ring++) for (let a = -2.2; a <= 2.2; a += .085) spots.push([H.green.x + Math.sin(a) * (20 + ring * 1.5) * 1.1, H.green.y + Math.cos(a) * (19 + ring * 1.5), rng()]);
  [-1, 1].forEach(s => { for (let r = 0; r < 2; r++) for (let y = -9; y < 14; y += 1.1) spots.push([s * (12 + r * 1.4 + rng() * .3), y, rng()]); });
  const mk = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = true; return m; };
  DR.crowd = [0, 1].map(k => {
    const list = spots.filter((_, i) => i % 2 === k), n = list.length, g = new THREE.Group(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), one = v3(1, 1, 1);
    const std = c => new THREE.MeshStandardMaterial({ color: c, roughness: .8 });
    const body = mk(new THREE.CapsuleGeometry(.2, .32, 4, 10).translate(0, .4, 0), std(k ? 0x2a5cc8 : 0xd42a3c), n), head = mk(new THREE.SphereGeometry(.31, 16, 12).translate(0, .95, 0), std(k ? 0xf7b23a : 0xfbfbf8), n);
    const extra = k ? new THREE.TorusGeometry(.31, .11, 8, 14).translate(0, .95, -.06) : mergeGeometries([-1, 1].map(s => new THREE.SphereGeometry(.11, 10, 8).translate(s * .22, 1.2, 0)));
    const face = mergeGeometries([-1, 1].map(s => new THREE.SphereGeometry(.05, 8, 6).translate(s * .11, .97, .28)).concat(new THREE.SphereGeometry(.035, 8, 6).translate(0, .88, .3)));
    const ex = mk(extra, std(k ? 0xc2531d : 0x202027), n), fc = mk(face, std(0x1a1410), n);
    list.forEach(([x, y, r], i) => { const near = y < 60, tx = near ? 0 : H.cup[0], ty = near ? y : H.cup[1]; M.compose(v3(x, C.heightAt(H, x, y) - .02, -y), q.setFromAxisAngle(_UP, Math.atan2(tx - x, -(ty - y)) + (r - .5) * .3), one.setScalar(1 + r * .25)); [body, head, ex, fc].forEach(m => m.setMatrixAt(i, M)); });
    [body, head, ex, fc].forEach(m => g.add(m)); gp.add(g); return g;
  });
}
function stepCrowd(now) {
  DR.crowd.forEach((g, k) => { g.position.y = DR.cheer ? Math.abs(Math.sin(now / 170 + k * 1.6)) * .28 : 0; });
  if (DR.tag) { const d = camera.position.distanceTo(DR.tag.position); DR.tag.visible = d > 60 && !course.wrap; }
}
// 2人の立つ所：打つ人はボールの前、もう1人はそのうしろで素振り
function draconStand(p, other, practice = false) {
  placeGolfer(p, 0, 0, 0); setClub(p.f, 'driver'); act(p, 'address');
  if (practice) { placeGolfer(other, -.5, -2.3, 0); setClub(other.f, 'driver'); act(other, 'address'); } else placeWatcher(other, 0, 0, 0);
  st.ball = { mode: 'rest', x: 0, y: 0, tee: true };
}
// 動き（相手のショットのときは「とばす」で終わりにできる）
async function draconTween(ms, fn, cpu) {
  if (!cpu) return tween(ms, fn);
  let live = !skipping; if (live) tween(ms, p => { if (live) fn(p); }).catch(() => {});
  await swait(ms); live = false; fn(1);
}
/* 出題（k：0〜4 の何問目か）。答えの時間はミリ秒 */
async function draconQuiz(k) {
  const n = game.asked[DR.me.length], lim = D().limit;
  setRole(TD.gates[k]); draconLamps(); showQuestion(n, TD.tag); setMsg('');
  $('kg-quiz').classList.remove('away'); layout();
  const r = await ask(C.choicesFor(n, ALL), n, lim);
  const ok = !r.timeout && r.pick === n, a = { n, ok, ms: Math.min(lim * 1000, X.toMs(r.time)) };
  markChoices(n, r.pick); DR.me.push(a); draconLamps(ok); draconHud();
  ui.timer = { ...ui.timer, stop: a.ms / 1000 };
  if (ok) { SND.ok(); burst(ball.position.clone(), 'spark', 24); } else SND.ng();
  setMsg(`<span>${ok ? `<b class="ok">○</b>${TD.okIn(a.ms)}` : `<b class="ng">×</b>${r.timeout ? T.timeUp : T.wrong}（正解は上の札）`}</span>`);
  showPoem(n, ok);
  await wait(ok ? 1000 : 2300);
  hideQuiz(); return a;
}
// 1問答える（相手は、先に決めてある答えを見せるだけ）。戻り値は答えたあとの進み方（X.playOf）
async function draconAsk(p, k, cpu) {
  DR.gate = k; draconHud(); const lim = D().limit;
  if (!cpu) { await draconQuiz(k); return X.playOf(DR.me, lim); }
  await swait(450); const a = DR.cpuAll[DR.cpu.length]; DR.cpu.push(a); draconHud();
  if (!skipping) { if (a.ok) SND.ok(); else SND.ng(); await call(TD.rival(p.sp, a), 'gate', 800, TD.gates[k], swait); }
  return X.playOf(DR.cpu, lim);
}
function draconLamps(ok) { $('kg-lamps').innerHTML = Array.from({ length: X.DRACON.questions }, (_, i) => `<i class="${i < DR.gate ? 'ok' : i === DR.gate ? (ok == null ? 'now' : ok ? 'ok' : 'ng') : ''}"></i>`).join(''); }
/* スイング：1問目 → 振り上げる → 2問目 → 振り下ろす。戻り値：当たったか */
const TOP = .55;   // 振り上げきった所（SWING の表）
async function draconSwing(p, cpu) {
  const W = cpu ? swait : wait, TW = (ms, fn) => draconTween(ms, fn, cpu), off = () => cpu && skipping;
  const pose = (q, hold) => { p.act = { kind: 'swing', p: q, hold, t0: gnow(), dur: 0 }; };
  st.ball = { mode: 'rest', x: 0, y: 0, tee: true }; act(p, 'address'); cutTo('duel', { at: [0, 0], dir: 0 });
  let from = 0, s = await draconAsk(p, 0, cpu);
  if (s.passed === 1) {
    await TW(800, q => pose(TOP * easeIO(q))); pose(TOP, true); from = TOP;
    s = await draconAsk(p, 1, cpu);
  }
  cutTo('swing', { at: [0, 0], dir: 0 });
  if (!s.hit) {   // 空振り：ボールの上を通りすぎて、勢いあまってくるり
    if (!from) await TW(550, q => pose(TOP * easeIO(q)));
    if (!off()) SND.swing();
    await TW(430, q => pose(lerp(TOP, 1, ease(q))));
    const yaw = p.f.yaw; await TW(600, q => { p.f.yaw = yaw + Math.PI * 2 * easeIO(q); }); p.f.yaw = yaw;
    act(p, 'slump', { dur: 500 });
    if (!off()) { SND.aww(); await call(TD.whiff, 'miss low', 1900, s.done ? TD.noRedo : TD.redo, W); }
    return false;
  }
  // 当たる：足を上げてためて、振りぬく
  const dur = 2300, t0 = SUPER.top, cam0 = st.cam.pos.clone(); act(p, 'swing', { super: true, dur }); p.act.t0 -= dur * t0; SND.charge();
  let swung = false;
  await TW(dur * (SUPER.hit - t0), q => {
    if (off()) return;
    st.cam.mode = 'free'; const f = p.f.root.position; st.cam.tPos.set(cam0.x - .3 * q, cam0.y - .4 * q, cam0.z + .1 * q); st.cam.tLook.set(f.x + .15, f.y + .68, f.z);
    if (q > .1 && q < .75 && Math.random() < .5) { const c = p.f.club; c.updateWorldMatrix(true, false); burst(c.localToWorld(v3(0, -p.f.grip.L, 0)), 'gold', 2); }
    if (q > .72 && !swung) { swung = true; SND.swing(); }
  });
  if (!off()) { const B0 = W3(0, 0, .05); SND.hit('driver'); SND.boom(1.2); flash(.6); burst(B0, 'turf', 55); burst(B0.clone().add(v3(0, .12, 0)), 'spark', 36); ripple(B0.clone().add(v3(0, .05, 0))); st.cam.shake = .4; speedLines(600); }
  return true;
}
/* 飛んでいる間：100・200・300ヤードで1問ずつ。戻り値：最後の { s（進み方）, q（ボールの所） } */
async function draconFly(p, cpu, s) {
  const W = cpu ? swait : wait, TW = (ms, fn) => draconTween(ms, fn, cpu), off = () => cpu && skipping, seg = X.flyTime() * 1000 / 4;
  st.hist = []; DR.live = { v: 0, max: X.DRACON.goal }; SND.fly(1.4);
  let q0 = 0, cut = false;
  for (let k = 1; k <= 3; k++) {
    const q1 = X.gateAt(k), from = q0;
    await TW(seg / (.8 + .5 * s.speed), q => { putBall(lerp(from, q1, q)); if (!cut && (q > .32 || q === 1) && !off()) { cut = true; cutTo('chase', { dir: 0 }); } });
    if (k === 1) act(p, 'finish');
    DR.hover = { q: q1, t0: gnow() };
    s = await draconAsk(p, k + 1, cpu);
    q0 = hoverQ(); DR.hover = null;
    if (s.done && !s.hio) break;
    if (!off()) { SND.boom(.7); SND.fly(1.2); speedLines(700); burst(ball.position.clone(), 'gold', 50); st.cam.shake = .2; }   // 正解：もうひとのび
  }
  return { s, q: q0 };
}
/* 旗に届かないとき：失速して落ちて、はねて、止まる */
async function draconFall(s, q, cpu) {
  const W = cpu ? swait : wait, r = X.buildFall(q, s.yards, s.passed < X.DRACON.questions);
  DR.live = { v: DR.live.v, max: s.yards }; st.ball = { mode: 'shot', r, t0: gnow(), fast: 1, tee: false, x: 0, y: 0 };
  if (cpu && skipping) return r;
  if (s.passed < X.DRACON.questions) SND.down();
  await W(r.T * 450);
  cutTo('land', { fix: W3(...r.land).add(v3(-9, 4.5, -10)) });
  await W(r.T * 550);
  if (!(cpu && skipping)) { landFx(r); burst(W3(...r.land), 'turf', 40); st.cam.shake = .08; }
  await W(r.rollT * 1000); return r;
}
/* 旗包み：旗の中央にめりこむ → 0.5秒、旗がボールを包む → ストンとカップイン */
async function draconWrap(p, cpu, q0) {
  const TW = (ms, fn) => draconTween(ms, fn, cpu), off = () => cpu && skipping, W = cpu ? swait : wait;
  const gold = on => trail.forEach(s => s.material.color.set(on ? 0xffd040 : 0xffffff));
  const cup = W3(...HOLE.cup), M = X.WRAP.ms, Q = X.WRAP.near, near = Math.min(1, Math.max(.75, view.w / view.h)), H0 = hAt(...HOLE.cup);
  game.wind = { a: Math.PI / 2, s: 5 };   // 旗を右へ、いっぱいに開かせておく
  gold(true); call(TD.wrap, 'gold', 1500, TD.wrapSub, W).catch(() => {});
  await TW(X.flyTime() * 1000 * (Q - q0) * .9, q => putBall(lerp(q0, Q, q)));
  // 旗のうしろから、向かってくるボールを見せて、当たる直前に旗のアップへ
  const look = (x, y, z, lx, ly, lz) => { st.cam.tPos.set(cup.x + x, cup.y + y, cup.z + z); st.cam.tLook.set(cup.x + lx, cup.y + ly, cup.z + lz); };
  const snap = () => { camTo('free'); st.cam.pos.copy(st.cam.tPos); st.cam.look.copy(st.cam.tLook); };
  look(2.6 * near, 1.75, -4.4, .5, 2.15, 2); snap();
  await TW(M.near, q => putBall(lerp(Q, X.WRAP.close, q)));
  const cl = view.w < view.h ? .52 : 1;   // 縦長の画面では、もっと近くから
  look(1.75 * cl, 2.5, 1.7 * cl, .3, 2.16, 0); snap();
  await TW(M.hit, q => putBall(lerp(X.WRAP.close, 1, q)));
  const at = s => { st.ball = { mode: 'free', x: HOLE.cup[0] + s.x, y: HOLE.cup[1] + s.z, h: H0 + s.y, fly: false }; };
  if (!off()) { SND.land(); SND.flap(M.wrap / 1000); st.cam.shake = .1; }
  await TW(M.wrap, t => { const s = X.wrapCatch(t); at(s); course.wrap = s; });
  // 旗からこぼれて、まっすぐカップへ。旗は風にもどる
  const e = X.wrapCatch(1), T1 = Math.max(M.drop, M.open);
  await TW(T1, t => {
    const ms = t * T1, u = Math.min(1, ms / M.drop), o = Math.min(1, ms / M.open);
    st.ball = { mode: 'free', x: HOLE.cup[0] + e.x, y: HOLE.cup[1] + e.z * (1 - u), h: H0 + lerp(e.y, -.12, u * u), fly: false };
    course.wrap = o < 1 ? { ...e, q: e.q * (1 - easeIO(o)), z: e.z * (1 - o) } : null;
    const c = lerp(cl, 1.25, u); look(1.75 * c, 2.5 - .9 * u, 1.7 * c, .3 - .2 * u, 2.16 - 1.75 * u * u, 0);
  });
  st.ball = { mode: 'hidden', x: HOLE.cup[0], y: HOLE.cup[1] }; course.wrap = null; gold(false);
  DR.live = null; showYards(X.DRACON.goal, TD.fly, TD.hioSub);
  if (!off()) { SND.cup(); burst(cup.clone().add(v3(0, .15, 0)), 'gold', 160); ripple(cup.clone().add(v3(0, .06, 0))); st.cam.shake = .2; await W(500); if (!off()) flash(.6); }
}
/* 1人分の1打 */
async function draconTurn(p, other, cpu) {
  const W = cpu ? swait : wait, lim = D().limit, all = () => (cpu ? DR.cpu : DR.me);
  const done = v => { if (cpu) { DR.cpu = DR.cpuAll.slice(); DR.doneCpu = v; } else DR.doneMe = v; draconHud(); };
  DR.phase = game.state = cpu ? 'cpu' : 'me'; DR.gate = 0; DR.live = DR.hover = null; DR.cheer = false; course.wrap = null; draconHud(); $('kg-map').hidden = false; drawMap(); $('kg-yard').hidden = true;
  draconStand(p, other); cutTo('address', { at: [0, 0], dir: 0, len: 300 }); SND.gust(3);
  await call(TD.shot(T.name[p.sp]), cpu ? 'event cpu' : 'event', 1300, '', W);
  let hit = false; while (!hit && !X.playOf(all(), lim).done) hit = await draconSwing(p, cpu);
  if (!hit) { done(0); return; }
  const f = await draconFly(p, cpu, X.playOf(all(), lim)), res = f.s;
  if (res.hio) {
    await draconWrap(p, cpu, f.q); done(res.yards); if (cpu && skipping) return;
    DR.cheer = true; SND.victory(); SND.clap(2); confetti(cpu ? 90 : 220);
    [[.3, .25, 0], [.7, .22, 350], [.5, .15, 700], [.2, .35, 1100], [.8, .33, 1500]].slice(0, cpu ? 2 : 5).forEach(([x, y, t]) => setTimeout(() => { if (DR.phase) firework(x, y); }, t / SPEED));
    const cp = call(TD.hio, 'gold hio', 3400, TD.hioSub, W); cp.catch(() => {});
    await W(1300);
    // グリーンで喜ぶ（ピンのとなり）
    const gx = HOLE.cup[0] - 1.1, gy = HOLE.cup[1] - .4;
    p.f.ground = hAt(gx, gy); p.f.root.position.copy(W3(gx, gy)); faceYaw(p.f, .35); act(p, 'cheer'); cutTo('hero', { hero: p.f, heroSide: .1 });
    await cp; return;
  }
  const r = await draconFall(res, f.q, cpu);
  DR.live = null; showYards(res.yards, TD.fly); done(res.yards);
  st.ball = { mode: 'rest', x: r.end[0], y: r.end[1] };
  if (cpu) draconMark(r.end, p.sp); if (cpu && skipping) return;
  const good = res.yards >= 300, ok = res.yards >= 200;
  if (good) { SND.clap(2); DR.cheer = true; } else if (ok) SND.clap(1); else SND.aww();
  await call(TD.yards(res.yards), good ? 'good' : ok ? 'event' : 'miss', cpu ? 1700 : 2000, good ? TD.big : TD.left(X.DRACON.goal - res.yards), W);
}
// 相手の落ちた所に立てる印（あなたが打つときの目標になる）
function draconMark(end, sp) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true, sizeAttenuation: false, fog: false, map: canvasTex(160, 200, (g, w) => { g.fillStyle = sp === 'panda' ? '#d42a3c' : '#2a5cc8'; g.beginPath(); g.arc(w / 2, 76, 70, 0, 7); g.fill(); g.beginPath(); g.moveTo(w / 2 - 34, 130); g.lineTo(w / 2 + 34, 130); g.lineTo(w / 2, 194); g.fill(); g.font = '92px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sp === 'panda' ? '🐼' : '🦁', w / 2, 82); }) }));
  s.center.set(.5, 0); s.scale.set(.04, .05, 1); s.position.copy(W3(end[0], end[1], .2)); s.renderOrder = 9; course.group.add(s);
}
async function playDracon() {
  const tok = ++run, lim = D().limit;
  Object.assign(DR, { me: [], cpu: [], gate: 0, hover: null, live: null, phase: 'intro', doneMe: null, doneCpu: null, cheer: false });
  DR.cpuAll = X.cpuPlay(opt.diff, lim);
  game.asked = X.pickSongs(ALL, opt.dseen, Math.random, X.DRACON.questions + X.DRACON.swing * (X.DRACON.tries - 1)); game.stats = null; game.aimView = null; game.hole = 0; game.wind = { a: Math.PI / 2, s: 2.5 };
  ['kg-result', 'kg-card'].forEach(id => $(id).classList.add('hidden')); $('kg-call').className = ''; $('kg-call').innerHTML = ''; $('kg-yard').hidden = true; course.wrap = null;
  try {
    game.state = 'intro'; buildHole(0, X.HOLE); draconHud(); $('kg-map').hidden = true;
    const me = figs[ME()], rv = figs[RIVAL()]; draconStand(me, rv, true);
    await holeIntro(0, TD.intro, TD.introSub(X.DRACON.goal)); if (tok !== run) return;
    // 相手 → あなた
    skipping = false; $('kg-skip').hidden = false;
    await draconTurn(rv, me, true);
    $('kg-skip').hidden = true; skipping = false; $('kg-call').className = ''; $('kg-call').innerHTML = '';
    await draconTurn(me, rv, false);
    game.asked = DR.me.map(a => a.n);
    draconEnd(X.playOf(DR.me, lim), X.playOf(DR.cpu, lim));
  } catch (e) { if (e === CANCEL) return; throw e; }
}
function draconEnd(mine, his) {
  DR.phase = game.state = 'end'; $('kg-yard').hidden = true; $('kg-map').hidden = true;
  const out = X.judge(mine, his), me = figs[ME()], rv = figs[RIVAL()];
  opt.dseen = [...opt.dseen.filter(n => !game.asked.includes(n)), ...game.asked]; if (opt.dseen.length >= 100) opt.dseen = opt.dseen.slice(-X.DRACON.questions);
  game.asked.forEach(n => { if (!opt.met.includes(n)) opt.met.push(n); }); saveJSON(OPT_KEY, opt);
  const ka = KA(); if (ka && ka.record) ka.record({ took: DR.me.filter(a => a.ok).map(a => a.n), lost: DR.me.filter(a => !a.ok).map(a => a.n) });
  const all = readJSON(DREC_KEY, {}), r = Object.assign({ w: 0, l: 0, d: 0, best: 0, hio: 0 }, all[opt.diff]), isBest = mine.yards > r.best;
  r[out === 'win' ? 'w' : out === 'lose' ? 'l' : 'd']++; r.best = Math.max(r.best, mine.yards); if (mine.hio) r.hio++; all[opt.diff] = r; saveJSON(DREC_KEY, all);
  // ティーの上で、2人ならんで
  draconStand(me, rv, true); st.ball = { mode: 'hidden', x: 0, y: 0 }; faceYaw(me.f, Math.PI / 2); faceYaw(rv.f, Math.PI / 2);
  act(me, out === 'win' ? 'cheer' : out === 'lose' ? 'slump' : 'fist', { dur: 1000 }); act(rv, out === 'lose' ? 'cheer' : out === 'win' ? 'clap' : 'fist', { dur: 1000 }); cutTo('duel', { at: [0, 0], dir: 0 });
  if (out === 'lose') SND.lose(); else { SND.win(); if (out === 'win') { SND.clap(1); confetti(140); firework(.3, .25); } }
  draconResult(mine, his, out, r, isBest);
}
function draconResult(mine, his, out, r, isBest) {
  const row = (sp, x, you) => `<tr class="${sp}"><th><i></i>${T.name[sp]}${you ? T.you : ''}</th><td>${TD.q(x.ok)}</td><td>${TD.sec(x.ms)}</td><td class="tot">${yd(x.yards)}${x.hio ? `<small class="ace">${TD.ace}</small>` : `<small>${TD.unit}</small>`}</td></tr>`;
  const oks = DR.me.filter(a => a.ok).map(a => a.ms), avg = DR.me.reduce((s, a) => s + a.ms, 0) / DR.me.length;
  const songs = DR.me.map(a => songItem(a.n).replace('<small>', `<small><b class="${a.ok ? 'ok' : 'ng'}">${a.ok ? '○' : '×'}</b> ${TD.sec(a.ms)}　`)).join('');
  $('kg-result-title').textContent = TD.title; $('kg-again').textContent = TD.again;
  $('kg-result-body').innerHTML = `
    <p class="kg-outcome ${out}">${out === 'lose' ? TD.res.lose(T.name[RIVAL()]) : TD.res[out]}<small>${mine.hio ? TD.hio : TD.yards(mine.yards)}${isBest && mine.yards > 0 ? `　<span class="kg-best">${TD.best}</span>` : ''}</small></p>
    <table class="kg-sc kg-dsc"><thead><tr><th></th>${TD.head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${row(ME(), mine, true)}${row(RIVAL(), his, false)}</tbody></table>
    ${mine.hio && his.hio && out !== 'draw' ? `<p class="kg-rec">${TD.byTime}</p>` : ''}
    <div class="kg-stats">${[TD.sec(Math.round(avg)), oks.length ? TD.sec(Math.min(...oks)) : '—', TD.yards(r.best), TD.times(r.hio)].map((v, i) => `<div><small>${TD.stats[i]}</small><b>${v}</b></div>`).join('')}</div>
    <p class="kg-rec">${TD.rec(DL(), r)}</p>
    <h3 class="kg-sub">${TD.songs}</h3><ul class="kg-missed kg-dsongs">${songs}</ul>`;
  const ka = KA(), box = document.createElement('div'); $('kg-result-body').appendChild(box);
  if (ka && ka.weakBox) ka.weakBox(box, { lang: LANG, cards: (ns, el) => { el.innerHTML = `<ul class="kg-missed">${ns.filter(n => songOf(n)).map(songItem).join('')}</ul>`; } });
  $('kg-result').classList.remove('hidden'); $('kg-result-body').scrollTop = 0; $('kg-again').focus({ preventScroll: true });
}

/* ── 毎フレーム ── */
let looping = false, lastReal = 0, lastG = 0, mapT = 0;
function frame(now) {
  if (!looping) return;
  requestAnimationFrame(frame);
  if (document.hidden) { lastReal = now; return; }
  const real = Math.min(.05, (now - (lastReal || now)) / 1000); lastReal = now;
  const gn = gnow(), dt = Math.max(0, Math.min(100 * SPEED, gn - (lastG || gn))); lastG = gn;
  stepTweens(); stepFigures(gn); stepBall(); stepFlag(gn); stepParts(dt / 1000); stepCamera(Math.min(.05 * SPEED, dt / 1000));
  if (DR.phase) { stepDracon(); stepCrowd(gn); }
  if (st.sun) { const F = st.cam.look; st.sun.position.set(F.x - 40, F.y + 80, F.z + 30); st.sun.target.position.copy(F); }
  if (aimMarks.ring && aimMarks.ring.visible) aimMarks.ring.material.opacity = .75 + Math.sin(gn / 260) * .2;   // 輪は少し明滅
  if (st.ball.mode !== 'rest' && gn - mapT > 100) { mapT = gn; drawMap(); }
  applyView(); renderer.render(scene, camera);
  updateTimer(); fxStep(real * 1000);
}

/* ── スタート画面の設定 ── */
function showStart() {
  document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => {
    const k = row.dataset.opt;
    row.querySelectorAll('.mode-btn').forEach(b => { const on = String(opt[k]) === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); });
  });
  document.body.classList.toggle('kg-dracon', DRA());
  $('kg-diff-hint').textContent = (DRA() ? TD : T).diffHint[opt.diff];
  $('kg-chara-hint').textContent = T.charaHint[opt.chara];
  $('kg-lead').innerHTML = T.lead[DRA() ? 'kami' : opt.dir];
  if (DRA()) { const q = readJSON(DREC_KEY, {})[opt.diff]; $('kg-record').innerHTML = q ? TD.recStart(DL(), q) : TD.noRec(DL()); return; }
  const r = readJSON(REC_KEY, {})[opt.diff];
  $('kg-record').innerHTML = r ? T.recStart(DL(), r) : T.noRec(DL());
}
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => {
  const b = e.target.closest('.mode-btn'); if (!b) return;
  opt[row.dataset.opt] = b.dataset.v; quizAsk.pick(row.dataset.opt); saveJSON(OPT_KEY, opt); showStart();
  initAudio(); SND.select();
}));

/* ── 開始・終了 ── */
function startGame() {
  if (!SONGS) return;
  initAudio();
  $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden');
  document.body.classList.add('game-active'); window.scrollTo(0, 0);
  syncViewport(); showSound();
  if (!renderer) {
    try { initGL(); } catch (e) {
      console.error(e); quit(); $('kg-load').textContent = T.noWebgl; return;
    }
  }
  $('game-section').dataset.me = ME();
  view.cur = null; layout();
  if (!looping) { looping = true; lastReal = 0; lastG = 0; requestAnimationFrame(frame); }
  play();
}
const play = () => (DRA() ? playDracon() : playGame());
function stopAll() {
  yomi.stop();
  run++; DR.live = DR.hover = null; DR.phase = ''; course.wrap = null; $('kg-yard').hidden = true; trail.forEach(s => s.material.color.set(0xffffff)); asking = null; ui.timer = null; cancelAim(); tipClose(); skipping = true; skipHooks.forEach(f => f()); skipping = false; cardWait = null;
  for (const tw of [...tweens]) { tweens.delete(tw); tw.res(); }
  fxList = []; lines = null; $('kg-skip').hidden = true; hideQuiz();
}
function quit() {
  closeQuit();
  stopAll(); looping = false;
  document.body.classList.remove('game-active');
  $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); $('kg-result').classList.add('hidden'); $('kg-card').classList.add('hidden');
  $('kg-call').className = ''; $('kg-call').innerHTML = '';
  window.scrollTo(0, 0); showStart();
}
$('kg-start').addEventListener('click', startGame);

/* ── 先に20首を見て覚える（かるたラグビーと同じ） ── */
function renderStudy() {
  const list = $('kg-study-list'); list.textContent = '';
  const ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(LANG).note : null;
  const nWeak = opt.set.filter(n => weak.has(n)).length;
  if (nWeak) list.insertAdjacentHTML('beforeend', `<p class="kg-weak-in">${T.weakIn(nWeak)}</p>`);
  [...opt.set].sort((a, b) => a - b).forEach(n => {
    const s = songOf(n), card = document.createElement('div'), pair = document.createElement('div');
    card.className = 'kg-study-card'; pair.className = 'kg-study-pair'; pair.setAttribute('aria-hidden', 'true');
    const w = weak.get(n);
    if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', `<p class="kg-weak-tag"><b>${T.weakTag}</b>${note ? note(w.ok, w.recent) : ''}</p>`); }
    const q = document.createElement('div');
    q.className = 'kg-sfuda kg-skami'; q.style.setProperty('--n', longest(kamiLines(n)));
    q.innerHTML = `<p>${kamiHTML(n)}</p>`;
    const ans = document.createElement('div'), p = document.createElement('p');
    ans.className = 'karuta_card kg-sfuda'; ans.appendChild(p);
    if (window.FudaFace) window.FudaFace.render(p, s.torihuda, { vcenter: true, big: true }); else p.innerHTML = s.torihuda;
    if (REV()) pair.append(q, ans); else pair.append(ans, q);
    card.appendChild(pair);
    card.insertAdjacentHTML('beforeend', `<p class="kg-study-uta" lang="ja"><span>${kanaKamiHTML(n)}</span>　<span>${kanaShimo(n)}</span></p><p class="kg-study-poet"><a href="${poemPage(n)}" target="_blank" rel="noopener">${T.no(n, poetOf(s))}</a></p>`);
    list.appendChild(card);
  });
}
function openStudy() {
  if (!SONGS) return;
  $('kg-study-note').textContent = T.studyNote[opt.dir];
  renderStudy(); $('kg-swap-msg').textContent = '';
  document.documentElement.style.overflow = 'hidden'; $('kg-study').showModal(); $('kg-study-body').scrollTop = 0;
}
$('kg-study-btn').addEventListener('click', () => { initAudio(); SND.select(); openStudy(); });
$('kg-swap').addEventListener('click', () => {
  opt.set = newSet(opt.set); saveJSON(OPT_KEY, opt); renderStudy(); $('kg-study-body').scrollTop = 0; SND.select();
  const m = $('kg-swap-msg'); m.textContent = ''; setTimeout(() => { m.textContent = T.swapped(SET_N); }, 80);
});
$('kg-study-close').addEventListener('click', () => $('kg-study').close());
$('kg-study-start').addEventListener('click', () => { $('kg-study').close(); startGame(); });
$('kg-study').addEventListener('click', e => { if (e.target === $('kg-study')) $('kg-study').close(); });
$('kg-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; });
wireQuit($('kg-quit'), { text: () => (DRA() ? TD.quit : T.quitAsk), now: () => !$('kg-result').classList.contains('hidden'), pause: pauseGame, resume: resumeGame, onQuit: quit });
$('kg-again').addEventListener('click', () => { stopAll(); play(); });
$('kg-back').addEventListener('click', quit);
$('kg-skip').addEventListener('click', () => { skipping = true; skipHooks.forEach(f => f()); $('kg-skip').hidden = true; SND.select(); });
$('kg-sound').addEventListener('click', () => { opt.sound = opt.sound === 'on' ? 'off' : 'on'; saveJSON(OPT_KEY, opt); initAudio(); if (opt.sound !== 'on') { yomi.stop(); quizAsk.muted(); } showSound(); SND.select(); });
document.addEventListener('keydown', e => {
  if (!document.body.classList.contains('game-active') || e.altKey || e.ctrlKey || e.metaKey) return;
  if (cardWait && e.key === 'Enter') { e.preventDefault(); cardWait(); return; }
  if (aimWait) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); aimWait.nudge(e.key === 'ArrowRight' ? 1 : -1); return; }
    const k = C.CLUB_KEYS['1234'.indexOf(e.key)]; if (k && e.key) { e.preventDefault(); aimWait.club(k); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aimWait.go(); }
    return;
  }
  const i = '123456789'.slice(0, C.CONFIG.choices).indexOf(e.key);
  if (i >= 0 && asking) { const b = $('kg-choices').querySelectorAll('.kg-choice')[i]; if (b && !b.disabled) { e.preventDefault(); b.click(); } }
});
const relayout = () => { syncViewport(); if (document.body.classList.contains('game-active')) layout(); };
window.addEventListener('resize', relayout);
if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
$('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#kg-result-body, .kg-card-in')) e.preventDefault(); }, { passive: false });

/* ── 起動 ── */
showStart();
$('kg-load').textContent = T.loading;
loadData().then(() => { $('kg-start').disabled = false; $('kg-study-btn').disabled = false; $('kg-load').textContent = ''; }).catch(() => { $('kg-load').textContent = T.loadErr; });

if (DEBUG) {
  window.KG = {
    get stats() { return game.stats; }, get asking() { return asking; }, get state() { return game.state; }, get aiming() { return !!aimWait; }, get card() { return !!cardWait; }, st, C, opt, game, figs,
    answer(right) { if (!asking) return false; const nums = [...$('kg-choices').querySelectorAll('.kg-choice')].map(b => Number(b.dataset.n)); pick(right ? asking.correct : nums.find(x => x !== asking.correct)); return true; },
    go() { if (!aimWait) return false; aimWait.go(); return true; }, nudge(k) { if (aimWait) aimWait.nudge(k); }, club(k) { if (aimWait) aimWait.club(k); }, aim: () => aimWait && aimWait.s,
    next() { if (!cardWait) return false; cardWait(); return true; }, skip() { $('kg-skip').click(); },
    DR, X, start: startGame, quit, act, cutTo, camTo, buildHole, placeGolfer,
  };
}
