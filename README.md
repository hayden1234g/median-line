# Median Line

A Sleeper fantasy football dashboard. Enter any Sleeper username to see every league for that account on one page: official, head-to-head, vs-median and all-play records, live scores against each league's weekly median, and a week-by-week chart.

Live: https://hayden1234g.github.io/median-line/ (add `?user=yourname` to link straight to your leagues)

It's one static `index.html` that calls the public [Sleeper API](https://docs.sleeper.com/) from the browser. No backend, no login.

## PHS FFL consolation

- `phs.html` (live: https://hayden1234g.github.io/median-line/phs.html) is a standalone page for the league: no username needed,
  it finds the PHS FFL league among the commissioner's leagues (or `?league=<id>`). It shows the consolation race
  (total points over the first 2 playoff weeks), the week-3 consolation final and Toilet Bowl as they stand, and the
  draft lotto: ping-pong balls as it stands and each team's odds at its trio's picks.
- The Season tab shows the same as a card on the PHS FFL league during the playoffs.
- Both use `consol.js` (the odds math, no Sleeper calls). Test it with `node tests/consol.test.js`.
- Rules come from the league's By-Laws draft (4.02), the Preseason '25 press release and the 2025 Jam Session vote;
  the consolation-final seed bump is Hayden's reading (Dec 2026). Change them in `consol.js` if the league does.
