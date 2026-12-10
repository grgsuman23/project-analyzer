/**
 * Samvardhan Hydropower Project Analyzer — free backend on Google Apps Script.
 *
 * What it does for the website (hosted on GitHub Pages):
 *   GET  ?action=ping                 -> { ok, ai, model, team }
 *   GET  ?action=fetch&url=...        -> web page as text + document links, or PDF as base64
 *   POST {action:"ai", mode:"extract"|"research", ...}   -> Gemini extraction / grounded web research
 *   POST {action:"library", op:"list"|"save"|"delete", key, record|id} -> shared team library (JSON files in your Drive)
 *
 * Setup (once):
 *   1. script.google.com > New project > paste this file (and appsscript.json via Project Settings > Show manifest).
 *   2. Project Settings > Script properties: add
 *        GEMINI_API_KEY  (optional, free from aistudio.google.com — switches on AI research)
 *        GEMINI_MODEL    (optional, default gemini-3.5-flash-lite)
 *        TEAM_KEY        (optional, any passphrase — switches on the shared team library)
 *   3. Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone > Deploy > copy the /exec URL.
 *   4. Paste the URL into the website: Method & settings > Backend URL (or into assets/js/config.js for the whole team).
 */

const MAX_BYTES = 20 * 1024 * 1024;
const LIBRARY_FOLDER = 'Hydro Analyzer Library';

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function out_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.action === 'fetch') return out_(fetchUrl_(p.url));
    return out_({ ok: true, ai: !!prop_('GEMINI_API_KEY'), model: prop_('GEMINI_MODEL') || 'gemini-3.5-flash-lite', team: !!prop_('TEAM_KEY') });
  } catch (err) { return out_({ error: String(err.message || err) }); }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (body.action === 'ai') return out_(ai_(body));
    if (body.action === 'library') return out_(library_(body));
    if (body.action === 'fetch') return out_(fetchUrl_(body.url));
    return out_({ error: 'Unknown action' });
  } catch (err) { return out_({ error: String(err.message || err) }); }
}

// ------------------------------------------------------------------ fetch
const PRIVATE_ = [/^localhost$/i, /^127\./, /^10\./, /^192\.168\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^0\./, /\.internal$/i, /\.local$/i];

