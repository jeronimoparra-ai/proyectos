import { apiClient } from './api';
import { supabase } from './supabase';
import type { Reminder, Subtask } from '../types';

async function requireOwner(ownerId: string) {
  if (!supabase) throw new Error('Sign in to update this task.');
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session || data.session.user.id !== ownerId) {
    throw new Error('The signed-in account has changed. Reopen the task.');
  }
  return { client: supabase, token: data.session.access_token };
}

export function reminderInstant(day: Date | null, time: Date | null, now = Date.now()): string {
  if (!day || !time) throw new Error('Choose a reminder date and time.');
  const instant = new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.getHours(), time.getMinutes());
  if (!Number.isFinite(instant.getTime()) || instant.getHours() !== time.getHours()) {
    throw new Error('Choose a valid local time.');
  }
  if (instant.getTime() <= now) throw new Error('Choose a future reminder time.');
  return instant.toISOString();
}

export const taskItems = {
  async add(ownerId: string, taskId: string, name: string): Promise<Subtask> {
    const title = name.trim();
    if (!title || title.length > 255) throw new Error('Enter a subtask title of 1 to 255 characters.');
    const { client } = await requireOwner(ownerId);
    const { data, error } = await client.from('subtasks').insert({ task_id: taskId, title }).select().single<Subtask>();
    if (error) throw new Error(error.message);
    return data;
  },

  async toggle(ownerId: string, taskId: string, item: Subtask): Promise<Subtask> {
    const { client } = await requireOwner(ownerId);
    const { data, error } = await client.from('subtasks').update({ is_completed: !item.is_completed })
      .eq('task_id', taskId).eq('id', item.id).select().single<Subtask>();
    if (error) throw new Error(error.message);
    return data;
  },

  async remove(ownerId: string, taskId: string, id: string): Promise<void> {
    const { client } = await requireOwner(ownerId);
    const { error } = await client.from('subtasks').delete().eq('task_id', taskId).eq('id', id);
    if (error) throw new Error(error.message);
  },

  async schedule(ownerId: string, taskId: string, day: Date | null, time: Date | null): Promise<Reminder> {
    const remindAt = reminderInstant(day, time);
    const { token } = await requireOwner(ownerId);
    return apiClient.post<Reminder>('/reminders', { task_id: taskId, remind_at: remindAt, type: 'notification' }, token);
  },

  async cancel(ownerId: string, id: string): Promise<void> {
    const { token } = await requireOwner(ownerId);
    await apiClient.delete('/reminders/' + encodeURIComponent(id), token);
  },
};
