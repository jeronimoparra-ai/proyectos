import { beforeEach, expect, it, vi } from 'vitest';
import type { Task } from '../src/types';
import { taskService } from '../src/services/task';
import { useTaskStore } from '../src/store/useTaskStore';

vi.mock('../src/services/task', () => ({
  taskService: { list: vi.fn(), getById: vi.fn(), create: vi.fn(), update: vi.fn(), complete: vi.fn(), remove: vi.fn() },
}));
const state = useTaskStore.getState;
const entry = (id: string) => ({ id, title: id } as Task);
const page = (ids: string[], total = ids.length, number = 1) => ({
  tasks: ids.map(entry), page: number, total, limit: 20,
});
function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { resolve, promise };
}

beforeEach(() => { vi.resetAllMocks(); state().reset(); });

it('loads more than twenty tasks, avoids duplicate requests and preserves pages on retry', async () => {
  const first = Array.from({ length: 20 }, (_, i) => 'task-' + i);
  vi.mocked(taskService.list).mockResolvedValueOnce(page(first, 22))
    .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(page(['task-20', 'last'], 22, 2));
  await state().loadTasks();
  await state().loadMore();
  expect(state().tasks).toHaveLength(20);
  expect(state().page).toBe(1);
  expect(state().error).toBe('offline');
  await Promise.all([state().loadMore(), state().loadMore()]);
  expect(state().tasks.map(t => t.id)).toEqual([...first, 'task-20', 'last']);
  expect(state().error).toBeNull();
  await state().loadMore();
  expect(taskService.list).toHaveBeenCalledTimes(3);
});

it('shows the latest filter when search results arrive out of order', async () => {
  const old = pending<ReturnType<typeof page>>();
  vi.mocked(taskService.list).mockReturnValueOnce(old.promise).mockResolvedValueOnce(page(['new']));
  const initial = state().loadTasks();
  state().setFilters({ search: 'new' });
  await vi.waitFor(() => expect(state().tasks).toEqual([entry('new')]));
  old.resolve(page(['old']));
  await initial;
  expect(state().tasks).toEqual([entry('new')]);
});

it('does not restore a previous account’s list, selection or mutation after reset', async () => {
  const oldList = pending<ReturnType<typeof page>>();
  const oldDetail = pending<Task>();
  const oldMutation = pending<Task>();
  vi.mocked(taskService.list).mockReturnValue(oldList.promise);
  vi.mocked(taskService.getById).mockReturnValue(oldDetail.promise);
  vi.mocked(taskService.create).mockReturnValue(oldMutation.promise);
  const requests = [state().loadTasks(), state().loadTask('private'), state().createTask({ title: 'private' })];
  state().reset();
  oldList.resolve(page(['private'])); oldDetail.resolve(entry('private')); oldMutation.resolve(entry('private'));
  await Promise.all(requests);
  expect(state().tasks).toEqual([]);
  expect(state().selectedTask).toBeNull();
  expect(taskService.list).toHaveBeenCalledTimes(1);
});

it('reconciles a completed task against the active filter', async () => {
  vi.mocked(taskService.list).mockResolvedValueOnce(page(['one'])).mockResolvedValueOnce(page([]));
  vi.mocked(taskService.complete).mockResolvedValueOnce({ ...entry('one'), status: 'completed' });
  state().setFilters({ status: 'pending' });
  await vi.waitFor(() => expect(state().total).toBe(1));
  await state().completeTask('one');
  await vi.waitFor(() => expect(state().total).toBe(0));
  expect(taskService.list).toHaveBeenLastCalledWith({ page: 1, limit: 20, status: 'pending' });
});

it('recovers missing rows when a different device changes the page order', async () => {
  const ids = Array.from({length: 22}, (_, i) => String(i));
  const reordered = [ids[20], ...ids.slice(0, 20), ids[21]];
  vi.mocked(taskService.list)
    .mockResolvedValueOnce(page(ids.slice(0, 20), 22))
    .mockResolvedValueOnce(page(reordered.slice(20), 22, 2))
    .mockResolvedValueOnce(page(reordered.slice(0, 20), 22))
    .mockResolvedValueOnce(page(reordered.slice(20), 22, 2));
  await state().loadTasks();
  await state().loadMore();
  await state().loadMore();
  expect(state().tasks.map(task => task.id)).toEqual(reordered);
});

it('retains a confirmed edit even if the subsequent list refresh fails', async () => {
  vi.mocked(taskService.list).mockResolvedValueOnce(page(['one'])).mockRejectedValueOnce(new Error('offline'));
  vi.mocked(taskService.complete).mockResolvedValueOnce({ ...entry('one'), status: 'completed' });
  await state().loadTasks();
  await state().completeTask('one');
  expect(state().tasks[0].status).toBe('completed');
  await vi.waitFor(() => expect(state().error).toBe('offline'));
});
