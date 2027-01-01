/* ============================================================
   決まり字弓矢 - kimariji-yumiya.js
   ロボットとの対戦。お題の取り札（下の句の札）が奥から一瞬だけ現れるので、それを覚え、
   落ちてくる「決まり字の札」の中から、その歌の上の句の決まり字を弓矢で射抜く。
   - プレイヤーの弓は左下、ロボットの弓は右下。先に正しい札を射抜いた方がその札を取る。
   - 命は4機ずつ。違う札に矢が当たると射た側が、相手に先に札を取られると取られた側が1機失う。
     先に4機失った方の負け。
   - 矢はねらった向きに飛ぶ。飛んでいる間も札は落ちるので、少し先をねらう。
     プレイヤーの矢は、飛んでいる間に ← → キー（スマホ・タブレットは傾き）で左右に曲げられる。
   - どちらも札を速く落とせる（どちらかが押している間、すべての札が速く落ちる）。
     相手の矢が飛んでいる間に速くすると、ねらいを外させることができる。ロボットも使ってくる。
   - 難易度が上がると、ロボットが強くなり、出だしが同じまぎらわしい決まり字の札が混ざる。
   - 上の句モード（スタート画面の「お題」）では、お題が上の句、落ちてくる札が取り札になる（odaiMode）。
   - 1本も外さずに勝つと「百発百中」。決着すると、勝てば喜ぶ猫、負ければ悲しむ猫が出る（karuta-taisen.html と同じ）。
   落ちる札・早送り・取り札の出し方・クリア後の一覧・花火・効果音は
   だんごゲーム（js/kaminoku-dango.js）のしくみを流用している。見た目の土台は css/dango-jokotoba.css、
   このゲームだけの見た目（弓・矢・命など）は css/kimariji-yumiya.css。
   PixiJS 7 + GSAP 3 を使用
   ============================================================ */

// ============================================================
// ビューポート高さの実測同期（iOS Safari の dvh のずれ対策。だんごゲームと同じ）
// ============================================================
function syncViewportHeight() {
  const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  document.documentElement.style.setProperty('--vh100', h + 'px');
}
syncViewportHeight();
window.addEventListener('resize', syncViewportHeight);
window.addEventListener('orientationchange', syncViewportHeight);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', syncViewportHeight);
  window.visualViewport.addEventListener('scroll', syncViewportHeight);
}

// ============================================================
// 定数
// ============================================================
let CARD_WIDTH = 56;

// laneCount：同時に落ちる札のおよその枚数。similar：まぎらわしい札（出だしが同じ決まり字）を混ぜる割合
// guide：プレイヤーのねらいの補助線の長さ（px。'full' は画面の端まで、0 は出さない）
const DIFFICULTIES = {
  easy:   { laneCount: 2, fallMax: 15, fallMin: 12, similar: 0,    guide: 'full' },
  normal: { laneCount: 3, fallMax: 13, fallMin: 10, similar: 0.45, guide: 140 },
  hard:   { laneCount: 4, fallMax: 11, fallMin: 8,  similar: 0.8,  guide: 0 },
};

// ロボットの強さ（難易度別）
//   react：取り札が出きってから射るまでの秒数（この範囲でランダム）
//   mistake：その歌で、違う札（まぎらわしい札を選びやすい）をねらってしまう確率
//   aimError：ねらいのぶれ（度。±この範囲）
//   retry：外したあと、次に射るまでの秒数
//   fastChance：早送りを使う積極さ（0〜1）
//   pathCheck：矢の通り道にほかの札があるときは射るのを待つ
const CPU_LEVELS = {
  easy:   { react: [3.0, 4.5], mistake: 0.30, aimError: 4.0, retry: [1.2, 2.0], fastChance: 0.15, pathCheck: false },
  normal: { react: [1.8, 3.0], mistake: 0.18, aimError: 2.0, retry: [0.8, 1.4], fastChance: 0.35, pathCheck: true },
  hard:   { react: [1.0, 1.8], mistake: 0.08, aimError: 0.8, retry: [0.5, 0.9], fastChance: 0.55, pathCheck: true },
};

const LIVES = 4;            // 命の数
const FALL_SPEED_UP = 1.2;  // 札の落ちる速さの倍率（fallMin/fallMax をこの値で割る）
const CARD_COUNT_UP = 1.2;  // 同時に落ちている札の枚数の倍率（平均）
const ARROW_SPEED = 1100;   // 矢の速さ(px/秒)。飛んでいる間も札は落ちるので、遠い札ほど少し下をねらう
const RELOAD_MS = 350;      // 次の矢を射られるまでの時間
const WRONG_LOCK_MS = 600;  // 違う札を射たあと、射られない時間
const AIM_LIMIT = 80;       // ねらえる角度（真上から左右に何度まで）
const AIM_KEY_SPEED = 2.4;  // ← → キーでねらいを動かす速さ(度/フレーム)
const ARROW_CURVE_RATE = 160;  // プレイヤーの矢が曲がるいちばん速い速さ(度/秒)。← → キーはこの速さ
const TILT_CURVE_FULL = 30;    // 傾き：射たときの弓の向きからこの角度(度。弓の向き)ずれると、いちばん強く曲がる
const ARROW_ANGLE_LIMIT = 110; // 曲げられるのは真上から左右にこの角度まで（下向きには戻らない）

// 短冊のフォントサイズ・縦の余白（css/dango-jokotoba.css の .card / .card-text と対応）
const CARD_FONT_TABLE = { pc: 22, base: 17, mobile: 15 };
const CARD_CHROME_TABLE = { pc: 30, base: 26, mobile: 20 };

function getSizeTier() {
  if (window.innerWidth > 1000) return 'pc';
  if (window.innerWidth > 600) return 'base';
  return 'mobile';
}

function getCardHeight(text) {
  const tier = getSizeTier();
  const textHeight = [...text].length * CARD_FONT_TABLE[tier] * 1.3;
  return Math.max(CARD_WIDTH, Math.ceil(textHeight + CARD_CHROME_TABLE[tier]));
}

function initCardSize() {
  if (window.innerWidth > 1000) CARD_WIDTH = 70;
  else if (window.innerWidth > 600) CARD_WIDTH = 56;
  else CARD_WIDTH = 44;
}

function getGameSection() { return document.getElementById('game-section'); }
function getGameWidth()   { return getGameSection().clientWidth; }
function getGameHeight()  { return getGameSection().clientHeight; }

function getGameArea() {
  const w = Math.min(900, getGameWidth());
  return { left: (getGameWidth() - w) / 2, width: w };
}

function isEnPage() { return document.documentElement.lang === 'en'; }
function rand(min, max) { return min + Math.random() * (max - min); }

// ============================================================
// ゲーム状態
// ============================================================
let allPoems = [];
let activePoems = []; // 「出す札」でチェックした札だけ（startGame で決める）
let decoyPoems = [];  // ハズレの札にする歌（ふつうは activePoems。苦手札だけのときは100首全部）
let gameInitialized = false;

function makeShooter() {
  return { lives: LIVES, taken: 0, shots: 0, hits: 0, lockedUntil: 0, aimAngle: 0 };
}

const state = {
  difficulty: 'normal',
  cards: [],
  poemQueue: [],
  currentPoem: null,
  awaiting: false,      // 札が取られてから次の歌が出るまでの間（どちらも射られない）
  running: false,
  pixiApp: null,
  aimLeft: false,
  aimRight: false,
  arrows: [],
  you: makeShooter(),
  cpu: makeShooter(),
  completedPoems: [],   // { poem, by: 'you' | 'cpu' }
};

// ロボットの考え
const cpuBrain = {
  nextShotAt: 0,     // この時刻（performance.now）になったら射る
  mistake: false,    // この歌で、違う札をねらってしまうか
  fastFrom: 0,       // この時刻から
  fastUntil: 0,      // この時刻まで早送りを押している
  nextFastCheck: 0,  // 次に早送りを使うか考える時刻
};

let lastCorrectLane = null;

// ============================================================
// 難易度設定
// ============================================================
function setDifficulty(diff) {
  state.difficulty = diff;
  document.querySelectorAll('.diff-btn').forEach(b => {
    b.classList.toggle('selected', b.dataset.diff === diff);
  });
}

// ============================================================
// 取り札のお題（だんごゲームの取り札モードと同じ）
// ------------------------------------------------------------
// 歌が変わるたびに、取り札が奥から手前へゆらゆらと飛んできて中央に大きく出て、すっと消える。
// プレイヤーは札を覚えて遊ぶ。右上の「札を表示」でもう一度見られる。
// ============================================================
// 取り札の表：karuta-taisen.html のゲーム中の札（3D版 js/karuta-taisen-3d.js の makeFaceTexture）と同じ寸法・計算で描く
// （決まり字花火 js/kimariji-hanabi.js の cardFaceHtml と同じ。見た目は css/kimariji-yumiya.css の .kf-*）。
// 312×438 の札の上に、緑のふち（15）・紙・3行の文字（右の行から。Kaisei HarunoUmi）・左下の歌番号の正方形を置き、札の幅に縮める。
//   文字：1マス cell ＝（438 − ふち×2 − 26 − 歌番号の分）÷ 5、字の大きさ fs ＝ cell × 0.9。5文字の行は1マスずつ。
//   6文字以上の行は平体（縦に 0.86 倍）をかけて字送りを詰め、1文字目の上端と最後の文字の下端を5文字の行とそろえる。
//   歌番号：PC 表示（幅 768px 以上）は正方形を小さめにする（3D版と同じ）。
const FACE = { w: 312, h: 438, m: 15 };
const FACE_NUM = { sp: { size: 34, font: 22 }, pc: { size: 26, font: 15 }, gap: 5 };
function faceHeight(width) { return Math.round(width * FACE.h / FACE.w); }

function fudaFaceHtml(poem, width) {
  const { w: cw, h: ch, m } = FACE;
  const nb = FACE_NUM[window.innerWidth >= 768 ? 'pc' : 'sp'];
  const numOff = !!window.CardNumber && !window.CardNumber.on();   // 「札に歌番号を表示：なし」：歌番号の場所を空けず、文字を大きくする
  const cell = (ch - m * 2 - 26 - (numOff ? 0 : nb.size + 4)) / 5, fs = cell * 0.9;
  const colW = (cw - m * 2 - 16) / 3;
  let lines = poem.toriLines;
  if (lines.length !== 3) {
    const all = Array.from(lines.join(''));
    lines = [all.slice(0, 5), all.slice(5, 10), all.slice(10)].map(a => a.join(''));
  }
  let chars = '';
  lines.forEach((line, li) => {
    const x = cw - m - 8 - colW * (li + 0.5);                              // 右から左へ
    const list = Array.from(line), n = list.length;
    const flat = n > 5 ? 0.86 : 1;
    const y0 = m + 13 + cell * 0.5 - fs * (1 - flat) / 2;                    // 1文字目の中心
    const pitch = n > 5 ? (cell * 4 + fs * (1 - flat)) / (n - 1) : cell;
    list.forEach((chr, ci) => {
      chars += '<span class="kf-ch" style="left:' + x.toFixed(1) + 'px;top:' + (y0 + pitch * ci).toFixed(1) + 'px;font-size:' + fs.toFixed(1)
        + 'px;transform:translate(-50%,-50%) scaleY(' + flat + ')">' + escapeHtml(chr) + '</span>';
    });
  });
  // 歌番号（3けたの 100 は正方形に収まるよう字を縮める）
  const num = String(poem.id);
  const numFont = num.length > 2 ? nb.font * 0.74 : nb.font;
  const box = numOff ? '' : '<span class="kf-num" style="left:' + (m + FACE_NUM.gap) + 'px;top:' + (ch - m - FACE_NUM.gap - nb.size) + 'px;width:' + nb.size
    + 'px;height:' + nb.size + 'px;font-size:' + numFont.toFixed(1) + 'px">' + num + '</span>';
  return '<div class="kf-face" style="transform:scale(' + (width / cw).toFixed(4) + ')"><div class="kf-paper"></div>' + chars + box + '</div>';
}

// お題の取り札の幅（px。高さは 312:438。css の #odai-fuda.face）
const ODAI_FACE_WIDTH = { pc: 142, base: 122, mobile: 104 };   // 前（124 / 106 / 90）の約1.15倍

const FUDA_SHOW_SECONDS = { easy: 2.6, normal: 1.8, hard: 1.2 };
const FUDA_START = 0.3; // 取り札が飛んでき始めるまでの秒数
const FUDA_FLY = 0.9;   // 奥から手前まで来る秒数
let fudaTimeline = null;

function hideFudaPrompt() {
  const el = document.getElementById('odai-fuda');
  if (!el) return;
  if (fudaTimeline) { fudaTimeline.kill(); fudaTimeline = null; }
  el.classList.add('hidden');
}

