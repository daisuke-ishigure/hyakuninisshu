/* 百人一首 蛇使いゲーム（karuta-snake.html）のルールと計算。画面・3D・音には触らないので、このファイルだけで確かめられる。
   ルール：上の句を見て、3枚の取り札から続きの下の句を選ぶ。出題する20首（SET）は、始める前に決めて、予習できる。本番は、その20首を1回ずつ出す。まちがいの札も、同じ20首から選ぶ。 */
/* 英語版（*_en.html）：L10(日本語, 英語) で、ページの言語のほうを使う */
export const EN = typeof document !== 'undefined' && document.documentElement.lang === 'en', L10 = (ja, en) => (EN ? en : ja);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
export const shuffle = (a, rnd = Math.random) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
export const SET = 20, CHOICES = 3, WEAK_MAX = 8, ALL = Array.from({ length: 100 }, (_, i) => i + 1);

/* 難易度。count … 出題数（SET まで）、limit … 1首の時間（秒）、step … 上の句を1文字ずつ出す間隔（秒。0 は最初から全文）、base … 正解の点、speed … いちばん速いときに足される点、short … 決まり字の短い歌を選びやすくする */
export const LEVELS = {
  easy: { name: L10('やさしい', 'Easy'), count: 20, limit: 20, step: 0, base: 100, speed: 50, short: true },
  normal: { name: L10('ふつう', 'Normal'), count: 20, limit: 10, step: 0, base: 100, speed: 150, short: false },
  hard: { name: L10('むずかしい', 'Hard'), count: 20, limit: 8, step: .3, base: 120, speed: 230, short: false },
};
export const COMBO = 10, COMBO_MAX = 10, PERFECT = 1000;   // 連続正解1つごとに足す点・その上限の数・全問正解
export const points = (L, sec, streak) => L.base + Math.round(L.speed * clamp(1 - sec / L.limit, 0, 1)) + COMBO * Math.min(COMBO_MAX, Math.max(0, streak - 1));

/* 出題する20首を決める。くじ引きで選び、苦手札は当たりやすくする（ただし WEAK_MAX 首まで）。recent … 前に出した歌（新しい順）。当たりにくくする。kimariji(n) … 決まり字の長さ */
export function pickSet({ weak = [], recent = [], short = false, kimariji = () => 3, now = [] } = {}, rnd = Math.random) {
  const last = new Set(recent.slice(0, SET)), older = new Set(recent.slice(SET, SET * 2)), W = new Set(weak), cur = new Set(now), out = [], left = new Set(ALL);
  const weight = n => (W.has(n) ? 5 : 1) * (cur.has(n) ? (W.has(n) ? .5 : .04) : last.has(n) ? (W.has(n) ? .6 : .12) : older.has(n) ? .5 : 1) * (short ? [2.4, 2.4, 1.8, 1, .4, .3, .3][clamp(kimariji(n), 0, 6)] : 1);
  let weakIn = 0; while (out.length < SET) {
    const pool = [...left].filter(n => weakIn < WEAK_MAX || !W.has(n)), w = pool.map(weight); let r = rnd() * w.reduce((a, b) => a + b, 0), i = 0; while (i < pool.length - 1 && (r -= w[i]) > 0) i++;
    const n = pool[i]; left.delete(n); out.push(n); if (W.has(n)) weakIn++;
  } return out.sort((a, b) => a - b);
}
export const validSet = a => Array.isArray(a) && a.length === SET && new Set(a).size === SET && a.every(n => ALL.includes(n));

/* 問題を作る。nums … 出す歌、set … 予習した20首（まちがいの札はここから。使った回数の少ない札を先に使う）。正解の場所は、3か所を同じ回数ずつ使い、3回続けて同じにしない */
export function makeQuiz(nums, set, rnd = Math.random) {
  const order = shuffle(nums, rnd), used = new Map(set.map(n => [n, 0])); let at = [];
  for (let k = 0; k < 200; k++) { at = []; while (at.length < order.length) at.push(...shuffle([0, 1, 2], rnd)); at = at.slice(0, order.length); if (!at.some((v, i) => i > 1 && v === at[i - 1] && v === at[i - 2])) break; }
  return order.map((n, i) => { const wrong = shuffle(set.filter(x => x !== n), rnd).sort((a, b) => used.get(a) - used.get(b)).slice(0, CHOICES - 1); wrong.forEach(x => used.set(x, used.get(x) + 1)); const cards = shuffle(wrong, rnd); cards.splice(at[i], 0, n); return { n, cards }; });
}

