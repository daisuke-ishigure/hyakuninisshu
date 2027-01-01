/* 百人一首 3D RPG「100の歌、世界をつなぐ旅」（karuta-rpg.html）の進行・会話・手帳・保存・音。
   ほかのファイル：物語 js/karuta-rpg-story.js（第1章）・-story2.js〜-story5.js、3D js/karuta-rpg-scene.js（景色は -land1.js〜-land5.js）、登場人物 js/karuta-rpg-figure.js。歌は js/hyakunin.json（原文・歌人名はここからだけ読む）。
   流れ：start（はじめから・続きから）→ 歩く → interact（話す・調べる・手伝う）→ 会話 talk → 札をえらぶ pickCard → 正解なら complete（歌がそろう → 村が変わる）→ 5首で finale → 次の章へ travel（最終章は、物語の結び）。100首すべてがそろうと grand（百首の結び）。
   章：REGION がいまいる章（enter で切りかえ）。タイトルの「章をえらぶ」から、どの章でも始められる（begin）。歌を先に読む画面は reader。人やお手伝いの id は、章がちがっても重ならないようにする。
   記録 G：ch いまいる章、jump えらんで始めた章（前の章が終わっていなくても行ける）、solved そろった歌の人（全部の章）、clues 人ごとに見つけた手がかり、tries 贈れる回数など、deeds 手伝ったこと、rumors お手伝いのお礼にうわさを聞いた人、stats 主人公の力。1つ進むたびに保存する。
   英語版（karuta-rpg_en.html）も、このファイルで動く。物語の文は js/karuta-rpg-en.js の訳に置きかえ（localize）、画面の文は JE(日本語, 英語)。札と歌は日本語のまま、英文をそえる。記録は日本語版と共通。
   ?debug で window.RP（テスト用） */
import { REGION1, STATS, THEME, WORLD, NOTES1 } from './karuta-rpg-story.js?20270101-23';
import { REGION2, NOTES2 } from './karuta-rpg-story2.js?20270101-23';
import { REGION3, NOTES3 } from './karuta-rpg-story3.js?20270101-21';
import { REGION4, NOTES4 } from './karuta-rpg-story4.js?20270101-23';
import { REGION5, NOTES5 } from './karuta-rpg-story5.js?20270101-23';
import { ASKS1, ASKNOTES1 } from './karuta-rpg-asks1.js?20270101-23';
import { ASKS5, ASKNOTES5, GRAND } from './karuta-rpg-asks5.js?20261227-11';
import { ASKS4, ASKNOTES4 } from './karuta-rpg-asks4.js?20270101-23';
import { ASKS3, ASKNOTES3 } from './karuta-rpg-asks3.js?20270101-23';
import { ASKS2, ASKNOTES2 } from './karuta-rpg-asks2.js?20261227-11';
import { createScene, CANCEL, LANDS } from './karuta-rpg-scene.js?20270101-23';
import { wireQuit, closeQuit, quitOpen } from './game-quit-dialog.js?20261226-01';
import { gameViewport } from './game-viewport.js?20261226-03';
import { gameVoice } from './game-voice.js?20261226-01';
import { cloudSave } from './game-cloud-save.js?20270101-19';

const $ = id => document.getElementById(id), el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const DEBUG = new URLSearchParams(location.search).has('debug'), FAST = DEBUG ? Number(new URLSearchParams(location.search).get('fast')) || 1 : 1, REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
/* 英語版：物語の文を、先に英語へ置きかえる。関数（人数などで文が変わるもの）は、返す文を置きかえる。数字は # として引く */
const EN = document.documentElement.lang === 'en', JE = (ja, en) => (EN ? en : ja), T_EN = EN ? await import('./karuta-rpg-en.js?20270101-23') : null, JP = /[ぁ-んァ-ヶ一-龠]/;
function tr(t) { if (!JP.test(t)) return t; const D = T_EN.TEXT; if (t in D) return D[t]; const N = t.match(/\d+/g) || [], e = D[t.replace(/\d+/g, '#')]; if (e) { let i = 0; return e.replace(/#/g, () => N[i++]); } if (DEBUG) console.warn('訳がない：', t); return t; }
function localize(v) { if (typeof v === 'string') return tr(v); if (typeof v === 'function') return (...a) => localize(v(...a)); if (Array.isArray(v)) { v.forEach((q, i) => { v[i] = localize(q); }); return v; } if (v && typeof v === 'object') Object.keys(v).forEach(k => { v[k] = localize(v[k]); }); return v; }
if (EN) localize([REGION1, REGION2, REGION3, REGION4, REGION5, STATS, THEME, WORLD, NOTES1, NOTES2, NOTES3, NOTES4, NOTES5, ASKS1, ASKS2, ASKS3, ASKS4, ASKS5, ASKNOTES1, ASKNOTES2, ASKNOTES3, ASKNOTES4, ASKNOTES5, GRAND]);
const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, hero = h => (h === 'lion' ? JE('ライオン', 'Lion') : JE('パンダ', 'Panda')), named = r => JE(`${r.chapter}　${r.name}`, `${r.chapter}: ${r.name}`), town = r => (r.id === 5 ? JE('都', 'city') : JE('村', 'village')), page1 = n => `${n}${JE('', '_en')}.html`;   // named … 章と村の名前、page1 … 歌の解説のページ
const REGIONS = [REGION1, REGION2, REGION3, REGION4, REGION5], ASKS = { 1: ASKS1, 2: ASKS2, 3: ASKS3, 4: ASKS4, 5: ASKS5 }, SIDE = Object.entries(ASKS).flatMap(([ch, a]) => a.list.map(p => Object.assign(p, { id: `u${p.uta}`, ch: +ch }))), MAIN = REGIONS.flatMap(r => r.people), ALL = [...MAIN, ...SIDE], NOTES = { ...ASKNOTES1, ...ASKNOTES2, ...ASKNOTES3, ...ASKNOTES4, ...ASKNOTES5, ...NOTES1, ...NOTES2, ...NOTES3, ...NOTES4, ...NOTES5 }; let REGION = REGION1, PEOPLE = REGION.people; const enter = ch => { REGION = REGIONS[ch - 1]; PEOPLE = REGION.people; REGION.crowd.forEach((c, i) => { NAME[`c${i}`] = c.name || JE('村の人', 'Villager'); }); };
const person = id => ALL.find(p => p.id === id), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const NAME = { me: '', elder: REGION1.elder.name }; MAIN.forEach(p => { NAME[p.id] = p.name; }); REGIONS.forEach(r => Object.entries(r.extra || {}).forEach(([k, e]) => { NAME[k] = e.name; })); SIDE.forEach(p => { p.name = /^c\d/.test(p.who) ? REGIONS[p.ch - 1].crowd[+p.who.slice(1)].name : NAME[p.who]; }); enter(1);

/* ── 記録（この端末のブラウザ。Google でログインすると、クラウドにも入り、ほかの機器で続けられる：js/game-cloud-save.js） ── */
const KEY = 'karuta-rpg-save', OPT = 'karuta-rpg-opt';
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' ? v : d; } catch (e) { return d; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても遊べる */ } };
const opt = Object.assign({ vol: 'mid' }, read(OPT, {})), VOL = { off: 0, low: .25, mid: .55, high: .95 }; if (!(opt.vol in VOL)) opt.vol = 'mid';
const fresh = hero => ({ v: 1, hero, ch: 1, jump: [], solved: [], hello: [], clues: {}, tries: {}, deeds: [], rumors: [], seen: [], stars: {}, stats: { kind: 0, wise: 0, brave: 0, trust: 0, learn: 0 }, pos: null, ended: false });
let G = null; function loadSave() { const s = read(KEY, null); if (!s || s.v !== 1 || !['panda', 'lion'].includes(s.hero)) return null; const g = Object.assign(fresh(s.hero), s); g.solved = ALL.map(p => p.id).filter(id => g.solved.includes(id)); g.jump = REGIONS.map(r => r.id).filter(n => [].concat(g.jump).includes(n)); g.ch = REGIONS[g.ch - 1] && unlocked(g.ch, g) ? g.ch : 1; g.deeds = REGIONS.flatMap(r => r.deeds).map(d => d.id).filter(id => g.deeds.includes(id)); g.stats = Object.assign(fresh('panda').stats, g.stats); return g; }
const save = () => { if (!G) return; const m = X.me; G.pos = { x: +m.x.toFixed(2), z: +m.z.toFixed(2), ry: +m.face.toFixed(2) }; write(KEY, G); cloud.touch(); };
const level = id => G.stats[id], rank = id => STATS.find(s => s.id === id).tiers.filter(t => level(id) >= t[0]).length, perk = id => rank(id) > 0;
const done = (r, g = G) => r.people.every(p => g.solved.includes(p.id)), unlocked = (ch, g = G) => ch === 1 || g.jump.includes(ch) || (done(REGIONS[ch - 2], g) && unlocked(ch - 1, g));   // 前の章の5首がそろうと、次の章へ行ける。タイトルでえらんで始めた章にも行ける
const whole = () => REGIONS.slice(0, REGION.id).every(r => done(r)), begun = (ch, g = G) => g.seen.includes(`p${ch}`) || [...REGIONS[ch - 1].people, ...sides(REGIONS[ch - 1])].some(p => g.solved.includes(p.id) || g.hello.includes(p.id)) || REGIONS[ch - 1].deeds.some(d => g.deeds.includes(d.id));   // whole … ここまでの章が全部終わっている、begun … その章を始めている
const got = () => PEOPLE.filter(p => solved(p.id)).length, helped = () => REGION.deeds.filter(d => G.deeds.includes(d.id)).length, gate = () => (REGION.exit && done(REGION) ? REGION.exit : null);
const solved = id => G.solved.includes(id), open = p => !p.need || solved(p.need), target = () => PEOPLE.find(p => !solved(p.id)), heard = id => G.clues[id] || (G.clues[id] = []);
// 百首の旅（本編の5首がそろった村での、短い相談）。sides … この村の分、asks … 今、相談がある人（3人まで）
const sides = (r = REGION) => SIDE.filter(p => p.ch === r.id), sideLeft = (r = REGION) => sides(r).filter(p => !solved(p.id)).length, asks = () => (done(REGION) ? sides().filter(p => !solved(p.id)).slice(0, 3) : []), askBy = id => asks().find(p => p.who === id), who = p => p.who || p.id, clues = p => (p.who ? 3 : 5);
const all100 = (g = G) => g.solved.length === ALL.length, sage = () => (REGION.id === 5 ? 'oldking' : 'elder');   // all100 … 100首すべてそろった。sage … 歌の木を案内する老人
const kings = () => ['tiger', 'elephant', 'peacock'].filter(solved), KING = { 征服王: 'tiger', 富の王: 'elephant', 虚栄の王: 'peacock', 'Conqueror King': 'tiger', 'King of Riches': 'elephant', 'King of Vanity': 'peacock' };   // 心を改めた王
const songList = () => G.solved.filter(id => sides().some(p => p.id === id)).map(id => strip(SONGS[person(id).uta].up.split(/<br\s*\/?>/)[0])), state = pos => ({ solved: here(), deeds: G.deeds, happy: happy() / 100, pos, songs: songList(), kings: kings(), gift: carrying() });
const carrying = () => PEOPLE.some(p => p.gift && solved(p.need) && !solved(p.id) && !G.hello.includes(p.id));   // 物をあずかって、とどけるまで
const DEEDS = 3, DEED = 30 / DEEDS;   // お手伝い1つで上がる幸福度
const happy = () => Math.min(100, got() * 14 + helped() * DEED);
const tri = id => G.tries[id] || (G.tries[id] = { left: 2 + rank('kind'), miss: 0, narrow: 0, letters: 0, set: null });

/* ── 歌 ── */
/* 歌の意味のうち、このゲームだけ言い方を変えるもの（js/hyakunin.json はほかのゲームと共通なので変えない） */
const MODERN = {
  25: '逢坂山の「さねかずら」。その名前どおりであるならば、さねかずらのつるにあなたを絡ませて手繰り寄せ、人に知られずに会えたらいいのにと思う。',
  65: 'うらむ元気もなくなり、涙でかわくひまもない袖がいたむのさえ惜しい。まして、この恋のうわさで私の評判まで落ちてしまうのは、とてもくやしいことです。',
  86: '嘆けと言って月が私に物思いをさせるのだろうか。そうではない。月のせいだという顔をして、こぼれ落ちる私の涙だよ。',
};
let SONGS = null; const strip = h => String(h || '').replace(/<rt>.*?<\/rt>/g, '').replace(/<[^>]+>/g, '').trim(), kana = h => String(h || '').replace(/<ruby>[^<]*(?:<rb>.*?<\/rb>)?<rt>(.*?)<\/rt><\/ruby>/g, '$1').replace(/<[^>]+>/g, '').trim(), hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96)).replace(/[\s　]/g, ''), fold = s => (EN ? hira(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f’']/g, '') : hira(s));   // fold … さがす言葉をそろえる（英語は、大文字・長音の印を見ない）
async function loadSongs() {
  const r = await fetch('js/hyakunin.json?20261212-01'); if (!r.ok) throw new Error(r.status); const d = await r.json(); SONGS = [null];
  for (let n = 1; n <= 100; n++) { const s = d[String(n)], ls = s.yomihuda.split(/<br\s*\/?>/).map(strip), e = EN ? T_EN.LOW[n] : null; SONGS.push({ n, roma: e && e[0], gist: e && e[1], nameJ: s.name, up: s.first, low: s.second, name: EN ? s.name_en : strip(s.name), nameR: EN ? s.name_en : s.name, fuda: s.torihuda, modern: EN ? T_EN.MODERN[n] || s.modern_en : MODERN[n] || s.modern, theme: s.theme, kami: EN ? s.yomi.split('　')[0].split(' ') : ls.slice(0, 3), key: fold([...(EN ? [s.name_en, s.modern_en, ...e, e[0].replace(/ō/gi, 'ou').replace(/ū/gi, 'uu')] : []), strip(s.second), kana(s.second), ls.slice(3).join(''), String(s.yomi || '').split('　')[1] || '', strip(s.name), kana(s.name)].join('|')) }); }
}
/* 英語版：上の句の仮名の下に、読み方を出す（1音ずつ） */
const ROMA = { あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o', か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko', さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so', た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to', な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no', は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho', ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo', や: 'ya', ゆ: 'yu', よ: 'yo', ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro', わ: 'wa', を: 'o', ん: 'n', が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go', ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo', だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do', ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo', ちょ: 'cho', じょ: 'jo', きょ: 'kyo', しょ: 'sho' };
const WA = { 35: '0-2', 41: '1-3', 49: '2-2', 63: '0-2', 86: '1-3' };   // 句の終わりのほかに、助詞の「は」（wa と読む）がある歌：何句目-何音目（0から）
const moras = (n, l, j) => { const m = l.match(/.[ゃゅょ]?/g); return m.map((c, i) => [c, c === 'は' && (i === m.length - 1 || WA[n] === `${j}-${i}`) ? 'wa' : ROMA[c] || c]); };
const face = n => window.FudaFace.html(SONGS[n].fuda, { vcenter: true, big: true });

/* ── 音 ── */
let ac = null, master = null, noiseB = null, files = {}, wind = null, bird = 6, drum = 0;
const FILES = ['strong-wind', 'uguisu', 'mejiro', 'shou', 'kozutsumi', 'hyoushigi', 'applause', 'wadaiko', 'tap', 'koorogi', 'low-bell', 'niwatori.m4a', 'hototogisu.m4a', 'rain', 'hanabi', 'hanabi_renzoku', 'treasure'];
function audio() {
  if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); master = ac.createGain(); const l = ac.createDynamicsCompressor(); l.threshold.value = -12; l.ratio.value = 6; master.connect(l); l.connect(ac.destination); noiseB = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    FILES.forEach(f => fetch(`sound/${f.includes('.') ? f : `${f}.mp3`}?20261224-01`).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => ac.decodeAudioData(b)).then(b => { files[f] = b; if (f === 'strong-wind') { const s = ac.createBufferSource(); wind = ac.createGain(); wind.gain.value = 0; s.buffer = b; s.loop = true; s.connect(wind); wind.connect(master); s.start(); } }).catch(() => {})); }
  if (ac.state === 'suspended') ac.resume(); master.gain.value = VOL[opt.vol];
}
const sounding = () => ac && opt.vol !== 'off' && !document.hidden;
function play(f, v = .6, cut = 0) { if (!sounding() || !files[f]) return; const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime; s.buffer = files[f]; g.gain.value = v; if (cut) { g.gain.setValueAtTime(v, t + cut * .7); g.gain.linearRampToValueAtTime(0, t + cut); } s.connect(g); g.connect(master); s.start(t); if (cut) s.stop(t + cut); }
function rustle(v, f, len) { if (!sounding()) return; const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = noiseB; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = .7; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0004, t + len); s.connect(b); b.connect(g); g.connect(master); s.start(t, Math.random() * .7); s.stop(t + len); }
const voice = gameVoice({ ctx: () => ac, out: () => master, on: sounding, gain: 1.5 }); let full = null;
async function readWhole(n, end = null) { stopVoice(); if (!sounding()) { if (end) end(); return; } const my = { end }; full = my; const b = await voice.load(n); if (full !== my) return; if (!b || !sounding()) { stopVoice(); return; } const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = 1.5; s.connect(g); g.connect(master); s.start(); my.s = s; my.g = g; s.onended = () => { if (full === my) { full = null; if (end) end(); } }; }
function stopVoice() { voice.stop(); const v = full; full = null; if (v && v.end) v.end(); if (v && v.s) { v.g.gain.setTargetAtTime(0, ac.currentTime, .08); v.s.stop(ac.currentTime + .4); } }
function ambient(dt) { if (!ac) return; const h = X.env.happy, on = playing && sounding(); if (wind) wind.gain.setTargetAtTime(on ? (.02 + .17 * (1 - h)) * (full ? .4 : 1) : 0, ac.currentTime, .6); if (!on) return; bird -= dt; if (bird < 0) { bird = 9 + Math.random() * 14; if (REGION.id === 2) { if (h < .95 && !X.env.snow) play('koorogi', .1 + X.env.night * .12, 5); } else if (h > .25 && X.env.night < .3) play(h > .5 && Math.random() < .5 ? 'uguisu' : 'mejiro', .22 + h * .12, 5); } if (X.env.fest && playing) { drum -= dt; if (drum < 0) { drum = 5.5 + Math.random() * 5; play('wadaiko', .16, 2.5); } } }
document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) { ac.suspend(); if (playing) save(); } else if (opt.vol !== 'off') ac.resume(); });

