/* 百人一首パズルの音と紙ふぶき。効果音は、その場で作る（琴の音は、弦の震えを計算したもの）。歌の読み上げは sound/d_001.mp3〜（読手：槇藤寛子） */
let ac = null, master = null, sfx = true, voiceOn = true, voice = null; const strings = new Map();
export function initAudio() { try { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = .5; master.connect(ac.destination); } if (ac.state !== 'running') ac.resume().catch(() => { }); } catch (e) { ac = null; } }
export function setSound(s, v) { sfx = s; voiceOn = v; if (!v) stopVoice(); }
const ready = () => sfx && ac && ac.state === 'running';
function koto(freq, at = 0, vol = .5) {   // 琴：はじいた弦（Karplus-Strong）
  if (!ready()) return; let b = strings.get(freq);
  if (!b) { const sr = ac.sampleRate, n = Math.round(sr / freq), len = Math.round(sr * 1.3), line = Float32Array.from({ length: n }, () => Math.random() * 2 - 1); b = ac.createBuffer(1, len, sr); const d = b.getChannelData(0); let last = 0; for (let i = 0; i < len; i++) { const k = i % n, v = line[k]; d[i] = v; line[k] = (v + last) * .498; last = v; } strings.set(freq, b); }
  const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime + at; s.buffer = b; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + 1.25); s.connect(g).connect(master); s.start(t);
}
function knock(freq, vol = .3, len = .06) { if (!ready()) return; const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * .55, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len); o.connect(g).connect(master); o.start(t); o.stop(t + len + .02); }
const SCALE = [293.66, 329.63, 349.23, 440, 466.16, 587.33, 659.26, 698.46, 880, 932.33];   // 都節の音階
export const SND = {
  move: () => knock(620, .35), pick: () => knock(900, .2, .04), ng: () => { knock(190, .5, .16); }, tick: () => knock(1250, .15, .04),
  good: k => koto(SCALE[Math.min(SCALE.length - 1, Math.max(0, k))], 0, .55), line: k => [0, 2, 4].forEach((d, i) => koto(SCALE[Math.min(9, k + d)], i * .07, .45)),
  clear: () => [0, 2, 3, 5, 7, 8].forEach((d, i) => koto(SCALE[d], i * .1, .5)), end: () => [5, 3, 0].forEach((d, i) => koto(SCALE[d], i * .22, .55)),
};
/* 歌の読み上げ。完成から少したって鳴らすので、<audio> だと、操作していないとみなして止めるブラウザがある。始めたときに許された AudioContext で鳴らす（使えないときだけ <audio>） */
const voices = new Map(); let turn = 0; const src = n => `sound/d_${String(n).padStart(3, '0')}.mp3?v=20260527`;
export function loadPoem(n, force = false) {   // 歌が出たときに、先に読み込んでおく
  if (!ac || (!voiceOn && !force)) return null; if (voices.has(n)) return voices.get(n); if (voices.size > 3) voices.delete(voices.keys().next().value);
  const p = fetch(src(n)).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => ac.decodeAudioData(b)).catch(() => { voices.delete(n); return null; }); voices.set(n, p); return p;
}
export async function readPoem(n, force = false) {
  stopVoice(); if (!voiceOn && !force) return; const my = ++turn; if (ac && ac.state !== 'running') ac.resume().catch(() => { }); const buf = await loadPoem(n, force); if (my !== turn) return;
  if (buf) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = buf; g.gain.value = 1.1; s.connect(g).connect(ac.destination); s.start(); s.onended = () => { if (voice && voice.s === s) voice = null; }; voice = { s, g, n }; }
  else { const a = new Audio(src(n)); voice = { a, n }; a.play().catch(() => { }); }
}
export function stopVoice() { turn++; if (!voice) return; const v = voice; voice = null; if (v.a) v.a.pause(); else { try { v.g.gain.setTargetAtTime(0, ac.currentTime, .05); v.s.stop(ac.currentTime + .25); } catch (e) { /* もう止まっている */ } } }
export const reading = () => (voice ? voice.n : 0);
export function sleep() { if (ac && ac.state === 'running') ac.suspend().catch(() => { }); if (voice && voice.a) voice.a.pause(); }
export function wake() { if (ac && ac.state !== 'running') ac.resume().catch(() => { }); if (voice && voice.a && !voice.a.ended) voice.a.play().catch(() => { }); }

/* 紙ふぶきと、さくらの花びら。canvas の大きさいっぱいに、少しの間だけ降らせる */
const REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; let raf = 0;
export function confetti(cv, big = true) {
  cancelAnimationFrame(raf); if (REDUCED) return; const k = Math.min(2, devicePixelRatio || 1), w = cv.width = cv.clientWidth * k, h = cv.height = cv.clientHeight * k, g = cv.getContext('2d'), C = ['#f6b6c8', '#fbd3de', '#d6a72c', '#b82343', '#f4e2a8', '#5d8f6a']; if (!w || !h) return;
  const P = Array.from({ length: big ? 90 : 36 }, (_, i) => ({ x: Math.random() * w, y: -Math.random() * h * .7 - 10, r: (5 + Math.random() * 6) * k, a: Math.random() * 6.3, v: (70 + Math.random() * 90) * k, s: Math.random() * 6.3, c: C[i % 6], petal: i % 6 < 2 })); let t0 = performance.now(), last = t0;
  const step = now => { const dt = Math.min(.05, (now - last) / 1000), t = (now - t0) / 1000; last = now; g.clearRect(0, 0, w, h); let n = 0; for (const p of P) { p.y += p.v * dt; p.a += dt * 2.4; const x = p.x + Math.sin(t * 1.6 + p.s) * 26 * k; if (p.y > h + 20) continue; n++; g.save(); g.translate(x, p.y); g.rotate(p.a); g.scale(1, .35 + Math.abs(Math.cos(t * 2.6 + p.s)) * .65); g.fillStyle = p.c; g.beginPath(); if (p.petal) { g.moveTo(0, -p.r); g.bezierCurveTo(p.r, -p.r * .6, p.r * .7, p.r * .8, 0, p.r); g.bezierCurveTo(-p.r * .7, p.r * .8, -p.r, -p.r * .6, 0, -p.r); } else g.rect(-p.r * .5, -p.r * .8, p.r, p.r * 1.6); g.fill(); g.restore(); } if (n && t < 7) raf = requestAnimationFrame(step); else g.clearRect(0, 0, w, h); };
  raf = requestAnimationFrame(step);
}
export function stopConfetti(cv) { cancelAnimationFrame(raf); cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); }
