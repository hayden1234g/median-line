// Dynasty basketball value model, used by hoops.html. Pure: no page, no network, so it runs in Node too.
//
// Input: Sleeper's NBA player list and season stat totals for the last three seasons.
// For each season, each player gets a per-game score (9-cat z-scores, or fantasy points with
// your weights) and a value above replacement. Those blend into a current level (newer seasons
// and more games count more), which then ages forward five seasons on a rough NBA age curve and
// is summed with a discount, so youth counts but next year counts most. It's our own model, not a
// market price: line it up against a market list with the paste box on the page.
(function (root) {
  const CATS = ["fg", "ft", "tpm", "pts", "reb", "ast", "stl", "blk", "to"];
  const CAT_LABEL = { fg: "FG%", ft: "FT%", tpm: "3PM", pts: "PTS", reb: "REB", ast: "AST", stl: "STL", blk: "BLK", to: "TO" };
  // Points scoring. ESPN-style default; change it on the page once your league's scoring is known.
  const PTS_FIELDS = ["pts", "tpm", "fgm", "fga", "ftm", "fta", "reb", "ast", "stl", "blk", "to", "dd", "td"];
  const PTS_LABEL = { pts: "Point", tpm: "3PM", fgm: "FGM", fga: "FGA", ftm: "FTM", fta: "FTA", reb: "Rebound", ast: "Assist", stl: "Steal", blk: "Block", to: "Turnover", dd: "Double-double", td: "Triple-double" };
  const PTS_DEFAULT = { pts: 1, tpm: 1, fgm: 2, fga: -1, ftm: 1, fta: -1, reb: 1, ast: 2, stl: 4, blk: 4, to: -2, dd: 0, td: 0 };

  // Every tunable number in one place. backtest/hoops-backtest.js tests settings against past
  // seasons and prints the set that predicted best; FITTED holds that set, GUESS the hand-picked first try.
  const GUESS = {
    recency: [1, 0.6, 0.3],   // this season, last season, two ago (before games played)
    fullGames: 60,            // a season counts fully once he's played this many games
    shrink: 0.4,              // few games: level x min(1, shrink + seasons' worth of games)
    availW: 0.5, availTypical: 0.8,   // availability: this much his own games share, the rest a typical 80%
    // Yearly change in level by age that season: grows by `up` per year below `peak`, then falls by
    // `down` per year past it plus `accel` x years squared.
    peak: 26.5, up: 0.025, down: 0.0058, accel: 0.0024,
    stayK: 0.035,             // retirement risk past 32: chance gone = stayK x (age - 32)^1.5
    years: 5, discount: 0.8   // seasons projected and the weight each later one keeps (a preference, not fitted)
  };
  // From `node backtest/hoops-backtest.js` (fit on projections made after 2016-17 through 2020-21,
  // checked on 2021-22 through 2023-24). Rerun it after changing the model and paste its FITTED line here.
  const FITTED = {"cat9":{"recency":[1,0.315,0.062],"fullGames":53.8,"shrink":0.45,"availW":0.175,"availTypical":0.6062,"peak":25.8,"up":0.061,"down":0.0178,"accel":0,"stayK":0,"years":5,"discount":0.8},"pts":{"recency":[1,0.255,0.013],"fullGames":49.15,"shrink":0.55,"availW":0.4625,"availTypical":0.625,"peak":25.275,"up":0.055,"down":0.0193,"accel":0,"stayK":0,"years":5,"discount":0.8}};
  const paramsFor = fmt => ({ ...GUESS, ...((FITTED && FITTED[fmt]) || {}) });
  const growOf = P => age => {
    const a = Math.max(19, Math.min(age, 36));
    return a < P.peak ? 1 + P.up * (P.peak - a) : Math.max(0.5, 1 - P.down * (a - P.peak) - P.accel * (a - P.peak) ** 2);
  };
  const stayOf = P => age => age <= 32 ? 1 : Math.max(0.2, 1 - P.stayK * (age - 32) ** 1.5);

  const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
  const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))) || 1; };

  // Per-game lines for one season. Players need a few games and real minutes to count.
  function perGame(stats) {
    const out = new Map();
    for (const [id, s] of Object.entries(stats || {})) {
      if (!/^\d+$/.test(id)) continue;   // Sleeper's feed also has TEAM_XXX rows
      const gp = s.gp || 0;
      if (gp < 3 || (s.sp || 0) / gp < 6 * 60) continue;
      const g = k => (s[k] || 0) / gp;
      out.set(id, { gp, min: (s.sp || 0) / gp / 60, pts: g("pts"), reb: g("reb"), ast: g("ast"), stl: g("stl"), blk: g("blk"), to: g("to"), tpm: g("tpm"),
        fgm: g("fgm"), fga: g("fga"), ftm: g("ftm"), fta: g("fta"), dd: g("dd"), td: g("td") });
    }
    return out;
  }

  // 9-cat: z-scores against the top `pool` players (picked by minutes, then again by total z).
  // FG% and FT% count by volume: (his % - pool %) x attempts.
  function catScores(lines, pool) {
    let ids = [...lines.keys()].sort((a, b) => lines.get(b).min - lines.get(a).min).slice(0, pool);
    let score;
    for (let pass = 0; pass < 2; pass++) {
      const L = ids.map(id => lines.get(id));
      const fgp = L.reduce((s, l) => s + l.fgm, 0) / L.reduce((s, l) => s + l.fga, 0);
      const ftp = L.reduce((s, l) => s + l.ftm, 0) / L.reduce((s, l) => s + l.fta, 0);
      const raw = l => ({ fg: l.fgm - fgp * l.fga, ft: l.ftm - ftp * l.fta, tpm: l.tpm, pts: l.pts, reb: l.reb, ast: l.ast, stl: l.stl, blk: l.blk, to: -l.to });
      const R = L.map(raw), m = {}, d = {};
      for (const c of CATS) { const a = R.map(r => r[c]); m[c] = mean(a); d[c] = sd(a); }
      score = new Map([...lines].map(([id, l]) => {
        const r = raw(l), z = {};
        let t = 0;
        for (const c of CATS) { z[c] = (r[c] - m[c]) / d[c]; t += z[c]; }
        return [id, { s: t, z }];
      }));
      ids = [...score.keys()].sort((a, b) => score.get(b).s - score.get(a).s).slice(0, pool);
    }
    return score;
  }
  function ptsScores(lines, w) {
    return new Map([...lines].map(([id, l]) => [id, { s: PTS_FIELDS.reduce((t, k) => t + (w[k] || 0) * (l[k] || 0), 0) }]));
  }

  function ageOn(p, season, month = 10) {
    if (p.birth) {
      const [y, m, d] = p.birth.split("-").map(Number);
      return season - y + ((month - m) + (1 - d) / 31) / 12;
    }
    return p.age != null ? p.age + (season - p.ageSeason) : 26;
  }

  // players: Map(id -> { name, team, pos: [..], birth, age, ageSeason, exp, inj })
  // seasons: [{ season, stats }] newest first, newest = the one being played now.
  // opts: { fmt: "cat9" | "pts", teams, ptsW, start }. start is the first season projected; it's the
  // newest season with stats unless that one hasn't tipped off (then the page passes the new one).
  // Games each team played in a season: the feed's team rows while it's being played; for a
  // finished one the most any player played, capped at 82 (team rows are off in some old seasons,
  // and 2019-20 and 2020-21 were short).
  function seasonGames(stats, current) {
    const team = Object.entries(stats || {}).filter(([id, s]) => /^TEAM_/.test(id) && s.gp).map(([, s]) => s.gp);
    const tm = team.length ? mean(team) : 0;
    if (current && tm) return tm;
    const most = Math.max(0, ...Object.entries(stats || {}).filter(([id]) => /^\d+$/.test(id)).map(([, s]) => s.gp || 0));
    return Math.max(1, Math.min(82, Math.max(tm, most)));
  }

  // One season scored: per-game score for everyone, plus the replacement and deep-bench lines.
  const scored = new WeakMap();   // stats object -> settings -> result; the backtest calls this a lot
  function scoreSeason(stats, opts = {}, current = false) {
    const memo = stats && typeof stats === "object" ? (scored.get(stats) || scored.set(stats, new Map()).get(stats)) : null;
    const mk = `${opts.fmt}|${opts.teams}|${opts.fmt === "pts" ? JSON.stringify(opts.ptsW || {}) : ""}|${current}`;
    if (memo?.has(mk)) return memo.get(mk);
    const r = scoreSeasonRaw(stats, opts, current);
    memo?.set(mk, r);
    return r;
  }
  function scoreSeasonRaw(stats, opts, current) {
    const fmt = opts.fmt === "pts" ? "pts" : "cat9", teams = opts.teams || 12, w = { ...PTS_DEFAULT, ...(opts.ptsW || {}) };
    const lines = perGame(stats);
    const sc = fmt === "pts" ? ptsScores(lines, w) : catScores(lines, teams * 13);
    const sorted = [...sc.values()].map(v => v.s).sort((a, b) => b - a);
    const at = r => sorted[Math.min(r, sorted.length - 1)] ?? 0;
    return { lines, sc, repl: at(teams * 13), floor: at(teams * 25), games: seasonGames(stats, current) };
  }
  // What a season was actually worth to each player: score above replacement x share of games played.
  function seasonValues(stats, opts = {}) {
    const S = scoreSeason(stats, opts);
    return new Map([...S.sc].map(([id, v]) => [id, Math.max(0, v.s - S.repl) * Math.min(1, S.lines.get(id).gp / S.games)]));
  }

  function buildBoard(players, seasons, opts = {}) {
    const fmt = opts.fmt === "pts" ? "pts" : "cat9", teams = opts.teams || 12;
    const P = { ...paramsFor(fmt), ...(opts.params || {}) }, grow = growOf(P), stay = stayOf(P), RECENCY = P.recency;
    const cur = opts.start || seasons[0].season;
    const per = seasons.map((s, k) => scoreSeason(s.stats, opts, k === 0 && cur === s.season));
    const teamGames = per[0].games;
    // One scale for every season: points are already one unit; z-scores are each season's own,
    // so a season's numbers are read as distance above its own floor.
    const out = [];
    for (const [id, p] of players) {
      let wsum = 0, lvl = 0, avail = 0, aw = 0, z = null, zw = 0;
      per.forEach((S, k) => {
        const l = S.lines.get(id), v = S.sc.get(id);
        if (!l || !v) return;
        const wt = RECENCY[k] * Math.min(l.gp, P.fullGames) / P.fullGames;
        lvl += wt * (v.s - S.floor); wsum += wt;
        const a = Math.min(1, l.gp / S.games);
        avail += RECENCY[k] * a; aw += RECENCY[k];
        if (v.z) { z = z || Object.fromEntries(CATS.map(c => [c, 0])); for (const c of CATS) z[c] += wt * v.z[c]; zw += wt; }
      });
      if (!wsum) continue;
      // Few games: pull toward the floor a little so a hot 6-game start doesn't top the board.
      const n = wsum / RECENCY[0];
      lvl = (lvl / wsum) * Math.min(1, P.shrink + n);
      const repl = per[0].repl - per[0].floor;
      // Availability: games played share, nudged toward a typical 80% so one lost season isn't fatal.
      const av = P.availW * (avail / aw) + (1 - P.availW) * P.availTypical;
      // Above replacement is what counts; a sliver of "above the deep-bench floor" keeps the
      // stash-level tail in a sensible order instead of a pile of zeros.
      let L = Math.max(lvl, 0), dyn = 0, deep = 0, now = 0, still = 1;
      const path = [];
      for (let t = 0; t < P.years; t++) {
        if (t > 0) { L *= grow(ageOn(p, cur + t - 1)); still *= stay(ageOn(p, cur + t)); }
        const v = Math.max(0, L - repl) * av * still;
        path.push(v);
        dyn += v * P.discount ** t;
        deep += L * av * still * P.discount ** t;
        if (!t) now = v;
      }
      if (zw) for (const c of CATS) z[c] /= zw;
      out.push({ id, name: p.name, team: p.team, pos: p.pos, age: p.birth ? (Date.now() - Date.parse(p.birth)) / 31557600000 : ageOn(p, cur), exp: p.exp, inj: p.inj, raw: dyn + 0.04 * deep, now, path, z,
        lvl: lvl + per[0].floor, gp: per[0].lines.get(id)?.gp || 0 });
    }
    out.sort((a, b) => b.raw - a.raw);
    const top = out[0]?.raw || 1;
    const board = out.filter(r => r.raw > 0).map(r => ({ ...r, value: Math.max(1, Math.round(10000 * r.raw / top)) }));
    return { fmt, teams, season: cur, teamGames, board };
  }

  // Slim Sleeper's 2.5 MB player file down to active NBA players with a team.
  function slimPlayers(all, ageSeason) {
    const out = {};
    for (const [id, p] of Object.entries(all || {})) {
      if (!p || !p.active || !p.team || !p.full_name) continue;
      out[id] = { name: p.full_name, team: p.team, pos: p.fantasy_positions || (p.position ? [p.position] : []), birth: p.birth_date || null,
        age: p.age ?? null, ageSeason, exp: p.years_exp ?? null, inj: p.injury_status || null };
    }
    return out;
  }
  const STAT_KEYS = ["gp", "sp", "pts", "reb", "ast", "stl", "blk", "to", "tpm", "fgm", "fga", "ftm", "fta", "dd", "td"];
  // Team rows (TEAM_XXX) are kept: they say how many games each team has played.
  function slimStats(stats, keep) {
    const out = {};
    for (const [id, s] of Object.entries(stats || {})) {
      if (!s || !s.gp || (keep && !keep.has(id) && !id.startsWith("TEAM_"))) continue;
      out[id] = Object.fromEntries(STAT_KEYS.filter(k => s[k]).map(k => [k, s[k]]));
    }
    return out;
  }

  const api = { buildBoard, scoreSeason, seasonValues, slimPlayers, slimStats, CATS, CAT_LABEL, PTS_FIELDS, PTS_LABEL, PTS_DEFAULT, ageOn, paramsFor, GUESS, FITTED, growOf, stayOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.HoopsModel = api;
})(this);
