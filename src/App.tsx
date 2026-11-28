import { FolderUp, Menu } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AnalyzedAsset,
  BudgetEvaluationResult,
  BuildAnalysisReport,
  BuildComparisonReport,
  PerformanceBudgetConfig,
} from './core/types/index.ts';
import { AssetDetailPanel } from './components/AssetDetailPanel.tsx';
import { NAV_ITEMS, Sidebar, type ScreenId } from './components/Sidebar.tsx';
import { AssetExplorerPage } from './pages/AssetExplorerPage.tsx';
import { BudgetsPage } from './pages/BudgetsPage.tsx';
import { ComparisonPage } from './pages/ComparisonPage.tsx';
import { OverviewPage } from './pages/OverviewPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { TreemapPage } from './pages/TreemapPage.tsx';
import { WorkspacePage } from './pages/WorkspacePage.tsx';
import { analyzeSampleBuild, evaluateBuildBudgets } from './utils/api.ts';

const INITIAL_BUDGET_CONFIG: PerformanceBudgetConfig = {
  totalRawBytes: 600 * 1024,
  totalGzipBytes: 260 * 1024,
  totalBrotliBytes: 220 * 1024,
  maxJavaScriptBytes: 420 * 1024,
  maxCssBytes: 80 * 1024,
  maxSingleAssetBytes: 220 * 1024,
};

