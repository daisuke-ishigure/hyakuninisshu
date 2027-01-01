/* 百人一首 かるたラグビー（karuta-rugby.html）のルールと試合の状態。画面・音・3D は js/karuta-rugby.js。
   ここは DOM を使わないので、node でもそのまま読み込んでテストできる（歌のデータは js/hyakunin.json を画面側で読む）。

   ルール
   - 下の句の取り札を見て、上の句を3択（CONFIG.choices）から選ぶ（設定で「上の句 → 下の句」にもできる）。
   - ボールの位置 pos は「あなた（パンダ）から見て」0＝自分のトライライン、100＝相手のトライライン。
   - 攻撃と守備は、プレイヤーが作戦（下の TACTICS）を選ぶ。ライオンも作戦を選ぶ（cpuAttack・cpuDefense）。
     （以前の「イベントをゲームが自動で決める」pickEvent は、いまは使っていない。作戦の中身は下の説明のスクラム・単独ダッシュ・キックと同じ）
       通常攻撃（attack）… 1問。正解で前進（速いほど大きく）。まちがい・時間切れはボールを奪われる。相手のトライラインを越えたらトライ。
       スクラム（scrum）… ライオンとのデッドヒート。両方が同時に答えて、先に scrumNeed 問正解すれば押し切ってトライ。ライオンが先に scrumNeed＋1 問正解したら押し負けてボールを奪われる。
         あなたはまちがえる（時間切れも）と1つ戻る。ライオンは難易度の速さ（cpu.min〜max 秒に1問）と正しさ（cpu.acc）で答える。
       ランニング攻撃（dash）… ライオンとの競走。1問正解するごとに dashPerQ m 進む。トライラインまでの距離で決まる問題数（dashNeedFor）を先に正解すれば独走トライ。ライオンが先に同じ数だけ正解したら、後ろからタックルされてボールを奪われる（進んだ分は残る）。
       キック（kick）… 相手ゴールに近いときだけ。距離で決まる問題数（kickNeedFor：近いほど少ない）を連続正解でゴール（3点）。まちがえたら失敗して、相手ボール。全問正解でも、風（rollWind・windMiss）で外れることがある。
   - 相手（ライオン）のボールのとき（守り）：相手も同じようにイベントを選んで攻めてくる。あなたが1問ずつ答える「勝負（duel）」で、
     相手が答えるより先に正解すればタックル成功（ボールを奪い返す）。負けると相手が前進・得点する。
       相手の通常攻撃 … 勝てばボールを奪う。負けると相手が前進。
       相手のスクラム … 同じデッドヒートで、ライオンは scrumNeed 問、あなたは scrumNeed＋1 問。あなたが先なら押し返してボールを奪う。ライオンが先なら押し込まれてトライ。
       相手のダッシュ … 勝てばタックル。負けると、トライラインまで遠くなければ独走トライ、遠ければ大きく前進。
       相手のキック … 勝てばキックを外させる（あなたのボール）。負けるとゴール。
   - 得点：トライ 5点（tryPts）、キックのゴール 3点（goalPts）。トライのあとはゴールキック（コンバージョン）：入れば 2点（convPts）。
     得点したら、相手のボールで真ん中から再開（キックオフ）。
   - 試合時間：80分（前半40分・後半40分）。1問ごとにイベントの種類に応じて時計が進む（minutes）。前半が終わったらハーフタイム、
     80分を過ぎたら、そのプレーが終わったところでノーサイド（試合終了）。
   - 同じイベントが続きすぎないよう、直前と同じイベントは出にくくする（単独ダッシュは続けて出ない）。
   数値はこのファイルの CONFIG を変えれば調整できる。 */

