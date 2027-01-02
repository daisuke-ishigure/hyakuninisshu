/* 百人一首 かるた駅伝（karuta-ekiden.html）の画面・音・出題・レースの流れ。往路5区間・復路5区間の10区間、1区間に3首で30首。
   ほかのファイル：ルールとレースの計算・区間のテーマ js/karuta-ekiden-core.js、3D js/karuta-ekiden-scene.js、景色 js/karuta-ekiden-land.js、オンライン対戦の通信 js/karuta-ekiden-net.js、選手 js/karuta-ekiden-figure.js、地図 js/karuta-ekiden-map.js、吹き出しの台詞 js/karuta-ekiden-lines.js。歌は js/hyakunin.json。
   出題パネル・設定・先に見て覚える・苦手札は、ほかの3Dゲーム（かるた海上綱引きなど）と同じ作り（それらのファイルは使わない・変えない）。
   流れ：startGame → playRace（地図 → スタート）。レースは frame() が core の step で進め、次の歌に入ったら ask、答えたら settle。
   中継所でたすきをわたすと、レースを止めて、走り終えたランナーの介抱（care）を見せてから、地図（middle）を出し、そのうしろで次の区間の景色に入れかえる。最後の区間の終わりが goal → 結果。
   苦手札の記録は、ほかのゲームと共通の js/karuta-analysis.js（record・weakList）だけを使う。
   ?debug で window.EK（テスト用）、?debug&fast=4 で時間を4倍速にできる。 */
import * as C from './karuta-ekiden-core.js?20270101-22';
import { createScene, kindOf } from './karuta-ekiden-scene.js?20270102-03';
import { line, talk } from './karuta-ekiden-lines.js?20270102-03';
import { ekidenMap, legLine } from './karuta-ekiden-map.js?20270101-22';
import { wireQuit, closeQuit, quitOpen } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';
import { askMode } from './quiz-ask.js?20261226-01';
import { gameVoice } from './game-voice.js?20261226-01';
import { KAMI_END } from './karuta-tennis-kana.js?20261230-37';
const { EN, L10 } = C;   // L10(日本語, 英語)

const $ = id => document.getElementById(id), params = new URLSearchParams(location.search), DEBUG = params.has('debug'), SPEED = DEBUG ? Math.max(.1, Number(params.get('fast')) || 1) : 1;
const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches), CANCEL = Symbol('cancel');

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'karuta-ekiden-opt', REC_KEY = 'karuta-ekiden-record';
const DEF = { team: 'panda', course: 'out', diff: 'easy', order: 'weak', dir: 'kami', kmr: 'off', voice: 'on', vol: 'mid' }, VALUES = { team: ['panda', 'lion'], course: Object.keys(C.COURSES), order: ['weak', 'all'], diff: Object.keys(C.LEVELS), dir: ['kami', 'shimo'], kmr: ['on', 'off'], voice: ['on', 'ear', 'off'], vol: ['off', 'low', 'mid', 'high'] };
const readJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' && !Array.isArray(v) ? v : d; } catch (e) { return d; } }, saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } };
const opt = { ...DEF, ...readJSON(OPT_KEY, {}) }; Object.keys(VALUES).forEach(k => { if (!VALUES[k].includes(opt[k])) opt[k] = DEF[k]; });
const save = () => saveJSON(OPT_KEY, opt), REV = () => S().dir === 'shimo', LABEL = { easy: L10('やさしい', 'Easy'), normal: L10('ふつう', 'Normal'), hard: L10('むずかしい', 'Hard') };
const T = {
  hint: { easy: L10('相手はゆっくり答え、ときどきまちがえます。1首12秒。', 'The other teams answer slowly and sometimes get it wrong. 12 seconds per poem.'), normal: L10('相手はよく正解し、3〜7秒で答えます。1首10秒。', 'The other teams are often right and answer in 3 to 7 seconds. 10 seconds per poem.'), hard: L10('札をしっかり覚えた人向けです。相手はほとんどまちがえず、1〜3秒ほどで答えます。1首6秒で、出だしが似た歌の札もまざります。', 'For players who know the cards well. The other teams are almost always right and answer in about 1 to 3 seconds. 6 seconds per poem, and cards with similar openings are mixed in.') },
  lead: { kami: L10('上の句に合う下の句を選びます。', 'Choose the lower verse that matches the upper verse.'), shimo: L10('下の句に合う上の句を選びます。', 'Choose the upper verse that matches the lower verse.') }, note: { kami: L10('右の札（上の句）を見て、左の札（下の句）を選びます。', 'Look at the card on the right (upper verse) and choose a card on the left (lower verse).'), shimo: L10('右の札（下の句）を見て、左の札（上の句）を選びます。', 'Look at the card on the right (lower verse) and choose a card on the left (upper verse).') }, tag: { kami: L10('上の句', 'Upper verse'), shimo: L10('下の句', 'Lower verse') }, role: { kami: L10('下の句を選ぼう', 'Choose the lower verse'), shimo: L10('上の句を選ぼう', 'Choose the upper verse') },
};

/* ── 歌のデータ ── */
let SONGS = null; const ALL = Array.from({ length: 100 }, (_, i) => i + 1), songOf = n => SONGS[n - 1], plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
async function loadData() { const r = await fetch('js/hyakunin.json?20261212-01'); if (!r.ok) throw new Error(r.status); const d = await r.json(); SONGS = ALL.map(n => { const s = d[String(n)]; return { n, yomihuda: s.yomihuda, torihuda: s.torihuda, kimariji: s.kimariji || '', name: L10(plain(s.name), s.name_en || plain(s.name)), en: (EN && s.modern_en) || '' }; }); }
const lines = n => songOf(n).yomihuda.split('<br>'), kamiLines = n => lines(n).slice(0, 3), kanaKami = n => kamiLines(n).join('　'), kanaShimo = n => lines(n).slice(3).join('　'), longest = ls => Math.max(...ls.map(l => [...l].length));
function kamiHTML(n, red = opt.kmr === 'on') { let k = red ? [...songOf(n).kimariji].length : 0; return kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="ek-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }); }
const face = (p, n) => { const t = songOf(n).torihuda; if (window.FudaFace) window.FudaFace.render(p, t, { vcenter: true, big: true }); else p.innerHTML = t; };

/* 出題する歌：区間のテーマごとに3首、全部で30首（同じ歌は1回だけ）。「苦手札を優先」は 苦手札 → まだ出会っていない歌 → 出会った歌 の順、「おまかせ」は順番をまぜる。いまの歌は後まわし */
const KA = () => window.KarutaAnalysis, weakNums = () => { const k = KA(); return k && k.weakList ? k.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; };
opt.met = Array.isArray(opt.met) ? [...new Set(opt.met.filter(n => ALL.includes(n)))] : [];
function pickSet(now = []) { const weak = opt.order === 'weak' ? weakNums() : [], rest = ALL.filter(n => !weak.includes(n) && !now.includes(n)), old = opt.order === 'weak' ? opt.met : []; return C.makeSet([...weak, ...C.shuffle(rest.filter(n => !old.includes(n))), ...C.shuffle(rest.filter(n => old.includes(n))), ...C.shuffle(now.filter(n => !weak.includes(n)))]); }
if (!C.validSet(opt.set)) opt.set = pickSet(); save();
const course = () => C.COURSES[S().course], legsNow = () => C.LEGS.slice(course().first, course().first + course().legs), numsNow = () => opt.set.slice(course().first, course().first + course().legs).flat();

// この試合の設定：オンライン対戦では、先に入った人のもの
let net = null; const online = () => !!(net && net.on), S = () => (net ? net.cfg : opt);
/* ── 時計（タブを離れている間・確認を出している間は止まる） ── */
let pausedAt = null, pausedTotal = 0; const gnow = () => ((pausedAt ?? performance.now()) - pausedTotal) * SPEED, pause = () => { if (online()) { if (ac && document.hidden) ac.suspend(); return; } if (pausedAt == null) pausedAt = performance.now(); if (ac) ac.suspend(); }, resume = () => { if (online()) { if (ac && opt.vol !== 'off') ac.resume(); return; } if (pausedAt != null) pausedTotal += performance.now() - pausedAt; pausedAt = null; lastG = 0; if (ac && opt.vol !== 'off') ac.resume(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else if (!quitOpen()) resume(); });

/* ── 音 ── */
const VOL = { off: 0, low: .2, mid: .48, high: .9 }; let ac = null, master = null, noiseBuf = null, files = null, amb = null;
function initAudio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ac = new AC(); master = ac.createGain(); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; lim.attack.value = .004; const out = ac.createGain(); out.gain.value = .7; master.connect(lim); lim.connect(out); out.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume(); master.gain.value = VOL[opt.vol];
  if (!files && opt.vol !== 'off') { files = {}; ['applause', 'big-applause', 'middle-applause', 'wadaiko', 'basketball-game-crowd', 'hanabi', 'cracker', 'victory'].forEach(f => fetch(`sound/${f}.mp3?20261229-01`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => ac.decodeAudioData(a)).then(b => { files[f] = b; }).catch(() => { })); }
}
const soundOn = () => ac && opt.vol !== 'off' && !document.hidden;
function playFile(f, vol = .8) { if (!soundOn() || !files || !files[f]) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = files[f]; g.gain.value = vol; s.connect(g); g.connect(yomi.bed()); s.start(); }
function tone(freq, dur, { type = 'square', vol = .12, at = 0, to = null } = {}) { if (!soundOn()) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02); }
function noise(dur, { vol = .2, at = 0, freq = 1200, q = .8, to = null, attack = .005 } = {}) { if (!soundOn()) return; const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = q; if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + .02); }
const SND = {
  select: () => tone(1320, .05, { vol: .08 }), tick: () => tone(1760, .03, { vol: .06 }), ok: () => { tone(988, .07, { vol: .09 }); tone(1319, .07, { vol: .09, at: .07 }); tone(1976, .14, { vol: .07, at: .14 }); }, ng: () => tone(160, .3, { vol: .12 }),
  dash: k => noise(.7, { vol: .25 + k * .3, freq: 500, to: 2400, q: .7, attack: .12 }), pass: () => { [659, 880, 1175].forEach((f, i) => tone(f, .09, { type: 'triangle', vol: .14, at: i * .07 })); }, gun: () => { noise(.22, { vol: 1.2, freq: 1500, q: .3, attack: .002 }); tone(140, .16, { type: 'sine', vol: .5, to: 60 }); }, super: () => { [523, 784, 1047, 1568].forEach((f, i) => tone(f, .12, { type: 'triangle', vol: .13, at: i * .05 })); noise(1.1, { vol: .5, freq: 700, to: 3600, q: .5, attack: .2 }); },
  pant: () => { for (let i = 0; i < 5; i++) noise(.2, { vol: .16, freq: i % 2 ? 900 : 1500, q: 1.4, at: .25 + i * .3, attack: .07 }); }, acc: k => { if (k === 'shoe') { noise(.12, { vol: .5, freq: 700, q: 1 }); tone(520, .12, { type: 'triangle', vol: .12, to: 240 }); [.32, .52].forEach(a => noise(.07, { vol: .35, freq: 420, q: 1.2, at: a })); } else if (k === 'tasuki') { noise(.4, { vol: .4, freq: 2600, to: 700, q: .6, attack: .06 }); tone(620, .3, { type: 'triangle', vol: .13, to: 210 }); noise(.1, { vol: .25, freq: 360, q: 1, at: .5 }); } else { tone(420, .16, { type: 'triangle', vol: .16, to: 300 }); tone(300, .26, { type: 'triangle', vol: .16, at: .18, to: 180 }); } },
  hand: h => { if (h === 'good') { [784, 988, 1319].forEach((f, i) => tone(f, .1, { type: 'triangle', vol: .13, at: i * .06 })); } else if (h === 'slow') { tone(440, .1, { type: 'triangle', vol: .1 }); tone(392, .16, { type: 'triangle', vol: .1, at: .14 }); } else { tone(300, .5, { type: 'triangle', vol: .14, to: 620 }); noise(.3, { vol: .3, freq: 500, q: .8, at: .3 }); } }, foot: v => noise(.05, { vol: v, freq: 380, q: 1 }),
};
const buzz = p => { try { if (navigator.vibrate && opt.vol !== 'off') navigator.vibrate(p); } catch (e) { /* 振動がなくても遊べる */ } };
function ambStep(on) { // 沿道の歓声
  if (!ac || !files || !files['basketball-game-crowd']) return; if (!amb) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = files['basketball-game-crowd']; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(yomi.bed()); s.start(); amb = g; } amb.gain.setTargetAtTime(on ? .3 : 0, ac.currentTime, .4);
}
const quizAsk = askMode({ quiz: 'ek-quiz', body: 'ek-qbody', opt, heard: () => !!ac && opt.vol !== 'off', now: () => gnow(), layout: () => layout(), song: n => songOf(n), rev: () => REV(), slim: true });
const yomi = gameVoice({ ask: quizAsk, ctx: () => ac, out: () => master, on: () => soundOn() && opt.voice !== 'off' });

