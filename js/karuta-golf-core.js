/* 百人一首 かるたゴルフ（karuta-golf.html）のルール・コース・ボールの物理。画面・音・3D は js/karuta-golf.js、歌は js/hyakunin.json。
   ここは DOM を使わないので、node でもそのまま読み込んでテストできる。

   ルール
   - 3ホール（パー3・パー4・パー5）のストロークプレー。あなた（パンダかライオン）と相手（もう一方。CPU）の合計打数で勝ち負けを決める。
   - 1打ごとに「クラブを選ぶ → 左右の向きを決める → 問題（3択。かるたラグビーと同じ出し方）→ ショット」。
     正解が速いほど打球の誤差が小さい（accuracyOf）。まちがい・時間切れはミスショット（missShot：スライス・フック・トップ・ダフリ）。
   - 打球（shoot）は、クラブの飛距離と正確さ・ねらった向き・答えの速さ・風・芝目（順目・逆目・ラフ・バンカー）・高低差で決まり、
     落ちたあとは地面の傾きと芝で転がる（roll）。池は1打罰で池の手前から、OB は1打罰で打った所から打ち直し。
   - グリーンの上では、カップの近く（okDist 以内）に止まったら「OK」：1打たして、そのホールを終わる。
   - 大たたきの上限：maxOver（パー＋4）打を打ってもカップに入らなければ、そのホールはパー＋4で終わり。
   座標：長さの単位はメートル。ティーが原点、x が左右（右が＋）、y が前（グリーンの向き）。3D では X＝x、Z＝−y、高さ Y＝heightAt(x, y)。
   数値はこのファイルの CONFIG・CLUBS・HOLES を変えれば調整できる。 */

export const CONFIG = {
  choices: 3,                  // 選択肢の数（正解1＋ほかの歌2）。かるたラグビーと同じ
  setSize: 20,                 // 出題する歌の数（かるたラグビーと同じ）
  againAfter: 3,               // まちがえた歌は、この問題数のあとにもう一度出る
  fastWithin: 1 / 3,           // 制限時間のこの割合までに正解すると「ナイスショット」の速さ
  okDist: 0.6,                 // グリーンの上で、カップからこの距離（m）以内に止まったら OK（1打たして終わり）
  cupR: 0.085,                  // カップの大きさ（ボールが入る半径。本物より少し大きめ）
  cupSpeed: 1.45,               // この速さ（m/s）より遅く、カップの上を通ったら入る
  maxOver: 4,                  // パー＋この数を打っても入らなければ、そのホールは終わり
  difficulty: {
    // limit：答える時間（秒）。cpu：相手の正しさ・答えの速さ（秒）・風や傾きを読む強さ（read 0〜1）
    easy:   { label: 'やさしい', limit: 8, wind: [0.5, 3.5], cpu: { acc: 0.72, min: 3.0, max: 6.4, read: 0.35 } },
    normal: { label: 'ふつう', limit: 6, wind: [1.0, 5.0], cpu: { acc: 0.86, min: 1.8, max: 3.8, read: 0.6 } },
    hard:   { label: 'むずかしい', limit: 4, wind: [1.5, 6.5], cpu: { acc: 0.95, min: 1.0, max: 2.2, read: 0.85 } },
  },
};

/* クラブ。max：いちばん飛ぶ距離（キャリー）、spread：左右の誤差（度）、dist：距離の誤差（割合）、
   roll：落ちてから転がる速さ（m/s）、apex：打球の高さ（m）、time：滞空時間（秒。風の影響）、wind：風の受けやすさ */
export const CLUBS = {
  driver: { max: 205, min: 120, spread: 4.6, dist: 0.06, roll: 9.5, apex: 26, time: 5.6, wind: 1.0, noLie: ['bunker', 'green'] },
  iron:   { max: 150, min: 60, spread: 3.4, dist: 0.055, roll: 5.2, apex: 24, time: 5.0, wind: 0.9, noLie: ['green'] },
  wedge:  { max: 90, min: 8, spread: 2.5, dist: 0.05, roll: 2.4, apex: 21, time: 4.3, wind: 1.1, noLie: ['green'] },
  putter: { max: 40, min: 0, spread: 1.9, dist: 0.09, roll: 0, apex: 0, time: 0, wind: 0, noLie: ['bunker', 'rough'] },
};
export const CLUB_KEYS = ['driver', 'iron', 'wedge', 'putter'];