function showFudaPrompt(poem, again = false) {
  const el = document.getElementById('odai-fuda');
  if (!el || !poem || !poem.torifuda) return;
  let stage = document.getElementById('fuda-stage');
  if (!stage) {
    stage = document.createElement('div');
    stage.id = 'fuda-stage';
    getGameSection().appendChild(stage);
    stage.appendChild(el);
  }
  hideFudaPrompt();
  const num = String(poem.id);
  // 上の句モードは、上の句（漢字・ふりがな付き。読み札のように）を出す（css の #odai-fuda.yomi。左下に歌番号の .odai-num）。
  // ふつうは取り札（karuta-taisen.html の札と同じ。fudaFaceHtml。css の #odai-fuda.face）
  const kami = isKamiMode() && poem.kaminoku;
  el.classList.toggle('yomi', !!kami);
  el.classList.toggle('face', !kami);
  if (kami) {
    el.style.width = el.style.height = '';
    el.innerHTML = '<p>' + poem.kaminoku + '</p>'
      + '<span class="odai-num' + (num.length > 2 ? ' num3' : '') + '">' + num + '</span>';
  } else {
    const w = ODAI_FACE_WIDTH[getSizeTier()];
    el.style.width = w + 'px';
    el.style.height = faceHeight(w) + 'px';
    el.innerHTML = fudaFaceHtml(poem, w);
  }
  el.classList.remove('hidden');
  const hold = FUDA_SHOW_SECONDS[state.difficulty] || FUDA_SHOW_SECONDS.normal;
  const start = again ? 0 : FUDA_START;
  const fly = again ? 0.6 : FUDA_FLY;
  fudaTimeline = gsap.timeline()
    .set(el, { transformPerspective: 900, z: -1400, scale: 1.5, opacity: 0,
               rotationX: 30, rotationY: -55, rotationZ: -6, filter: 'blur(0px)' })
    .to(el, { z: 0, opacity: 1, duration: fly, ease: 'power3.out' }, start)
    .to(el, {
      keyframes: {
        rotationY: [-55, 24, -11, 4, 0],
        rotationX: [30, -8, 3, 0],
        rotationZ: [-6, 3, -1, 0],
        easeEach: 'sine.inOut',
      },
      duration: fly + 0.5,
      ease: 'none',
    }, start)
    .call(() => playSound('fuda'), null, start)
    .to(el, { scale: 1.65, opacity: 0, filter: 'blur(4px)', duration: 0.45, ease: 'power1.in' }, start + fly + hold)
    .add(() => {
      el.classList.add('hidden');
      gsap.set(el, { clearProps: 'filter' });
      fudaTimeline = null;
    });
}

// ゲーム画面の中のボタンは、押しても矢を射る操作にならないよう、イベントを外へ伝えない
function setupFudaShowButton() {
  const btn = document.getElementById('fuda-show-btn');
  if (!btn) return;
  ['touchstart', 'touchmove', 'touchend'].forEach(type => btn.addEventListener(type, e => e.stopPropagation(), { passive: true }));
  btn.addEventListener('mousedown', e => e.preventDefault());
  btn.addEventListener('mousemove', e => e.stopPropagation());
  btn.addEventListener('click', e => {
    e.stopPropagation();
    unlockSounds();
    if (state.running && state.currentPoem) showFudaPrompt(state.currentPoem, true);
  });
}

// ============================================================
// 傾きでねらう（スマホ・タブレット）
// ------------------------------------------------------------
// スマホ・タブレットのねらいは傾きだけ。端末を左右に傾けると弓の向きが変わり、画面のどこをタップしても今の向きで射る。
// iPhone/iPad は「はじめる」を押したときに傾きセンサーの許可を求める。
// 許可されなかったときや、傾きが取れない端末では、遊べなくならないよう、タップした所へ射るねらい方に自動で切り替わる。
// ============================================================
const TILT_GAIN = 2;        // 端末の傾き1度で、弓を何度回すか（40度傾けると端の80度）
const TILT_SMOOTH = 12;     // 弓が傾きに追いつく速さ（大きいほどすばやく、小さいほどなめらか）
const TILT_WAIT_MS = 1500;  // 傾きが届くのをこの時間待ち、来なければタッチに戻す
let tiltReady = false;      // 傾きが実際に届いている
let tiltTarget = null;      // 傾きから決めた弓の向き（度）
let tiltListening = false;
let tiltCheckTimer = 0;

function isTouchDevice() {
  return window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches;
}

// 傾きでねらっているか（タッチ端末で、傾きが届いている）
function isTiltAiming() {
  return tiltReady && isTouchDevice();
}

// 「左右の傾き」（右に傾けるとプラス。度）を取り出す
// ------------------------------------------------------------
// 以前は screen.orientation.angle（画面の向き）で γ と β を使い分けていたが、タブレットによっては
// この角度が実際の向きと90度ずれて届き、縦持ちで右・横持ちで左に振り切れていた。また横持ちで画面を
// 立て気味にすると β が ±180 に飛んでいた。
// そこで、β・γ から「上向き」（重力の逆）を端末の座標で求め、画面と同じ平面の中で上がどちらを向いて
// いるかの角度（ハンドルを回すような傾き）を使う。どの向きで持っていても、時計回りに回すと増える。
// 「まっすぐ」の向きは、ゲーム開始時と画面を回したときの持ち方を、近い90度の向きにそろえて決める
// （画面の向きの報告には頼らない）。
let tiltNeutral = null; // まっすぐのときの角度（0・±90・180 のどれか）。null なら次の値で決める
const TILT_FLAT_MAG = 0.5; // 端末をこれより寝かせると（約30度未満）、傾きを弱めに受け取る（平置きでは向きが定まらないため）

function resetTiltNeutral() { tiltNeutral = null; }
window.addEventListener('orientationchange', resetTiltNeutral);
window.addEventListener('resize', resetTiltNeutral);

function getRollFromOrientation(e) {
  if (e.gamma == null || e.beta == null) return null;
  const b = e.beta * Math.PI / 180;
  const g = e.gamma * Math.PI / 180;
  // 端末の座標（x：右、y：上）での「上向き」の成分（回転 Z-X'-Y'' から）
  const ux = -Math.sin(g) * Math.cos(b);
  const uy = Math.sin(b);
  const mag = Math.hypot(ux, uy); // 0：平置き、1：画面がまっすぐ立っている
  if (mag < 0.08) return 0;       // ほぼ平置き：向きが定まらないので、まっすぐ扱い
  const phi = Math.atan2(-ux, uy) * 180 / Math.PI;
  if (tiltNeutral == null) tiltNeutral = Math.round(phi / 90) * 90;
  let roll = phi - tiltNeutral;
  roll = ((roll + 540) % 360) - 180;
  return roll * Math.min(1, mag / TILT_FLAT_MAG);
}

function onDeviceOrientation(e) {
  const roll = getRollFromOrientation(e);
  if (roll == null) return;
  tiltReady = true;
  tiltTarget = Math.max(-AIM_LIMIT, Math.min(AIM_LIMIT, roll * TILT_GAIN));
}

// 「はじめる」を押したときに呼ぶ（iPhone/iPad の許可ダイアログは、押した直後にしか出せない）
function startTiltIfNeeded() {
  if (!isTouchDevice() || !window.DeviceOrientationEvent) return;
  resetTiltNeutral(); // 今の持ち方を「まっすぐ」にする
  const listen = () => {
    if (!tiltListening) {
      window.addEventListener('deviceorientation', onDeviceOrientation);
      tiltListening = true;
    }
    clearTimeout(tiltCheckTimer);
    tiltCheckTimer = setTimeout(() => {
      if (!tiltReady && state.running) showTiltFallbackNotice();
    }, TILT_WAIT_MS);
  };
  if (typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission()
      .then(res => { if (res === 'granted') listen(); else showTiltFallbackNotice(); })
      .catch(() => showTiltFallbackNotice());
  } else {
    listen();
  }
}

function showTiltFallbackNotice() {
  if (!state.running) return;
  const w = getGameWidth();
  showHitPop(w / 2, getGameHeight() * 0.55,
    isEnPage() ? 'Tap to aim!' : 'タップでねらいます！', 'you', true);
}

// 毎フレーム：弓を傾きの向きへなめらかに近づける
function updateTiltAim(dt) {
  if (!isTiltAiming() || tiltTarget == null) return;
  const cur = state.you.aimAngle;
  setAim('you', cur + (tiltTarget - cur) * Math.min(1, dt * TILT_SMOOTH));
}

// ============================================================
// 起動
// ============================================================
async function init() {
  initCardSize();

  const [rawPoems, hyakunin] = await Promise.all([
    fetch('js/kaminoku.json?20261024-03').then(r => r.json()),
    loadHyakunin(),
  ]);
  allPoems = rawPoems
    .map(poem => {
      const h = hyakunin[String(poem.id)];
      if (!h || !h.kimariji || !h.torihuda) return null;
      return {
        id: poem.id,
        poet: poem.poet,
        phrases: poem.phrases,
        kimariji: h.kimariji,   // 落ちてくる札の文字（ひらがな）
        torifuda: h.torihuda,   // お題の取り札「わかころも<br>てはつゆに<br>ぬれつつ」
        toriText: h.torihuda.replace(/<[^>]+>/g, ''), // 取り札の文字だけ（上の句モードのまぎらわしい札選び・ヒント用）
        toriLines: h.torihuda.split(/<br\s*\/?>/i).map(t => t.replace(/<[^>]+>/g, '').trim()).filter(Boolean), // 取り札の3行（fudaFaceHtml）
        kaminoku: h.first || '', // 上の句（漢字・ふりがな付き。上の句モードのお題）
        sound: (h.yomi || '').replace(/[\s　]/g, ''), // 読みの音（「出す札」の分類用。44番は「おう…」）
        color: h.color,         // 五色百人一首の色（青・ピンク・黄・緑・橙。「出題する札」の分類用）
      };
    })
    .filter(Boolean);
  classifyPoems();
  updateFilterCounts();
  // 苦手札の数はゲームのたびに変わるので、プルダウンを開くときにも数え直す
  document.getElementById('kimariji-select').addEventListener('focus', updateFilterCounts);

  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', () => setDifficulty(btn.dataset.diff));
  });

  document.getElementById('start-btn').addEventListener('click', () => {
    unlockSounds();
    startTiltIfNeeded();
    startGame();
  });

  setupInput();
  setupFudaShowButton();
  setupCurveButtons();
  setupOdaiModeButtons();
}

// ============================================================
// お題の出し方（スタート画面の「お題」。この端末に覚えておく）
// ------------------------------------------------------------
// 'tori'：取り札（下の句の札）を見て、落ちてくる決まり字の札を射る（もとからの遊び方）
// 'kami'：上の句を見て、落ちてくる取り札を射る（本番のかるたと同じ向き。上の句モード）
// ============================================================
const ODAI_MODE_KEY = 'kimariji_yumiya_mode';
let odaiMode = 'tori';
const ODAI_LABEL = {
  tori: { ja: 'お題（取り札）', en: 'Prompt (Torifuda)' },
  kami: { ja: 'お題（上の句）', en: 'Prompt (Upper Verse)' },
};
// スタート画面の見出しの下の一文（.start-lead）。モードを切り替えると書き換える
const START_LEAD = {
  tori: { ja: 'ロボットより先に決まり字を射抜こう！', en: 'Shoot the kimariji before the robot does!' },
  kami: { ja: 'ロボットより先に取り札を射抜こう！', en: 'Shoot the torifuda before the robot does!' },
};

function setOdaiMode(mode, store) {
  odaiMode = mode === 'kami' ? 'kami' : 'tori';
  document.querySelectorAll('.odai-mode-btn').forEach(b => {
    b.classList.toggle('selected', b.dataset.mode === odaiMode);
  });
  const lead = document.querySelector('.start-lead');
  if (lead) lead.textContent = START_LEAD[odaiMode][isEnPage() ? 'en' : 'ja'];
  if (store) { try { localStorage.setItem(ODAI_MODE_KEY, odaiMode); } catch (e) { } }
}

function setupOdaiModeButtons() {
  document.querySelectorAll('.odai-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => setOdaiMode(btn.dataset.mode, true));
  });
  try { if (localStorage.getItem(ODAI_MODE_KEY) === 'kami') setOdaiMode('kami', false); } catch (e) { }
}

function isKamiMode() { return odaiMode === 'kami'; }

// 落ちてくる札の文字（まぎらわしい札を選ぶときの比べ方にも使う）：ふつうは決まり字、上の句モードは取り札
function cardKey(poem) { return isKamiMode() ? poem.toriText : poem.kimariji; }

// 上の句モードの落ちてくる取り札の幅（px）。高さは karuta-taisen.html の札と同じ 312:438。
// 札の列の幅より広いと隣と重なるので、列の幅に収める
const TORI_CARD_WIDTH = { pc: 106, base: 88, mobile: 74 };   // 前（92 / 76 / 64）の約1.15倍（列の幅を超えるときは下の getToriCardWidth が縮める）
function getToriCardWidth() {
  const ga = getGameArea();
  return Math.floor(Math.min(TORI_CARD_WIDTH[getSizeTier()], ga.width / getPositionCount() - 4));
}

// ============================================================
// 出す札（「出題する札」のプルダウン：全部・一字決まり〜六字決まり・友札・札の範囲（歌番号の10首ずつ）・五色百人一首の色。どれか1つ）
// ------------------------------------------------------------
// ○字決まり：決まり字（hyakunin.json の kimariji）が○字の札。
// 友札：出だし二字以上（音）が同じ歌がほかにある札（「あさぼらけあ」「あさぼらけう」など）。
// 選んだ札だけが、お題にもハズレの札にも出る。
// ============================================================
function classifyPoems() {
  for (const p of allPoems) {
    p.group = String(p.kimariji.length);
    p.tomo = allPoems.some(o => o !== p && o.sound.slice(0, 2) === p.sound.slice(0, 2));
  }
}