/* 上の句を読み終えたら、LOWER_WAIT 秒おいて下の句も読む（上の句を覚えていない人も遊べるように）。下の句の札が問題のときは、答えになるので上の句は読まない。a.heard … 上の句の声が始まった時刻 */
const LOWER_WAIT = 1;
function stepLower() { const a = asking; if (!a || a.heard == null || a.low || REV() || gnow() - a.heard < (KAMI_END[a.n - 1] / 100 + LOWER_WAIT) * 1000) return; a.low = true; if (soundOn() && opt.voice !== 'off' && quizAsk.mode !== 'band') yomi.read(a.n, true); }

/* ── 待つ（やめると CANCEL で止まる） ── */
let run = 0; const waits = new Set(), wait = ms => { const tok = run; return new Promise(res => waits.add({ t0: gnow(), ms, res, tok })).then(() => { if (tok !== run) throw CANCEL; }); };
function stepWaits() { const now = gnow(); for (const w of [...waits]) if (w.tok !== run || now - w.t0 >= w.ms) { waits.delete(w); w.res(); } }
const quiet = p => p.catch(e => { if (e !== CANCEL) throw e; });

/* ── 画面の大きさ ── 縦長：上に3D・下に出題。横長：右下に出題 */
let scene = null; const view = { full: null, quiz: null, cur: null };
function layout() {
  const sec = $('game-section'), W = sec.clientWidth || innerWidth, H = sec.clientHeight || innerHeight, top = $('ek-top').offsetHeight + 8, quiz = $('ek-quiz'), css = (k, v) => sec.style.setProperty(k, `${Math.round(v)}px`), side = W / H > 1.12 && W >= 520, low = H < 480, stack = side && H >= 620, GAP = side ? (H < 560 ? 4 : 8) : 3, HEAD = quizAsk.h + 26 + 20 + 21 + (low ? 8 : 14) + 26;
  quiz.classList.toggle('side', side); quiz.classList.add('row'); quiz.classList.toggle('low', side && !stack); sec.classList.toggle('low', low); let pw = W, ph, qh;
  if (stack) { pw = Math.min(720, Math.max(400, W * .5)); const inW = pw - 30 - 3 * GAP; qh = Math.min(inW / (quizAsk.card * .7 + 3 * 312 / 438), H - top - HEAD - 60, quizAsk.cap(260)); ph = qh + HEAD + 38; }
  else { if (side) pw = Math.min(560, Math.max(300, W * .54)); const inW = pw - (side ? 26 : 14) - 3 * GAP, inH = side ? H - top - 12 - 102 - quizAsk.h : Math.min(H * .3, 260); qh = Math.min(inW / (quizAsk.card * .7 + 3 * 312 / 438), inH, 260); ph = qh + (side ? 102 + quizAsk.h : HEAD + 12); }
  css('--pw', pw); css('--ph', ph); css('--qh', Math.floor(qh)); css('--cw', Math.floor(qh * 312 / 438)); css('--gap', GAP); if (window.FudaFace) window.FudaFace.fit($('ek-choices'));
  view.H = H + gv.ext(); view.full = { x: 0, y: top, w: W, h: H - top }; view.quiz = side ? { x: 0, y: top, w: W - pw - 14, h: H - top } : { x: 0, y: top, w: W, h: Math.max(90, H - top - ph) }; if (!view.cur) view.cur = { ...view.full }; placeView(); if (scene) scene.size(W, view.H);
}
const open = () => !$('ek-quiz').classList.contains('away'), area = () => (open() ? view.quiz : view.full);
function placeView() { const v = area(); if (v) [['--vx', v.x], ['--vy', v.y], ['--vw', v.w], ['--vh', v.h]].forEach(([k, x]) => $('game-section').style.setProperty(k, `${Math.round(x)}px`)); }
function panel(on) { $('ek-quiz').classList.toggle('away', !on); placeView(); }
function stepView() { const v = area(), c = view.cur; ['x', 'y', 'w', 'h'].forEach(k => { c[k] += (v[k] - c[k]) * .14; if (Math.abs(v[k] - c[k]) < .6) c[k] = v[k]; }); }
const gv = gameViewport({ relayout: () => relayout(), bg: '#a9d3ec', canvas: '#ek-canvas', panels: { '#ek-quiz': '#f6ecd8' }, fills: ['#ek-result'] });
const relayout = () => { gv.sync(); if (document.body.classList.contains('game-active')) layout(); };

