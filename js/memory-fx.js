/**
 * 百人一首 神経衰弱（memory.html / memory_en.html）の演出。js/bozumekuri.js・js/bozumekuri_en.js から使う。見た目は css/memory-fx.css。
 * - 札：CSS の 3D（表と裏の2面を rotateY で裏返す）。配る・めくる・ペア成立（跳ねて一回転）・はずれ（揺れて戻る）
 * - 「ペア成立！」の文字が奥から飛び出す。はずれは「惜しい！」が落ちてきて、がくっと傾く。全部そろったら「パーフェクト！」の文字が1字ずつ踊る
 * 文字はページの言語（<html lang>）で日本語・英語を切り替える。
 */
window.MemoryFX = (() => {
    const EN = (document.documentElement.lang || '').toLowerCase().startsWith('en');
    const TXT = EN ? { pair: "It's a Match!", miss: 'So Close!', perfect: 'PERFECT!' } : { pair: 'ペア成立！', miss: '惜しい！', perfect: 'パーフェクト！' };
    const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wait = ms => new Promise(r => setTimeout(r, ms));

    // 札を3Dの2面にする（裏＝札の裏柄、表＝歌）。border は --mc-bd（札の色）
    function build(card, html, borderColor, index) {
        card.classList.add('mc3d', 'mc-deal');
        card.style.setProperty('--mc-bd', borderColor);
        card.style.setProperty('--i', index);
        card.innerHTML = `<div class="mc-inner"><div class="mc-face mc-back"></div><div class="mc-face mc-front"><p>${html}</p></div></div>`;
        card.addEventListener('animationend', e => { if (e.animationName === 'mc-deal') card.classList.remove('mc-deal'); });
    }

    // めくる（up=true で表）。めくる間は少し持ち上がる
    function flip(card, up) {
        card.classList.toggle('is-up', up);
        card.classList.remove('mc-lift'); void card.offsetWidth; card.classList.add('mc-lift');
    }

    // ペア成立：2枚が跳ねて一回転し、金色に光る
    function pair(cards) {
        cards.forEach(c => { c.classList.remove('mc-lift'); c.classList.add('mc-pair'); });
        setTimeout(() => cards.forEach(c => c.classList.remove('mc-pair')), 950);
    }

    // はずれ：揺れて、「惜しい！」
    function miss(cards) {
        banner(cards, true);
        cards.forEach(c => { c.classList.remove('mc-lift', 'mc-miss'); void c.offsetWidth; c.classList.add('mc-miss'); });
        setTimeout(() => cards.forEach(c => c.classList.remove('mc-miss')), 520);
    }

    // 2枚のまん中から紙吹雪（canvas-confetti があるとき）
    function burst(cards, n = 45) {
        if (typeof confetti === 'undefined' || reduced()) return;
        const rs = cards.map(c => c.getBoundingClientRect());
        const x = rs.reduce((s, r) => s + r.left + r.width / 2, 0) / rs.length / innerWidth;
        const y = rs.reduce((s, r) => s + r.top + r.height / 2, 0) / rs.length / innerHeight;
        confetti({ particleCount: n, spread: 75, startVelocity: 32, ticks: 70, zIndex: 1002, origin: { x, y },
            colors: ['#ffd54a', '#ff6f91', '#ffffff', '#c8102e', '#7ad3ff'] });
    }

    // 「ペア成立！」：奥から回りながら飛び出して、上へ消える。miss=true なら「惜しい！」（紙吹雪なし）
    function banner(cards, miss = false) {
        document.querySelectorAll('.mc-banner').forEach(b => b.remove());
        const b = document.createElement('div');
        b.className = miss ? 'mc-banner mc-oshii' : 'mc-banner'; b.setAttribute('aria-live', 'polite');
        b.innerHTML = `<span>${miss ? TXT.miss : TXT.pair}</span>`;
        document.body.appendChild(b);
        if (cards && !miss) burst(cards);
        setTimeout(() => b.remove(), miss ? 1150 : 1300);
    }

    // 「パーフェクト！」：1字ずつ落ちてきて、踊り続ける。ms 後に消えて resolve
    async function perfect(ms = 2800) {
        document.querySelectorAll('.mc-banner').forEach(b => b.remove());
        const o = document.createElement('div');
        o.className = 'mc-perfect'; o.setAttribute('role', 'status');
        o.innerHTML = `<div class="mc-perfect-word" aria-label="${TXT.perfect}">${[...TXT.perfect].map((ch, i) =>
            `<span style="--d:${i}" aria-hidden="true">${ch === ' ' ? '&nbsp;' : ch}</span>`).join('')}</div>`;
        document.body.appendChild(o);
        if (typeof confetti !== 'undefined' && !reduced()) {
            const fire = (x, a) => confetti({ particleCount: 70, angle: a, spread: 60, startVelocity: 55, ticks: 120, zIndex: 1002, origin: { x, y: .75 },
                colors: ['#ffd54a', '#ff6f91', '#ffffff', '#c8102e', '#7ad3ff'] });
            fire(0, 60); fire(1, 120);
            setTimeout(() => { fire(0, 60); fire(1, 120); }, 700);
        }
        await wait(ms);
        o.classList.add('out'); await wait(350);
        o.remove();
    }

    return { build, flip, pair, miss, banner, perfect, wait };
})();
