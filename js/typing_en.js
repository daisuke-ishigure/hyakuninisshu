/**
 * Kimariji Typing (English)
 */

let allSongs = [];
let filteredSongs = [];
let targetSong = { answer: "", displayVerse: "", revealVerse: "", cardColor: "" };
let answerCandidates = []; // [{str, idx}] 正規形＋濁音バリアントを並行追跡
let solvedCount = 0;
let isPlaying = false;
let gameActive = false; // ゲームボード表示中（問題間の待機も含む）
let questionStartTime;
let completedQuestions = []; // [{song, timeTaken}]
let TOTAL_QUESTIONS = 10;
let selectedColor = "すべて";
let gameMode = "A"; // "A": 上の句→下の句  "B": 下の句→上の句決まり字  "C": 下の句→上の句全文
let songQueue = []; // シャッフル済みの出題キュー（重複なし）
let showRomaji = false; // true: 答えを最初から表示（既定は隠す）
let reviewMode = false; // 苦手札だけの復習モード

// ── 苦手札・覚えた札の記録 ─────────────────────────────────────
// ページを開いている間だけメモリに保持する（localStorage 等には保存しない）。
// 再読み込み・ページを閉じると消えるので、結果は次回に残らない。
const cardRecords = new Map(); // id -> "weak" | "learned"

// ── ヒント ──────────────────────────────────────────────────────
const HINT_MISS_LIMIT = 3;   // 同じ位置でこの回数ミスしたら次の1文字を表示
const HINT_IDLE_MS = 5000;   // この時間入力が止まったら次の1文字を表示
let missCount = 0;     // この問題のミス総数
let missAtPos = 0;     // 現在位置での連続ミス数
let hintUsed = false;  // この問題でヒントを使ったか
let hintEnd = 0;       // ここ（文字位置）までの答えを表示する
let idleTimer = null;

// ── ひらがな → ローマ字変換 ──────────────────────────────────────
const KANA_MAP = [
  ["きゃ","kya"],["きゅ","kyu"],["きょ","kyo"],
  ["しゃ","sha"],["しゅ","shu"],["しょ","sho"],
  ["ちゃ","cha"],["ちゅ","chu"],["ちょ","cho"],
  ["にゃ","nya"],["にゅ","nyu"],["にょ","nyo"],
  ["ひゃ","hya"],["ひゅ","hyu"],["ひょ","hyo"],
  ["みゃ","mya"],["みゅ","myu"],["みょ","myo"],
  ["りゃ","rya"],["りゅ","ryu"],["りょ","ryo"],
  ["ぎゃ","gya"],["ぎゅ","gyu"],["ぎょ","gyo"],
  ["じゃ","ja"], ["じゅ","ju"], ["じょ","jo"],
  ["びゃ","bya"],["びゅ","byu"],["びょ","byo"],
  ["ぴゃ","pya"],["ぴゅ","pyu"],["ぴょ","pyo"],
  ["あ","a"],["い","i"],["う","u"],["え","e"],["お","o"],
  ["か","ka"],["き","ki"],["く","ku"],["け","ke"],["こ","ko"],
  ["さ","sa"],["し","shi"],["す","su"],["せ","se"],["そ","so"],
  ["た","ta"],["ち","chi"],["つ","tsu"],["て","te"],["と","to"],
  ["な","na"],["に","ni"],["ぬ","nu"],["ね","ne"],["の","no"],
  ["は","ha"],["ひ","hi"],["ふ","fu"],["へ","he"],["ほ","ho"],
  ["ま","ma"],["み","mi"],["む","mu"],["め","me"],["も","mo"],
  ["や","ya"],["ゆ","yu"],["よ","yo"],
  ["ら","ra"],["り","ri"],["る","ru"],["れ","re"],["ろ","ro"],
  ["わ","wa"],["ゐ","i"],["ゑ","e"],["を","o"],
  ["ん","n"],
  ["が","ga"],["ぎ","gi"],["ぐ","gu"],["げ","ge"],["ご","go"],
  ["ざ","za"],["じ","ji"],["ず","zu"],["ぜ","ze"],["ぞ","zo"],
  ["だ","da"],["ぢ","di"],["づ","du"],["で","de"],["ど","do"],
  ["ば","ba"],["び","bi"],["ぶ","bu"],["べ","be"],["ぼ","bo"],
  ["ぱ","pa"],["ぴ","pi"],["ぷ","pu"],["ぺ","pe"],["ぽ","po"],
];

function kanaToRomaji(str) {
  let result = "";
  let i = 0;
  while (i < str.length) {
    let matched = false;
    if (i + 1 < str.length) {
      const two = str.slice(i, i + 2);
      const found = KANA_MAP.find(([k]) => k === two);
      if (found) { result += found[1]; i += 2; matched = true; }
    }
    if (!matched) {
      const one = str[i];
      const found = KANA_MAP.find(([k]) => k === one);
      if (found) result += found[1];
      i++;
    }
  }
  return result;
}