// あなたの苦手札（js/karuta-analysis.js の weakList。このブラウザの記録）の歌番号。「出題する札」の 'weak' に使う。
// 記録はゲームのたびに変わるので、updateFilterCounts のたびに読み直す
let weakSet = new Set();
function refreshWeakSet() {
  const KA = window.KarutaAnalysis;
  weakSet = new Set(KA && KA.weakList ? KA.weakList().map(x => String(x.n)) : []);
}

function matchSet(p, v) {
  if (v === 'weak') return weakSet.has(String(p.id));
  if (v === 'tomo') return p.tomo;
  if (v.startsWith('kima:')) return p.group === v.slice(5);
  if (v.startsWith('color:')) return p.color === v.slice(6);
  const m = /^range:(\d+)-(\d+)$/.exec(v);
  if (m) return p.id >= Number(m[1]) && p.id <= Number(m[2]);
  return true;                                       // '全部'
}

function getSelectedPoems() {
  const sel = document.getElementById('kimariji-select');
  const v = sel ? sel.value : '全部';
  return allPoems.filter(p => matchSet(p, v));
}

// プルダウンの首数を、実際のデータから数えて書き換える（0首の項目は選べなくする。決まり字花火の updateFilterCounts と同じ）
function updateFilterCounts() {
  const sel = document.getElementById('kimariji-select');
  if (!sel) return;
  refreshWeakSet();
  const en = isEnPage();
  for (const opt of sel.options) {
    if (!opt.dataset.label) opt.dataset.label = opt.textContent.replace(/\s*[（(][^（(]*[）)]\s*$/, '');
    const n = allPoems.filter(p => matchSet(p, opt.value)).length;
    opt.textContent = opt.dataset.label + (en ? ' (' + n + (n === 1 ? ' poem)' : ' poems)') : '（' + n + '首）');
    opt.disabled = n === 0;
  }
}

// ============================================================
// 札を速く落とす（早送り）
// プレイヤー：PC は ↓キー、スマホ・タブレットは下にスワイプして指を置いている間。
// ロボット：cpuBrain.fastUntil まで。どちらかが押している間、すべての札が速く落ちる。
// ============================================================
const FAST_FALL_RATE = 3;
const SWIPE_DOWN_MIN = 40;
let fastByKey = false;
let fastByTouch = false;
let fastShown = 1; // 札に反映している今の倍率

function isCpuFast() {
  const now = performance.now();
  return state.running && now >= cpuBrain.fastFrom && now < cpuBrain.fastUntil;
}
function getFallRate() { return (fastByKey || fastByTouch || isCpuFast()) ? FAST_FALL_RATE : 1; }

function updateFastFall() {
  const rate = getFallRate();
  fastShown = rate;
  for (const card of state.cards) {
    if (card.state === 'falling' && card.fallTween) {
      gsap.to(card.fallTween, { timeScale: rate, duration: 0.2, overwrite: true });
    }
  }
  const youFast = fastByKey || fastByTouch;
  const cpuFast = isCpuFast();
  const badge = document.getElementById('fast-badge');
  badge.classList.toggle('hidden', rate === 1);
  badge.textContent = (isEnPage() ? '▼▼ Fast' : '▼▼ 高速')
    + (cpuFast && !youFast ? (isEnPage() ? ' (Robot)' : '（ロボット）') : '');
  document.getElementById('bow-area-you').classList.toggle('pressing-fast', youFast);
  document.getElementById('bow-area-cpu').classList.toggle('pressing-fast', cpuFast);
}

function setFastByKey(on) { if (fastByKey !== on) { fastByKey = on; updateFastFall(); } }
function setFastByTouch(on) { if (fastByTouch !== on) { fastByTouch = on; updateFastFall(); } }
function resetFastFall() { fastByKey = false; fastByTouch = false; cpuBrain.fastFrom = cpuBrain.fastUntil = 0; updateFastFall(); }

// ============================================================
// 入力：ねらう・射る（プレイヤー）
// ------------------------------------------------------------
// PC：← → キーでねらい、Space／↑／Enter またはクリックで射る（マウスではねらわない）。
//     ↓ を押している間は札が速く落ちる。
// スマホ・タブレット：傾けてねらい、タップで射る。下にスワイプして指を置いている間は札が速く落ちる。
//     （傾きが取れない端末では、タップした所へ射る）
// ============================================================
let lastTouchAt = 0;

function toSectionPoint(clientX, clientY) {
  const r = getGameSection().getBoundingClientRect();
  return { x: clientX - r.left, y: clientY - r.top };
}

function setupInput() {
  document.addEventListener('keydown', e => {
    if (!state.running) return;
    if (e.key === 'ArrowLeft')  { e.preventDefault(); state.aimLeft  = true; }
    if (e.key === 'ArrowRight') { e.preventDefault(); state.aimRight = true; }
    if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) shoot('you'); }
    if (e.key === 'ArrowDown') { e.preventDefault(); setFastByKey(true); }
  });
  document.addEventListener('keyup', e => {
    if (e.key === 'ArrowLeft')  state.aimLeft  = false;
    if (e.key === 'ArrowRight') state.aimRight = false;
    if (e.key === 'ArrowDown') setFastByKey(false);
  });
  window.addEventListener('blur', () => { setFastByKey(false); state.aimLeft = state.aimRight = false; });

  const section = document.getElementById('game-section');

  // マウス：クリックで今の向きへ射る（マウスではねらわない）。タッチのあとに来る click は無視する
  section.addEventListener('click', () => {
    unlockSounds();
    if (!state.running || Date.now() - lastTouchAt < 800) return;
    shoot('you');
  });

  // タッチ：タップで射る。下にスワイプしたら早送り（そのときは射ない）
  let touchStartX = 0, touchStartY = 0, touchLastX = 0, touchLastY = 0;
  let touchVertical = false; // 下スワイプ（早送り）として扱っている指
  section.addEventListener('touchstart', e => {
    lastTouchAt = Date.now();
    const t = e.touches[0];
    touchStartX = touchLastX = t.clientX;
    touchStartY = touchLastY = t.clientY;
    touchVertical = false;
  }, { passive: true });
  section.addEventListener('touchmove', e => {
    lastTouchAt = Date.now();
    if (!state.running) return;
    const t = e.touches[0];
    touchLastX = t.clientX;
    touchLastY = t.clientY;
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    if (touchVertical) return;
    if (Math.abs(dy) >= SWIPE_DOWN_MIN && Math.abs(dy) > Math.abs(dx) * 1.5) {
      touchVertical = true;
      setFastByTouch(dy > 0);
    }
  }, { passive: true });
  section.addEventListener('touchend', () => {
    lastTouchAt = Date.now();
    unlockSounds();
    setFastByTouch(false);
    if (!state.running || touchVertical) return;
    // 傾きでねらっているときは、どこをタップしても今の弓の向きで射る（傾きが取れない端末だけ、タップした所へ）
    if (!isTiltAiming()) {
      const p = toSectionPoint(touchLastX, touchLastY);
      aimAt('you', p.x, p.y);
    }
    shoot('you');
  });
  section.addEventListener('touchcancel', () => setFastByTouch(false));
}

// ============================================================
// 弓（who：'you' はプレイヤー（左下）、'cpu' はロボット（右下））
// ============================================================
// 弓の握り（矢が出る点）の位置（#game-section 内の座標）
function getBowPivot(who) {
  const pivot = document.getElementById('bow-pivot-' + who);
  const r = pivot.getBoundingClientRect();
  const s = getGameSection().getBoundingClientRect();
  return { x: r.left + r.width / 2 - s.left, y: r.top + r.height / 2 - s.top };
}

function angleTo(who, x, y) {
  const p = getBowPivot(who);
  return Math.atan2(x - p.x, -(y - p.y)) * 180 / Math.PI;
}

function aimAt(who, x, y) {
  const p = getBowPivot(who);
  if (y - p.y > -10) return; // 弓より下はねらわない
  setAim(who, angleTo(who, x, y));
}

function setAim(who, angle) {
  state[who].aimAngle = Math.max(-AIM_LIMIT, Math.min(AIM_LIMIT, angle));
  gsap.set('#bow-' + who, { rotation: state[who].aimAngle });
}

function canShoot(who) {
  return state.running && !state.awaiting && state[who].lives > 0 && Date.now() >= state[who].lockedUntil;
}

function updateBowReady() {
  ['you', 'cpu'].forEach(who => {
    document.getElementById('bow-' + who).classList.toggle('drawn', canShoot(who));
  });
}

// ねらいの補助線（やさしい：画面の端まで、ふつう：短く、むずかしい：なし）
function updateAimGuide() {
  const guide = document.getElementById('aim-guide');
  const len = DIFFICULTIES[state.difficulty].guide;
  if (!len) { guide.style.display = 'none'; return; }
  guide.style.display = '';
  guide.style.height = (len === 'full' ? Math.hypot(getGameWidth(), getGameHeight()) : len) + 'px';
}

// 命の表示（あなたはパンダ、ロボットはロボットの絵文字を、残りの命の数だけ並べる）
const LIFE_EMOJI = { you: '🐼', cpu: '🤖' };
function updateLivesUI() {
  ['you', 'cpu'].forEach(who => {
    const el = document.getElementById('lives-' + who);
    const n = state[who].lives;
    el.innerHTML = '';
    el.setAttribute('aria-label', (isEnPage() ? 'Lives: ' : '残りの命 ') + n);
    for (let i = 0; i < n; i++) {
      const s = document.createElement('span');
      s.className = 'life';
      s.setAttribute('aria-hidden', 'true');
      s.textContent = LIFE_EMOJI[who];
      el.appendChild(s);
    }
  });
}

function updateTakenUI() {
  document.getElementById('taken-you').textContent = state.you.taken;
  document.getElementById('taken-cpu').textContent = state.cpu.taken;
}

// ============================================================
// 矢
// ============================================================
function shoot(who) {
  if (!canShoot(who)) return false;
  const s = state[who];
  s.lockedUntil = Date.now() + RELOAD_MS;
  s.shots++;
  updateBowReady();
  setTimeout(updateBowReady, RELOAD_MS + 20);
  playShootSound(who === 'cpu' ? 0.7 : 1);

  const p = getBowPivot(who);
  const rad = s.aimAngle * Math.PI / 180;
  const el = document.createElement('div');
  el.className = 'arrow arrow-' + who;
  getGameSection().appendChild(el);
  const arrow = {
    who, el,
    x: p.x, y: p.y,
    vx: Math.sin(rad) * ARROW_SPEED,
    vy: -Math.cos(rad) * ARROW_SPEED,
    angle: s.aimAngle,
    launchAngle: s.aimAngle, // 射たときの弓の向き（傾きで曲げるときの基準）
    flying: true,
  };
  gsap.set(el, { x: arrow.x, y: arrow.y, xPercent: -50, rotation: arrow.angle, transformOrigin: '50% 0%' });
  state.arrows.push(arrow);
  gsap.fromTo('#bow-body-' + who, { y: 6 }, { y: 0, duration: 0.25, ease: 'back.out(3)' });

  if (who === 'you') cpuReactToPlayerShot();
  return true;
}

// 射た矢を曲げるか（スタート画面の「射た矢を曲げる」。この端末に覚えておく）
const CURVE_KEY = 'kimariji_yumiya_curve';
let curveEnabled = true;

function setCurveEnabled(on, store) {
  curveEnabled = on;
  document.querySelectorAll('.curve-btn').forEach(b => {
    b.classList.toggle('selected', (b.dataset.curve === 'on') === on);
  });
  if (store) { try { localStorage.setItem(CURVE_KEY, on ? 'on' : 'off'); } catch (e) { } }
}

function setupCurveButtons() {
  document.querySelectorAll('.curve-btn').forEach(btn => {
    btn.addEventListener('click', () => setCurveEnabled(btn.dataset.curve === 'on', true));
  });
  try { if (localStorage.getItem(CURVE_KEY) === 'off') setCurveEnabled(false, false); } catch (e) { }
}

// プレイヤーの矢を曲げる速さ（度/秒。右へ曲がるとプラス）
// PC：← → キーを押している間、一定の速さで。
// スマホ・タブレット：射たときの弓の向きより傾けた分だけ（そのままの傾きなら、まっすぐ飛ぶ）。
function getArrowCurve(arrow) {
  if (arrow.who !== 'you' || !curveEnabled) return 0;
  if (isTiltAiming() && tiltTarget != null) {
    const r = (tiltTarget - arrow.launchAngle) / TILT_CURVE_FULL;
    return Math.max(-1, Math.min(1, r)) * ARROW_CURVE_RATE;
  }
  if (state.aimLeft !== state.aimRight) return (state.aimRight ? 1 : -1) * ARROW_CURVE_RATE;
  return 0;
}

