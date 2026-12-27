/* 百人一首 シープ・シェパード（sheep-shepherd.html）の画面・音・進み方。
   進み方：作戦を選ぶ（1問・2問・3問）→ 歌の問題 → 全問正解なら犬の大技で羊を導く／まちがえると羊が道草をする → また作戦を選ぶ。ときどきオオカミが現れ、そのときは守る作戦を選ぶ。羊は追い立てない・驚かせない。羊がみんな門に入ったら終わり。
   動きの計算と作戦の中身は js/sheep-shepherd-core.js、3D は js/sheep-shepherd-scene.js、動物の形は js/sheep-shepherd-figure.js、
   出題パネルは js/sheep-shepherd-quiz.js、20首を選ぶ画面は共通部品の js/poem-set.js。
   ?debug で window.SS（テスト用）。SS.speed で動きの速さを変える。 */
import * as C from './sheep-shepherd-core.js?20261227-03';
import { createScene } from './sheep-shepherd-scene.js?20261227-03';
import { createQuiz } from './sheep-shepherd-quiz.js?20261227-01';
import { poemSet } from './poem-set.js?20261227-01';
import { wireQuit, closeQuit } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';

const $ = id => document.getElementById(id), DEBUG = new URLSearchParams(location.search).has('debug');

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'sheep-shepherd-opt', REC_KEY = 'sheep-shepherd-record';
const readJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' && !Array.isArray(v) ? v : d; } catch (e) { return d; } }, saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } };
const VALUES = { team: ['panda', 'lion'], stage: C.STAGES.map(s => String(s.id)), vol: ['off', 'low', 'mid', 'high'], dir: ['kami', 'shimo'], kmr: ['on', 'off'], voice: ['on', 'ear', 'off'] }, opt = { team: 'panda', stage: '1', vol: 'mid', dir: 'kami', kmr: 'on', voice: 'on', ...readJSON(OPT_KEY, {}) };
Object.entries(VALUES).forEach(([k, v]) => { if (!v.includes(opt[k])) opt[k] = k === 'vol' ? 'mid' : v[0]; });
const record = readJSON(REC_KEY, {});   // { ステージ番号: { stars, points } }
function paintOpts() {
  document.querySelectorAll('[data-opt]').forEach(r => r.querySelectorAll('[data-v]').forEach(b => { const on = opt[r.dataset.opt] === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); }));
  document.querySelectorAll('[data-best]').forEach(e => { const r = record[e.dataset.best]; e.textContent = r ? '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars) : ''; });
}
document.querySelectorAll('[data-opt]').forEach(r => r.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; opt[r.dataset.opt] = b.dataset.v; quiz.pick(r.dataset.opt); saveJSON(OPT_KEY, opt); paintOpts(); setVol(); }));

/* ── 音：指笛（合図）と小さな音は、その場で作る。ゴールの音はほかのゲームと同じファイル ── */
let ac = null, out = null, files = null; const VOL = { off: 0, low: .25, mid: .6, high: 1 };
function initAudio() {
  if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); out = ac.createGain(); out.connect(ac.destination); }
  if (ac.state === 'suspended') ac.resume(); setVol();
  if (!files) { files = {}; [['bell', 'low-bell'], ['win', 'victory'], ['wind', 'strong-wind'], ['jump', 'jump'], ['charge', 'charge'], ['magic', 'treasure']].forEach(([k, f]) => fetch(`sound/${f}.mp3?20261224-01`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => ac.decodeAudioData(b)).then(b => { files[k] = b; }).catch(() => { })); }
}
function setVol() { if (out) out.gain.value = VOL[opt.vol]; }
const canPlay = () => ac && opt.vol !== 'off' && !document.hidden;
function play(k, v, sec = 0) { if (!canPlay() || !files[k]) return; const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime; s.buffer = files[k]; g.gain.value = v; if (sec) { g.gain.setValueAtTime(v, t + sec - .5); g.gain.linearRampToValueAtTime(0, t + sec); } s.connect(g).connect(out); s.start(); if (sec) s.stop(t + sec); }
function glide(notes, v = .1, type = 'sine') {   // notes：[はじまり, 長さ, 高さ, 終わりの高さ]
  if (!canPlay()) return; const t0 = ac.currentTime + .01; notes.forEach(([at, d, a, b]) => { const o = ac.createOscillator(), g = ac.createGain(), t = t0 + at; o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + Math.min(.03, d * .3)); g.gain.setValueAtTime(v, t + d * .7); g.gain.linearRampToValueAtTime(0, t + d); o.connect(g).connect(out); o.start(t); o.stop(t + d + .02); });
}
const whistle = () => glide([[0, .13, 2000, 2050], [.19, .13, 2000, 2050], [.38, .3, 2050, 2600]]);   // 羊飼いの指笛
const answerSound = k => (k === 'ok' ? glide([[0, .13, 1319, 1319], [.13, .38, 1760, 1760]], .16, 'triangle') : glide([[0, .16, 330, 311], [.18, .3, 262, 247]], .16, 'triangle'));
const chime = n => { const f = [523, 587, 659, 784, 880][n % 5] * (n >= 5 ? 2 : 1); glide([[0, .32, f, f], [.02, .5, f * 2, f * 2]], .1, 'triangle'); };

