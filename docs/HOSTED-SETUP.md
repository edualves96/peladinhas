# Hosted setup

The hosted Supabase project lives in your second Supabase account. Claude reaches it through a Supabase connection that exists only for this project folder, called `supabase-peladinhas`. Your other projects keep the original Supabase connection.

Each step says who does it. Claude adds to this file whenever a milestone needs something new.

Never paste into the chat: the **database password**, the **secret key** (`sb_secret_…`), the **service_role** key or the **connection string**. The project URL and the publishable key (`sb_publishable_…`) are fine. They're public by design.

## Order

1. [Sign in the project's Supabase connection](#1-sign-in-the-projects-supabase-connection) (you, once) ✅
2. [Create the project and its database](#2-create-the-project-and-its-database) (Claude) ✅
3. [Set up the login email](#3-set-up-the-login-email) (you)
4. [Merge M0 into `main`](#4-merge-m0-into-main) (you)
5. [Connect Cloudflare to GitHub](#5-connect-cloudflare-to-github) (you, with values from Claude)
6. [Point Supabase at the app's address](#6-point-supabase-at-the-apps-address) (you)
7. [Install on your phone and log in](#7-install-on-your-phone-and-log-in) (you, then Claude checks)

## 1. Sign in the project's Supabase connection

The connection is already added to this folder's Claude settings (local scope, not in the repo). It needs your sign-in once.

1. In your browser, log in to supabase.com with the **new** account. If you're logged in with the original account, log out first: the sign-in uses whichever account the browser is logged in to.
2. Start a new Claude Code session with the folder set to `D:\DEV\WEB\Peladinhas` exactly, not `D:\DEV\WEB`. The connection belongs to that folder, and a session only loads connections when it starts.
3. In that session, type `/mcp`, choose **supabase-peladinhas**, then sign in.
4. When Supabase asks which organization to give access to, choose the new account's organization.
5. Ask Claude to check the connection. Before changing anything, Claude confirms that `supabase-peladinhas` sees only the new organization, and that the original connection still sees AIMentoring.

## 2. Create the project and its database

Claude does this through the connection: applies the database changes in `supabase/migrations` (again after each milestone that adds some), runs Supabase's security and performance checks, and gives you the values for step 5.

**Done on 2026-12-16:**

| | |
| --- | --- |
| Project | The one you created in the new account: ref `dxdrhmvlftbhbjshyiyk`, Ireland (`eu-west-1`), free plan |
| Project URL | `https://dxdrhmvlftbhbjshyiyk.supabase.co` |
| Publishable key | `sb_publishable_dLeGSfXQGObwA2-xIpcw_g_JWQkzTwY` |
| Database changes | `20261216100000_profiles` and `20261216110000_data_api_grants`, recorded under the same versions as the files |
| Supabase's checks | Security and performance: no warnings |

The project still has its default name. You can rename it to `peladinhas` under **Project Settings → General**; nothing depends on the name.

## 3. Set up the login email

The connection can't change login settings, so these are dashboard steps.

The app logs in with a 6-digit code instead of a link. On an iPhone, a link in an email opens in Safari, not in the installed app, so the login wouldn't reach the app.

1. Go to **Authentication → Emails → Templates**. Change both of these templates the same way:

   | Template | Who gets it |
   | --- | --- |
   | **Confirm sign up** | A player logging in for the first time |
   | **Magic link** | A player who has logged in before |

   - **Subject:** `O teu código Peladinhas`
   - **Body:** delete what's there and paste the whole of `supabase/templates/login_code.html` from this repo.
2. Go to **Authentication → Sign In / Providers → Email**. Check that **Email OTP Length** is **6**. The app only accepts 6 digits.

Until we set up an email provider (before your group joins, in M1), Supabase's built-in sender has two limits:
- It only sends to members of your new Supabase organization, so for now log in with the email of the new Supabase account.
- It only sends a few emails an hour, so don't keep pressing "Reenviar código".

## 4. Merge M0 into `main`

Cloudflare publishes the `main` branch, which only has the docs until M0 is merged.

1. Open [the pull request for `m0-foundations`](https://github.com/edualves96/peladinhas/pull/new/m0-foundations) and create it.
2. Wait for the two checks ("Type-check, lint, test, build" and "Database security tests") to turn green. If one fails, tell Claude.
3. Click **Merge**.

## 5. Connect Cloudflare to GitHub

Every push to `main` will then deploy the app, and every other branch gets a preview link.

1. In the Cloudflare dashboard: **Workers & Pages → Create → Import a repository**. Connect GitHub and pick `edualves96/peladinhas`.
2. Fill in:

   | Field | Value |
   | --- | --- |
   | Project name | `peladinhas` (must match `wrangler.jsonc`) |
   | Production branch | `main` |
   | Build command | `npm run build` |
   | Deploy command | `npx wrangler deploy` (the default) |

3. Under **Build variables**, add these two. Use build variables, not runtime **Variables and secrets**: the app reads them while it's being built.

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | `https://dxdrhmvlftbhbjshyiyk.supabase.co` |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_dLeGSfXQGObwA2-xIpcw_g_JWQkzTwY` |

   If preview builds have their own settings (**Settings → Builds → Previews**), add the same two variables there.
4. Deploy. When the build finishes, the app's address is shown, for example `https://peladinhas.<your-subdomain>.workers.dev`.

If you build the app on this PC, it uses the local Supabase from `.env.local`. That's why there's no local deploy command: it would publish an app pointing at your computer.

## 6. Point Supabase at the app's address

In Supabase: **Authentication → URL Configuration → Site URL**. Paste the address from step 5.

## 7. Install on your phone and log in

1. Open the address on your phone.
   - **iPhone:** in Safari, tap **Share**, then **Add to Home Screen**.
   - **Android:** in Chrome, tap **Install app**.
2. Open it from the home screen and log in with the email of the new Supabase account. Enter the code from the email.

That's M0 done. Send Claude the app's address so it can check the page loads.
