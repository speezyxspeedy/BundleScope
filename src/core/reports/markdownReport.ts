import { formatBytesCompact } from '../analysis/assetMetrics.ts';
import type {
  BuildAnalysisReport,
  BuildComparisonReport,
} from '../types/index.ts';

function formatSignedBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  return bytes > 0 ? `+${formatBytesCompact(bytes)}` : formatBytesCompact(bytes);
}

function formatSignedPercent(pct: number | null): string {
  if (pct === null) return 'N/A';
  if (pct === 0) return '0.00%';
  return `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`;
}

function escapeMdCell(value: string): string {
  return value.replace(/\|/g, '\\|');
}

/**
 * Generates a comprehensive Markdown audit summary directly from analyzed build data.
 */
export function generateMarkdownReport(
  report: BuildAnalysisReport,
  comparison?: BuildComparisonReport,
): string {
  const lines: string[] = [];

  lines.push(`# BundleScope Build Audit: ${report.buildName}`);
  lines.push('');
  lines.push(`- **Analyzed At**: ${report.analyzedAt}`);
  lines.push(
    `- **Analysis Mode**: ${report.analysisMode === 'metadata-enriched' ? 'Metadata-Enriched Analysis' : 'File-Level Asset Analysis'}`,
  );
  lines.push(`- **Scope Note**: ${report.analysisModeNote}`);
  lines.push(
    `- **Compression Settings**: Gzip level ${report.compressionSettings.gzipLevel}, Brotli quality ${report.compressionSettings.brotliQuality} (Node.js zlib)`,
  );
  lines.push('');

  // Summary
  lines.push('## Summary Metrics');
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('| :--- | ---: |');
  lines.push(`| Total Assets | ${report.summary.totalAssets} |`);
  lines.push(`| Total Raw Size | ${formatBytesCompact(report.summary.totalRawBytes)} (${report.summary.totalRawBytes} B) |`);
  lines.push(
    `| Total Gzip Size | ${formatBytesCompact(report.summary.totalGzipBytes)} (${report.summary.totalGzipSavingsPercent}% saved) |`,
  );
  lines.push(
    `| Total Brotli Size | ${formatBytesCompact(report.summary.totalBrotliBytes)} (${report.summary.totalBrotliSavingsPercent}% saved) |`,
  );
  lines.push(`| JavaScript (Raw) | ${formatBytesCompact(report.summary.totalJavaScriptBytes)} |`);
  lines.push(`| CSS (Raw) | ${formatBytesCompact(report.summary.totalCssBytes)} |`);
  lines.push(`| Images (Raw) | ${formatBytesCompact(report.summary.totalImageBytes)} |`);
  lines.push(`| Fonts (Raw) | ${formatBytesCompact(report.summary.totalFontBytes)} |`);
  if (report.summary.largestAsset) {
    lines.push(
      `| Largest Asset | \`${escapeMdCell(report.summary.largestAsset.relativePath)}\` (${formatBytesCompact(report.summary.largestAsset.rawBytes)}) |`,
    );
  }
  lines.push('');

  // Category Breakdown
  lines.push('## Asset Category Distribution');
  lines.push('');
  lines.push('| Category | Files | Raw Size | Gzip Size | Brotli Size | Share (Raw) |');
  lines.push('| :--- | ---: | ---: | ---: | ---: | ---: |');
  for (const cat of report.categoryBreakdown) {
    if (cat.fileCount === 0) continue;
    lines.push(
      `| ${cat.category} | ${cat.fileCount} | ${formatBytesCompact(cat.rawBytes)} | ${formatBytesCompact(cat.gzipBytes)} | ${formatBytesCompact(cat.brotliBytes)} | ${cat.sharePercent.toFixed(2)}% |`,
    );
  }
  lines.push('');

  // Performance Budgets
  if (report.budgetEvaluation) {
    const evalRes = report.budgetEvaluation;
    lines.push(`## Performance Budget Evaluation (${evalRes.overallStatus})`);
    lines.push('');
    lines.push(
      `Configured rules: ${evalRes.configuredCount} | Passed: ${evalRes.passedCount} | Failed: ${evalRes.failedCount} | Not Configured: ${evalRes.unconfiguredCount}`,
    );
    lines.push('');
    lines.push('| Budget Rule | Status | Actual | Limit | Exceeded By |');
    lines.push('| :--- | :--- | ---: | ---: | ---: |');
    for (const rule of evalRes.rules) {
      lines.push(
        `| ${rule.label} | **${rule.status}** | ${formatBytesCompact(rule.actualBytes)} | ${rule.limitBytes !== null ? formatBytesCompact(rule.limitBytes) : 'Not configured'} | ${rule.exceededByBytes > 0 ? formatBytesCompact(rule.exceededByBytes) : '-'} |`,
      );
    }
    lines.push('');
  }

  // Largest Assets
  const topAssets = report.assets.slice(0, 15);
  lines.push(`## Top ${topAssets.length} Largest Assets`);
  lines.push('');
  if (topAssets.length === 0) {
    lines.push('No assets found in this build.');
  } else {
    lines.push('| File | Category | Raw | Gzip | Brotli | Brotli Saved |');
    lines.push('| :--- | :--- | ---: | ---: | ---: | ---: |');
    for (const asset of topAssets) {
      lines.push(
        `| \`${escapeMdCell(asset.relativePath)}\` | ${asset.category} | ${formatBytesCompact(asset.rawBytes)} | ${formatBytesCompact(asset.gzipBytes)} | ${formatBytesCompact(asset.brotliBytes)} | ${formatBytesCompact(asset.brotliSavingsBytes)} (${asset.brotliSavingsPercent.toFixed(1)}%) |`,
      );
    }
  }
  lines.push('');

  // Large Asset Findings
  if (report.largeAssets.length > 0) {
    lines.push('## Large Asset Warnings');
    lines.push('');
    for (const finding of report.largeAssets) {
      lines.push(
        `- \`${finding.relativePath}\` (${formatBytesCompact(finding.rawBytes)}): ${finding.reason} (+${formatBytesCompact(finding.exceededByBytes)} over threshold)`,
      );
    }
    lines.push('');
  }

  // Build Structure (Metadata-Derived)
  if (report.metadata) {
    lines.push(`## Build Structure (Metadata-Derived: ${report.metadata.label})`);
    lines.push('');
    lines.push(`- **Metadata Source**: \`${report.metadata.sourceFile}\``);
    lines.push(
      `- **Entry Points (${report.metadata.entryPoints.length})**: ${report.metadata.entryPoints.length > 0 ? report.metadata.entryPoints.map((e) => `\`${e}\``).join(', ') : 'None declared'}`,
    );
    lines.push(`- **Tracked Chunks**: ${report.metadata.chunks.length}`);
    lines.push('');
  }

  // Build Comparison
  if (comparison) {
    lines.push(`## Build Comparison (${comparison.baselineName} vs ${comparison.currentName})`);
    lines.push('');
    lines.push(`> ${comparison.limitationNote}`);
    lines.push('');
    lines.push('| Metric | Baseline | Current | Difference | % Change | Status |');
    lines.push('| :--- | ---: | ---: | ---: | ---: | :--- |');
    const metricRows: Array<[string, typeof comparison.totals.raw]> = [
      ['Total Raw Size', comparison.totals.raw],
      ['Total Gzip Size', comparison.totals.gzip],
      ['Total Brotli Size', comparison.totals.brotli],
      ['JavaScript Size', comparison.totals.javascript],
      ['CSS Size', comparison.totals.css],
      ['Images Size', comparison.totals.images],
      ['Fonts Size', comparison.totals.fonts],
    ];
    for (const [label, diff] of metricRows) {
      lines.push(
        `| ${label} | ${formatBytesCompact(diff.previousBytes)} | ${formatBytesCompact(diff.currentBytes)} | ${formatSignedBytes(diff.diffBytes)} | ${formatSignedPercent(diff.diffPercent)} | ${diff.status} |`,
      );
    }
    lines.push('');
    lines.push(
      `Assets Added: **${comparison.added.length}** | Removed: **${comparison.removed.length}** | Modified: **${comparison.modified.length}** | Unchanged: **${comparison.unchanged.length}**`,
    );
    lines.push('');

    if (comparison.largestIncreases.length > 0) {
      lines.push('### Largest Size Increases');
      lines.push('');
      lines.push('| File | Status | Previous Raw | Current Raw | Raw Diff |');
      lines.push('| :--- | :--- | ---: | ---: | ---: |');
      for (const item of comparison.largestIncreases.slice(0, 10)) {
        lines.push(
          `| \`${escapeMdCell(item.relativePath)}\` | ${item.status} | ${formatBytesCompact(item.previousRawBytes)} | ${formatBytesCompact(item.currentRawBytes)} | ${formatSignedBytes(item.rawDiffBytes)} |`,
        );
      }
      lines.push('');
    }
  }

  // Methodology Caveats
  lines.push('## Methodology & Measurement Scope');
  lines.push('');
  lines.push(`- ${report.compressionSettings.note}`);
  lines.push(
    '- BundleScope measures static build assets on disk or in memory. It does not directly measure real-world page load time, runtime JavaScript execution, network latency, or Core Web Vitals.',
  );
  lines.push('');

  return lines.join('\n');
}
