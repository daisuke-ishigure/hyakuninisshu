/* ============================================================
   上の句だんご - kaminoku-dango.js
   下の句をお題にして、上の句（三句）を順番に串へ刺していくゲーム。
   jokotoba-dango.js のゲームエンジンを流用し、データは五句並べ
   （js/kaminoku.json）から読み込む。
   PixiJS 7 + GSAP 3 を使用
   ============================================================ */

// ============================================================
// ビューポート高さの実測同期
// ------------------------------------------------------------
// iOS Safari の CSS dvh 単位は、初回描画時やツールバーの出し引き直後に
// 実際の表示領域より大きい値を返すことがあり、#game-section が画面より
// 縦に詰まって（下に空白ができて）お題表示が隠れる不具合の原因になる。
// visualViewport の実測値を --vh100 に書き込み、CSS 側はそれを使う。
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
let CARD_WIDTH = 108;

const DIFFICULTIES = {
  easy:   { laneCount: 2, fallMax: 15, fallMin: 12, spawnGap: 1900 },
  normal: { laneCount: 3, fallMax: 13, fallMin: 10, spawnGap: 1600 },
  hard:   { laneCount: 4, fallMax: 11, fallMin: 8,  spawnGap: 1300 },
};

const DANGO_COLORS = ['color-pink', 'color-white', 'color-green'];
const CLEAR_TARGET = 5; // このお団子の数を完成させたら大花火クリア演出
const FALL_SPEED_UP = 1.2; // 札の落ちる速さの倍率（DIFFICULTIES の fallMin/fallMax をこの値で割る）
const CARD_COUNT_UP = 1.2; // 同時に落ちている札の枚数の倍率（平均。laneCount にこの値を掛けた枚数になる）
const KUSHI_SPEED = 16;   // 串の移動速度(px/フレーム)
const ALIGN_RANGE  = 60;  // 「今狙っている札」をハイライト・突き上げで狙える範囲(px)

// 串の団子数が少ないほど団子を大きく描く（[直径px, 団子どうしの重なりpx]）
const DANGO_SIZE_TABLE = {
  pc:     { 2: [110, 7],  3: [76, 7],  4: [59, 7]  },
  base:   { 2: [90, 6],   3: [62, 6],  4: [48, 6]  },
  mobile: { 2: [80, 5],   3: [55, 5],  4: [43, 5]  },
};
// #dango-stack の bottom オフセット（串の持ち手部分）と同じ値
const DANGO_HANDLE = { pc: 46, base: 36, mobile: 30 };

function getSizeTier() {
  if (window.innerWidth > 1000) return 'pc';
  if (window.innerWidth > 600) return 'base';
  return 'mobile';
}

function getDangoBallMetrics(segmentCount) {
  const tier = getSizeTier();
  const table = DANGO_SIZE_TABLE[tier];
  const n = Math.min(4, Math.max(2, segmentCount));
  return { size: table[n][0], overlap: table[n][1] };
}

// 串を「完成時の団子の高さぴったり」に合わせ、先端が団子で隠れるようにする
function updateKushiHeight() {
  if (!state.currentPoem) return;
  const segCount = state.currentPoem.segments.length;
  const tier = getSizeTier();
  const { size, overlap } = getDangoBallMetrics(segCount);
  // flex-direction:column-reverse + margin-bottom:-overlap は各要素すべてに
  // 適用される（先頭要素もコンテナ端でオーバーラップ分めり込む）ため、
  // 実際の描画高さは N×(size-overlap) になる（N-1個分ではない）
  const stackHeight = segCount * (size - overlap);
  const kushi = document.getElementById('kushi');
  if (kushi) kushi.style.height = (DANGO_HANDLE[tier] + stackHeight) + 'px';
}

// 串の「持ち手部分を除いた、実際に団子が並ぶ範囲」の下端Y（#dango-areaのbottom値）
const DANGO_AREA_BOTTOM = 14;

// 串の先端（一番上）のY座標（ゲームエリア上端からの距離）
function getKushiTipY() {
  const kushi = document.getElementById('kushi');
  const kushiHeight = kushi ? kushi.getBoundingClientRect().height : 150;
  return getGameHeight() - DANGO_AREA_BOTTOM - kushiHeight;
}

function getKushiHalfWidth() {
  const el = document.getElementById('dango-area');
  return el ? el.offsetWidth / 2 : 30;
}

function updateKushiDOM() {
  const el = document.getElementById('dango-area');
  if (el) el.style.left = state.kushiX + 'px';
}

// ============================================================
// ゲーム状態
// ============================================================
let allPoems = [];
let gameInitialized = false;

const state = {
  difficulty: 'normal',
  odaiMode: 'normal',    // お題の出し方：'normal'（下の句の文字）／'fuda'（取り札）
  cards: [],
  segmentPool: [],       // { text, poemId } の全候補（ダミー抽出用）
  poemQueue: [],
  currentPoem: null,
  targetIndex: 0,
  dangoCount: 0,
  running: false,
  cooldownUntil: 0,
  pixiApp: null,
  kushiX: 0,
  moveLeft: false,
  moveRight: false,
  stabbing: false,
  tiltVelocity: 0,
  tiltTarget: 0,
  orientationEnabled: false,
  score: 0,     // 得点
  combo: 0,     // 今のコンボ数（続けて正解した枚数）
  maxCombo: 0,  // このゲームでの最高コンボ
  completedPoems: [], // このゲームで完成させた歌（クリア後の一覧に出す）
};

let targetedCard = null; // 現在、串と横位置が合っている落下中の札
// 直前に正解の札を出した位置。次の正解の札は、ここ以外の位置に出す
let lastCorrectLane = null;

// 短冊のフォントサイズ（CSSの .card-text / @media 指定値と対応）
const CARD_FONT_TABLE = { pc: 22, base: 17, mobile: 15 };
// 短冊の縦方向の余白合計（border×2 + padding(縦)×2。CSSの .card の値と対応）
const CARD_CHROME_TABLE = { pc: 30, base: 26, mobile: 20 };

// 文字数に応じた短冊の高さ（幅と同じ値を最小値にする）
function getCardHeight(text) {
  const tier = getSizeTier();
  const fontSize = CARD_FONT_TABLE[tier];
  const chrome = CARD_CHROME_TABLE[tier];
  const textHeight = text.length * fontSize * 1.3;
  return Math.max(CARD_WIDTH, Math.ceil(textHeight + chrome));
}

// ============================================================
// 画面幅に応じてカード幅を設定
// ============================================================
function initCardSize() {
  if (window.innerWidth > 1000) {
    CARD_WIDTH = 70;
  } else if (window.innerWidth > 600) {
    CARD_WIDTH = 56;
  } else {
    CARD_WIDTH = 44;
  }
}

function getGameSection() { return document.getElementById('game-section'); }
function getGameWidth()   { return getGameSection().clientWidth; }
function getGameHeight()  { return getGameSection().clientHeight; }

