# Stackora

**A chip and pot tracker for live Texas Hold'em.** Everyone plays with real cards at a real table. Stackora replaces the
chips: it keeps the stacks, the blinds, whose turn it is and the pot on every phone, in real time, and at the end of the
night it tells everyone who pays whom.

No cards are dealt by the app. A host runs the table (like a dealer), players tap fold / check / call / raise on their
own phone, and the app does the arithmetic: blinds, minimum raises, side pots, split pots, rebuys and the settle-up.

**Live:** https://stackora-ruddy.vercel.app · Android app: [stackora.apk](https://stackora-ruddy.vercel.app/downloads/stackora.apk) (1.8 MB)

<p align="center">
  <a href="docs/media/demo.mp4"><img src="docs/media/demo.gif" alt="Three phones at one Stackora table in use" width="760"></a><br>
  <a href="docs/media/demo.mp4"><b>▶ Watch the full demo video</b></a> (three phones playing one hand)
</p>

<p align="center">
  <img src="docs/screens/table.png" alt="The table: pot, players, dealer and blind badges" width="200">
  <img src="docs/screens/your-turn.png" alt="Your turn: bet slider, chip shortcuts, fold, call and raise" width="200">
  <img src="docs/screens/side-pots.png" alt="Showdown with a main pot, a side pot and a returned bet" width="200">
</p>
<p align="center">
  <img src="docs/screens/host-panel.png" alt="Host controls: undo, act for a player, bomb pot, rebuys and co-hosts" width="200">
  <img src="docs/screens/settle-up.png" alt="Game over: results in money and who pays whom" width="200">
  <img src="docs/screens/table-display.png" alt="Table display for a TV or tablet: pot, whose turn, every stack" width="400">
</p>

<p align="center">
  <img src="docs/media/02-approve.webp" alt="The host approves a raise while the other two phones wait" width="760">
</p>

## What it does

**Players**
- Join with a 6-digit code (and a PIN, for a private table). Your seat is remembered, so a reload or a locked phone
  doesn't drop you
- A live table: pot, blinds, antes, dealer button, whose turn it is, everyone's chips and bets
- Fold, check, call, or raise with a slider, chip shortcuts and Min / ½ Pot / Pot / All In
- A chime and a vibration on your turn, an optional shot clock with a time bank, and the screen stays on
- Moves announced out loud ("Ann raises to 40", "Bob calls", "Cat folds", "Dan is all in for 500", "The flop",
  "Bob wins 120"), using the phone's own voice, offline too. Only the host's phone, the table display and an offline
  table speak, so the table hears each move once (the host can switch it off in the table menu)
- Ask for a rebuy or a top-up; see "if we stopped now" and who would pay whom
- The table log, standings, and the whole night as a spreadsheet (CSV) or a printout

**Host** (and co-hosts)
- Starts a table with just a buy-in; everything below is optional, under **Additional settings**
- Cash game or tournament; buy-in chips and what a buy-in costs in money; blinds, ante, straddle
- Approves players' bets and raises (all of them, only big ones, or automatically after a few seconds). Checks, calls
  and folds never wait
- Moves the table along: deal the flop / turn / river, showdown, next hand, bomb pots, run it twice
- **Undo** the last action, or a pot awarded to the wrong player
- Picks the winner or winners of each pot (split pots and side pots are handled)
- Acts for a player whose phone died, approves rebuys, adjusts stacks, removes players
- Hands the host role to someone else, or names co-hosts who can run the table too
- Private tables: a PIN, and letting each new player in
- Tournaments: blind levels with breaks (built in one tap), pause or skip, knock-outs, places and payouts

**After the game**
- Results in money, and the fewest payments that settle everyone ("Bob pays Host ₹24"), ready to copy into a chat
- Clubs: link games to your group's club for a leaderboard across game nights (profit, wins, hands won, biggest pot)
- A table display for a TV or tablet in the middle of the table (`/display`)

**Anywhere**
- Installs on iPhone, iPad and Android like an app, and there's an Android APK
- No internet at the venue? An offline table runs the whole game on one device

## Install it on phones and tablets

Stackora is an installable web app: it opens full screen from the home screen, starts instantly and updates itself.
On the site, tap **Install the app** for the steps on your device.

- **iPhone and iPad:** in Safari, tap Share, then **Add to Home Screen**. An iPad in the middle of the table makes a
  good **Table display**.
- **Android:** in Chrome, open the menu and tap **Install app**, or download the
  [APK](https://stackora-ruddy.vercel.app/downloads/stackora.apk) and open it (Android asks once to allow installs from
  your browser).

**How much space:** the APK is 1.8 MB. Installing from the browser downloads about 0.2 MB. A game night uses very
little data, because each update of the table is a few kilobytes.

### The Android app

[`android/`](android) holds a Trusted Web Activity: a small Android app that opens the live site full screen in Chrome's
engine, so it updates with every deploy and never needs a new APK for app changes. `public/.well-known/assetlinks.json`
tells Android the app belongs to the site (no browser bar).

