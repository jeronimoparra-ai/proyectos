import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('../database/supabase', () => ({ supabase: { from } }));

/**
 * Contrato del push con un transporte HTTP simulado LOCAL.
 *
 * `EXPO_PUSH_URL` permite apuntar el envío a un servidor de pruebas y validar
 * el contrato (petición, respuesta por token y recibo) sin tocar el push real
 * de Expo ni enviar notificaciones a dispositivos.
 */
describe('contrato push con transporte simulado local', () => {
  const localUrl = 'http://127.0.0.1:59999/--/api/v2/push/send';

  beforeEach(() => {
    vi.resetModules();
    process.env.EXPO_PUSH_URL = localUrl;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.EXPO_PUSH_URL;
  });

  it('envía al transporte local y devuelve el recibo por token', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ data: [{ status: 'ok', id: 'ticket-local-1' }] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { NotificationService } = await import(
      '../modules/notifications/notification.service'
    );
    const service = new NotificationService();
    vi.spyOn(service, 'getPushTokens').mockResolvedValue([
      'ExponentPushToken[local-test]',
    ]);

    const results = await service.sendPushNotificationWithTimeout('user-a', {
      title: 'Recordatorio',
      body: 'Prueba local',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(localUrl);
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body as string) as Array<{ to: string }>;
    expect(body[0].to).toBe('ExponentPushToken[local-test]');
    expect(results).toEqual([
      {
        token: 'ExponentPushToken[local-test]',
        success: true,
        error: null,
        messageId: 'ticket-local-1',
      },
    ]);
  });
});
