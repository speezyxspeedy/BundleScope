import { Check, Copy, Download, FileCode, FileText } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  BudgetEvaluationResult,
  BuildAnalysisReport,
  BuildComparisonReport,
} from '../core/types/index.ts';
import type { ScreenId } from '../components/Sidebar.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { fetchMarkdownReport } from '../utils/api.ts';
import { downloadTextFile } from '../utils/format.ts';

interface ReportsPageProps {
  report: BuildAnalysisReport | null;
  budgetEvaluation: BudgetEvaluationResult | null;
  comparison: BuildComparisonReport | null;
  onNavigate: (screen: ScreenId) => void;
  onQuickLoadSample: () => void;
  loadingSample: boolean;
}

export function ReportsPage({
  report,
  budgetEvaluation,
  comparison,
  onNavigate,
  onQuickLoadSample,
  loadingSample,
}: ReportsPageProps) {
  const [formatTab, setFormatTab] = useState<'markdown' | 'json'>('markdown');
  const [includeComparison, setIncludeComparison] = useState(true);
  const [markdownContent, setMarkdownContent] = useState<string>('');
  const [loadingMd, setLoadingMd] = useState(false);
  const [copied, setCopied] = useState(false);

  const reportWithBudget = useMemo<BuildAnalysisReport | null>(() => {
    if (!report) return null;
    return budgetEvaluation ? { ...report, budgetEvaluation } : report;
  }, [report, budgetEvaluation]);

  const jsonContent = useMemo(() => {
    if (!reportWithBudget) return '';
    const payload =
      comparison && includeComparison
        ? {
            schemaVersion: '1.0.0',
            tool: 'BundleScope',
            exportedAt: new Date().toISOString(),
            report: reportWithBudget,
            comparison,
          }
        : reportWithBudget;
    return JSON.stringify(payload, null, 2);
  }, [reportWithBudget, comparison, includeComparison]);

  useEffect(() => {
    if (!reportWithBudget) {
      setMarkdownContent('');
      return;
    }
    let cancelled = false;
    setLoadingMd(true);
    fetchMarkdownReport(
      reportWithBudget,
      includeComparison && comparison ? comparison : null,
    )
      .then((md) => {
        if (!cancelled) setMarkdownContent(md);
      })
      .catch(() => {
        if (!cancelled) setMarkdownContent('Failed to generate Markdown report from server.');
      })
      .finally(() => {
        if (!cancelled) setLoadingMd(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reportWithBudget, comparison, includeComparison]);

  if (!reportWithBudget) {
    return (
      <EmptyState
        title="No report ready to export"
        description="Analyze a build folder to generate downloadable JSON snapshots and Markdown audit reports."
        onGoToWorkspace={() => onNavigate('workspace')}
        onLoadSample={onQuickLoadSample}
        loadingSample={loadingSample}
      />
    );
  }

  const safeFileSlug = reportWithBudget.buildName
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '') || 'bundlescope';

  function handleDownloadJson() {
    downloadTextFile(`${safeFileSlug}-report.json`, jsonContent, 'application/json');
  }

  function handleDownloadMarkdown() {
    downloadTextFile(`${safeFileSlug}-audit.md`, markdownContent, 'text/markdown');
  }

  async function handleCopy() {
    const text = formatTab === 'json' ? jsonContent : markdownContent;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted frame
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-800/80">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 tracking-tight">Reports & Exports</h1>
          <p className="text-xs text-slate-400 mt-1">
            Export deterministic JSON snapshots (re-importable for baseline comparison or CLI) and
            Markdown audit summaries for pull requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800/80 border border-slate-700 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download JSON
          </button>
          <button
            type="button"
            onClick={handleDownloadMarkdown}
            disabled={loadingMd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Download Markdown
          </button>
        </div>
      </div>

      {/* Preview Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#0F1623] border border-slate-800/90 rounded-md">
          <button
            type="button"
            onClick={() => setFormatTab('markdown')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              formatTab === 'markdown'
                ? 'bg-slate-800 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Markdown Audit
          </button>
          <button
            type="button"
            onClick={() => setFormatTab('json')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              formatTab === 'json'
                ? 'bg-slate-800 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileCode className="w-3.5 h-3.5" />
            JSON Snapshot
          </button>
        </div>

        <div className="flex items-center gap-4">
          {comparison && (
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeComparison}
                onChange={(e) => setIncludeComparison(e.target.checked)}
                className="rounded border-slate-600 bg-slate-900 text-cyan-500"
              />
              Include active build comparison
            </label>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-[#0F1623] border border-slate-800 rounded-md hover:border-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy Output
              </>
            )}
          </button>
        </div>
      </div>

      {/* Output Viewer */}
      <div className="bg-[#0B101B] border border-slate-800/90 rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400 font-mono">
          <span>
            {formatTab === 'markdown'
              ? `${safeFileSlug}-audit.md`
              : `${safeFileSlug}-report.json`}
          </span>
          <span>
            {formatTab === 'markdown'
              ? `${markdownContent.length.toLocaleString()} chars`
              : `${jsonContent.length.toLocaleString()} chars`}
          </span>
        </div>
        <pre className="p-5 text-xs font-mono text-slate-300 overflow-x-auto max-h-[600px] overflow-y-auto leading-relaxed whitespace-pre-wrap">
          {formatTab === 'markdown'
            ? loadingMd
              ? 'Generating Markdown audit summary…'
              : markdownContent
            : jsonContent}
        </pre>
      </div>
    </div>
  );
}