// 毎フレーム：矢を進め、札に当たったか調べる
function moveArrows(dt) {
  const w = getGameWidth();
  const bows = getBowRects();
  for (const arrow of state.arrows) {
    if (!arrow.flying) continue;
    const curve = getArrowCurve(arrow);
    // 1フレームで札を飛び越さないよう、細かく区切って調べる
    const steps = Math.max(1, Math.ceil(ARROW_SPEED * dt / 12));
    for (let i = 0; i < steps && arrow.flying; i++) {
      if (curve) {
        arrow.angle = Math.max(-ARROW_ANGLE_LIMIT, Math.min(ARROW_ANGLE_LIMIT, arrow.angle + curve * dt / steps));
        const rad = arrow.angle * Math.PI / 180;
        arrow.vx = Math.sin(rad) * ARROW_SPEED;
        arrow.vy = -Math.cos(rad) * ARROW_SPEED;
      }
      arrow.x += arrow.vx * dt / steps;
      arrow.y += arrow.vy * dt / steps;
      const card = findCardAt(arrow.x, arrow.y, bows);
      if (card) onArrowHit(arrow, card);
    }
    if (!state.running) return;
    if (!arrow.flying) continue;
    gsap.set(arrow.el, curve ? { x: arrow.x, y: arrow.y, rotation: arrow.angle } : { x: arrow.x, y: arrow.y });
    if (arrow.y < -80 || arrow.x < -80 || arrow.x > w + 80) {
      arrow.flying = false; // 何にも当たらず画面の外へ（命は減らないが、百発百中ではなくなる）
      arrow.el.remove();
    }
  }
  state.arrows = state.arrows.filter(a => a.flying || a.stuck);
  updateRevealSeeThrough();
}

// 射抜いた歌の表示（#poem-reveal）の後ろを矢が飛んでいる間は、表示を半透明にして矢を見えるようにする（css/kimariji-yumiya.css の .see-through）
function updateRevealSeeThrough() {
  const reveal = document.getElementById('poem-reveal');
  const paper = document.getElementById('poem-reveal-paper');
  if (!reveal || !paper) return;
  let behind = false;
  if (!reveal.classList.contains('hidden')) {
    const pr = paper.getBoundingClientRect();
    const sr = getGameSection().getBoundingClientRect();
    const x0 = pr.left - sr.left, y0 = pr.top - sr.top, x1 = x0 + pr.width, y1 = y0 + pr.height;
    behind = state.arrows.some(a => {
      if (!a.flying) return false;
      // 矢の先・真ん中・羽根の3点のどれかが表示の中にあれば、隠れているとみなす
      const len = a.el.offsetHeight || 64;
      const rad = a.angle * Math.PI / 180;
      const dx = -Math.sin(rad) * len, dy = Math.cos(rad) * len;
      return [0, 0.5, 1].some(k => {
        const x = a.x + dx * k, y = a.y + dy * k;
        return x >= x0 && x <= x1 && y >= y0 && y <= y1;
      });
    });
  }
  paper.classList.toggle('see-through', behind);
}

function cardRect(card, ahead = 0) {
  const x = gsap.getProperty(card.el, 'x');
  const y = gsap.getProperty(card.el, 'y') + getCardSpeed(card) * ahead;
  return { x, y, w: card.w || CARD_WIDTH, h: card.height };
}

// 弓（あなた・ロボットの両方）の枠の位置（#game-section 内の座標）。弓に重なっている札には矢が当たらないようにするのに使う
function getBowRects() {
  const s = getGameSection().getBoundingClientRect();
  return ['you', 'cpu'].map(who => {
    const r = document.getElementById('bow-area-' + who).getBoundingClientRect();
    return { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height };
  });
}

// 札が弓の枠に重なっているか（r は cardRect の返す札の位置）
function isOverBow(r, bows) {
  return bows.some(b => r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y);
}

function findCardAt(x, y, bows = getBowRects()) {
  const m = 3;
  for (const card of state.cards) {
    if (card.state !== 'falling') continue;
    const r = cardRect(card);
    if (r.y + r.h < 0) continue; // まだ画面の上に隠れている札には当たらない
    if (isOverBow(r, bows)) continue; // 弓に重なっている札には当たらない（矢はすり抜ける。射たとたんに目の前の札に刺さらないように）
    if (x >= r.x - m && x <= r.x + r.w + m && y >= r.y - m && y <= r.y + r.h + m) return card;
  }
  return null;
}

function onArrowHit(arrow, card) {
  arrow.flying = false;
  arrow.stuck = true;
  card.state = 'resolved';
  card.fallTween.kill();
  if (card.swingTween) card.swingTween.kill();

  // 矢を札に刺したまま一緒に動かすため、札の中へ移す（札の左上からの位置に直す）
  const cx = gsap.getProperty(card.el, 'x');
  const cy = gsap.getProperty(card.el, 'y');
  const rot = gsap.getProperty(card.el, 'rotation');
  card.el.appendChild(arrow.el);
  gsap.set(arrow.el, { x: arrow.x - cx, y: arrow.y - cy, rotation: arrow.angle - rot });

  const correct = state.currentPoem && !state.awaiting && card.poemId === state.currentPoem.id;
  shakeScreen(arrow, correct);
  if (correct) {
    onCorrectHit(arrow.who, card, arrow);
  } else {
    onWrongHit(arrow.who, card, arrow);
  }
}

// 矢が刺さった衝撃で画面を揺らす。最初のひと揺れは矢の飛んできた向きへ押し込み、だんだん小さくなる。
// 自分の矢は大きく、ロボットの矢は小さめ。正しい札を射抜いたときはさらに強く。
// 「視差効果を減らす」設定の端末では揺らさない。
const SHAKE_POWER = { you: { hit: 9, miss: 6 }, cpu: { hit: 5, miss: 3 } };
const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
function shakeScreen(arrow, correct) {
  if (reduceMotion && reduceMotion.matches) return;
  const power = SHAKE_POWER[arrow.who][correct ? 'hit' : 'miss'];
  const rad = arrow.angle * Math.PI / 180;
  const dx = Math.sin(rad), dy = -Math.cos(rad);
  const frames = [{ x: dx * power, y: dy * power }];
  for (let i = 1, p = power * 0.7; i < 6; i++, p *= 0.6) {
    const a = Math.random() * Math.PI * 2;
    frames.push({ x: Math.cos(a) * p, y: Math.sin(a) * p });
  }
  frames.push({ x: 0, y: 0 });
  const el = getGameSection();
  gsap.killTweensOf(el, 'x,y');
  gsap.to(el, {
    keyframes: frames.map(f => ({ ...f, duration: 0.045, ease: 'sine.out' })),
    onComplete: () => gsap.set(el, { clearProps: 'transform' }),
  });
}

// ============================================================
// 正解 — 札を射抜いた
// ============================================================
function onCorrectHit(who, card, arrow) {
  card.el.classList.add(who === 'you' ? 'correct-flash' : 'cpu-flash');
  const hitX = arrow.x;
  const hitY = arrow.y;
  spawnSmokePuff(hitX, hitY);
  playSound(who === 'you' ? 'hit' : 'cpuHit');
  showHitPop(hitX, hitY, who === 'you'
    ? (isEnPage() ? 'Got it!' : '取った！')
    : (isEnPage() ? 'Robot got it!' : 'ロボットが取った！'), who);

  state[who].taken++;
  state[who].hits++;
  updateTakenUI();
  state.awaiting = true;
  updateBowReady();
  state.completedPoems.push({ poem: state.currentPoem, by: who });
  hideFudaPrompt();

  gsap.to(card.el, { scale: 1.25, duration: 0.18, ease: 'power2.out' });
  gsap.to(card.el, {
    opacity: 0, y: '-=30', duration: 0.5, delay: 0.45, ease: 'power1.in',
    onComplete: () => {
      card.el.remove();
      state.cards = state.cards.filter(c => c !== card);
      state.arrows = state.arrows.filter(a => a !== arrow);
    },
  });

  // 先に取られた側は1機失う（待っているだけでは勝てないように）
  const loser = who === 'you' ? 'cpu' : 'you';
  const dead = loseLife(loser);
  showBowPop(loser, isEnPage() ? 'Taken! −1 life!' : '取られた！ 1機失った！');

  const poem = state.currentPoem;
  setTimeout(() => {
    if (who === 'you') spawnFirework(hitX, hitY, 1.1 + Math.random() * 0.6);
    showPoemReveal(poem, who);
  }, 250);

  if (dead) {
    endGame(who);
    return;
  }
  setTimeout(() => {
    if (!state.running) return;
    pickNextPoem();
  }, 1600);
}

// 1機失う。命がなくなったら true を返す
function loseLife(who) {
  const s = state[who];
  s.lives = Math.max(0, s.lives - 1);
  // 弓をゆらし、失った命の絵文字（右端）をふくらませて上へ飛ばしてから消す
  gsap.fromTo('#bow-area-' + who, { x: -8 }, { x: 0, duration: 0.5, ease: 'elastic.out(1, 0.3)' });
  const lifeEls = document.querySelectorAll('#lives-' + who + ' .life');
  const lostEl = lifeEls[lifeEls.length - 1];
  if (lostEl) {
    gsap.to(lostEl, {
      keyframes: [
        { scale: 1.8, duration: 0.15, ease: 'power2.out' },
        { y: -24, rotation: 25, scale: 1.2, opacity: 0, duration: 0.4, ease: 'power1.in' },
      ],
      onComplete: updateLivesUI,
    });
  } else {
    updateLivesUI();
  }
  return s.lives <= 0;
}

// 弓の上に「取られた！」などを浮かべる
function showBowPop(who, text) {
  const r = document.getElementById('bow-area-' + who).getBoundingClientRect();
  const s = getGameSection().getBoundingClientRect();
  showHitPop(r.left + r.width / 2 - s.left, r.top - s.top - 30, text, who, true);
}

// ============================================================
// 不正解 — 違う札を射た：射た側が1機失う
// ============================================================
function onWrongHit(who, card, arrow) {
  card.el.classList.add('wrong-flash');
  playSound('miss');
  const s = state[who];
  s.lockedUntil = Date.now() + WRONG_LOCK_MS;
  const dead = loseLife(who);
  updateBowReady();
  setTimeout(updateBowReady, WRONG_LOCK_MS + 20);
  showHitPop(arrow.x, arrow.y, isEnPage() ? '−1 life!' : '1機失った！', who, true);

  gsap.to(card.el, {
    y: '+=40',
    opacity: 0,
    rotation: '+=' + ((Math.random() < 0.5 ? -1 : 1) * 40),
    duration: 0.5,
    ease: 'power1.in',
    onComplete: () => {
      card.el.remove();
      state.cards = state.cards.filter(c => c !== card);
      state.arrows = state.arrows.filter(a => a !== arrow);
      replenishCard();
    },
  });

  if (dead) {
    endGame(who === 'you' ? 'cpu' : 'you');
    return;
  }
  ensureCorrectCard();
}

// 射抜いた場所に「取った！」「1機失った」などを浮かべる
function showHitPop(cx, cy, text, who, bad = false) {
  const el = document.createElement('div');
  el.className = 'score-pop hit-pop hit-pop-' + who + (bad ? ' bad' : '');
  el.textContent = text;
  getGameSection().appendChild(el);
  // 文字が画面の左右からはみ出さないよう、文字幅の半分＋余白だけ内側に寄せる
  const w = getGameWidth();
  const half = el.offsetWidth / 2 + 8;
  const x = Math.max(half, Math.min(w - half, cx));
  const odaiBottom = document.getElementById('odai-area').getBoundingClientRect().bottom
    - getGameSection().getBoundingClientRect().top;
  const y = Math.max(odaiBottom + 60, Math.min(getGameHeight() - 120, cy));
  gsap.set(el, { left: x, top: y, xPercent: -50, yPercent: -50, scale: 0.5, opacity: 0 });
  gsap.to(el, { scale: 1, opacity: 1, duration: 0.2, ease: 'back.out(2.5)' });
  gsap.to(el, { y: -60, duration: 1.0, ease: 'power1.out' });
  gsap.to(el, { opacity: 0, duration: 0.35, delay: 0.8, onComplete: () => el.remove() });
}

// ============================================================
// ロボット
// ============================================================
function cpuLevel() { return CPU_LEVELS[state.difficulty]; }

// 新しい歌が出たとき：取り札が出きってから、反応の時間だけ待って射る
function cpuOnNewPoem() {
  const L = cpuLevel();
  cpuBrain.mistake = Math.random() < L.mistake;
  cpuBrain.nextShotAt = performance.now() + (FUDA_START + FUDA_FLY + rand(L.react[0], L.react[1])) * 1000;
}

// 札の落ちる速さ(px/秒)。今の早送りの倍率を含む
function getCardSpeed(card) {
  if (!card.fallTween) return 0;
  const startY = -card.height - 20;
  return (card.fallTween.vars.y - startY) / card.fallTween.duration() * card.fallTween.timeScale();
}

// ねらう札が、矢の届くころにいる位置（札の中心）
function predictHitPoint(who, card) {
  const p = getBowPivot(who);
  const speed = getCardSpeed(card);
  const cx = gsap.getProperty(card.el, 'x') + (card.w || CARD_WIDTH) / 2;
  const y0 = gsap.getProperty(card.el, 'y') + card.height / 2;
  let py = y0;
  let t = 0;
  for (let i = 0; i < 3; i++) {
    t = Math.hypot(cx - p.x, py - p.y) / ARROW_SPEED;
    py = y0 + speed * t;
  }
  return { x: cx, y: py, t };
}

