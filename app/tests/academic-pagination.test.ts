import { beforeEach, expect, it, vi } from 'vitest';
import { academicTaskService } from '../src/services/academic';
import { useAcademicTaskStore } from '../src/store/useAcademicTaskStore';
import { invalidateSessionUpdates } from '../src/store/session-updates';
import type { AcademicTask } from '../src/types';

vi.mock('../src/services/academic', () => ({ academicTaskService: { list: vi.fn(), create: vi.fn(), remove: vi.fn() } }));
const list = vi.mocked(academicTaskService.list);
const state = useAcademicTaskStore.getState;
const first = Array.from({ length: 20 }, (_, i) => String(i));
const result = (ids: string[], total: number, page = 1) => ({
  tasks: ids.map(id => ({ id } as AcademicTask)), total, page, limit: 20,
});
function pendingPage() {
  let resolve!: (value: ReturnType<typeof result>) => void;
  const promise = new Promise<ReturnType<typeof result>>(done => { resolve = done; });
  return { resolve, promise };
}

beforeEach(() => { list.mockReset(); state().reset(); });

it('retains loaded rows on failure and retries the same page once for concurrent taps', async () => {
  list.mockResolvedValueOnce(result(first, 22)).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(result(['19', '20', '21'], 22, 2));
  await state().loadTasks();
  await state().loadTasks(true);
  expect(state()).toMatchObject({ page: 1, listError: { message: 'offline', append: true }, hasMore: true });
  expect(state().tasks).toHaveLength(20);
  await Promise.all([state().loadTasks(true), state().loadTasks(true)]);
  expect(state().tasks.map(task => task.id)).toEqual([...first, '20', '21']);
  expect(state()).toMatchObject({ page: 2, hasMore: false, listError: null });
  await state().loadTasks(true);
  expect(list.mock.calls.map(([filters]) => filters?.page)).toEqual([1, 2, 2]);
});

it('drops late pages when the search changes or the session ends', async () => {
  const old = pendingPage();
  const previousSession = pendingPage();
  list.mockResolvedValueOnce(result(first, 22)).mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce(result(['different'], 1)).mockReturnValueOnce(previousSession.promise);
  await state().loadTasks();
  const append = state().loadTasks(true);
  state().setFilters({ search: 'different' });
  await vi.waitFor(() => expect(state().tasks.map(task => task.id)).toEqual(['different']));
  old.resolve(result(['stale'], 21, 2));
  await append;
  expect(state().tasks.map(task => task.id)).toEqual(['different']);
  const refresh = state().loadTasks();
  invalidateSessionUpdates();
  state().reset();
  previousSession.resolve(result(['private'], 1));
  await refresh;
  expect(state().tasks).toEqual([]);
});

it('loads all 45 tasks and stops before requesting page four', async () => {
  const ids = Array.from({ length: 45 }, (_, i) => String(i));
  list.mockImplementation(async ({ page = 1 } = {}) =>
    result(ids.slice((page - 1) * 20, page * 20), ids.length, page));
  await state().loadTasks();
  await state().loadTasks(true);
  await state().loadTasks(true);
  await state().loadTasks(true);
  expect(state().tasks.map(task => task.id)).toEqual(ids);
  expect(list.mock.calls.map(([filters]) => filters?.page)).toEqual([1, 2, 3]);
});

it('reconciles totals and page boundaries after creation and deletion', async () => {
  const added = { id: 'new', title: 'new' } as AcademicTask;
  const afterCreate = pendingPage();
  const afterDelete = pendingPage();
  list.mockResolvedValueOnce(result(first, 20)).mockReturnValueOnce(afterCreate.promise)
    .mockReturnValueOnce(afterDelete.promise);
  vi.mocked(academicTaskService.create).mockResolvedValueOnce(added);
  vi.mocked(academicTaskService.remove).mockResolvedValueOnce(undefined);
  await state().loadTasks();
  await state().createTask({ title: 'new' });
  expect(state().total).toBe(21);
  afterCreate.resolve(result(['new', ...first.slice(0, 19)], 21));
  await vi.waitFor(() => expect(state().hasMore).toBe(true));
  await state().deleteTask('new');
  expect(state().total).toBe(20);
  afterDelete.resolve(result(first, 20));
  await vi.waitFor(() => expect(state().hasMore).toBe(false));
  expect(state().tasks.map(task => task.id)).toEqual(first);
});

it('recovers records shifted across a page boundary by another device', async () => {
  const current = ['new', ...first, 'last'];
  list.mockResolvedValueOnce(result(first, 21))
    .mockResolvedValueOnce(result(current.slice(20), 22, 2))
    .mockResolvedValueOnce(result(current.slice(0, 20), 22))
    .mockResolvedValueOnce(result(current.slice(20), 22, 2));
  await state().loadTasks();
  await state().loadTasks(true);
  expect(state()).toMatchObject({ page: 1, hasMore: true });
  await state().loadTasks(true);
  expect(state().tasks.map(task => task.id)).toEqual(current);
});
