# 5aside — MVP plan

**Goal:** your real group uses 5aside instead of WhatsApp to decide who's coming each week, and the app keeps working offline.

How it's built: [ARCHITECTURE.md](ARCHITECTURE.md). Why: [DECISIONS.md](DECISIONS.md). Look: [the mockup](https://claude.ai/artifact/4CF4eeopWqnpBqgCQsnZ6z).

Each milestone ends with something you can install and use. The real group starts using the app at **M3**.

## M0 — Foundations

- Connect this folder to `github.com/edualves96/peladinhas`, commit the docs, add CI (GitHub Actions).
- Vite + React + TypeScript, Tailwind 4 with the mockup's colours and fonts, TanStack Router and Query, i18next (`pt-PT`).
- PWA: manifest, icons, service worker with an offline app shell, and the "Sem ligação" banner.
- Supabase: a local stack through the CLI, plus a hosted project (free plan). Migration 1: `profiles` and the `private` helper schema.
- Login with a 6-digit email code, then a first-login screen for name and position.
- Deploy to Cloudflare over HTTPS on every merge to `main`.

**Done when:** you install the app on your phone from the HTTPS link and log in with a code.

**Status (2026-12-22): live.** https://5aside.site runs the app, and logging in with a code from the email works, for a first login and for later ones. The hosted project lives in your second Supabase account and the site in a separate Cloudflare account; [HOSTED-SETUP.md](HOSTED-SETUP.md) has every step. Installing it on your phone is the one part not confirmed yet.

- **Decided:**
  - Rows the server creates use `gen_random_uuid()`, because Supabase is on Postgres 17, which has no native `uuidv7()`.
  - Local Supabase uses ports 55321–55329, so it can run alongside AIMentoring's local stack.
  - New Supabase projects don't expose tables to the app until they're granted, so every migration grants what it needs. Migration `20261216110000_data_api_grants` makes the local database behave the same way.
  - Deploys come from Cloudflare Workers Builds on each merge to `main`. The Supabase URL and key are Cloudflare build variables, and there's no local deploy command.

## M1 — Teams

- Create a team (the trial date is stored, nothing is charged).
- Invite link with "Partilhar no WhatsApp" and "Copiar link". Opening it while logged out goes through login, then joins.
- Member list with the Admin badge and the single Capitão badge.
  - The admin can make someone captain, hand over admin, or remove a member.
  - **Captain's player score:** the captain gives each member a score from 1 to 10, shown on the member in the Equipa list. Only the captain and admin can see scores; the database refuses everyone else.
- Limit of 15 members, enforced by the database. Leave a team.
- Team switcher in the header, for players in more than one team.
- RLS and pgTAP tests for all of the above.

**Done when:** your group's 10–15 players are in the team on their phones.

**Status (2026-12-22): live.** Pull request 2 is merged and https://5aside.site runs it. No real team has been created on it yet.
- Everything above was tested on the local database, tried with two players at once. That includes joining from a link while logged out, being removed, and an old link after the admin renews it.
- The 15-member limit holds when people join at the same moment: 10 tried for 3 places, and exactly 3 got in.
- Added on the way: football or futsal positions, an admin who can renew the invite link, and closing a team when its admin is the last one in it.
- The live database got the two M1 migrations on 2026-12-22, before the merge, because merging to `main` publishes the app. Its structure, rules and permissions match the tested local one exactly.

## M2 — Games and attendance

- Venues: a typed name and address, plus "Abrir no mapa". The exact map pin moved to M6, which is what needs it.
- One-off games and weekly series ("todas as quintas às 21:00"). The pg_cron job creates the next 4 weeks.
- Attendance poll: Vou / Talvez / Não vou, a minimum (default 10, the captain can change it), and a deadline.
  - More than 10 saying "Vou" is fine.
- Who's coming, grouped by answer. Guests are added by name.
- Cancel a game.
- **Offline voting:** the outbox, the "por enviar" state, and syncing when the connection is back.
- Home screen as in the mockup: next game card, "A seguir", bottom navigation.

**Done when:** the group answers Thursday's game in the app, including someone who votes with no signal and syncs later.

