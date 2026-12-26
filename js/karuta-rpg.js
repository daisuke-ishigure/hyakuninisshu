/* 百人一首 3D RPG「100のうた、世界をつなぐ旅」（karuta-rpg.html）の進行・会話・手帳・保存・音。
   ほかのファイル：物語 js/karuta-rpg-story.js、3D js/karuta-rpg-scene.js、登場人物 js/karuta-rpg-figure.js。歌は js/hyakunin.json（原文・歌人名はここからだけ読む）。
   流れ：start（はじめから・続きから）→ 歩く → interact（話す・調べる・手伝う）→ 会話 talk → 札をえらぶ pickCard → 正解なら complete（歌がそろう → 村が変わる）→ 5首で finale。
   記録 G：solved そろった歌の人、clues 人ごとに見つけた手がかり、tries 贈れる回数など、deeds 手伝ったこと、stats 主人公の力。1つ進むたびに保存する。
   ?debug で window.RP（テスト用） */
import { REGION, STATS, THEME, WORLD, NOTES } from './karuta-rpg-story.js?20261226-02';
import { createScene, CANCEL } from './karuta-rpg-scene.js?20261226-02';
import { wireQuit, closeQuit, quitOpen } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-02';
import { gameVoice } from './game-voice.js?20261226-01';

const $ = id => document.getElementById(id), el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const DEBUG = new URLSearchParams(location.search).has('debug'), FAST = DEBUG ? Number(new URLSearchParams(location.search).get('fast')) || 1 : 1, REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PEOPLE = REGION.people, person = id => PEOPLE.find(p => p.id === id), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const NAME = { me: '', elder: REGION.elder.name, kitten: '子ネコのちび' }; PEOPLE.forEach(p => { NAME[p.id] = p.name; });

/* ── 記録（この端末のブラウザだけ） ── */
const KEY = 'karuta-rpg-save', OPT = 'karuta-rpg-opt';
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' ? v : d; } catch (e) { return d; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } };
const opt = Object.assign({ vol: 'mid' }, read(OPT, {})), VOL = { off: 0, low: .25, mid: .55, high: .95 }; if (!(opt.vol in VOL)) opt.vol = 'mid';
const fresh = hero => ({ v: 1, hero, solved: [], hello: [], clues: {}, tries: {}, deeds: [], seen: [], stars: {}, stats: { kind: 0, wise: 0, brave: 0, trust: 0, learn: 0 }, pos: null, ended: false });
let G = null; function loadSave() { const s = read(KEY, null); if (!s || s.v !== 1 || !['panda', 'lion'].includes(s.hero)) return null; const g = Object.assign(fresh(s.hero), s); g.solved = PEOPLE.map(p => p.id).filter(id => g.solved.includes(id)); g.deeds = REGION.deeds.map(d => d.id).filter(id => g.deeds.includes(id)); g.stats = Object.assign(fresh('panda').stats, g.stats); return g; }
const save = () => { if (!G) return; const m = X.me; G.pos = { x: +m.x.toFixed(2), z: +m.z.toFixed(2), ry: +m.face.toFixed(2) }; write(KEY, G); };
const level = id => G.stats[id], perk = id => level(id) >= STATS.find(s => s.id === id).lv;
const solved = id => G.solved.includes(id), open = p => !p.need || solved(p.need), target = () => PEOPLE.find(p => !solved(p.id)), heard = id => G.clues[id] || (G.clues[id] = []);
const DEEDS = REGION.deeds.length, DEED = 30 / DEEDS;   // お手伝い1つで上がる幸福度
const happy = () => Math.min(100, G.solved.length * 14 + G.deeds.length * DEED);
const tri = id => G.tries[id] || (G.tries[id] = { left: 2 + (perk('kind') ? 1 : 0), miss: 0, narrow: 0, letters: 0, set: null });

/* ── 歌 ── */
let SONGS = null; const strip = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '').trim(), kana = h => String(h || '').replace(/<ruby>[^<]*(?:<rb>.*?<\/rb>)?<rt>(.*?)<\/rt><\/ruby>/g, '$1').replace(/<[^>]+>/g, '').trim(), hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96)).replace(/[\s　]/g, '');
async function loadSongs() {
  const r = await fetch('js/hyakunin.json?20261212-01'); if (!r.ok) throw new Error(r.status); const d = await r.json(); SONGS = [null];
  for (let n = 1; n <= 100; n++) { const s = d[String(n)], ls = s.yomihuda.split(/<br\s*\/?>/).map(strip); SONGS.push({ n, up: s.first, low: s.second, name: strip(s.name), nameR: s.name, fuda: s.torihuda, modern: s.modern, theme: s.theme, kami: ls.slice(0, 3), key: hira([strip(s.second), kana(s.second), ls.slice(3).join(''), String(s.yomi || '').split('　')[1] || '', strip(s.name), kana(s.name)].join('|')) }); }
}
const face = n => window.FudaFace.html(SONGS[n].fuda, { vcenter: true, big: true });

/* ── 音 ── */
let ac = null, master = null, noiseB = null, files = {}, wind = null, bird = 6, drum = 0;
const FILES = ['strong-wind', 'uguisu', 'mejiro', 'shou', 'kozutsumi', 'hyoushigi', 'applause', 'wadaiko', 'tap'];
function audio() {
  if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); master = ac.createGain(); const l = ac.createDynamicsCompressor(); l.threshold.value = -12; l.ratio.value = 6; master.connect(l); l.connect(ac.destination); noiseB = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    FILES.forEach(f => fetch(`sound/${f}.mp3?20261224-01`).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => ac.decodeAudioData(b)).then(b => { files[f] = b; if (f === 'strong-wind') { const s = ac.createBufferSource(); wind = ac.createGain(); wind.gain.value = 0; s.buffer = b; s.loop = true; s.connect(wind); wind.connect(master); s.start(); } }).catch(() => {})); }
  if (ac.state === 'suspended') ac.resume(); master.gain.value = VOL[opt.vol];
}
const sounding = () => ac && opt.vol !== 'off' && !document.hidden;
function play(f, v = .6, cut = 0) { if (!sounding() || !files[f]) return; const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime; s.buffer = files[f]; g.gain.value = v; if (cut) { g.gain.setValueAtTime(v, t + cut * .7); g.gain.linearRampToValueAtTime(0, t + cut); } s.connect(g); g.connect(master); s.start(t); if (cut) s.stop(t + cut); }
function rustle(v, f, len) { if (!sounding()) return; const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = noiseB; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = .7; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0004, t + len); s.connect(b); b.connect(g); g.connect(master); s.start(t, Math.random() * .7); s.stop(t + len); }
const voice = gameVoice({ ctx: () => ac, out: () => master, on: sounding, gain: 1.5 }); let full = null;
async function readWhole(n) { stopVoice(); if (!sounding()) return; const my = {}; full = my; const b = await voice.load(n); if (!b || full !== my || !sounding()) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = 1.5; s.connect(g); g.connect(master); s.start(); my.s = s; my.g = g; s.onended = () => { if (full === my) full = null; }; }
function stopVoice() { voice.stop(); const v = full; full = null; if (v && v.s) { v.g.gain.setTargetAtTime(0, ac.currentTime, .08); v.s.stop(ac.currentTime + .4); } }
function ambient(dt) { if (!ac) return; const h = X.env.happy, on = playing && sounding(); if (wind) wind.gain.setTargetAtTime(on ? (.02 + .17 * (1 - h)) * (full ? .4 : 1) : 0, ac.currentTime, .6); if (!on) return; bird -= dt; if (bird < 0) { bird = 9 + Math.random() * 14; if (h > .25 && X.env.night < .3) play(h > .5 && Math.random() < .5 ? 'uguisu' : 'mejiro', .22 + h * .12, 5); } if (X.env.fest && playing) { drum -= dt; if (drum < 0) { drum = 5.5 + Math.random() * 5; play('wadaiko', .16, 2.5); } } }
document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) { ac.suspend(); if (playing) save(); } else if (opt.vol !== 'off') ac.resume(); });

