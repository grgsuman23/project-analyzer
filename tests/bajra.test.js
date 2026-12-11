import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractFields } from "../assets/js/extract.js";

test("JSON feed of a single-page site (Bajra Madi) read as label: value lines", () => {
  const f = extractFields(readFileSync(new URL("./fixtures/bajra.txt", import.meta.url), "utf8"), "bajraenergyventures.com");
  const v = (k) => f[k]?.value;
  assert.equal(v("mw"), 31);
  assert.equal(v("type"), "ROR");
  assert.equal(v("district"), "Kaski");
  assert.equal(v("netHead"), 145.15);
  assert.equal(v("grossHead"), 152.6);
  assert.equal(v("energyGWh"), 182.6);
  assert.equal(v("headraceKm"), 5.6);
  assert.equal(v("headraceType"), "tunnel");
  assert.equal(v("penstockKm"), 0.33);
  assert.equal(v("txLineKm"), 10);
  assert.equal(v("ppaStatus"), "signed");
  assert.equal(v("rcod"), "2028-10-18");
  assert.equal(v("stage"), "construction");
  assert.equal(v("company"), "Bajra Energy Ventures Pvt. Ltd.");
});
