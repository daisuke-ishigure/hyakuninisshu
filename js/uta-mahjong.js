/* 百人一首 かるた麻雀の画面（karuta-mahjong.html・karuta-mahjong_en.html 共通。文言は html の lang で切り替える）。
   ルールは js/uta-mahjong-core.js。ここは Three.js で卓と牌を描き、プレイヤーの操作をルール側へ渡すだけ。
   ・卓（scene）：緋毛氈の卓・山・捨て牌・できた歌・ロボットの手牌（裏）。画面の中ほどに描く
   ・手牌（hud）：プレイヤーの手牌。画面の下に、読める大きさで重ねて描く（1単位 ＝ 1px）
   牌の絵：上の句の牌 … 歌人の絵（img/zNN.webp）と上の句／下の句の牌 … 取り札と同じひらがな。色 ＝ 歌人の種類 */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import * as R from './uta-mahjong-core.js?20261214-01';
import { gameViewport } from './game-viewport.js?20261226-03';

const EN = document.documentElement.lang === 'en';
const $ = id => document.getElementById(id);
const DEBUG = new URLSearchParams(location.search).has('debug');   // 確認用：?debug で window.UM から中身を見られる
// 苦手札（js/karuta-analysis.js。この端末のブラウザだけに保存。かるた対戦・決まり字弓矢・かるたボウリングなどと共通の記録）
const KA = () => window.KarutaAnalysis;
const weakNums = () => { const ka = KA(); return ka && ka.weakList ? ka.weakList().map(x => Number(x.n)) : []; };

// ===== 文言 =====
// 種類の色と、牌の地の色
const CAT_COLOR = { editor: '#8a6a00', tenno: '#6b3fa0', rokkasen: '#23803a', hime: '#d6336c', bozu: '#b36200', other: '#5a6b7b' };
const CAT_TINT = { tenno: '#f3ecfb', rokkasen: '#eaf6ea', hime: '#fdecf2', bozu: '#fdf1dc', other: '#fbfaf5' };
const STAMP = { editor: '編者', tenno: '天皇', rokkasen: '六歌仙', hime: '姫', bozu: '坊主', other: 'その他' };

const T = EN ? {
  cat: { editor: 'Compiler', tenno: 'Emperor', rokkasen: 'Six Geniuses', hime: 'Lady', bozu: 'Monk', other: 'Other' },
  short: { editor: 'Comp', tenno: 'Emp', rokkasen: 'Six', hime: 'Lady', bozu: 'Monk', other: 'Oth' },
  names: ['You'], pts: n => `${n} pt${n === 1 ? '' : 's'}`, plus: n => `+${n}`,
  wall: n => `Wall: ${n}`, deck: n => `${n} poems`, wallOut: 'The wall is empty. Play on with the tiles you hold!',
  upper: 'First half', lower: 'Second half', discard: 'Discard', win: 'Finish!', go: 'Keep playing',
  field: 'Discards', yourHand: 'Your tiles', self: 'Well spotted!', ruleBtn: 'Rules', quit: 'Quit', fast: '×2', normal: '×1', speed: 'Speed', close: 'Close', sound: 'Sound', soundOnL: 'On', soundOffL: 'Off',
  yourTurn: 'Your turn. Find two halves of one poem in your hand or the discards, or discard one tile.', tapAgain: 'Tap its other half, or tap again to discard.', thinking: n => `${n} is playing…`,
  dropped: n => `${n} discarded. Got its other half? Tap it!`, notMate: 'Those are different poems.',
  pickFirst: 'First, choose a tile from your hand.',
  reselect: 'Deselect', noField: 'There are no discards yet.',
  winAsk: (n, me, top) => `You have ${n} kinds! Finish now for ${me} points (+${R.WIN_BONUS} bonus included), or keep playing? The best opponent has ${top}.`, bonus: 'Finishing bonus', quick: 'Quick grab', quickNew: n => `⚡ Quick grab! +${n}`, special: `Bonus! The compiler, Teika: ${R.POINTS.editor} points`,
  reach: 'One away', reachOf: n => `${n}: one more kind to finish!`, claimed: 'took it!', won: n => `${n} finished the round`, youWon: 'Well done!', youLost: 'It ends here!', drawn: 'No one finished this round', topIs: a => `. Top score: ${a.join(', ')}`,
  paren: s => ` (${s})`, again: 'Play again', back: 'Back to start',
  best: n => `Best score: ${n}`, newBest: 'New best score!', yours: 'Poems you completed (tap for the poem page)', none: 'No poems yet', fieldPick: 'Tap the tile that matches your selected tile.',
  noWebgl: '3D display (WebGL) is not available on this device or browser.', loadErr: 'Could not load the data. Please reload the page.', quitAsk: 'Quit this game?', loading: 'Loading…',
  stampHead: (n, m) => `Stamps ${n}/${m}`, stampNew: c => `New stamp: ${c}!`, kindsLeft: n => n > 0 ? `${n} more kind${n > 1 ? 's' : ''} to finish` : 'Ready to finish!',
  stampNote: (c, n, all) => `${n} of the ${all} poems in this game. Match both halves of any one of them to color in this box.`, got: 'Completed',
  deckHead: (c, n, p) => `${c}: ${n} poem${n > 1 ? 's' : ''}, ${p} pt${p > 1 ? 's' : ''} each`, weakTag: 'Weak card', weakIn: n => `${n} of these poem${n > 1 ? 's are' : ' is'} your weak card${n > 1 ? 's' : ''} (orange frame).`, skip: 'Skip the poem', swapped: 'Swapped for 20 different poems.', met: n => n >= 100 ? '🎉 You have met all 100 poems!' : `Poems you have met: <b>${n}</b>/100`,
  lensMouse: 'Point at a tile on the table to magnify it.', lensTouch: 'Press and slide on the table to magnify tiles.',
} : {
  cat: STAMP, short: { editor: '編', tenno: '天', rokkasen: '六', hime: '姫', bozu: '坊', other: '他' },
  names: ['あなた'], pts: n => `${n}点`, plus: n => `＋${n}点`,
  wall: n => `山 ${n}枚`, deck: n => `${n}首`, wallOut: '山がなくなりました。あとは手牌だけで続けます',
  upper: '上の句', lower: '下の句', discard: '捨てる', win: '上がる', go: 'まだ続ける',
  field: '捨て牌', yourHand: 'あなたの手牌', self: 'よくぞ発見しました！', ruleBtn: 'ルール', quit: 'やめる', fast: '×2', normal: '×1', speed: '速さ', close: '閉じる', sound: '音声', soundOnL: 'あり', soundOffL: 'なし',
  yourTurn: 'あなたの番です。手牌と捨て牌から、同じ歌の上の句と下の句を探そう。なければ1枚捨てます', tapAgain: '相方を選ぶか、もう一度タップで捨てます', thinking: n => `${n}の番です…`,
  dropped: n => `${n}が捨てました。同じ歌の牌があれば、手牌をタップ！`, notMate: '違う歌の組み合わせです',
  pickFirst: '先に、手牌から1枚選んでください',
  reselect: '選び直す', noField: 'まだ捨て牌がありません',
  winAsk: (n, me, top) => `${n}種類そろいました！ 上がると${me}点（ボーナス${R.WIN_BONUS}点込み）。相手の一番高い点は${top}点です`, bonus: '上がりボーナス', quick: '早取り', quickNew: n => `⚡ 早取りボーナス ＋${n}点`, special: `ボーナス！ 編者・定家の歌は${R.POINTS.editor}点`,
  reach: 'あと1種類', reachOf: n => `${n}は、あと1種類で上がり！`, claimed: 'もらった！', won: n => `${n}の上がり`, youWon: 'お見事です！', youLost: 'ここまでじゃ！', drawn: '誰も上がれませんでした', topIs: a => `。点の一番は、${a.join('と')}です`,
  paren: s => `（${s}）`, again: 'もう一度', back: '最初の画面に戻る',
  best: n => `自己最高 ${n}点`, newBest: '自己最高記録！', yours: 'あなたがそろえた歌（タップで解説ページへ）', none: 'まだ歌がありません', fieldPick: '選んだ牌の相方をタップしてください',
  noWebgl: 'この端末・ブラウザでは 3D 表示（WebGL）が使えません。', loadErr: 'データを読み込めませんでした。ページを読み込み直してください。', quitAsk: 'ゲームをやめますか？', loading: '準備中…',
  stampHead: (n, m) => `スタンプ ${n}/${m}`, stampNew: c => `「${c}」のスタンプ！`, kindsLeft: n => n > 0 ? `あと${n}種類で上がり` : '上がれます！',
  stampNote: (c, n, all) => `今の${all}首のうち ${n}首。どれか1首の上の句と下の句をそろえると、この欄に色が付きます`, got: 'そろえました',
  deckHead: (c, n, p) => `${c}　${n}首（1首${p}点）`, weakTag: '苦手札', weakIn: n => `このうち${n}首が、あなたの苦手札です（オレンジの枠）。`, skip: '歌をスキップ', swapped: '別の20首に入れ替えました。', met: n => n >= 100 ? '🎉 百首すべての歌に出会いました！' : `これまでに出会った歌 <b>${n}</b>/100首`,
  lensMouse: '卓の牌にマウスを乗せると、虫眼鏡で見られます', lensTouch: '卓を指で押さえてなぞると、虫眼鏡で見られます',
};
const LIKES = [null, 'hime', 'bozu', 'tenno'];       // 相手（ロボット）の好み
// 相手の動物。はじめるたびに、ここから3びきを選ぶ（あなたはパンダ）
const called = i => EN || !i ? T.names[i] : `${T.names[i]}さん`;   // 実況の文の中での呼び方（得点欄などは名前だけ）
const ANIMALS = [['🐻', 'くま', 'Bear'], ['🐱', 'ねこ', 'Cat'], ['🐶', 'いぬ', 'Dog'], ['🐰', 'うさぎ', 'Rabbit'], ['🦊', 'きつね', 'Fox'], ['🐵', 'さる', 'Monkey'], ['🐯', 'とら', 'Tiger'], ['🐷', 'ぶた', 'Pig'], ['🐸', 'かえる', 'Frog'], ['🐨', 'コアラ', 'Koala'], ['🐧', 'ペンギン', 'Penguin'], ['🐹', 'ハムスター', 'Hamster']];
const FACES = ['🐼'];
function pickAnimals() {
  const rest = [...ANIMALS];
  for (let i = 1; i < 4; i++) { const [face, ja, en] = rest.splice(Math.floor(Math.random() * rest.length), 1)[0]; FACES[i] = face; T.names[i] = EN ? en : ja; }
}
const THEME = {                                        // 背景の景色だけ（点には関係しない）
  spring: { felt: 0xb5374a, icon: '🌸' }, summer: { felt: 0x24506b, icon: '🎐' },
  autumn: { felt: 0x9c3a1c, icon: '🍁' }, winter: { felt: 0x3d5a80, icon: '⛄' },
};

// ===== 設定 =====
// order … 歌 1〜100 の並び。前から20首を使うので、「別の20首に入れ替える」まで、いつも同じ歌で遊べて覚えやすい
// met … 出会った歌（最後まで遊んだ回に使った歌）
const opt = { level: 'easy', speed: 1 };
try { Object.assign(opt, JSON.parse(localStorage.getItem('uta-mahjong-opt') || '{}')); } catch (e) { /* 使えないときは既定のまま */ }
if (!Array.isArray(opt.order) || opt.order.length !== 100 || new Set(opt.order).size !== 100 || !opt.order.every(n => n >= 1 && n <= 100)) opt.order = R.newOrder();
// 自分で見つけて覚えるゲームなので、手牌どうし（山から引いた牌も）や、手牌と捨て牌がそろうことは教えない。間違えたときも、正しい相方は見せない。
// 下の句の牌から歌が分かる手がかり（歌人の名前など）も出さない
if (!Array.isArray(opt.met)) opt.met = [];
['help', 'deck', 'length', 'voice'].forEach(k => delete opt[k]);   // 前にあった設定（端末に残っていたら消す）
const saveOpt = () => { try { localStorage.setItem('uta-mahjong-opt', JSON.stringify(opt)); } catch (e) { /* 保存できなくてもよい */ } };
function setupOptions() {
  document.querySelectorAll('[data-opt]').forEach(row => {
    const key = row.dataset.opt, btns = [...row.querySelectorAll('button')];
    const show = () => btns.forEach(b => { const on = b.dataset.v === (opt[key] || seasonNow()); b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); });
    if (!btns.some(b => b.dataset.v === opt[key])) { if (key === 'season') delete opt[key]; else opt[key] = btns[0].dataset.v; }   // 季節は、選ぶまでは今の季節
    btns.forEach(b => b.addEventListener('click', () => {
      opt[key] = b.dataset.v; show(); saveOpt();
    }));
    show();
  });
}