function getGameArea() {
  const w = Math.min(900, getGameWidth());
  return { left: (getGameWidth() - w) / 2, width: w };
}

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
// お題の出し方（kaminoku-dango.html／_en.html。ボタンがないページでは常に「通常」）
// ------------------------------------------------------------
// normal：下の句を文字で出す　fuda：かるたの取り札（js/karuta.json の torihuda）を出す
// 選んだ方は localStorage に覚えておき、次に開いたときも同じにする。
// ============================================================
const ODAI_MODE_KEY = 'kaminokuDangoOdaiMode';
// 取り札の文字（torihuda は js/karuta.json の決まった文字で、<br> と span だけなので innerHTML で入れてよい）。
// 6文字以上の行は、平体（縦に縮める）と字間つめを両方かけて、5文字の行とちょうど同じ長さにそろえる
// （js/karuta_game_new.js の fitMojikan と同じ考え方。札の中の字の大きさはすべて em なので、ここで計算できる）。
const FUDA_LETTER_SPACING = 0.4; // em。css/dango-jokotoba.css の #odai-fuda p の letter-spacing と同じ値にする
const FUDA_REF_CHARS = 5;        // そろえる相手の行の文字数
const FUDA_MIN_SCALE = 0.88;     // 平体の下限（これより縮める分は字間をつめる）
function fudaHtml(torihuda) {
  const L = FUDA_LETTER_SPACING;
  const ref = FUDA_REF_CHARS;
  return torihuda.split(/<br\s*\/?>/i).map(part => {
    const text = part.replace(/<[^>]+>/g, '');
    const n = [...text].length;
    if (n <= ref) return text;
    const target = ref + (ref - 1) * L;     // 5文字の行の、1文字目の上端〜最後の文字の下端（em）
    const natural = n + (n - 1) * L;        // 同じ字間で n 文字書いたときの長さ
    const k = Math.min(1, Math.max(FUDA_MIN_SCALE, target / natural));
    const ls = (target / k - n) / (n - 1);  // 平体をかけたあとで target になる字間
    return '<span style="display:inline-block;white-space:nowrap;letter-spacing:' + ls.toFixed(3) + 'em;'
      + 'height:' + (ref * (1 + L)).toFixed(3) + 'em;transform:scaleY(' + k.toFixed(3) + ');transform-origin:top">'
      + text + '</span>';
  }).join('<br>');
}

// ------------------------------------------------------------
// 取り札のお題は出しっぱなしにせず（落ちてくる札が見えなくなるので）、歌が変わるたびに
// 画面の奥から手前へ飛んできて中央に大きく出て、すっと消える。プレイヤーは札を覚えて遊ぶ。
// 札（#odai-fuda）は最初に出すときに #fuda-stage（ゲーム画面全体に重ねた透明な台）へ移す。
// ------------------------------------------------------------
const FUDA_SHOW_SECONDS = { easy: 2.6, normal: 1.8, hard: 1.2 }; // 札が止まって見えている時間（難易度別）
let fudaTimeline = null;

function hideFudaPrompt() {
  const el = document.getElementById('odai-fuda');
  if (!el) return;
  if (fudaTimeline) { fudaTimeline.kill(); fudaTimeline = null; }
  el.classList.add('hidden');
}

// again：「札を表示」ボタンで見直すとき（待たずにすぐ出す）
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
  el.innerHTML = '<p>' + fudaHtml(poem.torifuda) + '</p>';
  el.classList.remove('hidden');
  const hold = FUDA_SHOW_SECONDS[state.difficulty] || FUDA_SHOW_SECONDS.normal;
  // 完成した歌の全文（#poem-reveal）が消えるのを少し待ってから、奥から飛んでくる
  const start = again ? 0 : 0.3;
  const fly = again ? 0.6 : 0.9; // 奥から手前まで来る時間
  fudaTimeline = gsap.timeline()
    .set(el, { transformPerspective: 900, z: -1400, scale: 1.5, opacity: 0,
               rotationX: 30, rotationY: -55, rotationZ: -6, filter: 'blur(0px)' })
    .to(el, { z: 0, opacity: 1, duration: fly, ease: 'power3.out' }, start)
    // 飛んでくる間、縦・横・奥行きの軸でゆらゆらと揺れて、だんだん正面で止まる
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
    .call(playFudaSound, null, start)
    .to(el, { scale: 1.65, opacity: 0, filter: 'blur(4px)', duration: 0.45, ease: 'power1.in' }, start + fly + hold)
    .add(() => {
      el.classList.add('hidden');
      gsap.set(el, { clearProps: 'filter' });
      fudaTimeline = null;
    });
}

// 右上の「札を表示」ボタン：札を忘れたときに、今の歌の取り札をもう一度出す。
// ボタンはゲーム画面（#game-section）の中にあるので、押しても刺す・串を動かす操作にならないよう、イベントを外へ伝えない。
function setupFudaShowButton() {
  const btn = document.getElementById('fuda-show-btn');
  if (!btn) return;
  ['touchstart', 'touchmove', 'touchend'].forEach(type => btn.addEventListener(type, e => e.stopPropagation(), { passive: true }));
  btn.addEventListener('mousedown', e => e.preventDefault()); // フォーカスを取らない（Space／Enter で刺す操作がボタンに取られないように）
  btn.addEventListener('click', e => {
    e.stopPropagation();
    unlockSounds();
    if (state.running && state.currentPoem) showFudaPrompt(state.currentPoem, true);
  });
}

function setOdaiMode(mode) {
  state.odaiMode = mode === 'fuda' ? 'fuda' : 'normal';
  document.querySelectorAll('.mode-btn').forEach(b => {
    b.classList.toggle('selected', b.dataset.mode === state.odaiMode);
  });
  try { localStorage.setItem(ODAI_MODE_KEY, state.odaiMode); } catch (e) { /* 保存できなくても遊べる */ }
}

// ============================================================
// 起動
// ============================================================
async function init() {
  initCardSize();

  const [res, torifudaByNum] = await Promise.all([
    fetch('js/kaminoku.json?20261024-03'),
    // 取り札バージョン用。読み込めなくても「通常」で遊べるようにする
    document.querySelector('.mode-btn')
      ? fetch('js/karuta.json?20240620').then(r => r.json()).catch(() => ({}))
      : Promise.resolve({}),
  ]);
  const raw = await res.json();
  // 五句並べの5句データから、上の句（1〜3句目＝刺していく札）と
  // 下の句（4〜5句目＝お題として表示）を組み立てる
  allPoems = raw.map(poem => ({
    id: poem.id,
    poet: poem.poet,
    phrases: poem.phrases,
    segments: poem.phrases.slice(0, 3),
    target: poem.phrases[3] + ' ' + poem.phrases[4],
    torifuda: torifudaByNum[poem.id] ? torifudaByNum[poem.id].torihuda : '', // 「わかころも<br>てはつゆに<br>ぬれつつ」の形
  }));

  buildSegmentPool();

  document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', () => setDifficulty(btn.dataset.diff));
  });

  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => setOdaiMode(btn.dataset.mode));
  });
  if (document.querySelector('.mode-btn')) {
    let saved = null;
    try { saved = localStorage.getItem(ODAI_MODE_KEY); } catch (e) { /* 読めなければ「通常」 */ }
    if (saved) setOdaiMode(saved);
  }

  document.getElementById('start-btn').addEventListener('click', async () => {
    unlockSounds();
    await requestOrientationPermission();
    startGame();
  });

  setupInput();
  setupFudaShowButton();
}

// ============================================================
// 札を速く落とす（早送り）
// ------------------------------------------------------------
// PC：↓キーを押している間だけ速くなる。
// スマホ・タブレット：下にスワイプして、指を画面に置いている間だけ速くなる（指を離すと元に戻る）。
// 落ちている札の落下アニメーションの速さ（timeScale）を上げ、次の札を出すまでの間隔も同じだけ縮める。
// ============================================================
const FAST_FALL_RATE = 3;      // 速くしたときの倍率
const SWIPE_DOWN_MIN = 40;     // 下スワイプとみなす縦の移動量(px)
let fastByKey = false;
let fastByTouch = false;