function fetchUrl_(url) {
  if (!url) return { error: 'Add a link.' };
  const m = String(url).match(/^(https?):\/\/([^\/:?#]+)/i);
  if (!m) return { error: 'Only http(s) links can be fetched.' };
  if (PRIVATE_.some(function (rx) { return rx.test(m[2]); })) return { error: 'Private network addresses are not allowed.' };
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, validateHttpsCertificates: true,
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SamvardhanHydroAnalyzer/1.0)', 'Accept': 'text/html,application/pdf,*/*' } });
  const code = res.getResponseCode();
  if (code >= 400) return { error: 'The site answered ' + code + '.', status: code };
  const blob = res.getBlob();
  const bytes = blob.getBytes();
  if (bytes.length > MAX_BYTES) return { error: 'File is larger than 20 MB; download it and upload it instead.' };
  const ctype = String((res.getHeaders()['Content-Type'] || res.getHeaders()['content-type'] || blob.getContentType() || '')).toLowerCase();
  const isPdf = ctype.indexOf('pdf') >= 0 || (bytes.length > 4 && bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70);
  if (isPdf) return { kind: 'pdf', url: url, bytes: bytes.length, base64: Utilities.base64Encode(bytes) };
  const html = blob.getDataAsString('UTF-8');
  const title = decode_((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [, ''])[1]).trim();
  return { kind: 'html', url: url, title: title, text: htmlToText_(html).slice(0, 400000), links: extractLinks_(html, url) };
}

function decode_(s) {
  return String(s).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCharCode(parseInt(h, 16)); }).replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); });
}

function htmlToText_(html) {
  return decode_(String(html)
    .replace(/<(script|style|noscript|svg|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/section|\/article|\/td|\/th)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

function absUrl_(href, base) {
  href = decode_(href).trim();
  if (/^https?:\/\//i.test(href)) return href;
  if (/^(mailto|tel|javascript):/i.test(href)) return null;
  const origin = base.match(/^https?:\/\/[^\/]+/i)[0];
  if (href.indexOf('//') === 0) return base.split(':')[0] + ':' + href;
  if (href.charAt(0) === '/') return origin + href;
  const dir = base.replace(/[?#].*$/, '').replace(/\/[^\/]*$/, '/');
  return (/^https?:\/\/[^\/]+$/i.test(dir) ? dir + '/' : dir) + href;
}

const DOC_HINT_ = /prospectus|report|annual|rating|rationale|dpr|feasibility|financial|investor|download|notice|agm|quarter|disclosure|project|ppa|licen[cs]e|about|progress|construction|company|overview|profile|team|group|salient|technical|feature|scheme|promoter|board|news/i;

function extractLinks_(html, base) {
  const out = [], seen = {};
  const host = (base.match(/^https?:\/\/([^\/]+)/i) || [, ''])[1];
  const re = /<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) && out.length < 60) {
    const href = absUrl_(m[1], base);
    if (!href || seen[href]) continue;
    const text = htmlToText_(m[2]).slice(0, 120);
    const isPdf = /\.pdf(\?|$)/i.test(href);
    const sameSite = (href.match(/^https?:\/\/([^\/]+)/i) || [, ''])[1] === host;
    if (isPdf || (sameSite && DOC_HINT_.test(href + ' ' + text))) {
      seen[href] = true;
      out.push({ href: href, text: text || href.split('/').pop(), pdf: isPdf });
    }
  }
  return out.sort(function (a, b) { return Number(b.pdf) - Number(a.pdf); });
}

// ------------------------------------------------------------------ AI (Gemini)
function gemini_(payload) {
  const key = prop_('GEMINI_API_KEY');
  const model = prop_('GEMINI_MODEL') || 'gemini-3.5-flash-lite';
  const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(key), {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true });
  const data = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() >= 400) throw new Error((data.error && data.error.message) || ('Gemini error ' + res.getResponseCode()));
  return data;
}

function textOf_(data) {
  const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
  return parts.map(function (p) { return p.text || ''; }).join('');
}

function parseJson_(text) {
  const t = String(text || '').replace(/```json|```/g, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < 0) throw new Error('The AI did not return structured data.');
  return JSON.parse(t.slice(a, b + 1));
}

function ai_(body) {
  if (!prop_('GEMINI_API_KEY')) return { error: 'AI is not switched on. Add GEMINI_API_KEY in the Apps Script project settings.' };
  const spec = String(body.fieldSpec || '');
  if (body.mode === 'extract') {
    const prompt = 'You extract facts about a Nepali hydropower project from a document (prospectus, DPR, rating rationale, annual report or web page).\n' +
      'Return ONLY a JSON object {"fields": {...}} using these keys. Omit a key if the document does not state it; never guess.\n' +
      'For each key give {"value": <value>, "quote": "<short exact quote from the document, max 25 words>"}.\n' +
      'Money must be converted to NPR crore (1 arba = 100 crore; 1 billion = 100 crore; 1 million = 0.1 crore). Convert Bikram Sambat dates to AD.\n' +
      'Keys:\n' + spec + '\n\nDOCUMENT (' + (body.source || 'document') + '):\n' + String(body.text || '').slice(0, 180000);
    return parseJson_(textOf_(gemini_({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } })));
  }
  if (body.mode === 'research') {
    const who = [body.name, body.company ? 'developer ' + body.company : '', body.district ? 'in ' + body.district + ' district' : ''].filter(String).join(', ');
    const prompt = 'Research the Nepali hydropower project: ' + who + '.\n' +
      'Search the web (project/company website, SEBON prospectus, ICRA Nepal or CARE Ratings Nepal rating rationale, NEA/DoED notices, ShareSansar, Merolagani, Kathmandu Post, Kantipur, Republica, B360).\n' +
      'Find: capacity, type, district, annual and dry-season energy, project cost, debt-equity, interest rate, PPA status/date/modality (take-or-pay vs take-and-pay), RCOD and any extensions, generation licence dates, financial closure and lead bank, construction progress, substation/transmission status and NEA curtailment ("contingency"), credit rating, promoter group and its operating projects/MW and delivery record, floods/landslides, local disputes, litigation, cost overruns, rights issues.\n' +
      'Also list 3-6 comparable Nepali hydropower projects (similar size/type/region) with their published capacity, cost and energy.\n' +
      'Return ONLY a JSON object:\n' +
      '{"fields": {<key>: {"value": ..., "quote": "...", "url": "..."}},\n' +
      ' "findings": [{"kind": "flag"|"strength", "pillar": "financial"|"technical"|"offtake"|"promoter"|"location"|"size"|"investment", "severity": "high"|"medium", "label": "...", "detail": "...", "url": "...", "date": "YYYY-MM"}],\n' +
      ' "peers": [{"name": "...", "mw": n, "type": "ROR"|"PROR"|"Storage"|"", "district": "...", "costCr": n, "energyGWh": n, "year": n, "source": "url"}],\n' +
      ' "summary": "3 sentences"}\n' +
      'Field keys you may use:\n' + spec + '\nOnly include facts you found in sources, each with its URL. Prefer the most recent information and say when facts conflict.';
    const data = gemini_({ contents: [{ role: 'user', parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0.2 } });
    const out = parseJson_(textOf_(data));
    const chunks = ((((data.candidates || [])[0] || {}).groundingMetadata) || {}).groundingChunks || [];
    out.sources = chunks.map(function (c) { return c.web; }).filter(Boolean).map(function (w) { return { url: w.uri, title: w.title }; });
    return out;
  }
  return { error: 'Unknown AI mode' };
}

// ------------------------------------------------------------------ team library (JSON files in Drive)
function folder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('LIBRARY_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* recreate below */ } }
  const f = DriveApp.createFolder(LIBRARY_FOLDER);
  props.setProperty('LIBRARY_FOLDER_ID', f.getId());
  return f;
}

