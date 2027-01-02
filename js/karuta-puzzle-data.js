/* 百人一首パズル（karuta-puzzle.html）の和歌データ。歌は、サイト共通の js/hyakunin.json だけを使い、ここでは分けるだけで書きかえない。
   1首 … { n 番号, kana [5句のかな（読み札の表記。濁点・歴史的仮名遣いのまま）], kanji [5句の漢字まじり（ふりがなの HTML つき）], poet（ふりがなつき）, poetText, modern 現代語訳, theme 部立て（3D の景色の季節に使う） } */
export const ALL = Array.from({ length: 100 }, (_, i) => i + 1);
export const KU_NAME = ['初句', '二句', '三句', '四句', '結句'], RHYTHM = ['五', '七', '五', '七', '七'];
export const plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
export const isUpper = ku => ku < 3;   // 上の句か

let SONGS = null;
export async function loadSongs() {
  const r = await fetch('js/hyakunin.json?20261212-01'); if (!r.ok) throw new Error(r.status);
  const d = await r.json(), by = new Map(Object.values(d).map(s => [Number(s.number), s]));
  SONGS = ALL.map(n => {
    const s = by.get(n), kana = s.yomihuda.split('<br>'), kanji = [...s.first.split('<br>'), ...s.second.split('<br>')];
    if (kana.length !== 5 || kanji.length !== 5) throw new Error(`poem ${n}`);
    return { n, kana, kanji, poet: s.name, poetText: plain(s.name), modern: s.modern, theme: s.theme };
  });
}
export const song = n => SONGS[n - 1];
export const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const pickOne = a => a[Math.floor(Math.random() * a.length)];
// 1文字ずつに分ける。ch 文字、ku 何番目の句か、i その句の何文字目か
export const letters = n => song(n).kana.flatMap((k, ku) => [...k].map((ch, i) => ({ ch, ku, i })));
// にせ札・にせ文字：使ってはいけない文字列（avoid）をのぞいて、ほかの歌から選ぶ
export function fakeKu(n, count, avoid) {
  const out = [], list = shuffle(ALL.filter(m => m !== n));
  for (const m of list) { if (out.length >= count) break; const ku = Math.floor(Math.random() * 5), kana = song(m).kana[ku]; if (avoid.includes(kana) || out.some(o => o.kana === kana)) continue; out.push({ n: m, ku, kana, kanji: song(m).kanji[ku] }); }
  return out;
}
export function fakeLetters(count, avoid) { return shuffle([...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわがぎぐじずだでどばび'].filter(c => !avoid.includes(c))).slice(0, count); }
