/* 対戦ゲームの「振り返り」：ゲーム中に出てきた札を「今回の札一覧」として、list.html と同じ見た目の表で分類して見せる。
   karuta-taisen.html・karuta-taisen_en.html（平面版のロボット対戦・オンライン対戦）と
   karuta-taisen-3d.html（3D版のロボット対戦）が、終了画面の「振り返り」ボタンから呼ぶ。

   使い方：KarutaAnalysis.open({ lang: 'ja' | 'en', groups: [{ kind, title, nums }], difficulty, weak })
     weak：true なら最後に「あなたの苦手札」（これまでのロボット対戦の記録から。下の record／weakList）を続ける
     recommend：true ならリード文のあとに決まり字ゲーム（決まり字弓矢・決まり字花火）のおすすめを続ける（その言語の TEXT に recommend があるときだけ）
     difficulty：ロボット対戦の強さ 'easy'／'normal'／'hard'／'master'（見出しの横にバッジで出す。オンライン対戦では渡さない）
     kind：'took'（取った札）／'lost'（取られた札）／'left'（場に残った札）／'empty'（空札）。見出しの色と数え方に使う
     nums：歌番号の配列（並べたい順）

   表の1行は list.html と同じ js/list-rows.js（英語は js/list-rows_en.js）の buildPoemRowHTML で作り、
   データは js/hyakunin.json。どちらも初めて開いたときに読み込む。
   見た目は css/karuta-analysis.css（css/list.css の表の指定を .ka-overlay の中だけに効くよう写したもの）。 */
