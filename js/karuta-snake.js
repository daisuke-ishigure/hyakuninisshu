/* 百人一首 蛇使いゲーム（karuta-snake.html）の画面・音・出題・試合の流れ。
   ほかのファイル：ルールと出題 js/karuta-snake-core.js、3D js/karuta-snake-scene.js、歌に合わせた演出 js/karuta-snake-fx.js、蛇 js/karuta-snake-cobra.js、蛇使い js/karuta-snake-charmer.js。歌は js/hyakunin.json。
   出題する20首（opt.set）は、始める前に決めて保存する。予習・本番・まちがいの札・再挑戦は、すべてこの20首だけを使う。変わるのは「別の20首」を選んだときだけ（まだ見ても遊んでもいない20首は、難易度を変えたときに選び直す）。
   苦手札の記録は、ほかのゲームと共通の js/karuta-analysis.js（record・weakList）だけを使う。最後まで遊ぶと記録する。すぐあとの再挑戦は、答えを見たばかりなので記録しない。
   曲は sound/snake_chamber.mp3（76拍/分）。beat() がいまの拍を返し、蛇のダンスは、これに合わせて動く。?debug で window.SN（テスト用）、?debug&fast=4 で時間を4倍速にできる。 */
import * as C from './karuta-snake-core.js?20270101-02';
import { createScene } from './karuta-snake-scene.js?20270101-02';
import { wireQuit, closeQuit, quitOpen } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';

const $ = id => document.getElementById(id), params = new URLSearchParams(location.search), DEBUG = params.has('debug'), SPEED = DEBUG ? Math.max(.1, Number(params.get('fast')) || 1) : 1, REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches), CANCEL = Symbol('cancel');

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'karuta-snake-opt', REC_KEY = 'karuta-snake-record', DANCE_KEY = 'karuta-snake-dances', HAP_KEY = 'karuta-snake-haps', VOLS = ['off', 'low', 'mid', 'high'];
const DEF = { me: 'panda', diff: 'easy', bgm: 'mid', se: 'mid' }, VALUES = { me: ['panda', 'lion'], diff: Object.keys(C.LEVELS), bgm: VOLS, se: VOLS };
const readJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' && Array.isArray(v) === Array.isArray(d) ? v : d; } catch (e) { return d; } }, saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } };
const opt = { ...DEF, ...readJSON(OPT_KEY, {}) }; Object.keys(VALUES).forEach(k => { if (!VALUES[k].includes(opt[k])) opt[k] = DEF[k]; }); const save = () => saveJSON(OPT_KEY, opt), L = () => C.LEVELS[opt.diff];
let haps = readJSON(HAP_KEY, []).filter(k => C.HAPS[k]), dances = readJSON(DANCE_KEY, []).filter(k => C.DANCES[k]);
const HINT = { easy: '上の句を全部見せます。1首20秒。決まり字の短い、覚えやすい歌が出やすくなります。', normal: '上の句を全部見せます。1首10秒。速く答えるほど、点の差が大きくなります。', hard: '上の句が1文字ずつ出ます。1首8秒。全部出る前に答えてもかまいません。' };

/* ── 歌のデータ ── */
let SONGS = null; const songOf = n => SONGS[n - 1], plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
async function loadData() { const r = await fetch('js/hyakunin.json?20261212-01'); if (!r.ok) throw new Error(r.status); const d = await r.json(); SONGS = C.ALL.map(n => { const s = d[String(n)]; return { n, ls: s.yomihuda.split('<br>'), torihuda: s.torihuda, kimariji: s.kimariji || '', name: plain(s.name) }; }); }
const kami = n => songOf(n).ls.slice(0, 3), shimo = n => songOf(n).ls.slice(3), spans = ls => ls.map(l => `<span>${l}</span>`).join('　');
function kamiHTML(n) { let k = [...songOf(n).kimariji].length; return kami(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return `<span>${m ? `<i class="sn-kmr">${cs.slice(0, m).join('')}</i>` : ''}${cs.slice(m).join('')}</span>`; }).join('　'); }
const face = (p, n) => { const t = songOf(n).torihuda; if (window.FudaFace) window.FudaFace.render(p, t, { vcenter: true, big: true }); else p.innerHTML = t; }, fit = el => { if (window.FudaFace) window.FudaFace.fit(el); };

/* ── 出題する20首 ── */
const KA = () => window.KarutaAnalysis, weakNums = () => { const k = KA(); return k && k.weakList ? k.weakList().map(x => Number(x.n)).filter(n => C.ALL.includes(n)) : []; };
opt.recent = Array.isArray(opt.recent) ? opt.recent.filter(n => C.ALL.includes(n)).slice(0, C.SET * 2) : [];
function newSet() { const now = C.validSet(opt.set) ? opt.set : []; if (opt.played) opt.recent = [...now, ...opt.recent].slice(0, C.SET * 2); opt.set = C.pickSet({ weak: weakNums(), recent: opt.recent, now, short: L().short, kimariji: n => [...songOf(n).kimariji].length }); opt.setDiff = opt.diff; opt.seen = opt.played = false; save(); }

/* ── 時計（タブを離れている間・確認を出している間は止まる） ── */
let pausedAt = null, pausedTotal = 0; const gnow = () => ((pausedAt ?? performance.now()) - pausedTotal) * SPEED, pause = () => { if (pausedAt == null) pausedAt = performance.now(); if (ac) ac.suspend(); }, resume = () => { if (pausedAt != null) pausedTotal += performance.now() - pausedAt; pausedAt = null; if (ac) ac.resume(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else if (!quitOpen()) resume(); });

