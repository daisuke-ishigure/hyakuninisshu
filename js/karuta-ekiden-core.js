/* 百人一首 かるた駅伝（karuta-ekiden.html）のルールとレースの計算。画面や音はここに書かない。
   レースの考え方：1区は LEG_LEN メートル。はじめの LEAD メートルはたすきの受けわたしと走り出し、そのあと1首ごとに SEG メートルの道を3本走る。
   考えている間はふつうの速さ（V0）、正解した瞬間に速くなり、その首の道が終わるまで続く。速く答えるほど、加速が大きく、加速して走れる道も長い。
   まちがい・時間切れは、息があがって少しの間おそくなる。アクシデント（ACC）と、3首目の答えで変わるたすきのわたし方（HANDS）もある。坂では、全部のチームが同じだけ速さが変わる（slope）。
   相手のチームも同じ計算で走り、「何秒で答えるか・合っているか」だけを乱数で決める。大きく離れたときだけ、答える速さを少し変えて差がつきすぎないようにする（CHASE）。
   順位は、ゴールまでの累積タイムで決まる。 */
/* 英語版（*_en.html）：L10(日本語, 英語) で、ページの言語のほうを使う */
export const EN = typeof document !== 'undefined' && document.documentElement.lang === 'en', L10 = (ja, en) => (EN ? en : ja);
export const ord = n => L10(`${n}位`, `${n}${['th', 'st', 'nd', 'rd'][n] || 'th'}`);   // 順位
export const SEG = 60, PER_LEG = 3, LEAD = 14, LEG_LEN = LEAD + SEG * PER_LEG, V0 = 4.6;
export const SCALE = 92;   // 画面に出すタイム：ゲームの1秒を92秒として見せる（1区がおよそ1時間）
export const PACE = { combo: .04, comboMax: 3, slip: 1.6, slipV: .55, after: .92 };
/* 答えの速さは5段階。to … 時間の何割までか、k … 加速、name … 知らせる言葉、label … 帯の短い言葉 */
export const ZONES = [
  { to: .24, k: .56, name: L10('スーパーダッシュ', 'Super Dash'), label: L10('スーパー', 'Super') }, { to: .42, k: .35, name: L10('ダッシュ', 'Dash'), label: L10('ダッシュ', 'Dash') }, { to: .6, k: .26, name: L10('スピードアップ', 'Speed Up'), label: L10('アップ', 'Fast') }, { to: .8, k: .18, name: L10('少しスピードアップ', 'A Little Faster'), label: L10('少し', 'A little') }, { to: 1, k: .1, name: L10('ぎりぎりセーフ', 'Just Made It'), label: L10('ぎりぎり', 'Just') },
];
export const zoneOf = (t, limit) => { const i = ZONES.findIndex(z => t / limit <= z.to); return i < 0 ? ZONES.length - 1 : i; };
/* アクシデント：歌に入るときに、たまに起きる（どのチームも同じ割合。前に起きてから rest 首の間は起きず、must 首続けて起きなければ必ず起きる）。走りが think 倍の速さになり、その歌に正解すれば立て直す。まちがえると、よろける時間が slip 秒にのびる。
   たすきを落とすのだけは別で、中継所でわたす直前（線の before メートル手前）か、受けとった直後（わたった所から after メートル先）にしか起きない。起きやすさ（drop）も、拾う早さも、区間の3首目の答え（HANDS）で決まる */
export const ACC = { rate: .2, rest: 4, must: 9, think: .84, slip: 2.5, drop: { good: .15, slow: .3, trip: .4 }, gap: 3, before: 6, after: 2.8, types: {
  side: { name: L10('横腹がいたい', 'Side stitch'), foe: L10('は横腹がいたい', ' has a side stitch'), fixed: L10('横腹のいたみが取れた', 'The side stitch is gone') }, cramp: { name: L10('足がつった', 'Leg cramp'), foe: L10('は足がつった', ' has a leg cramp'), fixed: L10('足が元にもどった', 'The leg is fine again') }, shoe: { name: L10('靴がぬげた', 'Lost a shoe'), foe: L10('の靴がぬげた', ' lost a shoe'), fixed: L10('いそいで靴をはき直す', 'Hurrying to put the shoe back on') }, tasuki: { name: L10('たすきを落とした', 'Dropped the sash'), foe: L10('がたすきを落とした', ' dropped the sash'), fixed: L10('いそいでたすきをかけ直す', 'Hurrying to put the sash back on') } } };
