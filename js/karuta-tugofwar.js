/* 百人一首 かるた海上綱引き（karuta-tugofwar.html）の画面・音・出題・試合の流れ。
   ほかのファイル：ルールと物理 js/karuta-tugofwar-core.js、操作 js/karuta-tugofwar-input.js、3D js/karuta-tugofwar-scene.js、選手 js/karuta-tugofwar-figure.js。歌は js/hyakunin.json。
   出題パネル・設定・先に20首を見て覚える・苦手札は、スノーボードやかるたラグビーと同じ作り（それらのファイルは使わない・変えない）。
   流れ：startGame → playGame（はじまりの演出 → 出題をくり返す rounds）。綱引きの計算は frame() が 1/60 秒ずつ進め、だれかが落ちるか時間切れになったら finish() → 結果。
   ?debug で window.TG（テスト用）、?debug&fast=4 で時間を4倍速にできる。 */
import * as C from './karuta-tugofwar-core.js?20261225-14';
import { createInput } from './karuta-tugofwar-input.js?20261225-14';
import { createScene } from './karuta-tugofwar-scene.js?20261225-14';
import { wireQuit, closeQuit } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';
import { askMode } from './quiz-ask.js?20261226-01';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search), DEBUG = params.has('debug');
const SPEED = DEBUG ? Math.max(.1, Number(params.get('fast')) || 1) : 1;
const CANCEL = Symbol('cancel');
const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'karuta-tugofwar-opt', REC_KEY = 'karuta-tugofwar-record';
const OPT_DEFAULT = { team: 'panda', diff: 'easy', dir: 'kami', kmr: 'off', voice: 'on', vol: 'mid' };
const OPT_VALUES = { team: ['panda', 'lion'], diff: Object.keys(C.CONFIG.difficulty), dir: ['kami', 'shimo'], kmr: ['on', 'off'], voice: ['on', 'ear', 'off'], vol: ['off', 'low', 'mid', 'high'] };
function readJSON(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } }
const opt = Object.assign({ ...OPT_DEFAULT }, (() => { const v = readJSON(OPT_KEY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })());
Object.entries(OPT_VALUES).forEach(([k, vs]) => { if (!vs.includes(opt[k])) opt[k] = OPT_DEFAULT[k]; });
const save = () => saveJSON(OPT_KEY, opt), S = () => (game.net ? game.net.cfg : opt), D = () => C.CONFIG.difficulty[S().diff], REV = () => S().dir === 'shimo';   // S() … この試合の設定（オンラインでは、先に入った人のもの）

// 言語：英語版を作るときは <html lang="en"> のページから同じ js を読む。say(日本語, 英語) で画面の文を選ぶ
const EN = document.documentElement.lang === 'en', LANG = EN ? 'en' : 'ja', say = (ja, en) => (EN ? en : ja), secs = v => `${v}${say('秒', 's')}`;
const TEAMS = { panda: { name: say('パンダ', 'Panda'), icon: '🐼' }, lion: { name: say('ライオン', 'Lion'), icon: '🦁' } };
const online = () => !!(game.net && game.net.on);
const team = () => (S().team !== 'lion' ? { me: TEAMS.panda, foe: TEAMS.lion } : { me: TEAMS.lion, foe: TEAMS.panda });
const LABEL = EN ? { easy: 'Easy', normal: 'Normal', hard: 'Hard' } : { easy: 'やさしい', normal: 'ふつう', hard: 'むずかしい' };
const T = EN ? {
  diffHint: { easy: 'The opponent sometimes misses and answers slowly. 12 seconds per question.', normal: 'The opponent is often right and answers in 2 to 4 seconds. 9.5 seconds per question.', hard: 'For players who know the cards. The opponent rarely misses and answers in 1 to 2 seconds. 8 seconds per question.' },
  lead: { kami: 'Listen to the upper verse and choose its lower-verse card.', shimo: 'Listen to the lower verse and choose its upper verse.' }, lead2: 'Pull the rope while keeping your balance, and drop your opponent into the sea.',
  studyNote: { kami: 'Look at the right card (upper verse) and choose the left card (lower verse).', shimo: 'Look at the right card (lower verse) and choose the left card (upper verse).' },
  tag: { kami: 'Upper verse', shimo: 'Lower verse' }, role: { kami: 'Choose the lower verse', shimo: 'Choose the upper verse' }, zone: ['Strong pull', 'Pull', 'Weak pull'], ok: ['Correct! Strong pull', 'Correct! Pull', 'Correct, weak pull'],
} : {
  diffHint: { easy: '相手はときどきまちがえ、答えるのもゆっくりです。1問12秒。', normal: '相手はよく正解し、2〜4秒で答えます。1問9.5秒。', hard: '札を覚えた人向けです。相手はほとんどまちがえず、1〜2秒で答えます。1問8秒。' },
  lead: { kami: '上の句を聞いて、下の句の札を選びます。', shimo: '下の句を聞いて、上の句を選びます。' }, lead2: 'バランスを取りながら綱を引き、<br class="br-sp">相手を海に落とせば勝ちです。',
  studyNote: { kami: '右の札（上の句）を見て、左の札（下の句）を選びます。', shimo: '右の札（下の句）を見て、左の札（上の句）を選びます。' },
  tag: { kami: '上の句', shimo: '下の句' }, role: { kami: '下の句を選ぼう', shimo: '上の句を選ぼう' }, zone: ['強く引く', 'ふつう', '弱い'], ok: ['正解！ 強く引いた', '正解！ 引いた', '正解　引く力は弱め'],
};
const poemPage = n => `${n}${EN ? '_en' : ''}.html`, poetOf = n => (EN ? songOf(n).name_en : songOf(n).name), noOf = n => say(`${n}番　${poetOf(n)}`, `${n}. ${poetOf(n)}`);

/* ── 歌のデータ ── */
let SONGS = null;
const ALL = Array.from({ length: 100 }, (_, i) => i + 1), songOf = n => SONGS[n - 1], plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
async function loadData() {
  const r = await fetch('js/hyakunin.json?20261212-01'); if (!r.ok) throw new Error(r.status); const d = await r.json();
  SONGS = ALL.map(n => { const s = d[String(n)]; return { n, yomihuda: s.yomihuda, torihuda: s.torihuda, kimariji: s.kimariji || '', name: plain(s.name), name_en: s.name_en || plain(s.name), modern_en: s.modern_en || '' }; });
}
// 歌はすべてひらがな（読み札の表記）。上の句は頭から決まり字の字数を赤い文字に
const kanaLines = n => songOf(n).yomihuda.split('<br>'), kamiLines = n => kanaLines(n).slice(0, 3), kanaKami = n => kamiLines(n).join('　'), kanaShimo = n => kanaLines(n).slice(3).join('　');
const kanaKamiHTML = n => { const cs = [...kanaKami(n)], k = [...songOf(n).kimariji].length; return `<span class="tg-kmr">${cs.slice(0, k).join('')}</span>${cs.slice(k).join('')}`; };
function kamiHTML(n) { let k = opt.kmr === 'on' ? [...songOf(n).kimariji].length : 0; return kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="tg-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }).join('<br>'); }
const longest = ls => Math.max(...ls.map(l => [...l].length)), face = (p, n) => { const t = songOf(n).torihuda; if (window.FudaFace) window.FudaFace.render(p, t, { vcenter: true, big: true }); else p.innerHTML = t; };

// 出題する20首（ほかのゲームと同じ決め方。「別の20首に入れ替える」まで同じ歌が出る）
const SET_N = C.CONFIG.setSize; opt.met = Array.isArray(opt.met) ? [...new Set(opt.met.filter(n => ALL.includes(n)))] : [];
const KA = () => window.KarutaAnalysis, weakNums = () => { const ka = KA(); return ka && ka.weakList ? ka.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; };
// 新しい20首：苦手札 → まだ出会っていない歌 → 出会った歌 → 今の20首 の順に選ぶ
const newSet = (now = []) => { const weak = weakNums(), rest = ALL.filter(n => !now.includes(n) && !weak.includes(n)); return [...weak, ...C.shuffle(rest.filter(n => !opt.met.includes(n))), ...C.shuffle(rest.filter(n => opt.met.includes(n))), ...C.shuffle(now.filter(n => !weak.includes(n)))].slice(0, SET_N); };
if (!Array.isArray(opt.set) || opt.set.length !== SET_N || new Set(opt.set).size !== SET_N || !opt.set.every(n => ALL.includes(n))) opt.set = newSet();
save();

/* ── 時計（タブを離れている間は止まる） ── */
let pausedAt = null, pausedTotal = 0;
const gnow = () => ((pausedAt ?? performance.now()) - pausedTotal) * SPEED;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (pausedAt == null) pausedAt = performance.now(); if (ac) ac.suspend(); input.release(); }
  else { if (pausedAt != null) { pausedTotal += performance.now() - pausedAt; pausedAt = null; } if (ac && opt.vol !== 'off') ac.resume(); }
});