// ===== 音 =====
const SND = { tap: ['tap', .5], meld: ['kozutsumi', .5], claim: ['wadaiko_kaka', .45], start: ['hyoushigi', .5], win: ['hanabi_renzoku', .8], lose: ['defeat', .4], reach: ['wadaiko', .4], bolt: ['kaminari', .45], self: ['hanabi', .3], miss: ['miss', .4], quick: ['shakeen', .7] };
const audio = {};
// 音声の設定（スタート画面）。「なし」のときは、効果音・読み上げ・牌の音をすべて鳴らさず、音のファイルも読み込まない
const soundOn = () => opt.sound !== 'off';
function play(name) {
  if (!soundOn()) return;
  const [file, vol] = SND[name];
  const a = audio[name] || (audio[name] = new Audio(`sound/${file}.mp3`));
  a.volume = vol; a.currentTime = 0;
  a.play().catch(() => {});
}
// 牌の手ざわりの音（Web Audio で作る。1枚ごとに高さ・大きさ・長さを少しずつ変える）。side：だれの牌か（左右に振り、向かいは小さく）
let tac = null, tnoise = null;
function tileAudio() {
  if (!soundOn()) return null;
  if (!tac) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    tac = new AC(); tnoise = tac.createBuffer(1, tac.sampleRate, tac.sampleRate);
    const d = tnoise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (tac.state === 'suspended') tac.resume();
  return tac;
}
const SIDE_PAN = [0, .55, 0, -.55], SIDE_VOL = [1, .8, .6, .8];
function tileOut(side) {
  const ac = tileAudio(); if (!ac) return null;
  const o = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(); if (o.pan) o.pan.value = SIDE_PAN[side] || 0;
  const g = ac.createGain(); g.gain.value = SIDE_VOL[side] ?? 1; o.connect(g).connect(ac.destination);
  return o;
}
function tNoise(out, t, dur, vol, type, f0, f1 = f0, q = 1, rise = .003) {
  const s = tac.createBufferSource(), f = tac.createBiquadFilter(), g = tac.createGain();
  s.buffer = tnoise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.linearRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + rise); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(f).connect(g).connect(out); s.start(t, Math.random() * .8); s.stop(t + dur + .03);
}
function tTone(out, t, freq, dur, vol, type = 'triangle') {
  const o = tac.createOscillator(), g = tac.createGain(); o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + .03);
}
const rnd = (a, b) => a + Math.random() * (b - a);
// 牌を置く「カチッ」
function sndClack(side = 0, delay = 0, vol = 1) {
  const out = tileOut(side); if (!out) return;
  const t = tac.currentTime + delay / speed;
  tNoise(out, t, rnd(.025, .045), .55 * vol * rnd(.8, 1.1), 'bandpass', rnd(2300, 3800), undefined, rnd(2, 4), .001);
  tTone(out, t, rnd(1500, 2500), rnd(.035, .06), .1 * vol);
  tTone(out, t, rnd(160, 240), rnd(.05, .08), .16 * vol, 'sine');   // 卓に当たる低い音
}
// 牌をすべらせる「スーッ」
function sndSlide(side = 0, delay = 0, vol = 1) {
  const out = tileOut(side); if (!out) return;
  const t = tac.currentTime + delay / speed, dur = rnd(.12, .22) / Math.sqrt(speed), f = rnd(700, 1200);
  tNoise(out, t, dur, .22 * vol * rnd(.8, 1.1), 'bandpass', f, f * rnd(1.2, 1.6), .9, dur * .45);
}
// 山から引く：すべらせて、軽く「カチッ」
function sndDraw(side = 0, delay = 0) { sndSlide(side, delay, .8); sndClack(side, delay + rnd(.1, .15), .55); }

// 別のタブ・アプリに移ったら、作った音（牌の音）を止める
document.addEventListener('visibilitychange', () => { if (!tac) return; if (document.hidden) tac.suspend(); else if (document.body.classList.contains('game-active')) tac.resume(); });

// 歌の読み上げ。iPhone でも鳴るように、1つの Audio を使い回す（「始める」を押したときに unlockVoice で一度動かしておく）
const voice = new Audio();
let voiceDone = null, voiceOn = false;                 // 読み終わりを待っている人・いま実際に鳴っているか
function stopVoice() { voice.pause(); voiceOn = false; const done = voiceDone; voiceDone = null; if (done) done(); }
voice.onplaying = () => { voiceOn = true; };
voice.onended = voice.onerror = stopVoice;
voice.onpause = () => { if (voiceOn && voice.paused) stopVoice(); };   // 電話などで止まったとき
function unlockVoice() {
  if (!soundOn()) return;
  voice.muted = true; voice.src = `sound/${SND.tap[0]}.mp3`;
  voice.play().then(() => voice.pause()).catch(() => {});
}
// 読み終わるか、stopVoice で止めるか、音が出せないと分かったら終わる
const readPoem = n => new Promise(done => {
  stopVoice(); if (!soundOn()) { done(); return; }   // 音声なし：読み上げない（読み込みもしない）
  voiceDone = done;
  voice.muted = false; voice.volume = .8; voice.src = `sound/d_${String(n).padStart(3, '0')}.mp3?v=20260527`;
  const give = () => { if (voiceDone === done) stopVoice(); };
  voice.play().catch(give);
  setTimeout(() => { if (!voiceOn) give(); }, 6000);   // 通信が遅くて始まらないときは、待たずに進む
});

// ===== 歌のデータ =====
let POEMS = {};
const portraits = {};
const pad2 = n => String(n).padStart(2, '0');
const strip = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<(?!br)[^>]+>/g, '');
const poetName = n => EN ? POEMS[n].name_en : strip(POEMS[n].name);
const poemLines = n => [POEMS[n].first, POEMS[n].second].map(h => strip(h).replace(/<br>/g, ' '));
async function loadPoems() {
  if (POEMS[1]) return;
  const res = await fetch('js/hyakunin.json?20261212-01');
  if (!res.ok) throw new Error('hyakunin.json');
  POEMS = Object.fromEntries(Object.values(await res.json()).map(p => [Number(p.number), p]));
}
async function loadData() {
  await loadPoems();
  const imgs = Object.keys(POEMS).map(n => new Promise(done => {
    const im = new Image();
    im.onload = () => { portraits[n] = im; done(); };
    im.onerror = done;                                 // 絵が無くても牌は作れる
    im.src = `img/z${pad2(n)}.webp`;
  }));
  const font = document.fonts ? Promise.all([document.fonts.load('700 40px "Noto Serif JP"', 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわゐゑをんがぎぐげござじずぜぞだぢづでどばびぶべぼ'), document.fonts.load('700 26px "Noto Sans JP"', 'その天皇六歌仙姫坊主他')]).catch(() => {}) : null;
  await Promise.all([...imgs, Promise.race([font, new Promise(r => setTimeout(r, 4000))])]);
}

// ===== 牌の絵 =====
const FW = 224, FH = 314;                              // 牌の表の大きさ（px）
// 牌の文字は、明朝体の太字（小さくても線がはっきり見える）。大きさは、上の句も下の句もすべて同じ。ふりがなは付けない
const TILE_FONT = '700 40px "Noto Serif JP", serif', LABEL_FONT = '700 26px "Noto Sans JP", sans-serif', COLS = [171, 112, 53];
// 縦書きの1行。高さ box に入りきらないときは、字の大きさは変えずに間だけ詰める
function column(g, text, cx, box) {
  const ch = [...text], pitch = Math.min(40, box / ch.length);
  g.font = TILE_FONT;
  ch.forEach((c, i) => g.fillText(c, cx, 17 + pitch * (i + .5)));
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function drawFace(id) {
  const c = document.createElement('canvas'); c.width = FW; c.height = FH;
  const g = c.getContext('2d'), n = R.poemOf(id), p = POEMS[n], cat = R.faceCat(n), col = CAT_COLOR[cat];
  const gold = n === R.SPECIAL;                       // 権中納言定家（編者）の牌は、金色で光沢のある札にする
  if (gold) {
    const bg = g.createLinearGradient(0, 0, FW, FH);
    [[0, '#d9a21c'], [.22, '#f7d774'], [.4, '#fff6cf'], [.5, '#f9dc7c'], [.72, '#e6ad25'], [1, '#b8820e']].forEach(([o, c]) => bg.addColorStop(o, c));
    g.fillStyle = bg; g.fillRect(0, 0, FW, FH);
    // 斜めに走る光の筋（つや）
    g.save(); g.globalAlpha = .55; g.fillStyle = '#fffdf2';
    g.beginPath(); g.moveTo(FW * .05, FH); g.lineTo(FW * .32, FH); g.lineTo(FW * .95, 0); g.lineTo(FW * .68, 0); g.closePath(); g.fill();
    g.globalAlpha = .35; g.beginPath(); g.moveTo(FW * .38, FH); g.lineTo(FW * .44, FH); g.lineTo(FW * 1.07, 0); g.lineTo(FW * 1.01, 0); g.closePath(); g.fill();
    g.restore();
    const fr = g.createLinearGradient(0, 0, FW, FH);
    [[0, '#7a5600'], [.45, '#e8bb3a'], [.55, '#fff0b0'], [1, '#6b4a00']].forEach(([o, c]) => fr.addColorStop(o, c));
    g.lineWidth = 12; g.strokeStyle = fr; roundRect(g, 8, 8, FW - 16, FH - 16, 23); g.stroke();
  } else {
    g.fillStyle = CAT_TINT[cat]; g.fillRect(0, 0, FW, FH);
    g.lineWidth = 12; g.strokeStyle = col; roundRect(g, 8, 8, FW - 16, FH - 16, 23); g.stroke();
  }
  g.fillStyle = '#16130f'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (R.isUpper(id)) {
    p.yomihuda.split('<br>').forEach((t, i) => column(g, t, COLS[i], i < 2 ? 280 : 211));
    g.save(); g.beginPath(); g.arc(49, 262, 32, 0, Math.PI * 2); g.closePath();
    g.fillStyle = '#fff'; g.fill(); g.clip();
    if (portraits[n]) g.drawImage(portraits[n], 17, 230, 64, 64);
    g.restore();
    g.lineWidth = 4; g.strokeStyle = gold ? CAT_COLOR.editor : col; g.beginPath(); g.arc(49, 262, 32, 0, Math.PI * 2); g.stroke();
  } else {
    // 取り札は濁点なし。データに濁点が残っている歌（5・12・40・59番）もそろえる
    p.torihuda.split('<br>').forEach((t, i) => column(g, strip(t).normalize('NFD').replace(/\u3099/g, '').normalize('NFC'), COLS[i], 232));
    const s = STAMP[gold ? 'editor' : cat], w = s.length * 28 + 22;
    g.fillStyle = gold ? CAT_COLOR.editor : col; roundRect(g, FW / 2 - w / 2, 256, w, 38, 8); g.fill();
    g.fillStyle = '#fff'; g.font = LABEL_FONT; g.fillText(s, FW / 2, 276);
  }
  return c;
}

// ===== 3D の部品 =====
const TW = 1, TH = 1.4, TT = .62;                      // 牌の横・縦・厚み
let renderer, scene, cam, hud, hcam, feltMat, wallMesh, petals, tileGeo, faceGeo, bodyMat, wallTop = 2;
const faceMats = new Map();
function faceMat(id) {
  if (!faceMats.has(id)) {
    const t = new THREE.CanvasTexture(drawFace(id));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    faceMats.set(id, new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  }
  return faceMats.get(id);
}
const BEVEL = .05, CORNER = .12;                        // 牌のふちの面取りと、平らな面の角の丸み
function roundShape(w, h, r) {                         // 角の丸い四角（w・h は半分の長さ）
  const s = new THREE.Shape();
  s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h);
  s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h);
  return s;
}
// 角の丸い平らな板。絵は板いっぱいに貼る
function roundPlane(w, h, r) {
  const g = new THREE.ShapeGeometry(roundShape(w, h, r), 8), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + w) / (w * 2), (p.getY(i) + h) / (h * 2));
  return g;
}
function slab(z0, z1, color) {                         // 角の丸い板（厚み z0〜z1）
  const b = BEVEL, s = roundShape(TW / 2 - b, TH / 2 - b, CORNER);
  const g = new THREE.ExtrudeGeometry(s, { depth: z1 - z0 - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, z0 + b);
  const n = g.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(color);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function joinGeo(a, b) {
  const g = new THREE.BufferGeometry();
  ['position', 'normal', 'color'].forEach(k => {
    const x = a.attributes[k].array, y = b.attributes[k].array, o = new Float32Array(x.length + y.length);
    o.set(x); o.set(y, x.length); g.setAttribute(k, new THREE.BufferAttribute(o, 3));
  });
  return g;
}
function initGL() {
  renderer = new THREE.WebGLRenderer({ canvas: $('um-canvas'), antialias: true, alpha: true });
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene(); hud = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(32, 1, 1, 200);
  hcam = new THREE.OrthographicCamera(0, 1, 0, -1, -500, 500);
  const addLights = (s, shadow) => {
    s.add(new THREE.HemisphereLight(0xffffff, 0xc9b79a, 1.9));
    const d = new THREE.DirectionalLight(0xfff3dd, 1.9);
    if (shadow) {
      d.position.set(-9, 20, 8); d.castShadow = true; d.shadow.mapSize.set(1024, 1024);
      const c = d.shadow.camera; c.left = c.bottom = -17; c.right = c.top = 17; c.far = 50; d.shadow.radius = 4; d.shadow.bias = -.002;
    } else d.position.set(-200, 400, 500);
    s.add(d);
  };
  addLights(scene, true); addLights(hud, false); initLens();
  tileGeo = joinGeo(slab(-TT / 2, -TT / 2 + .24, 0x1f7a52), slab(-TT / 2 + .2, TT / 2, 0xfbf6e6));   // 背は取り札のふちと同じ緑
  faceGeo = roundPlane(TW / 2 - BEVEL, TH / 2 - BEVEL, CORNER);   // 牌の平らな面とぴったり同じ形（四角い板だと角がとがって見える）
  bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42 });
  // 卓（毛氈と木のふち）
  feltMat = new THREE.MeshStandardMaterial({ color: 0xb5374a, roughness: .95 });
  const felt = new THREE.Mesh(new THREE.BoxGeometry(22, .5, 22), feltMat); felt.position.y = -.25; felt.receiveShadow = true; scene.add(felt);
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a2a16, roughness: .55 });
  [[0, 11.35, 23.5, .8], [0, -11.35, 23.5, .8], [11.35, 0, .8, 22], [-11.35, 0, .8, 22]].forEach(([x, z, w, d]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, .9, d), wood); m.position.set(x, -.12, z); m.receiveShadow = m.castShadow = true; scene.add(m);
  });
  const gold = new THREE.Mesh(new THREE.RingGeometry(3.42, 3.5, 4, 1, Math.PI / 4), new THREE.MeshBasicMaterial({ color: 0xe0b84c, transparent: true, opacity: .55 }));
  gold.rotation.x = -Math.PI / 2; gold.position.y = .01; scene.add(gold);
  // 山（まん中に積む。残りの枚数だけ描く）
  wallMesh = new THREE.InstancedMesh(tileGeo, bodyMat, 200); wallMesh.castShadow = wallMesh.receiveShadow = true; wallMesh.frustumCulled = false;
  const m4 = new THREE.Matrix4(), q = quat(X, Math.PI / 2), s = .62;
  for (let i = 0; i < 200; i++) {
    const l = Math.floor(i / 30), k = i % 30;
    m4.compose(new THREE.Vector3((k % 6 - 2.5) * .66, l * .4 + .2, (Math.floor(k / 6) - 2) * .91), q, new THREE.Vector3(s, s, s));
    wallMesh.setMatrixAt(i, m4);
  }
  scene.add(wallMesh);
}
function tileMesh(id, faceUp) {
  const g = new THREE.Group(), body = new THREE.Mesh(tileGeo, bodyMat);
  body.castShadow = body.receiveShadow = true; body.userData.id = id;
  g.add(body); g.userData = { id, body };
  if (faceUp) showFace(g);
  return g;
}
function showFace(g) {
  if (g.userData.face) return;
  const f = new THREE.Mesh(faceGeo, faceMat(g.userData.id)); f.position.z = TT / 2 + .006; g.add(f); g.userData.face = f;
}