/* 芝目（打つ所の芝）。carry：飛距離の倍率、roll：転がりの倍率、spread：誤差の倍率 */
export const LIES = {
  tee:     { carry: 1.0, roll: 1.0, spread: 0.9 },
  with:    { carry: 1.03, roll: 1.25, spread: 1.0 },   // 順目：よく飛び、よく転がる
  against: { carry: 0.95, roll: 0.75, spread: 1.05 },  // 逆目：少し飛ばず、転がりも少ない
  rough:   { carry: 0.85, roll: 0.6, spread: 1.35 },   // ラフ：飛ばず、曲がりやすい
  bunker:  { carry: 0.72, roll: 0.5, spread: 1.5 },    // バンカー：ウェッジ以外はもっと飛ばない（bunkerClub）
  greenW:  { carry: 1, roll: 1.15, spread: 1.0 },      // グリーンの順目：よく転がる（パット）
  greenA:  { carry: 1, roll: 0.87, spread: 1.0 },      // グリーンの逆目：転がりにくい
};
const SPIN = { driver: .5, iron: .36, wedge: .26, putter: 1 };   // グリーンに落ちたときの転がりの倍率（逆回転）
const bunkerClub = { driver: 0.5, iron: 0.75, wedge: 0.95, putter: 0.3 };

/* 地面の転がりにくさ（m/s² の減速）。順目・逆目は芝目で変わる */
export const FRICTION = { green: 0.62, fringe: 1.3, fairway: 1.7, tee: 1.7, rough: 5.2, bunker: 14, water: 30, ob: 6 };

/* コース。fw：フェアウェイの中心線 [y, x, 幅]、green：中心と大きさ（だ円）、cup：カップ、
   bunkers・ponds：だ円 [x, y, rx, ry, 回転]、hills：高さの山・谷 [x, y, 半径, 高さ]、slope：全体の傾き（y 1m あたり）、
   gslope：グリーンの傾き [x 方向, y 方向]（1m あたり。プラスはその向きに上る）、ob：フェアウェイの中心から OB までの幅 */
export const HOLES = [
  {
    par: 3, name: 'ひさかたの池', tee: [0, 0],
    fw: [[60, 0, 18], [90, 0, 24], [118, 1, 26]],
    green: { x: 2, y: 136, rx: 14, ry: 12 }, cup: [4, 138],
    bunkers: [[17, 131, 6, 4.5, 0.5], [-6, 151, 8, 3.2, -0.2], [-14, 128, 4.5, 3.5, 0]],
    ponds: [[-4, 104, 19, 9, 0.15]],
    hills: [[0, -2, 22, 3.5], [2, 136, 20, 1.6], [-30, 80, 30, 4], [35, 120, 28, 5]],
    slope: 0, gslope: [-0.022, 0.012], ob: 46, back: 32,
  },
  {
    par: 4, name: 'たつたの川', tee: [0, 0],
    fw: [[20, 0, 22], [150, 2, 30], [215, 10, 30], [270, 22, 28], [300, 27, 26]],
    green: { x: 30, y: 326, rx: 15, ry: 13 }, cup: [27, 330],
    bunkers: [[-14, 205, 8, 5, 0.3], [30, 222, 7, 5, -0.4], [14, 317, 5, 6.5, 0.2], [45, 333, 5, 4.5, 0], [24, 345, 7, 3, 0]],
    ponds: [[30, 160, 11, 20, -0.1]],
    hills: [[0, -2, 22, 3], [-40, 140, 40, 6], [60, 250, 40, 7], [30, 326, 22, 2.5], [10, 110, 25, -1.5]],
    slope: 0.004, gslope: [0.018, 0.02], ob: 48, back: 30,
  },
  {
    par: 5, name: 'あまのはら', tee: [0, 0],
    fw: [[20, 0, 24], [150, -6, 32], [215, -14, 30], [300, -4, 30], [380, 8, 28], [430, 9, 26]],
    green: { x: 10, y: 466, rx: 15, ry: 13 }, cup: [7, 469],
    bunkers: [[16, 205, 8, 5, -0.3], [-34, 240, 7, 5, 0.2], [24, 382, 7, 4, 0.4], [-6, 455, 5, 6, 0.2], [26, 474, 5, 6, 0]],
    ponds: [[-22, 322, 24, 11, 0.25], [28, 446, 10, 9, 0]],
    hills: [[0, -2, 22, 4], [40, 120, 40, 8], [-50, 200, 40, 7], [10, 466, 22, 1.8], [-10, 320, 40, -2.5], [45, 400, 35, 6]],
    slope: -0.006, gslope: [-0.015, -0.024], ob: 50, back: 32,
  },
];

