// Reads NSE SMART "Portfolio" CSV exports and compares them. Pure functions, no DOM.

import { sectorOf } from "./sectors.js";

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');
const n = (v) => Number(String(v ?? "").replace(/,/g, "")) || 0;

function splitCsv(text) {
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
  return rows.filter((r) => r.some((c) => c.trim()));
}

/** One NSE SMART export -> list of positions (open and closed). */
export function parseSnapshot(text) {
  const [head = [], ...body] = splitCsv(text.replace(/^\uFEFF/, ""));
  const col = Object.fromEntries(head.map((h, i) => [h.trim().toLowerCase(), i]));
  const need = ["instrument", "net position", "net value", "ltp", "market value", "mtm"];
  const missing = need.filter((k) => !(k in col));
  if (missing.length) throw new Error(`Not an NSE SMART portfolio file (missing: ${missing.join(", ")})`);
  return body.map((r) => {
    const symbol = decode(r[col.instrument].trim()).replace(/\s+EQ\b.*$/i, "").trim();
    return {
      symbol,
      sector: sectorOf(symbol),
      qty: n(r[col["net position"]]),
      cost: n(r[col["net value"]]),
      ltp: n(r[col.ltp]),
      value: n(r[col["market value"]]),
      mtm: n(r[col.mtm]),
    };
  });
}

/** Headline numbers for one snapshot. */
export function summariseSnapshot(positions) {
  const open = positions.filter((p) => p.qty > 0);
  const closed = positions.filter((p) => p.qty === 0);
  const sum = (a, k) => a.reduce((s, p) => s + p[k], 0);
  const invested = sum(open, "cost");
  const unrealised = sum(open, "mtm");
  const booked = sum(closed, "mtm");
  return {
    open: open.length,
    closed: closed.length,
    invested,
    value: sum(open, "value"),
    unrealised,
    unrealisedPct: invested ? (unrealised / invested) * 100 : 0,
    booked,
    total: unrealised + booked,
    winners: open.filter((p) => p.mtm > 0).length,
  };
}

/** Market value by sector for open positions, largest first. */
export function sectorMix(positions) {
  const open = positions.filter((p) => p.qty > 0);
  const total = open.reduce((s, p) => s + p.value, 0) || 1;
  const m = new Map();
  for (const p of open) m.set(p.sector, (m.get(p.sector) || 0) + p.value);
  return [...m].map(([sector, value]) => ({ sector, value, pct: (value / total) * 100 })).sort((a, b) => b.value - a.value);
}

/** What changed between two snapshots. */
export function diff(before, after) {
  const a = new Map(before.map((p) => [p.symbol, p]));
  const b = new Map(after.map((p) => [p.symbol, p]));
  const out = { added: [], increased: [], reduced: [], exited: [] };
  for (const [sym, p] of b) {
    const old = a.get(sym)?.qty ?? 0;
    if (old === 0 && p.qty > 0) out.added.push({ symbol: sym, qty: p.qty });
    else if (p.qty > old && old > 0) out.increased.push({ symbol: sym, from: old, to: p.qty });
    else if (p.qty < old && p.qty > 0) out.reduced.push({ symbol: sym, from: old, to: p.qty });
    else if (p.qty === 0 && old > 0) out.exited.push({ symbol: sym, qty: old, mtm: p.mtm });
  }
  for (const [sym, p] of a) if (!b.has(sym) && p.qty > 0) out.exited.push({ symbol: sym, qty: p.qty, mtm: null });
  return out;
}
