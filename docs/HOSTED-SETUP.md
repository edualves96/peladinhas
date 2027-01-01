# Hosted setup

The hosted Supabase project lives in your second Supabase account. Claude reaches it through a Supabase connection that exists only for this project folder, called `supabase-peladinhas`. Your other projects keep the original Supabase connection.

The app was called Peladinhas until 2026-12-22. The GitHub repo, this folder and the `supabase-peladinhas` connection keep that name on purpose: links and settings depend on them, and players never see them.

Each step says who does it. Claude adds to this file whenever a milestone needs something new.

Never paste into the chat: the **database password**, the **secret key** (`sb_secret_…`), the **service_role** key, the **connection string**, or Stripe's **secret key** (`sk_…`, `rk_…`) and **webhook secret** (`whsec_…`), or **Anthropic's key** (`sk-ant-…`). The project URL and the publishable key (`sb_publishable_…`) are fine. They're public by design.

## Order

1. [Sign in the project's Supabase connection](#1-sign-in-the-projects-supabase-connection) (you, once) ✅
2. [Create the project and its database](#2-create-the-project-and-its-database) (Claude) ✅
3. [Merge M0 into `main`](#3-merge-m0-into-main) (you) ✅
4. [Connect Cloudflare to GitHub](#4-connect-cloudflare-to-github) (you, with values from Claude) ✅
5. [Connect 5aside.site](#5-connect-5asidesite) (you) ✅
6. [Point Supabase at the app's address](#6-point-supabase-at-the-apps-address) (you) ✅
7. [Send the login codes from 5aside.site](#7-send-the-login-codes-from-5asidesite) (you) ✅
8. [Set up the login email](#8-set-up-the-login-email) (you) ✅
9. [Install on your phone and log in](#9-install-on-your-phone-and-log-in) (you, then Claude checks)
10. [Turn on notifications](#10-turn-on-notifications) (M3: Claude and you)
11. [Put polls online](#11-put-polls-online) (M4: Claude, then you)
12. [Put payments online](#12-put-payments-online) (M5: Claude, then you)
13. [Put "find a player" online](#13-put-find-a-player-online) (M6: Claude, then you)
14. [Put the sides online](#14-put-the-sides-online) (M7: Claude, then you)
15. [Put billing online, switched off](#15-put-billing-online-switched-off) (M8: Claude, then you)
16. [Connect Stripe](#16-connect-stripe) (you, then Claude)
17. [Put the Gestor dashboard online](#17-put-the-gestor-dashboard-online) (M9: Claude, then you). It doesn't need step 16 ✅
18. [Put matches between teams online](#18-put-matches-between-teams-online) (M10: Claude, with one confirmation from you)
19. [Put the results online](#19-put-the-results-online) (M11: Claude, with one confirmation from you)
20. [Put finding an opponent online](#20-put-finding-an-opponent-online) (M12: Claude, with one confirmation from you)
21. [Put "Fechar jogo" online](#21-put-fechar-jogo-online) (Claude)
22. [Put tournaments online](#22-put-tournaments-online) (M13: Claude, with one confirmation from you)

## 1. Sign in the project's Supabase connection

The connection is already added to this folder's Claude settings (local scope, not in the repo). It needs your sign-in once.

1. In your browser, log in to supabase.com with the **new** account. If you're logged in with the original account, log out first: the sign-in uses whichever account the browser is logged in to.
2. Start a new Claude Code session with the folder set to `D:\DEV\WEB\Peladinhas` exactly, not `D:\DEV\WEB`. The connection belongs to that folder, and a session only loads connections when it starts.
3. In that session, type `/mcp`, choose **supabase-peladinhas**, then sign in.
4. When Supabase asks which organization to give access to, choose the new account's organization.
5. Ask Claude to check the connection. Before changing anything, Claude confirms that `supabase-peladinhas` sees only the new organization, and that the original connection still sees AIMentoring.

## 2. Create the project and its database

Claude does this through the connection: applies the database changes in `supabase/migrations` (again after each milestone that adds some), runs Supabase's security and performance checks, and gives you the values for step 4.

**Done on 2026-12-16:**

| | |
| --- | --- |
| Project | The one you created in the new account: ref `dxdrhmvlftbhbjshyiyk`, Ireland (`eu-west-1`), free plan |
| Project URL | `https://dxdrhmvlftbhbjshyiyk.supabase.co` |
| Publishable key | `sb_publishable_dLeGSfXQGObwA2-xIpcw_g_JWQkzTwY` |
| Database changes | `20261216100000_profiles` and `20261216110000_data_api_grants`, recorded under the same versions as the files |
| Supabase's checks | Security and performance: no warnings |

The project still has its default name. You can rename it to `5aside` under **Project Settings → General**; nothing depends on the name.

## 3. Merge M0 into `main`

Cloudflare publishes the `main` branch, which only has the docs until this is merged. One pull request is enough: `demo-full-app` contains everything in `m0-foundations`, plus the new name, the computer layout and the demo. The demo's screens and sample data stay out of the real app's build.

1. Open [the pull request for `demo-full-app`](https://github.com/edualves96/peladinhas/pull/new/demo-full-app) and create it.
2. Wait for the two checks ("Type-check, lint, test, build" and "Database security tests") to turn green. If one fails, tell Claude.
3. Click **Merge**.

## 4. Connect Cloudflare to GitHub

Every push to `main` will then deploy the app.

1. In the Cloudflare dashboard, in the separate account made for 5aside: **Workers & Pages → Create application → GitHub**. Connect GitHub and pick `edualves96/peladinhas`.
2. Fill in:

   | Field | Value |
   | --- | --- |
   | Project name | `5aside` (must match `wrangler.jsonc`) |
   | Production branch | `main` |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy` (the default) |

3. Under **Build variables**, add these two. Use build variables, not runtime **Variables and secrets**: the app reads them while it's being built.

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | `https://dxdrhmvlftbhbjshyiyk.supabase.co` |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_dLeGSfXQGObwA2-xIpcw_g_JWQkzTwY` |

4. Deploy. When the build finishes, the app's address is shown, for example `https://5aside.<your-subdomain>.workers.dev`.
5. Under **Settings → Builds → Previews Base**, turn off **Builds for Preview branches**. Cloudflare otherwise tries to build a test copy of every other branch, including the demo's `gh-pages`, and shows a red check on each pull request. The tests on GitHub still run, and the demo already does the job of a preview. To use previews one day, add `"previews": {}` to `wrangler.jsonc` first: `npx wrangler preview` refuses to run without it.

If you build the app on this PC, it uses the local Supabase from `.env.local`. That's why there's no local deploy command: it would publish an app pointing at your computer.

## 5. Connect 5aside.site

The domain was registered on 2026-12-22 through dominios.pt. Cloudflare can only serve the app at the domain once it manages the domain's DNS, so the domain stays at dominios.pt but its **nameservers** change to Cloudflare's.

**A. At dominios.pt (now)**

1. Check that `5aside.site` shows up in your my.dominios.pt account.
2. Look for an email asking you to confirm the owner's contact details, and confirm it. New `.site` domains are suspended if that isn't done within 15 days.
3. Check the **renewal** price. For `.site` it's often much higher than the first year's.

**B. Move the DNS to Cloudflare (now)**

1. In the Cloudflare dashboard, in the separate account made for 5aside, the same one as step 4: **Domains → Onboard a domain**. Enter `5aside.site` and choose the **Free** plan.
2. Cloudflare lists any DNS records it finds. Leave them as they are and continue. It then gives you **two nameservers**.
3. In my.dominios.pt, open the domain and find its nameservers (*servidores DNS*). Replace the current `dns1`–`dns4.host-redirect.com` with Cloudflare's two. If DNSSEC is on, turn it off first.
4. Wait for Cloudflare to show the domain as **Active**. It usually takes minutes, and at most about a day.

Don't skip ahead to the nameservers: Cloudflare only tells you which two to use after step 1.

**C. Point it at the app (after step 4)**

1. In Cloudflare: **Workers & Pages → 5aside → Settings → Domains & Routes → Add → Custom Domain**.
2. Choose `5aside.site` as the domain and leave the subdomain box **empty** (the form adds the domain itself). Add a second one with `www`. Cloudflare creates the DNS record and the HTTPS certificate. If it says a record already exists for `5aside.site`, delete that record under the domain's **DNS → Records** and try again.
3. Under the domain's **SSL/TLS → Edge Certificates**, turn on **Always Use HTTPS**.

## 6. Point Supabase at the app's address

In Supabase: **Authentication → URL Configuration → Site URL**. Set it to `https://5aside.site`, or to the address from step 4 if the domain isn't active yet.

## 7. Send the login codes from 5aside.site

Supabase's free plan only lets you edit the login emails once your own sender is connected, so this comes before step 8. It also lets everyone receive codes, not just your Supabase account. Resend's free plan sends 100 emails a day and 3,000 a month.

1. Create an account at resend.com. Under **Domains**, add `5aside.site` with the **Ireland (eu-west-1)** region.
2. Click **Sign in to Cloudflare** and approve it in the account that has the domain: Resend adds its DNS records itself. If you add them by hand, set their proxy status to **DNS only**. Wait until the domain says **Verified**.
3. Under **API Keys**, create one called `supabase` with **Sending access**, limited to `5aside.site`. It's shown once and it's a secret: paste it only into Supabase, never into the chat.
4. In Supabase: **Authentication → Emails → SMTP Settings**, turn on custom SMTP:

   | Field | Value |
   | --- | --- |
   | Sender email | `noreply@5aside.site` (any name before the @ works) |
   | Sender name | `5aside` |
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | The Resend API key |

5. Under **Authentication → Rate Limits**, raise the emails per hour before the whole team joins. It starts at 30.

## 8. Set up the login email

The connection can't change login settings, so these are dashboard steps.

The app logs in with a 6-digit code instead of a link. On an iPhone, a link in an email opens in Safari, not in the installed app, so the login wouldn't reach the app.

1. Go to **Authentication → Emails → Templates**. Change both of these templates the same way:

   | Template | Who gets it |
   | --- | --- |
   | **Confirm sign up** | A player logging in for the first time |
   | **Magic link** | A player who has logged in before |

   - **Subject:** `O teu código 5aside`
   - **Body:** delete what's there and paste the whole of `supabase/templates/login_code.html` from this repo.
   - **Wait 10 minutes after saving.** Supabase's login server keeps each email's text for up to 10 minutes, and saving doesn't clear it. Until then it can still send the old email.
   - **Test both:** log in, log out, then log in again with the same email. The second email uses the other template. If it has a link instead of a code, **Magic link** still has Supabase's default text. The app ignores links, so tapping it does nothing.
2. Go to **Authentication → Sign In / Providers → Email**. Change **Email OTP Length** from 8, the value it had on our project, to **6**. The app only accepts 6 digits.

## 9. Install on your phone and log in

1. Open the address on your phone. Use `https://5aside.site` if you can: an app installed from the `workers.dev` address stays tied to that address.
   - **iPhone:** in Safari, tap **Share**, then **Add to Home Screen**.
   - **Android:** in Chrome, tap **Install app**.
2. Open it from the home screen and log in with your email. Enter the code from the email.

That's M0 done. Send Claude the app's address so it can check the page loads.

## 10. Turn on notifications

In this order: the new app needs the new database, so the merge comes last. Until it does, the live app keeps working as it is.

1. ✅ **Claude** updates the live database (migration `20261223092411_notifications`). Supabase asks you to confirm it in this app, and the question expires after 10 minutes.
2. ✅ **Claude** puts the sender online: the `send-notifications` function, with JWT verification off because it checks its own key. Then Claude tells the database its address:

   ```sql
   select vault.create_secret('https://dxdrhmvlftbhbjshyiyk.supabase.co/functions/v1/send-notifications', 'notifications_url');
   ```

   Up to 5 minutes later the first call makes the key pair for push, by itself.

   Both done on 2026-12-23, 10:10 UTC. The live database matches the tested one exactly, visitors are refused, and the first call worked.
3. **You** give the sender permission to send email. Don't paste the key in the chat.
   1. In Resend, go to **API Keys → Create API Key**. Name it `5aside alerts`, choose **Sending access** and the domain `5aside.site`, then copy it. Resend only shows it once.
   2. In Supabase, go to **Edge Functions → Secrets**. Add one with the name `RESEND_API_KEY`, paste the key as its value, and save.

   Without it, everything else works and only the emails fail.
4. ✅ **You** merge the M3 pull request. Cloudflare publishes the app about a minute later. Done on 2026-12-23 (PR 5). A browser with the old version saved moved to the new one by itself the next time the app was opened.
5. ✅ **You** open the app on your phone and tap **Ligar notificações**. A "Notificações ligadas" message should arrive within half a minute. On an iPhone, open it from the home screen, not from Safari.
6. ✅ **Claude** checks in the live database that it was delivered. Done on 2026-12-23: sent through Google in about a second, first try. An iPhone hasn't been tried yet.

## 11. Put polls online

In this order. Until the merge, the live app keeps working as it is: it ignores what it doesn't know.

1. ✅ **Claude** updates the sender, `send-notifications`, so it knows the poll alerts before there are any. Done on 2026-12-23, 13:59 UTC: same code as tested, strangers refused, and the database gets a normal reply.
2. ✅ **Claude** updates the live database (migration `20261223105503_polls`), then checks it against the tested one. Supabase asks you to confirm it in this app, and the question expires after 10 minutes. Done on 2026-12-24, 16:10 UTC: the live database matches the tested one exactly, and visitors are refused.
3. ✅ **You** merge the M4 pull request. Done on 2026-12-24 (pull request 6): https://5aside.site has polls, and a browser with the old version installed updated by itself.
4. **You** create a poll with the team, and vote once with the phone in flight mode.

## 12. Put payments online

In this order. Until the merge, the live app keeps working as it is: it ignores what it doesn't know.

1. ✅ **Claude** updates the sender, `send-notifications`, so it knows the payment alerts before there are any. Done on 2026-12-25, 22:05 UTC: same code as tested, strangers refused, and the database gets a normal reply.
2. ✅ **Claude** updates the live database (migration `20261225203000_payments`), then checks it against the tested one. Supabase asks you to confirm it in this app, and the question expires after 10 minutes. Done on 2026-12-25, 22:07 UTC: the live database matches the tested one exactly, and visitors are refused.
3. ✅ **You** merge the M5 pull request, once its three checks are green. Done on 2026-12-25 (pull request 9): https://5aside.site has Pagamentos, and a browser with the old version installed updated by itself in 4 seconds.
4. **You** record who paid the pitch after a real game, and someone taps "Já paguei" on their phone.

## 13. Put "find a player" online

In this order. Until the merge, the live app keeps working as it is: it ignores what it doesn't know. The map and the address search need no account and no key.

1. **Claude** updates the sender, `send-notifications`, so it knows the invite alerts before there are any. *Done on 2026-12-26.*
2. **Claude** updates the live database (migration `20261225222734_find_player`), then checks it against the tested one. Supabase asks you to confirm it in this app, and the question expires after 10 minutes. *Done on 2026-12-26: it matches exactly.*
3. **You** merge the M6 pull request, once its three checks are green. *Done on 2026-12-26.*
4. **You** mark your pitch on the map (open a game, then "Marcar o campo no mapa"), and switch on "Aberto para jogo" in Perfil.

## 14. Put the sides online

In this order. Until the merge, the live app keeps working as it is: it ignores what it doesn't know.

1. **Claude** updates the sender, `send-notifications`, so it knows the two new alerts before there are any. *Done on 2026-12-26.*
2. **Claude** updates the live database (migration `20261226162118_sides`), then checks it against the tested one. Supabase asks you to confirm it in this app, and the question expires after 10 minutes. *Done on 2026-12-26: it matches exactly.*
3. **You** merge the M7 pull request, once its three checks are green. *Done on 2026-12-26.*
4. **You** give your players their scores (Equipa, then ⋮ next to a name), and make the sides of a game: open it, then "Equilibrar equipas".

## 15. Put billing online, switched off

In this order. Nobody pays, is paused or is told anything until the launch day is set.

**Done on 2026-12-26.** The live database matches the tested one, and the two functions refuse everything until Stripe's keys are there.

1. **Claude** updates the sender, `send-notifications`, so it knows the plan alerts before there are any.
2. **Claude** updates the live database (migration `20261226201354_billing`), then checks it against the tested one. Supabase asks you to confirm it in this app, and the question expires after 10 minutes.
3. **Claude** marks your own team as free for good, and checks that the switch is off.
4. **Claude** puts the two payment functions online, `start-payment` and `stripe-webhook`, with JWT verification off: the first one passes your login to the database, which checks it, and the second one checks Stripe's signature.
5. **You** merge the M8 pull request, once its three checks are green. It has to come after the database: the new Pagamentos reads columns that only exist there.

## 16. Connect Stripe

Start in Stripe's **test mode**, where cards are fake, and do steps 2 and 3 again with the real keys at the end. The list in [BILLING.md](BILLING.md#what-only-the-owner-can-do) only has to be finished before the first real charge (step 6). Never paste a key in the chat.

1. **You** create the Stripe account, and turn on MB WAY in its payment methods.
2. **You** add an address for Stripe's messages (in Stripe, search for **Webhooks**):
   - address: `https://dxdrhmvlftbhbjshyiyk.supabase.co/functions/v1/stripe-webhook`
   - events: `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `charge.refunded`
3. **You** put the two keys in Supabase, in **Edge Functions → Secrets**: `STRIPE_SECRET_KEY` (from Stripe's API keys) and `STRIPE_WEBHOOK_SECRET` (shown with the address you just added).
4. **Claude** switches billing on for one test team only (`testing`, which also lets that team pay online), and you both try it: paying by card and by MB WAY, giving the money back, and closing the page halfway.
5. **Claude** deletes the test payments, and the splits made from them, from the live database. Otherwise they stay as if they were paid.
6. **You** swap the test keys for the real ones, and pay one real month with the test team. Then **Claude** takes it off early billing, if you don't want to keep it.
7. **You** pick the launch day, and **Claude** sets it, together with `online_payments`. Until then, admins see the announcement in Início.

## 17. Put the Gestor dashboard online

In this order. The plan stays switched off, and until the merge the live app keeps working as it is.

1. ✅ **Claude** updates the sender, `send-notifications`, so it knows the two new alerts before there are any. Done on 2026-12-27, 12:18 UTC (version 8): same code as tested, strangers refused.
2. ✅ **Claude** updates the live database (migration `20261226215203_managers`), then checks it against the tested one. Supabase may ask you to confirm it in this app, and the question expires after 10 minutes. Done on 2026-12-27, 12:20 UTC: what ran is the tested file, letter for letter.
3. ✅ **You** say which account on 5aside.site is yours, and **Claude** makes it the owner's ([GESTOR.md](GESTOR.md#making-someone-the-owner)). Never guessed from the list of accounts. Done on 2026-12-27, 13:22 UTC, with an account made just for managing the app.
4. ✅ **You** merge the M9 pull request, once its three checks are green. It has to come after the database: the new app asks it who is a Gestor. Done on 2026-12-27 (pull request 13): https://5aside.site has the dashboard, and it was there within a minute.
5. ✅ **You** open Perfil, then "Painel de gestão". On a computer it's also in the side menu. Done on 2026-12-27, from a second account that was made a Gestor the same day.

## 18. Put matches between teams online

In this order. Until the last step, the live app keeps working as it is.

1. ✅ **Claude** updates the sender, `send-notifications`, so it knows the six new alerts before there are any. Done on 2026-12-27, 15:35 UTC (version 9): what's online is the tested code, letter for letter, and it still runs with the old database.
2. ✅ **Claude** updates the live database (migration `20261227150950_matches`). Supabase may ask you to confirm it in this app, and the question expires after 10 minutes. Done on 2026-12-27, 16:36 UTC, on the second try: the first question expired without an answer, and nothing changed.
3. ✅ **Claude** checks the live database against the tested one. Done the same minute: what ran is the tested file, letter for letter, and strangers are refused.
4. ✅ **Claude** puts the app online by merging `m10-matches` into `main`. It has to come after the database: the new app asks it for each team's matches as soon as it opens. Done on 2026-12-27, 16:39 UTC: https://5aside.site has it, with every file right. For about a minute, while Cloudflare switches, some answers still come from the old version.
5. **You** book a match "Contra outra equipa" and send the link to someone from another team.

## 19. Put the results online

In this order. Until the last step, the live app keeps working as it is.

1. ✅ **Claude** updates the sender, `send-notifications`, so it knows the four new alerts before there are any. Done on 2026-12-28, 10:18 UTC (version 10): what's online is the tested code, letter for letter.
2. ✅ **Claude** updates the live database (migration `20261228094436_results`). Supabase may ask you to confirm it in this app, and the question expires after 10 minutes. Done on 2026-12-28, 10:20 UTC.
3. ✅ **Claude** checks the live database against the tested one. Done the same minute: what ran is the tested file, letter for letter, and the two databases are the same.
4. ✅ **Claude** puts the app online by merging `m11-results` into `main`, on 2026-12-28. It has to come after the database: the new app asks it for each team's results as soon as it opens.
5. **You** play a match against another team, write the score, and ask their captain to confirm it. Results were tried on the live site on 2026-12-28 and worked. Still worth trying: another team's captain confirming the score or disagreeing with it.

## 20. Put finding an opponent online

In this order. Until the last step, the live app keeps working as it is.

1. ✅ **Claude** updates the sender, `send-notifications`, so it knows the new alert before there are any. Done on 2026-12-28, 11:24 UTC (version 11): what's online is the tested code, letter for letter.
2. ✅ **Claude** counts the refused challenges on the live database, then updates it (migration `20261228105056_opponents`). Supabase may ask you to confirm it in this app, and the question expires after 10 minutes. Challenges that were waiting stay waiting, but refused ones lose that mark, so if there are any, Claude stops and asks first. Done on 2026-12-28, by 11:30 UTC: there were none, waiting or refused.
3. ✅ **Claude** checks the live database against the tested one. Done the same minute: what ran is the tested file, letter for letter, and the two databases are the same.
4. ✅ **Claude** puts the app online by merging `m12-find-opponent` into `main`, on 2026-12-28. It has to come after the database: the new screens ask it for things the old one doesn't have.
5. **You** open Equipa → Desafios, mark your team's area and switch on "Aberta a desafios". To try the search you need a second team, with another person as its admin and captain: your own teams don't appear in your searches.

## 21. Put "Fechar jogo" online

Nothing changes in the database.

1. ✅ **Claude** updates the sender, `send-notifications`: two alerts now ask to close the match and to check who scored. Done on 2026-12-28, 11:53 UTC (version 12): what's online is the tested code, letter for letter.
2. ✅ **Claude** puts the app online by merging `close-match` into `main`, on 2026-12-28.
3. **You** close a match from Início. The other captain's alert only happens when their team is on 5aside and accepted the match, so trying it takes a second team.

## 22. Put tournaments online

In this order. Until step 4, the live app kept working as it was. Rehearsed on this computer on 2026-12-28: the new sender on today's database, today's app on the new database, and an installed app updating itself, in 2 to 4 seconds.

1. ✅ **Claude** updates the sender, `send-notifications`, so it knows the two new alerts before there are any. Done on 2026-12-28, 17:00 UTC (version 13): what's online is the tested code, letter for letter.
2. ✅ **Claude** updates the live database (migration `20261228155822_tournaments`). Done on 2026-12-28, 17:10 UTC.
3. ✅ **Claude** checks the live database against the tested one, and that someone without an account can only call the three functions of the public page and the invites. Done on 2026-12-28: the two are the same, and there are as many teams, people and events as before.
4. ✅ **Claude** puts the app online by merging `m13-tournaments` into `main`, on 2026-12-28, 19:33 UTC. It has to come after the database: the new app asks it for each person's tournaments as soon as it opens.
5. ✅ **You** create a tournament from Torneios, invite two teams by WhatsApp, and ask to publish it. Then publish it yourself in the dashboard, with €0, and open its page on a phone that isn't logged in. Tried on 2026-12-28, and it worked.

Taking real money for one is a sale, like the plan: the refund rule and the invoices come first ([BILLING.md](BILLING.md)).

## 23. Be found in Google

Nothing changes in the database. What this does and why is in [SEARCH.md](SEARCH.md).

1. ✅ **Claude** puts the app online by merging `be-found` into `main`, on 2026-12-28, 21:38 UTC. It also brings Torneios to the menu.
2. ✅ **Claude** asks 5aside.site for each page the way Google, WhatsApp and the AI assistants do. Done the same minute: all of them get in. If one day Cloudflare refuses one of the assistants, it's a setting in your account: open **5aside.site**, then **Security → Settings**, and look for the one about AI bots.
3. **You** send yourself the link of your tournament in WhatsApp: its name, day and place should show. A link you've already sent can keep the old look for a while.
4. **You** tell Google the site exists, once:
   - Open [Google Search Console](https://search.google.com/search-console). The first time, it shows two boxes: in the left one, **Domain**, write `5aside.site`, without `https://` or `www`, and press **Continue**. If you already have another site there, click its name at the top left and choose **Add property** first.
   - Google shows a text that starts with `google-site-verification=`. Copy it, and leave that window open.
   - In Cloudflare, in the account that has 5aside.site, open **5aside.site → DNS → Records → Add record**. Type **TXT**, name `@`, and that text as the content. Save it. Don't touch the records that are already there.
   - Go back to Google and press **Verify**. If it says no, wait some minutes and press it again. ✅ Verified on 2026-12-28. The TXT record has to stay in Cloudflare: without it, Google takes the access away.
   - In **Sitemaps**, on the left, write `https://5aside.site/sitemap.xml` and press **Submit**. ✅ Submitted on 2026-12-28.
   - In the bar at the top, write `https://5aside.site/futebol-5`, press Enter, then **Request indexing**. Do the same for `https://5aside.site/organizar-torneio-futebol-5` and `https://5aside.site/`.
5. **You** do the same for Bing, which ChatGPT and Copilot also use: in [Bing Webmaster Tools](https://www.bing.com/webmasters), choose to import from Google Search Console.
6. **You**, if you want: `www.5aside.site` opens the same site today. Google is told which one counts, so it's only tidier to send people to the short one: in Cloudflare, **Rules → Redirect Rules**, with the ready-made rule "Redirect from WWW to root".

## 24. Put the draw, the contact, the privacy and the sponsors pages online

**Online since 2026-12-29.** Steps 1 to 4 are done. What's left: step 5. The login codes still arrive in the inbox after the domain got its new mail records (checked by the owner the same day).

Nothing changed in the database.

1. **You** make `contacto@5aside.site` arrive in your inbox, for free, in the Cloudflare account that has 5aside.site ([Cloudflare's guide](https://developers.cloudflare.com/email-service/get-started/route-emails/)):
   - Open **Compute → Email Service → Email Routing**. Not Email Sending: Resend does that already.
   - In **Destination Addresses**, write the email where you want to read the messages. Cloudflare sends it an email: open it and press **Verify email address**.
   - Press **Onboard Domain**, choose `5aside.site`, and press **Done**. It adds its own records to the domain. The ones from Resend and Google stay as they are.
   - Choose `5aside.site`, open **Routing Rules → Create routing rule**: write `contacto`, action **Send to an email**, and your email as the destination. Save it.
   - From a different email account, write to `contacto@5aside.site`. It can take some minutes the first time, and it can land in spam.
   - Log in to 5aside once with a new code, to be sure the app's own emails still arrive.
   - When you answer a message, the person sees the address you answer from. If you don't want it to be your personal one, use another inbox as the destination.
2. ~~**You** tell Claude the name for the privacy page.~~ Done on 2026-12-29: "5aside Team".
3. ~~**Claude** puts the app online by merging `more-pages` into `main`.~~ Done on 2026-12-29.
4. ~~**Claude** opens each page on 5aside.site as Google and as a phone, and checks that the email address arrives as it was written.~~ Done on 2026-12-29: all right.
5. **You** ask Google to look at the new pages: in Search Console, write each address in the bar at the top and press **Request indexing**. The ones that matter are `https://5aside.site/` and `https://5aside.site/sorteio-de-equipas`. The sitemap brings the others.

## 25. Put part 2 of the tournaments online

**Online since 2026-12-29.** Steps 1 to 4 are done, and the owner tried a helper's link with a second account the same day: it worked. What's left of step 5: seeing a captain's alert arrive on a real phone. In this order, because until step 4 the live app keeps working as it was. Rehearsed on this computer on 2026-12-29: today's app on the new database opens its lists, the tournament, the public page and the alerts, and saves a result without losing its scorers.

1. **Claude** updates the sender, `send-notifications`, so it knows the five new alerts before there are any.
2. **Claude** updates the live database (migration `20261229094205_tournament_people`).
3. **Claude** checks the live database against the tested one, that someone without an account can still only call the three functions of the public page and the invites, and that there are as many teams, people and tournaments as before.
4. **Claude** puts the app online by merging `m14-tournament-people` into `main`. It has to come after the database, because it sends each result with its scorers. The privacy page's date (`UPDATED` in `site/pages/privacy.ts`) has to be the day it goes online.
5. **You** try it with a second account: in a published tournament, open **Árbitros e ajudantes**, send yourself the link, and write a score with a scorer from that account. With a third one that accepted a team's invite, see the alert arrive.

## 26. Put part 3 of the tournaments online

**Online since 2026-12-29, 15:02 UTC.** Steps 1 to 4 are done: sender version 15, a live database that matches the tested one exactly, and everything that was in it still there. What's left is step 5, and seeing a player's alert arrive on a real phone. In this order, because until step 4 the live app keeps working as it was. Rehearsed on this computer on 2026-12-29: today's app on the new database shows a tournament's day as a plain game, takes answers, and refuses a change of time or a cancellation with "Algo correu mal". Phones with the app installed moved to the new version by themselves in about 4 seconds, also without signal over what the old one had saved.

1. **Claude** updates the sender, `send-notifications`, so the players' alerts name the tournament from the first one.
2. **Claude** updates the live database (migration `20261229133414_tournament_teams`).
3. **Claude** checks the live database against the tested one, that someone without an account can still only call the three functions of the public page and the invites, and that there are as many teams, people, games and tournaments as before.
4. **Claude** puts the app online by merging `m15-tournament-teams` into `main`. It has to come after the database, because it asks for what's new. The privacy page's date (`UPDATED` in `site/pages/privacy.ts`) has to be the day it goes online.
5. **You** try it: in a published tournament open **Inscrições**, write a price and tick a team. With the account that accepted a team's invite, open **Torneios** and put the games in a team. They show on Início, and you answer "Vou".

## 27. Put the matches being played online

**Online since 2026-12-30, 10:18.** Steps 1 to 3 are done. What's left is step 4. In this order, because until step 3 the live app keeps working as it was. Rehearsed on this computer on 2026-12-30: today's app on the new database opens the tournament and its page, draws with the times its form says, and saves a result over a match being played. The alert sender doesn't change.

1. **Claude** updates the live database (migration `20261230092846_live_matches`).
2. **Claude** checks the live database against the tested one, that someone without an account can still only call the three functions of the public page and the invites, and that there are as many teams, people, games and tournaments as before.
3. **Claude** puts the app online by merging `m16-live-matches` into `main`. It has to come after the database, because it asks for what's new.
4. **You** try it: in a published tournament whose first day has come, open a match and tap **Começar jogo**. Open the tournament's page on another phone, and see it being played. End it with the result: the captain of a team that didn't play it gets the alert too, if they accepted the invite with an account.

## 28. Put everyone's list of tournaments online

**Online since 2026-12-31, 13:43.** Steps 1 to 3 are done, and the owner has seen the list online. In this order, because until step 3 the live app keeps working as it was. Tried on this computer on 2026-12-31: creating a tournament the way today's app does still works on the new database, and it stays off the list. The alert sender doesn't change.

1. **Claude** updates the live database (migration `20261231124548_tournament_list`).
2. **Claude** checks the live database against the tested one, that someone without an account can still only call the three functions of the public page and the invites, and that there are as many teams, people, games and tournaments as before.
3. **Claude** puts the app online by merging `m17-see-tournaments` into `main`. It has to come after the database, because it asks for what's new. The privacy page changes with it.
4. **You** try it: open **Torneios → Todos**. With no tournaments yet, it says so. Create one with **Mostrar na lista de torneios da 5aside** ticked and publish it, and it shows in A seguir, on another account too.

## 29. Put Torneios externos online

**Done on 2026-12-31.** In this order, because until step 3 the live app keeps working as it was: it doesn't ask for anything this changes. The alert sender doesn't change.

1. **Claude** updates the live database (migrations `20261231142548_external_tournaments` and `20261231144808_external_tournaments_stay`).
2. **Claude** checks the live database against the tested one, that someone without an account can still only call the three functions of the public page and the invites, and that there are as many teams, people, games and tournaments as before.
3. **Claude** puts the app online by merging `m18-external-tournaments` into `main`. It has to come after the database, because it asks for what's new.
4. **You** try it, with an account that's a Gestor: **Torneios → Torneios externos → Adicionar torneio externo**. Then open the tab with another account: the tournament is there, without the buttons.

## 30. Put Preços online, and switch payments on

**Done on 2026-12-31: steps 1 to 3.** The app at 15:33 and the launch day at 15:34. The one live team has free days until 2027-01-15, and no alert was sent. In this order, because the live pages said teams pay nothing until step 1.

1. **Claude** puts the app online by merging `m19-prices` into `main`. The database's structure doesn't change.
2. **Claude** sets the launch day to that moment (`update private.billing set launch_at = now()`). `online_payments` stays off, so admins ask for the activation and a Gestor does it by hand. Tried on this computer on 2026-12-31: every team that exists gets 15 free days, nobody is paused, and no alert is sent that day.
3. **Claude** checks that each live team is on trial until the right day, and that the public pages show the prices.
4. **You** open **Preços** in the menu and check that every price is what you want to charge. If one of the teams is your own group, make it free for good in **Painel → the team → Para sempre**. Done by Claude on 2026-12-31, after the owner said which one it is.
5. **You** ask Google to look at `https://5aside.site/precos` (step 23).

To go back, `launch_at = null` makes everything free again. The public pages have their own text and would have to change too.

## 31. Put The Coach online

**Done on 2027-01-01.** The owner tried it and it worked, but hasn't said whether a card was part of it. What it is and how it works: [COACH.md](COACH.md). In this order, because until step 5 nobody sees the button: the database starts with it switched off.

To see whether the key is there, without seeing it: a `POST` to the function with any `authorization` header and `{}` answers 503 without the key, and 400 with it. It costs nothing.

1. **You** prepare the account that pays for the AI, at [platform.claude.com](https://platform.claude.com). It's separate from a claude.ai subscription.
   1. Create the account, and in **Billing** buy credit. $5 is the minimum, and it's enough to try. **With $5, The Coach stops at $5 and not at $8**, and it only comes back when you buy more, not by itself on day 1. $10 covers a whole month at the limit. Leave the automatic top-up off.
   2. In [Spend limits](https://platform.claude.com/spending/spend-limits), set a monthly limit of $10. 5aside stops by itself at $8; this is the second lock.
   3. In **API keys**, create a key called `5aside`. It's shown only once.
   4. In Supabase, go to **Edge Functions → Secrets**. Add one with the name `ANTHROPIC_API_KEY`, paste the key as its value, and save. Don't paste it in the chat.
2. **Claude** updates the live database (migration `20270101163040_coach`), and checks it against the tested one. Supabase asks for one confirmation.
3. **Claude** puts the function `coach` online, with its three files. Like the others, it checks the login itself (`verify_jwt` off, as in `supabase/config.jsonc`).
4. **Claude** puts the app online by merging `m20-coach` into `main`. The privacy page goes with it.
5. **Claude** switches it on for everyone: `update private.coach set state = 'everyone';`. The owner chose this on 2027-01-01, over starting with only the Gestores (`state = 'gestores'`).
6. **You** try it: ask how to invite people, and have it prepare a game and a tournament. **These are the first real answers.** Claude checks what each one cost.

To switch it off at any moment: **Painel → The Coach → Desligado** once step 32 is done, and until then `update private.coach set state = 'off';`. The button goes away the next time each app asks, within a minute or so of being used.

## 32. Put The Coach in the Painel online

Steps 1 to 3 were done on 2027-01-01. Step 4 is still to do. In this order, so that nothing breaks for anyone in between: the new database works with the old function and the old app, and the new function with the old app. Nothing is kept until someone has seen the new first screen, which only comes with the last step, together with the new privacy page.

1. **Claude** updates the live database (migration `20270101181436_coach_messages`), and checks it against the tested one. Supabase asks for one confirmation.
2. **Claude** puts the function `coach` online again, with its three files.
3. **Claude** checks the date on the privacy page (`UPDATED` in `site/pages/privacy.ts`), and puts the app online by merging `m21-coach-painel` into `main`.
4. **You** open The Coach: the first screen shows once more, saying that conversations are now kept. Ask something, and see the answer appear word by word. Then open **Painel → The Coach**: the conversation is there, with its cost.
