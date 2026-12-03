import { beforeEach, expect, it, vi } from 'vitest';
import { syncThemePreference } from '../src/hooks/useSavedTheme';
import { useAppStore } from '../src/store/useAppStore';
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));

beforeEach(() => useAppStore.getState().setColorScheme('system'));

it('restores appearance without rewriting the stored preference', async () => {
  const storage = { getItem: vi.fn().mockResolvedValue('dark'), setItem: vi.fn() };
  const stop = syncThemePreference(storage);
  await vi.waitFor(() => expect(useAppStore.getState().colorScheme).toBe('dark'));
  expect(storage.setItem).not.toHaveBeenCalled();
  stop();
});

it('keeps a manual selection made while the preference is being read', async () => {
  let finish!: (value: string) => void;
  const storage = { getItem: vi.fn(() => new Promise<string>(resolve => { finish = resolve; })), setItem: vi.fn() };
  const stop = syncThemePreference(storage);
  useAppStore.getState().setColorScheme('light');
  finish('dark');
  await vi.waitFor(() => expect(storage.setItem).toHaveBeenCalledWith('appearance.theme', 'light'));
  expect(useAppStore.getState().colorScheme).toBe('light');
  stop();
});
