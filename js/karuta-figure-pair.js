/* 百人一首 かるたフィギュアスケート：ペア（モード「ペア」）の動き。js/karuta-figure.js から使う。
   パンダ（A）が投げられ・持ち上げられる側、ライオン（B）が支える側。2匹で1つの演技をする。

   座標：道すじの上の点を「2匹の真ん中」とし、進む向きを +z、内側（カメラ側）を −x とする。layout(t) が曲の時刻 t だけから、
   2匹の位置・向き・姿勢と、手をつなぐ所（holds）を決める。技のないときは4つの組み方（FORMS）を順に使い、技の始めと終わりはなめらかにつなぐ。
   1匹分 … { x, z, yaw, pitch（体を前へたおす角）, lay（向きに関係なく、体を −z のほうへたおす角。中心は足もと）, pv（たおすときの中心の高さ）, P（karuta-figure.js の姿勢。浮いた高さは P.lift） }
   holds … { join: [Aの腕, Bの腕], off: [横, 上, 前], w } 手と手（2人の肩の真ん中から off だけずれた所で合わせる）
           { by: 'A' か 'B', arm, on: [x, y, z], w } 相手の胴（torso の座標）に手をそえる
   手は最後に reach() で合わせる。腕の長さは変えない：とどかないときは、2匹のほうを少し近づける（closer） */
