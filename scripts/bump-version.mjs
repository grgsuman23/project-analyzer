// Stamps every module URL with ?v=<version> so a new release is fetched at once instead of
// waiting out the browser / GitHub Pages cache. Run before each commit:  node scripts/bump-version.mjs
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const root = new URL("..", import.meta.url).pathname;
const v = process.argv[2] || new Date().toISOString().replace(/\D/g, "").slice(0, 12);
const stamp = (s) => s.replace(/(from\s+"\.\/[\w-]+\.js)(?:\?v=\w+)?(")/g, `$1?v=${v}$2`).replace(/(import\("\.\/[\w-]+\.js)(?:\?v=\w+)?("\))/g, `$1?v=${v}$2`);
for (const f of readdirSync(root + "assets/js").filter((x) => x.endsWith(".js"))) {
  const p = root + "assets/js/" + f; const s = readFileSync(p, "utf8"); const t = stamp(s); if (t !== s) writeFileSync(p, t);
}
let html = readFileSync(root + "index.html", "utf8");
html = html.replace(/(src="assets\/js\/(?:app|config)\.js)(?:\?v=\w+)?(")/g, `$1?v=${v}$2`).replace(/(href="assets\/css\/styles\.css)(?:\?v=\w+)?(")/g, `$1?v=${v}$2`);
writeFileSync(root + "index.html", html);
let sw = readFileSync(root + "sw.js", "utf8");
sw = sw.replace(/const CACHE = "[^"]+"/, `const CACHE = "hydro-analyzer-${v}"`);
writeFileSync(root + "sw.js", sw);
console.log("version", v);
