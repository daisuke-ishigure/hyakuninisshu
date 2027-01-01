/* 百人一首 たこテニス（karuta-tennis.html）の画面・音・出題・試合の流れ。
   ほかのファイル：ルールと計算 js/karuta-tennis-core.js、3D js/karuta-tennis-scene.js、タコ js/karuta-tennis-octopus.js。歌は js/hyakunin.json。
   設定・先に見て覚える・苦手札は、ほかの3Dゲーム（かるた駅伝など）と同じ作り（それらのファイルは使わない・変えない）。
   流れ：startGame → match。1点は rally()：quiz（タコが6本のラケットで取り札を見せる → 上の句の読み上げを聞いて、ラケットをさわる）→ タコが打つ → プレイヤーをボールの来る位置へ動かす → とどけば打ち返す（速く答えるほどパワーがたまり、いっぱいで得点）、誤答ならタコのスマッシュで空振り。
   問題は音声だけ。画面に札が出るのは、タコのラケットだけ（上の句は出さない）。だから、音量に「なし」はない。
   苦手札の記録は、ほかのゲームと共通の js/karuta-analysis.js（record・weakList）だけを使う。?debug で window.TT（テスト用）、?debug&fast=4 で時間を4倍速にできる。 */
import * as C from './karuta-tennis-core.js?20270101-15';
import { KANA_AT, KAMI_END } from './karuta-tennis-kana.js?20261230-37';
import { createScene, KINDS } from './karuta-tennis-scene.js?20270101-15';
import { wireQuit, closeQuit, quitOpen } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';
import { gameVoice } from './game-voice.js?20261226-01';
const { EN, L10 } = C;   // L10(日本語, 英語)

const $ = id => document.getElementById(id), params = new URLSearchParams(location.search), DEBUG = params.has('debug'), SPEED = DEBUG ? Math.max(.1, Number(params.get('fast')) || 1) : 1, REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches), CANCEL = Symbol('cancel');

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'karuta-tennis-opt', REC_KEY = 'karuta-tennis-record', DEF = { me: 'panda', len: 'one', diff: 'easy', order: 'weak', vol: 'mid' }, VALUES = { me: Object.keys(KINDS), len: Object.keys(C.LENGTHS), diff: Object.keys(C.LEVELS), order: ['weak', 'all'], vol: ['low', 'mid', 'high'] };
const readJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' && !Array.isArray(v) ? v : d; } catch (e) { return d; } }, saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } };
const opt = { ...DEF, ...readJSON(OPT_KEY, {}) }; Object.keys(VALUES).forEach(k => { if (!VALUES[k].includes(opt[k])) opt[k] = DEF[k]; }); const save = () => saveJSON(OPT_KEY, opt), LABEL = { easy: L10('やさしい', 'Easy'), normal: L10('ふつう', 'Normal'), hard: L10('むずかしい', 'Hard') }, LEN = { one: L10('1ゲーム', '1 game'), three: L10('2ゲーム先取', 'First to 2 games') };
const HINT = { easy: L10('1首20秒。3秒以内の正解でスマッシュ。11秒たつと、まちがいの札が3枚暗くなります。ボールはゆっくり。', '20 seconds per poem. Answer within 3 seconds for a smash. After 11 seconds, 3 wrong cards go dark. The ball is slow.'), normal: L10('1首15秒。2秒以内の正解でスマッシュ。ボールの速さはふつう。', '15 seconds per poem. Answer within 2 seconds for a smash. The ball moves at normal speed.'), hard: L10('読み始めが同じ歌の札がまざります。1首10秒。1秒以内の正解でスマッシュ。ボールが速く、打てる範囲もせまくなります。', 'Poems that start the same way are mixed in. 10 seconds per poem. Answer within 1 second for a smash. The ball is fast, and you can reach less of the court.') };

/* ── 歌のデータ ── */
let SONGS = null; const ALL = Array.from({ length: 100 }, (_, i) => i + 1), songOf = n => SONGS[n - 1], plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
async function loadData() { const r = await fetch('js/hyakunin.json?20261212-01'); if (!r.ok) throw new Error(r.status); const d = await r.json(); SONGS = ALL.map(n => { const s = d[String(n)]; return { n, yomihuda: s.yomihuda, torihuda: s.torihuda, kimariji: s.kimariji || '', name: L10(plain(s.name), s.name_en || plain(s.name)), en: (EN && s.modern_en) || '' }; }); }
const lines = n => songOf(n).yomihuda.split('<br>'), kamiLines = n => lines(n).slice(0, 3), kanaKami = n => kamiLines(n).join('　'), kanaShimo = n => lines(n).slice(3).join('　'), longest = ls => Math.max(...ls.map(l => [...l].length)), kimariji = n => songOf(n).kimariji;
function kamiHTML(n, red = true) { let k = red ? [...kimariji(n)].length : 0; return kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="tt-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }); }
const face = (p, n) => { const t = songOf(n).torihuda; if (window.FudaFace) window.FudaFace.render(p, t, { vcenter: true, big: true }); else p.innerHTML = t; };
/* 出題する20首。「苦手札を優先」は 苦手札 → まだ出会っていない歌 → 出会った歌 の順。いまの歌は後まわし */
const KA = () => window.KarutaAnalysis, weakNums = () => { const k = KA(); return k && k.weakList ? k.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; }; opt.met = Array.isArray(opt.met) ? [...new Set(opt.met.filter(n => ALL.includes(n)))] : [];
function pickSet(now = []) { const first = opt.order === 'weak', weak = first ? C.shuffle(weakNums()) : [], rest = ALL.filter(n => !weak.includes(n) && !now.includes(n)), old = first ? opt.met : []; return [...new Set([...weak, ...C.shuffle(rest.filter(n => !old.includes(n))), ...C.shuffle(rest.filter(n => old.includes(n))), ...C.shuffle(now)])].slice(0, C.SET); }
if (!Array.isArray(opt.set) || opt.set.length !== C.SET || new Set(opt.set).size !== C.SET || opt.set.some(n => !ALL.includes(n))) opt.set = pickSet(); save();

/* ── 時計（タブを離れている間・確認を出している間は止まる） ── */
let pausedAt = null, pausedTotal = 0; const gnow = () => ((pausedAt ?? performance.now()) - pausedTotal) * SPEED, pause = () => { if (pausedAt == null) pausedAt = performance.now(); if (ac) ac.suspend(); }, resume = () => { if (pausedAt != null) pausedTotal += performance.now() - pausedAt; pausedAt = null; if (ac) ac.resume(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else if (!quitOpen()) resume(); });

/* ── 音 ── */
const VOL = { low: .2, mid: .48, high: .9 }; let ac = null, master = null, noiseBuf = null, files = null;
function initAudio() {
  if (!ac) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ac = new AC(); master = ac.createGain(); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; lim.attack.value = .004; const out = ac.createGain(); out.gain.value = .7; master.connect(lim); lim.connect(out); out.connect(ac.destination); noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  if (ac.state === 'suspended') ac.resume(); master.gain.value = VOL[opt.vol]; if (!files) { files = {}; ['applause', 'big-applause', 'crowd-disappointment'].forEach(f => fetch(`sound/${f}.mp3?20261229-01`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => ac.decodeAudioData(a)).then(b => { files[f] = b; }).catch(() => { })); }
}
const soundOn = () => ac && !document.hidden;
function playFile(f, vol = .6) { if (!soundOn() || !files || !files[f]) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = files[f]; g.gain.value = vol; s.connect(g); g.connect(yomi.bed()); s.start(); }
function tone(freq, dur, { type = 'square', vol = .12, at = 0, to = null } = {}) { if (!soundOn()) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur * .6); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02); }
function noise(dur, { vol = .2, at = 0, freq = 1200, q = .8, to = null, attack = .005 } = {}) { if (!soundOn()) return; const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = q; if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + .02); }
// 金管のような音：少しずらした2つのノコギリ波を、明るさが変わるフィルターに通す
function brass(freqs, at, dur, vol) { if (!soundOn()) return; const t = ac.currentTime + at, f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'lowpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(4200, t + .05); f.frequency.exponentialRampToValueAtTime(1300, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .018); g.gain.setValueAtTime(vol * .8, t + dur * .55); g.gain.exponentialRampToValueAtTime(.001, t + dur); f.connect(g); g.connect(master); freqs.forEach(q => [-6, 6].forEach(d => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = q; o.detune.value = d; o.connect(f); o.start(t); o.stop(t + dur + .02); })); }
const SND = {
  select: () => tone(1320, .05, { vol: .08 }), tick: () => tone(1760, .03, { vol: .06 }), ok: () => { tone(988, .07, { vol: .09 }); tone(1319, .07, { vol: .09, at: .07 }); tone(1976, .14, { vol: .07, at: .14 }); }, ng: () => tone(160, .3, { vol: .12 }),
  coil: () => tone(190, .34, { type: 'triangle', vol: .16, to: 430 }),
  ja() { const c = [392, 494, 587, 784]; brass(c, 0, .15, .1); brass(c, .19, .95, .13); tone(98, .16, { type: 'sine', vol: .4, to: 60 }); tone(98, .4, { type: 'sine', vol: .5, at: .19, to: 49 }); noise(.16, { vol: .3, freq: 6500, q: .4 }); noise(1.2, { vol: .5, freq: 7500, q: .35, at: .19 }); },   // じゃ・じゃーん（ト長調の和音とシンバル）
  hit: (k = 1) => { noise(.03, { vol: 1.1 * k, freq: 3200, q: .5, attack: .001 }); noise(.09, { vol: .9 * k, freq: 950, q: 1.1, attack: .001 }); tone(150, .12, { type: 'sine', vol: .6 * k, to: 70 }); [560, 845, 1390].forEach((f, i) => tone(f, .16 - i * .035, { type: 'sine', vol: [.26, .14, .07][i] * k, to: f * .93 })); },   // 当たる「パッ」、球の「コン」、ガットのひびき
  bounce: () => { tone(210, .07, { type: 'sine', vol: .3, to: 120 }); noise(.04, { vol: .25, freq: 700 }); }, smash: () => { noise(.12, { vol: .9, freq: 2600 }); noise(.7, { vol: .8, freq: 260 }); tone(150, .7, { type: 'sine', vol: .75, to: 32 }); tone(900, .5, { type: 'sawtooth', vol: .16, to: 60 }); }, crash: () => { noise(.9, { vol: .85, freq: 160 }); noise(.25, { vol: .5, freq: 1100 }); tone(90, .8, { type: 'sine', vol: .8, to: 26 }); }, open: () => { [523, 784, 1047].forEach((f, i) => tone(f, .12, { type: 'triangle', vol: .13, at: i * .05 })); }, rage: () => { tone(70, 1.1, { type: 'sawtooth', vol: .3, to: 190 }); noise(1, { vol: .3, freq: 3200 }); }, boing: () => tone(260, .2, { type: 'triangle', vol: .16, to: 620 }), swing: () => noise(.22, { vol: .35, freq: 600, to: 2200, q: .9, attack: .08 }),
  slip: () => tone(900, .3, { type: 'triangle', vol: .14, to: 260 }), point: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, .11, { type: 'triangle', vol: .14, at: i * .07 })),
  win: () => { [[523, 659, 784], [587, 740, 880], [784, 988, 1175]].forEach((c, i) => brass(c, i * .24, i === 2 ? 1.2 : .2, .11)); noise(1.2, { vol: .4, freq: 7500, q: .35, at: .48 }); },
};
const buzz = p => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* 振動がなくても遊べる */ } };
let voiceLost = false; const yomi = gameVoice({ ask: { show() { }, full() { }, lost() { voiceLost = true; } }, ctx: () => ac, out: () => master, on: soundOn, gain: 2 });