/* ── 音 ── 曲：曲 → 低い音だけにするフィルター → 音量。効果音：別の音量 */
const BGM = { off: 0, low: .16, mid: .36, high: .7 }, SE = { off: 0, low: .25, mid: .55, high: 1 }; let ac = null, bus = null, muffle = null, seBus = null, noiseBuf = null, files = null;
function initAudio() {
  if (!ac) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ac = new AC(); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 8; lim.attack.value = .004; lim.connect(ac.destination); bus = ac.createGain(); seBus = ac.createGain(); muffle = ac.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 18000; muffle.connect(bus); bus.connect(lim); seBus.connect(lim); noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  if (ac.state !== 'running') ac.resume(); volume(); loadMusic();
  if (!files) { files = {}; ['applause', 'big-applause'].forEach(f => fetch(`sound/${f}.mp3?20261229-01`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => ac.decodeAudioData(a)).then(b => { files[f] = b; }).catch(() => { })); }
}
function volume() { if (!ac) return; bus.gain.setTargetAtTime(BGM[opt.bgm], ac.currentTime, .05); seBus.gain.setTargetAtTime(SE[opt.se], ac.currentTime, .02); }
/* 曲：BEAT … 1拍の秒数、HEAD … 曲の頭から最初の拍まで、LOOP … この拍数でくり返す（曲の終わりが静かに消えるところで、拍をそろえて頭から弾き直す） */
const BEAT = 60 / 76.02, HEAD = .51, LOOP = 172; let music = null, loading = null, play = null, base = { b: 0, t: 0 };
const decode = async a => { try { return await new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 32000, 32000).decodeAudioData(a.slice(0)); } catch (e) { return ac.decodeAudioData(a); } };   // 長い曲なので、少し細かさを落としてメモリーを節約する
function loadMusic() { if (!loading) loading = fetch('sound/snake_chamber.mp3?20270101-01').then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(decode).then(b => { music = b; if (looping) startMusic(); }).catch(() => { loading = null; }); return loading; }
const beat = () => (play ? play.b + (ac.currentTime - ((ac.outputLatency || 0)) - play.t) / BEAT : base.b + (gnow() - base.t) / 1000 / BEAT) * 1;
function startMusic() { if (!music || !ac || play) return; const b = beat(), to = Math.ceil(b / 4 + .2) * 4, t = ac.currentTime + (to - b) * BEAT; play = { b: to, t, next: t - HEAD, src: [], tab: Math.ceil(b * 2) / 2 }; feed(); }
function feed() {   // 次のくり返しを、前もって予約する。3連続からは、太鼓（タブラ）が加わる
  if (!play) return; while (play.next < ac.currentTime + 3) { const s = ac.createBufferSource(); s.buffer = music; s.connect(muffle); s.start(Math.max(ac.currentTime, play.next), Math.max(0, ac.currentTime - play.next)); play.src.push(s); if (play.src.length > 2) play.src.shift(); play.next += LOOP * BEAT; }
  const b = play.b + (ac.currentTime - play.t) / BEAT; if (play.tab < b) play.tab = Math.ceil(b * 4) / 4; while (play.tab < b + .4) { const k = drum(), q = ((play.tab % 2) + 2) % 2, at = play.t + (play.tab - play.b) * BEAT; if (k && at > ac.currentTime) tabla(q, at, k); play.tab += .25; }
}
function stopMusic() { if (play) play.src.forEach(s => { try { s.stop(); } catch (e) { /* もう止まっている */ } }); base = { b: 0, t: gnow() }; play = null; }
const drum = () => (!game.live || game.hiding ? 0 : game.streak >= 10 ? 3 : game.streak >= 5 ? 2 : game.streak >= 3 ? 1 : 0);
function tabla(q, at, k) { const hit = (f0, f1, d, v) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + d * .6); g.gain.setValueAtTime(v, at); g.gain.exponentialRampToValueAtTime(.001, at + d); o.connect(g); g.connect(bus); o.start(at); o.stop(at + d + .02); }; if (q === 0 || q === 1.25) hit(190, 78, .3, .75); if ([.5, 1, 1.5].includes(q) || (k > 1 && [.75, 1.75].includes(q))) hit(410, 330, .13, .3); if (k > 2 && [.25, .75, 1.25].includes(q)) hit(620, 540, .07, .22); if (k > 1 && (q === .5 || q === 1.5)) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = 7000; g.gain.setValueAtTime(.16, at); g.gain.exponentialRampToValueAtTime(.001, at + .09); s.connect(f); f.connect(g); g.connect(bus); s.start(at); s.stop(at + .1); } }
const muffled = on => { if (ac) muffle.frequency.setTargetAtTime(on ? 420 : 18000, ac.currentTime, on ? .05 : .25); };
const soundOn = () => ac && opt.se !== 'off' && !document.hidden;
function playFile(f, vol = .5) { if (!soundOn() || !files || !files[f]) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = files[f]; g.gain.value = vol; s.connect(g); g.connect(seBus); s.start(); }
/* 笛（プーンギ）の音：鼻にかかった、少しふるえる音。to … すべっていく先の高さ */
function pungi(freq, at, dur, { vol = .2, to = null, vib = 14, rate = 7 } = {}) { if (!soundOn()) return; const t = ac.currentTime + at, g = ac.createGain(), f = ac.createBiquadFilter(), lfo = ac.createOscillator(), lg = ac.createGain(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = .9; lfo.frequency.value = rate; lg.gain.value = vib; lfo.connect(lg); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .018); g.gain.setValueAtTime(vol, t + dur * .75); g.gain.linearRampToValueAtTime(0, t + dur); [[1, 'sawtooth'], [1.004, 'square'], [.5, 'sawtooth']].forEach(([k, type]) => { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq * k, t); if (to) o.frequency.exponentialRampToValueAtTime(to * k, t + dur); lg.connect(o.detune); o.connect(f); o.start(t); o.stop(t + dur + .02); }); lfo.start(t); lfo.stop(t + dur + .02); f.connect(g); g.connect(seBus); }
function tone(freq, dur, { type = 'triangle', vol = .2, at = 0, to = null } = {}) { if (!soundOn()) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g); g.connect(seBus); o.start(t); o.stop(t + dur + .02); }
function noise(dur, { vol = .3, at = 0, freq = 900, q = .8 } = {}) { if (!soundOn()) return; const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(f); f.connect(g); g.connect(seBus); s.start(t); s.stop(t + dur + .02); }
const D5 = 587.33, SND = {
  select: () => tone(1175, .07, { vol: .14 }), tick: () => tone(1760, .04, { vol: .12 }), ok: s => { const up = Math.min(3, Math.floor(s / 3)), k = [1, 1.122, 1.189, 1.335][up]; [440, 554.37, D5, 698.46, 880].slice(s > 1 ? 0 : 2).forEach((f, i) => pungi(f * k, i * .075, i === (s > 1 ? 4 : 2) ? .26 : .085)); [1174.66, 1760].forEach((f, i) => tone(f, .4, { vol: .1, at: .1 + i * .08 })); },
  ng: () => { pungi(D5, 0, .2, { vib: 60, rate: 22 }); pungi(D5 * .97, .2, .62, { to: 150, vib: 130, rate: 11, vol: .24 }); tone(210, .28, { at: .8, to: 480, vol: .24 }); }, thump: () => { noise(.12, { vol: .8, freq: 240 }); tone(120, .16, { vol: .4, to: 60, type: 'sine' }); noise(.07, { vol: .3, freq: 1600, at: .09 }); }, late: () => { pungi(D5 * .75, 0, .75, { to: 180, vib: 50, rate: 6 }); },
  kaze: () => { noise(1.5, { vol: .3, freq: 620, q: 1.4 }); noise(1, { vol: .16, freq: 1300, q: 2, at: .3 }); }, nami: () => { noise(1.1, { vol: .34, freq: 480, q: .5 }); noise(1.3, { vol: .2, freq: 1900, q: .4, at: .35 }); }, tori: () => { [0, .2, .55, .72].forEach(at => tone(2300, .1, { type: 'sine', vol: .13, at, to: 3100 })); }, suzu: () => { [1760, 2349, 2637].forEach((f, i) => tone(f, .9, { type: 'sine', vol: .075, at: .25 + i * .12 })); },
  haku: () => { tone(330, .3, { to: 520, vol: .16, type: 'sine' }); tone(380, .35, { to: 700, vol: .18, type: 'sine', at: .55 }); noise(.45, { vol: 1, freq: 1700, q: .5, at: 1.27 }); tone(520, .25, { to: 120, vol: .35, at: 1.27 }); }, nusumu: () => { [440, 494, 523, 494].forEach((f, i) => pungi(f, .1 + i * .13, .1, { vol: .16 })); tone(300, .35, { to: 1100, vol: .2, at: .5 }); }, tada: () => { [440, 554.37, 659.25, 880].forEach((f, i) => pungi(f, .55 + i * .09, i === 3 ? .5 : .1, { vol: .2 })); }, kara: () => { pungi(D5, 0, .5, { to: 300, vib: 120, rate: 14 }); [0, .16, .32].forEach(at => tone(240 + at * 500, .14, { at: .5 + at, vol: .2, to: 180 })); }, kin: () => { [1174.66, 1479.98, 1760, 2349.32, 2959.96].forEach((f, i) => tone(f, .8, { type: 'sine', vol: .12, at: i * .08 })); },
  pop: () => { tone(300, .16, { to: 900, vol: .22 }); noise(.1, { vol: .25, freq: 1300 }); }, special: () => { [440, 554.37, D5, 698.46, 880, 1108.73, 1174.66].forEach((f, i) => pungi(f, i * .065, i === 6 ? .6 : .08, { vol: .22 })); tone(98, .7, { type: 'sine', vol: .7, to: 49 }); noise(1, { vol: .22, freq: 6500, q: .4 }); },
};
const buzz = p => { try { if (navigator.vibrate && opt.se !== 'off') navigator.vibrate(p); } catch (e) { /* 振動がなくても遊べる */ } };

