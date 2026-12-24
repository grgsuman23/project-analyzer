// Small SVG chart builders. Marks carry data-tip for the shared hover tooltip.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const f1 = (v, dp = 1) => (v === null || v === undefined || !isFinite(v) ? "—" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: dp }));

// Score track: 0-100 with verdict zones and the project's marker.
export function scoreTrack(score, s, W = 560) {
  const H = 56, x = (v) => 8 + (v / 100) * (W - 16);
  const zones = [
    [0, s.conditionalCutoff, "var(--zone-no)", "Not investable"],
    [s.conditionalCutoff, s.investableCutoff, "var(--zone-cond)", "Conditional"],
    [s.investableCutoff, s.strongCutoff, "var(--zone-inv)", "Investable"],
    [s.strongCutoff, 100, "var(--zone-strong)", "Strong"],
  ];
  let g = zones.map(([a, b, c, l]) => `<rect x="${x(a)}" y="22" width="${Math.max(0, x(b) - x(a) - 2)}" height="12" rx="3" fill="${c}" data-tip="${esc(l)}: ${a}–${b}"/>`).join("");
  g += [s.conditionalCutoff, s.investableCutoff, s.strongCutoff].map((c) => `<text x="${x(c)}" y="52" text-anchor="middle" class="axis-label">${c}</text>`).join("");
  g += `<text x="${x(0)}" y="52" class="axis-label">0</text><text x="${x(100)}" y="52" text-anchor="end" class="axis-label">100</text>`;
  if (score !== null && score !== undefined) {
    const px = x(Math.max(0, Math.min(100, score)));
    g += `<path d="M${px - 7},6 L${px + 7},6 L${px},18 Z" fill="var(--ink)" data-tip="Score ${score}"/><line x1="${px}" x2="${px}" y1="18" y2="36" stroke="var(--ink)" stroke-width="2"/>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Score ${score} on a 0 to 100 scale; investable from ${s.investableCutoff}">${g}</svg>`;
}

const toneOf = (v, s) => (v === null ? "" : v >= s.investableCutoff ? "ok" : v >= s.conditionalCutoff ? "mid" : "low");

// Pillar bars with the investable cut-off marked. With `detail`, each row opens to its measures.
export function pillarBars(pillars, s, detail = false) {
  const row = (p) => `<span class="pb-l">${esc(p.label)}</span><span class="pb-t">${p.score === null ? "" : `<i class="${toneOf(p.score, s)}" style="width:${Math.max(2, p.score)}%"></i>`}<b style="left:${s.investableCutoff}%"></b></span><span class="pb-v">${p.score ?? "–"}</span>`;
  return `<div class="pb">${pillars.map((p) => {
    if (!detail || !p.metrics.length) return `<div class="pb-row">${row(p)}</div>${p.score === null ? `<p class="pb-none">No data yet for this pillar</p>` : ""}`;
    return `<details><summary class="pb-row">${row(p)}</summary><div class="pb-m">${[...p.metrics].sort((x, y) => x.score - y.score).map((m) => `<div><span>${esc(m.label)}</span><span class="pb-d">${esc(m.display)}</span><span class="pb-s ${toneOf(m.score, s)}">${m.score}</span></div>`).join("")}${p.penalty ? `<div><span>Red flags found in documents</span><span class="pb-d"></span><span class="pb-s low">−${p.penalty}</span></div>` : ""}<p>Weight ${p.weight}% of the overall score</p></div></details>`;
  }).join("")}<div class="pb-key"><span style="left:${s.investableCutoff}%">investable from ${s.investableCutoff}</span></div></div>`;
}

// Points each measure takes off the overall score.
export function lostBars(lost, n = 6) {
  const top = lost.slice(0, n), max = Math.max(...top.map((x) => x.points), 1);
  return `<ul class="lost">${top.map((x) => `<li><div class="lost-h"><span>${esc(x.label)}</span><b>−${f1(x.points)}</b></div><div class="lost-t"><i style="width:${(x.points / max) * 100}%"></i></div><div class="lost-n">${esc(x.value)}</div></li>`).join("")}</ul>`;
}

// Return under each stress case, against the target return.
export function stressBars(scenarios, target) {
  const vals = scenarios.map((x) => x.investorIRR ?? 0), max = Math.max(...vals, target) * 1.08;
  const pos = (v) => Math.max(0, Math.min(100, (v / max) * 100));
  return `<div class="stress">${scenarios.map((x) => `<div class="st-row"><span class="st-l">${esc(x.label)}</span><span class="st-t"><i class="${(x.investorIRR ?? 0) >= target ? "ok" : "low"}" style="width:${pos(x.investorIRR ?? 0)}%"></i><b style="left:${pos(target)}%"></b></span><span class="st-v">${f1(x.investorIRR)}%</span><span class="st-d ${x.minDSCR !== null && x.minDSCR < 1 ? "low" : ""}">${f1(x.minDSCR, 2)}x</span></div>`).join("")}</div>`;
}

// Yearly cash after costs and tax, split into bank and shareholders.
export function cashChart(rows, elapsed = 0, W = 760) {
  const H = 250, L = 38, B = 26, T = 14, n = rows.length, max = Math.max(...rows.map((r) => Math.max(r.cfads, r.ds)), 1);
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((x) => max / x <= 5) || 2000, top = Math.ceil(max / step) * step;
  const y = (v) => T + (1 - v / top) * (H - T - B), bw = (W - L) / n, w = Math.max(3, bw - 3);
  let g = "";
  for (let v = 0; v <= top; v += step) g += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--rule)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="axis-label">${v}</text>`;
  rows.forEach((r, i) => {
    const x = L + i * bw + 1.5, paid = Math.min(r.ds, Math.max(0, r.cfads)), eq = Math.max(0, r.cfads - r.ds), short = Math.max(0, r.ds - r.cfads), past = r.t <= elapsed;
    const tip = `Year ${r.t}: Rs ${f1(r.cfads)} cr available. Bank ${f1(r.ds)}, shareholders ${f1(r.equityCF)}${r.dscr ? `, DSCR ${f1(r.dscr, 2)}x` : ""}`;
    g += `<g data-tip="${esc(tip)}" opacity="${past ? 0.4 : 1}"><rect x="${x}" y="${T}" width="${w}" height="${H - T - B}" fill="transparent"/>`;
    if (paid) g += `<rect x="${x}" y="${y(paid)}" width="${w}" height="${y(0) - y(paid)}" fill="var(--blue)"/>`;
    if (eq) g += `<rect x="${x}" y="${y(paid + eq)}" width="${w}" height="${Math.max(0, y(paid) - y(paid + eq) - (paid ? 1.5 : 0))}" fill="var(--water)"/>`;
    if (short) g += `<rect x="${x}" y="${y(paid + short)}" width="${w}" height="${y(paid) - y(paid + short)}" fill="var(--red)"/>`;
    g += `</g>`;
    if (r.t === 1 || r.t % 5 === 0) g += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle" class="axis-label">${r.t}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Cash by year, split between bank and shareholders">${g}</svg>`;
}

