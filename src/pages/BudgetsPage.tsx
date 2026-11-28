import { AlertCircle, CheckCircle2, Download, MinusCircle, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  BudgetEvaluationResult,
  BudgetRuleId,
  BuildAnalysisReport,
  PerformanceBudgetConfig,
} from '../core/types/index.ts';
import type { ScreenId } from '../components/Sidebar.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { evaluateBuildBudgets } from '../utils/api.ts';
import { downloadTextFile, formatBytes, formatPercent } from '../utils/format.ts';

interface BudgetsPageProps {
  report: BuildAnalysisReport | null;
  budgetConfig: PerformanceBudgetConfig;
  budgetEvaluation: BudgetEvaluationResult | null;
  onBudgetUpdated: (
    config: PerformanceBudgetConfig,
    evaluation: BudgetEvaluationResult | null,
  ) => void;
  onNavigate: (screen: ScreenId) => void;
  onQuickLoadSample: () => void;
  loadingSample: boolean;
}

const RULE_FIELDS: Array<{ id: BudgetRuleId; label: string; hint: string; defaultKb: number }> = [
  {
    id: 'totalRawBytes',
    label: 'Total Raw Size',
    hint: 'Aggregate uncompressed size across all build files',
    defaultKb: 1000,
  },
  {
    id: 'totalGzipBytes',
    label: 'Total Gzip Size',
    hint: 'Aggregate Gzip-compressed size (zlib level 6)',
    defaultKb: 350,
  },
  {
    id: 'totalBrotliBytes',
    label: 'Total Brotli Size',
    hint: 'Aggregate Brotli-compressed size (zlib quality 6)',
    defaultKb: 300,
  },
  {
    id: 'maxJavaScriptBytes',
    label: 'Total JavaScript Size',
    hint: 'Combined raw size of all JavaScript bundles',
    defaultKb: 350,
  },
  {
    id: 'maxCssBytes',
    label: 'Total CSS Size',
    hint: 'Combined raw size of all stylesheets',
    defaultKb: 100,
  },
  {
    id: 'maxSingleAssetBytes',
    label: 'Max Single Asset Size',
    hint: 'Ceiling for any individual file in the build',
    defaultKb: 250,
  },
];