/* ── 待つ（やめると CANCEL で止まる） ── */
let run = 0; const waits = new Set(); function until(f) { const tok = run; return new Promise(res => waits.add({ f, res, tok })).then(() => { if (tok !== run) throw CANCEL; }); } const wait = ms => { const t0 = gnow(); return until(() => gnow() - t0 >= ms); };
function stepWaits() { for (const w of [...waits]) if (w.tok !== run || w.f()) { waits.delete(w); w.res(); } } const quiet = p => p.catch(e => { if (e !== CANCEL) throw e; });

/* ── 画面の大きさ ── 3D は画面いっぱい。出題のあいだだけ、下の細い帯（#tt-quiz。横向きのスマホでは右の細い列）の分をあける */
let scene = null; const view = { full: null, quiz: null, cur: null }, L = () => C.LEVELS[opt.diff];
function layout() {
  const sec = $('game-section'), W = sec.clientWidth || innerWidth, H = sec.clientHeight || innerHeight, top = $('tt-top').offsetHeight + 8, quiz = $('tt-quiz'); sec.classList.toggle('low', H < 480); const low = H < 480 && W > H; quiz.classList.toggle('side', W > 700 && !low); quiz.classList.toggle('col', low);
  view.H = H + gv.ext(); view.full = { x: 0, y: top, w: W, h: H - top }; view.quiz = low ? { x: 0, y: top, w: W - 176, h: H - top - 2 } : { x: 0, y: top, w: W, h: Math.max(120, H - top - quiz.offsetHeight - (W > 700 ? 8 : 2)) }; if (!view.cur) view.cur = { ...view.full }; placeView(); if (scene) scene.size(W, view.H);
}
const open = () => !$('tt-quiz').classList.contains('away'), area = () => (open() ? view.quiz : view.full);
function placeView() { const v = area(); if (v) [['--vx', v.x], ['--vy', v.y], ['--vw', v.w], ['--vh', v.h]].forEach(([k, x]) => $('game-section').style.setProperty(k, `${Math.round(x)}px`)); }
function panel(on) { $('tt-quiz').classList.toggle('away', !on); placeView(); } function stepView() { const v = area(), c = view.cur; ['x', 'y', 'w', 'h'].forEach(k => { c[k] += (v[k] - c[k]) * .14; if (Math.abs(v[k] - c[k]) < .6) c[k] = v[k]; }); }
const gv = gameViewport({ relayout: () => relayout(), bg: '#8fd3f2', canvas: '#tt-canvas', panels: { '#tt-quiz': '#f6ecd8' }, fills: ['#tt-result'] }), relayout = () => { gv.sync(); if (document.body.classList.contains('game-active')) layout(); };

