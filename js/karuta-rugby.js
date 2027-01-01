/* 百人一首 かるたラグビー（karuta-rugby.html）の画面・音・3D・試合の流れ。ルールと試合の状態は js/karuta-rugby-core.js、歌は js/hyakunin.json。
   かるたベースボール（js/hyakunin-baseball.js）と同じ作り：three.js の3D（ナイター・パンダチーム対ライオンチーム）、出題パネル、設定、先に20首を見て覚える、苦手札。
   選手の作り方はかるたベースボールから写して、ラグビーのジャージにした（かるたベースボールのファイルは使わない・変えない）。
   座標：長さの単位はメートル。競技場の真ん中が原点、x が横（タッチラインは ±35）、z がたて。あなた（パンダ）は -z へ攻める。
   トライラインは z＝∓50（あなたが攻めるのは z＝-50）、デッドボールラインは ∓60。ボールの位置 pos（core）は z＝50−pos。
   試合はステートマシン（STATES）：kickoff → pick（イベントを自動で選ぶ）→ attack・scrum・dash・kick（あなたのボール）／
   cpu_attack・cpu_scrum・cpu_dash・cpu_kick（相手のボール。守りの勝負）→ pick …。得点したら kickoff、40分で halftime、80分で fulltime。
   ?debug で window.KR（テスト用）、?debug&fast=8 で時間を8倍速に（fast=.2 なら5分の1の速さ）できる。 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as C from './karuta-rugby-core.js?20270101-11';
import { wireQuit, closeQuit } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';
import { askMode } from './quiz-ask.js?20261226-01';
import { gameVoice } from './game-voice.js?20261226-01';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const SPEED = DEBUG ? Math.max(.1, Number(params.get('fast')) || 1) : 1;
const CANCEL = Symbol('cancel');
const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'karuta-rugby-opt', REC_KEY = 'karuta-rugby-record';
const OPT_DEFAULT = { diff: 'normal', first: 'first', sound: 'on', voice: 'on', dir: 'kami', kmr: 'off' };   // dir：出題 'shimo'＝下の句の札を見て上の句を選ぶ／'kami'＝上の句を見て下の句の札を選ぶ
const OPT_VALUES = { diff: Object.keys(C.CONFIG.difficulty), first: ['first', 'second'], sound: ['on', 'off'], voice: ['on', 'ear', 'off'], dir: ['kami', 'shimo'], kmr: ['on', 'off'] };
function readJSON(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } }
const opt = Object.assign({ ...OPT_DEFAULT }, (() => { const v = readJSON(OPT_KEY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })());
// 出題の初期設定を「上の句 → 下の句」に変えた（2026-12-26）。前の初期設定が保存されている人も、1回だけ切りかえる
if (!opt.kami1) { opt.kami1 = 1; opt.dir = 'kami'; }
Object.entries(OPT_VALUES).forEach(([k, vs]) => { if (!vs.includes(opt[k])) opt[k] = OPT_DEFAULT[k]; });
// オンライン対戦の間は、先に入った人の設定（game.net.my）で2人とも遊ぶ。opt は自分の設定のまま残す
const my = k => (game.net ? game.net.my[k] : opt[k]);
const D = () => C.CONFIG.difficulty[my('diff')];
// いまの作戦の有利・不利（あなたから見て）。作戦を選ぶ前は互角
const EG = () => C.EDGE[String(game.tac ? game.tac.edge : 0)];
const PROF = () => C.cpuProf(D().cpu, String(game.tac ? game.tac.edge : 0));
const LIM = () => D().limit * EG().limit;
const DL = k => T.diffLabel[k || my('diff')];
const REV = () => my('dir') === 'shimo';
// 歌はすべてひらがな（読み札の表記）で見せる。上の句は頭から決まり字の字数を赤い文字に
const kanaLines = n => songOf(n).yomihuda.split('<br>');
const kanaKami = n => kanaLines(n).slice(0, 3).join('　');
const kanaShimo = n => kanaLines(n).slice(3).join('　');
const kanaKamiHTML = n => { const cs = [...kanaKami(n)], k = [...(songOf(n).kimariji || '')].length; return `<span class="kr-kmr">${cs.slice(0, k).join('')}</span>${cs.slice(k).join('')}`; };
const ansOf = n => (REV() ? kanaKami(n) : kanaShimo(n));
const kamiLines = n => songOf(n).yomihuda.split('<br>').slice(0, 3);
// 上の句の札の HTML。設定「決まり字を赤く」がオンなら、頭から決まり字の字数を赤くする（かるたベースボールと同じ）
function kamiHTML(n) {
  let k = opt.kmr === 'on' ? [...(songOf(n).kimariji || '')].length : 0;
  return kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="kr-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }).join('<br>');
}
const longest = ls => Math.max(...ls.map(l => [...l].length));

/* ── 文言（英語版 karuta-rugby_en.html は <html lang="en">。札は日本語のまま） ── */
const EN = document.documentElement.lang === 'en';
const T = EN ? {
  net: {
    wait: w => `Waiting with the password “${w}”…`, joining: 'Connecting…', empty: 'Enter a password.', copied: 'Link copied', invite: w => `Let’s play Hyakunin Isshu rugby! Password: ${w}`,
    fail: { full: 'Two other players are already using this password. Please try another one.', version: 'One of you has an old version of the page open. Please both reload the page.', error: 'Could not connect. Please check your connection and try again.' },
    hold: 'Waiting for your opponent…', away: 'Your opponent lost connection. Waiting…', gone: 'Your opponent left. A robot is playing instead',
    left: s => `⏱ ${s}s left`, watch: '<span>Your opponent is answering…</span>', cpuOk: t => `<span>Your opponent was right in ${t}s</span>`, cpuNg: '<span>Your opponent got it wrong!</span>',
    duel: (a, b) => `<span>You: <b class="y">${a}</b>　Opponent: <b class="y">${b}</b></span>`, sec: t => `${t}s`, miss: '×',
    ko: '<span>Answer correctly before your opponent to get the ball!</span>', punt: '<span>Answer correctly before your opponent and your team catches a long kick!</span>', puntDef: '<span>Answer correctly before your opponent to catch the kick!</span>',
    drop: '<span>Get there before your opponent to kick!</span>', dropDef: '<span>Get there before your opponent to block the kick!</span>', chase: '<span>Get there before your opponent to make the tackle!</span>', first: n => `Be first to ${n} correct!`,
    charged: 'Kick｜blocked…', touchBad: 'The kick｜fell short!', opFever: 'Opponent in the zone!', opFeverSub: 'A run of correct answers gives your opponent the edge',
    descKick: 'Punt: one question each. Answer correctly before your opponent and your team catches it (<b>15–22 m</b>).', descDrop: (n, d) => `Close enough for a drop goal! ${d} m to the try line: get <b>${n}</b> right before your opponent can block it (3 points). Faster answers raise your chances.`,
    rec: 'Online matches are not counted in your record.', again: 'Play again', againWait: 'Waiting for your opponent…', quitAsk: 'Quit? A robot will play on in your place.', invited: 'The password is filled in. Press “Play with a password”.',
  },
  board: 'HYAKUNIN ISSHU KARUTA RUGBY', team: ['Pandas', 'Lions'], you: ' (you)', stamp: 'Correct',
  half: h => (h === 1 ? '1st half' : '2nd half'), left: m => `${m} min left`, over: 'Full time',
  toGo: m => `${m} m to the try line`, cpuToGo: m => `Lions: ${m} m to go`, ownHalf: 'Your try line', oppHalf: 'Their try line',
  soundOn: '🔊 Sound', soundOff: '🔇 Sound',
  role: { attack: 'Attack', scrum: 'Maul', setScrum: 'Scrum', dash: 'Running attack', kick: 'Drop goal', pg: 'Penalty goal', touch: 'Kick to touch', punt: 'Punt', kickoff: 'Kick-off', conv: 'Conversion', cpu_attack: 'Defense', cpu_scrum: 'Defense: maul', cpu_setScrum: 'Defense: scrum', cpu_dash: 'Defense: stop the run', cpu_kick: 'Defense: drop goal', cpu_pg: 'Lions’ penalty goal', inc: 'Referee' },
  bar: ['Big gain', 'Gain'], sec: x => `⏱ ${x}s`, of: (e, l) => `⏱ ${e} / ${l}s`,
  ev: { attack: 'Attack!', scrum: 'Scrum!', dash: 'Breakaway chance!', kick: 'Kick at goal!', conv: 'Conversion kick!', cpu_attack: 'Lions attack', cpu_scrum: 'Lions’ scrum', cpu_dash: 'Lions break away!', cpu_kick: 'Lions kick at goal' },
  evSub: {
    race: (a, b) => `First to ${a} correct wins! (Lions need ${b})`, conv: p => `Answer right to kick the goal (+${p})!`, cpu_conv: 'The Lions kick for the extra points',
    attack: 'Answer correctly to drive forward. The faster, the farther!', scrum: n => `${n} right in a row to push through for a try!`, dash: n => `Race the Lions! First to ${n} right runs in a try!`, kick: n => `${n} right in a row to take the kick! Faster answers raise the success rate`,
    cpu_attack: 'Answer before the Lions do to make the tackle!', cpu_scrum: n => `Win ${n} first to push them back!`, cpu_dash: 'Answer before the Lions to stop them!', cpu_kick: 'Answer before the Lions to block the kick!',
  },
  msg: {
    attack: '<span>Answer fast to break through!</span>', scrum: (k, n) => `<span>Push! <b class="y">${k} / ${n}</b> in a row</span>`,
    kick: (k, n) => `<span>Answer fast to raise the success rate! <b class="y">${k} / ${n}</b> in a row</span>`, conv: '<span>Answer fast to raise the success rate!</span>', race: '<span>The Lions are answering too — keep going!</span>', duel: lim => `<span>The Lions answer in <b class="y">${lim}s</b> — beat them!</span>`,
    duelSlow: lim => `<span>The Lions are unsure — you have <b class="y">${lim}s</b></span>`,
  },
  tag: { attack: 'Attack', conv: 'Conversion', race: 'Maul', setScrum: 'Scrum', touch: 'Kick to touch', punt: 'Punt', duelKickoff: 'Kick-off', scrum: (i, n) => `Scrum ${i}/${n}`, dash: (i, n) => `Breakaway ${i}/${n}`, kick: (i, n) => `Kick ${i}/${n}`, duel: 'Tackle!', duelScrum: 'Push back!', duelKick: 'Blocked!' },
  okIn: t => `Correct in ${t}s!`, wrong: 'Wrong', timeUp: 'Time’s up', answerIs: x => `. The answer: “<span class="ans" lang="ja">${x}</span>”`,
  gain: m => `${m} m gained!`, bigGain: m => `Big gain! ${m} m!`, combo: k => `${k} in a row!`,
  turnover: 'Turnover!', turnoverSub: 'The Lions steal the ball', tackled: 'Tackled!', lostBall: 'They stole the ball at the tackle…',
  maulWin: 'Maul drives on!', maulStopped: 'Maul stopped…', maulStoppedSub: 'The Lions win the ball', maulHeld: 'Maul stopped!', maulHeldSub: 'You win the ball!',
  setWin: 'Scrum won!', setWinSub: m => `Ball secured, ${m} m gained`, setLost: 'Scrum lost…', setLostSub: 'The Lions win the ball', setHeld: 'Scrum won!', setHeldSub: 'You steal the ball!', cpuSetWin: 'Lions win their scrum',
  inc: { whistle: 'Whistle!', foul: (t, n) => `${t} penalty: ${n}`, penTo: t => `Penalty kick to the ${t}`, scrumTo: t => `Scrum, ${t}’ ball`,
    chance: (o, p, mine) => `${o} foul → ${p}’ chance${mine ? '!' : '…'}`, miss: (a, d) => `${a} mistake → ${d}’ ball`,
    knock: { name: 'Knock-forward (knock-on)', what: 'dropped the ball forward' }, throwf: { name: 'Forward pass', what: 'passed the ball forward' },
    fouls: { defFoul: [{ name: 'Offside', what: 'joined play from an offside position' }, { name: 'High tackle', what: 'tackled above the shoulders' }, { name: 'Not rolling away', what: 'stayed lying in the ruck' }], atkFoul: [{ name: 'Not releasing the ball', what: 'held on to the ball after being tackled' }] } },
  pen: { pg: 'Penalty goal!', cpuPg: 'Lions go for goal', touch: 'Kick to touch!', touchWhy: 'Too far to kick at goal, so kick it far down the field', touchSub: 'Answer right to kick the ball out far down the field', touchOk: m => `${m} m gained!`, touchOkSub: 'Pandas’ ball', touchBad: 'Not a good kick…', touchBadSub: 'The Lions catch it', cpuTouch: m => `Lions kick to touch: back ${m} m`, cpuTouchSub: 'Lions’ ball' },
  penPanel: { title: t => `Penalty kick to the ${t}`, near: 'Close to goal (within 40 m)', far: 'Far from goal', goal: 'Penalty goal', goalSub: 'Kick at goal → 3 points if it goes over', touch: 'Kick to touch', touchSub: 'Kick it out far → gain ground, keep the ball', dist: d => `${d} m to the try line` },
  tipLabel: 'New scene', tipOk: 'Got it',
  tips: {
    kickoff: ['Kick-off', 'A buzzer race: the first team to answer right gets the ball.'],
    maul: ['Maul', 'You and the Lions answer at the same time. Reach the target number of right answers first to drive forward.'],
    scrum: ['Scrum', 'You and the Lions answer at the same time. First to the target number of right answers wins the ball.'],
    run: ['Running attack', 'A race with the Lions. Each right answer passes the ball along and moves you forward. Get the target number first to score a try!'],
    dg: ['Drop goal', 'Answer right in a row to kick. 3 points if it goes over. Faster answers make it more likely.'],
    punt: ['Punt', 'One right answer kicks it high. Faster answers make it easier for your team to catch.'],
    touch: ['Kick to touch', 'One right answer kicks it far down the field. Faster answers go farther.'],
    conv: ['Goal kick', 'One right answer to kick. 2 more points if it goes over. Faster answers make it more likely.'],
  },
  rate: 'Success', rateNow: 'Answer now:', rateCpu: 'Lions’ success', pull: 'Wide…', pullSub: 'Lions’ ball', charge: 'Kick blocked!', chargeSub: 'You blocked the kick and won the ball!',
  koMsgRecv: '<span>Answer first to catch the kick-off!</span>', koMsgKick: '<span>Answer first to chase and win the ball back!</span>', koWin: 'Caught it!', koLose: 'The Lions have it', koSub: t => `${t}’ ball`,
  puntLost: 'The Lions caught it…', puntLostSub: m => `${m} m gained, but the ball goes to the Lions`,
  pushed: 'Pushed back!', pushedSub: 'The scrum resets', scrumLost: 'Scrum lost…', scrumWin: 'Through the scrum!',
  tac: {
    attack: {
      scrum: { name: 'Maul', call: 'Drive the maul!', stars: 2, desc: 'Bind together and drive forward. Beat the Lions to 3 correct answers to push on (a try if you reach the line).' },
      run: { name: 'Running Attack', call: 'Running Attack!', stars: 3, desc: (n, d) => `A race with the Lions. Each right answer runs <b>10 m</b>. ${d} m to the try line: first to <b>${n}</b> right wins. Each right answer is a pass to a team-mate. Win and you score; lose and you are tackled from behind (you keep the ground you made).` },
      kick: { name: 'Kick', call: 'Kick!', stars: 1, desc: 'Punt: one right answer kicks high for <b>15–22 m</b> and you chase it. Faster answers make the catch more likely.', descNear: (n, d) => `Close to goal: drop goal! ${d} m out: <b>${n} in a row</b> to kick for 3 points. Faster answers raise the success rate.` },
    },
    defense: {
      pack: { name: 'Pack Defense', call: 'Pack Defense!', desc: 'Everyone crowds in to push back. Strong against the <b>Maul</b>!' },
      tackle: { name: 'Tackle Focus', call: 'Tackle Ready!', desc: 'Step up and tackle. Strong against the <b>Running Attack</b>!' },
      kickwatch: { name: 'Kick Watch', call: 'Kick Watch!', desc: 'Drop back and wait. Strong against the <b>Kick</b>!' },
    },
    titleAtk: 'Choose your attack', titleDef: 'Choose your defense', subAtk: 'Just like rock-paper-scissors: pick the attack whose hand beats the Lions’ defense!', subDef: n => `Just like rock-paper-scissors: pick the defense whose hand beats the Lions’ attack (${n} m to your line)`,
    handName: { gu: 'Rock', choki: 'Scissors', pa: 'Paper' }, handIcon: { gu: '✊', choki: '✌️', pa: '🖐️' }, win: n => `◎ Beats: ${n}`, lose: n => `△ Loses to: ${n}`, tie: n => `＝ Draw: ${n}`,
    why: {
      scrum: { pack: 'A packed defense pushes back and stops the maul', tackle: 'A tackle stops one player; against a bound maul it becomes a shove', kickwatch: 'The defense has dropped back, so too few are left to push' },
      run: { pack: 'When defenders bunch in the middle, the wide space opens. Pass it out and run through', tackle: 'Rushing tacklers stop the runner before the pass', kickwatch: 'Defenders waiting deep chase down the break' },
      kick: { pack: 'Bunched defenders still race back after the kick', tackle: 'When the defense rushes up, the space behind opens. Kicking into it is a classic rugby move', kickwatch: 'Defenders waiting deep catch the high ball' },
    },
    stars: 'Difficulty', go: 'Go with this!', pickFirst: 'Pick a tactic',
    edge: { atk: { '1': 'You win the hand!', '0': 'A draw', '-1': 'You lose the hand…' }, def: { '1': 'You win the hand!', '0': 'A draw', '-1': 'You lose the hand…' }, fever: '🔥 IN THE ZONE!' },
    edgeSub: { atk: { '1': 'Your hand beats their defense — easier to gain ground', '0': 'No advantage either way — answer well!', '-1': 'Their defense wins — answer well to break through' }, def: { '1': 'Your hand wins — easier to stop them', '0': 'No advantage either way — answer fast to stop them', '-1': 'Their attack wins — answer fast to stop them' }, fever: 'Your answer streak gives you the advantage!' },
    short: { '1': 'Advantage', '0': 'Even', '-1': 'Disadvantage', fever: '🔥 Zone' },
    you: 'You', lions: 'Lions', cpuIs: t => `Lions: ${t}`, chip: (a, b) => `🐼 ${a} × 🦁 ${b}`,
    feverBanner: '🔥 IN THE ZONE! Your next play gets the advantage whatever the matchup',
  },
  fever: 'IN THE ZONE!', feverSub: n => `${n} in a row! Next play gets the advantage`,
  spurt: 'Final sprint!', spurtSub: p => `Last 10 minutes: a try is worth ${p} points!`,
  again: 'This poem will come back soon', revenge: '🔁 Again!',
  review: 'First-half review', reviewSub: 'The poems you missed. Remember them for the second half!', reviewGo: 'Second half!', reviewNone: 'No misses in the first half!',
  kickLong: 'Punt! Kick high and chase it', kickGood: m => `${m} m gained!`, kickGoodSub: 'A leaping catch!', kickBad: 'Short kick…', kickBadSub: 'The Lions catch it',
  cpuKickLong: m => `Lions kick: pushed back ${m} m`, cpuKickCaught: 'Caught!', cpuKickCaughtSub: 'Your ball!', scrumPushed: 'Pushed back…',
  raceOk: 'Correct!', raceNg: 'Miss', dashRace: n => `<span>First to <b class="y">${n}</b> right wins! Each right answer passes the ball back to a team-mate.</span>`, dodge: 'Pass!', convMiss: 'Missed…', breakaway: 'Clear!', slow: 'SLOW MOTION', kickMiss: 'Kick missed…', kickMissSub: 'Lions’ ball from their 22',
  tackle: 'Great tackle!', tackleSub: 'You stole the ball at the tackle!', cpuGain: m => `The Lions gain ${m} m`, held: 'Held!', heldSub: 'The scrum holds',
  cpuKickMiss: 'Wide!', cpuKickMissSub: 'Your ball from your 22',
  wind: (s, ar) => `Wind <b>${ar}</b> ${['', 'light', 'moderate', 'strong'][s]}`, windNone: 'No wind',
  windMiss: 'Blown wide…', cpuWindMiss: 'Blown wide!', windMissSub: 'Even with every answer right, the wind can carry the ball', postHit: 'Hit the post…', cpuPostHit: 'Off the post!', postHitSub: 'So close! Lions’ ball',
  bounce: 'A bad bounce!', bounceSub: 'The oval ball bounced to the Lions', bounceMine: 'Lucky bounce!', bounceMineSub: 'The ball bounced your way!', cpuGoal: 'Lions goal', cpuTry: 'Lions try…',
  try: 'TRY!!', goal: 'GOAL!!', tryPts: p => `+${p} points!`, scorer: t => `${t} score`,
  kickoff: 'Kick-off!', kickoffSub: t => `${t} kick off`, halftime: 'Half time', halftimeSub: 'Now attacking the other way', endSwap: 'Now attacking the other way', secondHalf: 'Second half',
  fulltime: 'No side!', fulltimeSub: 'Full time',
  outcome: { win: 'You win!', lose: 'You lose…', draw: 'Draw' }, score: (a, b) => `Pandas ${a} − ${b} Lions`,
  stats: ['Tries', 'Goals (kicks)', 'Correct answers', 'Accuracy', 'Avg. time', 'Tackles', 'Questions', 'Best streak'],
  log: 'Scoring', logRow: (min, t, k) => `${min}′ ${t} ${k === 'try' ? 'try (5)' : k === 'conv' ? 'conversion (2)' : 'penalty goal (3)'}`, noLog: 'No points scored.',
  rec: (l, r) => `${l} record: ${r.w} W ${r.l} L ${r.d} D`, missed: 'Poems you missed (tap to open the poem page)', noMiss: 'No mistakes. Well done!',
  diffLabel: { easy: 'Easy', normal: 'Normal', hard: 'Hard' },
  diffHint: { easy: '8 seconds to answer.', normal: '6 seconds to answer.', hard: '4 seconds to answer.' },
  recStart: (l, r) => `${l} record: <b>${r.w}</b> W <b>${r.l}</b> L <b>${r.d}</b> D`, noRec: l => `No games on ${l} yet.`,
  lead: { kami: 'Look at the upper verse and choose the card with its lower verse.', shimo: 'Look at the lower-verse card and choose its upper verse.' },
  studyNote: { kami: 'Look at the right card (upper verse) and choose the left card (lower verse).', shimo: 'Look at the right card (lower verse) and choose the left card (upper verse).' },
  noWebgl: 'This device can’t display the 3D view.', weakIn: n => `${n} of these poem${n > 1 ? 's are' : ' is'} your weak card${n > 1 ? 's' : ''} (orange frame).`, weakTag: 'Weak card',
  swapped: n => `Switched to ${n} different poems.`, quitAsk: 'Quit the game?', loading: 'Loading poems…', loadErr: 'Failed to load. Please reload the page.', no: (n, name) => `${n}. ${name}`,
} : {
  net: {
    wait: w => `合言葉「${w}」で、相手を待っています…`, joining: 'つないでいます…', empty: '合言葉を入れてください。', copied: 'リンクをコピーしました', invite: w => `百人一首 かるたラグビーで対戦しよう！ 合言葉：${w}`,
    fail: { full: 'この合言葉は、ほかの2人が使っています。別の合言葉にしてください。', version: 'どちらかのページが古いようです。2人ともページを読み込み直してください。', error: 'つながりませんでした。通信を確かめて、もう一度お試しください。' },
    hold: '相手を待っています…', away: '相手の通信が切れました。待っています…', gone: '相手がいなくなったので、ロボットが代わっています',
    left: s => `⏱ 残り ${s}秒`, watch: '<span>相手が答えています…</span>', cpuOk: t => `<span>相手は${t}秒で正解</span>`, cpuNg: '<span>相手がまちがえた！</span>',
    duel: (a, b) => `<span>あなた <b class="y">${a}</b>　相手 <b class="y">${b}</b></span>`, sec: t => `${t}秒`, miss: '×',
    ko: '<span>相手より速く正解すれば、ボールを取れる！</span>', punt: '<span>相手より速く正解すれば、大きく蹴って味方がキャッチ！</span>', puntDef: '<span>相手より速く正解すれば、キックをキャッチできる！</span>',
    drop: '<span>相手より先に決まった数だけ正解すれば、キックできる！</span>', dropDef: '<span>相手より先に決まった数だけ正解して、キックを止めろ！</span>', chase: '<span>相手より先に決まった数だけ正解して、タックルしろ！</span>', first: n => `先に${n}問正解しろ！`,
    charged: 'キックを｜止められた…', touchBad: '相手のキックが｜短い！', opFever: '相手がゾーン！', opFeverSub: '連続正解のパワーで、相手が有利',
    descKick: 'パント：2人とも1問。相手より速く正解すると、高く蹴って味方がキャッチ（<b>15〜22m</b>）。', descDrop: (n, d) => `ゴールに近いので、ドロップゴール！ トライラインまで${d}m：相手に止められる前に<b>${n}問</b>正解すれば蹴る（3点）。速く答えるほど成功率アップ。`,
    rec: 'オンライン対戦は、成績に数えません。', again: 'もう一試合', againWait: '相手の返事を待っています…', quitAsk: '試合をやめますか？ あなたの代わりにロボットが続けます。', invited: '招待された合言葉が入っています。「合言葉で対戦」を押してください。',
  },
  board: '時雨の百人一首 かるたラグビー', team: ['パンダ', 'ライオン'], you: '（あなた）', stamp: '正解',
  half: h => (h === 1 ? '前半' : '後半'), left: m => `残り ${m}分`, over: '試合終了',
  toGo: m => `トライまで ${m}m`, cpuToGo: m => `相手トライまで ${m}m`, ownHalf: '自陣', oppHalf: '敵陣',
  soundOn: '🔊 音声', soundOff: '🔇 音声',
  role: { attack: '攻撃', scrum: 'モール', setScrum: 'スクラム', dash: 'ランニング攻撃', kick: 'ドロップゴール', pg: 'ペナルティゴール', touch: 'タッチキック', punt: 'パント', kickoff: 'キックオフ', conv: 'ゴールキック', cpu_attack: '守り', cpu_scrum: '守り：モール', cpu_setScrum: '守り：スクラム', cpu_dash: '守り：ランを止めろ', cpu_kick: '守り：ドロップゴール', cpu_pg: 'ライオンのペナルティゴール', inc: '反則' },
  bar: ['大きく前進', '前進'], sec: x => `⏱ ${x}秒`, of: (e, l) => `⏱ ${e} / ${l}秒`,
  ev: { attack: '攻撃！', scrum: 'スクラム！', dash: '単独ダッシュのチャンス！', kick: 'キックチャンス！', conv: 'ゴールキック！', cpu_attack: 'ライオンの攻撃', cpu_scrum: 'ライオンボールのスクラム', cpu_dash: 'ライオンが抜け出した！', cpu_kick: 'ライオンのキック' },
  evSub: {
    race: (a, b) => `先に${a}問｜正解したほうが｜勝ち！｜（ライオンは${b}問）`, conv: p => `1問正解でゴール！（${p}点）`, cpu_conv: 'ライオンのゴールキック',
    attack: '正解すると前進。速いほど大きく進む！', scrum: n => `${n}問連続正解で押し切ってトライ！`, dash: n => `ライオンと競走！ ｜先に${n}問正解で｜独走トライ！`, kick: n => `${n}問連続正解で蹴る！ 速く答えるほど成功率アップ`,
    cpu_attack: '相手より先に正解してタックル！', cpu_scrum: n => `先に${n}回勝てば押し返せる！`, cpu_dash: '相手より先に正解して止めろ！', cpu_kick: '相手より先に正解して、キックを止めろ！',
  },
  msg: {
    attack: '<span>速く正解するほど、大きく前進！</span>', scrum: (k, n) => `<span>押せ！ 連続正解 <b class="y">${k} / ${n}</b></span>`,
    kick: (k, n) => `<span>速く答えるほど成功率アップ！ 連続正解 <b class="y">${k} / ${n}</b></span>`, conv: '<span>速く答えるほど成功率アップ！</span>', race: '<span>ライオンも答えている！ どんどん正解して押せ！</span>', duel: lim => `<span>相手は <b class="y">${lim}秒</b> で答える。先に正解しろ！</span>`,
    duelSlow: lim => `<span>相手は迷っている。持ち時間 <b class="y">${lim}秒</b></span>`,
  },
  tag: { attack: '攻撃', conv: 'ゴールキック', race: 'モール', setScrum: 'スクラム', touch: 'タッチキック', punt: 'パント', duelKickoff: 'キックオフ', scrum: (i, n) => `スクラム ${i}/${n}`, dash: (i, n) => `ダッシュ ${i}/${n}`, kick: (i, n) => `キック ${i}/${n}`, duel: 'タックル！', duelScrum: '押し返せ！', duelKick: 'キックをじゃませよ！' },
  okIn: t => `${t}秒で正解！`, wrong: 'まちがい', timeUp: '時間切れ', answerIs: x => `　正解は「<span class="ans">${x}</span>」`,
  gain: m => `${m}m 前進！`, bigGain: m => `大きく前進！ ${m}m！`, combo: k => `${k}連続！`,
  turnover: 'ターンオーバー！', turnoverSub: 'ライオンにボールを奪われた', tackled: 'タックルされた！', lostBall: 'ボールを奪われた…',
  maulWin: 'モールで｜押しこんだ！', maulStopped: 'モールを｜止められた…', maulStoppedSub: 'ボールを奪われた', maulHeld: 'モールを止めた！', maulHeldSub: 'ボールを奪った！',
  setWin: 'スクラムで｜押し勝った！', setWinSub: m => `ボールを確保して ${m}m 前進`, setLost: 'スクラムで｜押し負けた…', setLostSub: 'ボールを奪われた', setHeld: 'スクラムで｜押し勝った！', setHeldSub: 'ボールを奪った！', cpuSetWin: 'ライオンが｜スクラムを確保',
  inc: { whistle: 'ピーッ！', foul: (t, n) => `${t}の反則：${n}`, penTo: t => `${t}にペナルティキック`, scrumTo: t => `${t}ボールのスクラムで再開`,
    chance: (o, p, mine) => `${o}の反則 → ${p}のチャンス${mine ? '！' : '…'}`, miss: (a, d) => `${a}のミス → ${d}のボール`,
    knock: { name: 'ノックフォワード（ノックオン）', what: 'ボールを前に落とした' }, throwf: { name: 'スローフォワード', what: 'ボールを前にパスした（パスは横か後ろだけ）' },
    fouls: { defFoul: [{ name: 'オフサイド', what: 'オフサイドの位置から、プレーに加わった' }, { name: '危険なタックル', what: '肩より上をタックルした' }, { name: 'ノット・ロール・アウェイ', what: '倒れたまま、ラックの外に出なかった' }], atkFoul: [{ name: 'ノット・リリース・ザ・ボール', what: 'タックルされたのに、ボールをすぐに手放さなかった' }] } },
  pen: { pg: 'ペナルティ｜ゴール！', cpuPg: 'ライオンが｜ペナルティゴールを｜ねらう', touch: 'タッチキック！', touchWhy: 'ゴールまで遠いので、大きく蹴って前に進む', touchSub: '1問正解で、大きく蹴って前進', touchOk: m => `${m}m 前進！`, touchOkSub: 'パンダボールで再開', touchBad: 'うまく｜蹴れなかった…', touchBadSub: 'ライオンにキャッチされた', cpuTouch: m => `ライオンの｜タッチキックで ｜${m}m 下がった`, cpuTouchSub: 'ライオンボールで再開' },
  penPanel: { title: t => `${t}のペナルティキック`, near: 'ゴールに近い（40m以内）', far: 'ゴールから遠い', goal: 'ペナルティゴール', goalSub: 'ゴールに蹴りこむ → 入れば3点', touch: 'タッチキック', touchSub: '大きく蹴り出す → 前進して、自分たちのボール', dist: d => `トライラインまで ${d}m` },
  tipLabel: 'はじめての場面', tipOk: 'わかった',
  tips: {
    kickoff: ['キックオフ', '早押しの勝負。先に正解したチームがボールを取る。'],
    maul: ['モール', 'ライオンと同時に答える勝負。先に決まった数だけ正解すると、押しこんで前進できる。'],
    scrum: ['スクラム', 'ライオンと同時に答える勝負。先に決まった数だけ正解したほうがボールを取る。'],
    run: ['ランニング攻撃', 'ライオンと競走。正解するたびに味方へパスをつないで前進。先に決まった数だけ正解すればトライ！'],
    dg: ['ドロップゴール', '続けて正解するとキック。入れば3点。速く答えるほど入りやすい。'],
    punt: ['パント', '1問正解で高く蹴る。速く答えるほど、味方がキャッチしやすい。'],
    touch: ['タッチキック', '1問正解で大きく蹴って前進。速く答えるほど遠くまで進む。'],
    conv: ['ゴールキック', '1問正解でキック。入ればさらに2点。速く答えるほど入りやすい。'],
  },
  rate: '成功率', rateNow: '今答えたら成功率', rateCpu: 'ライオンの成功率', pull: 'ゴールを｜それてしまった…', pullSub: 'ライオンボールで再開', charge: 'キックを止めた！', chargeSub: 'キックを止めて、ボールを奪った！',
  koMsgRecv: '<span>先に正解すれば、キックオフのボールをキャッチできる！</span>', koMsgKick: '<span>先に正解すれば、追いかけてボールを取りかえせる！</span>', koWin: 'キャッチ！', koLose: 'ライオンに｜キャッチされた', koSub: t => `${t}ボール`,
  puntLost: 'ライオンに｜キャッチされた…', puntLostSub: m => `${m}m 進んだけれど、ボールはライオンへ`,
  pushed: '押し戻された！', pushedSub: 'もう一度スクラム', scrumLost: 'スクラムで｜押し負けた…', scrumWin: 'スクラム突破！',
  tac: {
    attack: {
      scrum: { name: 'モール', call: 'モールで｜押しこめ！', stars: 2, desc: 'みんなで組んで押しこむ。ライオンより先に3問正解すれば前進（トライラインに届けばトライ）。' },
      run: { name: 'ランニング攻撃', call: 'ランニング攻撃！', stars: 3, desc: (n, d) => `ライオンと競走。1問正解で<b>10m</b>進む。トライラインまで${d}m：先に<b>${n}問</b>正解したほうが勝ち。正解するたびに、後ろの味方へパスをつなぐ。勝てばトライ、負けると後ろからタックルされる（進んだ分は残る）。` },
      kick: { name: 'キック', call: 'キック！', stars: 1, desc: 'パント：1問正解で高く蹴って、味方が追いかけてキャッチ（<b>15〜22m</b>）。速く答えるほどキャッチしやすい。', descNear: (n, d) => `ゴールに近いので、ドロップゴール！ トライラインまで${d}m：<b>${n}問</b>連続正解で蹴る（3点）。速く答えるほど成功率アップ。` },
    },
    defense: {
      pack: { name: '密集守備', call: '密集守備！', desc: 'みんなで集まって押し返す。<b>モール</b>に強い！' },
      tackle: { name: 'タックル重視', call: 'タックル態勢！', desc: '前に出てタックル。<b>ランニング攻撃</b>に強い！' },
      kickwatch: { name: 'キック警戒', call: 'キック警戒！', desc: 'うしろに下がって待つ。<b>キック</b>に強い！' },
    },
    titleAtk: '攻撃の作戦を選ぼう', titleDef: '守りの作戦を選ぼう', subAtk: 'じゃんけんと同じ。ライオンの守りの手に勝つ攻撃を選ぼう！', subDef: n => `じゃんけんと同じ。ライオンの攻撃の手に勝つ守りを選ぼう（あなたのトライラインまで ${n}m）`,
    handName: { gu: 'グー', choki: 'チョキ', pa: 'パー' }, handIcon: { gu: '✊', choki: '✌️', pa: '🖐️' }, win: n => `◎ 勝ち：${n}`, lose: n => `△ 負け：${n}`, tie: n => `＝ あいこ：${n}`,
    // どうしてその勝ち負けになるか（why[攻撃][守り]）。ラグビーの考え方をひとこと
    why: {
      scrum: { pack: 'みんなで固まって押し返すと、モールは前に進めない', tackle: 'タックルは1人を止める技。組んだモールとは押し合いになる', kickwatch: '守りがうしろに下がっていて、押し返す人が足りない' },
      run: { pack: '守りが真ん中に集まると、外側が空く。パスで外へ回して走りぬける', tackle: '前に出るタックルで、パスをつなぐ前に止められる', kickwatch: 'うしろで待つ守りが、抜け出した選手を追いかける' },
      kick: { pack: '前に集まった守りも、蹴ったボールを急いで追いかける', tackle: '守りが前に出ると、うしろが空く。そこへ蹴るのがラグビーの定番', kickwatch: 'うしろで待つ守りが、落ちてくるボールをキャッチする' },
    },
    stars: '難しさ', go: 'この作戦でいく！', pickFirst: '作戦をえらんでね',
    edge: { atk: { '1': 'じゃんけん勝ち！', '0': 'あいこ', '-1': 'じゃんけん負け…' }, def: { '1': 'じゃんけん勝ち！', '0': 'あいこ', '-1': 'じゃんけん負け…' }, fever: '🔥ゾーン！' },
    edgeSub: { atk: { '1': 'ライオンの守りに勝った。前に進みやすい！', '0': '有利も不利もなし。正解で勝負！', '-1': '守りに負けた。正解で押し切ろう！' }, def: { '1': 'ライオンを止めやすい！', '0': '有利も不利もなし。速く正解して止めよう！', '-1': 'ライオンが進みやすい。速く正解して止めよう！' }, fever: '連続正解のパワーで、この作戦は有利！' },
    short: { '1': '有利！', '0': '互角', '-1': '不利…', fever: '🔥ゾーン' },
    you: 'あなた', lions: 'ライオン', cpuIs: t => `ライオン：${t}`, chip: (a, b) => `🐼 ${a} × 🦁 ${b}`,
    feverBanner: '🔥 ゾーン突入中！ 次の作戦は、相性に関係なく有利になる',
  },
  fever: 'ゾーン突入！', feverSub: n => `${n}問連続正解！ 次のプレーは有利`,
  spurt: 'ラストスパート！', spurtSub: p => `のこり10分　トライは${p}点！`,
  again: 'この歌は、すぐにもう一度出るよ', revenge: '🔁 さっきの歌！',
  review: '前半のおさらい', reviewSub: '前半にまちがえた歌です。後半に出たら取りかえそう！', reviewGo: '後半へ！', reviewNone: '前半は｜まちがいなし！',
  kickLong: 'パント！ 高く蹴って追いかけろ', kickGood: m => `${m}m 前進！`, kickGoodSub: 'ジャンプしてキャッチ！', kickBad: 'キックが短い…', kickBadSub: 'ライオンにキャッチされた',
  cpuKickLong: m => `ライオンの｜キックで ｜${m}m 下がった`, cpuKickCaught: 'キャッチ！', cpuKickCaughtSub: 'ボールを奪った！', scrumPushed: '押し戻された…',
  raceOk: '正解！', raceNg: 'ミス', dashRace: n => `<span>先に<b class="y">${n}問</b>正解したほうが勝ち！ 正解するたびに、後ろの味方へパスをつなぐ</span>`, dodge: 'パス！', convMiss: '外れた…', breakaway: '抜けた！', slow: 'スローモーション', kickMiss: 'キック失敗…', kickMissSub: 'ライオンボールで再開',
  tackle: 'ナイスタックル！', tackleSub: 'ボールを奪った！', cpuGain: m => `ライオンが ｜${m}m 前進`, held: '押し返した！', heldSub: 'スクラムでボールを奪った！',
  cpuKickMiss: '外れた！', cpuKickMissSub: 'パンダボールで再開',
  wind: (s, ar) => `風 <b>${ar}</b> ${['', '弱い', 'ふつう', '強い'][s]}`, windNone: '風 なし',
  windMiss: '風に流されて｜しまった…', cpuWindMiss: '風に流された！', windMissSub: '全問正解でも、風でボールが流されることがある', postHit: 'ポストに｜当たって｜しまった…', cpuPostHit: 'ポストに｜当たった！', postHitSub: 'おしい！ ライオンボールで再開',
  bounce: 'ボールが不規則に｜はねた！', bounceSub: '楕円のボールがライオンの前へ', bounceMine: 'ボールがはねて｜パンダの前に！', bounceMineSub: 'ボールを奪った！', cpuGoal: 'ライオンのゴール', cpuTry: 'ライオンの｜トライ…',
  try: 'トライ！！', goal: 'ゴール！！', tryPts: p => `${p}点！`, scorer: t => `${t}に得点`,
  kickoff: 'キックオフ！', kickoffSub: t => `${t}のキックで始まる`, halftime: 'ハーフタイム', halftimeSub: '後半は、攻める向きが逆になる', endSwap: '攻める向きが逆になる', secondHalf: '後半',
  fulltime: 'ノーサイド！', fulltimeSub: '試合終了',
  outcome: { win: 'あなたの勝ち！', lose: 'あなたの負け…', draw: '引き分け' }, score: (a, b) => `パンダ ${a} − ${b} ライオン`,
  stats: ['トライ', 'ゴール（キック）', '正解数', '正解率', '平均', 'タックル成功', '問題数', '最高連続正解'],
  log: '得点の記録', logRow: (min, t, k) => `${min}分　${t}　${k === 'try' ? 'トライ（5点）' : k === 'conv' ? 'ゴールキック（2点）' : 'キックのゴール（3点）'}`, noLog: '得点はありませんでした。',
  rec: (l, r) => `${l}の成績：${r.w}勝 ${r.l}敗 ${r.d}分`, missed: 'まちがえた歌（タップで歌のページへ）', noMiss: 'まちがえた歌はありません。お見事！',
  diffLabel: { easy: 'やさしい', normal: 'ふつう', hard: 'むずかしい' },
  diffHint: { easy: '答える時間は8秒です。', normal: '答える時間は6秒です。', hard: '答える時間は4秒です。' },
  recStart: (l, r) => `${l}の成績：<b>${r.w}</b>勝 <b>${r.l}</b>敗 <b>${r.d}</b>分`, noRec: l => `${l}は、まだ試合をしていません。`,
  lead: { kami: '上の句を見て、下の句の札を選びます。', shimo: '下の句の札を見て、上の句を選びます。' },
  studyNote: { kami: '右の札（上の句）を見て、左の札（下の句）を選びます。', shimo: '右の札（下の句）を見て、左の札（上の句）を選びます。' },
  noWebgl: 'この端末では3Dの画面を表示できません。', weakIn: n => `このうち${n}首が、あなたの苦手札です（オレンジの枠）。`, weakTag: '苦手札',
  swapped: n => `別の${n}首に入れ替えました。`, quitAsk: '試合をやめますか？', loading: '歌を読み込み中…', loadErr: '読み込みに失敗しました。ページを読み込み直してください。', no: (n, name) => `${n}番　${name}`,
};
const poetOf = s => (EN ? s.name_en : s.name);
const poemPage = n => `${n}${EN ? '_en' : ''}.html`;
const LANG = EN ? 'en' : 'ja';