export const shuffle = (a, rng = Math.random) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, p) => a + (b - a) * p;
const smooth = p => { const x = clamp(p, 0, 1); return x * x * (3 - 2 * x); };
// 正規分布の乱数（平均0・標準偏差1）
export function gauss(rng = Math.random) { let u = 0, v = 0; while (u === 0) u = rng(); while (v === 0) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

/* ── コースの形 ── */
// フェアウェイの中心（x）と幅を、y の位置で（中心線の点のあいだはなめらかにつなぐ）
export function fairwayAt(hole, y) {
  const f = hole.fw;
  if (y <= f[0][0]) return { x: f[0][1], w: f[0][2], on: y >= f[0][0] - 2 };
  if (y >= f[f.length - 1][0]) { const l = f[f.length - 1]; return { x: l[1], w: l[2], on: false }; }
  for (let i = 0; i < f.length - 1; i++) {
    const a = f[i], b = f[i + 1];
    if (y <= b[0]) { const p = smooth((y - a[0]) / (b[0] - a[0])); return { x: lerp(a[1], b[1], p), w: lerp(a[2], b[2], p), on: true }; }
  }
  return { x: 0, w: 0, on: false };
}
// コースの中心線（OB の基準。フェアウェイのないところも、ティー→グリーンへなめらかに）
export function centerAt(hole, y) {
  const f = hole.fw, g = hole.green;
  if (y <= 0) return hole.tee[0];
  if (y < f[0][0]) return lerp(hole.tee[0], f[0][1], smooth(y / f[0][0]));
  const l = f[f.length - 1];
  if (y > l[0]) return lerp(l[1], g.x, smooth((y - l[0]) / Math.max(1, g.y - l[0])));
  return fairwayAt(hole, y).x;
}
// だ円の中か（1 未満なら中。値が小さいほど真ん中）
function ell(x, y, e) {
  const [cx, cy, rx, ry, r = 0] = e, c = Math.cos(r), s = Math.sin(r), dx = x - cx, dy = y - cy;
  const u = (dx * c + dy * s) / rx, v = (-dx * s + dy * c) / ry;
  return u * u + v * v;
}
const greenE = h => [h.green.x, h.green.y, h.green.rx, h.green.ry, 0];
// その場所の地面：'tee' | 'green' | 'fringe' | 'fairway' | 'rough' | 'bunker' | 'water' | 'ob'
// （コースの絵を描くときは、同じ y の行で rowInfo を1回だけ計算して surfaceWith を使う。結果は surfaceAt と同じ）
export const rowInfo = (hole, y) => ({ c: centerAt(hole, y), f: fairwayAt(hole, y), out: y < -14 || y > hole.green.y + hole.back });
export function surfaceWith(hole, x, y, r) {
  if (r.out || Math.abs(x - r.c) > hole.ob) return 'ob';
  for (const p of hole.ponds) if (ell(x, y, p) < 1) return 'water';
  for (const b of hole.bunkers) if (ell(x, y, b) < 1) return 'bunker';
  const g = ell(x, y, greenE(hole));
  if (g < 1) return 'green';
  if (Math.abs(x - hole.tee[0]) < 5 && y > -6 && y < 6) return 'tee';
  if (g < 1.28) return 'fringe';
  if (r.f.on && Math.abs(x - r.f.x) < r.f.w / 2) return 'fairway';
  return 'rough';
}
export const surfaceAt = (hole, x, y) => surfaceWith(hole, x, y, rowInfo(hole, y));
export function isOB(hole, x, y) {
  if (y < -14 || y > hole.green.y + hole.back) return true;
  return Math.abs(x - centerAt(hole, y)) > hole.ob;
}
export const ellV = ell;   // だ円の中か（1 未満なら中）
export const greenEll = greenE;
// 地面の高さ（m）。山・谷（ガウス）＋全体の傾き＋グリーンの傾き（グリーンのまわりでなめらかに）−池・バンカーのくぼみ
function baseHeight(hole, x, y) {
  let h = y * hole.slope;
  for (const [hx, hy, r, a] of hole.hills) { const d2 = ((x - hx) ** 2 + (y - hy) ** 2) / (r * r); if (d2 < 9) h += a * Math.exp(-d2); }
  return h;
}
export function heightAt(hole, x, y) {
  let h = baseHeight(hole, x, y);
  // グリーン：まわりの地面とはなめらかにつなぎ、グリーンの上は gslope の傾きの平らな面
  const g = hole.green, ge = ell(x, y, greenE(hole));
  if (ge < 1.9) {
    const plane = (g.h0 ??= baseHeight(hole, g.x, g.y)) + (x - g.x) * hole.gslope[0] + (y - g.y) * hole.gslope[1];
    h = lerp(plane, h, smooth((ge - 1.05) / .85));
  }
  for (const p of hole.ponds) { const e = ell(x, y, p); if (e < 1) h -= 1.5 * (1 - smooth(e)); }
  for (const b of hole.bunkers) { const e = ell(x, y, b); if (e < 1) h -= .5 * (1 - smooth(e * 1.15 - .15)); }
  return h;
}
// 水面の高さ（池ごと）
export function waterLevel(hole, i) {
  const [cx, cy, rx, ry, r = 0] = hole.ponds[i], c = Math.cos(r), s = Math.sin(r);
  let lo = Infinity;
  for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, u = Math.cos(a) * rx, v = Math.sin(a) * ry; lo = Math.min(lo, heightAt(hole, cx + u * c - v * s, cy + u * s + v * c)); }
  return lo - .25;
}
// 地面の傾き（高さの勾配）
export function gradAt(hole, x, y) {
  const e = .25;
  return [(heightAt(hole, x + e, y) - heightAt(hole, x - e, y)) / (2 * e), (heightAt(hole, x, y + e) - heightAt(hole, x, y - e)) / (2 * e)];
}
export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const holeLength = h => Math.round(dist(h.tee, h.cup));