/* ── 画面 ── */
let playing = false, mode = 'off', X = null, last = 0, near = null, stick = null, tapGo = null, ending = false;   // mode … walk・talk・book・song・cut・pick
const keys = new Set(), sec = $('game-section'), gv = gameViewport({ relayout: () => layout(), bg: '#2f2a35', canvas: '#rp-canvas', panels: { '#rp-talk': '#fffaf0' }, fills: ['#rp-book', '#rp-song', '#rp-end'], tint: { '#rp-talk': '#fffaf0' } });
function layout() { if (!X || !playing) return; const w = sec.clientWidth, h = sec.clientHeight + gv.ext(); if (w && h) X.resize(w, h); sec.style.setProperty('--ph', `${$('rp-talk').offsetHeight + parseFloat(getComputedStyle($('rp-talk')).bottom || 0)}px`); if (!$('rp-talk').classList.contains('away')) X.camera.pad($('rp-talk').offsetHeight * .92 + gv.ext()); }
addEventListener('resize', () => { if (playing) { gv.sync(); layout(); } });
const setMode = m => { mode = m; sec.dataset.mode = m; if (m !== 'walk') { keys.clear(); dropStick(); near = null; $('rp-act').hidden = true; } };
let tToast = 0; function toast(html, sec2 = 2.6) { const t = $('rp-toast'); t.innerHTML = html; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); clearTimeout(tToast); tToast = setTimeout(() => t.classList.remove('on'), sec2 * 1000); }
function hud() {
  const v = happy(), t = target(); $('rp-happy-v').textContent = v; $('rp-happy-bar').style.width = `${v}%`; $('rp-happy').querySelectorAll('path').forEach((e, i) => e.classList.toggle('on', v >= i * 20 + 10)); X.setHappy(v / 100); X.setQuick(1 + rank('brave') * .2);
  $('rp-goal').innerHTML = `<small>${JE('つぎにすること', 'What to do next')}</small>${t ? t.goal : gate() && !done(REGIONS[gate().to - 1]) ? gate().goal : asks().length ? JE(`百首の旅：相談を聞く（あと${sideLeft()}首）`, `Hear someone’s poem (${sideLeft()} left)`) : helped() < DEEDS ? JE(`${town(REGION)}のお手伝いをする（あと${DEEDS - helped()}こ）`, `Help out in the ${town(REGION)} (${DEEDS - helped()} left)`) : JE(`${all100() ? '百首、達成　' : ''}${town(REGION)}の人たちと話す`, `${all100() ? 'All 100 poems found. ' : ''}Talk with the people of the ${town(REGION)}`)}`; $('rp-songs').textContent = `${G.solved.length}`;
}
function gain(id, n = 1) { const s = STATS.find(q => q.id === id), a = rank(id); G.stats[id] += n; const b = rank(id); if (b > a) { if (id === 'kind') ALL.forEach(p => { if (G.tries[p.id] && !solved(p.id)) G.tries[p.id].left += b - a; }); return `<b>${s.name}${JE('＋', ' +')}${n}</b><span class="perk">${JE('できることが増えた：', 'New ability: ')}${s.tiers[b - 1][1]}</span>`; } return `<b>${s.name}${JE('＋', ' +')}${n}</b>`; }

/* ── 会話 ── */
let wake = null;   // 送る・選ぶを待っているとき { ok, ng, press }
const hold = press => new Promise((ok, ng) => { wake = { ok, ng, press }; });
const free = v => { const w = wake; wake = null; if (w) w.ok(v); };
const talkBox = $('rp-talk'), openTalk = () => { talkBox.classList.remove('away'); layout(); }, hush = () => { $('rp-say').hidden = true; talkBox.classList.add('away'); }, closeTalk = () => { talkBox.classList.add('away'); X.camera.pad(0); X.speak(null); };
function moods(who, mood, talking) { X.people.forEach((p, id) => { p.talking = talking && id === who; if (id === who) { if (mood === 'talk') p.mood = p.mood === 'sad' ? '' : p.mood; else if (mood) { if (p.mood !== mood) p.since = 0; p.mood = mood; } if (talking && !['cheer', 'give', 'look'].includes(p.act)) p.act = mood === 'oops' || mood === 'angry' ? 'idle' : 'talk'; } else if (p.act === 'talk') p.act = 'idle'; }); }
// 途中の章から始めて、前の章の歌がそろっていないときは、歌の数を言わない
const COUNT = EN ? [['Twenty poems are whole', 'The poems of the valley are whole'], ['your twenty poems', 'your poems'], ['twenty-five poems', 'a great many poems'], ['to twenty-five people', 'to everyone']] : [['二十の歌を、', '歌を、'], ['二十の歌が', '谷の歌が'], ['二十五の歌を', 'たくさんの歌を'], ['二十五人の', 'みんなの']], uncount = s => (whole() ? s : COUNT.reduce((v, [a, b]) => v.replace(a, b), s));
async function say(lines) {
  openTalk(); $('rp-menu').hidden = true; $('rp-say').hidden = false;
  for (const [who, text, mood] of lines) {
    const who2 = who === 'me' ? hero(G.hero) : NAME[who] || ''; $('rp-name').textContent = who2; $('rp-name').hidden = !who2; $('rp-name').className = who === 'me' ? 'me' : ''; const box = $('rp-text'); box.innerHTML = ''; box.className = who ? '' : 'narr';
    const letter = (c, to) => { const s = el('span'); s.textContent = c; to.append(s); return s; }, spans = EN ? uncount(text).split(/(\s+)/).flatMap(w => { if (/^\s*$/.test(w)) { box.append(w); return []; } const b = el('span', 'w'); box.append(b); return [...w].map(c => letter(c, b)); }) : [...uncount(text)].map(c => letter(c, box));   // 英語は、単語の途中で行がかわらないように包む
    moods(who, mood, !!who); $('rp-next').hidden = true; let done = false, i = 0; layout(); if (who) X.speak(who);
    const end = () => { if (done) return; done = true; clearInterval(tm); spans.forEach(s => s.classList.add('on')); moods(who, mood, false); $('rp-next').hidden = false; };
    const tm = setInterval(() => { if (quitOpen()) return; if (i >= spans.length) { end(); return; } spans[i++].classList.add('on'); if (i % 3 === 0) rustle(.035, ['bear', 'boar', 'c3', 'tiger', 'elephant'].includes(who) ? 700 : ['owl', 'elder', 'oldking', 'turtle', 'tanuki'].includes(who) ? 1000 : 1900, .05); }, JE(32, 19) / FAST);
    try { await hold(() => { if (!done) end(); else free(); }); } finally { clearInterval(tm); } play('tap', .12);
  }
  moods(null, '', false); X.people.forEach(p => { if (p.act === 'talk') p.act = 'idle'; });
}
function choose(items, head = '') {   // items … { t 文, sub, cls, off }
  openTalk(); $('rp-say').hidden = true; const m = $('rp-menu'); m.hidden = false; m.innerHTML = head; const list = el('div', 'rp-list'); items.forEach((q, i) => { const b = el('button', `rp-opt ${q.cls || ''}`, `<span>${q.t}</span>${q.sub ? `<small>${q.sub}</small>` : ''}`); b.type = 'button'; b.disabled = !!q.off; b.addEventListener('click', () => { play('tap', .2); free(i); }); list.append(b); }); m.append(list); layout(); m.scrollTop = 0; return hold(null);
}
// 心の中の上の句：まだわからない字は ○
function hidden(p) { const k = tri(p.id).letters; let i = 0; if (EN) return `<div class="rp-hidden" lang="ja" aria-label="The upper verse in their heart">${SONGS[p.uta].kami.map((l, j) => `<span>${moras(p.uta, l, j).map(([c, r]) => { const on = i < k; i += c.length; return on ? `<b>${c}<small lang="en">${r}</small></b>` : '<i>○</i>'.repeat(c.length); }).join('')}</span>`).join('')}</div>`; return `<div class="rp-hidden" lang="ja" aria-label="心の中の上の句">${SONGS[p.uta].kami.map(l => `<span>${[...l].map(c => (i++ < k ? `<b>${c}</b>` : '<i>○</i>')).join('')}</span>`).join('')}</div>`; }
function addClue(p, i) {
  const h = heard(p.id); if (h.includes(i)) return; h.push(i); const t = tri(p.id); if (t.left < 1) t.left = 1; if (h.length === clues(p)) t.letters = Math.max(t.letters, 2);
  const c = clue(p, i); play('kozutsumi', .3, 1.2); toast(`<b>${JE('手がかり', 'Clue')}</b>${c[1]}${h.length === clues(p) ? `<span class="perk">${JE('手がかりが全部そろい、上の句の始まりが見えてきた', 'You have every clue. The start of the upper verse comes into view.')}</span>` : ''}`, 3); save();
}
const clue = (p, i) => (p.who ? (i ? p.topics[i - 1].clue : p.clue) : i < 3 ? p.topics[i].clue : i === 3 ? p.look.clue : p.friend.clue);

const byTree = a => !!X.songs && done(REGION) && Math.hypot(a.x - X.songs.x, a.z + 4.5 - X.songs.z) < 3;   // 会話のカメラが「歌の木」を通りぬける所（その場面へ、すぐ切りかえる）
async function talk(id) { $('rp-toast').classList.remove('on');
  setMode('talk'); const a = X.people.get(id), p = person(id); if (byTree(a)) { X.camera.talk(id); X.camera.cut(); } a.keep = a.rest === 'weave' && !!p && !open(p); await X.meet(id); if (a.keep) a.face = a.ry;   // keep … はたを織る手を止めない
  const ask = askBy(id); if (ask) { if (await askTalk(ask)) return; a.mood = 'happy'; }
  else if (id === 'elder') {
    const t = target(), q = PEOPLE.find(z => z.friend.from === 'elder' && !solved(z.id)); if (q && heard(q.id).length && !heard(q.id).includes(4)) { await say(q.friend.lines); addClue(q, 4); } else await say([['elder', REGION.elder.tips[t ? PEOPLE.indexOf(t) : 5], 'talk']]);
  } else if (REGION.extra && REGION.extra[id]) await say([[id, REGION.extra[id].say(got()), 'happy']]);
  else if (!p) { const c = REGION.crowd[+id.slice(1)], n = got(); await say([[id, c.lines[n], n ? 'happy' : 'sad']]); }
  else if (solved(id)) {
    const q = PEOPLE.find(z => z.friend.from === id && open(z) && !solved(z.id));
    if (q && !heard(q.id).includes(4)) { await say(q.friend.lines); addClue(q, 4); } else { const I = typeof p.idle === 'function' ? p.idle(ALL.length - G.solved.length) : p.idle; await say([[id, I[(a.n = (a.n ?? -1) + 1) % I.length], 'happy']]); }
  } else if (!open(p)) await say(p.lock);
  else { if (!G.hello.includes(id)) { await (p.gift ? deliver(p) : say(p.hello)); G.hello.push(id); save(); } if (await hub(p)) return; }
  leave();
}
// 物をとどける：さし出す → 手わたす →（若菜汁は、飲んで、からのお椀を手に持ったまま話す。おにぎりも、食べて、竹の皮のつつみを手に持ったまま話す。ふきんも、持ったまま話す）
async function deliver(p) {
  const a = X.people.get(p.id), H = p.hello, eat = async () => { hush(); a.mood = 'happy'; await X.gift.sip(p.id); };
  if (X.gift.who !== 'me') X.gift.hold('me'); await say(H.slice(0, 1)); hush(); await X.gift.pass('me', p.id); play('kozutsumi', .25, 1);
  if (p.gift === 'soup') { await eat(); await say(H.slice(1, 2)); } else { await say(H.slice(1, 2)); if (p.gift === 'onigiri') await eat(); }
  await say(H.slice(2));
}
// 物をあずかる：n 番目のせりふから手に持って話し、最後に手わたす
async function entrust(p, a, n) { await say(p.after.slice(0, n)); hush(); X.gift.full(true); X.gift.hold(p.id); X.glitter(a.x, a.z + .3, 14, .5); play('kozutsumi', .25, 1); await X.wait(.5 / FAST); await say(p.after.slice(n)); hush(); await X.gift.pass(p.id, 'me'); }
function leave() { closeTalk(); X.speak(null); X.people.forEach(p => { p.act = 'idle'; p.talking = p.keep = false; if (p.id === 'me') p.mood = ''; }); X.part(); X.crowd(got()); setMode('walk'); hud(); save(); }

/* 話題をえらぶ・歌を贈る。歌がそろったら true */
async function hub(p) {
  for (;;) {
    const h = heard(p.id), t = tri(p.id), o = p.who ? 1 : 0, T = p.topics.length, items = p.topics.map((q, i) => ({ t: q.q, cls: h.includes(i + o) ? 'done' : '', sub: h.includes(i + o) ? JE('もう一度聞く', 'Hear it again') : '' })), can = h.length > 0 && t.left > 0;
    items.push({ t: JE('歌を<ruby>贈<rt>おく</rt></ruby>る', 'Offer a poem'), cls: 'main', sub: !h.length ? JE('先に、話を聞こう', 'Hear what they have to say first') : t.left > 0 ? JE(`下の句の札をえらぶ（あと${t.left}回）`, `Choose a lower-verse card (${count(t.left, 'try').replace('trys', 'tries')} left)`) : JE('新しい手がかりを見つけると、また<ruby>贈<rt>おく</rt></ruby>れる', 'Find a new clue to try again'), off: !can }, { t: JE('またあとで', 'Maybe later'), cls: 'sub' });
    const more = []; if (!o && !h.includes(3)) more.push(JE(`近くの「${p.look.name}」を調べる`, `look at: ${p.look.name}`)); if (!o && !h.includes(4)) more.push(JE(`${NAME[p.friend.from]}に聞く`, `ask ${NAME[p.friend.from]}`));
    if (todo().length && p === gossip()) more.push(JE('村のお手伝いをして、うわさを聞く', 'help out in the village and hear some gossip')); const k = await choose(items, `<div class="rp-hub"><p>${JE(`${p.name}の、心の中の上の句`, `The upper verse in the heart of ${p.name}`)}</p>${hidden(p)}<p class="cl">${JE('手がかり', 'Clues')} <b>${h.length}</b>${JE('／', ' / ')}${clues(p)}${more.length ? `<small>${JE('ほかにも：', 'You could also ')}${more.join(JE('・', ', or '))}</small>` : ''}</p></div>`);
    if (k < T) { await say(p.topics[k].lines); addClue(p, k + o); continue; }
    if (k > T) return false;
    const n = await pickCard(p); if (!n) continue;
    if (await offer(p, n)) return true;
  }
}
async function offer(p, n) {
  const a = X.people.get(who(p)), t = tri(p.id); $('rp-say').hidden = true; $('rp-menu').hidden = true; closeTalk(); X.me.act = 'give'; play('kozutsumi', .3, 1); const card = $('rp-fly'); card.innerHTML = face(n); card.hidden = false; card.className = 'karuta_card ff-card'; window.FudaFace.fit(card); void card.offsetWidth; card.classList.add('go'); await X.wait(1.25 / FAST); card.hidden = true;
  if (n === p.uta) { await complete(p); return true; }
  X.me.act = 'idle'; t.miss++; t.left--; a.act = 'idle'; const near2 = p.near[n]; await say([[who(p), near2 || p.wrong[(t.miss - 1) % p.wrong.length], near2 ? 'oops' : 'sad']]);
  if (near2) toast(JE('<b>近い歌</b>似ているけれど、この人の歌ではない', '<b>Close</b>A similar poem, but not this one'), 2.4);
  if (t.left < 1) {
    if (heard(p.id).length < clues(p)) await say([['me', JE('もう少し、手がかりをさがしてみよう。', 'I should look for a few more clues.') + (p.who || heard(p.id).filter(i => i < 3).length < 3 ? '' : JE('近くの物や、仲間に聞くのもよさそうだ。', ' I could look at things nearby, or ask a friend.')), 'talk']]);
    else { t.letters = Math.min(17, t.letters + 3); t.left = 1; await say([[who(p), JE('待って……。あなたと話していたら、歌の始まりが、少しうかんできた。', 'Wait... As we talked, a little of how the poem begins came back to me.'), 'happy']]); toast(JE('<b>上の句の文字が見えてきた</b>', '<b>More of the upper verse has come into view</b>'), 2.4); }
  }
  a.mood = a.mood === 'oops' ? 'sad' : a.mood; save(); return false;
}

