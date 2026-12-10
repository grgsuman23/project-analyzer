# Samvardhan Hydropower Project Analyzer

A website for Samvardhan Capital Management's team to assess Nepali hydropower projects (mainly promoter-share opportunities). It reads a project's documents and public information, then gives:

- an **investability score (0–100)** with a benchmark: **investable from 65, strong from 78**, conditional 50–64, not investable below 50
- **knock-outs** that override the score (no signed PPA, take-and-pay PPA, RCOD passed, DSCR below 1.0x, licence expired, default rating)
- **strengths, red flags and watch points** across seven pillars: Financial · Technical · Offtake & regulatory · Promoter track record · Geographic location · Project size · Investment terms
- a **financial model** (revenue, royalty, tax holiday, debt service, DSCR, equity IRR, your IRR at your entry price, payback) with seven stress tests
- **peer comparison** against published Nepali projects and every analysis your team saves
- a **client report** (print / save as PDF) in Samvardhan blue and red

## Where the data comes from

| Source | How |
|---|---|
| Prospectus, DPR / project report, ICRA Nepal or CARE Ratings Nepal rationale, annual report | Upload the PDF (scanned PDFs: “Run OCR”) |
| Project / company website | Paste the URL — documents linked on the site are listed to pull in one click |
| Report links, news articles | Paste the URL |
| The wider internet | “Research on the web (AI)” — searches for PPA, RCOD, rating, promoter record, floods, disputes, and suggests peers |
| Anything else | Paste text or type into the form (your entries override extracted values) |

Every extracted figure is tagged with its source and the sentence it came from.

## Deploy (GitHub + Netlify)

1. Push this folder to a GitHub repository.
2. In Netlify, open the project **samvardhan-hydro-analyzer** → *Project configuration → Build & deploy → Link repository*, and pick the repo. No build command is needed (`netlify.toml` handles it).
3. Optional environment variables (*Project configuration → Environment variables*):
   - `GEMINI_API_KEY` — switches on web research and AI document reading. Free key from Google AI Studio.
   - `GEMINI_MODEL` — defaults to `gemini-2.5-flash`.
   - `TEAM_KEY` — any passphrase; enables the shared **team library** (stored in Netlify Blobs). Share it with colleagues, who enter it under *Method & settings*.

Without these variables everything else works: uploads, link fetching, scoring, peers, report, and the per-browser library.

## Project layout

```
index.html, assets/css, assets/js       static site (no build step)
assets/js/engine.js                     scoring, financial model, peer statistics
assets/js/benchmarks.js                 thresholds, curves, district risk lists, seed peers, policy notes
assets/js/extract.js                    regex extraction from documents + red-flag signal scan
netlify/functions/fetch.mjs             /api/fetch   — fetch web pages / PDFs (blocks private addresses)
netlify/functions/ai.mjs                /api/ai      — Gemini extraction + grounded web research
netlify/functions/library.mjs           /api/library — team library in Netlify Blobs
tests/                                  npm test (node --test)
```

## Keeping it current

Policy context and thresholds were set in December 2026 (NEA Rs 8.40 / 4.80 tariff, take-or-pay debate, PPA queue, curtailment, 3-year promoter lock-in). All thresholds, weights, model assumptions and district hazard lists are editable in **Method & settings**; the defaults live in `assets/js/benchmarks.js`.

*For internal analysis and discussion; not investment advice.*
