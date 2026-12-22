"use strict";
$();
const jsonAddress = "../js/hyakunin.json?20261212-01";

// 表の1行分のHTML（colorMap・バッジ用の番号リスト・buildPoemRowHTML）は js/list-rows.js にある。
// このファイルより先に読み込むこと。

// 「色順」で並べるときの色の順番
const colorOrder = ["赤", "橙", "黄", "緑", "青", "紫", "ピンク", "白", "灰"];

////////////////////////////////////////////////////////////
// 歌の一覧
////////////////////////////////////////////////////////////

// 表の準備ができたら、現代語訳の開閉・並べ替え・フィルターを有効にする
function initTable(table) {
  // 和歌をクリックすると現代語訳を開閉（バッジのリンクは除く）
  table.addEventListener("click", (event) => {
    const td = event.target.closest("td[data-has-modern]");
    // 解説ページへのリンク（.modern-detail-link）などを押したときは開閉せず、リンクに任せる
    if (!td || event.target.closest(".waka-game-links") || event.target.closest("a[href]")) return;
    const el = td.querySelector(".modern-text");
    const toggle = td.querySelector(".modern-toggle");
    const isOpen = el.style.display !== "none";
    el.style.display = isOpen ? "none" : "block";
    toggle.textContent = isOpen ? "▼ 現代語訳" : "▲ 閉じる";
    td.classList.toggle("is-open", !isOpen);
  });

  initSortButtons(table);
  updateBadgeWave(table);

  // トップページの検索フォーム（list.html?q=...）から来たときは、その語で絞り込んだ状態で開く
  const initialQuery = new URLSearchParams(location.search).get("q");
  if (initialQuery && searchInput) {
    searchInput.value = initialQuery;
    searchInput.dispatchEvent(new Event("input"));
  }
}

// index.html・list.html のように表がHTMLに直書きされていればそれを使う（検索エンジンがリンクを確実に辿れるよう）。
// 無ければ hyakunin.json から表を作る。
const prebuiltTable = document.querySelector("#table table");
if (prebuiltTable) {
  // このファイルの後半で宣言する searchInput などが初期化されてから実行する
  queueMicrotask(() => initTable(prebuiltTable));
} else {
  fetch(jsonAddress)
    .then((response) => response.json())
    .then((data) => {
      const table = document.createElement("table");
      table.innerHTML = "<tbody>" + Object.keys(data).map((key) => buildPoemRowHTML(data[key], { detailLink: true })).join("") + "</tbody>";
      document.getElementById("table").appendChild(table);
      initTable(table);
    })
    .catch((error) => console.error("Error fetching JSON:", error));
}

////////////////////////////////////////////////////////////
// ソート・フィルター機能
////////////////////////////////////////////////////////////

// 現在のフィルター色・テーマ（null = フィルターなし）
// テーマ（部立て）の絞り込みボタン（.theme-filter-btn）は、置いてあるページ（現在は list.html）でだけ使われる
let activeColorFilter = null;
let activeThemeFilter = null;
// 決まり字の字数（"1"〜"6"）の絞り込み（.kimariji-filter-btn。list.html だけ）。字数は行の決まり字（.kimariji-label）から数える
let activeKimarijiFilter = null;

function matchKimarijiFilter(row) {
  return !activeKimarijiFilter || String(getRowKimarijiLength(row)) === activeKimarijiFilter;
}

function getRowKimarijiLength(row) {
  const label = row.querySelector(".kimariji-label");
  if (!label) return 0;
  const hidden = label.querySelector(".visually-hidden");
  return label.textContent.length - (hidden ? hidden.textContent.length : 0);
}

// 検索用に文字をそろえる：空白（半角・全角）を除き、カタカナをひらがなに、英字を小文字にする。
// 「秋の田の かりほ」のように句の間に空白を入れても、「アキノタ」とカタカナで打っても見つかるように
function normalizeSearchText(s) {
  return String(s)
    .replace(/[\s\u3000]+/g, "")
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .toLowerCase();
}

