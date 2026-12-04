import { COMMUNITY } from '../config';
import { cragFileName } from '../crags/format';
import { downloadCrags, maintainerEmail, pullRequestLink, shareCrags } from '../crags/share';
import type { CragRecord } from '../domain/types';
import { useT } from '../i18n';
import { useUI } from '../state/uiContext';
import { Menu } from './Menu';

/**
 * "Share…" for crags: to friends (share sheet or file) or to the community list (email or
 * pull request). `getCrags` runs on click, so callers can save the crag first; `empty`
 * replaces the menu with a hint when there is nothing to share yet.
 */
export function CragShareMenu({ getCrags, empty, className = '' }: { getCrags: () => CragRecord[]; empty?: string; className?: string }) {
  const { toast } = useUI();
  const m = useT();
  const C = m.crags;

  /** Community submissions never include crags marked private. */
  const submittable = () => {
    const all = getCrags();
    const list = all.filter((c) => !c.private);
    if (!list.length) {
      toast(C.allPrivate);
      return null;
    }
    if (list.length < all.length) toast(C.privateLeftOut(all.length - list.length));
    return list;
  };

  const email = () => {
    const list = submittable();
    if (!list) return;
    const { href, attachNeeded } = maintainerEmail(list, { subject: C.emailSubject(list.length), intro: C.emailIntro, attach: C.emailAttach });
    if (attachNeeded) {
      downloadCrags(list);
      toast(C.attachToast(cragFileName(list)));
    }
    window.location.assign(href);
  };

  const pullRequest = () => {
    const list = submittable();
    const link = list && pullRequestLink(list);
    if (!list || !link) return;
    if (link.upload) {
      downloadCrags(list);
      toast(C.uploadToast);
    }
    window.open(link.href, '_blank', 'noopener');
  };

  const canSubmit = !!(COMMUNITY.maintainerEmail || COMMUNITY.repoUrl);

  return (
    <Menu label={C.share} trigger={C.share} triggerClass={`${className} ${empty ? 'muted' : ''}`} align="right">
      {(close) =>
        empty ? (
          <p className="menu-note">{empty}</p>
        ) : (
          <>
            <span className="menu-label">{C.friends}</span>
            <button
              role="menuitem"
              onClick={async () => {
                close();
                const list = getCrags();
                const r = await shareCrags(list, C.emailSubject(list.length));
                if (r !== 'cancelled') toast(r === 'shared' ? C.shared : C.downloaded);
              }}
            >
              <b>{C.sendFriends}</b>
              <small>{C.sendFriendsHint}</small>
            </button>
            <button role="menuitem" onClick={() => (close(), downloadCrags(getCrags()), toast(C.downloaded))}>
              <b>{C.download}</b>
              <small>{C.downloadHint}</small>
            </button>
            <span className="menu-label">{C.community}</span>
            {COMMUNITY.maintainerEmail && (
              <button role="menuitem" onClick={() => (close(), email())}>
                <b>{C.email}</b>
                <small>{C.emailHint}</small>
              </button>
            )}
            {COMMUNITY.repoUrl && (
              <button role="menuitem" onClick={() => (close(), pullRequest())}>
                <b>{C.pullRequest}</b>
                <small>{C.pullRequestHint}</small>
              </button>
            )}
            {!canSubmit && <p className="menu-note">{C.notSetUp}</p>}
          </>
        )
      }
    </Menu>
  );
}
