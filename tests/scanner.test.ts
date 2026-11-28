import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { analyzeDirectory } from '../src/core/analysis/analyzeBuild.ts';
import { prepareMemoryAssets, scanDirectory } from '../src/core/scanner/assetScanner.ts';
import { classifyFile, normalizeAssetPath } from '../src/core/scanner/fileClassifier.ts';

const tempDirs: string[] = [];

async function makeTempDir(prefix = 'bundlescope-scan-'): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('Asset Scanner & File Classifier', () => {
  it('handles an empty build directory without error', async () => {
    const dir = await makeTempDir();
    const res = await scanDirectory(dir);
    expect(res.assets).toEqual([]);
    expect(res.totalBytes).toBe(0);
    expect(res.warnings).toEqual([]);
  });

  it('scans multiple assets and computes exact raw file sizes', async () => {
    const dir = await makeTempDir();
    const jsContent = 'export const answer = 42;\n';
    const cssContent = 'body { color: #e2e8f0; }\n';
    const htmlContent = '<!doctype html><html><body></body></html>';

    await fs.writeFile(path.join(dir, 'app.js'), jsContent, 'utf8');
    await fs.writeFile(path.join(dir, 'styles.css'), cssContent, 'utf8');
    await fs.writeFile(path.join(dir, 'index.html'), htmlContent, 'utf8');

    const res = await scanDirectory(dir);
    expect(res.assets).toHaveLength(3);
    expect(res.totalBytes).toBe(
      Buffer.byteLength(jsContent) +
        Buffer.byteLength(cssContent) +
        Buffer.byteLength(htmlContent),
    );

    const jsAsset = res.assets.find((a) => a.relativePath === 'app.js');
    expect(jsAsset?.content.byteLength).toBe(Buffer.byteLength(jsContent));
  });

  it('recursively scans nested directories with normalized forward-slash paths', async () => {
    const dir = await makeTempDir();
    await fs.mkdir(path.join(dir, 'assets', 'chunks'), { recursive: true });
    await fs.mkdir(path.join(dir, 'assets', 'fonts'), { recursive: true });

    await fs.writeFile(path.join(dir, 'assets', 'chunks', 'vendor.js'), 'const a = 1;');
    await fs.writeFile(path.join(dir, 'assets', 'fonts', 'sans.woff2'), Buffer.from('wOF2data'));

    const res = await scanDirectory(dir);
    const paths = res.assets.map((a) => a.relativePath).sort();
    expect(paths).toEqual(['assets/chunks/vendor.js', 'assets/fonts/sans.woff2']);
    expect(classifyFile('assets/fonts/sans.woff2').category).toBe('Fonts');
  });

  it('classifies unknown extensions as Other and skips blocked executables', async () => {
    const dir = await makeTempDir();
    await fs.writeFile(path.join(dir, 'shader.glsl'), 'void main() {}');
    await fs.writeFile(path.join(dir, 'installer.exe'), Buffer.from([0x4d, 0x5a, 0x90]));

    const res = await scanDirectory(dir);
    expect(res.assets.map((a) => a.relativePath)).toEqual(['shader.glsl']);
    expect(classifyFile('shader.glsl')).toEqual({
      extension: '.glsl',
      category: 'Other',
      assetType: 'GLSL Asset',
    });
    expect(res.warnings.some((w) => w.includes('installer.exe'))).toBe(true);
  });

  it('rejects non-existent or non-directory targets cleanly', async () => {
    const missing = path.join(os.tmpdir(), 'bundlescope-does-not-exist-99999');
    await expect(scanDirectory(missing)).rejects.toThrow(/does not exist/i);

    const dir = await makeTempDir();
    const filePath = path.join(dir, 'not-a-dir.js');
    await fs.writeFile(filePath, 'console.log(1);');
    await expect(scanDirectory(filePath)).rejects.toThrow(/not a directory/i);
  });

  it('blocks directory traversal and Windows drive paths in normalizeAssetPath and prepareMemoryAssets', () => {
    expect(() => normalizeAssetPath('../secret.js')).toThrow(/traversal/i);
    expect(() => normalizeAssetPath('assets/../../etc/passwd')).toThrow(/traversal/i);
    expect(() => normalizeAssetPath('C:\\Windows\\system32\\cmd.exe')).toThrow(/drive/i);
    expect(() => normalizeAssetPath('foo\0bar.js')).toThrow(/null bytes/i);
    expect(normalizeAssetPath('assets\\js\\main.js')).toBe('assets/js/main.js');

    expect(() =>
      prepareMemoryAssets([
        { relativePath: '../evil.js', content: Buffer.from('bad') },
      ]),
    ).toThrow(/traversal/i);
  });

  it('never executes uploaded or scanned JavaScript payloads', async () => {
    const dir = await makeTempDir();
    const markerFile = path.join(dir, 'pwned.txt');
    const maliciousJs = `
      const fs = require('node:fs');
      fs.writeFileSync(${JSON.stringify(markerFile)}, 'EXECUTED');
      throw new Error('SHOULD_NEVER_EXECUTE');
    `;
    await fs.writeFile(path.join(dir, 'malicious.js'), maliciousJs, 'utf8');

    const report = await analyzeDirectory(dir);
    expect(report.summary.totalAssets).toBe(1);
    expect(report.assets[0].relativePath).toBe('malicious.js');
    await expect(fs.access(markerFile)).rejects.toThrow();
  });
});