// Long profile of the scheme, from intake to grid. Headrace, penstock and head are drawn from the project's own
// figures; parts that raise a red flag are red; parts with no figure are dashed.
export function schemeProfile(d, W = 1100) {
  const n = (v) => (v === "" || v === null || v === undefined || !isFinite(Number(v)) ? null : Number(v));
  const hr = n(d.headraceKm), ps = n(d.penstockKm), head = n(d.grossHead), tx = n(d.txLineKm);
  if ([hr, ps, head].filter((v) => v !== null).length < 2) return "";
  const small = W < 600, tunnel = d.headraceType === "tunnel";
  const x0 = small ? 34 : 70, xGrid = W - (small ? 26 : 70), xPH = small ? W * 0.68 : W * 0.7, span = xPH - x0;
  const a = hr ?? (ps ?? 1) * 3, b = ps ?? (hr ?? 1) / 4, xF = x0 + span * Math.min(0.82, Math.max(0.3, a / (a + b)));
  const yTop = tunnel ? 82 : small ? 58 : 36, drop = 46 + 54 * Math.min(1, (head ?? 200) / 800), yPH = yTop + drop, H = yPH + (small ? 64 : 62);
  const badHr = !tunnel && ["pipe", "canal", "mixed"].includes(d.headraceType) && hr >= 2, badPs = ps >= 1.5, badHead = head >= 800;
  const badTx = d.stage !== "operating" && (["planned", "under_construction"].includes(d.substationStatus) || d.curtailment === "yes");
  const c = (bad) => (bad ? "var(--red)" : "var(--blue)"), dash = (v) => (v === null ? ' stroke-dasharray="5 5"' : "");
  const hill = tunnel ? `M0,${yTop - 14} Q${x0},${yTop - 6} ${x0 + 16},${yTop - 10} C${x0 + (xF - x0) * 0.3},${yTop - 66} ${x0 + (xF - x0) * 0.65},${yTop - 58} ${xF},${yTop - 5}` : `M0,${yTop - 10} L${x0},${yTop + 5} L${xF},${yTop + 7}`;
  const t = (x, y, v, l, anchor = "middle", bad = false) => `<text x="${x}" y="${y}" text-anchor="${anchor}" class="sp-v${bad ? " bad" : ""}">${esc(v)}</text><text x="${x}" y="${y + 15}" text-anchor="${anchor}" class="sp-l">${esc(l)}</text>`;
  const hrName = { tunnel: "headrace tunnel", pipe: "headrace pipe", canal: "headrace canal", mixed: "headrace" }[d.headraceType] || "headrace";
  let g = `<path d="${hill} L${xPH - 14},${yPH + 8} L${W},${yPH + 12} L${W},${H} L0,${H} Z" fill="var(--ground)"/>`;
  g += `<path d="M0,${yTop - 4} L${x0},${yTop}" stroke="var(--water)" stroke-width="9"/><rect x="${x0 - 3}" y="${yTop - 13}" width="7" height="24" fill="var(--ink)"/>`;
  g += `<path d="M${x0 + 4},${yTop} L${xF},${yTop + 2}" stroke="${c(badHr)}" stroke-width="5" fill="none"${dash(hr)}/>`;
  g += `<path d="M${xF},${yTop + 2} L${xPH - 14},${yPH}" stroke="${c(badPs)}" stroke-width="5" fill="none"${dash(ps)}/><circle cx="${xF}" cy="${yTop + 2}" r="5" fill="var(--ink)"/>`;
  g += `<path d="M${xPH - 16},${yPH + 9} V${yPH - 12} L${xPH},${yPH - 22} L${xPH + 16},${yPH - 12} V${yPH + 9} Z" fill="var(--ink)"/>`;
  const pyl = (x) => `<path d="M${x - 6},${yPH + 11} L${x},${yPH - 34} L${x + 6},${yPH + 11} M${x - 9},${yPH - 25} H${x + 9}" stroke="var(--ink-2)" stroke-width="1.6" fill="none"/>`;
  const p1 = xPH + (xGrid - xPH) * 0.42; g += pyl(p1) + pyl(xGrid);
  g += `<path d="M${xPH + 10},${yPH - 16} Q${(xPH + p1) / 2},${yPH - 12} ${p1},${yPH - 25} Q${(p1 + xGrid) / 2},${yPH - 10} ${xGrid},${yPH - 25}" stroke="${c(badTx)}" stroke-width="2" fill="none"${dash(tx)}/>`;
  if (head !== null) g += `<path d="M${xPH + 26},${yTop + 2} V${yPH - 40} M${xPH + 21},${yTop + 2} H${xPH + 31}" stroke="${badHead ? "var(--red)" : "var(--ink-2)"}" stroke-width="1.2" fill="none"/><path d="M${xF + 8},${yTop + 2} H${xPH + 21}" stroke="var(--ink-2)" stroke-width="1" stroke-dasharray="2 4"/>` + t(small ? xPH + 22 : xPH + 38, yTop - (small ? 24 : 6), `${f1(head, 0)} m`, "gross head", small ? "middle" : "start", badHead);
  const yb = H - 24;
  g += t(small ? (x0 + xF) / 2 - 6 : (x0 + xF) / 2, tunnel ? yTop + 28 : yTop + 32, hr !== null ? `${f1(hr)} km` : "length unknown", hrName, "middle", badHr);
  g += t(small ? xF - 2 : (xF + xPH) / 2 - 30, small ? yb : yPH + 24 > yb ? yb : yPH + 24, ps !== null ? `${f1(ps, 2)} km` : "length unknown", "penstock", "middle", badPs);
  if (!small) g += `<text x="${xPH}" y="${yb + 6}" text-anchor="middle" class="sp-l">powerhouse</text>`;
  g += t(small ? W - 8 : xGrid + 20, yb + (small ? 4 : 2), tx !== null ? `${f1(tx)} km` : "length unknown", small ? "to grid" : `line to ${d.substation || "the grid"}`, "end", badTx);
  return `<svg viewBox="0 0 ${W} ${H}" class="chart scheme" role="img" aria-label="Long profile of the scheme from intake to grid">${g}</svg>`;
}

