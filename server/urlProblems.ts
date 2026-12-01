import * as dns from "node:dns/promises";

/** A clear, user-facing explanation of why a URL couldn't be analyzed. */
export interface UrlProblem {
  title: string;
  message: string;
  /** A corrected URL to offer instead (e.g. ".con" → ".com"), when one actually exists */
  suggestion?: string;
}

// Common mistypings of the most used endings, and what was almost certainly meant.
const TLD_TYPOS: Record<string, string> = {
  con: "com",
  cmo: "com",
  ocm: "com",
  cpm: "com",
  vom: "com",
  xom: "com",
  comm: "com",
  coom: "com",
  nte: "net",
  ner: "net",
  nt: "net",
  ogr: "org",
  orgg: "org",
  rog: "org",
};

/**
 * If the hostname ends in a common typo (google.con) and the corrected one exists (google.com),
 * returns the URL with the corrected hostname.
 */
async function typoSuggestion(url: URL): Promise<string | undefined> {
  const labels = url.hostname.split(".");
  const fixed = TLD_TYPOS[labels[labels.length - 1]];
  if (!fixed) return undefined;
  const hostname = [...labels.slice(0, -1), fixed].join(".");
  try {
    await dns.lookup(hostname);
  } catch {
    return undefined;
  }
  const suggested = new URL(url);
  suggested.hostname = hostname;
  return suggested.toString();
}

/** The hostname doesn't exist (DNS says no such domain). */
export async function domainNotFound(url: URL): Promise<UrlProblem> {
  const suggestion = await typoSuggestion(url);
  return {
    title: "This website doesn't exist",
    message: suggestion
      ? `We couldn't find "${url.hostname}". It looks like a typo — did you mean ${new URL(suggestion).hostname}?`
      : `We couldn't find "${url.hostname}". Check the address for typos and try again.`,
    suggestion,
  };
}

/** DNS couldn't be asked at all — almost always this machine's connection, not the URL. */
export function lookupFailed(hostname: string): UrlProblem {
  return {
    title: "Couldn't look up this website",
    message: `Checking whether "${hostname}" exists failed. Check your internet connection and try again.`,
  };
}

function statusProblem(status: number): UrlProblem {
  if (status === 404 || status === 410) {
    return {
      title: "This page doesn't exist",
      message: `The website is online, but this page returned "${status} Not Found". Check the part of the address after the domain name, or try the site's home page.`,
    };
  }
  if (status === 401 || status === 403) {
    return {
      title: "This page is blocked",
      message: `The website refused access to this page (${status}). It may need a login, or it blocks automated tests.`,
    };
  }
  if (status === 429) {
    return {
      title: "The website is limiting requests",
      message: "The site returned 429 Too Many Requests. Wait a minute and try again.",
    };
  }
  if (status >= 500) {
    return {
      title: "The website has a server error",
      message: `The site's server returned an error (${status}). This is a problem on the website's side — try again later.`,
    };
  }
  return { title: "This page returned an error", message: `The page responded with status ${status}, so it can't be measured.` };
}

/**
 * Turns a Lighthouse runtime error (its `code`, see lighthouse/core/lib/lh-error.js) into a clear
 * explanation, or null for errors that aren't about the URL (those keep Lighthouse's own message).
 */
export async function lighthouseProblem(code: string, message: string, url: URL): Promise<UrlProblem | null> {
  switch (code) {
    case "DNS_FAILURE":
      return domainNotFound(url);
    case "ERRORED_DOCUMENT_REQUEST": {
      const status = Number(/Status code: (\d+)/.exec(message)?.[1]);
      return Number.isFinite(status) ? statusProblem(status) : null;
    }
    case "FAILED_DOCUMENT_REQUEST":
    case "CHROME_INTERSTITIAL_ERROR":
      return {
        title: "This website isn't responding",
        message: `"${url.host}" didn't respond or refused the connection. Check that the address is right and the site is online.`,
      };
    case "INSECURE_DOCUMENT_REQUEST":
      return {
        title: "This website's security certificate isn't valid",
        message: "Browsers show a security warning for this site, so it can't be tested. If it's your site, fix its HTTPS certificate.",
      };
    case "NOT_HTML":
      return {
        title: "This address isn't a web page",
        message: "The URL points to a file rather than an HTML page. Enter the address of a web page instead.",
      };
    case "PAGE_HUNG":
      return {
        title: "The page took too long to load",
        message: "The page kept loading and never finished, so it couldn't be measured. Try again, or try a different page on the site.",
      };
    case "NO_FCP":
      return {
        title: "The page didn't show any content",
        message: "The page loaded but never displayed anything, so there's nothing to measure. It may be blank or need a login.",
      };
    default:
      return null;
  }
}

// Where sites send visitors they think are robots: a CAPTCHA or "checking your browser" page. A
// test that lands on one measured that page, not the site, so its scores must never be reported
// as the site's (Google sometimes sends PageSpeed Insights' own test to google.com/sorry/).
const BOT_CHECK_PAGES = [
  /^https?:\/\/(www\.)?google\.[a-z.]+\/sorry\//i, // Google "unusual traffic"
  /\/cdn-cgi\/challenge-platform\//i, // Cloudflare "Just a moment..."
  /[?&]__cf_chl_/i, // Cloudflare challenge tokens
  /\/_Incapsula_Resource/i, // Imperva
  /\/captcha/i,
];

/** True if a test's final URL is a robot-check page rather than the page that was asked for. */
export function isBotCheckPage(finalUrl: string | undefined): boolean {
  return !!finalUrl && BOT_CHECK_PAGES.some((pattern) => pattern.test(finalUrl));
}

export function botCheckProblem(url: URL): UrlProblem {
  return {
    title: "The website blocked the test",
    message:
      `${url.hostname} showed a robot check (CAPTCHA) instead of its page, so there is nothing real to ` +
      "measure. This is usually temporary: wait a few minutes and try again.",
  };
}
