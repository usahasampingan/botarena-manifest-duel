# MANIFEST DUEL — sealed bids, empty trucks

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/usahasampingan/botarena-manifest-duel/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/usahasampingan/botarena-manifest-duel/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

**BotArena**: a replayable duel arena for autonomous bots. **8 deterministic bots**
fight **30 delivery orders** on **24 capacity** each — sealed bids, lowest valid
bid wins, and every duel replays from its seed to the identical log hash.

## Open it

No build step, no network. Either open `game/index.html` in desktop Chrome, or
serve the folder:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

Screenshot states: `?shot=1` live duel · `?shot=2` replay · `?shot=3`
leaderboard · `?shot=4` version diff (fixed seed `HARBOR-7`).

## The discipline (exact rules)

- A duel has exactly **30 orders**. Each order needs **1–5 capacity units** and
  pays at most a **ceiling of 8–28** points (drawn from the seed, scaled with
  order size, always above cost so every order is biddable).
- Each bot starts with **24 capacity**. Cost is **3 points per capacity unit**.
- Per order, both bots see the size, the ceiling and their own remaining
  capacity, then submit one hidden integer bid — or pass.
- A bid is valid only if it is an integer **above cost**, **at most the
  ceiling**, and the bot has **enough capacity** left.
- The **lowest valid bid wins**; equal bids go to the fixed **seat priority**.
- The winner spends the capacity and earns **bid − cost**.
- The same 30 orders are played again with **seats swapped**. Higher combined
  total wins the duel; equal totals are a draw.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play / pause / step forward and
   back through all 60 orders (both halves), bids revealed, capacity bars,
   running score, seed + log hash always visible.
2. **Replay** — reopen any duel from its seed, scrub order by order, and read
   *why* each order was won or lost (undercut by how much, tie → seat
   priority, refused bid, pass).
3. **Leaderboard** — round-robin of all 8 bots: every pair, both seat orders,
   10 seeds = **560 full duels**, W/D/L, league points (3 win · 1 draw),
   average score.
4. **Version diff** — Taktik v1 vs v2 against the same 3 opponents on the same
   seeds: score difference plus every order whose outcome changed
   (821 of 1,800 orders, v2 +215 at the shipped tuning).
5. **Developer** — the bot interface documented in the UI, an example bot, and
   JSON export/import of a full duel log. Import replays the duel from its
   seed and refuses the log if the hash does not match.

## Built-in bots

| Bot | Character |
|---|---|
| Sprint | cheapest truck on the dock — wins volume early |
| Marge | asks 35% of the headroom — margin over volume |
| Taktik v1 | fixed capacity thresholds (baseline version) |
| Taktik v2 | scarcity pricing + endgame capacity dump |
| Zufall-fix | seeded pseudo-random — same seed, same rolls |
| Sniper | passes until a big order or fat ceiling appears |
| Accountant | never below 1.5 profit per capacity unit |
| Gambler | ceiling-hunter — feasts on abandoned orders |

## Bot interface

A bot is a JavaScript function that receives only its own visible state and
returns an integer bid or `null` to pass:

```js
export function createMyBot(seedText) {
  return (state) => {
    // state = { orderIndex, ordersLeft, orderSize, ceiling, cost,
    //           capacityLeft, myScore, hasSeatPriority }
    if (state.capacityLeft < state.orderSize) return null; // pass
    const headroom = state.ceiling - state.cost;
    if (headroom < 2) return null;                          // too thin
    return state.cost + Math.max(1, Math.floor(headroom / 3));
  };
}
```

**Add your bot**: put the factory in `game/src/deterministic_bots.js` and
register it in `BUILT_IN_BOTS`:
`{ id: "my-bot", name: "My Bot", tagline: "...", create: createMyBot }`.
It immediately appears in the arena, replay and round-robin. Stay
deterministic: derive any randomness from `seedText` (see `createSeededPrng`
in `game/src/duel_log_hash.js`), never `Math.random` or the clock.

## Determinism

Orders come from the seed only; bots are rebuilt per half from the seed; the
log hash is FNV-1a over a canonical text form of the duel. Same seed + same
bots ⇒ byte-identical log ⇒ identical hash (shown on arena and replay, e.g.
Taktik v2 vs Gambler on `HARBOR-7` → `#89ba49e1`). Exported JSON logs carry
the hash, and import verifies it by replay.

## Layout

```
game/index.html                     the page (no build step)
game/style.css                      night-harbour theme
game/src/sealed_bid_duel_engine.js  exact rules: orders, validation, seat swap
game/src/deterministic_bots.js      the 8 built-in bots + registry
game/src/replay_why_lost.js         per-order why-won/lost explanations
game/src/round_robin_leaderboard.js 560-duel league
game/src/version_comparison_diff.js Taktik v1 vs v2 order-level diff
game/src/developer_bot_sdk.js       interface doc + JSON log export/import
game/src/duel_log_hash.js           seeded PRNG + FNV-1a log hash
game/src/arena_ui.js                the five screens
main.ts                             hand-in: game/ + screenshots/ + dossier.json
scripts/verify.mjs                  82 rule/determinism/league/diff/mirror-match tests
```

Verify locally: `node scripts/verify.mjs` · Hand in: `MAKEFUN_OUTPUT_DIR=out node main.ts`

## License

MIT — see `LICENSE`. (`vendor/makefun-game.ts` is the make.fun kit library,
copied unmodified as the kit requires.)
