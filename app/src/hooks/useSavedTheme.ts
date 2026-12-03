import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAppStore } from '../store/useAppStore';
import type { ColorScheme } from '../types';

export function syncThemePreference(storage: Pick<typeof AsyncStorage, 'getItem' | 'setItem'>) {
  const key = 'appearance.theme';
  let active = true;
  let changed = false;
  let restoring = false;
  let write = Promise.resolve();
  const unsubscribe = useAppStore.subscribe((state, previous) => {
    if (restoring || state.colorScheme === previous.colorScheme) return;
    changed = true;
    const value = state.colorScheme;
    write = write.then(() => storage.setItem(key, value)).catch(() => {});
  });
  void storage.getItem(key).then((value: string | null) => {
    if (!active || changed || !isTheme(value)) return;
    restoring = true;
    useAppStore.getState().setColorScheme(value);
    restoring = false;
  }).catch(() => {});
  return () => { active = false; unsubscribe(); };
}

function isTheme(value: string | null): value is ColorScheme {
  return value === 'system' || value === 'dark' || value === 'light';
}

export function useSavedTheme() {
  useEffect(() => syncThemePreference(AsyncStorage), []);
}
