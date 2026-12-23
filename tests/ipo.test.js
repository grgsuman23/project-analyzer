import test from "node:test";
import assert from "node:assert/strict";
import { coreWords, findInSebon, ipoFields } from "../assets/js/ipo.js";

const PIPE = `Stage 1: IPO Application Received (79 applications)
1   Maruti Cements Ltd. (
For Local and General
Public) Manufacturing Premium 11,600,000 4,941,600,000 Nabil Investment
Banking Limited 2080/09/26
Stage 4: Reply Received (20 applications)
10 Numbur Himalaya
Hydropower Limited (For Local and General Public along with premium@218) Hydropower Premium 3,006,202 655,352,036 Laxmi Sunrise Capital Limited 2081/09/07 — — Compliance report received
11 United Mewa Khola Hydropower Limited Hydropower Par 12,300,000 1,230,000,000 Citizens Capital Limited 2081/09/11`;

test("core words treat hydro variants alike and drop legal words", () => {
  assert.deepEqual(coreWords("Joshi Hydropower Development Company Ltd."), ["joshi", "hydro"]);
  assert.deepEqual(coreWords("K.B.N.R Isuwa Power Limited"), ["kbnr", "isuwa", "power"]);
});

test("finds a company in the SEBON pipeline with its stage", () => {
  const r = findInSebon(PIPE, "Numbur Himalaya Hydropower Ltd", "pipeline");
  assert.equal(r.stage.n, 4);
  assert.match(r.stage.label, /Reply Received/);
  assert.equal(r.pricing, "Premium");
  assert.equal(r.date, "2081/09/07");
  assert.match(r.manager, /Laxmi Sunrise Capital Limited/);
  const f = ipoFields({ pipeline: r, pipelineTitle: "2083/08/09" });
  assert.equal(f.fields.ipoStatus.value, "pipeline");
  assert.equal(f.fields.yearsToIPO.value, "1");
});

test("does not confuse different companies", () => {
  assert.equal(findInSebon(PIPE, "Mewa Khola Hydropower Limited", "pipeline"), null); // only "United Mewa Khola" is listed
  assert.ok(findInSebon(PIPE, "United Mewa Khola Hydropower Ltd", "pipeline"));
  assert.equal(findInSebon(PIPE, "Peoples Power Limited", "pipeline"), null);
  assert.equal(findInSebon(PIPE, "Himalaya Power", "pipeline"), null);
});

test("listed and not-found outcomes", () => {
  assert.equal(ipoFields({ listed: { symbol: "MKHL", name: "Mai Khola Hydropower Limited", ltp: 492 } }).fields.ipoStatus.value, "listed");
  assert.equal(ipoFields({ searched: true }).fields.ipoStatus.value, "not_yet");
});

test("pipeline hit records the SEBON stage and application date", () => {
  const r = findInSebon(PIPE, "Numbur Himalaya Hydropower Ltd", "pipeline");
  const f = ipoFields({ pipeline: r, pipelineTitle: "2083/08/09" }).fields;
  assert.equal(f.ipoStage.value, "4");
  assert.match(f.ipoAppliedDate.value, /^2024-12-2\d$/); // 2081/09/07 BS ≈ 22 Dec 2024
});

// SEBON stage-wise list, 2083/09/07 (22 Dec 2026) — row layout as pdf.js reads it
const PIPE2 = `Stage 1: IPO Application Received (80 applications)
72   Hotel Siraichuli
Limited (For General
Public)
Hotels and
Tourism
Par   1,500,000   150,000,000   Nabil Investment
Banking Limited
2083/06/07   —   —   Application along with
Compliance Report
Obtained   142.45   Not Applicable
73   Sasha Engineering
Hydropower Limited
(For Local and
General Public)
Hydropower   Par   3,100,000   310,000,000   NIMB Ace Capital
Limited
2083/06/07   —   —   Application along with
Compliance Report
Obtained   203.94   —
74   Peace Energy
Company Limited
(For Local and
General Public)
Hydropower   Par`;

test("finds a company listed under a longer registered name (Sasha Hydropower -> Sasha Engineering Hydropower)", () => {
  for (const n of ["Sasha Engineering Hydropower Limited", "Sasha Hydropower Pvt. Ltd.", "Sasha Hydro Power", "Sasha Engineering Hydropower Ltd. (SEHL)"]) {
    const r = findInSebon(PIPE2, n, "pipeline");
    assert.ok(r, n);
    assert.equal(r.stage.n, 1, n);
    assert.match(r.snippet, /^Sasha Engineering/, n);
    assert.equal(r.date, "2083/06/07", n);
  }
  // a different company sharing only a word is not matched
  assert.equal(findInSebon(PIPE2, "Peace Hydropower Limited", "pipeline"), null);
  assert.equal(findInSebon(PIPE2, "Siraichuli Hydropower Limited", "pipeline"), null);
});
