// Regex-first field extraction from prospectus / DPR / rating rationale / website text.
// Pure functions (no DOM) so they can be unit-tested. Every hit keeps a snippet as evidence.
import { DISTRICTS, DISTRICT_ALIASES } from "./benchmarks.js?v=56";

const ALL_DISTRICTS = Object.values(DISTRICTS).flat();
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

export function normalise(text) {
  return String(text || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d))
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/\u00a0/g, " ")
    .replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014]/g, "-")
    // PDF text often splits tokens: "CARE - NP", "July 1 5 , 202 5"
    .replace(/CARE\s*-\s*NP/g, "CARE-NP").replace(/ICRANP\s*-\s*IR/g, "ICRANP-IR")
    .replace(/(\d)\s+-\s+(MW|megawatt)\b/gi, "$1-$2") // "30 - MW" -> "30-MW"
    // money split by the PDF: "Rs. 2, 450 Mn", "Rs. 2 48 Mn", "1, 70 0 Mn" -> "Rs. 2,450 Mn", "Rs. 248 Mn"
    .replace(/\b(Rs\.?|NPR|NRs\.?)\s*(\d[\d,]*(?:\s+[\d,]+){1,3}(?:\.\d+)?)\s*(Mn|mn|million|crore|billion|bn|arba)\b/g, (m, a, b, c) => `${a} ${b.replace(/\s+/g, "").replace(/,(?=\d{3}\b)/g, ",")} ${c}`)
    .replace(/\bdebt\s*-\s*to\s*-\s*equity\b/gi, "debt to equity") // "debt - to - equity ratio of 69 : 31"
    .replace(/\b(equity\s+(?:ratio\s+)?(?:of\s+)?~?\s*)(\d)\s?(\d)\s*:\s*(\d)\s?(\d)\b/gi, "$1$2$3:$4$5") // "debt equity ratio of 7 5 :2 5" -> "75:25"
    .replace(/~\s?(\d)\s(\d)\s?%/g, "~$1$2%") // "~1 8 %" -> "~18%"
    .replace(/\b(project|plant|unit|year|month|share)\s+s\b/g, "$1s").replace(/\bs\s+ince\b/g, "since").replace(/\bt\s+he\b/g, "the").replace(/\bO\s+ut\b/g, "Out")
    .replace(/\bmetr\s?e\s?s\b/g, "metres").replace(/\bmet\s?ers\b/g, "meters")
    .replace(/(\d)\s*m\s+3\s*\/\s*s\b/g, "$1 m3/s") // "68.64 m 3 /s"
    .replace(/\b([A-Z])\s(ydropower|ydro|roject|ationale|he|ower|imited|ompany|nergy|ating|lant|hola)\b/g, "$1$2") // "H ydropower P roject"
    .replace(/\bp\s+er\s+(kwh|unit|annum|mw)\b/gi, "per $1").replace(/(\d)\s*M\s+U\b/g, "$1 MU")
    .replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d)\s(\d)\b/g, "$1 $2$3")
    .replace(/\b(20\d)\s(\d)\b/g, "$1$2")
    .replace(/(\d)\s+,\s+(20\d\d)/g, "$1, $2")
    .replace(/[ \t]+/g, " ")
    .replace(/\r/g, "");
}

// "Rs. 6,240,000,000" | "NPR 6.24 billion" | "Rs 624 crore" | "Rs. 6.24 Arba" | "Rs. 62.4 Crores" -> crore
export function moneyToCrore(numStr, unit) {
  const n = parseFloat(String(numStr).replace(/,/g, ""));
  if (!isFinite(n)) return null;
  const u = (unit || "").toLowerCase();
  if (/arba|billion|bn/.test(u)) return n * 100;
  if (/crore|cr/.test(u)) return n;
  if (/million|mn/.test(u)) return n / 10;
  if (/lakh|lac/.test(u)) return n / 100;
  if (/kharba/.test(u)) return n * 10000;
  return n >= 1e7 ? n / 1e7 : null; // bare rupees
}

const MONEY = /(?:rs\.?|npr|nrs\.?)\s*([\d,]+(?:\.\d+)?)\s*(arba|billion|bn|crores?|cr\.?|million|mn|lakhs?|lacs?|kharba)?/i;

// Bikram Sambat -> approximate Gregorian (Baisakh 1 ~ 14 April). Good to a few days; flagged as approximate.
export function bsToAd(y, m, d) {
  const base = new Date(Date.UTC(y - 57, 3, 14));
  base.setUTCDate(base.getUTCDate() + Math.round((m - 1) * 30.44) + (d - 1));
  return base.toISOString().slice(0, 10);
}

export function parseDate(str) {
  if (!str) return null;
  const s = str.trim();
  let m = s.match(/\b((?:20|21)[0-9]{2})[\/.\-](\d{1,2})[\/.\-](\d{1,2})\b/);
  if (m) {
    const y = +m[1], mo = +m[2], d = +m[3];
    if (y >= 2060 && y <= 2135) return { iso: bsToAd(y, mo, d), bs: true }; // BS year (licence expiries run past 2100 BS)
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return { iso: `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`, bs: false };
  }
  m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})[,.]?\s+(20\d{2})\b/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()] !== undefined) return { iso: new Date(Date.UTC(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1])).toISOString().slice(0, 10), bs: false };
  m = s.match(/\b([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()] !== undefined) return { iso: new Date(Date.UTC(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2])).toISOString().slice(0, 10), bs: false };
  return null;
}
const DATE_RX = /((?:20|21)[0-9]{2}[\/.\-]\d{1,2}[\/.\-]\d{1,2}|\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9}[,.]?\s+20\d{2}|[A-Za-z]{3,9}\s+\d{1,2}(?:st|nd|rd|th)?,?\s+20\d{2})/;

function snippetAt(text, idx, len = 90) {
  const a = Math.max(0, idx - len), b = Math.min(text.length, idx + len);
  return text.slice(a, b).replace(/\s+/g, " ").trim();
}

// Find a label, then the first value matching valueRx within `win` characters after it.
function after(text, labelRx, valueRx, win = 160, skip = null) {
  const re = new RegExp(labelRx.source, labelRx.flags.includes("g") ? labelRx.flags : labelRx.flags + "g");
  const vre = new RegExp(valueRx.source, valueRx.flags.includes("g") ? valueRx.flags : valueRx.flags + "g");
  let m;
  while ((m = re.exec(text))) {
    const start = m.index + m[0].length;
    const chunk = text.slice(start, start + win);
    vre.lastIndex = 0;
    let v;
    while ((v = vre.exec(chunk))) {
      if (!v[0]) { vre.lastIndex++; continue; }
      if (skip && skip(chunk.slice(v.index + v[0].length))) continue;
      return { match: v, index: start + v.index, snippet: snippetAt(text, m.index, 110) };
    }
  }
  return null;
}
// "project cost (~NPR 204 million per MW)" is a per-MW figure, not the total
const PER_MW = (rest) => /^\s*(?:\/|per)\s*(?:MW|megawatt)\b/i.test(rest);


// Salient-features tables come through as "Label\n :\n Value" rows under numbered headings
// ("10. Headrace Pipe" … "Length : 2024 m"). Flatten them into "Headrace Pipe Length: 2024 m" lines.
export function salientLines(text) {
  const joined = String(text || "").replace(/[ \t]*\n[ \t]*:[ \t]*(?:\n[ \t]*)?/g, ": ").replace(/[ \t]+:[ \t]*\n[ \t]*/g, ": ");
  const out = [];
  let section = "";
  for (const raw of joined.split("\n")) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line) continue;
    const head = line.match(/^(?:\d{1,2}\s*[.)]\s*)?([A-Za-z][A-Za-z /&()'-]{2,45})$/);
    const row = line.match(/^([A-Za-z][^:]{0,60}?)\s*:\s*(.+)$/);
    if (row && row[2].length < 120) {
      const label = row[1].trim();
      const lab = section && !new RegExp("\\b" + section.split(" ")[0].replace(/[^A-Za-z]/g, "") + "\\b", "i").test(label) ? `${section} ${label}` : label;
      out.push(`${lab}: ${row[2].trim()}`);
    } else if (head && line.split(" ").length <= 6) section = head[1].replace(/\s*\(.*\)\s*$/, "").trim();
    else section = "";
  }
  return out.concat(pairLines(joined));
}

