/* 百人一首 かるたサッカー（karuta-soccer.html）の画面・音・出題・試合の流れ。
   ほかのファイル：ルールと結果の計算 js/karuta-soccer-core.js、3D（22人の動き・プレー・喜び・カメラ） js/karuta-soccer-scene.js、スタジアムとネット js/karuta-soccer-stadium.js、選手 js/karuta-soccer-figure.js。歌は js/hyakunin.json。
   出題パネル・設定・先に見て覚える・苦手札は、ほかの3Dゲーム（かるた駅伝など）と同じ作り（それらのファイルは使わない・変えない）。
   流れ：startGame → ルール説明（brief）→ playMatch。playMatch は half（前半・後半）を回し、1首ごとに ask → core の resolve → scene.play（プレーを見せる）→ 次の1首。
   同点で終わると PK 戦（shootout）。最後は scene.finale（勝ったチームの喜びと、両チームの礼・握手）→ 結果。
   苦手札の記録は、ほかのゲームと共通の js/karuta-analysis.js（record・weakList）だけを使う。
   ?debug で window.SC（テスト用）、?debug&fast=4 で時間を4倍速にできる。 */
import * as C from './karuta-soccer-core.js?20270101-15';
import { createScene } from './karuta-soccer-scene.js?20270101-15';
import { wireQuit, closeQuit, quitOpen } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';
import { askMode } from './quiz-ask.js?20261226-01';
import { gameVoice } from './game-voice.js?20261226-01';
import { KAMI_END } from './karuta-tennis-kana.js?20261230-37';
const { EN, L10 } = C;   // L10(日本語, 英語)

const $ = id => document.getElementById(id), params = new URLSearchParams(location.search), DEBUG = params.has('debug'), SPEED = DEBUG ? Math.max(.1, Number(params.get('fast')) || 1) : 1;
const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches), CANCEL = Symbol('cancel');

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'karuta-soccer-opt', REC_KEY = 'karuta-soccer-record';
const DEF = { team: 'panda', len: 'normal', diff: 'easy', order: 'weak', dir: 'kami', kmr: 'off', voice: 'on', vol: 'mid' }, VALUES = { team: ['panda', 'lion'], len: Object.keys(C.LENGTHS), diff: Object.keys(C.LEVELS), order: ['weak', 'all'], dir: ['kami', 'shimo'], kmr: ['on', 'off'], voice: ['on', 'ear', 'off'], vol: ['off', 'low', 'mid', 'high'] };
const readJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' && !Array.isArray(v) ? v : d; } catch (e) { return d; } }, saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } };
const opt = { ...DEF, ...readJSON(OPT_KEY, {}) }; Object.keys(VALUES).forEach(k => { if (!VALUES[k].includes(opt[k])) opt[k] = DEF[k]; });
const save = () => saveJSON(OPT_KEY, opt), REV = () => opt.dir === 'shimo', L = () => C.LEVELS[opt.diff], NAMES = () => (opt.team === 'lion' ? [L10('ライオン', 'Lions'), L10('パンダ', 'Pandas')] : [L10('パンダ', 'Pandas'), L10('ライオン', 'Lions')]);
const T = {
  hint: { easy: L10('1首14秒。相手はゆっくりで、守りもゆるめです。20首から出題', '14 seconds per poem. Your opponent is slow and defends loosely. 20 poems.'), normal: L10('1首10秒。のんびり答えると、止められることがあります。50首から出題', '10 seconds per poem. Take it too easy and you may be stopped. 50 poems.'), hard: L10('札をしっかり覚えた人向けです。1首6.5秒で、相手は攻めも守りも強く、出だしが似た歌の札もまざります。100首から出題', 'For players who know the cards well. 6.5 seconds per poem. Your opponent is strong in attack and defense, and cards with similar openings are mixed in. 100 poems.'), oni: L10('すべての札を覚えた人への挑戦です。1首3.5秒。正解しても、1秒くらいで答えないと、なかなか勝てません。100首から出題', 'A challenge for players who know every card. 3.5 seconds per poem. Even correct answers rarely win unless you answer within about 1 second. 100 poems.') },
  len: { short: L10('前半・後半70秒ずつ。およそ5分', 'Two halves of 70 seconds. About 5 minutes'), normal: L10('前半・後半2分ずつ。およそ8分', 'Two halves of 2 minutes. About 8 minutes'), long: L10('前半・後半3分10秒ずつ。およそ12分', 'Two halves of 3 min 10 sec. About 12 minutes') },
  lead: { kami: L10('上の句に合う下の句を選びます。', 'Choose the lower verse that matches the upper verse.'), shimo: L10('下の句に合う上の句を選びます。', 'Choose the upper verse that matches the lower verse.') }, note: { kami: L10('右の札（上の句）を見て、左の札（下の句）を選びます。', 'Look at the card on the right (upper verse) and choose a card on the left (lower verse).'), shimo: L10('右の札（下の句）を見て、左の札（上の句）を選びます。', 'Look at the card on the right (lower verse) and choose a card on the left (upper verse).') }, tag: { kami: L10('上の句', 'Upper verse'), shimo: L10('下の句', 'Lower verse') },
};

