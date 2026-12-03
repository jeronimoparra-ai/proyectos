import { fromByteArray } from 'base64-js';
import { CryptoDigestAlgorithm, digest, getRandomValues } from 'expo-crypto';

// auth-js reads Web Crypto globals when resetPasswordForEmail runs. Hermes can
// lack them, in which case auth-js would use Math.random and plain PKCE.
export function ensureRecoveryCrypto() {
  if (!globalThis.crypto) {
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {} });
  }
  if (!globalThis.crypto.getRandomValues) {
    Object.defineProperty(globalThis.crypto, 'getRandomValues', { value: getRandomValues });
  }
  if (!globalThis.crypto.subtle?.digest) {
    if (!globalThis.crypto.subtle) {
      Object.defineProperty(globalThis.crypto, 'subtle', { value: {} });
    }
    Object.defineProperty(globalThis.crypto.subtle, 'digest', {
      value: (algorithm: AlgorithmIdentifier, bytes: BufferSource) => {
        const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
        if (name.toUpperCase() !== 'SHA-256') throw new Error('Unsupported digest');
        return digest(CryptoDigestAlgorithm.SHA256, bytes);
      },
    });
  }
  if (typeof globalThis.btoa !== 'function') {
    globalThis.btoa = value => fromByteArray(Uint8Array.from(value, char => {
      const byte = char.charCodeAt(0);
      if (byte > 255) throw new TypeError('Expected binary data');
      return byte;
    }));
  }
  if (typeof TextEncoder !== 'function') {
    throw new Error('Secure password recovery unavailable');
  }
}