// ===== 動き =====
let speed = opt.speed === 2 ? 2 : 1;                   // 「速さ」ボタン。この端末に覚えておく
const tweens = new Set();
const ease = t => 1 - (1 - t) ** 3;
function tween(o, to, ms, { arc = 0, delay = 0 } = {}) {
  tweens.forEach(t => { if (t.o === o) { tweens.delete(t); t.done(); } });
  return new Promise(done => tweens.add({
    o, t: -delay, ms, arc, done,
    p0: o.position.clone(), q0: o.quaternion.clone(), s0: o.scale.x,
    p1: to.p || o.position.clone(), q1: to.q || o.quaternion.clone(), s1: to.s ?? o.scale.x,
  }));
}
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const quat = (axis, a) => new THREE.Quaternion().setFromAxisAngle(axis, a);
const yaw = side => quat(Y, side * Math.PI / 2);       // 0 手前（あなた）・1 右・2 向かい・3 左
const FLAT = quat(X, -Math.PI / 2);
const at = (side, x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(yaw(side));
const RS = 1.1;                                        // 捨て牌の大きさ
function riverPose(side, i, n) {
  const row = Math.floor(i / 5), rows = Math.ceil(n / 5), pitch = Math.min(1.6, 3.3 / Math.max(1, rows - 1));
  return { p: at(side, (i % 5 - 2) * 1.15, TT * RS / 2 + row * .004, 3.75 + row * pitch), q: yaw(side).multiply(FLAT), s: RS };
}
function poemPose(side, k, half, n) {                  // 上の句が右、下の句が左（縦書きの順）
  const step = Math.min(2.15, 17.4 / n), w = Math.min(1.02, step * .48);
  return { p: at(side, -8.6 + k * step + (1 - half) * w, TT / 2 + k * .012 + half * .006, 8.95), q: yaw(side).multiply(FLAT), s: 1 };
}
function handPose(side, k, n) { return { p: at(side, (k - (n - 1) / 2) * 1.15, TH * 1.1 / 2, 10.35), q: yaw(side), s: 1.1 }; }

// ===== 局の状態 =====
let game = { season: 'spring', dealer: 0 };
let round = null, run = 0;                             // run：やめた・やり直したとき、前の流れを止めるための番号
const meshes = new Map();                              // 卓の上の牌 id → Group
const hand = new Map();                                // 手牌（hud）id → Group
let fresh = [], sel = null, ask = null, lastSpot = null;
const reached = new Set();
const sleep = ms => new Promise(r => { let left = ms; const step = () => { left -= 16 * speed; if (left <= 0) r(); else setTimeout(step, 16); }; step(); });
class Stop extends Error {}
const alive = my => { if (my !== run) throw new Stop(); };

function addTable(id, faceUp, pose) {
  const g = tileMesh(id, faceUp);
  if (pose) { g.position.copy(pose.p); g.quaternion.copy(pose.q); g.scale.setScalar(pose.s); }
  meshes.set(id, g); scene.add(g);
  return g;
}
// 手牌（hud）の牌を卓（scene）へ移す
function handToTable(id) {
  const src = hand.get(id), g = addTable(id, true);
  g.position.copy(fromHand(src)); g.quaternion.copy(cam.quaternion);
  hud.remove(src); hand.delete(id);
  return g;
}
const wallPose = () => ({ p: new THREE.Vector3(0, wallTop + .4, 0), q: quat(X, Math.PI / 2), s: .62 });
function syncWall() { wallMesh.count = round.wall.length; wallTop = Math.ceil(round.wall.length / 30) * .4; $('um-wall').textContent = T.wall(round.wall.length); }
function layoutTable(ms = 260) {
  round.players.forEach((p, side) => {
    p.river.forEach((id, i) => { const g = meshes.get(id); if (g && g !== lastSpot) { g.userData.flat = true; tween(g, riverPose(side, i, p.river.length), ms); } });
    p.poems.forEach((n, k) => [0, 1].forEach(h => { const g = meshes.get(n * 2 + h); if (g) { g.userData.flat = true; tween(g, poemPose(side, k, h, p.poems.length), ms); } }));
    if (side) p.hand.forEach((id, k) => { const g = meshes.get(id); if (g) tween(g, handPose(side, k, p.hand.length), ms); });
  });
}

// 手牌の並び：上の句 → 下の句、種類ごと。引いたばかりの牌は最後に離して置く
const catRank = id => R.CATS.indexOf(R.faceCat(R.poemOf(id)));
const kana = id => { const p = POEMS[R.poemOf(id)]; return R.isUpper(id) ? p.yomihuda : p.torihuda; };
function handOrder() {
  const h = round.players[0].hand, old = h.filter(id => !fresh.includes(id));
  old.sort((a, b) => (a & 1) - (b & 1) || catRank(a) - catRank(b) || (kana(a) < kana(b) ? -1 : 1));
  return { old, neu: h.filter(id => fresh.includes(id)) };
}
let view = { w: 1, h: 1, tile: 60, rows: 1, per: 6, hx: 0, handTop: 0, pad: 10, main: null };
function handSpots() {
  const { old, neu } = handOrder(), all = [...old, ...neu], { hx, h, tile, rows, pad } = view, th = tile * TH, out = new Map();
  const per = rows === 1 ? all.length : Math.max(view.per, Math.ceil(all.length / rows));
  all.forEach((id, i) => {
    const row = Math.floor(i / per), gap = rows === 1 && old.length ? tile * .22 * (neu.includes(id) ? .5 : neu.length ? -.5 : 0) : 0;
    const x = hx + (i % per - (per - 1) / 2) * (tile + 3) + gap;
    const y = h - pad - th / 2 - (rows - 1 - row) * (th + 6);
    out.set(id, { p: new THREE.Vector3(x, -(y - (sel === id ? tile * .16 : 0)), sel === id ? 60 : 0), q: quat(X, -.12), s: tile });
  });
  return out;
}
function layoutHand(ms = 200) {
  if (!round) return;
  const spots = handSpots();
  hand.forEach((g, id) => { if (!spots.has(id)) { hud.remove(g); hand.delete(id); } });
  spots.forEach((s, id) => {
    let g = hand.get(id);
    if (!g) {
      g = tileMesh(id, true); g.userData.body.castShadow = g.userData.body.receiveShadow = false;
      g.position.set(s.p.x, s.p.y + view.tile * 1.2, 60); g.quaternion.copy(quat(X, -1.2)); g.scale.setScalar(view.tile * .9);
      hand.set(id, g); hud.add(g);
    }
    tween(g, s, ms);
  });
  showRiver();
  showStamps();
}

// ===== 虫眼鏡（卓の上の牌を大きく見る） =====
// マウスは牌に乗せている間、指は卓を押さえている間だけ出す。卓を真上から描いた絵（lensRT）を、丸いレンズに貼る
// （真上からなら、手前の山や重なった牌に隠れず、遠くの牌もつぶれない）。
// 向かいや左右の人の牌は逆さ・横向きなので、レンズの中の絵を回して、読める向きにする
let lens = null, lensRT, lensCam;
const lensAt = { on: false, x: 0, y: 0, touch: false, id: null, angle: 0, show: 0, r: 80 };
function initLens() {
  lensRT = new THREE.WebGLRenderTarget(400, 400, { samples: 4 });
  lensRT.texture.colorSpace = THREE.SRGBColorSpace;
  lensCam = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 40); lensCam.up.set(0, 0, -1);
  lens = new THREE.Group(); lens.visible = false; lens.renderOrder = 10;
  const flat = (geo, o) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false, transparent: true, ...o })); lens.add(m); return m; };
  const grip = flat(new THREE.PlaneGeometry(.2, .85), { color: 0x6b3d1e }); grip.position.set(.98, -.98, 0); grip.rotation.z = Math.PI / 4; grip.renderOrder = 11;
  flat(new THREE.CircleGeometry(1.1, 48), { color: 0xd9a520 }).renderOrder = 12;
  flat(new THREE.CircleGeometry(1.03, 48), { color: 0x7a5310 }).renderOrder = 13;
  const glass = flat(new THREE.CircleGeometry(1, 48), { map: lensRT.texture }); glass.renderOrder = 14; lens.userData.glass = glass;
  const shine = flat(new THREE.RingGeometry(.84, .9, 24, 1, 1.9, .9), { color: 0xffffff, opacity: .55 }); shine.renderOrder = 15;
  hud.add(lens);
}
// 画面の点のそばにある、表の見えている卓の牌
function tileNear(x, y) {
  const p = new THREE.Vector3(), v = view.main;
  if (!v || y < view.h - v.y - v.h || y > view.h - v.y || !rayAt(x, y).ray.intersectPlane(new THREE.Plane(Y, -TT), p)) return null;
  let best = null, bd = 1.25;
  meshes.forEach((g, id) => { if (!g.userData.face || !g.userData.flat) return; const d = Math.hypot(g.position.x - p.x, g.position.z - p.z); if (d < bd) { bd = d; best = id; } });
  return best;
}
function seatOf(id) { return round.players.findIndex(p => p.river.includes(id) || p.poems.includes(R.poemOf(id))); }
function moveLens(x, y, touch) {
  const ok = round && !$('um-poem').classList.contains('on') && $('um-panel').classList.contains('hidden');
  const id = ok ? tileNear(x, y) : null;
  if (id == null) { hideLens(); return; }
  Object.assign(lensAt, { on: true, x, y, touch });
  if (lensAt.id !== id) {
    lensAt.id = id;
    const cap = $('um-lens-cap'); cap.textContent = describe(id); cap.classList.add('on');
  }
}
function hideLens() { lensAt.on = false; lensAt.id = null; $('um-lens-cap').classList.remove('on'); $('um-top').classList.remove('faint'); }
function drawLens(dt) {
  if (lensAt.on && (!round || !meshes.has(lensAt.id) || seatOf(lensAt.id) < 0 || $('um-poem').classList.contains('on'))) hideLens();   // 見ている間に牌が動いた
  const L = lensAt, v = view.main;
  L.show += ((L.on ? 1 : 0) - L.show) * Math.min(1, dt * 16);
  lens.visible = L.show > .03;
  if (!lens.visible) return;
  if (L.on) {
    const g = meshes.get(L.id), want = -seatOf(L.id) * Math.PI / 2;   // その人の席の向きの分だけ回すと、読める向きになる
    L.angle += Math.atan2(Math.sin(want - L.angle), Math.cos(want - L.angle)) * Math.min(1, dt * 14);
    L.r = Math.min(105, Math.max(72, view.w * .19));
    // 牌の中心から、指やマウスのほうへ少しだけずらす（なぞると動いて見える）
    const p = new THREE.Vector3(); rayAt(L.x, L.y).ray.intersectPlane(new THREE.Plane(Y, -TT), p);
    const half = 1.02 * g.scale.x;
    lensCam.left = lensCam.bottom = -half; lensCam.right = lensCam.top = half; lensCam.updateProjectionMatrix();
    lensCam.position.set(g.position.x * .75 + p.x * .25, 20, g.position.z * .75 + p.z * .25);
    lensCam.lookAt(lensCam.position.x, 0, lensCam.position.z);
  }
  const size = Math.round(L.r * 2 * renderer.getPixelRatio());
  if (lensRT.width !== size) lensRT.setSize(size, size);
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(lensRT); renderer.setClearColor(feltMat.color, 1); renderer.clear(); renderer.render(scene, lensCam);
  renderer.setRenderTarget(null); renderer.setClearColor(0x000000, 0); renderer.shadowMap.autoUpdate = true;
  // 置く場所：指のときは隠れないように指の上、マウスのときは矢印の少し上
  const lift = L.touch ? L.r + 46 : L.r * .5, m = L.r * 1.15;
  const sx = Math.min(view.w - m, Math.max(m, L.x)), sy = Math.min(view.h - m, Math.max(m, L.y - lift));
  // 上の点数表示に重なるときは、見ている間だけ表示を薄くする
  $('um-top').classList.toggle('faint', L.on && sy - L.r * 1.1 < $('um-top').offsetHeight);
  lens.position.set(sx, -sy, 400); lens.scale.setScalar(L.r * (.6 + .4 * L.show));
  lens.userData.glass.rotation.z = L.angle;
  const cap = $('um-lens-cap'); cap.style.left = `${Math.min(view.w - cap.offsetWidth / 2 - 6, Math.max(cap.offsetWidth / 2 + 6, sx))}px`;
  const below = sy + L.r * 1.15 + 6, over = sy - L.r * 1.15 - cap.offsetHeight - 6;
  cap.style.top = `${L.touch && over > 0 ? over : below}px`;
}
let press = null;                                      // 指で卓を押さえている間 { x, y, t, moved }
function lensHint() {                                  // はじめて場に牌がたまったとき、1回だけ知らせる
  if (opt.lensSeen || !round || round.river().length < 4) return;
  opt.lensSeen = 1; saveOpt();
  toast(window.matchMedia('(hover: hover)').matches ? T.lensMouse : T.lensTouch, 3600);
}

