/* 3Dゲーム共通：ゲーム中の画面の高さ。iPhone の Safari で、画面の下に余白が残らないようにする。
   ・高さ：Safari はアドレスバーが縮んだあとも visualViewport の値が古いままのことがあるので、100dvh の実測と比べて大きいほうを --vh100 に書く。
     値が変わったときだけ書くので、アドレスバーの出し入れのほかでは高さは動かない。
   ・ホームバーの部分：iPhone・iPad のゲーム中だけ viewport-fit=cover にして、3D の絵とパネルの地の色を画面のいちばん下まで広げる。
     ボタンや札は #game-section（ホームバー・カメラの部分をのぞいた範囲）の中に置いたままなので、位置の計算は変わらない。
     パソコンと Android では cover にせず、--sab なども 0 のまま（見た目は前と同じ）。
   ・ツールバーの裏：いまの Safari はツールバーがページに重なって浮く。position: fixed のものはその裏に描かれず、地の色だけが見えて余白になる
     （iPhone 17・iOS 27.2 で確認）。そこでゲーム中は body の固定をやめてふつうの流れに置き、縦向きでは 3D の絵とパネルを --ext ぶん下まで伸ばす。
     それでも裏に地の色が出る機種のために、html の地の色を、下に出ているパネルの色に合わせる（上は細い帯 #gv-top で bg の色のまま）。
   ・ブラウザのバー：バーの大きさは、始めた瞬間のままゲーム中も変わらず、ページからは隠せない（iPhone の Chrome で確認）。
     そこでスタート画面でバーが出ているあいだだけ、スタートボタンの下に案内 .gv-tip を出す（縦向きだけ。消えても場所は残し、ボタンの位置は動かさない）。
   const gv = gameViewport({ relayout, bg, canvas, panels, fills, css, on, tint })
     tint … panels のほかに、下に出ているあいだ地の色を合わせるもの（{ セレクタ: 色 }）
     relayout … 高さや余白が変わったときに呼ぶ、bg … 横向きの左右などに見える地の色、canvas … 下まで広げる 3D のキャンバス
     panels … 下に付くパネル（{ セレクタ: 地の色 }）、fills … 画面をおおう暗い幕などのセレクタ、on … 遊んでいるか
   gv.sync() … --vh100 を書く、gv.ext() … キャンバスが #game-section より下へはみ出している高さ（px） */
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const root = document.documentElement;