export const stops = acc => acc === 'shoe' || acc === 'tasuki';   // 立ち止まって直すアクシデント（進みぐあいは fix と SHOE）
/* 靴がぬげたとき・たすきを落としたとき（たすきは、拾って、かけ直す）：止まる → 取りにもどる → しゃがんではく → 走り出す。fix（0〜1）が進みぐあいで、sec 秒かかる。正解すると ok 倍、まちがえると ng 倍の速さで進む（たすきは、3首目の答えが good なら ok 倍、trip なら ng 倍） */
export const SHOE = { sec: 2.5, ok: 1.7, ng: .65, back: .14, stoop: .4, on: .7, up: .84, speed: -2 };
/* たすきのわたし方：区間の3首目の答えで決まる。v … わたす間の速さ、pass … 中継所の線から何メートルでわたるか */
export const HANDS = { good: { v: 1.1, pass: 1.4, name: L10('スムーズ', 'Smooth'), mark: '◎' }, slow: { v: .9, pass: 4, name: L10('もたついた', 'Fumbled'), mark: '△' }, trip: { v: .74, pass: 3.2, name: L10('転びそうになった', 'Almost fell'), mark: '×' } };
export const passOf = t => (HANDS[t.hand] || HANDS.good).pass;
export const DASH = { sec: 5, k: 1.07 }, CHASE = { time: .022, ok: .012, max: .22, okMax: .1 };

/* 区間。pool … テーマに合う歌（歌の内容から選んだもの。どの歌も、どこかの区間に入っている）、km … 本物の道のり、from・to … 中継所、slope … 速さにかける数（区間の中の位置 0〜1 で変わる） */
const up = (a, b, k) => u => (u > a && u < b ? k : 1);
export const LEGS = [
  { theme: L10('春・桜・花', 'Spring & Blossoms'), course: L10('平らな市街地', 'Flat city streets'), from: L10('東京', 'Tokyo'), to: L10('鶴見', 'Tsurumi'), km: 21.3, pool: [9, 15, 33, 35, 61, 66, 67, 73, 96] },
  { theme: L10('夏・ほととぎす・夜明け', 'Summer & Dawn'), course: L10('長い上り坂', 'A long climb'), from: L10('鶴見', 'Tsurumi'), to: L10('戸塚', 'Totsuka'), km: 23.1, slope: up(.28, .82, .93), pool: [2, 36, 81, 98, 30, 52, 62] },
  { theme: L10('秋・紅葉', 'Autumn Leaves'), course: L10('海ぞいの道と大きな橋', 'Seaside road and a big bridge'), from: L10('戸塚', 'Totsuka'), to: L10('平塚', 'Hiratsuka'), km: 21.4, pool: [1, 5, 17, 22, 23, 24, 26, 29, 32, 37, 47, 69, 70, 71, 87, 94] },
  { theme: L10('月・夜', 'Moon & Night'), course: L10('家がならぶ平らな道', 'A flat road past houses'), from: L10('平塚', 'Hiratsuka'), to: L10('小田原', 'Odawara'), km: 20.9, pool: [3, 7, 21, 23, 30, 36, 53, 57, 59, 68, 79, 81, 85, 86, 91] },
  { theme: L10('冬・雪', 'Winter & Snow'), course: L10('急な山登り', 'A steep mountain climb'), from: L10('小田原', 'Odawara'), to: L10('芦ノ湖', 'Lake Ashi'), km: 20.8, slope: up(.08, .94, .88), pool: [4, 6, 15, 28, 31, 64, 78] },
  { theme: L10('恋・恋心', 'Love'), course: L10('急な山下り', 'A steep way down'), from: L10('芦ノ湖', 'Lake Ashi'), to: L10('小田原', 'Odawara'), km: 20.8, slope: up(.08, .94, 1.05), pool: [13, 14, 18, 19, 20, 25, 27, 38, 39, 40, 41, 43, 44, 45, 46, 48, 49, 50, 51, 54, 56, 58, 63, 74, 77, 80, 88, 89, 97] },
  { theme: L10('旅・道', 'Travel'), course: L10('みかん畑の平らな道', 'A flat road past orange groves'), from: L10('小田原', 'Odawara'), to: L10('平塚', 'Hiratsuka'), km: 21.3, pool: [7, 10, 11, 16, 24, 46, 60, 62, 76, 78, 93] },
  { theme: L10('山・川・自然', 'Mountains & Rivers'), course: L10('後半に上り坂', 'A climb in the second half'), from: L10('平塚', 'Hiratsuka'), to: L10('戸塚', 'Totsuka'), km: 21.4, slope: up(.5, .92, .94), pool: [4, 5, 8, 12, 13, 17, 22, 26, 27, 32, 55, 58, 64, 69, 71, 72, 73, 76, 77, 94, 95, 98] },
  { theme: L10('別れ・涙', 'Parting & Tears'), course: L10('長く平らな道', 'Long and flat'), from: L10('戸塚', 'Totsuka'), to: L10('鶴見', 'Tsurumi'), km: 23.1, pool: [16, 21, 30, 42, 53, 57, 63, 65, 72, 80, 82, 86, 90, 92] },
  { theme: L10('人生・無常', 'Life'), course: L10('市街地の最終区間', 'The last leg through the city'), from: L10('鶴見', 'Tsurumi'), to: L10('東京', 'Tokyo'), km: 23.0, pool: [8, 9, 34, 50, 54, 55, 56, 66, 68, 75, 83, 84, 93, 95, 96, 99, 100] },
].map((l, i) => ({ id: i + 1, ...l }));
export const COURSES = { full: { name: L10('全10区間', 'All 10 legs'), first: 0, legs: 10 }, out: { name: L10('往路（1〜5区）', 'Outward (legs 1–5)'), first: 0, legs: 5 }, back: { name: L10('復路（6〜10区）', 'Return (legs 6–10)'), first: 5, legs: 5 } };