// ===== スタンプ欄（5種類。歌がそろうたびに埋まり、3種類であがれる） =====
let stampKey = '';
// 桜の花びらのスタンプ：そろえた歌1首につき1枚。押した向きが少しずつちがって見えるように傾ける
const PETAL = '<svg viewBox="0 0 20 24" aria-hidden="true"><path d="M10 23.5C1 18-2 8 5.5 .5L10 7 14.5 .5C22 8 19 18 10 23.5Z"/></svg>';
const TILT = [-14, 9, -5, 16, -10, 5];
function showStamps() {
  if (!round) return;
  const { counts, kinds } = round.score(0), key = R.CATS.map(c => counts[c]).join();
  if (key === stampKey) return;
  const old = stampKey.split(','), box = $('um-stamps'); stampKey = key;
  box.innerHTML = `<p class="um-stamp-head">${T.stampHead(kinds, R.WIN_KINDS)}</p>`;
  R.CATS.forEach((c, i) => {
    const b = document.createElement('button'), n = counts[c], was = Number(old[i] || 0), pts = T.pts(R.POINTS[c] * Math.max(1, n)); b.type = 'button';   // 点は、そろえた歌の合計（まだのときは1首分）
    b.className = `um-stamp ${c}${n ? ' on' : ''}${n > was ? ' press' : ''}`; b.setAttribute('aria-label', `${T.cat[c]} ×${n} ${pts}`); b.style.setProperty('--c', CAT_COLOR[c]);
    b.innerHTML = `<span>${catName(c).replace('Six ', '<span class="um-long">Six </span>')}</span><b>${pts}</b><span class="um-petals">${Array.from({ length: n }, (_, k) => `<i${k >= was ? ' class="new"' : ''} style="--r:${TILT[k % TILT.length]}deg">${PETAL}</i>`).join('')}</span>`;
    b.addEventListener('click', () => showKind(c)); box.appendChild(b);
  });
}
// スタンプをタップ：その種類の歌を見る
function showKind(c) {
  if (!round) return;
  const mine = new Set(round.players[0].poems), list = round.deck.filter(n => R.catOf(n) === c);
  panel(`${T.cat[c]}　${T.pts(R.POINTS[c])}`, `<p class="um-note">${T.stampNote(catName(c), list.length, round.deck.length)}</p>${poemList(list, mine)}`, [[T.close, closePanel]]);
}

// ===== 画面の大きさ =====
function resize() {
  const box = $('game-section').getBoundingClientRect(), w = box.width, h = box.height;
  if (!renderer || w < 2 || h < 2) return;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(w, h, false);
  const hs = round ? round.handSize : R.HAND, n = hs + 1;
  // スタンプ欄：横長の画面は卓の左の空き、縦長の画面は手牌のすぐ上に1行
  const side = w / h > 1.3, phone = !side && w < 600, aim = $('um-stamps'); aim.classList.toggle('side', side);
  const name = $('um-hand-name'), low = side && h <= 480, river = $('um-river');
  name.innerHTML = ruby(T.yourHand); name.classList.toggle('low', low);
  const pad = 10, bar = $('um-bar').offsetHeight + 4, top = $('um-top').offsetHeight + 4;
  let rows = 1, per = n, tile, rc, rw, hx = w / 2;
  if (phone) {
    // スマホの縦画面：下を左右に分けて、左に手牌、右に捨て牌（見比べやすいように）。
    // 手牌の列の数 c と捨て牌の列の数 k を、牌が同じ大きさで、いちばん大きくなるように選ぶ（卓は高さの2割は残す）
    const free = h - top - bar - aim.offsetHeight - 5 - name.offsetHeight - pad - Math.max(110, h * .2);
    let best = -1;
    for (const c of [2, 3]) for (const k of [2, 3]) {
      const r = Math.ceil(n / c), t = Math.min(110, (free - 6 * r) / (r * TH + .18), (w - 24 - 7 * k - 3 * c) / (c + k));
      if (t + (k - 2) * 4 > best) { best = t + (k - 2) * 4; tile = t; per = c; rows = r; rc = k; }
    }
    rw = Math.floor(rc * (tile + 4) + (rc - 1) * 3 + 14); hx = (w - rw) / 2 + 2;
  } else {
    tile = Math.min(98, (w - 24) / (n + .35) - 3, h * .17);
    if (tile < 62 && h > w) { rows = 2; per = Math.ceil(n / 2); tile = Math.min(86, (w - 16) / per - 3, h * .115); }   // 縦長の画面は2段にして、字を読みやすく
    // 右の捨て牌の一覧の分だけ、卓を左に寄せる
    rw = Math.round(!side ? Math.min(200, Math.max(100, w * .29)) : w > 1000 ? 218 : Math.max(112, w * .17)); rc = rw > 160 ? 3 : 2;
  }
  // 「あなたの手牌」の見出し：手牌の列と同じ幅で、すぐ上に置く。低い画面では高さが足りないので、手牌の左に置く
  const rowW = per * (tile + 3) + (rows === 1 ? tile * .22 : 0);
  const bare = rows * (tile * TH + 6) + pad + tile * .18, tiles = bare + (low ? 0 : name.offsetHeight), handH = tiles + (side ? 0 : aim.offsetHeight + 5);
  $('um-bar').style.bottom = `${handH}px`;
  aim.style.bottom = `${side ? handH + bar + 6 : tiles}px`;
  name.style.width = low ? '' : `${rowW}px`; name.style.left = low ? '8px' : `${hx - rowW / 2}px`; name.style.right = low ? `${(w + rowW) / 2 + 8}px` : '';
  name.style.bottom = `${low ? pad + tile * TH / 2 : bare}px`;
  $('um-poem').style.bottom = `${side && h > 780 ? handH : pad}px`;   // スマホや低い画面では手牌に重ねて、そろった上下の牌を隠さない
  $('um-river-list').style.gridTemplateColumns = `repeat(${rc}, minmax(0, 1fr))`;
  river.classList.toggle('phone', phone);
  // スマホの縦画面は右下（見出しを手牌の見出しとそろえる）、ほかは卓の右
  river.style.width = `${rw}px`; river.style.top = `${phone ? h - tiles : top}px`; river.style.bottom = `${phone ? 2 : handH + bar}px`;
  $('um-poem').style.left = side ? `${(w - rw) / 2}px` : '';
  view = { w, h, tile, rows, per, hx, pad, handTop: h - bare, main: { x: 0, y: handH + bar, w: phone ? w : w - rw, h: Math.max(60, h - handH - bar - top) } };
  hcam.left = 0; hcam.right = w; hcam.top = 0; hcam.bottom = -h; hcam.updateProjectionMatrix();
  fitCamera(view.main);
  if (round) layoutHand(0);
}
// 卓の四すみとロボットの手牌が、ちょうど入る距離までカメラを引く
function fitCamera(v) {
  const asp = v.w / v.h, pitch = THREE.MathUtils.degToRad(asp > 1.3 ? 50 : 62);
  cam.aspect = asp; cam.updateProjectionMatrix();
  const pts = [[-11.7, 0, 11.7], [11.7, 0, 11.7], [-11.7, 0, -11.7], [11.7, 0, -11.7], [0, 1.6, -10.6]].map(p => new THREE.Vector3(...p));
  const put = (d, ty) => {
    cam.position.set(0, Math.sin(pitch) * d, Math.cos(pitch) * d + ty); cam.lookAt(0, 0, ty); cam.updateMatrixWorld(); camTy = ty;
    const q = pts.map(p => p.clone().project(cam));
    return { t: Math.max(...q.map(p => p.y)), b: Math.min(...q.map(p => p.y)), x: Math.max(...q.map(p => Math.abs(p.x))) };
  };
  const centred = d => {                               // 上下の余白が同じになるように、見る点を前後にずらす
    let a = -15, b = 15, e;
    for (let j = 0; j < 16; j++) { const m = (a + b) / 2; e = put(d, m); if (e.t + e.b > 0) b = m; else a = m; }
    return e;
  };
  let lo = 24, hi = 200;
  for (let k = 0; k < 24; k++) { const d = (lo + hi) / 2, e = centred(d); if (e.x < .985 && e.t < .97 && e.b > -.97) hi = d; else lo = d; }
  centred(hi);
  camBase = { p: cam.position.clone(), look: new THREE.Vector3(0, 0, camTy) };   // 視点を寄せるときの、もとの位置（向きは fitCamera のまま）
  if (typeof applyLean === 'function') applyLean(0);
}
// 画面の点から卓へのびる線
function rayAt(x, y) {
  const v = view.main, ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(x / v.w * 2 - 1, -(y - (view.h - v.y - v.h)) / v.h * 2 + 1), cam);
  return ray;
}
// 手牌の画面上の位置から見た、卓の手前のあたり（捨て牌が手もとから飛んでいく始点）
function fromHand(g) {
  const p = new THREE.Vector3(), r = rayAt(g.position.x, -g.position.y).ray;
  if (!r.intersectPlane(new THREE.Plane(Y, 2), p) || p.length() > 40) p.set(0, 2, 16);
  return p;
}
// 卓の真ん中の上に、大きく見せる位置
function showPose(dx = 0) {
  const v = view.main, s = v.w / v.h > 1.3 ? 4.2 : 5.4, dir = new THREE.Vector3();
  cam.getWorldDirection(dir);
  return { p: cam.position.clone().addScaledVector(dir, cam.position.length() * .6).add(new THREE.Vector3(dx * s * 1.04, dx ? 1.2 : 0, 0)), q: cam.quaternion.clone(), s };
}

// ===== 季節の景色（花びら・ほたる・もみじ・雪） =====
function setScenery() {
  feltMat.color.setHex(THEME[game.season].felt);
  $('game-section').dataset.season = game.season;
  if (petals) { scene.remove(petals); petals.geometry.dispose(); petals.material.map.dispose(); petals.material.dispose(); petals = null; }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  if (game.season === 'summer' || game.season === 'winter') {
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 30), col = game.season === 'summer' ? '235,255,120' : '255,255,255';
    r.addColorStop(0, `rgba(${col},1)`); r.addColorStop(.35, `rgba(${col},.8)`); r.addColorStop(1, `rgba(${col},0)`); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  } else if (game.season === 'spring') { g.fillStyle = '#ffc1d4'; g.beginPath(); g.ellipse(32, 32, 13, 24, .6, 0, 7); g.fill(); }
  else { g.font = '44px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🍁', 32, 35); }
  const n = window.innerWidth < 700 ? 34 : 60, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([(Math.random() - .5) * 34, Math.random() * 14, (Math.random() - .5) * 30], i * 3);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  petals = new THREE.Points(geo, new THREE.PointsMaterial({ map, size: .75, transparent: true, depthWrite: false, opacity: .85 }));
  petals.frustumCulled = false;
  scene.add(petals);
}
function movePetals(dt, t) {
  if (!petals) return;
  const a = petals.geometry.attributes.position, fly = game.season === 'summer';
  for (let i = 0; i < a.count; i++) {
    a.array[i * 3] += Math.sin(t * .9 + i) * dt * .7;
    a.array[i * 3 + 1] += fly ? Math.sin(t * .7 + i * 2) * dt * .5 : -dt * (.7 + i % 5 * .16);
    if (a.array[i * 3 + 1] < 0) a.array[i * 3 + 1] = 14;
  }
  a.needsUpdate = true;
  if (fly) petals.material.opacity = .55 + Math.sin(t * 2) * .3;
}

let prev = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, Math.max(0, now - prev) / 1000); prev = now;
  if (!document.body.classList.contains('game-active') || !view.main) return;
  tweens.forEach(t => {
    t.t += dt * 1000 * speed;
    if (t.t < 0) return;
    const k = t.ms <= 0 ? 1 : Math.min(1, t.t / t.ms), e = ease(k);
    t.o.position.lerpVectors(t.p0, t.p1, e); t.o.position.y += Math.sin(Math.PI * e) * t.arc;
    t.o.quaternion.slerpQuaternions(t.q0, t.q1, e); t.o.scale.setScalar(t.s0 + (t.s1 - t.s0) * e);
    if (k === 1) { tweens.delete(t); t.done(); }
  });
  movePetals(dt, now / 1000);
  applyLean(dt);
  const v = view.main;
  drawLens(dt);
  renderer.setViewport(0, 0, view.w, view.h); renderer.clear();
  renderer.setViewport(v.x, v.y, v.w, v.h); renderer.render(scene, cam);
  renderer.clearDepth(); renderer.setViewport(0, 0, view.w, view.h); renderer.render(hud, hcam);
}

