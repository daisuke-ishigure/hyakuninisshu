/* 百人一首 かるた海上綱引き：合言葉のオンライン対戦。「合言葉で対戦」を押したときだけ読み込む。
   部屋を作る・つなぐのは js/karuta-baseball-net.js をそのまま使う（Firebase のルールは変えていない。1通60字まで）。
   自分の体は自分の画面で計算して、傾きを相手に知らせる。相手の体は、届いた傾きに合わせて動かす。
   送るのは短い文字列だけ（名前やメールアドレスなどは送らない）。どれも「自分から見た」値：
     k                     … 準備ができた（3D を作り終えた）
     s,傾き,速さ,入力,踏ん張り,スタミナ,綱の目印,残り時間 … 体のようす（入力が変わったときと、0.6秒ごと）
     n,何問目,歌,札,札,札 … 出題（先に入った人だけが送る）
     a,何問目,選んだ札,1か0,引く力 … 答え（時間切れは札が0。まちがいのときは、相手に引かれる力）
     l あざらしを呼んだ ／ g,向き 大波（先に入った人だけ） ／ f,向き 自分が落ちた ／ z,綱の目印 時間切れ（先に入った人だけ） ／ r もう一度 */
import { joinRoom } from './karuta-baseball-net.js?20261220-02';
export const NET_V = 1;   // 2人の画面で食いちがう直しをしたら1つ上げる（古いページと対戦させない）
export const enter = (word, cfg, on) => (window.__tgJoin || joinRoom)(word, { v: NET_V, ...cfg }, NET_V, on, 'karuta-tugofwar');   // __tgJoin … テスト用の差しかえ
// 届いたものを種類ごとに渡す。on.gone … 相手がいなくなった
export function link(s, on) {
  const L = { heard: performance.now(), send(...a) { if (s.live) s.send(a.map(v => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : v)).join(',').slice(0, 60)); } };
  (async () => { for (;;) { const m = await s.recv(true); if (m == null) break; L.heard = performance.now(); const [k, ...v] = m.split(','); const f = Object.prototype.hasOwnProperty.call(on, k) && k !== 'gone' ? on[k] : null; if (f) try { f(...v.map(Number)); } catch (e) { console.error(e); } } on.gone(); })();
  return L;
}
