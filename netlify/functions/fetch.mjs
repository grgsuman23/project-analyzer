// GET /api/fetch?url=...  — fetches a public web page or PDF for the browser (avoids CORS).
// HTML comes back as clean text plus the document links found on the page (prospectus, reports,
// rating rationale...). PDFs come back as base64 for pdf.js in the browser.
export const config = { path: "/api/fetch" };

const MAX_BYTES = 25 * 1024 * 1024;
const PRIVATE = [/^localhost$/i, /^127\./, /^10\./, /^192\.168\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^0\./, /^\[?::1\]?$/, /^\[?f[cd][0-9a-f]{2}:/i, /\.internal$/i, /\.local$/i];

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

function checkUrl(u) {
  let url;
  try { url = new URL(u); } catch { throw new Error("That is not a valid link."); }
  if (!/^https?:$/.test(url.protocol)) throw new Error("Only http(s) links can be fetched.");
  if (PRIVATE.some((rx) => rx.test(url.hostname))) throw new Error("Private network addresses are not allowed.");
  return url;
}

const decode = (s) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));

function htmlToText(html) {
  return decode(
    html
      .replace(/<(script|style|noscript|svg|iframe)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/section|\/article|\/td|\/th)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  ).replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

const DOC_HINT = /prospectus|report|annual|rating|rationale|dpr|feasibility|financial|investor|download|notice|agm|quarter|disclosure|project|ppa|licen[cs]e/i;

function extractLinks(html, base) {
  const out = [], seen = new Set();
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let href;
    try { href = new URL(decode(m[1]), base).href; } catch { continue; }
    if (!/^https?:/.test(href) || seen.has(href)) continue;
    const text = htmlToText(m[2]).slice(0, 120);
    const isPdf = /\.pdf(\?|$)/i.test(href);
    const sameSite = new URL(href).hostname === new URL(base).hostname;
    if (isPdf || (sameSite && DOC_HINT.test(href + " " + text))) {
      seen.add(href);
      out.push({ href, text: text || href.split("/").pop(), pdf: isPdf });
    }
    if (out.length >= 60) break;
  }
  return out.sort((a, b) => Number(b.pdf) - Number(a.pdf));
}

async function fetchFollow(url, hops = 5) {
  let current = url;
  for (let i = 0; i <= hops; i++) {
    checkUrl(current);
    const res = await fetch(current, {
      redirect: "manual",
      headers: { "user-agent": "Mozilla/5.0 (compatible; SamvardhanHydroAnalyzer/1.0)", accept: "text/html,application/pdf,*/*" },
      signal: AbortSignal.timeout(20000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { current = new URL(res.headers.get("location"), current).href; continue; }
    return { res, finalUrl: current };
  }
  throw new Error("Too many redirects.");
}

export default async (req) => {
  const target = new URL(req.url).searchParams.get("url");
  if (!target) return json({ error: "Add ?url=" }, 400);
  try {
    checkUrl(target);
    const { res, finalUrl } = await fetchFollow(target);
    if (!res.ok) return json({ error: `The site answered ${res.status}.`, status: res.status }, 502);
    const len = Number(res.headers.get("content-length") || 0);
    if (len > MAX_BYTES) return json({ error: "File is larger than 25 MB; download it and upload it instead." }, 413);
    const ctype = (res.headers.get("content-type") || "").toLowerCase();
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) return json({ error: "File is larger than 25 MB; download it and upload it instead." }, 413);
    const isPdf = ctype.includes("pdf") || buf.subarray(0, 5).toString() === "%PDF-";
    if (isPdf) return json({ kind: "pdf", url: finalUrl, bytes: buf.length, base64: buf.toString("base64") });
    const html = buf.toString("utf8");
    const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [, ""])[1]).trim();
    return json({ kind: "html", url: finalUrl, title, text: htmlToText(html).slice(0, 400000), links: extractLinks(html, finalUrl) });
  } catch (e) {
    return json({ error: e.name === "TimeoutError" ? "The site took too long to answer." : e.message }, 400);
  }
};
