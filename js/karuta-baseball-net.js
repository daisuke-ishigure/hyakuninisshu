/* 「合言葉でオンライン対戦」の通信（Firebase Realtime Database）。かるたベースボール（js/hyakunin-baseball.js）と かるたフィギュア（js/karuta-figure.js）が使う。
   「合言葉で対戦」を押したときだけ読み込む（ひとりで遊ぶときは Firebase に何も送らない）。

   しくみ：2人の画面が、同じ種（seed）の乱数で同じ試合を進める。送り合うのは、それぞれが選んだ作戦と答えだけ（短い文字列）。
   部屋  baseball_rooms/{ゲームの名前＋合言葉のハッシュ}（フィギュアも同じ場所を使う。ゲームの名前がちがうので、合言葉が同じでも部屋は別）
     at    … 作った時刻
     seed  … 乱数の種
     cfg   … 先に入った人（a）の設定（JSON の文字列）
     p/a・p/b … { id: この部屋だけの使い捨ての番号, on: 1＝つながっている・0＝切れた・2＝自分でやめた }
     e/a・e/b … それぞれが送った内容を 0,1,2… の順に入れる
   名前やメールアドレスなどは送らない。どちらかがいなくなったら部屋を消す。
   部屋の中身の形は Firebase のルール（baseball_rooms）でも確かめているので、項目を足すときはルールも直す。 */
const SDK = 'https://www.gstatic.com/firebasejs/10.7.1/';
const CONFIG = {   // karuta-taisen.html と同じプロジェクト
  apiKey: 'AIzaSyDsKsuYsYZYaNVuFvnzQsZiKIrSAMFZQus',
  authDomain: 'fire-karuta.firebaseapp.com',
  databaseURL: 'https://fire-karuta-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'fire-karuta',
  appId: '1:202669803794:web:2b2eb18bb0a065dff04bcb',
};
const STALE_MS = 3 * 3600 * 1000;   // これより古い部屋は使い終わったものとみなす
const AWAY_MS = 30 * 1000;          // 相手の通信が切れてから、戻るのを待つ時間
const SILENT_MS = 75 * 1000;        // つながっていても、相手から何も届かないときに待つ時間（アプリを切り替えたままなど）

