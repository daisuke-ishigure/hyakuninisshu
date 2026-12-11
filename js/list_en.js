"use strict";
$();
const jsonAddress = "../js/hyakunin.json?20261212-01";

// The HTML for one table row (colorMap, badge number lists, buildPoemRowHTML) lives in
// js/list-rows_en.js. Load it before this file.

// Color order used by "By color"
const colorOrder = ["赤", "橙", "黄", "緑", "青", "紫", "ピンク", "白", "灰"];

////////////////////////////////////////////////////////////
// Poem list
////////////////////////////////////////////////////////////

// Once the table exists, enable the translation toggle, sorting and filters
function initTable(table) {
  // Click a poem to open/close its translation (except the badge links)
  table.addEventListener("click", (event) => {
    const td = event.target.closest("td[data-has-modern]");
    if (!td || event.target.closest(".waka-game-links")) return;
    const el = td.querySelector(".modern-text");
    const toggle = td.querySelector(".modern-toggle");
    const isOpen = el.style.display !== "none";
    el.style.display = isOpen ? "none" : "block";
    toggle.textContent = isOpen ? "▼ translation" : "▲ close";
    td.classList.toggle("is-open", !isOpen);
  });

  initSortButtons(table);
  updateBadgeWave(table);

  // Coming from the top page's search form (list_en.html?q=...), open with the list filtered by that term
  const initialQuery = new URLSearchParams(location.search).get("q");
  if (initialQuery && searchInput) {
    searchInput.value = initialQuery;
    searchInput.dispatchEvent(new Event("keyup"));
  }
}

// If the table is prebuilt in the HTML (so crawlers can follow every link), use it.
// Otherwise build it from hyakunin.json.
const prebuiltTable = document.querySelector("#table table");
if (prebuiltTable) {
  // Run after searchInput etc. further down this file have been initialized
  queueMicrotask(() => initTable(prebuiltTable));
} else {
  fetch(jsonAddress)
    .then((response) => response.json())
    .then((data) => {
      const table = document.createElement("table");
      table.innerHTML = "<tbody>" + Object.keys(data).map((key) => buildPoemRowHTML(data[key])).join("") + "</tbody>";
      document.getElementById("table").appendChild(table);
      initTable(table);
    })
    .catch((error) => console.error("Error fetching JSON:", error));
}

////////////////////////////////////////////////////////////
// Sort & filter
////////////////////////////////////////////////////////////

// Current color / theme filter (null = no filter)
// The theme filter buttons (.theme-filter-btn) are only used on pages that have them (currently list_en.html)
let activeColorFilter = null;
let activeThemeFilter = null;
// Kimariji length filter ("1"–"6", .kimariji-filter-btn; only on list_en.html).
// The length is counted from the kana of the row's kimariji label, e.g. "あきの (akino)" → 3
let activeKimarijiFilter = null;

function getRowKimarijiLength(row) {
  const label = row.querySelector(".kimariji-label");
  if (!label) return 0;
  const hidden = label.querySelector(".visually-hidden");
  const text = label.textContent.slice(hidden ? hidden.textContent.length : 0).trim();
  const kana = text.match(/^[ぁ-ゖ]+/);
  return kana ? kana[0].length : 0;
}

// Show only rows that match the color filter, the theme filter and the search text
function applyFilters(table) {
  const rows = Array.from(table.querySelectorAll("tbody tr"));
  const searchValue = searchInput ? searchInput.value.toLowerCase() : "";
  rows.forEach((row) => {
    const colorOk = !activeColorFilter || row.dataset.color === activeColorFilter;
    const themeOk = !activeThemeFilter || row.dataset.theme === activeThemeFilter;
    const kimarijiOk = !activeKimarijiFilter || String(getRowKimarijiLength(row)) === activeKimarijiFilter;
    // Visible text plus data-search (kana, romaji, source) and data-hiragana (modern-kana reading)
    const haystack = (row.textContent + " " + (row.dataset.search || "") + " " + (row.dataset.hiragana || "")).toLowerCase();
    const textOk = !searchValue || haystack.includes(searchValue);
    row.style.display = colorOk && themeOk && kimarijiOk && textOk ? "" : "none";
  });
  updateBadgeWave(table);
}

