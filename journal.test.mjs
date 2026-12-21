import assert from "node:assert/strict";
import { matchTrades, summarise, equityCurve, sectorExposure, toCsv, fromCsv } from "./journal.js";

const T = (date, symbol, side, qty, price, sector = "IT") => ({ date, symbol, side, qty, price, sector });

// FIFO: two buys, one sell that spans both lots.
const r = matchTrades([
  T("2026-01-01", "infy", "BUY", 10, 100),
  T("2026-01-02", "INFY", "BUY", 10, 120),
  T("2026-01-05", "INFY", "SELL", 15, 130),
]);
assert.equal(r.closed.length, 1);
assert.equal(r.closed[0].qty, 15);
assert.equal(r.closed[0].pnl, 15 * 130 - (10 * 100 + 5 * 120)); // 350
assert.equal(r.open[0].qty, 5);
assert.equal(r.open[0].avg, 120);

// Overselling is flagged, not crashed on.
const bad = matchTrades([T("2026-01-01", "TCS", "SELL", 1, 10)]);
assert.equal(bad.errors.length, 1);
assert.equal(bad.closed.length, 0);

// Summary and curve.
const m = matchTrades([
  T("2026-01-01", "A", "BUY", 1, 100), T("2026-01-02", "A", "SELL", 1, 150),
  T("2026-01-01", "B", "BUY", 1, 100), T("2026-01-03", "B", "SELL", 1, 80),
]);
const s = summarise(m.closed);
assert.equal(s.realised, 30);
assert.equal(s.winRate, 50);
assert.equal(s.profitFactor, 50 / 20);
assert.deepEqual(equityCurve(m.closed).map((p) => p.value), [50, 30]);

// Sector exposure.
const ex = sectorExposure([{ sector: "IT", cost: 300 }, { sector: "Banks", cost: 100 }]);
assert.equal(ex[0].sector, "IT");
assert.equal(ex[0].pct, 75);

// CSV round trip, including a comma in a note.
const trades = [{ ...T("2026-02-01", "HDFCBANK", "BUY", 3, 1650.5, "Banks"), note: "breakout, volume up" }];
const back = fromCsv(toCsv(trades));
assert.equal(back.length, 1);
assert.equal(back[0].note, "breakout, volume up");
assert.equal(back[0].price, 1650.5);

console.log("all tests passed");
