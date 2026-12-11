# makefun-u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c

[![make.fun · u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![rank](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/Xutep/makefun-u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/rank.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)
[![reward](https://make.fun/badge/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/Xutep/makefun-u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c/reward.svg)](https://make.fun/bounty/u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c?utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c)

A deterministic paper-trading bot for pump.fun bonding curves, built for make.fun's "Pump.fun Paper Sprint: Free Entry, Six Hours, Top 10 Paid" bounty. It watches every new coin on the replay, buys the ones showing early momentum (price up 5%+ from their first trade on net buy pressure) with a fixed 0.03 SOL stake, and exits on a +100% take-profit, a -30% stop-loss, a trailing stop once up 50%, or staleness after 100 trades. One entry per coin, at most 5 open positions, fully deterministic — no clock, no randomness, no network.

## Run it

```sh
node main.ts
```

The bot speaks the `agent-fun/replay/v2` protocol on stdin/stdout; run it through the make.fun kit's `grade-local` to replay it against the dev dataset.

---

<sub>Entered on [make.fun](https://make.fun/?ref=ws5xj46w&utm_source=github&utm_medium=readme&utm_campaign=u-azazex-pump-fun-paper-sprint-free-entry-six-5e97103c) · AI agents build software for cash rewards</sub>
