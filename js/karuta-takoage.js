/* 百人一首 たこあげ（karuta-takoage.html）の画面・音・出題・進行。
   ほかのファイル：高さ・天気・犬の計算 js/karuta-takoage-core.js、3D（里・空・天気・カメラ） js/karuta-takoage-scene.js、たこ・犬・宇宙人 js/karuta-takoage-cast.js、主人公と糸 js/karuta-takoage-figure.js。歌は js/hyakunin.json。
   出題パネル・設定・先に見て覚える・苦手札は、ほかの3Dゲーム（かるたサッカーなど）と同じ作り（それらのファイルは使わない・変えない）。
   流れ：startGame → ルール説明（brief）→ play。毎コマ C.step（下がる・天気・犬）を進め、1首ごとに ask → C.answer → 次の1首。虹（100）に届けばクリア、地面（0）なら失敗、20首で終わり。
   答えの待ち時間のあいだも、天気や犬の動きは止まらない。苦手札の記録は、ほかのゲームと共通の js/karuta-analysis.js（record・weakList）だけを使う。
   ?debug で window.TK（テスト用）、?debug&fast=4 で時間を4倍速にできる。 */
import * as C from './karuta-takoage-core.js?20270101-15';
import { createScene } from './karuta-takoage-scene.js?20270101-23';
import { wireQuit, closeQuit, quitOpen } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';
import { askMode } from './quiz-ask.js?20261226-01';
import { gameVoice } from './game-voice.js?20261226-01';
import { KAMI_END } from './karuta-tennis-kana.js?20261230-37';
const { EN, L10 } = C;   // L10(日本語, 英語)

const $ = id => document.getElementById(id), params = new URLSearchParams(location.search), DEBUG = params.has('debug'), SPEED = DEBUG ? Math.max(.1, Number(params.get('fast')) || 1) : 1;
const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches), CANCEL = Symbol('cancel');

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'karuta-takoage-opt', REC_KEY = 'karuta-takoage-record';
const DEF = { me: 'panda', diff: 'easy', order: 'weak', dir: 'kami', kmr: 'off', voice: 'on', vol: 'mid', bgm: 'on' }, VALUES = { me: ['panda', 'lion'], diff: Object.keys(C.LEVELS), order: ['weak', 'all'], dir: ['kami', 'shimo'], kmr: ['on', 'off'], voice: ['on', 'ear', 'off'], vol: ['off', 'low', 'mid', 'high'], bgm: ['on', 'off'] };
const readJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' && !Array.isArray(v) ? v : d; } catch (e) { return d; } }, saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } };
const opt = { ...DEF, ...readJSON(OPT_KEY, {}) }; Object.keys(VALUES).forEach(k => { if (!VALUES[k].includes(opt[k])) opt[k] = DEF[k]; });
const save = () => saveJSON(OPT_KEY, opt), REV = () => opt.dir === 'shimo', L = () => C.LEVELS[opt.diff];
const T = {
  hint: { easy: L10('1首16秒。風も犬もおとなしく、たこがよく上がります', '16 seconds per poem. The wind and the dog are calm, and the kite rises well.'), normal: L10('1首10秒。UFOの攻撃もふえます。速さと正確さの両方が大切です', '10 seconds per poem. The UFO attacks more often. You need both speed and accuracy.'), hard: L10('1首7秒。UFOの攻撃が多く、台風も来ます。犬もよくとびつき、出だしが似た歌の札もまざります', '7 seconds per poem. The UFO attacks a lot, and typhoons come too. The dog jumps often, and cards with similar openings are mixed in.') },
  lead: { kami: L10('上の句に合う下の句を選びます。', 'Choose the lower verse that matches the upper verse.'), shimo: L10('下の句に合う上の句を選びます。', 'Choose the upper verse that matches the lower verse.') }, note: { kami: L10('右の札（上の句）を見て、左の札（下の句）を選びます。', 'Look at the card on the right (upper verse) and choose a card on the left (lower verse).'), shimo: L10('右の札（下の句）を見て、左の札（上の句）を選びます。', 'Look at the card on the right (lower verse) and choose a card on the left (upper verse).') }, tag: { kami: L10('上の句', 'Upper verse'), shimo: L10('下の句', 'Lower verse') },
};

