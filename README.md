# Stackora

**A chip and pot tracker for live Texas Hold'em.** Everyone plays with real cards at a real table. Stackora keeps the
stacks, the blinds, whose turn it is and the pot, on every phone, in real time.

No cards are dealt by the app. A host moderates (like a dealer), players tap fold / check / call / raise from their own
phone, and the app does the arithmetic: blinds, minimum raises, side pots, split pots.

<p align="center">
  <img src="docs/screens/table.png" alt="The table: pot, players, dealer and blind badges, and the host's approval badge" width="230">
  <img src="docs/screens/your-turn.png" alt="Your turn: bet slider, chip shortcuts, fold, call and raise" width="230">
  <img src="docs/screens/side-pots.png" alt="Showdown with a main pot, a side pot and a returned bet" width="230">
</p>

**Live:** https://stackora-ruddy.vercel.app (hosted on Vercel, backed by Supabase)

## What it does

**Players**
- Create a table or join with a 6-digit code (your seat is remembered, so a reload or a locked phone doesn't drop you)
- A live table: pot, blinds, antes, dealer button, whose turn it is, everyone's chips and bets
- Fold, check, call, or raise with a slider, chip shortcuts and Min / ½ Pot / Pot / All In
- A chime and a vibration on your turn, a shot clock with a time bank, and the screen stays on
- Ask for a rebuy or a top-up; see "if we stopped now" and who would pay whom
- A log of every action, standings, and the whole night as a spreadsheet (CSV) or a printout

**Host** (and co-hosts)
- Cash game or tournament; buy-in chips and what a buy-in costs in money; blinds, ante, straddle
- Approves players' bets and raises (all of them, only big ones, or automatically after a few seconds); checks,
  calls and folds never wait
- Moves the table along: deal the flop / turn / river, showdown, next hand, bomb pots, run it twice
- **Undo** the last action or a pot awarded to the wrong player
- Picks the winner or winners of each pot (split pots and side pots are handled)
- Acts for a player whose phone died, approves rebuys, adjusts stacks, removes players
- Hands the host role to someone else, or names co-hosts who can run the table too
- Private tables: a PIN, and letting each new player in
- Tournaments: blind levels with breaks (built in one tap), pause or skip, knock-outs, places and payouts

**After the game**
- Results in money, and the fewest payments that settle everyone ("Bob pays Host ₹24")
- Clubs: link a game to your group's club for a leaderboard across game nights (wins, profit, biggest pot)
- A table display for a tablet or TV in the middle of the table (`/display`)

## Install it on phones and tablets

Stackora is an installable web app: it opens full screen from the home screen, starts instantly, and updates itself.
Tap **Install the app** on the home screen of the site for the steps on your device.

- **iPhone and iPad:** in Safari, tap Share, then **Add to Home Screen**. An iPad in the middle of the table makes a
  great **Table display** (`/display`).
- **Android:** in Chrome, open the menu and tap **Install app**. Or download the APK from the same dialog
  (`/downloads/stackora.apk`) and open it; Android asks once to allow installs from your browser.

The Android app lives in [`android/`](android): a Trusted Web Activity that opens the live site full screen (so it
updates with every deploy). `public/.well-known/assetlinks.json` lets Android trust it. To rebuild the APK, with
Android Studio installed:

```bash
cd android
# JAVA_HOME = Android Studio's bundled Java (e.g. "C:/Program Files/Android/Android Studio/jbr")
./gradlew assembleDebug        # -> app/build/outputs/apk/debug/app-debug.apk
```

The APK is signed with this computer's Android debug key. For the Play Store, create your own release key
(`keytool -genkey ...`), build with `./gradlew assembleRelease` or `bundleRelease`, and add that key's SHA-256
fingerprint to `assetlinks.json`. If the site moves to another address, change `host` in `android/twa-manifest.json`
and `android/app/build.gradle` and rebuild.

## Offline table (no internet)

No signal at the venue? On the home screen, tap **Play offline on this device** while you still have internet
(it saves about 5 MB once). From then on one phone or tablet runs the whole table with no network at all: the same
game engine (the SQL in `supabase/`) runs inside the browser in [PGlite](https://pglite.dev) (Postgres compiled to
WebAssembly), and games are saved on the device, so closing the app loses nothing. The host adds everyone by name,
then the device shows whose turn it is: pass it to them. Everything else works the same (blinds, side pots, undo,
rebuys, settle-up, tournaments, export). **Back to online play** switches the device back.

Everyone on their own phone without internet is possible too, with a laptop: `npm run dev:local` on any Wi-Fi (a
router or a phone hotspot with mobile data off), and phones open the address it prints.

## How a hand works

1. **Blinds and antes** are posted automatically (and a straddle, if the table uses one). The dealer button moves each hand. Heads-up follows the real rules (the dealer
   posts the small blind, acts first before the flop and last after it).
2. **Betting** goes around the table in turn. A raise is "raise **to**" a total. The minimum raise is the current bet
   plus the size of the last raise. Short stacks go all-in automatically. An all-in that is less than a full raise
   doesn't reopen the betting: players who already acted can only call or fold.
3. **Approval**: a player's bet or raise waits for the host; checks, calls and folds apply at once (so do the host's
   own actions). Reject sends a bet back. The host can switch approvals off, or approve only big bets.
