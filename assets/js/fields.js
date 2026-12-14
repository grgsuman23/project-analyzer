// Data fields captured for each project. Drives the review form, AI extraction prompt and report.
// type: num | text | select | date | bool
export const SECTIONS = [
  { id: "identity", label: "Project & location" },
  { id: "size", label: "Size & technical" },
  { id: "offtake", label: "PPA, licences & approvals" },
  { id: "financial", label: "Cost & financing" },
  { id: "promoter", label: "Promoter track record" },
  { id: "investment", label: "Your investment terms" },
];

const YNU = [["", "Unknown"], ["yes", "Yes"], ["no", "No"]];

export const FIELDS = [
  // identity & location
  { id: "name", section: "identity", label: "Project name", type: "text" },
  { id: "company", section: "identity", label: "Developer company", type: "text" },
  { id: "website", section: "identity", label: "Project / company website", type: "text" },
  { id: "river", section: "identity", label: "River / khola", type: "text" },
  { id: "district", section: "identity", label: "District", type: "district" },
  { id: "roadAccess", section: "identity", label: "All-weather road to site", type: "select", options: [["", "Unknown"], ["yes", "Yes"], ["partial", "Partial / seasonal"], ["no", "No"]] },
  { id: "localIssues", section: "identity", label: "Local obstruction / land disputes", type: "select", options: YNU },

  // size & technical
  { id: "mw", section: "size", label: "Installed capacity", unit: "MW", type: "num" },
  { id: "type", section: "size", label: "Project type", type: "select", options: [["ROR", "Run-of-river (ROR)"], ["PROR", "Peaking ROR / semi-reservoir"], ["Storage", "Storage / reservoir"]] },
  { id: "stage", section: "size", label: "Current stage", type: "select", options: [["", "Unknown"], ["survey", "Survey licence"], ["licence", "Generation licence"], ["ppa", "PPA signed, pre-closure"], ["fc", "Financial closure, pre-construction"], ["construction", "Under construction"], ["operating", "Operating"]] },
  { id: "codDate", section: "size", label: "Operating since (COD / grid connection)", type: "date", help: "Actual date the plant started supplying the grid" },
  { id: "actualGWh", section: "size", label: "Actual generation, last 12 months", unit: "GWh", type: "num", help: "For operating plants: energy actually sold to NEA" },
  { id: "energyGWh", section: "size", label: "Annual contract energy", unit: "GWh", type: "num" },
  { id: "dryGWh", section: "size", label: "Dry-season energy", unit: "GWh", type: "num" },
  { id: "grossHead", section: "size", label: "Gross head", unit: "m", type: "num" },
  { id: "netHead", section: "size", label: "Net head", unit: "m", type: "num" },
  { id: "headraceType", section: "size", label: "Headrace (water conveyance)", type: "select", options: [["", "Unknown"], ["tunnel", "Tunnel (underground)"], ["pipe", "Surface pipe"], ["canal", "Canal"], ["mixed", "Mixed"]] },
  { id: "headraceKm", section: "size", label: "Headrace length", unit: "km", type: "num" },
  { id: "penstockKm", section: "size", label: "Penstock length", unit: "km", type: "num" },
  { id: "peakingHours", section: "size", label: "Daily peaking (pondage) hours", unit: "hours", type: "num" },
  { id: "designDischarge", section: "size", label: "Design discharge", unit: "m³/s", type: "num" },
  { id: "progressPct", section: "size", label: "Construction progress", unit: "%", type: "num" },
  { id: "txLineKm", section: "size", label: "Own transmission line length", unit: "km", type: "num" },
  { id: "txProgressPct", section: "size", label: "Transmission line progress", unit: "%", type: "num" },
  { id: "substation", section: "size", label: "Connecting substation", type: "text" },
  { id: "substationStatus", section: "size", label: "Substation / line status", type: "select", options: [["", "Unknown"], ["existing", "Existing & operating"], ["under_construction", "Under construction"], ["planned", "Planned / not started"]] },
  { id: "curtailment", section: "size", label: "Corridor under NEA curtailment ('contingency')", type: "select", options: YNU },
  { id: "epcType", section: "size", label: "Construction contracting", type: "select", options: [["", "Unknown"], ["epc", "Single EPC / turnkey"], ["multi", "Multiple packages"], ["self", "Self-managed"]] },
  { id: "epcContractor", section: "size", label: "Main contractor", type: "text" },

  // offtake & regulatory
  { id: "ppaStatus", section: "offtake", label: "PPA status", type: "select", options: [["", "Unknown"], ["signed", "Signed"], ["applied", "Applied / awaiting"], ["none", "Not applied"]] },
  { id: "ppaType", section: "offtake", label: "PPA modality", type: "select", options: [["", "Unknown"], ["take_or_pay", "Take-or-pay"], ["take_and_pay", "Take-and-pay"]] },
  { id: "ppaDate", section: "offtake", label: "PPA date", type: "date" },
  { id: "dryMonths", section: "offtake", label: "PPA season split", type: "select", options: [["", "Unknown"], ["4", "4 dry / 8 wet months"], ["6", "6 dry / 6 wet months"]], help: "The 30% minimum dry-energy share applies to 6-dry / 6-wet PPAs, not to 4-dry / 8-wet ones" },
  { id: "dryRate", section: "offtake", label: "Dry-season tariff", unit: "Rs/kWh", type: "num" },
  { id: "wetRate", section: "offtake", label: "Wet-season tariff", unit: "Rs/kWh", type: "num" },
  { id: "rcod", section: "offtake", label: "Current / proposed RCOD", type: "date" },
  { id: "rcodOriginal", section: "offtake", label: "Original RCOD in PPA (if extended)", type: "date" },
  { id: "genLicenceDate", section: "offtake", label: "Generation licence issued", type: "date" },
  { id: "genLicenceExpiry", section: "offtake", label: "Generation licence valid till", type: "date" },
  { id: "eiaStatus", section: "offtake", label: "EIA / IEE approved", type: "select", options: YNU },
  { id: "landStatus", section: "offtake", label: "Land acquisition", type: "select", options: [["", "Unknown"], ["done", "Complete"], ["partial", "Partial"], ["pending", "Pending"]] },
  { id: "fcStatus", section: "offtake", label: "Financial closure achieved", type: "select", options: YNU },
  { id: "leadBank", section: "offtake", label: "Lead bank", type: "text" },

  // financial
  { id: "costCr", section: "financial", label: "Total project cost (incl. IDC)", unit: "Rs crore", type: "num" },
  { id: "debtPct", section: "financial", label: "Debt share", unit: "%", type: "num" },
  { id: "interestPct", section: "financial", label: "Loan interest rate", unit: "%", type: "num" },
  { id: "tenorYrs", section: "financial", label: "Loan tenor after COD", unit: "years", type: "num" },
  { id: "claimedEquityIRR", section: "financial", label: "Equity IRR claimed by developer", unit: "%", type: "num" },
  { id: "claimedPayback", section: "financial", label: "Payback claimed", unit: "years", type: "num" },
  { id: "costOverrun", section: "financial", label: "Cost revised upward / rights issue for overrun", type: "select", options: YNU },

  // promoter
  { id: "promoterGroup", section: "promoter", label: "Promoter group", type: "text" },
  { id: "promoterProjects", section: "promoter", label: "Projects the group already operates", unit: "count", type: "num" },
  { id: "promoterMW", section: "promoter", label: "Operating MW of the group", unit: "MW", type: "num" },
  { id: "promoterYears", section: "promoter", label: "Years in hydropower", unit: "years", type: "num" },
  { id: "promoterDelays", section: "promoter", label: "Past projects delayed beyond RCOD", type: "select", options: [["", "Unknown"], ["none", "None / on time"], ["some", "Some"], ["many", "Repeatedly"]] },
  { id: "promoterHealth", section: "promoter", label: "Group's other projects — financial health", type: "select", options: [["", "Unknown"], ["healthy", "Profitable / healthy"], ["mixed", "Mixed"], ["loss", "Loss-making"]] },
  { id: "groupCompanies", section: "promoter", label: "Group's other hydro companies (names or NEPSE symbols)", type: "text", help: "e.g. Himal Dolakha, Joshi Hydropower, MKHL" },
  { id: "promoterNote", section: "promoter", label: "Promoter note (shown on snapshot)", type: "text", help: "e.g. Joshi and Himal Dolakha hydros loss-making" },
  { id: "rating", section: "promoter", label: "Credit rating / IPO grade", type: "text", help: "e.g. [ICRANP-IR] BB+, CARE-NP BBB-, IPO Grade 3" },
  { id: "ratingWatchNeg", section: "promoter", label: "Rating on watch negative", type: "select", options: YNU },
  { id: "litigation", section: "promoter", label: "Material litigation / regulatory action", type: "select", options: YNU },

  // investment
  { id: "entryPrice", section: "investment", label: "Your entry price per share", unit: "Rs", type: "num" },
  { id: "faceValue", section: "investment", label: "Face value per share", unit: "Rs", type: "num" },
  { id: "ipoStatus", section: "investment", label: "IPO status", type: "select", options: [["", "Unknown"], ["listed", "Already listed"], ["pipeline", "IPO in SEBON pipeline"], ["not_yet", "Not yet applied"]] },
  { id: "ipoStage", section: "investment", label: "SEBON IPO stage", type: "select", options: [["", "Unknown"], ["approved", "SEBON approved – issue pending"], ["5", "Stage 5 – reply under review"], ["4", "Stage 4 – reply received"], ["3", "Stage 3 – comment sent"], ["2", "Stage 2 – under preliminary review"], ["1", "Stage 1 – application received"]], help: "From SEBON's stage-wise IPO application list" },
  { id: "ipoAppliedDate", section: "investment", label: "IPO application date (SEBON)", type: "date" },
  { id: "yearsToIPO", section: "investment", label: "Expected years until IPO", unit: "years", type: "num" },
];

export const FIELD_MAP = Object.fromEntries(FIELDS.map((f) => [f.id, f]));

// Field list sent to the AI backend so prompts always match the form.
export function fieldSpec() {
  return FIELDS.map((f) => {
    const opts = f.options ? ` one of [${f.options.filter((o) => o[0] !== "").map((o) => `"${o[0]}"`).join(", ")}]` : "";
    const t = f.type === "num" ? "number" : f.type === "date" ? "ISO date YYYY-MM-DD (convert Bikram Sambat to AD)" : "string";
    return `- ${f.id}: ${f.label}${f.unit ? " in " + f.unit : ""} (${t}${opts})`;
  }).join("\n");
}
