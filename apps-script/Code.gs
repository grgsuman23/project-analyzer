/**
 * Samvardhan Hydropower Project Analyzer — free backend on Google Apps Script.
 *
 * What it does for the website (hosted on GitHub Pages):
 *   GET  ?action=ping                 -> { ok, ai, model, team }
 *   GET  ?action=fetch&url=...        -> web page as text + document links, or PDF as base64
 *   POST {action:"ai", mode:"extract"|"research", ...}   -> Gemini extraction / grounded web research
 *   GET  ?action=shared -> every shared analysis, view only, no key
 *   POST {action:"library", op:"list"|"save"|"delete", key, record|id} -> shared team library (JSON files in your Drive)
 *   GET  ?action=ratings&q=name1|name2 -> rating rationales from CARE Ratings Nepal, ICRA Nepal, Infomerics Nepal
 *   GET  ?action=group&q=name1|name2|SYMBOL -> listed group companies with EPS, book value, P/E, dividend (Merolagani)
 *
 * Setup (once):
 *   1. script.google.com > New project > paste this file (and appsscript.json via Project Settings > Show manifest).
 *   2. Project Settings > Script properties: add
 *        GEMINI_API_KEY  (optional, free from aistudio.google.com — switches on AI research)
 *        GEMINI_MODEL    (optional, default gemini-3.5-flash-lite)
 *        TEAM_KEY        (optional, any passphrase — switches on the shared team library)
 *        RESEARCH_MODE   (optional, "bing" = skip Google Search grounding and always search Bing + read pages)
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
    if (p.action === 'ratings') return out_(ratings_(String(p.q || '').split('|')));
    if (p.action === 'group') return out_(group_(String(p.q || '').split('|')));
    if (p.action === 'shared') return out_({ items: sharedItems_().map(publicCopy_) });
    if (p.action === 'ipo') return out_(ipo_(String(p.q || '').split('|')));
    return out_({ ok: true, shared: true, ai: !!prop_('GEMINI_API_KEY'), model: prop_('GEMINI_MODEL') || 'gemini-3.5-flash-lite', team: !!prop_('TEAM_KEY') });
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
  // JSON (a site's data feed pasted as a link): turn it into "Label: value" lines
  if (ctype.indexOf('json') >= 0 || /^\s*[\[{]/.test(html)) {
    try { const lines = []; jsonToText_(JSON.parse(html), '', lines, 0); return { kind: 'html', url: url, title: url.split('/').pop(), text: lines.join('\n').slice(0, 400000), links: pdfLinks_(html) }; } catch (e) { /* not JSON after all */ }
  }
  const title = decode_((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [, ''])[1]).trim();
  const text = htmlToText_(html);
  // Single-page apps send an empty shell and load their content from a JSON API with JavaScript.
  if (text.length < 400 && /<script[^>]+src=/i.test(html)) {
    try {
      const spa = spa_(html, url);
      if (spa && spa.text.length > text.length) return { kind: 'html', url: url, title: title, text: (title + '\n' + spa.text).slice(0, 400000), links: spa.links, spa: spa.endpoints };
    } catch (e) { /* fall back to the shell */ }
  }
  return { kind: 'html', url: url, title: title, text: text.slice(0, 400000), links: extractLinks_(html, url) };
}

