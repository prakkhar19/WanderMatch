import type { Server } from 'socket.io';

/**
 * Thin indirection so services can push real-time events without importing the
 * Socket.IO server (and so they keep working in tests / jobs where none exists).
 */
let io: Server | null = null;
const online = new Map<string, number>();

export const setIo = (server: Server | null) => {
  io = server;
};
export const getIo = () => io;
export const userRoom = (userId: string) => `user:${userId}`;
export const matchRoom = (matchId: string) => `match:${matchId}`;

export function emitToUser(userId: string, event: string, payload: unknown) {
  io?.to(userRoom(userId)).emit(event, payload);
}
export function emitToMatch(matchId: string, event: string, payload: unknown) {
  io?.to(matchRoom(matchId)).emit(event, payload);
}
/** Force everyone out of a chat room (unmatch, block, suspension). */
export function closeMatchRoom(matchId: string, reason: string) {
  if (!io) return;
  io.to(matchRoom(matchId)).emit('chat:closed', { matchId, reason });
  io.in(matchRoom(matchId)).socketsLeave(matchRoom(matchId));
}
export function disconnectUser(userId: string) {
  io?.in(userRoom(userId)).disconnectSockets(true);
}

export function markOnline(userId: string) {
  online.set(userId, (online.get(userId) ?? 0) + 1);
}
export function markOffline(userId: string): boolean {
  const n = (online.get(userId) ?? 1) - 1;
  if (n <= 0) {
    online.delete(userId);
    return true;
  }
  online.set(userId, n);
  return false;
}
export const isOnline = (userId: string) => online.has(userId);
