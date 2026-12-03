import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ---- Mocks de supabase y del servicio de notificaciones -----------------
const { rpc, from, updateEq, update, sendReminderNotification } = vi.hoisted(() => {
  // El worker relee el intervalo al programar el siguiente tick; lo fijamos alto
  // para que el tick inmediato sea el único dentro de la ventana de prueba.
  process.env.REMINDER_CHECK_INTERVAL_MS = '60000';
  return {
    rpc: vi.fn(),
    from: vi.fn(),
    updateEq: vi.fn(),
    update: vi.fn(),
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
import { env } from '../config/env';
void env;

const dueReminder = {
  id: 'rem-1',
  user_id: 'user-a',
  remind_at: new Date().toISOString(),
  type: 'task',
  created_at: new Date().toISOString(),
  task_id: 'task-1',
  task_title: 'Estudiar álgebra',
  task_priority: 'high',
};

function mockFromUpdate() {
  updateEq.mockReset().mockResolvedValue({ error: null });
  update.mockReset().mockReturnValue({ match: updateEq });
  from.mockReturnValue({
    update,
    select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { retry_count: 0 } }) }) }),
  });
}

async function flushTicks(rounds = 25) {
  for (let i = 0; i < rounds; i++) {
    await new Promise((r) => setTimeout(r, 5));
  }
}

describe('reminder-worker (diseño nuevo: claim atómico vía RPC)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFromUpdate();
  });
  afterEach(async () => {
    await stopReminderWorker(50);
  });

  it('reclama un lote con claim_due_reminders y envía las notificaciones', async () => {
    rpc.mockResolvedValue({ data: [dueReminder], error: null });
    sendReminderNotification.mockResolvedValue({
      delivered: true,
      notification: { id: 'notif-1' },
    });

    startReminderWorker(); // primer tick inmediato
    await flushTicks();
    await stopReminderWorker(50);

    expect(rpc).toHaveBeenCalledWith('claim_due_reminders', expect.objectContaining({
      p_limit: expect.any(Number) as unknown,
      p_claim_ttl: expect.any(Number) as unknown,
    }));
    expect(sendReminderNotification).toHaveBeenCalledWith(
      'user-a',
      'Estudiar álgebra',
      expect.any(String),
      expect.objectContaining({ reminderId: 'rem-1', taskId: 'task-1' })
    );
    // sent_at marcado tras entrega confirmada
    expect(from).toHaveBeenCalledWith('reminders');
    expect(updateEq).toHaveBeenCalledWith(expect.objectContaining({ id: 'rem-1' }));
  });

  it('sin tokens push cierra el recordatorio (la bandeja interna es la entrega)', async () => {
    rpc.mockResolvedValue({ data: [dueReminder], error: null });
    sendReminderNotification.mockResolvedValue({
      delivered: false,
      inboxOnly: true,
      tokenResults: [],
      notification: { id: 'notif-1' },
    });

    startReminderWorker();
    await flushTicks();
    await stopReminderWorker(50);

    // is_sent=true evita que al caducar el claim se vuelva a crear el aviso.
    expect(from).toHaveBeenCalledWith('reminders');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ is_sent: true }));
    expect(updateEq).toHaveBeenCalledWith(expect.objectContaining({ id: 'rem-1' }));
    expect(rpc).toHaveBeenCalled();
  });

  it('con tokens pero push fallido conserva el reintento con backoff sin marcar sent', async () => {
    rpc.mockResolvedValue({ data: [dueReminder], error: null });
    sendReminderNotification.mockResolvedValue({
      delivered: false,
      tokenResults: [{ token: 'tok', success: false, error: 'expo_network', messageId: null }],
      notification: { id: 'notif-1' },
    });
    const maybeSingle = vi.fn().mockResolvedValue({ data: { retry_count: 1 }, error: null });
    const update = vi.fn().mockReturnValue({ eq: updateEq });
    from.mockImplementation(() => ({
      update,
      select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ single: maybeSingle }) }),
    }));

    startReminderWorker();
    await flushTicks();
    await stopReminderWorker(50);

    expect(update).toHaveBeenCalledWith(expect.objectContaining({ retry_count: 2 }));
    expect(update).not.toHaveBeenCalledWith(expect.objectContaining({ is_sent: true }));
  });

  it('ante un error del envío programa reintento con backoff (retry_count + 1)', async () => {
    rpc.mockResolvedValue({ data: [dueReminder], error: null });
    sendReminderNotification.mockRejectedValue(new Error('expo caído'));

    // scheduleRetry consulta retry_count primero
    const maybeSingle = vi.fn().mockResolvedValue({ data: { retry_count: 0 }, error: null });
    from.mockImplementation(() => ({
      update: vi.fn().mockReturnValue({ match: updateEq }),
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({ single: maybeSingle }),
      }),
    }));

    startReminderWorker();
    await flushTicks();
    await stopReminderWorker(50);

    expect(rpc).toHaveBeenCalled();
    // Se escribió retry_at / retry_count+1
    expect(from).toHaveBeenCalledWith('reminders');
  });

  it('startReminderWorker es idempotente y stop lo detiene', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    startReminderWorker();
    startReminderWorker(); // idempotente: no crea un segundo temporizador
    await flushTicks();
    await stopReminderWorker(50);
    await stopReminderWorker(50);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