export const LEVELS = {   // limit … 1首の時間（秒）、ok … 相手の正解率、time … 相手が答える速さ（秒。最短・最長）
  easy: { limit: 12, ok: .68, time: [4.8, 9.5] },
  normal: { limit: 10, ok: .82, time: [3.4, 7] },
  hard: { limit: 6, ok: .97, time: [1.4, 3.2] },
};
// チーム：0 があなた。power … 相手の強さのちがい（答える速さにかける）、best … 得意な区間（少し速くなる）
export const TEAMS = [
  { id: 'sakura', name: L10('パンダ', 'Panda'), color: '#e2417a', power: 1, best: [] },
  { id: 'momiji', name: L10('ライオン', 'Lion'), color: '#e8691c', power: .95, best: [1, 3, 7] },
  { id: 'nami', name: L10('ひつじ', 'Sheep'), color: '#1f6fd6', power: .99, best: [3, 8, 10] },
  { id: 'matsu', name: L10('しか', 'Deer'), color: '#1f9150', power: 1.03, best: [2, 5, 6] },
  { id: 'tsuki', name: L10('うさぎ', 'Rabbit'), color: '#7647c4', power: 1.07, best: [4, 9, 10] },
];

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const shuffle = (a, rnd = Math.random) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const boostOf = (zone, streak) => 1 + ZONES[zone].k + PACE.combo * Math.min(PACE.comboMax, Math.max(0, streak - 1));

/* 出題する30首を決める。order … 入れたい順の歌番号（苦手札が先など）。10区間に3首ずつ、同じ歌は1回だけ。
   先に入れた歌は外さず、入る区間がないときは、ほかの歌を別の区間へ動かして席を空ける（2部グラフの対応づけ） */
export function makeSet(order) {
  const seat = LEGS.map(() => []), legsOf = n => LEGS.map((l, i) => i).filter(i => LEGS[i].pool.includes(n)).sort((a, b) => seat[a].length - seat[b].length || LEGS[a].pool.length - LEGS[b].pool.length);
  function put(n, seen) { for (const i of legsOf(n)) { if (seen.has(i)) continue; seen.add(i); if (seat[i].length < PER_LEG) { seat[i].push(n); return true; } for (const m of [...seat[i]]) if (put(m, seen)) { seat[i][seat[i].indexOf(m)] = n; return true; } } return false; }
  for (const n of new Set(order)) if (seat.some(s => s.length < PER_LEG)) put(n, new Set()); return seat;
}
export const validSet = a => Array.isArray(a) && a.length === LEGS.length && a.every((s, i) => Array.isArray(s) && s.length === PER_LEG && s.every(n => LEGS[i].pool.includes(n))) && new Set(a.flat()).size === LEGS.length * PER_LEG;

/* レースは、1コマ（DT 秒）ずつの決まった計算で進む。同じ答えを同じコマで入れれば、どの画面でも同じ結果になる（オンライン対戦のため）。
   seed … オンライン対戦の乱数の種（チームごとに別の乱数を作る。ひとりのときは null）、remote … 1番のチームを、相手の答え（feed）で動かす */
