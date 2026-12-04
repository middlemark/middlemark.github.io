import type { CragRecord } from '../domain/types';

/** Languages offered first when adding a crag name; any two- or three-letter code is accepted. */
export const NAME_LANGUAGES = ['he', 'en', 'ar', 'ru', 'fr', 'de', 'es', 'it', 'el'];

export const isLangCode = (s: string) => /^[a-z]{2,3}$/.test(s);

/** The language's own name in the reader's language, e.g. "English" or "אנגלית". */
export function languageName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The name to show: the crag's name in the reader's language when it has one. */
export function cragTitle(c: CragRecord, locale?: string): string {
  return (locale && c.names?.[locale]) || c.name;
}

/** Every name of the crag, the main one first, without repeats. */
export function allNames(c: CragRecord): string[] {
  const seen = new Set<string>();
  return [c.name, ...Object.values(c.names ?? {}), ...(c.aliases ?? [])].filter((n) => {
    const k = n.trim().toLocaleLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** The names besides the one shown, for a second line or a "·" suffix. */
export function otherNames(c: CragRecord, locale?: string): string[] {
  const title = cragTitle(c, locale).trim().toLocaleLowerCase();
  return allNames(c).filter((n) => n.trim().toLocaleLowerCase() !== title);
}

/**
 * Crags saved before names had languages kept one `altName`. A Latin name becomes the
 * English name; anything else becomes another name climbers use.
 */
export function upgradeNames(c: CragRecord & { altName?: string }): CragRecord {
  const { altName, ...rest } = c;
  const alt = altName?.trim();
  if (!alt) return rest;
  if (/^[\p{Script=Latin}\d\s\p{P}]+$/u.test(alt) && !rest.names?.en) return { ...rest, names: { ...rest.names, en: alt } };
  return { ...rest, aliases: [...(rest.aliases ?? []), alt] };
}
