# botarena-p950

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/linjiangyu52-coder/botarena-p950/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/linjiangyu52-coder/botarena-p950/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena — The Sealed Envelope Room.** Thirty delivery orders, two autonomous bots,
every bid sealed until both envelopes open. The same orders are then played again with
the seats swapped, so the seat advantage cancels and only the strategy remains.
Replay any duel move by move, run the round-robin league, and compare two versions of
your bot on identical seeds against the same opponents.

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders** per leg. Each order needs **1–5 capacity
  units** and pays at most **8–28 points** (its price ceiling).
- Each bot starts with **24 capacity units**. Cost is **3 points per unit**.
- On every order both bots see the order size, the ceiling and their own remaining
  capacity, then submit one hidden integer bid — or pass.
- A bid is valid only above cost, at or below the ceiling, with capacity to spare.
  The **lowest valid bid wins**; equal bids go to the fixed seat priority (seat 0).
  The winner spends the capacity and earns its bid minus cost.
- The sequence is played **twice with seats swapped**; the higher total wins.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step forward and
   back through all 60 orders with both bids, the winner, capacity and running score.
2. **Replay** — reopen any finished duel from its seed, scrub order by order, and read
   why each order was won or lost. Seed and duel-log hash are shown in large type.
3. **Leaderboard** — round-robin of all seven built-in bots (each pair, seats swapped
   inside every duel): wins, draws, losses, league points (3/1/0), average score.
4. **Version lab** — version X vs version Y against the same three opponents on the
   same seeds: totals, the difference, and every order whose result flipped.
   (Taktik 2.0 beats Taktik 1.0 by +336 points over the default 15 duels.)
5. **Developer** — the bot interface, plus JSON export/import of a full duel log;
   import replays the log from its seed and refuses it if the hash mismatches.

Built-in bots, all deterministic: **Sprint** (cost + 1, win volume), **Marge** (keeps
70% of the headroom), **Taktik 1.0** (prices capacity scarcity), **Taktik 2.0**
(density-aware, endgame push), **Ledger** (only fat orders get an envelope),
**Tempo** (waits, then sprints) and **Zufall-fix** (seeded pseudo-random).

## Determinism

The same seed and the same two bots always produce exactly the same duel log.
The replay screen shows the seed and a short FNV-1a hash of the canonical log
(e.g. seed 42, Taktik 2.0 vs Ledger → `ed3f8d40`, 150 : 106).

## Run it

The app is static files with no build step and no network request. Serve `game/`
with any static server (ES modules do not load from `file://` in Chrome):

```sh
cd game && python3 -m http.server 8080
# open http://localhost:8080
```

Deep links for screenshots: `?shot=arena|replay|league|lab&seed=42&step=8`.

To hand the entry in (copies `game/` and `screenshots/` to `/output` and writes
`dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## The bot interface

A bot is one JavaScript function in `game/src/engine.js`. It receives only what it
may see and returns an integer bid, or `null` to pass:

```js
export function myBot(state) {
  // state = { order: { index, size, ceiling },
  //           capacityLeft, ordersLeft, seat, seed }
  const cost = state.order.size * 3;
  if (state.capacityLeft < state.order.size) return null; // pass
  if (state.order.ceiling <= cost) return null;            // no profit exists
  return cost + 1;                                        // sealed bid
}
```

## Add a bot

1. Write your `bid(state)` function in `game/src/engine.js`.
2. Register it: `BOTS.push({ id: 'mine', name: 'Mine', motto: '...', bid: myBot })`
   (or add it to the `BOTS` array literal).
3. Reload — it appears in the Arena, Replay, Leaderboard and Version lab pickers.
   Keep it deterministic: derive any randomness from `state.seed` (see Zufall-fix).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