// 色・テーマ・検索語をすべて満たす行だけを表示する
function applyFilters(table) {
  const rows = Array.from(table.querySelectorAll("tbody tr"));
  const searchValue = searchInput ? normalizeSearchText(searchInput.value) : "";
  let shown = 0;
  rows.forEach((row) => {
    const colorOk = !activeColorFilter || row.dataset.color === activeColorFilter;
    const themeOk = !activeThemeFilter || row.dataset.theme === activeThemeFilter;
    const kimarijiOk = matchKimarijiFilter(row);
    // 画面の文字（ルビ込み）に加え、data-search（仮名・漢字の歌と歌人名）・data-hiragana（現代仮名の読み）も対象にする
    const haystack = normalizeSearchText(row.textContent + " " + (row.dataset.search || "") + " " + (row.dataset.hiragana || ""));
    const textOk = !searchValue || haystack.includes(searchValue);
    const ok = colorOk && themeOk && kimarijiOk && textOk;
    row.style.display = ok ? "" : "none";
    if (ok) shown++;
  });
  updateBadgeWave(table);
  updateResultCount(rows.length, shown, !!(searchValue || activeColorFilter || activeThemeFilter || activeKimarijiFilter));
}

// 検索・絞り込みの結果の首数（list.html の #result-count。無いページでは何もしない）。絞り込みが無いときは消す
function updateResultCount(total, shown, filtering) {
  const el = document.getElementById("result-count");
  if (!el) return;
  if (!filtering) {
    el.textContent = "";
    el.hidden = true;
  } else if (shown === 0) {
    el.textContent = "該当する歌が見つかりませんでした。歌の一部をひらがなで（例：あきのた）、または歌人名で検索してみてください。";
    el.hidden = false;
  } else {
    el.textContent = `全${total}首中 ${shown}首を表示しています。`;
    el.hidden = false;
  }
}

// 左列の番号の拡大・縮小を上から順番につなげる：表示中の行に上から 0,1,2… の番号を --wave-i として付け、
// ページ側のCSSが animation-delay = --wave-i × 間隔 にする。並べ替え・絞り込みのたびに付け直す。
function updateBadgeWave(table) {
  let i = 0;
  Array.from(table.querySelectorAll("tbody tr")).forEach((row) => {
    const badge = row.querySelector(".num-badge");
    if (!badge) return;
    if (row.style.display === "none") return;
    badge.style.setProperty("--wave-i", i++);
  });
}

