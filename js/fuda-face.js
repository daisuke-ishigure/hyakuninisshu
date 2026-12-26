/* 取り札の表を HTML で描く：karuta-taisen.html のゲーム中の札（3D版 js/karuta-taisen-3d.js の makeFaceTexture）と同じ寸法・計算。
   かるたゲーム（js/karuta_game_new.js・js/karuta_game_en_new.js）と札流し（hudanagashi-*.html）が使う。見た目は css/fuda-face.css（.ff-*）。
   決まり字花火（js/kimariji-hanabi.js の cardFaceHtml）・決まり字弓矢（js/kimariji-yumiya.js の fudaFaceHtml）も同じ計算。

   312×438 の札の上に、緑のふち（15）・紙・3行の文字（右の行から。Kaisei HarunoUmi）を置き、札の幅に縮めて見せる。
     文字：1マス cell ＝（438 − ふち×2 − 26 − 歌番号の分）÷ 5、字の大きさ fs ＝ cell × 0.9。5文字の行は1マスずつ。
     6文字以上の行（「いてつるかな」「からくれなゐに」など）は平体（縦に 0.86 倍）をかけて字送りを詰め、
     1文字目の上端と最後の文字の下端を5文字の行とそろえる。
     歌番号の正方形は number を渡したときだけ左下に出す（文字の位置は出さないときも同じ）。
     ただし、ゲームの設定「札に歌番号を表示」（js/card-number.js）が「なし」のときは、正方形を出さず、その分だけ文字を大きくする。

   使い方：
     FudaFace.html(torihuda, { number })  … 札の表の HTML（.ff-face）。torihuda は「わかころも<br>てはつゆに<br>ぬれつつ」の形
     FudaFace.fit(root)                    … root の中の .ff-face を、それぞれの親（札）の幅に縮める。札の大きさが変わったら呼び直す
     FudaFace.observe(root)                … root の大きさが変わるたびに fit する（ResizeObserver）
     FudaFace.render(host, torihuda, { number }) … すでにある札の中の要素 host に札の表を描いて縮める（札流し・枕詞ゲーム）
     { center: true } を渡すと、1行だけを札の左右・天地の真ん中に置く（枕詞ゲーム）
     { vcenter: true } を渡すと、3行の文字を札の天地の真ん中に置く（札流し。歌番号の正方形はそのまま）
     { big: true } を渡すと、歌番号の場所を空けず、文字をできるだけ大きくする（3Dゲームの札。vcenter と合わせて使う）
     { noNumber: true } を渡すと、設定「札に歌番号を表示」が「なし」のときと同じく、歌番号の場所を空けずに文字を大きくする（百人一首一覧 list.html の取り札） */
