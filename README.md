# NSE SMART Tracker

[**Open the dashboard**](https://nse-smart-tracker.vercel.app)

![Profit and loss, sector mix and holdings from a simulated portfolio](docs/screenshot.png)

A dashboard for my **NSE SMART** portfolio. NSE SMART is NSE Academy's market simulator:
real market prices, virtual money. I trade on it for my Class 12 Financial Markets
Management course, and I built this to see what the simulator doesn't show me.

**Everything here is simulated trading. No real money is involved.**

## What it does
**Portfolio view** reads NSE SMART's own portfolio CSV export. Import one file a week and it shows:
- market value, money invested, unrealised and booked P&L, and change since the last snapshot
- P&L by stock as a diverging bar chart, winners and losers at a glance
- sector mix of the open portfolio
- what changed between snapshots: new positions, stocks added to, trimmed or exited
- a holdings table with average cost, LTP, return and weight

**Trade journal view** logs individual trades with the reason for each, matches sells to
buys first in, first out (the way brokers do), and reports win rate, average win vs loss,
profit factor and an equity curve.

## My simulated portfolio
`data/` holds three exports of my NSE SMART portfolio (the page opens on them the first time you visit).
Over the three snapshots the open portfolio grew from 21 to 27 stocks, about ₹16.3 lakh of
virtual money, with total simulated P&L rising from about ₹28,000 to ₹68,000.

## Run it
No build step and no dependencies.
```bash
npx serve .          # or: python3 -m http.server
npm test             # parser, snapshot and FIFO tests (Node 20 or later)
```

## How it's built
- [`snapshots.js`](snapshots.js): parses the NSE SMART export (it HTML-escapes names like
  `M&amp;M` and adds empty trailing columns, both handled), summarises and diffs snapshots.
- [`sectors.js`](sectors.js): my own sector labels for each symbol; edit to add yours.
- [`journal.js`](journal.js): FIFO matching, stats, equity curve and CSV import/export.
- [`portfolio.js`](portfolio.js) and [`app.js`](app.js): the two views.
- [`undo.js`](undo.js): every import, load, delete and clear can be undone.
- Plain HTML, CSS and JavaScript modules; charts are CSS and SVG. Data stays in localStorage.

_Not investment advice._

## Licence

MIT