function initSortButtons(table) {
  const btnNumber = document.getElementById("sortByNumber");
  const btnColor  = document.getElementById("sortByColor");
  const btnKana   = document.getElementById("sortByKana");
  const colorFilterBtns = document.querySelectorAll(".color-filter-btn");
  const themeFilterBtns = document.querySelectorAll(".theme-filter-btn");
  const kimarijiFilterBtns = document.querySelectorAll(".kimariji-filter-btn");
  // トップページ（index.html）には並べ替えボタンがない（5首だけ載せ、検索・並べ替えは list.html で行う）
  if (!btnNumber || !btnColor || !btnKana) return;

  function setActiveSort(activeBtn) {
    [btnNumber, btnColor, btnKana].forEach((b) => b.classList.remove("active"));
    activeBtn.classList.add("active");
  }

  function sortRows(compareFn) {
    const rows = Array.from(table.querySelectorAll("tbody tr"));
    if (!rows.length) return;
    // 行は <tbody> の中にあるので、並べ替えた行も同じ親（tbody）に戻す（<thead> の見出し行は対象外）
    const parent = rows[0].parentNode;
    rows.sort(compareFn);
    rows.forEach((row) => parent.appendChild(row));
    updateBadgeWave(table);
  }

  // 番号順
  btnNumber.addEventListener("click", () => {
    sortRows((a, b) => parseInt(a.dataset.number) - parseInt(b.dataset.number));
    setActiveSort(btnNumber);

    // カラー・テーマ・決まり字のフィルターを解除
    activeColorFilter = null;
    activeThemeFilter = null;
    activeKimarijiFilter = null;
    colorFilterBtns.forEach((b) => b.classList.remove("active"));
    themeFilterBtns.forEach((b) => b.classList.remove("active"));
    kimarijiFilterBtns.forEach((b) => b.classList.remove("active"));
    applyFilters(table);
  });

  // 色順
  btnColor.addEventListener("click", () => {
    sortRows((a, b) => {
      const ai = colorOrder.indexOf(a.dataset.color);
      const bi = colorOrder.indexOf(b.dataset.color);
      const an = ai === -1 ? 999 : ai;
      const bn = bi === -1 ? 999 : bi;
      if (an !== bn) return an - bn;
      return parseInt(a.dataset.number) - parseInt(b.dataset.number);
    });
    setActiveSort(btnColor);
  });

  // あいうえお順
  btnKana.addEventListener("click", () => {
    sortRows((a, b) =>
      a.dataset.hiragana.localeCompare(b.dataset.hiragana, "ja")
    );
    setActiveSort(btnKana);
  });

  // カラーフィルターボタン（toggle式）
  colorFilterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const color = btn.dataset.color;

      if (activeColorFilter === color) {
        // 同じボタンをもう一度押したら解除
        activeColorFilter = null;
        btn.classList.remove("active");
      } else {
        // 別の色ボタンを押したら切り替え
        colorFilterBtns.forEach((b) => b.classList.remove("active"));
        activeColorFilter = color;
        btn.classList.add("active");
      }

      applyFilters(table);
    });
  });

  // テーマフィルターボタン（toggle式・カラーフィルターと同じ動き）
  themeFilterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const theme = btn.dataset.theme;

      if (activeThemeFilter === theme) {
        activeThemeFilter = null;
        btn.classList.remove("active");
      } else {
        themeFilterBtns.forEach((b) => b.classList.remove("active"));
        activeThemeFilter = theme;
        btn.classList.add("active");
      }

      applyFilters(table);
    });
  });

  // 決まり字の字数フィルターボタン（toggle式・カラーフィルターと同じ動き）
  kimarijiFilterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const len = btn.dataset.kimarijiLen;

      if (activeKimarijiFilter === len) {
        activeKimarijiFilter = null;
        btn.classList.remove("active");
        // 決まり字の絞り込みを外したら番号順に戻す（「番号順」ボタンと違い、色・テーマの絞り込みはそのまま）
        sortRows((a, b) => parseInt(a.dataset.number) - parseInt(b.dataset.number));
        setActiveSort(btnNumber);
      } else {
        kimarijiFilterBtns.forEach((b) => b.classList.remove("active"));
        activeKimarijiFilter = len;
        btn.classList.add("active");
        // 決まり字で絞り込んだら、あいうえお順に並べる（同じ出だしの札が隣り合って見比べやすい）
        btnKana.click();
      }

      applyFilters(table);
    });
  });
}

////////////////////////////////////////////////////////////
// 検索機能
////////////////////////////////////////////////////////////
// トップページ（index.html）の検索欄は別の id（homeSearchInput）で、入力した語を持って list.html に移るだけなので、ここでは扱わない
let searchInput = document.getElementById("searchInput");

if (searchInput) {
  // 入力のたびに絞り込む。keyup ではなく input にして、スマホの長押しメニューでの貼り付け・切り取りなど、キーを押さない入力でも動くようにする
  // （日本語の変換中も input は起きるので、打っている途中の読みでも絞り込まれる）
  searchInput.addEventListener("input", () => {
    // 色・テーマのフィルター中は、その条件も満たす行だけを表示
    applyFilters(document.getElementById("table"));
  });
}

function clearSearch() {
  searchInput.value = "";
  applyFilters(document.getElementById("table"));
}

////////////////////////////////////////////////////////////
// 番号をクリックしたときのリンク処理
////////////////////////////////////////////////////////////
document.addEventListener("click", function (event) {
  // num-badge・game-badge（だるま落とし・五句並べ・掛詞ゲーム）は実体が<a>タグなので、
  // ここではクリックを奪わずブラウザ標準のリンク遷移に任せる（早期return）
  if (event.target.closest(".game-badge")) {
    return;
  }
  // 番号のバッジ（<a>）そのものを押したときも、ブラウザ標準のリンク遷移に任せる
  if (event.target.closest("a[href]")) {
    return;
  }
  const td = event.target.closest("td");
  if (td && td.parentNode.firstChild === td) {
    const numBadge = td.querySelector(".num-badge");
    const linkNumber = numBadge ? parseInt(numBadge.dataset.number) : parseInt(td.textContent.trim());
    window.location.href = `/${linkNumber}.html`;
  }
});