/* ── 文字の演出 ── */
const text = (id, s) => { const el = $(id); if (el.dataset.t !== s) { el.dataset.t = s; el.innerHTML = s; } }, again = (el, cls = 'pop') => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
async function call(big, cls, ms, sub = '') {
  const el = $('ek-call'); el.className = cls; el.innerHTML = `<div class="big">${big}</div>${sub ? `<div class="sub">${sub}</div>` : ''}`; const b = el.firstChild, max = $('ek-view').clientWidth * .94; if (b.scrollWidth > max) b.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(b).fontSize) * max / b.scrollWidth)}px`;
  try { await wait(ms); } finally { if (el.firstChild === b) { el.className = ''; el.innerHTML = ''; } }
}
let popAt = 0; function pop(t, cls = '') { $('ek-pop').innerHTML = `<span class="${cls}">${t}</span>`; popAt = gnow() + 1250 * SPEED; }

/* ── 吹き出し ── who … チームの番号、'next' 次の走者、'prev' わたし終えた走者、'a0'〜 優勝して集まった仲間、'h0'・'h1' 介抱する仲間、'c0'・'c1' 沿道の応援。key … js/karuta-ekiden-lines.js の場面の名前 */
const says = {}, WHO = [0, 'next', 'prev', 'a0', 'a1', 'a2', 'a3', 'h0', 'h1', 1, 2, 3, 4, 'c0', 'c1'], fanOf = w => typeof w === 'string' && w[0] === 'c';
const put = (who, t, ms, at = null) => { says[who] = { t, until: gnow() + ms * SPEED, fresh: true, at }; }, say = (who, key, ms = 1900) => put(who, line(key, kindOf(typeof who === 'number' ? who : 0, S().team), LEG().id), ms);
function cheer(key, ms = 1700) { const w = !says.c0 ? 'c0' : !says.c1 ? 'c1' : null, at = w && scene.fan(view.cur, fanAt()); if (at) put(w, line(key, '', 0), ms, at); return !!at; }   // 沿道から声がかかる
const fanAt = () => ['c0', 'c1'].filter(w => says[w]).map(w => scene.at3(says[w].at)).filter(Boolean);
const hush = who => { if (who == null) Object.keys(says).forEach(k => delete says[k]); else delete says[who]; };
function stepSays(now) {   // 頭の上（名札の上）に出す。画面からはみ出さないように寄せ、しっぽは話している選手を指す。重なるときは上へずらし、場所がなければ出さない（WHO の順に優先）
  const v = view.cur, box = $('ek-says'), done = []; WHO.forEach(w => {
    if (says[w] && now > says[w].until) delete says[w]; const q = says[w], el0 = box.querySelector(`[data-w="${w}"]`), p = q ? (q.at ? scene.at3(q.at) : typeof w === 'number' ? scene.tag(w) : scene.tagOf(w)) : null, on = p && p.x > v.x - 10 && p.x < v.x + v.w + 10 && p.y > v.y - 20 && p.y < v.y + v.h; let el = el0; if (!on) { if (el) el.style.visibility = 'hidden'; return; }
    if (!el) { el = document.createElement('p'); el.dataset.w = w; el.innerHTML = '<span></span>'; box.appendChild(el); } if (q.fresh) { q.fresh = false; q.dy = null; el.firstChild.textContent = q.t; el.style.setProperty('--c', w > 0 ? C.TEAMS[w].color : '#333'); el.className = fanOf(w) ? 'fan' : w === 0 || typeof w === 'string' ? 'mine' : ''; again(el); q.w = el.offsetWidth; q.h = el.offsetHeight; }
    const W = q.w / 2 + 6, x = C.clamp(p.x, v.x + W, Math.max(v.x + W, v.x + v.w - W)), up = typeof w === 'number' ? 34 * C.clamp(9 / p.far, .62, 1) : 6, y0 = Math.max(p.y - up, v.y + q.h + 12); let y = y0; const hit = () => done.find(o => Math.abs(o.x - x) < (o.w + q.w) / 2 + 4 && y > o.y - o.h - 8 && y - q.h - 8 < o.y);
    for (let o, n = 0; n < 4 && (o = hit()); n++) y = o.y - o.h - 9; if (hit() || y - q.h < v.y + 2 || y0 - y > 72) { el.style.visibility = 'hidden'; return; } q.dy = q.dy == null ? y - y0 : q.dy + (y - y0 - q.dy) * .3; done.push({ x, y, w: q.w, h: q.h });
    el.style.visibility = ''; el.style.transform = `translate(${x.toFixed(1)}px, ${(y0 + q.dy).toFixed(1)}px) translate(-50%, -100%)`; el.style.setProperty('--t', `${C.clamp(p.x - x, 16 - W, W - 16).toFixed(1)}px`);
  });
}
/* 走りながらのおしゃべり：できごとがないときも、自分・近くの相手・沿道のだれかが話す */
function stepChat(now) {
  const m = R.teams[0]; if (game.reply && now > game.reply.at) { const r = game.reply; game.reply = null; if (!says[0]) put(0, r.t, 1600); } if (now < game.chatAt) return; game.chatAt = now + (650 + Math.random() * 900) * SPEED;
  if (Object.keys(says).length >= (view.cur.w < 480 ? 3 : 5)) return; const near = [1, 2, 3, 4].filter(i => !says[i] && R.teams[i].end == null && Math.abs(R.teams[i].s - m.s) < 16 && scene.tag(i)), free = !says[0] && !game.reply && !m.acc && m.state !== 'miss' && m.fix >= 1, r = rankOf(0), c = Math.random(), hold = m.state === 'hold';
  if (free && c < .4) return say(0, hold ? 'wait' : asking && m.tq > R.L.limit * .7 ? 'hurry' : asking && m.tq > 1 && Math.random() < .5 ? 'think' : Math.random() < .5 ? 'place' : r === 1 ? 'top' : r === 5 ? 'tail' : 'chase');
  if (near.length && c < .72) { const i = near[Math.floor(Math.random() * near.length)], t = R.teams[i]; if (free && !hold && t.state !== 'hold' && !t.acc && Math.random() < .35) { const [a, b] = talk(); put(i, a, 2000); game.reply = { t: b, at: now + 900 * SPEED }; return; } return say(i, t.state === 'hold' ? 'foeWait' : t.acc ? t.acc : t.state === 'miss' ? 'foeNg' : t.state === 'think' && Math.random() < .4 ? 'foeThink' : 'foeRun', 1800); }
  cheer(m.acc ? 'crowdAcc' : 'crowd');
}

/* 中継カメラ：何秒かに一度、上空・正面・せり合いのカットを短くはさむ（視点は scene の shot）。
   アクシデント・スーパーダッシュ・中継所・ゴールの見せ場では使わず、途中でそれらが起きたら scene.view が元の視点に切りかえる */
function stepCam(now) {
  const m = R.teams[0]; if (!game.camAt) { game.camAt = now + 1600 * SPEED; return; } if (scene.shooting) { game.camAt = now + (5500 + Math.random() * 3000) * SPEED; return; }
  if (now < game.camAt || m.acc || m.fix < 1 || m.state === 'hold' || m.state === 'miss' || m.state === 'boost' && m.zone === 0) return; const left = (game.k + 1) * C.LEG_LEN - m.s; if (left < 26 || m.s - game.k * C.LEG_LEN < 5) return;   // 中継所の近くでは始めない
  const gapTo = i => Math.abs(R.teams[i].s - m.s), foes = [1, 2, 3, 4].filter(i => R.teams[i].end == null && gapTo(i) < 26).sort((a, b) => gapTo(a) - gapTo(b)), close = foes.length && gapTo(foes[0]) < 3.2, list = [...(foes.length ? ['sky'] : []), 'front', ...(close ? ['duel'] : [])].filter((k, i, a) => a.length === 1 || k !== game.camLast);
  const kind = !game.camLast && foes.length ? 'sky' : close && list.includes('duel') && Math.random() < .6 ? 'duel' : list[Math.floor(Math.random() * list.length)]; game.camLast = kind; scene.shot(kind, kind === 'sky' ? 3.8 : 3.2, foes.length && gapTo(foes[0]) < 6 ? foes[0] : 0); if (kind === 'duel' && !popAt) pop(L10('デッドヒート！', 'Neck and neck!'), 'gold');
}

/* ── 1レースのようす ── */
let R = null, asking = null, lastTick = 0; const game = { live: false, qs: [], q: 0, answers: [], rank: 5, passes: 0, accs: 0, hands: [], handed: false, done: false, foot: 0, k: 0, turn: false, hold: false };   // k … いま何番目の区間か、turn … 中継所をすぎて地図を待っている、hold … 絵を止めている
const atHalf = () => !!R.half && game.k === R.half - 1, isLast = () => game.k === R.legs - 1 || atHalf();   // atHalf … 往路の最後の区間、isLast … 終わりがゴールの区間
const LEG = () => C.LEGS[R.first + game.k];
const rankOf = i => C.order(R).indexOf(i) + 1, teamName = i => C.TEAMS[i].name, ICON = { panda: '🐼', lion: '🦁', sheep: '🐑', deer: '🦌', rabbit: '🐰' }, icon = i => ICON[kindOf(i, S().team)];

/* ── 出題パネル ── */
function showQuestion(n) {
  const q = $('ek-question'); q.classList.toggle('shimo', REV());
  if (REV()) { let f = q.querySelector('.ek-qfuda'); if (!f) { f = document.createElement('div'); f.className = 'karuta_card ek-qfuda'; f.innerHTML = '<p></p>'; q.prepend(f); } $('ek-kami').innerHTML = ''; face(f.querySelector('p'), n); } else { $('ek-kami').innerHTML = kamiHTML(n).join('<br>'); q.style.setProperty('--n', longest(kamiLines(n))); }
  let t = q.querySelector('.tag'); if (!t) { t = document.createElement('span'); t.className = 'tag'; q.appendChild(t); } t.textContent = T.tag[S().dir]; q.classList.remove('empty'); again(q);
}
function renderChoices(nums) {
  const box = $('ek-choices'); box.innerHTML = '';
  nums.forEach((n, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.n = n; b.innerHTML = '<p></p>'; b.setAttribute('aria-label', `${i + 1}：${REV() ? kanaKami(n) : kanaShimo(n)}`);
    if (REV()) { b.className = 'ek-choice ek-ckami'; b.style.setProperty('--n', longest(kamiLines(n))); b.querySelector('p').innerHTML = kamiHTML(n).join('<br>'); } else { b.className = 'ek-choice karuta_card'; face(b.querySelector('p'), n); }
    b.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); pick(n); }); b.addEventListener('click', () => pick(n)); box.appendChild(b);
  });
}
// まちがいの札2枚。ふだんは同じテーマの歌から選ぶ。「むずかしい」では、読む句の出だしが同じ歌（2文字以上、なければ1文字）を先に選ぶ
function wrongs(n) {
  const near = C.shuffle(LEG().pool.filter(x => x !== n)); if (S().diff !== 'hard') return near.slice(0, 2);
  const kana = x => (REV() ? kanaShimo(x) : kanaKami(x)).replace(/\s/g, ''), me = kana(n), like = C.shuffle(ALL.filter(x => x !== n)), same = k => like.filter(x => kana(x).slice(0, k) === me.slice(0, k)); return [...new Set([...same(2), ...same(1), ...near])].slice(0, 2);
}
function ask(q, acc = null) {
  scene.rush(0); $('ek-lines').className = ''; const n = game.qs[q], others = wrongs(n); game.q = q; asking = { n }; lastTick = 0; text('ek-role', L10(`${T.role[S().dir]}　${q % C.PER_LEG + 1}／${C.PER_LEG}首`, `${T.role[S().dir]}　${q % C.PER_LEG + 1}/${C.PER_LEG}`)); $('ek-msg').innerHTML = ''; $('ek-bar').innerHTML = C.ZONES.map((z, i) => `<i style="--w:${((z.to - (i ? C.ZONES[i - 1].to : 0)) * 100).toFixed(2)}%">${z.label}</i>`).join('') + '<b></b>'; $('ek-bar').classList.remove('stop');
  showQuestion(n); renderChoices(C.shuffle([n, ...others])); panel(true); if (window.FudaFace) window.FudaFace.fit($('ek-choices')); { const a = asking; yomi.read(n, REV(), () => game.qs[q + 1]).then(() => { a.heard = gnow(); }); } scene.view(acc ? 'hurt' : q && rankOf(0) === 1 ? 'lead' : 'chase'); $('ek-quiz').classList.toggle('acc', !!acc);
  if (acc) { game.accs++; game.reply = null; say(0, acc, 2600); cheer('crowdAcc', 2200); SND.acc(acc); buzz([50, 40, 50]); pop(`${C.ACC.types[acc].name}！`, 'bad big'); $('ek-msg').innerHTML = `<b class="ng">${C.ACC.types[acc].name}！</b>　${acc === 'shoe' ? L10('正解すると、早くはき直せる', 'Answer correctly to put it back on faster') : L10('正解すると立て直せる', 'Answer correctly to recover')}`; }
  else if (q % C.PER_LEG === C.PER_LEG - 1) $('ek-msg').innerHTML = isLast() ? `<b class="ok">${atHalf() ? L10('往路の', 'Outward leg: ') : ''}${L10(`最後の1首！`, `last poem!`)}</b>　${L10(`ゴールまであと少し`, `The finish is close`)}` : L10('<b class="ok">たすきの1首！</b>　速く正解して、スムーズにつなごう', '<b class="ok">The sash poem!</b>　Answer fast for a smooth handover');
}
function pick(n) { if (asking && game.live && pausedAt == null) settle(n); }
function settle(n) {
  if (!asking) return; const a = asking, m = R.teams[0], time = m.tq, ok = n === a.n, acc = m.acc; asking = null; yomi.stop(); if (online()) net.L.send('a', m.q, m.n - m.begun, ok ? 1 : 0); const k = C.answer(R, 0, ok), z = m.zone, Z = C.ZONES[z]; game.answers.push({ n: a.n, ok, time, late: n == null, zone: z, acc }); $('ek-quiz').classList.remove('acc'); if (acc && ok) scene.view(rankOf(0) === 1 ? 'lead' : 'chase');
  $('ek-choices').querySelectorAll('.ek-choice').forEach(b => { const v = Number(b.dataset.n); b.disabled = true; if (v === a.n && ok) { b.classList.add('ok'); b.insertAdjacentHTML('beforeend', L10('<span class="ek-stamp">正解</span>', '<span class="ek-stamp">Correct</span>')); } else b.classList.add(v === a.n ? 'answer' : v === n ? 'ng' : 'dim'); }); $('ek-bar').classList.add('stop');
  if (ok) {
    SND.ok(); SND.dash(k - 1); buzz(z === 0 ? [30, 20, 60] : 35); scene.burst([70, 40, 26, 14, 8][z]); const sup = z === 0;
    if (sup) { SND.super(); scene.rush(1); $('ek-lines').className = 'on'; setTimeout(() => { scene && scene.rush(.25); }, 2200 / SPEED); setTimeout(() => { $('ek-lines').className = ''; }, 2600 / SPEED); }
    pop(`${acc ? `<small>${acc === 'shoe' ? L10('いそいで はき直す！', 'Shoe back on, quick!') : L10('立て直した！', 'Recovered!')}</small>` : ''}${Z.name}！`, sup ? 'super' : z === 1 ? 'gold' : z < 4 ? 'green' : ''); $('ek-msg').innerHTML = `<b class="ok">${L10(`正解！`, `Correct!`)}</b>　${acc ? C.ACC.types[acc].fixed : L10(`${time.toFixed(1)}秒で答えた`, `Answered in ${time.toFixed(1)}s`)}`;
  } else { SND.ng(); SND.pant(); buzz([30, 30, 30]); pop(`${n == null ? L10('時間切れ', 'Time’s up') : L10('まちがい', 'Wrong')}…　${acc ? L10('走りがみだれた', 'Losing your stride') : L10('息があがった', 'Out of breath')}`, 'bad'); $('ek-msg').innerHTML = `<b class="ng">${n == null ? L10('時間切れ', 'Time’s up') : L10('まちがい', 'Wrong')}</b>　${L10(`緑のふちの札が正解`, `The green-framed card is the answer`)}`; }
  say(0, ok ? (acc ? `${acc}Ok` : z === 0 ? 'super' : m.streak >= 3 && Math.random() < .6 ? 'streak' : z === 1 ? 'dash' : z < 4 ? 'ok' : 'safe') : acc ? (C.stops(acc) ? `${acc}Ng` : 'accNg') : n == null ? 'late' : 'ng', ok && z === 0 ? 2400 : 1900); game.reply = null; if (!ok) cheer('crowdNg'); else if (z === 0) { cheer('crowdSuper', 2200); cheer('crowdSuper', 2200); } if (ok && z === 0 && m.fix >= 1) scene.view('super');
  text('ek-combo', m.streak >= 2 ? L10(`${m.streak}連続正解　もっと加速！`, `${m.streak} in a row　Even faster!`) : ''); if (m.streak >= 2) again($('ek-combo'));
}
function stepTimer() {
  stepLower();
  const m = R.teams[0], lim = R.L.limit, t = asking ? m.tq : game.answers.length ? game.answers[game.answers.length - 1].time : 0, left = Math.max(0, lim - t), p = Math.min(1, t / lim), bar = $('ek-bar'), el = $('ek-timer'); text('ek-timer', L10(`${left.toFixed(1)}秒`, `${left.toFixed(1)}s`)); el.className = `${left < 3 ? 's1' : ''}${asking ? '' : ' stop'}`; bar.style.setProperty('--p', p); C.ZONES.forEach((z, i) => { if (bar.children[i]) bar.children[i].classList.toggle('past', p > z.to); });
  if (!asking) return; const s = Math.ceil(left); if (s <= 3 && s > 0 && s !== lastTick) SND.tick(); lastTick = s;
}

/* ── 上の表示・名札 ── */
let mini = null, big = null; const pos = () => R.teams.map(t => t.end != null ? R.legs : t.state === 'rest' ? R.half : t.s / C.LEG_LEN), face0 = () => icon(0);
function buildHud() {
  mini = ekidenMap($('ek-mini'), { face: face0() }); big = ekidenMap($('ek-map'), { big: true, face: face0() });
  $('ek-course').innerHTML = Array.from({ length: C.PER_LEG + 1 }, (_, i) => `<u style="left:${(i ? C.LEAD + i * C.SEG : 0) / C.LEG_LEN * 100}%"></u>`).join('') + C.TEAMS.map((t, i) => `<i class="${i ? '' : 'me'}" style="--c:${t.color}"></i>`).join(''); $('ek-names').innerHTML = C.TEAMS.map((t, i) => `<span class="${i ? '' : 'me'}" style="--c:${t.color}">${i ? (net && i === 1 ? L10(`相手・${t.name}`, `${t.name} (opponent)`) : t.name) : t.name}</span>`).join('');
}
function hud(now) {
  const o = C.order(R), r = o.indexOf(0) + 1; text('ek-rank', L10(`<b>${r}</b>位`, `<b>${r}</b>${C.ord(r).slice(1)}`)); $('ek-rank').classList.toggle('r1', r === 1); text('ek-leg', L10(`${LEG().id}区　${LEG().theme}`, `Leg ${LEG().id}　${LEG().theme}`)); mini.update({ first: R.first, legs: R.legs, pos: pos(), leg: LEG().id });
  const by = o[r === 1 ? 1 : r - 2], gp = Math.round(C.gap(R, 0, by) * 10) / 10; text('ek-gap', R.teams[0].state === 'hold' ? L10(`スタートまで ${C.clock(C.holdLeft(R, 0))}`, `Starting in ${C.clock(C.holdLeft(R, 0))}`) : !R.live ? LEG().course : R.teams[0].state === 'rest' ? L10('往路ゴール！', 'Outward finish!') : R.teams[0].end != null ? L10('ゴール！', 'Finish!') : game.turn ? (game.handed ? L10('たすきがつながった！', 'The sash is passed on!') : L10('たすきをわたせ！', 'Pass the sash!')) : !gp ? L10(`${teamName(by)}とならんでいる`, `Level with ${teamName(by)}`) : r === 1 ? L10(`2位と${C.clock(gp)}差`, `${C.clock(gp)} ahead of 2nd`) : L10(`${teamName(by)}まで${C.clock(gp)}差`, `${C.clock(gp)} behind ${teamName(by)}`));
  $('ek-course').querySelectorAll('i').forEach((el, i) => el.style.setProperty('--x', `${(C.clamp(R.teams[i].s / C.LEG_LEN - game.k, 0, 1) * 100).toFixed(2)}%`));
  if (R.live && R.t < C.DASH.sec && r > game.rank) game.rank = r;   // スタート直後の出おくれは知らせない
  if (R.live && r !== game.rank && now > (game.rankAt || 0) && R.t > .8 && R.teams[0].end == null && !['rest', 'hold'].includes(R.teams[0].state)) { const up = r < game.rank; if (up) { const n = game.rank - r; game.passes += n; pop(n > 1 ? L10(`${n}チームを追いぬいた！　${r}位`, `Passed ${n} teams!　${C.ord(r)}`) : L10(`${teamName(o[r])}を追いぬいた！　${r}位`, `Passed ${teamName(o[r])}!　${C.ord(r)}`), 'gold'); SND.pass(); playFile('middle-applause', .35); if (!says[0]) say(0, 'pass'); say(o[r], 'foePassed'); cheer('crowdPass'); } else { pop(L10(`${teamName(o[r - 2])}に抜かれた　${r}位`, `Passed by ${teamName(o[r - 2])}　${C.ord(r)}`), 'bad'); if (!says[0]) say(0, 'passed'); say(o[r - 2], 'foePass'); } again($('ek-rank')); game.rank = r; game.rankAt = now + 700; }
  const v = view.cur, tags = $('ek-names').children; [...tags].forEach((el, i) => { const p = game.names ? scene.tag(i) : null; const on = p && p.x > v.x - 20 && p.x < v.x + v.w + 20 && p.y > v.y && p.y < v.y + v.h; el.style.visibility = on ? '' : 'hidden'; if (on) el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%) scale(${C.clamp(9 / p.far, .62, 1).toFixed(2)})`; });
  stepSays(now); if (popAt && now > popAt) { popAt = 0; $('ek-pop').innerHTML = ''; }
}