/* ── 待つ（やめると CANCEL で止まる） ── */
let run = 0, tapped = false; const waits = new Set(); function until(f) { const tok = run; return new Promise(res => waits.add({ f, res, tok })).then(() => { if (tok !== run) throw CANCEL; }); }
const wait = ms => { const t0 = gnow(); return until(() => gnow() - t0 >= ms); }, waitTap = (ms, min = 400) => { const t0 = gnow(); tapped = false; return until(() => { const t = gnow() - t0; if (t < min) tapped = false; return tapped || t >= ms; }); };
function stepWaits() { for (const w of [...waits]) if (w.tok !== run || w.f()) { waits.delete(w); w.res(); } } const quiet = p => p.catch(e => { if (e !== CANCEL) throw e; });

/* ── 画面の大きさ ── 縦長：上に上の句、まん中に3D、下に札。横長：左に3D、右に上の句と札 */
let scene = null; const view = { to: null, cur: null };
function layout() {
  const sec = $('game-section'), W = sec.clientWidth || innerWidth, H = sec.clientHeight || innerHeight, top = $('sn-top').offsetHeight + 10, side = W / H > 1.12 && W >= 520, low = H < 480; sec.classList.toggle('side', side); sec.classList.toggle('low', low);
  const pw = side ? Math.min(600, Math.max(280, W * (low ? .5 : .46))) : W, GAP = low ? 6 : 8, inW = pw - (side ? 28 : 16) - GAP * 2, css = (k, v) => sec.style.setProperty(k, `${Math.round(v)}px`); css('--pw', pw); css('--gap', GAP); css('--top', top);
  const qH = $('sn-ask').offsetHeight; css('--askh', qH + 4); const cw = Math.min(inW / 3, (side ? H - top - qH - (low ? 66 : 110) : H * .27) * 312 / 438, 190); css('--cw', Math.floor(cw)); fit($('sn-choices')); const ph = $('sn-quiz').offsetHeight;
  view.H = H + gv.ext(); view.to = !open ? { x: 0, y: top, w: W, h: H - top } : side ? { x: 0, y: top, w: W - pw - 6, h: H - top } : { x: 0, y: top + qH, w: W, h: Math.max(110, H - top - qH - ph - 4) }; if (!view.cur) view.cur = { ...view.to }; if (scene) scene.size(W, view.H); ['x', 'y', 'w', 'h'].forEach(k => css(`--v${k}`, view.to[k]));
}
let open = false; function panel(on) { open = on; $('sn-quiz').classList.toggle('away', !on); $('sn-ask').classList.toggle('away', !on); layout(); }
const gv = gameViewport({ relayout: () => relayout(), bg: '#1a0f42', canvas: '#sn-canvas', panels: { '#sn-quiz': '#2a1550' }, fills: ['#sn-result'] }), relayout = () => { gv.sync(); if (document.body.classList.contains('game-active')) layout(); };