function library_(body) {
  const key = prop_('TEAM_KEY');
  if (!key) return { error: 'Team library is not set up. Add TEAM_KEY in the Apps Script project settings.' };
  if (body.key !== key) return { error: 'Wrong team key.' };
  const folder = folder_();
  if (body.op === 'list') {
    const items = [], it = folder.getFilesByType('application/json');
    while (it.hasNext()) { try { items.push(JSON.parse(it.next().getBlob().getDataAsString())); } catch (e) { /* skip unreadable */ } }
    items.sort(function (a, b) { return String(b.savedAt).localeCompare(String(a.savedAt)); });
    return { items: items };
  }
  if (body.op === 'save') {
    const rec = body.record;
    if (!rec || !/^[a-z0-9-]{6,64}$/i.test(rec.id || '')) return { error: 'Record needs an id.' };
    rec.savedAt = new Date().toISOString();
    const json = JSON.stringify(rec);
    if (json.length > 2000000) return { error: 'Record too large.' };
    const name = rec.id + '.json';
    const existing = folder.getFilesByName(name);
    if (existing.hasNext()) existing.next().setContent(json);
    else folder.createFile(name, json, 'application/json');
    return { ok: true, id: rec.id };
  }
  if (body.op === 'delete') {
    if (!/^[a-z0-9-]{6,64}$/i.test(body.id || '')) return { error: 'Missing id.' };
    const files = folder.getFilesByName(body.id + '.json');
    while (files.hasNext()) files.next().setTrashed(true);
    return { ok: true };
  }
  return { error: 'Unknown library operation' };
}
