/* 百人一首 たこあげ（karuta-takoage.html）のルールと計算。画面・3D・音には触らないので、このファイルだけで確かめられる。
   高さ h は 0（地面）〜 100（虹）。答えを待つあいだ少しずつ下がり、正解で上がり、まちがい・時間切れで下がる。100 でクリア、0 で失敗。20首を使い切ったら、そこで終わり。
   天気：宇宙人が warn（予告）→ on（攻撃中）→ 雨や嵐なら、やんだあとに虹がくっきり出て、次の RAINBOW_N 首は上がり方がふえる。
   犬：h が dogH より低いと現れ、biteH より低いとジャンプする。ジャンプの途中で正解すると、とどかない高さまで逃げられる。 */
/* 英語版（*_en.html）：L10(日本語, 英語) で、ページの言語のほうを使う */
export const EN = typeof document !== 'undefined' && document.documentElement.lang === 'en', L10 = (ja, en) => (EN ? en : ja);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
export const shuffle = (a, rnd = Math.random) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
export const ALL = Array.from({ length: 100 }, (_, i) => i + 1), CHOICES = 4, SET = 20, TOP = 100, TAIL = 3, METER = 10;   // METER … 画面に出す高さ（m）は h の 10倍
export const SPEEDS = [{ to: .35, name: L10('最高の風', 'Perfect wind'), label: L10('最高', 'Perfect') }, { to: .68, name: L10('いい風', 'Good wind'), label: L10('ナイス', 'Nice') }, { to: 1, name: L10('そよ風', 'Gentle breeze'), label: L10('ゆっくり', 'Slow') }];
export const speedOf = (sec, limit) => SPEEDS.findIndex(z => sec / limit <= z.to || z.to === 1);

/* 難易度。limit … 1首の時間（秒）、start … はじめの高さ、sink … 1秒に下がる量、lift … 正解で上がる量（速さごと）、combo・comboMax … 連続正解1つごとに足す量とその上限、wrong … まちがいで下がる量
   gap … 天気の攻撃の間（秒）、power … 天気の強さ、sky … 天気の出やすさ、dogH・biteH … 犬が現れる高さ・ジャンプする高さ、leap … ジャンプの間（秒）、bite … かじられて下がる量、near … 出だしの似た札をまぜる割合、wait … 音のみ・音なしで、決まり字が出るまで時計を止める */
