/* 百人一首 かるたバスケットボール（karuta-basketball.html）の画面・音・試合の流れ。
   ルールと率の計算は js/karuta-basketball-core.js、3D は js/karuta-basketball-scene.js、選手は js/karuta-basketball-figure.js、歌は js/hyakunin.json。
   画面の作り（作戦カード・VS・出題パネル・絶好調・前半のおさらい・結果・先に見て覚える・苦手札）は、かるたラグビー（js/karuta-rugby.js）から写したもの。ラグビーのファイルは使わない・変えない。
   流れ：startGame → playGame（ジャンプボール → 1回の攻撃 play() をくり返す → 終わり）。
   ?debug で window.KB（テスト用）、?debug&fast=3 で時間を3倍速にできる。英語の文も say(日本語, 英語) で用意してある（英語版のページは <html lang="en">）。 */
import * as C from './karuta-basketball-core.js?20261226-41';
import { createScene, CANCEL } from './karuta-basketball-scene.js?20261226-15';
import { wireQuit, closeQuit } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';
import { askMode } from './quiz-ask.js?20261226-01';
import { gameVoice } from './game-voice.js?20261226-01';

const $ = id => document.getElementById(id), params = new URLSearchParams(location.search), DEBUG = params.has('debug'), SPEED = DEBUG ? Math.max(.1, Number(params.get('fast')) || 1) : 1;
const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const EN = document.documentElement.lang === 'en', LANG = EN ? 'en' : 'ja', say = (ja, en) => (EN ? en : ja), secs = v => `${v}${say('秒', 's')}`, sp = EN ? ' ' : '　';
const rnd = (a, b) => a + Math.random() * (b - a);

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'karuta-basketball-opt', REC_KEY = 'karuta-basketball-record', TIP_KEY = 'karuta-basketball-tips';
const readJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }, saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } };
const DEF = { team: 'panda', diff: 'easy', len: 'normal', dir: 'kami', kmr: 'off', voice: 'on', vol: 'mid' }, VALUES = { team: ['panda', 'lion'], diff: ['easy', 'normal', 'hard'], len: ['short', 'normal'], dir: ['kami', 'shimo'], kmr: ['on', 'off'], voice: ['on', 'ear', 'off'], vol: ['off', 'low', 'mid', 'high'] };
const saved = readJSON(OPT_KEY, {}), opt = { ...DEF, ...(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}) }; Object.keys(VALUES).forEach(k => { if (!VALUES[k].includes(opt[k])) opt[k] = DEF[k]; });
const save = () => saveJSON(OPT_KEY, opt), D = () => C.CONFIG.difficulty[opt.diff], REV = () => opt.dir === 'shimo';
const TEAM = { panda: { name: say('パンダ', 'Pandas'), icon: '🐼', k: 0 }, lion: { name: say('ライオン', 'Lions'), icon: '🦁', k: 1 } }, my = () => TEAM[opt.team], foe = () => TEAM[opt.team === 'panda' ? 'lion' : 'panda'], teamOf = t => (t ? foe() : my());
const COL = ['#d42a3c', '#2a5cc8'];

/* ── 文 ── */
const LABEL = { easy: say('やさしい', 'Easy'), normal: say('ふつう', 'Normal'), hard: say('むずかしい', 'Hard') };
const T = {
  hint: { easy: say('決まった20首から出題。答える時間は8秒です。', 'Questions from a fixed set of 20 poems. 8 seconds to answer.'), normal: say('50首から出題。答える時間は6秒。相手は、あなたの作戦のくせを読みます。', 'Questions from 50 poems. 6 seconds to answer. Your opponent reads your habits.'), hard: say('100首すべてから出題。答える時間は4秒。まぎらわしい札もまざります。', 'Questions from all 100 poems. 4 seconds to answer, with similar-looking cards.') },
  lead: { kami: say('上の句を見て、下の句の札を選びます。', 'Look at the upper verse and choose its lower-verse card.'), shimo: say('下の句の札を見て、上の句を選びます。', 'Look at the lower-verse card and choose its upper verse.') },
  note: { kami: say('右の札（上の句）を見て、左の札（下の句）を選びます。', 'Look at the right card (upper verse) and choose the left card (lower verse).'), shimo: say('右の札（下の句）を見て、左の札（上の句）を選びます。', 'Look at the right card (lower verse) and choose the left card (upper verse).') },
  atk: {
    drive: { name: say('ドリブル突破', 'Dribble Drive'), desc: say('ドリブルで守りをぬいて、ゴールの近くで打つ。<b>2点</b>', 'Dribble past the defense and shoot close to the basket. <b>2 points</b>') },
    pass: { name: say('ロングパス', 'Long Pass'), desc: say('遠くの味方にパスして、ロングシュート。入りにくいけれど<b>3点</b>', 'Pass to a far teammate for a long shot. Harder to make, but <b>3 points</b>') },
    screen: { name: say('スクリーン<wbr>プレー', 'Screen Play'), desc: say('味方が壁になって、守りを止める。<b>2点</b>。ファウルをもらいやすい', 'A teammate blocks the defender’s way. <b>2 points</b>, and fouls come more often') },
  },
  def: {
    man: { name: say('マンツーマン', 'Man-to-Man'), desc: say('1人が1人について守る。', 'Each player guards one opponent.') },
    zone: { name: say('ゾーン<wbr>ディフェンス', 'Zone Defense'), desc: say('ゴールの前の場所を分けて守る。', 'Each player guards an area near the basket.') },
    press: { name: say('ブロック・<wbr>プレッシャー', 'Block & Pressure'), desc: say('前に出て、ボールに強く当たる。ファウルが出やすい', 'Step up and attack the ball. Fouls come more often') },
  },
  why: {   // why[攻撃][守備]：どうしてその有利・不利になるか
    drive: { man: say('1対1の勝負。速く動いたほうが勝つ', 'One on one: the quicker player wins'), zone: say('守る場所のすき間を、ドリブルでぬける', 'A dribbler slips through the gaps between areas'), press: say('強く当たられて、ボールをはじかれやすい', 'Heavy pressure knocks the ball loose') },
    pass: { man: say('1人ずつについていくと、遠くの味方が空く', 'Chasing one player each leaves someone open far away'), zone: say('パスの通り道に守りが立っている', 'Defenders stand in the passing lanes'), press: say('前に出た守りの後ろへ投げる。あわてるとミスも出る', 'Throw it behind the pressure, but rushing brings mistakes') },
    screen: { man: say('マークの相手を交代しながら、ついてくる', 'Defenders switch and keep up'), zone: say('守りの場所をふさいで、すき間を広げる', 'The wall seals off an area and opens a gap'), press: say('壁で当たりを弱める。でも、囲まれることもある', 'The wall softens the pressure, but you can be surrounded') },
  },
  shot: { dunk: say('ダンクシュート！', 'Slam dunk!'), layup: say('レイアップシュート！', 'Layup!'), jump: say('ジャンプシュート！', 'Jump shot!'), three: say('ロングシュート！', 'From way out!') },
};
const nameOf = (kind, k) => T[kind][k].name;
const period = p => (p > C.CONFIG.length[opt.len].periods ? say('延長', 'Overtime') : say(`第${p}ピリオド`, `Period ${p}`));

