// Scoring engine + financial model. Pure functions, no DOM: unit-tested in tests/.
import { CURVES, PILLARS, DEFAULT_SETTINGS, PEAK_RATES, ratingScore, provinceOf, IPO_STAGES, IPO_STALE_MONTHS } from "./benchmarks.js?v=58";

const num = (v) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const has = (v) => num(v) !== null;
const clamp = (x, a = 0, b = 100) => Math.max(a, Math.min(b, x));
const r1 = (x) => (x === null || x === undefined || !isFinite(x) ? null : Math.round(x * 10) / 10);
const r2 = (x) => (x === null || x === undefined || !isFinite(x) ? null : Math.round(x * 100) / 100);

export function interp(curve, x) {
  if (x === null || x === undefined || !isFinite(x)) return null;
  if (x <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [x0, y0] = curve[i - 1], [x1, y1] = curve[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return curve[curve.length - 1][1];
}

export function irr(cfs) {
  const npv = (r) => cfs.reduce((s, c, t) => s + c / Math.pow(1 + r, t), 0);
  let lo = -0.9, hi = 1.0;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid;
  }
  return ((lo + hi) / 2) * 100;
}

// IRR for cash flows at any (fractional) time: [{t: years from today, c: amount}]. The first outflow is at t = 0.
export function irrAt(flows) {
  const npv = (r) => flows.reduce((s, f) => s + f.c / Math.pow(1 + r, f.t), 0);
  let lo = -0.9, hi = 5;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid; }
  return ((lo + hi) / 2) * 100;
}

export function mergeSettings(s) {
  return { ...DEFAULT_SETTINGS, ...(s || {}), knockouts: { ...DEFAULT_SETTINGS.knockouts, ...(s?.knockouts || {}) }, geo: { ...DEFAULT_SETTINGS.geo, ...(s?.geo || {}) }, pillarWeights: { ...DEFAULT_SETTINGS.pillarWeights, ...(s?.pillarWeights || {}) } };
}

const yearsBetween = (a, b) => (new Date(b) - new Date(a)) / (365.25 * 864e5);
const validDate = (d) => d && !isNaN(new Date(d));

// ---------------------------------------------------------------- derived metrics
export function derive(d, s) {
  const out = { assumptions: [] };
  const mw = num(d.mw), cost = num(d.costCr), E = num(d.energyGWh);
  out.costPerMW = mw && cost ? cost / mw : null;
  out.plf = mw && E ? (E * 1000) / (mw * 8760) * 100 : null;
  out.dryShare = E && has(d.dryGWh) ? (num(d.dryGWh) / E) * 100 : null;
  out.province = provinceOf(d.district);
  const dryRate = num(d.dryRate) ?? s.dryRate, wetRate = num(d.wetRate) ?? s.wetRate;
  const dryShare = out.dryShare ?? s.defaultDryShare;
  if (E && out.dryShare === null) out.assumptions.push(`Dry-season energy not given; assumed ${s.defaultDryShare}% of annual energy.`);
  if (!has(d.dryRate) || !has(d.wetRate)) out.assumptions.push(`Tariff assumed at NEA posted rate Rs ${s.dryRate} dry / Rs ${s.wetRate} wet.`);
  out.avgTariff = (dryShare / 100) * dryRate + (1 - dryShare / 100) * wetRate;
  out.revenueYield = E && cost ? ((E * 1e6 * out.avgTariff) / 1e7 / cost) * 100 : null; // year-1 revenue / cost
  // licence life left at COD
  // RCOD in force: the extended one if known, else the original (an extension that is only "applied for" is not in force)
  const cod = validDate(d.rcod) ? d.rcod : validDate(d.rcodOriginal) ? d.rcodOriginal : null;
  let expiry = validDate(d.genLicenceExpiry) ? d.genLicenceExpiry : null;
  if (!expiry && validDate(d.genLicenceDate)) {
    const e = new Date(d.genLicenceDate); e.setFullYear(e.getFullYear() + s.licenceTermYrs); expiry = e.toISOString().slice(0, 10);
    out.assumptions.push(`Licence expiry assumed ${s.licenceTermYrs} years from generation licence date.`);
  }
  out.licenceExpiry = expiry;
  const today = new Date().toISOString().slice(0, 10);
  const codForLife = d.stage === "operating" && validDate(d.codDate) ? d.codDate : cod && cod < today && d.stage !== "operating" ? today : cod; // a missed RCOD means COD is still ahead
  out.licenceYearsAtCOD = codForLife && expiry ? yearsBetween(codForLife, expiry) : null;
  out.monthsToRCOD = cod ? yearsBetween(new Date(), cod) * 12 : null;
  out.energyPerMW = mw && E ? E / mw : null;
  out.costPerMWm = out.costPerMW !== null ? out.costPerMW * 10 : null; // NPR million per MW
  out.peakRate = peakRateFor(num(d.peakingHours));
  out.peakPremiumM = peakPremium(d, s, out.peakRate); // NPR million a year
  out.revenuePerMWm = mw && E ? ((E * 1e6 * out.avgTariff) / 1e6 + (out.peakPremiumM || 0)) / mw : null;
  // delay vs the PPA's original RCOD: up to today while building; frozen at the actual COD once operating
  const rcodRef = validDate(d.rcodOriginal) ? d.rcodOriginal : null;
  const opRef = d.stage === "operating" && validDate(d.codDate) ? (rcodRef || (validDate(d.rcod) ? d.rcod : null)) : null;
  const late = d.stage === "operating" ? (opRef ? yearsBetween(opRef, d.codDate) * 12 : null) : rcodRef ? yearsBetween(rcodRef, new Date()) * 12 : null;
  out.yearsOperating = d.stage === "operating" && validDate(d.codDate) ? Math.max(0, yearsBetween(d.codDate, new Date())) : null;
  out.generationRatio = d.stage === "operating" && has(d.actualGWh) && E ? num(d.actualGWh) / E : null;
  out.monthsLate = late !== null && late > 0 ? late : late !== null ? 0 : null;
  out.entryPremium = has(d.entryPrice) ? num(d.entryPrice) / (num(d.faceValue) || s.faceValue) : null;
  const stageKey = d.ipoStatus === "listed" ? "listed" : d.ipoStage || (d.ipoStatus === "not_yet" ? "not_yet" : null);
  const stage = stageKey ? IPO_STAGES.find((x) => x[0] === stageKey) : null;
  out.ipoStage = stage ? { key: stage[0], label: stage[1], score: stage[2], years: stage[3] } : null;
  out.ipoMonthsPending = validDate(d.ipoAppliedDate) && d.ipoStatus !== "listed" ? Math.max(0, yearsBetween(d.ipoAppliedDate, new Date()) * 12) : null;
  if (d.ipoStatus === "listed") out.yearsToLiquidity = 0;
  else if (has(d.yearsToIPO)) out.yearsToLiquidity = num(d.yearsToIPO) + s.lockInYears;
  else if (out.ipoStage && out.ipoStage.years !== null) out.yearsToLiquidity = out.ipoStage.years + s.lockInYears;
  else out.yearsToLiquidity = null;
  return out;
}

