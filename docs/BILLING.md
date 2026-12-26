# Billing (M8, the start of v2)

**Status (2026-12-26): the rules are decided, except how refunds work. Nothing is built.**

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
6. **Splitting the cost:** after paying, the app offers to split it across everyone in the team that day, the admin included. It shows in Dinheiro and works like the pitch money. The admin can choose not to split.
7. **Refunds:** only within 14 days of paying. See below.

### Refunds: one point still open

The owner wants a good reason before giving money back, because the team already had 15 free days. "Não gostei" shouldn't be enough.

**The law doesn't allow asking for a reason in the first 14 days.** For contracts made online, a consumer can withdraw "sem necessidade de indicar o motivo" (article 10 of [Decree-Law 24/2014](https://www.pgdlisboa.pt/leis/lei_mostra_articulado.php?nid=2062&tabela=leis&so_miolo=S)), and terms that limit this are forbidden (article 29). A free trial before a separate payment doesn't clearly change that.

**Proposed instead: the money back, minus the days already used.** Article 15 allows it if the customer asked, when paying, for the service to start right away. So:

- paying has a box to tick, asking to start now and accepting that the days used are paid for;
- "Pedir reembolso" shows for 14 days, with an optional question about why;
- the app tells the owner how much to give back. Example: €10 for 30 days, cancelled on day 9, gives back €7;
- after 14 days, nothing is given back.

This doesn't block building. It has to be settled before the first real charge.

### Details filled in while planning

The owner can change any of these.

- "Another number" goes from 1 to 12 months.
- Paying during the trial adds the months after the trial's last day.
- A pack bought halfway costs €3 for each month left, and a month already started counts whole. At most 3 packs, so 30 members.
- Reminders go only to the admin, by notification and email: 3 days before the trial ends; 7 days and 1 day before a paid period ends; and when the team is paused.

## What only the owner can do

Before the **first real charge**, not before building:

- [ ] Have an open activity at Finanças that covers this. An accountant should confirm three things:
  - whether the VAT exemption applies (article 53 of the VAT code: up to €15,000 a year, [text](https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/civa_rep/Pages/artigo-53-o-do-civa.aspx));
  - how to issue the invoice for each payment. Invoicing software has to be certified by the AT ([Decree-Law 28/2019, article 4](https://diariodarepublica.pt/dr/detalhe/decreto-lei/28-2019-119622094)). Don't count on Stripe's receipts being valid Portuguese invoices;
  - whether the refund rule above is right.
- [ ] Create the Stripe account and pass its identity check.
- [ ] Put the two Stripe keys in Supabase (Edge Functions → Secrets). Never in chat or in the repo.
- [ ] Register in the online complaints book (Livro de Reclamações). The sources found say online sellers need it, with a visible link, but they are from 2017 to 2019: confirm.

The app also has no terms or privacy page yet. Selling needs both, and the privacy page is worth having sooner, because the app already keeps names, emails and approximate locations. Claude can write a first version for someone qualified to check.

Since June 2026, EU rules also ask for a visible way to withdraw from a contract made online. No official Portuguese text was found. The app can have a "Pedir reembolso" button for 14 days, which should cover it: confirm with whoever checks the terms.

## How it would be built

- **Dates, not a status.** A team works until the later of "trial ends" and "paid until", plus the 3 days. Nothing has to run on time for it to be right.
- **The rule lives in the database**, in the functions that create games, polls, payments and invites, that take answers, and in the nightly job for weekly games. The app only shows it.
  - Weekly games are booked 4 weeks ahead, so pausing only *new* games would give an unpaid team about a month for free. That is why booked games pause too.
  - An answer given without signal is judged by the date of the game, so a valid one is never lost.
- **Paying:** an Edge Function checks that the caller is the admin, sets the price itself and opens Stripe Checkout. A second one receives Stripe's signed message and adds the months: only when Stripe says it's paid, and only once per payment. Coming back to the app never adds anything by itself.
- **Refunds** are made by the owner in Stripe. Stripe's message then takes the months back.
- **The paid time belongs to the team**, so handing over the admin role changes nothing.
- **A switch for everything.** It goes live switched off, with nobody charged or paused. The owner picks the launch day, and the trials restart from it.

## Order of work

1. Build it against Stripe's test mode, with pretend payments. No accountant or real account needed.
2. Put the database and the app online, switched off.
3. The owner finishes the list above, and pays one real month as a test.
4. Announce the launch day in the app, and switch it on.
