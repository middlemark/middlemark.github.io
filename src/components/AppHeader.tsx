import { useRef } from 'react';
import { tripFromFile } from '../persistence/storage';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { ExportMenu } from './ExportMenu';
import { Menu } from './Menu';
import { MiddlemarkLogo } from './MiddlemarkLogo';

export function AppHeader() {
  const { state, dispatch } = useStore();
  const { trip } = useTripView();
  const { mode, setMode, openLocker, toast } = useUI();
  const fileRef = useRef<HTMLInputElement>(null);

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      dispatch({ type: 'trip/import', trip: tripFromFile(await file.text()) });
      toast('Trip imported');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Import failed');
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <header className="app-header">
      <div className="brand" title="Middlemark">
        <MiddlemarkLogo />
        <span>Middlemark</span>
      </div>

      <div className="trip-switcher">
        <label className="sr-only" htmlFor="trip-select">
          Trip plan
        </label>
        <select id="trip-select" value={trip.id} onChange={(e) => dispatch({ type: 'trip/select', id: e.target.value })}>
          {state.trips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.date ? ` · ${t.date}` : ''}
            </option>
          ))}
        </select>
        <Menu label="Trip actions" trigger="⋯">
          {(close) => (
            <>
              <button role="menuitem" onClick={() => (close(), dispatch({ type: 'trip/new' }))}>
                <b>New trip</b>
              </button>
              <button role="menuitem" onClick={() => (close(), dispatch({ type: 'trip/duplicate' }))}>
                <b>Duplicate trip</b>
                <small>Copies gear, clears checks</small>
              </button>
              <button role="menuitem" onClick={() => (close(), fileRef.current?.click())}>
                <b>Import trip file…</b>
                <small>.json exported from Middlemark</small>
              </button>
              <button
                role="menuitem"
                onClick={() => {
                  close();
                  if (confirm('Clear all packed and verified checks for this trip?')) dispatch({ type: 'trip/resetChecks' });
                }}
              >
                <b>Reset checks</b>
                <small>Un-tick everything for the next outing</small>
              </button>
              <button
                role="menuitem"
                className="danger-text"
                onClick={() => {
                  close();
                  if (confirm(`Delete "${trip.name}"? This cannot be undone.`)) dispatch({ type: 'trip/delete' });
                }}
              >
                <b>Delete trip</b>
              </button>
            </>
          )}
        </Menu>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => onImport(e.target.files?.[0])} />
      </div>

      <div className="mode-switch segmented" role="radiogroup" aria-label="Mode">
        <button role="radio" aria-checked={mode === 'plan'} className={mode === 'plan' ? 'on' : ''} onClick={() => setMode('plan')}>
          Plan
        </button>
        <button role="radio" aria-checked={mode === 'pack'} className={mode === 'pack' ? 'on' : ''} onClick={() => setMode('pack')}>
          Pack
        </button>
      </div>

      <div className="header-actions">
        <button onClick={openLocker}>Gear Locker</button>
        <ExportMenu />
      </div>
    </header>
  );
}
