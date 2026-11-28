import {
  FileText,
  FolderUp,
  Gauge,
  GitCompare,
  LayoutDashboard,
  LayoutGrid,
  Table2,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';

export type ScreenId =
  | 'overview'
  | 'workspace'
  | 'explorer'
  | 'treemap'
  | 'comparison'
  | 'budgets'
  | 'reports';

export interface NavItem {
  id: ScreenId;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'workspace', label: 'Analysis Workspace', icon: FolderUp },
  { id: 'explorer', label: 'Asset Explorer', icon: Table2 },
  { id: 'treemap', label: 'Treemap', icon: LayoutGrid },
  { id: 'comparison', label: 'Build Comparison', icon: GitCompare },
  { id: 'budgets', label: 'Performance Budgets', icon: Gauge },
  { id: 'reports', label: 'Reports', icon: FileText },
];

interface SidebarProps {
  activeScreen: ScreenId;
  onSelectScreen: (screen: ScreenId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  hasReport: boolean;
  budgetStatus?: 'PASS' | 'FAIL' | 'NOT_CONFIGURED';
}

export function Sidebar({
  activeScreen,
  onSelectScreen,
  mobileOpen,
  onCloseMobile,
  hasReport,
  budgetStatus,
}: SidebarProps) {
  const navContent = (
    <div className="flex flex-col h-full bg-[#0B101B] border-r border-slate-800/80 w-60 select-none">
      {/* Brand Wordmark */}
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-800/80 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectScreen('overview');
            onCloseMobile();
          }}
          className="text-base font-bold tracking-tight text-slate-100 hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0"
        >
          BundleScope
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-slate-400 hover:text-slate-200 rounded-md"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeScreen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectScreen(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-cyan-500/12 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-cyan-400' : 'text-slate-500'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'budgets' && hasReport && budgetStatus && budgetStatus !== 'NOT_CONFIGURED' && (
                <span
                  className={`text-[11px] font-mono font-semibold shrink-0 ${
                    budgetStatus === 'PASS' ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {budgetStatus}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Quiet local scope note */}
      <div className="px-5 py-4 border-t border-slate-800/80 text-xs text-slate-500 leading-relaxed">
        Local static build analysis. Uploaded bundles are inspected as bytes and never executed.
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{navContent}</aside>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex bg-black/65"
          onClick={onCloseMobile}
        >
          <div onClick={(e) => e.stopPropagation()}>{navContent}</div>
        </div>
      )}
    </>
  );
}
