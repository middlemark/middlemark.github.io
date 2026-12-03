import { download } from '../export/download';
import { tripSummary } from '../export/summary';
import { tripToFile } from '../persistence/storage';
import { useT } from '../i18n';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { Menu } from './Menu';

/** File-name-safe trip name; keeps Hebrew and other letters. */
const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'trip';

type Format = 'xlsx' | 'ods';
const MIME: Record<Format, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
};

export function ExportMenu() {
  const { trip, types } = useTripView();
  const { toast } = useUI();
  const m = useT();
  const E = m.export;

  const spreadsheet = async (format: Format) => {
    // Writers load on demand so they don't weigh down the app shell.
    const [{ buildTripWorkbook }, writer] = await Promise.all([
      import('../export/workbook'),
      format === 'xlsx' ? import('../export/xlsx').then((m) => m.writeXlsx) : import('../export/ods').then((m) => m.writeOds),
    ]);
    download(`${slug(trip.name)}.${format}`, writer(buildTripWorkbook(trip, types, m)), MIME[format]);
  };

  const summary = async () => {
    const text = tripSummary(trip, types, m);
    try {
      if (navigator.share) await navigator.share({ title: trip.name, text });
      else {
        await navigator.clipboard.writeText(text);
        toast(E.copied);
      }
    } catch {
      download(`${slug(trip.name)}.txt`, text, 'text/plain');
    }
  };

  return (
    <div className="split">
      <button className="primary" onClick={() => spreadsheet('xlsx')}>
        {E.main}
      </button>
      <Menu label={E.more} trigger="▾" triggerClass="primary caret" align="right">
        {(close) => (
          <>
            <span className="menu-label">{E.spreadsheet}</span>
            <button role="menuitem" onClick={() => (close(), spreadsheet('xlsx'))}>
              <b>{E.xlsx}</b>
              <small>{E.xlsxHint}</small>
            </button>
            <button role="menuitem" onClick={() => (close(), spreadsheet('ods'))}>
              <b>{E.ods}</b>
              <small>{E.odsHint}</small>
            </button>
            <span className="menu-label">{E.other}</span>
            <button role="menuitem" onClick={() => (close(), window.print())}>
              <b>{E.print}</b>
              <small>{E.printHint}</small>
            </button>
            <button role="menuitem" onClick={() => (close(), summary())}>
              <b>{E.summary}</b>
              <small>{E.summaryHint}</small>
            </button>
            <button role="menuitem" onClick={() => (close(), download(`${slug(trip.name)}.middlemark.json`, tripToFile(trip), 'application/json'))}>
              <b>{E.tripFile}</b>
              <small>{E.tripFileHint}</small>
            </button>
          </>
        )}
      </Menu>
    </div>
  );
}