// 矢の通り道で、ねらう札よりも手前にある札の枚数
function countBlockers(who, target, hit) {
  const p = getBowPivot(who);
  const dist = Math.hypot(hit.x - p.x, hit.y - p.y);
  const steps = Math.ceil(dist / 15);
  const found = new Set();
  const bows = getBowRects();
  for (let i = 1; i < steps; i++) {
    const k = i / steps;
    const x = p.x + (hit.x - p.x) * k;
    const y = p.y + (hit.y - p.y) * k;
    const t = hit.t * k;
    for (const card of state.cards) {
      if (card === target || card.state !== 'falling' || found.has(card)) continue;
      const r = cardRect(card, t);
      if (isOverBow(r, bows)) continue; // 弓に重なっている札は矢がすり抜けるので、じゃまにならない
      if (x >= r.x - 6 && x <= r.x + r.w + 6 && y >= r.y - 6 && y <= r.y + r.h + 6) found.add(card);
    }
  }
  return found.size;
}

// ロボットがねらえる札（画面に見えていて、弓から離れている札）
function cpuVisibleCards() {
  const h = getGameHeight();
  return state.cards.filter(c => {
    if (c.state !== 'falling') return false;
    const y = gsap.getProperty(c.el, 'y');
    return y > 10 && y + c.height < h * 0.72;
  });
}

function cpuThink(now) {
  const L = cpuLevel();

  // 早送り：たまに自分から押す（自分の矢が飛んでいる間は、ねらいが狂うので押さない）
  if (now >= cpuBrain.nextFastCheck) {
    cpuBrain.nextFastCheck = now + 1000;
    const ownFlying = state.arrows.some(a => a.flying && a.who === 'cpu');
    if (!ownFlying && !isCpuFast() && Math.random() < L.fastChance * 0.15) {
      cpuBrain.fastFrom = now;
      cpuBrain.fastUntil = now + rand(600, 1200);
    }
  }

  if (!canShoot('cpu') || now < cpuBrain.nextShotAt) return;
  if (state.arrows.some(a => a.flying && a.who === 'cpu')) return;

  const visible = cpuVisibleCards();
  let target = null;
  if (cpuBrain.mistake) {
    // 間違える：まぎらわしい札（出だしが同じ決まり字）があればそれを、なければほかの札をねらう
    const decoys = visible.filter(c => c.poemId !== state.currentPoem.id);
    if (decoys.length) {
      decoys.sort((a, b) => commonPrefixLength(b.text, cardKey(state.currentPoem)) - commonPrefixLength(a.text, cardKey(state.currentPoem)));
      target = decoys[0];
    }
  }
  if (!target) target = visible.find(c => c.poemId === state.currentPoem.id) || null;
  if (!target) { cpuBrain.nextShotAt = now + 200; return; }

  const hit = predictHitPoint('cpu', target);
  if (L.pathCheck && countBlockers('cpu', target, hit) > 0) { cpuBrain.nextShotAt = now + 200; return; }

  setAim('cpu', angleTo('cpu', hit.x, hit.y) + rand(-L.aimError, L.aimError));
  if (shoot('cpu')) {
    if (cpuBrain.mistake && target.poemId !== state.currentPoem.id) cpuBrain.mistake = false;
    cpuBrain.nextShotAt = now + rand(L.retry[0], L.retry[1]) * 1000;
  }
}

// プレイヤーが射た直後に、ロボットが早送りでねらいを狂わせにくることがある
function cpuReactToPlayerShot() {
  const L = cpuLevel();
  if (isCpuFast() || Math.random() >= L.fastChance * 0.6) return;
  if (state.arrows.some(a => a.flying && a.who === 'cpu')) return;
  const now = performance.now();
  // 矢が飛び出して少ししてから押す（射る前のねらいには影響させず、飛んでいる間に速さを変える）
  cpuBrain.fastFrom = now + rand(120, 220);
  cpuBrain.fastUntil = cpuBrain.fastFrom + rand(400, 800);
}

// ============================================================
// ゲーム開始 / リスタート
// ============================================================
// ピンチでの拡大縮小は、ゲーム中だけ止める（スタート画面・結果・ルールは拡大して読めるように）。
// HTML の viewport には user-scalable=no を書かず、ゲームの開始と終了で切り替える。
const VIEWPORT_NORMAL = 'width=device-width, initial-scale=1.0';
const VIEWPORT_GAME = 'width=device-width, initial-scale=1.0, user-scalable=no';
function setGameViewport(inGame) {
  const meta = document.querySelector('meta[name="viewport"]');
  if (meta) meta.setAttribute('content', inGame ? VIEWPORT_GAME : VIEWPORT_NORMAL);
}

function startGame() {
  clearTimeout(endTimer);
  setGameViewport(true);
  window.scrollTo(0, 0);
  syncViewportHeight();

  document.getElementById('start-section').classList.add('hidden');
  document.getElementById('game-section').classList.remove('hidden');
  document.body.classList.add('game-active');

  initCardSize();

  if (!gameInitialized) {
    setupPixi();
    setupPetals();
    gameInitialized = true;
  }

  for (const card of state.cards) {
    if (card.fallTween) card.fallTween.kill();
    gsap.killTweensOf(card.el);
    card.el.remove();
  }
  state.cards = [];
  for (const arrow of state.arrows) arrow.el.remove();
  state.arrows = [];

  const poemRevealEl = document.getElementById('poem-reveal');
  gsap.killTweensOf(poemRevealEl);
  poemRevealEl.classList.add('hidden');
  const finalEl = document.getElementById('final-score');
  gsap.killTweensOf(finalEl);
  gsap.set(finalEl, { opacity: 0 });

  state.you = makeShooter();
  state.cpu = makeShooter();
  state.completedPoems = [];
  state.running = true;
  state.awaiting = false;
  document.getElementById('odai-label').textContent = ODAI_LABEL[odaiMode][isEnPage() ? 'en' : 'ja'];
  state.aimLeft = state.aimRight = false;
  updateFilterCounts();   // 苦手札は前のゲームで変わっているので読み直す
  activePoems = getSelectedPoems();
  if (activePoems.length === 0) activePoems = allPoems;
  // 苦手札だけのときは、ハズレの札は100首全部から選ぶ（苦手札が少なくても、正解の札ばかり落ちてこないように）
  decoyPoems = document.getElementById('kimariji-select').value === 'weak' ? allPoems : activePoems;
  state.poemQueue = shuffle([...activePoems]);
  cpuBrain.nextFastCheck = performance.now() + 3000;
  cpuBrain.fastFrom = 0;
  resetFastFall();
  updateLivesUI();
  updateTakenUI();
  resetBows();
  setAim('you', 15);
  setAim('cpu', -15);
  updateAimGuide();

  pickNextPoem();
  lastCorrectLane = null;

  spawnGeneration++;
  lastSpawnAt = performance.now();
  pendingSpawns = 0;
  const firstCount = getTargetCardCount();
  for (let i = 0; i < firstCount; i++) scheduleSpawn(i * 1000);

  state.pixiApp.ticker.remove(gameLoop);
  state.pixiApp.ticker.add(gameLoop);
}

function gameLoop(delta) {
  if (!state.running) return;
  const now = performance.now();
  const dt = state.pixiApp.ticker.deltaMS / 1000;
  if (state.aimLeft !== state.aimRight) setAim('you', state.you.aimAngle + (state.aimRight ? 1 : -1) * AIM_KEY_SPEED * delta);
  updateTiltAim(dt);
  // ロボットの早送りは、押し始め（fastFrom）と終わり（fastUntil）が来たら札の速さに反映する
  if (getFallRate() !== fastShown) updateFastFall();
  moveArrows(Math.min(dt, 0.05));
  if (!state.running) return;
  cpuThink(now);
  keepCardsFlowing();
}

// 札が途切れないようにする（だんごゲームと同じ）
const SPAWN_MAX_GAP = { easy: 4, normal: 2.8, hard: 2.2 };
let lastSpawnAt = 0;
function keepCardsFlowing() {
  if (pendingSpawns > 0) return;
  if (performance.now() - lastSpawnAt < SPAWN_MAX_GAP[state.difficulty] * 1000 / getFallRate()) return;
  const falling = state.cards.filter(c => c.state === 'falling').length;
  if (falling >= DIFFICULTIES[state.difficulty].laneCount + 1) return;
  lastSpawnAt = performance.now();
  scheduleSpawn(0);
}

// ============================================================
// 次のお題（歌）
// ============================================================
function pickNextPoem() {
  if (state.poemQueue.length === 0) state.poemQueue = shuffle([...activePoems]);
  state.currentPoem = state.poemQueue.shift();
  state.awaiting = false;
  updateOdaiUI();
  updateBowReady();
  showFudaPrompt(state.currentPoem);
  cpuOnNewPoem();
  ensureCorrectCard();
}

function updateOdaiUI() {
  const hintEl = document.getElementById('hint-text');
  const poem = state.currentPoem;
  if (poem && state.difficulty === 'easy' && !state.awaiting) {
    const c = [...cardKey(poem)][0];   // 上の句モードは取り札の一文字目
    hintEl.textContent = isEnPage() ? 'Hint: "' + c + '"' : 'ヒント：「' + c + '」';
    hintEl.classList.remove('hidden');
  } else {
    hintEl.classList.add('hidden');
  }
}

// ============================================================
// PixiJS（煙・花火を描く透明なキャンバス）と花びら
// ============================================================
function setupPixi() {
  const section = getGameSection();
  const app = new PIXI.Application({
    width: section.clientWidth,
    height: section.clientHeight,
    backgroundAlpha: 0,
    resizeTo: section,
    antialias: true,
    resolution: Math.min(devicePixelRatio, 2),
    autoDensity: true,
  });
  document.getElementById('petal-field').insertAdjacentElement('afterend', app.view);
  state.pixiApp = app;
}

function setupPetals() {
  const field = document.getElementById('petal-field');
  for (let i = 0; i < 26; i++) {
    const petal = document.createElement('span');
    petal.className = 'petal';
    const size = 8 + Math.random() * 10;
    petal.style.cssText =
      `left:${Math.random() * 100}%;` +
      `width:${size}px;height:${size * 0.8}px;` +
      `--drift:${(Math.random() - 0.5) * 120}px;` +
      `animation-duration:${9 + Math.random() * 8}s;` +
      `animation-delay:${-(Math.random() * 12)}s;`;
    field.appendChild(petal);
  }
}

// ============================================================
// 札（決まり字）を降らせる
// ============================================================
function getFallDuration() {
  const d = DIFFICULTIES[state.difficulty];
  return (d.fallMin + Math.random() * (d.fallMax - d.fallMin)) / FALL_SPEED_UP;
}

function hasCorrectCardActive() {
  if (!state.currentPoem || state.awaiting) return true;
  return state.cards.some(c => c.state === 'falling' && c.poemId === state.currentPoem.id);
}

function getPositionCount() { return DIFFICULTIES[state.difficulty].laneCount + 2; }

function getTargetCardCount() {
  const n = DIFFICULTIES[state.difficulty].laneCount;
  const extraChance = Math.min(1, (n + 1) * (1 - 1 / CARD_COUNT_UP));
  return n + (Math.random() < extraChance ? 1 : 0);
}

// 2つの決まり字の出だしが何文字同じか
function commonPrefixLength(a, b) {
  const x = [...a], y = [...b];
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  return i;
}