export const CONFIG = {
  choices: 3,                  // 選択肢の数（正解1＋ほかの歌2）
  setSize: 20,                 // 出題する歌の数（かるたベースボールと同じ。スタート画面で先に見て覚えられる。まちがいの札もこの中から）
  matchMinutes: 80, halfMinutes: 40,
  tryPts: 5, goalPts: 3, convPts: 2,
  scrumNeed: 3,
  kickSteps: [10, 20],         // ゴールキックの問題数：トライラインまで 10m 以内は1問、20m 以内は2問、それより遠いと3問
  dashPerQ: 10, dashMin: 1, dashMax: 10,   // ランニング攻撃：1問正解で dashPerQ m 進む。問題数はトライラインまでの距離 ÷ dashPerQ（切り上げ）
  againAfter: 3,               // まちがえた歌は、この問題数のあとにもう一度出る
  feverStreak: 5,              // この数だけ連続正解すると「ゾーン」：次のプレーは作戦の相性に関係なく有利
  spurt: { within: 10, tryBonus: 2 },   // 後半の残り within 分は「ラストスパート」：トライの点が tryBonus 点ふえる
  // スクラムはボールを入れたチームが scrumNeed 問、相手は scrumNeed＋1 問（先に決めたほうが勝ち）
  kickFrom: 50,                // キックのチャンスは pos がこれ以上（相手のトライラインまで50m以内）のときだけ
  kickNear: 65,                // これ以上近いと、キックのチャンスが出やすい
  dashTryWithin: 55,           // 相手のダッシュ：トライラインまでこの距離以内なら独走トライ
  weights: { attack: 40, scrum: 30, dash: 20, kick: 10 },   // イベントの出やすさ（指示書の目安）
  repeatFactor: .45,           // 直前と同じイベントの出やすさの倍率（ダッシュは続けて出ない）
  minutes: { kickoff: 2, penalty: 3, setScrum: 5, attack: 5, scrum: 7, dash: 2.5, kick: 3, kickLong: 4, defend: 5, cpuScrum: 7, cpuDash: 4, cpuKick: 3, cpuKickLong: 4 },   // スクラムは1回ごと（ほかは1問ごと）
  fastWithin: 1 / 3,           // 時間の 1/3 以内の正解は「速い」（大きく前進）
  gain: { fast: [14, 22], ok: [6, 11] },       // 通常攻撃の前進（m）
  cpuGain: { attack: [12, 22], dash: [25, 35] }, // 相手が勝ったときの前進（m）
  scrumPush: 1.1,              // スクラム：正解の差1つあたりに押す距離（見せ方。m）
  dashLimitScale: .8,          // ダッシュは考える時間が少し短い（疾走感）
  dashCpuSlow: 1.1,            // ランニング攻撃（ライオンとの競走）でのライオンの答える時間（ふつうの何倍）。追いかけながらなので少しおそい
  // 風：ゴールキック・コンバージョンのたびに決まる（0 無風・1 弱い・2 ふつう・3 強い）。全問正解でも、風の強さと距離で外れることがある（両チーム同じ）
  wind: { odds: [20, 35, 30, 15], miss: [0, .15, .3, .45], postHit: .4 },   // odds … 強さの出やすさ。miss … 外れる確率（15m のとき）。postHit … 外れるとき、ポストに当たる割合（強さ2以上）
  // アクシデント（反則・ノックオン）：プレーの前に rate の確率で起きる。種類の出やすさ（odds）… defFoul 守りの反則（攻めのペナルティ）・atkFoul 攻めの反則（守りのペナルティ）・knock 攻めのノックオン（守りボールのスクラム）
  incident: { rate: .14, odds: { defFoul: 45, atkFoul: 20, knock: 35 } },
  kickRate: { base: .35, speed: .62, wind: .9, windFloor: .4, farFrom: 15, far: .008, min: .05, max: .97 },   // キックの成功率（kickRate）。速さ 0 → 35%、速さ 1 → 97%（無風・15m）
  bounceMiss: .2,              // キック攻撃（遠くへ蹴る）：正解しても、楕円のボールが不規則にはねて相手にとられる確率（両チーム同じ。進んだ距離は残る）
  // 難易度。limit … あなたが答える時間（秒）。cpu … 守りの勝負で相手が答えるまでの秒数（min〜max でばらつく）と、正解する確率 acc
  difficulty: {
    // read … ライオンがあなたのくせを読む強さ。from 回目から読み、k 倍の重みで、よく使う作戦に勝つ手を選ぶ
    easy:   { label: 'やさしい', limit: 8, cpu: { acc: 0.78, min: 2.8, max: 5.6 }, read: { from: 2, k: 1 } },
    normal: { label: 'ふつう', limit: 6, cpu: { acc: 0.92, min: 1.6, max: 3.2 }, read: { from: 2, k: 2 } },
    hard:   { label: 'むずかしい', limit: 4, cpu: { acc: 0.97, min: 1.0, max: 2.0 }, read: { from: 1, k: 3.5 } },
  },
};

