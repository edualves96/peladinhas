# Hosted setup (your steps)

The hosted Supabase project lives in your second Supabase account. Claude doesn't connect to that account: its Supabase connector stays on your original one. So anything that touches the hosted project is listed here for you to run, and Claude adds to this file whenever a milestone needs something new.

What you can paste to Claude: the **project URL** and the **publishable key** (`sb_publishable_…`). Both are public by design and end up inside the app anyway.
Never paste: the **database password**, the **secret key** (`sb_secret_…`), the **service_role** key or the **connection string**.

## Order

1. [Create the Supabase project](#1-create-the-supabase-project)
2. [Apply the database changes](#2-apply-the-database-changes)
3. [Set up the login email](#3-set-up-the-login-email)
4. [Merge M0 into `main`](#4-merge-m0-into-main)
5. [Connect Cloudflare to GitHub](#5-connect-cloudflare-to-github)
6. [Point Supabase at the app's address](#6-point-supabase-at-the-apps-address)
7. [Install on your phone and log in](#7-install-on-your-phone-and-log-in)

## 1. Create the Supabase project

In the new account's dashboard, choose **New project**:

| Field | Value |
| --- | --- |
| Name | `peladinhas` |
| Region | Paris (`eu-west-3`) |
| Database password | Click **Generate a password** and save it in your password manager. You need it in step 2. |
| Plan | Free |

Leave the other options as they are.

## 2. Apply the database changes

Do this now, and again whenever Claude says a milestone added database changes. It only applies the changes that are new.

1. In the project dashboard, click **Connect** at the top, choose **Session pooler**, and copy the connection string. It looks like:
   `postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-…-eu-west-3.pooler.supabase.com:5432/postgres`
2. Replace `[YOUR-PASSWORD]`, brackets included, with the password from step 1. If the password has symbols such as `@ : / ? #`, the command fails. Then reset it to letters and digits only, under **Project Settings → Database**.
3. In PowerShell, go to the project folder:

   ```powershell
   cd D:\DEV\WEB\Peladinhas
   ```

4. Preview what will change, without changing anything:

   ```powershell
   npx supabase db push --dry-run --db-url "PASTE-THE-CONNECTION-STRING-HERE"
   ```

5. Apply it. The command lists the changes and asks you to confirm. Answer `Y`.

   ```powershell
   npx supabase db push --db-url "PASTE-THE-CONNECTION-STRING-HERE"
   ```

Don't run `npx supabase login` or `npx supabase link` for this project. The Supabase CLI on this PC already has a login, most likely your original account, and logging in again would replace it. `--db-url` needs no login.

## 3. Set up the login email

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
- It only sends to members of your new Supabase organisation, so for now log in with the email of the new Supabase account.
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
   | `VITE_SUPABASE_URL` | The project URL, `https://<ref>.supabase.co` (**Project Settings → Data API**) |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | The publishable key, `sb_publishable_…` (**Project Settings → API Keys**) |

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