**Status (2026-12-22): live.** Pull request 3 is merged and https://5aside.site runs it. You logged in the same evening; no real team has been created there yet.
- Tried with two players at once, on phone and computer sizes: booking, answering, guests, changing one game or all the next ones, cancelling, late answers, stopping a weekly game.
- Voting with no signal works even when the login has expired and the app is closed and opened again. The answer goes out as soon as the signal is back, with the time it was tapped.
- The live database got the migration `20261222180000_games` on 2026-12-22, before the merge, because merging to `main` publishes the app. Its structure, rules and permissions match the tested local one exactly.
- The nightly job `create-weekly-games` ran on the live database for the first time on 2026-12-23 at 03:10 UTC, without errors. There were no weekly games yet, so it still has to be seen adding one.
- Pull request 4 (2026-12-23): "Equipa" without a team offers to create or join one. Before, it went back to Início.
- Still to do: try voting with no signal on a real phone.

## M3 — Notifications ⭐ the real group starts here

- Push subscription per device. Install guide for iPhone. Permission is asked for only after a tap.
- The bell inbox (`notifications` table).
- Alerts for:
  - a new game or training;
  - a game cancelled, or put back on;
  - a game that changes time or pitch;
  - reminders to people who haven't answered, 24 h and 3 h before the deadline;
  - "Faltam X" to the captain and admin at the deadline;
  - the "Lembrar" button to nudge non-responders by hand.
- Email fallback for people without push. The SMTP provider is connected here.

**Done when:** nobody has to ask "quem vai?" on WhatsApp for a whole month.

**Status (2026-12-23): live.** Still to check, in step 10 of [HOSTED-SETUP.md](HOSTED-SETUP.md): the email key, and a real email. The first real notification arrived on 2026-12-23, about a second after it was asked for.
- Google's push service delivered real alerts to the app in a test browser. That found four problems the simulated phones hadn't, now fixed (see [ARCHITECTURE.md](ARCHITECTURE.md)). That browser doesn't draw notifications, so nobody has seen one on a screen yet.
- Emails were only sent to the test inbox on this computer.
- Still to do: a real iPhone, a real Android phone, tapping an alert with the app closed, and a real email.

## M4 — Polls

- Admin or captain creates a poll: question, 2–6 options, closing date.
- Members vote (offline too), change their vote, and see bars with who voted what.
- Notifications when a poll is created and before it closes. The "Lembrar quem falta" button.

**Done when:** the next team decision (the Natal dinner, the kit) is made in a poll.

**Status (2026-12-24): live.** Pull request 6 is merged and https://5aside.site runs it. Still to check on a real phone: a poll alert, and a vote without signal (step 11 of [HOSTED-SETUP.md](HOSTED-SETUP.md)).
- Tested with two people logged in at once, with votes given without signal (one that arrived, and two that came after the poll closed), and with alerts sent to simulated phones.
- Still to do: a real vote without signal on a real phone.
- 2026-12-25: polls also show on Equipa. Tested on a computer with the local database, with an admin, a captain and a plain member, on phone and computer sizes, and without signal.

## M5 — Pitch money

- After a game, record the cost: "Paguei €50 pelo campo". It is split across everyone who said "Vou", guests included: €5 each.
- Each person sees "Deves €5 a João" and taps "Já paguei". The payer confirms. A reminder goes to anyone who still owes.
- Payments screen: what's owed per game, the history, and a balance per member.

**Done when:** the person who paid the pitch stops chasing people by hand.

**Status (2026-12-25): live.** Pull request 9 is merged and https://5aside.site runs it. Still to check on a real phone: a payment alert, and "Já paguei" without signal (step 12 of [HOSTED-SETUP.md](HOSTED-SETUP.md)).
- Tested with three people logged in at once (an admin, a captain and a plain member) on the local database: recording with guests, "Já paguei", "Recebi", "Não recebi", undoing, reminding and deleting.
- Tested without signal: a "Já paguei" that arrived later, one that arrived after the payment was already confirmed, and one for a payment deleted meanwhile.
- The three alerts were delivered to simulated phones.
- The steps of going live were rehearsed on the local database: the new sender before the database change, the current app after it, and an installed old app updating itself, with its old saved data.
- Still to do: a real payment with the team.

## M6 — Find a player