export const shuffle = (a, rng = Math.random) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const round1 = x => Math.round(x * 10) / 10;
const between = ([a, b], rng) => Math.round(a + (b - a) * rng());

/* 試合の状態。score・tries・goals は [あなた, 相手]。ball は 'me'（あなたのボール）か 'cpu'。pos は上の説明のとおり */
export function newMatch({ playerFirst = true } = {}) {
  return {
    clock: 0, half: 1, ball: playerFirst ? 'me' : 'cpu', firstBall: playerFirst ? 'me' : 'cpu', pos: 50,
    score: [0, 0], tries: [0, 0], goals: [0, 0], last: { me: null, cpu: null }, over: false, halfDone: false,
  };
}

/* 攻めているチームから見たボールの位置（0〜100。100 が相手のトライライン） */
export const attackPos = m => (m.ball === 'me' ? m.pos : 100 - m.pos);
/* 相手のトライラインまでの距離（m） */
export const toLine = m => Math.max(0, 100 - attackPos(m));

/* 次のイベントを自動で選ぶ（攻めているチームの側で）。直前と同じものは出にくく、ダッシュは続けて出ない。
   キックは相手ゴールに近いときだけ（近いほど出やすい） */
export function eventWeights(m, cfg = CONFIG) {
  const p = attackPos(m), last = m.last[m.ball], w = { ...cfg.weights };
  if (p < cfg.kickFrom) w.kick = 0; else if (p >= cfg.kickNear) w.kick *= 2;
  Object.keys(w).forEach(k => { if (k === last) w[k] = k === 'dash' ? 0 : w[k] * cfg.repeatFactor; });
  return w;
}
export function pickEvent(m, rng = Math.random, cfg = CONFIG) {
  const w = eventWeights(m, cfg), total = Object.values(w).reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (const [k, v] of Object.entries(w)) { if ((r -= v) < 0) { m.last[m.ball] = k; return k; } }
  m.last[m.ball] = 'attack'; return 'attack';
}

/* 時計を進める。戻り値 'half'（前半が今終わった）・'full'（80分を過ぎた）・null */
export function tick(m, minutes, cfg = CONFIG) {
  m.clock = round1(Math.min(cfg.matchMinutes + 9, m.clock + minutes));
  if (!m.halfDone && m.clock >= cfg.halfMinutes) return 'half';
  if (m.clock >= cfg.matchMinutes) return 'full';
  return null;
}
/* ハーフタイム：後半は、前半の最初にボールを持たなかったチームのボールで真ん中から */
export function startSecondHalf(m) {
  m.halfDone = true; m.half = 2; m.clock = Math.max(m.clock, CONFIG.halfMinutes);
  m.ball = m.firstBall === 'me' ? 'cpu' : 'me'; m.pos = 50; m.last = { me: null, cpu: null };
}

/* 攻めているチームが前進する（m）。戻り値：トライラインに届いたら true */
export function gain(m, meters) {
  const p = Math.min(100, attackPos(m) + meters);
  m.pos = m.ball === 'me' ? p : 100 - p;
  return p >= 100;
}
/* ボールを奪われる（攻守交代。位置はそのまま） */
export function turnover(m) { m.ball = m.ball === 'me' ? 'cpu' : 'me'; }

