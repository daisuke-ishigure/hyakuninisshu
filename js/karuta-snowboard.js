/* 百人一首 かるたスノーボード（karuta-snowboard.html）の画面・音・出題・競技の流れ。
   ほかのファイル：ルールと動きの計算 js/karuta-snowboard-core.js、操作 js/karuta-snowboard-input.js、3D js/karuta-snowboard-scene.js、選手と板 js/karuta-snowboard-figure.js。歌は js/hyakunin.json。
   出題パネル・設定・先に20首を見て覚える・苦手札は、かるたドラゴンボートレースと同じ作り（そのファイルは使わない・変えない）。
   流れ：startGame → playGame（はじまり →〔次の技の知らせ → 出題（小技1・中技2・大技3問）→ 自分で滑る（下り・上り・方向転換）→ ジャンプ → 空中と着地（自動）〕を技のプログラムの順に→ ゴール（対戦では、1本滑り終えたら相手が1本滑る） → 結果）。
   滑りの計算は frame() が毎フレーム進める。出題・結果の順番は async 関数（myRun・playRace）が進める。
   ?debug で window.SB（テスト用）、?debug&fast=4 で時間を4倍速にできる。 */
import * as C from './karuta-snowboard-core.js?20261225-11';
import * as L from './karuta-snowboard-slope.js?20261225-09';
import { createInput } from './karuta-snowboard-input.js?20261225-11';
import { createScene } from './karuta-snowboard-scene.js?20261225-23';
import { wireQuit, closeQuit } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-02';
import { askMode } from './quiz-ask.js?20261226-01';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search), DEBUG = params.has('debug');
const SPEED = DEBUG ? Math.max(.1, Number(params.get('fast')) || 1) : 1;
const CANCEL = Symbol('cancel');
const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const COARSE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'karuta-snowboard-opt', REC_KEY = 'karuta-snowboard-record100';
const OPT_DEFAULT = { event: 'hp', team: 'panda', mode: 'vs', diff: 'easy', dir: 'kami', kmr: 'off', ctrl: COARSE ? (typeof window.DeviceMotionEvent !== 'undefined' ? 'tilt' : 'touch') : 'key', sens: 'mid', voice: 'on', vol: 'mid' };
const OPT_VALUES = { event: Object.keys(L.EVENTS), team: ['panda', 'lion', 'penguin', 'sheep', 'rabbit'], mode: ['solo', 'vs'], diff: Object.keys(C.CONFIG.difficulty), dir: ['kami', 'shimo'], kmr: ['on', 'off'], ctrl: ['tilt', 'touch', 'key'], sens: Object.keys(C.SENS), voice: ['on', 'ear', 'off'], vol: ['off', 'low', 'mid', 'high'] };
function readJSON(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } }
const opt = Object.assign({ ...OPT_DEFAULT }, (() => { const v = readJSON(OPT_KEY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })());
Object.entries(OPT_VALUES).forEach(([k, vs]) => { if (!vs.includes(opt[k])) opt[k] = OPT_DEFAULT[k]; });
const save = () => saveJSON(OPT_KEY, opt), D = () => C.CONFIG.difficulty[opt.diff], REV = () => opt.dir === 'shimo', E = () => L.EVENTS[opt.event], RACE = () => !!E().race, VS = () => RACE() && opt.mode === 'vs', GRAB = () => VS() && opt.event === 'sx';   // 対戦できるのは、スノーボードクロスとパラレル大回転だけ。GRAB … クロスの対戦（札は早い者勝ち）

// 言語：英語版を作るときは <html lang="en"> のページから同じ js を読む。say(日本語, 英語) で画面の文を選ぶ（技の名前は core の ja・en）
const EN = document.documentElement.lang === 'en', LANG = EN ? 'en' : 'ja', say = (ja, en) => (EN ? en : ja), secs = v => `${v}${say('秒', 's')}`;
const TEAMS = { panda: { name: say('パンダ', 'Panda'), icon: '🐼' }, lion: { name: say('ライオン', 'Lion'), icon: '🦁' }, penguin: { name: say('ペンギン', 'Penguin'), icon: '🐧' }, sheep: { name: say('ひつじ', 'Sheep'), icon: '🐑' }, rabbit: { name: say('ウサギ', 'Rabbit'), icon: '🐰' } }, KINDS = Object.keys(TEAMS);
const foeOf = () => (opt.team === 'panda' ? 'lion' : 'panda'), team = () => ({ me: TEAMS[opt.team], foe: TEAMS[foeOf()] });
// いっしょに滑る選手：[あなた, 相手…]。クロスの相手は、残りの4種類から3人
const pickCrew = () => (opt.event === 'sx' ? [opt.team, ...C.shuffle(KINDS.filter(k => k !== opt.team)).slice(0, 3)] : [opt.team, foeOf()]), crewIds = () => game.crew.map(k => KINDS.indexOf(k));
const LABEL = EN ? { easy: 'Easy', normal: 'Normal', hard: 'Hard' } : { easy: 'やさしい', normal: 'ふつう', hard: 'むずかしい' };
const T = EN ? {
  event: { hp: 'Halfpipe', ba: 'Big Air', ss: 'Slopestyle', sx: 'Snowboard Cross', gs: 'Parallel Giant Slalom' },
  eventHint: { hp: 'Ride up the walls and do 4 tricks. Answer one more question in the air to land each one.', ba: 'One huge jump. Answer one more question in the air to land it.', ss: 'Ride a course of 2 rails and 2 jumps. Answer one more question during each trick to land it.', sx: 'Race down a bumpy, winding course. Right answers make you faster.', gs: 'Race side by side between gates. You ride the red and blue courses once each, and the total time counts.' },
  raceHint: { easy: '12 seconds per question. Your rivals are relaxed.', normal: '7 seconds per question. Your rivals are fast.', hard: '4.5 seconds per question. Your rivals are very fast.' },
  modeHint: { solo: 'Ride alone and go for your best time.', vs: { sx: 'Four riders go for the same card. Only the first to take it speeds up.', gs: 'Race one rival. The faster total time wins.' } },
  ctrlHint: { tilt: 'Tilt your phone left or right to steer, even during questions, and flick it up to jump. Spins and landings are automatic.', touch: 'Hold ← or → to steer and tap the jump button. Spins and landings are automatic.', key: '← → to steer, ↑ to jump, Space for power. Spins and landings are automatic.' },
  lead: { kami: 'Look at the upper verse and choose its lower-verse card.', shimo: 'Look at the lower-verse card and choose its upper verse.' }, lead4: 'Questions keep coming until just before the jump. The more you get right, the harder the trick. One more comes in the air: get it right to land.', lead5: 'Four riders go for the same card. Only the first to take it speeds up.', lead3: 'Answer one after another as you ride. Right answers make you faster.', lead6: 'Each trick has 5 questions. The more you get right, the harder the trick. One more comes during the trick: get it right to land.',
  studyNote: { kami: 'Look at the right card (upper verse) and choose the left card (lower verse).', shimo: 'Look at the right card (lower verse) and choose the left card (upper verse).' },
  tag: { kami: 'Upper verse', shimo: 'Lower verse' }, role: { kami: 'Choose the lower verse', shimo: 'Choose the upper verse' }, zone: ['Very fast', 'Fast', 'Normal'], ok: ['Correct', 'Correct! Fast', 'Correct! Very fast'],
  tilt: { idle: 'Press the button below and try moving your phone.', ok: 'Ready. Try flicking your phone up.', denied: 'Motion access is not allowed. You can play with the on-screen buttons.', none: 'Motion sensors are not available. You can play with the on-screen buttons.', wait: 'Checking the sensors…', jump: 'Jump!' },
  grade: { perfect: 'Perfect', clean: 'Clean', crash: 'Snowman' }, size: ['', 'Small trick', 'Medium trick', 'Big trick'], part: { trick: 'Trick level', acc: 'Correct answers', fast: 'Answer speed', jump: 'Jump timing' },
} : {
  event: { hp: 'ハーフパイプ', ba: 'ビッグエア', ss: 'スロープスタイル', sx: 'スノーボードクロス', gs: 'パラレル大回転' },
  eventHint: { hp: '左右の壁を上って、技を4回決めます。空中で出る問題に正解すると、着地できます。', ba: '大きなジャンプ台で、1回だけ跳びます。空中で出る問題に正解すると、着地できます。', ss: 'レールとジャンプ台が2つずつあるコースを滑ります。技の途中で出る問題に正解すると、着地できます。', sx: '起伏とカーブのあるコースを滑るレースです。正解するほど速くなります。', gs: '旗門の間を滑るレースです。赤と青のコースを1本ずつ滑り、合計タイムで競います。' },
  raceHint: { easy: '1問12秒。相手はゆっくりです。', normal: '1問7秒。相手は速いです。', hard: '1問4.5秒。相手はとても速いです。' },
  modeHint: { solo: '1人で滑って、自己ベストをめざします。', vs: { sx: '4人で同じ札を取り合います。最初に取った人だけが加速します。', gs: '相手と1対1で、合計タイムを競います。' } },
  ctrlHint: { tilt: 'スマホを左右に傾けて方向を変え、上へ急に動かしてジャンプします。回転と着地は自動です。', touch: '画面の ← → で方向を変え、ジャンプボタンで跳びます。回転と着地は自動です。', key: '← → で方向転換、↑ でジャンプ、スペースでパワーです。回転と着地は自動です。' },
  lead: { kami: '上の句を見て、下の句の札を選びます。', shimo: '下の句の札を見て、上の句を選びます。' }, lead4: 'ジャンプ台の直前まで、次々に出題します。正解するほど、難しい技を出せます。跳んだら空中でもう1問。正解すると着地できます。', lead5: '4人で同じ札を取り合います。最初に取った人だけが加速します。', lead3: '滑りながら次々に答えます。正解すると加速します。', lead6: '1つの技に5問。正解するほど、難しい技を出せます。技の途中でもう1問。正解すると着地できます。',
  studyNote: { kami: '右の札（上の句）を見て、左の札（下の句）を選びます。', shimo: '右の札（下の句）を見て、左の札（上の句）を選びます。' },
  tag: { kami: '上の句', shimo: '下の句' }, role: { kami: '下の句を選ぼう', shimo: '上の句を選ぼう' }, zone: ['とても速い', '速い', 'ふつう'], ok: ['正解', '正解！速い', '正解！とても速い'],
  tilt: { idle: '下のボタンを押して、スマホを動かしてみてください。', ok: '使えます。スマホを上へ急に動かして、試してみてください。', denied: 'センサーの使用が許可されていません。画面のボタンで遊べます。', none: 'この端末ではセンサーが使えません。画面のボタンで遊べます。', wait: 'センサーを調べています…', jump: 'ジャンプ！' },
  grade: { perfect: '完ぺき', clean: '成功', crash: '雪だるま' }, size: ['', '小技', '中技', '大技'], part: { trick: '技の難しさ', acc: '正解', fast: '答える速さ', jump: 'ジャンプ' },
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

/* ── 音（Web Audio で作る雪・風・板の音と、歓声などの音のファイル） ── */
const VOL = { off: 0, low: .2, mid: .48, high: .9 };
let ac = null, master = null, fx = null, noiseBuf = null, files = null, bed = null;
function initAudio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC(); master = ac.createGain(); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; lim.attack.value = .004; lim.release.value = .2; const out = ac.createGain(); out.gain.value = .9; fx = ac.createGain(); fx.gain.value = 1.6; fx.connect(master); master.connect(lim); lim.connect(out); out.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume(); master.gain.value = VOL[opt.vol];
  if (!files && opt.vol !== 'off') { files = {}; ['success', 'big-applause', 'applause', 'crowd-disappointment', 'charge', 'fall-down', 'victory'].forEach(f => { const get = n => fetch(`sound/${f}.mp3?20261224-01`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => ac.decodeAudioData(a)).then(b => { files[f] = b; }).catch(() => { if (n) setTimeout(() => get(n - 1), 1500); }); get(4); }); }   // 読み込みに失敗したら、少し待ってやり直す
}
const soundOn = () => ac && opt.vol !== 'off' && !document.hidden;
function playFile(f, vol = .8) { if (!soundOn() || !files || !files[f]) return false; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = files[f]; g.gain.value = vol; s.connect(g); g.connect(fx); s.start();
  if (f === 'big-applause') clap = g; else if (f === 'victory') { stopFanfare(); fanfare = s; if (clap) clap.gain.setTargetAtTime(.15, ac.currentTime, .25); }   // victory.mp3 が聞こえるように、残っている拍手を小さくする
  return true;
}
let fanfare = null, clap = null; const stopFanfare = () => { if (fanfare) { try { fanfare.stop(); } catch (e) { /* もう鳴り終わっている */ } fanfare = null; } };
function tone(freq, dur, { type = 'square', vol = .12, at = 0, to = null } = {}) {
  if (!soundOn()) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(g); g.connect(fx); o.start(t); o.stop(t + dur + .02);
}
function noise(dur, { vol = .2, at = 0, freq = 1200, q = .8, to = null, attack = .005, type = 'bandpass' } = {}) {
  if (!soundOn()) return; const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q; if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(f); f.connect(g); g.connect(fx); s.start(t, Math.random() * 2); s.stop(t + dur + .02);
}
const thud = (f, vol, at = 0) => { tone(f, .22, { type: 'sine', vol, at, to: f * .45 }); };
// ずっと鳴っている音：雪をけずる板の音（速さと曲がり方で変わる）と、空中の風の音
function bedStart() {
  if (bed || !ac) return; const line = (freq, q) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; b.type = 'bandpass'; b.frequency.value = freq; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(fx); s.start(0, Math.random() * 2); return { b, g }; };
  bed = { carve: line(2600, .5), low: line(520, .6), wind: line(700, .8) };
}
function bedStep(on) {
  if (!bed) return; const t = ac.currentTime, r = R, set = (p, v, c = .07) => p.setTargetAtTime(v, t, c), v = r ? C.speedOf(r) : 0, air = r && r.mode === 'air', a = r ? C.wallAngle(r.w) : 0, turn = Math.max(0, 1 - Math.abs(r ? r.vw : 0) / 6) * a, q = voice ? .55 : 1, skid = r && r.mode === 'approach' ? Math.min(1, r.off / 25) : 0;  // 読み上げの間は、雪と風の音を小さく
  set(bed.carve.g.gain, on && r && !air && !scene.falling ? (.09 + v * .021 + turn * .34 + (r.mode === 'approach' ? .1 + a * .16 + Math.abs(r.yaw) * .1 + skid * .3 : 0)) * q : 0); set(bed.carve.b.frequency, (1500 + v * 190 + turn * 900 - skid * 900)); set(bed.low.g.gain, on && r && !air ? (.08 + v * .018) * q : 0); set(bed.wind.g.gain, on && r ? (air ? .3 + Math.min(.25, Math.abs(r.air.wp) * .03) : Math.min(.34, v * .006 + v * v * .0008)) * q : 0, .12); set(bed.wind.b.frequency, (air ? 620 + Math.abs(r.air.wp) * 60 : 420 + v * 36));
}
const SND = {
  select: () => tone(1320, .05, { vol: .08 }), tick: () => tone(1760, .03, { vol: .06 }),
  ok: () => { tone(988, .07, { vol: .1 }); tone(1319, .07, { vol: .1, at: .07 }); tone(1976, .14, { vol: .08, at: .14 }); }, ng: () => { tone(160, .3, { vol: .12 }); }, late: () => tone(220, .22, { vol: .08, type: 'triangle' }),
  pop: g => { thud(150, .6); if (g) noise(.045, { vol: .8, freq: 3300, q: 1.4, attack: .002 }); noise(.9, { vol: .16, freq: 5200, q: .5, at: .3, attack: .2 }); noise(.12, { vol: .7, freq: 1500, q: .5 }); noise(.5, { vol: g ? .55 : .3, freq: 2600, to: 1200, q: .4, at: .03 }); }, whoosh: v => noise(.34, { vol: .3 + v * .25, freq: 500, to: 1700, q: 1.1, attack: .13 }),
  grab: () => { thud(230, .4); noise(.07, { vol: .5, freq: 2100, q: .7 }); },
  land: g => { thud(g === 'crash' ? 80 : 100, .9); noise(.2, { vol: .9, freq: 600, q: .4 }); noise(.8, { vol: .7, freq: 3000, to: 1400, q: .35, at: .04, attack: .03 }); if (g === 'crash') { [.25, .55, .85, 1.1].forEach((a, i) => { thud(90 - i * 8, .5, a); noise(.25, { vol: .4, freq: 900, q: .5, at: a }); }); } },
  burst: () => { noise(.5, { vol: .8, freq: 1200, to: 3000, q: .4 }); thud(120, .6); },
  boost: () => { noise(.35, { vol: .9, freq: 700, to: 3400, q: .7, attack: .04 }); noise(1.5, { vol: .7, freq: 2600, to: 700, q: .5, at: .12, attack: .1 }); thud(90, .8); },
  lift: n => { tone(62, .5, { type: 'sine', vol: .55, to: 34 }); noise(1.1, { vol: .5 + n * .1, freq: 380, to: 2200, q: .8, at: .03, attack: .3 }); },   // 飛び出し：低い響きと、上へぬける風
  gate: () => tone(1568, .07, { vol: .07 }), count: () => tone(660, .14, { vol: .16 }), go: () => { tone(1320, .5, { vol: .18 }); noise(.5, { vol: .6, freq: 700, to: 2600, q: .6, attack: .03 }); },
  rail: () => { tone(420, 1.3, { type: 'sawtooth', vol: .035, to: 360 }); noise(1.35, { vol: .55, freq: 3600, to: 2900, q: 5, attack: .02 }); noise(.08, { vol: .8, freq: 1800, q: 1 }); },   // レールをこする音
  rush: (k = .5) => { thud(110 - 30 * k, .5 + .45 * k); noise(.3, { vol: .6 + .35 * k, freq: 900, to: 2000 + 1600 * k, q: .6, attack: .02 }); noise(.9 + k, { vol: .5 + .45 * k, freq: 420, to: 1500 + 2200 * k, q: .7, at: .05, attack: .35 }); if (k > .6) tone(48, .55, { type: 'sine', vol: .5, to: 95 }); },
  mole: () => { tone(520, .09, { vol: .14 }); tone(780, .16, { vol: .14, at: .1 }); noise(.25, { vol: .5, freq: 500, q: .7 }); }, stop: T => { thud(120, .5); noise(T + .25, { vol: .95, freq: 3400, to: 900, q: .45, attack: .04 }); noise(T * .7, { vol: .5, freq: 700, to: 300, q: .6, attack: .05 }); }, hide: () => { tone(880, .12, { vol: .09, to: 520, type: 'sine' }); noise(.18, { vol: .4, freq: 900, q: .6 }); }, mound: () => { thud(110, .8); noise(.45, { vol: .8, freq: 1500, to: 700, q: .4 }); }, bump: () => { thud(130, .9); noise(.3, { vol: .8, freq: 700, q: .5 }); tone(300, .3, { vol: .1, to: 110, type: 'triangle', at: .05 }); },   // 正解の加速：けり出す音と、だんだん高くなる風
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
  const side = W / H > 1.12 && W >= 520, stack = side && H >= 560, K = C.CONFIG.choices, GAP = W / H > 1.12 && W >= 520 ? (H < 560 ? 4 : 8) : 3, HEAD = quizAsk.h + 26 + 20 + 21 + 16 + 21 + 12;
  quiz.classList.toggle('side', side); quiz.classList.toggle('row', true); quiz.classList.toggle('low', side && !stack); let pw = W, ph = 0, qh, cw;
  if (stack) {   // パソコンなど：問題の札は右・答えの札3枚は左に、横1列（ほかの3Dゲームと同じ並び・大きさ）
    pw = Math.min(720, Math.max(400, W * .54)); const inW = pw - 26 - 4 - K * GAP; qh = Math.min(inW / (quizAsk.card * .7 + K * 312 / 438), H - top - 16 - HEAD - 38, quizAsk.cap(260)); cw = qh * 312 / 438; ph = qh + HEAD + 38;
  } else { if (side) pw = Math.min(640, Math.max(320, W * .6)); const inW = pw - (side ? 22 : 10) - 4 - K * GAP, inH = side ? H - top - 12 - 104 - quizAsk.h : Math.min(H * .36, 270); qh = Math.min(inW / (quizAsk.card * .7 + K * 312 / 438), inH, 270); cw = qh * 312 / 438; ph = qh + (side ? 104 + quizAsk.h : HEAD + 14); }
  css('--pw', pw); css('--ph', ph); css('--qh', Math.floor(qh)); css('--cw', Math.floor(cw)); css('--gap', GAP); if (window.FudaFace) window.FudaFace.fit($('sb-choices'));
  view.W = W; view.H = H; view.CH = H + gv.ext(); view.full = { x: 0, y: 0, w: W, h: H }; view.quiz = side ? { x: 0, y: top, w: W - pw - 16, h: H - top } : { x: 0, y: top, w: W, h: Math.max(90, H - top - ph) }; if (!view.cur) view.cur = { ...view.full }; placeView(); if (scene) scene.size(W, view.CH);
}
const panelOpen = () => !$('sb-quiz').classList.contains('away');
function placeView() { const sec = $('game-section'), top = $('sb-top').offsetHeight + 8, v = panelOpen() ? view.quiz : { x: 0, y: top, w: view.W, h: view.H - top }, el = $('sb-view'); [['--vx', v.x], ['--vy', v.y], ['--vw', v.w], ['--vh', v.h]].forEach(([k, x]) => sec.style.setProperty(k, `${Math.round(x)}px`)); el.classList.toggle('wide', v.w > v.h * 1.2); }
function panel(open) { $('sb-quiz').classList.toggle('away', !open); placeView(); }
function stepView() { const want = panelOpen() ? view.quiz : view.full, c = view.cur; ['x', 'y', 'w', 'h'].forEach(k => { c[k] += (want[k] - c[k]) * .12; }); }
const gv = gameViewport({ relayout: () => relayout(), bg: '#bcd9f0', canvas: '#sb-canvas', panels: { '#sb-quiz': '#f6ecd8' }, fills: ['#sb-result', '#sb-fade'] });
function syncViewport() { gv.sync(); }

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
// 出題のモード：ふつう・音のみ・音なし（js/quiz-ask.js）
const quizAsk = askMode({ quiz: 'sb-quiz', body: 'sb-qbody', opt, heard: () => !!ac && opt.vol !== 'off', now: () => gnow(), layout: () => layout(), song: n => songOf(n), rev: () => REV(), slim: true });
const vbuf = new Map(); let voice = null, voiceTok = 0;
function loadVoice(n) {
  if (!ac || opt.voice === 'off' || opt.vol === 'off') return null; if (!vbuf.has(n)) { if (vbuf.size > 4) vbuf.delete(vbuf.keys().next().value); vbuf.set(n, fetch(`sound/d_${String(n).padStart(3, '0')}.mp3?v=20260527`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => ac.decodeAudioData(a)).catch(() => { vbuf.delete(n); return null; })); } return vbuf.get(n);
}
async function readSong(n) {
  stopVoice(); quizAsk.show(n); const tok = ++voiceTok, b = await loadVoice(n); if (!b && tok === voiceTok) quizAsk.lost(n); if (!b || tok !== voiceTok || !soundOn()) return; const s = ac.createBufferSource(), g = ac.createGain(), from = REV() ? SHIMO_AT[n - 1] / 100 - .08 : 0, len = REV() ? b.duration - from : KAMI_END[n - 1] / 100 + .15;
  s.buffer = b; g.gain.value = 1.7; s.connect(g); g.connect(master); s.start(0, from, len); voice = { s, g }; s.onended = () => { if (voice && voice.s === s) voice = null; };
}
function stopVoice() { voiceTok++; quizAsk.full(); if (!voice) return; const v = voice; voice = null; try { v.g.gain.setTargetAtTime(0, ac.currentTime, .04); v.s.stop(ac.currentTime + .2); } catch (e) { /* もう止まっている */ } }
const text = (id, s) => { const el = $(id); if (el.dataset.t !== s) { el.dataset.t = s; el.innerHTML = s; } }, show = (id, on) => { const e = $(id); if (e.hidden === on) e.hidden = !on; };

