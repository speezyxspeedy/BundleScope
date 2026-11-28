import path from 'node:path';
import {
  DEFAULT_LARGE_ASSET_THRESHOLDS,
  type AnalyzedAsset,
  type AnalyzeBuildOptions,
  type BuildAnalysisReport,
  type BuildChunkNode,
  type LargeAssetThresholds,
  type ParsedBuildMetadata,
  type RawAssetInput,
} from '../types/index.ts';
import {
  DEFAULT_COMPRESSION_SETTINGS,
  measureCompression,
} from '../compression/compressionAnalyzer.ts';
import { evaluateBudgets } from '../budgets/evaluateBudgets.ts';
import { detectAndParseMetadata } from '../metadata/metadataDetector.ts';
import { scanDirectory } from '../scanner/assetScanner.ts';
import { classifyFile, extractFileName } from '../scanner/fileClassifier.ts';
import {
  computeBuildSummary,
  computeCategoryBreakdown,
  detectLargeAssets,
} from './assetMetrics.ts';

function normalizeLookupPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
}

/**
 * Matches an analyzed asset's normalized relative path to a chunk entry from build metadata.
 * Only matches via exact path or unambiguous folder prefix stripping (e.g., esbuild "dist/index.js" -> "index.js").
 * Never guesses based on file size.
 */
function findMatchingChunk(
  relativePath: string,
  metadata: ParsedBuildMetadata,
  chunkLookup: Map<string, BuildChunkNode>,
): BuildChunkNode | undefined {
  const exact = chunkLookup.get(relativePath);
  if (exact) return exact;

  // Handle esbuild metafiles whose output keys often include the output dir prefix (e.g., "dist/assets/app.js")
  for (const chunk of metadata.chunks) {
    const cleaned = normalizeLookupPath(chunk.outputPath);
    if (cleaned.endsWith('/' + relativePath)) {
      return chunk;
    }
  }
  return undefined;
}

/**
 * Core build analyzer operating on validated RawAssetInput buffers.
 * Shared across the Express API, CLI, and unit tests.
 */
export function analyzeRawAssets(
  rawAssets: RawAssetInput[],
  options: AnalyzeBuildOptions = {},
  initialWarnings: string[] = [],
): BuildAnalysisReport {
  const warnings: string[] = [...initialWarnings];

  const thresholds: LargeAssetThresholds = {
    ...DEFAULT_LARGE_ASSET_THRESHOLDS,
    ...options.thresholds,
  };

  // Detect and parse any supported metadata JSON inside the build
  const metaResult = detectAndParseMetadata(rawAssets);
  const metadata = metaResult.metadata;
  warnings.push(...metaResult.warnings);

  const chunkLookup = new Map<string, BuildChunkNode>();
  if (metadata) {
    for (const chunk of metadata.chunks) {
      chunkLookup.set(normalizeLookupPath(chunk.outputPath), chunk);
    }
  }

  const analyzedAssets: AnalyzedAsset[] = rawAssets.map((raw) => {
    const fileName = extractFileName(raw.relativePath);
    const classification = classifyFile(raw.relativePath);
    const compression = measureCompression(raw.content);

    const base: AnalyzedAsset = {
      fileName,
      relativePath: raw.relativePath,
      extension: classification.extension,
      assetType: classification.assetType,
      category: classification.category,
      ...compression,
    };

    if (metadata) {
      const matched = findMatchingChunk(raw.relativePath, metadata, chunkLookup);
      if (matched) {
        base.isEntry = matched.kind === 'entry';
        base.isDynamicEntry = matched.kind === 'dynamic';
        base.isSharedChunk = matched.kind === 'shared';
        base.imports = matched.imports.length > 0 ? matched.imports : undefined;
        base.dynamicImports =
          matched.dynamicImports.length > 0 ? matched.dynamicImports : undefined;
        base.importedBy = matched.importedBy.length > 0 ? matched.importedBy : undefined;
        base.sourceInputs = matched.inputs.length > 0 ? matched.inputs : undefined;
        base.metadataSource = metadata.format;
      }
    }

    return base;
  });

  // Sort assets descending by rawBytes so largest files appear first by default
  analyzedAssets.sort((a, b) => {
    if (b.rawBytes !== a.rawBytes) return b.rawBytes - a.rawBytes;
    return a.relativePath.localeCompare(b.relativePath);
  });

  const summary = computeBuildSummary(analyzedAssets);
  const categoryBreakdown = computeCategoryBreakdown(analyzedAssets, summary.totalRawBytes);
  const largeAssets = detectLargeAssets(analyzedAssets, thresholds);

  const analysisMode = metadata ? 'metadata-enriched' : 'file-level';
  const analysisModeNote = metadata
    ? `Build structure enriched using detected ${metadata.label} (${metadata.sourceFile}). Chunk relationships and entry points reflect parsed build metadata.`
    : 'File-level asset analysis only. No supported build metadata (Vite manifest.json, esbuild metafile, or Webpack stats JSON) was found; import relationships are not fabricated.';

  const report: BuildAnalysisReport = {
    schemaVersion: '1.0.0',
    tool: 'BundleScope',
    analyzedAt: new Date().toISOString(),
    buildName: options.buildName?.trim() || 'Untitled Build',
    analysisMode,
    analysisModeNote,
    compressionSettings: DEFAULT_COMPRESSION_SETTINGS,
    summary,
    categoryBreakdown,
    assets: analyzedAssets,
    largeAssets,
    largeAssetThresholds: thresholds,
    metadata,
    warnings,
  };

  if (options.budget) {
    report.budgetEvaluation = evaluateBudgets(report, options.budget);
  }

  return report;
}

/**
 * Convenience entry point for scanning and analyzing a local build folder.
 */
export async function analyzeDirectory(
  targetDir: string,
  options: AnalyzeBuildOptions = {},
): Promise<BuildAnalysisReport> {
  const scanResult = await scanDirectory(targetDir, options.scannerOptions);
  const resolvedName =
    options.buildName?.trim() || path.basename(path.resolve(targetDir)) || 'build';

  return analyzeRawAssets(
    scanResult.assets,
    {
      ...options,
      buildName: resolvedName,
    },
    scanResult.warnings,
  );
}
