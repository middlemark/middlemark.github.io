/**
 * Manufacturer lifespan for climbing gear, from Petzl's published rule: plastic and textile
 * products last at most 10 years from manufacture; metal products have no set limit (since 2008).
 * Both need a thorough inspection at least every 12 months. A product's own instructions may say
 * less. https://www.petzl.com/INT/en/Sport/FAQ/what-is-the-lifetime-of-my-petzl-equipment
 */
export type Lifespan = { kind: 'textile'; years: number } | { kind: 'metal' };

const TEXTILE = ['helmet', 'harness', 'rope', 'quickdraws', 'cleaning-tether', 'pas', 'slings', 'friction-hitch', 'cordalette', 'tag-line'];
const METAL = ['belay-device', 'guide-device', 'sport-lockers', 'locking-biners', 'wiregates', 'masterpoint-lockers', 'quicklinks', 'ascender'];

/** The lifespan rule for a built-in gear type; undefined for gear it doesn't apply to. */
export function lifespanOf(typeId: string): Lifespan | undefined {
  if (TEXTILE.includes(typeId)) return { kind: 'textile', years: 10 };
  if (METAL.includes(typeId)) return { kind: 'metal' };
  return undefined;
}

/** The same calendar day `years` later (29 Feb becomes 28 Feb). */
export function addYears(iso: string, years: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y + years, m, 0)).getUTCDate();
  return `${y + years}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