/* ── 画面 ── */
let playing = false, mode = 'off', X = null, last = 0, near = null, stick = null, tapGo = null, ending = false;   // mode … walk・talk・book・song・cut・pick
const keys = new Set(), sec = $('game-section'), gv = gameViewport({ relayout: () => layout(), bg: '#2f2a35', canvas: '#rp-canvas', panels: { '#rp-talk': '#fffaf0' }, fills: ['#rp-book', '#rp-song', '#rp-end'], tint: { '#rp-talk': '#fffaf0' } });
function layout() { if (!X || !playing) return; const w = sec.clientWidth, h = sec.clientHeight + gv.ext(); if (w && h) X.resize(w, h); sec.style.setProperty('--ph', `${$('rp-talk').offsetHeight + parseFloat(getComputedStyle($('rp-talk')).bottom || 0)}px`); if (!$('rp-talk').classList.contains('away')) X.camera.pad($('rp-talk').offsetHeight * .92 + gv.ext()); }
addEventListener('resize', () => { if (playing) { gv.sync(); layout(); } });
const setMode = m => { mode = m; sec.dataset.mode = m; if (m !== 'walk') { keys.clear(); dropStick(); near = null; $('rp-act').hidden = true; } };
let tToast = 0; function toast(html, sec2 = 2.6) { const t = $('rp-toast'); t.innerHTML = html; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); clearTimeout(tToast); tToast = setTimeout(() => t.classList.remove('on'), sec2 * 1000); }
function hud() {
  const v = happy(), t = target(); $('rp-happy-v').textContent = v; $('rp-happy-bar').style.width = `${v}%`; $('rp-happy').dataset.face = v < 20 ? '😢' : v < 45 ? '😟' : v < 70 ? '🙂' : v < 95 ? '😊' : '🥰'; X.setHappy(v / 100); X.setQuick(perk('brave') ? 1.25 : 1);
  $('rp-goal').innerHTML = `<small>つぎにすること</small>${t ? t.goal : G.deeds.length < DEEDS ? `村のお手伝いをする（あと${DEEDS - G.deeds.length}こ）` : '村の人たちと話す'}`; $('rp-songs').textContent = `${G.solved.length}`;
}
function gain(id, n = 1) { const s = STATS.find(q => q.id === id), a = G.stats[id]; G.stats[id] += n; if (a < s.lv && G.stats[id] >= s.lv) { if (id === 'kind') PEOPLE.forEach(p => { if (G.tries[p.id] && !solved(p.id)) G.tries[p.id].left++; }); return `<b>${s.name}＋${n}</b><span class="perk">できることが増えた：${s.perk}</span>`; } return `<b>${s.name}＋${n}</b>`; }

/* ── 会話 ── */
let wake = null;   // 送る・選ぶを待っているとき { ok, ng, press }
const hold = press => new Promise((ok, ng) => { wake = { ok, ng, press }; });
const free = v => { const w = wake; wake = null; if (w) w.ok(v); };
const talkBox = $('rp-talk'), openTalk = () => { talkBox.classList.remove('away'); layout(); }, closeTalk = () => { talkBox.classList.add('away'); X.camera.pad(0); };
function moods(who, mood, talking) { X.people.forEach((p, id) => { p.talking = talking && id === who; if (id === who) { if (mood === 'talk') p.mood = p.mood === 'sad' ? '' : p.mood; else if (mood) { if (p.mood !== mood) p.since = 0; p.mood = mood; } if (talking && !['cheer', 'give', 'look'].includes(p.act)) p.act = mood === 'oops' || mood === 'angry' ? 'idle' : 'talk'; } else if (p.act === 'talk') p.act = 'idle'; }); }
async function say(lines) {
  openTalk(); $('rp-menu').hidden = true; $('rp-say').hidden = false;
  for (const [who, text, mood] of lines) {
    const who2 = who === 'me' ? (G.hero === 'lion' ? 'ライオン' : 'パンダ') : NAME[who] || ''; $('rp-name').textContent = who2; $('rp-name').hidden = !who2; $('rp-name').className = who === 'me' ? 'me' : ''; const box = $('rp-text'); box.innerHTML = ''; box.className = who ? '' : 'narr';
    const cs = [...text], spans = cs.map(c => { const s = el('span'); s.textContent = c; box.append(s); return s; }); moods(who, mood, !!who); $('rp-next').hidden = true; let done = false, i = 0; layout();
    const end = () => { if (done) return; done = true; clearInterval(tm); spans.forEach(s => s.classList.add('on')); moods(who, mood, false); $('rp-next').hidden = false; };
    const tm = setInterval(() => { if (quitOpen()) return; if (i >= spans.length) { end(); return; } spans[i++].classList.add('on'); if (i % 3 === 0) rustle(.035, who === 'bear' ? 700 : who === 'owl' || who === 'elder' ? 1000 : 1900, .05); }, 32 / FAST);
    try { await hold(() => { if (!done) end(); else free(); }); } finally { clearInterval(tm); } play('tap', .12);
  }
  moods(null, '', false); X.people.forEach(p => { if (p.act === 'talk') p.act = 'idle'; });
}
function choose(items, head = '') {   // items … { t 文, sub, cls, off }
  openTalk(); $('rp-say').hidden = true; const m = $('rp-menu'); m.hidden = false; m.innerHTML = head; const list = el('div', 'rp-list'); items.forEach((q, i) => { const b = el('button', `rp-opt ${q.cls || ''}`, `<span>${q.t}</span>${q.sub ? `<small>${q.sub}</small>` : ''}`); b.type = 'button'; b.disabled = !!q.off; b.addEventListener('click', () => { play('tap', .2); free(i); }); list.append(b); }); m.append(list); layout(); m.scrollTop = 0; return hold(null);
}
// 心の中の上の句：まだわからない字は ○
function hidden(p) { const k = tri(p.id).letters; let i = 0; return `<div class="rp-hidden" lang="ja" aria-label="心の中の上の句">${SONGS[p.uta].kami.map(l => `<span>${[...l].map(c => (i++ < k ? `<b>${c}</b>` : '<i>○</i>')).join('')}</span>`).join('')}</div>`; }
function addClue(p, i) {
  const h = heard(p.id); if (h.includes(i)) return; h.push(i); const t = tri(p.id); if (t.left < 1) t.left = 1; if (h.length === 5) t.letters = Math.max(t.letters, 2);
  const c = clue(p, i); play('kozutsumi', .3, 1.2); toast(`<b>手がかり</b>${c[1]}${h.length === 5 ? '<span class="perk">手がかりが全部そろい、上の句の始まりが見えてきた</span>' : ''}`, 3); save();
}
const clue = (p, i) => (i < 3 ? p.topics[i].clue : i === 3 ? p.look.clue : p.friend.clue);

async function talk(id) { $('rp-toast').classList.remove('on');
  setMode('talk'); const a = X.people.get(id), p = person(id); await X.meet(id);
  if (id === 'elder') {
    const t = target(), r = PEOPLE[0]; if (!solved('rabbit') && heard('rabbit').length && !heard('rabbit').includes(4)) { await say(r.friend.lines); addClue(r, 4); } else await say([['elder', REGION.elder.tips[t ? PEOPLE.indexOf(t) : 5], 'talk']]);
  } else if (id === 'kitten') await say([['kitten', G.solved.length > 3 ? 'おこんさんの宿で、いわおおじさんと、かくれんぼしたの！ すぐ見つかるんだよ、大きいから！' : 'ただいまって言える場所があるの、うれしいな！', 'happy']]);
  else if (!p) { const c = REGION.crowd[+id.slice(1)], n = Math.min(5, G.solved.length); NAME[id] = '村の人'; await say([[id, c.lines[n], n ? 'happy' : 'sad']]); }
  else if (solved(id)) {
    const q = PEOPLE.find(z => z.friend.from === id && open(z) && !solved(z.id));
    if (q && !heard(q.id).includes(4)) { await say(q.friend.lines); addClue(q, 4); } else await say([[id, p.idle[(a.n = (a.n ?? -1) + 1) % p.idle.length], 'happy']]);
  } else if (!open(p)) await say(p.lock);
  else { if (!G.hello.includes(id)) { if (id === 'cat') { X.me.act = 'give'; setTimeout(() => { if (X.me.act === 'give') X.me.act = 'idle'; }, 1600); } await say(p.hello); G.hello.push(id); save(); } if (await hub(p)) return; }
  leave();
}
function leave() { closeTalk(); X.people.forEach(p => { p.act = 'idle'; p.talking = false; if (p.id === 'me') p.mood = ''; }); X.part(); setMode('walk'); hud(); save(); }

