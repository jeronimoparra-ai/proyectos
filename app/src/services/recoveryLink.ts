export const recoveryRedirect = 'productivityapp://reset-password';

type RecoveryLink = { code: string } | { error: 'expired' | 'invalid' };

export function parseRecoveryLink(raw: string): RecoveryLink | null {
  if (!/^productivityapp:\/\/reset-password\/?(?:[?#]|$)/i.test(raw)) return null;
  const invalid = { error: 'invalid' } as const;
  if (raw.length > 4096 || /\s/.test(raw)) return invalid;
  try {
    const url = new URL(raw);
    const query = url.searchParams;
    const fragment = new URLSearchParams(url.hash.slice(1));
    if ([query, fragment].some(params => params.get('error_code') === 'otp_expired')) {
      return { error: 'expired' };
    }
    const codes = query.getAll('code');
    const types = query.getAll('type');
    if (url.hash || Array.from(query.keys()).some(key => key !== 'code' && key !== 'type') ||
        (types.length && (types.length !== 1 || types[0] !== 'recovery')) ||
        codes.length !== 1 || !/^[\w.~-]{1,512}$/.test(codes[0])) return invalid;
    return { code: codes[0] };
  } catch {
    return invalid;
  }
}