/* ── レース ── */
async function playRace() {
  ++run; stepWaits(); asking = null; yomi.stop(); hush(); $('ek-says').innerHTML = ''; R = net ? C.newRace(S().diff, S().course, { seed: net.seed + net.round * 7919, remote: net.on }) : C.newRace(opt.diff, opt.course); R.frac = 0; carry = 0;  Object.assign(game, { live: false, qs: S().set.slice(R.first, R.first + R.legs).flatMap((a, i) => C.shuffle([...a], net ? C.seeded(net.seed + net.round, `leg${i}`) : Math.random)), q: 0, answers: [], rank: 1, rankAt: 0, passes: 0, accs: 0, hands: [], handed: false, done: false, names: false, relay: -1, said: -1, shoeing: null, chatAt: 0, camAt: 0, camLast: '', reply: null, k: 0, turn: false, hold: false, care: false }); skipCare = null;
  ['ek-call', 'ek-pop', 'ek-choices', 'ek-msg', 'ek-combo'].forEach(i => { $(i).innerHTML = ''; delete $(i).dataset.t; }); $('ek-call').className = ''; $('ek-result').classList.add('hidden'); $('ek-question').classList.add('empty'); panel(false); C.nameTeams(S().team); buildHud(); yomi.load(game.qs[0]);
  await quiet((async () => {
    await middle(0, () => { galaOff(); scene.setup(S().team, R.first, R.legs); scene.view('intro', true); }); if (net) await netReady(); playFile('applause', .35);
    await wait(700); layout(); scene.mode = 'set'; scene.view('set'); game.names = true; await call(L10('位置について', 'On your marks'), 'intro', 1100); await call(L10('用意', 'Set'), 'intro', 800);
    SND.gun(); playFile('big-applause', .4); R.live = game.live = true; scene.view('chase'); call(L10('スタート！', 'Go!'), 'go', 800).catch(() => { }); say(0, 'start');
  })());
}
/* 地図：k 番目の区間のはじめに出す。swap … 地図で画面をおおっている間にすること（景色の入れかえ）。ボタンを押すか、少し待つと閉じる */
let skipMid = null;
async function middle(k, swap) {
  $('ek-mid-go').hidden = false; const l = C.LEGS[R.first + k], el = $('ek-mid'), A = k ? game.answers.slice(-C.PER_LEG) : [], me = k ? C.legRank(R, 0, k - 1) : null, o = C.order(R), prev = k ? C.LEGS[R.first + k - 1] : null; game.hold = true;
  $('ek-mid-title').textContent = k ? (l.id === 6 ? L10('往路が終わり、復路へ', 'Outward half done. Now the return!') : L10(`${prev.to}中継所`, `${prev.to} Relay Station`)) : R.legs === 10 ? L10('全10区間　東京と芦ノ湖を往復', 'All 10 legs: Tokyo to Lake Ashi and back') : L10(`${course().name}　${l.from}から${C.LEGS[R.first + R.legs - 1].to}へ`, `${course().name}　${l.from} to ${C.LEGS[R.first + R.legs - 1].to}`);
  const turn = l.id === 6 && k; $('ek-mid-now').innerHTML = k ? `<p>${turn ? L10(`往路は<b>${rankOf(0)}位</b>でゴール`, `Finished the outward half in <b>${C.ord(rankOf(0))}</b>`) : L10(`<b>${rankOf(0)}位</b>でたすきをつないだ`, `Passed on the sash in <b>${C.ord(rankOf(0))}</b>`)}<span>${prev.id}${L10(`区だけの順位は`, `Leg ${prev.id} rank: `)}${C.ord(me.leg)}</span><em>${A.map(a => (a.ok ? '○' : '×')).join('')}</em><span>${turn ? L10('復路は、この差の順にスタート', 'Teams start the return with these gaps') : C.HANDS[game.hands[k - 1]] ? L10(`たすき：${C.HANDS[game.hands[k - 1]].mark} ${C.HANDS[game.hands[k - 1]].name}`, `Handover: ${C.HANDS[game.hands[k - 1]].mark} ${C.HANDS[game.hands[k - 1]].name}`) : ''}</span></p><ol>${o.map((i, n) => `<li class="${i ? '' : 'me'}" style="--c:${C.TEAMS[i].color}"><i></i>${teamName(i)} ${icon(i)}<small>${n ? `＋${C.clock(C.gap(R, o[0], i))}` : L10('先頭', 'Leader')}</small></li>`).join('')}</ol>` : '';
  $('ek-mid-next').innerHTML = L10(`<b>${l.id}区</b><span><strong>${l.theme}</strong>${l.course}<small>${legLine(l)}</small></span>`, `<b>Leg ${l.id}</b><span><strong>${l.theme}</strong>${l.course}<small>${legLine(l)}</small></span>`); $('ek-mid-go').textContent = turn ? L10('復路のスタートへ', 'To the return start') : k ? L10(`${l.id}区を走る`, `Run leg ${l.id}`) : L10('スタートへ', 'To the start'); hush(); el.classList.remove('hidden'); big.update({ first: R.first, legs: R.legs, pos: R.teams.map((t, i) => (i ? pos()[i] : k)), leg: l.id });
  const tok = run; await new Promise(res => requestAnimationFrame(() => setTimeout(res, 40))); if (tok !== run) throw CANCEL; try { swap(); } catch (e) { console.error(e); } if (tok !== run) throw CANCEL; $('ek-mid-go').focus({ preventScroll: true });
  try { await Promise.race([wait(k ? 7000 : 6000), new Promise(res => { skipMid = res; })]); if (tok !== run) throw CANCEL; } finally { skipMid = null; if (tok === run) { el.classList.add('hidden'); game.hold = false; lastG = 0; } }
}
/* たすきが次の走者の手にわたった。わたり方は、3首目の答えで決まる（core の HANDS） */
function handOver() {
  const l = LEG(), r = rankOf(0), h = R.teams[0].hand, big = { good: L10('ナイスリレー！', 'Nice handover!'), slow: L10('もたついた…', 'Fumbled…'), trip: L10('あぶない！', 'Watch out!') }[h], sub = { good: L10(`${teamName(0)}のたすきが${l.id + 1}区へ　${r}位`, `${teamName(0)}’s sash goes on to leg ${l.id + 1}　${C.ord(r)}`), slow: L10(`なんとか${l.id + 1}区へつながった　${r}位`, `Made it to leg ${l.id + 1}　${C.ord(r)}`), trip: L10(`転びそうになったけれど、つながった　${r}位`, `Almost fell, but passed it on　${C.ord(r)}`) }[h];
  game.handed = true; game.hands.push(h); hush('next'); if (h === 'good') { hush(0); say('prev', 'good', 1300); const tok = run; setTimeout(() => { if (tok === run && R && R.teams[0].fix >= 1) { hush('prev'); say(0, 'goodGet', 1500); } }, 1000 / SPEED); } else say(0, `${h}Get`, 2200); SND.hand(h); playFile(h === 'good' ? 'big-applause' : 'middle-applause', .7); buzz(h === 'good' ? [40, 40, 80] : [80, 40, 40]); if (h === 'good') { scene.burst(40); scene.confetti(); } call(big, `relay ${h}`, 2200, sub).catch(() => { });
}
/* オンライン対戦の区間の切りかえ：レースは止めずに、地図を短く出して、その間に景色を入れかえる */
async function coverLeg(k) {
  const el = $('ek-mid'), l = C.LEGS[R.first + k], tok = run; game.hold = true; $('ek-mid-title').textContent = L10(`${C.LEGS[R.first + k - 1].to}中継所`, `${C.LEGS[R.first + k - 1].to} Relay Station`); $('ek-mid-now').innerHTML = L10(`<p><b>${rankOf(0)}位</b>でたすきをつないだ</p>`, `<p>Passed on the sash in <b>${C.ord(rankOf(0))}</b></p>`); $('ek-mid-next').innerHTML = L10(`<b>${l.id}区</b><span><strong>${l.theme}</strong>${l.course}<small>${legLine(l)}</small></span>`, `<b>Leg ${l.id}</b><span><strong>${l.theme}</strong>${l.course}<small>${legLine(l)}</small></span>`); $('ek-mid-go').hidden = true; el.classList.remove('hidden'); big.update({ first: R.first, legs: R.legs, pos: pos(), leg: l.id });
  await new Promise(res => requestAnimationFrame(() => setTimeout(res, 30))); if (tok !== run) throw CANCEL; const t0 = performance.now(); game.k = k; scene.world(k); scene.view(rankOf(0) === 1 ? 'lead' : 'chase', true); await wait(Math.max(300, 1100 - (performance.now() - t0))); el.classList.add('hidden'); game.hold = false; say(0, legKey());
}
const legKey = () => (game.k === R.legs - 1 ? 'last' : Math.random() < .5 ? 'place' : 'leg');
/* 走り終えたランナーの介抱（scene の care）。画面をさわるか、Enter・スペースで飛ばせる。オンライン対戦では、レースを止められないので出さない */
let skipCare = null;
async function care() {
  const tok = run, l = LEG(), trip = R.teams[0].hand === 'trip'; let on = true; game.care = true; hush(); popAt = 0; $('ek-pop').innerHTML = ''; const kind = scene.care(true, { trip, kind: DEBUG && window.EK.care || '' }), first = trip ? 'careTrip' : kind === 'lean' ? 'careLean' : ['flop', 'side', 'prone'].includes(kind) ? 'careDown' : 'careTowel';   // 倒れ方に合わせて、仲間の言葉をかえる
  const show = async () => { const at = async (ms, f) => { await wait(ms); if (on) f(); }; call(L10('おつかれさま！', 'Well done!'), 'relay care', 7200, L10(`${l.id}区を走りきった<small>画面をさわると、次へ</small>`, `Leg ${l.id} complete<small>Tap to skip</small>`)).catch(() => { }); await at(200, () => say('prev', 'careRun', 1700)); await at(1500, () => say('h0', first, 1800)); await at(2000, () => { hush(); say('h1', 'careWater', 1700); }); await at(2200, () => { hush(); say('prev', 'careOk', 1900); playFile('middle-applause', .4); }); await wait(1700); };
  try { await Promise.race([show(), new Promise(res => { skipCare = res; })]); if (tok !== run) throw CANCEL; } finally { on = false; if (tok === run) { skipCare = null; game.care = false; hush(); $('ek-call').innerHTML = ''; $('ek-call').className = ''; } }
}
const endCare = e => { if (!skipCare || pausedAt != null || quitOpen() || e.target.closest && e.target.closest('button, dialog')) return; e.preventDefault(); SND.select(); skipCare(); };
$('game-section').addEventListener('pointerdown', endCare); document.addEventListener('keydown', e => { if (!e.repeat && ['Enter', 'Space'].includes(e.code)) endCare(e); });
async function nextLeg() {   // たすきをわたして少し走ったら、地図を出して次の区間へ
  game.turn = false; if (net) { scene.rush(0); $('ek-lines').className = ''; $('ek-call').innerHTML = ''; $('ek-call').className = ''; yomi.load(game.qs[(game.k + 1) * C.PER_LEG]); await coverLeg(game.k + 1); return; }
  R.live = false; scene.rush(0); $('ek-lines').className = ''; const k = game.k + 1; $('ek-call').innerHTML = ''; $('ek-call').className = ''; yomi.load(game.qs[k * C.PER_LEG]); await care();
  await middle(k, () => { game.k = k; scene.world(k); scene.view(rankOf(0) === 1 ? 'lead' : 'chase', true); }); R.live = true; pop(L10(`${LEG().id}区　${LEG().course}`, `Leg ${LEG().id}　${LEG().course}`), 'big2'); say(0, legKey());
}
/* 全10区間：往路のゴール（芦ノ湖）。5チームともゴールしたら、復路は、往路1位からゴールタイムの差だけ間をあけてスタートする */
async function outGoal() {
  if (online()) { game.done = true; panel(false); playFile('big-applause', .9); call(L10('往路ゴール！', 'Outward finish!'), 'relay', 3000).catch(() => { }); await until(() => !online() || foeSettled(), 25000); }
  const k = R.half, r = rankOf(0), win = r === 1; game.done = true; panel(false); playFile('big-applause', .9); buzz([60, 40, 60, 40, 120]); say(0, win ? 'outWin' : 'outGoal', 3200); if (win) gala(L10('往路優勝', 'OUTWARD CHAMPIONS!'), `${C.ord(r)}　${C.clock(R.teams[0].times[k - 1])}`, 6); else call(L10('往路ゴール！', 'Outward finish!'), 'relay', 3900, `${C.ord(r)}　${C.clock(R.teams[0].times[k - 1])}`).catch(() => { });
  for (let i = 0; i < (win ? 5 : 3); i++) { await wait(1300); if (win) { scene.confetti(0); say(`a${i}`, 'outAlly', 2300); } cheer('crowdGoal', 2000); }
  if (online()) { if (!C.rested(R)) showNet('goal'); await until(() => C.rested(R) || !online(), 600000); showNet(''); }
  for (let i = 0; i < 60 * 400 && !C.rested(R); i++) C.step(R);   // まだ走っているチームの往路ゴールまでを計算する
  R.live = false; game.hands.push(null); yomi.load(game.qs[k * C.PER_LEG]); scene.rush(0); $('ek-lines').className = '';
  await middle(k, () => { scene.half(); C.restart(R); game.k = k; game.rank = rankOf(0); scene.world(k); scene.view('set', true); }); if (net) await netReady(true);
  game.done = false; const top = C.order(R)[0]; if (top) await call(L10('復路スタート', 'Return Start'), 'intro', 1900, L10(`${teamName(top)}から順に走り出します`, `${teamName(top)} goes first`)); else { await call(L10('位置について', 'On your marks'), 'intro', 1100, L10('往路1位からスタート', 'The outward leader goes first')); await call(L10('用意', 'Set'), 'intro', 800); } R.live = true;
}
// 復路のスタート：そのチームの番が来た
function backGo(i) {
  if (i) { say(i, 'foeGo', 1700); SND.dash(.2); pop(L10(`${teamName(i)}がスタート！`, `${teamName(i)} is off!`), 'foe'); return; }
  SND.gun(); playFile('big-applause', .4); scene.view(rankOf(0) === 1 ? 'lead' : 'chase'); call(L10('スタート！', 'Go!'), 'go', 800).catch(() => { }); say(0, 'start'); cheer('crowd');
}
/* 1位でゴールしたときの派手な演出：画面の光と金の文字（#ek-gala）、3Dの花火・金の噴水・紙テープ。sec … 続ける秒数 */
let boomAt = 0;
function gala(word, sub, sec) {
  scene.party(); scene.confetti(); scene.celebrate(sec, { boom: () => { const t = performance.now(); if (t - boomAt < 420) return; boomAt = t; playFile('hanabi', .5); }, pop: () => playFile('cracker', .8) }); playFile('victory', .8); playFile('wadaiko', .8); buzz([80, 40, 80, 40, 80, 40, 260]);
  const el = $('ek-gala'), tok = run; el.innerHTML = `<i class="rays"></i><i class="flash"></i><p class="word${L10('', ' en')}">${[...word].map((c, i) => `<b style="--i:${i}">${c === ' ' ? '&nbsp;' : c}</b>`).join('')}</p><p class="sub">${sub}</p>`; el.className = 'on'; const w = el.querySelector('.word'), max = $('ek-view').clientWidth * .92; if (w.scrollWidth > max) w.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(w).fontSize) * max / w.scrollWidth)}px`; wait((sec - .6) * 1000).catch(() => { }).then(() => { if (tok === run) el.className = 'on out'; return wait(600).catch(() => { }); }).then(() => { if (tok === run) galaOff(); });
}
const galaOff = () => { $('ek-gala').className = ''; $('ek-gala').innerHTML = ''; };
async function goal() {
  if (online()) { game.done = true; panel(false); playFile('big-applause', .9); call(L10('ゴール！', 'Finish!'), 'relay', 3000, C.clock(R.teams[0].end)).catch(() => { }); await until(() => !online() || foeSettled(), 25000); }   // 相手の最後の答えが届いてから、順位を決める
  const r = rankOf(0), win = r === 1, m = R.teams[0]; game.done = true; panel(false); playFile('big-applause', .9); buzz([60, 40, 60, 40, 120]); say(0, win ? 'win' : 'goal', 3600); if (win) gala(L10('優勝', 'YOU WIN!'), `${C.ord(r)}　${C.clock(m.end)}`, 8.6); else call(L10('ゴール！', 'Finish!'), 'relay', 4600, `${C.ord(r)}　${C.clock(m.end)}`).catch(() => { });
  if (win) for (let i = 0; i < 7; i++) { await wait(1300); scene.confetti(0); say(`a${i % 4}`, 'ally', 2300); if (i % 2) say(0, 'win', 2200); else cheer('crowdGoal', 2000); if (i === 2) playFile('big-applause', .7); } else for (let i = 0; i < 5; i++) { cheer('crowdGoal', 2000); await wait(920); }
  if (online() && R.teams[1].end == null) { showNet('goal'); await until(() => !online() || R.teams[1].end != null, 600000); showNet(''); }
  game.live = false; game.hold = true; for (let i = 0; i < 60 * 400 && R.teams.some(t => t.end == null); i++) C.step(R);   // まだ走っているチームのゴールまでを計算する
  record(); showResult();
}
// 自分のチームがたすきを落とした（at … before わたす直前、after 受けとった直後）
function dropped(at) {
  game.reply = null; game.dropAt = at; $('ek-call').innerHTML = ''; $('ek-call').className = ''; $('ek-combo').innerHTML = ''; delete $('ek-combo').dataset.t; say(0, 'tasuki', 2600); cheer('crowdAcc', 2200); SND.acc('tasuki'); buzz([50, 40, 50]); scene.rush(0); $('ek-lines').className = ''; scene.view('hurt'); pop(`${C.ACC.types.tasuki.name}！`, 'bad big');
}
// 近くの相手にアクシデントが起きたら知らせる（自分の知らせが出ているときは出さない）
function foeAcc(i, acc) { say(i, acc, 2400); if (popAt || game.turn || game.done || Math.abs(R.teams[i].s - R.teams[0].s) > 30) return; pop(`${teamName(i)}${C.ACC.types[acc].foe}！`, 'foe'); }
/* ── 合言葉のオンライン対戦 ── 通信は js/karuta-ekiden-net.js。2人とも同じ30首を、それぞれの速さで解く。レースは止めない。
   相手の走りは、届いた答え（何首目・何コマ目・正解か）から、自分の画面で同じ計算をして動かす（core の feed）。ほかの3チームは、同じ種の乱数で動くので、2人の画面で同じになる */
let netMod = null, joining = null; const until = async (f, ms) => { for (let t = 0; !f() && t < ms; t += 50) await wait(50); return f(); };
const foeSettled = () => { const t = R.teams[1], last = (atHalf() ? R.half : R.legs) * C.PER_LEG; return t.end != null || t.q >= last || t.q < last - 1 || t.q === last - 1 && t.state !== 'think'; };
const NET_T = { hold: L10('相手を待っています…', 'Waiting for your opponent…'), away: L10('相手の通信が切れました。待っています…', 'Your opponent lost connection. Waiting…'), gone: L10('相手がいなくなったので、コンピューターが代わりに走ります', 'Your opponent left, so the computer will run for them'), goal: L10('相手のゴールを待っています…', 'Waiting for your opponent to finish…'), fail: { full: L10('この合言葉は、ほかの2人が使っています。別の合言葉にしてください。', 'Two other players are using this password. Please choose another one.'), version: L10('どちらかのページが古いようです。2人ともページを読み込み直してください。', 'One of you seems to have an old page. Please both reload the page.'), error: L10('つながりませんでした。通信を確かめて、もう一度お試しください。', 'Could not connect. Please check your connection and try again.') } };
const showNet = k => { const el = $('ek-net'); if (el.dataset.k === (k || '')) return; el.dataset.k = k || ''; el.textContent = k ? NET_T[k] : ''; };
async function netReady(mid = false) {   // 2人とも準備ができてから始める（mid … 復路のスタート）
  const N = net; if (!mid) N.round++; const no = N.round + (mid ? .5 : 0); if (!N.on) return; N.L.send('k', no); if (N.ready < no) showNet('hold'); if (!await until(() => N.ready >= no || !N.on, 30000)) N.s.giveUp(); if (N.on) showNet('');
}
function netGone() { const N = net; if (!N || !N.on) return; N.on = false; showNet('gone'); setTimeout(() => { if (net === N && !N.on) showNet(''); }, 6000); if (R) { C.dropRemote(R); lastG = 0; } }
function netStart(s) {
  joining = null; $('ek-wait').close(); const cfg = netMod.unpack(s.cfg), host = s.role === 'a'; if (!host) cfg.team = cfg.team === 'lion' ? 'panda' : 'lion'; C.asGuest(!host);   // あとから入った人は、もう片方の動物のチーム
  const N = { s, cfg, host, seed: s.seed % 1e9, on: true, ready: 0, round: 0, again: false };
  N.L = netMod.link(s, { k(n) { N.ready = Math.max(N.ready, n); }, a(q, tk, ok) { if (R && net === N) events(C.feed(R, q, tk, !!ok)); }, r() { N.again = true; }, gone: () => { if (net === N) netGone(); } }); net = N; startGame();
}
async function netJoin() {
  if (!SONGS || joining) return; const box = $('ek-word'), word = box.value.trim().slice(0, 50), err = $('ek-word-err'); err.textContent = ''; if (!word) { err.textContent = L10('合言葉を入れてください。', 'Please enter a password.'); box.focus(); return; }
  initAudio(); SND.select(); $('ek-wait-msg').textContent = L10('つないでいます…', 'Connecting…'); $('ek-invite').hidden = true; $('ek-wait').showModal(); const me = joining = { cancel() { } }, fail = why => { if (joining !== me) return; joining = null; $('ek-wait').close(); err.textContent = NET_T.fail[why] || NET_T.fail.error; };
  try {
    netMod = netMod || await import('./karuta-ekiden-net.js?20270101-22'); if (joining !== me) return;
    const room = await netMod.enter(word, opt, { start: s => { if (joining === me) netStart(s); else s.leave(); }, wait: () => { if (joining === me) { $('ek-wait-msg').textContent = `${L10(`合言葉「${word}」で、相手を待っています… あなたは`, `Waiting for an opponent with the password “${word}”… You are the `)}${opt.team === 'lion' ? L10('ライオン', 'Lion') : L10('パンダ', 'Panda')}${L10('です。', '.')}`; $('ek-invite').hidden = false; } }, state: k => { if (online()) showNet(k === 'away' ? 'away' : ''); }, fail });
    if (joining === me) me.cancel = room.cancel; else if (!net) room.cancel();
  } catch (e) { console.error(e); fail('error'); }
}
async function netAgain() {   // もう一度：2人とも押したら始める
  const b = $('ek-again'), N = net, label = b.textContent; b.disabled = true; b.textContent = L10('相手の返事を待っています…', 'Waiting for your opponent’s reply…'); N.L.send('r'); while (net === N && N.on && !N.again) await new Promise(r => setTimeout(r, 100));
  b.disabled = false; b.textContent = label; if (net !== N) return; if (!N.on) { b.hidden = true; return; } N.again = false; playRace();
}
function events(ev) { ev.forEach(e => { if (e.go != null) { backGo(e.go); return; } if (e.cpu && !says[e.cpu]) { const z = R.teams[e.cpu].zone; if (!e.ok) say(e.cpu, 'foeNg', 1500); else if (z === 0) say(e.cpu, 'foeSuper', 1400); else if (Math.random() < .5) say(e.cpu, 'foeOk', 1400); } if (e.team && (e.leg === R.legs || e.leg === R.half)) say(e.team, 'foeGoal', 2200); if (e.drop === 0) dropped(e.at); else if (e.drop) foeAcc(e.drop, 'tasuki'); if (e.ask === 0) ask(e.q, e.acc); else if (e.ask && e.acc) foeAcc(e.ask, e.acc); if (e.team === 0 && e.leg) { asking = null; if (game.turn) { game.turn = false; game.k++; if (!game.handed) game.hands.push('trip'); }   /* オンライン対戦で長くタブを離れ、まとめて2区間進んだとき */ if (e.leg === R.legs) quiet(goal()); else if (e.leg === R.half) quiet(outGoal()); else { game.turn = true; game.handed = false; } } }); }
function record() {
  game.answers.forEach(a => { if (!opt.met.includes(a.n)) opt.met.push(a.n); }); save(); const ka = KA(); if (ka && ka.record && game.answers.length) ka.record({ took: game.answers.filter(a => a.ok).map(a => a.n), lost: game.answers.filter(a => !a.ok).map(a => a.n) });   // 苦手札：ほかのゲームと共通
  game.best = false; if (net) return;   // オンライン対戦は、成績に数えない
  const rec = readJSON(REC_KEY, {}), key = `${opt.course}-${opt.diff}`, b = rec[key], end = Math.round(R.teams[0].end * 100) / 100; game.best = !b || end < b.time; rec[key] = { time: game.best ? end : b.time, rank: Math.min(b ? b.rank : 9, rankOf(0)) }; saveJSON(REC_KEY, rec);
}
const recText = () => { const b = readJSON(REC_KEY, {})[`${opt.course}-${opt.diff}`], w = L10(`${course().name}・${LABEL[opt.diff]}`, `${course().name}, ${LABEL[opt.diff]}`); return b ? L10(`${w}：最高<b>${b.rank}</b>位　最速 <b>${C.clock(b.time)}</b>`, `${w}: Best <b>${C.ord(b.rank)}</b>　Fastest <b>${C.clock(b.time)}</b>`) : L10(`${w}：まだ記録がありません`, `${w}: No record yet`); };
const songItem = n => `<li><a href="${n}${L10('', '_en')}.html" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${n}${L10('：', '. ')}${songOf(n).name}</small><span class="uta" lang="ja">${kamiHTML(n, true).join('　')}　${kanaShimo(n)}</span>${songOf(n).en ? `<span class="en">${songOf(n).en}</span>` : ''}</span></a></li>`;
function showResult() {
  const o = C.order(R), r = rankOf(0), first = R.teams[o[0]].end, A = game.answers, ok = A.filter(a => a.ok), fast = [...ok].sort((a, b) => a.time - b.time)[0], miss = A.filter(a => !a.ok).map(a => a.n); panel(false);
  const total = A.reduce((s, a) => s + a.time, 0), say = r === 1 ? L10('みんなでつないだたすきで、優勝！', 'You passed the sash all the way to victory!') : r <= 3 ? L10('上位でゴール！', 'A top finish!') : L10('最後までたすきをつないだ！', 'You carried the sash to the end!'); $('ek-result-title').textContent = L10(`${course().name}の結果`, `Results: ${course().name}`);
  $('ek-result-body').innerHTML = `<p class="ek-outcome ${r === 1 ? 'win' : ''}">${r === 1 ? L10('優勝', 'Winner') : L10(`${r}位`, `${C.ord(r)}`)}<small>${say}</small></p>
    <table class="ek-table"><tbody>${o.map((i, k) => `<tr class="${i ? '' : 'me'}"><td>${k + 1}${L10(`位`, ``)}</td><td><i style="--c:${C.TEAMS[i].color}"></i>${teamName(i)} ${icon(i)}${i ? (net && i === 1 ? L10('（相手）', ' (opponent)') : '') : L10('（あなた）', ' (you)')}</td><td>${k ? `＋${C.clock(R.teams[i].end - first)}` : C.clock(first)}</td></tr>`).join('')}</tbody></table>
    <div class="ek-stats">${[[L10('総合タイム', 'Total time'), C.clock(R.teams[0].end)], [L10('正解率', 'Accuracy'), `${Math.round(ok.length / A.length * 100)}%${L10('（', ' (')}${ok.length}/${A.length}${L10('）', ')')}`], [L10('平均の速さ', 'Average time'), L10(`${(total / A.length).toFixed(1)}秒`, `${(total / A.length).toFixed(1)}s`)], [L10('スーパーダッシュ', 'Super Dashes'), L10(`${A.filter(a => a.zone === 0).length}回`, `${A.filter(a => a.zone === 0).length}`)], [L10('スムーズなたすき', 'Smooth handovers'), `${game.hands.filter(h => h === 'good').length}/${game.hands.filter(Boolean).length}`], [L10('立て直し', 'Recoveries'), game.accs ? `${A.filter(a => a.acc && a.ok).length}/${game.accs}` : L10('なし', 'None')]].map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`).join('')}</div>
    <p class="ek-rec">${net ? L10('オンライン対戦は、成績に数えません。', 'Online races do not count toward your record.') : (game.best ? L10('最速を更新しました。<br>', 'New best time!<br>') : '') + recText()}</p><h3 class="ek-sub">${L10(`区間ごとの成績`, `Results by Leg`)}</h3>
    <table class="ek-legs"><thead><tr><th>${L10(`区間`, `Leg`)}</th><th>${L10(`テーマ`, `Theme`)}</th><th>${L10(`答え`, `Answers`)}</th><th>${L10(`平均`, `Avg.`)}</th><th>${L10(`区間`, `Leg rank`)}</th><th>${L10(`通過`, `Overall`)}</th></tr></thead><tbody>${legsNow().map((l, k) => { const q = A.slice(k * C.PER_LEG, (k + 1) * C.PER_LEG), g = C.legRank(R, 0, k); return L10(`<tr><th>${l.id}区</th><td>${l.theme}</td><td class="ox">${q.map(a => `<b class="${a.ok ? 'o' : 'x'}">${a.ok ? '○' : '×'}</b>`).join('')}</td><td>${(q.reduce((s, a) => s + a.time, 0) / q.length).toFixed(1)}秒</td><td class="${g.leg === 1 ? 'top' : ''}">${g.leg}位</td><td>${g.total}位</td></tr>`, `<tr><th>${l.id}</th><td>${l.theme}</td><td class="ox">${q.map(a => `<b class="${a.ok ? 'o' : 'x'}">${a.ok ? '○' : '×'}</b>`).join('')}</td><td>${(q.reduce((s, a) => s + a.time, 0) / q.length).toFixed(1)}s</td><td class="${g.leg === 1 ? 'top' : ''}">${C.ord(g.leg)}</td><td>${C.ord(g.total)}</td></tr>`); }).join('')}</tbody></table><p class="ek-legnote">${L10(`「区間」はその区間だけの順位、「通過」はそこまでを合わせた順位です。`, `“Leg rank” is your rank for that leg alone. “Overall” is your rank up to that point.`)}</p>
    ${fast ? L10(`<h3 class="ek-sub">いちばん速く答えた歌（${fast.time.toFixed(1)}秒）</h3><ul class="ek-missed">${songItem(fast.n)}</ul>`, `<h3 class="ek-sub">Your fastest answer (${fast.time.toFixed(1)}s)</h3><ul class="ek-missed">${songItem(fast.n)}</ul>`) : ''}<h3 class="ek-sub">${miss.length ? L10(`まちがえた歌・時間切れの歌（${miss.length}首）`, `Poems you missed or ran out of time on (${miss.length})`) : L10('まちがえた歌はありません', 'You didn’t miss any poems')}</h3>${miss.length ? `<ul class="ek-missed">${miss.map(songItem).join('')}</ul>` : ''}`;
  const ka = KA(), box = document.createElement('div'); $('ek-result-body').appendChild(box); if (ka && ka.weakBox) ka.weakBox(box, { lang: L10('ja', 'en'), cards: (ns, el) => { el.innerHTML = `<ul class="ek-missed">${ns.map(songItem).join('')}</ul>`; } });
  $('ek-again').hidden = !!(net && !net.on); $('ek-result').classList.remove('hidden'); $('ek-result-body').scrollTop = 0; $('ek-again').focus({ preventScroll: true });
}

