// /api/ai — optional AI help, powered by Google Gemini (free tier works).
//   GET                     -> { enabled, model }
//   POST {mode:"extract", text, source}           -> { fields }
//   POST {mode:"research", name, company, district} -> { fields, findings, peers, summary, sources }
// Set GEMINI_API_KEY (and optionally GEMINI_MODEL) in Netlify > Site configuration > Environment variables.
import { FIELDS } from "../../assets/js/fields.js";

export const config = { path: "/api/ai" };

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const MODEL = () => process.env.GEMINI_MODEL || "gemini-2.5-flash";

function fieldSpec() {
  return FIELDS.map((f) => {
    const opts = f.options ? ` one of [${f.options.map((o) => `"${o[0]}"`).filter((x) => x !== '""').join(", ")}]` : "";
    const t = f.type === "num" ? "number" : f.type === "date" ? "ISO date YYYY-MM-DD (convert Bikram Sambat to AD)" : "string";
    return `- ${f.id}: ${f.label}${f.unit ? " in " + f.unit : ""} (${t}${opts})`;
  }).join("\n");
}

async function gemini(body) {
  const key = process.env.GEMINI_API_KEY;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL()}:generateContent?key=${key}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(55000),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || `Gemini error ${res.status}`);
  return data;
}

function parseJson(text) {
  const t = (text || "").replace(/```json|```/g, "");
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b < 0) throw new Error("The AI did not return structured data.");
  return JSON.parse(t.slice(a, b + 1));
}

const textOf = (data) => (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");

export default async (req) => {
  const enabled = Boolean(process.env.GEMINI_API_KEY);
  if (req.method === "GET") return json({ enabled, model: enabled ? MODEL() : null });
  if (!enabled) return json({ error: "AI is not switched on. Add GEMINI_API_KEY in Netlify environment variables." }, 503);
  let body;
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }

  try {
    if (body.mode === "extract") {
      const text = String(body.text || "").slice(0, 180000);
      const prompt = `You extract facts about a Nepali hydropower project from a document (prospectus, DPR, rating rationale, annual report or web page).
Return ONLY a JSON object {"fields": {...}} using these keys. Omit a key if the document does not state it; never guess.
For each key give {"value": <value>, "quote": "<short exact quote from the document, max 25 words>"}.
Money must be converted to NPR crore (1 arba = 100 crore; 1 billion = 100 crore; 1 million = 0.1 crore).
Keys:
${fieldSpec()}

DOCUMENT (${body.source || "document"}):
${text}`;
      const data = await gemini({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0 } });
      return json(parseJson(textOf(data)));
    }

    if (body.mode === "research") {
      const who = [body.name, body.company && `developer ${body.company}`, body.district && `in ${body.district} district`].filter(Boolean).join(", ");
      const prompt = `Research the Nepali hydropower project: ${who}.
Search the web (project/company website, SEBON prospectus, ICRA Nepal or CARE Ratings Nepal rating rationale, NEA/DoED notices, ShareSansar, Merolagani, Kathmandu Post, Kantipur, Republica, B360).
Find: capacity, type, district, annual and dry-season energy, project cost, debt-equity, interest rate, PPA status/date/modality (take-or-pay vs take-and-pay), RCOD and any extensions, generation licence dates, financial closure and lead bank, construction progress, substation/transmission status and NEA curtailment ("contingency"), credit rating, promoter group and its operating projects/MW and delivery record, floods/landslides, local disputes, litigation, cost overruns, rights issues.
Also list 3-6 comparable Nepali hydropower projects (similar size/type/region) with their published capacity, cost and energy.
Return ONLY a JSON object:
{"fields": {<key>: {"value": ..., "quote": "...", "url": "..."}},
 "findings": [{"kind": "flag"|"strength", "pillar": "financial"|"technical"|"offtake"|"promoter"|"location"|"size"|"investment", "severity": "high"|"medium", "label": "...", "detail": "...", "url": "...", "date": "YYYY-MM"}],
 "peers": [{"name": "...", "mw": n, "type": "ROR"|"PROR"|"Storage"|"", "district": "...", "costCr": n, "energyGWh": n, "year": n, "source": "url"}],
 "summary": "3 sentences"}
Field keys you may use:
${fieldSpec()}
Only include facts you found in sources, each with its URL. Prefer the most recent information and say when facts conflict.`;
      const data = await gemini({ contents: [{ role: "user", parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0.2 } });
      const out = parseJson(textOf(data));
      const chunks = data.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      out.sources = chunks.map((c) => c.web).filter(Boolean).map((w) => ({ url: w.uri, title: w.title }));
      return json(out);
    }
    return json({ error: "Unknown mode" }, 400);
  } catch (e) {
    return json({ error: e.message }, 502);
  }
};
