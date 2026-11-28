export type AssetCategory =
  | 'JavaScript'
  | 'CSS'
  | 'HTML'
  | 'Images'
  | 'Fonts'
  | 'JSON'
  | 'Other';

export const ASSET_CATEGORIES: readonly AssetCategory[] = [
  'JavaScript',
  'CSS',
  'HTML',
  'Images',
  'Fonts',
  'JSON',
  'Other',
] as const;

export type MetadataFormat =
  | 'vite-manifest'
  | 'esbuild-metafile'
  | 'webpack-stats'
  | 'none';

export interface CompressionSettings {
  gzipLevel: number;
  brotliQuality: number;
  note: string;
}

export interface CompressionResult {
  rawBytes: number;
  gzipBytes: number;
  brotliBytes: number;
  gzipRatio: number;
  brotliRatio: number;
  gzipSavingsBytes: number;
  brotliSavingsBytes: number;
  gzipSavingsPercent: number;
  brotliSavingsPercent: number;
}

export interface RawAssetInput {
  relativePath: string;
  content: Buffer;
}

export interface SourceInputContribution {
  path: string;
  bytesInOutput?: number;
}

export interface AnalyzedAsset extends CompressionResult {
  fileName: string;
  relativePath: string;
  extension: string;
  assetType: string;
  category: AssetCategory;
  isEntry?: boolean;
  isDynamicEntry?: boolean;
  isSharedChunk?: boolean;
  imports?: string[];
  dynamicImports?: string[];
  importedBy?: string[];
  sourceInputs?: SourceInputContribution[];
  metadataSource?: MetadataFormat;
}

export interface CategorySummary {
  category: AssetCategory;
  fileCount: number;
  rawBytes: number;
  gzipBytes: number;
  brotliBytes: number;
  sharePercent: number;
}

export interface LargeAssetThresholds {
  javascriptBytes: number;
  cssBytes: number;
  imageBytes: number;
  fontBytes: number;
  chunkBytes: number;
}

export const DEFAULT_LARGE_ASSET_THRESHOLDS: LargeAssetThresholds = {
  javascriptBytes: 250 * 1024,
  cssBytes: 100 * 1024,
  imageBytes: 200 * 1024,
  fontBytes: 150 * 1024,
  chunkBytes: 300 * 1024,
};

export interface LargeAssetFinding {
  relativePath: string;
  category: AssetCategory;
  rawBytes: number;
  thresholdBytes: number;
  exceededByBytes: number;
  reason: string;
}

export interface BuildChunkNode {
  outputPath: string;
  name?: string;
  kind: 'entry' | 'dynamic' | 'shared' | 'asset';
  rawBytes?: number;
  imports: string[];
  dynamicImports: string[];
  importedBy: string[];
  css?: string[];
  assets?: string[];
  inputs: SourceInputContribution[];
}

export interface ParsedBuildMetadata {
  format: MetadataFormat;
  sourceFile: string;
  label: string;
  entryPoints: string[];
  chunks: BuildChunkNode[];
  warnings: string[];
}

export interface PerformanceBudgetConfig {
  totalRawBytes?: number | null;
  totalGzipBytes?: number | null;
  totalBrotliBytes?: number | null;
  maxJavaScriptBytes?: number | null;
  maxCssBytes?: number | null;
  maxSingleAssetBytes?: number | null;
}

export type BudgetRuleId = keyof PerformanceBudgetConfig;

export type BudgetStatus = 'PASS' | 'FAIL' | 'NOT_CONFIGURED';

export interface BudgetContributor {
  relativePath: string;
  category: AssetCategory;
  bytes: number;
  sharePercent: number;
}

export interface BudgetRuleResult {
  id: BudgetRuleId;
  label: string;
  status: BudgetStatus;
  limitBytes: number | null;
  actualBytes: number;
  exceededByBytes: number;
  percentOfBudget: number | null;
  topContributors: BudgetContributor[];
  suggestion?: string;
}

export interface BudgetEvaluationResult {
  evaluatedAt: string;
  overallStatus: BudgetStatus;
  configuredCount: number;
  passedCount: number;
  failedCount: number;
  unconfiguredCount: number;
  rules: BudgetRuleResult[];
}