function getFallRate() { return (fastByKey || fastByTouch) ? FAST_FALL_RATE : 1; }

function updateFastFall() {
  const rate = getFallRate();
  for (const card of state.cards) {
    if (card.state === 'falling' && card.fallTween) {
      gsap.to(card.fallTween, { timeScale: rate, duration: 0.2, overwrite: true });
    }
  }
  let badge = document.getElementById('fast-badge');
  if (!badge) {
    badge = document.createElement('span');
    badge.id = 'fast-badge';
    badge.className = 'hidden';
    badge.textContent = isEnPage() ? '▼▼ Fast' : '▼▼ 高速';
    document.getElementById('score-line').appendChild(badge);
  }
  badge.classList.toggle('hidden', rate === 1);
}

function setFastByKey(on) {
  if (fastByKey === on) return;
  fastByKey = on;
  updateFastFall();
}

function setFastByTouch(on) {
  if (fastByTouch === on) return;
  fastByTouch = on;
  updateFastFall();
}

function resetFastFall() {
  fastByKey = false;
  fastByTouch = false;
  updateFastFall();
}

// ============================================================
// 串の左右移動・入力処理
// ============================================================
function setupInput() {
  document.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft'  || e.key === 'a' || e.key === 'A') state.moveLeft  = true;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.moveRight = true;
    if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'Enter') { e.preventDefault(); tryStab(); }
    if (e.key === 'ArrowDown' && state.running) { e.preventDefault(); setFastByKey(true); }
  });
  document.addEventListener('keyup', e => {
    if (e.key === 'ArrowLeft'  || e.key === 'a' || e.key === 'A') state.moveLeft  = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') state.moveRight = false;
    if (e.key === 'ArrowDown') setFastByKey(false);
  });
  // 別のウィンドウに移ると keyup が届かないことがあるので、そのときは戻す
  window.addEventListener('blur', () => setFastByKey(false));

  const section = document.getElementById('game-section');
  let touchX = 0;
  let touchMoved = false;
  let touchStartX = 0;
  let touchStartY = 0;
  let touchVertical = false; // この指の動きを上下のスワイプ（早送りの切り替え）として扱っている
  section.addEventListener('touchcancel', () => setFastByTouch(false));
  section.addEventListener('touchstart', e => {
    touchX = e.touches[0].clientX;
    touchMoved = false;
    touchStartX = touchX;
    touchStartY = e.touches[0].clientY;
    touchVertical = false;
  }, { passive: true });
  section.addEventListener('touchmove', e => {
    if (!state.running) return;
    // 縦に大きく動かしたら上下のスワイプ：下なら速く、上なら元の速さ。その指では串を動かさない
    const totalDx = e.touches[0].clientX - touchStartX;
    const totalDy = e.touches[0].clientY - touchStartY;
    if (!touchVertical && Math.abs(totalDy) >= SWIPE_DOWN_MIN && Math.abs(totalDy) > Math.abs(totalDx) * 1.5) {
      touchVertical = true;
      touchMoved = true;
      setFastByTouch(totalDy > 0);
    }
    if (touchVertical) return;
    const dx = e.touches[0].clientX - touchX;
    if (Math.abs(dx) > 4) touchMoved = true;
    touchX = e.touches[0].clientX;
    // 傾き操作が有効でも、指のドラッグで動かせるようにする
    // （ジャイロのないタブレットなどで傾きの値が届かず、串を動かせなくなるため）
    moveKushiBy(dx);
  }, { passive: true });
  // タップのたびに unlockSounds() を呼び、iOS で止まった音の再生（AudioContext）を戻す
  section.addEventListener('touchend', () => {
    unlockSounds();
    setFastByTouch(false); // 指を離したら元の速さに戻す
    if (!touchMoved) tryStab();
  });

  // PC: ドラッグでない単純クリックで刺す
  section.addEventListener('click', () => { unlockSounds(); tryStab(); });
}

// ============================================================
// タップ／クリックで串を真上へ突き上げ、狙っている札を刺す
// ============================================================
function tryStab() {
  if (!state.running || state.stabbing) return;
  if (Date.now() < state.cooldownUntil) return;

  const dangoArea = document.getElementById('dango-area');
  const card = targetedCard;

  if (!card || card.state !== 'falling') {
    // 何も狙っていない時の空振り演出
    state.stabbing = true;
    gsap.to(dangoArea, {
      y: -30, duration: 0.14, ease: 'power2.out',
      onComplete: () => gsap.to(dangoArea, {
        y: 0, duration: 0.18, ease: 'power2.in',
        onComplete: () => { state.stabbing = false; },
      }),
    });
    return;
  }

  state.stabbing = true;
  const cardCenterY = gsap.getProperty(card.el, 'y') + card.height / 2;
  const lift = Math.max(20, getKushiTipY() - cardCenterY);

  gsap.to(dangoArea, {
    y: -lift,
    duration: 0.16,
    ease: 'power2.out',
    onComplete: () => {
      handleCardCatch(card, card.slot);
      gsap.to(dangoArea, {
        y: 0,
        duration: 0.22,
        ease: 'power2.in',
        onComplete: () => { state.stabbing = false; },
      });
    },
  });
}

function moveKushiBy(dx) {
  const ga = getGameArea();
  const halfW = getKushiHalfWidth();
  const max = ga.left + ga.width - halfW;
  const min = ga.left + halfW;
  state.kushiX = Math.max(min, Math.min(max, state.kushiX + dx));
  updateKushiDOM();
}

function moveKushi(delta = 1) {
  let dx = 0;
  if (state.moveLeft)  dx -= KUSHI_SPEED;
  if (state.moveRight) dx += KUSHI_SPEED;
  // 傾きから求めた速さ（tiltTarget）へ毎コマ少しずつ近づける。センサーの細かいぶれで
  // 速さがガタつかず、センサーの値が届く回数が端末によって違っても同じ速さになる
  const tt = state.tiltTarget || 0;
  state.tiltVelocity = (Math.abs(tt) < 0.01 && Math.abs(state.tiltVelocity) < 0.05)
    ? 0 : state.tiltVelocity + (tt - state.tiltVelocity) * 0.3;
  dx += state.tiltVelocity;
  if (dx !== 0) moveKushiBy(dx * Math.min(3, delta || 1));
}

// ============================================================
// 傾きセンサー（スマホ）
// ============================================================
async function requestOrientationPermission() {
  if (typeof DeviceOrientationEvent === 'undefined') return;
  if (typeof DeviceOrientationEvent.requestPermission === 'function') {
    try {
      const result = await DeviceOrientationEvent.requestPermission();
      if (result === 'granted') activateOrientationSensor();
    } catch (e) { /* 拒否時はドラッグ操作にフォールバック */ }
  } else {
    activateOrientationSensor();
  }
}

// 画面の向き（縦・横）に合わせて「画面から見た左右の傾き」を返す。
// deviceorientation の gamma は端末本来の向き（iPad・スマホは縦）を基準にした値なので、
// 横向きで持つと gamma は「手前・奥への傾き」になってしまう。
// タブレットを横向き・少し後ろに倒して持つと gamma が常に数十度になり、
// 串（プレイヤー）が端へ張り付いて動かせなくなるため、画面の回転角で軸を選び直す。
// 傾きの角度から移動速度（px/フレーム）を求める。
// ・TILT_DEAD 未満は手ぶれとみなして止める
// ・TILT_MAX で最高速（45°まで倒すと画面が見にくいので、ふだん傾ける範囲で最高速が出るようにする）
// ・その間は曲線（TILT_CURVE 乗）で増やす。少し傾けたときはゆっくり動いて狙いを合わせやすく、
//   大きく傾けるほどぐっと速くなるので、傾き加減で速さを調整していることが体感しやすい
const TILT_DEAD = 2;
const TILT_MAX = 25;
const TILT_CURVE = 1.7;
function tiltToVelocity(tilt, maxSpeed) {
  const a = Math.abs(tilt);
  if (a < TILT_DEAD) return 0;
  const r = Math.min(1, (a - TILT_DEAD) / (TILT_MAX - TILT_DEAD));
  return Math.sign(tilt) * Math.pow(r, TILT_CURVE) * maxSpeed;
}

