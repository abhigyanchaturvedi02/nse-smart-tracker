// Trade-matching engine. Pure functions, no DOM, tested with Node.
// A trade: { id, date: "YYYY-MM-DD", symbol, side: "BUY"|"SELL", qty, price, sector, note }

/**
 * Matches sells against earlier buys, first in first out, per symbol.
 * Short selling is not modelled: a sell bigger than the open quantity is
 * reported in `errors` and the extra is ignored.
 */
export function matchTrades(trades) {
  const sorted = [...trades].sort((a, b) => a.date.localeCompare(b.date) || (a.seq ?? 0) - (b.seq ?? 0));
  const lots = new Map(); // symbol -> [{ qty, price, date, sector }]
  const closed = [];
  const errors = [];
  for (const t of sorted) {
    const sym = t.symbol.toUpperCase();
    if (!lots.has(sym)) lots.set(sym, []);
    const q = lots.get(sym);
    if (t.side === "BUY") {
      q.push({ qty: t.qty, price: t.price, date: t.date, sector: t.sector || "Other" });
      continue;
    }
    let left = t.qty, cost = 0, matched = 0, opened = null;
    while (left > 0 && q.length) {
      const lot = q[0];
      const take = Math.min(left, lot.qty);
      cost += take * lot.price;
      matched += take;
      opened ??= lot.date;
      lot.qty -= take;
      left -= take;
      if (lot.qty === 0) q.shift();
    }
    if (left > 0) errors.push(`${t.date} ${sym}: sold ${left} more than you held`);
    if (matched > 0) {
      const proceeds = matched * t.price;
      closed.push({
        symbol: sym, qty: matched, buyAvg: cost / matched, sellPrice: t.price,
        opened, closed: t.date, pnl: proceeds - cost, pnlPct: (proceeds - cost) / cost * 100,
        sector: t.sector || "Other",
      });
    }
  }
  const open = [];
  for (const [symbol, q] of lots) {
    const qty = q.reduce((s, l) => s + l.qty, 0);
    if (qty > 0) {
      const cost = q.reduce((s, l) => s + l.qty * l.price, 0);
      open.push({ symbol, qty, avg: cost / qty, cost, sector: q[0].sector });
    }
  }
  return { closed, open, errors };
}

/** Headline numbers from closed trades. */
export function summarise(closed) {
  const wins = closed.filter((c) => c.pnl > 0);
  const losses = closed.filter((c) => c.pnl < 0);
  const sum = (a) => a.reduce((s, c) => s + c.pnl, 0);
  const grossWin = sum(wins), grossLoss = -sum(losses);
  return {
    realised: sum(closed),
    trades: closed.length,
    winRate: closed.length ? (wins.length / closed.length) * 100 : 0,
    avgWin: wins.length ? grossWin / wins.length : 0,
    avgLoss: losses.length ? grossLoss / losses.length : 0,
    profitFactor: grossLoss ? grossWin / grossLoss : (grossWin ? Infinity : 0),
    best: closed.reduce((b, c) => (!b || c.pnl > b.pnl ? c : b), null),
    worst: closed.reduce((w, c) => (!w || c.pnl < w.pnl ? c : w), null),
  };
}

/** Running total of realised P&L by close date, for the equity curve. */
export function equityCurve(closed) {
  let run = 0;
  return [...closed]
    .sort((a, b) => a.closed.localeCompare(b.closed))
    .map((c) => ({ date: c.closed, value: (run += c.pnl) }));
}

/** Share of open money in each sector, largest first. */
export function sectorExposure(open) {
  const total = open.reduce((s, p) => s + p.cost, 0) || 1;
  const m = new Map();
  for (const p of open) m.set(p.sector, (m.get(p.sector) || 0) + p.cost);
  return [...m].map(([sector, cost]) => ({ sector, cost, pct: (cost / total) * 100 })).sort((a, b) => b.cost - a.cost);
}

// ---------- CSV ----------
export const CSV_HEADER = ["date", "symbol", "side", "qty", "price", "sector", "note"];

export function toCsv(trades) {
  const esc = (v) => (/[",\n]/.test(String(v ?? "")) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ""));
  return [CSV_HEADER.join(","), ...trades.map((t) => CSV_HEADER.map((k) => esc(t[k])).join(","))].join("\n");
}

export function fromCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  if (!head) return [];
  const idx = Object.fromEntries(head.map((h, i) => [h.trim().toLowerCase(), i]));
  return body.map((r, n) => ({
    id: `csv-${Date.now()}-${n}`,
    date: r[idx.date]?.trim(),
    symbol: r[idx.symbol]?.trim().toUpperCase(),
    side: r[idx.side]?.trim().toUpperCase() === "SELL" ? "SELL" : "BUY",
    qty: Number(r[idx.qty]),
    price: Number(r[idx.price]),
    sector: r[idx.sector]?.trim() || "Other",
    note: r[idx.note]?.trim() || "",
  })).filter((t) => t.date && t.symbol && t.qty > 0 && t.price > 0);
}
