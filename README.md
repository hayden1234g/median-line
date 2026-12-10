# Median Line

A Sleeper fantasy football dashboard. Enter any Sleeper username to see every league for that account on one page: official, head-to-head, vs-median and all-play records, live scores against each league's weekly median, and a week-by-week chart.

Live: https://hayden1234g.github.io/median-line/ (add `?user=yourname` to link straight to your leagues)

It's one static `index.html` that calls the public [Sleeper API](https://docs.sleeper.com/) from the browser. No backend, no login.

## Dynasty Hoops (`hoops.html`)

Dynasty basketball rankings, built like Median Line's football rankings tab. The starting order is our own model (`hoops-model.js`): Sleeper's free NBA stats for the last three seasons, scored as 9-cat z-scores or fantasy points (editable weights), aged forward five seasons and summed with a discount. Reorder it into your own list with tiers, share it by link, and paste any site's dynasty list to see where you disagree. Saved in the browser only; no league is attached yet.

The model's settings (how much each past season counts, the age curve, availability) are fitted, not guessed: `node backtest/hoops-backtest.js` rebuilds the board as it would have looked after each season from 2016-17 to 2023-24, scores it against what players actually did the next three seasons, searches for the settings that predict best, and checks them on seasons the search never saw. Paste its `FITTED` line into `hoops-model.js` after changing the model. Stats are cached in `backtest/.cache` (not in git).