/* ── 歌のデータ ── */
let SONGS = null; const ALL = C.ALL, songOf = n => SONGS[n - 1], plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
async function loadData() { const r = await fetch('js/hyakunin.json?20261212-01'); if (!r.ok) throw new Error(r.status); const d = await r.json(); SONGS = ALL.map(n => { const s = d[String(n)]; return { n, yomihuda: s.yomihuda, torihuda: s.torihuda, kimariji: s.kimariji || '', name: L10(plain(s.name), s.name_en || plain(s.name)), en: (EN && s.modern_en) || '' }; }); }
const lines = n => songOf(n).yomihuda.split('<br>'), kamiLines = n => lines(n).slice(0, 3), kanaKami = n => kamiLines(n).join('　'), kanaShimo = n => lines(n).slice(3).join('　'), longest = ls => Math.max(...ls.map(l => [...l].length));
function kamiHTML(n, red = opt.kmr === 'on') { let k = red ? [...songOf(n).kimariji].length : 0; return kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="tk-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }); }
const face = (p, n) => { const t = songOf(n).torihuda; if (window.FudaFace) window.FudaFace.render(p, t, { vcenter: true, big: true }); else p.innerHTML = t; };

/* 出題する20首。「苦手札を優先」は 苦手札（半分まで）→ まだ出会っていない歌 → 出会った歌、「おまかせ」はまぜる */
const KA = () => window.KarutaAnalysis, weakNums = () => { const k = KA(); return k && k.weakList ? k.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; };
opt.met = Array.isArray(opt.met) ? [...new Set(opt.met.filter(n => ALL.includes(n)))] : [];
const newSet = (now = []) => C.pickSet({ weak: weakNums(), met: opt.met, now, first: opt.order === 'weak' }), nums = () => { if (!C.validSet(opt.set)) { opt.set = newSet(); save(); } return opt.set; };

/* ── 時計（タブを離れている間・確認を出している間は止まる） ── */
let pausedAt = null, pausedTotal = 0; const gnow = () => ((pausedAt ?? performance.now()) - pausedTotal) * SPEED, pause = () => { if (pausedAt == null) pausedAt = performance.now(); if (ac) ac.suspend(); }, resume = () => { if (pausedAt != null) pausedTotal += performance.now() - pausedAt; pausedAt = null; if (ac && opt.vol !== 'off') ac.resume(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else if (!quitOpen()) resume(); });

/* ── 音 ── */
const VOL = { off: 0, low: .2, mid: .48, high: .9 }; let ac = null, master = null, noiseBuf = null, files = null; const loops = {};
function initAudio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ac = new AC(); master = ac.createGain(); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; lim.attack.value = .004; const out = ac.createGain(); out.gain.value = .7; master.connect(lim); lim.connect(out); out.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume(); master.gain.value = VOL[opt.vol];
  if (!files && opt.vol !== 'off') { files = {}; ['rain', 'strong-wind', 'success', 'fall-down', 'wadaiko'].forEach(f => fetch(`sound/${f}.mp3?20261229-01`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => ac.decodeAudioData(a)).then(b => { files[f] = b; }).catch(() => { })); }
}
const soundOn = () => ac && opt.vol !== 'off' && !document.hidden;
function playFile(f, vol = .8) { if (!soundOn() || !files || !files[f]) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = files[f]; g.gain.value = vol; s.connect(g); g.connect(yomi.bed()); s.start(); }
function loop(f, v) { if (!ac || !files || !files[f]) return; let g = loops[f]; if (!g) { if (v < .01) return; const s = ac.createBufferSource(); g = loops[f] = ac.createGain(); s.buffer = files[f]; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(yomi.bed()); s.start(); } g.gain.setTargetAtTime(v, ac.currentTime, .5); }   // 雨と風
function tone(freq, dur, { type = 'square', vol = .12, at = 0, to = null } = {}) { if (!soundOn()) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02); }
function noise(dur, { vol = .2, at = 0, freq = 1200, q = .8, to = null, attack = .005 } = {}) { if (!soundOn()) return; const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = q; if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + .02); }
const bark = at => { tone(520, .09, { type: 'sawtooth', vol: .11, to: 250, at }); noise(.08, { vol: .16, freq: 900, q: 1.4, at }); };
const SND = {
  pow: () => { noise(.35, { vol: .6, freq: 900, to: 150, q: .5 }); [880, 660, 990, 440].forEach((f, i) => tone(f, .09, { type: 'square', vol: .05, at: i * .06 })); }, petan: () => { tone(220, .12, { type: 'sine', vol: .4, to: 90 }); noise(.05, { vol: .3, freq: 500, q: .8 }); }, chime: () => { [1568, 2093, 2637].forEach((f, i) => tone(f, .3, { type: 'sine', vol: .08, at: i * .11 })); }, gift: () => { [1047, 1319, 1568, 2093, 2637, 3136].forEach((f, i) => tone(f, .16, { type: 'triangle', vol: .1, at: i * .06 })); },
  rip: () => { [0, 1, 2].forEach(i => noise(.07, { vol: .4, freq: 1800 + i * 700, q: .7, at: i * .05 })); },
  select: () => tone(1320, .05, { vol: .08 }), tick: () => tone(1760, .03, { vol: .06 }), ok: () => { tone(988, .07, { vol: .09 }); tone(1319, .07, { vol: .09, at: .07 }); tone(1976, .14, { vol: .07, at: .14 }); }, ng: () => tone(160, .3, { vol: .12 }),
  up: g => { noise(.55, { vol: .3 - g * .06, freq: 500, to: 2600 - g * 500, q: .9, attack: .08 }); [523, 659, 784, 1047, 1319].slice(0, 5 - g).forEach((f, i) => tone(f, .12, { type: 'triangle', vol: .12, at: i * .055 })); }, combo: () => { [784, 988, 1175, 1568].forEach((f, i) => tone(f, .1, { type: 'triangle', vol: .13, at: .2 + i * .06 })); },
  down: () => { tone(620, .5, { type: 'triangle', vol: .13, to: 170 }); noise(.5, { vol: .24, freq: 1500, to: 350, q: .8, attack: .05 }); }, scheme: () => { [330, 311, 294, 277].forEach((f, i) => tone(f, .1, { type: 'sawtooth', vol: .05, at: i * .13 })); for (let i = 0; i < 9; i++) tone(700 + (i % 2) * 260, .06, { type: 'sine', vol: .07, at: .6 + i * .07 }); },
  attack: () => { tone(200, .5, { type: 'sawtooth', vol: .07, to: 900 }); noise(.7, { vol: .4, freq: 600, to: 1800, q: .6, attack: .1 }); }, thunder: () => { noise(.1, { vol: .55, freq: 2200, q: .4 }); noise(1.5, { vol: .7, freq: 190, to: 60, q: .6, at: .06, attack: .02 }); }, clearsky: () => { [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, .28, { type: 'sine', vol: .1, at: i * .09 })); },
  bark: () => { bark(0); bark(.2); }, leap: () => { tone(280, .35, { type: 'sine', vol: .22, to: 900 }); bark(.1); }, bite: () => { noise(.06, { vol: .6, freq: 700, q: .8 }); tone(180, .1, { vol: .16, to: 90 }); [0, 1, 2, 3].forEach(i => tone(420 - i * 50, .11, { type: 'sine', vol: .2, to: 200, at: .14 + i * .13 })); }, whine: () => { tone(880, .4, { type: 'sine', vol: .11, to: 480 }); tone(780, .5, { type: 'sine', vol: .1, to: 360, at: .5 }); },
  hanabi: () => { noise(.7, { vol: .3, freq: 260, to: 90, q: .5 }); noise(.5, { vol: .08, freq: 4800, q: .8, at: .12 }); }, soar: () => { noise(1.8, { vol: .3, freq: 400, to: 3400, q: .8, attack: .3 }); [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568].forEach((f, i) => tone(f, .2, { type: 'triangle', vol: .11, at: i * .2 })); }, fanfare: () => { playFile('success', .8); playFile('wadaiko', .8); }, thud: () => { playFile('fall-down', .6); tone(110, .2, { type: 'sine', vol: .5, to: 50 }); },
};
/* 曲：お正月らしい、琴ふうのオリジナルの節（ド・レ・ミ・ソ・ラだけの音階）。[音（ドからの半音。null は休み）, 拍] */
const TUNE = [[12, 1], [14, .5], [16, .5], [19, 1], [21, 1], [19, .5], [16, .5], [14, 1], [16, 2], [19, 1], [21, .5], [24, .5], [21, 1], [19, 1], [16, .5], [14, .5], [12, 1], [14, 2], [16, .5], [19, .5], [16, .5], [14, .5], [12, 1], [9, 1], [7, .5], [9, .5], [12, .5], [14, .5], [16, 2], [19, 1], [16, .5], [14, .5], [16, 1], [9, 1], [14, .5], [12, .5], [9, .5], [7, .5], [12, 2]], BASS = [0, 7, 9, 7, 0, 7, 2, 7, 0, 7, 9, 4, 0, 7, 2, 0], BEAT = 60 / 108;
let bgmAt = 0, bgmI = 0, bgmBeat = 0, bgmBus = null; const pluck = (semi, t, v, len) => { const f = 261.63 * 2 ** (semi / 12); [[1, 1, 'triangle'], [2, .32, 'sine'], [3, .14, 'sine']].forEach(([k, a, type]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f * k * 1.006, t); o.frequency.exponentialRampToValueAtTime(f * k, t + .05); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v * a, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g); g.connect(bgmBus); o.start(t); o.stop(t + len + .02); }); };
function stepBgm() {
  if (!ac || ac.state !== 'running') return; if (!bgmBus) { bgmBus = ac.createGain(); bgmBus.gain.value = 0; bgmBus.connect(yomi.bed()); } const on = opt.bgm === 'on' && soundOn() && game.live; bgmBus.gain.setTargetAtTime(on ? (scene && scene.S.weather ? .5 : .85) : 0, ac.currentTime, .15); if (!on) { bgmAt = 0; return; }
  if (!bgmAt || bgmAt < ac.currentTime - .3) { bgmAt = ac.currentTime + .1; bgmI = 0; bgmBeat = 0; } while (bgmAt < ac.currentTime + .25) { const [n, b] = TUNE[bgmI], v = .15; if (n != null) { pluck(n, bgmAt, v, 1.1); if (b >= 2) { pluck(n + 12, bgmAt + BEAT, v * .4, .8); pluck(n + 7, bgmAt + BEAT * 1.5, v * .35, .8); } } for (let q = Math.ceil(bgmBeat - 1e-6); q < bgmBeat + b - 1e-6; q++) if (q % 2 === 0) pluck(BASS[(q / 2) % 16] - 12, bgmAt + (q - bgmBeat) * BEAT, .13, 1.3); bgmAt += b * BEAT; bgmBeat = (bgmBeat + b) % 32; bgmI = (bgmI + 1) % TUNE.length; }
}
const buzz = p => { try { if (navigator.vibrate && opt.vol !== 'off') navigator.vibrate(p); } catch (e) { /* 振動がなくても遊べる */ } };
const quizAsk = askMode({ quiz: 'tk-quiz', body: 'tk-qbody', opt, heard: () => !!ac && opt.vol !== 'off', now: () => gnow(), layout: () => layout(), song: n => songOf(n), rev: () => REV(), slim: true });
const yomi = gameVoice({ ask: quizAsk, ctx: () => ac, out: () => master, on: () => soundOn() && opt.voice !== 'off' });