(() => {
  'use strict';
  const FILES = {
    css: '/css/karuta-analysis.css?20261223-02',
    // list.html・list_en.html が表の字に使っている書体（style.css の @import と、ページの Google Fonts）。
    // style.css を読み込んでいないページ（3D版）では、同じものをここで読み込む
    fonts: ['https://fonts.googleapis.com/css2?family=Noto+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap',
      'https://fonts.googleapis.com/css2?family=Kaisei+HarunoUmi:wght@500&family=Noto+Sans+JP:wght@400;700&family=Noto+Serif+JP:wght@700&display=swap'],
    rows: '/js/list-rows.js?20261223-02',
    rowsEn: '/js/list-rows_en.js?20261223-02',
    json: '/js/hyakunin.json?20261212-01',
    // 「一覧｜札」の切り替えの「札」（取り札。押すと裏返して上の句・下の句）。決まり字弓矢・決まり字花火と同じもの
    fudaJs: '/js/fuda-cards.js?20261223-01',
    fudaCss: '/css/fuda-cards.css?20261223-01',
  };
  const TEXT = {
    ja: {
      title: '今回の札一覧', close: '閉じる', loading: '読み込み中…', none: 'なし', error: '読み込めませんでした。通信状態を確かめて、もう一度お試しください。',
      hint: '歌番号を押すと、その歌の解説ページが新しいタブで開きます。和歌を押すと、現代語訳が表示されます。',
      // open({ recommend: true }) のときだけ、リード文のあとに続ける（karuta-taisen.html・karuta-taisen_en.html と、そこに埋め込まれた 3D 版）
      recommend: '決まり字を覚えるときは<a href="/kimariji-yumiya.html" target="_blank" rel="noopener">「決まり字弓矢」</a>、<a href="/kimariji-hanabi.html" target="_blank" rel="noopener">「決まり字花火」</a>のゲームがおすすめです。',
      count: (n, kind) => `${n}${kind === 'empty' ? '首' : '枚'}`,
      th: ['番号', '和歌・作者'], open: '▼ 現代語訳', shut: '▲ 閉じる',
      mode: { easy: 'やさしい', normal: 'ふつう', hard: 'むずかしい', master: '鬼' }, modeLabel: 'ロボットの強さ：',
      weakTitle: 'あなたの苦手札',
      weakDesc: '3回以上出て、最近5回のうち取れた（正解した）のが半分に満たない札を、取れなかった順に並べています。苦手札の記録は、対戦型かるたゲーム（ロボット対戦）・競技かるた 対戦ゲーム（ロボット対戦）・かるたゲーム・かるたクイズ・決まり字弓矢・決まり字花火・かるたボウリング・かるた麻雀・百人一首 かるたベースボール・百人一首 かるたラグビー・百人一首 かるたフィギュアスケート・百人一首 かるたドラゴンボートレース・百人一首 かるたスノーボード・百人一首 かるた海上綱引き・百人一首 かるたバスケットボール・百人一首 羊たちのおやすみ大作戦・百人一首 かるた駅伝・百人一首 たこテニス・百人一首 蛇使いゲーム・百人一首 かるたサッカー・百人一首 たこあげの21のゲームで共通です。記録はお使いの機器（PCやタブレット、スマホなど）のブラウザのみに残ります。',
      weakNote: (ok, n) => `最近${n}回で${ok}回取れた`,
      weakNone: 'まだ苦手札はありません。同じ札が3回以上出ると、取れなかった札がここに出ます。',
      weakClear: '苦手札の記録を消す', weakConfirm: 'これまでの苦手札の記録を消しますか？（元に戻せません）', weakCleared: '記録を消しました。',
    },
    en: {
      title: 'List of Cards in This Game', close: 'Close', loading: 'Loading…', none: 'None', error: 'Could not load the data. Please check your connection and try again.',
      hint: 'Tap a poem number to open that poem\'s page in a new tab. Tap a poem to show its translation.',
      recommend: ' To memorize the kimariji, we recommend the games <a href="/kimariji-yumiya_en.html" target="_blank" rel="noopener">"Kimariji Yumiya"</a> and <a href="/kimariji-hanabi_en.html" target="_blank" rel="noopener">"Kimariji Fireworks"</a>.',
      count: (n, kind) => kind === 'empty' ? `${n} poem${n === 1 ? '' : 's'}` : `${n} card${n === 1 ? '' : 's'}`,
      th: ['No.', 'Poem / Poet'], open: '▼ translation', shut: '▲ close',
      mode: { easy: 'Easy', normal: 'Normal', hard: 'Hard', master: 'Oni' }, modeLabel: 'Robot level: ',
      weakTitle: 'Your Weak Cards',
      weakDesc: 'Cards that came up 3 or more times that you got less than half the time in the last 5, listed from the ones you missed most. The record is shared by these 21 games: Hyakunin Isshu Online Battle (robot matches), Competitive Karuta Game (with Penalty Cards, robot matches), Karuta Game, Karuta Quiz, Kimariji Yumiya, Kimariji Fireworks, Karuta Bowling, Hyakunin Isshu Mahjong, Hyakunin Isshu Karuta Baseball, Hyakunin Isshu Karuta Rugby, Hyakunin Isshu Karuta Figure Skating, Hyakunin Isshu Karuta Dragon Boat Race, Hyakunin Isshu Karuta Snowboarding, Hyakunin Isshu Karuta Sea Tug-of-War, Hyakunin Isshu Karuta Basketball, Hyakunin Isshu: The Sheep’s Goodnight Mission, Hyakunin Isshu Karuta Ekiden (in Japanese), Hyakunin Isshu Octopus Tennis (in Japanese), Hyakunin Isshu Snake Charmer (in Japanese), Hyakunin Isshu Karuta Soccer (in Japanese) and Hyakunin Isshu Kite Flying (in Japanese). It is kept only in the browser on your device (PC, tablet, smartphone, etc.).',
      weakNote: (ok, n) => `Took ${ok} of last ${n}`,
      weakNone: 'No weak cards yet. Cards you miss will appear here once they have come up 3 or more times.',
      weakClear: 'Clear weak-card record', weakConfirm: 'Clear your weak-card record? This cannot be undone.', weakCleared: 'The record has been cleared.',
    },
  };

  let poemsPromise = null, rowsPromise = null, fudaPromise = null, fontsLoaded = false;
  function loadCss() {
    if (document.querySelector('link[data-karuta-analysis]')) return;
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = FILES.css; l.dataset.karutaAnalysis = '1';
    document.head.appendChild(l);
  }
  function loadFonts() {
    if (fontsLoaded || document.querySelector('link[href*="css/style.css"]')) return;
    fontsLoaded = true;
    FILES.fonts.forEach(href => {
      const f = document.createElement('link');
      f.rel = 'stylesheet'; f.href = href;
      document.head.appendChild(f);
    });
  }

  /* 「振り返り」ボタンの枠に沿って光が回る演出（After Effects のパスのトリミングのように、枠の線の一部だけを光らせて動かす）。
     ボタンと同じ大きさ・角丸の四角を SVG で重ね、pathLength=100 の線の破線（光の筋）をずらし続ける。
     ボタンの大きさが変わったとき（非表示から表示に変わったときも）は ResizeObserver で四角を合わせ直す */
  function decorate(btn) {
    if (!btn || btn.dataset.kaGlow) return;
    btn.dataset.kaGlow = '1';
    loadCss();
    btn.classList.add('ka-glow-btn');
    const NS = 'http://www.w3.org/2000/svg', PAD = 3;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'ka-glow');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const rects = ['ka-glow-head'].map(cls => {
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('class', cls);
      r.setAttribute('pathLength', '100');
      svg.appendChild(r);
      return r;
    });
    btn.appendChild(svg);
    const fit = () => {
      const w = btn.offsetWidth, h = btn.offsetHeight;
      if (!w || !h) return;
      const radius = Math.min(parseFloat(getComputedStyle(btn).borderTopLeftRadius) || 0, h / 2);
      svg.setAttribute('width', w + PAD * 2);
      svg.setAttribute('height', h + PAD * 2);
      svg.setAttribute('viewBox', `0 0 ${w + PAD * 2} ${h + PAD * 2}`);
      rects.forEach(r => {
        // ボタンの枠線（1px）の真ん中に光の線が来るよう、半ピクセル内側に描く
        r.setAttribute('x', PAD + 0.5); r.setAttribute('y', PAD + 0.5);
        r.setAttribute('width', Math.max(0, w - 1)); r.setAttribute('height', Math.max(0, h - 1));
        r.setAttribute('rx', Math.max(0, radius - 0.5)); r.setAttribute('ry', Math.max(0, radius - 0.5));
      });
    };
    fit();
    if (window.ResizeObserver) new ResizeObserver(fit).observe(btn);
    else window.addEventListener('resize', fit);
  }
  // 歌番号 → hyakunin.json の1首分
  function loadPoems() {
    if (!poemsPromise) {
      poemsPromise = fetch(FILES.json).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(data => {
        const byNum = {};
        Object.keys(data).forEach(k => { byNum[String(data[k].number)] = data[k]; });
        return byNum;
      });
      poemsPromise.catch(() => { poemsPromise = null; });             // 失敗したら次に開いたときに読み直す
    }
    return poemsPromise;
  }
  // 表の1行を作る buildPoemRowHTML（list.html と同じもの）
  function loadRows(lang) {
    if (typeof window.buildPoemRowHTML === 'function' || typeof buildPoemRowHTML === 'function') return Promise.resolve();
    if (!rowsPromise) {
      rowsPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = lang === 'en' ? FILES.rowsEn : FILES.rows;
        s.onload = resolve; s.onerror = reject;
        document.head.appendChild(s);
      });
      rowsPromise.catch(() => { rowsPromise = null; });
    }
    return rowsPromise;
  }
  // 札の表示（js/fuda-cards.js と css/fuda-cards.css）。初めて開いたときに読み込む
  function loadFuda() {
    if (!document.querySelector('link[data-fuda-cards]')) {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = FILES.fudaCss; l.dataset.fudaCards = '1';
      document.head.appendChild(l);
    }
    if (window.FudaCards) return Promise.resolve();
    if (!fudaPromise) {
      fudaPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = FILES.fudaJs;
        s.onload = resolve; s.onerror = reject;
        document.head.appendChild(s);
      });
      fudaPromise.catch(() => { fudaPromise = null; });
    }
    return fudaPromise;
  }
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /* ロボット対戦の強さのバッジ（HTML の文字列）。対戦中の画面・結果画面でも使う。強さが無い・知らない値なら空文字 */
  function modeBadge(level, lang) {
    const T = TEXT[lang] || TEXT.ja;
    if (!Object.prototype.hasOwnProperty.call(T.mode, level)) return '';
    loadCss();
    return `<span class="karuta-mode" data-level="${level}" role="img" aria-label="${T.modeLabel}${T.mode[level]}"><span class="karuta-mode-icon">👾</span> ${T.mode[level]}</span>`;
  }

  // ===== 苦手札の記録（ロボット対戦の結果。この端末のブラウザの localStorage だけに保存し、サーバーには送らない） =====
  // 形：{ g: 記録した試合数, p: { 歌番号: { t: 取った回数, l: 取られた回数, r: 最近の結果（'o' 取った／'x' 取られた。新しいものが右、最大 WEAK_RECENT 字） } } }
  // 苦手札：読まれて取り合った回数（t + l）が WEAK_MIN 回以上で、最近の結果のうち取れたのが半分に満たない札
  // 記録するゲーム：karuta-taisen.html・karuta-taisen-pro.html のロボット対戦、決まり字弓矢（取った／ロボットに取られた）、決まり字花火（正解／不正解・落ちた）、
  // かるた麻雀（自分でそろえた／相方が出ていたのにそろえなかった。js/uta-mahjong.js）、かるたボウリング（正解／不正解・時間切れ。js/karuta-bowling.js）、
  // 百人一首 かるたベースボール（あなたが答えた歌の正解／不正解・時間切れ。js/hyakunin-baseball.js）
  const WEAK_KEY = 'karuta_weak_v1';
  const WEAK_RECENT = 5, WEAK_MIN = 3;
  function loadWeak() {
    try { const d = JSON.parse(localStorage.getItem(WEAK_KEY)); if (d && d.p && typeof d.p === 'object') return d; } catch (e) { }
    return { g: 0, p: {} };
  }
  // 試合が終わったときに呼ぶ。took：自分が取った札、lost：ロボットに取られた札（歌番号の配列）。場に残った札・空札は数えない
  function record({ took = [], lost = [] } = {}) {
    if (!took.length && !lost.length) return;
    const d = loadWeak();
    const add = (n, ok) => {
      const k = String(n);
      const s = d.p[k] || (d.p[k] = { t: 0, l: 0, r: '' });
      if (ok) s.t++; else s.l++;
      s.r = (String(s.r || '') + (ok ? 'o' : 'x')).slice(-WEAK_RECENT);
    };
    took.forEach(n => add(n, true));
    lost.forEach(n => add(n, false));
    d.g = (d.g || 0) + 1;
    try { localStorage.setItem(WEAK_KEY, JSON.stringify(d)); } catch (e) { }
  }
  // 苦手札を、最近取れた割合の低い順（同じなら取られた回数の多い順、歌番号順）に返す
  function weakList() {
    const d = loadWeak();
    return Object.keys(d.p).map(n => {
      const s = d.p[n], r = String(s.r || '');
      return { n, t: s.t || 0, l: s.l || 0, ok: [...r].filter(c => c === 'o').length, recent: r.length };
    }).filter(x => x.t + x.l >= WEAK_MIN && x.recent > 0 && x.ok / x.recent < 0.5)
      .sort((a, b) => a.ok / a.recent - b.ok / b.recent || b.l - a.l || a.n - b.n);
  }
  function clearWeak() { try { localStorage.removeItem(WEAK_KEY); } catch (e) { } }
  function hasWeakRecord() { return Object.keys(loadWeak().p).length > 0; }
  // 苦手札の欄の文言（karuta-taisen-pro-shared.js が自分の結果画面に同じ欄を作るときに使う）
  function weakText(lang) {
    const T = TEXT[lang] || TEXT.ja;
    return { title: T.weakTitle, desc: T.weakDesc, note: T.weakNote, none: T.weakNone, clear: T.weakClear, confirm: T.weakConfirm, cleared: T.weakCleared };
  }

  // 振り返りの最後に続ける「あなたの苦手札」。一覧（表）と札の両方を作り、札には最近の成績を添える
  function weakSectionHTML(T, lang, poems, build, Fuda) {
    const list = weakList().filter(x => poems[x.n]);
    const hasRecord = hasWeakRecord();
    return `<section class="ka-group ka-weak" data-kind="weak">` +
      `<div class="ka-group-title">${esc(T.weakTitle)}<span class="ka-count">${esc(T.count(list.length, 'weak'))}</span></div>` +
      `<p class="ka-weak-desc">${esc(T.weakDesc)}</p>` +
      (list.length
        ? `<table data-fuda-view="list"><thead><tr><th scope="col">${esc(T.th[0])}</th><th scope="col">${esc(T.th[1])}</th></tr></thead><tbody>${list.map(x => build(poems[x.n])).join('')}</tbody></table>` +
          `<div class="res-fuda-grid" data-fuda-view="fuda">${list.map(x => Fuda.cardHTML(poems[x.n], { lang, number: true, note: T.weakNote(x.ok, x.recent), noteClass: 'fuda-note-ng' })).join('')}</div>`
        : `<p class="ka-none">${esc(T.weakNone)}</p>`) +
      (hasRecord ? `<p class="ka-weak-clear-row"><button type="button" class="ka-weak-clear">${esc(T.weakClear)}</button></p>` : '') +
      `</section>`;
  }

  function open({ lang = 'ja', groups = [], difficulty = null, recommend = false, weak = false } = {}) {
    const T = TEXT[lang] || TEXT.ja;
    loadCss();
    loadFonts();
    const prev = document.querySelector('.ka-overlay');
    if (prev) prev.remove();
    const root = document.createElement('div');
    root.className = 'ka-overlay';
    root.lang = lang === 'en' ? 'en' : 'ja';
    root.innerHTML =
      `<div class="ka-panel" role="dialog" aria-modal="true" aria-label="${esc(T.title)}">` +
      `<div class="ka-head"><div class="ka-title">${esc(T.title)}${modeBadge(difficulty, lang)}</div><button type="button" class="ka-close">${esc(T.close)}</button></div>` +
      `<div class="ka-body"><p class="ka-msg">${esc(T.loading)}</p></div>` +
      `</div>`;
    document.body.appendChild(root);
    const body = root.querySelector('.ka-body');
    const close = () => { root.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    root.querySelector('.ka-close').addEventListener('click', close);
    root.addEventListener('click', e => { if (e.target === root) close(); });   // 外側（暗いところ）を押しても閉じる
    root.querySelector('.ka-close').focus({ preventScroll: true });

    Promise.all([loadPoems(), loadRows(lang), loadFuda()]).then(([poems]) => {
      if (!root.isConnected) return;
      const build = window.buildPoemRowHTML || buildPoemRowHTML;            // eslint-disable-line no-undef
      const Fuda = window.FudaCards;
      // 一覧（list.html と同じ表）と札（取り札。押すと裏返して上の句・下の句）を切り替えられる。説明文も表示に合わせて出し分ける
      body.innerHTML = Fuda.toggleHTML(lang) +
        `<p class="ka-hint"><span data-fuda-view="list">${esc(T.hint)}</span><span data-fuda-view="fuda">${esc(Fuda.hint(lang))}</span>${recommend && T.recommend ? T.recommend : ''}</p>` + groups.map(g => {
        const nums = (g.nums || []).map(String).filter(n => poems[n]);
        return `<section class="ka-group" data-kind="${esc(g.kind || '')}">` +
          `<div class="ka-group-title">${esc(g.title)}<span class="ka-count">${esc(T.count(nums.length, g.kind))}</span></div>` +
          (nums.length
            ? `<table data-fuda-view="list"><thead><tr><th scope="col">${esc(T.th[0])}</th><th scope="col">${esc(T.th[1])}</th></tr></thead><tbody>${nums.map(n => build(poems[n])).join('')}</tbody></table>` +
              `<div class="res-fuda-grid" data-fuda-view="fuda">${nums.map(n => Fuda.cardHTML(poems[n], { lang, number: true })).join('')}</div>`
            : `<p class="ka-none">${esc(T.none)}</p>`) +
          `</section>`;
      }).join('') + (weak ? weakSectionHTML(T, lang, poems, build, Fuda) : '');
      Fuda.setup(body);
      // 苦手札の記録を消す（確かめてから。消したら欄を「消しました」にする）
      const clearBtn = body.querySelector('.ka-weak-clear');
      if (clearBtn) clearBtn.addEventListener('click', () => {
        if (!window.confirm(T.weakConfirm)) return;
        clearWeak();
        const sec = clearBtn.closest('.ka-weak');
        sec.querySelectorAll('table, .res-fuda-grid, .ka-none, .ka-weak-clear-row').forEach(el => el.remove());
        sec.querySelector('.ka-count').textContent = T.count(0, 'weak');
        sec.insertAdjacentHTML('beforeend', `<p class="ka-none">${esc(T.weakCleared)}</p>`);
      });
      // 解説ページはゲームの画面を残したまま、新しいタブで開く
      body.querySelectorAll('a[href]').forEach(a => { a.target = '_blank'; a.rel = 'noopener'; });
      // 和歌を押すと現代語訳を開閉（list.html と同じ。決まり字はいつも見せている）
      body.addEventListener('click', e => {
        const td = e.target.closest('td[data-has-modern]');
        if (!td || e.target.closest('.waka-game-links')) return;
        const el = td.querySelector('.modern-text'), toggle = td.querySelector('.modern-toggle');
        const isOpen = el.style.display !== 'none';
        el.style.display = isOpen ? 'none' : 'block';
        toggle.textContent = isOpen ? T.open : T.shut;
        td.classList.toggle('is-open', !isOpen);
      });
    }).catch(() => {
      if (root.isConnected) body.innerHTML = `<p class="ka-msg">${esc(T.error)}</p>`;
    });
  }

  // 結果画面に「あなたの苦手札」の欄を作る（かるたゲーム karuta.html・かるたクイズ kimariji.html・かるた麻雀・かるたボウリングと各英語版、百人一首 かるたベースボール）。
  // 見出し・説明・札・「苦手札の記録を消す」を el に入れる。札の並べ方は各ゲームの cards(歌番号の配列, 札を入れる要素, weakList の結果)。
  // 見た目は css/karuta-analysis.css の .ka-weak-box（ページで読み込んでおく）
  function weakBox(el, { lang = 'ja', cards } = {}) {
    if (!el) return;
    const T = TEXT[lang] || TEXT.ja;
    const list = weakList();
    el.classList.add('ka-weak-box');
    el.innerHTML = `<p class="ka-weak-title">${esc(T.weakTitle)}<span class="ka-count">${esc(T.count(list.length, 'weak'))}</span></p>` +
      `<p class="ka-weak-desc">${esc(T.weakDesc)}</p>` +
      (list.length ? '<div class="ka-weak-cards"></div>' : `<p class="ka-none">${esc(T.weakNone)}</p>`) +
      (hasWeakRecord() ? `<p class="ka-weak-clear-row"><button type="button" class="ka-weak-clear">${esc(T.weakClear)}</button></p>` : '');
    if (list.length && cards) cards(list.map(x => Number(x.n)), el.querySelector('.ka-weak-cards'), list);
    const btn = el.querySelector('.ka-weak-clear');
    if (btn) btn.addEventListener('click', () => {
      if (!window.confirm(T.weakConfirm)) return;
      clearWeak();
      el.querySelectorAll('.ka-weak-cards, .ka-none, .ka-weak-clear-row').forEach(x => x.remove());
      el.querySelector('.ka-count').textContent = T.count(0, 'weak');
      el.insertAdjacentHTML('beforeend', `<p class="ka-none">${esc(T.weakCleared)}</p>`);
    });
  }

  window.KarutaAnalysis = { open, decorate, modeBadge, record, weakList, clearWeak, hasWeakRecord, weakText, weakBox };
})();
