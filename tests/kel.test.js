import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { extractFields, normalise } from "../assets/js/extract.js";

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

test("CARE rationale for Kabeli Energy: BB-, expired RCOD pending extension, seasonal tariffs, energy in MU", () => {
  const t = `CARE Ratings Nepal Limited (CRNL) has assigned the rating of 'CARE - NP BB - [Double B Minus ]' to the long - term bank facilities of Kabeli Energy Limited ( KE L).
The estimated cost of the project is Rs. 7,520 Mn for total installed capacity of 37.60 MW (Rs. 200 Mn per MW ) which is proposed to be financed in Debt equity ratio of 60:40.
T he project's Required Commercial Operation Date (RCOD) was April 07, 2022. KEL has applied for extension of the RCOD for which the approval is pending from NEA.
The tariff for wet season (Mid - April to Mid - December) is Rs 4.80 p er kWh and for dry season (Mid - December to Mid - April) is Rs 8.40 per kWh with 3% escalation.
The contracted energy for the project is 218.36 million units (MU) (i.e. 67.21 M U for dry season and 151.15 MU for wet season), at contracted PLF of 66.29%.`;
  const f = extractFields(t, "CARE");
  assert.equal(f.rating.value, "CARE-NP BB-");
  assert.equal(f.rcodOriginal.value, "2022-04-07");
  assert.equal(f.rcod, undefined);
  assert.equal(f.wetRate.value, 4.8);
  assert.equal(f.dryRate.value, 8.4);
  assert.equal(f.dryGWh.value, 67.21);
  assert.equal(f.costCr.value, 752);
});

test("a rating rationale outranks a company website; template pages lose ties", async () => {
  const { mergeExtractions } = await import("../assets/js/extract.js");
  const site = { mw: { value: 25, confidence: "high", w: -1 }, energyGWh: { value: 140, confidence: "low", w: -1 } };
  const icra = { mw: { value: 30, confidence: "medium", w: 2 }, costCr: { value: 673.1, confidence: "high", w: 2 } };
  const m = mergeExtractions([site, icra]);
  assert.equal(m.mw.value, 30);
  assert.equal(m.costCr.value, 673.1);
  const plain = mergeExtractions([{ mw: { value: 25, confidence: "high", w: 0 } }, { mw: { value: 30, confidence: "medium", w: 2 } }]);
  assert.equal(plain.mw.value, 30);
  const low = mergeExtractions([{ mw: { value: 25, confidence: "medium", w: 0 } }, { mw: { value: 30, confidence: "low", w: 2 } }]);
  assert.equal(low.mw.value, 25, "a weak count-based figure from a rating PDF does not override an explicit website figure");
});

test("ICRA PDF text with split words and spaced hyphens (Sasha Engineering, Khani Khola)", async () => {
  const { extractFields, normalise } = await import("../assets/js/extract.js");
  const t = normalise("R ationale T he rating actions remain constrained by a further 15% cost escalations in the company's 30 - MW Khani Khola (Dolakha) H ydropower P roject ( HPP ). The latest estimated project cost is NPR 6,731 million (NPR ~ 224 million/MW) , ~80% of which is debt financed.");
  const f = extractFields(t, "ICRA");
  assert.equal(f.mw.value, 30);
  assert.notEqual(f.mw.confidence, "low");
  assert.equal(f.costCr.value, 673.1);
  assert.match(f.name.value, /Khani Khola/);
});

test("ICRA rationale for Tamor Energy: named project from lower-case prose; cost from a per-MW budget", async () => {
  const { extractFields, normalise } = await import("../assets/js/extract.js");
  const t = normalise("R ationale The rating action s factor in the satisfactory progress in the company's under construction 285 - MW Upper Tamor hydropower project (HPP) , a peaking run - of - river (PROR) project. The ratings also draw comfort from the signed PPA for ~255 - MW capacity (generation licence of 285MW). Risks of time/cost escalations (budgeted at NPR 200 million/MW; NPR 34.5 million/GWh). The group also has the 90 - MW Hewa Khola 'A' HPP under Panchathar Power Company Limited and the 44 - MW Super Madi HPP under Super Madi Hydropower Limited. The 285 MW project.");
  const f = extractFields(t, "ICRA");
  assert.equal(f.mw.value, 285);
  assert.equal(f.name.value, "Upper Tamor Hydropower Project");
  assert.equal(f.costCr.value, 5700);
});

test("peaking share is not mistaken for the dry-season share", async () => {
  const { extractFields, normalise } = await import("../assets/js/extract.js");
  const f = extractFields(normalise("The project has contract energy of 1,480GWh at plant load factor of ~ 66%. Better tariffs given its peaking capacity (~26% higher rate for 4 - 6 hours peaking, against non - peaking dry energy rate; ~1 8 % of annual energy is expected to avail this, as per the PPA). Design discharge of 68.64 m 3 /s and gross head of 464 metres."), "ICRA");
  assert.equal(f.energyGWh.value, 1480);
  assert.equal(f.dryGWh, undefined);
});

