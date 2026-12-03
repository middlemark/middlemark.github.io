import { download } from '../export/download';
import { tripSummary } from '../export/summary';
import { tripToFile } from '../persistence/storage';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { Menu } from './Menu';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trip';

type Format = 'xlsx' | 'ods';
const MIME: Record<Format, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
};

export function ExportMenu() {
  const { trip, types } = useTripView();
  const { toast } = useUI();

  const spreadsheet = async (format: Format) => {
    // Writers load on demand so they don't weigh down the app shell.
    const [{ buildTripWorkbook }, writer] = await Promise.all([
      import('../export/workbook'),
      format === 'xlsx' ? import('../export/xlsx').then((m) => m.writeXlsx) : import('../export/ods').then((m) => m.writeOds),
    ]);
    download(`${slug(trip.name)}.${format}`, writer(buildTripWorkbook(trip, types)), MIME[format]);
  };

  const summary = async () => {
    const text = tripSummary(trip, types);
    try {
      if (navigator.share) await navigator.share({ title: trip.name, text });
      else {
        await navigator.clipboard.writeText(text);
        toast('Summary copied to clipboard');
      }
    } catch {
      download(`${slug(trip.name)}.txt`, text, 'text/plain');
    }
  };

  return (
    <div className="split">
      <button className="primary" onClick={() => spreadsheet('xlsx')}>
        Export .xlsx
      </button>
      <Menu label="More export options" trigger="▾" triggerClass="primary caret" align="right">
        {(close) => (
          <>
            <span className="menu-label">Spreadsheet</span>
            <button role="menuitem" onClick={() => (close(), spreadsheet('xlsx'))}>
              <b>Excel (.xlsx)</b>
              <small>Excel, Google Sheets, Numbers</small>
            </button>
            <button role="menuitem" onClick={() => (close(), spreadsheet('ods'))}>
              <b>OpenDocument (.ods)</b>
              <small>LibreOffice, OpenOffice</small>
            </button>
            <span className="menu-label">Other</span>
            <button role="menuitem" onClick={() => (close(), window.print())}>
              <b>Print / PDF crag sheet</b>
              <small>Compact checklist for paper</small>
            </button>
            <button role="menuitem" onClick={() => (close(), summary())}>
              <b>Text summary</b>
              <small>Share or copy for messaging apps</small>
            </button>
            <button role="menuitem" onClick={() => (close(), download(`${slug(trip.name)}.middlemark.json`, tripToFile(trip), 'application/json'))}>
              <b>Trip file (.json)</b>
              <small>Re-import on another device</small>
            </button>
          </>
        )}
      </Menu>
    </div>
  );
}
