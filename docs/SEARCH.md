# Being found

How 5aside shows up in Google, in AI assistants and in WhatsApp. Asked for by the owner on 2026-12-28.

Before this, every address answered with the same empty page: 5aside.site had nothing to read without opening the app, so there was nothing for Google to list, and a link sent by WhatsApp showed no preview.

## What anyone can find

| Address | What it's for |
|---|---|
| `/` | The login and, below it, what 5aside does |
| `/futebol-5` | What 5aside does for a group of friends |
| `/organizar-torneio-futebol-5` | How to organise a tournament: formats, how many matches and hours, rules. Useful without 5aside too, because that's what people search for |
| `/sorteio-de-equipas` | A free team draw, without an account |
| `/precos` | What a team and a tournament cost, how it's paid, VAT and refunds |
| `/patrocinios` | Sponsors, and tournaments and pitches 5aside supports ([SPONSORS.md](SPONSORS.md)) |
| `/contacto` | Where to write to |
| `/privacidade` | What's kept about people ([PRIVACY.md](PRIVACY.md)) |

Except for the home page, they're plain pages, one file each in `site/pages/`, made when the app is built. They open without the app and without an account, and the login page links to them.

`robots.txt`, `sitemap.xml` and `llms.txt` (a summary for AI assistants) are made from the same list.

**The home page's text is in `index.html`**, so that it can be read without running the app. That page also answers for invites and tournaments, so the text is hidden until the login of the home page shows it. It never shows to whoever is logged in.

**The team draw** (`site/browser/`) makes 2, 3 or 4 teams from a pasted list of names, with the app's own code for balanced sides (`src/data/balance.ts`). It runs in the browser: names are never sent or saved, and the levels never appear in the message for WhatsApp. That message ends with a link to the draw, which is how others find it.

## What stays out of Google

- **Everything inside the app.** Without a login there's nothing to see there.
- **Invites and challenges.** They're for whoever has the link.
- **Tournament pages.** "Anyone with the link" was the decision, and they have the names of teams and people. To be confirmed by the owner: the default is to keep them out. If the answer changes, it should be each organiser's choice, apart from the one they already make about the list inside the app (M17), which needs an account.

They aren't blocked in `robots.txt`: Google has to be able to open a page to read that it shouldn't list it.

## Previews in WhatsApp

A link to a tournament shows its name, day and place, and a team's invite shows who's invited and by whom. Invites to a 5aside team and challenges get their own text, without names. Everything else gets the picture and the text of the site.

It's `src/worker.ts` that does it, by asking the database the same thing the page asks. If the database takes more than 2 seconds, the link gets the site's own preview and still works. Browsers never go through there.

WhatsApp keeps a preview for a while, so a corrected name can take time to show.

## Changing a page

- **Everything in it must be true of the app that day.** The prices are in `src/lib/prices.ts`, for the app and for the public pages. The home page (`index.html`) has them written by hand, and the tests check it. The pages say teams pay after 15 days, so they'd have to change if billing were switched off again. `/precos` and **Preços** in the app both say it's paid by email: change that when payments work in the app.
- **Never** invent reviews, ratings or numbers of users.
- Change `updated` when the text changes, and the date written on the tournament page.
- The table of matches comes from the app's own draw (`private.tournament_fixtures` and `private.tournament_times`).
- A new page gets a file in `site/pages/`, and goes in `PUBLIC_PAGES` (`src/lib/addresses.ts`), in `site/pages.ts` and in `src/components/SiteLinks.tsx`. It can't start with an address of the app. The tests check both lists, the links, the pictures and the lengths.
- Cloudflare hides email addresses in pages behind a script of its own. `mailto()` in `site/page.ts` asks it not to, so always use that. Never put one in `index.html`: a changed page would stop the app from updating.
- The pictures are the app with made-up people. `site/share-image.html` is where the sharing picture comes from.

**Two rules that protect the installed app.** The public pages can't be among the files the app saves, because an update would take them for a broken copy of itself and never install. And the service worker has to let those addresses through, or an installed app would answer them with the login. Both come from `PUBLIC_PAGES`.

The demo has none of this, and asks not to be listed.

## What to expect

Google can take from days to weeks to list a new site, and nobody can promise a place. "5aside" by itself is also the English name of the sport, so for a while people will find it by searching what it does, not its name. What helps most from here is other sites and people linking to it: the pavilions, the groups, the tournaments made with it.
