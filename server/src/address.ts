/**
 * The key a rate limit counts an address by. An IPv4 address as it is. Of an IPv6 address only the first 64 bits: one
 * device or home network has that whole block to draw addresses from, so counting each address would limit nothing.
 * The key is given to Cloudflare's limiter and is neither stored nor logged by us.
 */
export function limitKey(request: Request): string {
  const address = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!address.includes(":")) return address;
  // An IPv4 address written as IPv6 ("::ffff:192.0.2.1") is that IPv4 address.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1]!;
  // "::" stands for as many groups of zeros as make eight.
  const [head = "", tail] = address.split("::");
  const groups = (part: string) => (part ? part.split(":") : []);
  const front = groups(head);
  const back = tail === undefined ? [] : groups(tail);
  const all = [...front, ...Array<string>(Math.max(0, 8 - front.length - back.length)).fill("0"), ...back];
  return all
    .slice(0, 4)
    .map((group) => (parseInt(group, 16) || 0).toString(16))
    .join(":");
}
