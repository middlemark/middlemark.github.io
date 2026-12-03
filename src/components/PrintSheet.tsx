import { SECTION_META, SUBDOMAIN_META, type SectionId, type SubDomain } from '../domain/types';
import { attrText, carrierText, formatQty } from '../export/summary';
import { useTripView } from '../state/tripContext';

const SECTIONS: SectionId[] = ['sport', 'multipitch', 'shared'];
const DOMAINS: SubDomain[] = ['climbing', 'outdoor'];

/** Print-only, crag-ready checklist. Respects the current view filter. */
export function PrintSheet() {
  const { trip, analysis, filter } = useTripView();
  const { rows, totals, alerts, climbers, readiness } = analysis;
  const domains = DOMAINS.filter((d) => filter === 'all' || filter === d);

  return (
    <article className="print-sheet print-only">
      <header>
        <h1>{trip.name}</h1>
        <p>
          {[trip.crag, trip.date, `${trip.durationHours} h`, trip.bolting, trip.maxRappelM ? `max rappel ${trip.maxRappelM} m` : '']
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p>
          Team: {climbers.map((c) => `${c.name} (${c.role})`).join(', ')} · Water {totals.waterL}/{totals.waterRequiredL} L · Food{' '}
          {totals.kcal} kcal · Ready {readiness.overall}%
          {filter !== 'all' && ` · ${filter} gear only`}
        </p>
      </header>

      {alerts.length > 0 && (
        <ul className="print-alerts">
          {alerts.map((a) => (
            <li key={a.id}>
              <b>{a.level === 'danger' ? '‼' : a.level === 'warning' ? '!' : 'i'} {a.title}</b> — {a.detail}
            </li>
          ))}
        </ul>
      )}

      {SECTIONS.filter((s) => trip.sections[s]).map((s) => (
        <section key={s}>
          <h2>{SECTION_META[s].title}</h2>
          {domains.map((d) => {
            const panel = rows.filter((r) => r.type.section === s && r.type.subDomain === d && r.line.qty > 0);
            if (!panel.length) return null;
            const groups: { title: string; items: typeof panel }[] = [];
            const team = panel.filter((r) => !r.line.climberId);
            if (team.length) groups.push({ title: s === 'shared' ? 'Team' : 'Team items', items: team });
            for (const c of climbers) {
              const mine = panel.filter((r) => r.line.climberId === c.id);
              if (mine.length) groups.push({ title: c.name, items: mine });
            }
            return (
              <div key={d} className="print-panel">
                <h3>{SUBDOMAIN_META[d]}</h3>
                <div className="print-groups">
                  {groups.map((g) => (
                    <table key={g.title}>
                      <thead>
                        <tr>
                          <th colSpan={4}>{g.title}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.items.map(({ line, type }) => (
                          <tr key={line.id}>
                            <td className="cb">{line.packed ? '☑' : '☐'}</td>
                            <td className="q">{formatQty(line, type)}</td>
                            <td>
                              {type.label}
                              {line.name && <b> — {line.name}</b>}
                              {(attrText(line, type) || line.notes) && (
                                <small> {[attrText(line, type), line.notes].filter(Boolean).join(' · ')}</small>
                              )}
                              {type.verify && (
                                <small className="v">
                                  {line.verified ? '☑' : '☐'} {type.verify}
                                </small>
                              )}
                            </td>
                            <td className="who">{!line.climberId && carrierText(trip, line)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      ))}
      <footer>Plan last edited {new Date(trip.updatedAt).toLocaleString()} · Middlemark</footer>
    </article>
  );
}
