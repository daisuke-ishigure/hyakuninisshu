/* 共通部品：始める前に、出題する歌を見て覚える画面。20首を選ぶ画面 js/poem-set.js と組で使う（いまは karuta-sheep.html）。
   札の並びはゲームと同じ（問題の札が右、答えの札が左）。「答えの札を隠す」にすると、隠れた札をタップしてめくり、答え合わせができる。見た目は css/poem-study.css。
   const study = poemStudy({ nums, songs, rev, onStart, onChange, hear, hush, canHear })
     nums() … 出題する歌番号の配列、songs(n) → { kami, shimo（句の間は全角スペース）, kimariji, name, torihuda, en（英語版だけ：英訳） }、rev() … 下の句 → 上の句 のとき true
     onStart() … 「覚えたので始める」、onChange() … 「20首を変える」（なければボタンを出さない）
     hear(n, all) … 歌を読み上げる（all が false のときは、答えがわからないように問題の句だけ）、hush() … 止める、canHear() … 音を出せるか
   study.open()、study.refresh() … 20首が変わったときに描き直す
   苦手札の印は、ほかのゲームと共通の記録（js/karuta-analysis.js）を読むだけで、書きかえない。js/fuda-face.js が必要 */
const EN = document.documentElement.lang === 'en', say = (ja, en) => (EN ? en : ja);

export function poemStudy({ nums, songs, rev = () => false, onStart, onChange = null, hear = null, hush = () => { }, canHear = () => false }) {
  let dlg = null, hide = false; const $ = q => dlg.querySelector(q);
  const red = s => { let k = [...s.kimariji].length; return s.kami.split('　').map(l => { const c = [...l], m = Math.min(k, c.length); k -= m; return m ? `<em>${c.slice(0, m).join('')}</em>${c.slice(m).join('')}` : l; }); };
  function build() {
    dlg = document.createElement('dialog'); dlg.className = 'pt-dlg'; dlg.setAttribute('aria-labelledby', 'pt-title');
    dlg.innerHTML = `<h2 id="pt-title"></h2><div class="pt-tools"><button type="button" data-do="hide" aria-pressed="false"></button>${onChange ? `<button type="button" data-do="change">${say('20首を変える', 'Change poems')}</button>` : ''}</div>
<div class="pt-body" tabindex="0"><p class="pt-note" role="status"></p><p class="pt-weak"></p><div class="pt-grid"></div></div>
<div class="pt-foot"><button type="button" class="pt-go">${say('覚えたので始める', 'I’m ready, start!')}</button><button type="button" class="pt-close">${say('閉じる', 'Close')}</button></div>`;
    document.body.append(dlg);
    $('.pt-tools').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; hush(); if (b.dataset.do === 'hide') { hide = !hide; $('.pt-grid').querySelectorAll('.pt-ans').forEach(a => cover(a, hide)); paint(); } else onChange(); });
    $('.pt-grid').addEventListener('click', e => { const a = e.target.closest('.pt-ans'), h = e.target.closest('.pt-hear'); if (a && hide) cover(a, !a.classList.contains('hid')); else if (h) { const c = h.closest('.pt-card'); hear(Number(c.dataset.n), !c.classList.contains('hid')); } });
    $('.pt-go').addEventListener('click', () => { dlg.close(); onStart(); }); $('.pt-close').addEventListener('click', () => dlg.close()); dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => { hush(); document.documentElement.style.overflow = ''; }); window.FudaFace?.observe($('.pt-grid'));
  }
  /* 答えの札を隠す・めくる。隠している間は、下の歌の文も見せない */
  function cover(a, on) { const c = a.closest('.pt-card'); a.classList.toggle('hid', on); c.classList.toggle('hid', on); a.disabled = !hide; const s = songs(Number(c.dataset.n)); a.setAttribute('aria-label', on ? say('隠した札をめくる', 'Reveal the answer card') : rev() ? s.kami : s.shimo); }
  function paint() {
    const b = $('[data-do="hide"]'); b.textContent = hide ? say('答えの札を全部見せる', 'Show all answers') : say('答えの札を隠す', 'Hide the answers'); b.setAttribute('aria-pressed', hide);
    $('.pt-note').textContent = hide ? say('答えを思い出してから、「？」の札をタップしよう', 'Think of the answer, then tap the “?” card.') : rev() ? say('右の札（下の句）を見て、左の札（上の句）を覚えよう', 'See the right card (lower verse) and learn the left card (upper verse).') : say('右の札（上の句）を見て、左の札（下の句）を覚えよう', 'See the right card (upper verse) and learn the left card (lower verse).');
  }
  function refresh() {
    if (!dlg) return; hush(); const list = [...nums()].sort((a, b) => a - b), ka = window.KarutaAnalysis, weak = new Map((ka?.weakList?.() || []).map(x => [Number(x.n), x])), note = ka?.weakText?.(EN ? 'en' : 'ja').note, nw = list.filter(n => weak.has(n)).length, r = rev(), sound = !!hear && canHear();
    $('#pt-title').textContent = say(`出題される${list.length}首を見て覚えよう`, `Study the ${list.length} poems`); $('.pt-weak').textContent = nw ? say(`このうち${nw}首が、あなたの苦手札です（オレンジの枠）。`, `${nw} of these are your weak cards (orange frame).`) : '';
    $('.pt-grid').innerHTML = list.map(n => {
      const s = songs(n), k = red(s), w = weak.get(n), len = Math.max(...s.kami.split('　').map(l => [...l].length)), kami = `<span class="pt-kami" style="--n:${len}" lang="ja"><span>${k.join('<br>')}</span></span>`, tori = '<span class="karuta_card pt-tori" lang="ja"><span class="pt-host"></span></span>';
      return `<div class="pt-card${w ? ' weak' : ''}" data-n="${n}"><p class="pt-head"><a href="${n}${EN ? '_en' : ''}.html" target="_blank" rel="noopener">${say(`${n}番　${s.name}`, `No. ${n}, ${s.name}`)}</a>${sound ? `<button type="button" class="pt-hear" aria-label="${say(`${n}番の歌を聞く`, `Listen to No. ${n}`)}">♪ ${say('聞く', 'Listen')}</button>` : ''}</p>${w ? `<p class="pt-tag"><b>${say('苦手札', 'Weak card')}</b>${note ? note(w.ok, w.recent) : ''}</p>` : ''}
<div class="pt-pair"><button type="button" class="pt-ans">${r ? kami : tori}<i aria-hidden="true">？</i></button><div class="pt-ask">${r ? tori : kami}</div></div><p class="pt-uta" lang="ja">${[k, s.shimo.split('　')].map(l => `<span>${l.map(x => `<span>${x}</span>`).join(' ')}</span>`).join(' ')}</p>${EN && s.en ? `<p class="pt-en">${s.en}</p>` : ''}</div>`;
    }).join('');
    $('.pt-grid').querySelectorAll('.pt-host').forEach(h => { const s = songs(Number(h.closest('.pt-card').dataset.n)); if (window.FudaFace) window.FudaFace.render(h, s.torihuda, { vcenter: true, big: true }); else h.innerHTML = s.torihuda; });
    $('.pt-grid').querySelectorAll('.pt-ans').forEach(a => cover(a, hide)); paint(); window.FudaFace?.fit($('.pt-grid')); $('.pt-body').scrollTop = 0;
  }
  return { refresh() { if (dlg?.open) refresh(); }, open() { if (!dlg) build(); hide = false; document.documentElement.style.overflow = 'hidden'; dlg.showModal(); refresh(); $('.pt-body').focus({ preventScroll: true }); } };
}
