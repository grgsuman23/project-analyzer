import { IPO_STAGES } from "./benchmarks.js?v=51";

// IPO status: listed on NEPSE (via Merolagani's listed-company list) or found in SEBON's
// IPO application (pipeline) / approved lists, which SEBON publishes as PDFs.

const LEGAL = /^(limited|ltd|pvt|private|company|co|the|and|of|development|dev|plc|inc)$/;
const HYDRO = /^(hydropower|hydroelectric|hydroelectricity|jalvidyut|hydel)$/;

export function coreWords(name) {
  const out = [];
  const clean = String(name || "").replace(/\(\s*[A-Z]{2,7}\s*\)/g, " ") // "(SEHL)" abbreviations
    .toLowerCase().replace(/\./g, "").replace(/\bhydro[\s-]+power\b/g, "hydropower");
  for (let w of clean.split(/[^a-z0-9]+/)) {
    if (!w) continue;
    if (HYDRO.test(w)) w = "hydro";
    if (LEGAL.test(w) || out.includes(w)) continue;
    out.push(w);
  }
  return out;
}

function normText(text) {
  return " " + String(text || "").toLowerCase().replace(/\./g, "").replace(/\bhydro[\s-]+power\b/g, "hydropower").split(/[^a-z0-9/:]+/)
    .map((w) => (HYDRO.test(w) ? "hydro" : w)).filter(Boolean).join(" ") + " ";
}

const isSerial = (t) => !t || /^\d{1,3}$/.test(t);
const NAME_END = /^(limited|ltd|pvt|private|for|par|premium)$/;

// Where a company's row starts in the normalised text, or -1. Exact phrase first; failing that, a row whose name starts
// with the same word and contains every core word in order with at most two extra words
// ("Sasha Hydropower" -> "Sasha Engineering Hydropower Limited").
function rowStart(norm, words) {
  const phrase = " " + words.join(" ") + " ";
  for (let i = norm.indexOf(phrase); i >= 0; i = norm.indexOf(phrase, i + 1)) {
    if (isSerial(norm.slice(0, i).trimEnd().split(" ").pop())) return i;
  }
  const toks = norm.trim().split(" ");
  let pos = 1, best = -1, bestExtra = 3;
  const offs = toks.map((t) => { const o = pos; pos += t.length + 1; return o; });
  for (let i = 0; i < toks.length; i++) {
    if (toks[i] !== words[0] || !isSerial(toks[i - 1])) continue;
    const name = [];
    for (let k = i; k < Math.min(toks.length, i + 10) && !NAME_END.test(toks[k]); k++) if (!LEGAL.test(toks[k])) name.push(toks[k]);
    let j = 0;
    for (const t of name) if (t === words[j]) j++;
    const extra = name.length - words.length;
    if (j === words.length && extra <= 2 && extra < bestExtra) { best = offs[i] - 1; bestExtra = extra; }
  }
  return best;
}

/** Find a company in the text of a SEBON IPO PDF. kind: "pipeline" | "approved". */
export function findInSebon(text, name, kind) {
  const words = coreWords(name);
  if (words.length < 2) return null; // too vague to search safely
  const norm = normText(text);
  // the name must start a row: the token before it is the serial number (rejects "Mewa Khola" inside "United Mewa Khola")
  const at = rowStart(norm, words);
  if (at < 0) return null;
  // map back to the original text for a readable snippet: find the first distinctive word near the same relative spot
  const flat = String(text).replace(/\s+/g, " ");
  const first = words[0];
  const re = new RegExp(first.split("").join("\\.?"), "ig");
  const rel = at / norm.length;
  let best = -1, bestDist = Infinity, m;
  while ((m = re.exec(flat))) { const d = Math.abs(m.index / flat.length - rel); if (d < bestDist) { bestDist = d; best = m.index; } }
  const start = best >= 0 ? best : 0;
  const snippet = flat.slice(start, start + 260).trim();
  let stage = null;
  if (kind === "pipeline") {
    const before = flat.slice(0, start);
    const st = [...before.matchAll(/Stage\s*(\d)\s*:\s*([A-Za-z ]+?)\s*\(\d+ applications?\)/gi)].pop();
    if (st) stage = { n: +st[1], label: st[2].trim() };
  }
  const date = (snippet.match(/\b(20[78]\d\/\d{2}\/\d{2})\b/) || [])[1] || null;
  const pricing = (snippet.match(/\b(Par|Premium)\b/) || [])[1] || null;
  const manager = (snippet.match(/([A-Z][A-Za-z ]+?(?:Capital|Investment Banking|Merchant Banking)[A-Za-z ]*?Limited)/) || [])[1] || null;
  return { kind, stage, snippet, date, pricing, manager };
}

// "2082/10/20" (Bikram Sambat) -> approximate ISO date (Baisakh 1 ≈ 14 April)
function bsToIso(bs) {
  const m = String(bs || "").match(/^(20\d\d)\/(\d{1,2})\/(\d{1,2})$/);
  if (!m) return null;
  const base = new Date(Date.UTC(+m[1] - 57, 3, 14));
  base.setUTCDate(base.getUTCDate() + Math.round((+m[2] - 1) * 30.44) + (+m[3] - 1));
  return base.toISOString().slice(0, 10);
}

/** Turn lookup results into fields + evidence for the analyser. */
export function ipoFields(res) {
  const f = {}, ev = [];
  if (res.listed) {
    const l = res.listed;
    const snip = `Listed on NEPSE as ${l.symbol} (${l.name})${l.ltp ? `, last price Rs ${l.ltp}` : ""}`;
    f.ipoStatus = { value: "listed", snippet: snip, source: "Merolagani (NEPSE listed companies)", confidence: "high" };
    return { fields: f, evidence: ev, summary: snip };
  }
  const hit = res.approved || res.pipeline;
  if (hit) {
    const approved = !!res.approved;
    const key = approved ? "approved" : hit.stage ? String(hit.stage.n) : null;
    const years = (IPO_STAGES.find((x) => x[0] === key) || [])[3] ?? 2;
    const where = approved ? `SEBON IPO approved list (${res.approvedTitle || "latest"})`
      : `SEBON IPO application list, Stage ${hit.stage ? hit.stage.n + ": " + hit.stage.label : "?"} (${res.pipelineTitle || "latest"})`;
    f.ipoStatus = { value: "pipeline", snippet: hit.snippet, source: where, confidence: "high" };
    if (key) f.ipoStage = { value: key, snippet: hit.snippet, source: where, confidence: "high" };
    const ad = bsToIso(hit.date);
    if (ad && !approved) f.ipoAppliedDate = { value: ad, snippet: `Applied to SEBON on ${hit.date} BS`, source: where, confidence: "high" };
    f.yearsToIPO = { value: String(years), snippet: `Estimated from ${approved ? "SEBON approval" : "pipeline stage"}; edit if you know better`, source: where, confidence: "low" };
    return { fields: f, evidence: ev, summary: approved ? "IPO approved by SEBON" : `In SEBON IPO pipeline${hit.stage ? ", Stage " + hit.stage.n + " (" + hit.stage.label + ")" : ""}` };
  }
  if (res.searched) {
    const snip = `Not in SEBON's IPO application list (${res.pipelineTitle || "latest"}) or approved list (${res.approvedTitle || "latest"}), and not listed on NEPSE`;
    f.ipoStatus = { value: "not_yet", snippet: snip, source: "SEBON / Merolagani", confidence: "medium" };
    return { fields: f, evidence: ev, summary: "Not yet applied for IPO" };
  }
  return { fields: f, evidence: ev, summary: "IPO status not checked" };
}
