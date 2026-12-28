# 5aside — Matches between teams

Version 3 of the app, in three parts:

| Part | Milestone | What it adds |
|---|---|---|
| 1. Challenge and play | M10 ✅ | A link to challenge another team, accepting it, changing it, cancelling it, and the alerts |
| 2. Results | M11 ✅ | The score, who scored, and each player's matches and goals |
| 3. Find an opponent | M12 ✅ | Teams nearby that want to play. It needs more teams on 5aside to be useful |

## The rules (accepted by the owner, 2026-12-27)

1. **Reaching the other team:** a link, or picking a team you've already played.
2. **A team that isn't on 5aside:** you type its name, and your team uses everything as normal. The link also lets them create a team and accept.
3. **Who challenges and accepts:** the captain and the admin.
4. **After it's accepted:** a new day, time or pitch only counts when the other team accepts it. Either team can cancel, and both get an alert.
5. **What each team sees of the other:** its name, city, captain's name and how many are going. After the match (part 2), also the names of who scored.
6. **Pitch money:** the challenge says how much each team pays, and each captain splits that part as with any game. The app doesn't track money between the two teams.
7. **Results (part 2):** either captain writes the score and the other confirms it. Without an answer in 48 hours it counts. If they disagree it shows as "por confirmar" until it's fixed.
8. **Player numbers (part 2):** matches played and goals, only from matches between teams, and seen only by your own team.

It's included in the €10 a month. A paused team can't challenge or accept.

## Part 1, step by step

1. The captain or the admin taps **Marcar jogo → Contra outra equipa**, writes who it's against, and chooses the day, time, pitch and price per team.
2. The match appears in their team at once, marked "à espera que aceitem", so their players can already answer. If the other team never joins 5aside, everything still works.
3. The app shows a link to send on WhatsApp. A team they've already played can be picked from a list instead, and its captain and admin get an alert.
4. Whoever opens the link logs in, sees the team, day, pitch and price, chooses which of their teams plays, and taps **Aceitar**. Without a team, they create one first and come back to the challenge.
5. The match appears in the second team, and its players get the usual "novo jogo" alert.

## Details filled in while building it (to be confirmed by the owner)

- **Minimum players:** starts at 5 for each team, and each team can change its own.
- **Only the team itself** changes its minimum, its price and its answer deadline. The other team isn't asked, and isn't told.
- **One change at a time.** A new proposal replaces the one before it, whoever made it. Whoever proposed it can take it back.
- **Cancelling an accepted match is final.** It can't be put back on: the way back is a new challenge. A match nobody accepted yet can be cancelled and put back, like any game.
- **The first team to accept gets the match.** After that, the link only says it's taken.
- **"Aceitar" only counts for what was on the screen.** If the other captain changes something meanwhile, the app shows the new version and asks again.
- **Refusing** is only for a team picked from the list. Someone who got the link just doesn't accept.
- **At most 3 challenges without an answer** to the same team, so nobody fills another captain's phone.
- **Matches aren't weekly**, and there are no bibs: each team is one side.
- **Someone in both teams** has two separate answers, one in each.
- **If the other team is deleted**, the match stays in yours, as if they weren't on 5aside. The captain and the admin are told.
- **Emails** follow the rules there already are: a new match, a cancelled one and the last reminder. Challenges, answers and proposals never send any.
- **The demo** doesn't have matches yet.

## Part 2, step by step

1. When the match ends, the captain and the admin of both teams get an alert: "Como ficou?". It opens the match, with **Fechar jogo**. The same button is on **Início** from the moment the match starts.
2. Whoever gets there first writes the score, who played and who scored. Everyone who said "Vou" is already ticked.
3. That closes the match on their side (see below). The other team's captain and admin get an alert, check the score and who scored, and tap **Confirmar**. Then it counts, and it's closed for both.
4. If the score is wrong, they tap **Não foi assim** and write theirs. Both teams see the two versions, marked "por confirmar", until one accepts the other's.
5. **Equipa → Resultados** has the team's record, its past matches, and each player's matches and goals. **Início** shows the latest score to everyone for three days and, to the captain and the admin, the matches of the last week that wait for them.

