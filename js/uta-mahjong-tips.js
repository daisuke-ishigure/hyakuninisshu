/* 百人一首 かるた麻雀（karuta-mahjong.html・karuta-mahjong_en.html）の始める前の画面。
   遊び方で最初に出てくる「牌」「手牌」「捨て牌」に説明を出す。
   牌 … 牌の絵（img/uta-mahjong-tiles.webp：17番の下の句〈左〉と上の句〈右〉）
   スタンプ … ゲーム中のスタンプ欄（img/uta-mahjong-stamps(_en).webp：天皇・姫・その他×2 をそろえたところ）
   手牌 … ゲーム中の画面で、手牌の場所（赤い枠）だけを示した図（img/uta-mahjong-layout-(sp|pc)-tehai(_en).webp）
   捨て牌 … 同じく、捨て牌の場所（青い枠）だけを示した図（img/uta-mahjong-layout-(sp|pc)-sute(_en).webp）
   手牌・捨て牌の図は、見ている画面に合うほうを出す
   （スマホの縦画面＝幅600px未満で横長でない画面。js/uta-mahjong.js の resize() の phone と同じ決め方）。
   tippy（js/popper.min.js・js/tippy.umd.min.js）は、ほかのページと同じものを使う */
(() => {
  if (typeof tippy !== 'function') return;
  const EN = document.documentElement.lang === 'en', sfx = EN ? '_en' : '';
  const phone = window.matchMedia('(max-width: 599px) and (max-aspect-ratio: 13/10)');
  const style = w => `display:block;width:${w}px;max-width:100%;height:auto;margin:6px auto;border-radius:6px`;
  const tiles = `<img src="img/uta-mahjong-tiles.webp" alt="${EN ? 'Two tiles of poem 17: second half (left) and first half (right)' : '17番の牌。左が下の句、右が上の句'}" width="200" height="133" style="${style(200)}">`;
  const layout = k => phone.matches
    ? `<img src="img/uta-mahjong-layout-sp-${k}${sfx}.webp?20261212-01" alt="${EN ? (k === 'tehai' ? 'Phone screen (portrait): your tiles are at the bottom left' : 'Phone screen (portrait): the discards are at the bottom right') : (k === 'tehai' ? 'スマホ（縦向き）の画面。手牌は下の左' : 'スマホ（縦向き）の画面。捨て牌は下の右')}" width="400" height="866" style="${style(130)}">`
    : `<img src="img/uta-mahjong-layout-pc-${k}${sfx}.webp?20261212-01" alt="${EN ? (k === 'tehai' ? 'Computer screen: your tiles are at the bottom centre' : 'Computer screen: the discards are on the right') : (k === 'tehai' ? 'パソコンの画面。手牌は下の真ん中' : 'パソコンの画面。捨て牌は右')}" width="900" height="562" style="${style(240)}">`;
  const stamps = `<img src="img/uta-mahjong-stamps${sfx}.webp" alt="${EN ? 'Stamps: Emperor, Lady and Other are stamped' : 'スタンプ欄。天皇・姫・その他のスタンプが押されたところ'}" width="520" height="91" style="${style(250)}">`;
  const TIPS = EN ? {
    hai: ['Tile', 'The pieces of this game. Each poem has two tiles: the first half (right) and the second half (left). Put the two together to complete the poem.'],
    stamp: ['Stamps', 'Complete a poem and you get the stamp of its kind (six kinds). Another poem of the same kind adds its points again. With three kinds, you can finish.'],
    tehai: ['Your tiles', 'The tiles you hold (red frame). Look among them for the two halves of the same poem.'],
    sute: ['Discards', 'Tiles that players have thrown away (blue frame). You can pick one up on your turn.'],
  } : {
    hai: ['<ruby>牌<rt>はい</rt></ruby>', 'このゲームで使う札。1首に、上の句の牌（右）と下の句の牌（左）の2枚があり、合わせると1首になります。'],
    stamp: ['スタンプ', '歌をそろえると、その歌の種類（6種類）のスタンプが押されます。同じ種類をもう1首そろえると、点が増えます。3種類そろうと「上がり」にできます。'],
    tehai: ['<ruby>手牌<rt>てはい</rt></ruby>', '自分が持っている牌（赤い枠）。この中から、同じ歌の上の句と下の句を探します。'],
    sute: ['<ruby>捨<rt>す</rt></ruby>て<ruby>牌<rt>はい</rt></ruby>', 'みんなが要らなくて捨てた牌（青い枠）。自分の番に拾って使えます。'],
  };
  Object.entries(TIPS).forEach(([k, [h, p]]) => {
    const html = () => `<h3>${h}</h3>${k === 'hai' ? tiles : k === 'stamp' ? stamps : layout(k)}<p style="margin:0">${p}</p>`;
    tippy(`.um-tip-${k}`, { content: html(), allowHTML: true, maxWidth: 270, onShow: t => { t.setContent(html()); } });   // 画面を回したときも、合う図にする
  });
})();
