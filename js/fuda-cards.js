/* 札の表示（ゲーム終了後の「一覧／札」の切り替えの「札」）。見た目は css/fuda-cards.css。
   決まり字弓矢（js/kimariji-yumiya.js）・決まり字花火（js/kimariji-hanabi.js）・
   対戦ゲームの振り返り（js/karuta-analysis.js：karuta-taisen.html・karuta-taisen_en.html・karuta-taisen-3d.html）が使う。

   札の表は取り札（左下に決まり字）、押すと裏返して上の句・下の句（札が小さいので、ふりがなは出さない）。もう一度押すと戻る。
   取り札の文字は karuta-taisen.html の札と同じく、6文字以上の行は字間を詰めて5文字の行と同じ長さにそろえる。

   使い方：
     FudaCards.cardHTML(poem, { kimariji, note, noteClass, lang })  … 札1枚分の HTML。poem は hyakunin.json の1首分
       note：札の下に添える短い文字（「あなた」「○ 正解」など。無くてもよい）、noteClass：その文字の色（fuda-note-you など）
       link：裏返したときだけ札の下部に、その歌の解説ページ（N.html／N_en.html）を新しいタブで開く「どんな歌？」ボタンを出す（省略時 true。false で出さない）
       number：true なら、札の表の左下に正方形で囲んだ歌番号を出し、決まり字は右下へ移す（対戦ゲームの振り返り「今回の札一覧」が使う。省略時 false）
     FudaCards.toggleHTML(lang)  … 「一覧｜札」の切り替えボタンの HTML
     FudaCards.setup(root, { onChange })  … root の中の切り替えボタン・札の裏返しを動くようにする。
       root の中の data-fuda-view="list" の要素を一覧、data-fuda-view="fuda" の要素を札として出し分ける。
       onChange(view) は表示が変わるたび（最初も）に呼ぶ（説明文の書き換えなど）。戻り値の refresh() は、
       中身を入れ直したあとに呼ぶ（今の表示に合わせ直し、札の裏の文字の大きさをそろえる）
       defaultView：まだ選んだことがないときの表示（'list' か 'fuda'。省略時 'fuda'）
       storageKey：選んだ表示を覚えておく localStorage のキー（省略時 fuda_view_v2）
   最初は札で見せる。一覧と札のどちらを選んだかは、この端末に覚えておき、すべてのゲームで共通にする（localStorage の fuda_view_v2） */