/* ── 毎フレーム ── */
let looping = false, lastReal = 0, lastG = 0, carry = 0;
function frame(now) {
  if (!looping) return; requestAnimationFrame(frame); const real = now - (lastReal || now); lastReal = now; if (document.hidden || pausedAt != null) return; const gn = gnow(), raw = (gn - (lastG || gn)) / 1000, g = Math.max(0, Math.min(.1 * SPEED, raw)); lastG = gn; stepWaits(); if (!R) return;
  if (game.hold && !net) return;
  // たすきをわたす所は、全部のチームをいっしょにゆっくり動かす（順位やタイムには影響しない。復路のスタートを長く待つときは、早送りする。オンライン対戦では、時計を相手と合わせるため、ゆっくりにしない）
  const m = R.teams[0], next = (game.k + 1) * C.LEG_LEN, d = m.s - next, last = isLast(), pass = C.passOf(m), near = R.live && !game.hold && (game.turn ? !game.handed || d < pass + 2.4 : d > (isLast() ? -11 : -7) || game.relay === game.k) && !game.done; if (near && game.relay !== game.k) { game.relay = game.k; panel(false); scene.view(last ? 'goal' : 'relay'); if (last) scene.shot('finish', 99); text('ek-combo', ''); scene.rush(0); $('ek-lines').className = ''; }
  const left = C.holdLeft(R, 0); if (R.live && left && left < 1.3 && game.said !== 'ready') { game.said = 'ready'; call(L10('用意', 'Set'), 'intro', 1300).catch(() => { }); }
  if (last && near && d > -1.1 && !game.slow) game.slow = gn; const tapeSlow = game.slow && gn - game.slow < 1500 && !REDUCED && !net && rankOf(0) === 1;   // 1位でテープを切る瞬間は、スローモーションにする
  const dt = g * (tapeSlow ? .2 : near && !REDUCED && !net && m.fix >= 1 ? .5 : R.live && left > 4 && !net ? C.clamp(left / 3, 2, 8) : 1); if (R.live) carry += online() ? Math.min(raw, 90) : dt;   // オンライン対戦では、止まっていた分も追いつかせる
  while (carry >= C.DT && R.live) { carry -= C.DT; events(C.step(R)); if (asking && m.state === 'think' && m.tq >= R.L.limit) settle(null); } if (!R.live) carry = 0; R.frac = carry;
  if (game.hold) return;
  if (game.live && m.fix < 1) game.shoeing = m.acc || 'shoe'; else if (game.shoeing) { const w = game.shoeing, sash = w === 'tasuki'; game.shoeing = null; if (sash || m.state !== 'miss') say(0, sash && game.dropAt === 'before' ? 'tasukiGet' : `${w}On`, 1500); if (sash) scene.view('relay'); else if (m.state === 'boost' && m.zone === 0) scene.view('super'); }
  if (near && !last && !game.handed) {   // 中継所の手前：次の走者が呼ぶ。もたつき・転びそうなときは、走者がさけぶ
    const step = game.k * 2 + (d > 0 ? 1 : 0); if (game.said !== step) { game.said = step; if (d <= 0) { say('next', 'call'); cheer('crowdRelay'); if (m.hand === 'trip') say(0, 'trip', 2600); } else if (m.hand === 'slow') say(0, 'slow', 2200); }
  }
  if (near && last && game.said !== 'goal' && d > -5.5) { game.said = 'goal'; say(0, rankOf(0) === 1 ? 'banzai' : 'arrive', 5000); cheer('crowd', 1500); }   // 1位なら、万歳してテープを切る
  if (game.live && !near && !game.turn && !game.done && !game.care) { stepChat(gn); stepCam(gn); }
  if (game.live) { if (game.answers.length || asking) stepTimer(); if (!game.done) { game.foot += Math.abs(m.v) * dt; if (game.foot > 1.05) { game.foot = 0; SND.foot(.12); } } if (game.turn && !game.handed && d > pass) handOver(); if (game.turn && m.fix >= 1 && d > pass + (net ? 3.2 : 8)) { quiet(nextLeg()); return; } }
  if (!last) game.slow = 0; hud(gn); $('ek-mini').hidden = !game.live || near || game.turn || game.done || game.care; ambStep(true); stepView(); scene.draw(dt || g, R, view.cur, gn, real);
}