export function peakRateFor(hours) {
  if (!hours || hours < 1) return null;
  let r = null;
  for (const [h, rate] of PEAK_RATES) if (hours >= h) r = rate;
  return r;
}
// Extra dry-season income from selling peak-hour energy at the peak rate instead of the normal dry rate.
export function peakPremium(d, s, peakRate) {
  const mw = num(d.mw), hours = num(d.peakingHours);
  if (!mw || !hours || !peakRate || (d.type && d.type === "ROR")) return null;
  const dryRate = num(d.dryRate) ?? s.dryRate;
  let kWh = mw * 1000 * Math.min(hours, 6) * s.dryDays;
  if (has(d.dryGWh)) kWh = Math.min(kWh, num(d.dryGWh) * 1e6);
  return (Math.max(0, peakRate - dryRate) * kWh) / 1e6;
}

// Years from today until the plant earns. Operating: 0. Building: the later of the RCOD and what the remaining work
// needs at a typical pace (45 months for a whole project). Unknown: the construction-years setting.
const MONTHS_PER_PCT = 0.45;
export function yearsToCOD(d, dv, s) {
  if (d.stage === "operating") return 0;
  const p = num(d.progressPct);
  const need = p !== null ? ((100 - Math.min(100, p)) * MONTHS_PER_PCT) / 12 : null;
  const rcod = dv.monthsToRCOD !== null && dv.monthsToRCOD > 0 ? dv.monthsToRCOD / 12 : null;
  if (need === null && rcod === null) return s.constructionYears;
  return Math.max(need ?? 0, rcod ?? 0);
}

// ---------------------------------------------------------------- financial model
export function model(d, s, mod = {}) {
  const mw = num(d.mw), cost0 = num(d.costCr), E0 = num(d.energyGWh);
  if (!mw || !cost0 || !E0) return null;
  if (dataIssues(d).length) return null; // impossible inputs give meaningless IRR/DSCR
  const notes = [];
  const debtPct = (num(d.debtPct) ?? s.defaultDebtPct) / 100;
  const rate = ((num(d.interestPct) ?? s.defaultInterestPct) + (mod.interestAdd || 0)) / 100;
  const tenor = num(d.tenorYrs) ?? s.defaultTenorYrs;
  if (!has(d.debtPct)) notes.push(`Debt share assumed ${s.defaultDebtPct}%.`);
  if (!has(d.interestPct)) notes.push(`Interest rate assumed ${s.defaultInterestPct}%.`);
  if (!has(d.tenorYrs)) notes.push(`Loan tenor assumed ${s.defaultTenorYrs} years after COD.`);
  let cost = cost0 * (1 + (mod.costAdd || 0));
  if (mod.delayYears) cost += cost * debtPct * rate * mod.delayYears; // capitalised interest during delay
  const haircut = s.energyHaircutPct / 100;
  const E = E0 * (1 - haircut) * (1 + (mod.energyAdd || 0));
  const dryGWh = has(d.dryGWh) ? num(d.dryGWh) * (1 - haircut) * (1 + (mod.energyAdd || 0)) : (E * s.defaultDryShare) / 100;
  const wetGWh = (E - dryGWh) * (1 - (mod.wetCurtail || 0));
  const dryRate = num(d.dryRate) ?? s.dryRate, wetRate = num(d.wetRate) ?? s.wetRate;
  const dv = derive(d, s);
  let years = s.modelYearsCap;
  if (dv.licenceYearsAtCOD) years = Math.min(years, Math.floor(dv.licenceYearsAtCOD));
  years = Math.max(5, years - (mod.delayYears || 0));

  const premiumCr = (peakPremium(d, s, peakRateFor(num(d.peakingHours))) || 0) / 10; // NPR crore a year
  if (premiumCr) notes.push(`Peak-hour premium of Rs ${(premiumCr * 10).toFixed(0)} million a year included (${num(d.peakingHours)} h at Rs ${peakRateFor(num(d.peakingHours))}/kWh over ${s.dryDays} dry days).`);
  const debt = cost * debtPct, equity = cost - debt;
  const pmt = (debt * rate) / (1 - Math.pow(1 + rate, -tenor));
  let bal = debt;
  const dep = cost / years;
  const rows = [];
  // equity and project cost are spent evenly over the construction years before COD
  const cy = Math.max(1, Math.round(s.constructionYears || 1));
  const eqCF = Array(cy).fill(-equity / cy), prCF = Array(cy).fill(-cost / cy);
  for (let t = 1; t <= years; t++) {
    const f = 1 + (s.escalationPct / 100) * Math.min(t - 1, s.escalationCount);
    const revenue = (dryGWh * 1e6 * dryRate * f + wetGWh * 1e6 * wetRate * f) / 1e7 + (premiumCr * (1 + (mod.energyAdd || 0)));
    const om = cost * (s.omPct / 100) * Math.pow(1 + s.omEscalationPct / 100, t - 1) + cost * (s.insurancePct / 100);
    const early = t <= s.royaltyStepYear;
    const royalty = (mw * 1000 * (early ? s.royaltyCapEarly : s.royaltyCapLate)) / 1e7 + revenue * ((early ? s.royaltyEnergyEarlyPct : s.royaltyEnergyLatePct) / 100);
    const ebitda = revenue - om - royalty;
    const interest = t <= tenor ? bal * rate : 0;
    const principal = t <= tenor ? pmt - interest : 0;
    const taxRate = t <= s.taxHolidayFull ? 0 : t <= s.taxHolidayFull + s.taxHolidayHalf ? s.taxRatePct / 200 : s.taxRatePct / 100;
    const pbt = ebitda - interest - dep;
    const tax = Math.max(0, pbt) * taxRate;
    const cfads = ebitda - tax;
    const ds = interest + principal;
    bal -= principal;
    rows.push({ t, revenue, om, royalty, ebitda, interest, principal, tax, cfads, ds, dscr: ds > 0 ? cfads / ds : null, equityCF: cfads - ds, dep, pbt, profit: pbt - tax, balance: Math.max(0, bal) });
    eqCF.push(cfads - ds);
    prCF.push(ebitda - Math.max(0, ebitda - dep) * taxRate);
  }
  const dscrs = rows.filter((r) => r.dscr !== null).map((r) => r.dscr);
  let cum = -equity, payback = null;
  for (const r of rows) { const prev = cum; cum += r.equityCF; if (payback === null && cum >= 0) { payback = r.t - 1 + (-prev / r.equityCF); } }
  // What a buyer of shares gets: the whole price paid today, then the cash flows still to come (an operating plant has
  // already used up some of its years; a plant being built pays nothing until COD).
  const entryMult = mod.entryMult || 1;
  const face = num(d.faceValue) || s.faceValue;
  const elapsed = dv.yearsOperating || 0;
  const wait = yearsToCOD(d, dv, s) + (mod.delayYears || 0);
  const perShare = rows.filter((r) => r.t - elapsed > 0).map((r) => ({ t: wait + r.t - elapsed, c: (r.equityCF / equity) * face }));
  const investorIRR = irrAt([{ t: 0, c: -face * entryMult }, ...perShare]);
  const priceFor = (pct) => perShare.reduce((a, f) => a + f.c / Math.pow(1 + pct / 100, f.t), 0);
  return {
    perShare, wait, elapsed, face, priceFor,
    years, cost, debt, equity, notes, ratePct: rate * 100, tenor, energy: { contract: E0, dry: dryGWh, wet: wetGWh, dryRate, wetRate, premiumCr }, om1: cost * (s.omPct / 100), insurance: cost * (s.insurancePct / 100),
    rev1: rows[0].revenue, ebitda1: rows[0].ebitda,
    ebitdaMargin1: (rows[0].ebitda / rows[0].revenue) * 100,
    avgDSCR: dscrs.length ? dscrs.reduce((a, b) => a + b, 0) / dscrs.length : null,
    minDSCR: dscrs.length ? Math.min(...dscrs) : null,
    equityIRR: irr(eqCF), projectIRR: irr(prCF), investorIRR,
    payback, rows,
  };
}

