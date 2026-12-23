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
    // Links inside the cell (e.g. .modern-detail-link) navigate instead of toggling the translation
    if (!td || event.target.closest(".waka-game-links") || event.target.closest("a[href]")) return;
    const el = td.querySelector(".modern-text");
    const toggle = td.querySelector(".modern-toggle");
    const isOpen = el.style.display !== "none";
    el.style.display = isOpen ? "none" : "block";
    toggle.textContent = isOpen ? "▼ translation" : "▲ close";
    toggle.setAttribute("aria-expanded", isOpen ? "false" : "true");
    td.classList.toggle("is-open", !isOpen);
    showTorifuda(td, !isOpen);
  });

  initSortButtons(table);

  // Coming from the top page's search form (list_en.html?q=...), open with the list filtered by that term
  const initialQuery = new URLSearchParams(location.search).get("q");
  if (initialQuery && searchInput) {
    searchInput.value = initialQuery;
    searchInput.dispatchEvent(new Event("input"));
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
      table.innerHTML = "<tbody>" + Object.keys(data).map((key) => buildPoemRowHTML(data[key], { detailLink: true, audio: true, torifuda: true, toggleButton: true })).join("") + "</tbody>";
      document.getElementById("table").appendChild(table);
      initTable(table);
    })
    .catch((error) => console.error("Error fetching JSON:", error));
}

// When the translation is opened, show the grabbing card under the kimariji line (hide it when closed). The card is drawn the first
// time it is opened, from the row's data-torihuda (opts.torifuda in js/list-rows_en.js), with FudaFace in js/fuda-face.js (same card as the Torifuda Card List)
function showTorifuda(td, open) {
  const row = td.closest("tr");
  if (!row || !row.dataset.torihuda || !window.FudaFace) return;
  let box = td.querySelector(".row-torifuda");
  if (!box) {
    if (!open) return;
    const lines = row.dataset.torihuda.split("|");
    box = document.createElement("div");
    box.className = "row-torifuda";
    box.innerHTML =
      '<div class="row-torifuda__card" role="img" aria-label="Grabbing card: ' + escapeHTMLText(lines.join(" ")) + '">' +
      FudaFace.html(lines.join("<br>"), { noNumber: true }) + "</div>";
    // Move the commentary link (.modern-detail-link; inside the translation in the HTML) below the card
    const link = td.querySelector(".modern-detail-link");
    if (link) box.appendChild(link);
    const after = td.querySelector(".waka-game-links");
    if (after) after.after(box); else td.appendChild(box);
  }
  box.hidden = !open;
  if (open) FudaFace.fit(box);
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

// Normalize text for searching: drop all spaces (half- and full-width), strip accents (Ō → O),
// turn katakana into hiragana and lowercase. The romaji in data-search has no word breaks
// ("akinotano"), so "aki no ta" only matches once the spaces are gone.
function normalizeSearchText(s) {
  return String(s)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s\u3000]+/g, "")
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .toLowerCase();
}

// What a row is searched by: the poem (Japanese, kana, romaji), source, poet, translation and number.
// Button and link text ("▼ translation", "Listen", "Read the full commentary…") is left out; otherwise "read" or "full" would match all 100 poems.
// poem: compared without spaces (the romaji has no word breaks). words: poet and translation, compared with their spaces,
// so a search doesn't match across two words. The text never changes, so it is built once per row
const searchTexts = new WeakMap();
const normalizeWords = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").replace(/\s+/g, " ").toLowerCase();
function getSearchText(row) {
  if (searchTexts.has(row)) return searchTexts.get(row);
  const poet = textWithout(row.querySelector(".waka-game-links .small"), "rt");
  const text = {
    poem: [row.dataset.search || "", row.dataset.hiragana || "", textWithout(row.querySelector(".kanji-text"), "rt"), poet]
      .map(normalizeSearchText).join("\n"),
    words: normalizeWords(poet + "\n" + textWithout(row.querySelector(".modern-text"), "a")),
  };
  searchTexts.set(row, text);
  return text;
}

// The text of el without the elements matching remove (ruby, links…)
function textWithout(el, remove) {
  if (!el) return "";
  const copy = el.cloneNode(true);
  copy.querySelectorAll(remove).forEach((x) => x.remove());
  return copy.textContent;
}

// A number on its own ("12", "No. 12") is taken as the poem number and matches only that poem
function matchSearch(row, query) {
  const num = query.normalize("NFKC").trim().match(/^(?:no\.?\s*)?(\d+)番?$/i);
  if (num) return Number(num[1]) === Number(row.dataset.number);
  const text = getSearchText(row);
  return text.poem.includes(normalizeSearchText(query)) || text.words.includes(normalizeWords(query).trim());
}

