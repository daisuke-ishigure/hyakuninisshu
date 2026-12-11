/* 取り札一覧（torihuda-list.html）：100枚の取り札を karuta-taisen.html の札と同じ見た目（js/fuda-face.js）で並べる。
   ・並べ替え：番号順／あいうえお順（上の句）（読み札の文字。hyakunin.json の yomihuda）／
     あいうえお順（下の句）（取り札の文字＝下の句だけ。hyakunin.json の torihuda）
   ・絞り込み（list.html と同じく、同じボタンをもう一度押すと解除。種類の違う絞り込みは重ねられる）：
       部立て（春・夏・秋・冬・恋・旅・別離・雑。hyakunin.json の theme）
       五色百人一首の色（青・ピンク・黄・緑・橙。hyakunin.json の color）
       決まり字の字数（一字決まり〜六字決まり。hyakunin.json の kimariji の字数）。決まり字で絞り込むとあいうえお順（上の句）に並べ（list.html と同じ）、部立て・五色の絞り込みは外す
   ・札の表の右下に、上の句の決まり字を赤で出す（karuta-taisen.html の振り返りの札と同じ）
   ・「決まり字表示」ボタンを押すと、上の句の決まり字を札の天地左右の真ん中に、半透明の赤で大きく重ねる（もう一度押すと消す）
   ・札を押すと3Dで裏返り、裏に歌人名（右端の行）・上の句・下の句と「どんな歌？」（N.html へのリンク）を出す。もう一度押すと戻る
   見た目は css/torihuda-list.css。札の裏は 312×438 で組んで、札の表（.ff-face）と同じく札の幅に縮める
   英語版（torihuda-list_en.html。<html lang="en">）も同じファイルを使う：ボタン・件数などの文言は TEXT.en、
   裏の歌・歌人名は日本語のまま（札なので）、「What's it about?」は N_en.html へ */
