import { beforeEach, expect, it, vi } from 'vitest';
import { eventService } from '../src/services/event';
import { useEventStore } from '../src/store/useEventStore';
import { shiftCalendarMonth } from '../src/components/calendar/event-days';
import type { Event } from '../src/types';

vi.mock('../src/services/event', () => ({ eventService: { list: vi.fn(), remove: vi.fn() } }));
const list = vi.mocked(eventService.list);
const state = useEventStore.getState;
function response(first: number, count: number, page: number, total: number) {
  const events = Array.from({ length: count }, (_, index) => ({ id: String(first + index) }) as Event);
  return { events, page, limit: 100, total };
}

beforeEach(() => { list.mockReset(); state().reset(); });

it('loads the whole month and merges overlapping page results by ID', async () => {
  list.mockResolvedValueOnce(response(1, 100, 1, 102))
    .mockResolvedValueOnce(response(100, 3, 2, 102));
  await state().loadEvents();
  expect(list.mock.calls.map(([query]) => query?.page)).toEqual([1, 2]);
  expect(state().events.map(event => event.id)).toEqual(
    Array.from({ length: 102 }, (_, index) => String(index + 1)),
  );
});

it('stops a superseded request before fetching another page', async () => {
  let resolve!: (result: ReturnType<typeof response>) => void;
  list.mockReturnValueOnce(new Promise(done => { resolve = done; }))
    .mockResolvedValueOnce(response(500, 1, 1, 1));
  const earlier = state().loadEvents();
  await state().loadEvents();
  resolve(response(1, 100, 1, 110));
  await earlier;
  expect(list).toHaveBeenCalledTimes(2);
  expect(state().events.map(event => event.id)).toEqual(['500']);
});

it('keeps the last complete result when a later page fails', async () => {
  list.mockResolvedValueOnce(response(500, 1, 1, 1));
  await state().loadEvents();
  list.mockResolvedValueOnce(response(1, 100, 1, 110)).mockRejectedValueOnce(new Error('offline'));
  await state().loadEvents();
  expect(state().events.map(event => event.id)).toEqual(['500']);
  expect(state().listError).toBe('offline');
});

it('clamps the selected day when moving into a shorter month', () => {
  expect(shiftCalendarMonth(new Date(2026, 2, 31), -1)).toEqual(new Date(2026, 1, 28));
  expect(shiftCalendarMonth(new Date(2024, 0, 31), 1)).toEqual(new Date(2024, 1, 29));
});

it('discards a stale list after deleting an event', async () => {
  let resolve!: (result: ReturnType<typeof response>) => void;
  list.mockReturnValueOnce(new Promise(done => { resolve = done; }))
    .mockResolvedValueOnce(response(2, 1, 1, 1));
  const stale = state().loadEvents();
  await state().deleteEvent('1');
  resolve(response(1, 2, 1, 2));
  await stale;
  expect(state().events.map(event => event.id)).toEqual(['2']);
});

it('offers a retry when changing offsets leave a gap in the final page', async () => {
  list.mockResolvedValueOnce(response(1, 100, 1, 101))
    .mockResolvedValueOnce(response(100, 1, 2, 101));
  await state().loadEvents();
  expect(state().listError).toBeTruthy();
  expect(state().events).toEqual([]);
});

it('includes every day in weeks that cross a month or year boundary', async () => {
  useEventStore.setState({ selectedDate: new Date(2026, 11, 1) });
  list.mockResolvedValueOnce(response(1, 0, 1, 0));
  await state().loadEvents();
  expect(list).toHaveBeenCalledWith(expect.objectContaining({
    start_after: new Date(2026, 10, 29).toISOString(),
    start_before: new Date(2027, 0, 2, 23, 59, 59, 999).toISOString(),
  }));
});
