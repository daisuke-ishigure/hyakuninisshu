/* 羊たちのおやすみ大作戦の設定とルール（画面・3D には触らない）。難しさ・お話・せりふは、ここの表を直せば変わる。
   LEVELS … goal 眠るまでの連続正解数、time 1問の秒数、charms お守り（まちがえても連続が切れない回数）、rest 正解のあと次の問題までの秒数
   CASTS … ステージ。眠らせる相手を足すときは、ここに1つ足し、形を js/karuta-sheep-figure.js の makePatient に足す
   accidents … アクシデントが起こる連続正解数（1ゲームで1回ずつ） */
/* 日本語版（karuta-sheep.html）と英語版（karuta-sheep_en.html）で共通。文は say(日本語, 英語) で並べて書く */
export const EN = typeof document !== 'undefined' && document.documentElement.lang === 'en', say = (ja, en) => (EN ? en : ja);
const cap = s => s[0].toUpperCase() + s.slice(1);

export const LEVELS = {
  easy: { name: say('かんたん', "Easy"), goal: 6, time: 15, charms: 3, rest: 2.1, accidents: [2, 4] },
  normal: { name: say('ふつう', "Normal"), goal: 9, time: 10, charms: 2, rest: 1.9, accidents: [3, 5, 7] },
  hard: { name: say('むずかしい', "Hard"), goal: 12, time: 6, charms: 1, rest: 1.6, accidents: [3, 5, 7, 9] },
};
export const MAX_CHARMS = 5;   // 相手が目を覚ますたびに、お守りを1個多く持って再挑戦できる（この数まで）。苦手な人ほど助かり、まちがえない人の難しさは変わらない
export const EXTRA = { card: 0, band: 3, ear: 7 };   // 音のみ・音なしは、問題が出そろうまでの時間を足す

/* お話：act … 場面（js/karuta-sheep-scene.js の ACTS）、who … 話す人（なければ語り）、t … 文 */
export const CASTS = {
  panda: { name: say('パンダ', 'the panda'), story: (g, rev) => [
    { act: 'sigh', t: say('むかしむかし、もう何日も眠れないパンダがいました。', "Once upon a time, there was a panda who had not slept for days.") },
    { act: 'toss', t: say('右を向いても、左を向いても、眠れません。パンダは、すっかり困ってしまいました。', "It turned to the right, it turned to the left, but sleep would not come. The poor panda did not know what to do.") },
    { act: 'circle', t: say('羊たちはパンダを寝かせ、ベッドのまわりをぐるぐる回りました。', "So the sheep tucked the panda into bed and walked round and round it.") },
    { act: 'fail', t: say('ところが、パンダの目はぱっちり。まったく効きません。', "But the panda’s eyes stayed wide open. It did not work at all.") }, ...spellTalk(say('パンダ', 'the panda'), g, rev)] },
  lion: { name: say('ライオン', 'the lion'), story: (g, rev) => [
    { act: 'sigh', t: say('むかしむかし、もう何日も眠れないライオンがいました。', "Once upon a time, there was a lion who had not slept for days.") },
    { act: 'toss', t: say('右を向いても、左を向いても、眠れません。百獣の王も、すっかり困ってしまいました。', "It turned to the right, it turned to the left, but sleep would not come. Even the king of beasts did not know what to do.") },
    { act: 'circle', t: say('羊たちはライオンを寝かせ、ベッドのまわりをぐるぐる回りました。', "So the sheep tucked the lion into bed and walked round and round it.") },
    { act: 'fail', t: say('ところが、ライオンの目はぱっちり。まったく効きません。', "But the lion’s eyes stayed wide open. It did not work at all.") }, ...spellTalk(say('ライオン', 'the lion'), g, rev)] },
};
const LADY = say('美女の羊', "Lady Sheep");
function spellTalk(name, g, rev) { return [
  { act: 'enter', who: LADY, t: say('実は、わたしたち羊の一族には、代々伝わる不思議な呪文があるのです。', "We sheep have a mysterious spell, handed down from generation to generation.") },
  { act: 'teach', who: LADY, t: say(`呪文は、${rev ? '下の句の前にくる、正しい上の句' : '上の句に続く、正しい下の句'}。${g}問続けて正解すると、${name}はぐっすり眠りますよ。`, `The spell is the right ${rev ? 'upper verse to go before the lower verse' : 'lower verse to follow the upper verse'}. Answer ${g} in a row, and ${name} will fall fast asleep.`) }]; }

