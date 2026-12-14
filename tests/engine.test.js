import test from "node:test";
import assert from "node:assert/strict";
import { analyse, irr, interp, comparePeers } from "../assets/js/engine.js";
import { SEED_PEERS, ratingScore } from "../assets/js/benchmarks.js";

const base = { name: "T", mw: 25, type: "ROR", district: "Lamjung", stage: "construction", progressPct: 45, energyGWh: 140, dryGWh: 40, costCr: 525, debtPct: 70, interestPct: 9.5, tenorYrs: 12, ppaStatus: "signed", ppaType: "take_or_pay", rcod: "2029-07-15", genLicenceDate: "2023-01-01", fcStatus: "yes", substationStatus: "existing", txLineKm: 8, promoterMW: 20, promoterProjects: 1, promoterYears: 6, promoterDelays: "some", roadAccess: "yes", entryPrice: 100, faceValue: 100, ipoStatus: "not_yet", yearsToIPO: 2, eiaStatus: "yes", landStatus: "done", epcType: "multi" };

test("irr and interp", () => {
  assert.ok(Math.abs(irr([-100, 110]) - 10) < 0.01);
  assert.equal(interp([[0, 0], [10, 100]], 5), 50);
  assert.equal(interp([[0, 0], [10, 100]], 20), 100);
});

test("rating scores", () => {
  assert.equal(ratingScore("[ICRANP-IR] BBB-"), 64);
  assert.equal(ratingScore("CARE-NP A"), 82);
  assert.equal(ratingScore("ICRA IPO Grade 4+"), 45);
  assert.equal(ratingScore("[ICRANP] LBB"), 50);
});

test("typical project is investable, all pillars scored", () => {
  const a = analyse(base, {});
  assert.ok(a.composite >= 65 && a.composite < 85, String(a.composite));
  assert.equal(a.pillars.filter((p) => p.score === null).length, 0);
  assert.ok(["inv", "strong"].includes(a.verdict.code));
  assert.ok(a.fin.minDSCR > 1);
});

test("missing PPA is a knock-out", () => {
  const a = analyse({ ...base, ppaStatus: "applied", ppaType: "" }, {});
  assert.equal(a.verdict.code, "ko");
});

test("take-and-pay knock-out can be switched off", () => {
  const p = { ...base, ppaType: "take_and_pay" };
  assert.equal(analyse(p, {}).verdict.code, "ko");
  assert.notEqual(analyse(p, { knockouts: { takeAndPay: false } }).verdict.code, "ko");
});

test("expensive weak project scores lower and gets red flags", () => {
  const weak = { ...base, costCr: 720, energyGWh: 115, dryGWh: 25, substationStatus: "planned", promoterMW: 0, promoterProjects: 0, district: "Sankhuwasabha" };
  const a = analyse(weak, {});
  const b = analyse(base, {});
  assert.ok(a.composite < b.composite - 15);
  assert.ok(a.redFlags.some((f) => f.label === "Cost per MW"));
});

test("entry premium lowers investor IRR", () => {
  const a = analyse({ ...base, entryPrice: 200 }, {});
  assert.ok(a.fin.investorIRR < a.fin.equityIRR);
});

test("peer comparison", () => {
  const c = comparePeers({ costPerMW: 21, plf: 64, dryShare: 28.6, debtPct: 70, mw: 25 }, SEED_PEERS);
  const cost = c.find((x) => x.id === "costPerMW");
  assert.ok(cost.n >= 8);
  assert.ok(cost.percentile !== null && cost.percentile >= 0 && cost.percentile <= 100);
});

test("thin data gives provisional verdict", () => {
  const a = analyse({ name: "X", mw: 10, costCr: 200, energyGWh: 60, ppaStatus: "signed" }, {});
  assert.equal(a.verdict.code, "data");
});

test("IPO stage is scored: later SEBON stages score higher, stuck applications lose points", async () => {
  const { analyse } = await import("../assets/js/engine.js");
  const base = { mw: 11, type: "ROR", energyGWh: 69, dryGWh: 24, costCr: 218, stage: "construction", ppaStatus: "signed", ipoStatus: "pipeline" };
  const sc = (extra) => analyse({ ...base, ...extra }).metrics.find((m) => m.id === "ipoStage");
  assert.equal(sc({ ipoStage: "1" }).score, 35);
  assert.equal(sc({ ipoStage: "4" }).score, 65);
  assert.equal(sc({ ipoStage: "approved" }).score, 90);
  assert.equal(sc({ ipoStatus: "listed" }).score, 100);
  assert.equal(sc({ ipoStage: "1", ipoAppliedDate: "2023-01-10" }).score, 20); // pending ~4 years at Stage 1
  const liq = analyse({ ...base, ipoStage: "1" }).metrics.find((m) => m.id === "liquidity");
  assert.equal(liq.value, 5); // 2 years to IPO + 3-year promoter lock-in
});

test("operating plants: stage 100, track record, actual vs contract generation, delay frozen at COD", async () => {
  const { analyse } = await import("../assets/js/engine.js");
  const base = { mw: 11, type: "ROR", energyGWh: 69.34, dryGWh: 23.9, costCr: 218, ppaStatus: "signed", stage: "operating", rcod: "2025-05-08" };
  const m = (d, id) => analyse(d).metrics.find((x) => x.id === id);
  assert.equal(m(base, "stage").score, 100);
  const twoYrs = new Date(Date.now() - 2 * 365.25 * 864e5).toISOString().slice(0, 10);
  assert.equal(m({ ...base, codDate: twoYrs }, "opYears").score, 90);
  assert.equal(m({ ...base, actualGWh: 69.34 }, "generation").score, 100);
  assert.equal(m({ ...base, actualGWh: 55.5 }, "generation").score, 45); // 80% of contract
  const late = m({ ...base, codDate: "2026-11-27" }, "late");
  assert.ok(late.value > 18 && late.value < 20, "≈19 months late at COD vs RCOD");
});

test("an original RCOD that has passed (extension only applied for) counts as the RCOD in force", async () => {
  const { analyse } = await import("../assets/js/engine.js");
  const a = analyse({ mw: 37.6, type: "ROR", energyGWh: 218, dryGWh: 67, costCr: 752, ppaStatus: "signed", stage: "construction", progressPct: 90, rcodOriginal: "2022-04-07", genLicenceDate: "2012-09-06" });
  assert.ok(a.knockouts.some((k) => /Required COD has passed/.test(k)));
  assert.ok(a.derived.licenceYearsAtCOD < 21 && a.derived.licenceYearsAtCOD > 18, "licence life counted from today, not from the missed RCOD");
});

test("dry-energy mix is a strength only above 33%", async () => {
  const { analyse } = await import("../assets/js/engine.js");
  const base = { mw: 10, type: "ROR", energyGWh: 60, costCr: 220, ppaStatus: "signed", stage: "construction" };
  const st = (dry) => analyse({ ...base, dryGWh: dry }).strengths.some((x) => /Dry-season share/.test(x.label));
  assert.equal(st(19.8), false); // 33%
  assert.equal(st(18), false);   // 30%
  assert.equal(st(20.4), true);  // 34%
});
