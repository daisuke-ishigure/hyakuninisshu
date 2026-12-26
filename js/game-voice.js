/* 3Dゲーム共通：出題のときに歌を読み上げる（sound/d_001.mp3〜d_100.mp3。読手：槇藤寛子）。
   上の句の札が問題のときは上の句だけ、下の句の札が問題のとき（rev）は、答えがわからないように下の句だけを読む。
   ベースボール・ラグビー・バスケットボール・ボウリング・ドラコン・フィギュアが使う（スノーボード・ドラゴンボート・綱引きは、同じ作りをそれぞれの js に持つ）。
   const yomi = gameVoice({ ctx, out, on, gain, low })
     ctx … AudioContext を返す、out … 出力先（master）を返す、on … 読んでよいか（音声あり・歌の読み上げあり）、gain … 声の大きさ、low … 読んでいる間の bed の大きさ
     ask … 出題のモード（js/quiz-ask.js の askMode）。読み始めと、答えたときを知らせる
   yomi.read(n, rev, next) … n 番を読む。読み込めたら、next() の番号の声も先に読み込んでおく（なければ null を返す）
   yomi.load(n) … 声を先に読み込む、yomi.stop() … 止める（答えたとき・やめたとき）
   yomi.bed() … 応援や曲をつなぐ所。読んでいる間は小さくなる */
// 上の句の終わりと、下の句の始まり（1/100秒。1番〜100番）
const KAMI_END = [662, 714, 684, 706, 690, 680, 658, 652, 694, 680, 638, 668, 662, 660, 608, 672, 656, 660, 666, 682, 664, 638, 690, 692, 630, 646, 638, 658, 676, 680, 586, 658, 664, 656, 688, 668, 694, 658, 658, 686, 662, 684, 664, 652, 662, 678, 674, 660, 648, 622, 660, 642, 640, 668, 652, 642, 692, 656, 658, 672, 676, 682, 652, 588, 618, 664, 682, 618, 636, 670, 664, 692, 648, 652, 684, 620, 660, 648, 628, 634, 652, 656, 636, 626, 658, 596, 656, 672, 654, 646, 640, 652, 650, 656, 652, 636, 638, 648, 674, 698], SHIMO_AT = [850, 866, 856, 892, 888, 914, 842, 810, 864, 872, 818, 872, 854, 876, 786, 868, 876, 854, 884, 856, 842, 834, 878, 898, 856, 822, 822, 836, 864, 826, 800, 860, 882, 830, 832, 808, 844, 810, 782, 902, 822, 826, 786, 818, 826, 808, 814, 888, 864, 842, 836, 824, 824, 850, 886, 804, 858, 864, 820, 834, 830, 852, 828, 778, 824, 840, 814, 818, 808, 858, 828, 860, 782, 838, 856, 812, 834, 866, 824, 822, 856, 856, 820, 810, 844, 804, 842, 878, 798, 800, 830, 828, 828, 824, 820, 812, 860, 832, 870, 904];
export function gameVoice({ ask = null, ctx, out, on, gain = 1.7, low = .45 }) {
  const bufs = new Map(); let now = null, tok = 0, bed = null;
  const duck = v => { if (bed) bed.gain.setTargetAtTime(v, ctx().currentTime, v < 1 ? .08 : .3); };
  function load(n) {
    if (!n || !ctx() || !on()) return null;
    if (!bufs.has(n)) {
      if (bufs.size > 4) bufs.delete(bufs.keys().next().value);
      bufs.set(n, fetch(`sound/d_${String(n).padStart(3, '0')}.mp3?v=20260527`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => ctx().decodeAudioData(a)).catch(() => { bufs.delete(n); return null; }));
    }
    return bufs.get(n);
  }
  function stop() {
    tok++; if (ask) ask.full(); if (!now) return; const v = now, t = ctx().currentTime; now = null; duck(1);
    try { v.g.gain.setTargetAtTime(0, t, .04); v.s.stop(t + .2); } catch (e) { /* もう止まっている */ }
  }
  async function read(n, rev = false, next = null) {
    stop(); if (ask) ask.show(n); const my = ++tok, b = await load(n); if (next) load(next()); if (!b && my === tok && ask) ask.lost(n);
    if (!b || my !== tok || !on()) return;
    const ac = ctx(), s = ac.createBufferSource(), g = ac.createGain(), from = rev ? SHIMO_AT[n - 1] / 100 - .08 : 0, len = rev ? b.duration - from : KAMI_END[n - 1] / 100 + .15;
    s.buffer = b; g.gain.value = gain; s.connect(g); g.connect(out()); s.start(0, from, len); now = { s, g }; duck(low);
    s.onended = () => { if (now && now.s === s) { now = null; duck(1); } };
  }
  return { load, read, stop, bed() { if (!bed) { bed = ctx().createGain(); bed.connect(out()); } return bed; } };
}
