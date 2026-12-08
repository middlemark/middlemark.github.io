import { safetyCard } from '../export/safety';
import { useT } from '../i18n';
import { useTripView } from '../state/tripContext';

/** Printed instead of the checklist when the safety card is printed (body.print-safety). */
export function SafetySheet() {
  const { trip, forecast } = useTripView();
  const m = useT();
  const card = safetyCard(trip, m, forecast.kind === 'done' ? forecast.day : undefined);
  return (
    <article className="safety-sheet print-only">
      <h1>🆘 {card.title}</h1>
      <table>
        <tbody>
          {card.rows.map((r) => (
            <tr key={r.label}>
              <th>{r.label}</th>
              <td className={r.strong ? 'strong' : ''}>
                <bdi>{r.value}</bdi>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>☎ {m.safety.emergency}</h2>
      <ul>
        {card.emergency.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      <p className="safety-advice">{card.advice}</p>
    </article>
  );
}
