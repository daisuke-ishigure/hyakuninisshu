/* 百人一首 人物相関図バトル：「練習」モード。決まった牌で、遊び方を5つの場面に分けて教える。
   ルールは js/soukanzu-core.js のまま。ここには、牌の配り方・相手の動き・場面ごとの言葉だけを書く。画面は js/hyakunin-soukanzu.js（ss.goal があるときの表示）。
   牌を変えるときは、手牌の中に、教えていない関係が残らないようにする（練習の説明と合わなくなるため） */
import { makeRng, pickDeck } from './soukanzu-core.js?20270101-15';
import { L10 } from './soukanzu-en.js?20270101-15';

const HAND0 = [57, 10, 97, 58, 5, 102, 18];   // 紫式部・蝉丸・定家・大弐三位・猿丸太夫・定子・藤原敏行
const DRAW = [59, 104, 1, 103];               // 早取りの後に来る牌：赤染衛門・一条天皇・天智天皇・彰子
const TOSS = { 1: 4, 2: 93 };                 // 相手が捨てる牌：右の人は山部赤人、向かいの人は鎌倉右大臣（源実朝）
const FIXED = [...HAND0, ...DRAW, ...Object.values(TOSS)];

/* 場面。act … 正しい操作、tiles … タップする牌、say … タップした数ごとの説明（[番号] は人物の名前、{who} は捨てた人）、btn … 最後に押すボタン、miss … ちがう牌をタップしたとき */
export const STEPS = 5;
export const LESSONS = [
  { no: 1, act: 'm.57.58', tiles: [57, 58], btn: L10('2人で出す', 'Play the pair'), miss: L10('この人は、紫式部とも大弐三位とも関係がありません。光っている牌をタップしよう', 'This person is not connected to Murasaki Shikibu or Daini no Sanmi. Tap the glowing tiles'),
    say: [L10('[57]と[58]は、親子です。光っている2枚をタップ！', '[57] and [58] are mother and daughter. Tap the 2 glowing tiles!'), L10('もう1枚もタップ！', 'Now tap the other one!'), L10('「2人で出す」を押すと、点が入ります。', 'Press “Play the pair” to score.')] },
  { no: 2, act: 'd.5', tiles: [5], btn: L10('捨てる', 'Discard'), miss: L10('今は、光っている牌を捨ててみよう', 'For now, discard the glowing tile'),
    say: [L10('番の最後に、1枚捨てます。関係のある人がいない[5]をタップ！', 'At the end of your turn, discard one tile. No one here is connected to [5], so tap him!'), L10('「捨てる」を押すと、次の人の番になります。', 'Press “Discard” to pass the turn to the next player.')] },
  { no: 3, act: 'q.0.97', tiles: [97], miss: L10('この人は、鎌倉右大臣と関係がありません。光っている牌をタップしよう', 'This person is not connected to the Minister of the Right of Kamakura. Tap the glowing tile'),
    say: [L10('{who}が[93]を捨てました。先生の[97]をタップすると、もらえます！', '{who} discarded [93]. Tap his teacher, [97], to take him!')] },
  { no: 4, act: 'j.59.0', tiles: [59], btn: L10('つなげる', 'Add on'), miss: L10('今は、光っている牌をタップしよう', 'For now, tap the glowing tile'),
    say: [L10('[59]は、さっき出した[57]の仲間です。タップ！', '[59] is a friend of [57], who you played earlier. Tap her!'), L10('「つなげる」を押すと、前に出した組に入って、点がふえます。', 'Press “Add on” to add her to the group you played and score more.')] },
  { no: 5, act: 'm.102.104.103', tiles: [102, 104, 103], btn: L10('3人セットを出す', 'Play the set of 3'), miss: L10('この人は、3人とつながりません。光っている牌をタップしよう', 'This person is not connected to these 3. Tap the glowing tiles'),
    say: [L10('[102]・[104]・[103]は、3人ともつながります。3枚ともタップ！', '[102], [104] and [103] are all connected. Tap all 3!'), L10('あと2枚！', '2 more!'), L10('あと1枚！', '1 more!'), L10('まとめて出すと、3人セットのボーナス＋3点！', 'Play them together for a set-of-3 bonus: +3 points!')] },
  { no: 5, act: 'w', tiles: [], btn: L10('上がる', 'Go out'), win: true, miss: L10('「上がる」を押そう', 'Press “Go out”'), say: [L10('5種類の関係がそろいました！「上がる」を押すと、＋5点で終わりです。', 'You have 5 kinds of connection! Press “Go out” to end the game with +5 points.')] },
];
/* 終わりの画面 */
export const LEARNED = [L10('関係のある2人を選んで、出す', 'Choose 2 connected people and play them'), L10('番の最後に、要らない牌を1枚捨てる', 'Discard a tile you don’t need at the end of your turn'), L10('捨てられた人を、すぐにもらう（早取り）', 'Take a person right after they are discarded (quick grab)'), L10('出した組に、後からつなげる', 'Add people to a group you have already played'), L10('3人セットを出し、5種類そろえて上がる', 'Play a set of 3, collect 5 kinds, and go out')];
export const BEFORE = [L10('勝つのは、点が一番高い人です。', 'The highest score wins.'), L10('早取りは、待ってくれません。急いでタップしよう。', 'Quick grabs don’t wait. Tap fast!'), L10('出せる人がいない番は、1枚捨てるだけです。', 'If you have no one to play, just discard one tile.'), L10('対戦では、牌を1枚選ぶと、関係のある人が光ります。光り方は「ヒント」で変えられます。', 'In a game, when you choose a tile, connected people glow. You can change this under “Hints”.')];

export function practiceGame() {
  const rest = pickDeck(1).flatMap((l) => [l.a, l.b]).filter((n) => !FIXED.includes(n)).slice(0, 48 - FIXED.length), take = (n) => rest.splice(0, n);
  const players = [HAND0.slice(), [TOSS[1], ...take(5)], [TOSS[2], ...take(5)], take(6)].map((hand) => ({ hand, groups: [], river: [], quick: 0, joins: 0 }));
  const two = take(2);   // 相手2人が引く牌
  return { rng: makeRng(1), pairs: [], humans: [false, false, false, false], log: 0, turn: 0, phase: 'turn', last: null, over: false, ended: null, winner: -1, turns: [1, 0, 0, 0], drew: [],
    wall: [...rest, ...DRAW.slice().reverse(), ...two], players };   // 山は後ろから引く
}
export function practiceSession({ sleep, again }) {
  let i = 0;
  const table = practiceGame();
  return {
    kind: 'practice', seat: 0, humans: [true, false, false, false], limit: 0, table, people: [...table.wall, ...table.players.flatMap((p) => p.hand)], again,
    get goal() { return LESSONS[i]; },
    async step(s, askFn) {
      if (s.phase === 'turn' ? s.turn === 0 : s.last.from === 2) { const act = await askFn(); if (act != null) i++; return act; }
      if (s.phase === 'turn') { await sleep(900); return `d.${TOSS[s.turn]}`; }
      await sleep(s.last.from ? 1300 : 300); return 'p';
    },
  };
}
