import { useEffect, useMemo, useReducer, useState } from 'react';
import type { ClimberId, SectionId, ViewFilter } from './domain/types';
import { typeIndex } from './engine/allocation';
import { analyze } from './engine/rules';
import { loadState, saveState } from './persistence/storage';
import { activeTrip, init, reducer, StoreContext } from './state/store';
import { TripViewContext, type TripView } from './state/tripContext';
import { UIContext, type Mode, type UIState } from './state/uiContext';
import { AppHeader } from './components/AppHeader';
import { StatusStrip } from './components/StatusStrip';
import { TripDetails } from './components/TripDetails';
import { SectionPanel } from './components/SectionPanel';
import { LineDrawer } from './components/LineDrawer';
import { PackView } from './components/PackView';
import { GearLocker, LockerDatalists } from './components/GearLocker';
import { PrintSheet } from './components/PrintSheet';

const SECTIONS: SectionId[] = ['sport', 'multipitch', 'shared'];

export default function App() {
  const [state, dispatch] = useReducer(reducer, undefined, () => init(loadState()));
  const [mode, setMode] = useState<Mode>('plan');
  const [filter, setFilter] = useState<ViewFilter>('all');
  const [drawerGroup, openDrawer] = useState<string | null>(null);
  const [packClimber, setPackClimber] = useState<ClimberId>('c1');
  const [lockerOpen, setLockerOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  useEffect(() => saveState(state), [state]);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(''), 2200);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  const trip = activeTrip(state)!;
  const view = useMemo<TripView>(() => {
    const types = typeIndex(trip, state.library);
    const analysis = analyze(trip, types);
    const flagged = new Set(analysis.alerts.flatMap((a) => a.lineIds ?? []));
    return { trip, library: state.library, types, analysis, flagged, filter };
  }, [trip, state.library, filter]);

  // Close the drawer when its rows disappear (trip switch, removal).
  const drawerValid = drawerGroup !== null && trip.lines.some((l) => l.groupId === drawerGroup);
  const ui: UIState = {
    mode,
    setMode,
    filter,
    setFilter,
    drawerGroup: drawerValid ? drawerGroup : null,
    openDrawer,
    packClimber: view.analysis.climbers.some((c) => c.id === packClimber) ? packClimber : 'c1',
    setPackClimber,
    openLocker: () => setLockerOpen(true),
    toast: setToastMsg,
  };

  return (
    <StoreContext.Provider value={{ state, dispatch }}>
      <TripViewContext.Provider value={view}>
        <UIContext.Provider value={ui}>
          <div className={`app screen-only mode-${mode} ${ui.drawerGroup && mode === 'plan' ? 'drawer-open' : ''}`}>
            <div className="topbar">
              <AppHeader />
              <StatusStrip />
            </div>
            <main>
              {mode === 'plan' ? (
                <>
                  <TripDetails />
                  {SECTIONS.map((s) => (
                    <SectionPanel key={s} section={s} />
                  ))}
                </>
              ) : (
                <PackView />
              )}
            </main>
            <footer className="app-footer">
              Saved on this device · works offline · {state.library.items.length} items in your gear locker
            </footer>
            {mode === 'plan' && ui.drawerGroup && <LineDrawer groupId={ui.drawerGroup} />}
          </div>
          {toastMsg && (
            <div className="toast screen-only" role="status">
              {toastMsg}
            </div>
          )}
          {lockerOpen && <GearLocker onClose={() => setLockerOpen(false)} />}
          <LockerDatalists />
          <PrintSheet />
        </UIContext.Provider>
      </TripViewContext.Provider>
    </StoreContext.Provider>
  );
}