To rebuild the APK, with Android Studio installed (its bundled Java and the Android SDK are enough):

```bash
cd android
export JAVA_HOME="C:/Program Files/Android/Android Studio/jbr"   # Android Studio's bundled Java
./gradlew assembleRelease                                         # shrunk build, about 1.8 MB
# sign it (here with the computer's Android debug key) and publish it with the site
zipalign -f -p 4 app/build/outputs/apk/release/app-release-unsigned.apk aligned.apk
apksigner sign --ks ~/.android/debug.keystore --ks-key-alias androiddebugkey \
  --ks-pass pass:android --key-pass pass:android --out ../public/downloads/stackora.apk aligned.apk
```

`zipalign` and `apksigner` are in the SDK's `build-tools` folder. The first build downloads Gradle and Android's
libraries (about 300 MB); later builds take a minute.

The published APK is signed with this computer's Android **debug** key, which is fine for sharing the file. Its
fingerprint is the one in `assetlinks.json`, so a build signed with a different key opens with a browser bar until you
add that key's fingerprint there. For the Play Store, create your own release key with `keytool`, build with
`./gradlew bundleRelease`, and add the key's SHA-256 fingerprint to `assetlinks.json`. If the site moves to another
address, change `host` in `android/twa-manifest.json` and `android/app/build.gradle`, then rebuild.

## Offline table (no internet)

No signal at the venue? On the home screen, tap **Play offline on this device** while you still have internet. It saves
about 5 MB, once. From then on one phone or tablet runs the whole table with no network at all:

- The same game engine (the SQL in `supabase/`) runs inside the browser in [PGlite](https://pglite.dev), which is
  Postgres compiled to WebAssembly. Offline and online games follow exactly the same rules.
- Games are saved on the device, so closing the app or a flat battery loses nothing.
- The host adds everyone by name. The screen shows whose turn it is ("Ann to act · pass them the device").
- Everything else works the same: blinds, side pots, undo, rebuys, settle-up, tournaments, export. Joining by code and
  approvals are hidden, since there's nobody else to connect.
- **Back to online play** switches the device back. Online players never download the offline engine (the main app
  grew by 10 KB).

Everyone on their own phone without internet is possible too, with a laptop: run `npm run dev:local` on any Wi-Fi (a
router, or a phone hotspot with mobile data off), and phones open the address it prints.

## How a hand works

1. **Blinds and antes** are posted automatically (and a straddle, if the table uses one). The dealer button moves each
   hand. Heads-up follows the real rules: the dealer posts the small blind, acts first before the flop and last after it.
2. **Betting** goes around the table in turn. A raise is "raise **to**" a total. The minimum raise is the current bet
   plus the size of the last raise. Short stacks go all-in automatically. An all-in that is less than a full raise
   doesn't reopen the betting: players who already acted can only call or fold.
3. **Approval:** a player's bet or raise waits for the host. Checks, calls and folds apply at once (so do the host's
   own actions). Rejecting sends a bet back. The host can switch approvals off, or approve only big bets.
4. When a betting round is over the host taps **Deal the flop** (then turn, river). If everyone left is all-in, the host
   can go straight to the showdown.
5. At **showdown** the host taps the winner of each pot. All-ins create side pots automatically, and a bet nobody
   matched is returned. Odd chips in a split go to the winner closest to the left of the dealer.
6. If everyone else folds, the last player takes the pot immediately.

The host decides who wins: the app never judges cards. Every chip that comes onto the table (buy-ins, rebuys, host
adjustments) is recorded in a ledger, and the chips on the table always match it.

## Run it

You need Node 18 or newer.

```bash
npm install
```

### Try it with no setup (local server)

```bash
npm run dev:local
```

This starts the game server (the exact SQL engine Supabase runs, in-process) and the app together. Open
http://localhost:8080. Phones on the same Wi-Fi can play too: open the address it prints. State lives in memory, so it
resets when you stop it. Good for development and for a home game with one laptop.

### Play from anywhere (Supabase)

1. Create a project at [supabase.com](https://supabase.com) (the free plan is plenty).
2. In **SQL Editor**, run these files in order: [`supabase/setup.sql`](supabase/setup.sql),
   [`supabase/002_game_engine.sql`](supabase/002_game_engine.sql), then
   [`supabase/003_game_night.sql`](supabase/003_game_night.sql). All are safe to run again (always in this order).
3. Copy `.env.example` to `.env` and fill in the project URL and the **publishable** (anon) key (Project Settings, API).
4. `npm run dev` for development, or `npm run build` and host the `dist` folder anywhere.

**Upgrading?** From the very first version: run `002_game_engine.sql` and `003_game_night.sql`, and deploy this app at
the same time (the new SQL closes direct access to the tables, which the first version used). From the version with
only `002`: run `003_game_night.sql` before deploying. It keeps existing games and the previous app keeps working.

Realtime updates use Supabase's Realtime broadcast. If it is ever unavailable the app still works: it refreshes every
few seconds and whenever the phone wakes up.

### Deploy

`npm run build` creates a static site in `dist`. Host it anywhere (Vercel, Netlify, Cloudflare Pages, GitHub Pages) and
set the same two variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) in the host's settings, because `.env` is not
uploaded. The app has client-side routes (`/lobby`, `/game`, `/display`, `/club`), so the host must serve `index.html`
for unknown paths. [`vercel.json`](vercel.json) does that for Vercel, and also sets the headers the installable app
needs (the service worker is never cached, the APK downloads as an Android app).

