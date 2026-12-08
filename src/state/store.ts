import { createContext, useContext } from 'react';
import { BUILTIN_BY_ID } from '../domain/catalog';
import type {
  ChecklistLine,
  Climber,
  ClimberId,
  CragRecord,
  EquipmentType,
  GearLockerItem,
  Library,
  PartySize,
  SectionId,
  TripLocation,
  TripPlan,
} from '../domain/types';
import {
  createTrip,
  duplicateTrip,
  linesForType,
  migrateTrip,
  setPartySize,
  uid,
  templateFromTrip,
  tripFromTemplate,
} from '../engine/allocation';
import type { KitAdd } from '../engine/kit';
import type { AlertFix } from '../engine/rules';
import { MESSAGES, relocalizeTrip, type Locale, type Messages } from '../i18n';
import type { PersistedState } from '../persistence/storage';

export type State = PersistedState;

export type TripMeta = Partial<Pick<TripPlan, 'name' | 'date' | 'crag' | 'durationHours' | 'startTime' | 'maxRappelM' | 'bolting' | 'links'>>;

export type Action =
  | { type: 'trip/new'; m: Messages }
  | { type: 'template/save'; name: string }
  | { type: 'template/remove'; id: string }
  | { type: 'trip/fromTemplate'; id: string }
  | { type: 'trip/select'; id: string }
  | { type: 'trip/duplicate'; m: Messages }
  | { type: 'locale/apply'; locale: Locale }
  | { type: 'trip/delete'; locale: Locale }
  /** `id` lets the caller know the new trip's id (to ask who the user is on it). */
  | { type: 'trip/import'; trip: TripPlan; id?: string }
  /** A trip received from someone: replaces our copy with the same id, or is added under that id. */
  | { type: 'trip/receive'; trip: TripPlan }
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
  /** A new inventory item, even when one with the same name exists (two of the same rope). */
  | { type: 'inventory/add'; item: GearLockerItem }
  /** Saved gear and gear types after merging a received locker file. */
  | { type: 'locker/setGear'; items: Library['items']; customTypes: Library['customTypes'] }
  | { type: 'trip/location'; location: TripLocation | undefined }
  /** Fill the trip's crag name, coordinates and rappel length from a saved crag. */
  | { type: 'trip/useCrag'; crag: CragRecord }
  /** Save (or update, matched by name) a crag for reuse. */
  | { type: 'crag/save'; crag: Omit<CragRecord, 'id'> }
  /** Insert or replace a crag by id (the crag editor). */
  | { type: 'crag/put'; crag: CragRecord }
  /** Replace the saved list, e.g. after merging an imported crag file. */
  | { type: 'crag/setAll'; crags: CragRecord[] }
  | { type: 'crag/remove'; id: string }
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
    case 'template/save': {
      const current = activeTrip(state);
      if (!current) return state;
      const template = templateFromTrip(current, action.name);
      // Saving under an existing name replaces that template.
      const others = (state.library.templates ?? []).filter((t) => t.name !== action.name);
      return { ...state, library: { ...state.library, templates: [...others, template] } };
    }
    case 'template/remove':
      return { ...state, library: { ...state.library, templates: (state.library.templates ?? []).filter((t) => t.id !== action.id) } };
    case 'trip/fromTemplate': {
      const template = state.library.templates?.find((t) => t.id === action.id);
      if (!template) return state;
      const trip = tripFromTemplate(template);
      return { ...state, trips: [...state.trips, trip], activeTripId: trip.id };
    }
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
      const trip = { ...migrateTrip(action.trip), id: action.id ?? uid('t_'), updatedAt: Date.now() };
      return { ...state, trips: [...state.trips, trip], activeTripId: trip.id };
    }
    case 'trip/receive': {
      const trip = migrateTrip(action.trip);
      const exists = state.trips.some((t) => t.id === trip.id);
      const trips = exists ? state.trips.map((t) => (t.id === trip.id ? trip : t)) : [...state.trips, trip];
      return { ...state, trips, activeTripId: trip.id };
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
          ...state.library,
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
      return { ...state, library: { ...state.library, items, customTypes } };
    }
    case 'locker/update':
      return {
        ...state,
        library: {
          ...state.library,
          items: state.library.items.map((i) => (i.id === action.id ? { ...i, ...action.patch } : i)),
        },
      };
    case 'locker/setGear':
      return { ...state, library: { ...state.library, items: action.items, customTypes: action.customTypes } };
    case 'inventory/add':
      return { ...state, library: { ...state.library, items: [...state.library.items, action.item] } };
    case 'locker/remove':
      return {
        ...state,
        library: { ...state.library, items: state.library.items.filter((i) => i.id !== action.id) },
      };
    case 'trip/location':
      return updateTrip(state, (t) => ({ ...t, location: action.location }));
    case 'trip/useCrag': {
      const { crag } = action;
      return updateTrip(state, (t) => ({
        ...t,
        crag: crag.name,
        location: { parking: crag.parking, base: crag.base, source: crag.source, cragId: crag.id },
        maxRappelM: crag.maxRappelM ?? t.maxRappelM,
      }));
    }
    case 'crag/save': {
      const crag = { ...action.crag, name: action.crag.name.trim() };
      const key = crag.name.toLocaleLowerCase();
      const existing = state.library.crags.find((c) => c.name.trim().toLocaleLowerCase() === key);
      const crags = existing
        ? state.library.crags.map((c) => (c === existing ? { ...c, ...crag } : c))
        : [...state.library.crags, { ...crag, id: uid('cr_') }];
      return { ...state, library: { ...state.library, crags } };
    }
    case 'crag/put': {
      const exists = state.library.crags.some((c) => c.id === action.crag.id);
      const crags = exists ? state.library.crags.map((c) => (c.id === action.crag.id ? action.crag : c)) : [...state.library.crags, action.crag];
      return { ...state, library: { ...state.library, crags } };
    }
    case 'crag/setAll':
      return { ...state, library: { ...state.library, crags: action.crags } };
    case 'crag/remove':
      return { ...state, library: { ...state.library, crags: state.library.crags.filter((c) => c.id !== action.id) } };
    case 'alert/fix': {
      const { fix } = action;
      if (fix.kind === 'enableSection') return reducer(state, { type: 'trip/section', section: fix.section, enabled: true });
      if (fix.kind === 'kitAdd') return addKit(state, fix.add);
      return reducer(state, { type: 'line/update', id: fix.lineId, patch: { qty: fix.qty } });
    }
  }
}

