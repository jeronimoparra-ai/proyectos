import { parseQuery } from '../../utils/helpers';
import { eventQuerySchema } from './event.schema';
import { supabase } from '../../database/supabase';
import { createAppError } from '../../middleware/error.middleware';
import type { CreateEventInput, UpdateEventInput } from './event.schema';

export class EventService {
  async list(userId: string, rawQuery: unknown) {
    const query = parseQuery(eventQuerySchema, rawQuery);
    let qb = supabase
      .from('events')
      .select('*, categories (*)', { count: 'exact' })
      .eq('user_id', userId)
      .is('deleted_at', null);

    if (query.start_after) qb = qb.gt('end_date', query.start_after);
    if (query.start_before) qb = qb.lte('start_date', query.start_before);
    if (query.category_id) qb = qb.eq('category_id', query.category_id);
    if (query.source) qb = qb.eq('source', query.source);
    if (query.search) qb = qb.ilike('title', `%${query.search}%`);

    const offset = (query.page - 1) * query.limit;
    qb = qb.range(offset, offset + query.limit - 1);
    qb = qb.order('start_date', { ascending: true }).order('id', { ascending: true });

    const { data, error, count } = await qb;

    if (error) throw createAppError(error.message, 500, 'DB_ERROR');

    return {
      events: (data ?? []) as Array<{ id: string; [key: string]: unknown }>,
      total: count ?? 0,
      page: query.page,
      limit: query.limit,
    };
  }

  async getById(userId: string, eventId: string) {
    const response = await supabase
      .from('events')
      .select('*, categories (*)')
      .eq('id', eventId)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .single();

    const { data, error } = response as { data: { id: string; [key: string]: unknown } | null; error: Error | null };

    if (error || !data) {
      throw createAppError('Event not found', 404, 'EVENT_NOT_FOUND');
    }

    return data;
  }

  async create(userId: string, input: CreateEventInput) {
    const response = await supabase
      .from('events')
      .insert({ ...input, user_id: userId })
      .select()
      .single();

    const { data, error } = response as { data: { id: string; [key: string]: unknown } | null; error: Error | null };

    if (error) throw createAppError(error.message, 500, 'DB_ERROR');

    return data as { id: string; [key: string]: unknown };
  }

  async update(userId: string, eventId: string, input: UpdateEventInput) {
    await this.getById(userId, eventId);

    const response = await supabase
      .from('events')
      .update(input)
      .eq('id', eventId)
      .eq('user_id', userId)
      .select()
      .single();

    const { data, error } = response as { data: { id: string; [key: string]: unknown } | null; error: Error | null };

    if (error) throw createAppError(error.message, 500, 'DB_ERROR');

    return data as { id: string; [key: string]: unknown };
  }

  async softDelete(userId: string, eventId: string) {
    await this.getById(userId, eventId);

    const { error } = await supabase
      .from('events')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', eventId)
      .eq('user_id', userId);

    if (error) throw createAppError(error.message, 500, 'DB_ERROR');

    return { message: 'Event deleted' };
  }

  async getByDateRange(userId: string, startDate: string, endDate: string) {
    const { data, error } = await supabase
      .from('events')
      .select('*, categories (*)')
      .eq('user_id', userId)
      .is('deleted_at', null)
      .gte('start_date', startDate)
      .lte('start_date', endDate)
      .order('start_date', { ascending: true });

    if (error) throw createAppError(error.message, 500, 'DB_ERROR');

    return (data ?? []) as Array<{ id: string; [key: string]: unknown }>;
  }

  /** @deprecated Use POST /google/sync: imported data must come from Google. */
  async syncFromGoogle(userId: string, _legacyEvents?: unknown) {
    const { googleCalendarService } = await import('../google/google-calendar.service');
    const result = await googleCalendarService.syncEvents(userId);
    return result as { synced: number; created: number; updated: number; deleted: number; errors: string[] };
  }
}

export const eventService = new EventService();
