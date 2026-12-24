// Benchmarks, reference data, default settings and policy context.
// Every threshold here is editable in the app (Methodology & Settings tab).
// Policy notes are dated so the team can see when they need refreshing.

export const POLICY_AS_OF = "December 2026";

export const POLICY_NOTES = [
  {
    title: "PPA rates (run-of-river / PROR)",
    text: "NEA's posted rate is Rs 8.40/kWh in the dry season and Rs 4.80/kWh in the wet season; PROR projects earn higher peak-hour dry rates. Reservoir projects have a separate tariff (Rs 12.40 dry / Rs 7.10 wet historically; ERC's 2026 directive caps projects up to 100 MW and prices larger ones on cost).",
    source: "https://kathmandupost.com/money/2026/07/26/nepal-power-monopoly-yet-to-commit-purchases-from-281-projects-worth-16-425-77-mw",
  },
  {
    title: "Take-or-pay vs take-and-pay",
    text: "The FY 2082/83 budget moved run-of-river PPAs to take-and-pay, which stalled new PPAs. The FY 2083/84 budget said new PPAs will be take-or-pay, PPAs for projects under 10 MW will be signed immediately, and licences of projects that signed PPAs but have not started construction may be cancelled. Treat a missing or take-and-pay PPA as a major risk.",
    source: "https://ekantipur.com/business/2026/05/29/en/immediate-ppa-for-projects-with-a-capacity-of-less-than-10-mw-52-58.html",
  },
  {
    title: "PPA queue",
    text: "As of July 2026, 281 projects totalling about 16,426 MW were waiting for NEA to commit purchases. A project without a signed PPA may wait years.",
    source: "https://kathmandupost.com/money/2026/07/26/nepal-power-monopoly-yet-to-commit-purchases-from-281-projects-worth-16-425-77-mw",
  },
  {
    title: "Grid curtailment ('contingency')",
    text: "In July 2026 NEA directed projects to cut output because of monsoon surplus and transmission constraints; IPPAN said 30+ projects sit in the 'contingency' category. A project waiting on a substation or line is exposed.",
    source: "https://kathmandupost.com/national/2026/07/01/nea-directs-hydropower-projects-to-cut-output-amid-monsoon-surplus-and-transmission-constraints",
  },
  {
    title: "Promoter-share lock-in",
    text: "Promoter shares are locked in for three years after IPO allotment, so promoter investors should plan for limited liquidity until then.",
    source: "https://kathmandupost.com/money/2026/06/12/promoters-step-down-to-sell-shares-as-loophole-in-lock-in-rules-fuels-concern",
  },
  {
    title: "Licence performance",
    text: "DoED's licence performance dashboard (mid-June 2026) showed 20 companies with 1,651 MW holding generation licences and PPAs but without financial closure. Developers get up to five years after the generation licence to close financing.",
    source: "https://kathmandupost.com/national/2026/06/28/over-half-of-licensed-hydropower-projects-in-nepal-show-weak-progress",
  },
];

// Nepal's 77 districts by province.
export const DISTRICTS = {
  Koshi: ["Taplejung", "Panchthar", "Ilam", "Jhapa", "Morang", "Sunsari", "Dhankuta", "Terhathum", "Sankhuwasabha", "Bhojpur", "Solukhumbu", "Okhaldhunga", "Khotang", "Udayapur"],
  Madhesh: ["Saptari", "Siraha", "Dhanusha", "Mahottari", "Sarlahi", "Bara", "Parsa", "Rautahat"],
  Bagmati: ["Sindhuli", "Ramechhap", "Dolakha", "Sindhupalchok", "Kavrepalanchok", "Lalitpur", "Bhaktapur", "Kathmandu", "Nuwakot", "Rasuwa", "Dhading", "Makwanpur", "Chitwan"],
  Gandaki: ["Gorkha", "Lamjung", "Tanahun", "Syangja", "Kaski", "Manang", "Mustang", "Myagdi", "Parbat", "Baglung", "Nawalpur"],
  Lumbini: ["Gulmi", "Palpa", "Arghakhanchi", "Kapilvastu", "Rupandehi", "Parasi", "Dang", "Banke", "Bardiya", "Pyuthan", "Rolpa", "Rukum East"],
  Karnali: ["Rukum West", "Salyan", "Dolpa", "Humla", "Jumla", "Kalikot", "Mugu", "Surkhet", "Dailekh", "Jajarkot"],
  Sudurpashchim: ["Bajura", "Bajhang", "Achham", "Doti", "Kailali", "Kanchanpur", "Dadeldhura", "Baitadi", "Darchula"],
};

