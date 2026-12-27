import { analyse, mergeSettings, comparePeers, peerMetrics, PEER_DIMENSIONS, model, priceGuide, exitTable, coreFields } from "./engine.js?v=58";
import { DEFAULT_SETTINGS, PILLARS, SEED_PEERS, POLICY_NOTES, POLICY_AS_OF, DISTRICTS, CURVES, ratingScore, IPO_STAGES, IPO_STALE_MONTHS } from "./benchmarks.js?v=58";
import { FIELDS, SECTIONS, FIELD_MAP, fieldSpec } from "./fields.js?v=58";
import { extractFields, scanEvidence, mergeExtractions, searchLinks, normalise, mergeFocused } from "./extract.js?v=58";
import { scoreTrack, pillarBars, lostBars, stressBars, cashChart, schemeProfile, peerStrip, installTooltip } from "./charts.js?v=58";
import { nextSteps } from "./advice.js?v=58";
import { buildReport } from "./report.js?v=58";
import { buildSnapshot, snapshotPng } from "./snapshot.js?v=58";
import { findInSebon, ipoFields, coreWords } from "./ipo.js?v=58";

// ------------------------------------------------------------------ helpers
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const f1 = (v, dp = 1) => (v === null || v === undefined || v === "" || !isFinite(v) ? "—" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: dp }));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
function toast(msg, ms = 2600) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), ms); }
const ICON = {
  up: `<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="var(--good)"/><path d="M4.5 8.2l2.2 2.2 4.6-4.6" stroke="#fff" stroke-width="1.8" fill="none"/></svg>`,
  flag: `<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l7 12.5H1z" fill="var(--crit)"/><path d="M8 6v4" stroke="#fff" stroke-width="1.8"/><circle cx="8" cy="12" r="1" fill="#fff"/></svg>`,
  watch: `<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="#e2a33b"/><path d="M8 4.5v4.2" stroke="#fff" stroke-width="1.8"/><circle cx="8" cy="11.4" r="1" fill="#fff"/></svg>`,
};
const PILLAR_LABEL = Object.fromEntries(PILLARS.map((p) => [p.id, p.label]));

// ------------------------------------------------------------------ state
let settings = mergeSettings(load("ha.settings", {}));
let library = load("ha.library", []);
let teamItems = [];
let customPeers = load("ha.peers", []);
let teamKey = load("ha.teamKey", "");
let aiEnabled = false;
let project = load("ha.draft", null) || blankProject();
let lastAnalysis = null;
let resultTab = "overview";
let whatIf = null; // slider positions on the Returns tab; never saved, never changes the score
let peerOpts = { sameTypeOnly: false, minYear: "" };
const docText = new Map(); // doc id -> full text (kept in memory only)

// ------------------------------------------------------------------ backend (Google Apps Script web app)
let backendUrl = load("ha.backend", "") || window.HA_CONFIG?.backendUrl || "";
let backendInfo = { ok: false, ai: false, team: false };
const NO_BACKEND = "Connect the free Google Apps Script backend in Settings to fetch links, use AI research or the team library. Uploading PDFs works without it.";
const SITE_DOWN = "The site is down or under maintenance right now. Try again later — meanwhile enter the company name and use “Find credit ratings”, or paste a report or news link.";
async function apiGet(params) {
  if (!backendUrl) throw new Error(NO_BACKEND);
  const r = await fetch(`${backendUrl}?${new URLSearchParams(params)}`, { redirect: "follow" });
  const j = await r.json().catch(() => { throw new Error("The backend did not answer. Check the Backend URL and that the web app is deployed for “Anyone”."); });
  if (j.error) throw new Error(/answered (502|503|504|520|521|522|523|524)\b/.test(j.error) ? `${j.error.replace(/\.$/, "")}: ${SITE_DOWN}` : /DNS/.test(j.error) ? "That web address does not exist (check the spelling, or try without “www.”)." : j.error);
  return j;
}
async function apiPost(body) {
  if (!backendUrl) throw new Error(NO_BACKEND);
  // text/plain body = no CORS preflight, which Apps Script web apps cannot answer
  const r = await fetch(backendUrl, { method: "POST", body: JSON.stringify(body), redirect: "follow" });
  const j = await r.json().catch(() => { throw new Error("The backend did not answer. Check the Backend URL and that the web app is deployed for “Anyone”."); });
  if (j.error) throw new Error(j.error);
  return j;
}

function blankProject() { return { id: uid(), manual: {}, docs: [], evidenceState: {}, research: null }; }
const persistDraft = debounce(() => save("ha.draft", project), 400);

