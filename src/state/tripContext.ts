import { createContext, useContext } from 'react';
import type { EquipmentType, Library, TripPlan, ViewFilter } from '../domain/types';
import type { analyze } from '../engine/rules';

export interface TripView {
  trip: TripPlan;
  library: Library;
  types: Map<string, EquipmentType>;
  analysis: ReturnType<typeof analyze>;
  /** Line ids referenced by current alerts, for row highlighting. */
  flagged: Set<string>;
  filter: ViewFilter;
}

export const TripViewContext = createContext<TripView | null>(null);

export function useTripView(): TripView {
  const ctx = useContext(TripViewContext);
  if (!ctx) throw new Error('TripViewContext missing');
  return ctx;
}