export const DISTRICT_ALIASES = {
  "Sindhupalchowk": "Sindhupalchok", "Kavre": "Kavrepalanchok", "Kabhrepalanchok": "Kavrepalanchok",
  "Tehrathum": "Terhathum", "Udaypur": "Udayapur", "Dhanusa": "Dhanusha", "Makawanpur": "Makwanpur",
  "Nawalparasi East": "Nawalpur", "Nawalparasi West": "Parasi", "Solu": "Solukhumbu", "Sankhuwa": "Sankhuwasabha",
  "Tanahu": "Tanahun", "Rukum Paschim": "Rukum West", "Rukum Purba": "Rukum East", "Kapilbastu": "Kapilvastu",
};

export function provinceOf(district) {
  for (const [p, list] of Object.entries(DISTRICTS)) if (list.includes(district)) return p;
  return "";
}

// Geographic risk heuristics (editable in Settings). "high" = recent flood / GLOF / debris-flow
// damage to hydropower in the district; "remote" = long haul, weaker road access and grid.
export const DEFAULT_GEO = {
  highHazard: ["Sindhupalchok", "Rasuwa", "Taplejung", "Sankhuwasabha", "Manang", "Solukhumbu"],
  mountain: ["Dolakha", "Gorkha", "Mustang", "Myagdi", "Lamjung", "Dolpa", "Jumla", "Mugu", "Humla", "Bajura", "Bajhang", "Darchula", "Kalikot", "Ramechhap", "Okhaldhunga", "Khotang", "Panchthar"],
  remote: ["Humla", "Mugu", "Dolpa", "Jumla", "Kalikot", "Bajura", "Bajhang", "Darchula", "Jajarkot"],
};

// Piecewise-linear scoring curves: [[x, score], ...] (score 0-100, interpolated, clamped at ends).
export const CURVES = {
  // operating plants
  yearsOperating: [[0, 70], [1, 80], [2, 90], [3, 100]],
  generationRatio: [[0.7, 20], [0.8, 45], [0.9, 70], [0.95, 85], [1.0, 100]],
  costPerMW: {
    ROR: [[14, 100], [18, 85], [21, 65], [25, 35], [30, 10]],
    PROR: [[16, 100], [20, 82], [24, 60], [28, 35], [34, 10]],
    Storage: [[20, 100], [25, 80], [30, 60], [36, 35], [45, 10]],
  },
  plf: [[40, 10], [50, 40], [57, 70], [62, 90], [70, 85], [77, 50], [85, 20]],
  // a dry-energy mix counts as a strength (score ≥ 75) only above 33%
  dryShare: { ROR: [[15, 15], [22, 35], [28, 55], [33, 74], [33.3, 75], [38, 88], [42, 100]], PROR: [[20, 20], [27, 45], [33, 74], [33.3, 75], [38, 92], [42, 100]], Storage: [[30, 30], [33, 60], [40, 75], [50, 100]] },
  revenueYield: [[9, 10], [11, 40], [13, 65], [15, 85], [17, 100]],
  debtPct: [[60, 95], [70, 85], [75, 65], [80, 35], [85, 10]],
  interestPct: [[7, 95], [9, 80], [11, 55], [13, 30], [15, 10]],
  avgDSCR: [[1.0, 5], [1.15, 30], [1.3, 60], [1.5, 85], [1.8, 100]],
  minDSCR: [[0.9, 0], [1.0, 20], [1.1, 45], [1.25, 75], [1.4, 95]],
  equityIRR: [[6, 5], [10, 30], [13, 55], [16, 80], [20, 100]],
  projectIRR: [[6, 10], [9, 40], [11, 65], [13, 85], [16, 100]],
  payback: [[5, 100], [8, 80], [11, 55], [14, 30], [18, 10]],
  licenceYears: [[15, 10], [22, 40], [27, 70], [30, 90]],
  txLineKm: [[0, 100], [5, 90], [15, 65], [30, 40], [50, 20]],
  sizeMW: [[1, 30], [5, 50], [10, 70], [25, 90], [100, 90], [200, 75], [400, 60], [800, 45]],
  entryPremium: [[1.0, 95], [1.25, 75], [1.5, 55], [2.0, 30], [3.0, 10]],
  yearsToLiquidity: [[3, 90], [5, 65], [7, 40], [9, 20]],
  promoterMW: [[0, 25], [5, 50], [20, 70], [50, 85], [100, 95]],
  promoterYears: [[0, 25], [3, 45], [7, 70], [12, 90]],
  // surface headrace pipe/canal: long exposed alignments face floods, landslides and rockfall
  headraceSurfaceKm: [[0.5, 80], [2, 60], [4, 40], [7, 22], [10, 12]],
  penstockKm: [[0.4, 85], [0.8, 72], [1.2, 58], [2, 35], [3, 18]],
  // very high head lowers cost but raises pressure, wear and construction difficulty
  grossHeadRisk: [[200, 75], [500, 70], [700, 55], [850, 38], [1000, 25]],
  peakingHours: [[0, 45], [2, 62], [4, 78], [6, 90]],
  monthsLate: [[0, 75], [6, 50], [12, 32], [18, 18], [30, 5]],
};

