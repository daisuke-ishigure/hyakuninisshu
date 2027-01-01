/* 百人一首野球（karuta-baseball.html）の画面・音・3D・試合の流れ。ルールと試合の状態は js/hyakunin-baseball-core.js、歌は js/hyakunin.json。
   3D：three.js（karuta-baseball.html の import map。かるたボウリングと同じ版）。長さの単位はメートル、ホームベースが原点、マウンドは -z の向き。
   出題パネルは かるたボウリング（js/karuta-bowling.js の ask）と同じ見せ方：上の句の札（縦書き）と、下の句の取り札（js/fuda-face.js）3枚（CONFIG.choices）。
   1球の流れ：投手は球種・打者は打ち方を選ぶ（chooseTactic）→ ピッチャーが1問答える（時間を計る）→ 投げる → ボールが飛んでくる間にバッターが1問（スローモーション）→ 答えると一気にホームへ → 結果
   （答えた速さと作戦の相性で ホームラン・2塁打・ヒット・ゴロ・バント など。ゴロは守備がとって1塁へ投げてアウト）。球場はナイター（照明・星空）で、スタンドはホームの後ろまで一周。
   時計（gnow）は画面を見ていない間（タブの切り替えなど）止まるので、その間に時間切れにはならない。
   ?debug で window.HB（テスト用）、?debug&fast=8 で時間を8倍速にできる。 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as C from './hyakunin-baseball-core.js?20270101-11';
import { wireQuit, closeQuit } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';
import { askMode } from './quiz-ask.js?20261226-01';
import { gameVoice } from './game-voice.js?20261226-01';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const SPEED = DEBUG ? Math.max(1, Number(params.get('fast')) || 1) : 1;
const CANCEL = Symbol('cancel');
const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ── 設定と成績（この端末のブラウザだけに保存） ── */
const OPT_KEY = 'hyakunin-baseball-opt', REC_KEY = 'hyakunin-baseball-record';
const OPT_DEFAULT = { diff: 'normal', first: 'first', sound: 'on', voice: 'on', dir: 'kami', kmr: 'off', chara: 'panda' };   // dir：出題 'kami'＝上の句を見て下の句の札を選ぶ／'shimo'＝下の句の札を見て上の句を選ぶ
const OPT_VALUES = { diff: Object.keys(C.CONFIG.difficulty), first: ['first', 'second'], sound: ['on', 'off'], voice: ['on', 'ear', 'off'], dir: ['kami', 'shimo'], kmr: ['on', 'off'], chara: ['panda', 'lion'] };   // chara：あなたのチーム（相手はもう片方）    // kmr：上の句の決まり字を赤くする
function readJSON(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } }
const opt = Object.assign({ ...OPT_DEFAULT }, (() => { const v = readJSON(OPT_KEY, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; })());
Object.entries(OPT_VALUES).forEach(([k, vs]) => { if (!vs.includes(opt[k])) opt[k] = OPT_DEFAULT[k]; });
delete opt.innings;   // イニング数を選べたころの設定
// オンライン対戦（js/karuta-baseball-net.js）の間は、先に入った人の設定で2人とも遊ぶ（game.net.my）。opt は自分の設定のまま残す
const S = k => (game.net ? game.net.my[k] : opt[k]);
const D = () => C.CONFIG.difficulty[S('diff')];
const DL = k => T.diffLabel[k || opt.diff];   // 難易度の名前（core の label は日本語なので、画面にはこちらを使う）
const REV = () => S('dir') === 'shimo';   // 下の句を見て上の句を選ぶモード
const ansOf = n => plain(REV() ? songOf(n).first : songOf(n).second);   // 答えの句（まちがえたときに出す）
const kamiLines = n => songOf(n).yomihuda.split('<br>').slice(0, 3);   // 上の句の札の3行
// 上の句の札の HTML。設定「決まり字を赤く」がオンなら、頭から決まり字の字数（hyakunin.json の kimariji。行をまたぐこともある）を赤くする
// （字数だけを使う：決まり字は音で書いてあるので、札の字と違うことがある。かるたボウリングの kimarijiOf と同じ）
function kamiHTML(n) {
  let k = opt.kmr === 'on' ? [...(songOf(n).kimariji || '')].length : 0;
  return kamiLines(n).map(l => { const cs = [...l], m = Math.min(k, cs.length); k -= m; return m ? `<span class="hb-kmr">${cs.slice(0, m).join('')}</span>${cs.slice(m).join('')}` : l; }).join('<br>');
}
const longest = ls => Math.max(...ls.map(l => [...l].length));   // 一番長い行の字数（それに合わせて、できるだけ大きく書く）

/* ── 文言（英語版 karuta-baseball_en.html は <html lang="en">。札は日本語のまま、説明・表示は英語。かるたボウリングと同じしくみ） ── */
const EN = document.documentElement.lang === 'en';
const ORD = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const T = EN ? {
  pick: { pitch: 'Choose your pitch', swing: 'Choose your swing' },
  pitch: { straight: 'Fastball', curve: 'Curve', slider: 'Slider', fork: 'Forkball' }, swing: { power: 'Power', contact: 'Contact', bunt: 'Bunt' },
  good: { straight: 'Very fast', curve: 'Throws off timing', slider: 'Causes weak hits', fork: 'Gets big misses', power: 'Doubles and home runs', contact: 'Easy to get a hit', bunt: 'Moves runners up' },
  bad: { straight: 'Weak to Power', curve: 'Slow ball', slider: 'Weak to Bunt', fork: 'Hard to control', power: 'Easy to miss', contact: 'Few extra-base hits', bunt: 'You are usually out' },
  buntSafe: 'Out unless very fast', recent: { pitch: 'Their last swings', swing: 'Their last pitches' }, none: 'none yet', famTag: 'They’re used to it',
  edge: ['Even', 'You have the edge', 'They have the edge'], famCpu: (p, t) => `The ${t} are getting used to your ${p}!`, famMe: p => `You’re getting used to the ${p}!`,
  wildMe: 'Bad pitch! A big chance!', wildCpu: 'Your pitch slipped!', yourTime: (ok, t, p, per) => `<span>The pitcher was ${ok ? `right in ${t}s` : 'wrong'} → <b class="y">${p}</b>! You have <b class="y">${per}s</b></span>`,
  zone: { power: ['Home run', 'Double', 'Grounder', 'Late'], contact: ['HR', 'Hit', 'Grounder', ''], bunt: ['', 'Safe', 'Sacrifice', 'Fail'], buntOut: 'Out', two: '2B', chance: 'Home run chance' },
  take: 'Let it go', takeFork: 'A Forkball! Let it go and it may be a ball', cpuTake: '<span>The opponent let it go</span>',
  why: { take: 'Let it go', wrong: 'Wrong answer', timeup: 'Time’s up', late: 'Swung too late', whiff: 'Mis-hit', mishit: 'Mis-hit · ' },
  missNote: { whiff: 'The bat missed the ball', hrDouble: 'Mis-hit: home run chance → double', hrHit: 'Mis-hit: home run chance → single', hit: 'Mis-hit: double → single' },
  ball: 'Ball!', walk: 'Walk!', walkSub: `${C.CONFIG.ballsPerWalk} balls`, ballMsg: n => `<span>Ball ${n}</span>`, double: 'Double!', sac: 'Sacrifice bunt!', sacSub: 'Runners move up', squeeze: 'Squeeze!', buntHit: 'Safe bunt!', buntOut: 'Bunt failed!', buntOutSub: 'Out at first',
  focus: 'Focus', focusGo: 'Use focus!', focusHint: { pitch: 'Harder to hit', bat: 'Easier to hit' }, focusOn: 'Focused!', focusOff: 'Used up', focusCall: 'FOCUS!', focusSub: { pitch: 'A super pitch', bat: 'Much easier to hit' }, focusLabel: (v, u) => `Focus ${v}%, ${u} use${u === 1 ? '' : 's'} left`,
  net: {
    wait: w => `Waiting with the password “${w}”…`, joining: 'Connecting…', empty: 'Enter a password.', copied: 'Link copied', invite: w => `Let’s play Hyakunin Isshu baseball! Password: ${w}`,
    fail: { full: 'Two other players are already using this password. Please try another one.', version: 'One of you has an old version of the page open. Please both reload the page.', error: 'Could not connect. Please check your connection and try again.' },
    on: 'Online match', away: 'Your opponent lost connection. Waiting…', gone: 'Your opponent left. A robot is playing instead',
    pick: { pitch: 'The batter is choosing…', swing: 'The pitcher is choosing…' }, focus: 'Opponent’s focus!',
    rec: 'Online matches are not counted in your record.', again: 'Play again', againWait: 'Waiting for your opponent…', quitAsk: 'Quit? A robot will play on in your place.', invited: 'The password is filled in. Press “Play with a password”.',
  },
  board: 'HYAKUNIN ISSHU KARUTA BASEBALL', team: ['Pandas', 'Lions'], you: ' (you)', stamp: 'Correct',
  left: x => `⏱ ${x}s left`, sec: x => `⏱ ${x}s`, of: (e, l) => `⏱ ${e} / ${l}s`,
  ifNow: (pill, lim, kmh) => `<span>Correct now → ${pill}<br>The batter gets <b class="y">${lim}s</b> (${kmh} km/h)</span>`, ifNowBat: 'If you’re right now:',
  grade: ['Best', 'Good', 'Hittable', 'Risky'], gradeLong: ['Best pitch!', 'Good pitch', 'Hittable pitch', 'Risky pitch'], rate: p => `${p}% sure`,
  inning: (i, h) => `${h ? 'Bot' : 'Top'} ${ORD(i)}`, soundOn: '🔊 Sound', soundOff: '🔇 Sound', speed: k => `⚡ ${k} km/h`,
  youPitch: 'You are pitching', yourPoem: 'Your pitch', okIn: t => `Correct in ${t}s!`, late: 'Too slow', wrong: 'Wrong',
  answerIs: x => `. The answer: “<span class="ans" lang="ja">${x}</span>”`,
  lead: { kami: 'Look at the upper verse and choose the card with its lower verse.<br>The faster you answer, the farther the ball flies!', shimo: 'Look at the lower-verse card and choose its upper verse.<br>The faster you answer, the farther the ball flies!' },
  studyNote: { kami: 'Look at the right card (upper verse) and choose the left card (lower verse).', shimo: 'Look at the right card (lower verse) and choose the left card (upper verse).' },
  cpuPitchThink: 'The pitcher is thinking…', sign: 'Pitcher’s question', cpuPitchMsg: '<span>The pitcher is choosing a card</span>',
  res: { homerun: 'Home run challenge!', double: 'Double!', hit: 'Hit!', groundout: 'Grounder…', bunt: 'Sacrifice bunt!', buntout: 'Bunt failed…', strikeout: 'Strikeout' }, ratio: p => `${p}% of the time`,
  youBat: 'You are batting', batter: 'Batter',
  timeUp: 'Time’s up', no: (n, name) => `${n}. ${name}`,
  cpuBatThink: 'The batter is thinking…', cpuBatter: 'Batter’s question',
  cpuOk: (t, r) => `<span>The opponent was right in ${t}s → <b class="y">${r}</b></span>`, cpuNg: to => `<span><b class="ok">×</b>The opponent ${to ? 'ran out of time' : 'got it wrong'}!</span>`,
  hrc: 'Home run challenge!', cpuHrc: 'Opponent’s home run challenge',
  hrcMsg: (T, N) => `<span>Big hit! While the ball is flying (<b class="y">${T}s</b>), get all <b class="y">${N}</b> right for a home run!</span>`,
  cpuHrcMsg: (T, N) => `<span>Big hit! It’s a home run if the opponent gets all ${N} right in ${T}s</span>`,
  hrcTag: (i, N) => `Home run challenge ${i}/${N}`, hrcOk: (i, l) => `<span><b class="ok">○</b>Q${i} correct! ${l}s left</span>`,
  insHit: 'CRACK!', insGo: 'THUD!', insBunt: 'TAP!',
  homerun: 'HOME RUN!!', allOk: N => `All ${N} correct!`, flyout: 'Fly out!', flyoutSub: 'Just a pop fly… caught for an out',
  fence: 'Off the wall!', fenceSub: 'No home run… a hit', hit: 'Hit!', out: 'Out!',
  strike: 'Strike!', strikeSub: (why, n) => `${why} · strike ${n}`,
  swingK: 'Swing and a miss!', lookK: 'Caught looking!', ko: 'Strikeout!', batterOut: 'Batter out',
  order: (t, n) => `${t} · batter #${n}`, yourAtBat: '<span>Your turn at bat</span>', youThrow: '<span>You are pitching</span>',
  cpuPer: (ok, per) => `<span>${ok ? '' : 'You got it wrong, so '}the batter has <b class="y">${per}s</b></span>`,
  subOk: (t, r) => `${t}s (${r})`, strikeMsg: (n, left) => `<span>Strike ${n} · ${left} more and you’re out</span>`,
  runs: n => `${n} run${n > 1 ? 's' : ''}!`, scored: t => `${t} score`,
  meBat: t => `${t} (you) at bat`, cpuBat: t => `${t} at bat · you’re on defense`,
  inningCall: (extra, i, h) => `${extra ? 'Extra ' : ''}${h ? 'Bottom' : 'Top'} of the ${ORD(i)}`,
  inningSub: (t, extra, last) => `${t} at bat${extra ? ' (a tie ends in a draw)' : last ? ' (final inning)' : ''}`,
  change: 'Side retired', changeCall: 'Change!', cycle: 'Batted around', threeOuts: '3 outs', playball: 'Play ball!', gameOver: 'Game over',
  walkoff: 'Walk-off!', wins: t => `${t} win`, gameset: 'Game set',
  total: 'R', avgP: x => `${x}s`, avgB: x => `${x}s`, outcome: { win: 'You win!', lose: 'You lose…', draw: 'Draw' }, score: (a, b, me, cpu) => `${me} ${a} − ${b} ${cpu}`,
  stats: ['Home runs', 'Hits', 'Grounders / fly outs', 'Strikeouts', 'Batting: accuracy', 'Batting: avg. time', 'Pitching: avg. time', 'Outs you got'],
  rec: (l, r) => `${l} record: ${r.w} W ${r.l} L ${r.d} D`, missed: 'Poems you missed (tap to open the poem page)', noMiss: 'No mistakes. Well done!',
  diffLabel: { easy: 'Easy', normal: 'Normal', hard: 'Hard' },
  diffHint: { easy: 'More time when you bat (×1.3). The opponent is slower too.', normal: 'Normal time.', hard: 'Less time when you bat (×0.85). The opponent is faster and more accurate.' },
  recStart: (l, r) => `${l} record: <b>${r.w}</b> W <b>${r.l}</b> L <b>${r.d}</b> D`, noRec: l => `No games on ${l} yet.`,
  within: x => `within ${x}s`, rowIn: t => `Within ${t}s`, rowAt: t => `${t}s`, rowNg: 'Wrong / too slow',
  timeNote: (l, k, sc, mn, mx, pm) => `The table for ${l}, when you are batting. Your time is ${k} times the time the pitcher took to answer${sc !== 1 ? ` (×${sc} more on ${l})` : ''}, but never shorter than ${mn}s or longer than ${mx}s. A slower correct answer is a grounder (out). When you pitch, the batter’s time is the same as Normal on every level, and if you take ${pm}s it’s too slow (wrong).`,
  noWebgl: 'This device can’t display the 3D view.', weakIn: n => `${n} of these poem${n > 1 ? 's are' : ' is'} your weak card${n > 1 ? 's' : ''} (orange frame).`, weakTag: 'Weak card',
  swapped: n => `Switched to ${n} different poems.`, quitAsk: 'Quit the game?', loading: 'Loading poems…', loadErr: 'Failed to load. Please reload the page.',
} : {
  pick: { pitch: '球種を選ぼう', swing: '打ち方を選ぼう' },
  pitch: { straight: 'ストレート', curve: 'カーブ', slider: 'スライダー', fork: 'フォーク' }, swing: { power: 'パワー', contact: 'コンタクト', bunt: 'バント' },
  good: { straight: 'とても速い', curve: 'タイミングを外す', slider: '芯を外す', fork: '空振りをとれる', power: '2塁打・ホームラン', contact: 'ヒットになりやすい', bunt: 'ランナーを進める' },
  bad: { straight: 'パワーに弱い', curve: '球がおそい', slider: 'バントに弱い', fork: 'ボールになりやすい', power: '打ち損じやすい', contact: '長打は少ない', bunt: '打者はアウトになりやすい' },
  buntSafe: 'とても速くないとアウト', recent: { pitch: '相手の前の打ち方', swing: '相手の前の球' }, none: 'まだなし', famTag: '慣れ',
  edge: ['互角', 'あなたが有利', '相手が有利'], famCpu: (p, t) => `${t}が${p}に慣れてきた！`, famMe: p => `${p}に慣れてきた！`,
  wildMe: 'すっぽぬけた球だ！ チャンス！', wildCpu: 'すっぽぬけた！', yourTime: (ok, t, p, per) => `<span>ピッチャーは${ok ? `${t}秒で正解` : 'まちがえた'} → <b class="y">${p}</b>！ あなたの時間は <b class="y">${per}秒</b></span>`,
  zone: { power: ['ホームラン', '2塁打', 'ゴロ', '振り遅れ'], contact: ['HR', 'ヒット', 'ゴロ', ''], bunt: ['', 'セーフ', '送りバント', '失敗'], buntOut: 'アウト', two: '2塁', chance: 'ホームランチャンス' },
  take: '見送る', takeFork: 'フォークだ！ 見送ればボールかも', cpuTake: '<span>相手は見送った</span>',
  why: { take: '見送り', wrong: 'まちがい', timeup: '時間切れ', late: '振り遅れ', whiff: '打ち損じ', mishit: '打ち損じ・' },
  missNote: { whiff: 'バットがボールに当たらなかった', hrDouble: '打ち損じ：芯を外れて、ホームラン級が2塁打に', hrHit: '打ち損じ：芯を外れて、ホームラン級がヒットに', hit: '打ち損じ：芯を外れて、2塁打がヒットに' },
  ball: 'ボール！', walk: 'フォアボール！', walkSub: `${C.CONFIG.ballsPerWalk}ボールで1塁へ`, ballMsg: n => `<span>ボール${n}</span>`, double: '2塁打！', sac: '送りバント成功！', sacSub: 'ランナーが進んだ', squeeze: 'スクイズ成功！', buntHit: 'バントヒット！', buntOut: 'バント失敗！', buntOutSub: '1塁でアウト',
  focus: '集中力', focusGo: '集中する！', focusHint: { pitch: '打たれにくくなる', bat: '打ちやすくなる' }, focusOn: '発動中！', focusOff: '使いきった', focusCall: '集中！', focusSub: { pitch: '渾身の一球', bat: '球がよく見える' }, focusLabel: (v, u) => `集中力 ${v}%、あと${u}回`,
  net: {
    wait: w => `合言葉「${w}」で、相手を待っています…`, joining: 'つないでいます…', empty: '合言葉を入れてください。', copied: 'リンクをコピーしました', invite: w => `百人一首 かるたベースボールで対戦しよう！ 合言葉：${w}`,
    fail: { full: 'この合言葉は、ほかの2人が使っています。別の合言葉にしてください。', version: 'どちらかのページが古いようです。2人ともページを読み込み直してください。', error: 'つながりませんでした。通信を確かめて、もう一度お試しください。' },
    on: 'オンライン対戦', away: '相手の通信が切れました。待っています…', gone: '相手がいなくなったので、ロボットが代わっています',
    pick: { pitch: '相手が打ち方を選んでいます…', swing: '相手が球種を選んでいます…' }, focus: '相手が集中！',
    rec: 'オンライン対戦は、成績に数えません。', again: 'もう一試合', againWait: '相手の返事を待っています…', quitAsk: '試合をやめますか？ あなたの代わりにロボットが続けます。', invited: '招待された合言葉が入っています。「合言葉で対戦」を押してください。',
  },
  board: '時雨の百人一首 かるたベースボール', team: ['パンダ', 'ライオン'], you: '（あなた）', stamp: '正解',
  left: x => `⏱ 残り ${x}秒`, sec: x => `⏱ ${x}秒`, of: (e, l) => `⏱ ${e} / ${l}秒`,
  ifNow: (pill, lim, kmh) => `<span>いま正解すると ${pill}<br>相手の時間は <b class="y">${lim}秒</b>（球速 ${kmh}km/h）</span>`, ifNowBat: 'いま正解すると',
  grade: ['最高', 'よい', '甘い', '危ない'], gradeLong: ['最高の球！', 'よい球', '甘い球', '危ない球'], rate: p => `成功 ${p}%`,
  inning: (i, h) => `${i}回${h ? '裏' : '表'}`, soundOn: '🔊 音声', soundOff: '🔇 音声', speed: k => `⚡ 球速 ${k}km/h`,
  youPitch: 'あなたはピッチャー', yourPoem: 'あなたが投げる歌', okIn: t => `${t}秒で正解！`, late: '投げ遅れ', wrong: 'まちがい',
  answerIs: x => `　正解は「<span class="ans">${x}</span>」`,
  lead: { kami: '上の句を見て、下の句の札を選ぼう。<br>速く答えるほど、ボールは遠くへ飛ぶ！', shimo: '下の句の札を見て、上の句を選ぼう。<br>速く答えるほど、ボールは遠くへ飛ぶ！' },
  studyNote: { kami: '右の札（上の句）を見て、左の札（下の句）を選びます。', shimo: '右の札（下の句）を見て、左の札（上の句）を選びます。' },
  cpuPitchThink: '相手ピッチャーが考え中…', sign: 'ピッチャーへの問題', cpuPitchMsg: '<span>ピッチャーが札を選んでいます</span>',
  res: { homerun: 'ホームランチャレンジへ！', double: '2塁打！', hit: 'ヒット！', groundout: 'ゴロ…', bunt: '送りバント！', buntout: 'バント失敗…', strikeout: '三振' }, ratio: p => `時間の${p}%`,
  youBat: 'あなたはバッター', batter: 'バッター',
  timeUp: '時間切れ', no: (n, name) => `${n}番　${name}`,
  cpuBatThink: '相手バッターが考え中…', cpuBatter: 'バッターへの問題',
  cpuOk: (t, r) => `<span>相手は${t}秒で正解 → <b class="y">${r}</b></span>`, cpuNg: to => `<span><b class="ok">×</b>相手が${to ? '時間切れ' : 'まちがえた'}！</span>`,
  hrc: 'ホームランチャレンジ！', cpuHrc: '相手のホームランチャレンジ',
  hrcMsg: (T, N) => `<span>大きい当たり！ ボールが飛んでいる<b class="y">${T}秒</b>の間に、<b class="y">${N}問</b>全部正解でホームラン！</span>`,
  cpuHrcMsg: (T, N) => `<span>大きい当たり！ 相手が${T}秒の間に${N}問全部正解するとホームラン</span>`,
  hrcTag: (i, N) => `ホームランチャレンジ ${i}/${N}`, hrcOk: (i, l) => `<span><b class="ok">○</b>${i}問目 正解！　残り ${l}秒</span>`,
  insHit: 'カキーン！', insGo: 'ゴツッ！', insBunt: 'コツン！',
  homerun: 'ホームラン！！', allOk: N => `${N}問全部正解！`, flyout: 'フライアウト！', flyoutSub: '打ち上げただけ… とられてアウト',
  fence: 'フェンス直撃！', fenceSub: 'ホームランならず… ヒット', hit: 'ヒット！', out: 'アウト！',
  strike: 'ストライク！', strikeSub: (why, n) => `${why}　${n}ストライク`,
  swingK: '空振り！', lookK: '見逃し！', ko: '三振！', batterOut: 'バッターアウト',
  order: (t, n) => `${t}　${n}番バッター`, yourAtBat: '<span>あなたの打席です</span>', youThrow: '<span>あなたが投げます</span>',
  cpuPer: (ok, per) => `<span>${ok ? '' : 'まちがえたので '}相手バッターの時間は <b class="y">${per}秒</b></span>`,
  subOk: (t, r) => `${t}秒（${r}）`, strikeMsg: (n, left) => `<span>ストライク${n}　あと${left}つで三振</span>`,
  runs: n => `${n}点！`, scored: t => `${t}に得点`,
  meBat: t => `${t}チーム（あなた）の攻撃`, cpuBat: t => `${t}チームの攻撃　あなたは守り`,
  inningCall: (extra, i, h) => `${extra ? '延長 ' : ''}${i}回${h ? '裏' : '表'}`,
  inningSub: (t, extra, last) => `${t}の攻撃${extra ? '（同点なら引き分け）' : last ? '（最終回）' : ''}`,
  change: '攻守交代', changeCall: 'チェンジ！', cycle: '打者一巡', threeOuts: '3アウト', playball: 'プレイボール！', gameOver: '試合終了',
  walkoff: 'サヨナラ！', wins: t => `${t}の勝ち`, gameset: 'ゲームセット',
  total: '計', avgP: x => `${x}秒`, avgB: x => `${x}秒`, outcome: { win: 'あなたの勝ち！', lose: 'あなたの負け…', draw: '引き分け' }, score: (a, b, me, cpu) => `${me} ${a} − ${b} ${cpu}`,
  stats: ['ホームラン', 'ヒット', 'ゴロ・フライ', '三振', '打つ：正解率', '打つ：平均', '投げる：平均', 'うばったアウト'],
  rec: (l, r) => `${l}の成績：${r.w}勝 ${r.l}敗 ${r.d}分`, missed: 'まちがえた歌（タップで歌のページへ）', noMiss: 'まちがえた歌はありません。お見事！',
  diffLabel: { easy: 'やさしい', normal: 'ふつう', hard: 'むずかしい' },
  diffHint: { easy: 'あなたがバッターのときの時間が長め（1.3倍）。相手もゆっくり。', normal: 'ふつうの時間。', hard: 'あなたがバッターのときの時間が短め（0.85倍）。相手も速くて正確。' },
  recStart: (l, r) => `${l}の成績：<b>${r.w}</b>勝 <b>${r.l}</b>敗 <b>${r.d}</b>分`, noRec: l => `${l}は、まだ試合をしていません。`,
  within: x => `${x}秒以内`, rowIn: t => `${t}秒以内に正解`, rowAt: t => `${t}秒で正解`, rowNg: 'まちがい・投げ遅れ',
  timeNote: (l, k, sc, mn, mx, pm) => `「${l}」で、あなたがバッターのときの表です。ピッチャーが答えにかかった時間の${k}倍が、バッターの時間です${sc !== 1 ? `（「${l}」は、さらに${sc}倍）` : ''}。ただし${mn}秒より短く、${mx}秒より長くはなりません。それより遅い正解はゴロでアウトです。あなたがピッチャーのときは、相手バッターの時間はどの難易度でも「ふつう」と同じで、${pm}秒で投げ遅れ（不正解）です。`,
  noWebgl: 'この端末では3Dの画面を表示できません。', weakIn: n => `このうち${n}首が、あなたの苦手札です（オレンジの枠）。`, weakTag: '苦手札',
  swapped: n => `別の${n}首に入れ替えました。`, quitAsk: '試合をやめますか？', loading: '歌を読み込み中…', loadErr: '読み込みに失敗しました。ページを読み込み直してください。',
};
const TX = T;   // homerunChallenge の中では T が飛ぶ時間（秒）なので、文言は TX で引く
const poetOf = s => (EN ? s.name_en : s.name);   // 歌人の名前（英語版は hyakunin.json の name_en）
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
// set … 出題する20首（CONFIG.setSize）。「別の20首に入れ替える」まで、いつも同じ歌が出る（かるたボウリングと同じ。先に覚えてから遊べるように）。
const SET_N = C.CONFIG.setSize;
// met … これまでに出会った歌（最後まで遊んだ試合で、あなたが答えた歌。かるたボウリングと同じ）
if (!Array.isArray(opt.met)) opt.met = [];
opt.met = [...new Set(opt.met.filter(n => ALL.includes(n)))];
// 苦手札（js/karuta-analysis.js。この端末のブラウザだけに保存。かるたボウリング・かるた麻雀などと共通の記録）
const KA = () => window.KarutaAnalysis;
const weakNums = () => { const ka = KA(); return ka && ka.weakList ? ka.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; };
// 新しい20首：苦手札 → まだ出会っていない歌 → 出会った歌 → 今の20首 の順に選ぶ（かるたボウリングと同じ。入れ替えていけば、5回で100首すべてに出会える）
const newSet = (now = []) => {
  const weak = weakNums(), rest = ALL.filter(n => !now.includes(n) && !weak.includes(n));
  return [...weak, ...C.shuffle(rest.filter(n => !opt.met.includes(n))), ...C.shuffle(rest.filter(n => opt.met.includes(n))), ...C.shuffle(now.filter(n => !weak.includes(n)))].slice(0, SET_N);
};
if (!Array.isArray(opt.set) || opt.set.length !== SET_N || new Set(opt.set).size !== SET_N || !opt.set.every(n => ALL.includes(n))) opt.set = newSet();
saveJSON(OPT_KEY, opt);

/* ── 時計（タブを離れている間は止まる。オンライン対戦中は相手を待たせないよう止めない。?debug&fast で速くできる） ── */
let pausedAt = null, pausedTotal = 0;
const gnow = () => ((pausedAt ?? performance.now()) - pausedTotal) * SPEED;
function pauseGame() { if (pausedAt == null && !game.net) pausedAt = performance.now(); if (ac && !game.net) ac.suspend(); }
function resumeGame() { if (pausedAt != null) { pausedTotal += performance.now() - pausedAt; pausedAt = null; } if (ac && opt.sound === 'on') ac.resume(); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { pauseGame(); if (ac) ac.suspend(); } else resumeGame(); });