let fb = null;
async function load() {
  if (fb) return fb;
  const [A, D] = await Promise.all([import(`${SDK}firebase-app.js`), import(`${SDK}firebase-database.js`)]);
  fb = { ...D, db: D.getDatabase(A.initializeApp(CONFIG, 'karuta-baseball')) };
  return fb;
}
// 合言葉：全角・半角、大文字・小文字、前後の空白のちがいは同じとみなす
export const normalizeWord = w => String(w || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 50);
async function roomKey(word, game) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${game}:${normalizeWord(word)}`));
  return [...new Uint8Array(b)].slice(0, 20).map(x => x.toString(16).padStart(2, '0')).join('');
}
// 種から作る乱数（mulberry32）。2人の画面で同じ順に同じ数が出る
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rand32 = () => crypto.getRandomValues(new Uint32Array(1))[0];

/* 部屋に入る。cfg … 自分が先に入ったときに使う設定。game … ゲームの名前（部屋を分ける）。
   on.wait() … 部屋を作った（相手を待つ）、on.start(session) … 2人そろった、on.state('ok'|'away'|'gone') … 相手のようす、on.fail('full'|'version'|'error') … 入れなかった
   戻り値の cancel() で、待つのをやめる */
export async function joinRoom(word, cfg, version, on, game = 'karuta-baseball') {
  const { db, ref, set, remove, onValue, onChildAdded, runTransaction, onDisconnect, serverTimestamp } = await load();
  const path = `baseball_rooms/${await roomKey(word, game)}`, at = p => ref(db, p ? `${path}/${p}` : path);
  const id = `${rand32().toString(36)}${rand32().toString(36)}`;
  let role = null, room = null, state = 'wait', stops = [], claiming = false, awayT = 0;   // state … wait（相手を待つ）・play（対戦中）・end（終わった）
  const inbox = [], waiters = [];
  let nextIn = 0, nextOut = 0, peerOn = 1;
  const quiet = p => Promise.resolve(p).catch(e => console.warn('[karuta-baseball]', e && e.message));
  const stop = () => { stops.forEach(f => f()); stops = []; clearTimeout(awayT); };

  function fail(why) { if (state !== 'wait') return; state = 'end'; stop(); on.fail(why); }
  function gone() {   // 相手がもう戻らない：部屋を消して、待っているものを終わらせる（あとはロボットが代わる）
    if (state !== 'play') return;
    state = 'end'; stop(); quiet(onDisconnect(at()).cancel()); quiet(remove(at()));
    waiters.splice(0).forEach(w => w(null)); on.state('gone');
  }
  async function claim() {
    if (claiming || state !== 'wait') return; claiming = true;
    try {
      const seed = rand32(); let why = 'full';
      const r = await runTransaction(at(), cur => {
        const P = cur && cur.p, live = P && P.a && cur.cfg && Date.now() - cur.at < STALE_MS;
        if (live && (P.a.id === id || (P.b && P.b.id === id))) return cur;                       // もう入っている（つなぎ直したとき）
        if (live && !P.b && P.a.on === 1) {
          let v = null; try { v = JSON.parse(cur.cfg).v; } catch (e) { /* 読めない部屋 */ }
          if (v !== version) { why = 'version'; return undefined; }                              // 片方のページが古い
          return { ...cur, p: { ...P, b: { id, on: 1 } } };                                // 2人目として入る
        }
        if (live && P.b && (P.a.on === 1 || P.b.on === 1)) return undefined;                     // ほかの2人が使っている
        return { at: serverTimestamp(), seed, cfg: JSON.stringify(cfg), p: { a: { id, on: 1 } } };
      });
      if (state !== 'wait') { if (r.committed) quiet(remove(at())); return; }                    // 待っている間にやめた
      const v = r.snapshot.val();
      if (!r.committed || !v || !v.p) { fail(why); return; }
      role = v.p.a.id === id ? 'a' : 'b'; room = v;
      if (role === 'a' && !v.p.b) await onDisconnect(at()).remove();                             // 待っている間に切れたら、部屋ごと消す
      if (state !== 'wait') return;
      if (role === 'a' && !v.p.b) on.wait();
      check(v.p);
    } catch (e) { console.warn('[karuta-baseball]', e); fail('error'); } finally { claiming = false; }
  }
  function begin() {
    state = 'play';
    const peer = role === 'a' ? 'b' : 'a';
    quiet(onDisconnect(at()).cancel().then(() => onDisconnect(at(`p/${role}/on`)).set(0)));
    stops.push(onChildAdded(at(`e/${peer}`), s => {
      if (Number(s.key) !== nextIn) return; nextIn++;
      const w = waiters.shift(); if (w) w(String(s.val())); else inbox.push(String(s.val()));
    }));
    on.start({
      role, cfg: JSON.parse(room.cfg), seed: room.seed,
      get live() { return state === 'play'; },
      send(text) { if (state === 'play') quiet(set(at(`e/${role}/${nextOut++}`), text)); },
      // 相手の次の内容。相手がいなくなったら null。forever … 時間で打ち切らない（もう一試合の返事）
      recv(forever = false) {
        if (inbox.length) return Promise.resolve(inbox.shift());
        if (state !== 'play') return Promise.resolve(null);
        return new Promise(res => { const t = forever ? 0 : setTimeout(gone, SILENT_MS); waiters.push(v => { clearTimeout(t); res(v); }); });
      },
      giveUp: gone,
      leave,
    });
  }
  function check(P) {
    if (state === 'wait') {
      if (!role || claiming && !P) return;
      if (!P || !P[role] || P[role].id !== id) { if (!claiming) claim(); return; }               // 切れている間に部屋が消えた・使われた：入り直す
      if (P.a && P.b && P.a.on !== 2 && P.b.on !== 2) { begin(); check(P); } else if (role === 'b' && P.a && P.a.on === 2) fail('error');
      return;
    }
    if (state !== 'play') return;
    const q = P && P[role === 'a' ? 'b' : 'a'], mine = P && P[role], v = q && mine && mine.id === id ? q.on : 2;
    if (v === peerOn) return; peerOn = v; clearTimeout(awayT);
    if (v === 2) gone();
    else if (v === 0) { on.state('away'); awayT = setTimeout(gone, AWAY_MS); } else on.state('ok');
  }
  function leave() {
    if (state === 'end') return;
    const was = state; state = 'end'; stop(); waiters.splice(0).forEach(w => w(null));
    if (was === 'wait') { if (role) quiet(onDisconnect(at()).cancel()); if (role === 'a') quiet(remove(at())); }
    else if (peerOn === 1) { quiet(onDisconnect(at(`p/${role}/on`)).cancel()); quiet(set(at(`p/${role}/on`), 2)); }   // 相手が気づいて部屋を消す
    else quiet(remove(at()));
  }

  // つながるたび（はじめ・切れて戻ったとき）：待っている間は入り直し、対戦中は「つながっている」にもどす
  stops.push(onValue(ref(db, '.info/connected'), s => {
    if (!s.val()) return;
    if (state === 'wait') claim();
    else if (state === 'play') quiet(onDisconnect(at(`p/${role}/on`)).set(0).then(() => state === 'play' && set(at(`p/${role}/on`), 1)));
  }));
  stops.push(onValue(at('p'), s => check(s.val()), () => fail('error')));
  return { cancel: leave };
}