/* ── 歌（js/hyakunin.json。ほかのゲームと同じデータ） ── */
let SONGS = null; const ALL = Array.from({ length: 100 }, (_, i) => i + 1), songOf = n => SONGS[n - 1], plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
async function loadData() { const r = await fetch('js/hyakunin.json?20261212-01'); if (!r.ok) throw new Error(r.status); const d = await r.json(); SONGS = ALL.map(n => { const s = d[String(n)]; return { n, yomihuda: s.yomihuda, torihuda: s.torihuda, kimariji: s.kimariji || '', name: plain(s.name), name_en: s.name_en || plain(s.name), modern_en: s.modern_en || '' }; }); }
const lines = n => songOf(n).yomihuda.split('<br>'), kamiLines = n => lines(n).slice(0, 3), kanaKami = n => kamiLines(n).join('　'), kanaShimo = n => lines(n).slice(3).join('　'), longest = ls => Math.max(...ls.map(l => [...l].length)), ansOf = n => (REV() ? kanaKami(n) : kanaShimo(n)), headOf = n => ansOf(n)[0];
const red = (n, on) => { let k = on ? [...songOf(n).kimariji].length : 0; return kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="kb-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }); };
const kamiHTML = n => red(n, opt.kmr === 'on').join('<br>'), kanaKamiHTML = n => red(n, true).join('　'), poetOf = n => (EN ? songOf(n).name_en : songOf(n).name), noOf = n => say(`${n}番　${poetOf(n)}`, `${n}. ${poetOf(n)}`), poemPage = n => `${n}${EN ? '_en' : ''}.html`;
const tori = (p, n) => { if (window.FudaFace) window.FudaFace.render(p, songOf(n).torihuda, { vcenter: true, big: true }); else p.innerHTML = songOf(n).torihuda; };
/* 体育館の壁に掲げる取り札（20首。同じ歌を2回入れない） */
const WALL = [1, 2, 3, 5, 7, 9, 10, 13, 17, 24, 33, 35, 50, 57, 66, 77, 81, 94, 99, 100];
/* 出題する歌：やさしい20首・ふつう50首・むずかしい100首。苦手札 → まだ出会っていない歌 → 出会った歌 の順に入れる。苦手札はほかのゲームと共通の記録（js/karuta-analysis.js） */
if (!Array.isArray(opt.met)) opt.met = []; opt.met = [...new Set(opt.met.filter(n => ALL.includes(n)))]; if (!opt.sets || typeof opt.sets !== 'object') opt.sets = {}; if (!opt.left || typeof opt.left !== 'object') opt.left = {};
const KA = () => window.KarutaAnalysis, weakNums = () => { const ka = KA(); return ka && ka.weakList ? ka.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; };
const newSet = (size, now = []) => { const weak = weakNums(), rest = ALL.filter(n => !now.includes(n) && !weak.includes(n)); return [...weak, ...C.shuffle(rest.filter(n => !opt.met.includes(n))), ...C.shuffle(rest.filter(n => opt.met.includes(n))), ...C.shuffle(now.filter(n => !weak.includes(n)))].slice(0, size); };
const setNow = () => { const size = D().set, s = opt.sets[opt.diff]; if (size === 100) return ALL; if (Array.isArray(s) && s.length === size && new Set(s).size === size && s.every(n => ALL.includes(n))) return s; opt.sets[opt.diff] = newSet(size); save(); return opt.sets[opt.diff]; };

/* ── 時計（タブを離れている間・やめるか聞いている間は止まる） ── */
let pausedAt = null, pausedTotal = 0; const gnow = () => ((pausedAt ?? performance.now()) - pausedTotal) * SPEED, pause = on => { if (on) { if (pausedAt == null) pausedAt = performance.now(); if (ac) ac.suspend(); } else { if (pausedAt != null) { pausedTotal += performance.now() - pausedAt; pausedAt = null; } if (ac && opt.vol !== 'off') ac.resume(); } };
document.addEventListener('visibilitychange', () => pause(document.hidden));

/* ── 音（笛などは Web Audio で作る。会場のざわめき・歓声・拍手・くつのきしむ音・ドリブル・シュートは音のファイル） ── */
let ac = null, master = null, noiseBuf = null; const VOL = { off: 0, low: .25, mid: .5, high: .95 }, bufs = {};
const FILES = { point: ['point', .9], applause: ['applause', .75], big: ['big-applause', .8], ah: ['crowd-disappointment', .6], victory: ['victory', 1.4], success: ['success', 1.1], bash: ['bash', .75], crowd: ['basketball-game-crowd', .3], dribble: ['basketball-dribble', .6], shoot: ['basketball-shoot', .8] };
function initAudio() {
  if (!ac) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ac = new AC(); master = ac.createGain(); const cp = ac.createDynamicsCompressor(); master.connect(cp); cp.connect(ac.destination); noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  master.gain.value = VOL[opt.vol]; if (ac.state === 'suspended' && opt.vol !== 'off') ac.resume();
  if (opt.vol !== 'off' && !initAudio.done) { initAudio.done = true; Object.entries(FILES).forEach(([k, [f]]) => fetch(`sound/${f}.mp3?20261214-01`).then(r => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); }).then(a => ac.decodeAudioData(a)).then(b => { bufs[k] = b; }).catch(() => {})); }
}
const soundOn = () => ac && opt.vol !== 'off' && !document.hidden;
// 出題のモード：ふつう・音のみ・音なし（js/quiz-ask.js）
const quizAsk = askMode({ quiz: 'kb-quiz', body: 'kb-qbody', opt, heard: () => !!ac && opt.vol !== 'off', now: () => gnow(), layout: () => layout(), song: n => songOf(n), rev: () => REV() });
/* 歌の読み上げ（js/game-voice.js） */
const yomi = gameVoice({ ask: quizAsk, ctx: () => ac, out: () => master, on: () => soundOn() && opt.voice !== 'off' });
function playFile(k, v = 1, rate = 1) { if (!soundOn() || !bufs[k]) return; if (AMB_UP[k]) ambUp = gnow() + AMB_UP[k]; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = bufs[k]; s.playbackRate.value = rate; g.gain.value = FILES[k][1] * v; s.connect(g); g.connect(master); s.start(); }
function tone(f, dur, { type = 'square', vol = .12, at = 0, to = null } = {}) { if (!soundOn()) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur * .6); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02); }
function noise(dur, { vol = .2, at = 0, freq = 1200, q = .8, to = null, attack = .005, type = 'bandpass' } = {}) { if (!soundOn()) return; const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q; if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.linearRampToValueAtTime(0, t + dur); s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + .02); }
const notes = (list, step, o = {}) => list.forEach((f, i) => f && tone(f, step * .95, { ...o, at: (o.at || 0) + i * step }));
function whistle(len = .25, at = 0) { if (!soundOn()) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); o.type = 'sine'; o.frequency.value = 2950; l.frequency.value = 34; lg.gain.value = 130; l.connect(lg); lg.connect(o.frequency); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.18, t + .015); g.gain.setValueAtTime(.18, t + len - .03); g.gain.linearRampToValueAtTime(0, t + len); o.connect(g); g.connect(master); o.start(t); l.start(t); o.stop(t + len + .02); l.stop(t + len + .02); noise(len, { vol: .05, at, freq: 3000, q: 3 }); }
const SND = {
  select: () => tone(1320, .05, { vol: .08 }), ok: () => notes([988, 1319, 1976], .075, { vol: .1 }), ng: () => tone(160, .3, { vol: .13 }), tick: () => tone(1760, .03, { vol: .06 }),
  buzzer: () => { [188, 236, 282].forEach(f => tone(f, .95, { type: 'sawtooth', vol: .13 })); noise(.95, { vol: .05, freq: 900 }); }, whistle: () => whistle(.24), whistle2: () => { whistle(.14); whistle(.42, .2); },
  fan: () => { notes([523, 659, 784, 1047], .09, { vol: .11 }); notes([262, 330, 392, 523], .09, { vol: .07, type: 'triangle' }); }, zone: () => notes([784, 988, 1175, 1568], .08, { vol: .11 }), down: () => notes([523, 415, 330], .11, { vol: .1, type: 'triangle' }),
  lose: () => notes([392, 370, 349, 330, 0, 262], .2, { vol: .1, type: 'triangle' }), roar: (v = 1) => { noise(2.2, { vol: .26 * v, freq: 900, q: .35, attack: .12 }); noise(1.9, { vol: .15 * v, freq: 2200, q: .5, attack: .25 }); }, flip: () => noise(.22, { vol: .16, freq: 900, to: 2600, q: 1.4 }),
};
/* バッシュのきしむ音：sound/bash.mp3 に「キュッ」が間を空けて何回も入っているので、1回ずつに切り分け、毎回ちがうものを、高さを少し変えて鳴らす */
let squeaks = null, lastSqueak = -1;
function cutSqueaks(b) {   // 戻り値 [{ at 始まり, len 長さ, peak 大きさ }]（秒）
  const d = b.getChannelData(0), W = Math.round(b.sampleRate * .01), e = []; for (let i = 0; i < d.length; i += W) { let m = 0; for (let j = i; j < Math.min(i + W, d.length); j++) m = Math.max(m, Math.abs(d[j])); e.push(m); }
  const list = []; for (let i = 0; i < e.length; i++) { if (e[i] < .13) continue; let k = i, low = 0, peak = 0; while (k < e.length && low < 4 && k - i < 34) { peak = Math.max(peak, e[k]); low = e[k] < Math.max(.05, peak * .1) ? low + 1 : 0; k++; } if (peak > .22) list.push({ at: Math.max(0, i * .01 - .012), len: (k - i) * .01 + .03, peak }); i = k; }
  return list;
}
function squeakSound(v = 1, pan = 0) {
  if (!soundOn() || !bufs.bash) return; if (!squeaks) squeaks = cutSqueaks(bufs.bash); if (!squeaks.length) return;
  let k = Math.floor(Math.random() * squeaks.length); if (k === lastSqueak) k = (k + 1) % squeaks.length; lastSqueak = k; const q = squeaks[k], t = ac.currentTime, rate = rnd(.92, 1.12), len = q.len / rate, vol = FILES.bash[1] * v * Math.min(2.2, .9 / q.peak);
  const s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner ? ac.createStereoPanner() : null; s.buffer = bufs.bash; s.playbackRate.value = rate; g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + len * .75); g.gain.linearRampToValueAtTime(0, t + len); s.connect(g); if (p) { p.pan.value = pan; g.connect(p); p.connect(master); } else g.connect(master); s.start(t, q.at, q.len + .02);
}
/* ボールが床ではずむ音：sound/basketball-dribble.mp3 も1回ずつに切り分け、床に着いた瞬間に音の頭が合うように鳴らす。読みこむ前は合成音 */
let thumps = null, lastThump = -1;
function thump(v = 1, pan = 0) {
  if (!soundOn()) return; const b = bufs.dribble; if (!b) { tone(148, .1, { type: 'sine', vol: .5 * v, to: 62 }); noise(.045, { vol: .2 * v, freq: 520, q: .6 }); return; }
  if (!thumps) { const d = b.getChannelData(0), sr = b.sampleRate; thumps = cutSqueaks(b).map(q => { let i = Math.floor(q.at * sr); const end = i + sr * .06; while (i < end && Math.abs(d[i]) < q.peak * .08) i++; const at = Math.max(0, i / sr - .002); return { at, len: Math.min(.24, q.at + q.len - at), peak: q.peak }; }); } if (!thumps.length) return;
  let k = Math.floor(Math.random() * thumps.length); if (k === lastThump) k = (k + 1) % thumps.length; lastThump = k; const q = thumps[k], t = ac.currentTime, rate = rnd(.96, 1.05), len = q.len / rate, vol = FILES.dribble[1] * v * (asking ? .65 : 1) * .95 / q.peak;
  const s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner ? ac.createStereoPanner() : null; s.buffer = b; s.playbackRate.value = rate; g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + len * .8); g.gain.linearRampToValueAtTime(0, t + len); s.connect(g); if (p) { p.pan.value = pan; g.connect(p); p.connect(master); } else g.connect(master); s.start(t, q.at, q.len);
}
/* 3D から呼ばれる音。v は強さ（ドリブルは場面の速さ：ゆっくりのときは鳴らさない） */
const FX = {
  dribble: (v, pan) => thump(v, pan), bounce: (v, pan) => thump(v * .9, pan),
  squeak: (v, pan) => squeakSound(v, pan), whoosh: () => noise(.34, { vol: .2, freq: 600, to: 2400, q: 1.3, attack: .08 }), pass: () => noise(.26, { vol: .2, freq: 1900, to: 700, q: 1.1 }), catch: () => { noise(.06, { vol: .4, freq: 760, q: .9 }); tone(170, .06, { type: 'sine', vol: .25, to: 90 }); },
  jump: () => noise(.12, { vol: .16, freq: 340, q: .7 }), shoot: v => playFile('shoot', v * .55), steal: () => { noise(.07, { vol: .5, freq: 1500, q: .7 }); }, thud: () => { tone(95, .16, { type: 'sine', vol: .5, to: 45 }); noise(.1, { vol: .3, freq: 280, type: 'lowpass' }); },
  /* 放つ・ネットを通る・リングに当たる・ダンクは、どれも sound/basketball-shoot.mp3。大きさと高さを少し変えて区別する */
  swish: () => playFile('shoot', 1.1), rim: () => playFile('shoot', .9, 1.15), dunk: () => playFile('shoot', 1.4, .85), block: () => { noise(.09, { vol: .7, freq: 900, q: .5 }); tone(130, .14, { type: 'sine', vol: .6, to: 55 }); },
};
/* 会場のざわめき：sound/basketball-game-crowd.mp3（約20秒）を繰り返す。終わりの2.5秒を始まりに重ねて継ぎ目をなくし、
   速さと始まる位置のちがう2本を重ねて、同じ所の繰り返しに聞こえにくくする。答えている間は小さく、得点のあとは大きくする */