/* 得点。team 0＝あなた・1＝相手、kind 'try'|'goal'。得点したら相手のボールで真ん中から再開 */
/* ラストスパート（後半の残り spurt.within 分）か */
export const inSpurt = (m, cfg = CONFIG) => !!m.halfDone && m.clock >= cfg.matchMinutes - cfg.spurt.within && m.clock < cfg.matchMinutes;
/* いまトライしたら何点か（ラストスパート中はふえる） */
export const tryPoints = (m, cfg = CONFIG) => cfg.tryPts + (inSpurt(m, cfg) ? cfg.spurt.tryBonus : 0);
export function score(m, team, kind, cfg = CONFIG) {
  m.score[team] += kind === 'try' ? tryPoints(m, cfg) : cfg.goalPts;
  (kind === 'try' ? m.tries : m.goals)[team]++;
  m.ball = team === 0 ? 'cpu' : 'me'; m.pos = 50;
}
/* トライのあとのゴールキック（コンバージョン）が入った：team に convPts 点（ボールはそのまま） */
export function conversion(m, team, cfg = CONFIG) { m.score[team] += cfg.convPts; m.goals[team]++; }
/* キック失敗：相手のボールで、相手の 22m ラインから再開 */
export function kickMissed(m) { m.ball = m.ball === 'me' ? 'cpu' : 'me'; m.pos = m.ball === 'me' ? 22 : 78; }

/* 通常攻撃の前進（m）：time 秒で正解（limit 秒のうち fastWithin 以内なら大きく） */
export function attackGain(time, limit, rng = Math.random, cfg = CONFIG) {
  return between(time <= limit * cfg.fastWithin ? cfg.gain.fast : cfg.gain.ok, rng);
}
export const isFast = (time, limit, cfg = CONFIG) => time != null && time <= limit * cfg.fastWithin;

/* 守りの勝負：相手の答え { correct, time }。相手が正解するなら、その時間がプレイヤーの持ち時間（それより先に正解すれば勝ち）。
   相手がまちがえるなら、ふつうの持ち時間（正解すれば勝ち） */
export function cpuAnswer(prof, rng = Math.random) {
  return { correct: rng() < prof.acc, time: round1(prof.min + (prof.max - prof.min) * rng()) };
}
export const duelLimit = (cpu, limit) => (cpu.correct ? Math.min(limit, cpu.time) : limit);
export const duelWin = (correct, time, cpu, limit) => !!correct && time != null && time <= duelLimit(cpu, limit);

/* ── 作戦（攻撃3種・守備4種）と相性 ──
   あなたのボールのとき：あなたが攻撃の作戦、ライオンが守備の作戦を、同時に選ぶ（選んだあとで、両方を見せる）。
   ライオンのボールのとき：ライオンが攻撃の作戦、あなたが守備の作戦を選ぶ。
   相性 MATCHUP[攻撃][守備]：+1＝攻撃に有利、0＝互角、-1＝攻撃に不利（指示書の表どおり）。
   有利・不利で変わるもの（EDGE。「あなたから見て」有利なら +1）：ライオンの答える速さ（cpuTime 倍）、あなたの答える時間（limit 倍）、
   前進する距離（あなたは gainMe 倍・ライオンは gainCpu 倍）、単独ダッシュで必要な連続正解の数（need を足す）。
   作戦だけで勝負が決まらないよう、変わるのは「時間・速さ・距離」だけ。正解しなければ前へは進めない。数値はここを変えれば調整できる */
export const TACTICS = {
  attack: {
    scrum: { min: 7 },        // モール（中の名前は scrum のまま）：デッドヒート（scrumNeed 問）に勝てば押しこんで前進（scrumGain m。届けばトライ）。負けると止められてボールを失う
    run: { min: 2.5 },        // ランニング攻撃：単独ダッシュ（スローモーション）。dashNeedFor 問連続正解でトライ。まちがえるとタックルされてボールを失う
    kick: { min: 4 },         // キック攻撃：1問正解で、遠くへ蹴って陣地を進める（kickGain m）。ゴールに近い（goalWithin m 以内）ときはゴールキック（kickNeedFor 問連続で3点）
  },
  defense: { pack: {}, tackle: {}, kickwatch: {} },   // 密集守備（スクラムを止める）・タックル重視（ランを止める）・キック警戒（キックを止める）
};
/* じゃんけん：作戦ごとに手（HANDS）があり、勝った手が有利（+1／-1）、あいこは互角（0）。値は攻める側から見た有利・不利。
   攻撃：モール＝グー・ランニング＝チョキ・キック＝パー。守り：密集守備＝パー（モールに勝つ）・タックル重視＝グー（ランに勝つ）・キック警戒＝チョキ（キックに勝つ） */
