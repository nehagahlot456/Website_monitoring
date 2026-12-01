// Evidence-based findings: each problem Lighthouse found, explained in plain words, with the exact
// files or page elements behind it (taken from the audit's own details table) as proof. A finding
// is only reported when the test recorded something wrong; nothing here is estimated by PerfScope
// itself — the savings shown are Lighthouse's own estimates, and labelled as such.
import type { Evidence, Finding, Impact } from "../src/types/performance.ts";

interface Heading {
  key: string | null;
  label?: string;
  valueType?: string;
}

interface Details {
  type?: string;
  headings?: Heading[];
  items?: Array<Record<string, unknown>>;
  overallSavingsMs?: number;
}

export interface FindingAudit {
  id: string;
  title: string;
  description: string;
  score: number | null;
  scoreDisplayMode?: string;
  displayValue?: string;
  metricSavings?: Record<string, number>;
  details?: Details;
}

// Plain-language versions of the audits pages fail most. Any other audit falls back to
// Lighthouse's own title and description.
const PLAIN: Record<string, { title: string; problem: string; fix: string }> = {
  "unused-javascript": {
    title: "Code that is downloaded but never used",
    problem: "These scripts are downloaded in full, but most of their code isn't used on this page. Visitors still wait for it to download.",
    fix: "Load only the code each page needs (code splitting), and remove or delay scripts that aren't needed straight away.",
  },
  "unused-css-rules": {
    title: "Design rules (CSS) that are never used",
    problem: "These stylesheets contain many rules this page never uses, which makes them slower to download.",
    fix: "Remove unused CSS, or split it so each page loads only its own styles.",
  },
  "render-blocking-insight": {
    title: "Files that stop the page from appearing",
    problem: "The browser has to finish downloading these files before it can show anything on screen.",
    fix: "Load these scripts with defer or async, and put only the CSS needed for the first screen inline.",
  },
  "cache-insight": {
    title: "Files the browser has to download again on every visit",
    problem: "These files tell the browser to throw them away quickly, so returning visitors download them again.",
    fix: "Give files that rarely change a long cache time (for example a year) with the Cache-Control header.",
  },
  "image-delivery-insight": {
    title: "Images bigger than they need to be",
    problem: "These images could be much smaller without looking any different.",
    fix: "Compress them, use modern formats (WebP or AVIF), and serve sizes that match how big they're displayed.",
  },
  "bootup-time": {
    title: "Scripts that keep the browser busy",
    problem: "Running these scripts took the most processor time. While they run, the page can't react to taps and clicks.",
    fix: "Remove, delay or lighten the heaviest scripts, and load other companies' scripts after the page is ready.",
  },
  "mainthread-work-breakdown": {
    title: "The browser was busy for a long time",
    problem: "This is how long the browser spent working on the page, by kind of work. The longer it's busy, the slower the page reacts.",
    fix: "Cut JavaScript work first: it's usually the biggest part.",
  },
  "long-tasks": {
    title: "Long tasks that freeze the page",
    problem: "Each of these tasks blocked the browser for over 50 ms. During that time taps, clicks and scrolling are ignored.",
    fix: "Split long scripts into smaller pieces, and delay work that isn't needed right away.",
  },
  "legacy-javascript-insight": {
    title: "Old-style code sent to modern browsers",
    problem: "These scripts include extra code for very old browsers, which modern browsers don't need.",
    fix: "Build your JavaScript for modern browsers, without polyfills and conversions they don't need.",
  },
  "font-display-insight": {
    title: "Text hidden while fonts load",
    problem: "Text using these fonts stays invisible until the font has downloaded.",
    fix: "Add font-display: swap to these fonts, so text appears immediately in a fallback font.",
  },
  "unsized-images": {
    title: "Images without a set size",
    problem: "These images have no width and height, so the page jumps when they load (layout shift, CLS).",
    fix: "Add width and height attributes (or CSS aspect-ratio) to these images.",
  },
  "layout-shifts": {
    title: "Parts of the page that jump while loading",
    problem: "These elements moved after they appeared, which is what the CLS score measures.",
    fix: "Reserve space for images, ads and embeds before they load, and don't insert content above what's already shown.",
  },
  "cls-culprits-insight": {
    title: "What makes the page jump",
    problem: "These elements moved after they appeared, and this is what caused it.",
    fix: "Reserve space for images, ads and embeds before they load, and avoid web fonts that change text size.",
  },
  "lcp-discovery-insight": {
    title: "The main image is found or loaded late",
    problem: "The page's biggest image (the LCP element) isn't loaded as early as it could be.",
    fix: 'Give the LCP image fetchpriority="high", don\'t lazy-load it, and put it directly in the HTML.',
  },
  "lcp-breakdown-insight": {
    title: "Where the main content's loading time goes",
    problem: "The time until the biggest element appeared (LCP), split into its parts.",
    fix: "Work on the largest part: a long load delay means the file is found late; a long load time means it's too big.",
  },
  "document-latency-insight": {
    title: "The page itself is slow to arrive",
    problem: "The first file, the web page itself, didn't arrive as quickly as it should.",
    fix: "Avoid redirects, make the server answer faster (caching, a CDN), and compress the page.",
  },
  "network-dependency-tree-insight": {
    title: "Files waiting on other files",
    problem: "Some files are only found after other files finish, forming a chain that delays the page.",
    fix: "Preload important files, and avoid files that load other files that load other files.",
  },
  "third-parties-insight": {
    title: "Other companies' code slows the page",
    problem: "Code from other domains used this much download size and processor time.",
    fix: "Remove services you don't need, and load the rest after the page is ready.",
  },
  "forced-reflow-insight": {
    title: "Code that forces the browser to re-measure the page",
    problem: "Scripts read sizes or positions right after changing the page, forcing the browser to redo its layout work.",
    fix: "Read all sizes first, then make all changes, instead of mixing the two.",
  },
  "dom-size-insight": {
    title: "The page has too many elements",
    problem: "A very large page structure makes every update slower.",
    fix: "Show long lists and hidden sections only when needed, and simplify deeply nested markup.",
  },
  "duplicated-javascript-insight": {
    title: "The same code downloaded twice",
    problem: "The same library is included in more than one script.",
    fix: "Make sure each library is bundled once and shared.",
  },
  "unminified-javascript": {
    title: "Scripts that aren't compressed (minified)",
    problem: "These scripts still contain spaces and comments that browsers don't need.",
    fix: "Minify JavaScript in your build.",
  },
  "unminified-css": {
    title: "Stylesheets that aren't compressed (minified)",
    problem: "These stylesheets still contain spaces and comments that browsers don't need.",
    fix: "Minify CSS in your build.",
  },
  "total-byte-weight": {
    title: "The page is very heavy",
    problem: "These are the biggest downloads on a page that is large overall, which is slow on mobile data.",
    fix: "Shrink or remove the biggest files first.",
  },
  redirects: {
    title: "The page redirects before loading",
    problem: "The browser was sent from one address to another before the real page started loading.",
    fix: "Link directly to the final address.",
  },
  "non-composited-animations": {
    title: "Animations that make the browser work hard",
    problem: "These animations can't run smoothly on the graphics chip.",
    fix: "Animate only transform and opacity.",
  },
  "viewport-insight": {
    title: "The page isn't set up for phone screens",
    problem: "Without a proper viewport tag, phones may zoom out and delay taps.",
    fix: 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.',
  },
};