// NEA PROR dry-season peak tariff by daily peaking hours (Rs/kWh); non-peak dry hours earn the normal dry rate.
export const PEAK_RATES = [[1, 8.5], [2, 8.8], [3, 9.4], [4, 10.55]];
export const HEAD_REFERENCE = { name: "Upper Tamakoshi", head: 822 };

export const PILLARS = [
  { id: "financial", label: "Financial", weight: 25, blurb: "Cost per MW, revenue yield, leverage, interest, DSCR, IRR, payback" },
  { id: "technical", label: "Technical", weight: 20, blurb: "Hydrology & PLF, dry-season energy, type, grid evacuation, construction progress, EPC" },
  { id: "offtake", label: "Offtake & regulatory", weight: 15, blurb: "PPA status and modality, licence life, RCOD, financial closure, approvals" },
  { id: "promoter", label: "Promoter track record", weight: 15, blurb: "Operating projects & MW, years in sector, past delays, credit rating, disputes" },
  { id: "location", label: "Geographic location", weight: 10, blurb: "Hazard exposure, remoteness, road access, distance to substation, local issues" },
  { id: "size", label: "Project size", weight: 5, blurb: "Scale economics vs execution risk" },
  { id: "investment", label: "Investment terms", weight: 10, blurb: "Entry price vs face value, IPO timing and lock-in, your IRR at entry price" },
];

export const DEFAULT_SETTINGS = {
  investableCutoff: 65,
  strongCutoff: 78,
  conditionalCutoff: 50,
  minCompleteness: 55,
  knockouts: { noPPA: true, takeAndPay: true, rcodPassed: true, minDSCRBelow1: true, licenceExpired: true, defaultRating: true },
  dryRate: 8.4,
  wetRate: 4.8,
  escalationPct: 3,
  escalationCount: 8,
  energyHaircutPct: 5,
  defaultDryShare: 30,
  omPct: 1.5,
  omEscalationPct: 5,
  insurancePct: 0.35,
  taxRatePct: 20,
  taxHolidayFull: 10,
  taxHolidayHalf: 5,
  royaltyCapEarly: 100,
  royaltyCapLate: 1000,
  royaltyEnergyEarlyPct: 2,
  royaltyEnergyLatePct: 10,
  royaltyStepYear: 15,
  defaultInterestPct: 7,
  defaultDebtPct: 70,
  defaultTenorYrs: 12,
  licenceTermYrs: 35,
  modelYearsCap: 30,
  lockInYears: 3,
  faceValue: 100,
  dryDays: 182,
  constructionYears: 3,
  flagDragHigh: 2,
  flagDragMedium: 1,
  flagDragCap: 12,
  targetReturnPct: 15, // return used for the highest price worth paying
  minDrySharePct: 30,
  dryShareGoodPct: 33, // strength only above this
  geo: DEFAULT_GEO,
  pillarWeights: Object.fromEntries(PILLARS.map((p) => [p.id, p.weight])),
};

