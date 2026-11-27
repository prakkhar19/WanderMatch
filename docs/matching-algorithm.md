# Unknown Duo — matching algorithm and lifecycle

Code: `server/src/services/matching/score.ts` (pure scoring), `server/src/services/matching/engine.ts` (requests, proposals, lifecycle), `server/src/config/matching.ts` (weights and tunables). Tests: `server/tests/unit/score.test.ts`, `server/tests/matching.test.ts`.

## Three distinct concepts

| Concept              | Collection                       | Meaning                                                                                          |
| -------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------ |
| Matching request     | `MatchRequest`                   | "I am going to X on these dates and want a partner." Always tied to one of the user's own trips. |
| Match proposal       | `Match`                          | The engine's pairing of two requests, with a stored score and explanation.                       |
| Participant decision | `Match.participants[i].decision` | Each person's independent `PENDING` / `ACCEPTED` / `REJECTED`.                                   |

## Compatibility score (0–100)

| Factor       | Weight | Rule                                                                                                                                                                                                                                                            |
| ------------ | -----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Destination  |    30% | Same normalised destination → 1.0. Both destinations in the same curated region, or structured locations within 150 km → 0.6. Otherwise 0 (and the pair is not a candidate).                                                                                    |
| Dates        |    25% | `overlap` = inclusive shared days. Required overlap = the stricter of the two travellers' minimums, capped at the shorter trip. Below it → 0 and ineligible. Otherwise `2·overlap / (durationA + durationB)` — the share of both trips actually spent together. |
| Interests    |    25% | Jaccard similarity `                                                                                                                                                                                                                                            | A ∩ B | /   | A ∪ B | `; empty sets score 0. |
| Budget       |    15% | Ranges compared in one unit. Overlapping → share of the narrower range that overlaps, floor 0.5. Disjoint → decays linearly from 0.5 to 0 as the gap reaches 50% of the mean midpoint.                                                                          |
| Travel style |     5% | 1.0 if identical, else a configurable symmetric matrix (default 0.4 for unlisted pairs).                                                                                                                                                                        |

`score = round(100 × Σ(factor × weight) / Σ(weights of available factors))`

**Currencies.** Budgets in the same currency are compared directly. Different currencies are converted through a rate provider (a static reference table, overridable with `EXCHANGE_RATES_JSON`). If a rate is missing the budget factor is marked **unavailable** — never guessed — and the remaining weights are renormalised. These rates are used only for this comparison and never shown as prices.

**Explanations** are generated from the same numbers ("Same destination", "Dates overlap by 5 days", "3 shared interests: Food, Mountains, Trekking", "Similar budget", "Compatible travel styles") and only ever mention fields both people agreed to show.

Tunables (`config/matching.ts` / env): weights, nearby score and radius, budget tolerance, style matrix, `MATCH_MIN_SCORE` (45), `MATCH_EXPIRY_HOURS` (72), `MATCH_COOLDOWN_DAYS` (30).

## Candidate filtering

A request is never paired with:

- the same user, or a blocked user (either direction);
- requests that are not `SEARCHING`, or are expired;
- suspended, banned, deleted or unverified accounts;
- a different place, or dates without the required overlap;
- a pair that already has an active match, or that was rejected / expired / unmatched within the cooldown;
- a traveller already confirmed with someone else for overlapping dates;
- anything scoring below the minimum.

Survivors are ranked by score, then by who has waited longest, then by id. The best is proposed. `GET /api/matching/requests/:id/candidates` exposes the same ranking as a read-only preview, additionally honouring each traveller's "discoverable" switches.

What a stranger can see before mutual acceptance: first name, photo, bio, languages, interests, travel style, age/city only if the person allows it, plus the request's destination, dates, budget range, interests, style and note. Never email, date of birth, surname, trip id or itinerary.

## Lifecycle

```
MatchRequest:  SEARCHING ──reserve──▶ PROPOSED ──both accept──▶ MATCHED ──▶ COMPLETED
                   ▲                      │
                   └──── proposal closed ─┘        (CANCELLED / EXPIRED at any time)

Match:  PENDING_ACCEPTANCE ──one accepts──▶ PARTIALLY_ACCEPTED ──other accepts──▶ MUTUALLY_ACCEPTED ──▶ COMPLETED
              │                                   │                                     │
              ├── reject ──▶ REJECTED ◀───────────┤                                     └── unmatch / block ──▶ CANCELLED
              ├── deadline ─▶ EXPIRED ◀───────────┤
              └── request withdrawn ─▶ CANCELLED ◀┘
```

1. A creates a request → engine finds nobody → `SEARCHING`.
2. B creates a compatible request → engine scores and proposes → both requests `PROPOSED`, match `PENDING_ACCEPTANCE`, both notified.
3. Each person decides independently. One acceptance → `PARTIALLY_ACCEPTED`. **Chat stays locked.**
4. Second acceptance → `MUTUALLY_ACCEPTED`: requests become `MATCHED`, a private shared trip (overlapping dates, both as members) is created, chat unlocks.
5. Reject / expiry / withdrawal closes the proposal for good, returns both requests to the pool (or expires them) and immediately re-runs matching for each; the same pair is not proposed again during the cooldown.
6. Either person can unmatch or block at any time: the match becomes `CANCELLED`, the chat room is closed, the shared trip is cancelled.

## Why it is safe under concurrency

- **Reservation.** Proposing first "reserves" both requests with an atomic `SEARCHING → PROPOSED` compare-and-set, always in ascending id order, so two engines working on the same pair cannot deadlock or both back off, and a request can never be in two proposals.
- **Unique partial indexes** on `pairKey` and `userPairKey` (where `active: true`) make a duplicate active match impossible even if application logic were wrong.
- **Decisions are one atomic update.** Accept is a single pipeline update whose filter requires _open status, not expired, this participant still PENDING_; it flips only that decision and derives the new status from both decisions inside the database. Two simultaneous accepts always end `MUTUALLY_ACCEPTED`; an accept racing a reject can never produce a mutual match; five identical requests apply once.
- **Closing is one compare-and-set** on `active: true`, so of several simultaneous closes exactly one runs the side effects (release requests, notifications, re-matching).
- **Expiry does not depend on timers.** Accept/reject refuse overdue proposals themselves and expire them on the spot; the sweep (`runExpirySweep`) is idempotent and can be run by the in-process scheduler, `npm run job:expire -w server`, or any external cron. The sweep also repairs requests stranded by a crash and retries matching for everything still searching.
- **Chat authorisation** (`assertChatAccess`) is evaluated on every REST call, every room join and every message: participant + `MUTUALLY_ACCEPTED` (+ no block). There is no cached "unlocked" flag to go stale.

## Tested behaviour

`matching.test.ts` covers: request creation and validation, ownership, filtering (place, dates, score floor, blocks, suspended/unverified accounts, discoverability), ranking, proposal creation and notifications, privacy of previews, locked chat after one acceptance, unlock after two, rejection, cancellation, cooldown and re-match after cooldown, unmatch, expiry (lazy and swept, exactly once), duplicate prevention at the index level, simultaneous requests, several travellers competing for one partner, simultaneous accepts, accept racing reject, and repeated identical decisions.
