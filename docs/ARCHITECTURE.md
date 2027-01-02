# 5aside — Architecture (MVP)

How the MVP is built. The product decisions are in [DECISIONS.md](DECISIONS.md) and the build order is in [MVP-PLAN.md](MVP-PLAN.md).

## Stack

| Layer | Choice | Why |
|---|---|---|
| App | Vite + React + TypeScript, single-page app | Everything runs in the browser, so the app opens and navigates with no connection |
| Routing | TanStack Router | Type-safe routes; pairs with TanStack Query |
| Data | TanStack Query, with its cache saved to IndexedDB | The last known data shows instantly, even offline |
| Offline writes | Our own outbox in IndexedDB | Votes, poll votes and "already paid" marks are queued and sent when the connection is back |
| Styling | Tailwind CSS 4, with tokens taken from the mockup | Same look as the approved mockup: dark, one lime accent, Barlow Condensed + Inter |
| PWA | vite-plugin-pwa (`injectManifest`) | Offline app shell plus our own service worker code for push |
| Translations | i18next, `pt-PT` first | Every string goes through a translation key from day one, so adding English later is cheap |
| Backend | Supabase: Postgres, Auth, Row Level Security, Edge Functions, pg_cron, pg_net | One managed backend. "Near me" is one formula over a few hundred rows, so PostGIS isn't needed |
| Map | MapLibre with OpenFreeMap tiles; address search with Photon | Free, with no account and no key. The map's code is bigger than the rest of the app, so it's only downloaded on the two screens that use it |
| Hosting | Cloudflare (static assets and one tiny script for missing files), over HTTPS | Free for a static app; iPhone install and push both need HTTPS |
| Payments (v2) | Stripe Checkout (card + MB WAY), one payment at a time | Not in the MVP. MB WAY can't renew by itself. See [BILLING.md](BILLING.md) |

## Repository layout

```
peladinhas/
  docs/                       decisions, architecture, plan
  public/                     icons, manifest assets
  src/
    app/                      routes and layout (bottom nav, offline banner)
    features/                 one folder per part of the app: auth, team, home, game, polls, money, plan, profile
    data/                     what the screens read and write: queries.ts, the outbox for unsent answers,
                              and one source per build (live = Supabase, demo = in the browser)
    demo/                     the demo's data and rules; left out of the real build
    lib/                      supabase client, saved queries, dates, installing
    locales/pt-PT.json        (en.json later)
    sw.ts                     service worker: precache + push + notification click
    worker.ts                 runs on Cloudflare, only for addresses with no file: link previews, and "not found"
  site/                       the pages that aren't the app, for people and Google (see SEARCH.md, PRIVACY.md and SPONSORS.md)
  supabase/
    migrations/               SQL, one file per change
    functions/                Edge Functions (send-notifications, start-payment, stripe-webhook, coach)
    tests/                    pgTAP tests for RLS and database functions
```

## Data model

Every table lives in `public` with RLS switched on. Helper functions live in a `private` schema that the API doesn't expose.

**IDs are `uuid`, made by the database with `gen_random_uuid()`.** Everything created so far (teams, games, guests) needs a connection, and an answer given offline needs no ID of its own: its key is the game and the player. If something can later be created offline, such as a poll, the app will have to make its ID.

**Types:**
- Timestamps are `timestamptz`.
- Money is an integer number of cents.
- Fixed value sets use `text` with a `check` constraint.
- Every foreign key column gets an index.

### People and teams