test("debt share written as a mix or 'of which is debt financed'", async () => {
  const { extractFields } = await import("../assets/js/extract.js");
  assert.equal(extractFields("budgeted at NPR 200 million/MW with a relatively lower debt mix of ~59 % as against up to 75%", "x").debtPct.value, 59);
  assert.equal(extractFields("The latest estimated project cost is NPR 6,731 million, ~80% of which is debt financed.", "x").debtPct.value, 80);
});

test("company-wide totals across several plants (Him Parbat: 5.5 MW + 20 MW)", async () => {
  const { extractFields, normalise } = await import("../assets/js/extract.js");
  const t = normalise("Both t he projects ( 5.5MW Sagu Khola - I HPP and 20MW Sagu Khola HPP ) were completed at a relatively lower consolidated cost of ~NPR 194 million per MW. O ut of the two projects aggregating 25.5 MW, the 5.5 MW Sagu Khola - 1 HPP is in operation since July 24, 2025 , followed by the 20MW Sagu Khola HPP s ince October 11, 2025. As per the PPA, the total annual saleable energy of both the project s is ~150 GWh with a dry energy mix of ~ 30%. The projects were completed at a consolidated cost of ~NPR 4,940 million (~NPR 194 million/MW; ~NPR 33million/GWh) and were funded in a debt - to - equity ratio of ~66:34.");
  const f = extractFields(t, "ICRA");
  assert.equal(f.mw.value, 25.5);
  assert.equal(f.energyGWh.value, 150);
  assert.equal(f.dryGWh.value, 45);
  assert.equal(f.costCr.value, 494);
  assert.equal(f.stage.value, "operating");
});

test("impossible figure combinations are flagged and the model is switched off", async () => {
  const { analyse } = await import("../assets/js/engine.js");
  const a = analyse({ mw: 5.5, type: "ROR", energyGWh: 150, dryGWh: 45, costCr: 106.7, ppaStatus: "signed", stage: "operating" });
  assert.ok(a.dataIssues.some((x) => /more than 5.5 MW can produce/.test(x)));
  assert.equal(a.fin, null);
  const ok = analyse({ mw: 25.5, type: "ROR", energyGWh: 150, dryGWh: 45, costCr: 494, ppaStatus: "signed", stage: "operating" });
  assert.equal(ok.dataIssues.length, 0);
  assert.ok(ok.fin.minDSCR < 4);
});

test("withdrawn ratings are ignored; spaced 'BB +'; rating agency boilerplate is not the group", async () => {
  const { extractFields, normalise } = await import("../assets/js/extract.js");
  const w = extractFields(normalise("Rating Withdrawn. CARE Ratings Nepal Limited (CRNL) has withdrawn the rating of CARE-NP B+ assigned to the bank facilities of Him Parbat Hydropower Limited."), "CARE");
  assert.equal(w.rating, undefined);
  const i = extractFields(normalise("Him Parbat Hydropower Limited: Rating upgraded to [ICRANP - IR] BB + August 13, 2026. About ICRA Nepal Limited: ICRA Nepal Limited, the first Credit Rating Agency of Nepal, is a subsidiary of ICRA Limited (ICRA) of India."), "ICRA");
  assert.equal(i.rating.value, "[ICRANP-IR] BB+");
  assert.equal(i.groupCompanies, undefined);
});

test("Habitat Power: unitless energy rows on the site; split money and 'debt - to - equity' in the CARE PDF", async () => {
  const { extractFields, normalise } = await import("../assets/js/extract.js");
  const site = extractFields(normalise(" Salient Features\n Type of Scheme\n Run-of-river\n Gross Head\n 206.9 m\n Installed Capacity\n 9.9 MW\n PPA Capacity\n 9.4 MW\n Average Annual Energy after Outage\n 54.54\n Deemed Wet Energy\n 38.054\n Deemed Dry Energy\n 16.495\n"), "site");
  assert.equal(site.mw.value, 9.9);
  assert.equal(site.energyGWh.value, 54.54);
  assert.equal(site.dryGWh.value, 16.495);
  const care = extractFields(normalise("Estimated cost of the project has been revised to Rs. 2, 450 Mn (Rs. 2 48 Mn per MW), which is proposed to be funded in a debt - to - equity ratio of 69 : 31 (i.e. Rs. 1, 70 0 Mn term loan and Rs. 75 0 Mn equity)."), "CARE");
  assert.equal(care.costCr.value, 245);
  assert.equal(care.debtPct.value, 69);
});