export function BudgetsPage({
  report,
  budgetConfig,
  budgetEvaluation,
  onBudgetUpdated,
  onNavigate,
  onQuickLoadSample,
  loadingSample,
}: BudgetsPageProps) {
  const [draftKb, setDraftKb] = useState<Record<BudgetRuleId, string>>(() => {
    const init = {} as Record<BudgetRuleId, string>;
    for (const f of RULE_FIELDS) {
      const val = budgetConfig[f.id];
      init[f.id] = typeof val === 'number' ? String(Math.round(val / 1024)) : '';
    }
    return init;
  });

  const [enabled, setEnabled] = useState<Record<BudgetRuleId, boolean>>(() => {
    const init = {} as Record<BudgetRuleId, boolean>;
    for (const f of RULE_FIELDS) {
      init[f.id] = typeof budgetConfig[f.id] === 'number';
    }
    return init;
  });

  const [isEvaluating, setIsEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const nextKb = {} as Record<BudgetRuleId, string>;
    const nextEnabled = {} as Record<BudgetRuleId, boolean>;
    for (const f of RULE_FIELDS) {
      const val = budgetConfig[f.id];
      nextEnabled[f.id] = typeof val === 'number';
      nextKb[f.id] = typeof val === 'number' ? String(Math.round(val / 1024)) : '';
    }
    setDraftKb(nextKb);
    setEnabled(nextEnabled);
  }, [budgetConfig]);

  if (!report) {
    return (
      <EmptyState
        title="No build to evaluate against budgets"
        description="Analyze a build folder first, then configure raw, Gzip, Brotli, JavaScript, CSS, and single-asset ceilings."
        onGoToWorkspace={() => onNavigate('workspace')}
        onLoadSample={onQuickLoadSample}
        loadingSample={loadingSample}
      />
    );
  }

  function buildConfigFromDraft(): PerformanceBudgetConfig {
    const next: PerformanceBudgetConfig = {};
    for (const f of RULE_FIELDS) {
      if (!enabled[f.id]) continue;
      const numKb = Number(draftKb[f.id]);
      if (Number.isFinite(numKb) && numKb >= 0 && draftKb[f.id].trim() !== '') {
        next[f.id] = Math.round(numKb * 1024);
      }
    }
    return next;
  }

  async function handleEvaluate(e?: React.FormEvent) {
    e?.preventDefault();
    if (!report) return;
    setError(null);
    setIsEvaluating(true);
    try {
      const nextConfig = buildConfigFromDraft();
      const result = await evaluateBuildBudgets(report, nextConfig);
      onBudgetUpdated(nextConfig, result);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setIsEvaluating(false);
    }
  }

  function handleExportBudgetJson() {
    const cfg = buildConfigFromDraft();
    downloadTextFile('budget.json', JSON.stringify(cfg, null, 2), 'application/json');
  }

  const overall = budgetEvaluation?.overallStatus ?? 'NOT_CONFIGURED';

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-800/80">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 tracking-tight">Performance Budgets</h1>
          <p className="text-xs text-slate-400 mt-1">
            Configure explicit byte thresholds for <span className="text-slate-200">{report.buildName}</span>.
            Disabled or blank thresholds are marked <span className="font-mono">NOT_CONFIGURED</span> and never counted as passed.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportBudgetJson}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800/80 border border-slate-700 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Export budget.json
        </button>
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

      {/* Overall Status Strip */}
      <div className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {overall === 'PASS' ? (
            <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
          ) : overall === 'FAIL' ? (
            <XCircle className="w-6 h-6 text-rose-400 shrink-0" />
          ) : (
            <MinusCircle className="w-6 h-6 text-slate-400 shrink-0" />
          )}
          <div>
            <div className="text-sm font-semibold text-slate-100">
              Overall Budget Status:{' '}
              <span
                className={`font-mono ${
                  overall === 'PASS'
                    ? 'text-emerald-400'
                    : overall === 'FAIL'
                      ? 'text-rose-400'
                      : 'text-slate-400'
                }`}
              >
                {overall}
              </span>
            </div>
            <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
              {budgetEvaluation
                ? `${budgetEvaluation.passedCount} passed · ${budgetEvaluation.failedCount} failed · ${budgetEvaluation.unconfiguredCount} not configured`
                : 'Click Evaluate Budgets to run checks against the current build.'}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Budget Threshold Editor */}
        <form
          onSubmit={handleEvaluate}
          className="xl:col-span-5 bg-[#0F1623] border border-slate-800/90 rounded-lg p-6 space-y-5"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-100">Budget Thresholds (KB)</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Toggle each rule on or off. 1 KB = 1,024 bytes.
            </p>
          </div>

          <div className="space-y-4">
            {RULE_FIELDS.map((field) => {
              const isOn = enabled[field.id];
              return (
                <div
                  key={field.id}
                  className="pb-4 border-b border-slate-800/70 last:border-b-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor={`toggle-${field.id}`}
                      className="flex items-center gap-2.5 text-sm font-medium text-slate-200 cursor-pointer"
                    >
                      <input
                        id={`toggle-${field.id}`}
                        type="checkbox"
                        checked={isOn}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setEnabled((prev) => ({ ...prev, [field.id]: checked }));
                          if (checked && !draftKb[field.id]) {
                            setDraftKb((prev) => ({
                              ...prev,
                              [field.id]: String(field.defaultKb),
                            }));
                          }
                        }}
                        className="rounded border-slate-600 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
                      />
                      {field.label}
                    </label>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="0"
                        step="10"
                        disabled={!isOn}
                        value={draftKb[field.id]}
                        onChange={(e) =>
                          setDraftKb((prev) => ({ ...prev, [field.id]: e.target.value }))
                        }
                        aria-label={`${field.label} limit in kilobytes`}
                        className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums text-right bg-[#090D16] border border-slate-700 rounded-md text-slate-100 disabled:opacity-40 focus:outline-none focus:border-cyan-500"
                      />
                      <span className="text-xs font-mono text-slate-500 w-6">KB</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 pl-6">{field.hint}</p>
                </div>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={isEvaluating}
            className="w-full py-2.5 px-4 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors disabled:opacity-50"
          >
            {isEvaluating ? 'Evaluating Budgets…' : 'Evaluate Budgets'}
          </button>
        </form>

        {/* Evaluation Results & Violations */}
        <div className="xl:col-span-7 space-y-4">
          {budgetEvaluation?.rules.map((rule) => {
            const pct = rule.percentOfBudget ?? 0;
            const barWidth = Math.min(pct, 100);

            return (
              <section
                key={rule.id}
                className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-100">{rule.label}</div>
                  <div
                    className={`text-xs font-mono font-semibold ${
                      rule.status === 'PASS'
                        ? 'text-emerald-400'
                        : rule.status === 'FAIL'
                          ? 'text-rose-400'
                          : 'text-slate-500'
                    }`}
                  >
                    {rule.status}
                  </div>
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs font-mono tabular-nums">
                  <span className="text-slate-200">Actual: {formatBytes(rule.actualBytes)}</span>
                  <span className="text-slate-400">
                    {rule.limitBytes !== null
                      ? `Limit: ${formatBytes(rule.limitBytes)} (${formatPercent(pct)})`
                      : 'No limit configured'}
                  </span>
                </div>

                {rule.limitBytes !== null && (
                  <div className="h-2 bg-slate-900 rounded-sm overflow-hidden">
                    <div
                      className={`h-full ${
                        rule.status === 'FAIL' ? 'bg-rose-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                )}

                {rule.status === 'FAIL' && (
                  <div className="pt-2 space-y-2.5 border-t border-slate-800/80">
                    <div className="text-xs text-rose-300 font-mono tabular-nums">
                      Exceeded by +{formatBytes(rule.exceededByBytes)}
                    </div>

                    {rule.suggestion && (
                      <p className="text-xs text-slate-300 leading-relaxed">
                        <strong className="text-slate-100">Suggested Action:</strong>{' '}
                        {rule.suggestion}
                      </p>
                    )}

                    {rule.topContributors.length > 0 && (
                      <div>
                        <div className="text-[11px] text-slate-400 mb-1.5">
                          Top Contributing Assets
                        </div>
                        <ul className="space-y-1">
                          {rule.topContributors.slice(0, 4).map((c) => (
                            <li
                              key={c.relativePath}
                              className="flex items-center justify-between gap-2 text-xs font-mono"
                            >
                              <span className="text-slate-300 truncate">{c.relativePath}</span>
                              <span className="text-slate-400 tabular-nums shrink-0">
                                {formatBytes(c.bytes)} ({formatPercent(c.sharePercent)})
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