(() => {
  'use strict';
  // 最初は札。以前は一覧が最初で fuda_view に「一覧」が残っている端末もあるので、キーを変えて全員いったん札から始める
  const KEY = 'fuda_view_v2';
  const TEXT = {
    ja: {
      label: '表示の切り替え', list: '一覧', fuda: '札',
      hint: '札を押すと、上の句と下の句が表示されます。もう一度押すと取り札に戻ります。裏返した札の「どんな歌？」を押すと、その歌の解説ページが新しいタブで開きます。',
      card: n => n + '番の札（押すと上の句と下の句を表示）',
      link: 'どんな歌？', linkLabel: n => n + '番の歌の解説ページを開く（新しいタブ）',
    },
    en: {
      label: 'View', list: 'List', fuda: 'Cards',
      hint: 'Tap a card to see the upper and lower verses. Tap again to turn it back. On a turned card, tap "What\'s it about?" to open that poem\'s page in a new tab.',
      card: n => 'Card for poem ' + n + ' (tap to show the full poem)',
      link: 'What\'s it about?', linkLabel: n => 'Open the page for poem ' + n + ' (new tab)',
    },
  };
  const PITCH = 1.2;   // 取り札の1文字分の長さ（文字＋字間 0.2em。css/fuda-cards.css の .res-fuda-text の letter-spacing と合わせる）
  const pageLang = () => (document.documentElement.lang === 'en' ? 'en' : 'ja');
  const T = lang => TEXT[lang || pageLang()] || TEXT.ja;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function getView(key, def) {
    try {
      const v = localStorage.getItem(key);
      return v === 'fuda' || v === 'list' ? v : def;
    } catch (e) { return def; }
  }
  function saveView(key, view) {
    try { localStorage.setItem(key, view); } catch (e) { /* 保存できなくても表示は切り替える */ }
  }

  function toggleHTML(lang) {
    const t = T(lang);
    return '<div class="fuda-view-toggle" role="group" aria-label="' + esc(t.label) + '">'
      + '<button type="button" class="fuda-view-btn" data-view="list" aria-pressed="false">' + esc(t.list) + '</button>'
      + '<button type="button" class="fuda-view-btn" data-view="fuda" aria-pressed="false">' + esc(t.fuda) + '</button>'
      + '</div>';
  }

  function cardHTML(poem, { kimariji = '', note = '', noteClass = '', lang, link = true, number = false } = {}) {
    const lines = String(poem.torihuda || '').split(/<br\s*\/?>/i).map(s => s.replace(/<[^>]+>/g, '').trim());
    const front = lines.map(s => (s.length > 5
      ? '<span style="letter-spacing:' + (5 / s.length * PITCH - 1).toFixed(3) + 'em">' + esc(s) + '</span>'
      : esc(s))).join('<br>');
    const t = T(lang), en = (lang || pageLang()) === 'en';
    return '<div class="res-fuda-item">'
      + (link ? '<span class="res-fuda-card">' : '')
      + '<button type="button" class="res-fuda" aria-pressed="false" aria-label="' + esc(t.card(poem.number)) + '">'
      + '<span class="res-fuda-inner">'
      + '<span class="res-fuda-face res-fuda-front' + (number ? ' has-number' : '') + '"><span class="res-fuda-text">' + front + '</span>'
      + '<span class="res-fuda-kimariji">' + esc(kimariji || poem.kimariji || '') + '</span>'
      + (number ? '<span class="res-fuda-number' + (String(poem.number).length > 2 ? ' num3' : '') + '">' + esc(poem.number) + '</span>' : '')
      + '</span>'
      // hyakunin.json の first/second は <ruby>・<br> を含む HTML なのでそのまま使う
      + '<span class="res-fuda-face res-fuda-back"><span class="res-fuda-uta">' + (poem.first || '') + '<br>' + (poem.second || '') + '</span></span>'
      + '</span></button>'
      // 解説ページへのボタン。札（button）の中に a は入れられないので、札に重ねて置き、裏返したときだけ見せる（css/fuda-cards.css）
      + (link ? '<a class="res-fuda-link" href="/' + encodeURIComponent(poem.number) + (en ? '_en' : '') + '.html" target="_blank" rel="noopener"'
        + ' aria-label="' + esc(t.linkLabel(poem.number)) + '">' + esc(t.link) + '</a></span>' : '')
      + (note ? '<span class="res-fuda-note ' + esc(noteClass) + '">' + esc(note) + '</span>' : '')
      + '</div>';
  }

  // 札の裏（上の句・下の句）の文字を、札ごとに枠に収まる大きさへ縮める。見えていない札（大きさ0）は飛ばし、見えたときにやる
  function fit(scope) {
    requestAnimationFrame(() => {
      scope.querySelectorAll('.res-fuda-back').forEach(back => {
        if (!back.clientWidth || back.dataset.fitW === String(back.clientWidth)) return;
        back.dataset.fitW = String(back.clientWidth);
        const uta = back.querySelector('.res-fuda-uta');
        let size = Math.max(18, Math.round(back.clientWidth * 0.12));   // 札が大きいほど大きい字から試す
        uta.style.fontSize = size + 'px';
        // 枠の内側（padding を除いた分）に収める。解説ページへのボタンがある札は、下の padding がボタンの分だけ広い
        const cs = getComputedStyle(back);
        const w = back.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        const h = back.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
        while (size > 8 && (uta.scrollWidth > w || uta.scrollHeight > h)) {
          size -= 0.5;
          uta.style.fontSize = size + 'px';
        }
      });
    });
  }

  function setup(root, { onChange, defaultView = 'fuda', storageKey = KEY } = {}) {
    // 同じ要素に2回目以降に呼ばれたとき（結果画面を出し直したとき）は、クリックの受け付けを重ねて付けない
    // （重ねると、札を1回押しただけで2回裏返って元に戻ってしまう）
    if (root._fudaCards) {
      root._fudaCards.onChange = onChange;
      root._fudaCards.key = storageKey;
      root._fudaCards.def = defaultView;
      root._fudaCards.apply();
      return root._fudaCards.api;
    }
    const ctl = { onChange, key: storageKey, def: defaultView };
    let view = getView(ctl.key, ctl.def);
    const apply = () => {
      view = getView(ctl.key, ctl.def);
      root.querySelectorAll('.fuda-view-btn').forEach(b => {
        const on = b.dataset.view === view;
        b.classList.toggle('selected', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      root.querySelectorAll('[data-fuda-view]').forEach(el => {
        el.classList.toggle('fuda-view-hidden', el.dataset.fudaView !== view);
      });
      if (ctl.onChange) ctl.onChange(view);
      if (view === 'fuda') fit(root);
    };
    ctl.apply = apply;
    root.addEventListener('click', e => {
      const btn = e.target.closest('.fuda-view-btn');
      if (btn && root.contains(btn)) {
        view = btn.dataset.view;
        saveView(ctl.key, view);
        apply();
        return;
      }
      const card = e.target.closest('.res-fuda');
      if (card && root.contains(card)) {
        const flipped = card.classList.toggle('flipped');
        card.setAttribute('aria-pressed', flipped ? 'true' : 'false');
      }
    });
    if (window.ResizeObserver) {
      // 画面の幅が変わって札の大きさが変わったら、裏の文字の大きさを合わせ直す
      new ResizeObserver(() => { if (view === 'fuda') fit(root); }).observe(root);
    }
    ctl.api = { refresh: apply };
    root._fudaCards = ctl;
    apply();
    return ctl.api;
  }

  window.FudaCards = { cardHTML, toggleHTML, setup, fit, hint: lang => T(lang).hint };
})();