// Older analyses could hold the same report several times; keep the newest copy, plus any whose signals you reviewed.
function dropDuplicateDocs(p) {
  const seen = new Set();
  p.docs = (p.docs || []).slice().reverse().filter((d) => {
    if (!d.url || !["html", "pdf"].includes(d.kind)) return true;
    const k = d.url.replace(/#.*$/, "").replace(/\/$/, "");
    if (seen.has(k) && !Object.keys(p.evidenceState || {}).some((e) => e.startsWith(d.id + ":"))) return false;
    seen.add(k); return true;
  }).reverse();
  return p;
}
project = dropDuplicateDocs(project);

// ------------------------------------------------------------------ data merging
function extracted() { return mergeFocused(project.docs.filter((d) => d.fields).map((d) => d.fields), project.manual?.mw); }
function effectiveData() {
  const ex = extracted();
  const d = { faceValue: settings.faceValue, type: "ROR" };
  if (!ex.type && !project.manual.type) d.typeAssumed = true;
  for (const [k, v] of Object.entries(ex)) d[k] = v.value;
  for (const [k, v] of Object.entries(project.manual)) d[k] = v;
  return d;
}
function evidenceOf(docs = [], state = {}) {
  const list = [];
  for (const doc of docs) for (const e of doc.evidence || []) {
    const key = `${doc.id}:${e.rule || e.label}:${(e.snippet || "").slice(0, 40)}`;
    list.push({ ...e, key, source: e.source || doc.name, url: e.url || doc.url, confirmed: state[key] !== false });
  }
  return list;
}
function allEvidence() { return evidenceOf(project.docs, project.evidenceState); }
const analyseRecord = (r) => analyse(r.data || {}, settings, evidenceOf(r.docs, r.evidenceState));

// ------------------------------------------------------------------ peers
function libraryPeers(excludeId) {
  return allRecords().filter((r) => r.id !== excludeId && r.data).map((r) => ({
    name: r.data.name || "Saved analysis", mw: r.data.mw, type: r.data.type, district: r.data.district, costCr: r.data.costCr,
    energyGWh: r.data.energyGWh, dryGWh: r.data.dryGWh, debtPct: r.data.debtPct, year: r.savedAt ? +r.savedAt.slice(0, 4) : null,
    ...freshSummary(r), source: "Library", fromLibrary: true,
  }));
}
// scores of saved projects are recalculated, so peers are compared on today's rules and settings
function freshSummary(r) { const a = analyseRecord(r); return { equityIRR: a.fin?.equityIRR ?? null, score: a.composite }; }
function peerPool(excludeId) { return [...SEED_PEERS, ...customPeers, ...libraryPeers(excludeId)]; }

// ------------------------------------------------------------------ form
const openSections = new Set(["identity", "size"]);
function renderForm() {
  const ex = extracted();
  const d = effectiveData();
  const districtOpts = `<option value="">—</option>` + Object.entries(DISTRICTS).map(([p, list]) => `<optgroup label="${p}">${list.map((x) => `<option>${x}</option>`).join("")}</optgroup>`).join("");
  const key = new Set(coreFields(d));
  $("#data-form").innerHTML = SECTIONS.map((s) => {
    const fs = FIELDS.filter((f) => f.section === s.id), blank = (f) => (d[f.id] ?? "") === "" || (f.id === "type" && d.typeAssumed);
    const filled = fs.filter((f) => !blank(f)).length, need = fs.filter((f) => key.has(f.id) && blank(f)).length;
    return `<details data-sec="${s.id}" ${openSections.has(s.id) ? "open" : ""}><summary><span>${s.label}</span><span class="note">${need ? `<b class="need">${need} key ${need > 1 ? "figures" : "figure"} missing</b> ` : ""}${filled} of ${fs.length} filled</span></summary><div class="fields">${fs.map((f) => {
    const v = d[f.id] ?? "";
    let input;
    if (f.type === "select") input = `<select name="${f.id}" id="f-${f.id}">${f.options.map(([val, lab]) => `<option value="${val}" ${String(v) === val ? "selected" : ""}>${lab}</option>`).join("")}</select>`;
    else if (f.type === "district") input = `<select name="${f.id}" id="f-${f.id}">${districtOpts.replace(`<option>${v}</option>`, `<option selected>${v}</option>`)}</select>`;
    else input = `<input name="${f.id}" id="f-${f.id}" type="${f.type === "num" ? "number" : f.type === "date" ? "date" : "text"}" ${f.type === "num" ? 'step="any"' : ""} value="${esc(v)}" ${f.help ? `placeholder="${esc(f.help)}"` : ""}>`;
    let tag = "";
    const isManual = Object.prototype.hasOwnProperty.call(project.manual, f.id);
    if (isManual && ex[f.id]) tag = `<span class="tag manual" data-restore="${f.id}" data-tip="Found in ${esc(ex[f.id].source)}: ${esc(String(ex[f.id].value))}. Click to restore.">edited · restore</span>`;
    else if (!isManual && ex[f.id]) tag = `<span class="tag ${ex[f.id].confidence === "low" ? "low" : ""}" data-tip="${esc(ex[f.id].snippet || "")}">${esc(ex[f.id].source)} · ${ex[f.id].confidence}</span>`;
    return `<div class="field${key.has(f.id) && blank(f) ? " missing" : ""}"><label for="f-${f.id}">${f.label}${f.unit ? ` <span class="unit">(${f.unit})</span>` : ""}</label>${input}${tag}</div>`;
  }).join("")}</div></details>`;
  }).join("");
}

function onFormInput(e) {
  const el = e.target; if (!el.name) return;
  const f = FIELD_MAP[el.name];
  let v = el.value;
  if (f?.type === "num") v = v === "" ? "" : Number(v);
  project.manual[el.name] = v;
  persistDraft();
  recompute();
  if (["name", "company"].includes(el.name)) renderSearchLinks();
}

// ------------------------------------------------------------------ sources
function renderSources() {
  renderBusy();
  $("#source-list").innerHTML = project.docs.map((d) => {
    const nf = d.fields ? Object.keys(d.fields).length : 0, ne = (d.evidence || []).length;
    const tmpl = d.template ? `<div class="small" style="color:var(--warn,#b26a00);margin-top:2px">Looks like an unfinished template (${esc(d.template)}): its figures are treated as weak hints.</div>` : "";
    const status = d.status === "loading" ? `<span class="spinner"></span> ${esc(d.progress || "reading…")}` : d.status === "error" ? `<span style="color:var(--crit)">${esc(d.error)}</span>` : `${nf} figure${nf === 1 ? "" : "s"}, ${ne} signal${ne === 1 ? "" : "s"} found`;
    const links = (d.links || []).slice(0, d.kind === "ratings" ? 15 : 14).map((l) => d.kind === "ipo" ? `<a class="chip" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.text)}</a>` : `<button class="chip" data-fetch="${esc(l.href)}" data-tip="${esc(l.href)}">${l.pdf ? "PDF · " : ""}${esc(l.text)}</button>`).join("");
    const sources = (d.sources || []).slice(0, 10).map((s) => `<a class="chip" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title || s.url)}</a>`).join("");
    const actions = [
      d.scanned ? `<button class="btn small" data-ocr="${d.id}" data-tip="Reads scanned pages with OCR in your browser; slow">Run OCR</button>` : "",
      aiEnabled && docText.has(d.id) && d.kind !== "ai" ? `<button class="btn small" data-ai="${d.id}">AI read</button>` : "",
      (d.url || docText.has(d.id)) && ["html", "pdf", "text"].includes(d.kind) && d.status !== "loading" ? `<button class="btn small" data-reread="${d.id}" aria-label="Re-read source" data-tip="Read this source again with the latest extraction rules">↻</button>` : "",
      `<button class="btn small" data-remove="${d.id}" aria-label="Remove source">✕</button>`,
    ].join("");
    const groupTable = d.groupRows ? `<div class="table-wrap" style="margin-top:6px"><table><thead><tr><th>Company</th><th class="num">EPS</th><th class="num">Book value</th><th class="num">P/E</th><th class="num">Last dividend</th></tr></thead><tbody>${d.groupRows.map((r) => r.found ? `<tr><td><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.symbol)}</a> <span class="muted">${esc(r.name)}</span></td><td class="num" style="${r.eps < 0 ? "color:var(--crit);font-weight:700" : ""}">${f1(r.eps, 2)}</td><td class="num" style="${r.bookValue < 100 ? "color:var(--crit);font-weight:700" : ""}">${f1(r.bookValue, 1)}</td><td class="num">${f1(r.pe, 1)}</td><td class="num">${r.dividendPct !== null && r.dividendPct !== undefined ? f1(r.dividendPct, 1) + "% " + esc((r.dividendFY || "").replace("FY:", "")) : "—"}</td></tr>` : `<tr><td colspan="5" class="muted">${esc(r.query)}: ${r.notTrading ? "not trading yet (IPO pending)" : "not listed / not found"}</td></tr>`).join("")}</tbody></table></div>` : "";
    return `<li><div class="src-head"><span class="src-name" title="${esc(d.url || d.name)}">${d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.name)}</a>` : esc(d.name)}</span><span style="display:flex;gap:4px">${actions}</span></div><div class="muted small">${status}</div>${tmpl}${links ? `<div class="muted small" style="margin-top:6px">${d.kind === "ratings" ? "Rating rationales (newest from each agency is read automatically; click others to add):" : d.kind === "ipo" ? "Checked:" : "Documents found on this page:"}</div><div class="chips">${links}</div>` : ""}${sources ? `<div class="chips">${sources}</div>` : ""}${groupTable}</li>`;
  }).join("");
}

function renderSearchLinks() {
  const d = effectiveData();
  const links = searchLinks(d.name, d.company);
  $("#search-links").innerHTML = links.length ? `<div class="muted small">Find more on the web:</div>${links.map((l) => `<a href="${l.url}" target="_blank" rel="noopener">${l.label}</a>`).join("")}` : "";
}

function addDocFromText(doc, text) {
  const clean = normalise(text);
  // files served by id ("/api/documents/623fa558-…") get a readable name from their own first page
  if (/^[0-9a-f]{8}-[0-9a-f-]{20,}(\.pdf)?$/i.test(doc.name || "")) {
    const head = clean.slice(0, 1500);
    const kind = (head.match(/monthly\s+progress\s+report|progress\s+report|annual\s+report|rating\s+rationale|press\s+release|detailed\s+project\s+report|prospectus|feasibility\s+study/i) || [])[0];
    const period = (head.match(/\b(Baishakh|Baisakh|Jestha|Jeth|Ashadh|Asar|Shrawan|Saun|Bhadra|Ashwin|Asoj|Kartik|Mangsir|Poush|Push|Magh|Falgun|Chaitra)\s*,?\s*(20\d\d)\b/i) || head.match(/\b(20\d\d[\/-]\d{2,4})\b/) || [])[0];
    if (kind) doc.name = kind.replace(/\s+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) + (period ? ` – ${period}` : "") + (doc.url ? ` (${new URL(doc.url).hostname.replace(/^www\./, "")})` : "");
  }
  docText.set(doc.id, clean);
  doc.chars = clean.length;
  doc.fields = extractFields(clean, doc.name);
  doc.evidence = scanEvidence(clean, doc.name);
  doc.status = "ok";
  // A rating agency's rationale outranks a company website on the same figure (capacity, cost, energy…)
  const host = doc.url ? new URL(doc.url).hostname : "";
  doc.weight = /careratingsnepal|icranepal|infomericsnepal/i.test(host) || /rating\s+rationale|press\s+release/i.test(doc.name || "") ? 2 : doc.kind === "pdf" ? 1 : 0;
  // Unfinished website templates ("Location [Rural Municipality], [District]") – keep their figures only as weak hints
  delete doc.template;
  const ph = clean.match(/\[(?:rural\s+municipality|municipality|district|province|location|company(?:\s+name)?|project(?:\s+name)?|name|address|city|phone|email|year|date|x+)\]|lorem\s+ipsum/gi) || [];
  if (ph.length) {
    doc.template = ph.slice(0, 3).join(", ");
    doc.weight = -1;
    for (const k of Object.keys(doc.fields)) doc.fields[k] = { ...doc.fields[k], confidence: "low" };
  }
  for (const k of Object.keys(doc.fields)) doc.fields[k] = { ...doc.fields[k], w: doc.weight };
  if (doc.kind === "pdf" && doc.pages && clean.replace(/\s/g, "").length / doc.pages < 150) doc.scanned = true;
}

async function waitForPdfJs() {
  for (let i = 0; i < 100 && !window.pdfjsLib; i++) await new Promise((r) => setTimeout(r, 100));
  if (!window.pdfjsLib) throw new Error("PDF reader did not load (check internet connection).");
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  return window.pdfjsLib;
}

async function pdfToText(bytes, doc) {
  const lib = await waitForPdfJs();
  const pdf = await lib.getDocument({ data: bytes.slice(0) }).promise;
  doc.pages = pdf.numPages;
  let out = "";
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    out += tc.items.map((it) => it.str + (it.hasEOL ? "\n" : " ")).join("") + "\n\n";
    if (i % 10 === 0) { doc.progress = `reading page ${i}/${pdf.numPages}`; renderSources(); }
  }
  return out;
}

async function addPdf(bytes, name, url) {
  const doc = { id: uid(), name, url, kind: "pdf", status: "loading" };
  project.docs.push(doc); renderSources();
  try { pdfBytes.set(doc.id, bytes); addDocFromText(doc, await pdfToText(bytes, doc)); }
  catch (e) { doc.status = "error"; doc.error = e.message; }
  afterSourcesChange();
}
const pdfBytes = new Map();

async function handleFiles(files) {
  for (const file of files) {
    if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") await addPdf(new Uint8Array(await file.arrayBuffer()), file.name);
    else {
      const raw = await file.text();
      const doc = { id: uid(), name: file.name, kind: "text", status: "loading" };
      project.docs.push(doc);
      addDocFromText(doc, /\.html?$/i.test(file.name) ? new DOMParser().parseFromString(raw, "text/html").body.innerText : raw);
      afterSourcesChange();
    }
  }
}

const CRAWL_PAGE = /project|progress|about|investor|technical|salient|feature|financ|report|detail|construction|scheme|notice|overview|company/i;
const CRAWL_PDF = /prospectus|report|rating|rationale|dpr|annual|progress|financial|feasib|salient/i;
const sameUrl = (a, b) => a.replace(/#.*$/, "").replace(/\/$/, "") === b.replace(/#.*$/, "").replace(/\/$/, "");

async function crawlSite(doc) {
  const host = new URL(doc.url).hostname;
  const seen = (u) => project.docs.some((x) => x.url && sameUrl(x.url, u));
  const links = (doc.links || []).map((l) => ({ ...l, href: l.href.replace(/#.*$/, "") })).filter((l, i, arr) => arr.findIndex((x) => x.href === l.href) === i);
  const pages = links.filter((l) => !l.pdf && new URL(l.href).hostname === host && CRAWL_PAGE.test(l.href + " " + l.text) && !seen(l.href)).slice(0, 6);
  const pdfs = links.filter((l) => l.pdf && CRAWL_PDF.test(l.href + " " + l.text) && !seen(l.href)).slice(0, 3);
  if (!pages.length && !pdfs.length) return;
  toast(`Reading ${pages.length + pdfs.length} more page(s) from ${host}…`);
  for (const l of [...pages, ...pdfs]) await fetchUrl(l.href, 1);
}

async function fetchUrl(url, depth = 0) {
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  const had = project.docs.find((x) => x.url && sameUrl(x.url, url) && x.status !== "error");
  if (had) { if (depth === 0) { await rereadDoc(had.id); toast("Already in your sources, so it was read again."); } return; }
  const doc = { id: uid(), name: new URL(url).hostname, url, kind: "html", status: "loading", progress: "fetching…" };
  const proj = project;
  project.docs.push(doc); renderSources();
  try {
    const j = await apiGet({ action: "fetch", url });
    if (project !== proj) return; // user started a new analysis meanwhile
    if (j.kind === "pdf") {
      project.docs = project.docs.filter((x) => x !== doc);
      const bytes = Uint8Array.from(atob(j.base64), (c) => c.charCodeAt(0));
      await addPdf(bytes, decodeURIComponent(j.url.split("/").pop().split("?")[0]) || doc.name, j.url);
      return;
    }
    doc.name = j.title ? j.title.slice(0, 80) : doc.name;
    doc.url = j.url;
    doc.links = j.links;
    addDocFromText(doc, j.text);
    if (!project.manual.website && !effectiveData().website && /\/\/[^/]+\/?$/.test(j.url)) project.manual.website = j.url;
  } catch (e) { doc.status = "error"; doc.error = e.message; }
  if (project !== proj) return;
  afterSourcesChange();
  if (depth === 0 && doc.status === "ok" && doc.links?.length) await crawlSite(doc);
  if (depth === 0 && project === proj) await autoLookups();
}

// Read a saved source again with the current extraction rules (saved analyses keep what was read when the source was
// added; fixes to the rules only reach them this way). Uses the text in memory, else fetches the link again.
async function rereadDoc(docId) {
  const doc = project.docs.find((d) => d.id === docId);
  if (!doc) return;
  const proj = project;
  try {
    if (docText.has(docId)) { addDocFromText(doc, docText.get(docId)); return afterSourcesChange(); }
    if (!doc.url) return toast("Upload the file again to re-read it.");
    doc.status = "loading"; doc.progress = "re-reading…"; renderSources();
    const j = await apiGet({ action: "fetch", url: doc.url });
    if (project !== proj) return;
    if (j.kind === "pdf") {
      const bytes = Uint8Array.from(atob(j.base64), (c) => c.charCodeAt(0));
      pdfBytes.set(doc.id, bytes);
      addDocFromText(doc, await pdfToText(bytes, doc));
    } else addDocFromText(doc, j.text);
    doc.progress = "";
  } catch (e) { doc.status = "error"; doc.error = e.message; }
  if (project === proj) afterSourcesChange();
}
async function rereadAll() {
  const ids = project.docs.filter((d) => (d.url || docText.has(d.id)) && ["html", "pdf", "text"].includes(d.kind)).map((d) => d.id);
  if (!ids.length) return toast("No saved sources with a link to re-read.");
  for (const id of ids) await rereadDoc(id);
  toast(`${ids.length} source(s) re-read with the current rules.`);
}

async function runOcr(docId) {
  const doc = project.docs.find((d) => d.id === docId); const bytes = pdfBytes.get(docId);
  if (!doc || !bytes) return toast("Re-upload the PDF to run OCR.");
  doc.status = "loading"; doc.progress = "loading OCR…"; renderSources();
  try {
    if (!window.Tesseract) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js"; s.onload = res; s.onerror = () => rej(new Error("OCR engine did not load")); document.head.appendChild(s); });
    const lib = await waitForPdfJs();
    const pdf = await lib.getDocument({ data: bytes.slice(0) }).promise;
    const worker = await window.Tesseract.createWorker("eng");
    const n = Math.min(pdf.numPages, 25);
    let text = "";
    for (let i = 1; i <= n; i++) {
      doc.progress = `OCR page ${i}/${n}`; renderSources();
      const page = await pdf.getPage(i); const vp = page.getViewport({ scale: 2 });
      const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      const { data } = await worker.recognize(c);
      text += data.text + "\n\n";
    }
    await worker.terminate();
    doc.scanned = false;
    addDocFromText(doc, text);
    if (pdf.numPages > n) doc.name += ` (OCR of first ${n} pages)`;
  } catch (e) { doc.status = "error"; doc.error = e.message; }
  afterSourcesChange();
}

// ------------------------------------------------------------------ AI
const coerce = (id, v) => {
  const f = FIELD_MAP[id]; if (!f || v === null || v === undefined || v === "") return null;
  if (f.type === "num") { const n = parseFloat(String(v).replace(/,/g, "")); return isFinite(n) ? n : null; }
  if (f.type === "select") { const ok = f.options.map((o) => o[0]); const s = String(v).toLowerCase().replace(/[- ]/g, "_"); return ok.find((o) => o.toLowerCase() === s || o.toLowerCase() === String(v).toLowerCase()) ?? null; }
  if (f.type === "date") return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
  if (f.type === "district") return Object.values(DISTRICTS).flat().find((x) => x.toLowerCase() === String(v).toLowerCase()) ?? null;
  return String(v);
};
function aiFields(raw, sourceName, conf = "medium") {
  const out = {};
  for (const [k, obj] of Object.entries(raw || {})) {
    const val = coerce(k, obj && typeof obj === "object" ? obj.value : obj);
    if (val !== null) out[k] = { value: val, snippet: [obj?.quote, obj?.url].filter(Boolean).join(" — "), source: sourceName, confidence: conf, url: obj?.url };
  }
  return out;
}

async function checkAi() {
  aiEnabled = false; backendInfo = { ok: false, ai: false, team: false };
  if (!backendUrl) $("#ai-status").textContent = "Backend not connected — link fetching and AI are off (see Settings)";
  else {
    $("#ai-status").innerHTML = `<span class="spinner"></span> Connecting to backend…`;
    try {
      backendInfo = await apiGet({ action: "ping" });
      aiEnabled = !!backendInfo.ai;
      $("#ai-status").textContent = aiEnabled ? `Backend connected · AI on (${backendInfo.model})` : "Backend connected · AI off — add GEMINI_API_KEY in the Apps Script settings";
    } catch (e) { $("#ai-status").textContent = "Backend not reachable — check the URL in Settings"; }
  }
  $("#btn-research").disabled = !aiEnabled;
  $("#btn-ratings").disabled = !backendInfo.ok;
  $("#btn-group").disabled = !backendInfo.ok;
  $("#btn-ipo").disabled = !backendInfo.ok;
  renderSources();
  refreshIpo();
  loadShared().then(syncShared);
}

// ------------------------------------------------------------------ credit ratings & group companies
async function lookupRatings() {
  const d = effectiveData();
  const proj = project;
  const names = [d.company, d.name].filter(Boolean);
  if (!names.length) return toast("Enter the company or project name first.");
  project.ratingsChecked = true;
  const doc = { id: uid(), name: "Credit ratings: CARE · ICRA · Infomerics", kind: "ratings", status: "loading", progress: "searching rating agencies…" };
  project.docs.push(doc); renderSources();
  try {
    const j = await apiGet({ action: "ratings", q: names.join("|") });
    if (project !== proj) return;
    // Score against the company name when we have one (a project name like "Upper Kabeli" also matches other
    // Kabeli companies); fall back to the project name. Upper/Lower/Middle stay as distinguishing words here.
    const GEN = /^(hydro|hydropower|hydroelectric|power|energy|limited|ltd|pvt|private|company|co|khola|nadi|project|jalvidyut|jal|vidyut|urja|nepal|the|and|of|small|mini|bikas|development|group|plant|scheme|hpp|hep|rating|ratings)$/i;
    const toks = (n) => String(n || "").replace(/\./g, "").toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1 && !GEN.test(t));
    const basis = toks(d.company).length ? toks(d.company) : toks(d.name);
    // When the rated entity's name can be read (CARE gives it; ICRA/Infomerics file titles contain it), it must be the
    // SAME company: "Kabeli Energy Limited" is not "Arun Kabeli Power Limited" nor "Kabeli Hydropower Company Limited".
    const LEGAL = /^(limited|ltd|pvt|private|company|co|the|plc|inc|public)$/;
    const core = (n) => [...new Set(String(n || "").replace(/\./g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
      .map((w) => (/^(hydropower|hydroelectric|hydel|jalvidyut)$/.test(w) ? "hydro" : w)).filter((w) => !LEGAL.test(w)))].sort().join(" ");
    const entityOf = (r) => {
      if (r.company) return r.company;
      const t = String(r.title || "").replace(/[_]+/g, " ").replace(/^[A-Z]\.\s*\d+\s*[-\s]?/, "").replace(/^(PR|Press Release|Rationale)\s*[–-]\s*/i, "").replace(/-/g, " ");
      const m = t.match(/^(.*?\b(?:Private\s+Limited|Pvt\.?\s*Ltd\.?|Limited|Ltd\.?))\b/i);
      return m ? m[1] : null;
    };
    const myCore = core(d.company);
    const items = (j.items || []).map((r) => {
      const ent = entityOf(r);
      if (d.company && ent) return { ...r, match: core(ent) === myCore ? 1 : 0 };
      const hay = " " + (String(r.company || "") + " " + r.title).toLowerCase().replace(/\./g, "").replace(/[^a-z0-9]+/g, " ") + " ";
      return { ...r, match: basis.length ? basis.filter((t) => hay.includes(" " + t + " ")).length / basis.length : 0 };
    }).filter((r) => r.match >= 1).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    doc.links = items.map((r) => ({ href: r.url, text: `${r.agency} · ${r.date || "?"} · ${r.title}`, pdf: true }));
    doc.status = "ok";
    doc.progress = "";
    doc.name = items.length ? `Credit ratings: ${items.length} rationale(s) found` : "Credit ratings: none found at CARE, ICRA or Infomerics";
    if (project === proj) afterSourcesChange();
    // read the newest exact match from each agency
    const best = {};
    for (const r of items) if (r.match >= 1 && (!best[r.agency] || String(r.date) > String(best[r.agency].date))) best[r.agency] = r;
    for (const r of Object.values(best)) if (project === proj) await fetchUrl(r.url, 1);
  } catch (e) { doc.status = "error"; doc.error = e.message; afterSourcesChange(); }
}

async function lookupGroup() {
  const d = effectiveData();
  const proj = project;
  const names = String(d.groupCompanies || "").split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
  if (!names.length) return toast("Add the group's other hydro companies (names or NEPSE symbols) in the Promoter section first.");
  project.groupChecked = names.join("|");
  project.docs = project.docs.filter((x) => x.kind !== "group");
  const doc = { id: uid(), name: "Group companies (Merolagani)", kind: "group", status: "loading", progress: "looking up listed group companies…" };
  project.docs.push(doc); renderSources();
  try {
    const j = await apiGet({ action: "group", q: names.join("|") });
    if (project !== proj) return;
    const rows = (j.items || []);
    const found = rows.filter((r) => r.found && (r.eps !== null || r.bookValue !== null));
    const weak = found.filter((r) => (r.eps !== null && r.eps < 0) || (r.bookValue !== null && r.bookValue < 100));
    doc.groupRows = rows;
    doc.fields = {};
    doc.evidence = [];
    if (found.length) {
      const health = weak.length === 0 ? "healthy" : weak.length >= found.length / 2 ? "loss" : "mixed";
      const short = (r) => r.name.replace(/\s+(Hydro ?power|Hydro|Power|Development|Company|Limited|Ltd\.?|Pvt\.?|Private)\b.*$/i, "");
      const note = weak.length ? `${weak.map(short).join(" and ")} hydro${weak.length > 1 ? "s" : ""} loss-making or below par book value` : `${found.map(short).join(", ")} profitable`;
      const snip = found.map((r) => `${r.symbol}: EPS ${r.eps ?? "—"}${r.epsPeriod ? " (" + r.epsPeriod + ")" : ""}, book value ${r.bookValue ?? "—"}`).join("; ");
      doc.fields.promoterHealth = { value: health, snippet: snip, source: "Merolagani", confidence: "high" };
      doc.fields.promoterNote = { value: note, snippet: snip, source: "Merolagani", confidence: "high" };
      for (const r of weak) doc.evidence.push({ rule: "group", kind: "flag", pillar: "promoter", severity: "medium", label: `Group company weak: ${r.name}`, snippet: `${r.symbol} EPS ${r.eps} (${r.epsPeriod || "latest"}), book value ${r.bookValue} per Rs 100 share`, source: "Merolagani", url: r.url });
    }
    doc.status = "ok"; doc.progress = "";
    doc.name = `Group companies: ${found.length} of ${names.length} found listed`;
  } catch (e) { doc.status = "error"; doc.error = e.message; }
  afterSourcesChange();
}

async function sebonPdfText(url) {
  const j = await apiGet({ action: "fetch", url });
  if (!j.base64) throw new Error(j.error || "could not download " + url);
  const bytes = Uint8Array.from(atob(j.base64), (c) => c.charCodeAt(0));
  return pdfToText(bytes, {});
}

// Every company / project name the sources give (the website may say "Sasha Hydropower" while the rating
// rationale and SEBON say "Sasha Engineering Hydropower Limited"): the chosen company name first.
function ipoNames() {
  const d = effectiveData();
  const raw = [d.company, ...project.docs.filter((x) => x.kind !== "ipo" && x.fields?.company?.value && x.weight !== -1).map((x) => x.fields.company.value),
    ...project.docs.filter((x) => x.kind !== "ipo" && x.weight === -1 && x.fields?.company?.value).map((x) => x.fields.company.value), d.name];
  const seen = new Set(), out = [];
  for (const n of raw) { const k = coreWords(n).join(" "); if (n && k && !seen.has(k)) { seen.add(k); out.push(String(n).trim()); } }
  return out;
}

// Re-check the IPO status when it was never checked, the company names changed since (a rating rationale often
// brings the registered name later), or the last check is over 3 days old (SEBON updates its lists every few weeks).
// A company already listed on NEPSE is not re-checked.
function ipoNeedsCheck() {
  if (!backendInfo.ok) return false;
  const key = ipoNames().join("|");
  if (!key) return false;
  const doc = project.docs.find((x) => x.kind === "ipo");
  if (!doc) return true;
  if (doc.status === "loading" || doc.fields?.ipoStatus?.value === "listed") return false;
  if (doc.status === "error" || doc.checkedNames !== key) return true;
  return !(Date.now() - Date.parse(doc.checkedAt || 0) < 3 * 864e5);
}
async function refreshIpo() { if (ipoNeedsCheck()) await lookupIpo(); }

async function lookupIpo() {
  const proj = project;
  const names = ipoNames();
  if (!names.length) return toast("Enter the company name first.");
  project.ipoChecked = names.join("|");
  project.docs = project.docs.filter((x) => x.kind !== "ipo");
  const doc = { id: uid(), name: "IPO status (NEPSE · SEBON)", kind: "ipo", status: "loading", progress: "checking NEPSE listing…", checkedAt: new Date().toISOString(), checkedNames: names.join("|") };
  project.docs.push(doc); renderSources();
  try {
    const j = await apiGet({ action: "ipo", q: names.join("|") });
    if (project !== proj) return;
    const res = { listed: j.listed || null };
    doc.links = [];
    if (!res.listed && j.sebon) {
      res.searched = true;
      const pipe = j.sebon.pipeline || [], appr = j.sebon.approved || [];
      const lists = [["pipeline", pipe.find((x) => /stage/i.test(x.title)) || pipe[0]], ["approved", appr[0]], ["approved", appr[1]]];
      for (const [kind, item] of lists) {
        if (!item || res[kind]) continue;
        doc.progress = `reading SEBON ${kind === "pipeline" ? "IPO application list" : "approved list"}…`; renderSources();
        doc.links.push({ href: item.url, text: `SEBON · ${item.title}` });
        const text = await sebonPdfText(item.url);
        if (project !== proj) return;
        let hit = null;
        for (const n of names) { hit = findInSebon(text, n, kind); if (hit) break; }
        if (hit) { res[kind] = hit; res[kind + "Title"] = item.title; } else if (!res[kind + "Title"]) res[kind + "Title"] = item.title;
      }
    }
    if (res.listed) doc.links.push({ href: res.listed.url, text: `Merolagani · ${res.listed.symbol}` });
    const out = ipoFields(res);
    doc.fields = out.fields; doc.evidence = out.evidence;
    doc.status = "ok"; doc.progress = "";
    doc.name = "IPO status: " + out.summary;
  } catch (e) { doc.status = "error"; doc.error = e.message; }
  afterSourcesChange();
}

async function autoLookups() {
  if (!backendInfo.ok) return;
  const d = effectiveData();
  if (!project.ratingsChecked && (d.company || d.name)) await lookupRatings();
  const d2 = effectiveData();
  const names = String(d2.groupCompanies || "").split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean).join("|");
  if (names && project.groupChecked !== names) await lookupGroup();
  if (ipoNeedsCheck()) await lookupIpo();
}

async function research() {
  const d = effectiveData();
  if (!d.name && !d.company) return toast("Enter the project or company name first.");
  const doc = { id: uid(), name: `Web research: ${d.name || d.company}`, kind: "ai", status: "loading", progress: "searching the web (up to a minute)…" };
  project.docs.push(doc); renderSources();
  try {
    const j = await apiPost({ action: "ai", mode: "research", name: d.name, company: d.company, district: d.district, fieldSpec: fieldSpec() });
    doc.fields = aiFields(j.fields, "Web research");
    doc.evidence = (j.findings || []).map((x) => ({ rule: "ai", kind: x.kind === "strength" ? "strength" : "flag", pillar: PILLAR_LABEL[x.pillar] ? x.pillar : "technical", severity: x.severity === "high" ? "high" : "medium", label: x.label, snippet: `${x.detail || ""}${x.date ? " (" + x.date + ")" : ""}`, source: "Web research", url: x.url }));
    doc.sources = j.sources || [];
    doc.summary = j.summary;
    const added = (j.peers || []).filter((p) => p.name && p.mw && !peerPool().some((q) => q.name.toLowerCase() === p.name.toLowerCase())).map((p) => ({ ...p, note: "Added by web research — check", fromResearch: true }));
    if (added.length) { customPeers.push(...added); save("ha.peers", customPeers); toast(`${added.length} peer project(s) added from research.`); }
    doc.status = "ok";
  } catch (e) {
    doc.status = "error";
    doc.error = /quota|exceeded|RESOURCE_EXHAUSTED|429/i.test(e.message)
      ? "Web research needs Google Search access, which your free Gemini key doesn't include (quota reached). Paste the rating PDF or news links instead — or click “AI read” on any source."
      : e.message;
  }
  afterSourcesChange();
}

async function aiRead(docId) {
  const src = project.docs.find((d) => d.id === docId); const text = docText.get(docId);
  if (!src || !text) return;
  const doc = { id: uid(), name: `AI read: ${src.name}`, kind: "ai", status: "loading", progress: "reading with AI…" };
  project.docs.push(doc); renderSources();
  try {
    const j = await apiPost({ action: "ai", mode: "extract", text, source: src.name, fieldSpec: fieldSpec() });
    doc.fields = aiFields(j.fields, `AI · ${src.name}`.slice(0, 40), "medium");
    doc.evidence = []; doc.status = "ok";
  } catch (e) { doc.status = "error"; doc.error = e.message; }
  afterSourcesChange();
}

function afterSourcesChange() {
  renderSources(); renderForm(); renderSearchLinks(); recompute(); persistDraft();
}

// ------------------------------------------------------------------ results
function recompute() {
  const d = effectiveData();
  const a = analyse(d, settings, allEvidence());
  lastAnalysis = { a, d };
  $("#project-title").textContent = d.name || d.company || "New analysis";
  $("#project-sub").textContent = [d.mw && `${d.mw} MW ${{ ROR: "run-of-river", PROR: "peaking run-of-river", Storage: "storage" }[d.type] || ""}`, d.district && `${d.district}${a.derived.province ? ", " + a.derived.province : ""}`, d.company && d.company !== d.name ? d.company : null].filter(Boolean).join("  |  ") || "Start with the project's website or a rating report. The score appears as soon as there is enough to judge.";
  $("#completeness").textContent = `${a.completeness}% of the key figures are in.`;
  renderResults();
}

const isEmpty = () => !project.docs.length && !Object.keys(project.manual).length;
function renderBusy() {
  const el = $("#busy"); if (!el) return;
  const n = project.docs.filter((x) => x.status === "loading").length;
  el.innerHTML = n ? `<span class="spinner"></span> Reading ${n} source${n > 1 ? "s" : ""}…` : "";
}
function renderMast() {
  const { a, d } = lastAnalysis, s = a.settings, fin = a.fin, empty = isEmpty() || a.composite === null;
  $("#btn-report").disabled = $("#btn-save").disabled = isEmpty();
  if (empty) { $("#mast-score").innerHTML = `<p class="note" id="busy"></p>`; return renderBusy(); }
  const top = fin ? fin.priceFor(s.targetReturnPct) : null, price = Number(d.entryPrice) || null;
  const med = (id) => { const c = comparePeers({}, peerPool(project.id)).find((x) => x.id === id); return c && c.n >= 3 ? c.median : null; };
  const pc = med("costPerMW"), pp = med("plf");
  const k = [
    ["Cost per MW", a.derived.costPerMW !== null ? `Rs ${f1(a.derived.costPerMW)} cr` : "–", pc ? `peers ${f1(pc)}` : ""],
    ["Load factor", a.derived.plf !== null ? `${f1(a.derived.plf, 0)}%` : "–", pp ? `peers ${f1(pp, 0)}%` : ""],
    ["Equity IRR", fin ? `${f1(fin.equityIRR)}%` : "–", fin ? `yours ${f1(fin.investorIRR)}% at Rs ${f1(price || fin.face, 0)}` : "needs cost and energy"],
    ["Lowest DSCR", fin ? `${f1(fin.minDSCR, 2)}x` : "–", fin ? (fin.minDSCR < 1.2 ? "below the 1.2x comfort level" : "above the 1.2x comfort level") : ""],
    ["Pay no more than", top !== null ? `Rs ${f1(top, 0)}` : "–", `a share, for ${s.targetReturnPct}% a year`],
  ];
  $("#mast-score").innerHTML = `<div class="mast-grid">
    <div class="mast-verdict"><div class="score ${a.verdict.tone}">${a.composite}</div><div class="mast-v"><span class="verdict ${a.verdict.tone}">${esc(a.verdict.label)}</span>${scoreTrack(a.composite, s, 330)}</div></div>
    <dl class="kpis">${k.map(([l, v, n]) => `<div><dt>${l}</dt><dd>${v}</dd><dd class="note">${n}</dd></div>`).join("")}</dl></div>
    ${a.dataIssues?.length ? `<div class="ko"><strong>These figures cannot all be right.</strong><ul>${a.dataIssues.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
    ${a.knockouts.length ? `<div class="ko"><strong>Not investable, whatever the score.</strong><ul>${a.knockouts.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
    ${a.cautions.length ? `<div class="ko caution"><strong>Looks too good: verify before relying on the return.</strong> ${esc(a.cautions.join("; ").replace(/^./, (c) => c.toUpperCase()))}. Check the cost and energy against the PPA and the bank's appraisal, not only the developer's website.</div>` : ""}
    <p class="note" id="busy"></p>`;
  renderBusy();
}

function snapshotHtml() {
  const { a, d } = lastAnalysis;
  const pool = peerPool(project.id);
  const lib = pool.filter((p) => p.fromLibrary).length;
  return buildSnapshot({ a, d, pool, docs: project.docs, peerLabel: `${pool.length} Nepali hydropower projects (published figures${lib ? ` + ${lib} from your library` : ""})` });
}
function renderSnapshot() {
  const { a, d } = lastAnalysis;
  const ready = resultTab === "overview" && !isEmpty() && a.composite !== null && (d.mw || d.name);
  $("#snapshot-card-wrap").hidden = !ready;
  if (ready) $("#snapshot-slot").innerHTML = snapshotHtml();
}

function listHtml(items, kind) {
  if (!items.length) return `<li class="muted">None identified.</li>`;
  return items.map((x) => `<li class="${x.severity || ""}"><b>${esc(x.label)}${x.severity === "high" && kind === "flags" ? `<span class="sev">high</span>` : ""}</b>${esc(x.text)} <span class="val">${x.fromEvidence ? `Source: ${esc(x.source)}${x.count > 1 ? ` and ${x.count - 1} more` : ""}` : esc(x.value)}</span></li>`).join("");
}

function projectPeerValues(a, d) {
  return { costPerMW: a.derived.costPerMW, plf: a.derived.plf, dryShare: a.derived.dryShare, debtPct: d.debtPct === "" ? null : d.debtPct ?? null, mw: d.mw || null, equityIRR: a.fin?.equityIRR ?? null, score: a.composite };
}

function renderResults() {
  const { a, d } = lastAnalysis;
  const s = a.settings;
  const n = uniqueSignals();
  const tabs = [["overview", "Overview"], ["financials", "Financials"], ["returns", "Returns"], ["peers", "Peers"], ["evidence", `Evidence${n ? ` (${n})` : ""}`], ["data", "Sources and data"], ["assumptions", "Assumptions"]];
  if (isEmpty()) resultTab = "data";
  renderMast();
  $("#project-tabs").hidden = isEmpty();
  $("#project-tabs").innerHTML = tabs.map(([id, l]) => `<button data-rtab="${id}" class="${resultTab === id ? "active" : ""}" ${resultTab === id ? 'aria-current="page"' : ""}>${l}</button>`).join("");
  $("#panel-data").hidden = resultTab !== "data";
  renderSnapshot(); renderRecent();
  let body = "";
  $("#results").hidden = resultTab === "data";
  if (resultTab === "data") return;
  if (resultTab === "overview") {
    const ns = nextSteps(a, 6), profile = schemeProfile(d, chartW(1192));
    body = a.composite === null ? `<p>There is not enough data to judge this project yet. <button class="btn primary" data-rtab="data">Add sources</button></p>` : `
      ${profile ? `<section class="block"><h2>The scheme</h2>${profile}<p class="note">Headrace, penstock and head follow the project's own figures; the line is not to scale. Red marks a part that raises a red flag.</p></section>` : ""}
      <div class="two">
        <section class="block"><h2>Score by pillar</h2><p class="note">Open a pillar to see the measures behind it.</p>${pillarBars(a.pillars, s, true)}
          ${a.drag ? `<p class="note">The pillars average ${a.baseScore}. Red flags take off another ${a.drag}, which gives ${a.composite}.</p>` : ""}</section>
        <section class="block"><h2>What costs the score most</h2><p class="note">Points off the overall score.</p>${lostBars(a.lost)}</section>
      </div>
      <div class="two">
        <section class="block"><h2>Ask the promoter</h2>${ns.risks.length ? `<ol class="ask">${ns.risks.map((x) => `<li><b>${esc(x.title)}</b> <span class="note">${esc(x.value)}</span><br>${esc(x.detail)}</li>`).join("")}</ol>` : `<p class="note">No weak points need a question right now.</p>`}</section>
        <section class="block"><h2>Still missing</h2>${ns.data.length ? `<p class="note">${a.completeness}% of the key figures are in${a.completeness < s.minCompleteness ? `; the verdict stays provisional until ${s.minCompleteness}%` : ""}. Choose one to fill it in.</p><ul class="gaps">${ns.data.map((x) => `<li><button data-field="${x.id}"><b>${esc(x.title)}</b><span class="note">${esc(x.detail)}</span></button></li>`).join("")}</ul>` : `<p class="note">All the key figures are in.</p>`}</section>
      </div>
      <details class="block all"><summary>All findings: ${a.strengths.length} strengths, ${a.redFlags.length} red flags, ${a.watch.length} watch points</summary>
        <div class="lists">
          <div class="list flags"><h3>${ICON.flag} Red flags</h3><ul>${listHtml(a.redFlags, "flags")}</ul></div>
          <div class="list watch"><h3>${ICON.watch} Watch points</h3><ul>${listHtml(a.watch, "watch")}</ul></div>
          <div class="list strengths"><h3>${ICON.up} Strengths</h3><ul>${listHtml(a.strengths, "strengths")}</ul></div>
        </div></details>`;
  } else if (resultTab === "financials" || resultTab === "returns") {
    const fin = a.fin;
    if (!fin) body = noModelHtml(a, d);
    else if (resultTab === "financials") body = financialsHtml(a, d, s, fin);
    else {
      const entry = Number(d.entryPrice) || fin.face, guide = priceGuide(fin), exit = exitTable(fin, entry, a.derived.yearsToLiquidity);
      body = `<div class="two wide-l">
        <section class="block"><h2>What if</h2><p class="note">Move a slider to see your return. Nothing here is saved or changes the score.</p>${whatIfHtml(d, fin)}</section>
        <section class="block"><h2>What the shares are worth</h2>
          <p class="note">Highest price that still earns each return from modelled dividends alone, never reselling. Face value is Rs ${f1(fin.face, 0)}.</p>
          <table class="plain"><thead><tr><th>Return you want</th><th class="num">Pay no more than</th></tr></thead><tbody>${guide.map((x) => `<tr class="${x.target === s.targetReturnPct ? "hit" : ""}"><td>${x.target}% a year</td><td class="num"><b>Rs ${f1(x.price, 0)}</b></td></tr>`).join("")}</tbody></table>
          ${exit.length ? `<h3>If you sell once the lock-in ends</h3><p class="note">About ${f1(a.derived.yearsToLiquidity)} years from now, buying at Rs ${f1(entry, 0)}. The market prices are examples, not a forecast.</p>
          <table class="plain"><thead><tr><th>Market price then</th><th class="num">Your return</th></tr></thead><tbody>${exit.map((x) => `<tr><td>Rs ${f1(x.price, 0)}</td><td class="num"><b>${x.irr === null ? "–" : f1(x.irr) + "% a year"}</b></td></tr>`).join("")}</tbody></table>` : ""}</section></div>
        <section class="block"><h2>Stress tests</h2><p class="note">Your return at Rs ${f1(entry, 0)} a share, with the lowest DSCR on the right. The line marks your ${s.targetReturnPct}% target.</p>${stressBars(a.scenarios, s.targetReturnPct)}</section>`;
    }
  } else if (resultTab === "peers") {
    const pool = peerPool(project.id);
    const cmp = comparePeers(projectPeerValues(a, d), pool, { type: d.type, sameTypeOnly: peerOpts.sameTypeOnly, minYear: peerOpts.minYear ? +peerOpts.minYear : null });
    const withPct = cmp.filter((c) => c.percentile !== null);
    const avgPct = withPct.length ? Math.round(withPct.reduce((x, c) => x + c.percentile, 0) / withPct.length) : null;
    const near = pool.filter((p) => p.mw && d.mw).map((p) => ({ ...p, ...peerMetrics(p), dist: Math.abs(Math.log(p.mw / d.mw)) })).sort((x, y) => x.dist - y.dist).slice(0, 8);
    body = `<div class="row small" style="align-items:center;flex-wrap:wrap">
        <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="peer-same" ${peerOpts.sameTypeOnly ? "checked" : ""} style="width:auto"> Same type only (${esc(d.type || "ROR")})</label>
        <label style="display:flex;gap:6px;align-items:center">Peers from year <select id="peer-year" style="width:auto"><option value="">any</option>${[2018, 2020, 2022, 2024, 2025, 2026].map((y) => `<option ${String(peerOpts.minYear) === String(y) ? "selected" : ""}>${y}</option>`).join("")}</select></label></div>
      ${avgPct !== null ? `<p>On average this project is <b>better than ${avgPct}%</b> of peers across ${withPct.length} comparable measures.</p>` : `<p class="muted small">Need at least 3 peers with data on a measure to rank it.</p>`}
      <div class="peer-grid">${cmp.filter((c) => c.n > 0).map((c) => `<div class="peer-dim"><div class="head"><span><b>${c.label}</b> <span class="muted">${c.n} peers${c.median !== null ? `, median ${f1(c.median)}${c.unit}` : ""}</span></span>${c.percentile !== null ? `<span class="pct ${c.percentile >= 60 ? "good" : c.percentile <= 35 ? "bad" : ""}">better than ${c.percentile}%</span>` : ""}</div>${peerStrip(c, d.name)}</div>`).join("")}</div>
      <h3>Closest peers by size</h3><div class="table-wrap"><table><thead><tr><th>Project</th><th class="num">MW</th><th>Type</th><th>District</th><th class="num">Cost/MW</th><th class="num">PLF</th><th>Year</th></tr></thead><tbody>
      ${near.map((p) => `<tr><td>${p.source && p.source !== "Library" ? `<a href="${esc(p.source)}" target="_blank" rel="noopener">${esc(p.name)}</a>` : esc(p.name)}</td><td class="num">${f1(p.mw)}</td><td>${esc(p.type || "—")}</td><td>${esc(p.district || "—")}</td><td class="num">${f1(p.costPerMW)}</td><td class="num">${p.plf ? f1(p.plf) + "%" : "—"}</td><td>${p.year || "—"}</td></tr>`).join("")}
      </tbody></table></div>${cmp.some((c) => c.n === 0) ? `<p class="small muted">No peer data yet for: ${cmp.filter((c) => c.n === 0).map((c) => c.label).join(", ")} — these fill in as you save analyses to the library.</p>` : ""}<p class="small muted">Older projects were built when costs were lower — use “Peers from year” for a like-for-like view.</p>`;
  } else if (resultTab === "evidence") {
    const ev = allEvidence();
    const research = project.docs.filter((x) => x.summary).map((x) => `<p class="small"><b>Web research summary:</b> ${esc(x.summary)}</p>`).join("");
    body = `${research}<p class="small muted">Signals found in your sources. Untick anything that is outdated or not about this project; ticked red signals lower the pillar score (high −8, medium −4, max −20 per pillar).</p>
      <ul class="evidence" style="list-style:none;padding:0">${ev.length ? ev.map((e) => `<li><label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" data-ev="${esc(e.key)}" ${e.confirmed ? "checked" : ""} style="width:auto;flex:none;margin-top:3px"><span><span class="pill ${e.kind}">${e.kind === "flag" ? "red flag" : "strength"}${e.severity === "high" ? " · high" : ""}</span> <b>${esc(e.label)}</b> · ${PILLAR_LABEL[e.pillar] || ""}<br>${esc(e.snippet)}<br><span class="src">${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.source)}</a>` : esc(e.source)}</span></span></label></li>`).join("") : `<li class="muted">No signals yet — add a prospectus, rating rationale or news link.</li>`}</ul>`;
  } else {
    body = `<ul>${a.assumptions.map((x) => `<li>${esc(x)}</li>`).join("")}
      <li>Energy haircut of ${s.energyHaircutPct}% on contract energy for outages and hydrology shortfall.</li>
      <li>Tariff escalation ${s.escalationPct}% of base rate a year for ${s.escalationCount} years; check the project's PPA.</li>
      <li>O&amp;M ${s.omPct}% of cost rising ${s.omEscalationPct}%/yr, insurance ${s.insurancePct}%; royalty Rs ${s.royaltyCapEarly}/kW + ${s.royaltyEnergyEarlyPct}% of revenue for ${s.royaltyStepYear} years, then Rs ${s.royaltyCapLate}/kW + ${s.royaltyEnergyLatePct}%.</li>
      <li>Income tax ${s.taxRatePct}% with ${s.taxHolidayFull} years full and ${s.taxHolidayHalf} years 50% holiday from COD — confirm eligibility for this project's dates.</li>
      <li>The project's own equity IRR spreads the equity over ${s.constructionYears} construction years. Your return instead has you paying the full price today.</li>
      <li>The plant passes to the state when the licence expires, with no terminal value.</li></ul>
      <p class="small">Change any of these in <a href="#" data-goto="method">Settings</a>.</p>`;
  }
  $("#results").innerHTML = body;
  if (resultTab === "returns") updateWhatIf();
}

const chartW = (max) => Math.max(340, Math.min(max, ($("#view-analyse .wrap:last-child")?.clientWidth || innerWidth) - (innerWidth < 700 ? 32 : 48)));
const uniqueSignals = () => new Set(allEvidence().map((e) => [e.kind, e.pillar, e.label].join("|"))).size;

// ------------------------------------------------------------------ financials
function noModelHtml(a, d) {
  const dv = a.derived, known = [["Installed capacity", d.mw ? `${f1(d.mw)} MW` : null, "mw"], ["Annual contract energy", d.energyGWh ? `${f1(d.energyGWh)} GWh` : null, "energyGWh"], ["Project cost", d.costCr ? `Rs ${f1(d.costCr)} cr` : null, "costCr"]];
  const lead = a.dataIssues?.length ? `<h2>These figures don't fit together</h2><ul>${a.dataIssues.map((x) => `<li>${esc(x)}</li>`).join("")}</ul><p class="note">Revenue, profit, IRR and DSCR are off until this is corrected, because they would be meaningless.</p>`
    : `<h2>Financials need three figures</h2><p class="note">Revenue, profit, IRR and DSCR appear once capacity, energy and cost are all in.</p>`;
  return `<section class="block">${lead}<dl class="facts one">${known.map(([l, v, f]) => `<div><dt>${l}</dt><dd>${v ?? "missing"} <button class="linkish" data-field="${f}">${v ? "Change" : "Add"}</button></dd></div>`).join("")}${dv.costPerMW ? `<div><dt>Cost per MW</dt><dd>Rs ${f1(dv.costPerMW)} cr</dd></div>` : ""}${dv.plf ? `<div><dt>Plant load factor</dt><dd>${f1(dv.plf)}%</dd></div>` : ""}</dl></section>`;
}
const YEAR_COLS = [["Year", "t"], ["Revenue", "revenue"], ["O&M, insurance", "om"], ["Royalty", "royalty"], ["EBITDA", "ebitda"], ["Depre-ciation", "dep"], ["Interest", "interest"], ["Tax", "tax"], ["Net profit", "profit"], ["Loan repaid", "principal"], ["Loan left", "balance"], ["DSCR", "dscr"], ["Cash to equity", "equityCF"], ["EPS, Rs", "eps"]];
const yearRows = (fin) => fin.rows.map((r) => ({ ...r, eps: (r.profit / fin.equity) * fin.face }));
function financialsHtml(a, d, s, fin) {
  const dv = a.derived, mw = Number(d.mw), y1 = fin.rows[0], e = fin.energy, blank = (k) => d[k] === undefined || d[k] === null || d[k] === "";
  const as = (k) => (blank(k) ? ` <button class="linkish assumed" data-field="${k}">assumed</button>` : "");
  const facts = (rows) => `<dl class="facts one">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
  const cr = (v, n = 1) => `Rs ${f1(v, n)} cr`;
  const dryRev = (e.dry * e.dryRate) / 10, wetRev = (e.wet * e.wetRate) / 10;
  const step = (l, how, v, c = "") => `<tr class="${c}"><td>${l}</td><td class="note">${how}</td><td class="num">${v < 0 ? "−" : ""}${f1(Math.abs(v), 1)}</td></tr>`;
  const rows = yearRows(fin), sum = (k) => rows.reduce((x, r) => x + r[k], 0);
  const cell = (r, k) => (k === "t" ? `<td>${r.t}</td>` : `<td class="num${(k === "dscr" && r.dscr !== null && r.dscr < 1) || (["profit", "equityCF", "eps"].includes(k) && r[k] < 0) ? " neg" : ""}">${r[k] === null ? "–" : (r[k] < 0 ? "−" : "") + f1(Math.abs(r[k]), k === "dscr" ? 2 : 1)}</td>`);
  return `<div class="three">
      <section class="block"><h2>Cost and funding</h2>${facts([["Project cost", cr(fin.cost)], ["Cost per MW", `Rs ${f1(dv.costPerMW)} cr`], ["Debt", `${cr(fin.debt)} (${f1((fin.debt / fin.cost) * 100, 0)}%)${as("debtPct")}`], ["Equity", `${cr(fin.equity)} (${f1((fin.equity / fin.cost) * 100, 0)}%)`], ["Interest rate", `${f1(fin.ratePct, 2)}%${as("interestPct")}`], ["Loan tenor", `${f1(fin.tenor, 0)} years${as("tenorYrs")}`], ["Yearly loan payment", cr(y1.ds)]])}</section>
      <section class="block"><h2>Earnings, year 1</h2>${facts([["Revenue", cr(fin.rev1)], ["Revenue per MW", `Rs ${f1(fin.rev1 / mw, 2)} cr`], ["Revenue ÷ cost", `${f1((fin.rev1 / fin.cost) * 100)}%`], ["EBITDA", `${cr(fin.ebitda1)} (${f1(fin.ebitdaMargin1, 0)}%)`], ["Net profit", cr(y1.profit)], ["Earnings per share", `Rs ${f1(rows[0].eps)}`], ["Plant load factor", `${f1(dv.plf)}%`]])}</section>
      <section class="block"><h2>Returns and cover</h2>${facts([["Equity IRR", `${f1(fin.equityIRR)}%`], ["Your IRR", `${f1(fin.investorIRR)}% at Rs ${f1(Number(d.entryPrice) || fin.face, 0)}${as("entryPrice")}`], ["Project IRR", `${f1(fin.projectIRR)}%`], ["Lowest DSCR", `${f1(fin.minDSCR, 2)}x`], ["Average DSCR", `${f1(fin.avgDSCR, 2)}x`], ["Equity payback", fin.payback === null ? "not within the licence" : `${f1(fin.payback)} years from COD`], ["Years modelled", `${fin.years}`]])}
        ${d.claimedEquityIRR ? `<p class="note">The developer claims an equity IRR of ${f1(d.claimedEquityIRR)}%.</p>` : ""}</section></div>
    <section class="block"><h2>How year 1 is worked out</h2><p class="note">Rs crore. Contract energy of ${f1(e.contract)} GWh less a ${f1(s.energyHaircutPct, 0)}% allowance for outages${blank("dryGWh") ? `; the dry share is assumed at ${f1(s.defaultDryShare, 0)}%` : ""}.</p>
      <table class="steps"><tbody>
      ${step("Dry-season energy", `${f1(e.dry)} GWh at Rs ${f1(e.dryRate, 2)}`, dryRev)}${step("Wet-season energy", `${f1(e.wet)} GWh at Rs ${f1(e.wetRate, 2)}`, wetRev)}${e.premiumCr ? step("Peak-hour premium", `${f1(d.peakingHours)} hours a day in the dry season`, e.premiumCr) : ""}
      ${step("Revenue", "", y1.revenue, "sum")}${step("Operation and maintenance", `${f1(s.omPct, 2)}% of cost`, -fin.om1)}${step("Insurance", `${f1(s.insurancePct, 2)}% of cost`, -fin.insurance)}${step("Royalty", `Rs ${f1(s.royaltyCapEarly, 0)} per kW and ${f1(s.royaltyEnergyEarlyPct, 0)}% of revenue`, -y1.royalty)}
      ${step("EBITDA", "", y1.ebitda, "sum")}${step("Depreciation", `cost over ${fin.years} years`, -y1.dep)}${step("Interest", `${f1(fin.ratePct, 2)}% on ${cr(fin.debt)}`, -y1.interest)}${step("Tax", s.taxHolidayFull ? `none for the first ${s.taxHolidayFull} years` : `${s.taxRatePct}%`, -y1.tax)}
      ${step("Net profit", "", y1.profit, "sum")}${step("Add back depreciation", "no cash leaves", y1.dep)}${step("Loan repaid", "", -y1.principal)}${step("Cash left for shareholders", "", y1.equityCF, "sum")}
      </tbody></table></section>
    <section class="block"><h2>Cash each year</h2><p class="note legend"><i style="background:var(--blue)"></i> To the bank <i style="background:var(--water)"></i> To shareholders <i style="background:var(--red)"></i> Shortfall. Rs crore, by year from COD${fin.elapsed >= 1 ? "; faded years have passed" : ""}.</p>${cashChart(fin.rows, fin.elapsed, chartW(1192))}</section>
    <section class="block"><div class="head-row"><h2>Year by year</h2><button class="btn small" id="btn-years-csv">Download for Excel</button></div><p class="note">Rs crore, from COD${fin.elapsed >= 1 ? `; about ${f1(fin.elapsed)} years have passed` : ""}.</p>
      <div class="table-wrap"><table class="years"><thead><tr>${YEAR_COLS.map(([l], i) => `<th class="${i ? "num" : ""}">${esc(l).replace("Depre-ciation", "Depre&shy;ciation")}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${YEAR_COLS.map(([, k]) => cell(r, k)).join("")}</tr>`).join("")}</tbody>
      <tfoot><tr>${YEAR_COLS.map(([, k]) => (k === "t" ? "<td>Total</td>" : `<td class="num">${["dscr", "balance", "eps"].includes(k) ? "" : f1(sum(k), 0)}</td>`)).join("")}</tr></tfoot></table></div>
      <p class="note">Modelled, not audited: tariffs rise ${f1(s.escalationPct, 0)}% of the base rate ${s.escalationCount} times. The Assumptions tab lists every input used.</p></section>`;
}
function downloadYears() {
  const { a, d } = lastAnalysis, q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [YEAR_COLS.map(([l]) => q(l.replace("Depre-ciation", "Depreciation"))).join(","), ...yearRows(a.fin).map((r) => YEAR_COLS.map(([, k]) => (r[k] === null ? "" : Math.round(r[k] * 100) / 100)).join(","))].join("\r\n");
  download(`${(d.name || "project").replace(/[^\w .-]+/g, "").trim()} financials.csv`, "\ufeff" + csv, "text/csv");
}

function renderRecent() {
  const el = $("#recent");
  const list = allRecords();
  if (!isEmpty() || !list.length) { el.innerHTML = ""; return; }
  el.innerHTML = `<h3>Or open a saved analysis</h3><ul class="gaps">${list.slice(0, 6).map((r) => `<li><button type="button" data-open="${r.id}"><b>${esc(r.data?.name || r.data?.company || "Untitled")}</b><span class="note">${r.data?.mw ? `${f1(r.data.mw)} MW, ` : ""}score ${analyseRecord(r).composite ?? "–"}</span></button></li>`).join("")}</ul>`;
}

// what-if sliders: [key, label, min, max, step, text]
const WI = [
  ["price", "Price per share", 50, 500, 5, (v) => `Rs ${v}`],
  ["energy", "Energy", -30, 10, 1, (v) => (v ? `${v > 0 ? "+" : "−"}${Math.abs(v)}%` : "as contracted")],
  ["cost", "Project cost", -10, 40, 1, (v) => (v ? `${v > 0 ? "+" : "−"}${Math.abs(v)}%` : "as reported")],
  ["interest", "Interest rate", -2, 5, 0.25, null],
  ["delay", "COD delay", 0, 4, 1, (v) => (v ? `${v} year${v > 1 ? "s" : ""}` : "none")],
];
const wiStart = (d, fin) => ({ price: Number(d.entryPrice) || fin.face, energy: 0, cost: 0, interest: 0, delay: 0 });
function wiText(k, v, d) { return k === "interest" ? `${f1((Number(d.interestPct) || settings.defaultInterestPct) + v, 2)}%` : WI.find((x) => x[0] === k)[5](v); }
function whatIfHtml(d, fin) {
  whatIf = whatIf?.id === project.id ? whatIf : { id: project.id, ...wiStart(d, fin) };
  return `<div class="wi">${WI.filter(([k]) => d.stage !== "operating" || !["cost", "delay"].includes(k)).map(([k, l, lo, hi, st]) => `<label><span>${l}</span><output id="wo-${k}">${wiText(k, whatIf[k], d)}</output><input type="range" data-wi="${k}" min="${lo}" max="${Math.max(hi, k === "price" ? whatIf.price * 2 : hi)}" step="${st}" value="${whatIf[k]}"></label>`).join("")}</div><div id="wi-out" aria-live="polite"></div><button class="btn small" id="wi-reset">Reset sliders</button>`;
}
function updateWhatIf() {
  const el = $("#wi-out"); if (!el) return;
  const { a, d } = lastAnalysis, s = a.settings, w = whatIf;
  const m = model(d, s, { energyAdd: w.energy / 100, costAdd: w.cost / 100, interestAdd: w.interest, delayYears: w.delay, entryMult: w.price / a.fin.face });
  const base = a.fin.investorIRR, ok = m.investorIRR !== null && m.investorIRR >= s.targetReturnPct;
  el.innerHTML = `<div class="wi-main ${ok ? "good" : "critical"}"><b>${f1(m.investorIRR)}%</b><span>your return a year, ${ok ? "above" : "below"} your ${s.targetReturnPct}% target<br><span class="note">${f1(base)}% before any change</span></span></div>
    <dl class="wi-sub"><div><dt>Lowest DSCR</dt><dd class="${m.minDSCR < 1 ? "low" : ""}">${f1(m.minDSCR, 2)}x</dd></div><div><dt>Pay no more than</dt><dd>Rs ${f1(m.priceFor(s.targetReturnPct), 0)}</dd></div><div><dt>Equity payback from COD</dt><dd>${m.payback === null ? "never" : f1(m.payback) + " yrs"}</dd></div></dl>`;
}
function goToField(id) {
  const f = FIELD_MAP[id]; if (!f) return;
  openSections.add(f.section); resultTab = "data"; renderForm(); renderResults();
  const el = $(`#f-${id}`); el?.scrollIntoView({ block: "center" }); el?.focus();
}

// ------------------------------------------------------------------ library
function libraryRecord() {
  const { a, d } = lastAnalysis;
  return {
    id: project.id, savedAt: new Date().toISOString(), data: d, manual: project.manual, evidenceState: project.evidenceState,
    docs: project.docs.map((x) => ({ ...x })),
    summary: { score: a.composite, verdict: a.verdict.label, tone: a.verdict.tone, equityIRR: a.fin?.equityIRR ?? null, costPerMW: a.derived.costPerMW, plf: a.derived.plf },
  };
}
async function saveToLibrary() {
  const rec = libraryRecord();
  library = [rec, ...library.filter((r) => r.id !== rec.id)];
  if (!save("ha.library", library)) return toast("Browser storage is full. Export the library and remove old entries.");
  if (!teamKey) return toast("Saved in this browser only. Add the team key in Settings to share it.", 5000);
  toast("Saved. Sharing…");
  await syncShared();
  if (synced[rec.id] === rec.savedAt) toast("Saved and shared.");
}

// ------------------------------------------------------------------ shared library
// Everyone with the link reads the shared projects; a browser holding the team key also uploads what it saves.
let synced = load("ha.synced", {}); // record id -> savedAt last uploaded from this browser
let shareState = "idle", shareError = "", syncing = null;
const newer = (a, b) => (Date.parse(a.savedAt || 0) || 0) > (Date.parse(b.savedAt || 0) || 0);
// one entry per project: your own copy, unless someone has shared a newer one
function allRecords() {
  const shared = new Map(teamItems.map((t) => [t.id, t]));
  const mine = library.map((r) => { const t = shared.get(r.id); shared.delete(r.id); return t && newer(t, r) ? t : r; });
  return [...mine, ...shared.values()];
}
const toShare = () => library.filter((r) => r.data && /^[a-z0-9-]{6,64}$/i.test(r.id) && synced[r.id] !== r.savedAt && !teamItems.some((t) => t.id === r.id && !newer(r, t)));
async function loadShared() {
  if (!backendInfo.shared) return;
  shareState = "loading"; refreshLibraryViews();
  try {
    teamItems = ((await apiGet({ action: "shared" })).items || []).filter((x) => x.id && x.data).map((x) => ({ ...x, team: true }));
    shareState = "ready"; shareError = "";
  } catch (e) { shareState = "error"; shareError = e.message; }
  refreshLibraryViews();
}
function syncShared() {
  syncing = (syncing || Promise.resolve()).then(async () => {
    if (!teamKey || !backendInfo.shared || shareState !== "ready") return;
    for (const r of toShare()) {
      try {
        await apiPost({ action: "library", op: "save", key: teamKey, record: r });
        synced[r.id] = r.savedAt; save("ha.synced", synced);
        teamItems = [{ ...r, team: true }, ...teamItems.filter((t) => t.id !== r.id)]; shareError = "";
        refreshLibraryViews();
      } catch (e) { shareError = e.message; toast(e.message, 5000); refreshLibraryViews(); return; }
    }
  });
  return syncing;
}
async function deleteRecord(id) {
  const shared = teamItems.some((t) => t.id === id);
  if (!confirm(shared && teamKey ? "Delete this project for everyone?" : "Delete this saved analysis from this browser?")) return;
  if (shared && teamKey) {
    try { await apiPost({ action: "library", op: "delete", key: teamKey, id }); teamItems = teamItems.filter((t) => t.id !== id); } catch (e) { return toast(e.message, 5000); }
  }
  library = library.filter((r) => r.id !== id); save("ha.library", library);
  delete synced[id]; save("ha.synced", synced); selected.delete(id);
  renderLibrary();
}
function refreshLibraryViews() {
  if ($("#view-library").classList.contains("active")) renderLibrary();
  renderRecent(); openFromLink();
}
function shareStatus() {
  if (!backendInfo.ok) return backendUrl ? "Connecting to the shared library…" : "";
  if (shareState === "loading") return "Loading shared projects…";
  if (shareError) return `Sharing problem: ${esc(shareError)}`;
  const n = teamItems.length, wait = toShare().length;
  const seen = n ? `${n} project${n > 1 ? "s are" : " is"} visible to anyone with the link.` : "No projects are shared yet.";
  if (!wait) return seen;
  return teamKey ? `${seen} Sharing ${wait} more…` : library.length ? `${seen} ${wait} in this browser ${wait > 1 ? "are" : "is"} not shared: <button class="linkish" data-goto-settings>add the team key</button> to share ${wait > 1 ? "them" : "it"}.` : seen;
}
// links: #library opens the library, #project=<id> opens one project
let linkDone = false;
function openFromLink() {
  if (linkDone) return;
  const m = location.hash.match(/^#project=([a-z0-9-]{6,64})$/i);
  if (location.hash === "#library") { linkDone = true; return switchView("library"); }
  if (!m) { linkDone = true; return; }
  const rec = allRecords().find((r) => r.id === m[1]);
  if (rec) { linkDone = true; openRecord(rec); }
  else if (["ready", "error"].includes(shareState)) { linkDone = true; toast("That project is not in the shared library.", 5000); switchView("library"); }
}
async function copyLibraryLink() {
  const link = `${location.origin}${location.pathname}#library`;
  try { await navigator.clipboard.writeText(link); toast("Library link copied."); } catch { toast(link, 8000); }
}
function openRecord(rec) {
  project = dropDuplicateDocs({ id: rec.id, manual: rec.manual || {}, docs: rec.docs || [], evidenceState: rec.evidenceState || {} });
  resultTab = "overview"; whatIf = null;
  docText.clear(); pdfBytes.clear();
  persistDraft(); switchView("analyse"); afterSourcesChange();
  refreshIpo();
}
const selected = new Set();
function renderLibrary() {
  const rows = allRecords();
  $("#share-status").innerHTML = shareStatus();
  if (!rows.length) { $("#library-table").innerHTML = `<p class="muted">${shareState === "loading" || (backendUrl && !backendInfo.ok) ? "" : "Nothing saved yet. Analyse a project and press “Save to library”."}</p>`; $("#compare-card").hidden = true; return; }
  const scored = rows.map((r) => ({ r, a: analyseRecord(r) }));
  $("#library-table").innerHTML = `<div class="table-wrap"><table><thead><tr><th></th><th>Project</th><th class="num">MW</th><th>Type</th><th>District</th><th>Score</th><th>Verdict</th><th class="num">Cost per MW</th><th class="num">Load factor</th><th class="num">Equity IRR</th><th class="num">Pay up to</th><th>IPO</th><th>Saved</th><th></th></tr></thead><tbody>
    ${scored.sort((x, y) => (y.a.composite ?? -1) - (x.a.composite ?? -1)).map(({ r, a }) => `<tr><td><input type="checkbox" data-sel="${r.id}" ${selected.has(r.id) ? "checked" : ""} style="width:auto" aria-label="Select for comparison"></td>
      <td><button class="linkish" data-open="${r.id}">${esc(r.data?.name || r.data?.company || "Untitled")}</button>${library.length && teamItems.some((t) => t.id === r.id) ? ` <span class="pill">shared</span>` : ""}</td><td class="num">${f1(r.data?.mw)}</td><td>${esc(r.data?.type || "")}</td><td>${esc(r.data?.district || "")}</td>
      <td><span class="mini"><b>${a.composite ?? "–"}</b><span><i class="${a.verdict.tone}" style="width:${a.composite ?? 0}%"></i></span></span></td><td><span class="verdict ${a.verdict.tone}" style="font-size:.86rem;white-space:nowrap" title="${esc(a.verdict.label)}">${esc(a.verdict.label.replace(/ — .*| \(.*/, "") + (a.verdict.code === "strong" ? ", strong" : ""))}</span></td>
      <td class="num">${f1(a.derived.costPerMW)}</td><td class="num">${a.derived.plf ? f1(a.derived.plf) + "%" : "—"}</td><td class="num">${a.fin ? f1(a.fin.equityIRR) + "%" : "—"}</td><td class="num">${a.fin ? "Rs " + f1(a.fin.priceFor(settings.targetReturnPct), 0) : "—"}</td><td class="small">${{ listed: "Listed", not_yet: "Not applied" }[r.data?.ipoStatus] || (r.data?.ipoStage === "approved" ? "Approved" : r.data?.ipoStage ? `Stage ${r.data.ipoStage}` : "—")}</td>
      <td class="small" style="white-space:nowrap">${r.savedAt ? new Date(r.savedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : ""}</td><td>${teamKey || library.some((l) => l.id === r.id) ? `<button class="btn small" data-del="${r.id}" aria-label="Delete">✕</button>` : ""}</td></tr>`).join("")}
  </tbody></table></div><p class="small muted">Scores use the current settings. “Pay up to” is the highest share price that still earns ${settings.targetReturnPct}% a year from modelled dividends.</p>`;
  renderCompare(rows);
}
function renderCompare(rows) {
  const pick = rows.filter((r) => selected.has(r.id)).slice(0, 4);
  $("#compare-card").hidden = pick.length < 2;
  if (pick.length < 2) return;
  const as = pick.map((r) => ({ r, a: analyseRecord(r) }));
  const line = (label, fn) => `<tr><th>${label}</th>${as.map(fn).join("")}</tr>`;
  const best = (vals, hi = true) => { const v = vals.filter((x) => x !== null && isFinite(x)); return v.length ? (hi ? Math.max(...v) : Math.min(...v)) : null; };
  const cell = (v, b, fmt) => `<td style="${v !== null && v === b ? "font-weight:700;color:var(--good)" : ""}">${fmt(v)}</td>`;
  const metricRow = (label, get, hi, fmt) => { const vals = as.map(get); const b = hi === null ? NaN : best(vals, hi); return `<tr><th>${label}</th>${vals.map((v) => cell(v, b, fmt)).join("")}</tr>`; };
  $("#compare").innerHTML = `<div class="table-wrap"><table><thead><tr><th></th>${as.map(({ r }) => `<th>${esc(r.data?.name || "Untitled")}</th>`).join("")}</tr></thead><tbody>
    ${metricRow("Score", (x) => x.a.composite, true, (v) => (v ?? "—"))}
    ${line("Verdict", (x) => `<td><span class="verdict ${x.a.verdict.tone}" style="font-size:.76rem;padding:2px 8px">${esc(x.a.verdict.label)}</span></td>`)}
    ${PILLARS.map((p) => metricRow(p.label, (x) => x.a.pillars.find((q) => q.id === p.id).score, true, (v) => (v ?? "—"))).join("")}
    ${metricRow("Capacity (MW)", (x) => x.r.data?.mw ?? null, null, f1)}
    ${metricRow("Cost per MW (cr)", (x) => x.a.derived.costPerMW, false, f1)}
    ${metricRow("PLF %", (x) => x.a.derived.plf, true, f1)}
    ${metricRow("Dry share %", (x) => x.a.derived.dryShare, true, f1)}
    ${metricRow("Equity IRR %", (x) => x.a.fin?.equityIRR ?? null, true, f1)}
    ${metricRow(`Pay up to, for ${settings.targetReturnPct}% (Rs)`, (x) => (x.a.fin ? Math.round(x.a.fin.priceFor(settings.targetReturnPct)) : null), true, (v) => f1(v, 0))}
    ${metricRow("Min DSCR", (x) => x.a.fin?.minDSCR ?? null, true, (v) => f1(v, 2))}
    ${line("Top red flags", (x) => `<td class="small">${x.a.knockouts.map((k) => `<div style="color:var(--crit)">KO: ${esc(k)}</div>`).join("")}${x.a.redFlags.slice(0, 3).map((f) => `<div>• ${esc(f.label)}</div>`).join("") || "—"}</td>`)}
    ${line("Top strengths", (x) => `<td class="small">${x.a.strengths.slice(0, 3).map((f) => `<div>• ${esc(f.label)}</div>`).join("") || "—"}</td>`)}
  </tbody></table></div><p class="small muted">Best value in each row is in green.</p>`;
}

// ------------------------------------------------------------------ peers view
const PEER_COLS = ["name", "mw", "type", "district", "costCr", "energyGWh", "dryGWh", "debtPct", "year", "source"];
function renderPeers() {
  const rows = [...SEED_PEERS.map((p) => ({ ...p, origin: "Published" })), ...customPeers.map((p, i) => ({ ...p, origin: p.fromResearch ? "Web research" : "Added", idx: i })), ...libraryPeers(null).map((p) => ({ ...p, origin: "Library" }))];
  $("#peer-table").innerHTML = `<div class="table-wrap"><table><thead><tr><th>Project</th><th class="num">MW</th><th>Type</th><th>District</th><th class="num">Cost (cr)</th><th class="num">Cost/MW</th><th class="num">Energy GWh</th><th class="num">PLF</th><th class="num">Dry %</th><th class="num">Debt %</th><th>Year</th><th>Origin</th><th></th></tr></thead><tbody>
  ${rows.map((p) => { const m = peerMetrics(p); return `<tr><td>${p.source && p.source !== "Library" ? `<a href="${esc(p.source)}" target="_blank" rel="noopener">${esc(p.name)}</a>` : esc(p.name)}${p.note ? `<div class="small muted">${esc(p.note)}</div>` : ""}</td><td class="num">${f1(p.mw)}</td><td>${esc(p.type || "—")}</td><td>${esc(p.district || "—")}</td><td class="num">${f1(p.costCr, 0)}</td><td class="num">${f1(m.costPerMW)}</td><td class="num">${f1(p.energyGWh)}</td><td class="num">${m.plf ? f1(m.plf) + "%" : "—"}</td><td class="num">${m.dryShare ? f1(m.dryShare) + "%" : "—"}</td><td class="num">${f1(p.debtPct)}</td><td>${p.year || "—"}</td><td class="small">${p.origin}</td><td>${p.idx !== undefined ? `<button class="btn small" data-pdel="${p.idx}" aria-label="Remove peer">✕</button>` : ""}</td></tr>`; }).join("")}
  </tbody></table></div>`;
}
function csvParse(text) {
  const lines = text.trim().split(/\r?\n/); const head = lines.shift().split(",").map((h) => h.trim());
  return lines.map((l) => { const cells = l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"')); const o = {}; head.forEach((h, i) => { const v = (cells[i] || "").trim(); o[h] = v === "" ? undefined : isFinite(v) && !["name", "district", "type", "source", "note"].includes(h) ? Number(v) : v; }); return o; }).filter((o) => o.name && o.mw);
}

// ------------------------------------------------------------------ method & settings
function renderMethod() {
  const s = settings;
  const num = (key, label, step = "any") => `<div class="setting"><label for="s-${key}">${label}</label><input type="number" step="${step}" id="s-${key}" data-set="${key}" value="${s[key]}"></div>`;
  const ko = { noPPA: "No signed PPA", takeAndPay: "Take-and-pay PPA", rcodPassed: "RCOD passed, not operating", minDSCRBelow1: "Minimum DSCR below 1.0x", licenceExpired: "Generation licence expired", defaultRating: "Rating at C / D (default)" };
  $("#method").innerHTML = `<div class="method-grid">
    <article class="card"><h2>How the score works</h2>
      <p class="small">Each project is scored 0–100 on seven pillars. Every pillar is built from measurable indicators (cost per MW, load factor, DSCR, PPA modality, promoter MW, district hazard, entry price…) mapped onto a 0–100 curve calibrated to Nepali hydropower. Red-flag signals found in your documents subtract up to 20 points from their pillar. The overall score is the weighted average of the pillars that have data, minus a red-flag drag (${s.flagDragHigh} points per serious flag scoring 20 or less, ${s.flagDragMedium} per other red flag, capped at ${s.flagDragCap}) so that serious risks are not averaged away by strong pillars elsewhere.</p>
      <p class="small"><b>Benchmark:</b> a project is <b>investable at ${s.investableCutoff}+</b> and <b>strong at ${s.strongCutoff}+</b>; ${s.conditionalCutoff}–${s.investableCutoff - 1} is conditional (needs mitigants or price protection); below ${s.conditionalCutoff} is not investable. A ${s.investableCutoff} roughly corresponds to a take-or-pay project at about 21 crore/MW, ~60% load factor, DSCR ~1.3x and equity IRR ~13–14% with an experienced promoter.</p>
      <p class="small"><b>Knock-outs</b> override the score: any one makes a project not investable. The verdict is also marked provisional when fewer than ${s.minCompleteness}% of key inputs are known.</p>
      <p class="small"><b>Red flag</b> = indicator scoring 35 or less · <b>Watch</b> = 36–59 · <b>Strength</b> = 75 or more.</p>
    </article>
    <article class="card"><h2>Verdict bands</h2>${num("investableCutoff", "Investable from")}${num("strongCutoff", "Strong from")}${num("conditionalCutoff", "Conditional from")}${num("minCompleteness", "Minimum data completeness %")}${num("targetReturnPct", "Return you want, % a year")}
      <h3>Knock-outs</h3>${Object.entries(ko).map(([k, l]) => `<div class="setting check"><input type="checkbox" id="ko-${k}" data-ko="${k}" ${s.knockouts[k] ? "checked" : ""}><label for="ko-${k}">${l}</label></div>`).join("")}</article>
    <article class="card"><h2>Pillar weights (%)</h2>${PILLARS.map((p) => `<div class="setting"><label for="w-${p.id}">${p.label}<div class="muted small">${p.blurb}</div></label><input type="number" id="w-${p.id}" data-weight="${p.id}" value="${s.pillarWeights[p.id]}"></div>`).join("")}
      <p class="small muted">Total: ${Object.values(s.pillarWeights).reduce((a, b) => a + Number(b), 0)} (weights are normalised, so they need not add to 100).</p></article>
    <article class="card"><h2>Tariff &amp; model assumptions</h2>
      ${num("dryRate", "Dry tariff Rs/kWh (if not stated)")}${num("wetRate", "Wet tariff Rs/kWh (if not stated)")}${num("escalationPct", "Tariff escalation % of base")}${num("escalationCount", "Number of escalations", 1)}
      ${num("energyHaircutPct", "Energy haircut %")}${num("defaultDryShare", "Dry share if unknown %")}${num("omPct", "O&M % of cost")}${num("omEscalationPct", "O&M escalation %/yr")}${num("insurancePct", "Insurance % of cost")}
      ${num("taxRatePct", "Income tax %")}${num("taxHolidayFull", "Full tax holiday (yrs)", 1)}${num("taxHolidayHalf", "50% tax holiday (yrs)", 1)}
      ${num("royaltyCapEarly", "Capacity royalty Rs/kW (early)")}${num("royaltyEnergyEarlyPct", "Energy royalty % (early)")}${num("royaltyStepYear", "Royalty step-up after year", 1)}${num("royaltyCapLate", "Capacity royalty Rs/kW (later)")}${num("royaltyEnergyLatePct", "Energy royalty % (later)")}
      ${num("dryDays", "Dry-season days (peak premium)", 1)}${num("minDrySharePct", "Minimum dry-energy share %")}${num("dryShareGoodPct", "Dry share counted as a strength above %")}${num("constructionYears", "Construction years (equity phasing)", 1)}${num("flagDragHigh", "Drag per serious red flag")}${num("flagDragMedium", "Drag per other red flag")}${num("flagDragCap", "Maximum red-flag drag")}
      ${num("defaultDebtPct", "Debt % if unknown")}${num("defaultInterestPct", "Interest % if unknown")}${num("defaultTenorYrs", "Loan tenor if unknown (yrs)", 1)}${num("licenceTermYrs", "Generation licence term (yrs)", 1)}${num("modelYearsCap", "Max model years", 1)}${num("lockInYears", "Promoter lock-in after IPO (yrs)", 1)}${num("faceValue", "Face value Rs")}</article>
    <article class="card"><h2>Geographic risk lists</h2><p class="small muted">Comma-separated district names. Edit as new events happen.</p>
      ${[["highHazard", "Recent flood / GLOF damage to hydropower"], ["mountain", "Mountain districts (moderate hazard)"], ["remote", "Remote / logistics-constrained"]].map(([k, l]) => `<label class="small" for="g-${k}"><b>${l}</b></label><textarea id="g-${k}" data-geo="${k}" rows="3">${esc(s.geo[k].join(", "))}</textarea>`).join("")}</article>
    <article class="card"><h2>Scoring curves</h2><p class="small muted">Value → score points used for the main indicators (between points the score is interpolated).</p><div class="table-wrap"><table><tbody>
      ${[["Cost/MW ROR (cr)", CURVES.costPerMW.ROR], ["Cost/MW PROR (cr)", CURVES.costPerMW.PROR], ["Plant load factor %", CURVES.plf], ["Dry share ROR %", CURVES.dryShare.ROR], ["Debt %", CURVES.debtPct], ["Min DSCR", CURVES.minDSCR], ["Equity IRR %", CURVES.equityIRR], ["Payback yrs", CURVES.payback], ["Promoter operating MW", CURVES.promoterMW], ["Size MW", CURVES.sizeMW], ["Entry price ÷ face value", CURVES.entryPremium]].map(([l, c]) => `<tr><th style="text-transform:none">${l}</th><td class="small">${c.map(([x, y]) => `${x}→${y}`).join(" · ")}</td></tr>`).join("")}
      <tr><th style="text-transform:none">IPO progress (SEBON stage)</th><td class="small">${IPO_STAGES.map((x) => `${esc(x[1])} → ${x[2]}${x[3] !== null ? ` (~${x[3]} yr to IPO)` : ""}`).join(" · ")}. Stage 1–3 pending over ${IPO_STALE_MONTHS} months: −15.</td></tr>
    </tbody></table></div></article>
    <article class="card"><h2>Policy context (as of ${POLICY_AS_OF})</h2>${POLICY_NOTES.map((n) => `<p class="small"><b>${n.title}.</b> ${esc(n.text)} <a href="${n.source}" target="_blank" rel="noopener">Source</a></p>`).join("")}</article>
    <article class="card"><h2>Data sources &amp; team</h2>
      <p class="small"><b>Upload</b> (works without the backend): prospectus, DPR/project report, ICRA Nepal or CARE Ratings Nepal rating rationale, annual reports. <b>Fetch:</b> the project website (documents found there are listed to pull in one click), report links, news. <b>Web research (AI):</b> searches the internet for PPA, RCOD, rating, promoter track record, floods and disputes, and suggests peer projects. Scanned PDFs can be read with OCR.</p>
      <div class="setting" style="grid-template-columns:1fr"><label for="backend-url"><b>Backend URL</b> (Google Apps Script web app, ends in /exec)</label><input type="url" id="backend-url" value="${esc(backendUrl)}" placeholder="https://script.google.com/macros/s/…/exec"></div>
      <p class="small muted">Status: ${backendUrl ? (backendInfo.ok ? `connected · AI ${backendInfo.ai ? "on" : "off"} · team library ${backendInfo.team ? "on" : "off"}` : "not reachable") : "not connected"}. Setup takes about 5 minutes — see <a href="https://github.com/grgsuman23/project-analyzer#backend-setup-google-apps-script" target="_blank" rel="noopener">the guide</a>.</p>
      <div class="setting"><label for="team-key">Team key (shared library)</label><input type="password" id="team-key" value="${esc(teamKey)}" placeholder="from your admin"></div>
      <p class="small muted">Anyone with the link can view the shared library. The key lets this browser add, update and delete projects; it is stored only here.</p></article>
  </div>`;
}

// ------------------------------------------------------------------ navigation & events
function switchView(v) {
  $$(".tabs button").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
  $$(".view").forEach((s) => s.classList.toggle("active", s.id === `view-${v}`));
  if (v === "library") renderLibrary();
  if (v === "peers") renderPeers();
  if (v === "method") renderMethod();
  if (v === "analyse") recompute();
  scrollTo({ top: 0 });
}

function bind() {
  installTooltip();
  $$(".tabs button").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));
  $("#data-form").addEventListener("change", onFormInput);
  $("#data-form").addEventListener("input", debounce(onFormInput, 350));
  $("#data-form").addEventListener("click", (e) => { const r = e.target.closest("[data-restore]"); if (r) { delete project.manual[r.dataset.restore]; afterSourcesChange(); } });
  const drop = $("#drop");
  $("#file-input").addEventListener("change", (e) => { handleFiles([...e.target.files]); e.target.value = ""; });
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => handleFiles([...e.dataTransfer.files]));
  $("#btn-fetch").addEventListener("click", () => { const u = $("#url-input").value.trim(); if (u) { fetchUrl(u); $("#url-input").value = ""; } });
  $("#url-input").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#btn-fetch").click(); });
  $("#btn-paste").addEventListener("click", () => { const t = $("#paste-input").value.trim(); if (!t) return; const doc = { id: uid(), name: `Pasted text ${project.docs.filter((d) => d.kind === "text").length + 1}`, kind: "text" }; project.docs.push(doc); addDocFromText(doc, t); $("#paste-input").value = ""; afterSourcesChange(); });
  $("#btn-research").addEventListener("click", research);
  $("#btn-ratings").addEventListener("click", async () => { await lookupRatings(); await autoLookups(); });
  $("#btn-group").addEventListener("click", lookupGroup);
  $("#btn-ipo").addEventListener("click", lookupIpo);
  $("#btn-reread").addEventListener("click", rereadAll);
  $("#source-list").addEventListener("click", (e) => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.dataset.reread) rereadDoc(t.dataset.reread);
    if (t.dataset.remove) { project.docs = project.docs.filter((d) => d.id !== t.dataset.remove); docText.delete(t.dataset.remove); afterSourcesChange(); }
    if (t.dataset.fetch) fetchUrl(t.dataset.fetch);
    if (t.dataset.ocr) runOcr(t.dataset.ocr);
    if (t.dataset.ai) aiRead(t.dataset.ai);
  });
  $("#view-analyse").addEventListener("click", (e) => {
    const t = e.target.closest("[data-rtab]"); if (t) { resultTab = t.dataset.rtab; renderResults(); if (scrollY > $(".mast").offsetHeight) scrollTo({ top: $("#project-tabs").offsetTop - 60 }); return; }
    const g = e.target.closest("[data-goto]"); if (g) { e.preventDefault(); return switchView(g.dataset.goto); }
    const f = e.target.closest("[data-field]"); if (f) return goToField(f.dataset.field);
    const o = e.target.closest("#recent [data-open]"); if (o) return openRecord(allRecords().find((r) => r.id === o.dataset.open));
    if (e.target.id === "btn-years-csv") return downloadYears();
    if (e.target.id === "wi-reset") { whatIf = null; renderResults(); }
  });
  $("#results").addEventListener("input", (e) => {
    const k = e.target.dataset.wi; if (!k) return;
    whatIf[k] = Number(e.target.value); $(`#wo-${k}`).textContent = wiText(k, whatIf[k], lastAnalysis.d); updateWhatIf();
  });
  $("#data-form").addEventListener("toggle", (e) => { const k = e.target.dataset?.sec; if (k) openSections[e.target.open ? "add" : "delete"](k); }, true);
  let lastW = innerWidth;
  addEventListener("resize", debounce(() => { if (innerWidth !== lastW) { lastW = innerWidth; if (resultTab !== "data") renderResults(); } }, 200));
  $("#results").addEventListener("change", (e) => {
    if (e.target.dataset.ev) { project.evidenceState[e.target.dataset.ev] = e.target.checked; persistDraft(); recompute(); }
    if (e.target.id === "peer-same") { peerOpts.sameTypeOnly = e.target.checked; renderResults(); }
    if (e.target.id === "peer-year") { peerOpts.minYear = e.target.value; renderResults(); }
  });
  $("#btn-new").addEventListener("click", () => { if (project.docs.length || Object.keys(project.manual).length) if (!confirm("Start a new analysis? Unsaved changes to the current one will be lost.")) return; project = blankProject(); whatIf = null; resultTab = "data"; docText.clear(); pdfBytes.clear(); afterSourcesChange(); });
  $("#btn-save").addEventListener("click", saveToLibrary);
  $("#btn-snapshot-png").addEventListener("click", async () => {
    const d = effectiveData();
    try { toast("Preparing image…"); await snapshotPng($("#snapshot-card"), `${(d.company || d.name || "project").replace(/[^A-Za-z0-9 _.-]/g, "").trim() || "project"} snapshot.png`); }
    catch (e) { toast(e.message, 4000); }
  });
  $("#btn-report").addEventListener("click", () => {
    const { a, d } = lastAnalysis;
    const cmp = comparePeers(projectPeerValues(a, d), peerPool(project.id), { type: d.type });
    $("#report").innerHTML = snapshotHtml() + buildReport({ a, d, peers: cmp, docs: project.docs, evidence: allEvidence() });
    setTimeout(() => window.print(), 50);
  });
  // library
  $("#library-table").addEventListener("click", async (e) => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.dataset.open) openRecord(allRecords().find((r) => r.id === t.dataset.open));
    if (t.dataset.del) deleteRecord(t.dataset.del);
  });
  $("#share-status").addEventListener("click", (e) => { if (e.target.closest("[data-goto-settings]")) { switchView("method"); $("#team-key").scrollIntoView({ block: "center" }); $("#team-key").focus(); } });
  $("#library-table").addEventListener("change", (e) => { const id = e.target.dataset.sel; if (!id) return; if (e.target.checked) { if (selected.size >= 4) { e.target.checked = false; return toast("Compare up to four at a time."); } selected.add(id); } else selected.delete(id); renderCompare([...library, ...teamItems]); });
  $("#btn-share-link").addEventListener("click", copyLibraryLink);
  $("#btn-export-lib").addEventListener("click", () => download("hydro-library.json", JSON.stringify(library, null, 2), "application/json"));
  $("#import-json").addEventListener("change", async (e) => { try { const arr = JSON.parse(await e.target.files[0].text()); const list = Array.isArray(arr) ? arr : [arr]; for (const r of list) if (r.id && r.data) library = [r, ...library.filter((x) => x.id !== r.id)]; save("ha.library", library); renderLibrary(); toast(`${list.length} imported.`); } catch { toast("That file is not a library export."); } e.target.value = ""; });
  // peers
  $("#peer-form").addEventListener("submit", (e) => { e.preventDefault(); const fd = new FormData(e.target); const p = {}; for (const [k, v] of fd) if (v !== "") p[k] = ["name", "type", "district", "source"].includes(k) ? v : Number(v); customPeers.push(p); save("ha.peers", customPeers); e.target.reset(); renderPeers(); });
  $("#peer-table").addEventListener("click", (e) => { const t = e.target.closest("[data-pdel]"); if (t) { customPeers.splice(+t.dataset.pdel, 1); save("ha.peers", customPeers); renderPeers(); } });
  $("#import-csv").addEventListener("change", async (e) => { try { const rows = csvParse(await e.target.files[0].text()); customPeers.push(...rows); save("ha.peers", customPeers); renderPeers(); toast(`${rows.length} peers imported.`); } catch { toast("Could not read that CSV. Columns: " + PEER_COLS.join(",")); } e.target.value = ""; });
  $("#btn-export-peers").addEventListener("click", () => { const all = [...SEED_PEERS, ...customPeers]; download("hydro-peers.csv", [PEER_COLS.join(","), ...all.map((p) => PEER_COLS.map((c) => { const v = p[c] ?? ""; return /[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v; }).join(","))].join("\n"), "text/csv"); });
  // settings
  $("#method").addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.set) settings[t.dataset.set] = Number(t.value);
    if (t.dataset.ko) settings.knockouts[t.dataset.ko] = t.checked;
    if (t.dataset.weight) settings.pillarWeights[t.dataset.weight] = Number(t.value);
    if (t.dataset.geo) settings.geo[t.dataset.geo] = t.value.split(",").map((x) => x.trim()).filter(Boolean);
    if (t.id === "team-key") { teamKey = t.value.trim(); save("ha.teamKey", teamKey); shareError = ""; if (!teamKey) return toast("Team key removed."); toast("Checking the key…"); const n = toShare().length; syncShared().then(() => { if (!shareError) toast(n ? `${n} project${n > 1 ? "s" : ""} shared.` : "Team key saved. New saves will be shared."); }); return; }
    if (t.id === "backend-url") { backendUrl = t.value.trim(); save("ha.backend", backendUrl); checkAi().then(renderMethod); return; }
    save("ha.settings", settings); renderMethod(); toast("Settings updated.");
  });
  $("#btn-reset-settings").addEventListener("click", () => { if (!confirm("Reset all thresholds and weights to defaults?")) return; settings = mergeSettings({}); save("ha.settings", settings); renderMethod(); });
}

function download(name, content, type) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

bind();
afterSourcesChange();
openFromLink();
checkAi();
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