/* ── 歌のデータ ── */
let SONGS = null; const ALL = C.ALL, songOf = n => SONGS[n - 1], plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
async function loadData() { const r = await fetch('js/hyakunin.json?20261212-01'); if (!r.ok) throw new Error(r.status); const d = await r.json(); SONGS = ALL.map(n => { const s = d[String(n)]; return { n, yomihuda: s.yomihuda, torihuda: s.torihuda, kimariji: s.kimariji || '', name: L10(plain(s.name), s.name_en || plain(s.name)), en: (EN && s.modern_en) || '' }; }); }
const lines = n => songOf(n).yomihuda.split('<br>'), kamiLines = n => lines(n).slice(0, 3), kanaKami = n => kamiLines(n).join('　'), kanaShimo = n => lines(n).slice(3).join('　'), longest = ls => Math.max(...ls.map(l => [...l].length));
function kamiHTML(n, red = opt.kmr === 'on') { let k = red ? [...songOf(n).kimariji].length : 0; return kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="sc-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }); }
const face = (p, n) => { const t = songOf(n).torihuda; if (window.FudaFace) window.FudaFace.render(p, t, { vcenter: true, big: true }); else p.innerHTML = t; };

/* 出題する歌：難易度ごとに 20・50・100首。「苦手札を優先」は 苦手札（半分まで）→ まだ出会っていない歌 → 出会った歌、「おまかせ」はまぜる */
const KA = () => window.KarutaAnalysis, weakNums = () => { const k = KA(); return k && k.weakList ? k.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; };
opt.met = Array.isArray(opt.met) ? [...new Set(opt.met.filter(n => ALL.includes(n)))] : []; if (!opt.sets || typeof opt.sets !== 'object' || Array.isArray(opt.sets)) opt.sets = {};
const newSet = (now = []) => C.pickSet(L().set, { weak: weakNums(), met: opt.met, now, first: opt.order === 'weak' }), okSet = a => Array.isArray(a) && a.length === L().set && new Set(a).size === a.length && a.every(n => ALL.includes(n));
const nums = () => { if (!okSet(opt.sets[opt.diff])) { opt.sets[opt.diff] = newSet(); save(); } return opt.sets[opt.diff]; };

/* ── 時計（タブを離れている間・確認を出している間は止まる） ── */
let pausedAt = null, pausedTotal = 0; const gnow = () => ((pausedAt ?? performance.now()) - pausedTotal) * SPEED, pause = () => { if (pausedAt == null) pausedAt = performance.now(); if (ac) ac.suspend(); }, resume = () => { if (pausedAt != null) pausedTotal += performance.now() - pausedAt; pausedAt = null; if (ac && opt.vol !== 'off') ac.resume(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else if (!quitOpen()) resume(); });

/* ── 音 ── */
const VOL = { off: 0, low: .2, mid: .48, high: .9 }; let ac = null, master = null, noiseBuf = null, files = null, amb = null;
function initAudio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ac = new AC(); master = ac.createGain(); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; lim.attack.value = .004; const out = ac.createGain(); out.gain.value = .7; master.connect(lim); lim.connect(out); out.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume(); master.gain.value = VOL[opt.vol];
  if (!files && opt.vol !== 'off') { files = {}; ['applause', 'big-applause', 'middle-applause', 'wadaiko', 'basketball-game-crowd', 'crowd-disappointment'].forEach(f => fetch(`sound/${f}.mp3?20261229-01`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => ac.decodeAudioData(a)).then(b => { files[f] = b; }).catch(() => { })); }
}
const soundOn = () => ac && opt.vol !== 'off' && !document.hidden;
function playFile(f, vol = .8) { if (!soundOn() || !files || !files[f]) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = files[f]; g.gain.value = vol; s.connect(g); g.connect(yomi.bed()); s.start(); }
function tone(freq, dur, { type = 'square', vol = .12, at = 0, to = null } = {}) { if (!soundOn()) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02); }
function noise(dur, { vol = .2, at = 0, freq = 1200, q = .8, to = null, attack = .005 } = {}) { if (!soundOn()) return; const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = q; if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + .02); }
const pea = (at, dur) => { [2350, 2480].forEach((f, i) => { for (let k = 0; k < dur / .035; k++) tone(f + (k % 2 ? 90 : 0), .034, { type: 'sine', vol: .11 - i * .03, at: at + k * .035 }); }); noise(dur, { vol: .06, freq: 2600, q: 3, at }); };
const SND = {
  select: () => tone(1320, .05, { vol: .08 }), tick: () => tone(1760, .03, { vol: .06 }), ok: () => { tone(988, .07, { vol: .09 }); tone(1319, .07, { vol: .09, at: .07 }); tone(1976, .14, { vol: .07, at: .14 }); }, ng: () => tone(160, .3, { vol: .12 }), flow: () => { [659, 880, 1175, 1568].forEach((f, i) => tone(f, .1, { type: 'triangle', vol: .13, at: i * .06 })); },
  kick: v => { tone(150, .1, { type: 'sine', vol: .5 * v, to: 60 }); noise(.05, { vol: .4 * v, freq: 900, q: .7 }); }, shot: v => { tone(125, .18, { type: 'sine', vol: .9 * v, to: 42 }); noise(.09, { vol: .9 * v, freq: 700, q: .5 }); noise(.5, { vol: .3 * v, freq: 700, to: 2600, q: .8, attack: .08, at: .04 }); }, touch: v => { tone(210, .04, { type: 'sine', vol: .16 * v, to: 120 }); }, head: () => { tone(260, .07, { type: 'sine', vol: .5, to: 130 }); noise(.04, { vol: .4, freq: 1200 }); },
  bounce: v => tone(120, .07, { type: 'sine', vol: .5 * v, to: 60 }), slide: v => noise(.45, { vol: .4 * v, freq: 1500, to: 500, q: .5, attack: .03 }), net: () => { noise(.5, { vol: .8, freq: 3200, to: 1300, q: .5, attack: .01 }); noise(.3, { vol: .3, freq: 5200, q: .8, at: .05 }); }, catch: () => { tone(110, .1, { type: 'sine', vol: .7, to: 60 }); noise(.08, { vol: .6, freq: 800, q: .6 }); }, punch: () => { tone(170, .1, { type: 'sine', vol: .8, to: 70 }); noise(.06, { vol: .7, freq: 1100, q: .6 }); }, post: () => { [523, 1290, 2110].forEach((f, i) => tone(f, .5 - i * .1, { type: 'sine', vol: .3 - i * .07 })); noise(.04, { vol: .7, freq: 2400 }); },
  whistle: () => { pea(0, .42); }, whistle2: () => { pea(0, .28); pea(.42, .28); pea(.84, .75); }, goal: () => { playFile('big-applause', 1); [523, 659, 784, 1047].forEach((f, i) => tone(f, i === 3 ? .5 : .13, { type: 'sawtooth', vol: .08, at: i * .12 })); }, cheer: v => playFile('middle-applause', .8 * v), hey: () => { [220, 277, 330].forEach(f => tone(f, .16, { type: 'sawtooth', vol: .045, to: f * 1.35 })); noise(.2, { vol: .22, freq: 900, q: .7, attack: .03 }); playFile('wadaiko', .5); }, sigh: () => playFile('crowd-disappointment', .55),
};
const buzz = p => { try { if (navigator.vibrate && opt.vol !== 'off') navigator.vibrate(p); } catch (e) { /* 振動がなくても遊べる */ } };
function ambStep(v) { if (!ac || !files || !files['basketball-game-crowd']) return; if (!amb) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = files['basketball-game-crowd']; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(yomi.bed()); s.start(); amb = g; } amb.gain.setTargetAtTime(v, ac.currentTime, .4); }   // 客席の声。攻めこむほど大きくなる
const quizAsk = askMode({ quiz: 'sc-quiz', body: 'sc-qbody', opt, heard: () => !!ac && opt.vol !== 'off', now: () => gnow(), layout: () => layout(), song: n => songOf(n), rev: () => REV(), slim: true });
const yomi = gameVoice({ ask: quizAsk, ctx: () => ac, out: () => master, on: () => soundOn() && opt.voice !== 'off' });
/* 上の句を読み終えたら、LOWER_WAIT 秒おいて下の句も読む（上の句を覚えていない人も遊べるように）。下の句の札が問題のときは読まない */
const LOWER_WAIT = 1;
function stepLower() { const a = asking; if (!a || a.heard == null || a.low || REV() || gnow() - a.heard < (KAMI_END[a.n - 1] / 100 + LOWER_WAIT) * 1000) return; a.low = true; if (soundOn() && opt.voice !== 'off' && quizAsk.mode !== 'band') yomi.read(a.n, true); }