// ── バリアント生成 ───────────────────────────────────────────
const VOICED_PAIRS = [
  ['ha', 'wa']
];

function generateVoicedVariants(answer) {
  const variants = new Set([answer]);
  for (const [a, b] of VOICED_PAIRS) {
    for (const [from, to] of [[a, b], [b, a]]) {
      let i = 0;
      while ((i = answer.indexOf(from, i)) !== -1) {
        variants.add(answer.slice(0, i) + to + answer.slice(i + from.length));
        i += from.length;
      }
    }
  }
  // mu→n は末尾のみ（語中の mu は変換しない）
  if (answer.endsWith('mu')) {
    variants.add(answer.slice(0, -2) + 'n');
  }
  return [...variants];
}

// ── 色の表示ラベル（内部値は日本語のまま） ──────────────────────
const COLOR_LABELS_EN = { "すべて": "All", "黄": "Yellow", "ピンク": "Pink", "青": "Blue", "橙": "Orange", "緑": "Green" };

// ── データ読み込み ──────────────────────────────────────────────
fetch('../js/kimariji.json?20261028-01')
  .then(res => {
    if (!res.ok) throw new Error('Network response was not ok');
    return res.json();
  })
  .then(data => {
    allSongs = data;
    showStartScreen();
  })
  .catch(err => {
    console.error("Failed to load data:", err);
    const container = document.getElementById('quiz-container');
    if (container) {
      container.innerHTML = `<div style="text-align:center; padding:50px;"><p>Data not found</p></div>`;
    }
  });

// ── スタート画面 ────────────────────────────────────────────────
function showStartScreen() {
  isPlaying = false;
  gameActive = false;
  setPageHeaderVisible(true);
  const container = document.getElementById('quiz-container');
  const colors = ["すべて", "黄", "ピンク", "青", "橙", "緑"];

  container.innerHTML = `
    <div style="font-family: 'Noto Sans JP', sans-serif;">

      <p style="color: #666; margin-bottom: 8px; text-align: center;">Choose a mode</p>
      <div style="display: flex; justify-content: center; gap: 10px; margin-bottom: 20px; flex-wrap: wrap;">
        <button class="mode-select-btn" data-mode="A"
          style="width:160px; padding: 10px 16px; cursor: pointer; border: 2px solid #B82343;
                 background: ${ gameMode === 'A' ? '#B82343' : '#fff' };
                 color: ${ gameMode === 'A' ? '#fff' : '#B82343' };
                 border-radius: 8px; font-size: 0.85rem; font-weight: bold; line-height: 1.4; transition: 0.2s;">
          See upper verse,<br>type lower verse
        </button>
        <button class="mode-select-btn" data-mode="B"
          style="width:160px; padding: 10px 16px; cursor: pointer; border: 2px solid #0984e3;
                 background: ${ gameMode === 'B' ? '#0984e3' : '#fff' };
                 color: ${ gameMode === 'B' ? '#fff' : '#0984e3' };
                 border-radius: 8px; font-size: 0.85rem; font-weight: bold; line-height: 1.4; transition: 0.2s;">
          See lower verse,<br>type kimariji
        </button>
        <button class="mode-select-btn" data-mode="C"
          style="width:160px; padding: 10px 16px; cursor: pointer; border: 2px solid #27ae60;
                 background: ${ gameMode === 'C' ? '#27ae60' : '#fff' };
                 color: ${ gameMode === 'C' ? '#fff' : '#27ae60' };
                 border-radius: 8px; font-size: 0.85rem; font-weight: bold; line-height: 1.4; transition: 0.2s;">
          See lower verse,<br>type upper verse
        </button>
      </div>

      <p style="color: #666; margin-bottom: 8px; text-align: center;">Choose a card color</p>
      <div style="display: flex; justify-content: center; gap: 10px; margin-bottom: 20px; flex-wrap: wrap;">
        ${colors.map(c => `
          <button class="color-select-btn" data-color="${c}"
            style="padding: 8px 16px; cursor: pointer; border: 2px solid ${getColorCode(c)};
                   background: ${c === selectedColor ? getColorCode(c) : '#fff'};
                   color: ${c === selectedColor ? (c === '黄' ? '#333' : '#fff') : '#333'};
                   border-radius: 20px; font-weight: bold; transition: 0.2s;">
            ${COLOR_LABELS_EN[c]}
          </button>
        `).join('')}
      </div>

      <p style="color: #666; margin: 0 0 10px; text-align: center;">Choose the number of questions to start</p>
      <div style="display: flex; justify-content: center; gap: 15px;">
        ${[3, 5, 10].map(num => `
          <button class="start-btn" data-num="${num}"
            style="width:80px; padding: 12px 0; font-size: 1rem; cursor: pointer;
                   background-color: #e8e0d4; color: #333; border: none;
                   border-radius: 8px; box-shadow: 0 4px 0 #b8a898;">
            ${num} Qs
          </button>
        `).join('')}
      </div>

      <div style="text-align:center; margin-top:24px;">
        <label style="font-size:1rem; color:#666; cursor:pointer; display:inline-flex; align-items:center; gap:6px;">
          <input type="checkbox" id="show-romaji-checkbox" ${showRomaji ? 'checked' : ''}
                 style="-webkit-appearance: auto; appearance: auto; width:1rem; height:1rem; cursor:pointer;">
          Show the answer in romaji from the start
        </label>
        <p style="font-size:0.8rem; color:#888; margin:4px 0 0;">
          The answer is hidden. If you get stuck, press the “Hint” button (or Enter) to reveal the next word.<br>
          A letter is also revealed after ${HINT_MISS_LIMIT} misses in a row, or after ${HINT_IDLE_MS / 1000} seconds without input.
        </p>
      </div>

      ${recordPanelHtml()}
    </div>`;
}

