import type { AssetCategory } from '../core/types/index.ts';

export function formatBytes(bytes: number): string {
  const abs = Math.abs(bytes);
  const sign = bytes < 0 ? '-' : '';
  if (abs === 0) return '0 B';
  if (abs < 1024) return `${sign}${abs} B`;
  if (abs < 1024 * 1024) return `${sign}${(abs / 1024).toFixed(2)} KB`;
  if (abs < 1024 * 1024 * 1024) return `${sign}${(abs / (1024 * 1024)).toFixed(2)} MB`;
  return `${sign}${(abs / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatSignedBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  return bytes > 0 ? `+${formatBytes(bytes)}` : formatBytes(bytes);
}

export function formatPercent(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)}%`;
}

export function formatSignedPercent(value: number | null): string {
  if (value === null) return 'N/A';
  if (value === 0) return '0.0%';
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface CategoryColorSpec {
  fill: string;
  hoverFill: string;
  stroke: string;
  text: string;
  barClass: string;
}

export const CATEGORY_COLORS: Record<AssetCategory, CategoryColorSpec> = {
  JavaScript: {
    fill: '#0E4A5C',
    hoverFill: '#146278',
    stroke: '#22D3EE',
    text: 'text-cyan-400',
    barClass: 'bg-cyan-500',
  },
  CSS: {
    fill: '#1E3A5F',
    hoverFill: '#284D7D',
    stroke: '#60A5FA',
    text: 'text-blue-400',
    barClass: 'bg-blue-500',
  },
  Images: {
    fill: '#15473A',
    hoverFill: '#1D614F',
    stroke: '#34D399',
    text: 'text-emerald-400',
    barClass: 'bg-emerald-500',
  },
  Fonts: {
    fill: '#4C3614',
    hoverFill: '#66491C',
    stroke: '#FBBF24',
    text: 'text-amber-400',
    barClass: 'bg-amber-500',
  },
  HTML: {
    fill: '#3B2854',
    hoverFill: '#4E356E',
    stroke: '#C084FC',
    text: 'text-violet-400',
    barClass: 'bg-violet-500',
  },
  JSON: {
    fill: '#472B36',
    hoverFill: '#613A4A',
    stroke: '#FB7185',
    text: 'text-rose-400',
    barClass: 'bg-rose-400',
  },
  Other: {
    fill: '#232D3F',
    hoverFill: '#303E57',
    stroke: '#94A3B8',
    text: 'text-slate-400',
    barClass: 'bg-slate-500',
  },
};
