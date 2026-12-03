import { beforeEach, expect, it, vi } from 'vitest';
import { eventService } from '../src/services/event';
import { academicTaskService } from '../src/services/academic';
import { reviewService } from '../src/services/review';
import { clearAllUserStores, useAcademicTaskStore, useAuthStore, useEventStore, useReviewStore } from '../src/store';

vi.mock('../src/services/event', () => ({eventService: {list: vi.fn()}}));
vi.mock('../src/services/academic', () => ({academicTaskService: {getById: vi.fn()}}));
vi.mock('../src/services/review', () => ({reviewService: {getRecommendations: vi.fn()}}));
vi.mock('../src/services/task', () => ({taskService: {}}));

function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

beforeEach(() => { vi.clearAllMocks(); clearAllUserStores(); });

it('ignores delayed calendar, academic and review results after switching accounts', async () => {
  const events = pending<Awaited<ReturnType<typeof eventService.list>>>();
  const academic = pending<Awaited<ReturnType<typeof academicTaskService.getById>>>();
  const reviews = pending<string[]>();
  vi.mocked(eventService.list).mockReturnValue(events.promise);
  vi.mocked(academicTaskService.getById).mockReturnValue(academic.promise);
  vi.mocked(reviewService.getRecommendations).mockReturnValue(reviews.promise);
  const work = [
    useEventStore.getState().loadEvents(),
    useAcademicTaskStore.getState().loadTask('private'),
    useReviewStore.getState().loadRecommendations(),
  ];
  clearAllUserStores();
  useAuthStore.getState().setUser({id:'b', email:'b@example.test', created_at:'', avatar_url:null, display_name:null});
  events.resolve({events: [{id:'private'}] as Awaited<typeof events.promise>['events'], total:1,page:1,limit:100});
  academic.resolve({id:'private'} as Awaited<typeof academic.promise>);
  reviews.resolve(['private']);
  await Promise.all(work);
  expect(useEventStore.getState().events).toEqual([]);
  expect(useAcademicTaskStore.getState().selectedTask).toBeNull();
  expect(useReviewStore.getState().recommendations).toEqual([]);
  expect(useAuthStore.getState().user?.id).toBe('b');
});