/* ── 1回の競技のようす ── */
let R = null, asking = null, timer = null, lastTick = 0;
const blank = () => ({ total: 0, power: C.CONFIG.power.start, combo: 0, best: 0, tricks: [], sum: {}, ride: null, dist: 0 });
const game = { live: false, who: 0, side: [null, null], deck: null, asked: [], answers: [], missed: [], times: [], power: 0, boostT: 0, rushT: 0, slowMo: 0, ff: false, method: 'key', pads: false, trick: null, quiz: null, phase: '', jump: 0 };
const phase = p => { game.phase = p; $('game-section').classList.remove('stopping'); $('game-section').classList.toggle('open', !!E().open); const c = $('game-section').classList; ['approach', 'air'].forEach(k => c.toggle(k, k === p)); show('sb-lip', false); show('sb-steer', p === 'approach'); show('sb-air', p === 'air'); $('sb-power').classList.remove('want'); c.remove('late'); };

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
function pick(n) { if (!asking) return; const g = game.grab; if (g) { if (g.locked || g.out.has(n)) return; if (n !== asking.correct) { grabMiss(0, n); return; } settle({ by: 0, pick: n, time: timer.t }); return; } settle({ pick: n, time: timer.t }); }
function stepTimer(dt) {
  const el = $('sb-timer'), bar = $('sb-bar'); if (!bar.firstChild) bar.innerHTML = `<i style="--w:34%">${T.zone[0]}</i><i style="--w:28%">${T.zone[1]}</i><i style="--w:38%">${T.zone[2]}</i><b></b>`;
  if (!timer) { text('sb-timer', ''); bar.style.setProperty('--p', 0); return; } if (!timer.stop) timer.t += dt; const left = Math.max(0, timer.lim - timer.t), p = Math.min(1, timer.t / timer.lim);
  text('sb-timer', secs(left.toFixed(1))); el.className = `${left < 3 ? 's1' : ''}${timer.stop ? ' stop' : ''}`; bar.classList.toggle('stop', !!timer.stop); bar.style.setProperty('--p', p); [.34, .62, 2].forEach((z, i) => bar.children[i].classList.toggle('past', p > z));
  if (!timer.stop && game.grab) stepGrab(); if (!timer.stop) { const s = Math.ceil(left); if (left > 0 && s <= 3 && s !== lastTick) SND.tick(); lastTick = s; if (timer.t >= timer.lim) settle({ pick: null, time: timer.lim }); }
}
/* 正解で加速・まちがいで減速。quick 0〜1 は答えの速さ（C.quickOf）。速く答えるほど、加速も演出も大きい */
function speedUp(ok, quick) { const v0 = R.vs; (RACE() ? L : C).shift(R, ok, quick); if (ok) game.gain = Math.round((R.vs - v0) * 3.6); speedShow(ok, quick); }
function speedShow(ok, quick) {
  const el = $('sb-speed'); el.classList.remove('up', 'down'); void el.offsetWidth; el.classList.add(ok ? 'up' : 'down'); game.rushT = ok ? .8 + 1.2 * quick : 0; if (ok) { SND.rush(quick); scene.boost(.75 + 1.2 * quick); buzz(quick > .6 ? [25, 20, 60] : 25); } else scene.slow();
}
async function askOne(label, up) {   // 1問出して答えを待つ。レースが終わって打ち切られたら null
    const q = game.quiz, S = game, n = S.nextN, lim = D().limit; $('sb-role').textContent = T.role[opt.dir]; text('sb-count', label); showQuestion(n); renderChoices(C.choicesFor(n, opt.set)); $('sb-msg').innerHTML = ''; readSong(n); const tok = run, r = await ask(n, lim); if (tok !== run) throw CANCEL; if (r.stop) { stopVoice(); return null; }
    const ok = r.pick === n, rk = C.answer(q, ok, r.time, lim); S.asked.push(n); S.answers.push({ n, ok }); markChoices(n, r.pick); stopVoice();
    if (ok) { S.times.push(r.time); SND.ok(); buzz(20); $('sb-msg').innerHTML = `<b class="ok">${T.ok[rk]}</b>　${secs(r.time.toFixed(1))}`; fill(C.CONFIG.power.ok + C.CONFIG.power.fast * rk / 2); }
    else { if (r.pick == null) { SND.late(); $('sb-msg').innerHTML = say('<b class="ng">時間切れ</b>　緑の枠が正解です', '<b class="ng">Time’s up</b>　The green one is right'); } else { SND.ng(); $('sb-msg').innerHTML = say('<b class="ng">ちがいます</b>　緑の枠が正解です', '<b class="ng">Not that one</b>　The green one is right'); } S.deck.again(n); if (!S.missed.includes(n)) S.missed.push(n); }
    S.nextN = S.deck.next(); loadVoice(S.nextN);   // 次の歌の声を先に読み込んでおく
    speedUp(ok, C.quickOf(r.time, lim)); if (ok) pop(`${up} <small>+${game.gain}km/h</small>`, 'green gain'); return ok;
}
/* ── クロスの対戦：札は早い者勝ち（相手の答え方は L.grabPlan。相手も同じ時計 timer.t で答える） ── */
const badge = (n, id, miss) => { const b = $('sb-choices').querySelector(`[data-n="${n}"]`); if (!b) return; let w = b.querySelector('.sb-by'); if (!w) { w = document.createElement('span'); w.className = 'sb-by'; b.appendChild(w); } w.insertAdjacentHTML('beforeend', `<i class="${miss ? 'miss' : 'took'}">${TEAMS[game.crew[id]].icon}</i>`); };
const placeOf = id => 1 + game.racers.filter(r => r.s > game.racers[id].s).length;
// お手つき：少し減速し、この問題はもう答えられない。まちがいと分かった札は、だれも選べなくなる
function grabMiss(id, n) {
  const g = game.grab, b = $('sb-choices').querySelector(`[data-n="${n}"]`); g.out.add(n); badge(n, id, true); if (b) { b.disabled = true; b.classList.add('ng'); } L.fault(game.racers[id]);
  if (id) { $('sb-msg').innerHTML = say(`${NAMES()[id]}がお手つき`, `Wrong card by ${NAMES()[id]}`); if (g.locked) L.hurry(g.plan, timer.t); }
  else { g.locked = true; SND.ng(); scene.slow(); $('sb-choices').classList.add('locked'); $('sb-msg').innerHTML = say('<b class="ng">お手つき</b>　次の問題まで待とう', '<b class="ng">Wrong card</b>　Wait for the next question'); L.hurry(g.plan, timer.t); const el = $('sb-speed'); el.classList.remove('up', 'down'); void el.offsetWidth; el.classList.add('down'); }
  if (g.locked && !g.plan.length) settle({ by: null, time: timer.t });
}
function stepGrab() {
  const g = game.grab;
  while (asking && g.plan.length && g.plan[0].t <= timer.t) { const p = g.plan.shift(), wrong = C.shuffle(g.wrong.filter(n => !g.out.has(n)))[0]; if (p.ok || wrong == null) settle({ by: p.id, time: timer.t }); else grabMiss(p.id, wrong); }
}
async function grabOne(label) {   // 1問を4人で取り合う。戻り値：あなたが取れたか（レースが終わったら null）
  const q = game.quiz, S = game, n = S.nextN, lim = D().limit, nums = C.choicesFor(n, opt.set); $('sb-role').textContent = T.role[opt.dir]; text('sb-count', label); showQuestion(n); renderChoices(nums); $('sb-choices').classList.remove('locked'); $('sb-msg').innerHTML = ''; readSong(n);
  const g = S.grab = { plan: L.grabPlan(opt.diff, [...songOf(n).kimariji].length || 3, lim), wrong: nums.filter(x => x !== n), out: new Set(), locked: false }, tok = run, r = await ask(n, lim); if (S.grab === g) S.grab = null; if (tok !== run) throw CANCEL; if (r.stop) { stopVoice(); return null; }
  const mine = r.by === 0, rival = r.by > 0, quick = C.quickOf(r.time, lim); S.asked.push(n); stopVoice(); $('sb-choices').querySelectorAll('.sb-choice').forEach(b => { b.disabled = true; const m = Number(b.dataset.n); if (m === n) b.classList.add(mine ? 'ok' : 'answer'); else if (!g.out.has(m)) b.classList.add('dim'); });
  if (r.by != null) { S.took[r.by]++; badge(n, r.by, false); }
  if (mine) {
    const rk = C.answer(q, true, r.time, lim), v0 = R.vs; S.answers.push({ n, ok: true }); S.times.push(r.time); SND.ok(); $('sb-msg').innerHTML = `<b class="ok">${T.ok[rk]}</b>　${secs(r.time.toFixed(1))}`; fill(C.CONFIG.power.ok + C.CONFIG.power.fast * rk / 2);
    L.take(R, quick, placeOf(0)); S.gain = Math.round((R.vs - v0) * 3.6); speedShow(true, quick); pop(`${say('取った！', 'Got it!')} <small>+${S.gain}km/h</small>`, 'green gain');
  } else {
    // 先に取られただけなら、減速も苦手札の記録もしない。お手つきと時間切れだけを記録する
    if (g.locked || !rival) { C.answer(q, false, r.time, lim); S.answers.push({ n, ok: false }); if (!S.missed.includes(n)) S.missed.push(n); } S.deck.again(n);
    if (rival) { const a = S.racers[r.by], name = NAMES()[r.by]; L.take(a, quick, placeOf(r.by)); a.stock = Math.min(1, a.stock + .12); if (a.stock >= .5 && Math.random() < .5) { a.stock -= .5; L.turbo(a); } SND.whoosh(.6); $('sb-msg').innerHTML = say(`<b class="ng">${name}が取りました</b>　緑の枠が正解です`, `<b class="ng">${name} took it</b>　The green one is right`); pop(say(`${name}が取った！`, `${name} got it!`), 'bad'); }
    else { if (!g.locked) SND.late(); $('sb-msg').innerHTML = say('<b class="ng">だれも取れませんでした</b>　緑の枠が正解です', '<b class="ng">Nobody got it</b>　The green one is right'); }
  }
  S.nextN = S.deck.next(); loadVoice(S.nextN); return mine;
}
async function askSongs() {
  const N = C.CONFIG.ask, q = game.quiz;
  if (E().ask) {   // ビッグエア：ジャンプ台の直前（stepOpenRun が askOn を下ろすとき）まで、次々に出題する
    game.askOn = true; game.askT = 0;
    for (let i = 1; game.askOn; i++) { const ok = await askOne(say(`${i}問目`, `Question ${i}`), C.stepOf(q) < N ? say('技レベルアップ！', 'Trick up!') : say('加速！', 'Faster!')); if (ok == null) break; setTrick(ok); if (game.askOn) await wait(ok ? 650 : 1100); }
    timer = null; return q;
  }
  for (let i = 0; i < N; i++) { const ok = await askOne(say(`${i + 1}/${N}問目`, `${i + 1}/${N}`), say('技レベルアップ！', 'Trick up!')); setTrick(ok); await wait(ok ? 850 : 1300); }
  timer = null; return q;
}

