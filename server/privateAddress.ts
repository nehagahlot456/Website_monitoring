import { BlockList, isIP } from "node:net";

// A list of address ranges that are NOT the public internet.
const privateRanges = new BlockList();

// IPv4 ranges
privateRanges.addSubnet("0.0.0.0", 8, "ipv4");       // "this network" (not a real destination)
privateRanges.addSubnet("10.0.0.0", 8, "ipv4");      // private networks (offices, companies)
privateRanges.addSubnet("100.64.0.0", 10, "ipv4");   // shared by internet providers
privateRanges.addSubnet("127.0.0.0", 8, "ipv4");     // this computer (localhost)
privateRanges.addSubnet("169.254.0.0", 16, "ipv4");  // local links, incl. the cloud secrets address 169.254.169.254
privateRanges.addSubnet("172.16.0.0", 12, "ipv4");   // private networks
privateRanges.addSubnet("192.168.0.0", 16, "ipv4");  // home and office Wi-Fi networks
privateRanges.addSubnet("224.0.0.0", 3, "ipv4");     // special and reserved addresses

// IPv6 ranges (the newer, longer address format)
privateRanges.addSubnet("::", 128, "ipv6");          // "no address"
privateRanges.addSubnet("::1", 128, "ipv6");         // this computer (localhost)
privateRanges.addSubnet("fc00::", 7, "ipv6");        // private networks
privateRanges.addSubnet("fe80::", 10, "ipv6");       // local links

/** True if this IP address is private (must not be tested), false if it's on the public internet. */
export function isPrivateAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return privateRanges.check(ip, "ipv4");
  if (version === 6) return privateRanges.check(ip, "ipv6");
  return true; // not a valid IP address at all, so treat it as unsafe
}