/* ── 文字の演出 ── */
const text = (id, s) => { const el = $(id); if (el.dataset.t !== s) { el.dataset.t = s; el.innerHTML = s; } }, again = (el, cls = 'pop') => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
let callEnd = 0; function call(big, sub = '', ms = 1500, cls = '') { const el = $('sn-call'); el.className = cls; el.innerHTML = `<div class="big">${big}</div>${sub ? `<div class="sub">${sub}</div>` : ''}`; const b = el.firstChild, max = view.to.w * .94; if (b.scrollWidth > max) b.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(b).fontSize) * max / b.scrollWidth)}px`; callEnd = gnow() + ms; } const uncall = () => { callEnd = 0; $('sn-call').innerHTML = ''; };
let sayEnd = 0; function say(t, ms = 1600) { const el = $('sn-say'); el.firstChild.textContent = t; again(el); sayEnd = gnow() + ms; }
const TALK = { ok: ['いい音！', 'その調子〜', 'ノッてきた！', 'くねくね〜♪', 'もっと吹いて！', '体が勝手に！', 'ごきげん♪', 'さすが！'], hot: ['とまらない〜！', '最高のしらべ！', 'フゥ〜！', 'もっともっと！', 'しっぽまで熱い！'], ng: ['ええっ？', 'いまの音なに？', 'びっくりした…', 'ずっこけた〜', 'あれれ？'], hide: ['カゴに帰ります', 'ちょっと休けい', 'そ〜っ…', 'のぞき見中'], back: ['出てきたよ！', 'やっぱり踊る！', 'その音を待ってた！'], late: ['まだかな〜', 'ねむくなってきた'], perfect: ['伝説の笛だ〜！'], kushami: ['ハッ…ハッ…'], turban: ['似合う？'], karamari: ['ほどいて〜'], kin: ['まぶしい？'], start: ['なんの音かな？'] }, bags = {}, line = k => { if (!bags[k] || !bags[k].length) bags[k] = C.shuffle(TALK[k]); return bags[k].pop(); };

/* ── 1回のようす ── */
const game = { live: false }; let asking = null, looping = false, lastTick = 0, dance = null, lastDance = '';
function hud() { text('sn-count', `<b>${Math.min(game.i + 1, game.qs.length)}</b>／${game.qs.length}首`); text('sn-score', `<b>${game.score}</b>点`); const s = $('sn-streak'), h = game.streak >= 2 ? `<b>${game.streak}</b>連続` : ''; if (s.dataset.t !== h) { text('sn-streak', h); again(s); } const m = Math.round(C.clamp(game.mood, 0, 1) * 5); text('sn-mood', `<small>きげん</small>${'<i class="on">♥</i>'.repeat(m)}${'<i>♥</i>'.repeat(5 - m)}`); }
function act(name, mix = .28) { scene.cobra.act(name, Math.floor(beat()), mix); }
function doDance(k) { dance = { k, end: Math.floor(beat()) + C.DANCES[k].hold }; lastDance = k; act(k); if (!dances.includes(k)) { dances.push(k); saveJSON(DANCE_KEY, dances); game.newDances.push(k); return true; } return false; }
const calm = () => { scene.St.wild = game.streak >= 10 ? 1 : game.streak >= 5 ? .75 : game.streak >= 3 ? .45 : .1 + game.mood * .2; };

function showAsk(q) {
  const box = $('sn-kami'); box.innerHTML = kami(q.n).map(l => `<span>${[...l].map(c => `<b>${c}</b>`).join('')}</span>`).join(''); const cs = [...box.querySelectorAll('b')], step = L().step; if (step) cs.forEach(c => { c.style.visibility = 'hidden'; }); box.setAttribute('aria-label', step ? '' : kami(q.n).join('、')); $('sn-shimo').innerHTML = ''; $('sn-msg').innerHTML = '続きの札は？';
  const wrap = $('sn-choices'); wrap.innerHTML = ''; q.cards.forEach((n, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sn-choice karuta_card'; b.dataset.n = n; b.innerHTML = '<p></p>'; b.setAttribute('aria-label', `${i + 1}：${shimo(n).join('、')}`); face(b.querySelector('p'), n); b.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); pick(n); }); b.addEventListener('click', () => pick(n)); wrap.appendChild(b); }); return cs;
}
const pick = n => { if (asking && asking.done == null && pausedAt == null) { asking.done = n; asking.at = gnow(); } };
function stepAsk() {
  const lim = L().limit, a = asking; if (!a) return; const sec = (gnow() - a.t0) / 1000, left = Math.max(0, lim - sec); $('sn-bar').style.setProperty('--p', 1 - left / lim); $('sn-bar').classList.toggle('s1', left < 3); text('sn-timer', `${left.toFixed(1)}`); const s = Math.ceil(left); if (s <= 3 && s > 0 && s !== lastTick) SND.tick(); lastTick = s; if (L().step) for (; a.k < a.cs.length && sec >= a.k * L().step; a.k++) a.cs[a.k].style.visibility = '';
}
/* 歌に合わせた演出と、短冊（「紅葉の歌」など）。次の歌が始まるときに消す */
function poemScene(n) { const k = C.sceneOf(n), p = C.PLUS[n], el = $('sn-theme'); scene.fx.show(p ? [k, p] : [k]); const s = C.SCENES[k].label; el.innerHTML = s ? `<b>${s}</b>の歌` : ''; el.classList.toggle('on', !!s); const f = { kaze: 'kaze', kusa: 'kaze', nami: 'nami', kawa: 'nami', taki: 'nami', tori: 'tori' }[k] || 'suzu'; SND[f](); }
const endScene = () => { scene.fx.show([]); $('sn-theme').classList.remove('on'); };
/* ハプニング：まれに起きる。画面をさわると、すぐ元にもどる */
const HAP_CALL = { kushami: ['ハックション！', 1280], turban: ['ターバンどろぼう！', 900], nakami: ['あれ？ 中身がちがう！', 800], karamari: ['からまった！', 250], kin: ['金の蛇！', 100] };
async function happen(k) {
  const H = C.HAPS[k], [t, at] = HAP_CALL[k], fresh = !haps.includes(k); game.haps++; game.lastHap = k; dance = null; if (fresh) { haps.push(k); saveJSON(HAP_KEY, haps); game.newHaps.push(k); } uncall(); sayEnd = 0; scene.view(k === 'kushami' || k === 'kin' ? 'dance' : 'play'); scene.hapStart(k, beat()); SND[{ kushami: 'haku', turban: 'nusumu', nakami: 'tada', karamari: 'kara', kin: 'kin' }[k]](); if (k === 'kushami' || k === 'karamari') say(line(k), k === 'kushami' ? 1200 : 2400); const t0 = gnow(); tapped = false; try {
    await waitTap(at, 300); if (!tapped) { call(t, fresh ? 'はじめて見た！' : '', H.sec * 1000 - at - 300, 'hap'); if (k === 'kushami') buzz([20, 30, 80]); if (k === 'turban' || k === 'kin') say(line(k), 2000); await waitTap(H.sec * 1000 - (gnow() - t0), 250); }
  } finally { scene.hapEnd(); } sayEnd = 0; uncall(); act('idle', k === 'nakami' ? .6 : .45);
}
async function question(q) {
  endScene();
  hud(); const cs = showAsk(q); if (!open) panel(true); else layout(); again($('sn-ask'), 'in'); again($('sn-choices'), 'in'); if (!dance) { act('idle', .5); scene.view('play'); } await wait(220);
  const a = asking = { q, cs, k: 0, t0: gnow(), done: null, at: 0 }, lim = L().limit; lastTick = 0; let bored = false; await until(() => { if (!bored && gnow() - a.t0 > lim * 600) { bored = true; if (!dance && lim > 9) say(line('late')); } return a.done != null || gnow() - a.t0 >= lim * 1000; }); asking = null;
  const late = a.done == null, ok = a.done === q.n, sec = Math.min(lim, ((late ? gnow() : a.at) - a.t0) / 1000); cs.forEach(c => { c.style.visibility = ''; }); $('sn-shimo').innerHTML = shimo(q.n).map(l => `<span>${l}</span>`).join(''); again($('sn-shimo'));
  $('sn-choices').querySelectorAll('.sn-choice').forEach(b => { const v = Number(b.dataset.n); b.disabled = true; if (v === q.n) { b.classList.add('ok'); b.insertAdjacentHTML('beforeend', `<span class="sn-stamp">${ok ? '正解' : '正解はこれ'}</span>`); } else b.classList.add(v === a.done ? 'ng' : 'dim'); });
  game.answers.push({ n: q.n, ok, sec, late }); if (ok) await right(sec); else await wrong(late);
}
async function right(sec) {
  const back = game.hiding; game.hiding = false; game.miss = 0; game.streak++; game.best = Math.max(game.best, game.streak); game.mood = C.mood.ok(game.mood); const pt = C.points(L(), sec, game.streak); game.score += pt; muffled(false); hud(); SND.ok(game.streak); buzz(30); calm(); scene.St.sad = 0; scene.St.play = 1;
  $('sn-msg').innerHTML = `<b class="ok">正解！</b>　${sec.toFixed(1)}秒　<b class="pt">＋${pt}点</b>`; const sp = C.specialAt(game.streak), k = sp || C.pickDance(game.mood, dances, lastDance), fresh = doDance(k), name = C.DANCES[k].name; if (back) SND.pop();
  poemScene(game.qs[game.i].n); if (sp) { SND.special(); scene.view(sp === 'heart' ? 'dance' : 'wide'); scene.burst(90, null, 1.2); scene.petals(70); scene.shake(.07); buzz([40, 30, 90]); playFile('applause', .5); call(name, `${game.streak}連続正解！`, 3200, 'sp'); if (sp !== 'heart') { scene.St.party = 1; scene.kidsOut(true, Math.floor(beat())); scene.St.joy = sp === 'jump' ? 1 : 0; } await waitTap(C.DANCES[k].hold * BEAT * 1000 * .92, 900); scene.St.party = 0; scene.St.joy = 0; if (sp !== 'heart') scene.kidsOut(false, beat()); uncall(); scene.view('play'); return; }
  scene.view('dance'); scene.burst(game.streak >= 3 ? 34 : 18); if (game.streak === 3) call('3連続！', '太鼓が加わった', 1400); else call(name, fresh ? '新しいダンス！' : '', 1300, 'name'); if (fresh || Math.random() < .6) say(line(back ? 'back' : game.streak >= 5 ? 'hot' : 'ok')); await waitTap(2300, 350);
  const h = game.retry ? null : C.pickHap({ i: game.i, count: game.haps, special: sp, seen: haps, last: game.lastHap }); if (h) await happen(h);
}
async function wrong(late) {
  game.streak = 0; game.miss++; game.mood = C.mood.ng(game.mood); dance = null; hud(); late ? SND.late() : SND.ng(); buzz([30, 40, 30]); muffled(true); scene.St.play = 0; scene.St.sad = 1; calm(); $('sn-msg').innerHTML = `<b class="ng">${late ? '時間切れ' : 'ざんねん'}</b>　続きは「${shimo(game.qs[game.i].n)[0]}…」`;
  const hide = game.miss >= 2 || (!late && Math.random() < .4); act(late ? 'tilt' : 'shock', .12); say(line(late ? 'late' : 'ng'), 1500); const t0 = gnow(); await waitTap(late ? 1300 : 800, 500); if (tapped) { muffled(false); scene.St.sad = 0; scene.St.play = 1; if (hide) { game.hiding = true; act('hide', .15); } else act('idle', .4); return; }
  if (hide) { game.hiding = true; act('hide', .1); scene.view('hide'); setTimeout(() => { if (game.hiding && looping) { SND.thump(); scene.thump(); } }, 330 / SPEED); say(line('hide'), 1700); } else act('tilt', .3);
  await waitTap(2900 - (gnow() - t0), 200); muffled(false); scene.St.sad = 0; scene.St.play = 1; if (!hide) act('idle', .4);
}
async function match(retry = null) {
  run++; stepWaits(); uncall(); sayEnd = 0; $('sn-say').classList.remove('pop'); const set = [...opt.set], nums = retry ? [...retry] : set.slice(0, L().count); Object.assign(game, { live: true, retry: !!retry, set, qs: C.makeQuiz(nums, set), i: 0, score: 0, streak: 0, best: 0, miss: 0, mood: C.mood.start, hiding: false, answers: [], newDances: [], newHaps: [], haps: 0 }); $('sn-theme').classList.remove('on'); asking = null; dance = null; opt.seen = true; save(); $('sn-result').classList.add('hidden'); hud(); open = false; $('sn-quiz').classList.add('away'); $('sn-ask').classList.add('away'); layout(); view.cur = { ...view.to };
  scene.setup(opt.me, beat()); muffled(false); scene.view('intro', true); await wait(500); scene.St.play = 1; call(retry ? 'もう一度ちょうせん' : '笛を吹くと…', retry ? `まちがえた${nums.length}首` : '蛇を踊らせよう！', 2200, 'name'); await waitTap(900, 200); scene.lid(false); SND.pop(); await wait(260); act('idle', .8); say(line('start'), 1500); scene.burst(20, null, .6); await waitTap(1500, 300); uncall();
  for (; game.i < game.qs.length; game.i++) await question(game.qs[game.i]);
  await finish();
}
async function finish() {
  endScene(); const n = game.answers.length, ok = game.answers.filter(a => a.ok).length, all = ok === n; game.i = n - 1; panel(false); game.hiding = false; uncall(); if (all && !game.retry) game.score += C.PERFECT; hud();
  if (all) { SND.special(); playFile('big-applause', .7); buzz([60, 40, 60, 40, 140]); doDance('legend'); scene.view('wide'); Object.assign(scene.St, { wild: 1, party: 1, joy: 1 }); scene.kidsOut(true, Math.floor(beat())); scene.burst(120, null, 1.3); scene.petals(90); call('全問正解！', game.retry ? '全部、覚えられた！' : `伝説の舞　＋${C.PERFECT}点`, 4200, 'sp'); say(line('perfect'), 2200); for (let i = 0; i < 3; i++) { await waitTap(3000, 1500); if (tapped) break; scene.burst(60); scene.petals(50); } }
  else { playFile('applause', .5); doDance(C.pickDance(game.mood, dances, lastDance)); scene.view('dance'); scene.St.joy = 1; scene.burst(50); call('おしまい！', `${n}首中${ok}首 正解`, 2400); await waitTap(2600, 900); }
  uncall(); record(); showResult(); game.live = false; scene.St.party = 0; scene.St.joy = 0;
}

/* ── 記録と結果 ── */
function record() {
  game.newBest = false; if (game.retry) return; opt.played = true; save(); const A = game.answers, ka = KA(); if (ka && ka.record && A.length) ka.record({ took: A.filter(a => a.ok).map(a => a.n), lost: A.filter(a => !a.ok).map(a => a.n) });   // 苦手札：ほかのゲームと共通
  const rec = readJSON(REC_KEY, {}), b = rec[opt.diff] || { score: 0, ok: 0, streak: 0, play: 0, perfect: 0 }, ok = A.filter(a => a.ok).length; game.newBest = b.play > 0 && game.score > b.score; rec[opt.diff] = { score: Math.max(b.score, game.score), ok: Math.max(b.ok, ok), streak: Math.max(b.streak, game.best), play: b.play + 1, perfect: b.perfect + (ok === A.length ? 1 : 0) }; saveJSON(REC_KEY, rec);
}
const recText = () => { const b = readJSON(REC_KEY, {})[opt.diff]; return b ? `${L().name}：最高<b>${b.score}</b>点　最高正解<b>${b.ok}</b>首　最長<b>${b.streak}</b>連続` : `${L().name}：まだ記録がありません`; };
const songItem = n => `<li><a href="${n}.html" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${n}番　${songOf(n).name}</small><span class="uta" lang="ja">${kamiHTML(n)}<br>${spans(shimo(n))}</span></span></a></li>`;
const danceHTML = () => `<p class="sn-dances">${Object.entries(C.DANCES).map(([k, d]) => `<span class="${dances.includes(k) ? 'got' : ''}${game.newDances && game.newDances.includes(k) ? ' new' : ''}">${dances.includes(k) ? d.name : `？<small>${d.how || 'きげんがよいと見られる'}</small>`}</span>`).join('')}</p>`;
function showResult() {
  const A = game.answers, ok = A.filter(a => a.ok), miss = A.filter(a => !a.ok).map(a => a.n), T = C.titleOf(ok.length / A.length), avg = A.reduce((s, a) => s + a.sec, 0) / A.length, fast = [...ok].sort((a, b) => a.sec - b.sec)[0]; game.missed = miss; $('sn-result-title').textContent = game.retry ? '再挑戦の結果' : '今回の成績';
  $('sn-result-body').innerHTML = `${game.retry ? `<p class="sn-outcome">${miss.length ? `${A.length}首中${ok.length}首 正解` : '全部、覚えられた！'}</p>` : `<p class="sn-outcome"><small>あなたの称号</small>${T.name}<small>${T.text}</small></p>`}
    <div class="sn-stats">${[['得点', `${game.score}点`], ['正解', `${ok.length}首`], ['不正解', `${miss.length}首`], ['正解率', `${Math.round(ok.length / A.length * 100)}%`], ['答えの速さ', `平均${avg.toFixed(1)}秒`], ['最長の連続正解', `${game.best}首`]].map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`).join('')}</div><p class="sn-rec">${game.retry ? '再挑戦は、成績と苦手札の記録に入りません。' : `${game.newBest ? '最高得点を更新しました。<br>' : ''}${recText()}`}</p>
    <h3 class="sn-sub">${miss.length ? `まちがえた歌（${miss.length}首）` : 'まちがえた歌はありません'}</h3>${miss.length ? `<ul class="sn-missed">${miss.map(songItem).join('')}</ul>` : ''}${fast ? `<h3 class="sn-sub">いちばん速く答えた歌（${fast.sec.toFixed(1)}秒）</h3><ul class="sn-missed">${songItem(fast.n)}</ul>` : ''}
    <h3 class="sn-sub">蛇のダンスコレクション（${dances.length}／${Object.keys(C.DANCES).length}）</h3>${danceHTML()}
    <h3 class="sn-sub">見つけたハプニング（${haps.length}／${Object.keys(C.HAPS).length}）</h3><p class="sn-dances">${Object.entries(C.HAPS).map(([k, d]) => haps.includes(k) ? `<span class="got${game.newHaps.includes(k) ? ' new' : ''}">${d.name}</span>` : '<span>？<small>まれに起きる</small></span>').join('')}</p>`;
  const ka = KA(), box = document.createElement('div'); $('sn-result-body').appendChild(box); if (ka && ka.weakBox) ka.weakBox(box, { lang: 'ja', cards: (ns, el) => { el.innerHTML = `<ul class="sn-missed">${ns.map(songItem).join('')}</ul>`; } });
  const r = $('sn-retry'); r.hidden = !miss.length; r.textContent = `まちがえた${miss.length}首に再挑戦`; $('sn-result').classList.remove('hidden'); $('sn-result-body').scrollTop = 0; (miss.length ? r : $('sn-again')).focus({ preventScroll: true });
}

