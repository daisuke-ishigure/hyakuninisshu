/* 百人一首 人物相関図バトル：歴史上の人物の肖像（SVGをその場で描く）。歌人100人は img/zNN.webp（丸い肖像）と img/N.svg を使う。
   サイトの歌人の絵と同じ、黒い線と平らな色。写真や実在の肖像の写しではない。
   LOOK … 番号: [衣の色, 衿・裏の色, 向き（1 左 / -1 右）, 目印, 背景] */
import { PERSON } from './soukanzu-data.js?20261224-20';
const LOOK = {
  101: ['#3a3a3e', '#d9463d', 1, 'big', '#f3dfae'], 102: ['#d9587c', '#f4c7d3', 1, 'cho', '#dcecd9'], 103: ['#8a6bb5', '#e8d6f2', -1, 'fuji', '#f0e3ef'], 104: ['#e6d3a0', '#fff', -1, 'fue', '#d7e6ee'],
  105: ['#c9473a', '#f3d27a', 1, 'shaku', '#efe3c4'], 106: ['#c98a34', '#fff', 1, 'sho', '#e4e0ee'], 107: ['#d9a93b', '#fff', 1, 'fude', '#e3ead3'], 108: ['#5b4a86', '#d8cbe9', -1, 'hige', '#ece4d2'],
  109: ['#6f9a86', '#f0ead6', 1, 'ume', '#f7e4e4'], 110: ['#f1efe6', '#86a9c4', -1, 'tsuki', '#33456f'], 111: ['#c9b26a', '#fff', -1, '', '#e4ecdf'], 112: ['#d98b3f', '#fff', 1, '', '#e9e3f0'],
  113: ['#4b5f94', '#e3c56b', -1, '', '#cfd3df'], 114: ['#b9c98d', '#fff', 1, 'biwa', '#f1e6cf'], 115: ['#5a3f3f', '#d9b06a', 1, 'hige', '#e7dcd0'], 116: ['#456b4f', '#efd98c', -1, 'big', '#f3e6d0'],
  117: ['#7b8fc4', '#f0e0ef', 1, '', '#efe1e6'], 118: ['#4e6f7a', '#f3ead0', -1, 'fude', '#efe9dc'], 119: ['#d98a3a', '#f7e3b5', -1, 'kiku', '#e6eddc'], 120: ['#a56fa0', '#f1dcee', 1, 'tachibana', '#dfeadf'],
  121: ['#f3f1ea', '#4660a8', 1, 'hoshi', '#2f3560'], 122: ['#8a5a9e', '#fff', -1, 'old', '#e7e2d1'], 123: ['#b23b52', '#f6d9a8', 1, 'cho', '#e3e6f2'], 124: ['#d3553c', '#fff', 1, 'old', '#e9e6cf'],
  125: ['#8f2f33', '#e9c25a', -1, 'hige', '#d5e4e6'], 126: ['#40605a', '#e6d7a8', 1, 'yumi', '#dcdfe8'], 127: ['#2f3b5c', '#e7e2d6', 1, 'hige', '#e6e3d5'], 128: ['#7c6d93', '#fff', -1, '', '#ece2d8'],
  129: ['#7d7462', '#e9dfc6', -1, 'biwa', '#dbe6d8'], 130: ['#5c5566', '#d6b9c6', -1, 'hige', '#eee7d6']
};
const INK = '#26211f', L = `stroke="${INK}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"`;
const MAN = '#f6d3b0', LADY = '#fbeadb';