test("figures from a different plant of the same company are not mixed in (Sahas Urja: 86 MW vs 341 MW)", async () => {
  const { mergeFocused } = await import("../assets/js/extract.js");
  const solu = { mw: { value: 86, confidence: "high", w: 0 }, energyGWh: { value: 520.2, confidence: "medium", w: 0 }, dryGWh: { value: 100.27, confidence: "medium", w: 0 } };
  const budhi = { mw: { value: 341, confidence: "high", w: 0 }, energyGWh: { value: 1867.77, confidence: "high", w: 0 }, costCr: { value: 7000, confidence: "high", w: 0 } };
  const icra = { mw: { value: 86, confidence: "high", w: 2 }, company: { value: "Sahas Urja Limited", confidence: "high", w: 2 }, costCr: { value: 1479.2, confidence: "high", w: 2 } };
  const m = mergeFocused([solu, budhi, icra]);
  assert.equal(m.mw.value, 86);
  assert.equal(m.energyGWh.value, 520.2);
  assert.equal(m.costCr.value, 1479.2);
  assert.equal(m.company.value, "Sahas Urja Limited");
});

test("'Dry- 100.27 GWh, Wet- 419.93 GWh'", async () => {
  const { extractFields } = await import("../assets/js/extract.js");
  const f = extractFields("Power and Energy Generation Mean annual energy per year 520.20 GWh (Dry- 100.27 GWh, Wet- 419.93 GWh)", "site");
  assert.equal(f.energyGWh.value, 520.2);
  assert.equal(f.dryGWh.value, 100.27);
});

test("a pipeline project in an 'operational aspects' sentence is not promoter operating MW", async () => {
  const { extractFields } = await import("../assets/js/extract.js");
  const f = extractFields("The ratings also continue to factor in the company's experienced promoters and key management personnel, which cushions the project's operational and maintenance aspects, as well as the constructional aspects for the 341 MW Budhi Gandaki project.", "ICRA");
  assert.equal(f.promoterMW, undefined);
});

test("without a rating rationale, the plant most documents describe is chosen", async () => {
  const { mergeFocused } = await import("../assets/js/extract.js");
  const docs = [
    { mw: { value: 341, confidence: "high", w: 0 }, energyGWh: { value: 1867.77, confidence: "high", w: 0 } }, // home page leads with the pipeline project
    { mw: { value: 86, confidence: "medium", w: 0 } }, { mw: { value: 86, confidence: "medium", w: 0 } },
    { mw: { value: 341, confidence: "high", w: 1 } },
    { mw: { value: 86, confidence: "high", w: 0 }, energyGWh: { value: 520.2, confidence: "medium", w: 0 } },
    { mw: { value: 86, confidence: "low", w: 1 } }, { mw: { value: 86, confidence: "low", w: 1 } },
  ];
  const m = mergeFocused(docs);
  assert.equal(m.mw.value, 86);
  assert.equal(m.energyGWh.value, 520.2);
});

test("plant choice: a tie in support keeps the best-ranked figure (Sasha: template 25 MW vs ICRA 30 MW)", async () => {
  const { mergeFocused } = await import("../assets/js/extract.js");
  const m = mergeFocused([{ mw: { value: 25, confidence: "low", w: -1 } }, { mw: { value: 30, confidence: "low", w: 2 }, costCr: { value: 673.1, confidence: "high", w: 2 } }]);
  assert.equal(m.mw.value, 30);
  assert.equal(m.costCr.value, 673.1);
});

test("PPA season split (4:8 vs 6:6) is read; the 30% dry minimum applies to 6:6, not to 4:8", async () => {
  const { extractFields } = await import("../assets/js/extract.js");
  const { analyse } = await import("../assets/js/engine.js");
  assert.equal(extractFields("a six - months dry energy and six - months wet energy modality with a net contract PLF of ~67%", "ICRA").dryMonths.value, "6");
  assert.equal(extractFields("The tariff for wet season (Mid - April to Mid - December) is Rs 4.80 per kWh and for dry season (Mid - December to Mid - April) is Rs 8.40 per kWh", "CARE").dryMonths.value, "4");
  assert.equal(extractFields("It generates much more power during wet season when river flows are high (June to November) and less during the dry season (December to May).", "CARE").dryMonths.value, "6");
  const base = { mw: 10, type: "ROR", energyGWh: 60, dryGWh: 12, costCr: 220, ppaStatus: "signed", stage: "construction" }; // 20% dry
  const flag = (x) => analyse({ ...base, ...x }).redFlags.some((r) => /Dry-season share/.test(r.label));
  assert.equal(flag({ dryMonths: "6" }), true);
  assert.equal(flag({ dryMonths: "4" }), false);
});

test("a per-MW cost next to 'project cost' is not taken as the total (Hilton: ~NPR 204 million per MW × 12 MW)", () => {
  const t = normalise("Hilton Hydro Energy Limited operates the 12 - MW Upper Hilton hydropower project. The early COD enables it to avail all tariff escalations, along with the advantages associated with a relatively lower project cost (~NPR 204 million per MW), with decent plant load factor (PLF) of ~68%.");
  const f = extractFields(t, "icra.pdf");
  assert.equal(f.mw.value, 12);
  assert.equal(f.costCr.value, 244.8);
  // Sasha: the total is still read, not the per-MW figure beside it
  const s = extractFields(normalise("The latest estimated project cost is NPR 6,731 million (NPR ~ 224 million/MW), ~80% of which is debt financed."), "x");
  assert.equal(s.costCr.value, 673.1);
});
