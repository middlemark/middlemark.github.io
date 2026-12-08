import { useT } from '../i18n';
import { formatDate } from '../i18n/date';

const REPO = 'https://github.com/middlemark/middlemark.github.io';

/** Which commit this copy of the app was built from, and when: to tell a deploy went out. */
export function BuildStamp() {
  const m = useT();
  const { commit, time } = __BUILD__;
  const at = new Date(time);
  const pad = (n: number) => String(n).padStart(2, '0');
  const when = `${formatDate(`${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`)} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
  const short = commit.slice(0, 7);
  return (
    <span className="build-stamp" dir="ltr" title={m.app.builtAt(when)}>
      {short ? (
        <a href={`${REPO}/commit/${commit}`} target="_blank" rel="noreferrer">
          {short}
        </a>
      ) : (
        'dev'
      )}{' '}
      · {when}
    </span>
  );
}
