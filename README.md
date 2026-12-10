# Median Line

A Sleeper fantasy football dashboard. Enter any Sleeper username to see every league for that account on one page: official, head-to-head, vs-median and all-play records, live scores against each league's weekly median, and a week-by-week chart.

Live: https://hayden1234g.github.io/median-line/ (add `?user=yourname` to link straight to your leagues)

It's one static `index.html` that calls the public [Sleeper API](https://docs.sleeper.com/) from the browser. No backend, no login.

## Dynasty Hoops (`hoops.html`)

Dynasty basketball rankings, built like Median Line's football rankings tab. The starting order is our own model (`hoops-model.js`): Sleeper's free NBA stats for the last three seasons, scored as 9-cat z-scores or fantasy points (editable weights), aged forward five seasons and summed with a discount. Reorder it into your own list with tiers, share it by link, and paste any site's dynasty list to see where you disagree. Saved in the browser only; no league is attached yet.