// ハズレの札にする歌を選ぶ。難易度の similar の割合で、今の歌と出だしが同じ決まり字
// （「あさぼらけう」に対する「あさぼらけあ」など。同じ文字数が多いほど選ばれやすい）を選ぶ。
// 上の句モードは、出だしが同じ取り札（「わかころもては…」に対する「わかころもてに…」など）
function pickDecoyPoem() {
  const cur = state.currentPoem;
  const onScreen = new Set(state.cards.filter(c => c.state === 'falling').map(c => c.poemId));
  const pool = decoyPoems.filter(p => p.id !== cur.id && !onScreen.has(p.id));
  if (pool.length === 0) return null;
  if (Math.random() < DIFFICULTIES[state.difficulty].similar) {
    const similar = pool
      .map(p => ({ p, n: commonPrefixLength(cardKey(p), cardKey(cur)) }))
      .filter(o => o.n >= 1);
    if (similar.length) {
      const total = similar.reduce((s, o) => s + o.n * o.n, 0);
      let r = Math.random() * total;
      for (const o of similar) { r -= o.n * o.n; if (r <= 0) return o.p; }
      return similar[similar.length - 1].p;
    }
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

function spawnCard() {
  if (!state.running || !state.currentPoem) return;

  const positionCount = getPositionCount();
  let poem;
  let isCorrect = false;
  if (!hasCorrectCardActive()) {
    poem = state.currentPoem;
    isCorrect = true;
  } else {
    poem = pickDecoyPoem();
    if (!poem) return;
  }

  const occupied = new Set(state.cards.filter(c => c.state === 'falling').map(c => c.slot));
  let freeSlots = [];
  for (let i = 0; i < positionCount; i++) if (!occupied.has(i)) freeSlots.push(i);
  if (isCorrect && freeSlots.length > 1) freeSlots = freeSlots.filter(i => i !== lastCorrectLane);
  if (freeSlots.length === 0) return;
  const slot = freeSlots[Math.floor(Math.random() * freeSlots.length)];
  if (isCorrect) lastCorrectLane = slot;
  lastSpawnAt = performance.now();

  const text = cardKey(poem);
  const kami = isKamiMode();
  const cardWidth = kami ? getToriCardWidth() : CARD_WIDTH;
  const cardHeight = kami ? faceHeight(cardWidth) : getCardHeight(text);
  const ga = getGameArea();
  const slotCenterX = ga.left + (ga.width / positionCount) * (slot + 0.5);

  const el = document.createElement('div');
  if (kami) {
    // 上の句モード：取り札（karuta-taisen.html の札と同じ。fudaFaceHtml。css の .card.tori）
    el.className = 'card tori';
    el.innerHTML = fudaFaceHtml(poem, cardWidth);
    el.style.width = cardWidth + 'px';
  } else {
    el.className = 'card';
    const textEl = document.createElement('div');
    textEl.className = 'card-text';
    textEl.textContent = text;
    el.appendChild(textEl);
  }
  document.getElementById('card-area').appendChild(el);
  el.style.height = cardHeight + 'px';

  const swingAmp = 4 + Math.random() * 3;
  const swingDir = Math.random() < 0.5 ? 1 : -1;
  gsap.set(el, { x: slotCenterX - cardWidth / 2, y: -cardHeight - 20, opacity: 0, rotation: swingDir * swingAmp * 0.5 });
  gsap.to(el, { opacity: 1, duration: 0.4, delay: 0.1 });

  const fallTween = gsap.to(el, {
    y: getGameHeight() + cardHeight,
    duration: getFallDuration(),
    ease: 'none',
    delay: 0.15,
    onComplete: () => {
      const card = state.cards.find(c => c.el === el);
      if (card && card.state === 'falling') {
        card.el.remove();
        state.cards = state.cards.filter(c => c !== card);
        replenishCard();
      }
    },
  });
  fallTween.timeScale(getFallRate());

  const swingTween = gsap.to(el, {
    rotation: -swingDir * swingAmp,
    duration: 1.6 + Math.random() * 1.0,
    ease: 'sine.inOut',
    yoyo: true,
    repeat: -1,
  });

  state.cards.push({ slot, el, fallTween, swingTween, state: 'falling', text, poemId: poem.id, w: cardWidth, height: cardHeight });
}

let pendingSpawns = 0;
let spawnGeneration = 0;
function replenishCard() {
  if (!state.running) return;
  const active = state.cards.filter(c => c.state === 'falling').length + pendingSpawns;
  const need = getTargetCardCount() - active;
  for (let i = 0; i < need; i++) scheduleSpawn(250 + Math.random() * 350 + i * 700);
  if (need <= 0) ensureCorrectCard();
}

// 正解の札が画面になければ、すぐに出す
function ensureCorrectCard() {
  if (!state.running || !state.currentPoem) return;
  if (hasCorrectCardActive()) return;
  if (pendingSpawns > 0) return;
  const falling = state.cards.filter(c => c.state === 'falling').length;
  if (falling >= getPositionCount()) return;
  scheduleSpawn(150 + Math.random() * 200);
}

function scheduleSpawn(delay) {
  const gen = spawnGeneration;
  pendingSpawns++;
  delay /= getFallRate();
  setTimeout(() => {
    if (gen !== spawnGeneration) return;
    pendingSpawns--;
    if (state.running) spawnCard();
  }, delay);
}

// ============================================================
// 射抜いた歌の全文を一瞬表示（右の列が決まり字）
// ============================================================
function showPoemReveal(poem, who) {
  if (!poem || !poem.phrases) return;
  playSound('poem');
  const el = document.getElementById('poem-reveal');
  const label = '決まり字　';   // 英語版も日本語で「決まり字」と出す（歌も日本語で出すため）
  document.getElementById('poem-reveal-text').innerHTML =
    '<span class="reveal-kimariji">' + escapeHtml(label + poem.kimariji) + '</span><br>'
    + poem.phrases.map(escapeHtml).join('<br>');
  document.getElementById('poem-reveal-poet').textContent = poem.poet;
  document.getElementById('poem-reveal-paper').classList.toggle('by-cpu', who === 'cpu');
  gsap.killTweensOf(el);
  el.classList.remove('hidden');
  gsap.set(el, { opacity: 0 });
  gsap.to(el, {
    opacity: 1, duration: 0.25,
    onComplete: () => {
      gsap.to(el, { opacity: 0, duration: 0.4, delay: 0.9, onComplete: () => el.classList.add('hidden') });
    },
  });
}

// ============================================================
// 勝ち負けの判定と結果
// ============================================================
// 1本も外さずに勝った（百発百中）
function isPerfect(winner) {
  return winner === 'you' && state.you.shots > 0 && state.you.shots === state.you.hits;
}

function getAccuracyText() {
  const s = state.you;
  const pct = s.shots ? Math.round(s.hits / s.shots * 100) : 0;
  return isEnPage()
    ? 'Your hits ' + s.hits + '/' + s.shots + ' (' + pct + '%)'
    : '命中 ' + s.hits + '/' + s.shots + '射（' + pct + '%）';
}

// 取った枚数（名前の前に、命と同じ絵文字：あなたはパンダ、ロボットはロボット）
function getTakenText() {
  const you = LIFE_EMOJI.you, cpu = LIFE_EMOJI.cpu;
  return isEnPage()
    ? you + ' You ' + state.you.taken + ' – ' + cpu + ' Robot ' + state.cpu.taken + ' cards'
    : you + ' あなた ' + state.you.taken + '枚・' + cpu + ' ロボット ' + state.cpu.taken + '枚';
}

let lastWinner = null;

// 決着の言葉（やさしく励ます言い方）。
// 勝ち：1本も外さなければ「百発百中」、それ以外は「お見事」。
// 負け：ロボットをあと1機まで追い込んでいれば「惜敗」、それ以外は「また来たれ」。
function getOutcomeWord(winner) {
  const en = isEnPage();
  if (winner === 'you') return isPerfect(winner) ? (en ? 'Perfect aim!' : '百発百中！') : (en ? 'Well done!' : 'お見事！');
  return state.cpu.lives <= 1 ? (en ? 'So close!' : '惜敗！') : (en ? 'Come again!' : 'また来たれ！');
}
let endTimer = 0;

// 決着の言葉を要素に入れる。縦書きだと全角の「！」がフォントの都合で左に寄って見えるので、
// 「！」だけ縦中横（.v-bang）にして1文字分の真ん中に置く。横書きでは見た目は変わらない。
function setOutcomeText(el, text) {
  el.innerHTML = escapeHtml(text).replace(/！$/, '<span class="v-bang">！</span>');
} // 決着の演出のあと、スタート画面へ戻すタイマー

// 決着したら、負けた方の弓がはじけ飛ぶ（あなたが勝てばロボットの弓が右上へ、負ければあなたの弓が左上へ）。
// 一瞬ふくらんで震えたあと、くるくる回りながら高く跳ね上がり、画面の下へ落ちていく。次の試合の開始時に元へ戻す（resetBows）。
function flyAwayBow(loser) {
  const el = document.getElementById('bow-' + loser);
  const dir = loser === 'cpu' ? 1 : -1;
  const w = getGameWidth();
  const h = getGameHeight();
  const rot = state[loser].aimAngle;
  gsap.killTweensOf(el);
  gsap.timeline({ delay: 0.25 })
    .to(el, { scale: 1.3, duration: 0.08, ease: 'power2.out' })
    .to(el, { keyframes: { x: [-5, 5, -3, 3, 0] }, duration: 0.18, ease: 'none' })
    .call(() => {
      playShootSound(1);
      shakeScreen({ who: 'you', angle: dir * 35 }, true);
    })
    // 放物線：x は一定の速さで外側へ、y は高く跳ね上がってから画面の下へ落ちる
    .to(el, { x: dir * w * 0.28, duration: 1.7, ease: 'none' })
    .to(el, { keyframes: [
      { y: -h * 0.45, duration: 0.7, ease: 'power2.out' },
      { y: 300, duration: 1.0, ease: 'power2.in' },
    ] }, '<')
    .to(el, { rotation: rot + dir * 1080, duration: 1.7, ease: 'power1.out' }, '<');
}

function resetBows() {
  ['you', 'cpu'].forEach(who => {
    const el = document.getElementById('bow-' + who);
    gsap.killTweensOf(el);
    gsap.set(el, { x: 0, y: 0, scale: 1, opacity: 1 });
  });
}

// 決着したら、karuta-taisen.html と同じく猫と決着の言葉を画面全体に重ねて出す（4秒でふわっと出て消える）。
// 勝ち：喜ぶ猫と桜吹雪。負け：悲しむ猫と、画面を暗くして降る雨と水たまりの波紋。css/kimariji-yumiya.css の .end-overlay
const END_CAT = {
  win:  { src: 'img/dango_win.webp',  ja: '喜ぶ猫キャラ',   en: 'Happy cat character' },
  lose: { src: 'img/dango_lose.webp', ja: '悲しむ猫キャラ', en: 'Sad cat character' },
};
Object.values(END_CAT).forEach(c => { new Image().src = c.src; }); // 決着の瞬間に絵の読み込み待ちにならないよう、先に読んでおく
function showEndCat(winner) {
  const kind = winner === 'you' ? 'win' : 'lose';
  document.querySelectorAll('.end-overlay').forEach(el => el.remove());
  const overlay = document.createElement('div');
  overlay.className = 'end-overlay end-' + kind;
  const img = document.createElement('img');
  img.src = END_CAT[kind].src;
  img.width = 367;
  img.height = 550;
  img.alt = END_CAT[kind][isEnPage() ? 'en' : 'ja'];
  const word = document.createElement('span');
  setOutcomeText(word, getOutcomeWord(winner));
  overlay.append(img, word);
  document.body.appendChild(overlay);
  overlay.addEventListener('animationend', () => overlay.remove());
  if (kind === 'win') sakuraBurst(); else rainEffect();
}

// 桜吹雪・雨を描く、画面全体に重ねる透明なキャンバス（ゲーム画面のキャンバスとは別。最初の1回だけ作る）。
// 桜吹雪は猫より手前、雨（暗い幕）は猫より奥に描くので、使うたびに重なり順を変える。
let sakuraApp = null;
function getSakuraApp(front = true) {
  if (!sakuraApp) {
    try {
      sakuraApp = new PIXI.Application({
        width: window.innerWidth, height: window.innerHeight,
        backgroundAlpha: 0, antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true,
      });
      Object.assign(sakuraApp.view.style, { position: 'fixed', top: '0', left: '0', pointerEvents: 'none' });
      document.body.appendChild(sakuraApp.view);
      window.addEventListener('resize', () => { if (sakuraApp) sakuraApp.renderer.resize(window.innerWidth, window.innerHeight); });
    } catch (e) { sakuraApp = null; return null; }
  }
  sakuraApp.view.style.zIndex = front ? '10000' : '9998';
  return sakuraApp;
}

// 負けたとき：画面を暗くし、斜めに雨を降らせ、下半分に水たまりの波紋を広げる（karuta-taisen.html の負けの演出と同じ）
function rainEffect() {
  const app = getSakuraApp(false);
  if (!app) return;
  const SW = window.innerWidth, SH = window.innerHeight;
  const F_FADEIN = 36, F_HOLD = 264, F_FADEOUT = 300;
  const container = new PIXI.Container();
  app.stage.addChild(container);
  const overlayG = new PIXI.Graphics();
  const rainG = new PIXI.Graphics();
  const rippleG = new PIXI.Graphics();
  container.addChild(overlayG, rainG, rippleG);

  const drops = Array.from({ length: 120 }, () => ({
    x: Math.random() * SW * 1.4 - SW * 0.2,
    y: Math.random() * SH,
    speed: 10 + Math.random() * 10,
    len: 12 + Math.random() * 20,
    slant: 0.05 + Math.random() * 0.08,
    alpha: 0.18 + Math.random() * 0.42,
  }));
  const ripples = [];
  const PUDDLE_TOP = SH * 0.55;
  let nextSpawn = 0;
  const spawnRipple = () => ripples.push({
    x: SW * 0.02 + Math.random() * SW * 0.96,
    y: PUDDLE_TOP + Math.random() * (SH - PUDDLE_TOP) * 0.9,
    r: 0,
    maxR: 15 + Math.random() * 55,
    alpha: 0.55 + Math.random() * 0.38,
    scaleY: 0.18 + Math.random() * 0.2,
  });

  let f = 0;
  const tick = () => {
    f++;
    const master = f <= F_FADEIN ? f / F_FADEIN : f <= F_HOLD ? 1 : f <= F_FADEOUT ? 1 - (f - F_HOLD) / (F_FADEOUT - F_HOLD) : 0;
    overlayG.clear();
    overlayG.beginFill(0x060818, 0.58 * master);
    overlayG.drawRect(0, 0, SW, SH);
    overlayG.endFill();

    if (f >= F_FADEIN && f < F_HOLD && f >= nextSpawn) {
      const n = 2 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) spawnRipple();
      nextSpawn = f + 2 + Math.floor(Math.random() * 4);
    }

    rainG.clear();
    drops.forEach(d => {
      d.y += d.speed;
      d.x += d.speed * d.slant;
      if (d.y > SH + d.len) {
        d.x = Math.random() * SW * 1.4 - SW * 0.2;
        d.y = -d.len - Math.random() * 60;
      }
      rainG.lineStyle(1, 0x7a9ab8, d.alpha * master);
      rainG.moveTo(d.x, d.y);
      rainG.lineTo(d.x + d.len * d.slant, d.y + d.len);
    });
    rainG.lineStyle(0);

    rippleG.clear();
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += (rp.maxR - rp.r) * 0.07 + 0.55;
      rp.alpha *= 0.962;
      if (rp.alpha < 0.02) { ripples.splice(i, 1); continue; }
      const a = rp.alpha * master;
      const ry = rp.r * rp.scaleY;
      rippleG.lineStyle(1.5, 0x7ab4cc, a);
      rippleG.drawEllipse(rp.x, rp.y, rp.r, ry);
      if (rp.r > 14) {
        rippleG.lineStyle(0.9, 0x9ccce0, a * 0.42);
        rippleG.drawEllipse(rp.x, rp.y, rp.r * 0.5, ry * 0.5);
      }
    }
    rippleG.lineStyle(0);

    if (f >= F_FADEOUT) {
      app.ticker.remove(tick);
      app.stage.removeChild(container);
      container.destroy({ children: true });
    }
  };
  app.ticker.add(tick);
}

