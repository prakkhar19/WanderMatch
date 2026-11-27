import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  CheckCheck,
  ChevronLeft,
  Flag,
  Lock,
  MessageCircle,
  RotateCcw,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useParams } from 'react-router';
import { LIMITS, type ConversationDTO, type MessageDTO } from '@wandermatch/shared';
import {
  Avatar,
  Button,
  ButtonLink,
  EmptyState,
  ErrorState,
  IconButton,
  ListSkeleton,
  PageHeader,
  Spinner,
} from '@/components/common';
import { useMe } from '@/features/auth/AuthContext';
import { VerifyRequired } from '@/features/matching/shared';
import { ReportDialog } from '@/features/safety/ReportDialog';
import { useTitle } from '@/hooks';
import { ApiError, api } from '@/lib/api';
import { cn, formatTime, timeAgo } from '@/lib/format';
import { qk } from '@/lib/queryClient';
import { useSocket } from '@/lib/socket';

interface HistoryPage {
  messages: MessageDTO[];
  hasMore: boolean;
  nextBefore: string | null;
}
interface Outgoing {
  tempId: string;
  content: string;
  status: 'sending' | 'failed';
  error?: string;
}
type Ack = { ok: boolean; code?: string; message?: unknown };

/** Why the thread cannot be used, mapped from API / socket error codes to friendly copy. */
function closedCopy(code: string | undefined, fallback?: string): string {
  switch (code) {
    case 'CHAT_LOCKED':
      return fallback ?? 'Chat unlocks only after both travellers accept the match.';
    case 'CHAT_BLOCKED':
      return 'You can no longer message this traveller.';
    case 'RESOURCE_NOT_FOUND':
      return 'This conversation is not available.';
    case 'ACCOUNT_RESTRICTED':
      return 'Your account cannot send messages right now.';
    default:
      return fallback ?? 'This conversation is closed.';
  }
}

/** Calendar day of a timestamp in the viewer's timezone (used to group messages by day). */
function dayKey(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
      new Date(iso),
    );
  } catch {
    return iso.slice(0, 10);
  }
}
function dayLabel(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', { timeZone, day: 'numeric', month: 'long', year: 'numeric' }).format(
      new Date(iso),
    );
  } catch {
    return iso.slice(0, 10);
  }
}

/* ------------------------------------------------------------ conversation list */