/* ── 打つ所の芝目 ── */
// 地面と、そのとき決まる芝目（フェアウェイ・グリーンは順目か逆目。rng で決める）
export function lieOf(hole, pos, first = false, rng = Math.random) {
  const s = surfaceAt(hole, pos[0], pos[1]);
  if (first) return { surf: 'tee', lie: 'tee' };
  if (s === 'green') return { surf: s, lie: rng() < .5 ? 'greenW' : 'greenA' };
  if (s === 'fairway' || s === 'tee' || s === 'fringe') return { surf: s, lie: rng() < .5 ? 'with' : 'against' };
  if (s === 'bunker') return { surf: s, lie: 'bunker' };
  return { surf: s, lie: 'rough' };
}
// その場所で使えるクラブ
export function clubsFor(surf, toCup) {
  return CLUB_KEYS.filter(k => {
    const c = CLUBS[k];
    if (c.noLie.includes(surf === 'fringe' ? 'none' : surf)) return false;
    if (k === 'putter') return surf === 'green' || ((surf === 'fringe' || surf === 'fairway') && toCup <= 30);
    return true;
  });
}
// おすすめのクラブ：グリーンならパター。届く中でいちばん正確なもの（風の向かい・追いも考える）
export function suggestClub(hole, pos, surf, wind, rng) {
  const toCup = dist(pos, hole.cup), ok = clubsFor(surf, toCup);
  if (surf === 'green') return 'putter';
  if (ok.includes('putter') && toCup < 14 && surf === 'fringe') return 'putter';
  const along = windAlong(wind, aimAngle(pos, hole.cup));
  for (const k of ['wedge', 'iron', 'driver']) {
    if (!ok.includes(k)) continue;
    const c = CLUBS[k], reach = c.max * (1 + along * .012 * c.wind) * (surf === 'rough' ? .85 : surf === 'bunker' ? .72 * bunkerClub[k] : 1);
    if (reach >= toCup - c.roll * 1.2) return k;
  }
  return ok.includes('driver') ? 'driver' : ok.includes('iron') ? 'iron' : ok[0];
}

/* ── 風 ── 方向 a（ラジアン。風が吹いていく向き。0＝+y、π/2＝+x）と強さ s（m/s） */
export function rollWind(diff, rng = Math.random) {
  const [a, b] = CONFIG.difficulty[diff].wind;
  return { a: rng() * Math.PI * 2, s: Math.round((a + rng() * (b - a)) * 10) / 10 };
}
// 次の打球の風：少しだけ変わる
export function shiftWind(w, diff, rng = Math.random) {
  const [a, b] = CONFIG.difficulty[diff].wind;
  return { a: w.a + (rng() - .5) * .5, s: Math.round(clamp(w.s + (rng() - .5) * 1.2, a, b) * 10) / 10 };
}
// 打つ向き（ラジアン。0＝+y、π/2＝+x）
export const aimAngle = (from, to) => Math.atan2(to[0] - from[0], to[1] - from[1]);
// 風の、打つ向きの成分（追い風＋・向かい風−）と横の成分（右へ＋）
export const windAlong = (w, dir) => w.s * Math.cos(w.a - dir);
export const windCross = (w, dir) => w.s * Math.sin(w.a - dir);
// 風の種類：'tail'（追い風）| 'head'（向かい風）| 'right'（右へ流す横風＝左から）| 'left'（左へ流す横風）| 'calm'
export function windKind(w, dir) {
  if (w.s < .5) return 'calm';
  const al = windAlong(w, dir), cr = windCross(w, dir);
  if (Math.abs(al) >= Math.abs(cr) * 1.2) return al > 0 ? 'tail' : 'head';
  return cr > 0 ? 'right' : 'left';
}

/* ── 答えと打球の正確さ ── */
// 正解の速さ → 誤差の倍率（速いほど小さい）。t：答えた秒、lim：制限時間
export function accuracyOf(t, lim) { return 0.32 + 1.08 * clamp(t / lim, 0, 1); }
// ミスショットの種類
export function missShot(club, rng = Math.random) {
  if (club === 'putter') return rng() < .5 ? 'push' : 'pull';
  const r = rng();
  return r < .3 ? 'slice' : r < .55 ? 'hook' : r < .8 ? 'top' : 'duff';
}

