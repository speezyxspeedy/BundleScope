import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_SCANNER_OPTIONS,
  type RawAssetInput,
  type ScannerOptions,
} from '../types/index.ts';
import {
  extractExtension,
  extractFileName,
  isBlockedExecutableExtension,
  normalizeAssetPath,
} from './fileClassifier.ts';

export interface ScanResult {
  assets: RawAssetInput[];
  warnings: string[];
  totalBytes: number;
}

const IGNORED_DIRECTORY_NAMES = new Set([
  '.git',
  'node_modules',
  '__MACOSX',
]);

const IGNORED_FILE_NAMES = new Set([
  '.DS_Store',
  'Thumbs.db',
  'desktop.ini',
]);

/**
 * Recursively scans a local build directory and returns raw file buffers
 * along with any non-fatal warnings (e.g., unreadable files, skipped symlinks).
 * Never executes or imports any scanned file.
 */
export async function scanDirectory(
  targetDir: string,
  options?: ScannerOptions,
): Promise<ScanResult> {
  const limits: Required<ScannerOptions> = {
    ...DEFAULT_SCANNER_OPTIONS,
    ...options,
  };

  if (!targetDir || typeof targetDir !== 'string') {
    throw new Error('A valid build directory path is required.');
  }

  const resolvedRoot = path.resolve(targetDir);
  let rootStat;
  try {
    rootStat = await fs.stat(resolvedRoot);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      throw new Error(`Build directory does not exist: ${targetDir}`);
    }
    if (code === 'EACCES') {
      throw new Error(`Permission denied accessing directory: ${targetDir}`);
    }
    throw new Error(`Unable to access directory "${targetDir}": ${(err as Error).message}`);
  }

  if (!rootStat.isDirectory()) {
    throw new Error(`Target path is not a directory: ${targetDir}`);
  }

  const assets: RawAssetInput[] = [];
  const warnings: string[] = [];
  let totalBytes = 0;

  async function walk(currentDir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch (err) {
      warnings.push(
        `Skipped unreadable directory "${path.relative(resolvedRoot, currentDir) || '.'}": ${(err as Error).message}`,
      );
      return;
    }

    // Sort deterministically for cross-platform consistency
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);

      // Confinement check
      const resolvedEntry = path.resolve(fullPath);
      if (
        resolvedEntry !== resolvedRoot &&
        !resolvedEntry.startsWith(resolvedRoot + path.sep)
      ) {
        warnings.push(`Skipped path outside target directory: ${entry.name}`);
        continue;
      }

      if (entry.isSymbolicLink()) {
        warnings.push(
          `Skipped symbolic link "${path.relative(resolvedRoot, fullPath)}" for security.`,
        );
        continue;
      }

      if (entry.isDirectory()) {
        if (IGNORED_DIRECTORY_NAMES.has(entry.name)) {
          continue;
        }
        await walk(fullPath);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      if (IGNORED_FILE_NAMES.has(entry.name)) {
        continue;
      }

      if (assets.length >= limits.maxFiles) {
        warnings.push(
          `Reached maximum file limit (${limits.maxFiles}). Remaining files were skipped.`,
        );
        return;
      }

      const rawRelative = path.relative(resolvedRoot, fullPath);
      let normalizedPath: string;
      try {
        normalizedPath = normalizeAssetPath(rawRelative);
      } catch (err) {
        warnings.push(`Skipped invalid file path "${rawRelative}": ${(err as Error).message}`);
        continue;
      }

      const ext = extractExtension(extractFileName(normalizedPath));
      if (isBlockedExecutableExtension(ext)) {
        warnings.push(`Skipped unsupported executable binary "${normalizedPath}".`);
        continue;
      }

      let fileStat;
      try {
        fileStat = await fs.stat(fullPath);
      } catch (err) {
        warnings.push(`Skipped unreadable file "${normalizedPath}": ${(err as Error).message}`);
        continue;
      }

      if (fileStat.size > limits.maxFileSizeBytes) {
        warnings.push(
          `Skipped oversized file "${normalizedPath}" (${fileStat.size} bytes exceeds limit of ${limits.maxFileSizeBytes} bytes).`,
        );
        continue;
      }

      if (totalBytes + fileStat.size > limits.maxTotalSizeBytes) {
        warnings.push(
          `Skipped "${normalizedPath}": cumulative build size would exceed limit of ${limits.maxTotalSizeBytes} bytes.`,
        );
        continue;
      }

      try {
        const content = await fs.readFile(fullPath);
        totalBytes += content.byteLength;
        assets.push({
          relativePath: normalizedPath,
          content,
        });
      } catch (err) {
        warnings.push(`Failed to read file "${normalizedPath}": ${(err as Error).message}`);
      }
    }
  }

  await walk(resolvedRoot);

  return {
    assets,
    warnings,
    totalBytes,
  };
}

/**
 * Validates and normalizes in-memory uploaded assets (used by Express API and tests).
 * Strictly enforces path sanitization, executable blocking, and size limits.
 */
export function prepareMemoryAssets(
  inputs: Array<{ relativePath: string; content: Buffer }>,
  options?: ScannerOptions,
): ScanResult {
  const limits: Required<ScannerOptions> = {
    ...DEFAULT_SCANNER_OPTIONS,
    ...options,
  };

  if (!Array.isArray(inputs)) {
    throw new Error('Asset input list must be an array.');
  }

  if (inputs.length > limits.maxFiles) {
    throw new Error(
      `Too many files uploaded (${inputs.length}). Maximum allowed is ${limits.maxFiles}.`,
    );
  }

  const assets: RawAssetInput[] = [];
  const warnings: string[] = [];
  const seenPaths = new Set<string>();
  let totalBytes = 0;

  for (const item of inputs) {
    if (!item || typeof item.relativePath !== 'string' || !Buffer.isBuffer(item.content)) {
      throw new Error('Each asset must provide a valid relativePath string and Buffer content.');
    }

    const normalizedPath = normalizeAssetPath(item.relativePath);
    const fileName = extractFileName(normalizedPath);

    if (IGNORED_FILE_NAMES.has(fileName)) {
      continue;
    }

    const ext = extractExtension(fileName);
    if (isBlockedExecutableExtension(ext)) {
      warnings.push(`Rejected unsupported executable file "${normalizedPath}".`);
      continue;
    }

    if (item.content.byteLength > limits.maxFileSizeBytes) {
      throw new Error(
        `File "${normalizedPath}" (${item.content.byteLength} bytes) exceeds maximum single file size of ${limits.maxFileSizeBytes} bytes.`,
      );
    }

    if (totalBytes + item.content.byteLength > limits.maxTotalSizeBytes) {
      throw new Error(
        `Total upload size exceeds maximum allowed limit of ${limits.maxTotalSizeBytes} bytes.`,
      );
    }

    if (seenPaths.has(normalizedPath)) {
      warnings.push(`Duplicate path "${normalizedPath}" detected; keeping the last uploaded copy.`);
      const existingIdx = assets.findIndex((a) => a.relativePath === normalizedPath);
      if (existingIdx !== -1) {
        totalBytes -= assets[existingIdx].content.byteLength;
        assets.splice(existingIdx, 1);
      }
    }

    seenPaths.add(normalizedPath);
    totalBytes += item.content.byteLength;
    assets.push({
      relativePath: normalizedPath,
      content: item.content,
    });
  }

  assets.sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  return {
    assets,
    warnings,
    totalBytes,
  };
}