const AMB_UP = { point: 2500, applause: 3500, big: 5000, victory: 6000 }; let amb = null, ambUp = 0;
function loopBuffer(b, sec = 2.5) {
  const sr = b.sampleRate, cut = Math.round(sr * .06), X = Math.round(sr * sec), N = b.length - cut * 2 - X, o = ac.createBuffer(b.numberOfChannels, N, sr);
  for (let ch = 0; ch < b.numberOfChannels; ch++) { const s = b.getChannelData(ch), d = o.getChannelData(ch); d.set(s.subarray(cut, cut + N)); for (let i = 0; i < X; i++) { const a = i / X * Math.PI / 2; d[i] = s[cut + i] * Math.sin(a) + s[cut + N + i] * Math.cos(a); } }
  return o;
}
function ambience() {
  if (!soundOn() || !bufs.crowd) return;
  if (!amb) { const b = loopBuffer(bufs.crowd), out = ac.createGain(); out.gain.value = 0; out.connect(yomi.bed()); const src = [[1, .8, 0], [.93, .55, b.duration * .45]].map(([r, v, at]) => { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.loop = true; s.playbackRate.value = r; g.gain.value = v; s.connect(g); g.connect(out); s.start(0, at); return s; }); amb = { out, src, v: -1, b }; }
  const v = FILES.crowd[1] * (asking ? .55 : gnow() < ambUp ? 1.8 : 1); if (v !== amb.v) { const up = v > amb.v; amb.v = v; amb.out.gain.setTargetAtTime(v, ac.currentTime, up ? .25 : .6); }
}
function ambStop() { if (!amb) return; const a = amb; amb = null; ambUp = 0; a.out.gain.cancelScheduledValues(ac.currentTime); a.out.gain.setTargetAtTime(0, ac.currentTime, .15); a.src.forEach(s => s.stop(ac.currentTime + 1)); setTimeout(() => a.out.disconnect(), 1500); }
/* 応援（太鼓と手拍子）：答えている間、攻めているチームの応援が聞こえる */
let cheer = null; function cheerStop(f = .3) { if (!cheer) return; const c = cheer; cheer = null; clearInterval(c.timer); const e = ac.currentTime; c.out.gain.cancelScheduledValues(e); c.out.gain.setValueAtTime(c.out.gain.value, e); c.out.gain.linearRampToValueAtTime(0, e + f + .01); setTimeout(() => c.out.disconnect(), (f + .6) * 1000); }
function cheerStart(t) {
  cheerStop(0); if (!soundOn()) return; const pat = t ? { step: .18, len: 16, hits: [0, 1, 2, 4, 5, 6, 8, 9, 10, 11, 12], f: 128 } : { step: .2, len: 8, hits: [0, 2, 4, 5, 6], f: 100 }, out = ac.createGain(), t0 = ac.currentTime; out.gain.setValueAtTime(0, t0); out.gain.linearRampToValueAtTime(.4, t0 + .3); out.connect(yomi.bed()); const c = { out, n: 0, next: t0 + .12, timer: 0 };
  const hit = at => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(pat.f * 1.7, at); o.frequency.exponentialRampToValueAtTime(pat.f, at + .07); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(.55, at + .006); g.gain.exponentialRampToValueAtTime(.001, at + .4); o.connect(g); g.connect(out); o.start(at); o.stop(at + .45); for (let i = 0; i < 4; i++) { const a = at + Math.random() * .03, s = ac.createBufferSource(), b = ac.createBiquadFilter(), h = ac.createGain(); s.buffer = noiseBuf; b.type = 'bandpass'; b.frequency.value = 1100 + Math.random() * 900; b.Q.value = 1.1; h.gain.setValueAtTime(.16, a); h.gain.exponentialRampToValueAtTime(.001, a + .08); s.connect(b); b.connect(h); h.connect(out); s.start(a, Math.random() * 1.5); s.stop(a + .1); } };
  const plan = () => { if (c.next < ac.currentTime) c.next = ac.currentTime + .05; while (c.next < ac.currentTime + .3) { if (pat.hits.includes(c.n % pat.len)) hit(c.next); c.next += pat.step; c.n++; } }; plan(); c.timer = setInterval(plan, 80); cheer = c;
}
const buzz = p => { if (!REDUCED && opt.vol !== 'off' && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* 使えない端末 */ } } };

/* ── 待ち（試合をやめると CANCEL で止まる） ── */
let runNo = 0; const waits = new Set(); function wait(ms) { const tok = runNo; const p = new Promise((res, rej) => waits.add({ at: gnow() + ms, res, rej, tok })); p.catch(() => {}); return p; } const stepWaits = () => { const now = gnow(); [...waits].forEach(w => { if (w.tok !== runNo) { waits.delete(w); w.rej(CANCEL); } else if (now >= w.at) { waits.delete(w); w.res(); } }); }, dropWaits = () => { runNo++; stepWaits(); };