/* ── 待つ（やめると CANCEL で止まる） ── */
let run = 0; const waits = new Set(), wait = ms => { const tok = run; return new Promise(res => waits.add({ t0: gnow(), ms, res, tok })).then(() => { if (tok !== run) throw CANCEL; }); };
function stepWaits() { const now = gnow(); for (const w of [...waits]) if (w.tok !== run || now - w.t0 >= w.ms) { waits.delete(w); w.res(); } }
const live = tok => { if (tok !== run) throw CANCEL; }, isCancel = e => e === CANCEL || typeof e === 'symbol';

/* ── 画面の大きさ ── 縦長：上に3D・下に出題。横長：右下に出題 */
let scene = null; const view = { full: null, quiz: null, cur: null };
function layout() {
  const sec = $('game-section'), W = sec.clientWidth || innerWidth, H = sec.clientHeight || innerHeight, top = $('sc-top').offsetHeight + 8, quiz = $('sc-quiz'), css = (k, v) => sec.style.setProperty(k, `${Math.round(v)}px`), side = W / H > 1.12 && W >= 520, low = H < 480, stack = side && H >= 620, GAP = side ? (H < 560 ? 4 : 8) : 3, HEAD = quizAsk.h + 26 + 20 + 21 + (low ? 8 : 14) + 26;
  quiz.classList.toggle('side', side); quiz.classList.add('row'); quiz.classList.toggle('low', side && !stack); sec.classList.toggle('low', low); let pw = W, ph, qh;
  if (stack) { pw = Math.min(620, Math.max(400, W * .42)); const inW = pw - 30 - 3 * GAP; qh = Math.min(inW / (quizAsk.card * .7 + 3 * 312 / 438), H - top - HEAD - 60, quizAsk.cap(240)); ph = qh + HEAD + 38; }
  else { if (side) pw = Math.min(520, Math.max(290, W * .5)); const inW = pw - (side ? 26 : 14) - 3 * GAP, inH = side ? H - top - 12 - 102 - quizAsk.h : Math.min(H * .3, 260); qh = Math.min(inW / (quizAsk.card * .7 + 3 * 312 / 438), inH, 260); ph = qh + (side ? 102 + quizAsk.h : HEAD + 12); }
  css('--pw', pw); css('--ph', ph); css('--qh', Math.floor(qh)); css('--cw', Math.floor(qh * 312 / 438)); css('--gap', GAP); if (window.FudaFace) window.FudaFace.fit($('sc-choices'));
  view.H = H + gv.ext(); view.full = { x: 0, y: top, w: W, h: H - top }; view.quiz = side ? { x: 0, y: top, w: W - pw - 14, h: H - top } : { x: 0, y: top, w: W, h: Math.max(90, H - top - ph) }; if (!view.cur) view.cur = { ...view.full }; placeView(); if (scene) scene.size(W, view.H);
}
const open = () => !$('sc-quiz').classList.contains('away'), area = () => (open() ? view.quiz : view.full);
function placeView() { const v = area(); if (v) [['--vx', v.x], ['--vy', v.y], ['--vw', v.w], ['--vh', v.h]].forEach(([k, x]) => $('game-section').style.setProperty(k, `${Math.round(x)}px`)); }
function panel(on) { $('sc-quiz').classList.toggle('away', !on); placeView(); }
function stepView() { const v = area(), c = view.cur; ['x', 'y', 'w', 'h'].forEach(k => { c[k] += (v[k] - c[k]) * .14; if (Math.abs(v[k] - c[k]) < .6) c[k] = v[k]; }); }
const gv = gameViewport({ relayout: () => relayout(), bg: '#3f8fd8', canvas: '#sc-canvas', panels: { '#sc-quiz': '#f6ecd8' }, fills: ['#sc-result', '#sc-mid'] });
const relayout = () => { gv.sync(); if (document.body.classList.contains('game-active')) layout(); };

