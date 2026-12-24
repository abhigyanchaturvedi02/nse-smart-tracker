import { parseSnapshot, summariseSnapshot, sectorMix, diff } from "./snapshots.js";
import { setupTabs } from "./tabs.js";
import { offerUndo } from "./undo.js";

const KEY = "nse-smart-snapshots-v1";
const $ = (id) => document.getElementById(id);
const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const rs = (x) => `${x < 0 ? "−" : ""}₹${inr.format(Math.abs(Math.round(x)))}`;
const short = (x) => {
  const a = Math.abs(x), sign = x < 0 ? "−" : "";
  if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(2)} L`;
  return rs(x);
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tone = (x) => (x > 0 ? "up" : x < 0 ? "down" : "");

setupTabs(() => window.dispatchEvent(new Event("resize")));

// snapshots: [{ label, text }]
let snaps = [];
let firstVisit = true;
try {
  const stored = localStorage.getItem(KEY);
  firstVisit = stored === null;
  snaps = JSON.parse(stored || "[]");
} catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(snaps)); } catch {} };

function render() {
  const parsed = [];
  const errs = [];
  snaps.forEach((s, i) => {
    try { parsed.push({ ...s, i, pos: parseSnapshot(s.text) }); }
    catch (e) { errs.push(`${s.label}: ${e.message}.`); }
  });

  $("snap-list").innerHTML = snaps.length
    ? snaps.map((s, i) => `<li><input aria-label="Snapshot name" data-label="${i}" value="${esc(s.label)}" /><button class="link" data-up="${i}" aria-label="Move earlier" ${i ? "" : "disabled"}>↑</button><button class="link" data-rm="${i}">Remove</button></li>`).join("") +
      (errs.length ? `<li class="warn">${esc(errs.join(" "))}</li>` : "")
    : `<li class="muted">No snapshots yet. Import your NSE SMART CSVs, oldest first.</li>`;

  $("snap-body").hidden = !parsed.length;
  if (!parsed.length) return;

  const last = parsed.at(-1);
  const prev = parsed.at(-2);
  const s = summariseSnapshot(last.pos);
  const ps = prev ? summariseSnapshot(prev.pos) : null;
  const change = ps ? `<em class="${tone(s.total - ps.total)}">${s.total - ps.total >= 0 ? "+" : ""}${short(s.total - ps.total)} since ${esc(prev.label)}</em>` : "";
  const stat = (label, value, cls = "", sub = "") => `<div class="stat"><span>${label}</span><strong class="${cls}">${value}</strong>${sub}</div>`;
  $("p-stats").innerHTML =
    stat("Market value", short(s.value), "", `<em class="muted">${s.open} open positions</em>`) +
    stat("Invested", short(s.invested)) +
    stat("Unrealised P&amp;L", short(s.unrealised), tone(s.unrealised), `<em class="${tone(s.unrealised)}">${s.unrealisedPct.toFixed(2)}% on cost</em>`) +
    stat("Booked on closed trades", short(s.booked), tone(s.booked)) +
    stat("Total P&amp;L", short(s.total), tone(s.total), change);

  // Trend across snapshots.
  const totals = parsed.map((p) => ({ label: p.label, ...summariseSnapshot(p.pos) }));
  const max = Math.max(...totals.map((t) => Math.abs(t.total)), 1);
  $("p-trend").innerHTML = totals.map((t) =>
    `<div class="t-row"><span>${esc(t.label)}</span><div><i class="${tone(t.total)}" style="width:${(Math.abs(t.total) / max) * 100}%"></i></div><b class="${tone(t.total)}">${short(t.total)}</b></div>`
  ).join("");

  // Sector mix.
  $("p-sectors").innerHTML = sectorMix(last.pos).map((m) =>
    `<div class="sector"><span>${esc(m.sector)}</span><div><i style="width:${m.pct}%"></i></div><b>${m.pct.toFixed(0)}%</b></div>`
  ).join("");

  // MTM by stock, diverging bars.
  const open = last.pos.filter((p) => p.qty > 0).sort((a, b) => b.mtm - a.mtm);
  const mmax = Math.max(...open.map((p) => Math.abs(p.mtm)), 1);
  $("p-mtm").innerHTML = open.map((p) => {
    const w = (Math.abs(p.mtm) / mmax) * 50;
    const bar = p.mtm >= 0 ? `<i class="up" style="left:50%;width:${w}%"></i>` : `<i class="down" style="left:${50 - w}%;width:${w}%"></i>`;
    return `<div class="m-row"><span>${esc(p.symbol)}</span><div class="m-track">${bar}</div><b class="${tone(p.mtm)}">${rs(p.mtm)}</b></div>`;
  }).join("");

  // Changes since the previous snapshot.
  if (prev) {
    $("p-diff-title").textContent = `What changed since ${prev.label}`;
    const d = diff(prev.pos, last.pos);
    const list = (title, items, fmt) => items.length ? `<h3>${title}</h3><ul class="chg">${items.map(fmt).join("")}</ul>` : "";
    $("p-diff").innerHTML =
      list("New positions", d.added, (x) => `<li><b>${esc(x.symbol)}</b> ${x.qty} shares</li>`) +
      list("Added to", d.increased, (x) => `<li><b>${esc(x.symbol)}</b> ${x.from} → ${x.to}</li>`) +
      list("Trimmed", d.reduced, (x) => `<li><b>${esc(x.symbol)}</b> ${x.from} → ${x.to}</li>`) +
      list("Exited", d.exited, (x) => `<li><b>${esc(x.symbol)}</b> sold ${x.qty}${x.mtm != null ? `, <span class="${tone(x.mtm)}">${rs(x.mtm)}</span>` : ""}</li>`) ||
      `<p class="muted">No trades between these snapshots.</p>`;
  } else {
    $("p-diff-title").textContent = "What changed";
    $("p-diff").innerHTML = `<p class="muted">Import a second snapshot to compare.</p>`;
  }

  // Holdings table.
  $("p-holdings").innerHTML =
    `<thead><tr><th>Stock</th><th>Sector</th><th>Qty</th><th>Avg cost</th><th>LTP</th><th>Value</th><th>P&amp;L</th><th>%</th><th>Weight</th></tr></thead><tbody>` +
    [...open].sort((a, b) => b.value - a.value).map((p) =>
      `<tr><td>${esc(p.symbol)}</td><td>${esc(p.sector)}</td><td>${p.qty}</td><td>${rs(p.cost / p.qty)}</td><td>${rs(p.ltp)}</td><td>${rs(p.value)}</td><td class="${tone(p.mtm)}">${rs(p.mtm)}</td><td class="${tone(p.mtm)}">${((p.mtm / p.cost) * 100).toFixed(1)}%</td><td>${((p.value / s.value) * 100).toFixed(1)}%</td></tr>`
    ).join("") + `</tbody>`;
}

// ---------- Events ----------
const note = $("snap-note");
const change = (next, message) => {
  const before = snaps;
  snaps = next;
  save(); render();
  offerUndo(note, message, before.length ? () => { snaps = before; save(); render(); } : null);
};

async function loadMine() {
  const files = await Promise.all([1, 2, 3].map(async (i) => {
    const r = await fetch(`data/snapshot-${i}.csv`);
    if (!r.ok) throw new Error("not found");
    return { label: `Snapshot ${i}`, text: await r.text() };
  }));
  return files;
}

$("snap-import").addEventListener("change", async (e) => {
  const files = [...e.target.files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const good = [], bad = [];
  for (const f of files) {
    const text = await f.text();
    try { parseSnapshot(text); good.push({ label: f.name.replace(/\.csv$/i, ""), text }); }
    catch { bad.push(f.name); }
  }
  e.target.value = "";
  const parts = [];
  if (good.length) parts.push(`Imported ${good.length} ${good.length === 1 ? "file" : "files"}.`);
  if (bad.length) parts.push(`${bad.join(", ")} isn't an NSE SMART portfolio export, so it was skipped.`);
  if (good.length) change([...snaps, ...good], parts.join(" "));
  else note.textContent = parts.join(" ");
});
$("snap-demo").addEventListener("click", async () => {
  try { change(await loadMine(), "Showing my simulated portfolio."); }
  catch { note.textContent = "That didn't load. Check your connection and try again."; }
});
$("snap-clear").addEventListener("click", () => {
  if (snaps.length) change([], "Removed every snapshot.");
});
$("snap-list").addEventListener("change", (e) => {
  const i = e.target.dataset.label;
  if (i == null) return;
  snaps[i].label = e.target.value.trim() || snaps[i].label;
  save(); render();
});
$("snap-list").addEventListener("click", (e) => {
  const rm = e.target.dataset.rm, up = e.target.dataset.up;
  if (rm != null) return change(snaps.filter((_, i) => i !== Number(rm)), `Removed ${snaps[rm].label}.`);
  if (up == null || up < 1) return;
  [snaps[up - 1], snaps[up]] = [snaps[up], snaps[up - 1]];
  save(); render();
});

render();
// A first visit opens on my own portfolio, so there is something to look at.
if (firstVisit) loadMine().then((mine) => { if (!snaps.length) { snaps = mine; save(); render(); } }).catch(() => {});
