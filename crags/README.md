# Community crag list

Every `*.geojson` file in this folder ships with Middlemark. Its crags show up in the
trip location search and in **Gear Locker → Crags**, and work offline.

Start: Israel (`il.geojson`). Other countries get their own file (`<country code>.geojson`).

## The file format

Crag files are [GeoJSON](https://geojson.org), so GitHub shows them on a map and any GIS
tool can open them. Each crag is one `Feature`:

```json
{
  "type": "FeatureCollection",
  "format": "middlemark-crags",
  "version": 1,
  "features": [
    {
      "type": "Feature",
      "id": "cr_3k9x2m1p7q",
      "geometry": { "type": "Point", "coordinates": [35.0, 32.0] },
      "properties": {
        "name": "קיר לדוגמה",
        "names": { "en": "Example Wall", "ar": "…" },
        "aliases": ["Other name climbers use"],
        "country": "IL",
        "parking": [35.001, 31.999],
        "maxRappelM": 30,
        "approachMin": 20,
        "access": "Nature reserve: entrance fee, closed on …",
        "notes": "Shade after 14:00",
        "verified": "2026-11-20",
        "source": "On-site GPS",
        "updatedAt": "2026-11-21T08:30:00.000Z"
      }
    }
  ]
}
```

- `geometry` is the **crag base**: the base of the climb or the rappel landing. It is the
  point given to rescue services, so it must be accurate. It may be `null` when only the
  parking is known.
- `properties.parking` is the parking / trailhead.
- `name` is the main name, in the local language. `names` holds the name in other languages
  by language code; `aliases` lists other names climbers use. All of them are searchable.
- The coordinates above are placeholders, not a real crag.
- Coordinates are `[longitude, latitude]` (GeoJSON order), WGS84, at most 6 decimals.
- `id` is stable. A file with the same `id` **updates** that crag; keep it when correcting
  an entry.
- `verified` is the last date someone checked the points on site (`YYYY-MM-DD`).
  Leave it out if the points were not checked on site.
- `access` is for restrictions: nature reserve rules, seasonal closures (nesting raptors),
  firing zones, permits.

You don't need to write this by hand: create or edit crags in the app
(**Gear Locker → Crags**) and use **Share… → Download crag file**.

## Contributing

1. In the app, create the crag or press **Suggest a correction** on a community crag.
2. Select it and choose one of:
   - **Open a pull request**: opens GitHub with the file ready to add to `crags/`.
   - **Email the maintainer**: opens your mail app with the crag in the message
     (larger submissions are downloaded so you can attach them).
   - **Download crag file**, then open a pull request or email it yourself.
3. A pull request is merged into the country file (e.g. `il.geojson`) automatically;
   an emailed file is merged by the maintainer.

Only submit points you or your friends recorded yourselves. Don't copy coordinates or
descriptions from guidebooks, 27 Crags, theCrag, Mountain Project or club websites;
they are copyrighted.

## Merging submissions

**Automatically:** when a pull request adds a crag file to this folder, the
`Crag submissions` GitHub Actions workflow (`.github/workflows/crags.yml`) merges it
inside the pull request:

- Each crag goes to `<country>.geojson`, the country found from its coordinates
  (offline borders from `@rapideditor/country-coder`, the ones the OpenStreetMap iD
  editor uses).
- The submitted file is removed.
- The crag tests check the result.
- The workflow comments a summary. Review its commit, then merge the pull request.

GitHub's built-in token can't push to a contributor's fork. For pull requests from
forks, add a `CRAGS_PUSH_TOKEN` repository secret that can push there. Without it,
the workflow still checks the submission and comments the command to run locally.

**By hand:**

```sh
npm run crags:merge -- crags/some-wall-2026-12-03.geojson --dry-run   # preview
npm run crags:merge -- crags/some-wall-2026-12-03.geojson             # merge
```

- `--into <country>` puts every crag in that country's file instead.
- Crags are matched by `id`: a known id updates the crag, a new id adds it.
- Private crags are refused.
- The submitted file is deleted after merging (`--keep` keeps it).

## Private crags

Crags never leave your device unless you share them. To share with friends only, use
**Share… → Send to friends**: the file goes directly to them (WhatsApp, Signal, email…)
and they import it with **Import crag file**. Crags marked **Private** are always left
out of community submissions.

## Checks

`npm test` validates every file in this folder: valid GeoJSON, a name and at least one
valid point per crag, and unique ids.