const face = (skin, o = {}) => `
  <path d="M47 64 L46 82 Q55 88 65 80 L65 62Z" fill="${skin}" ${L}/>
  <path d="M34 30 C32 40 31 47 33 55 C36 66 44 73 52 72 C63 71 70 61 70 48 L70 28Z" fill="${skin}" ${L}/>
  ${o.ear === false ? '' : `<path d="M69 45 C75 41 77 50 70 56" fill="${skin}" ${L}/>`}
  <path d="M41.5 41 C40 47 37 51 36.8 53.6 C38 55.6 41 55 42 54" fill="none" ${L}/>
  <path d="M34.8 45.6 Q37 47.4 39 46 M47 46.4 Q52 49.6 58 46" fill="none" ${L}/>
  ${o.thick ? `<path d="M34.6 40.5 L39 41.6 M46 41.4 Q52 37.2 59 40.4" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`
    : `<ellipse cx="38" cy="35.6" rx="2.6" ry="1.5" fill="${INK}"/><ellipse cx="53" cy="35.2" rx="3.8" ry="1.7" fill="${INK}"/>`}
  <path d="M39.6 61.4 Q42.6 59.4 46.4 61 Q43 64.4 39.6 61.4Z" fill="${o.lip || '#b5443c'}" stroke="${INK}" stroke-width=".8"/>
  ${o.old ? `<path d="M46 55.5 Q49 58 49.4 61.5 M47 50.6 Q51 52.6 55 51" fill="none" stroke="${INK}" stroke-width="1"/>` : ''}
  ${o.beard ? `<path d="M37.4 58.6 Q42 56.4 48.6 59.6 M40 66 Q43 76 46 70.6 Q48 68 46.6 66Z" fill="${INK}" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>` : ''}`;

const robe = (c, l) => `
  <path d="M4 104 C8 86 26 79 45 77 Q55 87 66 75 C84 78 94 87 98 104Z" fill="${c}" ${L}/>
  <path d="M43.6 77.6 Q55 91 67.6 75.4" fill="none" stroke="${INK}" stroke-width="5"/><path d="M43.6 77.6 Q55 91 67.6 75.4" fill="none" stroke="${l}" stroke-width="2.6"/>
  <path d="M29 84 Q26 93 27 104 M80 82 Q84 92 83 104" fill="none" ${L}/>`;
const crossed = (c, l) => `
  <path d="M4 104 C8 86 28 80 46 76 L66 74 C84 78 94 87 98 104Z" fill="${c}" ${L}/>
  <path d="M46 74 L40 80 L58 104 L70 104 L73 77 L65 73 L57 92Z" fill="${l}" ${L}/><path d="M46 76 L62 104 M66 74 L54 96" fill="none" ${L}/>
  <path d="M27 85 Q24 93 25 104 M82 83 Q86 92 85 104" fill="none" ${L}/>`;
const cap = (tate) => `
  ${tate ? `<path d="M66 15 C70 6 68 -2 72 -8 L79 -8 C77 0 78 8 72 18Z" fill="#2e2a2a" ${L}/>` : `<path d="M64 12 C80 4 90 18 87 34 C86 42 88 48 85 54" fill="none" stroke="#2e2a2a" stroke-width="4.4" stroke-linecap="round"/>`}
  <path d="M55 20 C51 9 55 2 63 3 C70 4 71 14 68 23Z" fill="#2e2a2a" ${L}/>
  <path d="M33 33 C31 20 43 14 55 15.6 C67 17 74 24 72.6 44 L69 46 C69 38 66 33 61 31 C52 27 42 28.6 33 33Z" fill="#2e2a2a" ${L}/>
  <path d="M34 30 C43 24.6 56 24.4 71 33" fill="none" stroke="#6b6463" stroke-width="1"/>`;
const eboshi = (tall) => `
  <path d="M69 34 L72 46 L68 48Z" fill="#2e2a2a"/>
  <path d="M33 33 ${tall ? 'C34 14 44 -4 58 -3 C70 -2 76 16 72.6 40' : 'C30 20 40 8 58 10 C74 6 84 14 80 22 C76 26 74 32 72.6 40'} C62 28 46 27 33 33Z" fill="#2e2a2a" ${L}/>
  <path d="M34 30.6 Q52 22 72 36" fill="none" stroke="#efe9dc" stroke-width="1.6"/>`;
