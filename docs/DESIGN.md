# 5aside: the look

Agreed on 2027-01-02, after a review of every screen. The colours, the logo and the letters are the ones 5aside always had. What changed is that there are fewer sizes, boxes and bright buttons, and one way to do each thing.

`src/design.test.ts` checks most of this, so a new screen that breaks a rule fails the tests. The values are in `src/styles.css`.

## Each screen answers three questions

Where am I, what can I do, and what's next.

- One title (`h1`) per screen. When the content has its own name (a game, a tournament), that's the title and the bar on top only says what kind of thing it is (`PageHeader where`).
- At most one solid lime button: the next thing to do. If nothing has to be done, there's none. Everything else is outlined, or text.
- What waits for the person comes first, what's only to look at comes after.

## Sizes, weights and corners

| | |
|---|---|
| Text | 12, 14, 16, 20, 28 and 40 px. 16 is the normal one, 14 is for the second line, explanations and notes, 12 only for the menu, counters and the numbers of a table or chart |
| Weights | normal, semibold, bold |
| Corners | 8 px for what's small or inside something, 12 px for boxes, buttons and fields, round for circles |
| Public pages | the same sizes and corners (`site/page.ts`), one size per kind of text on phone and computer |
| To tap | at least 44 px high, 48 px for buttons and fields |
| Between blocks | 24 px between sections, 8 to 12 px inside one |

## Colours

- **Lime** is for the next step, for what's chosen (an outline, never filled) and for the person's own «Vou».
- **Amber words** say that something is missing (`Todo`). Not a badge, just the words.
- **Red** is only for what deletes or can't be undone.
- What can be tapped or written in has a visible edge (`edge`, 3:1). A line that only separates is quieter (`line`).
- All text has at least 4.5:1 against what's behind it.

## Pieces

| For | Use | Not |
|---|---|---|
| Several things of the same kind | `List` with `rowClass` rows | a box for each one |
| A form or something to answer | `Panel` | a box inside another box |
| A choice | `Choice`, or `optionClass` | a filled lime chip |
| A field | `Field` with `useFormError` | one message at the end of the form |
| Sure? | `ask()` | `window.confirm` |
| Loading | `LoadingScreen`, or `Loading` inside a screen that's already there | a word in the middle of nothing |
| It's gone, or never was | `GoneScreen` | an empty screen |

## Words

- One word per action: **Adicionar**, **Remover**, **Enviar**. **Apagar** deletes for good. **Editar** opens the whole form, **Mudar** changes one thing.
- «Notificações» is what the phone gets. «Lembrete» is only what «Lembrar quem falta» sends.
- A button says what it does. A question box repeats the same words on its button, next to «Voltar».
- An error says what's wrong and what to do, under the field it's about.
- The Coach names buttons letter by letter (`supabase/functions/coach/guide.ts`): a button that changes its name has to change there too. `src/features/coach/guide.test.ts` catches it.

## Not to come back

Small capitals with wide letters above titles, badges for everything, an icon next to every word, initials in circles, gradients, glass, coloured side stripes, and a sentence under a title that says the title again.
