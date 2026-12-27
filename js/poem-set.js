/* 共通部品：出題する20首を選ぶ画面。どのゲーム・どの場面からも同じ画面を使う（いまは karuta-sheep.html）。
   見た目は css/poem-set.css。苦手札は、ほかのゲームと共通の記録（js/karuta-analysis.js の weakList）を読むだけで、書きかえない。
   const set = poemSet({ scene, title, songs, onChange })
     scene … 場面の名前（英数字）。場面ごとに別の20首を覚える。例 'karuta-sheep'
     title … 画面の見出しに出す場面の名前。例 '羊たちのおやすみ大作戦'
     songs … 歌番号 → { kami: '上の句（かな。句の間は全角スペース）', shimo: '下の句', kimariji } を返す関数
     onChange … 20首が変わったときに呼ぶ
   set.nums … いまの20首（歌番号の配列）、set.open() … 選ぶ画面を開く、set.weakIn() … 20首のうち苦手札の数
   保存（この端末のブラウザだけ）：poem-sets-v1 ＝ { cur: { 場面: [20首] }, prev: { 場面: [前の20首] }, saved: [[20首], …] }。saved はすべての場面で共通 */
const KEY = 'poem-sets-v1', SIZE = 20, MAX_SAVED = 6, ALL = Array.from({ length: 100 }, (_, i) => i + 1);
const FIRST = [1, 2, 3, 5, 7, 9, 10, 13, 17, 24, 33, 35, 50, 57, 66, 77, 81, 94, 99, 100];   // はじめて遊ぶときの20首（よく知られた歌）
const valid = a => Array.isArray(a) && a.length === SIZE && new Set(a).size === SIZE && a.every(n => ALL.includes(n)), obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
function load() { let d; try { d = obj(JSON.parse(localStorage.getItem(KEY))); } catch (e) { d = {}; } return { cur: obj(d.cur), prev: obj(d.prev), saved: Array.isArray(d.saved) ? d.saved.filter(valid).slice(0, MAX_SAVED) : [] }; }
function store(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* 保存できなくても、この画面のあいだは使える */ } }
const weakNums = () => { const k = window.KarutaAnalysis; return k && k.weakList ? k.weakList().map(x => Number(x.n)).filter(n => ALL.includes(n)) : []; };   // 取れなかった割合の高い順
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }, same = (a, b) => a.length === b.length && a.every(n => b.includes(n));
const EN = document.documentElement.lang === 'en', say = (ja, en) => (EN ? en : ja);

