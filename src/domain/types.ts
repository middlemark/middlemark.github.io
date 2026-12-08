// Core data model (conceptual entities from the architecture spec).

import type { TripLink } from './links';

export type SectionId = 'sport' | 'multipitch' | 'shared';
export type SubDomain = 'climbing' | 'outdoor' | 'food';
/** Gear groups inside each section, in display order. */
export const SUB_DOMAINS: SubDomain[] = ['climbing', 'outdoor', 'food'];
export type Allocation = 'perPerson' | 'shared';
export type Unit = 'count' | 'liters' | 'kcal';
export type Role = 'leader' | 'second';
export type BoltingStyle = 'bolted' | 'mixed' | 'trad';
export type PartySize = 2 | 3;
export type ViewFilter = 'all' | SubDomain;

/** Climber slot ids are fixed; party size decides which slots are active. */
export const CLIMBER_SLOTS = ['c1', 'c2', 'c3'] as const;
export type ClimberId = (typeof CLIMBER_SLOTS)[number];

/** A shared item is carried by one climber, split across the team, or not yet assigned. */
export type Carrier = ClimberId | 'split' | null;

/** Semantic role a type plays in the rule engine. */
export type TypeRole = 'rope' | 'tagLine' | 'anchorLocker';

export interface AttrField {
  key: string;
  label: string;
  unit?: string;
}

export interface DefaultVariant {
  name: string;
  qty: number;
  attrs?: Record<string, string>;
}

/** Equipment Type (taxonomy): *what kind* of gear an item is. */
export interface EquipmentType {
  id: string;
  label: string;
  section: SectionId;
  subDomain: SubDomain;
  allocation: Allocation;
  unit: Unit;
  defaultQty: number;
  hint?: string;
  /** Verification prompt shown as a checkbox on the row (e.g. "Heel loop intact"). */
  verify?: string;
  /** Safety-critical: an unverified row raises a pre-climb gate alert. */
  critical?: boolean;
  /** Conditional gear: not counted toward readiness unless a rule requires it. */
  conditional?: boolean;
  role?: TypeRole;
  attrs?: AttrField[];
  /** Seed rows created for a new trip; one empty row when absent. */
  defaults?: DefaultVariant[];
  builtin: boolean;
  /** Catalog version that introduced this built-in type (absent = 1). */
  since?: number;
  /** For saved custom types: add a row to every new trip. */
  includeByDefault?: boolean;
}

/** Climber Profile. Readiness % is derived, never stored. */
export interface Climber {
  id: ClimberId;
  name: string;
  role: Role;
}

/** Gear Locker Item: a specific, reusable piece of named gear. */
export interface GearLockerItem {
  id: string;
  typeId: string;
  name: string;
  notes: string;
  attrs: Record<string, string>;
  /** Owner's display name (climber names are per trip, so the locker keys by name). */
  owner: string;
  /** How many of this exact item, e.g. 12 quickdraws. Absent = 1. */
  count?: number;
  /** Weight of one, in grams (overrides the gear type's typical weight). */
  weightG?: number;
  size?: string;
  serial?: string;
  /** Dates as YYYY-MM-DD. */
  manufactured?: string;
  purchased?: string;
  /** Last inspection. */
  inspected?: string;
  /** The manufacturer's or owner's retire-by date. */
  retireBy?: string;
  condition?: GearCondition;
}

export type GearCondition = 'good' | 'worn' | 'retire';

/** Checklist Line Item: an active row inside a trip plan. */
export interface ChecklistLine {
  id: string;
  typeId: string;
  /** Owning climber for per-person rows; null for shared team rows. */
  climberId: ClimberId | null;
  name: string;
  notes: string;
  /** Quantity in the type's unit (count, liters or kcal). 0 = not bringing. */
  qty: number;
  attrs: Record<string, string>;
  packed: boolean;
  verified: boolean;
  carrier: Carrier;
  /** The inventory item this row is (gear locker id); local to this device, not shared. */
  itemId?: string;
  /**
   * Per-person rows: this climber uses a teammate's instead of bringing one. The teammate's row
   * covers it; this row isn't packed or counted. Absent when they bring their own.
   */
  borrowedFrom?: ClimberId;
  /** Rows replicated for each climber share a group id (one matrix row). Shared rows: own id. */
  groupId: string;
}

