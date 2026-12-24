import { matchTrades, summarise, equityCurve, sectorExposure, toCsv, fromCsv } from "./journal.js";
import { offerUndo } from "./undo.js";

const KEY = "trade-journal-v1";
// Journal view: log individual trades and match them FIFO.
const $ = (id) => document.getElementById(id);
const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const rs = (x) => `${x < 0 ? "−" : ""}₹${inr.format(Math.abs(x))}`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tone = (x) => (x > 0 ? "up" : x < 0 ? "down" : "");

let trades = load();
function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(trades)); } catch {}
}

function render() {
  const { closed, open, errors } = matchTrades(trades.map((t, i) => ({ ...t, seq: i })));
  const s = summarise(closed);

  const stat = (label, value, cls = "") => `<div class="stat"><span>${label}</span><strong class="${cls}">${value}</strong></div>`;
  $("stats").innerHTML =
    stat("Realised P&amp;L", rs(s.realised), tone(s.realised)) +
    stat("Win rate", `${s.winRate.toFixed(0)}%`) +
    stat("Closed trades", s.trades) +
    stat("Avg win / avg loss", `${rs(s.avgWin)} / ${rs(s.avgLoss)}`) +
    stat("Profit factor", Number.isFinite(s.profitFactor) ? s.profitFactor.toFixed(2) : "∞");

  drawCurve(equityCurve(closed));

  const ex = sectorExposure(open);
  $("sectors").innerHTML = ex.length
    ? ex.map((e) => `<div class="sector"><span>${esc(e.sector)}</span><div><i style="width:${e.pct}%"></i></div><b>${e.pct.toFixed(0)}%</b></div>`).join("")
    : `<p class="muted">No open positions.</p>`;

  $("open").innerHTML = open.length
    ? `<thead><tr><th>Symbol</th><th>Qty</th><th>Avg cost</th><th>Invested</th><th>Sector</th></tr></thead><tbody>` +
      open.map((p) => `<tr><td>${esc(p.symbol)}</td><td>${p.qty}</td><td>${rs(p.avg)}</td><td>${rs(p.cost)}</td><td>${esc(p.sector)}</td></tr>`).join("") + `</tbody>`
    : `<tbody><tr><td class="muted">Nothing open.</td></tr></tbody>`;

  $("closed").innerHTML = closed.length
    ? `<thead><tr><th>Symbol</th><th>Qty</th><th>Bought at</th><th>Sold at</th><th>P&amp;L</th><th>%</th><th>Held</th></tr></thead><tbody>` +
      [...closed].reverse().map((c) => `<tr><td>${esc(c.symbol)}</td><td>${c.qty}</td><td>${rs(c.buyAvg)}</td><td>${rs(c.sellPrice)}</td><td class="${tone(c.pnl)}">${rs(c.pnl)}</td><td class="${tone(c.pnl)}">${c.pnlPct.toFixed(1)}%</td><td>${days(c.opened, c.closed)}</td></tr>`).join("") + `</tbody>`
    : `<tbody><tr><td class="muted">No closed trades yet.</td></tr></tbody>`;

  $("log").innerHTML = trades.length
    ? `<thead><tr><th>Date</th><th>Symbol</th><th>Side</th><th>Qty</th><th>Price</th><th>Sector</th><th>Note</th><th></th></tr></thead><tbody>` +
      trades.map((t, i) => ({ t, i })).sort((a, b) => b.t.date.localeCompare(a.t.date)).map(({ t, i }) =>
        `<tr><td>${esc(t.date)}</td><td>${esc(t.symbol)}</td><td class="${t.side === "BUY" ? "up" : "down"}">${t.side}</td><td>${t.qty}</td><td>${rs(t.price)}</td><td>${esc(t.sector)}</td><td class="note">${esc(t.note)}</td><td><button class="link" data-del="${i}" aria-label="Delete this trade">Delete</button></td></tr>`
      ).join("") + `</tbody>`
    : `<tbody><tr><td class="muted">No trades yet. Add one above or load the sample.</td></tr></tbody>`;

  $("errors").hidden = !errors.length;
  $("errors").textContent = errors.map((e) => `${e}.`).join(" ");
}