/* ── 打つ ──
   p：打つ所 [x, y]、club、dir（ねらう向き。ラジアン）、power（0〜1。powerFor で決める）、
   q：{ ok, m（誤差の倍率）, miss（ミスの種類）}、wind、lie（芝目のキー）、rng
   戻り値：{ path（飛んでいる間の点 [x, y, 高さ, 時刻]）, land（落ちた点）, roll（転がる点 [x, y, 時刻]）, end（止まった点）,
            result：'fairway'|'rough'|'bunker'|'green'|'fringe'|'water'|'ob'|'cup', T（飛ぶ時間）, rollT, carry, ... } */
const lieCarry = (lie, club) => (lie === 'bunker' ? bunkerClub[club] : (LIES[lie] || LIES.with).carry);
const greenMul = lie => (lie === 'greenW' ? .85 : lie === 'greenA' ? 1.15 : 1);   // グリーンの芝目：転がりにくさの倍率
export const ROLL_GUESS = { driver: 22, iron: 7, wedge: 2, putter: 0 };   // 落ちてから転がるだいたいの距離（ねらいの計算用）
export const ROLL_GREEN = { driver: 8, iron: 3, wedge: 1.2, putter: 0 };   // グリーンに落ちたとき（逆回転で止まりやすい）
// 打ったときの、まっすぐ（誤差なし・横風なし）なら落ちる所までの距離（ガイドの輪に使う）。パターは平らなら止まる距離
export function guideCarry(hole, p, club, power, lie, wind, dir) {
  const c = CLUBS[club];
  if (club === 'putter') return c.max * power / greenMul(lie);
  let carry = c.max * power * lieCarry(lie, club);
  const al = windAlong(wind, dir);
  carry *= 1 + (al >= 0 ? .011 : .017) * al * c.wind;
  const tx = p[0] + Math.sin(dir) * carry, ty = p[1] + Math.cos(dir) * carry;
  carry -= (heightAt(hole, tx, ty) - heightAt(hole, p[0], p[1])) * .9;   // 打ち上げは短く、打ち下ろしは長く
  return Math.max(2, carry);
}
// 打つ強さ（0〜1）：ねらいの点までの距離 d に合わせて自動で決める（キャディーさんの役目）。
// 芝目・追い風／向かい風・高低差は、強さに余裕があればこの中で直す。届かないときは力いっぱい（1）。
// パットだけは、グリーンの芝目を半分しか直さない（順目は少し強く、逆目は少し弱くなる）
export function powerFor(hole, p, club, d, lie, wind, dir) {
  const c = CLUBS[club];
  if (club === 'putter') {
    // パット：平らでない・カラーを通るときも、ねらいの点の 35cm 先で止まる強さを、実際に転がしてさがす（グリーンの芝目は半分だけ直す）
    const want = d + .35, gm = 1 + (greenMul(lie) - 1) * .5;
    let lo = .005, hi = 1;
    for (let k = 0; k < 14; k++) {
      const pw = (lo + hi) / 2, D = c.max * pw, v0 = Math.sqrt(2 * FRICTION.green * D);
      const r = roll(hole, p, [Math.sin(dir) * v0, Math.cos(dir) * v0], lie, 0, false, gm, true);
      const along = (r.end[0] - p[0]) * Math.sin(dir) + (r.end[1] - p[1]) * Math.cos(dir);
      if (along < want) lo = pw; else hi = pw;
    }
    return (lo + hi) / 2;
  }
  const onGreen = surfaceAt(hole, p[0] + Math.sin(dir) * d, p[1] + Math.cos(dir) * d) === 'green';
  const want = clamp(d - (onGreen ? ROLL_GREEN[club] : ROLL_GUESS[club]), c.min * .5, c.max * 1.2);
  let pw = Math.min(1, want / c.max);
  for (let k = 0; k < 4; k++) { const g = guideCarry(hole, p, club, pw, lie, wind, dir); pw = clamp(pw * want / g, .05, 1); }
  return pw;
}
export function shoot(hole, p, club, dir, power, q, wind, lie, rng = Math.random) {
  const c = CLUBS[club], L = LIES[lie] || LIES.with;
  let spread = c.spread * L.spread * q.m, dErr = c.dist * q.m;
  let ang = dir + (gauss(rng) * spread) * Math.PI / 180, carryMul = 1 + gauss(rng) * dErr, curve = 0, apexMul = 1, rollMul = 1;
  const miss = q.ok ? null : q.miss;
  if (miss === 'slice') { curve = 1; ang += (4 + rng() * 4) * Math.PI / 180; carryMul *= .85; }
  if (miss === 'hook') { curve = -1; ang -= (4 + rng() * 4) * Math.PI / 180; carryMul *= .88; }
  if (miss === 'top') { carryMul *= .3 + rng() * .15; apexMul = .18; rollMul = 2.2; }
  if (miss === 'duff') { carryMul *= .2 + rng() * .15; apexMul = .5; rollMul = .5; }
  if (miss === 'push') { ang += (5 + rng() * 4) * Math.PI / 180; carryMul *= 1.25 + rng() * .25; }
  if (miss === 'pull') { ang -= (5 + rng() * 4) * Math.PI / 180; carryMul *= .55 + rng() * .15; }
  const h0 = heightAt(hole, p[0], p[1]);
  if (club === 'putter') {
    // パット：地面を転がるだけ。強さ（初速）は「平らなら power×max 進む」速さ。芝目・傾きで変わる
    const a = FRICTION.green, D = c.max * power * carryMul;
    const v0 = Math.sqrt(2 * a * Math.max(.05, D));
    const r = roll(hole, [p[0], p[1]], [Math.sin(ang) * v0, Math.cos(ang) * v0], lie, 0);
    return { club, path: [[p[0], p[1], h0, 0]], land: [p[0], p[1]], T: 0, ...r, miss, carry: 0 };
  }
  let carry = c.max * power * lieCarry(lie, club) * carryMul;
  // 風：打つ向きの成分は距離を、横の成分は横に流す（滞空時間が長いほど・高いほど大きい）
  const T = c.time * (.55 + .45 * power) * (apexMul < 1 ? .55 : 1);
  const al = windAlong(wind, ang), cr = windCross(wind, ang);
  carry *= 1 + (al >= 0 ? .011 : .017) * al * c.wind;
  let drift = cr * T * .42 * c.wind * (apexMul < 1 ? .4 : 1);
  if (curve) drift += curve * carry * (.08 + rng() * .06);
  // 打ち上げ・打ち下ろし（落ちる所の高さで、だいたいの距離を直す）
  const ux = Math.sin(ang), uy = Math.cos(ang), rx = uy, ry = -ux;   // 右の向き
  let lx = p[0] + ux * carry + rx * drift, ly = p[1] + uy * carry + ry * drift;
  const dh = heightAt(hole, lx, ly) - h0;
  carry = Math.max(2, carry - dh * .9);
  lx = p[0] + ux * carry + rx * drift; ly = p[1] + uy * carry + ry * drift;
  // 飛ぶ道すじ（放物線。横に流れる分は時間の2乗で効く＝あとで曲がって見える）
  const apex = c.apex * apexMul * (.45 + .55 * power), path = [], N = 40, h1 = heightAt(hole, lx, ly);
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = p[0] + ux * carry * t + rx * drift * t * t, y = p[1] + uy * carry * t + ry * drift * t * t;
    path.push([x, y, lerp(h0, h1, t) + 4 * apex * t * (1 - t) + (1 - t) * .05, t * T]);
  }
  // 落ちたところで：水・OB はそこで止まる。ほかは転がる
  const land = [lx, ly], s = surfaceAt(hole, lx, ly);
  if (s === 'water' || s === 'ob') return { club, path, land, T, roll: [], end: land, result: s, rollT: 0, miss, carry };
  // 落ちたときの転がりの速さ：クラブの転がり × 芝目 × 落ちた地面（ラフ・バンカーは止まりやすい。グリーンはウェッジならほとんど止まる）
  const sMul = s === 'rough' ? .45 : s === 'bunker' ? .1 : s === 'green' || s === 'fringe' ? SPIN[club] : 1;
  const v0 = c.roll * L.roll * rollMul * sMul * (.6 + .4 * power) * (1 + al * .02);
  const ra = Math.atan2(ux * carry + rx * drift * 2, uy * carry + ry * drift * 2);   // 落ちる向き（道すじの向き）
  const r = roll(hole, land, [Math.sin(ra) * v0, Math.cos(ra) * v0], lie, T, true);
  return { club, path, land, T, ...r, miss, carry };
}
// 転がる（地面の傾きと芝で減速。グリーンの芝目でも変わる）。カップの上を遅く通ったら入る（fast：パットの強さをさがすときは、カップを見ない・点を残さない）。
// 戻り値：{ roll（[x, y, 時刻] の点）, end, result, rollT }
export function roll(hole, s, v, lie, t0 = 0, fromAir = false, gmOver = null, fast = false) {
  let x = s[0], y = s[1], vx = v[0], vy = v[1], t = t0;
  const pts = [[x, y, t]], dt = 1 / 60, g = 9.8 * 5 / 7, cup = hole.cup;
  const gm = gmOver ?? greenMul(lie);
  let result = null, steps = 0;
  while (steps++ < 60 * 40) {
    const surf = surfaceAt(hole, x, y);
    if (surf === 'water' || surf === 'ob') { result = surf; break; }
    const sp = Math.hypot(vx, vy);
    // カップ
    const dc = Math.hypot(x - cup[0], y - cup[1]);
    if (!fast && dc < CONFIG.cupR && sp < CONFIG.cupSpeed) { x = cup[0]; y = cup[1]; result = 'cup'; pts.push([x, y, t]); break; }
    if (dc < CONFIG.cupR * 1.4 && sp >= CONFIG.cupSpeed) { // 速すぎるとカップのふちで少しはねる
      vx *= .82; vy *= .82;
    }
    const fr = (FRICTION[surf] || 2) * (surf === 'green' ? gm : 1);
    const [gx, gy] = gradAt(hole, x, y), gf = g * Math.hypot(gx, gy);
    // 止まる：とても遅く、傾きの力が芝の止める力より小さいとき
    if (sp < .05 && gf < fr * .8) break;
    let ax = -g * gx, ay = -g * gy;
    if (sp > 1e-4) { ax -= fr * vx / sp; ay -= fr * vy / sp; }
    const nvx = vx + ax * dt, nvy = vy + ay * dt;
    if (sp > 1e-4 && nvx * vx + nvy * vy < 0 && gf < fr) { vx = vy = 0; }   // 芝の力でうしろへ戻らないように
    else { vx = nvx; vy = nvy; }
    x += vx * dt; y += vy * dt; t += dt;
    if (!fast && steps % 3 === 0) pts.push([x, y, t]);
  }
  pts.push([x, y, t]);
  if (!result) result = surfaceAt(hole, x, y);
  if (result === 'tee') result = 'fairway';
  return { roll: pts, end: [x, y], result, rollT: t - t0 };
}
// 池に入った：池の手前（打った所のほう）で、池から2m 出た所に置く
export function dropFromWater(hole, from, at) {
  const dx = from[0] - at[0], dy = from[1] - at[1], L = Math.hypot(dx, dy) || 1;
  for (let k = 0; k < 400; k++) {
    const x = at[0] + dx / L * k * .5, y = at[1] + dy / L * k * .5;
    if (surfaceAt(hole, x, y) !== 'water' && k * .5 > 0) {
      const x2 = x + dx / L * 2, y2 = y + dy / L * 2;
      if (surfaceAt(hole, x2, y2) !== 'water' && surfaceAt(hole, x2, y2) !== 'ob') return [x2, y2];
    }
  }
  return from.slice();
}

