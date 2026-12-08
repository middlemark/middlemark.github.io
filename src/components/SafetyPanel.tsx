import { safetyCard, safetyGaps, type SafetyGap } from '../export/safety';
import { useT } from '../i18n';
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

/** The safety card in plan mode: a preview, what's missing, send and print. */
export function SafetyPanel() {
  const { trip, forecast } = useTripView();
  const m = useT();
  const S = m.safety;
  const { shareSafety, printSafety } = useSafetyActions();
  const card = safetyCard(trip, m, forecast.kind === 'done' ? forecast.day : undefined);
  const gaps = safetyGaps(trip);
  return (
    <details className="card safety-panel" open>
      <summary>
        <h2>🆘 {S.menu}</h2>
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
        <div className="safety-actions">
          <button className="primary" onClick={shareSafety}>
            📤 {S.sendShort}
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
  const { shareSafety } = useSafetyActions();
  const gaps = safetyGaps(trip);
  return (
    <div className="card safety-reminder">
      <div>
        <b>🆘 {S.reminder}</b>
        <Gaps gaps={gaps} link={false} />
      </div>
      <button className="primary" onClick={shareSafety}>
        📤 {S.sendShort}
      </button>
    </div>
  );
}
