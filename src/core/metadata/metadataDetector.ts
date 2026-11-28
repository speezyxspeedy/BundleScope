import type {
  MetadataFormat,
  ParsedBuildMetadata,
  RawAssetInput,
} from '../types/index.ts';
import { isEsbuildMetafileObject, parseEsbuildMetafile } from './esbuildParser.ts';
import { isViteManifestObject, parseViteManifest } from './viteParser.ts';
import { isWebpackStatsObject, parseWebpackStats } from './webpackParser.ts';

export interface MetadataDetectionResult {
  metadata: ParsedBuildMetadata | null;
  warnings: string[];
}

export interface SupportedMetadataFormatInfo {
  id: Exclude<MetadataFormat, 'none'>;
  name: string;
  typicalFileNames: string[];
  extractedFields: string[];
}

export const SUPPORTED_METADATA_FORMATS: SupportedMetadataFormatInfo[] = [
  {
    id: 'vite-manifest',
    name: 'Vite Manifest',
    typicalFileNames: ['manifest.json', '.vite/manifest.json'],
    extractedFields: [
      'Entry chunks (isEntry)',
      'Dynamic chunks (isDynamicEntry)',
      'Static & dynamic import graph',
      'Shared chunks (importedBy)',
      'Associated CSS and static assets',
      'Source entry mappings (src)',
    ],
  },
  {
    id: 'esbuild-metafile',
    name: 'esbuild Metafile',
    typicalFileNames: ['metafile.json', 'meta.json'],
    extractedFields: [
      'Entry points (entryPoint)',
      'Output-to-input byte contributions (bytesInOutput)',
      'Static & dynamic chunk imports',
      'Associated CSS bundles (cssBundle)',
      'Shared chunk relationships',
    ],
  },
  {
    id: 'webpack-stats',
    name: 'Webpack Stats',
    typicalFileNames: ['stats.json', 'webpack-stats.json'],
    extractedFields: [
      'Entrypoints & initial chunks',
      'Async/dynamic chunks',
      'Parent/child chunk relationships',
      'Module size contributions per chunk',
      'Asset-to-chunk mapping',
    ],
  },
];

const MAX_METADATA_JSON_BYTES = 15 * 1024 * 1024; // 15 MB safety ceiling for JSON.parse

const PRIORITY_NAMES = [
  '.vite/manifest.json',
  'manifest.json',
  'metafile.json',
  'meta.json',
  'stats.json',
  'webpack-stats.json',
];

function getMetadataPriority(relativePath: string): number {
  const lower = relativePath.toLowerCase();
  for (let i = 0; i < PRIORITY_NAMES.length; i++) {
    if (lower === PRIORITY_NAMES[i] || lower.endsWith('/' + PRIORITY_NAMES[i])) {
      return i;
    }
  }
  return PRIORITY_NAMES.length;
}

/**
 * Attempts to detect and parse supported build metadata directly from parsed JSON data.
 */
export function parseMetadataObject(
  data: unknown,
  sourceFile: string,
): ParsedBuildMetadata | null {
  if (isEsbuildMetafileObject(data)) {
    return parseEsbuildMetafile(data, sourceFile);
  }
  if (isWebpackStatsObject(data)) {
    return parseWebpackStats(data, sourceFile);
  }
  if (isViteManifestObject(data)) {
    return parseViteManifest(data, sourceFile);
  }
  return null;
}

/**
 * Inspects JSON assets within a scanned build to automatically detect Vite manifest,
 * esbuild metafile, or Webpack stats metadata. Safely handles invalid JSON.
 */
export function detectAndParseMetadata(assets: RawAssetInput[]): MetadataDetectionResult {
  const warnings: string[] = [];

  const jsonCandidates = assets
    .filter((asset) => asset.relativePath.toLowerCase().endsWith('.json'))
    .sort((a, b) => {
      const pa = getMetadataPriority(a.relativePath);
      const pb = getMetadataPriority(b.relativePath);
      if (pa !== pb) return pa - pb;
      return a.relativePath.localeCompare(b.relativePath);
    });

  for (const candidate of jsonCandidates) {
    if (candidate.content.byteLength === 0) {
      continue;
    }
    if (candidate.content.byteLength > MAX_METADATA_JSON_BYTES) {
      warnings.push(
        `Skipped metadata inspection for "${candidate.relativePath}": file exceeds 15 MB JSON parse safety limit.`,
      );
      continue;
    }

    const isKnownMetadataFileName = getMetadataPriority(candidate.relativePath) < PRIORITY_NAMES.length;
    let parsed: unknown;
    try {
      parsed = JSON.parse(candidate.content.toString('utf8'));
    } catch {
      if (isKnownMetadataFileName) {
        warnings.push(
          `Found "${candidate.relativePath}" but it could not be parsed as valid JSON. Continuing with file-level asset analysis.`,
        );
      }
      continue;
    }

    try {
      const metadata = parseMetadataObject(parsed, candidate.relativePath);
      if (metadata) {
        return {
          metadata,
          warnings: [...warnings, ...metadata.warnings],
        };
      }
    } catch (err) {
      if (isKnownMetadataFileName) {
        warnings.push(
          `Could not parse build metadata from "${candidate.relativePath}": ${(err as Error).message}`,
        );
      }
    }
  }

  return {
    metadata: null,
    warnings,
  };
}
