// What to do next: the missing inputs that matter most, and what to ask for on each red flag.
import { FIELD_MAP } from "./fields.js?v=54";

const ASK = {
  mw: ["Confirm the installed capacity", "Generation licence"],
  type: ["Confirm whether the plant is run-of-river, peaking or storage", "PPA or project report"],
  district: ["Confirm the project's district", "Generation licence"],
  energyGWh: ["Get the annual contract energy", "PPA energy table"],
  dryGWh: ["Get the split of dry and wet season energy", "PPA energy table"],
  costCr: ["Get the latest total project cost, including interest during construction", "Bank appraisal or rating rationale"],
  debtPct: ["Get the debt-to-equity ratio", "Loan agreement or rating rationale"],
  interestPct: ["Get the current loan interest rate and how it resets", "Loan agreement or latest bank statement"],
  ppaStatus: ["Ask for a copy of the signed PPA", "Company or NEA"],
  ppaType: ["Check whether the PPA is take-or-pay or take-and-pay", "PPA payment clause"],
  stage: ["Confirm the current stage", "Latest progress report"],
  promoterMW: ["List the promoters' operating plants and their MW", "Company profile or DoED list"],
  promoterDelays: ["Check whether the promoters' earlier plants met their RCOD", "Rating rationales of group companies"],
  genLicenceDate: ["Get the generation licence issue date", "DoED licence"],
  entryPrice: ["Enter the price per share you are offered", "Term sheet"],
  rcod: ["Get the required COD in the PPA and any extension", "PPA and NEA extension letter"],
  fcStatus: ["Confirm that financial closure is done and with which banks", "Consortium loan agreement"],
  substationStatus: ["Check whether the connecting substation is ready", "NEA grid connection agreement"],
  codDate: ["Get the actual COD", "NEA COD certificate"],
  actualGWh: ["Get energy sold in the last 12 months", "NEA monthly invoices"],
};
const ACT = {
  costPerMW: "Ask for a cost breakdown by package, and how much is already contracted at a fixed price.",
  revenueYield: "Recheck the PPA energy and tariff; at this yield the entry price is your main protection.",
  minDSCR: "Ask the lead bank for the repayment schedule and whether it can be stretched or restructured.",
  equityIRR: "Negotiate the entry price; the price guide shows what it is worth to you.",
  investorIRR: "Negotiate the entry price; the price guide shows what it is worth to you.",
  payback: "Ask for the planned dividend policy and the loan's cash sweep terms.",
  debtPct: "Ask who funds an overrun: get a written sponsor support undertaking.",
  interestPct: "Ask for the bank's base rate premium and whether it can be repriced.",
  costOverrun: "Ask how the overrun was funded and whether another call on shareholders is planned.",
  plf: "Check the hydrology study: years of flow records and the design discharge.",
  dryShare: "Model the wet-season curtailment case before agreeing a price.",
  type: "Ask how much wet-season energy NEA has refused in this corridor.",
  stage: "Tie your payment to milestones rather than paying in full now.",
  opYears: "Wait for one full dry season of invoices, or price in the uncertainty.",
  generation: "Compare 12 months of NEA invoices with the contract energy, month by month.",
  grid: "Get NEA's written completion date for the substation, and any interim evacuation plan.",
  txLineKm: "Check right-of-way agreements along the whole line.",
  curtailment: "Ask for last monsoon's dispatch instructions and lost energy.",
  headrace: "Ask for the slope-protection design and the insurance cover on the surface alignment.",
  penstock: "Ask for the anchor-block and slope-stability design along the penstock.",
  head: "Check the turbine supplier's record at this head, and the sediment-handling design.",
  txProgress: "Get a dated completion plan for the line and its right-of-way status.",
  ppa: "Do not pay before the PPA is signed, or make it a condition of payment.",
  ppaIdle: "Ask for proof that construction has begun, since the licence may be cancelled.",
  licence: "Ask whether the licence can be extended, and use the shorter life when pricing.",
  rcod: "Ask for NEA's written RCOD extension and the penalty calculation.",
  late: "Ask for NEA's RCOD extension letter, the penalty so far and the escalations lost.",
  fc: "Make financial closure a condition of payment.",
  land: "Ask for the list of plots still to be acquired and any court cases.",
  eia: "Ask for the EIA approval letter or its expected date.",
  promoterMW: "Meet the site team; ask who has built a plant of this size before.",
  promoterProjects: "Meet the site team; ask who has built a plant of this size before.",
  promoterDelays: "Ask why earlier projects slipped and what has changed.",
  promoterHealth: "Read the group companies' latest annual reports; check for cross-guarantees.",
  rating: "Read the rating rationale's list of concerns and ask management about each.",
  litigation: "Get a legal opinion on the case and the worst outcome.",
  hazard: "Ask for the design flood, the insurance policy and its exclusions.",
  remote: "Check road condition in the monsoon and the spare-parts plan.",
  road: "Check road condition in the monsoon and the spare-parts plan.",
  localIssues: "Ask for the signed agreement with the affected community.",
  entryPremium: "Ask what justifies the premium; compare it with the price guide.",
  liquidity: "Agree an exit clause, such as a buy-back if the IPO slips.",
  ipoStage: "Ask for the issue manager's timeline and SEBON's latest letter.",
};

/** [{kind: "data"|"risk", id, title, detail}] — questions for the promoter, most valuable first. */
export function nextSteps(a, limit = 8) {
  const risks = [], seen = new Set();
  for (const m of a.lost) {
    if (m.score > 45 || !ACT[m.id] || seen.has(ACT[m.id])) continue;
    seen.add(ACT[m.id]);
    risks.push({ kind: "risk", id: m.id, title: m.label, value: m.value, detail: m.id === "ipoStage" && /not yet/i.test(m.value) ? "Ask when the board plans to apply to SEBON and whether an issue manager is appointed." : ACT[m.id] });
  }
  const data = a.missing.filter((k) => ASK[k]).map((k) => ({ kind: "data", id: k, title: ASK[k][0], detail: `Source: ${ASK[k][1]}`, label: FIELD_MAP[k]?.label }));
  return { risks: risks.slice(0, limit), data };
}
