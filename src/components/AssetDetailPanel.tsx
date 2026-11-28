import { X } from 'lucide-react';
import type { AnalyzedAsset, BuildAnalysisReport } from '../core/types/index.ts';
import { CATEGORY_COLORS, formatBytes, formatPercent } from '../utils/format.ts';

interface AssetDetailPanelProps {
  asset: AnalyzedAsset | null;
  report: BuildAnalysisReport;
  onClose: () => void;
  onSelectPath?: (relativePath: string) => void;
}

export function AssetDetailPanel({
  asset,
  report,
  onClose,
  onSelectPath,
}: AssetDetailPanelProps) {
  if (!asset) return null;

  const totalRaw = report.summary.totalRawBytes || 1;
  const shareOfBuild = (asset.rawBytes / totalRaw) * 100;
  const catColor = CATEGORY_COLORS[asset.category];

  const gzipWidth = asset.rawBytes > 0 ? Math.min((asset.gzipBytes / asset.rawBytes) * 100, 100) : 0;
  const brotliWidth =
    asset.rawBytes > 0 ? Math.min((asset.brotliBytes / asset.rawBytes) * 100, 100) : 0;

  const singleAssetLimit =
    report.budgetEvaluation?.rules.find((r) => r.id === 'maxSingleAssetBytes')?.limitBytes ?? null;
  const exceedsSingleBudget = singleAssetLimit !== null && asset.rawBytes > singleAssetLimit;

  const hasMetadataLinks =
    Boolean(asset.metadataSource) ||
    Boolean(asset.imports?.length) ||
    Boolean(asset.dynamicImports?.length) ||
    Boolean(asset.importedBy?.length) ||
    Boolean(asset.sourceInputs?.length);

  const assetPathSet = new Set(report.assets.map((a) => a.relativePath));

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60"
      role="dialog"
      aria-modal="true"
      aria-label={`Asset details for ${asset.relativePath}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg h-full bg-[#0F1623] border-l border-slate-800 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-400 mb-1.5">
              <span className={catColor.text}>{asset.category}</span>
              <span aria-hidden="true">·</span>
              <span>{asset.assetType}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{asset.extension}</span>
            </div>
            <h2 className="text-base font-semibold text-slate-100 font-mono break-all">
              {asset.relativePath}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close asset detail panel"
            className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 rounded-md transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Key Metrics Grid */}
          <div className="grid grid-cols-2 gap-4 pb-6 border-b border-slate-800/80">
            <div>
              <div className="text-xs text-slate-400">Raw Size</div>
              <div className="text-xl font-semibold text-slate-100 font-mono tabular-nums mt-0.5">
                {formatBytes(asset.rawBytes)}
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                {asset.rawBytes.toLocaleString()} B · {formatPercent(shareOfBuild, 2)} of build
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-400">Brotli Size</div>
              <div className="text-xl font-semibold text-cyan-400 font-mono tabular-nums mt-0.5">
                {formatBytes(asset.brotliBytes)}
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                Saved {formatBytes(asset.brotliSavingsBytes)} ({formatPercent(asset.brotliSavingsPercent)})
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-400">Gzip Size</div>
              <div className="text-lg font-medium text-slate-200 font-mono tabular-nums mt-0.5">
                {formatBytes(asset.gzipBytes)}
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                Saved {formatBytes(asset.gzipSavingsBytes)} ({formatPercent(asset.gzipSavingsPercent)})
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-400">Single-Asset Budget</div>
              <div className="text-lg font-medium font-mono tabular-nums mt-0.5">
                {singleAssetLimit === null ? (
                  <span className="text-slate-400">Not Configured</span>
                ) : exceedsSingleBudget ? (
                  <span className="text-rose-400">
                    FAIL (+{formatBytes(asset.rawBytes - singleAssetLimit)})
                  </span>
                ) : (
                  <span className="text-emerald-400">PASS</span>
                )}
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                {singleAssetLimit !== null
                  ? `Limit: ${formatBytes(singleAssetLimit)}`
                  : 'Configure in Performance Budgets'}
              </div>
            </div>
          </div>

          {/* Compression Comparison Bars */}
          <div className="space-y-3 pb-6 border-b border-slate-800/80">
            <h3 className="text-sm font-semibold text-slate-200">Compression Comparison</h3>
            <div className="space-y-2.5">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">Raw</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {formatBytes(asset.rawBytes)} (100%)
                  </span>
                </div>
                <div className="h-2 bg-slate-800 rounded-sm overflow-hidden">
                  <div className="h-full bg-slate-400 w-full" />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">
                    Gzip (level {report.compressionSettings.gzipLevel})
                  </span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {formatBytes(asset.gzipBytes)} ({(asset.gzipRatio * 100).toFixed(1)}%)
                  </span>
                </div>
                <div className="h-2 bg-slate-800 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-blue-400"
                    style={{ width: `${gzipWidth}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-400">
                    Brotli (quality {report.compressionSettings.brotliQuality})
                  </span>
                  <span className="font-mono tabular-nums text-cyan-300">
                    {formatBytes(asset.brotliBytes)} ({(asset.brotliRatio * 100).toFixed(1)}%)
                  </span>
                </div>
                <div className="h-2 bg-slate-800 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-cyan-400"
                    style={{ width: `${brotliWidth}%` }}
                  />
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              {report.compressionSettings.note}
            </p>
          </div>

          {/* Metadata / Build Structure Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-200">Build Structure & Dependencies</h3>
              <span className="text-xs text-slate-400">
                {hasMetadataLinks
                  ? `Metadata-derived (${report.metadata?.label ?? asset.metadataSource})`
                  : 'File-level analysis'}
              </span>
            </div>

            {!hasMetadataLinks ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                No bundler metadata links were found for this file. BundleScope does not fabricate
                import relationships when metadata is unavailable.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                  <span>
                    Role:{' '}
                    <strong className="text-slate-100">
                      {asset.isEntry
                        ? 'Entry Chunk'
                        : asset.isDynamicEntry
                          ? 'Dynamic Chunk'
                          : asset.isSharedChunk
                            ? 'Shared Chunk'
                            : 'Output Asset'}
                    </strong>
                  </span>
                </div>

                {asset.imports && asset.imports.length > 0 && (
                  <div>
                    <div className="text-xs text-slate-400 mb-1.5">
                      Static Imports ({asset.imports.length})
                    </div>
                    <ul className="space-y-1">
                      {asset.imports.map((imp) => (
                        <li key={imp} className="text-xs font-mono">
                          {onSelectPath && assetPathSet.has(imp) ? (
                            <button
                              type="button"
                              onClick={() => onSelectPath(imp)}
                              className="text-cyan-400 hover:text-cyan-300 hover:underline text-left break-all"
                            >
                              {imp}
                            </button>
                          ) : (
                            <span className="text-slate-300 break-all">{imp}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {asset.dynamicImports && asset.dynamicImports.length > 0 && (
                  <div>
                    <div className="text-xs text-slate-400 mb-1.5">
                      Dynamic Imports ({asset.dynamicImports.length})
                    </div>
                    <ul className="space-y-1">
                      {asset.dynamicImports.map((imp) => (
                        <li key={imp} className="text-xs font-mono">
                          {onSelectPath && assetPathSet.has(imp) ? (
                            <button
                              type="button"
                              onClick={() => onSelectPath(imp)}
                              className="text-cyan-400 hover:text-cyan-300 hover:underline text-left break-all"
                            >
                              {imp}
                            </button>
                          ) : (
                            <span className="text-slate-300 break-all">{imp}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {asset.importedBy && asset.importedBy.length > 0 && (
                  <div>
                    <div className="text-xs text-slate-400 mb-1.5">
                      Imported By ({asset.importedBy.length})
                    </div>
                    <ul className="space-y-1">
                      {asset.importedBy.map((parent) => (
                        <li key={parent} className="text-xs font-mono">
                          {onSelectPath && assetPathSet.has(parent) ? (
                            <button
                              type="button"
                              onClick={() => onSelectPath(parent)}
                              className="text-cyan-400 hover:text-cyan-300 hover:underline text-left break-all"
                            >
                              {parent}
                            </button>
                          ) : (
                            <span className="text-slate-300 break-all">{parent}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {asset.sourceInputs && asset.sourceInputs.length > 0 && (
                  <div>
                    <div className="text-xs text-slate-400 mb-1.5">
                      Source Inputs ({asset.sourceInputs.length})
                    </div>
                    <div className="divide-y divide-slate-800/70 border border-slate-800/80 rounded-md">
                      {asset.sourceInputs.slice(0, 12).map((src) => (
                        <div
                          key={src.path}
                          className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                        >
                          <span className="font-mono text-slate-300 truncate" title={src.path}>
                            {src.path}
                          </span>
                          {typeof src.bytesInOutput === 'number' && (
                            <span className="font-mono tabular-nums text-slate-400 shrink-0">
                              {formatBytes(src.bytesInOutput)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
