import { describe, it, expect, vi, beforeEach } from 'vitest';

const { from } = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock('../database/supabase', () => ({ supabase: { from } }));

import { NotificationService } from '../modules/notifications/notification.service';

/**
 * La creación del aviso interno debe ser idempotente por recordatorio:
 * un reintento del worker reutiliza la fila existente (upsert ignoreDuplicates
 * por id=reminderId) y solo reintenta el push. Sin esto, la bandeja acumulaba
 * un aviso por cada ciclo.
 */
describe('NotificationService - aviso interno idempotente por recordatorio', () => {
  let service: NotificationService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new NotificationService();
    vi.spyOn(service, 'getPushTokens').mockResolvedValue([]);
  });

  function mockNotificationsTable() {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const updateEq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn(() => ({ eq: updateEq }));
    from.mockImplementation((table: string) => {
      if (table !== 'notifications') return {};
      return {
        upsert,
        update,
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: () => Promise.resolve({ data: { data: {} }, error: null }),
          })),
        })),
      };
    });
    return { upsert, update };
  }

  it('reutiliza el aviso existente y no inserta una fila nueva al reintentar', async () => {
    const { upsert } = mockNotificationsTable();

    const result = await service.sendReminderNotification(
      'user-a',
      'Tarea',
      new Date().toISOString(),
      { reminderId: 'rem-1', taskId: 'task-1' }
    );

    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'rem-1', user_id: 'user-a', type: 'reminder' }),
      { onConflict: 'id', ignoreDuplicates: true }
    );
    expect((result.notification as { id: string }).id).toBe('rem-1');
    expect(result.tokenResults).toEqual([]);
    expect(result.delivered).toBe(false);
  });

  it('crea el aviso solo cuando no existe para ese recordatorio', async () => {
    const { upsert } = mockNotificationsTable();

    const result = await service.sendReminderNotification(
      'user-a',
      'Tarea',
      new Date().toISOString(),
      { reminderId: 'rem-2', taskId: 'task-1' }
    );

    expect(upsert).toHaveBeenCalledTimes(1);
    expect((result.notification as { id: string }).id).toBe('rem-2');
  });
});
