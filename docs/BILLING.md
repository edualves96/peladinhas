# Billing (M8, the start of v2)

**Status (2026-12-31): switched on. The launch day is 2026-12-31, 15:34, and the teams from before it have free days until 2027-01-15.** The only one there was is the owner's own group, which is free for good since that day. Payments are agreed by email and activated by hand in the [Gestor dashboard](GESTOR.md): `online_payments` is still off. Stripe was only tried with a pretend one, never with the real one, not even in its test mode. Still open: how refunds work, and the list under [What only the owner can do](#what-only-the-owner-can-do), which comes before the first real charge.

Decided earlier: €10/month per team, paid by the admin, a 15-day free trial, up to 15 members, extra places in packs of +5, and the app shows each member their share.

## What changes the original plan

The plan was a monthly subscription paid by card or MB WAY. **MB WAY can't be charged automatically:** the person approves every payment on their phone ([Stripe](https://docs.stripe.com/payments/mb-way)). So a subscription that renews by itself only works with cards.

## Paying for months in advance

- The admin pays for 1, 3 or 6 months, or types another number, by MB WAY or card, on Stripe's own page. Always €10 a month.
- Each payment moves the team's "paid until" date forward. Paying early adds to the end, so no days are lost.
- **Nothing renews by itself.** The app reminds the admin before the date.
- That leaves out the hard parts of subscriptions: cancelling, failed renewals, a card still tied to someone who is no longer the admin, a closed team that keeps being charged.
- Automatic renewal by card can be added later, if admins ask for it.

### Not chosen: Stripe as the seller

Stripe has a service that sells in its own name, issues the customer's invoice and handles VAT ([Managed Payments](https://docs.stripe.com/payments/managed-payments), available to businesses in Portugal).

