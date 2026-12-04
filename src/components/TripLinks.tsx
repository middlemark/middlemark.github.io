import { linkText, safeUrl, type TripLink } from '../domain/links';
import { useT } from '../i18n';
import { useStore } from '../state/store';
import { useTripView } from '../state/tripContext';

/** Web pages for the trip (topo, weather, permits), editable in place and opened in a new tab. */
export function TripLinks() {
  const { dispatch } = useStore();
  const { trip } = useTripView();
  const T = useT().trip;
  const links = trip.links ?? [];
  const save = (next: TripLink[]) => dispatch({ type: 'trip/meta', patch: { links: next } });
  const edit = (i: number, patch: Partial<TripLink>) => save(links.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <div className="field trip-links">
      <span>{T.links}</span>
      {links.map((link, i) => {
        const href = safeUrl(link.url);
        return (
          <div className="trip-link" key={i}>
            <input aria-label={T.linkLabel} placeholder={T.linkLabelPlaceholder} value={link.label ?? ''} onChange={(e) => edit(i, { label: e.target.value })} />
            <input
              aria-label={T.linkUrl}
              className={link.url.trim() && !href ? 'bad' : ''}
              dir="ltr"
              inputMode="url"
              placeholder="https://…"
              value={link.url}
              onChange={(e) => edit(i, { url: e.target.value })}
              // "example.com/topo" becomes a full address once typed.
              onBlur={(e) => {
                const full = safeUrl(e.currentTarget.value);
                if (full && full !== link.url) edit(i, { url: full });
              }}
            />
            {href ? (
              <a className="btn icon" href={href} target="_blank" rel="noopener noreferrer" title={href} aria-label={T.openLink(linkText(link))}>
                ↗
              </a>
            ) : (
              <span className="btn icon disabled" aria-hidden="true">
                ↗
              </span>
            )}
            <button className="icon" aria-label={T.removeLink(linkText(link) || String(i + 1))} onClick={() => save(links.filter((_, j) => j !== i))}>
              ×
            </button>
          </div>
        );
      })}
      {!links.length && <small className="trip-links-hint">{T.linksHint}</small>}
      <button className="add-btn" onClick={() => save([...links, { url: '', label: '' }])}>
        {T.addLink}
      </button>
    </div>
  );
}
