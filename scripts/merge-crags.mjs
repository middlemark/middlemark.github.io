#!/usr/bin/env node
// Merge submitted crag files into the community list.
//
//   npm run crags:merge -- crags/some-submission.geojson [more files…] [--into il] [--keep] [--dry-run]
//
// Each crag goes to crags/<country>.geojson, e.g. IL → il.geojson. The country comes from the
// crag's coordinates (offline borders from @rapideditor/country-coder); --into <country> overrides
// it for every crag, and a crag outside any country's borders keeps its own "country" field.
// Merging matches crags by id, so a submission with an existing id updates that crag.
// Submitted files are deleted after a successful merge unless --keep is given.
// Uses the app's own reader, writer and merge rules (src/crags/format.ts) through Vite.
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { iso1A2Code } from '@rapideditor/country-coder';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cragDir = join(root, 'crags');

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const intoIdx = args.indexOf('--into');
const into = intoIdx >= 0 ? args[intoIdx + 1]?.toLowerCase().replace(/\.geojson$/, '') : undefined;
const files = args.filter((a, i) => !a.startsWith('--') && !(intoIdx >= 0 && i === intoIdx + 1));
const dryRun = flag('--dry-run');

if (!files.length) {
  console.error('Usage: npm run crags:merge -- <submission.geojson…> [--into il] [--keep] [--dry-run]');
  process.exit(1);
}
if (into !== undefined && !/^[a-z]{2}$/.test(into)) {
  console.error(`--into must be a two-letter country file name such as "il" (got "${into}")`);
  process.exit(1);
}

const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
let failed = false;
try {
  const { parseCragFile, cragsToFile, mergeCrags } = await server.ssrLoadModule('/src/crags/format.ts');
  const now = Date.now();

  /** country code (lower case) → crags submitted for that file */
  const byTarget = new Map();
  for (const file of files) {
    const path = resolve(file);
    const { crags, skipped } = parseCragFile(readFileSync(path, 'utf8'));
    if (skipped) console.warn(`! ${basename(path)}: skipped ${skipped} entries without a name or valid point`);
    for (const c of crags) {
      if (c.private) {
        console.error(`✗ ${basename(path)}: "${c.name}" is marked private; it can't go into the community list`);
        failed = true;
        continue;
      }
      const at = c.base ?? c.parking;
      const found = iso1A2Code([at.lng, at.lat]);
      const target = into ?? found?.toLowerCase() ?? c.country?.toLowerCase();
      if (found && c.country && found !== c.country && !into) console.warn(`! ${basename(path)}: "${c.name}" says ${c.country}, its coordinates are in ${found}; using ${found}`);
      if (!target) {
        console.error(`✗ ${basename(path)}: "${c.name}" is outside any country's borders and has no country. Add --into <country>, e.g. --into il`);
        failed = true;
        continue;
      }
      // "manual" only says points were placed by hand in the app; it isn't a source.
      const source = c.source === 'manual' ? undefined : c.source;
      byTarget.set(target, [...(byTarget.get(target) ?? []), { ...c, source, country: target.toUpperCase(), updatedAt: c.updatedAt ?? now }]);
    }
  }
  if (failed) throw new Error('nothing was written');

  for (const [target, incoming] of byTarget) {
    const targetPath = join(cragDir, `${target}.geojson`);
    const existing = existsSync(targetPath) ? parseCragFile(readFileSync(targetPath, 'utf8')).crags : [];
    const r = mergeCrags(existing, incoming);
    const summary = [r.added && `${r.added} added`, r.updated && `${r.updated} updated`, r.unchanged && `${r.unchanged} unchanged`, r.kept && `${r.kept} kept (existing is newer)`]
      .filter(Boolean)
      .join(', ');
    console.log(`${dryRun ? '(dry run) ' : ''}crags/${target}.geojson: ${summary}`);
    for (const c of incoming) console.log(`  · ${c.name}${[...Object.values(c.names ?? {}), ...(c.aliases ?? [])].map((n) => ` / ${n}`).join('')} (${c.id})`);
    if (!dryRun) writeFileSync(targetPath, cragsToFile(r.crags));
  }

  if (!dryRun && !flag('--keep')) {
    for (const file of files) {
      const path = resolve(file);
      // Never delete a country file that was itself passed in.
      if (dirname(path) === cragDir && /^[a-z]{2}\.geojson$/.test(basename(path)) && byTarget.has(basename(path, '.geojson'))) continue;
      unlinkSync(path);
      console.log(`removed ${file}`);
    }
  }
} catch (err) {
  if (!failed) console.error(err);
  failed = true;
} finally {
  await server.close();
}
process.exit(failed ? 1 : 0);
