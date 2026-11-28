export interface StagedFile {
  id: string;
  file: File;
  relativePath: string;
  extension: string;
  size: number;
}

const BLOCKED_EXTENSIONS = new Set([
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
]);

const IGNORED_NAMES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

function extractExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx === -1 ? '(none)' : name.slice(idx).toLowerCase();
}

function cleanClientPath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^(\.\/)+/, '');
  const parts = normalized.split('/').filter((p) => p !== '' && p !== '.');
  if (parts.some((p) => p === '..')) {
    throw new Error(`Rejected unsafe path "${rawPath}".`);
  }
  return parts.join('/');
}

/**
 * Strips a common single root folder name when users drop or pick a folder (e.g., "dist/assets/app.js" -> "assets/app.js")
 * so paths align cleanly with build metadata like Vite manifest.json.
 */
export function normalizeStagedRootPaths(files: StagedFile[]): StagedFile[] {
  if (files.length === 0) return files;
  const firstSegments = files.map((f) => {
    const slash = f.relativePath.indexOf('/');
    return slash === -1 ? null : f.relativePath.slice(0, slash);
  });

  const firstRoot = firstSegments[0];
  if (firstRoot && firstSegments.every((seg) => seg === firstRoot)) {
    return files.map((f) => ({
      ...f,
      relativePath: f.relativePath.slice(firstRoot.length + 1),
    }));
  }
  return files;
}

export function validateAndStageFiles(
  entries: Array<{ file: File; rawPath: string }>,
): { staged: StagedFile[]; rejected: string[] } {
  const staged: StagedFile[] = [];
  const rejected: string[] = [];

  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.file.name)) {
      continue;
    }

    let relativePath: string;
    try {
      relativePath = cleanClientPath(entry.rawPath || entry.file.name);
    } catch (err) {
      rejected.push((err as Error).message);
      continue;
    }

    const ext = extractExt(entry.file.name);
    if (BLOCKED_EXTENSIONS.has(ext)) {
      rejected.push(`Rejected unsupported executable file "${relativePath}".`);
      continue;
    }

    if (entry.file.size > 25 * 1024 * 1024) {
      rejected.push(`Rejected "${relativePath}": exceeds 25 MB single-file upload limit.`);
      continue;
    }

    staged.push({
      id: `${relativePath}:${entry.file.size}:${entry.file.lastModified}`,
      file: entry.file,
      relativePath,
      extension: ext,
      size: entry.file.size,
    });
  }

  return {
    staged: normalizeStagedRootPaths(staged),
    rejected,
  };
}

interface WebkitEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (cb: (f: File) => void, errCb?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: WebkitEntry[]) => void, errCb?: (e: unknown) => void) => void;
  };
}

function readAllDirectoryEntries(entry: WebkitEntry): Promise<WebkitEntry[]> {
  return new Promise((resolve, reject) => {
    if (!entry.createReader) {
      resolve([]);
      return;
    }
    const reader = entry.createReader();
    const collected: WebkitEntry[] = [];

    function readNext() {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(collected);
          } else {
            collected.push(...batch);
            readNext();
          }
        },
        (err) => reject(err),
      );
    }
    readNext();
  });
}

async function traverseEntry(
  entry: WebkitEntry,
  prefix: string,
  out: Array<{ file: File; rawPath: string }>,
): Promise<void> {
  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((resolve, reject) => {
      entry.file!(resolve, reject);
    });
    const rawPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    out.push({ file, rawPath });
  } else if (entry.isDirectory) {
    if (entry.name === 'node_modules' || entry.name === '.git') {
      return;
    }
    const children = await readAllDirectoryEntries(entry);
    const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    for (const child of children) {
      await traverseEntry(child, nextPrefix, out);
    }
  }
}

export async function extractDroppedFiles(
  dataTransfer: DataTransfer,
): Promise<Array<{ file: File; rawPath: string }>> {
  const results: Array<{ file: File; rawPath: string }> = [];
  const items = Array.from(dataTransfer.items ?? []);

  const webkitEntries: WebkitEntry[] = [];
  for (const item of items) {
    const getAsEntry = (item as DataTransferItem & { webkitGetAsEntry?: () => WebkitEntry | null })
      .webkitGetAsEntry;
    if (typeof getAsEntry === 'function') {
      const entry = getAsEntry.call(item);
      if (entry) {
        webkitEntries.push(entry);
      }
    }
  }

  if (webkitEntries.length > 0) {
    for (const entry of webkitEntries) {
      await traverseEntry(entry, '', results);
    }
    return results;
  }

  const files = Array.from(dataTransfer.files ?? []);
  for (const file of files) {
    const webkitRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    results.push({
      file,
      rawPath: webkitRel && webkitRel.length > 0 ? webkitRel : file.name,
    });
  }
  return results;
}

export function extractInputFiles(fileList: FileList | null): Array<{ file: File; rawPath: string }> {
  if (!fileList) return [];
  return Array.from(fileList).map((file) => {
    const webkitRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    return {
      file,
      rawPath: webkitRel && webkitRel.length > 0 ? webkitRel : file.name,
    };
  });
}

export function detectMetadataHints(files: StagedFile[]): string[] {
  const hints: string[] = [];
  for (const f of files) {
    const lower = f.relativePath.toLowerCase();
    if (lower === 'manifest.json' || lower.endsWith('/manifest.json')) {
      hints.push(`Potential Vite manifest: ${f.relativePath}`);
    } else if (lower.includes('metafile') && lower.endsWith('.json')) {
      hints.push(`Potential esbuild metafile: ${f.relativePath}`);
    } else if (lower.includes('stats') && lower.endsWith('.json')) {
      hints.push(`Potential Webpack stats: ${f.relativePath}`);
    }
  }
  return hints;
}