- Profile: the "Aberto para jogo" switch, approximate area, maximum distance and days available.
- "Encontrar jogador perto de mim" on a game that's short of players: the distance filter, Convidar on each player, Convidar todos.
- The invited player gets a push, sees that game only, and accepts or declines. Accepting adds them as a guest of that game.
- Privacy tests: nobody can read another person's location, and the search returns only a distance range.

**Done when:** a short game gets filled by someone from outside the group.

**Status (2026-12-26): live.** Pull request 10 is merged and https://5aside.site runs it. Still to check on a real phone: marking a pitch on the map, and an invite alert (step 13 of [HOSTED-SETUP.md](HOSTED-SETUP.md)).
- Tested with four people logged in at once on the local database, three of them without a team: marking the pitch, choosing an area, searching, inviting, accepting, arriving too late, dropping out, coming back, being removed, and paying their own part. Then with someone who has a team of their own.
- Tested without signal, with the map or the address search down, and with the location refused.
- The alerts were delivered to simulated phones.
- The steps of going live were rehearsed on the local database: the new sender before the database change, the current app after it, and an installed old app updating itself, with its old saved data.
- A page left open from before the update charges a found player's part to whoever invited them. The payment can be deleted and recorded again, and opening the app again is enough to avoid it.
- Found on the way, and also in the live app: opening it without signal, waiting about 10 seconds and opening it again showed it empty. Fixed here.
- It will be empty at first: it only finds people who switched on "Aberto para jogo".

## M7 — Balance sides

- The algorithm (captain's scores, goalkeepers on both sides, "Baralhar") and the Coletes / Sem coletes screen. The captain sees the scores; members only see which side they're on.
- Confirm sends everyone a push saying which side they're on.

**Done when:** the captain makes the sides in the app on the day of the game.

**Status (2026-12-26): live.** Pull request 11 is merged and https://5aside.site runs it. Still to check: making the sides of a real game, and their alert on a real phone (step 14 of [HOSTED-SETUP.md](HOSTED-SETUP.md)).
- The rules are in [DECISIONS.md](DECISIONS.md), "Balancing the sides". Games and trainings both have it.
- Tested with three people logged in at once (an admin, a captain and a plain member) on the local database: making the sides, moving people by hand, someone joining while the captain chooses, dropping out, and the admin changing them. Then with a found player, and after the game had started.
- Tested without signal, also when the captain had never opened that screen before.
- A drop-out at the same moment as the captain saves: the captain is told.
- The two alerts were delivered to simulated phones.
- The steps of going live were rehearsed on the local database: the new sender before the database change, the current app after it, and an installed old app updating itself, with its old saved data.
- After the game starts nobody can change their answer, so someone who doesn't turn up stays on the list. The captain moves someone across to even it out.

## M8 — Billing (the start of v2)

- The plan's page (until when it's paid, paying, extra places, what was paid), the pause, the reminders to the admin, and splitting the cost across the team.
- It goes online switched off. The owner picks the launch day.

**Done when:** a team pays a real month, and it shows in the app.

**Status (2026-12-26): online, switched off until 2026-12-31 (M19).** Pull request 12 is merged and https://5aside.site runs it. What's left, and who does it: [BILLING.md](BILLING.md#order-of-work).
- Payments were only tried with a pretend Stripe on this computer. The real one is still to be tried, first in its test mode.
- Tested with three people logged in at once (an admin, a captain and a plain member): the trial, its end, the 3 extra days, the pause, paying, extra places, splitting, a refund, a second team with no trial, and a team that never pays.
- Stripe's confirmation arriving late, three times, or only later: the months are added once, and the page never claims more than it knows. Eight at the same moment also add them once.
- Without signal: the phone works out the pause by itself, and an answer that arrives after it is refused and explained.
- The app from before M8 works with the new database, with billing off.
- The app and the database give the same dates and prices for every day of three years.

## M9 — The Gestor dashboard

- A page for the people who run the app: the numbers, every team's plan, activating and ending plans by hand, and a record of who did what.
- "Pedir ativação" for team admins while payments by Stripe are off. So the plan can be launched without Stripe.

**Done when:** a team asks for a plan, the owner activates it in the dashboard, and the team's admin gets the alert.

**Status (2026-12-27): online at https://5aside.site, with its owner set.** The plan was switched on later, on 2026-12-31 (M19). Still to be tried: a real alert to a Gestor. The rules are in [GESTOR.md](GESTOR.md), and going online is step 17 of [HOSTED-SETUP.md](HOSTED-SETUP.md#17-put-the-gestor-dashboard-online).

