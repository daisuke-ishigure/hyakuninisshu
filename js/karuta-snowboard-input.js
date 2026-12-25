/* 百人一首 かるたスノーボードの操作：板の向きとジャンプ（空中の回転と着地は自動）。
   向き … スマホを左右に傾ける／← →（A・D）／画面のボタン。api.steer が −1（右）〜1（左）
   ジャンプ … スマホを上へ急に動かす（加速度の変化で見る。角度では見ない＝ makeFlick）／↑キー／画面のジャンプボタン。
   センサーを選んでいても、キーボードとボタンはいつでも使える。センサーが止まっても、ボタンで続けられる。 */
import { tiltOf, makeFlick, SENS } from './karuta-snowboard-core.js?20261225-11';

export function createInput({ active = () => true, onJump = () => {} } = {}) {
  const flick = makeFlick(); let method = 'touch', sens = 'mid', raw = null, on = false, seen = 0, moved = 0, pitchRate = 0, lastTilt = 0, lastMove = 0; const held = new Set();
  const angle = () => (screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : (Number(window.orientation) || 0));
  function onTilt(e) {
    if (e.beta == null || e.gamma == null) return;   // センサーのないパソコンは null で1回だけ来る
    const t = tiltOf(e.beta, e.gamma, angle()), now = performance.now(), dt = Math.min(.2, (now - lastTilt) / 1000); lastTilt = seen = now; if (raw && dt > 0) { let d = t.pitch - raw.pitch; if (Math.abs(d) > 180) d -= Math.sign(d) * 360; pitchRate += (d / dt - pitchRate) * .5; } raw = t;
  }
  function onMotion(e) {
    const a = e.accelerationIncludingGravity; if (!a || a.x == null) return; const now = performance.now(), dt = Math.min(.1, (now - lastMove) / 1000 || .016); lastMove = moved = now;
    const p = flick.feed(a.x, a.y, a.z, pitchRate, dt, sens); if (p && method === 'tilt' && active()) onJump('flick', p); else if (p && api.onTest) api.onTest(p);
  }
  function listen() { if (on) return; on = true; window.addEventListener('deviceorientation', onTilt); window.addEventListener('devicemotion', onMotion); window.addEventListener('orientationchange', () => flick.reset()); }
  const sideOf = e => ({ ArrowLeft: 1, a: 1, A: 1, ArrowRight: -1, d: -1, D: -1 }[e.key] || 0);
  window.addEventListener('keyup', e => { const s = sideOf(e); if (s) held.delete('k' + s); }); window.addEventListener('blur', () => held.clear());
  const isUp = e => e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W';
  window.addEventListener('keydown', e => { if (e.altKey || e.ctrlKey || e.metaKey || !active()) return; if (/^Arrow/.test(e.key)) e.preventDefault(); const s = sideOf(e); if (s) held.add('k' + s); if (isUp(e) && !e.repeat) onJump('key', 1); });
  const api = {
    release: () => { flick.reset(); held.clear(); },
    // 画面のボタン：押している間だけ曲がる
    button(el, s) { const off = () => { held.delete('b' + s); el.classList.remove('on'); }; el.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (x) { /* 古いブラウザ */ } held.add('b' + s); el.classList.add('on'); }); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(k => el.addEventListener(k, off)); el.addEventListener('contextmenu', e => e.preventDefault()); },
    get steer() {
      const l = held.has('k1') || held.has('b1'), r = held.has('k-1') || held.has('b-1'); if (l || r) return (l ? 1 : 0) - (r ? 1 : 0);
      if (method !== 'tilt' || !raw || performance.now() - seen > 1500) return 0; const v = raw.roll, m = Math.abs(v) - 2.5; return m <= 0 ? 0 : -Math.sign(v) * Math.min(1, m / (SENS[sens].full - 2.5));
    }, onTest: null, hasSensor: () => typeof window.DeviceOrientationEvent !== 'undefined' && typeof window.DeviceMotionEvent !== 'undefined',
    /* センサーを使う準備。iPhone は、ボタンを押したその場でだけ許可の画面を出せる（click の中から呼ぶ）。
       'ok' 使える・'denied' 許可されなかった・'none' センサーがない */
    async enable() {
      if (!api.hasSensor()) return 'none';
      const ask = [window.DeviceMotionEvent, window.DeviceOrientationEvent].filter(D => typeof D.requestPermission === 'function');
      if (ask.length) { try { const r = await Promise.all(ask.map(D => D.requestPermission())); if (r.some(x => x !== 'granted')) return 'denied'; } catch (e) { return api.live ? 'ok' : 'denied'; } }
      listen(); for (let i = 0; i < 14 && !(raw && moved); i++) await new Promise(res => setTimeout(res, 80)); return raw && moved ? 'ok' : 'none';
    },
    set(m, s) { method = m; sens = SENS[s] ? s : 'mid'; flick.reset(); },
    get live() { const n = performance.now(); return !!raw && n - seen < 1500 && n - moved < 1500; },   // 今も値が来ているか
  };
  return api;
}
