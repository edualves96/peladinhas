# 5aside — Tournaments

Version 4 of the app, in three parts:

| Part | Milestone | What it adds |
|---|---|---|
| 1. Create and play | M13 | Creating a tournament, teams and invites, the matches, results, tables, prizes, the public page, and activating it in the Gestor dashboard |
| 2. People | M14 | Scorers, helpers who write results (such as referees), and alerts |
| 3. Money and teams | M15 | Which teams have paid the organiser, and the matches inside the 5aside teams that play |

**Status (2026-12-28): the rules are decided. Nothing is built yet.**

## The rules (decided by the owner, 2026-12-28)

1. **The price** pays for one tournament, from start to finish, for **up to 6 months**: €10 with up to 10 teams, and €1 more for every 2 extra teams, up to 32. Whoever creates one **doesn't need to have a team**.
2. **Creating and preparing it is free.** The organiser pays to publish it, so there's no trial.
3. **Any team can enter, on 5aside or not.** The organiser types the team's name and sends an invite, and the team enters by accepting it, with that name. The organiser can change the name. Afterwards the person can register the team on 5aside if they want. If they don't, they can still follow the tournament, but don't have the features of a team.
4. **Teams don't pay 5aside to enter:** the organiser does. Teams can pay the organiser. A paused team can still play.
   - The organiser can set **prizes** for the places, shown on the tournament's page.
   - 5aside keeps **a record of every tournament**, which only the Gestores see.
5. **Formats:** league, knockout, or groups followed by knockout, with up to 32 teams.
6. **Results** are written by the organiser, or by helpers they choose, such as referees. The captains don't confirm them.
7. **Anyone with the link** sees the matches, tables and scorers, without an account. The organiser can hide the scorers' names.
8. **Entry fees:** the app only shows which teams have paid the organiser, like the pitch money. It never holds the money. The discount for 5aside teams, noted at the start of the project, was dropped.

| Teams | Price |
|---|---|
| Up to 10 | €10 |
| 12 | €11 |
| 14 | €12 |
| 16 | €13 |
| 20 | €15 |
| 24 | €17 |
| 32 | €21 |

An odd number pays like the next even one: 11 teams pay €11, like 12.

## Two choices to confirm (the owner hasn't answered yet)

1. **Accepting an invite takes one tap and a name, without an account** (suggested). Each team has its own link. Asking for a login first would lose captains who only came to say yes. The organiser sees who accepted, and can undo it or send a new link.
2. **A 5aside team that enters also gets the tournament's matches inside its own team** (suggested, in part 3): on Início, with "Vou", reminders and the pitch money, like any other match. It's a good reason to register the team.

## Part 1, step by step

1. Anyone with an account taps **Criar torneio**, from Início or Perfil, with or without a team: name, place, first day and format.
2. They type the teams' names. Each one gets an invite link to send by WhatsApp.
3. Whoever opens it sees the tournament and the team's name, writes their own name and taps **Aceitar**. Then the page offers **Registar a minha equipa na 5aside**.
4. The organiser taps **Fazer os jogos**. The app draws the groups or the knockout and sets the times, from the first hour, the number of pitches and how long each match lasts. Everything can be changed by hand.
5. They write the prizes: "1.º: €200 e taça", "2.º: medalhas".
6. They tap **Publicar** and see the price. While online payments are off, that asks for activation: the Gestores get an alert, agree on the payment and activate it in the dashboard.
7. The public page opens at 5aside.site/torneio/…: matches, tables, knockout and prizes.
8. On the day, the organiser writes each score on the phone. The tables update, and winners move to the next round by themselves.

## Details filled in while planning (to be confirmed by the owner)

**Before and after publishing**
- **Invites work before paying,** because the organiser needs to know how many teams there are. Until it's published, whoever has an invite sees only the tournament's name, place, first day and organiser. The public page and the results open when it's published.
- **At most 3 unpublished tournaments** per person at a time.
- **A team that never answers** doesn't stop anything: the organiser can confirm it by hand.
- **More teams after publishing:** possible until the first result is written. The organiser pays the difference, and the matches are made again.
- **The 6 months** count from publishing. After that nothing can be written, and the page stays up to be read.
- **Cancelling:** the page says so, and stays up. The organiser can delete a tournament only before publishing it.
- **The organiser must be 18 or older,** and says so when creating the first one.

