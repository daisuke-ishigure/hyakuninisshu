/* 百人一首パズル（karuta-puzzle.html）の進行：スタート画面・出題・時間・完成・結果。
   和歌データ -data.js ／ 出題と苦手札 -deck.js ／ 得点と記録 -score.js ／ 盤面の部品 -stage.js ／ 音と紙ふぶき -fx.js ／ 3D の演出 -3d.js（始めてから読む）
   モード：-slide.js（計算は -solver.js）・-ku.js・-block.js・-rush.js。どれも { layout, hint, reset, destroy, … } を返し、ここへは api.move・miss・done で知らせる */
import { EN, L, setRomaji, showRomaji } from './karuta-puzzle-text.js?20270102-06';
import { loadSongs, song, isUpper } from './karuta-puzzle-data.js?20270102-06';
import { makeDeck, recordSong, weakNums, isWeak } from './karuta-puzzle-deck.js?20270102-06';
import { MODES, DIFFS, HINT_COST, songScore, starsOf, isOwn, rushScore, comboRate, bestOf, doneList, saveResult, clock } from './karuta-puzzle-score.js?20270102-06';
import { SND, initAudio, setSound, loadPoem, readPoem, reading, stopVoice, sleep, wake, confetti, stopConfetti } from './karuta-puzzle-fx.js?20270102-06';
import { gameViewport } from './game-viewport.js?20261226-03';
import * as rank from './karuta-puzzle-rank.js?20270102-06';
import { createSlide } from './karuta-puzzle-slide.js?20270102-06';
import { createKu } from './karuta-puzzle-ku.js?20270102-06';
import { createBlock } from './karuta-puzzle-block.js?20270102-06';
import { createRush } from './karuta-puzzle-rush.js?20270102-06';

const $ = id => document.getElementById(id), CREATE = { slide: createSlide, ku: createKu, block: createBlock, time: createRush }, NAME = L({ slide: '文字スライド', ku: '句並べ替え', block: '文字ブロック', time: 'タイムアタック' }, { slide: 'Letter Slide', ku: 'Line Order', block: 'Letter Blocks', time: 'Time Attack' }), DIFF = L({ easy: 'やさしい', normal: 'ふつう', hard: 'むずかしい' }, { easy: 'Easy', normal: 'Normal', hard: 'Hard' }), LIMIT = 90;
const HINT_TEXT = L({
  slide: { easy: '3×3マス。七音の句を1つ完成させます。', normal: '4×4マス。下の句を完成させます。', hard: '5×5マス。初句から四句までを完成させます。' },
  ku: { easy: '漢字まじりの短冊。歌の意味を見ながら並べます。', normal: 'かなの短冊。並べたら「確かめる」で答え合わせ。', hard: 'ほかの歌の短冊が2枚まざります。' },
  block: { easy: '下の句だけ。置く文字が、薄く見えています。', normal: '一首すべて。句のはじめの文字だけが、薄く見えています。', hard: '一首すべて。にせの文字が6つまざります。' },
  time: { easy: '漢字まじりの4枚。初句は置いてあります。', normal: 'かなの5枚を、初句から順に押します。', hard: 'ほかの歌の句が2枚まざります。' },
}, {
  slide: { easy: '3×3 board. Complete one 7-sound line.', normal: '4×4 board. Complete the lower verse.', hard: '5×5 board. Complete the first four lines.' },
  ku: { easy: 'Cards with kanji. Use the English meaning as a clue.', normal: 'Kana cards. Press “Check” when you have arranged them.', hard: 'Two cards from other poems are mixed in.' },
  block: { easy: 'Lower verse only, with faint letters to guide you.', normal: 'The whole poem. Only the first letter of each line is shown faintly.', hard: 'The whole poem, with six extra letters mixed in.' },
  time: { easy: 'Four cards with kanji. The first line is already placed.', normal: 'Tap five kana cards in order.', hard: 'Two lines from other poems are mixed in.' },
});
/* ── 設定 ── */
const OPT_KEY = 'karuta-puzzle-opt', CHOICE = { diff: DIFFS, order: ['any', 'weak'], se: ['on', 'off'], voice: ['on', 'off'], three: ['on', 'off'], romaji: ['on', 'off'] }, opt = { romaji: 'on', diff: 'easy', order: 'any', se: 'on', voice: 'on', three: 'on' };
try { const v = JSON.parse(localStorage.getItem(OPT_KEY)) || {}; Object.keys(CHOICE).forEach(k => { if (CHOICE[k].includes(v[k])) opt[k] = v[k]; }); } catch (e) { /* はじめの設定のまま */ }
const saveOpt = () => { try { localStorage.setItem(OPT_KEY, JSON.stringify(opt)); } catch (e) { /* 保存できなくても遊べる */ } };