/* ── 音（Web Audio で作る波・綱・水の音と、読み上げ・歓声などの音のファイル） ── */
const VOL = { off: 0, low: .2, mid: .48, high: .9 };
let ac = null, master = null, noiseBuf = null, files = null, bed = null;
function initAudio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC(); master = ac.createGain(); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; lim.attack.value = .004; lim.release.value = .2; const out = ac.createGain(); out.gain.value = .7; master.connect(lim); lim.connect(out); out.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume(); master.gain.value = VOL[opt.vol];
  if (!files && opt.vol !== 'off') { files = {}; ['applause', 'big-applause', 'crowd-disappointment', 'wadaiko', 'hyoushigi'].forEach(f => fetch(`sound/${f}.mp3?20261224-01`).then(r => r.arrayBuffer()).then(a => ac.decodeAudioData(a)).then(b => { files[f] = b; }).catch(() => {})); }
}
const soundOn = () => ac && opt.vol !== 'off' && !document.hidden;
function playFile(f, vol = .8) { if (!soundOn() || !files || !files[f]) return false; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = files[f]; g.gain.value = vol; s.connect(g); g.connect(master); s.start(); return true; }
function tone(freq, dur, { type = 'square', vol = .12, at = 0, to = null } = {}) {
  if (!soundOn()) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02);
}
function noise(dur, { vol = .2, at = 0, freq = 1200, q = .8, to = null, attack = .005, type = 'bandpass' } = {}) {
  if (!soundOn()) return; const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q; if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 2); s.stop(t + dur + .02);
}
const thud = (f, vol, at = 0) => { tone(f, .22, { type: 'sine', vol, at, to: f * .45 }); };
// ずっと鳴っている音：波と、ぴんと張った綱がきしむ音
function bedStart() {
  if (bed || !ac) return; const line = (freq, q, type = 'bandpass') => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; b.type = type; b.frequency.value = freq; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(master); s.start(0, Math.random() * 2); return { b, g }; };
  bed = { sea: line(520, .4, 'lowpass'), wash: line(1500, .5), creak: line(340, 14) };
}
function bedStep(on) {
  if (!bed) return; const t = ac.currentTime, set = (p, v, c = .12) => p.setTargetAtTime(v, t, c), k = gnow() / 1000, w = .5 + .5 * Math.sin(k * .9), w2 = .5 + .5 * Math.sin(k * 1.37 + 1), q = voice ? .6 : 1, m = on && X ? X.tension : 0;   // 読み上げの間は、波を少し小さく
  set(bed.sea.g.gain, on ? (.1 + .13 * w) * q : 0); set(bed.wash.g.gain, on ? (.012 + .04 * w2 * w2) * q : 0); set(bed.creak.g.gain, m > .55 ? (m - .55) * 1.1 * (.5 + .5 * Math.sin(k * 23)) : 0, .04); set(bed.creak.b.frequency, 260 + m * 260);
}
const SND = {
  foeNg: () => { tone(330, .1, { vol: .06, type: 'triangle' }); tone(247, .18, { vol: .06, type: 'triangle', at: .11 }); }, select: () => tone(1320, .05, { vol: .08 }), tick: () => tone(1760, .03, { vol: .06 }),
  ok: () => { tone(988, .07, { vol: .09 }); tone(1319, .07, { vol: .09, at: .07 }); tone(1976, .14, { vol: .07, at: .14 }); }, ng: () => { tone(160, .3, { vol: .12 }); }, late: () => tone(220, .22, { vol: .08, type: 'triangle' }),
  pull: p => { thud(120, .35 + p * .25); noise(.3, { vol: .22 + p * .2, freq: 420, to: 900, q: 1.6, attack: .06 }); noise(.22, { vol: .22, freq: 1800, q: .8, at: .12, attack: .05 }); },
  brace: () => { thud(85, .7); noise(.12, { vol: .4, freq: 500, q: .6 }); }, beat: () => { thud(64, .5); thud(56, .4, .17); },
  power: () => { [784, 1047, 1319].forEach((f, i) => tone(f, .1, { type: 'triangle', vol: .1, at: .25 + i * .08 })); },
  seal: () => { noise(.7, { vol: .5, freq: 900, to: 2000, q: .4, attack: .03 }); [.15, .5].forEach(a => { tone(430, .2, { type: 'triangle', vol: .16, at: a, to: 270 }); noise(.18, { vol: .22, freq: 700, to: 420, q: 5, at: a, attack: .02 }); }); },
  surge: () => { if (!playFile('wadaiko', .7)) thud(80, .7); noise(3, { vol: .75, freq: 260, to: 900, q: .5, attack: 2.3 }); noise(2.9, { vol: .3, freq: 1400, to: 2600, q: .5, attack: 2.4 }); },
  surgeHit: v => { thud(62, .8 * v); noise(1, { vol: .8 * v, freq: 900, to: 2200, q: .35, attack: .03 }); noise(1.6, { vol: .35 * v, freq: 3000, to: 1100, q: .4, at: .1, attack: .1 }); },
  splash: () => { thud(70, .9); noise(.5, { vol: .95, freq: 700, to: 1800, q: .35, attack: .02 }); noise(1.7, { vol: .5, freq: 2600, to: 900, q: .4, at: .1, attack: .12 }); [.7, .9, 1.05, 1.3].forEach((a, i) => tone(420 + i * 90, .09, { type: 'sine', vol: .07, at: a, to: 780 + i * 80 })); },
};
const buzz = p => { try { if (navigator.vibrate && opt.vol !== 'off') navigator.vibrate(p); } catch (e) { /* 振動がなくても遊べる */ } };
/* 読み上げ（競技かるたの読手の声 sound/d_001〜100.mp3）。上の句の終わりと下の句の始まり（1/100 秒）は、ファイルの無音の部分を測った値。
   出題が上の句なら上の句だけ、下の句なら下の句だけを流す（答えのほうは流さない） */
const KAMI_END = [662, 714, 684, 706, 690, 680, 658, 652, 694, 680, 638, 668, 662, 660, 608, 672, 656, 660, 666, 682, 664, 638, 690, 692, 630, 646, 638, 658, 676, 680, 586, 658, 664, 656, 688, 668, 694, 658, 658, 686, 662, 684, 664, 652, 662, 678, 674, 660, 648, 622, 660, 642, 640, 668, 652, 642, 692, 656, 658, 672, 676, 682, 652, 588, 618, 664, 682, 618, 636, 670, 664, 692, 648, 652, 684, 620, 660, 648, 628, 634, 652, 656, 636, 626, 658, 596, 656, 672, 654, 646, 640, 652, 650, 656, 652, 636, 638, 648, 674, 698], SHIMO_AT = [850, 866, 856, 892, 888, 914, 842, 810, 864, 872, 818, 872, 854, 876, 786, 868, 876, 854, 884, 856, 842, 834, 878, 898, 856, 822, 822, 836, 864, 826, 800, 860, 882, 830, 832, 808, 844, 810, 782, 902, 822, 826, 786, 818, 826, 808, 814, 888, 864, 842, 836, 824, 824, 850, 886, 804, 858, 864, 820, 834, 830, 852, 828, 778, 824, 840, 814, 818, 808, 858, 828, 860, 782, 838, 856, 812, 834, 866, 824, 822, 856, 856, 820, 810, 844, 804, 842, 878, 798, 800, 830, 828, 828, 824, 820, 812, 860, 832, 870, 904];
// 出題のモード：ふつう・音のみ・音なし（js/quiz-ask.js）
const quizAsk = askMode({ quiz: 'tg-quiz', body: 'tg-qbody', opt, heard: () => !!ac && opt.vol !== 'off', now: () => gnow(), layout: () => layout(), song: n => songOf(n), rev: () => REV(), slim: true });
const vbuf = new Map(); let voice = null, voiceTok = 0;
function loadVoice(n) {
  if (!ac || opt.voice === 'off' || opt.vol === 'off') return null; if (!vbuf.has(n)) { if (vbuf.size > 4) vbuf.delete(vbuf.keys().next().value); vbuf.set(n, fetch(`sound/d_${String(n).padStart(3, '0')}.mp3?v=20260527`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => ac.decodeAudioData(a)).catch(() => { vbuf.delete(n); return null; })); } return vbuf.get(n);
}
async function readSong(n) {
  stopVoice(); quizAsk.show(n); const tok = ++voiceTok, b = await loadVoice(n); if (!b && tok === voiceTok) quizAsk.lost(n); if (!b || tok !== voiceTok || !soundOn()) return; const s = ac.createBufferSource(), g = ac.createGain(), from = REV() ? SHIMO_AT[n - 1] / 100 - .08 : 0, len = REV() ? b.duration - from : KAMI_END[n - 1] / 100 + .15;
  s.buffer = b; g.gain.value = 1.7; s.connect(g); g.connect(master); s.start(0, from, len); voice = { s, g }; s.onended = () => { if (voice && voice.s === s) voice = null; };
}
function stopVoice() { voiceTok++; quizAsk.full(); if (!voice) return; const v = voice; voice = null; try { v.g.gain.setTargetAtTime(0, ac.currentTime, .04); v.s.stop(ac.currentTime + .2); } catch (e) { /* もう止まっている */ } }

/* ── 待つ（やめると、待っているものは CANCEL で止まる） ── */
let run = 0; const tweens = new Set();
const wait = ms => { const tok = run; return new Promise(res => tweens.add({ t0: gnow(), ms, res, tok })).then(() => { if (tok !== run) throw CANCEL; }); };
function stepTweens() { const now = gnow(); for (const t of [...tweens]) if (t.tok !== run || now - t.t0 >= t.ms) { tweens.delete(t); t.res(); } }

