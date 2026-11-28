import { FolderUp, Play } from 'lucide-react';

interface EmptyStateProps {
  title: string;
  description: string;
  onGoToWorkspace: () => void;
  onLoadSample?: () => void;
  loadingSample?: boolean;
}

export function EmptyState({
  title,
  description,
  onGoToWorkspace,
  onLoadSample,
  loadingSample = false,
}: EmptyStateProps) {
  return (
    <div className="border border-slate-800/90 bg-[#0F1623] rounded-lg px-8 py-14 flex flex-col items-center text-center max-w-2xl mx-auto my-8">
      <h2 className="text-lg font-semibold text-slate-100">{title}</h2>
      <p className="text-sm text-slate-400 mt-2 max-w-md leading-relaxed">{description}</p>
      <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
        <button
          type="button"
          onClick={onGoToWorkspace}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-cyan-500 text-slate-950 rounded-md hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
        >
          <FolderUp className="w-4 h-4" />
          Upload Build Folder
        </button>
        {onLoadSample && (
          <button
            type="button"
            onClick={onLoadSample}
            disabled={loadingSample}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-200 bg-slate-800/80 border border-slate-700 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            {loadingSample ? 'Analyzing Sample…' : 'Analyze Sample Vite Build'}
          </button>
        )}
      </div>
    </div>
  );
}
