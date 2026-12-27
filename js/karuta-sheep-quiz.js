/* 羊たちのおやすみ大作戦の出題パネル。札の並び・大きさは、ほかの3Dゲームと同じ：問題の札が右、答えの札3枚が左に横1列。
   パネルは出したまま（正解・不正解のあと、上の3Dの様子を見せてから次の問題に替わる）。
   const quiz = createQuiz({ opt, sound, relayout, onTime })
     quiz.ready … 歌の読み込み（Promise）
     quiz.ask(出す20首, 見出し, 秒数) → { n, ok, late, time, next }。next は「次へ」が押されたら終わる Promise（正解ならすぐ終わる）
     quiz.tick(dt) … 残り時間を進める（ゲームの時計。止めているあいだは呼ばない）、quiz.hide()／cancel()、quiz.flush() … 結果を苦手札の記録へ送る */
import { askMode } from './quiz-ask.js?20261226-01';
import { gameVoice } from './game-voice.js?20261226-01';
const EN = document.documentElement.lang === 'en', say = (ja, en) => (EN ? en : ja);
const $ = id => document.getElementById(id), shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function createQuiz({ opt, sound, relayout, onTime = () => { } }) {
  let S = null, asking = null, goOn = null, shown = false, deck = [], deckKey = '', soon = [], took = [], lost = [], height = 0;
  const rev = () => opt.dir === 'shimo', lines = n => S[n].yomihuda.split('<br>'), kami = n => lines(n).slice(0, 3), shimo = n => lines(n).slice(3), longest = l => Math.max(...l.map(x => [...x].length));
  const red = (n, on) => { let k = on ? [...S[n].kimariji].length : 0; return kami(n).map(l => { const c = [...l], m = Math.min(k, c.length); k -= m; return m ? `<span class="hy-kmr">${c.slice(0, m).join('')}</span>${c.slice(m).join('')}` : l; }); };
  const tori = (p, n) => { if (window.FudaFace) window.FudaFace.render(p, S[n].torihuda, { vcenter: true, big: true }); else p.innerHTML = S[n].torihuda; };
  const plain = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '');
  const ready = fetch('js/hyakunin.json?20261212-01').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => { S = {}; Object.values(d).forEach(s => { S[s.number] = { n: Number(s.number), yomihuda: s.yomihuda, torihuda: s.torihuda, kimariji: s.kimariji || '', name: EN ? s.name_en : plain(s.name), en: s.modern_en || '' }; }); });
  const askm = askMode({ quiz: 'hy-quiz', body: 'hy-qbody', opt, heard: () => !!sound.ctx() && opt.vol !== 'off', now: () => performance.now(), layout: () => layout(), song: n => S[n], rev, slim: null });
  const yomi = gameVoice({ ask: askm, ctx: sound.ctx, out: sound.out, on: () => sound.on() && opt.voice !== 'off' });

  /* 出す順：20首がひと回りするまで同じ歌は出ない。まちがえた歌は、2問あとにもう一度 */
  function next(set) {
    const key = set.join(); if (key !== deckKey) { deckKey = key; deck = []; soon = []; } soon.forEach(q => { q.in--; }); const i = soon.findIndex(q => q.in <= 0); if (i >= 0) return soon.splice(i, 1)[0].n;
    if (!deck.length) deck = shuffle([...set]); return deck.pop();
  }
  const others = (n, set) => { const h = x => (rev() ? lines(x)[0][0] : lines(x)[3].slice(0, 3)), o = shuffle(set.filter(x => x !== n)), a = o.filter(x => h(x) !== h(n)); return shuffle([n, ...[...a, ...o.filter(x => !a.includes(x))].slice(0, 2)]); };

  function layout() {   // 札をできるだけ大きく。縦長は下、横長は右
    const sec = $('game-section'), w = sec.clientWidth, h = sec.clientHeight, q = $('hy-quiz'), top = $('hy-top').offsetHeight + 12; if (!w || !h) return; const side = w / h > 1.12 && w >= 520, low = h < 520, ex = askm.h + (low ? 112 : 128), pw = side ? Math.round(Math.min(720, Math.max(380, w * (low ? .64 : .56)))) : w, gap = side ? (low ? 4 : 8) : 3;
    const iw = pw - (side ? 28 : 12) - gap * 4, qh = Math.floor(Math.max(80, Math.min(iw / (askm.card * .7 + 3 * 312 / 438), (side ? h - top - 12 : h * .6) - ex, askm.cap(270))));
    q.classList.toggle('side', side); q.classList.toggle('low', low); height = side ? 0 : Math.round(qh + ex); const st = sec.style; st.setProperty('--qh', `${qh}px`); st.setProperty('--cw', `${Math.floor(qh * 312 / 438)}px`); st.setProperty('--gap', `${gap}px`); st.setProperty('--pw', `${pw}px`); st.setProperty('--ph', `${qh + ex}px`); window.FudaFace?.fit($('hy-choices')); window.FudaFace?.fit($('hy-question'));
  }
  function show(n, set, title) {
    shown = true; $('hy-notice').hidden = true;
    $('hy-role').innerHTML = title; const q = $('hy-question'), r = rev(); q.classList.toggle('shimo', r); q.querySelector('.hy-qfuda')?.remove(); $('hy-kami').innerHTML = r ? '' : red(n, opt.kmr === 'on').join('<br>'); q.style.setProperty('--n', longest(kami(n)));
    if (r) { const f = document.createElement('div'); f.className = 'karuta_card hy-qfuda'; f.innerHTML = '<p lang="ja"></p>'; q.prepend(f); tori(f.firstChild, n); } q.classList.remove('empty', 'pop'); void q.offsetWidth; q.classList.add('pop'); q.querySelector('.tag').textContent = r ? say('下の句', 'Lower') : say('上の句', 'Upper');
    const box = $('hy-choices'); box.innerHTML = ''; others(n, set).forEach((x, i) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.n = x; b.innerHTML = '<p lang="ja"></p>'; b.setAttribute('aria-label', `${i + 1}: ${(r ? kami(x) : shimo(x)).join('　')}`); if (r) { b.className = 'hy-choice hy-ckami'; b.style.setProperty('--n', longest(kami(x))); b.firstChild.innerHTML = red(x, opt.kmr === 'on').join('<br>'); } else { b.className = 'hy-choice karuta_card'; tori(b.firstChild, x); } b.addEventListener('click', () => answer(x)); box.append(b); });
    $('hy-msg').innerHTML = `<span>${say(`${opt.voice === 'ear' ? '歌を聞いて、' : ''}続きの札を選ぼう`, opt.voice === 'ear' ? 'Listen and pick the matching card' : 'Pick the matching card')}</span>`; $('hy-qnext').hidden = true; $('hy-quiz').classList.remove('away', 'missed'); layout(); relayout(); $('hy-bar').style.transform = 'scaleX(1)'; yomi.read(n, r);
  }
  function answer(x) {   // x：選んだ歌番号。null なら時間切れ
    const a = asking; if (!a) return; asking = null; yomi.stop(); const ok = x === a.n, late = x === null; (ok ? took : lost).push(a.n); if (!ok) soon.push({ n: a.n, in: 2 });
    $('hy-choices').querySelectorAll('.hy-choice').forEach(b => { const n = Number(b.dataset.n); b.disabled = true; if (n === a.n) { b.classList.add(ok ? 'ok' : 'answer'); if (ok) b.insertAdjacentHTML('beforeend', `<span class="hy-stamp">${say('正解', 'Right!')}</span>`); } else b.classList.add(n === x ? 'ng' : 'dim'); });
    let next = Promise.resolve(); if (ok) $('hy-msg').innerHTML = `<b class="ok">${say('○ 正解！', '○ Correct!')}</b>`;
    else { $('hy-quiz').classList.add('missed'); $('hy-msg').innerHTML = `<span class="hy-ans"><b class="ng">${say(`${late ? '時間切れ。' : ''}正解は、光っている札`, `${late ? 'Time’s up. ' : ''}It’s the glowing card`)}</b><span lang="ja">${red(a.n, true).join(' ')}<br>${shimo(a.n).join(' ')}</span></span>`; const b = $('hy-qnext'); b.hidden = false; next = new Promise(r => { goOn = r; }); b.onclick = () => { b.hidden = true; goOn?.(); goOn = null; }; b.focus({ preventScroll: true }); }
    a.res({ n: a.n, ok, late, time: Math.min(a.t, a.limit), next });
  }
  /* 札の代わりに、アクシデントの説明を出す（次の問題が出たら消える） */
  function notice(call, how) { const e = $('hy-notice'); e.innerHTML = `<b>${call}</b><span>${how}</span>`; e.hidden = false; }
  function hide() { shown = false; $('hy-notice').hidden = true; height = 0; $('hy-quiz').classList.add('away'); relayout(); }
  return {
    ready, layout, pick: askm.pick, muted: askm.muted, get songs() { return S; }, get height() { return height; }, get shown() { return shown; }, get open() { return !!asking; }, get answer() { return asking?.n; }, answerBy: answer, get mode() { return askm.mode; }, hide, notice,
    line: n => ({ kami: kami(n).join('　'), shimo: shimo(n).join('　'), kimariji: S[n].kimariji, name: S[n].name, en: S[n].en }), missed: () => [...new Set(lost)],
    ask(set, title, limit) { return new Promise(res => { const n = next(set); show(n, set, title); asking = { n, res, t: 0, limit: limit(askm.mode) }; onTime(asking.limit, 1); }); },
    tick(dt) { const a = asking; if (!a) return; a.t += dt; const left = Math.max(0, a.limit - a.t); $('hy-bar').style.transform = `scaleX(${left / a.limit})`; $('hy-bar').classList.toggle('hurry', left < 3); onTime(left, left / a.limit); if (!left) answer(null); },
    cancel() { yomi.stop(); const a = asking; asking = null; a?.res(null); goOn?.(); goOn = null; hide(); },
    flush() { if (took.length || lost.length) window.KarutaAnalysis?.record({ took, lost }); took = []; lost = []; },
  };
}