let G = null, deck = null, world = null, worldWait = null, no3D = false, loaded = false;   // G … いまの遊び（モード・歌・時間・手数・連続など）
const gv = gameViewport({ relayout: () => relayout(), bg: '#2a2a5c', canvas: '#pz-3d', fills: ['#pz-clear', '#pz-pause', '#pz-result'] });

/* ── スタート画面 ── */
function paintStart() {
  document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.querySelectorAll('.mode-btn').forEach(b => { const on = opt[row.dataset.opt] === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); }));
  document.querySelectorAll('.pz-mode').forEach(b => { const m = b.dataset.mode, r = bestOf(m, opt.diff); b.querySelector('.pz-mode-diff').textContent = HINT_TEXT[m][opt.diff]; b.querySelector('.pz-mode-best').innerHTML = r && r.score ? L(`最高 <b>${r.score.toLocaleString()}</b>点`, `Best <b>${r.score.toLocaleString()}</b>`) + (m === 'time' ? L(`・${r.solved || 0}首`, `, ${r.solved || 0} poems`) : r.time != null ? L(`・最速 ${clock(r.time)}`, `, ${clock(r.time)}`) : '') : L('まだ記録がありません', 'No record yet'); });
  const w = weakNums().length; $('pz-order-hint').textContent = opt.order === 'weak' ? (w ? L(`苦手札の${w}首を先に出し、そのあとは、まだ完成していない歌を出します。`, `Your ${w} weak card${w > 1 ? 's come' : ' comes'} first, then poems you have not completed yet.`) : L('苦手札は、まだありません。まだ完成していない歌から出します。', 'You have no weak cards yet. Poems you have not completed come first.')) : L('百首の中から、おまかせで出します。', 'Poems come at random from all 100.'); $('pz-weak-open').hidden = !w; $('pz-weak-open').textContent = L(`苦手札を見る（${w}首）`, `See your weak cards (${w})`); $('pz-done').innerHTML = L(`完成した歌 <b>${doneList().length}</b> / 100首`, `Poems completed: <b>${doneList().length}</b> / 100`);
}
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => { const b = e.target.closest('.mode-btn'); if (!b) return; opt[row.dataset.opt] = b.dataset.v; saveOpt(); setSound(opt.se === 'on', opt.voice === 'on'); paintStart(); }));
document.querySelectorAll('.pz-mode').forEach(b => b.addEventListener('click', () => start(b.dataset.mode)));
const KA = () => window.KarutaAnalysis;
$('pz-weak-open').addEventListener('click', () => KA() && KA().open({ lang: L('ja', 'en'), groups: [], weak: true }));

/* ── 3D：使えるときだけ。読めなくても、ゲームはそのまま進む ── */
function load3D() {
  if (opt.three === 'off' || no3D) { if (world) world.stop(); document.body.classList.remove('has-3d'); return; }
  if (world) { ready3D(); return; } if (worldWait) return;
  worldWait = import('./karuta-puzzle-3d.js?20270102-06').then(m => { if (!G) return; world = m.createWorld($('pz-3d')); $('pz-3d').addEventListener('webglcontextlost', () => { no3D = true; if (world) world.stop(); world = null; document.body.classList.remove('has-3d'); if (G && G.phase === 'clear') drawClearPoem(); }); ready3D(); }).catch(() => { world = null; no3D = true; }).finally(() => { worldWait = null; });
}
function ready3D() { if (!world || !G || opt.three === 'off') return; document.body.classList.add('has-3d'); world.resize(); world.season(song(G.n).theme); world.lantern(G.solved.length); if (G.phase !== 'clear') world.hidePoem(); world.start(); }
const use3D = () => !!world && document.body.classList.contains('has-3d');

