/* 百人一首 人物相関図バトル：画面いっぱいの演出（#um-fx に描く）。かるた麻雀（js/uta-mahjong.js）の演出の部分を写したもの（あちらのファイルは変えていない） */
import { soundOn } from './soukanzu-sound.js?20261224-20';
import { L10 } from './soukanzu-en.js?20270101-15';
const $ = id => document.getElementById(id);
// ===== 画面いっぱいの演出（桜吹雪・花火・稲妻） =====
// 同じ canvas を使い、新しい演出が始まったら前のものは止まる。「動きを減らす」設定の端末では出さない
let fxNo = 0;
function fxStart() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const c = $('um-fx'), g = c.getContext('2d'), w = c.parentNode.clientWidth, h = c.parentNode.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = w * dpr; c.height = h * dpr; g.scale(dpr, dpr); c.classList.add('on');
  return { c, g, w, h, dpr, my: ++fxNo, t0: performance.now() };
}
export function stopFx() { fxNo++; $('um-fx').classList.remove('on'); }

// 桜の花びら（先に切れこみのある形）を、色ちがいで用意しておく
let petalArt = null;
const makePetals = () => [['#fff6f9', '#ffc4d6'], ['#ffe6ee', '#ff9dbd'], ['#ffd3e0', '#f77fa8'], ['#ffffff', '#ffdbe6'], ['#fff6c8', '#f0b92e']].map(([a, b]) => {
  const c = document.createElement('canvas'); c.width = c.height = 72;
  const g = c.getContext('2d'), r = g.createLinearGradient(36, 4, 36, 68); r.addColorStop(0, a); r.addColorStop(1, b);
  g.fillStyle = r; g.beginPath(); g.moveTo(36, 68); g.bezierCurveTo(8, 50, 8, 18, 26, 4); g.lineTo(36, 15); g.lineTo(46, 4); g.bezierCurveTo(64, 18, 64, 50, 36, 68); g.fill();
  return c;
});
// 桜吹雪：そろった牌からどっと舞い上がり、左から風に乗って吹きぬける。big … 1＝自力で見つけたとき（枚数も時間もふやす）、2＝定家の歌（もっと多く、長く。金色の花びらもまじる）
export function sakura(x, y, big = 0) {
  const fx = fxStart(); if (!fx) return;
  petalArt = petalArt || makePetals();
  const { c, g, w, h, dpr, my, t0 } = fx, R1 = Math.random, size = Math.min(w, h), end = [2400, 3600, 5200][big];
  const n = Math.round(Math.min(480, Math.max(210, w * h / 1900)) * [.6, 1, 2.6][big]), list = [];
  for (let i = 0; i < n; i++) {
    const near = R1() < (big ? .12 : .05), p = { art: petalArt[big > 1 && i % 3 === 0 ? 4 : i % 4], s: (near ? 34 + R1() * 22 : 11 + R1() * 15) * (size < 500 ? .8 : 1), a: R1() * 7, va: (R1() - .5) * 7, f: R1() * 7, vf: 3 + R1() * 6, k: R1() * 7 };
    if (i < n * .45) { const a = R1() * Math.PI * 2, v = size * (.5 + R1() * 2.2); Object.assign(p, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - size * .5, at: R1() * 120 }); }
    else Object.assign(p, { x: -60 - R1() * w * .35, y: h * (R1() * 1.15 - .35), vx: w * (.7 + R1() * .6), vy: h * .1, at: R1() * end * .5 });
    list.push(p);
  }
  let last = t0;
  const step = now => {
    if (my !== fxNo) return;
    const t = now - t0, dt = Math.min(.05, Math.max(0, now - last) / 1000); last = now;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    if (t > end) { c.classList.remove('on'); return; }
    if (t < 900) {                                     // そろった牌のまわりが、ふわっと桜色に光る
      const r = g.createRadialGradient(x, y, 5, x, y, size * .6); r.addColorStop(0, 'rgba(255,240,245,.85)'); r.addColorStop(.45, 'rgba(255,170,200,.4)'); r.addColorStop(1, 'rgba(255,170,200,0)');
      g.globalAlpha = Math.min(1, t / 120) * (1 - t / 900) * (big ? 1 : .6); g.fillStyle = r; g.fillRect(0, 0, w, h);
    }
    g.globalAlpha = Math.min(1, (end - t) / 700);
    const wind = w * (.42 + .25 * Math.sin(t / 420)), drag = Math.exp(-2.6 * dt);
    list.forEach(p => {
      if (t < p.at) return;
      p.vx = wind + (p.vx - wind) * drag; const fall = h * .2 + Math.sin(t / 260 + p.k) * h * .16; p.vy = fall + (p.vy - fall) * drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt; p.f += p.vf * dt;
      const q = Math.cos(p.f), cs = Math.cos(p.a) * dpr, sn = Math.sin(p.a) * dpr, m = Math.abs(q) < .15 ? .15 : q;   // ひらひらと裏返る
      g.setTransform(cs, sn, -sn * m, cs * m, p.x * dpr, p.y * dpr); g.drawImage(p.art, -p.s / 2, -p.s / 2, p.s, p.s);
    });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// 花火：自分があがったとき。決まり字花火（js/kimariji-hanabi.js の triggerClear・spawnFirework）のクリアと同じ花火
// 位置・順番・色・粒の数と動き・音を合わせてある。あちらは PixiJS で描いているが、ここは canvas に描く
const BURSTS = [[.5, .5, 0], [.25, .35, 350], [.75, .35, 650], [.15, .6, 950], [.85, .6, 1200], [.5, .22, 1500], [.35, .65, 1750], [.65, .65, 2000]];
const FIRE = [['#f0c040', '#ffe080', '#ffffff'], ['#ff6080', '#ff2840', '#ffc0c0'], ['#60aaff', '#3060ff', '#b0d0ff'], ['#50ff80', '#28b050', '#b0ffcc'], ['#ff80f0', '#ff28c0', '#ffc0f0'], ['#ff8830', '#ff4010', '#ffbb80']];
function burst(x, y) {
  const R1 = Math.random, scale = 1.8 + R1() * 1.4, max = 2.8 + scale * 5, col = FIRE[Math.floor(R1() * FIRE.length)], dots = [];
  const add = (px, py, a, v, r, c, al, decay) => dots.push({ x: px, y: py, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r, c, al, life: 1, decay });
  for (let i = Math.floor(38 + scale * 52); i > 0; i--) add(x + (R1() - .5) * 6, y + (R1() - .5) * 6, R1() * Math.PI * 2, (.35 + R1() * .9) * max, Math.max(1, (1.2 + R1() * 1.8) * Math.min(scale * .7, 1.8)), col[Math.floor(R1() * 3)], .95, .0045 + R1() * .007);
  const ring = Math.floor(7 + scale * 5);              // 白いきらめきの輪
  for (let i = 0; i < ring; i++) add(x, y, i / ring * Math.PI * 2, max * (1.15 + R1() * .35), 1 + R1() * .8, '#ffffff', .88, .009 + R1() * .006);
  if (soundOn()) { const a = new Audio('sound/hanabi.mp3'); a.volume = .55; a.play().catch(() => {}); }
  return { x, y, r: Math.max(8, 18 * scale), age: 0, dots };
}
export function fireworks() {
  const fx = fxStart(); if (!fx) return false;
  const { c, g, w, h, my, t0 } = fx, END = 4800, wait = [...BURSTS], live = [];
  let done = 0;
  const step = now => {
    if (my !== fxNo) return;
    const t = now - t0; g.globalAlpha = 1; g.clearRect(0, 0, w, h);
    if (t > END) { c.classList.remove('on'); return; }
    g.globalAlpha = .94 * Math.min(1, t / 250) * Math.min(1, (END - t) / 700); g.fillStyle = '#0d1b3e'; g.fillRect(0, 0, w, h);   // 卓の上を夜空にする
    while (wait.length && t >= wait[0][2]) { const [x, y] = wait.shift(); live.push(burst(w * x, h * y)); }
    const n = Math.min(12, Math.floor(t * .06) - done); done = Math.floor(t * .06);   // 粒の動きは、1秒に60コマ分ずつ進める
    live.forEach(b => {
      b.age += n / 60;
      if (b.age < .22) { g.globalAlpha = .9 * (1 - b.age / .22); g.fillStyle = '#fff'; g.beginPath(); g.arc(b.x, b.y, b.r, 0, 7); g.fill(); }   // 開いた瞬間の光
      b.dots.forEach(p => {
        for (let i = 0; i < n; i++) { p.life -= p.decay; p.vy += .05; p.vx *= .994; p.x += p.vx; p.y += p.vy; }
        if (p.life <= 0) return;
        g.globalAlpha = p.al * p.life * p.life; g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill();
      });
    });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return true;
}

// 稲妻：ほかの人に先にあがられたとき。まぶしい点滅にならないように、光るのは1回だけ・うすく
export function bolt(x, y) {
  const fx = fxStart(); if (!fx) return;
  const { c, g, w, h, my, t0 } = fx, size = Math.min(w, h);
  // ぎざぎざの線：中点を少しずつずらして折っていく
  const zig = (ax, ay, bx, by, sway, n) => {
    let p = [[ax, ay], [bx, by]];
    for (let k = 0; k < n; k++) { const q = [p[0]]; for (let i = 1; i < p.length; i++) { const [x0, y0] = p[i - 1], [x1, y1] = p[i], d = (Math.random() - .5) * sway, l = Math.hypot(x1 - x0, y1 - y0) || 1; q.push([(x0 + x1) / 2 - (y1 - y0) / l * d, (y0 + y1) / 2 + (x1 - x0) / l * d], p[i]); } p = q; sway /= 1.9; }
    return p;
  };
  const strikes = [[-.28, 0, 1], [.3, 110, .8], [.04, 240, 1.25]].map(([dx, at, wide]) => {
    const main = zig(x + dx * w + (Math.random() - .5) * 60, -10, x + dx * 40, y, size * .3, 6), lines = [[main, wide]];
    for (let k = 0; k < 5; k++) { const i = 8 + Math.floor(Math.random() * (main.length - 20)), [bx, by] = main[i], a = Math.PI / 2 + (Math.random() - .5) * 2.2, l = size * (.12 + Math.random() * .22); lines.push([zig(bx, by, bx + Math.cos(a) * l, by + Math.sin(a) * l, l * .4, 4), wide * .45]); }
    return { at, lines };
  });
  const sparks = Array.from({ length: 12 }, (_, i) => { const a = i / 12 * Math.PI * 2 + Math.random() * .4, r = size * (.2 + Math.random() * .16); return zig(x + Math.cos(a) * size * .1, y + Math.sin(a) * size * .1, x + Math.cos(a) * r, y + Math.sin(a) * r, r * .35, 4); });
  const draw = (p, wide, alpha) => [[14, '#5b7cff', .35], [6, '#9fd0ff', .7], [2.4, '#ffffff', 1]].forEach(([lw, col, al]) => {
    g.globalAlpha = alpha * al; g.strokeStyle = col; g.lineWidth = lw * wide; g.beginPath(); p.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke();
  });
  const step = now => {
    if (my !== fxNo) return;
    const t = now - t0; g.clearRect(0, 0, w, h);
    if (t > 1000) { c.classList.remove('on'); return; }
    g.lineJoin = g.lineCap = 'round';
    g.globalAlpha = .5 * Math.min(1, t / 60) * Math.max(0, 1 - Math.max(0, t - 350) / 600); g.fillStyle = '#141038'; g.fillRect(0, 0, w, h);   // 少し暗くして、稲妻を目立たせる
    const f = Math.max(0, 1 - t / 600), r = g.createRadialGradient(x, y, 5, x, y, size * .55); r.addColorStop(0, 'rgba(255,246,200,.9)'); r.addColorStop(.4, 'rgba(160,190,255,.35)'); r.addColorStop(1, 'rgba(120,150,255,0)');
    g.globalAlpha = f * .8; g.fillStyle = r; g.fillRect(0, 0, w, h);
    strikes.forEach(s => { const u = t - s.at; if (u > 0 && u < 520) s.lines.forEach(([p, wide]) => draw(p, wide, (1 - u / 520) ** 1.3)); });
    if (t > 60 && t < 700) sparks.forEach(p => draw(p, .4, 1 - (t - 60) / 640));
    g.globalAlpha = 1;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  const cv = $('um-canvas'); if (cv.animate) cv.animate([0, -7, 6, -4, 3, 0].map((d, i) => ({ transform: `translate(${d}px, ${i % 2 ? 3 : -2}px)` })), { duration: 380 });
}

// 早取り（自分が、ロボットの捨て牌を早取りできたとき）：白い光・集中線・金の火花・「早取り！」の大きな金文字。終わったら resolve
export function quickFx(x, y) {
  const fx = fxStart(); if (!fx) return Promise.resolve();
  const { c, g, w, h, my, t0 } = fx, size = Math.min(w, h), R1 = Math.random, END = 1150;
  const lines = Array.from({ length: 70 }, () => ({ a: R1() * Math.PI * 2, wd: .006 + R1() * .018, in: .3 + R1() * .25 }));
  const sparks = Array.from({ length: 46 }, () => { const a = R1() * Math.PI * 2, v = size * (1.1 + R1() * 1.6); return { a, v, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 2 + R1() * 4, c: ['#ffe066', '#fff6c8', '#ffb000', '#ffffff'][Math.floor(R1() * 4)] }; });
  const far = Math.hypot(w, h);
  const cv = $('um-canvas'); if (cv.animate) cv.animate([0, -9, 8, -5, 3, 0].map((d, i) => ({ transform: `translate(${d}px, ${i % 2 ? 4 : -3}px)` })), { duration: 360 });
  return new Promise(done => {
    let last = t0;
    const step = now => {
      if (my !== fxNo) { done(); return; }
      const t = now - t0, dt = Math.min(.05, (now - last) / 1000); last = now;
      g.globalAlpha = 1; g.clearRect(0, 0, w, h);
      if (t > END) { c.classList.remove('on'); done(); return; }
      const out = Math.min(1, (END - t) / 300);
      // 白い光（はじめの一瞬）
      if (t < 260) { g.globalAlpha = .85 * (1 - t / 260); g.fillStyle = '#fffbe6'; g.fillRect(0, 0, w, h); }
      // 集中線：画面のふちから、取った牌へ向かう黒と金の線
      g.globalAlpha = .75 * out * Math.min(1, t / 80);
      lines.forEach((l, i) => {
        const jit = Math.sin(t / 40 + i) * .01, a0 = l.a + jit, a1 = a0 + l.wd, r1 = size * l.in * (1 - Math.min(.35, t / 2600));
        g.fillStyle = i % 4 ? 'rgba(20,16,40,.85)' : 'rgba(255,200,60,.95)';
        g.beginPath(); g.moveTo(x + Math.cos(a0) * far, y + Math.sin(a0) * far); g.lineTo(x + Math.cos((a0 + a1) / 2) * r1, y + Math.sin((a0 + a1) / 2) * r1); g.lineTo(x + Math.cos(a1) * far, y + Math.sin(a1) * far); g.fill();
      });
      // 光の輪
      const u = Math.min(1, t / 450); g.globalAlpha = (1 - u) * .9; g.strokeStyle = '#ffd84a'; g.lineWidth = 10 * (1 - u) + 2;
      g.beginPath(); g.arc(x, y, size * (.05 + u * .5), 0, 7); g.stroke();
      // 金の火花
      g.globalAlpha = out;
      sparks.forEach(p => {
        p.vx *= Math.exp(-3 * dt); p.vy *= Math.exp(-3 * dt); p.vy += size * .4 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        g.strokeStyle = p.c; g.lineWidth = p.r; g.lineCap = 'round'; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * .03, p.y - p.vy * .03); g.stroke();
      });
      // 「早取り！」の大きな金文字（大きく出て、ドンと止まる）
      const k = Math.min(1, t / 220), sc = k < 1 ? 2.6 - 1.7 * k : 1 + .05 * Math.sin(t / 70) * Math.max(0, 1 - (t - 220) / 400);
      const fs = Math.min(w * .17, h * .14, 120);
      const label = L10('早取り！', 'Quick grab!');
      g.font = `900 italic ${fs}px "Noto Sans JP", sans-serif`;
      const fit = Math.min(1, w * .86 / (g.measureText(label).width + fs * .2));   // 英語（Quick grab!）も画面に収める
      g.save(); g.globalAlpha = out * Math.min(1, t / 90); g.translate(w / 2, Math.min(y, h * .42)); g.rotate(-.07); g.scale(sc * fit, sc * fit);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineJoin = 'round'; g.lineWidth = fs * .16; g.strokeStyle = '#7a1e00'; g.strokeText(label, 0, 0);
      const gr = g.createLinearGradient(0, -fs / 2, 0, fs / 2); gr.addColorStop(0, '#fff9d6'); gr.addColorStop(.45, '#ffd84a'); gr.addColorStop(.65, '#f39c12'); gr.addColorStop(1, '#ffe27a');
      g.fillStyle = gr; g.fillText(label, 0, 0); g.restore();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