function ConversationList({
  conversations,
  activeId,
  online,
}: {
  conversations: ConversationDTO[];
  activeId?: string;
  online: ReadonlySet<string>;
}) {
  return (
    <ul className="divide-y divide-ink-100">
      {conversations.map((c) => {
        const isOnline = c.active && (online.has(c.partner.id) || c.partnerOnline);
        return (
          <li key={c.matchId}>
            <Link
              to={`/chat/${c.matchId}`}
              aria-current={activeId === c.matchId ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 px-4 py-3.5 transition hover:bg-ink-50',
                activeId === c.matchId && 'bg-brand-50 hover:bg-brand-50',
              )}
            >
              <span className="relative shrink-0">
                <Avatar user={c.partner} />
                {isOnline && (
                  <span
                    className="absolute right-0 bottom-0 size-3 rounded-full bg-emerald-500 ring-2 ring-white"
                    aria-label="Online"
                    role="img"
                  />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={cn('truncate text-sm text-ink-950', c.unreadCount ? 'font-bold' : 'font-semibold')}>
                    {c.partner.name}
                  </span>
                  {c.lastMessage && (
                    <span className="shrink-0 text-[11px] text-ink-500">{timeAgo(c.lastMessage.createdAt)}</span>
                  )}
                </span>
                <span className="block truncate text-xs text-ink-500">
                  {c.destination}
                  {!c.active && ' · Closed'}
                </span>
                <span
                  className={cn(
                    'mt-0.5 block truncate text-sm',
                    c.unreadCount ? 'font-semibold text-ink-900' : 'text-ink-600',
                  )}
                >
                  {c.lastMessage ? c.lastMessage.content : 'Say hello 👋'}
                </span>
              </span>
              {c.unreadCount > 0 && (
                <span
                  className="shrink-0 rounded-full bg-coral-500 px-2 py-0.5 text-[11px] font-bold text-white"
                  aria-label={`${c.unreadCount} unread messages`}
                >
                  {c.unreadCount}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------------------ thread */

function Thread({ matchId, conversation }: { matchId: string; conversation: ConversationDTO | undefined }) {
  const me = useMe();
  const tz = me.settings.timezone;
  const { socket, connected, online } = useSocket();
  const queryClient = useQueryClient();

  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const [draft, setDraft] = useState('');
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [reportId, setReportId] = useState<string | null>(null);

  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const preserve = useRef<number | null>(null);
  const lastTypingSent = useRef(0);
  const typingTimer = useRef<number | undefined>(undefined);
  const counter = useRef(0);

  const readOnly = Boolean(closed) || conversation?.active === false;

  const append = useCallback((incoming: MessageDTO[]) => {
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const fresh = incoming.filter((m) => !seen.has(m.id));
      return fresh.length ? [...prev, ...fresh] : prev;
    });
  }, []);

  const refreshCounts = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: qk.conversations });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    void queryClient.invalidateQueries({ queryKey: qk.dashboard });
  }, [queryClient]);

  /* Initial history ------------------------------------------------------- */
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setClosed(null);
    try {
      const page = await api.get<HistoryPage>(`/chat/${matchId}/messages`, { limit: 30 });
      setMessages(page.messages);
      setHasMore(page.hasMore);
      setNextBefore(page.nextBefore);
      stickToBottom.current = true;
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    setMessages([]);
    setOutgoing([]);
    setDraft('');
    setPartnerTyping(false);
    void load();
  }, [load]);

  const loadEarlier = async () => {
    if (!nextBefore || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.get<HistoryPage>(`/chat/${matchId}/messages`, { limit: 30, before: nextBefore });
      preserve.current = scroller.current ? scroller.current.scrollHeight - scroller.current.scrollTop : null;
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...page.messages.filter((m) => !seen.has(m.id)), ...prev];
      });
      setHasMore(page.hasMore);
      setNextBefore(page.nextBefore);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoadingMore(false);
    }
  };

  /* Read receipts --------------------------------------------------------- */
  const markRead = useCallback(async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      if (socket?.connected) await socket.timeout(5000).emitWithAck('chat:read', { matchId });
      else await api.post(`/chat/${matchId}/read`);
      refreshCounts();
    } catch {
      /* best effort — unread counts are corrected on the next successful call */
    }
  }, [socket, matchId, refreshCounts]);

  const unreadFromPartner = messages.some((m) => m.senderId !== me.id && !m.readAt);
  useEffect(() => {
    if (loading || loadError || !unreadFromPartner) return;
    void markRead().then(() =>
      setMessages((prev) =>
        prev.map((m) => (m.senderId !== me.id && !m.readAt ? { ...m, readAt: new Date().toISOString() } : m)),
      ),
    );
  }, [loading, loadError, unreadFromPartner, markRead, me.id]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && unreadFromPartner) void markRead();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [markRead, unreadFromPartner]);

  /* Real-time ------------------------------------------------------------- */
  useEffect(() => {
    if (!socket || loadError) return;
    let cancelled = false;
    const join = async () => {
      try {
        const ack = (await socket.timeout(5000).emitWithAck('chat:join', { matchId })) as Ack;
        if (cancelled) return;
        if (!ack.ok) setClosed(closedCopy(ack.code, typeof ack.message === 'string' ? ack.message : undefined));
        else {
          // Catch up on anything sent while we were disconnected.
          const page = await api.get<HistoryPage>(`/chat/${matchId}/messages`, { limit: 30 });
          if (!cancelled) append(page.messages);
        }
      } catch {
        /* not connected yet — the 'connect' handler joins again */
      }
    };
    const onMessage = (m: MessageDTO) => {
      if (m.matchId !== matchId) return;
      stickToBottom.current = true;
      append([m]);
      if (m.senderId !== me.id) setPartnerTyping(false);
    };
    const onTyping = (p: { matchId: string; userId: string; typing: boolean }) => {
      if (p.matchId !== matchId || p.userId === me.id) return;
      setPartnerTyping(p.typing);
      window.clearTimeout(typingTimer.current);
      if (p.typing) typingTimer.current = window.setTimeout(() => setPartnerTyping(false), 4000);
    };
    const onRead = (p: { matchId: string; readerId: string; readAt: string }) => {
      if (p.matchId !== matchId || p.readerId === me.id) return;
      setMessages((prev) => prev.map((m) => (m.senderId === me.id && !m.readAt ? { ...m, readAt: p.readAt } : m)));
    };
    const onClosed = (p: { matchId: string }) => {
      if (p.matchId !== matchId) return;
      setClosed('This match has ended, so the conversation is closed.');
      refreshCounts();
    };
    socket.on('connect', join);
    socket.on('chat:message', onMessage);
    socket.on('chat:typing', onTyping);
    socket.on('chat:read', onRead);
    socket.on('chat:closed', onClosed);
    if (socket.connected) void join();
    return () => {
      cancelled = true;
      window.clearTimeout(typingTimer.current);
      socket.off('connect', join);
      socket.off('chat:message', onMessage);
      socket.off('chat:typing', onTyping);
      socket.off('chat:read', onRead);
      socket.off('chat:closed', onClosed);
      socket.emit('chat:leave', { matchId });
    };
  }, [socket, matchId, me.id, append, refreshCounts, loadError]);

  /* Scrolling ------------------------------------------------------------- */
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (preserve.current != null) {
      el.scrollTop = el.scrollHeight - preserve.current;
      preserve.current = null;
    } else if (stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, outgoing, partnerTyping, loading]);

  /* Sending --------------------------------------------------------------- */
  const deliver = useCallback(
    async (item: Outgoing) => {
      const fail = (error: string) =>
        setOutgoing((list) => list.map((o) => (o.tempId === item.tempId ? { ...o, status: 'failed', error } : o)));
      const done = (m: MessageDTO) => {
        setOutgoing((list) => list.filter((o) => o.tempId !== item.tempId));
        stickToBottom.current = true;
        append([m]);
        void queryClient.invalidateQueries({ queryKey: qk.conversations });
      };
      const viaRest = async () => {
        try {
          const res = await api.post<MessageDTO>(`/chat/${matchId}/messages`, { content: item.content });
          done(res.data);
        } catch (err) {
          if (err instanceof ApiError && err.status === 403) setClosed(closedCopy(err.code, err.message));
          fail(err instanceof ApiError ? err.message : 'Not sent. Check your connection.');
        }
      };
      if (!socket?.connected) return viaRest();
      try {
        const ack = (await socket.timeout(5000).emitWithAck('chat:send', { matchId, content: item.content })) as Ack;
        if (ack.ok && ack.message && typeof ack.message === 'object') return done(ack.message as MessageDTO);
        // The server refused it: sending again over REST would be refused for the same reason.
        if (['CHAT_LOCKED', 'CHAT_BLOCKED', 'RESOURCE_NOT_FOUND', 'ACCOUNT_RESTRICTED'].includes(ack.code ?? ''))
          setClosed(closedCopy(ack.code));
        fail(typeof ack.message === 'string' ? ack.message : 'Not sent.');
      } catch {
        // No acknowledgement (timeout / dropped connection): fall back to HTTP.
        await viaRest();
      }
    },
    [socket, matchId, append, queryClient],
  );

  const send = () => {
    const content = draft.trim();
    if (!content || content.length > LIMITS.messageMax || readOnly) return;
    const item: Outgoing = { tempId: `tmp-${++counter.current}`, content, status: 'sending' };
    stickToBottom.current = true;
    setOutgoing((list) => [...list, item]);
    setDraft('');
    socket?.emit('chat:typing', { matchId, typing: false });
    lastTypingSent.current = 0;
    void deliver(item);
  };
  const retry = (item: Outgoing) => {
    setOutgoing((list) =>
      list.map((o) => (o.tempId === item.tempId ? { ...o, status: 'sending', error: undefined } : o)),
    );
    void deliver(item);
  };

  const onDraft = (value: string) => {
    setDraft(value);
    if (!socket?.connected || readOnly) return;
    const now = Date.now();
    if (value && now - lastTypingSent.current > 2000) {
      lastTypingSent.current = now;
      socket.emit('chat:typing', { matchId, typing: true });
    }
    if (!value) {
      lastTypingSent.current = 0;
      socket.emit('chat:typing', { matchId, typing: false });
    }
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  /* Render ---------------------------------------------------------------- */
  const partner = conversation?.partner;
  const isOnline = Boolean(partner && conversation?.active && (online.has(partner.id) || conversation.partnerOnline));
  const accessError =
    loadError instanceof ApiError && (loadError.status === 403 || loadError.status === 404) ? loadError : null;
  const tooLong = draft.length > LIMITS.messageMax;

  return (
    <section
      aria-label={partner ? `Conversation with ${partner.name}` : 'Conversation'}
      className="flex h-full min-h-0 flex-col"
    >
      <header className="flex items-center gap-3 border-b border-ink-900/8 px-3 py-3 sm:px-5">
        <Link
          to="/chat"
          aria-label="Back to conversations"
          className="inline-flex size-9 items-center justify-center rounded-full text-ink-600 hover:bg-ink-100 lg:hidden"
        >
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        {partner ? (
          <>
            <Avatar user={partner} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-ink-950">{partner.name}</p>
              <p className="truncate text-xs text-ink-500">
                {conversation?.destination}
                {isOnline ? ' · Online' : ''}
                {conversation?.active === false ? ' · Closed' : ''}
              </p>
            </div>
          </>
        ) : (
          <p className="flex-1 font-semibold text-ink-950">Conversation</p>
        )}
        <ButtonLink to={`/matches/${matchId}`} size="sm" variant="outline">
          Match details
        </ButtonLink>
      </header>

      {loading ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner label="Loading messages" />
        </div>
      ) : accessError ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            icon={Lock}
            title={accessError.code === 'CHAT_LOCKED' ? 'This chat is locked' : 'Conversation unavailable'}
            description={closedCopy(accessError.code, accessError.message)}
            action={<ButtonLink to={`/matches/${matchId}`}>View match</ButtonLink>}
            className="border-0 bg-transparent"
          />
        </div>
      ) : loadError ? (
        <div className="flex-1 p-6">
          <ErrorState error={loadError} onRetry={() => void load()} />
        </div>
      ) : (
        <>
          <div
            ref={scroller}
            onScroll={(e) => {
              const el = e.currentTarget;
              stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
            }}
            className="flex-1 space-y-1 overflow-y-auto bg-sand-50/60 px-3 py-4 sm:px-5"
            role="log"
            aria-live="polite"
            aria-label="Messages"
          >
            <p className="mx-auto mb-4 flex max-w-md items-start gap-2 rounded-2xl bg-brand-50 px-3.5 py-2.5 text-xs leading-5 text-brand-900">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                Keep early conversations here, meet first in a public place and never share financial details.{' '}
                <Link to="/safety" className="font-semibold underline">
                  Safety tips
                </Link>
              </span>
            </p>
            {hasMore && (
              <div className="flex justify-center pb-3">
                <Button variant="outline" size="sm" loading={loadingMore} onClick={() => void loadEarlier()}>
                  Load earlier messages
                </Button>
              </div>
            )}
            {messages.length === 0 && outgoing.length === 0 && (
              <p className="py-10 text-center text-sm text-ink-500">No messages yet. Say hello and start planning.</p>
            )}
            {messages.map((m, i) => {
              const mine = m.senderId === me.id;
              const prev = messages[i - 1];
              const next = messages[i + 1];
              const newDay = !prev || dayKey(prev.createdAt, tz) !== dayKey(m.createdAt, tz);
              const grouped =
                !newDay &&
                prev?.senderId === m.senderId &&
                new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
              const lastOfGroup =
                !next ||
                next.senderId !== m.senderId ||
                new Date(next.createdAt).getTime() - new Date(m.createdAt).getTime() >= 5 * 60_000;
              return (
                <div key={m.id}>
                  {newDay && (
                    <p className="my-3 text-center text-[11px] font-semibold tracking-wide text-ink-500 uppercase">
                      <time dateTime={m.createdAt}>{dayLabel(m.createdAt, tz)}</time>
                    </p>
                  )}
                  <div
                    className={cn(
                      'group flex items-end gap-1.5',
                      mine ? 'justify-end' : 'justify-start',
                      grouped ? 'mt-0.5' : 'mt-3',
                    )}
                  >
                    {!mine && (
                      <IconButton
                        label="Report this message"
                        tone="danger"
                        className="order-2 size-7 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100"
                        onClick={() => setReportId(m.id)}
                      >
                        <Flag className="size-3.5" aria-hidden />
                      </IconButton>
                    )}
                    <div className={cn('max-w-[80%] sm:max-w-[70%]', mine ? 'items-end' : 'items-start')}>
                      <p
                        className={cn(
                          'rounded-2xl px-3.5 py-2 text-[15px] leading-6 break-words whitespace-pre-wrap',
                          mine
                            ? 'rounded-br-md bg-brand-600 text-white'
                            : 'rounded-bl-md border border-ink-900/8 bg-white text-ink-900',
                        )}
                      >
                        <span className="sr-only">{mine ? 'You: ' : `${partner?.name ?? 'Partner'}: `}</span>
                        {m.content}
                      </p>
                      {lastOfGroup && (
                        <p
                          className={cn('mt-1 flex items-center gap-1 text-[11px] text-ink-500', mine && 'justify-end')}
                        >
                          <time dateTime={m.createdAt}>{formatTime(m.createdAt, tz)}</time>
                          {mine &&
                            (m.readAt ? (
                              <span className="inline-flex items-center gap-0.5 text-brand-700">
                                <CheckCheck className="size-3.5" aria-hidden />
                                Read
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-0.5">
                                <Check className="size-3.5" aria-hidden />
                                Sent
                              </span>
                            ))}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {outgoing.map((o) => (
              <div key={o.tempId} className="mt-3 flex justify-end">
                <div className="max-w-[80%] sm:max-w-[70%]">
                  <p
                    className={cn(
                      'rounded-2xl rounded-br-md px-3.5 py-2 text-[15px] leading-6 break-words whitespace-pre-wrap',
                      o.status === 'failed'
                        ? 'border border-red-200 bg-red-50 text-red-900'
                        : 'bg-brand-600/60 text-white',
                    )}
                  >
                    {o.content}
                  </p>
                  {o.status === 'sending' ? (
                    <p className="mt-1 text-right text-[11px] text-ink-500">Sending…</p>
                  ) : (
                    <p
                      role="alert"
                      className="mt-1 flex flex-wrap items-center justify-end gap-2 text-[11px] font-medium text-red-700"
                    >
                      <span className="inline-flex items-center gap-1">
                        <AlertCircle className="size-3.5" aria-hidden />
                        {o.error ?? 'Not sent'}
                      </span>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => retry(o)}
                          className="inline-flex items-center gap-1 rounded underline underline-offset-2"
                        >
                          <RotateCcw className="size-3" aria-hidden />
                          Retry
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setOutgoing((list) => list.filter((x) => x.tempId !== o.tempId))}
                        className="rounded underline underline-offset-2"
                      >
                        Discard
                      </button>
                    </p>
                  )}
                </div>
              </div>
            ))}
            {partnerTyping && !readOnly && (
              <p className="mt-3 text-xs text-ink-500 italic">{partner?.name ?? 'Your match'} is typing…</p>
            )}
          </div>

          {readOnly ? (
            <p className="flex items-center justify-center gap-2 border-t border-ink-900/8 bg-ink-50 px-4 py-4 text-center text-sm text-ink-700">
              <Lock className="size-4 shrink-0" aria-hidden />
              {closed ?? 'This trip is completed. The conversation is read-only.'}
            </p>
          ) : (
            <form
              className="border-t border-ink-900/8 bg-white px-3 py-3 sm:px-5"
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              {!connected && <p className="mb-2 text-xs text-amber-800">Reconnecting… messages will still be sent.</p>}
              <div className="flex items-end gap-2">
                <label htmlFor="chat-input" className="sr-only">
                  Message {partner?.name ?? ''}
                </label>
                <textarea
                  id="chat-input"
                  rows={1}
                  value={draft}
                  onChange={(e) => onDraft(e.target.value)}
                  onKeyDown={onKeyDown}
                  placeholder="Write a message…"
                  aria-invalid={tooLong || undefined}
                  aria-describedby="chat-counter"
                  className={cn(
                    'max-h-36 min-h-11 flex-1 resize-none rounded-2xl border bg-white px-4 py-2.5 text-[15px] leading-6 text-ink-900 placeholder:text-ink-400 focus:ring-4 focus:outline-none',
                    tooLong
                      ? 'border-red-400 focus:ring-red-500/15'
                      : 'border-ink-200 focus:border-brand-500 focus:ring-brand-500/15',
                  )}
                />
                <Button
                  type="submit"
                  disabled={!draft.trim() || tooLong}
                  aria-label="Send message"
                  className="size-11 shrink-0 px-0 disabled:bg-ink-200 disabled:text-ink-500 disabled:opacity-100 disabled:shadow-none"
                >
                  <Send className="size-4" aria-hidden />
                </Button>
              </div>
              <p
                id="chat-counter"
                className={cn(
                  'mt-1.5 text-right text-[11px]',
                  tooLong ? 'font-semibold text-red-700' : 'text-ink-400',
                  draft.length < LIMITS.messageMax - 200 && 'sr-only',
                )}
              >
                {draft.length}/{LIMITS.messageMax} characters{tooLong ? ' — too long to send' : ''}
              </p>
            </form>
          )}
        </>
      )}
      {reportId && <ReportDialog open onClose={() => setReportId(null)} targetType="MESSAGE" targetId={reportId} />}
    </section>
  );
}

/* -------------------------------------------------------------------------- page */

export default function ChatPage() {
  const { matchId } = useParams();
  const me = useMe();
  const { online } = useSocket();
  const query = useQuery({
    queryKey: qk.conversations,
    queryFn: () => api.get<ConversationDTO[]>('/chat/conversations'),
    enabled: me.emailVerified,
  });
  const conversations = query.data ?? [];
  const current = conversations.find((c) => c.matchId === matchId);
  useTitle(current ? `Chat with ${current.partner.name}` : 'Chat');

  if (!me.emailVerified) {
    return (
      <>
        <PageHeader title="Chat" />
        <VerifyRequired feature="chat" />
      </>
    );
  }

  const list = query.isLoading ? (
    <div className="p-3">
      <ListSkeleton rows={3} />
    </div>
  ) : query.isError ? (
    <div className="p-3">
      <ErrorState error={query.error} onRetry={() => void query.refetch()} />
    </div>
  ) : conversations.length === 0 ? (
    <EmptyState
      icon={MessageCircle}
      title="No conversations yet"
      description="Chat opens when you and another traveller both accept an Unknown Duo match."
      action={<ButtonLink to="/unknown-duo">Go to Unknown Duo</ButtonLink>}
      className="m-3 border-0 bg-transparent"
    />
  ) : (
    <ConversationList conversations={conversations} activeId={matchId} online={online} />
  );

  return (
    <div className={cn(!matchId && 'pb-0')}>
      <h1 className={cn('mb-5 font-display text-3xl font-bold', matchId && 'sr-only lg:not-sr-only lg:mb-5')}>Chat</h1>
      <div className="grid overflow-hidden rounded-[var(--radius-card)] border border-ink-900/8 bg-white shadow-card lg:h-[calc(100dvh-13rem)] lg:min-h-[28rem] lg:grid-cols-[20rem_1fr]">
        <aside
          aria-label="Conversations"
          className={cn('min-h-0 overflow-y-auto border-ink-900/8 lg:border-r', matchId ? 'hidden lg:block' : 'block')}
        >
          {list}
        </aside>
        <div className={cn('min-h-0', matchId ? 'h-[calc(100dvh-11.5rem)] lg:h-auto' : 'hidden lg:block')}>
          {matchId ? (
            <Thread key={matchId} matchId={matchId} conversation={current} />
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-center">
              <div>
                <MessageCircle className="mx-auto size-10 text-ink-300" aria-hidden />
                <p className="mt-3 font-semibold text-ink-900">Select a conversation</p>
                <p className="mt-1 text-sm text-ink-600">Your messages with mutual matches appear here.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
