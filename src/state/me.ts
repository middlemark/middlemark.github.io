import type { ClimberId } from '../domain/types';

/**
 * Who the user is on each trip: one of its climbers, or 'none' when they only plan it.
 * Kept on this device only and never shared: everyone who opens a shared trip is someone else.
 */
export type Me = ClimberId | 'none';

const KEY = 'middlemark.me';

export function loadMe(): Record<string, Me> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, Me>) : {};
  } catch {
    return {};
  }
}

export function saveMe(all: Record<string, Me>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: it only lasts for this visit then.
  }
}
