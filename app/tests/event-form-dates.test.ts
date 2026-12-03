import { eventOccursOnDay } from '../src/components/calendar/event-days';
import { expect, it } from 'vitest';
import { eventFormDates, eventInterval } from '../src/utils/event-form-dates';

it('combines civil dates with local times and preserves the instants when reopened', () => {
  const day = new Date(2026, 11, 2, 12);
  const clock = new Date(2020, 0, 1, 16, 15);
  const saved = eventInterval(day, clock, null, null, false);
  expect(saved.start_date).toBe(new Date(2026, 11, 2, 16, 15).toISOString());
  const form = eventFormDates({ ...saved, all_day: false });
  expect(form.startTime?.getHours()).toBe(16);
  expect(eventInterval(form.startDate, form.startTime, form.endDate, form.endTime, false)).toEqual(saved);
});

it('stores whole days with an exclusive midnight and restores inclusive picker dates', () => {
  const saved = eventInterval(new Date(2026, 11, 31), null, new Date(2027, 0, 2), null, true);
  expect(saved).toEqual({ start_date: '2026-12-31T00:00:00.000Z', end_date: '2027-01-03T00:00:00.000Z' });
  const form = eventFormDates({ ...saved, all_day: true });
  expect(form.startDate.getDate()).toBe(31);
  expect(form.endDate.getDate()).toBe(2);
  expect(eventInterval(form.startDate, null, form.endDate, null, true)).toEqual(saved);
});

it('preserves the inclusive end of older local all-day records', () => {
  const form = eventFormDates({ start_date: '2026-04-11T00:00:00Z', end_date: '2026-04-13T23:59:59Z', all_day: true });
  expect(form.endDate.getDate()).toBe(13);
  expect(form.endTime).toBeNull();
});

it('rejects inverted timed intervals', () => {
  const day = new Date(2026, 11, 2, 12);
  expect(() => eventInterval(day, day, day, new Date(2026, 11, 2, 10), false)).toThrow('after');
});

it('includes the last day of legacy events and respects Google’s explicit exclusive end', () => {
  const old = { all_day: true, start_date: '2026-04-11T00:00:00Z', end_date: '2026-04-13T23:59:59Z' };
  expect(eventOccursOnDay(old, new Date(2026, 3, 13))).toBe(true);
  const imported = { ...old, start_day: '2026-04-12', end_day: '2026-04-14' };
  expect(eventFormDates(imported).startDate.getDate()).toBe(12);
  expect(eventFormDates(imported).endDate.getDate()).toBe(13);
  expect(eventOccursOnDay(imported, new Date(2026, 3, 14))).toBe(false);
});
