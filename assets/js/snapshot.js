// Investment Snapshot: a one-glance card of strengths and red flags, each with project-vs-peer bars.
import { peerMetrics, quantile } from "./engine.js?v=54";
import { HEAD_REFERENCE, DEFAULT_GEO, ratingScore } from "./benchmarks.js?v=54";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (v) => (v === "" || v === null || v === undefined || !isFinite(Number(v)) ? null : Number(v));
const f = (v, dp = 1) => (v === null || v === undefined || !isFinite(v) ? "—" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: dp, minimumFractionDigits: 0 }));

const ICONS = {
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.7 0-2.8 1-2.8 2.2 0 2.8 5.6 1.4 5.6 4.1 0 1.2-1.2 2.2-2.8 2.2-1.1 0-2.1-.5-2.6-1.5M12 6v2M12 16v2"/>',
  gauge: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 9v5M12 17h.01"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5.5 5"/>',
  trend: '<path d="M3 17 9 11l4 4 8-8"/><path d="M15 7h6v6"/>',
  thumb: '<path d="M7 11v9H3v-9zM7 11l4-8c1.7 0 3 1.3 3 3v3h5.5a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 18.3 20H7"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  wave: '<path d="M2 12c2-3 4-3 6 0s4 3 6 0 4-3 6 0M2 18c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k] || ICONS.gauge}</svg>`;
const TYPE_LABEL = { ROR: "Run-of-river", PROR: "Peaking RoR", Storage: "Storage" };

function peerStats(pool, type) {
  const rows = pool.map((p) => {
    const m = peerMetrics(p);
    const E = num(p.energyGWh), mw = num(p.mw);
    const dry = num(p.dryGWh) ?? (E ? E * 0.3 : null);
    const rev = E && mw ? ((dry * 8.4 + (E - dry) * 4.8) * 1e6) / 1e6 / mw : null; // NPR million per MW a year
    return { ...p, epm: E && mw ? E / mw : null, rpm: rev, cpm: m.costPerMW !== null ? m.costPerMW * 10 : null, headraceKm: num(p.headraceKm), penstockKm: num(p.penstockKm), grossHead: num(p.grossHead) };
  });
  const med = (k) => { const v = rows.map((r) => r[k]).filter((x) => x !== null && isFinite(x)).sort((a, b) => a - b); return { v: quantile(v, 0.5), n: v.length }; };
  return { epm: med("epm"), rpm: med("rpm"), cpm: med("cpm"), headraceKm: med("headraceKm"), penstockKm: med("penstockKm"), grossHead: med("grossHead"), n: rows.length };
}

// rows: [{label, value, display}] ; bars scale to the largest value in the tile
function barsHtml(rows, tone) {
  const vals = rows.map((r) => r.value).filter((v) => v !== null && isFinite(v));
  const max = Math.max(...vals, 0) || 1;
  return `<div class="ss-rows">${rows.map((r, i) => `<div class="ss-row"><span class="ss-rl">${esc(r.label)}</span><span class="ss-track"><span class="ss-bar ${tone}${i ? " ss-soft" : ""}" style="width:${Math.max(3, Math.min(100, ((r.max ? r.value / r.max : r.value / max)) * 100))}%"></span></span><span class="ss-rv">${esc(r.display ?? f(r.value))}</span></div>`).join("")}</div>`;
}

function tile(t) {
  return `<div class="ss-tile ${t.kind}${t.wide ? " ss-wide" : ""}"><div class="ss-head"><span class="ss-ico">${icon(t.icon)}</span><div><div class="ss-big">${esc(t.headline)}</div>${t.lines.map((l) => `<div class="ss-sub">${esc(l)}</div>`).join("")}</div></div>${t.rows && (t.rows.length > 1 || t.rows[0]?.max) ? barsHtml(t.rows, t.kind === "good" ? "g" : "r") : ""}</div>`;
}

const validDate_ = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
const fmtDate = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const IPO_LABEL = { listed: "Listed on NEPSE", pipeline: "IPO in SEBON pipeline", not_yet: "IPO not yet applied" };

export function snapshotTiles({ a, d, pool, short }) {
  const dv = a.derived, fin = a.fin, s = a.settings;
  const P = peerStats(pool, d.type);
  const me = short || "Project";
  const good = [], bad = [];
  const peerRow = (stat, dp = 1) => (stat.n >= 3 ? [{ label: "Peers", value: stat.v, display: f(stat.v, dp) }] : []);

  for (const x of a.dataIssues || []) bad.push({ kind: "bad", icon: "alert", headline: "Figures don't fit", lines: [x.split(". ")[0] + "."], rows: [], pri: 120 });
  // knock-outs first
  for (const k of a.knockouts) bad.push({ kind: "bad", icon: "alert", headline: "Knock-out", lines: [k], rows: [], pri: 100 });

  // energy per MW
  if (dv.energyPerMW !== null) {
    const better = P.epm.n >= 3 ? dv.energyPerMW >= P.epm.v * 1.05 : dv.energyPerMW >= 5.5;
    const worse = P.epm.n >= 3 ? dv.energyPerMW <= P.epm.v * 0.9 : dv.energyPerMW < 4.5;
    const t = { icon: "bolt", headline: `${f(dv.energyPerMW)} GWh/MW`, rows: [{ label: me, value: dv.energyPerMW }, ...peerRow(P.epm)] };
    if (better) good.push({ ...t, kind: "good", lines: ["Attractive energy per MW a year"], pri: 80 });
    else if (worse) bad.push({ ...t, kind: "bad", lines: ["Low energy per MW a year"], pri: 60 });
  }
  // revenue per MW
  if (dv.revenuePerMWm !== null) {
    const better = P.rpm.n >= 3 ? dv.revenuePerMWm >= P.rpm.v * 1.05 : dv.revenuePerMWm >= 33;
    if (better) good.push({ kind: "good", icon: "chart", headline: `NPR ${f(Math.floor(dv.revenuePerMWm / 5) * 5, 0)} m+`, lines: ["Attractive revenue per MW a year"], rows: [{ label: me, value: dv.revenuePerMWm, display: f(dv.revenuePerMWm, 0) }, ...peerRow(P.rpm, 0)], pri: 78 });
  }
  // cost per MW
  if (dv.costPerMWm !== null) {
    const ref = P.cpm.n >= 3 ? P.cpm.v : 200;
    const t = { icon: "coin", headline: `NPR ${f(dv.costPerMWm, 0)} m`, rows: [{ label: me, value: dv.costPerMWm, display: f(dv.costPerMWm, 0) }, ...peerRow(P.cpm, 0)] };
    if (dv.costPerMWm <= ref * 0.95) good.push({ ...t, kind: "good", lines: ["Low cost per MW"], pri: 76 });
    else if (dv.costPerMWm >= ref * 1.12) bad.push({ ...t, kind: "bad", lines: ["High cost per MW"], pri: 70 });
  }
  // dry-season share
  if (dv.dryShare !== null) {
    const min = s.minDrySharePct;
    const t = { icon: "gauge", headline: `${f(dv.dryShare, 0)}%`, rows: [{ label: me, value: dv.dryShare, display: f(dv.dryShare, 0) + "%", max: 60 }, { label: "Min", value: min, display: min + "%", max: 60 }] };
    if (dv.dryShare > (s.dryShareGoodPct ?? 33)) good.push({ ...t, kind: "good", lines: [`Dry-season share above ${s.dryShareGoodPct ?? 33}%`], pri: 70 });
    else if (dv.dryShare < min && String(d.dryMonths) !== "4") bad.push({ ...t, kind: "bad", lines: ["Thin dry-season share", String(d.dryMonths) === "6" ? "Below the 30% minimum for a 6-dry / 6-wet PPA" : "Below the 30% minimum dry-energy share"], pri: 65 });
  }
  // peaking premium
  if (dv.peakPremiumM) {
    good.push({ kind: "good", wide: true, icon: "trend", headline: `+NPR ${f(Math.round(dv.peakPremiumM / 10) * 10, 0)} m a year`, lines: [`${f(num(d.peakingHours), 0)}-hour peaking at NPR ${dv.peakRate} adds a revenue cushion`], rows: [{ label: "Day", value: num(d.peakingHours), display: `${f(num(d.peakingHours), 0)} h`, max: 24 }], pri: 74 });
  }
  // offtake & finance
  if (d.ppaStatus === "signed" && d.ppaType === "take_or_pay") good.push({ kind: "good", icon: "shield", headline: "Take\u2011or\u2011pay PPA", lines: ["NEA pays for contracted energy"], rows: [], pri: 50 });
  if (fin && fin.minDSCR !== null) {
    if (fin.minDSCR >= 1.4) good.push({ kind: "good", icon: "shield", headline: `${f(fin.minDSCR, 2)}x DSCR`, lines: ["Debt service well covered (modelled)"], rows: [{ label: me, value: fin.minDSCR, display: f(fin.minDSCR, 2) + "x", max: 3 }, { label: "Floor", value: 1.2, display: "1.2x", max: 3 }], pri: 45 });
    else if (fin.minDSCR < 1.15) bad.push({ kind: "bad", icon: "shield", headline: `${f(fin.minDSCR, 2)}x DSCR`, lines: ["Thin debt-service cover (modelled)"], rows: [{ label: me, value: fin.minDSCR, display: f(fin.minDSCR, 2) + "x", max: 3 }, { label: "Floor", value: 1.2, display: "1.2x", max: 3 }], pri: 75 });
  }
  if (fin && fin.equityIRR !== null && fin.equityIRR >= 15) good.push({ kind: "good", icon: "coin", headline: `${f(fin.equityIRR)}% equity IRR`, lines: ["Healthy return on equity (modelled)"], rows: [{ label: me, value: fin.equityIRR, display: f(fin.equityIRR) + "%", max: 25 }, { label: "Hurdle", value: 13, display: "13%", max: 25 }], pri: 46 });
  if (fin && fin.equityIRR !== null && fin.equityIRR < 11) bad.push({ kind: "bad", icon: "coin", headline: `${f(fin.equityIRR)}% equity IRR`, lines: ["Weak return for the risk (modelled)"], rows: [{ label: me, value: fin.equityIRR, display: f(fin.equityIRR) + "%", max: 25 }, { label: "Hurdle", value: s.investableCutoff ? 13 : 13, display: "13%", max: 25 }], pri: 72 });
  if (num(d.promoterMW) >= 50 && d.promoterHealth !== "loss") good.push({ kind: "good", icon: "users", headline: `${f(num(d.promoterMW), 0)} MW operating`, lines: [`${d.promoterGroup || "Promoter group"} has delivered before`], rows: [], pri: 55 });

  // technical / delivery strengths
  if (d.headraceType === "tunnel") good.push({ kind: "good", icon: "shield", headline: num(d.headraceKm) ? `${f(num(d.headraceKm))} km tunnel` : "Tunnel headrace", lines: ["Underground waterway", "Protected from floods, landslides, rockfall"], rows: [], pri: 64 });
  if (num(d.penstockKm) !== null && num(d.penstockKm) > 0 && num(d.penstockKm) <= 0.8) good.push({ kind: "good", icon: "check", headline: `${f(num(d.penstockKm), 2)} km penstock`, lines: ["Short exposed steel line"], rows: [{ label: me, value: num(d.penstockKm), display: f(num(d.penstockKm), 2) }, ...peerRow(P.penstockKm, 2)], pri: 54 });
  if (d.stage === "construction" && num(d.progressPct) >= 60) good.push({ kind: "good", icon: "gauge", headline: `${f(num(d.progressPct), 0)}% built`, lines: ["Most construction risk behind it"], rows: [{ label: "Done", value: num(d.progressPct), display: f(num(d.progressPct), 0) + "%", max: 100 }], pri: 72 });
  if (d.stage !== "operating" && num(d.txProgressPct) !== null && num(d.progressPct) !== null && num(d.txProgressPct) >= num(d.progressPct) - 10 && !["planned", "under_construction"].includes(d.substationStatus))
    good.push({ kind: "good", icon: "link", headline: "Evacuation on track", lines: [`Own line ${f(num(d.txProgressPct), 0)}% vs plant ${f(num(d.progressPct), 0)}%${d.substation ? `; to ${d.substation}` : ""}`], rows: [{ label: "Line", value: num(d.txProgressPct), display: f(num(d.txProgressPct), 0) + "%", max: 100 }], pri: 52 });

  // licence life at COD (PPA terms run 25–30 years; the generation licence is 35)
  const lic = dv.licenceYearsAtCOD;
  if (lic !== null && lic !== undefined) {
    const rows = [{ label: "At COD", value: lic, display: `${f(lic)} yrs`, max: 35 }, { label: "PPA", value: 30, display: "30 yrs", max: 35 }];
    if (lic >= 29.5) good.push({ kind: "good", icon: "clock", headline: `${f(lic)} yrs licence left at COD`, lines: ["Full 30-year PPA life ahead"], rows, pri: 58 });
    else if (lic < 25) bad.push({ kind: "bad", icon: "clock", headline: `${f(lic)} yrs licence left at COD`, lines: ["Shorter earning life than a 30-year PPA"], rows, pri: 68 });
  }
  // IPO / exit route
  if (d.ipoStatus === "listed") good.push({ kind: "good", icon: "trend", headline: "Listed on NEPSE", lines: ["Market price and exit after lock-in"], rows: [], pri: 57 });
  else if (d.ipoStatus === "pipeline" && d.ipoStage) good.push({ kind: "good", icon: "trend", headline: d.ipoStage === "approved" ? "IPO approved by SEBON" : `IPO: SEBON Stage ${d.ipoStage} of 5`, lines: ["Exit route under way", d.ipoStage === "approved" ? "Issue pending" : ({ 1: "Application received", 2: "Under preliminary review", 3: "Comment sent", 4: "Reply received", 5: "Reply under review" })[d.ipoStage] || ""].filter(Boolean),
    rows: d.ipoStage === "approved" ? [] : [{ label: "Stage", value: +d.ipoStage, display: `${d.ipoStage} / 5`, max: 5 }], pri: 47 });

  // technical risks
  if (["pipe", "canal", "mixed"].includes(d.headraceType) && num(d.headraceKm) >= 2) {
    bad.push({ kind: "bad", icon: "alert", headline: `${f(num(d.headraceKm))} km ${d.headraceType === "canal" ? "canal" : "pipe"}`, lines: ["No tunnel: surface alignment", "Flood, landslide, rockfall"], rows: [{ label: me, value: num(d.headraceKm) }, ...peerRow(P.headraceKm)], pri: 84 });
  }
  if (num(d.penstockKm) >= 1.5) bad.push({ kind: "bad", icon: "alert", headline: `${f(num(d.penstockKm))} km long penstock`, lines: ["Long surface steel line", "Flood, landslide, rockfall"], rows: [{ label: me, value: num(d.penstockKm) }, ...peerRow(P.penstockKm)], pri: 82 });
  if (num(d.grossHead) >= 800) bad.push({ kind: "bad", icon: "trend", headline: `${f(num(d.grossHead), 0)} m high head`, lines: ["Technically challenging"], rows: [{ label: me, value: num(d.grossHead), display: f(num(d.grossHead), 0) }, { label: HEAD_REFERENCE.name === "Upper Tamakoshi" ? "UT" : HEAD_REFERENCE.name, value: HEAD_REFERENCE.head, display: f(HEAD_REFERENCE.head, 0) }], pri: 66 });
  // evacuation
  const txGap = num(d.txProgressPct) !== null ? (num(d.progressPct) ?? 50) - num(d.txProgressPct) : null;
  if (d.stage !== "operating" && ((txGap !== null && txGap >= 25) || ["planned", "under_construction"].includes(d.substationStatus) || d.curtailment === "yes")) {
    const lines = [];
    if (["planned", "under_construction"].includes(d.substationStatus)) lines.push(`${d.substation ? d.substation + " substation" : "Substation"} not ready`);
    else if (d.curtailment === "yes") lines.push("Corridor under NEA curtailment");
    else lines.push("Own line far behind the plant");
    bad.push({ kind: "bad", icon: "link", headline: "Evacuation", lines, rows: num(d.txProgressPct) !== null ? [{ label: "Line", value: num(d.txProgressPct), display: f(num(d.txProgressPct), 0) + "%", max: 100 }] : [], pri: 88 });
  }
  // schedule
  if (dv.monthsLate && d.stage === "operating") bad.push({ kind: "bad", icon: "clock", headline: "COD was late", lines: [dv.monthsLate > 18 ? "Beyond 18 months: escalation and penalty exposure" : dv.monthsLate > 6 ? "Escalations cut from 8 to 7" : "Late-COD penalty to NEA"], rows: [{ label: "Late", value: dv.monthsLate, display: `${f(dv.monthsLate, 0)} mo`, max: Math.max(24, dv.monthsLate) }], pri: 80 });
  else if (dv.monthsLate) bad.push({ kind: "bad", icon: "clock", headline: "RCOD expired", lines: [dv.monthsLate > 18 ? "Penalty; delay beyond 18 months erodes escalation" : dv.monthsLate > 6 ? "Penalty; escalations cut from 8 to 7" : "Late-COD penalty to NEA"], rows: [{ label: "Late", value: dv.monthsLate, display: `${f(dv.monthsLate, 0)} mo`, max: Math.max(24, dv.monthsLate) }], pri: 90 });
  else if (dv.monthsToRCOD !== null && dv.monthsToRCOD >= 0 && d.stage !== "operating" && num(d.progressPct) !== null && (100 - num(d.progressPct)) * 0.45 > dv.monthsToRCOD)
    bad.push({ kind: "bad", icon: "clock", headline: "Tight RCOD", lines: [`${f(dv.monthsToRCOD, 0)} months left at ${f(num(d.progressPct), 0)}% complete`], rows: [{ label: "Done", value: num(d.progressPct), display: f(num(d.progressPct), 0) + "%", max: 100 }], pri: 86 });
  // promoter
  if (d.promoterHealth === "loss" || d.promoterDelays === "many") bad.push({ kind: "bad", icon: "users", headline: "Weak promoter track record", lines: [d.promoterNote || (d.promoterHealth === "loss" ? "Group's other hydros loss-making" : "Past projects repeatedly delayed")], rows: [], pri: 80 });
  if (d.stage === "operating") {
    const g = dv.generationRatio;
    good.push({ kind: "good", icon: "check", headline: "In operation", lines: [validDate_(d.codDate) ? `Supplying the grid since ${fmtDate(d.codDate)}` : "Built and supplying the grid", "Construction risk behind it"],
      rows: g !== null && g !== undefined ? [{ label: "Actual", value: g * 100, display: `${f(g * 100, 0)}%`, max: 110 }, { label: "Contract", value: 100, display: "100%", max: 110, ref: true }] : [], pri: 95 });
  }
  if (d.stage === "operating" && dv.generationRatio !== null && dv.generationRatio < 0.9) bad.push({ kind: "bad", icon: "trend", headline: `${f(dv.generationRatio * 100, 0)}% of contract energy`, lines: ["Generating below plan"], rows: [], pri: 85 });
  if (d.promoterHealth === "healthy" && d.groupCompanies) good.push({ kind: "good", icon: "users", headline: "Profitable group hydros", lines: [d.promoterNote || "Group's listed hydros are profitable"], rows: [], pri: 52 });
  // credit rating
  const rs = ratingScore(d.rating);
  if (rs !== null && rs <= 50) bad.push({ kind: "bad", icon: "shield", headline: String(d.rating).replace(/(\S)\s*\[[^\]]*\]?.*$/, "$1"), lines: [rs <= 30 ? "High default risk per rating agency" : "Moderate default risk per rating agency"], rows: [], pri: 62 });
  else if (rs !== null && rs >= 68) good.push({ kind: "good", icon: "shield", headline: String(d.rating).replace(/(\S)\s*\[[^\]]*\]?.*$/, "$1"), lines: ["Investment-grade credit rating"], rows: [], pri: 60 });
  // location
  if (d.district && (a.settings.geo?.highHazard || DEFAULT_GEO.highHazard).includes(d.district)) bad.push({ kind: "bad", icon: "wave", headline: "Flood-prone district", lines: [`${d.district}: recent flood / GLOF damage to hydropower`], rows: [], pri: 58 });
  // PPA risk
  if (d.ppaType === "take_and_pay") bad.push({ kind: "bad", icon: "shield", headline: "Take\u2011and\u2011pay PPA", lines: ["NEA not obliged to buy"], rows: [], pri: 95 });

  good.sort((x, y) => y.pri - x.pri); bad.sort((x, y) => y.pri - x.pri);
  // fill with the analysis' own strong scores so a project is never shown with an empty strengths panel
  const COVERED = new Set(["debtPct", "entryPremium", "investorIRR", "liquidity", "size", "type", "licence", "ipoStage", "equityIRR", "plf", "costPerMW", "dryShare", "minDSCR", "stage", "opYears", "generation", "headrace", "penstock", "fc", "ppa", "grid", "txProgress", "rating", "promoterMW", "promoterHealth", "peaking", "late", "rcod"]);
  const PICON = { financial: "coin", technical: "bolt", offtake: "shield", promoter: "users", location: "wave", size: "chart", investment: "trend" };
  const NICE = { revenueYield: (m) => `${m.display} revenue yield`, payback: (m) => `${m.display} payback`, promoterYears: (m) => `${m.display} in hydropower`, promoterProjects: (m) => `${m.display} projects operated`, txLineKm: (m) => `${m.display} line`, gridDistance: (m) => `${m.display} line`, interestPct: (m) => `${m.display} interest`, remote: () => "Accessible region" };
  const WHY = { revenueYield: "Year-1 revenue against project cost", payback: "Equity back from COD (modelled)", promoterYears: "Long experience in the sector", promoterProjects: "Repeat developer", txLineKm: "Short own line to the grid", gridDistance: "Short own line to the grid", interestPct: "Reasonable borrowing cost", remote: "Easier transport of equipment and O&M" };
  if (good.length < 6) {
    for (const m of [...(a.metrics || [])].filter((m) => m.score >= 75 && !COVERED.has(m.id)).sort((x, y) => y.score * y.weight - x.score * x.weight)) {
      if (good.length >= 6) break;
      if (good.some((g) => g.fallbackDisplay === String(m.display))) continue; // "10 km line" and "10 km to grid" are the same fact
      good.push({ kind: "good", icon: PICON[m.pillar] || "gauge", headline: NICE[m.id] ? NICE[m.id](m) : String(m.display ?? "").length <= 10 ? `${m.display} ${m.label.replace(/\s*\(.*\)$/, "").toLowerCase()}`.slice(0, 40) : String(m.display ?? "").slice(0, 28) || m.label, lines: [WHY[m.id] || m.label], rows: [], pri: 30 + m.score / 10, fallbackDisplay: String(m.display) });
    }
  }

  return { good: arrange(good.slice(0, 8)), bad: arrange(bad.slice(0, 8)), peers: P };
}

