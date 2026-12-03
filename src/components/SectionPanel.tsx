import type { SectionId, SubDomain } from '../domain/types';
import { useT } from '../i18n';
import { counts, isReady } from '../engine/rules';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';
import { useUI } from '../state/uiContext';
import { GearMatrix } from './GearMatrix';

const DOMAINS: SubDomain[] = ['climbing', 'outdoor'];
const INDEX: Record<SectionId, number> = { sport: 1, multipitch: 2, shared: 3 };

export function SectionPanel({ section }: { section: SectionId }) {
  const { dispatch } = useStore();
  const { trip, analysis } = useTripView();
  const { filter } = useUI();
  const m = useT();
  const meta = m.sections[section];
  const enabled = trip.sections[section];

  const rows = analysis.rows.filter((r) => r.type.section === section && counts(r, analysis.totals));
  const done = rows.filter((r) => isReady(r.line, r.type)).length;
  const pct = rows.length ? Math.round((done / rows.length) * 100) : 100;
  const domains = DOMAINS.filter((d) => filter === 'all' || filter === d);

  return (
    <details className={`card section section-${section} ${enabled ? '' : 'disabled'}`} open={enabled}>
      <summary>
        <span className="section-index">{INDEX[section]}</span>
        <span className="section-title">
          {meta.title}
          <small>{meta.scope}</small>
        </span>
        {enabled && (
          <span className="section-progress" title={m.section.ready(done, rows.length)}>
            <span className="ring" style={{ ['--p' as string]: pct }} aria-hidden="true" />
            {done}/{rows.length}
          </span>
        )}
        <label className="switch" onClick={(e) => e.stopPropagation()}>
          <input type="checkbox" checked={enabled} onChange={(e) => dispatch({ type: 'trip/section', section, enabled: e.target.checked })} />
          <span className="switch-track" aria-hidden="true" />
          <span className="switch-label">{enabled ? m.section.inPlan : m.section.skipped}</span>
        </label>
      </summary>

      {enabled ? (
        <div className="section-body">
          {domains.map((d) => (
            <GearMatrix key={d} section={section} domain={d} />
          ))}
        </div>
      ) : (
        <p className="section-off">{m.section.off}</p>
      )}
    </details>
  );
}
