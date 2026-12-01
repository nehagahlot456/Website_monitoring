// One DNS label: letters, digits and hyphens, not starting or ending with a hyphen, at most 63 characters.
const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
// A top-level domain: letters only (com, co.uk's "uk"…), or an internationalized one in punycode.
const TLD = /^([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** True for a hostname that could be a real website: example.com, sub.example.co.uk, 1.2.3.4, localhost. */
function isValidHostname(hostname: string): boolean {
  if (hostname === "localhost") return true;
  const ip = IPV4.exec(hostname);
  if (ip) return ip.slice(1).every((part) => Number(part) <= 255);
  const labels = hostname.split(".");
  return labels.length >= 2 && labels.every((l) => LABEL.test(l)) && TLD.test(labels[labels.length - 1]);
}

/** Adds a protocol if missing and validates the URL. Returns null if invalid. */
export function normalizeUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withProtocol);
    // URL() already lowercases the hostname and converts non-ASCII names to punycode.
    if (!isValidHostname(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Why `input` isn't a usable website address, in words a person can act on. */
export function describeUrlProblem(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "Enter a website address, e.g. example.com";
  if (/\s/.test(trimmed)) return "Website addresses can't contain spaces.";
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return "Only http:// and https:// websites can be analyzed.";
  }
  let hostname: string;
  try {
    hostname = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`).hostname;
  } catch {
    return "That isn't a valid website address. Try something like example.com";
  }
  const labels = hostname.split(".");
  if (labels.length < 2) return `"${hostname}" is missing its ending, like .com or .org`;
  if (labels.some((l) => l === "")) return "The address has an empty part (two dots in a row, or a dot at the start or end).";
  const tld = labels[labels.length - 1];
  if (!TLD.test(tld) && !IPV4.test(hostname)) return `".${tld}" isn't a valid ending. Use one like .com, .org or .net`;
  return "That isn't a valid website address. Try something like example.com";
}