export const DT = 1 / 60;
function makeRng(a) { return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const mix = (seed, id) => [...id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, (seed ^ 2166136261) >>> 0);
export const seeded = (seed, id) => makeRng(mix(seed, id));
// 2人の画面で同じチームになるように、あとから入った人は 1番（momiji）のチームになる（自分は、いつも 0 番）
export const nameTeams = me => { [TEAMS[0].name, TEAMS[1].name] = me === 'lion' ? [L10('ライオン', 'Lion'), L10('パンダ', 'Panda')] : [L10('パンダ', 'Panda'), L10('ライオン', 'Lion')]; };   // チーム名は動物の名前。自分が選ばなかったほうが 1番
const FIRST = TEAMS[0].id; export function asGuest(on) { if ((TEAMS[0].id !== FIRST) !== on) [TEAMS[0], TEAMS[1]] = [TEAMS[1], TEAMS[0]]; }
export function newRace(level, course = 'full', { seed = null, remote = false } = {}) {
  const { first, legs } = COURSES[course]; return { level, L: LEVELS[level], first, legs, half: legs === 10 ? 5 : 0, back: false, t: 0, n: 0, live: false, chase: seed == null, goal: legs * LEG_LEN, teams: TEAMS.map((T, i) => ({ i, T, rnd: seed == null ? Math.random : seeded(seed, T.id), remote: remote && i === 1, ans: {}, snap: null, lag: 0, n: 0, begun: 0, s: 0, v: 0, q: 0, state: 'lead', tq: 0, k: 1, slip: 0, streak: 0, plan: null, zone: null, acc: null, accQ: -9, fix: 1, hand: null, drop: null, times: [], end: null })) };
}
export const legIdx = s => Math.floor(s / LEG_LEN + 1e-9);   // このレースの何番目の区間か（0から）
const endOf = q => Math.floor(q / PER_LEG) * LEG_LEN + LEAD + (q % PER_LEG + 1) * SEG;
function makePlan(race, t) {
  const [a, b] = race.L.time, r = (t.rnd() + t.rnd()) / 2, leg = race.first + Math.floor(t.q / PER_LEG) + 1, behind = race.chase ? clamp((race.teams[0].s - t.s) / V0, -20, 20) : 0, good = t.T.best.includes(leg) ? .92 : 1;
  t.plan = { at: clamp((a + (b - a) * r) * t.T.power * good * (1 - clamp(behind * CHASE.time, -CHASE.max, CHASE.max)), 1.2, race.L.limit - .3), ok: t.rnd() < race.L.ok + clamp(behind * CHASE.ok, -CHASE.okMax, CHASE.okMax * .5) };
}
const KEEP = ['n', 'begun', 's', 'v', 'q', 'state', 'tq', 'k', 'slip', 'streak', 'zone', 'acc', 'accQ', 'fix', 'hand', 'drop'];
function begin(race, t) {   // 次の歌に入る
  t.state = 'think'; t.begun = t.n; t.tq = 0; t.k = 1; t.plan = null; t.zone = null; t.acc = null;
  if (t.q && t.q - t.accQ >= ACC.rest && (t.rnd() < ACC.rate || t.q - Math.max(0, t.accQ) >= ACC.must)) { t.accQ = t.q; const slope = slopeAt(race, t.s), r = t.rnd(); t.acc = slope < 1 && r < .6 ? 'cramp' : slope > 1 && r < .6 ? 'shoe' : ['side', 'cramp', 'shoe'][Math.floor(t.rnd() * 3)]; t.fix = stops(t.acc) ? 0 : 1; }   // 上り坂では足がつりやすく、下り坂では靴がぬげやすい
  if (t.remote) t.snap = Object.fromEntries(KEEP.map(k => [k, t[k]])); else if (t.i) makePlan(race, t);
}
/* 答える。ok が false なら、まちがいか時間切れ */
export function answer(race, i, ok) {
  const t = race.teams[i]; if (t.state !== 'think') return 0;
  t.zone = ok ? zoneOf(t.tq, race.L.limit) : null; if (t.q % PER_LEG === PER_LEG - 1) {
    t.hand = !ok ? 'trip' : t.zone <= 2 ? 'good' : 'slow'; const leg = (t.q + 1) / PER_LEG, r = t.rnd(), w = t.rnd();   // 次の走者がいる中継所だけ（ゴールでは落とさない）
    t.drop = leg !== race.legs && leg !== race.half && t.q - t.accQ >= ACC.gap && r < ACC.drop[t.hand] ? (w < .5 ? 'before' : 'after') : null;
  }
  if (ok) { t.streak++; t.k = boostOf(t.zone, t.streak); t.state = 'boost'; if (t.fix >= 1) t.acc = null; } else { t.streak = 0; t.k = PACE.after; t.slip = t.acc ? ACC.slip : PACE.slip; t.state = 'miss'; }
  return t.k;
}
/* たすきを落とす所まで来たか。手前で落とすはずが、答えるのが遅くて通りすぎていたら、受けとった直後に落とす */
function dropSash(t, ev) {
  const line = (Math.floor((t.q - 1) / PER_LEG) + 1) * LEG_LEN, lead = t.state === 'lead', d = t.s - (lead ? line : endOf(t.q)); if (t.drop === 'before' && (lead || d > -2.5)) t.drop = 'after';
  if (t.drop === 'before' ? d < -ACC.before : !lead || d < passOf(t) + ACC.after) return; ev.push({ drop: t.i, at: t.drop }); t.acc = 'tasuki'; t.accQ = lead ? t.q - 1 : t.q; t.fix = 0; t.drop = null;
}
export const slopeAt = (race, s) => { const k = clamp(legIdx(s), 0, race.legs - 1), l = LEGS[race.first + k]; return l.slope ? l.slope((s - k * LEG_LEN) / LEG_LEN) : 1; };
function stepTeam(race, t, ev) {
  const got = t.remote && t.state === 'think' ? t.ans[t.q] : null; if (got && t.n - t.begun >= got.tk) { t.tq = got.tk * DT; answer(race, t.i, got.ok); }
  t.n++; const now = t.n * DT;
  if (t.state === 'hold') { if (now < t.times[race.half - 1]) return; t.state = 'lead'; ev.push({ go: t.i }); }   // 復路のスタートを待っている
  if (t.state === 'think') { t.tq = (t.n - t.begun) * DT; if (t.plan && t.tq >= t.plan.at) { answer(race, t.i, t.plan.ok); ev.push({ cpu: t.i, ok: t.state === 'boost' }); } }
  if (t.drop && t.fix >= 1 && t.state !== 'think') dropSash(t, ev);
  const fixing = t.fix < 1; if (fixing) { const sash = t.acc === 'tasuki'; t.fix += DT / SHOE.sec * ((sash ? t.hand === 'good' : t.state === 'boost') ? SHOE.ok : (sash ? t.hand === 'trip' : t.state === 'miss') ? SHOE.ng : 1); if (t.fix >= 1) { t.fix = 1; t.acc = null; } }
  const slip = !fixing && t.slip > 0; if (slip) { t.slip -= DT; if (t.slip <= 0) t.acc = null; } const hurt = t.state === 'think' && t.acc ? ACC.think : 1, hand = t.state === 'lead' && t.q ? (HANDS[t.hand] || HANDS.good).v : 1;
  const dash = t.i && !t.remote && now < DASH.sec ? DASH.k + t.i * .012 : 1;   // 相手は、はじめに少し飛び出す（追いぬく相手が前にいるように）
  const want = V0 * slopeAt(race, t.s) * (t.state === 'boost' || t.state === 'miss' ? (slip ? PACE.slipV : t.k) : dash * hurt * hand); const go = !fixing ? want : t.fix > SHOE.back && t.fix < SHOE.stoop ? SHOE.speed : 0; t.v += (go - t.v) * (1 - Math.exp(-DT * (fixing ? 12 : 6)));
  const before = t.s; t.s += t.v * DT; if (t.end != null) return; if (t.state === 'rest') { t.s = Math.min(t.s, race.half * LEG_LEN + 30); return; }
  if (t.state === 'lead') { if (t.s >= Math.floor(t.q / PER_LEG) * LEG_LEN + LEAD) { begin(race, t); ev.push({ ask: t.i, q: t.q, acc: t.acc }); } return; }
  const line = endOf(t.q); if (t.s < line) return; if (t.remote && t.state === 'think') { t.s = line - .01; return; }   // 答えがまだ届いていない
  t.q++; if (t.q % PER_LEG) { begin(race, t); ev.push({ ask: t.i, q: t.q, acc: t.acc }); return; }
  const leg = t.q / PER_LEG, at = now - DT * (t.s - line) / Math.max(1e-6, t.s - before); t.times[leg - 1] = at; t.state = 'lead'; t.k = 1; if (leg === race.legs) { t.end = at; t.state = 'out'; } else if (leg === race.half) t.state = 'rest'; ev.push({ leg, team: t.i, at });
}
/* 1コマ進める。起きたこと：{ leg（終わった区間の順番 1〜）, team, at }、{ ask: 番号, q, acc }（次の歌に入った。acc はアクシデント）、{ cpu, ok }、{ drop: 番号, at }（たすきを落とした。at は before か after） */
export function step(race) {
  const ev = []; if (!race.live) return ev;
  race.n++; race.t = race.n * DT; race.teams.forEach(t => { stepTeam(race, t, ev); t.lag *= .93; }); return ev;
}
/* 相手の答えが届いた：q … 何首目、tk … 歌に入ってから何コマ目に答えたか。おくれて届いたときは、歌に入った所までもどって計算し直す（見た目のずれ lag は、少しずつ消す） */
export function feed(race, q, tk, ok) {
  const t = race.teams[1], ev = []; if (!t.remote || t.ans[q]) return ev; t.ans[q] = { tk, ok };
  if (t.state === 'think' && t.q === q && t.n - t.begun > tk) { const old = t.s, to = t.n; Object.assign(t, t.snap); while (t.n < to) stepTeam(race, t, ev); t.lag = clamp(t.lag + old - t.s, -12, 12); } return ev;
}
// 相手がいなくなった：コンピューターが代わりに走る
export function dropRemote(race) { const t = race.teams[1]; if (!t.remote) return; t.remote = false; if (t.state === 'think') { makePlan(race, t); t.plan.at = Math.max(t.plan.at, t.tq + .5); } }
/* 全10区間のレースは、往路のゴールでいったん止まる（state: rest）。5チームともゴールしたら restart で復路のスタートにつき（hold）、
   往路1位のチームから、往路のゴールタイムの差だけ間をあけて走り出す。時計は往路1位のタイムから続けるので、そのままの時計が総合タイムになる */
export const rested = race => race.teams.every(t => t.state === 'rest');
export function restart(race) {
  const h = race.half, n = Math.ceil(Math.min(...race.teams.map(t => t.times[h - 1])) / DT - 1e-9); race.back = true; race.n = n; race.t = n * DT;
  race.teams.forEach(t => Object.assign(t, { n, begun: n, s: h * LEG_LEN, v: 0, k: 1, lag: 0, slip: 0, acc: null, fix: 1, hand: null, drop: null, zone: null, state: 'hold' }));
}
export const holdLeft = (race, i) => { const t = race.teams[i]; return t.state === 'hold' ? Math.max(0, t.times[race.half - 1] - t.n * DT) : 0; };   // スタートまで、あと何秒（ゲームの秒）
const still = t => t.state === 'rest' || t.state === 'hold';
// 順位の並び：ゴールしたチームはタイム順、あとは前にいる順
export const order = race => [...race.teams].sort((a, b) => (a.end != null && b.end != null ? a.end - b.end : a.end != null ? -1 : b.end != null ? 1 : still(a) && still(b) ? a.times[race.half - 1] - b.times[race.half - 1] : b.s - a.s)).map(t => t.i);
// k 番目の区間（0から）の順位：total … そこまでの合計の順位、leg … その区間だけの順位
export function legRank(race, i, k) { const at = t => t.times[k] ?? 1e9, own = t => at(t) - (k ? t.times[k - 1] ?? 0 : 0), me = race.teams[i]; return { total: 1 + race.teams.filter(t => at(t) < at(me)).length, leg: 1 + race.teams.filter(t => own(t) < own(me)).length, time: own(me) }; }
// 2チームの差（ゲームの秒）
export const gap = (race, a, b) => { const [p, q] = [race.teams[a], race.teams[b]], h = race.half - 1; if ((still(p) || still(q)) && p.times[h] != null && q.times[h] != null) return Math.abs(p.times[h] - q.times[h]); return Math.abs(race.teams[a].s - race.teams[b].s) / V0; };
export const clock = sec => { const s = Math.max(0, Math.round(sec * SCALE)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = String(s % 60).padStart(2, '0'); return h ? L10(`${h}時間${String(m).padStart(2, '0')}分${ss}秒`, `${h}h ${String(m).padStart(2, '0')}m ${ss}s`) : m ? L10(`${m}分${ss}秒`, `${m}m ${ss}s`) : L10(`${s}秒`, `${s}s`); };
