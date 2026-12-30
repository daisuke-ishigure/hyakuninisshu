/* 対戦ゲームの白い帯：読み上げの声に合わせて、上の句をひらがなで1文字ずつ出す。上の句を出し終えたら、下の句も1文字ずつ続ける（下の句は声に合わせず、一定の速さ）。
   帯に入りきらなくなったら、いちばん新しい文字が見えるように、全体を左へ流す。
   karuta-taisen.html・karuta-taisen-pro.html（どちらも英語版も）と、3D版 js/karuta-taisen-3d.js が使う。
   YomiText.start(el, num, { audio, live, text })
     el … 白い帯、num … 歌番号、audio … 読み上げを鳴らす Audio、live … false を返す間は文字を進めない（札が取られたあとなど。省略可）
     text … 歌のデータを読み込めなかったときに出す上の句（省略可）
   YomiText.stop(el) … 止める（出ている文字はそのまま）。帯の中身をほかの文に書きかえたときは、ひとりでに止まる
   文字ごとの声の始まりは js/karuta-tennis-kana.js（たこテニスと共通）。声が鳴らない端末・途中で止めたときは、時計で進める */
(() => {
  'use strict';
  const BASE = document.currentScript.src, at = p => new URL(p, BASE).href;
  const LOWER_WAIT = 500, LOWER_STEP = 180, HOLD = 3000, FALLBACK = 210;   // 上の句の最後の文字から下の句まで、下の句の1文字、声の読み込みを待つ長さ、データがないときの1文字（ミリ秒）
  let times = null, poems = null, failed = false;
  const ready = Promise.all([import(at('karuta-tennis-kana.js?20261230-36')), fetch(at('hyakunin.json?20261212-01')).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })])
    .then(([k, p]) => { times = k.KANA_AT; poems = p; }).catch(e => { failed = true; console.warn('yomi-text:', e); });

  // [{ s … 出す文字（句の切れ目では、前に空白をつける）, at … 出す時刻（ミリ秒） }]
  function plan(num, text) {
    const out = [];
    if (times && poems && poems[num]) {
      const ls = poems[num].yomihuda.split('<br>'), T = times[num - 1]; let i = 0, t = 0;
      ls.slice(0, 3).forEach((l, k) => [...l].forEach((c, j) => { t = T[i++] * 10; out.push({ s: (k && !j ? '　' : '') + c, at: t }); }));
      t += LOWER_WAIT;
      ls.slice(3).forEach(l => [...l].forEach((c, j) => { out.push({ s: (j ? '' : '　') + c, at: t }); t += LOWER_STEP; }));
    } else [...String(text || '')].forEach((c, i) => out.push({ s: c, at: 130 + i * FALLBACK }));
    return out;
  }

  function stop(el) { if (el && el._yomi) { cancelAnimationFrame(el._yomi.raf); el._yomi = null; } }

  function start(el, num, { audio = null, live = null, text = '' } = {}) {
    if (!el) return; stop(el); num = Number(num);
    const run = el._yomi = { raf: 0 }, span = document.createElement('span'), file = `d_${String(num).padStart(3, '0')}.`;
    // 帯の高さがつぶれないように、幅のない文字を1つ置き、その上に文字の行を重ねる
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    el.style.fontSize = ''; el.textContent = '\u200b'; Object.assign(span.style, { position: 'absolute', left: '0', top: '0', height: '100%', display: 'flex', alignItems: 'center', whiteSpace: 'pre', willChange: 'transform' }); el.appendChild(span);
    let list = null, n = 0, t = 0, last = performance.now(), held = 0, placed = true;   // placed … 帯がかくれている間は幅が測れないので、見えてから置き直す
    function place(first) {
      const box = el.clientWidth; placed = box > 0; if (!placed) return; const w = span.offsetWidth, x = w <= box - 16 ? (box - w) / 2 : box - 8 - w;
      span.style.transition = first || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : 'transform .16s linear'; span.style.transform = `translateX(${Math.round(x)}px)`;
    }
    // 上の句だけなら入りきる大きさまで、文字を小さくする（もとの大きさの7割まで）
    function fit() {
      const upper = list.slice(0, times ? times[num - 1].length : list.length).map(o => o.s).join(''); span.textContent = upper; span.style.fontSize = ''; const w = span.offsetWidth, room = el.clientWidth - 16;
      if (w > room && room > 0) span.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(el).fontSize) * Math.max(.7, room / w) * 10) / 10}px`; span.textContent = '';
    }
    function frame(now) {
      if (el._yomi !== run) return; if (!span.isConnected) { el._yomi = null; return; } run.raf = requestAnimationFrame(frame);
      const dt = Math.min(1000, now - last); last = now; const mine = audio && String(audio.currentSrc || audio.src).includes(file);
      if (mine && !audio.paused && !audio.ended) { if (audio.currentTime > 0) t = audio.currentTime * 1000; else if ((held += dt) > HOLD) t += dt; } else t += dt;
      if (!list) { if (!times && !failed) return; list = plan(num, text); if (el.clientWidth) fit(); }
      if (live && !live()) return;
      let m = n; while (m < list.length && list[m].at <= t) m++;
      if (!placed && el.clientWidth) place(true);
      if (m !== n) { const first = !n; n = m; span.textContent = list.slice(0, n).map(o => o.s).join(''); place(first); }
      if (n >= list.length) { cancelAnimationFrame(run.raf); el._yomi = null; }
    }
    run.raf = requestAnimationFrame(frame);
  }
  window.YomiText = { start, stop, ready };
})();
