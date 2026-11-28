import type {
  BudgetEvaluationResult,
  BuildAnalysisReport,
  BuildComparisonReport,
  LargeAssetThresholds,
  PerformanceBudgetConfig,
} from '../core/types/index.ts';
import type { StagedFile } from './fileTraversal.ts';

export interface SampleBuildInfo {
  id: string;
  name: string;
  description: string;
  bundler: string;
}

export interface MetadataFormatDescriptor {
  id: string;
  name: string;
  typicalFileNames: string[];
  extractedFields: string[];
}

async function handleApiResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`Unexpected response from local server (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    const errObj = data as { error?: { message?: string; code?: string } } | null;
    const message = errObj?.error?.message || `Request failed with status ${res.status}.`;
    throw new Error(message);
  }

  return data as T;
}

export async function fetchSamples(): Promise<SampleBuildInfo[]> {
  const res = await fetch('/api/samples');
  const data = await handleApiResponse<{ samples: SampleBuildInfo[] }>(res);
  return data.samples;
}

export async function fetchMetadataFormats(): Promise<MetadataFormatDescriptor[]> {
  const res = await fetch('/api/metadata/formats');
  const data = await handleApiResponse<{ formats: MetadataFormatDescriptor[] }>(res);
  return data.formats;
}

export async function analyzeUploadedFiles(params: {
  files: StagedFile[];
  buildName?: string;
  budget?: PerformanceBudgetConfig;
  thresholds?: Partial<LargeAssetThresholds>;
}): Promise<BuildAnalysisReport> {
  const formData = new FormData();
  const paths: string[] = [];

  for (const item of params.files) {
    formData.append('files', item.file, item.file.name);
    paths.push(item.relativePath);
  }

  formData.append('paths', JSON.stringify(paths));
  if (params.buildName && params.buildName.trim().length > 0) {
    formData.append('buildName', params.buildName.trim());
  }
  if (params.budget) {
    formData.append('budget', JSON.stringify(params.budget));
  }
  if (params.thresholds) {
    formData.append('thresholds', JSON.stringify(params.thresholds));
  }

  const res = await fetch('/api/analyze', {
    method: 'POST',
    body: formData,
  });

  return handleApiResponse<BuildAnalysisReport>(res);
}

export async function analyzeSampleBuild(
  sampleId: string,
  budget?: PerformanceBudgetConfig,
): Promise<BuildAnalysisReport> {
  const res = await fetch(`/api/samples/${encodeURIComponent(sampleId)}/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(budget ? { budget } : {}),
  });
  return handleApiResponse<BuildAnalysisReport>(res);
}

export async function compareBuildReports(
  baseline: BuildAnalysisReport,
  current: BuildAnalysisReport,
): Promise<BuildComparisonReport> {
  const res = await fetch('/api/compare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseline, current }),
  });
  return handleApiResponse<BuildComparisonReport>(res);
}

export async function evaluateBuildBudgets(
  report: BuildAnalysisReport,
  budget: PerformanceBudgetConfig,
): Promise<BudgetEvaluationResult> {
  const res = await fetch('/api/budgets/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ report, budget }),
  });
  return handleApiResponse<BudgetEvaluationResult>(res);
}

export async function fetchMarkdownReport(
  report: BuildAnalysisReport,
  comparison?: BuildComparisonReport | null,
): Promise<string> {
  const res = await fetch('/api/reports/markdown', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      report,
      ...(comparison ? { comparison } : {}),
    }),
  });
  const data = await handleApiResponse<{ markdown: string }>(res);
  return data.markdown;
}
