# The Coach (M20)

A helper inside the app. People ask it anything about 5aside, and it can prepare a tournament, a game, a poll or the split of a cost. Asked for by the owner on 2027-01-01.

**State: online since 2027-01-01, still switched off** because the key isn't in Supabase yet. What's missing is at the end.

## What the owner decided (2027-01-01)

1. The first version answers "how do I…?" and prepares four things: a tournament, a game or training, a poll, and splitting what a game cost. The rest comes later.
2. **It never does anything alone.** It shows a card with everything filled in, and only the person's tap creates it.
3. It never touches: deleting, refunds, paying or activating plans, players' scores, and the Painel.
4. Everyone with an account, up to 20 messages a day each, at no extra price.
5. At most €10 a month. At the limit it stops until the next month, and the rest of the app goes on as usual.
6. The model is Claude Haiku 5.5.
7. A button at the bottom right, called "The Coach".

## Details filled in by Claude (to be confirmed by the owner)

- **Only for people who say they're 18 or older.** This narrows decision 4. [Anthropic asks for more](https://support.claude.com/en/articles/9307344-responsible-use-of-anthropic-s-models-guidelines-for-organizations-serving-minors) from a service that lets people under 18 talk to its AI: checking ages, filtering, watching what's said. The simple way out is the one the app already uses in "Encontrar jogador": one tap, asked once, kept in the database and checked there.
- **The limit is $8 a month**, not $10. Anthropic charges in dollars: €10 was $10.59 on 2026-12-31, and with 23% VAT on top that leaves $8.60.
- The same first screen says it's an AI, that it can be wrong, and that what's written goes to Anthropic.
- Conversations aren't kept by 5aside. They're gone when the app closes or reloads.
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
5. It writes down what the message really cost: `finish_coach_message()`.
6. The app shows the answer. On a card, the person's tap calls the same function of the database as the usual form, so the same rules apply.

**It can't create anything by itself.** The function has nothing that writes in a team or a tournament, whatever the AI says. So a team's name with orders hidden in it can at most produce a strange answer or a strange card.

### What goes to Anthropic

What the person writes, the Coach's answers, and these facts:

- today's date, and the days of the next two weeks;
- their teams (up to 6): name, whether they're admin, captain or member, and how the plan stands (only for the admin);
- for each, the next 3 games (day, time, place), the usual pitch, time and price, and the games still to be split.

Nothing says who the person is: no name, email or account number. Anthropic [deletes it within 30 days](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data), or keeps it up to 2 years if its safety systems flag it, and [doesn't train its models with it](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training) (both read on 2027-01-01).

### Choices

- **The Messages API, in our own Edge Function**, and not Anthropic's Managed Agents. The app needs no machine to run things on, conversations shouldn't be kept, and the spending limit has to be ours.
- **No tools that read.** The facts go along with every message. They're small, and most messages then take a single call.
- **The AI gets names like E1 and J2**, never the real ids. The function turns them back, and refuses any it didn't give.
- **Between messages, only plain text is sent back.** What happened to each card goes at the start of the person's next message.
- **Two answers never come from the AI: whether players are under 18, and whether the person is an adult.** The first is asked on the tournament's card. The second was answered on The Coach's first screen, without which there are no cards.

### Where things are

| What | Where |
|---|---|
| Limits, switch, facts | `supabase/migrations/20270101…_coach.sql`, tests in `supabase/tests/database/coach.test.sql` |
| The function | `supabase/functions/coach/index.ts` |
| What the AI knows about the app | `supabase/functions/coach/guide.ts` |
| The cards and their checks | `supabase/functions/coach/cards.ts`, also used by the app |
| The button and the conversation | `src/features/coach/` |
| A pretend Claude for this computer | `scripts/pretend-claude.mjs` (`npm run pretend-claude`) |

**When a screen or a button changes its name, change `guide.ts` too.** A test (`src/features/coach/guide.test.ts`) fails when it quotes a «name» that isn't in the app, or a price that isn't the real one.

## The switch

`private.coach.state`: `off` (nobody sees the button), `gestores` (only the Gestores) or `everyone`. It starts `off`. The limits are in the same row: `month_limit` in millionths of a dollar, and `daily_messages`.

```sql
update private.coach set state = 'gestores';
```

How much was spent: `select * from private.coach_months;` (in millionths of a dollar).

## What's missing before people can use it

1. **The owner:** an account at platform.claude.com, credit ($5 is the minimum; with less than $8, The Coach stops when the credit ends, and the app only says that it couldn't answer), a monthly limit there too, and a key. The key goes in Supabase → Edge Functions → Secrets, as `ANTHROPIC_API_KEY`. Never in a chat or in a file.
2. **Claude:** once the key is there, switch it on for everyone. The owner asked for that on 2027-01-01, without trying it on the Gestores first. **Until then, no real answer has ever been seen**: on this computer the AI is a pretend one.

Done on 2027-01-01: the database part, the function, the app and the privacy page.

The steps, one by one, are in [HOSTED-SETUP.md](HOSTED-SETUP.md#31-put-the-coach-online).
