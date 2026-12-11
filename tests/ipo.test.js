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
