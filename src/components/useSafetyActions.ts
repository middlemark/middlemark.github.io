import { download } from '../export/download';
import { safetyCard, safetyFingerprint, safetyText } from '../export/safety';
import { markSafetySent, useSafetySent } from '../state/safetySent';
import { useT } from '../i18n';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';

const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'trip';

/** Send the safety card as a message, or print it alone. */
export function useSafetyActions() {
  const { trip, forecast } = useTripView();
  const { toast } = useUI();
  const m = useT();
  const weather = forecast.kind === 'done' ? forecast.day : undefined;

  const sent = useSafetySent(trip.id);
  const print = safetyFingerprint(trip);
  const mark = (how: 'sent' | 'printed') => markSafetySent(trip.id, { at: Date.now(), how, print });

  const shareSafety = async () => {
    const text = safetyText(safetyCard(trip, m, weather), m);
    try {
      if (navigator.share) await navigator.share({ title: m.safety.title(trip.name), text });
      else {
        await navigator.clipboard.writeText(text);
        toast(m.export.copied);
      }
    } catch (err) {
      // Closing the share sheet sends nothing.
      if ((err as Error)?.name === 'AbortError') return;
      download(`${slug(trip.name)}-safety.txt`, text, 'text/plain');
    }
    mark('sent');
  };

  const printSafety = () => {
    document.body.classList.add('print-safety');
    window.addEventListener('afterprint', () => document.body.classList.remove('print-safety'), { once: true });
    window.print();
    mark('printed');
  };

  /** Sent or printed, and whether the card changed since. */
  const status = sent && { ...sent, stale: sent.print !== print };
  return { shareSafety, printSafety, status };
}
