import { safeUrl } from '../domain/links';
import { formatDate } from '../i18n/date';
import { SUB_DOMAINS, type SectionId } from '../domain/types';
import { attrText, carrierText, formatAlert, qtyText, typeText, useI18n } from '../i18n';
import { formatDms, formatPoint } from '../geo/parse';
import { useTripView } from '../state/tripContext';
import { weatherText } from '../export/weatherText';

const SECTIONS: SectionId[] = ['sport', 'multipitch', 'shared'];

/** Print-only, crag-ready checklist. Respects the current view filter. */
export function PrintSheet() {
  const { trip, types, analysis, filter, forecast } = useTripView();
  const { m } = useI18n();
  const weather = forecast.kind === 'done' ? weatherText(forecast.day, m) : undefined;
  const P = m.print;
  const links = (trip.links ?? []).flatMap((l) => {
    const href = safeUrl(l.url);
    return href ? [{ label: l.label?.trim(), href }] : [];
  });
  const { rows, totals, alerts, climbers, readiness } = analysis;
  const domains = SUB_DOMAINS.filter((d) => filter === 'all' || filter === d);

  return (
    <article className="print-sheet print-only">
      <header>
        <h1>{trip.name}</h1>
        <p>
          {[trip.crag, formatDate(trip.date), m.trip.hours(trip.durationHours), m.bolting[trip.bolting], trip.maxRappelM ? P.maxRappel(trip.maxRappelM) : '']
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p>
          {P.teamLine(climbers.map((c) => `${c.name} (${m.roles[c.role]})`).join(', '))} · {P.water} {totals.waterL}/{totals.waterRequiredL}{' '}
          {m.units.liters.short} · {P.food} {totals.kcal} {m.units.kcal.short} · {P.ready} {readiness.overall}%
          {filter !== 'all' && ` · ${P.filterOnly(m.status.filters[filter])}`}
        </p>
        {(trip.location?.parking || trip.location?.base) && (
          <p className="print-location">
            {trip.location.parking && (
              <span>
                {P.parking}: <bdi dir="ltr">{formatPoint(trip.location.parking)}</bdi>
              </span>
            )}
            {trip.location.base && (
              <span>
                <b>{P.rescue}:</b> <bdi dir="ltr">{formatDms(trip.location.base)} · {formatPoint(trip.location.base)}</bdi>
              </span>
            )}
          </p>
        )}
        {weather && (
          <p className="print-location">
            <span>
              🌦 {m.weather.title(formatDate(trip.date))}: {weather.line}
            </span>
            {weather.warnings.map((w) => (
              <b key={w}>⚠ {w}</b>
            ))}
          </p>
        )}
        {links.length > 0 && (
          <p className="print-location">
            {links.map(({ label, href }) => (
              <span key={href}>
                🔗 {label && `${label}: `}
                <bdi dir="ltr">{href}</bdi>
              </span>
            ))}
          </p>
        )}
      </header>

      {alerts.length > 0 && (
        <ul className="print-alerts">
          {alerts.map((a) => {
            const text = formatAlert(a, { m, trip, types });
            return (
              <li key={a.id}>
                <b>
                  {a.level === 'danger' ? '‼' : a.level === 'warning' ? '!' : 'i'} {text.title}
                </b>{' '}
                — {text.detail}
              </li>
            );
          })}
        </ul>
      )}

      {SECTIONS.filter((s) => trip.sections[s]).map((s) => (
        <section key={s}>
          <h2>{m.sections[s].title}</h2>
          {domains.map((d) => {
            const panel = rows.filter((r) => r.type.section === s && r.type.subDomain === d && r.line.qty > 0);
            if (!panel.length) return null;
            const groups: { title: string; items: typeof panel }[] = [];
            const team = panel.filter((r) => !r.line.climberId);
            if (team.length) groups.push({ title: s === 'shared' ? P.team : P.teamItems, items: team });
            for (const c of climbers) {
              const mine = panel.filter((r) => r.line.climberId === c.id);
              if (mine.length) groups.push({ title: c.name, items: mine });
            }
            return (
              <div key={d} className="print-panel">
                <h3>{m.domains[d]}</h3>
                <div className="print-groups">
                  {groups.map((g) => (
                    <table key={g.title}>
                      <thead>
                        <tr>
                          <th colSpan={4}>{g.title}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.items.map(({ line, type }) => {
                          const text = typeText(type, m);
                          const specs = [attrText(line, type, m), line.notes].filter(Boolean).join(' · ');
                          return (
                            <tr key={line.id}>
                              <td className="cb">{line.packed ? '☑' : '☐'}</td>
                              <td className="q">{qtyText(line.qty, type, m)}</td>
                              <td>
                                {text.label}
                                {line.name && <b> — {line.name}</b>}
                                {specs && <small> {specs}</small>}
                                {text.verify && (
                                  <small className="v">
                                    {line.verified ? '☑' : '☐'} {text.verify}
                                  </small>
                                )}
                              </td>
                              <td className="who">{!line.climberId && carrierText(trip, line, m)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      ))}
      <footer>{P.edited(new Date(trip.updatedAt).toLocaleString(m.numberLocale))}</footer>
    </article>
  );
}
