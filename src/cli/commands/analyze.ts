import fs from 'node:fs/promises';
import path from 'node:path';
import { analyzeDirectory } from '../../core/analysis/analyzeBuild.ts';
import { formatBytesCompact } from '../../core/analysis/assetMetrics.ts';
import { compareBuilds } from '../../core/comparison/compareBuilds.ts';
import { generateJsonReport } from '../../core/reports/jsonReport.ts';
import { generateMarkdownReport } from '../../core/reports/markdownReport.ts';
import type {
  BuildAnalysisReport,
  BuildComparisonReport,
  PerformanceBudgetConfig,
} from '../../core/types/index.ts';

export interface AnalyzeCommandOptions {
  format?: string;
  out?: string;
  compare?: string;
  budget?: string;
  name?: string;
}

async function readJsonFile<T>(filePath: string, label: string): Promise<T> {
  const resolved = path.resolve(filePath);
  let raw: string;
  try {
    raw = await fs.readFile(resolved, 'utf8');
  } catch (err) {
    throw new Error(`Unable to read ${label} file "${filePath}": ${(err as Error).message}`);
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(`Invalid JSON in ${label} file "${filePath}".`);
  }
}

export function extractSnapshotReport(parsed: unknown, sourceLabel: string): BuildAnalysisReport {
  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`Invalid snapshot structure in ${sourceLabel}.`);
  }
  const obj = parsed as Record<string, unknown>;
  // Support both direct BuildAnalysisReport and wrapped { report, comparison } exports
  const candidate =
    obj.report && typeof obj.report === 'object'
      ? (obj.report as Record<string, unknown>)
      : obj;

  if (
    candidate.tool !== 'BundleScope' ||
    !Array.isArray(candidate.assets) ||
    !candidate.summary
  ) {
    throw new Error(
      `File "${sourceLabel}" is not a valid BundleScope analysis snapshot JSON.`,
    );
  }
  return candidate as unknown as BuildAnalysisReport;
}

function padRight(str: string, len: number): string {
  if (str.length >= len) return str.slice(0, len - 1) + '…';
  return str + ' '.repeat(len - str.length);
}

function padLeft(str: string, len: number): string {
  if (str.length >= len) return str;
  return ' '.repeat(len - str.length) + str;
}

