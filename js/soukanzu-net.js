/* 百人一首 人物相関図バトル：合言葉のオンライン対戦（最大4人）。CPU戦はこのファイルを使わない（「入る」を押したときだけ読み込む）。
   通信そのものは js/karuta-baseball-net.js（2人用の部屋）をそのまま使う。最初に入った人が「親」になり、2人用の部屋を3つ作って、ひとりずつとつながる。
     部屋の名前 … soukanzu-1〜3（合言葉のハッシュに混ぜる）。Firebase のルールは変えていない（1通60字まで）
   送るのは短い文字列だけ。名前やメールアドレスなどは送らない。
     親→子  L:席:hhcc（h 参加・c CPU）／ S:種:hhcc:強さ:札の組の種（開始）／ A:何手目:操作 ／ K:席（CPUに交代）／ N:席:0か1（通信の切れ・もどり）
     子→親  a:何手目:操作
   どの画面も同じ種と同じ操作の並びで、js/soukanzu-core.js を動かす。操作の順番も、早取りでだれが早かったかも、親が決める。 */
import { joinRoom } from './karuta-baseball-net.js?20261220-02';
import { check, claimers } from './soukanzu-core.js?20261224-20';
import { choose, claim } from './soukanzu-cpu.js?20261224-20';

const VER = 6, CLAIM_NET_MS = 5000, GUEST_MS = 80 * 1000, wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const TURN_SEC = 60;

/* on.lobby({ host, me, seats }) … 参加者が変わった、on.start(session) … 開始、on.fail(why)、on.note(席, 'away'|'ok'|'cpu'|'host')
   戻り値 { start(), leave() } */