/* ── 毎フレーム ── */
let lastG = 0, lastReal = 0; function frame(now) {
  if (!looping) return; requestAnimationFrame(frame); const real = now - (lastReal || now); lastReal = now; if (document.hidden || pausedAt != null) { lastG = 0; return; } const g = gnow(), dt = Math.max(0, Math.min(.1, (g - (lastG || g)) / 1000)); lastG = g; stepWaits(); if (!looping) return; feed(); stepAsk(); const b = beat();
  if (dance && b > dance.end && dance.k !== 'legend') { dance = null; if (!game.hiding) act('idle', .6); if (asking) scene.view('play'); } if (callEnd && g > callEnd) uncall();
  { const c = view.cur, v = view.to; ['x', 'y', 'w', 'h'].forEach(k => { c[k] += (v[k] - c[k]) * (1 - Math.exp(-dt * 9)); if (Math.abs(v[k] - c[k]) < .6) c[k] = v[k]; }); } scene.cobra.S.g = game.mood; scene.St.look = asking ? [.18, -.06] : [0, 0]; scene.draw(b, dt, view.cur, g, real);
  const el = $('sn-say'), on = sayEnd > g; el.style.visibility = on ? '' : 'hidden'; if (on) { const p = scene.head(), v = view.cur, w = el.offsetWidth / 2 + 6, h = el.offsetHeight, x = C.clamp(p.x, v.x + w, Math.max(v.x + w, v.x + v.w - w)), y = Math.max(p.y - 4, v.y + h + 12); el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; el.style.setProperty('--t', `${C.clamp(p.x - x, 18 - w, w - 18).toFixed(1)}px`); }
}

