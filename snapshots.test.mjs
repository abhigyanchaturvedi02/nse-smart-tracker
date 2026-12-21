import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseSnapshot, summariseSnapshot, sectorMix, diff } from "./snapshots.js";

const load = (i) => parseSnapshot(readFileSync(new URL(`./data/snapshot-${i}.csv`, import.meta.url), "utf8"));
const [s1, s2, s3] = [1, 2, 3].map(load);

// Parsing: HTML-escaped M&M is decoded, "EQ NL" suffix dropped.
assert.ok(s1.some((p) => p.symbol === "M&M"));
assert.ok(s1.every((p) => !/EQ/.test(p.symbol)));

// Summary maths matches the export's own MTM column.
const sum = summariseSnapshot(s3);
assert.equal(sum.open, 27);
assert.equal(Math.round(sum.unrealised), 65995);
assert.ok(Math.abs(sum.value - sum.invested - sum.unrealised) < 1);

// Sector mix adds to 100%.
const mix = sectorMix(s3);
assert.ok(Math.abs(mix.reduce((s, m) => s + m.pct, 0) - 100) < 1e-9);
assert.ok(!mix.some((m) => m.sector === "Other"));

// Changes: snapshot 1 -> 2 adds UFLEX, doubles M&M, exits IRCTC.
const d = diff(s1, s2);
assert.ok(d.added.some((x) => x.symbol === "UFLEX"));
assert.ok(d.increased.some((x) => x.symbol === "M&M" && x.from === 50 && x.to === 100));
assert.ok(d.exited.some((x) => x.symbol === "IRCTC"));
// Snapshot 2 -> 3 exits Oberoi Realty.
assert.ok(diff(s2, s3).exited.some((x) => x.symbol === "OBEROIRLTY"));

assert.throws(() => parseSnapshot("a,b\n1,2"));
console.log("all tests passed");