const hairBack = `<path d="M30 40 C24 14 46 6 58 8 C78 10 83 34 84 56 C85 78 92 92 98 106 L62 106 L30 60Z" fill="#26211f"/>`;
const hairFront = `<path d="M33 46 C31 28 38 16 50 13 C64 11 74 22 74 44 C75 66 80 88 86 106 L72 106 C68 88 68 66 68 52 C66 38 58 28 48 24 C42 29 36 36 33 46Z" fill="#26211f"/>
  <path d="M34 42 C30 56 27 66 28 78 L33 74 C31 64 33 54 35 46Z" fill="#26211f"/><path d="M60 16 C70 26 74 46 77 74 M54 16 C64 24 70 34 71 50" fill="none" stroke="#5a5350" stroke-width=".9"/>`;
const layers = (c, l) => `
  <path d="M2 106 C4 86 24 78 42 75 L66 74 C82 77 94 86 100 106Z" fill="${c}" ${L}/>
  <path d="M42 74 L34 80 L56 106 L72 106 L76 78 L66 73 L56 90Z" fill="${l}" ${L}/><path d="M44 74 L39 78 L58 101 L70 78 L65 74 L56 88Z" fill="#fff" ${L}/><path d="M37 78 L58 106 M72 76 L62 106" fill="none" ${L}/>
  <path d="M18 86 L30 106 M24 83 L38 106" fill="none" ${L}/>`;

