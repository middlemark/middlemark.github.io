import { describe, expect, it } from 'vitest';
import type { EquipmentType, Library } from '../domain/types';
import { LockerFileError, lockerToFile, mergeLocker, parseLockerFile } from './locker';

const bolt = { id: 'ct_bolt', label: 'Bolt kit', section: 'shared', subDomain: 'team', allocation: 'shared', unit: 'count', defaultQty: 1 } as EquipmentType;
const mine: Library = {
  items: [{ id: 'g_1', typeId: 'harness', name: 'Petzl Corax', notes: '', attrs: {}, owner: 'Noa' }],
  customTypes: [],
  crags: [{ id: 'cr_secret', name: 'Secret wall', notes: '', private: true }],
};

describe('gear locker files', () => {
  it('round-trips saved gear and own gear types, without crags', () => {
    const text = lockerToFile({ ...mine, customTypes: [bolt] });
    expect(text).not.toContain('Secret wall');
    const back = parseLockerFile(text);
    expect(back.items).toEqual(mine.items);
    expect(back.customTypes.map((t) => t.id)).toEqual(['ct_bolt']);
  });

  it('merges without doubling the same gear', () => {
    const theirs = {
      items: [
        { id: 'g_other', typeId: 'harness', name: 'petzl corax ', notes: 'New buckle', attrs: {}, owner: 'noa' },
        { id: 'g_2', typeId: 'ct_bolt', name: 'Drill', notes: '', attrs: {}, owner: '' },
      ],
      customTypes: [bolt],
    };
    const r = mergeLocker(mine, theirs);
    expect(r).toMatchObject({ added: 1, updated: 1, types: 1 });
    expect(r.library.items).toHaveLength(2);
    expect(r.library.items[0]).toMatchObject({ id: 'g_1', notes: 'New buckle' });
    expect(r.library.crags).toBe(mine.crags);
    expect(mergeLocker(r.library, theirs)).toMatchObject({ added: 0, updated: 0, types: 0 });
  });

  it('keeps inventory details and drops invalid ones', () => {
    const item = { id: 'g_9', typeId: 'rope', name: 'Mammut 9.5', notes: '', attrs: {}, owner: 'Noa', count: 2, size: '60 m', serial: 'AB-12', manufactured: '2020-03-01', inspected: '2026-01-10', retireBy: '2030-03-01', condition: 'worn' as const };
    const back = parseLockerFile(lockerToFile({ ...mine, items: [item] }));
    expect(back.items[0]).toEqual(item);
    const bad = parseLockerFile(JSON.stringify({ format: 'middlemark-locker', items: [{ typeId: 'rope', name: 'x', count: 'lots', manufactured: '1/2/2020', condition: 'great' }] }));
    expect(bad.items[0]).toEqual({ id: expect.any(String), typeId: 'rope', name: 'x', notes: '', attrs: {}, owner: '' });
  });

  it('rejects other files and skips rows without a type', () => {
    expect(() => parseLockerFile('{"format":"middlemark-trip"}')).toThrow(LockerFileError);
    expect(() => parseLockerFile('nope')).toThrow(LockerFileError);
    const r = parseLockerFile(JSON.stringify({ format: 'middlemark-locker', items: [{ name: 'x' }, { typeId: 'helmet', name: 'Vapor' }] }));
    expect(r.items.map((i) => i.name)).toEqual(['Vapor']);
  });
});
