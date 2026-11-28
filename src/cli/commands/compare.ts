import fs from 'node:fs/promises';
import path from 'node:path';
import { formatBytesCompact } from '../../core/analysis/assetMetrics.ts';
import { compareBuilds } from '../../core/comparison/compareBuilds.ts';
import type { BuildComparisonReport } from '../../core/types/index.ts';
import { extractSnapshotReport } from './analyze.ts';

export interface CompareCommandOptions {
  format?: string;
  out?: string;
}

function formatSignedBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  return bytes > 0 ? `+${formatBytesCompact(bytes)}` : formatBytesCompact(bytes);
}

function formatSignedPercent(pct: number | null): string {
  if (pct === null) return 'N/A';
  return `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`;
}

export function formatComparisonTable(comparison: BuildComparisonReport): string {
  const lines: string[] = [];
  const hr = '─'.repeat(86);

  lines.push(`BundleScope Comparison: ${comparison.baselineName} -> ${comparison.currentName}`);
  lines.push(hr);
  lines.push(`Identifier: ${comparison.identifierStrategy}`);
  lines.push(`Note: ${comparison.limitationNote}`);
  lines.push('');

  const rows: Array<[string, typeof comparison.totals.raw]> = [
    ['Total Raw', comparison.totals.raw],
    ['Total Gzip', comparison.totals.gzip],
    ['Total Brotli', comparison.totals.brotli],
    ['JavaScript', comparison.totals.javascript],
    ['CSS', comparison.totals.css],
    ['Images', comparison.totals.images],
    ['Fonts', comparison.totals.fonts],
  ];

  for (const [label, diff] of rows) {
    lines.push(
      `  ${label.padEnd(14)} ${formatBytesCompact(diff.previousBytes).padStart(11)} -> ${formatBytesCompact(diff.currentBytes).padStart(11)}  (${formatSignedBytes(diff.diffBytes).padStart(11)}, ${formatSignedPercent(diff.diffPercent).padStart(8)})  [${diff.status}]`,
    );
  }

  lines.push('');
  lines.push(
    `Asset Counts: +${comparison.added.length} added | -${comparison.removed.length} removed | ~${comparison.modified.length} modified | ${comparison.unchanged.length} unchanged`,
  );

  if (comparison.largestIncreases.length > 0) {
    lines.push('');
    lines.push('Largest Increases');
    lines.push(hr);
    for (const item of comparison.largestIncreases.slice(0, 10)) {
      lines.push(
        `  [${item.status.toUpperCase().padEnd(9)}] ${item.relativePath.padEnd(42)} ${formatSignedBytes(item.rawDiffBytes)}`,
      );
    }
  }

  return lines.join('\n');
}

export function formatComparisonMarkdown(comparison: BuildComparisonReport): string {
  const lines: string[] = [];
  lines.push(`# BundleScope Build Comparison`);
  lines.push('');
  lines.push(`- **Baseline**: ${comparison.baselineName} (${comparison.baselineAnalyzedAt})`);
  lines.push(`- **Current**: ${comparison.currentName} (${comparison.currentAnalyzedAt})`);
  lines.push(`- **Matching Strategy**: ${comparison.identifierStrategy}`);
  lines.push('');
  lines.push(`> ${comparison.limitationNote}`);
  lines.push('');
  lines.push('| Metric | Baseline | Current | Difference | % Change | Status |');
  lines.push('| :--- | ---: | ---: | ---: | ---: | :--- |');

  const rows: Array<[string, typeof comparison.totals.raw]> = [
    ['Total Raw', comparison.totals.raw],
    ['Total Gzip', comparison.totals.gzip],
    ['Total Brotli', comparison.totals.brotli],
    ['JavaScript', comparison.totals.javascript],
    ['CSS', comparison.totals.css],
    ['Images', comparison.totals.images],
    ['Fonts', comparison.totals.fonts],
  ];

  for (const [label, diff] of rows) {
    lines.push(
      `| ${label} | ${formatBytesCompact(diff.previousBytes)} | ${formatBytesCompact(diff.currentBytes)} | ${formatSignedBytes(diff.diffBytes)} | ${formatSignedPercent(diff.diffPercent)} | ${diff.status} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

export async function runCompareCommand(
  baselinePath: string,
  currentPath: string,
  options: CompareCommandOptions,
): Promise<{ output: string; comparison: BuildComparisonReport }> {
  const format = (options.format ?? 'table').toLowerCase();
  if (!['table', 'json', 'markdown', 'md'].includes(format)) {
    throw new Error(`Unsupported format "${options.format}". Use table, json, or markdown.`);
  }

  let rawBaseline: unknown;
  let rawCurrent: unknown;

  try {
    rawBaseline = JSON.parse(await fs.readFile(path.resolve(baselinePath), 'utf8'));
  } catch (err) {
    throw new Error(`Failed to read baseline file "${baselinePath}": ${(err as Error).message}`);
  }

  try {
    rawCurrent = JSON.parse(await fs.readFile(path.resolve(currentPath), 'utf8'));
  } catch (err) {
    throw new Error(`Failed to read current file "${currentPath}": ${(err as Error).message}`);
  }

  const baseline = extractSnapshotReport(rawBaseline, baselinePath);
  const current = extractSnapshotReport(rawCurrent, currentPath);
  const comparison = compareBuilds(baseline, current);

  let output: string;
  if (format === 'json') {
    output = JSON.stringify(comparison, null, 2);
  } else if (format === 'markdown' || format === 'md') {
    output = formatComparisonMarkdown(comparison);
  } else {
    output = formatComparisonTable(comparison);
  }

  if (options.out) {
    const resolvedOut = path.resolve(options.out);
    await fs.mkdir(path.dirname(resolvedOut), { recursive: true });
    await fs.writeFile(resolvedOut, output, 'utf8');
  }

  return { output, comparison };
}
