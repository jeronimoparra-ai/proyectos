import { describe, expect, it } from 'vitest';
import { formatTaskDate, formatTaskTime, parseTaskDate, parseTaskTime, taskCalendarStart, taskDeadline } from '../src/utils/task-deadline';

describe('Local task deadlines', () => {
  it('keeps the selected calendar day and preserves PostgreSQL times', () => {
    expect(formatTaskDate(parseTaskDate('2028-02-29')!)).toBe('2028-02-29');
    expect(formatTaskTime(parseTaskTime('08:42:00')!)).toBe('08:42');
    expect(new Date(taskDeadline('2026-11-26', '08:42:37.123456')!))
      .toEqual(new Date(2026, 10, 26, 8, 42, 37, 123));
  });

  it('keeps date-only tasks due until the beginning of the next local day', () => {
    for (const [day, next] of [['2026-11-26', '2026-11-27'], ['2026-03-08', '2026-03-09'], ['2026-12-31', '2027-01-01']]) {
      expect(taskDeadline(day)).toBe(new Date(next + 'T00:00:00').getTime());
    }
    expect(taskDeadline('2026-11-26', '24:00:00')).toBe(new Date(2026, 10, 27).getTime());
    expect(taskDeadline('2026-11-26', '00:00')).toBe(new Date(2026, 10, 26).getTime());
  });

  it('exports timed and untimed tasks on the local calendar day', () => {
    expect(taskCalendarStart('2026-11-26', '17:35:00')).toEqual(new Date(2026, 10, 26, 17, 35));
    expect(taskCalendarStart('2026-11-26', null)).toEqual(new Date(2026, 10, 26));
    expect(taskCalendarStart(null, '10:00')).toBeNull();
  });

  it('rejects malformed values and impossible calendar days', () => {
    expect(parseTaskDate('2026-02-30')).toBeNull();
    expect(parseTaskTime('25:30')).toBeNull();
    expect(taskDeadline('2026-11-26', 'oops')).toBeNull();
    expect(taskDeadline('')).toBeNull();
  });
});
