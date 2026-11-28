import { AlertCircle, Download, GitCompare, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  BuildAnalysisReport,
  BuildComparisonReport,
  MetricDiff,
} from '../core/types/index.ts';
import type { ScreenId } from '../components/Sidebar.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { analyzeSampleBuild, compareBuildReports } from '../utils/api.ts';
import {
  downloadTextFile,
  formatBytes,
  formatSignedBytes,
  formatSignedPercent,
} from '../utils/format.ts';

interface ComparisonPageProps {
  currentReport: BuildAnalysisReport | null;
  baselineReport: BuildAnalysisReport | null;
  comparison: BuildComparisonReport | null;
  onSetBaselineAndComparison: (
    baseline: BuildAnalysisReport,
    comparison: BuildComparisonReport,
  ) => void;
  onNavigate: (screen: ScreenId) => void;
  onQuickLoadSample: () => void;
  loadingSample: boolean;
}

type DiffTab = 'modified' | 'added' | 'removed' | 'unchanged';

function diffColorClass(diffBytes: number): string {
  if (diffBytes > 0) return 'text-rose-400';
  if (diffBytes < 0) return 'text-emerald-400';
  return 'text-slate-400';
}

export function ComparisonPage({
  currentReport,
  baselineReport,
  comparison,
  onSetBaselineAndComparison,
  onNavigate,
  onQuickLoadSample,
  loadingSample,
}: ComparisonPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<DiffTab>('modified');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!currentReport) {
    return (
      <EmptyState
        title="Analyze a current build first"
        description="Once you have an active build analysis, import a previous BundleScope JSON snapshot to measure byte-level regressions, added assets, and removed assets."
        onGoToWorkspace={() => onNavigate('workspace')}
        onLoadSample={onQuickLoadSample}
        loadingSample={loadingSample}
      />
    );
  }

  function handleExportBaseline() {
    if (!currentReport) return;
    const safeName = currentReport.buildName.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    downloadTextFile(
      `${safeName}-baseline.json`,
      JSON.stringify(currentReport, null, 2),
      'application/json',
    );
  }

  async function runComparison(baseline: BuildAnalysisReport) {
    if (!currentReport) return;
    setError(null);
    setLoading(true);
    try {
      const result = await compareBuildReports(baseline, currentReport);
      onSetBaselineAndComparison(baseline, result);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleImportBaselineFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const candidate =
        parsed && typeof parsed === 'object' && parsed.report
          ? (parsed.report as BuildAnalysisReport)
          : (parsed as unknown as BuildAnalysisReport);

      if (
        !candidate ||
        candidate.tool !== 'BundleScope' ||
        !Array.isArray(candidate.assets) ||
        !candidate.summary
      ) {
        throw new Error('Selected JSON file is not a valid BundleScope baseline snapshot.');
      }

      await runComparison(candidate);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleCompareWithSampleV1() {
    setError(null);
    setLoading(true);
    try {
      const sampleBaseline = await analyzeSampleBuild('vite-app-v1');
      await runComparison(sampleBaseline);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const metricCards: Array<{ label: string; diff: MetricDiff }> = comparison
    ? [
        { label: 'Total Raw Size', diff: comparison.totals.raw },
        { label: 'Total Gzip Size', diff: comparison.totals.gzip },
        { label: 'Total Brotli Size', diff: comparison.totals.brotli },
        { label: 'JavaScript Size', diff: comparison.totals.javascript },
        { label: 'CSS Size', diff: comparison.totals.css },
        { label: 'Images Size', diff: comparison.totals.images },
      ]
    : [];

  const maxCategoryAbsDiff = comparison
    ? Math.max(...comparison.categoryDiffs.map((c) => Math.abs(c.diffBytes)), 1)
    : 1;

  const activeItems = comparison
    ? activeTab === 'added'
      ? comparison.added
      : activeTab === 'removed'
        ? comparison.removed
        : activeTab === 'unchanged'
          ? comparison.unchanged
          : comparison.modified
    : [];

  return (
    <div className="space-y-8">
      {/* Header & Baseline Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-800/80">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 tracking-tight">Build Comparison</h1>
          <p className="text-xs text-slate-400 mt-1">
            Current build: <span className="text-slate-200 font-medium">{currentReport.buildName}</span> (
            {formatBytes(currentReport.summary.totalRawBytes)} raw ·{' '}
            {currentReport.summary.totalAssets} assets)
            {baselineReport && (
              <>
                {' '}
                · Baseline: <span className="text-cyan-300 font-medium">{baselineReport.buildName}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleExportBaseline}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800/80 border border-slate-700 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Current Baseline
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Baseline JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              handleImportBaselineFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 rounded-lg bg-rose-950/30 border border-rose-500/40 text-xs text-rose-200"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {!comparison ? (
        <div className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-10 text-center max-w-2xl mx-auto">
          <GitCompare className="w-7 h-7 text-cyan-400 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-100">
            Import a previous build snapshot to compare
          </h2>
          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
            Upload a JSON snapshot previously exported from BundleScope (web or CLI), or compare the
            current build against the included <span className="font-mono">samples/vite-app-v1</span>{' '}
            baseline build.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
            >
              Choose Baseline JSON
            </button>
            <button
              type="button"
              onClick={handleCompareWithSampleV1}
              disabled={loading}
              className="px-4 py-2 text-xs font-medium text-slate-200 bg-slate-800 border border-slate-700 rounded-md hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              {loading ? 'Comparing…' : 'Compare vs Sample Vite v1'}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Limitation Disclosure */}
          <div className="bg-[#0F1623] border border-slate-800/90 rounded-lg px-4 py-3 text-xs text-slate-400 leading-relaxed">
            <strong className="text-slate-200">Identifier Strategy:</strong>{' '}
            {comparison.identifierStrategy}. {comparison.limitationNote}
          </div>

          {/* Summary Delta Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {metricCards.map(({ label, diff }) => (
              <div
                key={label}
                className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-4 space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">{label}</span>
                  <span className={`font-mono font-semibold ${diffColorClass(diff.diffBytes)}`}>
                    {diff.status}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                  <span className={`text-lg font-semibold ${diffColorClass(diff.diffBytes)}`}>
                    {formatSignedBytes(diff.diffBytes)}
                  </span>
                  <span className="text-xs text-slate-400">
                    {formatSignedPercent(diff.diffPercent)}
                  </span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  {formatBytes(diff.previousBytes)} → {formatBytes(diff.currentBytes)}
                </div>
              </div>
            ))}
          </div>

          {/* Category Size Difference Chart + Biggest Regressions */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Custom SVG Diverging Bar Chart */}
            <section className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-6">
              <h2 className="text-base font-semibold text-slate-100">
                Size Difference by Category (Raw)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 mb-5">
                Positive bars indicate growth; negative bars indicate byte reductions.
              </p>

              <div className="space-y-3.5">
                {comparison.categoryDiffs
                  .filter((c) => c.previousRawBytes > 0 || c.currentRawBytes > 0)
                  .map((cat) => {
                    const ratio = Math.min(Math.abs(cat.diffBytes) / maxCategoryAbsDiff, 1);
                    const widthPct = Math.max(ratio * 50, cat.diffBytes === 0 ? 0 : 1.5);
                    const isIncrease = cat.diffBytes > 0;
                    const isDecrease = cat.diffBytes < 0;

                    return (
                      <div key={cat.category} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-200 font-medium">{cat.category}</span>
                          <span
                            className={`font-mono tabular-nums ${diffColorClass(cat.diffBytes)}`}
                          >
                            {formatSignedBytes(cat.diffBytes)} (
                            {formatSignedPercent(cat.diffPercent)})
                          </span>
                        </div>
                        <div className="relative h-2.5 bg-slate-900 rounded-sm overflow-hidden">
                          <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-700" />
                          {isIncrease && (
                            <div
                              className="absolute top-0 bottom-0 bg-rose-500/80"
                              style={{ left: '50%', width: `${widthPct}%` }}
                            />
                          )}
                          {isDecrease && (
                            <div
                              className="absolute top-0 bottom-0 bg-emerald-500/80"
                              style={{ left: `${50 - widthPct}%`, width: `${widthPct}%` }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </section>

            {/* Biggest Regressions */}
            <section className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-6">
              <h2 className="text-base font-semibold text-slate-100">Biggest Regressions</h2>
              <p className="text-xs text-slate-400 mt-0.5 mb-4">
                Largest raw size increases (added and modified assets).
              </p>

              {comparison.largestIncreases.length === 0 ? (
                <p className="text-xs text-emerald-400 py-6">
                  No asset size increases detected compared to baseline.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2 pr-3 font-medium">Asset</th>
                        <th className="py-2 px-2 font-medium">Status</th>
                        <th className="py-2 px-2 font-medium text-right">Raw Diff</th>
                        <th className="py-2 pl-2 font-medium text-right">Brotli Diff</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {comparison.largestIncreases.slice(0, 8).map((item) => (
                        <tr key={item.relativePath}>
                          <td className="py-2 pr-3 font-mono text-slate-200 max-w-[220px] truncate" title={item.relativePath}>
                            {item.relativePath}
                          </td>
                          <td className="py-2 px-2 text-slate-400 capitalize">{item.status}</td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-rose-400">
                            {formatSignedBytes(item.rawDiffBytes)}
                          </td>
                          <td className="py-2 pl-2 text-right font-mono tabular-nums text-rose-300">
                            {formatSignedBytes(item.brotliDiffBytes)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          {/* Asset-Level Diff Tabs & Table */}
          <section className="bg-[#0F1623] border border-slate-800/90 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div
                className="flex items-center gap-1 p-1 bg-[#090D16] border border-slate-800 rounded-md"
                role="tablist"
              >
                {(
                  [
                    ['modified', `Modified (${comparison.modified.length})`],
                    ['added', `Added (${comparison.added.length})`],
                    ['removed', `Removed (${comparison.removed.length})`],
                    ['unchanged', `Unchanged (${comparison.unchanged.length})`],
                  ] as const
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab}
                    onClick={() => setActiveTab(tab)}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      activeTab === tab
                        ? 'bg-slate-800 text-cyan-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-400">
                Assets: {comparison.totals.assetCount.previous} →{' '}
                {comparison.totals.assetCount.current}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0C121D] text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Relative Path</th>
                    <th className="py-2.5 px-3 font-medium">Category</th>
                    <th className="py-2.5 px-3 font-medium text-right">Prev Raw</th>
                    <th className="py-2.5 px-3 font-medium text-right">Curr Raw</th>
                    <th className="py-2.5 px-3 font-medium text-right">Raw Diff</th>
                    <th className="py-2.5 px-3 font-medium text-right">Gzip Diff</th>
                    <th className="py-2.5 px-4 font-medium text-right">Brotli Diff</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {activeItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        No {activeTab} assets in this comparison.
                      </td>
                    </tr>
                  ) : (
                    activeItems.map((item) => (
                      <tr key={item.relativePath} className="hover:bg-slate-800/30">
                        <td className="py-2.5 px-4 font-mono text-slate-200">
                          {item.relativePath}
                        </td>
                        <td className="py-2.5 px-3 text-slate-400">{item.category}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400">
                          {formatBytes(item.previousRawBytes)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-100">
                          {formatBytes(item.currentRawBytes)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums ${diffColorClass(item.rawDiffBytes)}`}
                        >
                          {formatSignedBytes(item.rawDiffBytes)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums ${diffColorClass(item.gzipDiffBytes)}`}
                        >
                          {formatSignedBytes(item.gzipDiffBytes)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums ${diffColorClass(item.brotliDiffBytes)}`}
                        >
                          {formatSignedBytes(item.brotliDiffBytes)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
