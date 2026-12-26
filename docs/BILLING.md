# Billing (v2) — proposal

**Status (2026-12-26): proposed, nothing decided or built.** Once the owner answers the questions below, the answers go to [DECISIONS.md](DECISIONS.md) and this becomes milestone M8.

Already decided: €10/month per team, paid by the admin, a 15-day free trial, up to 15 members, extra places in packs of +5, and the app shows each member their share.

## What changes the original plan

The plan was a monthly subscription paid by card or MB WAY. **MB WAY can't be charged automatically:** the person approves every payment on their phone ([Stripe](https://docs.stripe.com/payments/mb-way)). So a subscription that renews by itself only works with cards.

## Proposal: pay for months in advance

- The admin pays for 1, 3 or 6 months, by MB WAY or card, on Stripe's own page. Always €10 a month.
- Each payment moves the team's "paid until" date forward. Paying early adds to the end, so no days are lost.
- **Nothing renews by itself.** The app reminds the admin before the date.
- That leaves out the hard parts of subscriptions: cancelling, failed renewals, a card still tied to someone who is no longer the admin, a closed team that keeps being charged.
- Automatic renewal by card can be added later, if admins ask for it.

### The alternative: Stripe as the seller

Stripe has a service that sells in its own name, issues the customer's invoice and handles VAT ([Managed Payments](https://docs.stripe.com/payments/managed-payments), available to businesses in Portugal).

| | Months in advance (proposed) | Stripe as the seller |
|---|---|---|
| MB WAY | Yes | **No** ([list](https://docs.stripe.com/payments/managed-payments/how-it-works#payment-method-availability)) |
| Invoice to the customer | The owner's job, for every payment | Stripe's job |
| VAT | Depends on the owner's tax situation | Handled by Stripe |
| Stripe's fee on €10 | 1.5% + €0.25 = €0.40 | The same plus 3.5% (and 0.7% for subscriptions) = up to €0.82 |
| Left from €10 | €9.60, before the owner's own taxes | About €9.18, or about €7.31 if 23% VAT is inside the price |

Whether Stripe would add VAT to these sales isn't confirmed. Its docs say it depends on sales thresholds in each country.

## Questions for the owner

1. **How do admins pay?** Default: 1, 3 or 6 months in advance, by MB WAY or card, with no discount and no automatic renewal.
2. **What happens when a team doesn't pay?** Default: 7 more days with everything working. After that the team is paused:
   - no new games, polls, payments or invites to nearby players;
   - booked games after that day stay visible, but take no answers and send no alerts;
   - everyone can still see everything and settle old debts. Nothing is deleted;
   - paying brings it all back as it was.
3. **Who doesn't pay?** Default: the owner's own group is free for good. Any other team that exists on launch day gets a new 15-day trial from that day.
4. **Can someone get a second trial with a new team?** Default: no, one free trial per person. Without this, a group could make a new team every 15 days.
5. **How much is a +5 pack?** Default: €3 a month (so 20 members pay €13). If it isn't renewed, nobody is removed, but nobody new can join.
6. **How is the cost split?** Default: after paying, the app offers to split it across everyone in the team that day, the admin included. It shows in Dinheiro and works like the pitch money ("Já paguei", then the admin confirms). The admin can choose not to split.
7. **Refunds?** Default: all of it back if the admin asks within 14 days of paying. After that, no.

Reminders, unless the owner objects: only to the admin, by notification and email. Three days before the trial ends; 7 days and 1 day before a paid period ends; and when the team is paused.

## What only the owner can do

Before the **first real charge**, not before building:

- [ ] Have an open activity at Finanças that covers this. An accountant should confirm three things:
  - whether the VAT exemption applies (article 53 of the VAT code: up to €15,000 a year, [text](https://info.portaldasfinancas.gov.pt/pt/informacao_fiscal/codigos_tributarios/civa_rep/Pages/artigo-53-o-do-civa.aspx));
  - how to issue the invoice for each payment. Invoicing software has to be certified by the AT ([Decree-Law 28/2019, article 4](https://diariodarepublica.pt/dr/detalhe/decreto-lei/28-2019-119622094)). Don't count on Stripe's receipts being valid Portuguese invoices;
  - whether to keep the 14-day refund as proposed.
- [ ] Create the Stripe account and pass its identity check.
- [ ] Put the two Stripe keys in Supabase (Edge Functions → Secrets). Never in chat or in the repo.
- [ ] Register in the online complaints book (Livro de Reclamações). The sources found say online sellers need it, with a visible link, but they are from 2017 to 2019: confirm.

The app also has no terms or privacy page yet. Selling needs both, and the privacy page is worth having sooner, because the app already keeps names, emails and approximate locations. Claude can write a first version for someone qualified to check.

Since June 2026, EU rules also ask for a visible way to withdraw from a contract made online. No official Portuguese text was found. The app can have a "Pedir reembolso" button for 14 days, which should cover it: confirm with whoever checks the terms.

## How it would be built

- **Dates, not a status.** A team works until the later of "trial ends" and "paid until", plus the 7 days. Nothing has to run on time for it to be right.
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
