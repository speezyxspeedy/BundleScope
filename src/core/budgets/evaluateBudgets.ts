import type {
  AnalyzedAsset,
  BudgetContributor,
  BudgetEvaluationResult,
  BudgetRuleId,
  BudgetRuleResult,
  BudgetStatus,
  BuildAnalysisReport,
  PerformanceBudgetConfig,
} from '../types/index.ts';

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

interface RuleDefinition {
  id: BudgetRuleId;
  label: string;
  getActualBytes: (report: BuildAnalysisReport) => number;
  getContributors: (assets: AnalyzedAsset[], actualBytes: number) => BudgetContributor[];
  buildSuggestion: (contributors: BudgetContributor[], limitBytes: number) => string;
}

function topNContributors(
  assets: AnalyzedAsset[],
  getBytes: (a: AnalyzedAsset) => number,
  denominator: number,
  limit = 5,
): BudgetContributor[] {
  return [...assets]
    .sort((a, b) => getBytes(b) - getBytes(a))
    .slice(0, limit)
    .filter((a) => getBytes(a) > 0)
    .map((a) => {
      const bytes = getBytes(a);
      return {
        relativePath: a.relativePath,
        category: a.category,
        bytes,
        sharePercent: denominator > 0 ? roundTo((bytes / denominator) * 100, 2) : 0,
      };
    });
}

const RULE_DEFINITIONS: RuleDefinition[] = [
  {
    id: 'totalRawBytes',
    label: 'Total Raw Bundle Size',
    getActualBytes: (r) => r.summary.totalRawBytes,
    getContributors: (assets, total) => topNContributors(assets, (a) => a.rawBytes, total),
    buildSuggestion: (contributors) =>
      contributors.length > 0
        ? `Audit the largest assets starting with "${contributors[0].relativePath}" (${contributors[0].sharePercent}% of total raw size). Remove unused dependencies, optimize media, or defer non-critical assets.`
        : 'Reduce overall output footprint by trimming unused assets and dependencies.',
  },
  {
    id: 'totalGzipBytes',
    label: 'Total Gzip Compressed Size',
    getActualBytes: (r) => r.summary.totalGzipBytes,
    getContributors: (assets, total) => topNContributors(assets, (a) => a.gzipBytes, total),
    buildSuggestion: (contributors) =>
      contributors.length > 0
        ? `Focus on "${contributors[0].relativePath}" which accounts for ${contributors[0].sharePercent}% of Gzip transfer size. Binary media and large vendor bundles dominate compressed payloads.`
        : 'Reduce high-entropy and large text payloads to lower Gzip transfer size.',
  },
  {
    id: 'totalBrotliBytes',
    label: 'Total Brotli Compressed Size',
    getActualBytes: (r) => r.summary.totalBrotliBytes,
    getContributors: (assets, total) => topNContributors(assets, (a) => a.brotliBytes, total),
    buildSuggestion: (contributors) =>
      contributors.length > 0
        ? `Inspect "${contributors[0].relativePath}" (${contributors[0].sharePercent}% of Brotli total). Consider code splitting, tree-shaking, or converting PNG/JPEG media to AVIF/WebP.`
        : 'Trim total compressed asset payloads across bundles and static media.',
  },
  {
    id: 'maxJavaScriptBytes',
    label: 'Total JavaScript Size (Raw)',
    getActualBytes: (r) => r.summary.totalJavaScriptBytes,
    getContributors: (assets, total) =>
      topNContributors(
        assets.filter((a) => a.category === 'JavaScript'),
        (a) => a.rawBytes,
        total,
      ),
    buildSuggestion: (contributors) =>
      contributors.length > 0
        ? `Split or trim "${contributors[0].relativePath}" (${contributors[0].sharePercent}% of JavaScript). Use dynamic import() for route-level chunks and replace heavy libraries with leaner alternatives.`
        : 'Apply tree-shaking and route-based code splitting to reduce JavaScript output.',
  },
  {
    id: 'maxCssBytes',
    label: 'Total CSS Size (Raw)',
    getActualBytes: (r) => r.summary.totalCssBytes,
    getContributors: (assets, total) =>
      topNContributors(
        assets.filter((a) => a.category === 'CSS'),
        (a) => a.rawBytes,
        total,
      ),
    buildSuggestion: (contributors) =>
      contributors.length > 0
        ? `Purge unused selectors in "${contributors[0].relativePath}" (${contributors[0].sharePercent}% of CSS) and verify CSS minification is enabled in your bundler.`
        : 'Enable CSS minification and purge unused style rules.',
  },
  {
    id: 'maxSingleAssetBytes',
    label: 'Maximum Single Asset Size (Raw)',
    getActualBytes: (r) => r.summary.largestAsset?.rawBytes ?? 0,
    getContributors: (assets, largestBytes) =>
      topNContributors(assets, (a) => a.rawBytes, largestBytes),
    buildSuggestion: (contributors) =>
      contributors.length > 0
        ? `"${contributors[0].relativePath}" exceeds the single-asset ceiling. Split large JS chunks via manualChunks / dynamic imports or compress oversized media assets.`
        : 'Split oversized chunks so no individual file dominates initial download.',
  },
];

