/* 百人一首 羊たちのおやすみ大作戦（karuta-sheep.html）の画面・音・進み方。
   進み方：お話（毎回。スキップできる。「もう一度遊ぶ」のときは出さない）→ 出題 → 正解なら呪文が飛び、だんだん眠くなる／まちがえるとお守りが減るか、連続が0に戻る → 目標の数だけ続けて正解すると、ぐっすり眠る。
   難しさ・お話・せりふは js/karuta-sheep-core.js、3D は js/karuta-sheep-scene.js、キャラクターの形は js/karuta-sheep-figure.js、
   出題パネルは js/karuta-sheep-quiz.js、20首を選ぶ画面は js/poem-set.js、先に見て覚える画面は js/poem-study.js（どちらも共通部品）。?debug で window.HY（テスト用）。 */
import * as C from './karuta-sheep-core.js?20261229-10';
import { createScene } from './karuta-sheep-scene.js?20261229-10';
import { createQuiz } from './karuta-sheep-quiz.js?20261229-12';
import { createTalk } from './karuta-sheep-talk.js?20261229-10';
import { poemSet } from './poem-set.js?20261229-01';
import { poemStudy } from './poem-study.js?20261229-03';
import { gameVoice } from './game-voice.js?20261226-01';
import { wireQuit, closeQuit } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';

const { EN, say: L10 } = C, page = n => `${n}${EN ? '_en' : ''}.html`;   // L10(日本語, 英語)
const $ = id => document.getElementById(id), DEBUG = new URLSearchParams(location.search).has('debug');

/* ── 設定と成績（この端末のブラウザだけに保存）。保存の名前は、ファイル名を変える前の sheep-hypnosis のまま ── */
const OPT_KEY = 'sheep-hypnosis-opt', REC_KEY = 'sheep-hypnosis-record', VOLS = ['off', 'low', 'mid', 'high'];
const readJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' && !Array.isArray(v) ? v : d; } catch (e) { return d; } }, saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } };
const VALUES = { cast: Object.keys(C.CASTS), level: Object.keys(C.LEVELS), vol: VOLS, dir: ['kami', 'shimo'], kmr: ['on', 'off'], voice: ['on', 'ear', 'off'] }, opt = { cast: 'panda', level: 'easy', vol: 'mid', dir: 'kami', kmr: 'on', voice: 'on', ...readJSON(OPT_KEY, {}) };
Object.entries(VALUES).forEach(([k, v]) => { if (!v.includes(opt[k])) opt[k] = v === VOLS ? 'mid' : v[0]; });
const record = readJSON(REC_KEY, {});   // { 'panda-easy': { acc: 正解率, avg: 平均の秒数 } }
$('hy-levels').innerHTML = Object.entries(C.LEVELS).map(([k, L]) => `<button type="button" class="mode-btn hy-level" data-v="${k}"><b>${L.name}</b><small>${L10(`<i>${L.goal}問連続・1問${L.time}秒</i> <i>お守り${L.charms}個</i>`, `<i>${L.goal} in a row, ${L.time} sec each</i> <i>${L.charms} ${L.charms > 1 ? 'charms' : 'charm'}</i>`)}</small><i class="hy-best" data-best="${k}"></i></button>`).join('');
const nameOf = k => C.CASTS[k].name, up1 = s => s[0].toUpperCase() + s.slice(1);
/* 眠らせる相手に合わせて、表紙の絵を替える（最初に両方読み込んでおく） */
const PICS = EN ? { panda: 'img/karuta-sheep-title_en.webp', lion: 'img/karuta-sheep-title-lion_en.webp' } : { panda: 'img/karuta-sheep-title.webp?20261228-04', lion: 'img/karuta-sheep-title-lion.webp?20261228-02' }; Object.values(PICS).forEach(u => { new Image().src = u; });
function paintOpts() {
  const pic = $('hy-pic'), who = nameOf(opt.cast); if (pic.getAttribute('src') !== PICS[opt.cast]) pic.src = PICS[opt.cast]; pic.alt = L10(`ベッドで眠れずにいる${who}と、まわりを回る羊たち、呪文を教える美女の羊`, `${up1(who)} lying awake in bed, sheep walking around it, and Lady Sheep teaching the spell`); $('hy-lead-who').textContent = who;
  document.querySelectorAll('[data-opt]').forEach(r => r.querySelectorAll('[data-v]').forEach(b => { const on = opt[r.dataset.opt] === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); }));
  document.querySelectorAll('[data-best]').forEach(e => { e.textContent = record[`${opt.cast}-${e.dataset.best}`] ? L10('眠った！', 'Asleep!') : ''; });
}
document.querySelectorAll('[data-opt]').forEach(r => r.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; opt[r.dataset.opt] = b.dataset.v; quiz.pick(r.dataset.opt); saveJSON(OPT_KEY, opt); paintOpts(); setVol(); }));

