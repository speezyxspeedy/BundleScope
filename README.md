# BundleScope

**Understand every byte in your build.**

BundleScope is a local, production-grade JavaScript and frontend build analyzer. It measures real raw, Gzip, and Brotli byte sizes using Node.js `zlib`, parses Vite, esbuild, and Webpack build metadata, visualizes bundle composition with a proportional interactive treemap, compares snapshots across releases, enforces configurable performance budgets, and exports deterministic JSON and Markdown audit reports through both a web dashboard and a full CLI.

> **Important Measurement Scope**: BundleScope measures **static build assets** on disk or in memory. It does **not** directly measure real-world page load time, JavaScript runtime execution, network latency, or Core Web Vitals (LCP, INP, CLS).

---

## Features

- **Real Compression Measurement**: Computes actual Gzip (level 6) and Brotli (quality 6) byte sizes via Node.js `node:zlib` — never estimates or hardcoded multipliers.
- **Automatic Build Metadata Detection**: Parses Vite `manifest.json`, esbuild `metafile.json`, and Webpack `stats.json` to map entry points, dynamic chunks, shared chunks, and input-to-output contributions. Clearly labels file-level analysis when metadata is absent.
- **Interactive Squarified Treemap**: Custom SVG treemap where rectangle area is strictly proportional to raw file size, featuring category grouping, hover metrics, category zoom, reset zoom, click-to-inspect drawer, and a synchronized sortable table.
- **Asset Explorer**: Search, sort, and filter every file by asset category, path, or minimum size with tabular numerals and single-asset budget checks.
- **Build Comparison**: Import a baseline JSON snapshot to detect added, removed, modified, and unchanged assets using normalized relative file paths, with a diverging category delta chart and biggest regression breakdown.
- **Performance Budgets**: Configure ceilings for Total Raw, Total Gzip, Total Brotli, Total JavaScript, Total CSS, and Maximum Single Asset size. Unconfigured rules are explicitly reported as `NOT_CONFIGURED` and never marked as passed.
- **Deterministic Reports**: Export clean JSON snapshots (re-importable for future comparisons) and pull-request-ready Markdown audit summaries.
- **Unified CLI (`bundlescope`)**: Run the exact same core analysis engine from terminal or CI pipelines with non-zero exit codes on configured budget failures.

---

## Interface Screens

- **Overview**: KPI summary (Total Assets, Raw, Gzip, Brotli, Largest Asset, Budget Status), proportional category distribution bar and table, Top 10 Largest Assets, large-asset warnings, and session history.
- **Analysis Workspace**: Drag-and-drop build folder or file upload, staged file review with removal controls, metadata pre-detection hints, and one-click execution against local synthetic sample builds.
- **Asset Explorer**: High-density searchable, filterable, sortable table with slide-over asset detail inspector.
- **Treemap**: Proportional custom SVG treemap with category zoom, hover tooltips, and click-to-inspect details.
- **Build Comparison**: Baseline snapshot importer/exporter, total delta cards, category difference chart, and added/removed/modified asset tabs.
- **Performance Budgets**: Interactive threshold editor with per-rule toggles, violation contributor lists, and actionable optimization suggestions.
- **Reports**: Live Markdown and JSON previews with copy and download actions.

---

## Architecture

Both the web application and the CLI share a single, pure TypeScript core engine under `src/core/`:

```text
React UI (src/pages, src/components)
   │
   ▼
Local Express API (src/server — bound to 127.0.0.1 locally)
   │
   ▼
Shared Analysis Engine (src/core)
   ├── scanner/        assetScanner.ts, fileClassifier.ts
   ├── compression/    compressionAnalyzer.ts (Node.js zlib)
   ├── metadata/       metadataDetector.ts, viteParser.ts, esbuildParser.ts, webpackParser.ts
   ├── analysis/       analyzeBuild.ts, assetMetrics.ts
   ├── comparison/     compareBuilds.ts
   ├── budgets/        evaluateBudgets.ts
   └── reports/        jsonReport.ts, markdownReport.ts
   ▲
   │
CLI (src/cli — Commander.js)
```

---

## Installation & Running Locally

### Prerequisites

- Node.js 20+ (tested on Node.js 22)
- npm 9+

### Install Dependencies

```bash
npm install
```

### Start Development Server (Web UI + Local API)

```bash
npm run dev
```

By default on local workstations, the server binds to `127.0.0.1:3000`.

### Production Build & Start

```bash
npm run build
NODE_ENV=production npm start
```

### Other Scripts

```bash
npm run test    # Run Vitest unit, API, and CLI test suite
npm run lint    # Strict TypeScript type-checking (tsc --noEmit)
npm run clean   # Cross-platform cleanup (Windows / macOS / Linux)
npm run cli -- --help
```

---

## CLI Usage

Run the CLI directly via `npm run cli -- <command>` or link `bundlescope` globally (`npm link`):

```bash
# Analyze a build directory with formatted terminal output
npm run cli -- analyze ./samples/vite-app-v1

# Output deterministic JSON snapshot
npm run cli -- analyze ./samples/vite-app-v1 --format json --out baseline.json

# Generate a Markdown audit report
npm run cli -- analyze ./samples/vite-app-v1 --format markdown --out report.md

# Analyze and compare against a previous baseline JSON snapshot
npm run cli -- analyze ./samples/vite-app-v2 --compare baseline.json

# Evaluate performance budgets (exits with code 1 if any configured rule fails)
npm run cli -- analyze ./samples/vite-app-v2 --budget ./samples/budget.json

# Compare two previously exported JSON snapshots
npm run cli -- compare baseline.json current.json --format markdown
```

---

## Supported Metadata Formats