/* ── 出題パネル ── */
const game = { m: null, deck: null, live: false }; let scene = null, asking = null, timer = null, lastTick = 0;
const text = (id, v) => { const e = $(id); if (e.innerHTML !== v) e.innerHTML = v; }, panel = on => { $('kb-quiz').classList.toggle('away', !on); if (!on) { timer = null; $('kb-poem').hidden = true; $('kb-qrate').hidden = true; } };
function poemHTML(n) { return `<div class="kb-pset"><div class="kb-pfuda kb-pkami" style="--n:${longest(kamiLines(n))}"><p lang="ja">${red(n, true).join('<br>')}</p></div><div class="karuta_card kb-pfuda kb-ptori" data-n="${n}" lang="ja"><p></p></div></div><p class="nm">${poetOf(n)}</p>`; }
const fillTori = root => root.querySelectorAll('.kb-ptori').forEach(el => tori(el.querySelector('p'), Number(el.dataset.n)));
function showQuestion(n, tag) {
  const q = $('kb-question'); $('kb-poem').hidden = true; q.classList.toggle('shimo', REV()); let f = q.querySelector('.kb-qfuda');
  if (REV()) { if (!f) { f = document.createElement('div'); f.className = 'karuta_card kb-qfuda'; f.innerHTML = '<p></p>'; q.prepend(f); } $('kb-kami').innerHTML = ''; tori(f.querySelector('p'), n); } else { if (f) f.remove(); $('kb-kami').innerHTML = kamiHTML(n); q.style.setProperty('--n', longest(kamiLines(n))); }
  q.classList.remove('empty'); let t = q.querySelector('.tag'); if (!t) { t = document.createElement('span'); t.className = 'tag'; q.appendChild(t); } t.textContent = tag; q.classList.remove('pop'); void q.offsetWidth; q.classList.add('pop');
  yomi.read(n, REV(), () => game.deck && game.deck.peek());
}
function renderChoices(nums) {
  const box = $('kb-choices'); box.innerHTML = ''; nums.forEach((n, i) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.n = n; b.innerHTML = '<p lang="ja"></p>'; b.disabled = true; b.setAttribute('aria-label', `${i + 1}${EN ? ': ' : '：'}${ansOf(n)}`); if (REV()) { b.className = 'kb-choice kb-ckami'; b.style.setProperty('--n', longest(kamiLines(n))); b.querySelector('p').innerHTML = kamiHTML(n); } else { b.className = 'kb-choice karuta_card'; tori(b.querySelector('p'), n); } b.addEventListener('click', () => pick(n)); box.appendChild(b); });
}
const pick = n => { if (!asking || pausedAt != null) return; const a = asking; asking = null; timer.stop = Math.min(a.lim, (gnow() - a.t0) / 1000); SND.select(); a.res({ pick: n, time: timer.stop }); };
function updateTimer() {
  const el = $('kb-timer'), bar = $('kb-bar'), t = timer; if (!t) { el.textContent = ''; bar.className = ''; return; }
  const bk = t.cut ? `c${t.cut.toFixed(3)}` : 'n'; if (bar.dataset.k !== bk) { bar.dataset.k = bk; bar.innerHTML = `<i class="z big">${t.cut ? say('カット！', 'Cut!') : say('速い', 'Fast')}</i><i class="z ok${t.cut ? ' lose' : ''}">${t.cut ? say('間に合わない', 'Too late') : say('ふつう', 'Normal')}</i><b class="needle"></b>`; bar.style.setProperty('--z', `${t.cut ? t.cut * 100 : 33.333}%`); }   // 守り（cut）は、金色の帯のうちに正解すればカット
  const e = t.stop ?? Math.min(t.lim, (gnow() - t.t0) / 1000), left = t.lim - e; el.textContent = `⏱ ${secs((t.stop ?? left).toFixed(1))}`; el.className = `${left < 2 ? 's2' : left < t.lim * .5 ? 's1' : ''}${t.stop != null ? ' stop' : ''}`; bar.className = `zone${t.stop != null ? ' stop' : ''}`; bar.style.setProperty('--p', e / t.lim);
  if (t.rate) { const v = Math.round(t.rate(C.speedOf(e, t.lim)) * 100), r = $('kb-qrate'); if (r.dataset.v !== String(v)) { r.dataset.v = v; r.querySelector('.now').style.width = `${v}%`; r.querySelector('b').textContent = `${v}%`; r.dataset.lv = v >= 60 ? 'hi' : v >= 35 ? 'mid' : 'lo'; } }
  if (t.stop == null && asking) { const s = Math.ceil(left); if (left > 0 && s <= 3 && s !== lastTick) { lastTick = s; SND.tick(); } if (e >= t.lim) { const a = asking; asking = null; t.stop = t.lim; a.res({ pick: null, time: t.lim }); } }
}
/* 1問。rate(速さ0〜1) … 今答えたときの成功率。cut … 守りで、カットできる時間の割合。戻り値 { ok, sp（速さ）, time, cut（カットできたか） } */
async function quiz({ role, kind, label, rate, cut = 0, msg, fast }) {
  const n = game.deck.next(), nums = C.choicesFor(n, game.set, D().near, headOf), S = game.stats, lim = D().limit, tok = runNo; game.asked.push(n); $('kb-role').textContent = role; $('kb-role').className = kind;
  showQuestion(n, REV() ? say('下の句', 'Lower verse') : say('上の句', 'Upper verse')); renderChoices(nums); text('kb-msg', `${game.again.delete(n) ? `<b class="y">${say('🔁 さっきの歌！', '🔁 Again!')}</b>${sp}` : ''}<span>${msg}</span>`); const q = $('kb-qrate'); q.hidden = !rate; if (rate) { q.dataset.v = ''; q.querySelector('.lb').textContent = label; q.querySelector('.mx').style.width = `${Math.round(rate(1) * 100)}%`; }
  $('kb-quiz').classList.remove('away'); layout(); cheerStart(kind === 'cpu' ? 1 : 0); await wait(fast ? 60 : 220);
  const r = await new Promise(res => { $('kb-choices').querySelectorAll('.kb-choice').forEach(b => { b.disabled = false; }); lastTick = 0; asking = { res, t0: gnow(), lim, correct: n }; timer = { t0: asking.t0, lim, rate, cut, stop: null }; }); cheerStop(); yomi.stop(); if (tok !== runNo || r == null) throw CANCEL;
  const ok = r.pick === n, inTime = !!cut && ok && r.time <= lim * cut; $('kb-choices').querySelectorAll('.kb-choice').forEach(b => { const x = Number(b.dataset.n); b.disabled = true; if (x === n && ok) { b.classList.add('ok'); b.insertAdjacentHTML('beforeend', `<span class="kb-stamp">${say('正解', 'Correct')}</span>`); } else b.classList.add(x === n ? 'answer' : x === r.pick ? 'ng' : 'dim'); });
  S.q++; game.answers.push({ n, ok }); if (ok) { S.ok++; S.times.push(r.time); S.streak++; S.best = Math.max(S.best, S.streak); SND.ok(); } else { S.streak = 0; SND.ng(); buzz(90); if (!S.missed.includes(n)) S.missed.push(n); game.deck.again(n); game.again.add(n); if (!game.reviewed && !game.half.includes(n)) game.half.push(n); }
  text('kb-msg', ok ? `<span><b class="ok">○</b>${say(`${r.time.toFixed(1)}秒で正解！`, `Correct in ${r.time.toFixed(1)}s!`)}${cut && !inTime ? say(' でも間に合わない', ' But too late') : ''}</span>` : `<span><b class="ng">×</b>${r.pick == null ? say('時間切れ', 'Time’s up.') : say('ちがいます', 'Not that one.')}${sp}${say('正解は', 'Answer: ')}<span class="ans" lang="ja">${ansOf(n)}</span></span>`);
  const pm = $('kb-poem'); if (!ok) { pm.className = 'ng'; pm.innerHTML = poemHTML(n); pm.hidden = false; fillTori(pm); }   // まちがえたときは、上の句と取り札をセットで見せて覚えられるように
  if (ok && S.streak % C.CONFIG.zoneStreak === 0 && !game.fever) zoneOn(S.streak); await wait(ok ? 620 : 2100); return { ok, sp: ok ? C.speedOf(r.time, lim) : 0, time: r.time, cut: inTime };
}
/* 絶好調：続けて正解すると、次のプレーは作戦の相性に関係なく有利 */
function zoneOn(k) { game.fever = true; SND.zone(); $('game-section').classList.add('fever-ready'); const b = $('kb-feverpop'); b.innerHTML = `<b>${say('絶好調！', 'ON FIRE!')}</b><small>${say(`${k}問連続正解！ 次のプレーは有利`, `${k} in a row! Next play gets the advantage`)}</small>`; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); }
const zoneClear = () => { $('game-section').classList.remove('fever-ready', 'fever'); $('kb-feverpop').classList.remove('on'); };

