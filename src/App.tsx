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
import { LocationPanel } from './components/LocationPanel';
import { SectionPanel } from './components/SectionPanel';
import { LineDrawer } from './components/LineDrawer';
import { BuildStamp } from './components/BuildStamp';
import { InventoryView } from './components/InventoryView';
import { PackView } from './components/PackView';
import { GearLocker, LockerDatalists } from './components/GearLocker';
import { PrintSheet } from './components/PrintSheet';
import { SafetySheet } from './components/SafetySheet';
import { SafetyPanel } from './components/SafetyPanel';
import { SharedTripDialog } from './components/SharedTripDialog';
import { WhoAmIDialog } from './components/WhoAmIDialog';
import { useTripForecast } from './weather/useForecast';
import { loadMe, saveMe, type Me } from './state/me';
import { I18nContext, loadLocale, MESSAGES, saveLocale, type Locale } from './i18n';

const SECTIONS: SectionId[] = ['sport', 'multipitch', 'shared'];

export default function App() {
  const [locale, setLocaleState] = useState<Locale>(loadLocale);
  const m = MESSAGES[locale];
  const [state, dispatch] = useReducer(reducer, undefined, () => init(loadState(), locale));
  const [mode, setMode] = useState<Mode>('plan');
  const [filter, setFilter] = useState<ViewFilter>('all');
  const [drawerGroup, openDrawer] = useState<string | null>(null);
  // The pack view's climber, chosen on one trip; otherwise it opens on the user's own list.
  const [packChoice, setPackChoice] = useState<{ tripId: string; id: ClimberId } | null>(null);
  const [meByTrip, setMeByTrip] = useState<Record<string, Me>>(loadMe);
  const [asking, setAsking] = useState<{ tripId: string; ifUnset: boolean } | null>(null);
  const [lockerOpen, setLockerOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  useEffect(() => saveState(state), [state]);

  // Direction and language of the whole document follow the locale.
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = m.dir;
  }, [locale, m.dir]);

  const setLocale = (next: Locale) => {
    saveLocale(next);
    setLocaleState(next);
    dispatch({ type: 'locale/apply', locale: next });
  };

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(''), 2200);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  const trip = activeTrip(state)!;
  const forecast = useTripForecast(trip);
  const view = useMemo<TripView>(() => {
    const types = typeIndex(trip, state.library);
    const analysis = analyze(trip, types, state.library.items, forecast.kind === 'done' ? forecast.day : undefined);
    const flagged = new Set(analysis.alerts.flatMap((a) => a.lineIds ?? []));
    return { trip, library: state.library, types, analysis, flagged, filter, forecast };
  }, [trip, state.library, filter, forecast]);

  // Close the drawer when its rows disappear (trip switch, removal).
  const drawerValid = drawerGroup !== null && trip.lines.some((l) => l.groupId === drawerGroup);
  const active = (id: string | undefined) => view.analysis.climbers.some((c) => c.id === id);
  const stored = meByTrip[trip.id];
  // A climber who left the party (3 → 2) is no one.
  const me = stored === 'none' || active(stored) ? stored : undefined;
  const setMe = (value: Me | undefined) =>
    setMeByTrip((all) => {
      const next = { ...all };
      if (value) next[trip.id] = value;
      else delete next[trip.id];
      saveMe(next);
      return next;
    });
  const chosen = packChoice?.tripId === trip.id && active(packChoice.id) ? packChoice.id : null;
  const packClimber: ClimberId | null = chosen ?? (me && me !== 'none' ? me : me === 'none' ? null : 'c1');
  const askingNow = asking?.tripId === trip.id && (!asking.ifUnset || stored === undefined);

  const ui: UIState = {
    mode,
    setMode,
    filter,
    setFilter,
    drawerGroup: drawerValid ? drawerGroup : null,
    openDrawer,
    packClimber,
    setPackClimber: (id) => setPackChoice({ tripId: trip.id, id }),
    me,
    setMe,
    askWho: (tripId, ifUnset = false) => setAsking({ tripId, ifUnset }),
    openLocker: () => setLockerOpen(true),
    toast: setToastMsg,
  };

  return (
    <I18nContext.Provider value={{ locale, m, setLocale }}>
    <StoreContext.Provider value={{ state, dispatch }}>
      <TripViewContext.Provider value={view}>
        <UIContext.Provider value={ui}>
          <div className={`app screen-only mode-${mode} ${ui.drawerGroup && mode === 'plan' ? 'drawer-open' : ''}`}>
            <div className="topbar">
              <AppHeader />
              {mode !== 'inventory' && <StatusStrip />}
            </div>
            <main>
              {mode === 'plan' ? (
                <>
                  <TripDetails />
                  <LocationPanel />
                  <SafetyPanel />
                  {SECTIONS.map((s) => (
                    <SectionPanel key={s} section={s} />
                  ))}
                </>
              ) : mode === 'pack' ? (
                <PackView />
              ) : (
                <InventoryView />
              )}
            </main>
            <footer className="app-footer">
              {m.app.footer(state.library.items.length)}
              <BuildStamp />
            </footer>
            {mode === 'plan' && ui.drawerGroup && <LineDrawer groupId={ui.drawerGroup} />}
          </div>
          {toastMsg && (
            <div className="toast screen-only" role="status">
              {toastMsg}
            </div>
          )}
          {lockerOpen && <GearLocker onClose={() => setLockerOpen(false)} />}
          <SharedTripDialog />
          {askingNow && <WhoAmIDialog onClose={() => setAsking(null)} />}
          <LockerDatalists />
          <PrintSheet />
          <SafetySheet />
        </UIContext.Provider>
      </TripViewContext.Provider>
    </StoreContext.Provider>
    </I18nContext.Provider>
  );
}