BundleScope automatically inspects JSON files in your build output:

| Format | Typical Filenames | Extracted Information |
| :--- | :--- | :--- |
| **Vite Manifest** | `manifest.json`, `.vite/manifest.json` | Entry chunks (`isEntry`), dynamic chunks (`isDynamicEntry`), static/dynamic import graph, shared chunks, CSS/asset links, source entries |
| **esbuild Metafile** | `metafile.json`, `meta.json` | Output entry points (`entryPoint`), `bytesInOutput` source module contributions, static & dynamic imports, `cssBundle` |
| **Webpack Stats** | `stats.json`, `webpack-stats.json` | Entrypoints, initial vs async chunks, parent/child chunk relationships, module sizes per chunk |

When no supported metadata file is present, BundleScope explicitly labels the report as **File-Level Asset Analysis** and never fabricates import relationships.

---

## Compression Methodology

### Raw vs. Gzip vs. Brotli

- **Raw Size**: Exact uncompressed byte length of the file as written to disk. Relevant to disk footprint and JavaScript parsing/compilation cost in the browser.
- **Gzip Size**: Byte length after `zlib.gzipSync` at **level 6**. Widely supported baseline HTTP transfer compression.
- **Brotli Size**: Byte length after `zlib.brotliCompressSync` at **quality 6**. Modern HTTPS transfer compression that typically achieves smaller text asset payloads than Gzip.

> **Disclaimer**: Compression values are measured locally using BundleScope's deterministic Node.js `zlib` settings (Gzip level 6, Brotli quality 6). Actual over-the-wire transfer sizes may vary depending on your CDN, reverse proxy, or static pre-compression pipeline (for example, Brotli quality 11 pre-compressed assets).

---

## Performance Budgets

Example `budget.json` (all values in bytes):

```json
{
  "totalRawBytes": 600000,
  "totalGzipBytes": 260000,
  "totalBrotliBytes": 220000,
  "maxJavaScriptBytes": 420000,
  "maxCssBytes": 80000,
  "maxSingleAssetBytes": 220000
}
```

- Every configured threshold is evaluated as `PASS` (`actual <= limit`) or `FAIL` (`actual > limit`).
- Missing or `null` thresholds are explicitly reported as `NOT_CONFIGURED` and never counted as passed.
- Failing builds return exit code `1` in the CLI for CI gating.

---

## Example Report Output

```markdown
# BundleScope Build Audit: Vite Dashboard Build (v2 Regression)

| Metric | Value |
| :--- | ---: |
| Total Assets | 10 |
| Total Raw Size | 773.32 KB (791878 B) |
| Total Gzip Size | 310.12 KB (59.9% saved) |
| Total Brotli Size | 272.45 KB (64.8% saved) |
```

*(Exact values are computed dynamically from real file bytes on every run.)*

---

## Testing

BundleScope includes 35+ Vitest test cases across 8 test suites:

- `tests/scanner.test.ts` — Directory scanning, nested paths, Windows path normalization, traversal blocking, executable filtering, and JS non-execution verification.
- `tests/compression.test.ts` — Exact Gzip and Brotli verification against `node:zlib`, zero-byte files, binary entropy assets, and savings math.
- `tests/metadata.test.ts` — Vite, esbuild, and Webpack parsers, invalid JSON resilience, and missing optional fields.
- `tests/comparison.test.ts` — Added/removed/modified/unchanged detection, aggregate diffs, hash-rename safety, and missing baseline validation.
- `tests/budgets.test.ts` — Passing, failing, partial/unconfigured rules, and single-asset ceilings.
- `tests/reports.test.ts` — Valid JSON/Markdown output, comparison embedding, and source non-leakage.
- `tests/cli.test.ts` — Analyze, compare, JSON/Markdown file outputs, invalid directory handling, and non-zero budget failure subprocess exit codes.
- `tests/api.test.ts` — Local Express routes, multipart upload handling, Zod validation, and path traversal rejection.

Run the entire suite with:

```bash
npm test
```

---

## Security Model

All uploaded and scanned files are treated strictly as untrusted binary data:

- **Zero Code Execution**: BundleScope never executes uploaded JavaScript, never evaluates source code, never imports uploaded bundles as modules, and never runs build scripts or shell commands from file content.
- **Path Traversal Protection**: All uploaded and scanned paths are normalized and validated to reject `..` segments, null bytes, Windows drive letters, and symlinks pointing outside the target directory.
- **In-Memory Processing**: Web uploads use `multer.memoryStorage()` with strict file count (500), per-file (25 MB), and total payload (100 MB) limits. Uploaded build files are never persisted to disk and raw source contents are never returned in API responses or logs.
- **Local-First Architecture**: Local API binds to `127.0.0.1` by default. No cloud uploads, no external analytics, and no third-party API calls.

---

## Known Limitations

- **Hashed Filenames in Comparisons**: Because BundleScope matches assets strictly by normalized relative path and never guesses equivalence from file size, content-hashed filename changes (e.g., `app.a1b2.js` -> `app.c3d4.js`) appear as removed and added rather than modified.
- **Static Analysis Only**: BundleScope inspects build output bytes and bundler metadata; it does not execute code in a browser or measure network waterfalls or Core Web Vitals.
- **Source Map Module Attribution**: Without bundler metadata (`metafile.json` or `stats.json`), per-module breakdown inside minified chunks is not inferred from `.map` files.

## Future Improvements

- Source map (`*.js.map`) VLQ decoding for module-level byte attribution without bundler metafiles.
- Optional hash-stripping matcher toggle for build comparisons with explicit confidence indicators.
- Historical trend storage in local SQLite/JSON project directories for multi-commit tracking.
