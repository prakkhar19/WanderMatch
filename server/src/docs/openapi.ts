import { z, type ZodType } from 'zod';
import * as s from '@wandermatch/shared';

/**
 * OpenAPI 3.1 document generated from the same Zod schemas the API validates
 * with, so request bodies in the docs cannot drift from the implementation.
 */
type Route = [
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
  path: string,
  tag: string,
  summary: string,
  opts?: { body?: ZodType; public?: boolean; admin?: boolean; query?: ZodType },
];

const R: Route[] = [
  ['get', '/health', 'System', 'Liveness and database readiness', { public: true }],
  ['get', '/auth/csrf', 'Auth', 'Issue a CSRF token (send it back as X-CSRF-Token)', { public: true }],
  ['post', '/auth/register', 'Auth', 'Create an account (18+)', { body: s.registerSchema, public: true }],
  ['post', '/auth/login', 'Auth', 'Sign in; sets HTTP-only session cookies', { body: s.loginSchema, public: true }],
  ['post', '/auth/logout', 'Auth', 'Sign out and revoke the session', { public: true }],
  ['post', '/auth/refresh', 'Auth', 'Rotate the refresh token and issue a new access token', { public: true }],
  ['get', '/auth/me', 'Auth', 'Current user'],
  ['get', '/auth/session', 'Auth', 'Session probe: current user or null (never 401)', { public: true }],
  ['post', '/auth/verify-email', 'Auth', 'Verify email with a single-use token', { body: s.tokenSchema, public: true }],
  ['post', '/auth/resend-verification', 'Auth', 'Send a new verification link'],
  [
    'post',
    '/auth/forgot-password',
    'Auth',
    'Request a password reset link',
    { body: s.forgotPasswordSchema, public: true },
  ],
  [
    'post',
    '/auth/reset-password',
    'Auth',
    'Set a new password with a reset token',
    { body: s.resetPasswordSchema, public: true },
  ],
  [
    'post',
    '/auth/change-password',
    'Auth',
    'Change password (signs out other devices)',
    { body: s.changePasswordSchema },
  ],
  ['post', '/auth/delete-account', 'Auth', 'Request account deletion', { body: s.deleteAccountSchema }],
  ['get', '/profiles/me', 'Profiles', 'Own profile'],
  ['patch', '/profiles/me', 'Profiles', 'Update profile / complete onboarding', { body: s.profileUpdateSchema }],
  [
    'patch',
    '/profiles/me/settings',
    'Profiles',
    'Update privacy, notification, currency and timezone settings',
    { body: s.settingsSchema },
  ],
  [
    'post',
    '/profiles/me/avatar',
    'Profiles',
    'Upload a profile photo (multipart field "avatar"; JPEG/PNG/WebP ≤ 2 MB)',
  ],
  ['delete', '/profiles/me/avatar', 'Profiles', 'Remove profile photo'],
  ['get', '/profiles/me/dashboard', 'Profiles', 'Dashboard summary'],
  ['get', '/users/me/blocked', 'Users', 'People the caller has blocked'],
  ['get', '/users/{userId}', 'Users', 'Public profile (respects privacy settings and blocks)'],
  ['post', '/users/{userId}/block', 'Users', 'Block a traveller'],
  ['delete', '/users/{userId}/block', 'Users', 'Unblock a traveller'],
  ['get', '/trips', 'Trips', 'Trips the caller is a member of', { query: s.myTripsQuery }],
  ['post', '/trips', 'Trips', 'Create a trip', { body: s.tripCreateSchema }],
  [
    'get',
    '/trips/discover',
    'Trips',
    'Public trip discovery with filters',
    { public: true, query: s.tripDiscoveryQuery },
  ],
  ['get', '/trips/invitations', 'Trips', 'Pending invitations'],
  ['get', '/trips/saved', 'Trips', 'Saved trips'],
  ['get', '/trips/{tripId}', 'Trips', 'Trip details (members: full; others: public trips only)', { public: true }],
  ['patch', '/trips/{tripId}', 'Trips', 'Update or cancel a trip (owner)', { body: s.tripUpdateSchema }],
  ['delete', '/trips/{tripId}', 'Trips', 'Delete a trip (owner)'],
  ['post', '/trips/{tripId}/duplicate', 'Trips', 'Duplicate as a private draft'],
  ['get', '/trips/{tripId}/activity', 'Trips', 'Change history (members)'],
  ['post', '/trips/{tripId}/save', 'Trips', 'Save a trip'],
  ['delete', '/trips/{tripId}/save', 'Trips', 'Unsave a trip'],
  [
    'post',
    '/trip-members/{tripId}/invite',
    'Trip members',
    'Invite by email (owner, group trips)',
    { body: s.tripInviteSchema },
  ],
  [
    'post',
    '/trip-members/{tripId}/respond',
    'Trip members',
    'Accept or decline an invitation',
    { body: s.invitationResponseSchema },
  ],
  ['post', '/trip-members/{tripId}/leave', 'Trip members', 'Leave a trip'],
  [
    'delete',
    '/trip-members/{tripId}/members/{userId}',
    'Trip members',
    'Remove a member or cancel an invitation (owner)',
  ],
  ['get', '/destinations', 'Destinations', 'Search curated destinations', { public: true, query: s.destinationQuery }],
  ['get', '/destinations/countries', 'Destinations', 'Countries with destinations', { public: true }],
  ['get', '/destinations/saved', 'Destinations', 'Saved destinations'],
  ['get', '/destinations/recommended', 'Destinations', 'Destinations ranked by the caller’s interests'],
  ['get', '/destinations/{idOrSlug}', 'Destinations', 'Destination details', { public: true }],
  ['get', '/destinations/{destinationId}/trips', 'Destinations', 'Public trips to a destination', { public: true }],
  ['post', '/destinations/{destinationId}/save', 'Destinations', 'Save a destination'],
  ['delete', '/destinations/{destinationId}/save', 'Destinations', 'Unsave a destination'],
  [
    'post',
    '/matching/requests',
    'Unknown Duo',
    'Create a matching request and run the engine',
    { body: s.matchRequestCreateSchema },
  ],
  ['get', '/matching/requests', 'Unknown Duo', 'Own matching requests'],
  ['get', '/matching/requests/{requestId}', 'Unknown Duo', 'One of the caller’s requests'],
  [
    'get',
    '/matching/requests/{requestId}/candidates',
    'Unknown Duo',
    'Ranked compatible travellers (privacy-safe preview)',
  ],
  ['delete', '/matching/requests/{requestId}', 'Unknown Duo', 'Cancel a request (withdraws any open proposal)'],
  ['get', '/matches', 'Matches', 'Proposals and matches', { query: s.matchListQuery }],
  ['get', '/matches/{matchId}', 'Matches', 'Match details (participants only)'],
  ['post', '/matches/{matchId}/decision', 'Matches', 'Accept or reject a proposal', { body: s.matchDecisionSchema }],
  ['post', '/matches/{matchId}/unmatch', 'Matches', 'End a mutual match and close its chat'],
  ['post', '/matches/{matchId}/complete', 'Matches', 'Mark a mutual match as completed'],
  ['get', '/chat/conversations', 'Chat', 'Conversations (mutual matches only)'],
  ['get', '/chat/{matchId}/messages', 'Chat', 'Paginated message history', { query: s.messageHistoryQuery }],
  [
    'post',
    '/chat/{matchId}/messages',
    'Chat',
    'Send a message (REST fallback for Socket.IO)',
    { body: s.messageSchema },
  ],
  ['post', '/chat/{matchId}/read', 'Chat', 'Mark a conversation as read'],
  ['get', '/itinerary/{tripId}', 'Itinerary', 'List activities (members)'],
  ['post', '/itinerary/{tripId}', 'Itinerary', 'Add an activity', { body: s.activityCreateSchema }],
  ['put', '/itinerary/{tripId}/reorder', 'Itinerary', 'Reorder one day', { body: s.activityReorderSchema }],
  [
    'patch',
    '/itinerary/{tripId}/{activityId}',
    'Itinerary',
    'Edit an activity (optimistic concurrency via "version")',
    { body: s.activityUpdateSchema },
  ],
  ['delete', '/itinerary/{tripId}/{activityId}', 'Itinerary', 'Remove an activity'],
  ['get', '/expenses/{tripId}', 'Expenses', 'List expenses (members)', { query: s.paginationQuery }],
  ['get', '/expenses/{tripId}/summary', 'Expenses', 'Totals, balances and suggested settlements per currency'],
  [
    'post',
    '/expenses/{tripId}',
    'Expenses',
    'Add an expense; shares are computed on the server',
    { body: s.expenseInputSchema },
  ],
  ['put', '/expenses/{tripId}/{expenseId}', 'Expenses', 'Replace an expense', { body: s.expenseInputSchema }],
  [
    'patch',
    '/expenses/{tripId}/{expenseId}/settled',
    'Expenses',
    'Mark an expense settled / not settled',
    { body: s.expenseSettleSchema },
  ],
  ['delete', '/expenses/{tripId}/{expenseId}', 'Expenses', 'Remove an expense'],
  [
    'post',
    '/expenses/{tripId}/settlements',
    'Expenses',
    'Record a settlement (bookkeeping only — no payment is made)',
    { body: s.settlementInputSchema },
  ],
  ['delete', '/expenses/{tripId}/settlements/{settlementId}', 'Expenses', 'Remove a settlement record'],
  ['get', '/notifications', 'Notifications', 'List notifications', { query: s.paginationQuery }],
  ['get', '/notifications/unread-count', 'Notifications', 'Unread count'],
  ['post', '/notifications/read-all', 'Notifications', 'Mark all as read'],
  ['post', '/notifications/{notificationId}/read', 'Notifications', 'Mark one as read'],
  ['post', '/reports', 'Safety', 'Report a user, trip, match or message', { body: s.reportCreateSchema }],
  ['post', '/reports/contact', 'Safety', 'Contact form', { body: s.contactSchema, public: true }],
  ['get', '/admin/overview', 'Admin', 'Headline metrics and 14-day trends', { admin: true }],
  ['get', '/admin/analytics', 'Admin', 'Breakdowns', { admin: true }],
  ['get', '/admin/users', 'Admin', 'Search users', { admin: true, query: s.adminListQuery }],
  ['get', '/admin/users/{userId}', 'Admin', 'Inspect a user', { admin: true }],
  [
    'patch',
    '/admin/users/{userId}/status',
    'Admin',
    'Suspend, ban or restore',
    { admin: true, body: s.adminUserStatusSchema },
  ],
  ['get', '/admin/trips', 'Admin', 'Review trips', { admin: true, query: s.adminListQuery }],
  [
    'patch',
    '/admin/trips/{tripId}/moderation',
    'Admin',
    'Hide/unhide a trip from discovery',
    { admin: true, body: s.adminTripModerationSchema },
  ],
  ['get', '/admin/matches', 'Admin', 'Inspect match records', { admin: true, query: s.adminListQuery }],
  ['get', '/admin/reports', 'Admin', 'Review reports', { admin: true, query: s.adminListQuery }],
  [
    'patch',
    '/admin/reports/{reportId}',
    'Admin',
    'Assign, annotate or resolve a report',
    { admin: true, body: s.adminReportUpdateSchema },
  ],
  ['get', '/admin/audit-logs', 'Admin', 'Administrative audit log', { admin: true, query: s.paginationQuery }],
];

