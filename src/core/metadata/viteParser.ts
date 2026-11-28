import type { BuildChunkNode, ParsedBuildMetadata } from '../types/index.ts';

interface ViteManifestEntry {
  file: string;
  name?: string;
  src?: string;
  isEntry?: boolean;
  isDynamicEntry?: boolean;
  imports?: string[];
  dynamicImports?: string[];
  css?: string[];
  assets?: string[];
}

function cleanPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
}

export function isViteManifestObject(data: unknown): data is Record<string, ViteManifestEntry> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return false;
  }
  const obj = data as Record<string, unknown>;
  // Reject esbuild metafile or webpack stats shapes explicitly
  if ('outputs' in obj && 'inputs' in obj) {
    return false;
  }
  if (Array.isArray(obj.assets) || Array.isArray(obj.chunks)) {
    return false;
  }

  const entries = Object.values(obj);
  if (entries.length === 0) {
    return false;
  }

  let validManifestEntries = 0;
  for (const val of entries) {
    if (!val || typeof val !== 'object' || Array.isArray(val)) {
      return false;
    }
    const rec = val as Record<string, unknown>;
    if (typeof rec.file !== 'string' || rec.file.trim().length === 0) {
      return false;
    }
    validManifestEntries += 1;
  }

  return validManifestEntries > 0;
}

export function parseViteManifest(
  data: unknown,
  sourceFile = 'manifest.json',
): ParsedBuildMetadata {
  if (!isViteManifestObject(data)) {
    throw new Error('Invalid Vite manifest.json structure.');
  }

  const warnings: string[] = [];
  const keyToFile = new Map<string, string>();
  const rawEntries = Object.entries(data);

  for (const [key, entry] of rawEntries) {
    keyToFile.set(key, cleanPath(entry.file));
  }

  const importedByMap = new Map<string, Set<string>>();
  const chunks: BuildChunkNode[] = [];
  const entryPoints: string[] = [];

  for (const [key, entry] of rawEntries) {
    const outputPath = cleanPath(entry.file);

    const resolvedImports: string[] = [];
    if (Array.isArray(entry.imports)) {
      for (const impKey of entry.imports) {
        if (typeof impKey !== 'string') continue;
        const target = keyToFile.get(impKey) ?? cleanPath(impKey);
        resolvedImports.push(target);
        if (!importedByMap.has(target)) {
          importedByMap.set(target, new Set());
        }
        importedByMap.get(target)!.add(outputPath);
      }
    }

    const resolvedDynamicImports: string[] = [];
    if (Array.isArray(entry.dynamicImports)) {
      for (const dynKey of entry.dynamicImports) {
        if (typeof dynKey !== 'string') continue;
        const target = keyToFile.get(dynKey) ?? cleanPath(dynKey);
        resolvedDynamicImports.push(target);
        if (!importedByMap.has(target)) {
          importedByMap.set(target, new Set());
        }
        importedByMap.get(target)!.add(outputPath);
      }
    }

    const css = Array.isArray(entry.css)
      ? entry.css.filter((c): c is string => typeof c === 'string').map(cleanPath)
      : undefined;

    const assets = Array.isArray(entry.assets)
      ? entry.assets.filter((a): a is string => typeof a === 'string').map(cleanPath)
      : undefined;

    const isEntry = Boolean(entry.isEntry);
    const isDynamic = Boolean(entry.isDynamicEntry);

    if (isEntry) {
      entryPoints.push(outputPath);
    }

    const sourceInputs =
      typeof entry.src === 'string' && entry.src.trim().length > 0
        ? [{ path: cleanPath(entry.src) }]
        : key !== entry.file
          ? [{ path: cleanPath(key) }]
          : [];

    chunks.push({
      outputPath,
      name: typeof entry.name === 'string' ? entry.name : undefined,
      kind: isEntry ? 'entry' : isDynamic ? 'dynamic' : 'asset',
      imports: Array.from(new Set(resolvedImports)),
      dynamicImports: Array.from(new Set(resolvedDynamicImports)),
      importedBy: [],
      css,
      assets,
      inputs: sourceInputs,
    });
  }

  // Wire reverse importedBy links and classify shared chunks
  for (const chunk of chunks) {
    const parents = importedByMap.get(chunk.outputPath);
    if (parents) {
      chunk.importedBy = Array.from(parents).sort();
    }
    if (chunk.kind === 'asset' && chunk.importedBy.length > 0) {
      chunk.kind = 'shared';
    }
  }

  if (entryPoints.length === 0) {
    warnings.push('Vite manifest did not mark any entry with "isEntry: true".');
  }

  return {
    format: 'vite-manifest',
    sourceFile,
    label: 'Vite manifest.json',
    entryPoints: Array.from(new Set(entryPoints)).sort(),
    chunks,
    warnings,
  };
}
