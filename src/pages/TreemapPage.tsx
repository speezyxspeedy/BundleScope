import { ArrowDown, ArrowUp, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AnalyzedAsset,
  AssetCategory,
  BuildAnalysisReport,
} from '../core/types/index.ts';
import type { ScreenId } from '../components/Sidebar.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { CATEGORY_COLORS, formatBytes, formatPercent } from '../utils/format.ts';
import { computeAssetTreemap } from '../utils/treemapLayout.ts';

interface TreemapPageProps {
  report: BuildAnalysisReport | null;
  onSelectAsset: (asset: AnalyzedAsset) => void;
  onNavigate: (screen: ScreenId) => void;
  onQuickLoadSample: () => void;
  loadingSample: boolean;
}

export function TreemapPage({
  report,
  onSelectAsset,
  onNavigate,
  onQuickLoadSample,
  loadingSample,
}: TreemapPageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dimensions, setDimensions] = useState({ width: 960, height: 500 });
  const [zoomCategory, setZoomCategory] = useState<AssetCategory | null>(null);
  const [hoveredAsset, setHoveredAsset] = useState<{
    asset: AnalyzedAsset;
    clientX: number;
    clientY: number;
  } | null>(null);
  const [tableSort, setTableSort] = useState<'rawBytes' | 'gzipBytes' | 'brotliBytes'>('rawBytes');
  const [tableDir, setTableDir] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setDimensions({
          width: Math.max(Math.floor(rect.width), 320),
          height: Math.max(Math.min(Math.floor(rect.width * 0.5), 540), 380),
        });
      }
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [report]);

  // Reset zoom if active report changes
  useEffect(() => {
    setZoomCategory(null);
    setHoveredAsset(null);
  }, [report?.analyzedAt]);

  const groups = useMemo(() => {
    if (!report) return [];
    return computeAssetTreemap(
      report.assets,
      dimensions.width,
      dimensions.height,
      zoomCategory,
    );
  }, [report, dimensions.width, dimensions.height, zoomCategory]);

  const visibleTableAssets = useMemo(() => {
    if (!report) return [];
    const list = zoomCategory
      ? report.assets.filter((a) => a.category === zoomCategory)
      : report.assets;
    return [...list].sort((a, b) => {
      const diff = a[tableSort] - b[tableSort];
      return tableDir === 'asc' ? diff : -diff;
    });
  }, [report, zoomCategory, tableSort, tableDir]);

  if (!report) {
    return (
      <EmptyState
        title="No bundle treemap available"
        description="Analyze a build folder to generate an interactive squarified treemap proportional to each file's raw byte footprint."
        onGoToWorkspace={() => onNavigate('workspace')}
        onLoadSample={onQuickLoadSample}
        loadingSample={loadingSample}
      />
    );
  }

  const activeCategories = report.categoryBreakdown.filter((c) => c.rawBytes > 0);
  const totalVisibleBytes = zoomCategory
    ? report.assets
        .filter((a) => a.category === zoomCategory)
        .reduce((s, a) => s + a.rawBytes, 0)
    : report.summary.totalRawBytes;

  function toggleSort(field: 'rawBytes' | 'gzipBytes' | 'brotliBytes') {
    if (tableSort === field) {
      setTableDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setTableSort(field);
      setTableDir('desc');
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Category Zoom Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 tracking-tight">Interactive Treemap</h1>
          <p className="text-xs text-slate-400 mt-1">
            Rectangle area is strictly proportional to raw file size. Hover for compression metrics,
            click a category header to zoom in, or click any file rectangle to inspect details.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {zoomCategory && (
            <button
              type="button"
              onClick={() => setZoomCategory(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Zoom
            </button>
          )}
        </div>
      </div>

      {/* Category Segmented Zoom Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          className="flex items-center gap-1 p-1 bg-[#0F1623] border border-slate-800/90 rounded-md overflow-x-auto"
          role="group"
          aria-label="Zoom treemap by category"
        >
          <button
            type="button"
            onClick={() => setZoomCategory(null)}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              zoomCategory === null
                ? 'bg-slate-800 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All Categories
          </button>
          {activeCategories.map((cat) => (
            <button
              key={cat.category}
              type="button"
              onClick={() => setZoomCategory(cat.category)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                zoomCategory === cat.category
                  ? 'bg-slate-800 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {cat.category} · {formatBytes(cat.rawBytes)}
            </button>
          ))}
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-400">
          {zoomCategory ? `Zoomed: ${zoomCategory}` : 'All Assets'} ·{' '}
          {formatBytes(totalVisibleBytes)} raw
        </div>
      </div>

      {/* SVG Treemap Canvas */}
      <div
        ref={containerRef}
        className="relative bg-[#0B101B] border border-slate-800/90 rounded-lg p-3 overflow-hidden"
      >
        {groups.length === 0 ? (
          <div className="h-80 flex items-center justify-center text-xs text-slate-400">
            No non-zero-byte assets in this selection.
          </div>
        ) : (
          <svg
            width={dimensions.width}
            height={dimensions.height}
            viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
            className="block w-full h-auto select-none"
            role="img"
            aria-label="Proportional asset size treemap"
            onMouseLeave={() => setHoveredAsset(null)}
          >
            {groups.map((group) => {
              const palette = CATEGORY_COLORS[group.category];
              const showGroupHeader = group.height >= 46 && group.width >= 76;

              return (
                <g key={group.category}>
                  {/* Category container frame */}
                  <rect
                    x={group.x + 1}
                    y={group.y + 1}
                    width={Math.max(group.width - 2, 0)}
                    height={Math.max(group.height - 2, 0)}
                    rx={3}
                    fill="#0F1623"
                    stroke="#1E293B"
                    strokeWidth={1}
                  />

                  {/* Clickable Category Header to zoom */}
                  {showGroupHeader && (
                    <g
                      className="cursor-pointer"
                      onClick={() =>
                        setZoomCategory((prev) =>
                          prev === group.category ? null : group.category,
                        )
                      }
                    >
                      <rect
                        x={group.x + 1}
                        y={group.y + 1}
                        width={Math.max(group.width - 2, 0)}
                        height={20}
                        fill="#131C2D"
                      />
                      <text
                        x={group.x + 7}
                        y={group.y + 14}
                        fill="#CBD5E1"
                        fontSize={11}
                        fontWeight={600}
                        fontFamily="var(--font-display)"
                      >
                        {group.width > 165
                          ? `${group.category} — ${formatBytes(group.totalBytes)}`
                          : group.category}
                      </text>
                    </g>
                  )}

                  {/* Asset Leaf Rectangles */}
                  {group.children.map((rect) => {
                    const asset = rect.data;
                    const isHovered = hoveredAsset?.asset.relativePath === asset.relativePath;
                    const rw = Math.max(rect.width - 2, 1);
                    const rh = Math.max(rect.height - 2, 1);
                    const showName = rw >= 68 && rh >= 26;
                    const showSize = rw >= 68 && rh >= 42;
                    const maxChars = Math.max(Math.floor((rw - 12) / 6.5), 4);
                    const displayLabel =
                      asset.fileName.length > maxChars
                        ? asset.fileName.slice(0, maxChars - 1) + '…'
                        : asset.fileName;

                    return (
                      <g
                        key={asset.relativePath}
                        className="cursor-pointer"
                        onClick={() => onSelectAsset(asset)}
                        onMouseMove={(e) =>
                          setHoveredAsset({
                            asset,
                            clientX: e.clientX,
                            clientY: e.clientY,
                          })
                        }
                      >
                        <rect
                          x={rect.x + 1}
                          y={rect.y + 1}
                          width={rw}
                          height={rh}
                          rx={2}
                          fill={isHovered ? palette.hoverFill : palette.fill}
                          stroke={isHovered ? palette.stroke : '#090D16'}
                          strokeWidth={isHovered ? 1.5 : 1}
                        />
                        {showName && (
                          <text
                            x={rect.x + 7}
                            y={rect.y + 17}
                            fill="#F1F5F9"
                            fontSize={11}
                            fontFamily="var(--font-mono)"
                            pointerEvents="none"
                          >
                            {displayLabel}
                          </text>
                        )}
                        {showSize && (
                          <text
                            x={rect.x + 7}
                            y={rect.y + 32}
                            fill="#94A3B8"
                            fontSize={10}
                            fontFamily="var(--font-mono)"
                            pointerEvents="none"
                          >
                            {formatBytes(asset.rawBytes)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>
        )}

        {/* Hover Tooltip */}
        {hoveredAsset && (
          <div
            className="fixed z-40 pointer-events-none bg-[#090D16] border border-slate-700 rounded-md px-3.5 py-2.5 shadow-xl max-w-xs"
            style={{
              left: Math.min(hoveredAsset.clientX + 16, window.innerWidth - 280),
              top: Math.min(hoveredAsset.clientY + 16, window.innerHeight - 170),
            }}
          >
            <div className="font-mono text-xs font-medium text-slate-100 break-all">
              {hoveredAsset.asset.relativePath}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {hoveredAsset.asset.category} · {hoveredAsset.asset.assetType}
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-mono tabular-nums mt-2 pt-2 border-t border-slate-800">
              <span className="text-slate-400">Raw</span>
              <span className="text-right text-slate-100">
                {formatBytes(hoveredAsset.asset.rawBytes)}
              </span>
              <span className="text-slate-400">Gzip</span>
              <span className="text-right text-slate-200">
                {formatBytes(hoveredAsset.asset.gzipBytes)}
              </span>
              <span className="text-slate-400">Brotli</span>
              <span className="text-right text-cyan-300">
                {formatBytes(hoveredAsset.asset.brotliBytes)}
              </span>
              <span className="text-slate-400">Brotli Saved</span>
              <span className="text-right text-emerald-400">
                {formatPercent(hoveredAsset.asset.brotliSavingsPercent)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Synchronized Sortable Asset Table */}
      <section className="bg-[#0F1623] border border-slate-800/90 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">
            {zoomCategory ? `${zoomCategory} Assets` : 'All Treemap Assets'} (
            {visibleTableAssets.length})
          </h2>
          <span className="text-xs text-slate-500">Click row to open detail drawer</span>
        </div>
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="sticky top-0 bg-[#0C121D] border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2.5 px-4 font-medium">File Path</th>
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium text-right">
                  <button type="button" onClick={() => toggleSort('rawBytes')} className="hover:text-slate-200">
                    Raw{' '}
                    {tableSort === 'rawBytes' &&
                      (tableDir === 'asc' ? (
                        <ArrowUp className="w-3 h-3 inline text-cyan-400" />
                      ) : (
                        <ArrowDown className="w-3 h-3 inline text-cyan-400" />
                      ))}
                  </button>
                </th>
                <th className="py-2.5 px-3 font-medium text-right">
                  <button type="button" onClick={() => toggleSort('gzipBytes')} className="hover:text-slate-200">
                    Gzip{' '}
                    {tableSort === 'gzipBytes' &&
                      (tableDir === 'asc' ? (
                        <ArrowUp className="w-3 h-3 inline text-cyan-400" />
                      ) : (
                        <ArrowDown className="w-3 h-3 inline text-cyan-400" />
                      ))}
                  </button>
                </th>
                <th className="py-2.5 px-4 font-medium text-right">
                  <button type="button" onClick={() => toggleSort('brotliBytes')} className="hover:text-slate-200">
                    Brotli{' '}
                    {tableSort === 'brotliBytes' &&
                      (tableDir === 'asc' ? (
                        <ArrowUp className="w-3 h-3 inline text-cyan-400" />
                      ) : (
                        <ArrowDown className="w-3 h-3 inline text-cyan-400" />
                      ))}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {visibleTableAssets.map((asset) => (
                <tr
                  key={asset.relativePath}
                  onClick={() => onSelectAsset(asset)}
                  className="hover:bg-slate-800/40 cursor-pointer"
                >
                  <td className="py-2 px-4 font-mono text-slate-200">{asset.relativePath}</td>
                  <td className={`py-2 px-3 ${CATEGORY_COLORS[asset.category].text}`}>
                    {asset.category}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-100">
                    {formatBytes(asset.rawBytes)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-300">
                    {formatBytes(asset.gzipBytes)}
                  </td>
                  <td className="py-2 px-4 text-right font-mono tabular-nums text-cyan-300">
                    {formatBytes(asset.brotliBytes)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
