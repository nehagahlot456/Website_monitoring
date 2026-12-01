import { useEffect, useSyncExternalStore } from "react";
import type { Strategy } from "../types/performance";

/** A saved analysis as listed by `GET /api/analyses`. */
export interface HistoryEntry {
  id: number;
  url: string;
  strategy: Strategy;
  score: number;
  createdAt: string;
}

interface HistoryState {
  entries: HistoryEntry[];
  loaded: boolean;
}

// One shared copy of the signed-in user's saved reports: the sidebar, top bar and Reports
// page all read it, and it's reloaded whenever a new analysis is saved.
let state: HistoryState = { entries: [], loaded: false };
const listeners = new Set<() => void>();
let inflight: AbortController | null = null;

function setState(next: HistoryState) {
  state = next;
  listeners.forEach((l) => l());
}

export function reloadHistory() {
  inflight?.abort();
  const controller = new AbortController();
  inflight = controller;
  fetch("/api/analyses", { signal: controller.signal })
    .then((res) => (res.ok ? res.json() : { analyses: [] }))
    .then((data: { analyses: HistoryEntry[] }) => setState({ entries: data.analyses, loaded: true }))
    .catch(() => {
      if (!controller.signal.aborted) setState({ ...state, loaded: true });
    });
}

/** Forgets the cached list, e.g. on logout, so the next user never sees it. */
export function resetHistory() {
  inflight?.abort();
  setState({ entries: [], loaded: false });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useHistory(): HistoryState {
  const snapshot = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    if (!state.loaded) reloadHistory();
  }, []);
  return snapshot;
}

/** Runs a new scan of `url`. */
export function resultsPath(url: string, strategy: Strategy) {
  return `/results?${new URLSearchParams({ url, strategy })}`;
}

/** Opens a saved report from the database, optionally at one of its sections. */
export function reportPath(id: number, section?: string) {
  return `/reports/${id}${section ? `#${section}` : ""}`;
}

export function hostOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
