// Plain-language labels for the network card, so a request reads as "JavaScript code from Google
// Ads — OK" instead of "0b-tgv1_m1uo9.js Script 200". Every label is derived from what the test
// recorded; nothing here is estimated.
import type { ConsoleError, NetworkRequest } from "../types/performance";

// Lighthouse's resource types.
const TYPE_LABELS: Record<string, string> = {
  Document: "Web page (HTML)",
  Script: "JavaScript code",
  Stylesheet: "Design (CSS)",
  Image: "Image",
  Font: "Font",
  Media: "Video or audio",
  Fetch: "Data request (API)",
  XHR: "Data request (API)",
  Ping: "Tracking signal",
  Preflight: "Permission check",
  Manifest: "App info file",
  WebSocket: "Live connection",
  EventSource: "Live updates",
  TextTrack: "Subtitles",
};

/** "JavaScript code", "Image", "Data request (API)", ... */
export function typeLabel(type: string): string {
  return TYPE_LABELS[type] ?? "Other file";
}

// How to count each type in a sentence: [one, many].
const TYPE_NOUNS: Record<string, [string, string]> = {
  Document: ["web page", "web pages"],
  Script: ["script", "scripts"],
  Stylesheet: ["CSS file", "CSS files"],
  Image: ["image", "images"],
  Font: ["font", "fonts"],
  Media: ["video/audio file", "video/audio files"],
  Fetch: ["API call", "API calls"],
  XHR: ["API call", "API calls"],
  Ping: ["tracking signal", "tracking signals"],
  Preflight: ["permission check", "permission checks"],
};

/** "1 script", "74 scripts", "20 API calls", ... */
export function countLabel(type: string, n: number): string {
  const [one, many] = TYPE_NOUNS[type] ?? ["other file", "other files"];
  return `${n} ${n === 1 ? one : many}`;
}

// The categories of the third-party-web database Lighthouse identifies companies with.
const CATEGORY_LABELS: Record<string, string> = {
  ad: "Advertising",
  analytics: "Visitor tracking",
  social: "Social media",
  cdn: "File delivery (CDN)",
  utility: "Tools",
  "tag-manager": "Tag manager",
  video: "Video",
  hosting: "Hosting",
  "customer-success": "Customer support",
  marketing: "Marketing",
  content: "Content",
  "consent-provider": "Cookie consent",
  other: "Other service",
};

export interface Owner {
  key: string;
  name: string;
  kind: "self" | "company" | "unknown";
  /** What the owner is, in plain words: "This website", "Advertising", "Owner not identified" */
  role: string;
}

/** Who a request came from: the website itself, a company Lighthouse recognizes, or an unknown domain. */
export function ownerOf(r: NetworkRequest): Owner {
  // The site's own domain; when Lighthouse names its owner instead (google.com's own files are
  // "Other Google APIs/SDKs"), the server's address says it more clearly.
  if (!r.thirdParty) {
    const domain = r.site && /^[\w.-]+\.[a-z]{2,}$/i.test(r.site) ? r.site : r.host;
    return { key: "self", name: domain, kind: "self", role: "This website" };
  }
  if (r.company) {
    return { key: `c:${r.company}`, name: r.company, kind: "company", role: CATEGORY_LABELS[r.category ?? ""] ?? "Other service" };
  }
  const name = r.site ?? r.host ?? "Unknown";
  return { key: `u:${name}`, name, kind: "unknown", role: "Owner not identified" };
}

export interface OwnerGroup {
  owner: Owner;
  requests: number;
  /** KB */
  size: number;
  failed: number;
  /** How many of each kind of file, most first: ["74 scripts", "20 images", ...] */
  types: string[];
}