function getScreenTilt(e) {
  if (e.beta === null || e.gamma === null) return null;
  // 回転角は window.orientation を優先する。iPad の Safari では screen.orientation.angle が
  // 傾きセンサーの基準（縦向き）とずれた値になり、縦向き・横向きとも串が勝手に流れたため。
  // window.orientation が無いブラウザだけ screen.orientation.angle を使う。
  let angle = 0;
  if (typeof window.orientation === 'number') angle = window.orientation;
  else if (screen.orientation && typeof screen.orientation.angle === 'number') angle = screen.orientation.angle;
  switch (((angle % 360) + 360) % 360) {
    case 90:  return e.beta;
    case 270: return -e.beta;
    case 180: return -e.gamma;
    default:  return e.gamma;
  }
}

function activateOrientationSensor() {
  if (state.orientationEnabled) return; // リプレイのたびにリスナーが重複登録されるのを防ぐ
  window.addEventListener('deviceorientation', e => {
    const tilt = getScreenTilt(e);
    if (!state.running || tilt === null) return;
    state.tiltTarget = tiltToVelocity(tilt, KUSHI_SPEED); // 実際の速さは移動処理で毎コマなめらかに近づける
  });
  state.orientationEnabled = true;
}

function buildSegmentPool() {
  state.segmentPool = [];
  allPoems.forEach(poem => {
    poem.segments.forEach((text, idx) => {
      state.segmentPool.push({ text, poemId: poem.id, idx });
    });
  });
}

// ============================================================
// ゲーム開始 / リスタート
// ============================================================
function startGame() {
  // スタート画面でスクロールしていた場合、その位置が残ったままゲーム画面に
  // 切り替わると（iOS Safari で）お題表示が画面外に隠れる不具合になるためリセット
  window.scrollTo(0, 0);
  // 傾き検知の許可ダイアログ表示などでツールバーの状態が変わった直後の
  // 可能性があるため、ゲーム画面を出す直前に高さを測り直す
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
  clearDangoStack();

  const poemRevealEl = document.getElementById('poem-reveal');
  gsap.killTweensOf(poemRevealEl);
  poemRevealEl.classList.add('hidden');

  state.dangoCount    = 0;
  resetScore();
  resetFastFall();
  state.completedPoems = [];
  state.running       = true;
  state.cooldownUntil = 0;
  state.moveLeft      = false;
  state.moveRight     = false;
  state.poemQueue     = shuffle([...allPoems]);

  const ga = getGameArea();
  state.kushiX = ga.left + ga.width / 2;
  updateKushiDOM();

  pickNextPoem();

  lastCorrectLane = null;

  spawnGeneration++;
  lastSpawnAt = performance.now();
  pendingSpawns = 0;
  const firstCount = getTargetCardCount();
  const gap = DIFFICULTIES[state.difficulty].spawnGap;
  for (let i = 0; i < firstCount; i++) scheduleSpawn(i * gap * 0.6);

  state.pixiApp.ticker.remove(gameLoop);
  state.pixiApp.ticker.add(gameLoop);
}

// ============================================================
// ゲームループ — 串の移動と衝突判定を毎フレーム行う
// ============================================================
// delta は PixiJS の ticker が渡す経過フレーム数（60fps で 1）。
// 画面の更新回数が端末によって違っても、同じ傾きなら同じ速さで動くように掛ける
function gameLoop(delta) {
  if (!state.running) return;
  moveKushi(delta);
  checkAlignment();
  keepCardsFlowing();
}

// 札が途切れないようにする（ゲームループから毎コマ呼ぶ）。
// 補充は「札が1枚なくなったとき」なので、札がそろって落ちている間は新しい札が出ず、
// 間が空いて退屈になることがあった。最後に札が出てから SPAWN_MAX_GAP 秒たっても
// 次の札が出ていなければ、上から1枚出す。ただし同時に落ちている札が
// laneCount + 1 枚（getTargetCardCount の最大と同じ）に達しているときは出さない。
const SPAWN_MAX_GAP = { easy: 5, normal: 2.8, hard: 2.2 }; // 秒
let lastSpawnAt = 0;
function keepCardsFlowing() {
  if (pendingSpawns > 0) return;
  if (performance.now() - lastSpawnAt < SPAWN_MAX_GAP[state.difficulty] * 1000 / getFallRate()) return;
  const falling = state.cards.filter(c => c.state === 'falling').length;
  if (falling >= DIFFICULTIES[state.difficulty].laneCount + 1) return;
  lastSpawnAt = performance.now(); // 出すまでの間に何度も予約しないよう、ここで更新しておく
  scheduleSpawn(0);
}

// ============================================================
// 次のお題（歌）を選ぶ
// ============================================================
function pickNextPoem() {
  if (state.poemQueue.length === 0) {
    state.poemQueue = shuffle([...allPoems]);
  }
  state.currentPoem = state.poemQueue.shift();
  state.targetIndex = 0;
  updateOdaiUI();
  if (state.odaiMode === 'fuda') showFudaPrompt(state.currentPoem);
  updateKushiHeight();
  ensureCorrectCard();
}

function updateOdaiUI() {
  const poem = state.currentPoem;
  const odaiText = document.getElementById('odai-text');
  const odaiFuda = document.getElementById('odai-fuda');
  const odaiLabel = document.getElementById('odai-label');
  if (!odaiLabel.dataset.normal) odaiLabel.dataset.normal = odaiLabel.textContent;
  const showFuda = !!(odaiFuda && poem && state.odaiMode === 'fuda' && poem.torifuda);
  odaiText.textContent = poem ? poem.target : '';
  odaiText.classList.toggle('hidden', showFuda);
  // 取り札そのものは歌が変わったときだけ showFudaPrompt で出す（刺すたびに出し直さない）
  if (odaiFuda && !showFuda) hideFudaPrompt();
  const showBtn = document.getElementById('fuda-show-btn');
  if (showBtn) showBtn.classList.toggle('hidden', !showFuda);
  odaiLabel.textContent = showFuda ? (isEnPage() ? 'Prompt (Torifuda)' : 'お題（取り札）') : odaiLabel.dataset.normal;

  const dotsWrap = document.getElementById('progress-dots');
  dotsWrap.innerHTML = '';

  // やさしいモードでは、次に刺すべき句の一文字目をヒントとして表示する
  const hintEl = document.getElementById('hint-text');
  if (poem && state.difficulty === 'easy' && state.targetIndex < poem.segments.length) {
    const nextWord = poem.segments[state.targetIndex];
    hintEl.textContent = document.documentElement.lang === 'en'
      ? 'Hint: "' + nextWord[0] + '"'
      : 'ヒント：「' + nextWord[0] + '」';
    hintEl.classList.remove('hidden');
  } else {
    hintEl.classList.add('hidden');
  }

  if (!poem) return;
  poem.segments.forEach((_, i) => {
    const dot = document.createElement('span');
    dot.className = 'progress-dot' + (i < state.targetIndex ? ' done' : '');
    dotsWrap.appendChild(dot);
  });
}