/* ── パワー：一気に加速する。まちがいや雪だるまで落ちた速さと高さを取りもどせる ── */
function fill(v) { const was = game.power; game.power = Math.min(1, game.power + v); if (was < .5 && game.power >= .5) setTimeout(() => { playFile('charge', .7); }, 500 / SPEED); }
// 正解の数とパワーで、いまの技を決める。跳ぶ前なら、ねらいの高さも合わせる
function setTrick(up) { game.trick = game.steps[C.stepOf(game.quiz)]; game.up = up; if (game.phase === 'ready' || R.mode === 'approach') { R.dir = Math.sign(game.trick.rot); R.plan = game.trick.h * C.heightRate(game.quiz, R.gear, D()); } hudTrick(); }
function usePower() {
  if (RACE()) { if (!R || !game.racing) return; if (game.power < C.CONFIG.power.cost - 1e-6) { pop(say('パワーが足りない', 'Not enough power'), 'bad'); return; } game.power -= C.CONFIG.power.cost; L.turbo(R); game.boostT = 3; SND.boost(); scene.boost(2.2); buzz([40, 30, 90]); pop(say('パワー全開！', 'Full power!'), 'gold big'); return; }
  if (!R || game.who || !game.live || !game.quiz || game.side[0].tricks.length > game.jump || R.mode === 'air' || R.press != null && R.mode === 'approach') return;
  if (game.power < C.CONFIG.power.cost - 1e-6) { pop(say('パワーが足りない', 'Not enough power'), 'bad'); return; } game.power -= C.CONFIG.power.cost; boostNow(); buzz([40, 30, 90]); pop(say('パワー全開！', 'Full power!'), 'gold big');
}
function boostNow() { C.power(R, game.quiz); game.boostT = 2.6; SND.boost(); scene.boost(2.2); setTrick(true); }