/* ── 歌のデータ ── */
let SONGS = null;
const ALL = Array.from({ length: 100 }, (_, i) => i + 1);
const songOf = n => SONGS[n - 1];
const plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
async function loadData() {
  const r = await fetch('js/hyakunin.json?20261212-01');
  if (!r.ok) throw new Error(r.status);
  const d = await r.json();
  SONGS = ALL.map(n => { const s = d[String(n)]; return { n, first: s.first, second: s.second, yomihuda: s.yomihuda, torihuda: s.torihuda, kimariji: s.kimariji || '', name: plain(s.name), name_en: s.name_en || plain(s.name), modern_en: s.modern_en || '' }; });
}
// 出題する20首（かるたベースボールと同じ。「別の20首に入れ替える」まで同じ歌が出る）
const SET_N = C.CONFIG.setSize;
if (!Array.isArray(opt.met)) opt.met = [];
opt.met = [...new Set(opt.met.filter(n => ALL.includes(n)))];
const KA = () => window.KarutaAnalysis;
const weakNums = () => { const ka = KA(); return ka && ka.weakList ? ka.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; };
// 新しい20首：苦手札 → まだ出会っていない歌 → 出会った歌 → 今の20首 の順に選ぶ
const newSet = (now = []) => {
  const weak = weakNums(), rest = ALL.filter(n => !now.includes(n) && !weak.includes(n));
  return [...weak, ...C.shuffle(rest.filter(n => !opt.met.includes(n))), ...C.shuffle(rest.filter(n => opt.met.includes(n))), ...C.shuffle(now.filter(n => !weak.includes(n)))].slice(0, SET_N);
};
if (!Array.isArray(opt.set) || opt.set.length !== SET_N || new Set(opt.set).size !== SET_N || !opt.set.every(n => ALL.includes(n))) opt.set = newSet();
saveJSON(OPT_KEY, opt);

/* ── 時計（タブを離れている間は止まる。?debug&fast で速くできる） ── */
let pausedAt = null, pausedTotal = 0;
const gnow = () => ((pausedAt ?? performance.now()) - pausedTotal) * SPEED;
function pauseGame() { if (pausedAt == null && !game.net) pausedAt = performance.now(); if (ac && !game.net) ac.suspend(); }
function resumeGame() { if (pausedAt != null) { pausedTotal += performance.now() - pausedAt; pausedAt = null; } if (ac && opt.sound === 'on') ac.resume(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { pauseGame(); if (ac) ac.suspend(); } else resumeGame(); });

/* ── 音（ほとんどは Web Audio で作る。得点・花火は音のファイル sound/*.mp3） ── */
let ac = null, master = null, noiseBuf = null;
function initAudio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC(); master = ac.createGain(); master.gain.value = .5; master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
  loadFiles();
}
const soundOn = () => ac && opt.sound === 'on' && !document.hidden;
// 出題のモード：ふつう・音のみ・音なし（js/quiz-ask.js）
const quizAsk = askMode({ quiz: 'kr-quiz', body: 'kr-qbody', opt, heard: () => !!ac && opt.sound !== 'off', now: () => gnow(), layout: () => layout(), song: n => songOf(n), rev: () => REV() });
/* 歌の読み上げ（js/game-voice.js） */
const yomi = gameVoice({ ask: quizAsk, ctx: () => ac, out: () => master, on: () => soundOn() && opt.voice !== 'off' });
const FILE_SND = { point: ['point', 1], noPoint: ['no-point', 1], hanabiRen: ['hanabi_renzoku', .8], applause: ['applause', .8], heart: ['heartbeat', 2.4] };   // heart：キックのときの心臓の鼓動（大きめ。くり返し流す）
const fileBuf = {};
let filesLoaded = false;
function loadFiles() {
  if (filesLoaded || !ac || opt.sound !== 'on') return;
  filesLoaded = true;
  Object.entries(FILE_SND).forEach(([k, [f]]) => {
    fetch(`sound/${f}.mp3?20261214-01`).then(r => r.arrayBuffer()).then(a => ac.decodeAudioData(a)).then(buf => { fileBuf[k] = buf; }).catch(() => {});
  });
}
function playFile(k) {
  if (!soundOn()) return true;
  if (!fileBuf[k]) return false;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = fileBuf[k]; g.gain.value = FILE_SND[k][1];
  s.connect(g); g.connect(master); s.start();
  return true;
}
function tone(freq, dur, { type = 'square', vol = .12, at = 0, to = null } = {}) {
  if (!soundOn()) return;
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur * .7); g.gain.linearRampToValueAtTime(0, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .02);
}
// 心臓の音（ドクン）：低い音がすぐに消える。スマホやノートパソコンの小さいスピーカーでも聞こえるように、1オクターブ上の音（三角波）も重ねる
function beat(at, f0, vol) {
  if (!soundOn()) return;
  const t = ac.currentTime + at;
  [['sine', f0, vol], ['triangle', f0 * 2, vol * .5]].forEach(([type, f, v]) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .55, t + .16);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + .2);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + .24);
  });
}
function noise(dur, { vol = .2, at = 0, freq = 1200, q = .8, to = null, attack = .005, type = 'bandpass' } = {}) {
  if (!soundOn()) return;
  const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.linearRampToValueAtTime(0, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + .02);
}
const notes = (list, step, opts = {}) => list.forEach((f, i) => f && tone(f, step * .95, { ...opts, at: (opts.at || 0) + i * step }));
// 審判の笛：高い音を細かくふるわせる（「ピッ」・長い「ピーッ」）
function whistle(len = .25, at = 0) {
  if (!soundOn()) return;
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
  o.type = 'sine'; o.frequency.value = 2950; lfo.frequency.value = 34; lg.gain.value = 130; lfo.connect(lg); lg.connect(o.frequency);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .015); g.gain.setValueAtTime(.16, t + len - .03); g.gain.linearRampToValueAtTime(0, t + len);
  o.connect(g); g.connect(master); o.start(t); lfo.start(t); o.stop(t + len + .02); lfo.stop(t + len + .02);
  noise(len, { vol: .05, at, freq: 3000, q: 3 });
}
const SND = {
  select: () => tone(1320, .05, { vol: .08 }),
  ok: () => { tone(988, .07, { vol: .1 }); tone(1319, .07, { vol: .1, at: .07 }); tone(1976, .14, { vol: .08, at: .14 }); },
  ng: () => tone(160, .3, { vol: .12 }),
  post: () => { tone(1320, .5, { type: 'triangle', vol: .2, to: 1250 }); tone(1980, .35, { type: 'sine', vol: .1 }); noise(.05, { vol: .25, freq: 3000 }); },   // ゴールポストに当たる：カーン
  tick: () => tone(1760, .03, { vol: .06 }),
  whistle: () => whistle(.22), whistleLong: () => { whistle(.18); whistle(.7, .26); },
  kick: () => { tone(150, .12, { type: 'sine', vol: .45, to: 55 }); noise(.06, { vol: .4, freq: 900, q: .6 }); },
  heart: () => { beat(0, 72, 1.3); noise(.07, { vol: .3, freq: 170, q: .7, type: 'lowpass' }); beat(.19, 60, 1); },   // 心臓の鼓動：ドクン、ドクン
  thud: () => { tone(90, .22, { type: 'sine', vol: .5, to: 40 }); noise(.18, { vol: .45, freq: 260, q: .7, type: 'lowpass' }); },   // タックル：ドスン
  catch: () => noise(.06, { vol: .3, freq: 700, q: 1 }),
  pass: () => noise(.18, { vol: .14, freq: 1800, to: 700, q: 1.2 }),
  push: () => { noise(.5, { vol: .25, freq: 140, q: .8, type: 'lowpass', attack: .05 }); tone(70, .4, { type: 'sawtooth', vol: .06 }); },   // スクラム：うなるような押し合い
  dash: () => noise(.3, { vol: .22, freq: 900, to: 3200, q: 1.4 }),
  // 警報（単独ダッシュ）：低い音から高い音へ「ウゥーーン」と上がる。上がりきったところで次の問題。level（何問目か）が進むほど高く・速く
  alarm: (level = 0) => {
    if (!soundOn()) return;
    const t = ac.currentTime, up = Math.pow(1.12, level), dur = .85;
    [['sawtooth', 1, .07], ['square', 1.5, .035]].forEach(([type, mul, vol]) => {
      const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
      o.type = type; o.frequency.setValueAtTime(150 * up * mul, t); o.frequency.exponentialRampToValueAtTime(820 * up * mul, t + dur);
      f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(4200, t + dur);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .08); g.gain.setValueAtTime(vol, t + dur - .06); g.gain.linearRampToValueAtTime(0, t + dur + .05);
      o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + dur + .1);
    });
  },
  // 答えている間の警告音（ピッ・ピッ…）。高さは level で上がる
  beep: (level = 0) => { tone(880 * Math.pow(1.12, level), .07, { vol: .05 }); tone(660 * Math.pow(1.12, level), .07, { vol: .04, at: .1 }); },
  whoosh: () => noise(.9, { vol: .18, freq: 400, to: 1600, q: 2, attack: .3 }),   // スローモーションに入る「ゴォー」
  cheer: (vol = .16, dur = 1.6) => noise(dur, { vol, freq: 1100, q: .4, attack: .25 }),
  roar: () => { noise(2.6, { vol: .3, freq: 900, q: .35, attack: .15 }); noise(2.2, { vol: .18, freq: 2200, q: .5, attack: .3 }); },
  tryFan: () => { notes([523, 659, 784, 1047, 0, 784, 1047, 1319], .1, { vol: .12 }); notes([262, 330, 392, 523, 0, 392, 523, 659], .1, { vol: .07, type: 'triangle' }); },
  goalFan: () => notes([784, 988, 1175, 1568], .09, { vol: .11 }),
  applause: () => playFile('applause'),   // 観客の拍手（あなたのタックル・キック・スクラムが成功したとき）
  turnover: () => notes([523, 415, 330], .1, { vol: .1, type: 'triangle' }),
  lose: () => notes([392, 370, 349, 330, 0, 262], .2, { vol: .1, type: 'triangle' }),
  win: () => { notes([523, 523, 523, 659, 0, 587, 659, 0, 784, 784, 1047], .12, { vol: .12 }); notes([262, 0, 262, 330, 0, 294, 330, 0, 392, 392, 523], .12, { vol: .07, type: 'triangle' }); },
  fire: () => noise(.5, { vol: .18, freq: 400, to: 120, q: .7 }),
};
/* 応援（太鼓と手拍子）：問題に答えている間、攻めているチームの応援が聞こえる（かるたベースボールと同じ作り） */
const CHEER = [
  { step: .2, len: 8, hits: [0, 2, 4, 5, 6], f: 100 },
  { step: .18, len: 16, hits: [0, 1, 2, 4, 5, 6, 8, 9, 10, 11, 12], f: 128 },
];
function cheerDrum(out, t, f) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(f * 1.7, t); o.frequency.exponentialRampToValueAtTime(f, t + .07);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.55, t + .006); g.gain.exponentialRampToValueAtTime(.001, t + .42);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + .45);
  const s = ac.createBufferSource(), lp = ac.createBiquadFilter(), g2 = ac.createGain();
  s.buffer = noiseBuf; lp.type = 'lowpass'; lp.frequency.value = 700;
  g2.gain.setValueAtTime(.4, t); g2.gain.exponentialRampToValueAtTime(.001, t + .07);
  s.connect(lp); lp.connect(g2); g2.connect(out); s.start(t, Math.random() * 1.5); s.stop(t + .08);
}
function cheerClap(out, t) {
  for (let i = 0; i < 5; i++) {
    const at = t + Math.random() * .03, s = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; bp.type = 'bandpass'; bp.frequency.value = 1100 + Math.random() * 900; bp.Q.value = 1.1;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(.16, at + .002); g.gain.exponentialRampToValueAtTime(.001, at + .07 + Math.random() * .03);
    s.connect(bp); bp.connect(g); g.connect(out); s.start(at, Math.random() * 1.5); s.stop(at + .11);
  }
}
let cheer = null;
function cheerStart(team) {
  cheerStop(0);
  if (!soundOn()) return;
  const pat = CHEER[team] || CHEER[0], out = ac.createGain(), t0 = ac.currentTime;
  out.gain.setValueAtTime(0, t0); out.gain.linearRampToValueAtTime(.5, t0 + .3); out.connect(yomi.bed());
  const bed = ac.createBufferSource(), lp = ac.createBiquadFilter(), bg = ac.createGain();
  bed.buffer = noiseBuf; bed.loop = true; lp.type = 'lowpass'; lp.frequency.value = 650; bg.gain.value = .07;
  bed.connect(lp); lp.connect(bg); bg.connect(out); bed.start(t0);
  const c = { out, bed, n: 0, next: t0 + .15, timer: 0 };
  const plan = () => {
    if (c.next < ac.currentTime) c.next = ac.currentTime + .05;
    while (c.next < ac.currentTime + .3) {
      if (pat.hits.includes(c.n % pat.len)) { cheerDrum(out, c.next, pat.f); cheerClap(out, c.next); }
      c.next += pat.step; c.n++;
    }
  };
  plan(); c.timer = setInterval(plan, 80); cheer = c;
}
function cheerStop(fade = .35) {
  if (!cheer) return;
  const c = cheer; cheer = null; clearInterval(c.timer);
  const e = ac.currentTime;
  c.out.gain.cancelScheduledValues(e); c.out.gain.setValueAtTime(c.out.gain.value, e); c.out.gain.linearRampToValueAtTime(0, e + fade + .01);
  try { c.bed.stop(e + fade + .05); } catch (x) { /* もう止まっている */ }
  setTimeout(() => c.out.disconnect(), (fade + .6) * 1000);
}

/* ── 3D ── */
// 後半はエンド（攻める向き）を入れかえる：選手の座標はそのままにして、スタジアム（看板・スコアボード・スタンドなど）を半回転させる。
// ゴールポストのパッドの色（どちらのチームのゴールか）はつけかえる
const stadium = [], padMats = [];
let endsSwapped = false;
function swapEnds(on) {
  if (on === endsSwapped) return; endsSwapped = on;
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  stadium.forEach(o => { o.position.applyQuaternion(q); o.quaternion.premultiply(q); });
  if (padMats.length === 2) { padMats[0].color.setHex(TEAM_COL[on ? 0 : 1]); padMats[1].color.setHex(TEAM_COL[on ? 1 : 0]); }
}
const windFlags = [], windFlagMat = new THREE.MeshBasicMaterial({ color: 0xffd23a, side: THREE.DoubleSide });
const HALF_W = 35, TRY_Z = 50, DEAD_Z = 60, POST_HALF = 2.8, BAR_Y = 3, POST_H = 13;
const zOf = pos => TRY_Z - pos;                  // ボールの位置（0〜100）→ z
const TEAM_COL = [0x2f9e5a, 0xf08a1c];           // 0＝パンダチーム（あなた。竹の緑）・1＝ライオンチーム（オレンジ）。かるたベースボールと同じ
const TEAM_CSS = ['#2f9e5a', '#f08a1c'];
const SPECIES = ['panda', 'lion'];
const N_PLAYERS = 7;                              // 1チーム7人（見やすさのため）
const NUMS = [[9, 10, 12, 13, 11, 14, 15], [9, 10, 12, 13, 11, 14, 15]];   // 背番号（0番目がボールを持つ人）
let renderer = null, scene = null, camera = null, ball = null, ballShadow = null, trail = [], board3D = null, boardCtx = null;
const mats = {};
const teams = [[], []];   // teams[0]＝パンダの選手、teams[1]＝ライオンの選手。{ f, act }

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 地面：上から見たラグビー場（芝の刈り目・インゴール・ライン・チーム名）
const GROUND = { W: 96, L: 150 };
function fieldTexture() {
  const k = 14, W = GROUND.W, L = GROUND.L;
  return canvasTex(W * k, L * k, g => {
    g.setTransform(k, 0, 0, k, W / 2 * k, L / 2 * k);
    g.fillStyle = '#2d6e2a'; g.fillRect(-W / 2, -L / 2, W, L);
    for (let z = -TRY_Z; z < TRY_Z; z += 5) { g.fillStyle = Math.round((z + TRY_Z) / 5) % 2 ? '#357d31' : '#2c6b29'; g.fillRect(-HALF_W, z, HALF_W * 2, 5); }   // 5m ごとの刈り目
    [-1, 1].forEach(s => { g.fillStyle = s < 0 ? '#2f7d3a' : '#80571f'; g.globalAlpha = .35; g.fillRect(-HALF_W, s < 0 ? -DEAD_Z : TRY_Z, HALF_W * 2, DEAD_Z - TRY_Z); g.globalAlpha = 1; });   // インゴール（チームの色をうっすら）
    g.strokeStyle = '#f4f1e8'; g.lineWidth = .14;
    g.strokeRect(-HALF_W, -DEAD_Z, HALF_W * 2, DEAD_Z * 2);   // タッチライン・デッドボールライン
    const line = (x0, z0, x1, z1, w = .14) => { g.lineWidth = w; g.beginPath(); g.moveTo(x0, z0); g.lineTo(x1, z1); g.stroke(); };
    [-TRY_Z, TRY_Z, 0, -28, 28].forEach(z => line(-HALF_W, z, HALF_W, z, z === 0 || Math.abs(z) === TRY_Z ? .2 : .14));   // トライライン・ハーフウェイ・22m
    g.setLineDash([1.6, 1.2]);
    [-40, 40, -10, 10].forEach(z => line(-HALF_W, z, HALF_W, z));                      // 10m・5m の点線
    [-30, 30, -20, 20].forEach(x => line(x, -45, x, 45));
    g.setLineDash([]);
    // インゴールのチーム名（あなたが攻めるほうに相手の名前）
    g.save(); g.fillStyle = 'rgba(255,255,255,.55)'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 6px "Arial Black", Arial, sans-serif';
    g.fillText('LIONS', 0, -55); g.translate(0, 55); g.rotate(Math.PI); g.fillText('PANDA', 0, 0); g.restore();
  });
}
function crowdTexture() {
  return canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = '#2b3350'; g.fillRect(0, 0, w, h);
    const cols = ['#f4d35e', '#ee964b', '#f95738', '#fdfdfd', '#5fa8d3', '#c9e4ca', '#e9a6c9', '#8fd16a', '#d8342b', '#2a62c9', '#2f9e5a', '#f08a1c'];
    for (let y = 6; y < h; y += 10) {
      g.fillStyle = '#222a44'; g.fillRect(0, y + 6, w, 2);
      for (let x = 2 + (y % 20 ? 3 : 0); x < w; x += 6) {
        if (Math.random() < .08) continue;
        g.fillStyle = cols[Math.floor(Math.random() * cols.length)]; g.fillRect(x, y + 2, 4, 4);
        g.fillStyle = '#e6b48a'; g.fillRect(x + 1, y - 1, 2, 3);
      }
    }
  });
}
// ラグビーボール：白地に、チームの色の帯と縫い目
function ballTexture() {   // 縦（v）が先から先。両はし近くに水色とピンクの線、縦の縫い目
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#fbfaf5'; g.fillRect(0, 0, w, h);
    [[.13, '#6fb7e8'], [.2, '#e95c8f'], [.8, '#e95c8f'], [.87, '#6fb7e8']].forEach(([v, c]) => { g.fillStyle = c; g.fillRect(0, h * v - h * .028, w, h * .056); });
    g.strokeStyle = 'rgba(120,120,130,.45)'; g.lineWidth = 3; [0, .5].forEach(u => { g.beginPath(); g.moveTo(u * w + 1, h * .3); g.lineTo(u * w + 1, h * .7); g.stroke(); });
  });
}
// スタンドの面（4つの角の点で作る四角）
function quad(p, uRep, vRep, mat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, uRep, 0, uRep, vRep, 0, vRep], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}
function drawBoard3D() {   // 電光掲示板（チームと点・時間）
  if (!boardCtx) return;
  const g = boardCtx, w = 1024, h = 384;
  g.fillStyle = '#0d1a2c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f4d35e'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
  g.fillStyle = '#f4d35e'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let fs = 60; do { g.font = `900 ${fs}px "Noto Sans JP", sans-serif`; } while (g.measureText(T.board).width > w - 60 && (fs -= 2) > 40);
  g.fillText(T.board, w / 2, 58, w - 60);
  const m = game.m;
  [0, 1].forEach(t => {
    const x = t ? w * .75 : w * .25;
    g.fillStyle = TEAM_CSS[t]; g.font = '900 54px "Noto Sans JP", sans-serif'; g.fillText(T.team[t], x, 150);
    g.fillStyle = '#fff'; g.font = '900 120px "Arial Black", Arial, sans-serif'; g.fillText(String(m ? m.score[t] : 0), x, 262);
  });
  g.fillStyle = '#f4d35e'; g.font = '900 64px "Arial Black", Arial, sans-serif'; g.fillText('−', w / 2, 262);
  if (m) { g.fillStyle = '#9fe8ff'; g.font = '700 40px "Noto Sans JP", sans-serif'; g.fillText(`${T.half(m.half)}  ${Math.min(80, Math.floor(m.clock))}′`, w / 2, 350); }
  if (board3D) board3D.material.map.needsUpdate = true;
}

/* 選手（2頭身のマスコット。パンダチームはパンダ、ライオンチームはライオン）。参考：ソフビ人形のような、つやのある丸い形。
   頭が大きく、目は茶色のひとみに白い光。まゆはきりっと。ライオンはまるい玉が並んだふさふさのたてがみ（うしろは大きなドーム）と、先がまるい長いしっぽ。
   ジャージはチームの色で、胸に白い帯と背番号、背中は白い帯にチーム名（PANDA／LIONS）と大きな背番号、そでに白い線。白い短パン、しまのソックス、黒いスパイク。
   前は +z。腕と脚は付け根で回せる（pose* で動かす）。顔とたてがみは材質ごとに1つの形にまとめて（mergeGeometries）、描く数を減らす */