const jsonSchema = (schema: ZodType) => {
  try {
    return z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });
  } catch {
    return { type: 'object' };
  }
};

export function buildOpenApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [method, path, tag, summary, opts = {}] of R) {
    const params = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({
      name: m[1],
      in: 'path',
      required: true,
      schema: { type: 'string' },
    }));
    const queryProps = opts.query
      ? ((jsonSchema(opts.query) as { properties?: Record<string, unknown> }).properties ?? {})
      : {};
    const queryParams = Object.entries(queryProps).map(([name, schema]) => ({
      name,
      in: 'query',
      required: false,
      schema,
    }));
    (paths[path] ??= {})[method] = {
      tags: [tag],
      summary,
      ...(opts.public ? { security: [] } : {}),
      ...(params.length || queryParams.length ? { parameters: [...params, ...queryParams] } : {}),
      ...(opts.body
        ? { requestBody: { required: true, content: { 'application/json': { schema: jsonSchema(opts.body) } } } }
        : {}),
      responses: {
        [method === 'post' ? '200/201' : '200']: {
          description: 'Success',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Success' } } },
        },
        '400': {
          description: 'Validation error',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
        },
        ...(opts.public
          ? {}
          : {
              '401': { description: 'Not signed in' },
              '403': { description: opts.admin ? 'Administrator access required' : 'Not permitted' },
            }),
        '404': { description: 'Not found (also returned for resources the caller may not see)' },
        '429': { description: 'Rate limited' },
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'WanderMatch API',
      version: '1.0.0',
      description:
        'REST API for WanderMatch. Authentication uses HTTP-only cookies. Every state-changing request must send the `X-CSRF-Token` header obtained from `GET /api/auth/csrf`. All amounts are integer minor units with an explicit ISO currency code. Real-time chat and notifications use Socket.IO on the same origin (see docs/architecture.md).',
    },
    servers: [{ url: '/api' }],
    tags: [...new Set(R.map((r) => r[2]))].map((name) => ({ name })),
    components: {
      securitySchemes: {
        cookieAuth: { type: 'apiKey', in: 'cookie', name: 'wm_at' },
        csrf: { type: 'apiKey', in: 'header', name: 'X-CSRF-Token' },
      },
      schemas: {
        Success: {
          type: 'object',
          required: ['success', 'data', 'message'],
          properties: {
            success: { const: true },
            data: {},
            message: { type: 'string' },
            meta: {
              type: 'object',
              properties: {
                page: { type: 'integer' },
                limit: { type: 'integer' },
                total: { type: 'integer' },
                pages: { type: 'integer' },
              },
            },
          },
        },
        Error: {
          type: 'object',
          required: ['success', 'message', 'code'],
          properties: {
            success: { const: false },
            message: { type: 'string' },
            code: { type: 'string', example: 'RESOURCE_NOT_FOUND' },
            errors: {
              type: 'array',
              items: { type: 'object', properties: { path: { type: 'string' }, message: { type: 'string' } } },
            },
          },
        },
      },
    },
    security: [{ cookieAuth: [], csrf: [] }],
    paths,
  };
}
