// Printable client report (Samvardhan branding). Rendered into #report and printed / saved as PDF.
import { scoreTrack, pillarBars, peerStrip } from "./charts.js?v=55";
import { priceGuide } from "./engine.js?v=55";
import { nextSteps } from "./advice.js?v=55";
import { PILLARS } from "./benchmarks.js?v=55";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const f1 = (v, dp = 1) => (v === null || v === undefined || v === "" || !isFinite(v) ? "—" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: dp }));
const PL = Object.fromEntries(PILLARS.map((p) => [p.id, p.label]));

export function buildReport({ a, d, peers, docs, evidence }) {
  const s = a.settings, fin = a.fin;
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const cut = (t, n = 170) => (t && t.length > n ? t.slice(0, n - 1) + "…”" : t);
  const item = (x) => `<li class="${x.severity || ""}"><b>${esc(x.label)}</b>${esc(cut(x.text))} <span class="val">${x.fromEvidence ? "Source: " + esc(x.source) : esc(x.value)}</span></li>`;
  const facts = [
    ["Developer", d.company], ["Location", [d.river, d.district, a.derived.province].filter(Boolean).join(", ")], ["Capacity", d.mw && `${f1(d.mw)} MW (${d.type})`],
    ["Annual energy", d.energyGWh && `${f1(d.energyGWh)} GWh${d.dryGWh ? ` (dry ${f1(d.dryGWh)} GWh)` : ""}`], ["Project cost", d.costCr && `Rs ${f1(d.costCr, 0)} crore (${f1(a.derived.costPerMW)} cr/MW)`],
    ["Debt : equity", d.debtPct && `${d.debtPct} : ${100 - d.debtPct}`], ["PPA", [d.ppaStatus, d.ppaType && d.ppaType.replace(/_/g, "-"), d.ppaDate].filter(Boolean).join(", ")],
    ["RCOD", d.rcod], ["Stage", [d.stage, d.progressPct && `${d.progressPct}% progress`].filter(Boolean).join(", ")], ["Financial closure", d.fcStatus && (d.fcStatus === "yes" ? `Yes${d.leadBank ? " — " + d.leadBank : ""}` : "No")],
    ["Promoter", [d.promoterGroup, d.promoterMW !== undefined && d.promoterMW !== "" && `${f1(d.promoterMW)} MW operating`].filter(Boolean).join(", ")], ["Credit rating", d.rating],
    ["Entry price", d.entryPrice && `Rs ${f1(d.entryPrice, 0)} per share (face value Rs ${f1(d.faceValue || 100, 0)})`],
  ].filter(([, v]) => v);
  const peerRows = peers.filter((c) => c.value !== null && c.n > 0);
  return `
  <div class="rhead"><div><div class="rbrand">Samvardhan <span>Capital</span> Management</div><div style="font-size:9pt;color:#555">Kuleshwor, Kathmandu · Hydropower project assessment</div></div><div style="text-align:right;font-size:9pt;color:#555">${today}</div></div>
  <h1>${esc(d.name || "Hydropower project")}</h1>
  <div style="margin:6px 0 4px;display:flex;gap:14px;align-items:center"><div style="font-size:26pt;font-weight:800">${a.composite ?? "—"}<span style="font-size:11pt;color:#666">/100</span></div><span class="verdict ${a.verdict.tone}">${esc(a.verdict.label)}</span><span style="font-size:9pt;color:#555">Investable from ${s.investableCutoff} · strong from ${s.strongCutoff} · data completeness ${a.completeness}%</span></div>
  ${scoreTrack(a.composite, s)}
  ${a.knockouts.length ? `<div class="ko"><strong>Knock-outs:</strong><ul>${a.knockouts.map((k) => `<li>${esc(k)}</li>`).join("")}</ul></div>` : ""}
  ${a.cautions.length ? `<div class="ko caution"><strong>Figures to verify:</strong> ${esc(a.cautions.join("; "))}.</div>` : ""}
  <h2>Project at a glance</h2><table><tbody>${facts.map(([k, v]) => `<tr><th style="width:28%;text-transform:none">${k}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>
  <div class="avoid"><h2>Score by pillar</h2>${pillarBars(a.pillars, s)}</div>
  <div class="lists" style="display:grid;gap:12px"><div class="list flags"><h3>Red flags</h3><ul>${a.redFlags.map(item).join("") || "<li>None identified.</li>"}</ul></div>
  <div class="list strengths"><h3>Key strengths${a.strengths.length > 10 ? ` (top 10 of ${a.strengths.length})` : ""}</h3><ul>${[...a.strengths].sort((x, y) => (y.score ?? 70) - (x.score ?? 70)).slice(0, 10).map(item).join("") || "<li>None identified.</li>"}</ul></div></div>
  ${a.watch.length ? `<div class="list watch"><h3>Watch points</h3><ul>${a.watch.map(item).join("")}</ul></div>` : ""}
  ${fin ? `<div class="avoid"><h2>Financial view (modelled)</h2><table><tbody>
    <tr><th style="text-transform:none">Year-1 revenue</th><td>Rs ${f1(fin.rev1)} crore (EBITDA margin ${f1(fin.ebitdaMargin1)}%)</td><th style="text-transform:none">Equity IRR</th><td>${f1(fin.equityIRR)}%</td></tr>
    <tr><th style="text-transform:none">Min / avg DSCR</th><td>${f1(fin.minDSCR, 2)}x / ${f1(fin.avgDSCR, 2)}x</td><th style="text-transform:none">IRR at entry price</th><td>${f1(fin.investorIRR)}%</td></tr>
    <tr><th style="text-transform:none">Equity payback</th><td>${fin.payback === null ? "beyond licence" : f1(fin.payback) + " years from COD"}</td><th style="text-transform:none">Project IRR</th><td>${f1(fin.projectIRR)}%</td></tr></tbody></table>
    <h3>Stress tests</h3><table><thead><tr><th>Scenario</th><th class="num">Equity IRR</th><th class="num">IRR at entry price</th><th class="num">Min DSCR</th></tr></thead><tbody>${a.scenarios.map((x) => `<tr><td>${x.label}</td><td class="num">${f1(x.equityIRR)}%</td><td class="num">${f1(x.investorIRR)}%</td><td class="num">${f1(x.minDSCR, 2)}x</td></tr>`).join("")}</tbody></table></div>` : ""}
  ${fin ? `<div class="avoid"><h2>Price guide</h2><p style="font-size:9pt">Highest price per share that still earns each return from modelled dividends alone, with no resale (face value Rs ${f1(fin.face, 0)}).</p><table><thead><tr>${priceGuide(fin).map((x) => `<th class="num">${x.target}% a year</th>`).join("")}</tr></thead><tbody><tr>${priceGuide(fin).map((x) => `<td class="num"><b>Rs ${f1(x.price, 0)}</b></td>`).join("")}</tr></tbody></table></div>` : ""}
  ${((ns) => (ns.risks.length || ns.data.length ? `<div class="avoid"><h2>To settle before investing</h2><ul style="font-size:9.5pt">${ns.risks.map((x) => `<li><b>${esc(x.title)}.</b> ${esc(x.detail)}</li>`).join("")}${ns.data.length ? `<li><b>Information still missing.</b> ${ns.data.map((x) => esc(x.title)).join("; ")}.</li>` : ""}</ul></div>` : ""))(nextSteps(a, 6))}
  ${peerRows.length ? `<div class="avoid"><h2>Peer comparison</h2><table><thead><tr><th>Measure</th><th class="num">This project</th><th class="num">Peer median</th><th class="num">Peers</th><th class="num">Better than</th></tr></thead><tbody>
    ${peerRows.map((c) => `<tr><td>${c.label}</td><td class="num">${f1(c.value)}${c.unit}</td><td class="num">${f1(c.median)}${c.unit}</td><td class="num">${c.n}</td><td class="num">${c.percentile === null ? "—" : c.percentile + "% of peers"}</td></tr>`).join("")}</tbody></table>
    ${peerRows.filter((c) => ["costPerMW", "plf"].includes(c.id)).map((c) => `<div style="margin-top:6px;font-size:9pt"><b>${c.label}</b> — project (blue) vs peers (grey), middle half shaded</div>${peerStrip(c, d.name)}`).join("")}</div>` : ""}
  <h2>Basis of assessment</h2>
  <p style="font-size:9pt"><b>Sources reviewed:</b> ${docs.filter((x) => x.status === "ok").map((x) => esc(x.name)).join("; ") || "figures entered manually"}.</p>
  <ul style="font-size:9pt">${a.assumptions.map((x) => `<li>${esc(x)}</li>`).join("")}<li>Model: ${s.energyHaircutPct}% energy haircut; tariff escalation ${s.escalationPct}% × ${s.escalationCount}; O&amp;M ${s.omPct}% of cost; royalty per Electricity Act schedule; tax ${s.taxRatePct}% with ${s.taxHolidayFull}+${s.taxHolidayHalf}-year holiday; construction equity spread over ${s.constructionYears} years; the buyer's price paid today.</li></ul>
  <div class="disclaimer">Prepared by Samvardhan Capital Management Pvt. Ltd. for discussion with the named client. It is based on the documents and public information listed above, which have not been independently audited, and on stated modelling assumptions. It is not a recommendation to buy or sell any security; investors should make their own decision and seek independent advice. Promoter shares are subject to a lock-in after IPO and may be illiquid.</div>`;
}
