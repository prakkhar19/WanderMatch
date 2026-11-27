import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import type { LoginInput, Me, RegisterInput } from '@wandermatch/shared';
import { api, onSessionExpired, refreshSession } from '@/lib/api';
import { qk } from '@/lib/queryClient';

export type EmailDelivery = 'smtp' | 'dev-outbox' | 'not-configured' | 'failed';
interface Session {
  user: Me;
  emailDelivery: EmailDelivery;
}

interface AuthValue {
  /** null = signed out. While `loading` is true the session is still being resolved. */
  user: Me | null;
  loading: boolean;
  /** How this environment delivers email — lets the UI point at the dev mailbox honestly. */
  emailDelivery: EmailDelivery;
  login: (input: LoginInput) => Promise<Me>;
  register: (input: RegisterInput) => Promise<{ user: Me; message: string }>;
  logout: () => Promise<void>;
  /** Replace the cached user after a profile/settings change. */
  setUser: (user: Me) => void;
  reload: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

async function fetchSession(): Promise<Session | null> {
  // /auth/session never answers 401, so signed-out visitors do not fill the console with errors.
  type Probe = { user: Me | null; emailDelivery: EmailDelivery; canRefresh: boolean };
  let probe = await api.get<Probe>('/auth/session');
  // Access token expired but a refresh cookie exists: rotate once, then ask again.
  if (!probe.user && probe.canRefresh && (await refreshSession())) probe = await api.get<Probe>('/auth/session');
  return probe.user ? { user: probe.user, emailDelivery: probe.emailDelivery } : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: qk.me, queryFn: fetchSession, staleTime: 5 * 60_000, retry: 1 });

  const clear = useCallback(() => {
    queryClient.setQueryData(qk.me, null);
    // Drop every cached private resource so nothing leaks to the next person on this device.
    queryClient.removeQueries({
      predicate: (q) => q.queryKey[0] !== 'me' && q.queryKey[0] !== 'destinations' && q.queryKey[0] !== 'countries',
    });
  }, [queryClient]);

  useEffect(() => onSessionExpired(clear), [clear]);

  const value = useMemo<AuthValue>(() => {
    const session = query.data ?? null;
    return {
      user: session?.user ?? null,
      loading: query.isLoading,
      emailDelivery: session?.emailDelivery ?? 'smtp',
      login: async (input) => {
        const { data } = await api.post<{ user: Me }>('/auth/login', input);
        await queryClient.fetchQuery({ queryKey: qk.me, queryFn: fetchSession, staleTime: 0 });
        return data.user;
      },
      register: async (input) => {
        const { data, message } = await api.post<Session>('/auth/register', input);
        queryClient.setQueryData(qk.me, data);
        return { user: data.user, message };
      },
      logout: async () => {
        try {
          await api.post('/auth/logout');
        } finally {
          clear();
        }
      },
      setUser: (user) =>
        queryClient.setQueryData(qk.me, (old: Session | null | undefined) => ({
          emailDelivery: old?.emailDelivery ?? 'smtp',
          user,
        })),
      reload: async () => {
        await queryClient.invalidateQueries({ queryKey: qk.me });
      },
    };
  }, [query.data, query.isLoading, queryClient, clear]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** For pages behind <RequireAuth>, where a user is guaranteed. */
export function useMe(): Me {
  const { user } = useAuth();
  if (!user) throw new Error('useMe used outside an authenticated route');
  return user;
}