const HIP = .34, THIGH = .17, ARM = .36, HEAD_R = .37;
const GEO = {};
function geos() {
  if (GEO.thigh) return GEO;
  const R = HEAD_R;
  const tail = new THREE.CatmullRomCurve3([[0, 0, 0], [.04, -.06, -.1], [.12, -.04, -.22], [.2, .06, -.27], [.24, .16, -.26]].map(p => new THREE.Vector3(...p)));
  Object.assign(GEO, {
    thigh: new THREE.CapsuleGeometry(.1, .06, 8, 16), shin: new THREE.CapsuleGeometry(.08, .05, 8, 16), cuff: new THREE.CapsuleGeometry(.09, .02, 8, 16), joint: new THREE.SphereGeometry(.09, 16, 12),
    pelvis: new THREE.SphereGeometry(.2, 28, 16), round: new THREE.SphereGeometry(1, 24, 16), arm: new THREE.CapsuleGeometry(.075, .22, 6, 14), body: new THREE.CapsuleGeometry(.218, .06, 8, 32),
    sleeve: new THREE.CapsuleGeometry(.095, .05, 8, 16), sleeveRing: new THREE.TorusGeometry(.088, .016, 8, 24), collar: new THREE.TorusGeometry(.12, .028, 10, 28),
    band: new THREE.CylinderGeometry(.216, .228, .11, 40, 1, true),
    head: new THREE.SphereGeometry(R, 40, 28),
    tail: new THREE.TubeGeometry(tail, 24, .026, 10), tailTip: new THREE.SphereGeometry(.065, 16, 12), pandaTail: new THREE.SphereGeometry(.07, 16, 12),
    chest: new THREE.CylinderGeometry(.222, .234, .11, 32, 1, true, -.8, 1.6), back: new THREE.CylinderGeometry(.2, .244, .26, 32, 1, true, Math.PI - .85, 1.7),
    hand: new THREE.SphereGeometry(.078, 16, 12), shorts: new THREE.CylinderGeometry(.218, .205, .11, 32),
  });
  return GEO;
}
// ユニフォームの色：パンダは赤と白、ライオンは青と白のボーダー（画面の文字やバーのチームの色 TEAM_COL とは別）
const KIT = ['#d42a3c', '#2a5cc8'], KIT_TEXT = ['#b81f30', '#1f4aa6'];
// ボーダーシャツ：チームの色と白の横じま（カプセルの縦の向き＝テクスチャの v）
function hoopTexture(col, bands = 10) {
  const t = canvasTex(16, 512, (g, w, h) => { for (let i = 0; i < bands; i++) { g.fillStyle = i % 2 ? '#f7f6f1' : col; g.fillRect(0, Math.round(i * h / bands), w, Math.ceil(h / bands)); } });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
// ソックス：チームの色に白い線2本
function sockTexture(col) {
  const t = canvasTex(64, 256, (g, w, h) => { g.fillStyle = col; g.fillRect(0, 0, w, h); g.fillStyle = '#f7f5ef'; g.fillRect(0, 40, w, 22); g.fillRect(0, 86, w, 22); });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// 胸：白い帯の上の背番号（こい色の数字に白いふち）
function chestTexture(num) {
  return canvasTex(384, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.font = '900 96px "Arial Black", Arial, sans-serif'; g.lineWidth = 14; g.strokeStyle = '#ffffff'; g.strokeText(String(num), w / 2, h / 2 + 6);
    g.fillStyle = '#3a3d4a'; g.fillText(String(num), w / 2, h / 2 + 6);
  });
}
// 背中：上に白い帯とチーム名（チームの色の文字）、その下に大きな背番号（白い数字にこい色のふち）
function backTexture(kind, num, col) {
  const word = kind === 'panda' ? 'PANDA' : 'LIONS';
  return canvasTex(512, 384, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.fillStyle = '#f7f6f1'; g.fillRect(0, 0, w, 120);
    g.font = '900 78px "Arial Black", Arial, sans-serif'; g.fillStyle = KIT_TEXT[kind === 'panda' ? 0 : 1]; g.fillText(word, w / 2, 64, w * .86);
    g.font = '900 190px "Arial Black", Arial, sans-serif'; g.lineWidth = 26; g.strokeStyle = '#2f3140'; g.strokeText(String(num), w / 2, 262);
    g.fillStyle = '#ffffff'; g.fillText(String(num), w / 2, 262);
  });
}
// いくつもの部品（group の中のメッシュ）を、材質ごとに1つの形にまとめる
const _inv = new THREE.Matrix4(), _mm = new THREE.Matrix4();
function bake(group, { shadow = true } = {}) {
  group.updateMatrixWorld(true); _inv.copy(group.matrixWorld).invert();
  const by = new Map();
  group.traverse(o => { if (o.isMesh) { _mm.multiplyMatrices(_inv, o.matrixWorld); const g = o.geometry.index ? o.geometry.clone() : o.geometry.clone(); g.applyMatrix4(_mm); if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(g); } });
  [...group.children].forEach(c => group.remove(c));
  by.forEach((list, mat) => { const m = new THREE.Mesh(mergeGeometries(list, false), mat); m.castShadow = shadow && !mat.isMeshBasicMaterial; group.add(m); list.forEach(g => g.dispose()); });
}
// 顔の部品を、頭の表面の向き（dir）に、外向きにつける
const _Z = new THREE.Vector3(0, 0, 1);
function onFace(parent, dir, depth) { const n = new THREE.Vector3(...dir).normalize(), g = new THREE.Group(); g.position.copy(n).multiplyScalar(depth); g.quaternion.setFromUnitVectors(_Z, n); parent.add(g); return g; }
function part(parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m); return m; }
// 目：白目・茶色のひとみ・黒いひとみ・白い光（2つ）。s は大きさ
function eye(parent, dir, depth, s, whiteRatio = 1) {
  const g = onFace(parent, dir, depth), U = GEO.round;
  part(g, U, mats.eyeWhite, 0, 0, 0, s * whiteRatio, s * 1.12 * whiteRatio, s * .42);
  part(g, U, mats.iris, 0, -s * .04, s * .16, s * .78, s * .9, s * .34);
  part(g, U, mats.pupil, 0, -s * .06, s * .3, s * .42, s * .5, s * .22);
  part(g, U, mats.shine, s * .26, s * .3, s * .44, s * .26, s * .28, s * .08);
  part(g, U, mats.shine, -s * .22, -s * .3, s * .42, s * .13, s * .13, s * .05);
  return g;
}
// まゆ（きりっと：内側が下がる）
function brow(parent, sgn, dir, depth, mat, len = .075) {
  const g = onFace(parent, dir, depth), b = part(g, GEO.round, mat, 0, 0, 0, len, .016, .02);
  b.rotation.z = sgn * .38; b.userData.sgn = sgn; return g;
}
// 口（にっこり）
function smile(parent, dir, depth, w = .045) {
  const g = onFace(parent, dir, depth), m = new THREE.Mesh(new THREE.TorusGeometry(w, .007, 6, 16, Math.PI * .8), mats.mouth);
  m.rotation.z = Math.PI + Math.PI * .1; g.add(m); return g;
}
// 閉じた目（まばたき）：下にふくらむ細い弧。s は目の大きさ（eye と同じ）。ふだんは見えない（blinkStep で出す）
function lid(parent, dir, depth, s, mat) {
  const g = onFace(parent, dir, depth + s * .3), m = new THREE.Mesh(new THREE.TorusGeometry(s * 1.05, .009, 6, 14, Math.PI * .62), mat);
  m.rotation.z = Math.PI * 1.19; m.position.y = s * .75; g.add(m); return g;
}
function figure(team, num) {
  const sp = SPECIES[team], P = sp === 'panda';
  const G = geos(), R = HEAD_R, add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const root = new THREE.Group(), hip = new THREE.Group(); hip.position.y = HIP; root.add(hip);
  const jersey = mats.jersey[team], pants = mats.pants[team], sock = mats.sock[team], skin = P ? mats.pandaB : mats.lion;
  const leg = x => {
    const thigh = new THREE.Group(); thigh.position.set(x, 0, 0); hip.add(thigh); add(thigh, G.thigh, pants, 0, -.07);
    const knee = new THREE.Group(); knee.position.y = -THIGH; thigh.add(knee);
    add(knee, G.joint, skin);
    add(knee, G.cuff, sock, 0, -.04); add(knee, G.shin, sock, 0, -.085);
    add(knee, G.round, mats.boot, 0, -(HIP - THIGH) + .045, .045).scale.set(.085, .055, .14);   // スパイク
    add(knee, G.round, mats.sole, 0, -(HIP - THIGH) + .012, .045).scale.set(.08, .018, .135);   // 白い底
    return [thigh, knee];
  };
  const [legL, kneeL] = leg(-.11), [legR, kneeR] = leg(.11);
  const torso = new THREE.Group(); hip.add(torso);
  add(torso, G.body, jersey, 0, .22);
  add(hip, G.pelvis, pants, 0, -.01).scale.set(1, .56, .86);
  add(torso, G.shorts, pants, 0, .07);
  add(torso, G.collar, mats.shorts, 0, .44).rotation.x = Math.PI / 2;
  const cl = add(torso, G.chest, mats.chest[team][num] || mats.chest[team][9], 0, .27), bk = add(torso, G.back, mats.back[team][num] || mats.back[team][9], 0, .27);
  cl.castShadow = bk.castShadow = false;
  if (P) add(hip, G.pandaTail, mats.pandaW, 0, .03, -.2);
  else { const tl = new THREE.Group(); tl.position.set(0, .04, -.19); hip.add(tl); add(tl, G.tail, mats.lion); add(tl, G.tailTip, mats.mane[0], .24, .17, -.26); }
  const head = new THREE.Group(); head.position.y = .46 + R * .8; torso.add(head);
  const face = new THREE.Group(); head.add(face);
  // まゆは顔とは別のグループに置く（顔は bake で1つにまとめるので、まゆだけ動かせるように）。ふだんはきりっと、肩を落とすときは八の字
  const brows = [], bw = new THREE.Group(); head.add(bw);
  // 目も顔とは別にまとめる（まばたきのとき、目を消して閉じた目 lids を出す）
  const eyes = new THREE.Group(), lids = new THREE.Group(); lids.visible = false; head.add(eyes, lids);
  const U = G.round;
  if (P) {   // パンダ：白い大きな顔・黒い丸い耳・目のまわりの黒いもよう（下が外へ流れるしずく形）・茶色の大きな目・黒いまゆ・黒い鼻・にっこり口・ほっぺ
    part(face, G.head, mats.pandaW, 0, 0, 0, 1.06, .97, 1);
    [-1, 1].forEach(s => {
      part(face, U, mats.pandaB, s * R * .78, R * .76, -.03, .13, .13, .085);
      const pg = onFace(face, [s * .4, -.02, 1], R * .93); const pt = part(pg, U, mats.pandaB, 0, 0, 0, .088, .12, .03); pt.rotation.z = s * .55;
      eye(eyes, [s * .4, -.0, 1], R * .985, .064, .95); lid(lids, [s * .4, -.0, 1], R * .985, .064 * .95, mats.eyeWhite);   // 閉じた目は黒いもようの上なので白   // 目は黒いもようより手前に出す（もようにうもれて真っ黒に見えないように）
      brows.push(brow(bw, s, [s * .36, .42, 1], R * .985, mats.pandaB, .06).children[0]);
      part(onFace(face, [s * .62, -.36, 1], R * .9), U, mats.cheek, 0, 0, 0, .055, .032, .02);
    });
    part(onFace(face, [0, -.3, 1], R * .9), U, mats.pandaW, 0, 0, 0, .11, .075, .06);
    part(onFace(face, [0, -.2, 1], R * .99), U, mats.pandaB, 0, 0, 0, .05, .033, .03);
    smile(face, [0, -.34, 1], R * 1.0, .035);
  } else {   // ライオン：黄色い顔・まるい玉のたてがみ（顔のまわり2重）・うしろは大きなドーム・まるい耳・茶色の大きな目・まゆ・白い口もと・こげ茶の鼻・にっこり口・ほっぺ
    part(face, G.head, mats.lion, 0, 0, 0, 1.04, .98, 1);
    part(face, U, mats.mane[1], 0, .03, -.15, R * 1.18, R * 1.16, R * .95);                     // うしろの大きなドーム
    const ring = (n, rr, z, sz, mats2, off = 0) => { for (let k = 0; k < n; k++) { const a = (k + off) / n * Math.PI * 2, r = rr * (1 + (k % 3 === 0 ? .04 : 0)); part(face, U, mats2[k % mats2.length], Math.cos(a) * r * 1.05, Math.sin(a) * r, z, sz * (k % 2 ? .92 : 1.05)); } };
    ring(16, R * 1.02, -.02, .105, [mats.mane[0], mats.mane[2], mats.mane[1]]);
    ring(14, R * 1.2, -.12, .115, [mats.mane[1], mats.mane[0]], .5);
    [-1, 1].forEach(s => {
      const eg = onFace(face, [s * .66, .8, .25], R * 1.02); part(eg, U, mats.lion, 0, 0, 0, .075, .075, .05); part(eg, U, mats.earIn, 0, 0, .028, .045, .045, .025);
      eye(eyes, [s * .36, .06, 1], R * .955, .07, .88); lid(lids, [s * .36, .06, 1], R * .955, .07 * .88, mats.mouth);
      brows.push(brow(bw, s, [s * .36, .38, 1], R * .99, mats.browL, .065).children[0]);
      part(onFace(face, [s * .17, -.3, 1], R * .96), U, mats.muzzle, 0, 0, 0, .07, .055, .04);
      part(onFace(face, [s * .6, -.3, 1], R * .9), U, mats.cheek, 0, 0, 0, .05, .03, .02);
    });
    part(onFace(face, [0, -.42, 1], R * .93), U, mats.muzzle, 0, 0, 0, .055, .04, .035);
    part(onFace(face, [0, -.18, 1], R * 1.0), U, mats.noseL, 0, 0, 0, .048, .032, .03);
    smile(face, [0, -.33, 1], R * 1.04, .032);
  }
  bake(face); bake(eyes, { shadow: false });
  // 腕：半そでのジャージ（白い線）、その先はパンダは黒い腕、ライオンは黄色い腕。手はにぎりこぶし
  const limb = (x) => {
    const p = new THREE.Group(); p.position.set(x, .34, 0); torso.add(p);
    add(p, G.arm, skin, 0, -ARM / 2); add(p, G.joint, jersey); add(p, G.sleeve, jersey, 0, -.06);
    add(p, G.sleeveRing, mats.shorts, 0, -.13).rotation.x = Math.PI / 2;
    add(p, G.hand, skin, 0, -ARM);
    return p;
  };
  const armL = limb(-.235), armR = limb(.235);
  scene.add(root);
  return { root, hip, torso, head, legL, legR, kneeL, kneeR, armL, armR, brows, eyes, lids, blinkAt: 800 + Math.random() * 4000, blinkEnd: 0, t: Math.random() * 10, team };
}

/* ── ポーズ（かるたベースボールの poseReset・poseReady・poseRun と同じ書き方。前は +z、ひざの曲げは +x＝すねが後ろへ） ── */
function poseReset(f) {
  f.hip.position.y = HIP; f.hip.rotation.set(0, 0, 0); f.torso.rotation.set(0, 0, 0);
  [f.legL, f.legR, f.armL, f.armR].forEach(l => { l.rotation.order = 'XYZ'; l.rotation.set(0, 0, 0); l.scale.set(1, 1, 1); });
  f.kneeL.rotation.set(0, 0, 0); f.kneeR.rotation.set(0, 0, 0); f.root.position.y = 0;
  f.head.rotation.set(0, 0, 0); f.armL.position.y = f.armR.position.y = .34;   // 肩を落とすポーズで下げた肩も戻す
  browSad(f, 0);
}
function poseReady(f, now) {   // 守り・待つ：少し腰を落として構える
  poseReset(f); const b = Math.sin(now / 420 + f.t) * .02;
  f.hip.position.y = HIP - .04 + b; f.torso.rotation.x = .3; f.legL.rotation.set(-.4, 0, -.14); f.legR.rotation.set(-.4, 0, .14); f.kneeL.rotation.x = f.kneeR.rotation.x = .75;
  f.armL.rotation.set(-.7, 0, -.35); f.armR.rotation.set(-.7, 0, .35);
}
function poseRun(f, ph, carry = false) {
  poseReset(f); const s = Math.sin(ph);
  f.root.position.y = Math.abs(Math.cos(ph)) * .05;
  f.hip.position.y = HIP - .02; f.torso.rotation.x = .32;
  f.legL.rotation.x = s * .95 - .15; f.legR.rotation.x = -s * .95 - .15; f.kneeL.rotation.x = .25 + 1.2 * Math.max(0, s); f.kneeR.rotation.x = .25 + 1.2 * Math.max(0, -s);
  f.torso.rotation.y = -s * .14; f.head.rotation.y = s * .1;   // 上体は脚と反対にひねる
  if (carry) { f.armL.rotation.set(...CARRY.arm); f.armR.rotation.set(s * .95 - .2, 0, .16); }   // 右うででボールをわきにかかえ、左うでを振る
  else { f.armL.rotation.x = -s * 1.1; f.armR.rotation.x = s * 1.1; }
}
// スローモーションの走り：腰を落とさず、上体は少し前へ。脚は大きく前後に振り、ひざは軽く曲げるだけ（深く曲げると、ゆっくりではひざをついて転んだように見える）。
// 脚が入れかわるところで少し浮く。ボールは両手でかかえる
function poseSprint(f, ph) {
  poseReset(f); const s = Math.sin(ph), c = Math.cos(ph);
  f.root.position.y = .02 + Math.abs(c) * .07;
  f.torso.rotation.x = .2; f.torso.rotation.y = s * .1;
  f.legL.rotation.x = s * .8 - .05; f.legR.rotation.x = -s * .8 - .05;
  f.kneeL.rotation.x = .15 + .55 * Math.max(0, s); f.kneeR.rotation.x = .15 + .55 * Math.max(0, -s);
  f.head.rotation.y = s * .08;
  f.armL.rotation.set(...CARRY.arm); f.armR.rotation.set(s * .9 - .2, 0, .16);   // 右うででボールをかかえ、左うでを振る
}
// スクラム：腰を落として前かがみ（背中が水平）、腕を横の仲間にかけ、脚で後ろから押す。push は押し合いの揺れ
function poseScrum(f, now, push = 0, maul = false) {   // maul … モール：立ったまま前かがみで組んで押す
  poseReset(f); const w = Math.sin(now / 130 + f.t) * .05;
  f.hip.position.y = HIP - (maul ? .03 : .07); f.torso.rotation.x = maul ? .6 : 1.3;
  f.legL.rotation.set(.55 + w + push * .25, 0, -.18); f.legR.rotation.set(.35 - w + push * .25, 0, .18);
  f.kneeL.rotation.x = .9 - w; f.kneeR.rotation.x = 1.1 + w;
  if (maul) { f.armL.rotation.set(-1.5, 0, -.55); f.armR.rotation.set(-1.5, 0, .55); f.legL.rotation.x *= .6; f.legR.rotation.x *= .6; f.kneeL.rotation.x *= .5; f.kneeR.rotation.x *= .5; }
  else { f.armL.rotation.set(-1.3, 0, -1.15); f.armR.rotation.set(-1.3, 0, 1.15); }
}
// スティール（ジャッカル）：タックルのあと、立ったまま倒れた選手の上のボールに手をのばす
function poseSteal(f, now) {
  poseReset(f); const w = Math.sin(now / 90 + f.t) * .06;
  f.hip.position.y = HIP - .08; f.torso.rotation.x = 1.05 + w;
  f.legL.rotation.set(-.55, 0, -.2); f.legR.rotation.set(-.35, 0, .2); f.kneeL.rotation.x = .75; f.kneeR.rotation.x = .6;
  f.armL.rotation.set(-1.05 - w, 0, .25); f.armR.rotation.set(-1.05 + w, 0, -.25);
}
// 飛びこむ（タックル）・倒される・寝ている・喜ぶ・キック。root の向きは lookAt のあとで回す
function poseDive(f, p) {
  poseReset(f); f.root.rotateX(Math.min(1, p) * 1.35); f.root.position.y = Math.sin(Math.min(1, p) * Math.PI) * .28;
  f.armL.rotation.set(-2.7, 0, .25); f.armR.rotation.set(-2.7, 0, -.25); f.legL.rotation.x = .5; f.legR.rotation.x = .3; f.kneeL.rotation.x = f.kneeR.rotation.x = .4;
}
function poseFall(f, p) {
  poseReset(f); f.root.rotateX(-Math.min(1, p) * 1.3); f.root.rotateZ(Math.min(1, p) * .25);
  f.armL.rotation.set(-1.8, 0, -.6); f.armR.rotation.set(-1.8, 0, .6); f.legL.rotation.x = -.8; f.legR.rotation.x = -.4; f.kneeL.rotation.x = .6;
}
// 前へ倒れこむ（トライ・後ろからのタックル）：はじめは胸の前で両手でボールを抱えて飛びこみ、着地の直前に両腕を前へ伸ばしてボールを置く
const groundReach = p => { const x = Math.max(0, Math.min(1, (p - .45) / .3)); return x * x * (3 - 2 * x); };   // 腕を伸ばす割合（p .45〜.75）
function poseGround(f, p) {
  poseDive(f, p);
  const q = Math.min(1, p * 1.6), r = groundReach(p);
  f.armL.rotation.set(lerp(-1, -1.75, r), 0, lerp(.75, .1, r)); f.armR.rotation.set(lerp(-1, -1.75, r), 0, lerp(-.75, -.1, r));   // 抱える（ひじから先を内へ）→ 前の地面へ伸ばす
  f.armL.scale.y = f.armR.scale.y = 1 + .3 * r;                                                // 腕を少し長く見せる
  f.torso.rotation.x = -.15 * q - .35 * r; f.head.rotation.x = -.4 * q;                        // 胸を少し起こして、大きな頭の下（あごの下）の芝にボールを置く
  f.legL.rotation.x = .35; f.legR.rotation.x = .2; f.kneeL.rotation.x = f.kneeR.rotation.x = .15;
}
function poseCheer(f, now) {
  poseReset(f); const j = Math.abs(Math.sin(now / 180 + f.t));
  f.root.position.y = j * .38; f.kneeL.rotation.x = f.kneeR.rotation.x = (1 - j) * .8; f.legL.rotation.x = f.legR.rotation.x = -(1 - j) * .4;
  f.armL.rotation.set(-2.95, 0, -.35 - j * .2); f.armR.rotation.set(-2.95, 0, .35 + j * .2);
}
function poseDown(f, now) {   // がっかり：うなだれる
  poseReset(f); f.torso.rotation.x = .55; f.head.rotation.x = .3; f.armL.rotation.set(0, 0, -.1); f.armR.rotation.set(0, 0, .1);
}
// 肩を落とす（相手のゴールが決まったとき）：ゆっくりうなだれて、ため息のように上下する。v で少しずつ変える
// 0 … 肩を落としてうつむく　1 … ひざに手をついて前かがみ　2 … 肩を落として横を向く
// まゆ：q＝0 きりっと（内側が下がる）→ 1 八の字（内側が上がる、こまり顔）
function browSad(f, q) { if (f.brows) f.brows.forEach(b => { const g = b.userData.sgn; b.rotation.z = g * (.38 - .72 * q); b.position.y = .012 * q; }); }
function poseSlump(f, now, t, v) {
  poseReset(f);
  const q = easeIO(Math.max(0, t)), br = Math.sin(now / 560 + f.t) * .035 * q;
  browSad(f, q);
  if (v === 1) {
    f.hip.position.y = HIP - .1 * q; f.torso.rotation.x = .95 * q + br; f.head.rotation.x = -.3 * q;
    f.legL.rotation.set(-.35 * q, 0, -.1 * q); f.legR.rotation.set(-.35 * q, 0, .1 * q); f.kneeL.rotation.x = f.kneeR.rotation.x = .55 * q;
    f.armL.rotation.set(-.95 * q, 0, .12 * q); f.armR.rotation.set(-.95 * q, 0, -.12 * q);
    return;
  }
  f.hip.position.y = HIP - .04 * q; f.torso.rotation.x = .45 * q + br; f.head.rotation.x = (v === 0 ? .22 : .55) * q;   // 0 は顔（八の字のまゆ）が見えるよう、うつむきを浅く
  if (v === 2) f.head.rotation.y = .4 * q;
  f.armL.position.y = f.armR.position.y = .34 - .1 * q + br * .4;   // 肩が下がる
  f.armL.rotation.set(-.12 * q, 0, .1 * q); f.armR.rotation.set(-.12 * q, 0, -.1 * q);
}
function poseKick(f, p) {   // キック：右足（-x 側の legL）を後ろから前へ振り上げる
  poseReset(f);
  const back = p < .45, q = back ? p / .45 : (p - .45) / .55;
  f.torso.rotation.x = back ? .25 : .25 - q * .5;
  f.legL.rotation.x = back ? q * .9 : .9 - q * 2.6; f.kneeL.rotation.x = back ? q * 1.4 : 1.4 * (1 - q);
  f.legR.rotation.x = -.15; f.kneeR.rotation.x = .3;
  f.armL.rotation.set(-.4, 0, -1.1); f.armR.rotation.set(-.6, 0, 1.2);
}
function poseTee(f, now) {   // キックの前のルーティーン：足を少し開いて立ち、ゴールポストとボールを交互に見ながら、ゆっくり深呼吸する。腕は体の横で少し前に、こぶしは軽くにぎる
  poseReset(f);
  const br = Math.sin(now / 650), look = Math.sin(now / 1400);   // 息（肩が上下）・目線（ポスト↔ボール）
  f.hip.position.y = HIP - .02 + br * .01; f.torso.rotation.x = .1 - br * .03;
  f.head.rotation.x = .08 - look * .2;                              // 上を見る＝ゴールポスト、下を見る＝ボール
  f.legL.rotation.set(-.05, 0, -.12); f.legR.rotation.set(.05, 0, .12); f.kneeL.rotation.x = f.kneeR.rotation.x = .12;
  f.armL.rotation.set(-.3 - br * .04, 0, -.22); f.armR.rotation.set(-.3 - br * .04, 0, .22);
}

function initGL() {
  const canvas = $('kr-canvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0b1328, 220, 700);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
  camera = new THREE.PerspectiveCamera(40, 1, .1, 1200);
  // 夜空と星（かるたベースボールと同じ）
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, map: canvasTex(8, 256, (g, w, h) => {
    const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, '#02040c'); r.addColorStop(.38, '#081230'); r.addColorStop(.5, '#22325a'); r.addColorStop(1, '#22325a'); g.fillStyle = r; g.fillRect(0, 0, w, h);
  }) }));
  scene.add(sky);
  const sp = []; for (let i = 0; i < 700; i++) { const a = Math.random() * Math.PI * 2, e = .12 + Math.random() * 1.3, R = 850; sp.push(Math.cos(e) * Math.cos(a) * R, Math.sin(e) * R, Math.cos(e) * Math.sin(a) * R); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.6, sizeAttenuation: false, fog: false })));
  scene.add(new THREE.HemisphereLight(0x8ea4d8, 0x1d2a18, .32));
  const sun = new THREE.DirectionalLight(0xf4f7ff, 1.5); sun.position.set(-30, 70, 20); sun.target.position.set(0, 0, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005;
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 200 }); scene.add(sun, sun.target);
  st.sun = sun;
  const rim = new THREE.DirectionalLight(0xbcd2ff, .55); rim.position.set(40, 45, -60); scene.add(rim);   // うしろからのふちの光（選手の形がくっきり）
  const rim2 = new THREE.DirectionalLight(0xffe6c0, .3); rim2.position.set(-50, 35, 70); scene.add(rim2);

  // 材質：ソフビ人形のような、少しつやのある材質（毛は sheen でやわらかく、目・鼻・スパイクは clearcoat でつやつや）
  const fur = (color, sheenColor, roughness = .62, sheen = .35) => new THREE.MeshPhysicalMaterial({ color, roughness, sheen, sheenColor, sheenRoughness: .5, clearcoat: .15, clearcoatRoughness: .5 });
  const gloss = (color, roughness = .2) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 1, clearcoatRoughness: .08 });
  const cloth = color => new THREE.MeshPhysicalMaterial({ color, roughness: .7, sheen: .25, sheenColor: 0xffffff, sheenRoughness: .7 });
  mats.pandaW = fur(0xfbfbf8, 0xffffff, .6);
  mats.pandaB = fur(0x202027, 0x6a6a78, .5);
  mats.lion = fur(0xf7b23a, 0xffcf70, .55);
  mats.mane = [fur(0xd9692a, 0xff9a50, .42), fur(0xc2531d, 0xff8040, .42), fur(0xea8a35, 0xffb060, .42)];
  mats.earIn = fur(0xf9d68f, 0xffffff, .6);
  mats.muzzle = fur(0xfff1d8, 0xffffff, .6);
  mats.noseL = gloss(0x4a2a1a, .25);
  mats.eyeWhite = gloss(0xffffff, .15);
  mats.iris = gloss(0x7a4318, .15);
  mats.pupil = gloss(0x150b06, .1);
  mats.shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  mats.browL = fur(0x7a3410, 0xff9050, .5);
  mats.mouth = new THREE.MeshStandardMaterial({ color: 0x3a1c12, roughness: .6 });
  mats.cheek = new THREE.MeshStandardMaterial({ color: 0xff8f9e, roughness: .9, transparent: true, opacity: .55, depthWrite: false });
  mats.shorts = cloth(0xf7f6f1);
  mats.pants = [cloth(0x24242b), mats.shorts];   // ズボン：パンダは黒、ライオンは白
  mats.boot = gloss(0x18181e, .3);
  mats.sole = cloth(0xe9e9e9);
  mats.jersey = KIT.map(c => { const m = cloth(0xffffff); m.map = hoopTexture(c); return m; });   // ボーダーシャツ（そでも同じ）
  mats.sock = KIT.map(c => new THREE.MeshPhysicalMaterial({ map: sockTexture(c), roughness: .75, sheen: .2, sheenColor: 0xffffff }));
  mats.chest = [0, 1].map(() => { const o = {}; NUMS[0].forEach(n => { o[n] = new THREE.MeshStandardMaterial({ map: chestTexture(n), transparent: true, alphaTest: .3, roughness: .7, side: THREE.DoubleSide }); }); return o; });
  mats.back = SPECIES.map((sp2, t) => { const o = {}; NUMS[0].forEach(n => { o[n] = new THREE.MeshStandardMaterial({ map: backTexture(sp2, n, TEAM_CSS[t]), transparent: true, alphaTest: .3, roughness: .7, side: THREE.DoubleSide }); }); return o; });
  mats.white = new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: .55 });
  mats.dark = new THREE.MeshStandardMaterial({ color: 0x1d1d24, roughness: .6 });

  const aniso = renderer.capabilities.getMaxAnisotropy();
  // 地面（ラグビー場の絵）と、そのまわりの芝
  const ft = fieldTexture(); ft.anisotropy = aniso;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND.W, GROUND.L), new THREE.MeshStandardMaterial({ map: ft, roughness: .95 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const outer = new THREE.Mesh(new THREE.CircleGeometry(700, 48), new THREE.MeshStandardMaterial({ color: 0x2f6a2c, roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -.05; scene.add(outer);
  // ゴールポスト（H の形。下にチームの色のパッド）
  [-1, 1].forEach(s => {
    const z = s * TRY_Z, padMat = new THREE.MeshStandardMaterial({ color: s < 0 ? TEAM_COL[1] : TEAM_COL[0], roughness: .6 }); padMats.push(padMat);
    [-POST_HALF, POST_HALF].forEach(x => {
      const up = new THREE.Mesh(new THREE.CylinderGeometry(.09, .11, POST_H, 12), mats.white); up.position.set(x, POST_H / 2, z); up.castShadow = true; scene.add(up);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(.32, .32, 2, 16), padMat); pad.position.set(x, 1, z); pad.castShadow = true; scene.add(pad);
      const fg = new THREE.Group(), fl = new THREE.Mesh(new THREE.PlaneGeometry(1.1, .62), windFlagMat);   // ポストの上の旗：風の向きと強さがわかる
      fl.position.x = .55; fg.add(fl); fg.position.set(x, POST_H - .4, z); scene.add(fg); windFlags.push(fg);
    });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, POST_HALF * 2, 12), mats.white); bar.rotation.z = Math.PI / 2; bar.position.set(0, BAR_Y, z); bar.castShadow = true; scene.add(bar);
    [-HALF_W, HALF_W].forEach(x => [TRY_Z, DEAD_Z].forEach(zz => {   // コーナーフラッグ
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, 1.3, 6), mats.white); pole.position.set(x, .65, s * zz); scene.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(.4, .3), new THREE.MeshBasicMaterial({ color: 0xf4d35e, side: THREE.DoubleSide })); flag.position.set(x + .2 * Math.sign(-x), 1.15, s * zz); scene.add(flag);
    }));
  });
  // 広告の看板（フィールドのまわり）
  const adTex = canvasTex(1024, 64, (g, w, h) => {
    g.fillStyle = '#16203a'; g.fillRect(0, 0, w, h); g.textBaseline = 'middle'; g.font = '900 40px "Noto Sans JP", sans-serif';
    // 1枚に「時雨の百人一首」と「KARUTA RUGBY」を1つずつ。文字の幅を測って、つなぎ目もふくめて同じ間かくで並べる（重ならないように）
    const A = EN ? 'SHIGURE NO HYAKUNIN ISSHU' : '時雨の百人一首', B = 'KARUTA RUGBY', wa = g.measureText(A).width, wb = g.measureText(B).width, gap = (w - wa - wb) / 2;
    g.fillStyle = '#f4d35e'; g.fillText(A, gap / 2, h / 2); g.fillStyle = '#7fe0a0'; g.fillText(B, gap / 2 + wa + gap, h / 2);
  });
  adTex.wrapS = THREE.RepeatWrapping;
  const adMat = new THREE.MeshBasicMaterial({ map: adTex, side: THREE.DoubleSide });
  const ad = (w, x, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, .9), adMat.clone()); m.material.map = adTex.clone(); m.material.map.repeat.set(w / 15, 1); m.material.map.needsUpdate = true; m.position.set(x, .45, z); m.rotation.y = ry; scene.add(m); };
  ad(130, -HALF_W - 4, 0, Math.PI / 2); ad(130, HALF_W + 4, 0, -Math.PI / 2); ad(70, 0, -DEAD_Z - 4, 0); ad(70, 0, DEAD_Z + 4, Math.PI);
  // スタンド（四方。観客の絵）
  const ct = crowdTexture(); ct.wrapS = ct.wrapT = THREE.RepeatWrapping; ct.anisotropy = aniso;
  const standMat = new THREE.MeshStandardMaterial({ map: ct, roughness: .9, side: THREE.DoubleSide });
  const SX = HALF_W + 7, SZ = DEAD_Z + 7, SD = 32, SH = 24;
  [-1, 1].forEach(s => {
    scene.add(quad([[s * SX, 1.2, SZ + 6], [s * SX, 1.2, -SZ - 6], [s * (SX + SD), SH, -SZ - 6 - SD * .4], [s * (SX + SD), SH, SZ + 6 + SD * .4]], 4, 1.5, standMat));
    scene.add(quad([[-SX - 6, 1.2, s * SZ], [SX + 6, 1.2, s * SZ], [SX + 6 + SD * .4, SH, s * (SZ + SD)], [-SX - 6 - SD * .4, SH, s * (SZ + SD)]], 2.6, 1.5, standMat));
  });
  // 照明塔（四隅。光る照明と、ぼんやりした光の輪）
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x6a7080, metalness: .6, roughness: .4 }), lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  const halo = canvasTex(128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,240,1)'); r.addColorStop(.18, 'rgba(255,250,220,.75)'); r.addColorStop(.5, 'rgba(200,220,255,.18)'); r.addColorStop(1, 'rgba(200,220,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const x = sx * (SX + SD + 4), z = sz * (SZ + SD * .6), h = SH + 30;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.7, 1.1, h, 8), poleMat); pole.position.set(x, h / 2, z); scene.add(pole);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(14, 7, .8), lampMat); lamp.position.set(x, h + 2, z); lamp.lookAt(0, 10, 0); scene.add(lamp);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: .9 }));
    glow.scale.set(60, 60, 1); glow.position.set(x * .985, h + 2, z * .985); scene.add(glow);
    const spot = new THREE.SpotLight(0xf6f8ff, .5, 0, .55, .7, 0); spot.position.set(x, h + 2, z); spot.target.position.set(x * .1, 0, z * .1); scene.add(spot, spot.target);
  });
  // 電光掲示板（あなたが攻めるほう、相手のゴールの後ろのスタンドの上）
  const bc = document.createElement('canvas'); bc.width = 1024; bc.height = 384; boardCtx = bc.getContext('2d');
  const bt = new THREE.CanvasTexture(bc); bt.colorSpace = THREE.SRGBColorSpace; bt.anisotropy = aniso;
  board3D = new THREE.Mesh(new THREE.PlaneGeometry(40, 15), new THREE.MeshBasicMaterial({ map: bt, fog: false }));
  board3D.position.set(0, SH + 16, -SZ - SD - 4); scene.add(board3D);
  const bframe = new THREE.Mesh(new THREE.BoxGeometry(42, 17, 1), mats.dark); bframe.position.set(0, SH + 16, -SZ - SD - 4.6); scene.add(bframe);
  const bleg = new THREE.Mesh(new THREE.BoxGeometry(3, 16, 1), mats.dark); bleg.position.set(0, SH + 2, -SZ - SD - 4.6); scene.add(bleg);
  drawBoard3D();
  if (document.fonts) document.fonts.load('900 64px "Noto Sans JP"').then(drawBoard3D).catch(() => {});

  stadium.push(...scene.children);   // ここまでがスタジアム（後半はエンドを入れかえるため、まとめて回す）
  // 選手（7人ずつ）
  [0, 1].forEach(t => { for (let i = 0; i < N_PLAYERS; i++) teams[t].push({ f: figure(t, NUMS[t][i]), act: null, i }); });
  // ボール（見やすいよう本物より大きめ）・影・光の尾
  const bg = new THREE.SphereGeometry(.15, 36, 24); bg.rotateX(Math.PI / 2); bg.scale(1, 1, 1.62);   // 先が z の向き
  const btx = ballTexture(); btx.anisotropy = 8;
  ball = new THREE.Mesh(bg, new THREE.MeshPhysicalMaterial({ map: btx, roughness: .4, clearcoat: .4, clearcoatRoughness: .3, emissive: 0xffffff, emissiveIntensity: .08 }));
  ball.castShadow = true; scene.add(ball);
  teeMesh = new THREE.Mesh(new THREE.CylinderGeometry(.075, .12, .09, 28), new THREE.MeshPhysicalMaterial({ color: TEAM_COL[0], roughness: .35, clearcoat: .6 }));
  teeMesh.castShadow = true; teeMesh.visible = false; scene.add(teeMesh);
  const sh = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(0,0,0,.5)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(.8, .8), new THREE.MeshBasicMaterial({ map: sh, transparent: true, depthWrite: false }));
  ballShadow.rotation.x = -Math.PI / 2; scene.add(ballShadow);
  const glow = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,240,180,1)'); r.addColorStop(.4, 'rgba(255,200,80,.6)'); r.addColorStop(1, 'rgba(255,160,40,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  trail = Array.from({ length: 10 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    s.scale.setScalar(.6 - i * .04); s.visible = false; scene.add(s); return s;
  });
  initSkyFireworks();
}