/* ── 始める・次の歌 ── */
function start(mode) {
  if (!loaded) return; initAudio(); setSound(opt.se === 'on', opt.voice === 'on'); setRomaji(opt.romaji === 'on'); deck = makeDeck(opt.order, doneList());
  G = { mode, diff: opt.diff, n: 0, phase: 'play', paused: false, sec: 0, moves: 0, misses: 0, hints: 0, cost: 0, peek: 0, streak: 0, bestStreak: 0, solved: [], missed: [], total: 0, left: LIMIT, ready: 0, wait: 0, inst: null };
  $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden'); document.body.classList.add('game-active'); $('game-section').dataset.mode = mode; gv.sync(); scrollTo(0, 0);
  ['pz-clear', 'pz-pause', 'pz-result', 'pz-tips'].forEach(id => $(id).classList.add('hidden')); $('pz-mode-name').innerHTML = `<span>${NAME[mode]}</span> <span>${DIFF[G.diff]}</span>`; $('pz-time-bar').classList.toggle('hidden', mode !== 'time');
  if (mode === 'time') { G.phase = 'ready'; G.ready = 3; } newSong(); load3D(); last = performance.now();
}
const api = {
  move(k = 1) { G.moves += k; stats(); }, miss() { G.misses++; if (G.mode === 'time') { G.streak = 0; stats(); } }, done: () => done(), strip(h) { const e = $('pz-strip'); e.innerHTML = h; e.classList.toggle('hidden', !h); }, snd: SND, say,
};
let sayT = 0; function say(t) { const e = $('pz-say'); e.textContent = t; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); clearTimeout(sayT); sayT = setTimeout(() => e.classList.remove('on'), 1800); }
function newSong(n = deck.next()) {
  if (G.inst) G.inst.destroy(); stopVoice(); $('pz-stage').classList.remove('auto'); Object.assign(G, { n, sec: 0, moves: 0, misses: 0, hints: 0, cost: 0, peek: 0 }); if (G.mode !== 'time') G.phase = 'play'; $('pz-peek').classList.add('hidden'); $('pz-say').classList.remove('on');
  G.inst = CREATE[G.mode]({ root: $('pz-stage'), n, diff: G.diff, api }); const s = song(n); $('pz-poem-info').innerHTML = `<b>${L(`${n}番`, `No. ${n}`)}</b><span>${s.poetText}</span>${isWeak(n) ? `<em>${L('苦手札', 'Weak card')}</em>` : ''}`; const H = G.inst.hints;
  $('pz-tools').innerHTML = G.mode === 'time' ? `<button type="button" class="pz-tool" data-do="tip">${L('次の句を光らせる<small>連続が切れる</small>', 'Light up next line<small>breaks combo</small>')}</button><button type="button" class="pz-tool" data-do="pass">${L('パス<small>次の歌へ</small>', 'Pass<small>next poem</small>')}</button>` : `${G.inst.tips ? `<button type="button" class="pz-tool tips" data-do="tips">${L('解き方のコツ<small>時間は止まります</small>', 'How to solve it<small>clock stops</small>')}</button>` : ''}${['tint', 'fix', 'peek'].map(k => `<button type="button" class="pz-tool" data-do="${k}">${H[k]}<small>−${HINT_COST[k]}%</small></button>`).join('')}<button type="button" class="pz-tool" data-do="reset">${L('やり直す<small>始めの並びに</small>', 'Start over<small>same layout</small>')}</button><button type="button" class="pz-tool" data-do="answer">${L('答えを見る<small>得点なし</small>', 'Show answer<small>no score</small>')}</button>${G.inst.check ? `<button type="button" class="pz-tool main" data-do="check">${L('確かめる', 'Check')}</button>` : ''}`;
  if (document.fonts) document.fonts.load('500 60px "Kaisei HarunoUmi"', s.kanji.join('')).catch(() => { });   // 完成の短冊の書体を、先に読んでおく
  if (use3D()) { world.hidePoem(); world.season(s.theme); } $('pz-stage').classList.toggle('hold', G.phase === 'ready'); relayout(); stats(); if (G.mode !== 'time') loadPoem(n);
}
function relayout() { if (!G || !document.body.classList.contains('game-active')) return; if (world) world.resize(); if (G.inst) { G.inst.layout(); } if (G.phase === 'clear') freeRect(); }
new ResizeObserver(() => relayout()).observe($('pz-stage'));