/** WGS84 coordinates in decimal degrees. */
export interface GeoPoint {
  lat: number;
  lng: number;
}

/** Where the trip happens: where the car is left, and where the climbing starts. */
export interface TripLocation {
  parking?: GeoPoint;
  base?: GeoPoint;
  /** Where the location came from, e.g. 'OpenBeta', 'OpenStreetMap', 'GPX'. */
  source?: string;
  /** The saved or community crag it was opened from; sharing the location updates that crag. */
  cragId?: string;
}

/**
 * A crag with its two key points. Saved crags live on this device; the same shape is
 * shared as a crag file with friends or submitted to the community list.
 */
export interface CragRecord {
  /** Stable id: an imported or submitted crag with the same id updates this one. */
  id: string;
  /** The main name, in the local language. */
  name: string;
  /** The name in other languages, by language code: { en: '…', ar: '…' }. */
  names?: Record<string, string>;
  /** Other names climbers use for it, in any language. */
  aliases?: string[];
  /** ISO 3166-1 alpha-2 code, e.g. 'IL'. Decides which community file it belongs to. */
  country?: string;
  parking?: GeoPoint;
  base?: GeoPoint;
  maxRappelM?: number;
  approachMin?: number;
  /** Access rules: reserves, seasonal closures, firing zones, permits. */
  access?: string;
  notes: string;
  /** Last date someone checked the points on site (YYYY-MM-DD). */
  verified?: string;
  source?: string;
  /** Kept on this device and friends' devices only; left out of community submissions. */
  private?: boolean;
  /** Last edit (ms since epoch); the newer copy wins when files are merged. */
  updatedAt?: number;
  /** Hidden from lists and search on this device. Never shared. */
  archived?: boolean;
}

export interface TripPlan {
  id: string;
  name: string;
  date: string;
  crag: string;
  location?: TripLocation;
  /** Web pages for the trip: topo, weather, permits. */
  links?: TripLink[];
  partySize: PartySize;
  durationHours: number;
  /** When the day starts at the crag, "HH:MM" (for the daylight check). */
  startTime?: string;
  maxRappelM: number;
  bolting: BoltingStyle;
  /** Always three slots; only the first `partySize` are active. */
  climbers: Climber[];
  /** Old: kit needs borrowed from outside the team. Dropped when a trip loads; borrowing is now between climbers (ChecklistLine.borrowedFrom). */
  kitBorrowed?: Partial<Record<ClimberId, string[]>>;
  sections: Record<SectionId, boolean>;
  lines: ChecklistLine[];
  /** Custom types used by this trip (copied in so the trip is self-contained). */
  customTypes: EquipmentType[];
  /** Built-in catalog version this trip has been seeded/migrated to. */
  catalogVersion?: number;
  createdAt: number;
  updatedAt: number;
}

/** Reusable, cross-trip data: the personal gear locker and custom taxonomy. */
export interface Library {
  items: GearLockerItem[];
  customTypes: EquipmentType[];
  /** Saved crags with their coordinates. */
  crags: CragRecord[];
  /** Trips saved as a starting point for new ones (this device only). */
  templates?: TripTemplate[];
}

/** A trip to start new ones from: gear, quantities, party, links; nothing packed or checked. */
export interface TripTemplate {
  id: string;
  name: string;
  trip: TripPlan;
  savedAt: number;
}

/** Input step per tracking unit. Display text lives in src/i18n. */
export const UNIT_META: Record<Unit, { step: number }> = {
  count: { step: 1 },
  liters: { step: 0.25 },
  kcal: { step: 50 },
};