/* ── 上のスコアボード ── */
function hud() {
  const m = game.m; if (!m) return; const o = C.current(m) || m.order[m.order.length - 1], over = m.at >= m.order.length; text('kb-half', over ? say('試合終了', 'Final') : period(o.period)); text('kb-time', over ? '' : o.team ? say('守り', 'Defense') : say('攻撃', 'Attack')); $('kb-clockbar').style.setProperty('--p', Math.min(1, m.at / m.order.length));
  $('kb-score').querySelector('tbody').innerHTML = [0, 1].map(t => `<tr class="p${t}${!over && o.team === t ? ' ball' : ''}" style="--tc:${COL[teamOf(t).k]}"><td class="bl">${!over && o.team === t ? '🏀' : ''}</td><td class="tm"><i></i>${teamOf(t).name}${t ? '' : `<span class="yo">${say('（あなた）', ' (you)')}</span>`}</td><td class="run" id="kb-run${t}">${m.score[t]}</td></tr>`).join('');
  $('kb-left').innerHTML = `<small>${say('残りの攻撃', 'Attacks left')}</small>${[0, 1].map(t => `<span class="p${t}" style="--tc:${COL[teamOf(t).k]}"><em>${teamOf(t).icon}</em>${Array.from({ length: m.order.filter(x => x.team === t).length }, (_, i, a) => `<i class="${i < m.order.filter(x => x.team === t).length - C.leftOf(m, t) ? 'done' : ''}"></i>`).join('')}<b>${C.leftOf(m, t)}</b></span>`).join('')}`;
  if (scene) scene.board({ names: [my().name, foe().name], score: m.score, head: over ? say('試合終了', 'FINAL') : period(o.period) });
}
const popScore = t => { const el = $(`kb-run${t}`); if (el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } };
/* 大きな文字。「｜」はスマホだけの改行 */
async function call(big, cls, ms, sub = '') {
  const el = $('kb-call'), br = x => String(x).replace(/｜/g, '<br class="sp">'); el.className = cls; el.innerHTML = `<div class="big">${br(big)}</div>${sub ? `<div class="sub">${br(sub)}</div>` : ''}`; const bg = el.querySelector('.big'), sb = el.querySelector('.sub');
  const fit = () => { const max = el.clientWidth * .94, w = bg.scrollWidth; if (w > max) bg.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(bg).fontSize) * max / w)}px`; const top = bg.offsetTop, bot = sb ? sb.offsetTop + sb.offsetHeight : top + bg.offsetHeight; el.style.setProperty('--kb-bh', `${bot - top}px`); el.style.setProperty('--kb-bc', `${(top + bot) / 2}px`); }; fit(); const ro = window.ResizeObserver ? new ResizeObserver(fit) : null; if (ro) [bg, sb, el].forEach(x => x && ro.observe(x));
  try { await wait(ms); } finally { if (ro) ro.disconnect(); if (el.firstChild === bg) { el.className = ''; el.innerHTML = ''; } }
}
const later = p => p.catch(e => { if (e !== CANCEL) console.error(e); });
/* はじめての場面のヒント（この端末で1回ずつ） */
const TIPS = { atk1: say(['攻撃：1問目', '正解すると守りをぬける。バーの数字が、いま答えたときの突破率。速く答えるほど高い。'], ['Attack: question 1', 'Get it right to beat the defense. The bar shows your chance if you answer now: faster is better.']), atk2: say(['攻撃：2問目', '空中で止まっている間に答えて、シュート！ 速く正解するほど入りやすい。'], ['Attack: question 2', 'Answer while time slows down to take the shot. Faster answers go in more often.']), cut1: say(['守り：1問目', 'バーの金色のうちに正解すると、ボールをカットできる。おそいと、相手はゴールへ向かう。'], ['Defense: question 1', 'Answer correctly while the bar is gold to cut the ball. Any later and they go for the basket.']), cut2: say(['守り：2問目', '最後のチャンス。金色のうちに正解すると、シュートをカット！ 間に合わないと、必ず決められる。'], ['Defense: question 2', 'Your last chance. Answer correctly while the bar is gold to cut the shot. If not, they always score.']) };
let tipEnd = null; async function tip(k) { const seen = readJSON(TIP_KEY, {}), t = TIPS[k]; if (seen[k]) return; seen[k] = 1; saveJSON(TIP_KEY, seen); const el = $('kb-tip'); el.innerHTML = `<div class="in"><span class="lb">${say('はじめての場面', 'New scene')}</span><b>${t[0]}</b><p>${t[1]}</p><button type="button">${say('わかった', 'Got it')}</button></div>`; el.hidden = false; const b = el.querySelector('button'); await Promise.race([new Promise(res => { tipEnd = res; b.addEventListener('click', res); }), wait(9000)]).finally(() => { tipEnd = null; el.hidden = true; el.innerHTML = ''; }); }

/* ── 作戦を選ぶ・見せ合う ── */
let tacWait = null;
function chooseTactic(kind) {   // kind 'atk'｜'def'
  const el = $('kb-tac'), keys = kind === 'atk' ? C.ATTACK : C.DEFENSE, others = kind === 'atk' ? C.DEFENSE : C.ATTACK, box = $('kb-tac-cards'), go = $('kb-tac-go'); el.dataset.kind = kind === 'atk' ? 'attack' : 'defense'; let sel = null;
  text('kb-tac-title', kind === 'atk' ? say('攻撃の作戦を選ぼう', 'Choose your attack') : say('守りの作戦を選ぼう', 'Choose your defense')); text('kb-tac-sub', game.fever ? `<b class="fv">${say('🔥 絶好調！ 次の作戦は、相性に関係なく有利', '🔥 ON FIRE! You get the advantage whatever you choose')}</b>` : kind === 'atk' ? say(`${foe().name}も同時に守りを選ぶ。相性がよければ有利！`, `The ${foe().name} pick a defense at the same time. A good matchup gives you the edge!`) : say(`${foe().name}がどう攻めてくるか、読んで守ろう`, `Guess how the ${foe().name} will attack`));
  box.innerHTML = ''; go.disabled = true; go.textContent = say('作戦をえらんでね', 'Pick a tactic'); const choose = k => { sel = k; SND.select(); box.querySelectorAll('.kb-tac-card').forEach(c => { const on = c.dataset.k === k; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on)); }); go.disabled = false; go.textContent = say('この作戦でいく！', 'Go with this!'); };
  keys.forEach((k, i) => { const b = document.createElement('button'), t = T[kind][k], adv = o => (kind === 'atk' ? C.MATCHUP[k][o] : -C.MATCHUP[o][k]), row = (cls, r, lb) => { const l = others.filter(o => adv(o) === r); return l.length ? `<span class="${cls}"><b>${lb}</b>${l.map(o => nameOf(kind === 'atk' ? 'def' : 'atk', o)).join(say('・', ', '))}</span>` : ''; };
    b.type = 'button'; b.className = 'kb-tac-card'; b.dataset.k = k; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false'); b.innerHTML = `<span class="no">${i + 1}</span><canvas aria-hidden="true"></canvas><span class="tx"><b class="nm">${t.name}</b><span class="ds">${t.desc}</span>${kind === 'def' ? '' : row('gd', 1, say('◎ 有利：', '◎ Strong vs. ')) + row('tie', 0, say('○ 互角：', '○ Even vs. ')) + row('bd', -1, say('△ 不利：', '△ Weak vs. '))}</span>`; tacArt(b.querySelector('canvas'), k, kind === 'atk' ? my().k : foe().k); b.addEventListener('click', () => choose(k)); box.appendChild(b); });
  el.classList.remove('hidden'); el.querySelector('.kb-tac-in').scrollTop = 0; return new Promise((res, rej) => { tacWait = { keys, choose, rej, go: () => { if (!sel) return; tacWait = null; el.classList.add('hidden'); SND.whistle(); res(sel); } }; });
}
async function reveal(t, moving) {   // t { atk, def, mine, edge（あなたから見て）, fever }
  const el = $('kb-vs'), a = t.mine ? ['atk', t.atk] : ['def', t.def], b = t.mine ? ['def', t.def] : ['atk', t.atk], atkK = (t.mine ? my() : foe()).k, card = (cls, who, [kind, k]) => `<div class="side ${cls}" style="--tc:${COL[(cls === 'me' ? my() : foe()).k]}"><span class="who">${who}</span><div class="fc"><div class="fr"><canvas aria-hidden="true"></canvas><b>${nameOf(kind, k)}</b></div><div class="bk" aria-hidden="true">?</div></div></div>`;
  const big = t.fever ? say('🔥 絶好調！', '🔥 ON FIRE!') : t.edge > 0 ? say('有利！', 'Advantage!') : t.edge < 0 ? say('不利…', 'Disadvantage…') : say('互角', 'Even');
  el.innerHTML = `${card('me', `${my().icon} ${say('あなた', 'You')}`, a)}<div class="mid">VS</div>${card('cpu', `${foe().icon} ${foe().name}`, b)}<p class="edge">${big}<small class="why">${t.fever ? say('連続正解のパワーで、この作戦は有利！', 'Your streak gives you the advantage!') : T.why[t.atk][t.def]}</small></p>`; el.querySelectorAll('canvas').forEach((c, i) => tacArt(c, (i ? b : a)[1], atkK)); el.className = 'on';
  await wait(260); el.classList.add('f1'); SND.flip(); await wait(480); el.classList.add('f2'); SND.flip(); await wait(380); el.classList.add('res', t.edge > 0 ? 'ep' : t.edge < 0 ? 'em' : 'ez', ...(t.fever ? ['fv'] : [])); if (t.edge > 0) SND.zone(); else if (t.edge < 0) SND.down(); else SND.select(); if (t.fever) $('game-section').classList.replace('fever-ready', 'fever');
  await Promise.all([wait(1500), moving]); el.className = ''; chip(t);
}
function chip(t) { const el = $('kb-tacinfo'); if (!t) { el.hidden = true; return; } el.hidden = false; el.className = t.edge > 0 ? 'ep' : t.edge < 0 ? 'em' : 'ez'; const n = [nameOf('atk', t.atk), nameOf('def', t.def)]; if (!t.mine) n.reverse(); el.innerHTML = `${my().icon} ${n[0]} × ${foe().icon} ${n[1]} <b>${t.fever ? say('🔥 絶好調', '🔥 On fire') : t.edge > 0 ? say('有利！', 'Edge') : t.edge < 0 ? say('不利…', 'Weak') : say('互角', 'Even')}</b>`; }
/* 作戦の絵：上から見たハーフコート。右がゴール。team は攻めるチーム（0 パンダ・1 ライオン） */
function tacArt(cv, key, team) {
  const W = 240, H = 150, S = 3; cv.width = W * S; cv.height = H * S; const g = cv.getContext('2d'); g.setTransform(S, 0, 0, S, 0, 0); g.lineCap = g.lineJoin = 'round'; for (let y = 0; y < H; y += 10) { g.fillStyle = (y / 10) % 2 ? '#e3b378' : '#dba96c'; g.fillRect(0, y, W, 10); }
  const circ = (x, y, r, f, s, w = 1.5) => { g.beginPath(); g.arc(x, y, r, 0, 7); if (f) { g.fillStyle = f; g.fill(); } if (s) { g.strokeStyle = s; g.lineWidth = w; g.stroke(); } }, el = (x, y, a, b, r, f) => { g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fillStyle = f; g.fill(); };
  g.fillStyle = COL[1 - team]; g.globalAlpha = .55; g.fillRect(172, 47, 62, 56); g.globalAlpha = 1; g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(172, 47, 62, 56); g.beginPath(); g.arc(172, 75, 20, Math.PI / 2, -Math.PI / 2); g.stroke(); g.beginPath(); g.moveTo(234, 8); g.lineTo(212, 8); g.quadraticCurveTo(112, 12, 112, 75); g.quadraticCurveTo(112, 138, 212, 142); g.lineTo(234, 142); g.stroke(); g.strokeRect(2, 2, 232, 146); g.fillStyle = '#fff'; g.fillRect(225, 62, 3, 26); circ(216, 75, 7, null, '#ff5a1c', 3);
  const tok = (x, y, t, r = 10) => { el(x + 1, y + r * 1.25, r * .95, r * .45, 0, 'rgba(60,20,0,.28)'); el(x, y + r * .95, r * .85, r * .6, 0, COL[t]); if (!t) { circ(x - r * .68, y - r * .68, r * .38, '#222'); circ(x + r * .68, y - r * .68, r * .38, '#222'); circ(x, y, r, '#fff', '#333', 1.2); el(x - r * .38, y, r * .2, r * .3, .5, '#222'); el(x + r * .38, y, r * .2, r * .3, -.5, '#222'); circ(x - r * .36, y - r * .08, r * .08, '#fff'); circ(x + r * .36, y - r * .08, r * .08, '#fff'); el(x, y + r * .38, r * .14, r * .1, 0, '#222'); } else { for (let k = 0; k < 12; k++) { const a = k / 6 * Math.PI; circ(x + Math.cos(a) * r, y + Math.sin(a) * r, r * .38, '#b4561c'); } circ(x, y, r * .9, '#f6b94a', '#9a4a17', 1); circ(x - r * .32, y - r * .12, r * .1, '#222'); circ(x + r * .32, y - r * .12, r * .1, '#222'); el(x, y + r * .28, r * .17, r * .12, 0, '#6b3a1a'); } };
  const ball = (x, y) => { circ(x, y, 6, '#e8752a', '#5a2508', 1.4); g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x + 6, y); g.moveTo(x, y - 6); g.lineTo(x, y + 6); g.lineWidth = 1; g.stroke(); }, stop = (x, y) => { circ(x, y, 9, '#d32f2f', '#fff', 2); g.fillStyle = '#fff'; g.fillRect(x - 5, y - 1.6, 10, 3.2); };
  const arrow = (p, { c = '#fff', dash = 0 } = {}) => { const path = () => { g.beginPath(); g.moveTo(...p[0]); if (p.length === 3) g.quadraticCurveTo(...p[1], ...p[2]); else g.lineTo(...p[1]); }; g.setLineDash(dash ? [6, 6] : []); path(); g.strokeStyle = 'rgba(60,20,0,.45)'; g.lineWidth = 6; g.stroke(); path(); g.strokeStyle = c; g.lineWidth = 3.4; g.stroke(); g.setLineDash([]); const [q, e] = p.slice(-2), a = Math.atan2(e[1] - q[1], e[0] - q[0]); g.beginPath(); g.moveTo(e[0] + Math.cos(a) * 4, e[1] + Math.sin(a) * 4); g.lineTo(e[0] - Math.cos(a - .5) * 9, e[1] - Math.sin(a - .5) * 9); g.lineTo(e[0] - Math.cos(a + .5) * 9, e[1] - Math.sin(a + .5) * 9); g.closePath(); g.fillStyle = c; g.strokeStyle = 'rgba(60,20,0,.45)'; g.lineWidth = 1.5; g.stroke(); g.fill(); };
  const A = team, B = 1 - team; if (key === 'drive') { arrow([[52, 96], [120, 136], [196, 86]]); tok(100, 66, B); tok(40, 86, A); ball(55, 97); } else if (key === 'pass') { arrow([[50, 98], [84, 8], [160, 22]], { dash: 1 }); tok(110, 78, B); tok(36, 92, A); ball(50, 100); tok(180, 24, A); arrow([[188, 36], [212, 62]], { c: '#ffe14a' }); } else if (key === 'screen') { arrow([[50, 98], [98, 142], [170, 104]]); tok(112, 60, B); tok(100, 90, A, 11); tok(36, 86, A); ball(50, 98); g.fillStyle = '#ffe14a'; g.fillRect(114, 78, 5, 28); }
  else if (key === 'man') { [[60, 34], [44, 78], [62, 122]].forEach(([x, y]) => { tok(x, y, A); arrow([[x + 36, y], [x + 22, y]]); tok(x + 50, y, B); }); ball(58, 90); } else if (key === 'zone') { [[132, 46], [132, 104], [180, 26], [186, 76], [180, 124]].forEach(([x, y]) => { circ(x, y, 21, 'rgba(255,255,255,.3)', '#fff', 1.5); tok(x, y - 2, B); }); tok(40, 78, A); ball(54, 88); } else { tok(58, 76, A); ball(72, 86); tok(108, 40, B); tok(114, 78, B); tok(108, 118, B); arrow([[94, 48], [76, 64]]); arrow([[98, 80], [86, 82]]); arrow([[94, 112], [76, 98]]); stop(152, 78); }
}
let reviewWait = null; function review() { const l = game.half.slice(-8); game.reviewed = true; if (!l.length) return call(say('前半は｜まちがいなし！', 'No misses in the first half!'), 'good', 1300); $('kb-review-list').innerHTML = l.map(n => `<li>${poemHTML(n)}</li>`).join(''); fillTori($('kb-review-list')); $('kb-review').classList.remove('hidden'); $('kb-review').querySelector('.kb-review-in').scrollTop = 0; return new Promise((res, rej) => { reviewWait = { res, rej }; }); }
const closeReview = cancel => { $('kb-review').classList.add('hidden'); if (!reviewWait) return; const w = reviewWait; reviewWait = null; if (cancel) w.rej(CANCEL); else { SND.whistle(); w.res(); } }; $('kb-review-go').addEventListener('click', () => closeReview(false)); $('kb-tac-go').addEventListener('click', () => { if (tacWait) tacWait.go(); });

/* ── 1回の攻撃 ── */
const roll = p => (game.force != null ? game.force : Math.random() < p);
async function scored(t, pts, title) { C.addScore(game.m, t, pts); game.log.push({ t, pts, p: C.current(game.m).period }); hud(); popScore(t); if (t) { SND.down(); playFile('ah'); } else { SND.fan(); playFile(pts === 3 ? 'big' : 'applause'); playFile('point', .7); buzz([30, 40, 60]); } SND.roar(t ? .6 : 1); await call(title, t ? 'lose' : 'try', 1500, say(`${teamOf(t).name}に${pts}点！`, `+${pts} for the ${teamOf(t).name}!`)); }
async function shotAnim(kind) { await scene.make(kind); }
async function foulShot(t) {   // フリースロー：1問正解で、速いほど入りやすい（相手のときは見るだけ）
  const f = D(); await scene.freeSetup(t); if (t) { const ok = roll(C.cpuFreeRate(f)); await scene.freeShot(ok); if (ok) await scored(1, 1, say('フリースロー', 'Free throw')); else { SND.fan(); await call(say('外れた！', 'Missed!'), 'good', 900); } return; }
  const a = await quiz({ role: say('フリースロー', 'Free throw'), kind: 'me', label: say('成功率', 'Chance'), rate: s => C.freeRate(s, f), msg: say('正解でもう1点！', 'Get it right for one more point!') }); panel(false); const ok = a.ok && roll(C.freeRate(a.sp, f)); await scene.freeShot(ok); if (ok) await scored(0, 1, say('フリースロー成功！', 'Free throw is good!')); else await call(say('外れた…', 'Missed…'), 'miss', 1000);
}
async function play() {
  const m = game.m, f = D(), mine = C.current(m).team === 0, att = mine ? 0 : 1; hud(); chip(null); const moving = later(scene.line(att, { jog: game.started ? 1.6 : 0 })); game.started = true; const cpuDef = mine ? C.cpuDefense(m, f) : null, cpuAtk = mine ? null : C.cpuAttack(m, f);
  const sel = await chooseTactic(mine ? 'atk' : 'def'), t = { mine, atk: mine ? sel : cpuAtk, def: mine ? cpuDef : sel, fever: game.fever }; C.note(m, mine ? 'atk' : 'def', sel); if (mine) m.last.def = cpuDef; else m.last.atk = cpuAtk; t.edge = t.fever ? 1 : (mine ? 1 : -1) * C.MATCHUP[t.atk][t.def]; game.fever = false; game.tac = t; scene.defend(t.def, .8); scene.idle(); await reveal(t, moving);
  const atkName = nameOf('atk', t.atk), shot = t.atk === 'pass' ? 'three' : t.atk === 'screen' ? 'jump' : 'layup'; let level = null;
  if (mine) {
    await tip('atk1'); const a = await quiz({ role: say('1 守りをぬけ！', '1 Beat the defense!'), kind: 'me', label: say('突破率', 'Break chance'), rate: s => C.breakRate(t.edge, s, f), msg: atkName }); panel(false); zoneClearIf(t);
    if (a.ok) level = roll(C.breakRate(t.edge, a.sp, f)) ? 'open' : t.edge < 0 ? null : 'tight';
    if (!level) { game.stats.lost++; later(call(a.ok ? say('ボールを｜とられた…', 'Stolen…') : say('スティールされた…', 'Stolen…'), 'miss', 1500, a.ok ? say('不利な作戦で、守りに読まれた', 'The defense read a weak matchup') : a.time >= f.limit ? say('時間切れ', 'Time ran out') : say('答えをまちがえた', 'Wrong answer'))); SND.down(); await scene.steal(t.atk); await wait(350); return; }
    later(call(level === 'open' ? (t.atk === 'pass' ? say('フリーでキャッチ！', 'Wide open!') : say('ぬいた！', 'Beat them!')) : say('守りが｜ついてくる！', 'Still guarded!'), level === 'open' ? 'good' : 'miss', 1100)); await scene.advance(t.atk, level); await scene.hang(t.atk, level); const slow = scene.S.slow; if (!readJSON(TIP_KEY, {}).atk2) { scene.S.slow = 0; await tip('atk2'); scene.S.slow = slow; }
    const b = await quiz({ role: say('2 シュート！', '2 Shoot!'), kind: 'me', label: say('成功率', 'Chance'), rate: s => C.shotRate(t.atk, level, s, f), msg: level === 'open' ? say('フリー！ 速く正解して決めよう', 'You’re open! Answer fast') : say('守りが目の前。速く正解して決めよう', 'A defender is on you. Answer fast'), fast: true }); panel(false); game.stats.shots++;
    const fouled = b.ok && roll2(C.foulRate(t.atk, t.def));
    if (b.ok && roll(C.shotRate(t.atk, level, b.sp, f))) { const k = shot === 'layup' && level === 'open' && b.sp > .45 ? 'dunk' : shot; game.stats.made++; if (k === 'three') game.stats.three++; if (k === 'dunk') game.stats.dunk++; await shotAnim(k); const c = later(scene.celebrate()); await scored(0, C.CONFIG.pts[t.atk], T.shot[k]); await c; }
    else if (!b.ok && level === 'tight') { later(call(say('ブロックされた…', 'Blocked…'), 'miss', 1300)); await scene.blocked(); await wait(300); }
    else { if (!b.ok) scene.S.b.hot = 0; later(wait(700).then(() => { playFile('ah'); return call(say('外れた…', 'Missed…'), 'miss', 1300, fouled ? '' : b.ok ? say('おしい！', 'So close!') : ''); })); await scene.miss(t.atk); await wait(250); }
    if (fouled) await foul(0);
  } else {
    await tip('cut1'); const a = await quiz({ role: say('1 止めろ！', '1 Stop them!'), kind: 'cpu', cut: C.cutZone(t.edge, f), msg: say(`${foe().name}の${atkName}`, `${foe().name}: ${atkName}`) }); panel(false); zoneClearIf(t);
    if (a.cut) { game.stats.steals++; later(wait(500).then(() => { playFile('applause'); SND.fan(); return call(t.atk === 'pass' ? say('パスカット！', 'Intercepted!') : say('カット！', 'Cut!'), 'good', 1300, say('ボールをうばった！', 'You took the ball!')); })); await scene.steal(t.atk); await wait(350); return; }
    level = a.ok ? 'tight' : 'open'; later(call(a.ok ? say('ついていけ！', 'Stay with them!') : say('ぬかれた…', 'They got past…'), 'miss', 1000, a.ok ? say('もう少し速く！', 'A little faster!') : '')); await scene.advance(t.atk, level); await scene.hang(t.atk, level); const slow = scene.S.slow; if (!readJSON(TIP_KEY, {}).cut2) { scene.S.slow = 0; await tip('cut2'); scene.S.slow = slow; }
    const b = await quiz({ role: say('2 シュートをカット！', '2 Cut the shot!'), kind: 'cpu', cut: C.chaseZone(level, f), msg: say('速く正解して、シュートを止めろ', 'Answer fast to stop the shot'), fast: true }); panel(false); const fouled = roll2(C.foulRate(t.atk, t.def));
    if (b.cut) { game.stats.blocks++; later(wait(200).then(() => { playFile('big'); SND.fan(); return call(say('シュートカット！', 'Shot cut!'), 'good', 1300); })); await scene.blocked(); await wait(350); return; }
    await shotAnim(shot === 'layup' && level === 'open' ? 'dunk' : shot); const c = later(scene.celebrate()); await scored(1, C.CONFIG.pts[t.atk], say('決められた…', 'They score…')); await c;   // 間に合わなければ、必ず決められる
    if (fouled) await foul(1);
  }
}
const roll2 = p => (game.forceFoul != null ? game.forceFoul : Math.random() < p), zoneClearIf = t => { if (t.fever) $('game-section').classList.remove('fever'); };
async function foul(t) { SND.whistle2(); await call(say('ファウル！', 'Foul!'), t ? 'event cpu' : 'event', 1300, say(`${teamOf(t).name}のフリースロー（1点）`, `Free throw for the ${teamOf(t).name} (1 point)`)); await foulShot(t); }

/* ── 試合 ── */
async function tipOff() {   // ジャンプボール：相手より先に正解したほうが先攻
  await scene.tipSetup(); scene.cam('tip', null, true); await call(say('試合開始！', 'Tip-off!'), 'event', 1500, say('先に正解したチームから攻める', 'The first team to answer right attacks first')); const c = C.tipAnswer(D()), a = await quiz({ role: say('ジャンプボール', 'Jump ball'), kind: 'me', rate: null, msg: say('相手より先に正解しよう', 'Answer before your opponent') }); panel(false); const win = a.ok && (!c.ok || a.time <= c.time) ? 0 : 1; SND.whistle(); await scene.tipOff(win);
  await call(say(`${teamOf(win).name}ボール！`, `${teamOf(win).name}’ ball!`), win ? 'miss' : 'good', 900, a.ok && win ? say(`${foe().name}は${c.time.toFixed(1)}秒で正解`, `The ${foe().name} answered in ${c.time.toFixed(1)}s`) : ''); return win;
}
async function playGame() {
  clearStage(); game.set = [...setNow()]; game.deck = C.makeDeck(game.set, Array.isArray(opt.left[opt.diff]) ? opt.left[opt.diff] : []); Object.assign(game, { asked: [], answers: [], log: [], half: [], reviewed: false, again: new Set(), fever: false, tac: null, started: false, live: true, stats: { q: 0, ok: 0, times: [], streak: 0, best: 0, missed: [], shots: 0, made: 0, three: 0, dunk: 0, steals: 0, blocks: 0, lost: 0 } });
  $('kb-result').classList.add('hidden'); $('game-section').classList.remove('over'); scene.reset([my().k, foe().k]); game.m = C.newMatch(0, opt.len); hud(); const tok = runNo;
  try {
    const first = await tipOff(); game.m = C.newMatch(first, opt.len); game.started = true; let p = 0; const m = game.m;
    for (;;) {
      if (m.at >= m.order.length) { if (m.score[0] === m.score[1] && !m.extra) { SND.buzzer(); C.extraTime(m); hud(); await call(say('延長戦！', 'Overtime!'), 'event', 1700, say('1回ずつ攻めて、勝負を決める', 'One attack each to decide it')); p = m.periods + 1; } else break; }
      const o = C.current(m); if (o.period !== p) { const half = o.period === m.periods / 2 + 1; if (p) { SND.buzzer(); later(scene.line(o.team)); if (half) { await call(say('ハーフタイム', 'Half time'), 'event', 1300, `${my().name} ${m.score[0]} − ${m.score[1]} ${foe().name}`); await review(); } } p = o.period; chip(null); hud(); if (o.period <= m.periods) { if (!half) SND.whistle(); await call(period(p), 'event', 1100, p === m.periods && p > 1 ? say('最後のピリオド！', 'The last period!') : ''); } }
      await play(); m.at++; hud();
    }
    SND.buzzer(); await call(say('試合終了！', 'Final buzzer!'), 'event', 1500); await finish();
  } catch (e) { if (e !== CANCEL) { console.error(e); throw e; } if (tok === runNo) quit(); }
}
async function finish() {
  const m = game.m, res = C.outcome(m), S = game.stats; game.live = false; chip(null); zoneClear(); opt.left[opt.diff] = [...game.deck.left]; game.asked.forEach(n => { if (!opt.met.includes(n)) opt.met.push(n); }); save();
  const ka = KA(); if (ka && ka.record) ka.record({ took: game.answers.filter(a => a.ok).map(a => a.n), lost: game.answers.filter(a => !a.ok).map(a => a.n) });   // 苦手札：ほかのゲームと共通の記録
  const rec = readJSON(REC_KEY, {}), r = rec[opt.diff] || { w: 0, l: 0, d: 0, best: 0 }; r[res === 'win' ? 'w' : res === 'lose' ? 'l' : 'd']++; const nb = m.score[0] > (r.best || 0) && r.w + r.l + r.d > 1; r.best = Math.max(r.best || 0, m.score[0]); rec[opt.diff] = r; saveJSON(REC_KEY, rec);
  scene.finale(res === 'win' ? 0 : res === 'lose' ? 1 : -1); $('game-section').classList.add('over'); if (res === 'win') { playFile('victory'); playFile('big', .8); SND.roar(); } else if (res === 'lose') SND.lose(); else playFile('applause'); await call(res === 'win' ? say('勝ち！', 'You win!') : res === 'lose' ? say('負け…', 'You lose…') : say('引き分け', 'Draw'), res === 'win' ? 'try' : res === 'lose' ? 'lose' : 'event', 3000, `${my().name} ${m.score[0]} − ${m.score[1]} ${foe().name}`); showResult(res, r, nb);
}
const recText = r => say(`${LABEL[opt.diff]}：<b>${r.w}</b>勝 <b>${r.l}</b>敗${r.d ? ` <b>${r.d}</b>分` : ''}　最高 <b>${r.best}</b>点`, `${LABEL[opt.diff]}: <b>${r.w}</b> won, <b>${r.l}</b> lost${r.d ? `, <b>${r.d}</b> drawn` : ''}, best <b>${r.best}</b> pts`);
const songItem = n => `<li><a href="${poemPage(n)}" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${say(`${n}：${poetOf(n)}`, noOf(n))}</small><span class="uta" lang="ja">${kanaKamiHTML(n)}　${kanaShimo(n)}</span>${EN && songOf(n).modern_en ? `<span class="en">${songOf(n).modern_en}</span>` : ''}</span></a></li>`;
function showResult(res, r, nb) {
  const m = game.m, S = game.stats, avg = S.times.length ? secs((S.times.reduce((a, b) => a + b, 0) / S.times.length).toFixed(1)) : '—', missed = S.missed.map(songItem).join(''), cols = Array.from({ length: m.extra ? m.periods + 1 : m.periods }, (_, i) => i);
  const cells = [[say('正解', 'Correct'), `${S.ok}/${S.q}`], [say('平均の速さ', 'Average time'), avg], [say('最高連続正解', 'Best streak'), S.best], [say('シュート成功', 'Shots made'), `${S.made}/${S.shots}`], [say('3点シュート', '3-pointers'), S.three], [say('カット', 'Cuts'), S.steals + S.blocks]];
  $('kb-result-body').innerHTML = `<p class="kb-outcome ${res}">${res === 'win' ? say('あなたの勝ち！', 'You win!') : res === 'lose' ? say('あなたの負け…', 'You lose…') : say('引き分け', 'Draw')}<small>${my().name} ${m.score[0]} − ${m.score[1]} ${foe().name}</small></p>
    <table class="kb-periods"><thead><tr><th></th>${cols.map(i => `<th>${i < m.periods ? i + 1 : say('延', 'OT')}</th>`).join('')}<th>${say('計', 'Total')}</th></tr></thead><tbody>${[0, 1].map(t => `<tr><th>${teamOf(t).icon} ${teamOf(t).name}</th>${cols.map(i => `<td>${m.byPeriod[t][i] || 0}</td>`).join('')}<td><b>${m.score[t]}</b></td></tr>`).join('')}</tbody></table>
    <div class="kb-stats">${cells.map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`).join('')}</div><p class="kb-rec">${nb ? `${say('最高得点を更新しました。', 'New best score!')}<br>` : ''}${recText(r)}</p><h3 class="kb-sub">${missed ? say('まちがえた歌・時間切れの歌', 'Poems you missed or ran out of time on') : say('まちがえた歌はありません', 'No missed poems')}</h3>${missed ? `<ul class="kb-missed">${missed}</ul>` : ''}`;
  const ka = KA(), box = document.createElement('div'); $('kb-result-body').appendChild(box); if (ka && ka.weakBox) ka.weakBox(box, { lang: LANG, cards: (ns, el) => { el.innerHTML = `<ul class="kb-missed">${ns.map(songItem).join('')}</ul>`; } }); $('kb-result').classList.remove('hidden'); $('kb-result-body').scrollTop = 0; $('kb-again').focus({ preventScroll: true });
}