/* ── ゲーム ── */
const scene = createScene($('ss-canvas')), quiz = createQuiz({ opt, sound: { ctx: () => ac, out: () => out, on: canPlay, play: answerSound }, relayout: () => layout() });
let W = null, state = 'title', paused = false, last = 0, raf = 0, tipT = 0, clearAt = 0, run = 0, fast = 0, onEnd = null, choosing = null;
const SS = { speed: 1, scene, quiz, get W() { return W; }, get state() { return state; }, get choosing() { return !!choosing; } }; if (DEBUG) window.SS = SS;
const stageOf = () => C.STAGES.find(s => String(s.id) === opt.stage);

function layout() {
  const s = $('game-section'), cv = $('ss-canvas'), w = s.clientWidth, h = s.clientHeight + gv.ext(); if (!w || !h) return; if (quiz.open) quiz.layout();
  const q = $('ss-quiz'), side = quiz.open && q.classList.contains('side'); scene.resize(cv.clientWidth || w, h, quiz.open ? (side ? 0 : q.offsetHeight + gv.ext()) : choosing ? $('ss-plan').offsetHeight + gv.ext() : 0, side ? q.offsetWidth + 8 : 0);
}
const gv = gameViewport({ relayout: layout, bg: '#8fc25a', canvas: '#ss-canvas', panels: { '#ss-quiz': '#f6ecd8', '#ss-plan': '#f6ecd8' }, fills: ['#ss-result'] });
window.addEventListener('resize', () => { if (state !== 'title') { gv.sync(); layout(); } });

/* 作戦の名前と絵 */
const ruby = (a, b) => `<ruby>${a}<rt>${b}</rt></ruby>`, NAMES = {
  call: ['集まれコール', '集まれコール'], walk: ['そよ風さんぽ', 'そよ風さんぽ'], flower: ['花の道', `${ruby('花', 'はな')}の${ruby('道', 'みち')}`], parade: ['虹のパレード', `${ruby('虹', 'にじ')}のパレード`],
  gale: ['疾風ガード', `${ruby('疾風', 'しっぷう')}ガード`], bolt: ['稲妻ガード', `${ruby('稲妻', 'いなずま')}ガード`], clone: ['分身ガード', `${ruby('分身', 'ぶんしん')}ガード`] };
