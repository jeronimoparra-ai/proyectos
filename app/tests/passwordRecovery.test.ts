/// <reference types="node" />
import { createHash, randomFillSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseRecoveryLink, recoveryRedirect } from '../src/services/recoveryLink';

const native = vi.hoisted(() => ({
  secure: new Map<string, string>(),
  random: vi.fn(),
  digest: vi.fn(),
  initial: vi.fn(),
  subscribe: vi.fn(),
}));

vi.mock('react-native-url-polyfill/auto', () => ({}));
vi.mock('react-native', () => ({
  Linking: { getInitialURL: native.initial, addEventListener: native.subscribe },
}));
vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  setItemAsync: async (k: string, v: string) => { native.secure.set(k, v); },
  getItemAsync: async (k: string) => native.secure.get(k) ?? null,
  deleteItemAsync: async (k: string) => { native.secure.delete(k); },
}));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: async (_: string, s: string) => createHash('sha256').update(s).digest('hex'),
  digest: native.digest,
  getRandomValues: native.random,
}));

const base = 'https://recovery.invalid';
const email = 'fixture@example.invalid';
const user = { id: 'fixture-id', email };
const callback = recoveryRedirect + '?code=fixture-code';
const secret = 'fixture-password';
const expiry = () => Math.floor(Date.now() / 1000) + 3600;
const session = () => ({
  access_token: 'fixture-access', refresh_token: 'fixture-refresh', expires_in: 3600,
  token_type: 'bearer', expires_at: expiry(), user,
});
const response = (data: unknown, status = 200) => Promise.resolve(Response.json(data, { status }));
const transport = vi.fn<typeof fetch>();

async function launch() {
  vi.resetModules();
  return import('../src/store/usePasswordRecovery');
}

