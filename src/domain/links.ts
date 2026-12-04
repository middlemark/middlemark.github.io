/** A web page that belongs to a trip: a topo, the weather, a permit, the route's page. */
export interface TripLink {
  url: string;
  /** What it is, e.g. "Topo". The address is shown when empty. */
  label?: string;
}

/**
 * The address as a safe web link, or null. Only http(s) opens: trips arrive from other people,
 * and other schemes (javascript:, data:) could run code. "example.com/x" gets https:// added.
 */
export function safeUrl(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : /^[^\s/]+\.[^\s/]+/.test(t) ? `https://${t}` : null;
  if (!withScheme) return null;
  try {
    const u = new URL(withScheme);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

/** Short text for a link without a label: the site and path, without https:// and www. */
export function linkText(link: TripLink): string {
  if (link.label?.trim()) return link.label.trim();
  return link.url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
}