export async function enterRoom(word, level, deck, on) {
  const cfg = { v: VER }; let closed = false, impl = null, first = null;
  const seatsOf = (s) => [...s].map((c) => c === 'h');

  /* ---- 親 ---- */
  function host() {
    const slot = [{ net: first }, {}, {}]; let playing = false, inbox = [], sessionN = 0;
    const mask = () => 'h' + slot.map((s) => s.s ? 'h' : 'c').join('');
    const cast = (t) => slot.forEach((s) => s.s && s.s.send(t));
    const lobby = () => { if (playing) return; slot.forEach((s, i) => s.s && s.s.send(`L:${i + 1}:${mask()}`)); on.lobby({ host: true, me: 0, seats: seatsOf(mask()) }); };
    const joined = (i, s) => {
      if (closed || playing || s.role !== 'a') { s.leave(); return; }
      slot[i].s = s; lobby(); listen(i, s);
    };
    async function listen(i, s) {
      for (;;) { const m = await s.recv(true); if (m == null) break; const [k, n, a] = m.split(':'); if (k === 'a') { inbox.push({ seat: i + 1, n: +n, a }); wake(); } }
      if (slot[i].s !== s) return;
      slot[i].s = null; if (closed) return;
      if (playing) { cast(`K:${i + 1}`); on.note(i + 1, 'cpu'); wake(); } else { lobby(); await wait(600); if (!closed && !playing) open(i); }
    }
    let waker = null; const wake = () => { if (waker) waker(); };
    const state = (i) => (x) => { if (x === 'gone' || !playing) return; cast(`N:${i + 1}:${x === 'ok' ? 1 : 0}`); on.note(i + 1, x); };
    async function open(i) {
      try { slot[i].net = await joinRoom(word, cfg, VER, { wait() {}, start: (s) => joined(i, s), state: state(i), fail() {} }, `soukanzu-${i + 1}`); if (closed || (playing && !slot[i].s)) slot[i].net.cancel(); } catch (e) { console.warn('[sennen]', e); }
    }
    open(1); open(2); setTimeout(lobby);
    async function guestAct(st, seat) {
      const end = Date.now() + GUEST_MS;
      while (slot[seat - 1].s && Date.now() < end && !closed) {
        const k = inbox.findIndex((m) => m.seat === seat);
        if (k >= 0) { const m = inbox.splice(k, 1)[0]; if (m.n === st.log && check(st, m.a)) return m.a; continue; }
        await new Promise((r) => { waker = r; setTimeout(r, 1000); }); waker = null;
      }
      return null;
    }
    // 捨てられた牌：もらえる人（人間）の返事を待ち、いちばん早い人のものにする。だれもいらなければ、CPUがもらうかどうか
    async function claimAct(st, ask) {
      const c = claimers(st), hums = c.filter((s) => s === 0 || slot[s - 1].s), done = new Set(); let act = null, mine = null;
      if (hums.includes(0)) ask().then((a) => { mine = a || 'p'; wake(); });
      const end = Date.now() + CLAIM_NET_MS;
      while (!closed && !act && Date.now() < end && hums.some((s) => !done.has(s) && (s === 0 || slot[s - 1].s))) {
        if (mine) { if (mine !== 'p' && check(st, mine)) act = mine; done.add(0); mine = null; continue; }
        const k = inbox.findIndex((m) => hums.includes(m.seat) && m.n === st.log);
        if (k >= 0) { const m = inbox.splice(k, 1)[0]; done.add(m.seat); if (m.a.startsWith(`q.${m.seat}.`) && check(st, m.a)) act = m.a; continue; }
        await new Promise((r) => { waker = r; setTimeout(r, 250); }); waker = null;
      }
      ask.cancel(); if (!hums.length) await wait(700);
      if (!act) for (const s of c) if (!hums.includes(s)) { act = claim(st, s, level); if (act) break; }
      return act || 'p';
    }
    return {
      joined, state: state(0),
      start() {
        playing = true; inbox = []; const my = ++sessionN, m = mask(), seed = crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
        slot.forEach((s) => { if (!s.s && s.net) { s.net.cancel(); s.net = null; } });
        cast(`S:${seed}:${m}:${level}:${deck}`);
        on.start({
          kind: 'net', host: true, seat: 0, seed, deck, level, humans: seatsOf(m), limit: TURN_SEC,
          async step(st, ask) {
            const seat = st.turn; let a;
            if (st.phase === 'claim') a = await claimAct(st, ask);
            else if (seat === 0) a = await ask(); else a = (m[seat] === 'h' && await guestAct(st, seat)) || (await wait(700), choose(st, seat, level));
            if (closed || my !== sessionN) return null;
            cast(`A:${st.log}:${a}`); return a;
          },
          again: () => impl.start(), alone: () => !slot.some((s) => s.s)
        });
      },
      leave() { slot.forEach((s) => { if (s.s) s.s.leave(); else if (s.net) s.net.cancel(); }); wake(); }
    };
  }

  /* ---- 子 ---- */
  function guest(s) {
    let q = [], waker = null, alive = true, mask = null;
    const wake = () => { if (waker) { waker(); waker = null; } };
    (async () => {
      for (;;) {
        const m = await s.recv(true); if (m == null) break;
        const p = m.split(':');
        if (p[0] === 'L') { mask = p[2]; on.lobby({ host: false, me: +p[1], seats: seatsOf(p[2]) }); me = +p[1]; }
        else if (p[0] === 'S') { q = []; begin(+p[1], p[2], p[3], +p[4]); }
        else if (p[0] === 'A') { q.push({ n: +p[1], a: p[2] }); wake(); }
        else if (p[0] === 'K') on.note(+p[1], 'cpu');
        else if (p[0] === 'N') on.note(+p[1], p[2] === '1' ? 'ok' : 'away');
      }
      alive = false; wake(); if (!closed) { if (started) on.note(0, 'host'); else on.fail('host'); }
    })();
    let me = 0, started = false, n = 0;
    function begin(seed, m, lv, dk) {
      started = true; const my = ++n;
      on.start({
        kind: 'net', host: false, seat: me, seed, deck: dk, level: lv, humans: seatsOf(m), limit: TURN_SEC,
        async step(st, ask) {
          const cl = st.phase === 'claim', mine = (cl ? claimers(st).includes(me) : st.turn === me) ? ask() : null, log = st.log;
          if (mine) mine.then((a) => { if (a && alive) s.send(`a:${log}:${a}`); });
          for (;;) {
            if (closed || my !== n) return null;
            const i = q.findIndex((x) => x.n === log);
            if (i >= 0) { const a = q[i].a; q = q.slice(i + 1); if (mine) ask.cancel(); return a; }
            if (!alive) {                                    // 親が抜けた：残りはCPUと続ける
              if (!cl) return mine ? mine : (await wait(700), choose(st, st.turn, lv));
              const a = mine ? await Promise.race([mine, wait(CLAIM_NET_MS)]) : await wait(700); if (mine) ask.cancel(); if (a && a !== 'p') return a;
              for (const s of claimers(st)) if (s !== me) { const b = claim(st, s, lv); if (b) return b; }
              return 'p';
            }
            await new Promise((r) => { waker = r; });
          }
        },
        again: null, alone: () => !alive
      });
    }
    return { start() {}, state: (x) => { if (started && x !== 'gone') on.note(0, x); }, leave() { alive = false; s.leave(); wake(); } };
  }

  /* ---- 入る：1つ目の部屋に先に入れたら親。だれかいたら子。いっぱいなら、2つ目・3つ目を試す ---- */
  let retry = 2;   // 2人が同時に入ると、親が2つ目の部屋を作る前に着くことがある。少し待って入り直す
  const busy = async () => { if (retry-- > 0) { await wait(1500); if (!closed) tryJoin(0); } else on.fail('playing'); };
  async function tryJoin(i) {
    let role = '';
    first = await joinRoom(word, cfg, VER, {
      wait() { if (i === 0) { if (!role) { role = 'host'; impl = host(); } } else { role = 'none'; setTimeout(() => { first.cancel(); if (!closed) busy(); }); } },
      start(s) { if (role === 'host') impl.joined(0, s); else if (s.role === 'b') { role = 'guest'; impl = guest(s); } else { role = 'none'; s.leave(); if (!closed) busy(); } },
      state(x) { if (impl && impl.state) impl.state(x); },
      fail(why) { if (closed || role) return; role = 'none'; if (why === 'full' && i < 2) tryJoin(i + 1); else on.fail(why === 'full' ? 'full' : why); }
    }, `soukanzu-${i + 1}`);
    if (closed) first.cancel();
  }
  await tryJoin(0);
  return { start() { if (impl) impl.start(); }, leave() { if (closed) return; closed = true; if (impl) impl.leave(); else if (first) first.cancel(); } };
}