// Audits already shown as metric cards.
const METRIC_AUDITS = new Set([
  "largest-contentful-paint",
  "first-contentful-paint",
  "speed-index",
  "total-blocking-time",
  "cumulative-layout-shift",
  "interactive",
  "max-potential-fid",
  "server-response-time",
]);

const MAX_FINDINGS = 12;
const MAX_EVIDENCE = 6;
const MAX_TEXT = 300;

/** How much Lighthouse estimates fixing this would save: the most time on any metric, and the CLS. */
function savingsOf(audit: FindingAudit): { ms: number; cls: number } {
  const s = audit.metricSavings ?? {};
  const ms = Math.max(0, s.LCP ?? 0, s.FCP ?? 0, s.TBT ?? 0, s.INP ?? 0, audit.details?.overallSavingsMs ?? 0);
  return { ms, cls: s.CLS ?? 0 };
}

function impactOf(audit: FindingAudit): Impact {
  const { ms, cls } = savingsOf(audit);
  if (ms >= 1000 || cls >= 0.1) return "High";
  if (ms >= 300 || cls >= 0.05 || (audit.score !== null && audit.score < 0.5)) return "Medium";
  return "Low";
}

/** True if this audit is a problem worth reporting on this page. */
function isProblem(audit: FindingAudit): boolean {
  if (METRIC_AUDITS.has(audit.id) || !audit.details) return false;
  const mode = audit.scoreDisplayMode;
  if (mode === "numeric" || mode === "binary" || mode === "metricSavings") {
    return audit.score !== null && audit.score < 0.9;
  }
  // "Informative" audits have no pass/fail, but some come with a real cost Lighthouse measured.
  if (mode === "informative") {
    const { ms, cls } = savingsOf(audit);
    return ms >= 200 || cls >= 0.05;
  }
  return false;
}

