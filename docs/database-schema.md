# Database schema

MongoDB with Mongoose. All timestamps are UTC. Indexes are declared in the model files (`server/src/models`) and built at startup (`Model.init()`), so unique constraints exist before traffic is served.

## Collections

### User

`name`, `email` (unique, lower-cased), `passwordHash` (bcrypt, `select: false`), `dateOfBirth`, `avatarUrl`, `emailVerified`, `role` (`USER`/`ADMIN`), `status` (`ACTIVE`/`SUSPENDED`/`BANNED`/`PENDING_DELETION`/`DELETED`), `statusReason`, `onboardingCompleted`, `termsAcceptedAt`, `profile{bio, city, country, languages[], interests[], preferredDestinations[], travelStyle, budgetMinMinor, budgetMaxMinor, tripDuration, accommodation, foodPreference, adventureLevel}`, `privacy{profileVisibility, showAge, showCity, discoverable}`, `notificationPrefs{…}`, `settings{currency, timezone}`, `lastActiveAt`, `deletion{requestedAt, reason, anonymizedAt}`.
Indexes: `email` unique · `status` · `createdAt` · `lastActiveAt` · `deletion.requestedAt` (sparse).

### Session

One per signed-in device: `user`, `refreshHash` (SHA-256 of the current refresh-token id), `previousHash`, `rotatedAt`, `userAgent`, `ip`, `expiresAt`, `revokedAt`, `revokedReason`.
Indexes: `user` · TTL on `expiresAt`.

### Token

Single-use email-verification / password-reset tokens: `user`, `type`, `tokenHash` (unique; only the hash is stored), `expiresAt` (TTL), `usedAt`.

### Destination (curated reference data)

`slug` (unique), `key` (unique, normalised name+country), `name`, `country`, `region`, `regionKey`, `location{lat,lng}`, editorial text, `interests[]`, `estimatedDailyBudget{budget,mid,premium}` (INR minor units, **estimates**), `popular`, `searchText`.
Indexes: `slug`, `key`, `country`, `regionKey`, `interests`, `popular`, `searchText`.

### Trip

`creator`, `title`, `description`, `destination`, `country`, `destinationKey`, `destinationRef`, `imageUrl`, `startDate`, `endDate`, `budgetMinor` + `currency`, `maxTravelers`, `memberCount`, `type` (`SOLO`/`GROUP`/`UNKNOWN_DUO`), `status` (`DRAFT`/`OPEN`/`FULL`/`IN_PROGRESS`/`COMPLETED`/`CANCELLED`), `visibility`, `travelStyle`, `interests[]`, `accommodation`, `match` (set on the shared trip of a mutual match), `moderation{hidden, reason}`.
Indexes: `{creator, startDate}` · `{visibility, status, moderation.hidden, startDate}` (public discovery) · `destinationKey` · `country` · `interests`.

### TripMembership

`trip`, `user`, `role` (`OWNER`/`MEMBER`), `status` (`INVITED`/`ACTIVE`/`DECLINED`/`REMOVED`/`LEFT`), `invitedBy`, `joinedAt`.
Indexes: `{trip, user}` **unique** · `{user, status}`.

### SavedItem

`user`, `kind` (`TRIP`/`DESTINATION`), `itemId`. Index `{user, kind, itemId}` **unique**.

### TripActivity (append-only audit trail)

`trip`, `actor`, `area` (`TRIP`/`MEMBERS`/`ITINERARY`/`EXPENSES`), `action`, `summary`, `metadata`. Index `{trip, area, createdAt}`.

### MatchRequest

`user`, `trip` (the proposal this request belongs to), destination fields incl. `destinationKey`, `regionKey`, `location`, `startDate`, `endDate`, `budgetMinMinor`, `budgetMaxMinor`, `currency`, `interests[]`, `travelStyle`, `accommodation`, `note`, `minOverlapDays`, `discoverable`, `status` (`SEARCHING`/`PROPOSED`/`MATCHED`/`CANCELLED`/`EXPIRED`/`COMPLETED`), `open` (true while searching/proposed/matched), `activeMatch`, `expiresAt`.
Indexes: `{status, destinationKey, startDate, endDate}` and `{status, regionKey, startDate, endDate}` (candidate search) · `{user, status, createdAt}` · `{status, expiresAt}` · `{trip}` **unique where `open: true`** (a trip backs at most one open request).

