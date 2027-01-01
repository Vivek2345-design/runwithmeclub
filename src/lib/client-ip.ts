import { BlockList, isIP } from "node:net";

// Cloudflare's published ranges (https://www.cloudflare.com/ips-v4 and /ips-v6), checked 31 December 2026.
const CLOUDFLARE = [
  "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20",
  "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
  "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
];
// Addresses no visitor on the internet can connect from: a proxy inside the host, or local development.
const PRIVATE = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "127.0.0.0/8", "::1/128", "fc00::/7", "fe80::/10"];

function list(ranges: string[]) {
  const block = new BlockList();
  for (const range of ranges) {
    const [net, bits] = range.split("/");
    block.addSubnet(net, Number(bits), net.includes(":") ? "ipv6" : "ipv4");
  }
  return (ip: string) => {
    const version = isIP(ip);
    return version !== 0 && block.check(ip, version === 6 ? "ipv6" : "ipv4");
  };
}

const isCloudflare = list(CLOUDFLARE);
const isPrivate = list(PRIVATE);

/**
 * The visitor's address, used only to limit abuse.
 *
 * Railway's edge overwrites X-Real-IP with whoever connected to it. That is Cloudflare for normal traffic, and then
 * CF-Connecting-IP names the visitor. Anyone can also reach the edge directly and send that header themselves,
 * so it is believed only when the connection really came from Cloudflare. X-Forwarded-For's first entry is never
 * used: the visitor writes it.
 */
export function clientIpFrom(headers: { get(name: string): string | null }): string {
  const peer = (headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",").at(-1) ?? "").trim();
  const visitor = headers.get("cf-connecting-ip")?.trim();
  return (visitor && (isCloudflare(peer) || isPrivate(peer)) ? visitor : peer) || "unknown";
}
