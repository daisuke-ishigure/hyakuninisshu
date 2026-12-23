"use strict";
// 百人一首一覧（list.html・list_en.html）の音声。sound-list.html（js/player.js）と同じことを一覧の上でできるようにしたもの。
// ・各行の「▶ 音声」ボタン（.poem-audio-btn。js/list-rows.js・list-rows_en.js の opts.audio が作る）でその歌を再生／停止
// ・表の上のプレーヤー（#list-player）で
//     音声の種類：朗読用（sound/N.m4a・NHKクリエイティブ・ライブラリー）／競技かるた用（sound/d_NNN.mp3・karuta-taisen.html と同じ読手）
//     順番に再生／ランダム再生（どちらも、いま表に出ている歌＝検索・絞り込み・並べ替えの結果を対象に、1首ずつ最後まで）・前へ・次へ・停止
// ・音声の種類は sound-list.html と同じキー（soundListVoice）でこの端末に覚えるので、2つのページで共通
// ・音声は押したときに初めて読み込む（ページを開いたときの表示速度には影響しない）。同時に流れるのは1首だけ
// ・連続再生中は、画面の下に「前へ・停止・次へ」のバー（.list-playbar。css/list.css）を出す（表が進むとプレーヤーが画面の外に出るため）
// ・連続再生中に行の「▶ 音声」を押すと、その歌へ飛んで続きを再生する
// ・文字はページの言語（<html lang>）で切り替える
(() => {
  const table = document.getElementById("table");
  if (!table) return;
  const en = (document.documentElement.lang || "").startsWith("en");
  const T = en
    ? {
        play: "Listen", stop: "Stop", loading: "Loading…",
        order: "Playing in order", random: "Shuffle play", single: "Playing",
        now: (n, poet, i, total) => `No. ${n} ${poet}` + (total ? ` (${i} of ${total})` : ""),
        done: "Finished playing.", bar: "Playback controls", prev: "Prev", next: "Next",
      }
    : {
        play: "音声", stop: "停止", loading: "読込中",
        order: "順番に再生中", random: "ランダム再生中", single: "再生中",
        now: (n, poet, i, total) => `${n}番 ${poet}` + (total ? `（${i}／${total}首）` : ""),
        done: "再生が終わりました。", bar: "再生の操作", prev: "前へ", next: "次へ",
      };

  const player = document.getElementById("list-player");
  const nowEl = player && player.querySelector(".list-player__now");
  const credit = player && player.querySelector(".voice-credit");
  const voiceBtns = player ? Array.from(player.querySelectorAll(".voice-btn")) : [];
  const modeBtns = player ? Array.from(player.querySelectorAll("[data-player='order'], [data-player='random']")) : [];

  // 連続再生中だけ画面の下に出すバー。ボタンはプレーヤーと同じ data-player で動く
  const bar = document.createElement("div");
  bar.className = "list-playbar";
  bar.hidden = true;
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", T.bar);
  bar.innerHTML =
    '<p class="list-playbar__now"></p><div class="list-playbar__btns">' +
    `<button type="button" class="sort-btn" data-player="prev">${T.prev}</button>` +
    `<button type="button" class="sort-btn list-playbar__stop" data-player="stop">■ ${T.stop}</button>` +
    `<button type="button" class="sort-btn" data-player="next">${T.next}</button></div>`;
  document.body.appendChild(bar);
  const barNow = bar.querySelector(".list-playbar__now");

  // ===== 音声の種類 =====
  const VOICE_KEY = "soundListVoice"; // js/player.js（sound-list.html）と同じ
  let voice = "roudoku";
  try { if (localStorage.getItem(VOICE_KEY) === "kyogi") voice = "kyogi"; } catch (e) { }
  const srcOf = (n) => (voice === "kyogi" ? `/sound/d_${String(n).padStart(3, "0")}.mp3?v=20260527` : `/sound/${n}.m4a`);

  function showVoice() {
    voiceBtns.forEach((b) => {
      const on = b.dataset.voice === voice;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if (credit) credit.textContent = credit.dataset[voice] || credit.textContent;
  }
  showVoice();

  // ===== 再生の状態 =====
  let audio = null;     // 1つの Audio をすべての歌で使い回す（iPhone でも、2首目以降を自動で続けて再生できる）
  let currentRow = null; // いま再生中（読み込み中）の行
  let mode = null;      // null＝1首だけ／"order"＝順番に／"random"＝ランダム
  let queue = [];       // 連続再生の順番（<tr> の配列）
  let idx = -1;         // queue の中のいまの位置

  const visibleRows = () => Array.from(table.querySelectorAll("tbody tr")).filter((r) => r.style.display !== "none");
  const btnOf = (row) => row && row.querySelector(".poem-audio-btn");

  function poetOf(row) {
    const el = row.querySelector(".waka-game-links .small");
    if (!el) return "";
    const c = el.cloneNode(true);
    c.querySelectorAll("rt").forEach((rt) => rt.remove());
    return c.textContent.trim();
  }

  function setBtn(btn, state) {
    if (!btn) return;
    btn.classList.toggle("is-playing", state === "playing");
    btn.classList.toggle("is-loading", state === "loading");
    btn.setAttribute("aria-pressed", state === "stopped" ? "false" : "true");
    const text = btn.querySelector(".poem-audio-text");
    if (text) text.textContent = state === "playing" ? T.stop : state === "loading" ? T.loading : T.play;
  }

  function showMode() {
    modeBtns.forEach((b) => {
      const on = b.dataset.player === mode;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if (player) player.classList.toggle("is-active", !!currentRow);
    bar.hidden = !mode;
    document.body.classList.toggle("list-playing", !!mode);   // 「上に戻る」ボタンをバーの上へよける（css/list.css）
  }

  function showNow() {
    if (!nowEl) return;
    if (!currentRow) { nowEl.textContent = ""; return; }
    const label = mode === "order" ? T.order : mode === "random" ? T.random : T.single;
    const total = mode ? queue.length : 0;
    const now = T.now(currentRow.dataset.number, poetOf(currentRow), idx + 1, total);
    nowEl.textContent = label + (en ? ": " : "：") + now;
    // バーは狭いので「順番に再生中：」は付けない。英語版の歌人名「蝉丸（Semimaru）」は英語名だけにする
    barNow.textContent = en ? now.replace(/[^\s（]+（([^）]*)）/, "$1") : now;
  }

  function getAudio() {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = "none";
    audio.addEventListener("playing", () => setBtn(btnOf(currentRow), "playing"));
    audio.addEventListener("ended", () => (mode ? step(1) : stop()));
    // 読み込めなかったとき：連続再生中なら次の歌へ、1首だけなら止める（止めた直後に起きたものは無視）
    audio.addEventListener("error", () => { if (currentRow) (mode ? step(1) : stop()); });
    return audio;
  }

  // 行の音声を頭から再生する。scroll＝自動で次の歌へ進んだときなど、その行が画面の外なら見える所までスクロールする
  function playRow(row, scroll) {
    const a = getAudio();
    if (currentRow && currentRow !== row) {
      setBtn(btnOf(currentRow), "stopped");
      currentRow.classList.remove("is-now-playing");
    }
    currentRow = row;
    row.classList.add("is-now-playing");
    setBtn(btnOf(row), "loading");
    a.pause();
    a.src = srcOf(row.dataset.number);
    const p = a.play();
    if (p && p.catch) p.catch((err) => { if (err && err.name !== "AbortError" && currentRow === row) stop(); });
    showMode();
    showNow();
    if (scroll) {
      const r = row.getBoundingClientRect();
      const bottom = bar.hidden ? window.innerHeight : bar.getBoundingClientRect().top;   // バーに隠れる分は画面の外とみなす
      if (r.top < 0 || r.bottom > bottom) row.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function stop(message) {
    // バーのボタンで止めたとき、バーが消えてもキーボードの位置を見失わないよう、いまの歌のボタンへ移す
    if (bar.contains(document.activeElement) && currentRow) btnOf(currentRow)?.focus({ preventScroll: true });
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    if (currentRow) {
      setBtn(btnOf(currentRow), "stopped");
      currentRow.classList.remove("is-now-playing");
    }
    currentRow = null;
    mode = null;
    queue = [];
    idx = -1;
    showMode();
    showNow();
    if (message && nowEl) nowEl.textContent = message;
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // 連続再生を始める。順番＝いま表に出ている順（並べ替えの結果どおり）に上から、ランダム＝それを混ぜた順
  function start(m) {
    const rows = visibleRows();
    if (!rows.length) return;
    mode = m;
    queue = m === "random" ? shuffle(rows.slice()) : rows;
    idx = 0;
    playRow(queue[0], true);
  }

  // 前へ（-1）・次へ（+1）。途中で絞り込みが変わって表から消えた歌は飛ばす。最後まで行ったら止める
  function step(dir) {
    if (!mode) {
      // 1首だけ再生中（または止まっている）ときの「前へ」「次へ」は、表の順の連続再生にする
      const rows = visibleRows();
      if (!rows.length) return;
      mode = "order";
      queue = rows;
      const at = currentRow ? rows.indexOf(currentRow) : -1;
      idx = at === -1 ? (dir > 0 ? -1 : rows.length) : at;
    }
    let i = idx + dir;
    while (i >= 0 && i < queue.length && queue[i].style.display === "none") i += dir;
    if (i >= queue.length) { stop(T.done); return; }
    if (i < 0) i = 0;
    idx = i;
    playRow(queue[idx], true);
  }

  // ===== クリック =====
  document.addEventListener("click", (event) => {
    // 各行の「▶ 音声」
    const btn = event.target.closest(".poem-audio-btn");
    if (btn) {
      event.preventDefault();
      const row = btn.closest("tr");
      if (!row) return;
      if (row === currentRow) { stop(); return; }
      if (mode === "order") {
        // 順番再生中：その歌から、表の順に続ける
        queue = visibleRows();
        idx = queue.indexOf(row);
      } else if (mode === "random") {
        // ランダム再生中：その歌を次に入れて、残りはそのまま続ける
        const pos = queue.indexOf(row);
        if (pos !== -1) queue.splice(pos, 1);
        if (pos !== -1 && pos <= idx) idx--;
        queue.splice(idx + 1, 0, row);
        idx++;
      }
      playRow(row, false);
      return;
    }
    if (!bar.contains(event.target) && !(player && player.contains(event.target))) return;
    // 音声の種類（再生中なら、いまの歌を新しい音声で頭から）
    const vb = event.target.closest(".voice-btn");
    if (vb) {
      voice = vb.dataset.voice === "kyogi" ? "kyogi" : "roudoku";
      try { localStorage.setItem(VOICE_KEY, voice); } catch (e) { }
      showVoice();
      if (currentRow) playRow(currentRow, false);
      return;
    }
    const pb = event.target.closest("[data-player]");
    if (!pb) return;
    const action = pb.dataset.player;
    if (action === "order" || action === "random") {
      // 同じ再生のボタンをもう一度押したら止める
      if (mode === action) stop(); else start(action);
    } else if (action === "next") step(1);
    else if (action === "prev") step(-1);
    else if (action === "stop") stop();
  });
})();