const paw = (x, y, k, o) => `<g transform="translate(${x} ${y}) scale(${k})" opacity="${o}"><ellipse cy="5" rx="7" ry="6"/><circle cx="-8" cy="-3" r="3.2"/><circle cx="-3" cy="-8" r="3.4"/><circle cx="3" cy="-8" r="3.4"/><circle cx="8" cy="-3" r="3.2"/></g>`;
const petal = (x, y, k, c) => `<g transform="translate(${x} ${y}) scale(${k})">${[0, 72, 144, 216, 288].map(a => `<ellipse cy="-7" rx="5" ry="7" fill="${c}" transform="rotate(${a})"/>`).join('')}<circle r="4" fill="#ffc928"/></g>`;
const ICON = { walk: '<g fill="none" stroke="#3f9a55" stroke-width="4.500" stroke-linecap="round"><path d="M6 18q11-9 22 0t22 0 22 0"/><path d="M6 34q11-9 22 0t22 0 22 0"/></g>', flower: petal(18, 28, 1.05, '#ff8fb8') + petal(41, 19, 1.2, '#f7a13c') + petal(64, 30, 1.05, '#b48cf0'), bolt: '<path fill="#e0a100" d="M46 2 22 28h14l-6 20 28-29H43z"/>', gale: '<g fill="none" stroke="#1c8fb8" stroke-width="5" stroke-linecap="round"><path d="M4 12h38a7 7 0 1 0-7-7"/><path d="M12 24h54a8 8 0 1 1-8 9"/><path d="M4 36h30a6 6 0 1 1-6 7"/></g>', clone: `<g fill="#3b62d9">${paw(40, 24, 1.25, 1)}${paw(17, 13, .8, .55)}${paw(63, 13, .8, .55)}${paw(17, 38, .8, .55)}${paw(63, 38, .8, .55)}</g>`, parade: ['#ff4d4d', '#ff9a2e', '#f2cf1d', '#49c45a', '#35a8f0', '#a05cf0'].map((c, i) => `<path fill="none" stroke="${c}" stroke-width="5.2" d="M${7 + i * 5} 46a${33 - i * 5} ${33 - i * 5} 0 0 1 ${66 - i * 10} 0"/>`).join('') };

const over = k => { const e = new Error('stop'); e.stop = true; if (k !== run) throw e; };
/* 1回分：選ぶ → 出題 → 回答 → 大技 */
function choose() {
  const P = C.plansOf(W); hud(); $('ss-plan').classList.toggle('guard', C.threat(W)); $('ss-plan-h').textContent = C.threat(W) ? 'オオカミから羊を守ろう！' : W.loose ? '羊が道草中。集まれコールで呼んでから進むよ' : W.turn === 0 ? '作戦を選ぼう！問題が多いほど、遠くまで進めるよ' : '次の作戦は？';
  $('ss-plans').innerHTML = P.map((p, i) => `<button type="button" class="ss-plan" data-k="${p.main}" data-i="${i}"><span class="q">${p.q}問</span><svg viewBox="0 0 80 50" aria-hidden="true">${ICON[p.main]}</svg><span class="nm"><span>${NAMES[p.main][1]}</span></span><span class="ds">${p.goal ? (C.threat(W) ? '守って、門まで！' : '門まで行ける！') : C.threat(W) ? (p.dist ? `守って${p.dist}m進む` : '羊を守る') : `${p.dist}m進む`}</span></button>`).join('');
  scene.flags(P.map((p, i) => ({ ...p, i })).filter((p, i) => p.dist > 0 && (i === 0 || !P[i - 1].goal))); $('ss-plan').classList.remove('away'); tip('');
  return new Promise(res => { choosing = i => { if (paused || !P[i]) return; choosing = null; $('ss-plan').classList.add('away'); scene.flags(null); layout(); res(P[i]); }; layout(); });
}
const wait = ms => new Promise(res => setTimeout(res, ms));
async function turns(k) {
  while (!W.done) {
    const p = await choose(); over(k); W.turn++; hud(); let ok = true, quick = true;
    for (let i = 0; i < p.q && ok; i++) { const r = await quiz.ask(set.nums, `${NAMES[p.main][0]}　${p.q > 1 ? `${i + 1}問目 / ${p.q}問` : '1問勝負'}`); over(k); if (!r) return; ok = r.ok; quick = quick && r.fast; if (r.fast) fast++; }
    const wolf = C.threat(W); layout(); if (!ok) W.miss++; else { whistle(); if (wolf) play('charge', .5); if (quick && p.dist) tip('全部速く正解！いつもより遠くまで進むよ'); }
    C.startSpecial(W, ok ? p.kinds : [wolf ? 'bell' : 'stray'], ok && quick ? 1.25 : 1); await new Promise(res => { onEnd = res; }); over(k); if (W.done) return; await wait(350); over(k);
    if (C.wolfComes(W)) { await wait(2300); over(k); }
  }
}
function halt() { run++; choosing = null; onEnd = null; quiz.cancel(); scene.flags(null); $('ss-plan').classList.add('away'); quiz.flush(); }
function start() {
  if (!quiz.songs) return; halt(); initAudio(); document.body.classList.add('game-active'); $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); $('ss-result').classList.add('hidden'); closeQuit(); window.scrollTo(0, 0); gv.sync();
  W = C.makeWorld(stageOf(), 1 + Math.floor(Math.random() * 9999)); W.rest = true; C.lead(W); fast = 0; scene.setTeam(opt.team === 'lion' ? 1 : 0); scene.build(W); state = 'play'; paused = false; clearAt = 0; $('ss-call').innerHTML = ''; tip(''); hud();
  cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(loop); layout(); turns(run).catch(e => { if (!e.stop) throw e; });
}
function toTitle() { state = 'title'; halt(); cancelAnimationFrame(raf); document.body.classList.remove('game-active'); $('game-section').classList.add('hidden'); $('ss-result').classList.add('hidden'); $('start-section').classList.remove('hidden'); paintOpts(); paintSet(); window.scrollTo(0, 0); }

