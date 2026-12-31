# 5aside — Tournaments

Version 4 of the app, in three parts, and three additions:

| Part | Milestone | What it adds |
|---|---|---|
| 1. Create and play | M13 | Creating a tournament, teams and invites, the matches, results, tables, prizes, the public page, and activating it in the Gestor dashboard |
| 2. People | M14 | Scorers, helpers who write results (such as referees), and alerts |
| 3. Money and teams | M15 | Which teams have paid the organiser, and the matches inside the 5aside teams that play |
| 4. Matches being played | M16 | Starting a match on the day, with its time on the page, in one or two parts with a break |
| 5. Everyone's list | M17 | Seeing which tournaments are on, coming up or just over, with results and who scored |
| 6. Torneios externos | M18 | Information about tournaments played outside 5aside, written by the Gestores |

**Status:**
- **Part 1 is live** since 2026-12-28. The owner tried it there the same day, and it worked.
- **Part 2 is live** since 2026-12-29: step 25 of [HOSTED-SETUP.md](HOSTED-SETUP.md#25-put-part-2-of-the-tournaments-online). The owner tried a helper's link there with a second account the same day, and it worked. An alert on a real phone isn't confirmed yet.
- **Part 3** is live since 2026-12-29. The owner hasn't tried it online yet: step 26 of [HOSTED-SETUP.md](HOSTED-SETUP.md#26-put-part-3-of-the-tournaments-online).
- **Part 4** was asked for by the owner on 2026-12-30, and it's live since the same day. The owner hasn't confirmed trying it online yet: step 27 of [HOSTED-SETUP.md](HOSTED-SETUP.md#27-put-the-matches-being-played-online).
- **Part 5** was asked for by the owner on 2026-12-31. It's live since the same day, and the owner has seen the list online: step 28 of [HOSTED-SETUP.md](HOSTED-SETUP.md#28-put-everyones-list-of-tournaments-online).
- **Part 6** was asked for by the owner on 2026-12-31. It's live since the same day. The owner hasn't tried it online yet: step 29 of [HOSTED-SETUP.md](HOSTED-SETUP.md#29-put-torneios-externos-online).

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

## Part 3, step by step

1. In **Inscrições** the organiser writes what each team pays, if they want. It shows on each invite.
2. A team pays them however they agree. The organiser ticks it in the same place, and sees how many teams have paid and how much that is.
3. Whoever accepted a team's invite and kept the tournament opens **Torneios** and taps **Pôr na equipa Quintas FC**. Without a team here, the app offers to create one.
4. Once it's published, each day of the tournament is a game in that team: on Início with "Vou", reminders and the split of the cost, and with that day's matches, times and pitches on its page.
5. If the organiser moves a match, changes the place or cancels, the team's game follows, and the players get the alert.
6. As results are written, they show on that game, and in the team's results.

## Part 4, step by step

What the owner asked for (2026-12-30): from the tournament's first day, the organiser and the referees can start a match, which then shows as being played. The organiser also chooses the break between the parts: a match of 30 minutes can be two parts of 15 with 5 minutes between them.

1. In **Jogos**, before the draw, the organiser chooses 1 or 2 parts, the minutes of each match and the minutes of the break. The app says what that makes: "2 partes de 15 min, com 5 min de intervalo. No horário, cada jogo ocupa 35 min."
2. From the first day, the organiser or a helper opens a match and taps **Começar jogo**. It shows as **A jogar**, with the minute, at the top of the tournament's page and in every list.
3. They tap **Intervalo**, and then **Começar 2.ª parte**. The clock turns yellow once a part, or the break, has gone past its time.
4. They write the result and tap **Terminar jogo e guardar**. That ends the match, and the tables update.

## Part 5, step by step

What the owner asked for (2026-12-31): a menu where people see which tournaments are on, coming up, or just over, with the results and who scored.

1. **Torneios** in the menu has two tabs: **Todos** and **Os meus**. It opens on Os meus for someone who has a tournament, and on Todos for everyone else.
2. **Todos** has three groups: **A decorrer**, **A seguir** and **Terminados**.
   - **A decorrer** shows the matches being played with their minute, the last three results with who scored, and the best scorer. When nothing is being played, it shows the next two matches.
   - **A seguir** shows the day, the place, the format and how many teams.
   - **Terminados** shows the first three places, the final and the best scorer.
3. A tap opens the tournament's page, with everything else.
4. The organiser says if theirs is on the list, when creating it. They can change it at any time, in the tournament's screen.

## Part 6, step by step

What the owner asked for (2026-12-31): another tab in Torneios, "Torneios externos", only with information about other tournaments that will happen, which an admin can write.

1. **Torneios** has a third tab, **Torneios externos**. It's only information: nobody enters a tournament there.
2. Each one has a name, a place and its days, and may have a link and a short text. The soonest comes first.
3. **"An admin" is a Gestor,** as in the owner's request for the dashboard. In that tab, a Gestor also sees **Adicionar torneio externo**, and **Mudar** on each one. The admin of a team doesn't.
4. **Each one stays until a Gestor takes it out** (decided by the owner, 2026-12-31). Nothing is removed by itself. The day after its last day it moves to **Terminados**, below the ones to come.

Details filled in, to be confirmed by the owner:

- **Only people with an account see the tab,** like the rest of Torneios.
- **Nobody gets an alert** about a new one.
- **The link** can only be a web address, and the card says which site it opens. The database refuses anything else.
- **No phone or email field.** The form asks not to write a person's in the text without their permission. The link is there for that.
- **The tab says these aren't organised on 5aside,** and that entering and confirming the days is with the organiser.
- **What a Gestor adds, changes or removes** goes to the dashboard's **Registo**, with who did it.
- **It can be up to a year away, and last up to a year.** One that has begun can still be added or corrected.
- **One that's over** can still be corrected, but can't be added. The latest to end comes first, and after six the rest comes with a tap.
- **No posters or other images** for now.

## Details filled in while planning and building (to be confirmed by the owner)

**Before and after publishing**
- **Invites work before paying,** because the organiser needs to know how many teams there are. Until it's published, whoever has an invite sees only the tournament's name, place, first day and organiser. The public page and the results open when it's published.
- **At most 3 unpublished tournaments** per person at a time.
- **A team that never answers** doesn't stop anything: the organiser can confirm it by hand.
- **More teams after publishing:** possible until the first match starts or has a result. The organiser pays the difference, and the matches are made again.
- **The 6 months** count from publishing. After that nothing can be written, and the page stays up to be read.
- **Cancelling:** the page says so, and stays up. The organiser can delete a tournament only before publishing it.
- **The organiser must be 18 or older,** and says so when creating the first one.
- **Asking to publish** can be changed by asking again, up to 5 times a day.
- **More places can't be asked for, or given, once the first match has started or has a result,** because no team could take them.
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
- **Until the first match starts or has a result,** the organiser can draw again, or swap two teams in the draw. After that, the teams and the draw don't change.
- **A corrected score** updates the tables. In the knockout it can't change who went through once the next match has a result: that one has to be cleared first.

**The page**
- **The link can't be guessed,** and the page asks Google not to list it.
- **It never shows** who accepted the invite, who has paid, emails or phone numbers.
- **It refreshes by itself** every 30 seconds on match days, while it's on screen.
- **It also opens without signal,** as it was the last time.
- **Scorers (part 2):** only the names the organiser or a helper writes. If there are players under 18, the names start hidden.

**Helpers (part 2)**
- **Each helper has their own link,** which works once and needs an account. That way the organiser knows who wrote each result, and can take one person out without changing the others' links. Up to 10 per tournament.
- **They only start matches and write results and scorers.** They don't see the teams' invites, the other helpers, or anything about money, and can't change times, teams, prizes or who sees the names.
- **They can be invited before publishing,** but can only write after it.
- **Who wrote it:** each result says so, only to the organiser.
- **Leaving or being taken out** stops it at once. The results they wrote stay.

**Matches being played (part 4)**
- **Minutos por jogo is the time played.** The break comes on top: 30 minutes and a break of 5 take 35 in the schedule, plus the minutes between matches. The break goes from 0 to 30 minutes.
- **New tournaments start with 2 parts and a break of 5 minutes.** The ones made before keep 1 part and their times, until the organiser changes them.
- **Any match can start from the tournament's first day,** before or after its time, because tournaments run early and late. Several can be played at once.
- **Nothing happens by itself.** The referee taps each step, because the clock on the pitch is theirs. The app never ends a match, and past its time the page shows "15+".
- **Each step can be undone,** after a question, for a tap by mistake.
- **A match being played doesn't count yet:** the table and the knockout change only with the result. The page shows the minute, not the score so far.
- **Starting is optional.** A result can still be written straight away, as before.
- **While it's being played** the match can't change its time or pitch, and in the knockout the result before it can't change who plays it.
- **If two people tap the same step,** it counts once.
- **Clearing a result** takes the match back to not having started.
- **No alert goes out** when a match starts.
- **In the 5aside team,** that day's game also says "A jogar".

**Everyone's list (part 5)**
- **Being on it is the organiser's choice,** because until now a tournament was only for whoever had the link. The form asks, and the tick starts on when there are no players under 18, and off when there are, or when the organiser doesn't know: the list says where and when they play. A tournament made in an app that hasn't updated isn't on the list until its organiser says so.
- **It's for people with an account.** The page itself still opens for anyone with the link.
- **Only published tournaments,** and not the ones cancelled or taken off the air. Nor the ones whose organiser deleted their account, because nobody would be left to take them out.
- **When it moves:** a tournament is on from the day of its first match, or from the first match that starts or gets a result. The 3–0 of a team that left doesn't count for this. It's over when every match has a result, and stays on the list for 30 days.
- **A league that ends level at the top** is over too, and the list says that first place is still to be decided.
- **One that was left halfway** goes away a week after its last match or its last result, whichever is later. So does one without matches, once its first day has passed.
- **Names of who scored** follow the same choice as on the page: hidden there, hidden here.
- **It never shows** the organiser, who accepted an invite, or anything about money.
- **Up to 30 tournaments in each group.** With more than that, it's time for a search.
- **It refreshes by itself** every minute while there's a tournament on, and only while it's on screen.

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
| A result is written or corrected | The captain of every team (since part 4; before, only the two that played) | Only in the app |
| The tournament is cancelled, or is back on | Captains with an account, and helpers | Email |

- **A captain with an account** is someone who accepted an invite and kept the tournament. Accepting without an account still works, but gives no alerts.
- **Whoever did it** doesn't get the alert about it.
- **Alerts never say who scored,** because the names may be hidden.
- **They wait for the morning,** like the others (23:00 to 09:00), except when a tournament is cancelled and its next match is early that day.
- **Every team hears about every result** (the owner asked for it on 2026-12-30), with their own next match. A league of 10 teams has 45 matches, so that's up to 45 alerts for each captain. Someone with two teams in the tournament gets one for each match.
- **When a team leaves,** only the ones who were still going to play it hear, or the others would get one for each of its matches. The team that left gets no more results.
- **Results never go by email:** a day with 24 matches would use up the free 100 emails a day.

**What teams pay the organiser (part 3)**
- **One price for every team,** up to €1,000. It's optional: teams can also be ticked without a price.
- **Who sees it:** the organiser sees every team. Whoever accepted an invite sees only their own team's, and so do the captain and the admin of the 5aside team that has the games. Players, helpers, the public page and the Gestores' record show nothing about it. The invite shows the price, not who paid.
- **Ticking a team sends no alert,** and it can be unticked. It still works after the tournament ends or is cancelled, because someone may still have to pay or get their money back.
- **A team that left** stops counting in the total, unless it had paid.

**The games inside a 5aside team (part 3)**
- **One game for each day of the tournament,** not one for each match: people say "Vou" once for the day, even with three matches.
- **Who chooses the team:** whoever accepted the invite, among the teams where they're captain or admin. Someone who only plays in the team can't: the organiser sends a new invite, and the captain or the admin accepts it. The organiser doesn't choose, and isn't told which team it is. A 5aside team can only be one of the teams in each tournament.
- **The day, the time and the place are the organiser's.** The captain and the admin choose the minimum of players (5 to start with), the price and the deadline (24 hours before). The next days start with the same minimum and deadline.
- **Each day starts without a price,** because an entry fee is paid once. The captain can write there what the team splits, such as the entry.
- **Answers stay** when a match is added or the day changes, as in any other game. The alert asks people to confirm.
- **Taking the games out:** the captain, the admin, or whoever accepted the invite. The ones still to come are cancelled, and nothing changes in the tournament. They can be put back.
- **In a paused team** the games still come and move, because the tournament doesn't wait for the team's plan. Answers, the price and reminders are closed, as in its other games. The captain still follows it all on the tournament's page.
- **Results count** in the team's wins, draws and losses. A match decided on penalties counts as a draw. For each player, a day counts as one game. Who scored stays on the tournament's page, because those names aren't linked to accounts.
- **The team doesn't write or close anything:** the organiser and the helpers write the results.
- **"Equilibrar equipas" isn't offered,** as in matches between teams: the whole team is one side.
- **Finding a player nearby works,** like in any other game. Checking if the tournament accepts them is up to the team.

**Alerts to the players (part 3)**
- They're the ones every game has: a new day, a change of day, time or place, cancelled, back on, and the reminders. Each says how many matches there are, and opens the game.
- **One alert for each thing that happens,** even when it changes several days. Whoever accepted the invite already gets the tournament's own alert about the matches, so they don't get the team's too.
- **They wait some minutes** after the organiser makes the matches or moves one (10 and 2), so that putting several right doesn't send several alerts.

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
- **The public page and the invite are outside the login** (`isPublic` in `RootLayout.tsx`), with their own frame. That frame has no menu or tabs, so it has an arrow back: to the screen it was opened from, or to Torneios for someone logged in who came by an alert or a link. A visitor who came by the link doesn't see it.
- **Many people watching at once** is new for this app. The page says which version it already has, and the database answers "the same" in 14 bytes unless something changed. Measured on 2026-12-28 on this computer, with 32 teams and 64 matches: a whole page is 34 KB (4.5 KB compressed) and takes the database 9 ms, "the same" takes 0.2 ms, and it answers hundreds of whole pages a second. 500 open pages ask for about 17 a second. The free Supabase server is smaller than this computer, so it's worth watching on the first big day. If it's ever too much, Cloudflare can keep each page for some seconds.
- **Two people writing the same result:** saving says which version was on the screen, as with matches between teams.
- **Scorers and helpers** have their own tables, `private.tournament_scorers` and `private.tournament_helpers`. Saving a result sends its scorers with it. An app that hasn't updated doesn't send any, and the ones already there stay.
- **Hidden scorers:** `tournament_page()` answers `scorers: null`. `tournaments.scorers_public` is empty until the organiser says, and empty counts as hidden.
- **The games inside a team** are ordinary rows of `events`, with `tournament_team_id` and `tournament_day`. That's what gives them answers, reminders, payments and guests without new code. `private.sync_tournament_games()` runs after everything that can change a day, and makes, moves, cancels or brings back what's needed. Nobody makes or changes them by hand: `update_event()` and `set_event_cancelled()` answer `tournament_game`.
- **What a day shows** (matches, scores, whether the entry is paid) isn't copied to the team: `tournament_games()` reads it from the tournament each time.
- **`tournament_day` stays** when the team is deleted from the tournament, so that the game doesn't turn into an ordinary one that anyone can change.
- **Matches being played** keep the time each step was tapped (`started_at`, `break_at`, `second_at`), and `run_tournament_match()` moves one step at a time. The goals stay empty until the result, because everything else (tables, who goes through, alerts) takes a goal as final. The minute is worked out on each phone, so nothing has to be sent every second.
- **Everyone's list** is one function, `tournament_list()`, only for someone logged in, so visitors still have exactly three. It sends what the cards show, not whole tournaments. `tournaments.listed` is empty until the organiser says, and empty counts as no.
- **The code** is downloaded apart from the rest of the app (`TournamentArea`), and kept for when there's no signal.
- **The demo** doesn't get tournaments, like matches between teams.

## When each part is done

- **Part 1:** someone without a team creates a tournament with 10 teams, some that aren't on 5aside accept, a Gestor activates it, and a phone without an account follows it to the winner.
- **Part 2:** a referee writes a score and the scorers on their own phone, and the captains who have an account get the alert.
- **Part 3:** the organiser marks who has paid, and a 5aside team answers "Vou" to its next tournament match.
- **Part 4:** a referee starts a match on their phone, and someone with only the link sees it being played.
- **Part 5:** someone who isn't in any tournament opens Torneios and sees what's on, with the results and who scored.