const DOG = 15;   // 犬が来る高さ（画面の表示で5m）
export const LEVELS = {
  easy: { name: L10('やさしい', 'Easy'), limit: 16, start: 34, sink: 0.12, lift: [7.4, 6.7, 5.7], combo: 0.4, comboMax: 1.6, wrong: 2, gap: [9, 14], power: .42, sky: { wind: 2, rain: 3, storm: 1, typhoon: 0, snow: 2, beam: 2, mochi: 3, mini: 2 }, dogH: DOG, biteH: DOG, leap: 9, bite: 1.5, near: 0 },
  normal: { name: L10('ふつう', 'Normal'), limit: 10, start: 32, sink: 0.24, lift: [7.4, 6.1, 4.2], combo: 0.4, comboMax: 2, wrong: 3, gap: [6, 10], power: .62, sky: { wind: 2, rain: 3, storm: 2, typhoon: 1, snow: 2, beam: 3, mochi: 3, mini: 3 }, dogH: DOG, biteH: DOG, leap: 6, bite: 2.5, near: .15 },
  hard: { name: L10('むずかしい', 'Hard'), limit: 7, start: 32, sink: 0.5, lift: [7.8, 5.5, 2.8], combo: 0.4, comboMax: 2.2, wrong: 4.5, gap: [4, 7], power: .85, sky: { wind: 2, rain: 2, storm: 3, typhoon: 2, snow: 1, beam: 3, mochi: 3, mini: 3 }, dogH: DOG, biteH: DOG, leap: 4, bite: 3.2, near: .5, wait: true },
};
/* 天気。sec … つづく秒数、sink … 下がる速さに足す量（1秒あたり）、lift … 上がる量にかける数、push … 始まったときに一気に下がる量、wet … やむと虹が出る */
export const WARN = 2.4, SKY = {
  wind: { name: L10('強風', 'Strong wind'), sec: 7, sink: .7, lift: 1, push: 2.5, say: [L10('強風攻撃だ！', 'Strong wind attack!'), L10('フーッと ふきとばすぞ！', 'Whoosh! I’ll blow you away!')], tip: L10('下がるのが速くなる。早く正解しよう', 'You sink faster. Answer quickly!') },
  rain: { name: L10('雨', 'Rain'), sec: 11, sink: .3, lift: .72, push: 0, wet: true, say: [L10('雨で びしょぬれだ！', 'The rain will soak you!'), L10('かさは 持ってきたかな？', 'Did you bring an umbrella?')], tip: L10('たこの上がり方が弱くなる', 'The kite rises less') },
  storm: { name: L10('嵐', 'Storm'), sec: 10, sink: 1.15, lift: .85, push: 1.5, wet: true, say: [L10('嵐をお見舞いしてやる！', 'Here comes a storm for you!'), L10('ゴロゴロ ドッカーン！', 'Rumble, rumble, boom!')], tip: L10('下がるのが速くなる。早く正解しよう', 'You sink faster. Answer quickly!') },
  typhoon: { name: L10('台風', 'Typhoon'), sec: 9, sink: 1.7, lift: .85, push: 3, wet: true, say: [L10('今度は台風だ！', 'Now for a typhoon!'), L10('ぐるぐるにしてやる！', 'I’ll spin you round and round!')], tip: L10('「最高」で答えると、うずに乗れる', 'Get a “Perfect” to ride the whirlwind') },
  snow: { name: L10('大雪', 'Heavy snow'), sec: 10, sink: .55, lift: .8, push: 1, say: [L10('大雪で こごえてしまえ！', 'Freeze in the heavy snow!'), L10('雪だるまに してやる！', 'I’ll turn you into a snowman!')], tip: L10('雪がつもって、上がり方が弱くなる', 'Snow piles up and the kite rises less') },
  // ここから下は、正解ではね返せる攻撃。left … はね返すのに要る正解の数（「最高」なら1回）
  beam: { name: L10('重力光線', 'Gravity beam'), sec: 13, sink: 1, lift: 1, push: 1.5, foe: true, left: 1, say: [L10('重力光線！ ぺしゃんこだ！', 'Gravity beam! Squish!'), L10('おもーくなーれ！', 'Get heavy, heavy!')], tip: L10('正解すると、光線をはね返せる', 'Answer correctly to bounce the beam back') },
  mochi: { name: L10('おもち爆弾', 'Mochi bomb'), sec: 14, sink: .8, lift: 1, push: 1.5, foe: true, left: 1, say: [L10('おもち爆弾、発射！', 'Mochi bomb, fire!'), L10('ベタベタに してやる！', 'I’ll make you all sticky!')], tip: L10('正解すると、おもちをふり落とせる', 'Answer correctly to shake off the mochi') },
  mini: { name: L10('ミニUFO隊', 'Mini-UFO squad'), sec: 18, sink: .7, lift: 1, push: .5, foe: true, left: 2, say: [L10('いけっ、ミニUFO隊！', 'Go, mini-UFO squad!'), L10('みんなで つっつけ！', 'Everybody, poke it!')], tip: L10('正解でやっつけよう。「最高」なら1回で全滅', 'Beat them with correct answers. A “Perfect” gets them both') },
};
export const BREAK_UP = 2, GIFT_UP = 3, RAINBOW_N = 2, RAINBOW_UP = 1.3, TORNADO_UP = 1.8, CALM = 3;   // CALM … この連続正解から、風で下がる量が半分になる
const pickW = (w, rnd) => { const k = Object.keys(w); let r = rnd() * k.reduce((a, x) => a + w[x], 0); for (const x of k) if ((r -= w[x]) < 0) return x; return k[0]; };