/* ── スコア ── */
export function scoreName(strokes, par) {
  if (strokes === 1) return 'ace';
  const d = strokes - par;
  return d <= -3 ? 'albatross' : d === -2 ? 'eagle' : d === -1 ? 'birdie' : d === 0 ? 'par' : d === 1 ? 'bogey' : d === 2 ? 'double' : d === 3 ? 'triple' : 'over';
}
export const toPar = (strokes, pars) => strokes.reduce((a, s, i) => a + s - pars[i], 0);
export function outcome(me, cpu) { const a = me.reduce((x, y) => x + y, 0), b = cpu.reduce((x, y) => x + y, 0); return a < b ? 'win' : a > b ? 'lose' : 'draw'; }

/* ── 相手（CPU）：ねらう所・クラブ・答え ── */
// 届かないときにねらう所：フェアウェイの中心線の上で、クラブの距離のあたり（池・バンカーをさける）
export function layupTarget(hole, p, club, wind) {
  const c = CLUBS[club];
  let best = null;
  for (let d = c.max; d >= c.max * .6; d -= 5) {
    // フェアウェイの中心線の上で、p から d の距離の点をさがす
    let y = p[1] + d * .9;
    for (let k = 0; k < 8; k++) { const x = centerAt(hole, y); const dd = Math.hypot(x - p[0], y - p[1]); y += (d - dd) * .9; }
    const x = centerAt(hole, y), s = surfaceAt(hole, x, y);
    const near = (sx, sy) => ['water', 'bunker', 'ob'].includes(surfaceAt(hole, sx, sy));
    let bad = near(x, y) ? 3 : 0;
    for (const [ox, oy] of [[8, 0], [-8, 0], [0, 10], [0, -8], [0, 20]]) if (near(x + ox, y + oy)) bad++;
    const score = bad * 30 - d * .1 + (s === 'fairway' ? 0 : 10);
    if (!best || score < best.score) best = { score, t: [x, y] };
  }
  return best.t;
}
// その打球でねらう点：届くならカップ、届かないならフェアウェイ
export function aimPoint(hole, p, club, wind) {
  const c = CLUBS[club], d = dist(p, hole.cup);
  if (club === 'putter' || d <= c.max + c.roll * .5) return hole.cup.slice();
  return layupTarget(hole, p, club, wind);
}
// 相手の向き：風と傾きを read の分だけ読んで、ねらいをずらす
export function cpuAim(hole, p, club, target, wind, read, rng = Math.random) {
  let dir = aimAngle(p, target);
  const c = CLUBS[club], d = dist(p, target);
  if (club === 'putter') {
    // 傾き：カップまでの間の傾きの横の成分の分だけ、高いほうへ
    let side = 0; const n = 6;
    for (let i = 1; i <= n; i++) { const t = i / (n + 1), x = lerp(p[0], target[0], t), y = lerp(p[1], target[1], t), [gx, gy] = gradAt(hole, x, y); side += (gx * Math.cos(dir) - gy * Math.sin(dir)); }
    side /= n;
    const off = side * d * d * .9;   // 右へ上る（side＞0）なら右をねらう
    dir += Math.atan2(off * read * (0.8 + rng() * .4), d);
    return dir;
  }
  const cr = windCross(wind, dir), T = c.time;
  const drift = cr * T * .42 * c.wind;
  dir -= Math.atan2(drift * read * (0.8 + rng() * .4), Math.max(10, d));
  return dir;
}
export function cpuAnswer(cpu, lim, rng = Math.random) {
  const ok = rng() < cpu.acc, t = Math.min(lim * .98, cpu.min + rng() * (cpu.max - cpu.min));
  return ok ? { ok: true, t } : { ok: false, t };
}