## M10 — Matches between teams, part 1 (the start of v3)

- "Contra outra equipa" when booking a game, with a link to challenge the other team, or picking one you've already played.
- The other team accepts, and the match is in both. A new day, time or pitch waits for the other team's yes, and either one can cancel.
- Alerts for all of it. Everything a game already has (answers, guests, reminders, payments, finding players) works the same.

**Done when:** a captain challenges a team that isn't on 5aside yet, that team joins through the link and accepts, and both see the match.

**Status (2026-12-27): live.** The alert sender, the database and the app are online. Still to be tried there: a real match between two teams, and its alerts on a real phone (step 18 of [HOSTED-SETUP.md](HOSTED-SETUP.md#18-put-matches-between-teams-online)). The rules are in [MATCHES.md](MATCHES.md).

## M11 — Matches between teams, part 2: results

- The score of a match, who played and who scored, written by either captain or admin.
- The other team confirms. Without an answer in 48 hours it counts, and if they disagree it stays "por confirmar" until both say the same.
- Equipa → Resultados: the record, every match, and each player's matches and goals.
- Alerts for all of it, only to the captain and the admin.

**Done when:** one captain writes a score, the other confirms it, and it shows in both teams with each one's scorers.

**Status (2026-12-28): live.** The alert sender, the database and the app are online, and the owner tried results there the same day. Still worth trying: a score that another team's captain confirms or disputes (step 19 of [HOSTED-SETUP.md](HOSTED-SETUP.md#19-put-the-results-online)). The rules are in [MATCHES.md](MATCHES.md).

## M12 — Matches between teams, part 3: find an opponent

- "Aberta a desafios": a team marks its area, level, distance and days, and other teams can find it.
- "Encontrar adversário" on a match without one: open teams near the pitch, up to 5 challenged at once, and the first to accept gets it.
- The captain's and the admin's phone numbers, if they want, for the other team until the day after the match.
- "Não receber desafios desta equipa".

**Done when:** a captain without an opponent challenges two teams nearby, one accepts, the other is told it's taken, and the two captains can call each other.

**Status (2026-12-28): live.** The alert sender, the database and the app are online. Still to be tried there: a search with a second team, and its alerts on a real phone (step 20 of [HOSTED-SETUP.md](HOSTED-SETUP.md#20-put-finding-an-opponent-online)). It needs several teams on 5aside in the same area to be useful. The rules are in [MATCHES.md](MATCHES.md).

## M13 — Tournaments, part 1: create and play (the start of v4)

- Anyone with an account creates a tournament, with or without a team: league, knockout, or groups and then knockout, with up to 32 teams.
- Teams enter with a name the organiser types and an invite link, on 5aside or not.
- The app draws the matches and sets the times. The organiser writes the results, and the tables and the knockout update.
- Prizes, and a public page that anyone with the link can follow without an account.
- "Pedir para publicar", activated by a Gestor, and a record of every tournament in the dashboard.

**Done when:** someone without a team creates a tournament with 10 teams, some that aren't on 5aside accept, a Gestor activates it, and a phone without an account follows it to the winner.

**Status (2026-12-28): live.** The alert sender, the database and the app are online. A whole tournament was played in the browser on this computer, from creating it without a team to the winner. The owner tried it online the same day, and it worked (step 22 of [HOSTED-SETUP.md](HOSTED-SETUP.md#22-put-tournaments-online)). The rules, and parts 2 (M14) and 3 (M15), are in [TOURNAMENTS.md](TOURNAMENTS.md).

## M14 — Tournaments, part 2: people

- Helpers, such as referees, who write results on their own phone, each with their own link.
- Who scored in each match, and the list of top scorers. The organiser chooses who sees the names.
- Alerts for the captains who have an account, and for the helpers.

**Done when:** a referee writes a score and the scorers on their own phone, and the captains who have an account get the alert.

**Status (2026-12-29): live** (step 25 of [HOSTED-SETUP.md](HOSTED-SETUP.md#25-put-part-2-of-the-tournaments-online)). The owner tried a helper's link there the same day, and it worked. A captain's alert on a real phone isn't confirmed yet. The rules are in [TOURNAMENTS.md](TOURNAMENTS.md#part-2-step-by-step).

## M15 — Tournaments, part 3: money and teams

- The organiser says what each team pays, and ticks the ones that have paid. The money never goes through 5aside.
- Whoever accepted an invite puts the tournament's games in their 5aside team: one for each day, on Início, with "Vou", reminders and the split of the cost.
- The results count in the team's record.

**Done when:** the organiser marks who has paid, and a 5aside team answers "Vou" to its next tournament match.

**Status (2026-12-29): live.** The alert sender, the database and the app are online. It was tried in the browser on this computer with an organiser, a captain and a player. The owner hasn't tried it online yet (step 26 of [HOSTED-SETUP.md](HOSTED-SETUP.md#26-put-part-3-of-the-tournaments-online)). The rules are in [TOURNAMENTS.md](TOURNAMENTS.md#part-3-step-by-step).

## M16 — Tournaments: matches being played

- The organiser chooses 1 or 2 parts and the break between them, and the schedule makes room for it.
- From the tournament's first day, the organiser and the helpers start a match, take it to the break and to the second part, and end it with the result.
- Everyone sees it as "A jogar", with the minute.
- Each result alerts the captain of every team, not only the two that played.

**Done when:** a referee starts a match on their phone, and someone with only the link sees it being played.

**Status (2026-12-30): live.** The database and the app are online. It was tried in the browser on this computer with an organiser, a referee, a captain and a visitor. The owner hasn't confirmed trying it online yet, nor an alert on a real phone. Step 27 of [HOSTED-SETUP.md](HOSTED-SETUP.md#27-put-the-matches-being-played-online). The rules are in [TOURNAMENTS.md](TOURNAMENTS.md#part-4-step-by-step).

## M17 — Tournaments: everyone's list

- **Torneios** gets two tabs: everyone's tournaments, and mine.
- Everyone's has the ones that are on, the next ones, and the ones that ended in the last 30 days, with matches being played, results, who scored and who won.
- Being there is the organiser's choice, asked when creating the tournament and open to change at any time. Only people with an account see the list.

**Done when:** someone who isn't in any tournament opens Torneios and sees what's on, with the results and who scored.

**Status (2026-12-31): live.** The database and the app are online. It was tried in the browser on this computer with an organiser, someone else with an account and a visitor. The owner saw the list online on the same day. Step 28 of [HOSTED-SETUP.md](HOSTED-SETUP.md#28-put-everyones-list-of-tournaments-online). The rules are in [TOURNAMENTS.md](TOURNAMENTS.md#part-5-step-by-step).

## M18 — Tournaments: Torneios externos

- **Torneios** gets a third tab, with tournaments played outside 5aside: name, place, days, a link and a short text.
- Only information. The Gestores write it, in the tab itself, and each one stays until a Gestor takes it out.

**Done when:** a Gestor adds one, and someone else with an account sees it.

**Status (2026-12-31): live.** The database and the app are online, and the owner tried it there on the same day. Before that, it was tried in the browser on this computer with a Gestor and with a team's admin, who can't write there. Step 29 of [HOSTED-SETUP.md](HOSTED-SETUP.md#29-put-torneios-externos-online). The rules are in [TOURNAMENTS.md](TOURNAMENTS.md#part-6-step-by-step).

## M19 — Preços

Asked for by the owner on 2026-12-31: a new menu entry about what things cost: creating tournaments, managing a team, more people in a team, more teams in a tournament.

- **Preços** is in the menu, on phones and on computers, for everyone with an account, with or without a team.
- **A public page, `/precos`,** says the same to people without an account and to Google. To use the app they still need an account, with a code by email.
- **Team:** €10 a month, and €3 a month for each 5 extra places. While billing is off, the page in the app starts with **Grátis por agora** and gives the €10 as what it will cost.
- **Tournament:** preparing is free. Publishing costs €10 up to 10 teams, and €1 more for every 2 teams after that, up to 32.
- Every amount comes from one file, `src/lib/prices.ts`, in the app and on the public pages.

Decided by the owner on 2026-12-31:

1. **Payments for teams are switched on now.** The day it goes online is the launch day: the teams there are get 15 free days from then, and the public pages stop saying it's free.
2. **Extra places** are asked for in the app, which takes the request once billing is on.
3. **Paying** is still agreed by email, or by WhatsApp. The number isn't chosen yet: `src/lib/contact.ts` has the place for it, and nothing shows until then.
4. **The prices are public,** so that Google finds them.
5. **No VAT** is added to the prices, and **refunds** are asked for by talking to the 5aside team.

Details filled in, to be confirmed by the owner:

- **Six entries in the phone's menu.** Each is as wide as its word, so they also fit on the narrowest phones.
- **"São preços finais: não se acrescenta IVA"** is how the page says there's no VAT.
- **The page doesn't say when a refund is given,** only who to talk to.

**Done when:** someone finds out what a team or a tournament costs without asking.

**Status (2026-12-31): online, with payments for teams switched on.** Step 30 of [HOSTED-SETUP.md](HOSTED-SETUP.md#30-put-preços-online-and-switch-payments-on). Still missing: the WhatsApp number.

## M20 — The Coach

Asked for by the owner on 2027-01-01: a helper inside the app that people can ask anything.

- **A button at the bottom right** opens a conversation with an AI (Claude Haiku 5.5).
- It **answers "how do I…?"** about 5aside, and **prepares** a tournament, a game or training, a poll, or the split of a game's cost.
- It **never does anything alone**: it shows a card, and only the person's tap creates it.
- **For people who say they're 18 or older**, 20 messages a day each, and at most $8 a month in all.

The decisions, how it works and what goes to Anthropic are in [COACH.md](COACH.md).

**Done when:** someone who has never used 5aside creates a tournament by talking to it, and the month's cost stays under the limit.

**Status (2027-01-01): online, and on for everyone.** The owner tried it and it worked. Step 31 of [HOSTED-SETUP.md](HOSTED-SETUP.md#31-put-the-coach-online).

## M21 — The Coach in the Painel

Asked for by the owner on 2027-01-01, after trying The Coach.

- **A page in the Painel** with the conversations of the last 30 days, what each one and each month cost, and a switch: Ligado, Só Gestores or Desligado.
- **Answers appear word by word.**
- **People are told first.** Conversations weren't kept until now, and the app said so. Everyone sees the first screen once more, and only what they write after that is kept.

**Done when:** the owner sees in the Painel what people ask, what it costs, and can turn it off without asking anyone.

**Status: online since 2027-01-01.** The owner tried it the same day, and it works: the switch, the new first screen and a kept conversation. Step 32 of [HOSTED-SETUP.md](HOSTED-SETUP.md#32-put-the-coach-in-the-painel-online).

## Not in the MVP

- **v2:** billing, as milestones M8 and M9 (above).
- **v3:** matches against other teams. Part 1 is M10 (above). Part 2, results, scorers and player numbers, is M11 (above). Part 3, finding an opponent, is M12 (above).
- **v4:** tournaments. Part 1 is M13 (above). Part 2, scorers, helpers and alerts, is M14 (above). Part 3, entry fees and the games inside each team, is M15 (above). Matches being played are M16 (above). Everyone's list is M17 (above). Torneios externos are M18 (above).
- **Later:** English, Google login, chat (never 😄).

## Decisions to make along the way (each has a default)

| When | Decision | Default |
|---|---|---|
| M0 | Hosting | Cloudflare |
| M0 | Who creates the Supabase project (free plan) | **Decided:** Claude, in your second Supabase account, through a connection set up only for this project folder. Steps in [HOSTED-SETUP.md](HOSTED-SETUP.md) |
| M0 | Email sender (SMTP) for login codes and notifications | Resend, sending from 5aside.site (HOSTED-SETUP step 7) |
| M0 | Database default for rows the server creates (events from pg_cron, notifications, guests) | Native `uuidv7()` if Supabase's Postgres has it, otherwise the `pg_uuidv7` extension, otherwise `gen_random_uuid()` |
| M6 | Map and address search provider | **Decided:** OpenFreeMap for the map and Photon for the address search. No account or key. Neither promises to stay available, so the pitch can also be marked by tapping the map |
| M3 | Web Push library for the Edge Function | **Decided:** `@block65/webcrypto-web-push` for the encryption, with our own signature |
| M4 | Who can create polls | **Decided:** admin and captain |
