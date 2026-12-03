import type { CragRecord } from '../domain/types';
import { parseCragFile } from './format';

/**
 * The community crag list: every crags/*.geojson file in the repository, bundled with the
 * app at build time and loaded on first use. Contributions arrive as pull requests or by
 * email to the maintainer (see crags/README.md).
 */
const FILES = import.meta.glob<string>('../../crags/*.geojson', { query: '?raw', import: 'default' });

let cache: Promise<CragRecord[]> | undefined;

export function loadCommunityCrags(): Promise<CragRecord[]> {
  cache ??= Promise.all(
    Object.values(FILES).map((load) =>
      load()
        .then((text) => parseCragFile(text).crags)
        .catch(() => [] as CragRecord[]),
    ),
  ).then((lists) => lists.flat());
  return cache;
}