/* ── 文字の演出・吹き出し ── */
const text = (id, s) => { const el = $(id); if (el.dataset.t !== s) { el.dataset.t = s; el.innerHTML = s; } }, again = (el, cls = 'pop') => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
async function call(big, cls, ms, sub = '') { const el = $('tt-call'); el.className = cls; el.innerHTML = `<div class="big">${big}</div>${sub ? `<div class="sub">${sub}</div>` : ''}`; const b = el.firstChild, max = $('tt-view').clientWidth * .94; if (b.scrollWidth > max) b.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(b).fontSize) * max / b.scrollWidth)}px`; try { await wait(ms); } finally { if (el.firstChild === b) { el.className = ''; el.innerHTML = ''; } } }
const shout = (...a) => { call(...a).catch(() => { }); };
let popAt = 0; function pop(t, cls = '', ms = 1250) { $('tt-pop').innerHTML = `<span class="${cls}">${t}</span>`; popAt = gnow() + ms; }
const TALK = {   // タコのひとこと。同じものが続かないように、まぜて順に使う
  start: [L10('タコが相手だ！', 'I, the octopus, will play you!'), L10('足が鳴るぜ', 'My legs are itching to go'), L10('6本でいくよ！', 'Six rackets, here I come!'), L10('いざ、しょうぶ！', 'Let’s do this!'), L10('タコなめんなよ〜', 'Don’t mess with an octopus~')], rage: [L10('もう負けないぞ！', 'I won’t lose again!'), L10('ゆでダコパワー！', 'Boiled-octopus power!'), L10('ここからが本番だ！', 'Now it gets serious!'), L10('足に火がついた！', 'My legs are on fire!')], smash: [L10('スマーッシュ！', 'SMAAASH!'), L10('ぜんぶの足で、ドーン！', 'All my legs at once, boom!'), L10('もらったー！', 'That’s mine!'), L10('必殺、タコスマッシュ！', 'Secret octopus smash!')], hit: [L10('それっ！', 'There!'), L10('ほいっ！', 'Hup!'), L10('タコッ！', 'Octo-hit!'), L10('えいやっ！', 'Hiyah!'), L10('どうだ！', 'How’s that!'), L10('くるんっ！', 'Twirl!'), L10('いくよっ！', 'Here it comes!'), L10('スパーン！', 'Pow!')], back: [L10('まだまだ！', 'Not yet!'), L10('打ち返すよ！', 'I’ll hit it back!'), L10('それも返すよ！', 'That one too!'), L10('おっ、やるね', 'Oh, not bad'), L10('足は6本あるよ', 'I’ve got 6 rackets, you know'), L10('負けないぞ！', 'I won’t lose!'), L10('もう1本！', 'One more!'), L10('追いついた！', 'Got to it!')],
  miss: [L10('とどかな〜い！', 'Can’t reach~!'), L10('うわわっ', 'Whoa, whoa'), L10('そこは無理〜！', 'Not over there~!'), L10('足がもつれた！', 'My legs got tangled!'), L10('9本目がほしい！', 'I need a ninth leg!')], lose: [L10('まいった…', 'You got me…'), L10('ゆでダコになりそう', 'I’m boiling over'), L10('くやしい〜！', 'So frustrating~!'), L10('スミをはきそう…', 'I might squirt ink…'), L10('やるなあ！', 'You’re good!')], win: [L10('やったー！', 'Yay!'), L10('タコおどり！', 'Octopus dance!'), L10('いただき！', 'I’ll take that!'), L10('足がよろこんでる！', 'Happy legs!'), L10('へへ〜ん', 'Heh heh~')],
}, bags = {}, line = k => { if (!bags[k] || !bags[k].length) bags[k] = C.shuffle(TALK[k]); return bags[k].pop(); };
/* 観客の応援。タコの観客はタコを、パンダとライオンの観客はあなたを応援する。{n} は選んだキャラの名前 */
const CHEER = {
  mine: { fan: [L10('がんばれ〜！', 'You can do it~!'), L10('{n}、ファイト！', 'Go, {n}!'), L10('おちついて！', 'Take your time!'), L10('いけいけ{n}！', 'Go, go, {n}!'), L10('つぎも取ろう！', 'Get the next one too!'), L10('耳をすませて！', 'Listen closely!'), L10('{n}、かっこいい！', '{n}, you’re so cool!'), L10('フレー！フレー！', 'Hip, hip, hooray!'), L10('走れ走れ！', 'Run, run!'), L10('きっとできる！', 'I know you can!'), L10('応援してるよ！', 'We’re cheering for you!'), L10('集中、集中！', 'Focus, focus!')], good: [L10('ナイスショット！', 'Nice shot!'), L10('いい音！', 'What a sound!'), L10('その調子！', 'Keep it up!'), L10('お見事！', 'Well done!'), L10('うまい！', 'Great!'), L10('すごいすごい！', 'Amazing!'), L10('ばっちり！', 'Perfect!'), L10('歌がわかってる！', 'You know your poems!')], near: [L10('あと1回！', 'One more!'), L10('次で決めよう！', 'Finish it now!'), L10('いけるよ！', 'You’ve got this!'), L10('決めちゃえ！', 'Go for it!')], point: [L10('やったー！', 'Hooray!'), L10('{n}、最高！', '{n} is the best!'), L10('わーい！', 'Yippee!'), L10('決まったね！', 'That’s in!'), L10('みごとな一打だ！', 'What a shot!'), L10('ブラボー！', 'Bravo!')], bad: [L10('ドンマイ！', 'Never mind!'), L10('つぎ、つぎ！', 'Next one!'), L10('おしい！', 'So close!'), L10('だいじょうぶ！', 'You’re OK!'), L10('切りかえよう！', 'Shake it off!')] },
  foe: { fan: [L10('タコさ〜ん！', 'Mr. Octopus~!'), L10('足が6本もあるぞ！', 'Six rackets, wow!'), L10('タコ、がんばれ！', 'Go, octopus!'), L10('タコタコ！', 'Octo, octo!'), L10('スミをはくなよ〜', 'No squirting ink~'), L10('なかまが見てるぞ！', 'Your friends are watching!')], good: [L10('まけるなタコ！', 'Don’t lose, octopus!'), L10('打ち返せ〜！', 'Hit it back~!'), L10('やるな{n}！', 'Not bad, {n}!'), L10('むむっ！', 'Hmm!')], near: [L10('ピンチだ〜！', 'We’re in trouble~!'), L10('タコ、ふんばれ！', 'Hang in there, octopus!'), L10('あぶない！', 'Look out!')], point: [L10('ああ〜っ！', 'Aaah~!'), L10('とどかない…', 'Can’t reach it…'), L10('タコ、元気だして！', 'Cheer up, octopus!'), L10('次は取るぞ！', 'We’ll get the next one!')], bad: [L10('タコの得点だ！', 'Point, octopus!'), L10('さすがタコ！', 'That’s our octopus!'), L10('やった、タコ！', 'Yay, octopus!'), L10('タコおどりだ！', 'Do the octopus dance!')] },
}, cheerBags = {}, cheerLine = (side, key) => { const k = side + key; if (!cheerBags[k] || !cheerBags[k].length) cheerBags[k] = C.shuffle(CHEER[side][key]); return cheerBags[k].pop().replaceAll('{n}', NAME()); };
let talk = null, fanTalk = [], fanAtNext = 0; const say = (k, ms = 1600) => { talk = { t: line(k), until: gnow() + ms, fresh: true }; }, hush = () => { talk = null; fanTalk = []; };
function cheer(key, n = 1, ms = 1700) { for (let i = 0; i < n && fanTalk.length < 3; i++) { const f = scene.fan(view.cur, fanTalk.map(q => q.i)); if (!f) return; fanTalk.push({ i: f.i, t: cheerLine(f.kind === 'octo' ? 'foe' : 'mine', key), until: gnow() + ms + Math.random() * 500, fresh: true, el: null }); } }
function stepSay(now) {   // タコの吹き出しを先に置き、観客の吹き出しは、重なるときは出さない
  const box = $('tt-says'), v = view.cur, done = []; if (talk && now > talk.until) talk = null;
  if (now > fanAtNext) { fanAtNext = now + 1500 + Math.random() * 1700; if (game.live && !open() && !introOn) cheer('fan'); } if (open()) fanTalk = [];   // 読み上げを聞いているあいだは、だまって見守る
  fanTalk = fanTalk.filter(q => now < q.until); const all = [...(talk ? [{ q: talk, p: scene.at('octo'), cls: 'foe' }] : []), ...fanTalk.map(q => ({ q, p: scene.fanAt(q.i), cls: 'fan' }))]; while (box.children.length < all.length) box.insertAdjacentHTML('beforeend', '<p><span></span></p>'); [...box.children].slice(all.length).forEach(el => { el.style.visibility = 'hidden'; });
  all.forEach(({ q, p, cls }, i) => { const el = box.children[i]; if (el.dataset.k !== cls + q.t) { el.dataset.k = cls + q.t; el.className = cls; el.firstChild.textContent = q.t; } if (q.fresh) { q.fresh = false; again(el); } const w = el.offsetWidth / 2 + 4, h = el.offsetHeight, x = C.clamp(p.x, v.x + w, Math.max(v.x + w, v.x + v.w - w)), y = Math.max(p.y, v.y + h + 10), hit = done.some(o => Math.abs(o.x - x) < o.w + w && y > o.y - o.h - 8 && y - h - 8 < o.y), on = p.on && !hit && (cls === 'foe' || (p.x > v.x && p.x < v.x + v.w && p.y > v.y + 20 && p.y < v.y + v.h)); el.style.visibility = on ? '' : 'hidden'; if (!on) return; done.push({ x, y, w, h }); el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`; el.style.setProperty('--t', `${C.clamp(p.x - x, 16 - w, w - 16).toFixed(1)}px`); });
}

