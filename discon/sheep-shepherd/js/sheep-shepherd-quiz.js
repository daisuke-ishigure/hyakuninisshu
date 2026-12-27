/* 百人一首 シープ・シェパードの出題パネル。札の並び・大きさは、ほかの3Dゲーム（js/karuta-basketball.js の layout）と同じ：問題の札が右、答えの札3枚が左に横1列。
   答える時間の制限はない（羊も犬も止まって待つ）。速く正解すると大技が長く続く。
   const quiz = createQuiz({ opt, sound, relayout })
     quiz.ready … 歌の読み込み（Promise）、quiz.ask(出す20首, 見出し) → { n, ok, time }、quiz.cancel() … とちゅうでやめる、quiz.flush() … 答えの結果を苦手札の記録へ送る */
import { askMode } from './quiz-ask.js?20261226-01';
import { gameVoice } from './game-voice.js?20261226-01';
const $ = id => document.getElementById(id), shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const FAST = 5;   // この秒数より速ければ「速い！」

export function createQuiz({ opt, sound, relayout }) {
  let S = null, asking = null, deck = [], deckKey = '', soon = [], took = [], lost = [], height = 0;
  const rev = () => opt.dir === 'shimo', lines = n => S[n].yomihuda.split('<br>'), kami = n => lines(n).slice(0, 3), shimo = n => lines(n).slice(3), longest = l => Math.max(...l.map(x => [...x].length));
  const red = (n, on) => { let k = on ? [...S[n].kimariji].length : 0; return kami(n).map(l => { const c = [...l], m = Math.min(k, c.length); k -= m; return m ? `<span class="ss-kmr">${c.slice(0, m).join('')}</span>${c.slice(m).join('')}` : l; }); };
  const tori = (p, n) => { if (window.FudaFace) window.FudaFace.render(p, S[n].torihuda, { vcenter: true, big: true }); else p.innerHTML = S[n].torihuda; };
  const plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
  const ready = fetch('js/hyakunin.json?20261212-01').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => { S = {}; Object.values(d).forEach(s => { S[s.number] = { n: Number(s.number), yomihuda: s.yomihuda, torihuda: s.torihuda, kimariji: s.kimariji || '', name: plain(s.name) }; }); });
  const askm = askMode({ quiz: 'ss-quiz', body: 'ss-qbody', opt, heard: () => !!sound.ctx() && opt.vol !== 'off', now: () => performance.now(), layout: () => layout(), song: n => S[n], rev, slim: null });
  const yomi = gameVoice({ ask: askm, ctx: sound.ctx, out: sound.out, on: () => sound.on() && opt.voice !== 'off' });

  /* 出す順：20首がひと回りするまで同じ歌は出ない。まちがえた歌は、2問あとにもう一度 */
  function next(set) {
    const key = set.join(); if (key !== deckKey) { deckKey = key; deck = []; soon = []; } soon.forEach(q => { q.in--; }); const i = soon.findIndex(q => q.in <= 0); if (i >= 0) return soon.splice(i, 1)[0].n;
    if (!deck.length) deck = shuffle([...set]); return deck.pop();
  }
  const others = (n, set) => { const h = x => (rev() ? lines(x)[0][0] : lines(x)[3].slice(0, 3)), o = shuffle(set.filter(x => x !== n)), a = o.filter(x => h(x) !== h(n)); return shuffle([n, ...[...a, ...o.filter(x => !a.includes(x))].slice(0, 2)]); };

  function layout() {   // 札をできるだけ大きく。縦長は下、横長は右
    const sec = $('game-section'), w = sec.clientWidth, h = sec.clientHeight, q = $('ss-quiz'), top = $('ss-top').offsetHeight + 12; if (!w || !h) return; const side = w / h > 1.12 && w >= 520, low = h < 520, ex = askm.h + (low ? 112 : 128), pw = side ? Math.round(Math.min(720, Math.max(380, w * (low ? .64 : .56)))) : w, gap = side ? (low ? 4 : 8) : 3;
    const iw = pw - (side ? 28 : 12) - gap * 4, qh = Math.floor(Math.max(80, Math.min(iw / (askm.card * .7 + 3 * 312 / 438), (side ? h - top - 12 : h * .6) - ex, askm.cap(270))));
    q.classList.toggle('side', side); q.classList.toggle('low', low); height = side ? 0 : Math.round(qh + ex); const st = sec.style; st.setProperty('--qh', `${qh}px`); st.setProperty('--cw', `${Math.floor(qh * 312 / 438)}px`); st.setProperty('--gap', `${gap}px`); st.setProperty('--pw', `${pw}px`); st.setProperty('--ph', `${qh + ex}px`); window.FudaFace?.fit($('ss-choices')); window.FudaFace?.fit($('ss-question'));
  }
  function show(n, set, title) {
    $('ss-role').innerHTML = title; const q = $('ss-question'), r = rev(); q.classList.toggle('shimo', r); q.querySelector('.ss-qfuda')?.remove(); $('ss-kami').innerHTML = r ? '' : red(n, opt.kmr === 'on').join('<br>'); q.style.setProperty('--n', longest(kami(n)));
    if (r) { const f = document.createElement('div'); f.className = 'karuta_card ss-qfuda'; f.innerHTML = '<p lang="ja"></p>'; q.prepend(f); tori(f.firstChild, n); } q.classList.remove('empty', 'pop'); void q.offsetWidth; q.classList.add('pop'); q.querySelector('.tag').textContent = r ? '下の句' : '上の句';
    const box = $('ss-choices'); box.innerHTML = ''; others(n, set).forEach((x, i) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.n = x; b.innerHTML = '<p lang="ja"></p>'; b.setAttribute('aria-label', `${i + 1}：${(r ? kami(x) : shimo(x)).join('　')}`); if (r) { b.className = 'ss-choice ss-ckami'; b.style.setProperty('--n', longest(kami(x))); b.firstChild.innerHTML = red(x, opt.kmr === 'on').join('<br>'); } else { b.className = 'ss-choice karuta_card'; tori(b.firstChild, x); } b.addEventListener('click', () => answer(x)); box.append(b); });
    $('ss-msg').innerHTML = `<span>${opt.voice === 'ear' ? '歌を聞いて、' : ''}続きの札を選ぼう</span>`; $('ss-qnext').hidden = true; $('ss-quiz').classList.remove('away', 'missed'); layout(); relayout(); yomi.read(n, r);
  }
  function answer(x) {
    const a = asking; if (!a || a.done) return; a.done = true; yomi.stop(); const ok = x === a.n, time = (performance.now() - a.t0) / 1000; (ok ? took : lost).push(a.n); if (!ok) soon.push({ n: a.n, in: 2 });
    $('ss-choices').querySelectorAll('.ss-choice').forEach(b => { const n = Number(b.dataset.n); b.disabled = true; if (n === a.n) { b.classList.add(ok ? 'ok' : 'answer'); if (ok) b.insertAdjacentHTML('beforeend', '<span class="ss-stamp">正解</span>'); } else b.classList.add(n === x ? 'ng' : 'dim'); }); sound.play(ok ? 'ok' : 'ng');
    const res = { n: a.n, ok, time, fast: ok && time < FAST };
    if (ok) { $('ss-msg').innerHTML = `<b class="ok">○ 正解！${res.fast ? ' 速い！大技が長く続くよ' : ''}</b>`; setTimeout(() => finish(res, a), 750); }
    else { $('ss-quiz').classList.add('missed'); $('ss-msg').innerHTML = `<span class="ss-ans"><b class="ng">正解は、光っている札</b><span lang="ja">${red(a.n, true).join(' ')}<br>${shimo(a.n).join(' ')}</span></span>`; const b = $('ss-qnext'); b.hidden = false; b.onclick = () => finish(res, a); b.focus({ preventScroll: true }); }
  }
  function finish(r, a) { if (!a || asking !== a) return; asking = null; $('ss-quiz').classList.add('away'); height = 0; relayout(); a.res(r); }
  return {
    ready, layout, pick: askm.pick, muted: askm.muted, get songs() { return S; }, get height() { return height; }, get open() { return !!asking; }, get answer() { return asking?.n; }, answerBy: answer,
    line: n => ({ kami: kami(n).join('　'), shimo: shimo(n).join('　'), kimariji: S[n].kimariji, name: S[n].name }), missed: () => [...new Set(lost)],
    ask(set, title) { return new Promise(res => { const n = next(set); asking = { n, res, t0: performance.now(), done: false }; show(n, set, title); }); },
    cancel() { yomi.stop(); finish(null, asking); $('ss-quiz').classList.add('away'); },
    flush() { if (took.length || lost.length) window.KarutaAnalysis?.record({ took, lost }); took = []; lost = []; },
  };
}
