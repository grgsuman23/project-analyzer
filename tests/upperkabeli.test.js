import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractFields, mergeExtractions } from "../assets/js/extract.js";

const page = readFileSync(new URL("./fixtures/upperkabeli.txt", import.meta.url), "utf8");
const home = readFileSync(new URL("./fixtures/upperkabeli-home.txt", import.meta.url), "utf8");

test("card layout (label line, value line) and date-first timeline — Upper Kabeli", () => {
  const f = extractFields(page, "project page");
  const v = (k) => f[k]?.value;
  assert.equal(v("name"), "Upper Kabeli Hydropower Project");
  assert.equal(v("mw"), 28.1);
  assert.equal(v("type"), "ROR");
  assert.equal(v("district"), "Taplejung");
  assert.equal(v("river"), "Kabeli Khola");
  assert.equal(v("grossHead"), 192.1);
  assert.equal(v("designDischarge"), 17.29);
  assert.equal(v("energyGWh"), 169.75);
  assert.equal(v("dryGWh"), 52.17);
  assert.equal(v("ppaStatus"), "signed");
  assert.equal(v("ppaDate"), "2023-07-01");
  assert.equal(v("genLicenceDate"), "2022-01-01");
  assert.equal(v("rcod"), "2027-01-01");
  assert.equal(v("fcStatus"), "yes");
  assert.equal(v("headraceType"), "tunnel");
  assert.equal(v("headraceKm"), 5);
  assert.equal(v("epcContractor"), "Infra Pro Construction");
});

test("home page: company, promoter, equity share, stage", () => {
  const f = extractFields(home, "home");
  const v = (k) => f[k]?.value;
  assert.equal(v("company"), "Peace Energy Company");
  assert.equal(v("promoterGroup"), "TeslaHydro USA");
  assert.equal(v("debtPct"), 75);
  assert.equal(v("stage"), "construction");
  assert.notEqual(v("name"), "Future with Clean Hydropower");
});