export function poemSet({ scene, title, songs, onChange = () => { } }) {
  let nums = (() => { const d = load(); return valid(d.cur[scene]) ? d.cur[scene] : [...FIRST]; })(), dlg = null, sel = new Set(), only = false, back = null;
  const $ = q => dlg.querySelector(q);
  function build() {
    dlg = document.createElement('dialog'); dlg.className = 'ps-dlg'; dlg.setAttribute('aria-labelledby', 'ps-title');
    dlg.innerHTML = `<div class="ps-head"><h2 id="ps-title">${say(`${title}：出題する20首`, `${title}: choose 20 poems`)}</h2><p class="ps-count" role="status"></p></div>
<div class="ps-body"><div class="ps-tools"><button type="button" data-do="weak">${say('苦手札を入れる', 'Add weak cards')}</button><button type="button" data-do="prev">${say('前の20首に戻す', 'Previous 20')}</button><button type="button" data-do="rand">${say('おまかせ', 'Random')}</button><button type="button" data-do="none">${say('全部外す', 'Clear all')}</button></div>
<p class="ps-msg" role="status"></p><div class="ps-saved"></div><label class="ps-only"><input type="checkbox"> ${say('選んだ歌だけ見る', 'Show selected only')}</label><div class="ps-grid"></div></div>
<div class="ps-foot"><button type="button" class="ps-ok"></button><button type="button" class="ps-cancel">${say('やめる', 'Cancel')}</button></div>`;
    document.body.append(dlg);
    $('.ps-grid').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const n = Number(b.dataset.n); if (sel.has(n)) sel.delete(n); else if (sel.size >= SIZE) return msg(say('20首になっています。先に、どれかを外してください。', 'You already have 20. Remove one first.')); else sel.add(n); msg(''); paint(); });
    $('.ps-tools').addEventListener('click', e => { const b = e.target.closest('button'); if (b) tool(b.dataset.do); });
    $('.ps-saved').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = load(), i = Number(b.dataset.i);
      if (b.dataset.do === 'keep') { const a = [...sel].sort((x, y) => x - y); if (!valid(a)) return; if (d.saved.some(q => same(q, a))) msg(say('この20首は、もう保存してあります。', 'These 20 are already saved.')); else { d.saved.push(a); store(d); msg(say(`保存${d.saved.length}に入れました。`, `Saved as set ${d.saved.length}.`)); } }
      else if (b.dataset.do === 'use') { sel = new Set(d.saved[i]); msg(say(`保存${i + 1}の20首にしました。`, `Loaded set ${i + 1}.`)); } else if (b.dataset.do === 'del') { d.saved.splice(i, 1); store(d); msg(say('保存した組を1つ消しました。', 'Removed one saved set.')); } paint(); });
    $('.ps-only input').addEventListener('change', e => { only = e.target.checked; paint(); });
    $('.ps-ok').addEventListener('click', () => { const a = [...sel].sort((x, y) => x - y); if (!valid(a)) return; if (!same(a, nums)) { const d = load(); d.prev[scene] = nums; d.cur[scene] = a; store(d); nums = a; onChange(); } dlg.close(); });
    $('.ps-cancel').addEventListener('click', () => dlg.close()); dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); dlg.addEventListener('close', () => { document.documentElement.style.overflow = document.querySelector('dialog[open]') ? 'hidden' : ''; if (back) back.focus({ preventScroll: true }); });
  }
  const msg = t => { $('.ps-msg').textContent = t; };
  function tool(k) {
    if (k === 'none') { sel.clear(); msg(''); }
    else if (k === 'prev') { const p = load().prev[scene]; if (!valid(p)) return msg(say('前に選んだ20首は、まだありません。', 'There is no previous set yet.')); sel = new Set(p); msg(say('前の20首に戻しました。', 'Back to the previous 20.')); }
    else if (k === 'weak') { const w = weakNums().slice(0, SIZE); if (!w.length) return msg(say('苦手札はまだありません。同じ歌が3回以上出ると、取れなかった歌が苦手札になります。', 'No weak cards yet. A poem becomes one after it comes up 3 or more times and you keep missing it.')); const rest = [...sel].filter(n => !w.includes(n)); sel = new Set([...w, ...rest].slice(0, SIZE)); msg(say(`苦手札を${w.length}首入れました。`, `Added ${w.length} weak cards.`)); }
    else { const w = weakNums(), now = [...sel]; sel = new Set([...shuffle(ALL.filter(n => !w.includes(n) && !now.includes(n))), ...shuffle(now)].slice(0, Math.max(0, SIZE - Math.min(w.length, 10)))); w.slice(0, 10).forEach(n => sel.add(n)); msg(say(w.length ? `苦手札${Math.min(10, w.length)}首と、ほかの歌を選びました。` : '20首を選びました。', w.length ? `Picked ${Math.min(10, w.length)} weak cards and others.` : 'Picked 20 poems.')); }
    paint();
  }
  function paint() {
    const w = weakNums(), d = load(), left = SIZE - sel.size; $('.ps-count').innerHTML = `<b>${sel.size}</b>/${SIZE}${say('首', '')}`; $('.ps-count').classList.toggle('full', !left);
    const ok = $('.ps-ok'); ok.disabled = !!left; ok.textContent = left ? say(`あと${left}首選ぶ`, `${left} more to choose`) : say('この20首に決める', 'Use these 20');
    $('.ps-saved').innerHTML = d.saved.map((_, i) => `<span><button type="button" data-do="use" data-i="${i}">${say('保存', 'Set ')}${i + 1}</button><button type="button" data-do="del" data-i="${i}" aria-label="${say(`保存${i + 1}を消す`, `Remove set ${i + 1}`)}">×</button></span>`).join('') + (d.saved.length < MAX_SAVED ? `<button type="button" data-do="keep"${left ? ' disabled' : ''}>＋ ${say('この20首を保存', 'Save these 20')}</button>` : '');
    const g = $('.ps-grid'); if (!g.firstChild) g.innerHTML = ALL.map(n => { const s = songs(n), k = [...s.kimariji].length; let r = k, h = ''; for (const c of s.kami.split('　')[0] + '　' + s.kami.split('　')[1]) h += c !== '　' && r-- > 0 ? `<em>${c}</em>` : c; return `<button type="button" data-n="${n}"><i>${n}</i><span lang="ja"><b>${h}</b><small>${s.shimo}</small></span></button>`; }).join('');
    g.querySelectorAll('button').forEach(b => { const n = Number(b.dataset.n), on = sel.has(n); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.classList.toggle('weak', w.includes(n)); b.hidden = only && !on; });
  }
  return { get nums() { return nums; }, weakIn: () => { const w = weakNums(); return nums.filter(n => w.includes(n)).length; }, open() { if (!dlg) build(); back = document.activeElement; sel = new Set(nums); only = false; $('.ps-only input').checked = false; msg(''); paint(); document.documentElement.style.overflow = 'hidden'; dlg.showModal(); $('.ps-body').scrollTop = 0; } };
}