(() => {
  'use strict';
  const W = 312, H = 438, M = 15;
  // 歌番号の正方形：大きさ・字の大きさ・線の太さ（3D版の NUM_BOX と、PC 表示＝幅 768px 以上の線 1.8／スマホの線 2.2）
  const NUM = { sp: { size: 34, font: 22, line: 2.2 }, pc: { size: 26, font: 15, line: 1.8 }, gap: 5 };
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // 札の3行（タグを除く）。3行でないとき（8番など）は 5字・5字・残り に分け直す
  function lines(torihuda) {
    let ls = String(torihuda || '').split(/<br\s*\/?>/i).map(t => t.replace(/<[^>]+>/g, '').trim()).filter(Boolean);
    if (ls.length !== 3) {
      const all = Array.from(ls.join(''));
      ls = [all.slice(0, 5), all.slice(5, 10), all.slice(10)].map(a => a.join(''));
    }
    return ls;
  }

  function html(torihuda, { number = null, center = false, vcenter = false, noNumber = false, big = false } = {}) {
    const nb = NUM[window.innerWidth >= 768 ? 'pc' : 'sp'];
    const numOff = noNumber || big || (!!window.CardNumber && !window.CardNumber.on());   // 設定で「なし」（または noNumber）：歌番号の場所を空けず、文字を大きくする
    const cell = (H - M * 2 - (big ? 16 : 26) - (numOff ? 0 : nb.size + 4)) / 5, fs = cell * (big ? 0.98 : 0.9);
    const colW = (W - M * 2 - 16) / 3;
    let chars = '';
    // center：1行だけを札の左右・天地の真ん中に置く（枕詞ゲーム makurakotoba-game.html の「あしひきの」など）
    const ls = center ? [String(torihuda || '').replace(/<[^>]+>/g, '').trim()] : lines(torihuda);
    ls.forEach((line, li) => {
      const x = center ? W / 2 : W - M - 8 - colW * (li + 0.5);             // 右から左へ
      const list = Array.from(line), n = list.length;
      const flat = n > 5 ? 0.86 : 1;
      const pitch = n > 5 ? (cell * 4 + fs * (1 - flat)) / (n - 1) : cell;
      // 1文字目の中心。center のときは行の上下の真ん中を札の天地の真ん中にそろえる
      // （Kaisei HarunoUmi の字形は字の枠より少し上に描かれるので、見た目で真ん中になるよう 4.5（札の高さの約1%）下げる）
      // vcenter：3行の取り札の文字を、5文字の行が札の天地の真ん中に来るよう下げる（歌番号の正方形はそのまま。札流し）
      const vShift = vcenter ? (H - cell * 5) / 2 - (M + 13) + 2 : 0;   // + 2：Kaisei HarunoUmi の字形が少し上に描かれる分（実測で調整）
      const y0 = center ? H / 2 - pitch * (n - 1) / 2 + 4.5 : M + 13 + cell * 0.5 - fs * (1 - flat) / 2 + vShift;
      list.forEach((chr, ci) => {
        chars += '<span class="ff-ch" style="left:' + x.toFixed(1) + 'px;top:' + (y0 + pitch * ci).toFixed(1) + 'px;font-size:' + fs.toFixed(1)
          + 'px;transform:translate(-50%,-50%) scaleY(' + flat + ')">' + esc(chr) + '</span>';
      });
    });
    let box = '';
    if (number != null && number !== '' && !numOff) {
      const num = String(number);
      const numFont = num.length > 2 ? nb.font * 0.74 : nb.font;
      // 3D版は枠の線（PC 1.8・スマホ 2.2）を四角の辺の上に描く（半分外・半分内）ので、線の太さの半分だけ外へ広げる
      const lw = nb.line, x0 = M + NUM.gap - lw / 2, y0 = H - M - NUM.gap - nb.size - lw / 2, sz = nb.size + lw;
      box = '<span class="ff-num" style="left:' + x0 + 'px;top:' + y0 + 'px;width:' + sz + 'px;height:' + sz
        + 'px;border-width:' + lw + 'px;font-size:' + numFont.toFixed(1) + 'px">' + esc(num) + '</span>';
    }
    return '<div class="ff-face"><div class="ff-paper"></div>' + chars + box + '</div>';
  }

  function fit(root) {
    if (!root) return;
    root.querySelectorAll('.ff-face').forEach(face => {
      const w = face.parentElement ? face.parentElement.clientWidth : 0;
      if (w > 0) face.style.transform = 'scale(' + (w / W).toFixed(4) + ')';
    });
  }

  function observe(root) {
    if (!root) return;
    fit(root);
    if (window.ResizeObserver) new ResizeObserver(() => fit(root)).observe(root);
    else window.addEventListener('resize', () => fit(root));
  }

  // すでにある札（.karuta_card）の文字の要素 host に札の表を描く（札流し hudanagashi-*.html が使う）。
  // 札に .ff-card、host に .ff-host（札いっぱいに広げる。css/fuda-face.css）を付け、札の幅に縮める。札の大きさが変わったら縮め直す
  function render(host, torihuda, opts) {
    if (!host) return;
    const card = host.closest('.karuta_card') || host.parentElement;
    card.classList.add('ff-card');
    host.classList.add('ff-host');
    host.innerHTML = html(torihuda, opts);
    fit(card);
    if (!card.dataset.ffObserved) { card.dataset.ffObserved = '1'; observe(card); }
  }

  window.FudaFace = { html, fit, observe, render, W, H };
})();
