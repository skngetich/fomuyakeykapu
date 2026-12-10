# Basketball Scoresheet

An installable web app (PWA) for keeping a basketball game on a phone, courtside and with no
network, laid out and marked following FIBA scoresheet conventions. At the end it exports a PDF
that looks like the paper form. It is built for local leagues: each sheet carries the league's
own heading (tournament or federation name), and it is not affiliated with FIBA.

No backend and no runtime dependencies: plain ES modules and `localStorage`, with Tailwind
compiled ahead of time into a single committed stylesheet.

## Layout

| Path | |
| --- | --- |
| `/` | Landing page for league organisers and new scorekeepers: what it does, install steps, the explainer video. |
| `/app/` | The app. Its service worker covers only `/app/`, so the landing page is an ordinary online page. |

## Run it

```bash
npm install
npm run serve
```

Then open <http://localhost:5173> (landing page) or <http://localhost:5173/app/> (the app).
`npm run serve` is just `python -m http.server 5173` over the source tree. Run unbuilt like
this, the app reports version `dev` and **does not register its service worker**, so every
edit shows on a plain reload.

To test offline use, installing and updates, run the built site instead:

```bash
npm run serve:site
```

That builds `_site/` and serves it at <http://localhost:5174>, with the service worker on.

While changing styles, run `npm run watch:css` to rebuild `styles.css` on save. The built
`styles.css` is committed, so the source tree runs with no build step.

## Checks

```bash
npm test        # the FIBA rules and the printed sheet (node --test, nothing extra to install)
npm run lint    # ESLint
npm run build   # stylesheet + _site/; fails if anything the app precaches is missing
npm run vendor  # re-copy jsPDF, svg2pdf.js and the Figtree TTFs after updating those packages
```

jsPDF, svg2pdf.js and the Figtree TTFs are committed under `app/vendor/` and `fonts/` so the
source tree runs with no build step. CI fails if they differ from the versions in
`package-lock.json`.

## The explainer video

```bash
npm run video
```

[`scripts/record-video.mjs`](scripts/record-video.mjs) loads a saved team and plays one short
game in the real app, and writes `media/how-it-works.mp4` and its poster `media/how-it-works.jpg`. The app runs with
`?demo`, which keeps all data in memory, so recording never touches saved games. The teams
and players are made up. It needs Playwright's Chromium (`npx playwright install chromium`)
and `ffmpeg` on the PATH. Re-record whenever the screens change, so the video always shows the
app as it is.

## Deployment (Cloudflare Pages)

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push to `main` and every
pull request. The **check** job runs the tests and lint, fails if `styles.css` is out of date,
and builds `_site/`. Only if that passes does the **deploy** job publish it:

- **push to `main`** → production
- **pull request** → a preview at its own address, posted as a comment on the pull request,
  so a change can be tried on a phone before it is merged

Without the Cloudflare secrets the deploy job skips with a notice instead of failing.

### One-time setup

1. Create a Cloudflare account, then the Pages project (the name becomes the address,
   `<name>.pages.dev`, so choose it once: see below):

   ```bash
   npx wrangler login
   npx wrangler pages project create basketball-scoresheet --production-branch main
   ```

2. Create an API token under **My Profile → API Tokens** with the permission
   **Account → Cloudflare Pages → Edit**, and store it with your account ID:

   ```bash
   gh secret set CLOUDFLARE_API_TOKEN
   gh secret set CLOUDFLARE_ACCOUNT_ID
   ```

3. If the project is not named `basketball-scoresheet`, set its name as a repository
   variable: `gh variable set CLOUDFLARE_PROJECT --body <name>`.

4. To serve it from your own domain, add it under the Pages project's **Custom domains**
   (for a domain already on Cloudflare, the DNS record is created for you), then set `HOME`
   in [`config.js`](config.js).

The app lives at **https://basketball-scoresheet.sngetich.com** (`HOME` in `config.js`).

**Do not change the address once other people use the app.** Each phone keeps its saved games
and the installed app per address. The one move so far, from `basketball-scoresheet.pages.dev`,
is handled by `OLD_HOSTS` in `config.js`: a visitor there with nothing saved is sent straight to
`HOME`; one with saved games or teams is asked to move them, and the old address hands them to
the new one inside the link it opens (after the `#`, so they never reach a server). The new
address rebuilds them like an import, asks before adding them, and keeps any game it already
has. Pull-request previews are subdomains of the old address and are not affected.

### Retired addresses

The app first lived at `https://fiba-scoresheet-app.web.app` (Firebase Hosting) and
`https://skngetich.github.io/fomuyakeykapu/` (GitHub Pages). Both now serve
[`retired/`](retired), built by `npm run build:retired` into `retired/public`:

