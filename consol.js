// PHS FFL consolation + draft lotto odds (pure, no Sleeper calls).
// Rules (By-Laws 4.02 draft, Preseason '25 release, 2025 Jam Session vote, Hayden 2026-12-20):
// - The 6 non-playoff teams are seeded 7-12 by regular-season max PF (12 = lowest). Trio One = 10-12
//   (picks 1-3), Trio Two = 7-9 (picks 4-6). Picks never cross trios.
// - Pick 1 (and 4): 60% to the trio's worst seed, 25% middle, 15% best. Picks 2 (and 5): the lower
//   seed of the two left 62.5%, the other 37.5%. The last team takes pick 3 (or 6).
// - Consolation: total points over the first 2 playoff weeks. Bottom 2 play the Toilet Bowl in week 3
//   (loser = Sacko, no lotto effect). Top 2 play the consolation final; only its winner moves up one
//   seed inside his trio. The trio's worst seed (12 or 9) winning gets that trio's first pick outright.
const PICK1 = [0.15, 0.25, 0.60];   // by position in trio: best, middle, worst seed
const PICK2_LOWER = 0.625;

function gauss(seed) {
  let s = seed >>> 0 || 1, spare = null;
  const u = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) + 0.5) / 4294967296; };
  return () => {
    if (spare != null) { const v = spare; spare = null; return v; }
    const a = u(), b = u(), r = Math.sqrt(-2 * Math.log(a));
    spare = r * Math.sin(2 * Math.PI * b); return r * Math.cos(2 * Math.PI * b);
  };
}

// trio: 3 team indexes ordered best -> worst seed. outright: index awarded the first pick, or -1.
// Adds each team's chance at the trio's 3 picks into out[team][base + 0..2].
function trioOdds(trio, outright, out, base, w) {
  const firsts = outright >= 0 ? [[outright, 1]] : trio.map((t, k) => [t, PICK1[k]]);
  for (const [f, pf] of firsts) {
    out[f][base] += w * pf;
    const rest = trio.filter(t => t !== f);          // still best -> worst
    const lower = rest[1], higher = rest[0];
    out[lower][base + 1] += w * pf * PICK2_LOWER; out[higher][base + 2] += w * pf * PICK2_LOWER;
    out[higher][base + 1] += w * pf * (1 - PICK2_LOWER); out[lower][base + 2] += w * pf * (1 - PICK2_LOWER);
  }
}

// The consolation champ moves up one seed inside his trio; a trio's worst seed winning takes its first
// pick outright. Returns both trios (team indexes, best -> worst seed) and who, if anyone, is outright.
function bump(bySeed, champ) {
  const t2 = bySeed.slice(0, 3), t1 = bySeed.slice(3, 6);
  let out1 = -1, out2 = -1;
  for (const [trio, one] of [[t1, true], [t2, false]]) {
    const p = trio.indexOf(champ);
    if (p === 2) { if (one) out1 = champ; else out2 = champ; }
    else if (p >= 0) { trio[p] = trio[p + 1]; trio[p + 1] = champ; }
  }
  return { t1, t2, out1, out2 };
}

// teams: [{ maxPf, wk: [[mean, sd], [mean, sd], [mean, sd]] }] for the 6 non-playoff teams. A finished
// week has sd 0. Returns per team: seed (7-12), picks[0..5] = P(pick 1..6), final, champ, toilet, sacko.
function consolationOdds(teams, sims = 20000, seed = 7) {
  const n = teams.length;
  const bySeed = [...teams.keys()].sort((a, b) => teams[b].maxPf - teams[a].maxPf);  // best max PF first
  const seedOf = new Array(n); bySeed.forEach((t, r) => { seedOf[t] = 7 + r; });
  const res = teams.map((_, i) => ({ seed: seedOf[i], picks: new Array(6).fill(0), final: 0, champ: 0, toilet: 0, sacko: 0 }));
  const out = res.map(r => r.picks);
  const draw = gauss(seed), tot = new Float64Array(n), w = 1 / sims;
  for (let k = 0; k < sims; k++) {
    for (let i = 0; i < n; i++) { const [a, b] = teams[i].wk; tot[i] = Math.max(0, a[0] + a[1] * draw()) + Math.max(0, b[0] + b[1] * draw()); }
    const rank = [...tot.keys()].sort((a, b) => tot[b] - tot[a]);
    const g = (i, j) => { const [mi, si] = teams[i].wk[2], [mj, sj] = teams[j].wk[2]; return mi + si * draw() >= mj + sj * draw() ? i : j; };
    const champ = g(rank[0], rank[1]);
    const lo = rank.slice(-2), safe = g(lo[0], lo[1]), sacko = safe === lo[0] ? lo[1] : lo[0];
    res[rank[0]].final += w; res[rank[1]].final += w; res[champ].champ += w;
    res[lo[0]].toilet += w; res[lo[1]].toilet += w; res[sacko].sacko += w;
    const b = bump(bySeed, champ);
    trioOdds(b.t1, b.out1, out, 0, w);
    trioOdds(b.t2, b.out2, out, 3, w);
  }
  return res;
}

// "As it stands": every unfinished week scores its projection. Ping-pong balls (of 20) each team holds
// for its trio's first draw (pick 1 or 4): 3 / 5 / 12 by seed, or all 20 when the pick is outright.
const BALLS = [3, 5, 12];
function asItStands(teams) {
  const n = teams.length;
  const bySeed = [...teams.keys()].sort((a, b) => teams[b].maxPf - teams[a].maxPf);
  const tot = teams.map(t => t.wk[0][0] + t.wk[1][0]);
  const rank = [...tot.keys()].sort((a, b) => tot[b] - tot[a]);
  const win = (i, j) => teams[i].wk[2][0] >= teams[j].wk[2][0] ? i : j;
  const champ = win(rank[0], rank[1]);
  const lo = rank.slice(-2), sacko = win(lo[0], lo[1]) === lo[0] ? lo[1] : lo[0];
  const b = bump(bySeed, champ), res = new Array(n);
  for (const [trio, outright, first] of [[b.t1, b.out1, 1], [b.t2, b.out2, 4]])
    trio.forEach((t, k) => { res[t] = { total: tot[t], place: rank.indexOf(t) + 1, firstPick: first, balls: outright >= 0 ? (t === outright ? 20 : 0) : BALLS[k], outright: t === outright }; });
  return { teams: res, champ, final: rank.slice(0, 2), toilet: lo, sacko };
}

if (typeof module !== "undefined") module.exports = { consolationOdds, asItStands, PICK1, PICK2_LOWER };
