import { createContext, useContext } from 'react';
import { BUILTIN_BY_ID } from '../domain/catalog';
import type {
  ChecklistLine,
  Climber,
  ClimberId,
  EquipmentType,
  GearLockerItem,
  PartySize,
  SectionId,
  TripPlan,
} from '../domain/types';
import {
  createTrip,
  duplicateTrip,
  linesForType,
  migrateTrip,
  setPartySize,
  uid,
} from '../engine/allocation';
import type { AlertFix } from '../engine/rules';
import { MESSAGES, relocalizeTrip, type Locale, type Messages } from '../i18n';
import type { PersistedState } from '../persistence/storage';

export type State = PersistedState;

export type TripMeta = Partial<Pick<TripPlan, 'name' | 'date' | 'crag' | 'durationHours' | 'maxRappelM' | 'bolting'>>;

export type Action =
  | { type: 'trip/new'; m: Messages }
  | { type: 'trip/select'; id: string }
  | { type: 'trip/duplicate'; m: Messages }
  | { type: 'locale/apply'; locale: Locale }
  | { type: 'trip/delete'; locale: Locale }
  | { type: 'trip/import'; trip: TripPlan }
  | { type: 'trip/meta'; patch: TripMeta }
  | { type: 'trip/partySize'; size: PartySize }
  | { type: 'trip/section'; section: SectionId; enabled: boolean }
  | { type: 'climber/update'; id: ClimberId; patch: Partial<Omit<Climber, 'id'>> }
  | { type: 'line/update'; id: string; patch: Partial<Omit<ChecklistLine, 'id' | 'typeId'>> }
  | { type: 'line/remove'; id: string }
  | { type: 'group/remove'; groupId: string }
  | { type: 'group/duplicate'; groupId: string; newGroupId: string }
  | { type: 'line/add'; typeId: string; name: string; qty: number; notes?: string; attrs?: Record<string, string> }
  | { type: 'type/create'; equipmentType: EquipmentType; save: boolean; name: string; qty: number }
  | { type: 'type/remove'; id: string }
  | { type: 'type/libraryUpdate'; id: string; patch: Partial<Pick<EquipmentType, 'includeByDefault'>> }
  | { type: 'locker/save'; item: Omit<GearLockerItem, 'id'> }
  | { type: 'locker/update'; id: string; patch: Partial<Omit<GearLockerItem, 'id'>> }
  | { type: 'locker/remove'; id: string }
  | { type: 'alert/fix'; fix: AlertFix }
  | { type: 'trip/resetChecks' };

export function activeTrip(state: State): TripPlan | undefined {
  return state.trips.find((t) => t.id === state.activeTripId) ?? state.trips[0];
}

function updateTrip(state: State, fn: (t: TripPlan) => TripPlan): State {
  const current = activeTrip(state);
  if (!current) return state;
  const next = fn(current);
  if (next === current) return state;
  return {
    ...state,
    trips: state.trips.map((t) => (t.id === current.id ? { ...next, updatedAt: Date.now() } : t)),
  };
}

function findType(state: State, trip: TripPlan, id: string): EquipmentType | undefined {
  return (
    trip.customTypes.find((t) => t.id === id) ??
    state.library.customTypes.find((t) => t.id === id) ??
    undefined
  );
}

