import type {
  BuildChunkNode,
  ParsedBuildMetadata,
  SourceInputContribution,
} from '../types/index.ts';

interface WebpackAsset {
  name: string;
  size?: number;
  chunks?: Array<string | number>;
  chunkNames?: string[];
}

interface WebpackModule {
  name?: string;
  identifier?: string;
  size?: number;
  chunks?: Array<string | number>;
}

interface WebpackChunk {
  id: string | number;
  names?: string[];
  files?: string[];
  size?: number;
  initial?: boolean;
  entry?: boolean;
  parents?: Array<string | number>;
  children?: Array<string | number>;
  modules?: WebpackModule[];
}

interface WebpackEntrypoint {
  name?: string;
  chunks?: Array<string | number>;
  assets?: Array<string | { name: string }>;
}

interface WebpackStats {
  assets?: WebpackAsset[];
  chunks?: WebpackChunk[];
  entrypoints?: Record<string, WebpackEntrypoint>;
  modules?: WebpackModule[];
}

function cleanPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
}

export function isWebpackStatsObject(data: unknown): data is WebpackStats {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return false;
  }
  const obj = data as Record<string, unknown>;
  const hasAssets = Array.isArray(obj.assets);
  const hasChunks = Array.isArray(obj.chunks);
  const hasEntrypoints =
    Boolean(obj.entrypoints) &&
    typeof obj.entrypoints === 'object' &&
    !Array.isArray(obj.entrypoints);

  if (!hasAssets && !hasChunks && !hasEntrypoints) {
    return false;
  }

  if (hasAssets) {
    const assets = obj.assets as unknown[];
    const validAssets = assets.every(
      (a) => a && typeof a === 'object' && typeof (a as Record<string, unknown>).name === 'string',
    );
    if (!validAssets) return false;
  }

  if (hasChunks) {
    const chunks = obj.chunks as unknown[];
    const validChunks = chunks.every(
      (c) =>
        c &&
        typeof c === 'object' &&
        ('id' in (c as Record<string, unknown>) || Array.isArray((c as Record<string, unknown>).files)),
    );
    if (!validChunks) return false;
  }

  return true;
}