// Seed peer set: published figures for Nepali projects (as reported; vintage matters, older
// projects were cheaper). Every saved analysis in the Library also becomes a peer.
export const SEED_PEERS = [
  { name: "Mid-Chameliya HEP", mw: 28.3, type: "ROR", district: "Darchula", costCr: 624, energyGWh: 185.62, dryGWh: 67.1, year: 2025, note: "PPA Oct 2023; financial closure Jun 2025", source: "https://nepsetrading.com/blog/mid-chameliya-hydropower-project-moves-closer-to-construction-with-rs-623-billion-investment" },
  { name: "Budhigandaki semi-reservoir (Times Energy / Sahas Urja)", mw: 341, type: "PROR", district: "Gorkha", costCr: 7000, energyGWh: 1867.77, debtPct: 75, year: 2025, note: "Financial closure Aug 2025, 10-bank consortium", source: "https://www.myrepublica.nagariknetwork.com/news/ten-banks-pledge-rs-70-billion-investment-for-341-mw-budhigandaki-hydropowe-15-83.html" },
  { name: "Dudhkoshi-2 (Jaleshwor)", mw: 70, type: "ROR", district: "Solukhumbu", costCr: 1500, energyGWh: 417.41, year: 2025, note: "Financial closure Sep 2025, Laxmi Sunrise-led", source: "https://myrepublica.nagariknetwork.com/amp/news/laxmi-sunrise-bank-led-consortium-to-invest-on-70-mw-dudhkoshi-2-hydropower-41-56.html" },
  { name: "Tila-1", mw: 440, type: "", district: "Kalikot", costCr: 5940, debtPct: 75, year: 2026, note: "NMB-led consortium debt Rs 44.55 bn", source: "https://www.spotlightnepal.com/2026/08/20/nmb-signed-to-fund-tila2-hydropower-project-to-receive-420-mw-capacity/" },
  { name: "Tila-2", mw: 420, type: "", district: "Kalikot", costCr: 7007, year: 2026, note: "Financial closure Aug 2026", source: "https://www.spotlightnepal.com/2026/08/20/nmb-signed-to-fund-tila2-hydropower-project-to-receive-420-mw-capacity/" },
  { name: "Jaldigad", mw: 22.5, type: "", district: "Rukum West", costCr: 460, debtPct: 73, year: 2025, note: "RBB-led financial closure", source: "https://english.ratopati.com/story/79660/investment-of-rs-46-billion-raised-in-2250-mw-jaldigad-hydropower-project" },
  { name: "Upper Chameliya", mw: 53.85, type: "ROR", district: "Darchula", costCr: 1115, year: null, note: "EIA estimate (DoED)", source: "https://www.myrepublica.nagariknetwork.com/index.php/news/eia-report-estimates-construction-cost-of-upper-chameliya-hydropower-project-at-rs-11-15-billion" },
  { name: "Tamakoshi-5", mw: 99.8, type: "", district: "Dolakha", costCr: 2455, year: null, note: "Cost revised ~16% up per ICRA Nepal", source: "https://newbusinessage.com/news/47284/cost-of-tamakoshi-5-hydropower-project-rises" },
  { name: "Lower Hewa Khola", mw: 21.6, type: "ROR", district: "Panchthar", costCr: 386.6, plfPct: 61, year: 2018, rating: "ICRA IPO Grade 4", note: "PPA escalation 3% x5", source: "https://www.sharesansar.com/index.php/newsdetail/icra-nepal-assigns-icra-grade-4-indicating-below-average-fundamentals-to-the-proposed-ipo-of-mountain-hydro-nepal-limited" },
  { name: "Makari Gad", mw: 10, type: "", district: "Darchula", costCr: 205, debtPct: 70, year: 2019, rating: "ICRANP-IR BB (2025)", source: "https://www.sharesansar.com/newsdetail/icra-nepal-assigns-long-term-rating-of-icranp-lbb-to-the-long-term-loans-and-short-term-rating-of-icranp-a4-to-the-short-term-loans-of-makari-gad-hydropower" },
  { name: "Ghar Khola (Myagdi Hydropower)", mw: 14, type: "", district: "Myagdi", costCr: 241.6, energyGWh: 80, debtPct: 70, year: 2020, source: "https://www.sharesansar.com/newsdetail/icra-nepal-assigns-lbb-and-a4-to-long-term-and-short-term-funds-of-myagdi-hydropower-hydropowers-capacity-at-14-mw-with-an-annual-production-of-80-gwh" },
  { name: "Maya Khola", mw: 14.9, type: "", district: "Sankhuwasabha", costCr: 250.2, year: 2020, source: "https://www.sharesansar.com/newsdetail/icra-nepal-reaffirms-credit-rating-of-maya-khola-hydropower-company-short-term-and-long-terms-loans-worth-rs182-arba-rated?skip=true" },
  { name: "Upper Balephi A", mw: 36, type: "", district: "Sindhupalchok", costCr: 608.4, year: 2019, rating: "ICRA IPO Grade 4+", source: "https://sharesansar.com/index.php/newsdetail/icra-nepal-has-assigned-grade-4-to-the-upcoming-ipo-of-balephi-hydropower-rating-indicates-below-average-fundamentals" },
  { name: "Upper Seti (Bajhang)", mw: 216, type: "PROR", district: "Bajhang", energyGWh: 1229, year: 2025, note: "Financial closure Aug 2025", source: "https://www.sharesansar.com/index.php/newsdetail/upper-seti-hydropower-project-secures-npr-416-billion-funding-a-major-leap-for-nepals-energy-future-2025-08-03" },
];

