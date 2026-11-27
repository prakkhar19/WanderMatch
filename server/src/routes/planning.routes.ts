import { Router } from 'express';
import type { z } from 'zod';
import {
  activityCreateSchema,
  activityReorderSchema,
  activityUpdateSchema,
  expenseInputSchema,
  expenseSettleSchema,
  paginationQuery,
  settlementInputSchema,
  type ActivityCreateInput,
  type ExpenseInput,
} from '@wandermatch/shared';
import { requireAuth, uid } from '../middleware/auth';
import { validate } from '../middleware/validate';
import * as expenses from '../services/expense.service';
import * as itinerary from '../services/itinerary.service';
import { body, created, handler, ok, param, query } from '../utils/http';

/** /api/itinerary */
export const itineraryRoutes = Router();
itineraryRoutes.use(requireAuth);
itineraryRoutes.get(
  '/:tripId',
  validate(),
  handler(async (req, res) => ok(res, await itinerary.listActivities(param(req, 'tripId'), uid(req)))),
);
itineraryRoutes.post(
  '/:tripId',
  validate({ body: activityCreateSchema }),
  handler(async (req, res) =>
    created(
      res,
      await itinerary.createActivity(param(req, 'tripId'), uid(req), body<ActivityCreateInput>(req)),
      'Activity added',
    ),
  ),
);
itineraryRoutes.put(
  '/:tripId/reorder',
  validate({ body: activityReorderSchema }),
  handler(async (req, res) => {
    const input = body<z.infer<typeof activityReorderSchema>>(req);
    ok(
      res,
      await itinerary.reorderActivities(param(req, 'tripId'), uid(req), input.day, input.orderedIds),
      'Order saved',
    );
  }),
);
itineraryRoutes.patch(
  '/:tripId/:activityId',
  validate({ body: activityUpdateSchema }),
  handler(async (req, res) =>
    ok(
      res,
      await itinerary.updateActivity(
        param(req, 'tripId'),
        param(req, 'activityId'),
        uid(req),
        body<z.infer<typeof activityUpdateSchema>>(req),
      ),
      'Activity updated',
    ),
  ),
);
itineraryRoutes.delete(
  '/:tripId/:activityId',
  validate(),
  handler(async (req, res) => {
    await itinerary.deleteActivity(param(req, 'tripId'), param(req, 'activityId'), uid(req));
    ok(res, null, 'Activity removed');
  }),
);

/** /api/expenses */
export const expenseRoutes = Router();
expenseRoutes.use(requireAuth);
expenseRoutes.get(
  '/:tripId',
  validate({ query: paginationQuery }),
  handler(async (req, res) => {
    const q = query<{ page: number; limit: number }>(req);
    const { items, meta } = await expenses.listExpenses(param(req, 'tripId'), uid(req), q.page, q.limit);
    ok(res, items, 'Expenses', 200, meta);
  }),
);
expenseRoutes.get(
  '/:tripId/summary',
  validate(),
  handler(async (req, res) => ok(res, await expenses.getSummary(param(req, 'tripId'), uid(req)))),
);
expenseRoutes.post(
  '/:tripId',
  validate({ body: expenseInputSchema }),
  handler(async (req, res) =>
    created(
      res,
      await expenses.createExpense(param(req, 'tripId'), uid(req), body<ExpenseInput>(req)),
      'Expense added',
    ),
  ),
);
expenseRoutes.post(
  '/:tripId/settlements',
  validate({ body: settlementInputSchema }),
  handler(async (req, res) =>
    created(
      res,
      await expenses.recordSettlement(param(req, 'tripId'), uid(req), body<z.infer<typeof settlementInputSchema>>(req)),
      'Settlement recorded. No money was moved by WanderMatch.',
    ),
  ),
);
expenseRoutes.delete(
  '/:tripId/settlements/:settlementId',
  validate(),
  handler(async (req, res) => {
    await expenses.deleteSettlement(param(req, 'tripId'), param(req, 'settlementId'), uid(req));
    ok(res, null, 'Settlement removed');
  }),
);
expenseRoutes.put(
  '/:tripId/:expenseId',
  validate({ body: expenseInputSchema }),
  handler(async (req, res) =>
    ok(
      res,
      await expenses.updateExpense(param(req, 'tripId'), param(req, 'expenseId'), uid(req), body<ExpenseInput>(req)),
      'Expense updated',
    ),
  ),
);
expenseRoutes.patch(
  '/:tripId/:expenseId/settled',
  validate({ body: expenseSettleSchema }),
  handler(async (req, res) => {
    const settled = body<{ settled: boolean }>(req).settled;
    ok(
      res,
      await expenses.setExpenseSettled(param(req, 'tripId'), param(req, 'expenseId'), uid(req), settled),
      settled ? 'Marked as settled' : 'Marked as not settled',
    );
  }),
);
expenseRoutes.delete(
  '/:tripId/:expenseId',
  validate(),
  handler(async (req, res) => {
    await expenses.deleteExpense(param(req, 'tripId'), param(req, 'expenseId'), uid(req));
    ok(res, null, 'Expense removed');
  }),
);