/** Requests grouped by who they came from: the website first, then the rest by size. */
export function groupByOwner(requests: NetworkRequest[]): OwnerGroup[] {
  const groups = new Map<string, OwnerGroup & { typeCounts: Map<string, number> }>();
  for (const r of requests) {
    const owner = ownerOf(r);
    const g = groups.get(owner.key) ?? { owner, requests: 0, size: 0, failed: 0, types: [], typeCounts: new Map() };
    g.requests++;
    g.size += r.size;
    if (isFailed(r)) g.failed++;
    // Fetch and XHR are both API calls, so they're counted together.
    const kind = r.type === "XHR" ? "Fetch" : r.type in TYPE_NOUNS ? r.type : "Other";
    g.typeCounts.set(kind, (g.typeCounts.get(kind) ?? 0) + 1);
    groups.set(owner.key, g);
  }
  return [...groups.values()]
    .map(({ typeCounts, ...g }) => ({
      ...g,
      types: [...typeCounts].sort((a, b) => b[1] - a[1]).map(([kind, n]) => countLabel(kind, n)),
    }))
    .sort((a, b) => Number(b.owner.kind === "self") - Number(a.owner.kind === "self") || b.size - a.size);
}

/**
 * A file name short enough to read. Some sites (Google, ad networks) don't really name their files:
 * the "name" is a long code like "am=AAAAAAAA…", which helps nobody, so it's shortened in the middle.
 */
export function shortFileName(name: string, max = 36): string {
  return name.length <= max ? name : `${name.slice(0, 16)}…${name.slice(-12)}`;
}

/** True when a file name is just a code (no readable name), e.g. "am=AAAA…" or a long hash. */
export function isCodeName(name: string): boolean {
  return name.length > 40 || /[=&]/.test(name);
}

/** A request that got no response at all, or an error response (404, 500, ...). */
export function isFailed(r: NetworkRequest): boolean {
  return r.status === 0 || r.status >= 400;
}

/** A request's result in plain words, with what it means. */
export function statusText(status: number): { label: string; meaning: string } {
  if (status === 0) {
    return { label: "No response", meaning: "The browser got no answer: it was blocked, cancelled, or the connection failed." };
  }
  if (status === 304) return { label: "OK (saved copy)", meaning: "The browser's saved copy was still up to date." };
  if (status < 300) return { label: "OK", meaning: "Downloaded successfully." };
  if (status < 400) return { label: "Redirected", meaning: "The server sent the browser to a different address." };
  const known: Record<number, [string, string]> = {
    400: ["Bad request", "The server didn't understand the request."],
    401: ["Login required", "The server wants a login before it sends this."],
    403: ["Access denied", "The server refused to send this."],
    404: ["Not found", "Nothing exists at this address, so the page asked for a file that isn't there."],
    410: ["Removed", "This file was deleted from the server."],
    429: ["Too many requests", "The server refused because it received too many requests."],
    500: ["Server error", "The server crashed while answering."],
    502: ["Server error", "The server (or one behind it) gave a broken answer."],
    503: ["Server unavailable", "The server is overloaded or down for maintenance."],
    504: ["Server timed out", "The server took too long to answer."],
  };
  const [label, meaning] = known[status] ?? (status < 500 ? ["Refused", "The server refused the request."] : ["Server error", "The server had a problem answering."]);
  return { label: `${label} (${status})`, meaning };
}

/** A console error's kind in plain words, with what it usually means for visitors. */
export function consoleErrorText(e: ConsoleError): { label: string; meaning: string } {
  switch (e.source) {
    case "exception":
    case "javascript":
      return { label: "Code crashed", meaning: "A script stopped with an error, so a feature it runs may not work." };
    case "network":
      return { label: "File failed to load", meaning: "The page asked for a file and didn't get it." };
    case "security":
      return { label: "Security block", meaning: "The browser blocked something for safety reasons." };
    case "deprecation":
    case "intervention":
    case "violation":
      return { label: "Browser warning", meaning: "The page uses something the browser restricts or is removing." };
    default:
      return { label: "Error", meaning: "The page's code reported an error." };
  }
}

/** The owner of the script a console error came from, found among the page's own requests. */
export function errorOwner(e: ConsoleError, requests: NetworkRequest[]): Owner | null {
  if (!e.url) return null;
  let host: string;
  try {
    host = new URL(e.url).hostname;
  } catch {
    return null;
  }
  const match = requests.find((r) => r.host === host);
  return match ? ownerOf(match) : null;
}