// keep wide tiles at the end so the two-column grid stays tidy
// and let an odd last tile fill its row instead of leaving a hole
function arrange(list) {
  const narrow = list.filter((t) => !t.wide), wide = list.filter((t) => t.wide);
  if (narrow.length % 2) narrow.push({ ...narrow.pop(), wide: true });
  return [...narrow, ...wide];
}

export function buildSnapshot({ a, d, pool, docs, peerLabel }) {
  const short = (d.company || d.name || "Project").replace(/\b([A-Z])\.(?=[A-Z])/g, "$1").replace(/\b(Private|Pvt\.?|Limited|Ltd\.?|Company|Co\.)(?=\s|$)/gi, "").replace(/[.\s]+$/, "").replace(/\s+/g, " ").trim();
  const meLabel = short.split(" ")[0].length >= 3 ? short.split(" ")[0] : short;
  const { good, bad, peers } = snapshotTiles({ a, d, pool, short: meLabel });
  const pills = [d.mw && `${f(num(d.mw))} MW`, TYPE_LABEL[d.type] || null, [d.river, d.district].filter(Boolean).join(", ") || null, d.rating ? String(d.rating).replace(/(\S)\s*\[[^\]]*\]?.*$/, "$1") : null, (d.ipoStatus === "pipeline" && d.ipoStage ? (d.ipoStage === "approved" ? "IPO approved by SEBON" : `IPO: SEBON Stage ${d.ipoStage} of 5`) : IPO_LABEL[d.ipoStatus]) || null].filter(Boolean);
  // group web pages by site; keep PDF / file names; label AI research
  const ok = (docs || []).filter((x) => x.status === "ok");
  const sites = {};
  const files = [];
  for (const x of ok) {
    if (x.kind === "ai") { files.push("web research"); continue; }
    if (x.kind === "ratings") continue;
    if (x.kind === "ipo") { files.push(/listed/i.test(x.name) ? "NEPSE listing (Merolagani)" : "SEBON IPO lists"); continue; }
    if (x.kind === "group") { files.push("Merolagani (group financials)"); continue; }
    if (x.url && /careratingsnepal/.test(x.url)) { files.push("CARE Ratings Nepal"); continue; }
    if (x.url && /icranepal/.test(x.url)) { files.push("ICRA Nepal"); continue; }
    if (x.url && /infomericsnepal/.test(x.url)) { files.push("Infomerics Nepal"); continue; }
    if (x.url && x.kind !== "pdf") { const h = new URL(x.url).hostname.replace(/^www\./, ""); sites[h] = (sites[h] || 0) + 1; }
    else { const n = x.name.replace(/\.pdf$/i, "").replace(/[-_]+/g, " "); files.push(n.length > 48 ? n.slice(0, 47) + "…" : n); }
  }
  const uniq = [...Object.entries(sites).map(([h, n]) => (n > 1 ? `${h} (${n} pages)` : h)), ...new Set(files)].slice(0, 6);
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const verdictTone = a.verdict.tone === "good" ? "g" : a.verdict.tone === "critical" ? "r" : "a";
  return `<div class="snapshot" id="snapshot-card">
  <div class="ss-top"><div><div class="ss-kicker">Samvardhan Capital investment snapshot</div><div class="ss-title">${esc(short)}</div></div>
    <div class="ss-pills">${pills.map((p) => `<span class="ss-pill">${esc(p)}</span>`).join("")}${a.composite !== null ? `<span class="ss-pill ss-score ${verdictTone}">Score ${a.composite}/100 · ${esc(a.verdict.label.replace(/ — .*/, ""))}</span>` : ""}</div></div>
  <div class="ss-body">
    <section class="ss-panel good"><div class="ss-ph"><span>${icon("thumb")} Strengths</span><span class="ss-count">${good.length}</span></div><div class="ss-grid">${good.map(tile).join("") || `<div class="ss-empty">No clear strengths found yet — add more data.</div>`}</div></section>
    <section class="ss-panel bad"><div class="ss-ph"><span>${icon("alert")} Risks and red flags</span><span class="ss-count">${bad.length}</span></div><div class="ss-grid">${bad.map(tile).join("") || `<div class="ss-empty">No red flags found in the data provided.</div>`}</div></section>
  </div>
  <div class="ss-foot">Sources: ${esc(uniq.join(", ") || "figures entered manually")}. Peers: ${esc(peerLabel || `${peers.n} Nepali hydropower projects`)}${HEAD_REFERENCE && num(d.grossHead) >= 800 ? `; ${HEAD_REFERENCE.name} (UT) for head` : ""}. ${date}.</div>
</div>`;
}

export async function snapshotPng(el, filename) {
  if (!window.html2canvas) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"; s.onload = res; s.onerror = () => rej(new Error("Image export library did not load")); document.head.appendChild(s); });
  // always export the full two-column layout, whatever the screen width
  const box = document.createElement("div");
  box.style.cssText = "position:absolute;left:-12000px;top:0;width:1080px";
  box.appendChild(el.cloneNode(true)); document.body.appendChild(box);
  let canvas;
  try { await document.fonts?.ready; canvas = await window.html2canvas(box.firstChild, { scale: 2, backgroundColor: "#ffffff", useCORS: true, windowWidth: 1280 }); }
  finally { box.remove(); }
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = filename;
  a.click();
}