/* ── 画面の大きさ：縦長は下に、横長は右に出題パネル ── */
const view = { cur: null, full: null, quiz: null };
function layout() {
  const sec = $('game-section'), w = sec.clientWidth || innerWidth, h = sec.clientHeight || innerHeight, q = $('kb-quiz'), low = h < 480; sec.classList.toggle('low', low); const top = $('kb-top').offsetHeight + 6, sideP = w / h > 1.12 && w >= 520, row = sideP && h < 560; q.classList.toggle('side', sideP); q.classList.toggle('short', row); sec.classList.toggle('wide', sideP); sec.style.setProperty('--kb-top', `${top}px`); let pw = w, ph;
  // 問題の札は右・答えの札3枚は左に、横1列（かるたスノーボードと同じ並び）。4枚が入るいちばん大きな札にする
  if (sideP) { pw = Math.round(row ? Math.min(680, Math.max(380, w * .62)) : Math.min(720, Math.max(400, w * .54))); sec.style.setProperty('--pw', `${pw}px`); ph = h - top - 16; }
  const gap = sideP ? (row ? 4 : 8) : 3, K = C.CONFIG.choices, EX = quizAsk.h + (row ? 106 : 152), iw = pw - (sideP ? 26 : 10) - K * gap - 4;
  const qh = Math.floor(Math.max(80, Math.min(iw / (quizAsk.card * .7 + K * 312 / 438), sideP ? ph - EX : h * .56 - EX, quizAsk.cap(260)))), cw = Math.floor(qh * 312 / 438); sec.style.setProperty('--gap', `${gap}px`);
  ph = Math.round(row ? ph : Math.min(Math.max(qh + EX + (sideP ? 24 : 0), 280), h - top - (sideP ? 16 : 100))); sec.style.setProperty('--ph', `${ph}px`);
  sec.style.setProperty('--cw', `${cw}px`); sec.style.setProperty('--qh', `${Math.floor(qh)}px`); if (window.FudaFace) window.FudaFace.fit($('kb-choices')); view.full = { x: 0, y: top, w, h: h - top }; view.quiz = sideP ? { x: 0, y: top, w: w - pw - 16, h: h - top } : { x: 0, y: top, w, h: Math.max(80, h - top - ph) }; if (!view.cur) view.cur = { ...view.quiz }; view.W = w; view.H = h + gv.ext(); if (scene) scene.resize(w, view.H);   // gv.ext：iPhone でホームバーの下まで広げた分
}
let looping = false, last = 0;
function frame(now) {
  if (!looping) return; requestAnimationFrame(frame); const real = Math.min(.05, (now - (last || now)) / 1000); last = now; if (document.hidden || pausedAt != null) return; stepWaits(); updateTimer(); ambience();
  const want = $('kb-quiz').classList.contains('away') || !$('kb-result').classList.contains('hidden') ? view.full : view.quiz, c = view.cur; ['x', 'y', 'w', 'h'].forEach(k => { c[k] += (want[k] - c[k]) * (1 - Math.exp(-real * 9)); }); scene.S.view = { ...c, W: view.W, H: view.H }; const n = Math.ceil(SPEED); for (let i = 0; i < n; i++) scene.update(real * SPEED / n);
}
const gv = gameViewport({ relayout: () => relayout(), bg: '#0b1020', canvas: '#kb-canvas', panels: { '#kb-quiz': '#f6ecd8' }, fills: ['#kb-result', '#kb-tac', '#kb-review', '#kb-tip'] });
const vh = () => gv.sync(), relayout = () => { vh(); if (looping) layout(); }; window.addEventListener('resize', relayout); if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);