/* ── スタート画面・開始・終了 ── */
function showStart() {
  document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.querySelectorAll('.mode-btn').forEach(b => { const on = opt[row.dataset.opt] === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); })); $('ek-diff-hint').textContent = T.hint[opt.diff]; $('ek-lead').innerHTML = L10(`歌をつなぐ。たすきをつなぐ。<br>${T.lead[opt.dir]}<br class="br-sp">速く答えるほど、選手が加速します。`, `Link the verses. Pass the sash.<br>${T.lead[opt.dir]}<br class="br-sp"> The faster you answer, the faster your runner goes.`); $('ek-record').innerHTML = recText(); $('ek-course-hint').textContent = { full: L10('東京から芦ノ湖まで行って、もどる。復路は、往路のゴールの差だけ間をあけてスタートします', 'From Tokyo to Lake Ashi and back. On the return, teams start with the gaps from the outward finish.'), out: L10('東京から芦ノ湖まで（1〜5区）', 'From Tokyo to Lake Ashi (legs 1–5)'), back: L10('芦ノ湖から東京まで（6〜10区）', 'From Lake Ashi to Tokyo (legs 6–10)') }[opt.course]; const nums = numsNow(), w = weakNums().filter(n => nums.includes(n)).length; $('ek-study-btn').textContent = L10(`先に${nums.length}首を見て覚える`, `Study the ${nums.length} poems first`); $('ek-setnow').innerHTML = w ? L10(`出題する歌に、<b>苦手札が${w}首</b>入っています`, `The poems include <b>${w} weak card${w > 1 ? 's' : ''}</b>`) : L10('出題する歌に、苦手札は入っていません', 'The poems include no weak cards');
}
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => { const b = e.target.closest('.mode-btn'); if (!b) return; opt[row.dataset.opt] = b.dataset.v; quizAsk.pick(row.dataset.opt); if (row.dataset.opt === 'order') opt.set = pickSet(); save(); showStart(); initAudio(); SND.select(); }));
function startGame() {
  if (!SONGS) return; initAudio(); $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); document.body.classList.add('game-active'); window.scrollTo(0, 0); gv.sync(); showSound(); $('ek-load').textContent = '';
  if (!scene) { try { scene = createScene($('ek-canvas'), { reduced: REDUCED }); } catch (e) { console.error(e); quit(); $('ek-load').textContent = L10('この端末では3Dの画面を表示できません。', 'This device cannot show the 3D screen.'); return; } }
  view.cur = null; layout(); lastReal = lastG = 0; playRace(); if (!looping) { looping = true; requestAnimationFrame(frame); }
}
function quit() { closeQuit(); galaOff(); if (net) { const n = net; net = null; n.on = false; n.s.leave(); } C.asGuest(false); showNet(''); run++; stepWaits(); asking = null; yomi.stop(); ambStep(false); looping = false; R = null; hush(); $('ek-says').innerHTML = ''; game.live = false; pausedAt = null; if (ac && opt.vol !== 'off') ac.resume(); document.body.classList.remove('game-active'); $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); $('ek-result').classList.add('hidden'); $('ek-mid').classList.add('hidden'); $('ek-lines').className = ''; $('ek-quiz').classList.remove('acc'); game.hold = false; window.scrollTo(0, 0); showStart(); }
$('ek-start').addEventListener('click', startGame); $('ek-back').addEventListener('click', quit); $('ek-again').addEventListener('click', () => { if (net) netAgain(); else playRace(); }); $('ek-mid-go').addEventListener('click', () => { if (skipMid && pausedAt == null) { SND.select(); skipMid(); } });
wireQuit($('ek-quit'), { text: () => (online() ? L10('レースをやめますか？ 相手の画面では、あなたの代わりにコンピューターが走ります。', 'Quit the race? On your opponent’s screen, the computer will run for you.') : L10('レースをやめますか？', 'Quit the race?')), now: () => !$('ek-result').classList.contains('hidden'), onQuit: quit, pause, resume });
let lastVol = opt.vol !== 'off' ? opt.vol : 'mid'; function showSound() { const on = opt.vol !== 'off'; $('ek-sound').textContent = on ? L10('音あり', 'Sound on') : L10('音なし', 'Sound off'); $('ek-sound').setAttribute('aria-pressed', String(on)); }
$('ek-sound').addEventListener('click', () => { if (opt.vol !== 'off') { lastVol = opt.vol; opt.vol = 'off'; yomi.stop(); quizAsk.muted(); } else opt.vol = lastVol; save(); initAudio(); showSound(); SND.select(); });
document.addEventListener('keydown', e => { if (!asking || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return; const i = '123'.indexOf(e.key), b = i >= 0 && $('ek-choices').children[i]; if (b) { e.preventDefault(); pick(Number(b.dataset.n)); } });
window.addEventListener('resize', relayout); if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
$('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#ek-result-body, .ek-mid-in')) e.preventDefault(); }, { passive: false });

