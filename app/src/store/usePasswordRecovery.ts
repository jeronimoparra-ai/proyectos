import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { create } from 'zustand';
import { RecoveryLinkError, exchangeRecoveryCode, linkExpired, sendRecoveryEmail, wrongAccount } from '../services/recoveryClient';
import { parseRecoveryLink } from '../services/recoveryLink';
import { useAuthStore } from './useAuthStore';

type Phase = 'idle' | 'checking' | 'ready' | 'saving' | 'done' | 'error';
export const usePasswordRecovery = create<{ phase: Phase; message: string }>(() => ({
  phase: 'idle', message: '',
}));

let sending: Promise<void> | undefined;
let active: Awaited<ReturnType<typeof exchangeRecoveryCode>> | undefined;
let lastCode: string | undefined;

function show(phase: Phase, message = '') {
  usePasswordRecovery.setState({ phase, message });
}

function finish(phase: 'idle' | 'done' | 'error', message = '') {
  active?.close();
  active = undefined;
  show(phase, message);
}

export function dismissRecovery() {
  const { phase } = usePasswordRecovery.getState();
  if (phase !== 'checking' && phase !== 'saving') finish('idle');
}

export async function requestPasswordReset(email: string) {
  if (sending || usePasswordRecovery.getState().phase !== 'idle') {
    throw new Error('A recovery request is in progress.');
  }
  sending = sendRecoveryEmail(email);
  try {
    await sending;
  } finally {
    sending = undefined;
  }
}

function accountMatches(userId: string) {
  const { user } = useAuthStore.getState();
  return !user || user.id === userId;
}

export async function handleRecoveryLink(url: string) {
  const link = parseRecoveryLink(url);
  const { phase } = usePasswordRecovery.getState();
  if (!link || !['idle', 'error'].includes(phase)) return;
  if ('error' in link) {
    show('error', link.error === 'expired' ? linkExpired : 'This reset link is invalid. Open the latest reset email.');
    return;
  }
  if (lastCode === link.code) return;
  lastCode = link.code;
  show('checking');
  try {
    await sending;
    active = await exchangeRecoveryCode(link.code);
    if (!accountMatches(active.userId)) return finish('error', wrongAccount);
    show('ready');
  } catch (error) {
    if (error instanceof RecoveryLinkError && error.canRetry) lastCode = undefined;
    finish('error', error instanceof RecoveryLinkError ? error.message :
      'Request a reset email and open the latest link on this device.');
  }
}

export async function completeRecovery(password: string, confirmation: string) {
  if (!active || usePasswordRecovery.getState().phase !== 'ready') return;
  if (password.length < 8) return show('ready', 'Use at least 8 characters.');
  if (password !== confirmation) return show('ready', 'The passwords do not match.');
  if (!accountMatches(active.userId)) return finish('error', wrongAccount);
  if (Date.now() >= active.expiresAt) return finish('error', linkExpired);

  show('saving');
  try {
    // Revalidate the recovery identity with Auth immediately before mutation.
    const { data, error } = await active.auth.getUser();
    if (isAuthRetryableFetchError(error)) {
      return show('ready', 'Could not verify your session. Check your connection and try again.');
    }
    if (error || !data.user) return finish('error', linkExpired);
    if (data.user.id !== active.userId || !accountMatches(active.userId)) return finish('error', wrongAccount);
    if (Date.now() >= active.expiresAt) return finish('error', linkExpired);
    const result = await active.auth.updateUser({ password });
    if (result.error) {
      if (isAuthRetryableFetchError(result.error)) {
        return finish('error', 'The change could not be confirmed. Try signing in with your new password.');
      }
      if (result.error.status === 401 || result.error.code === 'session_not_found') return finish('error', linkExpired);
      if (result.error.code === 'weak_password' || result.error.code === 'same_password') {
        return show('ready', 'Choose a different, stronger password.');
      }
      return finish('error', 'The password could not be updated. Request a new reset email.');
    }
    if (result.data.user.id !== active.userId) return finish('error', wrongAccount);
    finish('done');
  } catch {
    finish('error', 'The password could not be updated. Request a new reset email.');
  }
}