/* ── 1試合のようす ── */
const game = { live: false, answers: [], best: 0, streak: 0, winners: 0, whiff: 0, fastest: null }; let S = null, D = null, asking = null, lastTick = 0, looping = false;
const NAME = () => KINDS[opt.me].name;
const leftText = p => { const { min, max } = C.leftHits(p); return min === max ? L10(`あと${min}回で得点`, `${min} more to score`) : L10(`速ければ、あと${min}回で得点`, `${min} more to score if you’re fast`); };
/* 歌の表示（画面の上）。上の句を覚えていない人も遊べるように、上の句を読み終えたら LOWER_WAIT 秒おいて下の句も読み、文字も続けて流す（下の句の文字は声に合わせず、一定の速さ LOWER_STEP）。
   上の句：読み上げの声に合わせて、ひらがなを1文字ずつ右のはしから出し、左へ流す。声より先には出さない（KANA_AT … 文字ごとの、声の始まり）。句の切れ目は少しあける */
let kami = null; const GAP = .45, LOWER_WAIT = 1, LOWER_STEP = .24, kamiClear = (note = '') => { kami = null; $('tt-rally').innerHTML = note ? `<small>${note}</small>` : ''; };
function kamiStart(n) {
  const low = KAMI_END[n - 1] / 100 + LOWER_WAIT, cs = lines(n).flatMap((l, i) => [...l].map((c, j) => ({ c, gap: i && !j ? (i === 3 ? 1 : GAP) : 0 }))), up = KANA_AT[n - 1].length, el = document.createElement('p'); let x = 0; el.lang = 'ja'; cs.forEach((o, i) => { const b = document.createElement('b'); b.textContent = o.c; if (o.gap) b.style.marginLeft = `${o.gap}em`; o.from = x; x += o.gap + 1; o.to = x; o.at = i < up ? KANA_AT[n - 1][i] / 100 : low + .1 + (i - up) * LOWER_STEP; el.appendChild(b); });
  $('tt-rally').replaceChildren(el); kami = { n, low, cs, el, t0: gnow() + ((ac && ac.outputLatency) || 0) * 1000, end: Infinity }; stepKami();
}
function kamiStop() { if (kami && kami.end === Infinity) kami.end = (gnow() - kami.t0) / 1000; }   // 答えたら、そこで止める（出かかった文字は出しきる）
function stepKami() {
  if (!kami) return; const t = (gnow() - kami.t0) / 1000; let x = 0; if (t >= kami.low && !kami.read && asking && !asking.done && kami.end === Infinity) { kami.read = true; yomi.read(kami.n, true); } for (let i = 0; i < kami.cs.length; i++) { const o = kami.cs[i], nx = kami.cs[i + 1]; if (t < o.at || o.at > kami.end) break; x = o.from + (o.to - o.from) * Math.min(1, (t - o.at) / Math.min(.24, nx ? Math.max(.08, nx.at - o.at) : .24)); } kami.el.style.transform = `translateX(${-x}em)`;
}
function board(power = null, popped = -1) {
  if (!S) return; const g = i => (S.win > 1 ? `<i>${'●'.repeat(S.g[i])}${'○'.repeat(Math.max(0, S.win - S.g[i]))}</i>` : '<i></i>'); text('tt-score', [NAME(), L10('タコ', 'Octopus')].map((n, i) => `<span>${n}</span><b class="${popped === i ? 'pop' : ''}">${C.PT[S.p[i]]}</b>${g(i)}`).join('')); if (power === 0) kamiClear(C.deuce(S) ? L10('デュース：次の1点で決まり', 'Deuce: next point wins') : '');
}

/* ── 出題：読み上げが始まる前にさわっても、答えにはならない。タコのポーズ → 上の句の読み上げ → 正解の取り札のラケットをさわる ── */
const pick = i => { if (asking && !asking.done && isFinite(asking.t0) && pausedAt == null && i >= 0 && i < C.RACKETS && !asking.off.has(i)) asking.done = { i, at: gnow() }; };
const askText = (h, cls = '') => { $('tt-msg').className = cls; text('tt-msg', h); };
/* 時間がたつか、画面をさわるまで待つ（読み終えた人は先へ進める）。min … さわっても進まない、はじめのミリ秒 */
let tapped = false; $('game-section').addEventListener('pointerdown', e => { if (!e.target.closest('button')) tapped = true; });
const waitTap = (ms, min = 500) => { const t0 = gnow(); tapped = false; return until(() => { const t = gnow() - t0; if (t < min) tapped = false; return tapped || t >= ms; }); };
async function callTap(big, cls, ms, sub) { shout(big, cls, ms, sub); await waitTap(ms); if (tapped) { $('tt-call').className = ''; $('tt-call').innerHTML = ''; } }
/* next … ラリーの2問目から。{ n, six, slot }：打ったラケット（slot）の札だけが入れ替わっている。ポーズは短くして、すぐ読み始める（じっくり見せるのは、1点の最初の1回だけ） */
const level = () => (C.isRage(S) ? C.rageLevel(L()) : L()), nextQuiz = (six, slot) => { const q = C.nextRackets(six, slot, D, opt.set, level(), kimariji); yomi.load(q.n); return { ...q, slot }; };
async function quiz(next = null) {
  const quick = !!next; let n = next ? next.n : D.next(); yomi.load(n); const six = next ? next.six : C.rackets(n, opt.set, level(), kimariji); kamiClear(); scene.view('pose'); scene.octo.write(six.map(x => songOf(x).torihuda), next ? next.slot : -1); scene.octo.act('pose', quick ? { t: .2 } : {}); if (!quick) SND.coil(); hush(); askText(`${L10(`合う札のラケットをタッチ！`, `Tap the racket with the matching card!`)}${quick && game.kept++ < 4 ? L10('<small>替わった札は、打った1枚だけ</small>', '<small>Only the card you hit has changed</small>') : ''}`); text('tt-timer', L10(`<small class="sps">スマッシュ</small>${L().limit.toFixed(1)}秒`, `<small class="sps">Smash</small>${L().limit.toFixed(1)}s`)); $('tt-timer').className = ''; $('tt-bar').classList.remove('s1'); $('tt-bar').style.setProperty('--p', 0); L().pace.forEach((s, i) => $('tt-bar').style.setProperty(`--m${i}`, `${(1 - s / L().limit) * 100}%`)); panel(true);
  if (quick) { await wait(200); SND.open(); buzz(20); await wait(620); } else { await wait(400); SND.ja(); scene.sparkle(); scene.shake(.07); buzz([20, 30, 60]); await wait(1300); }
  const a = asking = { n, six, t0: Infinity, done: null, off: new Set() }, lim = L().limit, k = six.indexOf(n); lastTick = 0; voiceLost = false; { const tok = run; await yomi.load(n); if (tok !== run) throw CANCEL; await until(() => true); } a.t0 = gnow(); yomi.read(n); kamiStart(n);   // 声を読み込んでいるあいだにやめたら、ここで終わる。タブを離れているときは、もどってから読み始める
  await until(() => { if (L().hint3 && !a.off.size && gnow() - a.t0 > L().hint3 * 1000) C.shuffle([0, 1, 2, 3, 4, 5].filter(i => i !== k)).slice(0, 3).forEach(i => { a.off.add(i); scene.octo.fade(i); }); return a.done || voiceLost || gnow() - a.t0 >= lim * 1000; }); asking = null; yomi.stop(); kamiStop();
  if (voiceLost) { D.again(n); askText(L10('読み上げの音声を読み込めませんでした。通信を確かめてください', 'Could not load the voice. Please check your connection.'), 'ng'); await wait(3000); return quiz(quick ? { ...next, n: D.take(n) } : null); }   // 聞こえないまま失点にはしない
  const i = a.done ? a.done.i : -1, ok = i === k, time = Math.min(lim, ((a.done ? a.done.at : gnow()) - a.t0) / 1000); const sp = C.speedOf(L(), time), smash = ok && time <= L().smash; game.answers.push({ n, ok, time }); if (!ok) D.again(n); if (ok && (!game.fastest || time < game.fastest.time)) game.fastest = { n, time }; scene.octo.glow(k);
  if (ok) { SND.ok(); buzz(35); askText(`<b class="ok">${L10(`正解！`, `Correct!`)}</b>　${time.toFixed(1)}${L10(`秒`, `s`)}　<b class="sp${sp}">${smash ? L10('スマッシュ！', 'Smash!') : C.SPEEDS[sp].name}</b>`); await wait(420); return { ok, k, sp, smash, six }; }
  SND.ng(); buzz([30, 30, 30]); askText(`<b class="ng">${i < 0 ? L10('時間切れ', 'Time’s up') : L10('まちがい', 'Wrong')}</b>　${L10(`光っている札が正解`, `The glowing card is the answer`)}<small>${kamiHTML(n).join('　')}</small>`); await waitTap(2600, 700); return { ok, k };
}
function stepTimer() { if (!asking) return; const lim = L().limit, left = Math.max(0, lim - Math.max(0, gnow() - asking.t0) / 1000); const sec = lim - left, sp = C.speedOf(L(), sec); text('tt-timer', `<small class="${sec <= L().smash ? 'sps' : `sp${sp}`}">${sec <= L().smash ? L10('スマッシュ', 'Smash') : C.SPEEDS[sp].name}</small>${left.toFixed(1)}${L10(`秒`, `s`)}`); $('tt-timer').className = left < 3 ? 's1' : ''; $('tt-bar').style.setProperty('--p', 1 - left / lim); $('tt-bar').classList.toggle('s1', left < 3); const s = Math.ceil(left); if (s <= 3 && s > 0 && s !== lastTick) SND.tick(); lastTick = s; }