function hud() { const n = W.sheep.length, t = W.stage.turns; $('ss-count').textContent = `${W.home}/${n}頭`; $('ss-dist').textContent = W.home === n ? '' : `門まで ${C.toGate(W)}m`; $('ss-turn').textContent = `作戦 ${W.turn}回（${t}回までなら★）`; }
function tip(text) { const e = $('ss-tip'); if (!text) { e.hidden = true; e.textContent = ''; return; } e.hidden = true; void e.offsetWidth; e.textContent = text; e.hidden = false; tipT = 3.2; }
function call(html, cls = '') { $('ss-call').innerHTML = `<b class="${cls}">${html}</b>`; }
const soft = f => glide(f.map((q, i) => [i * .16, .5, q, q]), .09, 'triangle'), MOVE_SOUND = { call: () => soft([784, 988, 784]), walk: () => soft([523, 659, 784]), flower: () => play('magic', .5, 4), parade: () => play('magic', .7), gale: () => play('wind', .7, 2.6), bolt: () => { play('wind', .5, 2.4); glide([[0, .5, 1400, 90]], .16, 'sawtooth'); }, clone: () => { play('jump', .6); play('wind', .5, 2.4); } };

function loop(now) {
  raf = requestAnimationFrame(loop); const ms = now - last; last = now; let dt = Math.min(.05, Math.max(0, ms / 1000)); if (paused || document.hidden) dt = 0;
  if (dt && state !== 'end') { for (let k = 0; k < SS.speed; k++) C.step(W, { mode: 'none' }, dt); if (W.sp) hud(); if (tipT > 0 && (tipT -= dt) <= 0) tip(''); if (state === 'clear' && now > clearAt) result(); }
  for (const e of W.events) {
    scene.fx(e);
    if (e.k === 'home') { chime(W.home - 1); hud(); navigator.vibrate?.(15); }
    else if (e.k === 'move') { if (e.kind === 'stray') call('羊が道草を始めた', 'miss'); else if (e.kind === 'bell') { call('羊飼いが追い払った！', 'miss'); [0, .28, .56].forEach(t => setTimeout(() => play('bell', .5, 1.2), 500 + t * 1000)); } else { call(NAMES[e.kind][1], `mv ${e.kind}`); MOVE_SOUND[e.kind](); } }
    else if (e.k === 'wolf') { call('オオカミだ！', 'wolf'); glide([[0, .22, 220, 175], [.26, .4, 175, 131]], .14, 'triangle'); }
    else if (e.k === 'moveEnd') { const f = onEnd; onEnd = null; f?.(); }
    else if (e.k === 'clear') { state = 'clear'; clearAt = now + 3000; tip(''); call('みんな入った！'); play('bell', .7); setTimeout(() => state === 'clear' && play('win', .5), 350); }
  }
  W.events.length = 0; scene.frame(dt, { cmd: W.sp && (W.sp.t < .8 || W.sp.kind === 'bell') ? 'push' : 'none', ms });
}
function result() {
  state = 'end'; const s = W.stage, r = C.score(W, fast), old = record[s.id], missed = quiz.missed(); quiz.flush(); record[s.id] = { stars: Math.max(r.stars, old?.stars || 0), points: Math.max(r.points, old?.points || 0) }; saveJSON(REC_KEY, record);
  $('ss-stars').innerHTML = [1, 2, 3].map(i => `<i class="${i <= r.stars ? 'on' : ''}">★</i>`).join(''); $('ss-stars').setAttribute('aria-label', `星${r.stars}つ`);
  const li = (on, a, b) => `<li class="${on ? 'on' : ''}"><span>${a}<small>${b}</small></span></li>`;
  $('ss-result-body').innerHTML = li(true, `${W.sheep.length}頭、全員が門に入った`, 'ゴールで★') + li(r.a, `作戦：${W.turn}回`, `${s.turns}回までなら★`) + li(r.b, `まちがい：${W.miss}問`, '1問までなら★');
  $('ss-point').innerHTML = `<b>${r.points}</b>点${old && r.points > old.points ? '　自己ベスト！' : ''}`; const next = C.STAGES.some(q => q.id === s.id + 1); $('ss-next').hidden = !next; $('ss-again').classList.toggle('main', !next);
  const list = ns => `<ul class="ss-missed">${ns.map(n => { const l = quiz.line(n); return `<li><a href="${n}.html" target="_blank" rel="noopener"><small>${n}番　${l.name}　決まり字「${l.kimariji}」</small><span lang="ja">${l.kami}<br>${l.shimo}</span></a></li>`; }).join('')}</ul>`, box = $('ss-review');
  box.innerHTML = missed.length ? `<h3>まちがえた歌</h3>${list(missed)}` : ''; const wb = document.createElement('div'); box.append(wb); window.KarutaAnalysis?.weakBox(wb, { lang: 'ja', cards: (ns, el) => { el.innerHTML = list(ns); } });
  $('ss-result').classList.remove('hidden'); $('ss-result').firstElementChild.scrollTop = 0; $(next ? 'ss-next' : 'ss-again').focus({ preventScroll: true });
}