// 勝ったとき：画面の中央から桜の花びらをはじけ飛ばす（karuta-taisen.html の勝利の桜吹雪と同じ）
function sakuraBurst() {
  const app = getSakuraApp(true);
  if (!app) return;
  const ox = window.innerWidth * 0.5, oy = window.innerHeight * 0.5, count = 80;
  const SAKURA = [0xFFB7C5, 0xFFD0DA, 0xFF8FAB, 0xFFC0CB, 0xFF69B4, 0xFFE4E8, 0xDE5B8A, 0xFFCDD5, 0xF4A7B9, 0xFF4D79];
  const petals = [];
  for (let i = 0; i < count; i++) {
    const g = new PIXI.Graphics();
    const c = SAKURA[Math.floor(Math.random() * SAKURA.length)];
    const s = 0.9 + Math.random() * 1.1;
    const pw = 12 * s, ph = 19 * s;
    g.beginFill(c, 0.82 + Math.random() * 0.18);
    g.moveTo(0, ph / 2);
    g.bezierCurveTo(pw / 2, ph / 4, pw / 2, -ph / 8, 1.8, -ph / 2 + 3.5);
    g.quadraticCurveTo(0, -ph / 2 - 2, -1.8, -ph / 2 + 3.5);
    g.bezierCurveTo(-pw / 2, -ph / 8, -pw / 2, ph / 4, 0, ph / 2);
    g.endFill();
    g.beginFill(0xFFFFFF, 0.18);
    g.drawEllipse(pw * 0.08, -ph * 0.05, pw * 0.18, ph * 0.32);
    g.endFill();
    const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
    const speed = 5 + Math.random() * 14;
    g.vx = Math.cos(angle) * speed; g.vy = Math.sin(angle) * speed;
    g.gravity = 0.22; g.flutter = 0.7 + Math.random() * 1.3;
    g.fp = Math.random() * Math.PI * 2; g.rotSpeed = (Math.random() - 0.5) * 0.13;
    g.x = ox; g.y = oy; g.rotation = Math.random() * Math.PI * 2; g.alpha = 1;
    app.stage.addChild(g); petals.push(g);
  }
  let f = 0;
  const tick = () => {
    f++;
    petals.forEach(p => {
      p.x += p.vx + Math.sin(f * 0.12 + p.fp) * p.flutter;
      p.y += p.vy; p.vy += p.gravity; p.vx *= 0.98;
      p.alpha -= 0.011; p.rotation += p.rotSpeed;
    });
    if (f >= 130) { app.ticker.remove(tick); petals.forEach(p => { app.stage.removeChild(p); p.destroy(); }); }
  };
  app.ticker.add(tick);
}

function endGame(winner) {
  state.running = false;
  lastWinner = winner;
  // 苦手札の記録（このブラウザに保存。js/karuta-analysis.js の record。かるた対戦・決まり字花火と同じ記録）。
  // あなたが射抜いた札は「取れた」、ロボットに取られた札は「取れなかった」
  if (window.KarutaAnalysis && window.KarutaAnalysis.record) {
    window.KarutaAnalysis.record({
      took: state.completedPoems.filter(t => t.by === 'you').map(t => t.poem.id),
      lost: state.completedPoems.filter(t => t.by === 'cpu').map(t => t.poem.id),
    });
    updateFilterCounts();   // 「出題する札」の「あなたの苦手札」の数を新しい記録に合わせる
  }
  const perfect = isPerfect(winner);
  resetFastFall();
  hideFudaPrompt();
  playSound(winner === 'you' ? (perfect ? 'perfect' : 'clear') : 'lose');
  for (const card of state.cards) {
    if (card.fallTween) card.fallTween.kill();
    gsap.killTweensOf(card.el);
    gsap.to(card.el, { opacity: 0, duration: 0.4 });
  }
  for (const arrow of state.arrows) gsap.to(arrow.el, { opacity: 0, duration: 0.4 });
  updateBowReady();
  flyAwayBow(winner === 'you' ? 'cpu' : 'you');

  if (winner === 'you') {
    const w = getGameWidth();
    const h = getGameHeight();
    const bursts = [
      { xr: 0.5,  yr: 0.5,  delay: 0    },
      { xr: 0.25, yr: 0.35, delay: 350  },
      { xr: 0.75, yr: 0.35, delay: 650  },
      { xr: 0.35, yr: 0.62, delay: 1000 },
      { xr: 0.65, yr: 0.62, delay: 1300 },
    ];
    if (perfect) {
      bursts.push({ xr: 0.15, yr: 0.55, delay: 1600 }, { xr: 0.85, yr: 0.55, delay: 1850 },
                  { xr: 0.5,  yr: 0.25, delay: 2100 }, { xr: 0.5,  yr: 0.7,  delay: 2400 });
    }
    bursts.forEach(({ xr, yr, delay }) => {
      setTimeout(() => spawnFirework(w * xr, h * yr, 1.6 + Math.random() * 1.2), delay);
    });
  }

  const finalEl = document.getElementById('final-score');
  finalEl.textContent = getTakenText();
  gsap.killTweensOf(finalEl);
  gsap.fromTo(finalEl, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.6, delay: 0.9, ease: 'power2.out' });

  const msg = document.getElementById('clear-msg');
  setOutcomeText(msg, getOutcomeWord(winner));
  gsap.killTweensOf(msg);
  // 決着の言葉は猫と一緒に出す（真ん中の文字は重なるので出さない）
  gsap.set(msg, { opacity: 0 });
  showEndCat(winner);

  clearTimeout(endTimer);
  endTimer = setTimeout(() => {
    gsap.to(msg, { opacity: 0, duration: 0.5 });
    gsap.to(finalEl, { opacity: 0, duration: 0.5 });
    for (const arrow of state.arrows) arrow.el.remove();
    state.arrows = [];
    document.getElementById('game-section').classList.add('hidden');
    document.body.classList.remove('game-active');
    setGameViewport(false);
    document.getElementById('start-section').classList.remove('hidden');
    renderResults();
    window.scrollTo(0, 0);
  }, 5000);
}