**How it's played**
- **Points:** 3 for a win, 1 for a draw, 0 for a loss.
- **When teams are level on points:** goal difference, then goals scored, then the matches between them. If that doesn't settle it, the organiser chooses the order.
- **League:** everyone plays everyone, once or twice. The app says how many matches that makes before choosing: 10 teams once is 45.
- **Groups:** the organiser chooses how many groups, and how many teams go through from each. The app only offers what leads to a full knockout (2, 4, 8 or 16 teams). Example: 10 teams in 2 groups of 5, with the first two of each in the semi-finals, is 24 matches with the third-place match.
- **Knockout:** one match for each tie. A draw is decided on penalties, and the organiser writes that score too. When the number of teams isn't 4, 8, 16 or 32, some skip the first round, chosen by the draw.
- **Third-place match:** the organiser's choice.
- **A team that doesn't show up** loses 3–0. If a team leaves the tournament, the matches it hasn't played are lost 3–0.
- **A corrected score** updates the tables. In the knockout it can't change who went through once the next match has a result: that one has to be cleared first.

**The page**
- **The link can't be guessed,** and the page asks Google not to list it.
- **It never shows** who accepted the invite, who has paid, emails or phone numbers.
- **It refreshes by itself** while it's open.
- **Scorers (part 2):** only the names the organiser or a helper writes. If there are players under 18, the names start hidden.

**For the Gestores**
- **The record of every tournament:** name, organiser and their email, place, dates, format, teams, whether it's a draft, published, finished or cancelled, how much was paid and when, and who won. It stays after the tournament or the organiser's account is deleted, without the email in that last case.
- **Never in it:** which teams have paid the organiser. Gestores don't see who owes whom in teams either.
- **Activating** writes down how much was received, already filled in with the price. A Gestor can also take a tournament off the air, for a mistake or a refund.
- **The dashboard's numbers** get tournaments: how many were created, published and finished, and the money, separate from the plans.

## Before the first real charge

Charging €10 by hand is already a sale. What's still open in [BILLING.md](BILLING.md) also counts here: the refund rule, and how invoices are issued. Building and testing don't have to wait for it.

## How it will be built

- **Its own tables, in the `private` schema:** the tournament, its teams, matches, prizes and payments. `private.matches` can't be reused: it's two linked games, one in each team, and here most teams won't be on 5aside.
- **A team in a tournament is its own row,** with the name the organiser wrote. If the person registers a team on 5aside, the row points to it, and changing one name doesn't change the other.
- **Tables are worked out from the results** each time, never stored, as with the results between teams. A knockout match knows where its teams come from ("winner of match 7", "first of group A").
- **The price is set by the database,** never by the app. Payments have their own table: a plan payment always adds months or places to a team, and a tournament must never do that.
- **"Pedir ativação" and activating** follow what teams already have (`private.plan_requests`, `private.manager_log`), with their own rows.
- **People without an account.** Today a logged-out visitor can't call a single function in the database, and every test suite checks it. That becomes a short list: see a published tournament, open an invite, accept it. The tests check that it's exactly those. What isn't public (drafts, hidden names, who accepted) is left out by the database, not just by the screen.
- **The public page is outside the login.** Today the app shows the login for every address when nobody is signed in.
- **Many people watching at once** is new for this app. Before part 1 goes live, it's measured with a few hundred open pages. If needed, Cloudflare keeps each page for some seconds, so the database answers once for everyone.
- **Two people writing the same result:** saving says which version was on the screen, as with matches between teams.
- **The demo** doesn't get tournaments, like matches between teams.

## When each part is done

- **Part 1:** someone without a team creates a tournament with 10 teams, some that aren't on 5aside accept, a Gestor activates it, and a phone without an account follows it to the winner.
- **Part 2:** a referee writes a score and the scorers on their own phone, and the captains who have an account get the alert.
- **Part 3:** the organiser marks who has paid, and a 5aside team answers "Vou" to its next tournament match.
