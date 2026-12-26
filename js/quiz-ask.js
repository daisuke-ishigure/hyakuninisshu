/* 3Dゲーム共通：出題のモード（最初の画面の「出題のモード」。opt.voice に入る）
     'on'  … ふつう：問題の札を出して、歌も読み上げる
     'ear' … 音のみ：問題の札は出さず、読み上げだけ。答えの札を大きくする
     'off' … 音なし：読み上げず、白い帯に上の句を横書き1行で1文字ずつ出す（karuta-taisen.html と同じ、0.12秒に1文字）。その下に答えの札
   音のみでも、音を切っているとき・声を読み込めなかったときは、問題がわからなくなるので白い帯を出す。
   見た目は css/quiz-ask.css。使うのは、ベースボール・ラグビー・バスケットボール・ボウリング・ドラコン・フィギュア・スノーボード・ドラゴンボート・綱引き。
   const quizAsk = askMode({ quiz, body, opt, heard, now, layout, song, rev, slim })
     quiz … 出題パネルの id、body … 札をならべる要素の class、heard() … 音が出るか、now() … ゲームの時計（ミリ秒）、song(n) … 歌のデータ、rev() … 下の句が問題か、slim … 横向きのスマホで、下の文の場所も札に使う（答えたあとの文は札の下の端に重ねる）。null なら、余白を札に回さない
   quizAsk.show(n)／full()／lost(n)／muted() … 問題を出した／答えた（帯の文字を全部出す）／声を読み込めなかった／音を切った
   quizAsk.card（問題の札を出すなら 1、出さないなら 0）・h（帯の高さ）・cap(v)（札の高さの上限）… 各ゲームの layout() が使う
   quizAsk.pick(key) … 最初の画面で設定を変えたとき、かみ合わない設定を直す */
const STEP = 120;
export function askMode({ quiz, body, opt, heard, now, layout, song, rev, slim = false }) {
  const el = document.getElementById(quiz); let mode = 'card', band = null, cur = null, lost = 0;
  const want = () => (opt.voice === 'off' ? 'band' : opt.voice === 'ear' ? (heard() && !(cur && lost === cur.n) ? 'ear' : 'band') : 'card');
  function apply() {
    const m = want(); if (m === mode) return false;
    mode = m; el.classList.toggle('ask-ear', m === 'ear'); el.classList.toggle('ask-band', m === 'band'); layout(); return true;
  }
  function draw(k) {   // はじめの k 文字を出す。設定「決まり字を赤くする」がオンなら、決まり字は赤
    let red = opt.kmr === 'on' && !cur.rev ? cur.red : 0, h = '';
    cur.cs.slice(0, k).forEach(c => { if (c !== '　' && red > 0) { red--; h += `<b>${c}</b>`; } else h += c; });
    band.innerHTML = h; cur.k = k;
  }
  function tick(c) {
    if (cur !== c || c.done) return;
    const k = Math.min(c.cs.length, Math.floor((now() - c.t0) / STEP)); if (k > c.k) draw(k);
    if (k < c.cs.length) requestAnimationFrame(() => tick(c)); else c.done = true;
  }
  function full() { if (!cur || cur.done) return; cur.done = true; if (mode === 'band') draw(cur.cs.length); }
  function start(all) {
    if (mode !== 'band') return;
    if (!band) { band = document.createElement('p'); band.className = 'ask-line'; band.lang = 'ja'; el.querySelector(`.${body}`).appendChild(band); }
    // 1行におさまるいちばん大きな文字（上限は 24px）
    const w = band.clientWidth - 12; band.style.fontSize = `${Math.min(24, Math.max(11, w / (cur.cs.length * 1.08))).toFixed(1)}px`;
    band.innerHTML = ''; cur.k = 0; if (all) { cur.done = true; draw(cur.cs.length); } else { cur.done = false; cur.t0 = now(); tick(cur); }
  }
  return {
    show(n) {
      const s = song(n), r = rev(), ls = s.yomihuda.split(/<br\s*\/?>/i).map(l => l.replace(/<[^>]+>/g, '').trim());
      cur = { n, rev: r, cs: [...(r ? ls.slice(3) : ls.slice(0, 3)).join('　')], red: [...(s.kimariji || '')].length, k: 0, done: true, t0: 0 }; lost = 0;
      apply(); start(false);
    },
    full,
    lost(n) { if (!cur || cur.n !== n || opt.voice !== 'ear') return; lost = n; if (apply()) start(false); },
    muted() { if (cur && apply()) start(true); },
    pick(key) {
      const snd = 'sound' in opt ? 'sound' : 'vol', on = opt[snd] !== 'off';
      if (key === 'voice') {
        if (opt.voice === 'off') opt[snd] = 'off'; else if (!on) opt[snd] = snd === 'vol' ? 'mid' : 'on';
        if (opt.voice !== 'on' && 'dir' in opt) opt.dir = 'kami';   // 音のみ・音なしは、上の句 → 取り札
      } else if (key === 'dir' && opt.dir === 'shimo' && opt.voice !== 'on') { opt.voice = 'on'; if (!on) opt[snd] = snd === 'vol' ? 'mid' : 'on'; }
      else if (key === snd && !on && opt.voice === 'ear') opt.voice = 'off';
    },
    get mode() { return mode; }, get card() { return mode === 'card' ? 1 : 0; }, get h() {
      if (mode === 'card') return 0; const low = innerWidth > innerHeight && innerHeight < 560;   // 横向きのスマホは、帯を細くし、問題の札の見出しの分も札に使う
      return (mode === 'band' ? (low && slim != null ? 34 : 44) : 0) - (low ? (slim == null ? 0 : slim ? 38 : 14) : 0);
    }, cap: v => (mode === 'card' ? v : 340),
  };
}
