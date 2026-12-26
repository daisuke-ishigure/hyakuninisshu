/* 3Dゲーム共通：ゲーム中の画面の高さ。iPhone の Safari で、画面の下に余白が残らないようにする。
   ・高さ：Safari はアドレスバーが縮んだあとも visualViewport の値が古いままのことがあるので、100dvh の実測と比べて大きいほうを --vh100 に書く。
     値が変わったときだけ書くので、アドレスバーの出し入れのほかでは高さは動かない。
   ・ホームバーの部分：iPhone・iPad のゲーム中だけ viewport-fit=cover にして、3D の絵とパネルの地の色を画面のいちばん下まで広げる。
     ボタンや札は #game-section（ホームバー・カメラの部分をのぞいた範囲）の中に置いたままなので、位置の計算は変わらない。
     パソコンと Android では cover にせず、--sab なども 0 のまま（見た目は前と同じ）。
   const gv = gameViewport({ relayout, bg, canvas, panels, fills, css, on })
     relayout … 高さや余白が変わったときに呼ぶ、bg … 横向きの左右などに見える地の色、canvas … 下まで広げる 3D のキャンバス
     panels … 下に付くパネル（{ セレクタ: 地の色 }）、fills … 画面をおおう暗い幕などのセレクタ、on … 遊んでいるか
   gv.sync() … --vh100 を書く、gv.ext() … キャンバスが #game-section より下へはみ出している高さ（px） */
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const root = document.documentElement;

export function gameViewport({ relayout, bg = '', canvas = '', panels = {}, fills = [], css = '', on = () => document.body.classList.contains('game-active') }) {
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
html.gv { --sat: env(safe-area-inset-top, 0px); --sar: env(safe-area-inset-right, 0px); --sab: env(safe-area-inset-bottom, 0px); --sal: env(safe-area-inset-left, 0px); overscroll-behavior: none;${bg ? ` background: ${bg} !important;` : ''} }
${G} { width: 100%; margin: 0; padding: 0; overscroll-behavior: none;${bg ? ` background: ${bg} !important;` : ''} }
${G} #game-section { width: calc(100% - var(--sal) - var(--sar)); min-width: 0; height: calc(var(--vh100) - var(--sat) - var(--sab)); min-height: 0; margin: var(--sat) var(--sar) 0 var(--sal); overflow: visible; }
${G} :has(#game-section) { background: none !important; }
${G} #game-section::after { bottom: calc(-1 * var(--sab)); }
${canvas ? `${G} ${canvas} { height: calc(100% + var(--sab)); }` : ''}
${fills.map(s => `${G} ${s}`).join(', ') || 'html.gv #gv-none'} { bottom: calc(-1 * var(--sab)); height: auto; border-bottom: var(--sab) solid transparent; }
${Object.entries(panels).map(([s, c]) => `${G} ${s}:not(.side)::after { content: ""; position: absolute; left: 0; right: 0; top: 100%; height: var(--sab); background: ${c}; }
${G} ${s}.away:not(.side) { transform: translateY(calc(105% + var(--sab))); }
${G} ${s}.side.away { transform: translateX(calc(110% + var(--sar))); }`).join('\n')}
${css}`;
  document.head.append(st);
  let was = false;
  const turn = () => {
    const now = on(); if (now === was) return; was = now;
    root.classList.toggle('gv', now); meta.content = now ? `${base}, viewport-fit=cover` : base;
    if (now) [0, 60, 180, 350].forEach(t => setTimeout(check, t));   // cover に変えたあとの余白は、少しおくれて届く
  };
  const mo = new MutationObserver(turn); [document.body, root].forEach(e => mo.observe(e, { attributes: true, attributeFilter: ['class'] })); turn();
  return { sync, ext };
}