/* ── 音（ほとんどは Web Audio で作る。球を受ける・空振り・打球・得点・ホームラン・ホームランならず・花火は音のファイル sound/*.mp3。FILE_SND） ── */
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
const quizAsk = askMode({ quiz: 'hb-quiz', body: 'hb-qbody', opt, heard: () => !!ac && opt.sound !== 'off', now: () => gnow(), layout: () => layout(), song: n => songOf(n), rev: () => REV() });
/* 歌の読み上げ（js/game-voice.js） */
const yomi = gameVoice({ ask: quizAsk, ctx: () => ac, out: () => master, on: () => soundOn() && opt.voice !== 'off' });
// 音のファイル：[ファイル名, 音量]。catch（球を受ける音）は大きめ（ユーザー指定）。音声なしのときは読み込まない（音声ありにしたときに読み込む）。読み込む前は作った音で代わりに鳴らす
const FILE_SND = { catch: ['catch', 2.2], bat: ['bat', 1], point: ['point', 1], noPoint: ['no-point', 1], homerun: ['baseball-calvary-sting-long-sustain', 1], swing: ['swing', 1], hanabiRen: ['hanabi_renzoku', .8] };
const fileBuf = {};
let filesLoaded = false;
function loadFiles() {
  if (filesLoaded || !ac || opt.sound !== 'on') return;
  filesLoaded = true;
  Object.entries(FILE_SND).forEach(([k, [f]]) => {
    fetch(`sound/${f}.mp3?20261214-01`).then(r => r.arrayBuffer()).then(a => ac.decodeAudioData(a)).then(buf => { fileBuf[k] = buf; }).catch(() => {});
  });
}
// 音のファイルを鳴らす。まだ読み込めていなければ false（呼んだ側が作った音で代わりに鳴らす）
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
function noise(dur, { vol = .2, at = 0, freq = 1200, q = .8, to = null, attack = .005 } = {}) {
  if (!soundOn()) return;
  const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.linearRampToValueAtTime(0, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + .02);
}
const notes = (list, step, opts = {}) => list.forEach((f, i) => f && tone(f, step * .95, { ...opts, at: (opts.at || 0) + i * step }));
const SND = {
  select: () => tone(1320, .05, { vol: .08 }),
  ok: () => { tone(988, .07, { vol: .1 }); tone(1319, .12, { vol: .1, at: .07 }); },
  ng: () => tone(160, .3, { vol: .12 }),
  tick: () => tone(1760, .03, { vol: .06 }),
  windup: () => tone(330, .25, { vol: .05, type: 'triangle', to: 660 }),
  throw: () => noise(.35, { vol: .25, freq: 600, to: 3000, q: 1.5 }),
  throwFast: () => { noise(.22, { vol: .42, freq: 1400, to: 7000, q: 2 }); tone(90, .28, { type: 'sine', vol: .28, to: 38 }); },   // 160km 以上：鋭い「ビュッ」と、腹に響く「ドッ」
  swing: () => noise(.14, { vol: .3, freq: 2400, to: 900, q: 1.2 }),
  hit: () => { tone(2093, .05, { vol: .13 }); tone(1568, .12, { vol: .1, at: .04 }); noise(.08, { vol: .35, freq: 3000, q: .5 }); },
  mitt: () => noise(.07, { vol: .35, freq: 500, q: 1 }),
  strike: () => { tone(330, .12, { vol: .12 }); tone(247, .3, { vol: .12, at: .13 }); },
  out: () => notes([523, 392, 262], .13, { vol: .1 }),
  cheer: (vol = .16, dur = 1.6) => noise(dur, { vol, freq: 1100, q: .4, attack: .25 }),
  score: () => notes([784, 988, 1175, 1568], .08, { vol: .1 }),
  homerun: () => { notes([523, 659, 784, 1047, 0, 784, 1047], .1, { vol: .12 }); notes([262, 330, 392, 523, 0, 392, 523], .1, { vol: .07, type: 'triangle' }); },
  playball: () => notes([392, 523, 659, 784, 0, 659, 784], .11, { vol: .11 }),
  change: () => notes([659, 523, 392, 523, 659], .09, { vol: .1 }),
  win: () => { notes([523, 523, 523, 659, 0, 587, 659, 0, 784, 784, 1047], .12, { vol: .12 }); notes([262, 0, 262, 330, 0, 294, 330, 0, 392, 392, 523], .12, { vol: .07, type: 'triangle' }); },
  lose: () => notes([392, 370, 349, 330, 0, 262], .2, { vol: .1, type: 'triangle' }),
  focus: () => { notes([392, 523, 659, 784, 1047, 1319], .06, { vol: .1, type: 'triangle' }); noise(.9, { vol: .3, freq: 300, to: 5000, q: 1.2, attack: .3 }); tone(110, .8, { type: 'sine', vol: .25, to: 55, at: .36 }); },   // 集中力を使った
  full: () => notes([1047, 1319, 1568], .07, { vol: .08, type: 'triangle' }),   // 集中力が満タンになった
  fire: () => noise(.5, { vol: .18, freq: 400, to: 120, q: .7 }),
};
/* ボールが飛んでくる音：風を切る音が、近づくほど高く・大きくなる（スローモーションの間は低く、うなるように）。
   zoom() で最後の一瞬（ミットやバットまで）に「シュッ」と鋭く上がる。stop() で止める。
   fast（球速 FAST_KMH 以上。ユーザー指定）：風もうなりも高く・強く・細かく震え、空気を裂く「キーン」という高い音が加わる。最後の「シュッ」もより鋭く */
const FAST_KMH = 160;
function ballSound(total, fast = false) {
  if (!soundOn()) return { zoom() {}, stop() {} };
  const t = ac.currentTime, out = ac.createGain();
  out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(fast ? .2 : .12, t + .15); out.gain.linearRampToValueAtTime(fast ? .48 : .34, t + total);
  out.connect(master);
  // 風：帯域を絞った雑音。中心の高さがだんだん上がる
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), f2 = ac.createBiquadFilter();
  s.buffer = noiseBuf; s.loop = true;
  f.type = 'bandpass'; f.Q.value = fast ? 3 : 2.2; f.frequency.setValueAtTime(fast ? 480 : 260, t); f.frequency.exponentialRampToValueAtTime(fast ? 1700 : 900, t + total);
  f2.type = 'highpass'; f2.frequency.value = 120;
  s.connect(f); f.connect(f2); f2.connect(out); s.start(t);
  // 回転のうなり：低い音が細かく揺れる（縫い目が空気を切る感じ）
  const o = ac.createOscillator(), og = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(fast ? 105 : 70, t); o.frequency.exponentialRampToValueAtTime(fast ? 230 : 140, t + total);
  lfo.frequency.setValueAtTime(fast ? 26 : 14, t); lfo.frequency.linearRampToValueAtTime(fast ? 58 : 30, t + total); lg.gain.value = .35;
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
  og.gain.value = .25; lfo.connect(lg); lg.connect(og.gain);
  o.connect(lp); lp.connect(og); og.connect(out); o.start(t); lfo.start(t);
  const srcs = [s, o, lfo];
  if (fast) {   // 空気を裂く「キーン」：高い音がだんだん高く・大きくなる
    const w = ac.createOscillator(), wg = ac.createGain();
    w.type = 'sine'; w.frequency.setValueAtTime(1900, t); w.frequency.exponentialRampToValueAtTime(3400, t + total);
    wg.gain.setValueAtTime(0, t); wg.gain.linearRampToValueAtTime(.05, t + total * .6); wg.gain.linearRampToValueAtTime(.09, t + total);
    w.connect(wg); wg.connect(out); w.start(t); srcs.push(w);
  }
  let done = false;
  const stop = (at = 0, fade = .08) => {
    if (done) return; done = true;
    const e = ac.currentTime + at;
    out.gain.cancelScheduledValues(e); out.gain.setValueAtTime(out.gain.value, e); out.gain.linearRampToValueAtTime(0, e + fade);
    srcs.forEach(n => { try { n.stop(e + fade + .05); } catch (x) { /* もう止まっている */ } });
  };
  return {
    zoom(sec = .22) {   // 最後の一瞬：鋭く高く「シュッ」
      if (done) return; const e = ac.currentTime;
      f.frequency.cancelScheduledValues(e); f.frequency.setValueAtTime(f.frequency.value, e); f.frequency.exponentialRampToValueAtTime(fast ? 7800 : 5200, e + sec);
      f.Q.setValueAtTime(1.2, e);
      out.gain.cancelScheduledValues(e); out.gain.setValueAtTime(out.gain.value, e); out.gain.linearRampToValueAtTime(fast ? .95 : .75, e + sec * .85);
      o.frequency.cancelScheduledValues(e); o.frequency.setValueAtTime(o.frequency.value, e); o.frequency.exponentialRampToValueAtTime(420, e + sec);
      stop(sec, .05);
    },
    stop,
  };
}
let ballSnd = { zoom() {}, stop() {} };

/* 応援（太鼓と手拍子）：ピッチャーが考えている間だけ、攻めているチームの応援が聞こえる（ユーザー指定）。すべて Web Audio で作る。
   0＝パンダの応援「ドン・ドン・ドドドン」、1＝ライオンの応援「ドドドン・ドドドン・ドドドドドン」（少し高い太鼓）。
   後ろに小さく観客のざわめき。cheerStart(team) で始め、cheerStop() で小さくして止める */
const CHEER = [
  { step: .2, len: 8, hits: [0, 2, 4, 5, 6], f: 100 },
  { step: .18, len: 16, hits: [0, 1, 2, 4, 5, 6, 8, 9, 10, 11, 12], f: 128 },
];
function cheerDrum(out, t, f) {
  const o = ac.createOscillator(), g = ac.createGain();   // 胴の響き：低い音が少し下がりながら消える
  o.type = 'sine'; o.frequency.setValueAtTime(f * 1.7, t); o.frequency.exponentialRampToValueAtTime(f, t + .07);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.55, t + .006); g.gain.exponentialRampToValueAtTime(.001, t + .42);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + .45);
  const s = ac.createBufferSource(), lp = ac.createBiquadFilter(), g2 = ac.createGain();   // 皮を打つ「ドッ」
  s.buffer = noiseBuf; lp.type = 'lowpass'; lp.frequency.value = 700;
  g2.gain.setValueAtTime(.4, t); g2.gain.exponentialRampToValueAtTime(.001, t + .07);
  s.connect(lp); lp.connect(g2); g2.connect(out); s.start(t, Math.random() * 1.5); s.stop(t + .08);
}
function cheerClap(out, t) {   // 大勢の手拍子：少しずつずれた短い「パン」を重ねる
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
  out.gain.setValueAtTime(0, t0); out.gain.linearRampToValueAtTime(.55, t0 + .3); out.connect(yomi.bed());
  const bed = ac.createBufferSource(), lp = ac.createBiquadFilter(), bg = ac.createGain();   // 観客のざわめき
  bed.buffer = noiseBuf; bed.loop = true; lp.type = 'lowpass'; lp.frequency.value = 650; bg.gain.value = .07;
  bed.connect(lp); lp.connect(bg); bg.connect(out); bed.start(t0);
  const c = { out, bed, n: 0, next: t0 + .15, timer: 0 };
  const plan = () => {   // 少し先（0.3秒）までの太鼓と手拍子を予約する
    if (c.next < ac.currentTime) c.next = ac.currentTime + .05;   // タブを離れていた後などで遅れたら、今から続ける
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
const BASES = [[0, 0], [19.4, -19.4], [0, -38.8], [-19.4, -19.4]];   // ホーム・1塁・2塁・3塁（x, z）
const MOUND_Z = -18.4, FENCE_R = 96;
// フェンス（スタンドの前の壁）までの距離。phi はセンター（-z）からの角度。外野は FENCE_R、ファウルの側からホームの後ろへだんだん近くなる
const R_OF = phi => { const a = Math.abs(phi); if (a <= .8) return FENCE_R; if (a >= 1.75) return 27; const t = (a - .8) / .95; return FENCE_R + (27 - FENCE_R) * (1 - Math.cos(Math.PI * t)) / 2; };
const STAND_D = 52, STAND_H = 28.6, WALL_H = 3.4;   // スタンドの奥行き・高さ・フェンスの高さ
const POS = { c: [0, 1.15], f: [[16.5, -25], [8, -34], [-8, -34], [-16.5, -25], [-34, -66], [0, -80], [34, -66]] };   // 捕手・野手（1塁・2塁・遊撃・3塁・左翼・中堅・右翼）
const BATTER = [-.95, 0, .05];
const RELEASE = new THREE.Vector3(-.3, 1.15, MOUND_Z + .9), PLATE = new THREE.Vector3(.05, .55, .3), MITT = new THREE.Vector3(.05, .48, .85);
const TEAM_COL = [0x2f9e5a, 0xf08a1c];   // ユニフォームの色。0＝パンダチーム（竹の緑）・1＝ライオンチーム（オレンジ）
const SPECIES = ['panda', 'lion'];        // チームの動物（頭と手を、攻守に合わせて付け替える）
let aura = null;   // 集中力を使った選手のまわりの光
let renderer = null, scene = null, camera = null, ball = null, ballShadow = null, trail = [], glowTex = null, board3D = null, boardCtx = null;
const mats = {};
const figs = { field: [], pitcher: null, catcher: null, batter: null, runners: [] };

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 地面：上から見た球場（芝の刈り目・内野の土・ライン・外野の土のふち）を1枚の絵にする
const FIELD = { S: 280, cx: 0, cz: -95 };
function fieldTexture() {
  const N = 2048, { S, cx, cz } = FIELD, k = N / S;
  return canvasTex(N, N, g => {
    g.setTransform(k, 0, 0, k, -(cx - S / 2) * k, -(cz - S / 2) * k);
    g.fillStyle = '#3c8f38'; g.fillRect(cx - S / 2, cz - S / 2, S, S);
    // 刈り目（ホームから見て横じま）
    for (let z = 42; z > -240; z -= 7) { g.fillStyle = Math.floor(z / 7) % 2 ? '#45a141' : '#3a8a36'; g.fillRect(-160, z - 7, 320, 7); }
    // 外野のふち（フェンスの手前の土）
    g.fillStyle = '#a8703c'; g.beginPath(); g.arc(0, 0, FENCE_R, Math.PI + .1, -.1 + 2 * Math.PI); g.arc(0, 0, FENCE_R - 4.5, -.1 + 2 * Math.PI, Math.PI + .1, true); g.closePath(); g.fill();
    // 内野の土（マウンドを中心にした扇）とホームまわり
    g.save(); g.beginPath(); g.moveTo(0, 3); g.lineTo(-90, -87); g.lineTo(90, -87); g.closePath(); g.clip();
    g.fillStyle = '#b9773f'; g.beginPath(); g.arc(0, MOUND_Z, 29, 0, Math.PI * 2); g.fill(); g.restore();
    g.fillStyle = '#b9773f'; g.beginPath(); g.arc(0, 0, 4.2, 0, Math.PI * 2); g.fill();
    // 内野の芝（塁を結んだ四角の内側）
    const c0 = [0, -19.4], sh = .8, P = BASES.map(([x, z]) => [c0[0] + (x - c0[0]) * sh, c0[1] + (z - c0[1]) * sh]);
    g.fillStyle = '#41993d'; g.beginPath(); P.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath(); g.fill();
    // 塁のまわりの土・マウンド
    g.fillStyle = '#b9773f'; BASES.slice(1).forEach(([x, z]) => { g.beginPath(); g.arc(x, z, 2.6, 0, Math.PI * 2); g.fill(); });
    g.beginPath(); g.arc(0, MOUND_Z, 2.8, 0, Math.PI * 2); g.fill();
    // ライン（ファウルライン・バッターボックス）
    g.strokeStyle = '#f4f1e8'; g.lineWidth = .14;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(-FENCE_R * .707, -FENCE_R * .707); g.moveTo(0, 0); g.lineTo(FENCE_R * .707, -FENCE_R * .707); g.stroke();
    g.lineWidth = .08; [[-1.55, -.95], [.45, -.95]].forEach(([x, z]) => g.strokeRect(x, z, 1.1, 1.9));
  });
}
function crowdTexture() {
  return canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = '#2b3350'; g.fillRect(0, 0, w, h);
    const cols = ['#f4d35e', '#ee964b', '#f95738', '#fdfdfd', '#5fa8d3', '#c9e4ca', '#e9a6c9', '#8fd16a', '#d8342b', '#2a62c9'];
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
function ballTexture() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#fbfaf4'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d0283a'; g.lineWidth = 3; g.setLineDash([4, 4]);
    [0, Math.PI].forEach(ph => { g.beginPath(); for (let x = 0; x <= w; x += 2) { const y = h / 2 + Math.sin(x / w * Math.PI * 2 + ph) * h * .3; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); });
  });
}
// 一周のスタンド（帯）：phi を一周させて、内側 r0・外側 r1、高さ y0〜y1 の帯を作る（u は観客の絵のくり返し）
function ringStrip(fr0, fr1, y0, y1, uRep = 1, vRep = 1, N = 240) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const phi = -Math.PI + 2 * Math.PI * i / N, r = R_OF(phi), sx = Math.sin(phi), sz = -Math.cos(phi), r0 = fr0(r), r1 = fr1(r);
    pos.push(sx * r0, y0, sz * r0, sx * r1, y1, sz * r1); uv.push(i / N * uRep, 0, i / N * uRep, vRep);
    if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
function drawBoard3D() {   // センターの得点板（試合の点も出す）
  if (!boardCtx) return;
  const g = boardCtx, w = 1024, h = 320;
  g.fillStyle = '#0d2a1c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f4d35e'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
  g.fillStyle = '#f4d35e'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let fs = 64; do { g.font = `900 ${fs}px "Noto Sans JP", sans-serif`; } while (g.measureText(T.board).width > w - 60 && (fs -= 2) > 44);   // 長い名前は字を小さく
  g.fillText(T.board, w / 2, 62, w - 60);   // 電光掲示板のタイトル（それでも幅に入らないときは横に縮める）
  if (game.g) {
    const gg = game.g;
    g.font = '700 50px "Noto Sans JP", sans-serif';
    [0, 1].forEach(t => {
      const y = 158 + t * 88;
      g.fillStyle = charaOf(ownerOf(t)) === 0 ? '#7fe0a0' : '#ffc070'; g.textAlign = 'left'; g.fillText(teamName(t), 60, y);
      g.fillStyle = '#fff'; g.textAlign = 'center';
      for (let i = 0; i < Math.max(gg.innings, gg.inning); i++) g.fillText(String(gg.line[t][i] ?? ''), 420 + i * 120, y);
      g.fillStyle = '#f4d35e'; g.fillText(String(gg.score[t]), 860, y);
    });
  }
  if (board3D) board3D.material.map.needsUpdate = true;
}

/* 選手（2頭身。パンダチームはパンダ、ライオンチームはライオン。頭を大きくして、どちらのチームかすぐ分かるように）：
   胴・頭・帽子・腕・脚の部品を組み立てる。腕と脚は付け根で回せる（ポーズは pose* で動かす）。前は +z。
   パンダとライオンの頭を両方つくっておき、setSpecies で攻守のチームに合わせて付け替える（胸と背中のマークも） */
