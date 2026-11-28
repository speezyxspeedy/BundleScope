import type {
  BuildChunkNode,
  ParsedBuildMetadata,
  SourceInputContribution,
} from '../types/index.ts';

interface EsbuildMetaOutput {
  bytes?: number;
  inputs?: Record<string, { bytesInOutput?: number }>;
  imports?: Array<{ path?: string; kind?: string; external?: boolean }>;
  exports?: string[];
  entryPoint?: string;
  cssBundle?: string;
}

interface EsbuildMetafile {
  inputs?: Record<string, unknown>;
  outputs: Record<string, EsbuildMetaOutput>;
}

function cleanPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
}

export function isEsbuildMetafileObject(data: unknown): data is EsbuildMetafile {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return false;
  }
  const obj = data as Record<string, unknown>;
  if (!obj.outputs || typeof obj.outputs !== 'object' || Array.isArray(obj.outputs)) {
    return false;
  }
  // esbuild metafiles always have outputs map where values contain numeric bytes or inputs object
  const outputValues = Object.values(obj.outputs as Record<string, unknown>);
  if (outputValues.length === 0) {
    return false;
  }
  return outputValues.every((v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
    const rec = v as Record<string, unknown>;
    return typeof rec.bytes === 'number' || (rec.inputs && typeof rec.inputs === 'object');
  });
}

export function parseEsbuildMetafile(
  data: unknown,
  sourceFile = 'metafile.json',
): ParsedBuildMetadata {
  if (!isEsbuildMetafileObject(data)) {
    throw new Error('Invalid esbuild metafile JSON structure.');
  }

  const warnings: string[] = [];
  const importedByMap = new Map<string, Set<string>>();
  const dynamicTargetSet = new Set<string>();
  const entryPoints: string[] = [];
  const chunks: BuildChunkNode[] = [];

  for (const [rawOutputPath, output] of Object.entries(data.outputs)) {
    const outputPath = cleanPath(rawOutputPath);
    const imports: string[] = [];
    const dynamicImports: string[] = [];

    if (Array.isArray(output.imports)) {
      for (const imp of output.imports) {
        if (!imp || typeof imp.path !== 'string' || imp.external) continue;
        const targetPath = cleanPath(imp.path);
        if (imp.kind === 'dynamic-import') {
          dynamicImports.push(targetPath);
          dynamicTargetSet.add(targetPath);
        } else {
          imports.push(targetPath);
        }
        if (!importedByMap.has(targetPath)) {
          importedByMap.set(targetPath, new Set());
        }
        importedByMap.get(targetPath)!.add(outputPath);
      }
    }

    const inputs: SourceInputContribution[] = [];
    if (output.inputs && typeof output.inputs === 'object') {
      for (const [inputPath, info] of Object.entries(output.inputs)) {
        inputs.push({
          path: cleanPath(inputPath),
          bytesInOutput:
            info && typeof info.bytesInOutput === 'number' ? info.bytesInOutput : undefined,
        });
      }
      inputs.sort((a, b) => (b.bytesInOutput ?? 0) - (a.bytesInOutput ?? 0));
    }

    const isEntry = typeof output.entryPoint === 'string' && output.entryPoint.length > 0;
    if (isEntry) {
      entryPoints.push(outputPath);
    }

    const css =
      typeof output.cssBundle === 'string' && output.cssBundle.length > 0
        ? [cleanPath(output.cssBundle)]
        : undefined;

    chunks.push({
      outputPath,
      name: isEntry ? cleanPath(output.entryPoint!) : undefined,
      kind: isEntry ? 'entry' : 'asset',
      rawBytes: typeof output.bytes === 'number' ? output.bytes : undefined,
      imports: Array.from(new Set(imports)),
      dynamicImports: Array.from(new Set(dynamicImports)),
      importedBy: [],
      css,
      inputs,
    });
  }

  for (const chunk of chunks) {
    const parents = importedByMap.get(chunk.outputPath);
    if (parents) {
      chunk.importedBy = Array.from(parents).sort();
    }
    if (chunk.kind !== 'entry') {
      if (dynamicTargetSet.has(chunk.outputPath)) {
        chunk.kind = 'dynamic';
      } else if (chunk.importedBy.length > 0) {
        chunk.kind = 'shared';
      }
    }
  }

  if (entryPoints.length === 0) {
    warnings.push('esbuild metafile did not specify any "entryPoint" properties on outputs.');
  }

  return {
    format: 'esbuild-metafile',
    sourceFile,
    label: 'esbuild metafile JSON',
    entryPoints: Array.from(new Set(entryPoints)).sort(),
    chunks,
    warnings,
  };
}