/* アクシデント：相手ごと。最初に書いたものが必ず最初に起こり、あとは順番が毎回変わる。3D の動きは js/karuta-sheep-accident.js（同じ名前）
   call … 起きたこと、how … どうすればよいか、say … 美女の羊のせりふ、title … 出題の見出し、done … 解決したとき */
export const ACCIDENTS = {
  panda: {
    mosquito: { call: say('蚊が飛んできた！', "A mosquito!"), how: say('正しい札で、蚊を追い払おう。', "Pick the right card to shoo it away."), say: say('大丈夫。蚊を追い払うのも、実は呪文なのです！', "Don’t worry. There is a spell for mosquitoes, too!"), title: say('蚊を追い払う呪文', "Shoo-Away Spell"), done: say('蚊は、夜空へ帰っていきました。', "The mosquito flew off into the night sky.") },
    noise: { call: say('金だらいが落ちた！', "Falling washbasins!"), how: say('正しい札で、静かな夜に戻そう。', "Pick the right card to bring back the quiet."), say: say('びっくりしましたね。呪文で片づけましょう。', "What a fright! Let’s tidy up with a spell."), title: say('静かにする呪文', "Hush Spell"), done: say('きれいに片づきましたよ。', "All neat and tidy again.") },
    hungry: { call: say('おなかがすいた！', "A hungry tummy!"), how: say('正しい札で、笹をごちそうしよう。', "Pick the right card to serve some bamboo."), say: say('おなかが鳴って眠れないのですね。', "That rumbling tummy won’t let you sleep, will it?"), title: say('ごちそうの呪文', "Midnight Snack Spell"), done: say('おなかいっぱい。ごちそうさま！', "All full now. That was delicious!") },
    sneeze: { call: say('羊がくしゃみ！', "A sneezing sheep!"), how: say('正しい札で、羊をあたためよう。', "Pick the right card to warm up the sheep."), say: say('あらあら、夜風で冷えたのですね。', "Oh dear, the night breeze is chilly."), title: say('ぽかぽかの呪文', "Cozy Spell"), done: say('マフラーで、ぽかぽかです。', "Snug and warm in a scarf.") },
  },
  lion: {
    roar: { call: say('寝ぼけて、ガオー！', "A sleepy roar!"), how: say('正しい札で、ライオンを落ち着かせよう。', "Pick the right card to calm the lion."), say: say('大丈夫。寝ぼけているだけですよ。', "Don’t worry. It’s only half awake."), title: say('静かにする呪文', "Hush Spell"), done: say('すうっと、静かになりました。', "And all is quiet again.") },
    stuck: { call: say('たてがみに枕がからまった！', "Pillow stuck in the mane!"), how: say('正しい札で、枕を外してあげよう。', "Pick the right card to free the pillow."), say: say('あらまあ、もじゃもじゃです。', "My, what a tangle!"), title: say('するりとほどく呪文', "Untangling Spell"), done: say('するりと取れましたよ。', "It slipped right off.") },
    hunt: { call: say('夢の中で、狩りを始めた！', "Hunting in a dream!"), how: say('正しい札で、お肉をつかまえさせてあげよう。', "Pick the right card to let the lion catch its meat."), say: say('寝たまま走っています！', "It’s running in its sleep!"), title: say('夢をかなえる呪文', "Dream-Come-True Spell"), done: say('つかまえました！大満足です。', "Caught it! One happy lion.") },
    nose: { call: say('鼻風船がはじけた！', "The nose bubble popped!"), how: say('正しい札で、もう一度うとうとさせよう。', "Pick the right card to bring back the drowsiness."), say: say('あらあら、目が覚めてしまいましたね。', "Oh dear, wide awake again."), title: say('うとうと戻る呪文', "Nod-Off-Again Spell"), done: say('また、うとうとしてきましたよ。', "Look, those eyes are closing again.") },
    slip: { call: say('ベッドから落ちそう！', "Slipping out of bed!"), how: say('正しい札で、真ん中に戻そう。', "Pick the right card to move the lion back."), say: say('あぶない！呪文で支えましょう。', "Careful! Let’s hold it up with a spell."), title: say('ふわりと運ぶ呪文', "Floating Spell"), done: say('ふう、真ん中に戻りました。', "Phew, back in the middle of the bed.") },
  },
};
/* 1ゲーム分の予定：[{ at: 連続正解数, kind }] */
export function plan(cast, level) { const [first, ...rest] = Object.keys(ACCIDENTS[cast]); for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; } const l = [first, ...rest]; return LEVELS[level].accidents.slice(0, l.length).map((at, i) => ({ at, kind: l[i] })); }