const HIP = .34, THIGH = .17, ARM = .36, HEAD_R = .36;   // 腰の高さ（太もも＋すね）・太ももの長さ   // 立ったときの腰の高さ・腕の長さ（肩から手まで）・頭の半径
const GEO = {};
function geos() {
  if (GEO.leg) return GEO;
  const R = HEAD_R;
  // ライオンのしっぽ：腰の後ろから下へたれて、先がくるんと上がる
  const tail = new THREE.CatmullRomCurve3([[0, 0, 0], [0, -.08, -.1], [0, -.06, -.22], [0, .06, -.3]].map(p => new THREE.Vector3(...p)));
  Object.assign(GEO, {
    thigh: new THREE.CapsuleGeometry(.095, .06, 6, 14), shin: new THREE.CapsuleGeometry(.08, .05, 6, 14), cuff: new THREE.CapsuleGeometry(.088, .02, 6, 14), joint: new THREE.SphereGeometry(.09, 16, 12),
    pelvis: new THREE.SphereGeometry(.2, 24, 14), round: new THREE.SphereGeometry(1, 18, 12), arm: new THREE.CapsuleGeometry(.072, .22, 4, 10), body: new THREE.CapsuleGeometry(.21, .06, 6, 24),
    sleeve: new THREE.CapsuleGeometry(.088, .05, 6, 14),
    head: new THREE.SphereGeometry(R, 28, 20),
    ear: new THREE.SphereGeometry(.1, 14, 10), patch: new THREE.SphereGeometry(.085, 14, 10), eye: new THREE.SphereGeometry(.036, 10, 8), dot: new THREE.SphereGeometry(.016, 8, 6),
    nose: new THREE.SphereGeometry(.045, 12, 8), muzzle: new THREE.SphereGeometry(.08, 14, 10), cheek: new THREE.SphereGeometry(.055, 12, 8), brow: new THREE.CapsuleGeometry(.014, .06, 3, 6),
    tuft: new THREE.SphereGeometry(.13, 12, 10), maneBack: new THREE.SphereGeometry(R * 1.1, 24, 16),
    tail: new THREE.TubeGeometry(tail, 16, .022, 8), tailTip: new THREE.SphereGeometry(.05, 10, 8), pandaTail: new THREE.SphereGeometry(.06, 12, 10),
    chest: new THREE.CylinderGeometry(.216, .216, .12, 24, 1, true, -.75, 1.5), back: new THREE.CylinderGeometry(.216, .216, .2, 24, 1, true, Math.PI - .8, 1.6),
    hand: new THREE.SphereGeometry(.07, 12, 10), belt: new THREE.CylinderGeometry(.214, .206, .045, 24),
    mitt: new THREE.SphereGeometry(.1, 12, 10), bat: new THREE.CylinderGeometry(.034, .017, .72, 12),
  });
  return GEO;
}
// ユニフォーム：白地に紺のたて縞（ピンストライプ）
function stripeTexture() {
  const t = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#f7f5ef'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a3f58'; for (let x = 4; x < w; x += 16) g.fillRect(x, 0, 2, h); });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// 胸の文字（PANDA／LIONS）・背中の文字と背番号。チームの色の文字に紺のふち
function letterTexture(kind, back) {
  const col = kind === 'panda' ? '#2f9e5a' : '#f08a1c', word = kind === 'panda' ? 'PANDA' : 'LIONS';
  const t = canvasTex(512, back ? 256 : 160, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.lineJoin = 'round';
    const txt = (s, y, size) => { g.font = `900 ${size}px "Arial Black", Arial, sans-serif`; g.lineWidth = size * .16; g.strokeStyle = '#26293d'; g.strokeText(s, w / 2, y, w * .92); g.fillStyle = col; g.fillText(s, w / 2, y, w * .92); };
    if (back) { txt(word, 78, 74); txt('8', 222, 150); } else txt(word, 118, 112);
  });
  return t;
}
// 閉じた目（まばたき）：下にふくらむ細い弧。顔の丸みに合わせて少し横へ向ける。ふだんは見えない（blinkStep で出す）
function lid(parent, x, y, z, r, mat) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = Math.atan2(x, z); g.visible = false; parent.add(g);
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, .008, 6, 14, Math.PI * .62), mat); m.rotation.z = Math.PI * 1.19; m.position.y = r * .75; g.add(m);
  return g;
}
function figure(teamMat, { mitt = false } = {}) {
  const G = geos(), R = HEAD_R, add = (parent, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const root = new THREE.Group(), hip = new THREE.Group(); hip.position.y = HIP; root.add(hip);
  const limb = (parent, x, y, len, geo, mat) => { const p = new THREE.Group(); p.position.set(x, y, 0); parent.add(p); const m = add(p, geo, mat, 0, -len / 2); return [p, m]; };
  // 脚：太もも（legL・legR、付け根は腰）とすね（kneeL・kneeR、付け根はひざ）に分けて、ひざを曲げられるようにする。
  // 太ももはたて縞のズボン、すねはひざの下までズボンのすそ、その下は黒いソックス（パンダは黒い足）とスパイク。ひざの曲げは +x（すねが後ろへ）
  const leg = x => {
    const thigh = new THREE.Group(); thigh.position.set(x, 0, 0); hip.add(thigh); add(thigh, G.thigh, mats.uni, 0, -.075);   // 太もも（丸くつなげて、つなぎ目が角ばらないように）
    const knee = new THREE.Group(); knee.position.y = -THIGH; thigh.add(knee);
    add(knee, G.joint, mats.uni);   // ひざ（曲げてもすき間や角が見えないように丸い玉でつなぐ）
    add(knee, G.cuff, mats.uni, 0, -.04); add(knee, G.shin, mats.sock, 0, -.085);
    add(knee, G.round, mats.dark, 0, -(HIP - THIGH) + .04, .04).scale.set(.08, .05, .13);   // スパイク（角のない丸い形）
    return [thigh, knee];
  };
  const [legL, kneeL] = leg(-.11), [legR, kneeR] = leg(.11);
  const torso = new THREE.Group(); hip.add(torso);
  add(torso, G.body, mats.uni, 0, .21);
  add(hip, G.pelvis, mats.uni, 0, -.01).scale.set(1, .55, .85);   // 腰まわり（胴と太ももをなめらかにつなぐ）
  add(torso, G.belt, mats.dark, 0, .12);   // ベルトは胴の丸みに合わせる（飛び出さない）
  const letters = [add(torso, G.chest, mats.chestPanda, 0, .24), add(torso, G.back, mats.backPanda, 0, .24)];
  letters.forEach(b => { b.castShadow = false; });
  // しっぽ（パンダは白くて丸い、ライオンは細くて先にふさ）
  const tails = { panda: add(hip, G.pandaTail, mats.pandaW, 0, .02, -.2), lion: new THREE.Group() };
  tails.lion.position.set(0, .04, -.19); hip.add(tails.lion); add(tails.lion, G.tail, mats.lion); add(tails.lion, G.tailTip, mats.mane, 0, .06, -.3);
  // 頭（大きく。帽子はかぶらない）
  const head = new THREE.Group(); head.position.y = .45 + R * .82; torso.add(head);
  // パンダ：白い顔・黒い丸い耳・たれ目の黒いもよう（白く光る目）・白い口もと・黒い鼻・ほっぺ
  const panda = new THREE.Group(); head.add(panda);
  const eyes = [], lids = [];   // まばたき：目（eyes）を消して、閉じた目（lids）を出す
  add(panda, G.head, mats.pandaW);
  [-1, 1].forEach(s => {
    add(panda, G.ear, mats.pandaB, s * R * .82, R * .7, -.02);
    const p = add(panda, G.patch, mats.pandaB, s * .13, .01, R * .84); p.scale.set(1, 1.4, .5); p.rotation.z = s * .55;
    const pe = add(panda, G.eye, mats.eyeW, s * .125, .035, R * .94); pe.scale.setScalar(.75); eyes.push(pe);
    lids.push(lid(panda, s * .125, .035, R * .94 + .012, .03, mats.eyeW));   // 黒いもようの上なので白
    add(panda, G.cheek, mats.cheek, s * .22, -.12, R * .72).scale.set(.9, .55, .35);
  });
  add(panda, G.muzzle, mats.pandaW, 0, -.11, R * .8).scale.set(1.35, .85, .7);
  add(panda, G.nose, mats.pandaB, 0, -.075, R * .98).scale.set(1.3, .85, .8);
  // ライオン：ふさふさのたてがみ（顔のまわりに房を並べる）・黄色い顔・丸い耳・まゆ・白い口もと・大きな目・こげ茶の鼻・ほっぺ
  const lion = new THREE.Group(); head.add(lion);
  add(lion, G.head, mats.lion);
  add(lion, G.maneBack, mats.mane, 0, .0, -.12).scale.set(1, 1, .72);
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2, rr = R * (k % 2 ? .98 : 1.06);
    add(lion, G.tuft, k % 2 ? mats.mane : mats.mane2, Math.cos(a) * rr, Math.sin(a) * rr - .01, -.06).scale.set(1, 1, .8);
  }
  [-1, 1].forEach(s => {
    add(lion, G.ear, mats.lion, s * R * .78, R * .8, .06).scale.setScalar(.75);
    add(lion, G.muzzle, mats.muzzle, s * .07, -.12, R * .8);
    const le = add(lion, G.eye, mats.eyeL, s * .12, .04, R * .87); le.scale.set(1.3, 1.5, 1);
    eyes.push(le, add(lion, G.dot, mats.eyeW, s * .11, .065, R * .97));
    lids.push(lid(lion, s * .12, .04, R * .87 + .036, .05, mats.noseL));
    const b = add(lion, G.brow, mats.mane, s * .12, .13, R * .9); b.rotation.z = Math.PI / 2 - s * .25;
    add(lion, G.cheek, mats.cheek, s * .21, -.06, R * .74).scale.set(.85, .5, .35);
  });
  add(lion, G.nose, mats.noseL, 0, -.05, R * .97).scale.set(1.4, .9, .9);
  // 腕：半そでのユニフォーム、その先はパンダは黒い腕、ライオンは紺のアンダーシャツ。手はバッティング手袋
  const [armL, armMeshL] = limb(torso, -.22, .33, ARM, G.arm, mats.pandaB), [armR, armMeshR] = limb(torso, .22, .33, ARM, G.arm, mats.pandaB);
  [armL, armR].forEach(a => { add(a, G.joint, mats.uni); add(a, G.sleeve, mats.uni, 0, -.06); });   // 肩は丸い玉＋そで（胴にめりこませて、つなぎ目を目立たせない）
  const hands = [add(armL, G.hand, mats.pandaB, 0, -ARM), add(armR, G.hand, mats.pandaB, 0, -ARM)];
  const mittMesh = mitt ? add(armR, G.mitt, mats.mitt, 0, -ARM - .03, .04) : null;   // グラブは左手（前が +z なので +x 側）
  scene.add(root);
  const f = { root, hip, torso, head, legL, legR, kneeL, kneeR, armL, armR, letters, tails, arms: [armMeshL, armMeshR], faces: { panda, lion }, hands, mitt: mittMesh, eyes, lids, blinkAt: 800 + Math.random() * 4000, blinkEnd: 0, t: Math.random() * 10 };
  setSpecies(f, 'panda');
  return f;
}
// パンダ／ライオンの頭・しっぽ・腕・手・胸と背中の文字を付け替える
function setSpecies(f, sp) {
  const P = sp === 'panda';
  f.faces.panda.visible = f.tails.panda.visible = P; f.faces.lion.visible = f.tails.lion.visible = !P;
  f.arms.forEach(a => { a.material = P ? mats.pandaB : mats.under; });
  f.hands.forEach(h => { h.material = P ? mats.pandaB : mats.glove; });
  f.letters[0].material = P ? mats.chestPanda : mats.chestLion; f.letters[1].material = P ? mats.backPanda : mats.backLion;
}
// キャッチャーの防具（参考画像に合わせる）：紺のヘルメットとストラップ、金属のマスク（顔の前のかご）、
// 胸に背番号のプロテクター、背中のたすきのベルト、すねのレガース、大きなミット
function catcherGear(f) {
  const R = HEAD_R, navy = mats.gear, mk = (geo, mat, parent, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  // ヘルメット（頭のてっぺん。耳は出る）とストラップ（頭のまわりと、前から上を通って後ろへ）
  mk(new THREE.SphereGeometry(R * 1.035, 28, 8, 0, Math.PI * 2, 0, Math.PI * .2), navy, f.head);
  mk(new THREE.TorusGeometry(R * 1.02, .026, 8, 40), navy, f.head, 0, .05).rotation.x = Math.PI / 2;
  mk(new THREE.TorusGeometry(R * 1.03, .026, 8, 30, Math.PI), navy, f.head).rotation.y = Math.PI / 2;
  // ライオンはたてがみで隠れるので、たてがみの上にもヘルメットの後ろとストラップをつける（ライオンの顔と一緒に表示）
  const lg = new THREE.Group(); lg.position.set(0, .02, -.1); f.faces.lion.add(lg);
  mk(new THREE.SphereGeometry(.43, 28, 8, 0, Math.PI * 2, 0, Math.PI * .2), navy, lg);
  mk(new THREE.TorusGeometry(.415, .03, 8, 40), navy, lg, 0, .04).rotation.x = Math.PI / 2;
  mk(new THREE.TorusGeometry(.43, .03, 8, 30, Math.PI), navy, lg).rotation.y = Math.PI / 2;
  // マスク：顔のまわりの紺のパッド＋金属の横の棒4本・たての棒3本
  const pad = mk(new THREE.TorusGeometry(.27, .04, 10, 32), navy, f.head, 0, -.03, R * .9); pad.scale.set(1, 1.15, .6);
  const CR = R * 1.13;
  [.13, .03, -.07, -.17].forEach(y => {
    const rr = Math.sqrt(CR * CR - y * y), arc = 1.9;
    mk(new THREE.TorusGeometry(rr, .013, 6, 28, arc), mats.cage, f.head, 0, y - .03).rotation.set(Math.PI / 2, 0, Math.PI / 2 - arc / 2);
  });
  [-.42, 0, .42].forEach(yaw => { const arc = 1.15; mk(new THREE.TorusGeometry(CR, .013, 6, 24, arc), mats.cage, f.head, 0, -.03).rotation.set(0, -Math.PI / 2 + yaw, -arc / 2 - .12); });
  // 胸のプロテクター（背番号8）と肩のパッド、背中のたすき（X）と横のベルト
  const chest = mk(new THREE.CylinderGeometry(.232, .222, .3, 28, 1, true, -1.05, 2.1), mats.protector, f.torso, 0, .25); chest.material.side = THREE.DoubleSide;
  [-1, 1].forEach(s => {
    mk(new THREE.SphereGeometry(.1, 14, 10), navy, f.torso, s * .2, .37, .02).scale.set(1, .6, 1);
    const st2 = mk(new THREE.BoxGeometry(.035, .36, .012), navy, f.torso, 0, .25, -.222); st2.rotation.z = s * .62;
  });
  mk(new THREE.CylinderGeometry(.226, .222, .035, 28, 1, true, Math.PI - 1.2, 2.4), navy, f.torso, 0, .16).material.side = THREE.DoubleSide;
  // レガース（ひざの玉とすね）
  [f.kneeL, f.kneeR].forEach(k => { mk(new THREE.SphereGeometry(.1, 14, 10), navy, k, 0, 0, .01); mk(new THREE.CapsuleGeometry(.095, .07, 6, 14), navy, k, 0, -.085, .008); });
  if (f.mitt) f.mitt.scale.set(1.55, 1.55, 1.1);   // キャッチャーミットは大きい
}
function poseReset(f) {
  f.hip.position.y = HIP; f.hip.rotation.set(0, 0, 0); f.torso.rotation.set(0, 0, 0);
  [f.legL, f.legR, f.armL, f.armR].forEach(l => { l.rotation.order = 'XYZ'; l.rotation.set(0, 0, 0); l.scale.set(1, 1, 1); });
  f.kneeL.rotation.set(0, 0, 0); f.kneeR.rotation.set(0, 0, 0);
}
function poseReady(f, now) {   // 野手：少し腰を落として構える
  poseReset(f); const b = Math.sin(now / 420 + f.t) * .02;
  f.hip.position.y = HIP - .04 + b; f.torso.rotation.x = .25; f.legL.rotation.set(-.4, 0, -.12); f.legR.rotation.set(-.4, 0, .12); f.kneeL.rotation.x = f.kneeR.rotation.x = .75;
  f.armL.rotation.set(-.7, 0, .25); f.armR.rotation.set(-.7, 0, -.25);
}
function poseRun(f, ph) {
  poseReset(f); const s = Math.sin(ph);
  f.hip.position.y = HIP - .02 + Math.abs(Math.cos(ph)) * .04; f.torso.rotation.x = .3;
  f.legL.rotation.x = s * .9 - .15; f.legR.rotation.x = -s * .9 - .15; f.kneeL.rotation.x = .25 + 1.1 * Math.max(0, s); f.kneeR.rotation.x = .25 + 1.1 * Math.max(0, -s); f.armL.rotation.x = -s * 1.1; f.armR.rotation.x = s * 1.1;
}
// キャッチャー：ひざを大きく開いて深くしゃがみ、ミット（左手）を胸の前に出して構える。右手はひざの間でサイン。
// 投げたボールが近づくと、ミットをボールのほうへのばしてとる（参考画像の READY / RECEIVING）
const _cv = new THREE.Vector3();
// 三振のあとの投げ返し（参考画像の POP UP → THROWING → FOLLOW-THROUGH）：立ち上がってボールを右手に持ちかえ、
// 左足をピッチャーのほうへ踏み出して投げる。右手・右足は -x 側（armL・legL）、ミットは armR
const CATCH_KEYS = {
  crouch:  { kL: 2.15, kR: 2.15, hy: -HIP * .48, ty: 0,  tx: .12, lL: [-1.3, -.75], lR: [-1.3, .75], aL: [-.55, 0, .45], aR: [-1.35, 0, .3] },
  pop:     { kL: .35, kR: .35, hy: -.04, ty: -.6, tx: .08, lL: [-.1, -.2],  lR: [-.2, .2],   aL: [2.6, 0, -.4],   aR: [-1.3, 0, -.2] },
  release: { kL: .45, kR: .3,  hy: -.05, ty: .3,  tx: .3,  lL: [.4, -.1],   lR: [-.7, .1],   aL: [-2.2, 0, .1],   aR: [-.5, 0, -.5] },
  follow:  { kL: 1.1, kR: .3,  hy: -.05, ty: .7,  tx: .45, lL: [.8, -.1],   lR: [-.5, .1],   aL: [-.4, 0, .8],    aR: [-.3, 0, -.3] },
};
function poseCatcher(f) {
  const c = st.catcher;
  if (c) {   // 投げ返し：pop（立つ）→ throw（投げる）→ back（しゃがみなおす）
    poseReset(f); const K = CATCH_KEYS, t = Math.min(1, (gnow() - c.t0) / c.dur);
    if (c.ph === 'pop') applyKeys(f, K.crouch, K.pop, ease(t));
    else if (c.ph === 'throw') { if (t < .45) applyKeys(f, K.pop, K.release, t / .45); else applyKeys(f, K.release, K.follow, ease((t - .45) / .55)); }
    else applyKeys(f, K.follow, K.crouch, ease(t));
    f.tails.lion.rotation.set(0, 0, 0);
    return;
  }
  poseReset(f); f.hip.position.y = HIP * .52; f.torso.rotation.x = .12;
  f.legL.rotation.set(-1.3, 0, -.75); f.legR.rotation.set(-1.3, 0, .75); f.kneeL.rotation.x = f.kneeR.rotation.x = 2.15;
  f.armR.rotation.set(-1.35, 0, .3); f.armL.rotation.set(-.55, 0, .45);
  f.tails.lion.rotation.set(-.5, 0, .9);   // しゃがむとしっぽは横へ出る
  const b = st.ball;
  if (b && (b.mode === 'pitch' || b.mode === 'catch') && ball.position.distanceTo(f.root.position) < 4) {
    f.root.updateMatrixWorld(true);
    aimArm(f.armR, f.torso.worldToLocal(_cv.copy(ball.position)));
  }
}
// ピッチャー：'set'（構え）→ 'windup'（ふりかぶる。この形のまま問題を考える）→ 'kick'（足を上げる）→ 'throw'（腕を振る）。t は 0〜1
// 右投げ。前は +z なので、右手・右足は -x 側（armL・legL）、グラブは左手（armR）。
// set（セット：胸の前で両手を合わせる）→ windup（体を横に向けて構える。この形のまま問題を考える）→ kick（左足を高く上げ、グラブを前へ）
// → throw：stride（左足を大きく踏み出し、ボールを持った右手を後ろへ）→ release（体を開いて、腕を上から前へ振る）→ follow（前かがみで右足が後ろに上がる）
//   hy＝腰の高さ（HIP からの差）、ty＝体の回り（－で横向き）、tx＝前かがみ、lL・lR＝右足・左足の [前後, 開き]、kL・kR＝右ひざ・左ひざの曲げ、aL・aR＝右腕・左腕の [前後, ひねり, 開き]
const PITCH_KEYS = {
  set:     { kL: .1,  kR: .1,  hy: 0,    ty: -.2,  tx: 0,    lL: [0, -.05],   lR: [0, .05],    aL: [-.9, 0, .45],   aR: [-.9, 0, -.45] },
  windup:  { kL: .2,  kR: .25, hy: -.01, ty: -.75, tx: -.05, lL: [0, -.08],   lR: [-.15, .1],  aL: [-1.25, 0, .5],  aR: [-1.25, 0, -.5] },
  kick:    { kL: .2,  kR: 1.9, hy: .01,  ty: -1.0, tx: -.12, lL: [0, -.05],   lR: [-1.15, .9], aL: [-1.0, 0, .55],  aR: [-.9, 0, 1.45] },
  stride:  { kL: .7,  kR: .55, hy: -.06, ty: -.6,  tx: .05,  lL: [.45, -.1],  lR: [-1.0, .35], aL: [1.5, 0, -1.35],  aR: [-1.3, 0, .8] },
  release: { kL: .5,  kR: .35, hy: -.06, ty: .35,  tx: .4,   lL: [.75, -.1],  lR: [-.7, .15],  aL: [-2.0, 0, -.5],  aR: [-.5, 0, -.6] },
  recv:    { kL: .1,  kR: .1,  hy: 0,    ty: -.1,  tx: .05,  lL: [0, -.05],   lR: [0, .05],    aL: [-.6, 0, .3],    aR: [-1.7, 0, .15] },   // 投げ返しをとる（グラブを前へ）
  follow:  { kL: 1.8, kR: .3,  hy: -.05, ty: .8,   tx: .65,  lL: [.45, -.1],  lR: [-.5, .1],   aL: [-.4, 0, .95],   aR: [-.35, 0, -.35] },
};
function posePitcher(f, ph, t) {
  poseReset(f);
  const K = PITCH_KEYS;
  let a = K.set, b = K.set, p = 0;
  if (ph === 'windup') { a = K.set; b = K.windup; p = ease(t); }
  else if (ph === 'recv') { a = K.set; b = K.recv; p = ease(t); }
  else if (ph === 'kick') { a = K.windup; b = K.kick; p = ease(t); }
  else if (ph === 'throw') {
    if (t < .4) { a = K.kick; b = K.stride; p = t / .4; }
    else if (t < .6) { a = K.stride; b = K.release; p = (t - .4) / .2; }
    else { a = K.release; b = K.follow; p = ease((t - .6) / .4); }
  }
  applyKeys(f, a, b, p);
}
// ピッチャー・キャッチャーの形（PITCH_KEYS・CATCH_KEYS の書き方）を a→b の間で p（0〜1）だけ進めて当てはめる
function applyKeys(f, a, b, p) {
  const L = k => a[k] + (b[k] - a[k]) * p, V = (k, n) => a[k][n] + (b[k][n] - a[k][n]) * p;
  f.hip.position.y = HIP + L('hy'); f.hip.rotation.y = L('ty') * .4;
  f.torso.rotation.set(L('tx'), L('ty') * .6, 0);
  f.legL.rotation.set(V('lL', 0), 0, V('lL', 1)); f.legR.rotation.set(V('lR', 0), 0, V('lR', 1));
  f.kneeL.rotation.x = L('kL'); f.kneeR.rotation.x = L('kR');
  f.armL.rotation.set(V('aL', 0), V('aL', 1), V('aL', 2)); f.armR.rotation.set(V('aR', 0), V('aR', 1), V('aR', 2));
}
// バッター（右打ち）：swing 0（構え）→ .18（ため：前の足を上げて、手を引く）→ .32（振り出し）→ .45（当たる）→ .7（振り抜く）→ .85（前の肩の外を回る）→ 1（振り切り）。
// 形は「root から見た向き」で決める（+x＝ピッチャー、+z＝ホームベース、高さは地面から）。
//   grip＝バットを握る所、dir＝バットの向き（構えはバットを立てて後ろの肩の上、振り終わりは首の後ろ。頭が大きいので、頭に当たらない向き）、hip・tor＝腰・肩の回り（ピッチャーのほうへ開く）、lean＝前かがみ、hy＝腰の高さ（HIP からの差）、
//   fz・fx＝前の足（ピッチャー側）の開き・上げ、bz・bx＝後ろの足、kf・kb＝前・後ろのひざの曲げ（太ももは曲げた分の半分だけ前へ出して、足を腰の下に保つ）。腰から回り、肩・腕・バットがあとから回ってくる
// 毎回、握る所を胴の座標に直してバットを置き、両手を握る所へ向ける（手がバットから離れない）
const BAT_KEYS = [   // ユーザーの参考の絵（構え→振り出し→インパクト→フォロースルー→フィニッシュの5コマ）に合わせた形
  { s: 0,   grip: [-.18, .76, .26],  dir: [-.5, .82, -.05],  hip: 0,    tor: -.45, lean: .1,  hy: -.04, fz: .18, fx: 0,    bz: -.2,  bx: 0,   kf: .35, kb: .35 },   // 構え：バットを立てて後ろの肩の上
  { s: .18, grip: [-.26, .78, .2],   dir: [-.25, .95, -.05], hip: -.14, tor: -.6,  lean: .08, hy: -.03, fz: .42, fx: -.3,  bz: -.2,  bx: 0,   kf: .9,  kb: .4 },    // ため：前の足を上げて、手を引く
  { s: .32, grip: [-.14, .52, .22],  dir: [-.72, -.38, .58], hip: .25,  tor: -.05, lean: .17, hy: -.06, fz: .38, fx: -.08, bz: -.26, bx: .08, kf: .45, kb: .5 },   // 振り出し：手を後ろの腰まで下ろし、バットの先は低く後ろに残す
  { s: .45, grip: [.04, .47, .28],   dir: [-.15, -.42, 1],   hip: .6,   tor: .45,  lean: .22, hy: -.07, fz: .34, fx: .05,  bz: -.3,  bx: .18, kf: .32, kb: .58 },  // インパクト：バットの先が少し下を向いて、低めをとらえる
  { s: .7,  grip: [.24, .66, .2],    dir: [.62, .55, -.56],  hip: .9,   tor: .95,  lean: .14, hy: -.05, fz: .3,  fx: .05,  bz: -.22, bx: .32, kf: .2,  kb: .6 },   // フォロースルー：ピッチャー側の斜め上へ振り抜く（顔の前は通らない）
  { s: .85, grip: [.3, .78, .04],    dir: [.15, .45, -.88],  hip: .95,  tor: 1.1,  lean: .09, hy: -.04, fz: .29, fx: .03,  bz: -.17, bx: .41, kf: .18, kb: .7 },   // 前の肩の外を回って後ろへ
  { s: 1,   grip: [.26, .86, -.2],   dir: [-.92, .18, -.2],  hip: 1.0,  tor: 1.2,  lean: .04, hy: -.03, fz: .28, fx: 0,    bz: -.12, bx: .5,  kf: .15, kb: .8 },   // フィニッシュ：首の後ろでバットが水平
];
const BAT_PATH = new THREE.CatmullRomCurve3(BAT_KEYS.map(k => new THREE.Vector3(...k.grip)));   // 握る所は弧をえがいて動く
const CHEST = new THREE.Vector3(0, .28, .16), _v2 = new THREE.Vector3(), _v = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
function aimArm(arm, target) {   // 腕（肩が付け根）を target（胴の座標）へ向け、届くように少しだけ伸び縮みさせる
  _d.copy(target).sub(arm.position); const len = _d.length();
  arm.quaternion.setFromUnitVectors(DOWN, _d.divideScalar(len)); arm.scale.y = Math.max(.7, Math.min(1.3, len / ARM));
}
function poseBatter(f, sw) {
  poseReset(f);
  sw = Math.max(0, Math.min(1, sw));
  let i = 0; while (i < BAT_KEYS.length - 2 && sw > BAT_KEYS[i + 1].s) i++;
  const a = BAT_KEYS[i], b = BAT_KEYS[i + 1], p = (sw - a.s) / (b.s - a.s), L = k => a[k] + (b[k] - a[k]) * p;
  // 腰・胴・脚（脚は腰が回っても足が地面で回らないよう、腰の回りを打ち消す）
  f.hip.position.y = HIP + L('hy'); f.hip.rotation.y = L('hip');
  f.torso.rotation.set(L('lean'), L('tor') - L('hip'), 0);
  f.legR.rotation.order = f.legL.rotation.order = 'YXZ';
  f.legR.rotation.set(L('fx') - L('kf') / 2, -L('hip'), L('fz')); f.legL.rotation.set(L('bx') - L('kb') / 2, -L('hip'), L('bz'));
  f.kneeR.rotation.x = L('kf'); f.kneeL.rotation.x = L('kb');
  // 握る所とバットの向き（root の座標 → 胴の座標）
  f.root.updateMatrixWorld(true);
  const grip = BAT_PATH.getPoint((i + p) / (BAT_KEYS.length - 1), _v);
  f.torso.worldToLocal(f.root.localToWorld(grip));
  _d.set(...a.dir).normalize().lerp(_d.clone().set(...b.dir).normalize(), p).normalize();
  _d.applyQuaternion(f.root.getWorldQuaternion(_q)).applyQuaternion(f.torso.getWorldQuaternion(_q).invert());
  f.batPivot.position.copy(grip); f.batPivot.quaternion.setFromUnitVectors(UP, _d);
  // 両手：下の手（ピッチャー側の腕）は握る所、上の手（キャッチャー側の腕）はそのすぐ上（手と手がくっつく）。
  // どちらの腕もとどくように、握る所が肩から遠いときは胸の前へ寄せる（片手で持っているように見えないように）
  const top = _v2.copy(grip).addScaledVector(_d, .12), far = ARM * 1.28;
  for (let k = 0; k < 12 && (grip.distanceTo(f.armR.position) > far || top.distanceTo(f.armL.position) > far); k++) {
    grip.lerp(CHEST, .2); top.copy(grip).addScaledVector(_d, .12);
  }
  f.batPivot.position.copy(grip);
  aimArm(f.armR, grip); aimArm(f.armL, top);
}


function initGL() {
  const canvas = $('hb-canvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .95;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0b1328, 220, 700);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose();
  camera = new THREE.PerspectiveCamera(40, 1, .1, 1200);

  // 夜空（上が濃い紺、地平線は照明でうっすら明るい）と星
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, map: canvasTex(8, 256, (g, w, h) => {
    const r = g.createLinearGradient(0, 0, 0, h); r.addColorStop(0, '#02040c'); r.addColorStop(.38, '#081230'); r.addColorStop(.5, '#22325a'); r.addColorStop(1, '#22325a'); g.fillStyle = r; g.fillRect(0, 0, w, h);
  }) }));
  scene.add(sky);
  const sp = []; for (let i = 0; i < 700; i++) { const a = Math.random() * Math.PI * 2, e = .12 + Math.random() * 1.3, R = 850; sp.push(Math.cos(e) * Math.cos(a) * R, Math.sin(e) * R, Math.cos(e) * Math.sin(a) * R); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.6, sizeAttenuation: false, fog: false })));
  // 照明：弱い空の光と、照明塔からの強い光（影は1つの光だけ）
  scene.add(new THREE.HemisphereLight(0x8ea4d8, 0x1d2a18, .3));
  const sun = new THREE.DirectionalLight(0xf4f7ff, 1.5); sun.position.set(-26, 70, 30); sun.target.position.set(0, 0, -20);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005;
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 10, far: 170 }); scene.add(sun, sun.target);

  mats.white = new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: .7 });
  mats.dark = new THREE.MeshStandardMaterial({ color: 0x1d1d24, roughness: .6 });
  mats.pandaW = new THREE.MeshStandardMaterial({ color: 0xfbfbf8, roughness: .8 });
  mats.pandaB = new THREE.MeshStandardMaterial({ color: 0x232229, roughness: .7 });
  mats.lion = new THREE.MeshStandardMaterial({ color: 0xf3b64a, roughness: .75 });
  mats.mane = new THREE.MeshStandardMaterial({ color: 0xb4561c, roughness: .9 });
  mats.muzzle = new THREE.MeshStandardMaterial({ color: 0xfff1d8, roughness: .8 });
  mats.noseL = new THREE.MeshStandardMaterial({ color: 0x5a2e16, roughness: .5 });
  mats.eyeW = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .2, emissive: 0xffffff, emissiveIntensity: .3 });
  mats.cheek = new THREE.MeshStandardMaterial({ color: 0xff9aa8, roughness: .8 });
  mats.gear = new THREE.MeshStandardMaterial({ color: 0x2a3150, roughness: .45 });   // キャッチャーの防具（紺）
  mats.cage = new THREE.MeshStandardMaterial({ color: 0xc9ced8, metalness: .85, roughness: .3 });   // マスクの金属
  mats.protector = new THREE.MeshStandardMaterial({ roughness: .5, map: canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#2a3150'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 3;
    for (let y = 22; y < h; y += 34) { g.beginPath(); g.moveTo(w * .3, y); g.lineTo(w * .7, y); g.stroke(); }
    g.fillStyle = '#e8eaf2'; g.font = '900 64px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.fillText('8', w / 2, 92);
  }) });
  mats.uni = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: .75 });   // たて縞のユニフォーム
  mats.sock = new THREE.MeshStandardMaterial({ color: 0x202128, roughness: .8 });
  mats.under = new THREE.MeshStandardMaterial({ color: 0x2a2e45, roughness: .8 });   // ライオンのアンダーシャツ
  mats.glove = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: .6 });   // ライオンのバッティング手袋
  mats.mane2 = new THREE.MeshStandardMaterial({ color: 0xc8742a, roughness: .9 });
  mats.eyeL = new THREE.MeshStandardMaterial({ color: 0x3b2412, roughness: .3 });
  mats.chestPanda = new THREE.MeshStandardMaterial({ map: letterTexture('panda', false), transparent: true, alphaTest: .3, roughness: .7, side: THREE.DoubleSide }); mats.chestLion = new THREE.MeshStandardMaterial({ map: letterTexture('lion', false), transparent: true, alphaTest: .3, roughness: .7, side: THREE.DoubleSide });   // 胸・背中の文字
  mats.backPanda = new THREE.MeshStandardMaterial({ map: letterTexture('panda', true), transparent: true, alphaTest: .3, roughness: .7, side: THREE.DoubleSide }); mats.backLion = new THREE.MeshStandardMaterial({ map: letterTexture('lion', true), transparent: true, alphaTest: .3, roughness: .7, side: THREE.DoubleSide });
  mats.mitt = new THREE.MeshStandardMaterial({ color: 0x7a4a1c, roughness: .5 });
  mats.field = new THREE.MeshStandardMaterial({ color: TEAM_COL[1], roughness: .55 });   // 守っているチームの色
  mats.bat = new THREE.MeshStandardMaterial({ color: TEAM_COL[0], roughness: .55 });     // 攻めているチームの色
  mats.wood = new THREE.MeshStandardMaterial({ color: 0xd8a868, roughness: .45 });

  // 地面（球場の絵）
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const ft = fieldTexture(); ft.anisotropy = aniso;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.S, FIELD.S), new THREE.MeshStandardMaterial({ map: ft, roughness: .95 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(FIELD.cx, 0, FIELD.cz); ground.receiveShadow = true; scene.add(ground);
  const outer = new THREE.Mesh(new THREE.CircleGeometry(700, 48), new THREE.MeshStandardMaterial({ color: 0x3a7a35, roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -.05; scene.add(outer);
  // 塁・ホームベース・マウンド
  const baseGeo = new THREE.BoxGeometry(.42, .07, .42), baseMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .6 });
  BASES.slice(1).forEach(([x, z]) => { const b = new THREE.Mesh(baseGeo, baseMat); b.position.set(x, .035, z); b.rotation.y = Math.PI / 4; b.receiveShadow = true; scene.add(b); });
  const hp = new THREE.Shape(); hp.moveTo(-.22, -.22); hp.lineTo(.22, -.22); hp.lineTo(.22, 0); hp.lineTo(0, .22); hp.lineTo(-.22, 0); hp.closePath();
  const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(hp, { depth: .03, bevelEnabled: false }), baseMat); plate.rotation.x = -Math.PI / 2; plate.position.set(0, .005, 0); scene.add(plate);
  const mound = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, .25, 32), new THREE.MeshStandardMaterial({ color: 0xb9773f, roughness: 1 }));
  mound.position.set(0, .125, MOUND_Z); mound.receiveShadow = true; scene.add(mound);
  const rubber = new THREE.Mesh(new THREE.BoxGeometry(.6, .04, .15), baseMat); rubber.position.set(0, .27, MOUND_Z); scene.add(rubber);
  // フェンス（上に黄色い線）と、ホームの後ろまで一周するスタンド（観客）
  const wall = new THREE.Mesh(ringStrip(r => r, r => r, 0, WALL_H), new THREE.MeshStandardMaterial({ color: 0x1f5a36, roughness: .8, side: THREE.DoubleSide }));
  scene.add(wall);
  const line = new THREE.Mesh(ringStrip(r => r - .06, r => r - .06, WALL_H - .18, WALL_H), new THREE.MeshBasicMaterial({ color: 0xf4d35e, side: THREE.DoubleSide }));
  scene.add(line);
  const ct = crowdTexture(); ct.wrapS = ct.wrapT = THREE.RepeatWrapping; ct.anisotropy = aniso;
  const stands = new THREE.Mesh(ringStrip(r => r + .5, r => r + STAND_D, WALL_H, WALL_H + STAND_H, 70, 5), new THREE.MeshStandardMaterial({ map: ct, roughness: .9, side: THREE.DoubleSide }));
  scene.add(stands);
  const rim = new THREE.Mesh(ringStrip(r => r + STAND_D, r => r + STAND_D + 2, WALL_H + STAND_H, WALL_H + STAND_H + 2.5), new THREE.MeshStandardMaterial({ color: 0x3a4260, roughness: .6, side: THREE.DoubleSide }));
  scene.add(rim);
  // 照明塔（スタンドの上。光る照明と、ぼんやりした光の輪）
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x6a7080, metalness: .6, roughness: .4 }), lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  const halo = canvasTex(128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,240,1)'); r.addColorStop(.18, 'rgba(255,250,220,.75)'); r.addColorStop(.5, 'rgba(200,220,255,.18)'); r.addColorStop(1, 'rgba(200,220,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  [-.62, .62, -1.45, 1.45, -2.45, 2.45].forEach(phi => {
    const r = R_OF(phi) + STAND_D + 4, x = Math.sin(phi) * r, z = -Math.cos(phi) * r, h = WALL_H + STAND_H + 26;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.7, 1.1, h, 8), poleMat); pole.position.set(x, h / 2, z); scene.add(pole);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(14, 7, .8), lampMat); lamp.position.set(x, h + 2, z); lamp.lookAt(0, 10, -30); scene.add(lamp);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: .9 }));
    glow.scale.set(60, 60, 1); glow.position.set(x * .985, h + 2, z * .985); scene.add(glow);
    const spot = new THREE.SpotLight(0xf6f8ff, .55, 0, .55, .7, 0); spot.position.set(x, h + 2, z); spot.target.position.set(x * .15, 0, -30 + z * .05); scene.add(spot, spot.target);
  });
  // センターの得点板
  const bc = document.createElement('canvas'); bc.width = 1024; bc.height = 320; boardCtx = bc.getContext('2d');
  const bt = new THREE.CanvasTexture(bc); bt.colorSpace = THREE.SRGBColorSpace; bt.anisotropy = aniso;
  board3D = new THREE.Mesh(new THREE.PlaneGeometry(48, 15), new THREE.MeshBasicMaterial({ map: bt, fog: false }));
  board3D.position.set(0, 46, -150); scene.add(board3D);
  const bframe = new THREE.Mesh(new THREE.BoxGeometry(50, 17, 1), mats.dark); bframe.position.set(0, 46, -150.6); scene.add(bframe);
  const bleg = new THREE.Mesh(new THREE.BoxGeometry(3, 14, 1), mats.dark); bleg.position.set(0, 33, -150.6); scene.add(bleg);
  drawBoard3D();
  if (document.fonts) document.fonts.load('900 64px "Noto Sans JP"').then(drawBoard3D).catch(() => {});

  // 選手
  figs.pitcher = figure(mats.field, { mitt: true }); figs.pitcher.root.position.set(0, .25, MOUND_Z);
  figs.catcher = figure(mats.field, { mitt: true }); figs.catcher.root.position.set(POS.c[0], 0, POS.c[1]); figs.catcher.root.rotation.y = Math.PI;
  catcherGear(figs.catcher);
  figs.field = POS.f.map(([x, z]) => { const f = figure(mats.field, { mitt: true }); f.home = new THREE.Vector3(x, 0, z); f.root.position.copy(f.home); f.root.lookAt(0, 0, 0); return f; });
  figs.batter = figure(mats.bat); figs.batter.root.position.set(...BATTER); figs.batter.root.rotation.y = Math.PI / 2;
  const bp = new THREE.Group(); figs.batter.torso.add(bp); figs.batter.batPivot = bp;
  const bat = new THREE.Mesh(geos().bat, mats.wood); bat.position.y = .34; bat.castShadow = true; bp.add(bat);
  figs.runners = [0, 1, 2, 3].map(() => { const f = figure(mats.bat); f.root.visible = false; return f; });

  // ボール（見やすいよう本物より大きめ）・影・光の尾
  ball = new THREE.Mesh(new THREE.SphereGeometry(.13, 24, 16), new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: .45, emissive: 0xffffff, emissiveIntensity: .15 }));
  ball.castShadow = true; ball.visible = false; scene.add(ball);
  const sh = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(0,0,0,.5)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(.6, .6), new THREE.MeshBasicMaterial({ map: sh, transparent: true, depthWrite: false }));
  ballShadow.rotation.x = -Math.PI / 2; ballShadow.visible = false; scene.add(ballShadow);
  initSkyFireworks();
  const glow = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,240,180,1)'); r.addColorStop(.4, 'rgba(255,200,80,.6)'); r.addColorStop(1, 'rgba(255,160,40,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffc23a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); scene.add(aura);
  glowTex = { gold: glow, white: canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.45, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); }) };
  trail = Array.from({ length: 24 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    s.visible = false; scene.add(s); return s;
  });
}

