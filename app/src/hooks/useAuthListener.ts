import { useEffect } from 'react';
import { useAuthStore, clearAllUserStores } from '../store';
import { supabase } from '../services/supabase';
import { apiClient } from '../services/api';
import type { User } from '../types';

export function useAuthListener() {
  const { setUser, setLoading } = useAuthStore();

  useEffect(() => {
    if (!supabase) {
      setUser(null);
      setLoading(false);
      return;
    }

    let cancelled = false;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (session?.user) {
        const previous = useAuthStore.getState().user;
        if (previous && previous.id !== session.user.id) {
          apiClient.abortAll();
          clearAllUserStores();
        }
        setUser({
          id: session.user.id,
          email: session.user.email!,
          display_name: session.user.user_metadata?.display_name ?? null,
          avatar_url: session.user.user_metadata?.avatar_url ?? null,
          created_at: session.user.created_at,
        });
      } else {
        apiClient.abortAll();
        clearAllUserStores();
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [setUser, setLoading]);
}