/* ── 3D の動き（毎フレーム、状態 st と各選手の act から決める） ── */
const st = {
  ball: { mode: 'rest', p: new THREE.Vector3(0, .17, 0) },   // 'carry'（f が持つ）| 'fly'（放物線）| 'rest'（地面・ティー）
  scrum: null,        // { t0, off（押し合いで進んだ距離）, team（ボールを入れたチーム）, push }
  cam: { mode: 'overview', pos: new THREE.Vector3(30, 30, 40), look: new THREE.Vector3(0, 0, 0), tPos: new THREE.Vector3(), tLook: new THREE.Vector3(), fov: 0, shake: 0, focus: new THREE.Vector3(), dir: -1 },
  hist: [], sun: null,
};
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, p) => a + (b - a) * p;
const ease = p => 1 - (1 - p) * (1 - p);
const easeIO = p => (p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
const clampX = x => Math.max(-HALF_W + 2, Math.min(HALF_W - 2, x));

/* 選手の動き act：{ kind, t0, dur, from, to, look, carry, ... }
   'stand'（構える）・'move'（from→to へ走る。carry ならボールをかかえて）・'scrum'・'dive'・'fall'・'ground'・'cheer'・'down'・'kick'・'tee' */
function act(p, kind, o = {}) { p.act = { kind, t0: gnow(), dur: 600, ...o }; }
function moveTo(p, to, dur, o = {}) { act(p, 'move', { from: p.f.root.position.clone(), to: to.clone(), dur, ...o }); }
// 水平に向きを変える（高さは見ない。行き先が今の場所と同じときは向きを変えない。真下を向いて倒れるのを防ぐ）
function faceTo(f, x, z) {
  const r = f.root.position, dx = x - r.x, dz = z - r.z;
  if (dx * dx + dz * dz >= 1e-4) f.yaw = Math.atan2(dx, dz);
  f.root.rotation.set(0, f.yaw || 0, 0);   // 倒れる・飛びこむポーズが毎フレーム足す傾きも、ここで元にもどす
}
// まばたき：2〜6秒ごとに 0.13秒だけ目を閉じる（ときどき2回続けて）。だれも同じ時にならないよう、選手ごとにばらばら
const BLINK_MS = 130;
function blinkStep(f, now) {
  if (!f.lids) return;
  if (f.blinkEnd) {   // 閉じている。コマ落ちしても、閉じた目が少なくとも1コマは描かれる
    if (now < f.blinkEnd && now > f.blinkEnd - BLINK_MS * 4) return;
    f.blinkEnd = 0; f.eyes.visible = true; f.lids.visible = false;
    f.blinkAt = now + (Math.random() < .15 ? 150 : 2000 + Math.random() * 4000);
  } else if (now >= f.blinkAt) {
    if (now > f.blinkAt + 30000) { f.blinkAt = now + 500 + Math.random() * 4000; return; }   // 時計が大きく飛んだとき
    f.blinkEnd = now + BLINK_MS; f.eyes.visible = false; f.lids.visible = true;
  }
}
function stepFigures(now) {
  teams.forEach(tm => tm.forEach(p => blinkStep(p.f, now)));
  teams.forEach(tm => tm.forEach(p => {
    const f = p.f, a = p.act || { kind: 'stand' }, t = a.dur ? Math.min(1, (now - a.t0) / a.dur) : 1;
    const face = a.look || v3(f.root.position.x, 0, f.root.position.z + (p.dir || 1));
    switch (a.kind) {
      case 'move': {
        const q = a.linear ? t : easeIO(t), pos = a.from.clone().lerp(a.to, q);
        if (a.weave) pos.x += Math.sin(q * Math.PI) * a.weave;
        f.root.position.copy(pos);
        if (t < 1) { faceTo(f, a.to.x, a.to.z); if (a.slow) poseSprint(f, now / (60 * a.slow) + f.t); else poseRun(f, now / (a.fast ? 52 : 70) + f.t, a.carry); }
        else { faceTo(f, face.x, face.z); if (a.carry) poseRun(f, 0, true); else poseReady(f, now); }
        break;
      }
      case 'scrum': {   // 両チームの前の5人が組み合う。押し合いで進んだ分（st.scrum.off）だけ全員が動く
        const s = st.scrum, off = s ? s.off : 0;
        f.root.position.set(a.at.x, 0, a.at.z + off); faceTo(f, a.at.x, a.at.z + off + a.face);
        poseScrum(f, now, s ? s.push * Math.sign(a.face) * Math.sign(s.dirPush || 1) : 0, a.maul);
        break;
      }
      case 'dive': f.root.position.copy(a.from.clone().lerp(a.to, ease(t))); faceTo(f, a.to.x + (a.to.x - a.from.x) * 5, a.to.z + (a.to.z - a.from.z) * 5 + .001); poseDive(f, t); break;
      case 'ground': f.root.position.copy(a.from.clone().lerp(a.to, ease(t))); faceTo(f, a.to.x, a.to.z + (a.to.z - a.from.z) * 5 + .001); poseGround(f, t); break;
      case 'fall': f.root.position.copy(a.from.clone().lerp(a.to, ease(t))); faceTo(f, face.x, face.z); poseFall(f, t); break;
      case 'cheer': faceTo(f, face.x, face.z); poseCheer(f, now); break;
      case 'steal': faceTo(f, face.x, face.z); poseSteal(f, now); break;
      case 'down': faceTo(f, face.x, face.z); poseDown(f, now); break;
      case 'slump': faceTo(f, face.x, face.z); poseSlump(f, now, t, a.v || 0); break;
      case 'kick': faceTo(f, face.x, face.z); poseKick(f, t); break;
      case 'tee': faceTo(f, face.x, face.z); poseTee(f, now); break;
      default: faceTo(f, face.x, face.z); poseReady(f, now);
    }
  }));
}
// スクラムの押し合い：target（正解の差で決まる）へなめらかに動く。ボールとカメラもいっしょに
function stepScrum(dt) {
  const s = st.scrum; if (!s || s.target == null) return;
  s.off += (s.target - s.off) * Math.min(1, dt * .005); s.push = Math.max(0, s.push - dt / 600);
  if (st.ball.mode === 'rest') st.ball.p.z = s.bz + s.off;
  st.cam.focus.z = s.z0 + s.off;
}
// ボール
const _bv = new THREE.Vector3(), _bq = new THREE.Quaternion(), _X = new THREE.Vector3(1, 0, 0);
let teeMesh = null;   // キックのティー（チームの色）
// ボールを抱える位置（胴の座標）と向き（ボールの長い軸）。腕（CARRY.arm）はボールの下と外側にそえて、腕がボールに入りこまないようにする
const CARRY = { p: [-.12, .37, .32], axis: [.3, -.25, .92], arm: [-.9, 0, .35], q: new THREE.Quaternion() };
function setCarry(o = {}) { Object.assign(CARRY, o); CARRY.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...CARRY.axis).normalize()); }
setCarry();
const CARRY_HUG = { p: new THREE.Vector3(0, .24, .36), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, .6, .8).normalize()) };   // 倒れこむとき：胸の前で両手で抱える
const _bh = new THREE.Vector3(), _bq2 = new THREE.Quaternion(), _QX = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0));
function stepBall(dt) {
  const b = st.ball, now = gnow();
  if (b.mode === 'carry') {
    const f = b.p.f; f.root.updateMatrixWorld(true);
    const a = b.p.act;
    if (a && a.kind === 'ground') {                                // 倒れこむとき：胸の前で両手で抱え、腕を伸ばすと両手の間（横向き）へ
      const r = groundReach(Math.min(1, (now - a.t0) / a.dur));
      ball.position.copy(f.torso.localToWorld(_bv.copy(CARRY_HUG.p)));
      _bh.copy(f.armL.localToWorld(_bv.set(0, -ARM - .02, 0))).add(f.armR.localToWorld(_bv.set(0, -ARM - .02, 0))).multiplyScalar(.5);
      ball.position.lerp(_bh, r);
      f.torso.getWorldQuaternion(_bq);
      ball.quaternion.copy(_bq).multiply(CARRY_HUG.q).slerp(_bq2.copy(_bq).multiply(_QX), r);
    } else {
      ball.position.copy(f.torso.localToWorld(_bv.set(...CARRY.p)));   // 胸の前、右の前腕（-x 側）の上にのせて抱える
      ball.quaternion.copy(f.torso.getWorldQuaternion(_bq)).multiply(CARRY.q);
    }
  } else if (b.mode === 'fly') {
    const t = Math.min(b.T, now - b.t0) / 1000;
    ball.position.set(b.s.x + b.v.x * t + .5 * (b.ax || 0) * t * t, b.s.y + b.v.y * t - .5 * b.g * t * t, b.s.z + b.v.z * t);   // ax … 風で横に流される
    if (b.spin) ball.rotateX(dt * b.spin); else if (b.dir) { ball.lookAt(ball.position.clone().add(b.dir)); }
    if (b.bounce && t * 1000 >= b.T) { st.ball = { mode: 'rest', p: ball.position.clone().setY(.17) }; }
  } else if (b.mode === 'rest') { ball.position.copy(b.p); if (b.up) ball.quaternion.setFromAxisAngle(_X, -Math.PI / 2 + .12); }
  if (teeMesh) teeMesh.visible = !!(b.up || b.tee);
  ball.visible = b.mode !== 'hidden';
  const far = Math.max(1, camera.position.distanceTo(ball.position) / 18);
  ball.scale.setScalar(Math.min(2.2, far));
  ballShadow.visible = ball.visible && ball.position.y < 30; ballShadow.position.set(ball.position.x, .02, ball.position.z);
  ballShadow.material.opacity = Math.max(.15, 1 - ball.position.y / 20);
  st.hist.unshift(ball.position.clone()); if (st.hist.length > 20) st.hist.length = 20;
  const on = b.mode === 'fly' && b.trail !== false;
  trail.forEach((s, i) => {
    const p = st.hist[Math.min(st.hist.length - 1, i + 1)];
    s.visible = on && !!p; if (p) s.position.copy(p);
    s.scale.setScalar((.6 - i * .04) * Math.min(2.2, far));
    s.material.opacity = on ? .55 * (1 - i / trail.length) : 0;
  });
}
// ボールを投げる・蹴る：いまの位置から target へ、sec 秒の放物線（spin で縦に回る）
function flyBall(target, sec, o = {}) {
  const s = ball.position.clone(), T = sec, g = 9.8;
  const v = v3((target.x - s.x) / T, (target.y - s.y + .5 * g * T * T) / T, (target.z - s.z) / T);
  st.ball = { mode: 'fly', s, v, g, t0: gnow(), T: T * 1000, ...o };
  st.hist = [];
  return wait(T * 1000);
}
const carry = p => { st.ball = { mode: 'carry', p }; };
// カメラ：テレビ中継（横のスタンドから）・攻める選手のうしろ・スクラム・キック・ダッシュ・トライ・全体
function stepCamera(real) {
  const c = st.cam, F = c.focus, d = c.dir, B = ball.position;
  if (c.follow) F.copy(c.follow);   // 走る選手を追いかける（単独ダッシュ）
  switch (c.mode) {
    case 'tv': c.tPos.set(F.x * .35 + 34, 15, F.z - d * 8); c.tLook.set(F.x * .7, .5, F.z + d * 3); break;
    case 'behind': c.tPos.set(F.x * .6, 5.2, F.z - d * 13); c.tLook.set(F.x * .8, 1, F.z + d * 10); break;
    case 'scrum': c.tPos.set(F.x + (F.x > 0 ? -8 : 8), 5.2, F.z - d * 3); c.tLook.set(F.x, .4, F.z + d * .5); break;
    case 'kick': c.tPos.set(F.x * .9 + (F.x > 0 ? 1.4 : -1.4), 2.3, F.z - d * 6.5); c.tLook.set(lerp(F.x, 0, .5), 3, F.z + d * 12); break;
    case 'ball': c.tPos.set(B.x * .85, B.y + 1.4, B.z - d * 5.5); c.tLook.set(B.x * .5, Math.max(2, B.y), B.z + d * 10); break;   // 蹴ったボールのうしろから
    case 'posts': c.tPos.set(F.x * .25 + 6, 2.6, d * (TRY_Z + 15)); c.tLook.set(F.x * .3, 4.6, d * (TRY_Z - 10)); break;          // ゴールポストのうしろから、飛んでくるボールを
    case 'dash': c.tPos.set(F.x + 7, 2.8, F.z - d * 6); c.tLook.set(F.x, 1, F.z + d * 6); break;
    case 'slowBack': c.tPos.set(F.x - (c.side || 1) * 3.4, 1.25, F.z + d * 3.6); c.tLook.set(F.x + (c.side || 1) * 2.8, .9, F.z - d * 4); break;   // スローモーション：前から、後ろを追いかけてくる守りといっしょに（走る人が画面の左に来るよう、反対の横から）
    case 'race': { const sd = c.lineSide || 1, cx = F.x + sd * 3, cz = F.z - d * 3.5; c.tPos.set(cx - sd * 4.5, 4.2, cz + d * 12.5); c.tLook.set(cx, .7, cz); break; }   // ランニング攻撃：前から少し引いて、ボールを持つ人・斜めうしろの味方の列・追いかけるライオンをいっしょに
    case 'slow': c.tPos.set(F.x + (c.side || 1) * 3.6, 1.3, F.z - d * 3.2); c.tLook.set(F.x - (c.side || 1) * .4, .9, F.z + d * 5); break;                       // スローモーション：低い位置から寄って
    case 'try': c.tPos.set(F.x + 4.2, 1.6, F.z + d * 1.4); c.tLook.set(F.x, .5, F.z + d * .7); break;   // トライ：横の少し前の低い所から（あごの下に置いたボールが見えるよう）
    case 'sky': c.tPos.set(0, 3, F.z - d * 30); c.tLook.set(0, 55, F.z + d * 90); break;
    case 'insert': c.tPos.copy(c.ins.pos); c.tLook.copy(c.ins.look); break;   // キックの前のルーティーン
    case 'free': break;
    default: c.tPos.set(46, 34, 26); c.tLook.set(0, 0, -4); break;   // overview
  }
  const k = c.mode === 'insert' || c.mode === 'slowBack' ? 1 : 1 - Math.exp(-real * (c.mode === 'ball' ? 9 : c.mode === 'dash' || c.mode === 'try' || c.mode === 'slow' || c.mode === 'slowBack' || c.mode === 'race' ? 5 : 2.6));
  c.pos.lerp(c.tPos, k); c.look.lerp(c.tLook, k);
  camera.position.copy(c.pos);
  if (c.shake > 0) { c.shake -= real; const a = Math.max(0, c.shake) * .35; camera.position.x += (Math.random() - .5) * a; camera.position.y += (Math.random() - .5) * a; }
  camera.lookAt(c.look);
  c.fov = Math.max(0, c.fov - real * 25);
}
const focusOn = (p, mode, dir) => { st.cam.follow = null; st.cam.focus.copy(p); if (mode) st.cam.mode = mode; if (dir) st.cam.dir = dir; };
// カメラを切りかえる（なめらかに動かさず、すぐその位置へ）
function cutTo(mode) { const c = st.cam; c.mode = mode; stepCamera(0); c.pos.copy(c.tPos); c.look.copy(c.tLook); }

/* ── 画面の大きさ（かるたベースボールの layout と同じ：縦長は下に、横長は右に出題パネル。3D はパネルのない所の真ん中に見せる） ── */
const view = { w: 1, h: 1, quiz: null, full: null, cur: null };
function layout() {
  const sec = $('game-section'), w = sec.clientWidth || window.innerWidth, h = sec.clientHeight || window.innerHeight;
  const quiz = $('kr-quiz'), top = $('kr-top').offsetHeight + 6;
  const side = w / h > 1.12 && w >= 520, row = side && h < 560;
  quiz.classList.toggle('side', side); quiz.classList.toggle('row', row);
  sec.style.setProperty('--kr-top', `${top}px`);
  sec.classList.toggle('wide', side);
  // 問題の札は右・答えの札3枚は左に、横1列（かるたスノーボード・バスケットボールと同じ並び）。4枚が入るいちばん大きな札にする
  const K = C.CONFIG.choices, race = $('kr-race'), extra = race.classList.contains('on') ? race.offsetHeight + 8 : 0;
  const gap = side ? (row ? 4 : 8) : 3, EX = quizAsk.h + (row ? 112 : 158) + extra; let pw = w, ph = h - top - 16;   // EX：札のほか（見出し・時間の棒・成功率・下の文）の高さ
  if (side) { pw = Math.round(row ? Math.min(680, Math.max(380, w * .62)) : Math.min(720, Math.max(400, w * .54))); sec.style.setProperty('--pw', `${pw}px`); }
  const innerW = pw - (side ? 26 : 10) - K * gap - 4;
  const qh = Math.floor(Math.max(80, Math.min(innerW / (quizAsk.card * .7 + K * 312 / 438), side ? ph - EX : h * .56 - EX, quizAsk.cap(260)))), cw = Math.floor(qh * 312 / 438);
  if (!row) ph = Math.round(Math.min(Math.max(qh + EX + (side ? 24 : 0), 290 + extra), h - top - (side ? 16 : 100)));
  sec.style.setProperty('--gap', `${gap}px`); sec.style.setProperty('--ph', `${ph}px`);
  sec.style.setProperty('--cw', `${cw}px`); sec.style.setProperty('--qh', `${qh}px`);
  if (window.FudaFace) window.FudaFace.fit($('kr-choices'));
  const fx = $('kr-fx'); if (fx.width !== w || fx.height !== h) { fx.width = w; fx.height = h; }
  const H = h + gv.ext();   // iPhone：ホームバーの下まで広げたキャンバスの高さ
  view.w = w; view.h = H;
  view.full = { x: 0, y: top, w, h: h - top };
  view.quiz = side ? { x: 0, y: top, w: w - pw - 16, h: h - top } : { x: 0, y: top, w, h: Math.max(80, h - top - ph) };
  if (!view.cur) view.cur = { ...view.quiz };
  if (renderer && (view.rw !== w || view.rh !== H)) { view.rw = w; view.rh = H; renderer.setSize(w, H, false); }
}
function applyView() {
  const want = $('kr-quiz').classList.contains('away') || !$('kr-result').classList.contains('hidden') ? view.full : view.quiz;
  const c = view.cur; ['x', 'y', 'w', 'h'].forEach(key => { c[key] += (want[key] - c[key]) * .12; });
  const { w, h } = view, ar = c.w / c.h;
  const base = ar >= 1.2 ? 22 : 25;
  const fovRect = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(base + st.cam.fov * .5)) / Math.min(1, ar / 1.2));
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(fovRect / 2) * h / c.h));
  camera.aspect = w / h;
  camera.setViewOffset(w, h, w / 2 - (c.x + c.w / 2), h / 2 - (c.y + c.h / 2), w, h);
  camera.updateProjectionMatrix();
}
const gv = gameViewport({ relayout: () => relayout(), bg: '#0b1020', canvas: '#kr-canvas', panels: { '#kr-quiz': '#f6ecd8' }, fills: ['#kr-flash', '#kr-result', '#kr-tac', '#kr-review', '#kr-tip'] });
function syncViewport() { gv.sync(); }

/* ── 2D の効果（花火・スピードの線） ── */
let fxList = [], lines = null;
function speedLines(ms) { if (!REDUCED) lines = { t0: gnow(), ms }; }
function firework(xr, yr) {
  const cv = $('kr-fx'), x = cv.width * xr, y = cv.height * yr, cols = ['#ffd84a', '#ff6b6b', '#6bc5ff', '#b8f36b', '#ffffff', '#ff9cf0'];
  const c1 = cols[Math.floor(Math.random() * cols.length)], c2 = cols[Math.floor(Math.random() * cols.length)], n = 60, sp = Math.min(cv.width, cv.height) * .006;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, v = sp * (.7 + Math.random() * .5); fxList.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: i % 2 ? c1 : c2, life: 1 }); }
  SND.fire();
}
function fxStep(ms) {
  const cv = $('kr-fx'), g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
  if (lines) {
    const p = (gnow() - lines.t0) / lines.ms;
    if (p >= 1) lines = null;
    else {
      const c = view.cur, cx = c.x + c.w / 2, cy = c.y + c.h * .5, R = Math.hypot(c.w, c.h) * .6;
      g.save(); g.globalAlpha = Math.sin(p * Math.PI) * .55; g.strokeStyle = '#fff'; g.lineWidth = 2;
      for (let i = 0; i < 46; i++) { const a = (i / 46) * Math.PI * 2 + i * 1.7, r0 = R * (.32 + ((i * 37) % 10) / 40); g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); }
      g.restore();
    }
  }
  const k = ms / 16.7;
  fxList = fxList.filter(f => { f.x += f.vx * k; f.y += f.vy * k; f.vy += .05 * k; f.vx *= .985; f.life -= .012 * k; return f.life > 0; });
  fxList.forEach(f => { g.globalAlpha = Math.max(0, f.life); g.fillStyle = f.c; g.fillRect(f.x - 2, f.y - 2, 4, 4); });
  g.globalAlpha = 1;
}
/* ── トライ・ゴールの花火（3D の夜空。かるたベースボールのホームランの花火と同じ作り）。
   いまのカメラに映る夜空の範囲に置く（xr：左右 0〜1、yr：上 0〜下 1） ── */
const SKY_MAX = 7000, SKY_PAL = [[0xf0c040, 0xffe080, 0xffffff], [0xff6080, 0xff2840, 0xffc0c0], [0x60aaff, 0x3060ff, 0xb0d0ff], [0x50ff80, 0x28b050, 0xb0ffcc], [0xff80f0, 0xff28c0, 0xffc0f0], [0xff8830, 0xff4010, 0xffbb80]];
const sky = { pts: null, pos: null, col: null, p: [], rockets: [], flashes: [], light: null };
function initSkyFireworks() {
  const geo = new THREE.BufferGeometry();
  sky.pos = new Float32Array(SKY_MAX * 3); sky.col = new Float32Array(SKY_MAX * 3);
  for (let i = 0; i < SKY_MAX; i++) sky.pos[i * 3 + 1] = -999;
  geo.setAttribute('position', new THREE.BufferAttribute(sky.pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(sky.col, 3));
  const dotTex = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.85)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  sky.pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 3.2, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, sizeAttenuation: true }));
  sky.pts.frustumCulled = false; scene.add(sky.pts);
  sky.light = new THREE.PointLight(0xffffff, 0, 0, 0); sky.light.position.set(0, 60, -100); scene.add(sky.light);
  sky.flashTex = dotTex;
}
function skyParticle(x, y, z, vx, vy, vz, color, decay, drag = 1.1, g = 5) {
  if (sky.p.length >= SKY_MAX) return;
  const c = new THREE.Color(color);
  sky.p.push({ x, y, z, vx, vy, vz, r: c.r, g: c.g, b: c.b, life: 1, decay, drag, grav: g });
}
const _ndc = new THREE.Vector3();
function skyShell(xr, yr, scale) {
  // いまのカメラで、画面の (xr, yr) の方向に 120m 先（スタンドより高い所）
  camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  const c = view.cur || view.full || { x: 0, y: 0, w: view.w, h: view.h };
  const px = c.x + c.w * (.12 + xr * .76), py = c.y + c.h * (.06 + yr * .5);
  _ndc.set(px / view.w * 2 - 1, -(py / view.h * 2 - 1), .5).unproject(camera).sub(camera.position).normalize();
  const D = 120, to = camera.position.clone().addScaledVector(_ndc, D); to.y = Math.max(34, to.y);
  const from = v3(to.x + rnd(-6, 6), 24, to.z);
  sky.rockets.push({ from, to, t: 0, T: .6, scale, last: from.clone() });
}
function skyBurst(c, scale) {
  const pal = SKY_PAL[Math.floor(Math.random() * SKY_PAL.length)], count = Math.floor(200 + scale * 80), maxSp = 20 + scale * 8;
  for (let i = 0; i < count; i++) {
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, rr = Math.sqrt(1 - u * u), sp = (.55 + Math.random() * .45) * maxSp;
    skyParticle(c.x, c.y, c.z, rr * Math.cos(th) * sp, u * sp, rr * Math.sin(th) * sp, pal[i % pal.length], .38 + Math.random() * .3);
  }
  const ring = Math.floor(26 + scale * 8);
  for (let i = 0; i < ring; i++) {
    const a = i / ring * Math.PI * 2, sp = maxSp * (1.15 + Math.random() * .3);
    skyParticle(c.x, c.y, c.z, Math.cos(a) * sp, Math.sin(a) * sp, rnd(-2, 2), 0xffffff, .75 + Math.random() * .3, 1.4, 3);
  }
  const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: sky.flashTex, color: pal[0], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  fl.position.copy(c); fl.scale.setScalar(30 * scale); scene.add(fl); sky.flashes.push({ s: fl, t: 0 });
  sky.light.position.copy(c); sky.light.color.setHex(pal[0]); sky.light.intensity = 2.2;
  if (!fileBuf.hanabiRen) SND.fire();
}
function skyFinale(big = true) {
  if (!sky.pts || REDUCED) return;
  playFile('hanabiRen');
  const shells = big ? [[.5, .45, 0], [.2, .3, 300], [.8, .3, 550], [.1, .6, 800], [.9, .6, 1000], [.5, .15, 1250], [.35, .7, 1500], [.65, .7, 1700]] : [[.3, .35, 0], [.7, .35, 300], [.5, .2, 600]];
  if (big && camera.aspect < 1) shells.push([.3, .05, 450], [.7, .08, 900], [.5, .0, 1400]);
  shells.forEach(([xr, yr, d]) => setTimeout(() => { if (looping) skyShell(xr, yr, 1.6 + Math.random() * 1.2); }, d / SPEED));
}
function skyStep(dt) {
  if (!sky.pts || (!sky.p.length && !sky.rockets.length && !sky.flashes.length && !sky.dirty)) return;
  sky.rockets = sky.rockets.filter(r => {
    r.t += dt; const k = Math.min(1, r.t / r.T), e = 1 - (1 - k) * (1 - k), now = r.from.clone().lerp(r.to, e);
    for (let i = 0; i < 3; i++) { const q = r.last.clone().lerp(now, i / 3); skyParticle(q.x, q.y, q.z, rnd(-.6, .6), rnd(-1.5, 0), rnd(-.6, .6), 0xffd890, 2.2 + Math.random(), 2, 2); }
    r.last.copy(now);
    if (k >= 1) { skyBurst(r.to, r.scale); return false; }
    return true;
  });
  const drag = Math.exp(-dt * 1.1);
  sky.p = sky.p.filter(p => {
    p.life -= p.decay * dt; if (p.life <= 0) return false;
    const dr = p.drag === 1.1 ? drag : Math.exp(-dt * p.drag);
    p.vx *= dr; p.vy = p.vy * dr - p.grav * dt; p.vz *= dr;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    return true;
  });
  sky.flashes = sky.flashes.filter(f => { f.t += dt; f.s.material.opacity = Math.max(0, 1 - f.t / .28); if (f.t >= .28) { scene.remove(f.s); f.s.material.dispose(); return false; } return true; });
  sky.light.intensity = Math.max(0, sky.light.intensity - dt * 7);
  const P = sky.pos, Cc = sky.col, n = sky.p.length;
  for (let i = 0; i < n; i++) {
    const p = sky.p[i], a = p.life * p.life, tw = .75 + Math.random() * .25;
    P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z;
    Cc[i * 3] = p.r * a * tw; Cc[i * 3 + 1] = p.g * a * tw; Cc[i * 3 + 2] = p.b * a * tw;
  }
  for (let i = n; i < (sky.used || 0); i++) { P[i * 3 + 1] = -999; Cc[i * 3] = Cc[i * 3 + 1] = Cc[i * 3 + 2] = 0; }
  sky.used = n; sky.dirty = n > 0;
  sky.pts.geometry.attributes.position.needsUpdate = true; sky.pts.geometry.attributes.color.needsUpdate = true;
}
function flash(op = .7) { const el = $('kr-flash'); el.style.transition = 'none'; el.style.opacity = op; requestAnimationFrame(() => { el.style.transition = 'opacity .5s'; el.style.opacity = 0; }); }

/* ── 動き（tween）。試合をやめると、待っているものは CANCEL で止まる ── */
let run = 0;
const tweens = new Set();
function tween(ms, fn) {
  const tok = run;
  return new Promise(res => { tweens.add({ t0: gnow(), ms: Math.max(0, ms), fn, res, tok }); if (fn) fn(0); })
    .then(() => { if (tok !== run) throw CANCEL; });
}
const wait = ms => tween(ms, null);
function stepTweens() {
  const now = gnow();
  for (const tw of [...tweens]) {
    if (tw.tok !== run) { tweens.delete(tw); tw.res(); continue; }
    const p = tw.ms ? Math.min(1, (now - tw.t0) / tw.ms) : 1;
    if (tw.fn) tw.fn(p);
    if (p >= 1) { tweens.delete(tw); tw.res(); }
  }
}

/* ── 出題パネル（かるたベースボールと同じ見せ方。選択肢は3枚） ── */
const game = { m: null, deck: null, set: ALL, asked: [], answers: [], stats: null, state: '', net: null, play: 0 };
let asking = null;
const ui = { timer: null };
function setRole(text, kind = 'me') { const el = $('kr-role'); el.textContent = text; el.className = kind === 'me' ? '' : kind; }
function setMsg(html) { $('kr-msg').innerHTML = html; }
// 答えのあと：歌全体（上の句・下の句・作者）を見せ、決まり字は赤い文字でわかるようにする（暗記のため。決まり字だけの表示はしない）。次の問題・パネルを閉じるときに消える
function poemHTML(n) {   // 上の句の札（決まり字は赤い文字）と取り札をセットで並べる（右に上の句・左に取り札）。取り札の面は fillTori で描く
  const s = songOf(n);
  let k = [...(s.kimariji || '')].length;
  const kami = kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="kr-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }).join('<br>');
  return `<div class="kr-pset"><div class="kr-pfuda kr-pkami" style="--n:${longest(kamiLines(n))}"><p lang="ja">${kami}</p></div><div class="karuta_card kr-pfuda kr-ptori" data-n="${n}" lang="ja"><p></p></div></div><p class="nm">${poetOf(s)}</p>`;
}
function fillTori(root) {
  root.querySelectorAll('.kr-ptori').forEach(el => { const t = songOf(Number(el.dataset.n)).torihuda, p = el.querySelector('p'); if (window.FudaFace) window.FudaFace.render(p, t, { vcenter: true, big: true }); else p.innerHTML = t; });
}
function showPoem(n, ok) {
  const el = $('kr-poem'), race = $('kr-race');
  el.className = ok ? 'ok' : 'ng'; el.innerHTML = poemHTML(n); el.hidden = false; fillTori(el);
  el.style.top = race.classList.contains('on') ? `${race.offsetTop + race.offsetHeight + 6}px` : '';   // 競り合いのバーは隠さない
}
function hidePoem() { $('kr-poem').hidden = true; }
// 連続正解のランプ（need 個。marks は 'ok'・'ng' の並び、now は今の問題）
function lamps(need = 0, marks = [], now = -1) {
  $('kr-lamps').innerHTML = Array.from({ length: need }, (_, i) => `<i class="${marks[i] || (i === now ? 'now' : '')}"></i>`).join('');
}
function showQuestion(n, tag, cpu = false) {
  const q = $('kr-question'); hidePoem();
  if (n == null) { yomi.stop(); q.classList.add('empty'); $('kr-kami').innerHTML = ''; q.querySelector('.tag')?.remove(); return; }
  q.classList.toggle('shimo', REV());
  if (REV()) {
    let f = q.querySelector('.kr-qfuda');
    if (!f) { f = document.createElement('div'); f.className = 'karuta_card kr-qfuda'; f.innerHTML = '<p></p>'; q.prepend(f); }
    $('kr-kami').innerHTML = '';
    if (window.FudaFace) window.FudaFace.render(f.querySelector('p'), songOf(n).torihuda, { vcenter: true, big: true }); else f.querySelector('p').innerHTML = songOf(n).torihuda;
  } else {
    $('kr-kami').innerHTML = kamiHTML(n); q.style.setProperty('--n', longest(kamiLines(n)));
  }
  q.classList.remove('empty'); q.classList.toggle('cpu', cpu);
  let t = q.querySelector('.tag'); if (!t) { t = document.createElement('span'); t.className = 'tag'; q.appendChild(t); }
  t.textContent = tag;
  q.classList.remove('pop'); void q.offsetWidth; q.classList.add('pop');
  yomi.read(n, REV(), () => game.deck && game.deck.peek());
}
function renderChoices(nums, { hidden = false } = {}) {
  const box = $('kr-choices'); box.innerHTML = ''; box.classList.toggle('wait', hidden);
  nums.forEach((n, i) => {
    const s = songOf(n), b = document.createElement('button');
    b.type = 'button'; b.dataset.n = n; b.innerHTML = '<p></p>';
    b.setAttribute('aria-label', `${i + 1}${EN ? ': ' : '：'}${ansOf(n).replace(/\s+/g, ' ')}`); b.disabled = true;
    if (REV()) { b.className = 'kr-choice kr-ckami'; b.style.setProperty('--n', longest(kamiLines(n))); b.querySelector('p').innerHTML = kamiHTML(n); }
    else {
      b.className = 'kr-choice karuta_card';
      if (window.FudaFace) window.FudaFace.render(b.querySelector('p'), s.torihuda, { vcenter: true, big: true }); else b.querySelector('p').innerHTML = s.torihuda;
    }
    b.addEventListener('click', () => pick(n));
    box.appendChild(b);
  });
}
function markChoices(correct, picked) {
  yomi.stop();
  $('kr-choices').querySelectorAll('.kr-choice').forEach(b => {
    const n = Number(b.dataset.n); b.disabled = true;
    if (n === correct && picked === correct) { b.classList.add('ok'); b.insertAdjacentHTML('beforeend', `<span class="kr-stamp">${T.stamp}</span>`); }
    else if (n === correct) b.classList.add('answer');
    else if (n === picked) b.classList.add('ng');
    else b.classList.add('dim');
  });
}
// 選択肢を出して答えを待つ。mode 'atk'（攻撃：速さの帯）・'down'（残り時間）・'duel'（相手より先に）。lim 秒で時間切れ
function ask(nums, correct, mode, lim, extra = {}) {
  renderChoices(nums);
  const tok = run;
  return new Promise(res => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (tok !== run) { res(null); return; }
      $('kr-choices').querySelectorAll('.kr-choice').forEach(b => { b.disabled = false; });
      asking = { res, t0: gnow(), mode, lim, correct };
      ui.timer = { mode, t0: asking.t0, lim, ...extra };
    }));
  }).then(r => { if (tok !== run || r == null) throw CANCEL; return r; });
}
function pick(n) {
  if (!asking) return;
  const a = asking; asking = null;
  const time = (gnow() - a.t0) / 1000;
  ui.timer = { ...ui.timer, stop: time };
  SND.select();
  a.res({ pick: n, time, timeout: false });
}
function abortAsk() {
  if (!asking) return;
  const a = asking; asking = null;
  ui.timer = { ...ui.timer, stop: (gnow() - a.t0) / 1000 };
  a.res({ pick: null, time: 0, timeout: false, aborted: true });
}
function timeUp() {
  if (!asking) return;
  const a = asking; asking = null;
  ui.timer = { ...ui.timer, stop: a.lim };
  a.res({ pick: null, time: a.lim, timeout: true });
}
let lastTick = 0;
const BAR_HTML = `<i class="z big">${T.bar[0]}</i><i class="z ok">${T.bar[1]}</i><b class="needle"></b>`;
function updateTimer() {
  const el = $('kr-timer'), bar = $('kr-bar'), t = ui.timer;
  if (!bar.firstChild) bar.innerHTML = BAR_HTML;
  if (!t) { el.textContent = ''; el.className = ''; bar.className = ''; bar.style.setProperty('--p', 0); return; }
  const e = t.stop != null ? t.stop : (gnow() - t.t0) / 1000, r = Math.min(1, e / t.lim), left = t.lim - e;
  if (game.kr && t.stop == null) { rateShow(C.kickRate([...game.kr.sp, C.speedOf(e, t.lim)], game.kr.w, game.kr.far)); if (heartBpm) { heartBpm = 80 + 70 * Math.min(1, e / t.lim); if (heartSrc) heartSrc.s.playbackRate.value = heartRate(); } }   // キック：今答えたときの成功率（時間とともに下がる）
  if (t.mode === 'atk') {   // 攻撃：針が「大きく前進（1/3）・前進」の帯の上を進む
    el.textContent = t.stop != null ? T.sec(t.stop.toFixed(2)) : T.of(e.toFixed(1), t.lim);
    el.className = `${r <= C.CONFIG.fastWithin ? '' : 's1'}${t.stop != null ? ' stop' : ''}`;
    bar.className = `zone${t.stop != null ? ' stop' : ''}`; bar.style.setProperty('--p', r);
  } else {                 // 残り時間（守りの勝負は赤）
    el.textContent = T.sec(Math.max(0, t.stop != null ? t.stop : left).toFixed(1));
    el.className = `${t.mode === 'duel' ? 's2' : left < 3 ? 's1' : ''}${t.stop != null ? ' stop' : ''}`;
    bar.className = `down${t.mode === 'duel' ? ' duel' : ''}`; bar.style.setProperty('--p', t.stop != null ? 1 - r : Math.max(0, left / t.lim));
  }
  if (t.stop == null) {
    const sec = Math.ceil(left); if (left > 0 && sec <= 3 && sec !== lastTick) { lastTick = sec; SND.tick(); }
    if (e >= t.lim) timeUp();
  }
}

