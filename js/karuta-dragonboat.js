/* かるたドラゴンボートレース（karuta-dragonboat.html）の画面・音・出題・レースの流れ。
   ほかのファイル：ルールとボートの計算 js/karuta-dragonboat-core.js、操作（傾き・ボタン・キーボード）js/karuta-dragonboat-input.js、
   3D js/karuta-dragonboat-scene.js、選手 js/karuta-dragonboat-figure.js。歌は js/hyakunin.json。
   出題パネル・設定・先に20首を見て覚える・苦手札は、かるたベースボール・かるたラグビーと同じ作り（そのファイルは使わない・変えない）。
   流れ：startGame → playRace（竜の紹介 → カウントダウン → レース → ゴール → 結果）。レースの計算は frame() が毎フレーム進め、出題は quizLoop() が別に回す。
   ?debug で window.DB（テスト用）、?debug&fast=4 で時間を4倍速にできる。 */
import * as C from './karuta-dragonboat-core.js?20261223-11';
import { createInput } from './karuta-dragonboat-input.js?20261223-11';
import { createScene } from './karuta-dragonboat-scene.js?20261223-11';
import { gameViewport } from './game-viewport.js?20261226-03';
import { askMode } from './quiz-ask.js?20261226-01';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search), DEBUG = params.has('debug');
const SPEED = DEBUG ? Math.max(.1, Number(params.get('fast')) || 1) : 1;
const CANCEL = Symbol('cancel');
const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const COARSE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'karuta-dragonboat-opt', REC_KEY = 'karuta-dragonboat-record';
const OPT_DEFAULT = { team: 'panda', diff: 'easy', dist: 'middle', dir: 'kami', kmr: 'off', ctrl: COARSE ? (typeof window.DeviceOrientationEvent !== 'undefined' ? 'tilt' : 'touch') : 'key', sens: 'mid', voice: 'on', vol: 'mid' };
const OPT_VALUES = { team: ['panda', 'lion'], diff: Object.keys(C.CONFIG.difficulty), dist: Object.keys(C.CONFIG.distances), dir: ['kami', 'shimo'], kmr: ['on', 'off'], ctrl: ['tilt', 'touch', 'key'], sens: Object.keys(C.SENS), voice: ['on', 'ear', 'off'], vol: ['off', 'low', 'mid', 'high'] };
function readJSON(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } }
const opt = Object.assign({ ...OPT_DEFAULT }, (() => { const v = readJSON(OPT_KEY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })());
Object.entries(OPT_VALUES).forEach(([k, vs]) => { if (!vs.includes(opt[k])) opt[k] = OPT_DEFAULT[k]; });
const save = () => saveJSON(OPT_KEY, opt);
const D = () => C.CONFIG.difficulty[opt.diff];
const REV = () => opt.dir === 'shimo';

// 言語：英語版 karuta-dragonboat_en.html は <html lang="en">（同じ js。札と歌は日本語のまま）。say(日本語, 英語) で画面の文を選ぶ
const EN = document.documentElement.lang === 'en', LANG = EN ? 'en' : 'ja', say = (ja, en) => (EN ? en : ja), secs = v => `${v}${say('秒', 's')}`;
// 選んだチーム（あなた me・相手 foe）の名前と絵文字
const TEAMS = { panda: { name: say('パンダ', 'Panda'), icon: '🐼', col: '#d42a3c' }, lion: { name: say('ライオン', 'Lion'), icon: '🦁', col: '#2a5cc8' } };
const team = () => { const p = opt.team !== 'lion'; return { me: p ? TEAMS.panda : TEAMS.lion, foe: p ? TEAMS.lion : TEAMS.panda }; };
const LABEL = EN ? { easy: 'Beginner', normal: 'Intermediate', hard: 'Advanced' } : { easy: '初級', normal: '中級', hard: '上級' };
const T = EN ? {
  diffHint: { easy: 'You have 12 seconds to answer. The curves are gentle.', normal: 'You have 9 seconds to answer. There are more curves, and the other team is faster.', hard: 'You have 6.5 seconds to answer. Sharp curves come one after another, and the other team is very fast.' },
  distHint: { short: 'About 1 minute', middle: 'About 1.5 to 2 minutes', long: 'About 2.5 to 3 minutes' },
  ctrlHint: { tilt: 'Tilt your phone left or right to steer.', touch: 'Hold the left or right button on the screen to steer.', key: 'Steer with ← →, change gears with ↑ ↓, turn the dragon’s head with Q and E, and breathe fire with Space.' },
  lead: { kami: 'Look at the upper verse and choose its lower-verse card.', shimo: 'Look at the lower-verse card and choose its upper verse.' }, lead2: 'Answer right to build up energy, then use it for speed or dragon fire.',
  studyNote: { kami: 'Look at the right card (upper verse) and choose the left card (lower verse).', shimo: 'Look at the right card (lower verse) and choose the left card (upper verse).' },
  tag: { kami: 'Upper verse', shimo: 'Lower verse' }, role: { kami: 'Choose the lower verse', shimo: 'Choose the upper verse' },
  zone: ['Very fast', 'Fast', 'Normal'], ok: ['Correct', 'Correct! Fast', 'Correct! Very fast'],
  tilt: { idle: 'Press the button below and try tilting your phone.', ok: 'Tilt works. Straight ahead is where the ball sits in the middle.', denied: 'Tilt is not allowed on this device. You can play with the left and right buttons.', none: 'Tilt is not available on this device. You can play with the left and right buttons.', wait: 'Checking tilt…' },
} : {
  diffHint: { easy: '答える時間は12秒。カーブはゆるやかです。', normal: '答える時間は9秒。カーブが増え、相手が速くなります。', hard: '答える時間は6.5秒。急なカーブが続き、相手はとても速くなります。' },
  distHint: { short: '1分くらい', middle: '1分半から2分くらい', long: '2分半から3分くらい' },
  ctrlHint: { tilt: 'スマホを左右に傾けて曲がります。', touch: '画面の左右のボタンを押している間、曲がります。', key: '← → で曲がり、↑ ↓ でギア、Q・E で竜の首、スペースで炎です。' },
  lead: { kami: '上の句を見て、下の句の札を選びます。', shimo: '下の句の札を見て、上の句を選びます。' }, lead2: '正解してエネルギーをため、ギアと炎で勝負します。',
  studyNote: { kami: '右の札（上の句）を見て、左の札（下の句）を選びます。', shimo: '右の札（下の句）を見て、左の札（上の句）を選びます。' },
  tag: { kami: '上の句', shimo: '下の句' }, role: { kami: '下の句を選ぼう', shimo: '上の句を選ぼう' },
  zone: ['とても速い', '速い', 'ふつう'], ok: ['正解', '正解！速い', '正解！とても速い'],
  tilt: { idle: '下のボタンを押して、スマホを傾けてみてください。', ok: '傾きが使えます。丸が真ん中に来る持ち方が「まっすぐ」です。', denied: '傾きの使用が許可されていません。左右のボタンで遊べます。', none: 'この端末では傾きが使えません。左右のボタンで遊べます。', wait: '傾きを調べています…' },
};
const poemPage = n => `${n}${EN ? '_en' : ''}.html`, poetOf = n => (EN ? songOf(n).name_en : songOf(n).name), noOf = n => say(`${n}番　${poetOf(n)}`, `${n}. ${poetOf(n)}`);

/* ── 歌のデータ ── */
let SONGS = null;
const ALL = Array.from({ length: 100 }, (_, i) => i + 1);
const songOf = n => SONGS[n - 1];
const plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
async function loadData() {
  const r = await fetch('js/hyakunin.json?20261212-01'); if (!r.ok) throw new Error(r.status);
  const d = await r.json();
  SONGS = ALL.map(n => { const s = d[String(n)]; return { n, yomihuda: s.yomihuda, torihuda: s.torihuda, kimariji: s.kimariji || '', name: plain(s.name), name_en: s.name_en || plain(s.name), modern_en: s.modern_en || '' }; });
}
// 歌はすべてひらがな（読み札の表記）。上の句は頭から決まり字の字数を赤い文字に
const kanaLines = n => songOf(n).yomihuda.split('<br>');
const kamiLines = n => kanaLines(n).slice(0, 3), kanaKami = n => kamiLines(n).join('　'), kanaShimo = n => kanaLines(n).slice(3).join('　');
const kanaKamiHTML = n => { const cs = [...kanaKami(n)], k = [...songOf(n).kimariji].length; return `<span class="db-kmr">${cs.slice(0, k).join('')}</span>${cs.slice(k).join('')}`; };
function kamiHTML(n) {
  let k = opt.kmr === 'on' ? [...songOf(n).kimariji].length : 0;
  return kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="db-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }).join('<br>');
}
const longest = ls => Math.max(...ls.map(l => [...l].length));
const face = (p, n) => { const t = songOf(n).torihuda; if (window.FudaFace) window.FudaFace.render(p, t, { vcenter: true, big: true }); else p.innerHTML = t; };

// 出題する20首（ほかのゲームと同じ決め方。「別の20首に入れ替える」まで同じ歌が出る）
const SET_N = C.CONFIG.setSize;
opt.met = Array.isArray(opt.met) ? [...new Set(opt.met.filter(n => ALL.includes(n)))] : [];
const KA = () => window.KarutaAnalysis;
const weakNums = () => { const ka = KA(); return ka && ka.weakList ? ka.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; };
// 新しい20首：苦手札 → まだ出会っていない歌 → 出会った歌 → 今の20首 の順に選ぶ
const newSet = (now = []) => {
  const weak = weakNums(), rest = ALL.filter(n => !now.includes(n) && !weak.includes(n));
  return [...weak, ...C.shuffle(rest.filter(n => !opt.met.includes(n))), ...C.shuffle(rest.filter(n => opt.met.includes(n))), ...C.shuffle(now.filter(n => !weak.includes(n)))].slice(0, SET_N);
};
if (!Array.isArray(opt.set) || opt.set.length !== SET_N || new Set(opt.set).size !== SET_N || !opt.set.every(n => ALL.includes(n))) opt.set = newSet();
save();

/* ── 時計（タブを離れている間は止まる） ── */
let pausedAt = null, pausedTotal = 0, quitAsk = null;   // quitAsk：「やめますか？」を出している間
const gnow = () => ((pausedAt ?? performance.now()) - pausedTotal) * SPEED;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (pausedAt == null) pausedAt = performance.now(); if (ac) ac.suspend(); }
  else { if (pausedAt != null && !quitAsk) { pausedTotal += performance.now() - pausedAt; pausedAt = null; } if (ac && opt.vol !== 'off') ac.resume(); }
});

