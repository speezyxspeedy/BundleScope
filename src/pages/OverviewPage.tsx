import { AlertTriangle, ArrowRight } from 'lucide-react';
import type {
  AnalyzedAsset,
  BudgetEvaluationResult,
  BuildAnalysisReport,
} from '../core/types/index.ts';
import type { ScreenId } from '../components/Sidebar.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import {
  CATEGORY_COLORS,
  formatBytes,
  formatPercent,
  formatTimestamp,
} from '../utils/format.ts';

interface OverviewPageProps {
  report: BuildAnalysisReport | null;
  budgetEvaluation: BudgetEvaluationResult | null;
  recentReports: BuildAnalysisReport[];
  onSelectRecent: (report: BuildAnalysisReport) => void;
  onSelectAsset: (asset: AnalyzedAsset) => void;
  onNavigate: (screen: ScreenId) => void;
  onQuickLoadSample: () => void;
  loadingSample: boolean;
}

export function OverviewPage({
  report,
  budgetEvaluation,
  recentReports,
  onSelectRecent,
  onSelectAsset,
  onNavigate,
  onQuickLoadSample,
  loadingSample,
}: OverviewPageProps) {
  if (!report) {
    return (
      <EmptyState
        title="No build analyzed yet"
        description="Upload a frontend build directory (such as ./dist or ./build) to measure exact raw, Gzip, and Brotli sizes, inspect chunks, and verify performance budgets."
        onGoToWorkspace={() => onNavigate('workspace')}
        onLoadSample={onQuickLoadSample}
        loadingSample={loadingSample}
      />
    );
  }

  const { summary } = report;
  const activeCategories = report.categoryBreakdown.filter((c) => c.fileCount > 0);
  const top10Assets = report.assets.slice(0, 10);
  const budgetStatus = budgetEvaluation?.overallStatus ?? 'NOT_CONFIGURED';

  return (
    <div className="space-y-8">
      {/* Build Header Context */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-800/80">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 tracking-tight">{report.buildName}</h1>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 mt-1.5">
            <span>
              {report.analysisMode === 'metadata-enriched'
                ? `Metadata-enriched (${report.metadata?.label})`
                : 'File-level asset analysis'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Gzip L{report.compressionSettings.gzipLevel} / Brotli Q
              {report.compressionSettings.brotliQuality}
            </span>
            <span aria-hidden="true">·</span>
            <span>Analyzed {formatTimestamp(report.analyzedAt)}</span>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('treemap')}
            className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800/80 border border-slate-700 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Inspect Treemap
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800/80 border border-slate-700 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Export Report
          </button>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-4">
        <div className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400">Total Assets</div>
          <div className="text-2xl font-semibold text-slate-100 font-mono tabular-nums mt-1.5">
            {summary.totalAssets}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {activeCategories.length} categories
          </div>
        </div>

        <div className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400">Total Raw Size</div>
          <div className="text-2xl font-semibold text-slate-100 font-mono tabular-nums mt-1.5">
            {formatBytes(summary.totalRawBytes)}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            {summary.totalRawBytes.toLocaleString()} B
          </div>
        </div>

        <div className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400">Total Gzip Size</div>
          <div className="text-2xl font-semibold text-blue-300 font-mono tabular-nums mt-1.5">
            {formatBytes(summary.totalGzipBytes)}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            -{formatPercent(summary.totalGzipSavingsPercent)} saved
          </div>
        </div>

        <div className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400">Total Brotli Size</div>
          <div className="text-2xl font-semibold text-cyan-400 font-mono tabular-nums mt-1.5">
            {formatBytes(summary.totalBrotliBytes)}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
            -{formatPercent(summary.totalBrotliSavingsPercent)} saved
          </div>
        </div>

        <div className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400">Largest Asset</div>
          {summary.largestAsset ? (
            <>
              <div className="text-2xl font-semibold text-slate-100 font-mono tabular-nums mt-1.5">
                {formatBytes(summary.largestAsset.rawBytes)}
              </div>
              <button
                type="button"
                onClick={() => {
                  const found = report.assets.find(
                    (a) => a.relativePath === summary.largestAsset?.relativePath,
                  );
                  if (found) onSelectAsset(found);
                }}
                className="text-xs text-cyan-400 hover:underline font-mono truncate block w-full text-left mt-1"
                title={summary.largestAsset.relativePath}
              >
                {summary.largestAsset.relativePath}
              </button>
            </>
          ) : (
            <div className="text-sm text-slate-500 mt-2">None</div>
          )}
        </div>

        <div className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-4">
          <div className="text-xs text-slate-400">Budget Status</div>
          <div
            className={`text-2xl font-semibold font-mono mt-1.5 ${
              budgetStatus === 'PASS'
                ? 'text-emerald-400'
                : budgetStatus === 'FAIL'
                  ? 'text-rose-400'
                  : 'text-slate-400'
            }`}
          >
            {budgetStatus === 'NOT_CONFIGURED' ? 'UNSET' : budgetStatus}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('budgets')}
            className="text-xs text-slate-400 hover:text-cyan-400 mt-1 inline-flex items-center gap-1"
          >
            {budgetEvaluation && budgetEvaluation.configuredCount > 0
              ? `${budgetEvaluation.passedCount}/${budgetEvaluation.configuredCount} rules passed`
              : 'Configure budgets'}
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Category Distribution Section */}
      <section className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Asset Category Distribution</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Share of total raw output bytes with measured Gzip and Brotli compression per category.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-400">
            <span>JS {formatBytes(summary.totalJavaScriptBytes)}</span>
            <span>CSS {formatBytes(summary.totalCssBytes)}</span>
            <span>Images {formatBytes(summary.totalImageBytes)}</span>
            <span>Fonts {formatBytes(summary.totalFontBytes)}</span>
          </div>
        </div>

        {/* Stacked Proportional Distribution Bar */}
        <div
          className="h-3.5 w-full bg-slate-900 rounded-sm overflow-hidden flex gap-px"
          role="img"
          aria-label="Proportional asset category distribution bar"
        >
          {activeCategories.map((cat) => (
            <div
              key={cat.category}
              className={`${CATEGORY_COLORS[cat.category].barClass} h-full transition-opacity hover:opacity-90`}
              style={{ width: `${Math.max(cat.sharePercent, 0.5)}%` }}
              title={`${cat.category}: ${formatBytes(cat.rawBytes)} (${formatPercent(cat.sharePercent)})`}
            />
          ))}
        </div>

        {/* Category Breakdown Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Category</th>
                <th className="py-2.5 px-4 font-medium text-right">Files</th>
                <th className="py-2.5 px-4 font-medium text-right">Raw Size</th>
                <th className="py-2.5 px-4 font-medium text-right">Gzip Size</th>
                <th className="py-2.5 px-4 font-medium text-right">Brotli Size</th>
                <th className="py-2.5 pl-4 font-medium text-right">Raw Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {activeCategories.map((cat) => (
                <tr key={cat.category} className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-2.5 pr-4 font-medium text-slate-200">
                    <span className={CATEGORY_COLORS[cat.category].text}>{cat.category}</span>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-300">
                    {cat.fileCount}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-100">
                    {formatBytes(cat.rawBytes)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-300">
                    {formatBytes(cat.gzipBytes)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-cyan-300">
                    {formatBytes(cat.brotliBytes)}
                  </td>
                  <td className="py-2.5 pl-4 text-right font-mono tabular-nums text-slate-300">
                    {formatPercent(cat.sharePercent, 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Top 10 Largest Assets + Large Asset Warnings / Build Structure */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Top 10 Largest Assets */}
        <section className="xl:col-span-2 bg-[#0F1623] border border-slate-800/90 rounded-lg p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Top 10 Largest Assets</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Click any asset row to inspect compression breakdown and dependency links.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('explorer')}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              View all assets
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Asset Path</th>
                  <th className="py-2.5 px-3 font-medium">Category</th>
                  <th className="py-2.5 px-3 font-medium text-right">Raw</th>
                  <th className="py-2.5 px-3 font-medium text-right">Gzip</th>
                  <th className="py-2.5 px-3 font-medium text-right">Brotli</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Saved</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {top10Assets.map((asset) => (
                  <tr
                    key={asset.relativePath}
                    onClick={() => onSelectAsset(asset)}
                    className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-200 max-w-xs truncate">
                      <span title={asset.relativePath}>{asset.relativePath}</span>
                      {asset.isEntry && (
                        <span className="ml-2 text-cyan-400 font-sans font-medium">Entry</span>
                      )}
                      {asset.isDynamicEntry && (
                        <span className="ml-2 text-amber-400 font-sans font-medium">Dynamic</span>
                      )}
                    </td>
                    <td className={`py-2.5 px-3 text-xs ${CATEGORY_COLORS[asset.category].text}`}>
                      {asset.category}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-100">
                      {formatBytes(asset.rawBytes)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-300">
                      {formatBytes(asset.gzipBytes)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-cyan-300">
                      {formatBytes(asset.brotliBytes)}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-xs text-slate-400">
                      {formatPercent(asset.brotliSavingsPercent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right Column: Large Assets, Build Metadata Summary, Recent Analyses */}
        <div className="space-y-6">
          {/* Large Asset Warnings */}
          <section className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-5">
            <h2 className="text-sm font-semibold text-slate-100">Large Asset Detection</h2>
            <p className="text-xs text-slate-400 mt-1">
              Thresholds: JS {formatBytes(report.largeAssetThresholds.javascriptBytes)} · CSS{' '}
              {formatBytes(report.largeAssetThresholds.cssBytes)} · Images{' '}
              {formatBytes(report.largeAssetThresholds.imageBytes)}
            </p>
            {report.largeAssets.length === 0 ? (
              <p className="text-xs text-emerald-400 mt-4">
                No individual assets exceed the configured large-asset thresholds.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-slate-800/70">
                {report.largeAssets.slice(0, 6).map((finding) => (
                  <li key={finding.relativePath} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs text-amber-300 break-all">
                        {finding.relativePath}
                      </span>
                      <span className="font-mono tabular-nums text-xs text-slate-200 shrink-0">
                        {formatBytes(finding.rawBytes)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">{finding.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Build Structure (Metadata) */}
          <section className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-5">
            <h2 className="text-sm font-semibold text-slate-100">Build Structure</h2>
            {report.metadata ? (
              <div className="mt-3 space-y-2.5 text-xs">
                <div className="text-slate-400">
                  Metadata-derived from{' '}
                  <span className="font-mono text-slate-200">{report.metadata.sourceFile}</span> (
                  {report.metadata.label})
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/80">
                  <div>
                    <div className="text-slate-500">Entries</div>
                    <div className="font-mono tabular-nums text-base font-semibold text-slate-100 mt-0.5">
                      {report.metadata.entryPoints.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Dynamic</div>
                    <div className="font-mono tabular-nums text-base font-semibold text-slate-100 mt-0.5">
                      {report.metadata.chunks.filter((c) => c.kind === 'dynamic').length}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Shared</div>
                    <div className="font-mono tabular-nums text-base font-semibold text-slate-100 mt-0.5">
                      {report.metadata.chunks.filter((c) => c.kind === 'shared').length}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                File-level asset analysis only. Include Vite <span className="font-mono">manifest.json</span>,
                esbuild <span className="font-mono">metafile.json</span>, or Webpack{' '}
                <span className="font-mono">stats.json</span> to map entry chunks and imports.
              </p>
            )}
          </section>

          {/* Recent Analyses */}
          {recentReports.length > 0 && (
            <section className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-100">Recent Session Analyses</h2>
              <ul className="mt-3 divide-y divide-slate-800/70">
                {recentReports.map((item) => {
                  const isCurrent = item.analyzedAt === report.analyzedAt;
                  return (
                    <li key={item.analyzedAt} className="py-2 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        onClick={() => onSelectRecent(item)}
                        className="w-full text-left group"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-medium truncate ${
                              isCurrent
                                ? 'text-cyan-400'
                                : 'text-slate-200 group-hover:text-cyan-300'
                            }`}
                          >
                            {item.buildName}
                          </span>
                          <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                            {formatBytes(item.summary.totalRawBytes)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {item.summary.totalAssets} files · Brotli{' '}
                          {formatBytes(item.summary.totalBrotliBytes)}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </div>

      {/* Warnings + Methodology Note */}
      {report.warnings.length > 0 && (
        <section className="bg-[#0F1623] border border-amber-500/30 rounded-lg p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-300 mb-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Analysis Warnings ({report.warnings.length})
          </div>
          <ul className="space-y-1 text-xs text-slate-300">
            {report.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </section>
      )}

      <footer className="text-xs text-slate-500 border-t border-slate-800/80 pt-4 leading-relaxed">
        {report.compressionSettings.note} BundleScope analyzes static build assets and does not
        directly measure runtime execution time or Core Web Vitals.
      </footer>
    </div>
  );
}
