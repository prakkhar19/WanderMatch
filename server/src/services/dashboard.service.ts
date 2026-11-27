import type { DashboardDTO } from '@wandermatch/shared';
import { Match, MatchRequest, Trip, TripMembership } from '../models';
import { totalUnreadMessages } from './chat.service';
import { recommendDestinations } from './destination.service';
import { unreadCount } from './notification.service';
import { listInvitations, toTripDTO } from './trip.service';
import { PUBLIC_USER_FIELDS } from './user.service';

export async function getDashboard(userId: string): Promise<DashboardDTO> {
  const memberships = await TripMembership.find({ user: userId, status: 'ACTIVE' }).select('trip role status').lean();
  const tripIds = memberships.map((m) => m.trip);
  const byTrip = new Map(memberships.map((m) => [String(m.trip), m]));
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const [
    upcoming,
    activeRequests,
    pendingProposals,
    mutualMatches,
    unreadNotifications,
    unreadMessages,
    pendingInvitations,
    recommendedDestinations,
  ] = await Promise.all([
    Trip.find({ _id: { $in: tripIds }, endDate: { $gte: today }, status: { $nin: ['CANCELLED', 'COMPLETED'] } })
      .populate({ path: 'creator', select: PUBLIC_USER_FIELDS })
      .sort({ startDate: 1 })
      .limit(4)
      .lean(),
    MatchRequest.countDocuments({ user: userId, status: { $in: ['SEARCHING', 'PROPOSED'] } }),
    Match.countDocuments({
      status: { $in: ['PENDING_ACCEPTANCE', 'PARTIALLY_ACCEPTED'] },
      participants: { $elemMatch: { user: userId, decision: 'PENDING' } },
    }),
    Match.countDocuments({ 'participants.user': userId, status: 'MUTUALLY_ACCEPTED' }),
    unreadCount(userId),
    totalUnreadMessages(userId),
    listInvitations(userId),
    recommendDestinations(userId, 4),
  ]);
  return {
    upcomingTrips: upcoming.map((t) => toTripDTO(t, { membership: byTrip.get(String(t._id)) ?? null })),
    counts: {
      trips: tripIds.length,
      activeRequests,
      pendingProposals,
      mutualMatches,
      unreadNotifications,
      unreadMessages,
    },
    pendingInvitations,
    recommendedDestinations,
  };
}