/* ── 音：効果音と読み上げだけ（音楽は流さない） ── */
let ac = null, se = null, files = null, outNow = null, voice = null, ear = null; const VOL = { off: 0, low: .25, mid: .6, high: 1 };
function initAudio() {
  if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); se = ac.createGain(); se.connect(ac.destination); voice = ac.createGain(); voice.connect(se); ear = ac.createAnalyser(); ear.fftSize = 1024; voice.connect(ear); outNow = voice; }
  if (ac.state === 'suspended') ac.resume(); setVol();
  if (!files) { files = {}; [['win', 'victory.mp3?20261224-01'], ['jump', 'jump.mp3?20261224-01'], ['magic', 'treasure.mp3?20261224-01'], ['crash', 'bash.mp3?20261224-01']].forEach(([k, f]) => fetch(`sound/${f}`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => ac.decodeAudioData(b)).then(b => { files[k] = b; }).catch(() => { })); }
}
/* 読み上げの声の大きさ 0〜1（美女の羊の口に使う）。歌によって声の大きさが違うので、その歌のいちばん大きい所を1とする。効果音は入らない */
const wave = new Float32Array(1024); let peak = .08;
function voiceLevel(dt) { if (!ear || ac.state !== 'running') return 0; ear.getFloatTimeDomainData(wave); let q = 0; for (let i = 0; i < 1024; i++) q += wave[i] * wave[i]; const v = Math.sqrt(q / 1024); peak = Math.max(.05, v, peak * Math.exp(-dt / 20)); return Math.max(0, Math.min(1, (v / peak - .1) / .9)) ** 1.4; }
function setVol() { if (se) se.gain.value = VOL[opt.vol]; }
const canPlay = () => ac && opt.vol !== 'off' && !document.hidden;
function play(k, v, sec = 0) { if (!canPlay() || !files[k]) return; const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime; s.buffer = files[k]; g.gain.value = v; if (sec) { g.gain.setValueAtTime(v, t + sec - .5); g.gain.linearRampToValueAtTime(0, t + sec); } s.connect(g).connect(se); s.start(); if (sec) s.stop(t + sec); }
function notes(l, v = .13) {   // l：[はじまり, 長さ, 高さ, 終わりの高さ]。オルゴールのように、鳴ってから消えていく
  if (!canPlay()) return; const t0 = ac.currentTime + .01; l.forEach(([at, d, a, b = a]) => [[1, 1], [2, .35], [3, .12]].forEach(([k, q]) => { const o = ac.createOscillator(), g = ac.createGain(), t = t0 + at; o.frequency.setValueAtTime(a * k, t); o.frequency.exponentialRampToValueAtTime(b * k, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * q, t + .012); g.gain.exponentialRampToValueAtTime(.0008, t + d); o.connect(g).connect(se); o.start(t); o.stop(t + d + .02); }));
}
const SCALE = [523, 587, 659, 784, 880], tone = n => SCALE[n % 5] * 2 ** Math.floor(n / 5);
const chime = n => { const l = [[0, .5, tone(n - 1)], [.1, .7, tone(n + 1)]]; if (n >= 3) l.push([.2, .8, tone(n + 2)]); if (n >= 6) l.push([.3, 1, tone(n + 3)]); if (n % 5 === 0) l.push([.42, 1.3, tone(n + 5)]); notes(l); };   // 続くほど、音が高く、多くなる
const wakeUp = () => notes([[0, .18, 392, 523], [.2, .35, 523, 330]]), saved = () => notes([[0, .4, 659], [.14, .5, 587], [.28, .7, 659]]);

/* アクシデントの音（動物の声は作らない）：[音, 大きさ]。書いていないものは、3D の動きに合わせて鳴る（金だらい・くしゃみ・鼻風船） */
const SE = {
  mosquito: [[[0, .5, 1180, 1480], [.42, .6, 1480, 1100], [.95, .6, 1180, 1560]], .06], hungry: [[[0, .32, 240, 170], [.3, .55, 190, 300]], .26], roar: [[[0, 1.3, 196, 185], [.02, 1.2, 294, 277]], .2],
  stuck: [[[0, .16, 260, 620], [.16, .3, 620, 330], [.5, .16, 300, 700], [.66, .3, 700, 360]], .13], hunt: [[523, 587, 659, 587, 659, 784].map((f, i) => [i * .15, .14, f]), .13], slip: [[[0, .95, 980, 250]], .13],
};
const goodNight = () => notes([[.2, 1, 784], [.65, 1, 659], [1.1, 1.2, 587], [1.6, 2, 523]], .1);