/* ── 音（Web Audio で作る。拍手と竜の炎だけ音のファイル） ── */
const VOL = { off: 0, low: .2, mid: .48, high: .9 };
let ac = null, master = null, noiseBuf = null, files = null;
function initAudio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC(); master = ac.createGain(); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; lim.attack.value = .004; lim.release.value = .2; const out = ac.createGain(); out.gain.value = .62; master.connect(lim); lim.connect(out); out.connect(ac.destination);   // 音が重なっても割れないように
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
  master.gain.value = VOL[opt.vol];
  if (!files && opt.vol !== 'off') { files = {}; [['applause', '20261214-01'], ['big-applause', '20261214-01'], ['dragon-fire', '20261223-01'], ['charge', '20261223-01']].forEach(([f, v]) => fetch(`sound/${f}.mp3?${v}`).then(r => r.arrayBuffer()).then(a => ac.decodeAudioData(a)).then(b => { files[f] = b; }).catch(() => {})); }
}
const soundOn = () => ac && opt.vol !== 'off' && !document.hidden;
function playFile(f, vol = .8) { if (!soundOn() || !files || !files[f]) return null; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = files[f]; g.gain.value = vol; s.connect(g); g.connect(master); s.start(); return { s, g }; }
const fadeOut = (p, sec = .2) => { if (p && ac) { p.g.gain.setTargetAtTime(0, ac.currentTime, sec / 3); try { p.s.stop(ac.currentTime + sec * 2); } catch (e) { /* もう終わっている */ } } };
let fireSnd = null;
function tone(freq, dur, { type = 'square', vol = .12, at = 0, to = null } = {}) {
  if (!soundOn()) return;
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02);
}
function noise(dur, { vol = .2, at = 0, freq = 1200, q = .8, to = null, attack = .005, type = 'bandpass' } = {}) {
  if (!soundOn()) return;
  const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q; if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + .02);
}
function drum(f = 95, vol = .5, at = 0) {
  if (!soundOn()) return;
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f * 1.8, t); o.frequency.exponentialRampToValueAtTime(f, t + .07);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.001, t + .4); o.connect(g); g.connect(master); o.start(t); o.stop(t + .44); noise(.06, { vol: vol * .6, at, freq: 700, type: 'lowpass' });
}
const SEA = .68;   // 波と水音の大きさ
// 波の音（ずっと流れる）：低くうねる海の音・速さに合わせて強くなる船の水音・応援席の歓声
let sea = null;
function seaStart() {
  if (sea || !ac) return;
  const n = ac.sampleRate * 7, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0); let p = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; p = p * .92 + w * .08; d[i] = p * 2.4 + w * .22; }
  const f = Math.floor(ac.sampleRate * .4); for (let i = 0; i < f; i++) { const t = i / f; d[i] = d[i] * t + d[n - f + i] * (1 - t); }   // つなぎ目をなめらかに
  const line = (type, freq, q, rate) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = buf; s.loop = true; s.loopEnd = (n - f) / ac.sampleRate; s.playbackRate.value = rate; b.type = type; b.frequency.value = freq; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(master); s.start(0, Math.random() * 5); return { b, g }; };
  sea = { low: line('lowpass', 520, .3, .8), surf: line('bandpass', 1500, .4, 1), wash: line('bandpass', 1100, .5, 1.15), crowd: line('bandpass', 1050, .6, .9) };
}
function seaStep(on) {   // 読み上げの間は、波・声援・こぐ音を小さく
  if (!sea) return; const t = ac.currentTime, k = gnow() / 1000, set = (p, v, c = .15) => p.setTargetAtTime(v, t, c), m = R && R.me, v = on && m ? Math.max(0, m.v) : 0, q = voice ? .5 : 1;
  // うねり：周期のちがう波を重ねて、ザザーンと寄せては返す
  const a = Math.max(0, Math.sin(k * .95)) ** 2, b = Math.max(0, Math.sin(k * .61 + 1.9)) ** 2, sw = Math.min(1, a * .75 + b * .7), pull = m && on ? C.pushOf(m.phase) : 1;
  set(sea.low.g.gain, on ? (.8 + sw * .75) * SEA * q : 0); set(sea.surf.g.gain, on ? (.17 + sw * .7) * SEA * q : 0); set(sea.surf.b.frequency, 900 + sw * 1500);
  set(sea.wash.g.gain, v * .075 * SEA * q * (.65 + .35 * pull), .06); set(sea.wash.b.frequency, 800 + v * 130);
  const c = on && scene ? Math.max(0, 1 - scene.crowdNear() / 75) : 0; set(sea.crowd.g.gain, c * q * (.3 + (R && R.me.spurt ? .25 : 0)), .3);
}
const SND = {
  select: () => tone(1320, .05, { vol: .08 }), tick: () => tone(1760, .03, { vol: .06 }),
  ok: () => { tone(988, .07, { vol: .1 }); tone(1319, .07, { vol: .1, at: .07 }); tone(1976, .14, { vol: .08, at: .14 }); }, ng: () => { tone(160, .3, { vol: .12 }); noise(.5, { vol: .2, freq: 500, to: 200, at: .1 }); }, late: () => tone(220, .22, { vol: .08, type: 'triangle' }),
  splash: r => noise(.7 + r * .12, { vol: .22 + r * .08, freq: 900, to: 3000, q: .5, attack: .03 }),
  count: () => { drum(120, .6); tone(660, .16, { vol: .12, type: 'triangle' }); },
  gun: () => { noise(.09, { vol: 1, freq: 1800, q: .3 }); noise(.7, { vol: .45, freq: 500, to: 120, q: .5 }); tone(140, .2, { type: 'sine', vol: .6, to: 45 }); },
  stroke: (n, t) => { const q = voice ? .5 : 1; drum(n % 2 ? 84 : 104, (t ? .55 : .34) * q); if (t) drum(150, .28 * q, .13); noise(.24, { vol: (t ? .15 : .09) * q, freq: 1300, to: 2400, q: .7, attack: .05 }); },
  orb: () => { if (playFile('charge', 1.4)) return; tone(1175, .16, { type: 'sine', vol: .22 }); tone(2350, .12, { type: 'sine', vol: .08, at: .02 }); },
  overtake: () => { [0, .12, .24].forEach((a, i) => drum(110 + i * 15, .5, a)); noise(1.4, { vol: .22, freq: 1100, q: .4, attack: .15 }); }, passed: () => drum(70, .5),
  draft: () => noise(.9, { vol: .3, freq: 500, to: 2200, q: 1.2, attack: .25 }), dolphin: () => { [0, .16, .3].forEach((a, i) => tone(2400 + i * 260, .11, { type: 'sine', vol: .07, at: a, to: 3500 + i * 300 })); noise(.6, { vol: .2, freq: 1600, at: .1 }); },
  spurt: () => { [0, .11, .22, .33, .44, .55, .66].forEach((a, i) => drum(100 + i * 8, .4 + i * .05, a)); },
  // 炎：吹く・当たる・ねらわれる・水で消す・助かる
  breath: () => { fadeOut(fireSnd); fireSnd = playFile('dragon-fire', 1.5); if (!fireSnd) noise(1.2, { vol: .75, freq: 420, to: 1500, q: .5, attack: .06 }); },
  burn: () => { noise(.8, { vol: .8, freq: 700, to: 90, q: .4 }); tone(120, .5, { type: 'sine', vol: .6, to: 36 }); noise(1.6, { vol: .4, freq: 700, to: 2600, q: .4, at: .25, attack: .2 }); },
  hit: () => { [0, .1, .2, .3].forEach((a, i) => drum(105 + i * 14, .5, a + .15)); noise(1.6, { vol: .25, freq: 1000, q: .4, attack: .15, at: .15 }); }, alarm: () => [0, .3, .6].forEach(a => { tone(880, .12, { vol: .11, at: a }); tone(622, .14, { vol: .11, at: a + .13 }); }),
  quench: () => { fadeOut(fireSnd); noise(1.3, { vol: .6, freq: 3200, to: 900, q: .4, attack: .02 }); }, recover: () => { drum(95, .45); drum(120, .5, .14); },
  gate: () => { drum(125, .5); drum(150, .5, .11); noise(.9, { vol: .3, freq: 700, to: 2800, q: .5, attack: .12 }); }, pass: () => noise(.5, { vol: .2, freq: 700, to: 1800, q: .6, attack: .1 }),
  wall: p => { tone(p ? 190 : 120, .16, { type: 'triangle', vol: .5, to: p ? 90 : 60 }); tone(75, .28, { type: 'sine', vol: .6, to: 40 }); noise(.35, { vol: .4, freq: p ? 900 : 500, to: 200, q: .6 }); },
  buoy: () => { tone(110, .2, { type: 'sine', vol: .5, to: 60 }); noise(.3, { vol: .3, freq: 600, q: .6 }); }, bump: () => { tone(90, .16, { type: 'sine', vol: .4, to: 50 }); noise(.12, { vol: .2, freq: 300 }); },
  full: () => { drum(110, .5); drum(145, .55, .13); noise(.8, { vol: .3, freq: 340, to: 900, q: .7, attack: .08 }); },
  gear: (g, up) => { drum([0, 90, 115, 145][g], .55); if (up) { drum([0, 90, 115, 145][g], .45, .1); noise(.5 + g * .15, { vol: .12 + g * .07, freq: 500, to: 1200 + g * 500, q: .8, attack: .1 }); } },
  neck: () => { tone(300, .09, { type: 'triangle', vol: .13, to: 380 }); noise(.3, { vol: .07, freq: 700, to: 1100, q: 2, attack: .1 }); },
  roar: () => { noise(2.6, { vol: .28, freq: 900, q: .35, attack: .15 }); noise(2.2, { vol: .16, freq: 2200, q: .5, attack: .3 }); },
  win: () => { [0, .14, .28, .42, .5, .58, .66, .8].forEach((a, i) => drum(95 + i * 8, .45 + i * .03, a)); SND.roar(); },
  lose: () => { drum(75, .5); drum(62, .5, .35); },
};