/* 話題をえらぶ・歌を贈る。歌がそろったら true */
async function hub(p) {
  for (;;) {
    const h = heard(p.id), t = tri(p.id), items = p.topics.map((q, i) => ({ t: q.q, cls: h.includes(i) ? 'done' : '', sub: h.includes(i) ? 'もう一度聞く' : '' })), can = h.length > 0 && t.left > 0;
    items.push({ t: '歌を贈る', cls: 'main', sub: !h.length ? '先に、話を聞こう' : t.left > 0 ? `下の句の札をえらぶ（あと${t.left}回）` : '新しい手がかりを見つけると、また贈れる', off: !can }, { t: 'またあとで', cls: 'sub' });
    const more = []; if (!h.includes(3)) more.push(`近くの「${p.look.name}」を調べる`); if (!h.includes(4)) more.push(`${NAME[p.friend.from]}に聞く`);
    const k = await choose(items, `<div class="rp-hub"><p>${p.name}の、心の中の上の句</p>${hidden(p)}<p class="cl">手がかり <b>${h.length}</b>／5${more.length ? `<small>ほかにも：${more.join('・')}</small>` : ''}</p></div>`);
    if (k < 3) { await say(p.topics[k].lines); addClue(p, k); continue; }
    if (k === 4) return false;
    const n = await pickCard(p); if (!n) continue;
    if (await offer(p, n)) return true;
  }
}
async function offer(p, n) {
  const a = X.people.get(p.id), t = tri(p.id); $('rp-say').hidden = true; $('rp-menu').hidden = true; closeTalk(); X.me.act = 'give'; play('kozutsumi', .3, 1); const card = $('rp-fly'); card.innerHTML = face(n); card.hidden = false; card.className = 'karuta_card ff-card'; window.FudaFace.fit(card); void card.offsetWidth; card.classList.add('go'); await X.wait(1.25 / FAST); card.hidden = true;
  if (n === p.uta) { await complete(p); return true; }
  X.me.act = 'idle'; t.miss++; t.left--; a.act = 'idle'; const near2 = p.near[n]; await say([[p.id, near2 || p.wrong[(t.miss - 1) % p.wrong.length], near2 ? 'oops' : 'sad']]);
  if (near2) toast('<b>おしい！</b>似ているけれど、ちがう歌', 2.4);
  if (t.left < 1) {
    if (heard(p.id).length < 5) await say([['me', `あわてて贈っても、心にはとどかないんだ。もっと手がかりをさがそう。${heard(p.id).filter(i => i < 3).length < 3 ? '' : '近くの物や、仲間に聞くのもよさそうだ。'}`, 'talk']]);
    else { t.letters = Math.min(17, t.letters + 3); t.left = 1; await say([[p.id, '待って……。あなたと話していたら、歌の始まりが、少しうかんできた。', 'happy']]); toast('<b>上の句の文字が見えてきた</b>', 2.4); }
  }
  a.mood = a.mood === 'oops' ? 'sad' : a.mood; save(); return false;
}

