# The Coach (M20 and M21)

A helper inside the app. People ask it anything about 5aside, and it can prepare a tournament, a game, a poll or the split of a cost. Asked for by the owner on 2027-01-01.

**State: online, and on for everyone since 2027-01-01.** The Painel's page, keeping conversations for 30 days and answers that appear word by word (M21) are online since the same day. What's still to check is at the end.

## What the owner decided (2027-01-01)

1. The first version answers "how do I…?" and prepares four things: a tournament, a game or training, a poll, and splitting what a game cost. The rest comes later.
2. **It never does anything alone.** It shows a card with everything filled in, and only the person's tap creates it.
3. It never touches: deleting, refunds, paying or activating plans, players' scores, and the Painel.
4. Everyone with an account, up to 20 messages a day each, at no extra price.
5. At most €10 a month. At the limit it stops until the next month, and the rest of the app goes on as usual.
6. The model is Claude Haiku 5.5.
7. A button at the bottom right, called "The Coach".

And after trying it, the same day (M21):

8. In the Painel: the messages people exchange with it, what it costs, and a switch to turn it off.
9. Answers appear word by word, and not all at once.

## Details filled in by Claude (to be confirmed by the owner)

- **Only for people who say they're 18 or older.** This narrows decision 4. [Anthropic asks for more](https://support.claude.com/en/articles/9307344-responsible-use-of-anthropic-s-models-guidelines-for-organizations-serving-minors) from a service that lets people under 18 talk to its AI: checking ages, filtering, watching what's said. The simple way out is the one the app already uses in "Encontrar jogador": one tap, asked once, kept in the database and checked there.
- **The limit is $8 a month**, not $10. Anthropic charges in dollars: €10 was $10.59 on 2026-12-31, and with 23% VAT on top that leaves $8.60.
- The same first screen says it's an AI, that it can be wrong, and that what's written goes to Anthropic.
- On the person's device, the conversation is gone when the app closes or reloads.
- **5aside keeps each conversation for 30 days** (M21), for the Painel. Anthropic keeps them about as long.
- **Nothing is kept from someone who wasn't told.** Until M21 the app promised that conversations weren't kept. So everyone sees the first screen once more, now saying that they are. Until that person taps Começar there, only the cost of their messages is written down.
- **The Painel doesn't say who wrote.** It's there to see whether The Coach answers well, and names aren't needed for that. A card does show the team's name, and with few teams that can be enough to guess. Whose it is stays in the database, so that it goes away with the account.
- **Every Gestor sees that page and has the switch**, not only the owner. Each change of the switch is in Registo.
- **The switch has three positions:** Ligado, Só Gestores (to try something without everyone seeing it) and Desligado.
- **Costs are in dollars**, because that's how Anthropic charges. They're 5aside's own count, without VAT. The exact amount is the one in the Anthropic account.
- **Word by word:** about 22 words a second, and never more than 4 seconds in all. A card only shows after its text. Whoever asked their phone for less movement gets it all at once, and a screen reader gets the whole answer.
- It doesn't know other people's names, emails, phones, scores or areas. It only gets what's listed below.
- When it splits a cost, whoever asks is the one who paid. For someone else, or to change who played, it points to the usual screen.
- Games against another team stay in the usual form.
- It writes in European Portuguese, in short answers, with no links.
- **The button has its name on it until the person starts using it**, and then only the whistle, which covers less of the screen.
- **There's no button where there's a map**, in the Painel, on the public pages and in the demo.
- "Começar de novo" starts a new conversation. Signing out ends it too.
- "Mudar", on a card, sets it aside and asks what to change. That question costs nothing: the app asks it, not the AI.

## How it works

1. The app sends the conversation (plain text, the last 12 messages) to the Edge Function `coach`, with the person's login.
2. The function asks the database, **as that person**, for the few facts the AI needs: `coach_context()`.
3. With the secret key, it reserves one message and the most that message could cost: `start_coach_message()`. This is where the switch, the age, the 20 a day and the monthly limit are checked.
4. It asks Claude. The AI answers with text, or fills in one of four cards. The function checks the card against the same limits as the forms. If something's wrong, the AI gets told and tries again, up to 3 calls in all.
5. It writes down what the message really cost, and keeps the question and the answer if the person was told: `finish_coach_message()`. The database decides that, not the function.
6. The app shows the answer, word by word. On a card, the person's tap calls the same function of the database as the usual form, so the same rules apply.