/* ── ゲーム ── */
function make3D(o) { try { return createScene($('hy-canvas'), o); } catch (e) { $('hy-load').textContent = L10('この端末・ブラウザでは3Dを表示できませんでした。ほかのブラウザで開いてみてください。', 'This device or browser could not show the 3D scene. Please try another browser.'); throw e; } }
const scene = make3D({ sound: k => (k === 'crash' ? [0, .16, .32].forEach((d, i) => setTimeout(() => play('crash', .5 - i * .1, 1), 300 + d * 1000)) : k === 'pop' ? notes([[0, .09, 420, 1500]], .3) : play('jump', .5)) }), quiz = createQuiz({ opt, sound: { ctx: () => ac, out: () => outNow, on: canPlay, play() { } }, relayout: () => layout(), onTime: left => { $('hy-sec').textContent = Math.ceil(left); $('hy-time').classList.toggle('hurry', left < 3); } });
const talk = createTalk({ box: $('hy-talks'), scene, area: () => zone }); let zone = { l: 0, t: 0, r: 0, b: 0 };
let G = null, state = 'title', paused = false, last = 0, raf = 0, run = 0, more = null, clock = 0, waits = [];
const HY = { scene, quiz, talk, get G() { return G; }, get state() { return state; } }; if (DEBUG) window.HY = HY;

function layout() {
  const s = $('game-section'), cv = $('hy-canvas'), w = s.clientWidth, h = s.clientHeight + gv.ext(); if (!w || !h) return; const wide = w / s.clientHeight > 1.12 && w >= 520; if (quiz.shown) quiz.layout();
  const p = quiz.shown ? $('hy-quiz') : state === 'end' ? $('hy-result') : null, side = !!p && wide, top = $('hy-top').offsetHeight + 8; s.classList.toggle('side', side && quiz.shown); s.style.setProperty('--top', `${top}px`);
  const story = !$('hy-story').hidden ? $('hy-story').offsetHeight : 0; const say = $('hy-say'), low = s.clientHeight < 520; zone = { l: 0, t: (state === 'play' ? top : 0) + (say.hidden || low ? 0 : say.offsetHeight + 10), r: side ? w - p.offsetWidth - 8 : w, b: s.clientHeight - (p && !side ? p.offsetHeight : story) - (low && !say.hidden ? say.offsetHeight + 8 : 0) };
  $('hy-call').style.top = !say.hidden && !low && state === 'play' ? `${Math.max(zone.t + 4, s.clientHeight * .2)}px` : '';   // 大きな文字は、美女の羊のせりふの下
  scene.resize(cv.clientWidth || w, h, p && !side ? p.offsetHeight + gv.ext() : story ? story + gv.ext() : 0, side ? p.offsetWidth + 8 : 0, state === 'play' ? top : 0);
}
const gv = gameViewport({ relayout: layout, bg: '#2c2f78', canvas: '#hy-canvas', panels: { '#hy-quiz': '#f6ecd8', '#hy-story': '#f6ecd8', '#hy-result': '#fffaf0' } });
window.addEventListener('resize', () => { if (state !== 'title') { gv.sync(); layout(); } });

const check = k => { if (k !== run) { const e = new Error('stop'); e.stop = true; throw e; } };   // やめた・やり直したあとの続きは、ここで止める
const wait = sec => new Promise(res => waits.push({ at: clock + sec, res }));   // ゲームの時計で待つ（「やめる」の確認中は進まない）
function say(t) { const e = $('hy-say'); e.hidden = true; e.textContent = t; if (t) { void e.offsetWidth; e.hidden = false; scene.talk(Math.min(2, t.length * .08)); } layout(); }
function call(t, cls = '') { $('hy-call').innerHTML = t ? `<b class="${cls}">${t}</b>` : ''; }
function hud(bump) {
  $('hy-n').textContent = G.streak; $('hy-goal').textContent = L10(`${G.goal}問`, G.goal); const v = Math.round((G.done ? 1 : G.streak / G.goal) * 100); $('hy-charms').innerHTML = G.max > 3 ? `<i class="${G.charms ? 'on' : ''}">★</i>×${G.charms}` : Array.from({ length: G.max }, (_, i) => `<i class="${i < G.charms ? 'on' : ''}">★</i>`).join(''); $('hy-charms').setAttribute('aria-label', L10(`${G.charms}個`, G.charms));
  $('hy-gauge').firstChild.style.transform = `translateX(${v - 100}%)`; $('hy-gauge').setAttribute('aria-valuenow', v); if (bump) { const e = $('hy-streak'); e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); }
}

