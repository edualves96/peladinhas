# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## Notifications on this computer

How they work is in [ARCHITECTURE.md](../docs/ARCHITECTURE.md#notifications).

1. Copy `functions/.env.example` to `functions/.env`. Emails then go to the test inbox at http://127.0.0.1:55324.
2. Run `npx supabase functions serve` and leave it running. `seed.sql` already tells the local database where to find it.
3. Build the app and serve it (`npm run build`, then `npm run preview`). In `npm run dev` there's no service worker, so notifications can't be turned on.

Pushes are real: they go through Google, Apple or Mozilla to the browser you turned them on in. To send them to a fake phone instead, set `PUSH_TEST_URL` in `functions/.env`.

`npx supabase db reset` makes a new key pair, so open the app once afterwards and each browser signs up again.

Going live is step 10 of [HOSTED-SETUP.md](../docs/HOSTED-SETUP.md).

## Payments on this computer

How they work is in [ARCHITECTURE.md](../docs/ARCHITECTURE.md#billing-m8). No money, account or real key is involved.

1. Copy the `STRIPE_*` lines of `functions/.env.example` to `functions/.env`, and run `npx supabase functions serve --env-file supabase/functions/.env`.
2. Run `npm run pretend-stripe`. http://localhost:8898 lists what was paid, with a button to give it back.
3. Switch billing on in the local database: `update private.billing set launch_at = now();`. Set it back to `null` when you're done: the tests expect it off.

To see what the app does when Stripe's message is late, repeated or lost, open http://localhost:8898/messages?are=late (or `twice`, `never`, `normal`).

## The Coach on this computer

What it is: [COACH.md](../docs/COACH.md). No account, money or real key is involved, and no real AI either: the answers are written in `scripts/pretend-claude.mjs`.

1. Copy the `ANTHROPIC_*` lines of `functions/.env.example` to `functions/.env`, and run `npx supabase functions serve --env-file supabase/functions/.env`.
2. Run `npm run pretend-claude`. It answers to words like "torneio", "jogo", "sondagem" and "dividir".
3. Switch it on in the local database: `update private.coach set state = 'everyone';`. Set it back to `off` when you're done.