| Table | Key columns | Notes |
|---|---|---|
| `profiles` | `id` (= `auth.users.id`), `display_name`, `position` (`gk`, `any`, football `def/mid/fwd`, futsal `fixo/ala/pivo`), `locale` | Created on first login. `any` means any position except goalkeeper. Teammates can read each other's row |
| `player_locations` | `user_id` PK, `area_label`, `lat`, `lon` (2 decimals), `open_for_match`, `adult_at` (when they said they're 18 or older), `max_distance_km` (2/5/10), `available_days` (`smallint[]`, 0 = Monday) | **Only the owner can read it.** Two decimals are about 1 km, so nothing more exact can be stored (see Privacy) |
| `teams` | `id`, `name`, `city`, `admin_id`, `captain_id`, `max_members` (15), `trial_ends_at`, `subscription_status` | One admin and exactly one captain, who can be the same person. `trial_ends_at` is empty when the admin had already used their trial. `subscription_status` isn't used (see [Billing](#billing-m8)) |
| `team_members` | PK (`team_id`, `user_id`), `joined_at` | A trigger blocks joining past `max_members`. Guests never live here |
| `member_ratings` | PK (`team_id`, `user_id`), `score` (1–10), `rated_by`, `updated_at` | **The captain's player score.** A separate table, because every member can read `team_members`. Only the captain and the admin can read it, and only the captain changes it (through `set_rating`) |
| `team_invites` | `team_id` PK, `code` (8 characters, random, unique) | One link per team. It doesn't expire; the admin renews it, and the old one stops working. Joining goes through `join_team(code)` |

### Games and attendance

| Table | Key columns | Notes |
|---|---|---|
| `venues` | `id`, `team_id`, `name`, `address`, `lat`, `lon` | A pitch, typed by the captain and reused for the next game. `lat` and `lon` are empty until the captain or the admin marks it on the map; a new address clears them |
| `event_series` | `id`, `team_id`, `kind` (`game/training`), `starts_on` (its weekday is the day it repeats), `start_time`, `duration_minutes`, `venue_id`, `min_players`, `cost_cents`, `deadline_hours`, `active` | "Every Thursday at 21:00", always in Portugal mainland time. "This one and the next ones" ends the series and moves those games to a new one, so past games keep what they had |
| `events` | `id`, `team_id`, `series_id`, `kind`, `starts_at`, `ends_at`, `venue_id`, `min_players` (default 10), `cost_cents`, `rsvp_deadline`, `status` (`scheduled/cancelled`) | **Each occurrence is a real row**, created 4 weeks ahead by a daily pg_cron job. Unique (`series_id`, `series_date`), so the job can run safely more than once. `series_date` is the day the series meant, so moving one game doesn't make the job create it again. Index (`team_id`, `starts_at`) |
| `rsvps` | PK (`event_id`, `user_id`), `team_id`, `status` (`going/maybe/not_going`, or null when taken back), `answered_at` (when the player tapped), `late` | Written only through `set_rsvp()`, which ignores an answer older than the one already stored. The app sends how long ago the tap was, not the phone's clock. `late` is decided when the answer arrives: giving people more time can clear it, but changing a game never sets it |
| `event_guests` | `id`, `event_id`, `team_id`, `name`, `added_by`, `user_id` (only for a player found nearby) | Counts toward "Vou", never toward the member limit. At most 20 per game. A guest with a `user_id` pays their own part; the others are paid for by whoever brought them |
| `player_invites` | `id`, `event_id`, `team_id`, `user_id`, `name`, `position`, `invited_by`, `status` (`pending/accepted/declined/left/removed/full`) | Unique (`event_id`, `user_id`). Accepting creates the `event_guests` row. `full` means the game reached its minimum before they answered: they can be invited again if a place opens |
| `private.player_searches` | `user_id`, `lat`, `lon`, `searched_at` | Which pitches someone searched around in the last 7 days, to allow 5 at most |
| `event_sides` | `id`, `event_id`, `team_id`, `side` (`bibs/no_bibs`), `user_id` or `guest_id`, `guest_name`, `confirmed_at` | Who plays on which side, as the captain confirmed it. Written only through `set_sides()`. No score, total or order is kept with it. Someone who drops out keeps their row, so the captain can be told who's missing, and a mistaken tap gives them their side back |

### Polls, money, notifications

| Table | Key columns | Notes |
|---|---|---|
| `polls` | `id`, `team_id`, `created_by`, `question`, `closes_at`, `reminded_at` | Written only through `create_poll()` and `remind_poll()` |
| `poll_options` | `id`, `poll_id`, `team_id`, `label`, `position` | 2 to 6 per poll, made with it |
| `poll_votes` | PK (`poll_id`, `user_id`), `team_id`, `option_id` (null when taken back), `answered_at` | Written only through `vote_poll()`. The later tap wins, as with `rsvps`, but it has to arrive before the poll closes. The table itself refuses an option from another poll |
| `expenses` | `id`, `team_id`, `event_id` or `plan_payment_id` (each unique), `total_cents`, `paid_by`, `payer_name`, `created_by`, `reminded_at` | "I paid €50 for the pitch". One per game, or one per payment for the plan (`record_plan_expense()`). Written only through `record_expense()`, `delete_expense()` and `remind_expense()` |
| `expense_shares` | `id`, `expense_id`, `team_id`, `user_id`, `name`, `plays`, `guests`, `amount_cents`, `claimed_at`, `confirmed_at`, `status` (`owed/claimed_paid/confirmed`, worked out from those two), `changed_at` | One per person, their guests included. Whoever paid has one too if they played, already confirmed, so the parts always add up to `total_cents`. Written by `claim_share()` ("Já paguei") and `settle_share()` (received, undo, not received). Money never moves through the app |
| `notifications` | `id`, `user_id`, `type`, `team_id`, `event_id`, `poll_id` or `expense_id`, `payload jsonb`, `about`, `created_at`, `read_at` | The bell. Each person reads only their own. The same alert about the same game, poll or payment exists once (`about` lets a day repeat). Deleted after 60 days |
| `private.notification_queue` | `notification_id`, `send_after`, `expires_at`, `attempts`, `leased_until`, `outcome`, `error` | What still has to leave, and how it went |
| `private.push_subscriptions` | `id`, `user_id`, `endpoint` (unique), `p256dh`, `auth`, `last_used_at`, `gone_at` | One per device, 10 per person. `gone_at` is set when the push service answers 404 or 410 |

### Billing (M8)

All of it is in `private`: the app only sees what `team_plan()` answers.

| Table | Key columns | Notes |
|---|---|---|
| `private.billing` | `launch_at`, `online_payments` | One row, the two switches. No launch day: nobody pays. `online_payments` off: plans are activated by hand (M9) |
| `private.team_billing` | `team_id`, `free`, `testing`, `packs` | Teams that are different. `packs`: the extra places of one that's free for good |
| `private.trials` | `user_id`, `team_id` | Who has had their free trial. It survives closing the team, except before the launch |
| `private.plan_payments` | `id`, `team_id`, `payer_id`, `months`, `packs`, `amount_cents`, `consent_at`, `paid_at`, `refunded_at`, `refunded_cents`, `by_hand`, Stripe's ids | Each payment, started or done, by Stripe or by hand. It outlives the team and the account, for the invoices |

### The Gestor dashboard (M9)

Also all in `private`. How it works is in [GESTOR.md](GESTOR.md#how-its-built).

| Table | Key columns | Notes |
|---|---|---|
| `private.managers` | `user_id`, `is_owner` | Who runs the app. Only one owner, set by hand |
| `private.plan_ends` | `team_id`, `ended_at` | When a Gestor ended a team's plan. What the team had until then stops that day |
| `private.plan_requests` | `id`, `team_id`, `user_id`, `months`, `packs`, `closed_at`, `outcome` | What teams asked for while they can't pay online. One open per team |
| `private.manager_log` | `manager_name`, `action`, `team_name`, `months`, `packs`, `cents`, `note` | Who did what. It outlives the team and the Gestor |

### Matches between teams (M10)

| Table | Key columns | Notes |
|---|---|---|
| `private.matches` | `code`, `home_team_id`, `away_team_id`, `home_name`, `away_name`, `cancelled_by_home`, `proposal_id`, `proposed_*` | What two teams share. The app can't read it: `event_matches()` shows each team its part |
| `events.match_id` | | One game per team in each match. A match is linked when both exist |
| `notifications.match_id` | | Only for a challenge, which isn't about a game the team has yet |
| `private.match_scores` (M11) | `match_id`, `by_home`, `home_goals`, `away_goals`, `said_at`, `lineup_saved` | What each team says the score was. At most two rows per match |
| `private.match_players` (M11) | `event_id`, `user_id` or `guest_id`, `goals` | Who played for each team. The other team only gets the names of who scored |
| `private.match_invites` (M12) | `match_id`, `team_id`, `status`, `by_search` | The teams a match was offered to: pending, accepted, declined, withdrawn or taken |
| `private.open_teams` (M12) | `team_id`, `area_label`, `lat`, `lon` (2 decimals), `level`, `adult_at`, `open`, `max_distance_km` (5/10/20), `available_days` | "Aberta a desafios". Only the team's captain and admin see it |
| `private.blocked_teams` (M12) | `team_id`, `blocked_team_id` | Neither one finds the other. Only the team that blocked knows |
| `private.staff_phones` (M12) | `team_id`, `user_id`, `phone` | Each captain's and admin's own number. Deleted when they stop being one |

### Tournaments (M13 to M16)

All in `private`. How it works is in [TOURNAMENTS.md](TOURNAMENTS.md#how-its-built).

| Table | Key columns | Notes |
|---|---|---|
| `private.tournaments` | `organiser_id`, `organiser_name`, `code`, `name`, `format`, `prizes`, `places`, `published_at`, `cancelled_at`, `stopped_at`, `deleted_at`, `revision` | Never really deleted: it's also the Gestores' record. `revision` goes up with every change, for the public page |
| `private.tournament_teams` | `tournament_id`, `name`, `code`, `seat`, `group_no`, `accepted_at`, `accepted_by`, `user_id`, `withdrawn_at`, `tie_rank` | One row per team, on 5aside or not. `tie_rank` is the organiser's choice when teams are level in everything |
| `private.tournament_matches` | `number`, `stage`, `round`, `home_id`, `away_id`, `home_from`, `away_from`, `starts_at`, `pitch`, goals, penalties, `no_show`, `version` | `home_from` and `away_from` say where a team comes from: "winner of match 7", "first of group A". Tables are never stored |
| `private.tournament_scorers` | `match_id`, `team_id`, `name`, `goals` | A name or a shirt number, as it was written. `tournaments.scorers_public` says if everyone sees them |
| `private.tournament_helpers` | `tournament_id`, `name`, `code`, `user_id`, `joined_at` | Who writes results besides the organiser. One link per person |
| `private.tournament_requests` | `tournament_id`, `places`, `closed_at` | What organisers asked for while they can't pay online |
| `private.tournament_payments` | `tournament_id`, `places`, `amount_cents`, `refunded_cents` | Apart from the plans' payments |
| `private.external_tournaments` (M18) | `name`, `place`, `first_day`, `last_day`, `link`, `info` | Tournaments played outside 5aside. Only information, written by the Gestores |
| `tournaments.entry_cents`, `tournament_teams.paid_at` (M15) | | What a team pays the organiser, and when they ticked it. Only a note: the money never goes through the app |
| `tournament_teams.team_id` (M15) | | The 5aside team that gets the games. Once per tournament |
| `events.tournament_team_id`, `events.tournament_day` (M15) | | A day of a tournament, as a game in that team. Kept in step by `private.sync_tournament_games()`, and never changed by hand |
| `tournaments.parts`, `tournaments.break_minutes` (M16) | | 1 or 2 parts, and the break between them. `match_minutes` is the time played, without the break |
| `tournament_matches.started_at`, `break_at`, `second_at` (M16) | | When each step was tapped, only while a match is being played: a result empties them. The app works out the clock. They don't change `version`, so a result being typed can still be saved |

## Security (Row Level Security)

- **Helper functions** live in `private`: `my_team_ids()`, `my_staff_team_ids()` (teams where you're admin or captain) and `my_teammate_ids()`. A game is visible to its team only: invited players go through functions instead (below).
  - They are `security definer`, check `auth.uid()` inside, and run with `set search_path = ''`.
  - Policies call them wrapped as `(select …)`, so each runs once per query rather than once per row.
- **The team tables are read-only for the app.** Creating, joining, leaving, changing roles and scoring each go through a database function.
  - The function in `public` is a thin wrapper. The work happens in a `security definer` function in `private`, which checks who is asking.
  - A refusal comes back as a code (`team_full`, `not_admin`, `invite_not_found` and so on) that the app turns into a sentence.
- **Who can do what:**

| Action | Who |
|---|---|
| See a team, its events, polls and money | Its members |
| Create, edit or cancel games, series and venues | Admin or captain |
| Create polls, remind who hasn't voted | Admin or captain |
| Vote, RSVP, "Já paguei" | Each member, for their own row only |
| Record that they paid for a game | Any member. The captain and the admin can record it for someone else |
| Delete a recorded payment | Whoever recorded it or paid, the captain or the admin |
| Remind who still owes | Whoever paid, the captain or the admin |
| Confirm a payment | The person who paid the expense, or the admin |
| Share the invite link | Any member |
| Change the captain, hand over admin, remove members, renew the invite link | Admin |
| Set player scores (`member_ratings`) | Captain. The captain and admin can read them; members can't |
| Find a player and send invites | Any member (at most 15 invites waiting for an answer per game, and searches around 5 pitches in 7 days) |
| Mark a pitch on the map | Admin or captain |
| Accept, decline, or drop out later | The invited player, until the game starts |
| Pay for the plan, see what was paid | Admin |
| See until when the team is paid | Its members |
| Split a payment for the plan | Whoever paid it, while they're in the team. If a Gestor activated it, the admin of that day |
| See the app's numbers, every team with its admin's email, and activate or end plans | Gestores |
| Choose the Gestores | The owner of the app |
| Create a tournament | Anyone with an account who says they're 18 or older |
| Change a tournament | Its organiser, for 6 months from publishing |
| Write its results and scorers | Its organiser and the helpers they chose, for the same 6 months |
| Hide, correct or take out the scorers' names | Its organiser, even after it ends |
| See a published tournament, open and accept an invite | Anyone with the link, without an account |
| See every tournament there ever was, publish one or take it off the air | Gestores |

- **Without an account** only three functions answer: `tournament_page()`, `tournament_invite()` and `accept_tournament_invite()`. Every test suite checks that there's no fourth. They need `grant usage on schema private to anon`, which is why every function in `private` has to be closed explicitly in its migration.
- **Invited players read no team tables.** `my_game_invites()` gives them that game: team, who invited them, day, pitch, price, and how many are going, with no names. Once the game is full or the team removes them, only which game it was. `my_guest_payments()` gives them their own part of that pitch, and who to pay.
- **Grants come first:** new hosted Supabase projects don't expose tables or functions to the app until they're granted. Each migration grants exactly what its own tables and functions need (`grant select, insert, update … to authenticated`, `grant execute … to authenticated`). RLS then picks the rows.
  - Functions need one more step: Postgres lets everyone run a new function by default. A migration that adds functions must first revoke `execute` on them from `public`, `anon` and `authenticated`, then grant only what the app calls.
  - Migration `20261216110000_data_api_grants.sql` switches the automatic grants off locally too, so a missing grant fails the local tests.
- **Tests:** every policy gets a pgTAP test in `supabase/tests/` that checks both what is allowed and what is refused. The privacy rules are the most important to test.

## Privacy: find a player

Supabase exposes every table through its API, so privacy has to be enforced by the database, not by the screens.

1. The location sits in `player_locations`, which **only its owner can read**. No policy lets anyone else select from it.
2. The point has two decimals, which is about 1 km. The app rounds it before showing or sending it, and the column can't hold more, so an exact address is never stored.
3. Searching goes through the `find_players(event_id, radius_km)` function.
   - It runs as `security definer` and first checks that the caller is a member of the event's team.
   - It returns players who:
     - have "Aberto para jogo" on, and said they're 18 or older;
     - are within the radius of the venue, and also within their *own* maximum distance;
     - are free on that weekday;
     - aren't already on the team or invited.
   - For each player it returns only the name, position, games played and one of **three distances**: up to 2, 5 or 10 km. It never returns coordinates, and the order inside one distance says nothing.
   - Searching around many pitches could narrow someone down to their 1 km area. That's why a person can search around 5 pitches a week at most.
4. Switching "Aberto para jogo" off removes the player from search immediately.

## Login

**Email with a 6-digit code (Supabase email OTP), not a magic link.**

On iPhone, an app installed to the home screen has its own storage, separate from Safari. A magic link tapped in Mail opens in Safari, so the installed app would stay logged out. With a code, the user types it into the installed app itself.

Setup: the Magic Link email template uses `{{ .Token }}`. The app calls `signInWithOtp({ email })`, then `verifyOtp({ email, token, type: 'email' })`.

Supabase's built-in email sender is only meant for testing. Before the real group joins, connect a proper SMTP provider (to be decided in M0; default: Resend).

## Offline

| What | How |
|---|---|
| App shell (HTML, JS, CSS, fonts, icons) | Precached by the service worker; opens with no connection. The map isn't included |
| Data (my teams, upcoming events with votes, open polls, money, invites) | TanStack Query with its cache saved to IndexedDB; shows the last known state with a "Sem ligação" banner. A failed refresh keeps the saved copy; only a refusal drops it (`isKept` in `src/lib/queryClient.ts`) |
| Attendance answers, poll votes and "Já paguei" (`src/data/outbox.ts`) | Shown at once and saved on the device, one per game, poll or payment, marked "Por enviar" until the server has them. Sent when the connection is back, the app opens or comes to the front, the login is renewed, and every 30 seconds while one is waiting. Each kind has its own outbox and its own database on the device, both made by `createOutbox()`. |
| Conflicts | The app sends how long ago the tap was, so a phone with the wrong time doesn't matter. The later tap wins. An answer changed while the one before it is still on its way counts from 10 seconds after its tap, the longest a request can take (`countsFrom` in `src/data/outbox.ts`): without that, a slow first trip would make the first tap look like the later one. An answer is only dropped when the server refuses it (the game started, was cancelled or was deleted, or the poll closed), and the app says why. A "Já paguei" that arrives late never undoes a confirmed payment, and never comes back after a "não recebi" given after the tap |
| Login without signal | A login lasts an hour and is renewed by itself. With no signal, or a weak one, the renewal keeps trying instead of giving up (`src/lib/supabase.ts`), and the app keeps showing the saved data instead of the login page. Logging out with unsent answers asks first |
| Online-only actions | Booking or changing games, creating polls, recording or confirming a payment, guests, find a player, answering an invite (the place goes to whoever accepts first), the map, creating a team, login, payments. These show a disabled state ("precisa de internet") |

### Updates during a release

Cloudflare takes a few seconds to bring a release to all its locations, and until then one of them can still answer from the version before. Three things keep that from leaving a blank screen:

- **The site** (`src/worker.ts`) answers "not found, don't store this" for a missing file under `/assets/`. It used to answer with the page, to be kept for a year. The script runs only when no file has the address, so files and opened pages stay free and unlimited.
- **The service worker** (`src/lib/rightFile.ts`) installs an update only if every file is the right one, and the page belongs to the same version. Otherwise the version before keeps working and it tries again another time. Every file is fetched by a fingerprint of its content, so a wrong one stored before gets replaced.
- **The page** (`index.html`) reloads by itself, up to 5 times, if its code doesn't arrive. That's for a first visit, with no service worker yet.

## Notifications

**The database decides everything** (who, what, when, push or email), in the migrations (`notifications`, `polls`, `payments`, `find_player`, `sides` and `billing`). One Edge Function, `send-notifications`, only delivers. The rules themselves are in [DECISIONS.md](DECISIONS.md).

1. Something happens: a game is booked, changed or cancelled, someone taps "Lembrar", or a deadline gets close. Reminders come from pg_cron, which looks every 5 minutes.
2. The database writes one row per person in `notifications`, which is what the bell shows, and one in `private.notification_queue`, with the time it may go out. At night that time is moved to the morning.
3. If something is due now, the database calls the function through pg_net. The same 5-minute job calls it for anything waiting, so a failed call only means a delay.
4. The function asks what to send (`claim_notifications`), sends it, and says how it went (`finish_notifications`). An alert is lent for 2 minutes, so two calls never send the same one twice. Between writing and sending, the database checks again: someone who has answered or left the team gets nothing.
5. **Push** goes to every device the person has turned on. If all of them fail for good, and for people with none, the important alerts go by **email**. The rest stay in the bell.
6. **iPhone:** push only exists once the app is on the home screen. In a Safari tab, the app shows how to add it. Permission is only asked for after a tap.

**Secrets**

| What | Where | Who makes it |
|---|---|---|
| `notifications_key`: proves to the function that it's the database calling | Supabase Vault | The migration |
| `vapid_public`, `vapid_private`: prove to Apple, Google and Mozilla that it's us | Supabase Vault | The function, on its first call. The public one is given to the app on request |
| `notifications_url`: the function's address. Without it nothing is sent | Supabase Vault | Set once per project |
| `RESEND_API_KEY` | Edge Function secrets | The owner, in the dashboard |

**A new kind of alert** goes live in this order: the function, the database, the app. A function that doesn't know a kind marks only that alert as failed. An app that doesn't know it leaves it out of the bell.

If the VAPID pair ever changes, each device gets a new address the next time the app is opened on it.

**Library:** `@block65/webcrypto-web-push` encrypts the messages. The signature is our own (`push.ts`).

**Learned from real deliveries to Google (2026-12-23)**, none of which a fake push service showed:
- Google refuses a signature that says when it was made (`iat`) if our clock is even a moment ahead of its own. The library adds that field, so we sign ourselves, without it.
- For up to 15 seconds after a device signs up, Google can call it "gone". So a device is only written off if it signed up more than an hour ago, and the welcome message tries a few times.
- A dead address is kept, marked `gone_at`, instead of deleted. The browser may not know it's dead, so the database has to tell the app to get another.
- The app never uses a saved copy of the public key. An address made with an old key looks fine on the device and never gets anything.

## Balance sides (M7)

Players are shared out from the highest score to the lowest, each going to the side with the lower total. A few rounds of swaps then shrink the difference in average score. The goalkeepers are split between the sides. "Baralhar" gives another fair split, never the same one with the bibs swapped. Someone without a score counts as the team's average. Compared with every possible split of about 40 random teams of 10, it always found the best one. For 8 to 13 players it was within about 0.04 points of the best, on average. Very small odd numbers do worse: with 5 or 7, up to 0.13.

**The captain's phone works it out** (`src/data/balance.ts`). Only the captain and the admin can read the scores, and moving someone by hand has to show right away how even the sides are. It also works without signal; only confirming needs it. Once confirmed, the phone shows what was saved without waiting to read the game again, because at the pitch that read may fail. `set_sides()` then checks who is asking, that the game isn't over, and that both sides have someone. It skips whoever dropped out in the meantime.

**What could give the scores away, and doesn't:**
- Members read the sides without scores, and see the names in alphabetical order. The database keeps them in the order of their ids.
- Who gets the bibs is a coin toss. Otherwise the best player always would.
- A found player isn't in the team, so they can't read `event_sides`. `my_game_invites()` gives them their own side, once they've accepted.

**Alerts:**
- `sides_confirmed` goes to everyone on a side, except whoever confirmed. After that, it only goes to people whose side isn't the last one they were told. One that's still waiting for the morning is replaced, so nobody gets two.
- `sides_outdated` goes to the captain when someone starts or stops going, whichever way it happens. It waits two minutes, so a mistaken tap says nothing. Until it goes out it's rewritten, instead of adding another. The captain isn't told about their own changes, or about a found player who accepts or drops out, because that already has its own alert.

## Billing (M8)

The rules are in [BILLING.md](BILLING.md).

- **There's no status to keep right.** `private.plan_of()` works out which days a team has, from its trial and the list of payments, each time it's asked. Nothing has to run on time, and a refund undoes itself.
- **The pause is on the tables** (`private.refuse_when_paused()`, a trigger), so no way in is forgotten. The app only shows it (`src/data/plan.ts`), and works it out from the last paid day, so it's also right without signal.
- **Days are Portuguese days.** A period includes its last day.

**A payment**

1. The app calls `start-payment` with the months, the extra places and the ticked box. `start_plan_payment()` checks that it's the admin and sets the price. The app's own price is never read.
2. The function opens Stripe's page (Checkout, card and MB WAY) and the app goes there. Asking for the same again within half an hour leads to the same page, so nobody pays twice by mistake.
3. Stripe sends the person back to `/plano/<team>?pagamento=<id>`, and sends a signed message to `stripe-webhook`. **Only that message gives the team its months**, once, however many times it comes. The page waits for it, and never says "paid" by itself.
4. On a phone, Stripe may come back in the browser instead of the installed app. Someone who isn't logged in there is told that the payment is safe.

**Secrets:** `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, in the Edge Function secrets, set by the owner. Without them the app says that payments aren't available.

## The Gestor dashboard (M9)

The rules are in [GESTOR.md](GESTOR.md).

- **Being a Gestor has nothing to do with teams.** They can't open a team's page, its polls or its debts, unless they're also in it. The dashboard's functions answer only what the rules allow, and a test lists every field.
- **Activating by hand writes the same kind of payment as Stripe does**, so `plan_of()` needs no exceptions. `activate_plan()` gets an id made by the app: sending it again after losing the connection counts once.
- **Two Gestores at the same time:** the changes to a team wait for each other, and one that answers a request that was already settled is refused.

## Matches between teams (M10)

The rules, and how it's built, are in [MATCHES.md](MATCHES.md#how-its-built).

- **A match is two games**, one in each team, so no rule about who reads what had to change.
- **Two captains at the same moment:** every change locks the match first, then both teams in the same order. Tested with real races: one team wins a link, and nothing gets stuck.
- **Accepting names what was on the screen.** If the game changed meanwhile, the database refuses and the app shows the new version.
- **Apps that haven't updated yet** get the same rules, because they live in the functions those apps already call.
- **Whether a score counts is never stored** (M11). `private.match_result()` works it out from what each team said and the time, so nothing has to run when the 48 hours end.
- **Player numbers** (M11) come from `team_results()`, which only answers the team's own members.
- **Finding an opponent** (M12) follows the same privacy rules as finding a player: about 1 km kept, only a distance range shown, and one weekly limit of 5 pitches for both searches.
- **The other team's phone number** (M12) comes from `match_contacts()` and isn't saved on the device.

## The Coach (M20 and M21)

How it works, what it costs and what goes to Anthropic: [COACH.md](COACH.md).

- **The AI can't write anything.** The function `coach` only reads, as the person who asks, and gives back text or a filled-in card. Creating is done by the app, with the same functions as the forms, after a tap.
- **The checks of the cards are shared.** `supabase/functions/coach/cards.ts` has no imports, so the function (Deno) and the app (Vite) use the same file.
- **The money is set aside before asking** and corrected after, in one transaction each. Two messages at the same moment can't go over the month's limit, and an answer that never comes counts as the most it could have cost.
- **Conversations are kept only from people who were told** (M21), and the database is what checks it, inside `finish_coach_message()`. The Painel reads them through functions that never say who wrote.

**Secret:** `ANTHROPIC_API_KEY`, in the Edge Function secrets, set by the owner. Without it the app says that The Coach couldn't answer.

## Testing and CI

- **Vitest:** the outbox, date and repeat logic, cost splitting and the balancing algorithm.
- **pgTAP** (through `supabase test db`): every RLS policy and database function, privacy first.
- **Playwright:** login with code → join team → vote offline → come back online and check the vote synced.
- **GitHub Actions:** type-check, lint, unit tests and database tests on every push.
