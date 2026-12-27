# Samvardhan Hydropower Project Analyzer

A website for Samvardhan Capital Management's team to assess Nepali hydropower projects (mainly promoter-share opportunities). It reads a project's documents and public information, then gives:

- an **investability score (0–100)** with a benchmark: **investable from 65, strong from 78**, conditional 50–64, not investable below 50
- **knock-outs** that override the score (no signed PPA, take-and-pay PPA, RCOD passed, DSCR below 1.0x, licence expired, default rating)
- **strengths, red flags and watch points** across seven pillars: Financial · Technical · Offtake & regulatory · Promoter track record · Geographic location · Project size · Investment terms
- a **financial model** (revenue, royalty, tax holiday, debt service, DSCR, equity IRR, your IRR at your entry price, payback) with seven stress tests
- **peer comparison** against published Nepali projects and every analysis your team saves
- a **client report** (print / save as PDF) in Samvardhan blue and red

Everything is free to run: the website is on **GitHub Pages** and the optional backend is a **Google Apps Script** web app.

## Where the data comes from

| Source | How | Needs backend? |
|---|---|---|
| Prospectus, DPR / project report, ICRA Nepal or CARE Ratings Nepal rationale, annual report | Upload the PDF (scanned PDFs: “Run OCR”) | No |
| Pasted text, manual entries | Paste / type (your entries override extracted values) | No |
| Project / company website | Paste the URL — documents linked on the site are listed to pull in one click | Yes |
| Report links, news articles | Paste the URL | Yes |
| The wider internet | “Research on the web (AI)” — PPA, RCOD, rating, promoter record, floods, disputes, plus suggested peers | Yes + Gemini key |
| Shared team library | Anyone with the link can view; “Save to library” shares automatically from a browser holding the team key | Yes + team key to add, change or delete |

Every extracted figure is tagged with its source and the sentence it came from.

## Website setup (GitHub Pages)

1. Repo **Settings → Pages**.
2. *Build and deployment → Source:* **Deploy from a branch**; *Branch:* **main**, folder **/ (root)** → **Save**.
3. After a minute the site is live at **https://grgsuman23.github.io/project-analyzer/**. Every push to `main` updates it.

## Backend setup (Google Apps Script)

About five minutes, once. Free; runs under your Google account.

1. Go to **script.google.com → New project**, name it *Hydro Analyzer Backend*.
2. Replace the contents of `Code.gs` with [`apps-script/Code.gs`](apps-script/Code.gs).
3. *Project Settings* (gear) → tick **Show "appsscript.json" manifest file** → open `appsscript.json` in the editor and replace it with [`apps-script/appsscript.json`](apps-script/appsscript.json).
4. *Project Settings → Script properties* → add any of:
   - `GEMINI_API_KEY` — free key from **aistudio.google.com** (switches on web research and AI document reading)
   - `GEMINI_MODEL` — optional, defaults to `gemini-3.5-flash-lite`
   - `TEAM_KEY` — any passphrase; switches on the shared team library (saved as JSON files in a Drive folder *Hydro Analyzer Library*)
5. **Deploy → New deployment →** type **Web app**; *Execute as:* **Me**; *Who has access:* **Anyone** → **Deploy** → authorise → copy the **Web app URL** (ends in `/exec`).
6. Connect the website:
   - for yourself: *Method & settings → Backend URL*, paste the URL;
   - for the whole team: put the URL in [`assets/js/config.js`](assets/js/config.js) and push.

After changing `Code.gs` later, use **Deploy → Manage deployments → Edit → New version** so the same URL keeps working.

## Project layout

```
index.html, assets/css, assets/js       static site (no build step) — GitHub Pages
assets/js/engine.js                     scoring, financial model, peer statistics
assets/js/benchmarks.js                 thresholds, curves, district risk lists, seed peers, policy notes
assets/js/extract.js                    regex extraction from documents + red-flag signal scan
assets/js/config.js                     team-wide backend URL
apps-script/Code.gs                     backend: link fetching, Gemini AI, team library in Drive
tests/                                  npm test (node --test)
```

## Keeping it current

Policy context and thresholds were set in December 2026 (NEA Rs 8.40 / 4.80 tariff, take-or-pay debate, PPA queue, curtailment, 3-year promoter lock-in). All thresholds, weights, model assumptions and district hazard lists are editable in **Method & settings**; the defaults live in `assets/js/benchmarks.js`.

*For internal analysis and discussion; not investment advice.*

## Releasing an update

Run `node scripts/bump-version.mjs` before committing. It stamps the script URLs with a new version so browsers load the update at once.

## Release 55
- Score, verdict and key figures now head the page; each project opens in full-width sections (Overview, Returns, Peers, Evidence, Sources and data, Assumptions).
- New: scheme profile, what costs the score most, questions for the promoter, missing-figure list, what-if sliders, price guide and exit table.
- The buyer's return now assumes the price is paid today: operating plants count only the years left, plants under construction wait for COD.
- A finding repeated in several documents is penalised once; duplicate copies of a report are dropped; library peers are rescored on current rules.