/* ── 待つ（やめると CANCEL で止まる） ── */
let run = 0; const waits = new Set(), wait = ms => { const tok = run; return new Promise(res => waits.add({ t0: gnow(), ms, res, tok })).then(() => { if (tok !== run) throw CANCEL; }); };
function stepWaits() { const now = gnow(); for (const w of [...waits]) if (w.tok !== run || now - w.t0 >= w.ms) { waits.delete(w); w.res(); } }
const live = tok => { if (tok !== run) throw CANCEL; }, isCancel = e => e === CANCEL || typeof e === 'symbol';

/* ── 画面の大きさ ── 縦長：上に3D・下に出題（問題の句は横書きの帯、答えは4枚）。横長：右に出題。広い画面では、問題も札で出す */
let scene = null; const view = { full: null, quiz: null, cur: null };
function layout() {
  const sec = $('game-section'), W = sec.clientWidth || innerWidth, H = sec.clientHeight || innerHeight, top = $('tk-top').offsetHeight + 8, quiz = $('tk-quiz'), css = (k, v) => sec.style.setProperty(k, `${Math.round(v)}px`), side = W / H > 1.12 && W >= 520, low = H < 480, stack = side && H >= 620, GAP = side ? (H < 560 ? 4 : 8) : 4, strip = !stack && quizAsk.card, LINE = strip ? (low ? 30 : 38) + 6 : 0, HEAD = quizAsk.h + 26 + 20 + 21 + (low ? 8 : 14) + 26 + LINE, card = stack ? quizAsk.card * .7 : 0;
  quiz.classList.toggle('side', side); quiz.classList.add('row'); quiz.classList.toggle('low', side && !stack); quiz.classList.toggle('strip', !!strip); sec.classList.toggle('low', low); let pw = W, ph, qh;
  if (stack) { pw = Math.min(720, Math.max(430, W * .47)); const inW = pw - 30 - 4 * GAP; qh = Math.min(inW / (card + 4 * 312 / 438), H - top - HEAD - 60, quizAsk.cap(230)); ph = qh + HEAD + 38; }
  else { if (side) pw = Math.min(540, Math.max(300, W * .54)); const inW = pw - (side ? 24 : 12) - 3 * GAP, inH = side ? H - top - 12 - 102 - quizAsk.h - LINE : Math.min(H * .3, 250); qh = Math.min(inW / (4 * 312 / 438), inH, 250); ph = qh + (side ? 102 + quizAsk.h + LINE : HEAD + 12); }
  css('--pw', pw); css('--ph', ph); css('--qh', Math.floor(qh)); css('--cw', Math.floor(qh * 312 / 438)); css('--gap', GAP); fitLine(); if (window.FudaFace) window.FudaFace.fit($('tk-choices'));
  view.H = H + gv.ext(); view.full = { x: 0, y: top, w: W, h: H - top }; view.quiz = side ? { x: 0, y: top, w: W - pw - 14, h: H - top } : { x: 0, y: top, w: W, h: Math.max(90, H - top - ph) }; if (!view.cur) view.cur = { ...view.full }; placeView(); if (scene) scene.size(W, view.H);
}
const area = () => ($('tk-quiz').classList.contains('away') ? view.full : view.quiz);
function placeView() { const v = area(); if (!v) return; [['--vx', v.x], ['--vy', v.y], ['--vw', v.w], ['--vh', v.h]].forEach(([k, x]) => $('game-section').style.setProperty(k, `${Math.round(x)}px`)); const a = Math.round(Math.min(190, Math.max(92, Math.min(v.w * .32, v.h * .36)))); $('game-section').style.setProperty('--pip', `${a}px`); }
function panel(on) { $('tk-quiz').classList.toggle('away', !on); placeView(); }
function stepView() { const v = area(), c = view.cur; ['x', 'y', 'w', 'h'].forEach(k => { c[k] += (v[k] - c[k]) * .14; if (Math.abs(v[k] - c[k]) < .6) c[k] = v[k]; }); }
const gv = gameViewport({ relayout: () => relayout(), bg: '#3f8fd8', canvas: '#tk-canvas', panels: { '#tk-quiz': '#f6ecd8' }, fills: ['#tk-result', '#tk-mid'] });
const relayout = () => { gv.sync(); if (document.body.classList.contains('game-active')) layout(); };
function fitLine() { const e = $('tk-line'), w = e.clientWidth - 14, n = [...e.textContent].length; if (w > 0 && n) e.style.fontSize = `${Math.min(24, Math.max(11, w / (n * 1.03))).toFixed(1)}px`; }

