# 5aside — Product decisions

Last updated 2026-12-25.

## Name (decided by the owner, 2026-12-22)

- The app is called **5aside**, written in lower case. It was Peladinhas before.
- The domain is **5aside.site**, registered through dominios.pt. The real app will live there.
- The GitHub repo, the project folder and the Supabase connection keep the old name. Players never see them, and renaming the repo would break the demo's address.

## Concept

- A PWA for casual 5-a-side football ("peladinhas") and the teams that play it.
- A **team** is both things:
  - a group of friends who split into two sides every week (MVP);
  - a squad that plays other teams (v3) and enters tournaments (v4).
- **No chat.** Decisions happen through polls, and WhatsApp stays for the banter. Invites are shared as a link, usually through WhatsApp.
- It must work **offline as well as online**.
- The owner has a real group ready to be the first users.

## Roles

- **Admin**: owns the team, pays for the plan, and can change every member's role.
- **Captain**: exactly one per team. The captain can also be the admin.
- **Member**.
- A user can belong to several teams.

## Games and the attendance poll

- A game or training has a date, a time and a location (the pitch), and can repeat weekly.
- The **attendance poll** offers Vou / Não vou / Talvez and shows the game location.
  - There is **no cap**: more than 10 people saying "Vou" is fine.
  - 10 is the **minimum** for 5-a-side.
- When there aren't enough players, members can tap **"Encontrar jogador perto de mim"**.
  - It searches users across the whole app who have **"Aberto para jogo"** switched on and live near the game location.
  - The team sends an invite, and the player accepts or declines.
