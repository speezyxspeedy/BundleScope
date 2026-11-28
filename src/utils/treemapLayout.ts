import type { AnalyzedAsset, AssetCategory } from '../core/types/index.ts';

export interface TreemapItem<T = unknown> {
  id: string;
  value: number;
  data: T;
}

export interface TreemapRect<T = unknown> {
  id: string;
  value: number;
  data: T;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

function worstAspectRatio(row: number[], sideLength: number): number {
  if (row.length === 0 || sideLength <= 0) return Infinity;
  const sum = row.reduce((acc, v) => acc + v, 0);
  const maxVal = Math.max(...row);
  const minVal = Math.min(...row);
  if (minVal <= 0 || sum <= 0) return Infinity;
  const s2 = sideLength * sideLength;
  const sum2 = sum * sum;
  return Math.max((s2 * maxVal) / sum2, sum2 / (s2 * minVal));
}

/**
 * Squarified treemap layout algorithm (Bruls, Huizing, van Wijk).
 * Strictly preserves rectangle area proportional to item.value.
 */
export function computeSquarifiedLayout<T>(
  items: TreemapItem<T>[],
  bounds: Bounds,
): TreemapRect<T>[] {
  const validItems = items
    .filter((i) => i.value > 0)
    .sort((a, b) => b.value - a.value);

  if (validItems.length === 0 || bounds.width <= 0 || bounds.height <= 0) {
    return [];
  }

  const totalValue = validItems.reduce((sum, item) => sum + item.value, 0);
  const totalArea = bounds.width * bounds.height;
  const scaled = validItems.map((item) => ({
    item,
    area: (item.value / totalValue) * totalArea,
  }));

  const results: TreemapRect<T>[] = [];
  let remaining: Bounds = { ...bounds };
  let idx = 0;

  while (idx < scaled.length) {
    const horizontal = remaining.width >= remaining.height;
    const shortSide = Math.max(Math.min(remaining.width, remaining.height), 0.0001);

    const row: typeof scaled = [];
    const rowAreas: number[] = [];

    while (idx < scaled.length) {
      const candidate = scaled[idx];
      if (row.length === 0) {
        row.push(candidate);
        rowAreas.push(candidate.area);
        idx += 1;
        continue;
      }

      const currentWorst = worstAspectRatio(rowAreas, shortSide);
      const nextWorst = worstAspectRatio([...rowAreas, candidate.area], shortSide);

      if (nextWorst <= currentWorst) {
        row.push(candidate);
        rowAreas.push(candidate.area);
        idx += 1;
      } else {
        break;
      }
    }

    const rowAreaSum = rowAreas.reduce((a, b) => a + b, 0);
    const thickness = rowAreaSum / shortSide;

    if (horizontal) {
      let curY = remaining.y;
      for (const entry of row) {
        const rectHeight = thickness > 0 ? entry.area / thickness : 0;
        results.push({
          id: entry.item.id,
          value: entry.item.value,
          data: entry.item.data,
          x: remaining.x,
          y: curY,
          width: Math.max(thickness, 0),
          height: Math.max(rectHeight, 0),
        });
        curY += rectHeight;
      }
      remaining = {
        x: remaining.x + thickness,
        y: remaining.y,
        width: Math.max(remaining.width - thickness, 0),
        height: remaining.height,
      };
    } else {
      let curX = remaining.x;
      for (const entry of row) {
        const rectWidth = thickness > 0 ? entry.area / thickness : 0;
        results.push({
          id: entry.item.id,
          value: entry.item.value,
          data: entry.item.data,
          x: curX,
          y: remaining.y,
          width: Math.max(rectWidth, 0),
          height: Math.max(thickness, 0),
        });
        curX += rectWidth;
      }
      remaining = {
        x: remaining.x,
        y: remaining.y + thickness,
        width: remaining.width,
        height: Math.max(remaining.height - thickness, 0),
      };
    }
  }

  return results;
}

export interface GroupedCategoryRect {
  category: AssetCategory;
  totalBytes: number;
  x: number;
  y: number;
  width: number;
  height: number;
  children: TreemapRect<AnalyzedAsset>[];
}

/**
 * Computes a two-level grouped treemap (Categories -> Assets) or a zoomed single-category layout.
 */
export function computeAssetTreemap(
  assets: AnalyzedAsset[],
  width: number,
  height: number,
  zoomCategory: AssetCategory | null,
): GroupedCategoryRect[] {
  const filtered = zoomCategory
    ? assets.filter((a) => a.category === zoomCategory && a.rawBytes > 0)
    : assets.filter((a) => a.rawBytes > 0);

  if (filtered.length === 0 || width <= 0 || height <= 0) {
    return [];
  }

  if (zoomCategory) {
    const headerPad = 24;
    const totalBytes = filtered.reduce((sum, a) => sum + a.rawBytes, 0);
    const children = computeSquarifiedLayout(
      filtered.map((asset) => ({
        id: asset.relativePath,
        value: asset.rawBytes,
        data: asset,
      })),
      {
        x: 4,
        y: headerPad + 4,
        width: Math.max(width - 8, 1),
        height: Math.max(height - headerPad - 8, 1),
      },
    );

    return [
      {
        category: zoomCategory,
        totalBytes,
        x: 0,
        y: 0,
        width,
        height,
        children,
      },
    ];
  }

  // Group assets by category
  const byCategory = new Map<AssetCategory, AnalyzedAsset[]>();
  for (const asset of filtered) {
    if (!byCategory.has(asset.category)) {
      byCategory.set(asset.category, []);
    }
    byCategory.get(asset.category)!.push(asset);
  }

  const categoryItems: TreemapItem<{ category: AssetCategory; assets: AnalyzedAsset[] }>[] =
    Array.from(byCategory.entries()).map(([category, list]) => ({
      id: category,
      value: list.reduce((sum, a) => sum + a.rawBytes, 0),
      data: { category, assets: list },
    }));

  const categoryRects = computeSquarifiedLayout(categoryItems, {
    x: 0,
    y: 0,
    width,
    height,
  });

  return categoryRects.map((catRect) => {
    const showHeader = catRect.height >= 46 && catRect.width >= 76;
    const headerOffset = showHeader ? 22 : 3;
    const pad = 3;

    const innerBounds: Bounds = {
      x: catRect.x + pad,
      y: catRect.y + headerOffset,
      width: Math.max(catRect.width - pad * 2, 1),
      height: Math.max(catRect.height - headerOffset - pad, 1),
    };

    const children = computeSquarifiedLayout(
      catRect.data.assets.map((asset) => ({
        id: asset.relativePath,
        value: asset.rawBytes,
        data: asset,
      })),
      innerBounds,
    );

    return {
      category: catRect.data.category,
      totalBytes: catRect.value,
      x: catRect.x,
      y: catRect.y,
      width: catRect.width,
      height: catRect.height,
      children,
    };
  });
}
