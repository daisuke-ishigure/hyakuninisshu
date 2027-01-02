/* 百人一首パズル：文字スライドの計算（画面にはさわらない）。at[マス] … そのマスにあるコマの番号、-1 は空き。want[マス]・have[コマ] … 文字。
   空きマスを、つながったマスへ動かすだけで崩すので、できる並びは必ず解ける。同じ文字のコマは、どちらでもよい。 */
export const neighbors = (c, N) => { const r = Math.floor(c / N), x = c % N, o = []; if (r > 0) o.push(c - N); if (r < N - 1) o.push(c + N); if (x > 0) o.push(c - 1); if (x < N - 1) o.push(c + 1); return o; };
export const slide = (at, to) => { const b = at.indexOf(-1); at[b] = at[to]; at[to] = -1; };   // 空きの隣 to のコマを、空きへ動かす
// そろえていく順：上の段から1文字ずつ（右はしは2文字いっしょ）、最後の2段は左の列から上下2文字ずつ、残りの4マス
function groupsOf(N) {
  const groups = []; for (let r = 0; r < N - 2; r++) { for (let x = 0; x < N - 2; x++) groups.push([r * N + x]); groups.push([r * N + N - 2, r * N + N - 1]); }
  for (let x = 0; x < N - 2; x++) groups.push([(N - 2) * N + x, (N - 1) * N + x]); groups.push([(N - 2) * N + N - 2, (N - 2) * N + N - 1, (N - 1) * N + N - 2]); return groups;
}
export const isSolved = (at, want, have) => at.every((t, c) => c === at.length - 1 ? t === -1 : t >= 0 && have[t] === want[c]);
export function scramble(N, want, have, steps) {
  for (;;) {
    const at = [...want.keys()]; at[at.length - 1] = -1; let prev = -1, b = at.length - 1;
    for (let i = 0; i < steps; i++) { const o = neighbors(b, N).filter(c => c !== prev), to = o[Math.floor(Math.random() * o.length)]; slide(at, to); prev = b; b = to; }
    if (at.filter((t, c) => t >= 0 && have[t] === want[c]).length <= at.length / 3) return at;   // はじめからそろいすぎているものは、やり直す
  }
}
/* コマごとの行き先。同じ文字が2つ以上あるときは、もう正しい所にあるコマはそのまま。偶奇が合わない（そのままでは解けない）ときは、同じ文字の2つの行き先を入れかえる。
   frozen … もう動かさないマスの数（上から）。解ける割り当てがないときは null */
export function targets(at, want, have, N, frozen = 0) {
  const L = at.length, goal = Array(L).fill(-1), used = new Set(); at.forEach((t, c) => { if (t >= 0 && c < L - 1 && have[t] === want[c]) { goal[t] = c; used.add(c); } });
  at.forEach((t) => { if (t < 0 || goal[t] >= 0) return; const c = want.findIndex((w, i) => i < L - 1 && !used.has(i) && w === have[t]); goal[t] = c; used.add(c); });
  const perm = at.map(t => (t < 0 ? L - 1 : goal[t])), seen = Array(L).fill(false); let odd = 0; for (let i = 0; i < L; i++) { let k = i, n = 0; while (!seen[k]) { seen[k] = true; k = perm[k]; n++; } if (n) odd ^= (n - 1) & 1; }
  const b = at.indexOf(-1), dist = (N - 1 - Math.floor(b / N)) + (N - 1 - b % N); if (odd === (dist & 1)) return goal;
  const pos = t => at.indexOf(t), rank = c => { const r = Math.floor(c / N); return r < N - 2 ? c : (N - 2) * N + (c % N) * 2 + (r - N + 2); };   // そろえていく順
  let best = null; for (let i = 0; i < L - 1; i++) for (let j = i + 1; j < L - 1; j++) if (have[i] === have[j] && pos(i) >= frozen && pos(j) >= frozen) { const v = Math.min(...[i, j].map(t => (goal[t] === pos(t) ? rank(goal[t]) : 999))); if (!best || v > best[0]) best = [v, i, j]; }   // もうそろっている前のほうのコマは、なるべくくずさない（くずすと、ヒントが行ったり来たりする）
  if (!best) return null; [goal[best[1]], goal[best[2]]] = [goal[best[2]], goal[best[1]]]; return goal;
}
// 上の段から、そろって固定してよい段の数（残りが必ず解けるときだけ）
export function frozenRows(at, want, have, N) {
  let rows = 0; while (rows < N - 2) { let ok = true; for (let c = rows * N; c < (rows + 1) * N; c++) if (at[c] < 0 || have[at[c]] !== want[c]) ok = false; if (!ok) break; rows++; }
  while (rows && !targets(at, want, have, N, rows * N)) rows--; return rows;
}
/* 次にそろえる所。{ cells マス, tiles そこへ入るコマ, kind one（1文字）・row（段の右はしの2文字）・col（最後の2段の上下）・last（右下の4マス） }。そろっていれば null */
export function nextGroup(at, want, have, N, frozen = 0) {
  const goal = targets(at, want, have, N, frozen); if (!goal) return null; const byGoal = []; goal.forEach((c, t) => { byGoal[c] = t; });
  for (const g of groupsOf(N)) { const last = g.length === 3, tiles = g.map(c => byGoal[c]); if (g.every((c, i) => at[c] === tiles[i]) && (!last || at[at.length - 1] === -1)) continue; return { cells: g, tiles, kind: last ? 'last' : g.length === 1 ? 'one' : g[1] === g[0] + 1 ? 'row' : 'col' }; }
  return null;
}
/* 次の1文字（段の終わりは2文字）をそろえる手順。返り値は、押すマスの列。そろっていれば [] */
export function nextSteps(at, want, have, N, frozen = 0) {
  const goal = targets(at, want, have, N, frozen); if (!goal) return []; const byGoal = []; goal.forEach((c, t) => { byGoal[c] = t; }); const groups = groupsOf(N);
  const fixed = new Set();
  for (const g of groups) {
    const want2 = g.map(c => byGoal[c]), now = want2.map(t => at.indexOf(t)), last = g.length === 3; if (now.every((p, i) => p === g[i]) && (!last || at[at.length - 1] === -1)) { g.forEach(c => fixed.add(c)); continue; }
    const key = s => s.reduce((a, v) => a * 32 + v, 0), from = new Map(), start = [at.indexOf(-1), ...now]; from.set(key(start), null); let q = [start];
    while (q.length) { const nq = []; for (const s of q) { if (g.every((c, i) => s[i + 1] === c) && (!last || s[0] === at.length - 1)) { const path = []; let k = key(s); while (from.get(k)) { const [pk, to] = from.get(k); path.unshift(to); k = pk; } return path; } for (const to of neighbors(s[0], N)) { if (fixed.has(to)) continue; const t = s.map((v, i) => (i && v === to ? s[0] : v)); t[0] = to; const k = key(t); if (!from.has(k)) { from.set(k, [key(s), to]); nq.push(t); } } } q = nq; }
    return [];
  }
  return [];
}
