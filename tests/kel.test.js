import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractFields } from "../assets/js/extract.js";

test("Kabeli Energy site: project districts not the Kathmandu office, new type after a design change, progress, parent", () => {
  const f = extractFields(readFileSync(new URL("./fixtures/kel.txt", import.meta.url), "utf8"), "kel.com.np");
  const v = (k) => f[k]?.value;
  assert.equal(v("district"), "Panchthar");
  assert.equal(v("type"), "ROR");
  assert.equal(v("mw"), 37.6);
  assert.equal(v("energyGWh"), 218.254);
  assert.equal(v("designDischarge"), 37.73);
  assert.equal(v("headraceKm"), 4.327);
  assert.equal(v("headraceType"), "tunnel");
  assert.equal(v("progressPct"), 90);
  assert.equal(v("promoterGroup"), "Arun Kabeli Power Limited");
  assert.notEqual(v("stage"), "operating");
});
