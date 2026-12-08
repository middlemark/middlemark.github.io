import { safetyCard, safetyGaps, type SafetyGap } from '../export/safety';
import { useT, type Messages } from '../i18n';
import { formatDate } from '../i18n/date';
import { useTripView } from '../state/tripContext';
import { useSafetyActions } from './useSafetyActions';

/** Where each gap is filled in. */
const GAP_TARGET: Record<SafetyGap, string> = {
  startTime: '#trip-start-time',
  base: '#trip-location input',
  names: '#trip-party input',
};

/** Scroll to a field in plan mode, opening its panel, and focus it. */
function goTo(gap: SafetyGap) {
  let el = document.querySelector<HTMLInputElement>(GAP_TARGET[gap]);
  if (gap === 'names') {
    const inputs = [...document.querySelectorAll<HTMLInputElement>('#trip-party input[type=text], #trip-party input:not([type])')];
    el = inputs.find((i) => /^(Climber|מטפס\/ת) \d$/.test(i.value.trim()) || !i.value.trim()) ?? el;
  }
  if (!el) return;
  const details = el.closest('details');
  if (details && !details.open) details.open = true;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.focus({ preventScroll: true });
}

function Gaps({ gaps, link }: { gaps: SafetyGap[]; link: boolean }) {
  const S = useT().safety;
  if (!gaps.length) return <p className="safety-ready">✓ {S.ready}</p>;
  return (
    <p className="safety-gaps">
      {S.missing}{' '}
      {gaps.map((g, i) => (
        <span key={g}>
          {i > 0 && ' · '}
          {link ? (
            <button className="link-btn" onClick={() => goTo(g)}>
              {S.gaps[g]}
            </button>
          ) : (
            <b>{S.gaps[g]}</b>
          )}
        </span>
      ))}
    </p>
  );
}

/** "today at 07:40", or the day and time, in this device's time zone. */
function sentWhen(at: number, S: Messages['safety']): string {
  const d = new Date(at);
  const time = d.toTimeString().slice(0, 5);
  if (d.toDateString() === new Date().toDateString()) return S.today(time);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return S.onDay(formatDate(day), time);
}

/** "Sent today at 07:40", or that the card changed since and should go out again. */
function SentLine({ status }: { status: ReturnType<typeof useSafetyActions>['status'] }) {
  const S = useT().safety;
  if (!status) return <p className="safety-unsent">{S.notSent}</p>;
  const when = sentWhen(status.at, S);
  return status.stale ? (
    <p className="safety-stale">⚠ {S.changedSince(S.how[status.how], when)}</p>
  ) : (
    <p className="safety-sent">✓ {S.sentAt(S.how[status.how], when)}</p>
  );
}

/** The safety card in plan mode: a preview, what's missing, send and print. */
export function SafetyPanel() {
  const { trip, forecast } = useTripView();
  const m = useT();
  const S = m.safety;
  const { shareSafety, printSafety, status } = useSafetyActions();
  const card = safetyCard(trip, m, forecast.kind === 'done' ? forecast.day : undefined);
  const gaps = safetyGaps(trip);
  return (
    <details className="card safety-panel" open>
      <summary>
        <h2>🆘 {S.menu}</h2>
        {status && <span className={`safety-badge ${status.stale ? 'stale' : ''}`}>{status.stale ? S.badgeStale : S.badge[status.how]}</span>}
        <span className="safety-why">{S.why}</span>
      </summary>
      <div className="safety-body">
        <dl className="safety-preview">
          {card.rows
            .filter((r) => r.label !== S.baseMap)
            .map((r) => (
              <div key={r.label} className={r.strong ? 'strong' : ''}>
                <dt>{r.label}</dt>
                <dd>
                  <bdi>{r.value}</bdi>
                </dd>
              </div>
            ))}
        </dl>
        <p className="safety-numbers">☎ {card.emergency.join(' · ')}</p>
        <Gaps gaps={gaps} link />
        <SentLine status={status} />
        <div className="safety-actions">
          <button className="primary" onClick={shareSafety}>
            📤 {status && !status.stale ? S.sendAgain : S.sendShort}
          </button>
          <button onClick={printSafety}>🖨 {S.printShort}</button>
        </div>
      </div>
    </details>
  );
}

/** Pack mode: a reminder to send the card before leaving. */
export function SafetyReminder() {
  const { trip } = useTripView();
  const S = useT().safety;
  const { shareSafety, status } = useSafetyActions();
  const gaps = safetyGaps(trip);
  const done = status && !status.stale;
  return (
    <div className={`card safety-reminder ${done ? 'done' : ''}`}>
      <div>
        {done ? <b>🆘 {S.menu}</b> : <b>🆘 {S.reminder}</b>}
        {status ? <SentLine status={status} /> : <Gaps gaps={gaps} link={false} />}
      </div>
      <button className={done ? '' : 'primary'} onClick={shareSafety}>
        📤 {done ? S.sendAgain : S.sendShort}
      </button>
    </div>
  );
}
