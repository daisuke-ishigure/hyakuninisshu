/* 百人一首 スノーボード・ハーフパイプ（karuta-snowboard.html）の画面・音・出題・競技の流れ。
   ほかのファイル：ルールと動きの計算 js/karuta-snowboard-core.js、操作 js/karuta-snowboard-input.js、3D js/karuta-snowboard-scene.js、選手と板 js/karuta-snowboard-figure.js。歌は js/hyakunin.json。
   出題パネル・設定・先に20首を見て覚える・苦手札は、かるたドラゴンボートレースと同じ作り（そのファイルは使わない・変えない）。
   流れ：startGame → playGame（はじまり →〔次の技の知らせ → 出題（小技1・中技2・大技3問）→ 縁へ → ジャンプ → 空中と着地（自動）〕を技のプログラムの順に→ ゴール（対戦では、1本滑り終えたら相手が1本滑る） → 結果）。
   滑りの計算は frame() が毎フレーム進める。出題・結果の順番は async 関数（myRun・cpuRun）が進める。
   ?debug で window.SB（テスト用）、?debug&fast=4 で時間を4倍速にできる。 */
import * as C from './karuta-snowboard-core.js?20261224-13';
import { createInput } from './karuta-snowboard-input.js?20261224-13';
import { createScene } from './karuta-snowboard-scene.js?20261224-13';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search), DEBUG = params.has('debug');
const SPEED = DEBUG ? Math.max(.1, Number(params.get('fast')) || 1) : 1;
const CANCEL = Symbol('cancel');
const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const COARSE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'karuta-snowboard-opt', REC_KEY = 'karuta-snowboard-record100';
const OPT_DEFAULT = { team: 'panda', mode: 'solo', diff: 'easy', dir: 'kami', kmr: 'off', ctrl: COARSE ? (typeof window.DeviceMotionEvent !== 'undefined' ? 'tilt' : 'touch') : 'key', sens: 'mid', voice: 'on', vol: 'mid' };
const OPT_VALUES = { team: ['panda', 'lion'], mode: ['solo', 'vs'], diff: Object.keys(C.CONFIG.difficulty), dir: ['kami', 'shimo'], kmr: ['on', 'off'], ctrl: ['tilt', 'touch', 'key'], sens: Object.keys(C.SENS), voice: ['on', 'off'], vol: ['off', 'low', 'mid', 'high'] };
function readJSON(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } }
const opt = Object.assign({ ...OPT_DEFAULT }, (() => { const v = readJSON(OPT_KEY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })());
Object.entries(OPT_VALUES).forEach(([k, vs]) => { if (!vs.includes(opt[k])) opt[k] = OPT_DEFAULT[k]; });
const save = () => saveJSON(OPT_KEY, opt), D = () => C.CONFIG.difficulty[opt.diff], REV = () => opt.dir === 'shimo', VS = () => opt.mode === 'vs';

// 言語：英語版を作るときは <html lang="en"> のページから同じ js を読む。say(日本語, 英語) で画面の文を選ぶ（技の名前は core の ja・en）
const EN = document.documentElement.lang === 'en', LANG = EN ? 'en' : 'ja', say = (ja, en) => (EN ? en : ja), secs = v => `${v}${say('秒', 's')}`;
const TEAMS = { panda: { name: say('パンダ', 'Panda'), icon: '🐼' }, lion: { name: say('ライオン', 'Lion'), icon: '🦁' } };
const team = () => (opt.team !== 'lion' ? { me: TEAMS.panda, foe: TEAMS.lion } : { me: TEAMS.lion, foe: TEAMS.panda });
const LABEL = EN ? { easy: 'Easy', normal: 'Normal', hard: 'Hard' } : { easy: 'やさしい', normal: 'ふつう', hard: 'むずかしい' };
const T = EN ? {
  diffHint: { easy: 'Mostly small tricks. 12 seconds per question.', normal: 'Mostly medium tricks. 9 seconds per question.', hard: 'Mostly big tricks. 6.5 seconds per question.' },
  modeHint: { solo: 'Ride alone and aim for a high score.', vs: 'Take one run each and compare total scores.' },
  ctrlHint: { tilt: 'Flick your phone up to jump. Spins and landings are automatic.', touch: 'Tap the jump button. Spins and landings are automatic.', key: '↑ to jump, Space for power. Spins and landings are automatic.' },
  lead: { kami: 'Look at the upper verse and choose its lower-verse card.', shimo: 'Look at the lower-verse card and choose its upper verse.' }, lead2: 'The faster and more accurately you answer, the higher you fly.',
  studyNote: { kami: 'Look at the right card (upper verse) and choose the left card (lower verse).', shimo: 'Look at the right card (lower verse) and choose the left card (upper verse).' },
  tag: { kami: 'Upper verse', shimo: 'Lower verse' }, role: { kami: 'Choose the lower verse', shimo: 'Choose the upper verse' }, zone: ['Very fast', 'Fast', 'Normal'], ok: ['Correct', 'Correct! Fast', 'Correct! Very fast'],
  tilt: { idle: 'Press the button below and try moving your phone.', ok: 'Ready. Try flicking your phone up.', denied: 'Motion access is not allowed. You can play with the on-screen buttons.', none: 'Motion sensors are not available. You can play with the on-screen buttons.', wait: 'Checking the sensors…', jump: 'Jump!' },
  grade: { perfect: 'Perfect', clean: 'Clean', crash: 'Snowman' }, size: ['', 'Small trick', 'Medium trick', 'Big trick'], part: { trick: 'Trick', acc: 'Correct answers', fast: 'Answer speed', jump: 'Jump timing' },
} : {
  diffHint: { easy: '小技が中心です。1問12秒。', normal: '中技が中心です。1問9秒。', hard: '華やかな大技が中心です。1問6.5秒。' },
  modeHint: { solo: '1人で滑って、合計点をのばします。', vs: '1回ずつ交代で滑り、合計点を競います。' },
  ctrlHint: { tilt: 'スマホを上へ急に動かすとジャンプします。回転と着地は自動です。', touch: '画面のボタンでジャンプします。回転と着地は自動です。', key: '↑ でジャンプ、スペースでパワーです。回転と着地は自動です。' },
  lead: { kami: '上の句を見て、下の句の札を選びます。', shimo: '下の句の札を見て、上の句を選びます。' }, lead2: '速く正確に答えるほど、高く跳べます。',
  studyNote: { kami: '右の札（上の句）を見て、左の札（下の句）を選びます。', shimo: '右の札（下の句）を見て、左の札（上の句）を選びます。' },
  tag: { kami: '上の句', shimo: '下の句' }, role: { kami: '下の句を選ぼう', shimo: '上の句を選ぼう' }, zone: ['とても速い', '速い', 'ふつう'], ok: ['正解', '正解！速い', '正解！とても速い'],
  tilt: { idle: '下のボタンを押して、スマホを動かしてみてください。', ok: '使えます。スマホを上へ急に動かして、試してみてください。', denied: 'センサーの使用が許可されていません。画面のボタンで遊べます。', none: 'この端末ではセンサーが使えません。画面のボタンで遊べます。', wait: 'センサーを調べています…', jump: 'ジャンプ！' },
  grade: { perfect: '完ぺき', clean: '成功', crash: '雪だるま' }, size: ['', '小技', '中技', '大技'], part: { trick: '技の成功', acc: '正解', fast: '答える速さ', jump: 'ジャンプ' },
};
const tn = t => (EN ? t.en : t.ja), m1 = v => `${v.toFixed(1)}m`;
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
const kanaKamiHTML = n => { const cs = [...kanaKami(n)], k = [...songOf(n).kimariji].length; return `<span class="sb-kmr">${cs.slice(0, k).join('')}</span>${cs.slice(k).join('')}`; };
function kamiHTML(n) { let k = opt.kmr === 'on' ? [...songOf(n).kimariji].length : 0; return kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="sb-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }).join('<br>'); }
const longest = ls => Math.max(...ls.map(l => [...l].length)), face = (p, n) => { const t = songOf(n).torihuda; if (window.FudaFace) window.FudaFace.render(p, t, { vcenter: true }); else p.innerHTML = t; };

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

/* ── 音（Web Audio で作る雪・風・板の音と、歓声などの音のファイル） ── */
const VOL = { off: 0, low: .2, mid: .48, high: .9 };
let ac = null, master = null, noiseBuf = null, files = null, bed = null;
function initAudio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC(); master = ac.createGain(); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; lim.attack.value = .004; lim.release.value = .2; const out = ac.createGain(); out.gain.value = .62; master.connect(lim); lim.connect(out); out.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume(); master.gain.value = VOL[opt.vol];
  if (!files && opt.vol !== 'off') { files = {}; ['applause', 'middle-applause', 'big-applause', 'crowd-disappointment', 'charge', 'fall-down'].forEach(f => fetch(`sound/${f}.mp3?20261224-01`).then(r => r.arrayBuffer()).then(a => ac.decodeAudioData(a)).then(b => { files[f] = b; }).catch(() => {})); }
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
// ずっと鳴っている音：雪をけずる板の音（速さと曲がり方で変わる）と、空中の風の音
function bedStart() {
  if (bed || !ac) return; const line = (freq, q) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; b.type = 'bandpass'; b.frequency.value = freq; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(master); s.start(0, Math.random() * 2); return { b, g }; };
  bed = { carve: line(2600, .5), low: line(520, .6), wind: line(700, .8) };
}
function bedStep(on) {
  if (!bed) return; const t = ac.currentTime, r = R, set = (p, v, c = .07) => p.setTargetAtTime(v, t, c), v = r ? C.speedOf(r) : 0, air = r && r.mode === 'air', a = r ? C.wallAngle(r.w) : 0, turn = Math.max(0, 1 - Math.abs(r ? r.vw : 0) / 6) * a, q = voice ? .55 : 1;   // 読み上げの間は、雪と風の音を小さく
  set(bed.carve.g.gain, on && r && !air && !scene.falling ? (.09 + v * .021 + turn * .34 + (r.mode === 'approach' ? .1 + a * .16 : 0)) * q : 0); set(bed.carve.b.frequency, (1500 + v * 190 + turn * 900)); set(bed.low.g.gain, on && r && !air ? (.08 + v * .018) * q : 0); set(bed.wind.g.gain, on && r ? (air ? .3 + Math.min(.25, Math.abs(r.air.wp) * .03) : v * .008) * q : 0, .12); set(bed.wind.b.frequency, (air ? 620 + Math.abs(r.air.wp) * 60 : 480));
}
const SND = {
  select: () => tone(1320, .05, { vol: .08 }), tick: () => tone(1760, .03, { vol: .06 }),
  ok: () => { tone(988, .07, { vol: .1 }); tone(1319, .07, { vol: .1, at: .07 }); tone(1976, .14, { vol: .08, at: .14 }); }, ng: () => { tone(160, .3, { vol: .12 }); }, late: () => tone(220, .22, { vol: .08, type: 'triangle' }),
  pop: g => { thud(150, .6); if (g) noise(.045, { vol: .8, freq: 3300, q: 1.4, attack: .002 }); noise(.9, { vol: .16, freq: 5200, q: .5, at: .3, attack: .2 }); noise(.12, { vol: .7, freq: 1500, q: .5 }); noise(.5, { vol: g ? .55 : .3, freq: 2600, to: 1200, q: .4, at: .03 }); }, whoosh: v => noise(.34, { vol: .3 + v * .25, freq: 500, to: 1700, q: 1.1, attack: .13 }),
  grab: () => { thud(230, .4); noise(.07, { vol: .5, freq: 2100, q: .7 }); },
  land: g => { thud(g === 'crash' ? 80 : 100, .9); noise(.2, { vol: .9, freq: 600, q: .4 }); noise(.8, { vol: .7, freq: 3000, to: 1400, q: .35, at: .04, attack: .03 }); if (g === 'crash') { [.25, .55, .85, 1.1].forEach((a, i) => { thud(90 - i * 8, .5, a); noise(.25, { vol: .4, freq: 900, q: .5, at: a }); }); } },
  burst: () => { noise(.5, { vol: .8, freq: 1200, to: 3000, q: .4 }); thud(120, .6); },
  boost: () => { noise(.35, { vol: .9, freq: 700, to: 3400, q: .7, attack: .04 }); noise(1.5, { vol: .7, freq: 2600, to: 700, q: .5, at: .12, attack: .1 }); thud(90, .8); },
};
const buzz = p => { try { if (navigator.vibrate && opt.vol !== 'off') navigator.vibrate(p); } catch (e) { /* 振動がなくても遊べる */ } };

/* ── 待つ（やめると、待っているものは CANCEL で止まる） ── */
let run = 0; const tweens = new Set();
const wait = ms => { const tok = run; if (game.ff && game.who) ms /= 2.6; return new Promise(res => tweens.add({ t0: gnow(), ms, res, tok })).then(() => { if (tok !== run) throw CANCEL; }); };
function stepTweens() { const now = gnow(); for (const t of [...tweens]) if (t.tok !== run || now - t.t0 >= t.ms) { tweens.delete(t); t.res(); } }
// frame() の中の出来事を待つ：await event('land') ／ fire('land', 値)
const waiting = new Map(), event = k => { const tok = run; return new Promise(res => waiting.set(k, res)).then(v => { if (tok !== run) throw CANCEL; return v; }); }, fire = (k, v) => { const f = waiting.get(k); if (f) { waiting.delete(k); f(v); } };

/* ── 画面の大きさ ── */
let scene = null; const view = { W: 1, H: 1, quiz: null, full: null, cur: null };
function layout() {
  const sec = $('game-section'), W = sec.clientWidth || innerWidth, H = sec.clientHeight || innerHeight, top = $('sb-top').offsetHeight + 8, quiz = $('sb-quiz'), css = (k, v) => sec.style.setProperty(k, `${Math.round(v)}px`);
  const side = W / H > 1.12 && W >= 520, stack = side && H >= 560, K = C.CONFIG.choices, GAP = 8, HEAD = 26 + 20 + 21 + 16 + 21 + 12;
  quiz.classList.toggle('side', side); quiz.classList.toggle('row', !stack); let pw = W, ph = 0, qh, cw;
  if (stack) { pw = Math.min(540, Math.max(340, W * .37)); const inH = H - top - 16 - HEAD - 12; cw = Math.min((pw - 24 - (K - 1) * GAP) / K, inH * .46 * 312 / 438, 160); qh = Math.min(inH - cw * 438 / 312, 290); }
  else { if (side) pw = Math.min(520, Math.max(320, W * .52)); const inW = pw - 24 - 12 - (K - 1) * GAP, inH = side ? H - top - 16 - HEAD - 14 : Math.min(H * .36, 270); qh = Math.min(inW / (.7 + K * 312 / 438), inH, 270); cw = qh * 312 / 438; ph = qh + HEAD + 14; }
  css('--pw', pw); css('--ph', ph); css('--qh', Math.floor(qh)); css('--cw', Math.floor(cw)); if (window.FudaFace) window.FudaFace.fit($('sb-choices'));
  view.W = W; view.H = H; view.full = { x: 0, y: 0, w: W, h: H }; view.quiz = side ? { x: 0, y: top, w: W - pw - 16, h: H - top } : { x: 0, y: top, w: W, h: Math.max(90, H - top - ph) }; if (!view.cur) view.cur = { ...view.full }; placeView(); if (scene) scene.size(W, H);
}
const panelOpen = () => !$('sb-quiz').classList.contains('away');
function placeView() { const sec = $('game-section'), top = $('sb-top').offsetHeight + 8, v = panelOpen() ? view.quiz : { x: 0, y: top, w: view.W, h: view.H - top }, el = $('sb-view'); [['--vx', v.x], ['--vy', v.y], ['--vw', v.w], ['--vh', v.h]].forEach(([k, x]) => sec.style.setProperty(k, `${Math.round(x)}px`)); el.classList.toggle('wide', v.w > v.h * 1.2); }
function panel(open) { $('sb-quiz').classList.toggle('away', !open); placeView(); }
function stepView() { const want = panelOpen() ? view.quiz : view.full, c = view.cur; ['x', 'y', 'w', 'h'].forEach(k => { c[k] += (want[k] - c[k]) * .12; }); }
function syncViewport() { document.documentElement.style.setProperty('--vh100', `${window.visualViewport ? window.visualViewport.height : innerHeight}px`); }

/* ── 文字の演出 ── */
async function call(big, cls, ms, sub = '') {
  const el = $('sb-call'); el.className = cls; el.innerHTML = `<div class="big">${big}</div>${sub ? `<div class="sub">${sub}</div>` : ''}`;
  const b = el.querySelector('.big'), max = $('sb-view').clientWidth * .94; if (b.scrollWidth > max) b.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(b).fontSize) * max / b.scrollWidth)}px`;
  const mine = el.firstChild; try { await wait(ms); } finally { if (el.firstChild === mine) { el.className = ''; el.innerHTML = ''; } }
}
let popTimer = 0;
function pop(text, cls = '') { $('sb-pop').innerHTML = `<span class="${cls}">${text}</span>`; clearTimeout(popTimer); popTimer = setTimeout(() => { $('sb-pop').innerHTML = ''; }, 1250); }
const again = (el, cls = 'pop') => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
/* 読み上げ（競技かるたの読手の声 sound/d_001〜100.mp3）。上の句の終わりと下の句の始まり（1/100 秒）は、ファイルの無音の部分を測った値。
   出題が上の句なら上の句だけ、下の句なら下の句だけを流す（答えのほうは流さない） */
const KAMI_END = [662, 714, 684, 706, 690, 680, 658, 652, 694, 680, 638, 668, 662, 660, 608, 672, 656, 660, 666, 682, 664, 638, 690, 692, 630, 646, 638, 658, 676, 680, 586, 658, 664, 656, 688, 668, 694, 658, 658, 686, 662, 684, 664, 652, 662, 678, 674, 660, 648, 622, 660, 642, 640, 668, 652, 642, 692, 656, 658, 672, 676, 682, 652, 588, 618, 664, 682, 618, 636, 670, 664, 692, 648, 652, 684, 620, 660, 648, 628, 634, 652, 656, 636, 626, 658, 596, 656, 672, 654, 646, 640, 652, 650, 656, 652, 636, 638, 648, 674, 698], SHIMO_AT = [850, 866, 856, 892, 888, 914, 842, 810, 864, 872, 818, 872, 854, 876, 786, 868, 876, 854, 884, 856, 842, 834, 878, 898, 856, 822, 822, 836, 864, 826, 800, 860, 882, 830, 832, 808, 844, 810, 782, 902, 822, 826, 786, 818, 826, 808, 814, 888, 864, 842, 836, 824, 824, 850, 886, 804, 858, 864, 820, 834, 830, 852, 828, 778, 824, 840, 814, 818, 808, 858, 828, 860, 782, 838, 856, 812, 834, 866, 824, 822, 856, 856, 820, 810, 844, 804, 842, 878, 798, 800, 830, 828, 828, 824, 820, 812, 860, 832, 870, 904];
const vbuf = new Map(); let voice = null, voiceTok = 0;
function loadVoice(n) {
  if (!ac || opt.voice === 'off' || opt.vol === 'off') return null; if (!vbuf.has(n)) { if (vbuf.size > 4) vbuf.delete(vbuf.keys().next().value); vbuf.set(n, fetch(`sound/d_${String(n).padStart(3, '0')}.mp3?v=20260527`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => ac.decodeAudioData(a)).catch(() => { vbuf.delete(n); return null; })); } return vbuf.get(n);
}
async function readSong(n) {
  stopVoice(); const tok = ++voiceTok, b = await loadVoice(n); if (!b || tok !== voiceTok || !soundOn()) return; const s = ac.createBufferSource(), g = ac.createGain(), from = REV() ? SHIMO_AT[n - 1] / 100 - .08 : 0, len = REV() ? b.duration - from : KAMI_END[n - 1] / 100 + .15;
  s.buffer = b; g.gain.value = 1.7; s.connect(g); g.connect(master); s.start(0, from, len); voice = { s, g }; s.onended = () => { if (voice && voice.s === s) voice = null; };
}
function stopVoice() { voiceTok++; if (!voice) return; const v = voice; voice = null; try { v.g.gain.setTargetAtTime(0, ac.currentTime, .04); v.s.stop(ac.currentTime + .2); } catch (e) { /* もう止まっている */ } }
const text = (id, s) => { const el = $(id); if (el.dataset.t !== s) { el.dataset.t = s; el.innerHTML = s; } }, show = (id, on) => { const e = $(id); if (e.hidden === on) e.hidden = !on; };

/* ── 1回の競技のようす ── */
let R = null, asking = null, timer = null, lastTick = 0;
const blank = () => ({ total: 0, power: C.CONFIG.power.start, combo: 0, best: 0, tricks: [], sum: {}, ride: null, dist: 0 });
const game = { live: false, who: 0, side: [null, null], deck: null, asked: [], answers: [], missed: [], times: [], power: 0, boostT: 0, rushT: 0, slowMo: 0, ff: false, method: 'key', pads: false, trick: null, quiz: null, phase: '', jump: 0 };
const phase = p => { game.phase = p; const c = $('game-section').classList; ['approach', 'air'].forEach(k => c.toggle(k, k === p)); show('sb-lip', p === 'approach'); show('sb-air', p === 'air'); $('sb-power').classList.remove('want'); c.remove('late'); };

/* ── 出題パネル ── */
function showQuestion(n) {
  const q = $('sb-question'); q.classList.toggle('shimo', REV());
  if (REV()) { let f = q.querySelector('.sb-qfuda'); if (!f) { f = document.createElement('div'); f.className = 'karuta_card sb-qfuda'; f.innerHTML = '<p></p>'; q.prepend(f); } $('sb-kami').innerHTML = ''; face(f.querySelector('p'), n); } else { $('sb-kami').innerHTML = kamiHTML(n); q.style.setProperty('--n', longest(kamiLines(n))); }
  let t = q.querySelector('.tag'); if (!t) { t = document.createElement('span'); t.className = 'tag'; q.appendChild(t); } t.textContent = T.tag[opt.dir]; q.classList.remove('empty'); again(q);
}
function renderChoices(nums) {
  const box = $('sb-choices'); box.innerHTML = '';
  nums.forEach((n, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.n = n; b.innerHTML = '<p></p>'; b.setAttribute('aria-label', `${i + 1}：${REV() ? kanaKami(n) : kanaShimo(n)}`);
    if (REV()) { b.className = 'sb-choice sb-ckami'; b.style.setProperty('--n', longest(kamiLines(n))); b.querySelector('p').innerHTML = kamiHTML(n); } else { b.className = 'sb-choice karuta_card'; face(b.querySelector('p'), n); }
    b.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); pick(n); }); b.addEventListener('click', () => pick(n)); box.appendChild(b);
  });
}
function markChoices(correct, picked) {
  $('sb-choices').querySelectorAll('.sb-choice').forEach(b => { const n = Number(b.dataset.n); b.disabled = true; if (n === correct && picked === correct) { b.classList.add('ok'); b.insertAdjacentHTML('beforeend', `<span class="sb-stamp">${say('正解', 'Correct')}</span>`); } else b.classList.add(n === correct ? 'answer' : n === picked ? 'ng' : 'dim'); });
}
// 時間は「問題の時計」で測る。スローモーションの間は、この時計がゆっくり進む
function ask(correct, lim) { return new Promise(res => { asking = { res, correct }; timer = { t: 0, lim }; lastTick = 0; }); }
function settle(r) { if (!asking) return; const a = asking; asking = null; if (timer) timer.stop = true; a.res(r); }
function pick(n) { if (asking) settle({ pick: n, time: timer.t }); }
function stepTimer(dt) {
  const el = $('sb-timer'), bar = $('sb-bar'); if (!bar.firstChild) bar.innerHTML = `<i style="--w:34%">${T.zone[0]}</i><i style="--w:28%">${T.zone[1]}</i><i style="--w:38%">${T.zone[2]}</i><b></b>`;
  if (!timer) { text('sb-timer', ''); bar.style.setProperty('--p', 0); return; } if (!timer.stop) timer.t += dt; const left = Math.max(0, timer.lim - timer.t), p = Math.min(1, timer.t / timer.lim);
  text('sb-timer', secs(left.toFixed(1))); el.className = `${left < 3 ? 's1' : ''}${timer.stop ? ' stop' : ''}`; bar.classList.toggle('stop', !!timer.stop); bar.style.setProperty('--p', p); [.34, .62, 2].forEach((z, i) => bar.children[i].classList.toggle('past', p > z));
  if (!timer.stop) { const s = Math.ceil(left); if (left > 0 && s <= 3 && s !== lastTick) SND.tick(); lastTick = s; if (timer.t >= timer.lim) settle({ pick: null, time: timer.lim }); }
}
function speedUp(ok, fast) {   // 正解で加速・まちがいで減速
  C.shift(R, ok, fast); const el = $('sb-speed'); el.classList.remove('up', 'down'); void el.offsetWidth; el.classList.add(ok ? 'up' : 'down'); game.rushT = ok ? .9 : 0; if (ok) { SND.whoosh(.75); SND.whoosh(1); scene.boost(1); } else scene.slow();
}
async function askSongs(t) {
  const N = t.size, q = game.quiz, S = game; $('sb-role').textContent = T.role[opt.dir];
  for (let i = 0; i < N; i++) {
    const n = S.nextN, lim = D().limit; text('sb-count', say(`${i + 1}/${N}問目`, `${i + 1}/${N}`)); showQuestion(n); renderChoices(C.choicesFor(n, opt.set)); $('sb-msg').innerHTML = ''; readSong(n); const tok = run, r = await ask(n, lim); if (tok !== run) throw CANCEL;
    const ok = r.pick === n, rk = C.answer(q, ok, r.time, lim); S.asked.push(n); S.answers.push({ n, ok }); markChoices(n, r.pick); stopVoice();
    if (ok) { S.times.push(r.time); SND.ok(); buzz(20); $('sb-msg').innerHTML = `<b class="ok">${T.ok[rk]}</b>　${secs(r.time.toFixed(1))}`; pop(say('加速！', 'Faster!'), 'green'); fill(C.CONFIG.power.ok + C.CONFIG.power.fast * rk / 2); }
    else { if (r.pick == null) { SND.late(); $('sb-msg').innerHTML = say('<b class="ng">時間切れ</b>　緑の枠が正解です', '<b class="ng">Time’s up</b>　The green one is right'); } else { SND.ng(); $('sb-msg').innerHTML = say('<b class="ng">ちがいます</b>　緑の枠が正解です', '<b class="ng">Not that one</b>　The green one is right'); } S.deck.again(n); if (!S.missed.includes(n)) S.missed.push(n); }
    S.nextN = S.deck.next(); loadVoice(S.nextN);   // 次の歌の声を先に読み込んでおく
    speedUp(ok, rk / 2); hudTrick(); await wait(ok ? 650 : 1500);
  }
  timer = null; return q;
}

/* ── パワー：一気に加速する。まちがいや雪だるまで落ちた速さと高さを取りもどせる ── */
function fill(v) { const was = game.power; game.power = Math.min(1, game.power + v); if (was < .5 && game.power >= .5) setTimeout(() => { playFile('charge', .7); }, 500 / SPEED); }
const expect = (t, q, r = R) => t.h * C.heightRate(t, q, r.gear, D()) * 1.05;   // 緑で跳んだときの高さ
function usePower() {
  if (!R || game.who || !game.live || !game.quiz || game.side[0].tricks.length > game.jump || R.mode === 'air' || R.press != null && R.mode === 'approach') return;
  if (game.power < C.CONFIG.power.cost - 1e-6) { pop(say('パワーが足りない', 'Not enough power'), 'bad'); return; } game.power -= C.CONFIG.power.cost; boostNow(); buzz([40, 30, 90]); pop(say('パワー全開！', 'Full power!'), 'gold big');
}
function boostNow() { C.power(R, game.quiz); game.boostT = 2.6; SND.boost(); scene.boost(2.2); if (game.phase === 'ready' || R.mode === 'approach') R.plan = game.trick.h * C.heightRate(game.trick, game.quiz, R.gear, D()); hudTrick(); }

/* ── 上と横の表示 ── */
const lampsHTML = (t, q) => `<div class="sb-lamps">${say('正解', 'Correct')} ${Array.from({ length: t.size }, (_, i) => `<i class="${i < q.ok ? 'on' : i < q.asked ? 'ng' : ''}"></i>`).join('')}</div>`, sizeTag = n => `<em class="sb-size s${n}">${T.size[n]}</em>`;
function hudTrick() {
  const t = game.trick, q = game.quiz; if (!t || !q || !R) { text('sb-trick', ''); return; } const h = expect(t, q), max = t.h * 1.5;
  text('sb-trick', `<span class="nm">${sizeTag(t.size)}${tn(t)}</span>${lampsHTML(t, q)}<div class="sb-high${C.reach(t, h) ? ' enough' : ''}" style="--h:${Math.min(1, h / max).toFixed(3)};--n:${(1 / 1.5).toFixed(3)}"><u></u><b></b></div><div class="sb-hcap"><span>${say('予想の高さ', 'Expected height')} ${m1(h)}</span><span>${say('必要', 'Needed')} ${m1(t.h)}</span></div>`);
}
function hudTop() {
  const [a, b] = game.side; text('sb-me', String(a.total)); $('sb-me-i').textContent = team().me.icon; $('sb-foe-box').hidden = !VS(); if (VS()) { text('sb-foe', String(b.total)); $('sb-foe-i').textContent = team().foe.icon; } $('sb-me-box').classList.toggle('turn', !game.who); $('sb-foe-box').classList.toggle('turn', !!game.who);
  const now = game.side[game.who].tricks; text('sb-round', `${say('ジャンプ', 'Jump')} ${Math.min(game.jump + 1, D().jumps)}/${D().jumps}<br>${Array.from({ length: D().jumps }, (_, i) => `<i class="${now[i] ? now[i].grade : i === game.jump ? 'now' : ''}"></i>`).join('')}`);
  const c = game.side[game.who].combo; text('sb-combo', c >= 2 ? say(`${c}回連続成功`, `${c} in a row`) : '');
}
// 滑走距離：1本 170m。ジャンプの回数で等分し、1回分の中では、問題・助走・空中・着地と進むのに合わせて進める（答えに時間がかかっても、最後のジャンプのあとでちょうどゴールする）
function stepDist(dt) {
  const S = game.side[game.who], full = C.CONFIG.course, one = full / D().jumps, q = game.quiz, n = game.trick ? game.trick.size : 1, last = game.jump >= D().jumps - 1; if (!S) return;
  if (game.goal0) { S.dist = Math.max(S.dist, C.lerp(game.goal0.d, full, C.clamp((R.s - game.goal0.s) / (game.goal0.z - game.goal0.s), 0, 1))); return; }
  const landed = S.tricks.length > game.jump, f = landed ? 1 : R.mode === 'air' ? .92 : R.mode === 'approach' ? .82 : game.phase === 'ready' ? .74 : q ? .08 + .62 * Math.min(1, (q.asked + (asking && asking.correct ? Math.min(.8, timer.t / timer.lim) : 0)) / n) : .08;
  S.dist = Math.max(S.dist, S.dist + (Math.min(one * (game.jump + f), full - (last ? 12 : 0)) - S.dist) * (1 - Math.exp(-dt * 1.3)));
}
function hudDist() {
  const full = C.CONFIG.course, S = game.side[game.who], left = Math.max(0, Math.ceil(full - S.dist - .05)), el = $('sb-dist'); el.style.setProperty('--d', S.dist / full); el.classList.toggle('near', left <= 30);
  text('sb-dist-t', left ? say(`ゴールまで <b>${left}</b>m`, `<b>${left}</b> m to go`) : say('ゴール！', 'Finish!')); text('sb-dist-i', (game.who ? team().foe : team().me).icon);
  text('sb-dist-n', Array.from({ length: D().jumps }, (_, i) => `<i class="${S.tricks[i] ? 'on' : ''}" style="--x:${Math.min(.93, (i + .92) / D().jumps)}"></i>`).join(''));
}
async function toGoal() {   // 最後のジャンプのあと、ゴールの門をくぐる
  const z = R.s + Math.max(13, R.vs * 2.3), tok = run; game.goal0 = { s: R.s, z, d: game.side[game.who].dist }; scene.goal(z); while (R.s < z) { await wait(60); if (tok !== run) throw CANCEL; } pop(say('ゴール！', 'Finish!'), 'green big'); playFile('applause', .5); await wait(900); game.goal0 = null;
}
function hud() {
  stepDist(game.dt || 0); hudDist();
  const f = game.power, p = $('sb-power'), can = !game.who && f >= C.CONFIG.power.cost - 1e-6; p.style.setProperty('--f', f); p.classList.toggle('ready', can);
  text('sb-power-s', can ? say(game.method === 'key' && !game.pads ? 'スペース' : '押して加速', game.method === 'key' && !game.pads ? 'Space' : 'Tap') : `${Math.floor(f * 100)}%`); text('sb-speed', `${Math.round(C.speedOf(R) * 3.6)}<small>km/h</small>`);
  const rush = R.mode === 'air' ? 0 : game.rushT / .5; $('sb-rush').style.opacity = REDUCED ? 0 : Math.min(1, rush).toFixed(2); $('game-section').classList.toggle('boost', game.boostT > 0);
  const q = game.quiz; text('sb-acc', q && q.asked ? `${say('正解', 'Correct')} ${q.ok}/${q.asked}<br>${say('正答率', 'Accuracy')} ${Math.round(C.accOf(q) * 100)}%` : '');
  const before = !game.who && (game.phase === 'ready' || R.mode === 'approach' && R.press == null); p.classList.toggle('want', before && can && !C.reach(game.trick, expect(game.trick, q)));
  $('game-section').classList.toggle('late', R.mode === 'air' && !game.who && R.press == null && R.air.t < LATE);
  if (R.mode === 'approach') hudLip(); else if (R.mode === 'air') hudAir();
}
const SPAN = [1.15, -.2], onBar = e => C.clamp((SPAN[0] - e) / (SPAN[0] - SPAN[1]), 0, 1);
function hudLip() {
  const w = D().win, tm = C.CONFIG.timing, el = $('sb-lip'), g = el.querySelector('.sb-gauge'), z = g.children; if (game.lipFor !== opt.diff) { game.lipFor = opt.diff; [tm.good, tm.perfect].forEach((k, i) => { z[i].style.setProperty('--a', `${onBar(k[1] * w) * 100}%`); z[i].style.setProperty('--b', `${onBar(k[0] * w) * 100}%`); }); }
  const e = R.press != null ? R.press : R.e, now = R.press == null && e <= tm.perfect[1] * w + .03 && e > tm.perfect[0] * w; g.style.setProperty('--p', onBar(e)); el.classList.toggle('now', now); el.classList.toggle('done', R.press != null);
  text('sb-lip-t', R.press != null ? say('ジャンプ！', 'Jump!') : now ? say('今だ！', 'Now!') : say(`縁まで ${Math.max(0, C.EDGE - R.w * R.side).toFixed(1)}m`, `Edge in ${Math.max(0, C.EDGE - R.w * R.side).toFixed(1)}m`)); const h = R.plan * 1.05, ok = C.reach(game.trick, h); text('sb-lip-h', `<span class="${ok ? 'ok' : 'ng'}">${say('高さ', 'Height')} ${m1(h)}　${say('必要', 'needed')} ${m1(game.trick.h)}</span>`);
}
// 空中：回った角度と高さ（操作はいらない）
function hudAir() {
  const a = R.air, t = a.trick, deg = Math.abs(a.psi) * 180 / Math.PI, all = Math.abs(t.rot), grab = t.kind === 'grab', p = grab ? a.t / a.T : deg / all, ring = $('sb-ring');
  ring.querySelector('.fg').style.strokeDasharray = `${C.clamp(p, 0, 1) * 276} 400`; ring.className = `sb-ring ${a.ok ? (p > .96 ? 'ok' : '') : 'over'}`; text('sb-ring-t', `${grab ? '' : `<b>${Math.round(deg / 10) * 10}°</b><small>/ ${all}°</small>`}${grab ? `<b>${m1(a.y)}</b><small>${say('高さ', 'height')}</small>` : `<small>${say('高さ', '')} ${m1(a.y)}</small>`}`);
  text('sb-cue', a.ok ? tn(t) : `${say('高さが足りない！', 'Too low!')}<small>${m1(a.h)} / ${say('必要', 'needed')} ${m1(t.h)}</small>`); $('sb-cue').className = a.ok ? '' : 'over';
}
function showPads() { const v = $('sb-view'); v.classList.toggle('touch', game.pads); v.classList.toggle('tilt', game.method === 'tilt'); }

/* ── ジャンプの合図と、飛び出し ── */
const LATE = .5;   // 縁をこえてから、おそい合図として受けつける秒
function onJump(how) {
  if (!R || game.who || document.hidden || pausedAt != null) return;
  if (R.mode === 'approach') { if (R.press != null) return; if (R.e > C.CONFIG.timing.watch) { if (how !== 'flick') pop(say('まだ早い', 'Too early'), ''); return; } R.press = R.e; buzz(25); }
  else if (R.mode === 'air' && R.press == null && R.air.t <= -C.CONFIG.timing.good[0] * D().win) { R.press = -R.air.t; const tm = C.timingOf(R.press, D()); C.boost(R, R.plan * tm.rate); game.timing = tm.grade; SND.pop(true); scene.launch(true); }
  else if (R.mode === 'air' && R.press == null && R.air.t < LATE) { R.press = -R.air.t; game.timing = 'late'; pop(say('おそすぎた', 'Too late'), 'bad'); }   // 間に合わなかった合図：高さは変わらない
}
function takeoff() {
  const tm = C.timingOf(R.press, D()); game.timing = tm.grade; C.launch(R, game.trick, R.plan * tm.rate); phase('air'); game.spun = 0; game.held = false;
  const good = tm.grade === 'perfect' || tm.grade === 'good'; SND.pop(good); scene.launch(good, game.trick.size); buzz(good ? 45 : 20); if (R.press != null) pop({ perfect: say('ぴったり！', 'Perfect timing!'), good: say('よいタイミング', 'Good timing'), early: say('早すぎた', 'Too early'), late: say('おそすぎた', 'Too late') }[tm.grade], tm.grade === 'perfect' ? 'green' : good ? 'gold' : 'bad');
}
function touchdown() {
  const j = C.judge(R, game.quiz, game.timing); C.land(R, j.grade); scene.landed(j.grade, j.trick.lv, j.h); SND.land(j.grade); buzz(j.grade === 'crash' ? [120, 60, 160] : 60); phase('ride'); fire('land', j);
}

/* ── 1人の1回分 ── */
async function rideJump(t, q) {   // 壁の上で折り返すのを待つ → 縁へ → 着地
  R.dir = Math.sign(t.rot);
  R.plan = t.h * C.heightRate(t, q, R.gear, D()); game.phase = 'ready'; if (!game.who && !C.reach(t, expect(t, q))) { const can = game.power >= C.CONFIG.power.cost - 1e-6; pop(can ? say('高さが足りない　パワーを使おう！', 'Too low. Use your power!') : say('高さが足りない', 'Not enough height'), can ? 'gold' : 'bad'); }
  const j = await event('land'), S = game.side[game.who], ok = j.ok, s = C.score(j, q, D().points[game.jump]); S.combo = ok ? S.combo + 1 : 0; S.best = Math.max(S.best, S.combo);
  S.total += s.total; Object.entries(s.p).forEach(([k, v]) => { S.sum[k] = (S.sum[k] || 0) + v; }); S.tricks.push({ name: tn(t), size: t.size, grade: j.grade, h: j.h, pts: s.total, max: s.max });
  if (game.who) S.power = Math.min(1, S.power + C.chargeOf(j)); else fill(C.chargeOf(j));
  hudTop(); again($(game.who ? 'sb-foe' : 'sb-me'));
  const big = ok && (t.size === 3 || j.grade === 'perfect'); if (ok) { playFile(t.size === 3 ? 'big-applause' : j.grade === 'perfect' ? 'middle-applause' : 'applause', big ? .8 : .55); if (big && !REDUCED) game.slowMo = .55; } else { playFile('crowd-disappointment', .6); scene.onBurst(() => SND.burst()); }
  const why = ok ? '' : j.timing === 'none' ? say('ジャンプしなかった', 'No jump') : q.ok < t.size ? say('正解が足りない', 'Not enough correct answers') : j.timing !== 'perfect' && j.timing !== 'good' ? say('ジャンプのタイミングがずれた', 'Mistimed jump') : say('速さが足りない', 'Not enough speed');
  $('sb-pop').innerHTML = ''; $('sb-trick').style.display = 'none'; $('sb-got').innerHTML = `<div><b>＋${s.total}<small> / ${s.max}</small></b><p>${Object.entries(s.p).filter(([, v]) => v).map(([k, v]) => `<span>${T.part[k]} ${v}</span>`).join('')}</p></div>`;
  try { await call(ok ? tn(t) : T.grade.crash, j.grade, j.grade === 'crash' ? 2700 : 2200, `${j.grade === 'crash' ? '' : `${T.grade[j.grade]}　`}${say('高さ', 'Height')} ${m1(j.h)}${ok ? '' : ` / ${say('必要', 'needed')} ${m1(t.h)}　${why}`}`); } finally { $('sb-got').innerHTML = ''; $('sb-trick').style.display = ''; game.quiz = null; hudTrick(); }
  return j;
}
async function swap(who) {   // 滑る人の交代：白くして切りかえる
  $('sb-fade').classList.add('on'); await wait(300); $('sb-pop').innerHTML = $('sb-got').innerHTML = ''; game.who = who; $('game-section').classList.toggle('cpu', !!who); R = game.side[who].ride = C.newRide(Math.random() < .5 ? 1 : -1); game.trick = game.quiz = null; game.ff = false; $('sb-ff').classList.remove('on'); phase('ride'); scene.start(who, R); hudTop(); hudTrick(); $('sb-fade').classList.remove('on');
}
// 次の技の知らせ
async function announce() { const t = game.trick = C.trickOf(D().program[game.jump]); game.quiz = C.newQuiz(); hudTrick(); await call(tn(t), 'next', 1250, `${T.size[t.size]}　${say(`${t.size}問`, `${t.size} question${t.size > 1 ? 's' : ''}`)}`); return t; }
async function myRun() {
  const t = await announce(); panel(true); const q = await askSongs(t); $('sb-question').classList.add('empty'); $('sb-choices').innerHTML = ''; panel(false); await rideJump(t, q);
}
async function cpuRun() {
  const S = game.side[1]; const t = await announce(), q = game.quiz, W = C.CONFIG.power;
  for (const [ok, time] of C.botQuiz(t, D()).plan) { await wait(650); const k = C.answer(q, ok, time, D().limit) / 2; speedUp(ok, k); if (ok) S.power = Math.min(1, S.power + W.ok + W.fast * k); hudTrick(); }
  if (C.botPower(t, q, R, D(), S.power)) { await wait(400); S.power -= W.cost; boostNow(); pop(say('パワー全開！', 'Full power!'), 'gold big'); }
  game.botE = C.botPress(D()); await rideJump(t, q);
}
async function playGame() {
  ++run; tweens.clear(); waiting.clear(); asking = null; timer = null; stopVoice(); const sec = $('game-section');
  Object.assign(game, { live: true, who: 0, side: [blank(), blank()], deck: C.makeDeck([...opt.set]), asked: [], answers: [], missed: [], times: [], power: C.CONFIG.power.start, boostT: 0, rushT: 0, slowMo: 0, ff: false, trick: null, quiz: null, jump: 0, lipFor: null, goal0: null });
  $('sb-result').classList.add('hidden'); sec.classList.remove('boost', 'cpu'); $('sb-ff').classList.remove('on'); ['sb-call', 'sb-pop', 'sb-got', 'sb-choices', 'sb-msg'].forEach(i => { $(i).innerHTML = ''; }); $('sb-call').className = ''; $('sb-fade').classList.remove('on'); $('sb-question').classList.add('empty'); panel(false); phase('ride');
  game.nextN = game.deck.next(); loadVoice(game.nextN); bedStart(); input.release(); scene.setTeam(opt.team === 'lion' ? 1 : 0); R = game.side[0].ride = C.newRide(1); scene.start(0, R, true); hudTop(); hudTrick(); showPads();
  try {
    sec.classList.add('intro'); playFile('applause', .5); await call(VS() ? say(`${team().me.name} 対 ${team().foe.name}`, `${team().me.name} vs. ${team().foe.name}`) : say(`${team().me.name}の挑戦`, `${team().me.name}’s run`), 'intro', 2600, `${LABEL[opt.diff]}　${say(`${C.CONFIG.course}m　ジャンプ${D().jumps}回`, `${C.CONFIG.course} m, ${D().jumps} jumps`)}`); sec.classList.remove('intro'); scene.setCam('ride');
    for (const [who, one] of VS() ? [[0, myRun], [1, cpuRun]] : [[0, myRun]]) {
      if (who) { game.jump = 0; await swap(1); await call(say(`${team().foe.name}の番`, `${team().foe.name}’s run`), 'intro', 1800, say(`${team().me.name}は${game.side[0].total}点`, `${team().me.name}: ${game.side[0].total} points`)); }
      for (game.jump = 0; game.jump < D().jumps; game.jump++) { hudTop(); const last = game.jump === D().jumps - 1; await one(); if (last) await toGoal(); }
    }
    game.jump = D().jumps - 1; await finish();
  } catch (e) { if (e !== CANCEL) throw e; }
}
async function finish() {
  const [a, b] = game.side, sec = $('game-section'), A = a.total, B = b.total, rank = C.rankOf(a.total), res = VS() ? (A > B ? 'win' : A < B ? 'lose' : 'draw') : rank === 'C' ? 'done' : 'win';
  $('sb-fade').classList.add('on'); await wait(320); game.live = false; game.who = 0; sec.classList.remove('cpu', 'boost'); sec.classList.add('intro'); phase(''); scene.finish(VS() ? (res === 'draw' ? ['cheer', 'cheer'] : res === 'win' ? ['cheer', 'sad'] : ['sad', 'cheer']) : [rank === 'C' ? 'wait' : 'cheer', null]); $('sb-fade').classList.remove('on');
  if (res === 'lose') playFile('crowd-disappointment', .5); else { playFile('big-applause', .8); scene.confetti(); setTimeout(() => { if (scene && !game.live) scene.confetti(); }, 1300 / SPEED); }
  record(res, A); await call(VS() ? (res === 'draw' ? say('引き分け', 'Draw') : say(`${(res === 'win' ? team().me : team().foe).name}の勝ち`, `${(res === 'win' ? team().me : team().foe).name} wins`)) : say(`${A}点`, `${A} points`), res === 'lose' ? 'lose' : 'win', 3600, VS() ? `${A} − ${B}` : say(`ランク ${rank}`, `Rank ${rank}`)); showResult(res, rank);
}
function record(res, pts) {
  game.asked.forEach(n => { if (!opt.met.includes(n)) opt.met.push(n); }); save();
  const ka = KA(); if (ka && ka.record) ka.record({ took: game.answers.filter(a => a.ok).map(a => a.n), lost: game.answers.filter(a => !a.ok).map(a => a.n) });   // 苦手札：ほかのゲームと共通の記録
  const rec = readJSON(REC_KEY, {}), r = rec[opt.diff] || { best: 0, w: 0, l: 0 }; game.newBest = pts > r.best; r.best = Math.max(r.best, pts); if (VS()) { if (res === 'win') r.w++; else if (res === 'lose') r.l++; } rec[opt.diff] = r; saveJSON(REC_KEY, rec);
}
const recNow = () => readJSON(REC_KEY, {})[opt.diff], recText = r => say(`${LABEL[opt.diff]}：最高 <b>${r.best}</b>点${r.w + r.l ? `　対戦 ${r.w}勝${r.l}敗` : ''}`, `${LABEL[opt.diff]}: best <b>${r.best}</b> points${r.w + r.l ? `, ${r.w} won, ${r.l} lost` : ''}`);
const songItem = n => `<li><a href="${poemPage(n)}" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${say(`${n}：${poetOf(n)}`, noOf(n))}</small><span class="uta" lang="ja">${kanaKamiHTML(n)}　${kanaShimo(n)}</span>${EN && songOf(n).modern_en ? `<span class="en">${songOf(n).modern_en}</span>` : ''}</span></a></li>`;
const table = (S, cap) => `<table class="sb-table"><caption>${cap}</caption><tbody>${S.tricks.map(t => `<tr><td>${sizeTag(t.size)}${t.name}</td><td><span class="g ${t.grade}">${T.grade[t.grade]}</span></td><td class="n">${m1(t.h)}</td><td class="n"><b>${t.pts}</b><small> / ${t.max}</small></td></tr>`).join('')}</tbody></table>`;
function showResult(res, rank) {
  const [a, b] = game.side, ok = game.answers.filter(x => x.ok).length, avg = game.times.length ? secs((game.times.reduce((x, y) => x + y, 0) / game.times.length).toFixed(1)) : '—', good = a.tricks.filter(t => t.grade !== 'crash').length, missed = game.missed.map(songItem).join('');
  const cells = [[say('正解', 'Correct'), `${ok}/${game.answers.length}`], [say('平均の速さ', 'Average time'), avg], [say('成功した技', 'Tricks landed'), `${good}/${a.tricks.length}`], [say('いちばん高いジャンプ', 'Highest jump'), m1(Math.max(...a.tricks.map(t => t.h)))], [say('最大連続成功', 'Best streak'), a.best], [say('ランク', 'Rank'), rank]];
  $('sb-result-body').innerHTML = `<p class="sb-outcome ${res === 'lose' ? 'lose' : 'win'}">${VS() ? (res === 'draw' ? say('引き分け', 'Draw') : res === 'win' ? say('あなたの勝ち', 'You win!') : say(`${team().foe.name}の勝ち`, `${team().foe.name} wins`)) : say(`${a.total}点`, `${a.total} points`)}${VS() ? `<small>${say('あなた', 'You')} ${a.total}　${team().foe.name} ${b.total}</small>` : ''}</p>
    <div class="sb-stats">${cells.map(([x, y]) => `<div><small>${x}</small><b>${y}</b></div>`).join('')}</div>${table(a, say('あなたの技', 'Your tricks'))}
    <h3 class="sb-sub">${say('得点の内訳', 'Score breakdown')}</h3><div class="sb-sumup">${Object.entries(T.part).map(([k, l]) => `<span>${l}<b>${a.sum[k] || 0}</b></span>`).join('')}</div>${VS() ? table(b, say(`${team().foe.name}の技`, `${team().foe.name}’s tricks`)) : ''}
    <p class="sb-rec">${game.newBest ? say('最高点を更新しました。<br>', 'New best score!<br>') : ''}${recText(recNow())}</p><h3 class="sb-sub">${missed ? say('まちがえた歌・時間切れの歌', 'Poems you missed or ran out of time on') : say('まちがえた歌はありません', 'No missed poems')}</h3>${missed ? `<ul class="sb-missed">${missed}</ul>` : ''}`;
  const ka = KA(), box = document.createElement('div'); $('sb-result-body').appendChild(box); if (ka && ka.weakBox) ka.weakBox(box, { lang: LANG, cards: (ns, el) => { el.innerHTML = `<ul class="sb-missed">${ns.map(songItem).join('')}</ul>`; } });
  $('sb-result').classList.remove('hidden'); $('sb-result-body').scrollTop = 0; $('sb-again').focus({ preventScroll: true });
}

/* ── 毎フレーム ── */
let tick = 0, looping = false, lastReal = 0, lastG = 0, carry = 0, bot = null; const STEP = 1 / 60;
function stepRun() {   // 1/60 秒ずつ進める（端末の速さで結果が変わらない）
  const r = R;
  if (r.mode === 'ride') { C.stepRide(r, STEP); if (game.phase === 'ready' && !scene.falling && r.t > .4 && Math.abs(r.vw) < .7 && Math.abs(r.w) > C.FLAT + .8 && C.wallOk(game.trick, r.w)) {
      C.startApproach(r, r.plan); phase('approach'); } }
  else if (r.mode === 'approach') {
    const end = C.stepApproach(r, STEP); if (game.who || bot) { const e = game.who ? game.botE : bot.e; if (r.press == null && e >= 0 && r.e <= e) r.press = r.e; } if (end) { if ((game.who || bot) && r.press == null) r.press = Math.min(0, game.who ? game.botE : bot.e); takeoff(); }
  } else {
    const a = r.air, end = C.stepAir(r, STEP), k = Math.floor(Math.max(Math.abs(a.psi), Math.abs(a.phi)) / Math.PI); if (k > game.spun) { game.spun = k; SND.whoosh(Math.min(1, k / 6)); scene.whirl(); }
    if (a.grab > .75 && !game.held) { game.held = true; if (a.trick.kind === 'grab' || Math.abs(a.psi) > 1) { SND.grab(); scene.grabbed(); } } r.s += r.vs * STEP; if (end) touchdown();
  }
}
function frame(now) {
  if (!looping) return; requestAnimationFrame(frame); if (document.hidden) { lastReal = now; return; }
  if (++tick % 4 === 0) bedStep(game.live && !!R); const real = now - (lastReal || now); lastReal = now; const gn = gnow(), g = Math.max(0, Math.min(.1 * SPEED, (gn - (lastG || gn)) / 1000)); lastG = gn; if (pausedAt != null) return; stepTweens(); if (!R) return;
  game.boostT = Math.max(0, game.boostT - g); game.rushT = Math.max(0, game.rushT - g);   // 集中線は、正解して加速し始めるときだけ
  game.slowMo = Math.max(0, game.slowMo - g); if (game.method === 'tilt' && game.live && !game.who && !game.pads && R.mode === 'approach' && !input.live) { game.pads = true; showPads(); pop(say('ボタンで操作できます', 'Use the on-screen buttons')); }
  const k = (game.slowMo > 0 ? .4 : 1) * (R.mode === 'approach' && !game.who ? D().slow : 1) * (game.ff && game.who ? 2.6 : 1), dt = g * k;
  if (game.live) { carry += dt; let n = 0; while (carry >= STEP && n++ < 40) { carry -= STEP; stepRun(); } stepTimer(g); game.dt = dt; hud(); if (bot) bot.step(); } stepView(); scene.draw(dt, view.cur, view.W, view.H, real);
}

/* ── スタート画面の設定 ── */
const active = () => document.body.classList.contains('game-active') && $('sb-result').classList.contains('hidden'), input = createInput({ active, onJump });
let tiltState = 'idle', testT = 0;
input.onTest = () => { $('sb-tilt-test').classList.add('jump'); $('sb-tilt-msg').textContent = T.tilt.jump; clearTimeout(testT); testT = setTimeout(() => { $('sb-tilt-test').classList.remove('jump'); $('sb-tilt-msg').textContent = T.tilt[tiltState]; }, 900); };
function tiltBox() {
  const box = $('sb-tilt-test'); box.hidden = opt.ctrl !== 'tilt'; $('sb-tilt-msg').textContent = T.tilt[tiltState]; $('sb-tilt-try').textContent = say('動きを試す', 'Try the sensors'); $('sb-tilt-try').hidden = tiltState === 'none' || tiltState === 'ok';
}
// センサーの許可をとって使えるか調べる（iPhone の許可の画面は、押したその場でしか出せない）
async function tryTilt() { const p = input.enable(); if (tiltState !== 'ok') { tiltState = 'wait'; tiltBox(); } const r = await p; tiltState = r; input.set(opt.ctrl, opt.sens); tiltBox(); return r; }
function showStart() {
  document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.querySelectorAll('.mode-btn').forEach(b => { const on = opt[row.dataset.opt] === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); }));
  $('sb-diff-hint').textContent = T.diffHint[opt.diff]; $('sb-program').innerHTML = D().program.map(C.trickOf).map(t => `<li>${sizeTag(t.size)}${tn(t)}</li>`).join(''); $('sb-mode-hint').textContent = T.modeHint[opt.mode]; $('sb-ctrl-hint').textContent = T.ctrlHint[opt.ctrl]; $('sb-lead').innerHTML = `${T.lead[opt.dir]}<br>${T.lead2}`;
  const r = recNow(); $('sb-record').innerHTML = r ? recText(r) : say(`${LABEL[opt.diff]}：まだ記録がありません`, `${LABEL[opt.diff]}: no record yet`); input.set(opt.ctrl, opt.sens); tiltBox();
}
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => { const b = e.target.closest('.mode-btn'); if (!b) return; opt[row.dataset.opt] = b.dataset.v; save(); if (row.dataset.opt === 'ctrl' && opt.ctrl === 'tilt') tryTilt(); showStart(); initAudio(); SND.select(); }));
$('sb-tilt-try').addEventListener('click', () => { tryTilt(); });

/* ── 開始・終了 ── */
let starting = false, lastVol = opt.vol !== 'off' ? opt.vol : 'mid';
async function startGame() {
  if (!SONGS || starting) return; starting = true; initAudio(); let fail = false; if (opt.ctrl === 'tilt') fail = (await tryTilt()) !== 'ok'; starting = false; input.set(opt.ctrl, opt.sens); game.method = opt.ctrl; game.pads = opt.ctrl === 'touch' || fail;   // センサーが使えないときは画面のボタンを出す
  $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); document.body.classList.add('game-active'); window.scrollTo(0, 0); syncViewport(); showSound(); $('sb-load').textContent = '';
  if (!scene) { try { scene = createScene($('sb-canvas'), { reduced: REDUCED }); } catch (e) { console.error(e); quit(); $('sb-load').textContent = say('この端末では3Dの画面を表示できません。', 'This device cannot show the 3D screen.'); return; } }
  game.side = [blank(), blank()]; view.cur = null; hudTop(); layout(); if (!looping) { looping = true; lastReal = lastG = 0; requestAnimationFrame(frame); } playGame();
}
function quit() {
  run++; asking = null; timer = null; stopVoice(); [...waiting.values()].forEach(f => f()); waiting.clear(); stepTweens(); looping = false; R = null; game.live = false; bedStep(false); input.release(); game.boostT = game.rushT = 0; phase(''); pausedAt = null;
  document.body.classList.remove('game-active'); $('game-section').classList.add('hidden'); $('game-section').classList.remove('boost', 'cpu', 'intro'); $('start-section').classList.remove('hidden'); $('sb-result').classList.add('hidden'); $('sb-call').className = ''; $('sb-call').innerHTML = ''; window.scrollTo(0, 0); showStart();
}
$('sb-start').addEventListener('click', startGame); $('sb-back').addEventListener('click', quit);
$('sb-again').addEventListener('click', () => { run++; stepTweens(); playGame(); });
$('sb-quit').addEventListener('click', () => { if (!$('sb-result').classList.contains('hidden')) { quit(); return; } if (pausedAt == null) pausedAt = performance.now(); if (ac) ac.suspend(); const ok = confirm(say('競技をやめますか？', 'Quit this run?')); if (pausedAt != null) pausedTotal += performance.now() - pausedAt; pausedAt = null; lastG = 0; input.release(); if (ac && opt.vol !== 'off') ac.resume(); if (ok) quit(); });
function showSound() { const on = opt.vol !== 'off'; $('sb-sound').textContent = on ? say('音あり', 'Sound on') : say('音なし', 'Sound off'); $('sb-sound').setAttribute('aria-pressed', String(on)); }
$('sb-sound').addEventListener('click', () => { if (opt.vol !== 'off') { lastVol = opt.vol; opt.vol = 'off'; stopVoice(); } else opt.vol = lastVol; save(); initAudio(); showSound(); SND.select(); });
// 押した瞬間に動かす。click は、キーボードでボタンを押したとき（detail が 0）だけ使う
const press = (el, fn) => { el.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); fn(); }); el.addEventListener('click', e => { if (!e.detail) fn(); }); el.addEventListener('contextmenu', e => e.preventDefault()); };
press($('sb-power'), usePower); press($('sb-jump'), () => onJump('button')); press($('sb-ff'), () => { game.ff = !game.ff; $('sb-ff').classList.toggle('on', game.ff); });
// キーボードを選んでいても、画面にさわって遊び始めたらボタンを出す
$('game-section').addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && game.method === 'key' && !game.pads) { game.pads = true; showPads(); } });
document.addEventListener('keydown', e => {
  if (!active() || e.altKey || e.ctrlKey || e.metaKey) return; if (e.key === ' ') { e.preventDefault(); if (!e.repeat) { if (game.who) { game.ff = !game.ff; $('sb-ff').classList.toggle('on', game.ff); } else usePower(); } return; }
  const i = '123456789'.slice(0, C.CONFIG.choices).indexOf(e.key); if (i >= 0 && asking && !e.repeat) { e.preventDefault(); const b = $('sb-choices').children[i]; if (b) pick(Number(b.dataset.n)); }
});
// スペースはパワー専用：直前にさわったボタンが、いっしょに押されないようにする
document.addEventListener('keyup', e => { if (e.key === ' ' && active()) e.preventDefault(); });
const relayout = () => { syncViewport(); if (document.body.classList.contains('game-active')) layout(); }; window.addEventListener('resize', relayout); if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
$('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#sb-result-body')) e.preventDefault(); }, { passive: false });

/* ── 先に20首を見て覚える（かるたドラゴンボートレースと同じ） ── */
function renderStudy() {
  const list = $('sb-study-list'); list.textContent = ''; const ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(LANG).note : null, nWeak = opt.set.filter(n => weak.has(n)).length;
  if (nWeak) list.insertAdjacentHTML('beforeend', `<p class="sb-weak-in">${say(`このうち${nWeak}首が、あなたの苦手札です（オレンジの枠）。`, `${nWeak} of these poem${nWeak > 1 ? 's are' : ' is'} your weak card${nWeak > 1 ? 's' : ''} (orange frame).`)}</p>`);
  [...opt.set].sort((a, b) => a - b).forEach(n => {
    const card = document.createElement('div'), pair = document.createElement('div'), w = weak.get(n); card.className = 'sb-study-card'; pair.className = 'sb-study-pair'; pair.setAttribute('aria-hidden', 'true'); if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', `<p class="sb-weak-tag"><b>${say('苦手札', 'Weak card')}</b>${note ? note(w.ok, w.recent) : ''}</p>`); }
    const q = document.createElement('div'), a = document.createElement('div'), p = document.createElement('p'); q.className = 'sb-sfuda sb-skami'; q.style.setProperty('--n', longest(kamiLines(n))); q.innerHTML = `<p>${kamiHTML(n)}</p>`; a.className = 'karuta_card sb-sfuda'; a.appendChild(p); face(p, n); if (REV()) pair.append(q, a); else pair.append(a, q); card.appendChild(pair);
    card.insertAdjacentHTML('beforeend', `<p class="sb-study-uta" lang="ja"><span>${kanaKamiHTML(n)}</span>　<span>${kanaShimo(n)}</span></p>${EN && songOf(n).modern_en ? `<p class="sb-study-en">${songOf(n).modern_en}</p>` : ''}<p class="sb-study-poet"><a href="${poemPage(n)}" target="_blank" rel="noopener">${noOf(n)}</a></p>`); list.appendChild(card);
  });
}
$('sb-study-btn').addEventListener('click', () => { if (!SONGS) return; initAudio(); SND.select(); $('sb-study-note').textContent = T.studyNote[opt.dir]; renderStudy(); $('sb-swap-msg').textContent = ''; document.documentElement.style.overflow = 'hidden'; $('sb-study').showModal(); $('sb-study-body').scrollTop = 0; });
$('sb-swap').addEventListener('click', () => { opt.set = newSet(opt.set); save(); renderStudy(); $('sb-study-body').scrollTop = 0; SND.select(); const m = $('sb-swap-msg'); m.textContent = ''; setTimeout(() => { m.textContent = say(`別の${SET_N}首に入れ替えました。`, `Switched to ${SET_N} different poems.`); }, 80); });
$('sb-study-close').addEventListener('click', () => $('sb-study').close()); $('sb-study-start').addEventListener('click', () => { $('sb-study').close(); startGame(); }); $('sb-study').addEventListener('click', e => { if (e.target === $('sb-study')) $('sb-study').close(); }); $('sb-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; });

/* ── 起動 ── */
showStart(); $('sb-load').textContent = say('歌を読み込み中…', 'Loading the poems…');
loadData().then(() => { $('sb-start').disabled = false; $('sb-study-btn').disabled = false; $('sb-load').textContent = ''; }).catch(() => { $('sb-load').textContent = say('読み込みに失敗しました。ページを読み込み直してください。', 'Could not load the poems. Please reload the page.'); });

if (DEBUG) window.SB = {
  C, opt, input, game, usePower, onJump, get R() { return R; }, get asking() { return asking; }, get timer() { return timer; }, get scene() { return scene; }, get run() { return run; },
  answer(right) { if (!asking || !asking.correct) return false; const ns = [...$('sb-choices').children].map(b => Number(b.dataset.n)); pick(right ? asking.correct : ns.find(x => x !== asking.correct)); return true; },
  // 自動で遊ぶ（テスト用）：ok … 正解率、time … 答えるまでの秒、e … ジャンプの合図、power … 高さが足りないときにパワーを使う
  auto(o = {}) { const P = { ok: .9, time: 1.2, e: .03, power: true, ...o }; bot = o === null ? null : { e: P.e, step() { if (P.power && !game.who && game.phase === 'ready' && $('sb-power').classList.contains('want')) usePower(); if (asking && timer.t >= P.time) window.SB.answer(Math.random() < P.ok); } }; },
};
