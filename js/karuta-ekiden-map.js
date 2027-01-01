/* 百人一首 かるた駅伝の地図。東京から芦ノ湖までの往復の道を、かんたんな絵にしたもの（中継所の並びと、海・山のおおよその位置は本物に合わせてある）。
   const map = ekidenMap(el, { big, face }) … el の中に SVG を作る。big … 地名と区間の番号を出す大きい地図、face … あなたの印の絵文字
   map.update({ first, legs, pos, leg }) … pos はチームごとの「スタートからの区間の数」（1.5 なら2番目の区間の真ん中）、leg はいまの区間（1〜10） */
import { LEGS, TEAMS, clamp } from './karuta-ekiden-core.js?20270101-22';
import { L10 } from './karuta-ekiden-core.js?20270101-22';

const STOPS = [[L10('東京', 'Tokyo'), 322, 40, 'end', -9, -6], [L10('鶴見', 'Tsurumi'), 286, 84, 'end', -10, 2], [L10('戸塚', 'Totsuka'), 246, 116, 'middle', 0, -11], [L10('平塚', 'Hiratsuka'), 176, 127, 'middle', 0, -11], [L10('小田原', 'Odawara'), 112, 139, 'middle', 6, -12], [L10('芦ノ湖', 'Lake Ashi'), 56, 116, 'middle', 6, -15]];
const WAY = ['M322 40 C316 58 300 66 286 84', 'M286 84 C280 102 262 104 246 116', 'M246 116 C230 134 200 131 176 127', 'M176 127 C154 128 134 134 112 139', 'M112 139 C98 141 98 126 88 128 C78 130 82 118 72 121 C64 123 62 116 56 116'];
const NS = 'http://www.w3.org/2000/svg', ways = WAY.map(d => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); return { p, len: p.getTotalLength() }; });
// 往路は1〜5区、復路は6〜10区。u（0〜10）の場所
export function spot(u) { const k = clamp(Math.floor(u), 0, 9), f = clamp(u - k, 0, 1), back = k >= 5, w = ways[back ? 9 - k : k]; const q = w.p.getPointAtLength(w.len * (back ? 1 - f : f)); return [q.x, q.y]; }

const tree = (x, y, z = 1) => `<path d="M${x} ${y - 9 * z}l${4 * z} ${8 * z}h${-8 * z}z" fill="#5f9a63"/>`, mt = (x, y, w, h, c) => `<path d="M${x - w} ${y}L${x} ${y - h}L${x + w} ${y}z" fill="${c}"/><path d="M${x - w * .28} ${y - h * .72}L${x} ${y - h}L${x + w * .28} ${y - h * .72}l${-w * .14} ${h * .05}l${-w * .14} ${-h * .06}l${-w * .14} ${h * .06}z" fill="#fff"/>`, wave = (x, y) => `<path d="M${x} ${y}q4 -4 8 0t8 0" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.6" stroke-linecap="round"/>`;
const LAND = 'M0 0H360V26C350 22 343 34 336 44C328 58 312 74 303 92C298 102 300 112 296 124C293 142 291 160 280 180C272 168 272 152 260 141C246 135 222 142 200 141C172 139 150 144 128 152C112 158 106 170 104 200H0Z';
const ART = `<rect width="360" height="200" fill="#8fcbe6"/><path d="${LAND}" fill="#f4e7c3" stroke="#e3cf9a" stroke-width="6" stroke-linejoin="round"/><path d="${LAND}" fill="#cfe3b0"/>
  <path d="M0 0H190C180 26 128 34 112 60C100 82 96 96 104 112C96 134 84 146 70 160C60 172 60 188 62 200H0Z" fill="#b5d397"/>${mt(44, 84, 44, 58, '#7f9fc4')}${mt(94, 104, 13, 18, '#7aa877')}${mt(76, 152, 15, 18, '#86b181')}${mt(30, 140, 18, 22, '#86b181')}
  ${[[140, 40], [156, 52], [128, 62], [180, 34], [204, 60], [150, 88], [176, 82], [224, 36], [216, 88], [128, 100]].map(([x, y]) => tree(x, y)).join('')}<ellipse cx="44" cy="124" rx="7" ry="13" transform="rotate(-24 44 124)" fill="#6fb6dc" stroke="#fff" stroke-width="1.5"/>
  <g fill="#8a97a8">${[[332, 8, 7, 17], [341, 3, 8, 22], [324, 13, 6, 12], [351, 9, 7, 13]].map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1"/>`).join('')}</g>${[[150, 170], [190, 182], [226, 164], [312, 120], [330, 88], [322, 168], [340, 140], [140, 190]].map(([x, y]) => wave(x, y)).join('')}`;

export function ekidenMap(el, { big = false, face = '' } = {}) {
  const line = (cls, w, c) => WAY.map((d, i) => `<path class="${cls}" data-i="${i}" d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`).join('');
  el.innerHTML = `<svg viewBox="0 0 360 200" role="img" aria-label="${L10(`コースの地図`, `Map of the course`)}">${ART}${line('w0', big ? 8 : 12, '#fff')}${line('w1', big ? 4.5 : 7, '#c9b48a')}<g class="stops">${STOPS.map(([n, x, y, a, dx, dy]) => `<circle cx="${x}" cy="${y}" r="${big ? 4.5 : 6}" fill="#fff" stroke="#4a2a16" stroke-width="2"/>${big ? `<text x="${x + dx}" y="${y + dy}" text-anchor="${a}">${n}</text>` : ''}`).join('')}</g>${big ? L10('<text class="sea" x="196" y="172">相模湾</text><text class="sea" x="318" y="150" font-size="10">東京湾</text><text class="hill" x="44" y="20" text-anchor="middle">富士山</text>', '<text class="sea" x="196" y="172">Sagami Bay</text><text class="sea" x="318" y="150" font-size="10">Tokyo Bay</text><text class="hill" x="44" y="20" text-anchor="middle">Mt. Fuji</text>') : ''}
    <g class="rivals">${TEAMS.slice(1).map(t => `<circle r="${big ? 5 : 8}" fill="${t.color}" stroke="#fff" stroke-width="1.5"/>`).join('')}</g><g class="me"><circle r="${big ? 11 : 17}" fill="#fff" stroke="${TEAMS[0].color}" stroke-width="${big ? 3 : 5}"/><text text-anchor="middle" y="${big ? 5 : 8}" font-size="${big ? 14 : 22}">${face}</text></g></svg>`;
  const roads = [...el.querySelectorAll('.w1')], me = el.querySelector('.me'), riv = [...el.querySelectorAll('.rivals circle')]; let key = '';
  return { update({ first, legs, pos, leg }) {
    const k = `${first},${legs},${leg}`; if (k !== key) { key = k; const now = leg > 5 ? 10 - leg : leg - 1; roads.forEach((r, i) => { const passed = leg > 5 ? i > now : i < now; r.setAttribute('stroke', i === now ? '#e2417a' : passed ? '#f2b705' : '#c9b48a'); }); }
    pos.forEach((p, i) => { const [x, y] = spot(first + clamp(p, 0, legs - 1e-6)); (i ? riv[i - 1] : me).setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`); });
  } };
}
export const legLine = l => `${l.from} → ${l.to}　${l.km.toFixed(1)}km`;
export { LEGS };