// ── 記録パネル（スタート画面） ──────────────────────────────────
function songsWithStatus(status) {
  return allSongs.filter(s => cardRecords.get(s.id) === status);
}

function recordChip(s, color) {
  return `<span style="display:inline-block; margin:2px; padding:2px 8px; border-radius:12px;
                       border:1px solid ${color}; color:${color}; font-size:0.8rem; background:#fff;">
            ${s.id}. ${s.type_kimariji_gendai}</span>`;
}

function recordPanelHtml() {
  const weak = songsWithStatus("weak");
  const learned = songsWithStatus("learned");
  const note = `<p style="font-size:0.75rem; color:#999; margin:8px 0 0;">
      Your record is kept only while this page is open. It is cleared when you reload or close the page.</p>`;

  if (weak.length === 0 && learned.length === 0) {
    return `<div style="margin:24px auto 0; max-width:460px; text-align:center;">
      <p style="font-size:0.85rem; color:#888; margin:0;">
        Cards where you used a hint or missed ${HINT_MISS_LIMIT}+ times are recorded as “Needs Work”; cards you typed smoothly are recorded as “Learned”.
      </p>${note}</div>`;
  }

  return `
    <div style="margin:24px auto 0; max-width:460px; border:1px solid #e0d8c8; border-radius:8px; padding:12px 14px; background:#fdf8f2; text-align:center;">
      <p style="margin:0 0 6px; font-weight:bold; color:#333;">This Session</p>
      <p style="margin:0 0 4px; font-size:0.9rem; color:#B82343;">Needs Work: ${weak.length}</p>
      <div style="margin-bottom:8px;">${weak.map(s => recordChip(s, '#B82343')).join('')}</div>
      <p style="margin:0 0 4px; font-size:0.9rem; color:#488056;">Learned: ${learned.length}</p>
      <div style="margin-bottom:10px;">${learned.map(s => recordChip(s, '#488056')).join('')}</div>
      <button class="review-start-btn" ${weak.length === 0 ? 'disabled' : ''}
        style="padding:10px 18px; font-size:0.95rem; font-weight:bold; border:none; border-radius:8px;
               cursor:${weak.length === 0 ? 'default' : 'pointer'};
               background:${weak.length === 0 ? '#ddd' : '#B82343'}; color:#fff;">
        Review Only Weak Cards (${weak.length})
      </button>
      <p style="font-size:0.75rem; color:#888; margin:6px 0 0;">Uses the mode selected above (the color filter is ignored).</p>
      <button class="record-reset-btn"
        style="margin-top:10px; padding:4px 12px; font-size:0.8rem; border:1px solid #ccc; border-radius:6px; background:#fff; color:#666; cursor:pointer;">
        Clear Record
      </button>
      ${note}
    </div>`;
}

function getColorCode(colorName) {
  const codes = {
    "すべて": "#B82343", "黄": "#f1c40f", "ピンク": "#e84393",
    "青": "#0984e3", "橙": "#e67e22", "緑": "#27ae60"
  };
  return codes[colorName] || "#444";
}

// ── イベントリスナー ────────────────────────────────────────────
document.addEventListener('change', (e) => {
  if (e.target.id === 'show-romaji-checkbox') {
    showRomaji = e.target.checked;
  }
});

