import type { EquipmentType } from './types';

type Def = Omit<EquipmentType, 'builtin'>;

const ROPE_ATTRS = [
  { key: 'lengthM', label: 'Length', unit: 'm' },
  { key: 'diameterMm', label: 'Diameter', unit: 'mm' },
];

const defs: Def[] = [
  // ── 1. Sport Climbing · Climbing ───────────────────────────────
  { id: 'helmet', label: 'Helmet', section: 'sport', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1 },
  { id: 'harness', label: 'Harness', section: 'sport', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1, verify: 'Webbing & belay loop inspected' },
  { id: 'shoes', label: 'Climbing Shoes', section: 'sport', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1 },
  { id: 'chalk', label: 'Chalk Bag & Chalk', section: 'sport', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1 },

  { id: 'belay-device', label: 'Belay Device', section: 'sport', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1, hint: 'e.g. assisted-braking device', since: 2 },
  { id: 'sport-lockers', label: 'Locking Carabiners', section: 'sport', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1, since: 2, defaults: [{ name: 'HMS belay locker', qty: 1 }, { name: 'Cleaning / anchor locker', qty: 1 }] },
  { id: 'cleaning-tether', label: 'Cleaning Tether / Sling', section: 'sport', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1, since: 2 },

  // ── 1. Sport Climbing · Climbing (team items) ──────────────────
  { id: 'rope', label: 'Dynamic Single Rope', section: 'sport', subDomain: 'climbing', allocation: 'shared', unit: 'count', defaultQty: 1, role: 'rope', attrs: ROPE_ATTRS, verify: 'Middle mark checked & end knotted', critical: true, defaults: [{ name: '', qty: 1, attrs: { lengthM: '60', diameterMm: '' } }] },
  { id: 'quickdraws', label: 'Quickdraws', section: 'sport', subDomain: 'climbing', allocation: 'shared', unit: 'count', defaultQty: 1, hint: 'One row per length / style', defaults: [{ name: '12cm sport draws', qty: 12 }, { name: 'Extendable alpine draws', qty: 4 }] },

  // ── 1. Sport Climbing · General Outdoor ────────────────────────
  { id: 'approach-shoes', label: 'Approach Shoes', section: 'sport', subDomain: 'outdoor', allocation: 'perPerson', unit: 'count', defaultQty: 1, verify: 'Heel loop intact (clips to harness)' },
  { id: 'water', label: 'Personal Water', section: 'sport', subDomain: 'food', allocation: 'perPerson', unit: 'liters', defaultQty: 1.5, hint: 'Name = container (e.g. 1.5L bladder)' },
  { id: 'snacks', label: 'Snacks & Fuel', section: 'sport', subDomain: 'food', allocation: 'perPerson', unit: 'kcal', defaultQty: 600, hint: 'Name = items, qty = calories' },
  { id: 'sun-layers', label: 'Sun / Weather Layers', section: 'sport', subDomain: 'outdoor', allocation: 'perPerson', unit: 'count', defaultQty: 1 },
  // Not on new trips (no rows, so share links stay compatible): added when the forecast calls for them.
  { id: 'rain-jacket', label: 'Rain Jacket', section: 'sport', subDomain: 'outdoor', allocation: 'perPerson', unit: 'count', defaultQty: 1, defaults: [] },
  { id: 'warm-layer', label: 'Warm Layer', section: 'sport', subDomain: 'outdoor', allocation: 'perPerson', unit: 'count', defaultQty: 1, hint: 'Fleece or down jacket for belaying', defaults: [] },
  // Not on new trips either: added when a day runs into the dark.
  { id: 'day-headlamp', label: 'Headlamp', section: 'sport', subDomain: 'outdoor', allocation: 'perPerson', unit: 'count', defaultQty: 1, verify: 'Batteries charged', hint: 'For the walk out after dark', defaults: [] },

  // ── 2. Multipitch & Self-Rappel · Climbing ─────────────────────
  { id: 'guide-device', label: 'Guide-Mode Belay Device', section: 'multipitch', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1 },
    { id: 'pas', label: 'Dynamic Personal Anchor System', section: 'multipitch', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1 },
  { id: 'friction-hitch', label: 'Third-Hand Friction Hitch Loop', section: 'multipitch', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1, verify: 'Hitch tied & grab-tested on rope', critical: true },
  { id: 'slings', label: 'Slings', section: 'multipitch', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1, defaults: [{ name: '60cm sling', qty: 2 }, { name: '120cm sling', qty: 1 }] },
  { id: 'locking-biners', label: 'Multipitch Locking Carabiners', section: 'multipitch', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1, defaults: [{ name: 'HMS locker', qty: 2 }, { name: 'D-shape locker', qty: 1 }, { name: 'PAS locker', qty: 1 }, { name: 'Compact locker', qty: 1 }] },
  { id: 'wiregates', label: 'Non-Locking Wiregates', section: 'multipitch', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 2 },
  { id: 'belay-gloves', label: 'Belay Gloves', section: 'multipitch', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1 },
  { id: 'ascender', label: 'Emergency Ascender', section: 'multipitch', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1 },
  { id: 'nut-tool', label: 'Nut Tool', section: 'multipitch', subDomain: 'climbing', allocation: 'perPerson', unit: 'count', defaultQty: 1 },

  // ── 2. Multipitch & Self-Rappel · General Outdoor ──────────────
  { id: 'daypack', label: 'Multipitch Daypack (15–22L)', section: 'multipitch', subDomain: 'outdoor', allocation: 'perPerson', unit: 'count', defaultQty: 1 },
  { id: 'headlamp', label: 'Headlamp', section: 'multipitch', subDomain: 'outdoor', allocation: 'perPerson', unit: 'count', defaultQty: 1, verify: 'Batteries charged & lockout on', critical: true },
  { id: 'knife', label: 'Climbing Knife', section: 'multipitch', subDomain: 'outdoor', allocation: 'perPerson', unit: 'count', defaultQty: 1 },
  { id: 'whistle', label: 'Pealess Whistle', section: 'multipitch', subDomain: 'outdoor', allocation: 'perPerson', unit: 'count', defaultQty: 1 },
  { id: 'mp-water', label: 'Extra Multipitch Water', section: 'multipitch', subDomain: 'food', allocation: 'perPerson', unit: 'liters', defaultQty: 1, hint: 'Name = container' },
  { id: 'mp-snacks', label: 'Compact High-Calorie Snacks', section: 'multipitch', subDomain: 'food', allocation: 'perPerson', unit: 'kcal', defaultQty: 500 },
  { id: 'shell', label: 'Wind / Rain Shell', section: 'multipitch', subDomain: 'outdoor', allocation: 'perPerson', unit: 'count', defaultQty: 1 },

  // ── 3. Shared Equipment · Climbing ─────────────────────────────
  { id: 'cordalette', label: 'Anchor Cordalette / Long Sling', section: 'shared', subDomain: 'climbing', allocation: 'shared', unit: 'count', defaultQty: 1 },
  { id: 'masterpoint-lockers', label: 'HMS Masterpoint Lockers', section: 'shared', subDomain: 'climbing', allocation: 'shared', unit: 'count', defaultQty: 3, role: 'anchorLocker' },
  { id: 'quicklinks', label: 'Steel Bail Quicklinks', section: 'shared', subDomain: 'climbing', allocation: 'shared', unit: 'count', defaultQty: 2 },
  { id: 'tag-line', label: 'Tag Line', section: 'shared', subDomain: 'climbing', allocation: 'shared', unit: 'count', defaultQty: 1, role: 'tagLine', conditional: true, hint: 'Needed when a rappel exceeds half the rope', attrs: [{ key: 'lengthM', label: 'Length', unit: 'm' }] },

  // ── 3. Shared Equipment · General Outdoor ──────────────────────
  { id: 'rope-bag', label: 'Rope Bag / Tarp', section: 'shared', subDomain: 'outdoor', allocation: 'shared', unit: 'count', defaultQty: 1 },
  { id: 'stick-clip', label: 'Stick Clip', section: 'shared', subDomain: 'outdoor', allocation: 'shared', unit: 'count', defaultQty: 1, conditional: true },
  { id: 'first-aid', label: 'Compact First-Aid Kit', section: 'shared', subDomain: 'outdoor', allocation: 'shared', unit: 'count', defaultQty: 1 },
  { id: 'topo', label: 'Route Topo (offline + printed)', section: 'shared', subDomain: 'outdoor', allocation: 'shared', unit: 'count', defaultQty: 1, verify: 'Saved offline & printed copy packed' },
  { id: 'reserve-water', label: 'Shared Reserve Water', section: 'shared', subDomain: 'food', allocation: 'shared', unit: 'liters', defaultQty: 1 },
  { id: 'team-snacks', label: 'Team Snacks', section: 'shared', subDomain: 'food', allocation: 'shared', unit: 'kcal', defaultQty: 800 },
  { id: 'stove', label: 'Stove', section: 'shared', subDomain: 'food', allocation: 'shared', unit: 'count', defaultQty: 1, conditional: true, hint: 'With gas, a lighter and a pot', since: 3 },
  { id: 'coffee', label: 'Coffee', section: 'shared', subDomain: 'food', allocation: 'shared', unit: 'count', defaultQty: 1, conditional: true, hint: 'And cups', since: 3 },
];

export const BUILTIN_TYPES: EquipmentType[] = defs.map((d) => ({ ...d, builtin: true }));

export const BUILTIN_BY_ID: ReadonlyMap<string, EquipmentType> = new Map(
  BUILTIN_TYPES.map((t) => [t.id, t]),
);

/** Bump when built-in types are added; older trips get the new types' rows on load. */
export const CATALOG_VERSION = 3;