export function createPair(d) {
  const { THREE, C, POSE0, pathAt, sAt, jumpPose, glidePose, openingPose, finalPose, applyPose, ease, airE, trapE, HIP, BLADE, UPARM, LOW, GRAV, airTime, PRE, curveLean, glideTo } = d;
  const PI = Math.PI, cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), wrap = a => { a = (a + PI) % (2 * PI); if (a < 0) a += 2 * PI; return a - PI; };
  const up = (t, a, b) => ease(cl((t - a) / (b - a))), mix = (a, b, w) => a + (b - a) * w;
  const body = (x, z, yaw, P, o = {}) => ({ x, z, yaw, pitch: 0, lay: 0, pv: 0, P, ...o });
  const join = (a, b, off, w = 1) => ({ join: [a, b], off, w }), on = (by, arm, p, w = 1) => ({ by, arm, on: p, w });
  // 左右を入れかえた姿勢（2匹が鏡のように動く）
  function mirror(P) {
    const f = v => [v[0], -v[1], -v[2]], Q = { ...P, sup: P.sup === 'L' ? 'R' : P.sup === 'R' ? 'L' : P.sup, ty: -P.ty, tz: -P.tz, hdy: -P.hdy, hdz: -P.hdz, lean: -P.lean };
    [['l', f], ['a', f], ['k', x => x], ['f', x => x], ['e', x => x], ['b', x => x]].forEach(([n, g]) => { Q[n + 'L'] = g(P[n + 'R']); Q[n + 'R'] = g(P[n + 'L']); });
    return Q;
  }
  const FWD = { turns: [] }, BACK = { turns: [{ t0: -9, t1: -8, d: PI, e: x => x }] };
  const glide = (t, sk = FWD) => { const P = POSE0(); glidePose(P, sk, t); return P; };

  /* 技のないときの組み方。技が1つ終わるごとに次へ */
  const FORMS = [
    t => ({ A: body(-.42, 0, 0, glide(t)), B: body(.44, 0, 0, glide(t)), holds: [join('R', 'L', [0, -.28, .1])] }),              // 手をつないで横にならぶ
    t => { const B = glide(t); B.tx += .1; B.hdx -= .12; return { A: body(-.09, .2, 0, glide(t)), B: body(.11, -.22, 0, B), holds: [on('B', 'L', [-.12, .11, -.03]), on('B', 'R', [.12, .11, -.03])] }; },   // ライオンが後ろから支える
    t => ({ A: body(0, .42, PI, glide(t, BACK)), B: body(0, -.42, 0, glide(t)), holds: [join('R', 'L', [-.12, -.2, 0]), join('L', 'R', [.12, -.2, 0])] }),   // 向かい合って両手をつなぐ
    t => ({ A: body(-.85, 0, 0, glide(t)), B: body(.85, 0, 0, mirror(glide(t))), holds: [] }),                                   // はなれて、鏡のように
  ];
  const formAt = i => FORMS[(i + C.SONG_KEYS.indexOf(C.SONG)) % FORMS.length];

  /* 立ち位置を入れかえるとき、まっすぐ動くと2匹がすれちがう途中で重なるので、よけて回りこむ。
     a・b … 前と後の、ライオンから見たパンダの位置。通り道（直線）が中心から GAP より近いときだけ、横へふくらませる。返り値は [x, z]（パンダはその半分、ライオンは逆へ半分） */
  const GAP = .5;
  function detour(a, b, w) {
    const ax = a.A.x - a.B.x, az = a.A.z - a.B.z, bx = b.A.x - b.B.x, bz = b.A.z - b.B.z, dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1;
    const h = L < .05 ? GAP : (ax * dz - az * dx) / L, cos = (ax * bx + az * bz) / ((Math.hypot(ax, az) * Math.hypot(bx, bz)) || 1);   // h … 直線と中心との距離（符号は、どちら側を通るか）
    const side = 2 * up(h, -.13, -.07) - 1, m = side * Math.max(0, GAP - Math.abs(h)) * up(-cos, -.8, -.1) * Math.sin(PI * w);   // もともと通る側へよける。真ん中を通るときは、いつも同じ側
    const x = dz / L * m, z = -dx / L * m, rx = mix(ax, bx, w) + x, rz = mix(az, bz, w) + z, r = Math.hypot(rx, rz) || 1;
    // 向きを変えたり、となりへ回ったりしながら近づくときは、前かがみの頭どうしが当たらないように、とちゅうだけ間を広げる
    const turn = Math.max(up(-cos, -.6, 0), ...['A', 'B'].map(n => up(Math.abs(wrap(b[n].yaw - a[n].yaw)), .9, 2))), far = turn * (.28 * Math.sin(PI * w) * (1 - up(r, .6, .95)) + .16 * Math.sin(PI * w) ** 2);
    // 向かい合ったまま、横へならびに行くときも（2匹とも前かがみなので、足もとより頭が近い）
    const face = Math.max(0, -Math.cos(a.A.yaw - a.B.yaw)) * Math.max(0, -Math.cos(b.A.yaw - b.B.yaw)) * up(-cos, -.5, 0) * (1 - up(-cos, .3, .8)), wide = far + .24 * face * Math.sin(PI * w);
    return [x + rx / r * wide, z + rz / r * wide];
  }

  /* 向きの差：近いほうへ回す。ただし、まぜている途中で差が半回転をこえても、回る向きを変えない（変えると、1コマで大きく向きが飛ぶ）。
     dirs … 1つ前のコマの差（どの場面の blend〔key〕の、だれの向きか） */
  const dirs = new Map(); let live = false;
  const dyaw = (k, d, y0 = 0, x = 0, z = 0) => { let v = wrap(d); if (Math.abs(v) > 2 && Math.sin(y0 + v / 2) * x + Math.cos(y0 + v / 2) * z < 0) v -= 2 * PI * Math.sign(v);   // ほぼ真後ろを向くときは、相手（x・z の反対側）に顔を向けないほうへ回る
    if (live && k) { const o = dirs.get(k); if (o != null) v = o + wrap(d - o); dirs.set(k, v); } return v; };
  // 2つの配置をまぜる（w … b の割合）
  function blend(a, b, w, key) {
    if (w <= 0 || w >= 1) { if (live && key) ['A', 'B', 'G'].forEach(n => dirs.delete(key + n)); return w <= 0 ? a : b; }
    const [ox, oz] = detour(a, b, w), one = (n, p, q, g) => ({ x: mix(p.x, q.x, w) + g * ox, z: mix(p.z, q.z, w) + g * oz, yaw: p.yaw + dyaw(key && key + n, q.yaw - p.yaw, p.yaw, g * (a.A.x + b.A.x - a.B.x - b.B.x), g * (a.A.z + b.A.z - a.B.z - b.B.z)) * w, pitch: mix(p.pitch, q.pitch, w), lay: mix(p.lay, q.lay, w), pv: q.pv || p.pv, P: w > .5 ? q.P : p.P });
    const ride = b.ride ? { ...b.ride, w: b.ride.w * w } : a.ride ? { ...a.ride, w: a.ride.w * (1 - w) } : null;
    return { ride, A: one('A', a.A, b.A, .5), B: one('B', a.B, b.B, -.5), G: (a.G || 0) + dyaw(key && key + 'G', (b.G || 0) - (a.G || 0)) * w, holds: [...a.holds.map(h => ({ ...h, w: h.w * (1 - w) })), ...b.holds.map(h => ({ ...h, w: h.w * w }))] };
  }
  // 2匹をいっしょに ang だけ回す
  function turnBoth(s, ang) { [s.A, s.B].forEach(b => { const c = Math.cos(ang), n = Math.sin(ang), x = b.x, z = b.z; b.x = x * c + z * n; b.z = -x * n + z * c; b.yaw += ang; }); return s; }

  const stand = o => Object.assign(POSE0(), { sup: 'both', tx: .1, kL: .15, kR: .15 }, o);
  const WAIST = (w = 1) => [on('B', 'L', [.12, .11, .02], w), on('B', 'R', [-.12, .11, .02], w)];   // 向かい合って、相手の腰を両手で支える

  /* 技の時間（始まり・終わり）。次の技の準備とは重ならない */
  function span(it) {
    const r = d.res()[it.i], nx = d.tl()[it.i + 1], pre = C.KIND_TIME[it.kind].pre, end = it.kind === 'jump' ? it.key + 1.7 : it.kind === 'pspin' ? (r && !r.level ? it.key + SPIN_FAIL : it.end) + 1.6 : it.end + .1;
    return [it.key - pre, Math.min(end, nx ? nx.close : C.CONFIG.finalPose - .5)];
  }
  // 出来が決まったときに、踏み切りの時刻・回転数・回る回数などを決める
  function plan(it, r) {
    if (it.kind === 'jump' || it.kind === 'throw' || it.kind === 'twist') {
      r.R = r.fail ? 1 : r.rot; r.air = it.kind === 'jump' ? airTime(r.R) : it.kind === 'throw' ? .54 + .135 * r.R : r.fail ? .4 : .45 + .13 * r.R;   // 高さは、この滞空時間と重力から決まる
      r.takeoff = it.key - r.air;
    } else if (it.kind === 'pspin') { const D = r.level ? it.end - it.key : SPIN_FAIL; r.spinEnd = it.key + D; }
  }

  /* ペアスピンの姿勢の順番と、回った角。体を軸に近づけるほど速く回る（回る勢いは変わらない）ので、キャメルはゆっくり、立って細くなると速い。
     構えたときから回りはじめ、最後は体をひらいてゆるめる。合計はちょうど何周か */
  const SPIN_FAIL = 1.2;   // 失敗したとき、くずれるまでの秒数（karuta-figure.js の buildMotion と同じ）
  const SPIN_V = { ready: .7, camel: 1, sit: 1.25, hug: 1.65 }, spinTabs = new WeakMap();
  function spinTable(it, r) {
    let T = spinTabs.get(r); if (T) return T;
    const k = it.key, z = r.spinEnd, lv = r.level, E = C.ELEMENTS[it.el], list = lv >= 3 ? E.pos : lv === 2 ? E.pos.slice(-2) : lv ? E.pos.slice(-1) : [], a = k - .7, b0 = k - .3, step = (z - .3 - b0) / (list.length || 1);
    const steps = list.map((p, i) => [p, b0 + i * step, b0 + i * step + (i ? .5 : .65)]); if (lv) steps.push(['ready', z - .4, z]);
    const n = Math.ceil((z - a) * 120), h = (z - a) / n, g = new Float32Array(n + 1);
    const v = t => { let m = SPIN_V.ready; steps.forEach(([p, t0, t1]) => { m = mix(m, SPIN_V[p], up(t, t0, t1)); }); return m * up(t, a, k + .1) * (1 - up(t, z - (lv ? .6 : .9), z)); };
    for (let i = 1; i <= n; i++) g[i] = g[i - 1] + v(a + (i - .5) * h) * h;
    const f = 2 * PI * Math.max(1, Math.round(g[n] * (.85 + .08 * lv))) / g[n];
    T = { steps, at: t => { const x = cl((t - a) / h, 0, n), i = Math.min(n - 1, Math.floor(x)); return (g[i] + (g[i + 1] - g[i]) * (x - i)) * f; } };
    spinTabs.set(r, T); return T;
  }
  // 1周するごとの時刻（回る音に使う）
  function laps(it, r) { const T = spinTable(it, r), o = []; for (let t = it.key - .7, n = 1; t <= r.spinEnd; t += 1 / 60) if (T.at(t) >= 2 * PI * n - .02) { o.push(t); n++; } return o; }

  /* ── それぞれの技 ── */
  const MOVES = {
    // 2人でジャンプ：ならんで同じジャンプを同時に。失敗のときは、どちらか1匹が転ぶ
    jump(it, r, t) {
      const c = it.close, k = it.key, back = r.fail ? 1.35 : .5;
      const yaw = PI * up(t, c + .25, c + .75) + r.R * 2 * PI * airE(cl((t - r.takeoff + PRE) / (k + .02 - r.takeoff + PRE))) + PI * up(t, k + back, k + back + .45) - 2 * PI * r.R * (t > k + .3 ? 1 : 0);
      const pose = down => { const P = POSE0(); jumpPose(P, it, r.fail && !down ? { ...r, fail: false, n: r.need } : r, t); return P; };
      return { A: body(-.85, 0, yaw, pose(it.i % 2 === 0)), B: body(.85, 0, yaw, pose(it.i % 2 === 1)), holds: [] };
    },
    /* スロージャンプ：ライオンが、ひざと腕でパンダを押し上げながら前へ投げ、パンダは空中で回って、後ろ向きに片足で降りる。
       高さは力の順番どおり：氷をはなれる off → ライオンの腕でだんだん速く押し上げる（ps 秒・高さ y0 まで）→ 手がはなれる to → あとは重力だけで k に着氷。
       サルコウ … 向かい合い、弧をえがきながら脚をふり回して／ループ … 向かい合ったまま深く沈んで／ルッツ … ならんで後ろ向きにすべり、トウを突いて */
    throw(it, r, t) {
      const c = it.close, k = it.key, to = r.takeoff, kind = it.el === 'thLo' ? 'loop' : it.el === 'thLz' ? 'lutz' : 'sal', R = r.R, T = k - to;
      const y0 = r.fail ? .2 : .34, v0 = GRAV * T / 2 - y0 / T, ps = 2 * y0 / v0, off = to - ps, w = t - to;
      const p = cl(w / T), fly = t >= to, q = Math.max(0, t - k), high = t < off || t >= k ? 0 : t < to ? y0 * ((t - off) / ps) ** 2 : y0 + v0 * w - .5 * GRAV * w * w;
      const dip = up(t, off - .75, off - .2) * (1 - up(t, off - .12, to)), lift = up(t, off - .05, to), grip = up(t, c + .2, c + .7) * (1 - up(t, to, to + .1));
      const PA = POSE0(); jumpPose(PA, it, { ...r, takeoff: off }, t); PA.lift = high; if (high <= .001 && t < k) PA.hipY = null;
      const s = { holds: [] };
      const PB = stand({ kL: .25 + .85 * dip, kR: .25 + .85 * dip, tx: .3 + .16 * dip - .28 * lift, hdx: -.18 - .2 * lift, k: 14 });
      if (kind === 'lutz') {
        s.A = body(-.2, .08, PI, PA); s.B = body(.22, -.06, PI, Object.assign(PB, { sup: 'R', lL: [.35, 0, -.1] }));
        s.holds.push(on('B', 'R', [-.08, .11, -.08], grip), join('L', 'L', [0, -.12 + .1 * lift, -.3 + .2 * lift], grip));
      } else {
        s.A = body(-.07, .28, PI, PA); s.B = body(.07, -.28, 0, PB);
        if (t < off) { PA.tx = .1 + .02 * dip; PA.hdx = -.05; PA.hdy = 0; } PB.tx = .12 + .03 * dip - .12 * lift;   // 顔がぶつからないように、少し左右にずれて、2匹とも体を起こしたままひざで沈む
        const sh = grip * (1 - up(t, off, off + .08));   // パンダは、氷をはなれるときに肩から手をはなす
        s.holds.push(...WAIST(grip), on('A', 'L', [.14, .42, .05], sh), on('A', 'R', [-.14, .42, .05], sh));
        if (t < off && kind === 'loop') { PA.lL = [-.75, 0, .22]; PA.kL = .9; PA.lR = [-.2 - .6 * dip, 0, .04]; PA.kR = .4 + 1.1 * dip; PA.fR = 0; PA.sup = 'R'; }
        if (t < off && kind === 'sal') { const g = up(t, off - .5, off); PA.lL = [.8 - 1.6 * g, 0, -.35 * (1 + Math.sin(PI * g))]; PA.kL = .15 + .5 * g; }
        // 回る向きへ、弧をえがいて勢いをつける（刃が横すべりしない大きさまで）
        turnBoth(s, -(kind === 'sal' ? .6 : .3) * up(t, off - 1.35, off - .75) * (1 - up(t, off - .6, to)));
      }
      // 投げる勢い：手をはなすまでに、だんだん速く前へ押し出す（いきなり最高速にならない）
      const pz = .22, vz = (1.55 - s.A.z) / (T + pz / 2), push = t < to ? .5 * vz / pz * Math.max(0, w + pz) ** 2 : vz * pz / 2;
      s.A.z += push; s.B.z += .8 * (push + (t > to ? vz * .25 * (1 - Math.exp(-w / .25)) : 0));
      if (fly) {
        const A0 = [s.A.x, s.A.z];
        s.A.x = mix(A0[0], -.2, p); s.A.z = mix(A0[1], 1.55, p) + vz * .35 * (1 - Math.exp(-q / .35));   // 降りたあとも、飛んできた勢いのまま流れて、だんだんゆるむ
        s.A.yaw = PI + (t < k ? R * 2 * PI * airE(p) : (R % 1) * 2 * PI) + (t > k ? wrap(-(R % 1) * 2 * PI) * up(q, .1, .5) : 0);
        // 投げたライオン：腕をふりぬき → 腕をおろしながら、すべってあとを追う → 着氷を見とどけて、片手を上げてたたえる
        if (w < .38) s.B.P = stand({ sup: 'R', lL: [.4 * up(w, 0, .3), 0, -.12], kL: .2, kR: .22, tx: 0, hdx: -.42, aL: [-2.15, 0, -.25], aR: [-2.15, 0, .25], eL: .12, eR: .12, k: 14 });
        else {
          const G = glide(t); Object.assign(G, { hdx: -.32 * (1 - up(t, k - .35, k)), k: 7 });
          if (r.fail && q > .05) Object.assign(G, { aL: [-1.3, 0, -.5], aR: [-1.3, 0, .5], tx: .3, hdx: .1 });
          else if (q > .15) Object.assign(G, { aL: [-2.35, 0, -.6], aR: [-.25, 0, 1.35], eL: .2, eR: .2 });
          else Object.assign(G, { aL: [-.75, 0, -.75], aR: [-.75, 0, .75], eL: .25, eR: .25 });
          s.B.P = G;
        }
        s.B.x = mix(s.B.x, .15, up(t, to + .2, to + 1.1)); s.B.z = mix(s.B.z, -.3, up(t, to + .1, k + .3)); if (kind === 'lutz') s.B.yaw = PI * (1 + up(t, to + .1, to + .6));
      }
      return s;
    },
    /* ツイストリフト：ライオンがパンダを頭の上へ投げ上げ、パンダは空中で脚をひらいてから細くなって横に回り、腰を受けとめてもらって氷に降りる */
    twist(it, r, t) {
      const c = it.close, k = it.key, to = r.takeoff, R = r.fail ? 0 : r.R, T = k - to, p = cl((t - to) / T), air = t >= to && t < k;
      /* 高さ：腕でだんだん速く押し上げ（ps 秒）→ 手をはなした高さ y0 から投げ上げ（重力だけ）→ y1 で受けとめ、落ちてきた勢いを腕とひざで吸収しながら氷へ（dn 秒） */
      const y0 = r.fail ? .22 : .54, y1 = r.fail ? .18 : .36, v0 = (y1 - y0) / T + GRAV * T / 2, v1 = GRAV * T - v0, ps = Math.min(.45, 2 * y0 / v0), dn = Math.min(.7, 2.9 * y1 / v1), off = to - ps;
      const w = t - to, h1 = cl((t - k) / dn), high = t < off ? 0 : t < to ? y0 * ((t - off) / ps) ** 2 : t < k ? y0 + v0 * w - .5 * GRAV * w * w : Math.max(0, y1 * (1 + 2 * h1) * (1 - h1) * (1 - h1) - v1 * dn * h1 * (1 - h1) * (1 - h1));
      const dip = up(t, off - .5, off - .1) * (1 - up(t, off, to)), set = t < k ? 1 : high / y1;
      const PA = POSE0(); jumpPose(PA, it, { ...r, fail: false, takeoff: off }, Math.min(t, k - .001)); PA.lift = high; PA.lean = 0; PA.hipY = high > .001 ? HIP : null;
      const sp0 = .16;   // 脚をひらきはじめる時：足がライオンの頭より高くなってから（2回転は低いので、ひらかない）
      if (t > off - .14 && p <= sp0) Object.assign(PA, { lL: [-.22, 0, -.04], lR: [-.16, 0, .04], kL: .12, kR: .1, k: 18 });   // 上がる間は脚をそろえてのばす（後ろにいるライオンに足が当たらないように）
      if (t >= to) {
        if (p > sp0 && p < sp0 + .18 && R > 2) { PA.lL = [0, 0, -1.15]; PA.lR = [0, 0, 1.15]; PA.kL = PA.kR = 0; PA.aL = [-.2, 0, -1.6]; PA.aR = [-.2, 0, 1.6]; PA.eL = PA.eR = .1; PA.k = 20; }   // 脚を左右に大きくひらく
        else if (p > .8) Object.assign(PA, { lL: [.1, 0, -.05], lR: [.05, 0, .05], kL: .25 * set, kR: .1, tx: .04 + .1 * set, hdx: .16 * set, aL: [-1.1, 0, -.35], aR: [-1.1, 0, .35], eL: .3, eR: .3, k: 16 });
        if (t >= k && h1 >= 1) PA.kR = .1 + .5 * Math.exp(-(t - k - dn) * 5) * up(t, k + dn, k + dn + .1);
        if (r.fail && t > k - .1) PA.tz = .18 * Math.sin((t - k) * 20) * Math.exp(-(t - k) * 2.5);
      }
      const yaw = t < to ? 0 : air ? (2 * PI * R + PI) * airE(p) : PI;
      const hi = up(t, off, to) * (t < k ? 1 : up(high, 0, y1)), bend = t < k ? 0 : up(t, k, k + dn * .6) * (1 - up(t, k + dn, k + dn + .5)), grip = Math.max(up(t, c + .2, c + .7) * (1 - up(t, to + .02, to + .14)), up(t, k - .13, k) * (1 - up(t, k + .75, k + 1.1)));
      const B = stand({ kL: .25 + .75 * dip + .55 * bend, kR: .25 + .75 * dip + .55 * bend, tx: (t < to ? .34 : .14) + .12 * dip - (t < to ? .32 : .12) * hi, hdx: -.2 - .3 * hi, aL: hi > .3 ? [-2.3, 0, -.3] : [-1.0, 0, -.2], aR: hi > .3 ? [-2.3, 0, .3] : [-1.0, 0, .2], eL: .1, eR: .1, k: 16 });
      // はじめは後ろから、受けとめるときは向かい合わせ：手をそえる側が入れかわる
      const h = t < k - .2 ? [on('B', 'L', [-.12, .11, -.03], grip), on('B', 'R', [.12, .11, -.03], grip)] : [...WAIST(grip), on('A', 'L', [.14, .43, .05], grip * up(.52 - high, 0, .1)), on('A', 'R', [-.14, .43, .05], grip * up(.52 - high, 0, .1))];
      const sd = .05 * up(t, to, k), gap = r.fail ? 0 : up(p, 0, .3) * (1 - up(p, .55, 1));   // sd … 受けとめるときは、少し左右にずれて、顔がぶつからないように。gap … 脚をひらいて閉じる間、ライオンの頭からはなれておく
      return { A: body(-sd, mix(.19, .23, p) + .11 * gap, yaw, PA), B: body(sd, -.22 - .08 * gap + .04 * up(t, to, k) - .06 * up(t, k + .1, k + .8), 0, B), holds: h };
    },
    /* リフト：ライオンがパンダの腰を両手で支え、自分の肩を中心にした弧をえがいて頭の上へ押し上げる。上では、パンダの重心（腰のあたり）が、ライオンのまっすぐな腕と足の真上に来る。
       途中は重さが前にかかるので、ライオンは体を後ろへかたむけてつり合いをとる（P.load）。パンダの位置は、ライオンの実際の肩から決める（ride）ので、手が離れない。
       上がったまま、すべりながら回る。レベル3からは脚を左右にひらき、片手リフト（とレベル4）は途中で片手をはなす */
    plift(it, r, t) {
      if (C.ELEMENTS[it.el].press) return MOVES.press(it, r, t);
      const k = it.key, e = span(it)[1], lv = r.level, E = C.ELEMENTS[it.el];
      const raise = up(t, k - .7, k + .4) * (1 - up(t, e - 1.6, e - .5)), u = lv ? raise : .2 * up(t, k - .7, k - .1) * (1 - up(t, k + .1, k + .7)), k2 = k + .25, D = e - 1.7 - k2;   // 上げ下げは1秒ほどかけて
      const G = lv ? 2 * PI * (lv >= 3 ? 2 : 1) * trapE(.25, .25)(cl((t - k2) / D)) : 0, mid = lv ? up(t, k2 + D * .2, k2 + D * .36) * (1 - up(t, k2 + D * .76, k2 + D * .94)) : 0;
      const one = (E.one && lv >= 2) || lv === 4 ? mid : 0, beat = Math.sin(PI * (t - C.MUSIC.beat0) / C.MUSIC.beat / 2) * mid;
      const th0 = -.62, th = mix(th0, PI / 2, u), rr = FULL * (.925 + .095 * one), ry = rr * Math.sin(th), rz = rr * Math.cos(th), high = u > .3, off = u > .004;
      const jumpDip = up(t, k - 1.15, k - .8) * (1 - up(t, k - .75, k - .5)), landDip = lv ? .5 * up(t, e - .75, e - .5) * (1 - up(t, e - .45, e)) : 0;
      const PA = high
        ? Object.assign(POSE0(), { tx: -.34 * u, hdx: -.55 * u, lL: [.28 * u, 0, -.05], lR: [.28 * u, 0, .05], kL: .06, kR: .06, fL: .5, fR: .5, aL: [-.5, 0, -1.55 - .1 * beat], aR: [-.5, 0, 1.55 + .1 * beat], eL: .15, eR: .15, k: 6 })
        : stand({ kL: .15 + .8 * jumpDip + landDip, kR: .15 + .8 * jumpDip + landDip, tx: .05, aL: [-1.2, 0, -.2], aR: [-1.2, 0, .2], k: 11 });
      if (off && !high) Object.assign(PA, { lL: [.12, 0, -.04], lR: [.05, 0, .04], kL: .3, kR: .15, fL: .45, fR: .45 });
      if (lv >= 3 && mid > .15) { PA.lL = [.3, 0, -.85 - .08 * beat]; PA.lR = [.3, 0, .85 + .08 * beat]; }   // 左右同じにひらくので、つり合いはくずれない
      else if (lv === 2 && mid > .15) { PA.lL = [.35, 0, -.05]; PA.kL = 1.2; }
      if (!lv && off) PA.tz = .12 * Math.sin((t - k) * 16) * Math.exp(-Math.max(0, t - k) * 2.5);
      PA.lift = off ? Math.max(.002, rr * (Math.sin(th) - Math.sin(th0))) : 0; PA.hipY = off ? HIP : null;
      const dip = up(t, k - 1.15, k - .8) * (1 - up(t, k - .7, k - .05)) + landDip * 1.2;
      const PB = stand({ lL: [-.36 * u, 0, -.07], lR: [.2 * u, 0, .07], kL: .22 + .75 * dip, kR: .2 + .75 * dip, tx: .1 + .06 * dip - .08 * u, hdx: -.1 - .3 * u, aL: [-1.0 - 1.9 * u, 0, -.1], aR: [-1.0 - 1.9 * u, 0, .1], k: 11 });   // 足を前後にひらいて、しっかり立つ
      PB.load = { w: .85 * up(u, 0, .16), y: .395 + ry, z: rz };
      if (one > .25) PB.aL = [-.3, 0, -1.5 - .1 * beat];
      const sh = 1 - up(u, .28, .5);   // はじめと終わりは、パンダがライオンの肩に手を置く
      const holds = [on('B', 'L', [.115, .11, .01], 1 - one), on('B', 'R', [-.115 * (1 - one), .11, .01 + .09 * one]), on('A', 'L', [.14, .43, .05], sh), on('A', 'R', [-.14, .43, .05], sh)];
      return { A: body(0, mix(.18, 0, u), PI, PA, { pitch: 1.5 * up(u, .12, 1) }), B: body(0, mix(-.18, 0, u), 0, PB), G, holds, ride: { y: ry, z: rz, w: up(u, 0, .16) } };
    },
    /* ペアリフト（E.press）：向かい合って両手を組み、パンダが踏み切るのに合わせて、ライオンがひざと腕で頭の上へ押し上げる。上では、2匹のひじがまっすぐのび、
       パンダは腰の横で手を押して体を起こす。手・肩・重心が、ライオンの足の真上に1列にならぶ（重さを骨で支える形）。脚を大きくひらいて、すべりながら回る */
    press(it, r, t) {
      const k = it.key, e = span(it)[1], lv = r.level;
      const u = lv ? up(t, k - .75, k + .4) * (1 - up(t, e - 1.7, e - .55)) : .24 * up(t, k - .7, k - .15) * (1 - up(t, k + .05, k + .65)), k2 = k + .3, D = e - 1.8 - k2;
      const G = lv ? 2 * PI * (lv >= 3 ? 2 : 1) * trapE(.25, .25)(cl((t - k2) / D)) : 0, mid = lv ? up(t, k + .1, k + .5) * (1 - up(t, e - 2.1, e - 1.6)) : 0, half = up(t, k2 + D * .42, k2 + D * .54) * (1 - up(t, e - 2.3, e - 1.8)), open = lv ? up(u, .5, .82) : 0;   // half … 後半は脚を前後に（おりる前にもどす）。open … 脚は、ライオンの頭の上を通る前にひらき、おりて前へ出てから閉じる
      const top = FULL * 1.93, sy = top * u, z = .34 * (1 - up(u, .7, 1)) + .1 * Math.sin(PI * cl(u / .75));   // sy・z … ライオンの肩から見た、パンダの肩の高さと前への出（頭をよけて、上で真上に入る）
      const dip = up(t, k - 1.2, k - .85) * (1 - up(t, k - .75, k - .3)), land = lv ? up(t, e - .8, e - .55) * (1 - up(t, e - .5, e)) : 0, off = u > .004;
      const PA = off
        ? Object.assign(POSE0(), { tx: .12 + .1 * Math.sin(PI * u), hdx: -.2 * u, lL: [-.25, 0, -.06], lR: [-.12, 0, .06], kL: .75 * Math.sin(PI * u) + .15, kR: .5 * Math.sin(PI * u) + .1, fL: .55, fR: .55, aL: [-.5, 0, -.2], aR: [-.5, 0, .2], k: 8 })
        : stand({ kL: .15 + .85 * dip + .55 * land, kR: .15 + .85 * dip + .55 * land, tx: .06 + .04 * dip, aL: [-1.1, 0, -.2], aR: [-1.1, 0, .2], k: 11 });
      if (open > .01) {   // 上での姿勢：脚を左右にひらく（ライオンの頭をまたぐ形）。レベル3・4は大きくひらき、後半は前後にひらいて胸をそらす
        const wd = lv >= 3 ? 1.25 : 1.0, hf = lv >= 3 ? half : 0, a = { lL: [mix(-.35, -1.35, hf), 0, mix(-wd, -.2, hf)], kL: .05, lR: [mix(-.35, 1.15, hf), 0, mix(wd, .2, hf)], kR: mix(.05, .25, hf) };
        ['L', 'R'].forEach(S => { PA['l' + S] = PA['l' + S].map((v, i) => mix(v, a['l' + S][i], open)); PA['k' + S] = mix(PA['k' + S], a['k' + S], open); });
        PA.tx = mix(PA.tx, .02 - .14 * hf, open); PA.hdx = -.2 * open; PA.k = 14;
      }
      if (!lv && off) PA.tz = .1 * Math.sin((t - k) * 13) * Math.exp(-Math.max(0, t - k) * 2.5);
      PA.lift = off ? Math.max(.002, sy) : 0; PA.hipY = off ? HIP : null;
      const bend = dip + .75 * land, PB = stand({ lL: [-.34 * u, 0, -.07], lR: [.2 * u, 0, .07], kL: .22 + .8 * bend, kR: .2 + .8 * bend, tx: .1 + .06 * bend - .08 * u, hdx: -.12 - .16 * u, aL: [-1.1 - 1.9 * u, 0, -.08], aR: [-1.1 - 1.9 * u, 0, .08], k: 11 });
      PB.load = { w: .85 * up(u, 0, .16), y: .395 + sy - .2, z };
      return { A: body(0, mix(.2, 0, u), PI, PA), B: body(0, mix(-.2, 0, u), 0, PB), G, holds: [join('L', 'R', [0, -.1 * (1 - up(u, 0, .4)), 0]), join('R', 'L', [0, -.1 * (1 - up(u, 0, .4)), 0])], ride: { y: sy, z, w: up(u, 0, .16), at: .395 } };
    },
    /* デススパイラル：ライオンは後ろのトウを氷に刺して軸になり、深くしゃがんで体を後ろへ引く。パンダは片足の深いエッジで、体を円の内側（ライオンのほう）へ氷すれすれまでたおし、まわりを後ろ向きにすべる（向かい合って、パンダは後ろ向きに入る）。
       つり合い：パンダが外へ引く力と重さを、のびきった2匹の腕と、ライオンの後ろへ引いた重心で受ける（PB.load）。刃は、すべる向き（円にそう向き）。上の足は氷からはなし、胸は上へ向けて背中をそらす */
    death(it, r, t) {
      const k = it.key, e = span(it)[1], lv = r.level, u = up(t, k - .7, k + .6) * (1 - up(t, lv ? e - 1.35 : k + .8, lv ? e - .3 : k + 1.7)), a = k - .45, D = e - .3 - a, uy = up(t, k - .7, k + .6) * (1 - up(t, lv ? e - .85 : k + .8, lv ? e : k + 1.7));   // uy … 向き。起き上がるときは、回り終わるまで刃を円にそわせておく
      const G = 2 * PI * (lv >= 3 ? 2 : 1) * trapE(.26, .26)(cl((t - a) / D)), low = lv ? 1.12 + .05 * lv : .45;
      const PA = Object.assign(POSE0(), { sup: 'L', hipY: null, lL: [-.12 * u, -.5 * u, -.16 * u], kL: .1 + .16 * u, fL: -.05 - .06 * u, lR: [-.1 * u, -.15 * u, .1 + .12 * u], kR: .3 - .1 * u, fR: .5 * u,
        tx: .08 - .34 * u, ty: .4 * u, tz: .14 * u, hdx: -.55 * u, hdz: .3 * u, aL: [-.9 - 1.8 * u, 0, -.25], aR: [-.3, 0, 1.4 + .35 * u], eR: .15, k: 9 });
      if (!lv && t > k + .3) PA.tz = .2 * Math.sin((t - k) * 18) * Math.exp(-(t - k - .3) * 2);
      const PB = Object.assign(POSE0(), { sup: 'both', lL: [-.15 - 1.2 * u, 0, -.06 - .08 * u], kL: .25 + .75 * u, fL: -.1 + .45 * u, lR: [-.15 - .75 * u, 0, .06 + .16 * u], kR: .25 + 1.65 * u, fR: -.1 + .1 * u,
        tx: .14 - .1 * u, ty: .35 * u, hdx: .12 * u, hdy: -.25 * u, aL: [-1.3, 0, -.1], aR: [.15 * u - .2, 0, 1.35], eR: .3, k: 9 });
      PB.load = { w: .35 * u, y: .35, z: .75 };
      return { A: body(0, mix(.42, FULL * 1.98 + (HIP + .3) * Math.sin(low), u), mix(-PI, -.85, uy), PA, { lay: low * u }), B: body(0, mix(-.42, .2, u), 0, PB), G, holds: [join('L', 'L', [0, 0, 0])] };
    },
    /* ペアスピン：2匹で1つの軸のまわりを回る。片手を相手の背にそえて近くに寄り（離れていると、外へ飛ばされる）、刃はいつも円にそう向き。
       入り … 大きく構えたまま回りはじめ、近づきながら姿勢に入る／キャメル … たがいちがいに体をたおす／シット … 低くしゃがむ／最後は、だき合うように立つ。回る速さは spinTable */
    pspin(it, r, t) {
      const lv = r.level, T = spinTable(it, r), G = T.at(t), z = r.spinEnd;
      const at = pos => {
        const P = POSE0(), Q = POSE0(); P.k = Q.k = 10;
        const pair = (x, holds) => ({ A: body(-x, 0, PI, P), B: body(x, 0, 0, Q), G: 0, holds });
        const backs = (y, w = 1) => [on('B', 'L', [-.075, y, -.075], w), on('A', 'L', [-.075, y, -.075], w)];   // たがいに、相手の背に片手をそえる
        if (pos === 'hug') {   // 腰から上は向き合い、足首から下は円にそう向き。ライオンは腰を支え、パンダは背をそらして両手を頭の上へ
          Object.assign(P, { ty: -.2, tx: -.14, hdx: -.26, lR: [0, .8, .02], kR: .06, lL: [.34, 0, -.02], kL: 1.05, fL: .55, aL: [-2.75, 0, -.32], aR: [-2.75, 0, .32], eL: .45, eR: .45 });
          Object.assign(Q, { ty: -.2, tx: .1, hdx: -.08, lR: [-.08, .8, .02], kR: .18, lL: [.3, 0, -.02], kL: .8, fL: .5, aL: [-1.1, 0, 0], aR: [-1.1, 0, 0] });
          return { A: body(-.16, 0, PI - .8, P), B: body(.16, 0, -.8, Q), G: 0, holds: WAIST() };
        }
        if (pos === 'ready') {
          [P, Q].forEach(p => Object.assign(p, { tx: .22, hdx: -.12, lR: [-.3, 0, .03], kR: .6, lL: [.5, 0, -.12], kL: .3, fL: .5, aL: [-.7, 0, -.7], aR: [-.35, 0, 1.45], eR: .25, lean: .06 }));
          return pair(.27, backs(.2));
        }
        [P, Q].forEach(p => {
          if (pos === 'camel') Object.assign(p, { tx: 1.08, hdx: -.75, hdy: -.15, lR: [-.06, 0, 0], kR: .12, lL: [1.5, 0, 0], kL: .08, fL: .6, aL: [-.9, 0, -.6], aR: [-.1, 0, 1.4], eR: .2, lean: .05 });
          else Object.assign(p, { tx: .62, hdx: -.4, lR: [-1.45, 0, .05], kR: 1.75, lL: [-1.4, 0, -.05], kL: .1, fL: .5, aL: [-.8, 0, -.6], aR: [-1.3, 0, .25], eR: .3, lean: .05 });
        });
        return pos === 'camel' ? pair(.225, backs(.13)) : pair(.21, backs(.2));
      };
      let s = at('ready');
      if (lv) T.steps.forEach(([pos, t0, t1]) => { const w = up(t, t0, t1); if (w > 0) s = blend(s, at(pos), w); });
      else {   // 失敗：回りはじめで軸がぶれ、両足をついて止まる
        const w = up(t, it.key - .1, it.key + .2) * (1 - up(t, z - .1, z + .5)), q = t - it.key;
        [s.A.P, s.B.P].forEach((P, j) => { P.tz = .2 * w * Math.sin(q * 8 + j * 1.3); P.tx += .16 * w; P.aR = [-.6 - .5 * w, 0, 1.6]; if (q > .45) { P.sup = 'both'; P.lL = [-.2, 0, -.16]; P.lR = [-.2, 0, .1]; P.kL = P.kR = .45; P.fL = P.fR = 0; P.lean = 0; } });
      }
      /* 出：刃が横すべりしないように、(1) パンダは、回る勢いのまま、次の組み方の向きまでその場で回る（足の位置は動かない）→ (2) ならんだまま刃の向きにすべり出す
         → (3) 速さが出てから離れる（layout で、次の組み方へまぜはじめるのは z + .6 から） */
      const w = up(t, z - .3, z + .15);
      if (w > 0) {
        const back = Math.abs(wrap(formAt(it.i + 1)(t).A.yaw)) > 1, P = POSE0(), Q = POSE0(), v = up(t, z - .2, z + .45);   // back … 次の組み方で、パンダは後ろ向き
        [P, Q].forEach(p => Object.assign(p, { k: 9, tx: .2, hdx: -.12, lR: [-.2, 0, .03], kR: .4, lL: [.42, 0, -.12], kL: .15, fL: .5, aL: [-.45, 0, -1.2], aR: [-.45, 0, 1.2], eL: .25, eR: .25 }));
        const yaw = s.A.yaw;
        s = blend(s, { A: body(-.27, 0, PI, P), B: body(.27, 0, 0, Q), G: 0, holds: [join(back ? 'L' : 'R', 'L', [0, -.2, 0], back ? 1 : up(t, z + .1, z + .45))] }, w);
        s.A.yaw = yaw + wrap(PI - yaw) * w + (back ? 0 : PI * v);
      }
      // だき合うとき、2匹は向き合うほうへ .8 だけ向きを変える。その分だけ軸の回りを進めて、体の回転がゆるんで見えないようにする
      s.G = G + .8 * T.steps.reduce((w, [p, t0, t1]) => mix(w, p === 'hug' ? 1 : 0, up(t, t0, t1)), 0); return s;
    },
  };
  // 技の始まりと終わりを、ふだんの組み方とつなぐ時間
  const IN = { jump: .6, throw: .8, twist: .7, plift: .55, death: .5, pspin: .95 }, OUT = { jump: .6, throw: 1.25, twist: .55, plift: .4, death: .4, pspin: .45 }, TAIL = { throw: .4, twist: .6, plift: .8, death: .6 };

  // 最初と最後のポーズは、リンクの真ん中（カメラ）のほうを向いて、ならんで手をつなぐ
  let D0 = 0, D1 = 0;
  function begin() {
    const face = t => { const q = pathAt(sAt(t), 0, {}); return wrap(Math.atan2(-q.x, -q.z) - q.yaw); };
    D0 = face(0); D1 = face(C.CONFIG.finalPose);
  }
  const ends = (t, pose, off) => { const A = POSE0(), B = POSE0(); pose(A, t); pose(B, t); return { A: body(-.42, 0, 0, A), B: body(.44, 0, 0, mirror(B)), holds: [join('R', 'L', off)] }; };

  function layout(t) {
    const tl = d.tl(), res = d.res(), fp = C.CONFIG.finalPose;
    if (t < 1.3) return { ...ends(Math.max(0, t), openingPose, [0, -.28, .1]), F: D0 * (1 - up(t, 1.1, 1.9)) };
    const n = tl.filter(it => t >= it.key).length;
    let s = formAt(n)(t);
    if (n) { const w = up(t, tl[n - 1].key, tl[n - 1].key + .9); if (w < 1) s = blend(formAt(n - 1)(t), s, w, 'form' + n); }
    if (t < 2.2) s = blend(ends(t, openingPose, [0, -.28, .1]), s, up(t, 1.3, 2.2), 'open');
    // 技のあと、次の技までに余裕があれば、ゆっくり次の組み方へ移る（tail 秒だけ長く）
    const tail = (i, b) => { const nx = tl[i.i + 1]; return Math.max(0, Math.min(TAIL[i.kind] || 0, (nx ? nx.close : fp - .8) - b)); };
    const it = tl.find(i => { if (!res[i.i]) return false; const [a, b] = span(i); return t >= a && t < b + tail(i, b); });
    if (it) { const [a, b0] = span(it), more = tail(it, b0), b = b0 + more, out = it.kind === 'pspin' ? cl(b - res[it.i].spinEnd - .6, .45, 1) : OUT[it.kind] + more, w = Math.min(up(t, a, a + IN[it.kind]), 1 - up(t, b - out, b)); s = blend(s, MOVES[it.kind](it, res[it.i], t), w, 'move' + it.i); }
    if (t > fp - .8) s = blend(s, ends(t, finalPose, t > C.CONFIG.musicEnd + .4 ? [0, -.26, .08] : [0, .36, .12]), up(t, fp - .8, fp - .15), 'end');
    s.F = D0 * (1 - up(t, 1.1, 1.9)) + D1 * up(t, fp - .8, fp - .2);
    return s;
  }

  /* ── 手を合わせる：姿勢（applyPose）が決めた手の位置から、つなぐ所へ、手の「位置」をなめらかに寄せ、最後に肩・肘の角度を求める。
     腕の長さは変えない。手の速さは体に対して HAND_V まで（1秒に進む長さ）なので、つなぐ相手が変わっても急に動かない ── */
  const HAND_V = 7, SOFT = .022;   // SOFT … 腕がのびきる手前から、ひじをゆっくりのばす（急に「カクッ」とのびないように）
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q0 = new THREE.Quaternion(), DN = new THREE.Vector3(0, -1, 0), FULL = UPARM + LOW, FOLD = .13;
  // 今の姿勢の、肩から見た手の位置（h）と肘の向き（n）を読む
  function readArm(f, S) {
    const arm = f['arm' + S], u = arm.userData, o = u.hold ??= { h: new THREE.Vector3(), n: new THREE.Vector3(), w: 0, ph: null, pn: null };
    v0.copy(DN).multiplyScalar(UPARM).applyQuaternion(arm.quaternion);
    o.h.copy(DN).multiplyScalar(LOW).applyQuaternion(u.elbow.quaternion).applyQuaternion(arm.quaternion).add(v0);
    v1.copy(o.h).normalize(); o.n.copy(v0).addScaledVector(v1, -v0.dot(v1)); if (o.n.lengthSq() < 1e-7) o.n.set(0, 0, 0); else o.n.normalize();
    o.w = 0;
  }
  // 手を世界座標 to へ寄せる（w … どのくらい寄せるか）
  function reach(f, S, to, w) {
    const arm = f['arm' + S], o = arm.userData.hold;
    f.torso.worldToLocal(v0.copy(to)).sub(arm.position); o.h.lerp(v0, w); o.w = Math.max(o.w, w);
  }
  // 手の位置から、肩と肘の角度を決める
  function solveArm(f, S, dt) {
    const arm = f['arm' + S], o = arm.userData.hold, s = S === 'L' ? -1 : 1;
    if (o.ph) { v1.subVectors(o.h, o.ph); const l = v1.length(), m = HAND_V * Math.max(dt, .001); if (l > m) o.h.copy(o.ph).addScaledVector(v1, m / l); }
    let L = o.h.length(); if (L < 1e-4) { o.h.set(0, -.01, .1); L = o.h.length(); }
    v0.copy(o.h).divideScalar(L); L = Math.max(FOLD, L > FULL - SOFT ? FULL - SOFT * Math.exp(-(L - FULL + SOFT) / SOFT) : L); (o.ph ??= new THREE.Vector3()).copy(v0).multiplyScalar(L);
    const en = Math.acos(cl((L * L - UPARM * UPARM - LOW * LOW) / (2 * UPARM * LOW), -1, 1));
    v1.set(s * .7, -.6, -.35).normalize().multiplyScalar(Math.max(.02, o.w)).addScaledVector(o.n, 1 - o.w);   // つなぐときの肘は外・下へ
    if (o.pn) v1.normalize().multiplyScalar(1 - Math.exp(-dt * 14)).addScaledVector(o.pn, Math.exp(-dt * 14));
    v1.addScaledVector(v0, -v1.dot(v0)); if (v1.lengthSq() < 1e-6) v1.set(s, 0, 0).addScaledVector(v0, -v0.x * s); v1.normalize(); (o.pn ??= new THREE.Vector3()).copy(v1);
    const ph = Math.atan2(LOW * Math.sin(en), UPARM + LOW * Math.cos(en));
    v2.copy(v0).multiplyScalar(Math.cos(ph)).addScaledVector(v1, Math.sin(ph)); v3.copy(v0).multiplyScalar(Math.cos(en - ph)).addScaledVector(v1, -Math.sin(en - ph));
    arm.quaternion.setFromUnitVectors(DN, v2); arm.userData.elbow.quaternion.setFromUnitVectors(DN, v3.applyQuaternion(q0.copy(arm.quaternion).invert()));
  }
  /* つなぐ手の行き先：2人の腕がとどく範囲（肩を中心にした球）の中で、ねらいの所にいちばん近い点 */
  const pullIn = (p, c, R) => { v1.subVectors(p, c); const l = v1.length(); if (l > R) p.copy(c).addScaledVector(v1, R / l); };
  // とどかないとき：2匹を水平に近づける。a・b … 肩（または手をそえる所）の世界座標、max … とどく長さ、w … つないでいる強さ
  function closer(fa, fb, a, b, max, w) {
    const dx = b.x - a.x, dz = b.z - a.z, h = Math.hypot(dx, dz), dy = b.y - a.y, want = Math.sqrt(Math.max(.04, max * max - dy * dy)), g = (h - want) * (1 - up(h - want, .12, .45)) * w * w / 2;   // まだ遠いときは引きよせない（いきおいで行きすぎて、ぶつかるため）
    if (g <= 0 || h < 1e-4) return;
    const x = dx / h * g, z = dz / h * g; fa.root.position.x += x; fa.root.position.z += z; fb.root.position.x -= x; fb.root.position.z -= z;
    fa.root.updateWorldMatrix(false, true); fb.root.updateWorldMatrix(false, true);
  }

  /* 信頼しあう2匹（ユーザー要望 2026-12-27）：動きの中で、相手を見る・息を合わせる・手を差しのべる。
     A・B … パンダ・ライオンが相手の顔を見る強さ（0〜1）、nod … 技の前の合図（2匹が同時に小さくうなずき、ひざを沈める）、offer … はなれているときに、相手へ手を差しのべる強さ、smile … ほほえむ */
  const win = (t, a, b, ra, rb) => up(t, a, a + ra) * (1 - up(t, b - rb, b));
  function bond(t, s) {
    const o = { A: 0, B: 0, nod: 0, offer: 0, smile: false }, tl = d.tl(), res = d.res(), fp = C.CONFIG.finalPose, on = (a, b = a) => { o.A = Math.max(o.A, a); o.B = Math.max(o.B, b); };
    // ふだん：向かい合っているときは見つめ合い、ならんですべるときは、ときどき目を合わせる
    const face = Math.max(0, -Math.cos(s.A.yaw - s.B.yaw)), u = ((t - 1.2) % 4.4 + 4.4) % 4.4;
    if (t > 2 && t < fp - 1) on(Math.max(.85 * face, .8 * win(u, .2, 2, .5, .6)));
    for (const it of tl) {
      const r = res[it.i]; if (!r) continue;
      const [a, b] = span(it), k = it.key, bad = r.fail || r.level === 0; if (t < a - 1.2 || t > b + 2.4) continue;
      const cue = win(t, a - .95, a + .3, .35, .35); on(cue); o.offer = Math.max(o.offer, cue); o.nod = Math.max(o.nod, win(t, a - .6, a + .1, .3, .35));   // 技の前：目を合わせ、いっしょに息をすう
      // 投げる・持ち上げる側は、相手が氷にもどるまで目をはなさない。もどったパンダは、ライオンを見る
      if (it.kind === 'throw') on(win(t, k + .7, k + 2.3, .4, .5), win(t, a, k + 2.3, .3, .5));
      else if (it.kind === 'twist') on(win(t, k + .05, k + 1.9, .35, .5), win(t, a, k + 1.9, .3, .5));
      else if (it.kind === 'plift') on(win(t, b - 1.1, b + 1, .4, .5), .8 * win(t, a, b + 1, .4, .5));
      else if (it.kind === 'death') on(.8 * win(t, a, b + .8, .5, .5));
      else if (it.kind === 'pspin') on(win(t, r.spinEnd - .1, r.spinEnd + 1.7, .4, .5));
      else { const w = win(t, k + .55, k + 2.2, .4, .5); on(w); o.offer = Math.max(o.offer, w); }
      const e = it.kind === 'plift' || it.kind === 'death' ? b - .4 : it.kind === 'pspin' ? r.spinEnd : k + .6;
      if (!bad && t > e && t < e + 1.9) o.smile = true;
    }
    if (t < 1.4) on(win(t, .1, 1.2, .3, .4));                                 // はじまり：目を合わせてから、すべり出す
    if (t > fp - .2) { on(win(t, fp + .05, fp + 1.25, .35, .5)); on(.9 * win(t, C.CONFIG.musicEnd + .7, C.CONFIG.musicEnd + 2.6, .4, .6)); }   // 最後のポーズ：まず見合って、それから客席へ
    return o;
  }
  // 合図と、差しのべる手を、姿勢に足す
  function applyBond(s, o) {
    [[s.A, s.B], [s.B, s.A]].forEach(([m, y]) => {
      const P = m.P; if (P.lift > .001) return;
      if (P.hipY == null && !m.lay && !m.pitch) { P.hdx += .2 * o.nod; P.kL += .16 * o.nod; P.kR += .16 * o.nod; P.tx += .05 * o.nod; }
      if (o.offer > .01 && !s.holds.some(h => h.w > .02)) {   // 手をつないでいないとき：相手のいる側の手を、手のひらを上に差しのべる
        const S = (y.x - m.x) * Math.cos(m.yaw) - (y.z - m.z) * Math.sin(m.yaw) > 0 ? 'R' : 'L', g = S === 'R' ? 1 : -1, w = o.offer; P['a' + S] = P['a' + S].map((v, i) => mix(v, [-.45, 0, 1.3 * g][i], w)); P['e' + S] = mix(P['e' + S] ?? .4, .22, w); P.tz += -.05 * g * w;
      }
    });
  }
  // 顔を相手へ向ける（首が回る範囲だけ。真後ろのときや、速く回っているときは見ない）
  const qh = new THREE.Quaternion(), eh = new THREE.Euler(0, 0, 0, 'YXZ');
  function look(f, o, w, dv, dt) {
    const g = f.gaze ??= { w: 0, x: 0, y: 0 };
    f.torso.worldToLocal(o.head.getWorldPosition(v1)).sub(f.head.position);
    const y = Math.atan2(v1.x, v1.z), x = -Math.atan2(v1.y, Math.hypot(v1.x, v1.z));
    d.glideTo(g, 'w', w * (1 - up(Math.abs(y), 1.75, 2.4)) * (1 - up(dv, 4, 8)), 5, dt, 6);
    d.glideTo(g, 'y', cl(y, -1.1, 1.1), 9, dt, 9); d.glideTo(g, 'x', cl(x, -.7, .5), 9, dt, 9);
    if (g.w > .001) { f.head.quaternion.slerp(qh.setFromEuler(eh.set(g.x, g.y, 0)), cl(g.w)); f.head.updateWorldMatrix(false, true); }
  }

  const _q = {}, wa = new THREE.Vector3(), wb = new THREE.Vector3(), ctr = new THREE.Vector3();
  let last = null, pt = -9; const rl = { z: 0 }, pull = [0, 0], pv = [0, 0];
  /* 毎フレーム：2匹を置いて、姿勢を合わせ、手をつなぐ。fa … パンダ、fb … ライオン */
  function step(fa, fb, t, dt) {
    live = dt > 0 && t >= pt && t - pt < .3; pt = t; if (!live) dirs.clear();   // 時刻がもどった・飛んだときは、覚えた向きを捨てる
    const s = last = layout(t); live = false; const tie = s.tie = bond(t, s); applyBond(s, tie); pathAt(sAt(Math.max(0, t)), 0, _q);
    glideTo(rl, 'z', curveLean(t), 6, dt, 9); const roll = rl.z;   // カーブで内側へかたむく（2匹とも、進む向きを軸に）
    const yaw = _q.yaw + s.F + (s.G || 0), cs = Math.cos(yaw), sn = Math.sin(yaw);
    [[fa, s.A], [fb, s.B]].forEach(([f, b]) => {
      const w = b.yaw + yaw, dv = Math.abs(wrap(w - (f.pairYaw ?? w))) / Math.max(dt, .001); f.pairYaw = w; f.pairV = dv;
      b.P.flare = Math.max(b.P.flare, Math.min(1, dt > 0 ? dv / 14 : 0));
      b.P.free = Math.abs(b.pitch) > .02 || b.lay > .02; applyPose(f, b.P, Math.min(.05, dt));
      const g = f.root; g.rotation.y = w; g.rotation.x += b.pitch; if (b.lay) g.quaternion.premultiply(q0.setFromAxisAngle(v1.set(cs, 0, -sn), -b.lay));
      g.position.set(_q.x + b.x * cs + b.z * sn, BLADE + b.P.lift + (b.P.free ? 0 : f.up || 0), _q.z - b.x * sn + b.z * cs);
      if (b.pv && b.pitch) { const sp = Math.sin(b.pitch) * b.pv; g.position.x -= Math.sin(w) * sp; g.position.z -= Math.cos(w) * sp; g.position.y += b.pv * (1 - Math.cos(b.pitch)); }
      {   // カーブのかたむき：進む向きを軸に、氷の上の点を中心にして2匹いっしょに（持ち上げられている側は、高さの分だけ横へも動く）
        q0.setFromAxisAngle(v1.set(Math.sin(_q.yaw), 0, Math.cos(_q.yaw)), roll); v0.set(g.position.x - _q.x, g.position.y - BLADE, g.position.z - _q.z).applyQuaternion(q0);
        const y = g.position.y; g.position.set(_q.x + v0.x, y + (BLADE + v0.y - y) * cl(b.P.lift / .3), _q.z + v0.z); g.quaternion.premultiply(q0);
      }
      g.updateWorldMatrix(true, true); readArm(f, 'L'); readArm(f, 'R');
    });
    if (s.ride && s.ride.w > 0) {   // 持ち上げている間：パンダの腰（at … 胴のどの高さか。ペアリフトは肩）を、ライオンの両肩の真ん中から見た位置（上 y・前 z）に置く
      fb.armL.getWorldPosition(wa); fb.armR.getWorldPosition(wb); wa.add(wb).multiplyScalar(.5); wa.add(v0.set(s.ride.z * sn, s.ride.y, s.ride.z * cs).applyQuaternion(q0.setFromAxisAngle(v1.set(Math.sin(_q.yaw), 0, Math.cos(_q.yaw)), roll)));   // カーブで体がかたむいているときは、そのかたむきの延長の上に乗せる
      fa.torso.localToWorld(wb.set(0, s.ride.at || .11, 0)); fa.root.position.addScaledVector(wa.sub(wb), s.ride.w); fa.root.updateWorldMatrix(false, true);
    }
    const ax = fa.root.position.x, az = fa.root.position.z;
    for (let n = 0; n < 2; n++) s.holds.forEach(h => {   // まず、すべての手がとどく所まで2匹を近づける
      if (h.w <= .001) return;
      if (h.join) { fa['arm' + h.join[0]].getWorldPosition(wa); fb['arm' + h.join[1]].getWorldPosition(wb); closer(fa, fb, wa, wb, FULL * 1.96, h.w); }
      else { const [f, o] = h.by === 'A' ? [fa, fb] : [fb, fa]; f['arm' + h.arm].getWorldPosition(wa); o.torso.localToWorld(wb.set(...h.on)); closer(f, o, wa, wb, FULL * .98, h.w); }
    });
    {   // 近づける量は、ばねでなめらかに変える（重い体は急に動かない）
      const wx = fa.root.position.x - ax, wz = fa.root.position.z - az, to = [wx * cs - wz * sn, wx * sn + wz * cs], W = 9, D = Math.min(.05, Math.max(0, dt));
      for (let i = 0; i < 2; i++) { const e = Math.exp(-W * D), q = pull[i] - to[i], m = (pv[i] + W * q) * D; pv[i] = (pv[i] - W * m) * e; pull[i] = to[i] + (q + m) * e; }
      const x = pull[0] * cs + pull[1] * sn - wx, z = -pull[0] * sn + pull[1] * cs - wz;
      fa.root.position.x += x; fa.root.position.z += z; fb.root.position.x -= x; fb.root.position.z -= z; fa.root.updateWorldMatrix(false, true); fb.root.updateWorldMatrix(false, true);
    }
    s.holds.forEach(h => {
      if (h.w <= .001) return;
      if (h.join) {
        const [a, b] = h.join; fa['arm' + a].getWorldPosition(wa); fb['arm' + b].getWorldPosition(wb); ctr.copy(wa).add(wb).multiplyScalar(.5);
        const [x, y, z] = h.off; ctr.x += x * cs + z * sn; ctr.y += y; ctr.z += -x * sn + z * cs;
        for (let n = 0; n < 6; n++) { pullIn(ctr, wa, FULL * .985); pullIn(ctr, wb, FULL * .985); }
        wa.copy(ctr); reach(fa, a, wa, h.w); reach(fb, b, wa, h.w);
      } else { const [f, o] = h.by === 'A' ? [fa, fb] : [fb, fa]; o.torso.localToWorld(wa.set(...h.on)); reach(f, h.arm, wa, h.w); }
    });
    [fa, fb].forEach(f => { solveArm(f, 'L', dt); solveArm(f, 'R', dt); });
    const ga = fa.pairV || 0, gb = fb.pairV || 0; look(fa, fb, tie.A, ga, dt); look(fb, fa, tie.B, gb, dt);
    return _q;
  }
  // カメラのねらい：2匹の真ん中（デススパイラルでは、軸になるライオン寄り）
  function center(fa, fb) { return ctr.copy(fa.root.position).lerp(fb.root.position, .45 + .4 * cl(last ? last.A.lay : 0)); }
  function clear(f) { ['L', 'R'].forEach(S => { f['arm' + S].userData.hold = null; }); f.root.rotation.x = 0; f.pairYaw = null; f.gaze = null; }
  return { begin, plan, span, laps, layout, step, center, clear, get last() { return last; } };
}
