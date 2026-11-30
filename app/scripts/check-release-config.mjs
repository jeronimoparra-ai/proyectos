import { pathToFileURL } from 'node:url';
import { isUsableValue } from '../src/config/env.ts';

function validEndpoint(value) {
  if (!isUsableValue(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      !url.search && !url.hash && !/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(url.hostname);
  } catch {
    return false;
  }
}

function validClientKey(value) {
  if (!isUsableValue(value)) return false;
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return true;
  try {
    const parts = value.split('.');
    return parts.length === 3 && parts.every(Boolean) &&
      JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).role === 'anon';
  } catch {
    return false;
  }
}

export function invalidReleaseSettings(env) {
  const checks = {
    EXPO_PUBLIC_API_URL: validEndpoint,
    EXPO_PUBLIC_SUPABASE_URL: validEndpoint,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: validClientKey,
  };
  return Object.entries(checks).filter(([key, valid]) => !valid(env[key])).map(([key]) => key);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const invalid = invalidReleaseSettings(process.env);
  if (invalid.length) {
    console.error('Invalid release configuration:', invalid.join(', '));
    process.exitCode = 1;
  }
}
