import path from 'node:path';
import type { AssetCategory } from '../types/index.ts';

export interface FileClassification {
  extension: string;
  category: AssetCategory;
  assetType: string;
}

const EXTENSION_MAP: Record<string, { category: AssetCategory; assetType: string }> = {
  '.js': { category: 'JavaScript', assetType: 'JavaScript' },
  '.mjs': { category: 'JavaScript', assetType: 'ES Module' },
  '.cjs': { category: 'JavaScript', assetType: 'CommonJS Module' },
  '.jsx': { category: 'JavaScript', assetType: 'JSX Script' },
  '.ts': { category: 'JavaScript', assetType: 'TypeScript Source' },
  '.tsx': { category: 'JavaScript', assetType: 'TSX Source' },

  '.css': { category: 'CSS', assetType: 'Stylesheet' },
  '.scss': { category: 'CSS', assetType: 'Sass Stylesheet' },
  '.sass': { category: 'CSS', assetType: 'Sass Stylesheet' },
  '.less': { category: 'CSS', assetType: 'Less Stylesheet' },

  '.html': { category: 'HTML', assetType: 'HTML Document' },
  '.htm': { category: 'HTML', assetType: 'HTML Document' },

  '.png': { category: 'Images', assetType: 'PNG Image' },
  '.jpg': { category: 'Images', assetType: 'JPEG Image' },
  '.jpeg': { category: 'Images', assetType: 'JPEG Image' },
  '.gif': { category: 'Images', assetType: 'GIF Image' },
  '.webp': { category: 'Images', assetType: 'WebP Image' },
  '.avif': { category: 'Images', assetType: 'AVIF Image' },
  '.svg': { category: 'Images', assetType: 'SVG Vector' },
  '.ico': { category: 'Images', assetType: 'Icon' },
  '.bmp': { category: 'Images', assetType: 'Bitmap Image' },

  '.woff': { category: 'Fonts', assetType: 'WOFF Font' },
  '.woff2': { category: 'Fonts', assetType: 'WOFF2 Font' },
  '.ttf': { category: 'Fonts', assetType: 'TrueType Font' },
  '.otf': { category: 'Fonts', assetType: 'OpenType Font' },
  '.eot': { category: 'Fonts', assetType: 'Embedded OpenType Font' },

  '.json': { category: 'JSON', assetType: 'JSON Data' },
  '.webmanifest': { category: 'JSON', assetType: 'Web App Manifest' },

  '.map': { category: 'Other', assetType: 'Source Map' },
  '.wasm': { category: 'Other', assetType: 'WebAssembly Binary' },
  '.txt': { category: 'Other', assetType: 'Plain Text' },
  '.xml': { category: 'Other', assetType: 'XML Document' },
  '.pdf': { category: 'Other', assetType: 'PDF Document' },
  '.mp4': { category: 'Other', assetType: 'MP4 Video' },
  '.webm': { category: 'Other', assetType: 'WebM Media' },
  '.mp3': { category: 'Other', assetType: 'MP3 Audio' },
  '.gz': { category: 'Other', assetType: 'Pre-compressed Gzip' },
  '.br': { category: 'Other', assetType: 'Pre-compressed Brotli' },
};

const BLOCKED_EXECUTABLE_EXTENSIONS = new Set([
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.msi',
  '.dmg',
  '.app',
]);

/**
 * Normalizes a relative asset path across POSIX and Windows systems
 * while strictly blocking path traversal, null bytes, and drive prefixes.
 */
export function normalizeAssetPath(rawPath: string): string {
  if (typeof rawPath !== 'string') {
    throw new Error('Asset path must be a string.');
  }

  if (rawPath.includes('\0')) {
    throw new Error('Invalid asset path: null bytes are not allowed.');
  }

  // Convert Windows backslashes to forward slashes
  const unified = rawPath.replace(/\\/g, '/').trim();

  if (unified.length === 0) {
    throw new Error('Asset path cannot be empty.');
  }

  // Reject Windows drive letter paths (e.g. C:/foo or C:foo)
  if (/^[a-zA-Z]:/.test(unified)) {
    throw new Error(`Invalid asset path "${rawPath}": absolute drive paths are not allowed.`);
  }

  // Reject leading root slashes or UNC paths
  const withoutLeadingDotSlash = unified.replace(/^(\.\/)+/, '');
  if (withoutLeadingDotSlash.startsWith('/')) {
    throw new Error(`Invalid asset path "${rawPath}": absolute paths are not allowed.`);
  }

  const rawSegments = withoutLeadingDotSlash.split('/');
  const cleanSegments: string[] = [];

  for (const segment of rawSegments) {
    if (segment === '' || segment === '.') {
      continue;
    }
    if (segment === '..') {
      throw new Error(`Invalid asset path "${rawPath}": directory traversal is not allowed.`);
    }
    cleanSegments.push(segment);
  }

  if (cleanSegments.length === 0) {
    throw new Error(`Invalid asset path "${rawPath}": resolved to an empty path.`);
  }

  return cleanSegments.join('/');
}

export function extractFileName(normalizedPath: string): string {
  const idx = normalizedPath.lastIndexOf('/');
  return idx === -1 ? normalizedPath : normalizedPath.slice(idx + 1);
}

export function extractExtension(fileName: string): string {
  const ext = path.posix.extname(fileName).toLowerCase();
  return ext;
}

export function isBlockedExecutableExtension(extension: string): boolean {
  return BLOCKED_EXECUTABLE_EXTENSIONS.has(extension.toLowerCase());
}

export function classifyFile(filePath: string): FileClassification {
  const fileName = extractFileName(filePath);
  const extension = extractExtension(fileName);
  const mapped = EXTENSION_MAP[extension];

  if (mapped) {
    return {
      extension: extension || '(none)',
      category: mapped.category,
      assetType: mapped.assetType,
    };
  }

  return {
    extension: extension || '(none)',
    category: 'Other',
    assetType: extension ? `${extension.slice(1).toUpperCase()} Asset` : 'Binary / Unknown',
  };
}
