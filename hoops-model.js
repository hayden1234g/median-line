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

  const RECENCY = [1, 0.6, 0.3];   // this season, last season, two ago (before games played)
  const YEARS = 5, DISCOUNT = 0.8; // seasons projected and the weight each later one loses
  // Yearly change in a player's level (his score above the deep-bench floor) by age that season.
  // Rough: young players grow, late 20s hold, 30s fall off faster each year.
  const GROW = { 19: 1.18, 20: 1.16, 21: 1.13, 22: 1.10, 23: 1.07, 24: 1.04, 25: 1.02, 26: 1.0, 27: 1.0, 28: 0.99, 29: 0.97, 30: 0.95, 31: 0.92, 32: 0.89, 33: 0.86, 34: 0.84 };
  const grow = age => age <= 19 ? GROW[19] : age >= 34 ? GROW[34] : GROW[Math.floor(age)];
  // Chance he's still playing the season he turns this age (rough; retirement risk climbs fast past 34).
  const STAY = { 33: 0.95, 34: 0.9, 35: 0.85, 36: 0.78, 37: 0.7, 38: 0.6 };
  const stay = age => age < 33 ? 1 : age >= 38 ? STAY[38] : STAY[Math.floor(age)];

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
  function buildBoard(players, seasons, opts = {}) {
    const fmt = opts.fmt === "pts" ? "pts" : "cat9";
    const teams = opts.teams || 12, w = { ...PTS_DEFAULT, ...(opts.ptsW || {}) };
    const replRank = teams * 13, floorRank = teams * 25, pool = teams * 13;
    const cur = opts.start || seasons[0].season;
    // Games so far this season, from the feed's team rows (else the busiest player's count).
    const curLines = perGame(seasons[0].stats);
    const teamRows = Object.entries(seasons[0].stats || {}).filter(([id, s]) => /^TEAM_/.test(id) && s.gp).map(([, s]) => s.gp);
    const teamGames = Math.max(1, teamRows.length ? mean(teamRows) : Math.max(0, ...[...curLines.values()].map(l => l.gp)));

    const per = seasons.map((s, k) => {
      const lines = k === 0 ? curLines : perGame(s.stats);
      const sc = fmt === "pts" ? ptsScores(lines, w) : catScores(lines, pool);
      const sorted = [...sc.values()].map(v => v.s).sort((a, b) => b - a);
      const at = r => sorted[Math.min(r, sorted.length - 1)] ?? 0;
      return { lines, sc, repl: at(replRank), floor: at(floorRank), games: k === 0 ? teamGames : 82 };
    });
    // One scale for every season: points are already one unit; z-scores are each season's own,
    // so a season's numbers are read as distance above its own floor.
    const out = [];
    for (const [id, p] of players) {
      let wsum = 0, lvl = 0, avail = 0, aw = 0, z = null, zw = 0;
      per.forEach((S, k) => {
        const l = S.lines.get(id), v = S.sc.get(id);
        if (!l || !v) return;
        const wt = RECENCY[k] * Math.min(l.gp, 60) / 60;
        lvl += wt * (v.s - S.floor); wsum += wt;
        const a = Math.min(1, l.gp / S.games);
        avail += RECENCY[k] * a; aw += RECENCY[k];
        if (v.z) { z = z || Object.fromEntries(CATS.map(c => [c, 0])); for (const c of CATS) z[c] += wt * v.z[c]; zw += wt; }
      });
      if (!wsum) continue;
      // Few games: pull toward the floor a little so a hot 6-game start doesn't top the board.
      const n = wsum / RECENCY[0];
      lvl = (lvl / wsum) * Math.min(1, 0.4 + n);
      const repl = per[0].repl - per[0].floor;
      // Availability: games played share, nudged toward a typical 80% so one lost season isn't fatal.
      const av = 0.5 * (avail / aw) + 0.5 * 0.8;
      // Above replacement is what counts; a sliver of "above the deep-bench floor" keeps the
      // stash-level tail in a sensible order instead of a pile of zeros.
      let L = Math.max(lvl, 0), dyn = 0, deep = 0, now = 0, still = 1;
      const path = [];
      for (let t = 0; t < YEARS; t++) {
        if (t > 0) { L *= grow(ageOn(p, cur + t - 1)); still *= stay(ageOn(p, cur + t)); }
        const v = Math.max(0, L - repl) * av * still;
        path.push(v);
        dyn += v * DISCOUNT ** t;
        deep += L * av * still * DISCOUNT ** t;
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

  const api = { buildBoard, slimPlayers, slimStats, CATS, CAT_LABEL, PTS_FIELDS, PTS_LABEL, PTS_DEFAULT, ageOn, YEARS, DISCOUNT, GROW };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.HoopsModel = api;
})(this);