// ============================================================
// PixiJS 初期化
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
  const petalField = document.getElementById('petal-field');
  petalField.insertAdjacentElement('afterend', app.view);
  state.pixiApp = app;
}

// ============================================================
// 花びら（CSS アニメーション）
// ============================================================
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
// 落下速度
// ============================================================
function getFallDuration() {
  const d = DIFFICULTIES[state.difficulty];
  return (d.fallMin + Math.random() * (d.fallMax - d.fallMin)) / FALL_SPEED_UP;
}

// ============================================================
// 現在アクティブな札の中に「正解の次の札」があるか
// ============================================================
function hasCorrectCardActive() {
  if (!state.currentPoem) return false;
  // 歌の完成後、次のお題に切り替わるまでの一瞬は「今刺すべき句」が存在しない
  if (state.targetIndex >= state.currentPoem.segments.length) return true;
  const correctText = state.currentPoem.segments[state.targetIndex];
  return state.cards.some(c => c.state === 'falling' && c.text === correctText && c.poemId === state.currentPoem.id);
}

// ============================================================
// 札の生成（上からふわふわ落下）
// ============================================================
// 札が落ちる位置の数。同時に落ちる札は最大で laneCount + 1 枚（getTargetCardCount）なので、
// それより1つ多くして、常に「空いている位置」が残るようにする
function getPositionCount() {
  return DIFFICULTIES[state.difficulty].laneCount + 2;
}

// 同時に落ちている札の目標枚数。laneCount 枚か、1枚多い laneCount + 1 枚のどちらかを選び、
// 時間で見た平均が laneCount × CARD_COUNT_UP 枚になるようにする
// （やさしい 2.4枚・ふつう 3.6枚・つよい 4.8枚）。
// 札が多い間は札がなくなるのも早く、1枚多い状態は短く終わるので、選ぶ確率は単純な
// n × (倍率 − 1) では足りない。(n + 1) × (1 − 1 / 倍率) にすると時間平均がちょうど合う
// （倍率 1.2 で 50%・67%・83%）
function getTargetCardCount() {
  const n = DIFFICULTIES[state.difficulty].laneCount;
  const extraChance = Math.min(1, (n + 1) * (1 - 1 / CARD_COUNT_UP));
  return n + (Math.random() < extraChance ? 1 : 0);
}

