import test from "node:test";
import assert from "node:assert/strict";
import { extractFields, normalise } from "../assets/js/extract.js";
// wording and broken spacing as pdf.js reads CARE's Surya Holding (Upper Mewa Khola) rationale, December 2025
const T = `installed capacity of 31.92 MW. Total contracted energy is \n188.86 million units (MU) annually with dry to wet energy mix of ~30:70 i.e., dry energy of 56.95 MU and wet   energy of \n131.91 MU . The t otal \nestimated   cost of project   is   Rs.   6,370   Mn (Rs.   199   Mn per MW) which is proposed to be financed in debt equity ratio of \n7 5 :2 5   (Rs.   4,777   Mn debt). ~ 8.34 % financial progress \nhas been achieved as on mid - November   2025. Tariff rates as per PPA is Rs. 4.80 per kWh for wet season which extends from June to November and Rs. 8.40 \nper kWh for dry   season   which extends from December to May.`;
const val = (t) => Object.fromEntries(Object.entries(extractFields(normalise(t), "care.pdf")).map(([k, v]) => [k, v.value]));
test("CARE wording: dry energy in MU, split debt ratio, season months, financial progress", () => {
  const f = val(T);
  assert.equal(f.energyGWh, 188.86); assert.equal(f.dryGWh, 56.95); assert.equal(f.debtPct, 75);
  assert.equal(f.dryMonths, "6"); assert.equal(f.progressPct, 8.34); assert.equal(f.costCr, 637); assert.equal(f.stage, "construction");
});
test("a dry-to-wet ratio alone gives the dry energy", () => {
  assert.equal(val("Total contracted energy is 200 million units (MU) annually with dry to wet energy mix of ~30:70.").dryGWh, 60);
});