/* ── 開始・終了 ── */
function clearStage() { dropWaits(); if (asking) { const a = asking; asking = null; a.res(null); } cheerStop(0); timer = null; if (tacWait) { const w = tacWait; tacWait = null; w.rej(CANCEL); } $('kb-tac').classList.add('hidden'); closeReview(true); $('kb-vs').className = ''; $('kb-tip').hidden = true; $('kb-call').className = ''; $('kb-call').innerHTML = ''; panel(false); chip(null); zoneClear(); }
function startGame() {
  if (!SONGS) return; initAudio(); $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); document.body.classList.add('game-active'); window.scrollTo(0, 0); vh(); showSound();
  if (!scene) { try { scene = createScene($('kb-canvas'), { EN, reduced: REDUCED, sound: (k, v = 1, pan = 0) => FX[k] && FX[k](v, pan), cards: WALL.map(songOf) }); } catch (e) { console.error(e); quit(); $('kb-load').textContent = say('この端末では3Dの画面を表示できません。', 'This device cannot show the 3D screen.'); return; } } view.cur = null; layout(); if (!looping) { looping = true; last = 0; requestAnimationFrame(frame); } later(playGame());
}
function quit() { closeQuit(); yomi.stop(); clearStage(); ambStop(); game.live = false; if (scene) scene.reset([my().k, foe().k]); looping = false; document.body.classList.remove('game-active'); $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); $('kb-result').classList.add('hidden'); window.scrollTo(0, 0); showStart(); }
$('kb-start').addEventListener('click', startGame); $('kb-again').addEventListener('click', () => { SND.select(); later(playGame()); }); $('kb-back').addEventListener('click', quit);
wireQuit($('kb-quit'), { text: say('試合をやめますか？', 'Quit this game?'), now: () => !$('kb-result').classList.contains('hidden'), pause: () => pause(true), resume: () => pause(false), onQuit: quit });
function showSound() { const on = opt.vol !== 'off'; $('kb-sound').textContent = on ? say('音あり', 'Sound on') : say('音なし', 'Sound off'); $('kb-sound').setAttribute('aria-pressed', String(on)); }
$('kb-sound').addEventListener('click', () => { if (opt.vol === 'off') opt.vol = opt.lastVol || 'mid'; else { opt.lastVol = opt.vol; opt.vol = 'off'; yomi.stop(); quizAsk.muted(); cheerStop(0); } save(); initAudio(); showSound(); SND.select(); });
document.addEventListener('keydown', e => {
  if (!document.body.classList.contains('game-active') || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return; if (tipEnd) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tipEnd(); } return; } if (reviewWait) { if (e.key === 'Enter') { e.preventDefault(); closeReview(false); } return; }
  const i = '123'.indexOf(e.key); if (tacWait) { if (i >= 0 && e.key) { e.preventDefault(); tacWait.choose(tacWait.keys[i]); } else if (e.key === 'Enter') { e.preventDefault(); tacWait.go(); } return; } if (i >= 0 && asking) { const b = $('kb-choices').children[i]; if (b && !b.disabled) { e.preventDefault(); b.click(); } }
});
$('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#kb-result-body, .kb-tac-in, .kb-review-in')) e.preventDefault(); }, { passive: false });