/* ── 時間 ── */
let last = 0; function loop(now) { requestAnimationFrame(loop); const dt = Math.min(.5, (now - last) / 1000); last = now; if (G && !G.paused) tick(dt); } requestAnimationFrame(loop);
function tick(dt) {
  if (G.peek > 0) { G.peek -= dt; if (G.peek <= 0) $('pz-peek').classList.add('hidden'); }
  if (G.phase === 'play') {
    const a = Math.floor(G.sec); G.sec += dt; if (G.mode === 'time') { const b = Math.ceil(G.left); G.left -= dt; if (Math.ceil(G.left) !== b && G.left < 10 && G.left > 0) SND.tick(); $('pz-time-bar').firstElementChild.style.transform = `scaleX(${Math.max(0, G.left / LIMIT)})`; if (Math.ceil(G.left) !== b) stats(); if (G.left <= 0) { timeUp(); return; } } else if (Math.floor(G.sec) !== a) stats();
  } else if (G.phase === 'ready') { const b = Math.ceil(G.ready); if (b !== G.shown) { G.shown = b; $('pz-count').textContent = b; $('pz-count').classList.remove('hidden'); SND.pick(); } G.ready -= dt; if (G.ready <= 0) { G.phase = 'play'; G.shown = 0; $('pz-count').classList.add('hidden'); $('pz-stage').classList.remove('hold'); SND.good(5); } }
  else if (G.phase === 'next') { G.wait -= dt; if (G.wait <= 0) { G.phase = 'play'; newSong(); } } else if (G.phase === 'finish') { G.wait -= dt; if (G.wait <= 0) showClear(); }
}
function stats() {
  const t = G.mode === 'time'; $('pz-stats').innerHTML = t ? `<span>${L('残り', 'Left')}<b class="${G.left < 10 ? 'hurry' : ''}">${Math.max(0, Math.ceil(G.left))}</b>${L('秒', 's')}</span><span>${L('完成', 'Poems')}<b>${G.solved.length}</b>${L('首', '')}</span><span>${L('得点', 'Score')}<b>${G.total.toLocaleString()}</b></span>` : `<span>${L('時間', 'Time')}<b>${clock(G.sec)}</b></span><span>${L('手数', 'Moves')}<b>${G.moves}</b></span><span>${L('連続', 'Streak')}<b>${G.streak}</b>${L('首', '')}</span>`;
  $('pz-combo').textContent = t && G.streak > 1 ? `${L(`${G.streak}連続！`, `${G.streak} in a row!`)} ×${comboRate(G.streak).toFixed(1)}` : '';
}

/* ── ヒント・道具 ── */
$('pz-tools').addEventListener('click', e => {
  const b = e.target.closest('.pz-tool'); if (!b || !G || G.phase !== 'play' || G.paused) return; const k = b.dataset.do; initAudio();
  if (k === 'check') G.inst.check(); else if (k === 'tips') openTips(); else if (k === 'reset') { G.inst.reset(); G.moves = 0; G.sec = 0; stats(); say(L('始めの並びに戻しました', 'Back to the start')); } else if (k === 'answer') { G.gaveUp = true; finishSong(true); } else if (k === 'tip') { if (G.inst.hint()) { G.misses++; G.streak = 0; stats(); } }
  else if (k === 'pass') { recordSong(G.n, false); G.missed.push(G.n); G.streak = 0; say(L(`${G.n}番は、またあとで`, `No. ${G.n}: try it later`)); newSong(); } else if (HINT_COST[k]) { if (k === 'peek' && G.peek > 0) return; if (!G.inst.hint(k)) return; G.hints++; G.cost += HINT_COST[k]; if (k === 'tint') b.disabled = true; if (k === 'peek') { $('pz-peek').innerHTML = verse(G.n, true); $('pz-peek').classList.remove('hidden'); G.peek = 3; } }
});
const verse = (n, kana) => `<div class="pz-verse">${(kana ? song(n).kana : song(n).kanji).map((t, k) => `<p class="${isUpper(k) ? '' : 'shimo'}" style="--k:${k}">${t}</p>`).join('')}</div>${kana && showRomaji() ? `<p class="pz-romaji">${romajiOf(n)}</p>` : ''}`, romajiOf = n => `${song(n).romaji.slice(0, 3).join(' ')}<br>${song(n).romaji.slice(3).join(' ')}`;
document.addEventListener('keydown', e => { if (!G || e.isComposing) return; if (e.key === 'Escape') { if (!$('pz-tips').classList.contains('hidden')) closeTips(); else if (!$('pz-pause').classList.contains('hidden')) resume(); else pause(); return; } if (G.phase === 'play' && !G.paused && G.inst.key && !e.ctrlKey && !e.metaKey && !e.altKey && G.inst.key(e)) e.preventDefault(); });

