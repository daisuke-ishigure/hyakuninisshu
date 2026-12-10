/* 札に歌番号を表示 あり／なし（ゲームページ共通の設定）

   ゲーム中の札の左下に出す歌番号を、出すか出さないか選ぶ。
     初期値：表示範囲が広い（幅 768px 以上。PC など）なら「あり」、狭い（スマホなど）なら「なし」。
     ページを開いたときは毎回この初期値から始める（前に選んだ設定は覚えておかない）。幅はページを開いたときに1回だけ見る。
   結果画面・振り返りの札の歌番号は、この設定にかかわらずいつも出す。

   使い方：ページの <head> でこのファイルと css/card-number.css を読み込み、設定欄に
       <button type="button" class="card-number-btn" data-num="on">あり</button>
       <button type="button" class="card-number-btn" data-num="off">なし</button>
     を置く。「なし」の間は <html> に no-card-num が付き、css/card-number.css がゲーム中の札の歌番号を隠す。
     karuta-taisen.html・_en は css を読み込まず、CardNumber.on() を見て札と3D版（?num=0）に反映する。
     karuta-taisen-pro.html・_en はチェックボックスの初期値に CardNumber.defaultOn だけを使う（js/karuta-taisen-pro-shared.js）。

   「なし」のときは、歌番号の場所の分だけ札の文字を大きくする（js/fuda-face.js・js/kimariji-hanabi.js・js/kimariji-yumiya.js。3D版も同じ）。

   CardNumber.on()       … いま「あり」か（切り替えると document に cardnumberchange イベントが出る）
   CardNumber.refresh()  … ボタンの選択の見た目を今の設定に合わせる（設定欄を js で作り直したあとに呼ぶ）
   CardNumber.keep()     … ページを読み込み直す「もう一度」の直前に呼ぶと、次の1回だけ今の設定を引きつぐ */
(() => {
  'use strict';
  const KEEP_KEY = 'card_number_keep';
  const defaultOn = window.matchMedia('(min-width: 768px)').matches;
  let on = defaultOn;
  try {
    const kept = sessionStorage.getItem(KEEP_KEY);
    if (kept) { on = kept === 'on'; sessionStorage.removeItem(KEEP_KEY); }
  } catch (e) { }

  function refresh() {
    document.documentElement.classList.toggle('no-card-num', !on);
    document.querySelectorAll('.card-number-btn').forEach(b => {
      const sel = (b.dataset.num === 'on') === on;
      b.classList.toggle('selected', sel);
      b.setAttribute('aria-pressed', String(sel));
    });
  }

  document.addEventListener('click', e => {
    const btn = e.target.closest && e.target.closest('.card-number-btn');
    if (!btn) return;
    on = btn.dataset.num === 'on';
    refresh();
    document.dispatchEvent(new Event('cardnumberchange'));   // すでに出ている札を描き直すゲーム（かるたゲーム）用
  });

  refresh();
  document.addEventListener('DOMContentLoaded', refresh);

  window.CardNumber = {
    defaultOn,
    on: () => on,
    refresh,
    keep() { try { sessionStorage.setItem(KEEP_KEY, on ? 'on' : 'off'); } catch (e) { } },
  };
})();