export interface BuildSummary {
  totalAssets: number;
  totalRawBytes: number;
  totalGzipBytes: number;
  totalBrotliBytes: number;
  totalGzipSavingsBytes: number;
  totalBrotliSavingsBytes: number;
  totalGzipSavingsPercent: number;
  totalBrotliSavingsPercent: number;
  totalJavaScriptBytes: number;
  totalCssBytes: number;
  totalImageBytes: number;
  totalFontBytes: number;
  totalHtmlBytes: number;
  totalJsonBytes: number;
  totalOtherBytes: number;
  largestAsset: {
    relativePath: string;
    rawBytes: number;
    category: AssetCategory;
  } | null;
}

export interface BuildAnalysisReport {
  schemaVersion: '1.0.0';
  tool: 'BundleScope';
  analyzedAt: string;
  buildName: string;
  analysisMode: 'metadata-enriched' | 'file-level';
  analysisModeNote: string;
  compressionSettings: CompressionSettings;
  summary: BuildSummary;
  categoryBreakdown: CategorySummary[];
  assets: AnalyzedAsset[];
  largeAssets: LargeAssetFinding[];
  largeAssetThresholds: LargeAssetThresholds;
  metadata: ParsedBuildMetadata | null;
  budgetEvaluation?: BudgetEvaluationResult;
  warnings: string[];
}

export type DiffDirection = 'Increased' | 'Decreased' | 'Unchanged';

export interface MetricDiff {
  previousBytes: number;
  currentBytes: number;
  diffBytes: number;
  diffPercent: number | null;
  status: DiffDirection;
}

export type AssetDiffStatus =
  | 'added'
  | 'removed'
  | 'increased'
  | 'decreased'
  | 'unchanged';

export interface AssetComparisonItem {
  relativePath: string;
  category: AssetCategory;
  status: AssetDiffStatus;
  previousRawBytes: number;
  currentRawBytes: number;
  rawDiffBytes: number;
  rawDiffPercent: number | null;
  previousGzipBytes: number;
  currentGzipBytes: number;
  gzipDiffBytes: number;
  gzipDiffPercent: number | null;
  previousBrotliBytes: number;
  currentBrotliBytes: number;
  brotliDiffBytes: number;
  brotliDiffPercent: number | null;
}

export interface CategoryComparisonItem {
  category: AssetCategory;
  previousRawBytes: number;
  currentRawBytes: number;
  diffBytes: number;
  diffPercent: number | null;
  status: DiffDirection;
}

export interface BuildComparisonReport {
  comparedAt: string;
  baselineName: string;
  currentName: string;
  baselineAnalyzedAt: string;
  currentAnalyzedAt: string;
  identifierStrategy: string;
  limitationNote: string;
  totals: {
    raw: MetricDiff;
    gzip: MetricDiff;
    brotli: MetricDiff;
    javascript: MetricDiff;
    css: MetricDiff;
    images: MetricDiff;
    fonts: MetricDiff;
    assetCount: {
      previous: number;
      current: number;
      diff: number;
    };
  };
  categoryDiffs: CategoryComparisonItem[];
  added: AssetComparisonItem[];
  removed: AssetComparisonItem[];
  modified: AssetComparisonItem[];
  unchanged: AssetComparisonItem[];
  largestIncreases: AssetComparisonItem[];
  largestDecreases: AssetComparisonItem[];
}

export interface ScannerOptions {
  maxFiles?: number;
  maxFileSizeBytes?: number;
  maxTotalSizeBytes?: number;
}

export const DEFAULT_SCANNER_OPTIONS: Required<ScannerOptions> = {
  maxFiles: 1000,
  maxFileSizeBytes: 25 * 1024 * 1024, // 25 MB per file
  maxTotalSizeBytes: 100 * 1024 * 1024, // 100 MB total
};

export interface AnalyzeBuildOptions {
  buildName?: string;
  thresholds?: Partial<LargeAssetThresholds>;
  budget?: PerformanceBudgetConfig;
  scannerOptions?: ScannerOptions;
}