/* ── 一首の完成 ── */
function done() {
  if (!G || G.phase !== 'play') return;
  if (G.mode === 'time') {
    const ok = G.misses < 2, clean = G.misses === 0; if (clean) G.streak++; G.bestStreak = Math.max(G.bestStreak, G.streak); const p = rushScore({ diff: G.diff, sec: G.sec, par: G.inst.par, extra: Math.max(0, G.moves - G.inst.need), combo: G.streak }), v = Math.max(20, p); G.total += v; G.solved.push(G.n); recordSong(G.n, ok); if (!ok) G.missed.push(G.n); G.phase = 'next'; G.wait = .75; stats(); SND.line(Math.min(5, G.streak)); say(L(`＋${v}点`, `+${v}`)); if (use3D()) { world.lantern(G.solved.length); world.burst(40); } else confetti($('pz-fx'), false); return;
  }
  finishSong(false);
}
function finishSong(gaveUp) { G.gaveUp = gaveUp; G.phase = 'finish'; G.wait = gaveUp ? 0 : 1.15; $('pz-peek').classList.add('hidden'); G.peek = 0; if (!gaveUp) SND.clear(); }
function showClear() {
  const s = song(G.n), I = G.inst, own = isOwn({ gaveUp: G.gaveUp, hints: G.hints, misses: G.misses, limit: I.limit }), wasWeak = isWeak(G.n); recordSong(G.n, own); G.phase = 'clear'; G.streak = own ? G.streak + 1 : 0; G.bestStreak = Math.max(G.bestStreak, G.streak); let sc = 0, fresh = [];
  if (!G.gaveUp) { sc = songScore({ diff: G.diff, sec: G.sec, moves: G.moves, par: I.par, cost: G.cost, misses: G.misses, missCost: I.missCost }); G.total += sc; G.solved.push(G.n); fresh = saveResult(G.mode, G.diff, { score: sc, time: G.cost ? null : Math.round(G.sec * 10) / 10, moves: G.cost ? null : G.moves, streak: G.streak, nums: [G.n], clears: 1 }); rank.addScore(G.mode, sc); } else G.missed.push(G.n);
  const st = G.gaveUp ? 0 : starsOf(sc, G.diff), weakNote = !own ? L('この歌は、苦手札の記録に「できなかった」と残しました。', 'This poem was added to your weak-card record as missed.') : wasWeak && !isWeak(G.n) ? L('苦手札を、ひとつ克服しました！', 'One weak card overcome!') : '';
  $('pz-clear-poet').innerHTML = `<b>${L(`${G.n}番`, `No. ${G.n}`)}</b> ${s.poet}`; $('pz-clear-title').textContent = G.gaveUp ? L('答え', 'Answer') : L('完成', 'Complete'); $('pz-clear-kana').innerHTML = s.kanji.map((t, k) => `<span>${t}</span>${k === 2 ? '<br>' : ' '}`).join('') + (EN ? `<small class="pz-romaji">${romajiOf(G.n)}</small>` : ''); $('pz-clear-modern').textContent = s.modern;
  $('pz-clear-score').innerHTML = G.gaveUp ? `<p class="pz-note">${L('次は、最後まで並べてみましょう。', 'Try to finish it yourself next time.')}</p>` : `<p class="pz-stars" aria-label="${L(`星${st}つ`, `${st} stars`)}">${'★'.repeat(st)}<i>${'★'.repeat(3 - st)}</i></p><p class="pz-points"><b>${sc.toLocaleString()}</b>${L('点', ' pts')}${fresh.includes('score') ? `<em>${L('自己最高', 'New best')}</em>` : ''}</p><p class="pz-nums">${L('時間', 'Time')} ${clock(G.sec)}${fresh.includes('time') ? `<em>${L('最速', 'Fastest')}</em>` : ''}　${L('手数', 'Moves')} ${G.moves}${fresh.includes('moves') ? `<em>${L('最少', 'Fewest')}</em>` : ''}　${L(`ヒント ${G.hints}回　連続 ${G.streak}首`, `Hints ${G.hints}　Streak ${G.streak}`)}</p>`; $('pz-clear-weak').textContent = weakNote; $('pz-clear-weak').classList.toggle('hidden', !weakNote); $('pz-clear-link').href = `${G.n}${L('', '_en')}.html`;
  $('pz-clear').classList.remove('hidden'); $('pz-clear-body').scrollTop = 0; drawClearPoem(); if (!G.gaveUp && !use3D()) confetti($('pz-fx')); readPoem(G.n); $('pz-next').focus({ preventScroll: true });
}
// 完成した歌：3D が使えるときは立体の短冊、使えないときは縦書きの文字
function drawClearPoem() { const d3 = use3D(), v = $('pz-clear-verse'); v.innerHTML = d3 ? '' : verse(G.n, false); if (!d3) return; world.lantern(G.solved.length); freeRect(); const text = song(G.n).kanji.map(t => t.replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '')), n = G.n; Promise.race([document.fonts.load('500 60px "Kaisei HarunoUmi"', text.join('')), new Promise(r => setTimeout(r, 900))]).catch(() => { }).then(() => { if (G && G.phase === 'clear' && G.n === n && use3D()) world.showPoem(text); }); }
function freeRect() { if (!use3D()) return; const a = $('pz-3d').getBoundingClientRect(), r = $('pz-clear-verse').getBoundingClientRect(); world.setFree({ x: r.left - a.left, y: r.top - a.top, w: r.width, h: r.height }); }
$('pz-next').addEventListener('click', () => { if (G && G.phase === 'clear') { $('pz-clear').classList.add('hidden'); stopConfetti($('pz-fx')); newSong(); } });
$('pz-same').addEventListener('click', () => { if (G && G.phase === 'clear') { $('pz-clear').classList.add('hidden'); stopConfetti($('pz-fx')); newSong(G.n); } });
$('pz-listen').addEventListener('click', () => G && readPoem(G.n, true));   // 読み上げなしの設定でも鳴らす
$('pz-clear-quit').addEventListener('click', quit);

