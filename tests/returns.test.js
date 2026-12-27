import test from "node:test";
import assert from "node:assert/strict";
import { analyse, irrAt, model, priceGuide, exitTable, mergeSettings, uniqueEvidence, coreFields } from "../assets/js/engine.js";
import { extractFields } from "../assets/js/extract.js";
import { nextSteps } from "../assets/js/advice.js";

const P = { name: "T", mw: 25, type: "ROR", district: "Ilam", energyGWh: 150, dryGWh: 50, costCr: 490, debtPct: 70, interestPct: 7, ppaStatus: "signed", genLicenceDate: "2018-01-01", entryPrice: 150, faceValue: 100, yearsToIPO: 1 };
const iso = (y) => new Date(Date.now() + y * 365.25 * 864e5).toISOString().slice(0, 10);

test("irrAt handles fractional years", () => {
  assert.ok(Math.abs(irrAt([{ t: 0, c: -100 }, { t: 0.5, c: 110 }]) - 21) < 0.01);
});
test("paying the guide price earns exactly the target return", () => {
  for (const d of [{ ...P, stage: "operating", codDate: iso(-2.5) }, { ...P, stage: "construction", progressPct: 60, rcod: iso(1) }]) {
    const a = analyse(d, {});
    for (const g of priceGuide(a.fin, [12, 15])) {
      const m = model(d, mergeSettings({}), { entryMult: g.price / 100 });
      assert.ok(Math.abs(m.investorIRR - g.target) < 0.01, `${m.investorIRR} vs ${g.target}`);
    }
  }
});
test("waiting for COD lowers the buyer's return; the first cash comes after COD", () => {
  const near = analyse({ ...P, stage: "construction", rcod: iso(0.5) }, {}).fin, far = analyse({ ...P, stage: "construction", rcod: iso(3) }, {}).fin;
  assert.ok(near.investorIRR > far.investorIRR);
  assert.ok(Math.abs(far.perShare[0].t - 4) < 0.02);
});
test("an operating plant's buyer gets only the years that are left", () => {
  const f = analyse({ ...P, stage: "operating", codDate: iso(-5.5) }, {}).fin;
  assert.equal(f.perShare.length, f.years - 5);
  assert.ok(Math.abs(f.perShare[0].t - 0.5) < 0.02);
  assert.ok(!analyse({ ...P, stage: "operating", codDate: iso(-2) }, {}).scenarios.some((x) => x.id === "cost" || x.id === "delay"));
});
test("exit table: a higher market price gives a higher return", () => {
  const a = analyse({ ...P, stage: "operating", codDate: iso(-2) }, {});
  const t = exitTable(a.fin, 150, a.derived.yearsToLiquidity);
  assert.equal(t.length, 4); assert.ok(t[3].irr > t[1].irr);
});
test("the same finding in several documents is penalised once", () => {
  const e = { kind: "flag", pillar: "technical", label: "Flood damage", severity: "medium", confirmed: true };
  assert.equal(uniqueEvidence([e, { ...e }, { ...e, severity: "high" }]).length, 1);
  assert.equal(analyse(P, {}, [e]).composite, analyse(P, {}, [e, { ...e }, { ...e }]).composite);
});
test("key inputs and next steps fit the stage", () => {
  assert.ok(coreFields({ stage: "operating" }).includes("codDate") && !coreFields({ stage: "operating" }).includes("rcod"));
  const a = analyse({ ...P, stage: "construction", rating: "[ICRANP-IR] B" }, {}), n = nextSteps(a);
  assert.ok(n.data.some((x) => x.id === "rcod")); assert.ok(n.risks.some((x) => x.id === "rating"));
  assert.ok(a.lost.every((x, i) => !i || a.lost[i - 1].points >= x.points));
});
test("figures that look too good are flagged for checking, ordinary ones are not", () => {
  const isuwa = analyse({ mw: 97.2, type: "PROR", energyGWh: 674.3, dryGWh: 262.54, costCr: 1339, peakingHours: 6 }, {});
  assert.equal(isuwa.cautions.length, 3);
  assert.equal(analyse(P, {}).cautions.length, 0);
});
test("a company called Snow Rivers Limited is not a river", () => {
  assert.equal(extractFields("combining the energy from Snow Rivers Limited's operational 13.5 MW plant", "x").river, undefined);
  assert.equal(extractFields("The plant uses water of the Isuwa Khola in Sankhuwasabha", "x").river.value, "Isuwa Khola");
});
test("the yearly statement ties: profit, cash and loan balance", () => {
  const f = analyse({ ...P, stage: "construction", rcod: iso(1) }, {}).fin;
  for (const r of f.rows) assert.ok(Math.abs(r.profit + r.dep - r.principal - r.equityCF) < 1e-9);
  assert.ok(Math.abs(f.rows.reduce((x, r) => x + r.principal, 0) - f.debt) < 1e-6);
  assert.ok(f.rows[f.tenor - 1].balance < 1e-6);
  const e = f.energy; assert.ok(Math.abs((e.dry * e.dryRate + e.wet * e.wetRate) / 10 + e.premiumCr - f.rev1) < 1e-9);
  assert.ok(Math.abs(f.om1 + f.insurance - f.rows[0].om) < 1e-9);
});
