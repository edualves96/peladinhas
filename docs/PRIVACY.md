# Privacy page

What `/privacidade` says, where each fact comes from, and what to do when someone writes. Asked for by the owner on 2026-12-28.

The page is `site/pages/privacy.ts`. It's a **first version, written from what the app does. Someone qualified should check it**, above all before the app takes money. The app has no terms page yet.

**Who answers for the data: "5aside Team"**, chosen by the owner on 2026-12-29. It's in `OWNER`, at the top of the file. If it's ever empty, the build on Cloudflare and on GitHub stops with an error, and the live site stays as it was.

**A point for whoever checks the page:** the law asks for the identity of the person or company that answers for the data, and "5aside Team" isn't registered as either. It may have to be the owner's own name, or a company's. If someone writes to ask who is behind 5aside, tell them.

## Where the facts come from

| The page says | Checked in |
|---|---|
| Teammates see the name and position, never the email | the rules of `profiles`, which has no email |
| Each open session keeps the IP address and the browser | `auth.sessions`, which Supabase fills in. It goes when the person logs out or the account is deleted |
| Whoever runs 5aside sees the emails of teams' admins and of tournaments' organisers | the dashboard's team and tournament screens |
| Only the captain and the admin see the score, in the app | the rules of `member_ratings` |
| Only an approximate area is kept, never shown | `player_locations`: 2 decimals, and only its owner can read it |
| The phone shows until the day after the match | `match_contacts()` |
| Scorers' names in a tournament are hidden until the organiser shows them | `tournament_page()` answers with no names, and the tests check it |
| A tournament is on the app's list only if its organiser wants, and only people with an account see the list | `tournaments.listed`, empty until they say, and `tournament_list()`. The tests check what each card says, and that a visitor is refused |
| The organiser of a tournament sees who helps and which results they wrote | `my_tournament()`. Helpers don't see each other |
| Only the organiser sees every team that has paid them. Each team sees its own | `my_tournament()`, `my_tournaments()` and `tournament_games()`. The tests check that the public page, the helpers and the Gestores' record say nothing |
| The organiser doesn't see who goes, or which 5aside team it is | `my_tournament()` never says it, and the tests check it |
| Notifications are deleted after 60 days | the nightly job `clean-notifications` |
| The last places searched are kept | `private.player_searches`. They go when that person searches again a week later, so the page gives no number of days |
| The database is in Ireland | step 1 of [HOSTED-SETUP.md](HOSTED-SETUP.md) |
| Resend keeps its records in the United States | [Resend's documentation](https://resend.com/docs/dashboard/domains/regions): choosing Ireland only changes where emails are sent from |
| Supabase and Resend follow the EU's rules for data that leaves the EU | their data agreements, which are part of their normal terms: [Supabase](https://supabase.com/terms), [Resend](https://resend.com/legal/dpa). There's nothing to sign |
| What goes to Anthropic when someone writes to The Coach | `coach_context()` and `describe()` in `supabase/functions/coach/cards.ts`. The tests check that no id goes, and names of other people aren't in the facts |
| Anthropic deletes it within 30 days, or within 2 years if it's flagged (the scores its safety checks gave it, 7 years), and doesn't train on it | [how long](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) and [training](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training), read on 2027-01-01 |
| Anthropic follows the EU's rules for data that leaves the EU | its [data agreement](https://www.anthropic.com/legal/data-processing-addendum), part of the normal terms of the API |
| Conversations with The Coach are kept for 30 days | `private.coach_messages`, and the nightly job `clean-coach-messages`. It deletes at 29 days, because it runs once a day. Nothing of them goes in the function's log, and the app keeps them only in memory |
| Only what was asked after being told is kept | `coach_people.knows_kept_at`, checked by `finish_coach_message()`. The tests check that nothing from before it is kept |
| Whoever runs 5aside reads them without the person's name or email | `manager_coach_chats()` never says it, and the tests check it. The team's name can show on a card, and with few teams that can be enough to guess who it was, so the page says it. The table has the account's id, so that the conversations go away with it |
| The yes to being 18 and the messages of each day are kept | `private.coach_people` and `private.coach_days`. The days go when that person writes again a month later, so the page gives no number of days |
| No advertising or statistics cookies | the live site sets no cookies, and the app loads nothing from other companies except the map |

Change the page, and the date on it, **before** the app starts keeping something new. Payments with Stripe are one of those: it isn't on the page, because it's off.

## Names of players in tournaments

Whoever organises a tournament, or helps, writes the names of who scored. Those people may not have an account, and may be under 18. That's why:

- creating a tournament asks if there will be players under 18, and only a "Não" starts with the names visible;
- with a "Sim" or a "Não sei", the tick that puts the tournament on the app's list starts off, because the list says where and when they play;
- the organiser can hide the names, correct one or take it out, even after the tournament ends;
- the names never go in alerts or emails.

If someone writes asking to take their name, or their child's, out of a tournament, ask the organiser to do it in **Marcadores → Apagar o nome**. If they don't answer in a few days, ask Claude to do it.

## When someone writes

Answer within a month. Reply only to the email they log in with: that's how you know it's them.

**To delete an account:**

1. If they're the admin or the captain of a team, that has to pass to someone else first, in the app. Until then, Supabase refuses and shows an error.
   If they have a tournament that isn't over, agree on what happens to it first. Supabase doesn't refuse that one: the tournament stays online with nobody able to write its results.
2. In Supabase, open **Authentication → Users**, find the email and delete the user. Everything that is only theirs goes with it, the email included. Tried on this computer on 2026-12-28 with a member, a captain and an organiser. Supabase can also keep a log of logins, with emails, that stays after the account is gone. On the live site it's empty (checked the same day). If it's ever switched on, the page has to say so.
3. Their name can still be written in shared costs, in tournaments they organised or accepted an invite to, and in the records of plans. If they ask for that too, ask Claude to remove it.

**To send someone a copy of their data:** ask Claude for it. There's no button yet. It includes the captain's score: people have the right to see what is kept about them, so a captain shouldn't count on a score staying secret for ever.