function startGame(queue) {
  songQueue = queue;
  TOTAL_QUESTIONS = queue.length;
  solvedCount = 0;
  completedQuestions = [];
  nextQuestion();

  const container = document.getElementById('quiz-container');
  if (container) {
    container.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

document.addEventListener('click', (e) => {
  if (e.target.closest('.hint-btn')) {
    showHint(true);
    return;
  }

  const recBtn = e.target.closest('.rec-btn');
  if (recBtn) {
    const id = Number(recBtn.getAttribute('data-id'));
    const status = recBtn.getAttribute('data-status');
    if (cardRecords.get(id) === status) cardRecords.delete(id);
    else cardRecords.set(id, status);
    refreshRecordButtons(id);
    return;
  }

  if (e.target.classList.contains('review-start-btn')) {
    const weak = songsWithStatus("weak");
    if (weak.length === 0) return;
    reviewMode = true;
    startGame(fyShuffle([...weak]));
    return;
  }

  if (e.target.classList.contains('record-reset-btn')) {
    if (confirm('Clear your “Needs Work” / “Learned” record?')) {
      cardRecords.clear();
      showStartScreen();
    }
    return;
  }

  if (e.target.classList.contains('mode-select-btn')) {
    gameMode = e.target.getAttribute('data-mode');
    showStartScreen();
  }

  if (e.target.classList.contains('color-select-btn')) {
    selectedColor = e.target.getAttribute('data-color');
    showStartScreen();
  }

  if (e.target.classList.contains('start-btn')) {
    TOTAL_QUESTIONS = parseInt(e.target.getAttribute('data-num'));
    filteredSongs = (selectedColor === "すべて")
      ? [...allSongs]
      : allSongs.filter(s => s.color === selectedColor);

    if (filteredSongs.length === 0) {
      alert("No data available.");
      return;
    }

    // シャッフルして出題キューを作成（重複なし）
    reviewMode = false;
    startGame(fyShuffle([...filteredSongs]).slice(0, TOTAL_QUESTIONS));
  }
});

// <br> 位置を記録しながらローマ字変換
function romajiWithBreaks(str) {
  const parts = (str || '').split(/<br>/);
  const rParts = parts.map(p => kanaToRomaji(p.replace(/<[^>]+>/g, '')).toLowerCase());
  const answer = rParts.join('');
  const breakPositions = [];
  let pos = 0;
  for (let i = 0; i < rParts.length - 1; i++) {
    pos += rParts[i].length;
    breakPositions.push(pos);
  }
  return { answer, breakPositions };
}

// type_shimonoku_gendai（スペース区切りローマ字）をパース
function parseGendaiType(str) {
  return { answer: (str || '').toLowerCase(), breakPositions: [] };
}

// お題表示用：スペース区切りローマ字を行ごとに<br>で表示
function toDisplayRomaji(str) {
  return (str || '').trim().split(/\s+/).join('<br>');
}

// ── 問題作成 ────────────────────────────────────────────────────
function nextQuestion() {
  if (solvedCount >= TOTAL_QUESTIONS) {
    showResults();
    return;
  }

  const song = songQueue[solvedCount];

  if (gameMode === "A") {
    const { answer, breakPositions } = parseGendaiType(song.type_shimonoku_gendai);
    targetSong = {
      song,
      answer,
      breakPositions,
      displayVerse: song.kami_no_ku || "",
      displayRomaji: toDisplayRomaji(song.type_kakminoku_gendai),
      displayLabel: "Upper Verse",
      revealVerse: song.shimo_no_ku_kana || "",
      revealLabel: "Lower Verse",
      cardColor: getColorCode(song.color),
    };
  } else if (gameMode === "B") {
    const { answer, breakPositions } = parseGendaiType(song.type_kimariji_gendai);
    targetSong = {
      song,
      answer,
      breakPositions,
      displayVerse: song.shimo_no_ku || "",
      displayRomaji: toDisplayRomaji(song.type_shimonoku_gendai),
      displayLabel: "Lower Verse",
      revealVerse: song.kami_no_ku_kana || "",
      revealLabel: "Upper Verse",
      cardColor: getColorCode(song.color),
    };
  } else {
    const { answer, breakPositions } = parseGendaiType(song.type_kakminoku_gendai);
    targetSong = {
      song,
      answer,
      breakPositions,
      displayVerse: song.shimo_no_ku || "",
      displayRomaji: toDisplayRomaji(song.type_shimonoku_gendai),
      displayLabel: "Lower Verse",
      revealVerse: song.kami_no_ku_kana || "",
      revealLabel: "Upper Verse",
      cardColor: getColorCode(song.color),
    };
  }

  // 正規形＋濁音バリアントを候補として登録
  answerCandidates = generateVoicedVariants(targetSong.answer).map(str => ({ str, idx: 0 }));

  missCount = 0;
  missAtPos = 0;
  hintUsed = false;
  hintEnd = 0;

  gameActive = true;
  renderBoard();
  isPlaying = true;
  questionStartTime = gameMode === "B" ? Date.now() : null;
  resetIdleTimer();
}

// ── ヒント ──────────────────────────────────────────────────────
function currentCandidate() {
  return answerCandidates.find(c => c.str === targetSong.answer) || answerCandidates[0];
}

function resetIdleTimer() {
  clearTimeout(idleTimer);
  idleTimer = null;
  if (!isPlaying || showRomaji) return;
  idleTimer = setTimeout(() => {
    showHint(false);
    resetIdleTimer(); // 止まったままなら、さらに1文字ずつ表示
  }, HINT_IDLE_MS);
}

// wholeWord: true なら次の言葉（スペースまで）を、false なら次の1文字を表示
function showHint(wholeWord) {
  if (!isPlaying || showRomaji) return;
  const { str, idx } = currentCandidate();
  if (idx >= str.length) return;
  let end = idx + 1;
  // 決まり字（モードB）は短いので、ボタンでも1文字ずつ
  if (gameMode === "B") wholeWord = false;
  if (wholeWord) {
    const sp = str.indexOf(' ', idx);
    end = sp === -1 ? str.length : sp;
  }
  if (end <= hintEnd) {
    if (!wholeWord) return;
    // すでに次の言葉まで出ているときは、その次の言葉まで広げる
    const sp = str.indexOf(' ', hintEnd + 1);
    end = sp === -1 ? str.length : sp;
    if (end <= hintEnd) return;
  }
  hintEnd = end;
  hintUsed = true;
  updateDisplay();
}

function setPageHeaderVisible(visible) {
  const display = visible ? '' : 'none';
  ['game_header', 'typing_nav', 'typing_h1'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = display;
  });
}

function renderBoard() {
  setPageHeaderVisible(false);
  const container = document.getElementById('quiz-container');
  container.innerHTML = `
    <div id="typing-area" style="text-align:center; margin-top:20px; position:relative; font-family: 'Noto Sans JP', sans-serif;">

      <input type="text" id="mobile-input"
             inputmode="url"
             autocorrect="off"
             autocapitalize="off"
             spellcheck="false"
             style="position:absolute; top:0; left:0; width:100%; height:100%; opacity:0; z-index:10; cursor:pointer;">

      <div id="card-display" style="border: 4px solid ${targetSong.cardColor}; padding: 10px; border-radius: 12px; display: inline-block; width: 90%; max-width: 350px; background: #fff; box-shadow: 0 10px 20px rgba(0,0,0,0.05); position:relative; z-index:1;">
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:4px;">
          <p style="color:#888; font-size:0.8rem; margin:0;">${reviewMode ? 'Review — ' : ''}Question ${solvedCount + 1} / ${TOTAL_QUESTIONS}</p>
          <p style="color:${targetSong.cardColor}; font-size:0.75rem; margin:0; font-weight:bold;">${targetSong.displayLabel}</p>
        </div>
        <div style="font-size:1.4rem; font-family:'Kaisei HarunoUmi', serif; margin:6px 0 0; line-height:1.8; color: #333;">
          ${targetSong.displayVerse}
        </div>
        <div style="font-size:0.85rem; font-family:'Noto Sans JP', sans-serif; font-style:italic; color:#7a6655; margin-top:4px; line-height:1.5;">
          ${targetSong.displayRomaji}
        </div>
        <div id="reveal-text" style="font-size:1.4rem; font-family:'Kaisei HarunoUmi', serif; margin-top:0; padding-top:12px; border-top: 1px dashed #eee; display: none;">
          <p style="color:${targetSong.cardColor}; font-size:0.75rem; margin:0 0 4px; font-weight:bold;">${targetSong.revealLabel}</p>
          ${targetSong.revealVerse}
        </div>
      </div>

      <div id="input-ui" style="margin-top:15px; position:relative; z-index:1;">
        <div id="type-view" style="font-size: 1.5rem; letter-spacing: 0.1em; min-height:1.5em; word-break: break-all; overflow-wrap: break-word;"></div>
      </div>
    </div>
    ${showRomaji ? '' : `
    <div id="hint-ui" style="text-align:center; margin-top:12px; font-family:'Noto Sans JP', sans-serif;">
      <button class="hint-btn" type="button"
        style="padding:6px 18px; font-size:0.9rem; border:1px solid #d4a017; border-radius:16px; background:#fffbea; color:#8a6d1c; cursor:pointer;">
        Hint (Enter)
      </button>
    </div>`}`;

  const input = document.getElementById('mobile-input');
  input.addEventListener('blur', () => {
    if (gameActive) {
      setTimeout(() => {
        const inp = document.getElementById('mobile-input');
        if (inp) inp.focus();
      }, 50);
    }
  });
  input.focus();
  updateDisplay();
}

// ── タイピング判定 ──────────────────────────────────────────────
function handleInput(char) {
  if (!isPlaying) return;
  const c = char.toLowerCase();
  // 答えのスペースは自動で飛ばすので、スペースキーはミスに数えない
  if (c === ' ') return;

  // 現在位置の文字が一致する候補だけ残す
  const matched = answerCandidates.filter(cand => cand.str[cand.idx] === c);

  if (matched.length === 0) {
    const area = document.getElementById('card-display');
    area.style.borderColor = "red";
    setTimeout(() => area.style.borderColor = targetSong.cardColor, 150);
    missCount++;
    missAtPos++;
    if (missAtPos >= HINT_MISS_LIMIT) showHint(false);
    return;
  }

  missAtPos = 0;
  resetIdleTimer();

  if (questionStartTime === null) questionStartTime = Date.now();

  matched.forEach(cand => {
    cand.idx++;
    while (cand.idx < cand.str.length && cand.str[cand.idx] === ' ') cand.idx++;
  });
  answerCandidates = matched;

  // いずれかの候補が末尾に達したら正解
  if (answerCandidates.some(cand => cand.idx >= cand.str.length)) {
    completedQuestions.push({
      song: targetSong.song,
      timeTaken: (Date.now() - questionStartTime) / 1000,
      answer: targetSong.answer,
      missCount,
      hintUsed,
    });
    // 答えを見ながら打った場合は覚えたかどうか判断できないので自動記録しない
    if (!showRomaji) {
      const weak = hintUsed || missCount >= HINT_MISS_LIMIT;
      cardRecords.set(targetSong.song.id, weak ? "weak" : "learned");
    }
    if (window.confetti) {
      confetti({ particleCount: 50, spread: 60, origin: { y: 0.7 } });
    }
    isPlaying = false;
    clearTimeout(idleTimer);
    const hintUi = document.getElementById('hint-ui');
    if (hintUi) hintUi.style.visibility = 'hidden';
    solvedCount++;
    updateDisplay();
    document.getElementById('reveal-text').style.display = 'block';
    document.getElementById('input-ui').style.visibility = 'hidden';
    setTimeout(nextQuestion, 1000);
    return;
  }

  updateDisplay();
}

// PC キー
window.addEventListener('keydown', (e) => {
  // 変換確定の Enter（IME入力中）はヒントにしない
  if (e.key === 'Enter' && isPlaying && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault();
    showHint(true);
    return;
  }
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) handleInput(e.key);
});

