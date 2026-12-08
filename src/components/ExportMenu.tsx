import { formatDate } from '../i18n/date';
import { download } from '../export/download';
import { tripSummary } from '../export/summary';
import { safetyCard, safetyText } from '../export/safety';
import { tripToFile } from '../persistence/storage';
import { LONG_LINK, tripForSharing, tripLink } from '../share/link';
import { useI18n } from '../i18n';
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
  const { trip, types, library, forecast } = useTripView();
  const extras = { items: library.items, weather: forecast.kind === 'done' ? forecast.day : undefined };
  const { toast } = useUI();
  const { m, locale } = useI18n();
  const E = m.export;

  const spreadsheet = async (format: Format) => {
    // Writers load on demand so they don't weigh down the app shell.
    const [{ buildTripWorkbook }, writer] = await Promise.all([
      import('../export/workbook'),
      format === 'xlsx' ? import('../export/xlsx').then((m) => m.writeXlsx) : import('../export/ods').then((m) => m.writeOds),
    ]);
    download(`${slug(trip.name)}.${format}`, writer(buildTripWorkbook(trip, types, m, extras)), MIME[format]);
  };

  const summary = async () => {
    const text = tripSummary(trip, types, m, extras);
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

  /** Where we are and when we're back, as a message for someone staying home. */
  const shareSafety = async () => {
    const text = safetyText(safetyCard(trip, m, extras.weather), m);
    try {
      if (navigator.share) await navigator.share({ title: m.safety.title(trip.name), text });
      else {
        await navigator.clipboard.writeText(text);
        toast(E.copied);
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      download(`${slug(trip.name)}-safety.txt`, text, 'text/plain');
    }
  };

  /** Prints the safety card instead of the checklist. */
  const printSafety = () => {
    document.body.classList.add('print-safety');
    window.addEventListener('afterprint', () => document.body.classList.remove('print-safety'), { once: true });
    window.print();
  };

  /** The message above the link preview: trip name, date and crag. */
  const message = () => {
    return E.linkText(trip.name, formatDate(trip.date), trip.crag.trim());
  };

  /** The trip as a link, for Telegram, Signal, WhatsApp or email: the share sheet on phones, the clipboard elsewhere. */
  const shareLink = async () => {
    const url = tripLink(trip, library, locale);
    if (url.length > LONG_LINK) toast(E.longLink);
    try {
      if (navigator.share) await navigator.share({ title: trip.name, text: message(), url });
      else {
        await navigator.clipboard.writeText(url);
        toast(E.linkCopied);
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(url);
        toast(E.linkCopied);
      } catch {
        window.prompt(E.copyThisLink, url);
      }
    }
  };

  /** The complete trip as a file: always opens, whatever version made it. */
  const shareFile = async () => {
    const name = `${slug(trip.name)}.middlemark.json`;
    const text = tripToFile(tripForSharing(trip, library));
    const file = new File([text], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], title: trip.name });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
    }
    download(name, text, 'application/json');
  };

  const telegram = () => {
    const url = tripLink(trip, library, locale);
    const href = `https://t.me/share/url?${new URLSearchParams({ url, text: message() })}`;
    window.open(href, '_blank', 'noopener');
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
            <span className="menu-label">{E.share}</span>
            <button role="menuitem" onClick={() => (close(), shareLink())}>
              <b>{E.shareLink}</b>
              <small>{E.shareLinkHint}</small>
            </button>
            <button role="menuitem" onClick={() => (close(), telegram())}>
              <b>{E.telegram}</b>
              <small>{E.telegramHint}</small>
            </button>
            <span className="menu-label">{m.safety.menu}</span>
            <button role="menuitem" onClick={() => (close(), shareSafety())}>
              <b>{m.safety.send}</b>
              <small>{m.safety.menuHint}</small>
            </button>
            <button role="menuitem" onClick={() => (close(), printSafety())}>
              <b>{m.safety.print}</b>
              <small>{m.safety.printHint}</small>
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
            <button role="menuitem" onClick={() => (close(), shareFile())}>
              <b>{E.tripFile}</b>
              <small>{E.tripFileHint}</small>
            </button>
          </>
        )}
      </Menu>
    </div>
  );
}