/* ── 操作：札を押すだけ。パソコンは 1・2・3 のキーでも（左から順に） ── */
$('ss-plans').addEventListener('click', e => { const b = e.target.closest('button'); if (b && choosing) choosing(Number(b.dataset.i)); });
window.addEventListener('keydown', e => { if (state !== 'play' || paused || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !/^[123]$/.test(e.key)) return; const i = Number(e.key) - 1; if (choosing) choosing(i); else if (quiz.open) $('ss-choices').children[i]?.click(); });
document.addEventListener('visibilitychange', () => { last = performance.now(); if (document.hidden) ac?.suspend(); else ac?.resume(); });

/* 出題する20首 */
const set = poemSet({ scene: 'sheep-guide', title: '羊の誘導', songs: n => quiz.line(n), onChange: () => paintSet() });
function paintSet() { const w = set.weakIn(); $('ss-setnow').innerHTML = w ? `いまの20首に、<b>苦手札が${w}首</b>入っています` : 'いまの20首に、苦手札は入っていません'; }
$('ss-set').addEventListener('click', () => set.open());

$('ss-start').addEventListener('click', start); $('ss-again').addEventListener('click', start); $('ss-retry').addEventListener('click', () => { if (state === 'play') start(); }); $('ss-back').addEventListener('click', toTitle);
$('ss-next').addEventListener('click', () => { opt.stage = String(Number(opt.stage) + 1); saveJSON(OPT_KEY, opt); start(); });
wireQuit($('ss-quit'), { text: 'やめて、設定に戻りますか？', now: () => state === 'end', onQuit: toTitle, pause: () => { paused = true; }, resume: () => { paused = false; last = performance.now(); } });
paintOpts(); paintSet(); quiz.ready.then(() => { $('ss-start').disabled = $('ss-set').disabled = false; }).catch(() => { $('ss-load').textContent = '歌を読み込めませんでした。ページを開き直してください。'; });
