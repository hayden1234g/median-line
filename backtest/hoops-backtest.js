// Backtest and tune the dynasty hoops model (hoops-model.js) on past NBA seasons.
//
//   node backtest/hoops-backtest.js            score the current settings, then search for better ones
//   node backtest/hoops-backtest.js --score    score only
//
// How: stand at the end of each past season, build the board the way the page would have then
// (that season and the two before it), and compare each player's projected value for the next three
// seasons with what he actually gave (value above a 12-team replacement player x games share;
// zero if he got hurt, fell out of the league or retired). The search tries settings on the older
// seasons and checks them on the newest ones it never saw, so a "better" number has to hold up.
//
// Data: Sleeper's free NBA stats, 2015-16 on, fetched once into backtest/.cache (not in git).
const fs = require("fs"), path = require("path");
const M = require("../hoops-model.js");

const CACHE = path.join(__dirname, ".cache");
const FIRST = 2015, LAST = 2025;              // finished seasons with stats (2025 = 2025-26)
const TRAIN = [2017, 2018, 2019, 2020, 2021]; // origins the search fits on
const TEST = [2022, 2023, 2024];              // origins it's checked on (fewer seasons ahead to compare)
const HORIZON = 3;

async function fetchJson(url, file) {
  const f = path.join(CACHE, file);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  fs.mkdirSync(CACHE, { recursive: true });
  for (let k = 0; k < 4; k++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${r.status} for ${url}`);
      const j = await r.json();
      fs.writeFileSync(f, JSON.stringify(j));
      await new Promise(res => setTimeout(res, 500));   // be gentle with Sleeper
      return j;
    } catch (e) { if (k === 3) throw e; await new Promise(res => setTimeout(res, 2000 * (k + 1))); }
  }
}

async function load() {
  const all = await fetchJson("https://api.sleeper.app/v1/players/nba", "players.json");
  // Everyone with a birth date, retired players included, so washouts count as real outcomes.
  const players = new Map(Object.entries(all).filter(([, p]) => p && p.birth_date)
    .map(([id, p]) => [id, { name: p.full_name, team: p.team, pos: p.fantasy_positions || [], birth: p.birth_date }]));
  const stats = {};
  for (let y = FIRST; y <= LAST; y++) stats[y] = await fetchJson(`https://api.sleeper.app/v1/stats/nba/regular/${y}`, `stats-${y}.json`);
  return { players, stats };
}

// One origin: projections made after season Y against what seasons Y+1.. actually gave.
function origin(D, Y, fmt, params) {
  const seasons = [Y, Y - 1, Y - 2].map(y => ({ season: y, stats: D.stats[y] }));
  const B = M.buildBoard(D.players, seasons, { fmt, teams: 12, params, start: Y + 1 });
  const pred = new Map(B.board.map(r => [r.id, r]));
  // Everyone the model saw: any player with a line in the three input seasons.
  const seen = new Set(seasons.flatMap(s => [...M.scoreSeason(s.stats, { fmt, teams: 12 }).lines.keys()]).filter(id => D.players.has(id)));
  const years = [];
  for (let t = 0; t < HORIZON && Y + 1 + t <= LAST; t++) years.push(M.seasonValues(D.stats[Y + 1 + t], { fmt, teams: 12 }));
  return { seen, pred, years };
}

// Scores, lower error is better:
//   err   = weighted squared miss / weighted squared actual (0 = perfect, 1 = no better than guessing 0).
//           Later seasons weigh 0.8 per year like the page's discount.
//   rho   = rank correlation between projected and actual 3-season value among the top 150 of either.
//   hit50 = of the model's top 50, how many were top 50 in actual 3-season value.
function score(D, origins, fmt, params) {
  let se = 0, ss = 0;
  const rhos = [], hits = [];
  for (const Y of origins) {
    const o = origin(D, Y, fmt, params);
    const disc = t => 0.8 ** t, P = [], A = [];
    for (const id of o.seen) {
      const r = o.pred.get(id);
      let pv = 0, av = 0;
      o.years.forEach((vals, t) => {
        const p = r ? r.path[t] || 0 : 0, a = vals.get(id) || 0;
        se += disc(t) * (p - a) ** 2; ss += disc(t) * a * a;
        pv += disc(t) * p; av += disc(t) * a;
      });
      P.push([id, pv]); A.push([id, av]);
    }
    const rank = arr => new Map([...arr].sort((a, b) => b[1] - a[1]).map(([id], i) => [id, i]));
    const rp = rank(P), ra = rank(A);
    const ids = [...o.seen].filter(id => rp.get(id) < 150 || ra.get(id) < 150);
    rhos.push(spearman(ids.map(id => rp.get(id)), ids.map(id => ra.get(id))));
    hits.push([...o.seen].filter(id => rp.get(id) < 50 && ra.get(id) < 50).length);
  }
  return { err: se / ss, rho: mean(rhos), hit50: mean(hits) };
}
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
function spearman(x, y) {
  const r = a => { const o = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]), out = []; o.forEach(([, i], k) => { out[i] = k; }); return out; };
  const a = r(x), b = r(y), n = a.length, ma = mean(a), mb = mean(b);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return num / Math.sqrt(da * db);
}