/* ── スタート画面・開始・終了 ── */
const HERO = { panda: ['img/karuta-snake-title.webp?20270101-02', 'パンダ'], lion: ['img/karuta-snake-title-lion.webp?20270101-02', 'ライオン'] };
function showHero() { const el = $('sn-hero'), [src, name] = HERO[opt.me]; if (el.getAttribute('src') === src) return; el.src = src; el.alt = `夜の宮殿で笛を吹く${name}の蛇使いと、カゴから体を出して踊るコブラ`; }
function showStart() {
  showHero();
  document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.querySelectorAll('.mode-btn').forEach(b => { const on = opt[row.dataset.opt] === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); })); $('sn-diff-hint').textContent = HINT[opt.diff]; $('sn-record').innerHTML = recText(); $('sn-start-dances').innerHTML = `<b>${dances.length}</b>／${Object.keys(C.DANCES).length}`; if (!SONGS) return;
  const w = weakNums().filter(n => opt.set.includes(n)).length; $('sn-setnow').innerHTML = `${opt.played ? '前と同じ20首です。' : '新しい20首です。'}${w ? `<b>苦手札が${w}首</b>入っています` : '苦手札は入っていません'}`;
}
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => { const b = e.target.closest('.mode-btn'); if (!b || !SONGS) return; const k = row.dataset.opt; opt[k] = b.dataset.v; if (k === 'diff' && !opt.seen && !opt.played && C.LEVELS[opt.setDiff || 'easy'].short !== L().short) newSet(); save(); showStart(); initAudio(); SND.select(); if (k === 'bgm') SND.select(); }));
$('sn-new').addEventListener('click', () => { newSet(); showStart(); initAudio(); SND.select(); $('sn-setnow').insertAdjacentHTML('afterbegin', '入れ替えました。'); });
let starting = false; async function startGame(retry = null) {
  if (!SONGS || starting) return; starting = true; initAudio(); $('sn-load').textContent = '準備しています…'; await new Promise(r => setTimeout(r, 60));
  try { if (!scene) scene = createScene($('sn-canvas'), { reduced: REDUCED }); await scene.warm(opt.me); } catch (e) { console.error(e); starting = false; quit(); $('sn-load').textContent = 'この端末では3Dの画面を表示できません。'; return; }
  starting = false; $('sn-load').textContent = ''; $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); document.body.classList.add('game-active'); window.scrollTo(0, 0); gv.sync(); lastG = lastReal = 0; showSound(); if (!looping) { looping = true; stopMusic(); startMusic(); requestAnimationFrame(frame); } quiet(match(retry));
}
function quit() { closeQuit(); run++; stepWaits(); asking = null; looping = false; game.live = false; stopMusic(); pausedAt = null; pausedTotal = 0; if (ac) ac.resume(); document.body.classList.remove('game-active'); $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); $('sn-result').classList.add('hidden'); window.scrollTo(0, 0); showStart(); }
$('sn-start').addEventListener('click', () => startGame()); $('sn-back').addEventListener('click', quit); $('sn-again').addEventListener('click', () => quiet(match())); $('sn-retry').addEventListener('click', () => quiet(match(game.missed))); $('sn-next').addEventListener('click', () => { quit(); newSet(); showStart(); openStudy(); });
wireQuit($('sn-quit'), { text: 'ゲームをやめますか？', now: () => !$('sn-result').classList.contains('hidden'), onQuit: quit, pause, resume });
let muted = null; const showSound = () => { const on = opt.bgm !== 'off' || opt.se !== 'off'; $('sn-sound').textContent = on ? '音あり' : '音なし'; $('sn-sound').setAttribute('aria-pressed', String(on)); };
$('sn-sound').addEventListener('click', () => { if (opt.bgm !== 'off' || opt.se !== 'off') { muted = { bgm: opt.bgm, se: opt.se }; opt.bgm = opt.se = 'off'; } else Object.assign(opt, muted || { bgm: 'mid', se: 'mid' }); save(); initAudio(); showSound(); SND.select(); });
$('game-section').addEventListener('pointerdown', e => { if (!e.target.closest('button, #sn-result') && pausedAt == null) tapped = true; });
document.addEventListener('keydown', e => { if (e.altKey || e.ctrlKey || e.metaKey || e.repeat || pausedAt != null || !document.body.classList.contains('game-active')) return; const i = '123'.indexOf(e.key); if (asking && i >= 0) { e.preventDefault(); pick(asking.q.cards[i]); } else if (!asking && (e.key === ' ' || e.key === 'Enter') && !e.target.closest('button, a')) { e.preventDefault(); tapped = true; } });
window.addEventListener('resize', relayout); if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout); $('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#sn-result-body')) e.preventDefault(); }, { passive: false });

