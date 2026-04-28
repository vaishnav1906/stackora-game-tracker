# Stackora

Stackora is a polished Texas Hold'em companion built for in-person games. It focuses on tracking chips, bets, player state, and the pot without introducing digital cards or changing the flow of a live table.

The current version is a frontend-first multiplayer demo with a premium mobile-first interface, mock table state, and host moderation controls designed to simulate a real game management experience.

## Overview

Stackora helps a poker table stay organized by giving players and the host a shared interface for:

- Creating or joining a game room
- Viewing the current table, blinds, round, and total pot
- Submitting fold, call, and raise actions
- Adjusting bet sizes with chips, shortcuts, and a slider
- Reviewing player chip stacks and status at a glance
- Approving pending player actions from a dedicated host control panel
- Ending rounds and awarding the pot to a winner

The product is intentionally scoped around live play support rather than full online poker gameplay.

## Key Features

### Player Experience

- Clean landing page with room creation and room-code join flow
- Dedicated lobby screen that displays the room code and player list
- Adaptive game table layout for portrait and landscape orientations
- Sticky mobile action dock for quick betting decisions
- Animated bet amount display and premium visual feedback
- Clear action states for active turn, folded players, all-in players, and host-approved waiting states

### Host Experience

- Floating host trigger available from the game screen
- Pending action queue for fold, call, and raise requests
- Approve or reject controls for each player submission
- Manual chip adjustment controls for every player
- Round reset control
- Pot award flow for remaining active players

### Product and UI Notes

- Mobile-first layout with responsive behavior for larger screens
- Custom visual style built around poker-table textures, glass surfaces, and gold-accent controls
- Toast notifications for action feedback
- Reusable UI primitives based on Radix and shadcn-style components

## Screens and Flow

### 1. Home

The `/` route introduces the product, lets a user create a game immediately, or enter a room code to join an existing table.

### 2. Lobby

The `/lobby` route shows the active room code, the connected player list, and a start-game action. In the current demo, the start action is always visible.

### 3. Game Table

The `/game` route displays the active round, blinds, pot, players, betting controls, and host tools. Players submit actions that move into a pending queue until the host approves or rejects them.

## Tech Stack

- React 18
- TypeScript
- Vite 5
- React Router
- Tailwind CSS
- Radix UI primitives
- TanStack Query
- Vitest
- Testing Library
- Lucide React

## Architecture Summary

The app is currently implemented as a client-side demo with a single local source of truth.

- `src/state/GameProvider.tsx` owns the in-memory game state and mutation actions
- `src/state/game.ts` defines the shared data model and context contract
- `src/pages` contains route-level screens for home, lobby, game, and not-found handling
- `src/components/stackora` contains product-specific UI such as the host panel, pot display, player cards, and betting controls
- `src/components/ui` contains reusable UI building blocks

### State Model

The game state includes:

- Room code
- Pot total
- Round number
- Blind values
- Call amount
- Player list
- Pending action queue
- Pot animation key

### Interaction Model

Player actions are submitted into a pending queue first. The host panel is responsible for resolving those actions. Approved actions update chips, bets, and the pot; rejected actions are removed from the queue without changing table state.

## Local Development

### Prerequisites

- Node.js 18 or newer
- npm

### Install

```bash
npm install
```

### Start the Development Server

```bash
npm run dev
```

By default, Vite serves the app on `http://localhost:8080`.

### Build for Production

```bash
npm run build
```

### Preview the Production Build

```bash
npm run preview
```

## Available Scripts

- `npm run dev` starts the local Vite development server
- `npm run build` creates a production build
- `npm run build:dev` builds using development mode
- `npm run preview` serves the built app locally
- `npm run lint` runs ESLint across the project
- `npm run test` runs the Vitest suite once
- `npm run test:watch` runs Vitest in watch mode

## Project Structure

```text
stackora-game-tracker/
├── public/
├── src/
│   ├── components/
│   │   ├── stackora/
│   │   └── ui/
│   ├── hooks/
│   ├── lib/
│   ├── pages/
│   ├── state/
│   ├── test/
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── index.html
├── package.json
├── tailwind.config.ts
├── vite.config.ts
└── vitest.config.ts
```

## Testing

Vitest and Testing Library are configured, and the project includes a baseline example test. The current automated coverage is minimal, so most of the value today comes from manual interaction testing of the table flow.

Recommended next test additions:

- Game state reducer and action behavior
- Host approval and rejection flows
- Bet clamping and shortcut logic
- Route-level rendering for home, lobby, and game screens
- Orientation-specific UI behavior

## Current Limitations

This repository currently represents a product prototype rather than a complete production multiplayer platform.

- No backend or database integration yet
- No real-time synchronization between multiple devices
- No authentication or role enforcement
- Lobby start behavior is demo-oriented
- Room code entry is not connected to a real session lookup
- Test coverage is still very light

## Roadmap Ideas

- Add realtime multiplayer with a backend such as Supabase or WebSockets
- Persist rooms, players, and hand history
- Enforce host and player roles server-side
- Support blind progression and table settings
- Add reconnect handling for mobile players
- Expand automated tests around state transitions and core gameplay flows

## Design Goals

Stackora is designed to feel premium, focused, and lightweight at the table:

- Fast to read during live play
- Touch-friendly on phones
- Visually distinct from generic admin dashboards
- Structured around live host moderation rather than hidden background automation

## Status

Stackora is currently a frontend prototype with strong UI direction and a clear gameplay-management model. It is a solid foundation for turning the experience into a real multiplayer table companion.
