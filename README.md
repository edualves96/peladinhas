# 5aside

Called Peladinhas until 2026-12-22. The repo and the demo's address keep the old name.

A PWA for casual 5-a-side football groups. You can:
- manage the team;
- schedule games and trainings;
- find out who's coming with an attendance poll;
- find a nearby player when you're short;
- track who has paid for the pitch;
- balance the sides.

There's no chat: decisions happen in polls. The app works offline.

- What and why: [docs/DECISIONS.md](docs/DECISIONS.md)
- How it's built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Build order: [docs/MVP-PLAN.md](docs/MVP-PLAN.md)
- Hosted Supabase and Cloudflare setup, and who does each step: [docs/HOSTED-SETUP.md](docs/HOSTED-SETUP.md)

## Running it locally

You need Node 22+ and Docker Desktop (running).

```bash
npm install
npm run db:start          # local Supabase on ports 55321–55329
cp .env.example .env.local
# then put API_URL and PUBLISHABLE_KEY from `npx supabase status` into .env.local
npm run dev               # http://localhost:5173
```

To log in, enter any email. The 6-digit code arrives in the local mail viewer at http://127.0.0.1:55324.

| Command | What it does |
|---|---|
| `npm run dev` | App with hot reload (no service worker) |
| `npm run build && npm run preview` | Production build with the offline service worker, on http://localhost:4173 (or the next free port) |
| `npm run typecheck` / `npm run lint` / `npm test` | Checks and unit tests |
| `npm run db:test` | Database security tests (pgTAP) |
| `npm run db:reset` | Rebuild the local database from `supabase/migrations` |
| `npm run db:types` | Regenerate `src/lib/database.types.ts` from the local database after a migration |
| `npm run pretend-claude` | A pretend Claude, to try The Coach without paying ([how](supabase/README.md#the-coach-on-this-computer)) |
| `npm run pretend-stripe` | A pretend Stripe, to try paying for the plan ([how](supabase/README.md#payments-on-this-computer)) |
| `npm run icons` | Regenerate the app icons from `public/logo.svg` |
| `npm run build:demo && npm run publish:demo` | Build the server-free demo and publish it to GitHub Pages (see below) |

## Demo on GitHub Pages

A version of the whole app that needs no server, for showing it to people: https://edualves96.github.io/peladinhas/

- It opens as **Jogador Demo**, admin and captain of the sample team "Quintas FC". Everything in the mockup works:
  - attendance (Vou / Talvez / Não vou);
  - find a player, whose invitees accept after a moment and join as guests;
  - balance sides from the captain's scores;
  - members and roles, with the captain's 1–10 score;
  - polls (vote or create one);
  - payments (register the pitch, mark who paid, activate the plan);
  - profile and "Aberto para jogo".
- **Sair** goes to the demo login, which has two shortcuts and the full process:
  - **Entrar como Jogador Demo**, or **Entrar como jogador novo**, who joins Quintas FC as a plain member: no scores, and the member payments view.
  - **Criar conta** is the real login screen: any email, a 6-digit code, then name and position. No email is sent; the code appears on screen as a simulated email, and only that code works. The same email opens the same account again.
  - A new account has no team. It can create one (name, city and the weekly game; whoever creates it is admin and captain, on a 15-day trial) or accept an invite. In a new team, the admin can simulate 9 players joining.
- Invite links are `/convite/<code>`. Quintas FC's is always `/convite/QUINTAS`. A team made in the demo exists only in that browser, so its link only works there.
- Everything stays in that browser (`localStorage`). Nothing typed or chosen is sent anywhere, and Supabase isn't part of the build. The two map screens download the map from OpenFreeMap. **Recomeçar**, in the demo banner on every screen (also on the demo login and in Perfil), puts everything back to how it started. Dates are worked out from today, so the next game is always ahead.
- It works on phones and computers: bottom tabs on a phone, a side menu and wider screens from 1024 px. **Instalar app** opens the browser's install dialog (Chrome, Edge, Android) or shows the steps (iPhone, Safari on Mac).
- How it's built:
  - It's the real app built with `--mode demo`. `src/lib/demoMode.ts` reads the mode at build time.
  - `src/demo/` holds the in-browser data, shaped after the tables in `docs/ARCHITECTURE.md`, and the same permission rules.
  - The screens read it through `src/data/queries.ts`. As each milestone lands, its hooks switch to Supabase and the screens move into the real app.
  - The normal build contains none of this.
- `npm run publish:demo` pushes `dist-demo/` to the `gh-pages` branch, replacing what was there.