/* せりふ：連続正解数・残りの問題数で変える */
export function praise(s, name) {
  const left = s.goal - s.streak; if (left === 1) return say(`あと1問で、${name}はぐっすりです！`, `One more, and ${name} will be fast asleep!`); if (left === 2) return say('あと2問！そのまま、そのまま。', "Two to go! Keep it up.");
  return { 1: say('お見事！呪文が届いたわ。', "Well done! The spell got through."), 3: say('おお、効いてきたわ！', "Oh, it’s starting to work!"), 5: say(`${name}が、うとうとしてきたわ。`, `${cap(name)} is getting drowsy.`), 7: say('すてき！まぶたが重そうよ。', "Lovely! Those eyelids look heavy."), 10: say('もう夢の入り口よ。', "Almost in dreamland."), 12: say('羊の一族も、びっくりよ！', "All the sheep are amazed!") }[s.streak] || '';
}
/* 小さな吹き出し（js/karuta-sheep-talk.js）。同じ場面のせりふが続かないように、順に出す
   awake … 問題のはじめ（まだ眠くないとき）、drowsy … 正解したとき（眠気 0〜1 の境目と、そのせりふ）、cheer／last … 羊の応援（last は残り3問から）、sorry … まちがえたとき、woke … 連続が0に戻ったとき */