/* ── 上と横の表示 ── */
const lampsHTML = (t, q) => `<div class="sb-lamps">${say('正解', 'Correct')} ${Array.from({ length: C.CONFIG.ask }, (_, i) => `<i class="${i < q.ok ? 'on' : i < q.asked && !E().ask ? 'ng' : ''}"></i>`).join('')}</div>`, sizeTag = n => `<em class="sb-size s${n}">${T.size[n]}</em>`;
function hudTrick() {   // いまの技と、次の正解で出せる技
  const q = game.quiz, t = game.trick; if (!t || !q || !R) { text('sb-trick', ''); return; } const n = C.stepOf(q), next = q.asked < C.CONFIG.ask && n < C.CONFIG.ask ? game.steps[n + 1] : null;
  text('sb-trick', `<span class="nm${game.up ? ' up' : ''}">${sizeTag(t.size)}${tn(t)}</span>${lampsHTML(t, q)}<div class="sb-next">${next ? `${say('次の正解で', 'Next:')} <b>${tn(next)}</b>` : n >= C.CONFIG.ask ? `<b>${say('最高の技！', 'Top trick!')}</b>` : say('この技に挑戦！', 'Go for this trick!')}</div>`);
}
function hudTop() {
  $('sb-me-box').lastElementChild.textContent = RACE() ? say('位', '') : say('点', 'pts'); $('game-section').classList.toggle('race', RACE()); $('game-section').classList.toggle('mid', !!E().air); $('game-section').classList.toggle('nodist', opt.event === 'ba' && !game.askOn); if (RACE()) { $('sb-foe-box').hidden = true; $('sb-me-i').textContent = team().me.icon; $('sb-me-box').classList.add('turn'); text('sb-combo', ''); return; }
  const [a, b] = game.side; text('sb-me', String(a.total)); $('sb-me-i').textContent = team().me.icon; $('sb-foe-box').hidden = !VS(); if (VS()) { text('sb-foe', String(b.total)); $('sb-foe-i').textContent = team().foe.icon; } $('sb-me-box').classList.toggle('turn', !game.who); $('sb-foe-box').classList.toggle('turn', !!game.who);
  const now = game.side[game.who].tricks; text('sb-round', E().jumps < 2 ? say('ジャンプ<br>1回勝負', 'One<br>jump') : `${opt.event === 'ss' ? say('セクション', 'Section') : say('ジャンプ', 'Jump')} ${Math.min(game.jump + 1, E().jumps)}/${E().jumps}<br>${Array.from({ length: E().jumps }, (_, i) => `<i class="${now[i] ? now[i].grade : i === game.jump ? 'now' : ''}"></i>`).join('')}`);
  const c = game.side[game.who].combo; text('sb-combo', c >= 2 ? say(`${c}回連続成功`, `${c} in a row`) : '');
}
// 滑走距離：1本 170m。ジャンプの回数で等分し、1回分の中では、問題・助走・空中・着地と進むのに合わせて進める（答えに時間がかかっても、最後のジャンプのあとでちょうどゴールする）
function stepDist(dt) {
  const S = game.side[game.who], full = E().course || 1, one = full / E().jumps, q = game.quiz, n = C.CONFIG.ask, last = game.jump >= E().jumps - 1; if (!S) return;
  if (game.goal0) { S.dist = Math.max(S.dist, C.lerp(game.goal0.d, full, C.clamp((R.s - game.goal0.s) / (game.goal0.z - game.goal0.s), 0, 1))); return; }
  const landed = S.tricks.length > game.jump, f = landed ? 1 : R.mode === 'air' ? .92 : R.mode === 'approach' ? .82 : game.phase === 'ready' ? .74 : q ? .08 + .62 * Math.min(1, (q.asked + (asking && asking.correct ? Math.min(.8, timer.t / timer.lim) : 0)) / n) : .08;
  S.dist = Math.max(S.dist, S.dist + (Math.min(one * (game.jump + f), full - (last ? 12 : 0)) - S.dist) * (1 - Math.exp(-dt * 1.3)));
}
function hudDist() {
  if (E().ask) {   // ビッグエア：ジャンプ台までの残りの秒
    const on = !!game.askOn, all = E().ask[opt.diff] + 5, left = R.mode === 'approach' ? Math.min(5, R.e) : all - game.askT; $('game-section').classList.toggle('nodist', !on); if (!on) return;
    $('sb-dist').style.setProperty('--d', C.clamp(1 - left / all, 0, 1)); $('sb-dist').classList.toggle('near', left <= 8); text('sb-dist-t', say(`ジャンプ台まで <b>${Math.ceil(left)}</b>秒`, `<b>${Math.ceil(left)}</b>s to the jump`)); text('sb-dist-i', team().me.icon); text('sb-dist-n', ''); return;
  }
  const full = E().course || 1, S = game.side[game.who], left = Math.max(0, Math.ceil(full - S.dist - .05)), el = $('sb-dist'); el.style.setProperty('--d', S.dist / full); el.classList.toggle('near', left <= 30);
  text('sb-dist-t', left ? say(`ゴールまで <b>${left}</b>m`, `<b>${left}</b> m to go`) : say('ゴール！', 'Finish!')); text('sb-dist-i', (game.who ? team().foe : team().me).icon);
  text('sb-dist-n', Array.from({ length: E().jumps }, (_, i) => `<i class="${S.tricks[i] ? 'on' : ''}" style="--x:${Math.min(.93, (i + .92) / E().jumps)}"></i>`).join(''));
}
// ゴールをこえたら、板を横にして止まる
function brake() { L.startStop(R); $('game-section').classList.add('stopping'); if (RACE()) $('sb-pop').innerHTML = ''; game.boostT = game.rushT = 0; SND.stop(R.brake.T); scene.brake(); buzz([20, 20, 120]); }
async function toGoal() {   // 最後のジャンプのあと、ゴールの門をくぐる
  const tok0 = run; while (R.open && !L.clearOf(R)) { await wait(60); if (tok0 !== run) throw CANCEL; }
  const z = R.s + Math.max(13, R.vs * 2.3), tok = run; game.goal0 = { s: R.s, z, d: game.side[game.who].dist }; scene.goal(z); while (R.s < z) { await wait(60); if (tok !== run) throw CANCEL; } const best = !game.who && 'SA'.includes(C.rankOf(game.side[0].total)); pop(say('ゴール！', 'Finish!'), 'green big'); if (!best || !playFile('victory', 2.3)) playFile('applause', .5); if (best) scene.crystals(120, true); brake(); await wait(2300); game.goal0 = null;
}
function hud() {
  if (RACE()) { hudRace(); return; } stepDist(game.dt || 0); hudDist();
  const f = game.power, p = $('sb-power'), can = !game.who && f >= C.CONFIG.power.cost - 1e-6; p.style.setProperty('--f', f); p.classList.toggle('ready', can);
  text('sb-power-s', can ? say(game.method === 'key' && !game.pads ? 'スペース' : '押して加速', game.method === 'key' && !game.pads ? 'Space' : 'Tap') : `${Math.floor(f * 100)}%`); text('sb-speed', `${Math.round(C.speedOf(R) * 3.6)}<small>km/h</small>`);
  const rush = R.mode === 'air' ? 0 : game.rushT / .5; $('sb-rush').style.opacity = REDUCED ? 0 : Math.min(1, rush).toFixed(2); $('game-section').classList.toggle('boost', game.boostT > 0);
  const q = game.quiz; text('sb-acc', q && q.asked ? `${say('正解', 'Correct')} ${q.ok}/${q.asked}<br>${say('正答率', 'Accuracy')} ${Math.round(C.accOf(q) * 100)}%` : '');
  const before = !game.who && (game.phase === 'ready' || R.mode === 'approach' && R.press == null); p.classList.toggle('want', before && can && C.stepOf(q) < C.CONFIG.ask);
  $('game-section').classList.toggle('late', R.mode === 'air' && !game.who && R.press == null && R.air.t < LATE);
  if (R.mode === 'approach') { hudSteer(); hudLip(); } else { padHint(0); if (R.mode === 'air') hudAir(); }
}
const SPAN = [1.15, -.2], onBar = e => C.clamp((SPAN[0] - e) / (SPAN[0] - SPAN[1]), 0, 1);
const planH = (rate = 1) => C.jumpH(R, R.plan, rate, game.trick, game.quiz, D()) * (R.open && R.line ? R.line === 1 || D().sure && game.quiz.ok >= C.CONFIG.ask ? 1 : R.line : 1);   // いまの勢いで跳べる高さ
/* 曲がる向き：矢印のほうへ曲がっていないときは、オレンジ色で知らせる（雪の上の矢印は scene の guide） */
function hudSteer() {
  const el = $('sb-steer'); if (!el.firstChild) el.innerHTML = '<p></p><div class="sb-flow"><u></u></div><span></span>';
  const [msg, flow, high] = el.children, need = R.need && R.press == null, left = R.aim > 0, h = planH() * 1.05, rail = R.open && R.feat.kind === 'rail'; el.className = need ? 'need' : '';
  const w = R.open ? (rail ? say('レールへ', 'To the rail') : say('台の真ん中へ', 'To the center')) : R.leg || R.flow > .93 ? say('ターン！', 'Turn!') : say('壁を上ろう', 'Up the wall'), s = need ? (left ? `<b>←</b> ${w}` : `${w} <b>→</b>`) : R.open ? say('そのまま！', 'Hold it there!') : R.leg ? say('縁へ！', 'To the edge!') : say('勢いをためよう', 'Build up speed');
  text2(msg, s); flow.style.display = R.open ? 'none' : ''; flow.style.setProperty('--f', R.flow.toFixed(3)); text2(high, E().air && R.line ? rail ? say('途中でもう1問！', '+1 on the rail') : say('空中でもう1問！', '+1 in the air') : R.open && !R.line ? say('このままだと、はずれます', 'You will miss it') : `${say('高さ', 'Height')} ${m1(Math.max(h, game.trick.h))}`); high.className = R.open ? (R.line !== 0 ? 'ok' : '') : R.flow >= FLOW ? 'ok' : ''; padHint(need ? (left ? 1 : -1) : 0);
}
const padHint = d => { $('sb-left').classList.toggle('need', d > 0); $('sb-right').classList.toggle('need', d < 0); };
const text2 = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } };
const toLip = () => Math.max(0, R.open ? R.feat.s - R.s : C.EDGE - R.w * R.side).toFixed(1);
function hudLip() {
  show('sb-lip', R.leg === 1 && (R.press != null || R.e <= C.CONFIG.timing.watch)); if ($('sb-lip').hidden) return;
  const w = D().win, tm = C.CONFIG.timing, el = $('sb-lip'), g = el.querySelector('.sb-gauge'), z = g.children; if (game.lipFor !== opt.diff) { game.lipFor = opt.diff; [tm.good, tm.perfect].forEach((k, i) => { z[i].style.setProperty('--a', `${onBar(k[1] * w) * 100}%`); z[i].style.setProperty('--b', `${onBar(k[0] * w) * 100}%`); }); }
  const e = R.press != null ? R.press : R.e, now = R.press == null && e <= tm.perfect[1] * w + .03 && e > tm.perfect[0] * w; g.style.setProperty('--p', onBar(e)); el.classList.toggle('now', now); el.classList.toggle('done', R.press != null);
  text('sb-lip-t', R.press != null ? say('ジャンプ！', 'Jump!') : now ? say('今だ！', 'Now!') : R.open ? say(`${R.feat.kind === 'rail' ? 'レール' : 'ジャンプ台'}まで ${toLip()}m`, `${R.feat.kind === 'rail' ? 'Rail' : 'Jump'} in ${toLip()}m`) : say(`縁まで ${toLip()}m`, `Edge in ${toLip()}m`));
}
// 空中：回った角度と高さ（操作はいらない）
function hudAir() {
  const a = R.air, t = a.trick, deg = Math.abs(t.rot ? a.psi : a.phi) * 180 / Math.PI, all = Math.abs(t.rot || t.flip), rail = t.kind === 'rail', grab = t.kind === 'grab' || rail, p = grab ? a.t / a.T : deg / all, ring = $('sb-ring');
  ring.querySelector('.fg').style.strokeDasharray = `${C.clamp(p, 0, 1) * 276} 400`; ring.className = `sb-ring ${a.ok ? (p > .96 ? 'ok' : '') : 'over'}`; text('sb-ring-t', `${grab ? '' : `<b>${Math.round(deg / 10) * 10}°</b><small>/ ${all}°</small>`}${rail ? `<b>${Math.round(C.clamp(p, 0, 1) * 100)}%</b><small>${say('レール', 'rail')}</small>` : grab ? `<b>${m1(a.y)}</b><small>${say('高さ', 'height')}</small>` : `<small>${say('高さ', '')} ${m1(a.y)}</small>`}`);
  text('sb-cue', a.ok ? tn(t) : a.slip ? say('バランスをくずした！', 'Off balance!') : `${say('高さが足りない！', 'Too low!')}<small>${m1(a.h)} / ${say('必要', 'needed')} ${m1(t.h)}</small>`); $('sb-cue').className = a.ok ? '' : 'over';
}
function showPads() { const v = $('sb-view'); v.classList.toggle('touch', game.pads); v.classList.toggle('tilt', game.method === 'tilt'); }