export default function App() {
  const [activeScreen, setActiveScreen] = useState<ScreenId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [report, setReport] = useState<BuildAnalysisReport | null>(null);
  const [recentReports, setRecentReports] = useState<BuildAnalysisReport[]>([]);
  const [budgetConfig, setBudgetConfig] = useState<PerformanceBudgetConfig>(INITIAL_BUDGET_CONFIG);
  const [budgetEvaluation, setBudgetEvaluation] = useState<BudgetEvaluationResult | null>(null);

  const [baselineReport, setBaselineReport] = useState<BuildAnalysisReport | null>(null);
  const [comparison, setComparison] = useState<BuildComparisonReport | null>(null);

  const [selectedAsset, setSelectedAsset] = useState<AnalyzedAsset | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  // Automatically run a real initial analysis against the local synthetic Vite sample build
  // so first-time visitors immediately see real measured zlib data (zero fake metrics).
  useEffect(() => {
    let active = true;
    setLoadingSample(true);
    analyzeSampleBuild('vite-app-v2', INITIAL_BUDGET_CONFIG)
      .then((initialReport) => {
        if (!active) return;
        setReport(initialReport);
        setBudgetEvaluation(initialReport.budgetEvaluation ?? null);
        setRecentReports([initialReport]);
      })
      .catch((err) => {
        if (!active) return;
        setBootError((err as Error).message);
      })
      .finally(() => {
        if (active) setLoadingSample(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleAnalysisComplete(nextReport: BuildAnalysisReport) {
    setReport(nextReport);
    setSelectedAsset(null);
    setComparison(null);

    if (nextReport.budgetEvaluation) {
      setBudgetEvaluation(nextReport.budgetEvaluation);
    } else {
      try {
        const evalRes = await evaluateBuildBudgets(nextReport, budgetConfig);
        setBudgetEvaluation(evalRes);
      } catch {
        setBudgetEvaluation(null);
      }
    }

    setRecentReports((prev) => [nextReport, ...prev].slice(0, 6));
    setActiveScreen('overview');
  }

  async function handleSelectRecent(item: BuildAnalysisReport) {
    setReport(item);
    setSelectedAsset(null);
    setComparison(null);
    if (item.budgetEvaluation) {
      setBudgetEvaluation(item.budgetEvaluation);
    } else {
      try {
        const evalRes = await evaluateBuildBudgets(item, budgetConfig);
        setBudgetEvaluation(evalRes);
      } catch {
        setBudgetEvaluation(null);
      }
    }
  }

  async function handleQuickLoadSample() {
    setLoadingSample(true);
    setBootError(null);
    try {
      const nextReport = await analyzeSampleBuild('vite-app-v2', budgetConfig);
      await handleAnalysisComplete(nextReport);
    } catch (err) {
      setBootError((err as Error).message);
    } finally {
      setLoadingSample(false);
    }
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeScreen);

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 flex">
      <Sidebar
        activeScreen={activeScreen}
        onSelectScreen={setActiveScreen}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        hasReport={report !== null}
        budgetStatus={budgetEvaluation?.overallStatus}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header Bar: Contextual Breadcrumb + Single Primary Action */}
        <header className="h-14 border-b border-slate-800/80 bg-[#090D16]/95 px-4 sm:px-8 flex items-center justify-between gap-6 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 text-slate-400 hover:text-slate-100 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 whitespace-nowrap shrink-0">BundleScope</span>
              <span className="text-slate-600" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-100 truncate">
                {currentNav?.label ?? 'Overview'}
              </span>
              {report && (
                <>
                  <span className="hidden md:inline text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="hidden md:inline text-xs text-slate-400 truncate max-w-[260px]">
                    {report.buildName}
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveScreen('workspace')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
          >
            <FolderUp className="w-3.5 h-3.5" />
            Analyze Build
          </button>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {bootError && !report && (
            <div className="mb-6 p-4 rounded-lg bg-rose-950/30 border border-rose-500/40 text-xs text-rose-200">
              {bootError}
            </div>
          )}

          {activeScreen === 'overview' && (
            <OverviewPage
              report={report}
              budgetEvaluation={budgetEvaluation}
              recentReports={recentReports}
              onSelectRecent={handleSelectRecent}
              onSelectAsset={setSelectedAsset}
              onNavigate={setActiveScreen}
              onQuickLoadSample={handleQuickLoadSample}
              loadingSample={loadingSample}
            />
          )}

          {activeScreen === 'workspace' && (
            <WorkspacePage
              activeBudget={budgetConfig}
              onAnalysisComplete={handleAnalysisComplete}
            />
          )}

          {activeScreen === 'explorer' && (
            <AssetExplorerPage
              report={report}
              budgetEvaluation={budgetEvaluation}
              onSelectAsset={setSelectedAsset}
              onNavigate={setActiveScreen}
              onQuickLoadSample={handleQuickLoadSample}
              loadingSample={loadingSample}
            />
          )}

          {activeScreen === 'treemap' && (
            <TreemapPage
              report={report}
              onSelectAsset={setSelectedAsset}
              onNavigate={setActiveScreen}
              onQuickLoadSample={handleQuickLoadSample}
              loadingSample={loadingSample}
            />
          )}

          {activeScreen === 'comparison' && (
            <ComparisonPage
              currentReport={report}
              baselineReport={baselineReport}
              comparison={comparison}
              onSetBaselineAndComparison={(b, c) => {
                setBaselineReport(b);
                setComparison(c);
              }}
              onNavigate={setActiveScreen}
              onQuickLoadSample={handleQuickLoadSample}
              loadingSample={loadingSample}
            />
          )}

          {activeScreen === 'budgets' && (
            <BudgetsPage
              report={report}
              budgetConfig={budgetConfig}
              budgetEvaluation={budgetEvaluation}
              onBudgetUpdated={(cfg, evalRes) => {
                setBudgetConfig(cfg);
                setBudgetEvaluation(evalRes);
              }}
              onNavigate={setActiveScreen}
              onQuickLoadSample={handleQuickLoadSample}
              loadingSample={loadingSample}
            />
          )}

          {activeScreen === 'reports' && (
            <ReportsPage
              report={report}
              budgetEvaluation={budgetEvaluation}
              comparison={comparison}
              onNavigate={setActiveScreen}
              onQuickLoadSample={handleQuickLoadSample}
              loadingSample={loadingSample}
            />
          )}
        </main>
      </div>

      {/* Slide-Over Asset Detail Inspector */}
      {report && (
        <AssetDetailPanel
          asset={selectedAsset}
          report={{
            ...report,
            budgetEvaluation: budgetEvaluation ?? report.budgetEvaluation,
          }}
          onClose={() => setSelectedAsset(null)}
          onSelectPath={(relPath) => {
            const target = report.assets.find((a) => a.relativePath === relPath);
            if (target) setSelectedAsset(target);
          }}
        />
      )}
    </div>
  );
}