export function newFlight(L, rnd = Math.random) { return { h: L.start, max: L.start, t: 0, sky: null, next: lerp(4, 7, rnd()), last: null, seen: [], bow: 0, tail: TAIL, dog: { st: 'off', t: 0, cd: 0 }, streak: 0, bites: 0, broke: 0, gift: false, giftIn: 2 + Math.floor(rnd() * 2), gifts: 0, over: null }; }
const drop = (F, v, floor = 0) => { F.h = Math.max(Math.min(F.h, floor), F.h - v); };

/* 時間を dt 秒すすめる。asking … 答えを待っているか（下がるのは、このあいだだけ）。起きたことを順に返す */
export function step(F, L, dt, asking, rnd = Math.random) {
  const ev = []; if (F.over) return ev; F.t += dt; let s = F.sky;
  if (!s) { F.next -= dt; if (F.next <= 0) { const w = { ...L.sky }; if (F.last) w[F.last] *= .25; if (F.seen.length >= 2 && !F.seen.slice(-3).some(k => SKY[k].wet)) Object.keys(w).forEach(k => { if (!SKY[k].wet) w[k] = 0; }); if (F.seen.length < 1) w.typhoon = 0; const kind = pickW(w, rnd); s = F.sky = { kind, st: 'warn', t: 0, left: SKY[kind].left || 0 }; F.seen.push(kind); F.last = kind; ev.push({ e: 'warn', kind }); } }
  else { s.t += dt; const K = SKY[s.kind];
    if (s.st === 'warn' && s.t >= WARN) { s.st = 'on'; s.t = 0; drop(F, K.push * L.power * (F.streak >= CALM ? .5 : 1), 3); ev.push({ e: 'start', kind: s.kind }); }
    else if (s.st === 'on' && s.t >= K.sec) { F.sky = null; F.next = lerp(L.gap[0], L.gap[1], rnd()); if (K.wet) F.bow = RAINBOW_N; ev.push({ e: 'end', kind: s.kind, bow: !!K.wet }); } }
  if (asking) { const on = F.sky && F.sky.st === 'on' ? SKY[F.sky.kind].sink * L.power * (F.streak >= CALM ? .5 : 1) : 0; F.h -= (L.sink + on) * dt; }
  const D = F.dog; D.t += dt;
  if (D.st === 'off') { if (F.h < L.dogH) { D.st = 'look'; D.t = 0; ev.push({ e: 'dogIn' }); } }
  else if (D.st === 'look') { if (D.t > 1.6) { D.st = 'chase'; D.t = 0; D.cd = L.leap * .45; } }
  else if (D.st === 'chase') {
    if (F.h > L.dogH + 3) { D.st = 'off'; D.t = 0; ev.push({ e: 'dogOut' }); } else { if (asking) D.cd -= dt; if (D.cd <= 0 && F.h < L.biteH && asking) { D.st = 'leap'; D.t = 0; ev.push({ e: 'leap' }); } }
  } else if (D.st === 'leap') {
    if (D.t >= LEAP) { if (F.h < L.biteH) { drop(F, L.bite, 3); const tail = F.tail > 0; if (tail) F.tail--; F.bites++; D.st = 'bite'; D.t = 0; ev.push({ e: 'bite', tail }); } else { D.st = 'chase'; D.t = 0; D.cd = L.leap; ev.push({ e: 'miss' }); } }
  } else if (D.st === 'bite' && D.t > 1.5) { D.st = 'chase'; D.t = 0; D.cd = L.leap * (1 + F.bites * .3); }
  F.max = Math.max(F.max, F.h); if (F.h <= 0) { F.h = 0; F.over = 'fall'; ev.push({ e: 'fall' }); } return ev;
}
export const LEAP = .75;
/* 答えたとき。g … 速さ（0〜2）。返すもの：dh 高さの変化、bow 虹の追い風、tornado 台風に乗った、escaped 犬から逃げた、mend しっぽが直った */
export function answer(F, L, ok, g) {
  const h0 = F.h, r = { ok, g, dh: 0 }; if (F.over) return r;
  if (!ok) { F.streak = 0; F.h -= L.wrong; }
  else {
    F.streak++; let up = L.lift[g] + Math.min(L.comboMax, L.combo * (F.streak - 1)); const k = F.sky && F.sky.st === 'on' ? F.sky.kind : null;
    if (k === 'typhoon' && g === 0) { up *= TORNADO_UP; r.tornado = true; } else if (k) up *= lerp(1, SKY[k].lift, Math.min(1, L.power)); if (k && SKY[k].foe) { F.sky.left -= g === 0 ? 9 : 1; r.hit = k; if (F.sky.left <= 0) { r.broke = k; F.broke++; F.sky = null; F.next = lerp(L.gap[0], L.gap[1], Math.random()); up += BREAK_UP; } }
    if (F.gift && g < 2) { r.gift = true; F.gifts++; up += GIFT_UP; if (F.tail < TAIL) { F.tail++; r.mend = true; } } if (F.bow > 0) { F.bow--; up *= RAINBOW_UP; r.bow = true; } F.h += up;
    if (['leap', 'chase', 'bite'].includes(F.dog.st) && h0 < L.biteH) { F.h = Math.max(F.h, L.dogH + 3.2); r.escaped = true; }
    if (F.streak % 3 === 0 && F.tail < TAIL) { F.tail++; r.mend = true; }
  }
  if (F.gift) { F.gift = false; r.giftGone = !r.gift; F.giftIn = 3 + Math.floor(Math.random() * 3); } else if (--F.giftIn <= 0) F.gift = true;   // お年玉：次の1首のあいだ、たこのそばを飛ぶ
  if (F.h >= TOP) { F.h = TOP; F.over = 'clear'; } else if (F.h <= 0) { F.h = 0; F.over = 'fall'; } F.max = Math.max(F.max, F.h); r.dh = F.h - h0; r.over = F.over; return r;
}
/* 画面に出す高さ。地面に近いほど細かい目盛り（見た目の高さと合わせる）：h 15 → 5m、32 → 42m、50 → 145m、100 → 1000m */
export const meters = h => Math.round(1000 * Math.pow(clamp(h, 0, TOP) / TOP, 2.79));