- every path shows a short *moved* page that sends visitors to `HOME`, carrying any games the
  old app saved on that phone (`fiba.games.v1`) in the same hand-over the app uses;
- a replacement `sw.js` installs at once, deletes the old app's caches, unregisters itself and
  reloads open pages, so an installed copy of the old app is cleared on its next launch.

To publish them again:

```bash
npm run build:retired
cd retired && npx firebase deploy --only hosting      # Firebase (project fiba-scoresheet-app)
gh workflow run retire-old-hosts.yml                  # GitHub Pages
```

Leave them up for three months so every phone has opened them once, then delete the Firebase
project and turn off GitHub Pages.

### What ships

[`scripts/build-site.mjs`](scripts/build-site.mjs) assembles `_site/` from the landing page,
[`_headers`](_headers), `media/`, and exactly the files listed in `ASSETS` in
[`app/sw.js`](app/sw.js). That list is the one definition of what the app needs, so the
service worker's precache and what is deployed cannot drift apart. The build also stamps the
release version (`<date>.<commit>`) into `app/sw.js` and `app/version.js`.

[`_headers`](_headers) sets a Content-Security-Policy (scripts from this site only, no inline
scripts), `nosniff` and the referrer policy. Nothing is content-hashed, so pages and code are
served `no-cache` (revalidate, not "do not store"); offline is unaffected because the service
worker answers from its own cache.

Cloudflare Pages always redirects `/app/index.html` to `/app/`. That is why the service worker
precaches `./` and never `index.html`: `cache.addAll` rejects a redirected response, and the
worker would fail to install with no visible error.

### Updates never land mid-game

Each release precaches all of its files before it installs, so a phone never runs a mix of
old and new files. While a game is open (it has entries and has not been closed), the app tells
the service worker, which keeps serving the release that game started on, even if the app is
closed and reopened. Once no game is open, the app shows **A new version is ready → Reload**.

## Theme

The button left of **Games** cycles **System → Light → Dark** and remembers the choice in
`localStorage`, shared by the app and the landing page. On *System* it follows the OS setting
live. [`theme-init.js`](theme-init.js) applies the saved theme before first paint, as a blocking
external script so the Content-Security-Policy can forbid inline scripts.

Colours are defined once as tokens in [`src/input.css`](src/input.css) — `--app-bg`,
`--app-surface`, `--app-text`, `--app-accent` and so on — redefined under `.dark`, and exposed
to Tailwind through `@theme inline` as `bg-surface`, `text-muted`, `border-line` and friends.

The printed scoresheet is exempt: it is black ink on white paper in either theme.

## Using it

The **?** button opens *How to score*, which also opens by itself on first launch.

**Try a demo game** (on the landing page, in *How to score* and under **Games**) opens
`app/?demo`: a made-up Hawks v Lions game stopped in the third period, with both teams saved,
so a new scorer can tap through Live, Sheet and the dialogs straight away. It runs on in-memory
data only (a bar says so, with **Leave demo**): nothing is saved and the visitor's own games are
never read or changed. The game itself is `sampleGame()` in [`app/model.js`](app/model.js).

**Setup** — the sheet heading (printed at the top of the sheet; new games start with the last
heading used), competition, game number, place, date, officials, both teams and coaches, and
the roster (shirt number, name, optional licence number). Tick **St** for the five starters.
**Start scoring** warns about a missing team name, repeated or missing shirt numbers, and
anything other than five starters, but always lets you start.

Until the app is installed, Setup shows how to add it to the home screen (an **Install** button
where the browser offers one, otherwise the steps for Android or iPhone). **Not now** hides the
tip for a month.

**Saved teams** — **Save team** on a team's card keeps its name, coaches and roster on the phone;
**Load a saved team** fills a team in from one before scoring starts (starters are ticked per
game). Loading copies the team into the game, so editing or deleting the saved team later never
changes a game already scored. Saving a team under a name that exists (ignoring case) replaces it.
**Games → Saved teams** lists them, deletes them (with **Undo**), and shares them as a **league
file**: one JSON file with the sheet heading and every team, which a league sends to all its
scorers. Importing a league file adds its teams, replacing ones with the same name, and sets the
heading for new games.

**Live** — the score stays pinned at the top; tap a team's score to show its players, then tap
a player card:

| Tap | Records |
| --- | --- |
| `+1` | a made free throw |
| `+2` / `+3` | a field goal |
| `F` | a foul — choose `P` `T` `U` `D` and the free throws awarded |