/* ── 3D の動き（毎フレーム、状態 st から決める） ── */
const st = {
  pitcher: { ph: 'set', t0: 0, dur: 1 },
  catcher: null,       // 投げ返しの動き { ph: 'pop'|'throw'|'back', t0, dur }（null はしゃがんで構える）
  swing: { from: 0, to: 0, t0: 0, dur: 1 },
  ball: null,          // { mode: 'pitch'|'zoom'|'catch'|'fly', ... }
  runners: [],         // { f, path:[塁…], t0, seg（1区間のミリ秒）, done }
  chase: null,         // { f, from, to, t0, dur }
  cam: { mode: 'overview', pos: new THREE.Vector3(0, 30, 40), look: new THREE.Vector3(0, 0, -40), tPos: new THREE.Vector3(), tLook: new THREE.Vector3(), fov: 0, near: 0, shake: 0 },
  hist: [],
};
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const pickOne = list => list[Math.floor(Math.random() * list.length)];
const lerp = (a, b, p) => a + (b - a) * p;
const ease = p => 1 - (1 - p) * (1 - p);
const pitchPos = p => { const v = RELEASE.clone().lerp(PLATE, p); v.y += Math.sin(Math.PI * p) * .35; v.x += Math.sin(p * Math.PI) * .12; return v; };
// 球種ごとの曲がり（どれも最後はバットの届く所に来る）。b … { type, brk（曲がりの大きさ）, see（斜め上から見るので、カーブとフォークは大きめに）, drop・side（打たれない球が最後にそれる分） }
function breakPos(p, b) {
  const v = pitchPos(p), k = b.brk ?? 1;
  if (b.type === 'curve') { v.y += Math.sin(Math.PI * p) * 1.05 * k; v.x += Math.sin(Math.PI * p) * (b.see ? 1.3 : .7) * k; }   // 山なりに大きく曲がる
  else if (b.type === 'slider') v.x -= Math.sin(Math.PI * Math.pow(p, 1.9)) * .95 * k;                          // 途中から横にすべる
  else if (b.type === 'fork') v.y += p * (1 - Math.pow(p, b.see ? 10 : 7)) * (b.see ? 1.15 : .62) * k;                                        // まっすぐ来て、手前でストンと落ちる
  if (b.drop) v.y -= b.drop * Math.pow(p, 8);
  if (b.side) v.x += b.side * Math.pow(p, 3);
  return v;
}

function setPitcher(ph, dur = 1) { st.pitcher = { ph, t0: gnow(), dur }; }
function swingNow(now) { const s = st.swing; const p = s.dur ? Math.min(1, (now - s.t0) / s.dur) : 1; return lerp(s.from, s.to, p); }
function swingTo(to, dur) { const now = gnow(); st.swing = { from: swingNow(now), to, t0: now, dur }; }
/* 球の動きを見せる（startPitch の shape.see。いまは投げる側・打つ側とも）：
   答えている間は半分の所（SEE_END）までしか来ない。答えたあと、残りをゆっくり（zoomBall の slow）飛ばして、手元の曲がり・落ちを見せる。
   光の尾は球種の色（作戦の札 --tc と同じ色を、明るくしたもの） */
const SEE_END = .5, SEE_SEC = .7;
const TRAIL_COL = { straight: 0xff5a48, curve: 0x3f9dff, slider: 0x0c9a78, fork: 0xb07bff };
// 投げる：qClock（問題に答えている間だけ進む時計）で、全体の時間 total のうち 88% の所まで進む（スローモーション）
function startPitch(totalSec, shape = {}) {
  st.ball = { mode: 'pitch', total: totalSec * 1000, q: 0, end: shape.see ? SEE_END : .88, ...shape };
  ball.visible = true; ballShadow.visible = true; st.hist = [];
}
function zoomBall(sec = .22, miss = null, hit = '') {   // miss … 打たれない球のとき、最後にそれる分 { drop, side }
  const b = st.ball;
  const from = b && b.mode === 'pitch' ? Math.min(b.end, b.q / b.total * b.end) : .88, see = !!(b && b.see);
  if (see) sec = SEE_SEC + (SEE_END - from) * .4;   // 早く答えたときは、まだ遠いので少し長く
  st.ball = { mode: 'zoom', from, t0: gnow(), dur: sec * 1000, type: b && b.type, brk: b && b.brk, side: b && b.side, see, to: hit && !hit.startsWith('miss') ? HIT_AT : 1, ...miss };
  eye.miss = hit.startsWith('miss');
  if (hit) {   // 'swing'・'bunt'：目線のバットに当たる。'miss…'：空振り（missLate は振り遅れ、missBunt はバントの空振り）
    eyeRig(); const P = charaOf(0) === 0; eye.hands.forEach(h => { h.material = P ? mats.pandaB : mats.glove; }); eye.arms.forEach(a => { a.material = P ? mats.pandaB : mats.under; });
    eye.at = breakPos(HIT_AT, st.ball); eye.bunt = hit === 'bunt' || hit === 'missBunt'; eye.mode = 'in';
    if (eye.miss) { eye.at.y += .34; eye.t0 = gnow(); eye.hitMs = sec * (hit === 'missLate' ? 1150 : 900); }   // バットはボールの上を通る
    if (!eye.bunt) wait(eye.miss ? Math.max(0, eye.hitMs - 300) : sec * 620).then(() => { if (!playFile('swing')) SND.swing(); }, () => { /* やめたとき */ });
    if (!eye.miss) $('hb-quiz').classList.add('away');   // 当たるときは画面いっぱいに
  }
  if (!see) { st.cam.fov = 9; st.cam.shake = .35; speedLines(sec * 1000 + 120); }
  ballSnd.zoom(sec / SPEED);
  $('hb-info').classList.toggle('see', see);   // スローの間は、球筋にかかる札（集中力・球速・作戦）を消す
  return wait(sec * 1000).finally(() => $('hb-info').classList.remove('see'));
}
// 空振りのときは sound/catch.mp3（見逃しは作った音）
async function catchBall(swung = false) { st.ball = { mode: 'catch', from: ball.position.clone(), t0: gnow(), dur: 140 }; await wait(160); if (!playFile('catch')) SND.mitt(); st.cam.shake = .15; if (st.cam.mode === 'batEye') st.cam.mode = 'bat'; }   // とった音は sound/catch.mp3（読み込み前は合成音）
// 打球：いまの位置から target へ、flight 秒で落ちる放物線
function launch(target, flight) {
  const s = ball.position.clone(), T = flight, g = 9.8;
  const v = v3((target.x - s.x) / T, (target.y - s.y + .5 * g * T * T) / T, (target.z - s.z) / T);
  st.ball = { mode: 'fly', s, v, g, t0: gnow(), T: T * 1000 };
}
function stepBall(dt) {
  const b = st.ball;
  if (!b) { ball.visible = false; ballShadow.visible = false; trail.forEach(t => { t.visible = false; }); return; }
  const now = gnow();
  if (b.mode === 'pitch') {
    if (asking || b.force) b.q += dt;
    b.p = Math.min(b.end, b.q / b.total * b.end); ball.position.copy(breakPos(b.p, b));
    ball.rotation.x -= dt * .02;
  } else if (b.mode === 'zoom') {
    const p = Math.min(1, (now - b.t0) / b.dur);
    b.p = lerp(b.from, b.to ?? 1, b.see ? p * (.7 + .3 * p) : p * p); ball.position.copy(breakPos(b.p, b));
    ball.rotation.x -= dt * .06;
  } else if (b.mode === 'catch') {
    const p = Math.min(1, (now - b.t0) / b.dur);
    ball.position.copy(b.from.clone().lerp(MITT, p));
  } else if (b.mode === 'roll') {   // ゴロ：小さくはねながら転がる
    const p = Math.min(1, (now - b.t0) / b.dur), x = lerp(b.s.x, b.to.x, p), z = lerp(b.s.z, b.to.z, p);
    ball.position.set(x, .13 + Math.abs(Math.sin(p * Math.PI * (b.bounces || 4))) * (b.hb ?? .9) * (1 - p), z);
    ball.rotation.x -= dt * .04;
  } else if (b.mode === 'hrfly') {   // ホームランチャレンジ：答えている間だけ進む（rush＝失敗したとき、残りを一気にフェンスまで）
    if (b.rush) b.q = lerp(b.rush.q0, b.T, Math.min(1, (now - b.rush.t0) / b.rush.dur));
    else if (asking || b.force) b.q = Math.min(b.T, b.q + dt);
    const t = b.q / 1000;
    ball.position.set(b.s.x + b.v.x * t, b.s.y + b.v.y * t - .5 * b.g * t * t, b.s.z + b.v.z * t);
    ball.rotation.x -= dt * .05;
  } else if (b.mode === 'fly') {
    const t = Math.min(b.T, now - b.t0) / 1000;
    ball.position.set(b.s.x + b.v.x * t, b.s.y + b.v.y * t - .5 * b.g * t * t, b.s.z + b.v.z * t);
    ball.rotation.x -= dt * .05;
  }
  ball.visible = true;
  // 遠くへ飛んでも見えるよう、カメラから離れるほど大きく見せる
  const far = Math.max(1, camera.position.distanceTo(ball.position) / 14);
  ball.scale.setScalar(far);
  ballShadow.visible = ball.position.y < 40; ballShadow.position.set(ball.position.x, .02, ball.position.z);
  ballShadow.material.opacity = Math.max(.15, 1 - ball.position.y / 25);
  // 光の尾（ボールのうしろ。速いほど長く見える）
  st.hist.unshift(ball.position.clone()); if (st.hist.length > 30) st.hist.length = 30;
  const on = b.mode !== 'catch', step = b.mode === 'pitch' ? 2 : 1;
  const see = b.see && on, N = see ? trail.length : 10;
  trail.forEach((s, i) => {
    const m = s.material; m.map = see ? glowTex.white : glowTex.gold; m.color.setHex(see ? TRAIL_COL[b.type] : 0xffffff); m.blending = see ? THREE.NormalBlending : THREE.AdditiveBlending;
    if (i >= N) { s.visible = false; return; }
    const q = see ? b.p - (i + 1) * .018 : 0, p = see ? (q > 0 ? breakPos(q, b) : null) : st.hist[Math.min(st.hist.length - 1, (i + 1) * step)];   // 球種の色の尾は、通ってきた道すじにそのまま残す
    s.visible = on && !!p; if (p) s.position.copy(p);
    s.scale.setScalar(see ? (.4 - i * .011) * far : (.5 - i * .03) * far);
    m.opacity = on ? (see ? (b.mode === 'pitch' ? .4 : .85) : b.mode === 'pitch' ? .3 : .55) * (1 - i / N) : 0;
  });
}
// まばたき：2〜6秒ごとに 0.13秒だけ目を閉じる（ときどき2回続けて）。選手ごとにばらばら（かるたラグビーと同じ）
const BLINK_MS = 130;
function blinkStep(f, now) {
  if (!f || !f.lids) return;
  const show = closed => { f.eyes.forEach(e => { e.visible = !closed; }); f.lids.forEach(l => { l.visible = closed; }); };
  if (f.blinkEnd) {   // 閉じている。コマ落ちしても、閉じた目が少なくとも1コマは描かれる
    if (now < f.blinkEnd && now > f.blinkEnd - BLINK_MS * 4) return;
    f.blinkEnd = 0; show(false);
    f.blinkAt = now + (Math.random() < .15 ? 150 : 2000 + Math.random() * 4000);
  } else if (now >= f.blinkAt) {
    if (now > f.blinkAt + 30000) { f.blinkAt = now + 500 + Math.random() * 4000; return; }   // 時計が大きく飛んだとき
    f.blinkEnd = now + BLINK_MS; show(true);
  }
}
function stepFigures(now) {
  [figs.pitcher, figs.catcher, figs.batter, ...figs.field, ...figs.runners].forEach(f => blinkStep(f, now));
  const pp = st.pitcher, pc = st.chase && st.chase.f === figs.pitcher ? st.chase : null;
  if (pc) {   // ゴロをとりに行くピッチャー
    const p = Math.min(1, (now - pc.t0) / pc.dur); figs.pitcher.root.position.copy(pc.from.clone().lerp(pc.to, ease(p)));
    if (p < 1) { figs.pitcher.root.lookAt(pc.to.x, 0, pc.to.z); poseRun(figs.pitcher, now / 70); } else { figs.pitcher.root.lookAt(0, 0, 0); poseReady(figs.pitcher, now); }
  } else posePitcher(figs.pitcher, pp.ph, Math.min(1, (now - pp.t0) / pp.dur));
  poseCatcher(figs.catcher);
  poseBatter(figs.batter, swingNow(now)); stepEyeBat(now);
  if (aura) {
    const on = auraOn(), f = game.g && C.playerBatting(game.g) ? figs.batter : figs.pitcher, m = aura.material;
    m.opacity += ((on && f.root.visible ? .75 + Math.sin(now / 90) * .2 : 0) - m.opacity) * .15; aura.visible = m.opacity > .02;
    aura.position.copy(f.root.position).setY(f.root.position.y + 1.15); aura.scale.set(2.6, 2.9 + Math.sin(now / 130) * .2, 1);
  }
  // 野手（打球を追う人だけ走る）
  figs.field.forEach(f => {
    const c = st.chase && st.chase.f === f ? st.chase : st.chase2 && st.chase2.f === f ? st.chase2 : null;
    if (c) {
      const p = Math.min(1, (now - c.t0) / c.dur);
      f.root.position.copy(c.from.clone().lerp(c.to, ease(p)));
      if (p < 1) { f.root.lookAt(c.to.x, 0, c.to.z); poseRun(f, now / 70); } else { f.root.lookAt(0, 0, 0); poseReady(f, now); }
    } else poseReady(f, now);
  });
  // ランナー
  st.runners.forEach(r => {
    const f = r.f, segs = r.path.length - 1;
    if (segs <= 0) { poseReady(f, now); return; }
    const k = Math.min(segs, Math.max(0, (now - r.t0) / r.seg)), i = Math.min(segs - 1, Math.floor(k)), fr = k - i;
    const a = BASES[r.path[i] % 4], b = BASES[r.path[i + 1] % 4];
    f.root.position.set(lerp(a[0], b[0], fr), 0, lerp(a[1], b[1], fr));
    if (k < segs) { f.root.lookAt(b[0], 0, b[1]); poseRun(f, now / 65); }
    else { poseReady(f, now); f.root.lookAt(0, 0, 0); if (r.path[segs] === 4) f.root.visible = false; }
    if (k >= segs && !r.done) { r.done = true; if (r.path[segs] === 4 && !fileBuf.point) SND.score(); }   // 得点の音は、ファイルがあれば「N点！」のときに1回（sound/point.mp3）
  });
}
/* あなたが打つときのカメラ：構えは、キャッチャーの背後からピッチャーを真正面に見る（back）。ピッチャーが投げると、スーッとバッターの目線（eye）へ進む。
   答えたあとは、目でボールを追う（batEye）。near … 画角をせまくして、ボールを大きく見せる（半分、度） */
// あなたが投げて、相手が答えている間：札の領域の高さ（縦長。画面の高さに対して）・幅（横長。画面の幅に対して）・カメラ（テレビの中継のように、センターのうしろの高い所から望遠で。
// ピッチャーのすぐうしろからだと、球がまっすぐ遠ざかるだけで動きが見えない）
const PIT_VIEW = { panel: .5, side: .4, pos: [-2.2, 5.5, -34], look: [-.4, 1.6, 0], near: 12 };
function setWatch(on) { if (view.watch === on) return; view.watch = on; layout(); }
const BAT_CAM = { back: [0, 2.4, 8.5], backLook: [0, -.35, MOUND_Z], eye: [-.4, 1.3, 1.2], eyeLook: [-.1, 2.6, MOUND_Z], near: 12, hitNear: 7 };
// カメラ：バッターのうしろ（あなたが打つ）・ピッチャーのうしろ（あなたが投げる）・打球を追う・球場全体
function stepCamera(real) {
  const c = st.cam, b = ball.position;
  switch (c.mode) {
    case 'bat': c.tPos.set(...BAT_CAM.back); c.tLook.set(...BAT_CAM.backLook); break;
    case 'batSlow': c.tPos.set(...BAT_CAM.eye); c.tLook.set(...BAT_CAM.eyeLook); break;
    case 'batEye': c.tPos.set(...BAT_CAM.eye); {   // ボールのほうへ、向きで寄せる（近くに来ても画面から出ないように）
      const e = c.tPos, far = v3(...BAT_CAM.eyeLook).sub(e).normalize(); c.tLook.copy(b).sub(e).normalize().lerp(far, .3).multiplyScalar(18).add(e); break;
    }
    case 'pitch': c.tPos.set(1.5, 2.9, MOUND_Z - 6.6); c.tLook.set(-.2, .75, -1); break;
    case 'pitchSlow': c.tPos.set(...PIT_VIEW.pos); c.tLook.set(...PIT_VIEW.look); break;   // 動かさない（球の曲がりがわかるように）
    case 'follow': c.tLook.copy(b); c.tPos.set(b.x * .3, Math.max(6, b.y * .45 + 5), Math.max(-30, 11 + b.z * .25)); break;
    case 'infield': c.tPos.set(b.x * .35, 10, 13); c.tLook.set(b.x * .6, 0, Math.max(-24, Math.min(-12, b.z))); break;
    case 'sky': c.tPos.set(0, 3, 14); c.tLook.set(0, 72, -140); break;   // ホームランの花火：ホームの後ろから外野の夜空を見上げる
    case 'free': break;   // テスト用（?debug で tPos・tLook を直接決める）
    default: c.tPos.set(0, 24, 16); c.tLook.set(0, 0, -44); break;   // overview（ホームの後ろのスタンドの手前、高い所から）
  }
  if (eye.mode === 'out') c.tPos.set(...BAT_CAM.eye);   // 振りぬく間は、目線のまま打球を見送る
  const k = 1 - Math.exp(-real * (c.mode === 'batEye' ? 9 : c.mode === 'follow' ? 4 : c.mode === 'pitchSlow' ? 3.5 : c.mode.endsWith('Slow') ? 2.2 : 3));
  c.pos.lerp(c.tPos, k); c.look.lerp(c.tLook, k);
  camera.position.copy(c.pos);
  if (c.shake > 0) { c.shake -= real; const a = Math.max(0, c.shake) * .25; camera.position.x += (Math.random() - .5) * a; camera.position.y += (Math.random() - .5) * a; }
  camera.lookAt(c.look);
  c.fov = Math.max(0, c.fov - real * 25);
  c.near += ((c.mode.startsWith('bat') ? (eye.mode ? BAT_CAM.hitNear : BAT_CAM.near) : c.mode === 'pitchSlow' ? PIT_VIEW.near : 0) - c.near) * k;
}

/* ── 画面の大きさ（かるたボウリングの layout と同じ考え方：縦長は下に、横長は右にパネル。3D はパネルのない所の真ん中に見せる） ── */
const view = { w: 1, h: 1, quiz: null, full: null, cur: null, watch: false };   // watch … あなたが投げて、相手が答えている間（縦長では札の領域を低くして、球を見やすく）
function layout() {
  const sec = $('game-section'), w = sec.clientWidth || window.innerWidth, h = sec.clientHeight || window.innerHeight;
  const quiz = $('hb-quiz'), top = $('hb-top').offsetHeight + 6;
  const side = w / h > 1.12 && w >= 520, row = side && h < 560;
  quiz.classList.toggle('side', side); quiz.classList.toggle('row', row);
  sec.style.setProperty('--hb-top', `${top}px`);
  // 問題の札は右・答えの札3枚は左に、横1列（かるたスノーボード・バスケットボールと同じ並び）。4枚が入るいちばん大きな札にする
  const K = C.CONFIG.choices, gap = side ? (row ? 4 : 8) : 3, EX = quizAsk.h + (row ? 118 : 150); let pw = w, ph = h - top - 16;   // EX：札のほか（見出し・時間の棒・下の文）の高さ
  if (side) { pw = Math.round(row ? Math.min(680, Math.max(380, w * .62)) : Math.min(720, Math.max(400, w * .54))); if (view.watch) pw = Math.min(pw, Math.round(Math.max(340, w * PIT_VIEW.side))); sec.style.setProperty('--pw', `${pw}px`); }
  const innerW = pw - (side ? 26 : 10) - K * gap - 4;
  const qh = Math.floor(Math.max(80, Math.min(innerW / (quizAsk.card * .7 + K * 312 / 438), side ? ph - EX : h * .56 - EX, quizAsk.cap(260)))), cw = Math.floor(qh * 312 / 438);
  if (quiz.classList.contains('tactic')) { if (!side) ph = Math.round(Math.max(Math.min(h * .58, 600, Math.max(h * .48, 360), h - top - 110), Math.min(h * .64, 640, h - top - 170))); }   // 作戦のボタンは高さがいる
  else if (!row) ph = Math.round(Math.min(qh + EX + (side ? 24 : 0), h - top - (side ? 16 : 100)));
  sec.style.setProperty('--gap', `${gap}px`); sec.style.setProperty('--ph', `${ph}px`);
  sec.style.setProperty('--cw', `${cw}px`); sec.style.setProperty('--qh', `${qh}px`);
  if (window.FudaFace) window.FudaFace.fit($('hb-choices'));
  const fx = $('hb-fx'); if (fx.width !== w || fx.height !== h) { fx.width = w; fx.height = h; }
  const H = h + gv.ext();   // iPhone：ホームバーの下まで広げたキャンバスの高さ
  view.w = w; view.h = H;
  view.full = { x: 0, y: top, w, h: h - top };
  view.quiz = side ? { x: 0, y: top, w: w - pw - 16, h: h - top } : { x: 0, y: top, w, h: Math.max(80, h - top - ph) };
  sec.style.setProperty('--cut-w', `${view.quiz.w}px`); sec.style.setProperty('--cut-y', `${Math.round(view.quiz.y + view.quiz.h * .5)}px`);   // 「集中！」の帯は、札にかからないよう 3D の見える所に出す
  if (!view.cur) view.cur = { ...view.quiz };
  if (renderer && (view.rw !== w || view.rh !== H)) { view.rw = w; view.rh = H; renderer.setSize(w, H, false); }
}
function applyView() {
  const want = $('hb-quiz').classList.contains('away') || !$('hb-result').classList.contains('hidden') ? view.full : view.quiz;
  const c = view.cur; ['x', 'y', 'w', 'h'].forEach(key => { c[key] += (want[key] - c[key]) * .12; });
  const { w, h } = view, ar = c.w / c.h;
  const base = (ar >= 1.2 ? 22 : 25) - st.cam.near;   // 見せたい所の縦の画角（半分、度）
  const fovRect = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(base + st.cam.fov * .5)) / Math.min(1, ar / 1.2));
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(fovRect / 2) * h / c.h));
  camera.aspect = w / h;
  camera.setViewOffset(w, h, w / 2 - (c.x + c.w / 2), h / 2 - (c.y + c.h / 2), w, h);
  camera.updateProjectionMatrix();
}
const gv = gameViewport({ relayout: () => relayout(), bg: '#0b1020', canvas: '#hb-canvas', panels: { '#hb-quiz': '#f6ecd8' }, fills: ['#hb-flash', '#hb-result'] });
function syncViewport() { gv.sync(); }