/* 出題する20首。weak … 苦手札。「苦手札を優先」は、苦手札（半分まで）→ まだ出会っていない歌 → ほかの歌 */
export function pickSet({ weak = [], met = [], now = [], first = true } = {}, rnd = Math.random) {
  const w = first ? shuffle(weak, rnd).slice(0, SET / 2) : [], rest = shuffle(ALL.filter(n => !w.includes(n)), rnd), key = n => (now.includes(n) ? 2 : 0) + (first && met.includes(n) ? 1 : 0);
  return [...w, ...rest.sort((a, b) => key(a) - key(b))].slice(0, SET).sort((a, b) => a - b);
}
export const validSet = a => Array.isArray(a) && a.length === SET && new Set(a).size === SET && a.every(n => ALL.includes(n));
export const order = (set, weak = [], rnd = Math.random) => [...set].map(n => ({ n, k: rnd() ** (weak.includes(n) ? 2 : 1) })).sort((a, b) => a.k - b.k).map(x => x.n);   // 20首を1回ずつ。苦手札は、少し早めに出やすい（クリアすると残りは出ないため）
export function choicesFor(n, set, near = 0, headOf = null, rnd = Math.random) { const rest = shuffle(set.filter(x => x !== n), rnd), out = []; while (out.length < CHOICES - 1) { const i = headOf && rnd() < near ? rest.findIndex(x => headOf(x) === headOf(n)) : -1; out.push(rest.splice(Math.max(0, i), 1)[0]); } return shuffle([n, ...out], rnd); }
/* クリアしたときの称号：残した歌の数で決まる */
export const TITLES = [{ left: 10, name: L10('たこあげ名人', 'Kite Master') }, { left: 6, name: L10('風をよむ達人', 'Wind Reader') }, { left: 3, name: L10('虹のたこ使い', 'Rainbow Kite Flyer') }, { left: 0, name: L10('ねばり強いたこ使い', 'Never-Give-Up Kite Flyer') }], titleOf = left => TITLES.find(t => left >= t.left).name;
