/* 百人一首パズルの言葉（日本語 karuta-puzzle.html・英語 karuta-puzzle_en.html）と、英語版のローマ字。L(日本語, 英語) で、いまのページの言葉を選ぶ。
   ローマ字はサイトの英語ページと同じ、かなをそのままつづる形（は＝ha、を＝o）。句のローマ字は、いまの読み方（hyakunin.json の yomi）から作る。 */
export const EN = document.documentElement.lang === 'en', L = (ja, en) => (EN ? en : ja);
const ROWS = { '': 'あ a い i う u え e お o を o ん n ゐ i ゑ e', k: 'か a き i く u け e こ o', g: 'が a ぎ i ぐ u げ e ご o', s: 'さ a す u せ e そ o', z: 'ざ a ず u ぜ e ぞ o づ u', t: 'た a て e と o', d: 'だ a で e ど o', n: 'な a に i ぬ u ね e の o', h: 'は a ひ i へ e ほ o', b: 'ば a び i ぶ u べ e ぼ o', p: 'ぱ a ぴ i ぷ u ぺ e ぽ o', m: 'ま a み i む u め e も o', y: 'や a ゆ u よ o', r: 'ら a り i る u れ e ろ o', w: 'わ a' };
const MAP = { し: 'shi', じ: 'ji', ぢ: 'ji', ち: 'chi', つ: 'tsu', ふ: 'fu' }; Object.entries(ROWS).forEach(([c, r]) => { const a = r.split(' '); for (let i = 0; i < a.length; i += 2) MAP[a[i]] = c + a[i + 1]; });
export function romaji(kana) {
  let out = ''; for (const ch of kana) {
    const small = { ゃ: 'a', ゅ: 'u', ょ: 'o' }[ch];
    if (small) out = /(sh|ch|j)i$/.test(out) ? out.slice(0, -1) + small : out.slice(0, -1) + 'y' + small; else if (ch === 'っ') out += '*'; else out += MAP[ch] || ch;
  }
  return out.replace(/\*(.)/g, (m, c) => (c === 'c' ? 'tc' : c + c));
}
// 英語版で、コマや札に小さく添えるローマ字（設定で消せる）
let on = true; export const setRomaji = v => { on = v; }, showRomaji = () => EN && on;
export const rm = kana => (showRomaji() ? `<small class="rm">${romaji(kana)}</small>` : ''), rmLine = r => (showRomaji() ? `<small class="rm">${r}</small>` : '');
