import { createContext, useContext } from 'react';
import type { ClimberId, ViewFilter } from '../domain/types';
import type { Me } from './me';

export type Mode = 'plan' | 'pack' | 'inventory';

export interface UIState {
  mode: Mode;
  setMode: (m: Mode) => void;
  filter: ViewFilter;
  setFilter: (f: ViewFilter) => void;
  /** Group whose detail drawer is open (Plan mode). */
  drawerGroup: string | null;
  openDrawer: (groupId: string | null) => void;
  /** Climber shown in Pack mode. */
  /** Climber shown in Pack mode; null when the user only plans and hasn't picked one. */
  packClimber: ClimberId | null;
  setPackClimber: (c: ClimberId) => void;
  /** Who the user is on the active trip (this device only); undefined until they say. */
  me: Me | undefined;
  setMe: (me: Me | undefined) => void;
  /** Ask who the user is on a trip; with `ifUnset`, only when they haven't said yet. */
  askWho: (tripId: string, ifUnset?: boolean) => void;
  openLocker: () => void;
  toast: (msg: string) => void;
}

export const UIContext = createContext<UIState | null>(null);

export function useUI(): UIState {
  const ctx = useContext(UIContext);
  if (!ctx) throw new Error('UIContext missing');
  return ctx;
}
