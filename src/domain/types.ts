// Core data model (conceptual entities from the architecture spec).

export type SectionId = 'sport' | 'multipitch' | 'shared';
export type SubDomain = 'climbing' | 'outdoor';
export type Allocation = 'perPerson' | 'shared';
export type Unit = 'count' | 'liters' | 'kcal';
export type Role = 'leader' | 'second';
export type BoltingStyle = 'bolted' | 'mixed' | 'trad';
export type PartySize = 2 | 3;
export type ViewFilter = 'all' | 'climbing' | 'outdoor';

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
}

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
  /** Rows replicated for each climber share a group id (one matrix row). Shared rows: own id. */
  groupId: string;
}

export interface TripPlan {
  id: string;
  name: string;
  date: string;
  crag: string;
  partySize: PartySize;
  durationHours: number;
  maxRappelM: number;
  bolting: BoltingStyle;
  /** Always three slots; only the first `partySize` are active. */
  climbers: Climber[];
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
}

export const SECTION_META: Record<SectionId, { title: string; scope: string }> = {
  sport: { title: 'Sport Climbing', scope: 'Per person + team' },
  multipitch: { title: 'Multipitch & Self-Rappel', scope: 'Per person' },
  shared: { title: 'Shared Equipment', scope: 'Per team' },
};

export const SUBDOMAIN_META: Record<SubDomain, string> = {
  climbing: 'Climbing Equipment',
  outdoor: 'General Outdoor Equipment',
};

export const UNIT_META: Record<Unit, { label: string; short: string; step: number }> = {
  count: { label: 'Quantity (count)', short: '×', step: 1 },
  liters: { label: 'Volume (liters)', short: 'L', step: 0.25 },
  kcal: { label: 'Nutrition (kcal)', short: 'kcal', step: 50 },
};
