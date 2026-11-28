import { describe, expect, it } from 'vitest';
import { analyzeRawAssets } from '../src/core/analysis/analyzeBuild.ts';
import { compareBuilds } from '../src/core/comparison/compareBuilds.ts';
import { generateJsonReport } from '../src/core/reports/jsonReport.ts';
import { generateMarkdownReport } from '../src/core/reports/markdownReport.ts';

describe('Report Generators (JSON & Markdown)', () => {
  const secretSourceToken = 'UNIQUE_RAW_SOURCE_CONTENT_SHOULD_NOT_APPEAR_IN_REPORT';

  const report = analyzeRawAssets(
    [
      {
        relativePath: 'assets/main.js',
        content: Buffer.from(`export const x = "${secretSourceToken}";\n`.repeat(30)),
      },
      {
        relativePath: 'assets/theme.css',
        content: Buffer.from('body { background: #090d16; }\n'.repeat(20)),
      },
    ],
    {
      buildName: 'report-test-build',
      budget: {
        totalRawBytes: 500,
      },
    },
  );

  it('produces valid JSON with exact metrics and never leaks raw file contents', () => {
    const jsonStr = generateJsonReport(report);
    expect(jsonStr).not.toContain(secretSourceToken);

    const parsed = JSON.parse(jsonStr);
    expect(parsed.tool).toBe('BundleScope');
    expect(parsed.buildName).toBe('report-test-build');
    expect(parsed.summary.totalAssets).toBe(2);
    expect(parsed.summary.totalRawBytes).toBe(report.summary.totalRawBytes);
    expect(parsed.budgetEvaluation.overallStatus).toBe('FAIL');
  });

  it('produces valid Markdown containing summary tables, budget results, and caveats', () => {
    const md = generateMarkdownReport(report);
    expect(md).toContain('# BundleScope Build Audit: report-test-build');
    expect(md).toContain('## Summary Metrics');
    expect(md).toContain('## Asset Category Distribution');
    expect(md).toContain('## Performance Budget Evaluation (FAIL)');
    expect(md).toContain('`assets/main.js`');
    expect(md).toContain('does not directly measure real-world page load time');
    expect(md).not.toContain(secretSourceToken);
  });

  it('includes comparison deltas in both JSON and Markdown exports when provided', () => {
    const baseline = analyzeRawAssets(
      [{ relativePath: 'assets/main.js', content: Buffer.from('export const x = 1;\n') }],
      { buildName: 'baseline-build' },
    );
    const diff = compareBuilds(baseline, report);

    const jsonCombined = JSON.parse(generateJsonReport(report, diff));
    expect(jsonCombined.comparison.baselineName).toBe('baseline-build');
    expect(jsonCombined.comparison.added.map((a: { relativePath: string }) => a.relativePath)).toContain(
      'assets/theme.css',
    );

    const mdCombined = generateMarkdownReport(report, diff);
    expect(mdCombined).toContain('## Build Comparison (baseline-build vs report-test-build)');
    expect(mdCombined).toContain('Largest Size Increases');
  });

  it('does not fabricate metrics when reporting on an empty build', () => {
    const emptyReport = analyzeRawAssets([], { buildName: 'empty-build' });
    const md = generateMarkdownReport(emptyReport);

    expect(emptyReport.summary.totalAssets).toBe(0);
    expect(emptyReport.summary.totalRawBytes).toBe(0);
    expect(emptyReport.summary.largestAsset).toBeNull();
    expect(md).toContain('No assets found in this build.');
  });
});