/* ── 歌がそろう ── */
// 解説の前に、歌と景色だけを見せる。読み上げが終わるか、画面をさわるか、ボタンを押すと、解説へ
async function hear(p, a, o) {
  const b = $('rp-song-next'), x = (a.x + X.me.x) / 2, z = (a.z + X.me.z) / 2, y = X.yaw, t0 = performance.now(); let over = false, w = null;
  X.me.act = a.act = 'idle'; X.camera.shot([x + Math.sin(y) * 5.6, 2.5, z + Math.cos(y) * 5.6], [x, tallView() ? 2 : 1.5, z], .3); const end = () => { over = true; if (w) setTimeout(() => { if (wake === w) free(); }, Math.max(700, 6500 / FAST - (performance.now() - t0))); };
  readWhole(p.uta, end); await X.wait(.9 / FAST); o.classList.add('hear'); await X.wait(1.2 / FAST); b.textContent = JE('歌の意味を読む', 'Read about the poem'); b.hidden = false; b.focus({ preventScroll: true });
  const h = hold(null); w = wake; if (over) end(); await h; b.hidden = true; o.classList.remove('hear'); await X.wait(.5 / FAST);
}
async function complete(p) {
  const s = SONGS[p.uta], t = tri(p.id), star = t.miss + t.narrow === 0 ? 3 : t.miss + t.narrow < 3 ? 2 : 1, a = X.people.get(who(p)); setMode('song'); X.me.mood = a.mood = 'happy'; X.glitter(a.x, a.z, 30, .8); X.glitter(X.me.x, X.me.z, 24, .8); play('treasure', .95);
  const o = $('rp-song'); o.className = ''; o.hidden = false; $('rp-half-u').innerHTML = `<p lang="ja">${s.up}</p>`; $('rp-half-l').innerHTML = `<p lang="ja">${s.low}</p>`; $('rp-verse').innerHTML = `${s.up}<br>${s.low}`.split(/<br\s*\/?>/).map((v, i) => `<p lang="ja" style="--d:${[0, .7, 1.4, 2.8, 3.5][i] ?? 4}s">${v}</p>`).join(''); $('rp-poem').innerHTML = `<p lang="ja">${s.up}<br>${s.low}</p><cite${JE('', ' lang="ja"')}>${s.nameJ}</cite>`; if (EN) $('rp-verse').append(el('small', 'en', s.modern));
  $('rp-song-info').innerHTML = `<p class="st" aria-label="${JE('評価', 'Stars:')} ${star}">${'★'.repeat(star)}<i>${'★'.repeat(3 - star)}</i>${star === 3 ? `<small>${JE('一度で、心に届いた', 'It reached the heart the first time')}</small>` : ''}</p>${EN ? `<p class="by">No. ${s.n}, ${s.name}</p>` : ''}<h3>${JE('歌の意味', 'In English')}</h3><p>${s.modern}</p>${EN ? `<h3>Lower verse</h3><p><em>${s.roma}</em></p>` : ''}<h3>${JE('本当のお話', 'The true story')}</h3><p>${NOTES[p.uta]}</p><h3 class="tale">${JE('この物語で起きたこと', 'What happened in this tale')}</h3><p>${p.happened}<small>${JE('（ゲームの中のお話です）', ' (This part is fiction.)')}</small></p>`;
  $('rp-song-next').hidden = true; void o.offsetWidth; o.classList.add('fly'); await X.wait(1.5 / FAST); o.classList.add('join'); rustle(.2, 3200, .9); await hear(p, a, o); o.classList.add('show'); $('rp-song-info').scrollTop = 0; await X.wait(.7 / FAST); $('rp-song-next').textContent = JE('つぎへ', 'Next'); $('rp-song-next').hidden = false; $('rp-song-next').focus({ preventScroll: true }); await hold(null);
  o.classList.add('out'); await X.wait(.35); o.hidden = true; X.me.act = 'idle'; setMode('cut');
  G.solved.push(p.id); G.stars[p.id] = Math.max(G.stars[p.id] || 0, star); const g = gain('trust'); save(); hud(); if (p.who) { await askDone(p, a); return; } const end = done(REGION), king = kings().includes(p.id); if (king) X.decrees(kings()); await SCENES[p.id](p, a); if (!end) toast(`${g}<span class="perk">${p.gain}${king ? `<br>${JE('広場の立て札が、新しい文に変わった', 'The notice board in the square has new words')}` : ''}</span>`, king ? 4.6 : 3.6); save();
  if (end) await finale(); else { leave(); const t2 = target(); if (t2) X.guide(p.id, t2.id).catch(trap); }
}
/* 百首の旅：相談を聞く → 歌を贈る → 歌の木に花がさく */
async function askTalk(p) { if (!G.hello.includes(p.id)) { if (p.see) { const [n, wide, tall] = p.see; await say(p.hello.slice(0, n)); hush(); X.camera.shot(...(tallView() ? tall : wide), 1.6); await X.wait(3 / FAST); X.camera.talk(who(p)); await say(p.hello.slice(n)); } else await say(p.hello); G.hello.push(p.id); addClue(p, 0); } return hub(p); }
async function askDone(p, a) {
  const L = typeof p.after === 'function' ? p.after(done(REGIONS[REGIONS.length - 1])) : p.after, id = who(p), T = tallView(), n = sides().length - sideLeft(), at = [a.x, a.z, a.ry], up = p.moon, off = up ? REGION.crowd.map((c, i) => X.people.get(`c${i}`)).filter(q => q !== a && q.vis && Math.hypot(q.x, q.z - 4.4) < 5) : [];
  if (up) {   // 広場で、二人で月を見上げる
    closeTalk(); off.forEach(q => X.show(q, false)); if (REGION.id === 5) X.env.moonY = 34; X.act.night(1); X.act.seat(id, .75, 4.4, Math.PI * .97); X.act.seat('me', -.55, 4.5, Math.PI * .97); const u = REGION.id === 2 ? .7 : 0; X.camera.shot(...(T ? [[-.1, 1.2, 8.6], [.4, 2.3 + u, 0]] : [[.2 - u * .5, 1.2, 8.2], [.9 - u * .4, 2.2 + u, 0]]), 1.8); X.camera.cut(); a.act = X.me.act = 'look'; play('koorogi', .3, 5); await X.wait(3 / FAST); a.act = X.me.act = 'idle'; a.face = -.6; X.me.face = .6; X.camera.shot(...(T ? [[.1, 1.7, 9.6], [.1, .95, 4.4]] : [[.1, 1.6, 8.6], [.1, 1.0, 4.4]]), 2.2);
  } else { X.camera.talk(id); X.glitter(a.x, a.z, 34, .9, p.c); cheer(id); play('applause', .1, 2.5); await X.wait(.9 / FAST); a.act = 'idle'; }
  await say(L); closeTalk(); setMode('cut'); if (up) { off.forEach(q => X.show(q, true)); X.act.night(0); X.env.moonY = 0; X.act.seat(id, ...at); a.rest = null; X.me.rest = null; }
  X.camera.shot(...treeShot()); if (up || byTree(a) || Math.hypot(a.x - X.songs.x, a.z - X.songs.z) > 6) X.camera.cut(); await X.wait(.9 / FAST); play('kozutsumi', .3, 1.2); await X.songs.set(true, songList(), true); await X.wait(.7 / FAST);
  if (sideLeft()) { if (up) { X.act.seat('me', X.songs.x + .9, X.songs.z + 1.7, Math.PI); X.me.rest = null; } leave(); toast(JE(`<b>歌の木に、花がさいた</b>${n}／${sides().length}首`, `<b>A blossom opened on the Poem Tree</b>${n} of ${sides().length} poems`), 3); return; }
  const near = ASKS[REGION.id].row.filter(([k]) => X.people.get(k)), K = near.map(([k]) => { const q = X.people.get(k); return [k, q.x, q.z, q.ry]; }), S = sage(), e = X.people.get(S); K.push([S, e.x, e.z, e.ry]);   // この村の全部の歌がそろった：何人かが、歩いて見に来る
  gather(near.map(([k, x, z, from], i) => [.2 + i * .8, from || [x < 0 ? -3 : 3, .9], [k, x, z]]), [X.songs.x, X.songs.z]); X.act.seat(S, X.songs.x + .7, X.songs.z + 1.5, -.1); X.act.seat('me', X.songs.x - .3, X.songs.z + 2.4, 0, 'party'); X.me.mood = 'happy'; X.camera.shot([X.songs.x, 3.1, X.songs.z + (T ? 11.5 : 8.6)], [X.songs.x, 1.5, X.songs.z], 2); play('wadaiko', .4, 4); play('applause', .3, 6); for (let i = 0; i < 4; i++) { X.glitter(X.songs.x, X.songs.z + .6, 30, 2.4, ['#ffb3c8', '#ffe27a', '#ffffff']); await X.wait(.6 / FAST); }
  await say(ASKS[REGION.id].end); closeTalk(); X.me.rest = null; K.forEach(([k, x, z, r]) => { X.act.seat(k, x, z, r); X.people.get(k).rest = null; }); X.act.seat('me', X.songs.x + .9, X.songs.z + 2.2, 0); X.me.rest = null; leave(); toast(JE(`<b>${REGION.name}の${5 + n}首が、全部つながった</b>`, `<b>All ${5 + n} poems of ${REGION.name.replace(/^The /, "the ")} are whole</b>`), 4); if (all100()) { setMode('cut'); await X.wait(2.4 / FAST); await grand(); }
}
const treeShot = () => { const { x, z } = X.songs; return tallView() ? [[x + .2, 2.9, z + 5.4], [x, 1.8, z], 3] : [[x + .3, 2.6, z + 5.2], [x, 1.75, z], 3]; };
// はじめて「歌の木」を見せる。本編の5首がそろった村で、1回だけ
async function openAsks() {
  if (all100() && !G.seen.includes('e100')) { await grand(); return; }
  if (!ASKS[REGION.id] || !done(REGION) || G.seen.includes(`a${REGION.id}`)) return; setMode('cut'); const S = sage(), e = X.people.get(S), at = [e.x, e.z, e.ry], { x, z } = X.songs, L = ASKS[REGION.id].open, T = tallView(); X.camera.shot(...treeShot()); X.camera.cut(); await say(L.slice(0, 1)); X.act.seat('me', x - .55, z + 1.9, .3); X.act.seat(S, x + .75, z + 1.7, -.5); X.camera.shot(...(T ? [[x + .1, 1.9, z + 7.4], [x + .1, 1.1, z + 1]] : [[x + .1, 1.7, z + 6.4], [x + .1, 1.15, z + 1]]), 2.4); await say(L.slice(1)); closeTalk(); X.act.seat(S, ...at); e.rest = null; X.me.rest = null; G.seen.push(`a${REGION.id}`); leave();
}
async function tree() { setMode('talk'); X.turn(X.me, X.songs.x, X.songs.z); const n = sides().length, k = n - sideLeft(); X.camera.shot(...treeShot()); await say([['', k ? JE(`歌の木に、短ざくが${k}枚下がっている。${k < n ? `あと${n - k}枚だ。` : 'この${town(REGION)}の歌が、全部そろっている。'}`, `${count(k, 'paper strip')} ${k === 1 ? 'hangs' : 'hang'} on the Poem Tree. ${k < n ? `${n - k} to go.` : 'Every poem here is whole.'}`) : JE(`歌の木は、まだ、つぼみもない。${town(REGION)}の歌がそろうのを待っている。`, 'The Poem Tree has no buds yet. It is waiting for the poems to be made whole.')], ...(k < n ? [['me', JE(`今、相談があるのは、${asks().map(p => p.name).join('・')}だね。`, `Now, who wants to talk? ${asks().map(p => p.name).join(', ')}.`), 'talk']] : [])]); leave(); X.camera.follow(); }
const cheer = (...ids) => ids.forEach(id => { const p = X.people.get(id); p.act = 'cheer'; p.mood = 'happy'; });
const SCENES = {
  async rabbit(p, a) { X.camera.shot([-11.5, 6.2, 15.5], [-12.4, .2, 5.6], 2.6); a.rest = null; cheer('rabbit'); play('applause', .12, 3); await Promise.all([X.bloom('rabbit'), X.act.grow()]); a.act = 'idle'; X.camera.talk('rabbit'); await entrust(p, a, 3); },
  async cat(p, a) {
    X.gift.hold(null);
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
  /* 第2章 */
  async boar(p, a) { X.camera.shot([-9.6, 6.4, 16.5], [-12, .2, 4.8], 2.6); a.rest = null; cheer('boar'); play('applause', .12, 3); await Promise.all([X.bloom('boar'), X.act.rice()]); await X.wait(.8); a.act = 'idle'; X.camera.talk('boar'); await entrust(p, a, 2); },
  async squirrel(p, a) {
    X.gift.hold(null);
    X.camera.shot([9.6, 4.2, 4.4], [11, 1.1, -7.4], 2.4); cheer('squirrel'); await Promise.all([X.bloom('squirrel'), X.act.vines()]); play('applause', .14, 3); await X.wait(1.4); a.act = 'idle'; X.camera.talk('squirrel'); await say(p.after.slice(0, 2)); closeTalk(); X.camera.shot([.6, 2.6, 6], [1.7, .6, .2], 2.4); await X.wait(.7); X.act.pot(true); rustle(.25, 900, .6); X.puff(1.9, .2, 10); await X.wait(1.4); X.camera.talk('squirrel'); await say(p.after.slice(2));
  },
  async mouse(p, a) {
    a.rest = null; X.walk('mouse', 11.9, 6.3, 2).catch(trap); X.act.night(1); X.camera.shot([12.6, 1.4, 11.6], [11.8, 1.7, 3.4], 1.6); /* はたの台からおりる */ a.act = X.me.act = 'look'; play('koorogi', .5, 7); await X.wait(3.4 / FAST); await X.bloom('mouse'); a.act = X.me.act = 'idle'; X.camera.talk('mouse'); await say(p.after.slice(0, 1)); closeTalk(); X.act.night(0);
    const b = X.people.get('c3'); X.act.seat('c3', 17.6, 7.6, -1.4); X.show(b, true); X.act.futon('c3'); b.mood = 'happy'; X.camera.shot(...(tallView() ? [[12.6, 4.2, 14.6], [12.4, .7, 4.4]] : [[12.4, 3, 11.4], [12.6, .9, 4.6]]), 2.4); await X.walk('c3', 13.35, 6.6, 3); X.turn(b, a.x, a.z); X.turn(a, b.x, b.z); X.turn(X.me, b.x, b.z); a.mood = 'oops'; await say(p.after.slice(1, 2)); closeTalk(); X.act.futon('mouse'); play('kozutsumi', .25, 1); rustle(.25, 900, .6); a.mood = 'happy'; await X.wait(1.2 / FAST); X.turn(b, 13.4, 3.4); b.act = 'work'; for (let i = 0; i < 3; i++) { await X.wait(.5); play('hyoushigi', .16, .5); } await X.act.fix(0); X.act.fix(1, true); play('applause', .14, 3); cheer('mouse', 'c3'); await X.wait(1); a.act = b.act = 'idle'; X.turn(a, X.me.x, X.me.z); await say(p.after.slice(2, 3)); closeTalk(); await X.walk('c3', 9.4, 7.0, 3); X.act.futon('home'); X.turn(a, X.me.x, X.me.z); X.camera.talk('mouse'); X.camera.cut(); await say(p.after.slice(3)); closeTalk(); X.act.seat('mouse', 10.9, 5.5, .2);
  },
  async turtle(p, a) {
    a.rest = null; X.act.dusk(1); X.act.seat('turtle', -10.6, -4.8, Math.PI); X.act.seat('me', -11.9, -4.7, Math.PI); X.camera.shot(...(tallView() ? [[-12, 1.3, -1.3], [-11, 2.2, -8]] : [[-13, 1.2, .8], [-10.8, 2.4, -8]]), 1.5); a.act = X.me.act = 'look'; play('low-bell', .35, 7); await X.wait(3.6 / FAST); await X.bloom('turtle');
    a.act = X.me.act = 'idle'; a.face = -.35; X.me.face = .35; X.act.seat('boar', -7, -2.6, -1.6); X.act.seat('squirrel', -6.2, -4, -1.6); X.camera.shot(...(tallView() ? [[-13.6, 5, 4.4], [-10.2, .7, -4.9]] : [[-12, 2.4, 1.2], [-10.3, 1, -5.2]]), 2.4); await say(p.after.slice(0, 1)); closeTalk(); await Promise.all([X.walk('boar', -9.3, -4.2, 2.6), X.walk('squirrel', -8.3, -4.9, 2.6)]); ['boar', 'squirrel'].forEach(k => X.turn(X.people.get(k), -10.6, -3.4)); await say(p.after.slice(1, 3)); closeTalk();
    [a, X.me, X.people.get('boar'), X.people.get('squirrel')].forEach(q => { q.face = Math.PI; }); X.camera.shot(...(tallView() ? [[-11.6, 1.7, -.8], [-10.2, 2, -8]] : [[-12.6, 1.6, 1.8], [-10, 2.1, -8]]), 1.6); await X.wait(2.6 / FAST); [a, X.me].forEach((q, i) => { q.face = i ? .5 : -.4; }); X.camera.shot(...(tallView() ? [[-13.6, 5, 4.4], [-10.2, .7, -4.9]] : [[-12, 2.4, 1.2], [-10.3, 1, -5.2]]), 2.4); await say(p.after.slice(3)); closeTalk(); X.act.dusk(0); X.act.home('boar'); X.act.home('squirrel'); X.act.settle('turtle');
  },
  async tanuki(p, a) {
    X.camera.talk('tanuki'); await say(p.after); closeTalk(); X.camera.shot(...(tallView() ? [[.4, 4, 2], [.2, 1.3, -10.6]] : [[.4, 3, -2.4], [.2, 1.3, -10.6]]), 2.2); play('wadaiko', .4, 3); await X.act.kura(); cheer('tanuki'); play('applause', .25, 5); await X.wait(1.4); X.camera.shot([2, 14, 17], [0, 0, -1], 1.5); await X.bloom('tanuki'); a.act = 'idle';
  },
};
Object.assign(SCENES, {   /* 第3章 */
  async pig(p, a) { a.rest = null; X.camera.shot([-9.4, 5.4, 14.6], [-11.6, .7, 4.8], 2.6); cheer('pig'); play('applause', .12, 3); await Promise.all([X.bloom('pig'), X.act.feast()]); await X.wait(.8); a.act = 'idle'; X.camera.talk('pig'); await say(p.after.slice(0, 1)); X.share.take('pig'); play('kozutsumi', .25, 1); await say(p.after.slice(1, 2)); hush(); X.me.mood = 'happy'; await X.share.split('me'); await X.share.eat(); await entrust({ ...p, after: p.after.slice(2) }, a, 2); },
  async raccoon(p, a) { X.gift.hold(null); X.camera.shot([11.4, 3.2, 12.6], [12.2, 1.1, 3.4], 2.4); cheer('raccoon'); play('applause', .14, 3); rustle(.2, 700, 2.4); await Promise.all([X.bloom('raccoon'), X.act.robes()]); X.act.butterflies(5); await X.wait(1.4); a.act = 'idle'; X.camera.talk('raccoon'); await say(p.after); },
  async rooster(p, a) {
    X.camera.shot([9.4, 1.3, 2.6], [10.4, 3, -7], 1.8); a.act = X.me.act = 'look'; a.face = X.me.face = Math.PI; X.act.lamps(false); play('low-bell', .35, 7); X.act.night(1); await X.wait(3.4 / FAST); await X.bloom('rooster'); X.camera.talk('rooster'); a.act = X.me.act = 'idle'; a.face = X.yaw - .62; X.me.face = X.yaw + .92; await say(p.after.slice(0, 2)); closeTalk(); X.camera.shot([2, 13, 17], [0, 0, -1], 1.2); play('koorogi', .3, 6); await say(p.after.slice(2, 3)); closeTalk(); X.act.night(0); await X.wait(1.6 / FAST); play('niwatori.m4a', .7, 6); cheer('rooster'); X.camera.shot([9.2, 2.2, .4], [10.4, 1.7, -6.4], 2.6); await say(p.after.slice(3, 4)); a.act = 'idle'; X.camera.talk('rooster'); await say(p.after.slice(4));
  },
  async frog(p, a) { a.rest = null; X.turn(a, -12.4, -9); X.turn(X.me, -12.4, -9); X.camera.shot(innerHeight > innerWidth ? [-11.3, 2.7, -2.5] : [-11.2, 2.7, -.4], [-12.1, 1.3, -9], 2.2); play('wadaiko', .25, 3); rustle(.3, 1100, 3.6); await Promise.all([X.bloom('frog'), X.act.flow()]); cheer('frog'); play('applause', .16, 3); rustle(.2, 1300, 3); await X.wait(1.6); a.act = 'idle'; a.face = X.yaw - .62; X.me.face = X.yaw + .92; X.camera.talk('frog'); await say(p.after); },
  async otter(p, a) { X.camera.talk('otter'); await say(p.after); closeTalk(); X.camera.shot(...(tallView() ? [[.6, 4.4, 7], [0, 1.4, -5]] : [[.6, 3.6, 5.4], [0, 1.6, -5]]), 2); play('wadaiko', .4, 3); await X.act.ungild(); cheer('otter'); play('applause', .25, 5); await X.wait(1); X.camera.shot([2, 14, 17], [0, 0, -1], 1.5); await X.bloom('otter'); a.act = 'idle'; },
});
Object.assign(SCENES, {   /* 第4章 */
  async deer(p, a) {
    a.rest = null; X.camera.shot(...(tallView() ? [[-11.6, 5, 10.2], [-12.3, 1.3, .4]] : [[-9.8, 3.4, 9.4], [-12.2, 1.5, .6]]), 2.2); a.act = 'look'; a.face = X.me.face = Math.PI * .9; await say(p.after.slice(0, 1)); X.act.leaves(true); await X.bloom('deer'); rustle(.16, 2200, 1.6); X.me.act = 'look'; await say(p.after.slice(1, 2)); closeTalk(); cheer('deer'); play('applause', .12, 3); await X.wait(1.2); a.act = 'idle'; a.face = X.yaw - .62; X.me.face = X.yaw + .92; X.camera.talk('deer'); await say(p.after.slice(2));
  },
  async mole(p, a) {
    a.rest = null; X.env.moonY = 56; X.act.night(1); X.camera.shot(...(tallView() ? [[12.2, 1.4, -4.6], [12.2, 2.7, -12]] : [[12.4, 1.3, -3.6], [12.2, 2.6, -12]]), 1.7); a.face = X.me.face = Math.PI; await X.wait(2.6 / FAST); play('hototogisu.m4a', .8, 6); await X.wait(.9 / FAST); await X.act.bird();
    // 鳥が消えてから、ふたりが空を見上げる → 見上げた空には、月だけが残っている
    await X.wait(.7 / FAST); a.act = X.me.act = 'look'; await X.wait(1.5 / FAST); X.camera.shot(...X.act.moonShot(tallView()), 1.1); await X.wait(4.6 / FAST); a.act = X.me.act = 'idle'; a.face = X.yaw - .62; X.me.face = X.yaw + .92; X.camera.talk('mole'); await say(p.after.slice(0, 3)); closeTalk(); X.act.night(0); setTimeout(() => { if (X) X.env.moonY = 0; }, 6000); X.act.birds(true); X.camera.shot([9.4, 6.4, 3.2], [12.6, .8, -9.4], 2); const g = X.bloom('mole'); play('mejiro', .4, 5); await g; cheer('mole'); await say(p.after.slice(3, 4)); a.act = 'idle'; X.camera.talk('mole'); await say(p.after.slice(4));
  },
  async beaver(p, a) {
    X.camera.shot(...(tallView() ? [[5.6, 4.6, -2.8], [6.6, .3, -10.4]] : [[5.4, 3.6, -3.2], [6.4, .4, -10.2]]), 2.4); a.rest = 'work'; X.me.rest = 'work'; X.turn(a, 7.3, -10.6); X.turn(X.me, 7.3, -10.6); for (let i = 0; i < 3; i++) { await X.wait(.45); play('hyoushigi', .18, .5); } play('wadaiko', .35, 3); rustle(.4, 500, 4); a.rest = X.me.rest = null; await X.act.dam(); cheer('beaver'); X.camera.shot([5.2, 11.5, 14.5], [6.4, 0, 1], 1.5); const f = X.act.flow(4.6); await Promise.all([f, X.bloom('beaver')]); play('applause', .16, 3); X.camera.shot(...(tallView() ? [[6.7, 3.0, -4.6], [6.9, -.1, -8]] : [[6.5, 2.2, -4.2], [6.7, .1, -8]]), 2.2); X.act.butterflies(5); await X.wait(1.8); a.act = 'idle'; a.face = X.yaw - .62; X.me.face = X.yaw + .92; X.camera.talk('beaver'); await say(p.after);
  },
  async kingfisher(p, a) {
    a.rest = null; X.act.dusk(.7); X.act.mist(1); X.turn(a, 7.9, 8); X.turn(X.me, 7.9, 8); X.camera.shot(...(tallView() ? [[9.7, 2.6, 13.2], [8.4, .3, 6.6]] : [[11.2, 2.5, 13], [8.6, .3, 6.4]]), 1.8); play('shou', .22, 7); await X.wait(3 / FAST); const s = X.act.stakes(); await X.bloom('kingfisher'); X.act.mist(0); await s; X.act.fish(true); await X.wait(2 / FAST); X.act.dusk(0); cheer('kingfisher'); play('applause', .14, 3); await say(p.after.slice(0, 2)); a.act = 'idle'; a.face = X.yaw - .62; X.me.face = X.yaw + .92; X.camera.talk('kingfisher'); await say(p.after.slice(2));
  },
  async wolf(p, a) {
    X.camera.talk('wolf'); await say(p.after.slice(0, 1)); closeTalk(); X.act.seat('deer', -9.4, -3.4, 2.4); X.act.seat('beaver', .6, -4.6, -2.4); [X.people.get('deer'), X.people.get('beaver')].forEach(q => { q.mood = 'happy'; }); X.camera.shot(...(tallView() ? [[-4.6, 4.4, 2.4], [-4.8, 1.1, -8.4]] : [[-4.4, 3, -.2], [-4.8, 1.3, -8.6]]), 2.2); await Promise.all([X.walk('deer', -6.5, -7.4, 2.8), X.walk('beaver', -2.9, -7.3, 2.8)]); ['deer', 'beaver'].forEach(k => X.turn(X.people.get(k), -4.6, -7.4)); await say(p.after.slice(1, 2)); a.mood = 'oops'; X.turn(a, -6.5, -7.4); await say(p.after.slice(2, 3)); X.turn(a, -2.9, -7.3); await say(p.after.slice(3, 4)); a.mood = 'happy'; a.face = 0; await say(p.after.slice(4, 6)); X.give('wolf', 'sapling'); play('kozutsumi', .25, 1); await say(p.after.slice(6)); closeTalk(); X.give('wolf'); X.camera.shot(...(tallView() ? [[.4, 4.4, 8], [0, 1.2, -4]] : [[.4, 3.4, 6], [0, 1.3, -4]]), 2); play('wadaiko', .4, 3); await X.act.sprout(); cheer('wolf', 'deer', 'beaver'); play('applause', .25, 5); await X.wait(.8); X.camera.shot([2, 14, 17], [0, 0, -1], 1.5); await X.bloom('wolf'); a.act = 'idle'; X.act.home('deer'); X.act.home('beaver');
  },
});
Object.assign(SCENES, {   /* 最終章 */
  async peacock(p, a) {
    X.act.rain(true); play('rain', .4, 9); if (tallView()) { X.act.seat('peacock', -9.2, -.3, 2.5); X.act.seat('me', -10.1, .1, 2.2); } a.act = X.me.act = 'look'; a.face = X.me.face = Math.PI * .8; X.camera.shot(...(tallView() ? [[-8.9, 2.2, 3.0], [-8.5, 1.6, -2]] : [[-11.4, 1.8, 4.4], [-9.3, 1.6, -2]]), 1.6); await X.wait(3 / FAST); await say(p.after.slice(0, 1)); X.act.rain(false); const f = X.act.flower(); await say(p.after.slice(1, 2)); closeTalk(); await Promise.all([f, X.bloom('peacock')]); a.act = X.me.act = 'idle'; a.face = -.5; a.mood = 'oops'; if (tallView()) { X.act.home('peacock'); X.act.seat('me', -11.8, -.28, .92); a.face = -.5; } X.camera.talk('peacock'); X.camera.cut(); await say(p.after.slice(2, 3)); closeTalk();
    X.camera.shot(...(tallView() ? [[-10.9, 1.2, 2.6], [-10.7, 2.6, -4]] : [[-10.9, .9, 5.4], [-10.6, 2.5, -4]]), 1.8); cheer('peacock'); play('applause', .14, 4); await Promise.all([X.act.fan(1, 1), X.act.rainbow(true)]); X.glitter(a.x, a.z, 26, 1); await X.wait(1.6 / FAST); a.act = 'idle'; X.camera.talk('peacock'); await say(p.after.slice(3)); X.act.fan(0, 1).catch(trap); X.act.rainbow(false).catch(trap);
  },
  async elephant(p, a) {
    X.camera.shot(...(tallView() ? [[12.4, 5.6, 10.4], [12.7, .8, -1]] : [[11.4, 3, 6.6], [12.6, 1.2, -1.2]]), 2.2); play('hyoushigi', .16, .5); rustle(.3, 2600, 3); await Promise.all([X.act.vault(), X.bloom('elephant')]); a.act = 'look'; a.face = X.me.face = Math.PI; await X.wait(1 / FAST); a.act = 'idle'; a.face = X.yaw - .62; X.me.face = X.yaw + .92; X.camera.talk('elephant'); await say(p.after.slice(0, 2)); X.me.act = 'idle'; X.share.take(); play('kozutsumi', .25, 1); await say(p.after.slice(2, 3)); hush(); a.mood = X.me.mood = 'happy'; await X.share.split('elephant'); await X.share.eat(); cheer('elephant'); play('applause', .14, 3); await X.wait(1 / FAST); a.act = 'idle'; await say(p.after.slice(3));
  },
  async tiger(p, a) {
    X.camera.talk('tiger'); a.mood = 'sad'; await say(p.after.slice(0, 1)); closeTalk(); play('wadaiko', .4, 2); X.camera.shot(...(tallView() ? [[-10.4, 2.6, 14.4], [-10.2, 1.5, 6.6]] : [[-10.6, 2.0, 13], [-10, 1.5, 6.6]]), 2.2); a.face = 0; a.mood = 'happy'; await say(p.after.slice(1, 2)); closeTalk(); const g = X.bloom('tiger'); rustle(.3, 900, 1); await X.act.disarm(); cheer('tiger'); play('applause', .18, 4); await X.act.spears(); X.act.butterflies(6); await g; await X.wait(.8 / FAST); a.act = 'idle'; a.face = X.yaw - .62; X.camera.talk('tiger'); await say(p.after.slice(2));
  },
  async crane(p, a) {   // 三人の王が、ふたたび会う（画面に背中を向けないように、いかずちを奥のまん中に）→ 壁がくずれ、橋がかかる
    const K3 = ['peacock', 'elephant', 'tiger'], Q = K3.map(k => X.people.get(k)), T = tallView(); X.act.rainbow(false).catch(trap); X.act.seat('crane', 1.9, -1.9, -.2); X.act.seat('me', -1.9, -1.2, .9); X.act.seat('peacock', -7.4, 1.6, 1.6); X.act.seat('elephant', 7.6, 2.6, -1.6); X.act.seat('tiger', -3.2, 7.6, 2.7); Q.forEach(q => { q.mood = 'oops'; }); X.camera.shot(...(T ? [[0, 5.6, 11.4], [0, .8, .2]] : [[0, 4, 9.2], [0, .9, 0]]), 2); await Promise.all([X.walk('peacock', -1.4, .6, 2.9), X.walk('elephant', 1.55, .6, 2.9), X.walk('tiger', 0, -.4, 3.2)]); Q[0].face = .9; Q[1].face = -.9; Q[2].face = .1; X.camera.shot(...(T ? [[.2, 2.9, 10], [.1, .95, .3]] : [[.2, 1.9, 5.8], [.05, 1, .2]]), 2);
    await X.wait(.8 / FAST); await say(p.after.slice(0, 1)); X.give('elephant', 'three'); play('kozutsumi', .25, 1); await say(p.after.slice(1, 2)); Q[2].act = 'bow'; await say(p.after.slice(2, 3)); Q[2].act = 'idle'; await say(p.after.slice(3, 5)); play('wadaiko', .3, 1); Q.forEach(q => { q.act = 'bow'; q.face = q === Q[0] ? .75 : q === Q[1] ? -.75 : 0; }); await say(p.after.slice(5, 6)); Q.forEach(q => { q.act = 'idle'; q.mood = 'happy'; }); Q[2].face = .1; await say(p.after.slice(6, 7)); closeTalk(); X.act.uncrown(); play('kozutsumi', .3, 1); await X.wait(1 / FAST);
    X.give('elephant'); X.camera.shot([0, 15, 21], [0, 0, .6], 1.4); play('wadaiko', .45, 4); rustle(.4, 380, 5); await Promise.all([X.act.walls(), X.bloom('crane')]); play('applause', .28, 6); K3.concat('crane').forEach((k, i) => X.act.seat(k, [.95, 2.25, 3.5, -.6][i], [-2.0, -1.8, -1.9, -1.5][i], [Math.PI * .8, Math.PI, -Math.PI * .8, .3][i], i < 3 ? 'work' : null)); X.act.seat('me', -.1, -.3, Math.PI * .8); X.camera.shot(...(T ? [[2.2, 5.4, 6], [2.2, .3, -3.4]] : [[4.6, 3.8, 4.4], [2.2, .4, -3.6]]), 2);
    for (let i = 0; i < 3; i++) setTimeout(() => play('hyoushigi', .18, .5), i * 900 / FAST); await X.act.bridge(); Q.forEach(q => { q.rest = null; }); cheer(...K3, 'crane'); play('applause', .2, 4); await X.wait(1.2 / FAST); [...Q, a].forEach(q => { q.act = 'idle'; });
    X.camera.shot(...(T ? [[-.7, 3.2, -1.4], [-.8, -.2, -4.8]] : [[-.9, 3, .1], [-.9, -.2, -4.6]]), 2); play('shou', .3, 6); const j = X.act.joinWater(5); await say(p.after.slice(7, 8)); closeTalk(); j.catch(trap); X.act.seat('crane', .1, -1.5, .4); K3.forEach(X.act.home); X.act.seat('me', -1.05, -1.05, .92); X.camera.talk('crane'); X.camera.cut(); a.face = -.6; await say(p.after.slice(8)); X.act.old(true); X.puff(-1.4, -9, 14);
  },
  async oldking(p, a) {
    const K3 = ['peacock', 'elephant', 'tiger'], Q = K3.map(k => X.people.get(k)), T = tallView(); X.camera.talk('oldking'); await say(p.after.slice(0, 1)); closeTalk(); X.act.seat('peacock', 2.2, -3.2, Math.PI); X.act.seat('elephant', 3.4, -3.0, Math.PI); X.give('elephant', 'riceballs'); X.act.seat('tiger', 2.8, -4.6, Math.PI); X.act.seat('me', -3.0, -8.4, 1.2); Q.forEach(q => { q.mood = 'happy'; }); a.mood = 'oops'; a.face = 1.0; X.camera.shot(...(T ? [[-.2, 6.4, 3.2], [-.2, .5, -8.6]] : [[.4, 3.0, -1.6], [0, 1.1, -9]]), 2.2);
    await Promise.all([(async () => { await X.walk('tiger', 2.3, -7.2, 3.2); await X.walk('tiger', 1.2, -8.7, 3.2); })(), (async () => { await X.walk('peacock', 2.5, -7.0, 3.2); await X.walk('peacock', -.2, -7.9, 3.2); })(), (async () => { await X.walk('elephant', 2.8, -7.0, 3); await X.walk('elephant', 2.5, -9.4, 3); })()]); Q.forEach(q => X.turn(q, a.x, a.z)); a.mood = 'happy'; await say(p.after.slice(1, 4)); closeTalk(); X.camera.shot(...(T ? [[-.4, 5.6, 3.4], [-.6, 1.4, -11]] : [[-.4, 3.0, -.8], [-1.0, 1.6, -11]]), 2); X.give('elephant'); K3.forEach(k => { X.people.get(k).act = 'work'; }); for (let i = 0; i < 3; i++) { await X.wait(.5 / FAST); play('hyoushigi', .18, .5); } play('wadaiko', .4, 3); await X.act.palace(); cheer('oldking', ...K3); play('applause', .28, 6); await X.wait(1.6 / FAST); [a, ...Q].forEach(q => { q.act = 'idle'; });
    a.face = .3; await say(p.after.slice(4, 5)); X.turn(a, X.me.x, X.me.z); X.turn(X.me, a.x, a.z); X.camera.shot(...(T ? [[-2.0, 2.4, -2.0], [-2.1, .9, -8.8]] : [[-2.0, 1.7, -4.2], [-2.0, .95, -8.8]]), 2.4); await say(p.after.slice(5)); closeTalk(); X.camera.shot([2, 15, 18], [0, 0, -2], 1.4); await X.bloom('oldking'); K3.forEach(X.act.home);
  },
});
const tallView = () => sec.clientHeight > sec.clientWidth;
/* 集まり：みんなで一列にならばず、二、三人ずつの輪で話している。おくれて、歩いて来る人もいる。全員は集めない。
   L … [おくれて来る秒, どちらから来るか [x, z] か 0, [id, x, z]…]（story の gather）、[ox, oz] … 輪の位置のもと */
function gather(L, [ox, oz] = [0, 0]) {
  const here2 = new Set(L.flatMap(([, , ...W]) => W.map(w => w[0]))), spot = L.flatMap(([, , ...W]) => W.map(([, x, z]) => [x + ox, z + oz])), at = p => spot.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 1);
  L.forEach(([late, from, ...W]) => {
    const cx = W.reduce((n, w) => n + w[1], 0) / W.length, cz = W.reduce((n, w) => n + w[2], 0) / W.length;
    W.forEach(([id, x, z], i) => {
      const p = X.people.get(id); if (!p) return; const a = W.length > 1 ? clamp(Math.atan2(cx - x, cz - z), -1.75, 1.75) : -x * .12 + .25, gx = x + ox, gz = z + oz; X.show(p, true); p.to = null; p.mood = 'happy'; p.act = 'idle'; p.pt = null; p.up = 0; p.ring = a;   // ring … 輪の中での向き
      if (!from) { X.act.seat(id, gx, gz, a, 'party'); return; }
      X.act.seat(id, gx + from[0] + i * .5 * Math.sign(from[0]), gz + from[1] + i * .3, Math.atan2(-from[0], -from[1])); p.coming = true;
      X.wait((late + i * .7) / FAST + .01).then(() => X.walk(id, gx, gz, 2 + (i % 3) * .25)).then(() => { p.coming = false; p.ry = p.face = a; p.rest = p.up ? 'look' : 'party'; if (p.up) p.face = p.up; }).catch(e => { p.coming = false; trap(e); });
    });
  });
  return id => here2.has(id) || at(X.people.get(id));
}
// 来ていない人は、いつもの場所へ。輪と重なるときだけ、その場をはずす
function others(L) { const busy = gather(L), G2 = new Set(L.flatMap(([, , ...W]) => W.map(w => w[0]))); X.people.forEach((p, id) => { if (!G2.has(id)) { p.ring = undefined; p.up = 0; } }); PEOPLE.forEach(p => { if (!G2.has(p.id)) X.act.home(p.id); }); REGION.crowd.forEach((c, i) => { const id = `c${i}`; if (G2.has(id)) return; const p = X.people.get(id); if (p.home) X.act.seat(id, ...p.home, 0); }); X.people.forEach((p, id) => { if (p !== X.me && !G2.has(id) && p.vis && busy(id)) X.show(p, false); }); }
// 空を見上げる（up）・輪にもどる。みんな少しずつ、ずれて動く
function gaze(up) { X.env.still = up; X.people.forEach(p => { if (!p.vis) return; const a = Math.PI + p.x * .05 + (Math.random() - .5) * .5, tk = p.gz = {}; p.up = up ? a : 0; if (p.coming) return; X.wait(Math.random() * .4 / FAST + .01).then(() => { if (p.gz !== tk || p.coming) return; p.act = 'idle'; p.rest = up ? 'look' : p.ring === undefined ? null : 'party'; p.face = up ? a : p.ring ?? p.ry; }).catch(trap); }); }
/* 5首がそろった：村の祭り */
async function finale() {
  setMode('cut'); hud(); X.setHappy(1); X.act.festival(true); X.act.night({ 2: .8, 3: .92, 4: 0, 5: .95 }[REGION.id] ?? .62); if (REGION.id === 2) { X.act.pot(true, true); X.act.potAt(-.1, 7.5); X.act.snow(true); } else if (REGION.id === 3) X.act.supper(true); else if (REGION.id === 4) { X.act.dusk(.85); X.act.plant(true); } else X.act.butterflies(7); others(REGION.gather);
  if (REGION.id === 5) await sky(); X.camera.shot([0, 7.4, 16], [0, .6, 3.6], 1.6); play('wadaiko', .4, 4); play('applause', .3, 6); await X.wait(4.2 / FAST); X.camera.shot(...(sec.clientHeight > sec.clientWidth ? [[0, 4.6, 17.4], [0, .9, 4.4]] : [[0, 3.7, 14.4], [0, .95, 4.4]]), 1.4); if (REGION.id === 5) await underSky(REGION.ending); else await say(REGION.ending); closeTalk(); G.ended = true; save(); const go = await endCard(); X.me.rest = null; X.people.forEach(p => { p.rest = null; }); if (go) { await travel(go); return; } X.act.night(0); X.restore(state({ x: .2, z: 4.4, ry: 0 })); leave(); await openAsks();
}
// 最終章の夜：花火をみんなで見上げる
async function sky() {
  const T = tallView(), bang = () => play('hanabi', .32, 3); gaze(true); X.camera.shot(...(T ? [[0, 1.5, 11.4], [0, 3.6, 0]] : [[0, 1.3, 9.6], [0, 3.0, 0]]), 1.4); await X.wait(1.6 / FAST); play('hanabi_renzoku', .5, 8); X.act.finale(); await X.wait(2.2 / FAST); X.act.fireworks(true, () => {}); await X.wait(3 / FAST); X.act.fireworks(true, bang); gaze(false);
}
// 花火の話をするときは、みんなで見上げる。話が終わったら、輪にもどる
async function underSky(E) {
  const T = tallView(), all = up => { gaze(up); if (up) X.camera.shot(...(T ? [[0, 1.5, 11.4], [0, 3.6, 0]] : [[0, 1.3, 9.6], [0, 3.0, 0]]), 1.6); else X.camera.shot(...(T ? [[0, 4.6, 17.4], [0, .9, 4.4]] : [[0, 3.7, 14.4], [0, .95, 4.4]]), 1.6); };
  await say(E.slice(0, 1)); all(true); await say(E.slice(1, 4)); all(false); await say(E.slice(4, 7)); all(true); await say(E.slice(7)); closeTalk(); await happyEnd(); X.env.still = false;
}
// 物語の終わり：花火の連発を見上げながら、縦書きの大きな「めでたし！」
async function happyEnd() {
  const o = $('rp-fin'); play('hanabi_renzoku', .5, 8); X.act.finale(); await X.wait(1.4 / FAST);
  try { o.hidden = false; await X.wait(1.2 / FAST); X.act.finale(); await X.wait(2.6 / FAST); play('applause', .25, 5); await X.wait(1.4 / FAST); X.act.finale(); await X.wait(2.6 / FAST); } finally { o.hidden = true; }
}
/* 百首の結び：100首すべてがそろった夜。どの村にいても、三色の都で始まる。1回見たあとは、手帳の図鑑から、もう一度見られる */
async function grand() {
  setMode('cut'); $('rp-toast').classList.remove('on'); X.me.to = null; await say(GRAND.open.slice(0, 1)); X.glitter(X.me.x, X.me.z, 40, .9); play('shou', .4, 6); await say(GRAND.open.slice(1, 3)); closeTalk(); const T = tallView();
  await travel(5, { title: JE('<p>百首の旅</p><h2>百の灯の夜</h2><small>三人の王の都</small>', '<p>The Hundred-Poem Journey</p><h2>Night of a Hundred Lights</h2><small>The City of the Three Kings</small>'), dark() {
    X.fete = true; X.songs.set(false, []);   // fete … お客さんを呼んだ都。途中でやめたら、次は作りなおす（start）
    X.act.festival(true); X.env.night = .95; X.act.night(.95); GRAND.guests.flatMap(q => q.slice(2)).forEach(([id, x, z]) => { const p = MAIN.find(q => q.id === id); if (p && !X.people.get(id)) X.guest(p, x, z, 0); }); others([...GRAND.guests, ...GRAND.seats]); X.act.seat('oldking', .62, 6.0, -.1); X.act.seat('me', -.55, 6.1, .1); X.people.forEach(p => { p.mood = 'happy'; });
    X.camera.shot([T ? 0 : 5, 9, T ? 25 : 17], [0, .6, 3]); X.camera.cut();
  } });
  const sky2 = () => gaze(true), wide = s => X.camera.shot(...(T ? [[0, 5.6, 25], [0, 1.0, 3.6]] : [[0, 3.9, 16.4], [0, 1.0, 3.6]]), s), look = s => X.camera.shot(...(T ? [[0, 1.5, 11.4], [0, 4.7, 0]] : [[0, 1.3, 10.6], [0, 3.6, 0]]), s);
  wide(.8); play('wadaiko', .35, 4); await say(GRAND.open.slice(3)); closeTalk(); play('applause', .25, 5); await X.wait(.6 / FAST);
  for (const [x, ...L] of GRAND.parts) { const cx = x < -4 ? x + (T ? 1.9 : 1.1) : T && x > 4 ? x - 1.3 : T && x > 2 ? x + 1.6 : x; X.camera.shot(...(T ? [[cx, 2.0, 12.4], [x, 1.0, 3.8]] : [[cx, 1.8, x ? 9.2 : 10], [x, 1.0, 3.6]]), 3); if (!x) { X.act.seat('me', -2.6, 6.6, .4); X.act.seat('oldking', 2.6, 6.6, -.4); } play('kozutsumi', .3, 1.2); await say(L); }
  X.act.seat('oldking', .62, 6.0, -.5); X.act.seat('me', -.55, 6.1, .5); X.camera.shot(...(T ? [[0, 1.6, 11.6], [0, .95, 6]] : [[0, 1.6, 10.8], [0, .95, 6]]), 2.6); await say(GRAND.scroll.slice(0, 1)); X.me.act = 'give'; play('shou', .5, 9); for (let i = 0; i < 3; i++) { X.glitter(-.3, 6.4, 30, .8); await X.wait(.4 / FAST); } X.me.act = 'idle'; await say(GRAND.scroll.slice(1)); closeTalk();
  await Promise.all([X.walk('me', .15, 6.6, 1.6), X.walk('oldking', 1.35, 6.2, 1.6)]); sky2(); look(1.2); const S = X.lights(Array.from({ length: 100 }, (_, i) => strip(SONGS[i + 1].up.split(/<br\s*\/?>/)[0])), T); play('kozutsumi', .35, 1.2); play('shou', .4, 12); await S.rise(9 / FAST); await say(GRAND.sky.slice(0, 2)); closeTalk(); play('hyoushigi', .2, .6); await S.arch(4.5 / FAST); for (let i = 0; i < 4; i++) X.glitter(-2.4 + i * 1.6, 5.6, 14, 1.4); await say(GRAND.sky.slice(2)); closeTalk();
  const bang = () => play('hanabi', .3, 3); play('hanabi_renzoku', .5, 8); X.act.finale(); await X.wait(2.2 / FAST); X.act.fireworks(true, () => {}); await X.wait(3 / FAST); X.act.fireworks(true, bang); gaze(false); wide(1.6); play('applause', .3, 6); play('wadaiko', .4, 4); await X.wait(1.4 / FAST); X.camera.shot(...(T ? [[0, 2.6, 15], [0, 1.3, 5]] : [[0, 2.3, 12.4], [0, 1.25, 5]]), 1.6); await say(GRAND.last.slice(0, 2)); closeTalk(); sky2(); look(1.4); await say(GRAND.last.slice(2)); closeTalk(); await S.fade(1.2 / FAST); await happyEnd();
  if (!G.seen.includes('e100')) G.seen.push('e100'); save(); await grandCard(); await travel(5, { title: JE('<p>三人の王の都</p><h2>三色の都</h2>', '<p>The City of the Three Kings</p><h2>City of Three Colors</h2>') }); leave();
}
function grandCard() {
  setMode('song'); const t = ALL.reduce((n, p) => n + (G.stars[p.id] || 0), 0), o = $('rp-end'); $('rp-end-body').innerHTML = `<p class="ch">${JE('100の歌、世界をつなぐ旅', '100 Poems: A Journey to Connect the World')}</p><h2>${JE('百首、達成', 'All 100 Poems')}</h2><blockquote>${GRAND.quote}</blockquote><p class="msg">${JE('あなたは、<b class="ttl">百首の旅人</b> になりました。', 'You are now a <b class="ttl">Traveler of the Hundred Poems</b>.')}</p><ul class="res"><li><small>${JE('つないだ歌', 'Poems')}</small><b>100</b>${JE('／100首', ' / 100')}</li><li><small>${JE('星', 'Stars')}</small><b>${t}</b>${JE('／', ' / ')}300</li><li><small>${JE('お手伝い', 'Helped')}</small><b>${G.deeds.length}</b>${JE('／', ' / ')}${DEEDS * REGIONS.length}</li></ul><div class="fin"><b>${JE('あなたが聞いた、百の歌', 'The hundred poems you listened to')}</b><ul>${SONGS.slice(1).map(s => `<li><small>${s.n}</small><a href="${page1(s.n)}" target="_blank" rel="noopener" lang="ja">${s.up.split(/<br\s*\/?>/)[0]}</a></li>`).join('')}</ul><p>${JE('歌をえらぶと、くわしい解説のページが開きます。', 'Choose a poem to open the page about it.')}</p></div>`;
  $('rp-end').setAttribute('aria-label', JE('百首、達成', 'All 100 Poems')); $('rp-end-next').hidden = true; $('rp-end-ok').classList.remove('sub'); $('rp-end-ok').textContent = JE('都にもどる', 'Back to the city'); o.hidden = false; o.firstElementChild.scrollTop = 0; play('shou', .4, 8); return hold(null).then(() => { o.hidden = true; });
}
const here = () => G.solved.filter(id => PEOPLE.some(p => p.id === id));
function endCard() {
  setMode('song'); const t = PEOPLE.reduce((n, p) => n + (G.stars[p.id] || 0), 0), o = $('rp-end'), left = DEEDS - helped(), next = REGION.exit && REGIONS[REGION.exit.to - 1];
  $('rp-end-body').innerHTML = `<p class="ch">${named(REGION)}</p><h2>${next ? JE('おわり', 'The End') : JE('旅のおわり', 'Journey’s End')}</h2><blockquote>${REGION.quote}</blockquote><p class="msg">${REGION.msg}</p><ul class="res"><li><small>${JE('つないだ歌', 'Poems')}</small><b>${G.solved.length}</b>${JE('／100首', ' / 100')}</li><li><small>${JE('星', 'Stars')}</small><b>${t}</b>${JE('／', ' / ')}15</li><li><small>${JE('幸福度', 'Happiness')}</small><b>${happy()}</b>${JE('％', '%')}</li></ul>${left ? JE(`<p>${town(REGION)}には、まだ手伝えることが <b>${left}こ</b> 残っています。</p>`, `<p>There ${left === 1 ? 'is' : 'are'} still <b>${count(left, 'thing')}</b> you can help with in the ${town(REGION)}.</p>`) : JE('<p>お手伝いも、全部終わりました。</p>', '<p>You have helped with everything here.</p>')}${sideLeft() ? JE(`<p><b>百首の旅</b>：${town(REGION)}には、まだ言えずにいる歌が <b>${sideLeft()}首</b> あります。</p>`, `<p><b>The Hundred-Poem Journey</b>: <b>${count(sideLeft(), 'poem')}</b> here ${sideLeft() === 1 ? 'is' : 'are'} still waiting to be said aloud.</p>`) : ''}${next ? `<p><button type="button" class="rp-mini" id="rp-end-read">${JE(`${next.chapter}の歌を先に読む`, `Read the poems of ${next.chapter}`)}</button></p>` : `<div class="fin"><b>${whole() ? JE('五つの国の物語が、全部つながりました', 'The tales of the five lands are joined') : JE('これまでに、つないだ歌', 'The poems you have made whole')}</b><ul>${MAIN.filter(p => solved(p.id)).map(p => `<li><small>${SONGS[p.uta].n}</small><span lang="ja">${SONGS[p.uta].up.split(/<br\s*\/?>/)[0]}</span></li>`).join('')}</ul><p>${all100() ? JE('百首の歌が、全部つながっています。', 'All one hundred poems are whole.') : JE(`のこりの${100 - G.solved.length}首は、五つの国の「歌の木」のそばで、だれかの心の中にあります。`, `The other ${100 - G.solved.length} are in somebody’s heart, near the Poem Trees of the five lands.`)}</p>${whole() ? '' : `<p>${JE('まだ終わっていない物語：', 'Tales still unfinished: ')}${REGIONS.filter(r => !done(r)).map(r => JE(`${r.chapter}「${r.name}」`, named(r))).join(JE('、', ', '))}<br>${JE('タイトル画面の「章をえらぶ」から、始められます。', 'You can start them from “Choose a chapter” on the title screen.')}</p>`}</div>`}`; if (next) $('rp-end-read').onclick = () => reader(next.id); $('rp-end').setAttribute('aria-label', JE(`${REGION.chapter}おわり`, `${REGION.chapter}: The End`)); $('rp-end-next').hidden = !next; if (next) $('rp-end-next').textContent = JE(`${next.chapter}へ進む`, `On to ${next.chapter}`); $('rp-end-ok').classList.toggle('sub', !!next); $('rp-end-ok').textContent = next ? JE('村にもどる', 'Back to the village') : JE('都にもどる', 'Back to the city'); $('rp-end-next').onclick = () => free(next.id);
  o.hidden = false; play('shou', .4, 8); return hold(null).then(v => { o.hidden = true; return v; });
}

