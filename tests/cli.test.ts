import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { runAnalyzeCommand } from '../src/cli/commands/analyze.ts';
import { runCompareCommand } from '../src/cli/commands/compare.ts';

const execFileAsync = promisify(execFile);
const tempFiles: string[] = [];

afterEach(async () => {
  while (tempFiles.length > 0) {
    const f = tempFiles.pop()!;
    await fs.rm(f, { recursive: true, force: true });
  }
});

describe('BundleScope CLI', () => {
  const sampleV1Dir = path.resolve(process.cwd(), 'samples', 'vite-app-v1');
  const sampleV2Dir = path.resolve(process.cwd(), 'samples', 'vite-app-v2');
  const sampleBudget = path.resolve(process.cwd(), 'samples', 'budget.json');

  it('runs basic table analysis against a real sample build directory', async () => {
    const res = await runAnalyzeCommand(sampleV1Dir, { format: 'table' });
    expect(res.exitCode).toBe(0);
    expect(res.output).toContain('BundleScope Analysis');
    expect(res.output).toContain('assets/vendor-react.js');
    expect(res.report.metadata?.format).toBe('vite-manifest');
    expect(res.report.summary.totalAssets).toBeGreaterThan(5);
  });

  it('rejects an invalid directory path cleanly', async () => {
    await expect(
      runAnalyzeCommand(path.join(os.tmpdir(), 'missing-dir-bundlescope-test'), {}),
    ).rejects.toThrow(/does not exist/i);
  });

  it('outputs valid JSON report when --format json is requested', async () => {
    const res = await runAnalyzeCommand(sampleV1Dir, { format: 'json' });
    const parsed = JSON.parse(res.output);
    expect(parsed.tool).toBe('BundleScope');
    expect(parsed.summary.totalRawBytes).toBeGreaterThan(0);
    expect(parsed.summary.totalBrotliBytes).toBeLessThan(parsed.summary.totalRawBytes);
  });

  it('writes a Markdown report to disk when --format markdown --out is specified', async () => {
    const outFile = path.join(os.tmpdir(), `bundlescope-cli-test-${Date.now()}.md`);
    tempFiles.push(outFile);

    const res = await runAnalyzeCommand(sampleV1Dir, {
      format: 'markdown',
      out: outFile,
    });

    expect(res.exitCode).toBe(0);
    const written = await fs.readFile(outFile, 'utf8');
    expect(written).toContain('# BundleScope Build Audit:');
    expect(written).toContain('## Asset Category Distribution');
  });

  it('returns non-zero exit code (1) when configured budgets fail', async () => {
    // vite-app-v2 has a charting regression exceeding samples/budget.json
    const res = await runAnalyzeCommand(sampleV2Dir, {
      format: 'table',
      budget: sampleBudget,
    });
    expect(res.report.budgetEvaluation?.overallStatus).toBe('FAIL');
    expect(res.exitCode).toBe(1);

    // Also verify real subprocess exit code via tsx CLI execution
    const tsxBin = path.resolve(
      process.cwd(),
      'node_modules',
      '.bin',
      process.platform === 'win32' ? 'tsx.cmd' : 'tsx',
    );
    const cliEntry = path.resolve(process.cwd(), 'src', 'cli', 'index.ts');

    let subprocessExitCode = 0;
    try {
      await execFileAsync(tsxBin, [
        cliEntry,
        'analyze',
        sampleV2Dir,
        '--budget',
        sampleBudget,
      ]);
    } catch (err) {
      subprocessExitCode = Number((err as { code?: number }).code ?? 1);
    }
    expect(subprocessExitCode).toBe(1);
  });

  it('compares two exported JSON snapshots via the compare command', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bundlescope-cmp-'));
    tempFiles.push(tmpDir);

    const baselinePath = path.join(tmpDir, 'baseline.json');
    const currentPath = path.join(tmpDir, 'current.json');

    await runAnalyzeCommand(sampleV1Dir, { format: 'json', out: baselinePath });
    await runAnalyzeCommand(sampleV2Dir, { format: 'json', out: currentPath });

    const cmp = await runCompareCommand(baselinePath, currentPath, { format: 'json' });
    const parsed = JSON.parse(cmp.output);

    expect(parsed.added.some((a: { relativePath: string }) => a.relativePath === 'assets/analytics-sdk.js')).toBe(
      true,
    );
    expect(parsed.removed.some((a: { relativePath: string }) => a.relativePath === 'assets/settings.js')).toBe(
      true,
    );
    expect(parsed.totals.javascript.status).toBe('Increased');
  });
});
