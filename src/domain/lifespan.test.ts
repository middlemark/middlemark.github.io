import { describe, expect, it } from 'vitest';
import { addYears, lifespanOf } from './lifespan';

describe('gear lifespan', () => {
  it('follows the textile / metal rule', () => {
    expect(lifespanOf('harness')).toEqual({ kind: 'textile', years: 10 });
    expect(lifespanOf('sport-lockers')).toEqual({ kind: 'metal' });
    expect(lifespanOf('chalk')).toBeUndefined();
  });

  it('adds years by calendar day', () => {
    expect(addYears('2020-03-15', 10)).toBe('2030-03-15');
    expect(addYears('2024-02-29', 10)).toBe('2034-02-28');
  });
});