/* ── 画面の大きさ ── 縦長：上に3D・その下に出題・いちばん下に操作のボタン。横長：右に出題・下に操作のボタン */
let scene = null; const view = { W: 1, H: 1, quiz: null, full: null, cur: null };
function layout() {
  const sec = $('game-section'), W = sec.clientWidth || innerWidth, H = sec.clientHeight || innerHeight, top = $('tg-top').offsetHeight + 8, quiz = $('tg-quiz'), css = (k, v) => sec.style.setProperty(k, `${Math.round(v)}px`), K = C.CONFIG.choices, GAP = W / H > 1.12 && W >= 520 ? (H < 560 ? 4 : 8) : 3;
  const side = W / H > 1.12 && W >= 520, low = H < 480, stack = side && H >= 620, bh = low ? 60 : Math.min(84, Math.max(66, H * .1)), HEAD = quizAsk.h + 26 + 20 + 21 + (low ? 8 : 14) + 26, foot = bh + 12;
  quiz.classList.toggle('side', side); quiz.classList.toggle('row', true); quiz.classList.toggle('low', side && !stack); sec.classList.toggle('low', low); let pw = W, ph = 0, qh, cw;
  if (stack) {   // パソコンなど：問題の札は右・答えの札3枚は左に、横1列（ほかの3Dゲームと同じ並び・大きさ）
    pw = Math.min(720, Math.max(400, W * .54)); const inW = pw - 26 - 4 - K * GAP; qh = Math.min(inW / (quizAsk.card * .7 + K * 312 / 438), H - top - foot - 16 - HEAD - 38, quizAsk.cap(260)); cw = qh * 312 / 438; ph = qh + HEAD + 38;
  } else { if (side) pw = Math.min(560, Math.max(300, W * .54)); const inW = pw - (side ? 22 : 10) - 4 - K * GAP, inH = side ? H - top - foot - 6 - 102 - quizAsk.h : Math.min(H * .27, 230); qh = Math.min(inW / (quizAsk.card * .7 + K * 312 / 438), inH, 230); cw = qh * 312 / 438; ph = qh + (side ? 102 + quizAsk.h : HEAD + 12); }
  css('--bh', bh); css('--foot', foot); css('--pw', pw); css('--ph', ph); css('--qh', Math.floor(qh)); css('--cw', Math.floor(cw)); css('--gap', GAP); if (window.FudaFace) window.FudaFace.fit($('tg-choices'));
  view.W = W; view.H = H + gv.ext(); view.quiz = side ? { x: 0, y: top, w: W - pw - 14, h: H - top - foot } : { x: 0, y: top, w: W, h: Math.max(90, H - top - foot - ph) }; view.full = { x: 0, y: top, w: W, h: H - top - foot }; if (!view.cur) view.cur = { ...view.full }; placeView(); if (scene) scene.size(W, view.H);
}
const panelOpen = () => !$('tg-quiz').classList.contains('away');
function placeView() { const sec = $('game-section'), v = panelOpen() ? view.quiz : view.full; if (!v) return; [['--vx', v.x], ['--vy', v.y], ['--vw', v.w], ['--vh', v.h]].forEach(([k, x]) => sec.style.setProperty(k, `${Math.round(x)}px`)); $('tg-view').classList.toggle('wide', v.w > v.h * 1.2); }
function panel(open) { $('tg-quiz').classList.toggle('away', !open); placeView(); }
// 3D を見せる所：メーターにかくれない範囲
function stepView() { const v = panelOpen() ? view.quiz : view.full, c = view.cur, m = game.live ? Math.min(72, v.h * .25) : 0, want = { x: v.x, y: v.y + m, w: v.w, h: v.h - m }; ['x', 'y', 'w', 'h'].forEach(k => { c[k] += (want[k] - c[k]) * .14; if (Math.abs(want[k] - c[k]) < .6) c[k] = want[k]; }); }
const gv = gameViewport({ relayout: () => relayout(), bg: '#6fc0de', canvas: '#tg-canvas', panels: { '#tg-pads': 'rgba(8, 44, 78, .88)' }, fills: ['#tg-result'], tint: { '#tg-pads': '#0a3a5c' } });
function syncViewport() { gv.sync(); }

