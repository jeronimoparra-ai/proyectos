import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reminderInstant, taskItems } from '../src/services/task-items';
import type { Subtask } from '../src/types';

const { session, from, post, del } = vi.hoisted(() => ({
  session: vi.fn(), from: vi.fn(), post: vi.fn(), del: vi.fn(),
}));
vi.mock('../src/services/supabase', () => ({ supabase: { auth: { getSession: session }, from } }));
vi.mock('../src/services/api', () => ({ apiClient: { post, delete: del } }));

beforeEach(() => {
  vi.resetAllMocks();
  session.mockResolvedValue({ data: { session: { user: { id: 'owner' }, access_token: 'test-token' } } });
});

describe('task detail actions', () => {
  it('combines the chosen local day and local time, dropping seconds', () => {
    const day = new Date(2035, 11, 2, 12, 1);
    const time = new Date(2025, 5, 20, 8, 40, 54);
    expect(reminderInstant(day, time, 0)).toBe(new Date(2035, 11, 2, 8, 40).toISOString());
  });

  it('rejects incomplete and past reminders before sending any request', async () => {
    await expect(taskItems.schedule('owner', 'task', null, new Date())).rejects.toThrow('Choose');
    await expect(taskItems.schedule('owner', 'task', new Date(2010, 0, 1), new Date())).rejects.toThrow('future');
    expect(post).not.toHaveBeenCalled();
  });

  it('schedules a notification for the parent task and cancels the selected reminder', async () => {
    const future = new Date(2099, 0, 2, 15, 20);
    post.mockResolvedValue({ id: 'reminder' });
    await expect(taskItems.schedule('owner', 'task', future, future)).resolves.toMatchObject({ id: 'reminder' });
    expect(post).toHaveBeenCalledWith('/reminders', { task_id: 'task', remind_at: future.toISOString(), type: 'notification' }, 'test-token');
    await taskItems.cancel('owner', 'reminder');
    expect(del).toHaveBeenCalledWith('/reminders/reminder', 'test-token');
  });

  it('refuses to mutate after an account switch', async () => {
    await expect(taskItems.add('other', 'task', 'read notes')).rejects.toThrow('account has changed');
    await expect(taskItems.cancel('other', 'reminder')).rejects.toThrow('account has changed');
    expect(from).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });

  it('validates the title and associates the new subtask with its task', async () => {
    const item = { id: 'item', task_id: 'task', title: 'read notes' };
    const single = vi.fn().mockResolvedValue({ data: item, error: null });
    const insert = vi.fn().mockReturnValue({ select: () => ({ single }) });
    from.mockReturnValue({ insert });
    await expect(taskItems.add('owner', 'task', '   ')).rejects.toThrow('title');
    await expect(taskItems.add('owner', 'task', '  read notes  ')).resolves.toEqual(item);
    expect(insert).toHaveBeenCalledWith({ task_id: 'task', title: 'read notes' });
  });

  it.each([false, true])('updates completion from %s with task and item filters', async (completed) => {
    const item = { id: 'item', task_id: 'task', is_completed: completed } as Subtask;
    const updated = { ...item, is_completed: !completed };
    const chain = { eq: vi.fn(), select: vi.fn(), single: vi.fn() };
    chain.eq.mockReturnValue(chain);
    chain.select.mockReturnValue(chain);
    chain.single.mockResolvedValue({ data: updated, error: null });
    const update = vi.fn().mockReturnValue(chain);
    from.mockReturnValue({ update });
    await expect(taskItems.toggle('owner', 'task', item)).resolves.toEqual(updated);
    expect(update).toHaveBeenCalledWith({ is_completed: !completed });
    expect(chain.eq.mock.calls).toEqual([['task_id', 'task'], ['id', 'item']]);
  });

  it('surfaces removal failures and limits deletion to the selected task and item', async () => {
    const inner = vi.fn().mockResolvedValue({ error: { message: 'offline' } });
    const eq = vi.fn().mockReturnValue({ eq: inner });
    from.mockReturnValue({ delete: () => ({ eq }) });
    await expect(taskItems.remove('owner', 'task', 'item')).rejects.toThrow('offline');
    expect(eq).toHaveBeenCalledWith('task_id', 'task');
    expect(inner).toHaveBeenCalledWith('id', 'item');
  });
});