/* ── スタート画面・先に見て覚える ── */
function showStart() {
  document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.querySelectorAll('.mode-btn').forEach(b => { const on = opt[row.dataset.opt] === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', String(on)); }));
  text('kb-diff-hint', T.hint[opt.diff]); text('kb-lead', T.lead[opt.dir]); $('kb-study-btn').textContent = say(`先に${D().set}首を見て覚える`, `Study the ${D().set} poems first`); $('kb-study-sub').hidden = D().set === 100; const r = readJSON(REC_KEY, {})[opt.diff]; $('kb-record').innerHTML = r ? recText(r) : say(`${LABEL[opt.diff]}：まだ記録がありません`, `${LABEL[opt.diff]}: no record yet`);
}
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => { const b = e.target.closest('.mode-btn'); if (!b) return; opt[row.dataset.opt] = b.dataset.v; quizAsk.pick(row.dataset.opt); save(); showStart(); initAudio(); SND.select(); }));
function renderStudy() {
  const list = $('kb-study-list'), set = setNow(), ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(LANG).note : null, nw = set.filter(n => weak.has(n)).length; list.textContent = ''; $('kb-swap').hidden = set.length === 100; $('kb-swap').textContent = say(`別の${set.length}首に入れ替える`, `Switch to ${set.length} different poems`); text('kb-study-title', say(`出題される${set.length}首を見て覚えよう`, `Study the ${set.length} poems that will come up`));
  if (nw) list.insertAdjacentHTML('beforeend', `<p class="kb-weak-in">${say(`このうち${nw}首が、あなたの苦手札です（オレンジの枠）。`, `${nw} of these poem${nw > 1 ? 's are' : ' is'} your weak card${nw > 1 ? 's' : ''} (orange frame).`)}</p>`);
  [...set].sort((a, b) => a - b).forEach(n => { const card = document.createElement('div'), pair = document.createElement('div'), w = weak.get(n); card.className = 'kb-study-card'; pair.className = 'kb-study-pair'; pair.setAttribute('aria-hidden', 'true'); if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', `<p class="kb-weak-tag"><b>${say('苦手札', 'Weak card')}</b>${note ? note(w.ok, w.recent) : ''}</p>`); } const q = document.createElement('div'), a = document.createElement('div'); q.className = 'kb-sfuda kb-skami'; q.style.setProperty('--n', longest(kamiLines(n))); q.innerHTML = `<p>${kamiHTML(n)}</p>`; a.className = 'karuta_card kb-sfuda'; a.innerHTML = '<p></p>'; tori(a.firstChild, n); if (REV()) pair.append(q, a); else pair.append(a, q); card.appendChild(pair); card.insertAdjacentHTML('beforeend', `<p class="kb-study-uta" lang="ja"><span>${kanaKamiHTML(n)}</span>　<span>${kanaShimo(n)}</span></p>${EN && songOf(n).modern_en ? `<p class="kb-study-en">${songOf(n).modern_en}</p>` : ''}<p class="kb-study-poet"><a href="${poemPage(n)}" target="_blank" rel="noopener">${noOf(n)}</a></p>`); list.appendChild(card); });
}
$('kb-study-btn').addEventListener('click', () => { initAudio(); SND.select(); $('kb-study-note').textContent = T.note[opt.dir]; renderStudy(); $('kb-swap-msg').textContent = ''; document.documentElement.style.overflow = 'hidden'; $('kb-study').showModal(); $('kb-study-body').scrollTop = 0; });
$('kb-swap').addEventListener('click', () => { const n = D().set; opt.sets[opt.diff] = newSet(n, setNow()); opt.left[opt.diff] = []; save(); renderStudy(); $('kb-study-body').scrollTop = 0; SND.select(); const m = $('kb-swap-msg'); m.textContent = ''; setTimeout(() => { m.textContent = say(`別の${n}首に入れ替えました。`, `Switched to ${n} different poems.`); }, 80); });
$('kb-study-close').addEventListener('click', () => $('kb-study').close()); $('kb-study-start').addEventListener('click', () => { $('kb-study').close(); startGame(); }); $('kb-study').addEventListener('click', e => { if (e.target === $('kb-study')) $('kb-study').close(); }); $('kb-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; });

showStart(); $('kb-load').textContent = say('歌を読み込み中…', 'Loading poems…');
loadData().then(() => { $('kb-start').disabled = $('kb-study-btn').disabled = false; $('kb-load').textContent = ''; }).catch(e => { console.error(e); $('kb-load').textContent = say('歌のデータを読み込めませんでした。ページを読み込み直してください。', 'Could not load the poems. Please reload the page.'); });
if (DEBUG) window.KB = { FX, cutSqueaks, bufs, get thumps() { return thumps; }, get amb() { return amb; }, game, opt, C, get scene() { return scene; }, get asking() { return asking; }, get timer() { return timer; }, get tac() { return tacWait; }, get review() { return reviewWait; }, answer(ok) { if (!asking) return false; const l = [...$('kb-choices').children].map(b => Number(b.dataset.n)); pick(ok ? asking.correct : l.find(n => n !== asking.correct)); return true; }, tactic(k) { if (!tacWait) return false; tacWait.choose(k); tacWait.go(); return true; }, closeReview, tipEnd: () => tipEnd && tipEnd() };