/* ── 文字の演出 ── */
const text = (id, s) => { const el = $(id); if (el.dataset.t !== s) { el.dataset.t = s; el.innerHTML = s; } }, again = (el, cls = 'pop') => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
async function call(big, cls, ms, sub = '') {
  const el = $('sc-call'); el.className = cls; el.innerHTML = `<div class="big">${big}</div>${sub ? `<div class="sub">${sub}</div>` : ''}`; const b = el.firstChild, max = $('sc-view').clientWidth * .94; if (b.scrollWidth > max) b.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(b).fontSize) * max / b.scrollWidth)}px`;
  try { await wait(ms); } finally { if (el.firstChild === b) { el.className = ''; el.innerHTML = ''; } }
}
let popAt = 0; function pop(t, cls = '') { $('sc-pop').innerHTML = `<span class="${cls}">${t}</span>`; popAt = gnow() + 1500 * SPEED; }
const wipe = () => again($('sc-wipe'), 'on');

/* ── 出題パネル ── */
let asking = null, lastTick = 0;
const game = { live: false, half: 0, t: 0, clock: false, score: [0, 0], goals: [], answers: [], streak: 0, best: 0, m: null, deck: null, pk: null, limit: 10, flow: false };
function showQuestion(n) {
  const q = $('sc-question'); q.classList.toggle('shimo', REV());
  if (REV()) { let f = q.querySelector('.sc-qfuda'); if (!f) { f = document.createElement('div'); f.className = 'karuta_card sc-qfuda'; f.innerHTML = '<p></p>'; q.prepend(f); } $('sc-kami').innerHTML = ''; face(f.querySelector('p'), n); } else { $('sc-kami').innerHTML = kamiHTML(n).join('<br>'); q.style.setProperty('--n', longest(kamiLines(n))); }
  let t = q.querySelector('.tag'); if (!t) { t = document.createElement('span'); t.className = 'tag'; q.appendChild(t); } t.textContent = T.tag[opt.dir]; q.classList.remove('empty'); again(q);
}
function renderChoices(list) {
  const box = $('sc-choices'); box.innerHTML = '';
  list.forEach((n, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.n = n; b.innerHTML = '<p></p>'; b.setAttribute('aria-label', `${i + 1}：${REV() ? kanaKami(n) : kanaShimo(n)}`);
    if (REV()) { b.className = 'sc-choice sc-ckami'; b.style.setProperty('--n', longest(kamiLines(n))); b.querySelector('p').innerHTML = kamiHTML(n).join('<br>'); } else { b.className = 'sc-choice karuta_card'; face(b.querySelector('p'), n); }
    b.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); pick(n); }); b.addEventListener('click', () => pick(n)); box.appendChild(b);
  });
}
const headOf = n => (REV() ? kanaShimo(n) : kanaKami(n)).replace(/\s/g, '').slice(0, 1);
/* 「鬼」の「音のみ」「音なし」：決まり字が読まれる（流れてくる）までの時間。その間は時計を進めない */
const headStart = n => { if (!L().wait || opt.voice === 'on') return 0; const k = REV() ? 3 : Math.max(1, [...songOf(n).kimariji.replace(/\s/g, '')].length); return Math.min(6, k) * KAMI_END[n - 1] * 10 / 17; };
/* 1首出して、答えを待つ。返すもの：{ n, ok, time, g（速さ 0〜2） } */
function ask({ role, cls = '', msg = '', limit = L().limit }) {
  const n = game.deck.next(); game.limit = limit; lastTick = 0; const q = $('sc-quiz'); q.classList.remove('atk', 'def', 'chance'); if (cls) q.classList.add(...cls.split(' ')); text('sc-role', role); $('sc-msg').innerHTML = msg;
  $('sc-bar').innerHTML = C.SPEEDS.map((z, i) => `<i style="--w:${((z.to - (i ? C.SPEEDS[i - 1].to : 0)) * 100).toFixed(2)}%">${z.label}</i>`).join('') + '<b></b>'; $('sc-bar').classList.remove('stop'); showQuestion(n); renderChoices(C.choicesFor(n, nums(), L().near, headOf)); panel(true); if (window.FudaFace) window.FudaFace.fit($('sc-choices'));
  return new Promise((res, rej) => { const a = asking = { n, t0: gnow() + headStart(n), res, rej, tok: run }; yomi.read(n, REV(), () => game.deck.peek()).then(() => { a.heard = gnow(); }); });
}
function pick(n) { if (asking && game.live && pausedAt == null && !quitOpen()) settle(n); }
function settle(n) {
  if (!asking) return; const a = asking, time = C.clamp((gnow() - a.t0) / 1000, 0, game.limit), ok = n === a.n, g = ok ? C.speedOf(time, game.limit) : 2; asking = null; yomi.stop(); game.answers.push({ n: a.n, ok, time, late: n == null, g }); game.last = time;
  $('sc-choices').querySelectorAll('.sc-choice').forEach(b => { const v = Number(b.dataset.n); b.disabled = true; if (v === a.n && ok) { b.classList.add('ok'); b.insertAdjacentHTML('beforeend', L10('<span class="sc-stamp">正解</span>', '<span class="sc-stamp">Correct</span>')); } else b.classList.add(v === a.n ? 'answer' : v === n ? 'ng' : 'dim'); }); $('sc-bar').classList.add('stop');
  if (ok) { game.streak++; game.best = Math.max(game.best, game.streak); SND.ok(); if (game.streak === C.FLOW || game.streak === 5 || game.streak === 7) SND.flow(); buzz(g === 0 ? [30, 20, 50] : 30); $('sc-msg').innerHTML = L10(`<b class="ok">正解！</b>　${C.SPEEDS[g].name}　${time.toFixed(1)}秒`, `<b class="ok">Correct!</b>　${C.SPEEDS[g].name}　${time.toFixed(1)}s`); }
  else { game.streak = 0; game.deck.again(a.n); SND.ng(); buzz([30, 30, 30]); $('sc-msg').innerHTML = `<b class="ng">${n == null ? L10('時間切れ', 'Time’s up') : L10('まちがい', 'Wrong')}</b>　${L10(`緑のふちの札が正解`, `The green-framed card is the answer`)}`; }
  text('sc-combo', game.streak >= 2 ? `${game.streak}${L10(`連続正解`, ` in a row`)}${game.streak >= C.FLOW ? L10('　流れが来た！', '　You have the momentum!') : ''}` : ''); $('sc-combo').classList.toggle('hot', game.streak >= C.FLOW); if (game.streak >= 2) again($('sc-combo')); a.res({ n: a.n, ok, time, g });
}
function stepTimer() {
  stepLower(); const lim = game.limit, t = asking ? Math.max(0, (gnow() - asking.t0) / 1000) : game.last || 0, left = Math.max(0, lim - t), bar = $('sc-bar'), el = $('sc-timer'); text('sc-timer', L10(`${left.toFixed(1)}秒`, `${left.toFixed(1)}s`)); el.className = `${left < Math.min(3, lim * .35) ? 's1' : ''}${asking ? '' : ' stop'}`; bar.style.setProperty('--p', Math.min(1, t / lim)); C.SPEEDS.forEach((z, i) => { if (bar.children[i]) bar.children[i].classList.toggle('past', t / lim > z.to); });
  if (!asking) return; const s = Math.ceil(left); if (s <= 3 && s > 0 && s !== lastTick) SND.tick(); lastTick = s; if (left <= 0) settle(null);
}

/* ── 上の表示 ── */
const halfSec = () => C.LENGTHS[opt.len].half, headText = () => (game.pk ? L10('PK戦', 'Penalties') : `${game.half ? L10('後半', '2nd half ') : L10('前半', '1st half ')}${game.t > halfSec() ? L10(`${game.half ? 90 : 45}＋${C.extra(game.t, halfSec())}分`, `${game.half ? 90 : 45}+${C.extra(game.t, halfSec())}′`) : L10(`${C.minute(game.half, game.t, halfSec())}分`, `${C.minute(game.half, game.t, halfSec())}′`)}`);
function hud() {
  text('sc-n0', NAMES()[0]); text('sc-n1', NAMES()[1]); text('sc-s0', String(game.score[0])); text('sc-s1', String(game.score[1])); text('sc-time', headText()); const m = game.m, F = $('sc-field'); F.classList.toggle('hidden', !!game.pk || !m); if (m && !game.pk) { const z = m.mine ? m.zone : 3 - m.zone; F.className = m.mine ? 'mine' : 'foe'; [...F.children].forEach((e, i) => e.classList.toggle('on', i === z)); }
  const b = `${game.score.join()}${headText()}`; if (scene && game.boardKey !== b) { game.boardKey = b; scene.board({ names: NAMES(), score: game.score, head: headText() }); }
}
function pkHud() { const el = $('sc-pk'); el.classList.toggle('hidden', !game.pk); if (!game.pk) return; const n = Math.max(C.PK_N, game.pk[0].length, game.pk[1].length); el.innerHTML = [0, 1].map(i => `<p><span>${NAMES()[i]}</span>${Array.from({ length: n }, (_, k) => { const v = game.pk[i][k]; return `<b class="${v == null ? '' : v ? 'o' : 'x'}">${v == null ? L10('・', ', ') : v ? '○' : '×'}</b>`; }).join('')}</p>`).join(''); }

/* ── 試合 ── */
let skipNow = null; async function skippable(p) {   // 画面をさわると、演出を先へ進める
  const tok = run; let skipped = false; const s = new Promise(res => { skipNow = () => { skipped = true; res(); }; }); setTimeout(() => { if (skipNow && tok === run) $('sc-skip').classList.remove('hidden'); }, 1500 / SPEED);
  try { await Promise.race([p.catch(e => { if (!isCancel(e)) console.error(e); }), s]); } finally { skipNow = null; $('sc-skip').classList.add('hidden'); } live(tok); if (skipped) { scene.reset(); $('sc-call').innerHTML = ''; $('sc-call').className = ''; } return !skipped;
}
const stage = p => { const tok = run; return p.then(v => { live(tok); return v; }, e => { if (isCancel(e)) throw CANCEL; throw e; }); };
async function mid(html, btn, sec) { const el = $('sc-mid'), tok = run; $('sc-mid-body').innerHTML = html; $('sc-mid-go').textContent = btn; el.classList.remove('hidden'); $('sc-mid-go').focus({ preventScroll: true }); try { const p = new Promise(res => { skipMid = res; }); await (sec ? Promise.race([p, wait(sec * 1000)]) : p); live(tok); } finally { skipMid = null; if (tok === run) el.classList.add('hidden'); } } let skipMid = null;
const brief = () => mid(L10(`<h2>ルール説明</h2><ol class="sc-brief"><li><b>攻めるとき</b>正解すると、ドリブルやパスで前へ進みます。まちがえると、ボールをうばわれます。</li><li><b>ゴール前の1首</b>正解すると、シュート！ 速く答えるほど強く、決まりやすくなります。</li><li><b>守るとき</b>正解すると、ボールをうばいます。速く答えると、そのまま逆襲です。</li><li><b>続けて正解</b>3首続くと流れが来て、プレーが成功しやすくなります。</li></ol><p class="sc-brief-now">${NAMES()[0]}（あなた）対 ${NAMES()[1]}　<span>${L().name}・前半と後半</span></p>`, `<h2>How It Works</h2><ol class="sc-brief"><li><b>On attack</b>A correct answer moves you forward with a dribble or a pass. A wrong one loses the ball.</li><li><b>In front of the goal</b>A correct answer is a shot! The faster you answer, the harder and better it is.</li><li><b>On defense</b>A correct answer wins the ball. Answer fast and you counterattack at once.</li><li><b>Several in a row</b>Get 3 in a row for momentum, and your plays succeed more often.</li></ol><p class="sc-brief-now">${NAMES()[0]} (you) vs. ${NAMES()[1]}　<span>${L().name}, two halves</span></p>`), L10('キックオフ', 'Kick off'));

async function playMatch() {
  const tok = ++run; stepWaits(); if (asking) asking = null; yomi.stop(); scene.reset(); scene.mvp = null; Object.assign(game, { live: true, half: 0, t: 0, clock: false, score: [0, 0], goals: [], answers: [], streak: 0, best: 0, m: null, pk: null, last: 0, boardKey: '', flow: false, won: null }); game.deck = C.makeDeck(nums(), opt.order === 'weak' ? weakNums() : []);
  ['sc-call', 'sc-pop', 'sc-choices', 'sc-msg', 'sc-combo'].forEach(i => { $(i).innerHTML = ''; delete $(i).dataset.t; }); $('sc-call').className = ''; $('sc-result').classList.add('hidden'); $('sc-question').classList.add('empty'); panel(false); pkHud(); hud(); yomi.load(game.deck.peek());
  try {
    const intro = scene.intro(); intro.catch(() => { }); await brief(); live(tok); playFile('big-applause', .6); call(L10(`${NAMES()[0]} 対 ${NAMES()[1]}`, `${NAMES()[0]} vs. ${NAMES()[1]}`), 'intro', 1900, L10('百人一首 かるたサッカー', 'Hyakunin Isshu Karuta Soccer')).catch(() => { }); await skippable(scene.intro());
    for (game.half = 0; game.half < 2; game.half++) { await playHalf(); if (!game.half) { panel(false); game.m = null; await stage(scene.half()); const A = game.answers, ok = A.filter(a => a.ok).length; await mid(`<h2>${L10(`前半終了`, `Half Time`)}</h2><p class="sc-mid-score">${NAMES()[0]} <b>${game.score[0]} − ${game.score[1]}</b> ${NAMES()[1]}</p><p>${L10(`正解`, `Correct:`)} ${ok}／${A.length}${L10(`首　最大`, `. Best streak:`)} ${game.best}${L10('連続', '')}</p><p>${game.score[0] > game.score[1] ? L10('リードして後半へ。このまま押し切ろう。', 'You’re ahead. Keep it going in the second half.') : game.score[0] < game.score[1] ? L10('ここから逆転をねらおう。', 'Time to turn it around.') : L10('同点。後半で決着をつけよう。', 'All square. Settle it in the second half.')}</p>`, L10('後半を始める', 'Start the second half'), 12); } }
    game.half = 1; panel(false); game.m = null; await stage(scene.half()); let win = C.outcome(game.score); if (win === 'draw') win = (await shootout()) === 0 ? 'win' : 'lose'; await ending(win);
  } catch (e) { if (!isCancel(e)) throw e; }
}
const chanceOf = m => m.zone === 3 || !!m.set, SETN = { corner: L10('コーナーキック', 'Corner kick'), fk: L10('フリーキック', 'Free kick'), pk: 'PK' };
async function playHalf() {
  game.t = 0; game.clock = false; const T0 = game.half ? 1 : 0; game.m = { mine: T0 === 0, zone: 1, set: null }; call(game.half ? L10('後半', '2nd half') : L10('キックオフ', 'Kick off'), 'intro', 1500).catch(() => { }); await stage(scene.kickoff(T0)); let first = true;
  while (game.t < halfSec() || chanceOf(game.m)) {
    const m = game.m, ch = chanceOf(m), side = m.mine ? 'atk' : 'def', setN = SETN[m.set]; game.clock = true; if (ch) { call(m.mine ? (setN || L10('シュートチャンス！', 'Chance to score!')) : L10('ピンチ！', 'Danger!'), m.mine ? 'intro' : 'bad', 1100, m.mine ? L10('正解して、ゴールをねらえ', 'Answer correctly and go for goal') : `${L10(`相手の`, `Stop their `)}${setN || L10('シュート', 'shot')}${L10('を止めろ', '')}`).catch(() => { }); if (!m.set) scene.chance(true); playFile('wadaiko', .8); } scene.S.mood = [.15, .15]; scene.S.mood[scene.S.kinds[m.mine ? 0 : 1]] = ch ? .55 : .3; scene.live(true);
    const p = ask({ role: ch ? (m.mine ? L10('シュートの1首', 'Shot question') : L10('守りの1首', 'Defense question')) : m.mine ? L10('攻撃', 'Attack') : L10('守備', 'Defense'), cls: ch ? `${side} chance` : side, limit: ch ? L().shotLimit : L().limit, msg: first ? (m.mine ? L10('正解すると、前へ進む', 'Answer correctly to move forward') : L10('正解すると、ボールをうばえる', 'Answer correctly to win the ball')) : '' }); first = false; const a = await stage(p);
    const r = C.resolve(L(), m, a.ok, a.g, game.streak); if (ch) { const pl = scene.play(r, m, a.g); pl.catch(() => { }); setTimeout(() => { if (!asking) panel(false); }, 520 / SPEED); await stage(pl); } else await stage(scene.play(r, m, a.g));
    game.clock = false; game.m = r.next; if (r.goal != null) await scored(r.goal);
  }
}
async function scored(T) {
  const p = scene.S.scorer, as = scene.S.assist, mn = headText(); game.score[T]++; panel(false); const g = { T, num: p ? p.num : 9, as: as && p && as !== p ? as.num : null, at: mn }; game.goals.push(g); if (p) { p.goals = (p.goals || 0) + 1; } hud();
  buzz(T === 0 ? [80, 40, 80, 40, 200] : 60); const n3 = game.goals.filter(x => x.T === T && x.num === g.num).length, k = game.m; game.m = null; call('GOAL!!', T === scene.S.kinds.indexOf(0) ? 'goal panda' : 'goal lion', 2300, `${mn}　${NAMES()[T]} ${g.num}${L10('番', '')}${n3 >= 3 ? L10('　ハットトリック！', '　Hat trick!') : n3 === 2 ? L10('　2点目！', '　Second goal!') : ''}`).catch(() => { }); if (T === 1) setTimeout(() => SND.sigh(), 400);
  if (await skippable(scene.celebrate(T)) && !REDUCED) { $('sc-replay').classList.remove('hidden'); try { await skippable(scene.replay(T)); } finally { $('sc-replay').classList.add('hidden'); } } scene.reset(); game.m = k; if (game.t >= halfSec()) return; await stage(scene.kickoff(1 - T));
}
/* PK 戦：自分がけるときは正解でシュート、相手がけるときは正解で止める */
async function shootout() {
  game.pk = [[], []]; game.half = 1; pkHud(); hud(); await call(L10('PK戦', 'Penalties'), 'intro', 2000, L10('3人ずつ。同点なら、1人ずつ続ける', '3 kicks each, then one at a time if level')); let win = null;
  while (win == null) for (let t = 0; t < 2 && win == null; t++) {
    scene.setup(t, 'pk'); { const l = scene.side(t), k = 10 - game.pk[t].length % 10, a = l[9], b = l[k]; if (b !== a) { const q = a.pos.clone(); a.pos.copy(b.pos); b.pos.copy(q); [a, b].forEach(p => { p.at.copy(p.pos); p.tgt.copy(p.pos); }); scene.S.taker = b; } } scene.S.last = scene.S.taker; call(t ? L10('止めろ！', 'Stop it!') : L10('決めろ！', 'Score it!'), t ? 'bad' : 'intro', 1100, L10(`${game.pk[t].length + 1}人目　${NAMES()[t]} ${scene.S.taker.num}番`, `Kick ${game.pk[t].length + 1}　${NAMES()[t]} No. ${scene.S.taker.num}`)).catch(() => { }); await wait(500);
    const a = await stage(ask({ role: t ? L10('守りの1首', 'Defense question') : L10('PKの1首', 'Penalty question'), cls: `${t ? 'def' : 'atk'} chance`, limit: L().shotLimit, msg: t ? L10('正解すると、止められる', 'Answer correctly to save it') : L10('正解すると、シュート', 'Answer correctly to shoot') })), end = t ? C.pkFoe(L(), a.ok, a.g) : C.pkMine(L(), a.ok, a.g, game.streak); setTimeout(() => { if (!asking) panel(false); }, 520 / SPEED); await stage(scene.penalty(t, end, a.g));
    game.pk[t].push(end === 'goal'); pkHud(); pop(end === 'goal' ? L10(`${NAMES()[t]} 成功！`, `${NAMES()[t]} score!`) : L10(`${NAMES()[t]} 失敗`, `${NAMES()[t]} miss`), (end === 'goal') === (t === 0) ? 'gold' : 'bad'); await wait(700); win = C.pkState(game.pk[0], game.pk[1]);
  }
  game.won = win; return win;
}
async function ending(win) {
  const w = win === 'win' ? 0 : 1, best = [...scene.side(w)].sort((a, b) => (game.goals.filter(g => g.T === w && g.num === b.num).length) - (game.goals.filter(g => g.T === w && g.num === a.num).length))[0]; scene.mvp = game.goals.some(g => g.T === w) ? best : null; game.clock = false; record(win); $('sc-pk').classList.add('hidden');
  await skippable(scene.finale(w, k => { if (k === 'win') call(L10(`${NAMES()[w]}の勝利！`, `${NAMES()[w]} win!`), w === scene.S.kinds.indexOf(0) ? 'goal panda' : 'goal lion', 3600, `${game.score[0]} − ${game.score[1]}${game.pk ? `${L10('（', ' (')}PK ${game.pk.map(x => x.filter(Boolean).length).join(' − ')}${L10('）', ')')}` : ''}`).catch(() => { }); else pop(L10('ありがとうございました！', 'Thank you for the game!'), 'big2'); })); game.live = false; showResult(win);
}
function record(win) {
  game.answers.forEach(a => { if (!opt.met.includes(a.n)) opt.met.push(a.n); }); save(); const ka = KA(); if (ka && ka.record && game.answers.length) ka.record({ took: game.answers.filter(a => a.ok).map(a => a.n), lost: game.answers.filter(a => !a.ok).map(a => a.n) });   // 苦手札：ほかのゲームと共通
  const rec = readJSON(REC_KEY, {}), b = rec[opt.diff] && typeof rec[opt.diff] === 'object' ? rec[opt.diff] : { play: 0, win: 0, goals: 0, streak: 0 }; b.play = (b.play || 0) + 1; if (win === 'win') b.win = (b.win || 0) + 1; game.bestGoals = game.score[0] > (b.goals || 0); b.goals = Math.max(b.goals || 0, game.score[0]); b.streak = Math.max(b.streak || 0, game.best); rec[opt.diff] = b; saveJSON(REC_KEY, rec);
}
const recText = () => { const b = readJSON(REC_KEY, {})[opt.diff], w = L().name; return b && b.play ? L10(`${w}：<b>${b.win || 0}</b>勝／${b.play}試合　最多<b>${b.goals || 0}</b>得点　最大<b>${b.streak || 0}</b>連続正解`, `${w}: <b>${b.win || 0}</b> won of ${b.play}　Most goals <b>${b.goals || 0}</b>　Longest streak <b>${b.streak || 0}</b>`) : L10(`${w}：まだ記録がありません`, `${w}: No record yet`); };
const songItem = n => `<li><a href="${n}${L10('', '_en')}.html" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${n}${L10('：', '. ')}${songOf(n).name}</small><span class="uta" lang="ja">${kamiHTML(n, true).join('　')}　${kanaShimo(n)}</span>${songOf(n).en ? `<span class="en">${songOf(n).en}</span>` : ''}</span></a></li>`;
function showResult(win) {
  const A = game.answers, ok = A.filter(a => a.ok), miss = [...new Set(A.filter(a => !a.ok).map(a => a.n))], avg = A.reduce((s, a) => s + a.time, 0) / Math.max(1, A.length); panel(false); $('sc-result-title').textContent = L10('試合終了', 'Full Time');
  $('sc-result-body').innerHTML = `<p class="sc-outcome ${win === 'win' ? 'win' : ''}">${win === 'win' ? L10('勝利！', 'You win!') : L10('惜敗…', 'So close…')}<small>${NAMES()[0]} ${game.score[0]} − ${game.score[1]} ${NAMES()[1]}${game.pk ? L10(`<br>PK戦 ${game.pk.map(x => x.filter(Boolean).length).join(' − ')}`, `<br>Penalties ${game.pk.map(x => x.filter(Boolean).length).join(' − ')}`) : ''}</small></p>
    <h3 class="sc-sub">${L10(`得点者`, `Goal Scorers`)}</h3>${game.goals.length ? `<ul class="sc-goals">${game.goals.map(g => `<li class="${g.T ? 'foe' : 'me'}"><span>${g.at}</span><b>${NAMES()[g.T]} ${g.num}${L10('番', '')}</b>${g.as ? L10(`<small>アシスト ${g.as}番</small>`, `<small>Assist: No. ${g.as}</small>`) : ''}</li>`).join('')}</ul>` : L10('<p class="sc-rec">得点はありませんでした。</p>', '<p class="sc-rec">There were no goals.</p>')}
    <div class="sc-stats">${[[L10('正解数', 'Correct'), L10(`${ok.length}／${A.length}首`, `${ok.length}/${A.length}`)], [L10('正答率', 'Accuracy'), `${Math.round(ok.length / Math.max(1, A.length) * 100)}%`], [L10('平均回答時間', 'Average time'), L10(`${avg.toFixed(1)}秒`, `${avg.toFixed(1)}s`)], [L10('最大連続正解', 'Longest streak'), L10(`${game.best}首`, `${game.best}`)], [L10('最高のプレー', 'Perfect plays'), L10(`${ok.filter(a => a.g === 0).length}回`, `${ok.filter(a => a.g === 0).length}`)], [L10('難易度', 'Difficulty'), L().name]].map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`).join('')}</div>
    <p class="sc-rec">${game.bestGoals ? L10('最多得点を更新しました。<br>', 'New record for most goals!<br>') : ''}${recText()}</p><h3 class="sc-sub">${miss.length ? L10(`まちがえた歌・時間切れの歌（${miss.length}首）`, `Poems you missed or ran out of time on (${miss.length})`) : L10('まちがえた歌はありません', 'You didn’t miss any poems')}</h3>${miss.length ? `<ul class="sc-missed">${miss.map(songItem).join('')}</ul>` : ''}`;
  const ka = KA(), box = document.createElement('div'); $('sc-result-body').appendChild(box); if (ka && ka.weakBox) ka.weakBox(box, { lang: L10('ja', 'en'), cards: (ns, el) => { el.innerHTML = `<ul class="sc-missed">${ns.map(songItem).join('')}</ul>`; } });
  $('sc-result').classList.remove('hidden'); $('sc-result-body').scrollTop = 0; $('sc-again').focus({ preventScroll: true });
}

