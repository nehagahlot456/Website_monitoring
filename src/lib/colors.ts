import type { Rating } from "../types/performance";

// Mirrors the --good/--warning/--poor tokens in index.css (SVG fills need real colors).
export const RATING_COLORS: Record<Rating, string> = {
  good: "#16a34a",
  warning: "#f59e0b",
  poor: "#ef4444",
};

export const BRAND_BLUE = "#2563eb";

/** Chart series colors, in the order the load-performance chart uses them. */
export const SERIES_COLORS = {
  speedIndex: "#2563eb",
  fcp: "#16a34a",
  lcp: "#f59e0b",
};

// Keyed by Lighthouse resource type (resource-summary) and by network-request type, so
// both new and older saved reports get the same color per kind of file.
const RESOURCE_TYPE_COLORS: Record<string, string> = {
  image: "#22c55e",
  script: "#f59e0b",
  javascript: "#f59e0b",
  stylesheet: "#3b82f6",
  css: "#3b82f6",
  font: "#8b5cf6",
  document: "#14b8a6",
  media: "#ec4899",
  other: "#94a3b8",
};

const FALLBACK_COLORS = ["#0ea5e9", "#f97316", "#a855f7", "#64748b"];

export function resourceColor(type: string, index: number): string {
  return RESOURCE_TYPE_COLORS[type.toLowerCase()] ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length];
}
