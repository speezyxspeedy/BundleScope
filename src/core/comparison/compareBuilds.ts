import {
  ASSET_CATEGORIES,
  type AnalyzedAsset,
  type AssetComparisonItem,
  type BuildAnalysisReport,
  type BuildComparisonReport,
  type CategoryComparisonItem,
  type DiffDirection,
  type MetricDiff,
} from '../types/index.ts';

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function directionOf(diffBytes: number): DiffDirection {
  if (diffBytes > 0) return 'Increased';
  if (diffBytes < 0) return 'Decreased';
  return 'Unchanged';
}

function calcDiffPercent(previous: number, current: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }
  return roundTo(((current - previous) / previous) * 100, 2);
}

function buildMetricDiff(previousBytes: number, currentBytes: number): MetricDiff {
  const diffBytes = currentBytes - previousBytes;
  return {
    previousBytes,
    currentBytes,
    diffBytes,
    diffPercent: calcDiffPercent(previousBytes, currentBytes),
    status: directionOf(diffBytes),
  };
}

/**
 * Compares a baseline BuildAnalysisReport against a current BuildAnalysisReport.
 * Strictly identifies assets by normalized relativePath — never guesses identity from file sizes.
 */
export function compareBuilds(
  baseline: BuildAnalysisReport,
  current: BuildAnalysisReport,
): BuildComparisonReport {
  if (!baseline || !Array.isArray(baseline.assets) || !baseline.summary) {
    throw new Error('A valid baseline BuildAnalysisReport snapshot is required for comparison.');
  }
  if (!current || !Array.isArray(current.assets) || !current.summary) {
    throw new Error('A valid current BuildAnalysisReport snapshot is required for comparison.');
  }

  const baselineMap = new Map<string, AnalyzedAsset>();
  for (const asset of baseline.assets) {
    baselineMap.set(asset.relativePath, asset);
  }

  const currentMap = new Map<string, AnalyzedAsset>();
  for (const asset of current.assets) {
    currentMap.set(asset.relativePath, asset);
  }

  const added: AssetComparisonItem[] = [];
  const removed: AssetComparisonItem[] = [];
  const modified: AssetComparisonItem[] = [];
  const unchanged: AssetComparisonItem[] = [];

  for (const [relativePath, curr] of currentMap.entries()) {
    const prev = baselineMap.get(relativePath);
    if (!prev) {
      added.push({
        relativePath,
        category: curr.category,
        status: 'added',
        previousRawBytes: 0,
        currentRawBytes: curr.rawBytes,
        rawDiffBytes: curr.rawBytes,
        rawDiffPercent: null,
        previousGzipBytes: 0,
        currentGzipBytes: curr.gzipBytes,
        gzipDiffBytes: curr.gzipBytes,
        gzipDiffPercent: null,
        previousBrotliBytes: 0,
        currentBrotliBytes: curr.brotliBytes,
        brotliDiffBytes: curr.brotliBytes,
        brotliDiffPercent: null,
      });
      continue;
    }

    const rawDiffBytes = curr.rawBytes - prev.rawBytes;
    const gzipDiffBytes = curr.gzipBytes - prev.gzipBytes;
    const brotliDiffBytes = curr.brotliBytes - prev.brotliBytes;

    const item: AssetComparisonItem = {
      relativePath,
      category: curr.category,
      status:
        rawDiffBytes > 0
          ? 'increased'
          : rawDiffBytes < 0
            ? 'decreased'
            : gzipDiffBytes !== 0 || brotliDiffBytes !== 0
              ? gzipDiffBytes + brotliDiffBytes >= 0
                ? 'increased'
                : 'decreased'
              : 'unchanged',
      previousRawBytes: prev.rawBytes,
      currentRawBytes: curr.rawBytes,
      rawDiffBytes,
      rawDiffPercent: calcDiffPercent(prev.rawBytes, curr.rawBytes),
      previousGzipBytes: prev.gzipBytes,
      currentGzipBytes: curr.gzipBytes,
      gzipDiffBytes,
      gzipDiffPercent: calcDiffPercent(prev.gzipBytes, curr.gzipBytes),
      previousBrotliBytes: prev.brotliBytes,
      currentBrotliBytes: curr.brotliBytes,
      brotliDiffBytes,
      brotliDiffPercent: calcDiffPercent(prev.brotliBytes, curr.brotliBytes),
    };

    if (item.status === 'unchanged') {
      unchanged.push(item);
    } else {
      modified.push(item);
    }
  }

  for (const [relativePath, prev] of baselineMap.entries()) {
    if (!currentMap.has(relativePath)) {
      removed.push({
        relativePath,
        category: prev.category,
        status: 'removed',
        previousRawBytes: prev.rawBytes,
        currentRawBytes: 0,
        rawDiffBytes: -prev.rawBytes,
        rawDiffPercent: prev.rawBytes > 0 ? -100 : 0,
        previousGzipBytes: prev.gzipBytes,
        currentGzipBytes: 0,
        gzipDiffBytes: -prev.gzipBytes,
        gzipDiffPercent: prev.gzipBytes > 0 ? -100 : 0,
        previousBrotliBytes: prev.brotliBytes,
        currentBrotliBytes: 0,
        brotliDiffBytes: -prev.brotliBytes,
        brotliDiffPercent: prev.brotliBytes > 0 ? -100 : 0,
      });
    }
  }

  added.sort((a, b) => b.currentRawBytes - a.currentRawBytes);
  removed.sort((a, b) => b.previousRawBytes - a.previousRawBytes);
  modified.sort((a, b) => Math.abs(b.rawDiffBytes) - Math.abs(a.rawDiffBytes));
  unchanged.sort((a, b) => b.currentRawBytes - a.currentRawBytes);

  const allChanges = [...added, ...modified, ...removed];
  const largestIncreases = allChanges
    .filter((item) => item.rawDiffBytes > 0)
    .sort((a, b) => b.rawDiffBytes - a.rawDiffBytes)
    .slice(0, 10);

  const largestDecreases = allChanges
    .filter((item) => item.rawDiffBytes < 0)
    .sort((a, b) => a.rawDiffBytes - b.rawDiffBytes)
    .slice(0, 10);

  const prevCatMap = new Map(baseline.categoryBreakdown.map((c) => [c.category, c.rawBytes]));
  const currCatMap = new Map(current.categoryBreakdown.map((c) => [c.category, c.rawBytes]));

  const categoryDiffs: CategoryComparisonItem[] = ASSET_CATEGORIES.map((category) => {
    const previousRawBytes = prevCatMap.get(category) ?? 0;
    const currentRawBytes = currCatMap.get(category) ?? 0;
    const diffBytes = currentRawBytes - previousRawBytes;
    return {
      category,
      previousRawBytes,
      currentRawBytes,
      diffBytes,
      diffPercent: calcDiffPercent(previousRawBytes, currentRawBytes),
      status: directionOf(diffBytes),
    };
  });

  return {
    comparedAt: new Date().toISOString(),
    baselineName: baseline.buildName,
    currentName: current.buildName,
    baselineAnalyzedAt: baseline.analyzedAt,
    currentAnalyzedAt: current.analyzedAt,
    identifierStrategy: 'Normalized relative file path',
    limitationNote:
      'Assets are matched strictly by normalized relative path. When filenames or content hashes change between builds (for example, app.a1b2c3.js to app.d4e5f6.js), those files are reported as removed and added rather than modified. BundleScope never infers asset equivalence from file size alone.',
    totals: {
      raw: buildMetricDiff(baseline.summary.totalRawBytes, current.summary.totalRawBytes),
      gzip: buildMetricDiff(baseline.summary.totalGzipBytes, current.summary.totalGzipBytes),
      brotli: buildMetricDiff(baseline.summary.totalBrotliBytes, current.summary.totalBrotliBytes),
      javascript: buildMetricDiff(
        baseline.summary.totalJavaScriptBytes,
        current.summary.totalJavaScriptBytes,
      ),
      css: buildMetricDiff(baseline.summary.totalCssBytes, current.summary.totalCssBytes),
      images: buildMetricDiff(baseline.summary.totalImageBytes, current.summary.totalImageBytes),
      fonts: buildMetricDiff(baseline.summary.totalFontBytes, current.summary.totalFontBytes),
      assetCount: {
        previous: baseline.summary.totalAssets,
        current: current.summary.totalAssets,
        diff: current.summary.totalAssets - baseline.summary.totalAssets,
      },
    },
    categoryDiffs,
    added,
    removed,
    modified,
    unchanged,
    largestIncreases,
    largestDecreases,
  };
}