// 札を1枚降らせる。位置は、落下中の札が無い位置からランダムに選ぶ。
// 正解の札は、直前の正解の札と同じ位置には出さない（同じ位置に出続けると串を動かさずに済んでしまうため）
function spawnCard() {
  if (!state.running || !state.currentPoem) return;

  const positionCount = getPositionCount();
  let cardData;

  const needsCorrectCard = state.targetIndex < state.currentPoem.segments.length && !hasCorrectCardActive();
  if (needsCorrectCard) {
    const correctText = state.currentPoem.segments[state.targetIndex];
    cardData = { text: correctText, poemId: state.currentPoem.id, isCorrect: true };
  } else {
    const decoyPool = state.segmentPool.filter(s => {
      if (s.poemId === state.currentPoem.id && s.idx === state.targetIndex) return false;
      return true;
    });
    const pick = decoyPool[Math.floor(Math.random() * decoyPool.length)];
    const isActuallyCorrect = pick.poemId === state.currentPoem.id && pick.idx === state.targetIndex;
    cardData = { text: pick.text, poemId: pick.poemId, isCorrect: isActuallyCorrect };
  }

  const occupied = new Set(state.cards.filter(c => c.state === 'falling').map(c => c.slot));
  let freeSlots = [];
  for (let i = 0; i < positionCount; i++) {
    if (!occupied.has(i)) freeSlots.push(i);
  }
  if (cardData.isCorrect && freeSlots.length > 1) {
    freeSlots = freeSlots.filter(i => i !== lastCorrectLane);
  }
  if (freeSlots.length === 0) return; // 念のため：空いている位置がなければ出さない
  const slot = freeSlots[Math.floor(Math.random() * freeSlots.length)];
  if (cardData.isCorrect) lastCorrectLane = slot;
  lastSpawnAt = performance.now();

  const cardHeight = getCardHeight(cardData.text);

  const ga = getGameArea();
  const slotCenterX = ga.left + (ga.width / positionCount) * (slot + 0.5);
  const startY = -cardHeight - 20;

  const el = document.createElement('div');
  el.className = 'card';
  const textEl = document.createElement('div');
  textEl.className = 'card-text';
  textEl.textContent = cardData.text;
  el.appendChild(textEl);
  document.getElementById('card-area').appendChild(el);
  el.style.height = cardHeight + 'px';

  const swingAmp = 5 + Math.random() * 4;
  const swingDir = Math.random() < 0.5 ? 1 : -1;

  gsap.set(el, {
    x: slotCenterX - CARD_WIDTH / 2,
    y: startY,
    opacity: 0,
    rotation: swingDir * swingAmp * 0.5,
  });

  gsap.to(el, { opacity: 1, duration: 0.4, delay: 0.1 });

  const fallTween = gsap.to(el, {
    y: getGameHeight() + cardHeight,
    duration: getFallDuration(),
    ease: 'none',
    delay: 0.15,
    onComplete: () => {
      // 誰にもタップされず落ちきったら静かに消える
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

  const card = {
    slot, slotCenterX, el, fallTween, swingTween,
    state: 'falling',
    text: cardData.text,
    poemId: cardData.poemId,
    isCorrect: cardData.isCorrect,
    height: cardHeight,
  };
  state.cards.push(card);
}

// 札が1枚なくなるたびに呼ぶ。目標枚数（getTargetCardCount）に足りない分だけ、少しずつずらして出す。
// 目標より多いときは出さずに減るのを待つので、枚数は平均で laneCount × CARD_COUNT_UP 枚になる
let pendingSpawns = 0;   // 出す予定でまだ出ていない札の数
let spawnGeneration = 0; // ゲームを始め直すたびに増やし、前のゲームの予約が新しいゲームに札を出さないようにする
function replenishCard() {
  if (!state.running) return;
  const active = state.cards.filter(c => c.state === 'falling').length + pendingSpawns;
  const need = getTargetCardCount() - active;
  for (let i = 0; i < need; i++) scheduleSpawn(250 + Math.random() * 350 + i * 700);
  if (need <= 0) ensureCorrectCard(); // 枚数は足りていても、正解の札がなければ出す
}

// 次に刺す正解の札が画面になければ、すぐに出す。
// 札は「1枚なくなったら補充」なので、これが無いと、ハズレの札が下まで落ちきるまで
// （最大10秒ほど）正解の札が出てこず、待ち時間が退屈になっていた。
// 刺したあと・間違えて団子が崩れたあと・次の歌に変わったとき・補充しないときに呼ぶ。
function ensureCorrectCard() {
  if (!state.running || !state.currentPoem) return;
  if (state.targetIndex >= state.currentPoem.segments.length) return; // 歌が完成した直後（次の歌を待つ間）
  if (hasCorrectCardActive()) return;
  if (pendingSpawns > 0) return; // 出す予定の札がある：出すときに正解の札になる（spawnCard が判定する）
  const falling = state.cards.filter(c => c.state === 'falling').length;
  if (falling >= getPositionCount()) return; // 空いている位置がない：次に札がなくなったときの補充で出す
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
// 「今串が狙っている札」をハイライト（視覚フィードバックのみ）
// ============================================================
function checkAlignment() {
  let closest = null;
  let closestDist = ALIGN_RANGE;
  for (const card of state.cards) {
    if (card.state !== 'falling') continue;
    const dist = Math.abs(card.slotCenterX - state.kushiX);
    if (dist < closestDist) { closestDist = dist; closest = card; }
  }
  if (closest === targetedCard) return;
  if (targetedCard) targetedCard.el.classList.remove('aligned');
  targetedCard = closest;
  if (targetedCard) targetedCard.el.classList.add('aligned');
}

// ============================================================
// 得点とコンボ
// ------------------------------------------------------------
// 正解の札を刺すたびにコンボが1つ増え、刺した札の点数が上がっていく。
// 違う札を刺すとコンボは0に戻る（札を見送るだけなら切れない）。
// 1枚の点数：1コンボ目 100点、そこから1つごとに +50点、最高 500点（9コンボ目から）
// ============================================================
const SCORE_BASE = 100;
const SCORE_COMBO_STEP = 50;
const SCORE_MAX = 500;

function isEnPage() { return document.documentElement.lang === 'en'; }

function getStabPoints(combo) {
  return Math.min(SCORE_MAX, SCORE_BASE + SCORE_COMBO_STEP * (combo - 1));
}

function updateScoreUI() {
  document.getElementById('score-value').textContent = state.score.toLocaleString();
  const badge = document.getElementById('combo-badge');
  if (state.combo >= 2) {
    badge.textContent = isEnPage() ? state.combo + ' combo' : state.combo + 'コンボ';
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

// 正解の札を刺したときに呼ぶ。cx, cy は刺した札の中心（#game-section 内の座標）
function addStabScore(cx, cy) {
  state.combo++;
  if (state.combo > state.maxCombo) state.maxCombo = state.combo;
  const points = getStabPoints(state.combo);
  state.score += points;
  updateScoreUI();
  // 刺したのは何個目の団子か（state.targetIndex はこの後で1つ進む）
  playStabSound(state.targetIndex, state.currentPoem.segments.length);
  showScorePop(cx, cy, points, state.combo);
  if (state.combo % COMBO_MILESTONE === 0) showComboMilestone(state.combo);
  if (state.combo >= 2) {
    gsap.fromTo('#combo-badge', { scale: 1.45 }, { scale: 1, duration: 0.35, ease: 'back.out(3)' });
  }
}

// 5コンボごとの大きな演出（「お見事！」＋花火）
const COMBO_MILESTONE = 5;
function showComboMilestone(combo) {
  const words = isEnPage() ? ['Excellent!', 'Superb!', 'Masterful!'] : ['お見事！', 'あっぱれ！', '名人芸！'];
  const text = words[Math.min(words.length, combo / COMBO_MILESTONE) - 1];
  const el = document.createElement('div');
  el.className = 'combo-milestone';
  const textEl = document.createElement('div');
  textEl.className = 'milestone-text';
  textEl.textContent = text;
  const countEl = document.createElement('div');
  countEl.className = 'milestone-count';
  countEl.textContent = isEnPage() ? combo + ' combo' : combo + 'コンボ';
  el.appendChild(textEl);
  el.appendChild(countEl);
  getGameSection().appendChild(el);

  playSound('hanabi');
  const w = getGameWidth();
  const h = getGameHeight();
  spawnFirework(w * 0.28, h * 0.4, 1.0);
  setTimeout(() => spawnFirework(w * 0.72, h * 0.4, 1.0), 220);

  gsap.fromTo(el, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.35, ease: 'back.out(2.2)' });
  gsap.to(el, { opacity: 0, y: -30, duration: 0.5, delay: 1.1, onComplete: () => el.remove() });
}

function breakCombo() {
  state.combo = 0;
  updateScoreUI();
}

// 刺した場所に「+150 / 2コンボ！」を浮かび上がらせる。コンボが続くほど少し大きく出す
function showScorePop(cx, cy, points, combo) {
  const el = document.createElement('div');
  el.className = 'score-pop';
  const pointsEl = document.createElement('div');
  pointsEl.className = 'pop-points';
  pointsEl.textContent = '+' + points;
  el.appendChild(pointsEl);
  if (combo >= 2) {
    const comboEl = document.createElement('div');
    comboEl.className = 'pop-combo';
    comboEl.textContent = isEnPage() ? combo + ' combo!' : combo + 'コンボ！';
    el.appendChild(comboEl);
  }
  getGameSection().appendChild(el);

  const w = getGameWidth();
  const x = Math.max(60, Math.min(w - 60, cx)); // 画面の端で文字が切れないように
  // 札は画面の上のほうで刺すこともあるので、お題・得点の表示より下に出す（上に浮いて画面外へ消えないように）
  const odaiBottom = document.getElementById('odai-area').getBoundingClientRect().bottom
    - getGameSection().getBoundingClientRect().top;
  const y = Math.max(odaiBottom + 90, Math.min(getGameHeight() - 60, cy));
  const scale = 1 + Math.min(combo - 1, 8) * 0.07;
  gsap.set(el, { left: x, top: y, xPercent: -50, yPercent: -50, scale: scale * 0.5, opacity: 0 });
  gsap.to(el, { scale, opacity: 1, duration: 0.2, ease: 'back.out(2.5)' });
  gsap.to(el, { y: -70, duration: 1.0, ease: 'power1.out' });
  gsap.to(el, { opacity: 0, duration: 0.35, delay: 0.7, onComplete: () => el.remove() });
}

function resetScore() {
  state.score = 0;
  state.combo = 0;
  state.maxCombo = 0;
  updateScoreUI();
  const finalEl = document.getElementById('final-score');
  gsap.killTweensOf(finalEl);
  gsap.set(finalEl, { opacity: 0 });
}

// クリア時に得点と最高コンボを出す
function showFinalScore() {
  const el = document.getElementById('final-score');
  const score = state.score.toLocaleString();
  if (isEnPage()) {
    el.textContent = 'Score ' + score + (state.maxCombo >= 2 ? ' / Best combo ' + state.maxCombo : '');
  } else {
    el.textContent = '得点 ' + score + (state.maxCombo >= 2 ? '　最高 ' + state.maxCombo + 'コンボ' : '');
  }
  gsap.killTweensOf(el);
  gsap.fromTo(el, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.6, delay: 0.9, ease: 'power2.out' });
}

// ============================================================
// 札を捕らえた（串に刺さった）時の処理
// ============================================================
function handleCardCatch(card, slot) {
  if (!state.running) return;
  if (card.state !== 'falling') return;
  if (Date.now() < state.cooldownUntil) return;

  card.state = 'resolved';
  card.fallTween.kill();
  if (card.swingTween) card.swingTween.kill();
  if (card === targetedCard) {
    targetedCard.el.classList.remove('aligned');
    targetedCard = null;
  }

  if (card.isCorrect) {
    onCorrectTap(card, slot);
  } else {
    onWrongTap(card, slot);
  }
}

// ============================================================
// 正解 — 串に刺さる
// ============================================================
function onCorrectTap(card, slot) {
  card.el.classList.add('correct-flash');

  const cx = card.slotCenterX;
  const cy = gsap.getProperty(card.el, 'y') + card.height / 2;
  spawnSmokePuff(cx, cy);
  addStabScore(cx, cy);

  const dangoRect = document.getElementById('dango-area').getBoundingClientRect();
  const sectionRect = getGameSection().getBoundingClientRect();
  const targetX = dangoRect.left + dangoRect.width / 2 - sectionRect.left;
  const targetY = dangoRect.top - sectionRect.top;

  gsap.to(card.el, {
    x: targetX - CARD_WIDTH / 2,
    y: targetY - card.height / 2,
    scale: 0.15,
    opacity: 0,
    duration: 0.55,
    ease: 'power2.in',
    onComplete: () => {
      card.el.remove();
      state.cards = state.cards.filter(c => c !== card);
      replenishCard();
    },
  });

  addDangoBall();
  state.targetIndex++;
  updateOdaiUI();
  ensureCorrectCard();

  if (state.targetIndex >= state.currentPoem.segments.length) {
    setTimeout(() => completeDango(), 650);
  }
}

// ============================================================
// 不正解 — 串の団子が四方八方に飛び散る
// ============================================================
function onWrongTap(card, slot) {
  card.el.classList.add('wrong-flash');
  playMissSound();
  state.cooldownUntil = Date.now() + 600;

  gsap.to(card.el, {
    y: `+=${20}`,
    opacity: 0,
    rotation: `+=${(Math.random() < 0.5 ? -1 : 1) * 40}`,
    duration: 0.4,
    ease: 'power1.in',
    onComplete: () => {
      card.el.remove();
      state.cards = state.cards.filter(c => c !== card);
      replenishCard();
    },
  });

  scatterDango();
  breakCombo();
  state.targetIndex = 0;
  updateOdaiUI();
  ensureCorrectCard();
}

// ============================================================
// 串だんご — 追加・散乱・クリア
// ============================================================
function addDangoBall() {
  const stack = document.getElementById('dango-stack');
  const ball = document.createElement('div');
  const colorClass = DANGO_COLORS[stack.children.length % DANGO_COLORS.length];
  ball.className = 'dango-ball ' + colorClass;

  const segCount = state.currentPoem.segments.length;
  const { size, overlap } = getDangoBallMetrics(segCount);
  ball.style.width = size + 'px';
  ball.style.height = size + 'px';
  ball.style.marginBottom = -overlap + 'px';

  gsap.set(ball, { scale: 0 });
  stack.appendChild(ball);
  gsap.to(ball, { scale: 1, duration: 0.35, ease: 'back.out(2.5)' });
}

function clearDangoStack() {
  const stack = document.getElementById('dango-stack');
  gsap.killTweensOf(stack.children);
  stack.innerHTML = '';
}

function scatterDango() {
  const stack = document.getElementById('dango-stack');
  const balls = Array.from(stack.children);
  if (balls.length === 0) return;

  balls.forEach(ball => {
    const angle = Math.random() * Math.PI * 2;
    const dist = 60 + Math.random() * 90;
    document.body.appendChild(ball); // フロー外に出して自由に飛ばす
    const rect = stack.getBoundingClientRect();
    gsap.set(ball, { position: 'fixed', left: rect.left, top: rect.top, margin: 0, zIndex: 200 });
    gsap.to(ball, {
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist - 40,
      opacity: 0,
      rotation: (Math.random() - 0.5) * 260,
      duration: 0.65,
      ease: 'power2.out',
      onComplete: () => ball.remove(),
    });
  });
  stack.innerHTML = '';
}

// 団子完成のたびに、その歌の全文を一瞬（約1秒）表示する
function showPoemReveal(poem) {
  if (!poem || !poem.phrases) return;
  playPoemRevealSound();
  const el = document.getElementById('poem-reveal');
  document.getElementById('poem-reveal-text').innerHTML = poem.phrases.join('<br>');
  document.getElementById('poem-reveal-poet').textContent = poem.poet;
  gsap.killTweensOf(el);
  el.classList.remove('hidden');
  gsap.set(el, { opacity: 0 });
  gsap.to(el, {
    opacity: 1, duration: 0.25,
    onComplete: () => {
      gsap.to(el, {
        opacity: 0, duration: 0.4, delay: 1.0,
        onComplete: () => el.classList.add('hidden'),
      });
    },
  });
}

function completeDango() {
  const dangoRect = document.getElementById('dango-area').getBoundingClientRect();
  const sectionRect = getGameSection().getBoundingClientRect();
  const cx = dangoRect.left + dangoRect.width / 2 - sectionRect.left;
  const cy = dangoRect.top - sectionRect.top;
  spawnFirework(cx, cy, 1.1 + Math.random() * 0.6);

  showPoemReveal(state.currentPoem);

  state.completedPoems.push(state.currentPoem);
  state.dangoCount++;

  if (state.dangoCount >= CLEAR_TARGET) {
    triggerClear();
    return;
  }

  setTimeout(() => {
    gsap.to('#dango-stack', {
      opacity: 0, duration: 0.4,
      onComplete: () => {
        clearDangoStack();
        gsap.set('#dango-stack', { opacity: 1 });
        pickNextPoem();
      },
    });
  }, 1000);
}

// ============================================================
// クリア後の「今回の歌」一覧
// ------------------------------------------------------------
// このゲームで完成させた歌（お題は団子が完成するまで変わらないので、登場した歌と同じ）を、
// 得点と一緒にスタート画面の上に出す。
// 表は対戦ゲームの「振り返り」（js/karuta-analysis.js）と同じ list.html の表：
//   1行は js/list-rows.js（英語は js/list-rows_en.js）の buildPoemRowHTML で作り、データは js/hyakunin.json。
//   歌番号を押すと解説ページが新しいタブで開き、和歌を押すと現代語訳（と決まり字）が開閉する。
//   見た目は css/karuta-analysis.css の .ka-list。
// ============================================================
const HYAKUNIN_JSON = 'js/hyakunin.json?20261112-01';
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
    hyakuninPromise.catch(() => { hyakuninPromise = null; }); // 失敗したら次のクリアで読み直す
  }
  return hyakuninPromise;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

const RESULT_TEXT = {
  ja: {
    title: '今回の歌', again: 'もう一度あそぶ', th: ['番号', '和歌・作者'], open: '▼ 現代語訳', shut: '▲ 閉じる',
    hint: '歌番号を押すと、その歌の解説ページが新しいタブで開きます。和歌を押すと、現代語訳と決まり字が表示されます。',
    error: '歌の一覧を読み込めませんでした。',
  },
  en: {
    title: 'Poems in this game', again: 'Play again', th: ['No.', 'Poem / Poet'], open: '▼ translation', shut: '▲ close',
    hint: 'Tap a poem number to open that poem\'s page in a new tab. Tap a poem to show its translation and kimariji.',
    error: 'Could not load the list of poems.',
  },
};

function renderResults() {
  const box = document.getElementById('result-box');
  if (!box || state.completedPoems.length === 0) return;
  const en = isEnPage();
  const T = en ? RESULT_TEXT.en : RESULT_TEXT.ja;
  const nums = state.completedPoems.map(p => String(p.id));

  const diffBtn = document.querySelector('.diff-btn[data-diff="' + state.difficulty + '"]');
  const modeBtn = state.odaiMode === 'fuda' ? document.querySelector('.mode-btn.selected') : null;
  const diffText = [diffBtn, modeBtn].filter(Boolean).map(b => b.textContent.trim()).join(en ? ', ' : '・');
  const score = state.score.toLocaleString();
  const summary = en
    ? 'Score ' + score + (state.maxCombo >= 2 ? ' / Best combo ' + state.maxCombo : '') + (diffText ? ' (' + diffText + ')' : '')
    : '得点 ' + score + (state.maxCombo >= 2 ? '　最高 ' + state.maxCombo + 'コンボ' : '') + (diffText ? '（' + diffText + '）' : '');

  box.innerHTML =
    '<h2 class="result-title">' + T.title + '</h2>'
    + '<p class="result-summary">' + escapeHtml(summary) + '</p>'
    + '<p class="result-note">' + T.hint + '</p>'
    + '<div class="ka-list"></div>'
    + '<button type="button" class="action-btn result-again">' + T.again + '</button>';
  box.querySelector('.result-again').addEventListener('click', () => document.getElementById('start-btn').click());
  box.classList.remove('hidden');

  const list = box.querySelector('.ka-list');
  loadHyakunin().then(poems => {
    if (!list.isConnected) return;
    const rows = nums.filter(n => poems[n]).map(n => buildPoemRowHTML(poems[n])).join(''); // eslint-disable-line no-undef
    list.innerHTML = '<table><thead><tr><th scope="col">' + T.th[0] + '</th><th scope="col">' + T.th[1] + '</th></tr></thead>'
      + '<tbody>' + rows + '</tbody></table>';
    // 解説ページは、この結果を残したまま新しいタブで開く
    list.querySelectorAll('a[href]').forEach(a => { a.target = '_blank'; a.rel = 'noopener'; });
    // 和歌を押すと現代語訳を開閉（list.html と同じ。開いている間だけ決まり字を見せる）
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

// ============================================================
// クリア演出（5串完成）
// ============================================================
function triggerClear() {
  state.running = false;
  playClearSound();
  for (const card of state.cards) {
    if (card.fallTween) card.fallTween.kill();
    gsap.killTweensOf(card.el);
    gsap.to(card.el, { opacity: 0, duration: 0.4 });
  }

  const w = getGameWidth();
  const h = getGameHeight();
  const bursts = [
    { xr: 0.5,  yr: 0.5,  delay: 0    },
    { xr: 0.25, yr: 0.35, delay: 350  },
    { xr: 0.75, yr: 0.35, delay: 650  },
    { xr: 0.35, yr: 0.62, delay: 1000 },
    { xr: 0.65, yr: 0.62, delay: 1300 },
  ];
  bursts.forEach(({ xr, yr, delay }) => {
    setTimeout(() => spawnFirework(w * xr, h * yr, 1.6 + Math.random() * 1.2), delay);
  });

  showFinalScore();
  const msg = document.getElementById('clear-msg');
  gsap.killTweensOf(msg);
  gsap.fromTo(msg, { opacity: 0 }, { opacity: 1, duration: 0.8, delay: 0.3, ease: 'power2.out' });

  setTimeout(() => {
    gsap.to(msg, { opacity: 0, duration: 0.5 });
    gsap.to('#final-score', { opacity: 0, duration: 0.5 });
    clearDangoStack();
    document.getElementById('game-section').classList.add('hidden');
    document.body.classList.remove('game-active');
    document.getElementById('start-section').classList.remove('hidden');
    renderResults();
    window.scrollTo(0, 0);
  }, 4200);
}

// ============================================================
// エフェクト — 正解時のカラフルな煙幕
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
      life: 1.0, decay: 0.012 + Math.random() * 0.012,
      grow: 0.06 + Math.random() * 0.08,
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

// ============================================================
// エフェクト — 花火爆発（三色だんご完成時）
// ============================================================
function spawnFirework(cx, cy, scale) {
  const app = state.pixiApp;
  if (!app) return;
  const particles = [];

  const count    = Math.floor(30 + scale * 40);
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
// サウンド
// ============================================================
// 効果音は Web Audio API で鳴らす（使えないブラウザだけ <audio> で鳴らす）。
// 以前は <audio> 要素を使い回し、「はじめる」のタップで無音再生→停止してアンロックしていたが、
// iPad などで音がときどき鳴らなかった。アンロックの完了が遅れると直後に鳴らした音まで止めたり、
// ミュートのまま鳴らしたりするうえ、他の音や画面の切り替えで止まった再生を戻す処理もなかったため。
// Web Audio は音源をメモリに展開しておき、毎回新しく再生するので、重なっても途切れず遅れも少ない。
// iOS では AudioContext が止まる（suspended / interrupted）ことがあるので、タップのたびに resume() する。
const SOUND_FILES = {
  stab:  { src: 'sound/kozutsumi.mp3',     volume: 0.4 },
  clear: { src: 'sound/hyoushigi.mp3',     volume: 0.5 },
  poem:  { src: 'sound/wadaiko_kaka.mp3',  volume: 0.5 },
  miss:  { src: 'sound/miss.mp3',          volume: 0.5 },  // 違う札を刺したとき
  hanabi:{ src: 'sound/hanabi.mp3',        volume: 0.35 }, // 5コンボごとの演出
  fuda:  { src: 'sound/shakeen.mp3',       volume: 0.4 },  // 取り札が奥から現れるとき（取り札モード）。キラッと光るような音
};
const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;
let audioUnlocked = false;
const soundBuffers = {};

// Web Audio は iPhone の消音モードで鳴らなくなるため、<audio> と同じく鳴るようにする（Safari 16.4+）
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* 未対応 */ }

function loadSounds() {
  if (!AudioCtxClass) return;
  try { audioCtx = new AudioCtxClass(); } catch (e) { audioCtx = null; return; }
  Object.entries(SOUND_FILES).forEach(([key, { src }]) => {
    fetch(src)
      .then(res => res.arrayBuffer())
      // 古い Safari は Promise 版の decodeAudioData に対応していないのでコールバック形式で呼ぶ
      .then(data => new Promise((resolve, reject) => audioCtx.decodeAudioData(data, resolve, reject)))
      .then(buffer => { soundBuffers[key] = buffer; })
      .catch(() => { /* 読み込めなかった音は <audio> で鳴らす */ });
  });
}
loadSounds();

// ユーザー操作（「はじめる」や札を刺すタップ）の中で呼び、音を鳴らせる状態にする
function unlockSounds() {
  if (!audioCtx) return;
  if (audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
  if (!audioUnlocked) {
    // 古い iOS は、ユーザー操作の中で一度何か再生しないと音が出ないため、無音を1回鳴らす
    const silent = audioCtx.createBufferSource();
    silent.buffer = audioCtx.createBuffer(1, 1, 22050);
    silent.connect(audioCtx.destination);
    silent.start(0);
    audioUnlocked = true;
  }
}

// rate は再生速度。1より大きいほど音が高くなる（コンボの音に使う）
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
  // Web Audio が使えない／まだ読み込み中のとき。毎回新しい <audio> で鳴らす
  const audio = new Audio(src);
  audio.volume = volume;
  if (rate !== 1) { audio.preservesPitch = false; audio.playbackRate = rate; }
  audio.play().catch(() => {});
}

// 刺す音の高さは「その串の何個目の団子か」で決める。1個目がいちばん低く、最後の団子がいちばん高い。
// 団子2個：ド→ソ　団子3個：ド→ミ→ソ（1串ごとに同じ節になり、リズムが取りやすい）
const STAB_SCALES = { 2: [0, 7], 3: [0, 4, 7] }; // 半音の数
function playStabSound(index = 0, count = 3) {
  const scale = STAB_SCALES[count] || STAB_SCALES[3];
  const semitone = scale[Math.min(index, scale.length - 1)];
  playSound('stab', Math.pow(2, semitone / 12));
}
function playMissSound() { playSound('miss'); }
function playClearSound() { playSound('clear'); }
function playPoemRevealSound() { playSound('poem'); }
function playFudaSound() { playSound('fuda'); } // 取り札が奥から現れるとき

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
