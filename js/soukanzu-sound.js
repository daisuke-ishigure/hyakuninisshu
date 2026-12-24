/* 百人一首 人物相関図バトル：効果音。かるた麻雀（js/uta-mahjong.js）の音の部分を写したもの（あちらのファイルは変えていない）。
   play … sound/ のファイル、snd〜 … 牌の手ざわりの音（その場で作る） */
const SND = { tap: ['tap', .5], meld: ['kozutsumi', .5], claim: ['wadaiko_kaka', .45], start: ['hyoushigi', .5], win: ['hanabi_renzoku', .8], lose: ['defeat', .4], reach: ['wadaiko', .4], bolt: ['kaminari', .45], self: ['hanabi', .3], miss: ['miss', .4], quick: ['shakeen', .7] };
const audio = {};
// 「なし」のときは、効果音・牌の音をすべて鳴らさず、音のファイルも読み込まない
let on = true, speed = 1;
export const soundOn = () => on;
export function setSound(v) { on = v; if (!v) hushSound(); }
export const setSoundSpeed = (v) => { speed = v; };
export const hushSound = () => Object.values(audio).forEach((a) => a && a.pause());
export function play(name) {
  if (!soundOn()) return;
  const [file, vol] = SND[name];
  const a = audio[name] || (audio[name] = new Audio(`sound/${file}.mp3`));
  a.volume = vol; a.currentTime = 0;
  a.play().catch(() => {});
}
// 牌の手ざわりの音（Web Audio で作る。1枚ごとに高さ・大きさ・長さを少しずつ変える）。side：だれの牌か（左右に振り、向かいは小さく）
let tac = null, tnoise = null;
export function tileAudio() {
  if (!soundOn()) return null;
  if (!tac) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    tac = new AC(); tnoise = tac.createBuffer(1, tac.sampleRate, tac.sampleRate);
    const d = tnoise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (tac.state === 'suspended') tac.resume();
  return tac;
}
const SIDE_PAN = [0, .55, 0, -.55], SIDE_VOL = [1, .8, .6, .8];
function tileOut(side) {
  const ac = tileAudio(); if (!ac) return null;
  const o = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(); if (o.pan) o.pan.value = SIDE_PAN[side] || 0;
  const g = ac.createGain(); g.gain.value = SIDE_VOL[side] ?? 1; o.connect(g).connect(ac.destination);
  return o;
}
function tNoise(out, t, dur, vol, type, f0, f1 = f0, q = 1, rise = .003) {
  const s = tac.createBufferSource(), f = tac.createBiquadFilter(), g = tac.createGain();
  s.buffer = tnoise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.linearRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + rise); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(f).connect(g).connect(out); s.start(t, Math.random() * .8); s.stop(t + dur + .03);
}
function tTone(out, t, freq, dur, vol, type = 'triangle') {
  const o = tac.createOscillator(), g = tac.createGain(); o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + .03);
}
const rnd = (a, b) => a + Math.random() * (b - a);
// 牌を置く「カチッ」
export function sndClack(side = 0, delay = 0, vol = 1) {
  const out = tileOut(side); if (!out) return;
  const t = tac.currentTime + delay / speed;
  tNoise(out, t, rnd(.025, .045), .55 * vol * rnd(.8, 1.1), 'bandpass', rnd(2300, 3800), undefined, rnd(2, 4), .001);
  tTone(out, t, rnd(1500, 2500), rnd(.035, .06), .1 * vol);
  tTone(out, t, rnd(160, 240), rnd(.05, .08), .16 * vol, 'sine');   // 卓に当たる低い音
}
// 牌をすべらせる「スーッ」
export function sndSlide(side = 0, delay = 0, vol = 1) {
  const out = tileOut(side); if (!out) return;
  const t = tac.currentTime + delay / speed, dur = rnd(.12, .22) / Math.sqrt(speed), f = rnd(700, 1200);
  tNoise(out, t, dur, .22 * vol * rnd(.8, 1.1), 'bandpass', f, f * rnd(1.2, 1.6), .9, dur * .45);
}
// 山から引く：すべらせて、軽く「カチッ」
export function sndDraw(side = 0, delay = 0) { sndSlide(side, delay, .8); sndClack(side, delay + rnd(.1, .15), .55); }
// 別のタブ・アプリに移ったら、作った音を止める
document.addEventListener('visibilitychange', () => { if (!tac) return; if (document.hidden) tac.suspend(); else if (document.body.classList.contains('game-active')) tac.resume(); });