export const SCENARIOS = [
  { id: "base", label: "Base case", mod: {} },
  { id: "energy", label: "Energy −10%", mod: { energyAdd: -0.1 } },
  { id: "cost", label: "Cost +15%", mod: { costAdd: 0.15 } },
  { id: "rate", label: "Interest +2 pts", mod: { interestAdd: 2 } },
  { id: "delay", label: "COD delayed 1 year", mod: { delayYears: 1 } },
  { id: "curtail", label: "Wet-season curtailment 15%", mod: { wetCurtail: 0.15 } },
  { id: "combo", label: "Combined downside", mod: { energyAdd: -0.1, costAdd: 0.1, interestAdd: 1 } },
];
// Once a plant runs, its cost is spent and its COD is past: test what can still go wrong.
export function scenariosFor(d) {
  if (d.stage !== "operating") return SCENARIOS;
  return [...SCENARIOS.filter((x) => !["cost", "delay", "combo"].includes(x.id)),
    { id: "combo", label: "Combined downside", mod: { energyAdd: -0.1, wetCurtail: 0.15, interestAdd: 1 } }];
}


// Highest price per share that still earns each target return, from the modelled dividends alone (no resale).
export function priceGuide(fin, targets = [10, 12, 15, 18, 20]) {
  return fin ? targets.map((t) => ({ target: t, price: Math.max(0, fin.priceFor(t)) })) : [];
}
// Return if the shares are sold at a given market price once they can be traded (IPO + lock-in).
export function exitTable(fin, entryPrice, years, multiples = [1, 2, 3, 4]) {
  if (!fin || !years || years < 0.5) return [];
  const divs = fin.perShare.filter((f) => f.t <= years);
  return multiples.map((m) => { const price = m * fin.face; return { price, irr: irrAt([{ t: 0, c: -entryPrice }, ...divs, { t: years, c: price }]) }; });
}

// ---------------------------------------------------------------- metrics
// Each metric: pillar, label, weight inside pillar, value + score + plain-English reading.
function metric(pillar, id, label, weight, value, score, fmt, good, bad) {
  if (score === null || score === undefined) return null;
  return { pillar, id, label, weight, value, display: fmt, score: Math.round(clamp(score)), good, bad };
}

const fmtN = (v, u = "", dp = 1) => (v === null || v === undefined ? "—" : `${Number(v).toLocaleString("en-IN", { maximumFractionDigits: dp, minimumFractionDigits: 0 })}${u}`);

