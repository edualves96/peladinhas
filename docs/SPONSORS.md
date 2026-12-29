# Sponsors

How `/patrocinios` works. Asked for by the owner on 2026-12-28.

It has two lists, and each one always ends with an open spot:

- **Quem apoia a 5aside:** brands that help 5aside.
- **Torneios e campos que a 5aside apoia:** tournaments and pitches that 5aside helps.

There's nobody in either yet, and the page shows it: only open spots. Never put a name there that didn't agree to it.

## What the page promises

The first three were confirmed by the owner on 2026-12-29. The other two are still to be confirmed.

- **A sponsor gets** a place on that page with a logo, a line and a link, and their name on the login page and at the foot of the public pages, after "Com o apoio de".
- **Nothing inside the app.** Whoever is logged in doesn't see sponsors.
- **No prices on the page.** Each one is agreed by email, because there are no visitor numbers yet to base a price on.
- **A tournament or pitch gets** a place on the page. The page asks them to make 5aside visible there, on the poster or with a QR code. It doesn't promise money or a free tournament. A Gestor can publish a tournament for €0, if that's the support agreed.
- **Sponsors get no data** about whoever uses the app.

## Adding someone

1. In `src/lib/partners.ts`, add the name, the link and one line of text to `SPONSORS` or `SUPPORTED`.
2. If there's a logo, put the file in `site/images` and its name in `logo`. It has to look right on a dark background.
3. They approve the text and the logo before it goes live.

Sponsors' links are marked as paid for Google (`rel="sponsored"`). It asks for that, and punishes sites that sell links without saying so.

**Money from sponsors is income**, like the plan: it needs an activity open at Finanças and an invoice. Ask the accountant before accepting the first one ([BILLING.md](BILLING.md)).