### Match

`pairKey` (sorted request ids), `userPairKey` (sorted user ids), `participants[2]{user, request, decision, decidedAt}`, `score`, `breakdown`, `explanations[]`, `overlapDays`, `sharedInterests[]`, `status`, `active`, `expiresAt`, `sharedTrip`, `closedReason`, `closedBy`, `lastMessageAt`, `history[]{status, at, note, by}`.
Indexes: `{pairKey}` **unique where `active: true`** · `{userPairKey}` **unique where `active: true`** — the database itself guarantees at most one active match per request pair and per pair of people · `{userPairKey, status, updatedAt}` (cooldown lookups) · `{participants.user, status, updatedAt}` · `{participants.request, active}` · `{status, expiresAt}` (expiry sweep).

### Message

`match`, `sender`, `content` (≤ 2000), `readAt`, `createdAt`. Indexes `{match, _id desc}` (keyset pagination) · `{match, sender, readAt}` (unread counts).

### ItineraryItem

`trip`, `day`, `order`, `title`, `category`, `startTime`, `endTime`, `location`, `notes`, `estimatedCostMinor`, `currency`, `createdBy`, `updatedBy`, `version` (optimistic concurrency). Index `{trip, day, order}`.

### Expense

`trip`, `payer`, `description`, `category`, `amountMinor` (integer), `currency`, `date`, `participants[]`, `splitMethod`, `shares[]{user, amountMinor, percentage?}`, `notes`, `settlementStatus`, `createdBy`, `updatedBy`. Index `{trip, date desc, _id desc}`.

### Settlement

`trip`, `from`, `to`, `amountMinor`, `currency`, `note`, `recordedBy`. A bookkeeping record only — no money moves through WanderMatch.

### Notification

`recipient`, `type`, `title`, `body`, `link`, `readAt`, `dedupeKey`. Indexes `{recipient, readAt, createdAt}` · `{recipient, dedupeKey}` **unique** (idempotent delivery) · TTL 180 days on `createdAt`.

### Report

`reporter`, `reportedUser`, `targetType`, `targetId`, `targetPreview` (snapshot), `reason`, `description`, `status`, `assignedTo`, `adminNotes[]`, `resolution`, `resolvedAt`. Indexes `{status, createdAt}` · `{reportedUser, createdAt}` · `{reporter, targetType, targetId}`.

### Block

`blocker`, `blocked`. Indexes `{blocker, blocked}` **unique** · `{blocked}`.

### AuditLog

`actor` (null = automated system action), `action`, `targetType`, `targetId`, `metadata`, `ip`. Indexes `createdAt` · `{targetType, targetId, createdAt}`.

### ContactMessage

`name`, `email`, `subject`, `message`, `user?`.

## Relationships

```
User 1─* TripMembership *─1 Trip 1─* ItineraryItem / Expense / Settlement / TripActivity
User 1─* MatchRequest *─1 Trip
MatchRequest 2─1 Match 1─* Message          Match 1─0..1 Trip (shared trip after mutual acceptance)
User 1─* Notification, Session, Token, SavedItem, Block, Report
```

## Data retention

| Data                | Retention                                                                                                                                                                                                                                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Notifications       | Deleted automatically 180 days after creation (TTL index).                                                                                                                                                                                                                                                                       |
| Sessions / tokens   | Deleted automatically at expiry (TTL index).                                                                                                                                                                                                                                                                                     |
| Deleted accounts    | Disabled immediately; after a 30-day grace period the scheduled job anonymises the user (name, email, date of birth, profile, photo removed), deletes their notifications, saved items and tokens, and clears request notes. Messages and shared expenses that other people rely on are kept, attributed to "Deleted traveller". |
| Audit logs, reports | Kept indefinitely for safety investigations.                                                                                                                                                                                                                                                                                     |

## Backups (recommendation)

Use MongoDB Atlas continuous backups / point-in-time restore on M10+ clusters (or scheduled `mongodump` on shared tiers), keep at least 7 daily snapshots, and rehearse a restore before launch. `server/.data` (embedded dev DB) and `server/uploads` are development conveniences and are not backed up.