function days(a, b) {
  const d = Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  return `${d} day${d === 1 ? "" : "s"}`;
}

let lastCurve = [];
function drawCurve(points) {
  lastCurve = points;
  const svg = $("curve");
  const w = svg.clientWidth || 500, h = 220, p = { l: 64, r: 10, t: 10, b: 24 };
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  if (points.length < 1) { svg.innerHTML = `<text x="${w / 2}" y="${h / 2}" text-anchor="middle">Close a trade to see your curve</text>`; return; }
  const vals = [0, ...points.map((x) => x.value)];
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const x = (i) => p.l + (i / Math.max(1, points.length)) * (w - p.l - p.r);
  const y = (v) => p.t + (1 - (v - min) / span) * (h - p.t - p.b);
  const path = [`M${x(0)},${y(0)}`, ...points.map((pt, i) => `L${x(i + 1)},${y(pt.value)}`)].join(" ");
  const end = points.at(-1).value;
  svg.innerHTML =
    `<line class="zero" x1="${p.l}" x2="${w - p.r}" y1="${y(0)}" y2="${y(0)}"/>` +
    `<text x="${p.l - 6}" y="${y(max) + 4}" text-anchor="end">${rs(max)}</text>` +
    `<text x="${p.l - 6}" y="${y(min) + 4}" text-anchor="end">${rs(min)}</text>` +
    `<path class="line ${end >= 0 ? "up" : "down"}" d="${path}"/>` +
    `<text x="${p.l}" y="${h - 6}">${esc(points[0].date)}</text>` +
    `<text x="${w - p.r}" y="${h - 6}" text-anchor="end">${esc(points.at(-1).date)}</text>`;
}
new ResizeObserver(() => drawCurve(lastCurve)).observe($("curve"));

// ---------- Events ----------
$("f-date").value = new Date().toLocaleDateString("en-CA");
$("add").addEventListener("submit", (e) => {
  e.preventDefault();
  trades.push({
    id: crypto.randomUUID?.() ?? String(Date.now()),
    date: $("f-date").value,
    symbol: $("f-symbol").value.trim().toUpperCase(),
    side: $("f-side").value,
    qty: Number($("f-qty").value),
    price: Number($("f-price").value),
    sector: $("f-sector").value.trim() || "Other",
    note: $("f-note").value.trim(),
  });
  save(); render();
  ["f-symbol", "f-qty", "f-price", "f-note"].forEach((id) => ($(id).value = ""));
  $("f-symbol").focus();
});

const note = $("log-note");
const change = (next, message) => {
  const before = trades;
  trades = next;
  save(); render();
  offerUndo(note, message, before.length ? () => { trades = before; save(); render(); } : null);
};

$("log").addEventListener("click", (e) => {
  const i = e.target.dataset?.del;
  if (i == null) return;
  const gone = trades[i];
  change(trades.filter((_, n) => n !== Number(i)), `Deleted ${gone.side.toLowerCase()} of ${gone.qty} ${gone.symbol}.`);
});

$("export").addEventListener("click", async (e) => {
  const csv = toCsv(trades);
  try { await navigator.clipboard.writeText(csv); e.target.textContent = "Copied"; }
  catch {
    const blob = new Blob([csv], { type: "text/csv" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "trades.csv" });
    a.click();
  }
  setTimeout(() => (e.target.textContent = "Copy as CSV"), 1500);
});

$("import").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const added = fromCsv(await file.text());
  e.target.value = "";
  if (added.length) change([...trades, ...added], `Imported ${added.length} ${added.length === 1 ? "trade" : "trades"} from ${file.name}.`);
  else note.textContent = `No trades found in ${file.name}. The first row should name the columns listed below.`;
});

$("sample").addEventListener("click", async () => {
  try {
    const res = await fetch("sample-trades.csv");
    if (!res.ok) throw new Error("not found");
    change(fromCsv(await res.text()), "Showing sample trades with made-up prices.");
  } catch {
    note.textContent = "The sample didn't load. Check your connection and try again.";
  }
});

$("clear").addEventListener("click", () => {
  if (trades.length) change([], `Cleared ${trades.length} ${trades.length === 1 ? "trade" : "trades"}.`);
});

render();
