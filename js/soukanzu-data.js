/* 百人一首 人物相関図バトル：関係の種類と点数。人物と関係のもとデータは js/soukanzu-people.js。
   ゲームに出すのは、小学5年生が聞いてすぐ分かる関係だけ（「つき合いがあった」「先祖」「歌人を助ける」などは出さない）。
   点を変えるときは KINDS の pts を、出す関係を変えるときは SKIP・CHANGE を直す（遊び方の表＝hyakunin-soukanzu.html も合わせる） */
import { PEOPLE, LINKS } from './soukanzu-people.js?20261224-20';

/* 関係の種類（この順でスタンプ欄に並ぶ）。short … 札と札の間に出す1文字、deck … 1回に使う24組のうちの数 */
export const KINDS = {
  oya:  { name: '親子',         short: '親', color: '#c2361f', pts: 2, deck: 5, about: '父・母と、子ども' },
  shin: { name: '兄弟・親せき', short: '族', color: '#b36200', pts: 3, deck: 4, about: '兄弟や姉妹、孫、いとこ、おじ・おば' },
  fufu: { name: '夫婦・恋人',   short: '恋', color: '#d6336c', pts: 5, deck: 2, about: '夫婦と、恋人どうし' },
  nushi:{ name: '仕える',       short: '仕', color: '#6b3fa0', pts: 2, deck: 4, about: '天皇や后と、そのもとで働いた人' },
  shi:  { name: '先生と弟子',   short: '師', color: '#1f6fae', pts: 5, deck: 2, about: '歌などを教えた人と、教わった人' },
  tomo: { name: '仲間',         short: '友', color: '#23803a', pts: 2, deck: 4, about: '友だちや、いっしょに働いた人' },
  riv:  { name: 'ライバル',     short: '敵', color: '#3d4654', pts: 4, deck: 3, about: '競った相手や、戦った相手' },
};
export const KEYS = Object.keys(KINDS);
export const WIN_KINDS = 5, WIN_BONUS = 5, QUICK_BONUS = 1, JOIN_BONUS = 1, SET_BONUS = { 3: 3, 4: 8 }, SET_MAX = 4, PAIRS = 24, HAND = 6;
/* 1回に使う48人の間にある関係の数の目安。多いほど、3人・4人のセットができやすい（選べるのは、およそ36〜82） */
export const DECK_LINKS = 70;
export const STARS = [101, 102];   // 藤原道長と藤原定子は、かならず出る

/* 分かりにくい関係は、名前（soukanzu-people.js の LINKS の4つ目）で外す */
const SKIP = new Set(['つき合いがあった', '百首の歌の先ぱい', 'どちらも三つの才能', '天皇のために祈る', '歌合にまねく', '歌人を助ける', '歌の本を天皇にさし出す',
  '歌の才能をみとめる', '天皇を育てる', '妻どうしが姉妹', 'しんせき', 'めいの夫', '娘が天皇の妻に', '先祖と子孫', '9代前の先祖', '4代前の先祖', 'お寺参りのおとも']);