// Card/grid layouts put the label on one line and the value on the next ("Gross Head" / "192.10 meter").
// Timelines may put the date first ("July, 2023" / "PPA") – only read that way under a timeline-type heading.
const MONTH_YEAR = /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)\.?,?\s+(20\d\d)$/i;
const isDateLine = (l) => MONTH_YEAR.test(l) || /^\d{1,2}(st|nd|rd|th)?\s+[A-Za-z]{3,9},?\s+20\d\d$/.test(l) || /^[A-Za-z]{3,9}\s+\d{1,2},?\s+20\d\d$/.test(l) || /^20\d\d[\/.-]\d{1,2}[\/.-]\d{1,2}$/.test(l);
const isLabelLine = (l) => /^[A-Za-z][A-Za-z0-9 ()%/&.,'\u2019-]{1,70}$/.test(l) && !/[.!?]$/.test(l) && l.split(/\s+/).length <= 9 && !isDateLine(l) && !/\d{3,}/.test(l);
const isNumValue = (l) => /^(?:[A-Za-z]{1,5}[- ])?[~\u2248]?\d[\d,]*(?:\.\d+)?\s*[A-Za-z%\u00b3/.\s-]{0,24}$/.test(l);
const TEXT_LABEL = /^(khola|river|name of (the )?river|operation plan|operation type|type|type of (scheme|project)|scheme|location|district|civil contractor|main contractor|epc contractor|contractor|developer|promoter|lead bank|evacuation sub-?station|sub-?station|ppa|ppa status|ppa type)$/i;
export function pairLines(text) {
  const L = String(text || "").split("\n").map((x) => x.replace(/\s+/g, " ").replace(/^[\u2022\-*]\s*/, "").trim()).filter(Boolean);
  const out = [];
  for (let i = 0; i < L.length; ) {
    const a = L[i], b = L[i + 1] || "";
    if (/timeline|milestone|schedule|chronolog|history/i.test(a) && isLabelLine(a) && isDateLine(b)) {
      let j = i + 1;
      while (j + 1 < L.length && isDateLine(L[j]) && isLabelLine(L[j + 1])) { out.push(`${L[j + 1]}: ${L[j]}`); j += 2; }
      i = j; continue;
    }
    if (!a.includes(":") && isLabelLine(a) && b && !b.includes(":") && (isNumValue(b) || isDateLine(b) || (TEXT_LABEL.test(a) && b.length <= 60))) { out.push(`${a}: ${b}`); i += 2; continue; }
    i++;
  }
  return out;
}
function monthYearIso(v) {
  const s = String(v || "").trim();
  const m = s.match(MONTH_YEAR);
  if (m) { const mo = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"].indexOf(m[1].slice(0, 3).toLowerCase()); return `${m[m.length - 1]}-${String(mo + 1).padStart(2, "0")}-01`; }
  const d = parseDate(s);
  return d ? d.iso : null;
}

export function extractFields(rawText, source = "document") {
  const text = normalise(rawText);
  const out = {};
  const set = (id, value, snippet, conf = "medium") => {
    if (value === null || value === undefined || value === "" || (typeof value === "number" && !isFinite(value))) return;
    if (out[id]) return;
    if (typeof value === "number" && !Number.isInteger(value)) value = +value.toFixed(id === "costCr" ? 2 : 4); // 712.3145999999999 -> 712.31
    out[id] = { value, snippet, source, confidence: conf };
  };

  // design changes: "a design transition from Peaking Run-of-River (PRoR) to Run-of-River (RoR)" -> the new type
  const tchg = text.match(/(?:transition\w*|convert\w*|conversion|chang\w*|switch\w*|revis\w*|shift\w*)\s+(?:\w+\s+){0,3}from\s+[^.]{0,80}?\bto\s+(?:a\s+)?(Run[- ]of[- ]River|RoR|ROR|Peaking\s+Run[- ]of[- ]River|PRoR|PROR|Storage|Reservoir)\b/i);
  if (tchg) set("type", /peaking|pror/i.test(tchg[1]) ? "PROR" : /storage|reservoir/i.test(tchg[1]) ? "Storage" : "ROR", snippetAt(text, tchg.index), "high");
  // "90% Complete", "Approximately 90% of the project work has been completed"
  const pc = text.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*(?:complete|completed)\b/i) || text.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*of\s+the\s+(?:project|construction)\s+(?:work\s+)?(?:has\s+been\s+|is\s+)?(?:completed|complete|done)/i);
  if (pc && +pc[1] > 0 && +pc[1] <= 100) set("progressPct", parseFloat(pc[1]), snippetAt(text, pc.index), "medium");
  // "a subsidiary of Arun Kabeli Power Limited (AKPL)"
  const sub = text.match(/subsidiary\s+of\s+([A-Z][A-Za-z.&\- ]{2,60}?(?:Limited|Ltd\.?))/);
  if (sub && !/ICRA|CARE|Infomerics|Rating|Moody|Fitch|Crisil|India\b/i.test(sub[1] + text.slice(Math.max(0, sub.index - 120), sub.index))) { set("promoterGroup", sub[1].trim(), snippetAt(text, sub.index), "medium"); set("groupCompanies", sub[1].trim(), snippetAt(text, sub.index), "medium"); }

  // company-wide totals across several plants: "Out of the two projects aggregating 25.5 MW…",
  // "Both the projects … completed at a consolidated cost of ~NPR 4,940 million", "total annual saleable energy of both the projects is ~150 GWh"
  {
    const agg = text.match(/(?:two|three|four|five|both(?:\s+the)?|\d)\s+projects?\s+(?:aggregating|totall?ing|with\s+(?:a\s+)?(?:combined|total|aggregate)\s+capacity\s+of|having\s+(?:a\s+)?(?:combined|total)\s+capacity\s+of)\s+~?\s*([\d,]+(?:\.\d+)?)\s*MW/i);
    if (agg) {
      set("mw", parseFloat(agg[1].replace(/,/g, "")), snippetAt(text, agg.index) + " (all the company's plants together)", "high");
      const cc = text.match(/consolidated\s+(?:project\s+)?cost\s+of\s+~?\s*(?:NPR|Rs\.?)\s*([\d,]+(?:\.\d+)?)\s*(million|billion|crore|arba|mn|bn)\b(?!\s*(?:per|\/)\s*(?:MW|GWh))/i);
      if (cc) { const c = moneyToCrore(cc[1], cc[2]); if (c) set("costCr", Math.round(c * 100) / 100, snippetAt(text, cc.index), "high"); }
      const ce = text.match(/(?:saleable|contract(?:ed)?)\s+energy\s+of\s+(?:both|all)\s+(?:the\s+)?projects?\s+is\s+~?\s*([\d,]+(?:\.\d+)?)\s*(GWh|MU|million\s+units)/i);
      if (ce) {
        const e = parseFloat(ce[1].replace(/,/g, ""));
        set("energyGWh", e, snippetAt(text, ce.index), "high");
        const dm = text.slice(ce.index, ce.index + 160).match(/dry\s+energy\s+mix\s+of\s+~?\s*(\d{1,2}(?:\.\d+)?)\s*%/i);
        if (dm) set("dryGWh", Math.round(e * parseFloat(dm[1])) / 100, snippetAt(text, ce.index), "high");
      }
      const ops = [...text.matchAll(/in\s+operation\s+since\s+([A-Z][a-z]+\s+\d{1,2},?\s+20\d\d)|since\s+([A-Z][a-z]+\s+\d{1,2},?\s+20\d\d)/g)].map((x) => parseDate(x[1] || x[2])).filter(Boolean).map((x) => x.iso).sort();
      if (ops.length) { set("stage", "operating", snippetAt(text, agg.index), "high"); set("codDate", ops[ops.length - 1], snippetAt(text, agg.index) + " (the later plant's COD)", "medium"); }
    }
  }

  // ---- salient-features table (highest priority: explicit label → value)
  {
    const sal = salientLines(rawText);
    const line = (re) => { for (const l of sal) { const m = l.match(re); if (m) return { m, l }; } return null; };
    const km = (n, u) => parseFloat(String(n).replace(/,/g, "")) / (/^m$/i.test(u) ? 1000 : 1);
    let r = line(/^head\s*race\s+(pipe(?:\s*line)?|tunnel|canal|conduit)\b[^:]*?\blength\s*:\s*([\d,]+(?:\.\d+)?)\s*(km|m)\b/i);
    if (r) { set("headraceKm", Math.round(km(r.m[2], r.m[3]) * 100) / 100, r.l, "high"); set("headraceType", /tunnel/i.test(r.m[1]) ? "tunnel" : /canal/i.test(r.m[1]) ? "canal" : "pipe", r.l, "high"); }
    // "Headrace tunnel: Inverted D-shape, 4018.29 m + 1577.38 m" -> sum of the segment lengths
    r = line(/^head\s*race\s+(tunnel|pipe(?:\s*line)?|canal|conduit)\s*:\s*(.+)$/i);
    if (r) {
      const segs = [...r.m[2].matchAll(/([\d,]+(?:\.\d+)?)\s*(km|m)\b(?!\s*(?:dia|diameter|wide|width|high|height))/gi)].map((x) => km(x[1], x[2])).filter((v) => v >= 0.1 && v < 30);
      if (segs.length) { set("headraceKm", Math.round(segs.reduce((a, b) => a + b, 0) * 100) / 100, r.l, "high"); set("headraceType", /tunnel/i.test(r.m[1]) ? "tunnel" : /canal/i.test(r.m[1]) ? "canal" : "pipe", r.l, "high"); }
    }
    // "Penstock pipe: Steel (E350), 3 m dia., 329.357 m length"
    r = line(/^penstock(?:\s+pipe(?:\s*line)?)?\s*:\s*(.+)$/i);
    if (r) {
      const lm = r.m[1].match(/([\d,]+(?:\.\d+)?)\s*(km|m)\s+(?:long|length)|length\s*[:=-]?\s*([\d,]+(?:\.\d+)?)\s*(km|m)\b/i);
      const vals = lm ? [km(lm[1] || lm[3], lm[2] || lm[4])] : [...r.m[1].matchAll(/([\d,]+(?:\.\d+)?)\s*(km|m)\b(?!\s*(?:dia|diameter))/gi)].map((x) => km(x[1], x[2])).filter((v) => v >= 0.02 && v < 10);
      if (vals.length) set("penstockKm", Math.round(Math.max(...vals) * 100) / 100, r.l, "high");
    }
    // "Transmission line: 132 kV Single Circuit, 10 km"
    r = line(/^(?:transmission|evacuation)\s+line\s*:\s*.*?([\d,]+(?:\.\d+)?)\s*km\b/i);
    if (r) set("txLineKm", parseFloat(r.m[1].replace(/,/g, "")), r.l, "high");
    r = line(/^(?:developer|developed\s+by|project\s+developer|promoter\s+company|proponent|owner|company\s+name)\s*:\s*([A-Z][A-Za-z&.,'\- ]{2,80}?(?:Private\s+Limited|Pvt\.?\s*Ltd\.?|Limited|Ltd\.?|Company))\s*\.?$/i);
    if (r) set("company", r.m[1].trim(), r.l, "high");
    r = line(/^(?:ppa|power\s+purchase\s+agreement)(?:\s+status)?\s*:\s*(signed|concluded|executed|done|completed)\b/i);
    if (r) set("ppaStatus", "signed", r.l, "high");
    r = line(/^(?:head\s*race\s+)?tunnel\s+length\s*:\s*([\d,]+(?:\.\d+)?)\s*(km|m)\b/i);
    if (r) { set("headraceKm", Math.round(km(r.m[1], r.m[2]) * 1000) / 1000, r.l, "high"); set("headraceType", "tunnel", r.l, "high"); }
    r = line(/^penstock(?:\s+pipe)?\b[^:]*?\blength\s*:\s*([\d,]+(?:\.\d+)?)\s*(km|m)\b/i);
    if (r) { const v = km(r.m[1], r.m[2]); if (v > 0.02 && v < 10) set("penstockKm", Math.round(v * 100) / 100, r.l, "high"); }
    r = line(/^transmission\s+line\b[^:]*?\blength\s*:\s*([\d,]+(?:\.\d+)?)\s*(km|m)\b/i);
    if (r) set("txLineKm", km(r.m[1], r.m[2]), r.l, "high");
    r = line(/(?:evacuation|connecting|interconnection|grid)\s+sub[- ]?station\s*:\s*([A-Z][A-Za-z]+(?:\s[A-Z][a-z]+)?)/i);
    if (r) set("substation", r.m[1].replace(/\s+sub[- ]?station$/i, ""), r.l, "high");
    r = line(/\bgross\s+head\s*:\s*([\d,]+(?:\.\d+)?)\s*(?:m|meters?|metres?)\b/i);
    if (r) set("grossHead", parseFloat(r.m[1].replace(/,/g, "")), r.l, "high");
    r = line(/\bnet\s+head\s*:\s*([\d,]+(?:\.\d+)?)\s*(?:m|meters?|metres?)\b/i);
    if (r) set("netHead", parseFloat(r.m[1].replace(/,/g, "")), r.l, "high");
    r = line(/\bdesign\s+discharge\b[^:]*:\s*[^\d:]{0,8}([\d,]+(?:\.\d+)?)\s*(?:m\s*3|m\u00b3|cumecs?|cum\s*\/?\s*sec)/i);
    if (r) set("designDischarge", parseFloat(r.m[1]), r.l, "high");
    r = line(/^(?:installed\s+|project\s+)?capacity\s*:\s*([\d,]+(?:\.\d+)?)\s*(MW|kW)\b/i) || line(/\binstalled\s+capacity\s*:\s*([\d,]+(?:\.\d+)?)\s*(MW|kW)\b/i);
    if (r) set("mw", parseFloat(r.m[1].replace(/,/g, "")) / (/kw/i.test(r.m[2]) ? 1000 : 1), r.l, "high");
    // salient tables that leave out the unit: "Average Annual Energy after Outage: 54.54", "Deemed Dry Energy: 16.495" (GWh)
    r = line(/^(?:average\s+)?(?:annual|total|net|saleable|contract(?:ed)?)\b[^:]{0,40}\benergy\b[^:]{0,30}:\s*([\d,]+(?:\.\d+)?)\s*$/i);
    if (r) { const v = parseFloat(r.m[1].replace(/,/g, "")); if (v >= 1 && v <= 20000) set("energyGWh", v, r.l + " (GWh)", "medium"); }
    r = line(/^(?:deemed\s+|contract(?:ed)?\s+)?dry\s+(?:season\s+)?energy\b[^:]{0,20}:\s*([\d,]+(?:\.\d+)?)\s*$/i);
    if (r) { const v = parseFloat(r.m[1].replace(/,/g, "")); if (v > 0 && v <= 10000) set("dryGWh", v, r.l + " (GWh)", "medium"); }
    r = line(/\bdry\s+(?:season\s+)?energy\s*:\s*([\d,]+(?:\.\d+)?)\s*(GWh|MWh)/i) || line(/^dry\b[^:]{0,30}:\s*([\d,]+(?:\.\d+)?)\s*(GWh|MWh)/i);
    if (r) set("dryGWh", parseFloat(r.m[1].replace(/,/g, "")) / (/mwh/i.test(r.m[2]) ? 1000 : 1), r.l, "high");
    r = line(/\b(?:total|annual|net|contract|ppa|saleable)\s+(?:annual\s+)?energy\b[^:]{0,15}:\s*([\d,]+(?:\.\d+)?)\s*(GWh|MWh)/i);
    if (r) set("energyGWh", parseFloat(r.m[1].replace(/,/g, "")) / (/mwh/i.test(r.m[2]) ? 1000 : 1), r.l, "high");
    r = line(/\bproject\s+cost\s+(?:with|including|incl\.?)\s+IDC\s*:\s*(?:rs\.?|npr|nrs\.?)\s*([\d,]+(?:\.\d+)?)\s*(arba|billion|crores?|cr\.?|million|lakhs?)?/i)
      || line(/\b(?:total\s+)?project\s+cost\b[^:]*:\s*(?:rs\.?|npr|nrs\.?)\s*([\d,]+(?:\.\d+)?)\s*(arba|billion|crores?|cr\.?|million|lakhs?)?/i);
    if (r) { const c = moneyToCrore(r.m[1], r.m[2]); if (c) set("costCr", Math.round(c * 100) / 100, r.l, "high"); }
    r = line(/\b(?:type\s+of\s+(?:scheme|project)|scheme\s+type|project\s+type|operation\s+(?:plan|type|mode))\s*:\s*(.+)$/i);
    if (r) { const t = r.m[1]; if (/peaking|PROR|pondage|semi/i.test(t)) set("type", "PROR", r.l, "high"); else if (/storage|reservoir/i.test(t)) set("type", "Storage", r.l, "high"); else if (/run|RoR/i.test(t)) set("type", "ROR", r.l, "high"); }
    r = line(/\b(?:name\s+of\s+(?:the\s+)?river|river)\s*:\s*([A-Z][A-Za-z]+(?:\s[A-Z][a-z]+)?)/i);
    if (r) set("river", r.m[1].trim(), r.l, "high");
    r = line(/^khola\s*:\s*([A-Z][a-z]+)(?:\s+khola)?$/i);
    if (r) set("river", r.m[1] + " Khola", r.l, "high");
    // timeline / milestone rows
    r = line(/^(?:PPA|power\s+purchase\s+agreement)(?:\s+(?:signed|signing|date|concluded))?\s*:\s*(.+)$/i);
    if (r) { const iso = monthYearIso(r.m[1]); if (iso) { set("ppaStatus", "signed", r.l, "high"); set("ppaDate", iso, r.l, "high"); } }
    r = line(/^generation\s+licen[cs]e\b[^:]{0,20}:\s*(.+)$/i);
    if (r) { const iso = monthYearIso(r.m[1]); if (iso) set("genLicenceDate", iso, r.l, "high"); }
    r = line(/^(?:required\s+|scheduled\s+|expected\s+|target(?:ed)?\s+|planned\s+)?(?:commercial\s+operation\s+date|R?COD)\b[^:]{0,20}:\s*(.+)$/i);
    if (r) { const iso = monthYearIso(r.m[1]); if (iso && iso > new Date().toISOString().slice(0, 10)) set("rcod", iso, r.l, "medium"); }
    r = line(/financial\s+closure[^:]{0,40}:\s*(.+)$/i);
    if (r) { const iso = monthYearIso(r.m[1]); if (iso && iso <= new Date().toISOString().slice(0, 10)) set("fcStatus", "yes", r.l, "high"); }
    r = line(/^(?:civil|main|epc)\s+contractor\s*:\s*([A-Z][A-Za-z&.,\- ]{2,60})$/i);
    if (r) set("epcContractor", r.m[1].trim(), r.l, "medium");
  }

  // capacity
  let h = after(text, /(installed|plant|generating)\s+capacity|project(?:'s)?\s+capacity/i, /([\d,]+(?:\.\d+)?)[\s-]*(MW|megawatts?)\b/i, 50);
  if (h && /combined|cumulative|these|together|total/i.test(h.snippet)) h = null; // corridor / portfolio totals, not this project
  if (h) set("mw", parseFloat(h.match[1].replace(/,/g, "")), h.snippet, "high");
  else {
    // most frequent MW figure; ties go to the one mentioned first (headline / opening paragraph)
    const hits = [...text.matchAll(/([\d]+(?:\.\d+)?)[\s-]*(?:MW|megawatts?)\b/gi)].map((m) => ({ v: parseFloat(m[1]), i: m.index })).filter((x) => x.v > 0.5 && x.v < 2000);
    // "the company's 30-MW Khani Khola (Dolakha) Hydropower Project": a capacity tied to a named project
    const named = text.match(/(\d+(?:\.\d+)?)[\s-]*(?:MW|megawatts?)\s+((?:[A-Z][A-Za-z'-]+\s+){1,5}(?:\([A-Z][A-Za-z ]{2,25}\)\s+)?)(?:[Hh]ydro[- ]?(?:power|electric(?:ity)?)|HPP|HEP|[Ss]mall\s+[Hh]ydro)/);
    if (hits.length) {
      const stat = {};
      hits.forEach((x) => { const k = String(x.v); stat[k] = stat[k] || { v: x.v, n: 0, first: x.i }; stat[k].n++; });
      const best = Object.values(stat).sort((a, b) => b.n - a.n || a.first - b.first)[0];
      // the named-project figure counts as medium only when it is also the document's main MW figure (not a neighbour's)
      if (named && parseFloat(named[1]) === best.v) {
        set("mw", best.v, snippetAt(text, named.index), "medium");
        // "285-MW Upper Tamor hydropower project (HPP)" -> the project this document is about
        const nm = named[2].trim().replace(/\s+/g, " ");
        if (nm && !/^(The|This|Its|Our|Company|Group)$/i.test(nm)) set("name", `${nm} Hydropower Project`, snippetAt(text, named.index), "medium");
      }
      else set("mw", best.v, snippetAt(text, best.first), "low");
    }
  }

  // name
  {
    const cands = {};
    for (const m of text.matchAll(/([A-Z][A-Za-z\- ]{2,50}?(?:Khola|Nadi|River|Gad|Gadh)?(?:\s*\([A-Z][A-Za-z ]{2,25}\))?\s*(?:[Hh]ydro[- ]?electric|[Hh]ydropower|Small Hydropower|HEP|HPP)\s*(?:[Pp]roject)?)/g)) {
      if (/^\s*(?:Limited|Ltd|Company|Pvt|Private|Co\.)/.test(text.slice(m.index + m[1].length, m.index + m[1].length + 12))) continue; // a company name, not a project
      const n = m[1].trim().replace(/\s+/g, " ").replace(/^(?:MW|KW|the|a|an|Our|Project|Welcome to)\s+/i, "").replace(/\bhydropower\b/g, "Hydropower").replace(/\bhydroelectric\b/g, "Hydroelectric").replace(/\bproject$/, "Project");
      if (n.split(" ").some((w) => /^[a-z]/.test(w)) || n.split(" ").length < 2) continue; // "Future with Clean Hydropower" is a slogan, not a name
      const k = n.replace(/\s+Project$/, "");
      cands[k] = cands[k] || { n, c: 0, i: m.index };
      cands[k].c++; if (/Project$/.test(n)) cands[k].n = n;
    }
    const best = Object.values(cands).sort((a, b) => (b.c + (/Project$/.test(b.n) ? 1 : 0)) - (a.c + (/Project$/.test(a.n) ? 1 : 0)) || a.i - b.i)[0];
    if (best) set("name", best.n, snippetAt(text, best.i), "low");
  }
  const co = text.match(/((?:[A-Z]\.){1,6}[A-Z]?\.?\s+[A-Za-z&\- ]{2,50}?|[A-Z][A-Za-z&\- ]{2,60}?)(?:Hydropower|Hydro Power|Jalvidyut|Jal Vidyut|Energy|Power|Urja)\s+(?:Company\s+)?(?:Limited|Ltd\.?|Pvt\.? Ltd\.?|Private Limited)/);
  if (co) set("company", co[0].trim().replace(/\s+/g, " "), snippetAt(text, co.index), "medium");
  else {
    const c2 = text.match(/\b([A-Z][A-Za-z]+(?:\s[A-Z][A-Za-z]+){0,3}\s(?:Energy|Hydropower|Hydro Power|Power|Urja|Jalvidyut)\s+Company)\b/);
    if (c2 && !/^(The|Our|Welcome|Nepal Electricity)\b/.test(c2[1])) set("company", c2[1], snippetAt(text, c2.index), "low");
  }

  // type
  if (/peaking\s+run[- ]of[- ](the[- ])?river|\bPROR\b|semi[- ]reservoir|daily\s+pondage/i.test(text)) set("type", "PROR", "Mentions peaking / semi-reservoir", "medium");
  else if (/\bstorage\s+(type|project|hydro)|reservoir[- ]based|reservoir type/i.test(text)) set("type", "Storage", "Mentions storage / reservoir", "medium");
  else if (/run[- ]of[- ](the[- ])?river|\bRoR\b/i.test(text)) set("type", "ROR", "Mentions run-of-river", "medium");

  // energy
  h = after(text, /(annual|average annual|net|contract|saleable|deemed|total)\s+(contract\s+)?(energy|generation)/i, /([\d,]+(?:\.\d+)?)\s*(GWh|gigawatt|MWh)/i, 100);
  if (h) { let v = parseFloat(h.match[1].replace(/,/g, "")); if (/mwh/i.test(h.match[2])) v /= 1000; set("energyGWh", v, h.snippet, "high"); }
  const GWH = String.raw`([\d,]+(?:\.\d+)?)\s*(GWh|gigawatt[- ]hours?|million\s+units|MWh)`;
  const toGWh = (n, u) => { let v = parseFloat(n.replace(/,/g, "")); if (/mwh/i.test(u)) v /= 1000; return v; };
  if (!out.energyGWh) {
    // prefer the precise figure (e.g. 185.62) over a rounded headline ("more than 185 GWh")
    const ms = [...text.matchAll(new RegExp(GWH + String.raw`[^.]{0,50}?(annual|per\s+year|a\s+year|yearly|each\s+year)`, "gi"))];
    const m = ms.find((x) => x[1].includes(".")) || ms[0];
    if (m) set("energyGWh", toGWh(m[1], m[2]), snippetAt(text, m.index), "medium");
  }
  // "520.20 GWh (Dry- 100.27 GWh, Wet- 419.93 GWh)"
  const dd = text.match(/\bDry\s*[-–:=]\s*([\d,]+(?:\.\d+)?)\s*(GWh|MWh|MU)\b/);
  if (dd) set("dryGWh", parseFloat(dd[1].replace(/,/g, "")) / (/mwh/i.test(dd[2]) ? 1000 : 1), snippetAt(text, dd.index), "high");
  h = after(text, /dry[\s-]+(season\s+)?(energy|generation|output)/i, new RegExp(GWH, "i"), 80);
  if (h) set("dryGWh", toGWh(h.match[1], h.match[2]), h.snippet, "high");
  if (!out.dryGWh) {
    const m = text.match(new RegExp(GWH + String.raw`[^.]{0,80}?(during|in)\s+the\s+dry[\s-]+season`, "i"));
    if (m) set("dryGWh", toGWh(m[1], m[2]), snippetAt(text, m.index), "medium");
  }
  // "dry energy of 56.95 MU and wet energy of 131.91 MU"
  if (!out.dryGWh) {
    const m = text.match(/\bdry\s+(?:season\s+)?energy\s*(?:of|is|:|-|=)?\s*~?\s*([\d,]+(?:\.\d+)?)\s*(?:MU|million\s+units)\b/i);
    if (m) set("dryGWh", parseFloat(m[1].replace(/,/g, "")), snippetAt(text, m.index), "high");
  }
  // "dry to wet energy mix of ~30:70", when only the ratio is given
  if (!out.dryGWh && out.energyGWh) {
    const m = text.match(/\bdry\s*(?:to|:|\/|-|and)\s*wet\s+(?:season\s+)?(?:energy\s+)?(?:mix|ratio|split)\s*(?:of|is|:)?\s*~?\s*(\d{1,2}(?:\.\d+)?)\s*%?\s*[:\/]\s*(\d{1,2}(?:\.\d+)?)/i);
    if (m && Math.abs(+m[1] + +m[2] - 100) < 1.5) set("dryGWh", Math.round(out.energyGWh.value * +m[1]) / 100, snippetAt(text, m.index), "medium");
  }
  if (!out.dryGWh && out.energyGWh) {
    // "dry season energy is ~34% of the total" — but not "dry energy rate; ~18% of annual energy (peaking)…"
    for (const m of text.matchAll(/dry\s+(?:season\s+)?(?:energy|generation)(?!\s+(?:tariff|rate|price))([^%]{0,60}?)(\d{1,2}(?:\.\d+)?)\s*%/gi)) {
      if (/peak|tariff|rate|;|\.\s/i.test(m[1])) continue;
      set("dryGWh", (out.energyGWh.value * parseFloat(m[2])) / 100, snippetAt(text, m.index), "medium");
      break;
    }
  }

  // technical
  h = after(text, /gross\s+head/i, /([\d,]+(?:\.\d+)?)\s*(m\b|meters?|metres?)/i, 60)
    || after(text, /(rated|net)\s+head/i, /([\d,]+(?:\.\d+)?)\s*(m\b|meters?|metres?)/i, 60);
  if (h) set("grossHead", parseFloat(h.match[1].replace(/,/g, "")), h.snippet);
  h = after(text, /design\s+(discharge|flow)/i, /([\d,]+(?:\.\d+)?)\s*(m3\/s|m³\/s|cumecs?|m3\/sec)/i, 60);
  if (h) set("designDischarge", parseFloat(h.match[1].replace(/,/g, "")), h.snippet);
  // weighted progress tables: "Total Progress 100.00% 81.6%" (weight column, then achieved)
  const tp = text.match(/total\s+(?:physical\s+|weighted\s+|overall\s+)?progress\s*:?\s*(?:100(?:\.0+)?\s*%\s*)?(\d{1,2}(?:\.\d+)?)\s*%/i);
  if (tp) set("progressPct", parseFloat(tp[1]), snippetAt(text, tp.index), "high");
  const tlr = text.match(/\btransmission\s+line(?:\s+works?)?\s+(\d{1,2}(?:\.\d+)?)\s*%\s+(\d{1,3}(?:\.\d+)?)\s*%\s+\d{1,2}(?:\.\d+)?\s*%/i); // weight, individual, weighted
  if (tlr && +tlr[2] <= 100) set("txProgressPct", parseFloat(tlr[2]), snippetAt(text, tlr.index), "high");
  const vf = text.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*overall\s+(?:project\s+)?progress/i); // "71 % Overall Project Progress"
  if (vf && +vf[1] <= 100) set("progressPct", parseFloat(vf[1]), snippetAt(text, vf.index), "high");
  h = after(text, /(overall|physical|construction|project)\s+(construction\s+)?progress\s*(?:of|is|at|:)?/i, /^[^%\n]{0,12}?(\d{1,3}(?:\.\d+)?)\s*%/, 20);
  if (h && parseFloat(h.match[1]) <= 100) set("progressPct", parseFloat(h.match[1]), h.snippet);
  const tl = text.match(/([\d]+(?:\.\d+)?)\s*(?:km|kilomet\w*)[- ]?(?:long\s+)?(?:\d{2,3}\s*kV\s+)?(?:double[- ]circuit\s+|single[- ]circuit\s+)?transmission\s+line/i);
  if (tl) set("txLineKm", parseFloat(tl[1]), snippetAt(text, tl.index));
  h = after(text, /transmission\s+line/i, /([\d]+(?:\.\d+)?)\s*(km|kilomet)/i, 90);
  if (h) set("txLineKm", parseFloat(h.match[1]), h.snippet);
  for (const ss of text.matchAll(/([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\s+(?:\d{2,3}\s*kV\s+)?[Ss]ub[- ]?[Ss]tation/g)) {
    if (/^(the|a|an|nea|new|proposed|existing|this|grid|evacuation|connecting|nearest|interconnection|power|kv)$/i.test(ss[1].split(" ")[0])) continue;
    set("substation", ss[1], snippetAt(text, ss.index)); break;
  }
  if (/sub[- ]?station[^.]{0,80}(under construction|being constructed|yet to be (built|completed|constructed))/i.test(text)) set("substationStatus", "under_construction", (text.match(/sub[- ]?station[^.]{0,80}(under construction|being constructed|yet to be (built|completed|constructed))/i) || [""])[0]);
  else if (/sub[- ]?station[^.]{0,60}(proposed|planned|not yet started)/i.test(text)) set("substationStatus", "planned", (text.match(/sub[- ]?station[^.]{0,60}(proposed|planned|not yet started)/i) || [""])[0]);
  const epc = text.match(/(EPC|turnkey)\s+(contract|contractor|basis)/i);
  if (epc) set("epcType", "epc", snippetAt(text, epc.index), "low");
  const cont = after(text, /(civil|main|EPC)\s+contractor\s*(is|:|-)?/i, /([A-Z][A-Za-z&.,\- ]{3,60}?(?:Ltd\.?|Limited|Company|Co\.|Corporation|JV|Group))/, 80);
  if (cont) set("epcContractor", cont.match[1].trim(), cont.snippet, "low");

  // district / river
  const allNames = [...ALL_DISTRICTS, ...Object.keys(DISTRICT_ALIASES)];
  const DALT = allNames.map((dn) => dn.replace(/ /g, "\\s+")).join("|");
  // 1) explicit: "Panchthar & Taplejung Districts", "Taplejung district", "District: Gorkha"
  const dx = text.match(new RegExp(`\\b(${DALT})(?:\\s*(?:&|and|,)\\s*(?:${DALT}))?\\s+districts?\\b`, "i")) || text.match(new RegExp(`\\bdistricts?\\s*(?:\\/\\s*province)?\\s*:\\s*(${DALT})\\b`, "i"));
  if (dx) { const raw = allNames.find((n) => new RegExp(`^${n.replace(/ /g, "\\s+")}$`, "i").test(dx[1])) || dx[1]; set("district", DISTRICT_ALIASES[raw] || raw, snippetAt(text, dx.index), "high"); }
  // 2) otherwise count mentions, ignoring office addresses and "x km east of Kathmandu"
  const dtext = text
    .replace(/\b\d+(?:\.\d+)?\s*(?:km|kilomet\w*)\s+(?:\(?aerial\)?\s*)?(?:north|south|east|west)[a-z-]*\s+(?:of|from)\s+[A-Z][a-z]+/gi, " ")
    .replace(/\b(?:from|to|via)\s+Kathmandu\b/gi, " ")
    .replace(/[^\n]*(?:@|\+977|\btel\b|phone|p\.?\s*o\.?\s*box|head\s*office|corporate\s+office|registered\s+office|contact\s+us)[^\n]*/gi, " ");
  const dcount = {};
  for (const dn of allNames) {
    const re = new RegExp(`\\b${dn.replace(/ /g, "\\s+")}\\b`, "g");
    const c = (dtext.match(re) || []).length;
    if (c) { const canon = DISTRICT_ALIASES[dn] || dn; dcount[canon] = (dcount[canon] || 0) + c; }
  }
  const VALLEY = ["Kathmandu", "Lalitpur", "Bhaktapur"]; // head offices sit here; never a project district by count alone
  const dbest = Object.entries(dcount).filter(([k]) => !VALLEY.includes(k)).sort((a, b) => b[1] - a[1])[0];
  if (dbest) set("district", dbest[0], `Mentioned ${dbest[1]}× in ${source}`, Object.keys(dcount).length === 1 ? "medium" : "low");
  const rv = text.match(/\b(?:on|of|from)\s+(?:the\s+)?([A-Z][a-z]+(?:\s[A-Z][a-z]+)?\s(?:River|Khola|Nadi|Gad))\b(?!\s+(?:Limited|Ltd|Pvt|Private|Company|Hydro\s?power\s+(?:Limited|Ltd|Company)))/);
  if (rv) set("river", rv[1], snippetAt(text, rv.index), "medium");

  // cost & financing
  h = after(text, /(total|estimated|revised)?\s*project\s+cost|cost\s+of\s+the\s+project|total\s+(investment|cost)/i, MONEY, 140, PER_MW);
  if (h) set("costCr", moneyToCrore(h.match[1], h.match[2]), h.snippet, "high");
  if (!out.costCr) {
    h = after(text, /(estimated|total)\s+(investment|cost)(\s+requirement)?|estimated\s+to\s+cost|investment\s+(requirement\s+)?of|will\s+cost/i, MONEY, 60, PER_MW);
    if (h) set("costCr", moneyToCrore(h.match[1], h.match[2]), h.snippet, "medium");
  }
  // "a relatively lower debt mix of ~59%", "~80% of which is debt financed"
  const dm = text.match(/debt\s+(?:mix|share|component|portion|funding)\s+(?:of\s+)?~?\s*(\d{2}(?:\.\d+)?)\s*%/i) || text.match(/~?\s*(\d{2}(?:\.\d+)?)\s*%\s+of\s+which\s+(?:is|will\s+be)\s+(?:being\s+)?debt[- ]financed/i);
  if (dm && +dm[1] >= 40 && +dm[1] <= 90) set("debtPct", parseFloat(dm[1]), snippetAt(text, dm.index), "high");
  h = text.match(/(debt\s*(?:to|[:\/-])?\s*equity|D\s*[:\/]\s*E)\s*(ratio)?\s*(of)?\s*[:\-]?\s*(\d{2}(?:\.\d+)?)\s*[:\/]\s*(\d{2}(?:\.\d+)?)/i);
  if (h) set("debtPct", parseFloat(h[4]), snippetAt(text, h.index), "high");
  else {
    const dp = text.match(/(\d{2}(?:\.\d+)?)\s*(?:%|percent)\s*(?:of the (?:total )?(?:project )?cost\s*)?(?:is |will be |to be )?(?:financed |funded )?(?:through|by|as)\s+(?:bank\s+)?(?:debt|loan)/i);
    if (dp) set("debtPct", parseFloat(dp[1]), snippetAt(text, dp.index), "medium");
  }
  h = after(text, /interest\s+rate/i, /(\d{1,2}(?:\.\d+)?)\s*%/, 80);
  if (h && parseFloat(h.match[1]) < 20) set("interestPct", parseFloat(h.match[1]), h.snippet);
  h = after(text, /(loan\s+)?(tenure|tenor|repayment\s+period)/i, /(\d{1,2})\s*years?/i, 60);
  if (h) set("tenorYrs", parseFloat(h.match[1]), h.snippet, "low");
  h = after(text, /\b(equity\s+)?IRR\b|internal\s+rate\s+of\s+return/i, /(\d{1,2}(?:\.\d+)?)\s*%/, 60);
  if (h) set("claimedEquityIRR", parseFloat(h.match[1]), h.snippet, "low");
  h = after(text, /payback\s+period/i, /(\d{1,2}(?:\.\d+)?)\s*years?/i, 50);
  if (h) set("claimedPayback", parseFloat(h.match[1]), h.snippet);
  if (/(revised|escalat\w*|increased?)\s+(the\s+)?(project\s+)?cost|cost\s+overrun|cost\s+(has\s+)?(escalated|increased)/i.test(text)) set("costOverrun", "yes", (text.match(/[^.]{0,80}(revised|escalat\w*|increased?)\s+(the\s+)?(project\s+)?cost[^.]{0,80}|[^.]{0,80}cost\s+overrun[^.]{0,80}/i) || [""])[0], "low");
  const fc = text.match(/(achieved|completed|reached|concluded|secured)\s+(the\s+)?financial\s+(closure|close|management)|financial\s+(closure|close|management)\s+(has been |was |is )?(achieved|completed|reached|concluded|secured|done)/i);
  if (fc) set("fcStatus", "yes", snippetAt(text, fc.index), "high");
  const lb = text.match(/(?:led by|lead bank[:\s]+|consortium of [^.]{0,40}? led by)\s*([A-Z][A-Za-z ]{2,40}?Bank(?: Limited| Ltd\.?)?)/);
  if (lb) set("leadBank", lb[1].trim(), snippetAt(text, lb.index));

  // PPA & licences
  if (/take[- ]and[- ]pay/i.test(text) && !/take[- ]or[- ]pay/i.test(text)) set("ppaType", "take_and_pay", (text.match(/[^.]{0,80}take[- ]and[- ]pay[^.]{0,80}/i) || [""])[0], "medium");
  else if (/take[- ]or[- ]pay/i.test(text)) set("ppaType", "take_or_pay", (text.match(/[^.]{0,80}take[- ]or[- ]pay[^.]{0,80}/i) || [""])[0], "medium");
  const ppaSigned = text.match(/(power\s+purchase\s+agreement|\bPPA\b)[^.]{0,120}?(signed|signing|concluded|executed|entered)|(signed|concluded|executed|entered into)\s+(a|the)?\s*(power\s+purchase\s+agreement|\bPPA\b)/i);
  const ppaAwait = text.match(/(awaiting|applied for|pending)\s+(the\s+)?(power\s+purchase\s+agreement|\bPPA\b)|(power\s+purchase\s+agreement|\bPPA\b)\s+(is\s+)?(yet to be|pending|not yet)/i);
  if (ppaSigned) set("ppaStatus", "signed", snippetAt(text, ppaSigned.index), "high");
  else if (ppaAwait) set("ppaStatus", "applied", snippetAt(text, ppaAwait.index), "medium");
  h = after(text, /(power\s+purchase\s+agreement|\bPPA\b)[^.]{0,40}?(signed|concluded|executed|dated|date)\s*(on|:)?/i, DATE_RX, 60);
  if (h) { const dt = parseDate(h.match[1]); if (dt) set("ppaDate", dt.iso, h.snippet + (dt.bs ? " (BS date converted)" : "")); }
  const pd = text.match(/(?:power\s+purchase\s+agreement|\bPPA\b)\s*(?:\(PPA\))?\s*(?:date|signed|signing|signed on)?\s*:?\s*((?:20|21)\d{2}[\/.\-]\d{1,2}[\/.\-]\d{1,2})/i);
  if (pd) { const dt = parseDate(pd[1]); if (dt) { set("ppaDate", dt.iso, snippetAt(text, pd.index) + (dt.bs ? " (BS date converted)" : ""), "high"); set("ppaStatus", "signed", snippetAt(text, pd.index), "high"); } }
  // energy in million units: "218.36 million units (MU) (i.e. 67.21 MU for dry season and 151.15 MU for wet season)"
  const mud = text.match(/(\d{1,4}(?:\.\d+)?)\s*(?:MU|million\s+units)\s+(?:for|in|during)\s+(?:the\s+)?dry\s+season/i);
  if (mud) set("dryGWh", parseFloat(mud[1]), snippetAt(text, mud.index), "high");
  const mut = text.match(/contract(?:ed|ual)?\s+energy[^.]{0,40}?(\d{2,4}(?:\.\d+)?)\s*(?:MU|million\s+units|GWh)/i);
  if (mut) set("energyGWh", parseFloat(mut[1]), snippetAt(text, mut.index), "medium");
  // PPA season split: "six-months dry energy and six-months wet energy modality", "dry season (Mid-December to Mid-April)"
  {
    const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const NEP = { baisakh: 3, baishakh: 3, jestha: 4, jeth: 4, ashadh: 5, asar: 5, shrawan: 6, saun: 6, bhadra: 7, ashwin: 8, asoj: 8, kartik: 9, mangsir: 10, poush: 11, push: 11, magh: 0, falgun: 1, chaitra: 2 }; // month that starts in mid-…
    const six = text.match(/\b(?:six|6)[\s-]*months?\s+(?:of\s+)?dry\b|\bdry\s+(?:season|energy)\s+of\s+(?:six|6)\s+months?\b|\b6\s*:\s*6\s+(?:dry|season|months)/i);
    const four = text.match(/\b(?:four|4)[\s-]*months?\s+(?:of\s+)?dry\b|\b(?:eight|8)[\s-]*months?\s+(?:of\s+)?wet\b/i);
    if (six) set("dryMonths", "6", snippetAt(text, six.index), "high");
    else if (four) set("dryMonths", "4", snippetAt(text, four.index), "high");
    else {
      // count months from the stated season: "(Mid-December to Mid-April)" = 4; "(December to May)" = 6; "wet season (June to November)" = 6 -> dry 6
      const sm = text.match(/\b(dry|wet)\s+season\s*(?:\(\s*|,\s*(?:from\s+)?|,?\s*(?:which\s+)?(?:extends|extending|runs|running|lasts|is)?\s*from\s+)((?:mid[\s-]*)?)([A-Za-z]{3,9})\.?\s*(?:to|-|–)\s*((?:mid[\s-]*)?)([A-Za-z]{3,9})/i);
      if (sm) {
        const idx = (w) => { const k = w.toLowerCase(); const i = MON.indexOf(k.slice(0, 3)); return i >= 0 ? i : NEP[k] ?? null; };
        const a = idx(sm[3]), b = idx(sm[5]);
        if (a !== null && b !== null) {
          const mid = sm[2] || sm[4] || NEP[sm[3].toLowerCase()] !== undefined;
          let n = ((b - a + 12) % 12) + (mid ? 0 : 1);
          if (/wet/i.test(sm[1])) n = 12 - n;
          if (n === 4 || n === 6) set("dryMonths", String(n), snippetAt(text, sm.index), "medium");
        }
      }
    }
  }
  // value-first: "NPR 4.8 per kWh for the wet season ... and NPR 8.4 per kWh for the dry season"
  for (const m of text.matchAll(/(?:NPR|Rs\.?)\s*(\d{1,2}(?:\.\d{1,2})?)\s*(?:per\s+(?:unit|kwh)|\/\s*kwh)\s+(?:for|in|during)\s+(?:the\s+)?(dry|wet|rainy|monsoon)\s+season/gi)) {
    const v = parseFloat(m[1]);
    if (/dry/i.test(m[2]) && v > 4 && v < 20) set("dryRate", v, snippetAt(text, m.index), "high");
    if (!/dry/i.test(m[2]) && v > 2 && v < 15) set("wetRate", v, snippetAt(text, m.index), "high");
  }
  h = after(text, /dry\s+season[^.]{0,40}?(rate|tariff|price)?/i, /(?:rs\.?|npr)?\s*(\d{1,2}\.\d{1,2})\s*(?:per\s+(?:unit|kwh)|\/\s*kwh)/i, 80);
  if (h && parseFloat(h.match[1]) > 4 && parseFloat(h.match[1]) < 20) set("dryRate", parseFloat(h.match[1]), h.snippet);
  h = after(text, /(wet|rainy|monsoon)\s+season[^.]{0,40}?(rate|tariff|price)?/i, /(?:rs\.?|npr)?\s*(\d{1,2}\.\d{1,2})\s*(?:per\s+(?:unit|kwh)|\/\s*kwh)/i, 80);
  if (h && parseFloat(h.match[1]) > 2 && parseFloat(h.match[1]) < 15) set("wetRate", parseFloat(h.match[1]), h.snippet);
  h = after(text, /\bR\.?\s?COD\b|required\s+commercial\s+operation\s+date|(scheduled|expected|targeted)\s+(commercial\s+operation|COD)/i, DATE_RX, 80);
  if (h) { const dt = parseDate(h.match[1]); if (dt) set("rcod", dt.iso, h.snippet + (dt.bs ? " (BS date converted)" : "")); }
  h = after(text, /generation\s+licen[cs]e[^.]{0,60}?(issued|issuance|obtained|received|dated|granted)\s*(on|:)?/i, DATE_RX, 60);
  if (h) { const dt = parseDate(h.match[1]); if (dt) set("genLicenceDate", dt.iso, h.snippet + (dt.bs ? " (BS date converted)" : "")); }
  h = after(text, /generation\s+licen[cs]e[^.]{0,80}?(valid|validity|expir\w*)\s*(up\s*to|till|until|on|:)?/i, DATE_RX, 60);
  if (h) { const dt = parseDate(h.match[1]); if (dt) set("genLicenceExpiry", dt.iso, h.snippet + (dt.bs ? " (BS date converted)" : "")); }
  if (/\b(EIA|IEE|environmental impact assessment|initial environmental examination)\b[^.]{0,80}(approved|approval (was )?(granted|obtained|received))/i.test(text)) set("eiaStatus", "yes", (text.match(/[^.]{0,40}\b(EIA|IEE)\b[^.]{0,80}approv\w+[^.]{0,40}/i) || [""])[0]);
  if (/land\s+acquisition[^.]{0,60}(completed|complete|done)/i.test(text)) set("landStatus", "done", (text.match(/land\s+acquisition[^.]{0,60}/i) || [""])[0]);
  else if (/land\s+acquisition[^.]{0,60}(ongoing|in progress|pending|remaining)/i.test(text)) set("landStatus", "partial", (text.match(/land\s+acquisition[^.]{0,60}/i) || [""])[0]);

  // stage
  const OPER = /commercial\s+(operation|production|generation)\s+(has\s+)?(started|commenced|began|begun)|(started|commenced|began|begun)\s+commercial\s+(operation|production|generation)|in\s+commercial\s+operation|has\s+been\s+in\s+operation|(connected|synchroni[sz]ed)\s+(with|to|into)\s+(the\s+)?(national\s+)?(grid|transmission)|(began|started|begun)\s+supplying\s+electricity\s+to\s+the\s+(national\s+)?grid/i;
  const op = text.match(OPER);
  if (op) {
    set("stage", "operating", snippetAt(text, op.index), "medium");
    const cd = after(text, /commercial\s+operation\s+date|\bCOD\b\)?\s+(has\s+been\s+)?(set|fixed|declared|achieved)|(connected|synchroni[sz]ed)\s+(with|to)\s+(the\s+)?(national\s+)?grid|commercial\s+(operation|production|generation)\s+(from|since|on)/i, DATE_RX, 80);
    if (cd) { const dt = parseDate(cd.match[1]); if (dt) set("codDate", dt.iso, cd.snippet + (dt.bs ? " (BS date converted)" : ""), "medium"); }
  }
  else if (/under\s+construction|construction\s+(work\s+)?(is\s+)?(ongoing|in progress)|currently\s+(constructing|building)|construction\s+(began|started|commenced)/i.test(text)) set("stage", "construction", (text.match(/[^.\n]{0,60}(under\s+construction|construction\s+(work\s+)?(is\s+)?(ongoing|in progress)|currently\s+(constructing|building)|construction\s+(began|started|commenced))[^.\n]{0,60}/i) || [""])[0], "low");
  const eq = text.match(/(\d{1,2}(?:\.\d+)?)\s*%\s*of\s+(?:the\s+)?(?:total\s+)?project\s+cost\s*(?:as\s+|is\s+)?equity|equity\s+(?:contribution|share|portion)\s*(?:of|:|is)?\s*(\d{1,2}(?:\.\d+)?)\s*%/i);
  if (eq) { const e = parseFloat(eq[1] || eq[2]); if (e >= 10 && e <= 60) set("debtPct", 100 - e, snippetAt(text, eq.index), "medium"); }
  const own = text.match(/(?:majority[- ]owned|wholly[- ]owned|owned|promoted|backed|sponsored)\s+by\s+([A-Z][A-Za-z0-9&.\-]+(?:\s[A-Z][A-Za-z0-9&.\-]+){0,4})/);
  if (own) set("promoterGroup", own[1].trim(), snippetAt(text, own.index), "low");

  // rating
  // a withdrawal notice says what the rating WAS; it is not a rating in force
  const withdrawn = /has\s+withdrawn\s+the\s+rating|ratings?\s+(?:have\s+been\s+|has\s+been\s+|is\s+)?withdrawn|rating\s+withdrawal|notice\s+of\s+withdrawal/i.test(text.slice(0, 3000));
  const rt = withdrawn ? null : text.match(/\[?ICRANP(?:-IR)?\]?\s*(?:IPO\s+Grade\s*[1-5][+-]?|L?(?:AAA|AA|A|BBB|BB|B|C|D)(?:\s?[+-](?=[\s\[(,.;]|$))?)|CARE[- ]NP\s*(?:IPO\s+Grade\s*[1-5][+-]?|(?:AAA|AA|A|BBB|BB|B|C|D)(?:\s?[+-](?=[\s\[(,.]|$))?)|IPO\s+Grade\s*[1-5][+-]?/i);
  if (rt) set("rating", rt[0].replace(/\s+([+-])$/, "$1").replace(/\s+/g, " ").trim(), snippetAt(text, rt.index), "high");
  if (/watch\s+with\s+negative/i.test(text)) set("ratingWatchNeg", "yes", (text.match(/[^.]{0,60}watch\s+with\s+negative[^.]{0,40}/i) || [""])[0]);


  // ---- label/value site formats ("Gross / Net Head 940 m / 914 m", "Dry / Wet Energy 262.54 GWh / 411.76 GWh")
  let mm = text.match(/gross\s*\/\s*net\s+head\s*:?\s*([\d,]+(?:\.\d+)?)\s*m\s*\/\s*([\d,]+(?:\.\d+)?)\s*m/i);
  if (mm) { set("grossHead", parseFloat(mm[1].replace(/,/g, "")), snippetAt(text, mm.index), "high"); set("netHead", parseFloat(mm[2].replace(/,/g, "")), snippetAt(text, mm.index), "high"); }
  h = after(text, /net\s+head/i, /([\d,]+(?:\.\d+)?)\s*(m\b|meters?|metres?)/i, 40);
  if (h) set("netHead", parseFloat(h.match[1].replace(/,/g, "")), h.snippet);
  if (!out.grossHead) { mm = text.match(/(?:falls?|drops?|head\s+of)\s+([\d,]+(?:\.\d+)?)\s*(?:m\b|metres?|meters?)/i); if (mm) set("grossHead", parseFloat(mm[1].replace(/,/g, "")), snippetAt(text, mm.index), "low"); }
  mm = text.match(/dry\s*\/\s*wet\s+(?:season\s+)?energy\s*:?\s*([\d,]+(?:\.\d+)?)\s*GWh\s*\/\s*([\d,]+(?:\.\d+)?)\s*GWh/i);
  if (mm) {
    const dry = parseFloat(mm[1].replace(/,/g, "")), wet = parseFloat(mm[2].replace(/,/g, ""));
    set("dryGWh", dry, snippetAt(text, mm.index), "high");
    if (!out.energyGWh) set("energyGWh", Math.round((dry + wet) * 100) / 100, snippetAt(text, mm.index), "high");
  }
  // headrace & penstock
  mm = text.match(/head\s*race\s+(pipe(?:\s*line)?|tunnel|canal|conduit)\s*:?[^0-9\n]{0,25}([\d,]+(?:\.\d+)?)\s*(km|m)\b/i);
  if (mm) {
    const v = parseFloat(mm[2].replace(/,/g, "")) / (mm[3].toLowerCase() === "m" ? 1000 : 1);
    set("headraceKm", Math.round(v * 100) / 100, snippetAt(text, mm.index), "high");
    set("headraceType", /tunnel/i.test(mm[1]) ? "tunnel" : /canal/i.test(mm[1]) ? "canal" : "pipe", snippetAt(text, mm.index), "high");
  } else {
    mm = text.match(/([\d,]+(?:\.\d+)?)\s*(km|m)[\s-]+(?:long\s+)?head\s*race\s+(tunnel|pipe|canal)/i);
    if (mm) { set("headraceKm", parseFloat(mm[1].replace(/,/g, "")) / (mm[2].toLowerCase() === "m" ? 1000 : 1), snippetAt(text, mm.index), "medium"); set("headraceType", /tunnel/i.test(mm[3]) ? "tunnel" : /canal/i.test(mm[3]) ? "canal" : "pipe", snippetAt(text, mm.index), "medium"); }
    else if ((mm = text.match(/(\d+(?:\.\d+)?)\s*(km|kilomet\w*)[\s-]+(?:long\s+)?tunnel/i))) { set("headraceKm", parseFloat(mm[1]), snippetAt(text, mm.index), "medium"); set("headraceType", "tunnel", snippetAt(text, mm.index), "medium"); }
    else if (/head\s*race\s+tunnel/i.test(text)) set("headraceType", "tunnel", (text.match(/[^.\n]{0,60}head\s*race\s+tunnel[^.\n]{0,60}/i) || [""])[0], "low");
    else if (/head\s*race\s+pipe/i.test(text)) set("headraceType", "pipe", (text.match(/[^.\n]{0,60}head\s*race\s+pipe[^.\n]{0,60}/i) || [""])[0], "low");
  }
  mm = text.match(/penstock(?:\s+pipe)?\s*:?[^0-9\n]{0,20}([\d,]+(?:\.\d+)?)\s*(km|m)\b(?!\s*(?:of\s+pipe\s+)?erected)/i);
  if (mm) { const v = parseFloat(mm[1].replace(/,/g, "")) / (mm[2].toLowerCase() === "m" ? 1000 : 1); if (v >= 0.05 && v < 10) set("penstockKm", Math.round(v * 100) / 100, snippetAt(text, mm.index), "medium"); }
  // peaking / pondage hours
  const WORDN = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
  mm = text.match(/(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight)[\s-]*(?:hours?|hrs?)\s+(?:of\s+)?(?:daily\s+)?(?:pondage|storage|peaking)/i)
    || text.match(/(?:pondage|peaking)[^.\n]{0,40}?(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)/i);
  if (mm) { const v = WORDN[mm[1].toLowerCase()] ?? parseFloat(mm[1]); if (v > 0 && v <= 12) set("peakingHours", v, snippetAt(text, mm.index), "medium"); }
  // transmission line progress
  mm = text.match(/transmission\s+line(?:\s+works?)?\s*:?\s*(?:in progress\s*)?(\d{1,3}(?:\.\d+)?)\s*%/i);
  if (mm && +mm[1] <= 100) set("txProgressPct", parseFloat(mm[1]), snippetAt(text, mm.index), "medium");
  // overall progress written value-first ("71 % Overall Project Progress")
  if (!out.progressPct) { mm = text.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*overall\s+(?:project\s+)?progress/i); if (mm && +mm[1] <= 100) set("progressPct", parseFloat(mm[1]), snippetAt(text, mm.index), "medium"); }
  // PPA "signing" and licence dates written as "Label 12 October 2018"
  h = after(text, /PPA\s+sign(?:ing|ed)(?:\s+date)?\s*:?|power\s+purchase\s+agreement\s+signed/i, DATE_RX, 30);
  if (h) { const dt = parseDate(h.match[1]); if (dt) { set("ppaDate", dt.iso, h.snippet); set("ppaStatus", "signed", h.snippet, "high"); } }
  h = after(text, /generation\s+licen[cs]e\s*(?:date|issued)?\s*:?/i, DATE_RX, 25);
  if (h) { const dt = parseDate(h.match[1]); if (dt) set("genLicenceDate", dt.iso, h.snippet + (dt.bs ? " (BS date converted)" : "")); }
  mm = text.match(new RegExp(String.raw`(?:R\.?COD|required\s+commercial\s+operation\s+date)(?:\s*\(R?\.?COD\))?(?:\s+of\s+the\s+project)?\s+(?:is|was)\s+` + DATE_RX.source + String.raw`[^.]{0,20}\.[^.]{0,120}?(?:applied|sought|requested|pending|extension)`, "i"));
  if (mm) { const dt = parseDate(mm[1]); if (dt) { set("rcodOriginal", dt.iso, snippetAt(text, mm.index, 160), "high"); if (out.rcod && out.rcod.value === dt.iso) delete out.rcod; } }
  h = after(text, /original\s+R\.?COD|initial\s+R\.?COD|R\.?COD\s+(?:as\s+per|in)\s+(?:the\s+)?PPA/i, DATE_RX, 40);
  if (h) { const dt = parseDate(h.match[1]); if (dt) set("rcodOriginal", dt.iso, h.snippet + (dt.bs ? " (BS date converted)" : "")); }
  // lenders: "Sanima (Lead)" or "Lead: Sanima Bank"
  if (!out.leadBank) { mm = text.match(/([A-Z][A-Za-z&. ]{2,40}?)\s*\(\s*lead(?:\s+bank)?\s*\)/i); if (mm) set("leadBank", mm[1].trim().replace(/^(lenders?|banks?|consortium|financing|financed by)\s*:?\s*/i, ""), snippetAt(text, mm.index), "medium"); }
  if (!out.fcStatus && out.leadBank) set("fcStatus", "yes", out.leadBank.snippet, "low");
  // promoter group & track record
  mm = text.match(/(?:[Rr]elated|[Pp]romoter|[Pp]arent)\s+[Gg]roup\s*:?\s*\n?\s*([A-Z][A-Za-z&.\- ]{1,40}?(?:GROUP|Group))\b/);
  if (mm) set("promoterGroup", mm[1].trim(), snippetAt(text, mm.index), "medium");
  // "has completed X (10 MW) and Y (5 MW)", "operating 3 projects (…)" — not "operational and maintenance aspects … for the 341 MW project"
  mm = text.match(/(?:the\s+)?(?:completed|operating|commissioned)\s+((?:[^.]|\.(?=\d)){0,260}?)\.(?:\s|$)/i);
  if (mm && /construction(?:al)?|under\s+development|proposed|upcoming|pipeline|planned|aspects|survey/i.test(mm[1])) mm = null;
  if (mm) {
    const clause = mm[1].split(/\s+and\s+the\s+[\d.,]+\s*MW/i)[0];
    const own = out.mw && out.mw.confidence !== "low" ? out.mw.value : null;
    const mws = [...clause.matchAll(/([\d.,]+)\s*MW/gi)].map((x) => parseFloat(x[1].replace(/,/g, ""))).filter((v) => v > 0 && v < 2000 && v !== own);
    if (mws.length >= 1 && mws.length <= 30 && (mws.length >= 2 || /plants?|projects?/i.test(clause))) { set("promoterProjects", mws.length, snippetAt(text, mm.index, 160), "low"); set("promoterMW", Math.round(mws.reduce((a, b) => a + b, 0) * 10) / 10, snippetAt(text, mm.index, 160), "low"); }
  }
  mm = text.match(/(?:projects?|plants?)\s+(?:under|of|owned by|operated by)\s+((?:[^.]|\.(?=\d)){0,400}?\(\s*[\d.]+\s*MW\s*\)(?:[^.]|\.(?=\d)){0,200}?)(?:\.(?:\s|$)|$)/i);
  if (mm) {
    const ents = [...mm[1].matchAll(/([A-Z][A-Za-z.&\-\s]{2,70}?(?:Limited|Ltd\.?|Company|Hydropower|Power))\s*\(\s*([\d.]+)\s*MW\s*\)/g)].map((x) => ({ n: x[1].replace(/\s+/g, " ").replace(/^(?:and|under|of)\s+/i, "").trim(), mw: parseFloat(x[2]) }));
    if (ents.length) {
      const snip = snippetAt(text, mm.index, 200);
      set("groupCompanies", ents.map((e) => e.n).join(", "), snip, "medium");
      if (!out.promoterMW || out.promoterMW.confidence === "low") { delete out.promoterMW; delete out.promoterProjects; }
      set("promoterMW", Math.round(ents.reduce((a, e) => a + e.mw, 0) * 100) / 100, snip, "medium");
      set("promoterProjects", ents.length, snip, "medium");
    }
  }
  if (!out.groupCompanies) {
    mm = text.match(/(?:the\s+)?(?:completed|operating|operational|commissioned)\s+((?:[^.]|\.(?=\d)){0,260}?)\.(?:\s|$)/i);
    if (mm) { const names = [...mm[1].split(/\s+and\s+the\s+[\d.,]+\s*MW/i)[0].matchAll(/([A-Z][A-Za-z\- ]{2,40}?)\s*\(\s*[\d.]+\s*MW\s*\)/g)].map((x) => x[1].replace(/^(?:and|the)\s+/i, "").trim()); if (names.length) set("groupCompanies", names.join(", "), snippetAt(text, mm.index, 160), "low"); }
  }
  if (/experienced\s+promoters?/i.test(text) && !out.promoterDelays) set("promoterDelays", "none", (text.match(/[^.]{0,80}experienced\s+promoters?[^.]{0,80}/i) || [""])[0], "low");
  mm = text.match(/(?:into|entered|in)\s+hydropower\s+(?:sector\s+)?(?:in|since)\s+((?:19|20)\d{2})/i) || text.match(/hydropower\s+since\s+((?:19|20)\d{2})/i);
  if (mm) set("promoterYears", new Date().getFullYear() - +mm[1], snippetAt(text, mm.index), "low");

  if (!out.progressPct) { const m = text.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*(?:physical|financial)\s+progress/i); if (m && +m[1] <= 100) set("progressPct", parseFloat(m[1]), snippetAt(text, m.index), "medium"); }
  if (!out.stage && out.progressPct && out.progressPct.value > 0 && out.progressPct.value < 100) set("stage", "construction", out.progressPct.snippet, "low");
  if (!out.stage && out.progressPct && out.progressPct.value >= 100) set("stage", "operating", out.progressPct.snippet, "low");

  // only a per-MW cost given ("budgeted at NPR 200 million/MW"): total = per-MW × capacity
  if (!out.costCr && out.mw) {
    const pm = text.match(/(?:NPR|Rs\.?)\s*~?\s*([\d,]+(?:\.\d+)?)\s*(million|crore|mn|cr)\s*(?:\/|per)\s*MW\b/i);
    if (pm) {
      const perMWcr = parseFloat(pm[1].replace(/,/g, "")) / (/^(million|mn)$/i.test(pm[2]) ? 10 : 1);
      if (perMWcr > 5 && perMWcr < 80) set("costCr", Math.round(perMWcr * out.mw.value * 100) / 100, snippetAt(text, pm.index) + ` (× ${out.mw.value} MW)`, "medium");
    }
  }

  // investment
  h = after(text, /face\s+value|par\s+value/i, /(?:rs\.?|npr)\s*(\d{2,4})/i, 40);
  if (h) set("faceValue", parseFloat(h.match[1]), h.snippet);

  return out;
}

// ---------------------------------------------------------------- evidence scan
// Phrases that should change an analyst's view. kind flag/strength, pillar, severity.
export const EVIDENCE_RULES = [
  { id: "curtail", rx: /contingency|curtail\w*|spill(age|ed)?\s+of\s+(power|energy|electricity)|load\s+(shedding|reduction)\s+by\s+NEA/i, kind: "flag", pillar: "technical", severity: "high", label: "Curtailment / contingency mentioned" },
  { id: "tnp", rx: /take[- ]and[- ]pay/i, kind: "flag", pillar: "offtake", severity: "high", label: "Take-and-pay PPA mentioned" },
  { id: "overrun", rx: /cost\s+overrun|revised\s+(project\s+)?cost|cost\s+(has\s+)?(escalated|increased)/i, kind: "flag", pillar: "financial", severity: "medium", label: "Cost overrun / revision" },
  { id: "rights", rx: /right\s*s?\s+shares?\s+(issue|offering)|issue\s+(of\s+)?right\s*s?\s+shares?/i, kind: "flag", pillar: "investment", severity: "medium", label: "Rights share issue (dilution / funding gap)" },
  { id: "codext", rx: /(extension|extended|extend)\s+(of\s+)?(the\s+)?(R\.?COD|commercial\s+operation\s+date|COD)|(R\.?COD|COD)\s+(has\s+been\s+|was\s+)?extended/i, kind: "flag", pillar: "offtake", severity: "high", label: "COD extension" },
  { id: "hazard", rx: /(flood|glof|landslide|debris\s+flow|avalanche)[^.]{0,60}(damag\w*|destroy\w*|swept|washed)/i, kind: "flag", pillar: "location", severity: "high", label: "Flood / landslide damage" },
  { id: "local", rx: /local\s+(obstruction|protest|dispute|opposition)|obstruct\w*\s+by\s+locals?|compensation\s+dispute/i, kind: "flag", pillar: "location", severity: "medium", label: "Local obstruction / disputes" },
  { id: "litig", rx: /writ\s+petition|supreme\s+court|litigation|sub[- ]judice|court\s+case/i, kind: "flag", pillar: "promoter", severity: "medium", label: "Litigation" },
  { id: "fx", rx: /foreign\s+currency\s+(loan|denominated|risk)|(usd|dollar)[- ]denominated|unhedged/i, kind: "flag", pillar: "financial", severity: "medium", label: "Foreign-currency exposure" },
  { id: "penalty", rx: /short\s+supply\s+penalty|delay\s+penalty|liquidated\s+damages|penalt(y|ies)\s+(imposed|charged|levied)/i, kind: "flag", pillar: "offtake", severity: "medium", label: "PPA penalties" },
  { id: "landpend", rx: /land\s+acquisition[^.]{0,60}(pending|remaining|not\s+(yet\s+)?completed)|forest\s+(land|clearance)[^.]{0,60}(pending|awaited|not\s+yet)/i, kind: "flag", pillar: "offtake", severity: "medium", label: "Land / forest clearance pending" },
  { id: "watchneg", rx: /watch\s+with\s+negative|negative\s+outlook|downgrad\w+/i, kind: "flag", pillar: "promoter", severity: "high", label: "Negative rating action" },
  { id: "going", rx: /going\s+concern|default(ed)?\s+on|overdue\s+(loan|interest)|restructur\w+\s+(of\s+)?(the\s+)?loan/i, kind: "flag", pillar: "financial", severity: "high", label: "Going-concern / debt servicing stress" },
  { id: "related", rx: /related\s+part(y|ies)\s+(transaction|contract|loan)/i, kind: "flag", pillar: "promoter", severity: "medium", label: "Related-party transactions" },
  { id: "top", rx: /take[- ]or[- ]pay/i, kind: "strength", pillar: "offtake", severity: "medium", label: "Take-or-pay PPA mentioned" },
  { id: "insured", rx: /(contractor'?s?\s+all\s+risk|\bCAR\b\s+(policy|insurance)|insurance\s+(cover|policy|claim)|insured\s+(against|with))/i, kind: "strength", pillar: "location", severity: "medium", label: "Insurance cover" },
  { id: "breakthrough", rx: /tunnel\s+break[- ]?through|test\s+generation|synchroni[sz]ed\s+(with|to)\s+(the\s+)?(national\s+)?grid/i, kind: "strength", pillar: "technical", severity: "medium", label: "Construction milestone (breakthrough / test generation)" },
  { id: "export", rx: /export\w*\s+(to\s+)?(india|bangladesh)/i, kind: "strength", pillar: "offtake", severity: "medium", label: "Export market access" },
  { id: "upgrade", rx: /rating\s+upgrad\w+|upgraded\s+(the\s+)?(issuer\s+)?rating|positive\s+outlook/i, kind: "strength", pillar: "promoter", severity: "medium", label: "Positive rating action" },
];

export function scanEvidence(rawText, source = "document", maxPerRule = 2) {
  const text = normalise(rawText);
  const out = [];
  for (const r of EVIDENCE_RULES) {
    const re = new RegExp(r.rx.source, "gi");
    let m, n = 0;
    while ((m = re.exec(text)) && n < maxPerRule) {
      out.push({ rule: r.id, kind: r.kind, pillar: r.pillar, severity: r.severity, label: r.label, snippet: snippetAt(text, m.index, 120), source, confirmed: true });
      n++;
      re.lastIndex = m.index + 400; // skip ahead so we don't take the same sentence twice
    }
  }
  return out;
}

// Merge extracted fields from several sources: higher confidence wins, then earlier source.
export function mergeExtractions(list) {
  const rank = { high: 3, medium: 2, low: 1 };
  const merged = {};
  // confidence first; a rating rationale (w 2) beats a website (w 0) on high/medium figures; templates (w -1) lose ties
  const score = (v) => rank[v.confidence] + (v.w >= 2 && rank[v.confidence] >= 2 ? 1.1 : 0) + (v.w || 0) * 0.01;
  for (const ex of list) for (const [k, v] of Object.entries(ex)) if (!merged[k] || score(v) > score(merged[k])) merged[k] = v;
  return merged;
}

export function searchLinks(name, company) {
  const q = encodeURIComponent;
  const n = (name || company || "").trim();
  if (!n) return [];
  return [
    { label: "Prospectus / project report (PDF)", url: `https://www.google.com/search?q=${q(`"${n}" prospectus OR "project report" filetype:pdf`)}` },
    { label: "Credit rating (ICRA Nepal / CARE Nepal)", url: `https://www.google.com/search?q=${q(`"${n}" (ICRA Nepal OR "CARE Ratings Nepal") rating`)}` },
    { label: "News (ShareSansar, Merolagani, Kathmandu Post)", url: `https://www.google.com/search?q=${q(`"${n}" hydropower (site:sharesansar.com OR site:merolagani.com OR site:kathmandupost.com)`)}` },
    { label: "PPA / NEA / DoED status", url: `https://www.google.com/search?q=${q(`"${n}" (PPA OR "generation licence" OR RCOD) NEA DoED`)}` },
    { label: "Promoter group track record", url: `https://www.google.com/search?q=${q(`"${company || n}" promoter hydropower projects operating`)}` },
    { label: "Floods / disputes / delays", url: `https://www.google.com/search?q=${q(`"${n}" (flood OR damaged OR obstruction OR delay OR "cost overrun")`)}` },
  ];
}

// A company's documents often describe several plants (an operating one and a pipeline project, or each plant
// separately). Settle the capacity first, then ignore plant-level figures from any document whose own capacity
// is for a different plant, so the energy of a 341 MW project is never paired with an 86 MW plant.
const PLANT_FIELDS = ["energyGWh", "dryGWh", "costCr", "grossHead", "netHead", "headraceKm", "headraceType", "penstockKm", "txLineKm", "txProgressPct",
  "designDischarge", "rcod", "rcodOriginal", "codDate", "progressPct", "peakingHours", "type", "stage", "substation", "substationStatus", "debtPct",
  "name", "river", "district", "ppaDate", "genLicenceDate", "genLicenceExpiry", "epcContractor", "actualGWh"];
export function mergeFocused(list, manualMW) {
  const first = mergeExtractions(list);
  // which plant? 1) what you typed; 2) a rating rationale's figure; 3) the capacity most documents agree on
  const rank = { high: 3, medium: 2, low: 1 };
  const rated = list.map((ex) => ex.mw).filter((m) => m && m.w >= 2 && rank[m.confidence] >= 2).sort((a, b) => rank[b.confidence] - rank[a.confidence]);
  const support = {};
  for (const ex of list) if (ex.mw) { const k = ex.mw.value; support[k] = (support[k] || 0) + rank[ex.mw.confidence]; }
  const mostSupported = Object.entries(support).sort((a, b) => b[1] - a[1])[0];
  const winner = first.mw?.value;
  const focal = Number(manualMW) || rated[0]?.value || (mostSupported && mostSupported[1] > (support[winner] || 0) ? Number(mostSupported[0]) : winner);
  if (!focal) return first;
  const kept = list.map((ex) => {
    const m = ex.mw;
    if (!m || m.confidence === "low" || Math.abs(m.value - focal) / focal <= 0.1) return ex;
    const out = { ...ex };
    for (const k of PLANT_FIELDS) delete out[k];
    return out;
  });
  const merged = mergeExtractions(kept);
  if (merged.mw && merged.mw.value !== focal) {
    const src = list.map((ex) => ex.mw).find((m) => m && m.value === focal);
    if (src) merged.mw = src;
  }
  return merged;
}