/* 蛇の機嫌（0〜1）。正解で上がり、まちがいで下がる。点数には関係しない */
export const mood = { start: .5, ok: v => clamp(v + .11, 0, 1), ng: v => clamp(v - .17, 0, 1) };
/* ダンス。from … このきげん以上のときに踊る、at … この連続正解で必ず踊る。hold … 踊る長さ（拍。1拍は曲の76拍/分） */
export const DANCES = {
  kune: { name: L10('くねくねダンス', 'Wiggle Dance'), from: 0, hold: 4 }, kubi: { name: L10('首ふりダンス', 'Head-Bob Dance'), from: 0, hold: 4 }, nobi: { name: L10('のびのびダンス', 'Stretchy Dance'), from: .5, hold: 4 }, guru: { name: L10('ぐるぐるダンス', 'Spinning Dance'), from: .6, hold: 4 }, haya: { name: L10('高速ダンス', 'Speed Dance'), from: .75, hold: 4 },
  heart: { name: L10('ハートのダンス', 'Heart Dance'), at: 5, hold: 6, how: L10('5連続で正解すると見られる', 'Get 5 in a row to see it') }, jump: { name: L10('大ジャンプのダンス', 'Big Jump Dance'), at: 10, hold: 8, how: L10('10連続で正解すると見られる', 'Get 10 in a row to see it') }, eight: { name: L10('八の字のダンス', 'Figure-Eight Dance'), at: 15, hold: 6, how: L10('15連続で正解すると見られる', 'Get 15 in a row to see it') }, legend: { name: L10('伝説の舞', 'Legendary Dance'), hold: 12, how: L10('全問正解すると見られる', 'Get every question right to see it') },
};
export const specialAt = streak => Object.keys(DANCES).find(k => DANCES[k].at === streak) || null;
export function pickDance(m, seen, last, rnd = Math.random) {   // まだ見ていないダンスを先に選ぶ。同じものは続けない
  const can = Object.keys(DANCES).filter(k => DANCES[k].from != null && m >= DANCES[k].from && k !== last), fresh = can.filter(k => !seen.includes(k)), list = fresh.length && rnd() < .7 ? fresh : can; return list[Math.floor(rnd() * list.length)] || 'kune';
}
/* 称号：正解の割合で決まる */
export const TITLES = [{ min: 1, name: L10('伝説の蛇使い', 'Legendary Snake Charmer'), text: L10('全問正解！ 蛇も大満足です', 'All correct! The snake is delighted.') }, { min: .8, name: L10('熟練蛇使い', 'Expert Snake Charmer'), text: L10('蛇はあなたの笛が大好きです', 'The snake loves your flute.') }, { min: .5, name: L10('一人前の蛇使い', 'Skilled Snake Charmer'), text: L10('蛇と息が合ってきました', 'You and the snake are getting in step.') }, { min: 0, name: L10('見習い蛇使い', 'Apprentice Snake Charmer'), text: L10('蛇は、また笛を聞きたそうです', 'The snake would like to hear your flute again.') }];
export const titleOf = rate => TITLES.find(t => rate >= t.min);

/* 歌に合わせた演出：正解したとき、歌に出てくるものを舞台に出す（js/karuta-snake-fx.js が描く）。label … 短冊に書くことば（空なら短冊は出さない）、of … その歌。2つ重ねる歌は PLUS に書く */
export const SCENES = {
  sakura: { label: L10('桜', 'cherry blossoms'), of: [9, 33, 61, 66, 73, 96] }, ume: { label: L10('梅', 'plum blossoms'), of: [35] }, momiji: { label: L10('紅葉', 'autumn leaves'), of: [5, 17, 24, 26, 32, 69] }, kiku: { label: L10('白菊', 'white chrysanthemums'), of: [29] }, matsu: { label: L10('松', 'pine trees'), of: [16, 34] }, kusa: { label: L10('草', 'grasses'), of: [47, 58, 100] },
  yuki: { label: L10('雪', 'snow'), of: [4, 15, 31] }, shimo: { label: L10('霜夜', 'a frosty night'), of: [6, 91] }, tsuyu: { label: L10('露', 'dew'), of: [1, 37, 75] }, kiri: { label: L10('霧', 'mist'), of: [64, 87] }, kaze: { label: L10('風', 'wind'), of: [12, 22, 71, 74, 94] },
  tsuki: { label: L10('月', 'the moon'), of: [7, 21, 23, 30, 36, 57, 59, 68, 79, 86] }, yuuhi: { label: L10('夕暮れ', 'evening'), of: [70, 98] }, nami: { label: L10('海', 'the sea'), of: [11, 18, 19, 20, 42, 46, 48, 60, 72, 76, 88, 90, 92, 93] }, kawa: { label: L10('川', 'a river'), of: [13, 27, 77] }, taki: { label: L10('滝', 'a waterfall'), of: [55] },
  tori: { label: L10('鳥', 'birds'), of: [3, 62, 78, 81] }, koromo: { label: L10('衣', 'robes'), of: [2] }, hi: { label: L10('火', 'fire'), of: [49, 51, 97] }, koi: { label: L10('恋', 'love'), of: [14, 25, 38, 39, 40, 41, 43, 44, 45, 50, 52, 53, 54, 56, 63, 65, 67, 80, 82, 85, 89] }, hikari: { label: '', of: [8, 10, 28, 83, 84, 95, 99] },
};
export const PLUS = { 24: 'kaze', 78: 'nami', 81: 'tsuki', 87: 'yuuhi', 96: 'kaze', 97: 'nami' };
export const sceneOf = n => Object.keys(SCENES).find(k => SCENES[k].of.includes(n)) || 'hikari';

/* ハプニング：正解のあと、まれに起きる（点には関係しない）。1回の遊びで HAP.max 回まで。特別なダンスのときと、はじめの2首では起きない */
export const HAP = { rate: .1, max: 2, from: 2 };
export const HAPS = { kushami: { name: L10('蛇のくしゃみ', 'Snake Sneeze'), sec: 3 }, turban: { name: L10('ターバンどろぼう', 'Turban Thief'), sec: 4 }, nakami: { name: L10('カゴの中身ちがい', 'Wrong Basket'), sec: 3.9 }, karamari: { name: L10('からまった蛇', 'Tangled Snake'), sec: 3.6 }, kin: { name: L10('金の蛇', 'Golden Snake'), sec: 3.6 } };
export function pickHap({ i, count, special, seen, last }, rnd = Math.random) { if (special || i < HAP.from || count >= HAP.max || rnd() >= HAP.rate) return null; const all = Object.keys(HAPS).filter(k => k !== last), fresh = all.filter(k => !seen.includes(k)), list = fresh.length ? fresh : all; return list[Math.floor(rnd() * list.length)]; }
