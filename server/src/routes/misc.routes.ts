import { Router } from 'express';
import { z } from 'zod';
import {
  adminListQuery,
  adminReportUpdateSchema,
  adminTripModerationSchema,
  adminUserStatusSchema,
  contactSchema,
  paginationQuery,
  reportCreateSchema,
  type ReportCreateInput,
} from '@wandermatch/shared';
import { ContactMessage } from '../models';
import { optionalAuth, requireAdmin, requireAuth, uid } from '../middleware/auth';
import { sensitiveLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import * as admin from '../services/admin.service';
import * as notifications from '../services/notification.service';
import * as safety from '../services/safety.service';
import { body, created, handler, notFound, ok, param, query } from '../utils/http';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** /api/notifications */
export const notificationRoutes = Router();
notificationRoutes.use(requireAuth);
notificationRoutes.get(
  '/',
  validate({ query: paginationQuery.extend({ unread: z.enum(['true', 'false']).optional() }) }),
  handler(async (req, res) => {
    const q = query<{ page: number; limit: number; unread?: string }>(req);
    const { items, meta } = await notifications.listNotifications(uid(req), q.page, q.limit, q.unread === 'true');
    ok(res, items, 'Notifications', 200, meta);
  }),
);
notificationRoutes.get(
  '/unread-count',
  handler(async (req, res) => ok(res, { count: await notifications.unreadCount(uid(req)) })),
);
notificationRoutes.post(
  '/read-all',
  handler(async (req, res) =>
    ok(res, { updated: await notifications.markAllRead(uid(req)) }, 'All notifications marked as read'),
  ),
);
notificationRoutes.post(
  '/:notificationId/read',
  validate(),
  handler(async (req, res) => {
    if (!(await notifications.markRead(uid(req), param(req, 'notificationId')))) throw notFound('Notification');
    ok(res, null, 'Notification marked as read');
  }),
);

/** /api/reports (+ the public contact form) */
export const reportRoutes = Router();
reportRoutes.post(
  '/',
  requireAuth,
  sensitiveLimiter,
  validate({ body: reportCreateSchema }),
  handler(async (req, res) =>
    created(
      res,
      await safety.createReport(uid(req), body<ReportCreateInput>(req)),
      'Thank you. Our team will review your report. The other person is not told who reported them.',
    ),
  ),
);
reportRoutes.post(
  '/contact',
  optionalAuth,
  sensitiveLimiter,
  validate({ body: contactSchema }),
  handler(async (req, res) => {
    await ContactMessage.create({ ...body<z.infer<typeof contactSchema>>(req), user: req.auth?.userId ?? null });
    created(res, null, 'Thanks for getting in touch. Your message has been recorded and our team will review it.');
  }),
);

/** /api/admin — every route requires an authenticated ADMIN. */
export const adminRoutes = Router();
adminRoutes.use(requireAuth, requireAdmin);
const paged = (fn: (q: any) => Promise<{ items: unknown[]; meta: any }>) =>
  handler(async (req, res) => {
    const { items, meta } = await fn(query<any>(req));
    ok(res, items, 'OK', 200, meta);
  });
adminRoutes.get(
  '/overview',
  handler(async (_req, res) => ok(res, await admin.getOverview())),
);
adminRoutes.get(
  '/analytics',
  handler(async (_req, res) => ok(res, await admin.getAnalytics())),
);
adminRoutes.get('/users', validate({ query: adminListQuery }), paged(admin.listUsers));
adminRoutes.get(
  '/users/:userId',
  validate(),
  handler(async (req, res) => ok(res, await admin.getUser(param(req, 'userId')))),
);
adminRoutes.patch(
  '/users/:userId/status',
  validate({ body: adminUserStatusSchema }),
  handler(async (req, res) => {
    const input = body<z.infer<typeof adminUserStatusSchema>>(req);
    ok(
      res,
      await admin.setUserStatus(uid(req), param(req, 'userId'), input.status, input.reason, req.ip ?? ''),
      'Account status updated',
    );
  }),
);
adminRoutes.get('/trips', validate({ query: adminListQuery }), paged(admin.listTrips));
adminRoutes.patch(
  '/trips/:tripId/moderation',
  validate({ body: adminTripModerationSchema }),
  handler(async (req, res) => {
    const input = body<z.infer<typeof adminTripModerationSchema>>(req);
    await admin.moderateTrip(uid(req), param(req, 'tripId'), input.hidden, input.reason, req.ip ?? '');
    ok(res, null, input.hidden ? 'Trip hidden from discovery' : 'Trip restored to discovery');
  }),
);
adminRoutes.get('/matches', validate({ query: adminListQuery }), paged(admin.listMatches));
adminRoutes.get('/reports', validate({ query: adminListQuery }), paged(admin.listReports));
adminRoutes.patch(
  '/reports/:reportId',
  validate({ body: adminReportUpdateSchema }),
  handler(async (req, res) =>
    ok(res, await admin.updateReport(uid(req), param(req, 'reportId'), body<any>(req), req.ip ?? ''), 'Report updated'),
  ),
);
adminRoutes.get('/audit-logs', validate({ query: paginationQuery }), paged(admin.listAuditLogs));
