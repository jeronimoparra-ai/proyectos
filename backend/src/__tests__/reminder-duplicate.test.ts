import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ---------------------------------------------------------------------------
// Regresión del ciclo de recordatorios SIN tokens push.
//
// Síntoma original: el aviso aparecía en la bandeja y se marcaba leído, pero
// is_sent seguía en false. Al caducar el TTL del claim (300 s por defecto) el
// worker volvía a reclamar el recordatorio y creaba otra fila en notifications.
// ---------------------------------------------------------------------------

const { rpc, from, sendReminderNotification } = vi.hoisted(() => {
  process.env.REMINDER_CHECK_INTERVAL_MS = '60000';
  return {
    rpc: vi.fn(),
    from: vi.fn(),
    sendReminderNotification: vi.fn(),
  };
});

vi.mock('../database/supabase', () => ({
  supabase: { rpc, from },
  createReminderCheckerClient: () => ({ rpc, from }),
  runWithSystemUser: (_userId: string, cb: () => unknown) => cb(),
}));

vi.mock('../modules/notifications/notification.service', () => ({
  notificationService: { sendReminderNotification },
}));

import { startReminderWorker, stopReminderWorker } from '../modules/reminders/reminder-checker';

const dueReminder = {
  id: 'rem-dup-1',
  user_id: 'user-a',
  remind_at: new Date().toISOString(),
  type: 'notification',
  created_at: new Date().toISOString(),
  task_id: 'task-1',
  task_title: 'Recordatorio duplicado',
  task_priority: 'high',
};

async function flushTicks(rounds = 25) {
  for (let i = 0; i < rounds; i++) await new Promise((r) => setTimeout(r, 5));
}

describe('recordatorio sin tokens: el claim no debe repetirse tras el TTL', () => {
  let sent = false;
  let notificationsCreated = 0;

  beforeEach(() => {
    vi.clearAllMocks();
    sent = false;
    notificationsCreated = 0;

    // Simula el filtro real de claim_due_reminders: is_sent=true => no se reclama.
    rpc.mockImplementation(() =>
      Promise.resolve({ data: sent ? [] : [dueReminder], error: null })
    );
    from.mockImplementation((table: string) => {
      if (table !== 'reminders') return {};
      const handle = (payload: { is_sent?: boolean }) => ({
        eq: () => {
          if (payload.is_sent === true) sent = true;
          return Promise.resolve({ error: null });
        },
        match: () => {
          if (payload.is_sent === true) sent = true;
          return Promise.resolve({ error: null });
        },
      });
      return { update: handle };
    });

    // Sin tokens push: la entrega interna es la única vía.
    sendReminderNotification.mockImplementation(() => {
      notificationsCreated += 1;
      return Promise.resolve({
        delivered: false,
        inboxOnly: true,
        tokenResults: [],
        notification: { id: `notif-${notificationsCreated}` },
      });
    });
  });

  afterEach(async () => {
    await stopReminderWorker(50);
  });

  it('dos ciclos del worker (reinicio incluido) producen un solo aviso', async () => {
    startReminderWorker();
    await flushTicks();
    await stopReminderWorker(50);

    // Segundo arranque = siguiente ciclo / reinicio del worker.
    startReminderWorker();
    await flushTicks();
    await stopReminderWorker(50);

    expect(sent).toBe(true);
    expect(notificationsCreated).toBe(1);
  });
});
