import { Router } from 'express';
import {
  matchDecisionSchema,
  matchListQuery,
  matchRequestCreateSchema,
  messageHistoryQuery,
  messageSchema,
  type MatchRequestCreateInput,
} from '@wandermatch/shared';
import { requireAuth, requireVerified, uid } from '../middleware/auth';
import { messageLimiter, sensitiveLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import * as chat from '../services/chat.service';
import * as engine from '../services/matching/engine';
import { body, created, handler, ok, param, query } from '../utils/http';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** /api/matching — the caller's own matching requests. */
export const matchingRoutes = Router();
matchingRoutes.use(requireAuth, requireVerified);
matchingRoutes.post(
  '/requests',
  sensitiveLimiter,
  validate({ body: matchRequestCreateSchema }),
  handler(async (req, res) => {
    const result = await engine.createRequest(uid(req), body<MatchRequestCreateInput>(req));
    created(
      res,
      result,
      result.match
        ? 'Request created — we already found a compatible traveller!'
        : 'Request created. We will notify you as soon as we find a compatible traveller.',
    );
  }),
);
matchingRoutes.get(
  '/requests',
  handler(async (req, res) => ok(res, await engine.listMyRequests(uid(req)))),
);
matchingRoutes.get(
  '/requests/:requestId',
  validate(),
  handler(async (req, res) => ok(res, await engine.getRequest(param(req, 'requestId'), uid(req)))),
);
matchingRoutes.get(
  '/requests/:requestId/candidates',
  validate(),
  handler(async (req, res) => ok(res, await engine.getCandidates(param(req, 'requestId'), uid(req)))),
);
matchingRoutes.delete(
  '/requests/:requestId',
  validate(),
  handler(async (req, res) =>
    ok(res, await engine.cancelRequest(param(req, 'requestId'), uid(req)), 'Request cancelled'),
  ),
);

/** /api/matches — proposals and their mutual-consent lifecycle. */
export const matchRoutes = Router();
matchRoutes.use(requireAuth, requireVerified);
matchRoutes.get(
  '/',
  validate({ query: matchListQuery }),
  handler(async (req, res) => {
    const { items, meta } = await engine.listMatches(uid(req), query<any>(req));
    ok(res, items, 'Your matches', 200, meta);
  }),
);
matchRoutes.get(
  '/:matchId',
  validate(),
  handler(async (req, res) => ok(res, await engine.getMatch(param(req, 'matchId'), uid(req)))),
);
matchRoutes.post(
  '/:matchId/decision',
  validate({ body: matchDecisionSchema }),
  handler(async (req, res) => {
    const decision = body<{ decision: 'ACCEPT' | 'REJECT' }>(req).decision;
    const match = await engine.decide(param(req, 'matchId'), uid(req), decision);
    const message =
      match.status === 'MUTUALLY_ACCEPTED'
        ? "It's a mutual match! Chat is now unlocked."
        : decision === 'ACCEPT'
          ? 'You accepted. Chat unlocks if the other traveller accepts too.'
          : 'Proposal declined. We will keep looking.';
    ok(res, match, message);
  }),
);
matchRoutes.post(
  '/:matchId/unmatch',
  validate(),
  handler(async (req, res) =>
    ok(res, await engine.unmatch(param(req, 'matchId'), uid(req)), 'Match ended. Chat is closed.'),
  ),
);
matchRoutes.post(
  '/:matchId/complete',
  validate(),
  handler(async (req, res) =>
    ok(res, await engine.completeMatch(param(req, 'matchId'), uid(req)), 'Trip marked as completed'),
  ),
);

/** /api/chat — REST side of chat (history, fallback send, read receipts). */
export const chatRoutes = Router();
chatRoutes.use(requireAuth, requireVerified);
chatRoutes.get(
  '/conversations',
  handler(async (req, res) => ok(res, await chat.listConversations(uid(req)))),
);
chatRoutes.get(
  '/:matchId/messages',
  validate({ query: messageHistoryQuery }),
  handler(async (req, res) => {
    const q = query<{ before?: string; limit: number }>(req);
    ok(res, await chat.getHistory(param(req, 'matchId'), uid(req), q.before, q.limit));
  }),
);
chatRoutes.post(
  '/:matchId/messages',
  messageLimiter,
  validate({ body: messageSchema }),
  handler(async (req, res) =>
    created(
      res,
      await chat.sendMessage(param(req, 'matchId'), uid(req), body<{ content: string }>(req).content),
      'Message sent',
    ),
  ),
);
chatRoutes.post(
  '/:matchId/read',
  validate(),
  handler(async (req, res) => ok(res, { updated: await chat.markConversationRead(param(req, 'matchId'), uid(req)) })),
);