/* ── スコアボード（上）と、ボールの位置のゲージ ── */
function updateHud() {
  const m = game.m; if (!m) return;
  $('kr-half').textContent = m.over ? T.over : T.half(m.half);
  const left = Math.max(0, Math.ceil((m.half === 1 ? C.CONFIG.halfMinutes : C.CONFIG.matchMinutes) - m.clock));
  $('kr-time').textContent = m.over ? '' : T.left(left);
  $('kr-clockbar').style.setProperty('--p', Math.min(1, m.clock / C.CONFIG.matchMinutes));
  $('kr-score').querySelector('tbody').innerHTML = [0, 1].map(t =>
    `<tr class="p${t}${(m.ball === 'me') === (t === 0) && !m.over ? ' ball' : ''}"><td class="bl">${(m.ball === 'me') === (t === 0) && !m.over ? '🏉' : ''}</td><td class="tm"><i></i>${T.team[t]}${t === 0 ? `<span class="yo">${T.you}</span>` : ''}</td><td class="run" id="kr-run${t}">${m.score[t]}</td></tr>`).join('');
  $('kr-gauge').style.setProperty('--p', m.pos / 100);
  $('kr-gauge').classList.toggle('cpu', m.ball === 'cpu');
  $('kr-togo').textContent = (m.ball === 'me' ? T.toGo : T.cpuToGo)(Math.round(C.toLine(m)));
  drawBoard3D();
}
function popScore(team) { const el = $(`kr-run${team}`); if (el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } }
function showSound() { $('kr-sound').textContent = opt.sound === 'on' ? T.soundOn : T.soundOff; $('kr-sound').setAttribute('aria-pressed', String(opt.sound === 'on')); }

/* 大きな文字（トライ！ など） */
// ペナルティの分かれ道：ゴールに近い → ペナルティゴール（3点）／遠い → タッチキック（前進）。選ばれたほうを光らせて見せる
async function penaltyPanel(P, goal, dist) {
  const el = $('kr-pen'), t = T.penPanel;
  const op = (on, ic, when, name, sub) => `<div class="op${on ? ' on' : ''}"><i aria-hidden="true">${ic}</i><span class="when">${when}</span><b>${name}</b><span class="sub">${sub}</span></div>`;
  el.className = P === 0 ? '' : 'cpu';
  el.innerHTML = `<p class="hd">${t.title(T.team[P])}</p><p class="dist">${t.dist(dist)}</p><div class="ops">${op(goal, '🎯', t.near, t.goal, t.goalSub)}${op(!goal, '🦶', t.far, t.touch, t.touchSub)}</div>`;
  el.hidden = false; SND.select();
  try { await wait(2800); } finally { el.hidden = true; el.innerHTML = ''; }
}
// はじめてのヒント：その場面が初めて出たときだけ、短い説明を出す（この端末で1回ずつ。「わかった」か8秒で閉じる）
const TIP_KEY = 'karuta-rugby-tips';
let tipEnd = null;
async function tip(k) {
  const seen = readJSON(TIP_KEY, {}), t = T.tips[k];
  if (!t || seen[k] || game.net) return;   // オンラインでは相手を待たせないように出さない
  seen[k] = 1; saveJSON(TIP_KEY, seen);
  const el = $('kr-tip');
  el.innerHTML = `<div class="in"><span class="lb">${T.tipLabel}</span><b>${t[0]}</b><p>${t[1]}</p><button type="button">${T.tipOk}</button></div>`;
  el.hidden = false;
  await new Promise(res => {
    let done = false; const end = () => { if (done) return; done = true; tipEnd = null; res(); };
    tipEnd = end; const b = el.querySelector('button'); b.addEventListener('click', end); b.focus({ preventScroll: true }); wait(8000).then(end);
  });
  el.hidden = true; el.innerHTML = '';
}
const tipClose = () => { if (tipEnd) tipEnd(); };
async function call(big, cls, ms, sub = '') {
  const el = $('kr-call');
  // 文の中の「｜」は、スマホのときだけ改行（br.sp）。パソコンでは何も出ない
  const spBr = x => String(x).replace(/｜/g, '<br class="sp">');
  el.className = cls; el.innerHTML = `<div class="big">${spBr(big)}</div>${sub ? `<div class="sub">${spBr(sub)}</div>` : ''}`;
  // 長い文字は画面の幅に収まるまで小さくする（スマホで見切れないように）。
  // 帯（event）は文字の高さに合わせて広げ、文字の真ん中にそろえる（2行・3行でもはみ出さないように）。
  // 文字の書体は使う字の分だけあとから読みこまれ、そのとき大きさが変わるので、大きさが変わるたびに測り直す
  const bg = el.querySelector('.big');
  const fit = () => {
    const maxW = el.clientWidth * .94, w = bg.scrollWidth;
    if (w > maxW) bg.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(bg).fontSize) * maxW / w)}px`;
    const sb = el.querySelector('.sub'), top = bg.offsetTop, bottom = sb ? sb.offsetTop + sb.offsetHeight : top + bg.offsetHeight;   // 下の小さい文字も帯の中に入れ、全体を天地の真ん中に
    el.style.setProperty('--kr-bh', `${bottom - top}px`); el.style.setProperty('--kr-bc', `${(top + bottom) / 2}px`);
  };
  fit();
  const ro = window.ResizeObserver ? new ResizeObserver(fit) : null; if (ro) [bg, el.querySelector('.sub'), el].forEach(x => x && ro.observe(x));   // 下の小さい文字の大きさが変わっても、大きな文字の位置が動く
  try { await wait(ms); } finally { if (ro) ro.disconnect(); el.className = ''; el.innerHTML = ''; el.style.removeProperty('--kr-bh'); el.style.removeProperty('--kr-bc'); }
}

/* ── 選手の並び（陣形）。att＝攻めるチーム（0／1）、ボールの位置 (bx, bz) ── */
const attDir = att => (att === 0 ? -1 : 1);        // 攻める向き（z）
function setDirs(att) { teams[att].forEach(p => { p.dir = attDir(att); }); teams[1 - att].forEach(p => { p.dir = -attDir(att); }); }
// 攻撃の陣形：ボールを持つ人（0番）と、その後ろに斜めに並ぶ仲間。守りは前に横一列
function formation(att, bx, bz) {
  const d = attDir(att), side = bx > 0 ? -1 : 1, out = { att: [], def: [] };
  out.att.push(v3(bx, 0, bz));
  for (let i = 1; i < N_PLAYERS; i++) out.att.push(v3(clampX(bx + side * (i * 4.4 - 1.5) * (i % 2 ? 1 : .9)), 0, bz - d * (2.2 + i * 1.3)));
  const tac = game.tac && game.tac.def, zc = z => Math.max(-TRY_Z - 6, Math.min(TRY_Z + 6, z));
  for (let i = 0; i < N_PLAYERS; i++) {
    let x = bx + (i - 3) * 4.6 + side * 2, z = bz + d * (5.5 + (i % 2) * 1.2);
    if (tac === 'pack') { x = bx + ((i % 4) - 1.5) * 1.7; z = bz + d * (3 + (i >= 4 ? 1.8 : 0)); }               // 密集守備：真ん中にかたまる
    else if (tac === 'tackle') { x = bx + (i - 3) * 3; z = bz + d * 3.2; }                                         // タックル重視：前に出て、ボールの近く
    else if (tac === 'kickwatch') { if (i < 4) { x = bx + (i - 1.5) * 5; z = bz + d * 6; } else { x = (i - 5) * 13; z = bz + d * (22 + (i - 4) * 5); } }   // キック警戒：3人がうしろ
    out.def.push(v3(clampX(x), 0, zc(z)));
  }
  return out;
}
async function setFormation(att, bx, bz, ms = 900) {
  setDirs(att);
  const fm = formation(att, bx, bz);
  [att, 1 - att].forEach((t, k) => teams[t].forEach((p, i) => { const to = (k ? fm.def : fm.att)[i]; if (ms) moveTo(p, to, ms * rnd(.85, 1.1)); else { p.f.root.position.copy(to); act(p, 'stand'); } }));
  carry(teams[att][0]);
  if (ms) await wait(ms * 1.1);
  teams.forEach(tm => tm.forEach(p => { if (!p.act || p.act.kind === 'move') act(p, 'stand', { look: v3(p.f.root.position.x, 0, p.f.root.position.z + p.dir * 10) }); }));
  if (teams[att][0].act) teams[att][0].act = { kind: 'move', t0: 0, dur: 0, from: teams[att][0].f.root.position.clone(), to: teams[att][0].f.root.position.clone(), carry: true, look: v3(bx, 0, bz + attDir(att) * 10) };
}
const ballSpot = () => { const m = game.m; return { x: game.bx, z: zOf(m.pos) }; };

/* ── オンライン対戦：どちらの画面でも「あなた＝パンダ・相手＝ライオン」。左右（位置・ボール・得点）は鏡写しで、同じ試合を進める。
   送り合うのは作戦と答えだけ（短い文字列）：s:印 … 次の勝負の準備ができた、t:作戦:ゾーンか:印、q:歌:選択肢 と a:正解か:ミリ秒:選んだ歌 … 1問、
   x:正解か:ミリ秒 … 競走の1問、f:ミリ秒（先に決まった数だけ正解した時刻）か f:- （相手が先）、r … もう一試合。
   結果に関わる乱数は dice(名前)（2人とも同じ種・同じプレーの番号から作る）、見た目だけの乱数は Math.random ── */
const NET_V = 1;         // 2人の画面で計算や順番が変わる直し（core の数字など）をしたら1つ上げる（古いページと対戦させない）
const PICK_SEC = 20, REVIEW_SEC = 40;   // 作戦を選ぶ時間・ハーフタイムのおさらいの時間
let netMod = null;
const NET = () => (game.net && game.net.live ? game.net : null);
const tell = t => { const n = NET(); if (n) n.send(t); };
const edgeNow = () => (game.tac ? game.tac.edge : 0);
const opLIM = () => D().limit * C.EDGE[String(-edgeNow() || 0)].limit;   // 相手の持ち時間（有利・不利は逆）
function dice(key) {
  if (!game.net) return Math.random;
  let h = 2166136261; for (const ch of `${game.net.seed}:${game.play}:${key}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return netMod.makeRng(h);
}
const diceIn = (key, a, b) => a + dice(key)() * (b - a);
// 2人の画面で試合の進み方が同じか確かめる印（先に入った人から見た形にそろえる）
function digest() {
  const m = game.m, a = game.net.role === 'a';
  return [game.play, Math.round(m.clock * 10), m.half, a ? m.pos : 100 - m.pos, (m.ball === 'me') === a ? 'a' : 'b', a ? m.score.join('-') : [...m.score].reverse().join('-')].join('.');
}
function showNet(k) { const el = $('kr-net'); el.className = k || ''; el.textContent = k && k !== 'ok' ? T.net[k] : ''; }
// 相手の次の内容を待つ。相手がいなくなった・食いちがったときは null（あとはロボットが代わる）。hold … 長く待つときに「待っています」を出す
async function peerMsg(kinds, hold = false) {
  const n = NET(); if (!n) return null;
  const tok = run, t = hold ? setTimeout(() => { const k = $('kr-net').className; if (!k || k === 'ok') showNet('hold'); }, 1200) : 0;
  const x = await n.recv(); clearTimeout(t);
  if (tok !== run) throw CANCEL;
  if ($('kr-net').className === 'hold') showNet('');
  const p = x ? x.split(':') : null;
  if (p && kinds.includes(p[0])) return p;
  if (p) desync(x);
  return null;
}
function desync(x) { console.error('[karuta-rugby] 相手の画面と食いちがいました', x, digest()); const n = NET(); if (n) n.giveUp(); }
// 2人とも準備ができるまで待つ（演出の長さがちがっても、勝負は同時に始まる）
async function netSync() {
  if (!NET()) return;
  tell(`s:${digest()}`);
  const p = await peerMsg(['s'], true); if (p && p[1] !== digest()) desync(p.join(':'));
}
async function netTactic(kind, key, fever) {   // 自分の作戦を送り、相手の作戦（kind）を待つ
  if (!NET()) return null;
  tell(`t:${key}:${fever ? 1 : 0}:${digest()}`);
  const p = await peerMsg(['t'], true); if (!p) return null;
  if (p[3] !== digest() || !C.TACTICS[kind][p[1]]) { desync(p.join(':')); return null; }
  return { key: p[1], fever: p[2] === '1' };
}
// ゾーンの人が有利（2人ともゾーンなら、じゃんけんどおり）
const tacEdge = (fever, op, e) => (fever && !(op && op.fever) ? 1 : !fever && op && op.fever ? -1 : e);
// 1問の早押し：2人とも1問に答え、正解して速いほうの勝ち（持ち時間に対する割合でくらべるので、有利なほうは少し遅くてもよい）。tie … 2人ともまちがえた・同時のとき、あなたの勝ちか
async function netDuel({ tag, msg, clk, tie }) {
  await netSync();
  const lim = LIM(), opl = opLIM(), r = await quiz('down', lim, tag, { msg, onAns: (ok, t) => tell(`a:${ok ? 1 : 0}:${Math.round(t * 1000)}`) });
  const p = await peerMsg(['a'], true);
  let op; if (p) op = { ok: p[1] === '1', time: Number(p[2]) / 1000 }; else { const c = C.cpuAnswer(PROF()); op = { ok: c.correct, time: Math.min(opl, c.time) }; }
  tickClock(clk);
  setMsg(T.net.duel(r.ok ? T.net.sec(r.time.toFixed(1)) : T.net.miss, op.ok ? T.net.sec(op.time.toFixed(1)) : T.net.miss)); await wait(1100); hideQuiz();
  const a = r.ok ? r.time / lim : 9, b = op.ok ? op.time / opl : 9;
  return a === b ? tie : a < b;
}
// 相手が1問に答えるのを見る。戻り値は quiz と同じ { ok, time }
async function netWatch(tag, lim) {
  const robot = async () => { const c = C.cpuAnswer(PROF()); await wait(800); return { ok: c.correct, time: c.correct ? Math.min(lim, c.time) : null }; };
  const q = await peerMsg(['q'], true); if (!q) return robot();
  const n = Number(q[1]), nums = String(q[2]).split(',').map(Number);
  if (![n, ...nums].every(x => ALL.includes(x))) { desync(q.join(':')); return robot(); }
  showQuestion(n, tag, true); renderChoices(nums); setMsg(T.net.watch); $('kr-quiz').classList.remove('away');
  const box = $('kr-choices'), el = document.createElement('span'); box.classList.add('cpu');
  el.className = 'kr-think'; el.textContent = '🦁'; el.setAttribute('aria-hidden', 'true'); box.appendChild(el);
  let at = 0; const go = i => { at = i; el.style.left = `${(i + .5) / nums.length * 100}%`; }; go(Math.floor(Math.random() * nums.length));
  const iv = setInterval(() => { if (Math.random() < .5) go((at + 1 + Math.floor(Math.random() * (nums.length - 1))) % nums.length); }, 320 / SPEED);   // 顔のマークが札の上で迷う
  ui.timer = { mode: 'down', t0: gnow(), lim };
  try {
    const a = await peerMsg(['a']); clearInterval(iv);
    if (!a) { ui.timer = null; return await robot(); }
    const ok = a[1] === '1', time = Number(a[2]) / 1000, k = nums.indexOf(Number(a[3]));
    ui.timer = { ...ui.timer, stop: time };
    if (k >= 0) go(k); else el.remove();
    markChoices(n, Number(a[3])); if (ok) SND.ok(); else SND.ng();
    setMsg(ok ? T.net.cpuOk(time.toFixed(1)) : T.net.cpuNg); showPoem(n, ok);
    await wait(ok ? 1300 : 2500);
    return { ok, time: ok ? time : null };
  } finally { clearInterval(iv); box.classList.remove('cpu'); }
}
/* 競走の相手側：相手の正解が届くたびに onCpu(正解か, 正解数)。先に決まった数だけ正解した時刻（自分の画面で勝負が始まってからのミリ秒）を
   2人とも送り、早いほうが勝ち。届くまでの時間差があっても、2人の画面で同じ結果になる。相手がいなくなったら、ロボットが続きを答える */
function netRival({ need, back = false, slow = 1, atk, onCpu, onPart, stop }) {
  const t0 = gnow(), tok = run, opl = opLIM(), sp = [];
  let cpu = 0, mine = null, ended = false, human = true, tx = t0;
  const since = () => Math.round(gnow() - t0);
  const halt = () => { stop(); const go = () => { if (!ended && tok === run) { abortAsk(); setTimeout(go, 80); } }; go(); };   // 相手が先に決めた：答えている途中でも止める
  const think = () => { if (ended || !human || mine !== null || tok !== run) return; onPart(Math.min(.92, (gnow() - tx) / (opl * 1000))); setTimeout(think, 90); };   // 考えている間、相手のバーが少しずつ伸びる
  const count = (ok, time) => { if (ok) { cpu++; sp.push(C.speedOf(time, opl)); } else if (back) cpu = Math.max(0, cpu - 1); tx = gnow(); onCpu(ok, cpu); };
  think();
  const theirs = (async () => {
    for (;;) {
      const p = await peerMsg(['x', 'f']); if (!p) break;
      if (p[0] === 'x') { count(p[1] === '1', Number(p[2]) / 1000); continue; }
      if (mine === null) { mine = '-'; tell('f:-'); halt(); }
      return p[1] === '-' ? null : Number(p[1]);
    }
    human = false; const prof = PROF();
    while (mine === null) {
      if (cpu >= need) { mine = '-'; const f = since(); halt(); return f; }
      const t = rnd(prof.min, prof.max) * slow, ok = Math.random() < prof.acc;
      await tween(t * 1000, q => { if (mine === null) onPart(q); });
      if (mine === null) count(ok, t);
    }
    return null;
  })();
  theirs.catch(() => {});
  return {
    sp, send(ok, time) { if (mine === null) tell(`x:${ok ? 1 : 0}:${Math.round(time * 1000)}`); },
    async settle() {   // 自分の勝負が終わった。戻り値 'me'（あなたの勝ち）・'cpu'
      ended = true;
      if (mine === null) { mine = since(); tell(`f:${mine}`); }
      const f = await theirs;
      return mine === '-' ? 'cpu' : f === null || mine < f || (mine === f && atk) ? 'me' : 'cpu';
    },
  };
}
// 競走（モール・スクラム・ドロップゴール・タックル）：同時に答えて、先に決まった数だけ正解したほうの勝ち。back … まちがえると1つ戻る
async function netRace({ needMe, needCpu, back = false, lim, tag, msg, cpu = false, atk, pause = 0, on = () => {} }) {
  raceShow(needMe, needCpu); await netSync();
  let me = 0, op = 0, done = null; const sp = [];
  const lk = netRival({ need: needCpu, back, atk, stop: () => { done = 'cpu'; }, onPart: q => raceSet(me, op, q), onCpu: (ok, c) => { op = c; raceHit('cpu', ok); raceSet(me, op, 0); on('cpu', ok, me, op); } });
  while (!done) {
    const r = await quiz('down', lim, typeof tag === 'function' ? tag(me) : tag, { msg, keep: true, cpu, onAns: lk.send });
    if (r.aborted || done) break;
    if (r.ok) { me++; sp.push(C.speedOf(r.time, lim)); } else if (back) me = Math.max(0, me - 1);
    raceHit('me', r.ok); raceSet(me, op, null); on('me', r.ok, me, op);
    if (me >= needMe) done = 'me'; else if (r.ok && pause) await wait(pause);
  }
  done = await lk.settle();
  return { win: done === 'me', sp, csp: lk.sp };
}
// 作戦で不利なほうは、競走で1問多く必要になる。side 1 … あなた・-1 … 相手
const needPlus = side => (side * edgeNow() < 0 ? 1 : 0);
// ランニング攻撃で1問正解したときの前進（トライラインは最後の1問で越える）
const dashStep = m => { const g = Math.min(C.CONFIG.dashPerQ, Math.max(0, C.toLine(m) - 3)); C.gain(m, g); updateHud(); return g; };
const tickTimes = (k, n) => { for (let i = 0; i < n; i++) tickClock(k); };
// 相手のランニング攻撃を追いかける（相手の画面では dash）
async function netRunDef() {
  const m = game.m, sp = ballSpot(), base = C.dashNeedFor(m), needMe = base + needPlus(1), needCpu = base + needPlus(-1);
  hideQuiz(); setRole(T.role.cpu_dash, 'cpu'); lamps();
  await setFormation(1, sp.x, sp.z, 700);
  focusOn(teams[1][0].f.root.position, 'dash', 1);
  await call(T.net.first(needMe), 'combo', 900);
  slowmo(true); st.cam.follow = teams[1][0].f.root.position;
  let win;
  try {
    ({ win } = await netRace({ needMe, needCpu, lim: LIM() * C.CONFIG.dashLimitScale, tag: T.tag.duel, msg: T.net.chase, cpu: true, atk: false, pause: 450, on: (side, ok, me, op) => {
      if (side !== 'cpu' || !ok || op >= needCpu) return;
      const g = dashStep(m); SND.dash();
      teams.forEach((tm, t) => tm.forEach((q, i) => {
        const has = t === 1 && i === 0, to = q.f.root.position.clone().add(v3(0, 0, has ? g : g * rnd(.85, 1)));
        moveTo(q, to, 1000, { carry: has, linear: true, fast: true, look: v3(to.x, 0, to.z + 10) });
      }));
    } }));
  } finally { slowmo(false); raceHide(); st.cam.follow = null; }
  hideQuiz(); tickTimes('dash', base);
  game.bx = teams[1][0].f.root.position.x;
  if (win) { await tackleWin(); return 'pick'; }
  await tryAnim(1); C.gain(m, 100); return scoreTry(1);
}
// パント（ゴールから遠いとき）：1問の早押し。蹴ったほうが勝てば前進して味方がキャッチ、負ければ短いキックで相手のボール
async function netPunt(team) {
  const m = game.m, sp = ballSpot(), mine = team === 0;
  hideQuiz(); setRole(mine ? T.role.punt : T.role.cpu_kick, mine ? 'me' : 'cpu'); lamps();
  await setFormation(team, sp.x, sp.z, 600);
  focusOn(teams[team][0].f.root.position, 'behind', attDir(team));
  const w = await netDuel({ tag: mine ? T.tag.punt : T.tag.duelKick, msg: mine ? T.net.punt : T.net.puntDef, clk: 'kickLong', tie: mine }), good = w === mine;
  const g = good ? Math.round(diceIn('gain', ...C.TACTIC_NUM.kickGain) * (mine ? EG().gainMe : EG().gainCpu)) : Math.round(diceIn('gain', ...C.TACTIC_NUM.kickFail));
  const dist = Math.max(3, Math.min(g, C.toLine(m) - 5)), bounce = good && dice('bounce')() < C.CONFIG.bounceMiss;
  await puntAnim(team, dist, good && !bounce, { bounce });
  C.gain(m, dist); if (!good || bounce) C.turnover(m); updateHud();
  if (bounce) {
    if (mine) { SND.turnover(); await call(T.bounce, 'turnover', 1500, T.bounceSub); } else { SND.goalFan(); SND.applause(); await call(T.bounceMine, 'good', 1500, T.bounceMineSub); }
  } else if (good) {
    if (mine) { SND.goalFan(); SND.applause(); await call(T.kickGood(dist), 'gain big', 1100, T.kickGoodSub); } else await call(T.cpuKickLong(dist), 'gain cpu', 1100);
  } else if (mine) { SND.turnover(); await call(T.kickBad, 'turnover', 1200, T.kickBadSub); }
  else { game.stats.tackles++; SND.goalFan(); SND.applause(); await call(T.cpuKickCaught, 'good', 1200, T.cpuKickCaughtSub); }
  return 'pick';
}
// ゴールをねらうキック（goalAttempt のオンライン版）。ペナルティゴール：蹴る人だけが答える。ドロップゴール：守りも同時に答え、先に決まった数だけ正解すれば止められる（守りは1問多い）
async function netGoal(team, type) {
  const m = game.m, mine = team === 0, pg = type === 'pg', base = C.kickNeedFor(m), lim = mine ? LIM() : opLIM();
  hideQuiz(); setRole(mine ? (pg ? T.role.pg : T.role.kick) : (pg ? T.role.cpu_pg : T.role.cpu_kick), mine ? 'me' : 'cpu'); lamps(pg ? base : 0, []);
  heartStart(mine ? 80 : 92);
  if (pg) await kickSetup(team); else await dropSetup(team);
  const far = kickFar(team); let sp = [], won = true;
  if (pg) {
    await call(mine ? T.pen.pg : T.pen.cpuPg, mine ? 'combo' : 'event cpu', 1100, mine ? T.evSub.kick(base) : '');
    const marks = [];
    for (let i = 0; i < base; i++) {
      lamps(base, marks, i);
      if (mine) { game.kr = { sp, far, w: game.wind }; if (!i) rateShow(C.kickRate([1], game.wind, far)); }
      const r = mine ? await quiz('down', lim, T.tag.kick(i + 1, base), { msg: T.msg.kick(i, base), share: true }) : await netWatch(T.tag.kick(i + 1, base), lim);
      tickClock('penalty'); hideQuiz(); game.kr = null; marks.push(r.ok ? 'ok' : 'ng'); lamps(base, marks);
      if (!r.ok) { won = false; break; }
      sp.push(C.speedOf(r.time, lim)); if (mine) rateShow(C.kickRate(sp, game.wind, far));
      if (i < base - 1) { SND.select(); await call(T.combo(i + 1), 'combo', 600); }
    }
  } else {
    const needA = base + needPlus(mine ? 1 : -1), needD = base + 1 + needPlus(mine ? -1 : 1), needMe = mine ? needA : needD;
    await call(mine ? T.tac.attack.kick.call : T.role.cpu_kick, mine ? 'combo' : 'event cpu', 1100, T.net.first(needMe));
    const res = await netRace({ needMe, needCpu: mine ? needD : needA, lim: LIM(), tag: mine ? i => T.tag.kick(i + 1, needA) : T.tag.duelKick, msg: mine ? T.net.drop : T.net.dropDef, cpu: !mine, atk: mine });
    raceHide(); hideQuiz(); tickTimes('kick', base);
    won = res.win === mine; sp = mine ? res.sp : res.csp;
    if (!won) {
      await chargeDown(team); C.turnover(m); updateHud();
      if (mine) { SND.turnover(); await call(T.net.charged, 'turnover', 1300, T.lostBall); } else { game.stats.tackles++; SND.goalFan(); SND.applause(); await call(T.charge, 'good', 1300, T.chargeSub); }
      return 'pick';
    }
  }
  let how = null;
  if (won) { const rate = C.kickRate(sp, game.wind, far); rateShow(rate, !mine); await wait(500); how = kickRoll(rate); } else rateShow(0, !mine);
  await kickBall(team, won && !how, how); rateHide();
  if (won && !how) return scoreGoal(team);
  if (mine) SND.lose(); else { SND.goalFan(); SND.applause(); }
  C.kickMissed(m); updateHud();
  if (how) await kickResultCall(how, mine); else await call(mine ? T.kickMiss : T.cpuKickMiss, mine ? 'miss' : 'good', 1300, mine ? T.kickMissSub : T.cpuKickMissSub);
  return 'pick';
}

/* ── 出題（1問）。戻り値 { n, ok, time（正解した秒。不正解・時間切れは null）} ── */
async function quiz(mode, lim, tag, { cpu = false, msg = '', keep = false, tu = '', share = false, onAns = null } = {}) {   // share … オンラインで、相手にも見せる（netWatch）。onAns(正解か, 秒) … 答えてすぐ呼ぶ
  const n = game.deck.next(); game.asked.push(n);
  showQuestion(n, tag, cpu); setMsg(game.again.delete(n) ? `<b class="y">${T.revenge}</b>${EN ? ' ' : '　'}${msg}` : msg);
  $('kr-quiz').classList.remove('away');
  cheerStart(game.m.ball === 'me' ? 0 : 1);
  const nums = C.choicesFor(n, game.set); let r;
  if (share) tell(`q:${n}:${nums.join(',')}`);
  try { r = await ask(nums, n, mode, lim); } finally { cheerStop(); yomi.stop(); }
  const ok = !r.timeout && r.pick === n, S = game.stats;
  r.time = Math.min(lim, Math.round(r.time * 1000) / 1000);   // ミリ秒まで（オンラインの相手の画面と同じ計算になるように）
  if (!r.aborted) { if (share) tell(`a:${ok ? 1 : 0}:${Math.round(r.time * 1000)}:${r.pick || 0}`); if (onAns) onAns(ok, r.time); }
  if (r.aborted) { $('kr-choices').querySelectorAll('.kr-choice').forEach(b => { b.disabled = true; b.classList.add('dim'); }); return { n, ok: false, aborted: true }; }
  markChoices(n, r.pick);
  S.q++; if (ok) { S.ok++; S.times.push(r.time); S.streak++; S.best = Math.max(S.best, S.streak); } else { S.streak = 0; if (!S.missed.includes(n)) S.missed.push(n); }
  game.answers.push({ n, ok });
  if (ok) SND.ok(); else SND.ng();
  // まちがえた歌：すぐにもう一度出す・前半のおさらい用に覚えておく
  if (!ok) { game.deck.again(n); game.again.add(n); if (game.m.half === 1 && !game.missH1.includes(n)) game.missH1.push(n); }
  setMsg(ok ? `<span><b class="ok">○</b>${T.okIn(r.time.toFixed(1))}</span>` : `<span><b class="ng">×</b>${r.timeout ? tu || T.timeUp : T.wrong}${T.answerIs(ansOf(n))}<br><small>${T.again}</small></span>`);
  showPoem(n, ok);
  if (ok && S.streak % C.CONFIG.feverStreak === 0 && !game.fever) feverOn(S.streak);
  if (!keep || !ok) await wait(ok ? 1300 : keep ? 1900 : 2500);
  return { n, ok, time: ok ? r.time : null };
}
function slowmo(on) {
  const sec = $('game-section'); sec.dataset.slow = T.slow; sec.classList.toggle('slowmo', on);
  if (on) { SND.whoosh(); st.cam.fov = 8; }
}
function hideQuiz() { $('kr-quiz').classList.add('away'); ui.timer = null; hidePoem(); }
// 時計を進める（1問ごと）。前半・後半の終わりは、プレーが切れたところで処理する
function tickClock(k) { C.tick(game.m, C.CONFIG.minutes[k]); updateHud(); }

