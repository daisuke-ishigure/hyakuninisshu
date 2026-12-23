"use strict";
// 百人一首一覧の「表の1行」を作るテンプレート。
// index.html・list.html の表は _tools/build-index-poem-table.mjs が Node でこのテンプレートから作り、HTMLに直書きしている。
// （js/list.js は、表が直書きされていないページではブラウザで hyakunin.json から表を作る）
// 行の見た目・バッジを変えたら、_tools/build-index-poem-table.mjs を実行して両ページの表も作り直すこと。

////////////////////////////////////////////////////////////
// カラー定義
////////////////////////////////////////////////////////////

const colorMap = {
  "赤": "#fde8e8",
  "橙": "#fef0e0",
  "黄": "#fefbe0",
  "緑": "#e8f5e8",
  "青": "#e8f0fe",
  "紫": "#f3e8fe",
  "ピンク": "#fde8f3",
  "白": "#f9f9f9",
  "灰": "#efefef",
};

function escapeHTMLText(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// hyakunin.json の1首分から、表の <tr>…</tr> のHTML文字列を作る
// opts.detailLink：現代語訳の下に「N番「初句」の意味・解説を詳しく見る」のリンクを入れる（list.html だけ。
// 番号のバッジだけではリンクの文字が数字だけになり、どの歌の解説か伝わらないため）
// opts.audio：決まり字の右に「▶ 音声」ボタン（その歌の読み上げ。音声の種類・連続再生は js/list-audio.js。list.html だけ）
// opts.toggleButton：「▼ 現代語訳」を <button> にする（キーボード・読み上げソフトでも開けるように。list.html だけ。ほかのページは <span> のまま）
function buildPoemRowHTML(poem, opts) {
  const detailLink = !!(opts && opts.detailLink);
  const audio = !!(opts && opts.audio);
  // opts.torifuda：取り札の文字（3行を「|」でつないだもの）を行の data-torihuda に入れておく。現代語訳を開いたときに
  // js/list.js が決まり字の下に取り札（js/fuda-face.js の FudaFace）を描く。list.html だけ
  const torifudaAttr = opts && opts.torifuda && poem.torihuda
    ? ` data-torihuda="${escapeHTMLText(poem.torihuda.split(/<br\s*\/?>/).map((s) => s.replace(/<[^>]*>/g, "").trim()).join("|"))}"`
    : "";
  const num = poem.number;
  const flat = (s) => s.replace(/<br\s*\/?>/g, " ");
  const hiragana = poem.hiragana || (poem.yomihuda || "").replace(/<br\s*\/?>/g, "");
  const modernText = poem.modern || "";
  const bg = poem.color && colorMap[poem.color];

  // 検索用の文字（読み札の仮名・漢字かな交じりの歌＋歌人名）。以前は非表示の <td> 3列に入れていたが、
  // 同じ歌の文字が画面に出ない形でページ内に何度も並ぶのを避けるため、属性 data-search にまとめた（js/list.js の検索が読む）
  const searchText = [
    (poem.yomihuda || "").replace(/<rt>.*?<\/rt>/g, "").replace(/<[^>]*>/g, ""),
    (poem.forConsole || "").replace(/ /g, "").replace(/\s+/g, " "),
  ].join(" ");

  // 上の句と下の句の間の改行は、画面幅960px未満だけCSS（list.css の .waka-br）で出す
  // 和歌は3通り：.waka-kanji（漢字かな交じり・ルビ付き。ふだんの表示）、.waka-yomi（読むときの音の全文ひらがな。yomi）、
  // .waka-fuda（かるたの札と同じ書き方＝昔のかなづかいの全文ひらがな。yomihuda）。
  // よみは hidden で隠しておき、list.html の「漢字｜よみ｜ふだ」の切り替えで入れ替える（#table に .show-yomi／.show-fuda が付く）。
  // ふだは「よみ」とほとんど同じ文なので、同じ歌がHTMLに3回並ばないよう、句を「|」で区切って属性 data-fuda に入れておき、
  // 「ふだ」を選んだときに renderFudaSpans() が .waka-fuda を作る
  // 句ごとに <span class="ku"> で包み、スマホで句の途中から折り返さないようにする（list.html の CSS）
  const fudaKu = (poem.yomihuda || "").split(/<br\s*\/?>/).map((s) => s.replace(/<[^>]*>/g, "").trim());
  // yomi は「上の句（句の間は半角空白）＋全角空白＋下の句」
  const yomiHalves = (poem.yomi || "").split("\u3000").map((h) => h.split(" ").map((k) => '<span class="ku">' + escapeHTMLText(k) + "</span>").join(" "));
  const wakaHTML =
    '<span class="waka-kanji">' + flat(poem.first) + ' <br class="waka-br">' + flat(poem.second) + "</span>" +
    (yomiHalves.length === 2 ? '<span class="waka-yomi" hidden>' + yomiHalves[0] + ' <br class="waka-br">' + yomiHalves[1] + "</span>" : "");
  const fudaAttr = fudaKu.length === 5 ? ` data-fuda="${escapeHTMLText(fudaKu.join("|"))}"` : "";

  // 解説ページへのリンク（opts.detailLink のとき）。初句は漢字かな交じりの歌（forConsole）の最初の句
  const firstKu = (poem.forConsole || "").split(/[ \n]/)[0];
  const detailHTML = detailLink
    ? `<a class="modern-detail-link" href="/${num}.html">${num}番「${escapeHTMLText(firstKu)}」の意味・解説を詳しく見る</a>`
    : "";

  // 決まり字と歌人名・生没年（以前はここに解説ページ・各ゲームへのボタンも並べていたが、削除した）
  const gameLinksHTML =
    '<div class="waka-game-links">' +
    // 決まり字：いつも作者名の行の左端（セルの左下）に、「決まり字：」の文字なしでカプセル形の枠に入れて出す（list.css の .kimariji-label）。
    // 何の文字か分かるよう、title（マウスを乗せると出る）と読み上げ用の文字で「決まり字」と伝える
    (poem.kimariji ? '<span class="kimariji-label" title="決まり字"><span class="visually-hidden">決まり字：</span>' + escapeHTMLText(poem.kimariji) + "</span>" : "") +
    (audio
      ? `<button type="button" class="poem-audio-btn" aria-pressed="false" aria-label="${num}番の歌の読み上げを聞く"><span class="poem-audio-icon" aria-hidden="true"></span><span class="poem-audio-text">音声</span></button>`
      : "") +
    '<span class="small">' + poem.name + (poem.date ? "（" + poem.date + "）" : "") + "</span>" +
    "</div>";

  return (
    `<tr data-number="${num}" data-color="${escapeHTMLText(poem.color || "")}" data-theme="${escapeHTMLText(poem.theme || "")}" data-hiragana="${escapeHTMLText(hiragana)}" data-search="${escapeHTMLText(searchText)}"${fudaAttr}${torifudaAttr}>` +
    `<td${bg ? ` style="background-color: ${bg};"` : ""}>` +
    `<a class="num-badge" href="/${num}.html" data-number="${num}" data-tooltip="解説ページへ">${num}</a></td>` +
    `<td style="background-color: #F7F1E0; cursor: pointer; position: relative;"${modernText ? ' data-has-modern="1"' : ""}>` +
    wakaHTML +
    (!modernText ? "" : opts && opts.toggleButton
      ? `<button type="button" class="modern-toggle" aria-expanded="false" aria-label="${num}番の歌の現代語訳">▼ 現代語訳</button>`
      : '<span class="modern-toggle">▼ 現代語訳</span>') +
    (modernText ? '<span class="modern-text" style="display:none;">' + modernText + detailHTML + "</span>" : "") +
    gameLinksHTML +
    "</td>" +
    "</tr>"
  );
}

// 「ふだ」表示用の .waka-fuda を、行の data-fuda（句を「|」で区切った札の書き方）から作る。作ってある行はそのまま。
// 「ふだ」を選んだときに呼ぶ（list.html）。root は表（#table など）
function renderFudaSpans(root) {
  root.querySelectorAll("tr[data-fuda]").forEach((row) => {
    if (row.querySelector(".waka-fuda")) return;
    const ku = row.dataset.fuda.split("|");
    if (ku.length !== 5) return;
    const k = (s) => '<span class="ku">' + escapeHTMLText(s) + "</span>";
    const span = document.createElement("span");
    span.className = "waka-fuda";
    span.hidden = true;
    span.innerHTML = ku.slice(0, 3).map(k).join(" ") + ' <br class="waka-br">' + ku.slice(3).map(k).join(" ");
    const after = row.querySelector(".waka-yomi") || row.querySelector(".waka-kanji");
    if (after) after.after(span);
  });
}