/* 読み上げ（競技かるたの読手の声 sound/d_001〜100.mp3）。上の句の終わりと下の句の始まり（1/100 秒）は、ファイルの無音の部分を測った値。
   出題が上の句なら上の句だけ、下の句なら下の句だけを流す（答えのほうは流さない） */
const KAMI_END = [662, 714, 684, 706, 690, 680, 658, 652, 694, 680, 638, 668, 662, 660, 608, 672, 656, 660, 666, 682, 664, 638, 690, 692, 630, 646, 638, 658, 676, 680, 586, 658, 664, 656, 688, 668, 694, 658, 658, 686, 662, 684, 664, 652, 662, 678, 674, 660, 648, 622, 660, 642, 640, 668, 652, 642, 692, 656, 658, 672, 676, 682, 652, 588, 618, 664, 682, 618, 636, 670, 664, 692, 648, 652, 684, 620, 660, 648, 628, 634, 652, 656, 636, 626, 658, 596, 656, 672, 654, 646, 640, 652, 650, 656, 652, 636, 638, 648, 674, 698], SHIMO_AT = [850, 866, 856, 892, 888, 914, 842, 810, 864, 872, 818, 872, 854, 876, 786, 868, 876, 854, 884, 856, 842, 834, 878, 898, 856, 822, 822, 836, 864, 826, 800, 860, 882, 830, 832, 808, 844, 810, 782, 902, 822, 826, 786, 818, 826, 808, 814, 888, 864, 842, 836, 824, 824, 850, 886, 804, 858, 864, 820, 834, 830, 852, 828, 778, 824, 840, 814, 818, 808, 858, 828, 860, 782, 838, 856, 812, 834, 866, 824, 822, 856, 856, 820, 810, 844, 804, 842, 878, 798, 800, 830, 828, 828, 824, 820, 812, 860, 832, 870, 904];
// 出題のモード：ふつう・音のみ・音なし（js/quiz-ask.js）
const quizAsk = askMode({ quiz: 'db-quiz', body: 'db-qbody', opt, heard: () => !!ac && opt.vol !== 'off', now: () => gnow(), layout: () => layout(), song: n => songOf(n), rev: () => REV(), slim: true });
const vbuf = new Map(); let voice = null, voiceTok = 0;
function loadVoice(n) {
  if (!ac || opt.voice === 'off' || opt.vol === 'off') return null; if (!vbuf.has(n)) { if (vbuf.size > 4) vbuf.delete(vbuf.keys().next().value); vbuf.set(n, fetch(`sound/d_${String(n).padStart(3, '0')}.mp3?v=20260527`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => ac.decodeAudioData(a)).catch(() => { vbuf.delete(n); return null; })); } return vbuf.get(n);
}
async function readSong(n) {
  stopVoice(); quizAsk.show(n); const tok = ++voiceTok, b = await loadVoice(n); if (!b && tok === voiceTok) quizAsk.lost(n); if (!b || tok !== voiceTok || !soundOn()) return; const s = ac.createBufferSource(), g = ac.createGain(), from = REV() ? SHIMO_AT[n - 1] / 100 - .08 : 0, len = REV() ? b.duration - from : KAMI_END[n - 1] / 100 + .15;
  s.buffer = b; g.gain.value = 1.7; s.connect(g); g.connect(master); s.start(0, from, len); voice = { s, g }; s.onended = () => { if (voice && voice.s === s) voice = null; };
}
function stopVoice() { voiceTok++; quizAsk.full(); if (!voice) return; const v = voice; voice = null; try { v.g.gain.setTargetAtTime(0, ac.currentTime, .04); v.s.stop(ac.currentTime + .2); } catch (e) { /* もう止まっている */ } }

/* ── 動き（tween）。やめると、待っているものは CANCEL で止まる ── */
let run = 0;
const tweens = new Set();
const wait = ms => { const tok = run; return new Promise(res => tweens.add({ t0: gnow(), ms, res, tok })).then(() => { if (tok !== run) throw CANCEL; }); };
function stepTweens() { const now = gnow(); for (const t of [...tweens]) if (t.tok !== run || now - t.t0 >= t.ms) { tweens.delete(t); t.res(); } }