// スマホ入力
document.addEventListener('input', (e) => {
  if (e.target.id === 'mobile-input') {
    const val = e.target.value;
    if (val.length > 0) {
      handleInput(val.slice(-1));
      e.target.value = "";
    }
  }
});

function updateDisplay() {
  const tView = document.getElementById('type-view');
  if (!tView || answerCandidates.length === 0) return;

  const disp = currentCandidate();
  const breaks = targetSong.breakPositions || [];
  const str = disp.str;
  const idx = disp.idx;

  function segment(from, to) {
    let s = '';
    for (let i = from; i < to; i++) {
      if (breaks.includes(i)) s += '　';
      s += (str[i] === ' ' ? '　' : str[i]);
    }
    return s;
  }

  // 隠すときは文字数だけ「*」で示す（空白・改行位置はそのまま）
  const mask = s => showRomaji ? s : s.replace(/[^　]/g, '*');

  const typed = segment(0, idx);
  const breakBeforeNext = idx < str.length && breaks.includes(idx) ? '　' : '';
  const nextChar = idx < str.length ? str[idx] : '';
  const hintTo = Math.max(hintEnd, idx + 1);
  const hinted = segment(idx + 1, Math.min(hintTo, str.length)); // ヒントで出した残り
  const rest = segment(Math.min(hintTo, str.length), str.length);

  const nextShown = showRomaji || hintEnd > idx;
  const dispNext = !nextChar ? '' : nextShown ? nextChar : '*';
  const dispHinted = nextShown ? hinted : mask(hinted);

  tView.innerHTML = `
    <span style="color:#488056;">${typed}</span>${breakBeforeNext}<span style="color:#B82343; border-bottom:3px solid #B82343; font-size:3rem">${dispNext}</span><span style="color:#d4a017;">${dispHinted}</span><span style="color:#ccc;">${mask(rest)}</span>
  `;
}

