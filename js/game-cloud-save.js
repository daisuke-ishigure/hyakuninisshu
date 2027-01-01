/* ゲームの続きを、どの機器からでも遊べるようにする（Google でログインして、記録をクラウドに保存）。
   ログインは、ランキング（karuta-taisen.html など）と同じ Firebase（fire-karuta）・同じ Google アカウント。データの全削除も、js/karuta-nickname.js の deleteAccount を使う。
   保存する所：Firestore の gameSaves/{uid}。{ <ゲームの名前>: 記録の JSON 文字列, <ゲームの名前>At: 保存した時刻 } だけ。名前・メールアドレス・写真は入れない。
     Firebase コンソールのルールに、次の1つが必要（ないと、読み書きは permission-denied になり、記録はこの機器だけに残る）：
       match /gameSaves/{uid} {
         allow read, delete: if request.auth != null && request.auth.uid == uid;
         allow create, update: if request.auth != null && request.auth.uid == uid
           && request.resource.data.keys().hasOnly(['rpg', 'rpgAt'])
           && request.resource.data.rpg is string && request.resource.data.rpg.size() < 60000
           && request.resource.data.rpgAt is int;
       }
   どちらの記録を使うか：前に合わせた時刻（-sync）と、この機器の時刻（-at）・クラウドの時刻をくらべる。片方だけが進んでいれば、そちらを使う。両方進んでいれば、遊ぶ人に選んでもらう。 */
