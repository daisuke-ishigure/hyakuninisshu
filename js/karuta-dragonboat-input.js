/* かるたドラゴンボートレースの操作：スマホの傾き・画面の左右ボタン・キーボード（←→・A D）を、舵（−1 左 〜 1 右）にまとめる。
   傾きの計算（角度 → 舵）は js/karuta-dragonboat-core.js の rollOf・tiltToSteer。
   どの操作方法を選んでいてもキーボードは使える。傾きが使えないときは buttons が true になり、画面が左右ボタンを出す。 */
import { rollOf, tiltToSteer, SENS } from './karuta-dragonboat-core.js?20261223-11';

const RAMP = 5.5;       // ボタン・キーを押したときに舵が切れていく速さ（1秒あたり）
const SMOOTH = .085;    // 傾きのふるえをならす時間（秒）

export function createInput({ onKey = () => true } = {}) {
  const keys = { left: false, right: false }, touch = { left: 0, right: 0 };
  let method = 'touch', sens = 'mid', raw = null, base = 0, smooth = 0, dig = 0, on = false, calib = null;

  const angle = () => (screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : (Number(window.orientation) || 0));
  function onTilt(e) {
    if (e.beta == null || e.gamma == null) return;   // センサーのないパソコンは null で1回だけ来る
    raw = rollOf(e.beta, e.gamma, angle());
    if (calib) calib.push(raw);
  }
  // 画面の向きが変わると傾きの意味も変わるので、そのときの持ち方を新しい基準にする
  function onTurn() { if (method === 'tilt' && raw != null) setTimeout(() => { if (raw != null) { base = raw; smooth = 0; } }, 350); }
  function listen() { if (on) return; on = true; window.addEventListener('deviceorientation', onTilt); window.addEventListener('orientationchange', onTurn); }

  const KEY = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
  window.addEventListener('keydown', e => { const k = KEY[e.key]; if (!k || e.altKey || e.ctrlKey || e.metaKey || !onKey()) return; e.preventDefault(); keys[k] = true; });
  window.addEventListener('keyup', e => { const k = KEY[e.key]; if (k) keys[k] = false; });
  window.addEventListener('blur', () => release());
  const release = () => { keys.left = keys.right = false; touch.left = touch.right = 0; };

  const api = {
    hasSensor: () => typeof window.DeviceOrientationEvent !== 'undefined',
    /* 傾きを使う準備。iPhone は、ボタンを押したその場でだけ許可の画面を出せる（だから click の中から呼ぶ）。
       'ok'＝センサーの値が来た・'denied'＝許可されなかった・'none'＝センサーがない */
    async enable() {
      if (!api.hasSensor()) return 'none';
      const D = window.DeviceOrientationEvent;
      if (typeof D.requestPermission === 'function') {
        let r; try { r = await D.requestPermission(); } catch (e) { return raw != null ? 'ok' : 'denied'; }
        if (r !== 'granted') return 'denied';
      }
      listen();
      for (let i = 0; i < 14 && raw == null; i++) await new Promise(res => setTimeout(res, 80));   // 値が来るまで少し待つ
      return raw != null ? 'ok' : 'none';
    },
    // 今の持ち方をまっすぐの基準にする。ms の間の平均をとる
    calibrate(ms = 0) {
      if (!ms) { if (raw != null) { base = raw; smooth = 0; } return Promise.resolve(raw != null); }
      calib = [];
      return new Promise(res => setTimeout(() => {
        const c = calib || []; calib = null;
        if (c.length) { base = c.reduce((a, b) => a + b, 0) / c.length; smooth = 0; }
        else if (raw != null) { base = raw; smooth = 0; }   // 机の上などで動きがないと、知らせが来ないことがある
        res(raw != null);
      }, ms));
    },
    set(m, s) { method = m; sens = SENS[s] ? s : 'mid'; release(); smooth = dig = 0; },
    press(side, down) { touch[side] = down ? 1 : 0; },
    release,
    get method() { return method; },
    get live() { return raw != null; },
    get degrees() { return raw == null ? null : raw - base; },
    // 舵。dt は前に呼んでからの秒
    steer(dt) {
      const want = (keys.right || touch.right ? 1 : 0) - (keys.left || touch.left ? 1 : 0);
      // 押し続けると深く切れ、はなすとすぐもどる
      const k = { low: .7, mid: 1, high: 1.4 }[sens];
      dig = want ? Math.max(-1, Math.min(1, dig + want * RAMP * k * (Math.sign(dig) === -want ? 2 : 1) * dt)) : dig * Math.exp(-dt * 11);
      if (Math.abs(dig) < .01 && !want) dig = 0;
      if (method !== 'tilt' || want || !api.live) { smooth *= Math.exp(-dt * 6); return dig; }
      smooth += (tiltToSteer(raw - base, SENS[sens]) - smooth) * (1 - Math.exp(-dt / SMOOTH));
      return Math.max(-1, Math.min(1, smooth + dig));
    },
  };
  return api;
}