beforeEach(() => {
  vi.clearAllMocks();
  native.secure.clear();
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', base);
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY', 'fixture-key');
  vi.stubGlobal('crypto', undefined); // Hermes without a Web Crypto implementation
  native.random.mockImplementation((out: Uint32Array) => randomFillSync(out));
  native.digest.mockImplementation(async (_: string, bytes: Uint8Array) => {
    const digest = createHash('sha256').update(bytes).digest();
    return Uint8Array.from(digest).buffer;
  });
  vi.stubGlobal('fetch', transport);
  transport.mockReset().mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.origin !== base) throw new Error('Unexpected test origin');
    if (url.pathname === '/auth/v1/recover' && init?.method === 'POST') return response({});
    if (url.pathname === '/auth/v1/token' && init?.method === 'POST') return response(session());
    if (url.pathname === '/auth/v1/user' && ['GET', 'PUT'].includes(init?.method ?? '')) return response(user);
    throw new Error('Unexpected SDK call');
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('official SDK recovery', () => {
  it('persists the SDK verifier across restarts and uses native randomness and S256', async () => {
    vi.stubGlobal('btoa', undefined);
    let flow = await launch();
    await flow.requestPasswordReset(email.toUpperCase());
    expect(native.random).toHaveBeenCalledOnce();
    expect(native.random.mock.calls[0][0]).toBeInstanceOf(Uint32Array);
    expect(native.digest).toHaveBeenCalledOnce();
    expect(transport).toHaveBeenCalledTimes(1);
    expect(new URL(String(transport.mock.calls[0][0])).searchParams.get('redirect_to')).toBe(recoveryRedirect);
    const request = JSON.parse(String(transport.mock.calls[0][1]?.body));
    expect(request.code_challenge_method).toBe('s256');
    expect(native.secure.size).toBe(1);
    const record = [...native.secure.values()][0];
    expect(record.toLowerCase()).not.toContain(email);
    const [verifier, purpose] = JSON.parse(JSON.parse(record).verifier).split('/');
    expect(purpose).toBe('recovery');
    expect(request.code_challenge).toBe(createHash('sha256').update(verifier).digest('base64url'));

    flow = await launch();
    await Promise.all([flow.handleRecoveryLink(callback), flow.handleRecoveryLink(callback)]);
    expect(flow.usePasswordRecovery.getState().phase).toBe('ready');
    expect(native.secure.size).toBe(0); // no durable recovery session or refresh token
    const [exchangeUrl, exchangeInit] = transport.mock.calls[1];
    expect(new URL(String(exchangeUrl)).searchParams.get('grant_type')).toBe('pkce');
    expect(JSON.parse(String(exchangeInit?.body))).toEqual({ auth_code: 'fixture-code', code_verifier: verifier });

    await Promise.all([flow.completeRecovery(secret, secret), flow.completeRecovery(secret, secret)]);
    expect(flow.usePasswordRecovery.getState().phase).toBe('done');
    expect(transport.mock.calls.map(([, init]) => init?.method)).toEqual(['POST', 'POST', 'GET', 'PUT']);
    expect(new Headers(transport.mock.calls[3][1]?.headers).get('authorization')).toBe('Bearer fixture-access');
    expect(JSON.parse(String(transport.mock.calls[3][1]?.body)).password).toBe(secret);
    flow.dismissRecovery();
    await flow.handleRecoveryLink(callback);
    expect(flow.usePasswordRecovery.getState().phase).toBe('idle');
    expect(transport).toHaveBeenCalledTimes(4);
  });

  it('fails closed if secure randomness is unavailable', async () => {
    native.random.mockImplementation(() => { throw new Error('Unavailable'); });
    await expect((await launch()).requestPasswordReset(email)).rejects.toThrow();
    expect(transport).not.toHaveBeenCalled();
    expect(native.secure.size).toBe(0);
  });

  it('requires a pending local request and rejects an expired or mismatched recovery', async () => {
    const flow = await launch();
    await flow.handleRecoveryLink(callback);
    expect(flow.usePasswordRecovery.getState().phase).toBe('error');
    expect(transport).not.toHaveBeenCalled();
    flow.dismissRecovery();
    await flow.requestPasswordReset(email);
    transport.mockImplementationOnce(() => response({ error_code: 'flow_state_expired' }, 403));
    await flow.handleRecoveryLink(callback + '-expired');
    expect(flow.usePasswordRecovery.getState().message).toMatch(/expired/);
    transport.mockImplementationOnce(() => response({ ...session(), user: { id: 'other', email: 'other@example.invalid' } }));
    await flow.handleRecoveryLink(callback + '-other');
    expect(flow.usePasswordRecovery.getState().message).toMatch(/different account/);
    await flow.completeRecovery(secret, secret);
    expect(transport.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(0);
  });

  it('keeps the ordinary client and a signed-in different account untouched', async () => {
    const flow = await launch();
    const ordinary = { ...session(), user: { ...user, id: 'signed-in-fixture' } };
    const ordinaryKey = 'sb-recovery-auth-token';
    native.secure.set(ordinaryKey, JSON.stringify(ordinary));
    const { supabase } = await import('../src/services/supabase');
    const events: string[] = [];
    const subscription = supabase!.auth.onAuthStateChange(event => { events.push(event); });
    await supabase!.auth.getSession();
    const { useAuthStore } = await import('../src/store/useAuthStore');
    useAuthStore.getState().setUser({ ...ordinary.user, created_at: '', avatar_url: null, display_name: null });
    await flow.requestPasswordReset(email);
    await flow.handleRecoveryLink(callback);
    expect(flow.usePasswordRecovery.getState().message).toMatch(/different account/);
    await flow.completeRecovery(secret, secret);
    expect((await supabase!.auth.getSession()).data.session?.user.id).toBe(ordinary.user.id);
    expect(native.secure.get(ordinaryKey)).toBe(JSON.stringify(ordinary));
    expect(events.filter(event => event !== 'INITIAL_SESSION')).toEqual([]);
    expect(transport).toHaveBeenCalledTimes(2);
    subscription.data.subscription.unsubscribe();
    await supabase!.auth.dispose();
  });

  it('rejects an identity change between exchange and password submission', async () => {
    const flow = await launch();
    await flow.requestPasswordReset(email);
    await flow.handleRecoveryLink(callback);
    transport.mockImplementationOnce(() => response({ ...user, id: 'different-user' }));
    await flow.completeRecovery(secret, secret);
    expect(flow.usePasswordRecovery.getState().message).toMatch(/different account/);
    expect(transport.mock.calls.at(-1)?.[1]?.method).toBe('GET');
  });

  it('rejects an expired session and checks expiry again at submission', async () => {
    const flow = await launch();
    await flow.requestPasswordReset(email);
    transport.mockImplementationOnce(() => response({ ...session(), expires_at: 1 }));
    await flow.handleRecoveryLink(callback);
    expect(flow.usePasswordRecovery.getState().message).toMatch(/expired/);
    flow.dismissRecovery();
    await flow.requestPasswordReset(email);
    await flow.handleRecoveryLink(callback + '-new');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 4_000_000);
    await flow.completeRecovery(secret, secret);
    expect(flow.usePasswordRecovery.getState().message).toMatch(/expired/);
    expect(transport).toHaveBeenCalledTimes(4);
  });

  it('allows retry after an unavailable identity check without sending a password', async () => {
    const flow = await launch();
    await flow.requestPasswordReset(email);
    await flow.handleRecoveryLink(callback);
    transport.mockImplementationOnce(async () => response({}, 503));
    await flow.completeRecovery(secret, secret);
    expect(flow.usePasswordRecovery.getState().phase).toBe('ready');
    expect(transport.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
    expect(transport.mock.calls.at(-1)?.[1]?.signal).toBeInstanceOf(AbortSignal);
    await flow.completeRecovery(secret, secret);
    expect(flow.usePasswordRecovery.getState().phase).toBe('done');
  });

  it('allows a policy retry, validates confirmation, and discards a cancelled session', async () => {
    const flow = await launch();
    await flow.requestPasswordReset(email);
    await flow.handleRecoveryLink(callback);
    await flow.completeRecovery('short', 'short');
    expect(flow.usePasswordRecovery.getState().message).toMatch(/8 characters/);
    await flow.completeRecovery(secret, 'different');
    expect(flow.usePasswordRecovery.getState().message).toMatch(/match/);
    expect(transport).toHaveBeenCalledTimes(2);
    transport.mockImplementationOnce(() => response(user))
      .mockImplementationOnce(() => response({ error_code: 'same_password' }, 422));
    await flow.completeRecovery(secret, secret);
    expect(flow.usePasswordRecovery.getState().phase).toBe('ready');
    flow.dismissRecovery();
    await flow.completeRecovery(secret, secret);
    expect(flow.usePasswordRecovery.getState().phase).toBe('idle');
    expect(transport).toHaveBeenCalledTimes(4);
  });
});

describe('recovery links', () => {
  it.each(['https://reset-password?code=a', recoveryRedirect + '.invalid?code=a',
    recoveryRedirect + '@wrong?code=a', recoveryRedirect + '/other?code=a'])('ignores unrelated URLs (%s)', url => {
    expect(parseRecoveryLink(url)).toBeNull();
  });
  it.each(['', '?code=', '?code=a&code=b', '#access_token=fixture', '?code=a#refresh_token=fixture',
    '?code=a&type=signup', '?code=%00', '?code=bad%ZZ', '?code=a&error=denied'])('rejects malformed callback (%s)', suffix => {
    expect(parseRecoveryLink(recoveryRedirect + suffix)).toEqual({ error: 'invalid' });
  });
  it.each(['?', '#'])('identifies Supabase expiration errors in %s', prefix => {
    expect(parseRecoveryLink(recoveryRedirect + prefix + 'error=access_denied&error_code=otp_expired')).toEqual({ error: 'expired' });
  });

  it.each(['cold', 'warm'])('receives a %s link and deduplicates delivery through RN Linking', async kind => {
    const flow = await launch();
    await flow.requestPasswordReset(email);
    const remove = vi.fn();
    native.subscribe.mockReturnValue({ remove });
    native.initial.mockResolvedValue(kind === 'cold' ? callback : null);
    const { listenForRecoveryLinks } = await import('../src/hooks/useRecoveryLinks');
    const cleanup = listenForRecoveryLinks();
    expect(native.subscribe.mock.calls[0][0]).toBe('url');
    if (kind === 'warm') native.subscribe.mock.calls[0][1]({ url: callback });
    await vi.waitFor(() => expect(flow.usePasswordRecovery.getState().phase).toBe('ready'));
    native.subscribe.mock.calls[0][1]({ url: callback });
    native.subscribe.mock.calls[0][1]({ url: recoveryRedirect + '?code=' });
    expect(flow.usePasswordRecovery.getState().phase).toBe('ready');
    expect(transport).toHaveBeenCalledTimes(2);
    cleanup();
    expect(remove).toHaveBeenCalledOnce();
  });
});
