import { SafetyButton } from "./SafetyPanel";
import { uid } from "../engine/allocation";
import { WhoAmIChip } from "./WhoAmIDialog";
import { formatDate } from "../i18n/date";
import { useRef } from "react";
import { LOCALES, useI18n } from "../i18n";
import { tripFromFile } from "../persistence/storage";
import { useStore } from "../state/store";
import { useTripView } from "../state/tripContext";
import { useUI } from "../state/uiContext";
import { ExportMenu } from "./ExportMenu";
import { Menu } from "./Menu";
import { MiddlemarkLogo } from "./MiddlemarkLogo";

export function AppHeader() {
  const { state, dispatch } = useStore();
  const { trip } = useTripView();
  const { mode, setMode, openLocker, toast, askWho } = useUI();
  const { m, locale, setLocale } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const templates = state.library.templates ?? [];
  const H = m.header;

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const trip = tripFromFile(await file.text());
      // A trip shared before updates our copy (when agreed) instead of adding another.
      const mine = state.trips.find((t) => t.id === trip.id);
      if (
        mine &&
        !confirm(
          `${trip.name}\n\n${H.sharedUpdateIntro}\n${H.fileCancelSeparate}`,
        )
      ) {
        const id = uid("t_");
        dispatch({ type: "trip/import", trip, id });
        askWho(id, true);
      } else {
        dispatch({ type: "trip/receive", trip });
        askWho(trip.id, true);
      }
      toast(mine ? H.sharedUpdated : H.imported);
    } catch {
      // Unreadable JSON or a file from another app.
      toast(H.notATripFile);
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <header className="app-header">
      <div className="brand" title={m.app.name}>
        <MiddlemarkLogo />
        <span>{m.app.name}</span>
      </div>

      <div className="trip-switcher">
        <label className="sr-only" htmlFor="trip-select">
          {H.tripPlan}
        </label>
        <select
          id="trip-select"
          value={trip.id}
          onChange={(e) =>
            dispatch({ type: "trip/select", id: e.target.value })
          }
        >
          {state.trips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.date ? ` · ${formatDate(t.date)}` : ""}
            </option>
          ))}
        </select>
        <Menu label={H.tripActions} trigger="⋯">
          {(close) => (
            <>
              <button
                role="menuitem"
                onClick={() => (close(), dispatch({ type: "trip/new", m }))}
              >
                <b>{H.newTrip}</b>
              </button>
              {templates.length > 0 && (
                <span className="menu-label">{H.fromTemplate}</span>
              )}
              {templates.map((t) => (
                <div className="menu-row" key={t.id}>
                  <button
                    role="menuitem"
                    onClick={() => (
                      close(),
                      dispatch({ type: "trip/fromTemplate", id: t.id }),
                      toast(H.fromTemplateDone(t.name))
                    )}
                  >
                    <b>{t.name}</b>
                    <small>{H.templateHint}</small>
                  </button>
                  <button
                    className="icon"
                    aria-label={H.removeTemplate(t.name)}
                    title={H.removeTemplate(t.name)}
                    onClick={() =>
                      confirm(H.removeTemplateConfirm(t.name)) &&
                      dispatch({ type: "template/remove", id: t.id })
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                role="menuitem"
                onClick={() => {
                  close();
                  const name = prompt(H.saveTemplatePrompt, trip.name)?.trim();
                  if (!name) return;
                  if (
                    templates.some((t) => t.name === name) &&
                    !confirm(H.replaceTemplate(name))
                  )
                    return;
                  dispatch({ type: "template/save", name });
                  toast(H.templateSaved(name));
                }}
              >
                <b>{H.saveTemplate}</b>
                <small>{H.saveTemplateHint}</small>
              </button>
              <button
                role="menuitem"
                onClick={() => (
                  close(),
                  dispatch({ type: "trip/duplicate", m })
                )}
              >
                <b>{H.duplicateTrip}</b>
                <small>{H.duplicateTripHint}</small>
              </button>
              <button
                role="menuitem"
                onClick={() => (close(), fileRef.current?.click())}
              >
                <b>{H.importTrip}</b>
                <small>{H.importTripHint}</small>
              </button>
              <button
                role="menuitem"
                onClick={() => {
                  close();
                  if (confirm(H.resetConfirm))
                    dispatch({ type: "trip/resetChecks" });
                }}
              >
                <b>{H.resetChecks}</b>
                <small>{H.resetChecksHint}</small>
              </button>
              <button
                role="menuitem"
                className="danger-text"
                onClick={() => {
                  close();
                  if (confirm(H.deleteConfirm(trip.name)))
                    dispatch({ type: "trip/delete", locale });
                }}
              >
                <b>{H.deleteTrip}</b>
              </button>
            </>
          )}
        </Menu>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => onImport(e.target.files?.[0])}
        />
      </div>

      <div className="mode-row">
        <div
          className="mode-switch segmented"
          role="radiogroup"
          aria-label={H.mode}
        >
          <button
            role="radio"
            aria-checked={mode === "plan"}
            className={mode === "plan" ? "on" : ""}
            onClick={() => setMode("plan")}
          >
            {H.plan}
          </button>
          <button
            role="radio"
            aria-checked={mode === "pack"}
            className={mode === "pack" ? "on" : ""}
            onClick={() => setMode("pack")}
          >
            {H.pack}
          </button>
          <button
            role="radio"
            aria-checked={mode === "inventory"}
            className={mode === "inventory" ? "on" : ""}
            onClick={() => setMode("inventory")}
          >
            {H.inventory}
          </button>
        </div>
        <SafetyButton />
      </div>

      <div className="header-actions">
        <WhoAmIChip />
        <div
          className="segmented lang-switch"
          role="radiogroup"
          aria-label={m.app.language}
        >
          {LOCALES.map((l) => (
            <button
              key={l.id}
              role="radio"
              lang={l.id}
              aria-checked={locale === l.id}
              className={locale === l.id ? "on" : ""}
              onClick={() => setLocale(l.id)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <button onClick={openLocker}>{H.gearLocker}</button>
        <ExportMenu />
      </div>
    </header>
  );
}