/* ── ラケットをさわる ── */
$('game-section').addEventListener('pointerdown', e => { if (e.button || !asking || e.target.closest('button, #tt-quiz, #tt-result, #tt-top')) return; pick(scene.racketAt(e.clientX, e.clientY)); });
window.addEventListener('pointermove', e => { if (scene && looping && e.pointerType === 'mouse') $('tt-canvas').style.cursor = asking && scene.racketAt(e.clientX, e.clientY) >= 0 ? 'pointer' : ''; });

/* ── キャラを左右に動かす ── ボールが飛んでくるあいだだけ。スマホは、傾けた側へ走る（下の tilt）。コートの右半分か左半分をタッチ・クリックしても走る。パソコンは ← → キーでも */
const COARSE = matchMedia('(pointer: coarse)'); let steering = false, keyDir = 0, ptr = null; const steerOff = () => { steering = false; keyDir = 0; ptr = null; };
const steerTo = e => scene.steer(scene.groundX(e.clientX, view.full));
$('game-section').addEventListener('pointerdown', e => { if (!steering || e.button || pausedAt != null || e.target.closest('button, #tt-result, #tt-top')) return; ptr = e.pointerId; keyDir = 0; steerTo(e); });
window.addEventListener('pointermove', e => { if (steering && ptr === e.pointerId && pausedAt == null) steerTo(e); }); ['pointerup', 'pointercancel'].forEach(k => window.addEventListener(k, e => { if (ptr === e.pointerId) ptr = null; }));
document.addEventListener('keyup', e => { const d = { ArrowLeft: -1, ArrowRight: 1, a: -1, d: 1 }[e.key]; if (d && d === keyDir) keyDir = 0; });
window.addEventListener('blur', () => { keyDir = 0; });
/* スマホの傾き：右が下がれば右へ、左が下がれば左へ。水平にもどしても、走った側にとどまる。傾けた向きが変わったときだけ伝えるので、あとからタッチしても動かせる。
   iPhone は、ボタンを押したその場でだけ許可の画面を出せる（startGame の最初で呼ぶ）。許可されないとき・センサーがないときは、タッチで動かす */
const TILT_ON = 8, TILT_OFF = 5, tilt = { roll: 0, seen: -1e9, dir: 0, sent: 0, on: false }, tiltLive = () => performance.now() - tilt.seen < 1500;
function onTilt(e) {
  if (e.beta == null || e.gamma == null) return; const r = Math.PI / 180, b = e.beta * r, g = e.gamma * r, a = (screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : Number(window.orientation) || 0) * r, now = performance.now();   // 「上」の向きを、画面の横方向で見る。縦持ち・横持ちのどちらでも同じ
  const v = Math.asin(C.clamp(Math.cos(b) * Math.sin(g) * Math.cos(a) + Math.sin(b) * Math.sin(a), -1, 1)) / r; tilt.roll += (v - tilt.roll) * (tiltLive() ? .5 : 1); tilt.seen = now; const m = Math.abs(tilt.roll); if (m > TILT_ON) tilt.dir = Math.sign(tilt.roll); else if (m < TILT_OFF) tilt.dir = 0;
}
async function tiltReady() { if (!COARSE.matches || typeof window.DeviceOrientationEvent === 'undefined') return; const D = window.DeviceOrientationEvent; if (typeof D.requestPermission === 'function') { try { if (await D.requestPermission() !== 'granted') return; } catch (e) { return; } } if (!tilt.on) { tilt.on = true; window.addEventListener('deviceorientation', onTilt); } }
const stepTilt = () => { if (!steering) { tilt.sent = 0; return; } const d = tiltLive() ? tilt.dir : 0; if (d !== tilt.sent) { tilt.sent = d; if (d) scene.steer(d); } };

/* スマッシュを打った瞬間の音・振動・集中線（#tt-fx。中心はボールの位置）と、大きな文字（#tt-smash）。文字は CSS だけで、現れてから消えるまで止まらずに動き、次の「決まった！」と重なって入れ替わる */
const fxOff = () => ['tt-fx', 'tt-smash'].forEach(id => $(id).classList.remove('on')); ['tt-fx', 'tt-smash'].forEach(id => $(id).addEventListener('animationend', e => { if (e.animationName === id || e.animationName === `${id}-calm`) $(id).classList.remove('on'); }));
const smashFading = () => { const a = $('tt-smash').getAnimations ? $('tt-smash').getAnimations()[0] : null; return !a || !$('tt-smash').classList.contains('on') || a.currentTime >= 930; };   // 文字が消え始めたか。次の文字は、ここから重ねて出す
function boom(foe = false) { $('tt-smash').classList.toggle('foe', foe); again($('tt-smash'), 'on'); const r = scene.ballAt(), el = $('tt-fx'); el.style.setProperty('--x', `${r.x.toFixed(0)}px`); el.style.setProperty('--y', `${r.y.toFixed(0)}px`); again(el, 'on'); SND.hit(1.8); SND.smash(); buzz([90, 30, 140]); }