/* ── 2D の効果（花火・スピードの線） ── */
let fxList = [], lines = null;
function speedLines(ms) { if (!REDUCED) lines = { t0: gnow(), ms }; }
function firework(xr, yr) {
  const cv = $('hb-fx'), x = cv.width * xr, y = cv.height * yr, cols = ['#ffd84a', '#ff6b6b', '#6bc5ff', '#b8f36b', '#ffffff', '#ff9cf0'];
  const c1 = cols[Math.floor(Math.random() * cols.length)], c2 = cols[Math.floor(Math.random() * cols.length)], n = 60, sp = Math.min(cv.width, cv.height) * .006;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, v = sp * (.7 + Math.random() * .5); fxList.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: i % 2 ? c1 : c2, life: 1 }); }
  SND.fire();
}
function fxStep(ms) {
  const cv = $('hb-fx'), g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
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
/* ── ホームランの花火（3D。外野スタンドの上の夜空に上げる）──
   決まり字花火（js/kimariji-hanabi.js の triggerClear）のフィナーレと同じ並び・間隔で8発を連発する。
   1発ごとに：打ち上げの光の筋 → 閃光（まわりも一瞬明るくなる）→ 色の粒がまるく広がる（メイン）＋白いきらめきの輪。粒は重力で少し落ちながら消える */
const SKY_MAX = 7000, SKY_PAL = [[0xf0c040, 0xffe080, 0xffffff], [0xff6080, 0xff2840, 0xffc0c0], [0x60aaff, 0x3060ff, 0xb0d0ff], [0x50ff80, 0x28b050, 0xb0ffcc], [0xff80f0, 0xff28c0, 0xffc0f0], [0xff8830, 0xff4010, 0xffbb80]];
const sky = { pts: null, pos: null, col: null, p: [], rockets: [], flashes: [], light: null, next: 0 };
function initSkyFireworks() {
  const geo = new THREE.BufferGeometry();
  sky.pos = new Float32Array(SKY_MAX * 3); sky.col = new Float32Array(SKY_MAX * 3);
  for (let i = 0; i < SKY_MAX; i++) sky.pos[i * 3 + 1] = -999;
  geo.setAttribute('position', new THREE.BufferAttribute(sky.pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(sky.col, 3));
  const dotTex = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.85)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  sky.pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 3.4, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, sizeAttenuation: true }));
  sky.pts.frustumCulled = false; scene.add(sky.pts);
  sky.light = new THREE.PointLight(0xffffff, 0, 0, 0); sky.light.position.set(0, 60, -140); scene.add(sky.light);
  sky.flashTex = dotTex;
}
function skyParticle(x, y, z, vx, vy, vz, color, decay, drag = 1.1, g = 5) {
  if (sky.p.length >= SKY_MAX) return;
  const c = new THREE.Color(color);
  sky.p.push({ x, y, z, vx, vy, vz, r: c.r, g: c.g, b: c.b, life: 1, decay, drag, grav: g });
}
// 1発：xr（0〜1、左右）・yr（0〜1、上ほど小さい）は決まり字花火と同じ置き方。
// 位置は、花火のときのカメラ（'sky'：ホームの後ろ (0,3,14) から (0,72,-140) を見上げる）に映る夜空の範囲に合わせる。
// yr＝0 が画面の上の端の近く、yr＝1 がスタンドのすぐ上。スマホの縦長の画面は上の夜空が高くまで見えるので、そこまで上がる
const SKY_EYE = { y: 3, z: 14, look: Math.atan2(72 - 3, 14 + 140) };
function skyShell(xr, yr, scale) {
  const vh = THREE.MathUtils.degToRad(camera.fov / 2), hh = Math.atan(Math.tan(vh) * camera.aspect);
  const z = -138 - rnd(0, 20), d = SKY_EYE.z - z;
  const low = Math.atan2(WALL_H + STAND_H + 22 - SKY_EYE.y, d), top = SKY_EYE.look + vh * .8;   // 下：スタンドの上 ／ 上：画面の上の端の少し内側
  const el = top - yr * (top - low), slant = d / Math.cos(el);
  const halfW = Math.min(slant * Math.tan(hh) * .8, 160);
  const to = v3((xr - .5) * 2 * halfW, SKY_EYE.y + d * Math.tan(el), z);
  const from = v3(to.x + rnd(-8, 8), WALL_H + STAND_H, to.z - 10);
  const far = Math.max(1, slant / 170);   // 遠く（高く）の花火は、小さく見えないようその分大きく開く
  sky.rockets.push({ from, to, t: 0, T: .55 * Math.min(1.6, Math.max(1, (to.y - 40) / 100)), scale: scale * far, last: from.clone() });
}
function skyBurst(c, scale) {
  const pal = SKY_PAL[Math.floor(Math.random() * SKY_PAL.length)], count = Math.floor(220 + scale * 90), maxSp = 24 + scale * 9;
  for (let i = 0; i < count; i++) {   // メイン：まるく（球の表面に）広がる
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, rr = Math.sqrt(1 - u * u), sp = (.55 + Math.random() * .45) * maxSp;
    skyParticle(c.x, c.y, c.z, rr * Math.cos(th) * sp, u * sp, rr * Math.sin(th) * sp, pal[i % pal.length], .38 + Math.random() * .3);
  }
  const ring = Math.floor(26 + scale * 8);
  for (let i = 0; i < ring; i++) {   // 白いきらめきの輪（速く広がって、早く消える）
    const a = i / ring * Math.PI * 2, sp = maxSp * (1.15 + Math.random() * .3);
    skyParticle(c.x, c.y, c.z, Math.cos(a) * sp, Math.sin(a) * sp, rnd(-2, 2), 0xffffff, .75 + Math.random() * .3, 1.4, 3);
  }
  const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: sky.flashTex, color: pal[0], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  fl.position.copy(c); fl.scale.setScalar(36 * scale); scene.add(fl); sky.flashes.push({ s: fl, t: 0 });
  sky.light.position.copy(c); sky.light.color.setHex(pal[0]); sky.light.intensity = 2.2;
  if (!fileBuf.hanabiRen) SND.fire();
}
function skyFinale() {
  if (!sky.pts) return;
  playFile('hanabiRen');
  const shells = [[.5, .5, 0], [.25, .35, 350], [.75, .35, 650], [.15, .6, 950], [.85, .6, 1200], [.5, .22, 1500], [.35, .65, 1750], [.65, .65, 2000]];
  // 縦長の画面（スマホ）：上の夜空が広く見えるので、上のほうにも足して夜空いっぱいに上げる
  if (camera.aspect < 1) shells.push([.3, .08, 500], [.7, .1, 1100], [.5, .02, 1650], [.2, .18, 2150], [.8, .15, 2300], [.5, .85, 2450]);
  shells.forEach(([xr, yr, d]) => setTimeout(() => { if (looping) skyShell(xr, yr, 1.8 + Math.random() * 1.4); }, d / SPEED));
}
function skyStep(dt) {
  if (!sky.pts || (!sky.p.length && !sky.rockets.length && !sky.flashes.length && !sky.dirty)) return;
  // 打ち上げ：光の筋を残しながら上がり、着いたら開く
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
  // 位置と色をバッファへ（消えかけるほど暗く＝加算合成なので透明になっていく）。使っていない所は地面の下へ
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
function flash(op = .7) { const el = $('hb-flash'); el.style.transition = 'none'; el.style.opacity = op; requestAnimationFrame(() => { el.style.transition = 'opacity .5s'; el.style.opacity = 0; }); }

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

/* ── 出題パネル（かるたボウリングと同じ見せ方） ── */
const game = { net: null, rng: Math.random, g: null, deck: null, set: ALL, asked: [], answers: [], stats: null };   // answers … あなたが答えた歌 { n, ok }（苦手札の記録用）
let asking = null;   // 答えを待っている間だけ { res, t0, mode, lim, correct }
const ui = { timer: null };   // { mode: 'up'|'down'|'cpu'|'cpudown', t0, lim, stop }
const ownerOf = t => (t === C.playerTeam(game.g) ? 0 : 1);   // 0＝あなた・1＝相手（CPU）
const charaOf = owner => (S('chara') === 'lion' ? 1 - owner : owner);   // その人が動かす動物：0＝パンダ・1＝ライオン（TEAM_COL・SPECIES・T.team・CHEER の番号）
const sideName = owner => T.team[charaOf(owner)];
const teamName = t => sideName(ownerOf(t));
function setRole(text, kind = 'me') { const el = $('hb-role'); el.textContent = text; el.className = kind === 'me' ? '' : kind; }
function setMsg(html) { $('hb-msg').innerHTML = html; }
function lamps() { $('hb-lamps').innerHTML = ''; }   // （2問だったころのランプ。いまは使わない）
function showQuestion(n, tag, cpu = false) {
  const q = $('hb-question');
  if (n == null) { yomi.stop(); q.classList.add('empty'); $('hb-kami').innerHTML = ''; q.querySelector('.tag')?.remove(); return; }
  q.classList.toggle('shimo', REV());
  if (REV()) {   // 下の句を見て上の句を選ぶ：問題は下の句の取り札（js/fuda-face.js）
    let f = q.querySelector('.hb-qfuda');
    if (!f) { f = document.createElement('div'); f.className = 'karuta_card hb-qfuda'; f.innerHTML = '<p></p>'; q.prepend(f); }
    $('hb-kami').innerHTML = '';
    if (window.FudaFace) window.FudaFace.render(f.querySelector('p'), songOf(n).torihuda, { vcenter: true, big: true }); else f.querySelector('p').innerHTML = songOf(n).torihuda;
  } else {
    const ls = kamiLines(n);
    $('hb-kami').innerHTML = kamiHTML(n); q.style.setProperty('--n', longest(ls));
  }
  q.classList.remove('empty'); q.classList.toggle('cpu', cpu);
  let t = q.querySelector('.tag'); if (!t) { t = document.createElement('span'); t.className = 'tag'; q.appendChild(t); }
  t.textContent = tag;
  q.classList.remove('pop'); void q.offsetWidth; q.classList.add('pop');
  yomi.read(n, REV(), () => game.deck && game.deck.peek());
}
function renderChoices(nums, { hidden = false, clickable = true } = {}) {
  const box = $('hb-choices'); box.innerHTML = ''; box.classList.toggle('wait', hidden); box.classList.toggle('cpu', !clickable);   // cpu＝相手が答える番（小さめ・青い枠・押せない）
  nums.forEach((n, i) => {
    const s = songOf(n), b = document.createElement('button');
    b.type = 'button'; b.dataset.n = n; b.innerHTML = '<p></p>';
    b.setAttribute('aria-label', `${i + 1}${EN ? ': ' : '：'}${ansOf(n).replace(/\s+/g, ' ')}`); b.disabled = true;
    if (REV()) {   // 選択肢は上の句の札（問題の札と同じ見た目）
      const ls = kamiLines(n);
      b.className = 'hb-choice hb-ckami'; b.style.setProperty('--n', longest(ls)); b.querySelector('p').innerHTML = kamiHTML(n);
    } else {
      b.className = 'hb-choice karuta_card';
      if (window.FudaFace) window.FudaFace.render(b.querySelector('p'), s.torihuda, { vcenter: true, big: true }); else b.querySelector('p').innerHTML = s.torihuda;
    }
    if (clickable) b.addEventListener('click', () => pick(n));
    box.appendChild(b);
  });
}
function markChoices(correct, picked) {
  yomi.stop();
  $('hb-choices').querySelectorAll('.hb-choice').forEach(b => {
    const n = Number(b.dataset.n); b.disabled = true;
    if (n === correct && picked === correct) { b.classList.add('ok'); b.insertAdjacentHTML('beforeend', `<span class="hb-stamp">${T.stamp}</span>`); }
    else if (n === correct) b.classList.add('answer');
    else if (n === picked) { b.classList.add('ng'); if ($('hb-choices').classList.contains('cpu')) b.insertAdjacentHTML('beforeend', '<span class="hb-stamp ng">×</span>'); }
    else b.classList.add('dim');
  });
}
// 選択肢を出して答えを待つ。mode 'up'＝ピッチャー（数え上げ。pitcherMax 秒で不正解）、'down'＝バッター（lim 秒で時間切れ）、'hr'＝ホームランチャレンジ（残り lim 秒）
function ask(nums, correct, mode, lim, extra = {}) {
  renderChoices(nums);
  const tok = run;
  return new Promise(res => {
    requestAnimationFrame(() => requestAnimationFrame(() => {   // 札が見えてから時間を計り始める
      if (tok !== run) { res(null); return; }
      $('hb-choices').querySelectorAll('.hb-choice').forEach(b => { b.disabled = false; });
      asking = { res, t0: gnow(), mode, lim, correct };
      ui.timer = { mode, t0: asking.t0, lim, ...extra };
    }));
  }).then(r => { if (tok !== run || r == null) throw CANCEL; return r; });
}
const sinceAsk = a => Math.round(gnow() - a.t0) / 1000;   // 1/1000秒にそろえる（オンラインで2人の画面が同じ数で計算するように）
function pick(n) {   // 札を押したとき（2回目以降・時間切れの後は何もしない）
  if (!asking) return;
  const a = asking; asking = null;
  const time = sinceAsk(a);
  ui.timer = { ...ui.timer, stop: time };
  SND.select();
  a.res({ pick: n, time, timeout: false });
}
function takePitch() {   // 見送る（バッターとして答えている間だけ）
  if (!asking || asking.mode !== 'down') return;
  const a = asking; asking = null;
  const time = sinceAsk(a);
  ui.timer = { ...ui.timer, stop: time };
  SND.select(); a.res({ pick: null, time, timeout: false, take: true });
}
$('hb-msg').addEventListener('click', e => { if (e.target.closest('.hb-take')) takePitch(); });
function timeUp() {
  if (!asking) return;
  const a = asking; asking = null;
  const time = a.mode === 'up' ? C.CONFIG.pitcherMax : a.lim;
  ui.timer = { ...ui.timer, stop: time };
  a.res({ pick: null, time, timeout: true });
}
let lastTick = 0;
const BAR_HTML = '<i class="z hr"></i><i class="z hit"></i><i class="z go"></i><i class="z late"></i><b class="needle"></b>';
// 時間の棒を色分けする。どこで答えるとうまくいくか：best（金）→ good（緑）→ weak（橙）→ bad（赤）。zones … [幅 0〜1, 言葉, 色]
let barFor = null, barZones = [];   // いま描いてある棒（投手なら 'pitch'、打者なら plan.z）
function drawBar(key, zones) {
  const bar = $('hb-bar'); barFor = key; barZones = zones;
  zones.forEach(([w, label, c], i) => { const el = bar.children[i]; el.className = `z ${c}`; el.style.flexBasis = `${w * 100}%`; el.textContent = w > .05 ? label : ''; });
}
function drawZones() {   // 打者：作戦の相性などで幅が変わる（集中力を使うと、その場で広がる）
  const z = game.plan.z, L = T.zone[z.swing], g = game.g, sac = z.swing !== 'bunt' || C.canSacrifice(g.bases, g.outs), hr = z.hr, two = z.hit - z.hr;
  drawBar(z, [
    [hr, hr < .2 ? 'HR' : L[0], 'best'], [two, z.swing === 'power' && two < .14 ? T.zone.two : L[1], 'good'],
    [z.weak - z.hit, sac ? L[2] : T.zone.buntOut, z.swing === 'bunt' && sac ? 'good2' : 'weak'], [1 - z.weak, L[3], 'bad'],
  ]);
}
function drawPitchZones() {   // 投手：速く正解するほどよい球
  const G = C.PITCH_GRADES, m = C.CONFIG.pitcherMax;
  drawBar('pitch', G.map((s, i) => [(s - (G[i - 1] || 0)) / m, T.grade[i], ['best', 'good', 'weak', 'bad'][i]]));
}
// 針のある帯を目立たせて、その番号を返す
function markZone(r) {
  let i = 0, sum = barZones[0][0]; while (i < barZones.length - 1 && r > sum + 1e-6) sum += barZones[++i][0];
  [...$('hb-bar').children].forEach((el, k) => { if (el.classList.contains('z')) { el.classList.toggle('now', k === i); el.classList.toggle('past', k < i); } });
  return i;
}
const nowPill = (i, label) => `<b class="hb-pill ${barZones[i][2]}">${label}</b>`;
function updateTimer() {
  const el = $('hb-timer'), bar = $('hb-bar'), t = ui.timer;
  if (!bar.firstChild) bar.innerHTML = BAR_HTML;
  if (!t) { el.textContent = ''; el.className = ''; bar.className = ''; bar.style.setProperty('--p', 0); return; }
  const e = t.stop != null ? t.stop : (gnow() - t.t0) / 1000;
  if (t.mode === 'pick') {   // オンライン：作戦を選ぶ残り時間。過ぎたら、おまかせで決まる
    const left = Math.max(0, t.lim - e); el.textContent = T.sec(Math.ceil(left)); el.className = left > 5 ? '' : 's2';
    if (left <= 0 && choosing) { const ks = [...$('hb-tactic').children].map(b => b.dataset.k).filter(k => k !== 'bunt'); pickTactic(pickOne(ks)); }
    return;
  }
  if (t.mode === 'hr' || t.mode === 'cpuhr') {
    // ホームランチャレンジ：3問で通しの残り時間（バーは残りの割合）
    const left = Math.max(0, t.lim - e);
    el.textContent = T.left(left.toFixed(1)); el.className = `s1${t.stop != null ? ' stop' : ''}`;
    bar.className = `up hrc${left > t.total * .5 ? '' : left > t.total * .25 ? ' mid' : ' low'}`; bar.style.setProperty('--p', left / t.total);
    if (t.mode === 'hr' && t.stop == null) {
      const sec = Math.ceil(left); if (left > 0 && sec <= 3 && sec !== lastTick) { lastTick = sec; SND.tick(); }
      if (e >= t.lim) timeUp();
    }
    return;
  }
  if (t.mode === 'down' || t.mode === 'cpudown') {
    // バッター：針が帯（drawZones）の上を進む
    const r = Math.min(1, e / t.lim), z = game.plan.z;
    if (barFor !== z) drawZones();
    const zi = markZone(r), s = { best: '', good: '', good2: '', weak: 's1', bad: 's2' }[barZones[zi][2]], now = $('hb-now');
    if (now && t.stop == null) {   // いま正解したときの結果（打ち損じることもあるので、成功する割合も）
      const L = T.zone[z.swing], label = zi === 2 && barZones[2][2] === 'weak' && z.swing === 'bunt' ? T.zone.buntOut : zi === 0 ? T.zone.chance : L[zi], pc = Math.round((1 - C.missChance(z, r)) * 20) * 5;   // 100% なら割合は出さない
      const html = `${nowPill(zi, label)}${pc < 100 && (zi < 2 || barZones[zi][2] === 'good2') ? `<small>${T.rate(pc)}</small>` : ''}`;
      if (now.dataset.h !== html) { now.dataset.h = html; now.innerHTML = html; }
    }
    el.textContent = t.stop != null ? T.sec(t.stop.toFixed(2)) : T.of(e.toFixed(1), t.lim);
    el.className = `${s}${t.stop != null ? ' stop' : ''}`;
    bar.className = `zone${t.stop != null ? ' stop' : ''}`; bar.style.setProperty('--p', r);
    if (t.mode === 'down' && t.stop == null) {
      const left = t.lim - e, sec = Math.ceil(left); if (left > 0 && sec <= 3 && sec !== lastTick) { lastTick = sec; SND.tick(); }
      if (e >= t.lim) timeUp();
    }
  } else {
    el.textContent = T.sec(e.toFixed(1)); if (barFor !== 'pitch') drawPitchZones();
    const r = Math.min(1, e / C.CONFIG.pitcherMax), zi = markZone(r);
    el.className = `${['', '', 's1', 's2'][zi]}${t.stop != null ? ' stop' : ''}`; bar.className = `zone${t.stop != null ? ' stop' : ''}`;
    bar.style.setProperty('--p', r);
    if (t.mode === 'up' && t.stop == null) {
      const base = C.batterLimit(e, true, game.net ? D().batterScale : 1), P = game.plan.pitch, f = game.focus.armed;
      setMsg(T.ifNow(nowPill(zi, T.gradeLong[zi]), C.pitchLimit(base, P, f), C.pitchKmh(base, P, f)));
      if (e >= C.CONFIG.pitcherMax) timeUp();
    }
  }
}

/* ── スコアボード ── */
// v … 3アウト直後など、g より前の状態を見せたいときに { inning, half, outs, bases } で上書きする
function updateHud(v = {}) {
  const g = game.g, inning = v.inning ?? g.inning, half = v.half ?? g.half, outs = v.outs ?? g.outs, bases = v.bases ?? g.bases, live = !g.over || v.half != null;
  $('hb-inning').textContent = T.inning(inning, half);
  $('hb-score').querySelector('tbody').innerHTML = [0, 1].map(t =>
    `<tr class="p${charaOf(ownerOf(t))}${half === t && live ? ' batting' : ''}"><td class="bat">${half === t && live ? '▶' : ''}</td><td class="tm"><i></i>${teamName(t)}${t === C.playerTeam(g) ? `<span class="yo">${T.you}</span>` : ''}</td><td class="run">${g.score[t]}</td></tr>`).join('');
  const d = $('hb-diamond'); ['b1', 'b2', 'b3'].forEach((c, i) => d.querySelector('.' + c).classList.toggle('on', !!bases[i]));
  const sk = game.strikes || 0;
  const bl = game.balls || 0;
  $('hb-strikes').innerHTML = `B ${Array.from({ length: C.CONFIG.ballsPerWalk - 1 }, (_, i) => (i < bl ? '<b class="bl">●</b>' : '○')).join('')}<br>S ${[0, 1].map(i => (i < sk ? '<b>●</b>' : '○')).join('')}`;   // ストライク（3つ目で三振なので2つまで）
  $('hb-outs').innerHTML = `OUT ${Array.from({ length: Math.max(2, outs) }, (_, i) => (i < outs ? '<b>●</b>' : '○')).join('')}`;
  drawBoard3D();
}
function showSound() { $('hb-sound').textContent = opt.sound === 'on' ? T.soundOn : T.soundOff; $('hb-sound').setAttribute('aria-pressed', String(opt.sound === 'on')); }
function showSpeed(kmh) { const el = $('hb-speed'); el.textContent = kmh ? T.speed(kmh) : ''; el.classList.remove('pop'); if (kmh) { void el.offsetWidth; el.classList.add('pop'); } }

/* 大きな文字（ストライク！ など） */
async function call(big, cls, ms, sub = '') {
  const el = $('hb-call');
  el.className = cls; el.innerHTML = `<div class="big">${big}</div>${sub ? `<div class="sub">${sub}</div>` : ''}`;
  try { await wait(ms); } finally { el.className = ''; el.innerHTML = ''; }
}

/* ── 選手の配置（攻守のチームの色・ランナー） ── */
function setSides() {
  const g = game.g;
  mats.bat.color.setHex(TEAM_COL[charaOf(ownerOf(g.half))]); mats.field.color.setHex(TEAM_COL[charaOf(ownerOf(1 - g.half))]);
  const atk = SPECIES[charaOf(ownerOf(g.half))], def = SPECIES[charaOf(ownerOf(1 - g.half))];
  [figs.batter, ...figs.runners].forEach(f => setSpecies(f, atk));
  [figs.pitcher, figs.catcher, ...figs.field].forEach(f => setSpecies(f, def));
  figs.field.forEach(f => { f.root.position.copy(f.home); f.root.lookAt(0, 0, 0); });
  st.chase = null; st.chase2 = null; st.ball = null; st.catcher = null; setPitcher('set');
  figs.pitcher.root.position.set(0, .25, MOUND_Z); figs.pitcher.root.rotation.set(0, 0, 0); st.swing = { from: 0, to: 0, t0: 0, dur: 0 };
  figs.batter.root.visible = true;
  placeRunners(g.bases);
}
function placeRunners(bases) {
  st.runners = [];
  figs.runners.forEach(f => { f.root.visible = false; });
  bases.forEach((on, i) => {
    if (!on) return; const f = figs.runners[i]; f.root.visible = true;
    f.root.position.set(BASES[i + 1][0], 0, BASES[i + 1][1]); f.root.lookAt(0, 0, 0);
    st.runners.push({ f, path: [i + 1], t0: 0, seg: 1, done: true });
  });
}
// ランナーを走らせる。moves は [出発の塁, 着く塁]（0＝ホーム、4＝ホームに生還）
function runBases(moves, segMs) {
  st.runners = []; figs.runners.forEach(f => { f.root.visible = false; });
  moves.forEach(([a, b], i) => {
    const f = figs.runners[i]; f.root.visible = true;
    const path = []; for (let k = a; k <= b; k++) path.push(k);
    st.runners.push({ f, path, t0: gnow(), seg: segMs, done: false });
  });
  return wait(Math.max(...moves.map(([a, b]) => b - a)) * segMs + 150);
}

/* ── 作戦（球種・打ち方）と集中力 ── */
const ICON = {   // 球種は球の通り道、打ち方は打球の形
  straight: '<path d="M4 20h30"/><path d="M27 13l8 7-8 7"/>',
  curve: '<path d="M4 24C12 4 26 4 33 29"/><path d="M25 25l9 6 3-10"/>',
  slider: '<path d="M4 13h14c8 0 9 13 18 13"/><path d="M29 19l8 7-8 6"/>',
  fork: '<path d="M4 11h20c7 0 9 6 9 19"/><path d="M26 25l7 8 6-8"/>',
  power: '<path d="M5 33C12 9 24 5 35 7"/><path d="M27 2l9 5-6 8"/><circle cx="6" cy="33" r="2.5"/>',
  contact: '<path d="M5 30L34 15"/><path d="M25 12l10 2-3 10"/><circle cx="6" cy="30" r="2.5"/>',
  bunt: '<path d="M5 18q5 14 10 14M15 32q4-9 8 0M23 32q3-5 6 0"/><circle cx="33" cy="31" r="3"/>',
};
// 打ち方のボタンの絵（img/panda_*.png・lion_*.png から作った webp。あなたのチームの動物で出す）
const SWING_IMG = { power: 'homerun', contact: 'hit', bunt: 'bant' };
const PITCH_IMG = { straight: ['straight', 306, 207], curve: ['curve', 287, 293], slider: ['slider', 295, 247], fork: ['folk', 220, 304] };   // 球種のボタンの絵（img/baseball_*.webp。ファイル名・幅・高さ）
const swingSrc = k => `img/${S('chara')}_${SWING_IMG[k]}.webp?20261220-01`, pitchSrc = k => `img/baseball_${PITCH_IMG[k][0]}.webp?20261220-01`;
const tacImg = k => { const p = PITCH_IMG[k]; return p ? `<img src="${pitchSrc(k)}" alt="" width="${p[1]}" height="${p[2]}">` : `<img src="${swingSrc(k)}" alt="" width="337" height="357">`; };
const icon = k => `<svg viewBox="0 0 40 40" aria-hidden="true">${ICON[k]}</svg>`;
const nameOf = k => T.pitch[k] || T.swing[k];
let choosing = null;   // 作戦を選んでいる間だけ { res }
// kind 'pitch'＝あなたが球種を選ぶ、'swing'＝打ち方を選ぶ。選んだ key を返す
function chooseTactic(kind) {
  const g = game.g, keys = Object.keys(kind === 'pitch' ? C.PITCHES : C.SWINGS), tok = run;
  const seen = (kind === 'pitch' ? game.seen.swing : game.seen.pitch).slice(-3);   // 相手がこれまでに見せた作戦
  const fam = kind === 'pitch' && game.prev.last ? Math.min(C.CONFIG.famMax, game.prev.run + 1) : 0;
  const box = $('hb-tactic'); box.innerHTML = '';
  keys.forEach(k => {
    const b = document.createElement('button'), used = fam && game.prev.last === k;
    b.type = 'button'; b.className = `hb-tac ${k}`; b.dataset.k = k;
    const bad = k === 'bunt' && !C.canSacrifice(g.bases, g.outs) ? T.buntSafe : T.bad[k];
    b.innerHTML = `${tacImg(k)}<span><b>${nameOf(k)}</b><small class="g">${T.good[k]}</small><small class="b">${used ? `<em>${T.famTag} ${'●'.repeat(fam)}${'○'.repeat(C.CONFIG.famMax - fam)}</em>` : bad}</small></span>`;
    b.addEventListener('click', () => pickTactic(k));
    box.appendChild(b);
  });
  box.className = kind; $('hb-quiz').classList.add('tactic'); layout();
  setRole(T.pick[kind]); showPlan();
  if (NET()) ui.timer = { mode: 'pick', t0: gnow(), lim: PICK_SEC };
  setMsg(`<span class="hb-seen">${T.recent[kind]}${EN ? ': ' : '：'}${seen.length ? seen.map(k => `<i class="${k}">${nameOf(k)}</i>`).join('') : T.none}</span>`);
  return new Promise(res => { choosing = { res }; }).then(k => { if (tok !== run) throw CANCEL; return k; });
}
function pickTactic(k) {
  if (!choosing) return;
  const c = choosing; choosing = null; if (ui.timer && ui.timer.mode === 'pick') ui.timer = null;
  $('hb-tactic').querySelectorAll('.hb-tac').forEach(b => { b.disabled = true; b.classList.toggle('on', b.dataset.k === k); });
  SND.select(); c.res(k);
}
function closeTactic() { choosing = null; if (!$('hb-quiz').classList.contains('tactic')) return; $('hb-quiz').classList.remove('tactic'); layout(); }
// 選んだ作戦の表示（3D の画面の左上）。相手の作戦は、わかるまで見せない（open）
function showPlan(open = false) {
  const el = $('hb-plan'), p = game.plan;
  if (!p) { el.innerHTML = ''; return; }
  const pb = C.playerBatting(game.g), chip = k => `<i class="${k}">${icon(k)}${nameOf(k)}</i>`;
  if (!open) { el.innerHTML = chip(pb ? p.swing : p.pitch); return; }
  const e = C.edgeOf(p.pitch, p.swing) * (pb ? 1 : -1);
  el.innerHTML = `${chip(p.pitch)}×${chip(p.swing)}<b class="${e === 1 ? 'up' : e === -1 ? 'down' : ''}">${T.edge[e === 1 ? 1 : e === -1 ? 2 : 0]}</b>`;
}
const replan = () => { const p = game.plan; p.z = C.tactics(p); };   // 棒は updateTimer が描き直す
const auraOn = () => !!(game.focus && (game.focus.armed || (game.plan && (game.plan.batFocus || game.plan.pitFocus))));
function updateFocus() {
  const f = game.focus, el = $('hb-focus'); if (!f) return;
  const ready = C.focusReady(f) && !game.hrc, on = auraOn(), off = !f.uses && !on;
  el.className = ready ? 'ready' : on ? 'on' : off ? 'off' : '';
  el.style.setProperty('--f', on ? 1 : f.v / 100);
  el.querySelector('b').textContent = ready ? T.focusGo : on ? T.focusOn : off ? T.focusOff : T.focus;
  el.querySelector('small').textContent = '★'.repeat(f.uses) + '☆'.repeat(C.CONFIG.focusUses - f.uses);
  const hint = ready ? T.focusHint[C.playerBatting(game.g) ? 'bat' : 'pitch'] : '';   // 押せるときは、ゲージの代わりに何が起きるかを出す
  el.querySelector('em').textContent = hint;
  el.setAttribute('aria-label', (hint ? `${T.focusGo} ${hint} ` : '') + T.focusLabel(Math.round(f.v), f.uses)); el.setAttribute('aria-disabled', String(!ready));
  $('game-section').classList.toggle('focus', on);
}
function gainFocus(ok) {
  const was = C.focusReady(game.focus), d = C.addFocus(game.focus, ok); updateFocus();
  if (!d) return;
  const el = $('hb-focus'); el.classList.remove('gain'); void el.offsetWidth; el.classList.add('gain');
  if (!was && C.focusReady(game.focus)) SND.full();
}
function cutIn(big, sub) {   // 集中力を使ったときの帯
  const el = $('hb-cutin');
  SND.focus(); flash(.45); speedLines(700); st.cam.shake = .3;
  el.innerHTML = `<b>${big}</b><span>${sub}</span>`;
  el.className = ''; void el.offsetWidth; el.className = 'show';
}
// いつでも使える。バッターとして答えている最中なら、その球にすぐ効く。それ以外は、次にあなたが投げる球・打つ球に効く
function useFocus() {
  if (!game.g || game.g.over || game.hrc || !C.fireFocus(game.focus)) return;   // ホームランチャレンジ中は効かないので使えない
  const pb = C.playerBatting(game.g);
  if (asking && asking.mode === 'down') { game.focus.armed = false; game.plan.batFocus = true; replan(); }
  cutIn(T.focusCall, T.focusSub[pb ? 'bat' : 'pitch']);
  updateFocus();
}
$('hb-focus').addEventListener('click', useFocus);
$('hb-cutin').addEventListener('animationend', e => { if (e.target === $('hb-cutin')) e.target.className = ''; });

/* ── 1打席 ── */
// ふりかぶる（このあとキャッチャーのサインで問題が出る）
async function pitcherWindup() { SND.windup(); setPitcher('windup', 520); await wait(560); }
// 足を上げて投げる
async function pitcherThrow(fast = false) {
  setPitcher('kick', 300); await wait(300);
  setPitcher('throw', 420); await wait(180); if (fast) SND.throwFast(); else SND.throw();
}
// あなたがピッチャー（1問。時間を計る）
async function playerPitch(n) {
  setRole(T.youPitch); lamps();
  showQuestion(n, T.yourPoem);
  setMsg('');
  cheerStart(charaOf(1));   // あなたが考えている間：攻めている相手の応援
  const a = await ask(C.choicesFor(n, game.set, game.rng), n, 'up').finally(() => cheerStop());
  const ok = a.pick === n, focus = !!NET() && game.focus.armed;   // オンライン：集中力を使ったかは、答えた時点で決めて相手に送る
  if (focus) game.focus.armed = false;
  sendAns(a, focus);
  markChoices(n, a.pick);
  gainFocus(ok);
  const S = game.stats.pit; S.n++; if (ok) { S.ok++; S.times.push(a.time); } else miss(n);
  game.answers.push({ n, ok });
  if (ok) { SND.ok(); setMsg(`<span><b class="ok">○</b>${T.okIn(a.time.toFixed(1))}</span>`); await wait(650); }
  else { SND.ng(); setMsg(`<span><b class="ng">×</b>${a.timeout ? T.late : T.wrong}${T.answerIs(ansOf(n))}</span>`); await wait(1700); }
  return { correct: ok, time: a.time, focus };
}
// 相手（CPU）がピッチャー
async function cpuPitch(n) {
  setRole(T.cpuPitchThink, 'cpu'); lamps();
  showQuestion(n, T.sign, true);
  const nums = C.choicesFor(n, game.set, game.rng); renderChoices(nums, { clickable: false });
  setMsg(T.cpuPitchMsg);
  let a = C.cpuAnswer(D().cpuPitcher), picked = a.correct ? n : wrongOf(nums, n);
  ui.timer = { mode: 'cpu', t0: gnow(), lim: 0 };
  cheerStart(charaOf(0));   // 相手が考えている間：攻めているあなたの応援
  try {
    const m = await netThink(nums);   // オンライン：相手の答え（いなくなったら null で、ロボットが答える）
    if (m) { a = { correct: m.pick === n, time: m.time, focus: m.focus }; picked = m.pick; } else await cpuThink(nums, a.time, picked);
  } finally { cheerStop(); }
  ui.timer = { ...ui.timer, stop: a.time };
  markChoices(n, picked);
  return a;
}
// 相手が迷っている様子：顔のマークが札の上を行き来して、sec 秒ちょうどで終わる。target＝最後に選ぶ札（見送り・時間切れは null）。答えの時間や正解率には影響しない
async function cpuThink(nums, sec, target) {
  const box = $('hb-choices'), el = document.createElement('span'), end = gnow() + sec * 1000;
  el.className = 'hb-think'; el.textContent = charaOf(1) === 1 ? '🦁' : '🐼'; el.setAttribute('aria-hidden', 'true');
  let at = Math.floor(Math.random() * nums.length);
  const go = i => { at = i; el.style.left = `${(i + .5) / nums.length * 100}%`; };
  go(at); box.appendChild(el);
  const last = target == null ? 0 : Math.min(420, sec * 400);   // 最後に選ぶ札へ動いて、決めるまで
  for (let left; (left = end - last - gnow()) > 30;) {
    const step = rnd(380, 720);
    await wait(left - step < 250 ? left : step);
    if (end - last - gnow() > 30) go((at + 1 + Math.floor(Math.random() * (nums.length - 1))) % nums.length);
  }
  if (target != null) { go(nums.indexOf(target)); await wait(Math.max(0, end - gnow())); el.classList.add('pick'); }
  else el.remove();
}
const wrongOf = (nums, n) => { const w = nums.filter(x => x !== n); return w[Math.floor(Math.random() * w.length)]; };
/* ── オンライン対戦：送り合うのは作戦と答えだけ（短い文字列）。乱数（game.rng）は2人とも同じ種なので、同じ試合になる ── */
const NET_V = 1;         // 2人の画面で計算が変わる直し（core の数字・出題の順など）をしたら1つ上げる（古いページと対戦させない）
const PICK_SEC = 20;     // 作戦を選ぶ時間
const NET = () => (game.net && game.net.live ? game.net : null);
// 2人の画面で試合の進み方が同じか確かめるための印
const digest = () => { const g = game.g; return [g.inning, g.half, g.outs, g.bases.map(Number).join(''), g.score.join('-'), game.strikes, game.balls].join('.'); };
function sendAns(a, focus) { const n = NET(); if (n) n.send(`a:${a.take ? -1 : a.timeout ? 0 : a.pick}:${Math.round(a.time * 1000)}:${focus ? 1 : 0}`); }
// 相手の次の内容を待つ。kind … 't'（作戦）・'a'（答え）。相手がいなくなった・食いちがったときは null（あとはロボットが代わる）
async function peer(kind) {
  const n = NET(); if (!n) return null;
  const tok = run, s = await n.recv();
  if (tok !== run) throw CANCEL;
  const p = s ? s.split(':') : null;
  if (p && p[0] === kind) {
    if (kind === 'a') { const k = Number(p[1]); return { pick: k > 0 ? k : null, take: k === -1, timeout: k === 0, time: Number(p[2]) / 1000, focus: p[3] === '1' }; }
    if (p[2] === digest()) return { key: p[1] };
  }
  if (p) { console.error('[karuta-baseball] 相手の画面と食いちがいました', s, digest()); n.giveUp(); }
  return null;
}
// 相手が答えるまで、顔のマークが札の上を行き来する
async function netThink(nums) {
  if (!NET()) return null;
  const box = $('hb-choices'), el = document.createElement('span'); let got, err, at = Math.floor(Math.random() * nums.length);
  el.className = 'hb-think'; el.textContent = charaOf(1) === 1 ? '🦁' : '🐼'; el.setAttribute('aria-hidden', 'true');
  const go = i => { at = i; el.style.left = `${(i + .5) / nums.length * 100}%`; };
  go(at); box.appendChild(el);
  peer('a').then(x => { got = x; }, e => { err = e; got = null; });
  for (let next = gnow() + rnd(380, 720); got === undefined;) {
    await wait(50);
    if (gnow() > next) { next = gnow() + rnd(380, 720); go((at + 1 + Math.floor(Math.random() * (nums.length - 1))) % nums.length); }
  }
  if (err) throw err;
  if (got && got.pick) { go(nums.indexOf(got.pick)); await wait(240); el.classList.add('pick'); } else el.remove();
  return got;
}
function showNet(state) {   // 画面の左上の札（オンライン対戦・相手のようす）
  const el = $('hb-net'); if (!el) return;
  el.className = state || ''; el.textContent = state ? T.net[state === 'ok' ? 'on' : state] : '';
}
// 1球の結果（core の resolvePitch）と、その短い言葉
const judge = (correct, time, limit, take = false) => C.resolvePitch(game.plan.z, { correct, time, limit, take, bases: game.g.bases, outs: game.g.outs }, game.rng);
const resText = r => (r.res === 'strike' ? `${T.why[r.why]}…` : T.res[r.res]);
// 打ち損じたときの説明（結果の下の行）。ほかは ''
const missNote = r => { const k = r.why === 'whiff' ? 'whiff' : r.why !== 'mishit' ? '' : r.res === 'double' ? 'hrDouble' : game.plan.swing === 'power' ? 'hit' : 'hrHit'; return k && `<small class="hb-miss">${T.missNote[k]}</small>`; };
const ratioText = (time, lim) => (time == null ? '' : T.ratio(Math.round(time / lim * 100)));
// あなたがバッター：ボールが飛んでくる間に1問
async function playerBatQ(n, lim) {
  setRole(T.youBat); lamps();
  showQuestion(n, T.batter);
  const P = game.plan, note = P.wild ? T.wildMe : P.pitch === 'fork' ? T.takeFork : P.fam ? T.famMe(nameOf(P.pitch)) : '';
  setMsg(`<span class="hb-batmsg">${note ? `<b class="y">${note}</b>` : T.ifNowBat}<br><span id="hb-now" aria-hidden="true"></span></span><button type="button" class="hb-take">${T.take}</button>`);
  lastTick = 0;
  const a = await ask(C.choicesFor(n, game.set, game.rng), n, 'down', lim);
  sendAns(a, P.batFocus);
  if (a.take) {   // 見送り：答えたことにはしない（成績・苦手札・集中力は変わらない）。正解の札は見せる
    markChoices(n, null); setMsg(`<span><b class="y">${T.why.take}</b>${T.answerIs(ansOf(n))}</span>`); await wait(700);
    return { ok: false, time: a.time, ...judge(false, a.time, lim, true) };
  }
  const ok = !a.timeout && a.pick === n, time = a.timeout ? null : a.time, r = judge(ok, time, lim);
  gainFocus(ok);
  const S = game.stats.bat; S.n++; if (ok) { S.ok++; S.times.push(a.time); } else miss(n);
  game.answers.push({ n, ok });
  markChoices(n, a.pick);
  if (ok) { SND.ok(); setMsg(`<span><b class="ok">○</b>${T.subOk(a.time.toFixed(2), ratioText(a.time, lim))} → <b class="y">${resText(r)}</b><br>${missNote(r) || `<small>${T.no(n, poetOf(songOf(n)))}</small>`}</span>`); await wait(missNote(r) ? 1600 : r.why ? 800 : 420); }
  else { if (!a.timeout) SND.ng(); setMsg(`<span><b class="ng">×</b>${a.timeout ? T.timeUp : T.wrong}${T.answerIs(ansOf(n))}</span>`); await wait(1300); }
  return { ok, time, ...r };
}
// 相手（CPU）がバッター：1問（答えるのを見せる）
async function cpuBatQ(n, lim) {
  try { return await cpuBatQ1(n, lim); } catch (e) { setWatch(false); throw e; }   // ふつうは、球がホームに届いてから戻す（atBat）
}
async function cpuBatQ1(n, lim) {
  setRole(T.cpuBatThink, 'cpu'); lamps();
  showQuestion(n, T.cpuBatter, true); setWatch(true);
  const nums = C.choicesFor(n, game.set, game.rng); renderChoices(nums, { clickable: false });
  setMsg(game.plan.wild ? `<span><b class="y">${T.wildCpu}</b></span>` : game.plan.fam ? `<span><b class="y">${T.famCpu(nameOf(game.plan.pitch), sideName(1))}</b></span>` : '');
  let take = C.cpuTakes({ pitch: game.plan.pitch, wild: game.plan.wild, strikes: game.strikes, balls: game.balls, read: D().read });
  let plan = take ? { correct: false, time: Math.min(lim, rnd(.8, 1.6)) } : C.cpuBat(D().cpuBatter, lim);
  ui.timer = { mode: 'cpudown', t0: gnow(), lim };
  if (st.ball) st.ball.force = true;   // 相手が考えている間もボールは進む
  let picked = take || plan.time == null ? null : plan.correct ? n : wrongOf(nums, n);
  const m = await netThink(nums);
  if (m) {   // オンライン：相手の答え
    take = m.take; picked = m.pick; plan = { correct: m.pick === n, time: m.timeout ? null : m.time };
    if (m.focus) { game.plan.batFocus = true; replan(); updateFocus(); cutIn(T.net.focus, T.focusSub.bat); }
  } else await cpuThink(nums, plan.time ?? lim, picked);
  const r = judge(plan.correct, plan.time, lim, take);
  if (st.ball) st.ball.force = false;
  ui.timer = { ...ui.timer, stop: plan.time ?? lim };
  if (take) { markChoices(n, null); setMsg(T.cpuTake); await wait(700); return { ok: false, time: plan.time, ...r }; }
  markChoices(n, picked);
  const note = plan.correct ? missNote(r) : '';
  setMsg(plan.correct ? `<span>${T.cpuOk(plan.time.toFixed(2), resText(r))}${note && `<br>${note}`}</span>` : T.cpuNg(plan.time == null));
  await wait(note ? 1600 : plan.correct ? 420 : 800);
  return { ok: plan.correct, time: plan.time, ...r };
}
function miss(n) { if (!game.stats.missed.includes(n)) game.stats.missed.push(n); }

/* ── 打撃の演出 ── */
// バットに当たった音（sound/bat.mp3。読み込む前は作った音）
function batSound() { if (!playFile('bat')) SND.hit(); }
async function swingAndContact(power = 1, insert = false) {
  if (insert === 'me') return eyeHit(T.insHit);
  if (insert && !REDUCED && renderer) return batterInsert(power);
  if (!playFile('swing')) SND.swing(); swingTo(.45, 110 / power); await wait(110 / power);   // スイングの音は sound/swing.mp3
  swingTo(1, 260); return false;
}
/* あなたが打つとき：バッターの目線のまま、自分の腕とバットが振り出されて、ボールに当たる（ユーザー指定）。
   当たる球は zoomBall の hit で、ホームの少し手前（HIT_AT）で止まる。バットは stepEyeBat がボールの進みに合わせて動かすので、必ずボールに当たる */
const HIT_AT = .945, eye = { rig: null, bat: null, hands: [], arms: [], mode: '', bunt: false, t0: 0, from: null, at: null, word: null, miss: false, hitMs: 0 };
// s … 0＝引いた所・1＝当たる所・2＝振りぬいた所。p＝握る所（当たる所では、ボールから逆算）、d＝バットの向き
const EYE_KEYS = [{ s: 0, p: [.55, .8, .75], d: [.45, .75, .5] }, { s: .55, p: [.1, .75, .35], d: [.85, .15, .5] }, { s: 1, p: null, d: [.95, .14, -.12] }, { s: 1.5, p: [-.75, .95, -.45], d: [-.05, .45, -.9] }, { s: 2, p: [-1.1, 1.2, .1], d: [-.8, .5, -.2] }];
const EYE_BAT = { wide: 2.3, long: 1.35, sweet: .58 };
function eyeRig() {
  if (eye.rig) return;
  const g = eye.rig = new THREE.Group(); g.visible = false; scene.add(g);
  eye.bat = new THREE.Group(); const m = new THREE.Mesh(geos().bat, mats.wood); m.position.y = .34 * EYE_BAT.long; m.scale.set(EYE_BAT.wide, EYE_BAT.long, EYE_BAT.wide); eye.bat.add(m); g.add(eye.bat);
  const hand = new THREE.SphereGeometry(.085, 16, 12), arm = new THREE.CylinderGeometry(.062, .085, 1, 14);
  eye.hands = [0, 1].map(() => { const h = new THREE.Mesh(hand, mats.glove); g.add(h); return h; });
  eye.arms = [0, 1].map(() => { const a = new THREE.Mesh(arm, mats.under); g.add(a); return a; });
}
function poseEyeBat(s) {
  const L = EYE_BAT.sweet * EYE_BAT.long, dir = k => v3(...k.d).normalize();
  const at = k => (k.p ? v3(...k.p) : eye.at.clone().addScaledVector(dir(k), -L).add(v3(0, 0, .14)));   // バットはボールの手前（カメラ側）の面に当たる
  let i = 0; while (i < EYE_KEYS.length - 2 && s > EYE_KEYS[i + 1].s) i++;
  const a = EYE_KEYS[i], b = EYE_KEYS[i + 1], q = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s)));
  const p = at(a).lerp(at(b), q), d = dir(a).lerp(dir(b), q).normalize();
  eye.bat.position.copy(p); eye.bat.quaternion.setFromUnitVectors(UP, d);
  eye.hands.forEach((h, n) => {
    h.position.copy(p).addScaledVector(d, .03 + n * .15);
    const sh = v3(BAT_CAM.eye[0] + (n ? .3 : -.3), BAT_CAM.eye[1] - .45, BAT_CAM.eye[2] - .1), v = h.position.clone().sub(sh), len = v.length(), arm = eye.arms[n];   // 肩（カメラのすぐ下）から手まで
    arm.position.copy(sh).addScaledVector(v, .5); arm.quaternion.setFromUnitVectors(UP, v.normalize()); arm.scale.set(1, len, 1);
  });
}
function stepEyeBat(now) {
  if (!eye.rig || !eye.mode) return;
  const b = st.ball;
  if (eye.miss) {   // 空振り：止まらずに振りぬく（バントは、ボールが通りすぎたら下げる）
    const t = now - eye.t0, u = eye.bunt ? t - eye.hitMs - 160 : t - eye.hitMs;
    if (u >= 320 || (st.cam.mode !== 'batEye' && st.cam.pos.distanceTo(v3(...BAT_CAM.eye)) > .5)) { eye.mode = ''; eye.rig.visible = false; return; }
    if (eye.bunt) { poseEyeBat(1); eye.rig.position.set(0, u > 0 ? -u / 320 * .9 : (ease(Math.min(1, t / (eye.hitMs * .4))) - 1) * .9, 0); eye.rig.visible = true; return; }
    eye.rig.position.set(0, 0, 0); eye.rig.visible = u > -300; poseEyeBat(u < 0 ? Math.pow(Math.max(0, 1 + u / 300), 1.3) : 1 + u / 320);
    return;
  }
  if (eye.mode === 'in') {
    const q = b && b.mode === 'zoom' ? Math.min(1, (now - b.t0) / b.dur) : 1;
    if (eye.bunt) { const u = ease(Math.min(1, q / .4)); poseEyeBat(1); eye.rig.position.set(0, (u - 1) * .9, 0); eye.rig.visible = true; }   // バントは、寝かせたバットを下から出して待つ
    else { const s = Math.max(0, (q - .62) / .38); eye.rig.position.set(0, 0, 0); eye.rig.visible = s > 0; poseEyeBat(Math.pow(s, 1.3)); }
  } else {
    const q = (now - eye.t0) / 320;
    if (q >= 1) { eye.mode = ''; eye.rig.visible = false; return; }
    if (!eye.bunt) poseEyeBat(1 + ease(q)); else eye.rig.position.y = -q * .9;
  }
}
function placeWord() {   // 火花と言葉を、いつもボールの所に
  if (!eye.word) return;
  const p = ball.position.clone().project(camera); eye.word.style.left = `${((p.x + 1) / 2 * 100).toFixed(2)}%`; eye.word.style.top = `${((1 - p.y) / 2 * 100).toFixed(2)}%`;
}
// 当たった瞬間：音・火花・言葉を出して、ほんの少し止める。そのあと振りぬき、打球はこの目線から飛んでいく
async function eyeHit(word) {
  const el = $('hb-crack') || $('hb-insert').insertAdjacentElement('afterend', Object.assign(document.createElement('div'), { id: 'hb-crack', innerHTML: '<i class="spark"></i><b class="onoma"></b>' }));
  el.setAttribute('aria-hidden', 'true');
  el.querySelector('.onoma').textContent = word; eye.word = el; placeWord(); el.className = 'hit';
  batSound(); speedLines(420); st.cam.shake = .15;
  try { await wait(420); } finally { el.className = ''; eye.word = null; }
  eye.mode = 'out'; eye.t0 = gnow();
  return true;   // 当たる音はここで鳴らした
}
/* 相手（CPU）に打たれる瞬間のインサート（ユーザー指定。参考：構え→テイクバック→スイング＆インパクト→フォロースルー→フィニッシュの5コマの絵）。
   画面の真ん中に縦長の漫画のコマのような枠（#hb-insert）を出し、その中だけを別のカメラ（ins.cam：ピッチャー側の斜め前から
   バッターの全身）で描く（frame() の renderInsert。WebGL の scissor）。スイングはスローモーションで、当たった所に火花と「カキーン！」 */
