import type {
  BuildAnalysisReport,
  BuildComparisonReport,
} from '../types/index.ts';

export interface BundleScopeJsonExport {
  schemaVersion: '1.0.0';
  tool: 'BundleScope';
  exportedAt: string;
  report: BuildAnalysisReport;
  comparison?: BuildComparisonReport;
}

/**
 * Generates a deterministic, valid JSON export string.
 * Never includes raw source file contents.
 */
export function generateJsonReport(
  report: BuildAnalysisReport,
  comparison?: BuildComparisonReport,
  pretty = true,
): string {
  const payload: BundleScopeJsonExport | BuildAnalysisReport = comparison
    ? {
        schemaVersion: '1.0.0',
        tool: 'BundleScope',
        exportedAt: new Date().toISOString(),
        report,
        comparison,
      }
    : report;

  return JSON.stringify(payload, null, pretty ? 2 : 0);
}