/* ── 演出 ── */
// 攻める：ボールを持つ人が dist m 走る（仲間がついていく）。最後にタックルで止められる（stop=true）
async function runCarrier(att, dist, { stop = true, fast = false, ms } = {}) {
  const m = game.m, d = attDir(att), p = teams[att][0], from = p.f.root.position.clone();
  const to = v3(clampX(from.x + rnd(-3, 3)), 0, from.z + d * dist), dur = ms || Math.max(700, dist * 85);
  moveTo(p, to, dur, { carry: true, linear: true, fast, look: v3(to.x, 0, to.z + d * 10) });
  teams[att].slice(1).forEach((q, i) => moveTo(q, q.f.root.position.clone().add(v3(rnd(-1, 1), 0, d * dist * rnd(.75, .95))), dur * rnd(.95, 1.1)));
  const tk = stop ? teams[1 - att].reduce((b, q) => (q.f.root.position.distanceTo(to) < b.f.root.position.distanceTo(to) ? q : b)) : null;
  teams[1 - att].forEach(q => { if (q !== tk) moveTo(q, q.f.root.position.clone().add(v3(rnd(-1, 1), 0, d * dist * rnd(.55, .85))), dur); });
  if (tk) moveTo(tk, to.clone().add(v3(rnd(-1.5, 1.5), 0, d * 2.2)), dur * .85, { fast: true });
  focusOn(to, null, d);
  const cam = tween(dur, q => { st.cam.focus.copy(from.clone().lerp(to, q)); });
  if (fast) { SND.dash(); speedLines(dur); }
  await cam;
  if (tk) {   // タックルで止める（どちらも倒れる）
    act(tk, 'dive', { from: tk.f.root.position.clone(), to: to.clone().add(v3(0, 0, -d * .6)), dur: 380 });
    await wait(260); SND.thud(); st.cam.shake = .25;
    act(p, 'fall', { from: to.clone(), to: to.clone().add(v3(0, 0, d * .4)), dur: 420, look: v3(to.x, 0, to.z + d * 5) });
    st.ball = { mode: 'rest', p: to.clone().add(v3(0, .17, d * .2)) };
    await wait(650);
  }
  game.bx = to.x;
  return to;
}
// ボールを奪われる（ターンオーバー）：タックルで倒れた選手のボールを、相手がスティール（ジャッカル）で奪う
// tackled：もうタックルされて倒れているとき（ランニング攻撃）。タックルをくり返さず、ボールがこぼれて拾われるところだけ
async function turnoverAnim(att, { tackled = false } = {}) {
  const d = attDir(att), p = teams[att][0], at = p.f.root.position.clone();
  const tk = teams[1 - att].reduce((b, q) => (q.f.root.position.distanceTo(at) < b.f.root.position.distanceTo(at) ? q : b));
  if (!tackled) {
    moveTo(tk, at.clone().add(v3(rnd(-.5, .5), 0, d * 1.6)), 450, { fast: true });
    await wait(420);
    act(tk, 'dive', { from: tk.f.root.position.clone(), to: at.clone().add(v3(0, 0, d * .5)), dur: 360 });
    await wait(240); SND.thud(); st.cam.shake = .4; flash(.25);
    act(p, 'fall', { from: at.clone(), to: at.clone().add(v3(0, 0, -d * .5)), dur: 420, look: v3(at.x, 0, at.z + d * 5) });
  }
  // スティール（ジャッカル）：倒れた選手のそばのボールに、守りの選手が立ったまま手をのばして奪う
  const loose = p.f.root.position.clone().add(v3(rnd(-.3, .3), .17, -d * .9)); st.ball = { mode: 'rest', p: ball.position.clone() };
  await flyBall(loose, .3, { spin: .02 });
  const pk = teams[1 - att].filter(q => q !== tk).reduce((b, q) => (q.f.root.position.distanceTo(loose) < b.f.root.position.distanceTo(loose) ? q : b));
  const over = loose.clone().setY(0).add(v3(rnd(-.2, .2), 0, -d * .55));
  moveTo(pk, over, 520, { fast: true, look: loose.clone().setY(0) }); await wait(540);
  act(pk, 'steal', { look: loose.clone().setY(0) }); SND.push(); await wait(850);
  SND.catch(); carry(pk); act(pk, 'stand', { look: v3(over.x, 0, over.z - d * 10) });
  // 奪った人を 0 番（ボールを持つ人）にする
  const tm = teams[1 - att], k = tm.indexOf(pk); [tm[0], tm[k]] = [tm[k], tm[0]];
  SND.turnover();
}
// トライ：ボールを持つ人がトライラインを越えて飛びこむ → みんなで喜ぶ → 花火
async function tryAnim(att) {
  const d = attDir(att), p = teams[att][0], from = p.f.root.position.clone(), lineZ = -d * -TRY_Z * -1;
  const goalZ = d * TRY_Z, dest = v3(clampX(from.x * .6), 0, goalZ + d * 2.5);
  const dist = Math.abs(dest.z - from.z), dur = Math.max(800, Math.min(2600, dist * 70));
  void lineZ;
  moveTo(p, dest.clone().add(v3(0, 0, -d * 1.6)), dur, { carry: true, linear: true, fast: true, look: v3(dest.x, 0, dest.z + d * 5) });
  teams[att].slice(1).forEach(q => moveTo(q, v3(clampX(q.f.root.position.x * .7), 0, goalZ - d * rnd(2, 9)), dur * rnd(1, 1.15)));
  teams[1 - att].forEach(q => moveTo(q, v3(clampX(q.f.root.position.x), 0, q.f.root.position.z + d * Math.min(dist * .7, 30)), dur * 1.1));
  focusOn(from, 'dash', d); SND.dash(); speedLines(dur);
  await tween(dur, q => { st.cam.focus.copy(from.clone().lerp(dest, q)); });
  st.cam.mode = 'try';
  act(p, 'ground', { from: p.f.root.position.clone(), to: dest.clone(), dur: 500 });
  await wait(380);
  st.ball = { mode: 'rest', p: ball.position.clone().setY(.17) };   // 両手で置いた所
  SND.thud(); st.cam.shake = .5; flash(.6);
  playFile('point') || SND.tryFan(); SND.tryFan(); SND.roar();
  await wait(350);
  teams[att].forEach(q => { if (q !== p) act(q, 'cheer', { look: v3(dest.x, 0, dest.z) }); });
  teams[1 - att].forEach(q => act(q, 'down', { look: v3(q.f.root.position.x, 0, q.f.root.position.z - d * 5) }));
  game.bx = 0; game.tryX = dest.x;
}
// キック：キッカーがティーにボールを置いて集中 → 助走して蹴る（success ならゴールポストの間を通る）
async function kickSetup(att, spot = ballSpot()) {
  const d = attDir(att), p = teams[att][0];
  setDirs(att);
  const tee = v3(spot.x, 0, spot.z), aim = v3(0, 0, d * TRY_Z), dirv = aim.clone().sub(tee).normalize();
  st.ball = { mode: 'rest', p: tee.clone().setY(.33), up: true };
  teeMesh.position.copy(tee).setY(.045); teeMesh.material.color.setHex(TEAM_COL[att]);
  moveTo(p, tee.clone().addScaledVector(dirv, -2.4), 700, { look: aim });
  teams[att].slice(1).forEach((q, i) => moveTo(q, tee.clone().addScaledVector(dirv, -8 - i).add(v3((i - 2.5) * 2.4, 0, 0)), 900, { look: aim }));
  teams[1 - att].forEach((q, i) => moveTo(q, v3((i - 3) * 2.6 + (i < 3 ? -2 : 2), 0, d * (TRY_Z + 3)), 900, { look: tee }));   // 守りはゴールラインのうしろで待つ
  focusOn(tee, 'kick', d);
  game.wind = game.forceWind || C.rollWind(dice('wind')); game.kickAtt = att; windChip();   // forceWind・forceHow はテスト用（?debug）
  await wait(950);
  act(p, 'tee', { look: aim });
  game.kick = { tee, aim, dirv, p };
  await kickInsert(p, tee, dirv);
}
// キックの前のルーティーン（インサート）：ボールのむこうの低い位置から、手を合わせて集中するキッカーに寄る。上下に黒い帯
async function kickInsert(p, tee, dirv) {
  const k = p.f.root.position, side = v3(-dirv.z, 0, dirv.x);
  const from = tee.clone().addScaledVector(dirv, 2.1).addScaledVector(side, .75).setY(.5), to = tee.clone().addScaledVector(dirv, 1.35).addScaledVector(side, .5).setY(.55);
  const look = k.clone().setY(.85);
  st.cam.ins = { pos: from.clone(), look }; cutTo('insert');
  const sec = $('game-section'); sec.classList.add('insert');
  try { await tween(2000, q => { st.cam.ins.pos.copy(from).lerp(to, easeIO(q)); }); }
  finally { sec.classList.remove('insert'); }
  cutTo('kick');
}
// ボールがゴールラインの上（z＝d×TRY_Z）を (px, py) で通る放物線の、T 秒後の着地点
function kickTarget(d, px, py, T) {
  const s0 = ball.position.clone(), zP = d * TRY_Z, over = Math.abs(zP - s0.z), f = over / (over + 10), tc = T * f, g = 9.8;
  const vy = (py - s0.y + .5 * g * tc * tc) / tc;
  return { target: v3(s0.x + (px - s0.x) / f, s0.y + vy * T - .5 * g * T * T, s0.z + (zP - s0.z) / f), tc };
}
// 風の向き（世界の x の向き：1 か -1）。dir はキッカーから見た向きで、キッカーの右は x の -d の向き
const windX = att => (game.wind ? game.wind.dir : 1) * -attDir(att);
// 3D の画面の右上：風の向きと強さ（キッカーのうしろから見た向き）
function windChip() {
  const el = $('kr-wind'), w = game.wind;
  if (!w) { el.hidden = true; return; }
  el.hidden = false; el.className = `s${w.s}`;
  el.innerHTML = w.s ? T.wind(w.s, (w.dir > 0 ? '→' : '←').repeat(w.s)) : T.windNone;
}
// ポストの上の旗：風下へなびく（無風ならたれる）
function stepFlags(now) {
  const w = game && game.wind, s = w ? w.s : 1, wx = w ? windX(game.kickAtt || 0) : 1;
  const droop = [-1.35, -.75, -.35, -.08][s], amp = [.04, .12, .2, .3][s], sp = [.6, 1.4, 2.2, 3.2][s];
  windFlags.forEach((g, i) => {
    g.rotation.set(Math.sin(now / 1000 * sp * 3 + i) * amp, (wx > 0 ? 0 : Math.PI) + Math.sin(now / 1000 * sp * 2.1 + i * 1.7) * amp, droop);
  });
}
// how：success が false のときの外れ方（'wind'・'post'。なければふつうのミス）
// キックのとき（あなたもライオンも）：心臓の鼓動を鳴らす。答えるのに時間がかかるほど速くなる（updateTimer で heartBpm を上げる）
// 音は sound/heartbeat.mp3 を止めるまでくり返す（読み込み前だけ合成の音）。速さは再生の速さで上げる（80→1倍、150→1.3倍）
let heartT = 0, heartBpm = 0, heartSrc = null;
const heartRate = () => 1 + Math.max(0, heartBpm - 80) / 70 * .3;
function heartStart(bpm = 80) {
  heartBpm = bpm; if (heartT || heartSrc) return;
  if (soundOn() && fileBuf.heart) {
    const s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = fileBuf.heart; s.loop = true; s.playbackRate.value = heartRate(); g.gain.value = FILE_SND.heart[1];
    s.connect(g); g.connect(master); s.start(0, .2); heartSrc = { s, g };
    return;
  }
  const loop = () => { if (!heartBpm) { heartT = 0; return; } SND.heart(); heartT = setTimeout(loop, 60000 / heartBpm); };
  loop();
}
function heartStop() {
  heartBpm = 0; clearTimeout(heartT); heartT = 0;
  if (heartSrc) { const { s, g } = heartSrc, t = ac.currentTime; heartSrc = null; g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + .12); s.stop(t + .14); }   // ぷつっと切れないように少し小さくしてから止める
}
async function kickBall(att, success, how = null) {
  heartStop();
  const d = attDir(att), k = game.kick, p = k.p, w = game.wind || { s: 0, dir: 1 }, wx = windX(att);
  if (k.drop) {                                                   // ドロップキック：手から落としたボールが地面ではずむ瞬間に蹴る
    moveTo(p, k.tee.clone().addScaledVector(k.dirv, -.55), 350, { carry: true, look: k.aim }); await wait(360);
    st.ball = { mode: 'rest', p: ball.position.clone() }; act(p, 'kick', { dur: 360, look: k.aim });
    await flyBall(k.tee.clone().setY(.16), .17);
  } else {
    moveTo(p, k.tee.clone().addScaledVector(k.dirv, -.6).add(v3(-.25, 0, 0)), 520, { look: k.aim });
    await wait(520);
    act(p, 'kick', { dur: 360, look: k.aim }); await wait(170);
  }
  SND.kick(); st.cam.shake = .15; flash(.15);
  const far = Math.abs(d * TRY_Z - k.tee.z), T = Math.min(2.6, 1.5 + far / 40), zP = d * TRY_Z;
  const side = how && how !== 'pull' ? wx : (Math.random() < .5 ? -1 : 1);
  const px = success ? rnd(-1, 1) * (w.s >= 2 ? .6 : 1) : how === 'post' ? wx * (POST_HALF - .12) : side * (POST_HALF + rnd(how === 'wind' ? .5 : .9, how === 'wind' ? 1.8 : 2.6));
  const py = success ? rnd(4.5, 7) : how === 'post' ? rnd(3.8, 6.5) : rnd(3.6, 6);
  const ax = wx * w.s * 1.1;                                       // 風で横に流される（m/s²）。ゴールラインの所で px になるよう、はじめは風上へねらう
  const { tc } = kickTarget(d, px, py, T);
  const { target } = kickTarget(d, px - .5 * ax * tc * tc, py, T);
  let fly = flyBall(target, T, { spin: .02, ax });
  if (!k.drop) st.ball.tee = true;                                 // ティーは蹴ったあとも地面に残す
  game.kickAtt = att;
  cutTo('ball');                                                   // ボールのうしろから追いかける
  await wait(tc * 1000 * .55);
  focusOn(v3(px, 0, zP), null, d); cutTo('posts');                 // ゴールポストのうしろから、飛んでくるボールを
  await wait(tc * 1000 * .45);
  let rest = v3(target.x + .5 * ax * T * T, .17, target.z + d * 3);
  if (success) { flash(.55); SND.goalFan(); SND.roar(); st.cam.shake = .2; if (att === 0) SND.applause(); }   // ポストの間を通った瞬間
  else if (how === 'post') {                                       // ポストに当たって、はね返る
    SND.post(); st.cam.shake = .3; flash(.2);
    rest = v3(px + wx * rnd(1, 3), .17, zP - d * rnd(3, 7));
    fly = flyBall(rest, 1.1, { spin: -.03, bounce: true });
  } else SND.ng();
  await fly;
  st.ball = { mode: 'rest', p: rest };
  game.wind = null; windChip();
}
// キックの成功率のバー（画面の左上、風の下）。cpu … ライオンの成功率
// 答えている間（あなたのキックの問題）は、問題パネルの中に大きく出す。最初の成功率（rateMax）を薄く残して、下がっていくのが見えるように
let rateMax = 0;
function rateShow(v, cpu = false) {
  const el = $('kr-kickrate'), pc = Math.round(v * 100), q = $('kr-qrate'), inQuiz = !cpu && !!asking && !!game.kr;
  q.hidden = !inQuiz;
  if (inQuiz) {
    rateMax = Math.max(rateMax, v);
    q.querySelector('.lb').textContent = T.rateNow; q.style.setProperty('--p', v); q.style.setProperty('--m', rateMax);
    q.querySelector('b').textContent = `${pc}%`; q.dataset.lv = pc >= 70 ? 'hi' : pc >= 45 ? 'mid' : 'lo';
    el.hidden = true; return;
  }
  el.hidden = false; el.classList.toggle('cpu', cpu);
  el.querySelector('.lb').textContent = cpu ? T.rateCpu : T.rate;
  el.style.setProperty('--p', v); el.querySelector('b').textContent = `${pc}%`;
  el.dataset.lv = pc >= 70 ? 'hi' : pc >= 45 ? 'mid' : 'lo';
}
function rateHide() { heartStop(); $('kr-kickrate').hidden = true; $('kr-qrate').hidden = true; rateMax = 0; game.kr = null; }
// 成功率で蹴った結果：null（入る）か、外れ方（'post' ポストに当たる・'wind' 風に流される・'pull' それる）。forceHow はテスト用（?debug）
function kickRoll(rate) {
  if (game.forceHow !== undefined) return game.forceHow;
  if (dice('roll')() < rate) return null;
  const w = game.wind || { s: 0 };
  return w.s >= 2 && dice('post')() < C.CONFIG.wind.postHit ? 'post' : w.s >= 1 ? 'wind' : 'pull';
}
const kickFar = att => Math.abs(attDir(att) * TRY_Z - game.kick.tee.z);
// ライオンの成功率：ライオンが答える速さ（難易度の cpu.min〜max 秒）で決まる。バーが伸びて見える
async function cpuRate(att, n = 1) {
  const prof = PROF(), sp = Array.from({ length: n }, () => C.speedOf(rnd(prof.min, prof.max), LIM()));
  const v = C.kickRate(sp, game.wind, kickFar(att));
  await tween(900, q => rateShow(v * easeIO(q), true)); rateShow(v, true);
  await wait(500);
  return v;
}
// ドロップゴールの準備：プレー中なので、ボールを持った選手がそのまま少しうしろで構える（ティーなし）
async function dropSetup(att) {
  const d = attDir(att), sp = ballSpot();
  await setFormation(att, sp.x, sp.z, 600);
  const p = teams[att][0], spot = v3(clampX(sp.x), 0, sp.z - d * 3), aim = v3(0, 0, d * TRY_Z), dirv = aim.clone().sub(spot).normalize();
  moveTo(p, spot.clone().addScaledVector(dirv, -1.2), 500, { carry: true, look: aim });
  focusOn(spot, 'kick', d);
  game.wind = game.forceWind || C.rollWind(dice('wind')); game.kickAtt = att; windChip();
  game.kick = { tee: spot, aim, dirv, p, drop: true };
  await wait(650);
}
// チャージダウン：守りが飛びこんで、蹴ったボールを体で止める → こぼれたボールを拾う
async function chargeDown(att) {
  heartStop();
  const k = game.kick, p = k.p, d = attDir(att), at = k.tee.clone().addScaledVector(k.dirv, 1.4);
  const df = teams[1 - att].reduce((b, q) => (q.f.root.position.distanceTo(at) < b.f.root.position.distanceTo(at) ? q : b));
  moveTo(df, at, 650, { fast: true, look: p.f.root.position.clone() });
  moveTo(p, k.tee.clone().addScaledVector(k.dirv, -.55), 350, { carry: true, look: k.aim }); await wait(360);
  st.ball = { mode: 'rest', p: ball.position.clone() }; act(p, 'kick', { dur: 360, look: k.aim });
  await flyBall(k.tee.clone().setY(.16), .17);
  SND.kick();
  await flyBall(at.clone().setY(1.1), .22, { spin: .05 });
  SND.thud(); st.cam.shake = .3; flash(.25);
  const drop = at.clone().add(v3(rnd(-1, 1), .17, -d * 2.2));
  await flyBall(drop, .6, { spin: .06, bounce: true });
  moveTo(df, drop.clone().setY(0), 450, { fast: true }); await wait(460); SND.catch(); carry(df);
  const tm = teams[1 - att], i = tm.indexOf(df); [tm[0], tm[i]] = [tm[i], tm[0]];
  game.bx = drop.x; game.wind = null; windChip(); rateHide();
}
// ゴールをねらうキック（type 'pg' ペナルティゴール：ティーとルーティーン／'dg' ドロップゴール：プレー中）。
// あなた：距離で決まる問題数を連続正解（まちがえたら失敗）。答えが速いほど成功率が上がる（バーで見せる）。
// ライオン：ペナルティゴールは止められない。ドロップゴールは、先に正解すればチャージダウン
async function goalAttempt(team, type) {
  if (NET()) return netGoal(team, type);
  const m = game.m, mine = team === 0, pg = type === 'pg', need = C.kickNeedFor(m);
  hideQuiz(); setRole(mine ? (pg ? T.role.pg : T.role.kick) : (pg ? T.role.cpu_pg : T.role.cpu_kick), mine ? 'me' : 'cpu'); lamps(mine ? need : 0, []);
  heartStart(mine ? 80 : 92);   // ライオンのキックでも、ドキドキ
  if (pg) await kickSetup(team); else { await dropSetup(team); await tip('dg'); }
  let rate = 0;
  if (mine) {
    await call(pg ? T.pen.pg : T.tac.attack.kick.call, 'combo', 1000, T.evSub.kick(need));
    game.kr = { sp: [], far: kickFar(0), w: game.wind }; rateShow(C.kickRate([1], game.wind, game.kr.far));
    const marks = [];
    for (let i = 0; i < need; i++) {
      lamps(need, marks, i);
      const r = await quiz('down', LIM(), T.tag.kick(i + 1, need), { msg: T.msg.kick(i, need) });
      tickClock(pg ? 'penalty' : 'kick'); hideQuiz();
      marks.push(r.ok ? 'ok' : 'ng'); lamps(need, marks);
      if (!r.ok) {
        game.kr = null; rateShow(0);
        await kickBall(0, false); SND.lose(); rateHide();
        C.kickMissed(m); updateHud();
        await call(T.kickMiss, 'miss', 1300, T.kickMissSub);
        return 'pick';
      }
      game.kr.sp.push(C.speedOf(r.time, LIM()));
      rate = C.kickRate(game.kr.sp, game.wind, game.kr.far); rateShow(rate);
      if (i < need - 1) { SND.select(); await call(T.combo(i + 1), 'combo', 600); }
    }
    game.kr = null;
  } else {
    if (!pg) {
      const w = await duel('cpuKick');
      if (w) { await chargeDown(1); C.turnover(m); updateHud(); game.stats.tackles++; SND.goalFan(); SND.applause(); await call(T.charge, 'good', 1300, T.chargeSub); return 'pick'; }
    } else { await call(T.pen.cpuPg, 'event cpu', 1100); tickClock('penalty'); }
    rate = await cpuRate(1, need);
  }
  const how = kickRoll(rate);
  await kickBall(team, !how, how); rateHide();
  if (how) { if (mine) SND.lose(); else { SND.goalFan(); SND.applause(); } C.kickMissed(m); updateHud(); await kickResultCall(how, mine); return 'pick'; }
  return scoreGoal(team);
}
// ペナルティ：ゴールに近ければペナルティゴール、遠ければタッチキック（ラインアウトはペナルティを得たチームのボール）
async function touchKick(P) {
  const m = game.m, mine = P === 0, sp = ballSpot(), d = attDir(P);
  hideQuiz(); setRole(T.role.touch, mine ? 'me' : 'cpu'); lamps(mine ? 1 : 0, []);
  await setFormation(P, sp.x, sp.z, 600);
  focusOn(teams[P][0].f.root.position, 'behind', d);
  await tip('touch');
  let dist, ok = true;
  if (mine) {
    await call(T.pen.touch, 'event', 1600, T.pen.touchWhy);   // なぜタッチキックなのか（ゴールまで遠い）をひとことで
    const r = await quiz('down', LIM(), T.tag.touch, { msg: `<span>${T.pen.touchSub}</span>`, share: true });
    tickClock('penalty'); hideQuiz(); lamps(1, [r.ok ? 'ok' : 'ng']); ok = r.ok;
    const [a, b] = C.TACTIC_NUM.touchGain;
    dist = ok ? Math.round(a + (b - a) * C.speedOf(r.time, LIM())) : Math.round(diceIn('touch', ...C.TACTIC_NUM.touchFail));   // 速く答えるほど遠くへ
  } else if (NET()) {
    await call(T.pen.touch, 'event cpu', 1600, T.pen.touchWhy);
    const r = await netWatch(T.tag.touch, opLIM()), [a, b] = C.TACTIC_NUM.touchGain;
    tickClock('penalty'); hideQuiz(); ok = r.ok;
    dist = ok ? Math.round(a + (b - a) * C.speedOf(r.time, opLIM())) : Math.round(diceIn('touch', ...C.TACTIC_NUM.touchFail));
  } else { await call(T.pen.touch, 'event cpu', 1600, T.pen.touchWhy); tickClock('penalty'); dist = Math.round(rnd(...C.TACTIC_NUM.touchGain)); }
  dist = Math.max(3, Math.min(dist, C.toLine(m) - 5));
  if (!ok) { await puntAnim(P, dist, false); C.gain(m, dist); C.turnover(m); updateHud(); if (!mine) { SND.goalFan(); SND.applause(); await call(T.net.touchBad, 'good', 1300, T.cpuKickCaughtSub); return 'pick'; } SND.turnover(); await call(T.pen.touchBad, 'turnover', 1300, T.pen.touchBadSub); return 'pick'; }
  await touchAnim(P, dist); C.gain(m, dist); updateHud();
  if (mine) { SND.goalFan(); SND.applause(); await call(T.pen.touchOk(dist), 'gain big', 1300, T.pen.touchOkSub); }
  else await call(T.pen.cpuTouch(dist), 'gain cpu', 1300, T.pen.cpuTouchSub);
  return 'pick';
}
// タッチキック：ボールをタッチラインの外へ蹴り出す → みんながラインアウトへ集まる
async function touchAnim(att, dist) {
  const d = attDir(att), p = teams[att][0], from = p.f.root.position.clone(), side = from.x >= 0 ? 1 : -1;
  const land = v3(side * (HALF_W + 4), .3, Math.max(-TRY_Z + 6, Math.min(TRY_Z - 6, from.z + d * dist)));
  act(p, 'kick', { dur: 360, look: land }); await wait(170); SND.kick(); st.cam.shake = .15;
  const fly = flyBall(land, 2.1, { spin: .03 }); st.cam.dir = d; cutTo('ball');
  await wait(1000); focusOn(land, 'tv', d); await fly;
  st.ball = { mode: 'rest', p: land.clone().setY(.17) };
  teams.forEach(tm => tm.forEach(q => moveTo(q, v3(side * (HALF_W - rnd(3, 14)), 0, land.z + rnd(-6, 6)), 1600)));
  await wait(900);
  game.bx = side * (HALF_W - 8);
}
// キックの結果を言う（how は kickRoll の結果）。mine … あなたが蹴った
async function kickResultCall(how, mine) {
  if (how === 'post') await call(mine ? T.postHit : T.cpuPostHit, mine ? 'miss' : 'good', 1400, mine ? T.postHitSub : T.cpuKickMissSub);
  else if (how === 'wind') await call(mine ? T.windMiss : T.cpuWindMiss, mine ? 'miss' : 'good', 1400, mine ? T.windMissSub : T.cpuKickMissSub);
  else if (how === 'pull') await call(mine ? T.pull : T.cpuKickMiss, mine ? 'miss' : 'good', 1300, mine ? T.pullSub : T.cpuKickMissSub);
}

/* ── キック攻撃（遠くへ蹴る）：蹴る → ボールを追いかける → ours ならあなた（att）のチーム、でなければ相手がキャッチ ── */
async function puntAnim(att, dist, ours, { bounce = false } = {}) {
  const d = attDir(att), p = teams[att][0], from = p.f.root.position.clone();
  const land0 = v3(clampX(from.x + rnd(-12, 12)), 0, Math.max(-TRY_Z + 3, Math.min(TRY_Z - 3, from.z + d * dist)));
  const land = bounce ? v3(clampX(land0.x + (Math.random() < .5 ? -1 : 1) * rnd(3, 6)), 0, land0.z - d * rnd(1, 3)) : land0;   // bounce … 地面ではねて横へ（楕円のボール）
  const T2 = Math.min(3.2, 2.2 + dist / 40), catchT = ours ? att : 1 - att;   // 高く蹴り上げる（パント）
  act(p, 'kick', { dur: 360, look: v3(from.x, 0, from.z + d * 10) }); await wait(170);
  SND.kick(); st.cam.shake = .15; flash(.12);
  const rc = teams[catchT].filter(q => q !== p).reduce((b, q) => (q.f.root.position.distanceTo(land) < b.f.root.position.distanceTo(land) ? q : b));
  moveTo(rc, land.clone().add(v3(0, 0, -d * .3)), T2 * 950, { fast: true, look: from });
  teams.forEach(tm => tm.forEach(q => { if (q !== rc && q !== p) moveTo(q, land.clone().add(v3(rnd(-9, 9), 0, -d * rnd(2, 10))), T2 * 1000 * rnd(.9, 1.1)); }));
  const T1 = bounce ? T2 - .7 : T2;
  const fly = flyBall(bounce ? land0.clone().setY(.17) : land.clone().setY(1.2), T1, { spin: .03 });
  st.cam.dir = d; cutTo('ball');
  await wait(T1 * 500); focusOn(land, 'tv', d);
  await fly;
  if (bounce) { SND.thud(); await flyBall(land.clone().setY(.9), .7, { spin: -.09 }); }
  SND.catch(); carry(rc);
  if (!bounce) { act(rc, 'cheer', { look: from }); await wait(360); act(rc, 'stand', { look: from }); }   // 高いボールをジャンプしてキャッチ
  const tm = teams[catchT], k = tm.indexOf(rc); [tm[0], tm[k]] = [tm[k], tm[0]];
  game.bx = land.x;
  await wait(300);
}

/* ── ゾーン（連続正解）：次のプレーは作戦の相性に関係なく有利 ── */
function feverOn(k) {
  game.fever = true; SND.goalFan(); flash(.25);
  $('game-section').classList.add('fever-ready');
  const b = $('kr-feverpop'); b.innerHTML = `<b>${T.fever}</b><small>${T.feverSub(k)}</small>`; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
}
function feverClear() { $('game-section').classList.remove('fever-ready', 'fever'); $('kr-feverpop').classList.remove('on'); }
/* ── ラストスパート（後半の残り10分）：トライの点がふえる ── */
async function spurtCheck() {
  const m = game.m;
  if (game.spurt || !C.inSpurt(m)) return;
  game.spurt = true; $('game-section').classList.add('spurt');
  SND.alarm(0); SND.alarm(3); SND.roar();
  await call(T.spurt, 'event', 1700, T.spurtSub(C.tryPoints(m)));
}

/* ── 作戦を選ぶ画面（大きなカード）と、選んだ作戦を見せる画面（あなた VS ライオン） ── */
let tacWait = null;
function chooseTactic(kind, { near = false, toGo = 0 } = {}) {
  const el = $('kr-tac'), list = T.tac[kind], keys = Object.keys(list), box = $('kr-tac-cards'), go = $('kr-tac-go');
  el.dataset.kind = kind;
  $('kr-tac-title').textContent = kind === 'attack' ? T.tac.titleAtk : T.tac.titleDef;
  $('kr-tac-sub').innerHTML = game.fever ? `<b class="fv">${T.tac.feverBanner}</b>` : kind === 'attack' ? T.tac.subAtk : T.tac.subDef(toGo);
  box.innerHTML = ''; go.disabled = true; go.textContent = T.tac.pickFirst;
  let sel = null;
  const choose = k => {
    sel = k; SND.select();
    box.querySelectorAll('.kr-tac-card').forEach(c => { const on = c.dataset.k === k; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on)); });
    go.disabled = false; go.textContent = T.tac.go;
  };
  keys.forEach((k, i) => {
    const t = list[k], b = document.createElement('button'), dm = Math.round(C.toLine(game.m)), desc = k === 'kick' && NET() ? (near ? T.net.descDrop(C.kickNeedFor(game.m), dm) : T.net.descKick) : k === 'kick' && near ? t.descNear(C.kickNeedFor(game.m), dm) : typeof t.desc === 'function' ? t.desc(C.dashNeedFor(game.m), dm) : t.desc;
    b.type = 'button'; b.className = 'kr-tac-card'; b.dataset.k = k; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
    const h = C.HANDS[kind][k], other = kind === 'attack' ? 'defense' : 'attack', rel = r => Object.keys(T.tac[other]).filter(o => C.janken(h, C.HANDS[other][o]) === r).map(o => `${T.tac[other][o].name}${EN ? ' (' : '（'}${T.tac.handIcon[C.HANDS[other][o]]}${EN ? ')' : '）'}<small class="why">${kind === 'attack' ? T.tac.why[k][o] : T.tac.why[o][k]}</small>`).join('');
    b.innerHTML = `<span class="no">${i + 1}</span><span class="hd" aria-label="${T.tac.handName[h]}">${T.tac.handIcon[h]}<small>${T.tac.handName[h]}</small></span><canvas aria-hidden="true"></canvas><span class="tx"><b class="nm">${t.name}</b>${t.stars ? `<span class="st">${T.tac.stars} ${'★'.repeat(t.stars)}${'☆'.repeat(3 - t.stars)}</span>` : ''}<span class="ds">${desc}</span><span class="gd">${T.tac.win(rel(1))}</span><span class="tie">${T.tac.tie(rel(0))}</span><span class="bd">${T.tac.lose(rel(-1))}</span></span>`;
    tacArt(b.querySelector('canvas'), k, { near });
    b.addEventListener('click', () => choose(k));
    box.appendChild(b);
  });
  el.classList.remove('hidden'); el.querySelector('.kr-tac-in').scrollTop = 0;
  return new Promise((res, rej) => {
    let iv = 0;
    if (NET()) {   // オンライン：時間を過ぎたら、選んでいた作戦（なければおまかせ）で決まる
      const t0 = gnow(), el2 = document.createElement('b'); el2.className = 'kr-tac-left'; el2.textContent = T.net.left(PICK_SEC); $('kr-tac-sub').appendChild(el2);
      iv = setInterval(() => {
        if (!tacWait) { clearInterval(iv); return; }
        const left = PICK_SEC - (gnow() - t0) / 1000;
        el2.textContent = T.net.left(Math.max(0, Math.ceil(left))); el2.classList.toggle('hurry', left < 6);
        if (left <= 0) { if (!sel) choose(keys[Math.floor(Math.random() * keys.length)]); tacWait.go(); }
      }, 200);
    }
    tacWait = { keys, choose, rej, go: () => { if (!sel) return; tacWait = null; clearInterval(iv); el.classList.add('hidden'); SND.whistle(); res(sel); } };
  });
}
function cancelTactic() { closeReview(true); feverClear(); $('game-section').classList.remove('spurt'); $('kr-tac').classList.add('hidden'); $('kr-vs').className = ''; if (tacWait) { const w = tacWait; tacWait = null; w.rej(CANCEL); } }
$('kr-tac-go').addEventListener('click', () => { if (tacWait) tacWait.go(); });
const tacName = (k, kind) => T.tac[kind][k].name;
// 両方の作戦を、カードをめくって見せる → 読み合いの結果（有利・不利。ゾーンなら必ず有利）。選手の並びも作戦に合わせて動く
async function revealTactics() {
  const t = game.tac, mine = t.mine, e = String(t.edge), side = mine ? 'atk' : 'def';
  const myK = mine ? t.atk : t.def, cpuK = mine ? t.def : t.atk, myKind = mine ? 'attack' : 'defense', cpuKind = mine ? 'defense' : 'attack';
  const el = $('kr-vs');
  const card = (cls, who, k, kind) => { const h = C.HANDS[kind][k]; return `<div class="side ${cls}"><span class="who">${who}</span><div class="fc"><div class="fr"><span class="hd">${T.tac.handIcon[h]}<small>${T.tac.handName[h]}</small></span><canvas aria-hidden="true"></canvas><b>${tacName(k, kind)}</b></div><div class="bk" aria-hidden="true">?</div></div></div>`; };
  const big = t.opFever ? T.net.opFever : t.fever ? T.tac.edge.fever : T.tac.edge[side][e], sub = t.opFever ? T.net.opFeverSub : t.fever ? T.tac.edgeSub.fever : T.tac.edgeSub[side][e];
  const why = T.tac.why[t.atk][t.def];
  el.innerHTML = `${card('me', `🐼 ${T.tac.you}`, myK, myKind)}<div class="mid">VS</div>${card('cpu', `🦁 ${T.tac.lions}`, cpuK, cpuKind)}<p class="edge">${big}<small>${sub}</small><small class="why">💡 ${why}</small></p>`;
  const cvs = el.querySelectorAll('canvas'); tacArt(cvs[0], myK); tacArt(cvs[1], cpuK, { swap: true });
  const res = t.edge > 0 || t.fever ? 'ep' : t.edge < 0 ? 'em' : 'ez';
  el.className = 'on';
  const sp = ballSpot(); setFormation(mine ? 0 : 1, sp.x, sp.z, 900);
  await wait(450); el.classList.add('f1'); SND.select();
  await wait(750); el.classList.add('f2'); SND.whoosh();
  await wait(450); el.classList.add('res', res, ...(t.fever ? ['fv'] : [])); flash(t.edge > 0 ? .25 : .1);
  if (t.edge > 0 || t.fever) SND.goalFan(); else if (t.edge < 0) SND.turnover(); else SND.select();
  if (t.fever) $('game-section').classList.replace('fever-ready', 'fever');
  tacChip();
  await wait(1700);
  el.className = '';
  await call(mine ? T.tac.attack[t.atk].call : T.tac.defense[t.def].call, mine ? 'event' : 'event cpu', 1000, T.tac.cpuIs(tacName(cpuK, cpuKind)));
}
// 3D の画面の左上：いまの作戦（あなた × ライオン）と、有利・不利
function tacChip() {
  const el = $('kr-tacinfo'), t = game.tac;
  if (!t) { el.hidden = true; return; }
  const my = t.mine ? tacName(t.atk, 'attack') : tacName(t.def, 'defense'), cpu = t.mine ? tacName(t.def, 'defense') : tacName(t.atk, 'attack');
  el.hidden = false; el.className = t.fever ? 'ep fv' : t.edge > 0 ? 'ep' : t.edge < 0 ? 'em' : 'ez';
  el.innerHTML = `${T.tac.chip(my, cpu)} <b>${t.fever ? T.tac.short.fever : T.tac.short[String(t.edge)]}</b>`;
}
// ハーフタイム：前半にまちがえた歌をおさらい（「後半へ！」で閉じる）。まちがいがなければ、ほめて次へ
let reviewWait = null;
function reviewHalf() {
  const list = game.missH1.slice(-8);
  if (!list.length) return call(T.reviewNone, 'good', 1400);
  $('kr-review-title').textContent = T.review; $('kr-review').querySelector('.sub').textContent = T.reviewSub; $('kr-review-go').textContent = T.reviewGo;
  $('kr-review-list').innerHTML = list.map(n => `<li>${poemHTML(n)}</li>`).join(''); fillTori($('kr-review-list'));
  $('kr-review').classList.remove('hidden'); $('kr-review').querySelector('.kr-review-in').scrollTop = 0;
  return new Promise((res, rej) => { reviewWait = { res, rej }; });
}
function closeReview(cancel) {
  $('kr-review').classList.add('hidden');
  if (!reviewWait) return; const w = reviewWait; reviewWait = null;
  if (cancel) w.rej(CANCEL); else { SND.whistle(); w.res(); }
}
$('kr-review-go').addEventListener('click', () => closeReview(false));

/* 作戦の絵（作戦ボードのような図）：緑のフィールドに、パンダとライオンのコマ・ボール・動きの矢印。
   攻めるチームは右へ進む。攻撃の作戦はパンダが攻めてライオンが守る、守備の作戦はパンダが守る。swap でチームを入れかえる（ライオンの作戦のカード）。
   キャンバスは 240×150 の座標で描き、くっきり見えるように画面の解像度に合わせて大きく描く */