const SDK = 'https://www.gstatic.com/firebasejs/10.7.1/', CONFIG = { apiKey: 'AIzaSyDsKsuYsYZYaNVuFvnzQsZiKIrSAMFZQus', authDomain: 'fire-karuta.firebaseapp.com', projectId: 'fire-karuta', storageBucket: 'fire-karuta.firebasestorage.app', messagingSenderId: '202669803794', appId: '1:202669803794:web:2b2eb18bb0a065dff04bcb', databaseURL: 'https://fire-karuta-default-rtdb.asia-southeast1.firebasedatabase.app' };
const TEXT = {
  ja: { lead: 'ログインすると、ほかのスマホやパソコンでも、続きから遊べます。', login: 'Googleでログイン', wait: '記録を確かめています…', on: 'ログイン中です。旅の記録は、どの機器からでも続けられます。', logout: 'ログアウト', del: 'データ削除', taken: 'クラウドの記録を読み込みました。', failLogin: 'ログインできませんでした。もう一度お試しください。', blocked: 'ログイン画面を開けませんでした。ブラウザのポップアップを許可してから、もう一度お試しください。', failSave: '記録をクラウドに保存できませんでした。この機器には残っています。', which: 'この機器とクラウドに、別々の記録があります。どちらで続けますか？ 選ばなかったほうは消えます。', here: 'この機器の記録', cloud: 'クラウドの記録', delNote: 'ランキングの記録もふくめて、このアカウントのデータをすべて消します。', other: 'ほかの機器で進めた記録があります。タイトル画面で、どちらを使うか選べます。' },
  en: { lead: 'Log in to continue your journey on any phone or computer.', login: 'Log in with Google', wait: 'Checking your save data…', on: 'You are logged in. You can continue your journey on any device.', logout: 'Log out', del: 'Delete data', taken: 'Your cloud save has been loaded.', failLogin: 'Login failed. Please try again.', blocked: 'The login window could not open. Please allow pop-ups and try again.', failSave: 'Could not save to the cloud. Your progress is still saved on this device.', which: 'This device and the cloud have different saves. Which one do you want to continue? The other one will be erased.', here: 'Save on this device', cloud: 'Save in the cloud', delNote: 'This deletes all data for this account, including leaderboard records.', other: 'There is newer progress from another device. You can choose which save to use on the title screen.' },
};
/* key … localStorage の記録の名前、field … クラウドでの名前、box … 表示する所、lang、about(記録) … 「第一章・5首」のような説明、busy() … 遊んでいる最中か、applied() … クラウドの記録に入れかえたあと、notice(文) … 遊んでいる最中の知らせ */
export function cloudSave({ key, field, box, lang = 'ja', about, busy, applied, notice }) {
  const T = TEXT[lang] || TEXT.ja, get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* 保存できなくても遊べる */ } };
  const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } }, at = () => Number(get(`${key}-at`)) || 0, synced = () => parse(get(`${key}-sync`)) || {}, mark = t => set(`${key}-sync`, JSON.stringify({ uid: user.uid, at: t }));
  let A = null, F = null, auth = null, db = null, app = null, user = null, state = 'off', clash = null, msg = '', timer = 0, last = 0, sending = null, bad = '', fails = 0, unread = false, retry = 0, ready = Promise.resolve();
  // 送ったのに返事がとどかなかった時刻（tried）も、この機器の記録として見分ける（別の機器の記録とまちがえない）
  const ours = ct => { const s = synced(); return s.uid === user.uid && (s.at === ct || (s.tried || []).includes(ct)); };
  const trying = t => { const s = synced(), q = s.uid === user.uid ? s : { uid: user.uid }; set(`${key}-sync`, JSON.stringify({ ...q, tried: [...(q.tried || []), t].slice(-20) })); };
  // 失敗したとき：電波の切れ目や、画面を閉じた瞬間の失敗が多いので、時間をおいて自動でやり直す。続けて4回だめなら、知らせる
  const fine = () => { fails = 0; bad = ''; clearTimeout(retry); retry = 0; };
  function failed(e) { console.warn('[cloud-save]', e); if (document.hidden) return; fails++; if (fails > 3) bad = `${T.failSave}（${(e && e.code) || 'error'}）`; again(fails > 3 ? 60000 : 2000 * 2 ** fails); }
  function again(ms) { clearTimeout(retry); retry = setTimeout(() => { retry = 0; if (!user || document.hidden) return; if (unread) pull(true); else push(); }, ms); }
  const limit = q => Promise.race([q, new Promise((ok, no) => setTimeout(() => no(Object.assign(new Error('timeout'), { code: 'timeout' })), 20000))]);   // 画面を閉じた間に止まった通信を、待ち続けない
  const ref = () => F.doc(db, 'gameSaves', user.uid);
  const pack = (raw, t) => ({ [field]: raw, [`${field}At`]: t });
  let loading = null; const load = () => loading || (loading = Promise.all([import(`${SDK}firebase-app.js`), import(`${SDK}firebase-auth.js`), import(`${SDK}firebase-firestore-lite.js`)]).then(([P, a, f]) => { A = a; F = f; app = P.getApps().length ? P.getApp() : P.initializeApp(CONFIG); auth = A.getAuth(app); db = F.getFirestore(app); ready = new Promise(ok => A.onAuthStateChanged(auth, u => { user = u; clash = null; set(`${key}-cloud`, u ? '1' : null); if (!u) { state = 'off'; draw(); ok(); return; } pull().then(ok); })); draw(); }).catch(e => { loading = null; throw e; }));
  // ログインしたとき・タイトル画面を開いたとき：クラウドの記録とくらべる
  async function pull(quiet) {
    if (!quiet) { state = 'wait'; draw(); }
    try {
      const snap = await limit(F.getDoc(ref())), d = snap.exists() ? snap.data() : {}, raw = d[field] || null, ct = d[`${field}At`] || 0, mine = get(key), s = synced(), same = s.uid === user.uid, dirty = !!mine && !(same && s.at === at()), fresh = !!raw && !ours(ct);
      state = 'on'; clash = null; unread = false; fine();
      if (raw && mine === raw) { set(`${key}-at`, ct); mark(ct); }
      else if (raw && (!mine || fresh && !dirty)) take(raw, ct);
      else if (mine && dirty && !fresh) await push(true);
      else if (dirty && fresh) { clash = { raw, ct }; if (busy()) notice(T.other); }
    } catch (e) { state = 'on'; unread = true; failed(e); }
    draw();
  }
  function take(raw, ct) { if (!parse(raw)) return; if (busy()) { clash = { raw, ct }; notice(T.other); return; } set(key, raw); set(`${key}-at`, ct); mark(ct); clash = null; msg = T.taken; applied(); }
  // この機器の記録を送る。送る前に、ほかの機器が先に進めていないかを確かめる（ゆずるときは、選んでもらう）
  async function push(force) {
    if (!user || clash || sending) return sending; if (unread) { await pull(true); if (unread) return null; } const raw = get(key), t = at() || Date.now(); if (!raw) return null; if (!at()) set(`${key}-at`, t); if (!force && synced().uid === user.uid && synced().at === t) return null; last = Date.now(); trying(t);
    sending = limit(F.runTransaction(db, async x => { const s = await x.get(ref()), d = s.exists() ? s.data() : {}, ct = d[`${field}At`] || 0; if (d[field] && ct && !ours(ct)) return { raw: d[field], ct }; x.set(ref(), pack(raw, t)); return null; }))
      .then(c => { fine(); if (c) { clash = c; if (busy()) notice(T.other); } else { mark(t); msg = ''; } draw(); }).catch(e => { failed(e); draw(); }).finally(() => { sending = null; });
    return sending;
  }
  async function choose(cloud) { const c = clash; if (!c) return; if (cloud) { clash = null; take(c.raw, c.ct); } else { mark(c.ct); clash = null; await push(true); } draw(); }
  function draw() {
    box.hidden = false; box.innerHTML = ''; const add = (tag, cls, text, on) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (on) { e.type = 'button'; e.addEventListener('click', on); } box.append(e); return e; };
    if (!user) { add('p', '', T.lead); const b = add('button', 'login', T.login, login); const i = document.createElement('img'); i.src = 'https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg'; i.alt = ''; i.width = i.height = 18; b.prepend(i); b.disabled = !auth; if (msg) add('p', 'msg', msg); return; }
    if (state === 'wait') { add('p', '', T.wait); return; }
    if (clash) { add('p', '', T.which); [[false, T.here, get(key)], [true, T.cloud, clash.raw]].forEach(([c, name, raw]) => { const b = add('button', 'pick', name, () => choose(c)), s = document.createElement('small'); s.textContent = about(parse(raw)); b.append(s); }); return; }
    add('p', '', bad || `${msg} ${T.on}`.trim()); add('button', 'sub', T.logout, async () => { await push(); msg = ''; fine(); await A.signOut(auth); }); const d = add('button', 'sub', T.del, async () => { const m = await wipe; if (m) m.deleteAccount(app, auth, lang); else alert(T.failLogin); }); d.title = T.delNote; const wipe = import('./karuta-nickname.js?20270101-15').catch(() => null);
  }
  // ポップアップは、押した直後に開く必要があるので、SDK は先に読んでおく
  async function login() { msg = ''; try { await A.signInWithPopup(auth, new A.GoogleAuthProvider()); } catch (e) { if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code)) return; msg = e.code === 'auth/popup-blocked' ? T.blocked : T.failLogin; console.warn('[cloud-save]', e); draw(); } }
  addEventListener('visibilitychange', () => { if (document.hidden && user) { clearTimeout(timer); timer = 0; push(); } else if (!document.hidden && user && state === 'on' && !clash && !sending) { if (busy()) push(); else pull(); } });
  addEventListener('online', () => { if (user && (fails || unread)) again(500); });
  draw();
  return {
    load: () => load().catch(e => console.warn('[cloud-save]', e)),
    // 前にログインした機器では、「続きから」の前に、クラウドの記録を待つ（長くても4秒）
    settled: () => (get(`${key}-cloud`) ? Promise.race([load().then(() => ready).catch(() => { }), new Promise(r => setTimeout(r, 4000))]) : Promise.resolve()),
    get clash() { return !!clash; },
    // 記録が変わった：30秒に1回まで送る
    touch() { set(`${key}-at`, Date.now()); if (!user || timer || clash) return; timer = setTimeout(() => { timer = 0; push(); }, Math.max(3000, 30000 - (Date.now() - last))); },
    title() { if (user && state === 'on' && !clash) { clearTimeout(timer); timer = 0; push(); } draw(); },
  };
}