/* ── 予習 ── 「一覧」「1首ずつ」「練習」。どれも opt.set（本番に出る20首）だけを見せる */
const study = { tab: 'list', i: 0, hideKami: false, hideShimo: false, quiz: [], open: false, total: 0 };
const weakMap = () => { const k = KA(); return new Map(k && k.weakList ? k.weakList().map(x => [Number(x.n), x]) : []); }, fudaKami = n => `<div class="sn-sfuda sn-skami" style="--n:${Math.max(...kami(n).map(l => [...l].length))}"><p>${(() => { let k = [...songOf(n).kimariji].length; return kami(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return `${m ? `<i class="sn-kmr">${cs.slice(0, m).join('')}</i>` : ''}${cs.slice(m).join('')}`; }).join('<br>'); })()}</p></div>`;
const poet = n => `<a href="${n}.html" target="_blank" rel="noopener">${n}番　${songOf(n).name}</a>`;
function big(n, hide) { return `<div class="sn-big"><p class="who">${poet(n)}</p><div class="pair"><div class="sn-sfuda karuta_card ${hide ? 'cover' : ''}" data-tori="${n}"><p></p></div>${fudaKami(n)}</div><p class="uta" lang="ja">${kamiHTML(n)}</p><p class="uta ${hide ? 'veil' : ''}" lang="ja">${spans(shimo(n))}</p></div>`; }
const paint = el => { el.querySelectorAll('[data-tori]').forEach(d => face(d.querySelector('p'), Number(d.dataset.tori))); fit(el); };
function renderStudy() {
  const el = $('sn-study-list'), W = weakMap(); document.querySelectorAll('#sn-tabs button').forEach(b => { const on = b.dataset.tab === study.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }); $('sn-hides').hidden = study.tab !== 'list';
  if (study.tab === 'list') { const nw = opt.set.filter(n => W.has(n)).length; el.className = 'grid'; el.classList.toggle('hk', study.hideKami); el.classList.toggle('hs', study.hideShimo); el.innerHTML = `${nw ? `<p class="sn-weak-in">このうち${nw}首が、あなたの苦手札です（オレンジの枠）。</p>` : ''}${opt.set.map(n => `<div class="sn-card${W.has(n) ? ' weak' : ''}"><p class="who">${poet(n)}${W.has(n) ? '<em>苦手札</em>' : ''}</p><p class="uta k" lang="ja">${kamiHTML(n)}</p><p class="uta s" lang="ja">${spans(shimo(n))}</p></div>`).join('')}`; }
  else if (study.tab === 'one') { study.i = (study.i + C.SET) % C.SET; const n = opt.set[study.i]; el.className = 'one'; el.innerHTML = `<p class="cnt">${study.i + 1}／${C.SET}</p>${big(n, false)}<div class="nav"><button type="button" class="sn-btn" data-go="-1">前の歌</button><button type="button" class="sn-btn main" data-go="1">次の歌</button></div>`; paint(el); }
  else { el.className = 'one'; if (!study.quiz.length) { const done = study.total; el.innerHTML = done ? `<p class="done">20首すべて、思い出せました！</p><div class="nav"><button type="button" class="sn-btn" data-again="1">もう一度練習する</button></div>` : ''; if (!done) { study.quiz = C.shuffle(opt.set); study.total = 1; study.open = false; return renderStudy(); } return; } const n = study.quiz[0]; el.innerHTML = `<p class="cnt">あと${study.quiz.length}首</p>${big(n, !study.open)}<div class="nav">${study.open ? '<button type="button" class="sn-btn" data-know="0">まだ覚えていない</button><button type="button" class="sn-btn main" data-know="1">思い出せた</button>' : '<button type="button" class="sn-btn main" data-show="1">下の句を見る</button>'}</div>`; paint(el); }
}
function openStudy(tab = 'list') { if (!SONGS) return; Object.assign(study, { tab, i: 0, quiz: [], open: false, total: 0 }); opt.seen = true; save(); $('sn-swap-msg').textContent = ''; document.documentElement.style.overflow = 'hidden'; $('sn-study').showModal(); renderStudy(); $('sn-study-body').scrollTop = 0; }
$('sn-study-btn').addEventListener('click', () => { initAudio(); SND.select(); openStudy(); }); $('sn-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; study.tab = b.dataset.tab; if (study.tab === 'drill') Object.assign(study, { quiz: [], total: 0 }); renderStudy(); $('sn-study-body').scrollTop = 0; SND.select(); });
$('sn-hides').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.hide; study[k] = !study[k]; b.setAttribute('aria-pressed', study[k]); b.textContent = `${k === 'hideKami' ? '上の句' : '下の句'}を${study[k] ? '見せる' : 'かくす'}`; renderStudy(); SND.select(); });
$('sn-study-list').addEventListener('click', e => { const c = e.target.closest('.sn-card .uta'), b = e.target.closest('button'); if (c) { c.classList.toggle('peek'); return; } if (!b) return; const d = b.dataset; if (d.go) study.i += Number(d.go); else if (d.show) study.open = true; else if (d.know) { const n = study.quiz.shift(); if (d.know === '0') study.quiz.splice(Math.min(4, study.quiz.length), 0, n); study.open = false; } else if (d.again) Object.assign(study, { quiz: [], total: 0 }); SND.select(); renderStudy(); const m = $('sn-study-list').querySelector('.sn-btn.main'); if (m) m.focus({ preventScroll: true }); });
$('sn-swap').addEventListener('click', () => { newSet(); opt.seen = true; save(); Object.assign(study, { i: 0, quiz: [], total: 0, open: false }); renderStudy(); $('sn-study-body').scrollTop = 0; SND.select(); $('sn-swap-msg').textContent = '別の20首に入れ替えました。'; });
$('sn-study-close').addEventListener('click', () => $('sn-study').close()); $('sn-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; showStart(); }); $('sn-study').addEventListener('click', e => { if (e.target === $('sn-study')) $('sn-study').close(); }); $('sn-study-start').addEventListener('click', () => { $('sn-study').close(); startGame(); });

showStart(); gv.sync(); loadData().then(() => { if (!C.validSet(opt.set) || !(opt.seen || opt.played)) newSet(); showStart();   /* まだ見ていない20首は、いまの苦手札で選び直す */ ['sn-start', 'sn-study-btn', 'sn-new'].forEach(i => { $(i).disabled = false; }); }).catch(e => { console.error(e); $('sn-load').textContent = '歌のデータを読み込めませんでした。ページを読み込み直してください。'; });
if (DEBUG) window.SN = { C, opt, game, view, study, beat, get scene() { return scene; }, get asking() { return asking; }, get play() { return play; }, get music() { return music; }, get ac() { return ac; }, get dance() { return dance; }, pick, happen, poemScene, start: startGame, answer(ok = true) { if (!asking || asking.done != null) return false; pick(ok ? asking.q.n : asking.q.cards.find(n => n !== asking.q.n)); return true; } };