// Show only rows that match the color filter, the theme filter and the search text
function applyFilters(table) {
  const rows = Array.from(table.querySelectorAll("tbody tr"));
  const query = searchInput ? searchInput.value : "";
  const searchValue = normalizeSearchText(query);
  let shown = 0;
  rows.forEach((row) => {
    const colorOk = !activeColorFilter || row.dataset.color === activeColorFilter;
    const themeOk = !activeThemeFilter || row.dataset.theme === activeThemeFilter;
    const kimarijiOk = !activeKimarijiFilter || String(getRowKimarijiLength(row)) === activeKimarijiFilter;
    const textOk = !searchValue || matchSearch(row, query);
    const ok = colorOk && themeOk && kimarijiOk && textOk;
    row.style.display = ok ? "" : "none";
    if (ok) shown++;
  });
  updateResultCount(rows.length, shown, !!(searchValue || activeColorFilter || activeThemeFilter || activeKimarijiFilter));
  syncPressed();
}

// Tell screen readers which sort/filter buttons are on (aria-pressed follows the .active class)
function syncPressed() {
  document.querySelectorAll("#sort-buttons .sort-btn").forEach((b) => b.setAttribute("aria-pressed", b.classList.contains("active") ? "true" : "false"));
}

// How many poems the search/filters left (#result-count on list_en.html; does nothing on pages without it).
// Hidden while nothing is filtered
function updateResultCount(total, shown, filtering) {
  const el = document.getElementById("result-count");
  const bar = document.getElementById("result-bar");
  if (!el || !bar) return;
  bar.hidden = !filtering;
  if (!filtering) {
    el.textContent = "";
  } else if (shown === 0) {
    el.textContent = "No poems found. Try part of a poem in romaji (e.g. akinota), a word from the translation, or a poet's name.";
  } else {
    el.textContent = `Showing ${shown} of ${total} poems.`;
  }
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
    syncPressed();
  }
  syncPressed();

  function sortRows(compareFn) {
    const rows = Array.from(table.querySelectorAll("tbody tr"));
    if (!rows.length) return;
    // Rows live inside <tbody>, so put the sorted rows back into that same parent (any <thead> row is left alone)
    const parent = rows[0].parentNode;
    rows.sort(compareFn);
    rows.forEach((row) => parent.appendChild(row));
  }

  btnNumber.addEventListener("click", () => {
    sortRows((a, b) => parseInt(a.dataset.number) - parseInt(b.dataset.number));
    setActiveSort(btnNumber);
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
        // Back to number order when the kimariji filter is cleared (the color/theme filters stay)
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

  // "Clear all": removes the search text and every filter. The sort order stays (only a kimariji filter, which had switched it to kana order, goes back to number order)
  const clearBtn = document.getElementById("clear-filters");
  if (clearBtn) clearBtn.addEventListener("click", () => {
    if (activeKimarijiFilter) btnNumber.click();
    activeColorFilter = null;
    activeThemeFilter = null;
    activeKimarijiFilter = null;
    [colorFilterBtns, themeFilterBtns, kimarijiFilterBtns].forEach((btns) => btns.forEach((b) => b.classList.remove("active")));
    if (searchInput) searchInput.value = "";
    // If the page was opened with a search term (?q=…), drop it from the URL too, so a reload does not filter again
    if (location.search) history.replaceState(null, "", location.pathname + location.hash);
    applyFilters(table);
  });
}

////////////////////////////////////////////////////////////
// Search
////////////////////////////////////////////////////////////
// The top page's (index_en.html) search box has another id (homeSearchInput) and just goes to list_en.html with the term, so it is not handled here
let searchInput = document.getElementById("searchInput");

if (searchInput) {
  // Filter on every input (not keyup) so pasting or cutting from the phone's long-press menu, which presses no key, also works
  searchInput.addEventListener("input", () => {
    // While a color filter is active, only show rows that also match it
    applyFilters(document.getElementById("table"));
  });
}

// Phone toggles (.list-toggle): open the pressed panel and close the others; press again to close (on PCs the panels are always shown; css/list.css)
const panelToggles = document.querySelectorAll(".list-toggle");
panelToggles.forEach((btn) => btn.addEventListener("click", () => {
  const open = btn.getAttribute("aria-expanded") !== "true";
  panelToggles.forEach((b) => {
    const on = b === btn && open;
    b.setAttribute("aria-expanded", on ? "true" : "false");
    document.getElementById(b.getAttribute("aria-controls")).classList.toggle("is-open", on);
  });
}));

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