// ── 結果画面 ────────────────────────────────────────────────────
function showResults() {
  isPlaying = false;
  gameActive = false;
  setPageHeaderVisible(false);
  clearTimeout(idleTimer);
  const weakCount = songsWithStatus("weak").length;

  // <span class='red'> を赤インラインスタイルに変換し、<br> を半角スペースに置換
  function formatVerse(html) {
    return (html || '')
      .replace(/<br>/g, '　')
      .replace(/<span class='red'>/g, "<span style='color:#B82343;font-weight:bold;'>");
  }

  const wpmData = completedQuestions.map(q => {
    const chars = q.answer.replace(/ /g, '').length;
    return Math.round(chars / (Math.max(q.timeTaken, 0.05) / 60));
  });
  const maxWpm = Math.max(...wpmData, 1);
  const avgKpm = Math.round(wpmData.reduce((a, b) => a + b, 0) / wpmData.length);

  const RANKS = [
    { min: 300, label: "Saint of Poetry" },
    { min: 200, label: "Poetry Immortal" },
    { min: 100, label: "Master" },
    { min: 50, label: "Poet" },
    { min:   0, label: "Beginner" },
  ];
  const rank = RANKS.find(r => avgKpm >= r.min).label;

  const chartBars = wpmData.map((wpm, i) => {
    const color = getColorCode(completedQuestions[i].song.color);
    return `
      <div class="wpm-bar-wrap" data-wpm="${wpm}"
           style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:flex-end; height:100%;">
        <span class="wpm-label" style="font-size:0.65rem; color:#333; font-weight:bold; margin-bottom:2px; opacity:0; min-height:1em; display:block;"></span>
        <div class="wpm-bar" style="width:80%; background:${color}; height:0%; border-radius:3px 3px 0 0;"></div>
      </div>`;
  }).join('');

  const chartLabels = wpmData.map((_, i) =>
    `<div style="flex:1; text-align:center; font-size:0.7rem; color:#888; padding-top:4px;">${i + 1}</div>`
  ).join('');

  const cards = completedQuestions.map((q, i) => `
    <div style="border:1px solid #e0d8c8; border-radius:8px; padding:10px 14px; margin:8px 0; background:#fdf8f2;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin:0 0 6px; font-family:'Noto Sans JP',sans-serif;">
        <p style="color:#888; font-size:0.78rem; margin:0;">
          Question ${i + 1} — ${q.timeTaken.toFixed(2)}s / ${q.missCount} miss${q.missCount === 1 ? '' : 'es'}${q.hintUsed ? ' / hint used' : ''}
        </p>
        <span class="rec-wrap" data-id="${q.song.id}" style="white-space:nowrap;">${recordButtonsHtml(q.song.id)}</span>
      </div>
      <div style="font-family:'Kaisei HarunoUmi',serif; font-size:0.95rem; line-height:1.9; color:#333;">
        ${formatVerse(q.song.kami_no_ku_kana || q.song.kami_no_ku)}
      </div>
      <div style="font-family:'Kaisei HarunoUmi',serif; font-size:0.95rem; line-height:1.9; color:#555; margin-top:6px; padding-top:6px; border-top:1px dashed #e0d8c8;">
        ${formatVerse(q.song.shimo_no_ku_kana || q.song.shimo_no_ku)}
      </div>
    </div>
  `).join('');

  document.getElementById('quiz-container').innerHTML = `
    <div style="font-family:'Noto Sans JP',sans-serif; margin-top:20px;">
<p style="text-align:center; font-size:1rem; color:#666; margin:0 0 4px;">Average KPM: <strong>${avgKpm}</strong></p>
      <p style="text-align:center; font-size:1.4rem; font-weight:bold; margin:0 0 16px;">You've earned the rank of <span style="color:#B82343;">${rank}</span>!</p>
      <div style="margin:0 auto 16px; max-width:260px; border:1px solid #e0d8c8; border-radius:8px; overflow:hidden; font-size:0.8rem;">
        <div style="background:#f5ede0; padding:4px 0; text-align:center; font-weight:bold; color:#666;">Rank Table</div>
        ${[
          ["0–49", "Beginner"],
          ["50–99", "Poet"],
          ["100–199", "Master"],
          ["200–299", "Poetry Immortal"],
          ["300+", "Saint of Poetry"],
        ].map(([range, label]) => `
          <div style="display:flex; justify-content:space-between; padding:5px 16px;
                      background:${label === rank ? '#fff0f0' : '#fff'};
                      font-weight:${label === rank ? 'bold' : 'normal'};
                      color:${label === rank ? '#B82343' : '#333'};
                      border-top:1px solid #f0e8d8;">
            <span>${range} KPM</span><span>${label}</span>
          </div>`).join('')}
      </div>
      <div style="text-align:center;"><div id="replay-button_en"></div></div>
      <div style="text-align:center; margin:-8px 0 8px;">
        <button class="review-start-btn" ${weakCount === 0 ? 'disabled' : ''}
          style="padding:8px 16px; font-size:0.9rem; font-weight:bold; border:none; border-radius:8px;
                 background:${weakCount === 0 ? '#ddd' : '#B82343'}; color:#fff; cursor:${weakCount === 0 ? 'default' : 'pointer'};">
          Review Only Weak Cards (${weakCount})
        </button>
      </div>
      <p style="text-align:center; font-size:0.75rem; color:#888; margin:0 0 8px;">
        ${showRomaji ? 'Cards typed with the romaji shown are not recorded automatically.' : 'Cards where you used a hint or missed ' + HINT_MISS_LIMIT + '+ times were marked “Needs Work”; the rest “Learned”.'}
        Use the buttons on each card to change this.
      </p>
      <div style="margin:16px auto 0; max-width:420px; padding:0 8px;">
        <p style="text-align:center; color:#666; font-size:0.8rem; margin:0 0 6px;">Typing Speed (KPM)</p>
        <div style="display:flex; align-items:flex-end; height:100px; border-bottom:1px solid #e0d0c0;">
          ${chartBars}
        </div>
        <div style="display:flex;">
          ${chartLabels}
        </div>
      </div>
      <div style="margin-top:12px; max-width:420px; margin-left:auto; margin-right:auto;">
        ${cards}
      </div>
    </div>`;

  // 再読み込みすると記録が消えるので、スタート画面に戻るだけにする
  document.getElementById('replay-button_en').onclick = () => {
    showStartScreen();
    window.scrollTo({ top: 0 });
  };
  animateWpmChart(maxWpm);

  if (window.confetti) {
    const duration = 2000;
    const animationEnd = Date.now() + duration;
    const defaults = { startVelocity: 30, spread: 360, ticks: 60, zIndex: 0 };
    const randomInRange = (min, max) => Math.random() * (max - min) + min;
    const interval = setInterval(() => {
      const timeLeft = animationEnd - Date.now();
      if (timeLeft <= 0) { clearInterval(interval); return; }
      const particleCount = 50 * (timeLeft / duration);
      confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 } });
      confetti({ ...defaults, particleCount, origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 } });
    }, 250);
  }
}