export function buildMetrics(d, s, dv, fin) {
  const type = d.type || "ROR";
  const M = [];
  const push = (m) => m && M.push(m);
  // FINANCIAL
  push(metric("financial", "costPerMW", "Cost per MW", 3, dv.costPerMW, interp(CURVES.costPerMW[type] || CURVES.costPerMW.ROR, dv.costPerMW), fmtN(dv.costPerMW, " cr/MW"),
    "Capital cost per MW is competitive for this project type.", "Capital cost per MW is high for this project type, which compresses returns."));
  push(metric("financial", "revenueYield", "Year-1 revenue ÷ project cost", 2, dv.revenueYield, interp(CURVES.revenueYield, dv.revenueYield), fmtN(dv.revenueYield, "%"),
    "Revenue generated per rupee invested is healthy.", "Revenue per rupee invested is thin."));
  push(metric("financial", "debtPct", "Debt share", 1, num(d.debtPct), interp(CURVES.debtPct, num(d.debtPct)), fmtN(num(d.debtPct), "%"),
    "Leverage is moderate.", "Leverage is high; little equity cushion for overruns."));
  push(metric("financial", "interestPct", "Loan interest rate", 1, num(d.interestPct), interp(CURVES.interestPct, num(d.interestPct)), fmtN(num(d.interestPct), "%"),
    "Borrowing cost is reasonable.", "Borrowing cost is high."));
  if (fin) {
    push(metric("financial", "minDSCR", "Minimum DSCR (modelled)", 2, fin.minDSCR, interp(CURVES.minDSCR, fin.minDSCR), fmtN(fin.minDSCR, "x", 2),
      "Cash flow covers debt service with headroom even in the tightest year.", "Debt service coverage is tight in at least one year."));
    push(metric("financial", "equityIRR", "Equity IRR (modelled)", 3, fin.equityIRR, interp(CURVES.equityIRR, fin.equityIRR), fmtN(fin.equityIRR, "%"),
      "Modelled equity return is attractive.", "Modelled equity return is weak for the risk."));
    push(metric("financial", "payback", "Equity payback from COD (modelled)", 1, fin.payback, fin.payback === null ? 5 : interp(CURVES.payback, fin.payback), fin.payback === null ? "Not within licence" : fmtN(fin.payback, " yrs"),
      "Equity is paid back reasonably quickly.", "Equity payback is long."));
  }
  if (d.costOverrun === "yes") push(metric("financial", "costOverrun", "Cost overrun / rights issue", 1, "yes", 20, "Reported", "", "Project cost has been revised up or a rights issue is funding an overrun."));
  else if (d.costOverrun === "no") push(metric("financial", "costOverrun", "Cost overrun / rights issue", 1, "no", 80, "None reported", "No cost overrun reported.", ""));

  // TECHNICAL
  push(metric("technical", "plf", "Plant load factor (contract energy)", 3, dv.plf, interp(CURVES.plf, dv.plf), fmtN(dv.plf, "%"),
    "Contract energy implies a healthy load factor.", dv.plf > 75 ? "Load factor looks optimistic; verify the hydrology (flow records, Q-design)." : "Low load factor: the plant earns on fewer hours."));
  // the 30% minimum dry-energy benchmark belongs to 6-dry/6-wet PPAs; under a 4:8 split (only 4 dry months) a lower share is not penalised
  const four = String(d.dryMonths) === "4";
  const dryScore = interp(CURVES.dryShare[type] || CURVES.dryShare.ROR, dv.dryShare);
  push(metric("technical", "dryShare", four ? "Dry-season share of energy (4:8 PPA)" : "Dry-season share of energy", 2, dv.dryShare, four && dryScore !== null ? Math.max(dryScore, 60) : dryScore, fmtN(dv.dryShare, "%") + (four ? " · 4 dry / 8 wet months" : String(d.dryMonths) === "6" ? " · 6 dry / 6 wet months" : ""),
    "Good dry-season energy, which earns the higher Rs 8.40 tariff.", "Most energy comes in the wet season, when tariffs are lower and curtailment risk is highest."));
  push(metric("technical", "type", "Project type", 1, type, { ROR: 55, PROR: 80, Storage: 85 }[type], { ROR: "Run-of-river", PROR: "Peaking ROR", Storage: "Storage" }[type],
    "Peaking/storage capability earns dry-season peak tariffs and is favoured in current policy.", "Plain run-of-river is most exposed to wet-season surplus."));
  const stageScore = d.stage === "operating" ? 100 : d.stage === "construction" ? (has(d.progressPct) ? interp([[0, 45], [30, 55], [70, 80], [95, 92]], num(d.progressPct)) : 60) : { fc: 45, ppa: 30, licence: 15, survey: 5 }[d.stage];
  push(metric("technical", "stage", "Development stage / progress", 3, d.stage, stageScore, d.stage === "construction" && has(d.progressPct) ? `Construction ${num(d.progressPct)}%` : d.stage === "operating" ? (validDate(d.codDate) ? `Operating since ${d.codDate}` : "Operating") : d.stage || "—",
    d.stage === "operating" ? "Plant is built and supplying the grid: construction and completion risk is behind it." : "Project is well advanced, so development risk is largely behind it.", "Project is early-stage; most development and construction risk is still ahead."));
  if (dv.yearsOperating !== null) push(metric("technical", "opYears", "Operating track record", 2, dv.yearsOperating, interp(CURVES.yearsOperating, dv.yearsOperating), dv.yearsOperating < 1 ? `${fmtN(dv.yearsOperating * 12, " months", 0)} in operation` : fmtN(dv.yearsOperating, " years in operation"),
    "Plant has a full operating record across dry and wet seasons.", "Newly commissioned: a full dry season of generation is not yet proven."));
  if (dv.generationRatio !== null) push(metric("technical", "generation", "Actual vs contract generation", 3, dv.generationRatio, interp(CURVES.generationRatio, dv.generationRatio), `${fmtN(dv.generationRatio * 100, "%", 0)} (${fmtN(num(d.actualGWh), " GWh")} of ${fmtN(num(d.energyGWh), " GWh")})`,
    "Plant is generating at or near its contract energy.", "Plant is generating well below its contract energy, so revenue and debt cover will fall short of plan."));
  const subScore = { existing: 90, under_construction: 45, planned: 15 }[d.substationStatus];
  push(metric("technical", "grid", "Grid evacuation (substation/line)", 2, d.substationStatus, subScore, { existing: "Existing", under_construction: "Under construction", planned: "Planned" }[d.substationStatus],
    "Connecting substation/line already operates.", "Evacuation depends on a substation or line that is not ready; power may be curtailed."));
  push(metric("technical", "txLineKm", "Own transmission line length", 1, num(d.txLineKm), interp(CURVES.txLineKm, num(d.txLineKm)), fmtN(num(d.txLineKm), " km"),
    "Short dedicated line keeps cost and right-of-way risk low.", "Long dedicated line adds cost, right-of-way and outage risk."));
  if (d.curtailment === "yes") push(metric("technical", "curtailment", "NEA curtailment exposure", 2, "yes", 15, "In contingency corridor", "", "Project sits in a corridor NEA is curtailing; generation will be cut in the wet season."));
  else if (d.curtailment === "no") push(metric("technical", "curtailment", "NEA curtailment exposure", 1, "no", 80, "No", "No curtailment exposure reported.", ""));
  push(metric("technical", "epc", "Construction contracting", 1, d.epcType, { epc: 80, multi: 50, self: 40 }[d.epcType], { epc: "Single EPC", multi: "Multiple packages", self: "Self-managed" }[d.epcType],
    "Single EPC contract transfers interface risk to the contractor.", "Multiple packages / self-managed construction keeps interface and overrun risk with the developer."));

  if (d.headraceType === "tunnel") push(metric("technical", "headrace", "Headrace type", 2, "tunnel", 75, `Tunnel${has(d.headraceKm) ? " · " + fmtN(num(d.headraceKm), " km") : ""}`, "Underground headrace is protected from floods, landslides and rockfall.", ""));
  else if (["pipe", "canal", "mixed"].includes(d.headraceType)) {
    const km = num(d.headraceKm);
    push(metric("technical", "headrace", "Surface headrace", 2, km, km === null ? 40 : interp(CURVES.headraceSurfaceKm, km), `${d.headraceType === "canal" ? "Canal" : "Surface pipe"}${km !== null ? " · " + fmtN(km, " km") : ""}`,
      "Short surface headrace.", "Long surface headrace (no tunnel) is exposed to floods, landslides and rockfall; check slope protection and insurance."));
  }
  push(metric("technical", "penstock", "Penstock length", 1, num(d.penstockKm), interp(CURVES.penstockKm, num(d.penstockKm)), fmtN(num(d.penstockKm), " km", 2),
    "Short penstock.", "Long surface penstock adds steel cost and exposure to slope failure and rockfall."));
  if (has(d.grossHead)) push(metric("technical", "head", "Gross head", 1, num(d.grossHead), interp(CURVES.grossHeadRisk, num(d.grossHead)), fmtN(num(d.grossHead), " m", 0),
    "Head is in a comfortable design range.", "Very high head is technically demanding: high pressure, sediment wear on turbines, complex penstock."));
  if (type !== "ROR" && has(d.peakingHours)) push(metric("technical", "peaking", "Daily peaking hours", 2, num(d.peakingHours), interp(CURVES.peakingHours, num(d.peakingHours)), fmtN(num(d.peakingHours), " h", 1),
    `Pondage allows ${num(d.peakingHours)} h of daily peaking${dv.peakPremiumM ? `, worth about Rs ${fmtN(dv.peakPremiumM, " million", 0)} a year extra at the Rs ${dv.peakRate} peak rate` : ""}.`, "Little peaking capability."));
  if (has(d.txProgressPct) && d.stage !== "operating") {
    const gap = (num(d.progressPct) ?? 50) - num(d.txProgressPct);
    push(metric("technical", "txProgress", "Transmission line progress", 2, num(d.txProgressPct), clamp(90 - Math.max(0, gap) * 1.2, 5, 95), `${fmtN(num(d.txProgressPct), "%", 0)} done`,
      "Evacuation line is keeping pace with the plant.", "Evacuation line is far behind the plant; the project could be ready before it can deliver power."));
  }

  // OFFTAKE & REGULATORY
  const ppaScore = d.ppaStatus === "signed" ? (d.ppaType === "take_or_pay" ? 95 : d.ppaType === "take_and_pay" ? 15 : 70) : d.ppaStatus === "applied" ? 25 : d.ppaStatus === "none" ? 5 : null;
  push(metric("offtake", "ppa", "PPA status & modality", 4, d.ppaStatus, ppaScore,
    d.ppaStatus === "signed" ? `Signed${d.ppaType ? " — " + (d.ppaType === "take_or_pay" ? "take-or-pay" : "take-and-pay") : ""}` : { applied: "Applied / awaiting", none: "Not applied" }[d.ppaStatus],
    "Signed take-or-pay PPA: NEA must pay for contracted energy.", d.ppaType === "take_and_pay" ? "Take-and-pay PPA: NEA pays only for energy it takes; banks are reluctant to lend." : "No signed PPA: revenue is not contracted and the PPA queue is long."));
  if (d.ppaStatus === "signed" && ["ppa", "licence", "fc"].includes(d.stage))
    push(metric("offtake", "ppaIdle", "PPA signed but construction not started", 2, "yes", 25, "Yes", "", "FY 2083/84 budget said licences of PPA-signed projects that have not started construction may be cancelled."));
  push(metric("offtake", "licence", "Licence life remaining at COD", 2, dv.licenceYearsAtCOD, interp(CURVES.licenceYears, dv.licenceYearsAtCOD), fmtN(dv.licenceYearsAtCOD, " yrs"),
    "Long operating life left under the generation licence.", "Short licence life left after COD limits the payback window."));
  if (dv.monthsToRCOD !== null && d.stage !== "operating") {
    const m = dv.monthsToRCOD, p = num(d.progressPct);
    let sc;
    if (m < 0) sc = 0;
    else if (p !== null) { const needed = 100 - p; const monthsNeeded = needed * MONTHS_PER_PCT; sc = clamp(50 + (m - monthsNeeded) * 2.5, 5, 95); }
    else sc = m > 36 ? 60 : m > 18 ? 50 : 35;
    push(metric("offtake", "rcod", "Time to RCOD vs progress", 2, m, sc, m < 0 ? `RCOD passed ${fmtN(-m, " months", 0)} ago` : `${fmtN(m, " months", 0)} left`,
      "Comfortable time left to meet the required COD.", m < 0 ? "Required COD has passed without operation: PPA penalties and extension risk." : "Little time left to meet RCOD at the current pace; PPA penalties possible."));
  }
  if (dv.monthsLate !== null) push(metric("offtake", "late", "Delay versus original RCOD", 2, dv.monthsLate, interp(CURVES.monthsLate, dv.monthsLate), dv.monthsLate > 0 ? `${fmtN(dv.monthsLate, " months", 0)} late${d.stage === "operating" ? " at COD" : ""}` : "On time",
    "Within the original RCOD.", "Original RCOD has passed: PPA delay penalties apply and tariff escalation may be lost for the delay period."));
  push(metric("offtake", "fc", "Financial closure", 2, d.fcStatus, d.fcStatus === "yes" ? 90 : d.fcStatus === "no" ? 25 : null, d.fcStatus === "yes" ? `Achieved${d.leadBank ? " (" + d.leadBank + ")" : ""}` : "Not achieved",
    "Debt is committed by a bank consortium.", "Financing is not yet committed."));
  push(metric("offtake", "eia", "EIA / IEE approval", 1, d.eiaStatus, d.eiaStatus === "yes" ? 85 : d.eiaStatus === "no" ? 25 : null, d.eiaStatus === "yes" ? "Approved" : "Pending",
    "Environmental approval in place.", "Environmental approval still pending."));
  push(metric("offtake", "land", "Land acquisition", 1, d.landStatus, { done: 85, partial: 45, pending: 20 }[d.landStatus], { done: "Complete", partial: "Partial", pending: "Pending" }[d.landStatus],
    "Land is secured.", "Land acquisition is incomplete; a common source of delay."));

  // PROMOTER
  push(metric("promoter", "promoterMW", "Operating MW of promoter group", 2, num(d.promoterMW), interp(CURVES.promoterMW, num(d.promoterMW)), fmtN(num(d.promoterMW), " MW"),
    "Promoter group already runs a meaningful operating portfolio.", "Promoter group has little or no operating capacity."));
  push(metric("promoter", "promoterProjects", "Projects already operated", 1, num(d.promoterProjects), has(d.promoterProjects) ? interp([[0, 25], [1, 55], [2, 70], [4, 90]], num(d.promoterProjects)) : null, fmtN(num(d.promoterProjects), "", 0),
    "Repeat developer with projects delivered.", "First-time developer."));
  push(metric("promoter", "promoterYears", "Years in hydropower", 1, num(d.promoterYears), interp(CURVES.promoterYears, num(d.promoterYears)), fmtN(num(d.promoterYears), " yrs", 0),
    "Long experience in the sector.", "Limited sector experience."));
  push(metric("promoter", "promoterDelays", "Delivery record (past RCODs)", 2, d.promoterDelays, { none: 90, some: 50, many: 15 }[d.promoterDelays], { none: "On time", some: "Some delays", many: "Repeated delays" }[d.promoterDelays],
    "Past projects were delivered on time.", "Past projects slipped beyond their required COD."));
  const rs = ratingScore(d.rating);
  push(metric("promoter", "rating", "Credit rating / IPO grade", 2, d.rating, rs === null ? null : rs - (d.ratingWatchNeg === "yes" ? 10 : 0), d.rating ? d.rating + (d.ratingWatchNeg === "yes" ? " (watch –ve)" : "") : "—",
    "Credit rating indicates sound fundamentals.", "Credit rating indicates weak fundamentals or elevated default risk."));
  if (d.promoterHealth) push(metric("promoter", "promoterHealth", "Group companies' financial health", 2, d.promoterHealth, { healthy: 88, mixed: 50, loss: 18 }[d.promoterHealth], { healthy: "Healthy", mixed: "Mixed", loss: "Loss-making" }[d.promoterHealth],
    "The group's other projects are profitable.", d.promoterNote ? `Weak group track record: ${d.promoterNote}.` : "The group's other hydro companies are loss-making."));
  if (d.litigation === "yes") push(metric("promoter", "litigation", "Litigation / regulatory action", 1, "yes", 20, "Reported", "", "Material litigation or regulatory action reported."));
  else if (d.litigation === "no") push(metric("promoter", "litigation", "Litigation / regulatory action", 1, "no", 80, "None known", "No material litigation known.", ""));

  // LOCATION
  if (d.district) {
    const g = s.geo;
    const hz = g.highHazard.includes(d.district) ? 30 : g.mountain.includes(d.district) ? 60 : 80;
    push(metric("location", "hazard", "Natural-hazard exposure (district)", 3, d.district, hz, `${d.district}${dv.province ? ", " + dv.province : ""}`,
      "District has no recent record of major flood/GLOF damage to hydropower.", g.highHazard.includes(d.district) ? "District has had recent flood/GLOF/debris-flow damage to hydropower; check design flood, insurance and headworks protection." : "Mountain district: moderate flood/landslide exposure."));
    const rem = g.remote.includes(d.district) ? 35 : 75;
    push(metric("location", "remote", "Remoteness / logistics", 1, d.district, rem, g.remote.includes(d.district) ? "Remote" : "Accessible region",
      "Region is reachable for equipment and O&M.", "Remote district: harder logistics, longer construction and weaker grid."));
  }
  push(metric("location", "road", "All-weather road access", 1, d.roadAccess, { yes: 85, partial: 50, no: 20 }[d.roadAccess], { yes: "Yes", partial: "Partial", no: "No" }[d.roadAccess],
    "Site has all-weather road access.", "Poor road access raises construction cost and delay risk."));
  if (has(d.txLineKm)) push(metric("location", "gridDistance", "Distance to grid", 1, num(d.txLineKm), interp(CURVES.txLineKm, num(d.txLineKm)), fmtN(num(d.txLineKm), " km"), "Close to the grid.", "Far from the grid."));
  if (d.localIssues === "yes") push(metric("location", "localIssues", "Local obstruction / land disputes", 2, "yes", 20, "Reported", "", "Local obstruction or land disputes reported at site."));
  else if (d.localIssues === "no") push(metric("location", "localIssues", "Local obstruction / land disputes", 1, "no", 80, "None known", "No local disputes known.", ""));

  // SIZE
  push(metric("size", "size", "Installed capacity", 1, num(d.mw), interp(CURVES.sizeMW, num(d.mw)), fmtN(num(d.mw), " MW"),
    "Size is in the range where Nepali developers build efficiently.", num(d.mw) < 10 ? "Small project: higher cost per MW and thinner management depth." : "Very large project: financing and execution risk rise sharply."));

  // INVESTMENT TERMS
  push(metric("investment", "entryPremium", "Entry price ÷ face value", 2, dv.entryPremium, interp(CURVES.entryPremium, dv.entryPremium), dv.entryPremium === null ? "—" : `${fmtN(dv.entryPremium, "x", 2)} (Rs ${fmtN(num(d.entryPrice), "", 0)})`,
    "Entry price is close to face value.", "You pay a large premium over face value, which cuts your return."));
  push(metric("investment", "liquidity", "Years until shares are tradable", 1, dv.yearsToLiquidity, interp(CURVES.yearsToLiquidity, dv.yearsToLiquidity), dv.yearsToLiquidity === null ? "—" : fmtN(dv.yearsToLiquidity, " yrs"),
    "Shares become tradable fairly soon.", `Capital is locked for a long time (IPO plus ${s.lockInYears}-year promoter lock-in).`));
  if (dv.ipoStage) {
    const st = dv.ipoStage;
    const stuck = dv.ipoMonthsPending !== null && dv.ipoMonthsPending > IPO_STALE_MONTHS && ["1", "2", "3"].includes(st.key);
    const sc = st.score - (stuck ? 15 : 0);
    const pend = dv.ipoMonthsPending !== null && st.key !== "listed" && st.key !== "not_yet" ? ` · pending ${fmtN(dv.ipoMonthsPending, " months", 0)}` : "";
    push(metric("investment", "ipoStage", "IPO progress (SEBON stage)", 2, st.key, sc, st.label + pend,
      st.key === "listed" ? "Already listed: shares have a market price and a clear exit after lock-in." : "IPO is well advanced at SEBON; listing should not be far off.",
      stuck ? `IPO application has been pending at SEBON for ${fmtN(dv.ipoMonthsPending, "", 0)} months without moving past ${st.label.split(" –")[0]}.` : st.key === "not_yet" ? "No IPO application at SEBON yet, so listing (and your exit) is still some years away." : "IPO is at an early SEBON stage; listing is still some way off."));
  }
  if (fin && dv.entryPremium !== null) push(metric("investment", "investorIRR", "Your IRR at entry price (modelled)", 3, fin.investorIRR, interp(CURVES.equityIRR, fin.investorIRR), fmtN(fin.investorIRR, "%"),
    "Return at your entry price is attractive.", "Return at your entry price is weak."));
  return M;
}