| | Months in advance (chosen) | Stripe as the seller |
|---|---|---|
| MB WAY | Yes | **No** ([list](https://docs.stripe.com/payments/managed-payments/how-it-works#payment-method-availability)) |
| Invoice to the customer | The owner's job, for every payment | Stripe's job |
| VAT | Depends on the owner's tax situation | Handled by Stripe |
| Stripe's fee on €10 | 1.5% + €0.25 = €0.40 | The same plus 3.5% (and 0.7% for subscriptions) = up to €0.82 |
| Left from €10 | €9.60, before the owner's own taxes | About €9.18, or about €7.31 if 23% VAT is inside the price |

Whether Stripe would add VAT to these sales isn't confirmed. Its docs say it depends on sales thresholds in each country.

## The rules (decided by the owner, 2026-12-26)

1. **Paying:** 1, 3 or 6 months in advance, or any other number, by MB WAY or card. Always €10 a month, with no automatic renewal.
2. **A team that doesn't pay** has 3 more days with everything working. After that it's paused:
   - no new games, polls, payments or invites to nearby players;
   - booked games after that day stay visible, but take no answers and send no alerts;
   - everyone can still see everything and settle old debts. Nothing is deleted;
   - paying brings it all back as it was.
3. **Who doesn't pay:** the owner's own group is free for good. Any other team that exists on launch day gets a new 15-day trial from that day.
4. **One free trial per person.** Someone who already had one can make another team, but has to pay before booking its games, with no extra days.
5. **A +5 pack costs €3 a month.** If it isn't renewed, nobody is removed, but nobody new can join.
6. **Splitting the cost:** after paying, the app offers to split it across everyone in the team that day, the admin included. It shows in Pagamentos and works like the pitch money. The admin can choose not to split.
7. **Refunds:** only within 14 days of paying. See below. On 2026-12-31 the owner chose what the pages say: whoever wants one talks to the 5aside team.
8. **No VAT** is added to the prices (2026-12-31). An accountant should confirm it: see the list below.

### Refunds: one point still open

**What the pages say since M19:** "Para um reembolso, fala com a equipa da 5aside." That promises nothing and refuses nothing, so each request is decided by the owner, with what follows in mind.

The owner wants a good reason before giving money back, because the team already had 15 free days. "Não gostei" shouldn't be enough.

**The law doesn't allow asking for a reason in the first 14 days.** For contracts made online, a consumer can withdraw "sem necessidade de indicar o motivo" (article 10 of [Decree-Law 24/2014](https://www.pgdlisboa.pt/leis/lei_mostra_articulado.php?nid=2062&tabela=leis&so_miolo=S)), and terms that limit this are forbidden (article 29). A free trial before a separate payment doesn't clearly change that.

**Proposed instead: the money back, minus the days already used.** Article 15 allows it if the customer asked, when paying, for the service to start right away. So:

- paying has a box to tick, asking to start now and accepting that the days used are paid for;
- "Pedir reembolso" shows for 14 days, with an optional question about why;
- the app tells the owner how much to give back. Example: €10 for 30 days, cancelled on day 9, gives back €7;
- after 14 days, nothing is given back.

This doesn't block building. It has to be settled before the first real charge. Two things wait for the answer:

- the words next to the box to tick. For now it only says "Quero que comece logo depois de pagar.";
- what happens to a payment that was already split across the team when the money comes back. For now the split stays, so people still owe their part and get the reminder, until the admin undoes it.

### Details filled in while planning and building

The owner can change any of these.

**Paying**
- "Another number" goes from 1 to 12 months. A team that already has more than a year ahead can't pay for more.
- Paying during the trial adds the months after the trial's last day. The extra places start right away.
- Paying in the 3 extra days continues from the day the plan ended, so those days aren't free. Once the team is paused, the months start on the day of the payment.
- A pack bought halfway costs €3 for each month left, and a month already started counts whole. At most 3 packs, so 30 members.
- Only the admin sees what was paid. Everyone sees until when the team is paid.

**The pause**
- Games up to the last working day carry on as usual: a late answer still arrives, and the pitch can still be written down.
- Cancelling a game, stopping a weekly one, leaving the team, voting on open polls and settling debts all keep working. Everything else says why it doesn't.
- Someone's second team starts paused. They can invite people to it, but not book games, until it's paid.

**Reminders**
- They go only to the admin, by notification and always by email, even with "Avisos por email" off, because missing one stops the team: 3 days before the trial ends; 7 days and 1 day before a paid period ends; and when the team is paused.
- Início also says it to the admin in the last 7 days.

**The rest**
- Closing a team loses what's paid, and the app says so first.
- A refund of any size, made in Stripe, ends that payment's time on that day. Months paid after it start sooner.
- If someone disputes a charge with their bank, nothing happens by itself: the owner decides.

## What only the owner can do

Before the **first real charge**, not before building. **The steps, one by one, are in [SELLING.md](SELLING.md)** (2027-01-01):

- [ ] Have an open activity at Finanças that covers this. An accountant should confirm three things:
  - whether the VAT exemption applies (article 53 of the VAT code: up to €15,000 a year, [text](https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/civa_rep/Pages/artigo-53-o-do-civa.aspx));
  - how to issue the invoice for each payment. Invoicing software has to be certified by the AT ([Decree-Law 28/2019, article 4](https://diariodarepublica.pt/dr/detalhe/decreto-lei/28-2019-119622094)). Don't count on Stripe's receipts being valid Portuguese invoices;
  - whether the refund rule above is right.
- [ ] Create the Stripe account and pass its identity check.
- [ ] Put the two Stripe keys in Supabase (Edge Functions → Secrets). Never in chat or in the repo.
- [ ] Register in the online complaints book (Livro de Reclamações). Confirmed on 2027-01-01 in the law and on the official site: online sellers need it, with a visible link.

The app has no terms page yet, and selling needs one. The privacy page has a first version, for someone qualified to check ([PRIVACY.md](PRIVACY.md)). It has to mention Stripe before payments are switched on.

Since June 2026, EU rules also ask for a visible way to withdraw from a contract made online. No official Portuguese text was found. The app can have a "Pedir reembolso" button for 14 days, which should cover it: confirm with whoever checks the terms.

## How it's built

- **Dates, not a status.** A team works until the later of "trial ends" and "paid until", plus the 3 days. Nothing has to run on time for it to be right.
- **The rule lives in the database**, in the functions that create games, polls, payments and invites, that take answers, and in the nightly job for weekly games. The app only shows it.
  - Weekly games are booked 4 weeks ahead, so pausing only *new* games would give an unpaid team about a month for free. That is why booked games pause too.
  - An answer given without signal is judged by the date of the game, so a valid one is never lost.
- **Paying** (`start-payment`, `stripe-webhook`): an Edge Function checks that the caller is the admin, sets the price itself and opens Stripe Checkout. A second one receives Stripe's signed message and adds the months: only when Stripe says it's paid, and only once per payment. Coming back to the app never adds anything by itself.
- **Refunds** are made by the owner in Stripe. Stripe's message then takes the months back.
- **The paid time belongs to the team**, so handing over the admin role changes nothing.
- **A switch for everything.** It goes live switched off, with nobody charged or paused. The owner picks the launch day, and the trials restart from it.

### The switch

All of it is in the database, in a part the app can't reach. Claude changes it when the owner says so.

```sql
-- The launch day. In the future, admins see the announcement. Null switches everything off again.
update private.billing set launch_at = '2027-02-01 00:00 Europe/Lisbon';
-- Whether teams can pay online, with Stripe. While it's false, admins see "Pedir ativação" and a Gestor activates by hand.
update private.billing set online_payments = true;
-- A team that never pays. Since M9 this is also in the dashboard ("Para sempre").
insert into private.team_billing (team_id, free) values ('…', true) on conflict (team_id) do update set free = true;
-- One team that has billing, with Stripe, before everyone else, to try it out.
insert into private.team_billing (team_id, testing) values ('…', true) on conflict (team_id) do update set testing = true;
```

**The two switches are separate since M9.** With a launch day and no Stripe, the trials and the pause work, and every payment is agreed by email and activated by hand in the [Gestor dashboard](GESTOR.md). Stripe can be connected later without changing anything else.

### Known limits

- An app that hasn't been opened since before M8 can't show Pagamentos once its team has split a plan, and keeps an answer refused by the pause as "Por enviar". Opening it with signal updates it.

## Order of work

1. ✅ Build it against a pretend Stripe on this computer (`npm run pretend-stripe`). It refuses what Stripe's docs say the real one refuses, but it isn't the real one.
2. ✅ Put the database, the functions and the app online, switched off ([HOSTED-SETUP.md](HOSTED-SETUP.md#15-put-billing-online-switched-off), step 15).
3. The owner creates the Stripe account. Claude and the owner then try everything in **Stripe's own test mode**, where cards are fake (step 16).
4. The owner finishes the list above, and pays one real month as a test.
5. ✅ Switch it on. Done on 2026-12-31, on the day itself, without an announcement before: there was one team.

The launch doesn't have to wait for Stripe: with the [Gestor dashboard](GESTOR.md) (M9), step 5 can come first, with payments by hand. Charging by hand is still selling, so the list above still counts, except for what's about Stripe.