$('ek-join').addEventListener('click', netJoin); $('ek-word').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); netJoin(); } });
$('ek-wait').addEventListener('close', () => { if (joining) { const j = joining; joining = null; j.cancel(); } }); $('ek-wait-cancel').addEventListener('click', () => $('ek-wait').close());   // やめる・Esc
$('ek-invite').addEventListener('click', async () => {   // 合言葉の入ったリンクを送る（スマホは共有メニュー、パソコンはコピー）
  const word = $('ek-word').value.trim().slice(0, 50), url = `${location.origin}${location.pathname}?room=${encodeURIComponent(word)}`, msg = L10(`百人一首 かるた駅伝で対戦しよう！ 合言葉：${word}`, `Race me in Hyakunin Isshu Karuta Ekiden! Password: ${word}`), done = L10('リンクをコピーしました', 'Link copied');
  try { if (navigator.share) { await navigator.share({ title: document.title, text: msg, url }); return; } await navigator.clipboard.writeText(`${msg}\n${url}`); const b = $('ek-invite'), l = b.textContent; b.textContent = done; setTimeout(() => { b.textContent = l; }, 2000); } catch (e) { if (e && e.name !== 'AbortError') prompt(done, url); }
});
if (params.get('room')) { $('ek-word').value = params.get('room').slice(0, 50); $('ek-word-err').textContent = L10('招待された合言葉が入っています。「合言葉で対戦」を押してください。', 'The password from your invitation is filled in. Press “Race online”.'); setTimeout(() => $('ek-online').scrollIntoView({ block: 'center' }), 300); }