export function gameViewport({ relayout, bg = '', canvas = '', panels = {}, fills = [], css = '', tint = {}, on = () => document.body.classList.contains('game-active') }) {
  const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100dvh;visibility:hidden;pointer-events:none';
  const inset = document.createElement('div'); inset.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:var(--sat,0) var(--sar,0) var(--sab,0) var(--sal,0)';
  document.body.append(probe, inset);
  const height = () => { const v = window.visualViewport; return Math.round(!v ? Math.max(innerHeight, probe.offsetHeight) : v.scale > 1.01 ? probe.offsetHeight : Math.max(v.height, probe.offsetHeight)); };   // 指で拡大しているときの visualViewport は小さくなるので使わない
  const insets = () => { const s = getComputedStyle(inset); return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].join(); };
  let key = '';
  function sync() { const h = height(); key = `${h},${insets()}`; const v = `${h}px`; if (root.style.getPropertyValue('--vh100') !== v) root.style.setProperty('--vh100', v); }
  const check = () => { if (on() && `${height()},${insets()}` !== key) { sync(); relayout(); } };
  setInterval(check, 400);   // resize が届かないことがあるので、ときどき確かめる
  const cv = canvas && document.querySelector(canvas), sec = document.getElementById('game-section');
  const ext = () => (IOS && cv && sec ? Math.max(0, cv.clientHeight - sec.clientHeight) : 0);
  if (!IOS) return { sync, ext };

  const meta = document.querySelector('meta[name="viewport"]'), base = meta.content, G = 'html.gv body.game-active', st = document.createElement('style');
  st.textContent = `
html.gv { --sat: env(safe-area-inset-top, 0px); --sar: env(safe-area-inset-right, 0px); --sab: env(safe-area-inset-bottom, 0px); --sal: env(safe-area-inset-left, 0px); --ext: var(--sab); overscroll-behavior: none;${bg ? ` background: var(--gvbg, ${bg}) !important;` : ''} }
@media (orientation: portrait) { html.gv { --ext: max(var(--sab), 120px); } }
html.gv:has(body.game-active) { height: 100%; overflow: hidden; }
${G} { display: flow-root; position: relative; width: 100%; height: calc(var(--vh100) - var(--sab) + var(--ext)); margin: 0; padding: 0; overflow: clip; overscroll-behavior: none;${bg ? ' background: none !important;' : ''} }
#gv-top { display: none; position: fixed; top: 0; left: 0; right: 0; z-index: 2147483000; height: 4px; background: ${bg}; }
${bg ? '@media (orientation: portrait) { html.gv #gv-top { display: block; } }' : ''}
${G} #game-section { width: calc(100% - var(--sal) - var(--sar)); min-width: 0; height: calc(var(--vh100) - var(--sat) - var(--sab)); min-height: 0; margin: var(--sat) var(--sar) 0 var(--sal); overflow: visible; }
${G} :has(#game-section) { background: none !important; }
${G} #game-section::after { bottom: calc(-1 * var(--ext)); }
${canvas ? `${G} ${canvas} { height: calc(100% + var(--ext)); }` : ''}
${fills.map(s => `${G} ${s}`).join(', ') || 'html.gv #gv-none'} { bottom: calc(-1 * var(--ext)); height: auto; border-bottom: var(--ext) solid transparent; }
${Object.entries(panels).map(([s, c]) => `${G} ${s}:not(.side)::after { content: ""; position: absolute; left: 0; right: 0; top: 100%; height: var(--ext); background: ${c}; }
${G} ${s}.away:not(.side) { transform: translateY(calc(105% + var(--ext))); }
${G} ${s}.side.away { transform: translateX(calc(110% + var(--sar))); }`).join('\n')}
${css}`;
  document.head.append(st);
  const strip = document.createElement('div'); strip.id = 'gv-top'; document.body.append(strip);
  const tints = Object.entries({ ...panels, ...tint }).filter(([, c]) => c[0] === '#').map(([q, c]) => [document.querySelector(q), c]).filter(([e]) => e);
  const covers = fills.filter(q => /result$/.test(q)).map(q => document.querySelector(q)).filter(Boolean);
  const paint = () => {   // 下に出ているパネルの色を、地の色にする
    const open = !covers.some(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
    const t = open && innerHeight > innerWidth && tints.find(([e]) => !/(^| )(away|side|hidden)( |$)/.test(e.className) && e.getClientRects().length), c = t ? t[1] : bg;
    if (root.style.getPropertyValue('--gvbg') !== c) root.style.setProperty('--gvbg', c);
  };
  if (bg) { const po = new MutationObserver(() => on() && paint()); [...tints.map(([e]) => e), ...covers].forEach(e => po.observe(e, { attributes: true, attributeFilter: ['class'] })); }
  window.addEventListener('scroll', () => { if (document.body.classList.contains('game-active') && on() && scrollY) scrollTo(0, 0); }, { passive: true });
  let was = false;
  const turn = () => {
    const now = on(); if (now === was) return; was = now;
    root.classList.toggle('gv', now); meta.content = now ? `${base}, viewport-fit=cover` : base;
    if (now && bg) paint();
    if (now) [0, 60, 180, 350].forEach(t => setTimeout(() => { check(); if (bg && on()) paint(); }, t));   // cover に変えたあとの余白は、少しおくれて届く
  };
  barTip(height);
  const mo = new MutationObserver(turn); [document.body, root].forEach(e => mo.observe(e, { attributes: true, attributeFilter: ['class'] })); turn();
  return { sync, ext };
}

function barTip(height) {
  const btn = document.querySelector('#rp-new') || document.querySelector('#start-section .action-btn, #sgr-start-btn'); if (!btn || navigator.standalone) return;
  const probe = h => { const e = document.createElement('div'); e.style.cssText = `position:fixed;top:0;left:0;width:0;height:${h};visibility:hidden;pointer-events:none`; document.body.append(e); return e; };
  const big = probe('100lvh'), small = probe('100svh');   // バーが縮んだとき・出ているときの高さ
  const tip = document.createElement('p'); tip.className = 'gv-tip';
  tip.style.cssText = 'max-width:23em;margin:10px auto 14px;padding:8px 12px;border-radius:8px;background:#fff3cd;color:#4a3a10;font-size:14px;line-height:1.7;text-align:center;text-align-last:center;text-wrap:balance';
  tip.textContent = document.documentElement.lang === 'en' ? 'For a bigger game screen, scroll down until the browser bar shrinks, then start.' : 'ページを下へ動かして、ブラウザのバーが小さくなってから始めると、広い画面で遊べます。';
  btn.after(tip);
  const show = () => {
    const L = big.offsetHeight, bar = L - small.offsetHeight < 24 || L - height() > 24;   // 高さの差が分からないブラウザでは、いつも出す
    tip.style.display = innerHeight > innerWidth ? '' : 'none'; tip.style.visibility = bar ? '' : 'hidden';
  };
  show(); ['scroll', 'resize'].forEach(t => window.addEventListener(t, show, { passive: true })); if (window.visualViewport) window.visualViewport.addEventListener('resize', show); setInterval(() => btn.offsetParent && show(), 500);
}