addEventListener('unhandledrejection', e => { if (e.reason === CANCEL) e.preventDefault(); });   // 動きの途中で村を移ったときの、取り消しの合図
/* ── 調べる・手伝う ── */
async function look(p) { setMode('talk'); X.me.to = null; X.turn(X.me, p.look.x, p.look.z); const first = !heard(p.id).includes(3); await say(p.look.lines); if (first) { const g = gain('wise'); addClue(p, 3); toast(`<b>${JE('手がかり', 'Clue')}</b>${p.look.clue[1]}<span class="perk">${g}</span>`, 3.2); } leave(); }
// 立て札の文。心を改めた王の分は、新しい文になる
function boardLines() {
  const { lines, now } = REGION.board, n = {}, all = Object.keys(now).every(k => k === 'me' || solved(k));
  return lines.map((l, i) => { const [, who] = l[1].match(/^(?:【|\[From the )(.+?)(?:より】|\])/) || [], k = KING[who]; if (k && solved(k)) { n[k] = (n[k] || 0) + 1; return ['', JE(`【${who}より】`, `[From the ${who}] `) + now[k][n[k] - 1]]; } return all && i === lines.length - 1 ? ['me', now.me, 'happy'] : l; });
}
async function board() { setMode('talk'); X.turn(X.me, REGION.board.x, REGION.board.z - .5); await say(boardLines()); if (!G.seen.includes(REGION.board.id)) { G.seen.push(REGION.board.id); toast(gain('wise')); } leave(); }
// お手伝いのお礼：村の人が来て、まだ歌がそろっていない人のうわさ（story の rumor）を話してくれる。うわさは手帳に残る。歌の答えは言わない
const gossip = () => PEOPLE.find(p => !solved(p.id) && !G.rumors.includes(p.id));
async function reward(d) {
  const a = X.people.get(d.by), q = gossip(), u = q ? null : asks()[0]; a.mood = 'happy'; await X.visit(d.by); setMode('talk'); await X.meet(d.by); await say([[d.by, d.thanks, 'happy']]);
  if (q) { G.rumors.push(q.id); save(); await say([['', JE(`お礼に、「${q.name}」のうわさを聞かせてくれた。`, `In return, you hear some gossip about ${q.name}.`)], ['', q.rumor]]); toast(JE(`<b>うわさを聞いた</b>「${q.name}」のことを、手帳に書きとめた`, `<b>You heard some gossip</b>It is noted in your notebook: ${q.name}`), 3.6); }
  else if (u) await say([['', JE(`「${u.name}」が、歌のことでなやんでいるそうだ。`, `It seems ${u.name} is troubled by a poem.`)]]);
  leave(); X.backHome(d.by).catch(trap);
}
async function help(d) {
  setMode('cut'); const T = REGION.deedText[d.kind]; X.me.to = null; X.turn(X.me, d.x, d.z); X.me.act = ['flower', 'well', 'logs', 'sapling'].includes(d.kind) ? 'dig' : 'work'; for (let i = 0; i < 3; i++) { await X.wait(.32 / FAST); d.kind === 'rubble' ? rustle(.3, 500, .16) : rustle(.12, 2600, .22); } X.deed(d.id); G.deeds.push(d.id); X.me.act = 'cheer'; X.me.mood = 'happy'; toast(`${T[1]}<span class="perk">${gain(T[2])}${JE('　幸福度＋', ' Happiness +')}${DEED}</span>`); save(); await X.wait(1.5 / FAST); X.me.act = 'idle'; await reward(d); X.me.mood = ''; hud(); save();
}
const high = d => REGION.deedText[d.kind][3] || { well: 2.2, rubble: 1.15, flower: 1.15 }[d.kind];   // 目印の高さ
function spots() {
  const m = X.me, out = [], put = (d, r, label, go, y, k = 0) => { if (d < r) out.push({ d: d - k, label, go, y }); }, D = o => Math.hypot(m.x - o.x, m.z - o.z);
  X.people.forEach((p, id) => { if (p !== m && p.vis) put(D(p) - p.r, 1.35, `<small>${JE('話す', 'Talk to')}</small>${NAME[id]}`, { t: 'talk', id }, [p.x, 1.62 * p.f.size + .1, p.z], .25); });
  PEOPLE.forEach(p => { if (!solved(p.id)) put(D(p.look) - .3, 1.3, `<small>${JE('調べる', 'Look at')}</small>${p.look.name}`, { t: 'look', id: p.id }, [p.look.x, 1.5, p.look.z]); });
  put(D(REGION.board) - .5, 1.3, `<small>${JE('読む', 'Read')}</small>${REGION.board.name}`, { t: 'board' }, [REGION.board.x, 2, REGION.board.z - .5]);
  if (X.songs && done(REGION)) put(D(X.songs) - .4, 1.2, JE('<small>見る</small>歌の木', '<small>See</small>Poem Tree'), { t: 'tree' }, [X.songs.x, 1.5, X.songs.z + .4]);
  [gate(), REGION.back].forEach(q => { if (q) put(D(q) - .4, 1.3, `<small>${JE('行く', 'Go to')}</small>${q.name}`, { t: 'go', id: q.to }, [q.x, 1.7, q.z]); });
  REGION.deeds.forEach(d => { if (!G.deeds.includes(d.id)) put(D(d) - ({ well: .9, logs: .8 }[d.kind] || .5), 1.2, `<small>${JE('手伝う', 'Help')}</small>${REGION.deedText[d.kind][0]}`, { t: 'deed', id: d.id }, [d.x, high(d) + .1, d.z]); });
  return out.sort((a, b) => a.d - b.d)[0] || null;
}
function interact(s = near) {
  if (mode !== 'walk' || !s) return; tapGo = null; play('tap', .2); const { t, id } = s.go; X.me.to = null; let job; if (t === 'talk') job = talk(id); if (t === 'look') job = look(person(id)); if (t === 'board') job = board(); if (t === 'tree') job = tree(); if (t === 'go') job = travel(id); if (t === 'deed') job = help(REGION.deeds.find(d => d.id === id)); job.catch(trap);
}
const trap = e => { if (e !== CANCEL) throw e; };

