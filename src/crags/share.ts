import { COMMUNITY } from '../config';
import type { CragRecord } from '../domain/types';
import { download } from '../export/download';
import { cragFileName, cragsToFile } from './format';

const MIME = 'application/geo+json';
/** Many mail apps truncate or reject longer mailto: links. */
const MAX_MAILTO = 1800;
/** GitHub's "new file" page accepts prefilled content in the URL up to about this size. */
const MAX_GITHUB_URL = 7000;

export function downloadCrags(crags: CragRecord[]) {
  download(cragFileName(crags), cragsToFile(crags), MIME);
}

/**
 * Hands the crag file to the phone's share sheet (WhatsApp, Signal, email…), or downloads it
 * where sharing files isn't supported. Nothing passes through any server of ours.
 */
export async function shareCrags(crags: CragRecord[], title: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const name = cragFileName(crags);
  const file = new File([cragsToFile(crags)], name, { type: MIME });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (err) {
      if ((err as Error).name === 'AbortError') return 'cancelled';
    }
  }
  downloadCrags(crags);
  return 'downloaded';
}

/**
 * A mailto: link for sending crags to the maintainer. Small submissions go in the body;
 * larger ones need the downloaded file attached (mailto: can't attach files).
 */
export function maintainerEmail(crags: CragRecord[], text: { subject: string; intro: string; attach: (file: string) => string }) {
  const file = cragsToFile(crags);
  const inline = `${text.intro}\n\n${file}`;
  const body = inline.length <= MAX_MAILTO ? inline : `${text.intro}\n\n${text.attach(cragFileName(crags))}`;
  const href = `mailto:${encodeURIComponent(COMMUNITY.maintainerEmail)}?subject=${encodeURIComponent(text.subject)}&body=${encodeURIComponent(body)}`;
  return { href, attachNeeded: body !== inline };
}

/**
 * GitHub page that starts a pull request adding the crag file to crags/: prefilled when the
 * file fits in a URL, otherwise the upload page for the downloaded file.
 */
export function pullRequestLink(crags: CragRecord[]): { href: string; upload: boolean } | null {
  if (!COMMUNITY.repoUrl) return null;
  const repo = COMMUNITY.repoUrl.replace(/\/+$/, '');
  const params = new URLSearchParams({ filename: cragFileName(crags), value: cragsToFile(crags) });
  const prefilled = `${repo}/new/${COMMUNITY.branch}/crags?${params}`;
  if (prefilled.length <= MAX_GITHUB_URL) return { href: prefilled, upload: false };
  return { href: `${repo}/upload/${COMMUNITY.branch}/crags`, upload: true };
}
