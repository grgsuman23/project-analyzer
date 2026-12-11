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

test("monthly progress report tables (weighted progress, BS dates)", () => {
  const t = `Power Purchase Agreement (PPA) 2080/04/02 3 Generation License issuance date 2078-10-05 4 License validity 2113-10-04 5 Required Commercial Operation Date 2083/09/17 Upper Kabeli Hydropower Project
OVERALL PROGRESS STATUS OF THE PROJECT
Table 8: Individual and avserage progress up to Bhadra 2083.
S.N.   Description   Weighted   Individual   In Average   Remarks
3   Civil Works   57.00%   80.20%   45.7%
6   Transmission Line   4.00%   75.00%   3.0%
Total Progress   100.00%   81.6%`;
  const f = extractFields(t, "MPR");
  assert.equal(f.progressPct.value, 81.6);
  assert.equal(f.txProgressPct.value, 75);
  assert.match(f.rcod.value, /^202[67]-(12|01)-/); // 2083/09/17 BS ≈ 1 Jan 2027
  assert.match(f.genLicenceDate.value, /^2022-01-/);
  assert.match(f.genLicenceExpiry.value, /^2057-/);
});
