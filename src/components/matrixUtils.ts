import { UNIT_META, type ChecklistLine, type EquipmentType } from '../domain/types';

type Row = { line: ChecklistLine; type: EquipmentType };

/** One matrix row: the per-climber lines of a group, or a single team line. */
export interface Group {
  id: string;
  type: EquipmentType;
  rows: Row[];
}

export function qtyText(qty: number, type: EquipmentType): string {
  return type.unit === 'count' ? `×${qty}` : `${qty} ${UNIT_META[type.unit].short}`;
}

/** Group rows by groupId, keeping first-seen order. */
export function groupRows(rows: Row[]): Group[] {
  const map = new Map<string, Group>();
  for (const r of rows) {
    const g = map.get(r.line.groupId);
    if (g) g.rows.push(r);
    else map.set(r.line.groupId, { id: r.line.groupId, type: r.type, rows: [r] });
  }
  return [...map.values()];
}