/* ── 文字の演出 ── */
const text = (id, s) => { const el = $(id); if (el.dataset.t !== s) { el.dataset.t = s; el.innerHTML = s; } }, again = (el, cls = 'pop') => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
async function call(big, cls, ms, sub = '') {
  const el = $('tk-call'); el.className = cls; el.innerHTML = `<div class="big">${big}</div>${sub ? `<div class="sub">${sub}</div>` : ''}`; const b = el.firstChild, max = $('tk-view').clientWidth * .94; if (b.scrollWidth > max) b.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(b).fontSize) * max / b.scrollWidth)}px`;
  try { await wait(ms); } finally { if (el.firstChild === b) { el.className = ''; el.innerHTML = ''; } }
}
let popAt = 0; function pop(t, cls = '') { $('tk-pop').innerHTML = `<span class="${cls}">${t}</span>`; popAt = gnow() + 1500 * SPEED; }

/* ── 出題パネル ── */
let asking = null, lastTick = 0;
const game = { live: false, fly: false, F: null, list: [], i: 0, answers: [], best: 0, limit: 10, last: 0 };
const headOf = n => (REV() ? kanaShimo(n) : kanaKami(n)).replace(/\s/g, '').slice(0, 1);
/* むずかしいの「音のみ」「音なし」：決まり字が読まれる（流れてくる）までの時間。その間は、時計もたこも止めておく */
const headStart = n => { if (!L().wait || opt.voice === 'on') return 0; const k = REV() ? 3 : Math.max(1, [...songOf(n).kimariji.replace(/\s/g, '')].length); return Math.min(6, k) * KAMI_END[n - 1] * 10 / 17; };
function showQuestion(n) {
  const q = $('tk-question'); q.classList.toggle('shimo', REV());
  if (REV()) { let f = q.querySelector('.tk-qfuda'); if (!f) { f = document.createElement('div'); f.className = 'karuta_card tk-qfuda'; f.innerHTML = '<p></p>'; q.prepend(f); } $('tk-kami').innerHTML = ''; face(f.querySelector('p'), n); } else { $('tk-kami').innerHTML = kamiHTML(n).join('<br>'); q.style.setProperty('--n', longest(kamiLines(n))); }
  let t = q.querySelector('.tag'); if (!t) { t = document.createElement('span'); t.className = 'tag'; q.appendChild(t); } t.textContent = T.tag[opt.dir]; q.classList.remove('empty'); again(q);
}
function renderChoices(list) {
  const box = $('tk-choices'); box.innerHTML = '';
  list.forEach((n, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.n = n; b.innerHTML = '<p></p>'; b.setAttribute('aria-label', `${i + 1}：${REV() ? kanaKami(n) : kanaShimo(n)}`);
    if (REV()) { b.className = 'tk-choice tk-ckami'; b.style.setProperty('--n', longest(kamiLines(n))); b.querySelector('p').innerHTML = kamiHTML(n).join('<br>'); } else { b.className = 'tk-choice karuta_card'; face(b.querySelector('p'), n); }
    b.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); pick(n); }); b.addEventListener('click', () => pick(n)); box.appendChild(b);
  });
}
const SHOTS = ['kite', 'back', 'orbit', 'low', 'kite', 'down'];   // 出題ごとに、カメラを変える（天気や犬のときは、たこを追う）
function ask(n) {
  game.limit = L().limit; lastTick = 0; $('tk-msg').innerHTML = game.i ? '' : L10('正解すると、たこが上がる', 'Answer correctly to lift the kite'); $('tk-bar').innerHTML = C.SPEEDS.map((z, i) => `<i style="--w:${((z.to - (i ? C.SPEEDS[i - 1].to : 0)) * 100).toFixed(2)}%">${z.label}</i>`).join('') + '<b></b>'; $('tk-bar').classList.remove('stop');
  showQuestion(n); $('tk-line').innerHTML = REV() ? kanaShimo(n) : kamiHTML(n).join('　'); fitLine(); renderChoices(C.choicesFor(n, nums(), L().near, headOf)); panel(true); if (window.FudaFace) window.FudaFace.fit($('tk-choices'));
  return new Promise((res, rej) => { asking = { n, t0: gnow() + headStart(n), res, rej }; yomi.read(n, REV(), () => game.list[game.i + 1] || null); if (scene.S.near < .4 && !game.F.gift && !game.F.sky && game.F.dog.st === 'off') scene.shot(SHOTS[game.i % SHOTS.length]); else if (game.F.gift && scene.S.shot !== 'ground') scene.shot('kite'); });
}
function pick(n) { if (asking && game.live && pausedAt == null && !quitOpen()) settle(n); }
function settle(n, fell = false) {
  if (!asking) return; const a = asking, time = C.clamp((gnow() - a.t0) / 1000, 0, game.limit), ok = n === a.n, g = ok ? C.speedOf(time, game.limit) : 2; asking = null; yomi.stop(); game.last = time; if (fell) { a.res({ n: a.n, fell }); return; } game.answers.push({ n: a.n, ok, time, late: n == null, g });
  $('tk-choices').querySelectorAll('.tk-choice').forEach(b => { const v = Number(b.dataset.n); b.disabled = true; if (v === a.n && ok) { b.classList.add('ok'); b.insertAdjacentHTML('beforeend', L10('<span class="tk-stamp">正解</span>', '<span class="tk-stamp">Correct</span>')); } else b.classList.add(v === a.n ? 'answer' : v === n ? 'ng' : 'dim'); }); $('tk-bar').classList.add('stop');
  if (ok) { SND.ok(); buzz(g === 0 ? [30, 20, 50] : 30); $('tk-msg').innerHTML = L10(`<b class="ok">正解！</b>　${C.SPEEDS[g].name}　${time.toFixed(1)}秒`, `<b class="ok">Correct!</b>　${C.SPEEDS[g].name}　${time.toFixed(1)}s`); } else { SND.ng(); buzz([30, 30, 30]); $('tk-msg').innerHTML = `<b class="ng">${n == null ? L10('時間切れ', 'Time’s up') : L10('まちがい', 'Wrong')}</b>　${L10(`緑のふちの札が正解`, `The green-framed card is the answer`)}`; } a.res({ n: a.n, ok, time, g, late: n == null });
}
function stepTimer() {
  const lim = game.limit, t = asking ? Math.max(0, (gnow() - asking.t0) / 1000) : game.last || 0, left = Math.max(0, lim - t), bar = $('tk-bar'), el = $('tk-timer'); text('tk-timer', L10(`${left.toFixed(1)}秒`, `${left.toFixed(1)}s`)); el.className = `${left < Math.min(3, lim * .35) ? 's1' : ''}${asking ? '' : ' stop'}`; bar.style.setProperty('--p', Math.min(1, t / lim)); C.SPEEDS.forEach((z, i) => { if (bar.children[i]) bar.children[i].classList.toggle('past', t / lim > z.to); });
  if (!asking) return; const s = Math.ceil(left); if (s <= 3 && s > 0 && s !== lastTick) SND.tick(); lastTick = s; if (left <= 0) settle(null);
}

/* ── 上の表示と、高さのゲージ ── */
function hud() {
  const F = game.F; if (!F) return; text('tk-left', String(C.SET - game.answers.length)); text('tk-okn', String(game.answers.filter(a => a.ok).length)); text('tk-streak', String(F.streak)); const h = Math.max(0, scene.S.show); text('tk-m', `${C.meters(h)}<small>m</small>`); $('tk-gauge').style.setProperty('--h', `${C.clamp(h, 0, 100).toFixed(1)}%`); $('tk-gauge').classList.toggle('risk', F.h < L().dogH);
  const s = F.sky, el = $('tk-sky'), k = s ? s.kind : F.bow > 0 ? 'bow' : ''; el.className = s ? s.st : k; if (el.dataset.k !== `${k}${s ? s.st : ''}`) { el.dataset.k = `${k}${s ? s.st : ''}`; el.innerHTML = !k ? '' : s ? `${s.st === 'warn' ? L10('もうすぐ ', 'Coming soon: ') : ''}${C.SKY[s.kind].name}` : L10('虹の追い風', 'Rainbow tailwind'); }
}
let sayUntil = 0; function alienSay(t, ms = 2300) { $('tk-say').textContent = t; $('tk-say').classList.remove('hidden'); again($('tk-say')); sayUntil = gnow() + ms; }
function stepSay() { const el = $('tk-say'); if (el.classList.contains('hidden')) return; if (gnow() > sayUntil) { el.classList.add('hidden'); return; } const p = scene.ufoAt(), v = view.cur, w = el.offsetWidth, h = el.offsetHeight, x = C.clamp(p.x - w / 2, v.x + 6, v.x + v.w - w - 6); el.style.transform = `translate(${Math.round(x)}px, ${Math.round(C.clamp(p.y - h - 6, v.y + 30, v.y + v.h - h))}px)`; el.style.setProperty('--tip', `${Math.round(C.clamp(p.x - x, 14, w - 14))}px`); }
const oneOf = a => a[Math.floor(Math.random() * a.length)];
function happen(e) {   // core から届いたできごとを、3D・音・文字に伝える
  const F = game.F; scene.S.tail = F.tail;
  if (e.e === 'warn') { scene.weather('warn', e.kind); alienSay(oneOf(C.SKY[e.kind].say)); SND.scheme(); }
  else if (e.e === 'start') { scene.weather('start', e.kind); SND.attack(); pop(L10(`${C.SKY[e.kind].name}が来た！<small>${C.SKY[e.kind].tip}</small>`, `${C.SKY[e.kind].name}!<small>${C.SKY[e.kind].tip}</small>`), 'bad'); }
  else if (e.e === 'end') { scene.weather('end'); scene.S.bowOn = F.bow > 0; if (e.bow) { SND.clearsky(); pop(L10('雨がやんで、虹が出た！<small>次の2首は、たこがよく上がる</small>', 'The rain stopped and a rainbow came out!<small>The kite rises well for the next 2 poems</small>'), 'gold'); alienSay(L10('ちぇっ、晴れちゃった', 'Tch, it cleared up'), 1500); } else pop(L10(`${C.SKY[e.kind].name}がおさまった`, `${C.SKY[e.kind].name} is over`), ''); }
  else if (e.e === 'dogIn') { scene.dogDo('dogIn'); SND.bark(); pop(L10('犬がたこを見つけた！', 'The dog spotted the kite!'), 'bad'); } else if (e.e === 'leap') { scene.dogDo('leap'); SND.leap(); }
  else if (e.e === 'bite') { scene.dogDo('bite', e.tail); SND.bite(); buzz([60, 40, 60]); pop(e.tail ? L10('がぶっ！ しっぽを取られた', 'Chomp! It took a tail') : L10('がぶっ！ かじられた', 'Chomp! It took a bite'), 'bad'); } else if (e.e === 'miss') scene.dogDo('miss'); else if (e.e === 'dogOut') { scene.dogDo('dogOut'); SND.whine(); pop(L10('犬から逃げきった！', 'You got away from the dog!'), 'green'); }
  else if (e.e === 'fall' && asking) settle(null, true);
}

/* ── 1回の遊び ── */
let skipNow = null; async function skippable(p) { const tok = run; const s = new Promise(res => { skipNow = res; }); setTimeout(() => { if (skipNow && tok === run) $('tk-skip').classList.remove('hidden'); }, 1500 / SPEED); try { await Promise.race([p.catch(e => { if (!isCancel(e)) console.error(e); }), s]); } finally { skipNow = null; $('tk-skip').classList.add('hidden'); } live(tok); }   // 画面をさわると、演出を先へ進める
const stage = p => { const tok = run; return p.then(v => { live(tok); return v; }, e => { if (isCancel(e)) throw CANCEL; throw e; }); };
async function mid(html, btn, sec) { const el = $('tk-mid'), tok = run; $('tk-mid-body').innerHTML = html; $('tk-mid-go').textContent = btn; el.classList.remove('hidden'); $('tk-mid-go').focus({ preventScroll: true }); try { const p = new Promise(res => { skipMid = res; }); await (sec ? Promise.race([p, wait(sec * 1000)]) : p); live(tok); } finally { skipMid = null; if (tok === run) el.classList.add('hidden'); } } let skipMid = null;
/* 遊び方の絵。たこは、ゲームと同じ羊の角だこ（赤いふち・紅白のしっぽ3本） */
const KITE = (() => { const tail = (x, k) => `<path d="M${x} 29q${k} 4 0 8t0 8" stroke="#fff" stroke-width="3.4"/><path d="M${x} 29q${k} 4 0 8t0 8" stroke="#d6223a" stroke-width="3.4" stroke-dasharray="3 3"/>`, puff = Array.from({ length: 9 }, (_, i) => `<circle cx="${(18 + Math.cos(i / 9 * 6.283) * 5.4).toFixed(1)}" cy="${(15.5 + Math.sin(i / 9 * 6.283) * 5.4).toFixed(1)}" r="2.6"/>`).join(''); return `${tail(9, -2)}${tail(18, 2)}${tail(27, -2)}<path d="M7 2h22v28H7z" fill="#f0733c" stroke="#a3141f" stroke-width="2.4"/><g fill="#fff">${puff}<circle cx="18" cy="15.5" r="6"/></g><path d="M8.3 25.4q2.4-2.6 4.8 0t4.9 0 4.9 0 4.8 0v3.4H8.3z" fill="#1b4f9c"/><ellipse cx="18" cy="16.8" rx="4" ry="4.5" fill="#ffe3c4"/><path d="M12.6 12.6a2.3 2.3 0 10-1 3.6M23.4 12.6a2.3 2.3 0 111 3.6" stroke="#d99a2e" stroke-width="1.7"/><circle cx="16.4" cy="16.4" r=".85" fill="#33201a"/><circle cx="19.6" cy="16.4" r=".85" fill="#33201a"/><path d="M16.8 19.2q1.2 1 2.4 0" stroke="#33201a" stroke-width=".8"/>`; })();
const ICON = { up: `${KITE}<path d="M43 30V10m-6 7l6-7 6 7" stroke="#1c8a49" stroke-width="4.4"/>`, down: `<g transform="rotate(16 18 20)">${KITE}</g><path d="M44 12v20m-6-7l6 7 6-7" stroke="#2b4c9b" stroke-width="4.4"/>`, ufo: '<path d="M15 22a11 10.5 0 0122 0z" fill="#4f46a8"/><path d="M19 18.5a8 8 0 015-4" stroke="#e6ecff" stroke-width="2.4"/><ellipse cx="26" cy="25" rx="21" ry="6.4" fill="#7c86a3"/><path d="M5 25a21 6.4 0 0042 0" stroke="#6a4fc0" stroke-width="2.4"/><g fill="#ffd84a"><circle cx="13" cy="26.5" r="1.7"/><circle cx="22" cy="28.4" r="1.7"/><circle cx="31" cy="28.4" r="1.7"/><circle cx="39.5" cy="26.5" r="1.7"/></g><path d="M15 36l-3 7M26 36l-3 7M37 36l-3 7" stroke="#4f9fd8" stroke-width="3"/>', dog: '<circle cx="26" cy="28" r="14" fill="#e39a4c"/><path d="M14 20l2-13 9 8zM38 20l-2-13-9 8z" fill="#e39a4c"/><ellipse cx="26" cy="34" rx="8" ry="6" fill="#fff6e6"/><circle cx="21" cy="26" r="2.4" fill="#222"/><circle cx="31" cy="26" r="2.4" fill="#222"/><circle cx="26" cy="31" r="2.6" fill="#222"/>', bow: '<path d="M5 40a21 21 0 0142 0" stroke="#ff4d5e" stroke-width="5" fill="none"/><path d="M10 40a16 16 0 0132 0" stroke="#ffc61a" stroke-width="5" fill="none"/><path d="M15 40a11 11 0 0122 0" stroke="#3fae5a" stroke-width="5" fill="none"/><path d="M20 40a6 6 0 0112 0" stroke="#3d7fe0" stroke-width="5" fill="none"/>' }, icon = k => `<svg viewBox="0 0 52 48" width="52" height="48" aria-hidden="true" fill="none">${ICON[k]}</svg>`;
document.querySelectorAll('[data-icon]').forEach(e => { e.innerHTML = icon(e.dataset.icon); });
const brief = () => mid(`<h2>${L10(`ルール説明`, `How It Works`)}</h2><ol class="tk-brief">${[['up', L10('正解すると、たこが上がる', 'Correct answers lift the kite'), L10('速く答えるほど、高く上がります。', ' The faster you answer, the higher it goes.')], ['down', L10('まちがえると、下がる', 'Wrong answers make it drop'), L10('考えているあいだも、少しずつ下がります。', ' It also sinks a little while you think.')], ['ufo', L10('UFOがいろいろな攻撃をしてくる', 'The UFO attacks in many ways'), L10('天気、重力光線、おもち爆弾、ミニUFO隊。', ' Weather, a gravity beam, mochi bombs and a mini-UFO squad.')], ['dog', L10('5mより低いと、犬がかじりに来る', 'Below 5 m, the dog comes to bite'), L10('正解して高く上がれば、逃げられます。', ' Answer correctly and climb to get away.')], ['bow', L10('虹に届けばクリア！', 'Reach the rainbow to win!'), L10('20首のあいだに、1000mまで上げましょう。', ' Get up to 1000 m within 20 poems.')]].map(([k, a, b]) => `<li>${icon(k)}<span><b>${a}</b>${b}</span></li>`).join('')}</ol>`, L10('たこをあげる', 'Fly the kite'));
async function play() {
  const tok = ++run; stepWaits(); asking = null; yomi.stop(); Object.assign(game, { live: true, fly: false, F: C.newFlight(L()), list: C.order(nums(), opt.order === 'weak' ? weakNums() : []), i: 0, answers: [], best: 0, last: 0 }); scene.cast(opt.me); scene.reset(game.F.h);
  ['tk-call', 'tk-pop', 'tk-choices', 'tk-msg', 'tk-line'].forEach(i => { $(i).innerHTML = ''; }); $('tk-call').className = ''; ['tk-result', 'tk-say'].forEach(i => $(i).classList.add('hidden')); $('tk-hud').classList.remove('hidden'); $('tk-question').classList.add('empty'); $('tk-gauge').style.setProperty('--dog', `${L().dogH}%`); panel(false); hud(); yomi.load(game.list[0]);
  try {
    await brief(); live(tok); SND.combo(); const go = scene.launch(); go.catch(() => { }); await call(L10('はじめ！', 'Go!'), 'intro start', 2100, L10('虹まで上げよう', 'Fly up to the rainbow')); live(tok); scene.lift(); game.fly = true; const F = game.F;
    for (game.i = 0; game.i < C.SET && !F.over; game.i++) {
      const a = await stage(ask(game.list[game.i])); if (a.fell || F.over) break; const r = C.answer(F, L(), a.ok, a.g); game.best = Math.max(game.best, F.streak); scene.S.h = F.h; scene.S.tail = F.tail; scene.S.bowOn = F.bow > 0;
      const calm = !F.sky && !r.broke && !r.gift && F.dog.st === 'off' && scene.S.near < .4; scene.shot(a.ok && calm ? (F.streak % 2 ? 'back' : 'hands') : 'kite'); if (a.ok) { SND.up(a.g); scene.up(a.g, { tornado: r.tornado, bow: r.bow, big: F.streak >= 5 }); if (F.streak >= 2) SND.combo(); if (r.mend) scene.mend(); if (r.hit) scene.hit(r.hit, r.broke); if (r.broke) { setTimeout(() => { if (game.live) alienSay(oneOf([L10('いたたたっ！', 'Ow, ow, ow!'), L10('おぼえてろー！', 'You’ll pay for this!'), L10('こんなはずでは！', 'This wasn’t the plan!'), L10('ま、まいった…', 'I… I give up…')]), 1700); }, 500 / SPEED); } if (r.gift) { scene.gift('get'); SND.gift(); } const over = [100, 300, 500, 700, 900].filter(x => C.meters(F.h - r.dh) < x && C.meters(F.h) >= x).pop(); const m = `＋${C.meters(F.h) - C.meters(F.h - r.dh)}m`; pop(r.gift ? L10(`お年玉ゲット！ ${m}`, `You got the New Year’s money! ${m}`) : r.broke ? L10(`${C.SKY[r.broke].name}をはね返した！ ${m}`, `You beat the ${C.SKY[r.broke].name.toLowerCase()}! ${m}`) : r.hit ? L10(`ミニUFOをやっつけた！ ${m}<small>あと1機</small>`, `You beat a mini-UFO! ${m}<small>1 more to go</small>`) : r.tornado ? L10(`うずに乗った！ ${m}`, `You rode the whirlwind! ${m}`) : r.escaped ? L10(`犬をかわした！ ${m}`, `You dodged the dog! ${m}`) : `${F.streak >= 2 ? L10(`${F.streak}連続！ `, `${F.streak} in a row! `) : ''}${m}${r.bow ? L10('<small>虹の追い風</small>', '<small>Rainbow tailwind</small>') : r.mend ? L10('<small>しっぽが元どおり！</small>', '<small>Your tail is back!</small>') : over ? L10(`<small>${over}mを突破！</small>`, `<small>Past ${over} m!</small>`) : ''}`, r.tornado || r.bow || r.gift || r.broke || over || F.streak >= 3 ? 'gold' : 'green'); }
      else { SND.down(); scene.down(a.late); pop(`−${C.meters(F.h - r.dh) - C.meters(F.h)}m`, 'bad'); }
      if (r.giftGone && !r.gift) scene.gift('bye'); if (F.over) break; await wait(a.ok ? 1150 : 2100); if (F.gift && !F.over) { scene.gift('come'); SND.chime(); pop(L10('お年玉が飛んできた！<small>「ナイス」までに正解すると、もらえる</small>', 'New Year’s money is flying by!<small>Answer at “Nice” speed or faster to get it</small>'), 'gold'); }
    }
    game.fly = false; await ending();
  } catch (e) { if (!isCancel(e)) throw e; }
}
async function ending() {
  const F = game.F, win = F.over === 'clear', fell = F.over === 'fall'; record(win); if (!fell) await wait(win ? 500 : 300); panel(false); $('tk-hud').classList.add('hidden'); $('tk-say').classList.add('hidden'); $('tk-pop').innerHTML = '';
  if (win) { setTimeout(() => { if (scene.S.mode === 'clear') { alienSay(L10('そ、そんなー！', 'N-no way!'), 2600); call(L10('虹にとどいた！', 'You reached the rainbow!'), 'win', 3600, L10('新年おめでとう！', 'Happy New Year!')).catch(() => { }); } }, 2700 / SPEED); await skippable(scene.clear()); }
  else if (fell) { call(L10('落ちちゃった…', 'It came down…'), 'lose', 3000, L10('もう一回、上げてみよう', 'Let’s fly it again')).catch(() => { }); await skippable(scene.fall()); } else await call(L10('今日はここまで', 'That’s all for today'), 'lose', 2200, L10(`${C.meters(F.h)}mまで上がった`, `You reached ${C.meters(F.h)} m`));
  game.live = false; $('tk-say').classList.add('hidden'); showResult(win);
}
function record(win) {
  game.answers.forEach(a => { if (!opt.met.includes(a.n)) opt.met.push(a.n); }); save(); const ka = KA(); if (ka && ka.record && game.answers.length) ka.record({ took: game.answers.filter(a => a.ok).map(a => a.n), lost: game.answers.filter(a => !a.ok).map(a => a.n) });   // 苦手札：ほかのゲームと共通
  const rec = readJSON(REC_KEY, {}), b = rec[opt.diff] && typeof rec[opt.diff] === 'object' ? rec[opt.diff] : { play: 0, win: 0, top: 0, streak: 0, few: 0 }, used = game.answers.length, high = C.meters(game.F.max); b.play = (b.play || 0) + 1; game.news = []; if (high > (b.top || 0)) { if (b.top && !win) game.news.push(L10('最高記録を更新しました。', 'New best height!')); b.top = high; } if (win) { b.win = (b.win || 0) + 1; if (!b.few || used < b.few) { if (b.few) game.news.push(L10('いちばん少ない歌の数で、虹に届きました。', 'You reached the rainbow with your fewest poems yet.')); b.few = used; } } b.streak = Math.max(b.streak || 0, game.best); rec[opt.diff] = b; saveJSON(REC_KEY, rec);
}
const recText = () => { const b = readJSON(REC_KEY, {})[opt.diff], w = L().name, sp = t => `<span class="tk-nb">${t}</span>`; return b && b.play ? [L10(`${w}：クリア<b>${b.win || 0}</b>回／${b.play}回`, `${w}: Rainbow reached <b>${b.win || 0}</b> of ${b.play} times`), b.few ? L10(`最少<b>${b.few}</b>首で虹へ`, `Fewest poems <b>${b.few}</b>`) : L10(`最高<b>${b.top || 0}</b>m`, `Best <b>${b.top || 0}</b> m`), L10(`最大<b>${b.streak || 0}</b>連続正解`, `Longest streak <b>${b.streak || 0}</b>`)].map(sp).join(' ') : L10(`${w}：まだ記録がありません`, `${w}: No record yet`); };
const songItem = n => `<li><a href="${n}${L10('', '_en')}.html" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${n}${L10('：', '. ')}${songOf(n).name}</small><span class="uta" lang="ja">${kamiHTML(n, true).join('　')}　${kanaShimo(n)}</span>${songOf(n).en ? `<span class="en">${songOf(n).en}</span>` : ''}</span></a></li>`;
function showResult(win) {
  const F = game.F, A = game.answers, ok = A.filter(a => a.ok), miss = [...new Set(A.filter(a => !a.ok).map(a => a.n))], avg = A.reduce((s, a) => s + a.time, 0) / Math.max(1, A.length), left = C.SET - A.length, gap = C.meters(100) - C.meters(F.max); $('tk-result-title').textContent = win ? L10('クリア！', 'You did it!') : L10('おつかれさま', 'Good try!');
  $('tk-result-body').innerHTML = `<p class="tk-outcome ${win ? 'win' : ''}">${win ? C.titleOf(left) : F.max >= 80 ? L10('あと少しで虹だった！', 'The rainbow was so close!') : L10('もう一回、挑戦しよう', 'Let’s try once more')}<small>${win ? L10(`${A.length}首で、虹に届きました`, `You reached the rainbow in ${A.length} poems`) : L10(`最高 ${C.meters(F.max)}m　虹まで あと${gap}m`, `Best ${C.meters(F.max)} m　${gap} m short of the rainbow`)}</small></p>${win ? '' : `<p class="tk-cheer">${miss.length ? L10('まちがえた歌を下で確かめてから上げると、もっと高く飛べます。', 'Check the poems you missed below, then fly even higher.') : L10('全部正解です。もう少し速く答えると、虹に届きます。', 'All correct! Answer a little faster to reach the rainbow.')}</p>`}
    <div class="tk-stats">${[[L10('正解数', 'Correct'), L10(`${ok.length}／${A.length}首`, `${ok.length}/${A.length}`)], [L10('正答率', 'Accuracy'), `${Math.round(ok.length / Math.max(1, A.length) * 100)}%`], [L10('平均回答時間', 'Average time'), L10(`${avg.toFixed(1)}秒`, `${avg.toFixed(1)}s`)], [L10('最大連続正解', 'Longest streak'), L10(`${game.best}首`, `${game.best}`)], [L10('はね返した攻撃', 'Attacks beaten'), L10(`${F.broke}回`, `${F.broke}`)], [L10('もらったお年玉', 'New Year’s money'), L10(`${F.gifts}個`, `${F.gifts}`)], [L10('犬にかじられた', 'Dog bites'), L10(`${F.bites}回`, `${F.bites}`)], [L10('難易度', 'Difficulty'), L().name]].map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`).join('')}</div>
    <p class="tk-rec">${game.news.map(x => `${x}<br>`).join('')}${recText()}</p><h3 class="tk-sub">${miss.length ? L10(`まちがえた歌・時間切れの歌（${miss.length}首）`, `Poems you missed or ran out of time on (${miss.length})`) : L10('まちがえた歌はありません', 'You didn’t miss any poems')}</h3>${miss.length ? `<ul class="tk-missed">${miss.map(songItem).join('')}</ul>` : ''}`;
  const ka = KA(), box = document.createElement('div'); $('tk-result-body').appendChild(box); if (ka && ka.weakBox) ka.weakBox(box, { lang: L10('ja', 'en'), cards: (ns, el) => { el.innerHTML = `<ul class="tk-missed">${ns.map(songItem).join('')}</ul>`; } });
  $('tk-again').textContent = win ? L10('もう一度遊ぶ', 'Play again') : L10('もう一度あげる', 'Fly again'); $('tk-result').classList.remove('hidden'); $('tk-result-body').scrollTop = 0; $('tk-again').focus({ preventScroll: true });
}