/* ── ジャンプの合図と、飛び出し ── */
const LATE = .5;   // 縁をこえてから、おそい合図として受けつける秒
function onJump(how) {
  if (!R || game.who || document.hidden || pausedAt != null) return;
  if (R.mode === 'approach') { if (R.press != null) return; if (R.e > C.CONFIG.timing.watch) { if (how !== 'flick') pop(say('まだ早い', 'Too early'), ''); return; } R.press = R.e; buzz(25); }
  else if (R.mode === 'air' && R.press == null && R.air.t <= -C.CONFIG.timing.good[0] * D().win) { R.press = -R.air.t; const tm = C.timingOf(R.press, D()); (R.open ? L : C).boost(R, planH(tm.rate)); game.timing = tm.grade; SND.pop(true); scene.launch(true); cheerJump(); }
  else if (R.mode === 'air' && R.press == null && R.air.t < LATE) { R.press = -R.air.t; game.timing = 'late'; pop(say('おそすぎた', 'Too late'), 'bad'); }   // 間に合わなかった合図：高さは変わらない
}
// うまく跳べたとき（合図がよく、技の高さにとどいた）：success.mp3 は1回のジャンプに1度だけ
function cheerJump() { if (game.who || game.sung || !R.air.ok || E().air && !game.safe) return; game.sung = true; playFile('success', 2.4); }
const onLine = () => !R.open || !!R.line;   // 台やレールをはずれていないか（ハーフパイプは、いつも縁から跳べる）
function takeoff() {
  game.sung = game.safe = false; game.hang = '';
  const tm = C.timingOf(R.press, D()); game.timing = tm.grade; (R.open ? L : C).launch(R, game.trick, onLine() ? Math.max(planH(tm.rate), game.trick.h) : planH(tm.rate)); if (onLine()) airAsk();   // 台やレールに乗るか、壁の縁から跳べば、高さはとどく。成功は技の途中の問題で決まる
  phase('air'); game.spun = 0; game.held = false;
  const good = tm.grade === 'perfect' || tm.grade === 'good'; SND.pop(good); scene.launch(good, game.trick.size); if (good) SND.lift(game.trick.size); buzz(good ? [30, 20, 70] : 20); if (good) cheerJump(); if (R.press != null) pop({ perfect: say('ぴったり！', 'Perfect timing!'), good: say('よいタイミング', 'Good timing'), early: say('早すぎた', 'Too early'), late: say('おそすぎた', 'Too late') }[tm.grade], tm.grade === 'perfect' ? 'green' : good ? 'gold' : 'bad');
}
/* ── 技の途中の問題（ハーフパイプ・ビッグエア・スロープスタイル）：時間をゆっくりにして1問出す。正解なら着地、まちがいと時間切れはバランスをくずして雪だるま ── */
async function airAsk() {
  const S = game, a = R.air, tok = run, lim = D().limit, live = () => { if (tok !== run) throw CANCEL; };
  try {
    await wait(320); live(); const n = S.nextN; S.hang = 'ask'; $('sb-role').textContent = T.role[opt.dir]; text('sb-count', a.trick.kind === 'rail' ? say('レールの上の問題', 'On the rail') : say('空中の問題', 'In the air')); showQuestion(n); renderChoices(C.choicesFor(n, opt.set)); $('sb-msg').innerHTML = say('正解すると着地できます', 'Get it right to land'); panel(true); readSong(n); pop(say('正解して着地しよう！', 'Answer to land!'), 'gold');
    const r = await ask(n, lim); live(); const ok = r.pick === n; S.hang = 'show'; S.asked.push(n); S.answers.push({ n, ok }); markChoices(n, r.pick); stopVoice(); S.safe = ok; if (ok) S.saved++;
    if (ok) { S.times.push(r.time); SND.ok(); buzz(20); $('sb-msg').innerHTML = `<b class="ok">${T.ok[0]}</b>　${secs(r.time.toFixed(1))}`; pop(say('正解！　着地へ！', 'Correct! Bring it in!'), 'green'); cheerJump(); }
    else { if (!S.missed.includes(n)) S.missed.push(n); C.slip(a); a.late = r.pick == null; SND.ng(); buzz([60, 40, 60]); $('sb-msg').innerHTML = `<b class="ng">${a.late ? say('時間切れ', 'Time’s up') : say('ちがいます', 'Not that one')}</b>　${say('緑の枠が正解です', 'The green one is right')}`; pop(say('バランスをくずした！', 'Losing balance!'), 'bad'); }
    await wait(ok ? 550 : 1000); live(); S.hang = ''; timer = null; $('sb-question').classList.add('empty'); $('sb-choices').innerHTML = ''; $('sb-msg').innerHTML = ''; panel(false);
  } catch (e) { if (e !== CANCEL) throw e; }
}
// 空中の問題の間の時間の進み：制限時間がきても、まだ下りる途中（T の 62%）にいるようにする
const hangRate = () => { const a = R.air; return game.hang === 'ask' && timer ? C.clamp((a.T * .62 - a.t) / Math.max(.1, timer.lim - timer.t), .02, 1) : .12; };
function touchdown() {
  const late = R.air.late, j = C.judge(R, game.quiz, game.timing); j.late = late; (R.open ? L : C).land(R, j.grade); scene.landed(j.grade, j.trick.lv, j.h); SND.land(j.grade); buzz(j.grade === 'crash' ? [120, 60, 160] : 60); phase('ride'); fire('land', j);
}

