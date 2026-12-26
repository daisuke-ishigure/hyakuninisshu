/* 百人一首 かるたフィギュアスケート：ペア（モード「ペア」）の動き。js/karuta-figure.js から使う。
   パンダ（A）が投げられ・持ち上げられる側、ライオン（B）が支える側。2匹で1つの演技をする。

   座標：道すじの上の点を「2匹の真ん中」とし、進む向きを +z、内側（カメラ側）を −x とする。layout(t) が曲の時刻 t だけから、
   2匹の位置・向き・姿勢と、手をつなぐ所（holds）を決める。技のないときは4つの組み方（FORMS）を順に使い、技の始めと終わりはなめらかにつなぐ。
   1匹分 … { x, z, yaw, pitch（体を前へたおす角）, pv（たおすときの中心の高さ）, P（karuta-figure.js の姿勢。浮いた高さは P.lift） }
   holds … { join: [Aの腕, Bの腕], off: [横, 上, 前], w } 手と手（2人の肩の真ん中から off だけずれた所で合わせる）
           { by: 'A' か 'B', arm, on: [x, y, z], w } 相手の胴（torso の座標）に手をそえる
   手は最後に reach() で合わせる。とどかないときは、腕を少しのばす（頭が大きく腕が短い体なので） */
export function createPair(d) {
  const { THREE, C, POSE0, pathAt, sAt, jumpPose, spinPos, glidePose, openingPose, finalPose, applyPose, ease, airE, trapE, HIP, BLADE, UPARM, LOW, reachOf } = d;
  const PI = Math.PI, cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), wrap = a => { a = (a + PI) % (2 * PI); if (a < 0) a += 2 * PI; return a - PI; };
  const up = (t, a, b) => ease(cl((t - a) / (b - a))), mix = (a, b, w) => a + (b - a) * w;
  const body = (x, z, yaw, P, o = {}) => ({ x, z, yaw, pitch: 0, pv: 0, P, ...o });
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
    t => ({ A: body(-.6, 0, 0, glide(t)), B: body(.62, 0, 0, glide(t)), holds: [join('R', 'L', [0, -.08, .2])] }),              // 手をつないで横にならぶ
    t => { const B = glide(t); B.tx += .1; B.hdx -= .12; return { A: body(-.06, .44, 0, glide(t)), B: body(.08, -.5, 0, B), holds: [on('B', 'L', [-.17, .1, -.06]), on('B', 'R', [.17, .1, -.06])] }; },   // ライオンが後ろから支える
    t => ({ A: body(0, .52, PI, glide(t, BACK)), B: body(0, -.5, 0, glide(t)), holds: [join('R', 'L', [-.12, -.05, 0]), join('L', 'R', [.12, -.05, 0])] }),   // 向かい合って両手をつなぐ
    t => ({ A: body(-1.0, 0, 0, glide(t)), B: body(1.0, 0, 0, mirror(glide(t))), holds: [] }),                                   // はなれて、鏡のように
  ];
  const formAt = i => FORMS[(i + C.SONG_KEYS.indexOf(C.SONG)) % FORMS.length];

  // 2つの配置をまぜる（w … b の割合）
  function blend(a, b, w) {
    if (w <= 0) return a; if (w >= 1) return b;
    const one = (p, q) => ({ x: mix(p.x, q.x, w), z: mix(p.z, q.z, w), yaw: p.yaw + wrap(q.yaw - p.yaw) * w, pitch: mix(p.pitch, q.pitch, w), pv: q.pv || p.pv, P: w > .5 ? q.P : p.P });
    return { A: one(a.A, b.A), B: one(a.B, b.B), G: (a.G || 0) + wrap((b.G || 0) - (a.G || 0)) * w, holds: [...a.holds.map(h => ({ ...h, w: h.w * (1 - w) })), ...b.holds.map(h => ({ ...h, w: h.w * w }))] };
  }
  // 2匹をいっしょに ang だけ回す
  function turnBoth(s, ang) { [s.A, s.B].forEach(b => { const c = Math.cos(ang), n = Math.sin(ang), x = b.x, z = b.z; b.x = x * c + z * n; b.z = -x * n + z * c; b.yaw += ang; }); return s; }

  const stand = o => Object.assign(POSE0(), { sup: 'both', tx: .1, kL: .15, kR: .15 }, o);
  const WAIST = (w = 1) => [on('B', 'L', [.17, .08, .02], w), on('B', 'R', [-.17, .08, .02], w)];   // 向かい合って、相手の腰を両手で支える

  /* 技の時間（始まり・終わり）。次の技の準備とは重ならない */
  function span(it) {
    const nx = d.tl()[it.i + 1], pre = C.KIND_TIME[it.kind].pre, end = it.kind === 'jump' ? it.key + 1.7 : it.kind === 'pspin' ? it.end + .5 : it.end + .1;
    return [it.key - pre, Math.min(end, nx ? nx.close : C.CONFIG.finalPose - .5)];
  }
  // 出来が決まったときに、踏み切りの時刻・回転数・回る回数などを決める
  function plan(it, r) {
    if (it.kind === 'jump' || it.kind === 'throw' || it.kind === 'twist') {
      r.R = r.fail ? 1 : r.rot; r.air = it.kind === 'jump' ? .42 + .2 * r.R : it.kind === 'throw' ? .5 + .22 * r.R : r.fail ? .5 : .7 + .19 * r.R;
      r.takeoff = it.key - r.air;
    } else if (it.kind === 'pspin') { const D = r.level ? it.end - it.key : 1.2; r.spinEnd = it.key + D; r.turn = r.level ? Math.round((.75 + .17 * r.level) * D) : 1; r.rev = r.turn / (D * .78); }
  }

  /* ── それぞれの技 ── */
  const MOVES = {
    // 2人でジャンプ：ならんで同じジャンプを同時に。失敗のときは、どちらか1匹が転ぶ
    jump(it, r, t) {
      const c = it.close, k = it.key, back = r.fail ? 1.35 : .5;
      const yaw = PI * up(t, c + .25, c + .75) + r.R * 2 * PI * (t < r.takeoff + .02 ? 0 : airE(cl((t - r.takeoff - .02) / (k - .05 - r.takeoff)))) + PI * up(t, k + back, k + back + .45) - 2 * PI * r.R * (t > k + .3 ? 1 : 0);
      const pose = down => { const P = POSE0(); jumpPose(P, it, r.fail && !down ? { ...r, fail: false, n: r.need } : r, t); return P; };
      return { A: body(-.85, 0, yaw, pose(it.i % 2 === 0)), B: body(.85, 0, yaw, pose(it.i % 2 === 1)), holds: [] };
    },
    /* スロージャンプ：ライオンがパンダを前へ高く投げ、パンダが空中で回って、後ろ向きに片足で降りる。
       サルコウ … 向かい合って2匹で大きく1周し、その勢いで／ループ … 向かい合ったまま深く沈んで／ルッツ … ならんで後ろ向きにすべり、トウを突いて */
    throw(it, r, t) {
      const c = it.close, k = it.key, to = r.takeoff, kind = it.el === 'thLo' ? 'loop' : it.el === 'thLz' ? 'lutz' : 'sal', R = r.R;
      const p = cl((t - to) / (k - to)), fly = t >= to, q = Math.max(0, t - k);
      const dip = up(t, to - .7, to - .2) * (1 - up(t, to - .16, to)), grip = up(t, c + .2, c + .7) * (1 - up(t, to - .03, to + .1));
      const PA = POSE0(); jumpPose(PA, it, r, t);
      const s = { holds: [] };
      if (kind === 'lutz') {
        s.A = body(-.42, .1, PI, PA); s.B = body(.44, -.02, PI, stand({ sup: 'R', lL: [.35, 0, -.1], kR: .3 + .7 * dip, tx: .25 + .15 * dip }));
        s.holds.push(on('B', 'R', [-.14, .1, -.12], grip), join('L', 'L', [0, -.05, -.32], grip));
      } else {
        s.A = body(0, .48, PI, PA); s.B = body(0, -.46, 0, stand({ kL: .25 + .75 * dip, kR: .25 + .75 * dip, tx: .32 + .12 * dip, hdx: -.2 }));
        s.holds.push(...WAIST(grip), on('A', 'L', [.2, .3, .16], grip), on('A', 'R', [-.2, .3, .16], grip));
        if (!fly && kind === 'loop') { PA.lL = [-.75, 0, .22]; PA.kL = .9; PA.lR = [-.2 - .6 * dip, 0, .04]; PA.kR = .4 + 1.1 * dip; PA.fR = 0; PA.sup = 'R'; PA.tx = .1; }
        if (!fly && kind === 'sal') { PA.lL = [.8 - 1.5 * up(t, to - .45, to), 0, -.35]; PA.kL = .15; }
        if (kind === 'sal') turnBoth(s, 2 * PI * up(t, to - 1.25, to - .02));
      }
      if (fly) {
        const A0 = [s.A.x, s.A.z];
        PA.lift = t < k ? 4 * (r.fail ? .5 : .62 + .17 * R) * p * (1 - p) : 0;
        s.A.x = mix(A0[0], -.2, p); s.A.z = mix(A0[1], 1.95, p) - .35 * up(q, .1, 1.2);
        s.A.yaw = PI + (t < k ? R * 2 * PI * airE(p) : (R % 1) * 2 * PI) + (t > k ? wrap(-(R % 1) * 2 * PI) * up(q, .1, .5) : 0);
        // 投げたライオン：両手を上へ押し出し、そのあと片手でパンダをさす
        const u = up(t, to, to + .2), v = up(t, to + .35, to + .8);
        s.B.P = stand({ sup: 'R', lL: [.55 * u, 0, -.12], kL: .15, kR: .2 + .15 * v, tx: -.05 + .2 * v, hdx: -.4 + .3 * v, aL: v > .5 ? [-1.25, 0, -.35] : [-2.1, 0, -.3], aR: v > .5 ? [-.2, 0, 1.45] : [-2.1, 0, .3], eL: .15, eR: .15, k: v > .5 ? 7 : 20 });
        if (r.fail && q > .1) s.B.P = stand({ aL: [-1.3, 0, -.5], aR: [-1.3, 0, .5], tx: .3, hdx: .1, k: 8 });
        s.B.x = mix(s.B.x, .15, up(t, to, to + .8)); s.B.z = mix(s.B.z, -.75, up(t, to, k)); if (kind === 'lutz') s.B.yaw = PI * (1 + up(t, to + .05, to + .6));
      }
      return s;
    },
    /* ツイストリフト：ライオンがパンダを頭の上へ投げ上げ、パンダは空中で脚をひらいてから細くなって横に回り、腰を受けとめてもらって氷に降りる */
    twist(it, r, t) {
      const c = it.close, k = it.key, to = r.takeoff, R = r.fail ? 0 : r.R, p = cl((t - to) / (k - to)), air = t >= to && t < k;
      const dip = up(t, to - .7, to - .2) * (1 - up(t, to - .15, to)), y1 = r.fail ? .28 : .62, set = 1 - up(t, k + .1, k + .72);
      const PA = POSE0(); jumpPose(PA, it, { ...r, fail: false }, Math.min(t, k - .001)); PA.lift = 0;
      if (t >= to) {
        PA.lift = air ? y1 * p + 4 * (r.fail ? .22 : .72 + .18 * R) * p * (1 - p) : y1 * set;
        PA.lean = 0; PA.hipY = PA.lift > .02 ? HIP : null;
        if (p < .27 && !r.fail) { PA.lL = [0, 0, -1.15]; PA.lR = [0, 0, 1.15]; PA.kL = PA.kR = 0; PA.aL = [-.2, 0, -1.6]; PA.aR = [-.2, 0, 1.6]; PA.eL = PA.eR = .1; PA.k = 20; }   // 脚を左右に大きくひらく
        else if (p > .84) Object.assign(PA, { lL: [.1, 0, -.05], lR: [.05, 0, .05], kL: .25 * set, kR: .1, tx: .15, hdx: .25 * set, aL: [-1.1, 0, -.35], aR: [-1.1, 0, .35], eL: .3, eR: .3, k: 16 });
        if (r.fail && t > k - .1) PA.tz = .18 * Math.sin((t - k) * 20) * Math.exp(-(t - k) * 2.5);
      }
      const yaw = t < to ? 0 : air ? (2 * PI * R + PI) * airE(p) : PI;
      const hi = up(t, to - .12, to + .1) * set, grip = Math.max(up(t, c + .2, c + .7) * (1 - up(t, to + .02, to + .14)), up(t, k - .13, k) * (1 - up(t, k + .75, k + 1.1)));
      const B = stand({ kL: .25 + .75 * dip + .25 * up(t, k, k + .12) * set, kR: .25 + .75 * dip + .25 * up(t, k, k + .12) * set, tx: .34 + .12 * dip - .32 * hi, hdx: -.2 - .3 * hi, aL: hi > .3 ? [-2.3, 0, -.3] : [-1.0, 0, -.2], aR: hi > .3 ? [-2.3, 0, .3] : [-1.0, 0, .2], eL: .1, eR: .1, k: 16 });
      // はじめは後ろから、受けとめるときは向かい合わせ：手をそえる側が入れかわる
      const h = t < k - .2 ? [on('B', 'L', [-.17, .08, -.04], grip), on('B', 'R', [.17, .08, -.04], grip)] : [...WAIST(grip), on('A', 'L', [.2, .33, .15], grip), on('A', 'R', [-.2, .33, .15], grip)];
      return { A: body(0, mix(.42, .68, p), yaw, PA), B: body(0, -.42 + .34 * up(t, to, k) - .3 * up(t, k + .1, k + .8), 0, B), holds: h };
    },
    /* リフト：向かい合って両手をつなぎ、パンダがライオンの頭の上へ。上がったまま、すべりながら回る。レベル3からは脚をひらき、片手リフト（とレベル4）は途中で片手をはなす */
    plift(it, r, t) {
      const k = it.key, e = span(it)[1], lv = r.level, E = C.ELEMENTS[it.el];
      const raise = up(t, k - .62, k) * (1 - up(t, e - 1.15, e - .4)), u = lv ? raise : .16 * up(t, k - .6, k - .1) * (1 - up(t, k + .1, k + .6)), D = e - 1.2 - k;
      const G = lv ? 2 * PI * (lv >= 3 ? 2 : 1) * trapE(.2, .2)(cl((t - k) / D)) : 0, mid = lv ? up(t, k + D * .22, k + D * .32) * (1 - up(t, k + D * .8, k + D * .92)) : 0;
      const one = (E.one && lv >= 2) || lv === 4 ? mid : 0, beat = Math.sin(PI * (t - C.MUSIC.beat0) / C.MUSIC.beat / 2) * mid;
      const high = u > .25, PA = high
        ? Object.assign(POSE0(), { hipY: HIP, tx: -.32, hdx: -.75, lL: [.3, 0, -.05], lR: [.3, 0, .05], kL: .05, kR: .05, fL: .5, fR: .5, aL: [-1.7, 0, -.7], aR: [-1.7, 0, .7], k: 8 })
        : stand({ kL: .2 + .7 * up(t, k - 1.0, k - .62) * (1 - up(t, k - .6, k - .4)), kR: .2 + .7 * up(t, k - 1.0, k - .62) * (1 - up(t, k - .6, k - .4)), aL: [-1.2, 0, -.2], aR: [-1.2, 0, .2], k: 12 });
      if (high && lv >= 3 && mid > .2) { PA.lL = [.55, 0, -.75 - .08 * beat]; PA.lR = [.05, 0, .75 + .08 * beat]; }
      else if (high && lv === 2 && mid > .2) { PA.lL = [.6, 0, -.08]; PA.kL = 1.1; }
      if (one > .3) PA.aR = [-.4, 0, 1.75 + .15 * beat];
      if (!high) PA.hipY = u > .02 ? HIP : null;
      if (!lv) PA.tz = .15 * Math.sin((t - k) * 18) * Math.exp(-Math.max(0, t - k) * 2.5) * (t > k ? 1 : 0);
      PA.lift = 1.42 * u;
      const dip = up(t, k - 1.1, k - .7) * (1 - up(t, k - .55, k - .2)), PB = stand({ kL: .2 + .8 * dip, kR: .2 + .8 * dip, tx: .15 + .2 * dip - .2 * u, hdx: -.12 * u, aL: [-2.2, 0, -.7], aR: [-2.2, 0, .7], k: 11 });
      if (one > .3) PB.aL = [-.3, 0, -1.65 - .15 * beat];
      const off = s => [s * (.1 + .3 * u), -.05 + .02 * u, .02 + .16 * u];
      return { A: body(0, mix(.52, -.34, u * u), PI, PA, { pitch: 1.38 * u * u, pv: .75 }), B: body(0, -.46, 0, PB), G, holds: [join('R', 'L', off(-1), 1 - one), join('L', 'R', off(1))] };
    },
    /* デススパイラル：ライオンが軸になって深くしゃがみ、片手でつないだパンダが、頭が氷にふれそうなほど低く体をたおして、まわりを回る */
    death(it, r, t) {
      const k = it.key, e = span(it)[1], lv = r.level, u = up(t, k - .55, k + .55) * (1 - up(t, lv ? e - 1.05 : k + .9, lv ? e - .35 : k + 1.6)), D = e - .5 - k;
      const G = 2 * PI * (lv >= 3 ? 3 : lv ? 2 : 1) * trapE(.2, .22)(cl((t - k + .1) / D)), low = lv ? .98 + .06 * lv : .5;
      const PA = Object.assign(POSE0(), { sup: 'R', hipY: null, lR: [0, 0, .03], kR: .06, fR: .01, lL: [-.55 * u, 0, -.12], kL: .15 + 1.0 * u, tx: -.12 * u, hdx: -.12 * u, aL: [-.35, 0, -1.55 - .5 * u], aR: [-1.4, 0, .1], eL: .1, k: 9 });
      if (!lv && t > k + .3) PA.tz = .2 * Math.sin((t - k) * 18) * Math.exp(-(t - k - .3) * 2);
      const PB = Object.assign(POSE0(), { sup: 'R', lR: [-1.0 * u - .1, 0, .06], kR: .2 + 1.5 * u, lL: [.55 * u, 0, -.35 * u], kL: .2 + .7 * u, tx: .18, hdx: .1 * u, aL: [-1.3, 0, -.1], aR: [-.2, 0, 1.4], eR: .3, k: 9 });
      return { A: body(-.06 * u, mix(.52, .58, u), PI, PA, { pitch: -low * u }), B: body(.06 * u, mix(-.46, -.1, u), 0, PB), G, holds: [join('R', 'L', [0, .02, 0])] };
    },
    /* ペアスピン：2匹で1つの軸を回る。キャメル … たがいちがいに体をたおす／シット … ならんで低く／最後は、だき合うように立って */
    pspin(it, r, t) {
      const k = it.key, E = C.ELEMENTS[it.el], D = r.spinEnd - k, q = cl((t - k) / D), lv = r.level;
      const list = lv >= 3 ? E.pos : lv === 2 ? E.pos.slice(-2) : E.pos.slice(-1), n = list.length, G = 2 * PI * r.turn * trapE(.12, .2)(q);
      const at = pos => {
        const P = POSE0(), Q = POSE0(); P.k = Q.k = 11;
        if (pos === 'hug') {
          Object.assign(P, { tx: -.02, hdx: -.3, kR: .05, lL: [-.7, 0, .28], kL: 1.45, aL: [-2.7, 0, -.4], aR: [-2.7, 0, .4] });
          Object.assign(Q, { tx: .24, hdx: -.25, kR: .1, lL: [.6, 0, -.1], kL: .5, aL: [-1.2, 0, 0], aR: [-1.2, 0, 0] });
          return { A: body(0, .42, PI, P), B: body(0, -.44, 0, Q), G, holds: WAIST() };
        }
        spinPos(P, pos, .5, false); spinPos(Q, pos, .5, false);
        return { A: body(-.42, 0, PI, P), B: body(.44, 0, 0, Q), G, holds: pos === 'camel' ? [on('B', 'L', [-.13, .16, -.14]), on('A', 'L', [-.13, .16, -.14])] : [join('L', 'L', [0, -.1, 0])] };
      };
      const f = q * n, i = Math.min(n - 1, Math.floor(f)), s = i > 0 ? blend(at(list[i - 1]), at(list[i]), ease(cl((f - i) * D / n / .45))) : at(list[i]);
      if (t < k) { [s.A.P, s.B.P].forEach(P => { P.kR = Math.max(P.kR, .5 * up(t, k - .8, k - .4) * (1 - up(t, k - .3, k))); }); }
      if (!lv) [s.A, s.B].forEach((b, j) => { b.P.tz = .25 * Math.sin(t * 24 + j); });
      return s;
    },
  };
  // 技の始まりと終わりを、ふだんの組み方とつなぐ時間
  const IN = { jump: .6, throw: .8, twist: .7, plift: .55, death: .5, pspin: .75 }, OUT = { jump: .6, throw: 1.0, twist: .55, plift: .4, death: .4, pspin: .45 };

  // 最初と最後のポーズは、リンクの真ん中（カメラ）のほうを向いて、ならんで手をつなぐ
  let D0 = 0, D1 = 0;
  function begin() {
    const face = t => { const q = pathAt(sAt(t), 0, {}); return wrap(Math.atan2(-q.x, -q.z) - q.yaw); };
    D0 = face(0); D1 = face(C.CONFIG.finalPose);
  }
  const ends = (t, pose, off) => { const A = POSE0(), B = POSE0(); pose(A, t); pose(B, t); return { A: body(-.62, 0, 0, A), B: body(.64, 0, 0, mirror(B)), holds: [join('R', 'L', off)] }; };

  function layout(t) {
    const tl = d.tl(), res = d.res(), fp = C.CONFIG.finalPose;
    if (t < 1.3) return { ...ends(Math.max(0, t), openingPose, [0, -.12, .2]), F: D0 * (1 - up(t, 1.1, 1.9)) };
    const n = tl.filter(it => t >= it.key).length;
    let s = formAt(n)(t);
    if (n) { const w = up(t, tl[n - 1].key, tl[n - 1].key + .9); if (w < 1) s = blend(formAt(n - 1)(t), s, w); }
    if (t < 2.2) s = blend(ends(t, openingPose, [0, -.12, .2]), s, up(t, 1.3, 2.2));
    const it = tl.find(i => { if (!res[i.i]) return false; const [a, b] = span(i); return t >= a && t < b; });
    if (it) { const [a, b] = span(it), w = Math.min(up(t, a, a + IN[it.kind]), 1 - up(t, b - OUT[it.kind], b)); s = blend(s, MOVES[it.kind](it, res[it.i], t), w); }
    if (t > fp - .8) s = blend(s, ends(t, finalPose, t > C.CONFIG.musicEnd + .4 ? [0, -.1, .15] : [0, .42, .22]), up(t, fp - .8, fp - .15));
    s.F = D0 * (1 - up(t, 1.1, 1.9)) + D1 * up(t, fp - .8, fp - .2);
    return s;
  }

  /* ── 手を合わせる：腕 S（'L' か 'R'）の手を、世界座標 to へ。w … どのくらい合わせるか ── */
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), DN = new THREE.Vector3(0, -1, 0), UPV = new THREE.Vector3(0, 1, 0), FULL = UPARM + LOW;
  function reach(f, S, to, w) {
    if (w <= .001) return;
    const arm = f['arm' + S], el = arm.userData.elbow, s = S === 'L' ? -1 : 1;
    f.torso.updateWorldMatrix(true, false); f.torso.worldToLocal(v0.copy(to)).sub(arm.position);
    const L = Math.max(.12, v0.length()); v0.divideScalar(L);
    const en = L >= FULL * .995 ? .02 : Math.acos(cl((L * L - UPARM * UPARM - LOW * LOW) / (2 * UPARM * LOW), -.6, 1));
    v1.set(s * .7, -.6, -.35); v1.addScaledVector(v0, -v1.dot(v0)); if (v1.lengthSq() < 1e-4) v1.set(s, 0, 0).addScaledVector(v0, -v0.x * s); v1.normalize();   // 肘は外・下へ
    const ph = Math.atan2(LOW * Math.sin(en), UPARM + LOW * Math.cos(en));
    v2.copy(v0).multiplyScalar(Math.cos(ph)).addScaledVector(v1, Math.sin(ph)); v3.copy(v0).multiplyScalar(Math.cos(en - ph)).addScaledVector(v1, -Math.sin(en - ph));
    q0.setFromUnitVectors(DN, v2); q1.setFromUnitVectors(DN, v3.applyQuaternion(q0.clone().invert()));
    arm.quaternion.slerp(q0, w); el.quaternion.slerp(q1, w);
    const k = mix(arm.scale.y, Math.min(2.1, Math.max(1, L / reachOf(en))), w); arm.scale.y = k; arm.userData.wrist.scale.y = 1 / k;
  }
  function resetArms(f) { ['L', 'R'].forEach(S => { const a = f['arm' + S]; a.scale.y = 1; a.userData.wrist.scale.y = 1; }); }

  const _q = {}, wa = new THREE.Vector3(), wb = new THREE.Vector3(), ctr = new THREE.Vector3();
  let last = null;
  /* 毎フレーム：2匹を置いて、姿勢を合わせ、手をつなぐ。fa … パンダ、fb … ライオン */
  function step(fa, fb, t, dt) {
    const s = last = layout(t); pathAt(sAt(Math.max(0, t)), 0, _q);
    const yaw = _q.yaw + s.F + (s.G || 0), cs = Math.cos(yaw), sn = Math.sin(yaw);
    [[fa, s.A], [fb, s.B]].forEach(([f, b]) => {
      const w = b.yaw + yaw, dv = Math.abs(wrap(w - (f.pairYaw ?? w))) / Math.max(dt, .001); f.pairYaw = w;
      b.P.flare = Math.max(b.P.flare, Math.min(1, dt > 0 ? dv / 14 : 0));
      resetArms(f); applyPose(f, b.P, Math.min(.05, dt));
      const g = f.root; g.rotation.y = w; g.rotation.x = b.pitch;
      g.position.set(_q.x + b.x * cs + b.z * sn, BLADE + b.P.lift, _q.z - b.x * sn + b.z * cs);
      if (b.pv && b.pitch) { v0.copy(UPV).applyQuaternion(g.quaternion).multiplyScalar(-b.pv); g.position.add(v0); g.position.y += b.pv; }
      g.updateWorldMatrix(true, true);
    });
    s.holds.forEach(h => {
      if (h.w <= .001) return;
      if (h.join) {
        const [a, b] = h.join; fa['arm' + a].getWorldPosition(wa); fb['arm' + b].getWorldPosition(wb); wa.add(wb).multiplyScalar(.5);
        const [x, y, z] = h.off; wa.x += x * cs + z * sn; wa.y += y; wa.z += -x * sn + z * cs; reach(fa, a, wa, h.w); reach(fb, b, wa, h.w);
      } else { const [f, o] = h.by === 'A' ? [fa, fb] : [fb, fa]; wa.set(...h.on); o.torso.updateWorldMatrix(true, false); o.torso.localToWorld(wa); reach(f, h.arm, wa, h.w); }
    });
    return _q;
  }
  // カメラのねらい：2匹の真ん中（投げられて遠くにいるときは、パンダ寄り）
  function center(fa, fb) { return ctr.copy(fa.root.position).lerp(fb.root.position, .45); }
  function clear(f) { resetArms(f); f.root.rotation.x = 0; f.pairYaw = null; }
  return { begin, plan, span, layout, step, center, clear, get last() { return last; } };
}