/* ── 先に見て覚える ── 区間ごとに3首ずつ並べる。歌は1首ずつでも、全部でも入れ替えられる */
function renderStudy() {
  const list = $('ek-study-list'), ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(L10('ja', 'en')).note : null; list.textContent = ''; const nums = numsNow(), nw = nums.filter(n => weak.has(n)).length; $('ek-study-title').textContent = L10(`出題される${nums.length}首を見て覚えよう`, `Study the ${nums.length} poems that will come up`); $('ek-swap').textContent = L10(`別の${nums.length}首に入れ替える`, `Switch to ${nums.length} different poems`);
  if (nw) list.insertAdjacentHTML('beforeend', L10(`<p class="ek-weak-in">このうち${nw}首が、あなたの苦手札です（オレンジの枠）。</p>`, `<p class="ek-weak-in">${nw} of these ${nw > 1 ? 'are your weak cards' : 'is your weak card'} (orange frame).</p>`));
  legsNow().forEach(l => { list.insertAdjacentHTML('beforeend', L10(`<h3 class="ek-study-leg"><b>${l.id}区</b>${l.theme}</h3>`, `<h3 class="ek-study-leg"><b>Leg ${l.id}</b>${l.theme}</h3>`)); [...opt.set[l.id - 1]].forEach((n, i) => {
    const card = document.createElement('div'), pair = document.createElement('div'), w = weak.get(n), q = document.createElement('div'), a = document.createElement('div'), p = document.createElement('p'); card.className = 'ek-study-card'; pair.className = 'ek-study-pair'; pair.setAttribute('aria-hidden', 'true'); if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', L10(`<p class="ek-weak-tag"><b>苦手札</b>${note ? note(w.ok, w.recent) : ''}</p>`, `<p class="ek-weak-tag"><b>Weak card</b>${note ? note(w.ok, w.recent) : ''}</p>`)); }
    q.className = 'ek-sfuda ek-skami'; q.style.setProperty('--n', longest(kamiLines(n))); q.innerHTML = `<p>${kamiHTML(n, true).join('<br>')}</p>`; a.className = 'karuta_card ek-sfuda'; a.appendChild(p); face(p, n); if (REV()) pair.append(q, a); else pair.append(a, q); card.appendChild(pair); card.insertAdjacentHTML('beforeend', L10(`<p class="ek-study-uta" lang="ja"><span>${kanaKami(n)}</span>　<span>${kanaShimo(n)}</span></p><p class="ek-study-poet"><a href="${n}${L10('', '_en')}.html" target="_blank" rel="noopener">${n}番　${songOf(n).name}</a><button type="button" class="ek-one" data-leg="${l.id - 1}" data-i="${i}" aria-label="${n}番を別の歌に替える">別の歌に替える</button></p>`, `<p class="ek-study-uta" lang="ja"><span>${kanaKami(n)}</span>　<span>${kanaShimo(n)}</span></p>${songOf(n).en ? `<p class="ek-study-en">${songOf(n).en}</p>` : ''}<p class="ek-study-poet"><a href="${n}${L10('', '_en')}.html" target="_blank" rel="noopener">${n}. ${songOf(n).name}</a><button type="button" class="ek-one" data-leg="${l.id - 1}" data-i="${i}" aria-label="Switch poem ${n} for another">Switch this poem</button></p>`)); list.appendChild(card);
  }); }); if (window.FudaFace) window.FudaFace.fit(list);
}
$('ek-study-list').addEventListener('click', e => {   // 1首だけ替える：同じテーマで、ほかの区間に入っていない歌
  const b = e.target.closest('.ek-one'); if (!b) return; const leg = +b.dataset.leg, i = +b.dataset.i, used = opt.set.flat(), free = C.LEGS[leg].pool.filter(n => !used.includes(n)), weak = weakNums(), one = free.find(n => weak.includes(n) && opt.order === 'weak') ?? C.shuffle(free)[0]; SND.select();
  if (one == null) { $('ek-swap-msg').textContent = L10('このテーマの歌は、ほかの区間で全部使っています。', 'All the poems on this theme are already used in other legs.'); $('ek-study-body').scrollTop = 0; return; } opt.set[leg][i] = one; save(); const y = $('ek-study-body').scrollTop; renderStudy(); $('ek-study-body').scrollTop = y; $('ek-swap-msg').textContent = ''; $('ek-study-list').querySelector(`[data-leg="${leg}"][data-i="${i}"]`).focus({ preventScroll: true });
});
$('ek-study-btn').addEventListener('click', () => { if (!SONGS) return; initAudio(); SND.select(); $('ek-study-note').textContent = T.note[opt.dir]; $('ek-swap-msg').textContent = ''; document.documentElement.style.overflow = 'hidden'; $('ek-study').showModal(); renderStudy(); $('ek-study-body').scrollTop = 0; });
$('ek-swap').addEventListener('click', () => { opt.set = pickSet(opt.set.flat()); save(); renderStudy(); SND.select(); $('ek-swap-msg').textContent = L10('入れ替えました。', 'Poems switched.'); });
$('ek-study-close').addEventListener('click', () => $('ek-study').close()); $('ek-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; showStart(); }); $('ek-study').addEventListener('click', e => { if (e.target === $('ek-study')) $('ek-study').close(); }); $('ek-study-start').addEventListener('click', () => { $('ek-study').close(); startGame(); });

showStart(); gv.sync();
loadData().then(() => { $('ek-start').disabled = $('ek-study-btn').disabled = $('ek-join').disabled = false; }).catch(e => { console.error(e); $('ek-load').textContent = L10('歌のデータを読み込めませんでした。ページを読み込み直してください。', 'Could not load the poem data. Please reload the page.'); });
if (DEBUG) window.EK = { C, opt, game, view, get R() { return R; }, get scene() { return scene; }, get asking() { return asking; }, start: startGame, get net() { return net; }, pause, resume, answer(ok = true) { if (!asking) return false; const n = asking.n; pick(ok ? n : Number([...$('ek-choices').children].map(b => b.dataset.n).find(v => Number(v) !== n))); return true; } };