/* ── 1人の1回分 ── */
const FLOW = .68;   // ハーフパイプ：反対の壁をここまで上っていないと、合図がよくてもジャンプの点は1点まで
async function rideJump(q) {   // 壁の上で折り返すのを待つ → 縁へ → 着地
  game.phase = 'ready'; setTrick(false); if (!game.who) { if (q.ok >= C.CONFIG.ask) pop(q.ok === q.asked ? say('全問正解！　最高の大技へ！', 'All correct! Top trick!') : say('最高の大技へ！', 'Top trick!'), 'gold big'); else if (C.stepOf(q) < C.CONFIG.ask && game.power >= C.CONFIG.power.cost - 1e-6) pop(say('パワーで、もっと難しい技に！', 'Use power for a harder trick!'), 'gold'); }
  const j = await event('land'), t = j.trick, S = game.side[game.who], ok = j.ok, s = C.score(j, q, game.steps[C.CONFIG.ask]); if (!R.open && R.flow < FLOW) s.p.jump = Math.min(1, s.p.jump); s.total = Object.values(s.p).reduce((a, b) => a + b, 0); const X = E().times || 1; s.total *= X; s.max *= X; Object.keys(s.p).forEach(k => { s.p[k] *= X; }); S.combo = ok ? S.combo + 1 : 0; S.best = Math.max(S.best, S.combo);
  S.total += s.total; Object.entries(s.p).forEach(([k, v]) => { S.sum[k] = (S.sum[k] || 0) + v; }); S.tricks.push({ name: tn(t), size: t.size, grade: j.grade, h: j.h, pts: s.total, max: s.max });
  if (game.who) S.power = Math.min(1, S.power + C.chargeOf(j)); else fill(C.chargeOf(j));
  hudTop(); again($(game.who ? 'sb-foe' : 'sb-me'));
  const big = ok && (t.size === 3 || j.grade === 'perfect'); if (ok) { playFile('big-applause', .75); if (big && !REDUCED) game.slowMo = .55; } else { playFile('crowd-disappointment', .6); scene.onBurst(() => SND.burst()); }
  const slip = onLine(), why = ok ? '' : slip ? (j.late ? say('途中の問題が時間切れ', 'Time ran out mid-trick') : say('途中の問題でまちがえた', 'Wrong answer mid-trick')) : R.open && !R.line ? (R.feat.kind === 'rail' ? say('レールからずれた', 'Missed the rail') : say('ジャンプ台からずれた', 'Missed the jump')) : '';
  $('sb-pop').innerHTML = ''; $('sb-trick').style.display = 'none'; $('sb-got').innerHTML = `<div><b>＋${s.total}<small> / ${s.max}</small></b><p>${Object.entries(s.p).filter(([, v]) => v).map(([k, v]) => `<span>${T.part[k]} ${v}</span>`).join('')}</p></div>`;
  try { await call(ok ? tn(t) : T.grade.crash, j.grade, j.grade === 'crash' ? 2700 : 2200, `${j.grade === 'crash' ? '' : `${T.grade[j.grade]}　`}${say('高さ', 'Height')} ${m1(j.h)}${ok ? '' : slip ? `　${why}` : ` / ${say('必要', 'needed')} ${m1(t.h)}　${why}`}`); } finally { $('sb-got').innerHTML = ''; $('sb-trick').style.display = ''; game.quiz = null; hudTrick(); }
  return j;
}
// 次のジャンプの知らせ：正解の数で決まる技の段を用意する
async function announce() { const one = E().jumps < 2; const rail = E().kinds && E().kinds[game.jump] === 'rail'; game.steps = L.steps(opt.event, opt.diff, game.jump); game.dir = (E().dirs || D().dirs)[game.jump]; game.quiz = C.newQuiz(); setTrick(false); await call(rail ? say('次はレール', 'Next: rail') : opt.event === 'ss' ? say('次はジャンプ台', 'Next: jump') : one ? say('ジャンプは1回だけ', 'One jump only') : say(`${game.jump + 1}回目のジャンプ`, `Jump ${game.jump + 1}`), 'next', one ? 1700 : 1250, one ? say(`${C.CONFIG.ask}問以上正解で、最高の技`, `${C.CONFIG.ask}+ right for the top trick`) : say(`${C.CONFIG.ask}問！　正解するほど難しい技に`, `${C.CONFIG.ask} questions: more right, harder trick`)); }
async function myRun() {
  await announce(); panel(true); const q = await askSongs(); $('sb-question').classList.add('empty'); $('sb-choices').innerHTML = ''; panel(false); await rideJump(q);
}
async function playGame() {
  scene.event(opt.event); if (RACE()) { playRace(); return; }
  ++run; tweens.clear(); waiting.clear(); asking = null; timer = null; stopVoice(); stopFanfare(); const sec = $('game-section');
  Object.assign(game, { live: true, who: 0, side: [blank(), blank()], deck: C.makeDeck([...opt.set]), asked: [], answers: [], missed: [], times: [], power: C.CONFIG.power.start, boostT: 0, rushT: 0, slowMo: 0, ff: false, trick: null, quiz: null, jump: 0, askOn: false, askT: 0, hang: '', safe: false, saved: 0, mole: null, moleT: 4, moles: 0, bumps: 0, lipFor: null, goal0: null });
  $('sb-result').classList.add('hidden'); sec.classList.remove('boost', 'cpu'); $('sb-ff').classList.remove('on'); ['sb-call', 'sb-pop', 'sb-got', 'sb-choices', 'sb-msg'].forEach(i => { $(i).innerHTML = ''; }); $('sb-call').className = ''; $('sb-fade').classList.remove('on'); $('sb-question').classList.add('empty'); panel(false); phase('ride');
  game.nextN = game.deck.next(); loadVoice(game.nextN); bedStart(); input.release(); game.crew = pickCrew(); scene.setTeam(crewIds()); R = game.side[0].ride = E().open ? L.newOpen() : C.newRide(1); scene.start(0, R, true); hudTop(); hudTrick(); showPads();
  try {
    sec.classList.add('intro'); playFile('applause', .5); await call(T.event[opt.event], 'intro', 2600, `${say(`${team().me.name}の挑戦`, `${team().me.name}’s run`)}　${LABEL[opt.diff]}`); sec.classList.remove('intro'); scene.setCam('ride');
    for (game.jump = 0; game.jump < E().jumps; game.jump++) { hudTop(); await myRun(); }
    game.jump = E().jumps - 1; await toGoal(); await finish();
  } catch (e) { if (e !== CANCEL) throw e; }
}
async function finish() {
  const A = game.side[0].total, sec = $('game-section'), rank = C.rankOf(A);
  $('sb-fade').classList.add('on'); await wait(320); $('sb-pop').innerHTML = ''; game.live = false; sec.classList.remove('boost'); sec.classList.add('intro'); phase(''); scene.finish([rank === 'C' ? 'wait' : 'cheer', null]); $('sb-fade').classList.remove('on');
  playFile('big-applause', fanfare ? .2 : .8); scene.confetti(); setTimeout(() => { if (scene && !game.live) scene.confetti(); }, 1300 / SPEED);
  record(A); await call(say(`${A}点`, `${A} points`), 'win', rank === 'C' ? 3600 : 4900, say(`ランク ${rank}`, `Rank ${rank}`)); showResult(rank);
}
function keepSongs() {
  game.asked.forEach(n => { if (!opt.met.includes(n)) opt.met.push(n); }); save();
  const ka = KA(); if (ka && ka.record) ka.record({ took: game.answers.filter(a => a.ok).map(a => a.n), lost: game.answers.filter(a => !a.ok).map(a => a.n) });   // 苦手札：ほかのゲームと共通の記録
}
const recKey = () => (opt.event === 'hp' ? opt.diff : `${opt.event}-${opt.diff}`);
function record(pts) {
  keepSongs(); const rec = readJSON(REC_KEY, {}), r = rec[recKey()] || { best: 0, w: 0, l: 0 }; game.newBest = pts > r.best; r.best = Math.max(r.best, pts); rec[recKey()] = r; saveJSON(REC_KEY, rec);
}
const recNow = () => readJSON(REC_KEY, {})[recKey()], recName = () => say(`${T.event[opt.event]}・${LABEL[opt.diff]}`, `${T.event[opt.event]}, ${LABEL[opt.diff]}`);
const recText = r => (RACE() ? say(`${recName()}：最速 <b>${clockText(r.best)}</b>${r.w + r.l ? `<br>対戦${r.w + r.l}回のうち1位が${r.w}回` : ''}`, `${recName()}: best <b>${clockText(r.best)}</b>${r.w + r.l ? `<br>1st place in ${r.w} of ${r.w + r.l} Versus races` : ''}`) : say(`${recName()}：最高 <b>${r.best}</b>点`, `${recName()}: best <b>${r.best}</b> points`));
const songItem = n => `<li><a href="${poemPage(n)}" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${say(`${n}：${poetOf(n)}`, noOf(n))}</small><span class="uta" lang="ja">${kanaKamiHTML(n)}　${kanaShimo(n)}</span>${EN && songOf(n).modern_en ? `<span class="en">${songOf(n).modern_en}</span>` : ''}</span></a></li>`;
const table = (S, cap) => `<table class="sb-table"><caption>${cap}</caption><tbody>${S.tricks.map(t => `<tr><td>${sizeTag(t.size)}${t.name}</td><td><span class="g ${t.grade}">${T.grade[t.grade]}</span></td><td class="n">${m1(t.h)}</td><td class="n"><b>${t.pts}</b><small> / ${t.max}</small></td></tr>`).join('')}</tbody></table>`;
const songsHTML = () => { const missed = game.missed.map(songItem).join(''), best = RACE() ? say('自己ベストを更新しました。<br>', 'New personal best!<br>') : say('最高点を更新しました。<br>', 'New best score!<br>'); return `<p class="sb-rec">${game.newBest ? best : ''}${recText(recNow())}</p><h3 class="sb-sub">${missed ? say('まちがえた歌・時間切れの歌', 'Poems you missed or ran out of time on') : say('まちがえた歌はありません', 'No missed poems')}</h3>${missed ? `<ul class="sb-missed">${missed}</ul>` : ''}`; };
function endResult() {
  const ka = KA(), box = document.createElement('div'); $('sb-result-body').appendChild(box); if (ka && ka.weakBox) ka.weakBox(box, { lang: LANG, cards: (ns, el) => { el.innerHTML = `<ul class="sb-missed">${ns.map(songItem).join('')}</ul>`; } });
  $('sb-result').classList.remove('hidden'); $('sb-result-body').scrollTop = 0; $('sb-again').focus({ preventScroll: true });
}
function showResult(rank) {
  const a = game.side[0], ok = game.answers.filter(x => x.ok).length, avg = game.times.length ? secs((game.times.reduce((x, y) => x + y, 0) / game.times.length).toFixed(1)) : '—', good = a.tricks.filter(t => t.grade !== 'crash').length;
  const cells = [[say('正解', 'Correct'), `${ok}/${game.answers.length}`], [say('平均の速さ', 'Average time'), avg], [say('成功した技', 'Tricks landed'), `${good}/${a.tricks.length}`], [E().jumps < 2 ? say('ジャンプの高さ', 'Jump height') : say('いちばん高いジャンプ', 'Highest jump'), m1(Math.max(...a.tricks.map(t => t.h)))], E().air ? [say('途中の問題', 'Mid-trick'), `${game.saved}/${E().jumps}`] : [say('最大連続成功', 'Best streak'), a.best], [say('ランク', 'Rank'), rank]];
  $('sb-result-body').innerHTML = `<p class="sb-outcome win">${say(`${a.total}点`, `${a.total} points`)}<small>${T.event[opt.event]}　${LABEL[opt.diff]}</small></p>
    <div class="sb-stats">${cells.map(([x, y]) => `<div><small>${x}</small><b>${y}</b></div>`).join('')}</div>${table(a, E().jumps < 2 ? say('あなたの技', 'Your trick') : say('あなたの技', 'Your tricks'))}
    <h3 class="sb-sub">${say('得点の内訳', 'Score breakdown')}</h3><div class="sb-sumup">${Object.entries(T.part).map(([k, l]) => `<span>${l}<b>${a.sum[k] || 0}</b></span>`).join('')}</div>${songsHTML()}`; endResult();
}

/* ── 毎フレーム ── */
let tick = 0, looping = false, lastReal = 0, lastG = 0, carry = 0, bot = null; const STEP = 1 / 60;
function stepRun() {   // 1/60 秒ずつ進める（端末の速さで結果が変わらない）
  const r = R; if (RACE()) { stepRace(); return; } if (r.brake) { L.stepStop(opt.event, r, STEP); return; } if (r.open) { stepOpenRun(r); return; }
  if (r.mode === 'ride') { C.stepRide(r, STEP, steerNow()); stepMole(r); if (game.phase === 'ready' && !scene.falling && r.t > .4) { C.startDrive(r, r.plan, -game.dir); game.leg = 0; dropMole(); phase('approach'); pop(game.dir > 0 ? say('まず左の壁へ！', 'Up the left wall first!') : say('まず右の壁へ！', 'Up the right wall first!'), 'green'); SND.whoosh(.6); } }
  else if (r.mode === 'approach') {
    const end = C.stepDrive(r, STEP, steerNow());
    if (r.leg !== game.leg) { game.leg = r.leg; SND.whoosh(.8); buzz(30); pop(r.flow > .9 ? say('勢い満タン！', 'Full speed!') : say('ターン！', 'Turn!'), 'green'); }
    if (game.who || bot) { const e = game.who ? game.botE : bot.e; if (r.press == null && e >= 0 && r.e <= e) r.press = r.e; } if (end) { if ((game.who || bot) && r.press == null) r.press = Math.min(0, game.who ? game.botE : bot.e); takeoff(); }
  } else {
    const a = r.air, end = C.stepAir(r, STEP), k = Math.floor(Math.max(Math.abs(a.psi), Math.abs(a.phi)) / Math.PI); if (k > game.spun) { game.spun = k; SND.whoosh(Math.min(1, k / 6)); scene.whirl(); }
    if (a.grab > .75 && !game.held) { game.held = true; if (a.trick.kind === 'grab' || Math.abs(a.psi) > 1) { SND.grab(); scene.grabbed(); } } r.vs += (Math.max(r.vs, Math.min(9, C.paceOf(r) * .75)) - r.vs) * .06; r.s += r.vs * STEP; if (end) touchdown();
  }
}
const steerNow = () => (bot && bot.steer !== false ? (RACE() || R.open ? L.autoSteer(opt.event, R) : R.mode === 'approach' ? C.autoSteer(R) : 0) : input.steer);
/* ── モグラ：ときどき、進むさきに「工事中」の看板を出す。よけるとパワーが少したまる。ぶつかりそうになると穴に隠れるので、モグラには当たらない。
   よけないと、残った雪の山に乗り上げて大きく遅くなる。そのあと、モグラが無事な顔を見せる ── */