const flower = (x, y, c, n = 5, r = 3.4, k = '#e9b93a') => Array.from({ length: n }, (_, i) => { const a = i / n * 6.283 - 1.57; return `<circle cx="${(x + Math.cos(a) * r).toFixed(1)}" cy="${(y + Math.sin(a) * r).toFixed(1)}" r="${(r * .82).toFixed(1)}" fill="${c}" stroke="${INK}" stroke-width=".7"/>`; }).join('') + `<circle cx="${x}" cy="${y}" r="${r * .42}" fill="${k}"/>`;
const MARK = {   // うしろに置く小さな目印
  fuji: `<path d="M12 0 V26 M20 0 V18" stroke="#7f9a5e" stroke-width="1.4"/>` + [[12, 8], [9, 13], [15, 14], [12, 19], [11, 26], [20, 6], [18, 11], [21, 16]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#a88ad0" stroke="${INK}" stroke-width=".6"/>`).join(''),
  ume: `<path d="M0 24 Q12 18 26 4" fill="none" stroke="#5a4334" stroke-width="2.4"/>` + flower(9, 19, '#f08aa0') + flower(20, 9, '#f08aa0', 5, 2.8),
  kiku: flower(14, 18, '#f3cf4b', 9, 6, '#c98a2a'), tachibana: flower(13, 17, '#fff', 5, 4) + `<circle cx="22" cy="27" r="4.4" fill="#f0a030" stroke="${INK}" stroke-width=".8"/>`,
  tsuki: `<circle cx="17" cy="19" r="12" fill="#f7e9a8"/>`, hoshi: `<path d="M15 5 L20.5 21.5 L6 11.4 H24 L9.5 21.5Z" fill="none" stroke="#f0d678" stroke-width="1.6" stroke-linejoin="round"/>`,
  yumi: `<path d="M12 -2 C2 24 24 44 10 104" fill="none" stroke="#6b3f24" stroke-width="3"/><path d="M12 -2 L10 104" stroke="${INK}" stroke-width=".7"/>`
};
const HAND = {   // 前に持つもの
  shaku: `<path d="M22 66 L30 64 L38 104 L28 104Z" fill="#e9cf98" ${L}/>`, fue: `<path d="M6 74 L46 62.6 L47 65.6 L7 78Z" fill="#7a4a2a" ${L}/>`,
  fude: `<path d="M16 60 L20 59 L30 96 L26 97Z" fill="#c99a5a" ${L}/><path d="M16 60 L20 59 L15 48Z" fill="${INK}"/>`, sho: `<path d="M12 78 h24 v22 h-24z" fill="#f7f0dc" ${L}/><path d="M18 83 v12 M24 83 v12 M30 83 v12" stroke="${INK}" stroke-width="1.2"/>`,
  biwa: `<ellipse cx="22" cy="94" rx="15" ry="17" fill="#c98a4a" ${L}/><path d="M20 78 L14 54 L19 53 L26 78Z" fill="#8a5a30" ${L}/><path d="M17 56 L22 104 M19 56 L25 104" stroke="${INK}" stroke-width=".6"/>`,
  cho: ''
};

const cache = {};
export function portrait(n) {
  if (n <= 100) return `img/z${String(n).padStart(2, '0')}.webp`;
  if (cache[n]) return cache[n];
  const [c, l, dir, mark, bg] = LOOK[n], k = PERSON[n].look, hige = mark === 'hige', old = mark === 'old';
  let b;
  if (k === 'f') b = hairBack + layers(c, l) + face(LADY, { ear: false, lip: '#c5303a' }) + hairFront;
  else if (k === 'b') b = crossed(c, l) + `<path d="M62 76 L84 104 H98 C96 88 84 79 68 75Z" fill="${n === 106 ? '#7a4a8a' : '#a89a78'}" ${L}/>` + `<path d="M34 34 C31 14 46 9 55 10 C68 11 73 24 71 46" fill="${MAN}" ${L}/>` + face(MAN, { thick: 1, old: 1 }) + `<path d="M33.6 31 C34 15 45 10.4 55 11 C66 12 71 22 70.4 32Z" fill="${MAN}"/>`;
  else if (k === 'n') b = crossed(c, l) + `<path d="M29 80 C22 40 26 8 53 8 C80 8 84 40 80 82 Q56 92 29 80Z" fill="#f6f2ea" ${L}/>` + face(LADY, { ear: false, thick: 0 }) + `<path d="M32 50 C31 34 38 26 50 25 C62 25 70 36 69 60 C68 72 62 78 54 80 L78 82 C82 40 78 8 53 8 C28 8 24 38 30 72 L36 66 C33 60 32 56 32 50Z" fill="#f6f2ea" ${L}/>`;
  else if (k === 'c') b = crossed(c, l) + face(MAN, { beard: 1 }) + `<path d="M33 34 C30 18 44 13 54 14 C68 15 74 26 72 46 L68 48 C68 38 62 31 52 29 C44 28 38 30 33 34Z" fill="#26211f" ${L}/><path d="M50 15 C44 4 54 -1 60 2 C67 5 65 13 60 16Z" fill="#26211f" ${L}/><path d="M47 16 Q56 10 65 17 L63 21 Q56 15 49 20Z" fill="#86a9c4" ${L}/><path d="M66 17 Q82 18 88 34 Q78 28 66 22Z" fill="#86a9c4" ${L}/>`;
  else if (k === 'w') b = crossed(c, l) + face(MAN, { thick: 1, beard: hige }) + eboshi(false);
  else if (n === 121) b = robe(c, l) + face(MAN) + eboshi(true);
  else if (k === 'p') b = robe(c, l) + face(MAN, { beard: 1 }) + cap(false);
  else b = robe(c, l) + face(MAN, { beard: hige, old: old || mark === 'big', thick: hige }) + cap(k === 't');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="300" height="300"><defs><clipPath id="c"><circle cx="50" cy="50" r="50"/></clipPath></defs><g clip-path="url(#c)"><rect width="100" height="100" fill="${bg}"/><g${dir < 0 ? ' transform="translate(100 0) scale(-1 1)"' : ''}>${MARK[mark] ? `<g transform="translate(${mark === 'yumi' ? '3 0' : '8 9'})">${MARK[mark]}</g>` : ''}<g transform="translate(5.5 9) scale(.92)">${b}</g>${HAND[mark] || ''}</g></g></svg>`;
  return (cache[n] = 'data:image/svg+xml,' + encodeURIComponent(svg));
}
/* くわしい画面の大きい絵 */
export const fullPicture = (n) => n <= 100 ? `img/${n}.svg` : portrait(n);
