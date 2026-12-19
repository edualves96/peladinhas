# Peladinhas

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
| `npm run build && npm run preview` | Production build with the offline service worker, on http://localhost:4173 |
| `npm run typecheck` / `npm run lint` / `npm test` | Checks and unit tests |
| `npm run db:test` | Database security tests (pgTAP) |
| `npm run db:reset` | Rebuild the local database from `supabase/migrations` |
| `npm run db:types` | Regenerate `src/lib/database.types.ts` from the local database after a migration |
| `npm run icons` | Regenerate the app icons from `public/logo.svg` |
| `npm run build:demo && npm run publish:demo` | Build the server-free demo and publish it to GitHub Pages (see below) |

## Demo on GitHub Pages

A version of the app that needs no server, for showing it to people: https://edualves96.github.io/peladinhas/

- It opens logged in as a sample player, "Jogador Demo". **Sair** goes to a demo login screen with no email: **Entrar como Jogador Demo**, or **Entrar como jogador novo**, which goes through the first-login name and position screen.
- Everything stays in that browser (`localStorage`). Nothing is sent anywhere, and Supabase isn't part of the build.
- It's the real app built with `--mode demo`. That swaps in `src/lib/demoClient.ts` for the Supabase client and the demo login screen for the code login, adds a "Demonstração" banner, and serves everything from `/peladinhas/`.
- `npm run publish:demo` pushes `dist-demo/` to the `gh-pages` branch, replacing what was there.