function dropMole() { if (game.mole) { game.mole = null; scene.mole(null); } }
function stepMole(r) {
  const M = C.MOLE[opt.diff], m = game.mole, len = E().race ? E().course : Infinity;
  if (!m) {
    if (r.mode !== 'ride' || scene.falling || game.phase === 'ready') return; game.moleT -= STEP; if (game.moleT > 0) return; const lead = C.moleLead(r, opt.diff); if (E().ask && game.askT > E().ask[opt.diff] - 3.5) return; if (r.s + lead > len - 60 || r.feat && !L.clearOf(r)) return;
    game.mole = r.open ? L.moleAt(opt.event, r, lead) : { s: r.s + lead, w: C.clamp(r.w * .5 + (Math.random() - .5) * 1.4, -3.2, 3.2) }; game.moles++; scene.mole(game.mole); SND.mole(); buzz(30); pop(say('モグラが工事中！よけて！', 'Mole at work! Go around!'), 'bad'); return;
  }
  const side = r.open ? r.x - m.x : r.w - m.w, over = r.fly && r.y - L.raceY(opt.event, r.x, r.s) > .55;
  if (!m.done && !m.duck && m.s - r.s < Math.max(3.5, r.vs * .5) && Math.abs(side) < M.wide + .7) { m.duck = true; scene.moleDuck(); SND.hide(); }
  if (!m.done && Math.abs(r.s - m.s) < .8 && Math.abs(side) < M.wide && !over) { m.done = true; m.hit = true; const at = r.open ? [m.x, r.y] : (p => [p.x, p.y])(C.profile(m.w)); C.moleHit(r); scene.bump(at[0], at[1], m.s); SND.mound(); buzz([60, 40, 60]); pop(say('雪の山に乗り上げた！', 'You ran into the snow pile!'), 'bad'); game.rushT = 0; game.bumps++; }
  else if (!m.done && r.s > m.s + .8) { m.done = true; pop(say('うまくよけた！', 'Nice dodge!'), 'green'); fill(.05); SND.whoosh(.7); if (m.duck) scene.molePeek(1); }
  // 少し先の横から、もう一度顔を出す（けがをしていないと分かるように）。もう当たらない
  if (m.hit && !m.fine && r.mode === 'ride' && r.s > m.s + 2.5) { m.fine = true; const s = r.s + Math.max(9, r.vs * 1.3); if (r.open) { const c = L.centre(opt.event, r.s) + (opt.event === 'gs' ? r.lane : 0), d = r.x - c; m.x = L.centre(opt.event, s) + (opt.event === 'gs' ? r.lane : 0) + d + (d > 0 ? -2.3 : 2.3); } else m.w = C.clamp(r.w + (r.w > 0 ? -2.3 : 2.3), -3.2, 3.2); m.s = s; scene.moleAgain(m); SND.mole(); pop(say('モグラは無事！', 'The mole is fine!'), 'green'); }
  if (r.s > m.s + 9) { game.mole = null; scene.mole(null); game.moleT = C.moleWait(opt.diff); }
}
/* ── ビッグエアとスロープスタイルの1こま：答え終わったら、先にジャンプ台かレールを置き、合図で跳ぶ ── */
function stepOpenRun(r) {
  if (E().ask && game.askOn) {
    if (r.mode === 'ride' && (game.askT += STEP) >= E().ask[opt.diff] && L.clearOf(r)) { scene.feature(L.place(r, opt.event, game.jump)); setTrick(false); pop(say('ジャンプ台が見えた！', 'Jump ahead!'), 'green'); SND.whoosh(.6); }
    else if (r.mode === 'approach' && r.e <= E().stop) { game.askOn = false; if (asking) settle({ stop: true }); timer = null; $('sb-question').classList.add('empty'); $('sb-choices').innerHTML = ''; $('sb-msg').innerHTML = ''; panel(false); phase('approach'); pop(say('ジャンプ！', 'Get ready to jump!'), 'green'); }
  }
  if (r.mode === 'ride') { L.stepRide(r, STEP, steerNow()); stepMole(r); if (game.phase === 'ready' && !scene.falling && r.t > .4 && L.clearOf(r)) { scene.feature(L.place(r, opt.event, game.jump)); phase('approach'); pop(r.feat.kind === 'rail' ? say('レールに跳び乗ろう！', 'Jump onto the rail!') : say('ジャンプ台へ！', 'Here comes the jump!'), 'green'); SND.whoosh(.6); } }
  else if (r.mode === 'approach') { const end = L.stepApproach(r, STEP, steerNow(), opt.diff); stepMole(r); if (bot && r.press == null && bot.e >= 0 && r.e <= bot.e) r.press = r.e; if (end) { if (bot && r.press == null) r.press = Math.min(0, bot.e); takeoff(); } }
  else {
    const a = r.air, end = L.stepAir(r, STEP), k = Math.floor(Math.max(Math.abs(a.psi), Math.abs(a.phi)) / Math.PI); if (k > game.spun) { game.spun = k; SND.whoosh(Math.min(1, k / 6)); scene.whirl(); }
    if (a.on && !a.rang) { a.rang = true; if (a.ok) { SND.rail(); buzz([20, 30, 20, 30, 60]); } } if (a.grab > .75 && !game.held) { game.held = true; SND.grab(); scene.grabbed(); } if (end) touchdown();
  }
}

