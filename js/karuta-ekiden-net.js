/* 百人一首 かるた駅伝：合言葉のオンライン対戦。「合言葉で対戦」を押したときだけ読み込む。
   部屋を作る・つなぐのは js/karuta-baseball-net.js をそのまま使う（Firebase のルールは変えていない。1通60字まで）。名前やメールアドレスなどは送らない。
   設定（先に入った人のもの）は、かるた海上綱引きより短くなるように、文字をつめて送る：t 動物・d 難易度・r 出題の向き・c コース・s 30首（歌番号を2けたずつ。100番は 00）
   送るもの：k,何試合目 … 準備ができた（.5 は復路のスタート） ／ a,何首目,何コマ目,1か0 … 答えた（時間切れは 0） ／ r … もう一度 */
import { joinRoom } from './karuta-baseball-net.js?20261220-02';
import { validSet, COURSES, LEVELS, PER_LEG } from './karuta-ekiden-core.js?20270101-01';
export const NET_V = 4;   // 2人の画面で食いちがう直し（core の計算・歌の区間分け）をしたら1つ上げる（古いページと対戦させない）
export const pack = o => ({ t: o.team === 'lion' ? 'l' : 'p', d: o.diff, r: o.dir === 'shimo' ? 1 : 0, c: o.course, s: o.set.flat().map(n => String(n % 100).padStart(2, '0')).join('') });
export function unpack(c) {
  const ns = (String(c.s).match(/\d\d/g) || []).map(x => Number(x) || 100), set = []; for (let i = 0; i < ns.length; i += PER_LEG) set.push(ns.slice(i, i + PER_LEG)); if (!validSet(set)) throw new Error('set');
  return { team: c.t === 'l' ? 'lion' : 'panda', diff: Object.hasOwn(LEVELS, c.d) ? c.d : 'easy', dir: c.r ? 'shimo' : 'kami', course: Object.hasOwn(COURSES, c.c) ? c.c : 'full', set };
}
export const enter = (word, o, on) => (window.__ekJoin || joinRoom)(word, { v: NET_V, ...pack(o) }, NET_V, on, 'karuta-ekiden');   // __ekJoin … テスト用の差しかえ
// 届いたものを種類ごとに渡す。on.gone … 相手がいなくなった
export function link(s, on) {
  (async () => { for (;;) { const m = await s.recv(true); if (m == null) break; const [k, ...v] = m.split(','), f = 'kar'.includes(k) && k.length === 1 ? on[k] : null; if (f) try { f(...v.map(Number)); } catch (e) { console.error(e); } } on.gone(); })();
  return { send(...a) { if (s.live) s.send(a.join(',').slice(0, 60)); } };
}