const ins = { on: false, cam: null, only: [], cap: null, ball: null };
function renderInsert() {
  if (!ins.on) return;
  const el = $('hb-insert'), cv = renderer.domElement, r = el.getBoundingClientRect(), c = cv.getBoundingClientRect();
  const b = 5, x = r.left - c.left + b, y = r.top - c.top + b, w = r.width - b * 2, h = r.height - b * 2;
  if (w < 4 || h < 4) return;
  ins.cam.aspect = w / h; ins.cam.updateProjectionMatrix();
  renderer.setScissorTest(true); renderer.setViewport(x, c.height - y - h, w, h); renderer.setScissor(x, c.height - y - h, w, h);
  // ボールは遠くからも見えるよう大きく作ってあるので、アップでは隠す（当たった瞬間は ins.ball：本物くらいの大きさのボールと火花で見せる）
  // コマの中だけに出すもの（ins.only：帽子・本物の大きさのボール）は、このときだけ見せる
  // キャッチャーもコマの端に少し映るので隠す（参考の絵と同じく、バッターだけ）
  const hide = [ball, ballShadow, ...trail, figs.catcher.root], vis = hide.map(o => o.visible); hide.forEach(o => { o.visible = false; });
  ins.only.forEach(o => { o.visible = o.userData.want; });
  renderer.render(scene, ins.cam);
  ins.only.forEach(o => { o.visible = false; });
  hide.forEach((o, i) => { o.visible = vis[i]; });
  renderer.setScissorTest(false); renderer.setViewport(0, 0, c.width, c.height);
}
// コマの中だけの帽子（黒に近い紺・金の肉球のマーク。参考の絵と同じ）と、本物くらいの大きさのボール。はじめて使うときに作る
function insertProps() {
  if (ins.cap) return;
  const R = HEAD_R, cap = new THREE.Group(), navy = new THREE.MeshStandardMaterial({ color: 0x23252e, roughness: .6 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R * 1.06, 32, 12, 0, Math.PI * 2, 0, Math.PI * .36), navy); dome.position.y = R * .12; cap.add(dome);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(R * .72, R * .72, .03, 32, 1, false, -Math.PI * .5, Math.PI), navy);
  brim.scale.set(1, 1, .75); brim.position.set(0, R * .5, R * .72); brim.rotation.x = .12; cap.add(brim);
  const paw = canvasTex(128, 128, (g, w) => {   // 肉球：大きい丸1つと小さい丸4つ
    g.fillStyle = '#e9c46a'; const c = (x, y, r) => { g.beginPath(); g.ellipse(x, y, r, r * 1.12, 0, 0, Math.PI * 2); g.fill(); };
    c(64, 80, 26); c(30, 50, 12); c(50, 30, 12); c(78, 30, 12); c(98, 50, 12);
  });
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(R * .55, R * .55), new THREE.MeshBasicMaterial({ map: paw, transparent: true, depthWrite: false }));
  mark.position.set(0, R * .82, R * .8); mark.rotation.x = -.62; cap.add(mark);
  figs.batter.head.add(cap); ins.cap = cap;
  ins.ball = new THREE.Mesh(ball.geometry, ball.material); ins.ball.scale.setScalar(.48); scene.add(ins.ball);
  ins.only = [cap, ins.ball]; ins.only.forEach(o => { o.visible = false; o.userData.want = false; });
}
async function batterInsert(power) {
  const el = $('hb-insert'), quiz = $('hb-quiz'), wasAway = quiz.classList.contains('away');
  const bp = figs.batter.root.position;
  if (!ins.cam) ins.cam = new THREE.PerspectiveCamera(30, .62, .1, 1500);
  insertProps();
  // 参考の絵のように：ピッチャー寄りの斜め前、腰くらいの低い所から、全身がコマいっぱいに入る
  ins.cam.position.set(bp.x + 4.2, .8, bp.z - 2.3); ins.cam.lookAt(bp.x + .35, .72, bp.z + .05);
  ins.cap.userData.want = true;   // 打つのはいつも相手
  quiz.classList.add('away');
  el.querySelector('.onoma').textContent = T.insHit;
  el.className = 'show'; ins.on = true;
  await wait(260);                                                // 構え（ため）
  swingTo(.18, 300 / power); await wait(340);                     // テイクバック（ため）
  if (!playFile('swing')) SND.swing(); swingTo(.45, 380 / power); await wait(380 / power);   // スイング（スロー）
  // インパクト：バットの芯にボール、そこに火花・集中線・スイングの弧・「カキーン！」。一瞬止める（ヒットストップ）
  figs.batter.root.updateMatrixWorld(true);
  const hitAt = figs.batter.batPivot.localToWorld(v3(0, .58, .05));
  ins.ball.position.copy(hitAt); ins.ball.userData.want = true;
  const sp = hitAt.clone().project(ins.cam);
  el.style.setProperty('--sx', `${((sp.x + 1) / 2 * 100).toFixed(1)}%`); el.style.setProperty('--sy', `${((1 - sp.y) / 2 * 100).toFixed(1)}%`);
  batSound(); el.classList.add('hit'); st.cam.shake = .3;
  await wait(420);
  const fly = { from: hitAt.clone(), to: hitAt.clone().add(v3(-.4, 2.2, -3.2)) };   // 打球はピッチャーのほう・斜め上へ（コマの右上へ飛んでいく）
  // フォロースルーは .7（バットがまだ体の外にある所）まで。そこから先はバットが体・たてがみの後ろに回って
  // めり込んで見えるので、インサートはここで切り上げ、フィニッシュは閉じてから本編の画面で行う
  swingTo(.7, 560);
  tween(260, p => { ins.ball.position.copy(fly.from).lerp(fly.to, p); }).then(() => { ins.ball.userData.want = false; }, () => { /* やめたとき */ });
  await wait(560 + 160);                                          // フォロースルー（スロー）で少し止める
  el.classList.add('out'); await wait(180);
  el.className = ''; ins.on = false; ins.only.forEach(o => { o.userData.want = false; });
  swingTo(1, 300);                                                // フィニッシュ（インサートの外）
  if (!wasAway) quiz.classList.remove('away');
  return true;   // 当たる音はインサートの中で鳴らした
}