function formatBytes(bytes: number): string {
  const kb = bytes / 1024;
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return kb >= 10 ? `${Math.round(kb)} KB` : `${kb.toFixed(1)} KB`;
}

function formatMs(ms: number): string {
  // Long durations (cache lifetimes) read better in minutes, hours or days.
  if (ms >= 86_400_000) return `${Math.round(ms / 86_400_000)} days`;
  if (ms >= 3_600_000) return `${Math.round(ms / 3_600_000)} h`;
  if (ms >= 60_000) return `${Math.round(ms / 60_000)} min`;
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms).toLocaleString("en-US")} ms`;
}

// Lighthouse's column names, in plainer words.
const COLUMN_LABELS: Record<string, string> = {
  "Transfer Size": "Size",
  "Transfer size": "Size",
  "Resource Size": "Size",
  "Est Savings": "Could save",
  "Wasted bytes": "Could save",
  "Duplicated bytes": "Downloaded twice",
  "Cache TTL": "Browser keeps it for",
  "Total CPU Time": "Processor time",
  "Script Evaluation": "Running the code",
  "Script Parse": "Reading the code",
  "Main thread time": "Processor time",
  "Time Spent": "Time",
  "Start Time": "Started at",
  "Total reflow time": "Time lost",
  "Layout shift score": "How much it moved (CLS)",
};

// The main-thread work groups, in plainer words.
const WORK_LABELS: Record<string, string> = {
  "Script Evaluation": "Running JavaScript",
  "Script Parsing & Compilation": "Reading JavaScript",
  "Style & Layout": "Working out the layout",
  Rendering: "Drawing the page",
  "Parse HTML & CSS": "Reading HTML and CSS",
  "Garbage Collection": "Cleaning up memory",
  Other: "Other work",
};

// Lighthouse's names for work it can't tie to one file.
const UNATTRIBUTED = new Set(["Unattributable", "[unattributed]", "Other"]);

function clip(text: string): string {
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
}

/** A table cell as readable text, by the column's value type. */
function cellText(value: unknown, valueType: string | undefined): string | null {
  if (value === null || value === undefined || value === "") return null;
  // Some cells wrap their value: { type: "numeric", value: 2662 } or { type: "text", value: "…" }.
  if (typeof value === "object" && "value" in (value as object) && (value as { type?: string }).type !== "node") {
    return cellText((value as { value: unknown }).value, valueType);
  }
  switch (valueType) {
    case "bytes":
      return typeof value === "number" ? formatBytes(value) : null;
    case "ms":
    case "timespanMs":
      return typeof value === "number" ? formatMs(value) : null;
    case "numeric":
      return typeof value === "number" ? String(Math.round(value * 1000) / 1000) : null;
    case "node": {
      const node = value as { nodeLabel?: string; snippet?: string; selector?: string };
      return node.nodeLabel || node.snippet || node.selector || null;
    }
    case "source-location":
      if (typeof value === "string") return value;
      return typeof value === "object" ? String((value as { url?: string }).url ?? "") || null : null;
    default:
      return typeof value === "string" || typeof value === "number" ? String(value) : null;
  }
}

/** One row of an audit's details table as evidence: what it is, and the measured values. */
function rowEvidence(row: Record<string, unknown>, headings: Heading[]): Evidence | null {
  let label: string | null = null;
  let url: string | undefined;
  let kind: Evidence["kind"] = "other";
  const values: Evidence["values"] = [];
  for (const h of headings) {
    if (!h.key) continue;
    const raw = row[h.key];
    if (label === null && (h.valueType === "url" || h.valueType === "node" || h.valueType === "source-location" || h.valueType === "text" || h.valueType === "code")) {
      label = cellText(raw, h.valueType);
      if (label !== null && UNATTRIBUTED.has(label) && h.valueType !== "text") {
        label = "Not linked to a specific file";
      } else if ((h.valueType === "url" || h.valueType === "source-location") && label !== null && /^https?:/.test(label)) {
        url = label;
        kind = "file";
      }
      if (h.valueType === "node") kind = "element";
      if (h.valueType === "text" && label !== null) label = WORK_LABELS[label] ?? label;
      continue;
    }
    const text = cellText(raw, h.valueType);
    const columnLabel = h.label ?? h.key;
    if (text !== null) values.push({ label: COLUMN_LABELS[columnLabel] ?? columnLabel, text });
  }
  if (label === null) return null;
  return { label: clip(label), kind, ...(url && { url: clip(url) }), values };
}

/**
 * Long tasks grouped by the script that caused them, worst first: one script often freezes the page
 * several times, and one row per script ("3 times, longest 181 ms") is far easier to read than one
 * row per freeze.
 */
function longTaskEvidence(details: Details | undefined): Evidence[] {
  const byScript = new Map<string, { count: number; total: number; longest: number }>();
  for (const row of details?.items ?? []) {
    const url = typeof row.url === "string" ? row.url : "Unattributable";
    const duration = Number(row.duration ?? 0);
    const s = byScript.get(url) ?? { count: 0, total: 0, longest: 0 };
    s.count++;
    s.total += duration;
    s.longest = Math.max(s.longest, duration);
    byScript.set(url, s);
  }
  return [...byScript]
    .sort((a, b) => b[1].total - a[1].total)
    .map(([url, s]) => {
      const isFile = /^https?:/.test(url);
      return {
        label: isFile ? clip(url) : "Not linked to a specific file",
        kind: isFile ? ("file" as const) : ("other" as const),
        ...(isFile && { url: clip(url) }),
        values: [
          { label: "Froze the page", text: s.count === 1 ? "once" : `${s.count} times` },
          ...(s.count > 1 ? [{ label: "Longest", text: formatMs(s.longest) }] : []),
          { label: s.count > 1 ? "In total" : "For", text: formatMs(s.total) },
        ],
      };
    });
}

/** The evidence behind an audit: rows of its details table (or tables, for list-type insights). */
function evidenceOf(details: Details): Evidence[] {
  const out: Evidence[] = [];
  const addTable = (items: Array<Record<string, unknown>> = [], headings: Heading[] = []) => {
    for (const row of items) {
      const e = rowEvidence(row, headings);
      if (e) out.push(e);
    }
  };
  if (details.type === "table" || details.type === "opportunity") addTable(details.items, details.headings);
  if (details.type === "list") {
    for (const part of details.items ?? []) {
      if (part.type === "table") addTable(part.items as Array<Record<string, unknown>>, part.headings as Heading[]);
      if (part.type === "node") {
        const label = cellText(part, "node");
        if (label) out.push({ label: clip(label), kind: "element", values: [] });
      }
      if (part.type === "checklist") out.push(...checklistEvidence(part.items));
      if (part.type === "list-section") out.push(...chainEvidence(part.value));
    }
  }
  if (details.type === "checklist") out.push(...checklistEvidence(details.items));
  return out;
}

/** The checks that failed in a checklist-type insight. */
function checklistEvidence(items: unknown): Evidence[] {
  return Object.values((items ?? {}) as Record<string, { label?: string; value?: boolean }>)
    .filter((check) => check.value === false && check.label)
    .map((check) => ({ label: String(check.label), kind: "check" as const, values: [] }));
}

interface ChainNode {
  url?: string;
  navStartToEndTime?: number;
  transferSize?: number;
  children?: Record<string, ChainNode>;
}

/**
 * The longest chain in the network dependency tree: the page, then each file that was only found
 * after the one before it finished. Each step is evidence, with when it finished.
 */
function chainEvidence(value: unknown): Evidence[] {
  const chains = (value as { chains?: Record<string, ChainNode> } | undefined)?.chains;
  if (!chains) return [];
  let longest: ChainNode[] = [];
  const walk = (node: ChainNode, path: ChainNode[]) => {
    const here = [...path, node];
    const children = Object.values(node.children ?? {});
    if (children.length === 0) {
      if ((node.navStartToEndTime ?? 0) > (longest.at(-1)?.navStartToEndTime ?? 0)) longest = here;
    }
    for (const child of children) walk(child, here);
  };
  for (const root of Object.values(chains)) walk(root, []);
  return longest
    .filter((node) => node.url)
    .map((node, i) => ({
      label: clip(String(node.url)),
      kind: "file" as const,
      url: clip(String(node.url)),
      values: [
        { label: "Step", text: `${i + 1} of ${longest.length}` },
        ...(node.navStartToEndTime !== undefined ? [{ label: "Finished at", text: formatMs(node.navStartToEndTime) }] : []),
        ...(node.transferSize ? [{ label: "Size", text: formatBytes(node.transferSize) }] : []),
      ],
    }));
}

function stripMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`/g, "")
    .replace(/\s*Learn (more|how)[^.]*\.?$/i, "")
    .trim();
}