export const HANDS = { attack: { scrum: 'gu', run: 'choki', kick: 'pa' }, defense: { pack: 'pa', tackle: 'gu', kickwatch: 'choki' } };
const BEATS = { gu: 'choki', choki: 'pa', pa: 'gu' };
export const janken = (a, b) => (a === b ? 0 : BEATS[a] === b ? 1 : -1);   // a から見た勝ち（1）・あいこ（0）・負け（-1）
export const MATCHUP = Object.fromEntries(Object.entries(HANDS.attack).map(([atk, h]) => [atk, Object.fromEntries(Object.entries(HANDS.defense).map(([def, g]) => [def, janken(h, g)]))]));
export const STOPS = { pack: 'scrum', tackle: 'run', kickwatch: 'kick' };   // それぞれの守りが止める攻撃
export const EDGE = {
  '1': { cpuTime: 1.3, limit: 1.15, gainMe: 1.3, gainCpu: .7 },
  '0': { cpuTime: 1, limit: 1, gainMe: 1, gainCpu: 1 },
  '-1': { cpuTime: .8, limit: .85, gainMe: .7, gainCpu: 1.3 },
};
export const TACTIC_NUM = { scrumGain: [14, 22], setScrumGain: [2, 5], touchGain: [20, 30], touchFail: [5, 10], penWithin: 40, kickGain: [15, 22], kickFail: [4, 10], goalWithin: 35, cpuRunGain: [16, 26], cpuKickGain: [15, 22] };
/* ランニング攻撃の問題数：1問で dashPerQ m 進むので、トライラインまでの距離 ÷ dashPerQ（切り上げ） */
export const dashNeedFor = (m, cfg = CONFIG) => Math.max(cfg.dashMin, Math.min(cfg.dashMax, Math.ceil(toLine(m) / cfg.dashPerQ)));
/* ゴールキックの問題数：近いほど少ない（kickSteps） */
export const kickNeedFor = (m, cfg = CONFIG) => 1 + cfg.kickSteps.filter(s => toLine(m) > s).length;
/* 風を決める：s … 強さ（0〜3）、dir … 吹く向き（キッカーから見て 1 右へ・-1 左へ） */
export function rollWind(rng = Math.random, cfg = CONFIG) {
  const o = cfg.wind.odds, sum = o.reduce((a, b) => a + b, 0);
  let r = rng() * sum, s = 0;
  while (s < o.length - 1 && (r -= o[s]) >= 0) s++;
  return { s, dir: rng() < .5 ? -1 : 1 };
}
/* 風で外れる確率：far … ゴールポストまでの距離（m）。遠いほど流されやすい（15m で miss のとおり。0.7〜1.6 倍） */
export const windMiss = (w, far, cfg = CONFIG) => cfg.wind.miss[w.s] * Math.max(.7, Math.min(1.6, .4 + far / 25));
/* あなたから見た有利・不利（-1・0・1）。atk・def は作戦の名前、mine は「あなたが攻撃」 */
export const edgeOf = (atk, def, mine) => (mine ? 1 : -1) * MATCHUP[atk][def];
/* 相手（ライオン）の正解のしかたを有利・不利で変える（答えるまでの秒数だけ） */
export const cpuProf = (prof, edge) => ({ ...prof, min: prof.min * EDGE[edge].cpuTime, max: prof.max * EDGE[edge].cpuTime });

/* キックの成功率（0〜1）：sp … 答えの速さ（1問ごとに 1−答えた秒÷持ち時間。速いほど 1 に近い）の配列。w … 風。far … ゴールポストまでの m。
   速いほど高く、風が強いほど・遠いほど低い。まちがえたら（この関数の前で）失敗 */
