# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/navin3756/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/navin3756/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Pre-Token Radar ranks the DefiLlama protocols that record no token and are not a product of a live one (206 in the sealed snapshot: the whole 40-protocol watchlist plus 166 below or beside it; 136 wrapped, bridged, staked and exchange products are listed apart, never ranked) by an implied token value priced from the snapshot's own live tokens: category market-cap/TVL comparables, 7-day momentum, how long the protocol has run with no token, a structure discount for wrapped, bridged and exchange products, and chain breadth. Every row carries a six-step farm plan with its cost and time, and a static, offline dashboard shows the board, a detail view with the value waterfall, filters, the live-token comparables and the model.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json && open out/dashboard/index.html
```

- `lib/model.ts`: the value model (comps, momentum, runway, structure, breadth).
- `lib/plans.ts`: farm plans per category playbook, with gas costs from the cheapest listed chain.
- `lib/board.ts`: board assembly and the gate's checks, run before anything is written.
- `dashboard/`: the page (no framework, no network). `tools/shoot.sh` retakes the screenshots.

---

<sub>Entered on [make.fun](https://make.fun/?ref=fg7832r0&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
