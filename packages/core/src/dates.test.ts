import { describe, expect, it } from 'vitest';
import { addDays, addMonths, diffDays, isoDateSchema, timeIn, todayIn } from './dates';

describe('dates', () => {
  it('addition crosses month and year boundaries and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('adding a month does not skip a short month', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });

  it('the difference does not depend on daylight saving time', () => {
    expect(diffDays('2026-03-28', '2026-03-30')).toBe(2);
    expect(diffDays('2027-01-01', '2026-12-31')).toBe(-1);
  });

  it('local time after midnight starts with 00', () => {
    expect(timeIn('Asia/Yerevan', new Date('2026-12-26T06:05:00Z'))).toBe('10:05');
    expect(timeIn('Asia/Yerevan', new Date('2026-12-26T20:07:00Z'))).toBe('00:07');
  });

  it('"today" is computed in the given time zone', () => {
    const now = new Date('2026-12-26T20:30:00Z');
    expect(todayIn('Asia/Yerevan', now)).toBe('2026-12-27');
    expect(todayIn('UTC', now)).toBe('2026-12-26');
  });

  it.each(['2026-02-30', '2026-1-05', '26-01-05', '2026-13-01', ''])('rejects %s', (value) => {
    expect(isoDateSchema.safeParse(value).success).toBe(false);
  });
});