/* ── 画面の大きさ ── */
let scene = null;
const view = { W: 1, H: 1, quiz: null, full: null, cur: null };
function layout() {
  const sec = $('game-section'), W = sec.clientWidth || innerWidth, H = sec.clientHeight || innerHeight, top = $('db-top').offsetHeight + 8, quiz = $('db-quiz'), css = (k, v) => sec.style.setProperty(k, `${Math.round(v)}px`);
  const side = W / H > 1.12 && W >= 520, stack = side && H >= 560, K = C.CONFIG.choices, GAP = W / H > 1.12 && W >= 520 ? (H < 560 ? 4 : 8) : 3, HEAD = quizAsk.h + 26 + 20 + 21 + 16 + 21 + 12;   // 見出し・帯・メッセージ・余白
  quiz.classList.toggle('side', side); quiz.classList.toggle('row', true); quiz.classList.toggle('low', side && !stack);
  let pw = W, ph = 0, qh, cw;
  if (stack) {   // パソコンなど：問題の札は右・答えの札3枚は左に、横1列（ほかの3Dゲームと同じ並び・大きさ）
    pw = Math.min(720, Math.max(400, W * .54)); const inW = pw - 26 - 4 - K * GAP; qh = Math.min(inW / (quizAsk.card * .7 + K * 312 / 438), H - top - 16 - HEAD - 38, quizAsk.cap(260)); cw = qh * 312 / 438; ph = qh + HEAD + 38;
  } else {   // 問題の札と答えの札3枚を、同じ高さで横に並べる
    if (side) pw = Math.min(640, Math.max(320, W * .6));
    const inW = pw - (side ? 22 : 10) - 4 - K * GAP, inH = side ? H - top - 12 - 104 - quizAsk.h : Math.min(H * .36, 270);
    qh = Math.min(inW / (quizAsk.card * .7 + K * 312 / 438), inH, 270); cw = qh * 312 / 438; ph = qh + (side ? 104 + quizAsk.h : HEAD + 14);
  }
  css('--pw', pw); css('--ph', ph); css('--qh', Math.floor(qh)); css('--cw', Math.floor(cw)); css('--gap', GAP);
  if (window.FudaFace) window.FudaFace.fit($('db-choices'));
  const fx = $('db-fx'); if (fx.width !== W || fx.height !== H) { fx.width = W; fx.height = H; }
  view.W = W; view.H = H + gv.ext(); view.full = { x: 0, y: 0, w: W, h: H };
  view.quiz = side ? { x: 0, y: top, w: W - pw - 16, h: H - top } : { x: 0, y: top, w: W, h: Math.max(90, H - top - ph) };
  if (!view.cur) view.cur = { ...view.full };
  const v = view.quiz, el = $('db-view'); css('--vx', v.x); css('--vy', v.y); css('--vw', v.w); css('--vh', v.h); el.classList.toggle('wide', v.w > v.h * 1.3);
  if (scene) scene.size(W, view.H);
}
const panelOpen = () => !$('db-quiz').classList.contains('away');
function stepView() { const want = panelOpen() ? view.quiz : view.full, c = view.cur; ['x', 'y', 'w', 'h'].forEach(k => { c[k] += (want[k] - c[k]) * .1; }); }
const gv = gameViewport({ relayout: () => relayout(), bg: '#8fd0ea', canvas: '#db-canvas', panels: { '#db-quiz': '#f6ecd8' }, fills: ['#db-result', '#db-ask'] });
function syncViewport() { gv.sync(); }

