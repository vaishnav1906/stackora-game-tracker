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
- A live table: pot, blinds, dealer button, whose turn it is, everyone's chips and bets
- Fold, check, call, or raise with a slider, chip shortcuts and Min / ½ Pot / Pot / All In
- A log of every action, and standings with each player's profit or loss

**Host**
- Sets the buy-in and blinds, then starts the game
- Approves or rejects each player's action (or switches on auto-approve for a relaxed game)
- Moves the table along: deal the flop / turn / river, go to showdown, deal the next hand
- Picks the winner or winners of each pot (split pots and side pots are handled)
- Acts for a player whose phone died, tops up or reduces stacks between hands, removes players, ends the game

## How a hand works

1. **Blinds** are posted automatically. The dealer button moves each hand. Heads-up follows the real rules (the dealer
   posts the small blind, acts first before the flop and last after it).
2. **Betting** goes around the table in turn. A raise is "raise **to**" a total. The minimum raise is the current bet
   plus the size of the last raise. Short stacks go all-in automatically.
3. **Approval**: a player's action waits for the host (the host's own actions apply at once). Reject sends it back.
4. When a betting round is over the host taps **Deal the flop** (then turn, river). If everyone left is all-in, the host
   can go straight to the showdown.
5. At **showdown** the host taps the winner of each pot. All-ins create side pots automatically, and a bet nobody
   matched is returned. Odd chips in a split go to the winner closest to the left of the dealer.
6. If everyone else folds, the last player takes the pot immediately.

Rules that are simplified on purpose: any raise, even a short all-in one, lets everyone with chips act again; the host
decides who wins (the app never judges cards).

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
2. In **SQL Editor**, run these two files in order: [`supabase/setup.sql`](supabase/setup.sql), then
   [`supabase/002_game_engine.sql`](supabase/002_game_engine.sql). Both are safe to run again.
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

Tables are never deleted automatically. To clear tables nobody has touched for a week, run this in the Supabase SQL
editor (or schedule it with `pg_cron`):

```sql
select public.purge_stale_rooms(7);
```

## Security model

- The browser can only call the game functions. The tables themselves are not readable or writable with the public key.
- Joining a table gives your phone a private token. Every action is checked against it on the server, so nobody can act
  for another player, approve their own action, or award a pot. Only the host's token can do host things.
- Room codes are 6 digits, so treat a table as "friends with the code can join", not as a locked vault. Tokens live in
  the browser's local storage; clearing it forgets your seat (the host can remove the old seat and you rejoin).

## Tests

```bash
npm test          # everything below, about 7 seconds
npm run lint
npx tsc -p tsconfig.app.json --noEmit
```

- **The SQL engine** runs inside real Postgres (PGlite, WebAssembly): lobby rules, blinds, turn order, min raises,
  approval queue, all-ins, side pots, split pots, leaving mid-hand, and **randomised games that check chips are never
  created or lost**.
- **The whole app** is rendered against that same engine and a hand is played by clicking: create, join, bet, approve,
  deal streets, showdown, award, next hand.
- Helpers (wording, bet maths, error messages for every error the database can raise) and storage have unit tests.

## Project structure

```text
supabase/
  setup.sql              base tables
  002_game_engine.sql    the game: rules, permissions, side pots (PL/pgSQL)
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
  pages/                 Index (create / join / resume), Lobby, Game
  components/stackora/   player cards, pot, bet controls, host panel, showdown, table menu
  test/                  engine, app and unit tests
```

## Limitations and ideas

- One hand log per table, no long-term history or stats yet.
- Tournament blind levels (blinds that rise on a timer) are not built; the host can change blinds between hands.
- No accounts: a table lives as long as the room exists. Old rooms are not cleaned up automatically.
- Ideas: hand history and stats, rebuy requests from players, spectators, blind timer, sound and haptics for your turn.