export function init(state: State, locale: Locale = 'en'): State {
  if (state.trips.length) return { ...state, trips: state.trips.map((t) => relocalizeTrip(migrateTrip(t), locale)) };
  const m = MESSAGES[locale];
  const trip = createTrip(state.library, m.defaults.firstTrip, m);
  return { ...state, trips: [trip], activeTripId: trip.id };
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'trip/new': {
      const trip = createTrip(state.library, undefined, action.m);
      return { ...state, trips: [...state.trips, trip], activeTripId: trip.id };
    }
    case 'locale/apply': {
      const trips = state.trips.map((t) => relocalizeTrip(t, action.locale));
      return trips.every((t, i) => t === state.trips[i]) ? state : { ...state, trips };
    }
    case 'trip/select':
      return { ...state, activeTripId: action.id };
    case 'trip/duplicate': {
      const current = activeTrip(state);
      if (!current) return state;
      const copy = duplicateTrip(current, action.m);
      return { ...state, trips: [...state.trips, copy], activeTripId: copy.id };
    }
    case 'trip/delete': {
      const current = activeTrip(state);
      if (!current) return state;
      const trips = state.trips.filter((t) => t.id !== current.id);
      return init({ ...state, trips, activeTripId: trips[0]?.id ?? null }, action.locale);
    }
    case 'trip/import': {
      const trip = { ...migrateTrip(action.trip), id: uid('t_'), updatedAt: Date.now() };
      return { ...state, trips: [...state.trips, trip], activeTripId: trip.id };
    }
    case 'trip/meta':
      return updateTrip(state, (t) => ({ ...t, ...action.patch }));
    case 'trip/partySize':
      return updateTrip(state, (t) => setPartySize(t, action.size));
    case 'trip/section':
      return updateTrip(state, (t) => ({ ...t, sections: { ...t.sections, [action.section]: action.enabled } }));
    case 'trip/resetChecks':
      return updateTrip(state, (t) => ({
        ...t,
        lines: t.lines.map((l) => ({ ...l, packed: false, verified: false })),
      }));
    case 'climber/update':
      return updateTrip(state, (t) => ({
        ...t,
        climbers: t.climbers.map((c) => (c.id === action.id ? { ...c, ...action.patch } : c)),
      }));
    case 'line/update':
      return updateTrip(state, (t) => ({
        ...t,
        lines: t.lines.map((l) => (l.id === action.id ? { ...l, ...action.patch } : l)),
      }));
    case 'line/remove':
      return updateTrip(state, (t) => ({ ...t, lines: t.lines.filter((l) => l.id !== action.id) }));
    case 'group/remove':
      return updateTrip(state, (t) => ({ ...t, lines: t.lines.filter((l) => l.groupId !== action.groupId) }));
    case 'group/duplicate':
      return updateTrip(state, (t) => {
        const source = t.lines.filter((l) => l.groupId === action.groupId);
        if (!source.length) return t;
        const copies = source.map((l) => ({
          ...l,
          id: uid('l_'),
          groupId: action.newGroupId,
          attrs: { ...l.attrs },
          packed: false,
          verified: false,
          carrier: null,
        }));
        // Insert right after the last row of the original group.
        const at = t.lines.findLastIndex((l) => l.groupId === action.groupId) + 1;
        return { ...t, lines: [...t.lines.slice(0, at), ...copies, ...t.lines.slice(at)] };
      });
    case 'line/add':
      return updateTrip(state, (t) => {
        const type = BUILTIN_BY_ID.get(action.typeId) ?? findType(state, t, action.typeId);
        if (!type) return t;
        const customTypes =
          type.builtin || t.customTypes.some((c) => c.id === type.id) ? t.customTypes : [...t.customTypes, type];
        const added = linesForType(type, { name: action.name, qty: action.qty, notes: action.notes, attrs: action.attrs });
        return { ...t, customTypes, lines: [...t.lines, ...added] };
      });
    case 'type/create': {
      const type = action.equipmentType;
      const next = updateTrip(state, (t) => ({
        ...t,
        customTypes: [...t.customTypes, type],
        lines: [...t.lines, ...linesForType(type, { name: action.name, qty: action.qty })],
      }));
      if (!action.save) return next;
      return { ...next, library: { ...next.library, customTypes: [...next.library.customTypes, type] } };
    }
    case 'type/remove':
      return {
        ...state,
        library: {
          items: state.library.items.filter((i) => i.typeId !== action.id),
          customTypes: state.library.customTypes.filter((t) => t.id !== action.id),
        },
      };
    case 'type/libraryUpdate':
      return {
        ...state,
        library: {
          ...state.library,
          customTypes: state.library.customTypes.map((t) => (t.id === action.id ? { ...t, ...action.patch } : t)),
        },
      };
    case 'locker/save': {
      const { item } = action;
      const existing = state.library.items.find(
        (i) => i.typeId === item.typeId && i.name.trim().toLowerCase() === item.name.trim().toLowerCase(),
      );
      const items = existing
        ? state.library.items.map((i) => (i === existing ? { ...i, ...item } : i))
        : [...state.library.items, { ...item, id: uid('g_') }];
      // Make sure custom types referenced by locker items persist across trips.
      const trip = activeTrip(state);
      const type = trip ? findType(state, trip, item.typeId) : undefined;
      const customTypes =
        type && !state.library.customTypes.some((t) => t.id === type.id)
          ? [...state.library.customTypes, type]
          : state.library.customTypes;
      return { ...state, library: { items, customTypes } };
    }
    case 'locker/update':
      return {
        ...state,
        library: {
          ...state.library,
          items: state.library.items.map((i) => (i.id === action.id ? { ...i, ...action.patch } : i)),
        },
      };
    case 'locker/remove':
      return {
        ...state,
        library: { ...state.library, items: state.library.items.filter((i) => i.id !== action.id) },
      };
    case 'alert/fix': {
      const { fix } = action;
      if (fix.kind === 'enableSection') return reducer(state, { type: 'trip/section', section: fix.section, enabled: true });
      return reducer(state, { type: 'line/update', id: fix.lineId, patch: { qty: fix.qty } });
    }
  }
}

export const StoreContext = createContext<{ state: State; dispatch: (a: Action) => void } | null>(null);

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('StoreContext missing');
  return ctx;
}