/* ── 一時停止・やめる ── */
function pause() { if (!G || G.paused || G.phase === 'clear' || G.phase === 'result') return; G.paused = true; sleep(); $('pz-pause-info').textContent = G.mode === 'time' ? L(`残り ${Math.ceil(G.left)}秒・完成 ${G.solved.length}首`, `${Math.ceil(G.left)} s left, ${G.solved.length} poems completed`) : L(`時間 ${clock(G.sec)}・手数 ${G.moves}`, `Time ${clock(G.sec)}, ${G.moves} moves`); $('pz-pause').classList.remove('hidden'); if (world) world.stop(); $('pz-resume').focus({ preventScroll: true }); }
function resume() { if (!G || !G.paused) return; G.paused = false; last = performance.now(); wake(); $('pz-pause').classList.add('hidden'); $('pz-tips').classList.add('hidden'); if (use3D()) world.start(); }
/* 文字スライドの、解き方のコツ。見ている間は時間が止まり、得点も下がらない */
let tips = null;
function openTips() { if (!G || G.paused || G.phase !== 'play' || G.inst.busy) return; tips = G.inst.tips(); G.paused = true; sleep(); if (world) world.stop(); $('pz-tips-body').innerHTML = tips.html; $('pz-tips').classList.remove('hidden'); $('pz-tips-body').scrollTop = 0; $('pz-tips-close').focus({ preventScroll: true }); }
function closeTips() { if (!tips) return; resume(); tips.show(); tips = null; }
$('pz-tips-close').addEventListener('click', closeTips);
$('pz-pause-btn').addEventListener('click', pause); $('pz-resume').addEventListener('click', resume);
$('pz-restart').addEventListener('click', () => { if (!G) return; resume(); if (G.mode === 'time') start('time'); else if (G.phase === 'play') { G.inst.reset(); G.moves = 0; G.sec = 0; stats(); } });
$('pz-quit').addEventListener('click', () => { if (G && G.mode === 'time' && G.solved.length) { resume(); timeUp(true); } else quit(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (G && (G.phase === 'clear' || G.phase === 'result')) { sleep(); if (world) world.stop(); } else pause(); } else if (G && !G.paused) { wake(); if (use3D()) world.start(); } });
window.addEventListener('pagehide', () => pause());
function quit() { const mode = G && G.mode; stopVoice(); wake(); stopConfetti($('pz-fx')); if (G && G.inst) G.inst.destroy(); G = null; if (world) { world.hidePoem(); world.stop(); } document.body.classList.remove('game-active', 'has-3d'); $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); ['pz-clear', 'pz-pause', 'pz-result', 'pz-count', 'pz-peek', 'pz-tips'].forEach(id => $(id).classList.add('hidden')); paintStart(); scrollTo(0, 0); if (mode) rank.finish(mode); }

