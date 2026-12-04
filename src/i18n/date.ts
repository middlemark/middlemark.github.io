/** Dates read the same in every language: dd/mm/yyyy. Anything else is shown as given. */
export function formatDate(iso: string | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso ?? '');
}

/**
 * Reads a typed date, day first: "5/12/2026", "05.12.26", "5-12-2026". Two-digit years are
 * 20xx. Returns yyyy-mm-dd, or null when it isn't a real date.
 */
export function parseDate(text: string): string | null {
  const m = /^\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{2}|\d{4})\s*$/.exec(text);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Adds the slashes while digits are typed: "0512" → "05/12", "05122026" and "05/122026" →
 * "05/12/2026". Slashes the person typed are kept ("5/12/2026"); dots or dashes are left alone.
 */
export function maskDate(text: string): string {
  if (/[.-]/.test(text)) return text;
  const typed = text.split('/').map((p) => p.replace(/\D/g, ''));
  const out: string[] = [];
  typed.forEach((part, i) => {
    let p = part;
    // Only the part being typed is split; day and month take two digits each.
    if (i === typed.length - 1) while (out.length < 2 && p.length > 2) {
      out.push(p.slice(0, 2));
      p = p.slice(2);
    }
    out.push(p);
  });
  return out.slice(0, 3).map((p, i) => (i === 2 ? p.slice(0, 4) : p)).join('/');
}