// ホームランチャレンジ（ホームラン級の当たりのとき）：ボールが飛んでいる間（やさしい6秒・ふつう4秒・むずかしい3秒。D().hrFlight）に3問。
// 時間は3問で通し（答えている間だけボールが進み、残りの時間が減る）。全問正解でホームラン、まちがい・時間切れはフェンス直撃のヒット、
// 1問も正解できなければ打ち上げただけで外野フライのアウト。返り値は 'homerun'・'hit'・'flyout'
async function homerunChallenge(pb, before) {
  if (!(await swingAndContact(1.3, pb ? 'me' : true))) batSound(); flash(.8); st.cam.shake = .5;   // 相手が打つときはインサートの中で当たる音を鳴らす
  const T = D().hrFlight, N = C.CONFIG.homerunQuestions, a = rnd(-.62, .62);
  // フェンスの少し下に当たる放物線（成功したら、そこから伸びてスタンドへ）。頂点が 28m くらいになるよう重力を時間に合わせる
  const s = ball.position.clone(), H = 28, gv = 8 * H / (T * T);
  const wall = v3(Math.sin(a) * (FENCE_R - .7), WALL_H * .65, -Math.cos(a) * (FENCE_R - .7));
  st.ball = { mode: 'hrfly', s, v: v3((wall.x - s.x) / T, (wall.y - s.y + .5 * gv * T * T) / T, (wall.z - s.z) / T), g: gv, T: T * 1000, q: 0 };
  st.cam.mode = 'follow'; figs.batter.root.visible = false;
  SND.cheer(.1, 2.2);
  $('hb-quiz').classList.remove('away');   // あなたが打ったときは、当たる瞬間に札の領域を下げているので戻す（このあと3問）
  setRole(pb ? TX.hrc : TX.cpuHrc, pb ? 'me' : 'cpu');
  const marks = []; const showLamps = now => { $('hb-lamps').innerHTML = Array.from({ length: N }, (_, i) => `<i class="${marks[i] || (i === now ? 'now' : '')}"></i>`).join(''); };
  showLamps(0); showQuestion(null); renderChoices([], { hidden: true }); ui.timer = null;
  setMsg(pb ? TX.hrcMsg(T, N) : TX.cpuHrcMsg(T, N));
  await wait(1100);
  const plan = pb ? null : C.cpuHomerunChallenge(D(), T);
  let used = 0, ok = true, nOk = 0;
  for (let i = 0; i < N && ok; i++) {
    const n = game.deck.next(); if (pb) game.asked.push(n);
    const left = Math.max(.05, T - used);
    showLamps(i); showQuestion(n, TX.hrcTag(i + 1, N), !pb);
    let pick, time, timeout;
    if (pb) {
      lastTick = 0;
      const r = await ask(C.choicesFor(n, game.set, game.rng), n, 'hr', left, { total: T, used }); sendAns(r, false);
      pick = r.pick; time = r.time; timeout = r.timeout;
    } else {
      const nums = C.choicesFor(n, game.set, game.rng), p = plan.answers[i] || { correct: false, time: T * .15 };
      renderChoices(nums, { clickable: false });
      timeout = p.time == null || p.time > left; time = timeout ? left : p.time;
      ui.timer = { mode: 'cpuhr', t0: gnow(), lim: left, total: T, used };
      pick = timeout ? null : p.correct ? n : wrongOf(nums, n);
      st.ball.force = true;
      const m = await netThink(nums);
      if (m) { pick = m.pick; timeout = m.timeout; time = timeout ? left : m.time; } else await cpuThink(nums, time, pick);
      st.ball.force = false;
      ui.timer = { ...ui.timer, stop: time };
    }
    used += time;
    ok = !timeout && pick === n;
    marks[i] = ok ? 'ok' : 'ng'; showLamps(-1); if (ok) nOk++;
    if (pb) { game.answers.push({ n, ok }); gainFocus(ok); }
    markChoices(n, pick);
    if (ok) { SND.ok(); setMsg(TX.hrcOk(i + 1, Math.max(0, T - used).toFixed(1))); await wait(i < N - 1 ? 300 : 450); }
    else {
      if (pb) { if (!timeout) SND.ng(); miss(n); }
      setMsg(pb ? `<span><b class="ng">×</b>${timeout ? TX.timeUp : TX.wrong}${TX.answerIs(ansOf(n))}</span>` : TX.cpuNg(timeout));
      await wait(pb ? 1300 : 800);
    }
  }
  ui.timer = null; $('hb-quiz').classList.add('away');
  if (ok) {   // 成功：そこから伸びてスタンドへ
    const r = FENCE_R + rnd(8, 28), ty = WALL_H + (r - FENCE_R) * STAND_H / STAND_D;
    launch(v3(Math.sin(a) * r, ty, -Math.cos(a) * r), 1.2);
    SND.cheer(.14, 3);
    const runP = runBases([[0, 4], ...before.map((on, i) => (on ? [i + 1, 4] : null)).filter(Boolean)], 820);
    await wait(1100);
    st.ball = null; if (!playFile('homerun')) SND.homerun(); SND.cheer(.2, 3.6);   // ホームランのファンファーレは sound/baseball-calvary-sting-long-sustain.mp3
    if (!REDUCED) { st.cam.mode = 'sky'; skyFinale(); }   // 外野の夜空に、決まり字花火のフィナーレのような連発花火
    await call(TX.homerun, REDUCED ? 'homerun' : 'homerun sky', REDUCED ? 2400 : 3300, TX.allOk(N));   // sky：花火が見えるよう文字は下のほうに
    await runP;
    return 'homerun';
  }
  if (nOk === 0) {   // 1問も正解できなかった：打ち上げただけ。外野手がとってフライアウト
    const r = FENCE_R - rnd(10, 22), to = v3(Math.sin(a) * r, .95, -Math.cos(a) * r), T2 = 1.4;
    launch(to, T2); playFile('noPoint');
    const of = figs.field.slice(4).reduce((m, f) => (f.home.distanceTo(to) < m.home.distanceTo(to) ? f : m));
    st.chase = { f: of, from: of.home.clone(), to: to.clone().setY(0).add(v3(0, 0, .5)), t0: gnow(), dur: T2 * 1000 - 150 };
    const br = figs.runners[3], brun = { f: br, path: [0, 1], t0: gnow(), seg: 2300, done: false };
    br.root.visible = true; st.runners.push(brun);
    await wait(T2 * 1000); st.ball = null; if (!playFile('catch')) SND.mitt(); SND.out();   // とった音は sound/catch.mp3
    br.root.visible = false; st.runners = st.runners.filter(x => x !== brun);
    await call(TX.flyout, 'out', 1300, TX.flyoutSub);
    return 'flyout';
  }
  // 失敗：フェンスに当たって、はね返る（ヒット）
  const b = st.ball, dur = Math.max(250, (b.T - b.q) * .3);
  b.rush = { t0: gnow(), q0: b.q, dur }; await wait(dur + 20);
  noise(.18, { vol: .4, freq: 300, to: 120, q: .8 }); playFile('noPoint'); st.cam.shake = .35;   // フェンスに当たる音と、ホームランならずの音（sound/no-point.mp3）
  const to = v3(Math.sin(a) * (FENCE_R - 13), 0, -Math.cos(a) * (FENCE_R - 13));
  launch(to, .9);
  const of = figs.field.slice(4).reduce((m, f) => (f.home.distanceTo(to) < m.home.distanceTo(to) ? f : m));
  st.chase = { f: of, from: of.home.clone(), to: to.clone(), t0: gnow(), dur: 1200 };
  const runP = runBases([[0, 1], ...before.map((on, i) => (on ? [i + 1, i + 2] : null)).filter(Boolean)], 1350);
  const callP = call(TX.fence, 'hit', 1500, TX.fenceSub);
  await wait(1150); st.ball = null;
  await Promise.all([runP, callP]);
  return 'hit';
}
async function hitAnim(before, sub, cpu = false, two = false) {   // two … 2塁打（外野の奥へ。全員が2つ進む）
  if (!(await swingAndContact(1, cpu || 'me'))) batSound(); flash(.35); st.cam.shake = .25;
  // 打球の種類と方向を毎回変える：ライナー・フライ・内野を抜けるゴロ・ポテンヒット（内野と外野の間に落ちる）
  const kind = pickOne(two ? ['liner', 'fly'] : ['liner', 'liner', 'fly', 'grounder', 'bloop']), a = rnd(-.74, .74);
  const r = { liner: rnd(38, 62), fly: rnd(55, 82), grounder: rnd(40, 55), bloop: rnd(26, 36) }[kind] + (two ? 12 : 0), T = { liner: rnd(.9, 1.3), fly: rnd(2.1, 2.7), grounder: 1.4, bloop: rnd(1.5, 1.9) }[kind];
  const to = v3(Math.sin(a) * r, 0, -Math.cos(a) * r);
  if (kind === 'grounder') st.ball = { mode: 'roll', s: ball.position.clone(), to, t0: gnow(), dur: T * 1000, bounces: 6, hb: .5 };
  else launch(to, T);
  $('hb-quiz').classList.add('away'); st.cam.mode = 'follow';
  SND.cheer(.12, 1.6);
  // いちばん近い外野手が追いかける（ポテンヒットは内野手も追う）
  const near = (list) => list.reduce((m, f) => (f.home.distanceTo(to) < m.home.distanceTo(to) ? f : m));
  const of = near(figs.field.slice(4));
  st.chase = { f: of, from: of.home.clone(), to: to.clone(), t0: gnow(), dur: T * 1000 + 300 };
  if (kind === 'bloop') { const inf = near(figs.field.slice(0, 4)); st.chase2 = { f: inf, from: inf.home.clone(), to: inf.home.clone().lerp(to, .75), t0: gnow(), dur: T * 1000 }; }
  figs.batter.root.visible = false;
  const adv = two ? 2 : 1, moves = [[0, adv], ...before.map((on, i) => (on ? [i + 1, Math.min(4, i + 1 + adv)] : null)).filter(Boolean)];
  const runP = runBases(moves, two ? 1050 : 1350);
  const callP = (async () => { await wait(Math.min(700, T * 600)); await call(two ? TX.double : TX.hit, 'hit', 1300, sub); })();
  await wait(T * 1000 + 250); st.ball = null;
  await Promise.all([runP, callP]);
}
// ゴロ：ボールが内野に転がり、いちばん近い守備（3塁手・遊撃手・2塁手・1塁手・ピッチャー）がとって1塁へ投げてアウト。
// 1塁手がとったときは自分で1塁を踏む。方向・はね方・強さは毎回変える
async function groundoutAnim(sub) {
  const seen = C.playerBatting(game.g);
  if (seen) await eyeHit(T.insGo);
  else { if (!playFile('swing')) SND.swing(); swingTo(.45, 140); await wait(140); swingTo(1, 300); }
  if (!seen && !playFile('bat')) noise(.08, { vol: .25, freq: 1500, q: .6 }); st.cam.shake = .12;
  const a = rnd(-.72, .72), d = rnd(14, 31), P = v3(Math.sin(a) * d, 0, -Math.cos(a) * d);
  const cands = [...figs.field.slice(0, 4), figs.pitcher];
  const f = cands.reduce((m, x) => (x.root.position.distanceTo(P) < m.root.position.distanceTo(P) ? x : m));
  const fPos = f.root.position.clone().setY(0);
  const to = fPos.clone().lerp(P, .7).add(v3(0, 0, 1.2));            // 守備が前に出てとる所
  const s0 = ball.position.clone(), t0 = gnow(), dur = rnd(700, 1100);
  st.ball = { mode: 'roll', s: s0, to, t0, dur, bounces: Math.floor(rnd(2, 6)), hb: rnd(.4, 1.6) };
  const fb = figs.field[0], bag = v3(BASES[1][0] - .6, 0, BASES[1][1] + .3), self = f === fb;
  if (f === figs.pitcher) f.root.position.y = 0;
  st.chase = { f, from: fPos, to: to.clone().add(v3(0, 0, -.6)), t0, dur: dur * .9 };
  if (!self) st.chase2 = { f: fb, from: fb.home.clone(), to: bag, t0, dur: 700 };   // 1塁手は1塁へ
  $('hb-quiz').classList.add('away'); st.cam.mode = 'infield';
  figs.batter.root.visible = false;
  // バッターは1塁へ走る（塁にいるランナーはそのまま。ランナーの人形は塁ごとに0〜2番、打った人は3番）
  const br = figs.runners[3], brun = { f: br, path: [0, 1], t0, seg: 2300, done: false };
  br.root.visible = true; st.runners.push(brun);
  await wait(dur + 150);
  playFile('catch');   // ゴロをとった音
  if (self) {   // 1塁手がとった：自分で1塁へ走って踏む
    st.ball = null; st.chase = { f, from: f.root.position.clone(), to: bag, t0: gnow(), dur: 600 }; await wait(620);
  } else {      // 1塁へ送球
    ball.position.copy(to).setY(.85); launch(v3(BASES[1][0] - .3, .8, BASES[1][1] + .2), Math.max(.35, to.distanceTo(bag) / 40));
    await wait(Math.max(350, to.distanceTo(bag) / 40 * 1000) + 10); st.ball = null;
  }
  if (!playFile('catch')) SND.mitt(); SND.out();   // 1塁でとった音も sound/catch.mp3
  br.root.visible = false; st.runners = st.runners.filter(r => r !== brun);
  await call(T.out, 'out', 1100, sub);
  figs.pitcher.root.position.set(0, .25, MOUND_Z);
}
// バント：前に小さく転がす。res 'hit'＝セーフティ、'bunt'＝送りバント（打者はアウト・走者は進む）、'buntout'＝失敗
async function buntAnim(res, before, sub) {
  const seen = C.playerBatting(game.g);
  if (seen) await eyeHit(T.insBunt);
  if (!seen && !playFile('bat')) noise(.06, { vol: .22, freq: 1200, q: .8 });
  const a = rnd(-.6, .6), d = rnd(5, 9), to = v3(Math.sin(a) * d, 0, -Math.cos(a) * d), fb = figs.field[0], bag = v3(BASES[1][0] - .6, 0, BASES[1][1] + .3);
  const dur = 900, t0 = gnow(), P = figs.pitcher, from = P.root.position.clone().setY(0), flight = Math.max(.35, to.distanceTo(bag) / 38);
  st.ball = { mode: 'roll', s: ball.position.clone(), to, t0, dur, bounces: 4, hb: .35 };
  P.root.position.y = 0;
  st.chase = { f: P, from, to: to.clone().add(v3(0, 0, -.6)), t0, dur: dur + 150 };
  st.chase2 = { f: fb, from: fb.home.clone(), to: bag, t0, dur: 800 };
  $('hb-quiz').classList.add('away'); st.cam.mode = 'infield'; figs.batter.root.visible = false;
  const safe = res === 'hit', br = figs.runners[3], brun = { f: br, path: [0, 1], t0, seg: safe ? 1400 : 2300, done: false };
  if (res !== 'buntout') st.runners.forEach(r => { const i = r.path[0]; r.path = [i, i + 1]; r.t0 = t0; r.seg = 1500; r.done = false; });   // 走者は1つ進む
  br.root.visible = true; st.runners.push(brun);
  await wait(dur + 180); playFile('catch');
  ball.position.copy(to).setY(.85); launch(v3(BASES[1][0] - .3, .8, BASES[1][1] + .2), flight);
  await wait(flight * 1000 + 10); st.ball = null;
  if (!playFile('catch')) SND.mitt();
  if (safe) { SND.cheer(.12, 1.4); await call(T.buntHit, 'hit', 1300, sub); }
  else {
    SND.out(); br.root.visible = false; st.runners = st.runners.filter(r => r !== brun);
    if (res === 'bunt') { SND.cheer(.1, 1.2); await call(before[2] ? T.squeeze : T.sac, 'hit', 1300, T.sacSub); }
    else await call(T.buntOut, 'out', 1200, T.buntOutSub);
  }
  P.root.position.set(0, .25, MOUND_Z);
}
// ボール（すっぽぬけ・見送った外れ球）
async function ballAnim(n) {
  await catchBall(); updateHud();
  const back = throwBack();
  await call(T.ball, 'strike', 800);
  await back; setMsg(T.ballMsg(n));
}
async function walkAnim([a, b, c]) {
  await catchBall(); updateHud();
  st.ball = null; $('hb-quiz').classList.add('away'); st.cam.mode = 'infield'; figs.batter.root.visible = false;
  const push = [a, a && b, a && b && c];   // 押し出される走者
  const moves = [[0, 1], ...[a, b, c].map((on, i) => (on ? [i + 1, push[i] ? i + 2 : i + 1] : null)).filter(Boolean)];
  await Promise.all([runBases(moves, 1500), call(T.walk, 'hit', 1500, T.walkSub)]);
}
// ストライク（3つ目より前）：とって「ストライク！」、その間に投げ返す
async function strikeAnim(swung, n, why) {
  if (swung) { if (!eye.miss && !playFile('swing')) SND.swing(); swingTo(1, 300); }
  await catchBall(swung);
  SND.strike(); updateHud();
  const back = throwBack();
  await call(T.strike, 'strike', 1000, T.strikeSub(T.why[why], n));
  await back;
}
async function strikeoutAnim(swung, why) {
  if (swung) { if (!eye.miss && !playFile('swing')) SND.swing(); swingTo(1, 300); }   // 空振りの音は sound/swing.mp3
  await catchBall(swung);
  SND.strike();
  await call(swung ? T.swingK : T.lookK, 'strike', 900, T.why[why]);
  SND.out();
  const back = throwBack();   // 「三振！」の間に、キャッチャーがピッチャーへ投げ返す
  await call(T.ko, 'out', 1100, T.batterOut);
  await back;
}
// キャッチャーが立ち上がってピッチャーへ投げ返し、ピッチャーがグラブでとる（とった音は sound/catch.mp3）
async function throwBack() {
  const tok = run, f = figs.catcher, setC = (ph, dur) => { st.catcher = { ph, t0: gnow(), dur }; };
  setC('pop', 300); setPitcher('set'); await wait(300); if (tok !== run) return;
  setC('throw', 420); await wait(190); if (tok !== run) return;
  f.root.updateMatrixWorld(true); f.hands[0].getWorldPosition(ball.position);   // 右手からはなす
  const to = figs.pitcher.root.position.clone().add(v3(.15, .75, .35)), T = .62;
  launch(to, T); setPitcher('recv', 260); await wait(230);
  setC('back', 380); await wait(T * 1000 - 230); if (tok !== run) return;
  st.ball = null; if (!playFile('catch')) SND.mitt();
  setPitcher('set', 300); await wait(200); st.catcher = null;
}

async function atBat() {
  const g = game.g, pb = C.playerBatting(g);
  setSides(); updateHud(); updateFocus(); showSpeed(0);
  $('hb-quiz').classList.remove('away');
  st.cam.mode = pb ? 'bat' : 'pitch';
  showQuestion(null); renderChoices([]); ui.timer = null; lamps();
  setRole(T.order(teamName(g.half), g.order[g.half] + 1), 'none');
  setMsg(pb ? T.yourAtBat : T.youThrow);
  await wait(700);
  // 3ストライクで三振：まちがい・時間切れはストライク。3つ目までは、同じバッターにもう1球（別の歌）
  let res, why, swung, sub, per;
  game.strikes = 0; game.balls = 0; updateHud();
  for (;;) {
    // 作戦：相手（CPU）は先に決めておく（あなたの選択は見ない）。それからあなたが選ぶ
    const diff = g.score[g.half] - g.score[1 - g.half], sit = { prev: game.prev, strikes: game.strikes, balls: game.balls, bases: g.bases, outs: g.outs, diff, read: D().read };
    let cpuKey = pb ? C.cpuChoosePitch({ ...sit, hist: game.mine.swing }) : C.cpuChooseSwing({ ...sit, hist: game.mine.pitch });
    game.plan = null; showQuestion(null); renderChoices([]); ui.timer = null; updateFocus();
    const myKey = await chooseTactic(pb ? 'swing' : 'pitch');
    if (NET()) {   // オンライン：選んだ作戦を送り、相手のを待つ（投げるまで画面には出さない）
      NET().send(`t:${myKey}:${digest()}`);
      const tok = run; let done = false;
      wait(500).then(() => { if (!done && tok === run) setMsg(`<span>${T.net.pick[pb ? 'swing' : 'pitch']}</span>`); }, () => { /* やめたとき */ });
      const m = await peer('t'); done = true;
      if (m && (pb ? C.PITCHES : C.SWINGS)[m.key]) cpuKey = m.key;
    }
    const plan = game.plan = { pitch: pb ? cpuKey : myKey, swing: pb ? myKey : cpuKey, sharp: .5, fam: 0, wild: false, out: false, pitFocus: false, batFocus: false };
    game.mine[pb ? 'swing' : 'pitch'].push(myKey);
    showPlan(); await wait(260); closeTactic(); setMsg('');
    // ピッチャーがふりかぶってから、1問
    await pitcherWindup();
    const np = game.deck.next();
    if (!pb) game.asked.push(np);   // あなたが答える歌（出会った歌に数える）
    const pitch = pb ? await cpuPitch(np) : await playerPitch(np);
    plan.fam = C.usePitch(game.prev, plan.pitch); plan.sharp = C.sharpness(pitch.time, pitch.correct);
    if (pitch.focus) plan.pitFocus = true;   // オンライン（自分が投げるときも、相手が投げるときも）
    else if (!pb && !NET() && game.focus.armed) { game.focus.armed = false; plan.pitFocus = true; }
    if (pb && pitch.focus) cutIn(T.net.focus, T.focusSub.pitch);
    plan.wild = game.rng() < C.wildChance(plan.pitch, pitch.time, pitch.correct, plan.pitFocus);
    plan.out = plan.wild || game.rng() < C.outChance(plan.pitch, pitch.time, pitch.correct, plan.pitFocus);   // 見送ればボールになる球か
    const base = C.batterLimit(pitch.time, pitch.correct, pb || game.net ? D().batterScale : 1), kmh = C.pitchKmh(base, plan.pitch, plan.pitFocus);
    per = C.pitchLimit(base, plan.pitch, plan.pitFocus);
    replan(); updateFocus();
    if (pb) { setMsg(T.yourTime(pitch.correct, pitch.time.toFixed(1), nameOf(plan.pitch), per)); showPlan(true); }
    else { setMsg(T.cpuPer(pitch.correct, per)); st.cam.mode = 'pitchSlow'; }   // 投げる前から、センターのうしろへ動きはじめる
    showSpeed(kmh);
    await wait(pb ? 1300 : 600);
    // 投げる
    showQuestion(null); renderChoices([], { hidden: true }); ui.timer = null;
    const fast = kmh >= FAST_KMH || plan.pitFocus;
    await pitcherThrow(fast);
    showPlan(true); game.seen[pb ? 'pitch' : 'swing'].push(cpuKey);   // ここで相手の作戦がわかる
    if (pb && game.focus.armed) { game.focus.armed = false; plan.batFocus = true; replan(); updateFocus(); }
    if (plan.swing === 'bunt') swingTo(.45, 450); else swingTo(.18, 420);   // バントはバットを寝かせて待つ。ほかはボールが来るまでに「ため」をつくる（前の足を上げて、手を引く）
    startPitch(per, { type: plan.pitch, brk: (.65 + .5 * plan.sharp) * (plan.pitFocus ? 1.45 : 1), side: plan.wild ? .5 : 0, see: true }); ballSnd.stop(); ballSnd = ballSound(per / SPEED, fast);
    st.cam.mode = pb ? 'batSlow' : 'pitchSlow';
    // ボールが飛んでくる間に、バッターが1問。答えた速さと作戦で結果が決まる
    const nb = game.deck.next();
    if (pb) game.asked.push(nb);
    const a = pb ? await playerBatQ(nb, per) : await cpuBatQ(nb, per);
    ui.timer = null;
    res = a.res; why = a.why; swung = why !== 'timeup' && why !== 'take';
    if (why === 'take' && plan.swing === 'bunt') swingTo(0, 200);   // バットを引く
    sub = a.ok ? (why === 'mishit' ? T.why.mishit : '') + T.subOk(a.time.toFixed(2), ratioText(a.time, per)) : '';
    // 一気にホームへ（打たれない球は、最後にバットからそれる）
    if (pb) st.cam.mode = 'batEye';   // あなたが投げたときは、センターのうしろから見たまま
    const missed = res === 'strike' || res === 'ball';
    await zoomBall(.22, missed ? { drop: plan.pitch === 'fork' && (swung || res === 'ball') ? .42 : plan.pitch === 'curve' && swung ? .2 : 0, side: plan.wild ? .6 : res === 'ball' && plan.pitch !== 'fork' ? -.5 : plan.pitch === 'slider' && swung ? .3 : 0 } : { side: 0 }, !pb || (missed && !swung) ? '' : missed ? (plan.swing === 'bunt' ? 'missBunt' : why === 'late' ? 'missLate' : 'miss') : plan.swing === 'bunt' ? 'bunt' : 'swing');
    if (!pb) { st.cam.mode = 'pitch'; setWatch(false); }
    plan.pitFocus = plan.batFocus = false; updateFocus();
    if (res === 'ball') {
      game.balls++;
      if (game.balls >= C.CONFIG.ballsPerWalk) { res = 'walk'; break; }
      await ballAnim(game.balls); swingTo(0, 300); showSpeed(0); continue;
    }
    if (res !== 'strike') break;
    game.strikes++;
    if (game.strikes >= C.CONFIG.strikesPerOut) { res = 'strikeout'; break; }
    await strikeAnim(swung && plan.swing !== 'bunt', game.strikes, why);   // まだ三振ではない：ストライク（キャッチャーが投げ返して、もう1球）
    swingTo(0, 300); showSpeed(0);
    setMsg(T.strikeMsg(game.strikes, C.CONFIG.strikesPerOut - game.strikes));
  }
  const before = g.bases.slice(), snap = { inning: g.inning, half: g.half };
  if (res === 'homerun') { game.hrc = true; updateFocus(); try { res = await homerunChallenge(pb, before); } finally { game.hrc = false; } }
  else if (res === 'bunt' || res === 'buntout' || (res === 'hit' && game.plan.swing === 'bunt')) await buntAnim(res, before, sub);
  else if (res === 'hit' || res === 'double') await hitAnim(before, sub, !pb, res === 'double');
  else if (res === 'groundout') await groundoutAnim(sub);
  else if (res === 'walk') await walkAnim(before);
  else await strikeoutAnim(swung, why);
  game.strikes = 0; game.balls = 0; game.plan = null; showPlan(); updateFocus();
  const ev = C.applyAtBat(g, res);
  const kind = { homerun: 'hr', hit: 'hit', double: 'hit', groundout: 'go', flyout: 'go', bunt: 'go', buntout: 'go', strikeout: 'so' }[res];   // フォアボールは数えない
  if (pb) { if (kind) game.stats.bat[kind]++; } else if (kind === 'go' || kind === 'so') game.stats.pit.k++;
  // 攻守交代になっても、チェンジの演出が終わるまでは終わった回のまま見せる
  const v = ev.change ? { ...snap, outs: ev.cycle ? 2 : 3, bases: ev.cycle ? C.advance(before, res).bases : [false, false, false] } : {};
  placeRunners(ev.change ? v.bases : g.bases);
  updateHud(v);
  if (ev.runs) { if (!playFile('point')) SND.score(); await call(T.runs(ev.runs), 'score', 1000, T.scored(teamName(snap.half))); }
  return ev;
}