/* 出題の山：歌をよく混ぜて順に出す。使い切ったら混ぜ直す。同じ歌が続けて出ないようにする（かるたラグビーと同じ） */
export function makeDeck(nums, rng = Math.random) {
  let pool = [], last = null;
  const due = [];
  return {
    again(n, after = CONFIG.againAfter) { if (!due.some(d => d.n === n)) due.push({ n, k: after }); },
    // 次に next() で出る歌をのぞく（声の先読み用。出す順は変えない）。オンライン対戦（rng が共通の乱数）では、山が空のときは null
    peek() {
      const d = due.find(x => x.k <= 1 && x.n !== last); if (d) return d.n;
      if (!pool.length) { if (rng !== Math.random) return null; pool = shuffle([...nums], rng); if (pool.length > 1 && pool[pool.length - 1] === last) [pool[0], pool[pool.length - 1]] = [pool[pool.length - 1], pool[0]]; }
      return pool[pool.length - 1];
    },
    next() {
      due.forEach(d => { d.k--; });
      const i = due.findIndex(d => d.k <= 0 && d.n !== last);
      if (i >= 0) { last = due.splice(i, 1)[0].n; return last; }
      if (!pool.length) {
        pool = shuffle(nums.slice(), rng);
        if (pool.length > 1 && pool[pool.length - 1] === last) [pool[0], pool[pool.length - 1]] = [pool[pool.length - 1], pool[0]];
      }
      last = pool.pop();
      return last;
    },
  };
}
/* 選択肢（CONFIG.choices 択）：正解の歌と、ほかの歌からランダムに */
export function choicesFor(n, nums, rng = Math.random, count = CONFIG.choices) {
  const others = shuffle(nums.filter(x => x !== n), rng).slice(0, count - 1);
  return shuffle([n, ...others], rng);
}

