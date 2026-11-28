import { describe, expect, it } from 'vitest';
import { analyzeRawAssets } from '../src/core/analysis/analyzeBuild.ts';
import { evaluateBudgets } from '../src/core/budgets/evaluateBudgets.ts';

describe('Performance Budget Evaluator', () => {
  const sampleReport = analyzeRawAssets([
    { relativePath: 'assets/vendor.js', content: Buffer.alloc(120_000, 'a') },
    { relativePath: 'assets/app.js', content: Buffer.alloc(50_000, 'b') },
    { relativePath: 'assets/styles.css', content: Buffer.alloc(30_000, 'c') },
  ]);

  it('evaluates a passing budget when all configured rules are within limits', () => {
    const result = evaluateBudgets(sampleReport, {
      totalRawBytes: 250_000,
      totalGzipBytes: 50_000,
      totalBrotliBytes: 50_000,
      maxJavaScriptBytes: 200_000,
      maxCssBytes: 40_000,
      maxSingleAssetBytes: 150_000,
    });

    expect(result.overallStatus).toBe('PASS');
    expect(result.configuredCount).toBe(6);
    expect(result.passedCount).toBe(6);
    expect(result.failedCount).toBe(0);
    expect(result.unconfiguredCount).toBe(0);
  });

  it('evaluates failed aggregate thresholds with exact exceeded bytes and top contributors', () => {
    const result = evaluateBudgets(sampleReport, {
      totalRawBytes: 150_000,
      maxJavaScriptBytes: 100_000,
    });

    expect(result.overallStatus).toBe('FAIL');
    expect(result.failedCount).toBe(2);

    const rawRule = result.rules.find((r) => r.id === 'totalRawBytes')!;
    expect(rawRule.status).toBe('FAIL');
    expect(rawRule.exceededByBytes).toBe(200_000 - 150_000);
    expect(rawRule.topContributors[0].relativePath).toBe('assets/vendor.js');
    expect(rawRule.suggestion).toBeTruthy();

    const jsRule = result.rules.find((r) => r.id === 'maxJavaScriptBytes')!;
    expect(jsRule.status).toBe('FAIL');
    expect(jsRule.exceededByBytes).toBe(170_000 - 100_000);
  });

  it('never marks missing or disabled budgets as PASS', () => {
    const partial = evaluateBudgets(sampleReport, {
      maxCssBytes: 50_000,
      totalRawBytes: null,
    });

    expect(partial.overallStatus).toBe('PASS');
    expect(partial.configuredCount).toBe(1);
    expect(partial.unconfiguredCount).toBe(5);

    const rawRule = partial.rules.find((r) => r.id === 'totalRawBytes')!;
    expect(rawRule.status).toBe('NOT_CONFIGURED');
    expect(rawRule.limitBytes).toBeNull();

    const emptyEval = evaluateBudgets(sampleReport, {});
    expect(emptyEval.overallStatus).toBe('NOT_CONFIGURED');
    expect(emptyEval.passedCount).toBe(0);
    expect(emptyEval.rules.every((r) => r.status === 'NOT_CONFIGURED')).toBe(true);
  });

  it('flags individual asset ceiling violations under maxSingleAssetBytes', () => {
    const result = evaluateBudgets(sampleReport, {
      maxSingleAssetBytes: 100_000,
    });

    expect(result.overallStatus).toBe('FAIL');
    const singleRule = result.rules.find((r) => r.id === 'maxSingleAssetBytes')!;
    expect(singleRule.status).toBe('FAIL');
    expect(singleRule.actualBytes).toBe(120_000);
    expect(singleRule.exceededByBytes).toBe(20_000);
    expect(singleRule.topContributors.map((c) => c.relativePath)).toEqual(['assets/vendor.js']);
  });
});