/* ── 試合 ── */
async function halfIntro() {
  const g = game.g;
  game.prev = {};   // 慣れは回ごとにもどす
  setSides(); updateHud(); showQuestion(null); renderChoices([]); setMsg(''); ui.timer = null; lamps(); showSpeed(0);
  $('hb-quiz').classList.add('away'); st.cam.mode = 'overview';
  setRole(C.playerBatting(g) ? T.meBat(sideName(0)) : T.cpuBat(sideName(1)), C.playerBatting(g) ? 'me' : 'cpu');
  const extra = g.inning > g.innings;
  await call(T.inningCall(extra, g.inning, g.half), 'inning', 1500, T.inningSub(teamName(g.half), extra, g.inning >= g.innings));
}
async function change(ev) {
  ui.timer = null; showQuestion(null); renderChoices([]); lamps(); setRole(T.change, 'none'); setMsg(''); showSpeed(0);
  $('hb-quiz').classList.add('away'); st.cam.mode = 'overview';
  SND.change();
  await call(T.changeCall, 'change', 1100, ev.cycle ? T.cycle : T.threeOuts);
}
async function playGame() {
  const tok = ++run;
  game.g = C.newGame({ playerFirst: S('first') === 'first' }); game.strikes = 0;
  game.set = [...S('set')]; game.deck = C.makeDeck(game.set, game.rng); game.asked = []; game.answers = [];
  game.balls = 0; game.plan = null; game.prev = {}; game.mine = { pitch: [], swing: [] }; game.seen = { pitch: [], swing: [] }; game.focus = C.newFocus(); closeTactic(); showPlan(); updateFocus();   // prev … 同じ球種を続けた回数、mine … あなたが選んだ作戦（CPU が読む）、seen … 相手が見せた作戦
  game.stats = { bat: { n: 0, ok: 0, hr: 0, hit: 0, go: 0, so: 0, times: [] }, pit: { n: 0, ok: 0, times: [], k: 0 }, missed: [] };
  $('hb-result').classList.add('hidden'); fxList = [];
  setSides(); updateHud(); layout();
  try {
    st.cam.mode = 'overview'; $('hb-quiz').classList.add('away');
    SND.playball(); SND.cheer(.1, 1.6);
    await call(T.playball, 'inning', 1500);
    while (!game.g.over) {
      await halfIntro();
      for (;;) {
        const ev = await atBat();
        if (ev.over) break;
        if (ev.change) { await change(ev); break; }
      }
    }
    await gameSet();
  } catch (e) {
    if (e !== CANCEL) console.error(e);
  } finally {
    if (tok === run) { asking = null; ui.timer = null; }
  }
}
async function gameSet() {
  const g = game.g, res = C.outcome(g);
  game.asked.forEach(n => { if (!opt.met.includes(n)) opt.met.push(n); }); saveJSON(OPT_KEY, opt);   // 最後まで遊んだら「出会った歌」に入れる
  // 苦手札の記録（js/karuta-analysis.js の record。ほかのゲームと共通）：あなたが答えて正解した歌は「取れた」、まちがい・時間切れ・投げ遅れの歌は「取れなかった」
  const ka = KA();
  if (ka && ka.record) ka.record({ took: game.answers.filter(a => a.ok).map(a => a.n), lost: game.answers.filter(a => !a.ok).map(a => a.n) });
  ui.timer = null; showQuestion(null); renderChoices([]); setMsg(''); lamps(); setRole(T.gameOver, 'none'); showSpeed(0);
  $('hb-quiz').classList.add('away'); st.cam.mode = 'overview';
  updateHud();
  if (g.walkoff) await call(T.walkoff, 'homerun', 1600, T.wins(teamName(1)));
  SND[res === 'lose' ? 'lose' : 'win']();
  if (res === 'win' && !REDUCED) { firework(.3, .25); setTimeout(() => firework(.7, .22), 400 / SPEED); setTimeout(() => firework(.5, .15), 800 / SPEED); }
  await call(T.gameset, 'gameset', 1800);
  if (game.net) { showResult(res, null); return; }   // オンライン対戦は成績に数えない
  const rec = readJSON(REC_KEY, {}); const r = rec[opt.diff] || { w: 0, l: 0, d: 0 };
  r[res === 'win' ? 'w' : res === 'lose' ? 'l' : 'd']++; rec[opt.diff] = r; saveJSON(REC_KEY, rec);
  showResult(res, r);
}
// 歌の一覧の1行（番号：歌人、その下に歌。タップで歌のページ）。結果の「まちがえた歌」と「あなたの苦手札」に使う
function songItem(n) {
  const s = songOf(n);
  return `<li><a href="${poemPage(n)}" target="_blank" rel="noopener"><img src="img/z${String(n).padStart(2, '0')}.webp" alt="" width="36" height="36" loading="lazy"><span><small>${EN ? T.no(n, poetOf(s)) : `${n}：${s.name}`}</small><span class="uta" lang="ja">${plain(s.first)}　${plain(s.second)}</span>${EN && s.modern_en ? `<span class="en">${s.modern_en}</span>` : ''}</span></a></li>`;
}
function lineScore() {
  const g = game.g, n = Math.max(g.innings, g.inning);   // 延長した回も出す
  const head = `<tr><th></th>${Array.from({ length: n }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>${T.total}</th></tr>`;
  const row = t => `<tr><td class="tm">${teamName(t)}</td>${Array.from({ length: n }, (_, i) => `<td>${g.line[t][i] ?? ''}</td>`).join('')}<td class="r">${g.score[t]}</td></tr>`;
  return `<div class="hb-line-wrap"><table class="hb-line"><thead>${head}</thead><tbody>${row(0)}${row(1)}</tbody></table></div>`;
}
function showResult(res, r) {
  const g = game.g, S = game.stats, me = C.playerTeam(g), cpu = 1 - me;
  const avg = S.pit.times.length ? `${(S.pit.times.reduce((a, b) => a + b, 0) / S.pit.times.length).toFixed(1)}${EN ? 's' : '秒'}` : '—';
  const pct = (a, b) => (b ? `${Math.round(a / b * 100)}%` : '—');
  const bavg = S.bat.times.length ? `${(S.bat.times.reduce((a, b) => a + b, 0) / S.bat.times.length).toFixed(2)}${EN ? 's' : '秒'}` : '—';
  const text = T.outcome[res];
  const missed = S.missed.map(songItem).join('');
  $('hb-result-body').innerHTML = `
    <p class="hb-outcome ${res}">${text}<small>${T.score(g.score[me], g.score[cpu], sideName(0), sideName(1))}</small></p>
    ${lineScore()}
    <div class="hb-stats">
      ${[S.bat.hr, S.bat.hit, S.bat.go, S.bat.so, pct(S.bat.ok, S.bat.n), bavg, avg, S.pit.k].map((v, i) => `<div><small>${T.stats[i]}</small><b>${v}</b></div>`).join('')}
    </div>
    <p class="hb-rec">${r ? T.rec(DL(), r) : T.net.rec}</p>
    <h3 class="hb-sub">${missed ? T.missed : T.noMiss}</h3>${missed ? `<ul class="hb-missed">${missed}</ul>` : ''}`;
  // あなたの苦手札（これまでの記録から。js/karuta-analysis.js の weakBox。ほかのゲームと共通）。まちがえた歌と同じ一覧で並べる
  const ka = KA(), box = document.createElement('div'); $('hb-result-body').appendChild(box);
  if (ka && ka.weakBox) ka.weakBox(box, { lang: LANG, cards: (ns, el) => { el.innerHTML = `<ul class="hb-missed">${ns.filter(n => songOf(n)).map(songItem).join('')}</ul>`; } });
  $('hb-again').disabled = false; $('hb-again').textContent = T.net.again; $('hb-again').hidden = !!game.net && !game.net.live;   // 相手がいなくなったら、もう一試合はできない
  $('hb-result').classList.remove('hidden'); $('hb-result-body').scrollTop = 0;
  $('hb-again').focus({ preventScroll: true });
}

/* ── 毎フレーム ── */
let looping = false, lastReal = 0, lastG = 0;
function frame(now) {
  if (!looping) return;
  requestAnimationFrame(frame);
  if (document.hidden) { lastReal = now; return; }
  const real = Math.min(.05, (now - (lastReal || now)) / 1000); lastReal = now;
  const gn = gnow(), dt = Math.max(0, Math.min(100 * SPEED, gn - (lastG || gn))); lastG = gn;
  stepTweens(); stepBall(dt); stepFigures(gn); stepCamera(real); skyStep(dt / 1000);
  applyView(); const inEye = st.cam.mode === 'batSlow' || st.cam.mode === 'batEye';   // バッターの目線に入るとき、カメラの前をふさぐ2人は描かない（打ったあと、目線から離れるときも、近いうちは）
  const pass = !!(game.g && C.playerBatting(game.g)), hide = [[figs.catcher.root, 4.2], [figs.batter.root, 3.4], [aura, 3.4], [figs.runners[3].root, -9]].filter(([o, at]) => o && pass && o.visible && ((inEye && st.cam.pos.z < at) || camera.position.distanceTo(o.position) < 2 || (eye.mode && o === figs.runners[3].root))).map(([o]) => o);
  hide.forEach(o => { o.visible = false; }); renderer.render(scene, camera); hide.forEach(o => { o.visible = true; }); renderInsert(); placeWord();
  updateTimer(); fxStep(real * 1000);
}

/* ── スタート画面の設定 ── */
function showStart() {
  document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => {
    const k = row.dataset.opt;
    row.querySelectorAll('.mode-btn').forEach(b => { const on = String(opt[k]) === b.dataset.v; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); });
  });
  const d = D();
  timeTab = opt.diff; showTimeTable();
  $('hb-diff-hint').textContent = T.diffHint[opt.diff];
  $('hb-lead').innerHTML = T.lead[opt.dir];
  const r = readJSON(REC_KEY, {})[opt.diff];
  $('hb-record').innerHTML = r ? T.recStart(DL(), r) : T.noRec(DL());
}
// 「ピッチャーの速さとバッターの時間」の表：やさしい・ふつう・むずかしいのボタンで切り替えて表示する（表示だけ。難易度の設定は変えない）。
// 難易度を選び直すと、表もその難易度に合わせる
let timeTab = 'normal';
function showTimeTable() {
  if (!$('hb-time-table')) return;   // 日本語版は表を出さない（説明を短くした）
  const d = C.CONFIG.difficulty[timeTab] || D();
  document.querySelectorAll('#hb-time-tabs .mode-btn').forEach(b => { const on = b.dataset.v === timeTab; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); });
  const row = (label, lim) => `<tr><td>${label}</td><td>${C.speedKmh(lim)}km/h</td><td>${lim}${EN ? 's' : '秒'}</td><td>${T.within((lim * C.CONFIG.homerunWithin).toFixed(2))}</td><td>${T.within((lim * C.CONFIG.hitWithin).toFixed(2))}</td></tr>`;
  const rows = [1.5, 2, 3, 4, 6].map((t, i) => row(i ? T.rowAt(t) : T.rowIn(t), C.batterLimit(t, true, d.batterScale)));
  rows.push(row(T.rowNg, C.batterLimit(99, false, d.batterScale)));
  $('hb-time-table').innerHTML = rows.join('');
  $('hb-time-note').textContent = T.timeNote(DL(timeTab), C.CONFIG.limitScale, d.batterScale, C.batterLimit(0, true, d.batterScale), C.batterLimit(99, true, d.batterScale), C.CONFIG.pitcherMax);
}
document.querySelectorAll('#hb-time-tabs .mode-btn').forEach(b => b.addEventListener('click', () => { timeTab = b.dataset.v; showTimeTable(); }));
document.querySelectorAll('#start-section .diff-row[data-opt]').forEach(row => row.addEventListener('click', e => {
  const b = e.target.closest('.mode-btn'); if (!b) return;
  opt[row.dataset.opt] = b.dataset.v; quizAsk.pick(row.dataset.opt); saveJSON(OPT_KEY, opt); showStart();
  initAudio(); SND.select();
}));

/* ── 開始・終了 ── */
function startGame() {
  if (!SONGS) return;
  initAudio();
  [...Object.keys(SWING_IMG).map(swingSrc), ...Object.keys(PITCH_IMG).map(pitchSrc)].forEach(u => { new Image().src = u; });   // 最初の打席で待たせないよう、先に読んでおく
  $('start-section').classList.add('hidden'); $('game-section').classList.remove('hidden');
  document.body.classList.add('game-active'); window.scrollTo(0, 0);
  syncViewport(); showSound();
  if (!renderer) {
    try { initGL(); } catch (e) {
      console.error(e); quit(); $('hb-load').textContent = T.noWebgl; return;
    }
  }
  view.cur = null; layout();
  st.cam.pos.set(0, 40, 22); st.cam.look.set(0, 0, -40);
  if (!looping) { looping = true; lastReal = 0; lastG = 0; requestAnimationFrame(frame); }
  playGame();
}
function quit() {
  closeQuit(); yomi.stop();
  if (game.net) { const n = game.net; run++; game.net = null; game.rng = Math.random; n.leave(); } showNet('');
  closeTactic(); $('hb-cutin').className = '';
  run++; asking = null; ui.timer = null; ballSnd.stop(); cheerStop(0); ins.on = false; $('hb-insert').className = ''; st.catcher = null; eye.mode = ''; eye.miss = false; if (eye.rig) eye.rig.visible = false;
  for (const tw of [...tweens]) { tweens.delete(tw); tw.res(); }
  looping = false; fxList = []; lines = null;
  sky.p = []; sky.rockets = []; sky.flashes.forEach(f => scene.remove(f.s)); sky.flashes = []; sky.dirty = true;
  document.body.classList.remove('game-active');
  $('game-section').classList.add('hidden'); $('start-section').classList.remove('hidden'); $('hb-result').classList.add('hidden');
  $('hb-call').className = ''; $('hb-call').innerHTML = '';
  window.scrollTo(0, 0); showStart();
}
$('hb-start').addEventListener('click', startGame);

/* ── 合言葉でオンライン対戦（通信は js/karuta-baseball-net.js。押したときだけ読み込む） ── */
let joining = null;   // 相手を待っている間だけ { cancel }
function netStart(s) {
  joining = null; $('hb-wait').close();
  const c = s.cfg, a = s.role === 'a', other = { panda: 'lion', lion: 'panda', first: 'second', second: 'first' };   // 後から入った人は、もう片方のチーム・もう片方の順番
  const my = { dir: c.dir, diff: c.diff, set: c.set, chara: a ? c.chara : other[c.chara], first: a ? c.first : other[c.first] };
  game.net = { my, seed: s.seed, get live() { return s.live; }, send: s.send, recv: s.recv, giveUp: s.giveUp, leave: s.leave };
  netSeed(s.seed); showNet('ok'); startGame();
}
function netSeed(seed) { game.net.seed = seed >>> 0; game.rng = netMod.makeRng(game.net.seed); }
let netMod = null;
async function netJoin() {
  if (!SONGS || joining) return;
  const box = $('hb-word'), word = box.value.trim().slice(0, 50), err = $('hb-word-err'); err.textContent = '';
  if (!word) { err.textContent = T.net.empty; box.focus(); return; }
  initAudio(); SND.select();   // 相手が来たときに音が出るように、押したときに用意する
  $('hb-wait-msg').textContent = T.net.joining; $('hb-invite').hidden = true; $('hb-wait').showModal();
  const me = joining = { cancel() {} };
  const fail = why => { if (joining !== me) return; joining = null; $('hb-wait').close(); err.textContent = T.net.fail[why] || T.net.fail.error; };
  try {
    netMod = netMod || await import('./karuta-baseball-net.js?20261220-02');
    if (joining !== me) return;
    const cfg = { v: NET_V, dir: opt.dir, diff: opt.diff, chara: opt.chara, first: opt.first, set: opt.set };
    const room = await netMod.joinRoom(word, cfg, NET_V, {
      start: s => { if (joining === me) netStart(s); else s.leave(); },
      wait: () => { if (joining === me) { $('hb-wait-msg').textContent = T.net.wait(word); $('hb-invite').hidden = false; } },
      state: k => { if (!game.net) return; showNet(k); if (k === 'gone') $('hb-again').hidden = !$('hb-result').classList.contains('hidden'); },
      fail,
    });
    if (joining === me) me.cancel = room.cancel; else if (!game.net) room.cancel();
  } catch (e) { console.error(e); fail('error'); }
}
$('hb-join').addEventListener('click', netJoin);
$('hb-word').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); netJoin(); } });
$('hb-wait').addEventListener('close', () => { if (joining) { const j = joining; joining = null; j.cancel(); } });   // やめる・Esc
$('hb-wait-cancel').addEventListener('click', () => $('hb-wait').close());
$('hb-invite').addEventListener('click', async () => {   // 合言葉の入ったリンクを送る（スマホは共有メニュー、パソコンはコピー）
  const word = $('hb-word').value.trim().slice(0, 50), url = `${location.origin}${location.pathname}?room=${encodeURIComponent(word)}`, text = T.net.invite(word);
  try {
    if (navigator.share) { await navigator.share({ title: document.title, text, url }); return; }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    const b = $('hb-invite'), label = b.textContent; b.textContent = T.net.copied; setTimeout(() => { b.textContent = label; }, 2000);
  } catch (e) { if (e && e.name !== 'AbortError') prompt(T.net.copied, url); }
});
if (params.get('room')) {   // 招待のリンクから開いた：合言葉を入れておく（音を鳴らすため、入るのはボタンを押してから）
  $('hb-word').value = params.get('room').slice(0, 50); $('hb-word-err').textContent = T.net.invited;
  setTimeout(() => $('hb-online').scrollIntoView({ block: 'center' }), 300);
}
async function netAgain() {   // もう一試合：2人とも押したら、先攻・後攻を入れかえて始める
  const b = $('hb-again'), n = game.net, tok = run; b.disabled = true; b.textContent = T.net.againWait;
  n.send('r'); const s = await n.recv(true);
  if (tok !== run || game.net !== n) return;
  if (s !== 'r') { b.hidden = true; return; }
  n.my.first = n.my.first === 'first' ? 'second' : 'first';
  netSeed(Math.imul(n.seed, 31) + 7); playGame();
}

/* ── 先に20首を見て覚える（スタート画面。かるたボウリングと同じ）。右に問題の札・左に答えの札（ふつうは右が上の句、下の句→上の句のモードでは右が下の句の取り札） ── */
function renderStudy() {
  const list = $('hb-study-list'); list.textContent = '';
  // 苦手札（js/karuta-analysis.js。ほかのゲームと共通の記録）は枠の色を変え、印と最近の成績を出す（かるたボウリングと同じ）
  const ka = KA(), weak = new Map(ka && ka.weakList ? ka.weakList().map(x => [Number(x.n), x]) : []), note = ka && ka.weakText ? ka.weakText(LANG).note : null;
  const nWeak = opt.set.filter(n => weak.has(n)).length;
  if (nWeak) list.insertAdjacentHTML('beforeend', `<p class="hb-weak-in">${T.weakIn(nWeak)}</p>`);
  [...opt.set].sort((a, b) => a - b).forEach(n => {
    const s = songOf(n), card = document.createElement('div'), pair = document.createElement('div');
    card.className = 'hb-study-card'; pair.className = 'hb-study-pair'; pair.setAttribute('aria-hidden', 'true');   // 歌は下に文字でも出すので、読み上げソフトには出さない
    const w = weak.get(n);
    if (w) { card.classList.add('weak'); card.insertAdjacentHTML('beforeend', `<p class="hb-weak-tag"><b>${T.weakTag}</b>${note ? note(w.ok, w.recent) : ''}</p>`); }
    const q = document.createElement('div'), ls = kamiLines(n);
    q.className = 'hb-sfuda hb-skami'; q.style.setProperty('--n', longest(ls));
    q.innerHTML = `<p>${kamiHTML(n)}</p>`;
    const ans = document.createElement('div'), p = document.createElement('p');
    ans.className = 'karuta_card hb-sfuda'; ans.appendChild(p);
    if (window.FudaFace) window.FudaFace.render(p, s.torihuda, { vcenter: true, big: true }); else p.innerHTML = s.torihuda;
    if (REV()) pair.append(q, ans); else pair.append(ans, q);   // 縦書きの札なので右から読む：右に問題・左に答え
    card.appendChild(pair);
    card.insertAdjacentHTML('beforeend', `<p class="hb-study-uta" lang="ja"><span>${plain(s.first)}</span>　<span>${plain(s.second)}</span></p>${EN && s.modern_en ? `<p class="hb-study-en">${s.modern_en}</p>` : ''}<p class="hb-study-poet"><a href="${poemPage(n)}" target="_blank" rel="noopener">${T.no(n, poetOf(s))}</a></p>`);
    list.appendChild(card);
  });
}
function openStudy() {
  if (!SONGS) return;
  $('hb-study-note').textContent = T.studyNote[opt.dir];
  renderStudy(); $('hb-swap-msg').textContent = '';
  document.documentElement.style.overflow = 'hidden'; $('hb-study').showModal(); $('hb-study-body').scrollTop = 0;
}
$('hb-study-btn').addEventListener('click', () => { initAudio(); SND.select(); openStudy(); });
$('hb-swap').addEventListener('click', () => {
  opt.set = newSet(opt.set); saveJSON(OPT_KEY, opt); renderStudy(); $('hb-study-body').scrollTop = 0; SND.select();
  const m = $('hb-swap-msg'); m.textContent = ''; setTimeout(() => { m.textContent = T.swapped(SET_N); }, 80);   // 続けて押しても、変わったことが分かるように
});
$('hb-study-close').addEventListener('click', () => $('hb-study').close());
$('hb-study-start').addEventListener('click', () => { $('hb-study').close(); startGame(); });
$('hb-study').addEventListener('click', e => { if (e.target === $('hb-study')) $('hb-study').close(); });   // 外側をタップしたら閉じる
$('hb-study').addEventListener('close', () => { document.documentElement.style.overflow = ''; });
wireQuit($('hb-quit'), { text: () => (NET() ? T.net.quitAsk : T.quitAsk), now: () => !$('hb-result').classList.contains('hidden'), pause: pauseGame, resume: resumeGame, onQuit: quit });
$('hb-again').addEventListener('click', () => { ballSnd.stop(); if (game.net) { netAgain(); return; } for (const tw of [...tweens]) { tweens.delete(tw); tw.res(); } playGame(); });
$('hb-back').addEventListener('click', quit);
$('hb-sound').addEventListener('click', () => { opt.sound = opt.sound === 'on' ? 'off' : 'on'; saveJSON(OPT_KEY, opt); initAudio(); if (opt.sound !== 'on') { yomi.stop(); quizAsk.muted(); ballSnd.stop(); cheerStop(0); } showSound(); SND.select(); });
document.addEventListener('keydown', e => {
  if (!document.body.classList.contains('game-active') || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'f' || e.key === 'F') { useFocus(); return; }
  if (choosing) { const b = $('hb-tactic').children['1234'.indexOf(e.key)]; if (b) { e.preventDefault(); b.click(); } return; }
  if (e.key === '4') { takePitch(); return; }
  const i = '123456789'.slice(0, C.CONFIG.choices).indexOf(e.key);
  if (i >= 0 && asking) { const b = $('hb-choices').querySelectorAll('.hb-choice')[i]; if (b && !b.disabled) { e.preventDefault(); b.click(); } }
});
const relayout = () => { syncViewport(); if (document.body.classList.contains('game-active')) layout(); };
window.addEventListener('resize', relayout);
if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
$('game-section').addEventListener('touchmove', e => { if (!e.target.closest('#hb-result-body')) e.preventDefault(); }, { passive: false });

/* ── 起動 ── */
showStart();
$('hb-load').textContent = T.loading;
loadData().then(() => { $('hb-start').disabled = false; $('hb-study-btn').disabled = false; $('hb-join').disabled = false; $('hb-load').textContent = ''; }).catch(() => { $('hb-load').textContent = T.loadErr; });

if (DEBUG) {
  window.HB = {
    get g() { return game.g; }, get stats() { return game.stats; }, get asking() { return asking; }, get ball() { return ball; }, st, C, opt, figs,
    answer(right) { if (!asking) return false; const nums = [...$('hb-choices').querySelectorAll('.hb-choice')].map(b => Number(b.dataset.n)); pick(right ? asking.correct : nums.find(x => x !== asking.correct)); return true; },
    start: startGame, quit, game, get choosing() { return !!choosing; }, choose: pickTactic, useFocus, take: takePitch,
    sky() { $('hb-quiz').classList.add('away'); st.cam.mode = 'sky'; skyFinale(); },   // 花火だけを見る（テスト用）
    insert: () => batterInsert(1), ins, PIT_VIEW, setWatch, BAT_CAM, startPitch, zoomBall,   // 打たれる瞬間のインサートだけを見る（テスト用）
  };
}