## Closing a match (asked for by the owner, 2026-12-28)

Before this, a match stayed under "Próximo jogo" until its booked time was up, even with the result written. It looked as if the next one couldn't be booked.

- **Fechar jogo** is writing the result: the score, who played and who scored. The captain or the admin can do it as soon as the match starts, without waiting for the booked time.
- **Each team closes its own side.** The match then leaves "Próximo jogo" for that team and stays under "Resultados". For the other team it's still open until its captain or admin confirms, or writes another score.
- **The other team's captain and admin** are asked to check the score and the scorers. **Confirmar** closes their side, and then they can write their own scorers.
- **Each team writes its own scorers** (to be confirmed by the owner). If the other team's are wrong, only that team can correct them, and the screen says to talk to its captain. "Não foi assim" is only about the score.
- **While a match is being played**, Início calls it "A decorrer" and shows **Marcar outro jogo** right there. Booking another was always possible, but the button was far down.
- **Against a team that isn't on 5aside**, closing is final at once: there's nobody to alert.

It's worked out in the app from the result that's already kept (`answering()` in `src/data/games.ts`), so the database didn't change.

## Details filled in while building part 2 (to be confirmed by the owner)

- **The score can be written from the moment the match starts**, by the captain or the admin of either team.
- **The 48 hours** count from when the score was written. Changing it before the other team answers starts them again. They don't run while the two teams disagree.
- **Once it counts, the score is closed** for both teams. Each team can still correct who played and who scored on its own side.
- **Against a team that isn't on 5aside** there's nobody to confirm, so it counts at once, and your captain can correct it at any time.
- **Goals without a scorer are allowed:** an own goal, or someone who isn't on the list. The scorers can't add up to more than the team's goals.
- **Player numbers** count as soon as your own captain writes who played, even while the score is "por confirmar", because only your team sees them. If nobody in your team writes it and the score counts anyway, whoever said "Vou" gets the match.
- **The other team sees** the names of who scored, never who played.
- **Alerts** go only to the captain and the admin, and never by email: "Como ficou?" when the match ends, and when the other team writes, disagrees or confirms.

## The rules of part 3 (accepted by the owner, 2026-12-28)

1. **How it works:** like "Encontrar jogador", for teams. A team switches on **Aberta a desafios**. Whoever has a match without an opponent taps **Encontrar adversário**, sees the open teams nearby and challenges them.
2. **Nearby:** each team marks its usual area on the map and chooses how far it travels: 5, 10 or 20 km from there to the pitch.
3. **What else has to match:** the weekdays the team can play. It also has a level, **descontraído**, **médio** or **competitivo**, which is only shown.
4. **What other teams see before accepting:** name, city, level, rough distance, and how many matches it has played on 5aside. Never players' names (the captain's included), the exact area, or wins and losses.
5. **Up to 5 teams at once** for the same match. The first to accept gets it, and the others are told it's taken.
6. **A phone number, if they want.** The captain and the admin can each add their own. Only the other team's captain and admin see it, from when the match is accepted until the day after it's played.
7. **"Não receber desafios desta equipa":** the other team isn't told. Yours just stops appearing in its searches.
8. **Adults only:** whoever switches it on confirms that everyone in the team is 18 or older.

Only the captain and the admin use any of this. It's included in the €10 a month, and paused teams don't appear.

## Part 3, step by step

