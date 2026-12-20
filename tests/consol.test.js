const { consolationOdds } = require('../consol.js');
const T = (maxPf, w15, w16, w17) => ({ maxPf, wk: [[w15, 0], [w16, 0], [w17, 0]] });
const show = (name, r) => { console.log(name); r.forEach((x, i) => console.log(' team', i, 'seed', x.seed, 'picks', x.picks.map(p => p.toFixed(3)).join(' '), 'final', x.final.toFixed(2), 'champ', x.champ.toFixed(2), 'sacko', x.sacko.toFixed(2))); };
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } };
const sums = r => { r.forEach((x, i) => ok(Math.abs(x.picks.reduce((a, b) => a + b, 0) - 1) < 1e-9, 'team sum ' + i)); for (let p = 0; p < 6; p++) ok(Math.abs(r.reduce((a, x) => a + x.picks[p], 0) - 1) < 1e-9, 'pick sum ' + p); };
// maxPf: team0 best (seed 7) ... team5 worst (seed 12). Seed 7 (team0) wins the final -> moves up to 8.
let r = consolationOdds([T(1500,120,120,130), T(1450,110,110,100), T(1400,90,90,100), T(1350,80,80,100), T(1300,70,70,100), T(1250,60,60,90)], 1000);
show('seed 7 wins final', r); sums(r);
ok(r[0].seed === 7 && Math.abs(r[0].picks[3] - 0.25) < 1e-9, 'seed 7 now at 25% for pick 4');
ok(Math.abs(r[1].picks[3] - 0.15) < 1e-9, 'seed 8 drops to 15%');
ok(Math.abs(r[5].picks[0] - 0.6) < 1e-9 && Math.abs(r[5].picks[1] - 0.25) < 1e-9, 'seed 12 base 60/25');
ok(Math.abs(r[4].picks[1] - 0.43125) < 1e-9, 'seed 11 pick 2 = 0.43125');
ok(Math.abs(r[5].sacko - 1) < 1e-9, 'sacko in bottom 2');
// seed 12 (team5) wins the final -> pick 1 outright
r = consolationOdds([T(1500,60,60,90), T(1450,110,110,100), T(1400,90,90,100), T(1350,80,80,100), T(1300,70,70,100), T(1250,130,130,130)], 1000);
show('seed 12 wins final', r); sums(r);
ok(Math.abs(r[5].picks[0] - 1) < 1e-9, 'seed 12 gets pick 1 outright');
// seed 9 wins -> pick 4 outright, no crossing into trio one
r = consolationOdds([T(1500,60,60,90), T(1450,70,70,100), T(1400,130,130,130), T(1350,80,80,100), T(1300,90,90,100), T(1250,110,110,100)], 1000);
ok(Math.abs(r[2].picks[3] - 1) < 1e-9 && r[2].picks.slice(0, 3).every(p => p === 0), 'seed 9 gets pick 4, never 1-3'); sums(r);
// random case sums
r = consolationOdds([1500,1450,1400,1350,1300,1250].map(m => ({ maxPf: m, wk: [[100, 0], [100, 25], [100, 25]] })), 20000); sums(r);
console.log('random: champ', r.map(x => x.champ.toFixed(2)).join(' '), 'sacko', r.map(x => x.sacko.toFixed(2)).join(' '));
console.log(process.exitCode ? 'FAILED' : 'all ok');
const { asItStands } = require('../consol.js');
let a = asItStands([T(1500,120,120,130), T(1450,110,110,100), T(1400,90,90,100), T(1350,80,80,100), T(1300,70,70,100), T(1250,60,60,90)]);
console.log(JSON.stringify(a.teams.map(t => t.balls)), a.champ, a.sacko);
ok(JSON.stringify(a.teams.map(t => t.balls)) === '[5,3,12,3,5,12]' && a.champ === 0 && a.sacko === 5, 'as it stands');
a = asItStands([T(1500,60,60,90), T(1450,110,110,100), T(1400,90,90,100), T(1350,80,80,100), T(1300,70,70,100), T(1250,130,130,130)]);
ok(JSON.stringify(a.teams.map(t => t.balls)) === '[3,5,12,0,0,20]', 'outright balls ' + JSON.stringify(a.teams.map(t => t.balls)));
console.log(process.exitCode ? 'FAILED' : 'all ok 2');
