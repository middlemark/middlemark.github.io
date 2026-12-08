import { BUILTIN_BY_ID } from '../domain/catalog';
import type { EquipmentType, GearCondition, GearLockerItem, Library } from '../domain/types';
import { uid } from '../engine/allocation';

/**
 * Gear locker files: saved gear and the person's own gear types, to move to another device or
 * share with a partner. Crags are left out: they have their own files, and some are private.
 */
export const LOCKER_FORMAT = 'middlemark-locker';

export interface LockerFile {
  format: typeof LOCKER_FORMAT;
  version: 1;
  items: GearLockerItem[];
  customTypes: EquipmentType[];
}

export class LockerFileError extends Error {}

export function lockerToFile(library: Library): string {
  const file: LockerFile = { format: LOCKER_FORMAT, version: 1, items: library.items, customTypes: library.customTypes };
  return JSON.stringify(file, null, 2) + '\n';
}

export function lockerFileName(stamp = new Date()): string {
  return `gear-locker-${stamp.toISOString().slice(0, 10)}.middlemark-locker.json`;
}

const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const date = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const CONDITIONS: GearCondition[] = ['good', 'worn', 'retire'];

/** The optional inventory details, kept only when valid; absent ones stay absent. */
function details(i: Partial<GearLockerItem> | undefined): Partial<GearLockerItem> {
  const out: Partial<GearLockerItem> = {};
  const count = Number(i?.count);
  if (Number.isInteger(count) && count > 1 && count < 10_000) out.count = count;
  const weight = Number(i?.weightG);
  if (Number.isFinite(weight) && weight > 0 && weight < 100_000) out.weightG = Math.round(weight);
  if (str(i?.size, 40)) out.size = str(i?.size, 40);
  if (str(i?.serial, 80)) out.serial = str(i?.serial, 80);
  for (const k of ['manufactured', 'purchased', 'inspected', 'retireBy'] as const) if (date(i?.[k])) out[k] = date(i?.[k]);
  if (CONDITIONS.includes(i?.condition as GearCondition)) out.condition = i!.condition;
  return out;
}

function cleanAttrs(v: unknown): Record<string, string> {
  if (!v || typeof v !== 'object') return {};
  return Object.fromEntries(
    Object.entries(v as Record<string, unknown>)
      .filter(([, x]) => typeof x === 'string' || typeof x === 'number')
      .slice(0, 30)
      .map(([k, x]) => [k.slice(0, 40), String(x).slice(0, 200)]),
  );
}

/** Reads a locker file; rows without a type are skipped. Throws when it isn't one. */
export function parseLockerFile(text: string): { items: GearLockerItem[]; customTypes: EquipmentType[] } {
  let data: Partial<LockerFile>;
  try {
    data = JSON.parse(text);
  } catch {
    throw new LockerFileError('not json');
  }
  if (data?.format !== LOCKER_FORMAT || !Array.isArray(data.items)) throw new LockerFileError('not a locker file');
  const customTypes = (Array.isArray(data.customTypes) ? data.customTypes : [])
    .filter((t): t is EquipmentType => !!t && typeof t.id === 'string' && typeof t.label === 'string' && !BUILTIN_BY_ID.has(t.id))
    .slice(0, 500);
  const items = data.items
    .slice(0, 5000)
    .map((i) => ({
      id: str(i?.id, 80) || uid('g_'),
      typeId: str(i?.typeId, 80),
      name: str(i?.name, 200),
      notes: str(i?.notes, 2000),
      attrs: cleanAttrs(i?.attrs),
      owner: str(i?.owner, 120),
      ...details(i),
    }))
    .filter((i) => i.typeId && i.name);
  // An item whose type isn't in the file is kept: the receiver may have that type already.
  return { items, customTypes };
}

const sameItem = (a: GearLockerItem, b: GearLockerItem) =>
  a.typeId === b.typeId && a.name.trim().toLowerCase() === b.name.trim().toLowerCase() && a.owner.trim().toLowerCase() === b.owner.trim().toLowerCase();

const sameContent = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Merges a received locker into ours. An item matches by id, or by type, name and owner (so
 * the same piece of gear saved on two devices isn't doubled); a match takes the received
 * details. Gear types are added when missing; ours are kept when both have one.
 */
export function mergeLocker(library: Library, incoming: { items: GearLockerItem[]; customTypes: EquipmentType[] }) {
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  const items = [...library.items];
  for (const inc of incoming.items) {
    const at = items.findIndex((i) => i.id === inc.id || sameItem(i, inc));
    if (at < 0) {
      items.push(inc);
      added += 1;
    } else {
      const next = { ...inc, id: items[at].id };
      if (sameContent(next, items[at])) unchanged += 1;
      else {
        items[at] = next;
        updated += 1;
      }
    }
  }
  const have = new Set(library.customTypes.map((t) => t.id));
  const newTypes = incoming.customTypes.filter((t) => !have.has(t.id));
  return {
    library: { ...library, items, customTypes: [...library.customTypes, ...newTypes] },
    added,
    updated,
    unchanged,
    types: newTypes.length,
  };
}
