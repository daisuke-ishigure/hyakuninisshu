/* 羊たちのおやすみ大作戦の吹き出し：眠れない相手（patient）と、まわりの羊（sheep）の頭の上に出す。動きに付いていき、画面や札のパネルからはみ出さない。
   せりふは js/karuta-sheep-core.js の TALK。美女の羊のせりふは、上の大きな吹き出し（#hy-say）に出す。
   const talk = createTalk({ box, scene, area })　area() … 出してよい範囲 { l, t, r, b }（px）
     talk.say('patient' | 'sheep' | 'sheep2'（2匹目）, 文, 秒, 待つ秒数)、talk.clear()、talk.step(dt) */
export function createTalk({ box, scene, area }) {
  const on = {};
  const drop = who => { on[who]?.el?.remove(); delete on[who]; };
  function open(who, o) {
    if (who !== 'patient' && (o.id = scene.pickSheep(area(), on[who === 'sheep' ? 'sheep2' : 'sheep']?.id)) < 0) return drop(who);   // 見えている羊がいなければ出さない
    o.el = document.createElement('p'); o.el.className = `hy-talk ${who === 'patient' ? who : 'sheep'}`; o.el.textContent = o.text; box.append(o.el); o.w = o.el.offsetWidth; o.h = o.el.offsetHeight; o.t = 0;
  }
  return {
    say(who, text, sec = 2.2, delay = 0) { drop(who); if (text) on[who] = { text, sec, delay, t: 0 }; }, clear() { Object.keys(on).forEach(drop); }, get now() { return Object.fromEntries(Object.entries(on).filter(([, o]) => o.el).map(([k, o]) => [k, o.text])); },
    step(dt) {
      const a = area(); for (const who of Object.keys(on)) {
        const o = on[who]; if (!o.el) { if ((o.delay -= dt) > 0) continue; open(who, o); if (!on[who]) continue; } o.t += dt; if (o.t > o.sec) { drop(who); continue; }
        const p = scene.anchor(who, o.id), x = Math.max(a.l + o.w / 2 + 6, Math.min(a.r - o.w / 2 - 6, p.x)), y = Math.max(a.t + o.h + 4, Math.min(a.b - 12, p.y)); o.el.style.transform = `translate(${(x - o.w / 2).toFixed(1)}px, ${(y - o.h - 10).toFixed(1)}px)`; o.el.style.setProperty('--tail', `${Math.max(16, Math.min(o.w - 16, p.x - x + o.w / 2)).toFixed(1)}px`); o.el.style.opacity = Math.min(1, o.t / .15, (o.sec - o.t) / .25);
      }
    },
  };
}