/* ── 歌がそろう ── */
async function complete(p) {
  const s = SONGS[p.uta], t = tri(p.id), star = t.miss + t.narrow === 0 ? 3 : t.miss + t.narrow < 3 ? 2 : 1, a = X.people.get(p.id); setMode('song'); X.me.mood = a.mood = 'happy'; X.glitter(a.x, a.z, 30, .8); X.glitter(X.me.x, X.me.z, 24, .8); play('shou', .5, 9);
  const o = $('rp-song'); o.className = ''; o.hidden = false; $('rp-half-u').innerHTML = `<p lang="ja">${s.up}</p>`; $('rp-half-l').innerHTML = `<p lang="ja">${s.low}</p>`; $('rp-poem').innerHTML = `<p lang="ja">${s.up}<br>${s.low}</p><cite>${s.nameR}</cite>`;
  $('rp-song-info').innerHTML = `<p class="st" aria-label="評価 ${star}">${'★'.repeat(star)}<i>${'★'.repeat(3 - star)}</i>${star === 3 ? '<small>ひとめで見ぬいた！</small>' : ''}</p><h3>歌の意味</h3><p>${s.modern}</p><h3>本当のお話</h3><p>${NOTES[p.uta]}</p><h3 class="tale">この物語で起きたこと</h3><p>${p.happened}<small>（ゲームの中のお話です）</small></p>`;
  $('rp-song-next').hidden = true; void o.offsetWidth; o.classList.add('fly'); await X.wait(1.5 / FAST); o.classList.add('join'); rustle(.2, 3200, .9); readWhole(p.uta); await X.wait(1.4 / FAST); o.classList.add('show'); $('rp-song-info').scrollTop = 0; await X.wait(.7 / FAST); $('rp-song-next').hidden = false; $('rp-song-next').focus({ preventScroll: true }); await hold(null);
  o.classList.add('out'); await X.wait(.35); o.hidden = true; X.me.act = 'idle'; setMode('cut');
  G.solved.push(p.id); G.stars[p.id] = Math.max(G.stars[p.id] || 0, star); const g = gain('trust'); save(); hud(); await SCENES[p.id](p, a); if (p.id !== 'owl') toast(`${g}<span class="perk">${p.gain}</span>`, 3.6); save();
  if (p.id === 'owl') await finale(); else { leave(); const t2 = target(); if (t2) X.guide(p.id, t2.id).catch(trap); }
}
const cheer = (...ids) => ids.forEach(id => { const p = X.people.get(id); p.act = 'cheer'; p.mood = 'happy'; });
const SCENES = {
  async rabbit(p, a) { X.camera.shot([-11.5, 6.2, 15.5], [-12.4, .2, 5.6], 2.6); a.rest = null; cheer('rabbit'); play('applause', .12, 3); await Promise.all([X.bloom('rabbit'), X.act.grow()]); a.act = 'idle'; X.camera.talk('rabbit'); await say(p.after); },
  async cat(p, a) {
    const k = X.people.get('kitten'); X.act.seat('kitten', 20.6, 7.6, -1.6); X.show(k, true); k.mood = 'happy'; X.camera.shot([15.4, 3.4, 14.2], [16.6, .7, 6.4], 2.6); const b = X.bloom('cat'); await X.wait(.6); X.turn(a, k.x, k.z); a.mood = 'oops'; await X.walk('kitten', 15.4, 6.5, 3.6); a.mood = 'happy'; X.turn(k, a.x, a.z); X.glitter(15, 6.2, 26, .7, ['#ff9fb8', '#ffe27a', '#ffffff']); cheer('cat', 'kitten'); play('applause', .14, 3.5); await b; a.act = k.act = 'idle';
    X.act.butterflies(4); X.camera.shot([14.2, 1.9, 11.2], [14.4, .7, 6], 3); a.face = .6; k.face = -.7; await say(p.after); await X.walk('kitten', 13.3, 6.9, 2); k.ry = .3;
  },
  async bear(p, a) {
    a.rest = null; closeTalk(); X.act.night(1); X.camera.shot([4.6, 1.1, 14.4], [3.2, 2.5, 4], 1.6); a.act = X.me.act = 'look'; a.face = X.me.face = Math.PI * .93; await X.wait(3.6 / FAST); X.camera.shot([4.2, 1.5, 15.6], [3.8, 3.6, 0], 1); await X.wait(2.4 / FAST); await X.bloom('bear'); a.face = -.5; X.me.face = .8; a.act = X.me.act = 'idle'; X.camera.talk('bear'); await say(p.after.slice(0, 2)); closeTalk(); await X.act.disarm(); cheer('bear'); play('applause', .14, 3); await X.wait(1); a.act = 'idle'; await say(p.after.slice(2, 3)); closeTalk(); X.act.night(0);
    X.camera.shot([-6.6, 4.6, 2.6], [-7.2, 1, -8.6], 2.4); X.act.seat('bear', -5.2, -6.6, -2.4, 'work'); for (let i = 0; i < 3; i++) { await X.wait(.5); play('hyoushigi', .16, .5); } X.env.smoke = false; await X.act.fix(0); X.camera.shot([12.2, 3.6, 2.6], [16, 1, -4.4], 2.6); await X.wait(.8); await X.act.fix(1); play('applause', .14, 3); await X.wait(.6);
    a.rest = null; X.act.seat('bear', -5.2, -6.6, .5); X.act.seat('me', -6.6, -6.2, 1.1); X.camera.talk('bear'); X.camera.cut(); a.face = -.6; await say(p.after.slice(3));
  },
  async fox(p, a) {
    X.camera.shot([11.2, 3.2, 2], [11.4, 1.6, -6], 2.4); await Promise.all([X.bloom('fox'), X.act.plum()]); cheer('fox'); play('applause', .12, 3); await X.wait(1.2); a.act = 'idle'; X.camera.talk('fox'); await say(p.after.slice(0, 2)); closeTalk(); const b = X.people.get('bear'); X.act.seat('bear', 3.4, -4.6, 1.4); b.mood = 'oops'; X.camera.shot(...(sec.clientHeight > sec.clientWidth ? [[8.5, 3.4, 6.2], [8.5, .7, -5]] : [[8.6, 2.4, 1.6], [8.9, .9, -5.2]]), 2.4); await X.walk('bear', 7.2, -4.4, 2.6); X.turn(a, b.x, b.z); X.turn(b, a.x, a.z); X.turn(X.me, b.x, b.z); await say(p.after.slice(2, 4)); cheer('bear'); await X.wait(.8); b.act = 'idle'; X.turn(a, X.me.x, X.me.z); await say(p.after.slice(4)); closeTalk(); await X.walk('bear', 3, -4.4, 2.8); X.act.seat('bear', -5.2, -6.6, .5);
  },
  async owl(p, a) {
    X.camera.talk('owl'); await say(p.after.slice(0, 1)); closeTalk(); X.camera.shot([.4, 3.4, -3], [0, 1.4, -13.6], 2.2); cheer('owl'); await say(p.after.slice(1)); closeTalk(); play('wadaiko', .4, 3); await X.act.gate(); a.act = 'idle'; ['c4', 'c5'].forEach((k, i) => { const c = X.people.get(k); X.act.seat(k, i * 1.4 - .7, -20 - i, 0); X.show(c, true); c.mood = 'happy'; }); const w = Promise.all([X.walk('c4', -.3, -9.9, 2.7), X.walk('c5', -1.7, -10.4, 2.7)]); play('applause', .25, 5); await w; cheer('c4', 'c5');
    X.camera.shot([2, 14, 17], [0, 0, -1], 1.5); await X.bloom('owl');
  },
};
/* 5首がそろった：村の祭り */
async function finale() {
  setMode('cut'); hud(); X.setHappy(1); X.act.festival(true); X.act.night(.62); X.act.butterflies(7); const row = (ks, xs, z) => ks.forEach((k, i) => { const p = X.people.get(k); X.act.seat(k, xs[i], z, -xs[i] * .07, 'dance'); X.show(p, true); p.mood = 'happy'; });
  row(['c2', 'fox', 'owl', 'bear', 'elder', 'c1', 'c0'], [-3.7, -2.45, -1.2, .1, 1.4, 2.6, 3.7], 3.5); row(['c5', 'rabbit', 'c3', 'kitten', 'cat', 'c4'], [-3.2, -2.1, -1.05, 1, 2.05, 3.2], 5); X.act.seat('me', 0, 5.4, 0); X.me.mood = 'happy'; X.me.rest = 'dance';
  X.camera.shot([0, 7.4, 16], [0, .6, 3.6], 1.6); play('wadaiko', .4, 4); play('applause', .3, 6); await X.wait(4.2 / FAST); X.camera.shot(...(sec.clientHeight > sec.clientWidth ? [[0, 4.6, 17.4], [0, .9, 4.4]] : [[0, 3.7, 14.4], [0, .95, 4.4]]), 1.4); await say(REGION.ending); closeTalk(); G.ended = true; save(); await endCard(); X.me.rest = null; X.people.forEach(p => { p.rest = null; }); X.act.night(0); X.restore({ solved: G.solved, deeds: G.deeds, happy: happy() / 100, pos: { x: .2, z: 4.4, ry: 0 } }); leave();
}
function endCard() {
  setMode('song'); const t = PEOPLE.reduce((n, p) => n + (G.stars[p.id] || 0), 0), o = $('rp-end'), left = DEEDS - G.deeds.length;
  $('rp-end-body').innerHTML = `<p class="ch">第一章　国境の村</p><h2>おわり</h2><blockquote>「百の歌を集めたのではない。<br>百の心をつないだのだ。」</blockquote><p class="msg">平和は、誰かを幸せにすることから始まる。</p><ul class="res"><li><small>つないだ歌</small><b>5</b>／100首</li><li><small>星</small><b>${t}</b>／15</li><li><small>幸福度</small><b>${happy()}</b>％</li></ul>${left ? `<p>村には、まだ手伝えることが <b>${left}こ</b> 残っています。</p>` : '<p>村のお手伝いも、全部できました！</p>'}<p class="soon">次の国の物語は、ただいま準備中です。</p>`;
  o.hidden = false; play('shou', .4, 8); return hold(null).then(() => { o.hidden = true; });
}

/* ── 調べる・手伝う ── */
async function look(p) { setMode('talk'); X.me.to = null; X.turn(X.me, p.look.x, p.look.z); const first = !heard(p.id).includes(3); await say(p.look.lines); if (first) { const g = gain('wise'); addClue(p, 3); toast(`<b>手がかり</b>${p.look.clue[1]}<span class="perk">${g}</span>`, 3.2); } leave(); }
async function board() { setMode('talk'); X.turn(X.me, 5, -2.1); await say(REGION.board.lines); if (!G.seen.includes('board')) { G.seen.push('board'); toast(gain('wise')); } leave(); }
async function help(d) {
  setMode('cut'); const T = REGION.deedText[d.kind]; X.me.to = null; X.turn(X.me, d.x, d.z); X.me.act = d.kind === 'flower' || d.kind === 'well' ? 'dig' : 'work'; for (let i = 0; i < 3; i++) { await X.wait(.32 / FAST); d.kind === 'rubble' ? rustle(.3, 500, .16) : rustle(.12, 2600, .22); } X.deed(d.id); G.deeds.push(d.id); X.me.act = 'cheer'; X.me.mood = 'happy'; toast(`${T[1]}<span class="perk">${gain(T[2])}　幸福度＋${DEED}</span>`); await X.wait(.9 / FAST); X.me.act = 'idle'; X.me.mood = ''; setMode('walk'); hud(); save();
}
function spots() {
  const m = X.me, out = [], put = (d, r, label, go, y, k = 0) => { if (d < r) out.push({ d: d - k, label, go, y }); }, D = o => Math.hypot(m.x - o.x, m.z - o.z);
  X.people.forEach((p, id) => { if (p !== m && p.vis) put(D(p) - p.r, 1.35, `<small>話す</small>${id[0] === 'c' && id !== 'cat' ? '村の人' : NAME[id]}`, { t: 'talk', id }, [p.x, 1.62 * p.f.size + .1, p.z], .25); });
  PEOPLE.forEach(p => { if (!solved(p.id)) put(D(p.look) - .3, 1.3, `<small>調べる</small>${p.look.name}`, { t: 'look', id: p.id }, [p.look.x, 1.5, p.look.z]); });
  put(D(REGION.board) - .5, 1.3, `<small>読む</small>${REGION.board.name}`, { t: 'board' }, [5, 2, -2.1]);
  REGION.deeds.forEach(d => { if (!G.deeds.includes(d.id)) put(D(d) - (d.kind === 'well' ? .9 : .5), 1.2, `<small>手伝う</small>${REGION.deedText[d.kind][0]}`, { t: 'deed', id: d.id }, [d.x, d.kind === 'well' ? 2.3 : 1.25, d.z]); });
  return out.sort((a, b) => a.d - b.d)[0] || null;
}
function interact(s = near) {
  if (mode !== 'walk' || !s) return; tapGo = null; play('tap', .2); const { t, id } = s.go; X.me.to = null; let job; if (t === 'talk') job = talk(id); if (t === 'look') job = look(person(id)); if (t === 'board') job = board(); if (t === 'deed') job = help(REGION.deeds.find(d => d.id === id)); job.catch(trap);
}
const trap = e => { if (e !== CANCEL) throw e; };