export function parseWebpackStats(
  data: unknown,
  sourceFile = 'stats.json',
): ParsedBuildMetadata {
  if (!isWebpackStatsObject(data)) {
    throw new Error('Invalid Webpack stats JSON structure.');
  }

  const warnings: string[] = [];
  const entryAssetSet = new Set<string>();
  const entryChunkIds = new Set<string>();

  if (data.entrypoints && typeof data.entrypoints === 'object') {
    for (const ep of Object.values(data.entrypoints)) {
      if (!ep || typeof ep !== 'object') continue;
      if (Array.isArray(ep.chunks)) {
        for (const cid of ep.chunks) {
          entryChunkIds.add(String(cid));
        }
      }
      if (Array.isArray(ep.assets)) {
        for (const asset of ep.assets) {
          const name = typeof asset === 'string' ? asset : asset?.name;
          if (typeof name === 'string' && name.trim().length > 0) {
            entryAssetSet.add(cleanPath(name));
          }
        }
      }
    }
  }

  const chunkIdToFiles = new Map<string, string[]>();
  const rawChunks = Array.isArray(data.chunks) ? data.chunks : [];

  for (const chunk of rawChunks) {
    const id = String(chunk.id);
    const files = Array.isArray(chunk.files)
      ? chunk.files.filter((f): f is string => typeof f === 'string').map(cleanPath)
      : [];
    chunkIdToFiles.set(id, files);
  }

  // Map top-level modules to chunk IDs when chunk.modules is absent
  const modulesByChunkId = new Map<string, SourceInputContribution[]>();
  if (Array.isArray(data.modules)) {
    for (const mod of data.modules) {
      if (!mod || !Array.isArray(mod.chunks)) continue;
      const modName = mod.name ?? mod.identifier;
      if (typeof modName !== 'string' || modName.trim().length === 0) continue;
      for (const cid of mod.chunks) {
        const key = String(cid);
        if (!modulesByChunkId.has(key)) {
          modulesByChunkId.set(key, []);
        }
        modulesByChunkId.get(key)!.push({
          path: cleanPath(modName),
          bytesInOutput: typeof mod.size === 'number' ? mod.size : undefined,
        });
      }
    }
  }

  const assetSizeMap = new Map<string, number>();
  if (Array.isArray(data.assets)) {
    for (const asset of data.assets) {
      if (typeof asset.name === 'string' && typeof asset.size === 'number') {
        assetSizeMap.set(cleanPath(asset.name), asset.size);
      }
    }
  }

  const nodeMap = new Map<string, BuildChunkNode>();

  for (const chunk of rawChunks) {
    const id = String(chunk.id);
    const files = chunkIdToFiles.get(id) ?? [];
    const chunkName = Array.isArray(chunk.names) && chunk.names.length > 0 ? chunk.names[0] : undefined;
    const isEntry =
      Boolean(chunk.entry) ||
      Boolean(chunk.initial) ||
      entryChunkIds.has(id) ||
      files.some((f) => entryAssetSet.has(f));

    const parentFiles: string[] = [];
    if (Array.isArray(chunk.parents)) {
      for (const pid of chunk.parents) {
        const pf = chunkIdToFiles.get(String(pid));
        if (pf) parentFiles.push(...pf);
      }
    }

    const childFiles: string[] = [];
    if (Array.isArray(chunk.children)) {
      for (const cid of chunk.children) {
        const cf = chunkIdToFiles.get(String(cid));
        if (cf) childFiles.push(...cf);
      }
    }

    const chunkInputs: SourceInputContribution[] = [];
    if (Array.isArray(chunk.modules) && chunk.modules.length > 0) {
      for (const mod of chunk.modules) {
        const modName = mod.name ?? mod.identifier;
        if (typeof modName === 'string' && modName.trim().length > 0) {
          chunkInputs.push({
            path: cleanPath(modName),
            bytesInOutput: typeof mod.size === 'number' ? mod.size : undefined,
          });
        }
      }
    } else if (modulesByChunkId.has(id)) {
      chunkInputs.push(...modulesByChunkId.get(id)!);
    }
    chunkInputs.sort((a, b) => (b.bytesInOutput ?? 0) - (a.bytesInOutput ?? 0));

    for (const file of files) {
      const kind: BuildChunkNode['kind'] = isEntry
        ? 'entry'
        : chunk.initial === false
          ? 'dynamic'
          : parentFiles.length > 0
            ? 'shared'
            : 'asset';

      if (isEntry) {
        entryAssetSet.add(file);
      }

      const cssFiles = files.filter((f) => f.endsWith('.css') && f !== file);

      nodeMap.set(file, {
        outputPath: file,
        name: chunkName,
        kind,
        rawBytes: assetSizeMap.get(file) ?? (typeof chunk.size === 'number' ? chunk.size : undefined),
        imports: [],
        dynamicImports: Array.from(new Set(childFiles.filter((cf) => cf !== file))),
        importedBy: Array.from(new Set(parentFiles.filter((pf) => pf !== file))),
        css: cssFiles.length > 0 ? cssFiles : undefined,
        inputs: chunkInputs,
      });
    }
  }

  // Also include assets listed in stats.assets even if stats.chunks was omitted
  if (Array.isArray(data.assets)) {
    for (const asset of data.assets) {
      const outputPath = cleanPath(asset.name);
      if (nodeMap.has(outputPath)) continue;
      const isEntry = entryAssetSet.has(outputPath);
      nodeMap.set(outputPath, {
        outputPath,
        name: Array.isArray(asset.chunkNames) ? asset.chunkNames[0] : undefined,
        kind: isEntry ? 'entry' : 'asset',
        rawBytes: typeof asset.size === 'number' ? asset.size : undefined,
        imports: [],
        dynamicImports: [],
        importedBy: [],
        inputs: [],
      });
    }
  }

  if (rawChunks.length === 0) {
    warnings.push(
      'Webpack stats did not include a "chunks" array; chunk import relationships are limited.',
    );
  }

  return {
    format: 'webpack-stats',
    sourceFile,
    label: 'Webpack stats JSON',
    entryPoints: Array.from(entryAssetSet).sort(),
    chunks: Array.from(nodeMap.values()),
    warnings,
  };
}
