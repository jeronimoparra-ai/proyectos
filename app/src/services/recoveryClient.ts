import 'react-native-url-polyfill/auto';
import { AuthClient, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { ensureRecoveryCrypto } from './recoveryCrypto';
import { recoveryRedirect } from './recoveryLink';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const storageKey = 'password-recovery';
const verifierKey = storageKey + '-code-verifier';
const secureOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

function binding(verifier: string, email: string) {
  return digestStringAsync(CryptoDigestAlgorithm.SHA256, verifier + '\n' + email.trim().toLowerCase());
}

function pendingKey() {
  if (!url) throw new Error('Missing authentication configuration');
  return verifierKey + '.' + new URL(url).hostname;
}

type Pending = { verifier: string; emailBinding: string };

// Only the SDK's serialized PKCE verifier and a verifier-bound email digest
// survive process death. Every client has a fresh, private in-memory session.
function client(verifier?: string, onVerifier?: (value: string) => Promise<void>) {
  if (!url || !anonKey) throw new Error('Missing authentication configuration');
  const memory = new Map<string, string>();
  if (verifier) memory.set(verifierKey, verifier);
  const auth = new AuthClient({
    url: url.replace(/\/$/, '') + '/auth/v1',
    headers: { apikey: anonKey, Authorization: 'Bearer ' + anonKey },
    fetch: (input, init) => {
      const timeout = AbortSignal.timeout(20_000);
      const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
      return fetch(input, { ...init, signal });
    },
    storageKey,
    flowType: 'pkce',
    autoRefreshToken: false,
    detectSessionInUrl: false,
    // auth-js ignores custom storage when persistSession is false.
    persistSession: true,
    storage: {
      getItem: key => memory.get(key) ?? null,
      async setItem(key, value) {
        if (key === verifierKey && onVerifier) await onVerifier(value);
        memory.set(key, value);
      },
      removeItem: key => { memory.delete(key); },
    },
  });
  return {
    auth,
    close() {
      memory.clear();
      void auth.dispose();
    },
  };
}

export async function sendRecoveryEmail(email: string) {
  ensureRecoveryCrypto();
  const key = pendingKey();
  const previous = await SecureStore.getItemAsync(key, secureOptions);
  let saved = false;
  const recovery = client(undefined, async verifier => {
    const pending: Pending = { verifier, emailBinding: await binding(verifier, email) };
    await SecureStore.setItemAsync(key, JSON.stringify(pending), secureOptions);
    saved = true;
  });
  try {
    const { error } = await recovery.auth.resetPasswordForEmail(email.trim(), { redirectTo: recoveryRedirect });
    if (error) throw error;
  } catch (error) {
    if (saved) {
      if (previous) await SecureStore.setItemAsync(key, previous, secureOptions);
      else await SecureStore.deleteItemAsync(key, secureOptions);
    }
    throw error;
  } finally {
    recovery.close();
  }
}

export const linkExpired = 'This link has expired or was already used. Request a new reset email.';
export const wrongAccount = 'This link is for a different account. Request a new reset email for the intended account.';

export class RecoveryLinkError extends Error {
  constructor(message: string, readonly canRetry = false) {
    super(message);
  }
}

export async function exchangeRecoveryCode(code: string) {
  const key = pendingKey();
  const raw = await SecureStore.getItemAsync(key, secureOptions);
  if (!raw) throw new RecoveryLinkError('Request a reset email and open the latest link on this device.');
  const pending: Pending = JSON.parse(raw);
  if (typeof pending?.verifier !== 'string' || typeof pending.emailBinding !== 'string') {
    throw new RecoveryLinkError(linkExpired);
  }
  const recovery = client(pending.verifier);
  let recoveryUserId: string | undefined;
  recovery.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') recoveryUserId = session?.user.id;
  });
  try {
    const { data, error } = await recovery.auth.exchangeCodeForSession(code);
    if (isAuthRetryableFetchError(error)) {
      throw new RecoveryLinkError('Could not reach the authentication service. Open the reset link again.', true);
    }
    if (error || !data.session) throw new RecoveryLinkError(linkExpired);
    // The SDK consumes its in-memory copy on any exchange, including a stale
    // code from a previous email. Consume the durable copy only on success.
    await SecureStore.deleteItemAsync(key, secureOptions);
    const { user, expires_at } = data.session;
    if (!user?.id || user.id !== recoveryUserId || !user.email || await binding(pending.verifier, user.email) !== pending.emailBinding) {
      throw new RecoveryLinkError(wrongAccount);
    }
    if (!expires_at || !Number.isFinite(expires_at) || expires_at * 1000 <= Date.now()) {
      throw new RecoveryLinkError(linkExpired);
    }
    return { ...recovery, userId: user.id, expiresAt: expires_at * 1000 };
  } catch (error) {
    recovery.close();
    throw error;
  }
}
