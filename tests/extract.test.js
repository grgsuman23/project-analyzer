import test from "node:test";
import assert from "node:assert/strict";
import { extractFields, scanEvidence, moneyToCrore, parseDate, bsToAd } from "../assets/js/extract.js";

const SAMPLE = `ABC Khola Hydropower Company Limited
PROSPECTUS — Upper ABC Khola Hydroelectric Project (28.3 MW)
The project is a run-of-river scheme located on the Upper Abc Khola in Darchula district, Sudurpashchim Province.
Installed Capacity: 28.30 MW. Gross Head 345 m. Design Discharge 9.8 m3/s.
Annual contract energy of 185.62 GWh, of which dry season energy is 67.10 GWh.
The Power Purchase Agreement (PPA) was signed on 2080/06/29 with Nepal Electricity Authority on a take-or-pay basis.
Tariff: dry season Rs. 8.40 per kWh and wet season Rs. 4.80 per kWh.
Required Commercial Operation Date (RCOD): 2085/03/30.
Generation licence was issued on 2081/12/13.
Total project cost is Rs. 6.24 Arba including IDC. Debt Equity Ratio 70:30. Interest rate 9.25% p.a.
The company has achieved financial closure with a consortium led by Nabil Bank Limited.
The project will connect through a 12.5 km 132 kV transmission line to Balanch substation, which is under construction.
Overall progress 38%. ICRA Nepal has assigned [ICRANP-IR] BB+ to the company.
Past floods damaged the access road. Local obstruction delayed work for two months.
Insurance policy covers contractor's all risk. Face value Rs 100 per share.`;

test("money parsing", () => {
  assert.equal(moneyToCrore("6.24", "Arba"), 624);
  assert.equal(moneyToCrore("624", "crore"), 624);
  assert.equal(moneyToCrore("6,240,000,000", ""), 624);
  assert.equal(moneyToCrore("6240", "million"), 624);
});

test("dates", () => {
  assert.equal(parseDate("16 October 2023").iso, "2023-10-16");
  assert.equal(parseDate("October 16, 2023").iso, "2023-10-16");
  assert.ok(parseDate("2080/06/29").bs);
  const iso = bsToAd(2080, 6, 29); // ~ 2023-10-16
  assert.ok(iso >= "2023-10-10" && iso <= "2023-10-20", iso);
});

test("field extraction from prospectus text", () => {
  const f = extractFields(SAMPLE, "test");
  const v = (k) => f[k]?.value;
  assert.equal(v("mw"), 28.3);
  assert.equal(v("type"), "ROR");
  assert.equal(v("district"), "Darchula");
  assert.equal(v("energyGWh"), 185.62);
  assert.equal(v("dryGWh"), 67.1);
  assert.equal(v("costCr"), 624);
  assert.equal(v("debtPct"), 70);
  assert.equal(v("interestPct"), 9.25);
  assert.equal(v("ppaStatus"), "signed");
  assert.equal(v("ppaType"), "take_or_pay");
  assert.equal(v("dryRate"), 8.4);
  assert.equal(v("wetRate"), 4.8);
  assert.equal(v("fcStatus"), "yes");
  assert.equal(v("leadBank"), "Nabil Bank Limited");
  assert.equal(v("txLineKm"), 12.5);
  assert.equal(v("substationStatus"), "under_construction");
  assert.equal(v("progressPct"), 38);
  assert.equal(v("grossHead"), 345);
  assert.equal(v("designDischarge"), 9.8);
  assert.match(v("rating"), /BB\+/);
  assert.equal(v("faceValue"), 100);
  assert.ok(v("rcod") && v("rcod").startsWith("2028"));
  assert.ok(v("genLicenceDate") && v("genLicenceDate").startsWith("2025"));
  assert.match(v("company"), /ABC Khola Hydropower Company Limited/);
});

test("evidence scan", () => {
  const ev = scanEvidence(SAMPLE, "test");
  const ids = ev.map((e) => e.rule);
  assert.ok(ids.includes("hazard"));
  assert.ok(ids.includes("local"));
  assert.ok(ids.includes("insured"));
  assert.ok(ids.includes("top"));
});

test("news-style prose (Mid-Chameliya article)", () => {
  const news = `Rs 6.23 Billion Investment. Once completed, Mid-Chameliya will add 28.30 MW to Nepal&#x27;s electricity system and could contribute more than 185 GWh of energy annually. Kathmandu — A 28.30-megawatt hydropower project planned on the Chameliya River in Darchula is moving closer. It will generate 185.62 gigawatt-hours of electricity annually. Of the total projected generation, 118.52 GWh, or nearly 64 percent, will be produced during the wet season. The remaining 67.10 GWh, or about 36 percent, is expected during the dry season. The project has an estimated investment requirement of Rs 6.24 billion. The 40 MW Upper Chameliya Hydropower Project lies upstream, while the 30 MW Chameliya project lies downstream. That would take the total capacity of these three projects along the river to about 98.30 MW. Related: 98.3 MW plant.`;
  const f = extractFields(news, "news");
  assert.equal(f.mw.value, 28.3);
  assert.equal(f.energyGWh.value, 185.62);
  assert.equal(f.dryGWh.value, 67.1);
  assert.equal(f.costCr.value, 624);
  assert.equal(f.district.value, "Darchula");
});

