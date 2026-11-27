import type { AccountStatus, UserRole } from '@wandermatch/shared';

declare global {
  namespace Express {
    interface AuthContext {
      userId: string;
      sessionId: string;
      role: UserRole;
      status: AccountStatus;
      emailVerified: boolean;
    }
    interface Request {
      auth?: AuthContext;
      valid: { body?: unknown; query?: unknown };
    }
  }
}
export {};