export const TALK = {
  awake: [say('眠れない…', "I can’t sleep…"), say('目がギンギンだ…', "I’m wide awake…"), say('羊が1匹、羊が2匹…', "One sheep, two sheep…"), say('どうして眠れないんだろう…', "Why can’t I sleep?")],
  drowsy: [[.2, [say('ん？いい声だなあ…', "Hm? What a nice voice…"), say('なんだか、ほっとする…', "How soothing…")]], [.45, [say('なんか、ねむくなってきた…', "I’m getting sleepy…"), say('ふわあ…', "*Yawn*…")]], [.75, [say('まぶたが、重い…', "My eyelids are heavy…"), say('うとうと…', "Nodding off…")]], [1, [say('もう、起きていられない…', "Can’t stay awake…"), say('むにゃ…', "Mm…")]]],
  cheer: [say('いい調子！', "Nice!"), say('その調子！', "Keep going!"), say('すごい、すごい！', "Wow, wow!"), say('効いてる、効いてる！', "It’s working!")], last: [say('もう一息！', "Almost there!"), say('あと少し！', "Just a little more!"), say('しーっ、静かに…', "Shh, quiet…")], sorry: [say('ドンマイ！', "No problem!"), say('次はいける！', "You’ll get the next one!"), say('だいじょうぶ！', "It’s okay!")], woke: [say('はっ！目が覚めた…', "Huh! I’m awake…")],
  sigh: [say('眠れない…', "I can’t sleep…")], toss: [say('うーん、うーん…', "Ugh… hmm…")], circle: [say('眠くなれ〜、眠くなれ〜', "Sleepy, sleepy…")], fail: [say('あれれ？効かないぞ', "Huh? It’s not working")], deep: [say('むにゃむにゃ…', "Zzz… mm…")], peace: [say('やったー！', "Hooray!"), say('{who}さん、眠れたね！', "Sound asleep!")], slept: [say('大成功！', "We did it!"), say('よかったね〜', "So glad!"), say('{who}さん、ぐっすりだね！', "Fast asleep!"), say('いい夢を見てね', "Sweet dreams"), say('呪文ってすごい！', "What a spell!"), say('おやすみなさ〜い', "Good night!")], solved: [say('やったー！', "Hooray!"), say('よかった、よかった！', "Thank goodness!"), say('助かったね！', "Saved!")],   // {who} は、眠らせた相手の名前
  mosquito: [say('気になって眠れない…', "I can’t sleep like this…")], noise: [say('わっ、何の音？', "Eek, what was that?")], hungry: [say('おなかがすいた…', "I’m hungry…")], sneeze: [say('羊さん、寒いのかな…', "Is that sheep cold?")], roar: [''], stuck: [say('取れないよ〜', "It won’t come off!")], hunt: [say('待て〜…むにゃ', "Wait… mm…")], nose: [say('はっ！目が覚めた…', "Huh! I’m awake…")], slip: [say('お、落ちる〜', "I’m f-falling!")],
};
const turn = {}; export const line = (k, i) => { const l = i === undefined ? TALK[k] : TALK[k][i][1], id = `${k}${i ?? ''}`; turn[id] = ((turn[id] ?? -1) + 1) % l.length; return l[turn[id]]; };
/* 美女の羊が、クリアしたときに言う（ms：まちがえた数） */
export const thanks = ms => (ms ? say('あきらめずに、呪文を正しく言ってくれたおかげだわ！', "All because you never gave up on the spell!") : say('あなたが、呪文を正しく言ってくれたおかげだわ！', "All because you got the spell just right!"));
export const drowsy = s => line('drowsy', TALK.drowsy.findIndex(([v]) => s.streak / s.goal <= v));
export const cheer = s => line(s.goal - s.streak <= 3 ? 'last' : 'cheer');
export const comfort = (r, name, was, more) => (r === 'charm' ? say('お守りが守ってくれました。連続はそのままです！', "A charm protected you. Your streak is safe!") : !was ? say('あせらなくて大丈夫。もう一度！', "No need to rush. Try again!") : say(`${name}が目を覚ましました。${more ? 'お守りを1個増やしますね！' : '大丈夫、もう一度！'}`, `${cap(name)} woke up. ${more ? 'Here is one more charm for you!' : 'It’s okay, try again!'}`));

export function newState(level) { const L = LEVELS[level]; return { goal: L.goal, charms: L.charms, max: L.charms, streak: 0, best: 0, right: 0, asked: 0, time: 0, done: false }; }
/* アクシデントを解決すると、減っていたお守りが1個戻る → 戻ったら true */
export function reward(s) { if (s.charms >= s.max) return false; s.charms++; return true; }
/* 1問の結果を入れる → 'ok' 正解、'clear' 眠った、'charm' お守りで助かった、'reset' 連続が0に戻った（お守りは、前より1個多く持ち直す） */
export function answer(s, { ok, time }) {
  s.asked++; s.time += time; if (ok) { s.right++; s.streak++; s.best = Math.max(s.best, s.streak); if (s.streak >= s.goal) { s.done = true; return 'clear'; } return 'ok'; }
  if (s.streak > 0 && s.charms > 0) { s.charms--; return 'charm'; } if (s.streak > 0) s.max = Math.min(MAX_CHARMS, s.max + 1); s.streak = 0; s.charms = s.max; return 'reset';
}
export const sleepiness = s => (s.done ? 1 : .92 * s.streak / s.goal);
