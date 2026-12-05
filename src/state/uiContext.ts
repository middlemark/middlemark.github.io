import { createContext, useContext } from 'react';
import type { ClimberId, ViewFilter } from '../domain/types';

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
  packClimber: ClimberId;
  setPackClimber: (c: ClimberId) => void;
  openLocker: () => void;
  toast: (msg: string) => void;
}

export const UIContext = createContext<UIState | null>(null);

export function useUI(): UIState {
  const ctx = useContext(UIContext);
  if (!ctx) throw new Error('UIContext missing');
  return ctx;
}
