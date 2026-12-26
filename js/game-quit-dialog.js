/* 3Dゲーム共通：「やめますか？」の確認画面。ブラウザの confirm は、小窓を止めている環境だと何も起きないので、画面の中に出す。
   wireQuit(ボタン, { text, now, onQuit, pause, resume })
     text … 確認の文（関数でもよい）、now … true を返すときは確認せずにやめる（結果の画面など）、
     pause・resume … 確認を出している間、ゲームを止める・もどす（何度呼んでもよいように作る）
   かるたドラゴンボートレースは、同じ見た目のものを自分で持っている（#db-ask）。 */
const EN = document.documentElement.lang === 'en';
let el = null, cfg = null;

const style = document.createElement('style');
style.textContent = `
.gq-btn { position: relative; touch-action: manipulation; }
.gq-btn::after { content: ""; position: absolute; inset: -2px -8px -12px -2px; }
#gq-ask { position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(5, 7, 18, .6); font-family: "Noto Sans JP", sans-serif; }
#gq-ask .in { box-sizing: border-box; width: min(340px, 100%); padding: 20px 16px 16px; border-radius: 14px; background: #fffaf0; color: #333; box-shadow: 0 10px 40px rgba(0, 0, 0, .6); text-align: center; }
#gq-ask p { margin: 0 0 16px; font-size: 17px; font-weight: 700; line-height: 1.6; text-wrap: balance; word-break: auto-phrase; }
#gq-ask .bt { display: flex; justify-content: center; gap: 10px; }
#gq-ask button { min-width: 110px; min-height: 46px; padding: 8px 16px; border: 2px solid #b82343; border-radius: 10px; background: #fff; color: #b82343; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; touch-action: manipulation; }
#gq-ask button:focus-visible { outline: 3px solid rgba(184, 35, 67, .35); outline-offset: 2px; }
#gq-ask button.main { background: #b82343; color: #fff; }`;
document.head.appendChild(style);

// 押した瞬間に反応させる（ほかの指で別のボタンを押したままだと、click が届かないことがあるため）
function press(b, fn) {
  b.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); fn(); });
  b.addEventListener('click', e => { if (!e.detail) fn(); });
}
export const quitOpen = () => !!el;
export function closeQuit() {
  if (!el) return; const c = cfg; el.remove(); el = cfg = null;
  if (c.resume && !document.hidden) c.resume();
}
function openQuit(c) {
  if (el) return; if (c.now && c.now()) { c.onQuit(); return; }
  cfg = c; if (c.pause) c.pause();
  el = document.createElement('div'); el.id = 'gq-ask'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'gq-ask-t');
  el.innerHTML = `<div class="in"><p id="gq-ask-t"></p><div class="bt"><button type="button" class="main">${EN ? 'Quit' : 'やめる'}</button><button type="button">${EN ? 'Keep playing' : 'つづける'}</button></div></div>`;
  el.querySelector('p').textContent = typeof c.text === 'function' ? c.text() : c.text;
  document.body.appendChild(el);
  const [yes, no] = el.querySelectorAll('button'); press(yes, () => { closeQuit(); c.onQuit(); }); press(no, closeQuit); no.focus({ preventScroll: true });
}
export function wireQuit(button, c) { button.classList.add('gq-btn'); press(button, () => openQuit(c)); }

// 出している間は、ゲームのキー操作を止める（Tab・Enter・スペースは、確認画面のボタンのため）
window.addEventListener('keydown', e => {
  if (!el) return; e.stopImmediatePropagation();
  if (e.key === 'Escape') { e.preventDefault(); closeQuit(); return; }
  if (e.key === 'Tab') { e.preventDefault(); const bs = [...el.querySelectorAll('button')]; bs[(bs.indexOf(document.activeElement) + 1) % bs.length].focus(); return; }
  if (!el.contains(document.activeElement)) e.preventDefault();
}, true);
// タブを離れて戻ったとき、各ゲームは時計を動かしはじめるので、もう一度止める
document.addEventListener('visibilitychange', () => { if (el && !document.hidden && cfg.pause) setTimeout(() => { if (el && cfg.pause) cfg.pause(); }, 0); });
