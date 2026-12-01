import * as dns from "node:dns/promises";
import { isIP } from "node:net";
import { isPrivateAddress } from "./privateAddress.ts";
import type { UrlProblem } from "./urlProblems.ts";

// SSRF protection: PerfScope's server visits whatever URL a user types, so without these checks a
// user could make it visit addresses only it can reach — this computer (localhost), the local
// network (a router's admin page) or a cloud server's secret metadata address.

// Names that always mean "this computer" or "this private network", whatever DNS says.
const PRIVATE_NAMES = [/^localhost$/, /\.localhost$/, /\.local$/, /\.internal$/, /\.home\.arpa$/];

const MAX_REDIRECTS = 5;

function privateProblem(host: string): UrlProblem {
  return {
    title: "This address is private",
    message:
      `"${host}" points to this computer or a private network, which PerfScope doesn't test. ` +
      "Enter the address of a public website instead.",
  };
}

/**
 * Checks where a URL really leads: not just the text typed, but every IP address its hostname
 * resolves to (a public-looking name can point at 127.0.0.1). Returns a problem if any of them
 * is private, or null if the URL is safe to visit. A name that doesn't resolve returns null here;
 * the analysis reports "doesn't exist" for it later.
 */
export async function checkPublicUrl(url: URL): Promise<UrlProblem | null> {
  // URL() writes IPv6 addresses in brackets, e.g. "[::1]".
  const host = url.hostname.replace(/^\[|\]$/g, "");

  if (PRIVATE_NAMES.some((pattern) => pattern.test(host))) return privateProblem(host);
  if (isIP(host)) return isPrivateAddress(host) ? privateProblem(host) : null;

  let addresses: { address: string }[];
  try {
    addresses = await dns.lookup(host, { all: true });
  } catch {
    return null;
  }
  return addresses.some((a) => isPrivateAddress(a.address)) ? privateProblem(host) : null;
}

/**
 * Follows the URL's redirects one hop at a time, checking every destination before visiting it,
 * so a public site can't bounce the test to a private address. Doubles as the warm-up visit
 * (the first request to a site pays for cold DNS, TLS and caches that the timed runs then don't).
 */
export async function checkRedirects(url: string, signal?: AbortSignal): Promise<UrlProblem | null> {
  let current = new URL(url);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const problem = await checkPublicUrl(current);
    if (problem) return problem;

    let res: Response;
    try {
      const signals = [AbortSignal.timeout(15_000), ...(signal ? [signal] : [])];
      res = await fetch(current, { redirect: "manual", signal: AbortSignal.any(signals) });
    } catch {
      return null; // only a check and a warm-up — the real runs report any problem loading the page
    }

    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      await res.body?.cancel();
      current = new URL(location, current);
      continue;
    }
    await res.arrayBuffer().catch(() => {});
    return null;
  }
  return null;
}