/* ── 文字の演出・スピードの線 ── */
async function call(big, cls, ms, sub = '') {
  const el = $('db-call'); el.className = cls; el.innerHTML = `<div class="big">${big}</div>${sub ? `<div class="sub">${sub}</div>` : ''}`;
  const b = el.querySelector('.big'), max = $('db-view').clientWidth * .94; if (b.scrollWidth > max) b.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(b).fontSize) * max / b.scrollWidth)}px`;
  const mine = el.firstChild; try { await wait(ms); } finally { if (el.firstChild === mine) { el.className = ''; el.innerHTML = ''; } }
}
let popTimer = 0;
function pop(text, cls = '') { $('db-pop').innerHTML = `<span class="${cls}">${text}</span>`; clearTimeout(popTimer); popTimer = setTimeout(() => { $('db-pop').innerHTML = ''; }, 1250); }
const again = (el, cls = 'pop') => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
let fxOn = false;
function drawFx(dt) {
  const cv = $('db-fx'), g = cv.getContext('2d'), m = R && R.me, k = !REDUCED && m && game.live ? Math.max(m.gear > 2 ? .85 : 0, m.dash > 0 ? .55 : 0) : 0;
  if (!k && !fxOn) return; g.clearRect(0, 0, cv.width, cv.height); fxOn = k > 0; if (!k) return;
  const c = view.cur, x = c.x + c.w / 2, y = c.y + c.h * .42, r = Math.hypot(c.w, c.h) * .6; g.save(); g.beginPath(); g.rect(c.x, c.y, c.w, c.h); g.clip(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.globalAlpha = .42 * k;
  for (let i = 0; i < 30; i++) { const a = Math.random() * 6.283, q = r * (.55 + Math.random() * .3); g.beginPath(); g.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.stroke(); } g.restore();
}

/* ── 出題（レースと別に回る） ── */
let R = null, asking = null, timer = null, lastTick = 0;
const game = { live: false, closing: false, deck: null, asked: [], answers: [], stats: null, strokes: 0, rank: 0, pads: false, method: 'key', final: false, slow: 1 };
function showQuestion(n) {
  const q = $('db-question'); q.classList.toggle('shimo', REV());
  if (REV()) { let f = q.querySelector('.db-qfuda'); if (!f) { f = document.createElement('div'); f.className = 'karuta_card db-qfuda'; f.innerHTML = '<p></p>'; q.prepend(f); } $('db-kami').innerHTML = ''; face(f.querySelector('p'), n); }
  else { $('db-kami').innerHTML = kamiHTML(n); q.style.setProperty('--n', longest(kamiLines(n))); }
  let t = q.querySelector('.tag'); if (!t) { t = document.createElement('span'); t.className = 'tag'; q.appendChild(t); } t.textContent = T.tag[opt.dir];
  q.classList.remove('empty'); again(q);
}
function renderChoices(nums) {
  const box = $('db-choices'); box.innerHTML = '';
  nums.forEach((n, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.n = n; b.innerHTML = '<p></p>'; b.setAttribute('aria-label', `${i + 1}：${REV() ? kanaKami(n) : kanaShimo(n)}`);
    if (REV()) { b.className = 'db-choice db-ckami'; b.style.setProperty('--n', longest(kamiLines(n))); b.querySelector('p').innerHTML = kamiHTML(n); } else { b.className = 'db-choice karuta_card'; face(b.querySelector('p'), n); }
    // 左右のボタンを押したままでも答えられるように、click ではなく pointerdown で受ける（click は2本目の指では来ないことがある）
    b.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); pick(n); }); b.addEventListener('click', () => pick(n)); box.appendChild(b);
  });
}
function markChoices(correct, picked) {
  $('db-choices').querySelectorAll('.db-choice').forEach(b => {
    const n = Number(b.dataset.n); b.disabled = true;
    if (n === correct && picked === correct) { b.classList.add('ok'); b.insertAdjacentHTML('beforeend', `<span class="db-stamp">${say('正解', 'Correct')}</span>`); } else b.classList.add(n === correct ? 'answer' : n === picked ? 'ng' : 'dim');
  });
}
function ask(nums, correct, lim) { renderChoices(nums); return new Promise(res => { asking = { res, correct }; timer = { t0: gnow(), lim }; }); }
function settle(r) { if (!asking) return; const a = asking; asking = null; if (timer) timer.stop = (gnow() - timer.t0) / 1000; a.res(r); }
function pick(n) { if (asking) settle({ pick: n, time: (gnow() - timer.t0) / 1000 }); }
function stepTimer() {
  const el = $('db-timer'), bar = $('db-bar'); if (!bar.firstChild) bar.innerHTML = `<i style="--w:34%">${T.zone[0]}</i><i style="--w:28%">${T.zone[1]}</i><i style="--w:38%">${T.zone[2]}</i><b></b>`;
  if (!timer) { el.textContent = ''; bar.style.setProperty('--p', 0); return; }
  const e = timer.stop ?? (gnow() - timer.t0) / 1000, left = Math.max(0, timer.lim - e), p = Math.min(1, e / timer.lim);
  el.textContent = secs(left.toFixed(1)); el.className = `${left < 3 ? 's1' : ''}${timer.stop != null ? ' stop' : ''}`; bar.classList.toggle('stop', timer.stop != null); bar.style.setProperty('--p', p);
  [.34, .62, 2].forEach((z, i) => bar.children[i].classList.toggle('past', p > z));
  if (timer.stop == null) { const s = Math.ceil(left); if (left > 0 && s <= 3 && s !== lastTick) SND.tick(); lastTick = s; if (e >= timer.lim) settle({ pick: null, time: timer.lim }); }
}
function leap() { game.dolphinAt = R.time; scene.dolphins(Math.random() < .5 ? 1 : -1); SND.dolphin(); }
async function quizLoop() {
  const S = game.stats; $('db-role').textContent = T.role[opt.dir];
  while (!game.closing) {
    const n = game.nextN, lim = D().limit, me = R.me; showQuestion(n); $('db-msg').innerHTML = ''; readSong(n);
    const tok = run, r = await ask(C.choicesFor(n, opt.set), n, lim); if (tok !== run) throw CANCEL; stopVoice(); if (r.abort || game.closing) return;
    const ok = r.pick === n; game.asked.push(n); game.answers.push({ n, ok }); S.q++; markChoices(n, r.pick);
    if (ok) {
      S.ok++; S.times.push(r.time); const a = C.answerOk(me, r.time, lim); SND.ok(); SND.splash(a.rank); scene.splash(0, a.rank); if (a.rank === 2) S.full++;
      if (C.quench(R)) { SND.quench(); scene.quench(); pop(say('水しぶきで炎を消した', 'Your splash put out the fire!'), 'gold'); }
      $('db-msg').innerHTML = `<b class="ok">${T.ok[a.rank]}</b>　${secs(r.time.toFixed(1))}　${say('エネルギー＋', 'Energy +')}${Math.round(a.gain * 100)}%`; if (a.full) onFull();
    } else {
      if (r.pick == null) { C.answerLate(me); SND.late(); $('db-msg').innerHTML = say('<b class="ng">時間切れ</b>　緑の枠が正解です', '<b class="ng">Time’s up</b>　The green one is right'); } else { C.answerNg(me); SND.ng(); R.rival.chance = true; pop(say('リズムが乱れた', 'Lost the rhythm'), 'bad'); $('db-msg').innerHTML = say('<b class="ng">ちがいます</b>　緑の枠が正解です', '<b class="ng">Not that one</b>　The green one is right'); }
      game.deck.again(n); if (!S.missed.includes(n)) S.missed.push(n);
    }
    if (ok && me.combo >= 5 && me.combo % 5 === 0) { leap(); pop(say(`${me.combo}連続正解　イルカも応援`, `${me.combo} in a row! Dolphins cheer`), 'gold'); }
    game.nextN = game.deck.next(); loadVoice(game.nextN);   // 次の歌の声を先に読み込んでおく
    hudCombo(); await wait(ok ? 750 : 1700);
  }
}
const buzz = p => { try { if (navigator.vibrate && opt.vol !== 'off') navigator.vibrate(p); } catch (e) { /* 振動がなくても遊べる */ } };
function onFull() { if (game.fullAt && R.time - game.fullAt < 9 && R.me.shots === game.fullShots) return; game.fullAt = R.time; game.fullShots = R.me.shots; SND.full(); buzz([40, 30, 40]); scene.full(0); pop(say('満タン　炎が吹ける', 'Full! Fire is ready'), 'gold'); }

// ギア・竜の首・炎（画面のボタンか、↑↓・Q E・スペース）
const driving = () => R && game.live && !game.final;
function shift(g) { if (!driving()) return; const was = R.me.gear; if (g > was && R.me.energy < .02) { pop(say('エネルギーが足りない', 'Not enough energy'), 'bad'); return; } if (C.setGear(R.me, g)) { SND.gear(R.me.gear, g > was); if (g > was) scene.gear(0, R.me.gear); buzz(20); } }
function turn(dir) { if (!driving()) return; C.turnNeck(R.me, dir); SND.neck(); buzz(15); }
function fire() { if (!driving()) return false; const m = R.me; if (C.breathe(m)) { SND.breath(); buzz(120); return true; } if (!m.breath && !m.sink && m.energy < 1) pop(say('満タンになると吹ける', 'You need full energy')); return false; }
/* 炎のボタンは、上から見た図をかねる：真ん中が自分・扇が竜の向いている方（45度の幅）・絵文字が相手のいる方 */
function hudFire() {
  const m = R.me, t = C.sight(m, R.cpu), el = $('db-fire'), full = m.energy >= 1, hit = !t.turn, far = t.far > C.CONFIG.fire.range, r = 31 + Math.min(1, t.far / 34) * 7;
  el.style.setProperty('--n', `${(m.neck * 180 / Math.PI).toFixed(1)}deg`); $('db-foe').setAttribute('transform', `translate(${(Math.sin(t.a) * r).toFixed(1)} ${(-Math.cos(t.a) * r).toFixed(1)})`);
  const c = `${full ? 'full' : ''}${hit ? ' lock' : ''}${full && hit && !R.cpu.guard && !R.cpu.sink ? ' ok' : ''}${m.breath ? ' busy' : ''}`; if (el.className !== c) el.className = c;
  text('db-fire-s', m.breath ? say('発射', 'Fire!') : !full ? `${Math.floor(m.energy * 100)}%` : far ? say('遠い', 'Too far') : R.cpu.sink || R.cpu.guard ? say('待とう', 'Wait') : hit ? say('今だ', 'Now!') : say('首を回そう', 'Turn'));
  document.querySelectorAll('#db-gear button').forEach(b => { const on = Number(b.dataset.g) === m.gear; if (b.classList.contains('on') !== on) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } });
}

/* ── 上の表示 ── */
function hudCombo() { const c = R.me.combo, el = $('db-combo'), s = c >= 2 ? say(`${c}連続正解`, `${c} in a row`) : ''; if (el.textContent !== s) { el.textContent = s; if (s) again(el); } }
function setupHud() {
  $('db-track').innerHTML = R.course.gates.map(g => `<i style="left:${g.s / R.course.dist * 100}%"></i>`).join('') + `<b class="cpu">${team().foe.icon}</b><b class="me">${team().me.icon}</b>`; $('db-foe').querySelector('text').textContent = team().foe.icon; $('db-foe').querySelector('circle').style.fill = team().foe.col; game.rank = 0; $('db-pop').innerHTML = ''; hudCombo(); hud();
}
const text = (id, s) => { const el = $(id); if (el.dataset.t !== s) { el.dataset.t = s; el.innerHTML = s; } };
function hud() {
  hudFire();
  const { me, cpu, course } = R, d = me.s - cpu.s, rk = Math.abs(d) < .25 && game.rank ? game.rank : d >= 0 ? 1 : 2, p = x => Math.max(0, Math.min(1, x.s / course.dist));
  if (rk !== game.rank) { game.rank = rk; const el = $('db-rank'); text('db-rank', say(`${rk}<small>位</small>`, `${rk}<small>${rk === 1 ? 'st' : 'nd'}</small>`)); el.className = `p${rk}`; again(el); if (game.live && !game.final && R.time > 5 && gnow() - (game.rankAt || 0) > 3500 * SPEED) { game.rankAt = gnow(); if (rk === 1) { SND.overtake(); pop(say('逆転', 'Took the lead'), 'gold big'); } else { SND.passed(); pop(say(`${team().foe.name}に抜かれた`, `The ${team().foe.name}s passed you`), 'bad'); } } }
  text('db-left-m', say('ゴールまで ', 'To go: ') + `${Math.ceil(C.remain(R, me))}m`); text('db-clock', secs(R.time.toFixed(1)));
  const tr = $('db-track'); tr.style.setProperty('--p', p(me)); tr.querySelector('.me').style.left = `${p(me) * 100}%`; tr.querySelector('.cpu').style.left = `${p(cpu) * 100}%`;
  text('db-speed', `${Math.max(0, Math.round(me.v * 3.6))}<small>km/h</small>`);
  const g = Math.round(Math.abs(d)), gp = $('db-gap'); text('db-gap', g < 1 ? say('並んでいます', 'Side by side') : d > 0 ? say(`${g}m リード`, `${g}m ahead`) : say(`${team().foe.name}まで ${g}m`, `${g}m behind`)); gp.className = g < 1 ? '' : d > 0 ? 'lead' : 'behind';
  // 次の鳥居の外側にいるときは、どちらへ曲がればよいかを出す
  const ng = course.gates[me.gate], far = ng ? ng.s - me.s : 1e9, go = game.live && !game.final && far < 60 && Math.abs(ng.d - me.d) > C.gateRoom(ng) - .5 ? (ng.d > me.d ? 'r' : 'l') : ''; const gd = $('db-guide'); if (gd.className !== go) { gd.className = go; gd.innerHTML = go === 'r' ? say('鳥居は右 ▶', 'Gate ▶') : go === 'l' ? say('◀ 鳥居は左', '◀ Gate') : ''; }
  const f = $('db-focus'), on = me.energy >= 1; f.style.setProperty('--f', me.energy); f.classList.toggle('on', on); $('game-section').classList.toggle('turbo', me.gear > 2 && game.live);
  const sm = on ? say('満タン', 'Full') : `${Math.floor(me.energy * 100)}%`, se = f.querySelector('small'); if (se.textContent !== sm) se.textContent = sm;
}
function showPads() { const v = $('db-view'); v.classList.toggle('pads', game.pads); v.classList.toggle('tilt', game.method === 'tilt' && !game.pads); }

/* ── レースの流れ ── */
function onEvent(e) {
  const mine = e.who === 0;
  if (e.t === 'stroke') { if (mine) { const hot = R.me.gear > 2 || R.me.spurt; SND.stroke(game.strokes++, hot); } }
  else if (e.t === 'full') { if (mine) onFull(); else scene.full(1); }
  else if (e.t === 'empty') { if (mine) { SND.gear(1); pop(say('エネルギー切れ　1速にもどる', 'Out of energy: back to gear 1'), 'bad'); } }
  else if (e.t === 'gate') { scene.gate(e.g, e.q, e.who); if (mine) { const i = R.course.gates.indexOf(e.g); $('db-track').children[i].className = `c${e.q}`; if (e.q === 2) { SND.gate(); pop(say('鳥居の真ん中　加速', 'Center of the gate! Boost'), 'gold'); } else { SND.pass(); pop(say('鳥居を通過', 'Through the gate')); } } }
  else if (e.t === 'wall') { scene.wall(e.who, e.side, e.post, e.g); if (mine) { SND.wall(e.post); buzz(e.post ? [60, 40, 90] : 60); pop(e.post ? say('柱にぶつかった', 'You hit the post') : say('鳥居の中を通ろう', 'Go through the gate'), 'bad'); } }
  else if (e.t === 'buoy') { scene.buoy(e.who, e.side); if (mine) { SND.buoy(); buzz(50); pop(say('ブイに当たった', 'You hit a buoy'), 'bad'); } }
  else if (e.t === 'orb') { if (mine) SND.orb(); }
  else if (e.t === 'aim') { SND.alarm(); buzz([60, 60, 60]); call(say('炎が来る！', 'Fire incoming!'), 'warn', 1500, say('正解すると、水しぶきで消せる', 'Answer right to put it out')).catch(() => {}); }
  else if (e.t === 'breath') SND.breath();
  else if (e.t === 'burn') {
    SND.burn(); scene.burn(mine ? 1 : 0);
    if (mine) { SND.hit(); buzz([30, 40, 120]); pop(say('炎が命中！', 'Direct hit!'), 'gold'); } else { buzz([150, 60, 200]); call(say('沈みそう！', 'Sinking!'), 'warn', 1500, say('炎をあびて、こげない', 'Hit by fire. You can’t row')).catch(() => {}); }
  }
  else if (e.t === 'recover') { if (mine) { SND.recover(); pop(say('立て直した', 'Back afloat')); } }
  else if (e.t === 'draft') { SND.draft(); pop(say('引き波に乗って加速', 'Riding their wake! Boost'), 'gold'); }
  else if (e.t === 'spurt') { SND.spurt(); call(say('ラストスパート', 'Final sprint'), 'turbo', 1400, say('エネルギーを使い切ろう', 'Use up your energy')).catch(() => {}); scene.splash(0, 2); scene.splash(1, 2); }
  else if (e.t === 'bump') { if (gnow() - (game.bumpAt || 0) > 900) { game.bumpAt = gnow(); SND.bump(); } }
  else if (e.t === 'return') { if (mine) pop(say('コースにもどります', 'Returning to the course'), 'bad'); }
  else if (e.t === 'rival') { if (e.ok) scene.splash(1, 0); }
  else if (e.t === 'goal') { if (!mine && !R.me.done && !game.final) pop(say(`${team().foe.name}チームがゴール`, `The ${team().foe.name}s have finished`), 'bad'); if (mine) { SND.roar(); buzz([80, 60, 80, 60, 200]); scene.confetti(); playFile('big-applause', .7); if (game.goalRes) game.goalRes(); } }
}
async function playRace() {
  ++run; tweens.clear(); asking = null; timer = null; stopVoice();
  R = C.newRace(opt.dist, opt.diff); Object.assign(game, { live: false, closing: false, deck: C.makeDeck([...opt.set]), asked: [], answers: [], strokes: 0, final: false, slow: 1, goalRes: null, stats: { q: 0, ok: 0, times: [], full: 0, missed: [] } });
  game.nextN = game.deck.next(); loadVoice(game.nextN);
  $('db-result').classList.add('hidden'); $('db-quiz').classList.add('away'); $('game-section').classList.remove('final', 'turbo'); $('db-call').className = ''; $('db-call').innerHTML = ''; $('db-choices').innerHTML = ''; $('db-question').classList.add('empty'); $('db-msg').innerHTML = '';
  seaStart(); game.dolphinAt = 0; game.fullAt = 0; game.rankAt = 0; scene.clearMood(); scene.setTeam(opt.team === 'lion' ? 1 : 0); scene.build(R); setupHud(); showPads(); input.release();
  try {
    $('game-section').classList.add('intro'); scene.setCam('intro', 4.2); [0, .28, .56, .7].forEach((a, i) => drum(i === 3 ? 130 : 95, .55, a)); playFile('applause', .5);
    await call(say(`${team().me.name}チーム 対 ${team().foe.name}チーム`, `${team().me.name}s vs. ${team().foe.name}s`), 'intro', 3300, `${C.CONFIG.distances[opt.dist]}m　${LABEL[opt.diff]}`); await wait(900);
    scene.setCam('race'); $('game-section').classList.remove('intro'); $('db-quiz').classList.remove('away'); $('db-role').textContent = T.role[opt.dir];
    const tilt = game.method === 'tilt' && !game.pads; if (tilt) input.calibrate(2300 / SPEED);
    for (const c of ['3', '2', '1']) { SND.count(); await call(c, 'count', 860, tilt ? say('スマホをまっすぐ持ってください', 'Hold your phone straight') : game.pads ? say('左右のボタンで曲がります', 'Steer with ◀ and ▶') : say('← → 曲がる　↑ ↓ ギア　Q E 竜の首　スペース 炎', '← → Steer　↑ ↓ Gear　Q E Head　Space Fire')); }
    game.live = true; SND.gun(); SND.roar(); scene.splash(0, 2); scene.splash(1, 2); const goal = new Promise(res => { game.goalRes = res; });
    call(say('スタート', 'Go!'), 'go', 900).catch(() => {}); await wait(700);
    const quiz = quizLoop(); quiz.catch(() => {});
    const tok = run; await goal; if (tok !== run) throw CANCEL;
    await finish();
  } catch (e) { if (e !== CANCEL) throw e; }
}
// ゴールの少し手前：問題を閉じて、スローで横から見せる
function enterFinal() {
  game.final = game.closing = true; settle({ abort: true }); timer = null; stopVoice(); $('db-quiz').classList.add('away'); $('game-section').classList.add('final'); $('db-pop').innerHTML = '';
  game.slow = REDUCED ? .8 : .42; scene.setCam('goal');
}
async function finish() {
  await wait(1500); game.slow = 1;
  // ライオンがまだなら、着くまで先に計算して順位とタイムを決める（画面のボートはそのまま走り続ける）
  if (!R.tCpu) { const Q = { ...R, me: { ...R.me }, cpu: { ...R.cpu }, rival: { ...R.rival } }; for (let i = 0; i < 60 * 180 && !Q.tCpu; i++) C.stepRace(Q, 0, 1 / 60); R.finalCpu = Q.tCpu || Q.time; } else R.finalCpu = R.tCpu;
  const win = R.first === 'me'; game.live = false; $('game-section').classList.remove('final', 'turbo'); $('game-section').classList.add('intro'); scene.setCam('party'); scene.setMood(0, win ? 'cheer' : 'sad'); scene.setMood(1, win ? 'sad' : 'cheer');
  if (win) { SND.win(); scene.confetti(); setTimeout(() => scene.confetti(), 1300 / SPEED); playFile('applause', .7); } else SND.lose();
  const gap = Math.abs(R.tMe - R.finalCpu); await call(win ? say(`${team().me.name}チームの勝ち！`, `${team().me.name}s win!`) : say(`${team().foe.name}チームの勝ち`, `${team().foe.name}s win`), win ? 'win' : 'lose', 4300, say(`${gap.toFixed(2)}秒差`, `by ${gap.toFixed(2)}s`));
  record(win); showResult(win);
}
function record(win) {
  game.asked.forEach(n => { if (!opt.met.includes(n)) opt.met.push(n); }); save();
  const ka = KA(); if (ka && ka.record) ka.record({ took: game.answers.filter(a => a.ok).map(a => a.n), lost: game.answers.filter(a => !a.ok).map(a => a.n) });
  const rec = readJSON(REC_KEY, {}), k = `${opt.diff}-${opt.dist}`, r = rec[k] || { w: 0, l: 0, best: 0 }; r[win ? 'w' : 'l']++; game.newBest = !r.best || R.tMe < r.best; if (game.newBest) r.best = Math.round(R.tMe * 100) / 100; rec[k] = r; saveJSON(REC_KEY, rec);
}
const recText = r => EN ? `${LABEL[opt.diff]}, ${C.CONFIG.distances[opt.dist]}m: <b>${r.w}</b> won, ${r.l} lost${r.best ? `. Best time: <b>${r.best.toFixed(2)}</b>s` : ''}` : `${LABEL[opt.diff]}・${C.CONFIG.distances[opt.dist]}m：<b>${r.w}</b>勝 ${r.l}敗${r.best ? `　最高タイム <b>${r.best.toFixed(2)}</b>秒` : ''}`;
const recNow = () => readJSON(REC_KEY, {})[`${opt.diff}-${opt.dist}`];
const songItem = n => `<li><a href="${poemPage(n)}" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${say(`${n}：${poetOf(n)}`, noOf(n))}</small><span class="uta" lang="ja">${kanaKamiHTML(n)}　${kanaShimo(n)}</span>${EN && songOf(n).modern_en ? `<span class="en">${songOf(n).modern_en}</span>` : ''}</span></a></li>`;
function showResult(win) {
  const S = game.stats, me = R.me, avg = S.times.length ? secs((S.times.reduce((a, b) => a + b, 0) / S.times.length).toFixed(1)) : '—', missed = S.missed.map(songItem).join('');
  const cells = [[say('正解', 'Correct'), `${S.ok}/${S.q}`], [say('金の玉', 'Gold orbs'), `${me.orbs}/${R.course.orbs.length}`], [say('平均の速さ', 'Average time'), avg], [say('最大連続正解', 'Best streak'), me.best], [say('鳥居の真ん中', 'Gate centers'), `${me.centers}/${R.course.gates.length}`], [say('ぶつかった', 'Bumps'), `${me.hits}${say('回', '')}`], [say('3速の時間', 'Time in gear 3'), secs(Math.round(me.high))], [say('炎の命中', 'Fire hits'), `${me.burns}/${me.shots}${say('回', '')}`], [say('最高速度', 'Top speed'), `${Math.round(me.top * 3.6)}km/h`]];
  $('db-result-body').innerHTML = `
    <p class="db-outcome ${win ? 'win' : 'lose'}">${win ? say('あなたの勝ち', 'You win!') : say(`${team().foe.name}の勝ち`, `The ${team().foe.name}s win`)}<small>${say('あなた', 'You')} ${secs(R.tMe.toFixed(2))}　${team().foe.name}${say('', 's')} ${secs(R.finalCpu.toFixed(2))}</small></p>
    <div class="db-stats">${cells.map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`).join('')}</div>
    <p class="db-rec">${game.newBest ? say('最高タイムを更新しました。<br>', 'New best time!<br>') : ''}${recText(recNow())}</p>
    <h3 class="db-sub">${missed ? say('まちがえた歌・時間切れの歌', 'Poems you missed or ran out of time on') : say('まちがえた歌はありません', 'No missed poems')}</h3>${missed ? `<ul class="db-missed">${missed}</ul>` : ''}`;
  const ka = KA(), box = document.createElement('div'); $('db-result-body').appendChild(box); if (ka && ka.weakBox) ka.weakBox(box, { lang: LANG, cards: (ns, el) => { el.innerHTML = `<ul class="db-missed">${ns.map(songItem).join('')}</ul>`; } });
  $('db-result').classList.remove('hidden'); $('db-result-body').scrollTop = 0; $('db-again').focus({ preventScroll: true });
}