// ===== 表示（DOM） =====
let toastT = 0;
function toast(msg, ms = 1900, big = '') {   // big … あがり（win）・負け（lose）の大きな文字
  const t = $('um-toast'); t.innerHTML = ruby(msg); t.className = big ? `big ${big}` : ''; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms);
}
// 文の中の「手牌・捨て牌・牌」にふりがなを付ける（タグはここで付けるものだけ）
const ruby = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/捨て牌|手牌|牌|六歌仙|編者/g, w => ({ 編者: '<ruby>編者<rt>へんじゃ</rt></ruby>', 六歌仙: '<ruby>六歌仙<rt>ろっかせん</rt></ruby>', 手牌: '<ruby>手牌<rt>てはい</rt></ruby>', 捨て牌: '<ruby>捨<rt>す</rt></ruby>て<ruby>牌<rt>はい</rt></ruby>', 牌: '<ruby>牌<rt>はい</rt></ruby>' })[w]);
const catName = c => ruby(T.cat[c]);                    // 種類の名前（六歌仙・編者はふりがな付き）
const say = msg => { $('um-say').innerHTML = msg ? `<span>${ruby(msg)}</span>` : ''; };
const chip = (c, n) => `<span class="um-chip ${c}${n ? ' on' : ''}" style="--c:${CAT_COLOR[c]}"><u>${T.short[c]}</u>${n > 1 ? `<b>${n}</b>` : ''}</span>`;
function plates() {
  showRiver();
  requestAnimationFrame(() => { const r = $('um-river'); if (!r.classList.contains('phone')) r.style.top = `${$('um-top').offsetHeight + 4}px`; });   // 「あと1種類」で上の表示が高くなっても重ならないように
  round.players.forEach((p, i) => {
    const s = round.score(i), el = $(`um-plate-${i}`);
    el.classList.toggle('turn', round.turn === i && round.phase !== 'over');
    el.classList.toggle('reach', reached.has(i));
    el.innerHTML = `<span class="um-who"><i>${FACES[i]}</i><b class="um-name">${T.names[i]}</b><em>${T.pts(s.total)}</em></span>${i ? `<span class="um-chips">${R.CATS.map(c => chip(c, s.counts[c])).join('')}</span>` : ''}${reached.has(i) ? `<span class="um-reach">${T.reach}</span>` : ''}`;
  });
}
function makeButtons(box, list) {
  box.innerHTML = '';
  list.forEach(([label, fn, cls]) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.className = `um-btn ${cls || ''}`;
    b.addEventListener('click', fn); box.appendChild(b);
  });
}
const buttons = list => makeButtons($('um-btns'), list);
let mustAnswer = false;                                // 結果の画面が出ている間は、ほかのパネル（場の牌・ルールなど）で置きかえない
function panel(title, body, btns, must = false) {
  if (mustAnswer && !must) return;
  mustAnswer = must; $('um-toast').classList.remove('on');
  $('um-panel-title').innerHTML = ruby(title);
  const b = $('um-panel-body'); b.innerHTML = '';
  if (typeof body === 'string') b.innerHTML = body; else b.appendChild(body);
  makeButtons($('um-panel-btns'), btns);
  $('um-panel').classList.remove('hidden'); b.scrollTop = 0;
}
const closePanel = () => { mustAnswer = false; $('um-panel').classList.add('hidden'); };

// 選んでいる牌の説明（下の句から歌が分からないように、歌人の名前は上の句のときだけ出す）
function describe(id) {
  const n = R.poemOf(id), text = poemLines(n)[id & 1], cats = T.cat[R.isUpper(id) ? R.catOf(n) : R.faceCat(n)];
  const who = !R.isUpper(id) ? cats : poetName(n) + T.paren(cats);
  return `${text}${EN ? ' — ' : '／'}${who}`;
}

