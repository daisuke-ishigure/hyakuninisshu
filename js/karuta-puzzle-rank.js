/* 百人一首パズルのランキング（遊び方の種類ごと）。ログイン・ニックネーム・順位表・データ削除は、かるたゲームと同じ js/firebase-karuta.js（window.KarutaAuth）をそのまま使う。
   点数は Firestore の users/{uid} に、種類ごとの累積 gameScore_puzzle_slide・_ku・_block・_time（と回数 gameGames_…）として足す。全ゲーム共通の累積（cumulativeScore）には足さない（かるたゲームと同じ）。
   まだ送っていない点は localStorage の karuta-puzzle-rank-wait に控えておく：ログイン前の点・通信できなかった点も、あとで送れる。送る前に控えから抜き、失敗したら戻す（二重に足さない）。
   Firebase の読み込みは、順位表が見える所まで来たときか、送る点があるときだけ（ページの表示を遅くしない） */
import { EN, L } from './karuta-puzzle-text.js?20270102-06';
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-', PARTS = ['app', 'auth', 'firestore', 'database'], KEY = 'karuta-puzzle-rank-wait', MODES = ['slide', 'ku', 'block', 'time'], lang = L('ja', 'en'), $ = id => document.getElementById(id);
const int = v => (Number.isInteger(v) && v > 0 ? v : 0);
function read() { let v = null; try { v = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* 読めないときは空 */ } const o = {}; MODES.forEach(m => { const s = v && v[m]; if (s && int(s.score)) o[m] = { score: int(s.score), ok: int(s.ok), all: Math.max(int(s.all), int(s.ok)) }; }); return o; }
const write = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* 保存できないときは、この場で送れる分だけ */ } };
const put = (m, s) => { const v = read(), a = v[m] || { score: 0, ok: 0, all: 0 }; v[m] = { score: a.score + s.score, ok: a.ok + s.ok, all: a.all + s.all }; write(v); };
const total = () => Object.values(read()).reduce((s, x) => s + x.score, 0);

let NAME = {}, tab = 'slide', loading = null, auth = null, seen = false, sending = null, note = null;
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error(src)); }; document.head.append(s); });
function load() {
  return loading || (loading = (async () => { for (const p of PARTS) if (!(window.firebase && (p === 'app' || window.firebase[p]))) await script(`${SDK}${p}-compat.js`); if (!window.KarutaAuth) await script('js/firebase-karuta.js?20270102-06'); auth = window.KarutaAuth; auth.renderAuthArea('pz-rank-auth', lang); auth.onAuth(user => { paintBoard(true); if (user) send(); else show(); }); return auth; })().catch(e => { console.warn('[puzzle-rank]', e); loading = null; throw e; }));
}
// 順位表は種類ごとに別の入れ物。続けて切りかえても、おくれて届いた別の種類の表にならない
function paintBoard(fresh = false) {
  document.querySelectorAll('#pz-rank-tabs .mode-btn').forEach(b => { const on = b.dataset.v === tab; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', on); }); MODES.forEach(m => $(`pz-board-${m}`).classList.toggle('hidden', m !== tab)); if (!auth || !seen) return;
  if (fresh) MODES.forEach(m => { $(`pz-board-${m}`).dataset.ready = ''; }); const el = $(`pz-board-${tab}`); if (el.dataset.ready) return; el.dataset.ready = '1'; auth.renderLeaderboard(el.id, lang, `gameScore_puzzle_${tab}`, L(`${NAME[tab]} ランキング TOP 10`, `${NAME[tab]} Ranking TOP 10`));
}
async function send() {
  if (!auth || !auth.getUser()) { show(); return; } if (sending) return sending;
  sending = (async () => {
    let sum = 0, bad = null; note = null;
    for (const m of MODES) { const v = read(), s = v[m]; if (!s) continue; delete v[m]; write(v); show('wait'); try { await auth.saveScore({ totalScore: s.score, correctAnswers: s.ok, totalQuestions: s.all, color: `puzzle_${m}`, lang, skipCumulative: true }); sum += s.score; } catch (e) { put(m, s); bad = e; console.warn('[puzzle-rank]', e); } }
    note = bad ? { bad: true } : sum ? { sum } : null; if (sum) paintBoard(true);
  })(); try { await sending; } finally { sending = null; show(); }
  if (total() && !(note && note.bad)) return send();   // 送っている間に増えた分
}
// 知らせ：スタート画面（#pz-rank-note）と、タイムアタックの結果（#pz-rank-result）
function show(state = '') {
  const n = total(), pts = n.toLocaleString(), user = auth && auth.getUser(); let h = '', login = false;
  if (state === 'wait') h = L('ランキングに記録しています…', 'Saving to the ranking…');
  else if (note && note.bad) h = L(`ランキングに記録できませんでした。${pts}点は、この機器に残してあります。あとでもう一度送ります。`, `Could not save to the ranking. Your ${pts} points are kept on this device and will be sent later.`);
  else if (note && note.sum) h = L(`ランキングに ${note.sum.toLocaleString()}点を記録しました。`, `${note.sum.toLocaleString()} points added to the ranking.`);
  else if (n && auth && !user) { h = L(`まだ記録していない点が ${pts}点あります。ログインすると、ランキングに加わります。`, `You have ${pts} points not yet in the ranking. Sign in to add them.`); login = true; }
  ['pz-rank-note', 'pz-rank-result'].forEach(id => { const e = $(id); if (!e) return; e.textContent = h; e.classList.toggle('hidden', !h); if (login && id === 'pz-rank-result') { const b = document.createElement('button'); b.type = 'button'; b.className = 'pz-weak-open'; b.textContent = L('Googleでログイン', 'Sign in with Google'); b.addEventListener('click', () => auth.signIn()); e.append(b); } });
}
// 完成した歌の点を控える（1首ごと）
export const addScore = (mode, score, ok = 1, all = ok) => { if (int(score)) { note = null; put(mode, { score, ok, all }); } };
// 遊びおわったとき：控えた点を送り、その種類の順位表にする
export function finish(mode) { tab = mode; paintBoard(); if (!total()) { show(); return; } load().then(() => send()).catch(() => { note = { bad: true }; show(); }); }
export const refresh = () => show();
export function setup(names) {
  NAME = names; $('pz-rank-tabs').addEventListener('click', e => { const b = e.target.closest('.mode-btn'); if (b) { tab = b.dataset.v; paintBoard(); } }); paintBoard();
  const open = () => { seen = true; load().then(() => paintBoard()).catch(() => { $(`pz-board-${tab}`).innerHTML = `<p class="pz-hint">${L('ランキングを読み込めませんでした。通信を確かめてください。', 'The ranking could not be loaded. Check your connection.')}</p>`; }); };
  new IntersectionObserver((es, o) => { if (es.some(x => x.isIntersecting)) { open(); if (auth || loading) o.disconnect(); } }, { rootMargin: '300px' }).observe($('pz-rank'));
  if (total()) setTimeout(() => load().then(() => show()).catch(() => { }), 1500);   // 前に送れなかった点
}