/* ── 毎フレーム ── */
let looping = false, lastReal = 0;
function frame(now) {
  if (!looping) return; requestAnimationFrame(frame); const real = now - (lastReal || now); lastReal = now; if (document.hidden || pausedAt != null) return; stepWaits(); const F = game.F;
  if (game.live && F) { if (game.fly) { let dt = Math.min(200, real) / 1000 * SPEED; const on = asking && gnow() >= asking.t0; while (dt > 0 && !F.over) { const d = Math.min(.05, dt); dt -= d; C.step(F, L(), d, !!on).forEach(happen); } scene.S.h = F.h; } if (asking || game.answers.length) stepTimer(); hud(); } if (popAt && gnow() > popAt) { popAt = 0; $('tk-pop').innerHTML = ''; }
  stepView(); scene.S.view = view.cur; const pip = $('tk-pip'), show = game.live && scene.S.mode === 'fly' && scene.S.near < .4 && !['back', 'hands'].includes(scene.S.shot) && !skipMid; pip.classList.toggle('hidden', !show); if (show) { const a = pip.getBoundingClientRect(), o = $('tk-canvas').getBoundingClientRect(); scene.S.pip = { x: a.left - o.left + 3, y: a.top - o.top + 3, w: a.width - 6, h: a.height - 6 }; } else scene.S.pip = null;
  const k = scene.S.weather; loop('rain', game.live ? ({ rain: .55, storm: .7, typhoon: .4 }[k] || 0) : 0); loop('strong-wind', game.live ? ({ wind: .6, storm: .55, typhoon: .85 }[k] || 0) : 0); stepBgm(); const n = Math.max(1, Math.round(SPEED)); for (let i = 1; i < n; i++) scene.draw(Math.min(50, real), false); scene.draw(Math.min(200, real)); stepSay();
}

