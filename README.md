# Middlemark

A local-first climbing trip and gear planner. Plan the kit for a sport or multipitch outing at home, then tick it off at the crag, offline.

Named after the rope's middle mark, one of the safety checks it reminds you about.

## Features

- **Plan mode**: one line per item, with a tick cell per climber. Click an item to edit brand/model, specs and notes in a side drawer. Duplicate any item (a second rope, more draws) to give each copy its own details.
- **Pack mode**: one climber's list with big tap targets, the shared gear they carry, and one-tap "I'll carry it" for unassigned team gear.
- **Three sections**: Sport Climbing (base kit plus rope and draws), Multipitch & Self-Rappel, and Shared (anchor and rappel gear). Each is split into Climbing and General Outdoor equipment and can be skipped per trip.
- **Party of 2 or 3**: per-person rows scale with the party, and shared items get a carrier (a climber or "split load").
- **Safety and logistics alerts** (non-blocking):
  - rappel longer than half the rope without a ready tag line
  - water below 0.5 L per person per hour
  - extra anchor lockers for a party of three
  - unverified critical checks: rope middle mark, friction hitch, headlamp
  - shared items with no carrier
- **Gear Locker**: save named gear once and it autocompletes, with its specs, in every trip. You can also create custom equipment types.
- **Export**: Excel (.xlsx), OpenDocument (.ods), print/PDF crag sheet, text summary, and a .json trip file for sharing between devices.
- **Offline**: everything is stored in the browser (`localStorage`). A service worker caches the app after the first visit.

## Development

```bash
npm install
npm run dev       # dev server with hot reload
npm test          # unit tests (Vitest)
npm run lint      # oxlint
npm run build     # type-check + production build into dist/
npm run preview   # serve the production build
```

The production build is a static site (`dist/`). Any static host works, and the app uses relative paths, so it can also live under a sub-path.

## Code map

| Path | Role |
|---|---|
| `src/domain/` | Data model and the built-in equipment catalog |
| `src/engine/allocation.ts` | Trip creation, per-climber replication, party-size scaling, migrations |
| `src/engine/rules.ts` | Totals, readiness and safety/logistics alerts |
| `src/state/` | Reducer, actions and React contexts |
| `src/persistence/` | localStorage and trip-file import/export |
| `src/export/` | Spreadsheet writers (.xlsx, .ods), text summary, downloads |
| `src/components/` | UI: matrix, drawer, pack view, header, status strip |