/* ── 手帳：手がかり・札・図鑑・地図・主人公 ── */
let tab = 'clue', pick = null, sel = 0, flt = 'all', thm = '', bookBack = 'walk';
const TABS = [['clue', '手がかり'], ['card', '下の句'], ['zukan', '図鑑'], ['map', '地図'], ['me', '主人公']];
function openBook(t = tab, p = null) { if (!p && mode !== 'walk') return; bookBack = mode; pick = p; tab = t; sel = 0; setMode('book'); $('rp-toast').classList.remove('on'); $('rp-book').hidden = false; $('rp-book').classList.toggle('pick', !!p); if (p) { flt = 'todo'; $('rp-q').value = ''; } tabs(); page(); play('tap', .2); }
function closeBook(v = 0) { if ($('rp-book').hidden) return; $('rp-book').hidden = true; voice.stop(); const p = pick; pick = null; setMode(p ? 'talk' : 'walk'); if (p) free(v); else if (v !== 'quit') { hud(); save(); } }
const pickCard = p => { openBook('card', p); return hold(null); };
function tabs() { $('rp-tabs').innerHTML = ''; $('rp-tabs').hidden = !!pick; TABS.forEach(([k, n]) => { const b = el('button', k === tab ? 'on' : '', n); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', k === tab); b.addEventListener('click', () => { tab = k; sel = 0; play('tap', .15); tabs(); page(); }); $('rp-tabs').append(b); }); $('rp-book-t').textContent = pick ? `${pick.name}に、どの札を贈る？` : '旅の手帳'; }
const clueList = p => heard(p.id).map(i => { const c = clue(p, i); return `<li><b>${c[0]}</b><span>${c[1]}</span></li>`; }).join('');
function page() {
  const b = $('rp-page'), c = tab === 'card'; $('rp-find').hidden = !c; b.className = `pg-${tab}`; b.scrollTop = 0; $('rp-pickinfo').hidden = !pick; $('rp-sheet').hidden = true;
  if (c) { cards(); return; }
  if (tab === 'clue') {
    const list = PEOPLE.filter(p => heard(p.id).length || G.hello.includes(p.id)); b.innerHTML = list.length ? '' : '<p class="none">まだ手がかりがありません。<br>村の人と話したり、物を調べたりすると、ここに書きとめます。</p>';
    list.sort((x, y) => solved(x.id) - solved(y.id)).forEach(p => { const s = SONGS[p.uta]; b.append(el('section', solved(p.id) ? 'ok' : '', `<h3>${p.name}${solved(p.id) ? '<em>歌がそろった</em>' : `<em>手がかり ${heard(p.id).length}／5</em>`}</h3>${solved(p.id) ? `<p class="uta" lang="ja">${strip(s.up)}${strip(s.low)}<small>${s.name}</small></p>` : `${hidden(p)}<ul>${clueList(p)}</ul>`}`)); });
  }
  if (tab === 'zukan') {
    b.innerHTML = `<p class="cnt">つないだ歌 <b>${G.solved.length}</b>／100首</p>`; if (G.solved.length) b.append(el('p', 'tip', '歌をえらぶと、解説が読めます。初めて読むと「教養」が上がります。'));
    PEOPLE.filter(p => solved(p.id)).forEach(p => { const s = SONGS[p.uta], d = el('details', '', `<summary><span class="no">${p.uta}</span><span lang="ja">${strip(s.up)}<br>${strip(s.low)}</span><i>${'★'.repeat(G.stars[p.id] || 1)}</i></summary><p class="poet">${s.nameR}</p><h4>歌の意味</h4><p>${s.modern}</p><h4>本当のお話</h4><p>${NOTES[p.uta]}</p><h4 class="tale">この物語で起きたこと（ゲームの中のお話）</h4><p>${p.happened}</p><p><button type="button" class="rp-mini">♪ 歌を聞く</button><a href="${p.uta}.html" target="_blank" rel="noopener">くわしい解説のページ</a></p>`); d.addEventListener('toggle', () => { if (d.open && !G.seen.includes(`z${p.uta}`)) { G.seen.push(`z${p.uta}`); toast(gain('learn')); save(); } }); d.querySelector('button').addEventListener('click', () => readWhole(p.uta)); b.append(d); });
    const g = el('div', 'dots'); for (let n = 1; n <= 100; n++) g.append(el('i', PEOPLE.some(p => p.uta === n && solved(p.id)) ? 'on' : '', n)); b.append(g);
  }
  if (tab === 'me') { const t = PEOPLE.reduce((n, p) => n + (G.stars[p.id] || 0), 0); b.innerHTML = `<p class="who">${G.hero === 'lion' ? '🦁 ライオン' : '🐼 パンダ'}<small>つないだ歌 ${G.solved.length}首　★${t}　お手伝い ${G.deeds.length}／${DEEDS}</small></p><ul class="stats">${STATS.map(s => { const v = level(s.id), ok = v >= s.lv; return `<li><b>${s.name}</b><span class="lv">${'●'.repeat(Math.min(v, 6))}<i>${'●'.repeat(Math.max(0, 6 - v))}</i></span><p>${s.how}</p><p class="${ok ? 'perk ok' : 'perk'}">${ok ? '✓ ' : `${s.lv}まで上がると：`}${s.perk}</p></li>`; }).join('')}</ul><div class="vol"><span>音量</span>${[['off', 'なし'], ['low', '小'], ['mid', '中'], ['high', '大']].map(([k, n]) => `<button type="button" data-v="${k}" class="${opt.vol === k ? 'on' : ''}">${n}</button>`).join('')}</div>`; b.querySelectorAll('.vol button').forEach(q => q.addEventListener('click', () => { opt.vol = q.dataset.v; volume(); b.querySelectorAll('.vol button').forEach(z => z.classList.toggle('on', z === q)); })); }
  if (tab === 'map') mapPage(b);
}
function mapPage(b) {
  const sx = x => 200 + x * 9.2, sy = z => 152 + z * 9.4, t = target(), m = X.me, R = (x, z, w, d, c) => `<rect x="${sx(x - w / 2)}" y="${sy(z - d / 2)}" width="${w * 9.2}" height="${d * 9.4}" rx="3" fill="${c}"/>`, T = (x, z, s) => `<text x="${sx(x)}" y="${sy(z)}" text-anchor="middle">${s}</text>`;
  const h = clamp(happy() / 100, 0, 1), mix = (p, q) => `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * h))})`;
  b.innerHTML = `<h3>${REGION.name}</h3><svg viewBox="0 0 400 300" role="img" aria-label="村の地図"><rect width="400" height="300" rx="12" fill="${mix([190, 172, 138], [142, 196, 106])}"/><g fill="none" stroke="${mix([214, 196, 164], [240, 220, 172])}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"><path d="M62 114V152L99 173L154 176L200 167L255 165L310 182L333 212L392 222"/><path d="M200 170V28M204 104L285 101L320 105M209 170L215 208L224 240M196 96L131 91M62 152L77 180"/></g><ellipse cx="${sx(0)}" cy="${sy(1.4)}" rx="33" ry="29" fill="${mix([214, 196, 164], [240, 220, 172])}"/><ellipse cx="${sx(-3.6)}" cy="${sy(8.6)}" rx="25" ry="16" fill="${solved('bear') ? '#5fb0cc' : '#8c7a5c'}"/>${R(-13.4, 6.7, 6, 4.2, solved('rabbit') ? '#6b8f3a' : '#7a5c3e')}${R(-15, -8.6, 4, 3, '#cf4a34')}${R(8.2, -8.6, 5.6, 3.2, '#8a5c34')}${R(-7.6, -9.4, 4, 2.8, solved('bear') ? '#a9743f' : '#5b5048')}${R(16.4, -4.6, 3.6, 2.8, solved('bear') ? '#a9743f' : '#5b5048')}<path d="M8 20H180M220 20H392" stroke="#5e4a38" stroke-width="6"/>${solved('owl') ? '' : '<path d="M180 20H220" stroke="#b3512f" stroke-width="6"/>'}<circle cx="${sx(16.2)}" cy="${sy(4.4)}" r="15" fill="${mix([120, 120, 80], [54, 122, 66])}"/><circle cx="${sx(12.4)}" cy="${sy(-6.6)}" r="12" fill="${solved('fox') ? '#ff9dba' : '#8a6a58'}"/><g class="lb">${T(-15, -11, '神社')}${T(8.2, -11, '宿屋')}${T(-13.4, 10.4, '畑')}${T(0, -10.6, '関所')}${T(16, 7.9, '松の木')}${T(-3.6, 11.8, '池')}${T(5.6, 12, 'たき火')}</g>${G.solved.length > 1 ? `<path class="tie" d="M${G.solved.map(id => `${sx(X.people.get(id).x)} ${sy(X.people.get(id).z)}`).join('L')}"/>` : ''}${todo().map(d => `<g class="hp"><circle cx="${sx(d.x)}" cy="${sy(d.z)}" r="9"/><text x="${sx(d.x)}" y="${sy(d.z) + 4.5}" text-anchor="middle">手</text></g>`).join('')}${t ? (() => { const p = X.people.get(t.id); return `<g class="go"><circle cx="${sx(p.x)}" cy="${sy(p.z)}" r="11"/><text x="${sx(p.x)}" y="${sy(p.z) + 6}" text-anchor="middle">！</text></g>`; })() : ''}<g transform="translate(${sx(m.x)} ${sy(m.z)}) rotate(${180 - m.face * 57.3})"><path d="M0 -12L8 9L0 4L-8 9Z" fill="#b82343" stroke="#fff" stroke-width="2.5"/></g></svg><p class="lg"><i class="a"></i>今いる所${t ? '<i class="b">！</i>つぎに会う人' : ''}${todo().length ? '<i class="h">手</i>お手伝い' : ''}${G.solved.length > 1 ? '<i class="c"></i>心のつながり' : ''}</p><h3>世界地図</h3><div class="world">${WORLD.map(w => `<div class="${w.open ? 'open' : ''}" style="left:${w.x}%;top:${w.y}%"><b>${w.id}</b><span>${w.name}</span></div>`).join('')}</div><ul class="wl">${WORLD.map(w => `<li class="${w.open ? 'open' : ''}"><b>${w.id}　${w.name}${w.open ? `<em>${G.solved.length === 5 ? '村の歌がそろった' : '旅の途中'}</em>` : '<em class="off">準備中</em>'}</b>${w.text}</li>`).join('')}</ul>`;
}
// 札の一覧。えらぶときは、手がかりを上に出したままにする
function cards() {
  const b = $('rp-page'), q = hira($('rp-q').value.trim()), t = pick && tri(pick.id), left = pick ? 1 + (perk('wise') ? 1 : 0) - t.narrow : 0, isDone = n => PEOPLE.some(p => p.uta === n && solved(p.id));
  if (pick) { $('rp-pickinfo').innerHTML = `${hidden(pick)}<ul>${clueList(pick)}</ul>`; const nb = el('button', 'rp-mini', left > 0 ? `知恵で札をしぼる（あと${left}回）` : 'もうしぼれない'); nb.type = 'button'; nb.disabled = left < 1; nb.addEventListener('click', () => { narrow(pick); cards(); play('kozutsumi', .25, 1); }); $('rp-pickinfo').append(nb); }
  const chips = $('rp-chips'); chips.innerHTML = ''; const chip = (n, on, f) => { const c = el('button', on ? 'on' : '', n); c.type = 'button'; c.addEventListener('click', () => { f(); cards(); }); chips.append(c); };
  [['all', '全部'], ['todo', 'まだの歌'], ['done', 'そろった歌']].forEach(([k, n]) => chip(n, flt === k, () => { flt = k; })); if (perk('learn')) Object.entries(THEME).forEach(([k, n]) => chip(n, thm === k, () => { thm = thm === k ? '' : k; }));
  const list = Array.from({ length: 100 }, (_, i) => i + 1).filter(n => (flt === 'all' || (flt === 'done') === isDone(n)) && (!q || SONGS[n].key.includes(q)) && (!thm || !perk('learn') || SONGS[n].theme === thm) && (!(t && t.set) || t.set.includes(n)));
  b.innerHTML = `<p class="cnt">${list.length}枚${t && t.set ? '（しぼった札の中から）' : ''}</p>`; const g = el('div', 'rp-grid'); list.forEach(n => { const c = el('button', `rp-card${isDone(n) ? ' ok' : ''}`, `<div class="karuta_card ff-card">${face(n)}</div><span>${SONGS[n].name}</span>${perk('learn') ? `<i>${THEME[SONGS[n].theme] || ''}</i>` : ''}`); c.type = 'button'; c.dataset.n = n; c.addEventListener('click', () => sheet(n)); g.append(c); }); if (!list.length) g.append(el('p', 'none', '合う札がありません。さがす言葉を変えてみよう。')); b.append(g); window.FudaFace.fit(g); $('rp-sheet').hidden = true;
}
function sheet(n) {
  sel = n; const s = SONGS[n], o = $('rp-sheet'), dn = PEOPLE.some(p => p.uta === n && solved(p.id)); o.hidden = false; o.innerHTML = `<div class="in"><div class="karuta_card ff-card">${face(n)}</div><div class="tx"><p class="low" lang="ja">${s.low}</p><p class="nm">${s.nameR}</p>${dn ? '<p class="dn">そろった歌</p>' : ''}<div class="bt"><button type="button" class="rp-mini" data-a="hear">♪ 聞く</button>${pick ? '<button type="button" class="rp-give" data-a="give">この札を贈る</button>' : ''}<button type="button" class="rp-mini" data-a="back">もどる</button></div></div></div>`;
  window.FudaFace.fit(o); play('tap', .2); o.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { const a = b.dataset.a; if (a === 'hear') { stopVoice(); voice.read(n, true); } if (a === 'back') { o.hidden = true; voice.stop(); } if (a === 'give') closeBook(n); }));
}
function narrow(p) { const t = tri(p.id), k = t.narrow++ ? 5 : 12, pool = (t.set || [...Object.keys(p.near).map(Number), ...Array.from({ length: 100 }, (_, i) => i + 1)]).filter(n => n !== p.uta && !PEOPLE.some(z => solved(z.id) && z.uta === n)), near2 = pool.filter(n => p.near[n]).sort(() => Math.random() - .5).slice(0, k > 5 ? 5 : 2), rest = [...new Set(pool)].filter(n => !near2.includes(n)).sort(() => Math.random() - .5); t.set = [p.uta, ...new Set([...near2, ...rest])].slice(0, k).sort((a, b) => a - b); save(); }

/* ── 操作 ── */
const cv = $('rp-canvas');
function dropStick() { stick = null; const s = $('rp-stick'); if (s) s.hidden = true; }
cv.addEventListener('pointerdown', e => { if (wake && wake.press) { wake.press(); return; } if (mode !== 'walk' || stick) return; stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, on: false, t: performance.now() }; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* 使えないときは、そのまま */ } });
cv.addEventListener('pointermove', e => { if (!stick || e.pointerId !== stick.id) return; const dx = e.clientX - stick.x, dy = e.clientY - stick.y, d = Math.hypot(dx, dy); if (!stick.on && d > 10) { stick.on = true; tapGo = null; X.me.to = null; const r = sec.getBoundingClientRect(), s = $('rp-stick'); s.hidden = false; s.style.left = `${stick.x - r.left}px`; s.style.top = `${stick.y - r.top}px`; } if (stick.on) { const k = Math.min(1, d / 46); stick.dx = d ? dx / d * k : 0; stick.dy = d ? dy / d * k : 0; $('rp-stick').firstElementChild.style.transform = `translate(${stick.dx * 34}px, ${stick.dy * 34}px)`; } });
const up = e => {
  if (!stick || e.pointerId !== stick.id) return; const s = stick; dropStick(); if (s.on || e.type === 'pointercancel' || mode !== 'walk') return;
  const r = cv.getBoundingClientRect(), g = X.ground(e.clientX - r.left, e.clientY - r.top); if (!g) return;   // さわった所へ歩く。人や物なら、着いたら話す・調べる
  let best = null; X.people.forEach((p, id) => { if (p !== X.me && p.vis) { const d = Math.min(Math.hypot(p.x - g.x, p.z - g.z), Math.hypot(p.x - g.x, p.z - g.z - .9)); if (d < .85 && (!best || d < best.d)) best = { d, x: p.x, z: p.z, r: p.r + .55 }; } }); [...PEOPLE.filter(p => !solved(p.id)).map(p => p.look), REGION.board, ...REGION.deeds.filter(d => !G.deeds.includes(d.id))].forEach(o => { const d = Math.hypot(o.x - g.x, o.z - g.z); if (d < .95 && (!best || d < best.d)) best = { d, x: o.x, z: o.z, r: 1.05 }; });
  tapGo = best ? { act: true } : null; let { x, z } = best || g; if (best) { const d = Math.hypot(X.me.x - x, X.me.z - z) || 1, k = Math.min(1, best.r / d); x += (X.me.x - x) * k; z += (X.me.z - z) * k; } X.walk('me', x, z, 4.2 * X.quick, false).then(() => { if (tapGo && mode === 'walk') { near = spots(); interact(); } tapGo = null; }).catch(trap);
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
const MOVE = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };
addEventListener('keydown', e => {
  if (!playing || quitOpen()) return; const go = ['Enter', 'Space', 'KeyZ'].includes(e.code), typing = e.target.tagName === 'INPUT';
  if (e.code === 'Escape') { if (!$('rp-sheet').hidden) { $('rp-sheet').hidden = true; } else if (mode === 'book') closeBook(0); return; } if (typing) { if (e.code === 'Enter') e.target.blur(); return; }
  if (mode === 'walk') { if (MOVE[e.code]) { e.preventDefault(); keys.add(e.code); X.me.to = null; tapGo = null; } else if (go && !e.repeat && e.target.tagName !== 'BUTTON') { e.preventDefault(); interact(); } else if (!e.repeat && e.code === 'KeyM') openBook('map'); else if (!e.repeat && (e.code === 'KeyB' || e.code === 'KeyC')) openBook(e.code === 'KeyC' ? 'card' : 'clue'); return; }
  if (wake && wake.press && go) { e.preventDefault(); if (!e.repeat) wake.press(); return; }
  if (wake && !$('rp-menu').hidden && mode === 'talk' && ['ArrowUp', 'ArrowDown'].includes(e.code)) { e.preventDefault(); const bs = [...$('rp-menu').querySelectorAll('button:not(:disabled)')], i = bs.indexOf(document.activeElement); bs[(i + (e.code === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus(); }
  if (wake && !$('rp-menu').hidden && mode === 'talk' && /^Digit[1-9]$/.test(e.code)) { const b = $('rp-menu').querySelectorAll('.rp-list button')[+e.code[5] - 1]; if (b && !b.disabled) b.click(); }
});
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); dropStick(); });
talkBox.addEventListener('click', e => { if (wake && wake.press && !e.target.closest('button')) wake.press(); });
$('rp-act').addEventListener('click', () => interact()); $('rp-book-btn').addEventListener('click', () => openBook()); $('rp-close').addEventListener('click', () => closeBook(0)); $('rp-goal').addEventListener('click', () => openBook('map')); $('rp-song-next').addEventListener('click', () => { if (wake) { stopVoice(); free(); } }); $('rp-end-ok').addEventListener('click', () => free());
$('rp-q').addEventListener('input', () => cards());
function volume() { write(OPT, opt); $('rp-sound').textContent = opt.vol === 'off' ? '🔇' : '🔊'; $('rp-sound').setAttribute('aria-label', opt.vol === 'off' ? '音を出す' : '音を消す'); if (master) master.gain.value = VOL[opt.vol]; if (opt.vol === 'off') stopVoice(); }
$('rp-sound').addEventListener('click', () => { opt.vol = opt.vol === 'off' ? opt.back || 'mid' : (opt.back = opt.vol, 'off'); if (opt.vol !== 'off') audio(); volume(); });
let paused = false; wireQuit($('rp-quit'), { text: 'タイトル画面にもどりますか？（ここまでの旅は保存されます）', pause: () => { paused = true; if (ac) ac.suspend(); }, resume: () => { paused = false; if (ac && opt.vol !== 'off') ac.resume(); }, onQuit: () => stop() });