function tacArt(cv, key, { near = false, swap = false } = {}) {
  const W = 240, H = 150, S = Math.min(4, Math.max(2, Math.ceil(window.devicePixelRatio || 1) * 2));
  cv.width = W * S; cv.height = H * S;
  const g = cv.getContext('2d'); g.setTransform(S, 0, 0, S, 0, 0); g.lineCap = 'round'; g.lineJoin = 'round';
  // フィールド：芝の刈り目・トライライン（右）
  for (let x = 0; x < W; x += 30) { g.fillStyle = (x / 30) % 2 ? '#3f9a44' : '#47a64c'; g.fillRect(x, 0, 30, H); }
  g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(224, 0, 16, H);
  g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(223, 0, 2, H);
  const isDef = key in T.tac.defense;
  let A = isDef ? 1 : 0; if (swap) A = 1 - A;   // 攻めるチーム（右へ進む）
  const Dt = 1 - A;
  const circle = (x, y, r, fill, stroke, lw = 1.5) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
  const ellipse = (x, y, rx, ry, rot, fill) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
  // コマ：ユニフォームの色の体 ＋ 顔（パンダ・ライオン）
  const token = (x, y, t, r = 10) => {
    ellipse(x + 1, y + r * 1.25, r * .95, r * .45, 0, 'rgba(0,0,0,.25)');
    ellipse(x, y + r * .95, r * .85, r * .6, 0, TEAM_CSS[t]);
    if (t === 0) {   // パンダ
      circle(x - r * .68, y - r * .68, r * .38, '#222'); circle(x + r * .68, y - r * .68, r * .38, '#222');
      circle(x, y, r, '#fff', '#333', 1.2);
      ellipse(x - r * .38, y - r * .02, r * .2, r * .3, .5, '#222'); ellipse(x + r * .38, y - r * .02, r * .2, r * .3, -.5, '#222');
      circle(x - r * .36, y - r * .08, r * .08, '#fff'); circle(x + r * .36, y - r * .08, r * .08, '#fff');
      ellipse(x, y + r * .38, r * .14, r * .1, 0, '#222');
    } else {         // ライオン
      for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; circle(x + Math.cos(a) * r * 1.02, y + Math.sin(a) * r * 1.02, r * .38, '#b4561c'); }
      circle(x, y, r * .9, '#f6b94a', '#9a4a17', 1);
      circle(x - r * .32, y - r * .12, r * .1, '#222'); circle(x + r * .32, y - r * .12, r * .1, '#222');
      ellipse(x, y + r * .28, r * .17, r * .12, 0, '#6b3a1a');
    }
  };
  const ball = (x, y) => { ellipse(x, y, 6.5, 4.3, -.35, '#8a4b1f'); g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - 2.5, y + .8); g.lineTo(x + 2.5, y - .8); g.stroke(); };
  // 矢印（白・ふちどりつき）。pts は通る点。dash で点線
  const arrow = (pts, { color = '#fff', dash = false, w = 3 } = {}) => {
    const path = () => { g.beginPath(); g.moveTo(...pts[0]); if (pts.length === 3) g.quadraticCurveTo(...pts[1], ...pts[2]); else pts.slice(1).forEach(q => g.lineTo(...q)); };
    g.setLineDash(dash ? [6, 6] : []);
    path(); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = w + 2.5; g.stroke();
    path(); g.strokeStyle = color; g.lineWidth = w; g.stroke(); g.setLineDash([]);
    const [px, py] = pts[pts.length - 2], [ex, ey] = pts[pts.length - 1], a = Math.atan2(ey - py, ex - px), L = 9;
    g.beginPath(); g.moveTo(ex + Math.cos(a) * 3, ey + Math.sin(a) * 3);
    g.lineTo(ex - Math.cos(a - .5) * L, ey - Math.sin(a - .5) * L); g.lineTo(ex - Math.cos(a + .5) * L, ey - Math.sin(a + .5) * L); g.closePath();
    g.fillStyle = color; g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1.5; g.stroke(); g.fill();
  };
  // 止めるマーク（赤い丸に白い横棒）
  const stop = (x, y) => { circle(x, y, 9, '#d32f2f', '#fff', 2); g.fillStyle = '#fff'; g.fillRect(x - 5, y - 1.6, 10, 3.2); };
  const posts = x => { g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x - 9, 12); g.lineTo(x - 9, 128); g.moveTo(x + 9, 12); g.lineTo(x + 9, 128); g.moveTo(x - 9, 82); g.lineTo(x + 9, 82); g.stroke(); };
  switch (key) {
    case 'scrum':
      arrow([[40, 134], [150, 134]], { color: '#ffd23f', w: 5 });
      [[78, 62], [78, 88], [100, 48], [100, 75], [100, 102]].forEach(([x, y]) => token(x, y, A));
      [[162, 62], [162, 88], [140, 48], [140, 75], [140, 102]].forEach(([x, y]) => token(x, y, Dt));
      ball(120, 118); break;
    case 'run':
      token(160, 40, Dt); token(176, 104, Dt);
      arrow([[30, 104], [120, 120], [212, 64]]);
      token(96, 104, A); ball(108, 112); break;
    case 'kick':
      if (near) { posts(214); arrow([[52, 112], [140, -10], [212, 60]], { dash: true }); ball(212, 58); token(38, 106, A); }
      else { arrow([[52, 108], [130, -20], [202, 104]], { dash: true }); ball(202, 106); token(38, 104, A); token(214, 80, Dt); }
      break;
    case 'pack':
      [[140, 50], [140, 100], [158, 38], [158, 75], [158, 112], [178, 56], [178, 94]].forEach(([x, y]) => token(x, y, Dt));
      token(54, 75, A); ball(66, 84); arrow([[72, 75], [114, 75]]); stop(124, 75); break;
    case 'tackle':
      arrow([[30, 112], [80, 112], [110, 84]]); token(120, 76, A); ball(131, 84);
      token(184, 40, Dt); token(186, 116, Dt); arrow([[172, 46], [140, 66]]); arrow([[174, 110], [142, 90]]); stop(152, 78); break;
    case 'kickwatch':
      [[104, 62], [104, 94], [104, 126]].forEach(([x, y]) => token(x, y, Dt));
      token(34, 108, A); arrow([[48, 102], [120, -24], [184, 96]], { dash: true }); ball(186, 98);
      token(204, 50, Dt); token(206, 104, Dt); stop(170, 108); break;
  }
}

/* ── 試合（ステートマシン） ── */
const STATES = {
  // キックオフ：ボールを持たないチームが真ん中から蹴り、受けるチームがとって始める
  // キックオフ：蹴るチーム（点を取られたチーム。試合・後半の始めは m.ball でないほう）がハーフウェイラインからドロップキック。
  // 落ちてくるボールを早押しで競り合い、先に正解したほうがキャッチする
  async kickoff() {
    const m = game.m;
    if (m.clock >= C.CONFIG.matchMinutes) return 'fulltime';
    if (!m.halfDone && m.clock >= C.CONFIG.halfMinutes) return 'halftime';
    const kickT = game.kickT != null ? game.kickT : (m.ball === 'me' ? 1 : 0), recv = 1 - kickT, d = attDir(recv);
    game.kickT = null; game.tac = null; tacChip();
    hideQuiz(); showQuestion(null); renderChoices([]); setMsg(''); lamps();
    setRole(T.role.kickoff, 'none'); updateHud();
    setDirs(recv); game.bx = 0;
    // 蹴るチームは真ん中、受けるチームは自陣に広がる
    teams[kickT].forEach((p, i) => { p.f.root.position.set((i - 3) * 6, 0, d * rnd(2, 4)); act(p, 'stand', { look: v3(p.f.root.position.x, 0, p.f.root.position.z - d * 10) }); });
    teams[recv].forEach((p, i) => { p.f.root.position.set((i - 3) * 7, 0, -d * (14 + (i % 3) * 7)); act(p, 'stand', { look: v3(p.f.root.position.x, 0, 0) }); });
    const kk = teams[kickT][0]; kk.f.root.position.set(0, 0, d * 1.2); act(kk, 'stand', { look: v3(0, 0, -d * 10) }); carry(kk);
    focusOn(v3(0, 0, -d * 10), 'tv', d);
    await call(T.kickoff, 'kickoff', 1100, T.kickoffSub(T.team[kickT]));
    await tip('kickoff');
    const w = NET() ? await netDuel({ tag: T.tag.duelKickoff, msg: T.net.ko, clk: 'kickoff', tie: recv === 0 }) : await duel('kickoff', { tag: T.tag.duelKickoff, msg: recv === 0 ? T.koMsgRecv : T.koMsgKick }), win = w ? 0 : 1;
    SND.whistle(); await wait(300);
    moveTo(kk, v3(0, 0, d * .3), 320, { carry: true, look: v3(0, 0, -d * 10) }); await wait(330);
    st.ball = { mode: 'rest', p: ball.position.clone() }; act(kk, 'kick', { dur: 360, look: v3(0, 0, -d * 10) });
    await flyBall(v3(0, .16, -d * .2), .17);   // ドロップキック
    SND.kick();
    const land = v3(rnd(-8, 8), 1.6, -d * Math.round(diceIn('land', 12, 20))), near = (tm, ex) => tm.filter(q => q !== ex).reduce((b, q) => (q.f.root.position.distanceTo(land) < b.f.root.position.distanceTo(land) ? q : b));
    const rc = near(teams[win], kk), rival = near(teams[1 - win], kk);
    moveTo(rc, land.clone().setY(0), 1900, { fast: true }); moveTo(rival, land.clone().setY(0).add(v3(1.1, 0, d * .8)), 1900, { fast: true });
    teams[kickT].forEach(p => { if (p !== kk && p !== rc && p !== rival) moveTo(p, v3(p.f.root.position.x * .9, 0, -d * rnd(6, 12)), 2000); });
    const fly = flyBall(land, 2, { spin: .015 });
    await tween(2000, q => { st.cam.focus.copy(v3(0, 0, 0).lerp(land, q)); });
    await fly; SND.catch(); carry(rc); act(rc, 'cheer', { look: v3(0, 0, 0) }); await wait(380); act(rc, 'stand', { look: v3(land.x, 0, land.z + attDir(win) * 10) });
    const tm = teams[win], k = tm.indexOf(rc); [tm[0], tm[k]] = [tm[k], tm[0]];
    m.ball = win === 0 ? 'me' : 'cpu';
    m.pos = TRY_Z - land.z;   // z → pos（pos はいつもあなたから見た位置）
    game.bx = land.x;
    updateHud();
    if (win === 0) SND.applause();
    await call(win === 0 ? T.koWin : T.koLose, win === 0 ? 'good' : 'turnover', 1100, T.koSub(T.team[win]));
    return 'pick';
  },
  // 次のプレー：ボールを持っているほうが攻撃、もう一方が守備の作戦を選ぶ
  async pick() {
    const m = game.m;
    if (m.clock >= C.CONFIG.matchMinutes) return 'fulltime';
    if (!m.halfDone && m.clock >= C.CONFIG.halfMinutes) return 'halftime';
    await spurtCheck();
    // アクシデント（反則・ノックフォワード）：ときどき起きる（続けては起きない）。forceInc はテスト用（?debug）
    if (game.justInc) game.justInc = false;
    else { const inc = game.forceInc || C.rollIncident(dice('inc')); game.forceInc = null; if (inc) { game.justInc = true; game.inc = inc; return 'incident'; } }
    return m.ball === 'me' ? 'atk_select' : 'def_select';
  },
  // あなたの攻撃：作戦を選ぶ（ライオンも同時に守備の作戦を選ぶ）→ 両方を見せる
  async atk_select() {
    const m = game.m, sp = ballSpot(), near = C.toLine(m) <= C.TACTIC_NUM.goalWithin;
    hideQuiz(); setRole(T.tac.titleAtk, 'none'); lamps(); game.tac = null; tacChip(); $('game-section').classList.remove('fever');
    await setFormation(0, sp.x, sp.z, 700);
    focusOn(v3(sp.x, 0, sp.z), 'tv', -1);
    let cpuDef = C.cpuDefense(m, Math.random, D().read);
    const atk = await chooseTactic('attack', { near });
    const fever = !!game.fever, op = await netTactic('defense', atk, fever); game.fever = false;
    if (op) cpuDef = op.key;
    C.noteTactics(m, { myAtk: atk, cpuDef });
    game.tac = { atk, def: cpuDef, edge: tacEdge(fever, op, C.edgeOf(atk, cpuDef, true)), mine: true, fever: fever && !(op && op.fever), opFever: !fever && !!op && op.fever };
    await revealTactics();
    return atk === 'scrum' ? 'scrum' : atk === 'run' ? 'dash' : near ? 'kick' : 'kick_long';
  },
  // ライオンの攻撃：あなたが守備の作戦を選ぶ（ライオンも同時に攻撃の作戦を選ぶ）
  async def_select() {
    const m = game.m, sp = ballSpot(), near = C.toLine(m) <= C.TACTIC_NUM.goalWithin;
    hideQuiz(); setRole(T.tac.titleDef, 'cpu'); lamps(); game.tac = null; tacChip(); $('game-section').classList.remove('fever');
    await setFormation(1, sp.x, sp.z, 700);
    focusOn(v3(sp.x, 0, sp.z), 'tv', 1);
    let cpuAtk = C.cpuAttack(m, Math.random, D().read);
    const def = await chooseTactic('defense', { toGo: Math.round(C.toLine(m)) });
    const fever = !!game.fever, op = await netTactic('attack', def, fever); game.fever = false;
    if (op) cpuAtk = op.key;
    C.noteTactics(m, { cpuAtk, myDef: def });
    game.tac = { atk: cpuAtk, def, edge: tacEdge(fever, op, C.edgeOf(cpuAtk, def, false)), mine: false, fever: fever && !(op && op.fever), opFever: !fever && !!op && op.fever };
    await revealTactics();
    return cpuAtk === 'scrum' ? 'cpu_scrum' : cpuAtk === 'run' ? 'cpu_dash' : near ? 'cpu_kick' : 'cpu_kick_long';
  },
  // パント（ゴールから遠いとき）：1問正解で高く蹴って、味方が追いかけてキャッチする。速く答えるほどキャッチしやすい（成功率のバー）。
  // キャッチできないと、ライオンがキャッチするか、楕円のボールが不規則にはねてライオンの前へ（進んだ分は残る）。まちがえるとキックが短く、ライオンのボール
  async kick_long() {
    if (NET()) return netPunt(0);
    const m = game.m, sp = ballSpot();
    hideQuiz(); setRole(T.role.punt); lamps(1, [], 0);
    await setFormation(0, sp.x, sp.z, 600);
    focusOn(teams[0][0].f.root.position, 'behind', attDir(0));
    await tip('punt');
    game.kr = { sp: [], far: C.CONFIG.kickRate.farFrom, w: null }; rateShow(C.kickRate([1], null, game.kr.far));
    const r = await quiz('down', LIM(), T.tag.punt, { msg: `<span>${T.kickLong}</span>` });
    tickClock('kickLong'); hideQuiz(); lamps(1, [r.ok ? 'ok' : 'ng']); game.kr = null;
    const rate = r.ok ? C.kickRate([C.speedOf(r.time, LIM())], null, C.CONFIG.kickRate.farFrom) : 0; rateShow(rate);
    const g = Math.round(rnd(...(r.ok ? C.TACTIC_NUM.kickGain : C.TACTIC_NUM.kickFail)) * (r.ok ? EG().gainMe : 1));
    const caught = r.ok && (game.forceHow !== undefined ? !game.forceHow : Math.random() < rate), bounce = r.ok && !caught && Math.random() < .5;
    const dist = Math.max(3, Math.min(g, C.toLine(m) - 5));
    await puntAnim(0, dist, caught, { bounce }); rateHide();
    C.gain(m, dist); updateHud();
    if (caught) { SND.goalFan(); SND.applause(); await call(T.kickGood(dist), 'gain big', 1100, T.kickGoodSub); }
    else if (bounce) { C.turnover(m); updateHud(); SND.turnover(); await call(T.bounce, 'turnover', 1500, T.bounceSub); }
    else if (r.ok) { C.turnover(m); updateHud(); SND.turnover(); await call(T.puntLost, 'turnover', 1400, T.puntLostSub(dist)); }
    else { C.turnover(m); updateHud(); SND.turnover(); await call(T.kickBad, 'turnover', 1200, T.kickBadSub); }
    return 'pick';
  },
  // スクラム（あなたのボール）：ライオンとのデッドヒート（scrumState）。先に決まった数だけ正解したほうが勝つ
  async scrum() { return scrumState(0); },
  // ランニング攻撃：ライオンとの競走（スクラムと同じ競り合いのバー）。先に need 問正解すれば独走トライ。ライオンが先に need 問正解したら、
  // その時点で後ろから追いつかれてタックル（攻撃失敗）。1問正解で10m進み、タックルされても進んだ分は残る。まちがえても止まらないが、その間にライオンが追いつく
  async dash() {
    const N = NET(), base = C.dashNeedFor(game.m);   // N … オンライン（相手の画面では netRunDef）
    const m = game.m, need = base + (N ? needPlus(1) : 0), needCpu = base + (N ? needPlus(-1) : 0), sp = ballSpot(), lim = LIM() * C.CONFIG.dashLimitScale;
    hideQuiz(); setRole(T.role.dash); lamps(need, []);
    await setFormation(0, sp.x, sp.z, 700);
    let p = teams[0][0]; focusOn(p.f.root.position, 'dash', -1);
    await call(T.evSub.dash(need), 'combo', 900);
    await tip('run');
    // 抜け出す（ふつうの速さ）→ スローモーションへ。トライラインに近いときは抜け出しを短く
    const brk = Math.max(0, Math.min(6, C.toLine(m) - 2.6 - need * 3));
    if (brk >= 1) await runCarrier(0, brk, { stop: false, fast: true, ms: 100 * brk });
    // カメラは前から（走ってくるパンダと、後ろから追いかけるライオン）。守りはカメラと反対の横にいる
    const camSide = p.f.root.position.x > 20 ? -1 : 1, far = camSide;
    st.cam.side = camSide;
    const chaser = teams[1][1], others = teams[1].filter(q => q !== chaser);
    others.forEach((q, j) => { const b = p.f.root.position.clone().add(v3(far * (2.5 + j * 1.6), 0, 6 + j * 1.5)); q.f.root.position.copy(b); moveTo(q, b.clone().add(v3(0, 0, -lim * need * .8)), lim * 1000 * need, { linear: true, slow: 6 }); });
    chaser.f.root.position.copy(p.f.root.position.clone().add(v3(far * 1.1, 0, 4)));
    slowmo(true); st.cam.follow = p.f.root.position;
    raceShow(need, needCpu);
    // 走る道のり：今の所からトライラインの DIVE m 手前までを、問題の数で等分する（k 問正解した所が zAt(k)）。答えている間も、次の区切りへ少しずつ進む
    const marks = [], DIVE = 2.6, lineZ = -TRY_Z, x0 = clampX(p.f.root.position.x);
    const safeX = x => { x = clampX(x); return Math.abs(Math.abs(x) - POST_HALF) < 2 ? Math.sign(x || 1) * (POST_HALF + 2.4) : x; };   // ゴールポストのパッドにぶつからない所を走る
    let baseX = safeX(x0);
    const z0 = p.f.root.position.z, runTotal = Math.max(Math.min(need * 3, z0 - lineZ - 1), z0 - lineZ - DIVE, .3), zAt = k => z0 - runTotal * Math.min(k, need) / need;
    const runOn = (k, o = {}) => moveTo(p, v3(baseX, 0, zAt(k + .7)), lim * 1000, { carry: true, linear: true, slow: 6, look: v3(baseX, 0, zAt(k) - 30), ...o });
    // チーム全体で攻める：味方4人がボールを持つ人の斜めうしろに1列に並んで走り（バックスのライン）、残りの2人は内側をついていく。
    // 正解するたびに、列のいちばん前の味方へうしろにパス。パスした人は列の外側（いちばん後ろ）へ回りこむ（パスは横かうしろだけ）
    let sSide = -far;
    const line = teams[0].slice(1, 5), trail = teams[0].slice(5);
    const LX = 2, LZ = 1.8;
    const slotAt = (i, z) => v3(clampX(baseX + sSide * LX * (i + 1)), 0, z + LZ * (i + 1));
    const trailAt = (i, z) => v3(clampX(baseX - sSide * (1.6 + i * 1.8)), 0, z + 3.2 + i * 1.4);
    const supOn = k => {
      const look = v3(baseX, 0, zAt(k) - 30), o = { linear: true, slow: 6, look };
      line.forEach((q, i) => moveTo(q, slotAt(i, zAt(k + .7)), lim * 1000, o));
      trail.forEach((q, i) => moveTo(q, trailAt(i, zAt(k + .7)), lim * 1000, o));
    };
    st.cam.lineSide = sSide; cutTo('race');
    { const z = p.f.root.position.z; line.forEach((q, i) => q.f.root.position.copy(slotAt(i, z))); trail.forEach((q, i) => q.f.root.position.copy(trailAt(i, z))); }
    if (N) await netSync();
    let me = 0, cpu = 0, part = 0, done = null, beeper = 0;
    const tok = run;
    runOn(0); supOn(0);
    // ライオンは後ろから追いかける：差（あなたの進み − ライオンの進み）が大きいほど遠く、追いつかれそうなほど近い
    let last = performance.now();
    const chase = () => {
      if (done || tok !== run) return;
      const now = performance.now(), dt = Math.min(.25, (now - last) / 1000); last = now;
      const lead = me / need - (cpu + part * .999) / needCpu, gap = Math.max(1.1, Math.min(9, 3.6 + lead * 10));
      const to = p.f.root.position.clone().add(v3(far * 1.1, 0, gap)), from = chaser.f.root.position;
      chaser.f.root.position.lerp(to, 1 - Math.exp(-dt * 4));   // フレームの速さによらず、なめらかに近づく
      chaser.act = { kind: 'move', t0: gnow() - 1, dur: 1e9, from: from.clone(), to: from.clone().add(v3(0, 0, -50)), linear: true, slow: 4, look: p.f.root.position.clone() };
      requestAnimationFrame(chase);
    };
    chase();
    // ライオン：考えている間バーが伸びていき、正解すると1つ進む（スクラムと同じ）
    const prof = PROF(), slow = C.CONFIG.dashCpuSlow;
    const lk = N ? netRival({ need: needCpu, slow, atk: true, stop: () => { done = 'cpu'; }, onPart: q => { if (!done) { part = q; raceSet(me, cpu, q); } }, onCpu: (ok, k) => { cpu = k; part = 0; raceHit('cpu', ok); raceSet(me, cpu, 0); } }) : null;
    if (!N) (async () => {
      while (!done) {
        const t = rnd(prof.min, prof.max) * slow, ok = Math.random() < prof.acc;
        await tween(t * 1000, q => { if (!done) { part = q; raceSet(me, cpu, q); } });
        if (done) break;
        part = 0;
        if (ok) { cpu++; raceHit('cpu', true); } else raceHit('cpu', false);
        raceSet(me, cpu, 0);
        if (cpu >= needCpu) { done = 'cpu'; abortAsk(); }
      }
    })().catch(() => {});
    try {
      while (!done) {
        lamps(need, marks, me);
        SND.alarm(me);   // 警報が低い音から高い音へ上がって、次の問題
        clearInterval(beeper); beeper = setInterval(() => { if (asking) SND.beep(me); }, Math.max(260, 620 - me * 80) / SPEED);
        const r = await quiz('down', lim, T.tag.dash(me + 1, need), { msg: T.dashRace(need), keep: true, onAns: lk && lk.send });
        clearInterval(beeper);
        if (r.aborted || done) break;
        if (!N) tickClock('dash');
        if (!r.ok) { raceHit('me', false); raceSet(me, cpu, null); continue; }   // まちがえても止まらない（その間にライオンが追いつく）
        me++; marks.push('ok'); lamps(need, marks); raceHit('me', true, T.dodge); raceSet(me, cpu, null);
        if (me >= need) { done = 'me'; break; }
        if (N) dashStep(m); else { C.gain(m, C.CONFIG.dashPerQ); updateHud(); }   // 1問正解で10m
        // パスでかわす：前から守りが飛びこむ直前に、横うしろの味方へパス。受けた味方が次の区切りへ走り、パスした人がうしろについていく
        const at = p.f.root.position.clone(), dfd = others[(me - 1) % others.length];
        dfd.f.root.position.copy(at.clone().add(v3(far * 1.8, 0, -2.4)));
        act(dfd, 'dive', { from: dfd.f.root.position.clone(), to: at.clone().add(v3(far * .7, 0, -.4)), dur: 1000 });
        const passer = p, rcv = line.shift();
        st.ball = { mode: 'rest', p: ball.position.clone() }; SND.pass();
        act(passer, 'stand', { look: rcv.f.root.position.clone() });   // 味方のほうを向いて、うしろへ投げる
        await flyBall(rcv.f.root.position.clone().add(v3(0, .95, -.6)), .42, { spin: .01 });
        carry(rcv); SND.catch();
        const tm = teams[0], ia = tm.indexOf(passer), ib = tm.indexOf(rcv); [tm[ia], tm[ib]] = [tm[ib], tm[ia]];   // 受けた人が 0 番（ボールを持つ人）
        line.push(passer);   // パスした人は列のいちばん外へ回りこむ（ループ）
        p = rcv; st.cam.follow = p.f.root.position; baseX = safeX(rcv.f.root.position.x); sSide = Math.abs(clampX(baseX - far * LX * 2) - baseX) < LX * 1.5 ? far : -far; st.cam.lineSide = sSide;   // 味方はなるべくカメラの側（追いかけるライオンと反対）
        runOn(me); supOn(me);
        SND.whoosh(); call(T.combo(me), 'combo', 700);
      }
    } finally { clearInterval(beeper); if (!done) done = 'quit'; }
    if (lk) { done = await lk.settle(); tickTimes('dash', base); }
    if (done === 'cpu') {   // 先にライオンが決めた：後ろから腰に飛びつかれて、前へ倒れる
      const at = p.f.root.position.clone();
      moveTo(p, at.clone(), 0, { carry: true, look: v3(at.x, 0, at.z - 10) });
      act(chaser, 'dive', { from: chaser.f.root.position.clone(), to: at.clone().add(v3(0, 0, .15)), dur: 1000 });
      await wait(650); SND.thud(); st.cam.shake = .5; flash(.3);
      act(p, 'ground', { from: at.clone(), to: at.clone().add(v3(0, 0, -.9)), dur: 1200 });
      await wait(1100);
      slowmo(false); hideQuiz(); raceHide(); focusOn(at, 'dash', -1);
      await turnoverAnim(0, { tackled: true }); C.turnover(m); updateHud();
      await call(T.tackled, 'turnover', 1100, T.lostBall);
      return 'pick';
    }
    try {
      // 飛びこんでトライ（スローモーション）：ラインをぎりぎり越えた所に着く
      await wait(300); hideQuiz(); raceHide();
      act(chaser, 'dive', { from: chaser.f.root.position.clone(), to: chaser.f.root.position.clone().add(v3(0, 0, -1.6)), dur: 1100 });   // 追いかけてきたライオンは届かない
      const from = p.f.root.position.clone(), land = v3(baseX, 0, lineZ - .5);
      SND.whoosh();
      act(p, 'ground', { from, to: land, dur: 1900 });
      await wait(1500);
      st.ball = { mode: 'rest', p: ball.position.clone().setY(.17) };   // 両手で置いた所
    } finally { slowmo(false); raceHide(); }
    focusOn(p.f.root.position, 'try', -1);
    SND.thud(); st.cam.shake = .5; flash(.6);
    playFile('point') || SND.tryFan(); SND.tryFan(); SND.roar();
    await wait(450);
    teams[0].forEach(q => { if (q !== p) act(q, 'cheer', { look: p.f.root.position.clone() }); });
    teams[1].forEach(q => act(q, 'down', { look: v3(q.f.root.position.x, 0, q.f.root.position.z + 5) }));
    game.bx = 0; game.tryX = baseX;
    C.gain(m, 100);
    return scoreTry(0);
  },
  // キック：相手ゴールに近いときはドロップゴール（距離で決まる問題数を連続正解。速いほど成功率アップ）
  async kick() { return goalAttempt(0, 'dg'); },
  // 反則・ノックフォワード（アクシデント）と、ペナルティ
  async incident() { return incident(); },
  async penalty() {
    const m = game.m, P = m.ball === 'me' ? 0 : 1;
    const goal = C.toLine(m) <= C.TACTIC_NUM.penWithin;
    await penaltyPanel(P, goal, Math.round(C.toLine(m)));
    return goal ? goalAttempt(P, 'pg') : touchKick(P);
  },
  // ── 相手（ライオン）のボール：守りの勝負 ──
  async cpu_scrum() { return scrumState(1); },
  async cpu_dash() {
    if (NET()) return netRunDef();
    const m = game.m, sp = ballSpot();
    hideQuiz(); setRole(T.role.cpu_dash, 'cpu'); lamps();
    await setFormation(1, sp.x, sp.z, 700);
    focusOn(teams[1][0].f.root.position, 'dash', 1);
    await runCarrier(1, 5, { stop: false, fast: true, ms: 600 });
    const w = await duel('cpuDash');
    if (w) { await tackleWin(); return 'pick'; }
    if (C.toLine(m) <= C.CONFIG.dashTryWithin) { await tryAnim(1); C.gain(m, 100); return scoreTry(1); }
    const g = Math.round(rnd(...C.TACTIC_NUM.cpuRunGain) * EG().gainCpu); C.gain(m, g);
    await runCarrier(1, g, { fast: true }); updateHud();
    await call(T.cpuGain(g), 'gain cpu', 900);
    return 'pick';
  },
  async cpu_kick() { return goalAttempt(1, 'dg'); },   // ライオンのドロップゴール（先に正解すればチャージダウン）
  // ライオンのキック攻撃（ゴールから遠いとき）：勝てば、短いキックをキャッチしてあなたのボール。負けると大きく下がる
  async cpu_kick_long() {
    if (NET()) return netPunt(1);
    const m = game.m, sp = ballSpot();
    hideQuiz(); setRole(T.role.cpu_kick, 'cpu'); lamps();
    await setFormation(1, sp.x, sp.z, 600);
    focusOn(teams[1][0].f.root.position, 'behind', 1);
    const w = await duel('cpuKickLong');
    const g = w ? Math.round(rnd(...C.TACTIC_NUM.kickFail)) : Math.round(rnd(...C.TACTIC_NUM.cpuKickGain) * EG().gainCpu);
    const dist = Math.max(3, Math.min(g, C.toLine(m) - 5)), bounce = !w && Math.random() < C.CONFIG.bounceMiss;
    await puntAnim(1, dist, !w && !bounce, { bounce });
    C.gain(m, dist); updateHud();
    if (bounce) { C.turnover(m); updateHud(); SND.goalFan(); SND.applause(); await call(T.bounceMine, 'good', 1500, T.bounceMineSub); }
    else if (w) { C.turnover(m); updateHud(); game.stats.tackles++; SND.goalFan(); SND.applause(); await call(T.cpuKickCaught, 'good', 1200, T.cpuKickCaughtSub); }
    else await call(T.cpuKickLong(dist), 'gain cpu', 1100);
    return 'pick';
  },
  async halftime() {
    const m = game.m;
    hideQuiz(); setRole(T.halftime, 'none'); lamps(); SND.whistleLong();
    teams.forEach(tm => tm.forEach(p => act(p, 'stand')));
    st.cam.mode = 'overview';
    await call(T.halftime, 'half', 1800, T.halftimeSub);
    const auto = NET() ? setTimeout(() => closeReview(false), REVIEW_SEC * 1000 / SPEED) : 0;
    try { await reviewHalf(); } finally { clearTimeout(auto); }
    await netSync();
    C.startSecondHalf(m); updateHud();
    swapEnds(true); await call(T.secondHalf, 'kickoff', 1100, T.endSwap);
    return 'kickoff';
  },
  async fulltime() {
    const m = game.m; m.over = true;
    hideQuiz(); setRole(T.over, 'none'); lamps(); updateHud(); SND.whistleLong();
    const res = C.outcome(m);
    teams[0].forEach(p => act(p, res === 'lose' ? 'down' : 'cheer', { look: v3(p.f.root.position.x, 0, p.f.root.position.z + 10) }));
    teams[1].forEach(p => act(p, res === 'win' ? 'down' : 'cheer', { look: v3(p.f.root.position.x, 0, p.f.root.position.z - 10) }));
    st.cam.mode = 'overview';
    await call(T.fulltime, 'gameset', 1900, T.fulltimeSub);
    return 'end';
  },
};
// 守りの勝負（1問）：相手が答える時間より先に正解すれば勝ち。戻り値：勝ったら true
async function duel(kind, { tag = null, msg = '' } = {}) {
  const cpu = C.cpuAnswer(PROF()), lim = C.duelLimit(cpu, LIM());
  const r = await quiz('duel', lim, tag || (kind === 'cpuScrum' ? T.tag.duelScrum : kind === 'cpuKick' || kind === 'cpuKickLong' ? T.tag.duelKick : T.tag.duel), { cpu: true, msg: msg + (cpu.correct ? T.msg.duel(lim) : T.msg.duelSlow(lim)) });
  tickClock(kind); hideQuiz();
  return C.duelWin(r.ok, r.time, cpu, LIM());
}
// 守りの勝負に勝った：タックルしてボールを奪い返す
async function tackleWin() {
  game.stats.tackles++;
  await turnoverAnim(1); C.turnover(game.m); updateHud();
  SND.goalFan(); SND.applause(); flash(.3);
  await call(T.tackle, 'good', 1200, T.tackleSub);
}
// アクシデント：審判の笛。kind 'knock' … 攻めがボールを前に落とす・前にパスする（ノックフォワード・スローフォワード）→ 相手ボールのスクラム。
// 'defFoul' … 守りの反則 → 攻めにペナルティ。'atkFoul' … 攻めの反則 → 守りにペナルティ（ペナルティゴールかタッチキック）
async function incident() {
  const m = game.m, A = m.ball === 'me' ? 0 : 1, D = 1 - A, kind = game.inc, sp = ballSpot(), d = attDir(A);
  hideQuiz(); setRole(T.role.inc, 'none'); lamps(); game.tac = null; tacChip();
  await setFormation(A, sp.x, sp.z, 600);
  focusOn(v3(sp.x, 0, sp.z), 'tv', d);
  const p = teams[A][0], at = p.f.root.position.clone();
  if (kind === 'knock') {
    const thr = dice('thr')() < .4, f = thr ? T.inc.throwf : T.inc.knock;
    moveTo(p, at.clone().add(v3(0, 0, d * 2)), 500, { carry: true, fast: true, look: v3(at.x, 0, at.z + d * 10) });
    await wait(300);
    st.ball = { mode: 'rest', p: ball.position.clone() };
    if (thr) { SND.pass(); await flyBall(at.clone().add(v3(rnd(2, 3.5) * (at.x > 0 ? -1 : 1), .17, d * 4.5)), .6, { spin: .03, bounce: true }); }   // 前へパスしてしまう
    else await flyBall(at.clone().add(v3(rnd(-.5, .5), .17, d * 3.2)), .5, { spin: .06, bounce: true });                                     // 前に落とす
    SND.whistle(); st.cam.shake = .1;
    await call(T.inc.whistle, A === 0 ? 'miss' : 'good', 2400, `<b class="lg">${T.inc.miss(T.team[A], T.team[D])}</b>`);
    C.turnover(m); updateHud(); game.bx = clampX(ball.position.x);
    return scrumState(D, { set: true });
  }
  const off = kind === 'defFoul' ? D : A, P = 1 - off, list = T.inc.fouls[kind], f = list[Math.floor(dice('foul')() * list.length)];
  SND.whistle(); st.cam.shake = .1;
  teams[off].slice(1, 4).forEach(q => act(q, 'down', { look: q.f.root.position.clone().add(v3(0, 0, attDir(off))) }));
  await call(T.inc.whistle, P === 0 ? 'good' : 'miss', 2400, `<b class="lg">${T.inc.chance(T.team[off], T.team[P], P === 0)}</b>`);
  if ((m.ball === 'me' ? 0 : 1) !== P) C.turnover(m);
  updateHud();
  return 'penalty';
}
// スクラム・モール（team＝ボールを持つチーム。0＝あなた）。set … ノックフォワードのあとのスクラム（組んでボールを入れる）。set でなければモール（作戦）
// スクラム・モール：あなたとライオンのデッドヒート。
// 両チームが同時に答えて、先に決まった数だけ正解したほうが勝つ（ボールを入れたチームは scrumNeed、相手は scrumNeed＋1）。
// ライオンは難易度の速さ（cpu.min〜max 秒）で1問ずつ答え、正しさ cpu.acc で正解する。答えている途中も、バーが少しずつ伸びて見える。
// あなたはまちがえる（時間切れも）と1つ戻る。正解の差だけスクラムが押し合う
async function scrumState(team, { set = false } = {}) {
  const m = game.m, sp = ballSpot(), mine = team === 0, d = attDir(team), maul = !set;
  const N = NET();   // オンライン：相手も同じ競走をする。作戦で不利なほうは1問多い
  const needMe = (mine ? C.CONFIG.scrumNeed : C.CONFIG.scrumNeed + 1) + (N ? needPlus(1) : 0), needCpu = (mine ? C.CONFIG.scrumNeed + 1 : C.CONFIG.scrumNeed) + (N ? needPlus(-1) : 0);
  hideQuiz(); setRole(set ? (mine ? T.role.setScrum : T.role.cpu_setScrum) : (mine ? T.role.scrum : T.role.cpu_scrum), mine ? 'me' : 'cpu'); lamps();
  setDirs(team);
  const x = clampX(sp.x), z = sp.z;
  // 前列3人・2列目2人ずつで組む。残りは後ろで待つ
  const slots = [[-.75, .95], [0, .95], [.75, .95], [-.42, 1.95], [.42, 1.95]];
  [team, 1 - team].forEach(t => {
    const dd = attDir(t);
    teams[t].forEach((p, i) => {
      if (i >= 1 && i <= 5) { const [sx, sz] = slots[i - 1]; const at = v3(x + sx, 0, z - dd * sz); moveTo(p, at, 800); p.scrumAt = at; }
      else if (i === 0 && maul && t === team) { const at = v3(x, 0, z - dd * 2.9); moveTo(p, at, 800, { carry: true }); p.scrumAt = at; }   // モール：ボールを持つ人はうしろで、みんなに押されて進む
      else if (i === 0) moveTo(p, v3(x + 1.6, 0, z - dd * 1.2), 800, { look: v3(x, 0, z) });
      else moveTo(p, v3(clampX(x + (t === team ? -6 : 6)), 0, z - dd * 8), 900);
    });
  });
  if (maul) carry(teams[team][0]); else st.ball = { mode: 'rest', p: v3(x + 1.2, .5, z) };
  focusOn(v3(x, 0, z), 'scrum', d);
  await wait(900);
  st.scrum = { off: 0, target: 0, push: 0, dirPush: 1, z0: z, bz: z };
  [team, 1 - team].forEach(t => teams[t].forEach((p, i) => { if ((i >= 1 && i <= 5) || (maul && i === 0 && t === team)) act(p, 'scrum', { at: p.scrumAt, face: attDir(t), maul }); }));
  SND.push(); st.cam.shake = .2;
  await call(T.evSub.race(needMe, needCpu), 'combo', 1100);
  await tip(maul ? 'maul' : 'scrum');
  if (set) st.ball = { mode: 'rest', p: v3(x, .17, z) };   // ボールを入れる
  // 正解の差だけ押し合う（あなたが多いほど、あなたの攻める向き＝-z へ）
  let me = 0, cpu = 0, done = null;
  const pushTo = dir => { const s2 = st.scrum; if (!s2) return; s2.target = -(me - cpu) * C.CONFIG.scrumPush; s2.dirPush = dir; s2.push = 1; SND.push(); st.cam.shake = .3; };
  raceShow(needMe, needCpu);
  const prof = PROF();
  if (N) {
    const r = await netRace({ needMe, needCpu, back: true, lim: LIM(), tag: set ? T.tag.setScrum : T.tag.race, msg: T.msg.race, cpu: !mine, atk: mine, on: (side, ok, a, b) => { me = a; cpu = b; pushTo((side === 'me') === ok ? -1 : 1); } });
    done = r.win ? 'me' : 'cpu';
  } else (async () => {   // ライオン：考えている間バーが伸びていき、正解すると1つ進む
    while (!done) {
      const t = rnd(prof.min, prof.max), ok = Math.random() < prof.acc;
      await tween(t * 1000, q => { if (!done) raceSet(me, cpu, q); });
      if (done) break;
      if (ok) { cpu++; raceHit('cpu', true); pushTo(1); } else raceHit('cpu', false);
      raceSet(me, cpu, 0);
      if (cpu >= needCpu) { done = 'cpu'; abortAsk(); }
    }
  })().catch(() => {});
  while (!done) {
    const r = await quiz('down', LIM(), set ? T.tag.setScrum : T.tag.race, { msg: T.msg.race, keep: true, cpu: !mine });
    if (r.aborted || done) break;
    if (r.ok) { me++; raceHit('me', true); pushTo(-1); } else { me = Math.max(0, me - 1); raceHit('me', false); pushTo(1); }
    raceSet(me, cpu, null);
    if (me >= needMe) done = 'me';
  }
  tickClock(set ? 'setScrum' : mine ? 'scrum' : 'cpuScrum');
  await wait(500);
  raceHide(); hideQuiz();
  const iWin = done === 'me';
  if (mine !== iWin) {   // ボールを入れなかったチームが勝った：ボールを奪う
    st.scrum = null; teams.forEach(tm => tm.forEach(p => act(p, 'stand')));
    const tk = iWin ? 0 : 1, pk = teams[tk][0];
    moveTo(pk, v3(x, 0, z), 400); await wait(400); carry(pk);
    if (N) C.gain(m, -Math.min(3, C.attackPos(m)));   // オンライン：守りが勝ったときも同じだけ押し戻す（2人の画面で位置がそろうように）
    if (iWin) { C.turnover(m); updateHud(); game.stats.tackles++; SND.goalFan(); SND.applause(); await call(set ? T.setHeld : T.maulHeld, 'good', 1200, set ? T.setHeldSub : T.maulHeldSub); }
    else { if (!N) C.gain(m, -3); C.turnover(m); updateHud(); SND.turnover(); await call(set ? T.setLost : T.maulStopped, 'turnover', 1200, set ? T.setLostSub : T.maulStoppedSub); }   // 押し戻されて、ボールも奪われる
    return 'pick';
  }
  // ボールを持つチームが勝った
  st.scrum = null;
  const sh = teams[team][0];
  moveTo(sh, v3(x, 0, z + d * .5), 350, { carry: true }); await wait(350); carry(sh); SND.catch();
  teams.forEach((tm, t) => tm.forEach((p, i) => { if (i >= 1 && i <= 5) act(p, t === team ? 'cheer' : 'fall', { from: p.f.root.position.clone(), to: p.f.root.position.clone().add(v3(0, 0, d * .8)), dur: 500, look: v3(p.f.root.position.x, 0, p.f.root.position.z + d * 5) }); }));
  if (set) {   // スクラム：ボールを確保して、少し前進
    const g = Math.round(diceIn('gain', ...C.TACTIC_NUM.setScrumGain)); C.gain(m, g);
    await runCarrier(team, g, { stop: false }); updateHud();
    if (mine) { SND.applause(); await call(T.setWin, 'gain', 1100, T.setWinSub(g)); } else await call(T.cpuSetWin, 'gain cpu', 1000);
    return 'pick';
  }
  if (mine) { flash(.4); SND.applause(); await call(T.maulWin, 'gain big', 800); }
  // 大きく前進（トライラインに届けばトライ）
  const g = Math.round(diceIn('gain', ...C.TACTIC_NUM.scrumGain) * (mine ? EG().gainMe : EG().gainCpu));
  if (C.gain(m, g)) { await tryAnim(team); return scoreTry(team); }
  await runCarrier(team, g, { fast: true }); updateHud();
  await call(mine ? T.gain(g) : T.cpuGain(g), mine ? 'gain big' : 'gain cpu', 900);
  return 'pick';
}
// スクラムのデッドヒートのバー（出題パネルの上）
function raceShow(needMe, needCpu) {
  const el = $('kr-race');
  el.querySelector('.me b').textContent = `🐼 ${T.team[0]}`; el.querySelector('.cpu b').textContent = `🦁 ${T.team[1]}`;
  el.dataset.nme = needMe; el.dataset.ncpu = needCpu;
  el.querySelector('.me .tr').style.setProperty('--n', needMe); el.querySelector('.cpu .tr').style.setProperty('--n', needCpu);
  el.classList.add('on'); raceSet(0, 0, 0); layout();
}
function raceSet(me, cpu, part) {
  const el = $('kr-race'), nm = +el.dataset.nme, nc = +el.dataset.ncpu;
  el.querySelector('.me .fill').style.width = `${Math.min(1, me / nm) * 100}%`;
  el.querySelector('.cpu .fill').style.width = `${Math.min(1, cpu / nc) * 100}%`;
  if (part != null) { const th = el.querySelector('.cpu .think'); th.style.left = `${Math.min(1, cpu / nc) * 100}%`; th.style.width = `${Math.min(1 - cpu / nc, part / nc) * 100}%`; }
  el.querySelector('.me em').textContent = `${me} / ${nm}`; el.querySelector('.cpu em').textContent = `${cpu} / ${nc}`;
  // どちらが先か（ライオンは考えている途中も含める）
  const a = me / nm, b = (cpu + (part || 0) * .999) / nc;
  el.classList.toggle('lead-me', a > b + .001); el.classList.toggle('lead-cpu', b > a + .001);
}
function raceHit(side, ok, text) {
  const row = $('kr-race').querySelector(`.${side}`), pop = row.querySelector('.pop');
  pop.textContent = text || (ok ? T.raceOk : T.raceNg); pop.className = `pop ${ok ? 'ok' : 'ng'}`;
  row.classList.remove('hit', 'miss'); void row.offsetWidth; row.classList.add(ok ? 'hit' : 'miss');
}
function raceHide() { $('kr-race').classList.remove('on', 'dash', 'lead-me', 'lead-cpu'); layout(); }

