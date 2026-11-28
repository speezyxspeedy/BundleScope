import { describe, expect, it } from 'vitest';
import { analyzeRawAssets } from '../src/core/analysis/analyzeBuild.ts';
import { parseEsbuildMetafile } from '../src/core/metadata/esbuildParser.ts';
import { detectAndParseMetadata } from '../src/core/metadata/metadataDetector.ts';
import { parseViteManifest } from '../src/core/metadata/viteParser.ts';
import { parseWebpackStats } from '../src/core/metadata/webpackParser.ts';

describe('Build Metadata Parsers & Detector', () => {
  it('parses Vite manifest.json with entries, dynamic imports, and shared chunks', () => {
    const manifest = {
      'src/main.tsx': {
        file: 'assets/index.js',
        src: 'src/main.tsx',
        isEntry: true,
        imports: ['_vendor.js'],
        dynamicImports: ['src/Chart.tsx'],
        css: ['assets/main.css'],
      },
      '_vendor.js': {
        file: 'assets/vendor.js',
      },
      'src/Chart.tsx': {
        file: 'assets/chart.js',
        src: 'src/Chart.tsx',
        isDynamicEntry: true,
        imports: ['_vendor.js'],
      },
    };

    const parsed = parseViteManifest(manifest, 'manifest.json');
    expect(parsed.format).toBe('vite-manifest');
    expect(parsed.entryPoints).toEqual(['assets/index.js']);

    const entryChunk = parsed.chunks.find((c) => c.outputPath === 'assets/index.js');
    expect(entryChunk?.kind).toBe('entry');
    expect(entryChunk?.imports).toEqual(['assets/vendor.js']);
    expect(entryChunk?.dynamicImports).toEqual(['assets/chart.js']);

    const vendorChunk = parsed.chunks.find((c) => c.outputPath === 'assets/vendor.js');
    expect(vendorChunk?.kind).toBe('shared');
    expect(vendorChunk?.importedBy).toEqual(['assets/chart.js', 'assets/index.js']);
  });

  it('parses esbuild metafile JSON with entryPoint, dynamic imports, and bytesInOutput', () => {
    const metafile = {
      inputs: {
        'src/index.ts': { bytes: 1000 },
        'src/lazy.ts': { bytes: 500 },
      },
      outputs: {
        'dist/app.js': {
          bytes: 1200,
          entryPoint: 'src/index.ts',
          imports: [{ path: 'dist/lazy.js', kind: 'dynamic-import' }],
          inputs: {
            'src/index.ts': { bytesInOutput: 1150 },
          },
        },
        'dist/lazy.js': {
          bytes: 480,
          imports: [],
          inputs: {
            'src/lazy.ts': { bytesInOutput: 450 },
          },
        },
      },
    };

    const parsed = parseEsbuildMetafile(metafile, 'metafile.json');
    expect(parsed.format).toBe('esbuild-metafile');
    expect(parsed.entryPoints).toEqual(['dist/app.js']);

    const appChunk = parsed.chunks.find((c) => c.outputPath === 'dist/app.js');
    expect(appChunk?.dynamicImports).toEqual(['dist/lazy.js']);
    expect(appChunk?.inputs).toEqual([{ path: 'src/index.ts', bytesInOutput: 1150 }]);

    const lazyChunk = parsed.chunks.find((c) => c.outputPath === 'dist/lazy.js');
    expect(lazyChunk?.kind).toBe('dynamic');
    expect(lazyChunk?.importedBy).toEqual(['dist/app.js']);
  });

  it('parses Webpack stats JSON with entrypoints, parent/child chunks, and modules', () => {
    const stats = {
      entrypoints: {
        main: {
          chunks: [0, 1],
          assets: [{ name: 'vendors.js' }, { name: 'main.js' }],
        },
      },
      assets: [
        { name: 'vendors.js', size: 80000 },
        { name: 'main.js', size: 25000 },
        { name: 'async.js', size: 12000 },
      ],
      chunks: [
        { id: 0, names: ['vendors'], files: ['vendors.js'], initial: true, parents: [], children: [1] },
        {
          id: 1,
          names: ['main'],
          files: ['main.js'],
          initial: true,
          entry: true,
          parents: [0],
          children: [2],
          modules: [{ name: './src/index.ts', size: 4200 }],
        },
        { id: 2, names: ['async'], files: ['async.js'], initial: false, parents: [1], children: [] },
      ],
    };

    const parsed = parseWebpackStats(stats, 'stats.json');
    expect(parsed.format).toBe('webpack-stats');
    expect(parsed.entryPoints).toContain('main.js');
    expect(parsed.entryPoints).toContain('vendors.js');

    const asyncChunk = parsed.chunks.find((c) => c.outputPath === 'async.js');
    expect(asyncChunk?.kind).toBe('dynamic');
    expect(asyncChunk?.importedBy).toEqual(['main.js']);

    const mainChunk = parsed.chunks.find((c) => c.outputPath === 'main.js');
    expect(mainChunk?.inputs[0]).toEqual({ path: 'src/index.ts', bytesInOutput: 4200 });
  });

  it('handles invalid metadata JSON gracefully and falls back to file-level analysis', () => {
    const report = analyzeRawAssets([
      { relativePath: 'manifest.json', content: Buffer.from('{ invalid json !!!', 'utf8') },
      { relativePath: 'app.js', content: Buffer.from('console.log("hi");', 'utf8') },
    ]);

    expect(report.analysisMode).toBe('file-level');
    expect(report.metadata).toBeNull();
    expect(report.warnings.some((w) => w.includes('manifest.json'))).toBe(true);
    expect(report.assets.find((a) => a.relativePath === 'app.js')?.imports).toBeUndefined();
  });

  it('handles missing optional fields in metadata without throwing', () => {
    const minimalWebpack = {
      assets: [{ name: 'bundle.js', size: 1024 }],
    };
    const detected = detectAndParseMetadata([
      { relativePath: 'stats.json', content: Buffer.from(JSON.stringify(minimalWebpack)) },
    ]);

    expect(detected.metadata?.format).toBe('webpack-stats');
    expect(detected.metadata?.chunks).toHaveLength(1);
    expect(detected.warnings.some((w) => w.includes('chunks'))).toBe(true);

    const minimalVite = {
      'main.js': { file: 'assets/main.js' },
    };
    const viteParsed = parseViteManifest(minimalVite);
    expect(viteParsed.entryPoints).toEqual([]);
    expect(viteParsed.warnings.length).toBeGreaterThan(0);
  });
});