/* ── 文字の演出 ── */
async function call(big, cls, ms, sub = '') {
  const el = $('tg-call'); el.className = cls; el.innerHTML = `<div class="big">${big}</div>${sub ? `<div class="sub">${sub}</div>` : ''}`;
  const b = el.querySelector('.big'), max = $('tg-view').clientWidth * .94; if (b.scrollWidth > max) b.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(b).fontSize) * max / b.scrollWidth)}px`;
  const mine = el.firstChild; try { await wait(ms); } finally { if (el.firstChild === mine) { el.className = ''; el.innerHTML = ''; } }
}
let popTimer = 0;
function pop(text, cls = '') { $('tg-pop').innerHTML = `<span class="${cls}">${text}</span>`; clearTimeout(popTimer); popTimer = setTimeout(() => { $('tg-pop').innerHTML = ''; }, 1250); }
const again = (el, cls = 'pop') => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
const text = (id, s) => { const el = $(id); if (el.dataset.t !== s) { el.dataset.t = s; el.innerHTML = s; } }, show = (id, on) => { const e = $(id); if (e.hidden === on) e.hidden = !on; };

/* ── 1試合のようす ── */
let X = null, asking = null, timer = null, lastTick = 0;   // X … core の試合の状態
const game = { live: false, deck: null, asked: [], answers: [], missed: [], times: [], plan: null, pads: false, slowMo: 0, sprint: false, beat: 0, tip: 0, braces: 0, res: null };

/* ── 出題パネル ── */
function showQuestion(n) {
  const q = $('tg-question'); q.classList.toggle('shimo', REV());
  if (REV()) { let f = q.querySelector('.tg-qfuda'); if (!f) { f = document.createElement('div'); f.className = 'karuta_card tg-qfuda'; f.innerHTML = '<p></p>'; q.prepend(f); } $('tg-kami').innerHTML = ''; face(f.querySelector('p'), n); } else { $('tg-kami').innerHTML = kamiHTML(n); q.style.setProperty('--n', longest(kamiLines(n))); }
  let t = q.querySelector('.tag'); if (!t) { t = document.createElement('span'); t.className = 'tag'; q.appendChild(t); } t.textContent = T.tag[S().dir]; q.classList.remove('empty'); again(q);
}
function renderChoices(nums) {
  const box = $('tg-choices'); box.innerHTML = '';
  nums.forEach((n, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.n = n; b.innerHTML = '<p></p>'; b.setAttribute('aria-label', `${i + 1}：${REV() ? kanaKami(n) : kanaShimo(n)}`);
    if (REV()) { b.className = 'tg-choice tg-ckami'; b.style.setProperty('--n', longest(kamiLines(n))); b.querySelector('p').innerHTML = kamiHTML(n); } else { b.className = 'tg-choice karuta_card'; face(b.querySelector('p'), n); }
    b.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); pick(n); }); b.addEventListener('click', () => pick(n)); box.appendChild(b);
  });
}
function markChoices(correct, picked) {
  $('tg-choices').querySelectorAll('.tg-choice').forEach(b => { const n = Number(b.dataset.n); b.disabled = true; if (n === correct && picked === correct) { b.classList.add('ok'); b.insertAdjacentHTML('beforeend', `<span class="tg-stamp">${say('正解', 'Correct')}</span>`); } else b.classList.add(n === correct ? 'answer' : n === picked ? 'ng' : 'dim'); });
}
function ask(correct, lim) { return new Promise(res => { asking = { res, correct }; timer = { t: 0, lim }; lastTick = 0; }); }
function settle(r) { if (!asking) return; const a = asking; asking = null; if (timer) timer.stop = true; a.res(r); }
function pick(n) { if (asking && game.live) settle({ pick: n, time: timer.t }); }
function stepTimer(dt) {
  const el = $('tg-timer'), bar = $('tg-bar'); if (!bar.firstChild) bar.innerHTML = `<i style="--w:36%">${T.zone[0]}</i><i style="--w:32%">${T.zone[1]}</i><i style="--w:32%">${T.zone[2]}</i><b></b>`;
  if (!timer) { text('tg-timer', ''); bar.style.setProperty('--p', 0); return; } if (!timer.stop) timer.t += dt; const end = Math.min(timer.lim, timer.cut || 1e9), left = Math.max(0, end - timer.t), p = Math.min(1, timer.t / timer.lim);
  text('tg-timer', secs(left.toFixed(1))); el.className = `${left < 3 ? 's1' : ''}${timer.stop ? ' stop' : ''}`; bar.classList.toggle('stop', !!timer.stop); bar.style.setProperty('--p', p); [.36, .68, 2].forEach((z, i) => bar.children[i].classList.toggle('past', p > z));
  if (timer.stop) return; const s = Math.ceil(left); if (left > 0 && s <= 3 && s !== lastTick) SND.tick(); lastTick = s;
  const b = game.plan; if (b && !b.done && timer.t >= b.t) {
    b.done = true; bar.style.setProperty('--fp', p); bar.insertAdjacentHTML('beforeend', `<em class="${b.ok ? 'ok' : 'ng'}">${team().foe.icon}</em>`);
    foePower(b.ok); if (b.ok) { foeSay('ok', say('○ 正解！', '○ Correct!')); pulled(1, C.botPower(X, false), say(`${team().foe.name}が正解！ 引かれた`, `${team().foe.name} got it and pulled!`)); } else { foeSay('ng', say('× まちがえた', '× Wrong')); { const a = asking && asking.correct, c = C.shuffle([...$('tg-choices').children].map(x => Number(x.dataset.n)).filter(x => x !== a))[0]; badge(c, 1, false); } scene.miss(1); SND.foeNg(); }
  } else if (b && !b.done && !b.near && timer.t >= b.t - 1.1) { b.near = true; foeSay('near', say('これかな？', 'This one?')); }
  if (timer.t >= end) settle({ pick: null, time: end });
}
/* 相手の回答のようす：頭の上の吹き出し（考え中 → これかな？ → ○か×）。どの札を選んだかは、こちらが答えたあとで見せる（答えがわかってしまうため） */
function foeSay(cls, t) { const el = $('tg-say'); el.className = cls; el.innerHTML = t && `<span>${t}</span>`; if (cls) again(el, 'pop'); }
// 答えたほうの印を札につける（who 0 あなた・1 相手）。相手のまちがいはその場で、正解はこちらが答えたあとにつける
function badge(n, who, ok) {
  const b = [...$('tg-choices').children].find(c => Number(c.dataset.n) === n); if (!b) return; let box = b.querySelector('.tg-badges'); if (!box) { box = document.createElement('span'); box.className = 'tg-badges'; b.appendChild(box); }
  box.insertAdjacentHTML('beforeend', `<span class="${ok ? 'ok' : 'ng'}">${(who ? team().foe : team().me).icon}<b>${ok ? '○' : '×'}</b></span>`); if (who) b.classList.add('foe');
}
function placeSay() {
  const el = $('tg-say'), v = view.cur; if (!el.className || !v) return; const h = scene.headTop(1), w = el.offsetWidth / 2 + 4, x = C.clamp(h.x, v.x + w, v.x + v.w - w), y = Math.max(h.y - 6, view.quiz.y + 52 + el.offsetHeight + 7);
  el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; el.style.setProperty('--t', `${C.clamp(h.x - x, 14 - w, w - 14).toFixed(1)}px`);
}
/* 綱を引く：who 0＝あなた・1＝相手 */
function pulled(who, p, msg, cls = '') { const q = C.heave(X, who, p); scene.heave(who, q); SND.pull(q); buzz(who ? [30, 30, 30] : 35); pop(msg, who ? 'bad' : cls); return q; }
function doBrace() {
  if (!X || !game.live) return; const f = X.f[0]; if (f.brace > 0) return; if (C.brace(X, 0)) { sendBody(); game.braces++; SND.brace(); buzz(45); pop(say('踏ん張る！', 'Brace!'), 'gold'); } else { const b = $('tg-brace'); b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); }
}
/* パワー：続けて正解するとたまり、満タンであざらしを呼べる */
function doSeal() {
  if (!X || !game.live) return; if (C.callSeal(X, 0)) { if (online()) game.net.L.send('l'); game.seals++; SND.seal(); buzz([30, 40, 30]); pop(say('あざらしが来た！', 'Go, seal!'), 'gold'); setTimeout(() => { if (X && X.seal[0] && game.live) foeSay('near', say('わっ、あざらし！', 'Whoa, a seal!')); }, 950 / SPEED); setTimeout(() => { const b = game.plan; if (X && game.live && b && !b.done && !b.near && $('tg-say').className.startsWith('near')) foeSay('think', say('考え中<i></i>', 'Thinking<i></i>')); }, 2600 / SPEED); }
  else if (!X.seal[0]) again($('tg-seal'), 'no');
}
// 相手がパワーをためる・あざらしを呼ぶ
let foeSeal = null;
function foePower(ok) { if (C.addPower(X, 1, ok)) setTimeout(() => { if (X && game.live && X.power[1] >= C.CONFIG.seal.need) pop(say(`${team().foe.name}のパワーが満タン！`, `${team().foe.name}'s power is full!`), 'bad'); }, 1100 / SPEED); }
function sealStep() {
  const s = X.seal[1]; if (s === foeSeal) return; foeSeal = s; if (!s) return;
  SND.seal(); buzz([60, 40, 60]); pop(say('あざらしが来る！ うしろへ体重を', 'A seal is coming! Lean back'), 'bad');
}
// 自分の答えの結果：綱を引く・引かれる。引いた力を返す
function resolveMine(r, n, lim) {
  const ok = r.pick === n; game.asked.push(n); game.answers.push({ n, ok }); markChoices(n, r.pick); stopVoice(); if (r.pick != null) badge(r.pick, 0, ok);
  if (ok) {
    const fast = C.fastOf(r.time, lim), z = r.time / lim < .36 ? 0 : r.time / lim < .68 ? 1 : 2, firm = C.stanceOf(X.f[0].x) > .72; X.idle = 0; X.combo++; X.best = Math.max(X.best, X.combo); game.times.push(r.time); SND.ok(); $('tg-msg').innerHTML = `<b class="ok">${T.ok[z]}</b>　${secs(r.time.toFixed(1))}`;
    if (!online() && !game.plan.done) C.addPower(X, 1, false); if (C.addPower(X, 0, true)) { SND.power(); setTimeout(() => { if (X && game.live && X.power[0] >= C.CONFIG.seal.need) pop(say('パワー満タン！ あざらしを呼べる', 'Power full! Call the seal'), 'gold'); }, 900 / SPEED); }
    return { ok, q: pulled(0, C.powerOf(fast, X.combo), !firm ? say('姿勢がくずれて、力が弱い', 'Off balance: weak pull') : X.combo >= 2 ? say(`${X.combo}連続！ 引いた！`, `${X.combo} in a row! Pull!`) : z ? say('引いた！', 'Pull!') : say('強く引いた！', 'Strong pull!'), !firm ? '' : X.combo >= 2 ? 'gold' : 'green') };
  }
  X.combo = 0; C.addPower(X, 0, false); X.idle = r.pick == null ? X.idle + 1 : 0; if (r.pick == null) { SND.late(); $('tg-msg').innerHTML = say('<b class="ng">時間切れ</b>　緑の枠が正解です', '<b class="ng">Time’s up</b>　The green one is right'); } else { SND.ng(); $('tg-msg').innerHTML = say('<b class="ng">ちがいます</b>　緑の枠が正解です', '<b class="ng">Not that one</b>　The green one is right'); }
  if (!game.missed.includes(n)) game.missed.push(n); return { ok, q: pulled(1, C.botPower(X, true), say(`${team().foe.name}に引かれた！`, `${team().foe.name} pulled you!`)) };
}
function openQuestion(n, nums) { text('tg-count', say(`${game.asked.length + 1}問目`, `No. ${game.asked.length + 1}`)); showQuestion(n); renderChoices(nums); $('tg-msg').innerHTML = ''; readSong(n); $('tg-bar').querySelectorAll('em').forEach(e => e.remove()); foeSay('think', say('考え中<i></i>', 'Thinking<i></i>')); }
async function rounds() {
  $('tg-role').textContent = T.role[S().dir];
  for (;;) {
    const n = game.deck.next(), lim = X.D.limit; openQuestion(n, C.choicesFor(n, S().set)); setTimeout(() => { const k = game.deck && game.deck.peek(); if (k) loadVoice(k); }, 900);
    game.plan = C.botPlan(X.D); game.plan.done = false; const tok = run, r = await ask(n, lim); if (tok !== run) throw CANCEL;
    const { ok } = resolveMine(r, n, lim), foe = game.plan; if (!ok) game.deck.again(n);
    if (foe.done) { if (foe.ok) badge(n, 1, true); }
    else foeSay(ok ? 'late' : 'pull', ok ? say('先をこされた！', 'You were faster!') : say('今だ、引け！', 'Now, pull!'));
    await wait(ok ? 1250 : 1950);
  }
}

/* ── 合言葉のオンライン対戦 ── 通信と送る内容は js/karuta-tugofwar-net.js
   同じ歌に2人とも答える。どちらかが答えたら、もう1人は ANSWER_LEFT 秒以内に答える。2人の答えがそろったら次の歌へ。
   相手から HOLD_MS 何も届かなければ試合を止めて待ち、GIVE_MS たったらコンピューターが代わる */