/* ── 毎フレーム ── */
let seaTick = 0, looping = false, lastReal = 0, lastG = 0, carry = 0, bot = null;
const STEP = 1 / 60;
function frame(now) {
  if (!looping) return; requestAnimationFrame(frame);
  if (document.hidden) { lastReal = now; return; }
  if (++seaTick % 4 === 0) seaStep(!!R); const real = now - (lastReal || now); lastReal = now; const gn = gnow(), g = Math.max(0, Math.min(.1 * SPEED, (gn - (lastG || gn)) / 1000)); lastG = gn; stepTweens(); if (!R) return;
  const dt = g * game.slow, u = game.live && !game.final ? (bot ? bot(R) : input.steer(g)) : 0;
  if (game.live || R.me.done) {   // 計算はいつも同じこまかさで進める（端末の速さで結果が変わらない）
    carry += dt; while (carry >= STEP) { carry -= STEP; C.stepRace(R, u, STEP, { autoMe: game.final }).forEach(onEvent); }
    if (!game.final && game.live && C.remain(R, R.me) < 9) enterFinal();
    if (game.live && !game.final && R.time - game.dolphinAt > 21) leap();
    if (game.live && R.tCpu && !R.me.done && R.time - R.tCpu > 25) { R.me.s = Math.max(R.me.s, R.course.dist - 9); }   // 大きくはなされたときは、ゴールの前まで進める
  } else carry = 0;
  hud(); $('db-steer').style.setProperty('--u', u.toFixed(3)); $('db-steer').classList.toggle('auto', R.me.back);
  stepTimer(); stepView(); scene.draw(dt, view.cur, view.W, view.H, real); drawFx(g);
}

