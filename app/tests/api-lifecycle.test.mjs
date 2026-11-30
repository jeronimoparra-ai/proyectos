import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiClient, ApiTimeoutError } from '../src/services/api.ts';

test('sign-out cancels an API response still reading its body', async (t) => {
  const reading = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => ({
    ok: true, status: 200,
    json: () => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      reading.resolve();
    }),
  }));
  const request = apiClient.get('/tasks');
  await reading.promise;
  apiClient.abortAll();
  await assert.rejects(request, (err) => err.name === 'AbortError' && !(err instanceof ApiTimeoutError));
});