async function story(k) {
  state = 'story'; $('hy-top').classList.add('hidden'); let skip = false; const l = C.CASTS[opt.cast].story(C.LEVELS[opt.level].goal, opt.dir === 'shimo'); let act = '';
  for (let i = 0; i < l.length && !skip; i++) {
    const s = l[i]; $('hy-who').textContent = s.who || ''; $('hy-text').textContent = s.t; $('hy-more').textContent = i === l.length - 1 ? L10('始めよう', 'Let’s begin') : L10('次へ', 'Next'); $('hy-story').hidden = false; if (s.act !== act) { scene.act(act = s.act); talk.clear(); if (C.TALK[s.act]) talk.say(['circle', 'fail'].includes(s.act) ? 'sheep' : 'patient', C.line(s.act), 60, .9); if (s.act === 'sigh') notes([[0, .7, 440, 415], [.55, 1, 349, 330]], .09); else if (s.act === 'enter') play('magic', .8, 4); } if (s.who) scene.talk(s.t.length * .07); layout();
    skip = await new Promise(res => { more = res; }); more = null; check(k);
  }
  $('hy-story').hidden = true; talk.clear();
}
async function game(k, tale) {
  if (tale) await story(k); const L = C.LEVELS[opt.level], who = nameOf(opt.cast), todo = C.plan(opt.cast, opt.level); let bad = null; state = 'play'; $('hy-top').classList.remove('hidden'); scene.act('play'); scene.sleep(0); hud();
  while (!G.done) {
    if (bad) talk.say('patient', C.line(bad.kind), 4, .3); else if (G.streak < G.goal * .25) talk.say('patient', C.line('awake'), 3, .5);
    const r = await quiz.ask(set.nums, bad ? bad.title : L10(`${G.streak + 1}問目の呪文`, `Spell No. ${G.streak + 1}`), m => L.time + C.EXTRA[m]); check(k); say(''); talk.clear(); const was = G.streak, max = G.max, how = C.answer(G, r); scene.sleep(C.sleepiness(G)); hud(r.ok);
    if (r.ok) {
      const q = quiz.line(r.n); scene.mood('calm'); scene.spell(opt.dir === 'shimo' ? q.kami : q.shimo, G.streak); chime(G.streak); play('jump', .4); navigator.vibrate?.(15); const fixed = bad; bad = null; if (fixed) { scene.fix(); const back = C.reward(G); hud(); play('magic', .75, 2.5); say(fixed.done + (back ? L10('お守りが1個戻りました！', ' You got a charm back!') : '')); } else say(C.praise(G, who)); if (!G.done) { if (!fixed && G.streak % 5) talk.say('patient', C.drowsy(G), 1.9, .35); if (fixed) talk.say('sheep', C.line('solved'), 2.2, .5); else if (!C.praise(G, who) || G.goal - G.streak <= 2) talk.say('sheep', C.cheer(G), 1.8, .1); } if (G.streak % 5 === 0 && !G.done) { call(L10(`${G.streak}問連続！`, `${G.streak} in a row!`)); scene.jump(1.6); } if (how === 'clear') break;
      if ([4, 6, 8, 11, 13].includes(G.streak)) scene.yawn(); await wait(L.rest + (fixed ? .6 : 0)); check(k); scene.mood('calm');
      if (todo.length && G.streak >= todo[0].at) { const { kind } = todo.shift(); bad = { kind, ...C.ACCIDENTS[opt.cast][kind] }; talk.clear(); call(''); say(bad.say); scene.accident(kind); quiz.notice(bad.call, bad.how); notes([[0, .22, 587], [.16, .22, 523], [.32, .5, 440, 415]], .11); if (SE[kind]) notes(SE[kind][0].map(([a, ...q]) => [a + .85, ...q]), SE[kind][1]); await wait(3.2); check(k); }
    } else { scene.miss(how === 'reset'); (how === 'charm' ? saved : wakeUp)(); say(C.comfort(how, who, was, G.max > max)); if (how === 'reset' && was > 0) talk.say('patient', C.line('woke'), 3, .3); talk.say('sheep', C.line('sorry'), 3, .5); await r.next; check(k); say(''); scene.mood('calm'); }
  }
  await wait(2.2); check(k); state = 'clear'; quiz.hide(); say(''); call(''); $('hy-top').classList.add('hidden'); scene.act('deep'); goodNight(); talk.clear(); talk.say('patient', C.line('deep'), 3.2, 1.6); layout(); await wait(1); check(k); call(L10('ぐっすり…', 'Fast asleep…'), 'last'); await wait(3); check(k);
  scene.act('peace'); talk.clear(); talk.say('sheep', C.TALK.peace[0], 4.6, .7); talk.say('sheep2', C.TALK.peace[1].replace('{who}', who), 3.4, 1.9); call(L10(`${who}の不眠症が解決した！`, `${up1(who)} can sleep at last!`), 'last'); play('win', 1); await wait(1.6); check(k); say(C.thanks(G.asked - G.right)); await wait(4); check(k); call(''); say(''); result();
  while (state === 'end') { await wait(1.2); check(k); talk.say('sheep', C.line('slept').replace('{who}', who), 2.6); await wait(2.6); check(k); }   // 結果を見ているあいだも、羊たちが話す
}
function halt() { run++; quiz.cancel(); more = null; waits = []; quiz.flush(); talk.clear(); say(''); call(''); $('hy-story').hidden = true; $('hy-result').classList.add('hidden'); }
function start(tale = true) {
  if (!quiz.songs) return; halt(); initAudio(); document.body.classList.add('game-active'); $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); closeQuit(); window.scrollTo(0, 0); gv.sync();
  G = C.newState(opt.level); scene.cast(opt.cast); scene.prepare(Object.keys(C.ACCIDENTS[opt.cast])); scene.cut(); state = 'play'; paused = false; cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(loop);
  game(run, tale).catch(e => { if (!e.stop) throw e; });
}
function toTitle() { state = 'title'; halt(); cancelAnimationFrame(raf); document.body.classList.remove('game-active'); $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); paintOpts(); paintSet(); window.scrollTo(0, 0); }