/* ── タイムアタックの結果 ── */
function timeUp(stopped = false) {
  G.left = Math.max(0, G.left); G.phase = 'result'; G.inst.destroy(); G.inst = null; $('pz-count').classList.add('hidden'); SND.end(); const fresh = saveResult('time', G.diff, { score: G.total, solved: G.solved.length, streak: G.bestStreak, nums: [...new Set(G.solved)], clears: G.solved.length }), b = bestOf('time', G.diff) || {};
  const item = n => `<li><a href="${n}${L('', '_en')}.html" target="_blank" rel="noopener"><b>${n}</b><span>${song(n).kana.slice(0, 3).join(' ')}<br>${song(n).kana.slice(3).join(' ')}${EN ? `<small class="pz-romaji">${romajiOf(n)}</small>` : ''}</span></a></li>`, missed = [...new Set(G.missed)];
  $('pz-result-title').textContent = stopped ? L('ここまでの結果', 'Your result so far') : L('時間です', 'Time’s up'); $('pz-result-body').innerHTML = `<p id="pz-rank-result" class="hidden" role="status"></p><p class="pz-points big"><b>${G.total.toLocaleString()}</b>${L('点', ' pts')}${fresh.includes('score') && G.total ? `<em>${L('自己最高', 'New best')}</em>` : ''}</p><p class="pz-nums">${L(`完成 ${G.solved.length}首　最大 ${G.bestStreak}連続`, `Poems ${G.solved.length}　Longest combo ${G.bestStreak}`)}</p><p class="pz-nums">${L(`最高得点 ${(b.score || 0).toLocaleString()}点・最多 ${b.solved || 0}首`, `Best score ${(b.score || 0).toLocaleString()}, most poems ${b.solved || 0}`)}</p>${missed.length ? `<h3>${L('もう一度おぼえたい歌', 'Poems to practice again')}</h3><ul class="pz-list">${missed.map(item).join('')}</ul>` : ''}${G.solved.length ? `<h3>${L('完成した歌', 'Poems completed')}</h3><ul class="pz-list">${G.solved.map(item).join('')}</ul>` : ''}`;
  $('pz-result').classList.remove('hidden'); rank.addScore('time', G.total, G.solved.length, G.solved.length + missed.length); rank.finish('time'); $('pz-result-body').scrollTop = 0; if (G.solved.length) { if (use3D()) world.burst(150); else confetti($('pz-fx')); } $('pz-again').focus({ preventScroll: true });
}
$('pz-again').addEventListener('click', () => { stopConfetti($('pz-fx')); start('time'); }); $('pz-back').addEventListener('click', quit);
const toRank = () => $('pz-rank').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('pz-rank-go').addEventListener('click', toRank); $('pz-result-rank').addEventListener('click', () => { quit(); toRank(); });
rank.setup(NAME);

paintStart(); document.querySelectorAll('.pz-mode').forEach(b => { b.disabled = true; });
loadSongs().then(() => { loaded = true; document.querySelectorAll('.pz-mode').forEach(b => { b.disabled = false; }); }).catch(() => { $('pz-load').textContent = L('歌のデータを読み込めませんでした。通信を確かめて、ページを読み直してください。', 'The poems could not be loaded. Check your connection and reload the page.'); });
if (new URLSearchParams(location.search).has('debug')) window.PZ = { get G() { return G; }, get world() { return world; }, get reading() { return reading(); }, MODES, opt, start, newSong, setLeft(v) { G.left = v; } };