// Peer strip: peers as grey dots, interquartile band, median tick, project as blue diamond.
export function peerStrip(dim, projectName) {
  const W = 560, H = 58, L = 12, R = 12;
  const vals = dim.points.map((p) => p.v);
  if (dim.value !== null && dim.value !== undefined) vals.push(dim.value);
  if (!vals.length) return `<div class="muted small">No peer data yet.</div>`;
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
  const x = (v) => L + ((v - lo) / (hi - lo)) * (W - L - R);
  let g = `<line x1="${L}" x2="${W - R}" y1="30" y2="30" stroke="var(--grid)"/>`;
  if (dim.q1 !== null && dim.n >= 4) g += `<rect x="${x(dim.q1)}" y="22" width="${Math.max(2, x(dim.q3) - x(dim.q1))}" height="16" rx="3" fill="var(--band)" data-tip="Middle half of peers: ${f1(dim.q1)}–${f1(dim.q3)}${esc(dim.unit)}"/>`;
  if (dim.median !== null) g += `<line x1="${x(dim.median)}" x2="${x(dim.median)}" y1="19" y2="41" stroke="var(--ink-2)" stroke-width="2" data-tip="Peer median ${f1(dim.median)}${esc(dim.unit)}"/>`;
  dim.points.forEach((p, i) => {
    const jitter = ((i % 3) - 1) * 4;
    g += `<circle cx="${x(p.v)}" cy="${30 + jitter}" r="4.5" fill="var(--peer)" stroke="#fff" stroke-width="2" data-tip="${esc(p.name)}${p.year ? " (" + p.year + ")" : ""}: ${f1(p.v)}${esc(dim.unit)}"/>`;
  });
  if (dim.value !== null && dim.value !== undefined && isFinite(dim.value)) {
    const px = x(dim.value);
    g += `<path d="M${px},20 L${px + 8},30 L${px},40 L${px - 8},30 Z" fill="var(--blue)" stroke="#fff" stroke-width="2" data-tip="${esc(projectName || "This project")}: ${f1(dim.value)}${esc(dim.unit)}"/>`;
    const anchor = px > W - 90 ? "end" : px < 90 ? "start" : "middle";
    g += `<text x="${px}" y="13" text-anchor="${anchor}" class="bar-value">${f1(dim.value)}${esc(dim.unit)}</text>`;
  }
  g += `<text x="${L}" y="${H - 2}" class="axis-label">${f1(lo + pad)}</text><text x="${W - R}" y="${H - 2}" text-anchor="end" class="axis-label">${f1(hi - pad)}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${esc(dim.label)} versus ${dim.n} peers">${g}</svg>`;
}

// Shared tooltip for any element with data-tip.
export function installTooltip() {
  const tip = document.createElement("div");
  tip.className = "tooltip";
  tip.setAttribute("role", "status");
  document.body.appendChild(tip);
  document.addEventListener("pointermove", (e) => {
    const t = e.target.closest?.("[data-tip]");
    if (!t) { tip.style.opacity = 0; return; }
    tip.textContent = t.getAttribute("data-tip");
    const pad = 14, r = tip.getBoundingClientRect();
    let left = e.clientX + pad, top = e.clientY + pad;
    if (left + r.width > innerWidth - 8) left = e.clientX - r.width - pad;
    if (top + r.height > innerHeight - 8) top = e.clientY - r.height - pad;
    tip.style.left = left + "px"; tip.style.top = top + "px"; tip.style.opacity = 1;
  });
}
