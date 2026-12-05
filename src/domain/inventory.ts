import type { GearLockerItem } from './types';

/** Inspections older than this are due again. */
export const INSPECT_EVERY_DAYS = 365;
/** A retire-by date this close counts as soon. */
export const RETIRE_SOON_DAYS = 90;

const DAY = 86_400_000;
const time = (iso?: string) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? Date.parse(`${iso}T00:00:00Z`) : NaN);

export const todayIso = () => new Date().toISOString().slice(0, 10);

/** Whole years from the manufacture date (or purchase when unknown) to `on`. */
export function ageYears(item: GearLockerItem, on = todayIso()): number | null {
  const from = time(item.manufactured ?? item.purchased);
  const to = time(on);
  if (Number.isNaN(from) || Number.isNaN(to) || to < from) return null;
  return Math.floor((to - from) / (365.25 * DAY));
}

export type ItemFlag = 'retire' | 'retireSoon' | 'inspect';

/** What needs attention for an item on a date: retire it, retire it soon, inspect it. */
export function itemFlags(item: GearLockerItem, on = todayIso()): ItemFlag[] {
  const day = time(on);
  const flags: ItemFlag[] = [];
  const retire = time(item.retireBy);
  if (item.condition === 'retire' || (!Number.isNaN(retire) && retire <= day)) flags.push('retire');
  else if (!Number.isNaN(retire) && retire - day <= RETIRE_SOON_DAYS * DAY) flags.push('retireSoon');
  const inspected = time(item.inspected);
  if (!Number.isNaN(inspected) && day - inspected > INSPECT_EVERY_DAYS * DAY) flags.push('inspect');
  return flags;
}

/** The date a trip uses gear on: its date, or today when it has none (or it's past). */
export function gearDay(tripDate: string): string {
  const today = todayIso();
  return /^\d{4}-\d{2}-\d{2}$/.test(tripDate) && tripDate > today ? tripDate : today;
}
