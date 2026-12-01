import type { PerformanceResult } from "../types/performance";

export interface Slice {
  type: string;
  label: string;
  size: number;
  requests: number | null;
}

/**
 * Page weight by type. Newer reports carry Lighthouse's full resource summary; older ones only
 * have the heaviest few requests, which are grouped here instead.
 */
export function pageWeightOf(result: PerformanceResult): Slice[] {
  if (result.pageWeight?.length) {
    return result.pageWeight.map((t) => ({ type: t.type, label: t.label, size: t.size, requests: t.requests }));
  }
  const byType = new Map<string, Slice>();
  for (const r of result.resources) {
    const slice = byType.get(r.type) ?? { type: r.type, label: r.type, size: 0, requests: null };
    slice.size += r.size;
    byType.set(r.type, slice);
  }
  return [...byType.values()].sort((a, b) => b.size - a.size);
}

/** Total transfer size (KB) and request count of the page; requests is null on older reports. */
export function pageTotals(result: PerformanceResult): { sizeKb: number; requests: number | null } {
  const slices = pageWeightOf(result);
  const sizeKb = slices.reduce((sum, s) => sum + s.size, 0);
  const requests = result.pageWeight?.length ? slices.reduce((sum, s) => sum + (s.requests ?? 0), 0) : null;
  return { sizeKb, requests };
}