- **Generic polls** exist too: any question, with several options. Their rules are [below](#polls).
- **Team balancing**: split the confirmed players into two even sides. It comes late in the MVP.
- Results and per-player stats are a future feature.

## Notifications

- Web push, with email as a backup.
- Onboarding has a guided "install the app" step, because iPhone only delivers web push after Add to Home Screen (iOS 16.4+).

**The four rules (decided by the owner, 2026-12-23):**

1. **Quiet hours:** no alerts between 23:00 and 09:00, unless a game that's about to start is cancelled.
2. **Weekly games:** one alert when the game is booked. After that only reminders, 24 hours and 3 hours before answers close, and only to people who haven't answered.
3. **"Lembrar":** the captain or the admin can use it once every 12 hours per game.
4. **Email:** only for people without notifications turned on, and only for a new game, a cancelled game and the last reminder.

**Also decided by the owner (2026-12-23):** people get an alert when a game's time or place changes, plus an email if the game is less than 24 hours away.

## Polls

**The four rules (decided by the owner, 2026-12-23):**

1. **Who creates them:** the captain and the admin.
2. **One vote per person**, which can change until the poll closes.
3. **Votes aren't secret:** the whole team sees who voted for what.
4. **Alerts:** one when a poll is created, and one 24 hours before it closes, only to people who haven't voted. "Lembrar quem falta" works as it does for games: once every 12 hours, and nothing between 23:00 and 09:00. Polls never send emails.

## Money

- **Subscription:** €10/month per team, with a 15-day free trial.
  - The admin pays for months in advance through Stripe Checkout (card and MB WAY). Nothing renews by itself, because MB WAY can't. The rules are [below](#billing).
  - Monthly because more features will be added over time.
- **The split is tracking only.** The app shows each member their share ("Deves €1 ao admin"), and members pay the admin directly.
- **Pitch rental is tracking only** (who has paid, who owes). The app never holds or moves money between members. The rules are [below](#pitch-money).
- **Team size:** up to 15 members. Extra places cost €3/month for each pack of 5.
- **Guests** (one-off players with no account) don't count towards the limit and don't need an account.
- **Tournaments (v4):** the organiser pays €10 for one with up to 10 teams, and €1 more for every 2 extra teams. Decided on 2026-12-28, in [TOURNAMENTS.md](TOURNAMENTS.md).
- **Why one payer:** Stripe's EEA card rate is about 1.5% + €0.25 per charge.
  - Ten €1 charges cost about €2.65 in fees.
  - One €10 charge costs about €0.40.

## Billing

**The rules (decided by the owner, 2026-12-26).** The details are in [BILLING.md](BILLING.md).

1. **Paying:** 1, 3 or 6 months in advance, or any other number, always €10 a month.
2. **A team that doesn't pay** has 3 more days, then it's paused: nothing new, and no answers on games after that day. Everyone can still see everything, nothing is deleted, and paying brings it back.
3. **Who doesn't pay:** the owner's own group, for good. Other teams that exist on launch day get a new 15-day trial.
4. **One free trial per person.**
5. **A +5 pack costs €3 a month.**
6. **The admin can split what they paid** across the whole team. It works like the pitch money.
7. **Refunds:** only within 14 days. The owner wants a good reason first, but the law doesn't allow asking for one, so how it works is still open. Since 2026-12-31 the pages just say to talk to the 5aside team.
8. **No VAT** is added to the prices (2026-12-31).

What was filled in while building it, to be confirmed by the owner, is in [BILLING.md](BILLING.md#details-filled-in-while-planning-and-building).

**The Gestor dashboard (decided by the owner, 2026-12-26).** For now nobody pays online, so the people who run the app activate plans by hand, in a page only they see. The owner chooses who they are. The seven rules, and what was filled in while building it, are in [GESTOR.md](GESTOR.md).

**Matches between teams (decided by the owner, 2026-12-27).** Version 3 comes in three parts: challenge and play (M10), results (M11), and finding an opponent (M12). The eight rules of parts 1 and 2, the eight of part 3 (decided on 2026-12-28), and what was filled in while building them, are in [MATCHES.md](MATCHES.md).

## Pitch money

**The five rules (decided by the owner, 2026-12-25):**

1. **Who records it:** any member can say they paid ("paguei eu"). The captain and the admin can also record it for someone else.
2. **Who shares the cost:** the list starts with everyone who said "Vou", plus guests. Whoever records it can add or remove people before saving, because some don't show up and others come without answering.
3. **Guests:** whoever brought them pays for them ("tu + 1 convidado").
4. **Who sees it:** the whole team sees who has paid, as with votes.
5. **Alerts:** one when it's recorded, and one 3 days later to whoever still owes. "Lembrar quem falta" works for whoever paid, the captain and the admin, once every 12 hours. Nothing between 23:00 and 09:00, and never by email.

**Told to the owner with those rules, without objection:**

- It can only be recorded once the game has started. The price comes from the game and can be changed.
- The parts add up to exactly what was paid, so some people may pay a cent more than others.
- Debts from different games stay separate. If two people owe each other, both show.
- "Já paguei" and a confirmation can both be undone.
- Someone who leaves the team still shows as owing.
- The €10/month plan can be split the same way, once the admin has paid it ([Billing](#billing), rule 6).

## Privacy (find a player)

- "Aberto para jogo" is opt-in. Switching it off removes the user from search.
- Only an approximate home location is stored (rounded to roughly 1 km).
- Other users see a distance range ("2 a 5 km"), never an address.

Decided by the owner on 2026-12-25, for M6:

- **The captain or the admin marks each pitch on the map**, once. Until then, whoever taps "Encontrar jogador" is told the pitch isn't marked yet.
- **An invited player sees** the team's name, who invited them, the day and time, the pitch, the price and how many are going. They don't see the names of the other players.
- **First to accept gets the place.** When the game reaches its minimum, the other invites close and those players are told it's full.
- **A found player pays their own part.** They see the price before accepting, and in Pagamentos they only see their own part.
- **Adults only.** People confirm they're 18 or older when they switch on "Aberto para jogo".
- **Alerts:** the invited player gets a notification. Whoever invited them and the captain are told when they accept or drop out later. No emails, so strangers can't fill anyone's inbox. Nothing between 23:00 and 09:00.
- The search shows "menos de 2 km", "2 a 5 km" or "5 a 10 km", so nobody can work out where someone lives. It shows games played, not an attendance percentage.
- Someone without a team can switch on "Aberto para jogo" too.

## Phases

| Phase | Scope |
|---|---|
| MVP | Teams, members and roles, invite link, games and trainings (repeating), attendance poll, generic polls, find a player nearby, push notifications, pitch-money tracking, team balancing |
| v2 | Billing: trial, €10/month, extra slots, split shown to members |
| v3 | Matches against other teams: challenge, accept, result, scorers, player stats |
| v4 | Tournaments: league, groups or knockout, results, tables, prizes, a public page, scorers, referees, and who has paid the organiser |

## Stack

- **Vite + React + TypeScript single-page app**, not Next.js. An offline-first app is simpler when the whole app runs in the browser and moving between screens never needs a server.
- **Tailwind CSS 4.**
- **vite-plugin-pwa** (Workbox) for the offline app shell and web push.
- **Supabase:**
  - Postgres, with PostGIS for the "near me" search;
  - Auth and Row Level Security;
  - Edge Functions for Stripe webhooks, sending push and scheduled reminders.
- **TanStack Query** with its cache saved in IndexedDB, plus an outbox for writes made offline (votes, payment marks) that syncs when the connection is back. A vote is one row per user, so the last write wins.
- **Online only:** find a player, payments, invites, sign-up.
- **Stripe Checkout** (card and MB WAY) for paying the plan, one payment at a time.
- Revisit a sync engine (for example PowerSync) when match stats need to be entered offline at the pitch.

## Design direction

- References: FotMob, Flashscore and SofaScore. Borrow their qualities, not their branding: dark mode first, dense card lists, data up front, one accent colour.
- Own palette and logo.
- UI language: PT-PT first, English later.

## Accepted with the mockup (2026-12-16)

These were open questions. The mockup assumed an answer for each, and the owner approved it.

- **One admin per team**, plus exactly one captain, who can be the same person.
- A player found through "find a player" joins **that one game as a guest**, not the team.
- When more than 10 say "Vou", the extra players **take turns coming on**.
- Extra places are sold in **packs of +5**.

## Captain's player score (decided by the owner, 2026-12-16)

- The captain gives each member a **score from 1 to 10**. It is used to balance the sides.
- **Only the captain and the admin can see the scores.** Members see the balanced sides without anyone's score.
- The database enforces this: scores live in their own table, readable only by the captain and the admin (see [ARCHITECTURE.md](ARCHITECTURE.md)).

## Balancing the sides (decided by the owner, 2026-12-26)

- **Always two sides**, Coletes and Sem coletes, made by the captain or the admin. The goalkeepers are split between them.
- **The captain can change the suggestion by hand.** Tapping a player moves them to the other side, and the captain sees right away how even the sides are.
- **Someone without a score counts as the team's average**: guests, players found nearby and new members. The captain sees "sem pontuação" next to them.
- **Members see the names on both sides**, with no scores and nothing about which side is stronger. A found player only sees their own side, because they don't see the other players' names.
- **Alerts:** when the captain confirms, everyone who said "Vou" and uses the app is told their side. If the sides change later, only whoever switched is told. No emails. Nothing between 23:00 and 09:00.
- **The app never moves anyone by itself.** Someone who drops out leaves their side, and someone new shows as "sem equipa". The captain gets an alert, and can redo the sides until the game ends.
- **Trainings too**, not only games.

## Positions (decided by the owner, 2026-12-22)

Each player picks one:
- **Guarda-redes**;
- **Qualquer posição**, which means any position except goalkeeper;
- a **football** position: Defesa, Médio or Avançado;
- a **futsal** position: Fixo, Ala or Pivô.

## Games and voting (decided by the owner, 2026-12-22)

- **Voting closes 24 hours before the game.** The captain can change that for each game.
- **An answer can still change after that, until the game starts**, but it's marked as late so the captain notices.
- **Any member can add a guest** to a game, and their name shows next to the guest. Only the captain, the admin or whoever added the guest can remove them.
- **The pitch is a typed name and address**, with an "Abrir no mapa" button. The exact map pin waits for "find a player" (M6), which is what needs it.

## Decided while building the pitch money (2026-12-25, to be confirmed by the owner)

- **Whoever paid confirms, or the admin.** The admin can't confirm their own part, unless whoever paid has left the team. The captain can record, remind and delete, but doesn't confirm money that isn't theirs.
- Whoever paid can also mark someone as paid who never tapped "Já paguei" (cash in hand), or answer "não recebi".
- **To correct a mistake, it's deleted and recorded again.** Whoever recorded it, whoever paid, the captain and the admin can. The marks of who had paid are lost, and the app says how many before deleting.
- Whoever paid also gets the first alert when someone else recorded it for them, because they're the one who confirms. They aren't alerted each time someone taps "Já paguei": that shows on Início and on Pagamentos.
- Someone who says they've paid stops getting reminders, even before it's confirmed.
- **Names are kept as they were that day**, so a debt still says whose it is after someone leaves the team. In games and polls the name goes.
- Someone who has left can't open the payment any more and isn't reminded. Whoever paid marks it when the money arrives.
- The app says "Deves €5 a João", without "ao" or "à", because it doesn't know which one is right for each person.
- Games from the last 30 days that had a price and aren't recorded yet show on Pagamentos, trainings included. A game without a price can be recorded from its own page, or on Pagamentos under "Mostrar jogos sem preço marcado".
- **A guest whose host has left the team** counts for whoever paid, until someone changes it before saving.
- The admin's buttons on someone else's payment say "Marcar pago" and "Não pagou", because the money isn't theirs. "Recebi" and "Não recebi" are for whoever paid.
- A cancelled game can't be recorded.

## Decided while building polls (2026-12-23, to be confirmed by the owner)

- **Closed means final.** A vote given without signal only counts if it arrives before the poll closes, and the app says so while it waits. Otherwise a result people have already seen could change.
- A poll has 2 to 6 different options, and stays open for 1, 2, 3 or 7 days. A team can have 20 open at once.
- A poll open for one day has no 24-hour reminder: it would arrive together with the news of the poll. "Lembrar quem falta" still works.
- Nobody is reminded twice about the same poll within 2 hours.
- Tapping your own option again takes the vote back.
- **Polls show on Início and on Equipa** (above the members), the same list in both. You asked for Equipa on 2026-12-25. "Back" from a poll returns to the one it was opened from, and to Início from an alert or a shared link.
- A closed poll stays in that list for 7 days, so everyone sees how it ended. After that it only opens from its link or alert.
- Someone who leaves the team stops counting in open polls. Closed ones keep their vote, without the name.
- Someone who joins after a poll closed doesn't show up as missing a vote.
- **Not built yet:** deleting a poll, closing it early or correcting a typo.

## Decided while building notifications (2026-12-23, to be confirmed by the owner)

- Whoever does something isn't alerted about it.
- A cancelled game is announced to everyone except those who said "Não vou".
  - "About to start" means before 11:00 the next morning: only then does a cancellation go out at night.
- **Added:** an alert, and an email, when a cancelled game is put back on. Without it, people who saw "cancelado" wouldn't show up.
- **Added:** an on/off switch for the emails, in Perfil.
- "Faltam X" goes to the captain and the admin when answers close, or 3 hours before the start if answers stay open until then. Guests count as players. It also goes out if someone drops out later and leaves the game short.
- A reminder that falls at night waits for 09:00 if that still leaves an hour to answer. Otherwise it goes out at 22:00 the evening before.
- Two reminders about the same game are never less than 2 hours apart. A game booked at the last minute skips the ones that are already late.
- "Lembrar" says how many people it reached, and how many of them will only see it when they open the app.
- At most 60 alert emails a day. The free Resend plan sends 100, and the login codes need the rest.
- Turning notifications on sends one message straight away, to show that it works. Logging out turns them off on that device.
- "Agora não" hides the invitation to turn them on for 30 days.
- When a game changes:
  - Another time tells everyone, including who said "Não vou": the new time may suit them. Another pitch leaves those people alone.
  - "Less than 24 hours away" counts the old time as well as the new one, so nobody turns up today for a game that moved to next week.
  - Changing the next ones too sends one alert, not one per week.
  - Several changes at night send one alert at 09:00, with how it was and how it is now. If the game ends up back where it was, nobody hears anything.
  - Changing the duration, the minimum, the price or the deadline alerts nobody. Neither does correcting the pitch's address.
  - The quiet hours apply. If a game is moved at night to before 09:00 the next morning, people only see it in the app.

## Decided while building games (2026-12-22, to be confirmed by the owner)

- Only the captain and the admin create, change or cancel games.
- A game booked less than 24 hours ahead has no earlier deadline: people answer until it starts.
- Changing a weekly game asks whether it's just this one, or this one and the next ones. Answers already given are kept.
  - "And the next ones" means all of them, including one that was moved on its own. The form says so before saving.
- "Deixar de repetir" keeps the game you're looking at and deletes the later ones.
- A cancelled game stays visible, marked "Cancelado", until its time has passed. It can be put back.
- Someone who leaves the team loses their answers for games that haven't started.
- Times are always Portugal mainland time (`Europe/Lisbon`), in summer and winter.

## Decided while building teams (2026-12-22, to be confirmed by the owner)

- **Any member can share the invite link.** Only the admin can renew it.
- The link doesn't expire. Renewing it is how you stop an old one from working.
- Someone the admin removes can come back with the same link, until the admin renews it. Renewing it automatically would break the link already shared in the group's WhatsApp.
- One person can be the admin of **at most 5 teams**. There's no limit on how many teams they play in.
- The admin has to hand over before leaving. If nobody else is left, leaving closes the team.
- If the captain leaves or is removed, the admin becomes captain until they choose someone.

## Decided during planning (2026-12-16, to be confirmed by the owner)

- **The captain can change the minimum** for each game (default 10; 12 for 6-a-side, 14 for 7-a-side).
- Login is a **6-digit email code**, not a magic link, so it works inside the installed app on iPhone. See [ARCHITECTURE.md](ARCHITECTURE.md).

## Public pages, contact and sponsors

Asked for by the owner on 2026-12-28: a free team draw, a home page that explains the app, a contact and a privacy page, and a page for sponsors. Not in the app stores for now: the app installs from the site.

Confirmed by the owner on 2026-12-29:

- **The public address is `contacto@5aside.site`**, forwarded to the owner's inbox. Their own address never appears on the site.
- **The privacy page says "5aside Team"** answers for the data. Whoever checks the page has to say if that's enough ([PRIVACY.md](PRIVACY.md)).
- **A sponsor gets** a place on the page with a logo, a line and a link, and their name on the login page and at the foot of the public pages. **Nothing shows inside the app, and there are no prices on the page:** each one is agreed by email ([SPONSORS.md](SPONSORS.md)).

To be confirmed by the owner:

- **The free draw keeps nothing** and never asks for an account.
- **Part 2 of the tournaments:** how helpers join, when the scorers' names are hidden, and which alerts go by email ([TOURNAMENTS.md](TOURNAMENTS.md#details-filled-in-while-planning-and-building-to-be-confirmed-by-the-owner)).
- **The Coach is only for people who say they're 18 or older**, and stops at $8 a month, not €10 ([COACH.md](COACH.md#details-filled-in-by-claude-to-be-confirmed-by-the-owner)).
- **Conversations with The Coach are kept for 30 days**, only from people who were told, and the Painel doesn't say who wrote them (same place).
- **Part 3 of the tournaments:** one game per day in the team, what's the organiser's and what's the captain's, and who sees what has been paid (same place).

## Still open

- Whether a published tournament can show up in Google. For now it doesn't ([SEARCH.md](SEARCH.md#what-stays-out-of-google)).
- How refunds work in the first 14 days ([BILLING.md](BILLING.md#refunds-one-point-still-open)).

The build plan is in [MVP-PLAN.md](MVP-PLAN.md).