function isValidLimit(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * Evaluates a BuildAnalysisReport against configured performance budgets.
 * Strictly guarantees that missing or disabled budgets are reported as NOT_CONFIGURED,
 * never as PASS.
 */
export function evaluateBudgets(
  report: BuildAnalysisReport,
  budget: PerformanceBudgetConfig | undefined | null,
): BudgetEvaluationResult {
  const safeBudget: PerformanceBudgetConfig = budget ?? {};
  const rules: BudgetRuleResult[] = [];

  let configuredCount = 0;
  let passedCount = 0;
  let failedCount = 0;
  let unconfiguredCount = 0;

  for (const def of RULE_DEFINITIONS) {
    const rawLimit = safeBudget[def.id];
    const actualBytes = def.getActualBytes(report);

    if (!isValidLimit(rawLimit)) {
      unconfiguredCount += 1;
      rules.push({
        id: def.id,
        label: def.label,
        status: 'NOT_CONFIGURED',
        limitBytes: null,
        actualBytes,
        exceededByBytes: 0,
        percentOfBudget: null,
        topContributors: def.getContributors(report.assets, actualBytes),
      });
      continue;
    }

    configuredCount += 1;

    // For maxSingleAssetBytes, list all assets that exceed the limit first
    const contributors =
      def.id === 'maxSingleAssetBytes'
        ? report.assets
            .filter((a) => a.rawBytes > rawLimit)
            .sort((a, b) => b.rawBytes - a.rawBytes)
            .slice(0, 5)
            .map((a) => ({
              relativePath: a.relativePath,
              category: a.category,
              bytes: a.rawBytes,
              sharePercent:
                rawLimit > 0 ? roundTo((a.rawBytes / rawLimit) * 100, 2) : 100,
            }))
        : def.getContributors(report.assets, actualBytes);

    const effectiveContributors =
      contributors.length > 0
        ? contributors
        : def.getContributors(report.assets, actualBytes);

    const passed = actualBytes <= rawLimit;
    const status: BudgetStatus = passed ? 'PASS' : 'FAIL';
    const exceededByBytes = passed ? 0 : actualBytes - rawLimit;
    const percentOfBudget =
      rawLimit > 0
        ? roundTo((actualBytes / rawLimit) * 100, 2)
        : actualBytes === 0
          ? 0
          : 100;

    if (passed) {
      passedCount += 1;
    } else {
      failedCount += 1;
    }

    rules.push({
      id: def.id,
      label: def.label,
      status,
      limitBytes: rawLimit,
      actualBytes,
      exceededByBytes,
      percentOfBudget,
      topContributors: effectiveContributors,
      suggestion: passed ? undefined : def.buildSuggestion(effectiveContributors, rawLimit),
    });
  }

  let overallStatus: BudgetStatus;
  if (configuredCount === 0) {
    overallStatus = 'NOT_CONFIGURED';
  } else if (failedCount > 0) {
    overallStatus = 'FAIL';
  } else {
    overallStatus = 'PASS';
  }

  return {
    evaluatedAt: new Date().toISOString(),
    overallStatus,
    configuredCount,
    passedCount,
    failedCount,
    unconfiguredCount,
    rules,
  };
}