/* ── レース（スノーボードクロス・パラレル大回転）：滑りながら次々に答える。正解で加速、まちがいで減速 ── */
const clockText = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`, NAMES = () => game.crew.map((k, i) => (i ? TEAMS[k].name : say('あなた', 'You'))), racerColor = ['#ffd22e', '#ff4d5e', '#3d8bff', '#3cc46a'];
function stepRace() {
  const all = game.racers, len = E().course; if (!all) return; if (!game.racing && !game.coast) return; if (game.racing) game.raceT += STEP;
  all.forEach((r, i) => { if (r.brake) { L.stepStop(opt.event, r, STEP); return; } if (r.time != null && r.s >= len + 1 && !r.fly) { if (i) L.startStop(r, 13.5 + 2.4 * i); else brake(); return; }   // 相手は、あなたより少し先で止まる
    if (i && game.racing && !GRAB() && L.stepRival(opt.event, r, opt.diff, STEP) === 'turbo') SND.whoosh(.4); const e = L.stepRacer(opt.event, r, all, STEP, i ? null : steerNow(), opt.diff);
    if (e === 'gate') { SND.gate(); } else if (e === 'miss' && game.racing) { pop(say('旗の外側を通ろう！', 'Go around the outside of the flag!'), 'bad'); SND.ng(); scene.slow(); } else if (e === 'bump') { SND.bump(); buzz(40); } if (r.time == null && r.s >= len && game.racing) r.time = game.raceT - (r.s - len) / r.vs; });
  if (game.racing) stepMole(R); if (R.hit > .25 && !R.brake && !R.landT) { R.landT = .5; SND.land('clean'); } R.landT = Math.max(0, (R.landT || 0) - STEP);
  const place = 1 + all.filter(r => r !== R && r.s > R.s).length; if (game.racing && game.place && place < game.place) { pop(say(`${place}位に上がった！`, `Up to ${place}${['', 'st', 'nd', 'rd', 'th'][place]}!`), 'gold'); SND.whoosh(1); } game.place = place;
  if (bot && game.racing && game.power >= .5) usePower(); if (game.racing && R.time != null) { game.racing = false; game.coast = true; all.forEach(r => { if (r.time == null) r.time = game.raceT + (len - r.s) / Math.max(8, r.vs); }); if (asking) settle({ stop: true }); fire('finish'); }
}
function hudRace() {
  const f = game.power, p = $('sb-power'), can = f >= C.CONFIG.power.cost - 1e-6, all = game.racers || [R], len = E().course; p.style.setProperty('--f', f); p.classList.toggle('ready', can); p.classList.toggle('want', can && game.racing); text('sb-power-s', can ? say(game.method === 'key' && !game.pads ? 'スペース' : '押して加速', game.method === 'key' && !game.pads ? 'Space' : 'Tap') : `${Math.floor(f * 100)}%`);
  text('sb-speed', `${Math.round(R.vs * 3.6)}<small>km/h</small>`); $('sb-rush').style.opacity = REDUCED ? 0 : Math.min(1, game.rushT / .5).toFixed(2); $('game-section').classList.toggle('boost', game.boostT > 0); const q = game.quiz; text('sb-acc', GRAB() ? say(`取った札 ${game.took[0]}枚`, `Cards ${game.took[0]}`) : q && q.asked ? `${say('正解', 'Correct')} ${q.ok}/${q.asked}` : '');
  text('sb-me', all.length > 1 ? String(game.place || 1) : ''); $('sb-me-box').lastElementChild.hidden = all.length < 2; text('sb-round', `<span class="sb-clock">${clockText(game.raceT)}</span>${E().runs > 1 ? `<br>${say(`${game.raceK + 1}/${E().runs}本目`, `Run ${game.raceK + 1}/${E().runs}`)}` : ''}`);
  padHint(game.racing && R.need ? Math.sign(R.aim) : 0); if (opt.event === 'gs') text('sb-combo', `${say('旗門', 'Gates')} ${R.gates}/${L.GATES}`);
  const left = Math.max(0, Math.ceil(len - R.s)); $('sb-dist').style.setProperty('--d', Math.min(1, R.s / len)); $('sb-dist').classList.toggle('near', left <= 100); text('sb-dist-t', left ? say(`ゴールまで <b>${left}</b>m`, `<b>${left}</b> m to go`) : say('ゴール！', 'Finish!')); text('sb-dist-i', team().me.icon);
  text('sb-dist-n', all.slice(1).map((r, i) => `<i class="rival" style="--x:${Math.min(1, r.s / len).toFixed(3)};background:${racerColor[i + 1]}"></i>`).join(''));
  const o = all.slice(1).sort((a, b) => b.s - a.s), front = o.filter(r => r.s > R.s).pop(), back = o.find(r => r.s <= R.s); text('sb-trick', !game.racing || all.length < 2 ? '' : `<div class="sb-next">${front ? `${say(`前の${NAMES()[front.id]}まで`, `${NAMES()[front.id]} ahead by`)} <b>${m1(front.s - R.s)}</b>` : back ? `${say(`うしろの${NAMES()[back.id]}と`, `Ahead of ${NAMES()[back.id]} by`)} <b>${m1(R.s - back.s)}</b>` : ''}</div>`);
}
async function raceQuiz() {
  try { for (let i = 1; game.racing; i++) { const label = say(`${i}問目`, `Question ${i}`), ok = await (GRAB() ? grabOne(label) : askOne(label, say('加速！', 'Faster!'))); if (ok == null) return; await wait(ok ? 650 : GRAB() ? 1300 : 1100); } } catch (e) { if (e !== CANCEL) throw e; }
}
async function playRace() {
  ++run; tweens.clear(); waiting.clear(); asking = null; timer = null; stopVoice(); stopFanfare(); const sec = $('game-section'), runs = E().runs, vs = VS(), sums = [0, 0, 0, 0];
  Object.assign(game, { live: true, who: 0, side: [blank(), blank()], deck: C.makeDeck([...opt.set]), asked: [], answers: [], missed: [], times: [], power: C.CONFIG.power.start, boostT: 0, rushT: 0, slowMo: 0, ff: false, trick: null, quiz: C.newQuiz(), jump: 0, mole: null, moleT: 5, moles: 0, bumps: 0, goal0: null, racing: false, coast: false, raceT: 0, raceK: 0, place: 0, laps: [], grab: null, took: [0, 0, 0, 0] });
  $('sb-result').classList.add('hidden'); sec.classList.remove('boost', 'cpu'); ['sb-call', 'sb-pop', 'sb-got', 'sb-choices', 'sb-msg', 'sb-trick'].forEach(i => { $(i).innerHTML = ''; delete $(i).dataset.t; }); $('sb-call').className = ''; $('sb-question').classList.add('empty'); panel(false); phase('race');
  game.nextN = game.deck.next(); loadVoice(game.nextN); bedStart(); input.release(); game.crew = pickCrew(); scene.setTeam(crewIds()); showPads();
  try {
    for (let k = 0; k < runs; k++) {
      if (k) { $('sb-fade').classList.add('on'); await wait(320); } Object.assign(game, { raceK: k, raceT: 0, racing: false, coast: false, place: 0, mole: null, moleT: 5 }); game.racers = L.grid(opt.event, k, vs); R = game.side[0].ride = game.racers[0]; sec.classList.remove('stopping'); scene.start(0, R, !k); scene.racers(game.racers); scene.gateStart(3); scene.goal(E().course); hudTop(); $('sb-fade').classList.remove('on');
      if (!k) { sec.classList.add('intro'); playFile('applause', .5); await call(T.event[opt.event], 'intro', 2600, `${vs ? T.modeHint.vs[opt.event] : T.modeHint.solo}`); sec.classList.remove('intro'); scene.setCam('ride'); } else await call(say('2本目', 'Run 2'), 'intro', 1500, say('コースを入れかえます', 'Swap courses'));
      panel(true); for (const c of ['3', '2', '1']) { SND.count(); await call(c, 'count', 700); } SND.go(); pop(say('スタート！', 'Go!'), 'green big'); game.racing = true; scene.boost(1.2); raceQuiz(); await event('finish');
      $('sb-question').classList.add('empty'); $('sb-choices').innerHTML = ''; $('sb-msg').innerHTML = ''; timer = null; panel(false); game.racers.forEach((r, i) => { sums[i] += r.time; }); game.laps.push(game.racers.map(r => r.time)); const last = k === runs - 1, me = 1 + game.racers.filter((r, i) => i && sums[i] < sums[0]).length;
      const old = recNow(), top = last && (vs ? me === 1 : !old || !old.best || sums[0] < old.best); if (!top || !playFile('victory', 2.3)) playFile('applause', .7); if (top) scene.crystals(120, true); await call(say('ゴール！', 'Finish!'), 'win', 2500, clockText(R.time)); game.coast = false;
    }
    await finishRace(sums.slice(0, game.racers.length));
  } catch (e) { if (e !== CANCEL) throw e; }
}
async function finishRace(sums) {
  sums = sums.map(t => Math.round(t * 100) / 100);   // 表と記録で、同じ値を出す
  const pals = GRAB(), best = sums.indexOf(Math.min(...sums)), place = 1 + sums.slice(1).filter(t => t < sums[0]).length, vs = sums.length > 1, res = !vs ? 'done' : place === 1 ? 'win' : 'lose', sec = $('game-section'), rec = readJSON(REC_KEY, {}), key = `${opt.event}-${opt.diff}`, r = rec[key] || { best: 0, w: 0, l: 0 };
  $('sb-fade').classList.add('on'); await wait(320); game.live = false; sec.classList.remove('boost'); sec.classList.add('intro'); phase(''); if (best && !pals) { const c = crewIds(); scene.setTeam([c[0], c[best]]); }   // 大回転で負けたときは、1位の選手が喜ぶ
  $('sb-pop').innerHTML = ''; if (pals) { const c = crewIds(); scene.pals([c[1], c[0], c[2], c[3]]); } else scene.finish(!vs ? ['cheer', null] : res === 'win' ? ['cheer', 'sad'] : ['sad', 'cheer']); $('sb-fade').classList.remove('on');
  if (res === 'lose' && !pals) playFile('crowd-disappointment', .5); else { playFile('big-applause', fanfare ? .2 : .8); scene.confetti(); }
  game.newBest = !r.best || sums[0] < r.best; if (game.newBest) r.best = Math.round(sums[0] * 100) / 100; if (vs) { if (res === 'win') r.w++; else r.l++; } rec[key] = r; saveJSON(REC_KEY, rec); keepSongs();
  await call(vs ? say(`${place}位`, `${place}${['', 'st', 'nd', 'rd', 'th'][place]}`) : clockText(sums[0]), pals ? 'win pals' : res === 'lose' ? 'lose' : 'win', pals || res !== 'lose' ? 4900 : 3000, vs ? clockText(sums[0]) : game.newBest ? say('自己ベスト', 'Personal best') : ''); showRaceResult(res, place, sums);
}
function showRaceResult(res, place, sums) {
  const ok = game.answers.filter(x => x.ok).length, names = NAMES(), avg = game.times.length ? secs((game.times.reduce((x, y) => x + y, 0) / game.times.length).toFixed(1)) : '—', runs = E().runs, order = sums.map((t, i) => [t, i]).sort((a, b) => a[0] - b[0]);
  const cells = [GRAB() ? [say('取った札', 'Cards taken'), say(`${game.took[0]}枚`, String(game.took[0]))] : [say('正解', 'Correct'), `${ok}/${game.answers.length}`], [say('平均の速さ', 'Average time'), avg], [say('タイム', 'Time'), clockText(sums[0])]];
  $('sb-result-body').innerHTML = `<p class="sb-outcome ${res === 'lose' ? 'lose' : 'win'}">${sums.length > 1 ? say(`${place}位`, `${place}${['', 'st', 'nd', 'rd', 'th'][place]} place`) : clockText(sums[0])}<small>${T.event[opt.event]}　${LABEL[opt.diff]}</small></p><div class="sb-stats">${cells.map(([x, y]) => `<div><small>${x}</small><b>${y}</b></div>`).join('')}</div>
    ${order.length < 2 && runs < 2 ? '' : `<table class="sb-table"><caption>${say(GRAB() ? '順位と取った札・タイム' : sums.length > 1 ? '順位とタイム' : 'タイム', sums.length > 1 ? 'Results' : 'Times')}</caption><tbody>${order.map(([t, i], n) => `<tr${i ? '' : ' class="me"'}><td>${sums.length > 1 ? `${say(`${n + 1}位`, `${n + 1}.`)}　` : ''}<i class="sb-dot" style="background:${racerColor[i]}"></i>${names[i]}</td>${GRAB() ? `<td class="n">${say(`${game.took[i]}枚`, `${game.took[i]} card${game.took[i] === 1 ? '' : 's'}`)}</td>` : ''}${runs > 1 ? game.laps.map(l => `<td class="n">${clockText(l[i])}</td>`).join('') : ''}<td class="n"><b>${clockText(t)}</b></td></tr>`).join('')}</tbody></table>`}${songsHTML()}`; endResult();
}
function frame(now) {
  if (!looping) return; requestAnimationFrame(frame); if (document.hidden) { lastReal = now; return; }
  if (++tick % 4 === 0) bedStep(game.live && !!R); const real = now - (lastReal || now); lastReal = now; const gn = gnow(), g = Math.max(0, Math.min(.1 * SPEED, (gn - (lastG || gn)) / 1000)); lastG = gn; if (pausedAt != null) return; stepTweens(); if (!R) return;
  game.boostT = Math.max(0, game.boostT - g); game.rushT = Math.max(0, game.rushT - g);   // 集中線は、正解して加速し始めるときだけ
  game.slowMo = Math.max(0, game.slowMo - g); if (game.method === 'tilt' && game.live && !game.who && !game.pads && R.mode !== 'air' && !input.live) { game.pads = true; showPads(); pop(say('ボタンで操作できます', 'Use the on-screen buttons')); }
  const k = (game.slowMo > 0 ? .4 : 1) * (R.mode === 'air' && game.hang ? hangRate() : R.mode === 'air' && R.air.ok && !REDUCED ? 1 - .5 * Math.sin(Math.PI * C.clamp((R.air.t / R.air.T - .28) / .44, 0, 1)) : 1) * (R.mode === 'approach' && !game.who && !game.askOn ? D().slow * C.lerp(1, 1.4, C.clamp((R.e - C.CONFIG.timing.watch) / .4, 0, 1)) : 1) * (game.ff && game.who ? 2.6 : 1), dt = g * k;
  if (game.live) { carry += dt; let n = 0; while (carry >= STEP && n++ < 40) { carry -= STEP; stepRun(); } stepTimer(g); game.dt = dt; hud(); if (bot) bot.step(); } stepView(); scene.guide(!game.live ? null : R.mode === 'approach' ? (R.press == null && !(R.open && !R.need) ? R : null) : opt.event === 'gs' && game.racing && R.gate < L.GATES ? R : opt.event === 'sx' && game.racing && R.need ? R : null); scene.draw(dt, view.cur, view.W, view.CH, real, game.hang ? g : dt);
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
  const race = RACE(); $('sb-event-hint').textContent = T.eventHint[opt.event]; $('sb-mode-row').hidden = !race; $('sb-mode-hint').textContent = opt.mode === 'vs' && race ? T.modeHint.vs[opt.event] : T.modeHint.solo; $('sb-program').hidden = race; $('sb-diff-hint').textContent = race ? T.raceHint[opt.diff] : say(`1問${D().limit}秒。技の途中の問題も同じです。`, `${D().limit} seconds per question, mid-trick too.`);
  if (!race) $('sb-program').innerHTML = L.steps(opt.event, opt.diff, opt.event === 'ss' ? 1 : 0).map((t, i) => `<li><b>${E().ask && i === C.CONFIG.ask ? say(`${i}問以上正解`, `${i}+ right`) : say(`${i}問正解`, `${i} right`)}</b>${sizeTag(t.size)}${tn(t)}</li>`).join('') + `<li class="note">${opt.event === 'ss' ? say('ジャンプ台の技の例です。レールの技も、正解の数で決まります。', 'Examples for a jump. Rail tricks also depend on your right answers.') : E().jumps < 2 ? say('正解の数で決まる技です。', 'Your right answers decide the trick.') : say('1回目のジャンプの例です。技はジャンプごとに変わります。', 'These are for the first jump. Tricks change from jump to jump.')}</li>`; $('sb-ctrl-hint').textContent = T.ctrlHint[opt.ctrl]; $('sb-lead').innerHTML = `${T.lead[opt.dir]}<br>${race ? (GRAB() ? T.lead5 : T.lead3) : E().ask ? T.lead4 : T.lead6}`;
  const r = recNow(); $('sb-record').innerHTML = r ? recText(r) : say(`${recName()}：まだ記録がありません`, `${recName()}: no record yet`); input.set(opt.ctrl, opt.sens); tiltBox();
}
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => { const b = e.target.closest('.mode-btn'); if (!b) return; opt[row.dataset.opt] = b.dataset.v; quizAsk.pick(row.dataset.opt); save(); if (row.dataset.opt === 'ctrl' && opt.ctrl === 'tilt') tryTilt(); showStart(); initAudio(); SND.select(); }));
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
  closeQuit();
  run++; asking = null; timer = null; game.grab = null; game.hang = ''; stopVoice(); stopFanfare(); [...waiting.values()].forEach(f => f()); waiting.clear(); stepTweens(); looping = false; R = null; game.live = game.racing = game.coast = game.askOn = false; bedStep(false); input.release(); game.boostT = game.rushT = 0; phase(''); pausedAt = null;
  document.body.classList.remove('game-active'); $('game-section').classList.add('hidden'); $('game-section').classList.remove('boost', 'cpu', 'intro'); $('start-section').classList.remove('hidden'); $('sb-result').classList.add('hidden'); $('sb-call').className = ''; $('sb-call').innerHTML = ''; window.scrollTo(0, 0); showStart();
}
$('sb-start').addEventListener('click', startGame); $('sb-back').addEventListener('click', quit);
$('sb-again').addEventListener('click', () => { run++; stepTweens(); playGame(); });
wireQuit($('sb-quit'), {
  text: say('競技をやめますか？', 'Quit this run?'), now: () => !$('sb-result').classList.contains('hidden'), onQuit: quit,
  pause() { if (pausedAt == null) pausedAt = performance.now(); if (ac) ac.suspend(); input.release(); },
  resume() { if (pausedAt != null) pausedTotal += performance.now() - pausedAt; pausedAt = null; lastG = 0; input.release(); if (ac && opt.vol !== 'off') ac.resume(); },
});
function showSound() { const on = opt.vol !== 'off'; $('sb-sound').textContent = on ? say('音あり', 'Sound on') : say('音なし', 'Sound off'); $('sb-sound').setAttribute('aria-pressed', String(on)); }
$('sb-sound').addEventListener('click', () => { if (opt.vol !== 'off') { lastVol = opt.vol; opt.vol = 'off'; stopVoice(); quizAsk.muted(); } else opt.vol = lastVol; save(); initAudio(); showSound(); SND.select(); });
// 押した瞬間に動かす。click は、キーボードでボタンを押したとき（detail が 0）だけ使う
const press = (el, fn) => { el.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); fn(); }); el.addEventListener('click', e => { if (!e.detail) fn(); }); el.addEventListener('contextmenu', e => e.preventDefault()); };
input.button($('sb-left'), 1); input.button($('sb-right'), -1); press($('sb-power'), usePower); press($('sb-jump'), () => onJump('button')); press($('sb-ff'), () => { game.ff = !game.ff; $('sb-ff').classList.toggle('on', game.ff); });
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
  auto(o = {}) { const P = { ok: .9, time: 1.2, e: .03, power: true, line: 0, ...o }; bot = o === null ? null : { e: P.e, line: P.line, steer: P.steer, step() { if (P.power && !game.who && game.phase === 'ready' && $('sb-power').classList.contains('want')) usePower(); if (asking && timer.t >= P.time) window.SB.answer(Math.random() < P.ok); } }; },
};
