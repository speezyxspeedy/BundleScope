import {
  ASSET_CATEGORIES,
  type AnalyzedAsset,
  type AssetCategory,
  type BuildSummary,
  type CategorySummary,
  type LargeAssetFinding,
  type LargeAssetThresholds,
} from '../types/index.ts';

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function computeBuildSummary(assets: AnalyzedAsset[]): BuildSummary {
  let totalRawBytes = 0;
  let totalGzipBytes = 0;
  let totalBrotliBytes = 0;

  const byCategory: Record<AssetCategory, number> = {
    JavaScript: 0,
    CSS: 0,
    HTML: 0,
    Images: 0,
    Fonts: 0,
    JSON: 0,
    Other: 0,
  };

  let largestAsset: BuildSummary['largestAsset'] = null;

  for (const asset of assets) {
    totalRawBytes += asset.rawBytes;
    totalGzipBytes += asset.gzipBytes;
    totalBrotliBytes += asset.brotliBytes;
    byCategory[asset.category] += asset.rawBytes;

    if (!largestAsset || asset.rawBytes > largestAsset.rawBytes) {
      largestAsset = {
        relativePath: asset.relativePath,
        rawBytes: asset.rawBytes,
        category: asset.category,
      };
    }
  }

  const totalGzipSavingsBytes = totalRawBytes - totalGzipBytes;
  const totalBrotliSavingsBytes = totalRawBytes - totalBrotliBytes;
  const totalGzipSavingsPercent =
    totalRawBytes > 0 ? roundTo((totalGzipSavingsBytes / totalRawBytes) * 100, 2) : 0;
  const totalBrotliSavingsPercent =
    totalRawBytes > 0 ? roundTo((totalBrotliSavingsBytes / totalRawBytes) * 100, 2) : 0;

  return {
    totalAssets: assets.length,
    totalRawBytes,
    totalGzipBytes,
    totalBrotliBytes,
    totalGzipSavingsBytes,
    totalBrotliSavingsBytes,
    totalGzipSavingsPercent,
    totalBrotliSavingsPercent,
    totalJavaScriptBytes: byCategory.JavaScript,
    totalCssBytes: byCategory.CSS,
    totalImageBytes: byCategory.Images,
    totalFontBytes: byCategory.Fonts,
    totalHtmlBytes: byCategory.HTML,
    totalJsonBytes: byCategory.JSON,
    totalOtherBytes: byCategory.Other,
    largestAsset,
  };
}

export function computeCategoryBreakdown(
  assets: AnalyzedAsset[],
  totalRawBytes: number,
): CategorySummary[] {
  const map = new Map<
    AssetCategory,
    { fileCount: number; rawBytes: number; gzipBytes: number; brotliBytes: number }
  >();

  for (const cat of ASSET_CATEGORIES) {
    map.set(cat, { fileCount: 0, rawBytes: 0, gzipBytes: 0, brotliBytes: 0 });
  }

  for (const asset of assets) {
    const entry = map.get(asset.category)!;
    entry.fileCount += 1;
    entry.rawBytes += asset.rawBytes;
    entry.gzipBytes += asset.gzipBytes;
    entry.brotliBytes += asset.brotliBytes;
  }

  return ASSET_CATEGORIES.map((category) => {
    const data = map.get(category)!;
    const sharePercent =
      totalRawBytes > 0 ? roundTo((data.rawBytes / totalRawBytes) * 100, 2) : 0;
    return {
      category,
      fileCount: data.fileCount,
      rawBytes: data.rawBytes,
      gzipBytes: data.gzipBytes,
      brotliBytes: data.brotliBytes,
      sharePercent,
    };
  }).sort((a, b) => b.rawBytes - a.rawBytes);
}

export function detectLargeAssets(
  assets: AnalyzedAsset[],
  thresholds: LargeAssetThresholds,
): LargeAssetFinding[] {
  const findings: LargeAssetFinding[] = [];

  for (const asset of assets) {
    let categoryThreshold: number | null = null;
    let label = '';

    switch (asset.category) {
      case 'JavaScript':
        categoryThreshold = thresholds.javascriptBytes;
        label = 'Large JavaScript asset';
        break;
      case 'CSS':
        categoryThreshold = thresholds.cssBytes;
        label = 'Large CSS stylesheet';
        break;
      case 'Images':
        categoryThreshold = thresholds.imageBytes;
        label = 'Large image asset';
        break;
      case 'Fonts':
        categoryThreshold = thresholds.fontBytes;
        label = 'Large font asset';
        break;
      default:
        categoryThreshold = null;
        break;
    }

    if (categoryThreshold !== null && asset.rawBytes > categoryThreshold) {
      findings.push({
        relativePath: asset.relativePath,
        category: asset.category,
        rawBytes: asset.rawBytes,
        thresholdBytes: categoryThreshold,
        exceededByBytes: asset.rawBytes - categoryThreshold,
        reason: `${label} exceeds ${formatBytesCompact(categoryThreshold)} threshold`,
      });
      continue;
    }

    if (asset.rawBytes > thresholds.chunkBytes) {
      findings.push({
        relativePath: asset.relativePath,
        category: asset.category,
        rawBytes: asset.rawBytes,
        thresholdBytes: thresholds.chunkBytes,
        exceededByBytes: asset.rawBytes - thresholds.chunkBytes,
        reason: `Unusually large asset exceeds ${formatBytesCompact(thresholds.chunkBytes)} general chunk threshold`,
      });
    }
  }

  findings.sort((a, b) => b.exceededByBytes - a.exceededByBytes);
  return findings;
}

export function formatBytesCompact(bytes: number): string {
  const abs = Math.abs(bytes);
  const sign = bytes < 0 ? '-' : '';
  if (abs === 0) return '0 B';
  if (abs < 1024) return `${sign}${abs} B`;
  if (abs < 1024 * 1024) return `${sign}${(abs / 1024).toFixed(2)} KB`;
  if (abs < 1024 * 1024 * 1024) return `${sign}${(abs / (1024 * 1024)).toFixed(2)} MB`;
  return `${sign}${(abs / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