4. When a betting round is over the host taps **Deal the flop** (then turn, river). If everyone left is all-in, the host
   can go straight to the showdown.
5. At **showdown** the host taps the winner of each pot. All-ins create side pots automatically, and a bet nobody
   matched is returned. Odd chips in a split go to the winner closest to the left of the dealer.
6. If everyone else folds, the last player takes the pot immediately.

The host decides who wins: the app never judges cards. Every chip that comes onto the table (buy-ins, rebuys,
host adjustments) is recorded in a ledger, and the chips on the table always match it.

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
resets when you stop it. Perfect for development and for a home game with one laptop.

### Play from anywhere (Supabase)

1. Create a project at [supabase.com](https://supabase.com) (the free plan is plenty).
2. In **SQL Editor**, run these files in order: [`supabase/setup.sql`](supabase/setup.sql),
   [`supabase/002_game_engine.sql`](supabase/002_game_engine.sql), then
   [`supabase/003_game_night.sql`](supabase/003_game_night.sql). All are safe to run again (always run them in this order).
3. Copy `.env.example` to `.env` and fill in the project URL and anon key (Project Settings, API).
4. `npm run dev` for development, or `npm run build` and host the `dist` folder anywhere.

**Upgrading from the earlier version of Stackora?** Run `002_game_engine.sql` and deploy this version of the app
together. The new SQL closes direct access to the tables, so the old app (which wrote to them directly) stops working.
Existing rooms are kept but reset to an empty lobby.

Realtime updates use Supabase's Realtime broadcast. If it is ever unavailable the app still works: it refreshes every
few seconds and whenever the phone wakes up.

### Deploy

`npm run build` creates a static site in `dist`. Host it anywhere (Vercel, Netlify, Cloudflare Pages, GitHub Pages) and
set the same two variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) in the host's settings, because `.env` is
not uploaded. The app has client-side routes (`/lobby`, `/game`), so the host must serve `index.html` for unknown
paths; `vercel.json` already does that for Vercel.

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
  for another player, approve their own action, or award a pot. Only the host's token can do host things.
- Room codes are 6 digits. For more privacy, give the table a PIN and let players in yourself. Tokens live in the
  browser's local storage; clearing it forgets your seat (the host can remove the old seat and you rejoin).
- Taps are safe to repeat: every action carries a request id, so a retry after a dropped connection is never applied
  twice.

## Tests

```bash
npm test          # everything below, about 15 seconds
npm run lint
npx tsc -p tsconfig.app.json --noEmit
```

- **The SQL engine** runs inside real Postgres (PGlite, WebAssembly): lobby rules, blinds, turn order, min raises,
  approval queue, all-ins, side pots, split pots, leaving mid-hand, undo, the all-in rule, rebuys, clocks, antes,
  straddles, bomb pots, run it twice, tournaments, clubs, private tables, and **randomised games that check chips are
  never created or lost and always match the ledger**.
- **The whole app** is rendered against that same engine and a hand is played by clicking: create, join, bet, approve,
  deal streets, showdown, award, next hand.
- Helpers (wording, bet maths, error messages for every error the database can raise) and storage have unit tests.

## Project structure

```text
supabase/
  setup.sql              base tables
  002_game_engine.sql    the game: rules, permissions, side pots (PL/pgSQL)
  003_game_night.sql     undo, ledger, rebuys, clocks, tournaments, clubs, private tables
scripts/
  dev-backend.mjs        local game server (same SQL, in-process)
  dev-local.mjs          starts that server plus Vite together
  lib/engine-db.mjs      loads the SQL into PGlite (used by tests and the local server)
src/
  lib/backend.ts         Supabase or local-server connection (one small interface)
  lib/session.ts         remembers this phone's seat
  lib/tableRules.ts      wording and bet maths (pure functions)
  services/gameService.ts typed calls to the game functions
  hooks/useTable.ts      keeps the table fresh (realtime + polling + wake-up refresh)
  state/                 table context shared by the screens
  lib/settle.ts          money and settle-up (fewest payments)
  lib/levels.ts          tournament blind levels
  pages/                 Index, Lobby, Game, Display (table screen), Club (leaderboard)
  components/stackora/   player cards, pot, bet controls, host panel, showdown, table menu
  test/                  engine, app and unit tests
```

## Limitations and ideas

- No accounts: a club is shared by its code, and players are matched by name across games.
- The host decides who wins each pot (by design: the cards are real).
- Ideas: hand-by-hand replays, push notifications when the app is closed, more tournament formats (bounties, add-ons).