/** Adds missing minimum kit: raises climbers' rows, or adds rows next to that gear's row. */
function addKit(state: State, add: KitAdd): State {
  let next = state;
  for (const section of add.sections) next = reducer(next, { type: 'trip/section', section, enabled: true });
  return updateTrip(next, (t) => {
    let lines = [...t.lines];
    for (const item of add.items) {
      if (item.lineId && lines.some((l) => l.id === item.lineId)) {
        lines = lines.map((l) => (l.id === item.lineId ? { ...l, qty: item.qty, borrowedFrom: item.borrowedFrom } : l));
        continue;
      }
      // Join a row of this gear that the climber isn't in yet, so it lines up with the others.
      const group = lines.find((l) => l.typeId === item.typeId && !lines.some((o) => o.groupId === l.groupId && o.climberId === item.climberId));
      const line: ChecklistLine = {
        id: uid('l_'),
        typeId: item.typeId,
        climberId: item.climberId,
        name: '',
        notes: '',
        qty: item.qty,
        attrs: {},
        packed: false,
        verified: false,
        carrier: null,
        groupId: group?.groupId ?? uid('g_'),
        ...(item.borrowedFrom ? { borrowedFrom: item.borrowedFrom } : {}),
      };
      const at = group ? lines.findLastIndex((l) => l.groupId === group.groupId) + 1 : lines.length;
      lines = [...lines.slice(0, at), line, ...lines.slice(at)];
    }
    return { ...t, lines };
  });
}

export const StoreContext = createContext<{ state: State; dispatch: (a: Action) => void } | null>(null);

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('StoreContext missing');
  return ctx;
}