// ---------------------------------------------------------------- knock-outs
export function knockouts(d, s, dv, fin) {
  const k = [], on = s.knockouts;
  if (on.noPPA && (d.ppaStatus === "none" || d.ppaStatus === "applied")) k.push("No signed PPA — revenue is not contracted while ~16,400 MW waits in NEA's PPA queue.");
  if (on.takeAndPay && d.ppaType === "take_and_pay") k.push("Take-and-pay PPA — NEA is not obliged to buy the energy; banks treat these as unbankable.");
  if (on.rcodPassed && dv.monthsToRCOD !== null && dv.monthsToRCOD < 0 && d.stage !== "operating") k.push("Required COD has passed and the plant is not operating.");
  if (on.minDSCRBelow1 && fin && fin.minDSCR !== null && fin.minDSCR < 1) k.push(`Modelled minimum DSCR is ${fin.minDSCR.toFixed(2)}x — cash flow does not cover debt service in at least one year.`);
  if (on.licenceExpired && dv.licenceExpiry && new Date(dv.licenceExpiry) < new Date()) k.push("Generation licence has expired.");
  const rs = ratingScore(d.rating);
  if (on.defaultRating && rs !== null && rs <= 10) k.push(`Credit rating ${d.rating} indicates default or near-default.`);
  return k;
}