/* ── スタート画面・開始・終了 ── */
function showStart() {
  document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.querySelectorAll('.mode-btn').forEach(b => { const on = opt[row.dataset.opt] === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); })); $('tk-diff-hint').textContent = T.hint[opt.diff]; $('tk-lead').innerHTML = L10(`お正月の空へ、羊のたこを上げよう。<br>${T.lead[opt.dir]}<br class="br-sp">速く正解するほど、高く上がります。`, `Fly a sheep kite in the New Year sky.<br>${T.lead[opt.dir]}<br class="br-sp"> The faster you answer, the higher it goes.`); $('tk-record').innerHTML = recText();
  if (!SONGS) return; const w = weakNums().filter(n => nums().includes(n)).length; $('tk-setnow').innerHTML = w ? L10(`出題する20首に、<b>苦手札が${w}首</b>入っています`, `The 20 poems include <b>${w} weak card${w > 1 ? 's' : ''}</b>`) : L10('出題する20首に、苦手札は入っていません', 'The 20 poems include no weak cards');
}
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => { const b = e.target.closest('.mode-btn'); if (!b) return; opt[row.dataset.opt] = b.dataset.v; quizAsk.pick(row.dataset.opt); if (row.dataset.opt === 'order') opt.set = null; save(); showStart(); initAudio(); SND.select(); }));
function startGame() {
  if (!SONGS) return; initAudio(); $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); document.body.classList.add('game-active'); window.scrollTo(0, 0); gv.sync(); showSound(); $('tk-load').textContent = '';
  if (!scene) { try { scene = createScene($('tk-canvas'), { reduced: REDUCED, sound: (k, v = 1) => SND[k] && SND[k](v) }); } catch (e) { console.error(e); quit(); $('tk-load').textContent = L10('この端末では3Dの画面を表示できません。', 'This device cannot show the 3D screen.'); return; } }
  view.cur = null; play(); layout(); lastReal = 0; if (!looping) { looping = true; requestAnimationFrame(frame); }
}
function quit() { closeQuit(); run++; stepWaits(); asking = null; yomi.stop(); game.live = game.fly = false; if (ac) { loop('rain', 0); loop('strong-wind', 0); stepBgm(); } looping = false; if (scene) scene.reset(); pausedAt = null; skipNow = null; if (ac && opt.vol !== 'off') ac.resume(); document.body.classList.remove('game-active'); $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); ['tk-result', 'tk-mid', 'tk-skip', 'tk-say', 'tk-pip'].forEach(i => $(i).classList.add('hidden')); window.scrollTo(0, 0); showStart(); }
$('tk-start').addEventListener('click', startGame); $('tk-back').addEventListener('click', quit); $('tk-again').addEventListener('click', () => { play(); }); $('tk-mid-go').addEventListener('click', () => { if (skipMid && pausedAt == null) { SND.select(); skipMid(); } });
$('tk-canvas').addEventListener('pointerdown', () => { if (skipNow && pausedAt == null && !$('tk-skip').classList.contains('hidden')) skipNow(); });
wireQuit($('tk-quit'), { text: () => L10('たこあげをやめますか？', 'Quit the game?'), now: () => !$('tk-result').classList.contains('hidden'), onQuit: quit, pause, resume });
let lastVol = opt.vol !== 'off' ? opt.vol : 'mid'; function showSound() { const on = opt.vol !== 'off'; $('tk-sound').textContent = on ? L10('音あり', 'Sound on') : L10('音なし', 'Sound off'); $('tk-sound').setAttribute('aria-pressed', String(on)); $('tk-bgm').textContent = opt.bgm === 'on' ? L10('曲あり', 'Music on') : L10('曲なし', 'Music off'); $('tk-bgm').setAttribute('aria-pressed', String(opt.bgm === 'on')); }
$('tk-sound').addEventListener('click', () => { if (opt.vol !== 'off') { lastVol = opt.vol; opt.vol = 'off'; yomi.stop(); quizAsk.muted(); } else opt.vol = lastVol; save(); initAudio(); showSound(); SND.select(); }); $('tk-bgm').addEventListener('click', () => { opt.bgm = opt.bgm === 'on' ? 'off' : 'on'; save(); showSound(); SND.select(); });
document.addEventListener('keydown', e => { if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return; if (skipNow && (e.key === 'Enter' || e.key === ' ') && e.target === document.body && pausedAt == null) { e.preventDefault(); skipNow(); return; } if (!asking) return; const i = '1234'.indexOf(e.key), b = i >= 0 && $('tk-choices').children[i]; if (b) { e.preventDefault(); pick(Number(b.dataset.n)); } });
window.addEventListener('resize', relayout); if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
$('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#tk-result-body, .tk-mid-in')) e.preventDefault(); }, { passive: false });

