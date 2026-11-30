import assert from 'node:assert/strict';
import { test } from 'node:test';
import { invalidReleaseSettings } from '../scripts/check-release-config.mjs';

const settings = {
  EXPO_PUBLIC_API_URL: 'https://api.campus.test',
  EXPO_PUBLIC_SUPABASE_URL: 'https://campus.supabase.co',
  EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_fixture',
};
const jwt = role => 'header.' + Buffer.from(JSON.stringify({role})).toString('base64url') + '.signature';

test('accepts both supported public client key formats', () => {
  assert.deepEqual(invalidReleaseSettings(settings), []);
  assert.deepEqual(invalidReleaseSettings({...settings, EXPO_PUBLIC_SUPABASE_ANON_KEY: jwt('anon')}), []);
});
test('rejects missing configuration, local endpoints and private keys', () => {
  assert.equal(invalidReleaseSettings({}).length, 3);
  for (const value of ['http://api.campus.test', 'https://127.0.0.1', 'https://tu-proyecto.supabase.co']) {
    assert.deepEqual(invalidReleaseSettings({...settings, EXPO_PUBLIC_API_URL: value}), ['EXPO_PUBLIC_API_URL']);
  }
  for (const key of ['sb_secret_fixture', jwt('service_role'), 'tu-anon-key']) {
    assert.deepEqual(invalidReleaseSettings({...settings, EXPO_PUBLIC_SUPABASE_ANON_KEY: key}), ['EXPO_PUBLIC_SUPABASE_ANON_KEY']);
  }
});
