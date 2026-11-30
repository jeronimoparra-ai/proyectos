const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/api';

const DEFAULT_TIMEOUT_MS = 15000;

export class ApiTimeoutError extends Error {
  constructor(message = 'Connection failed: the server took too long to respond') {
    super(message);
    this.name = 'TimeoutError';
  }
}

interface RequestOptions extends RequestInit {
  token?: string;
  timeoutMs?: number;
}

class ApiClient {
  private baseUrl: string;
  private activeControllers = new Set<AbortController>();

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  abortAll() {
    for (const controller of this.activeControllers) {
      try {
        controller.abort();
      } catch {
        // Ignore errors during abort
      }
    }
    this.activeControllers.clear();
  }

  private async request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
    const { token, timeoutMs = DEFAULT_TIMEOUT_MS, ...fetchOptions } = options;

    const controller = new AbortController();
    this.activeControllers.add(controller);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;
    if (timeoutMs > 0) {
      timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
    }

    const cancelRequest = () => controller.abort();
    if (options.signal) {
      if (options.signal.aborted) {
        controller.abort();
      } else {
        options.signal.addEventListener('abort', cancelRequest, { once: true });
      }
    }

    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        ...fetchOptions,
        headers,
        signal: controller.signal,
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({ message: 'Request failed' }));
        throw new Error(error?.error?.message ?? error?.message ?? `HTTP ${response.status}`);
      }

      if (response.status === 204) {
        return undefined as T;
      }

      return await response.json();
    } catch (error) {
      if (timedOut) throw new ApiTimeoutError();
      throw error;
    } finally {
      clearTimeout(timeoutId);
      options.signal?.removeEventListener('abort', cancelRequest);
      this.activeControllers.delete(controller);
    }
  }

  get<T>(endpoint: string, token?: string) {
    return this.request<T>(endpoint, { method: 'GET', token });
  }

  post<T>(endpoint: string, body: unknown, token?: string, timeoutMs?: number) {
    return this.request<T>(endpoint, { method: 'POST', body: JSON.stringify(body), token, timeoutMs });
  }

  put<T>(endpoint: string, body: unknown, token?: string) {
    return this.request<T>(endpoint, { method: 'PUT', body: JSON.stringify(body), token });
  }

  patch<T>(endpoint: string, body: unknown, token?: string) {
    return this.request<T>(endpoint, { method: 'PATCH', body: JSON.stringify(body), token });
  }

  delete<T>(endpoint: string, token?: string, body?: unknown) {
    return this.request<T>(endpoint, {
      method: 'DELETE',
      token,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  }
}

export const apiClient = new ApiClient(API_BASE_URL);