// ===== プレイヤーの操作 =====
// ask … いま聞いていること { mode, done }。答えは done({ type, id })
const waitFor = mode => new Promise(done => { ask = { mode, done: a => { ask = null; sel = null; buttons([]); done(a); } }; sel = null; refreshAsk(); });
function refreshAsk() {
  if (!ask || !round) return;
  const m = ask.mode, list = [];
  if (m === 'turn') {
    if (sel != null) {
      say(describe(sel));
      list.push([T.reselect, () => { sel = null; refreshAsk(); }]);
      list.push([T.discard, () => ask.done({ type: 'discard', id: sel })]);
    } else say(T.yourTurn);
    if (round.canWin(0)) list.unshift([T.win, () => ask.done({ type: 'win' }), 'win']);
  } else if (m === 'win') {
    say(T.winAsk(round.score(0).kinds, round.score(0).total + R.WIN_BONUS, round.topOther(0)));
    list.push([T.win, () => ask.done({ type: 'win' }), 'win'], [T.go, () => ask.done({ type: 'go' })]);
  }
  buttons(list);
  layoutHand(140);
}
const tileImg = (id, w = 84) => { const im = new Image(); im.src = faceMat(id).map.image.toDataURL(); im.width = w; im.height = Math.round(w * FH / FW); im.alt = `${R.isUpper(id) ? T.upper : T.lower} ${poemLines(R.poemOf(id))[id & 1]}`; return im; };
// ロボットが牌を捨ててから、場に置かれるまでの間 { hit, done }。その間に相方の手牌をタップすれば、もらえる。
// 相方を持っていてもいなくても、待つ時間も文も同じ（知らせない）。見逃しても、自分の番に捨て牌の一覧から拾える
let grab = null;
// この回、相方が捨てられたのに、もらわずに見送った歌（苦手札の記録用。画面には出さない）
let passed = new Set();
function tapHand(id) {
  if (grab) {
    if (R.mateOf(id) === round.last.id) { grab.hit = true; if (grab.done) grab.done(); } else toast(T.notMate, 900);
    return;
  }
  if (!ask || ask.mode === 'win') return;
  if (sel != null && R.mateOf(sel) === id) { ask.done({ type: 'meld', id: sel }); return; }
  if (sel === id) { ask.done({ type: 'discard', id }); return; }
  if (sel == null && round.players[0].river.length < 2) toast(T.tapAgain, 2000);
  sel = id; refreshAsk();
}
// 場の牌をタップ。合わせられたら true
function tapRiver(id) {
  if (!ask || ask.mode !== 'turn') return false;
  const mate = R.mateOf(id);
  if (sel === mate) { closePanel(); ask.done({ type: 'pick', id: mate }); return true; }
  if (sel != null) { play('miss'); toast(T.notMate); }
  return false;
}
// 画面右の捨て牌の一覧。新しい順。牌ごとのボタンは作ったら使い回す
const riverEls = new Map();
let riverOrder = [];
function showRiver() {
  const ids = round ? round.river() : [], box = $('um-river-list');
  riverOrder = riverOrder.filter(id => ids.includes(id)); ids.forEach(id => { if (!riverOrder.includes(id)) riverOrder.push(id); });
  $('um-field').innerHTML = ruby(T.field);
  riverEls.forEach((b, id) => { if (!ids.includes(id)) { b.remove(); riverEls.delete(id); } });
  riverOrder.forEach(id => {
    if (riverEls.has(id)) return;
    const b = document.createElement('button'); b.type = 'button'; b.appendChild(tileImg(id));
    b.addEventListener('click', () => tapList(id));
    riverEls.set(id, b); box.prepend(b); box.scrollTop = 0;
  });
  const last = riverOrder[riverOrder.length - 1];
  riverEls.forEach((b, id) => b.classList.toggle('last', id === last));
}
function tapList(id) {
  if (!round || round.riverOwner(id) < 0) return;
  if (!tapRiver(id) && sel == null) showField();       // 手牌を選んでいないときは、大きく見せる
}
function showField() {
  const ids = round ? round.river() : [];
  if (!ids.length) { toast(T.noField); return; }
  const wrap = document.createElement('div'), box = document.createElement('div'); box.className = 'um-grid';
  if (sel != null && ask && ask.mode === 'turn') { const note = document.createElement('p'); note.className = 'um-note'; note.innerHTML = ruby(`${describe(sel)}　${T.fieldPick}`); wrap.appendChild(note); }
  [...riverOrder].reverse().forEach(id => {
    const b = document.createElement('button'); b.type = 'button';
    b.appendChild(tileImg(id));
    b.addEventListener('click', () => { if (!meshes.has(id) || !round || round.riverOwner(id) < 0) return; if (sel == null && ask && ask.mode === 'turn') toast(T.pickFirst); else tapRiver(id); });
    box.appendChild(b);
  });
  wrap.appendChild(box);
  panel(T.field, wrap, [[T.close, closePanel]]);
}
const dot = c => `<span style="color:${CAT_COLOR[c]}">●</span> `;
const breakdown = s => s.kinds ? `<table class="um-table"><tbody>${R.CATS.filter(c => s.counts[c]).map(c => `<tr><th>${dot(c)}${catName(c)} ×${s.counts[c]}</th><td>${s.counts[c] * R.POINTS[c]}</td></tr>`).join('')}${s.quick ? `<tr><th>${T.quick} ×${s.quick}</th><td>+${s.quick * R.QUICK_BONUS}</td></tr>` : ''}${s.bonus ? `<tr><th>${T.bonus}</th><td>+${s.bonus}</td></tr>` : ''}</tbody></table>` : `<p class="um-note">${T.none}</p>`;
// 番号：歌人、その下に歌（スマホでは上の句と下の句で改行）。mine … そろえた歌。渡すと（ゲーム中）、まだそろえていない歌は伏せて、歌人だけ出す
const poemList = (ns, mine) => ns.length ? `<ul class="um-poems">${ns.map(n => {
  const [a, b] = poemLines(n), got = !!mine && mine.has(n), hide = !!mine && !got;
  return `<li><a${hide ? '' : ` href="${n}${EN ? '_en' : ''}.html" target="_blank" rel="noopener"`}><img src="img/z${pad2(n)}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${hide ? '' : `${n}${EN ? ': ' : '：'}`}${poetName(n)}${n === R.SPECIAL ? ` <b class="um-sp">★${T.pts(R.POINTS.editor)}</b>` : ''}${got ? ` <b class="um-got">✓ ${T.got}</b>` : ''}</small>${hide ? '' : `<span class="um-uta" lang="ja"><span lang="ja">${a}</span> <span lang="ja">${b}</span></span>`}</span></a></li>`;
}).join('')}</ul>` : `<p class="um-note">${T.none}</p>`;
function showSeat(i) {
  if (!round) return;
  const s = round.score(i);
  panel(`${FACES[i]} ${T.names[i]}　${T.pts(s.total)}`, breakdown(s) + (s.kinds ? poemList(round.players[i].poems) : ''), [[T.close, closePanel]]);
}

const spot = e => { const r = $('um-canvas').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function pointerMove(e) {
  if (!round || !view.main) return;
  const [x, y] = spot(e);
  if (e.pointerType === 'mouse') { moveLens(x, y, false); return; }
  if (!press) return;
  if (Math.hypot(x - press.x, y - press.y) > 8) press.moved = true;
  moveLens(x, y, true);
}
// 指を離した：さっと触れただけならタップ、押さえて見ていたなら虫眼鏡をしまうだけ
function pointerUp(e) {
  const p = press; press = null;
  if (e.pointerType === 'mouse' || !p) return;
  hideLens();
  if (e.type === 'pointerup' && !p.moved && performance.now() - p.t < 280) tapTable(p.x, p.y);
}
function pointerDown(e) {
  if (!round || !view.main || $('um-poem').classList.contains('on')) return;   // 歌を見せている間のタップは「先へ進む」だけ
  const [x, y] = spot(e);
  if (y >= view.handTop - view.tile * .1) {
    let best = null, bd = Infinity;
    hand.forEach((g, id) => {
      const dx = Math.abs(g.position.x - x), dy = Math.abs(-g.position.y - y);
      if (dx < view.tile * .56 && dy < view.tile * TH * .62 && dx + dy < bd) { bd = dx + dy; best = id; }
    });
    if (best != null) tapHand(best);
    return;
  }
  if (e.pointerType === 'mouse') { tapTable(x, y); return; }
  press = { x, y, t: performance.now(), moved: false };
  try { $('um-canvas').setPointerCapture(e.pointerId); } catch (err) { /* 使えなくてもよい */ }
  moveLens(x, y, true);
}
function tapTable(x, y) {
  if (!round) return;
  const hit = rayAt(x, y).intersectObjects([...meshes.values()].map(g => g.userData.body), false)[0];
  if (!hit) return;
  const id = hit.object.userData.id;
  if (round.phase === 'claim' && id === round.last.id) return;
  if (round.riverOwner(id) >= 0 && !tapRiver(id) && sel == null) showField();
}
function keyDown(e) {
  const skip = $('um-poem').classList.contains('on') && $('um-panel').classList.contains('hidden') && $('um-poem').querySelector('.um-skip');
  if (skip && ['Enter', ' ', 'Escape'].includes(e.key)) { if (!e.target.closest || !e.target.closest('button')) { e.preventDefault(); skip.click(); } return; }
  if (!document.body.classList.contains('game-active') || !ask || !$('um-panel').classList.contains('hidden')) return;
  if (e.key === 'Enter' || e.key === ' ') {
    if (e.target.closest && e.target.closest('button')) return;
    const b = $('um-btns').querySelector('.win, .main'); if (b) { e.preventDefault(); b.click(); }
  } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && ask.mode === 'turn') {
    const { old, neu } = handOrder(), l = [...old, ...neu], i = l.indexOf(sel);
    e.preventDefault(); sel = l[i < 0 ? 0 : (i + (e.key === 'ArrowRight' ? 1 : l.length - 1)) % l.length]; refreshAsk();
  } else if (e.key === 'Escape') { if (ask.mode !== 'win') { sel = null; refreshAsk(); } }
}

// ===== 画面いっぱいの演出（桜吹雪・花火・稲妻） =====
// 同じ canvas を使い、新しい演出が始まったら前のものは止まる。「動きを減らす」設定の端末では出さない
let fxNo = 0;
function fxStart() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const c = $('um-fx'), g = c.getContext('2d'), { w, h } = view, dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = w * dpr; c.height = h * dpr; g.scale(dpr, dpr); c.classList.add('on');
  return { c, g, w, h, dpr, my: ++fxNo, t0: performance.now() };
}
function stopFx() { fxNo++; $('um-fx').classList.remove('on'); [audio.bolt, audio.win].forEach(a => a && a.pause()); }

// 桜の花びら（先に切れこみのある形）を、色ちがいで用意しておく
let petalArt = null;
const makePetals = () => [['#fff6f9', '#ffc4d6'], ['#ffe6ee', '#ff9dbd'], ['#ffd3e0', '#f77fa8'], ['#ffffff', '#ffdbe6'], ['#fff6c8', '#f0b92e']].map(([a, b]) => {
  const c = document.createElement('canvas'); c.width = c.height = 72;
  const g = c.getContext('2d'), r = g.createLinearGradient(36, 4, 36, 68); r.addColorStop(0, a); r.addColorStop(1, b);
  g.fillStyle = r; g.beginPath(); g.moveTo(36, 68); g.bezierCurveTo(8, 50, 8, 18, 26, 4); g.lineTo(36, 15); g.lineTo(46, 4); g.bezierCurveTo(64, 18, 64, 50, 36, 68); g.fill();
  return c;
});
// 桜吹雪：そろった牌からどっと舞い上がり、左から風に乗って吹きぬける。big … 1＝自力で見つけたとき（枚数も時間もふやす）、2＝定家の歌（もっと多く、長く。金色の花びらもまじる）
function sakura(x, y, big = 0) {
  const fx = fxStart(); if (!fx) return;
  petalArt = petalArt || makePetals();
  const { c, g, w, h, dpr, my, t0 } = fx, R1 = Math.random, size = Math.min(w, h), end = [2400, 3600, 5200][big];
  const n = Math.round(Math.min(480, Math.max(210, w * h / 1900)) * [.6, 1, 2.6][big]), list = [];
  for (let i = 0; i < n; i++) {
    const near = R1() < (big ? .12 : .05), p = { art: petalArt[big > 1 && i % 3 === 0 ? 4 : i % 4], s: (near ? 34 + R1() * 22 : 11 + R1() * 15) * (size < 500 ? .8 : 1), a: R1() * 7, va: (R1() - .5) * 7, f: R1() * 7, vf: 3 + R1() * 6, k: R1() * 7 };
    if (i < n * .45) { const a = R1() * Math.PI * 2, v = size * (.5 + R1() * 2.2); Object.assign(p, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - size * .5, at: R1() * 120 }); }
    else Object.assign(p, { x: -60 - R1() * w * .35, y: h * (R1() * 1.15 - .35), vx: w * (.7 + R1() * .6), vy: h * .1, at: R1() * end * .5 });
    list.push(p);
  }
  let last = t0;
  const step = now => {
    if (my !== fxNo) return;
    const t = now - t0, dt = Math.min(.05, Math.max(0, now - last) / 1000); last = now;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    if (t > end) { c.classList.remove('on'); return; }
    if (t < 900) {                                     // そろった牌のまわりが、ふわっと桜色に光る
      const r = g.createRadialGradient(x, y, 5, x, y, size * .6); r.addColorStop(0, 'rgba(255,240,245,.85)'); r.addColorStop(.45, 'rgba(255,170,200,.4)'); r.addColorStop(1, 'rgba(255,170,200,0)');
      g.globalAlpha = Math.min(1, t / 120) * (1 - t / 900) * (big ? 1 : .6); g.fillStyle = r; g.fillRect(0, 0, w, h);
    }
    g.globalAlpha = Math.min(1, (end - t) / 700);
    const wind = w * (.42 + .25 * Math.sin(t / 420)), drag = Math.exp(-2.6 * dt);
    list.forEach(p => {
      if (t < p.at) return;
      p.vx = wind + (p.vx - wind) * drag; const fall = h * .2 + Math.sin(t / 260 + p.k) * h * .16; p.vy = fall + (p.vy - fall) * drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; p.f += p.vf * dt;
      const q = Math.cos(p.f), cs = Math.cos(p.a) * dpr, sn = Math.sin(p.a) * dpr, m = Math.abs(q) < .15 ? .15 : q;   // ひらひらと裏返る
      g.setTransform(cs, sn, -sn * m, cs * m, p.x * dpr, p.y * dpr); g.drawImage(p.art, -p.s / 2, -p.s / 2, p.s, p.s);
    });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// 花火：自分があがったとき。決まり字花火（js/kimariji-hanabi.js の triggerClear・spawnFirework）のクリアと同じ花火
// 位置・順番・色・粒の数と動き・音を合わせてある。あちらは PixiJS で描いているが、ここは canvas に描く
const BURSTS = [[.5, .5, 0], [.25, .35, 350], [.75, .35, 650], [.15, .6, 950], [.85, .6, 1200], [.5, .22, 1500], [.35, .65, 1750], [.65, .65, 2000]];
const FIRE = [['#f0c040', '#ffe080', '#ffffff'], ['#ff6080', '#ff2840', '#ffc0c0'], ['#60aaff', '#3060ff', '#b0d0ff'], ['#50ff80', '#28b050', '#b0ffcc'], ['#ff80f0', '#ff28c0', '#ffc0f0'], ['#ff8830', '#ff4010', '#ffbb80']];
function burst(x, y) {
  const R1 = Math.random, scale = 1.8 + R1() * 1.4, max = 2.8 + scale * 5, col = FIRE[Math.floor(R1() * FIRE.length)], dots = [];
  const add = (px, py, a, v, r, c, al, decay) => dots.push({ x: px, y: py, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r, c, al, life: 1, decay });
  for (let i = Math.floor(38 + scale * 52); i > 0; i--) add(x + (R1() - .5) * 6, y + (R1() - .5) * 6, R1() * Math.PI * 2, (.35 + R1() * .9) * max, Math.max(1, (1.2 + R1() * 1.8) * Math.min(scale * .7, 1.8)), col[Math.floor(R1() * 3)], .95, .0045 + R1() * .007);
  const ring = Math.floor(7 + scale * 5);              // 白いきらめきの輪
  for (let i = 0; i < ring; i++) add(x, y, i / ring * Math.PI * 2, max * (1.15 + R1() * .35), 1 + R1() * .8, '#ffffff', .88, .009 + R1() * .006);
  if (soundOn()) { const a = new Audio('sound/hanabi.mp3'); a.volume = .55; a.play().catch(() => {}); }
  return { x, y, r: Math.max(8, 18 * scale), age: 0, dots };
}
function fireworks() {
  const fx = fxStart(); if (!fx) return false;
  const { c, g, w, h, my, t0 } = fx, END = 4800, wait = [...BURSTS], live = [];
  let done = 0;
  const step = now => {
    if (my !== fxNo) return;
    const t = now - t0; g.globalAlpha = 1; g.clearRect(0, 0, w, h);
    if (t > END) { c.classList.remove('on'); return; }
    g.globalAlpha = .94 * Math.min(1, t / 250) * Math.min(1, (END - t) / 700); g.fillStyle = '#0d1b3e'; g.fillRect(0, 0, w, h);   // 卓の上を夜空にする
    while (wait.length && t >= wait[0][2]) { const [x, y] = wait.shift(); live.push(burst(w * x, h * y)); }
    const n = Math.min(12, Math.floor(t * .06) - done); done = Math.floor(t * .06);   // 粒の動きは、1秒に60コマ分ずつ進める
    live.forEach(b => {
      b.age += n / 60;
      if (b.age < .22) { g.globalAlpha = .9 * (1 - b.age / .22); g.fillStyle = '#fff'; g.beginPath(); g.arc(b.x, b.y, b.r, 0, 7); g.fill(); }   // 開いた瞬間の光
      b.dots.forEach(p => {
        for (let i = 0; i < n; i++) { p.life -= p.decay; p.vy += .05; p.vx *= .994; p.x += p.vx; p.y += p.vy; }
        if (p.life <= 0) return;
        g.globalAlpha = p.al * p.life * p.life; g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill();
      });
    });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return true;
}

// 稲妻：ほかの人に先にあがられたとき。まぶしい点滅にならないように、光るのは1回だけ・うすく
function bolt(x, y) {
  const fx = fxStart(); if (!fx) return;
  const { c, g, w, h, my, t0 } = fx, size = Math.min(w, h);
  // ぎざぎざの線：中点を少しずつずらして折っていく
  const zig = (ax, ay, bx, by, sway, n) => {
    let p = [[ax, ay], [bx, by]];
    for (let k = 0; k < n; k++) { const q = [p[0]]; for (let i = 1; i < p.length; i++) { const [x0, y0] = p[i - 1], [x1, y1] = p[i], d = (Math.random() - .5) * sway, l = Math.hypot(x1 - x0, y1 - y0) || 1; q.push([(x0 + x1) / 2 - (y1 - y0) / l * d, (y0 + y1) / 2 + (x1 - x0) / l * d], p[i]); } p = q; sway /= 1.9; }
    return p;
  };
  const strikes = [[-.28, 0, 1], [.3, 110, .8], [.04, 240, 1.25]].map(([dx, at, wide]) => {
    const main = zig(x + dx * w + (Math.random() - .5) * 60, -10, x + dx * 40, y, size * .3, 6), lines = [[main, wide]];
    for (let k = 0; k < 5; k++) { const i = 8 + Math.floor(Math.random() * (main.length - 20)), [bx, by] = main[i], a = Math.PI / 2 + (Math.random() - .5) * 2.2, l = size * (.12 + Math.random() * .22); lines.push([zig(bx, by, bx + Math.cos(a) * l, by + Math.sin(a) * l, l * .4, 4), wide * .45]); }
    return { at, lines };
  });
  const sparks = Array.from({ length: 12 }, (_, i) => { const a = i / 12 * Math.PI * 2 + Math.random() * .4, r = size * (.2 + Math.random() * .16); return zig(x + Math.cos(a) * size * .1, y + Math.sin(a) * size * .1, x + Math.cos(a) * r, y + Math.sin(a) * r, r * .35, 4); });
  const draw = (p, wide, alpha) => [[14, '#5b7cff', .35], [6, '#9fd0ff', .7], [2.4, '#ffffff', 1]].forEach(([lw, col, al]) => {
    g.globalAlpha = alpha * al; g.strokeStyle = col; g.lineWidth = lw * wide; g.beginPath(); p.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke();
  });
  const step = now => {
    if (my !== fxNo) return;
    const t = now - t0; g.clearRect(0, 0, w, h);
    if (t > 1000) { c.classList.remove('on'); return; }
    g.lineJoin = g.lineCap = 'round';
    g.globalAlpha = .5 * Math.min(1, t / 60) * Math.max(0, 1 - Math.max(0, t - 350) / 600); g.fillStyle = '#141038'; g.fillRect(0, 0, w, h);   // 少し暗くして、稲妻を目立たせる
    const f = Math.max(0, 1 - t / 600), r = g.createRadialGradient(x, y, 5, x, y, size * .55); r.addColorStop(0, 'rgba(255,246,200,.9)'); r.addColorStop(.4, 'rgba(160,190,255,.35)'); r.addColorStop(1, 'rgba(120,150,255,0)');
    g.globalAlpha = f * .8; g.fillStyle = r; g.fillRect(0, 0, w, h);
    strikes.forEach(s => { const u = t - s.at; if (u > 0 && u < 520) s.lines.forEach(([p, wide]) => draw(p, wide, (1 - u / 520) ** 1.3)); });
    if (t > 60 && t < 700) sparks.forEach(p => draw(p, .4, 1 - (t - 60) / 640));
    g.globalAlpha = 1;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  const cv = $('um-canvas'); if (cv.animate) cv.animate([0, -7, 6, -4, 3, 0].map((d, i) => ({ transform: `translate(${d}px, ${i % 2 ? 3 : -2}px)` })), { duration: 380 });
}

// 早取り（自分が、ロボットの捨て牌を早取りできたとき）：白い光・集中線・金の火花・「早取り！」の大きな金文字。終わったら resolve
function quickFx(x, y) {
  const fx = fxStart(); if (!fx) return Promise.resolve();
  const { c, g, w, h, my, t0 } = fx, size = Math.min(w, h), R1 = Math.random, END = 1150;
  const lines = Array.from({ length: 70 }, () => ({ a: R1() * Math.PI * 2, wd: .006 + R1() * .018, in: .3 + R1() * .25 }));
  const sparks = Array.from({ length: 46 }, () => { const a = R1() * Math.PI * 2, v = size * (1.1 + R1() * 1.6); return { a, v, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 2 + R1() * 4, c: ['#ffe066', '#fff6c8', '#ffb000', '#ffffff'][Math.floor(R1() * 4)] }; });
  const far = Math.hypot(w, h);
  const cv = $('um-canvas'); if (cv.animate) cv.animate([0, -9, 8, -5, 3, 0].map((d, i) => ({ transform: `translate(${d}px, ${i % 2 ? 4 : -3}px)` })), { duration: 360 });
  return new Promise(done => {
    let last = t0;
    const step = now => {
      if (my !== fxNo) { done(); return; }
      const t = now - t0, dt = Math.min(.05, (now - last) / 1000); last = now;
      g.globalAlpha = 1; g.clearRect(0, 0, w, h);
      if (t > END) { c.classList.remove('on'); done(); return; }
      const out = Math.min(1, (END - t) / 300);
      // 白い光（はじめの一瞬）
      if (t < 260) { g.globalAlpha = .85 * (1 - t / 260); g.fillStyle = '#fffbe6'; g.fillRect(0, 0, w, h); }
      // 集中線：画面のふちから、取った牌へ向かう黒と金の線
      g.globalAlpha = .75 * out * Math.min(1, t / 80);
      lines.forEach((l, i) => {
        const jit = Math.sin(t / 40 + i) * .01, a0 = l.a + jit, a1 = a0 + l.wd, r1 = size * l.in * (1 - Math.min(.35, t / 2600));
        g.fillStyle = i % 4 ? 'rgba(20,16,40,.85)' : 'rgba(255,200,60,.95)';
        g.beginPath(); g.moveTo(x + Math.cos(a0) * far, y + Math.sin(a0) * far); g.lineTo(x + Math.cos((a0 + a1) / 2) * r1, y + Math.sin((a0 + a1) / 2) * r1); g.lineTo(x + Math.cos(a1) * far, y + Math.sin(a1) * far); g.fill();
      });
      // 光の輪
      const u = Math.min(1, t / 450); g.globalAlpha = (1 - u) * .9; g.strokeStyle = '#ffd84a'; g.lineWidth = 10 * (1 - u) + 2;
      g.beginPath(); g.arc(x, y, size * (.05 + u * .5), 0, 7); g.stroke();
      // 金の火花
      g.globalAlpha = out;
      sparks.forEach(p => {
        p.vx *= Math.exp(-3 * dt); p.vy *= Math.exp(-3 * dt); p.vy += size * .4 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        g.strokeStyle = p.c; g.lineWidth = p.r; g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * .03, p.y - p.vy * .03); g.stroke();
      });
      // 「早取り！」の大きな金文字（大きく出て、ドンと止まる）
      const k = Math.min(1, t / 220), sc = k < 1 ? 2.6 - 1.7 * k : 1 + .05 * Math.sin(t / 70) * Math.max(0, 1 - (t - 220) / 400);
      const fs = Math.min(w * .17, h * .14, 120);
      const label = `${T.quick}!`.replace('早取り!', '早取り！');
      g.font = `900 italic ${fs}px "Noto Sans JP", sans-serif`;
      const fit = Math.min(1, w * .86 / (g.measureText(label).width + fs * .2));   // 英語（Quick grab!）も画面に収める
      g.save(); g.globalAlpha = out * Math.min(1, t / 90); g.translate(w / 2, Math.min(y, h * .42)); g.rotate(-.07); g.scale(sc * fit, sc * fit);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineJoin = 'round'; g.lineWidth = fs * .16; g.strokeStyle = '#7a1e00'; g.strokeText(label, 0, 0);
      const gr = g.createLinearGradient(0, -fs / 2, 0, fs / 2); gr.addColorStop(0, '#fff9d6'); gr.addColorStop(.45, '#ffd84a'); gr.addColorStop(.65, '#f39c12'); gr.addColorStop(1, '#ffe27a');
      g.fillStyle = gr; g.fillText(label, 0, 0); g.restore();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// ===== ロボットが生きている感じ：考え中の「…」と、ひとことの吹き出し =====
const LINES = EN ? {
  meld: ['Yes!', 'Got a pair!', 'Mine!', 'Nice!'], claim: ['I\'ll take that!', 'Quick grab!', 'Just what I needed!'],
  robbed: ['Oh no!', 'Hey, that was mine!', 'Too slow…'], reach: ['One more!', 'Hehehe…', 'Almost there…'],
  praise: ['Nice one!', 'Well spotted!', 'Hmm…', 'Not bad!'], toss: ['Don\'t need this.', 'Hmm…', 'Here goes!', 'Take that!'], win: ['I win!', 'Finished!'],
} : {
  meld: ['やった！', 'そろった！', 'いただき！', 'よしっ！'], claim: ['もらった！', '早取り！', 'それ、ほしかった！'],
  robbed: ['しまった！', 'あっ、それは…', 'くやしい〜'], reach: ['あと1種類！', 'ふっふっふ', 'もうすぐだ…'],
  praise: ['おみごと', 'やるね！', 'うーん…', 'なかなか！'], toss: ['これはいらない', 'うーん…', 'これでどうだ', 'えいっ'], win: ['上がり！', 'やったー！'],
};
const bubbleEls = [];
function bubbleEl(i) {
  if (bubbleEls[i]) return bubbleEls[i];
  let box = $('um-bubbles');
  if (!box) { box = document.createElement('div'); box.id = 'um-bubbles'; $('game-section').appendChild(box); }
  const b = document.createElement('div'); b.className = 'um-bubble'; b.dataset.i = i; box.appendChild(b);
  return (bubbleEls[i] = b);
}
function placeBubble(i, b) {   // 名札のすぐ下に出す
  const pl = $(`um-plate-${i}`), sec = $('game-section'); if (!pl) return;
  const r = pl.getBoundingClientRect(), o = sec.getBoundingClientRect();
  const cx = r.left - o.left + r.width / 2, half = b.offsetWidth / 2, x = Math.max(half + 4, Math.min(o.width - half - 4, cx));
  b.style.left = `${x}px`; b.style.top = `${r.bottom - o.top + 7}px`;
  b.style.setProperty('--tail', `${cx - x}px`);   // 画面のはしで吹き出しをずらしても、しっぽは名札を指す
}
// ひとこと。kind は LINES のどれか
function speak(i, kind, ms = 1500) {
  if (!i || !round) return;
  const l = LINES[kind], b = bubbleEl(i);
  b.textContent = l[Math.floor(Math.random() * l.length)]; b.className = 'um-bubble';
  placeBubble(i, b); void b.offsetWidth; b.classList.add('on');
  clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('on'), ms / speed);
}
// 考え中の「…」（ひとことを言うと消える）
function think(i, on) {
  if (!i) return;
  const b = bubbleEl(i); clearTimeout(b._t);
  if (on) { b.innerHTML = '<i></i><i></i><i></i>'; b.className = 'um-bubble dots'; placeBubble(i, b); void b.offsetWidth; b.classList.add('on'); }
  else if (b.classList.contains('dots')) b.classList.remove('on');
}
function hushAll() { bubbleEls.forEach(b => { if (b) { clearTimeout(b._t); b.classList.remove('on'); } }); }

// 視点を、捨てる人のほうへ少しだけ寄せる（side：1 右・2 向かい・3 左、null でもとへ）
const lean = { goal: new THREE.Vector3(), cur: new THREE.Vector3() };
let camBase = null, camTy = 0;
function leanTo(side) {
  if (!side || window.matchMedia('(prefers-reduced-motion: reduce)').matches) lean.goal.set(0, 0, 0);
  else lean.goal.copy(at(side, 0, 0, 1));
}
// 卓が傾いて見えないように、カメラの向きは変えず、平行に少しずらして、少し近づくだけ
function applyLean(dt) {
  if (!camBase) return;
  lean.cur.lerp(lean.goal, 1 - Math.exp(-dt * 3.2 * speed));
  const k = lean.cur.length();
  cam.position.copy(camBase.p).addScaledVector(lean.cur, 1.8);
  cam.position.lerp(camBase.look.clone().addScaledVector(lean.cur, 1.8), .07 * k);
  cam.updateMatrixWorld();
}

// ===== 歌がそろったとき =====
async function celebrate(who, n, before, how, my) {
  const s = round.score(who), gain = s.total - before.total, me = who === 0, cat = R.catOf(n);
  const stamp = s.kinds > before.kinds, special = n === R.SPECIAL, [a, b] = poemLines(n), el = $('um-poem');
  const tiles = [n * 2, n * 2 + 1].map(id => {
    const g = meshes.get(id) || handToTable(id);
    showFace(g); g.userData.flat = false;
    return g;
  });
  $('um-toast').classList.remove('on');               // 前のお知らせを歌に重ねない
  play(how === 'claim' ? 'claim' : 'meld');
  if (!me) { think(who, false); speak(who, how === 'claim' ? 'claim' : 'meld', 1700); }
  else if (Math.random() < .5) { const r = 1 + Math.floor(Math.random() * 3); speak(r, 'praise', 1600); }   // ほかのロボットがほめる（または、うなる）
  layoutHand();
  await Promise.all(tiles.map((g, i) => tween(g, showPose(i ? -.53 : .53), 380, { arc: 1 })));   // 上の句が右、下の句が左
  alive(my);
  if (me) {
    const v = view.main, p = tiles[0].position.clone().add(tiles[1].position).multiplyScalar(.5).project(cam);
    if (how === 'claim') {                             // 早取りできた：派手に
      play('quick');
      await quickFx((p.x + 1) / 2 * v.w, (1 - p.y) / 2 * v.h + view.h - v.y - v.h); alive(my);
    }
    if (me || special) play('self');
    sakura((p.x + 1) / 2 * v.w, (1 - p.y) / 2 * v.h + view.h - v.y - v.h, special ? 2 : me ? 1 : 0);
    await sleep(special ? 900 : me ? 650 : 250); alive(my);
  }
  el.innerHTML = `${special ? `<div class="um-special">★ ${ruby(T.special)} ★</div>` : ''}${me ? `<div class="um-self">🌸 ${T.self} 🌸</div>` : ''}<div class="um-poem-who">${FACES[who]} ${called(who)}${how === 'claim' ? ` ${T.claimed}` : ''} <b>${T.plus(gain)}</b></div>${how === 'claim' ? `<div class="um-quick">${T.quickNew(R.QUICK_BONUS)}</div>` : ''}<div class="um-poem-text" lang="ja">${a}<br>${b}</div><div class="um-poem-poet">${dot(cat)}${n}. ${poetName(n)}${T.paren(catName(cat))}</div>${EN ? `<div class="um-poem-en">${POEMS[n].modern_en}</div>` : ''}${stamp ? `<div class="um-yaku" style="--c:${CAT_COLOR[cat]};background:${CAT_COLOR[cat]}"><span class="um-seal ${cat}" aria-hidden="true">${T.short[cat]}</span><span>${T.stampNew(catName(cat))}<small>${T.kindsLeft(R.WIN_KINDS - s.kinds)}</small></span></div>` : ''}${me && soundOn() ? `<button type="button" class="um-btn um-skip">${T.skip}</button>` : ''}`;   // 音声なしは読み上げないので、「歌をスキップ」は出さない
  el.classList.add('on');
  plates();
  const least = sleep((me ? 2300 : 950) + (stamp ? 400 : 0) + (special ? 900 : 0) + (EN && me ? 1200 : 0));
  if (me && soundOn()) {                               // 自分の歌：最後まで読み上げる。「歌をスキップ」で先へ進む
    const skipped = new Promise(r => el.querySelector('.um-skip').addEventListener('click', r));
    await Promise.race([Promise.all([readPoem(n), least]), skipped]);
    stopVoice();
  } else {                                             // 相手の歌（と、音声なしの自分の歌）：決まった間だけ見せる。画面をタップすると先へ進む
    let skip; const tapped = new Promise(r => { skip = r; });
    $('game-section').addEventListener('pointerdown', skip);
    await Promise.race([least, tapped]);
    $('game-section').removeEventListener('pointerdown', skip);
  }
  el.classList.remove('on');
  alive(my);
  layoutTable(280);
  sndClack(who, .22); sndClack(who, .3, .8);         // 2枚が、そろった歌の列に置かれる
  await sleep(me ? 220 : 140); alive(my);
  const away = round.oneAway(who);
  if (away && !reached.has(who)) { reached.add(who); play('reach'); toast(T.reachOf(called(who)), 2200); if (who) setTimeout(() => speak(who, 'reach', 1800), 500); }
  else if (!away) reached.delete(who);
  plates();
}
// ===== 1局の流れ =====
async function playRound(my) {
  let keep = 0;                                        // 「まだ続ける」を選んだときの歌の数。次の歌がそろうまで、もう聞かない（「あがる」ボタンは出ている）
  while (round.phase !== 'over') {
    alive(my);
    const who = round.turn, me = who === 0;
    if (round.phase === 'draw') {
      if (!me && R.cpuWins(round, who, opt.level)) { round.win(who); think(who, false); speak(who, 'win', 2600); break; }
      if (me && round.canWin(0) && round.players[0].poems.length !== keep) {   // 歌がそろって、あがれるようになった
        const a = await waitFor('win'); alive(my);
        if (a.type === 'win') { round.win(0); break; }
        keep = round.players[0].poems.length;
      }
      const had = round.wall.length, got = round.draw();
      if (had && !round.wall.length) toast(T.wallOut, 2600);
      syncWall(); plates();
      if (me) { leanTo(null); fresh = [...fresh.filter(id => round.players[0].hand.includes(id)), ...got]; layoutHand(240); got.forEach((id, k) => sndDraw(0, k * .09)); }
      else {
        say(T.thinking(called(who))); leanTo(who);
        if (round.phase === 'discard') think(who, true);   // 手牌がなくて番が回るだけのときは、考えない
        got.forEach((id, k) => sndDraw(who, k * .09));
        got.forEach(id => addTable(id, false, wallPose())); layoutTable(220);
        await sleep(230);
      }
      continue;
    }
    if (round.phase === 'discard') {
      let a;
      if (me) a = await waitFor('turn');
      else {
        await sleep(280 + Math.random() * 380);
        const may = n => R.cpuMay(round, who, n, opt.level), ps = round.pairsIn(who).filter(may), pk = round.pickable(who).filter(id => may(R.poemOf(id)));
        if (ps.length && R.cpuNotices(round, opt.level, 'hand')) a = { type: 'meld', id: ps[0] * 2 };
        else if (pk.length && R.cpuNotices(round, opt.level, 'pick')) a = { type: 'pick', id: pk[0] };
        else a = { type: 'discard', id: R.cpuDiscard(round, who, opt.level, LIKES[who]) };
        think(who, false);
        if (a.type === 'discard' && Math.random() < .22) speak(who, 'toss', 1100);
      }
      alive(my);
      if (a.type === 'win') { round.win(0); break; }
      if (a.type === 'meld' || a.type === 'pick') {
        const before = round.score(who), ok = a.type === 'meld' ? round.meld(a.id, R.mateOf(a.id)) : round.pick(a.id);
        if (ok) await celebrate(who, R.poemOf(a.id), before, a.type, my);
        continue;
      }
      // 捨てる：卓の上へ大きく見せる（場へ置くのは、だれももらわなかったとき）
      const g = me ? handToTable(a.id) : meshes.get(a.id);
      showFace(g); g.userData.flat = false;
      round.discard(a.id); lastSpot = g; sndSlide(who);
      if (me) { fresh = []; layoutHand(); } else { grab = { hit: false, done: null }; say(T.dropped(called(who))); layoutTable(); }
      await tween(g, showPose(), me ? 220 : 260, { arc: 1 }); alive(my);
      continue;
    }
    // claim：だれかが相方を持っているか
    const c = round.claimer(), before = c >= 0 ? round.score(c) : null, n = R.poemOf(round.last.id);
    let take = false;
    if (me) await sleep(240);
    else {
      const g = grab;
      await Promise.race([sleep(R.CLAIM_MS[opt.level]), new Promise(r => { g.done = r; if (g.hit) r(); })]);
      alive(my); take = c === 0 && g.hit; grab = null;
      if (c === 0 && !take) passed.add(n);
    }
    if (c > 0) take = R.cpuMay(round, c, n, opt.level) && R.cpuNotices(round, opt.level, 'claim');
    alive(my);
    lastSpot = null;
    const from = round.last.from;
    if (take) { round.claim(c); if (c === 0) speak(from, 'robbed', 1700); await celebrate(c, n, before, 'claim', my); }
    else { round.pass(); layoutTable(240); sndClack(from, .2); plates(); lensHint(); await sleep(90); }
    leanTo(null);
  }
}
function clearTable() {
  tweens.forEach(t => t.done()); tweens.clear();
  meshes.forEach(g => scene.remove(g)); meshes.clear(); hand.forEach(g => hud.remove(g)); hand.clear();
  fresh = []; sel = null; ask = null; grab = null; passed = new Set(); lastSpot = null; reached.clear(); hideLens(); press = null; stampKey = ''; stopFx(); hushAll(); leanTo(null);
  buttons([]); $('um-poem').classList.remove('on'); closePanel(); stopVoice();
}
async function deal(my) {
  clearTable();
  round = new R.Round({ poems: R.pickPoems(opt.order), dealer: game.dealer });
  setScenery(); syncWall(); plates(); showStamps();
  if (soundOn() && !audio.bolt) { audio.bolt = new Audio(`sound/${SND.bolt[0]}.mp3`); audio.bolt.preload = 'auto'; }   // 大きい音なので、先に読んでおく
  say(''); resize(); play('start');
  $('um-poem').innerHTML = `<div class="um-round-title">${THEME[game.season].icon}</div><div class="um-poem-en">${T.deck(round.deck.length)}　${T.kindsLeft(R.WIN_KINDS)}</div>`;
  $('um-poem').classList.add('on');
  hand.forEach(g => hud.remove(g)); hand.clear();      // resize が置いた手牌を、配る動きつきで置き直す
  const moves = [];
  for (let k = 0; k < round.handSize; k++) for (let i = 1; i < 4; i++) {
    moves.push(tween(addTable(round.players[i].hand[k], false, wallPose()), handPose(i, k, round.handSize), 420, { arc: 1.5, delay: (k * 3 + i) * 34 }));
  }
  layoutHand(700);
  await Promise.all(moves); await sleep(500); alive(my);
  $('um-poem').classList.remove('on');
}
async function match(my) {
  try {
    await deal(my);
    await playRound(my); alive(my);
    const res = round.result(), champs = round.champions(), won = champs.includes(0), lost = !won && champs.length > 0, mine = res.find(r => r.who === 0).total;
    round.deck.forEach(n => { if (!opt.met.includes(n)) opt.met.push(n); }); saveOpt();
    recordWeak();
    let best = 0; try { best = Number(localStorage.getItem(BEST)) || 0; if (mine > best) localStorage.setItem(BEST, mine); } catch (e) { /* 保存できなくてもよい */ }
    plates(); say(''); buttons([]); stopVoice();
    play(won ? 'win' : lost ? 'bolt' : 'start');
    if (lost) { toast(T.youLost, 2600, 'lose'); bolt(view.w / 2, view.h * .5); await sleep(1500); alive(my); play('lose'); await sleep(400); alive(my); }
    if (won) {
      toast(T.youWon, 3600, 'win');
      if (fireworks()) {                               // 画面をタップすると先へ進む（花火は結果のうしろで続く）
        let skip; const tapped = new Promise(r => { skip = r; });
        $('game-section').addEventListener('pointerdown', skip);
        await Promise.race([new Promise(r => setTimeout(r, 3800)), tapped]);
        $('game-section').removeEventListener('pointerdown', skip);
      } else await sleep(1000);
      alive(my);
    }
    await sleep(500); alive(my);
    const table = [...res].sort((a, b) => b.total - a.total || (b.who === round.winner) - (a.who === round.winner)).map(r => `<section class="${r.who === 0 ? 'me' : ''}"><h3>${FACES[r.who]} ${T.names[r.who]} <b>${T.pts(r.total)}</b></h3>${breakdown(r)}</section>`).join('');
    panel(won ? T.youWon : lost ? T.youLost : T.drawn,
      `${won || lost ? `<p class="um-note">${round.ended === 'win' ? T.won(called(round.winner)) : T.drawn}${T.topIs(champs.map(called))}</p>` : ''}<p class="um-note">${mine > best ? `🎉 ${T.newBest}` : T.best(best)}</p><div class="um-results">${table}</div><h3 class="um-sub">${T.yours}</h3>${poemList([...round.players[0].poems].sort((a, b) => a - b))}<p class="um-met">${T.met(opt.met.length)}</p><div id="um-weak"></div>`,
      [[T.again, start, 'main'], [T.back, quit]], true);
    const ka = KA();
    if (ka && ka.weakBox) ka.weakBox($('um-weak'), { lang: EN ? 'en' : 'ja', cards: (ns, box) => { box.innerHTML = poemList(ns); } });
  } catch (e) { if (!(e instanceof Stop)) throw e; }
}
// 苦手札の記録（js/karuta-analysis.js の record。最後まで遊んだ回だけ）。
// 取れた：自分でそろえた歌。取れなかった：そろえられなかった歌のうち、相方が捨てられたのに見送った歌と、
// 終わったときに手牌どうし・手牌と捨て牌でそろえられたのに、そろえていなかった歌。相手がそろえた歌・出てこなかった歌は数えない
function recordWeak() {
  const ka = KA(); if (!ka || !ka.record) return;
  const mine = round.players[0].poems, could = new Set([...round.pairsIn(0), ...round.pickable(0).map(R.poemOf)]);
  ka.record({ took: [...mine], lost: round.deck.filter(n => !mine.includes(n) && (passed.has(n) || could.has(n))) });
}
const BEST = 'uta-mahjong-best-20-one';                // 自己最高の点を覚えておく場所

// ===== はじめる・やめる =====
const seasonNow = () => ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][new Date().getMonth()];
let ready = null;
async function start() {
  const btn = $('start-btn'), label = btn.dataset.label || (btn.dataset.label = btn.textContent);
  btn.disabled = true; btn.textContent = T.loading;
  unlockVoice(); tileAudio();
  try {
    if (!renderer) { try { initGL(); } catch (e) { console.error(e); renderer = null; alert(T.noWebgl); return; } requestAnimationFrame(frame); }
    await (ready || (ready = loadData()));
  } catch (e) { ready = null; alert(T.loadErr); return; } finally { btn.disabled = false; btn.textContent = label; }
  const my = ++run;
  pickAnimals();
  game = { season: opt.season || seasonNow(), dealer: 0 };   // いつもプレイヤーから始める
  $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden');
  document.body.classList.add('game-active'); window.scrollTo(0, 0);
  match(my);
}
// 別の20首に入れ替える（まだ出会っていない歌が先）。ボタンは「使う20首を見て覚えよう」の中
function swapPoems() {
  opt.order = R.nextOrder(opt.order, opt.met, Math.random, weakNums()); saveOpt(); renderStudy();
  const p = $('um-swap-msg'); p.textContent = ''; setTimeout(() => { p.textContent = T.swapped; }, 80);   // 続けて押しても、変わったことが分かるように
}
// ふりがな付きの歌 [上の句, 下の句]
const rubyLines = n => [POEMS[n].first, POEMS[n].second].map(h => h.split('<br>').map(k => `<span>${k}</span>`).join(' '));
// 先に20首を見て覚える：ゲームと同じ牌を、上の句（右）と下の句（左）の組にして種類ごとに並べる
async function openStudy() {
  const btn = $('um-study-btn'), label = btn.textContent;
  btn.disabled = true; btn.textContent = T.loading;
  try { await (ready || (ready = loadData())); } catch (e) { ready = null; alert(T.loadErr); return; } finally { btn.disabled = false; btn.textContent = label; }
  renderStudy(); $('um-swap-msg').textContent = '';
  document.documentElement.style.overflow = 'hidden'; $('um-study').showModal(); $('um-study-body').scrollTop = 0;
}
function renderStudy() {
  const list = $('um-study-list'), ns = R.pickPoems(opt.order); list.textContent = '';
  // 苦手札（js/karuta-analysis.js。ほかのゲームと共通の記録）は枠の色を変え、印と最近の成績を出す
  const ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(EN ? 'en' : 'ja').note : null;
  const nWeak = ns.filter(n => weak.has(n)).length;
  if (nWeak) list.insertAdjacentHTML('beforeend', `<p class="um-note um-weak-in">${T.weakIn(nWeak)}</p>`);
  R.CATS.forEach(c => {
    const l = ns.filter(n => R.catOf(n) === c), h = document.createElement('h3'), grid = document.createElement('div');
    h.className = 'um-sub'; h.innerHTML = dot(c) + T.deckHead(catName(c), l.length, R.POINTS[c]); grid.className = 'um-study-grid';
    l.forEach(n => {
      const card = document.createElement('div'), tiles = document.createElement('div'), [a, b] = rubyLines(n); card.className = 'um-study-card'; tiles.className = 'um-study-tiles';
      const w = weak.get(n);
      if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', `<p class="um-weak-tag"><b>${T.weakTag}</b>${note ? note(w.ok, w.recent) : ''}</p>`); }
      [n * 2 + 1, n * 2].forEach(id => { const f = drawFace(id); f.setAttribute('aria-hidden', 'true'); tiles.appendChild(f); });   // 歌は下に文字でも出すので、読み上げソフトには出さない
      card.appendChild(tiles);
      card.insertAdjacentHTML('beforeend', `<p class="um-study-uta" lang="ja"><span class="um-ku">${a}</span><span class="um-ku">${b}</span></p>${EN ? `<p class="um-study-en">${POEMS[n].modern_en}</p>` : ''}<p class="um-study-poet"><a href="${n}${EN ? '_en' : ''}.html" target="_blank" rel="noopener">${n}${EN ? '. ' : '：'}${poetName(n)}</a></p>`);
      grid.appendChild(card);
    });
    list.append(h, grid);
  });
}
// 最初の画面の「これまでに出会った歌」
function showMet() {
  $('um-met-text').innerHTML = T.met(opt.met.length);
  $('um-met-bar').style.width = `${opt.met.length}%`;
}
function quit() {
  run++; clearTable(); round = null;
  document.body.classList.remove('game-active');
  $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); window.scrollTo(0, 0);
  showMet();
}
const gv = gameViewport({ relayout: () => syncViewport(), css: `
html.gv:has(#game-section[data-season="spring"]), html.gv body.game-active:has(#game-section[data-season="spring"]) { background: #f3b9cb !important; }
html.gv:has(#game-section[data-season="summer"]), html.gv body.game-active:has(#game-section[data-season="summer"]) { background: #2d6a6a !important; }
html.gv:has(#game-section[data-season="autumn"]), html.gv body.game-active:has(#game-section[data-season="autumn"]) { background: #d98b4b !important; }
html.gv:has(#game-section[data-season="winter"]), html.gv body.game-active:has(#game-section[data-season="winter"]) { background: #a9bfd4 !important; }
html.gv #um-top { padding-top: 4px; }` });
function syncViewport() {                              // iOS Safari の 100dvh のずれ対策（js/kimariji-yumiya.js と同じ）
  gv.sync();
  resize();
}

setupOptions(); saveOpt(); showMet();
$('um-swap').addEventListener('click', swapPoems);
$('start-btn').addEventListener('click', start);
$('um-study-btn').addEventListener('click', openStudy);
$('um-study-close').addEventListener('click', () => $('um-study').close());
$('um-study-start').addEventListener('click', () => { $('um-study').close(); start(); });
$('um-study').addEventListener('click', e => { if (e.target === $('um-study')) $('um-study').close(); });   // 外側をタップしたら閉じる
$('um-study').addEventListener('close', () => { $('um-study-list').textContent = ''; document.documentElement.style.overflow = ''; });
$('um-quit').textContent = T.quit; $('um-quit').addEventListener('click', () => panel(T.quitAsk, '', [[T.quit, quit, 'main'], [T.close, closePanel]]));
$('um-field').addEventListener('click', showField);
$('um-rule').textContent = T.ruleBtn; $('um-rule').addEventListener('click', () => panel(T.ruleBtn, $('um-rule-src').innerHTML, [[T.close, closePanel]]));
const showSpeed = () => { $('um-speed').innerHTML = `<span class="um-speed-name">${T.speed} </span>${speed === 1 ? T.normal : T.fast}`; $('um-speed').setAttribute('aria-label', `${T.speed} ${speed === 1 ? T.normal : T.fast}`); };
showSpeed(); $('um-speed').addEventListener('click', () => { speed = opt.speed = speed === 1 ? 2 : 1; saveOpt(); showSpeed(); });
// ゲーム中の音声あり・なし（スタート画面の「音声」と同じ設定）
const showSound = () => {
  const on = soundOn(), b = $('um-sound');
  b.innerHTML = `${on ? '🔊' : '🔇'}<i class="um-speed-name"> ${T.sound}</i>`;
  b.setAttribute('aria-label', `${T.sound} ${on ? T.soundOnL : T.soundOffL}`); b.setAttribute('aria-pressed', String(on));
  document.querySelectorAll('[data-opt="sound"] button').forEach(x => { const sel = x.dataset.v === (on ? 'on' : 'off'); x.classList.toggle('selected', sel); x.setAttribute('aria-pressed', sel); });
};
showSound();
$('um-sound').addEventListener('click', () => {
  opt.sound = soundOn() ? 'off' : 'on'; saveOpt(); showSound();
  if (soundOn()) {                                     // あり：音を鳴らせるようにする（押したときに準備するので、iPhone でも鳴る）
    unlockVoice(); tileAudio();
  } else {                                             // なし：読み上げ・鳴っている効果音を止める
    stopVoice(); Object.values(audio).forEach(a => a && a.pause());
  }
});
document.querySelectorAll('[data-opt="sound"] button').forEach(x => x.addEventListener('click', showSound));   // スタート画面で変えたら、ゲーム中のボタンにも
[0, 1, 2, 3].forEach(i => $(`um-plate-${i}`).addEventListener('click', () => showSeat(i)));
$('um-canvas').addEventListener('pointerdown', pointerDown);
$('um-canvas').addEventListener('pointermove', pointerMove);
['pointerup', 'pointercancel'].forEach(k => $('um-canvas').addEventListener(k, pointerUp));
$('um-canvas').addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hideLens(); });
$('um-canvas').addEventListener('contextmenu', e => e.preventDefault());   // 長押しのメニューを出さない
document.addEventListener('keydown', keyDown);
window.addEventListener('resize', syncViewport);
if (window.visualViewport) window.visualViewport.addEventListener('resize', syncViewport);
syncViewport();
if (DEBUG) window.UM = { drawFace, lensAt, get cam() { return cam; }, get lens() { return lens; }, get round() { return round; }, get ask() { return ask; }, get sel() { return sel; }, get game() { return game; }, get view() { return view; }, R, opt, hand, meshes, tapHand, tapRiver, tapList, quickFx, setSpeed: v => { speed = v; }, info: () => renderer.info };