Use the **publishable** (anon) key in the app. Never put the `service_role` or secret key in it.

### Housekeeping

`003_game_night.sql` schedules a nightly cleanup with `pg_cron` (available on Supabase) that deletes tables nobody has
touched for a week. Results saved to clubs are kept. To run it yourself:

```sql
select public.purge_stale_rooms(7);
```

Errors from players' phones (crashes, unexpected failures) are saved for 30 days. To read them:

```sql
select at, message, url, agent from client_errors order by at desc limit 50;
```

## Security model

- The browser can only call the game functions. The tables themselves are not readable or writable with the public key.
- Joining a table gives your phone a private token. Every action is checked against it on the server, so nobody can act
  for another player, approve their own action, or award a pot. Only the host's (or a co-host's) token can do host
  things.
- Room codes are 6 digits. For more privacy, give the table a PIN and let players in yourself. Tokens live in the
  browser's local storage; clearing it forgets your seat (the host can remove the old seat and you rejoin).
- Taps are safe to repeat: every action carries a request id, so a retry after a dropped connection is never applied
  twice.
- The service worker only keeps the app's own files and fonts. Game data always comes from the server.
- At an offline table, all seats (and their tokens) live on that one device, by design.

## Tests

```bash
npm test          # 173 tests, about 10 seconds
npm run lint
npx tsc -p tsconfig.app.json --noEmit
```

- **The SQL engine** runs inside real Postgres (PGlite): lobby rules, blinds, turn order, min raises, approvals,
  all-ins, side pots, split pots, leaving mid-hand, undo, the all-in rule, rebuys, clocks, antes, straddles, bomb pots,
  run it twice, tournaments, clubs, private tables, and **randomised games that check chips are never created or lost
  and always match the ledger**.
- **The whole app** is rendered against that same engine and a hand is played by clicking: create, join, bet, approve,
  deal streets, showdown, award, next hand.
- **The offline table**: the app's on-device backend installs the engine and plays a full hand.
- Helpers (settle-up, money, tournament levels, CSV export, spoken announcements, wording, bet maths, every error
  message), install steps per device, the app manifest and the service worker have unit tests.

Before each release the app was also played in real Chrome with simulated phones against the live database (a full
hand, edge cases, every feature), on iPhone, iPad and Android sizes, and offline on a tablet with the network off.

## Project structure

```text
supabase/
  setup.sql              base tables
  002_game_engine.sql    the game: rules, permissions, side pots (PL/pgSQL)
  003_game_night.sql     undo, ledger, rebuys, clocks, tournaments, clubs, private tables, cleanup
scripts/
  dev-backend.mjs        local game server (same SQL, in-process)
  dev-local.mjs          starts that server plus Vite together
  lib/engine-db.mjs      loads the SQL into PGlite (tests and the local server)
src/
  lib/backend.ts         one small interface: Supabase, the local server, or the offline table
  lib/localBackend.ts    the offline table: the SQL engine in the browser, saved on the device
  lib/offline.ts         offline mode and the seats kept on the device
  lib/install.ts         install prompt and per-device steps
  lib/settle.ts          money and settle-up (fewest payments)
  lib/levels.ts          tournament blind levels
  lib/exportHistory.ts   the night as CSV
  lib/tableRules.ts      wording and bet maths
  lib/session.ts         remembers this phone's seat
  services/gameService.ts typed calls to the game functions
  hooks/useTable.ts      keeps the table fresh (realtime, polling, wake-up refresh, timers)
  hooks/useAlerts.ts     turn chime, vibration, keep-awake, countdowns
  hooks/useAnnouncements.ts  says new moves out loud (lib/announce.ts turns log lines into speech)
  state/                 table context shared by the screens
  pages/                 Index, Lobby, Game, Display (table screen), Club (leaderboard)
  components/stackora/   player cards, pot, bet controls, host panel, settings, showdown, settle-up, menus
  test/                  engine, app, offline and unit tests
public/
  manifest.webmanifest   makes the site installable
  sw.js                  service worker (app files only; game data never cached)
  icons/                 app icons; favicon.ico
  downloads/stackora.apk the Android app
  .well-known/assetlinks.json  lets Android trust the app
android/                 the Android app (Trusted Web Activity)
```

## Limitations and ideas

- No accounts: a club is shared by its code, and players are matched by name across games.
- The host decides who wins each pot (by design: the cards are real).
- An offline table runs on one device (phones can't reach each other without a network), and its games and clubs stay
  on that device.
- Ideas: hand-by-hand replays, push notifications when the app is closed, more tournament formats (bounties, add-ons).