// Chain the pulsing of the left-column numbers from top to bottom: number the visible rows 0,1,2…
// from the top as --wave-i, and the page CSS sets animation-delay = --wave-i × step.
// Renumber after every sort or filter.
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
  // The top page (index_en.html) has no sort buttons (it shows only 5 poems; search and sorting happen on list_en.html)
  if (!btnNumber || !btnColor || !btnKana) return;

  function setActiveSort(activeBtn) {
    [btnNumber, btnColor, btnKana].forEach((b) => b.classList.remove("active"));
    activeBtn.classList.add("active");
  }

  function sortRows(compareFn) {
    const rows = Array.from(table.querySelectorAll("tbody tr"));
    if (!rows.length) return;
    // Rows live inside <tbody>, so put the sorted rows back into that same parent (any <thead> row is left alone)
    const parent = rows[0].parentNode;
    rows.sort(compareFn);
    rows.forEach((row) => parent.appendChild(row));
    updateBadgeWave(table);
  }

  btnNumber.addEventListener("click", () => {
    sortRows((a, b) => parseInt(a.dataset.number) - parseInt(b.dataset.number));
    setActiveSort(btnNumber);
    activeColorFilter = null;
    activeThemeFilter = null;
    activeKimarijiFilter = null;
    colorFilterBtns.forEach((b) => b.classList.remove("active"));
    themeFilterBtns.forEach((b) => b.classList.remove("active"));
    kimarijiFilterBtns.forEach((b) => b.classList.remove("active"));
    applyFilters(table);
  });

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

  btnKana.addEventListener("click", () => {
    sortRows((a, b) =>
      a.dataset.hiragana.localeCompare(b.dataset.hiragana, "ja")
    );
    setActiveSort(btnKana);
  });

  colorFilterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const color = btn.dataset.color;
      if (activeColorFilter === color) {
        activeColorFilter = null;
        btn.classList.remove("active");
      } else {
        colorFilterBtns.forEach((b) => b.classList.remove("active"));
        activeColorFilter = color;
        btn.classList.add("active");
      }
      applyFilters(table);
    });
  });

  // Theme filter buttons (toggle, same behavior as the color filter)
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

  // Kimariji length filter buttons (toggle, same behavior as the color filter)
  kimarijiFilterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const len = btn.dataset.kimarijiLen;
      if (activeKimarijiFilter === len) {
        activeKimarijiFilter = null;
        btn.classList.remove("active");
        // Back to number order when the kimariji filter is cleared (unlike "By number", keeps the color/theme filters)
        sortRows((a, b) => parseInt(a.dataset.number) - parseInt(b.dataset.number));
        setActiveSort(btnNumber);
      } else {
        kimarijiFilterBtns.forEach((b) => b.classList.remove("active"));
        activeKimarijiFilter = len;
        btn.classList.add("active");
        // Filtering by kimariji switches to kana order, so cards with the same opening sit side by side
        btnKana.click();
      }
      applyFilters(table);
    });
  });
}

////////////////////////////////////////////////////////////
// Search
////////////////////////////////////////////////////////////
// The top page's (index_en.html) search box has another id (homeSearchInput) and just goes to list_en.html with the term, so it is not handled here
let searchInput = document.getElementById("searchInput");

if (searchInput) {
  searchInput.addEventListener("keyup", () => {
    // While a color filter is active, only show rows that also match it
    applyFilters(document.getElementById("table"));
  });
}

function clearSearch() {
  searchInput.value = "";
  applyFilters(document.getElementById("table"));
}

////////////////////////////////////////////////////////////
// Click number to navigate
////////////////////////////////////////////////////////////
document.addEventListener("click", function (event) {
  // num-badge and game-badge (Daruma Otoshi / Meet the Poet / kakekotoba games)
  // are real <a> tags, so leave the click to the browser's normal navigation
  // instead of intercepting it here.
  if (event.target.closest(".game-badge")) {
    return;
  }
  const td = event.target.closest("td");
  if (td && td.parentNode.firstChild === td) {
    const numBadge = td.querySelector(".num-badge");
    const linkNumber = numBadge ? parseInt(numBadge.dataset.number) : parseInt(td.textContent.trim());
    window.location.href = `/${linkNumber}_en.html`;
  }
});