// ============================================================
// クリア後の「今回の歌」一覧（だんごゲームと同じ list.html の表。js/list-rows.js の buildPoemRowHTML）
// 行の番号の横に、どちらが取った札かを付ける
// ============================================================
const HYAKUNIN_JSON = 'js/hyakunin.json?20261212-01';
let hyakuninPromise = null;
function loadHyakunin() {
  if (!hyakuninPromise) {
    hyakuninPromise = fetch(HYAKUNIN_JSON)
      .then(res => { if (!res.ok) throw new Error(res.status); return res.json(); })
      .then(data => {
        const byNum = {};
        Object.keys(data).forEach(k => { byNum[String(data[k].number)] = data[k]; });
        return byNum;
      });
    hyakuninPromise.catch(() => { hyakuninPromise = null; });
  }
  return hyakuninPromise;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

const RESULT_TEXT = {
  ja: {
    title: '今回の歌', again: 'もう一度あそぶ', back: '設定画面に戻る', th: ['番号', '和歌・作者'], open: '▼ 現代語訳', shut: '▲ 閉じる',
    hint: '歌番号を押すと、その歌の解説ページが新しいタブで開きます。和歌を押すと、現代語訳が表示されます。',
    error: '歌の一覧を読み込めませんでした。', byYou: 'あなた', byCpu: 'ロボット',
  },
  en: {
    title: 'Poems in this game', again: 'Play again', back: 'Back to settings', th: ['No.', 'Poem / Poet'], open: '▼ translation', shut: '▲ close',
    hint: 'Tap a poem number to open that poem\'s page in a new tab. Tap a poem to show its translation.',
    error: 'Could not load the list of poems.', byYou: 'You', byCpu: 'Robot',
  },
};

function renderResults() {
  const box = document.getElementById('result-box');
  if (!box) return;
  const en = isEnPage();
  const T = en ? RESULT_TEXT.en : RESULT_TEXT.ja;
  const taken = state.completedPoems;

  const diffBtn = document.querySelector('.diff-btn[data-diff="' + state.difficulty + '"]');
  const diffText = diffBtn ? diffBtn.textContent.trim() : '';
  // 1行目に取った枚数、2行目に命中率と難易度
  const summary = escapeHtml(getTakenText()) + '<br>'
    + escapeHtml(getAccuracyText() + (diffText ? (en ? ' (' + diffText + ')' : '（' + diffText + '）') : ''));
  const win = lastWinner === 'you';
  // あなたの苦手札（これまでの記録から。js/karuta-analysis.js）。今回の歌の下に出す
  const KA = window.KarutaAnalysis;
  const weakOn = !!(KA && KA.weakList && KA.weakText);
  const showCards = taken.length > 0 || weakOn;

  box.innerHTML =
    // 見出しは「お見事」「惜敗」などの言葉だけ（勝ち・負けは言葉で分かるので書かない）
    '<h2 class="result-title"><span class="result-outcome ' + (win ? 'win' : 'lose') + '">' + getOutcomeWord(lastWinner) + '</span></h2>'
    + '<p class="result-summary">' + summary + '</p>'
    + (taken.length ? '<h3 class="result-subtitle">' + T.title + '</h3>' : '')
    // 一覧（list.html と同じ表）と札（取り札。押すと裏返して上の句・下の句）の切り替え（js/fuda-cards.js）
    + (showCards ? FudaCards.toggleHTML(en ? 'en' : 'ja') + '<p class="result-note"></p>' : '')
    + (taken.length ? '<div class="ka-list" data-fuda-view="list"></div><div class="res-fuda-grid" data-fuda-view="fuda"></div>' : '')
    + (weakOn ? '<section class="weak-section"></section>' : '')
    // 「もう一度あそぶ」（同じ設定ですぐ始める）と「設定画面に戻る」（結果を閉じて、設定画面の一番上へ）
    + '<div class="result-actions">'
    + '<button type="button" class="action-btn result-back">' + T.back + '</button>'
    + '<button type="button" class="action-btn result-again">' + T.again + '</button>'
    + '</div>';
  box.querySelector('.result-again').addEventListener('click', () => document.getElementById('start-btn').click());
  box.querySelector('.result-back').addEventListener('click', () => {
    box.classList.add('hidden');
    document.getElementById('start-section').classList.remove('showing-result');
    window.scrollTo(0, 0);
  });
  box.classList.remove('hidden');
  // 結果を見せている間は、設定（難易度〜「はじめる」）を隠す（css の #start-section.showing-result）。「設定画面に戻る」で出す
  document.getElementById('start-section').classList.add('showing-result');
  if (!showCards) return;

  const note = box.querySelector('.result-note');
  const fuda = FudaCards.setup(box, { onChange: view => { note.textContent = view === 'fuda' ? FudaCards.hint(en ? 'en' : 'ja') : T.hint; } });
  if (weakOn) renderWeakSection(box.querySelector('.weak-section'), en, fuda);
  if (!taken.length) return;

  const list = box.querySelector(':scope > .ka-list');
  const grid = box.querySelector(':scope > .res-fuda-grid');

  loadHyakunin().then(poems => {
    if (!list.isConnected) return;
    grid.innerHTML = taken.filter(t => poems[String(t.poem.id)]).map(t => FudaCards.cardHTML(poems[String(t.poem.id)], {
      kimariji: t.poem.kimariji, note: t.by === 'you' ? T.byYou : T.byCpu, noteClass: 'fuda-note-' + t.by, lang: en ? 'en' : 'ja',
      number: true,   // 左下に正方形で囲んだ歌番号、決まり字は右下（karuta-taisen.html の振り返りの札と同じ）
    })).join('');
    fuda.refresh();
    const rows = taken.filter(t => poems[String(t.poem.id)]).map(t => {
      const html = buildPoemRowHTML(poems[String(t.poem.id)]); // eslint-disable-line no-undef
      // 行の最初のセル（歌番号）の後ろに、取った方の印を入れる
      const mark = '<span class="taken-by taken-by-' + t.by + '">' + (t.by === 'you' ? T.byYou : T.byCpu) + '</span>';
      return html.replace(/<\/td>/, mark + '</td>');
    }).join('');
    list.innerHTML = '<table><thead><tr><th scope="col">' + T.th[0] + '</th><th scope="col">' + T.th[1] + '</th></tr></thead>'
      + '<tbody>' + rows + '</tbody></table>';
    list.querySelectorAll('a[href]').forEach(a => { a.target = '_blank'; a.rel = 'noopener'; });
    list.addEventListener('click', e => {
      const td = e.target.closest('td[data-has-modern]');
      if (!td) return;
      const el = td.querySelector('.modern-text');
      const toggle = td.querySelector('.modern-toggle');
      const isOpen = el.style.display !== 'none';
      el.style.display = isOpen ? 'none' : 'block';
      toggle.textContent = isOpen ? T.open : T.shut;
      td.classList.toggle('is-open', !isOpen);
    });
  }).catch(() => {
    if (list.isConnected) list.innerHTML = '<p class="result-note">' + T.error + '</p>';
  });
}

// 結果の「あなたの苦手札」：これまでの記録（js/karuta-analysis.js の weakList）から、一覧（表）と札（下に最近の成績）を作る。
// 「苦手札の記録を消す」は確かめてから消し、欄を「消しました」にする
function renderWeakSection(sec, en, fuda) {
  const KA = window.KarutaAnalysis;
  const W = KA.weakText(en ? 'en' : 'ja');
  const T = en ? RESULT_TEXT.en : RESULT_TEXT.ja;
  const countText = n => en ? n + (n === 1 ? ' card' : ' cards') : n + '枚';
  loadHyakunin().then(poems => {
    if (!sec.isConnected) return;
    const list = KA.weakList().filter(x => poems[String(x.n)]);
    sec.innerHTML = '<h3 class="result-subtitle">' + escapeHtml(W.title) + '<span class="weak-count">' + countText(list.length) + '</span></h3>'
      + '<p class="ka-weak-desc">' + escapeHtml(W.desc) + '</p>'
      + (list.length
        ? '<div class="ka-list" data-fuda-view="list"><table><thead><tr><th scope="col">' + T.th[0] + '</th><th scope="col">' + T.th[1] + '</th></tr></thead><tbody>'
          + list.map(x => buildPoemRowHTML(poems[String(x.n)])).join('') + '</tbody></table></div>' // eslint-disable-line no-undef
          + '<div class="res-fuda-grid" data-fuda-view="fuda">' + list.map(x => FudaCards.cardHTML(poems[String(x.n)], {
            note: W.note(x.ok, x.recent), noteClass: 'fuda-note-ng', lang: en ? 'en' : 'ja', number: true,
          })).join('') + '</div>'
        : '<p class="weak-none">' + escapeHtml(W.none) + '</p>')
      + (KA.hasWeakRecord() ? '<p class="ka-weak-clear-row"><button type="button" class="ka-weak-clear">' + escapeHtml(W.clear) + '</button></p>' : '');
    sec.querySelectorAll('a[href]').forEach(a => { a.target = '_blank'; a.rel = 'noopener'; });
    sec.addEventListener('click', e => {
      if (e.target.closest('.ka-weak-clear')) {
        if (!window.confirm(W.confirm)) return;
        KA.clearWeak();
        updateFilterCounts();   // 「あなたの苦手札」は0首になり、選べなくなる
        sec.querySelectorAll('.ka-list, .res-fuda-grid, .weak-none, .ka-weak-clear-row').forEach(el => el.remove());
        sec.querySelector('.weak-count').textContent = countText(0);
        sec.insertAdjacentHTML('beforeend', '<p class="weak-none">' + escapeHtml(W.cleared) + '</p>');
        return;
      }
      // 和歌を押すと現代語訳を開閉（今回の歌の一覧と同じ）
      const td = e.target.closest('td[data-has-modern]');
      if (!td) return;
      const el = td.querySelector('.modern-text');
      const toggle = td.querySelector('.modern-toggle');
      const isOpen = el.style.display !== 'none';
      el.style.display = isOpen ? 'none' : 'block';
      toggle.textContent = isOpen ? T.open : T.shut;
      td.classList.toggle('is-open', !isOpen);
    });
    fuda.refresh();
  }).catch(() => { if (sec.isConnected) sec.remove(); });
}

// ============================================================
// エフェクト — 射抜いたときの煙、花火（だんごゲームと同じ）
// ============================================================
function spawnSmokePuff(cx, cy) {
  const app = state.pixiApp;
  if (!app) return;
  const particles = [];
  const palette = [0xffb6c1, 0xffffff, 0x9bc97e, 0xffe6b8, 0xd9b8ff];
  for (let i = 0; i < 26; i++) {
    const gfx = new PIXI.Graphics();
    const color = palette[Math.floor(Math.random() * palette.length)];
    const r = 3 + Math.random() * 6;
    gfx.beginFill(color, 0.75 + Math.random() * 0.2);
    gfx.drawCircle(0, 0, r);
    gfx.endFill();
    gfx.x = cx + (Math.random() - 0.5) * 10;
    gfx.y = cy + (Math.random() - 0.5) * 10;
    app.stage.addChild(gfx);
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.6 + Math.random() * 2.2;
    particles.push({
      gfx, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.6,
      life: 1.0, decay: 0.012 + Math.random() * 0.012, grow: 0.06 + Math.random() * 0.08,
    });
  }
  const tick = () => {
    let anyAlive = false;
    for (const p of particles) {
      if (p.life <= 0) continue;
      p.life -= p.decay;
      p.vy += 0.01; p.vx *= 0.98;
      p.gfx.x += p.vx; p.gfx.y += p.vy;
      p.gfx.scale.set(1 + (1 - p.life) * p.grow * 4);
      p.gfx.alpha = Math.max(0, p.life);
      if (p.life > 0) anyAlive = true;
    }
    if (!anyAlive) {
      app.ticker.remove(tick);
      particles.forEach(p => { if (p.gfx.parent) app.stage.removeChild(p.gfx); });
    }
  };
  app.ticker.add(tick);
}

function spawnFirework(cx, cy, scale) {
  const app = state.pixiApp;
  if (!app) return;
  const particles = [];
  const count = Math.floor(30 + scale * 40);
  const maxSpeed = 2.4 + scale * 4.2;
  const palettes = [
    [0xff9fbb, 0xffe0e8, 0xffffff],
    [0x9bc97e, 0xd4f0c0, 0xffffff],
    [0xffe6b8, 0xfff3d6, 0xffffff],
    [0xd9b8ff, 0xf0e0ff, 0xffffff],
  ];
  const palette = palettes[Math.floor(Math.random() * palettes.length)];

  const flash = new PIXI.Graphics();
  flash.beginFill(0xffffff, 0.85);
  flash.drawCircle(0, 0, Math.max(8, 16 * scale));
  flash.endFill();
  flash.x = cx; flash.y = cy;
  app.stage.addChild(flash);
  gsap.to(flash, { alpha: 0, duration: 0.22, onComplete: () => { if (flash.parent) app.stage.removeChild(flash); } });

  for (let i = 0; i < count; i++) {
    const gfx = new PIXI.Graphics();
    const color = palette[Math.floor(Math.random() * palette.length)];
    const r = Math.max(1, (1.2 + Math.random() * 1.6) * Math.min(scale * 0.7, 1.6));
    gfx.beginFill(color, 0.95);
    gfx.drawCircle(0, 0, r);
    gfx.endFill();
    gfx.x = cx + (Math.random() - 0.5) * 6;
    gfx.y = cy + (Math.random() - 0.5) * 6;
    app.stage.addChild(gfx);
    const angle = Math.random() * Math.PI * 2;
    const speed = (0.35 + Math.random() * 0.9) * maxSpeed;
    particles.push({ gfx, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1.0, decay: 0.0045 + Math.random() * 0.007 });
  }
  const tick = () => {
    let anyAlive = false;
    for (const p of particles) {
      if (p.life <= 0) continue;
      p.life -= p.decay;
      p.vy += 0.05; p.vx *= 0.994;
      p.gfx.x += p.vx; p.gfx.y += p.vy;
      p.gfx.alpha = Math.max(0, p.life * p.life);
      if (p.life > 0) anyAlive = true;
    }
    if (!anyAlive) {
      app.ticker.remove(tick);
      particles.forEach(p => { if (p.gfx.parent) app.stage.removeChild(p.gfx); });
    }
  };
  app.ticker.add(tick);
}

// ============================================================
// サウンド（Web Audio。使えないブラウザだけ <audio>。だんごゲームと同じしくみ）
// ============================================================
const SOUND_FILES = {
  hit:    { src: 'sound/kozutsumi.mp3',       volume: 0.45 }, // プレイヤーが正しい札を射抜いたとき
  cpuHit: { src: 'sound/wadaiko_kaka.mp3',    volume: 0.35 }, // ロボットが正しい札を射抜いたとき
  poem:   { src: 'sound/wadaiko_kaka.mp3',    volume: 0.5 },  // 歌の全文を出すとき
  miss:   { src: 'sound/miss.mp3',            volume: 0.5 },  // 違う札を射たとき
  fuda:   { src: 'sound/appear.mp3',          volume: 0.4 },  // 取り札が奥から現れるとき
  clear:  { src: 'sound/hyoushigi.mp3',       volume: 0.5 },  // 勝ち
  perfect: { src: 'sound/hanabi_renzoku.mp3', volume: 0.45 }, // 百発百中で勝ち
  lose:   { src: 'sound/defeat.mp3',          volume: 0.5 },  // 負け
};
const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;
let audioUnlocked = false;
const soundBuffers = {};

try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* 未対応 */ }

function loadSounds() {
  if (!AudioCtxClass) return;
  try { audioCtx = new AudioCtxClass(); } catch (e) { audioCtx = null; return; }
  Object.entries(SOUND_FILES).forEach(([key, { src }]) => {
    fetch(src)
      .then(res => res.arrayBuffer())
      .then(data => new Promise((resolve, reject) => audioCtx.decodeAudioData(data, resolve, reject)))
      .then(buffer => { soundBuffers[key] = buffer; })
      .catch(() => { /* 読み込めなかった音は <audio> で鳴らす */ });
  });
}
loadSounds();

function unlockSounds() {
  if (!audioCtx) return;
  if (audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
  if (!audioUnlocked) {
    const silent = audioCtx.createBufferSource();
    silent.buffer = audioCtx.createBuffer(1, 1, 22050);
    silent.connect(audioCtx.destination);
    silent.start(0);
    audioUnlocked = true;
  }
}

function playSound(key, rate = 1) {
  const { src, volume } = SOUND_FILES[key];
  const buffer = soundBuffers[key];
  if (audioCtx && buffer) {
    if (audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = audioCtx.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(audioCtx.destination);
    source.start(0);
    return;
  }
  const audio = new Audio(src);
  audio.volume = volume;
  audio.play().catch(() => {});
}

// 矢を放つ音。音のファイルはないので作る：
//   ・弦の「ビン」：低い音が一瞬鳴って下がる
//   ・矢の「ヒュッ」：雑音を高い音から低い音へ絞る
// 最後にコンプレッサー（リミッター）を通して、大きくしても音が割れないようにする。
let shootNoise = null;
let shootLimiter = null;
const SHOOT_VOLUME = 3.2;  // 「ヒュッ」の大きさ（リミッターで頭を抑えるので、1 を超えても割れない）
const TWANG_VOLUME = 1.0;  // 弦の「ビン」の大きさ
function getShootLimiter() {
  if (shootLimiter) return shootLimiter;
  shootLimiter = audioCtx.createDynamicsCompressor();
  shootLimiter.threshold.value = -6;
  shootLimiter.knee.value = 4;
  shootLimiter.ratio.value = 12;
  shootLimiter.attack.value = 0.002;
  shootLimiter.release.value = 0.12;
  shootLimiter.connect(audioCtx.destination);
  return shootLimiter;
}

function playShootSound(volume = 1) {
  if (!audioCtx) return;
  if (audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
  if (!shootNoise) {
    const len = Math.floor(audioCtx.sampleRate * 0.35);
    shootNoise = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const d = shootNoise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  const out = getShootLimiter();
  const t = audioCtx.currentTime;

  // 矢の「ヒュッ」
  const src = audioCtx.createBufferSource();
  src.buffer = shootNoise;
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.4;
  filter.frequency.setValueAtTime(3400, t);
  filter.frequency.exponentialRampToValueAtTime(650, t + 0.3);
  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(SHOOT_VOLUME * volume, t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  src.start(t);
  src.stop(t + 0.35);

  // 弦の「ビン」
  const osc = audioCtx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(190, t);
  osc.frequency.exponentialRampToValueAtTime(95, t + 0.12);
  const og = audioCtx.createGain();
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(TWANG_VOLUME * volume, t + 0.005);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  osc.connect(og);
  og.connect(out);
  osc.start(t);
  osc.stop(t + 0.16);
}

// ============================================================
// ユーティリティ
// ============================================================
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

init();