const ANSWER_LEFT = 3, HOLD_MS = 3500, GIVE_MS = 30000, until = async (f, ms) => { for (let t = 0; !f() && t < ms; t += 40) await wait(40); return f(); };
let netMod = null, joining = null;
const NET_T = {
  hold: say('相手を待っています…', 'Waiting for your opponent…'), away: say('相手の通信が切れました。待っています…', 'Your opponent lost connection. Waiting…'), gone: say('相手がいなくなったので、コンピューターが代わっています', 'Your opponent left. The computer is playing instead'),
  fail: { full: say('この合言葉は、ほかの2人が使っています。別の合言葉にしてください。', 'Two other players are already using this passphrase. Please try another one.'), version: say('どちらかのページが古いようです。2人ともページを読み込み直してください。', 'One of you has an old version of the page open. Please both reload the page.'), error: say('つながりませんでした。通信を確かめて、もう一度お試しください。', 'Could not connect. Please check your connection and try again.') },
};
const showNet = k => { const el = $('tg-net'); if (el.dataset.k === (k || '')) return; el.dataset.k = k || ''; el.textContent = k ? NET_T[k] : ''; };
let sentAt = 0, sentIn = 0;
function sendBody() { if (!online() || !X) return; const f = X.f[0]; sentAt = performance.now(); sentIn = f.input; game.net.L.send('s', f.x, f.v, f.input, f.brace, f.stam, X.d, X.left); }
// 毎フレーム：体のようすを送る。相手から届かなければ true（試合を止める）
function netStep() {
  if (!online() || !X || game.res) return false; const now = performance.now(), since = now - sentAt; if (since > 600 || (since > 60 && sentIn !== X.f[0].input)) sendBody();
  const quiet = now - game.net.L.heard, hold = game.live && quiet > HOLD_MS; if (hold && quiet > GIVE_MS) { game.net.s.giveUp(); return true; }
  if (game.live) showNet(hold ? (game.net.away ? 'away' : 'hold') : ''); return hold;
}
function netStart(s) {
  joining = null; $('tg-wait').close(); const { v, ...cfg } = s.cfg; if (s.role === 'b') cfg.team = cfg.team === 'lion' ? 'panda' : 'lion';   // あとから入った人は、もう片方のキャラクター
  const N = { s, cfg, host: s.role === 'a', on: true, away: false, ready: 0, round: 0, q: [], ans: {}, again: false };
  N.L = netMod.link(s, {
    k() { N.ready++; },
    s(x, v2, i, br, st, d, left) { if (!X || game.res || !X.remote) return; C.setRemote(X, x, v2, i, br, st); if (!N.host && game.live) { if (Math.abs(X.left - left) > .3) X.left = left; X.d += (-d - X.d) * .25; } },
    n(k, n, ...nums) { N.q.push({ k, n, nums }); },
    a(k, pickN, ok, q) { N.ans[k] = { pick: pickN, ok: !!ok, q }; foeAnswer(k); },
    l() { if (X && game.live) { X.power[1] = 0; X.seal[1] = { t: 0 }; } },
    g(dir) { if (X && game.live && !X.surge) X.surge = { t: -C.CONFIG.surge.warn, dir: -dir, ready: true }; },
    f(way) { if (!X) return; if (!game.res) { X.f[1].fell = way || 1; finish(1); } else if (game.res === 'lose' && !game.time && !game.settled) { game.res = 'draw'; X.f[1].fell = way || 1; scene.end('draw'); scene.fall(1, way || 1); } },   // ほとんど同時に落ちた … 引き分け
    z(d) { if (X && !game.res) { X.d = -d; finish('time'); } },
    r() { N.again = true; },
    gone() { if (game.net !== N) return; N.on = false; showNet('gone'); if (X && X.remote) C.takeOver(X); if (!$('tg-result').classList.contains('hidden')) $('tg-again').hidden = true; },
  });
  game.net = N; showNet(''); startGame();
}
function foeAnswer(k) {
  const N = game.net, a = N && N.ans[k], b = game.plan; if (!a || !b || b.k !== k || b.done || !game.live || !X) return; b.done = true; b.ok = a.ok; const mine = !asking, bar = $('tg-bar');
  bar.style.setProperty('--fp', Math.min(1, timer ? timer.t / timer.lim : 0)); if (!mine) bar.insertAdjacentHTML('beforeend', `<em class="${a.ok ? 'ok' : 'ng'}">${team().foe.icon}</em>`);
  foePower(a.ok); if (a.pick && (!a.ok || mine)) badge(a.pick, 1, a.ok); if (!mine && timer) timer.cut = Math.min(timer.lim, timer.t + ANSWER_LEFT);
  const q = C.heaveRaw(X, a.ok ? 1 : 0, a.q); scene.heave(a.ok ? 1 : 0, q); SND.pull(q);
  if (a.ok) { foeSay('ok', say('○ 正解！', '○ Correct!')); pop(say(`${team().foe.name}が正解！ 引かれた`, `${team().foe.name} got it and pulled!`), 'bad'); buzz([30, 30, 30]); }
  else { foeSay('ng', a.pick ? say('× まちがえた', '× Wrong') : say('時間切れ', 'Time’s up')); scene.miss(1); pop(say(`${team().foe.name}がまちがえた！ 引いた！`, `${team().foe.name} missed! Pull!`), 'green'); }
}
async function netRounds() {
  const N = game.net, tok = run; $('tg-role').textContent = T.role[S().dir];
  for (let k = 1; online(); k++) {
    let q; if (N.host) { const n = game.deck.next(); q = { k, n, nums: C.choicesFor(n, S().set) }; N.L.send('n', k, n, ...q.nums); }
    else { await until(() => N.q.length || !N.on, 1e9); if (!N.on) return; q = N.q.shift(); }
    const lim = X.D.limit; openQuestion(q.n, q.nums); game.plan = { k: q.k, t: Infinity, done: false }; const wait1 = ask(q.n, lim); foeAnswer(q.k); const r = await wait1; if (tok !== run) throw CANCEL;
    const { ok, q: p } = resolveMine(r, q.n, lim); N.L.send('a', q.k, r.pick || 0, ok ? 1 : 0, p); if (game.plan.done && game.plan.ok) badge(q.n, 1, true);
    await until(() => tok !== run || game.plan.done || !N.on, (ANSWER_LEFT + 2.5) * 1000); if (tok !== run) throw CANCEL; if (N.host && (!ok || !game.plan.ok)) game.deck.again(q.n); await wait(1500);
  }
}
// 時間切れ：勝ち負けは、先に入った人の画面で決める（落ちた知らせが遅れて届くことがあるので、少し待つ）
async function netTime() { const N = game.net; X.live = false; try { if (N.host) { await wait(700); N.L.send('z', X.d); } else await until(() => !N.on, 4000); if (!game.res) finish('time'); } catch (e) { if (e !== CANCEL) throw e; } }
async function netJoin() {
  if (!SONGS || joining) return; const box = $('tg-word'), word = box.value.trim().slice(0, 50), err = $('tg-word-err'); err.textContent = ''; if (!word) { err.textContent = say('合言葉を入れてください。', 'Enter a passphrase.'); box.focus(); return; }
  initAudio(); SND.select(); $('tg-wait-msg').textContent = say('つないでいます…', 'Connecting…'); $('tg-invite').hidden = true; $('tg-wait').showModal(); const me = joining = { cancel() {} };
  const fail = why => { if (joining !== me) return; joining = null; $('tg-wait').close(); err.textContent = NET_T.fail[why] || NET_T.fail.error; };
  try {
    netMod = netMod || await import('./karuta-tugofwar-net.js?20261225-14'); if (joining !== me) return;
    const room = await netMod.enter(word, { team: opt.team, diff: opt.diff, dir: opt.dir, set: opt.set }, {
      start: s => { if (joining === me) netStart(s); else s.leave(); }, wait: () => { if (joining === me) { $('tg-wait-msg').textContent = say(`合言葉「${word}」で、相手を待っています… あなたは${team().me.name}です。`, `Waiting with the passphrase “${word}”… You are the ${team().me.name}.`); $('tg-invite').hidden = false; } },
      state: k => { if (game.net) game.net.away = k === 'away'; }, fail,
    });
    if (joining === me) me.cancel = room.cancel; else if (!game.net) room.cancel();
  } catch (e) { console.error(e); fail('error'); }
}
async function netAgain() {   // もう一度：2人とも押したら始める
  const b = $('tg-again'), N = game.net, label = b.textContent; b.disabled = true; b.textContent = say('相手の返事を待っています…', 'Waiting for your opponent…'); N.L.send('r');
  while (game.net === N && N.on && !N.again) await new Promise(r => setTimeout(r, 100));
  b.disabled = false; b.textContent = label; if (game.net !== N) return; if (!N.on) { b.hidden = true; return; } N.again = false; run++; stepTweens(); playGame();
}