// ---- single-page apps: find the JSON API the page's JavaScript calls, and read it
const SKIP_EP_ = /login|logout|auth|token|register|signup|sign-up|subscribe|newsletter|admin|upload|delete|contact|apply|otp|password|user|cart|checkout|search|captcha|track|analytics|popup|testimonial|partner|gallery|social|career|vacanc/i;
function humanize_(k) {
  const w = String(k).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_\-]+/g, ' ').trim().toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
}
function jsonToText_(v, k, lines, depth) {
  if (depth > 8 || lines.length > 6000 || v === null || v === undefined) return;
  if (Array.isArray(v)) { v.forEach(function (x) { jsonToText_(x, k, lines, depth + 1); }); return; }
  if (typeof v === 'object') {
    // {label: "Installed Capacity", value: "31 MW"} -> "Installed Capacity: 31 MW"
    const lk = ['label', 'title', 'name', 'key', 'heading'].filter(function (x) { return typeof v[x] === 'string'; })[0];
    const vk = ['value', 'count', 'number', 'stat', 'figure', 'amount'].filter(function (x) { return v[x] !== undefined && v[x] !== null && typeof v[x] !== 'object'; })[0];
    if (lk && vk && Object.keys(v).length <= 8) { lines.push(String(v[lk]).trim() + ': ' + String(v[vk]).trim() + (typeof v.unit === 'string' ? ' ' + v.unit : (typeof v.suffix === 'string' ? v.suffix : ''))); return; }
    Object.keys(v).forEach(function (kk) {
      if (/^(_id|__v|id|uuid|slug|created_?at|updated_?at|display_?order|order|image|images|image_?url|thumbnail|gallery|tags|icon|color|is_?featured|is_?active|status_code|password|token)$/i.test(kk)) return;
      jsonToText_(v[kk], kk, lines, depth + 1);
    });
    lines.push('');
    return;
  }
  let s = String(v);
  if (/^https?:\/\//i.test(s) && !/\.pdf(\?|$)/i.test(s)) return;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) s = s.slice(0, 10);
  if (/<[a-z][\s\S]*>/i.test(s)) s = htmlToText_(s);
  if (!s.trim() || /^(true|false)$/.test(s)) return;
  const label = k && !/^\d+$/.test(k) ? humanize_(k) : '';
  if (s.length > 160 || s.indexOf('\n') >= 0) { if (label) lines.push(label); lines.push(s); }
  else lines.push(label ? label + ': ' + s : s);
}
function pdfLinks_(text) {
  const out = [], seen = {};
  (String(text).match(/https?:\/\/[^"'\s<>]+\.pdf(?:\?[^"'\s<>]*)?/gi) || []).forEach(function (u) {
    u = u.replace(/\\\//g, '/');
    if (!seen[u] && out.length < 20) { seen[u] = true; out.push({ href: u, text: decodeURIComponent(u.split('/').pop().split('?')[0]), pdf: true }); }
  });
  return out;
}
function spa_(html, pageUrl) {
  const origin = pageUrl.match(/^https?:\/\/[^\/]+/i)[0];
  const host = origin.replace(/^https?:\/\//, '');
  const srcs = [];
  html.replace(/<script[^>]+src\s*=\s*["']([^"']+\.m?js[^"']*)["']/gi, function (_, src) { const u = absUrl_(src, pageUrl); if (u && u.indexOf(origin) === 0 && srcs.length < 3) srcs.push(u); return _; });
  if (!srcs.length) return null;
  const opt = { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SamvardhanHydroAnalyzer/1.0)' } };
  const get = function (urls) { return UrlFetchApp.fetchAll(urls.map(function (u) { return Object.assign({ url: u }, opt); })).map(function (r) { return r.getResponseCode() < 400 ? r.getContentText() : ''; }); };
  let js = get(srcs);
  // lazily-loaded chunks named in the main bundle ("assets/HomeIndex-Dtm_m79R.js"); prefer content pages
  const chunks = {};
  js.join('\n').replace(/["'`(\/]((?:assets\/|static\/js\/|_next\/static\/chunks\/)?[\w.-]+\.js)["'`)]/g, function (_, f) { chunks[f.split('/').pop()] = 1; return _; });
  const base = srcs[0].replace(/[^\/]+$/, '');
  const names = Object.keys(chunks).filter(function (n) { return !/^vendor|^index|polyfill|runtime|framework|motion|icon/i.test(n); })
    .sort(function (a, b) { const r = /project|home|about|salient|feature|progress|cms|invest|overview|detail|report|download|notice/i; return Number(r.test(b)) - Number(r.test(a)); }).slice(0, 25);
  if (names.length) js = js.concat(get(names.map(function (n) { return base + n; })));
  const all = js.join('\n');
  // API bases: absolute ".../api/v1" URLs, else this origin + "/api/v1"
  const bases = {};
  (all.match(/https?:\/\/[a-z0-9.-]+(?::\d+)?\/api(?:\/v\d+)?(?=["'`\/])/gi) || []).forEach(function (b) { if (!PRIVATE_.some(function (rx) { return rx.test(b.replace(/^https?:\/\/|[:\/].*$/g, '')); })) bases[b] = 1; });
  // bare API host + version path assembled in code: "api.example.com" … "/api/v1"
  const ver = (all.match(/["'`](\/api(?:\/v\d+)?)\/?["'`]/) || [, ''])[1];
  (all.match(/["'`](?:https?:\/\/)?((?:api|cms|admin|backend|server|data)[a-z0-9-]*\.[a-z0-9.-]+\.[a-z]{2,})(?=["'`\/])/gi) || []).forEach(function (h) {
    const hh = h.replace(/^["'`]/, '').replace(/^https?:\/\//, '');
    if (!PRIVATE_.some(function (rx) { return rx.test(hh); })) bases['https://' + hh + ver] = 1;
  });
  if (!Object.keys(bases).length && ver) bases[origin + ver] = 1;
  const baseList = Object.keys(bases).filter(function (b) { return b.indexOf(host.replace(/^www\./, '')) >= 0; }).concat(Object.keys(bases)).filter(function (b, i, a) { return a.indexOf(b) === i; }).slice(0, 2);
  if (!baseList.length) return null;
  // endpoint paths used with GET: api.get("/projects"), `${API}/projects?…`, fetch(`${base}/hero-stats`)
  const eps = {};
  const add = function (pth) {
    pth = pth.replace(/^\/+|\/+$/g, '').replace(/^api\/v\d+\//, '');
    if (!pth || pth.length >= 60 || /[:${}]/.test(pth) || SKIP_EP_.test(pth)) return;
    if (!/^[a-z0-9][a-z0-9_\/-]*$/.test(pth)) return; // REST paths are lower-case; drops library internals like "resetApiState"
    if (/^(queries|mutations|invalidation|subscriptions|config|content-type|undefined|null|json|text|true|false|default)$/.test(pth)) return;
    eps[pth] = 1;
  };
  all.replace(/\.get\(\s*[`'"]\/?([a-z][a-z0-9_\/-]{2,60})[`'"?]/gi, function (_, p) { add(p); return _; });
  all.replace(/\$\{[\w.$]{1,60}\}\/([a-z][a-z0-9_\/-]{2,60})[`?'"]/gi, function (_, p) { add(p); return _; });
  all.replace(/\/api\/v\d+\/([a-z][a-z0-9_\/-]{2,60})[`?'"]/gi, function (_, p) { add(p); return _; });
  all.replace(/\burl\s*:\s*[`'"]\/([a-z][a-z0-9_\/-]{2,60})[`'"?]/gi, function (_, p) { add(p); return _; }); // RTK Query / axios config
  all.replace(/=>\s*[`'"]\/([a-z][a-z0-9_\/-]{2,60})[`'"?]/g, function (_, p) { add(p); return _; }); // query: () => "/hero-stats"
  // resource-name lists (e.g. RTK Query tagTypes: ["projects","hero-stats","project-progress", …]) – tried last
  (all.match(/\[\s*(?:"[a-z][a-z0-9-]{2,40}"\s*,\s*){3,}"[a-z][a-z0-9-]{2,40}"\s*\]/g) || []).forEach(function (arr) { (arr.match(/"([a-z][a-z0-9-]{2,40})"/g) || []).forEach(function (q) { add(q.replace(/"/g, '')); }); });
  const pri = /project|salient|feature|progress|construction|company|about|stat|hero|investor|report|download|notice|milestone|brochure|overview|financial/i;
  const list = Object.keys(eps).sort(function (a, b) { return Number(pri.test(b)) - Number(pri.test(a)); }).slice(0, 30);
  if (!list.length) return null;
  const urls = list.map(function (p) { return baseList[0] + '/' + p; });
  const res = UrlFetchApp.fetchAll(urls.map(function (u) { return Object.assign({ url: u, headers: { 'Accept': 'application/json', 'User-Agent': opt.headers['User-Agent'] } }, { muteHttpExceptions: true }); }));
  const lines = [], used = [], linkText = [];
  res.forEach(function (r, i) {
    if (r.getResponseCode() >= 400) return;
    const body = r.getContentText();
    if (body.length > 3000000 || !/^\s*[\[{]/.test(body)) return;
    try { const before = lines.length; lines.push('## ' + humanize_(list[i].replace(/\//g, ' '))); jsonToText_(JSON.parse(body), '', lines, 0); if (lines.length - before > 2) { used.push(list[i]); linkText.push(body); } else lines.length = before; } catch (e) { /* skip */ }
  });
  if (!used.length) return null;
  return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n'), links: pdfLinks_(linkText.join('\n')), endpoints: used };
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

// ------------------------------------------------------------------ credit ratings (CARE / ICRA / Infomerics)
const GENERIC_ = /^(hydro|hydropower|hydroelectric|power|energy|limited|ltd|pvt|private|company|co|khola|nadi|project|jalvidyut|jal|vidyut|urja|nepal|the|and|of|upper|lower|small|mini|bikas|development|group|plant|scheme|hpp|hep)$/i;
function tokens_(name) { return String(name || '').replace(/\./g, '').toLowerCase().split(/[^a-z0-9]+/).filter(function (t) { return t.length > 1 && !GENERIC_.test(t); }); }
const LEGAL_ = /^(limited|ltd|pvt|private|company|co|the|and|of|development|dev|plc|inc)$/;
function words_(name) {
  return String(name || '').toLowerCase().replace(/\./g, '').split(/[^a-z0-9]+/)
    .map(function (w) { return /^(hydropower|hydroelectric|hydroelectricity|jalvidyut|hydel)$/.test(w) ? 'hydro' : w; })
    .filter(function (w) { return w && !LEGAL_.test(w); })
    .filter(function (w, i, a) { return a.indexOf(w) === i; });
}
function getJson_(url) {
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SamvardhanHydroAnalyzer/1.0)', 'Accept': 'application/json' } });
  if (res.getResponseCode() >= 400) return null;
  try { return JSON.parse(res.getContentText()); } catch (e) { return null; }
}
function wpMedia_(host, agency, q) {
  const arr = getJson_('https://' + host + '/wp-json/wp/v2/media?per_page=20&_fields=date,title,source_url,mime_type&search=' + encodeURIComponent(q)) || [];
  return arr.filter(function (m) { return /pdf/i.test(m.mime_type || m.source_url || '') && !/\/2023\/08\//.test(m.source_url); })
    .map(function (m) { return { agency: agency, title: decode_((m.title && m.title.rendered) || ''), date: String(m.date || '').slice(0, 10), url: m.source_url }; });
}
function ratings_(names) {
  const toks = {};
  names.forEach(function (n) { tokens_(n).forEach(function (t) { toks[t] = 1; }); });
  const keys = Object.keys(toks);
  if (!keys.length) return { error: 'Give a company or project name.' };
  const queries = [keys.slice(0, 2).join(' ')].concat(keys.slice(0, 3));
  const seen = {}, out = [];
  const add = function (r) { if (r.url && !seen[r.url]) { seen[r.url] = 1; out.push(r); } };
  queries.forEach(function (q) {
    const care = getJson_('https://www.careratingsnepal.com/api/content/company/listing?limit=8&page=1&search=' + encodeURIComponent(q));
    ((care && care.items) || []).forEach(function (it) {
      const u = String(it.latestPrPdfUrl || '');
      add({ agency: 'CARE Ratings Nepal', company: it.companyName, title: it.latestPr || it.companyName, date: String(it.latestPrDate || it.publishedAt || '').slice(0, 10), url: u ? (/^https?:/.test(u) ? u : 'https://' + u.replace(/^\/+/, '')) : '' });
    });
    wpMedia_('www.icranepal.com', 'ICRA Nepal', q).forEach(add);
    wpMedia_('infomericsnepal.com', 'Infomerics Nepal', q).forEach(add);
  });
  // score by how many of the distinctive name tokens appear in the title/company
  out.forEach(function (r) {
    const hay = (String(r.company || '') + ' ' + r.title).toLowerCase().replace(/\./g, '');
    r.match = keys.filter(function (t) { return hay.indexOf(t) >= 0; }).length / keys.length;
  });
  const good = out.filter(function (r) { return r.match > 0; });
  good.sort(function (a, b) { return b.match - a.match || String(b.date).localeCompare(String(a.date)); });
  return { query: keys, items: good.slice(0, 15) };
}

// ------------------------------------------------------------------ SEBON IPO lists (pipeline + approved)
// SEBON publishes these as PDFs; the browser reads the PDFs (pdf.js) and searches them for the company.
function sebonList_(path) {
  const res = UrlFetchApp.fetch('https://www.sebon.gov.np/' + path, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SamvardhanHydroAnalyzer/1.0)' } });
  if (res.getResponseCode() >= 400) return [];
  const html = res.getContentText();
  const rows = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  const out = [];
  rows.forEach(function (r) {
    const href = (r.match(/href="([^"]+\.pdf)"/i) || [, ''])[1];
    if (!href) return;
    const cells = (r.match(/<td[^>]*>([\s\S]*?)<\/td>/gi) || []).map(function (c) { return decode_(c.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); });
    out.push({ title: cells[0] || '', date: cells[1] || '', url: /^https?:/.test(href) ? href : 'https://www.sebon.gov.np' + (href.charAt(0) === '/' ? '' : '/') + href });
  });
  return out;
}
function sebon_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('sebon_ipo');
  if (hit) return JSON.parse(hit);
  const r = { pipeline: sebonList_('ipo-pipeline').slice(0, 2), approved: sebonList_('ipo-approved').slice(0, 2), asOf: new Date().toISOString().slice(0, 10) };
  try { cache.put('sebon_ipo', JSON.stringify(r), 21600); } catch (e) { /* ignore */ }
  return r;
}
function ipo_(names) {
  const g = group_(names);
  const listed = (g.items || []).filter(function (x) { return x.found; })[0] || null;
  return { listed: listed, sebon: listed ? null : sebon_() };
}

// ------------------------------------------------------------------ listed group companies (Merolagani)
function companyList_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('mero_list');
  if (hit) return JSON.parse(hit);
  const arr = getJson_('https://merolagani.com/handlers/AutoSuggestHandler.ashx?type=Company') || [];
  const list = arr.map(function (x) { const m = String(x.l || '').match(/^(\S+)\s+\((.*)\)\s*$/); return m ? [m[1], m[2]] : null; }).filter(Boolean);
  try { cache.put('mero_list', JSON.stringify(list), 21600); } catch (e) { /* too large to cache: fine */ }
  return list;
}
function num_(t, re) { const m = t.match(re); return m ? parseFloat(m[1].replace(/,/g, '')) : null; }
function companyDetail_(sym) {
  const res = UrlFetchApp.fetch('https://merolagani.com/CompanyDetail.aspx?symbol=' + encodeURIComponent(sym), { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SamvardhanHydroAnalyzer/1.0)' } });
  if (res.getResponseCode() >= 400) return null;
  const t = htmlToText_(res.getContentText()).replace(/\s+/g, ' ');
  const fy = (t.match(/EPS\s+-?[\d,.]+\s*\((FY:[^)]*)\)/i) || [, ''])[1];
  return {
    sector: (t.match(/Sector\s+([A-Za-z &]+?)\s+Shares Outstanding/i) || [, ''])[1],
    eps: num_(t, /EPS\s+(-?[\d,.]+)/i), epsPeriod: fy,
    pe: num_(t, /P\/E Ratio\s+(-?[\d,.]+)/i), bookValue: num_(t, /Book Value\s+(-?[\d,.]+)/i), pbv: num_(t, /PBV\s+(-?[\d,.]+)/i),
    dividendPct: num_(t, /% Dividend\s+(-?[\d,.]+)/i), dividendFY: (t.match(/% Dividend\s+-?[\d,.]+\s*\((FY:[^)]*)\)/i) || [, ''])[1],
    marketCap: num_(t, /Market Capitalization\s+([\d,.]+)/i), ltp: num_(t, /Market Price\s+([\d,.]+)/i),
  };
}
function group_(names) {
  const list = companyList_();
  const out = [];
  names.map(function (n) { return String(n).trim(); }).filter(String).slice(0, 12).forEach(function (n) {
    let hit = null;
    if (/^[A-Z0-9]{2,10}$/.test(n)) hit = list.find(function (c) { return c[0] === n; });
    if (!hit) {
      // compare word sets: hydro/hydropower/jalvidyut are the same word; legal words are dropped.
      // "Peoples Power" must NOT match "Peoples Hydropower" (different companies).
      const q = words_(n);
      if (q.length) {
        let best = null, bestExtra = 99;
        list.forEach(function (c) {
          const nm = c[1].toLowerCase();
          if (!/hydro|power|energy|urja|jalvidyut|vidyut/.test(nm)) return;
          const w = words_(c[1]);
          if (!q.every(function (t) { return w.indexOf(t) >= 0; })) return;
          const extra = w.length - q.length;
          if (extra <= 1 && extra < bestExtra) { bestExtra = extra; best = c; }
        });
        hit = best;
      }
    }
    if (!hit) { out.push({ query: n, found: false }); return; }
    const d = companyDetail_(hit[0]) || {};
    const url = 'https://merolagani.com/CompanyDetail.aspx?symbol=' + hit[0];
    // Merolagani also has pages for companies whose IPO is still pending: no price, no market cap -> not listed yet
    if (!(d.ltp > 0) && !(d.marketCap > 0)) { out.push({ query: n, found: false, notTrading: true, symbol: hit[0], name: hit[1], url: url }); return; }
    out.push(Object.assign({ query: n, found: true, symbol: hit[0], name: hit[1], url: url }, d));
  });
  return { items: out };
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
    if (prop_('RESEARCH_MODE') !== 'bing') {
      try {
        const data = gemini_({ contents: [{ role: 'user', parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0.2 } });
        const out = parseJson_(textOf_(data));
        const chunks = ((((data.candidates || [])[0] || {}).groundingMetadata) || {}).groundingChunks || [];
        out.sources = chunks.map(function (c) { return c.web; }).filter(Boolean).map(function (w) { return { url: w.uri, title: w.title }; });
        out.method = 'google-grounding';
        return out;
      } catch (err) {
        // free keys often have no quota for Google Search grounding: fall back to Bing + reading the pages
        if (!/quota|exceeded|not supported|permission|grounding|429|RESOURCE_EXHAUSTED/i.test(String(err.message))) throw err;
      }
    }
    return researchViaSearch_(body, spec);
  }
  return { error: 'Unknown AI mode' };
}

// ------------------------------------------------------------------ free research: Bing results -> fetch pages -> Gemini reads them
function bingLinks_(query) {
  const res = UrlFetchApp.fetch('https://www.bing.com/search?setlang=en&count=10&q=' + encodeURIComponent(query), {
    muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'en-US,en' } });
  if (res.getResponseCode() >= 400) return [];
  const html = res.getContentText();
  const out = [], re = /<li class="b_algo"[\s\S]*?<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) && out.length < 8) {
    let href = decode_(m[1]);
    const u = href.match(/[?&]u=a1([^&]+)/);
    if (/bing\.com\/ck\//.test(href) && u) { try { href = Utilities.newBlob(Utilities.base64DecodeWebSafe(u[1].replace(/\./g, '='))).getDataAsString(); } catch (e) { continue; } }
    if (!/^https?:\/\//.test(href) || /bing\.com|microsoft\.com|msn\.com/.test(href)) continue;
    out.push({ url: href, title: htmlToText_(m[2]).slice(0, 140) });
  }
  return out;
}

function researchViaSearch_(body, spec) {
  const name = body.name || body.company || '';
  const queries = [
    '"' + name + '" hydropower',
    name + ' hydropower CARE Ratings Nepal OR ICRA Nepal rating',
    name + ' hydropower RCOD OR PPA OR "financial closure" sharesansar OR merolagani',
    (body.company || name) + ' promoter hydropower projects',
  ];
  const seen = {}, picked = [];
  queries.forEach(function (q) { bingLinks_(q).forEach(function (l) { const k = l.url.replace(/#.*$/, ''); if (!seen[k] && picked.length < 10) { seen[k] = 1; picked.push(l); } }); });
  if (!picked.length) return { error: 'Web search found no pages for this project. Try the company name, or paste a link.' };
  const parts = [], used = [];
  let budget = 160000, pdfs = 0;
  picked.forEach(function (l) {
    if (budget <= 0) return;
    try {
      const res = UrlFetchApp.fetch(l.url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SamvardhanHydroAnalyzer/1.0)' } });
      if (res.getResponseCode() >= 400) return;
      const blob = res.getBlob(), bytes = blob.getBytes();
      const isPdf = /pdf/i.test(String(res.getHeaders()['Content-Type'] || '')) || (bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70);
      if (isPdf) {
        if (pdfs >= 3 || bytes.length > 6 * 1024 * 1024) return;
        pdfs++;
        parts.push({ text: '\n=== SOURCE (PDF): ' + l.url + ' ===' });
        parts.push({ inline_data: { mime_type: 'application/pdf', data: Utilities.base64Encode(bytes) } });
      } else {
        const t = htmlToText_(blob.getDataAsString('UTF-8')).slice(0, Math.min(25000, budget));
        if (t.length < 200) return;
        budget -= t.length;
        parts.push({ text: '\n=== SOURCE: ' + l.url + ' ===\n' + t });
      }
      used.push(l);
    } catch (e) { /* skip unreachable page */ }
  });
  if (!used.length) return { error: 'Search results could not be opened. Paste the project links instead.' };
  const prompt = 'You are researching the Nepali hydropower project: ' + [body.name, body.company, body.district].filter(String).join(', ') + '.\n' +
    'Use ONLY the sources below (web pages and PDFs, each starting with its URL). Ignore sources about other projects.\n' +
    'Find: capacity, type, district, annual and dry-season energy, project cost, debt-equity, interest rate, PPA status/date/modality, original RCOD and any extensions (rcodOriginal = RCOD first agreed in the PPA), current RCOD, financial closure and lead bank, construction progress, substation/transmission status and NEA curtailment, credit rating (exact grade and agency), promoter group, its operating projects/MW, whether group companies are loss-making, floods, disputes, litigation, cost overruns.\n' +
    'Return ONLY JSON: {"fields": {<key>: {"value": ..., "quote": "short exact quote", "url": "source url"}}, "findings": [{"kind": "flag"|"strength", "pillar": "financial"|"technical"|"offtake"|"promoter"|"location"|"size"|"investment", "severity": "high"|"medium", "label": "...", "detail": "...", "url": "...", "date": "YYYY-MM"}], "peers": [], "summary": "3 sentences"}\n' +
    'Field keys you may use:\n' + spec + '\nNever guess; every value must come from a source and carry its URL.';
  const data = gemini_({ contents: [{ role: 'user', parts: [{ text: prompt }].concat(parts) }], generationConfig: { responseMimeType: 'application/json', temperature: 0.1 } });
  const out = parseJson_(textOf_(data));
  out.sources = used.map(function (l) { return { url: l.url, title: l.title }; });
  out.method = 'bing+read';
  return out;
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

function sharedItems_() {
  const items = [], it = folder_().getFilesByType('application/json');
  while (it.hasNext()) { try { items.push(JSON.parse(it.next().getBlob().getDataAsString())); } catch (e) { /* skip unreadable */ } }
  items.sort(function (a, b) { return String(b.savedAt).localeCompare(String(a.savedAt)); });
  return items;
}
// What anyone with the link may read. Figures stay; the name of, and quotes from, a privately uploaded file do not.
function publicCopy_(rec) {
  const r = JSON.parse(JSON.stringify(rec));
  (r.docs || []).forEach(function (d) {
    if (d.url || ['pdf', 'text', 'html'].indexOf(d.kind) < 0) return;
    d.name = 'Uploaded document';
    Object.keys(d.fields || {}).forEach(function (k) { if (d.fields[k]) { d.fields[k].snippet = ''; d.fields[k].source = d.name; } });
    // signals the owner dismissed are left out, since dismissals are matched on the quote being removed
    const state = r.evidenceState || {};
    d.evidence = (d.evidence || []).filter(function (e) {
      const key = d.id + ':' + (e.rule || e.label) + ':' + String(e.snippet || '').slice(0, 40);
      const keep = state[key] !== false; delete state[key];
      e.snippet = ''; e.source = d.name;
      return keep;
    });
  });
  return r;
}
function library_(body) {
  const key = prop_('TEAM_KEY');
  if (!key) return { error: 'Team library is not set up. Add TEAM_KEY in the Apps Script project settings.' };
  if (body.key !== key) return { error: 'Wrong team key.' };
  const folder = folder_();
  if (body.op === 'list') {
    return { items: sharedItems_() };
  }
  if (body.op === 'save') {
    const rec = body.record;
    if (!rec || !/^[a-z0-9-]{6,64}$/i.test(rec.id || '')) return { error: 'Record needs an id.' };
    if (isNaN(Date.parse(rec.savedAt || ''))) rec.savedAt = new Date().toISOString();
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