export function kickRate(sp, w, far, cfg = CONFIG) {
  const k = cfg.kickRate, avg = sp.length ? sp.reduce((a, b) => a + Math.max(0, Math.min(1, b)), 0) / sp.length : 0;
  const base = k.base + k.speed * avg, windF = Math.max(k.windFloor, 1 - (w ? windMiss(w, far, cfg) : 0) * k.wind), farF = 1 - Math.max(0, far - k.farFrom) * k.far;
  return Math.max(k.min, Math.min(k.max, base * windF * farF));
}
/* 答えの速さ（0〜1） */
export const speedOf = (time, limit) => Math.max(0, Math.min(1, 1 - time / limit));
/* アクシデントが起きるか：null か 'defFoul'・'atkFoul'・'knock' */
export function rollIncident(rng = Math.random, cfg = CONFIG) {
  if (rng() >= cfg.incident.rate) return null;
  const o = cfg.incident.odds, sum = Object.values(o).reduce((a, b) => a + b, 0);
  let r = rng() * sum;
  for (const [k, v] of Object.entries(o)) if ((r -= v) < 0) return k;
  return 'knock';
}
/* ライオンの攻撃の作戦：ゴールに近いほどスクラム・ランニング、遠いほどキック。
   あなたがよく使う守り（2回目から）が止める攻撃は選びにくい。同じ作戦は続きにくい */
export function cpuAttack(m, rng = Math.random, read = { from: 2, k: 1 }) {
  const d = toLine(m), w = d <= TACTIC_NUM.goalWithin ? { scrum: 40, run: 35, kick: 25 } : d > 60 ? { scrum: 25, run: 30, kick: 45 } : { scrum: 35, run: 40, kick: 25 };
  const top = Object.entries(m.tac?.myDef || {}).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= read.from) {
    w[STOPS[top[0]]] *= Math.pow(.35, read.k);   // よく使う守りに止められる攻撃は選ばない
    if (read.k > 1) Object.keys(w).forEach(a => { if (MATCHUP[a][top[0]] > 0) w[a] += 25 * (read.k - 1); });   // その守りに勝つ攻撃を選ぶ
  }
  return weighted(w, m.tac?.cpuAtk, rng);
}
/* ライオンの守りの作戦：あなたがよく使う攻撃（2回目から）を止める守りを選びやすい。同じ作戦は続きにくい */
export function cpuDefense(m, rng = Math.random, read = { from: 2, k: 1 }) {
  const top = Object.entries(m.tac?.myAtk || {}).sort((a, b) => b[1] - a[1])[0];
  const w = { pack: 30, tackle: 30, kickwatch: 30 };
  if (top && top[1] >= read.from) Object.keys(w).forEach(k => { if (STOPS[k] === top[0]) w[k] += 40 * read.k; });
  return weighted(w, m.tac?.cpuDef, rng);
}
function weighted(w, last, rng) {
  const ww = { ...w }; if (last && ww[last]) ww[last] *= .4;
  const total = Object.values(ww).reduce((a, b) => a + b, 0); let r = rng() * total;
  for (const [k, v] of Object.entries(ww)) if ((r -= v) < 0) return k;
  return Object.keys(ww)[0];
}
/* 作戦を選んだ記録（ライオンがあなたの傾向を読むのに使う） */
export function noteTactics(m, { myAtk, cpuDef, cpuAtk, myDef }) {
  m.tac = m.tac || { myAtk: {}, myDef: {} };
  if (myAtk) m.tac.myAtk[myAtk] = (m.tac.myAtk[myAtk] || 0) + 1;
  if (myDef) m.tac.myDef[myDef] = (m.tac.myDef[myDef] || 0) + 1;
  if (cpuDef) m.tac.cpuDef = cpuDef; if (cpuAtk) m.tac.cpuAtk = cpuAtk;
}

/* 勝敗（あなたから見て）：'win' | 'lose' | 'draw' */
export function outcome(m) { return m.score[0] > m.score[1] ? 'win' : m.score[0] < m.score[1] ? 'lose' : 'draw'; }

/* 出題の山：歌をよく混ぜて順に出す。使い切ったら混ぜ直す。同じ歌が続けて出ないようにする（かるたベースボールと同じ） */
export function makeDeck(nums, rng = Math.random) {
  let pool = [], last = null;
  const due = [];   // もう一度出す歌 { n, k（あと何問で出すか） }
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