// 結果画面の「苦手」「覚えた」切り替えボタン（押し直すと記録なしに戻る）
function recordButtonsHtml(id) {
  const status = cardRecords.get(id);
  const btn = (s, label, color) => `
    <button class="rec-btn" type="button" data-id="${id}" data-status="${s}"
      style="padding:2px 10px; margin-left:4px; font-size:0.75rem; border-radius:12px; cursor:pointer;
             border:1px solid ${color};
             background:${status === s ? color : '#fff'};
             color:${status === s ? '#fff' : color};">${label}</button>`;
  return btn("weak", "Needs Work", "#B82343") + btn("learned", "Learned", "#488056");
}

function refreshRecordButtons(id) {
  document.querySelectorAll(`.rec-wrap[data-id="${id}"]`).forEach(w => {
    w.innerHTML = recordButtonsHtml(id);
  });
  const weakCount = songsWithStatus("weak").length;
  document.querySelectorAll('.review-start-btn').forEach(b => {
    b.textContent = `Review Only Weak Cards (${weakCount})`;
    b.disabled = weakCount === 0;
    b.style.background = weakCount === 0 ? '#ddd' : '#B82343';
    b.style.cursor = weakCount === 0 ? 'default' : 'pointer';
  });
}

function animateWpmChart(maxWpm) {
  const TOTAL = 2000;
  const RAND_END = 1500;
  const start = performance.now();
  const wraps = [...document.querySelectorAll('.wpm-bar-wrap')];
  const freqs = wraps.map(() => 0.007 + Math.random() * 0.007);
  const phases = wraps.map(() => Math.random() * Math.PI * 2);
  let snapHeights = null;

  function frame(now) {
    const elapsed = now - start;
    const t = Math.min(elapsed / TOTAL, 1);

    wraps.forEach((wrap, i) => {
      const targetPct = Math.round((+wrap.dataset.wpm / maxWpm) * 100);
      const bar = wrap.querySelector('.wpm-bar');
      const label = wrap.querySelector('.wpm-label');

      let h;
      if (elapsed < RAND_END) {
        h = 50
          + Math.sin(elapsed * freqs[i] + phases[i]) * 40
          + Math.sin(elapsed * freqs[i] * 2.3 + phases[i]) * 15;
        h = Math.max(5, Math.min(100, h));
      } else {
        if (!snapHeights) {
          snapHeights = wraps.map(w => parseFloat(w.querySelector('.wpm-bar').style.height) || 0);
        }
        const st = (elapsed - RAND_END) / (TOTAL - RAND_END);
        const eased = 1 - Math.pow(1 - st, 3);
        h = snapHeights[i] + (targetPct - snapHeights[i]) * eased;
      }

      bar.style.height = h + '%';

      if (t >= 1) {
        bar.style.height = targetPct + '%';
        label.textContent = wrap.dataset.wpm;
        label.style.opacity = '1';
      }
    });

    if (t < 1) requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

// 偏りのない並べ替え（Fisher–Yates）。sort(() => Math.random() - 0.5) は並びに偏りが出る
// （先頭の要素が残りやすい等）ので使わない。配列そのものを並べ替えて返す
function fyShuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