// ---------------------------------------------------------------- evidence penalties
const SEV_PENALTY = { high: 8, medium: 4 };

// Inputs that cannot all be true together, usually because figures for a whole company (several plants)
// were mixed with one plant's capacity, or a unit was misread.
export function dataIssues(d) {
  const out = [];
  const mw = num(d.mw), E = num(d.energyGWh), dry = num(d.dryGWh), cost = num(d.costCr);
  if (mw && E) {
    const plf = (E * 1000) / (mw * 8760) * 100;
    if (plf > 95) out.push(`Annual energy of ${E} GWh is more than ${mw} MW can produce (plant load factor ${Math.round(plf)}%). The energy and the capacity probably describe different things — e.g. a company's total across several plants vs one plant — or a unit was misread. Correct one of them.`);
    else if (plf < 15) out.push(`Annual energy of ${E} GWh is very low for ${mw} MW (plant load factor ${Math.round(plf)}%). Check both figures.`);
  }
  if (E && dry && dry > E) out.push(`Dry-season energy (${dry} GWh) is larger than total energy (${E} GWh).`);
  if (mw && cost) {
    const perMW = cost / mw;
    if (perMW > 60 || perMW < 5) out.push(`Cost of Rs ${cost} crore for ${mw} MW is Rs ${perMW.toFixed(1)} crore per MW, outside any plausible range (Rs 10–40 crore). Check the cost and the capacity.`);
  }
  return out;
}