/* ── 上と、重ねて出す表示 ── */
const POS = x => (C.clamp(x / 1.35, -1, 1) * 50 + 50).toFixed(1), STATE = ['', 'warn', 'danger'];
function hud() {
  const [a, b] = X.f, la = C.levelOf(a.x), lb = C.levelOf(b.x), sec = $('game-section'), way = a.x > 0 ? 1 : -1;
  const g = $('tg-bal'); g.style.setProperty('--x', `${POS(a.x)}%`); g.className = `tg-bal ${STATE[la]}`; g.style.setProperty('--o', C.clamp(a.over / C.CONFIG.fallAfter, 0, 1).toFixed(2));
  text('tg-bal-t', la === 2 ? (way > 0 ? say('前に落ちそう！', 'Falling forward!') : say('うしろに落ちそう！', 'Falling backward!')) : la ? (way > 0 ? say('前へかたむき中', 'Leaning forward') : say('うしろへかたむき中', 'Leaning backward')) : say('安定', 'Steady'));
  const h = $('tg-foe'); h.style.setProperty('--x', `${POS(-b.x)}%`); h.className = `tg-bal foe ${STATE[lb]}`; text('tg-foe-t', `${team().foe.icon} ${lb === 2 ? say('危ない！', 'Danger!') : lb ? say('ぐらぐら', 'Shaky') : say('安定', 'Steady')}`);
  // もどすボタンを光らせる（針と反対のほう）
  const nagged = X.seal[1] && a.x > -.2, sv = X.surge, soon = sv && sv.t > -1.5 && sv.t < C.surgeHit(sv.dir, 0) + .2, need = la ? -way : soon ? -C.surgeWay(sv.dir, 0) : nagged ? -1 : 0; $('tg-brace').classList.toggle('need', !!soon && a.brace <= 0 && a.stam >= C.CONFIG.brace.cost); $('tg-left').classList.toggle('need', need < 0); $('tg-right').classList.toggle('need', need > 0); sec.classList.toggle('danger', la === 2 && game.live);
  const br = $('tg-brace'), on = a.brace > 0; br.style.setProperty('--f', a.stam.toFixed(3)); br.classList.toggle('ready', !on && a.stam >= C.CONFIG.brace.cost - 1e-6); br.classList.toggle('using', on); text('tg-brace-s', on ? say('踏ん張り中', 'Bracing') : a.stam >= C.CONFIG.brace.cost - 1e-6 ? (game.pads ? say('スタミナ', 'Stamina') : say('スペース', 'Space')) : say('回復中', 'Resting'));
  { const el = $('tg-seal'), n = C.CONFIG.seal.need, full = X.power[0] >= n, on = !!X.seal[0], pips = p => Array.from({ length: n }, (_, i) => `<i${i < p ? ' class="on"' : ''}></i>`).join(''); el.classList.toggle('ready', full && !on); el.classList.toggle('using', on); text('tg-seal-p', pips(X.power[0])); text('tg-foe-p', pips(X.power[1])); $('tg-foe-p').classList.toggle('full', X.power[1] >= n); text('tg-seal-s', on ? say('よじ登り中', 'Climbing') : full ? (game.pads ? say('呼べる！', 'Ready!') : say('↑ で呼ぶ', 'Press ↑')) : say(`あと${n - X.power[0]}連続`, `${n - X.power[0]} more`)); }
  $('tg-tug').style.setProperty('--d', (50 - X.d * 46).toFixed(1) + '%'); text('tg-tug-t', X.d > .05 ? say(`${team().me.name}が優勢`, `${team().me.name} leads`) : X.d < -.05 ? say(`${team().foe.name}が優勢`, `${team().foe.name} leads`) : say('互角', 'Even'));
  const left = Math.ceil(X.left); text('tg-time', String(left)); $('tg-time').classList.toggle('last', left <= C.CONFIG.last); text('tg-combo', X.combo >= 2 ? say(`${X.combo}連続正解　引く力 +${Math.round(C.CONFIG.combo.step * Math.min(C.CONFIG.combo.max, X.combo - 1) * 100)}%`, `${X.combo} in a row, pull +${Math.round(C.CONFIG.combo.step * Math.min(C.CONFIG.combo.max, X.combo - 1) * 100)}%`) : '');
  if (!game.live) return; if (la === 2) { if (gnow() > game.beat) { game.beat = gnow() + 620; SND.beat(); buzz(25); } }
  if (!game.sprint && X.left <= C.CONFIG.last && X.t > 1) { game.sprint = true; pop(say('ラストスパート！ 引く力アップ', 'Final push! Stronger pulls'), 'gold'); playFile('wadaiko', .8); }
  // 初めて大きくかたむいたときだけ、どう直すかを知らせる
  if (la && game.tip < 2 && gnow() > (game.tipAt || 0)) { game.tip++; game.tipAt = gnow() + 6000; pop(need < 0 ? say('← を押して、うしろへ！', 'Press ← to lean back!') : say('→ を押して、前へ！', 'Press → to lean forward!'), 'tip'); }
}

/* 大波：予告 → 2人に順に当たる → しのいだら知らせる */
let wave = null;
function waveOff() { wave = null; $('tg-wave').className = ''; }
function waveStep() {
  const s = X && X.surge; if (!s) { if (wave) waveOff(); return; }
  if (!wave || wave.s !== s) { wave = { s, hit: [false, false], n: 0 }; if (online() && game.net.host) game.net.L.send('g', s.dir); const L = s.dir > 0; $('tg-wave').innerHTML = `<b>${L ? '≫' : ''} ${L ? say('左から大波！', 'Big wave from the left!') : say('右から大波！', 'Big wave from the right!')} ${L ? '' : '≪'}</b><small>${C.surgeWay(s.dir, 0) > 0 ? say('前へ流される。踏ん張るか、← を押す', 'It pushes you forward. Brace or ←') : say('うしろへ流される。踏ん張るか、→ を押す', 'It pushes you back. Brace or →')}</small>`; $('tg-wave').className = 'on'; SND.surge(); buzz([60, 60, 60]); }
  [0, 1].forEach(i => { if (!wave.hit[i] && s.t >= C.surgeHit(s.dir, i) - .28) { wave.hit[i] = true; scene.surgeHit(i, s.dir); SND.surgeHit(i ? .45 : 1); if (!i) { buzz(90); if (X.f[0].brace > 0) pop(say('踏ん張った！', 'Braced!'), 'gold'); } } });
  if (s.t > .9 && $('tg-wave').className) $('tg-wave').className = '';
  if (s.t > 1.35 && !wave.n) { wave.n = 1; if (C.levelOf(X.f[0].x) < 1) pop(say('大波をしのいだ！', 'You rode out the wave!'), 'green'); }
}