// The search: nudge one setting at a time, keep any change that lowers the training error, repeat
// with smaller nudges. Bounds keep it from wandering somewhere silly.
const SPACE = {
  r1: [0, 1.2], r2: [0, 1], fullGames: [20, 82], shrink: [0, 1], availW: [0, 1], availTypical: [0.5, 1],
  peak: [23, 30], up: [0, 0.08], down: [0, 0.06], accel: [0, 0.02], stayK: [0, 0.15]
};
const toParams = v => ({ ...v, recency: [1, v.r1, v.r2] });
function fit(D, fmt, start) {
  let v = { ...start, r1: start.recency[1], r2: start.recency[2] };
  let best = score(D, TRAIN, fmt, toParams(v)).err;
  for (const step of [0.4, 0.2, 0.1, 0.05]) {
    for (let round = 0; round < 3; round++) {
      let moved = false;
      for (const [k, [lo, hi]] of Object.entries(SPACE)) {
        for (const dir of [1, -1]) {
          const span = hi - lo, nv = Math.min(hi, Math.max(lo, v[k] + dir * step * span * 0.25));
          if (nv === v[k]) continue;
          const tryV = { ...v, [k]: nv }, e = score(D, TRAIN, fmt, toParams(tryV)).err;
          if (e < best - 1e-5) { best = e; v = tryV; moved = true; }
        }
      }
      if (!moved) break;
    }
  }
  const { r1, r2, ...rest } = v;
  return { ...rest, recency: [1, +r1.toFixed(3), +r2.toFixed(3)] };
}

const fmt3 = s => `error ${s.err.toFixed(3)} · rank corr ${s.rho.toFixed(3)} · top-50 hits ${s.hit50.toFixed(1)}`;
const round = p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Array.isArray(v) ? v : +(+v).toFixed(4)]));

(async () => {
  const D = await load();
  const scoreOnly = process.argv.includes("--score");
  const out = {};
  for (const fmt of ["cat9", "pts"]) {
    const guess = M.GUESS, cur = M.paramsFor(fmt);
    console.log(`\n== ${fmt === "cat9" ? "9-cat" : "Points (default weights)"}`);
    // Floor to beat: last season's value repeated, no aging, no retirement.
    const naive = { ...guess, recency: [1, 0, 0], shrink: 1, availW: 1, up: 0, down: 0, accel: 0, stayK: 0 };
    console.log(`naive (last season) train ${fmt3(score(D, TRAIN, fmt, naive))}`);
    console.log(`                    test  ${fmt3(score(D, TEST, fmt, naive))}`);
    console.log(`hand-picked guess   train ${fmt3(score(D, TRAIN, fmt, guess))}`);
    console.log(`                    test  ${fmt3(score(D, TEST, fmt, guess))}`);
    if (M.FITTED) {
      console.log(`current settings    train ${fmt3(score(D, TRAIN, fmt, cur))}`);
      console.log(`                    test  ${fmt3(score(D, TEST, fmt, cur))}`);
    }
    if (scoreOnly) continue;
    const f = fit(D, fmt, guess);
    console.log(`fitted on train     train ${fmt3(score(D, TRAIN, fmt, f))}`);
    console.log(`                    test  ${fmt3(score(D, TEST, fmt, f))}`);
    const g = M.growOf(f), st = M.stayOf(f);
    console.log("fitted:", JSON.stringify(round(f)));
    console.log("age curve (yearly change):", [20, 22, 24, 26, 28, 30, 32, 34].map(a => `${a}: ${((g(a) - 1) * 100).toFixed(0)}%`).join("  "));
    console.log("still playing next year:", [33, 34, 35, 36, 37].map(a => `${a}: ${(st(a) * 100).toFixed(0)}%`).join("  "));
    out[fmt] = round(f);
  }
  if (!scoreOnly) console.log("\nFITTED =", JSON.stringify(out));
})();