/* 1ホールを最後まで打つ（相手のプレー・テスト用）。answer() は { ok, t } を返す。戻り値 { strokes, shots（各打の結果）} */
export function playHole(hole, diff, answer, read, rng = Math.random) {
  const lim = CONFIG.difficulty[diff].limit, maxS = hole.par + CONFIG.maxOver;
  let p = hole.tee.slice(), strokes = 0, wind = rollWind(diff, rng), first = true;
  const shots = [];
  while (strokes < maxS) {
    const { surf, lie } = lieOf(hole, p, first, rng);
    if (surf === 'green' && dist(p, hole.cup) <= CONFIG.okDist) { strokes++; shots.push({ ok: true, from: p, end: hole.cup, result: 'cup', okPutt: true }); return { strokes, shots }; }
    const club = suggestClub(hole, p, surf, wind, rng), target = aimPoint(hole, p, club, wind);
    const dir = cpuAim(hole, p, club, target, wind, read, rng), power = powerFor(hole, p, club, dist(p, target), lie, wind, dir);
    const a = answer(), q = a.ok ? { ok: true, m: accuracyOf(a.t, lim) } : { ok: false, m: 1.2, miss: missShot(club, rng) };
    const r = shoot(hole, p, club, dir, power, q, wind, lie, rng);
    strokes++; first = false;
    shots.push({ ...r, from: p, ok: a.ok });
    if (r.result === 'cup') return { strokes, shots };
    if (r.result === 'water') { strokes++; p = dropFromWater(hole, p, r.end); }
    else if (r.result === 'ob') { strokes++; }
    else p = r.end;
    wind = shiftWind(wind, diff, rng);
  }
  return { strokes: maxS, shots, gaveUp: true };
}