// 得点（トライ・ゴール）の演出のあと、キックオフへ
async function scoreTry(team) {
  const m = game.m, pts = C.tryPoints(m); C.score(m, team, 'try');
  game.log.push({ min: Math.min(80, Math.ceil(m.clock)), team, kind: 'try' });
  updateHud(); popScore(team);
  if (team === 0) { game.stats.tries++; st.cam.mode = 'sky'; skyFinale(true); await call(T.try, 'try', 2300, T.tryPts(pts)); }
  else { playFile('noPoint'); SND.lose(); await call(T.cpuTry, 'cputry', 1700, T.scorer(T.team[1])); }
  await conversion(team);
  game.kickT = 1 - team;   // 点を取られたチームがキックオフ（15人制）
  return 'kickoff';
}
// ゴールキック（コンバージョン）：トライした所の正面、ゴールラインから15m の所から蹴る。
// あなた：1問正解でゴール（convPts 点）。相手：相手の正確さ（難易度の cpu.acc）で決まる
async function conversion(team) {
  const m = game.m, d = attDir(team), mine = team === 0;
  hideQuiz(); setRole(T.role.conv, mine ? 'me' : 'cpu'); lamps(mine ? 1 : 0, []);
  heartStart(mine ? 80 : 92);
  await kickSetup(team, { x: clampX((game.tryX || 0) * .85), z: d * (TRY_Z - 15) });
  await call(T.ev.conv, mine ? 'event' : 'event cpu', 1000, mine ? T.evSub.conv(C.CONFIG.convPts) : T.evSub.cpu_conv);
  await tip('conv');
  let rate = 0, answered = true;
  if (mine) {
    lamps(1, [], 0);
    game.kr = { sp: [], far: kickFar(team), w: game.wind }; rateShow(C.kickRate([1], game.wind, game.kr.far));
    const r = await quiz('down', D().limit, T.tag.conv, { msg: T.msg.conv, share: true });
    hideQuiz(); lamps(1, [r.ok ? 'ok' : 'ng']); game.kr = null;
    if (r.ok) { rate = C.kickRate([C.speedOf(r.time, D().limit)], game.wind, kickFar(team)); rateShow(rate); } else { answered = false; rateShow(0); }
  } else if (NET()) {
    const r = await netWatch(T.tag.conv, D().limit); hideQuiz();
    if (r.ok) { rate = C.kickRate([C.speedOf(r.time, D().limit)], game.wind, kickFar(team)); rateShow(rate, true); await wait(500); } else answered = false;
  } else rate = await cpuRate(team, 1);
  const how = answered ? kickRoll(rate) : null, ok = answered && !how;   // 速く答えるほど成功率が高い。まちがえたら失敗
  await kickBall(team, ok, how); rateHide();
  if (how) { if (mine) SND.lose(); await kickResultCall(how, mine); return; }
  if (!ok) { if (mine) { SND.lose(); await call(T.convMiss, 'miss', 1100); } else await call(T.cpuKickMiss, 'good', 1100); return; }
  C.conversion(m, team);
  game.log.push({ min: Math.min(80, Math.ceil(m.clock)), team, kind: 'conv' });
  updateHud(); popScore(team);
  if (mine) {
    game.stats.goals++;
    teams[0].forEach(p => act(p, 'cheer', { look: v3(0, 0, -TRY_Z) }));
    st.cam.mode = 'sky'; skyFinale(false);
    await call(T.goal, 'try goal', 1800, T.tryPts(C.CONFIG.convPts));
  } else { playFile('noPoint'); await call(T.cpuGoal, 'cputry', 1300, T.scorer(T.team[1])); slumpPandas(); await wait(2000); }
}
// 相手のキックが決まったとき：パンダたちが少しずつ肩を落とす。カメラはその前から
function slumpPandas() {
  const tm = teams[0], c = v3(0, 0, 0);
  tm.forEach(q => c.add(q.f.root.position)); c.multiplyScalar(1 / tm.length); c.y = 0;
  // いちばん真ん中に近い3人を写す
  const near = [...tm].sort((a, b) => a.f.root.position.distanceTo(c) - b.f.root.position.distanceTo(c)), mid = near[0].f.root.position.clone();
  const kp = teams[1][0].f.root.position, dir = v3(kp.x - mid.x, 0, kp.z - mid.z);
  if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1); dir.normalize();
  tm.forEach((q, i) => {
    const at = q.f.root.position;
    act(q, 'slump', { look: v3(at.x + dir.x * 5, 0, at.z + dir.z * 5), v: q === near[0] ? 0 : [0, 1, 0, 2, 0, 1, 2][i % 7], dur: 1100, t0: gnow() + rnd(0, 450) });
  });
  // カメラはパンダの少し前・横から（ゴールラインのうしろにいるときは、ゴールポストのパッドに重ならないようにずらす）
  const side = v3(-dir.z, 0, dir.x), pos = mid.clone().addScaledVector(dir, 2.6).addScaledVector(side, 1).setY(.95);   // ゴールラインのうしろで待つときも、ポストより内側から
  const gap = Math.abs(pos.x) - POST_HALF;
  if (Math.abs(gap) < 2.2) pos.x += Math.sign(pos.x || 1) * (gap >= 0 ? 2.2 - gap : -(2.2 + gap));
  st.cam.ins = { pos, look: mid.clone().addScaledVector(side, -.4).setY(.85) };   // 低い所から、うつむいた顔が見えるように
  cutTo('insert');
}
async function scoreGoal(team) {
  const m = game.m; C.score(m, team, 'goal');
  game.log.push({ min: Math.min(80, Math.ceil(m.clock)), team, kind: 'goal' });
  updateHud(); popScore(team);
  if (team === 0) {
    game.stats.goals++;
    teams[0].forEach(p => act(p, 'cheer', { look: v3(0, 0, -TRY_Z) }));
    st.cam.mode = 'sky'; skyFinale(false);
    await call(T.goal, 'try goal', 2000, T.tryPts(C.CONFIG.goalPts));
  } else {
    playFile('noPoint'); SND.lose();
    await call(T.cpuGoal, 'cputry', 1300, T.scorer(T.team[1]));
    slumpPandas(); await wait(2200);   // 文字が消えてから、肩を落とすパンダたちを見せる
  }
  game.kickT = 1 - team;   // 点を取られたチームがキックオフ（15人制）
  return 'kickoff';
}

const againLabel = $('kr-again').textContent;
async function playGame() {
  const tok = ++run;
  game.m = C.newMatch({ playerFirst: my('first') === 'first' });
  game.play = 0; $('kr-again').disabled = false; $('kr-again').hidden = false; $('kr-again').textContent = game.net ? T.net.again : againLabel;
  game.set = [...my('set')]; game.deck = C.makeDeck(game.set); game.asked = []; game.answers = []; game.log = []; game.bx = 0;
  game.stats = { q: 0, ok: 0, times: [], tries: 0, goals: 0, tackles: 0, streak: 0, best: 0, missed: [] };
  game.again = new Set(); game.missH1 = []; game.fever = false; game.spurt = false; cancelTactic();
  $('kr-result').classList.add('hidden'); $('kr-call').className = ''; $('kr-call').innerHTML = '';
  st.scrum = null; st.cam.mode = 'overview'; game.tac = null; tacChip(); game.wind = null; windChip(); raceHide(); rateHide(); swapEnds(false); game.kickT = null; game.justInc = false;
  updateHud();
  let s = 'kickoff';
  try {
    while (s !== 'end') { game.state = s; game.play++; s = await STATES[s](); if (tok !== run) return; }
  } catch (e) {
    if (e === CANCEL) return;
    throw e;
  }
  await gameSet();
}
async function gameSet() {
  const m = game.m, res = C.outcome(m);
  game.asked.forEach(n => { if (!opt.met.includes(n)) opt.met.push(n); }); saveJSON(OPT_KEY, opt);
  const ka = KA();
  if (ka && ka.record) ka.record({ took: game.answers.filter(a => a.ok).map(a => a.n), lost: game.answers.filter(a => !a.ok).map(a => a.n) });
  SND[res === 'lose' ? 'lose' : 'win']();
  if (res === 'win' && !REDUCED) { firework(.3, .25); setTimeout(() => firework(.7, .22), 400 / SPEED); setTimeout(() => firework(.5, .15), 800 / SPEED); }
  const rec = readJSON(REC_KEY, {}); const r = rec[opt.diff] || { w: 0, l: 0, d: 0 };
  r[res === 'win' ? 'w' : res === 'lose' ? 'l' : 'd']++; if (!game.net) { rec[opt.diff] = r; saveJSON(REC_KEY, rec); }   // オンライン対戦は成績に数えない
  showResult(res, r);
}
function songItem(n) {
  const s = songOf(n);
  return `<li><a href="${poemPage(n)}" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${EN ? T.no(n, poetOf(s)) : `${n}：${s.name}`}</small><span class="uta" lang="ja">${kanaKamiHTML(n)}　${kanaShimo(n)}</span>${EN && s.modern_en ? `<span class="en">${s.modern_en}</span>` : ''}</span></a></li>`;
}
function showResult(res, r) {
  const m = game.m, S = game.stats;
  const pct = S.q ? `${Math.round(S.ok / S.q * 100)}%` : '—';
  const avg = S.times.length ? `${(S.times.reduce((a, b) => a + b, 0) / S.times.length).toFixed(1)}${EN ? 's' : '秒'}` : '—';
  const missed = S.missed.map(songItem).join('');
  const log = game.log.length ? `<ul class="kr-log">${game.log.map(l => `<li class="p${l.team}">${T.logRow(l.min, T.team[l.team], l.kind)}</li>`).join('')}</ul>` : `<p class="kr-rec">${T.noLog}</p>`;
  $('kr-result-body').innerHTML = `
    <p class="kr-outcome ${res}">${T.outcome[res]}<small>${T.score(m.score[0], m.score[1])}</small></p>
    <div class="kr-stats">
      ${[S.tries, S.goals, S.ok, pct, avg, S.tackles, S.q, S.best].map((v, i) => `<div><small>${T.stats[i]}</small><b>${v}</b></div>`).join('')}
    </div>
    <h3 class="kr-sub">${T.log}</h3>${log}
    <p class="kr-rec">${game.net ? T.net.rec : T.rec(DL(), r)}</p>
    <h3 class="kr-sub">${missed ? T.missed : T.noMiss}</h3>${missed ? `<ul class="kr-missed">${missed}</ul>` : ''}`;
  const ka = KA(), box = document.createElement('div'); $('kr-result-body').appendChild(box);
  if (ka && ka.weakBox) ka.weakBox(box, { lang: LANG, cards: (ns, el) => { el.innerHTML = `<ul class="kr-missed">${ns.filter(n => songOf(n)).map(songItem).join('')}</ul>`; } });
  if (game.net && !game.net.live) $('kr-again').hidden = true;   // 相手がもういない
  $('kr-result').classList.remove('hidden'); $('kr-result-body').scrollTop = 0;
  $('kr-again').focus({ preventScroll: true });
}

/* ── 毎フレーム ── */
let looping = false, lastReal = 0, lastG = 0;
function frame(now) {
  if (!looping) return;
  requestAnimationFrame(frame);
  if (document.hidden) { lastReal = now; return; }
  const real = Math.min(.05, (now - (lastReal || now)) / 1000); lastReal = now;
  const gn = gnow(), dt = Math.max(0, Math.min(100 * SPEED, gn - (lastG || gn))); lastG = gn;
  stepTweens(); stepScrum(dt); stepFigures(gn); stepBall(dt); stepFlags(gn); stepCamera(Math.min(.05 * SPEED, dt / 1000)); skyStep(dt / 1000);   // カメラも試合の時計で動かす（タブを離れている間は止まる）
  if (st.sun) { const F = st.cam.focus; st.sun.position.set(F.x - 30, 70, F.z + 20); st.sun.target.position.set(F.x, 0, F.z); }   // 影は見ている所のまわりに
  applyView(); renderer.render(scene, camera);
  updateTimer(); fxStep(real * 1000);
}

/* ── スタート画面の設定 ── */
function showStart() {
  document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => {
    const k = row.dataset.opt;
    row.querySelectorAll('.mode-btn').forEach(b => { const on = String(opt[k]) === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); });
  });
  $('kr-diff-hint').textContent = T.diffHint[opt.diff];
  $('kr-lead').innerHTML = T.lead[opt.dir];
  const r = readJSON(REC_KEY, {})[opt.diff];
  $('kr-record').innerHTML = r ? T.recStart(DL(), r) : T.noRec(DL());
}
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => {
  const b = e.target.closest('.mode-btn'); if (!b) return;
  opt[row.dataset.opt] = b.dataset.v; quizAsk.pick(row.dataset.opt); saveJSON(OPT_KEY, opt); showStart();
  initAudio(); SND.select();
}));

/* ── 開始・終了 ── */
function startGame() {
  if (!SONGS) return;
  initAudio();
  $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden');
  document.body.classList.add('game-active'); window.scrollTo(0, 0);
  syncViewport(); showSound();
  if (!renderer) {
    try { initGL(); } catch (e) {
      console.error(e); quit(); $('kr-load').textContent = T.noWebgl; return;
    }
  }
  view.cur = null; layout();
  st.cam.pos.set(46, 34, 26); st.cam.look.set(0, 0, 0);
  if (!looping) { looping = true; lastReal = 0; lastG = 0; requestAnimationFrame(frame); }
  playGame();
}
function quit() {
  closeQuit(); yomi.stop();
  if (game.net) { const n = game.net; run++; game.net = null; n.leave(); } showNet('');
  run++; asking = null; ui.timer = null; cheerStop(0); cancelTactic(); tipClose(); heartStop(); game.tac = null; tacChip(); game.wind = null; windChip();
  for (const tw of [...tweens]) { tweens.delete(tw); tw.res(); }
  looping = false; fxList = []; lines = null;
  sky.p = []; sky.rockets = []; sky.flashes.forEach(f => scene.remove(f.s)); sky.flashes = []; sky.dirty = true;
  document.body.classList.remove('game-active');
  $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); $('kr-result').classList.add('hidden');
  $('kr-call').className = ''; $('kr-call').innerHTML = '';
  window.scrollTo(0, 0); showStart();
}
$('kr-start').addEventListener('click', startGame);

/* ── 合言葉でオンライン対戦（通信は js/karuta-baseball-net.js：かるたベースボールと共用。押したときだけ読み込む） ── */
let joining = null;   // 相手を待っている間だけ { cancel }
function netStart(s) {
  joining = null; $('kr-wait').close();
  const c = s.cfg, a = s.role === 'a';   // キックオフは、後から入った人がもう片方
  game.net = { my: { dir: c.dir, diff: c.diff, set: c.set, first: a === (c.first === 'first') ? 'first' : 'second' }, role: s.role, seed: s.seed >>> 0, get live() { return s.live; }, send: s.send, recv: s.recv, giveUp: s.giveUp, leave: s.leave };
  showNet(''); startGame();
}
async function netJoin() {
  if (!SONGS || joining) return;
  const box = $('kr-word'), word = box.value.trim().slice(0, 50), err = $('kr-word-err'); err.textContent = '';
  if (!word) { err.textContent = T.net.empty; box.focus(); return; }
  initAudio(); SND.select();   // 相手が来たときに音が出るように、押したときに用意する
  $('kr-wait-msg').textContent = T.net.joining; $('kr-invite').hidden = true; $('kr-wait').showModal();
  const me = joining = { cancel() {} };
  const fail = why => { if (joining !== me) return; joining = null; $('kr-wait').close(); err.textContent = T.net.fail[why] || T.net.fail.error; };
  try {
    netMod = netMod || await import('./karuta-baseball-net.js?20261220-02');
    if (joining !== me) return;
    const cfg = { v: NET_V, dir: opt.dir, diff: opt.diff, first: opt.first, set: opt.set };
    const room = await netMod.joinRoom(word, cfg, NET_V, {
      start: s => { if (joining === me) netStart(s); else s.leave(); },
      wait: () => { if (joining === me) { $('kr-wait-msg').textContent = T.net.wait(word); $('kr-invite').hidden = false; } },
      state: k => { if (!game.net) return; showNet(k); if (k === 'gone') $('kr-again').hidden = !$('kr-result').classList.contains('hidden'); },
      fail,
    }, 'karuta-rugby');
    if (joining === me) me.cancel = room.cancel; else if (!game.net) room.cancel();
  } catch (e) { console.error(e); fail('error'); }
}
$('kr-join').addEventListener('click', netJoin);
$('kr-word').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); netJoin(); } });
$('kr-wait').addEventListener('close', () => { if (joining) { const j = joining; joining = null; j.cancel(); } });   // やめる・Esc
$('kr-wait-cancel').addEventListener('click', () => $('kr-wait').close());
$('kr-invite').addEventListener('click', async () => {   // 合言葉の入ったリンクを送る（スマホは共有メニュー、パソコンはコピー）
  const word = $('kr-word').value.trim().slice(0, 50), url = `${location.origin}${location.pathname}?room=${encodeURIComponent(word)}`, text = T.net.invite(word);
  try {
    if (navigator.share) { await navigator.share({ title: document.title, text, url }); return; }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    const b = $('kr-invite'), label = b.textContent; b.textContent = T.net.copied; setTimeout(() => { b.textContent = label; }, 2000);
  } catch (e) { if (e && e.name !== 'AbortError') prompt(T.net.copied, url); }
});
if (params.get('room')) {   // 招待のリンクから開いた：合言葉を入れておく（音を鳴らすため、入るのはボタンを押してから）
  $('kr-word').value = params.get('room').slice(0, 50); $('kr-word-err').textContent = T.net.invited;
  setTimeout(() => $('kr-online').scrollIntoView({ block: 'center' }), 300);
}
async function netAgain() {   // もう一試合：2人とも押したら、キックオフを入れかえて始める
  const b = $('kr-again'), n = game.net, tok = run; b.disabled = true; b.textContent = T.net.againWait;
  n.send('r'); const s = await n.recv(true);
  if (tok !== run || game.net !== n) return;
  if (s !== 'r') { b.hidden = true; return; }
  n.my.first = n.my.first === 'first' ? 'second' : 'first';
  n.seed = (Math.imul(n.seed, 31) + 7) >>> 0; clearStage(); playGame();
}

/* ── 先に20首を見て覚える（かるたベースボールと同じ） ── */
function renderStudy() {
  const list = $('kr-study-list'); list.textContent = '';
  const ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(LANG).note : null;
  const nWeak = opt.set.filter(n => weak.has(n)).length;
  if (nWeak) list.insertAdjacentHTML('beforeend', `<p class="kr-weak-in">${T.weakIn(nWeak)}</p>`);
  [...opt.set].sort((a, b) => a - b).forEach(n => {
    const s = songOf(n), card = document.createElement('div'), pair = document.createElement('div');
    card.className = 'kr-study-card'; pair.className = 'kr-study-pair'; pair.setAttribute('aria-hidden', 'true');
    const w = weak.get(n);
    if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', `<p class="kr-weak-tag"><b>${T.weakTag}</b>${note ? note(w.ok, w.recent) : ''}</p>`); }
    const q = document.createElement('div');
    q.className = 'kr-sfuda kr-skami'; q.style.setProperty('--n', longest(kamiLines(n)));
    q.innerHTML = `<p>${kamiHTML(n)}</p>`;
    const ans = document.createElement('div'), p = document.createElement('p');
    ans.className = 'karuta_card kr-sfuda'; ans.appendChild(p);
    if (window.FudaFace) window.FudaFace.render(p, s.torihuda, { vcenter: true, big: true }); else p.innerHTML = s.torihuda;
    if (REV()) pair.append(q, ans); else pair.append(ans, q);
    card.appendChild(pair);
    card.insertAdjacentHTML('beforeend', `<p class="kr-study-uta" lang="ja"><span>${kanaKamiHTML(n)}</span>　<span>${kanaShimo(n)}</span></p>${EN && s.modern_en ? `<p class="kr-study-en">${s.modern_en}</p>` : ''}<p class="kr-study-poet"><a href="${poemPage(n)}" target="_blank" rel="noopener">${T.no(n, poetOf(s))}</a></p>`);
    list.appendChild(card);
  });
}
function openStudy() {
  if (!SONGS) return;
  $('kr-study-note').textContent = T.studyNote[opt.dir];
  renderStudy(); $('kr-swap-msg').textContent = '';
  document.documentElement.style.overflow = 'hidden'; $('kr-study').showModal(); $('kr-study-body').scrollTop = 0;
}
$('kr-study-btn').addEventListener('click', () => { initAudio(); SND.select(); openStudy(); });
$('kr-swap').addEventListener('click', () => {
  opt.set = newSet(opt.set); saveJSON(OPT_KEY, opt); renderStudy(); $('kr-study-body').scrollTop = 0; SND.select();
  const m = $('kr-swap-msg'); m.textContent = ''; setTimeout(() => { m.textContent = T.swapped(SET_N); }, 80);
});
$('kr-study-close').addEventListener('click', () => $('kr-study').close());
$('kr-study-start').addEventListener('click', () => { $('kr-study').close(); startGame(); });
$('kr-study').addEventListener('click', e => { if (e.target === $('kr-study')) $('kr-study').close(); });
$('kr-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; });
wireQuit($('kr-quit'), { text: () => (NET() ? T.net.quitAsk : T.quitAsk), now: () => !$('kr-result').classList.contains('hidden'), pause: pauseGame, resume: resumeGame, onQuit: quit });
const clearStage = () => { cheerStop(0); cancelTactic(); tipClose(); heartStop(); game.tac = null; tacChip(); game.wind = null; windChip(); for (const tw of [...tweens]) { tweens.delete(tw); tw.res(); } };
$('kr-again').addEventListener('click', () => { if (game.net) { netAgain(); return; } clearStage(); playGame(); });
$('kr-back').addEventListener('click', quit);
$('kr-sound').addEventListener('click', () => { opt.sound = opt.sound === 'on' ? 'off' : 'on'; saveJSON(OPT_KEY, opt); initAudio(); if (opt.sound !== 'on') { yomi.stop(); quizAsk.muted(); cheerStop(0); } showSound(); SND.select(); });
document.addEventListener('keydown', e => {
  if (!document.body.classList.contains('game-active') || e.altKey || e.ctrlKey || e.metaKey) return;
  if (reviewWait) { if (e.key === 'Enter') { e.preventDefault(); closeReview(false); } return; }
  if (tacWait) {
    const k = tacWait.keys['123456789'.indexOf(e.key)];
    if (k && e.key !== '') { e.preventDefault(); tacWait.choose(k); } else if (e.key === 'Enter') { e.preventDefault(); tacWait.go(); }
    return;
  }
  const i = '123456789'.slice(0, C.CONFIG.choices).indexOf(e.key);
  if (i >= 0 && asking) { const b = $('kr-choices').querySelectorAll('.kr-choice')[i]; if (b && !b.disabled) { e.preventDefault(); b.click(); } }
});
const relayout = () => { syncViewport(); if (document.body.classList.contains('game-active')) layout(); };
window.addEventListener('resize', relayout);
if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
$('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#kr-result-body, .kr-tac-in, .kr-review-in')) e.preventDefault(); }, { passive: false });

/* ── 起動 ── */
showStart();
$('kr-load').textContent = T.loading;
loadData().then(() => { $('kr-start').disabled = false; $('kr-join').disabled = false; $('kr-study-btn').disabled = false; $('kr-load').textContent = ''; }).catch(() => { $('kr-load').textContent = T.loadErr; });

if (DEBUG) {
  window.KR = {
    get m() { return game.m; }, get stats() { return game.stats; }, get asking() { return asking; }, get state() { return game.state; }, st, C, opt, teams, game,
    answer(right) { if (!asking) return false; const nums = [...$('kr-choices').querySelectorAll('.kr-choice')].map(b => Number(b.dataset.n)); pick(right ? asking.correct : nums.find(x => x !== asking.correct)); return true; },
    get tacOpen() { return !!tacWait; }, get reviewOpen() { return !!reviewWait; }, review(go = true) { if (reviewWait) closeReview(!go); }, tactic(k) { if (!tacWait) return false; tacWait.choose(k); tacWait.go(); return true; },
    start: startGame, quit, act, kickSetup, kickBall, setCarry, reviewHalf, focusOn, setFormation, poseOf: (t, i, kind, o) => act(teams[t][i], kind, o),
  };
}
