import { describe, expect, it } from 'vitest';
import { analyzeRawAssets } from '../src/core/analysis/analyzeBuild.ts';
import { compareBuilds } from '../src/core/comparison/compareBuilds.ts';
import type { BuildAnalysisReport } from '../src/core/types/index.ts';

describe('Build Comparator', () => {
  const baseline = analyzeRawAssets(
    [
      { relativePath: 'assets/app.js', content: Buffer.from('export const v = 1;\n'.repeat(200)) },
      { relativePath: 'assets/styles.css', content: Buffer.from('body { margin: 0; }\n'.repeat(150)) },
      { relativePath: 'assets/legacy.js', content: Buffer.from('export const old = true;\n'.repeat(80)) },
      { relativePath: 'index.html', content: Buffer.from('<!doctype html><html></html>') },
    ],
    { buildName: 'v1' },
  );

  const current = analyzeRawAssets(
    [
      { relativePath: 'assets/app.js', content: Buffer.from('export const v = 2; console.log(v);\n'.repeat(400)) },
      { relativePath: 'assets/styles.css', content: Buffer.from('body { margin: 0; }\n'.repeat(60)) },
      { relativePath: 'assets/charts.js', content: Buffer.from('export function draw() {}\n'.repeat(250)) },
      { relativePath: 'index.html', content: Buffer.from('<!doctype html><html></html>') },
    ],
    { buildName: 'v2' },
  );

  it('detects added assets accurately', () => {
    const diff = compareBuilds(baseline, current);
    expect(diff.added.map((a) => a.relativePath)).toEqual(['assets/charts.js']);
    expect(diff.added[0].previousRawBytes).toBe(0);
    expect(diff.added[0].currentRawBytes).toBeGreaterThan(0);
    expect(diff.added[0].rawDiffBytes).toBe(diff.added[0].currentRawBytes);
  });

  it('detects removed assets accurately', () => {
    const diff = compareBuilds(baseline, current);
    expect(diff.removed.map((a) => a.relativePath)).toEqual(['assets/legacy.js']);
    expect(diff.removed[0].currentRawBytes).toBe(0);
    expect(diff.removed[0].rawDiffBytes).toBe(-diff.removed[0].previousRawBytes);
    expect(diff.removed[0].rawDiffPercent).toBe(-100);
  });

  it('detects modified (increased & decreased) and unchanged assets accurately', () => {
    const diff = compareBuilds(baseline, current);
    const appMod = diff.modified.find((m) => m.relativePath === 'assets/app.js');
    const cssMod = diff.modified.find((m) => m.relativePath === 'assets/styles.css');

    expect(appMod?.status).toBe('increased');
    expect(appMod!.rawDiffBytes).toBeGreaterThan(0);
    expect(cssMod?.status).toBe('decreased');
    expect(cssMod!.rawDiffBytes).toBeLessThan(0);
    expect(diff.unchanged.map((u) => u.relativePath)).toEqual(['index.html']);
  });

  it('computes aggregate raw, gzip, brotli, JS, and CSS diffs accurately', () => {
    const diff = compareBuilds(baseline, current);
    expect(diff.totals.raw.diffBytes).toBe(
      current.summary.totalRawBytes - baseline.summary.totalRawBytes,
    );
    expect(diff.totals.gzip.diffBytes).toBe(
      current.summary.totalGzipBytes - baseline.summary.totalGzipBytes,
    );
    expect(diff.totals.brotli.diffBytes).toBe(
      current.summary.totalBrotliBytes - baseline.summary.totalBrotliBytes,
    );
    expect(diff.totals.javascript.status).toBe('Increased');
    expect(diff.totals.css.status).toBe('Decreased');
    expect(diff.largestIncreases[0].relativePath).toBe('assets/app.js');
  });

  it('does not guess asset identity by size when hashed filenames change', () => {
    const sameContent = Buffer.from('console.log("identical content");');
    const b1 = analyzeRawAssets([{ relativePath: 'assets/app.aaa111.js', content: sameContent }]);
    const b2 = analyzeRawAssets([{ relativePath: 'assets/app.bbb222.js', content: sameContent }]);

    const diff = compareBuilds(b1, b2);
    expect(diff.removed.map((r) => r.relativePath)).toEqual(['assets/app.aaa111.js']);
    expect(diff.added.map((a) => a.relativePath)).toEqual(['assets/app.bbb222.js']);
    expect(diff.modified).toHaveLength(0);
    expect(diff.limitationNote).toMatch(/normalized relative path/i);
  });

  it('throws a clear error when baseline snapshot is missing or malformed', () => {
    expect(() =>
      compareBuilds(null as unknown as BuildAnalysisReport, current),
    ).toThrow(/baseline/i);
    expect(() =>
      compareBuilds({} as unknown as BuildAnalysisReport, current),
    ).toThrow(/baseline/i);
  });
});