// Credit rating -> 0-100 score. Handles ICRA Nepal ([ICRANP] LBB+, [ICRANP-IR] A-), CARE Ratings
// Nepal (CARE-NP BBB) and IPO grades (Grade 1 strong ... Grade 5 poor).
export function ratingScore(text) {
  if (!text) return null;
  const t = String(text).toUpperCase();
  const g = t.match(/GRADE\s*([1-5])\s*([+-]?)/);
  if (g) {
    const base = { 1: 95, 2: 80, 3: 60, 4: 40, 5: 20 }[g[1]];
    return base + (g[2] === "+" ? 5 : g[2] === "-" ? -5 : 0);
  }
  const m = t.match(/(?:ICRANP(?:-IR)?\]?|CARE[- ]?NP|CRISIL|IND|\b)\s*L?(AAA|AA|A|BBB|BB|B|C|D)\s*([+-]?)/);
  if (!m) return null;
  const base = { AAA: 100, AA: 92, A: 82, BBB: 68, BB: 50, B: 30, C: 10, D: 0 }[m[1]];
  return Math.max(0, Math.min(100, base + (m[2] === "+" ? 4 : m[2] === "-" ? -4 : 0)));
}

// IPO progress through SEBON (IPO Application Status, stage-wise). Score = how close an exit/listing is;
// years = typical time from that stage to IPO allotment (edit "Expected years until IPO" to override).
export const IPO_STAGES = [
  // [value, label, score, yearsToIPO]
  ["listed", "Listed on NEPSE", 100, 0],
  ["approved", "SEBON approved – issue pending", 90, 0.5],
  ["5", "Stage 5 – reply under review", 75, 0.75],
  ["4", "Stage 4 – reply received", 65, 1],
  ["3", "Stage 3 – comment sent", 55, 1.5],
  ["2", "Stage 2 – under preliminary review", 45, 1.75],
  ["1", "Stage 1 – application received", 35, 2],
  ["not_yet", "Not yet applied to SEBON", 20, null],
];
export const IPO_STALE_MONTHS = 24; // an application sitting at Stage 1–3 longer than this is treated as stuck