1. **Being found:** in **Equipa → Desafios**, the captain or the admin marks the team's area, chooses the level, the distance and the days, and switches on **Aberta a desafios**.
2. **Looking for a team:** book a match "Contra outra equipa" and leave the name empty. Players can already answer. The match says "adversário por definir".
3. On the match, **Encontrar adversário** shows the open teams that could play that day, within 5, 10 or 20 km of the pitch. **Desafiar** sends that team's captain and admin an alert. The first time, it asks for the team's level and to confirm everyone is an adult. When nobody is found, it shows the challenge link instead, to bring in a team they know.
4. The challenged team sees the day, pitch, price, and the other team's name, city, level and matches played. They accept, refuse, or choose not to get any more from that team.
5. When one accepts, the match is theirs. The others get an alert that it's taken, and the two captains see each other's phone number, if they added one.

## Details filled in while building part 3 (to be confirmed by the owner)

- **A team can have 5 challenges without an answer** at most, and 3 of those from the same team. After that it doesn't appear in searches until it answers.
- **Whoever is looking only gets an alert when nobody is left.** Until then, each "não pode" just shows on the match. If they run out of teams, they get one alert.
- **"Matches played" counts only matches against teams on 5aside** that were played and not cancelled.
- **The adults question** is asked every time a team switches on "Aberta a desafios", because who's in it changes. A team that only searches is asked once.
- **Your own other teams** don't appear in your searches.
- **A challenge can be taken back** while nobody has accepted. Writing a name on the match takes back all the others.
- **Someone who refused can still change their mind**, with the link or the alert, while the match is free.
- **The limit of 5 pitches a week** for searching is one limit for players and opponents together. It protects each team's area, as it does each player's.
- **Phone numbers disappear** if the match is cancelled, and are deleted when someone stops being captain or admin. They're never in an alert, and never kept on the other person's phone.
- **Blocking** is offered on a challenge that's waiting for an answer. It refuses everything that team was waiting for, and neither team finds the other again. **Equipa → Desafios** has the list, to undo it.
- **A match nobody accepted** isn't asked for a score afterwards. If they found someone after all, the captain can still write it.
- **No emails** for any of this.
- **The demo** doesn't have it.

## How it's built

A match is **two linked games**, one in each team. Answers, guests, reminders, payments and finding players keep working as they do for any game, and the rule that a team only reads its own rows keeps each side's list private.

- `private.matches` has what the two teams share: the link's code, the two teams, their names, and an open proposal. The app can't read it directly.
- `events.match_id` ties each team's game to it. A match is **linked** when both games exist. Nothing else stores that, so it can't go out of step.
- The app reads the other side through `event_matches()`, which returns only what rule 5 allows. The code and the proposal only go to the captain and the admin.
- Everything that changes a match locks it first, then both teams in the same order. Two captains acting at the same moment wait for each other.
- `update_event()` refuses a new day, time or pitch on a linked match. The app uses `update_match()`, which proposes it instead. Installed apps that haven't updated yet still call the old functions, and get the same rules.
- **Pitches** belong to each team. The accepting team gets its own copy, with the mark on the map. If it already has another pitch with the same name at another address, the copy's name says whose it is, so nobody goes to the wrong place.
- **Who was asked** is in `private.match_invites`: one row for each team and match, with its answer. `opponent` is null until a team accepts or someone writes a name.
- **The search** (`find_opponents()`) returns only what rule 4 of part 3 allows, with the distance as 5, 10 or 20 km. `challenge_teams()` checks everything again, so only a team the search would show can be challenged.
- **Two teams accepting at once** wait for each other on the match's lock, and the second is told it's taken. Tested with real races, as is taking a challenge back at the moment it's accepted.
- **Phone numbers** come only from `match_contacts()`, which checks who asks and the date each time.
- **Each team's word on the score** is a row in `private.match_scores`. Whether it counts, waits or is in dispute is worked out from the two rows and the time (`private.match_result()`), never stored, so nothing has to run when the 48 hours end.
- **Who played** is in `private.match_players`, one row per person with their goals, and each team only writes its own.
- **Two people of the same team writing at once:** saving says which version was on the screen (`p_version`). If someone else wrote meanwhile, the database refuses, and the form shows what they wrote before anything is lost.
