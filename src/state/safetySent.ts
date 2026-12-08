import { useSyncExternalStore } from 'react';

/**
 * When each trip's safety card was last sent or printed, and what it said then.
 * Kept on this device only: it's the sender's own reminder, not part of the trip.
 */
export interface SafetySent {
  at: number;
  how: 'sent' | 'printed';
  /** safetyFingerprint() of the trip when sent, to tell when the card has changed since. */
  print: string;
}

const KEY = 'middlemark.safetySent';
let all: Record<string, SafetySent> = load();
const listeners = new Set<() => void>();

function load(): Record<string, SafetySent> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

export function markSafetySent(tripId: string, sent: SafetySent): void {
  all = { ...all, [tripId]: sent };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: it only lasts for this visit then.
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useSafetySent(tripId: string): SafetySent | undefined {
  return useSyncExternalStore(subscribe, () => all[tripId]);
}