(() => {
  'use strict';
  const W = 312, H = 438;
  const BACK_TOP = 26;   // 裏の文字の枠（.th-back-in）の上端。css/torihuda-list.css の translate と同じ
  const EN = document.documentElement.lang === 'en';
  // 文言（英語は list_en.html のボタンと同じ表記）
  const TEXT = {
    ja: {
      themes: { spring: '春', summer: '夏', autumn: '秋', winter: '冬', love: '恋', travel: '旅', farewell: '別離', misc: '雑' },
      colors: { '青': '青', 'ピンク': 'ピンク', '黄': '黄', '緑': '緑', '橙': '橙' },
      len: n => '一二三四五六'[n - 1] + '字決まり',
      all: '百首すべて', sep: '・',
      count: (cond, n, sort) => cond + '：' + n + '枚（' + sort + '）',
      sorts: { number: '番号順', kami: '上の句のあいうえお順', kana: '下の句のあいうえお順' },   // 件数の表示用（括弧が重ならない言い方）
      card: n => n + '番の取り札（押すと上の句・下の句・歌人名を表示）',
      link: 'どんな歌？', linkLabel: n => n + '番の歌の解説ページを開く',
      error: '札を読み込めませんでした。ページを読み込み直してください。',
    },
    en: {
      themes: { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter', love: 'Love', travel: 'Travel', farewell: 'Parting', misc: 'Misc.' },
      colors: { '青': 'Blue', 'ピンク': 'Pink', '黄': 'Yellow', '緑': 'Green', '橙': 'Orange' },
      len: n => n + (n === 1 ? ' syllable' : ' syllables'),
      all: 'All 100 poems', sep: ' · ',
      count: (cond, n, sort) => cond + ': ' + n + (n === 1 ? ' card' : ' cards') + ' (' + sort + ')',
      sorts: { number: 'by number', kami: 'kana order, upper verse', kana: 'kana order, lower verse' },
      card: n => 'Card for poem ' + n + ' (tap to show the upper verse, lower verse and poet)',
      link: 'What\'s it about?', linkLabel: n => 'Open the page for poem ' + n,
      error: 'The cards could not be loaded. Please reload the page.',
    },
  };
  const T = TEXT[EN ? 'en' : 'ja'];
  const THEMES = ['spring', 'summer', 'autumn', 'winter', 'love', 'travel', 'farewell', 'misc'];
  const COLORS = ['青', 'ピンク', '黄', '緑', '橙'];
  const LENS = [1, 2, 3, 4, 5, 6];
  const lenLabel = T.len;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const plain = s => String(s || '').replace(/<rt>[\s\S]*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
  // 上の句・下の句：ふりがな（<rt>）と <ruby> を外し、<br> だけ残す（札が小さいので、ふりがなは出さない）
  const verse = s => String(s || '').replace(/<rt>[\s\S]*?<\/rt>/g, '').replace(/<(?!br\s*\/?>)[^>]+>/gi, '');

  const grid = document.getElementById('th-grid');
  const sortBox = document.getElementById('th-sort');
  const themeBox = document.getElementById('th-theme');
  const fiveBox = document.getElementById('th-five');
  const lenBox = document.getElementById('th-len');
  const countEl = document.getElementById('th-count');
  const showBox = document.getElementById('th-show');
  if (!grid) return;

  let poems = [];      // { n, poem, kami(上の句から始まる読み札の文字), shimo(下の句), len(上の句の決まり字の字数) }
  const state = { sort: 'number', theme: null, five: null, len: null };

  function cardHTML(p) {
    const n = p.n, poem = p.poem;
    // 札の表（karuta-taisen.html の札と同じ）の右下に、上の句の決まり字を赤で足す
    // 「決まり字表示」のときに真ん中に重ねる大きな決まり字（.th-kima-big）も入れておく。字の大きさは字数で決める
    const kima = String(poem.kimariji || '');
    const bigSize = Math.min(130, Math.floor(340 / Math.max(1, Array.from(kima).length)));
    const face = FudaFace.html(poem.torihuda, { number: n })
      .replace(/<\/div>$/, '<span class="th-kima">' + esc(kima) + '</span>'
        + '<span class="th-kima-big" aria-hidden="true" style="font-size:' + bigSize + 'px">' + esc(kima) + '</span></div>');
    return '<div class="th-item" data-n="' + n + '">'
      + '<button type="button" class="th-card" aria-pressed="false" aria-label="' + esc(T.card(n)) + '">'
      + '<span class="th-inner">'
      + '<span class="th-face th-front">' + face + '</span>'
      + '<span class="th-face th-back"><span class="th-back-in">'
      // 歌人名を歌より前に置く（縦書きなので、いちばん右の行になる）
      + '<span class="th-uta">'
      + '<span class="th-name">' + esc(plain(poem.name)) + '</span>'   // 英語版も日本語の歌人名（札なので）
      + '<span class="th-kami">' + verse(poem.first) + '</span>'
      + '<span class="th-shimo">' + verse(poem.second) + '</span></span>'
      + '</span></span>'
      + '</span></button>'
      + '<a class="th-link" href="' + n + (EN ? '_en' : '') + '.html" tabindex="-1" aria-label="' + esc(T.linkLabel(n)) + '">' + esc(T.link) + '</a>'
      + '</div>';
  }

  // 札の大きさに合わせて、表と裏（312×438 で組んだもの）を縮める
  function scaleAll() {
    const first = grid.querySelector('.th-item:not([hidden]) .th-card');
    if (!first || !first.clientWidth) return;
    grid.style.setProperty('--th-scale', (first.clientWidth / W).toFixed(4));
    FudaFace.fit(grid);
  }

  // 裏の文字を 312×438 の枠に収まる大きさにする（縮める前の大きさで測るので、画面の幅によらず1回でよい）。
  // 歌の大きさは歌だけで決め、歌人名が長くて縦にはみ出すときは歌人名だけを小さくする
  function fitBacks() {
    grid.querySelectorAll('.th-back-in').forEach(box => {
      const uta = box.querySelector('.th-uta');
      const name = uta.querySelector('.th-name');
      const over = () => uta.offsetWidth > box.clientWidth || uta.offsetHeight > box.clientHeight;
      name.style.fontSize = uta.style.inlineSize = '';
      let size = 40;
      uta.style.fontSize = size + 'px';
      // まず歌人名の行の幅は残したまま、行の長さ（高さ）は歌だけで測る
      // （縦書きなので、行の長さ＝inline-size を 0 にする。行の幅＝block-size はそのまま）
      name.style.inlineSize = '0';
      name.style.overflow = 'hidden';
      while (size > 14 && over()) {
        size -= 0.5;
        uta.style.fontSize = size + 'px';
      }
      name.style.inlineSize = name.style.overflow = '';
      // 歌人名がはみ出すなら、歌人名だけを縮める
      const base = parseFloat(getComputedStyle(name).fontSize) / size;   // 歌に対する歌人名の大きさ（0.8 など）
      let em = base;
      while (em > 0.45 && over()) {
        em -= 0.02;
        name.style.fontSize = em.toFixed(2) + 'em';
      }
      // 歌人名を札の天地の真ん中に置くため、.th-uta の縦の長さ（縦書きの inline-size）を、
      // 枠の上端（札の上から 26）から札の真ん中（438 ÷ 2）までの2倍にする。歌は上にそろえたまま
      uta.style.inlineSize = (2 * (H / 2 - BACK_TOP)) + 'px';
    });
  }

  const match = (p, skip) => (skip === 'theme' || !state.theme || p.poem.theme === state.theme)
    && (skip === 'five' || !state.five || p.poem.color === state.five)
    && (skip === 'len' || !state.len || p.len === state.len);

  function setPressed(box, attr, value) {
    box.querySelectorAll('button').forEach(b => {
      const on = b.dataset[attr] === String(value);
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  // ボタンの枚数は「ほかの種類の絞り込みをかけたうえで、そのボタンを押したら何枚になるか」
  function updateCounts() {
    const count = (skip, test) => poems.filter(p => match(p, skip) && test(p)).length;
    themeBox.querySelectorAll('button').forEach(b => { b.querySelector('.th-num').textContent = count('theme', p => p.poem.theme === b.dataset.theme); });
    fiveBox.querySelectorAll('button').forEach(b => { b.querySelector('.th-num').textContent = count('five', p => p.poem.color === b.dataset.five); });
    lenBox.querySelectorAll('button').forEach(b => { b.querySelector('.th-num').textContent = count('len', p => p.len === Number(b.dataset.len)); });
  }

  // 並べ替え・絞り込みの3D演出（Web Animations）。
  //   残る札：前の位置から、手前に浮き上がって1回転（裏も見える）しながら新しい位置へ
  //   消える札：その場に写し（.th-ghost）を置き、奥へ倒れながら消す
  //   新しく出る札：手前から起き上がるように配る
  // 並び順の早い札から少しずつ遅らせて動かす。動きを減らす設定（prefers-reduced-motion）のときは演出しない
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canAnimate = !reduceMotion && typeof Element !== 'undefined' && Element.prototype.animate;
  const P = 'perspective(1000px) ';

  function snapshot() {
    grid.querySelectorAll('.th-ghost').forEach(g => g.remove());
    const before = new Map();
    grid.querySelectorAll('.th-item').forEach(el => {
      el.getAnimations().forEach(a => a.cancel());
      if (!el.hidden) before.set(el, el.getBoundingClientRect());
    });
    return before;
  }

  function animateChange(before, visible, firstTime) {
    const g = grid.getBoundingClientRect();
    // 画面に見えている範囲の札だけ動かす（画面の外の札まで動かすと重くなるため）
    const inView = r => r.bottom > -50 && r.top < window.innerHeight + 50;
    before.forEach((r, el) => {
      if (!el.hidden || !inView(r)) return;
      const ghost = el.cloneNode(true);
      ghost.hidden = false;
      ghost.classList.remove('th-item');
      ghost.classList.add('th-ghost');
      ghost.removeAttribute('data-n');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.cssText = 'left:' + (r.left - g.left) + 'px;top:' + (r.top - g.top) + 'px;width:' + r.width + 'px';
      grid.appendChild(ghost);
      ghost.animate([
        { transform: P + 'rotateX(0deg)', opacity: 1 },
        { transform: P + 'translateY(30px) translateZ(-260px) rotateX(75deg) rotateZ(' + (Math.random() * 30 - 15).toFixed(1) + 'deg)', opacity: 0 },
      ], { duration: 420, delay: Math.random() * 120, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' })
        .onfinish = () => ghost.remove();
    });
    let k = 0;
    visible.forEach(el => {
      const r1 = el.getBoundingClientRect();
      const r0 = before.get(el);
      if (!inView(r1) && !(r0 && inView(r0))) return;
      const delay = Math.min(k++ * 22, 520);
      if (r0) {
        const dx = r0.left - r1.left, dy = r0.top - r1.top;
        if (!dx && !dy) return;
        el.animate([
          { transform: P + 'translate(' + dx + 'px,' + dy + 'px) translateZ(0) rotateY(0deg)' },
          { transform: P + 'translate(' + (dx / 2) + 'px,' + (dy / 2) + 'px) translateZ(160px) rotateY(180deg)', offset: 0.5 },
          { transform: P + 'translate(0,0) translateZ(0) rotateY(360deg)' },
        ], { duration: 760, delay, easing: 'cubic-bezier(.35,.1,.25,1)', fill: 'backwards' });
      } else {
        el.animate([
          { transform: P + 'translateY(-60px) translateZ(260px) rotateX(-95deg)', opacity: 0 },
          { transform: P + 'translateY(0) translateZ(0) rotateX(8deg)', opacity: 1, offset: 0.75 },
          { transform: P + 'rotateX(0deg)', opacity: 1 },
        ], { duration: 620, delay: delay + (firstTime ? 0 : 180), easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' });
      }
    });
  }

  let built = false;

  function apply() {
    const before = canAnimate ? snapshot() : null;
    // 並べ替え：札（.th-item）を並べ直す
    const order = poems.slice();
    // あいうえお順（上の句）は読み札の文字（上の句から）、あいうえお順（下の句）は取り札の文字（下の句だけ）で並べる
    if (state.sort === 'kami') order.sort((a, b) => a.kami.localeCompare(b.kami, 'ja') || a.n - b.n);
    else if (state.sort === 'kana') order.sort((a, b) => a.shimo.localeCompare(b.shimo, 'ja') || a.n - b.n);
    const items = {};
    grid.querySelectorAll('.th-item').forEach(el => { items[el.dataset.n] = el; });
    let shown = 0;
    order.forEach(p => {
      const el = items[p.n];
      grid.appendChild(el);
      const on = match(p);
      el.hidden = !on;
      if (on) shown++;
    });

    setPressed(sortBox, 'sort', state.sort);
    setPressed(themeBox, 'theme', state.theme);
    setPressed(fiveBox, 'five', state.five);
    setPressed(lenBox, 'len', state.len);
    updateCounts();

    const conds = [];
    if (state.theme) conds.push(T.themes[state.theme]);
    if (state.five) conds.push(T.colors[state.five]);
    if (state.len) conds.push(lenLabel(state.len));
    countEl.textContent = T.count(conds.length ? conds.join(T.sep) : T.all, shown, T.sorts[state.sort]);
    grid.classList.toggle('th-empty', shown === 0);
    scaleAll();
    if (before) animateChange(before, order.map(p => items[p.n]).filter(el => !el.hidden), !built);
    built = true;
  }

  function flip(card, on) {
    card.classList.toggle('flipped', on);
    card.setAttribute('aria-pressed', on ? 'true' : 'false');
    const link = card.nextElementSibling;
    if (link) link.tabIndex = on ? 0 : -1;
  }

  const btn = (attrs, label) => '<button type="button" ' + attrs + ' aria-pressed="false">' + esc(label)
    + '<span class="th-num"></span></button>';

  function build() {
    themeBox.innerHTML = THEMES.map(k => btn('data-theme="' + k + '"', T.themes[k])).join('');
    fiveBox.innerHTML = COLORS.map(c => btn('data-five="' + c + '"', T.colors[c])).join('');
    lenBox.innerHTML = LENS.map(n => btn('data-len="' + n + '"', lenLabel(n))).join('');

    grid.innerHTML = poems.map(cardHTML).join('');
    fitBacks();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitBacks);
    apply();

    sortBox.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      state.sort = b.dataset.sort;
      // 「番号順」は list.html と同じく、絞り込みもすべて外す
      if (state.sort === 'number') { state.theme = null; state.five = null; state.len = null; }
      apply();
    });
    const toggle = (box, key, conv) => box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const v = conv(b.dataset[key]);
      state[key] = state[key] === v ? null : v;
      // 決まり字で絞り込んだら、上の句の決まり字のあいうえお順に並べる（list.html と同じく絞り込むとあいうえお順）
      if (key === 'len') state.sort = state.len ? 'kami' : 'number';
      // 決まり字で絞り込むときは、ほかの絞り込み（部立て・五色）をすべて外す（その字数の札をすべて見せる）
      if (key === 'len' && state.len) { state.theme = null; state.five = null; }
      apply();
    });
    toggle(themeBox, 'theme', v => v);
    toggle(fiveBox, 'five', v => v);
    toggle(lenBox, 'len', Number);
    // 決まり字表示：押すたびに、札の真ん中の大きな決まり字を出す・消す
    if (showBox) showBox.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const on = !grid.classList.contains('th-show-kima');
      grid.classList.toggle('th-show-kima', on);
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    grid.addEventListener('click', e => {
      const card = e.target.closest('.th-card');
      if (card) flip(card, !card.classList.contains('flipped'));
    });
    if (window.ResizeObserver) new ResizeObserver(scaleAll).observe(grid);
    else window.addEventListener('resize', scaleAll);
  }

  fetch('js/hyakunin.json?20261212-01').then(r => r.json()).then(hyakunin => {
    for (let n = 1; n <= 100; n++) {
      const poem = hyakunin[String(n)];
      if (!poem) continue;
      poems.push({
        n, poem,
        kami: plain(poem.yomihuda),     // あいうえお順（上の句）の並べ替えに使う読み札の文字（上の句から）
        shimo: plain(poem.torihuda),   // あいうえお順の並べ替えに使う下の句（<br> を除いた取り札の文字）
        len: Array.from(poem.kimariji || '').length,   // 上の句の決まり字の字数（一字決まり〜六字決まり）
      });
    }
    build();
  }).catch(err => {
    grid.textContent = T.error;
    console.error(err);
  });
})();