/* ── 手帳：手がかり・札・図鑑・地図・主人公 ── */
let tab = 'clue', pick = null, sel = 0, flt = 'all', thm = '', bookBack = 'walk';
const TABS = [['clue', JE('手がかり', 'Clues')], ['card', JE('下の句', 'Cards')], ['zukan', JE('図鑑', 'Poems')], ['map', JE('地図', 'Map')], ['me', JE('主人公', 'You')]];
function openBook(t = tab, p = null) { if (!p && mode !== 'walk') return; bookBack = mode; pick = p; tab = t; sel = 0; setMode('book'); $('rp-toast').classList.remove('on'); $('rp-book').hidden = false; $('rp-book').classList.toggle('pick', !!p); if (p) { flt = 'todo'; $('rp-q').value = ''; } tabs(); page(); play('tap', .2); }
function closeBook(v = 0) { if ($('rp-book').hidden) return; $('rp-book').hidden = true; voice.stop(); const p = pick; pick = null; setMode(p ? 'talk' : 'walk'); if (p) free(v); else if (v !== 'quit') { hud(); save(); } }
const pickCard = p => { openBook('card', p); return hold(null); };
function tabs() { $('rp-tabs').innerHTML = ''; $('rp-tabs').hidden = !!pick; TABS.forEach(([k, n]) => { const b = el('button', k === tab ? 'on' : '', n); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', k === tab); b.addEventListener('click', () => { tab = k; sel = 0; play('tap', .15); tabs(); page(); }); $('rp-tabs').append(b); }); $('rp-book-t').innerHTML = pick ? JE(`${pick.name}に、どの札を<ruby>贈<rt>おく</rt></ruby>る？`, `Which card for ${pick.name}?`) : JE('旅の手帳', 'Travel Notebook'); }
const clueList = p => (G.rumors.includes(p.id) ? `<li><b>${JE('うわさ', 'Gossip')}</b><span>${p.rumor}</span></li>` : '') + heard(p.id).map(i => { const c = clue(p, i); return `<li><b>${c[0]}</b><span>${c[1]}</span></li>`; }).join('');
function page() {
  const b = $('rp-page'), c = tab === 'card'; $('rp-find').hidden = !c; b.className = `pg-${tab}`; b.scrollTop = 0; $('rp-pickinfo').hidden = !pick; $('rp-sheet').hidden = true;
  if (c) { cards(); return; }
  if (tab === 'clue') {
    const list = [...PEOPLE, ...ALL.filter(p => !PEOPLE.includes(p))].filter(p => heard(p.id).length || G.hello.includes(p.id) || G.rumors.includes(p.id)); b.innerHTML = list.length ? '' : JE('<p class="none">まだ手がかりがありません。<br>村の人と話したり、物を調べたりすると、ここに書きとめます。</p>', '<p class="none">No clues yet.<br>Talk to the people here and look at things, and what you find will be noted down.</p>');
    list.sort((x, y) => solved(x.id) - solved(y.id)).forEach(p => { const s = SONGS[p.uta]; b.append(el('section', solved(p.id) ? 'ok' : '', `<h3>${p.name}${solved(p.id) ? `<em>${JE('歌がそろった', 'Poem complete')}</em>` : `<em>${JE('手がかり', 'Clues')} ${heard(p.id).length}${JE('／', ' / ')}${clues(p)}</em>`}</h3>${solved(p.id) ? `<p class="uta" lang="ja">${strip(s.up)}${strip(s.low)}<small>${s.name}</small></p>` : `${hidden(p)}<ul>${clueList(p)}</ul>`}`)); });
  }
  if (tab === 'zukan') {
    b.innerHTML = `<p class="cnt">${JE('つないだ歌', 'Poems made whole:')} <b>${G.solved.length}</b>${JE('／100首', ' / 100')}</p>`; if (G.solved.length) b.append(el('p', 'tip', JE('歌をえらぶと、解説が読めます。初めて読むと「教養」が上がります。', 'Choose a poem to read about it. The first time you do, your Learning goes up.'))); if (G.seen.includes('e100')) { const q = el('button', 'rp-mini', JE('「百の灯の夜」を、もう一度見る', 'See the Night of a Hundred Lights again')); q.type = 'button'; q.addEventListener('click', () => { closeBook(); grand().catch(trap); }); b.append(q); }
    ALL.filter(p => solved(p.id)).forEach(p => { const s = SONGS[p.uta], d = el('details', '', `<summary><span class="no">${p.uta}</span><span lang="ja">${strip(s.up)}<br>${strip(s.low)}</span><i>${'★'.repeat(G.stars[p.id] || 1)}</i></summary><p class="poet">${s.nameR}</p><h4>${JE('歌の意味', 'In English')}</h4><p>${s.modern}</p><h4>${JE('本当のお話', 'The true story')}</h4><p>${NOTES[p.uta]}</p><h4 class="tale">${JE('この物語で起きたこと（ゲームの中のお話）', 'What happened in this tale (fiction)')}</h4><p>${p.happened}</p><p><button type="button" class="rp-mini">♪ ${JE('歌を聞く', 'Listen')}</button><a href="${page1(p.uta)}" target="_blank" rel="noopener">${JE('くわしい解説のページ', 'More about this poem')}</a></p>`); d.addEventListener('toggle', () => { if (d.open && !G.seen.includes(`z${p.uta}`)) { G.seen.push(`z${p.uta}`); toast(gain('learn')); save(); } }); d.querySelector('button').addEventListener('click', () => readWhole(p.uta)); b.append(d); });
    const g = el('div', 'dots'); for (let n = 1; n <= 100; n++) g.append(el('i', ALL.some(p => p.uta === n && solved(p.id)) ? 'on' : '', n)); b.append(g);
  }
  if (tab === 'me') { const t = ALL.reduce((n, p) => n + (G.stars[p.id] || 0), 0); b.innerHTML = `<p class="who">${hero(G.hero)}<small>${JE(`つないだ歌 ${G.solved.length}首　★${t}　お手伝い `, `Poems ${G.solved.length}, ★${t}, helped `)}${G.deeds.length}${JE('／', ' / ')}${DEEDS * REGIONS.filter(r => unlocked(r.id)).length}</small></p><ul class="stats">${STATS.map(s => { const v = level(s.id), k = Math.max(6, s.tiers.at(-1)[0]); return `<li><b>${s.name}</b><span class="lv">${'●'.repeat(Math.min(v, k))}<i>${'●'.repeat(Math.max(0, k - v))}</i></span><p>${s.how}</p>${s.tiers.map(([lv, t]) => `<p class="${v >= lv ? 'perk ok' : 'perk'}">${v >= lv ? '✓ ' : JE(`${lv}まで上がると：`, `At ${lv}: `)}${t}</p>`).join('')}</li>`; }).join('')}</ul><div class="vol"><span>${JE('音量', 'Volume')}</span>${[['off', JE('なし', 'Off')], ['low', JE('小', 'Low')], ['mid', JE('中', 'Mid')], ['high', JE('大', 'High')]].map(([k, n]) => `<button type="button" data-v="${k}" class="${opt.vol === k ? 'on' : ''}">${n}</button>`).join('')}</div>`; b.querySelectorAll('.vol button').forEach(q => q.addEventListener('click', () => { opt.vol = q.dataset.v; volume(); b.querySelectorAll('.vol button').forEach(z => z.classList.toggle('on', z === q)); })); }
  if (tab === 'map') mapPage(b);
}
const PLACE = { 神社: 'Shrine', 宿屋: 'Inn', 畑: 'Field', 関所: 'Border gate', 松の木: 'Pine', 池: 'Pond', たき火: 'Campfire', 田んぼ: 'Rice field', 屋敷: 'Mansion', はた織りの家: 'Weaver’s', 庵: 'Hermitage', 倉: 'Storehouse', 池と水車: 'Pond & mill', 台所: 'Kitchen', 池と物干し: 'Pond', やぐら: 'Watchtower', 滝の庭: 'Waterfall', 金の屋敷: 'Golden Mansion', 山すそ: 'Foothills', 山桜: 'Cherry', 土の山: 'Mound', 川のせき: 'Weir', 川岸: 'Riverbank', 鏡の塔: 'Mirror Tower', たからの倉: 'Treasury', 武器ぐら: 'Armory', 橋: 'Bridge', 古い御殿: 'Old Palace' };   // 地図の場所の名前（英語版）
function mapPage(b) {
  const can = w => !!REGIONS[w.id - 1] && unlocked(w.id);
  const sx = x => 200 + x * 9.2, sy = z => 152 + z * 9.4, t = target(), m = X.me, R = (x, z, w, d, c) => `<rect x="${sx(x - w / 2)}" y="${sy(z - d / 2)}" width="${w * 9.2}" height="${d * 9.4}" rx="3" fill="${c}"/>`, T = (x, z, s) => `<text x="${sx(x)}" y="${sy(z)}" text-anchor="middle">${EN ? PLACE[s] || s : s}</text>`;
  const h = clamp(happy() / 100, 0, 1), mix = (p, q) => `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * h))})`;
  b.innerHTML = `<h3>${REGION.name}</h3><svg viewBox="0 0 400 300" role="img" aria-label="${JE(`${town(REGION)}の地図`, 'Map')}"><rect width="400" height="300" rx="12" fill="${mix([190, 172, 138], [142, 196, 106])}"/>${LANDS[REGION.id].map({ sx, sy, R, T, mix, solved })}${here().length > 1 ? `<path class="tie" d="M${here().map(id => `${sx(X.people.get(id).x)} ${sy(X.people.get(id).z)}`).join('L')}"/>` : ''}${asks().map(p => X.people.get(p.who)).map(p => `<g class="sk"><circle cx="${sx(p.x)}" cy="${sy(p.z)}" r="9"/><text x="${sx(p.x)}" y="${sy(p.z) + 4.5}" text-anchor="middle">歌</text></g>`).join('')}${todo().map(d => `<g class="hp"><circle cx="${sx(d.x)}" cy="${sy(d.z)}" r="9"/><text x="${sx(d.x)}" y="${sy(d.z) + 4.5}" text-anchor="middle">${JE('手', '+')}</text></g>`).join('')}${t ? (() => { const p = X.people.get(t.id); return `<g class="go"><circle cx="${sx(p.x)}" cy="${sy(p.z)}" r="11"/><text x="${sx(p.x)}" y="${sy(p.z) + 5}" text-anchor="middle">${JE('次', '!')}</text></g>`; })() : ''}<g transform="translate(${sx(m.x)} ${sy(m.z)}) rotate(${180 - m.face * 57.3})"><path d="M0 -12L8 9L0 4L-8 9Z" fill="#b82343" stroke="#fff" stroke-width="2.5"/></g></svg><p class="lg"><i class="a"></i>${JE('今いる所', 'You')}${t ? JE('<i class="b">次</i>つぎに会う人', '<i class="b">!</i>Meet next') : ''}${asks().length ? JE('<i class="s">歌</i>相談', '<i class="s">歌</i>Has a poem') : ''}${todo().length ? JE('<i class="h">手</i>お手伝い', '<i class="h">+</i>Help out') : ''}${here().length > 1 ? `<i class="c"></i>${JE('心のつながり', 'Hearts joined')}` : ''}</p><h3>${JE('世界地図', 'World map')}</h3><div class="world">${WORLD.map(w => `<div class="${can(w) ? 'open' : ''}" style="left:${w.x}%;top:${w.y}%"><b>${w.id}</b><span>${w.name}</span></div>`).join('')}</div><ul class="wl">${WORLD.map(w => { const r = REGIONS[w.id - 1]; return `<li class="${can(w) ? 'open' : ''}"><b>${w.id}${JE('　', '. ')}${w.name}${can(w) ? `<em>${done(r) ? (sides(r).length ? (sideLeft(r) ? JE(`百首の旅 あと${sideLeft(r)}首`, `${count(sideLeft(r), 'poem')} left`) : JE(`${5 + sides(r).length}首がそろった`, `All ${5 + sides(r).length} poems`)) : JE('5首がそろった', '5 poems')) : r === REGION ? JE('旅の途中', 'You are here') : JE('行ける', 'Open')}</em>` : `<em class="off">${r ? JE('まだ行けない', 'Not open yet') : JE('準備中', 'Coming soon')}</em>`}</b>${w.text}<div class="bt">${can(w) && r !== REGION ? `<button type="button" class="rp-mini" data-go="${w.id}">${JE(`${r.name}へ行く`, `Go to ${r.name}`)}</button>` : ''}<button type="button" class="rp-mini" data-read="${w.id}">${JE('歌を読む', 'Read the poems')}</button></div></li>`; }).join('')}</ul>`; b.querySelectorAll('[data-go]').forEach(q => q.addEventListener('click', () => { closeBook(); travel(+q.dataset.go).catch(trap); })); b.querySelectorAll('[data-read]').forEach(q => q.addEventListener('click', () => reader(+q.dataset.read)));
}
// 札の一覧。えらぶときは、手がかりを上に出したままにする
function cards() {
  const b = $('rp-page'), q = fold($('rp-q').value.trim()), t = pick && tri(pick.id), left = pick ? Math.min(1 + rank('wise'), CUT.length) - t.narrow : 0, isDone = n => ALL.some(p => p.uta === n && solved(p.id));
  const vil = !!pick || opt.set === 'village', set = [...PEOPLE, ...sides()]; $('rp-find').hidden = !!pick; $('rp-set').innerHTML = '';   // 札をえらぶときは、今いる村の20首だけ。手帳で見るときは、100枚にも切りかえられる
  [['all', JE('100枚ぜんぶ', 'All 100 cards')], ['village', JE(`${REGION.name}の札だけ<i>（${set.length}枚）</i>`, `${REGION.name} <i>(${set.length} cards)</i>`)]].forEach(([k, n]) => { const c = el('button', (opt.set === 'village' ? 'village' : 'all') === k ? 'on' : '', n); c.type = 'button'; c.setAttribute('aria-pressed', c.className === 'on'); c.addEventListener('click', () => { opt.set = k; volume(); play('tap', .15); b.scrollTop = 0; cards(); }); $('rp-set').append(c); }); $('rp-find').classList.toggle('few', vil);
  if (pick) { $('rp-pickinfo').innerHTML = `${hidden(pick)}<ul>${clueList(pick)}</ul>`; }
  const chips = $('rp-chips'); chips.innerHTML = ''; const chip = (n, on, f) => { const c = el('button', on ? 'on' : '', n); c.type = 'button'; c.addEventListener('click', () => { f(); cards(); }); chips.append(c); };
  [['all', JE('全部', 'All')], ['todo', JE('まだの歌', 'Not yet')], ['done', JE('そろった歌', 'Complete')]].forEach(([k, n]) => chip(n, flt === k, () => { flt = k; })); if (perk('learn')) Object.entries(THEME).forEach(([k, n]) => chip(n, thm === k, () => { thm = thm === k ? '' : k; }));
  const list = Array.from({ length: 100 }, (_, i) => i + 1).filter(n => vil ? set.some(p => p.uta === n) && (!(t && t.set) || t.set.includes(n)) : (flt === 'all' || (flt === 'done') === isDone(n)) && (!q || SONGS[n].key.includes(q)) && (!thm || !perk('learn') || SONGS[n].theme === thm) && (!(t && t.set) || t.set.includes(n)));
  b.innerHTML = `<p class="cnt">${vil ? JE(`「${REGION.name}」で使う札`, `The cards of ${REGION.name}`) : JE(`${list.length}枚${t && t.set ? '（しぼった札の中から）' : ''}`, count(list.length, 'card'))}</p>`; const g = el('div', `rp-grid${vil ? ' few' : ''}`); list.forEach(n => { const c = el('button', `rp-card${isDone(n) ? ' ok' : ''}`, `<div class="karuta_card ff-card">${face(n)}</div><span>${EN ? SONGS[n].gist : SONGS[n].name}</span>${perk('learn') ? `<i>${THEME[SONGS[n].theme] || ''}</i>` : ''}`); c.type = 'button'; c.dataset.n = n; c.addEventListener('click', () => sheet(n)); g.append(c); }); if (pick) {   // 候補を半分にするボタン。札の上に、いつも見えるように置く
    const now = list.length, next = Math.min(CUT[Math.min(t.narrow, CUT.length - 1)], rivals(pick).length + 1), can = left > 0 && next < now, bar = el('div', 'rp-half', `<p>${JE(t.set ? '残った候補' : `この${town(REGION)}の札`, t.set ? 'Cards left:' : 'Cards here:')} <b>${now}</b>${JE('枚', '')}</p>`), nb = el('button', '', can ? `${JE(next * 2 < now ? '候補を減らす' : '候補を半分にする', next * 2 < now ? 'Fewer cards' : 'Halve the cards')}<small>${JE(`${now}枚 → ${next}枚${left > 1 ? `（あと${left}回）` : ''}`, `${now} → ${next}${left > 1 ? ` (${left} uses left)` : ''}`)}</small>` : `${JE('もう減らせません', 'No more cuts')}${left < 1 && t.narrow < CUT.length ? `<small>${JE('知恵が上がると、また使えます', 'Raise Wisdom to use it again')}</small>` : ''}`);
    nb.type = 'button'; nb.disabled = !can; nb.addEventListener('click', () => { narrow(pick); play('kozutsumi', .25, 1); b.scrollTop = 0; cards(); b.focus({ preventScroll: true }); }); bar.append(nb); b.innerHTML = ''; b.append(bar);
  }
  if (!list.length) g.append(el('p', 'none', JE('合う札がありません。さがす言葉を変えてみよう。', 'No cards match. Try another word.'))); b.append(g); window.FudaFace.fit(g); $('rp-sheet').hidden = true;
}
function sheet(n) {
  sel = n; const s = SONGS[n], o = $('rp-sheet'), dn = ALL.some(p => p.uta === n && solved(p.id)); o.hidden = false; o.innerHTML = `<div class="in"><div class="karuta_card ff-card">${face(n)}</div><div class="tx"><p class="low" lang="ja">${s.low}</p>${EN ? `<p class="ro">${s.roma}</p><p class="gi">${s.gist}</p>` : ''}<p class="nm">${s.nameR}</p>${dn ? `<p class="dn">${JE('そろった歌', 'Poem complete')}</p>` : ''}${EN ? `<details class="wh"${dn ? ' open' : ''}><summary>Read the whole poem in English</summary><p>${s.modern}</p></details>` : ''}<div class="bt"><button type="button" class="rp-mini" data-a="hear">♪ ${JE('聞く', 'Listen')}</button>${pick ? `<button type="button" class="rp-give" data-a="give">${JE('この札を<ruby>贈<rt>おく</rt></ruby>る', 'Offer this card')}</button>` : ''}<button type="button" class="rp-mini" data-a="back">${JE('もどる', 'Back')}</button></div></div></div>`;
  window.FudaFace.fit(o); play('tap', .2); o.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { const a = b.dataset.a; if (a === 'hear') { stopVoice(); voice.read(n, true); } if (a === 'back') { o.hidden = true; voice.stop(); } if (a === 'give') closeBook(n); }));
}
const CUT = [10, 5, 3];   // 半分にしたあとの枚数
const rivals = p => { const t = tri(p.id), vill = [...PEOPLE, ...sides()].map(z => z.uta); return [...new Set(t.set ? t.set.filter(n => vill.includes(n)) : vill)].filter(n => n !== p.uta && !ALL.some(z => solved(z.id) && z.uta === n)); };   // 正しい札のほかに、残せる札（そろった歌は外す）
function narrow(p) { const t = tri(p.id), k = CUT[Math.min(t.narrow++, CUT.length - 1)], pool = rivals(p), near2 = pool.filter(n => p.near[n]).sort(() => Math.random() - .5).slice(0, k > 5 ? 5 : 2), rest = [...new Set(pool)].filter(n => !near2.includes(n)).sort(() => Math.random() - .5); t.set = [p.uta, ...new Set([...near2, ...rest])].slice(0, k).sort((a, b) => a - b); save(); }

/* ── 操作 ── */
const cv = $('rp-canvas');
function dropStick() { stick = null; const s = $('rp-stick'); if (s) s.hidden = true; }
cv.addEventListener('pointerdown', e => { if (wake && wake.press) { wake.press(); return; } if (mode !== 'walk' || stick) return; stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, on: false, t: performance.now() }; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* 使えないときは、そのまま */ } });
cv.addEventListener('pointermove', e => { if (!stick || e.pointerId !== stick.id) return; const dx = e.clientX - stick.x, dy = e.clientY - stick.y, d = Math.hypot(dx, dy); if (!stick.on && d > 10) { stick.on = true; tapGo = null; X.me.to = null; const r = sec.getBoundingClientRect(), s = $('rp-stick'); s.hidden = false; s.style.left = `${stick.x - r.left}px`; s.style.top = `${stick.y - r.top}px`; } if (stick.on) { const k = Math.min(1, d / 46); stick.dx = d ? dx / d * k : 0; stick.dy = d ? dy / d * k : 0; $('rp-stick').firstElementChild.style.transform = `translate(${stick.dx * 34}px, ${stick.dy * 34}px)`; } });
const up = e => {
  if (!stick || e.pointerId !== stick.id) return; const s = stick; dropStick(); if (s.on || e.type === 'pointercancel' || mode !== 'walk') return;
  const r = cv.getBoundingClientRect(), g = X.ground(e.clientX - r.left, e.clientY - r.top); if (!g) return;   // さわった所へ歩く。人や物なら、着いたら話す・調べる
  let best = null; X.people.forEach((p, id) => { if (p !== X.me && p.vis) { const d = Math.min(Math.hypot(p.x - g.x, p.z - g.z), Math.hypot(p.x - g.x, p.z - g.z - .9)); if (d < .85 && (!best || d < best.d)) best = { d, x: p.x, z: p.z, r: p.r + .55 }; } }); [...PEOPLE.filter(p => !solved(p.id)).map(p => p.look), REGION.board, X.songs && done(REGION) ? X.songs : null, gate(), REGION.back, ...REGION.deeds.filter(d => !G.deeds.includes(d.id))].filter(Boolean).forEach(o => { const d = Math.hypot(o.x - g.x, o.z - g.z); if (d < .95 && (!best || d < best.d)) best = { d, x: o.x, z: o.z, r: 1.05 }; });
  tapGo = best ? { act: true } : null; let { x, z } = best || g; if (best) { const d = Math.hypot(X.me.x - x, X.me.z - z) || 1, k = Math.min(1, best.r / d); x += (X.me.x - x) * k; z += (X.me.z - z) * k; } X.walk('me', x, z, 4.2 * X.quick, false).then(() => { if (tapGo && mode === 'walk') { near = spots(); interact(); } tapGo = null; }).catch(trap);
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
const MOVE = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };
addEventListener('keydown', e => {
  if (!playing || quitOpen() || reading()) return; const go = ['Enter', 'Space', 'KeyZ'].includes(e.code), typing = e.target.tagName === 'INPUT';
  if (e.code === 'Escape') { if (!$('rp-sheet').hidden) { $('rp-sheet').hidden = true; } else if (mode === 'book') closeBook(0); else closeOver(); return; }
  if (mode === 'over') { if (e.code === 'KeyV' && !e.repeat) { e.preventDefault(); closeOver(); } return; } if (typing) { if (e.code === 'Enter') e.target.blur(); return; }
  if (mode === 'walk') { if (MOVE[e.code]) { e.preventDefault(); keys.add(e.code); X.me.to = null; tapGo = null; } else if (go && !e.repeat && e.target.tagName !== 'BUTTON') { e.preventDefault(); interact(); } else if (!e.repeat && e.code === 'KeyV') openOver(); else if (!e.repeat && e.code === 'KeyM') openBook('map'); else if (!e.repeat && (e.code === 'KeyB' || e.code === 'KeyC')) openBook(e.code === 'KeyC' ? 'card' : 'clue'); return; }
  if (wake && wake.press && go) { e.preventDefault(); if (!e.repeat) wake.press(); return; }
  if (wake && !$('rp-menu').hidden && mode === 'talk' && ['ArrowUp', 'ArrowDown'].includes(e.code)) { e.preventDefault(); const bs = [...$('rp-menu').querySelectorAll('button:not(:disabled)')], i = bs.indexOf(document.activeElement); bs[(i + (e.code === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus(); }
  if (wake && !$('rp-menu').hidden && mode === 'talk' && /^Digit[1-9]$/.test(e.code)) { const b = $('rp-menu').querySelectorAll('.rp-list button')[+e.code[5] - 1]; if (b && !b.disabled) b.click(); }
});
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); dropStick(); });
talkBox.addEventListener('click', e => { if (wake && wake.press && !e.target.closest('button')) wake.press(); });
$('rp-act').addEventListener('click', () => interact()); $('rp-book-btn').addEventListener('click', () => openBook()); $('rp-over-btn').addEventListener('click', openOver); $('rp-over').addEventListener('click', closeOver); $('rp-close').addEventListener('click', () => closeBook(0)); $('rp-goal').addEventListener('click', () => openBook('map')); $('rp-song').addEventListener('click', e => { const h = $('rp-song').classList.contains('hear'); if (!wake || $('rp-song-next').hidden || !h && e.target !== $('rp-song-next')) return; if (!h) stopVoice(); free(); }); $('rp-end-ok').addEventListener('click', () => free());
$('rp-q').addEventListener('input', () => cards());
function volume() { write(OPT, opt); $('rp-sound').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="f" d="M4 9.5h3.6L12.5 5v14l-4.9-4.5H4z"/><path d="${opt.vol === 'off' ? 'M16 9.5l5 5M21 9.5l-5 5' : 'M15.6 9a4.2 4.2 0 0 1 0 6M18.2 6.6a7.6 7.6 0 0 1 0 10.8'}"/></svg>`; $('rp-sound').setAttribute('aria-label', opt.vol === 'off' ? JE('音を出す', 'Sound on') : JE('音を消す', 'Sound off')); if (master) master.gain.value = VOL[opt.vol]; if (opt.vol === 'off') stopVoice(); }
$('rp-sound').addEventListener('click', () => { opt.vol = opt.vol === 'off' ? opt.back || 'mid' : (opt.back = opt.vol, 'off'); if (opt.vol !== 'off') audio(); volume(); });
let paused = false; wireQuit($('rp-quit'), { text: JE('タイトル画面にもどりますか？（ここまでの旅は保存されます）', 'Go back to the title screen? (Your journey is saved.)'), pause: () => { paused = true; if (ac) ac.suspend(); }, resume: () => { paused = false; if (ac && opt.vol !== 'off') ac.resume(); }, onQuit: () => stop() });

/* ── 毎フレーム ── */
let slow = 0;
function frame(now) {
  if (!playing) return; requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; if (paused || document.hidden) return; const dt = Math.max(0, Math.min(.05, raw));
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
/* ── 全体を見る ── 村全体を上から見て、人の名前と、次に行く所・相談・お手伝いの場所を出す（モード 'over'）。画面をさわるか「もどる」で、元の視点へ */
let overPins = [];
function openOver() {
  if (mode !== 'walk') return; X.me.to = null; setMode('over'); play('tap', .2); X.camera.over(); const t = target(), A = new Set(asks().map(p => p.who)), list = [{ k: 'me', x: X.me.x, z: X.me.z, y: 1.9, t: JE('あなた', 'You') }], g = t ? null : gate();
  if (t) { const p = X.people.get(t.id); list.push({ k: 'next', x: p.x, z: p.z, y: 2, t: `<b>${JE('次', 'Next')}</b>${p.name || person(t.id).name}` }); } else if (g) list.push({ k: 'next', x: g.x, z: g.z, y: 2, t: `<b>${JE('次', 'Next')}</b>` });
  A.forEach(id => { const p = X.people.get(id); list.push({ k: 'ask', x: p.x, z: p.z, y: 2, t: `<b>${JE('歌', 'Poem')}</b>${p.name || ''}` }); });
  todo().forEach(d => list.push({ k: 'help', x: d.x, z: d.z, y: 1.2, t: `<b>${JE('手', 'Help')}</b>` }));
  PEOPLE.forEach(q => { const p = X.people.get(q.id); if (p && p.vis && !(t && t.id === q.id) && !A.has(q.id)) list.push({ k: solved(q.id) ? 'ok' : 'who', x: p.x, z: p.z, y: 2, t: q.name }); });
  $('rp-over').hidden = false; const b = $('rp-over-pins'); b.innerHTML = ''; overPins = list.map(o => { const e = el('span', o.k, `<u>${o.t}</u>`); b.append(e); return { ...o, e, w: 0 }; }); overPins.forEach(o => { o.w = o.e.firstChild.offsetWidth; o.h = o.e.firstChild.offsetHeight; }); $('rp-over-t').textContent = named(REGION); $('rp-over-x').focus({ preventScroll: true });
}
function closeOver() { if (mode !== 'over') return; $('rp-over').hidden = true; X.camera.follow(); setMode('walk'); hud(); }
// 名前どうしが重なるときは、あとの名前を消して、点だけを残す
function overStep() { const put = [], w = sec.clientWidth; overPins.forEach(o => { const s = X.screen(o.x, o.y, o.z), x = clamp(s.x, o.w / 2 + 4, w - o.w / 2 - 4), r = [x - o.w / 2, s.y - o.h - 8, x + o.w / 2, s.y - 6], hit = put.some(q => r[0] < q[2] + 2 && r[2] > q[0] - 2 && r[1] < q[3] && r[3] > q[1]); o.e.classList.toggle('dot', hit); if (!hit) put.push(r); o.e.style.transform = `translate(${s.x}px, ${s.y}px)`; o.e.firstChild.style.marginLeft = `${x - s.x}px`; }); }
function marks() {
  if (mode === 'over') overStep();
  const m = $('rp-mark'), v = $('rp-help'), a = $('rp-act'), w = sec.clientWidth, h = sec.clientHeight;
  if (mode !== 'walk') { m.hidden = v.hidden = $('rp-asks').hidden = true; return; }
  const n = spots(); if ((n && n.label) !== (near && near.label)) { a.hidden = !n; if (n) $('rp-act').innerHTML = n.label; } near = n; if (n && !a.hidden) { const s = X.screen(...n.y); const e = Math.max(80, a.offsetWidth / 2 + 6); a.style.left = `${clamp(s.x, e, w - e)}px`; a.style.top = `${clamp(s.y, 150, h - 20)}px`; } if (!n) a.hidden = true;
  const t = target() || gate(); let q = null; if (!t || (t.to ? done(REGIONS[t.to - 1]) || n && n.go.t === 'go' : n && n.go.id === t.id && n.go.t === 'talk')) m.hidden = true; else { const p = t.to ? null : X.people.get(t.id); q = p ? pin(m, p.x, 1.75 * p.f.size + .2, p.z, 34) : pin(m, t.x, 1.7, t.z, 34); move(m, q); }
  // 相談がある人：青い「歌」。次に行く所がないときだけ、いちばん近い人へ矢印を出す
  const box = $('rp-asks'), A = asks().map(p => X.people.get(p.who)), one = q || !A.length ? null : A.slice().sort((b, c) => Math.hypot(b.x - X.me.x, b.z - X.me.z) - Math.hypot(c.x - X.me.x, c.z - X.me.z))[0]; box.hidden = !A.length;
  [...box.children].forEach((e, i) => { const p = A[i]; if (!p || n && n.go.t === 'talk' && n.go.id === p.id) { e.hidden = true; return; } const r = pin(e, p.x, 1.75 * p.f.size + .15, p.z, 34); if (r.off && p !== one) { e.hidden = true; return; } move(e, r); if (r.off) q = r; });
  const d = nearDeed(); if (!d || (n && n.go.id === d.id)) { v.hidden = true; return; } const r = pin(v, d.x, high(d), d.z, 44);
  if (q && q.off && r.off && Math.abs(q.x - r.x) < 76 && Math.abs(q.y - r.y) < 76) { const side = Math.min(r.x, w - r.x) < 50; if (side) r.y = q.y + (r.y >= q.y && q.y < h - 130 || q.y < 220 ? 76 : -76); else r.x = q.x + (r.x >= q.x && q.x < w - 130 || q.x < 130 ? 76 : -76); }   // 2つの矢印が重ならないように
  move(v, r);
}

/* ── はじめる・やめる・次の章へ ── */
function build() { if (X) X.dispose(); X = createScene(cv, { story: REGION, mobile: matchMedia('(pointer: coarse)').matches, reduced: REDUCED, onStep: () => rustle(.05, 900 + Math.random() * 500, .07) }); X.gift.fast(FAST); if (DEBUG) window.RP = dbg(); }
const hideAll = () => ['rp-over', 'rp-song', 'rp-end', 'rp-book', 'rp-pick'].forEach(k => { $(k).hidden = true; });
const nap = ms => new Promise((ok, ng) => setTimeout(() => (playing ? ok() : ng(CANCEL)), ms));
// 章をうつる：画面を暗くしている間に、次の村を作る
async function travel(ch, o = null) {   // o … 百首の結び：{ title 幕の文字, dark 暗い間にすること }
  const from = REGION.id, f = $('rp-fade'), first = ch > 1 ? !G.seen.includes(`p${ch}`) : !begun(1); if (!unlocked(ch)) G.jump.push(ch); setMode('cut'); stopVoice(); $('rp-toast').classList.remove('on'); const r = REGIONS[ch - 1]; f.innerHTML = o ? o.title : `<p>${r.chapter}</p><h2>${r.name}</h2><small>${r.land}</small>`; f.hidden = false; void f.offsetWidth; f.classList.add('on'); play('shou', .3, 5); await nap(700 / FAST);
  G.ch = ch; enter(ch); build(); layout(); X.setHero(G.hero); const back = ch < from && r.exit; X.restore(state(back ? back.in || { x: back.x, z: back.z + 2.6, ry: 0 } : r.start)); hud(); save(); if (o && o.dark) o.dark(); await nap(900 / FAST); f.classList.remove('on'); setTimeout(() => { f.hidden = true; }, 700); if (o) return;
  if (first) await opening(); leave(); await openAsks();
}
const opening = async () => { setMode('cut'); await (REGION.id > 1 ? arrive() : prologue()); G.seen.push(`p${REGION.id}`); };   // その章のはじまりの場面
async function arrive() {   // 第2章からのはじまり（南の入口から）
  const P = REGION.prologue, e = X.people.get('elder'); X.show(e, false); X.act.seat('me', 0, 11.4, Math.PI); X.camera.shot([3, 12, 21], [0, 0, -2], 3); X.camera.cut(); X.camera.shot(...(REGION.id === 5 ? [[-1.5, 15, 20], [-.6, 0, 2.6]] : [[-5, 8, 17], [-3, .4, 0]]), .35); await say(P.slice(0, 2)); closeTalk(); X.camera.shot([1.6, 2.2, 14.2], [-.4, .9, 8], 2); await X.walk('me', 0, 8.4, 2.4); X.me.face = .4; await say(P.slice(2, 3)); closeTalk(); X.act.seat('elder', -1.5, 8.0, .9); X.show(e, true); X.puff(-1.5, 8, 18); X.me.face = -1.3; X.camera.shot(...(tallView() ? [[-.5, 2.2, 15.2], [-.7, .8, 8.2]] : [[.2, 1.8, 13.4], [-.8, .85, 8.2]]), 3); await X.wait(.4); await say(P.slice(3)); X.camera.pad(0);
}
function boot() { document.body.classList.add('game-active'); $('start-section').classList.add('hidden'); sec.classList.remove('hidden'); scrollTo(0, 0); playing = true; paused = false; gv.sync(); audio(); volume(); if (!X || X.id !== REGION.id) build(); layout(); last = performance.now(); requestAnimationFrame(frame); }
// 章のやり直し：その章で進めた分だけを、記録から消す（ほかの章と、行ける章はそのまま）
function redo(s, ch) {
  const r = REGIONS[ch - 1], ids = [...r.people, ...sides(r)].map(p => p.id), less = (k, n) => { s.stats[k] = Math.max(0, s.stats[k] - n); };
  s.jump = REGIONS.map(q => q.id).filter(n => unlocked(n, s)); less('trust', ids.filter(id => s.solved.includes(id)).length); less('wise', r.people.filter(p => (s.clues[p.id] || []).includes(3)).length + (s.seen.includes(r.board.id) ? 1 : 0)); r.deeds.forEach(d => { if (s.deeds.includes(d.id)) less(r.deedText[d.kind][2], 1); });
  s.solved = s.solved.filter(id => !ids.includes(id)); s.hello = s.hello.filter(id => !ids.includes(id)); ids.forEach(id => { delete s.clues[id]; delete s.tries[id]; delete s.stars[id]; }); s.deeds = s.deeds.filter(id => !r.deeds.some(d => d.id === id)); s.rumors = (s.rumors || []).filter(id => !ids.includes(id)); s.seen = s.seen.filter(q => ![`p${ch}`, `a${ch}`, r.board.id].includes(q));
}
// 途中の章から、はじめて旅に出る人へ
const RECAP = [
  ['', JE('むかしむかし、三人の王が、国の大きさと、たからの多さと、りっぱさをくらべ合い、世界は荒れてしまいました。', 'Long, long ago, three kings vied over whose land was largest, whose treasure was greatest, and who was most splendid, and the world fell into ruin.')],
  ['', JE('古い神社で見つけた巻物には、百首の歌の「下の句」だけが書かれていました。', 'In an old shrine, a scroll was found. On it were the lower verses of a hundred poems, and nothing more.')],
  ['', JE('上の句は、人々の心の中に眠っています。歌が完成すれば、失われたものが戻ると、なぞの老人は言いました。', 'The upper verses are asleep in people’s hearts. When the poems are whole, said a mysterious old man, what was lost will return.')],
];
async function recap() { setMode('cut'); X.show(X.people.get('elder'), false); X.act.seat('me', -15, .8, Math.PI); X.camera.shot([2, 11, 19], [-1, 0, -2], 3); X.camera.cut(); X.camera.shot([-8, 7, 15], [-7, .4, -2], .35); await say(RECAP); closeTalk(); }
// cont … 記録の続きから。ch … えらんだ章（0 は、記録にある章）。again … その章を、はじめからやり直す
async function start(cont, ch = 0, again = false) {
  starting = true; const s = cont && loadSave(); if (s && ch) { if (again) redo(s, ch); if (!unlocked(ch, s)) s.jump.push(ch); if (again || s.ch !== ch) s.pos = null; s.ch = ch; } if (X && (!s || again || X.fete)) { X.dispose(); X = null; } enter(s ? s.ch : 1); $('rp-load').textContent = JE('村を用意しています…', 'Preparing the village...'); await new Promise(r => setTimeout(r, 30)); boot(); starting = false; $('rp-load').textContent = ''; closeTalk(); hideAll();
  if (s) { G = s; X.setHero(G.hero); X.restore(state(G.pos || REGION.start)); setMode('walk'); hud(); if (G.ch > 1 ? !G.seen.includes(`p${G.ch}`) : !begun(1)) { await opening(); leave(); } else { toast(JE('<b>旅の続き</b>', '<b>Welcome back</b>'), 1.8); await openAsks(); } return; }
  setMode('pickhero'); X.restore({ solved: [], deeds: [], happy: 0, pos: null }); X.heroes(true); $('rp-pick').hidden = false; let who = 0; const mark = i => { who = i; [0, 1].forEach(k => { X.people.get(`h${k}`).act = k === i ? 'wave' : 'idle'; X.people.get(`h${k}`).mood = k === i ? 'happy' : ''; $(`rp-h${k}`).classList.toggle('on', k === i); }); }; mark(0); $('rp-h0').onclick = () => { mark(0); play('tap', .2); }; $('rp-h1').onclick = () => { mark(1); play('tap', .2); }; $('rp-hgo').onclick = () => free(); await hold(null);
  $('rp-pick').hidden = true; X.heroes(false); G = fresh(who ? 'lion' : 'panda'); X.setHero(G.hero); X.restore({ solved: [], deeds: [], happy: 0, pos: null }); hud(); if (ch > 1) { G.jump = [ch]; await recap(); await travel(ch); } else { await opening(); leave(); } toast(`<b>${matchMedia('(pointer: coarse)').matches ? JE('画面を指でなぞると歩きます', 'Drag a finger on the screen to walk') : JE('矢印キーで歩きます', 'Walk with the arrow keys')}</b>${JE('近くの人や物の名前が出たら、', 'When a name appears nearby, ')}${matchMedia('(pointer: coarse)').matches ? JE('それをタップ', 'tap it') : JE('Enter かクリック', 'press Enter or click it')}`, 6);
}
async function prologue() {
  setMode('cut'); const e = X.people.get('elder'), P = REGION.prologue; X.show(e, false); X.act.seat('me', -15, .8, Math.PI); X.camera.shot([2, 11, 19], [-1, 0, -2], 3); X.camera.cut(); X.camera.shot([-8, 7, 15], [-7, .4, -2], .35); await say(P.slice(0, 2)); closeTalk(); X.camera.shot([-13.2, 2.1, 1.4], [-15, .9, -4.6], 2); await X.walk('me', -15, -4.9, 2.6); await say(P.slice(2, 4)); closeTalk(); X.glitter(-15, -6.1, 40, .7); play('shou', .35, 6); X.act.scroll(false); X.act.seat('elder', -13.5, -5.3, -1.1); X.show(e, true); X.puff(-13.5, -5.3, 18); X.camera.shot([-13.6, 1.8, .2], [-14.3, .85, -5], 3); await X.wait(.5); X.me.face = 1.4; await say(P.slice(4)); X.act.scroll(false); X.camera.pad(0);
}
function stop() {
  if (mode !== 'pickhero' && G && mode === 'walk') save(); playing = false; stopVoice(); const w = wake; wake = null; X.cancel(); if (w) w.ng(CANCEL); closeTalk(); setMode('off'); ['rp-over', 'rp-song', 'rp-end', 'rp-book', 'rp-pick', 'rp-fly', 'rp-act', 'rp-mark', 'rp-help', 'rp-asks', 'rp-fade'].forEach(k => { $(k).hidden = true; }); pick = null; $('rp-toast').classList.remove('on'); if (X.people.get('h0')) X.heroes(false); if (wind) wind.gain.value = 0;
  document.body.classList.remove('game-active'); sec.classList.add('hidden'); $('start-section').classList.remove('hidden'); title(); cloud.title();
}
function title() { const s = loadSave(), c = $('rp-continue'); c.hidden = !s; if (s) $('rp-record').innerHTML = JE(`前の旅：${hero(s.hero)}　${REGIONS[s.ch - 1].chapter}　つないだ歌 <b>${s.solved.length}</b>首${all100(s) ? '　<b>百首の旅人</b>' : ''}`, `Your journey: ${hero(s.hero)}, ${REGIONS[s.ch - 1].chapter}, <b>${s.solved.length}</b> ${s.solved.length === 1 ? 'poem' : 'poems'}`); $('rp-record').hidden = !s; $('rp-new').textContent = s ? JE('はじめから', 'Start over') : JE('旅に出る', 'Set out'); $('rp-new').classList.toggle('second', !!s); chapters(s); }
let starting = false; const cloud = cloudSave({ key: KEY, field: 'rpg', box: $('rp-cloud'), lang: JE('ja', 'en'), busy: () => playing || starting, notice: t => toast(t, 5), applied: () => { if (X) { X.dispose(); X = null; } title(); }, about: s => (s && REGIONS[s.ch - 1] && Array.isArray(s.solved) ? JE(`${hero(s.hero)}　${REGIONS[s.ch - 1].chapter}　つないだ歌 ${s.solved.length}首`, `${hero(s.hero)}, ${REGIONS[s.ch - 1].chapter}, ${count(s.solved.length, 'poem')}`) : '') });
/* ── 章をえらぶ・歌を先に読む ── */
const songsOf = ch => [REGIONS[ch - 1].people, sides(REGIONS[ch - 1])].map(L => L.map(p => p.uta).sort((a, b) => a - b)), begin = (ch, again = false) => { closeReader(); start(!!loadSave(), ch, again).catch(trap); };
function chapters(s) {
  const b = $('rp-chapters'); b.innerHTML = ''; REGIONS.forEach(r => {
    const n = s ? [...r.people, ...sides(r)].filter(p => s.solved.includes(p.id)).length : 0, on = s && begun(r.id, s), li = el('li', '', `<div class="nm"><b>${r.chapter}</b><strong>${r.name}</strong>${on ? `<em>${JE(`歌 ${n}／20首`, `${n} / 20 poems`)}</em>` : ''}</div><p>${WORLD[r.id - 1].text}</p><div class="bt"></div>`), bt = li.lastElementChild, put = (cls, name, f) => { const q = el('button', cls, name); q.type = 'button'; q.disabled = !SONGS; q.setAttribute('aria-label', `${r.chapter} ${r.name}${JE('：', ': ')}${name}`); q.addEventListener('click', () => f(q)); bt.append(q); };
    put('go', on ? JE('この章から', 'Go to this chapter') : JE('この章から始める', 'Start from here'), () => begin(r.id)); put('', JE('歌を読む', 'Read the poems'), () => reader(r.id));
    if (on) put('again', JE('この章をやり直す', 'Redo this chapter'), q => { if (q.dataset.sure) { begin(r.id, true); return; } q.dataset.sure = 1; q.textContent = JE('この章の記録を消して、やり直す', 'Erase this chapter’s record and redo it'); q.classList.add('sure'); setTimeout(() => { if (q.isConnected) { delete q.dataset.sure; q.textContent = JE('この章をやり直す', 'Redo this chapter'); q.classList.remove('sure'); } }, 5000); });
    b.append(li);
  });
}
let readBack = null; const reading = () => !$('rp-read').hidden;
function reader(ch) {   // その章の20首を、歌番号の順に。だれの歌かは、ここでは言わない
  const r = REGIONS[ch - 1], o = $('rp-read'), b = $('rp-read-body'), T = [JE('物語に出てくる5首', 'The 5 poems of the main tale'), JE('「百首の旅」に出てくる15首', 'The 15 poems of the Hundred-Poem Journey')]; if (o.hidden) readBack = document.activeElement; $('rp-read-t').innerHTML = `<small>${named(r)}</small>${JE('この章の歌', 'Poems of this chapter')}`; b.innerHTML = JE('<p class="tip">歌は、番号の順にならんでいます。だれの心に眠っている歌かは、旅でたしかめよう。</p>', '<p class="tip">The poems are in number order. Whose heart is each one sleeping in? You will find out on your journey.</p>');
  songsOf(ch).forEach((L, i) => { b.append(el('h3', '', T[i])); L.forEach(n => {
    const s = SONGS[n], d = el('article', '', `<div class="top"><div class="tx"><p class="hd"><b>${n}</b><span>${s.nameR}</span></p><p class="up" lang="ja">${s.up}</p><p class="low" lang="ja">${s.low}</p>${EN ? `<p class="ro">${s.roma}</p><p class="gi">${s.gist}</p>` : ''}</div><div class="karuta_card ff-card">${face(n)}</div></div><h4>${JE('歌の意味', 'In English')}</h4><p>${s.modern}</p><details><summary>${JE('本当のお話', 'The true story')}</summary><p>${NOTES[n]}</p></details><p class="bt"><button type="button" class="rp-mini">♪ ${JE('歌を聞く', 'Listen')}</button><a href="${page1(n)}" target="_blank" rel="noopener">${JE('くわしい解説のページ', 'More about this poem')}</a></p>`), q = d.querySelector('button');
    q.addEventListener('click', () => { if (q.classList.contains('on')) { stopVoice(); return; } audio(); if (opt.vol === 'off') { opt.vol = opt.back || 'mid'; volume(); } const set = v => { q.classList.toggle('on', v); q.textContent = v ? JE('■ とめる', '■ Stop') : JE('♪ 歌を聞く', '♪ Listen'); }; stopVoice(); set(true); readWhole(n, () => set(false)); }); b.append(d);
  }); });
  const go = $('rp-read-go'), sv = loadSave(); go.hidden = playing; go.textContent = sv && begun(ch, sv) ? JE('この章から', 'Go to this chapter') : JE('この章から始める', 'Start from here'); go.onclick = () => begin(ch);
  o.hidden = false; document.body.classList.add('rp-reading'); $('start-section').inert = sec.inert = true; b.scrollTop = 0; window.FudaFace.fit(b); $('rp-read-x').focus({ preventScroll: true });
}
function closeReader() { if (!reading()) return; $('rp-read').hidden = true; document.body.classList.remove('rp-reading'); $('start-section').inert = sec.inert = false; stopVoice(); if (readBack && readBack.isConnected) readBack.focus({ preventScroll: true }); readBack = null; }
$('rp-read-x').addEventListener('click', closeReader); $('rp-read').addEventListener('click', e => { if (e.target === $('rp-read')) closeReader(); }); addEventListener('keydown', e => { if (reading() && e.code === 'Escape') { e.stopImmediatePropagation(); closeReader(); } }, true); addEventListener('resize', () => { if (reading()) window.FudaFace.fit($('rp-read-body')); });
$('rp-continue').addEventListener('click', () => start(true).catch(trap)); $('rp-new').addEventListener('click', () => { if (loadSave() && !$('rp-new').dataset.sure) { $('rp-new').dataset.sure = 1; $('rp-new').textContent = JE('前の旅を消して、はじめから', 'Erase the old journey and start over'); setTimeout(() => { delete $('rp-new').dataset.sure; if (!playing) title(); }, 5000); return; } delete $('rp-new').dataset.sure; start(false).catch(trap); });
let built = 0; const dbg = () => ({ get X() { return X; }, travel: n => travel(n).catch(trap), get G() { return G; }, get mode() { return mode; }, finale: () => finale().catch(trap), grand: () => grand().catch(trap), get ALL() { return ALL; }, spots, get wake() { return !!wake; }, press: () => wake && wake.press && wake.press(), free, talk: id => talk(id).catch(trap), after: async id => { const p = person(id), a = X.people.get(who(p)); setMode('cut'); X.act.seat('me', a.x - 1.3, a.z + .5, 1.2); await X.meet(who(p)); G.solved.push(id); await (p.who ? askDone(p, a) : SCENES[id](p, a).then(() => leave())); }, look: id => look(person(id)).catch(trap), help: id => help(REGION.deeds.find(d => d.id === id)).catch(trap), openBook, closeBook, reader, marks, deedAt: id => REGION.deeds.find(d => d.id === id), asks, SIDE, get PEOPLE() { return PEOPLE; }, get REGION() { return REGION; }, SONGS, spots, sheet, load(g) { const w = wake; wake = null; X.cancel(); if (w) w.ng(CANCEL); $('rp-pick').hidden = true; if (X.people.get('h0')) X.heroes(false); closeTalk(); G = Object.assign(fresh(g.hero || 'panda'), g); enter(G.ch); if (X.id !== G.ch || g.solved && got() < built) { build(); layout(); } built = got(); X.setHero(G.hero); X.restore(state(G.pos)); setMode('walk'); hud(); } });

title();
Promise.all([loadSongs(), document.fonts ? Promise.race([document.fonts.load('40px "Kaisei HarunoUmi"', '宿関征服王富八重葎ごはん戦はやめたみなで分けよう虚栄いつも話そ').catch(() => {}), new Promise(r => setTimeout(r, 4000))]) : null, cloud.settled()]).then(() => { cloud.load(); $('rp-new').disabled = $('rp-continue').disabled = false; $('rp-load').textContent = ''; chapters(loadSave()); }).catch(() => { $('rp-load').textContent = JE('歌を読み込めませんでした。ページを開き直してください。', 'The poems could not be loaded. Please reload the page.'); });