/* ── 毎フレーム ── */
let looping = false, lastReal = 0;
function frame(now) {
  if (!looping) return; requestAnimationFrame(frame); const real = now - (lastReal || now); lastReal = now; if (document.hidden || pausedAt != null) return; stepWaits();
  if (game.live) { if (game.clock) game.t += Math.min(100, real) / 1000 * SPEED; if (asking || game.answers.length) stepTimer(); hud(); } if (popAt && gnow() > popAt) { popAt = 0; $('sc-pop').innerHTML = ''; }
  stepView(); scene.S.view = view.cur; scene.S.wide = view.quiz.w / view.quiz.h > 1.28; const m = scene.S.cheer; ambStep(.16 + Math.max(m[0], m[1]) * .5); const n = Math.max(1, Math.round(SPEED)); for (let i = 1; i < n; i++) scene.draw(Math.min(50, real), false); scene.draw(Math.min(200, real));
}

/* ── スタート画面・開始・終了 ── */
function showStart() {
  document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.querySelectorAll('.mode-btn').forEach(b => { const on = opt[row.dataset.opt] === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); })); $('sc-diff-hint').textContent = T.hint[opt.diff]; $('sc-len-hint').textContent = T.len[opt.len]; $('sc-lead').innerHTML = L10(`正解でつなぐ。正解で決める。<br>${T.lead[opt.dir]}<br class="br-sp">速く答えるほど、いいプレーが出ます。`, `Answer to pass. Answer to score.<br>${T.lead[opt.dir]}<br class="br-sp"> The faster you answer, the better the play.`); $('sc-record').innerHTML = recText();
  if (!SONGS) return; const N = nums(), w = weakNums().filter(n => N.includes(n)).length; $('sc-study-btn').textContent = L10(`先に${N.length}首を見て覚える`, `Study the ${N.length} poems first`); $('sc-setnow').innerHTML = w ? L10(`出題する${N.length}首に、<b>苦手札が${w}首</b>入っています`, `The ${N.length} poems include <b>${w} weak card${w > 1 ? 's' : ''}</b>`) : L10(`出題する${N.length}首に、苦手札は入っていません`, `The ${N.length} poems include no weak cards`);
}
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => { const b = e.target.closest('.mode-btn'); if (!b) return; opt[row.dataset.opt] = b.dataset.v; quizAsk.pick(row.dataset.opt); if (row.dataset.opt === 'order') opt.sets = {}; save(); showStart(); initAudio(); SND.select(); }));
function startGame() {
  if (!SONGS) return; initAudio(); $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); document.body.classList.add('game-active'); window.scrollTo(0, 0); gv.sync(); showSound(); $('sc-load').textContent = ''; $('game-section').classList.toggle('panda-me', opt.team !== 'lion'); $('game-section').classList.toggle('lion-me', opt.team === 'lion');
  if (!scene) { try { scene = createScene($('sc-canvas'), { reduced: REDUCED, sound: (k, v = 1) => SND[k] && SND[k](v), say: pop, onCut: wipe, cards: C.shuffle(ALL).slice(0, 16).map(songOf) }); } catch (e) { console.error(e); quit(); $('sc-load').textContent = L10('この端末では3Dの画面を表示できません。', 'This device cannot show the 3D screen.'); return; } }
  scene.kinds(opt.team === 'lion' ? [1, 0] : [0, 1]); view.cur = null; layout(); lastReal = 0; playMatch(); if (!looping) { looping = true; requestAnimationFrame(frame); }
}
function quit() { closeQuit(); run++; stepWaits(); asking = null; yomi.stop(); ambStep(0); looping = false; if (scene) scene.reset(); game.live = false; game.pk = null; pausedAt = null; skipNow = null; if (ac && opt.vol !== 'off') ac.resume(); document.body.classList.remove('game-active'); $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); ['sc-result', 'sc-mid', 'sc-skip', 'sc-replay', 'sc-pk'].forEach(i => $(i).classList.add('hidden')); window.scrollTo(0, 0); showStart(); }
$('sc-start').addEventListener('click', startGame); $('sc-back').addEventListener('click', quit); $('sc-again').addEventListener('click', () => { playMatch(); }); $('sc-mid-go').addEventListener('click', () => { if (skipMid && pausedAt == null) { SND.select(); skipMid(); } });
$('sc-canvas').addEventListener('pointerdown', () => { if (skipNow && pausedAt == null && !$('sc-skip').classList.contains('hidden')) skipNow(); });
wireQuit($('sc-quit'), { text: () => L10('試合をやめますか？', 'Quit the match?'), now: () => !$('sc-result').classList.contains('hidden'), onQuit: quit, pause, resume });
let lastVol = opt.vol !== 'off' ? opt.vol : 'mid'; function showSound() { const on = opt.vol !== 'off'; $('sc-sound').textContent = on ? L10('音あり', 'Sound on') : L10('音なし', 'Sound off'); $('sc-sound').setAttribute('aria-pressed', String(on)); }
$('sc-sound').addEventListener('click', () => { if (opt.vol !== 'off') { lastVol = opt.vol; opt.vol = 'off'; yomi.stop(); quizAsk.muted(); } else opt.vol = lastVol; save(); initAudio(); showSound(); SND.select(); });
document.addEventListener('keydown', e => { if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return; if (skipNow && (e.key === 'Enter' || e.key === ' ') && e.target === document.body && pausedAt == null) { e.preventDefault(); skipNow(); return; } if (!asking) return; const i = '123'.indexOf(e.key), b = i >= 0 && $('sc-choices').children[i]; if (b) { e.preventDefault(); pick(Number(b.dataset.n)); } });
window.addEventListener('resize', relayout); if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
$('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#sc-result-body, .sc-mid-in')) e.preventDefault(); }, { passive: false });