/* ── 試合 ── */
async function playGame() {
  ++run; tweens.clear(); asking = null; timer = null; stopVoice(); input.release(); clearTimeout(popTimer); const sec = $('game-section');
  Object.assign(game, { live: false, deck: C.makeDeck([...S().set]), settled: false, timeup: false, asked: [], answers: [], missed: [], times: [], plan: null, slowMo: 0, sprint: false, beat: 0, tip: S().diff === 'hard' ? 2 : 0, tipAt: 0, braces: 0, seals: 0, res: null }); X = online() ? C.netMatch(D().limit, !game.net.host) : C.newMatch(S().diff); if (game.net) Object.assign(game.net, { q: [], ans: {}, again: false });
  $('tg-result').classList.add('hidden'); foeSay('', ''); waveOff(); $('tg-bar').querySelectorAll('em').forEach(e => e.remove()); sec.classList.remove('danger', 'over'); ['tg-call', 'tg-pop', 'tg-choices', 'tg-msg'].forEach(i => { $(i).innerHTML = ''; }); $('tg-call').className = ''; $('tg-question').classList.add('empty'); panel(false); bedStart(); scene.setTeam(S().team === 'lion' ? 1 : 0); scene.reset(); hud(); stepTimer(0); loadVoice(game.deck.peek());
  try {
    sec.classList.add('intro'); if (online()) { const N = game.net; N.round++; N.L.send('k'); if (N.ready < N.round) showNet('hold'); if (!await until(() => N.ready >= N.round || !N.on, 25000)) N.s.giveUp(); if (N.on) showNet(''); }
    playFile('applause', .4); await wait(500); await call(say(`${team().me.name} 対 ${team().foe.name}`, `${team().me.name} vs. ${team().foe.name}`), 'intro', 1900, say(`${game.net ? `あなたは${team().me.name}` : LABEL[opt.diff]}　海に落ちたら負け`, `${game.net ? `You are the ${team().me.name}` : LABEL[opt.diff]}. Fall in the sea and you lose`)); panel(true);
    await call(say('用意', 'Ready'), 'intro', 1000); playFile('wadaiko', 1); game.live = X.live = true; sec.classList.remove('intro'); call(say('はじめ！', 'Pull!'), 'go', 800).catch(e => { if (e !== CANCEL) throw e; }); if (online()) await netRounds(); await rounds();
  } catch (e) { if (e !== CANCEL) throw e; }
}
/* だれかが落ちた（0 あなた・1 相手）か、時間切れ（'time'）。時間切れは、綱の目印で決め、負けたほうが海に落ちる */
async function finish(r) {
  ++run; stepTweens(); asking = null; timer = null; game.plan = null; foeSay('', ''); game.inWave = !!(X.surge && X.surge.t > -.8); waveOff(); stopVoice(); game.live = X.live = false; input.release(); ['tg-left', 'tg-right', 'tg-brace'].forEach(i => $(i).classList.remove('need')); $('tg-seal').classList.remove('ready', 'using'); const sec = $('game-section'); sec.classList.remove('danger'); sec.classList.add('over', 'intro'); $('tg-pop').innerHTML = ''; $('tg-call').innerHTML = '';
  if (r === 0 && online()) game.net.L.send('f', X.f[0].fell || 1); showNet(game.net && !game.net.on ? 'gone' : ''); let res; const time = r === 'time'; res = time ? C.verdict(X) : r ? 'win' : 'lose'; const out = res === 'draw' ? [0, 1] : [res === 'win' ? 1 : 0]; game.res = res; game.time = time; game.took = C.CONFIG.time - X.left; record(res);
  try {
    panel(false); if (time) { playFile('hyoushigi', .8); await call(say('そこまで！', 'Time!'), 'go', 1300, res === 'draw' ? say('引き分け', 'Draw') : say(`${(res === 'win' ? team().me : team().foe).name}が優勢`, `${(res === 'win' ? team().me : team().foe).name} was ahead`)); }
    scene.end(res); if (!REDUCED) game.slowMo = .9; out.forEach(i => scene.fall(i, time ? 1 : X.f[i].fell || 1)); await wait(1900); res = game.res; game.settled = true;
    const who = res === 'win' ? team().foe : team().me, big = res === 'draw' ? say('引き分け', 'Draw') : res === 'win' ? say('勝ち！', 'You win!') : say('負け', 'You lose'); if (res === 'win') { playFile('big-applause', .8); scene.confetti(); setTimeout(() => { if (scene && X && game.res === 'win') scene.confetti(); }, 1300 / SPEED); } else playFile('crowd-disappointment', .55);
    await call(big, res === 'win' ? 'win' : 'lose', 4300, res === 'draw' ? say('ふたりとも海に落ちた', 'You both fell in') : say(`${who.name}が海に落ちた`, `${who.name} fell into the sea`)); showResult(res);
  } catch (e) { if (e !== CANCEL) throw e; }
}
function record(res) {
  game.asked.forEach(n => { if (!opt.met.includes(n)) opt.met.push(n); }); save();
  const ka = KA(); if (ka && ka.record && game.answers.length) ka.record({ took: game.answers.filter(a => a.ok).map(a => a.n), lost: game.answers.filter(a => !a.ok).map(a => a.n) });   // 苦手札：ほかのゲームと共通の記録
  game.newBest = false; if (game.net) return;   // オンライン対戦は、成績に数えない
  const rec = readJSON(REC_KEY, {}), r = rec[opt.diff] || { w: 0, l: 0, d: 0, fast: 0, combo: 0 }; r[res === 'win' ? 'w' : res === 'lose' ? 'l' : 'd']++; game.newBest = res === 'win' && !game.time && (!r.fast || game.took < r.fast); if (game.newBest) r.fast = Math.round(game.took * 10) / 10; r.combo = Math.max(r.combo, X.best); rec[opt.diff] = r; saveJSON(REC_KEY, rec);
}
const recNow = () => readJSON(REC_KEY, {})[opt.diff], recText = r => say(`${LABEL[opt.diff]}：<b>${r.w}</b>勝${r.l}敗${r.d ? `${r.d}分` : ''}${r.fast ? `　最速の勝ち <b>${r.fast}</b>秒` : ''}`, `${LABEL[opt.diff]}: <b>${r.w}</b> won, ${r.l} lost${r.d ? `, ${r.d} drawn` : ''}${r.fast ? `, fastest win <b>${r.fast}</b>s` : ''}`);
const songItem = n => `<li><a href="${poemPage(n)}" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${say(`${n}：${poetOf(n)}`, noOf(n))}</small><span class="uta" lang="ja">${kanaKamiHTML(n)}　${kanaShimo(n)}</span>${EN && songOf(n).modern_en ? `<span class="en">${songOf(n).modern_en}</span>` : ''}</span></a></li>`;
function advice(res) {   // 次に気をつけること（この試合のようすから1つ）
  const n = game.answers.length, ok = game.answers.filter(a => a.ok).length, way = X.f[0].fell; if (res === 'win') return X.best >= 3 ? say('連続正解で、引く力を強められました。', 'Your streak made your pulls stronger.') : say('続けて正解すると、引く力がもっと強くなります。', 'Answer correctly in a row for even stronger pulls.');
  if (way && game.inWave) return say('大波が当たる前に「踏ん張る」を使いましょう。', 'When a big wave comes, brace before it hits you.');
  if (n && ok / n < .5) return say('先に20首を見て覚えると、引ける回数が増えます。', 'Study the 20 poems first and you will pull more often.'); if (way < 0) return say('うしろへ傾きすぎました。→ を押して前へもどしましょう。', 'You leaned too far back. Press → to lean forward.'); if (way > 0) return say('引かれたら、すぐに ← を押してうしろへ体重をかけましょう。', 'When you are pulled, press ← at once to lean back.');
  return say('危ないときは「踏ん張る」で、綱の力を弱められます。', 'Brace when in danger to soften the pull.');
}
function showResult(res) {
  const ok = game.answers.filter(x => x.ok).length, avg = game.times.length ? secs((game.times.reduce((x, y) => x + y, 0) / game.times.length).toFixed(1)) : '—', missed = game.missed.map(songItem).join('');
  const cells = [[say('正解', 'Correct'), `${ok}/${game.answers.length}`], [say('平均の速さ', 'Average time'), avg], [say('最大連続正解', 'Best streak'), X.best], [say('試合時間', 'Match time'), secs(Math.round(game.took))], [say('踏ん張った回数', 'Braces'), game.braces], [say('難易度', 'Level'), game.net ? say('オンライン', 'Online') : LABEL[opt.diff]]];
  $('tg-result-body').innerHTML = `<p class="tg-outcome ${res === 'win' ? 'win' : 'lose'}">${res === 'draw' ? say('引き分け', 'Draw') : res === 'win' ? say('あなたの勝ち', 'You win!') : say(`${team().foe.name}の勝ち`, `${team().foe.name} wins`)}</p><p class="tg-advice">${advice(res)}</p>
    <div class="tg-stats">${cells.map(([x, y]) => `<div><small>${x}</small><b>${y}</b></div>`).join('')}</div><p class="tg-rec">${game.newBest ? say('最速の勝ちを更新しました。<br>', 'New fastest win!<br>') : ''}${game.net ? say('オンライン対戦は、成績に数えません。', 'Online matches are not counted in your record.') : recText(recNow())}</p><h3 class="tg-sub">${missed ? say('まちがえた歌・時間切れの歌', 'Poems you missed or ran out of time on') : say('まちがえた歌はありません', 'No missed poems')}</h3>${missed ? `<ul class="tg-missed">${missed}</ul>` : ''}`;
  const ka = KA(), box = document.createElement('div'); $('tg-result-body').appendChild(box); if (ka && ka.weakBox) ka.weakBox(box, { lang: LANG, cards: (ns, el) => { el.innerHTML = `<ul class="tg-missed">${ns.map(songItem).join('')}</ul>`; } });
  $('tg-again').hidden = !!(game.net && !game.net.on); $('tg-result').classList.remove('hidden'); $('tg-result-body').scrollTop = 0; $('tg-again').focus({ preventScroll: true });
}

/* ── 毎フレーム ── */
let tick = 0, looping = false, lastReal = 0, lastG = 0, carry = 0, bot = null; const STEP = 1 / 60;
function frame(now) {
  if (!looping) return; requestAnimationFrame(frame); if (document.hidden) { lastReal = now; return; }
  if (++tick % 4 === 0) bedStep(!!X); const real = now - (lastReal || now); lastReal = now; const gn = gnow(), g = Math.max(0, Math.min(.1 * SPEED, (gn - (lastG || gn)) / 1000)); lastG = gn; if (pausedAt != null) return; stepTweens(); if (!X) return;
  game.slowMo = Math.max(0, game.slowMo - g); const dt = g * (game.slowMo > 0 ? .5 : 1);
  const hold = netStep(); if (hold) carry = 0; if (!game.res && !hold) { carry += g; let n = 0; while (carry >= STEP && n++ < 40) { carry -= STEP; if (bot) bot(X, STEP); else X.f[0].input = game.live ? input.dir : 0; const r = C.step(X, STEP); if (r !== null && game.live) { if (r === 'time' && online()) netTime(); else finish(r); carry = 0; break; } } if (game.live && X.live) stepTimer(g); if (!game.res) { hud(); waveStep(); sealStep(); } }
  stepView(); scene.think(game.plan && !game.plan.done && asking ? 1 : 0); scene.draw(dt, X, view.cur, real); placeSay();
}

/* ── スタート画面の設定 ── */
const active = () => document.body.classList.contains('game-active') && $('tg-result').classList.contains('hidden'), input = createInput({ active: () => active() && !game.res, onBrace: doBrace, onPower: doSeal });
input.button($('tg-left'), -1); input.button($('tg-right'), 1);
function showStart() {
  document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.querySelectorAll('.mode-btn').forEach(b => { const on = opt[row.dataset.opt] === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); }));
  $('tg-diff-hint').textContent = T.diffHint[opt.diff]; $('tg-lead').innerHTML = `${T.lead[opt.dir]}<br>${T.lead2}`; const r = recNow(); $('tg-record').innerHTML = r ? recText(r) : say(`${LABEL[opt.diff]}：まだ記録がありません`, `${LABEL[opt.diff]}: no record yet`);
}
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => { const b = e.target.closest('.mode-btn'); if (!b) return; opt[row.dataset.opt] = b.dataset.v; quizAsk.pick(row.dataset.opt); save(); showStart(); initAudio(); SND.select(); }));

