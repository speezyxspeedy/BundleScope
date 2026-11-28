import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ASSET_CATEGORIES,
  type AnalyzedAsset,
  type AssetCategory,
  type BudgetEvaluationResult,
  type BuildAnalysisReport,
} from '../core/types/index.ts';
import type { ScreenId } from '../components/Sidebar.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { CATEGORY_COLORS, formatBytes, formatPercent } from '../utils/format.ts';

type SortField =
  | 'relativePath'
  | 'category'
  | 'rawBytes'
  | 'gzipBytes'
  | 'brotliBytes'
  | 'brotliRatio';

interface AssetExplorerPageProps {
  report: BuildAnalysisReport | null;
  budgetEvaluation: BudgetEvaluationResult | null;
  onSelectAsset: (asset: AnalyzedAsset) => void;
  onNavigate: (screen: ScreenId) => void;
  onQuickLoadSample: () => void;
  loadingSample: boolean;
}

export function AssetExplorerPage({
  report,
  budgetEvaluation,
  onSelectAsset,
  onNavigate,
  onQuickLoadSample,
  loadingSample,
}: AssetExplorerPageProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<AssetCategory | 'ALL'>('ALL');
  const [minSizeKb, setMinSizeKb] = useState<string>('');
  const [sortField, setSortField] = useState<SortField>('rawBytes');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const singleAssetLimit = useMemo(
    () =>
      budgetEvaluation?.rules.find((r) => r.id === 'maxSingleAssetBytes')?.limitBytes ?? null,
    [budgetEvaluation],
  );

  const filteredAssets = useMemo(() => {
    if (!report) return [];
    const q = search.trim().toLowerCase();
    const minBytes = minSizeKb.trim() !== '' ? Number(minSizeKb) * 1024 : 0;

    return report.assets
      .filter((asset) => {
        if (categoryFilter !== 'ALL' && asset.category !== categoryFilter) {
          return false;
        }
        if (q && !asset.relativePath.toLowerCase().includes(q)) {
          return false;
        }
        if (Number.isFinite(minBytes) && minBytes > 0 && asset.rawBytes < minBytes) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortField === 'relativePath') {
          cmp = a.relativePath.localeCompare(b.relativePath);
        } else if (sortField === 'category') {
          cmp = a.category.localeCompare(b.category);
        } else {
          cmp = a[sortField] - b[sortField];
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [report, search, categoryFilter, minSizeKb, sortField, sortDir]);

  if (!report) {
    return (
      <EmptyState
        title="No assets to explore"
        description="Analyze a build folder to search, filter, sort, and inspect every file with measured raw, Gzip, and Brotli sizes."
        onGoToWorkspace={() => onNavigate('workspace')}
        onLoadSample={onQuickLoadSample}
        loadingSample={loadingSample}
      />
    );
  }

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'relativePath' || field === 'category' ? 'asc' : 'desc');
    }
  }

  function renderSortIcon(field: SortField) {
    if (sortField !== field) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 inline ml-1 text-cyan-400" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1 text-cyan-400" />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 tracking-tight">Asset Explorer</h1>
          <p className="text-xs text-slate-400 mt-1">
            Showing {filteredAssets.length} of {report.assets.length} analyzed assets in{' '}
            <span className="text-slate-200">{report.buildName}</span>. Click any row for full
            compression and metadata details.
          </p>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-2">
        {/* Segmented Category Filter */}
        <div
          className="flex items-center gap-1 p-1 bg-[#0F1623] border border-slate-800/90 rounded-md overflow-x-auto"
          role="group"
          aria-label="Filter assets by category"
        >
          <button
            type="button"
            onClick={() => setCategoryFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              categoryFilter === 'ALL'
                ? 'bg-slate-800 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All ({report.assets.length})
          </button>
          {ASSET_CATEGORIES.map((cat) => {
            const count = report.assets.filter((a) => a.category === cat).length;
            if (count === 0) return null;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === cat
                    ? 'bg-slate-800 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>

        {/* Search & Min Size Filter */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by file path…"
              aria-label="Search assets by path"
              className="pl-8 pr-3 py-1.5 text-xs bg-[#0F1623] border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 w-60"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="min-size-kb" className="text-xs text-slate-400 whitespace-nowrap">
              Min Raw (KB)
            </label>
            <input
              id="min-size-kb"
              type="number"
              min="0"
              step="10"
              value={minSizeKb}
              onChange={(e) => setMinSizeKb(e.target.value)}
              placeholder="0"
              className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#0F1623] border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>
      </div>

      {/* Dense Asset Table */}
      <div className="bg-[#0F1623] border border-slate-800/90 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0C121D]">
                <th className="py-3 px-4 font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('relativePath')}
                    className="hover:text-slate-200 whitespace-nowrap"
                  >
                    File Name {renderSortIcon('relativePath')}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium">
                  <button
                    type="button"
                    onClick={() => handleSort('category')}
                    className="hover:text-slate-200 whitespace-nowrap"
                  >
                    Type {renderSortIcon('category')}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('rawBytes')}
                    className="hover:text-slate-200 whitespace-nowrap"
                  >
                    Raw Size {renderSortIcon('rawBytes')}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('gzipBytes')}
                    className="hover:text-slate-200 whitespace-nowrap"
                  >
                    Gzip Size {renderSortIcon('gzipBytes')}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('brotliBytes')}
                    className="hover:text-slate-200 whitespace-nowrap"
                  >
                    Brotli Size {renderSortIcon('brotliBytes')}
                  </button>
                </th>
                <th className="py-3 px-3 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('brotliRatio')}
                    className="hover:text-slate-200 whitespace-nowrap"
                  >
                    Compression Ratio {renderSortIcon('brotliRatio')}
                  </button>
                </th>
                <th className="py-3 px-4 font-medium text-right whitespace-nowrap">
                  Budget Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredAssets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-slate-400">
                    No assets match the current filters.
                  </td>
                </tr>
              ) : (
                filteredAssets.map((asset) => {
                  const exceedsLimit =
                    singleAssetLimit !== null && asset.rawBytes > singleAssetLimit;

                  return (
                    <tr
                      key={asset.relativePath}
                      onClick={() => onSelectAsset(asset)}
                      className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 max-w-md">
                        <div className="font-mono text-xs text-slate-100 truncate" title={asset.relativePath}>
                          {asset.relativePath}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                          <span>{asset.assetType}</span>
                          {asset.isEntry && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-cyan-400">Entry chunk</span>
                            </>
                          )}
                          {asset.isDynamicEntry && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-400">Dynamic chunk</span>
                            </>
                          )}
                          {asset.isSharedChunk && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-blue-400">Shared chunk</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className={`py-2.5 px-3 text-xs whitespace-nowrap ${CATEGORY_COLORS[asset.category].text}`}>
                        {asset.category}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-100 whitespace-nowrap">
                        {formatBytes(asset.rawBytes)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap">
                        {formatBytes(asset.gzipBytes)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-cyan-300 whitespace-nowrap">
                        {formatBytes(asset.brotliBytes)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap">
                        {formatPercent(asset.brotliRatio * 100)} ({formatPercent(asset.brotliSavingsPercent)} saved)
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs whitespace-nowrap">
                        {singleAssetLimit === null ? (
                          <span className="text-slate-500">Unset</span>
                        ) : exceedsLimit ? (
                          <span className="text-rose-400 font-semibold">FAIL</span>
                        ) : (
                          <span className="text-emerald-400 font-semibold">PASS</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