/* ── 先に見て覚える ── */
function renderStudy() {
  const list = $('sc-study-list'), ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(L10('ja', 'en')).note : null; list.textContent = ''; const N = nums(), nw = N.filter(n => weak.has(n)).length; $('sc-study-title').textContent = L10(`出題される${N.length}首を見て覚えよう`, `Study the ${N.length} poems that will come up`); $('sc-swap').textContent = L10(`別の${N.length}首に入れ替える`, `Switch to ${N.length} different poems`); $('sc-swap').hidden = N.length >= 100;
  if (nw) list.insertAdjacentHTML('beforeend', L10(`<p class="sc-weak-in">このうち${nw}首が、あなたの苦手札です（オレンジの枠）。</p>`, `<p class="sc-weak-in">${nw} of these ${nw > 1 ? 'are your weak cards' : 'is your weak card'} (orange frame).</p>`));
  [...N].sort((a, b) => (weak.has(b) ? 1 : 0) - (weak.has(a) ? 1 : 0) || a - b).forEach(n => {
    const card = document.createElement('div'), pair = document.createElement('div'), w = weak.get(n), q = document.createElement('div'), a = document.createElement('div'), p = document.createElement('p'); card.className = 'sc-study-card'; pair.className = 'sc-study-pair'; pair.setAttribute('aria-hidden', 'true'); if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', L10(`<p class="sc-weak-tag"><b>苦手札</b>${note ? note(w.ok, w.recent) : ''}</p>`, `<p class="sc-weak-tag"><b>Weak card</b>${note ? note(w.ok, w.recent) : ''}</p>`)); }
    q.className = 'sc-sfuda sc-skami'; q.style.setProperty('--n', longest(kamiLines(n))); q.innerHTML = `<p>${kamiHTML(n, true).join('<br>')}</p>`; a.className = 'karuta_card sc-sfuda'; a.appendChild(p); face(p, n); if (REV()) pair.append(q, a); else pair.append(a, q); card.appendChild(pair); card.insertAdjacentHTML('beforeend', L10(`<p class="sc-study-uta" lang="ja"><span>${kanaKami(n)}</span>　<span>${kanaShimo(n)}</span></p><p class="sc-study-poet"><a href="${n}${L10('', '_en')}.html" target="_blank" rel="noopener">${n}番　${songOf(n).name}</a></p>`, `<p class="sc-study-uta" lang="ja"><span>${kanaKami(n)}</span>　<span>${kanaShimo(n)}</span></p>${songOf(n).en ? `<p class="sc-study-en">${songOf(n).en}</p>` : ''}<p class="sc-study-poet"><a href="${n}${L10('', '_en')}.html" target="_blank" rel="noopener">${n}. ${songOf(n).name}</a></p>`)); list.appendChild(card);
  }); if (window.FudaFace) window.FudaFace.fit(list);
}
$('sc-study-btn').addEventListener('click', () => { if (!SONGS) return; initAudio(); SND.select(); $('sc-study-note').textContent = T.note[opt.dir]; $('sc-swap-msg').textContent = ''; document.documentElement.style.overflow = 'hidden'; $('sc-study').showModal(); renderStudy(); $('sc-study-body').scrollTop = 0; });
$('sc-swap').addEventListener('click', () => { opt.sets[opt.diff] = newSet(nums()); save(); renderStudy(); SND.select(); $('sc-swap-msg').textContent = L10('入れ替えました。', 'Poems switched.'); });
$('sc-study-close').addEventListener('click', () => $('sc-study').close()); $('sc-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; showStart(); }); $('sc-study').addEventListener('click', e => { if (e.target === $('sc-study')) $('sc-study').close(); }); $('sc-study-start').addEventListener('click', () => { $('sc-study').close(); startGame(); });

showStart(); gv.sync();
loadData().then(() => { $('sc-start').disabled = $('sc-study-btn').disabled = false; showStart(); }).catch(e => { console.error(e); $('sc-load').textContent = L10('歌のデータを読み込めませんでした。ページを読み込み直してください。', 'Could not load the poem data. Please reload the page.'); });
if (DEBUG) window.SC = { C, opt, game, view, get scene() { return scene; }, get asking() { return asking; }, start: startGame, pause, resume, shootout, get mid() { return !!skipMid; }, go() { if (skipMid) skipMid(); }, skip() { if (skipNow) skipNow(); }, answer(ok = true) { if (!asking) return false; const n = asking.n; pick(ok ? n : Number([...$('sc-choices').children].map(b => b.dataset.n).find(v => Number(v) !== n))); return true; } };