export function formatAnalysisTable(
  report: BuildAnalysisReport,
  comparison?: BuildComparisonReport,
): string {
  const lines: string[] = [];
  const hr = '─'.repeat(86);

  lines.push(`BundleScope Analysis — ${report.buildName}`);
  lines.push(hr);
  lines.push(
    `Mode: ${report.analysisMode === 'metadata-enriched' ? `Metadata-enriched (${report.metadata?.label})` : 'File-level asset analysis'}`,
  );
  lines.push(
    `Compression: Node.js zlib (Gzip level ${report.compressionSettings.gzipLevel}, Brotli quality ${report.compressionSettings.brotliQuality})`,
  );
  lines.push('');

  lines.push('Summary');
  lines.push(`  Total Assets:  ${report.summary.totalAssets}`);
  lines.push(`  Total Raw:     ${formatBytesCompact(report.summary.totalRawBytes)}`);
  lines.push(
    `  Total Gzip:    ${formatBytesCompact(report.summary.totalGzipBytes)} (${report.summary.totalGzipSavingsPercent.toFixed(1)}% saved)`,
  );
  lines.push(
    `  Total Brotli:  ${formatBytesCompact(report.summary.totalBrotliBytes)} (${report.summary.totalBrotliSavingsPercent.toFixed(1)}% saved)`,
  );
  lines.push(
    `  JavaScript:    ${formatBytesCompact(report.summary.totalJavaScriptBytes)}  |  CSS: ${formatBytesCompact(report.summary.totalCssBytes)}  |  Images: ${formatBytesCompact(report.summary.totalImageBytes)}  |  Fonts: ${formatBytesCompact(report.summary.totalFontBytes)}`,
  );
  lines.push('');

  lines.push('Top Assets (by Raw Size)');
  lines.push(
    `${padRight('File', 42)} ${padRight('Category', 11)} ${padLeft('Raw', 10)} ${padLeft('Gzip', 10)} ${padLeft('Brotli', 10)}`,
  );
  lines.push(hr);
  for (const asset of report.assets.slice(0, 15)) {
    lines.push(
      `${padRight(asset.relativePath, 42)} ${padRight(asset.category, 11)} ${padLeft(formatBytesCompact(asset.rawBytes), 10)} ${padLeft(formatBytesCompact(asset.gzipBytes), 10)} ${padLeft(formatBytesCompact(asset.brotliBytes), 10)}`,
    );
  }
  lines.push('');

  if (report.budgetEvaluation) {
    const b = report.budgetEvaluation;
    lines.push(`Performance Budgets: ${b.overallStatus} (${b.passedCount} passed, ${b.failedCount} failed, ${b.unconfiguredCount} unconfigured)`);
    lines.push(hr);
    for (const rule of b.rules) {
      if (rule.status === 'NOT_CONFIGURED') continue;
      const limitStr = rule.limitBytes !== null ? formatBytesCompact(rule.limitBytes) : 'N/A';
      const extra =
        rule.exceededByBytes > 0
          ? ` (+${formatBytesCompact(rule.exceededByBytes)} over)`
          : '';
      lines.push(
        `  [${rule.status.padEnd(4)}] ${padRight(rule.label, 34)} ${padLeft(formatBytesCompact(rule.actualBytes), 10)} / ${limitStr}${extra}`,
      );
    }
    lines.push('');
  }

  if (comparison) {
    lines.push(`Comparison vs Baseline (${comparison.baselineName})`);
    lines.push(hr);
    const fmtDiff = (d: number) => (d > 0 ? `+${formatBytesCompact(d)}` : formatBytesCompact(d));
    lines.push(
      `  Raw:    ${formatBytesCompact(comparison.totals.raw.previousBytes)} -> ${formatBytesCompact(comparison.totals.raw.currentBytes)} (${fmtDiff(comparison.totals.raw.diffBytes)}, ${comparison.totals.raw.status})`,
    );
    lines.push(
      `  Gzip:   ${formatBytesCompact(comparison.totals.gzip.previousBytes)} -> ${formatBytesCompact(comparison.totals.gzip.currentBytes)} (${fmtDiff(comparison.totals.gzip.diffBytes)}, ${comparison.totals.gzip.status})`,
    );
    lines.push(
      `  Brotli: ${formatBytesCompact(comparison.totals.brotli.previousBytes)} -> ${formatBytesCompact(comparison.totals.brotli.currentBytes)} (${fmtDiff(comparison.totals.brotli.diffBytes)}, ${comparison.totals.brotli.status})`,
    );
    lines.push(
      `  Changes: +${comparison.added.length} added, -${comparison.removed.length} removed, ~${comparison.modified.length} modified, ${comparison.unchanged.length} unchanged`,
    );
    lines.push('');
  }

  if (report.warnings.length > 0) {
    lines.push('Warnings');
    for (const w of report.warnings) {
      lines.push(`  - ${w}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export async function runAnalyzeCommand(
  directory: string,
  options: AnalyzeCommandOptions,
): Promise<{ output: string; exitCode: number; report: BuildAnalysisReport }> {
  const format = (options.format ?? 'table').toLowerCase();
  if (!['table', 'json', 'markdown', 'md'].includes(format)) {
    throw new Error(`Unsupported format "${options.format}". Use table, json, or markdown.`);
  }

  let budgetConfig: PerformanceBudgetConfig | undefined;
  if (options.budget) {
    budgetConfig = await readJsonFile<PerformanceBudgetConfig>(options.budget, 'budget');
  }

  let baselineReport: BuildAnalysisReport | undefined;
  if (options.compare) {
    const rawBaseline = await readJsonFile<unknown>(options.compare, 'baseline');
    baselineReport = extractSnapshotReport(rawBaseline, options.compare);
  }

  const report = await analyzeDirectory(directory, {
    buildName: options.name,
    budget: budgetConfig,
  });

  const comparison = baselineReport ? compareBuilds(baselineReport, report) : undefined;

  let output: string;
  if (format === 'json') {
    output = generateJsonReport(report, comparison, true);
  } else if (format === 'markdown' || format === 'md') {
    output = generateMarkdownReport(report, comparison);
  } else {
    output = formatAnalysisTable(report, comparison);
  }

  if (options.out) {
    const resolvedOut = path.resolve(options.out);
    await fs.mkdir(path.dirname(resolvedOut), { recursive: true });
    await fs.writeFile(resolvedOut, output, 'utf8');
  }

  const budgetFailed = report.budgetEvaluation?.overallStatus === 'FAIL';
  return {
    output,
    exitCode: budgetFailed ? 1 : 0,
    report,
  };
}