/* 名前の順（「父と娘」なら父が先）に合わせて、左右を入れかえる組。「小さい番号-大きい番号」 */
const SWAP = new Set(['101-115', '54-102', '102-116', '103-119', '54-117', '50-118', '76-130', '102-117', '101-104', '83-94', '83-98', '93-94', '93-97', '85-129', '60-64', '98-99', '99-129']);
/* 種類や言い方を、かるたの札として分かりやすくしたもの。キー … もとの名前（または「小さい番号-大きい番号」） */
const book = (n) => [`天皇と、『${n}』を選んだ歌人`, 'nushi'];
const CHANGE = {
  '98-99': ['上皇と、『新古今集』を選んだ歌人', 'nushi'], '101-121': ['大臣と陰陽師', 'nushi'], '104-121': ['天皇と陰陽師', 'nushi'],
  '9-11': null, '1-108': ['国を変えた仲間', 'tomo'], '73-122': ['天皇と、その先生', 'shi'], '56-57': ['同じ后に仕えた仲間', 'tomo'], '97-98': ['いっしょに歌集を選んだライバル', 'riv'],
  '19-111': ['天皇と、恋人の歌人', 'fufu'],
  '『詞花集』をつくらせる': ['上皇と、『詞花集』を選んだ歌人', 'nushi'], '『新古今集』をつくらせる': ['上皇と、『新古今集』を選んだ歌人', 'nushi'],
  '『古今集』をつくらせる': book('古今集'), '『後撰集』をつくらせる': book('後撰集'), '『金葉集』をつくらせる': ['上皇と、『金葉集』を選んだ歌人', 'nushi'], '『千載集』をつくらせる': ['上皇と、『千載集』を選んだ歌人', 'nushi'],
  '歌合によぶ': ['天皇と、歌合によばれた歌人', 'nushi'], '紫式部を宮中へよぶ': ['大臣と、宮中へよばれた作家', 'nushi'], '歌の才能をみとめる': null, '歌の役所によぶ': ['上皇と、歌の役所で働いた人', 'nushi'],
  '大切な役に選ぶ': ['天皇と、大切な役に選ばれた学者', 'nushi'], 'けまりを教わる': ['けまりの先生と弟子', 'shi'],
  '大江山の歌で言い返す': ['大江山の歌で言い返した相手', 'riv'], '天皇の前の歌合': ['天皇の前の歌合で競った二人', 'riv'], '娘との恋を許さない': ['娘との恋を許さなかった相手', 'riv'], 'おこって島へ流す': ['天皇と、島へ流された人', 'riv'], '大宰府へ追いやる': ['天皇と、大宰府へ追いやられた人', 'riv'], '同じ天皇の后': ['同じ天皇の、二人の后', 'riv'],
  '同じ后に仕える': ['同じ后に仕えた仲間', 'tomo'], 'いっしょに『古今集』を選ぶ': ['いっしょに『古今集』を選んだ仲間', 'tomo'], 'いっしょに『後撰集』を選ぶ': ['いっしょに『後撰集』を選んだ仲間', 'tomo'], 'いっしょに『新古今集』を選ぶ': ['いっしょに『新古今集』を選んだ仲間', 'tomo'],
  'いっしょに働く': ['いっしょに働いた仲間', 'tomo'], 'いっしょに陸奥へ': ['いっしょに陸奥へ行った仲間', 'tomo'], 'にわとりの歌のやりとり': ['歌をやりとりした友', 'tomo'], '保元の乱で味方': ['保元の乱の味方どうし', 'tomo'], '仕える女性': ['道長の妻と、仕える女性', 'nushi'],
  '日記に残る恋': ['恋人どうし', 'fufu'], '病気のときに祈る': null,
};
/* soukanzu-people.js の LINKS にない関係を足す。式子内親王と定家：定家は1181年から内親王の家へ通い、家司のような仕事をした（ウィキペディア日本語版「式子内親王」） */
const MORE = [[89, 97, 'nushi', '内親王と、その家に通って仕えた歌人']];
/* 史実とは言えないが、有名な逸話。関係の種類や点には使わず、「逸話」と分かる形でひとこと添えるだけ */
const NOTE = { '89-97': '二人が恋仲だったという逸話が残されています。' };
const TO = { oya: 'oya', sib: 'shin', kin: 'shin', fufu: 'fufu', koi: 'fufu', nushi: 'nushi', shi: 'shi', tomo: 'tomo', riv: 'riv' };   // omoi（あこがれ）は出さない

export const PERSON = {};
for (const [n, name, yomi, , , bio, , , look] of PEOPLE) PERSON[n] = { n, name, yomi, bio, look, page: n <= 100 ? `${n}.html` : null };

export const LINK = new Map();
export const linkKey = (a, b) => a < b ? a * 1000 + b : b * 1000 + a;
for (const [a, b, type, label] of [...LINKS, ...MORE]) {
  const pair = CHANGE[`${Math.min(a, b)}-${Math.max(a, b)}`], ch = pair !== undefined ? pair : CHANGE[label];
  if (ch === null || (!ch && (SKIP.has(label) || !TO[type]))) continue;
  const kind = ch ? ch[1] : TO[type], key = linkKey(a, b), sw = SWAP.has(`${Math.min(a, b)}-${Math.max(a, b)}`);
  if (!LINK.has(key)) LINK.set(key, { key, a: sw ? b : a, b: sw ? a : b, kind, label: ch ? ch[0] : label, pts: KINDS[kind].pts, note: NOTE[`${Math.min(a, b)}-${Math.max(a, b)}`] || '' });
}
export const ALL = [...LINK.values()];
export const linkOf = (a, b) => LINK.get(linkKey(a, b));
const NEAR = {}; ALL.forEach((l) => { (NEAR[l.a] = NEAR[l.a] || []).push(l.b); (NEAR[l.b] = NEAR[l.b] || []).push(l.a); });
export const near = (n) => NEAR[n] || [];
