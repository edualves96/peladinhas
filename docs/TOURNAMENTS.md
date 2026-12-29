# 5aside — Tournaments

Version 4 of the app, in three parts:

| Part | Milestone | What it adds |
|---|---|---|
| 1. Create and play | M13 | Creating a tournament, teams and invites, the matches, results, tables, prizes, the public page, and activating it in the Gestor dashboard |
| 2. People | M14 | Scorers, helpers who write results (such as referees), and alerts |
| 3. Money and teams | M15 | Which teams have paid the organiser, and the matches inside the 5aside teams that play |

**Status:**
- **Part 1 is live** since 2026-12-28. The owner tried it there the same day, and it worked.
- **Part 2 is live** since 2026-12-29: step 25 of [HOSTED-SETUP.md](HOSTED-SETUP.md#25-put-part-2-of-the-tournaments-online). The owner tried a helper's link there with a second account the same day, and it worked. An alert on a real phone isn't confirmed yet.
- **Part 3** isn't started.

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

## Two more choices (decided by the owner, 2026-12-28)

1. **Accepting an invite takes one tap and a name, without an account.** Each team has its own link. Asking for a login first would lose captains who only came to say yes. The organiser sees who accepted, and can undo it or send a new link.
2. **A 5aside team that enters also gets the tournament's matches inside its own team** (in part 3): on Início, with "Vou", reminders and the pitch money, like any other match. It's a good reason to register the team.

## Part 1, step by step

1. Anyone with an account taps **Criar torneio**, from **Torneios** in the menu, with or without a team: name, place, first day and format.
2. They type the teams' names. Each one gets an invite link to send by WhatsApp.
3. Whoever opens it sees the tournament and the team's name, writes their own name and taps **Aceitar convite**. Then the page offers to keep the tournament in an account, and the app offers to register the team.
4. The organiser taps **Sortear e marcar os jogos**. The app draws the groups or the knockout and sets the times, from the first hour, the number of pitches and how long each match lasts. Everything can be changed by hand.
5. They write the prizes: "1.º: €200 e taça", "2.º: medalhas".
6. They open **Publicar** and see the price. While online payments are off, they tap **Pedir para publicar**: the Gestores get an alert, agree on the payment and activate it in the dashboard.
7. The public page opens at 5aside.site/torneio/…: matches, tables, knockout and prizes.
8. On the day, the organiser writes each score on the phone. The tables update, and winners move to the next round by themselves.

## Part 2, step by step

1. When creating a tournament, the organiser says whether there will be players under 18: **Não**, **Sim** or **Não sei**. Only "Não" starts with the scorers' names visible to everyone.
2. In **Árbitros e ajudantes** they type a person's name, such as "Rui (árbitro)", and send them a personal link by WhatsApp.
3. That person opens the link, logs in or creates an account, and taps **Aceitar e ajudar**. The tournament shows in Torneios, under "Em que ajudo".
4. When the tournament is published, the helper taps a match and writes the score and who scored. Giving someone a goal raises the score by itself.
5. The captains of the two teams get the alert, if they kept the tournament in their account. The tables, the knockout and the **Marcadores** list update.
6. In **Marcadores** the organiser chooses who sees the names, corrects a name in every match at once, or takes it out.

## Details filled in while planning and building (to be confirmed by the owner)

**Before and after publishing**
- **Invites work before paying,** because the organiser needs to know how many teams there are. Until it's published, whoever has an invite sees only the tournament's name, place, first day and organiser. The public page and the results open when it's published.
- **At most 3 unpublished tournaments** per person at a time.
- **A team that never answers** doesn't stop anything: the organiser can confirm it by hand.
- **More teams after publishing:** possible until the first result is written. The organiser pays the difference, and the matches are made again.
- **The 6 months** count from publishing. After that nothing can be written, and the page stays up to be read.
- **Cancelling:** the page says so, and stays up. The organiser can delete a tournament only before publishing it.
- **The organiser must be 18 or older,** and says so when creating the first one.
- **Asking to publish** can be changed by asking again, up to 5 times a day.
- **More places can't be asked for, or given, after the first result,** because no team could take them.
- **A new invite link** closes the old one, and the team goes back to not having answered. That's how someone who accepted by mistake is undone.
- **Whoever accepted can keep the tournament in their account,** through the same link. It then shows on Início and in Torneios. Only one account per invite.

**How it's played**
- **Points:** 3 for a win, 1 for a draw, 0 for a loss.
- **When teams are level on points:** goal difference, then goals scored, then the matches between them. If that doesn't settle it, the organiser chooses the order.
- **League:** everyone plays everyone, once or twice. The app says how many matches that makes before choosing: 10 teams once is 45.
- **Groups:** the organiser chooses how many groups, and how many teams go through from each. The app only offers what leads to a full knockout (2, 4, 8 or 16 teams). Example: 10 teams in 2 groups of 5, with the first two of each in the semi-finals, is 24 matches with the third-place match.
- **Knockout:** one match for each tie. A draw is decided on penalties, and the organiser writes that score too. When the number of teams isn't 4, 8, 16 or 32, some skip the first round, chosen by the draw.
- **Third-place match:** the organiser's choice.
- **A team that doesn't show up** loses 3–0. If a team leaves the tournament, the matches it hasn't played are lost 3–0.
- **When it's played:** on days in a row, from the first hour to the last, or one round a week. The app gives each team a rest between matches when it can. The organiser chooses the pitches (1 to 10) and the minutes, and can move any match by hand.
- **Before the first result** the organiser can draw again, or swap two teams in the draw. After it, the teams and the draw don't change.
- **A corrected score** updates the tables. In the knockout it can't change who went through once the next match has a result: that one has to be cleared first.

**The page**
- **The link can't be guessed,** and the page asks Google not to list it.
- **It never shows** who accepted the invite, who has paid, emails or phone numbers.
- **It refreshes by itself** every 30 seconds on match days, while it's on screen.
- **It also opens without signal,** as it was the last time.
- **Scorers (part 2):** only the names the organiser or a helper writes. If there are players under 18, the names start hidden.

**Helpers (part 2)**
- **Each helper has their own link,** which works once and needs an account. That way the organiser knows who wrote each result, and can take one person out without changing the others' links. Up to 10 per tournament.
- **They only write results and scorers.** They don't see the teams' invites, the other helpers, or anything about money, and can't change times, teams, prizes or who sees the names.
- **They can be invited before publishing,** but can only write after it.
- **Who wrote it:** each result says so, only to the organiser.
- **Leaving or being taken out** stops it at once. The results they wrote stay.

**Scorers (part 2)**
- **They're optional.** A name or a shirt number, up to 40 letters. Goals without a scorer stay without one, because an own goal has no scorer here. Goals in a penalty shoot-out don't count, and neither do those of a 3–0 for not showing up.
- **They can't add up to more goals than the score.**
- **Hidden means hidden:** the database doesn't send the names to the public page. Only the organiser and the helpers see them.
- **Tournaments from before part 2 start hidden,** because nobody was asked about players under 18. So does one whose organiser deleted their account.
- **Names can still be hidden, corrected or taken out after the tournament ends,** for as long as the page is up. Someone who doesn't want to be there only has to ask the organiser. The goals stay.
- **The same person** is whoever has the same name in the same team, whatever the capitals. Two people called Rui in one team need something else, like "Rui C.".

**Alerts (part 2)**

| When | Who gets it | If they have no notifications |
|---|---|---|
| The matches are set, or set again (once it's published) | Captains with an account, and helpers | Only in the app |
| A match changes time or pitch | The two captains | Email, only if it's within 24 hours |
| A result is written or corrected | The two captains | Only in the app |
| The tournament is cancelled, or is back on | Captains with an account, and helpers | Email |

- **A captain with an account** is someone who accepted an invite and kept the tournament. Accepting without an account still works, but gives no alerts.
- **Whoever did it** doesn't get the alert about it.
- **Alerts never say who scored,** because the names may be hidden.
- **They wait for the morning,** like the others (23:00 to 09:00), except when a tournament is cancelled and its next match is early that day.
- **Results never go by email:** a day with 24 matches would use up the free 100 emails a day.

**For the Gestores**
- **The record of every tournament:** name, organiser and their email, place, dates, format, teams, whether it's a draft, published, finished or cancelled, how much was paid and when, and who won. It stays after the tournament or the organiser's account is deleted, without the email in that last case.
- **Never in it:** which teams have paid the organiser. Gestores don't see who owes whom in teams either.
- **Activating** writes down how much was received, already filled in with the price. €0 is an offer.
- **Taking a tournament off the air** closes its page and its invites, and the organiser can't write. Nothing is deleted, and it can come back. Writing down a refund is separate, and doesn't take it off the air by itself.
- **The dashboard's numbers** get tournaments: how many were created, published and finished, and the money, separate from the plans.

## Before the first real charge

Charging €10 by hand is already a sale. What's still open in [BILLING.md](BILLING.md) also counts here: the refund rule, and how invoices are issued. Building and testing don't have to wait for it.

## How it's built

- **Its own tables, in the `private` schema:** the tournament with its prizes, its teams, matches, requests and payments. `private.matches` can't be reused: it's two linked games, one in each team, and here most teams won't be on 5aside.
- **A team in a tournament is its own row,** with the name the organiser wrote. If the person registers a team on 5aside, the row points to it, and changing one name doesn't change the other.
- **Tables are worked out from the results** each time, never stored, as with the results between teams. A knockout match knows where its teams come from ("winner of match 7", "first of group A").
- **The price is set by the database,** never by the app. Payments have their own table: a plan payment always adds months or places to a team, and a tournament must never do that.
- **Asking to publish and activating** follow what teams already have. The requests have their own table, and the log is the same one (`private.manager_log`).
- **People without an account.** Today a logged-out visitor can't call a single function in the database, and every test suite checks it. That's now a short list: see a published tournament (`tournament_page`), open an invite (`tournament_invite`) and accept it (`accept_tournament_invite`). The tests check that it's exactly those three. What isn't public (drafts, hidden names, who accepted) is left out by the database, not just by the screen.
- **The public page and the invite are outside the login** (`isPublic` in `RootLayout.tsx`), with their own frame.
- **Many people watching at once** is new for this app. The page says which version it already has, and the database answers "the same" in 14 bytes unless something changed. Measured on 2026-12-28 on this computer, with 32 teams and 64 matches: a whole page is 34 KB (4.5 KB compressed) and takes the database 9 ms, "the same" takes 0.2 ms, and it answers hundreds of whole pages a second. 500 open pages ask for about 17 a second. The free Supabase server is smaller than this computer, so it's worth watching on the first big day. If it's ever too much, Cloudflare can keep each page for some seconds.
- **Two people writing the same result:** saving says which version was on the screen, as with matches between teams.
- **Scorers and helpers** have their own tables, `private.tournament_scorers` and `private.tournament_helpers`. Saving a result sends its scorers with it. An app that hasn't updated doesn't send any, and the ones already there stay.
- **Hidden scorers:** `tournament_page()` answers `scorers: null`. `tournaments.scorers_public` is empty until the organiser says, and empty counts as hidden.
- **The code** is downloaded apart from the rest of the app (`TournamentArea`), and kept for when there's no signal.
- **The demo** doesn't get tournaments, like matches between teams.

## When each part is done

- **Part 1:** someone without a team creates a tournament with 10 teams, some that aren't on 5aside accept, a Gestor activates it, and a phone without an account follows it to the winner.
- **Part 2:** a referee writes a score and the scorers on their own phone, and the captains who have an account get the alert.
- **Part 3:** the organiser marks who has paid, and a 5aside team answers "Vou" to its next tournament match.