/* ── スタート画面の設定 ── */
const input = createInput({ onKey: () => !quitAsk && document.body.classList.contains('game-active') && $('db-result').classList.contains('hidden') });
let tiltState = 'idle', previewing = false;
function tiltBox() {
  const box = $('db-tilt-test'); box.hidden = opt.ctrl !== 'tilt'; $('db-tilt-msg').textContent = T.tilt[tiltState]; $('db-tilt-try').textContent = tiltState === 'ok' ? say('今の持ち方をまっすぐにする', 'Set this position as straight') : say('傾きを試す', 'Try tilting'); $('db-tilt-try').hidden = tiltState === 'none';
  if (opt.ctrl === 'tilt' && tiltState === 'ok' && !previewing) { previewing = true; let t = performance.now(); (function loop(n) { if (opt.ctrl !== 'tilt' || document.body.classList.contains('game-active')) { previewing = false; return; } $('db-tilt-bar').style.setProperty('--u', input.steer(Math.min(.05, Math.max(0, (n - t) / 1000))).toFixed(3)); t = n; requestAnimationFrame(loop); })(t); }
}
// 傾きの許可をとって使えるか調べる（iPhone の許可の画面は、押したその場でしか出せない）
async function tryTilt() { const p = input.enable(); if (tiltState !== 'ok') { tiltState = 'wait'; tiltBox(); } const r = await p; const first = tiltState !== 'ok'; tiltState = r; input.set(opt.ctrl, opt.sens); if (r === 'ok' && first) input.calibrate(); tiltBox(); return r; }
function showStart() {
  document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.querySelectorAll('.mode-btn').forEach(b => { const on = opt[row.dataset.opt] === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); }));
  $('db-diff-hint').textContent = T.diffHint[opt.diff]; $('db-dist-hint').textContent = T.distHint[opt.dist]; $('db-ctrl-hint').textContent = T.ctrlHint[opt.ctrl]; $('db-lead').innerHTML = `${T.lead[opt.dir]}<br>${T.lead2}`;
  const r = recNow(); $('db-record').innerHTML = r ? recText(r) : say(`${LABEL[opt.diff]}・${C.CONFIG.distances[opt.dist]}m：まだ記録がありません`, `${LABEL[opt.diff]}, ${C.CONFIG.distances[opt.dist]}m: no record yet`); input.set(opt.ctrl, opt.sens); tiltBox();
}
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => {
  const b = e.target.closest('.mode-btn'); if (!b) return; opt[row.dataset.opt] = b.dataset.v; quizAsk.pick(row.dataset.opt); save(); if (row.dataset.opt === 'ctrl' && opt.ctrl === 'tilt') tryTilt(); showStart(); initAudio(); SND.select();
}));
$('db-tilt-try').addEventListener('click', () => { if (tiltState === 'ok') input.calibrate(); else tryTilt(); });