test("project website label/value format (KBNR-style)", () => {
  const site = `The Isuwa Khola Hydropower Project is a 97.2 MW Peaking Run-of-River (PRoR) scheme, set to deliver 674.30 GWh annually.
Installed Capacity 97.2 MW (3 × 34.1 MW)
Gross / Net Head 940 m / 914 m
Dry / Wet Energy 262.54 GWh / 411.76 GWh
Headrace Pipe
6,911.53 m · Ø 2.17–2.27 m
Penstock
2,500 m · Ø 1.8 m steel
Transmission Line 1 km, 132 kV Double Circuit
PPA Signing 12 October 2018
Generation License 15 May 2020
RCOD (Proposed) 13 February 2027
Revised Project Cost NPR 13,390 Million
Lenders Sanima (Lead), NIMB (Co-lead), Kumari
Features 6-hour storage, 940 m gross head.
71 % Overall Project Progress
Transmission Line Works
20 %
in Sankhuwasabha district.
Related Group
BIG GROUP
Founded in 1985, BIG GROUP grew from road and building construction into hydropower in 2007. Its hydropower work includes the completed Mai Khola (4.5 MW), Mai Small Cascade (8 MW) and Upper Puwa Khola (3 MW) plants and the 166 MW Super Tamor project in development. `;
  const f = extractFields(site, "kbnr");
  const v = (k) => f[k]?.value;
  assert.equal(v("mw"), 97.2);
  assert.equal(v("type"), "PROR");
  assert.equal(v("energyGWh"), 674.3);
  assert.equal(v("dryGWh"), 262.54);
  assert.equal(v("grossHead"), 940);
  assert.equal(v("netHead"), 914);
  assert.equal(v("headraceType"), "pipe");
  assert.equal(v("headraceKm"), 6.91);
  assert.equal(v("penstockKm"), 2.5);
  assert.equal(v("peakingHours"), 6);
  assert.equal(v("txLineKm"), 1);
  assert.equal(v("txProgressPct"), 20);
  assert.equal(v("progressPct"), 71);
  assert.equal(v("ppaStatus"), "signed");
  assert.equal(v("ppaDate"), "2018-10-12");
  assert.equal(v("genLicenceDate"), "2020-05-15");
  assert.equal(v("rcod"), "2027-02-13");
  assert.equal(v("costCr"), 1339);
  assert.equal(v("leadBank"), "Sanima");
  assert.equal(v("district"), "Sankhuwasabha");
  assert.equal(v("promoterGroup"), "BIG GROUP");
  assert.equal(v("promoterMW"), 15.5);
  assert.equal(v("promoterProjects"), 3);
  assert.ok(v("promoterYears") >= 19);
});

test("dotted company names and MW-prefixed titles", () => {
  const f = extractFields("K.B.N.R Isuwa Power Limited is developing the 97.2 MW Isuwa Khola Hydropower Project in Sankhuwasabha. Overall progress 71%.", "x");
  assert.equal(f.company.value, "K.B.N.R Isuwa Power Limited");
  assert.equal(f.name.value, "Isuwa Khola Hydropower Project");
  assert.equal(f.stage.value, "construction");
});

test("CARE rationale PDF text (spaced tokens, pending RCOD extension, group companies)", () => {
  const care = `Issuer Rating   NA   CARE - NP   BB (Is) [Double B (Issuer Rating)] Assigned. The ratings derive strength from the experienced promoters and management team. RCOD of the project is July 1 5 , 202 5 . The company has applied for extension of the RCOD, which is pending approval from the NEA. The group has operational hydropower projects under Peoples Power Limited (4.96 MW), Himal Dolakha Hydropower
Company Limited ( 12.455 MW ) and Joshi Hydropower Development Company Limited (3 MW) and under-constructed hydropower projects.`;
  const f = extractFields(care, "care");
  assert.match(f.rating.value, /CARE-NP BB/);
  assert.equal(f.rcodOriginal.value, "2025-07-15");
  assert.equal(f.rcod, undefined);
  assert.equal(f.groupCompanies.value, "Peoples Power Limited, Himal Dolakha Hydropower Company Limited, Joshi Hydropower Development Company Limited");
  assert.equal(f.promoterMW.value, 20.42);
  assert.equal(f.promoterProjects.value, 3);
});

test("news of grid connection / commercial operation marks the plant operating", () => {
  const f = extractFields("The 11-megawatt Dudhpokhari Chepe Hydropower Project has been connected to the national transmission system. The project began supplying electricity to the national grid on Friday.", "news");
  assert.equal(f.stage.value, "operating");
  const g = extractFields("Commercial production started from the project. The Commercial Operation Date (COD) has been set as October 6, 2025 at 12:00 noon.", "news");
  assert.equal(g.stage.value, "operating");
  assert.equal(g.codDate.value, "2025-10-06");
});

test("tariffs written value-first are assigned to the right season", () => {
  const f = extractFields("The pre-defined tariff rates are NPR 4.8 per kWh for the wet season (June to November) and NPR 8.4 per kWh for the dry season. Additionally, there is a 3% annual escalation.", "rating");
  assert.equal(f.wetRate.value, 4.8);
  assert.equal(f.dryRate.value, 8.4);
});