Bench buttons cover time-outs and coach / bench fouls. A time-out asks for the minute of the
period (1 to 10, or 1 to 5 in an extra period), as the paper form records it, or can be recorded
without one. The bar along the bottom is always in reach: **Undo** reverses the last entry (with
**Redo** in the message), **Log** lists every entry, where the cross deletes one (with **Undo**
in the message), and **End Qn** / **End game** close a period or the game after a confirmation.
**End game** also takes an optional protest note, which is printed on the sheet.

The app checks entries against the rules and asks before recording something irregular —
scoring for a player who has fouled out, a fourth time-out in a half, ending a game level or
early. It always lets you record it anyway: the scoresheet has to record what actually
happened, including the officials' mistakes.

**Sheet** — a live preview of the A4 form. **Share PDF** (on phones that can share files) sends
it straight to WhatsApp, email or a printer; **Download PDF** saves it. The PDF is built in the
browser by jsPDF and svg2pdf.js with Figtree embedded, works offline, and is prepared as soon as
the tab opens, because phones only allow sharing straight after a tap. **Save game file** writes
the raw game, which **Games → Import file** reads back on any device (the same button takes a
league file). Once the game is closed, the Sheet tab asks for a copy (*Keep a copy*) until the PDF
has been shared or downloaded, or the game file saved.

## How the sheet is filled in

The running score follows the standard FIBA marking conventions:

- **2-point field goal** — a diagonal line through the new total, with the shooter's number beside it
- **3-point field goal** — the same, with the shooter's number circled
- **Free throw** — the new total is circled, no player number
- **End of a period** — a heavy line under the last total scored in it
- **End of the game** — the final total is boxed

Elsewhere on the form:

- **Time-outs** — 2 boxes for the first half, 3 for the second, 3 for extra periods, each holding
  the minute of play, or a cross if none was given
- **Team fouls** — the numbers 1 to 4 struck through per period (a fifth and beyond as `+n`)
- **Player in** — an X for every player who played; a starter's X is circled
- **Fouled out or disqualified** — the shirt number is struck through
- **Signatures** — each official's typed name is printed small beside a blank line, for signing
  the printed copy; a protest note, if any, is printed at the foot

## Where the data lives

Everything stays on the device in `localStorage`: games under `scoresheet.games.v1`, saved
teams under `scoresheet.teams.v1`; nothing is uploaded. Clearing the browser's site data deletes
them, so export the JSON for anything you need to keep. Once a game has entries the app asks the
browser to keep its data (`navigator.storage.persist()`), so it is not cleared automatically when
the phone runs low on space; *How to score* shows when that protection was granted. Leaving the page mid-game prompts before it unloads. Two tabs or windows open
at once each re-read the saved list before writing, so neither deletes the other's games.

Saved and imported games pass through `normalizeGame` in [`app/model.js`](app/model.js), and
saved teams and league files through `normalizeTeam` and `normalizeLeague`. Each keeps only known
fields, replaces IDs that are not safe to put in HTML, and drops entries that
cannot be valid.

## Files

| File | |
| --- | --- |
| [`index.html`](index.html), [`landing.js`](landing.js) | The landing page. |
| [`config.js`](config.js) | Feedback form link and video path, shared by the landing page and the app. |
| [`app/model.js`](app/model.js) | Game state and all the rules. Every derived figure on the sheet — running score, fouls, time-outs, period scores — is computed from the event list, so undo and delete can never leave the sheet inconsistent. |
| [`app/sheet.js`](app/sheet.js) | Draws a game as the A4 scoresheet: one SVG in millimetres, used for the preview and converted to the PDF. |
| [`app/vendor/`](app/vendor) | jsPDF and svg2pdf.js (MIT), loaded only when a PDF is made. Copied by `npm run vendor`. |
| [`fonts/`](fonts) | Figtree (SIL Open Font License): WOFF2 for the pages, TTF for embedding in the PDF. |
| [`app/app.js`](app/app.js) | Screens, entry flow, theme, storage, import/export, update prompt. |
| [`app/sw.js`](app/sw.js) | Service worker: one complete cache per release, pinned while a game is open. |
| [`src/input.css`](src/input.css) | Tailwind entry point: theme tokens and component classes. Edit this, not `styles.css`. |
| `styles.css` | Build output, committed. Generated by `npm run build:css`. |
| [`test/`](test) | The rules and the printed sheet, pinned down. |

The app UI is Tailwind; the sheet is an SVG with every stroke and label positioned in
millimetres and styled with attributes. That split is deliberate: the sheet is a dimensional
facsimile that has to land on one A4 page, and the PDF converter has to see exactly what the
preview shows.

## Limits worth knowing

- There is no game clock: the minute of a time-out is read off the scoreboard and tapped in.
- Substitutions are not tracked minute by minute — the *Player in* column marks starters and
  anyone who later appears in the game.
- More than twelve players on a team still fit on the one page, with thinner rows.