/* ── 開始・終了 ── */
let lastVol = opt.vol !== 'off' ? opt.vol : 'mid';
const showPads = () => $('game-section').classList.toggle('touch', game.pads);
function startGame() {
  if (!SONGS) return; initAudio(); game.pads = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); document.body.classList.add('game-active'); window.scrollTo(0, 0); syncViewport(); showSound(); showPads(); $('tg-load').textContent = ''; $('tg-me-i').textContent = team().me.icon; $('tg-foe-i').textContent = team().foe.icon;
  if (!scene) { try { scene = createScene($('tg-canvas'), { reduced: REDUCED }); scene.onSplash(() => { SND.splash(); buzz([80, 40, 120]); }); scene.onSafe(i => { if (X && game.res) pop(say(`${(i ? team().foe : team().me).name}は浮き台にもどった`, `${(i ? team().foe : team().me).name} is back on the raft`), 'green'); }); } catch (e) { console.error(e); quit(); $('tg-load').textContent = say('この端末では3Dの画面を表示できません。', 'This device cannot show the 3D screen.'); return; } }
  view.cur = null; layout(); if (!looping) { looping = true; lastReal = lastG = 0; carry = 0; requestAnimationFrame(frame); } playGame();
}
function quit() {
  closeQuit();
  if (game.net) { const n = game.net; game.net = null; n.s.leave(); } showNet('');
  run++; asking = null; timer = null; stepTweens(); stopVoice(); looping = false; X = null; game.live = false; bedStep(false); input.release(); pausedAt = null; clearTimeout(popTimer); $('tg-pop').innerHTML = '';
  document.body.classList.remove('game-active'); $('game-section').classList.add('hidden'); $('game-section').classList.remove('danger', 'over', 'intro'); $('start-section').classList.remove('hidden'); $('tg-result').classList.add('hidden'); $('tg-call').className = ''; $('tg-call').innerHTML = ''; window.scrollTo(0, 0); showStart();
}
$('tg-start').addEventListener('click', startGame); $('tg-back').addEventListener('click', quit); $('tg-again').addEventListener('click', () => { if (game.net) { netAgain(); return; } run++; stepTweens(); playGame(); });
wireQuit($('tg-quit'), {
  text: () => (online() ? say('試合をやめますか？ 相手には、あなたの代わりにコンピューターが続けます。', 'Quit? The computer will play on in your place.') : say('試合をやめますか？', 'Quit this match?')), now: () => !$('tg-result').classList.contains('hidden'), onQuit: quit,
  pause() { if (pausedAt == null) pausedAt = performance.now(); if (ac) ac.suspend(); input.release(); },
  resume() { if (pausedAt != null) pausedTotal += performance.now() - pausedAt; pausedAt = null; lastG = 0; input.release(); if (ac && opt.vol !== 'off') ac.resume(); },
});
function showSound() { const on = opt.vol !== 'off'; $('tg-sound').textContent = on ? say('音あり', 'Sound on') : say('音なし', 'Sound off'); $('tg-sound').setAttribute('aria-pressed', String(on)); }
$('tg-sound').addEventListener('click', () => { if (opt.vol !== 'off') { lastVol = opt.vol; opt.vol = 'off'; stopVoice(); quizAsk.muted(); } else opt.vol = lastVol; save(); initAudio(); showSound(); SND.select(); });
// 押した瞬間に動かす。click は、キーボードでボタンを押したとき（detail が 0）だけ使う
const press = (el, fn) => { el.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); fn(); }); el.addEventListener('click', e => { if (!e.detail) fn(); }); el.addEventListener('contextmenu', e => e.preventDefault()); };
press($('tg-brace'), doBrace); press($('tg-seal'), doSeal);
$('game-section').addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !game.pads) { game.pads = true; showPads(); } });
document.addEventListener('keydown', e => { if (!active() || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return; const i = '123456789'.slice(0, C.CONFIG.choices).indexOf(e.key); if (i >= 0 && asking) { e.preventDefault(); const b = $('tg-choices').children[i]; if (b) pick(Number(b.dataset.n)); } });
$('tg-join').addEventListener('click', netJoin); $('tg-word').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); netJoin(); } });
$('tg-wait').addEventListener('close', () => { if (joining) { const j = joining; joining = null; j.cancel(); } }); $('tg-wait-cancel').addEventListener('click', () => $('tg-wait').close());   // やめる・Esc
$('tg-invite').addEventListener('click', async () => {   // 合言葉の入ったリンクを送る（スマホは共有メニュー、パソコンはコピー）
  const word = $('tg-word').value.trim().slice(0, 50), url = `${location.origin}${location.pathname}?room=${encodeURIComponent(word)}`, msg = say(`百人一首 かるた海上綱引きで対戦しよう！ 合言葉：${word}`, `Let’s play Karuta Sea Tug-of-War! Passphrase: ${word}`), done = say('リンクをコピーしました', 'Link copied');
  try { if (navigator.share) { await navigator.share({ title: document.title, text: msg, url }); return; } await navigator.clipboard.writeText(`${msg}\n${url}`); const b = $('tg-invite'), l = b.textContent; b.textContent = done; setTimeout(() => { b.textContent = l; }, 2000); } catch (e) { if (e && e.name !== 'AbortError') prompt(done, url); }
});
if (params.get('room')) { $('tg-word').value = params.get('room').slice(0, 50); $('tg-word-err').textContent = say('招待された合言葉が入っています。「合言葉で対戦」を押してください。', 'The passphrase is filled in. Press “Play with a passphrase”.'); setTimeout(() => $('tg-online').scrollIntoView({ block: 'center' }), 300); }
const relayout = () => { syncViewport(); if (document.body.classList.contains('game-active')) layout(); }; window.addEventListener('resize', relayout); if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
$('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#tg-result-body')) e.preventDefault(); }, { passive: false });

/* ── 先に20首を見て覚える（かるたドラゴンボートレースと同じ） ── */
function renderStudy() {
  const list = $('tg-study-list'); list.textContent = ''; const ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(LANG).note : null, nWeak = opt.set.filter(n => weak.has(n)).length;
  if (nWeak) list.insertAdjacentHTML('beforeend', `<p class="tg-weak-in">${say(`このうち${nWeak}首が、あなたの苦手札です（オレンジの枠）。`, `${nWeak} of these poem${nWeak > 1 ? 's are' : ' is'} your weak card${nWeak > 1 ? 's' : ''} (orange frame).`)}</p>`);
  [...opt.set].sort((a, b) => a - b).forEach(n => {
    const card = document.createElement('div'), pair = document.createElement('div'), w = weak.get(n); card.className = 'tg-study-card'; pair.className = 'tg-study-pair'; pair.setAttribute('aria-hidden', 'true'); if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', `<p class="tg-weak-tag"><b>${say('苦手札', 'Weak card')}</b>${note ? note(w.ok, w.recent) : ''}</p>`); }
    const q = document.createElement('div'), a = document.createElement('div'), p = document.createElement('p'); q.className = 'tg-sfuda tg-skami'; q.style.setProperty('--n', longest(kamiLines(n))); q.innerHTML = `<p>${kamiHTML(n)}</p>`; a.className = 'karuta_card tg-sfuda'; a.appendChild(p); face(p, n); if (REV()) pair.append(q, a); else pair.append(a, q); card.appendChild(pair);
    card.insertAdjacentHTML('beforeend', `<p class="tg-study-uta" lang="ja"><span>${kanaKamiHTML(n)}</span>　<span>${kanaShimo(n)}</span></p>${EN && songOf(n).modern_en ? `<p class="tg-study-en">${songOf(n).modern_en}</p>` : ''}<p class="tg-study-poet"><a href="${poemPage(n)}" target="_blank" rel="noopener">${noOf(n)}</a></p>`); list.appendChild(card);
  });
}
$('tg-study-btn').addEventListener('click', () => { if (!SONGS) return; initAudio(); SND.select(); $('tg-study-note').textContent = T.studyNote[opt.dir]; renderStudy(); $('tg-swap-msg').textContent = ''; document.documentElement.style.overflow = 'hidden'; $('tg-study').showModal(); $('tg-study-body').scrollTop = 0; });
$('tg-swap').addEventListener('click', () => { opt.set = newSet(opt.set); save(); renderStudy(); $('tg-study-body').scrollTop = 0; SND.select(); const m = $('tg-swap-msg'); m.textContent = ''; setTimeout(() => { m.textContent = say(`別の${SET_N}首に入れ替えました。`, `Switched to ${SET_N} different poems.`); }, 80); });
$('tg-study-close').addEventListener('click', () => $('tg-study').close()); $('tg-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; });
$('tg-study').addEventListener('click', e => { if (e.target === $('tg-study')) $('tg-study').close(); }); $('tg-study-start').addEventListener('click', () => { $('tg-study').close(); startGame(); });

showStart(); syncViewport();
loadData().then(() => { $('tg-start').disabled = $('tg-study-btn').disabled = $('tg-join').disabled = false; }).catch(e => { console.error(e); $('tg-load').textContent = say('歌のデータを読み込めませんでした。ページを読み込み直してください。', 'Could not load the poems. Please reload the page.'); });
if (DEBUG) window.TG = { C, opt, game, view, input, get X() { return X; }, get scene() { return scene; }, get asking() { return asking; }, get timer() { return timer; }, layout, start: startGame, answer(ok = true) { if (!asking) return false; const n = asking.correct; pick(ok ? n : Number([...$('tg-choices').children].map(b => b.dataset.n).find(v => Number(v) !== n))); return true; }, setBot(f) { bot = f; } };
