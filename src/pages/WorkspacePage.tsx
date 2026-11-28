import { AlertCircle, FileUp, FolderUp, Play, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BuildAnalysisReport,
  PerformanceBudgetConfig,
} from '../core/types/index.ts';
import {
  analyzeSampleBuild,
  analyzeUploadedFiles,
  fetchMetadataFormats,
  fetchSamples,
  type MetadataFormatDescriptor,
  type SampleBuildInfo,
} from '../utils/api.ts';
import {
  detectMetadataHints,
  extractDroppedFiles,
  extractInputFiles,
  validateAndStageFiles,
  type StagedFile,
} from '../utils/fileTraversal.ts';
import { formatBytes } from '../utils/format.ts';

interface WorkspacePageProps {
  activeBudget: PerformanceBudgetConfig;
  onAnalysisComplete: (report: BuildAnalysisReport) => void;
}

export function WorkspacePage({
  activeBudget,
  onAnalysisComplete,
}: WorkspacePageProps) {
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [buildName, setBuildName] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisPhase, setAnalysisPhase] = useState<string>('');
  const [validationMessages, setValidationMessages] = useState<string[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [samples, setSamples] = useState<SampleBuildInfo[]>([]);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);
  const [formats, setFormats] = useState<MetadataFormatDescriptor[]>([]);

  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetchSamples()
      .then(setSamples)
      .catch(() => setSamples([]));
    fetchMetadataFormats()
      .then(setFormats)
      .catch(() => setFormats([]));
  }, []);

  const totalStagedBytes = useMemo(
    () => stagedFiles.reduce((sum, f) => sum + f.size, 0),
    [stagedFiles],
  );

  const metadataHints = useMemo(() => detectMetadataHints(stagedFiles), [stagedFiles]);

  function mergeNewFiles(entries: Array<{ file: File; rawPath: string }>) {
    setErrorMessage(null);
    const { staged, rejected } = validateAndStageFiles(entries);
    if (rejected.length > 0) {
      setValidationMessages(rejected);
    } else {
      setValidationMessages([]);
    }

    if (staged.length === 0) {
      if (rejected.length === 0) {
        setErrorMessage('No readable files were found in the selection.');
      }
      return;
    }

    setStagedFiles((prev) => {
      const byPath = new Map(prev.map((f) => [f.relativePath, f]));
      for (const item of staged) {
        byPath.set(item.relativePath, item);
      }
      return Array.from(byPath.values()).sort((a, b) =>
        a.relativePath.localeCompare(b.relativePath),
      );
    });

    if (!buildName && entries[0]?.rawPath.includes('/')) {
      const rootFolder = entries[0].rawPath.split('/')[0];
      if (rootFolder) setBuildName(rootFolder);
    }
  }

  async function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    try {
      const entries = await extractDroppedFiles(e.dataTransfer);
      mergeNewFiles(entries);
    } catch (err) {
      setErrorMessage(`Could not read dropped folder: ${(err as Error).message}`);
    }
  }

  function handleRemoveFile(relativePath: string) {
    setStagedFiles((prev) => prev.filter((f) => f.relativePath !== relativePath));
  }

  function handleClearAll() {
    setStagedFiles([]);
    setValidationMessages([]);
    setErrorMessage(null);
    setBuildName('');
  }

  async function handleAnalyze() {
    if (stagedFiles.length === 0) {
      setErrorMessage('Add at least one build file or folder before running analysis.');
      return;
    }
    setErrorMessage(null);
    setIsAnalyzing(true);
    setAnalysisPhase('Uploading build buffers to local analysis engine…');

    try {
      const hasConfiguredBudget = Object.values(activeBudget).some(
        (v) => typeof v === 'number' && Number.isFinite(v),
      );
      setAnalysisPhase('Measuring Gzip & Brotli sizes and inspecting build metadata…');
      const report = await analyzeUploadedFiles({
        files: stagedFiles,
        buildName: buildName.trim() || 'Uploaded Build',
        budget: hasConfiguredBudget ? activeBudget : undefined,
      });
      setAnalysisPhase('Analysis complete.');
      onAnalysisComplete(report);
    } catch (err) {
      setErrorMessage((err as Error).message);
    } finally {
      setIsAnalyzing(false);
      setAnalysisPhase('');
    }
  }

  async function handleRunSample(sampleId: string) {
    setErrorMessage(null);
    setLoadingSampleId(sampleId);
    try {
      const hasConfiguredBudget = Object.values(activeBudget).some(
        (v) => typeof v === 'number' && Number.isFinite(v),
      );
      const report = await analyzeSampleBuild(
        sampleId,
        hasConfiguredBudget ? activeBudget : undefined,
      );
      onAnalysisComplete(report);
    } catch (err) {
      setErrorMessage((err as Error).message);
    } finally {
      setLoadingSampleId(null);
    }
  }

  return (
    <div className="space-y-8 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-100 tracking-tight">Analysis Workspace</h1>
        <p className="text-sm text-slate-400 mt-1">
          Drop a compiled build directory (for example <span className="font-mono">./dist</span> or{' '}
          <span className="font-mono">./build</span>) or select individual asset files. Files are
          analyzed in memory locally and never executed.
        </p>
      </div>

      {/* Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`border border-dashed rounded-lg p-10 text-center transition-colors ${
          isDragging
            ? 'border-cyan-400 bg-cyan-500/5'
            : 'border-slate-700 bg-[#0F1623] hover:border-slate-600'
        }`}
      >
        <div className="flex flex-col items-center">
          <FolderUp className="w-8 h-8 text-cyan-400 mb-3" />
          <h2 className="text-base font-semibold text-slate-100">
            Drag and drop a build folder or asset files
          </h2>
          <p className="text-xs text-slate-400 mt-1.5 max-w-lg">
            Supports JavaScript, CSS, HTML, images, fonts, source maps, and bundler metadata
            (<span className="font-mono">manifest.json</span>,{' '}
            <span className="font-mono">metafile.json</span>,{' '}
            <span className="font-mono">stats.json</span>). Up to 500 files, 25 MB per file.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderUp className="w-4 h-4" />
              Select Build Folder
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-200 bg-slate-800/80 border border-slate-700 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <FileUp className="w-4 h-4" />
              Select Asset Files
            </button>
          </div>

          <input
            ref={folderInputRef}
            type="file"
            multiple
            webkitdirectory=""
            className="hidden"
            onChange={(e) => {
              mergeNewFiles(extractInputFiles(e.target.files));
              e.target.value = '';
            }}
          />
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              mergeNewFiles(extractInputFiles(e.target.files));
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Validation & Error Feedback */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 rounded-lg bg-rose-950/30 border border-rose-500/40 text-sm text-rose-200"
        >
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {validationMessages.length > 0 && (
        <div className="p-4 rounded-lg bg-amber-950/20 border border-amber-500/30 text-xs text-amber-200 space-y-1">
          <div className="font-semibold text-amber-300">
            Skipped {validationMessages.length} unsupported or invalid file(s):
          </div>
          {validationMessages.map((msg, i) => (
            <div key={i}>{msg}</div>
          ))}
        </div>
      )}

      {/* Staged Files Panel */}
      {stagedFiles.length > 0 && (
        <section className="bg-[#0F1623] border border-slate-800/90 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Staged Build Assets ({stagedFiles.length})
              </h2>
              <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                Total staged size: {formatBytes(totalStagedBytes)}
                {metadataHints.length > 0 && (
                  <span className="text-cyan-400 font-sans ml-2">
                    · {metadataHints.join(' · ')}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="sr-only" htmlFor="build-name-input">
                Build Name
              </label>
              <input
                id="build-name-input"
                type="text"
                value={buildName}
                onChange={(e) => setBuildName(e.target.value)}
                placeholder="Build label (e.g. main-release)"
                className="px-3 py-2 text-xs bg-[#090D16] border border-slate-700 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 w-56"
              />
              <button
                type="button"
                onClick={handleClearAll}
                disabled={isAnalyzing}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-slate-800/80 border border-slate-700 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={isAnalyzing}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {isAnalyzing ? 'Analyzing Build…' : 'Analyze Build'}
              </button>
            </div>
          </div>

          {isAnalyzing && (
            <div className="px-6 py-3 bg-cyan-950/20 border-b border-slate-800 text-xs text-cyan-300 font-mono">
              {analysisPhase}
            </div>
          )}

          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 bg-[#0F1623] border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2.5 px-6 font-medium">Relative Path</th>
                  <th className="py-2.5 px-4 font-medium">Extension</th>
                  <th className="py-2.5 px-4 font-medium text-right">Raw Size</th>
                  <th className="py-2.5 px-6 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {stagedFiles.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-800/30">
                    <td className="py-2 px-6 font-mono text-slate-200 break-all">
                      {f.relativePath}
                    </td>
                    <td className="py-2 px-4 font-mono text-slate-400">{f.extension}</td>
                    <td className="py-2 px-4 font-mono tabular-nums text-right text-slate-200">
                      {formatBytes(f.size)}
                    </td>
                    <td className="py-2 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveFile(f.relativePath)}
                        aria-label={`Remove ${f.relativePath}`}
                        className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Real Synthetic Sample Builds */}
      {samples.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Analyze Local Synthetic Sample Builds
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Run the real Node.js zlib compression and metadata engine on included sample build
              directories in <span className="font-mono">./samples</span>.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {samples.map((sample) => (
              <div
                key={sample.id}
                className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="text-xs text-cyan-400 font-mono mb-1">
                    {sample.bundler} · samples/{sample.id}
                  </div>
                  <h3 className="text-sm font-semibold text-slate-100">{sample.name}</h3>
                  <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                    {sample.description}
                  </p>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => handleRunSample(sample.id)}
                    disabled={loadingSampleId !== null}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-100 bg-slate-800 border border-slate-700 rounded-md hover:border-cyan-500/60 hover:text-cyan-300 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {loadingSampleId === sample.id ? 'Analyzing…' : 'Run Real Analysis'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Supported Metadata Formats Reference */}
      {formats.length > 0 && (
        <section className="border-t border-slate-800/80 pt-6">
          <h2 className="text-sm font-semibold text-slate-200 mb-3">
            Automatic Build Metadata Detection
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {formats.map((fmt) => (
              <div
                key={fmt.id}
                className="bg-[#0F1623] border border-slate-800/90 rounded-lg p-4 space-y-2"
              >
                <div className="text-sm font-medium text-slate-100">{fmt.name}</div>
                <div className="text-xs font-mono text-slate-400">
                  {fmt.typicalFileNames.join(', ')}
                </div>
                <ul className="text-xs text-slate-400 space-y-1 pt-1">
                  {fmt.extractedFields.slice(0, 4).map((field) => (
                    <li key={field}>· {field}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
