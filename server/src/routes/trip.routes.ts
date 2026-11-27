import { Router } from 'express';
import { z } from 'zod';
import {
  destinationQuery,
  invitationResponseSchema,
  myTripsQuery,
  tripCreateSchema,
  tripDiscoveryQuery,
  tripInviteSchema,
  tripUpdateSchema,
  type TripCreateInput,
  type TripUpdateInput,
} from '@wandermatch/shared';
import { optionalAuth, requireAuth, requireVerified, uid } from '../middleware/auth';
import { sensitiveLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import * as destinations from '../services/destination.service';
import * as trips from '../services/trip.service';
import { Destination } from '../models';
import { body, created, handler, notFound, ok, param, query } from '../utils/http';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** /api/trips */
export const tripRoutes = Router();
tripRoutes.get(
  '/discover',
  optionalAuth,
  validate({ query: tripDiscoveryQuery }),
  handler(async (req, res) => {
    const { items, meta } = await trips.discoverTrips(req.auth?.userId ?? null, query<any>(req));
    ok(res, items, 'Trips found', 200, meta);
  }),
);
tripRoutes.get(
  '/',
  requireAuth,
  validate({ query: myTripsQuery }),
  handler(async (req, res) => {
    const { items, meta } = await trips.listMyTrips(uid(req), query<any>(req));
    ok(res, items, 'Your trips', 200, meta);
  }),
);
tripRoutes.get(
  '/invitations',
  requireAuth,
  handler(async (req, res) => ok(res, await trips.listInvitations(uid(req)))),
);
tripRoutes.get(
  '/saved',
  requireAuth,
  handler(async (req, res) => ok(res, await trips.listSavedTrips(uid(req)))),
);
tripRoutes.post(
  '/',
  requireAuth,
  validate({ body: tripCreateSchema }),
  handler(async (req, res) =>
    created(res, await trips.createTrip(uid(req), body<TripCreateInput>(req)), 'Trip created'),
  ),
);
tripRoutes.get(
  '/:tripId',
  optionalAuth,
  validate(),
  handler(async (req, res) => ok(res, await trips.getTrip(param(req, 'tripId'), req.auth?.userId ?? null))),
);
tripRoutes.patch(
  '/:tripId',
  requireAuth,
  validate({ body: tripUpdateSchema }),
  handler(async (req, res) =>
    ok(res, await trips.updateTrip(param(req, 'tripId'), uid(req), body<TripUpdateInput>(req)), 'Trip updated'),
  ),
);
tripRoutes.delete(
  '/:tripId',
  requireAuth,
  validate(),
  handler(async (req, res) => {
    await trips.deleteTrip(param(req, 'tripId'), uid(req));
    ok(res, null, 'Trip deleted');
  }),
);
tripRoutes.post(
  '/:tripId/duplicate',
  requireAuth,
  validate(),
  handler(async (req, res) =>
    created(res, await trips.duplicateTrip(param(req, 'tripId'), uid(req)), 'Trip duplicated as a draft'),
  ),
);
tripRoutes.get(
  '/:tripId/activity',
  requireAuth,
  validate({ query: z.object({ area: z.enum(['TRIP', 'MEMBERS', 'ITINERARY', 'EXPENSES']).optional() }) }),
  handler(async (req, res) =>
    ok(res, await trips.getTripActivity(param(req, 'tripId'), uid(req), query<{ area?: string }>(req).area)),
  ),
);
tripRoutes.post(
  '/:tripId/save',
  requireAuth,
  validate(),
  handler(async (req, res) => {
    await trips.saveItem(uid(req), 'TRIP', param(req, 'tripId'));
    ok(res, null, 'Trip saved');
  }),
);
tripRoutes.delete(
  '/:tripId/save',
  requireAuth,
  validate(),
  handler(async (req, res) => {
    await trips.unsaveItem(uid(req), 'TRIP', param(req, 'tripId'));
    ok(res, null, 'Trip removed from saved');
  }),
);

/** /api/trip-members */
export const tripMemberRoutes = Router();
tripMemberRoutes.use(requireAuth);
tripMemberRoutes.post(
  '/:tripId/invite',
  sensitiveLimiter,
  requireVerified,
  validate({ body: tripInviteSchema }),
  handler(async (req, res) => {
    await trips.inviteMember(param(req, 'tripId'), uid(req), body<{ email: string }>(req).email);
    ok(res, null, 'If that email belongs to a WanderMatch traveller, they will receive your invitation.');
  }),
);
tripMemberRoutes.post(
  '/:tripId/respond',
  validate({ body: invitationResponseSchema }),
  handler(async (req, res) => {
    const accept = body<{ accept: boolean }>(req).accept;
    ok(
      res,
      await trips.respondToInvitation(param(req, 'tripId'), uid(req), accept),
      accept ? 'You joined the trip' : 'Invitation declined',
    );
  }),
);
tripMemberRoutes.post(
  '/:tripId/leave',
  validate(),
  handler(async (req, res) => {
    await trips.leaveTrip(param(req, 'tripId'), uid(req));
    ok(res, null, 'You left the trip');
  }),
);
tripMemberRoutes.delete(
  '/:tripId/members/:userId',
  validate(),
  handler(async (req, res) => {
    await trips.removeMember(param(req, 'tripId'), uid(req), param(req, 'userId'));
    ok(res, null, 'Member removed');
  }),
);

/** /api/destinations */
export const destinationRoutes = Router();
destinationRoutes.get(
  '/',
  optionalAuth,
  validate({ query: destinationQuery }),
  handler(async (req, res) => {
    const { items, meta } = await destinations.listDestinations(req.auth?.userId ?? null, query<any>(req));
    ok(res, items, 'Destinations found', 200, meta);
  }),
);
destinationRoutes.get(
  '/countries',
  handler(async (_req, res) => ok(res, await destinations.listCountries())),
);
destinationRoutes.get(
  '/saved',
  requireAuth,
  handler(async (req, res) => ok(res, await destinations.listSavedDestinations(uid(req)))),
);
destinationRoutes.get(
  '/recommended',
  requireAuth,
  handler(async (req, res) => ok(res, await destinations.recommendDestinations(uid(req)))),
);
destinationRoutes.get(
  '/:idOrSlug',
  optionalAuth,
  validate({ rawParams: ['idOrSlug'] }),
  handler(async (req, res) => {
    const key = param(req, 'idOrSlug');
    if (!/^[a-z0-9-]{1,120}$/i.test(key)) throw notFound('Destination');
    ok(res, await destinations.getDestination(key, req.auth?.userId ?? null));
  }),
);
destinationRoutes.get(
  '/:destinationId/trips',
  optionalAuth,
  validate(),
  handler(async (req, res) => {
    const dest = await Destination.findById(param(req, 'destinationId')).select('key').lean();
    if (!dest) throw notFound('Destination');
    const { items, meta } = await trips.discoverTrips(req.auth?.userId ?? null, {
      page: 1,
      limit: 6,
      destinationKey: dest.key,
    });
    ok(res, items, 'Related trips', 200, meta);
  }),
);
destinationRoutes.post(
  '/:destinationId/save',
  requireAuth,
  validate(),
  handler(async (req, res) => {
    await trips.saveItem(uid(req), 'DESTINATION', param(req, 'destinationId'));
    ok(res, null, 'Destination saved');
  }),
);
destinationRoutes.delete(
  '/:destinationId/save',
  requireAuth,
  validate(),
  handler(async (req, res) => {
    await trips.unsaveItem(uid(req), 'DESTINATION', param(req, 'destinationId'));
    ok(res, null, 'Destination removed from saved');
  }),
);
