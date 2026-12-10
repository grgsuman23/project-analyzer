// Small SVG chart builders. Marks carry data-tip for the shared hover tooltip.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const f1 = (v, dp = 1) => (v === null || v === undefined || !isFinite(v) ? "—" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: dp }));

// Score track: 0-100 with verdict zones and the project's marker.
export function scoreTrack(score, s) {
  const W = 560, H = 64, x = (v) => 8 + (v / 100) * (W - 16);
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

// Horizontal pillar bars with the investable cut-off line.
export function pillarBars(pillars, cutoff) {
  const rowH = 30, labelW = 170, W = 560, barW = W - labelW - 50;
  const H = pillars.length * rowH + 22;
  const x = (v) => labelW + (v / 100) * barW;
  let g = `<line x1="${x(cutoff)}" x2="${x(cutoff)}" y1="4" y2="${H - 18}" stroke="var(--ink-2)" stroke-dasharray="3 3"/><text x="${x(cutoff)}" y="${H - 4}" text-anchor="middle" class="axis-label">cut-off ${cutoff}</text>`;
  pillars.forEach((p, i) => {
    const y = 6 + i * rowH;
    g += `<text x="${labelW - 10}" y="${y + 14}" text-anchor="end" class="bar-label">${esc(p.label)}</text>`;
    g += `<rect x="${labelW}" y="${y + 3}" width="${barW}" height="16" rx="4" fill="var(--track)"/>`;
    if (p.score === null) { g += `<text x="${labelW + 6}" y="${y + 15}" class="axis-label">no data</text>`; return; }
    const tip = `${p.label}: ${p.score}/100 · weight ${p.weight}% · ${p.metrics.length} measures${p.penalty ? ` · −${p.penalty} from document flags` : ""}`;
    g += `<rect x="${labelW}" y="${y + 3}" width="${Math.max(4, x(p.score) - labelW)}" height="16" rx="4" fill="var(--brand-blue)" data-tip="${esc(tip)}"/>`;
    g += `<text x="${x(p.score) + 6}" y="${y + 15}" class="bar-value">${p.score}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Pillar scores">${g}</svg>`;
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
    g += `<circle cx="${x(p.v)}" cy="${30 + jitter}" r="4.5" fill="var(--peer)" stroke="var(--surface)" stroke-width="2" data-tip="${esc(p.name)}${p.year ? " (" + p.year + ")" : ""}: ${f1(p.v)}${esc(dim.unit)}"/>`;
  });
  if (dim.value !== null && dim.value !== undefined && isFinite(dim.value)) {
    const px = x(dim.value);
    g += `<path d="M${px},20 L${px + 8},30 L${px},40 L${px - 8},30 Z" fill="var(--brand-blue)" stroke="var(--surface)" stroke-width="2" data-tip="${esc(projectName || "This project")}: ${f1(dim.value)}${esc(dim.unit)}"/>`;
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