function loop(now) {
  raf = requestAnimationFrame(loop); const ms = now - last; last = now; const dt = paused || document.hidden ? 0 : Math.min(.05, Math.max(0, ms / 1000)), real = paused || document.hidden ? 0 : Math.min(.25, Math.max(0, ms / 1000));   // 残り時間は、画面の動きが遅い端末でも実際の秒数で進める
  clock += real; quiz.tick(real); if (waits.length) { const due = waits.filter(w => w.at <= clock); waits = waits.filter(w => w.at > clock); due.forEach(w => w.res()); } scene.sing(quiz.open ? voiceLevel(real) : 0); scene.frame(dt, ms); talk.step(real);
}
function result() {
  state = 'end'; scene.act('end'); const acc = Math.round(G.right / G.asked * 100), avg = Math.round(G.time / G.asked * 10) / 10, key = `${opt.cast}-${opt.level}`, old = record[key], missed = quiz.missed(), who = nameOf(opt.cast); quiz.flush(); record[key] = { acc: Math.max(acc, old?.acc || 0), avg: Math.min(avg, old?.avg ?? 99) }; saveJSON(REC_KEY, record);
  $('hy-result-title').textContent = L10(`${who}は、ぐっすり眠りました！`, `${up1(who)} is fast asleep!`); $('hy-score').innerHTML = [[L10('連続正解', 'In a row'), G.streak, L10('問', '')], [L10('平均の時間', 'Avg. time'), avg.toFixed(1), L10('秒', ' s')], [L10('正解率', 'Accuracy'), acc, '%']].map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b}<small>${c}</small></dd></div>`).join('');
  $('hy-note').textContent = acc === 100 ? L10('全問正解！「あなたこそ、伝説の呪文使いです！」', 'All correct! “You are a legendary spellcaster!”') : old && avg < old.avg ? L10('これまででいちばん速い！「お見事です！」', 'Your fastest yet! “Well done!”') : L10('「すばらしい呪文でした。羊たちも、大喜びですよ」', '“What a wonderful spell. The sheep are overjoyed, too.”');
  const ks = Object.keys(C.LEVELS), up = ks[ks.indexOf(opt.level) + 1], other = opt.cast === 'panda' ? 'lion' : 'panda'; $('hy-next').textContent = up ? L10(`「${C.LEVELS[up].name}」に挑戦`, `Try ${C.LEVELS[up].name}`) : L10(`${nameOf(other)}を眠らせる`, `Help ${nameOf(other)} sleep`); $('hy-next').onclick = () => { if (up) opt.level = up; else opt.cast = other; saveJSON(OPT_KEY, opt); start(); };
  const list = ns => `<ul class="hy-missed">${ns.map(n => { const l = quiz.line(n); return `<li><a href="${page(n)}" target="_blank" rel="noopener"><small>${L10(`${n}番　${l.name}　決まり字「${l.kimariji}」`, `No. ${n}, ${l.name}`)}</small><span lang="ja">${l.kami}<br>${l.shimo}</span>${EN ? `<small class="hy-en">${l.en}</small>` : ''}</a></li>`; }).join('')}</ul>`, box = $('hy-review');
  box.innerHTML = missed.length ? `<h3>${L10('まちがえた歌', 'Poems you missed')}</h3>${list(missed)}` : ''; const wb = document.createElement('div'); box.append(wb); window.KarutaAnalysis?.weakBox(wb, { lang: L10('ja', 'en'), cards: (ns, el) => { el.innerHTML = list(ns); } });
  $('hy-result').classList.remove('hidden'); $('hy-result').firstElementChild.scrollTop = 0; layout(); $('hy-again').focus({ preventScroll: true });
}

/* ── 操作 ── */
$('hy-more').addEventListener('click', () => more?.(false)); $('hy-skip').addEventListener('click', () => more?.(true));
window.addEventListener('keydown', e => { if (state !== 'play' || paused || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !/^[123]$/.test(e.key) || !quiz.open) return; $('hy-choices').children[Number(e.key) - 1]?.click(); });
document.addEventListener('visibilitychange', () => { last = performance.now(); if (document.hidden) ac?.suspend(); else ac?.resume(); });

/* 出題する20首 */
const set = poemSet({ scene: 'sheep-hypnosis', title: L10('羊たちのおやすみ大作戦', 'The Sheep’s Goodnight Mission'), songs: n => quiz.line(n), onChange: () => { paintSet(); study.refresh(); } });
function paintSet() { const w = set.weakIn(); $('hy-setnow').innerHTML = w ? L10(`いまの20首に、<b>苦手札が${w}首</b>入っています`, `<b>${w} of your weak cards</b> ${w > 1 ? 'are' : 'is'} in the current 20 poems`) : L10('いまの20首に、苦手札は入っていません', 'No weak cards are in the current 20 poems'); }
$('hy-set').addEventListener('click', () => set.open());
/* 先に20首を見て覚える。「聞く」は、答えを隠しているときは問題の句だけ、見えているときは歌全体を読む */
const yomi = gameVoice({ ctx: () => ac, out: () => outNow, on: canPlay }); let whole = null, turn = 0;
function hush() { turn++; yomi.stop(); try { whole?.stop(); } catch (e) { /* もう止まっている */ } whole = null; }
async function hear(n, all) { initAudio(); hush(); if (!all) return yomi.read(n, opt.dir === 'shimo'); const k = turn, b = await yomi.load(n); if (!b || k !== turn || !canPlay()) return; const g = ac.createGain(); whole = ac.createBufferSource(); whole.buffer = b; g.gain.value = 1.7; whole.connect(g).connect(outNow); whole.start(); }
const study = poemStudy({ nums: () => set.nums, songs: n => ({ ...quiz.line(n), torihuda: quiz.songs[n].torihuda }), rev: () => opt.dir === 'shimo', onStart: () => start(), onChange: () => set.open(), hear, hush, canHear: () => opt.vol !== 'off' });
$('hy-study').addEventListener('click', () => study.open());

$('hy-start').addEventListener('click', () => start()); $('hy-again').addEventListener('click', () => start(false)); $('hy-back').addEventListener('click', toTitle);
wireQuit($('hy-quit'), { text: L10('やめて、設定に戻りますか？', 'Quit and go back to the settings?'), now: () => state === 'end', onQuit: toTitle, pause: () => { paused = true; }, resume: () => { paused = false; last = performance.now(); } });
paintOpts(); paintSet(); quiz.ready.then(() => { ['hy-start', 'hy-set', 'hy-study'].forEach(i => { $(i).disabled = false; }); }).catch(() => { $('hy-load').textContent = L10('歌を読み込めませんでした。ページを開き直してください。', 'Could not load the poems. Please reload the page.'); });
