/* 羊たちのおやすみ大作戦の掛けぶとんの絵：動物のシルエットのパッチワーク。相手ごとに色が違う（QUILTS）。
   quiltTexture('panda' | 'lion') … 絵を1枚つくる（2回目からは同じものを返す） */
import { TAU, canvasTex } from './karuta-sheep-figure.js?20261229-10';
export const QUILTS = {   // cells … [地の色, シルエットの色]、st … 縫い目の色、edge … ふち
  panda: { cells: [['#ffffff', '#2b2b35'], ['#2b2b35', '#ffffff']], edge: '#2b2b35', st: ['#b9b9c6', '#8d8d9c'] },
  lion: { cells: [['#ffd95e', '#8a4f22'], ['#94582a', '#ffe48a'], ['#fff0bd', '#a8662f']], edge: '#7a441c', st: ['#fff6d6', '#e8b04a', '#d99a3a'] },
};
const dot = (g, x, y, rx, ry = rx, a = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill(); }, bar = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
const nap = (g, x, y, r = 8) => { g.beginPath(); g.arc(x, y - r * .4, r, .15 * Math.PI, .85 * Math.PI); g.stroke(); };   // 閉じた目
/* a：シルエットの色、b：地の色（目や鼻はこの色で抜く）。まん中が 0,0、大きさは約 ±72 */
const ANIMALS = [
  function panda(g, a, b) { dot(g, -42, -42, 23); dot(g, 42, -42, 23); dot(g, 0, 6, 62, 55); g.fillStyle = b; dot(g, -25, 4, 15, 19, .5); dot(g, 25, 4, 15, 19, -.5); dot(g, 0, 24, 8, 6); g.fillStyle = a; dot(g, -23, 6, 6); dot(g, 23, 6, 6); },
  function lion(g, a, b) { for (let i = 0; i < 12; i++) { const t = i / 12 * TAU; dot(g, Math.cos(t) * 48, Math.sin(t) * 48, 21); } dot(g, 0, 0, 50); g.strokeStyle = b; g.lineWidth = 6; g.beginPath(); g.arc(0, 2, 37, 0, TAU); g.stroke(); nap(g, -16, 0); nap(g, 16, 0); g.fillStyle = b; dot(g, 0, 14, 8, 6); },
  function sheep(g, a, b) { [[-36, 38], [-14, 40], [14, 40], [32, 38]].forEach(([x, y]) => bar(g, x - 5, y - 8, 11, 34, 5)); [[-38, 8, 24], [-22, -16, 26], [8, -22, 27], [32, -4, 24], [26, 18, 24], [-2, 24, 27], [-28, 22, 22], [0, 0, 34]].forEach(q => dot(g, ...q)); g.fillStyle = b; dot(g, 46, -14, 27, 24); g.fillStyle = a; dot(g, 48, -14, 21, 19); dot(g, 30, -24, 12, 6, .5); dot(g, 45, -32, 17, 10); g.strokeStyle = b; nap(g, 52, -14, 7); },
  function rabbit(g, a, b) { dot(g, -20, -40, 14, 36, -.12); dot(g, 20, -40, 14, 36, .12); dot(g, 0, 24, 48, 42); g.fillStyle = b; dot(g, -20, -40, 5, 22, -.12); dot(g, 20, -40, 5, 22, .12); dot(g, -18, 18, 6, 8); dot(g, 18, 18, 6, 8); dot(g, 0, 32, 6, 5); },
  function elephant(g, a, b) { [[-46, 24], [-20, 24], [8, 24]].forEach(([x, y]) => bar(g, x, y, 22, 40, 8)); dot(g, -14, 4, 46, 37); dot(g, 34, -14, 31, 30); g.strokeStyle = a; g.lineWidth = 16; g.beginPath(); g.moveTo(54, -4); g.bezierCurveTo(70, 18, 48, 40, 66, 50); g.stroke(); g.lineWidth = 6; g.beginPath(); g.moveTo(-56, -6); g.quadraticCurveTo(-72, 8, -66, 24); g.stroke(); g.strokeStyle = b; g.lineWidth = 5; g.beginPath(); g.ellipse(18, -12, 17, 24, .2, 0, TAU); g.stroke(); g.fillStyle = b; dot(g, 47, -20, 5); },
  function cat(g, a, b) { g.beginPath(); g.moveTo(-52, -6); g.lineTo(-46, -62); g.lineTo(-12, -38); g.lineTo(12, -38); g.lineTo(46, -62); g.lineTo(52, -6); g.closePath(); g.fill(); dot(g, 0, 8, 56, 48); g.strokeStyle = b; g.lineWidth = 6; nap(g, -22, 6, 10); nap(g, 22, 6, 10); g.lineWidth = 4; [-1, 1].forEach(s => [18, 28].forEach(y => { g.beginPath(); g.moveTo(s * 30, y); g.lineTo(s * 50, y + (y - 22) * .5); g.stroke(); })); g.fillStyle = b; dot(g, 0, 22, 7, 5); },
  function giraffe(g, a, b) { [[-44, 26], [-26, 26], [2, 26], [18, 26]].forEach(([x, y]) => bar(g, x, y, 11, 42, 5)); dot(g, -8, 20, 40, 23); g.save(); g.translate(20, 14); g.rotate(.28); bar(g, -11, -70, 23, 82, 10); g.restore(); dot(g, 48, -52, 25, 14, .25); bar(g, 30, -74, 6, 18, 3); bar(g, 42, -76, 6, 18, 3); g.fillStyle = b; [[-26, 14, 9], [-6, 24, 8], [8, 10, 8], [28, -12, 6], [33, -32, 5]].forEach(q => dot(g, ...q)); dot(g, 46, -55, 4); },
  function owl(g, a, b) { g.beginPath(); g.moveTo(-46, -20); g.lineTo(-44, -66); g.lineTo(-10, -46); g.lineTo(10, -46); g.lineTo(44, -66); g.lineTo(46, -20); g.closePath(); g.fill(); dot(g, 0, 8, 50, 58); g.fillStyle = b; dot(g, -20, -14, 19); dot(g, 20, -14, 19); g.strokeStyle = a; g.lineWidth = 6; nap(g, -20, -12, 10); nap(g, 20, -12, 10); g.beginPath(); g.moveTo(-7, 4); g.lineTo(7, 4); g.lineTo(0, 17); g.fill(); g.strokeStyle = b; g.lineWidth = 5; [[-16, 30], [16, 30], [0, 44]].forEach(([x, y]) => nap(g, x, y, 10)); },
];
const made = {}, W = 1152, H = 768, C = 192;   // 横6枚×縦4枚（ふとんの上で、だいたい正方形になる数）
export const quiltTexture = kind => (made[kind] ||= (() => {
  const q = QUILTS[kind], t = canvasTex(W, H, g => {
    g.lineCap = g.lineJoin = 'round'; for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
      const k = (i + j) % q.cells.length, [bg, fg] = q.cells[k], x = i * C, y = j * C; g.fillStyle = bg; g.fillRect(x, y, C, C); g.strokeStyle = q.st[k]; g.lineWidth = 4; g.setLineDash([13, 10]); g.beginPath(); g.roundRect(x + 11, y + 11, C - 22, C - 22, 16); g.stroke(); g.setLineDash([]);
      g.save(); g.translate(x + C / 2, y + C / 2); g.scale(1.02 * ((i * 3 + j) % 2 ? 1 : -1), 1.02); g.rotate(((i * 5 + j * 3) % 3 - 1) * .09); g.fillStyle = fg; g.strokeStyle = bg; g.lineWidth = 6; ANIMALS[(i * 3 + j * 5) % 8](g, fg, bg); g.restore();
    } g.fillStyle = q.edge; g.fillRect(0, 0, W, 16); g.fillRect(0, H - 16, W, 16);
  }); t.anisotropy = 8; return t;
})());
