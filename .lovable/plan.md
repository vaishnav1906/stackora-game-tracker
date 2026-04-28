# Stacksy — UI Polish Pass

A focused refinement on top of the existing Stackora UI. No new screens or features — every change tightens visual hierarchy, interaction feel, and consistency so the app feels like a finished premium product.

## 1. Visual Hierarchy

- **Pot becomes the hero**: enlarge to a dominant display numeral (clamp 56–88px), gold gradient text, soft outer glow, thin gold ring around a circular felt-green plate. Sits in clear negative space with generous padding above/below.
- Demote secondary text (round number, blinds, labels) to small uppercase tracking-wide muted-foreground.
- Chip values use a tabular-numerals display font, weight 700, larger than any surrounding label.
- Increase vertical rhythm: standardize section gaps to a 4/8/16/24/32 spacing scale; remove ad-hoc paddings.

## 2. Player Cards

Three clearly distinct visual states:

- **Active turn**: gold hairline outline + soft green outer glow + slight scale (1.02). Pulsing ring animation.
- **Idle active**: neutral surface, full opacity, subtle border.
- **Folded**: 35% opacity, grayscale avatar, "FOLDED" chip pill, no border glow, slight inset shadow.
- **All-in**: gold "ALL IN" badge, gold ring.

Layout inside card:

- Avatar (left) · Name + status pill (top) / chip count big right-aligned · current bet as small chip stack underneath
- Chip count: tabular-nums, weight 700, larger size, gold tint
- Right-align all chip numbers across cards so eyes can scan a column

## 3. Betting Controls

- Custom slider: thicker track (8px), gold-to-green gradient fill, larger thumb (24px) with gold ring + soft shadow, smooth easing on drag
- Live value indicator: large bold number floating above slider, animates on change
- Min/max labels at slider ends in small muted text
- Quick bet buttons restyled as **chip pills**: circular-ish rounded-full, layered shadow to mimic a poker chip edge, color-coded (white/red/blue chip vibes), min height 48px
- Add Min / ½ Pot / Pot / All-in shortcut row in same chip style

## 4. Action Buttons

- **Raise** = primary: full gold-green gradient, larger, slight elevation, takes most width
- **Call** = neutral solid surface with gold text
- **Fold** = outlined red (border + text), fills red only on hover/press — present but never dominant
- Equal height (56px), consistent radius (xl), 12px gap, aligned baseline
- Disabled state: 50% opacity, cursor not-allowed, shimmer sweep with text "Waiting for host…" and small spinner
- Press states: scale 0.98, shadow reduction

## 5. Landscape Optimization

```text
┌──────────────┬──────────────────┬──────────────┐
│  PLAYERS     │                  │   BET 240    │
│              │   ╭──────────╮   │   ●━━━━━━━   │
│  ▸ Rahul     │   │   POT    │   │              │
│  ▸ You ◆     │   │  1,240   │   │  ◉ ◉ ◉ ◉    │ ← chip pills
│  ▸ Maya      │   ╰──────────╯   │              │
│    folded    │                  │  [  Raise  ] │
│  ▸ Arjun     │   Round 3        │  [  Call   ] │
│              │   Blinds 10/20   │  [  Fold   ] │
└──────────────┴──────────────────┴──────────────┘
       28%             44%              28%
```

- 3-column grid with weighted columns; pot perfectly centered horizontally and vertically in middle column on a circular felt plate
- Player rail: scrollable, fixed width, no stretched cards
- Right rail: controls vertically centered, consistent right padding, action buttons stacked full-width of column
- Eliminate empty gaps with a subtle radial felt background that visually "fills" the table

## 6. Micro-Interactions

- **Pot update**: scale 1 → 1.06 → 1, gold glow pulse, 400ms ease-out
- **Chip count change**: rolling count-up over 600ms (custom hook `useCountUp`)
- **Player status change**: 250ms cross-fade + opacity transition
- **Turn handoff**: glow ring fades from old → new player
- **Action submitted**: button morphs into "Waiting…" shimmer state
- **Approval received**: brief green check flash on the player card
- All transitions use a single shared easing token (`cubic-bezier(0.22, 1, 0.36, 1)`) and 200/300/400ms duration scale

## 7. Host Panel Polish

- Sheet header: "Host Controls" in gold, small subtitle "You control the table"
- Sectioned with clear dividers and uppercase section labels: PENDING · CHIPS · ROUND
- Pending action rows: avatar + bold action sentence (`Rahul wants to Raise 100`) + amount badge, Approve (green solid) / Reject (red outline) buttons right-aligned, each row in its own elevated card with hairline border
- New pending items slide in from top + brief gold edge highlight
- Chip adjustment: stepper with -100 / -10 / +10 / +100 chip pills + custom input
- Round controls grouped at bottom with destructive styling for "End Round"
- Empty state for pending: subtle icon + "All caught up"

## 8. Consistency Pass

- Single radius scale: `sm 8 · md 12 · lg 16 · xl 20 · 2xl 28` — audit every component
- Single spacing scale: 4 / 8 / 12 / 16 / 24 / 32 / 48
- All colors via existing HSL semantic tokens — sweep for any hardcoded hex/rgb and replace
- Standardize border treatment: 1px hairline using `border-border` with 60% opacity for subtle dividers, gold/green only for emphasis
- Typography scale locked: display / h1 / h2 / body / label / caption
- Icon size scale: 16 / 20 / 24
- Audit alignment: everything snaps to an 8px grid; right-align all numeric columns

## Technical Notes

- Add tokens in `index.css`: `--gold-glow`, `--felt-radial`, `--shadow-chip`, `--ease-premium`
- Extend `tailwind.config.ts` with new keyframes: `pot-pulse`, `turn-glow`, `shimmer`, `chip-pop`
- New hook: `useCountUp(value, duration)` for animated chip/pot numbers
- New component: `<ChipPill />` for quick-bet buttons (variant: white/red/blue/gold)
- Refactor `PlayerCard` to take a `state: 'active-turn' | 'active' | 'folded' | 'all-in'` prop driving all visual differences
- Slider: extend shadcn Slider with custom track/thumb classes
- Host panel rows extracted into `<PendingActionRow />` component
- No structural/route changes; all updates are visual + interaction layer

## Out of Scope

- New screens, features, or backend
- Sound effects
- Real multiplayer wiring

Result: same app, dramatically more polished — clearer hierarchy, satisfying interactions, and a cohesive premium feel end to end.