/** The page's problems, most serious first, each with the evidence from this test. */
export function mapFindings(audits: Record<string, FindingAudit>, performanceAuditIds?: string[]): Finding[] {
  const order: Impact[] = ["High", "Medium", "Low"];
  const performance = performanceAuditIds && new Set(performanceAuditIds);
  return Object.values(audits)
    .filter((audit) => (!performance || performance.has(audit.id)) && isProblem(audit))
    .map((audit): Finding => {
      const plain = PLAIN[audit.id];
      const evidence = audit.id === "long-tasks" ? longTaskEvidence(audit.details) : audit.details ? evidenceOf(audit.details) : [];
      const { ms, cls } = savingsOf(audit);
      const affects = Object.entries(audit.metricSavings ?? {})
        .filter(([, v]) => v > 0)
        .map(([metric]) => metric);
      return {
        id: audit.id,
        title: plain?.title ?? audit.title,
        problem: plain?.problem ?? stripMarkdown(audit.description),
        ...(plain?.fix && { fix: plain.fix }),
        lighthouseTitle: audit.title,
        impact: impactOf(audit),
        affects,
        ...(ms > 0 && { savingsMs: Math.round(ms) }),
        ...(cls > 0 && { savingsCls: Math.round(cls * 1000) / 1000 }),
        ...(audit.displayValue && { summary: audit.displayValue }),
        evidence: evidence.slice(0, MAX_EVIDENCE),
        evidenceTotal: evidence.length,
      };
    })
    .sort(
      (a, b) =>
        order.indexOf(a.impact) - order.indexOf(b.impact) ||
        (b.savingsMs ?? 0) - (a.savingsMs ?? 0) ||
        (b.savingsCls ?? 0) - (a.savingsCls ?? 0),
    )
    .slice(0, MAX_FINDINGS);
}