// Figures that are possible but unusually favourable: the returns are only as good as these inputs.
export function cautions(d, dv, fin) {
  const why = [];
  if (dv.costPerMW !== null && dv.costPerMW < 15) why.push(`cost of Rs ${r1(dv.costPerMW)} crore per MW is well below most peers`);
  if (dv.plf !== null && dv.plf > 75) why.push(`load factor of ${Math.round(dv.plf)}% is very high`);
  if (fin && fin.equityIRR > 30) why.push(`the modelled equity IRR of ${Math.round(fin.equityIRR)}% is far above the usual 12–20%`);
  return why;
}

// The inputs that matter most. A plant already running is judged on its operating date and output, not on its RCOD,
// financial closure or substation.
export function coreFields(d) {
  const all = ["mw", "type", "district", "energyGWh", "dryGWh", "costCr", "debtPct", "interestPct", "ppaStatus", "ppaType", "stage", "promoterMW", "promoterDelays", "genLicenceDate", "entryPrice"];
  return d.stage === "operating" ? [...all, "codDate", "actualGWh"] : [...all, "rcod", "fcStatus", "substationStatus"];
}

// One finding repeated across several documents (or several copies of one document) counts once.
export function uniqueEvidence(evidence) {
  const seen = new Map();
  for (const e of evidence) {
    if (e.confirmed === false) continue;
    const k = [e.kind, e.pillar, e.label].join("|"), had = seen.get(k);
    if (!had) seen.set(k, { ...e, count: 1 });
    else { had.count++; if (e.severity === "high" && had.severity !== "high") seen.set(k, { ...e, count: had.count }); }
  }
  return [...seen.values()];
}

