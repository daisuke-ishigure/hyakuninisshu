/* 百人一首パズルの出題と苦手札。
   苦手札の記録は、ほかのゲームと共通の js/karuta-analysis.js（record・weakList）だけを使う。ここから消すことはない。 */
import { ALL, shuffle } from './karuta-puzzle-data.js?20270102-03';
const KA = () => window.KarutaAnalysis;
export const weakNums = () => { const k = KA(); return k && k.weakList ? k.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; };
export const isWeak = n => weakNums().includes(n);
// 1首ごとの結果を記録する。ok … 自分の力で完成できたか
export const recordSong = (n, ok) => { const k = KA(); if (k && k.record) k.record(ok ? { took: [n] } : { lost: [n] }); };
export const weakBox = (el, cards) => { const k = KA(); if (k && k.weakBox) k.weakBox(el, { lang: 'ja', cards }); };

/* 山札：同じ歌が続かないように、100首を1まわりするまで、同じ歌は出さない。
   order が 'weak' のときは、苦手札を先に出し、出しおえたら、まだ完成していない歌（done にない歌）→ ほかの歌の順 */
export function makeDeck(order, done = []) {
  let queue = [], last = [];
  const fill = () => {
    const weak = order === 'weak' ? shuffle(weakNums()) : [], rest = shuffle(ALL.filter(n => !weak.includes(n)));
    queue = order === 'weak' ? [...weak, ...rest.filter(n => !done.includes(n)), ...rest.filter(n => done.includes(n))] : rest;
    const head = queue.filter(n => !last.includes(n)); queue = [...head, ...queue.filter(n => last.includes(n))];   // 前のまわりの終わりの歌は、うしろへ
  };
  return { next() { if (!queue.length) fill(); const n = queue.shift(); last = [...last, n].slice(-5); return n; } };
}