/* ── 開始・終了 ── */
let starting = false;
async function startGame() {
  if (!SONGS || starting) return; starting = true; initAudio(); lastVol = opt.vol !== 'off' ? opt.vol : lastVol;
  let fail = false; if (opt.ctrl === 'tilt') fail = (await tryTilt()) !== 'ok'; starting = false;
  game.method = opt.ctrl; game.pads = opt.ctrl === 'touch' || fail;   // 傾きが使えないときは左右のボタンを出す
  $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); document.body.classList.add('game-active'); window.scrollTo(0, 0); syncViewport(); showSound();
  if (!scene) { try { scene = createScene($('db-canvas'), { reduced: REDUCED }); } catch (e) { console.error(e); quit(); $('db-load').textContent = say('この端末では3Dの画面を表示できません。', 'This device cannot show the 3D screen.'); return; } }
  view.cur = null; layout(); if (!looping) { looping = true; lastReal = lastG = 0; requestAnimationFrame(frame); }
  playRace();
}
function quit() {
  closeAsk();
  run++; asking = null; timer = null; stopVoice(); stepTweens(); looping = false; R = null; game.live = false; seaStep(false); fadeOut(fireSnd); input.release();
  document.body.classList.remove('game-active'); $('game-section').classList.add('hidden'); $('game-section').classList.remove('final', 'turbo', 'intro'); $('start-section').classList.remove('hidden'); $('db-result').classList.add('hidden'); $('db-call').className = ''; $('db-call').innerHTML = ''; window.scrollTo(0, 0); showStart();
}
$('db-start').addEventListener('click', startGame);
$('db-again').addEventListener('click', () => { run++; stepTweens(); playRace(); });
$('db-back').addEventListener('click', quit);
/* やめる：確認は画面の中に出す（ブラウザの confirm は、小窓を止めている環境だと何も起きないため）。出している間、レースは止まる */
function closeAsk() { if (!quitAsk) return; quitAsk.remove(); quitAsk = null; if (pausedAt != null && !document.hidden) { pausedTotal += performance.now() - pausedAt; pausedAt = null; } lastG = 0; }
function askQuit() {
  if (quitAsk) return; if (!$('db-result').classList.contains('hidden')) { quit(); return; }
  if (pausedAt == null) pausedAt = performance.now(); input.release();
  const el = quitAsk = document.createElement('div'); el.id = 'db-ask'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'db-ask-t');
  el.innerHTML = `<div class="in"><p id="db-ask-t">${say('レースをやめますか？', 'Quit the race?')}</p><div class="db-result-btns"><button type="button" class="db-btn main">${say('やめる', 'Quit')}</button><button type="button" class="db-btn">${say('つづける', 'Keep racing')}</button></div></div>`;
  $('game-section').appendChild(el); const [yes, no] = el.querySelectorAll('button'); press(yes, quit); press(no, closeAsk); no.focus({ preventScroll: true });
}
let lastVol = opt.vol !== 'off' ? opt.vol : 'mid';
function showSound() { const on = opt.vol !== 'off'; $('db-sound').textContent = on ? say('音あり', 'Sound on') : say('音なし', 'Sound off'); $('db-sound').setAttribute('aria-pressed', String(on)); }
$('db-sound').addEventListener('click', () => { if (opt.vol !== 'off') { lastVol = opt.vol; opt.vol = 'off'; stopVoice(); quizAsk.muted(); } else opt.vol = lastVol; save(); initAudio(); showSound(); SND.select(); });
// 左右のボタン・まっすぐに合わせる
[['db-left', 'left'], ['db-right', 'right']].forEach(([id, side]) => {
  const b = $(id), set = on => { input.press(side, on); b.classList.toggle('on', on); };
  b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) { /* なくても動く */ } set(true); }); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(k => b.addEventListener(k, () => set(false))); b.addEventListener('contextmenu', e => e.preventDefault());
});
// 押した瞬間に動かす。click は、キーボードでボタンを押したとき（detail が 0）だけ使う
const press = (el, fn) => { el.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); fn(); }); el.addEventListener('click', e => { if (!e.detail) fn(); }); el.addEventListener('contextmenu', e => e.preventDefault()); };
press($('db-quit'), askQuit); press($('db-fire'), fire); press($('db-neck-l'), () => turn(-1)); press($('db-neck-r'), () => turn(1)); document.querySelectorAll('#db-gear button').forEach(b => press(b, () => shift(Number(b.dataset.g))));
$('db-calib').addEventListener('click', () => { input.calibrate(); pop(say('まっすぐに合わせました', 'Straightened')); });
// キーボードを選んでいても、画面にさわって遊び始めたら左右のボタンを出す
$('game-section').addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && game.method === 'key' && !game.pads) { game.pads = true; showPads(); } });
document.addEventListener('keydown', e => {
  if (quitAsk) { if (e.key === 'Escape') { e.preventDefault(); closeAsk(); } return; }
  if (!document.body.classList.contains('game-active') || e.altKey || e.ctrlKey || e.metaKey) return; const i = '123456789'.slice(0, C.CONFIG.choices).indexOf(e.key);
  const act = R && game.live && !game.final ? { ' ': fire, ArrowUp: () => shift(R.me.gear + 1), w: () => shift(R.me.gear + 1), ArrowDown: () => shift(R.me.gear - 1), s: () => shift(R.me.gear - 1), q: () => turn(-1), e: () => turn(1) }[e.key.length === 1 ? e.key.toLowerCase() : e.key] : null;
  if (act) { e.preventDefault(); if (!e.repeat) act(); return; }
  if (i >= 0 && asking) { e.preventDefault(); const b = $('db-choices').children[i]; if (b) pick(Number(b.dataset.n)); }
});
const relayout = () => { syncViewport(); if (document.body.classList.contains('game-active')) layout(); };
window.addEventListener('resize', relayout); if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
$('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#db-result-body')) e.preventDefault(); }, { passive: false });

/* ── 先に20首を見て覚える（かるたベースボールと同じ） ── */
function renderStudy() {
  const list = $('db-study-list'); list.textContent = '';
  const ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(LANG).note : null, nWeak = opt.set.filter(n => weak.has(n)).length;
  if (nWeak) list.insertAdjacentHTML('beforeend', `<p class="db-weak-in">${say(`このうち${nWeak}首が、あなたの苦手札です（オレンジの枠）。`, `${nWeak} of these poem${nWeak > 1 ? 's are' : ' is'} your weak card${nWeak > 1 ? 's' : ''} (orange frame).`)}</p>`);
  [...opt.set].sort((a, b) => a - b).forEach(n => {
    const card = document.createElement('div'), pair = document.createElement('div'), w = weak.get(n); card.className = 'db-study-card'; pair.className = 'db-study-pair'; pair.setAttribute('aria-hidden', 'true');
    if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', `<p class="db-weak-tag"><b>${say('苦手札', 'Weak card')}</b>${note ? note(w.ok, w.recent) : ''}</p>`); }
    const q = document.createElement('div'), a = document.createElement('div'), p = document.createElement('p'); q.className = 'db-sfuda db-skami'; q.style.setProperty('--n', longest(kamiLines(n))); q.innerHTML = `<p>${kamiHTML(n)}</p>`; a.className = 'karuta_card db-sfuda'; a.appendChild(p); face(p, n);
    if (REV()) pair.append(q, a); else pair.append(a, q); card.appendChild(pair);
    card.insertAdjacentHTML('beforeend', `<p class="db-study-uta" lang="ja"><span>${kanaKamiHTML(n)}</span>　<span>${kanaShimo(n)}</span></p>${EN && songOf(n).modern_en ? `<p class="db-study-en">${songOf(n).modern_en}</p>` : ''}<p class="db-study-poet"><a href="${poemPage(n)}" target="_blank" rel="noopener">${noOf(n)}</a></p>`); list.appendChild(card);
  });
}
$('db-study-btn').addEventListener('click', () => {
  if (!SONGS) return; initAudio(); SND.select(); $('db-study-note').textContent = T.studyNote[opt.dir]; renderStudy(); $('db-swap-msg').textContent = '';
  document.documentElement.style.overflow = 'hidden'; $('db-study').showModal(); $('db-study-body').scrollTop = 0;
});
$('db-swap').addEventListener('click', () => { opt.set = newSet(opt.set); save(); renderStudy(); $('db-study-body').scrollTop = 0; SND.select(); const m = $('db-swap-msg'); m.textContent = ''; setTimeout(() => { m.textContent = say(`別の${SET_N}首に入れ替えました。`, `Switched to ${SET_N} different poems.`); }, 80); });
$('db-study-close').addEventListener('click', () => $('db-study').close());
$('db-study-start').addEventListener('click', () => { $('db-study').close(); startGame(); });
$('db-study').addEventListener('click', e => { if (e.target === $('db-study')) $('db-study').close(); });
$('db-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; });

/* ── 起動 ── */
showStart(); $('db-load').textContent = say('歌を読み込み中…', 'Loading the poems…');
loadData().then(() => { $('db-start').disabled = false; $('db-study-btn').disabled = false; $('db-load').textContent = ''; }).catch(() => { $('db-load').textContent = say('読み込みに失敗しました。ページを読み込み直してください。', 'Could not load the poems. Please reload the page.'); });

if (DEBUG) window.DB = {
  C, opt, input, game, fire, shift, turn, get R() { return R; }, get asking() { return asking; }, get scene() { return scene; },
  answer(right) { if (!asking) return false; const ns = [...$('db-choices').children].map(b => Number(b.dataset.n)); pick(right ? asking.correct : ns.find(x => x !== asking.correct)); return true; },
  // 自動操縦：鳥居の真ん中をねらう（テスト用）
  auto(on = true) { bot = on ? r => { const g = r.course.gates[r.me.gate]; return C.steerTo(r.me, g ? g.d : 0, r.course); } : null; },
};