/* ── 1点 ── 正解して、ボールが来る位置へ動けていれば打ち返す。速く答えるほど多くたまるパワーが C.FULL になると得点。誤答・時間切れ・とどかないときは空振りで失点。返す値：得点した側（0 あなた、1 タコ） */
async function rally() {
  scene.head(); board(0); const rage = C.isRage(S); scene.octo.rage(rage);
  if (rage && !game.raged) { game.raged = true; scene.view('octo', true); SND.rage(); scene.shake(.18); buzz([40, 40, 120]); say('rage', 1500); await callTap(L10('タコが本気だ！', 'The octopus is serious now!'), 'card foe', 1700, L().like ? L10('ボールが速くなる！', 'The ball gets faster!') : L10('ボールが速くなる。似た札に注意！', 'The ball gets faster. Watch out for similar cards!')); }
  for (let n = 0, power = 0, next = null; ;) {
    const q = await quiz(next), T = C.flyTime(L(), n, rage), c = C.side() * C.STAND; panel(false); let here = false, got = false; const tip = q.ok && game.tips < 2; if (q.ok && !q.smash && power + C.SPEEDS[q.sp].power < C.FULL) next = nextQuiz(q.six, q.k); say(q.ok ? 'hit' : 'smash', 1200);
    if (!q.ok) scene.octoSmash(() => { boom(true); }, SND.crash, () => { here = true; });
    else scene.octoHit(q.k, c, T, q.smash, () => { SND.hit(1.1); buzz(20); if (n && !tip) pop(L10('タコが打ち返した！', 'The octopus hit it back!')); }, SND.bounce, g => { here = true; got = g; });
    if (tip) { const stay = scene.me.x * c > 0; if (!stay) game.tips++; pop(stay ? L10('光った側にいるので、そのままでOK！', 'You’re already on the glowing side. Stay there!') : tiltLive() ? L10('スマホを光った側へ傾けて走ろう！', 'Tilt your phone to the glowing side and run!') : COARSE.matches ? L10('光った側をタッチして走ろう！', 'Tap the glowing side and run!') : L10('光った側へ！　← → キーか、クリック', 'To the glowing side!　← → keys or click'), 'green tip', 2300); }
    if (q.ok) steering = true; await wait(90); scene.view('court'); await until(() => scene.B.toMe); await until(() => here || scene.remain() < .16); SND.swing(); await until(() => here); steerOff();
    if (!q.ok) await until(smashFading);
    if (!got) { if (next) D.again(next.n); game.whiff++; game.streak = 0; shout(q.ok ? L10('とどかない！', 'Can’t reach it!') : L10('空振り！', 'A miss!'), 'out', 1500, L10('タコの得点', 'Point: octopus')); cheer('bad', 2); playFile('crowd-disappointment', .4); await wait(1500); return 1; }
    n++; power = q.smash ? C.FULL : power + C.SPEEDS[q.sp].power; game.streak++; game.best = Math.max(game.best, game.streak); const last = power >= C.FULL, p = C.returnTo(scene.O.x, last); let down = false; SND.hit(1.25); buzz(35); board(power);
    if (!last) {   // まだ FULL に届かない：返球は高く上がり、落ちてくる前に次の出題。次に答えたラケットで、タコが打ち返す（受け止めない）
      const T2 = 1.05 - n * .04; scene.meHit(p, T2, () => { }, true); scene.go(p.x, p.z, T2 * .8); await wait(160); say('back'); cheer(C.leftHits(power).max === 1 ? 'near' : 'good', 2); pop(leftText(power), 'gold'); scene.joy(.4); await until(() => scene.B.mode === 'hang' || scene.remain() < .45); continue;
    }
    const D2 = q.smash ? .2 : .9; if (q.smash) boom(); scene.meHit(p, D2, () => { down = true; }, false, q.smash); await wait(q.smash ? 10 : 120); scene.go(scene.O.x + (p.x - scene.O.x) * .5, scene.O.z + (p.z - scene.O.z) * .5, D2 * .85); scene.octo.act('miss', { dir: Math.sign(p.x - scene.O.x) || 1 }); SND.slip(); say('miss'); await until(() => down); if (q.smash) SND.crash(); else SND.bounce(); scene.passBy(p, q.smash); if (q.smash) { scene.joy(1); await until(smashFading); }
    game.winners++; scene.joy(1); playFile('applause', .6); shout(L10('決まった！', 'That’s in!'), 'go', 1500, q.smash ? L10('スマッシュで一発得点！', 'A winner with a smash!') : L10(`${n}回の返球で得点`, `You score after ${n} returns`)); cheer('point', 3); await wait(850); return 0;
  }
}
/* 試合の前の紹介：タコの正面 → プレイヤーの正面 → コート全体。画面をさわるか、スペース・Enter で飛ばせる */
let shown = 0;   // 実際に描いた時間（ミリ秒）。画面が止まっているあいだは進まないので、紹介が見えないまま終わらない
let introOn = false, skipped = false; const skipIntro = () => { if (introOn) skipped = true; };
async function intro() {
  introOn = true; skipped = false; let t0 = shown; const at = ms => until(() => skipped || shown - t0 >= ms), card = (big, cls, sub) => { const el = $('tt-call'); el.className = cls; el.innerHTML = `<div class="big">${big}</div><div class="sub">${sub}</div>`; };   // 名前は、場面が変わるまで出しておく
  const cuts = [
    [500, () => { scene.view('introOcto', true); }], [1900, () => { SND.open(); card(L10('タコ', 'Octopus'), 'card foe', L10('6本のラケットの使い手', 'Wielder of 6 rackets')); say('start', 1700); }],   // ここではポーズをしない（6本を広げるのは、出題のときだけ）
    [900, () => { hush(); scene.octo.act('idle'); scene.view('introMe', true); SND.select(); card(NAME(), 'card', L10('歌を聞いて打ち返す', 'Listens and hits back')); }], [1300, () => { scene.me.act = 'win'; SND.point(); scene.joy(1); }],
    [1300, () => { hush(); scene.me.act = 'ready'; scene.view('court', true); card(L10('試合開始！', 'Play!'), 'relay', L10(`${LEN[opt.len]}・${LABEL[opt.diff]}　4点でゲームを取る`, `${LEN[opt.len]}, ${LABEL[opt.diff]}　4 points win a game`)); }],
  ];
  try { for (const [ms, f] of cuts) { if (skipped) break; f(); t0 = shown; await at(ms); } }
  finally { introOn = false; $('tt-call').className = ''; $('tt-call').innerHTML = ''; hush(); scene.me.act = 'ready'; scene.octo.act('idle'); }
}
$('game-section').addEventListener('pointerdown', e => { if (pausedAt == null && !e.target.closest('button')) skipIntro(); }); document.addEventListener('keydown', e => { if (introOn && pausedAt == null && !e.repeat && (e.key === ' ' || e.key === 'Enter') && !e.target.closest('button')) { e.preventDefault(); skipIntro(); } });
async function match() {
  run++; stepWaits(); S = C.newScore(C.LENGTHS[opt.len].win); D = C.deck(opt.set); steerOff(); fxOff(); Object.assign(game, { live: true, tips: 0, kept: 0, raged: false, answers: [], best: 0, streak: 0, winners: 0, whiff: 0, fastest: null }); asking = null; hush(); $('tt-result').classList.add('hidden'); $('tt-call').innerHTML = $('tt-pop').innerHTML = ''; panel(false); scene.setup(opt.me); board(0);
  await intro();
  for (; ;) {
    const who = await rally(), me = who === 0, before = [...S.p], res = C.point(S, who); hush(); scene.octo.act(me ? 'sad' : 'happy'); scene.me.act = me ? 'win' : 'ready'; if (me) SND.point(); say(me ? 'lose' : 'win', 1700); if (res === 'point') { board(0, who); if (me) { scene.view('point', true); scene.joy(1); scene.confetti(); } else scene.view('octo'); } else { S.p = before; S.p[who] = 3; board(0); S.p = [0, 0]; }
    if (res === 'match') { await finish(me); return; }
    if (res === 'game') { board(0); game.raged = false; scene.octo.rage(false); playFile('big-applause', .7); scene.joy(1); scene.view(me ? 'win' : 'octo', me); if (me) scene.confetti(); await call(me ? L10('ゲームを取った！', 'You win the game!') : L10('ゲームを取られた', 'You lose the game'), me ? 'card' : 'relay', 2300, L10(`ゲーム数　${S.g[0]} − ${S.g[1]}`, `Games ${S.g[0]} − ${S.g[1]}`)); }
    else await callTap(`${C.PT[S.p[0]]} − ${C.PT[S.p[1]]}`, me ? 'card' : 'relay', me ? 1700 : 1300, C.deuce(S) ? L10('デュース！　次の1点で決まり', 'Deuce!　Next point wins') : me ? L10(`${NAME()}の得点`, `Point: ${NAME()}`) : L10('タコの得点', 'Point: octopus'));
    scene.me.act = 'ready'; scene.octo.act('idle'); scene.go(0, C.HOME, .5); scene.head(); scene.view('pose', me); await wait(450);   // プレイヤーの正面からは、切り替えてもどる
  }
}
async function finish(win) {
  scene.octo.rage(false);
  scene.view(win ? 'win' : 'octo', win); scene.me.act = win ? 'win' : 'sad'; scene.octo.act(win ? 'sad' : 'happy'); playFile('big-applause', .9); scene.joy(1); if (win) { SND.win(); buzz([60, 40, 60, 40, 120]); } shout(win ? L10('勝った！', 'You won!') : L10('タコの勝ち', 'The octopus wins'), win ? 'card' : 'relay', 3600, win ? L10('タコの6本のラケットをやぶった！', 'You beat the octopus and its 6 rackets!') : L10('もう一度、ちょうせんしよう', 'Give it another try')); for (let i = 0; i < 4; i++) { if (win) scene.confetti(); scene.joy(1); cheer(win ? 'point' : 'bad', 2, 1300); await wait(950); }
  record(win); showResult(win); game.live = false;
}
function record(win) {
  const took = new Set(), lost = new Set(); game.answers.forEach(a => { if (!opt.met.includes(a.n)) opt.met.push(a.n); (a.ok ? took : lost).add(a.n); }); lost.forEach(n => took.delete(n)); save(); const ka = KA(); if (ka && ka.record && game.answers.length) ka.record({ took: [...took], lost: [...lost] });   // 苦手札：ほかのゲームと共通。同じ歌が2回出たときは、1回でもまちがえたら「取れなかった」
  const rec = readJSON(REC_KEY, {}), key = `${opt.len}-${opt.diff}`, b = rec[key] || { win: 0, play: 0, rally: 0 }; game.newBest = game.best > b.rally; rec[key] = { win: b.win + (win ? 1 : 0), play: b.play + 1, rally: Math.max(b.rally, game.best) }; saveJSON(REC_KEY, rec);
}
const recText = () => { const b = readJSON(REC_KEY, {})[`${opt.len}-${opt.diff}`], w = L10(`${LEN[opt.len]}・${LABEL[opt.diff]}`, `${LEN[opt.len]}, ${LABEL[opt.diff]}`); return b ? L10(`${w}：<b>${b.win}</b>勝${b.play - b.win}敗　最長の連続返球 <b>${b.rally}</b>回`, `${w}: <b>${b.win}</b> won, ${b.play - b.win} lost　Longest rally <b>${b.rally}</b>`) : L10(`${w}：まだ記録がありません`, `${w}: No record yet`); };
const songItem = n => `<li><a href="${n}${L10('', '_en')}.html" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${n}${L10('：', '. ')}${songOf(n).name}</small><span class="uta" lang="ja">${kamiHTML(n, true).join('　')}　${kanaShimo(n)}</span>${songOf(n).en ? `<span class="en">${songOf(n).en}</span>` : ''}</span></a></li>`;
function showResult(win) {
  const A = game.answers, ok = A.filter(a => a.ok).length, miss = [...new Set(A.filter(a => !a.ok).map(a => a.n))], avg = A.reduce((s, a) => s + a.time, 0) / Math.max(1, A.length); panel(false);
  $('tt-result-body').innerHTML = `<p class="tt-outcome ${win ? 'win' : ''}">${win ? L10('あなたの勝ち！', 'You win!') : L10('タコの勝ち', 'The octopus wins')}<small>${win ? L10('タコの6本のラケットをやぶった！', 'You beat the octopus and its 6 rackets!') : L10('もう一度、ちょうせんしよう', 'Give it another try')}</small></p>
    <div class="tt-stats">${[[L10('正解率', 'Accuracy'), `${Math.round(ok / Math.max(1, A.length) * 100)}%${L10('（', ' (')}${ok}/${A.length}${L10('）', ')')}`], [L10('答えの速さ', 'Answer speed'), L10(`平均${avg.toFixed(1)}秒`, `${avg.toFixed(1)}s avg.`)], [L10('最長の連続返球', 'Longest rally'), L10(`${game.best}回`, `${game.best}`)], [L10('あなたの得点', 'Your points'), L10(`${game.winners}点`, `${game.winners}`)], [L10('タコの得点', 'Octopus’s points'), L10(`${game.whiff}点`, `${game.whiff}`)], [L10('ゲーム数', 'Games'), `${S.g[0]} − ${S.g[1]}`]].map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`).join('')}</div><p class="tt-rec">${game.newBest ? L10('連続返球の記録を更新しました。<br>', 'New record for the longest rally!<br>') : ''}${recText()}</p>
    ${game.fastest ? L10(`<h3 class="tt-sub">いちばん速く答えた歌（${game.fastest.time.toFixed(1)}秒）</h3><ul class="tt-missed">${songItem(game.fastest.n)}</ul>`, `<h3 class="tt-sub">Your fastest answer (${game.fastest.time.toFixed(1)}s)</h3><ul class="tt-missed">${songItem(game.fastest.n)}</ul>`) : ''}<h3 class="tt-sub">${miss.length ? L10(`まちがえた歌・時間切れの歌（${miss.length}首）`, `Poems you missed or ran out of time on (${miss.length})`) : L10('まちがえた歌はありません', 'You didn’t miss any poems')}</h3>${miss.length ? `<ul class="tt-missed">${miss.map(songItem).join('')}</ul>` : ''}`;
  const ka = KA(), box = document.createElement('div'); $('tt-result-body').appendChild(box); if (ka && ka.weakBox) ka.weakBox(box, { lang: L10('ja', 'en'), cards: (ns, el) => { el.innerHTML = `<ul class="tt-missed">${ns.map(songItem).join('')}</ul>`; } }); $('tt-result').classList.remove('hidden'); $('tt-result-body').scrollTop = 0; $('tt-again').focus({ preventScroll: true });
}

/* ── 毎フレーム ── */
let lastG = 0, lastReal = 0; function frame(now) {
  if (!looping) return; requestAnimationFrame(frame); const real = now - (lastReal || now); lastReal = now; if (document.hidden || pausedAt != null) { lastG = 0; return; } const g = gnow(), dt = Math.max(0, Math.min(.1, (g - (lastG || g)) / 1000)); lastG = g; shown += dt * 1000; stepWaits(); if (!looping) return;
  if (popAt && g > popAt) { popAt = 0; $('tt-pop').innerHTML = ''; } if (steering && keyDir) scene.steer(keyDir); stepTilt(); stepTimer(); stepKami(); stepView(); scene.draw(dt, view.cur, real); stepSay(g);
}

/* ── スタート画面・開始・終了 ── */
function showStart() { document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.querySelectorAll('.mode-btn').forEach(b => { const on = opt[row.dataset.opt] === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); })); $('tt-diff-hint').textContent = HINT[opt.diff]; $('tt-len-hint').textContent = opt.len === 'one' ? L10('4点取れば勝ち。およそ3分', 'Win with 4 points. About 3 minutes') : L10('2ゲーム取れば勝ち。およそ7分', 'Win with 2 games. About 7 minutes'); $('tt-record').innerHTML = recText(); const w = weakNums().filter(n => opt.set.includes(n)).length; $('tt-setnow').innerHTML = w ? L10(`出題する歌に、<b>苦手札が${w}首</b>入っています`, `The poems include <b>${w} weak card${w > 1 ? 's' : ''}</b>`) : L10('出題する歌に、苦手札は入っていません', 'The poems include no weak cards'); }
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => { const b = e.target.closest('.mode-btn'); if (!b) return; opt[row.dataset.opt] = b.dataset.v; if (row.dataset.opt === 'order') opt.set = pickSet(); save(); showStart(); initAudio(); SND.select(); }));
async function fonts() { try { const w = [...new Set(SONGS.map(x => x.torihuda.replace(/<[^>]+>/g, '')).join(''))].join(''); await Promise.race([Promise.all([document.fonts.load('500 72px "Kaisei HarunoUmi"', w), document.fonts.load('900 60px "Noto Sans JP"', '時雨の百人一首たこテニス')]), new Promise(r => setTimeout(r, 2500))]); } catch (e) { /* 読み込めなくても、ほかの明朝体で出る */ } }   // ラケットの札は絵として描くので、先にフォントを読み込む
let starting = false; async function startGame() {
  if (!SONGS || starting) return; starting = true; initAudio(); const ready = tiltReady(); $('tt-load').textContent = L10('準備しています…', 'Getting ready…'); await ready; await fonts(); await new Promise(r => setTimeout(r, 60));   // 「準備しています」を画面に出してから
  if (!scene) { try { scene = createScene($('tt-canvas'), { reduced: REDUCED }); } catch (e) { console.error(e); starting = false; quit(); $('tt-load').textContent = L10('この端末では3Dの画面を表示できません。', 'This device cannot show the 3D screen.'); return; } }
  await scene.warm(opt.me); starting = false; $('tt-load').textContent = ''; $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); document.body.classList.add('game-active'); window.scrollTo(0, 0); gv.sync();
  view.cur = null; lastG = lastReal = 0; quiet(match()); layout(); if (!looping) { looping = true; requestAnimationFrame(frame); }
}
function quit() { closeQuit(); run++; stepWaits(); asking = null; yomi.stop(); looping = false; hush(); game.live = false; pausedAt = null; pausedTotal = 0; if (ac) ac.resume(); document.body.classList.remove('game-active'); $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); $('tt-result').classList.add('hidden'); window.scrollTo(0, 0); showStart(); }
$('tt-start').addEventListener('click', startGame); $('tt-back').addEventListener('click', quit); $('tt-again').addEventListener('click', () => quiet(match())); wireQuit($('tt-quit'), { text: L10('試合をやめますか？', 'Quit the match?'), now: () => !$('tt-result').classList.contains('hidden'), onQuit: quit, pause, resume });
$('tt-replay').addEventListener('click', () => { if (asking && !asking.done) { yomi.read(asking.n, false); kamiStart(asking.n); } });
document.addEventListener('keydown', e => { if (e.altKey || e.ctrlKey || e.metaKey || !document.body.classList.contains('game-active') || pausedAt != null) return; if (steering) {   // 光る前から押したままのキーでも走る
    const d = { ArrowLeft: -1, ArrowRight: 1, a: -1, d: 1 }[e.key]; if (d) { e.preventDefault(); keyDir = d; scene.steer(d); } } if (asking) { const i = '123456'.indexOf(e.key); if (i >= 0 && !e.repeat) { e.preventDefault(); pick(i); } } });
window.addEventListener('resize', relayout); if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout); $('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#tt-result-body')) e.preventDefault(); }, { passive: false });

/* ── 先に見て覚える ── */
function renderStudy() {
  const list = $('tt-study-list'), ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(L10('ja', 'en')).note : null; list.textContent = ''; const nw = opt.set.filter(n => weak.has(n)).length; if (nw) list.insertAdjacentHTML('beforeend', L10(`<p class="tt-weak-in">このうち${nw}首が、あなたの苦手札です（オレンジの枠）。</p>`, `<p class="tt-weak-in">${nw} of these ${nw > 1 ? 'are your weak cards' : 'is your weak card'} (orange frame).</p>`));
  opt.set.forEach(n => { const card = document.createElement('div'), pair = document.createElement('div'), w = weak.get(n), q = document.createElement('div'), a = document.createElement('div'), p = document.createElement('p'); card.className = 'tt-study-card'; pair.className = 'tt-study-pair'; pair.setAttribute('aria-hidden', 'true'); if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', L10(`<p class="tt-weak-tag"><b>苦手札</b>${note ? note(w.ok, w.recent) : ''}</p>`, `<p class="tt-weak-tag"><b>Weak card</b>${note ? note(w.ok, w.recent) : ''}</p>`)); } q.className = 'tt-sfuda tt-skami'; q.style.setProperty('--n', longest(kamiLines(n))); q.innerHTML = `<p>${kamiHTML(n, true).join('<br>')}</p>`; a.className = 'karuta_card tt-sfuda'; a.appendChild(p); face(p, n); pair.append(a, q); card.appendChild(pair); card.insertAdjacentHTML('beforeend', L10(`<p class="tt-study-uta" lang="ja"><span>${kanaKami(n)}</span>　<span>${kanaShimo(n)}</span></p><p class="tt-study-poet"><a href="${n}${L10('', '_en')}.html" target="_blank" rel="noopener">${n}番　${songOf(n).name}</a></p>`, `<p class="tt-study-uta" lang="ja"><span>${kanaKami(n)}</span>　<span>${kanaShimo(n)}</span></p>${songOf(n).en ? `<p class="tt-study-en">${songOf(n).en}</p>` : ''}<p class="tt-study-poet"><a href="${n}${L10('', '_en')}.html" target="_blank" rel="noopener">${n}. ${songOf(n).name}</a></p>`)); list.appendChild(card); }); if (window.FudaFace) window.FudaFace.fit(list);
}
$('tt-study-btn').addEventListener('click', () => { if (!SONGS) return; initAudio(); SND.select(); $('tt-swap-msg').textContent = ''; document.documentElement.style.overflow = 'hidden'; $('tt-study').showModal(); renderStudy(); $('tt-study-body').scrollTop = 0; }); $('tt-swap').addEventListener('click', () => { opt.set = pickSet(opt.set); save(); renderStudy(); SND.select(); $('tt-swap-msg').textContent = L10('入れ替えました。', 'Poems switched.'); });
$('tt-study-close').addEventListener('click', () => $('tt-study').close()); $('tt-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; showStart(); }); $('tt-study').addEventListener('click', e => { if (e.target === $('tt-study')) $('tt-study').close(); }); $('tt-study-start').addEventListener('click', () => { $('tt-study').close(); startGame(); });

showStart(); gv.sync(); loadData().then(() => { $('tt-start').disabled = $('tt-study-btn').disabled = false; }).catch(e => { console.error(e); $('tt-load').textContent = L10('歌のデータを読み込めませんでした。ページを読み込み直してください。', 'Could not load the poem data. Please reload the page.'); });
if (DEBUG) window.TT = { C, opt, game, view, tilt, get steering() { return steering; }, get S() { return S; }, get scene() { return scene; }, get asking() { return asking; }, start: startGame, pick, answer(ok = true) { if (!asking) return false; const k = asking.six.indexOf(asking.n); pick(ok ? k : (k + 1) % 6); return true; }, run() { if (scene && scene.B.goal) scene.steer(scene.spot()); } };