/* ── 毎フレーム ── */
let slow = 0;
function frame(now) {
  if (!playing) return; requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; if (paused || document.hidden) return; const dt = Math.min(.05, raw);
  let input = null; if (mode === 'walk') { let x = 0, z = 0; keys.forEach(k => { x += MOVE[k][0]; z += MOVE[k][1]; }); const d = Math.hypot(x, z); if (d) input = { x: x / d, z: z / d }; else if (stick && stick.on) input = { x: stick.dx, z: stick.dy }; }
  X.step(dt, input); marks(); X.render(); ambient(dt);
  if (raw > .034 && raw < .3) { if (++slow > 70 && X.ratio > .8) { slow = 0; X.setRatio(Math.max(.8, X.ratio * .8)); } } else slow = Math.max(0, slow - .5);
}
// いちばん近いお手伝い。近さが同じくらいの所で矢印がふらつかないように、少し近くなるまで切りかえない
let aim = null; const todo = () => REGION.deeds.filter(d => !G.deeds.includes(d.id));
function nearDeed() {
  const D = d => Math.hypot(d.x - X.me.x, d.z - X.me.z), b = todo().sort((p, q) => D(p) - D(q))[0]; if (!b) return aim = null;
  if (!aim || !todo().includes(aim) || D(b) < D(aim) - 1.2) aim = b; return aim;
}
// 目印を置く。画面の外なら、ふちに矢印で方向を出す
function pin(m, wx, y0, wz, pad) {
  const w = sec.clientWidth, h = sec.clientHeight, top = 104, s = X.screen(wx, y0, wz), off = s.back || s.x < pad || s.x > w - pad || s.y < top || s.y > h - 24; let x = s.x, y = s.y;
  // 主人公から目的地への向きに線をのばし、画面のふちと交わる所に置く
  if (off) { const c = X.screen(X.me.x, y0, X.me.z), cx = clamp(c.x, pad + 1, w - pad - 1), cy = clamp(c.y, top + pad + 1, h - pad - 1), dx = s.back ? wx - X.me.x : s.x - cx, dy = s.back ? wz - X.me.z : s.y - cy, k = Math.min((dx > 0 ? w - pad - cx : cx - pad) / Math.max(.01, Math.abs(dx)), (dy > 0 ? h - pad - cy : cy - top - pad) / Math.max(.01, Math.abs(dy))); x = cx + dx * k; y = cy + dy * k; m.firstElementChild.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`; }
  m.hidden = false; m.className = off ? 'far' : ''; return { x, y, off };
}
const move = (m, q) => { m.style.transform = `translate(${q.x}px, ${q.y}px)`; };
function marks() {
  const m = $('rp-mark'), v = $('rp-help'), a = $('rp-act'), w = sec.clientWidth, h = sec.clientHeight;
  if (mode !== 'walk') { m.hidden = v.hidden = true; return; }
  const n = spots(); if ((n && n.label) !== (near && near.label)) { a.hidden = !n; if (n) $('rp-act').innerHTML = n.label; } near = n; if (n && !a.hidden) { const s = X.screen(...n.y); a.style.left = `${clamp(s.x, 80, w - 80)}px`; a.style.top = `${clamp(s.y, 150, h - 20)}px`; } if (!n) a.hidden = true;
  const t = target(); let q = null; if (!t || (n && n.go.id === t.id && n.go.t === 'talk')) m.hidden = true; else { const p = X.people.get(t.id); q = pin(m, p.x, 1.75 * p.f.size + .2, p.z, 34); move(m, q); }
  const d = nearDeed(); if (!d || (n && n.go.id === d.id)) { v.hidden = true; return; } const r = pin(v, d.x, d.kind === 'well' ? 2.4 : d.kind === 'rubble' ? 1 : 1.1, d.z, 44);
  if (q && q.off && r.off && Math.abs(q.x - r.x) < 76 && Math.abs(q.y - r.y) < 76) { const side = Math.min(r.x, w - r.x) < 50; if (side) r.y = q.y + (r.y >= q.y && q.y < h - 130 || q.y < 220 ? 76 : -76); else r.x = q.x + (r.x >= q.x && q.x < w - 130 || q.x < 130 ? 76 : -76); }   // 2つの矢印が重ならないように
  move(v, r);
}

/* ── はじめる・やめる ── */
function boot() { document.body.classList.add('game-active'); $('start-section').classList.add('hidden'); sec.classList.remove('hidden'); scrollTo(0, 0); playing = true; paused = false; gv.sync(); audio(); volume(); if (!X) { X = createScene(cv, { story: REGION, mobile: matchMedia('(pointer: coarse)').matches, reduced: REDUCED, onStep: () => rustle(.05, 900 + Math.random() * 500, .07) }); if (DEBUG) window.RP = dbg(); } layout(); last = performance.now(); requestAnimationFrame(frame); }
async function start(cont) {
  const s = cont && loadSave(); $('rp-load').textContent = '村を用意しています…'; await new Promise(r => setTimeout(r, 30)); boot(); $('rp-load').textContent = ''; closeTalk(); ['rp-song', 'rp-end', 'rp-book', 'rp-pick'].forEach(k => { $(k).hidden = true; });
  if (s) { G = s; X.setHero(G.hero); X.restore({ solved: G.solved, deeds: G.deeds, happy: happy() / 100, pos: G.pos || REGION.start }); setMode('walk'); hud(); toast('<b>旅の続き</b>', 1.8); return; }
  setMode('pickhero'); X.restore({ solved: [], deeds: [], happy: 0, pos: null }); X.heroes(true); $('rp-pick').hidden = false; let who = 0; const mark = i => { who = i; [0, 1].forEach(k => { X.people.get(`h${k}`).act = k === i ? 'wave' : 'idle'; X.people.get(`h${k}`).mood = k === i ? 'happy' : ''; $(`rp-h${k}`).classList.toggle('on', k === i); }); }; mark(0); $('rp-h0').onclick = () => { mark(0); play('tap', .2); }; $('rp-h1').onclick = () => { mark(1); play('tap', .2); }; $('rp-hgo').onclick = () => free(); await hold(null);
  $('rp-pick').hidden = true; X.heroes(false); G = fresh(who ? 'lion' : 'panda'); X.setHero(G.hero); X.restore({ solved: [], deeds: [], happy: 0, pos: null }); hud(); await prologue(); leave(); toast(`<b>${matchMedia('(pointer: coarse)').matches ? '画面を指でなぞると歩きます' : '矢印キーで歩きます'}</b>近くの人や物の名前が出たら、${matchMedia('(pointer: coarse)').matches ? 'それをタップ' : 'Enter かクリック'}`, 6);
}
async function prologue() {
  setMode('cut'); const e = X.people.get('elder'), P = REGION.prologue; X.show(e, false); X.act.seat('me', -15, .8, Math.PI); X.camera.shot([2, 11, 19], [-1, 0, -2], 3); X.camera.cut(); X.camera.shot([-8, 7, 15], [-7, .4, -2], .35); await say(P.slice(0, 2)); closeTalk(); X.camera.shot([-13.2, 2.1, 1.4], [-15, .9, -4.6], 2); await X.walk('me', -15, -4.9, 2.6); await say(P.slice(2, 4)); closeTalk(); X.glitter(-15, -6.1, 40, .7); play('shou', .35, 6); X.act.scroll(false); X.act.seat('elder', -13.5, -5.3, -1.1); X.show(e, true); X.puff(-13.5, -5.3, 18); X.camera.shot([-13.6, 1.8, .2], [-14.3, .85, -5], 3); await X.wait(.5); X.me.face = 1.4; await say(P.slice(4)); X.act.scroll(false); X.camera.pad(0);
}
function stop() {
  if (mode !== 'pickhero' && G && mode === 'walk') save(); playing = false; stopVoice(); const w = wake; wake = null; X.cancel(); if (w) w.ng(CANCEL); closeTalk(); setMode('off'); ['rp-song', 'rp-end', 'rp-book', 'rp-pick', 'rp-fly', 'rp-act', 'rp-mark', 'rp-help'].forEach(k => { $(k).hidden = true; }); pick = null; $('rp-toast').classList.remove('on'); if (X.people.get('h0')) X.heroes(false); if (wind) wind.gain.value = 0;
  document.body.classList.remove('game-active'); sec.classList.add('hidden'); $('start-section').classList.remove('hidden'); title();
}
function title() { const s = loadSave(), c = $('rp-continue'); c.hidden = !s; if (s) $('rp-record').innerHTML = `前の旅：${s.hero === 'lion' ? 'ライオン' : 'パンダ'}　つないだ歌 <b>${s.solved.length}</b>首`; $('rp-record').hidden = !s; $('rp-new').textContent = s ? 'はじめから' : '旅に出る'; $('rp-new').classList.toggle('second', !!s); }
$('rp-continue').addEventListener('click', () => start(true).catch(trap)); $('rp-new').addEventListener('click', () => { if (loadSave() && !$('rp-new').dataset.sure) { $('rp-new').dataset.sure = 1; $('rp-new').textContent = '前の旅を消して、はじめから'; setTimeout(() => { delete $('rp-new').dataset.sure; if (!playing) title(); }, 5000); return; } delete $('rp-new').dataset.sure; start(false).catch(trap); });
const dbg = () => ({ X, get G() { return G; }, get mode() { return mode; }, get wake() { return !!wake; }, press: () => wake && wake.press && wake.press(), free, talk: id => talk(id).catch(trap), look: id => look(person(id)).catch(trap), help: id => help(REGION.deeds.find(d => d.id === id)).catch(trap), openBook, closeBook, marks, deedAt: id => REGION.deeds.find(d => d.id === id), PEOPLE, SONGS, spots, sheet, load(g) { const w = wake; wake = null; X.cancel(); if (w) w.ng(CANCEL); $('rp-pick').hidden = true; if (X.people.get('h0')) X.heroes(false); closeTalk(); G = Object.assign(fresh(g.hero || 'panda'), g); X.setHero(G.hero); X.restore({ solved: G.solved, deeds: G.deeds, happy: happy() / 100, pos: G.pos }); setMode('walk'); hud(); } });

title();
Promise.all([loadSongs(), document.fonts ? document.fonts.load('40px "Kaisei HarunoUmi"', '宿関征服王').catch(() => {}) : null]).then(() => { $('rp-new').disabled = $('rp-continue').disabled = false; $('rp-load').textContent = ''; }).catch(() => { $('rp-load').textContent = '歌を読み込めませんでした。ページを開き直してください。'; });
