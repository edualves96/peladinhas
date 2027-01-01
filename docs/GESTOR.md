# The Gestor dashboard (M9)

A page inside 5aside, only for the people who run the app: the numbers, and activating or deactivating a team's plan by hand. It lets the plan be launched without Stripe.

The level is called **Gestor**, because "admin" already means a team's admin.

## The rules (decided by the owner, 2026-12-26)

1. **Who gets in:** only the owner at first. The owner can add and remove Gestores, and nobody else can.
2. **Activating a team:** 1 to 12 months or free for good, and extra places if wanted. A note can be added, like "MB WAY, 10 jan". If the team still has days left, the new months start after them.
3. **Deactivating:** the plan ends that day, the team has the usual 3 more days, and then it's paused. Nothing is deleted, and it can be activated again.
4. **While online payments are off,** a team's admin sees **Pedir ativação** instead of Pagar. The Gestores get an alert with the team and the months wanted, agree on the payment by email, and activate it. The team's admin gets an alert when it's done.
5. **The numbers,** with totals and a chart by week:
   - teams: new, active, on trial, paid, paused;
   - people: new, active in the last 7 and 30 days;
   - use: games, answers, polls, pitch payments, invites to nearby players;
   - alerts: phones with notifications on, alerts sent or failed;
   - money: what the plans brought in, by hand and by Stripe.
6. **What a Gestor sees about people:** team names, cities, how many members, and the name and email of the team's admin. **Never** player scores, votes, who owes whom or where people are.
7. **Where:** a page inside 5aside, made for the computer and fine on the phone, with a list of who activated or deactivated what, and when.

### Details filled in while building

The owner can change any of these.

- **How much was received** is part of activating, filled in with the usual price. It can be changed, down to €0 for an offer. Without it, the money numbers would be guesses.
- **Giving money back by hand** is written down on that payment. It ends what was paid for on that day, as a refund in Stripe does. It's also how a mistake is undone.
- **The team's admin counts as the one who paid,** so they can split the cost across the team as usual.
- **Before the launch day** a team can already be activated or made free for good. Extra places work at once and don't run out while they wait. The months wait too: they start after the 15 free days that begin on launch day. Nobody gets an alert about any of it, because for the team nothing changes yet, and the dashboard says so at the top.
- **Deactivating before the launch day** takes back what was activated, and the team still gets its 15 free days.
- **A team that's free for good** can have extra places too. To give it paid months, deactivate it first.
- **Deactivating doesn't send an alert that day.** The admin sees it on Início, and gets the usual alert when the team is paused.
- **A request** can be changed by asking again, up to 3 times a day per team. A Gestor can dismiss one that came to nothing.
- **An active team** had a game or an answer in the last 30 days. **An active person** opened the app: it comes from when their login was last renewed, so nothing new is recorded about anyone.
- **Active people, and teams on trial, paid or paused, are only shown as they are today.** The app doesn't know what they were in past weeks.
- **Alerts are kept for 60 days**, so their chart shows 8 weeks. The others show 12. A team that was closed leaves the numbers.
- **A team that's trying Stripe out** (`testing`) isn't counted in the money.
- **"Só lugares"** (extra places alone) shows up once the team has paid or activated months, because places last until those months end.
- **A request reaches every Gestor by notification and by email,** like the reminders about the plan do, because a team may be waiting.
- **Dismissing a request sends no alert.** The admin sees that they can ask again.
- **What the database refuses is shown at the top of the team's page,** which refreshes at the same time: usually another Gestor has just changed the same team.
- Launch day and "payments by Stripe are on" are still set in the database ([BILLING.md](BILLING.md)), not in the dashboard.

### Tournaments (M13)

**Torneios** lists every tournament there ever was, with who organises it, and is where one is published. The rules are in [TOURNAMENTS.md](TOURNAMENTS.md#details-filled-in-while-planning-and-building-to-be-confirmed-by-the-owner). Its money is shown apart from the plans'.

**Torneios externos** (M18), the ones played outside 5aside, are written in the app itself: the tab in Torneios has the buttons for a Gestor. What each one does there is in **Registo**. The rules are in [TOURNAMENTS.md](TOURNAMENTS.md#part-6-step-by-step).

### The Coach (M21)

**The Coach** has the switch of the AI helper, what each month cost against the limit of $8, and the conversations of the last 30 days, without saying who wrote them. Every Gestor sees it, and each change of the switch goes in **Registo**. The rules are in [COACH.md](COACH.md#details-filled-in-by-claude-to-be-confirmed-by-the-owner).

## How it's built

- **The rule lives in the database.** Every function checks who's asking (`private.require_manager()`, `private.require_owner()`). Hiding the page is only for tidiness.
- `private.managers`: who they are. Only one can be the owner, and that's set by hand, never by the app.
- **Activating by hand writes a normal payment** in `private.plan_payments`, marked `by_hand`. So the days, the extra places, the history and splitting the cost all work without a second set of rules.
- **Deactivating is a date**, in `private.plan_ends`. Everything the team had from before that moment stops on that day, whether it was a trial, paid months or free for good. What's activated later isn't touched.
- `private.plan_requests`: what teams asked for. One open per team.
- `private.manager_log`: who did what, and when. It outlives the team and the Gestor, with the names of that day.
- `private.billing.online_payments`: whether the app offers Stripe. While it's off, the database also refuses to start a payment, except for a team marked as `testing`. That way Stripe's test mode can be tried after the launch without opening it to everyone.
- **Nothing from the dashboard is saved on the device**, because it has other people's emails. It needs a connection.
- The page's code is downloaded only when it's opened, so nobody else carries it. The demo doesn't have it.
  - `LazyGestor.tsx` is what the rest of the app knows. It asks for the person's role, and downloads `GestorArea.tsx` with everything else.
  - The device remembers the role, so the way in shows without waiting. If it remembers a "no", it asks again before sending someone away.
- **The charts** are drawn by the app itself, with no library. The two colours were checked for people who confuse colours, and every number is also in a table.

## Making someone the owner

It's done once, in the database, because the app has no way to do it. The person must have logged in and chosen a name first.

```sql
insert into private.managers (user_id, is_owner) select id, true from auth.users where email = '…';
```