export function analyse(d, settingsIn, evidence = []) {
  evidence = uniqueEvidence(evidence);
  const s = mergeSettings(settingsIn);
  const dv = derive(d, s);
  const fin = model(d, s);
  if (fin) fin.notes.push(`Equity and project cost are assumed to be spent evenly over ${s.constructionYears} construction year(s) before COD.`,
    `Your return assumes the full price is paid today; ${fin.elapsed ? `${r1(fin.elapsed)} years of operation are already used up` : fin.wait ? `the first cash arrives after COD, about ${r1(fin.wait)} years from now` : "cash flows start now"}. All free cash is treated as paid out.`);
  const entryMult = dv.entryPremium || 1;
  const finWithEntry = fin ? model(d, s, { entryMult }) : null;
  const metrics = buildMetrics(d, s, dv, finWithEntry);
  const pillars = PILLARS.map((p) => {
    const ms = metrics.filter((m) => m.pillar === p.id);
    const totalW = ms.reduce((a, m) => a + m.weight, 0);
    let score = totalW ? ms.reduce((a, m) => a + m.score * m.weight, 0) / totalW : null;
    const ev = evidence.filter((e) => e.pillar === p.id && e.kind === "flag" && e.confirmed !== false);
    const penalty = Math.min(20, ev.reduce((a, e) => a + (SEV_PENALTY[e.severity] || 0), 0));
    if (score !== null) score = clamp(score - penalty);
    return { ...p, weight: s.pillarWeights[p.id] ?? p.weight, score: score === null ? null : Math.round(score), metrics: ms, penalty, evidenceCount: ev.length };
  });
  const avail = pillars.filter((p) => p.score !== null);
  const wSum = avail.reduce((a, p) => a + p.weight, 0);
  const base = wSum ? avail.reduce((a, p) => a + p.score * p.weight, 0) / wSum : null;
  // serious red flags should not be averaged away by strong pillars elsewhere
  const flagMetrics = metrics.filter((m) => m.score <= 35 && m.bad);
  const drag = Math.min(s.flagDragCap, flagMetrics.reduce((a, m) => a + (m.score <= 20 ? s.flagDragHigh : s.flagDragMedium), 0));
  const composite = base === null ? null : Math.max(0, Math.round(base - drag));
  // completeness = share of the core inputs present
  const core = coreFields(d);
  const present = core.filter((k) => d[k] !== undefined && d[k] !== null && d[k] !== "" && !(k === "type" && d.typeAssumed));
  const completeness = Math.round((present.length / core.length) * 100);
  const ko = knockouts(d, s, dv, fin);
  let verdict;
  if (ko.length) verdict = { code: "ko", label: "Not investable (knock-out)", tone: "critical" };
  else if (composite === null) verdict = { code: "na", label: "Not enough data", tone: "neutral" };
  else if (completeness < s.minCompleteness) verdict = { code: "data", label: "Provisional — key data missing", tone: "warning" };
  else if (composite >= s.strongCutoff) verdict = { code: "strong", label: "Investable — strong", tone: "good" };
  else if (composite >= s.investableCutoff) verdict = { code: "inv", label: "Investable", tone: "good" };
  else if (composite >= s.conditionalCutoff) verdict = { code: "cond", label: "Conditional — needs mitigants", tone: "warning" };
  else verdict = { code: "no", label: "Not investable", tone: "critical" };

  const strengths = metrics.filter((m) => m.score >= 75 && m.good).map((m) => ({ pillar: m.pillar, label: m.label, value: m.display, text: m.good, score: m.score }));
  const redFlags = metrics.filter((m) => m.score <= 35 && m.bad).map((m) => ({ pillar: m.pillar, label: m.label, value: m.display, text: m.bad, score: m.score, severity: m.score <= 20 ? "high" : "medium" }));
  const watch = metrics.filter((m) => m.score > 35 && m.score < 60 && m.bad).map((m) => ({ pillar: m.pillar, label: m.label, value: m.display, text: m.bad, score: m.score }));
  for (const e of evidence.filter((e) => e.confirmed !== false)) {
    const item = { pillar: e.pillar, label: e.label, value: "From documents", text: e.snippet ? `“…${e.snippet}…”` : e.label, source: e.source, severity: e.severity, fromEvidence: true };
    if (e.kind === "flag") redFlags.push(item); else strengths.push(item);
  }
  redFlags.sort((a, b) => (a.severity === "high" ? 0 : 1) - (b.severity === "high" ? 0 : 1));
  // points each measure takes off the overall score, largest first
  const lost = [];
  for (const p of avail) {
    const totalW = p.metrics.reduce((x, m) => x + m.weight, 0);
    for (const m of p.metrics) if (m.score < 75) lost.push({ id: m.id, pillar: p.id, label: m.label, value: m.display, text: m.bad, score: m.score,
      points: (p.weight / wSum) * (m.weight / totalW) * (100 - m.score) + (m.score <= 35 && m.bad ? (m.score <= 20 ? s.flagDragHigh : s.flagDragMedium) : 0) });
  }
  lost.sort((x, y) => y.points - x.points);
  const scenarios = fin ? scenariosFor(d).map((sc) => {
    const m = model(d, s, { ...sc.mod, entryMult });
    return { ...sc, equityIRR: r1(m.equityIRR), investorIRR: r1(m.investorIRR), minDSCR: r2(m.minDSCR), avgDSCR: r2(m.avgDSCR), payback: r1(m.payback) };
  }) : [];
  return {
    settings: s, derived: dv, fin: finWithEntry, dataIssues: dataIssues(d), cautions: cautions(d, dv, fin), metrics, pillars, lost, missing: core.filter((k) => !present.includes(k)), composite, baseScore: base === null ? null : Math.round(base), drag, completeness, knockouts: ko, verdict,
    strengths, redFlags, watch, scenarios,
    assumptions: [...dv.assumptions, ...(fin ? fin.notes : ["Financial model needs capacity, annual energy and project cost."])],
  };
}

// ---------------------------------------------------------------- peers
export function peerMetrics(p) {
  const mw = num(p.mw), cost = num(p.costCr), E = num(p.energyGWh);
  return {
    costPerMW: mw && cost ? cost / mw : null,
    plf: num(p.plfPct) ?? (mw && E ? (E * 1000) / (mw * 8760) * 100 : null),
    dryShare: E && num(p.dryGWh) ? (num(p.dryGWh) / E) * 100 : null,
    debtPct: num(p.debtPct),
    mw,
    equityIRR: num(p.equityIRR),
    score: num(p.score),
  };
}

export const PEER_DIMENSIONS = [
  { id: "costPerMW", label: "Cost per MW", unit: " cr/MW", better: "low" },
  { id: "plf", label: "Plant load factor", unit: "%", better: "high" },
  { id: "dryShare", label: "Dry-season share", unit: "%", better: "high" },
  { id: "debtPct", label: "Debt share", unit: "%", better: "low" },
  { id: "mw", label: "Capacity", unit: " MW", better: null },
  { id: "equityIRR", label: "Equity IRR (modelled)", unit: "%", better: "high" },
  { id: "score", label: "Investability score", unit: "", better: "high" },
];

export function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

// Compare project values with peers. Returns per-dimension stats + percentile ("better than X% of peers").
export function comparePeers(projectVals, peers, { type = null, sameTypeOnly = false, minYear = null } = {}) {
  const pool = peers.filter((p) => (!sameTypeOnly || !type || !p.type || p.type === type) && (!minYear || !p.year || p.year >= minYear));
  return PEER_DIMENSIONS.map((dim) => {
    const pts = pool.map((p) => ({ name: p.name, v: peerMetrics(p)[dim.id], year: p.year, source: p.source })).filter((x) => x.v !== null && isFinite(x.v));
    const vals = pts.map((x) => x.v).sort((a, b) => a - b);
    const v = projectVals[dim.id];
    let pct = null;
    if (v !== null && v !== undefined && vals.length >= 3 && dim.better) {
      const better = dim.better === "low" ? vals.filter((x) => x > v).length : vals.filter((x) => x < v).length;
      const ties = vals.filter((x) => x === v).length;
      pct = Math.round(((better + ties / 2) / vals.length) * 100);
    }
    return { ...dim, value: v ?? null, n: vals.length, min: vals[0] ?? null, max: vals[vals.length - 1] ?? null, q1: quantile(vals, 0.25), median: quantile(vals, 0.5), q3: quantile(vals, 0.75), percentile: pct, points: pts };
  });
}