**It can't create anything by itself.** The function has nothing that writes in a team or a tournament, whatever the AI says. So a team's name with orders hidden in it can at most produce a strange answer or a strange card.

### What goes to Anthropic

What the person writes, the Coach's answers, and these facts:

- today's date, and the days of the next two weeks;
- their teams (up to 6): name, whether they're admin, captain or member, and how the plan stands (only for the admin);
- for each, the next 3 games (day, time, place), the usual pitch, time and price, and the games still to be split.

Nothing says who the person is: no name, email or account number. Anthropic [deletes it within 30 days](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data), or keeps it up to 2 years if its safety systems flag it, and [doesn't train its models with it](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training) (both read on 2027-01-01).

### Choices

- **The Messages API, in our own Edge Function**, and not Anthropic's Managed Agents. The app needs no machine to run things on, how long conversations are kept has to be ours to decide, and so does the spending limit.
- **No tools that read.** The facts go along with every message. They're small, and most messages then take a single call.
- **The AI gets names like E1 and J2**, never the real ids. The function turns them back, and refuses any it didn't give.
- **Between messages, only plain text is sent back.** What happened to each card goes at the start of the person's next message.
- **The words are shown one by one by the app, and aren't sent one by one by the AI.** The function has to check the whole answer first: a card with something wrong goes back to the AI, and words already on screen would have to be taken back. The wait before the first word is the same, a few seconds.
- **Two answers never come from the AI: whether players are under 18, and whether the person is an adult.** The first is asked on the tournament's card. The second was answered on The Coach's first screen, without which there are no cards.

### Where things are

| What | Where |
|---|---|
| Limits, switch, facts | `supabase/migrations/20270101163040_coach.sql`, tests in `supabase/tests/database/coach.test.sql` |
| What's kept, and the Painel | `supabase/migrations/20270101181436_coach_messages.sql`, tests in `coach_messages.test.sql` |
| The Painel's page | `src/features/gestor/CoachPage.tsx` |
| The function | `supabase/functions/coach/index.ts` |
| What the AI knows about the app | `supabase/functions/coach/guide.ts` |
| The cards and their checks | `supabase/functions/coach/cards.ts`, also used by the app |
| The button and the conversation | `src/features/coach/` |
| A pretend Claude for this computer | `scripts/pretend-claude.mjs` (`npm run pretend-claude`) |

**When a screen or a button changes its name, change `guide.ts` too.** A test (`src/features/coach/guide.test.ts`) fails when it quotes a «name» that isn't in the app, or a price that isn't the real one.

## The switch

**Painel → The Coach.** Ligado, Só Gestores or Desligado. It works from the next message on. The button goes away from open apps within a minute or so of being used, and a conversation that's open says that The Coach is off.

In the database it's `private.coach.state`: `everyone`, `gestores` or `off`. The limits are in the same row, and can only be changed there: `month_limit` in millionths of a dollar, and `daily_messages`.

What each month cost is in `private.coach_months`, also in millionths. It stays after the conversations are deleted.

## What's still to check

1. **A card prepared by the real AI.** On this computer the AI is a pretend one.
2. **Where the seconds go.** The first real answer took 9.4 seconds, and the second 3.5: 0.7 to start, 2.7 for the AI and 0.1 to finish. Two are too few to know what's usual. The function's log says how long each part took, without anything of what was written.
3. How much credit the Anthropic account has. With less than $8, The Coach stops when the credit ends, and the app only says that it couldn't answer.

Done on 2027-01-01: the database part, the function, the app, the privacy page, the key (entered by the owner) and the switch. The owner tried it and it worked: the first answer cost $0.0008, which would make about 10,000 a month within the limit.

The steps, one by one, are in [HOSTED-SETUP.md](HOSTED-SETUP.md#31-put-the-coach-online), and the ones for M21 [right after](HOSTED-SETUP.md#32-put-the-coach-in-the-painel-online).
