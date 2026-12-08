import { upgradeNames } from '../crags/names';
import type { Library, TripPlan } from '../domain/types';

/**
 * Local-first persistence. Everything lives in this device's localStorage:
 * trip plans, the active trip, and the reusable library (gear locker + custom types).
 */

const KEYS = {
  trips: 'middlemark.trips.v1',
  active: 'middlemark.activeTrip.v1',
  library: 'middlemark.library.v1',
} as const;

/** Keys used before the app was renamed from "Ascent Plan"; read once as a fallback. */
const LEGACY_KEYS: Record<keyof typeof KEYS, string> = {
  trips: 'ascent.trips.v1',
  active: 'ascent.activeTrip.v1',
  library: 'ascent.library.v1',
};

export interface PersistedState {
  trips: TripPlan[];
  activeTripId: string | null;
  library: Library;
}

const EMPTY_LIBRARY: Library = { items: [], customTypes: [], crags: [] };

function read<T>(name: keyof typeof KEYS, fallback: T): T {
  try {
    const raw = localStorage.getItem(KEYS[name]) ?? localStorage.getItem(LEGACY_KEYS[name]);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function loadState(): PersistedState {
  const trips = read<TripPlan[]>('trips', []);
  const library = read<Library>('library', EMPTY_LIBRARY);
  return {
    trips: Array.isArray(trips) ? trips : [],
    activeTripId: read<string | null>('active', null),
    library: { items: library.items ?? [], customTypes: library.customTypes ?? [], crags: (library.crags ?? []).map(upgradeNames), templates: library.templates ?? [] },
  };
}

export function saveState(state: PersistedState): void {
  try {
    localStorage.setItem(KEYS.trips, JSON.stringify(state.trips));
    localStorage.setItem(KEYS.active, JSON.stringify(state.activeTripId));
    localStorage.setItem(KEYS.library, JSON.stringify(state.library));
  } catch (err) {
    console.warn('Could not save to local storage', err);
  }
}

// ── File interchange (share a trip with a partner) ───────────────

export interface TripFile {
  format: 'middlemark-trip';
  version: 1;
  trip: TripPlan;
}

export function tripToFile(trip: TripPlan): string {
  const file: TripFile = { format: 'middlemark-trip', version: 1, trip };
  return JSON.stringify(file, null, 2);
}

export function tripFromFile(text: string): TripPlan {
  const data = JSON.parse(text) as { format?: string; trip?: TripPlan };
  // 'ascent-plan-trip' = files exported before the rename.
  const known = data.format === 'middlemark-trip' || data.format === 'ascent-plan-trip';
  if (!known || !data.trip || !Array.isArray(data.trip.lines)) {
    throw new Error('Not a Middlemark trip file');
  }
  return data.trip;
}
