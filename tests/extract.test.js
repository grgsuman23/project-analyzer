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