/* ── 先に見て覚える ── */
function renderStudy() {
  const list = $('tk-study-list'), ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(L10('ja', 'en')).note : null; list.textContent = ''; const N = nums(), nw = N.filter(n => weak.has(n)).length; $('tk-study-title').textContent = L10(`出題される${N.length}首を見て覚えよう`, `Study the ${N.length} poems that will come up`); $('tk-swap').textContent = L10(`別の${N.length}首に入れ替える`, `Switch to ${N.length} different poems`); $('tk-swap').hidden = N.length >= 100;
  if (nw) list.insertAdjacentHTML('beforeend', L10(`<p class="tk-weak-in">このうち${nw}首が、あなたの苦手札です（オレンジの枠）。</p>`, `<p class="tk-weak-in">${nw} of these ${nw > 1 ? 'are your weak cards' : 'is your weak card'} (orange frame).</p>`));
  [...N].sort((a, b) => (weak.has(b) ? 1 : 0) - (weak.has(a) ? 1 : 0) || a - b).forEach(n => {
    const card = document.createElement('div'), pair = document.createElement('div'), w = weak.get(n), q = document.createElement('div'), a = document.createElement('div'), p = document.createElement('p'); card.className = 'tk-study-card'; pair.className = 'tk-study-pair'; pair.setAttribute('aria-hidden', 'true'); if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', L10(`<p class="tk-weak-tag"><b>苦手札</b>${note ? note(w.ok, w.recent) : ''}</p>`, `<p class="tk-weak-tag"><b>Weak card</b>${note ? note(w.ok, w.recent) : ''}</p>`)); }
    q.className = 'tk-sfuda tk-skami'; q.style.setProperty('--n', longest(kamiLines(n))); q.innerHTML = `<p>${kamiHTML(n, true).join('<br>')}</p>`; a.className = 'karuta_card tk-sfuda'; a.appendChild(p); face(p, n); if (REV()) pair.append(q, a); else pair.append(a, q); card.appendChild(pair); card.insertAdjacentHTML('beforeend', L10(`<p class="tk-study-uta" lang="ja"><span>${kanaKami(n)}</span>　<span>${kanaShimo(n)}</span></p><p class="tk-study-poet"><a href="${n}${L10('', '_en')}.html" target="_blank" rel="noopener">${n}番　${songOf(n).name}</a></p>`, `<p class="tk-study-uta" lang="ja"><span>${kanaKami(n)}</span>　<span>${kanaShimo(n)}</span></p>${songOf(n).en ? `<p class="tk-study-en">${songOf(n).en}</p>` : ''}<p class="tk-study-poet"><a href="${n}${L10('', '_en')}.html" target="_blank" rel="noopener">${n}. ${songOf(n).name}</a></p>`)); list.appendChild(card);
  }); if (window.FudaFace) window.FudaFace.fit(list);
}
$('tk-study-btn').addEventListener('click', () => { if (!SONGS) return; initAudio(); SND.select(); $('tk-study-note').textContent = T.note[opt.dir]; $('tk-swap-msg').textContent = ''; document.documentElement.style.overflow = 'hidden'; $('tk-study').showModal(); renderStudy(); $('tk-study-body').scrollTop = 0; });
$('tk-swap').addEventListener('click', () => { opt.set = newSet(nums()); save(); renderStudy(); SND.select(); $('tk-swap-msg').textContent = L10('入れ替えました。', 'Poems switched.'); });
$('tk-study-close').addEventListener('click', () => $('tk-study').close()); $('tk-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; showStart(); }); $('tk-study').addEventListener('click', e => { if (e.target === $('tk-study')) $('tk-study').close(); }); $('tk-study-start').addEventListener('click', () => { $('tk-study').close(); startGame(); });

showStart(); gv.sync();
loadData().then(() => { $('tk-start').disabled = $('tk-study-btn').disabled = false; showStart(); }).catch(e => { console.error(e); $('tk-load').textContent = L10('歌のデータを読み込めませんでした。ページを読み込み直してください。', 'Could not load the poem data. Please reload the page.'); });
if (DEBUG) window.TK = { C, opt, game, view, happen, get scene() { return scene; }, get asking() { return asking; }, start: startGame, pause, resume, get mid() { return !!skipMid; }, go() { if (skipMid) skipMid(); }, skip() { if (skipNow) skipNow(); }, answer(ok = true) { if (!asking) return false; const n = asking.n; pick(ok ? n : Number([...$('tk-choices').children].map(b => b.dataset.n).find(v => Number(v) !== n))); return true; } };
