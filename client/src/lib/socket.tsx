import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { NotificationDTO } from '@wandermatch/shared';
import { useToast } from '@/components/common';
import { useAuth } from '@/features/auth/AuthContext';
import { API_ORIGIN, refreshSession } from './api';

interface SocketValue {
  socket: Socket | null;
  connected: boolean;
  /** Ids of mutual-match partners currently online. */
  online: ReadonlySet<string>;
}
const SocketContext = createContext<SocketValue>({ socket: null, connected: false, online: new Set() });

/**
 * One authenticated Socket.IO connection per signed-in, verified user. The
 * handshake is authorised by the same HTTP-only cookie as the REST API; if the
 * access token has expired the session is refreshed and the socket reconnects.
 */
export function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [online, setOnline] = useState<ReadonlySet<string>>(new Set());
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const enabled = Boolean(user && user.emailVerified);
  const userId = user?.id;

  useEffect(() => {
    if (!enabled) return;
    const s = io(API_ORIGIN || undefined, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnectionDelayMax: 10_000,
    });
    let refreshing = false;

    s.on('connect', () => {
      setConnected(true);
      // Anything missed while offline is re-fetched on (re)connect.
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
    });
    s.on('disconnect', () => setConnected(false));
    s.on('connect_error', async (err) => {
      if (err.message !== 'UNAUTHENTICATED' || refreshing) return;
      refreshing = true;
      const ok = await refreshSession();
      refreshing = false;
      if (ok) s.connect();
    });
    s.on('notification:new', (n: NotificationDTO) => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      if (n.type === 'TRIP_INVITATION') void queryClient.invalidateQueries({ queryKey: ['invitations'] });
      // Do not toast about a conversation the person is already looking at.
      if (n.link && window.location.pathname === n.link) return;
      toastRef.current.info(n.title, n.link ?? undefined);
    });
    s.on('match:updated', ({ matchId }: { matchId: string }) => {
      void queryClient.invalidateQueries({ queryKey: ['matches'] });
      void queryClient.invalidateQueries({ queryKey: ['match', matchId] });
      void queryClient.invalidateQueries({ queryKey: ['requests'] });
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    });
    s.on('chat:activity', () => void queryClient.invalidateQueries({ queryKey: ['conversations'] }));
    s.on('presence', ({ userId: id, online: isOnline }: { userId: string; online: boolean }) => {
      setOnline((prev) => {
        const next = new Set(prev);
        if (isOnline) next.add(id);
        else next.delete(id);
        return next;
      });
    });

    setSocket(s);
    return () => {
      s.removeAllListeners();
      s.disconnect();
      setSocket(null);
      setConnected(false);
      setOnline(new Set());
    };
  }, [enabled, userId, queryClient]);

  const value = useMemo(() => ({ socket, connected, online }), [socket, connected, online]);
  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export const useSocket = () => useContext(SocketContext);
