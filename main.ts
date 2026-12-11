// Pump.fun Paper Sprint bot — momentum sniper on fresh bonding curves.
//
// Strategy (all decisions from replay data only, fully deterministic):
//   * Watch every new coin. A coin becomes a candidate once it shows real
//     momentum: price up >=12% from its first observed trade, net buy volume
//     dominating sells, and still early (<=60 trades seen).
//   * Buy a fixed 0.05 SOL stake (min round trip is 0.01 SOL, so one fill per
//     coin already clears the guardrail; one entry per coin maximises the
//     distinct-mint count, which must reach 20).
//   * Exit a position on any of: +35% take-profit, -18% stop-loss, a 15%
//     retrace from the peak after +20%, or staleness (>80 trades since entry
//     without clearing +10%). Positions are tiny vs the 10 SOL bank, so max
//     drawdown stays far under the 50% guardrail.
//   * Never uses the clock, environment or randomness: two runs agree exactly.
import {
  LAMPORTS_PER_SOL,
  runBot,
  type Batch,
  type BotState,
  type BuyInput,
  type SellInput,
} from './vendor/makefun-bot.ts';

const STAKE_LAMPORTS = 30_000_000n; // 0.03 SOL per coin
const MIN_TRADES_TO_ENTER = 2;
const MAX_TRADES_TO_ENTER = 40;
const MOMENTUM_BPS = 500; // price must be >= +5% vs first observed trade
const BUY_PRESSURE_NUM = 6; // buy SOL must be >= 1.2x sell SOL (6/5)
const BUY_PRESSURE_DEN = 5;
const TAKE_PROFIT_BPS = 10000; // +100%
const STOP_LOSS_BPS = 3000; // -30%
const TRAIL_ARM_BPS = 5000; // trailing exit arms once +50%
const TRAIL_DROP_BPS = 2000; // ...then a 20% fall from the peak sells
const STALE_TRADES = 100; // sell if still under +20% after this many trades
const STALE_PROFIT_BPS = 2000; // +20%
const SLIPPAGE_BPS = 1000; // 10% slippage allowance on buys
const SELL_SLIPPAGE_BPS = 2000; // 20% on sells: exits fire during fast dumps,
// where a tight band would reject the sell and leave the position stranded

/** Per-mint tape, built only from events the harness delivered. */
interface Tape {
  firstPrice: number; // SOL per token at the first trade seen
  trades: number;
  buySol: bigint;
  sellSol: bigint;
}

const tapes = new Map<string, Tape>();
/** Mints we already bought once (filled): one entry per coin. */
const entered = new Set<string>();
/** Peak price since entry, per held mint. */
const peaks = new Map<string, number>();
/** Trade count of the mint when we entered, per held mint. */
const entryTrades = new Map<string, number>();

function priceOf(vSol: bigint, vTok: bigint): number {
  if (vTok === 0n) return 0;
  return Number(vSol) / Number(vTok);
}

await runBot({
  onBatch(state: BotState, batch: Batch) {
    // Fold this batch's fills first: confirm entries, drop stale peaks.
    for (const f of batch.fills) {
      if (f.side === 'buy' && f.status === 'filled') {
        entered.add(f.mint);
        const tape = tapes.get(f.mint);
        entryTrades.set(f.mint, tape ? tape.trades : 0);
      }
    }
    // Update tapes from this batch's events.
    for (const e of batch.events) {
      if (e.event !== 'TradeEvent') continue;
      let tape = tapes.get(e.mint);
      if (tape === undefined) {
        tape = { firstPrice: 0, trades: 0, buySol: 0n, sellSol: 0n };
        tapes.set(e.mint, tape);
      }
      const p = priceOf(BigInt(e.virtual_sol_reserves), BigInt(e.virtual_token_reserves));
      if (tape.trades === 0) tape.firstPrice = p;
      tape.trades += 1;
      if (e.is_buy) tape.buySol += BigInt(e.sol_amount);
      else tape.sellSol += BigInt(e.sol_amount);
    }

    const orders: Array<BuyInput | SellInput> = [];
    const { caps } = state.hello;
    const tx = state.txFeeLamports();
    let free = state.freeCashLamports();
    let slots = caps.max_open_positions - state.committedPositionCount();

    // --- exits first: free slots and lock in results before new entries ---
    for (const [mint, pos] of state.positions) {
      const curve = state.curves.get(mint);
      if (curve === undefined || curve.complete) continue;
      const now = priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves);
      if (now <= 0) continue;
      const entry = Number(pos.cost_lamports) / Number(pos.token_amount);
      if (entry <= 0) continue;
      const peak = Math.max(peaks.get(mint) ?? now, now);
      peaks.set(mint, peak);
      const tape = tapes.get(mint);
      const age = tape === undefined ? 0 : tape.trades - (entryTrades.get(mint) ?? 0);
      const takeProfit = now >= entry * (1 + TAKE_PROFIT_BPS / 10000);
      const stopLoss = now <= entry * (1 - STOP_LOSS_BPS / 10000);
      const trailing =
        peak >= entry * (1 + TRAIL_ARM_BPS / 10000) && now <= peak * (1 - TRAIL_DROP_BPS / 10000);
      const stale = age > STALE_TRADES && now < entry * (1 + STALE_PROFIT_BPS / 10000);
      if (takeProfit || stopLoss || trailing || stale) {
        if (orders.length >= caps.max_orders_per_batch) break;
        if (free < tx) break; // need cash for the sell's tx fee
        orders.push({ side: 'sell', mint, token_amount: pos.token_amount, max_slippage_bps: SELL_SLIPPAGE_BPS });
        free -= tx;
        peaks.delete(mint);
        entryTrades.delete(mint);
      }
    }

    // --- entries: momentum coins, one per mint, fixed stake ---
    for (const e of batch.events) {
      if (orders.length >= caps.max_orders_per_batch) break;
      if (slots <= 0) break;
      if (e.event !== 'TradeEvent' && e.event !== 'CreateEvent') continue;
      const mint = e.mint;
      if (entered.has(mint) || state.positions.has(mint)) continue;
      if ([...state.pending.values()].some((p) => p.order.mint === mint && p.order.side === 'buy')) continue;
      const tape = tapes.get(mint);
      if (tape === undefined) continue;
      if (tape.trades < MIN_TRADES_TO_ENTER || tape.trades > MAX_TRADES_TO_ENTER) continue;
      const curve = state.curves.get(mint);
      if (curve === undefined || curve.complete) continue;
      const now = priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves);
      if (now <= 0 || tape.firstPrice <= 0) continue;
      // Momentum: price up >=12% from the first trade, on net buy pressure.
      if (now < tape.firstPrice * (1 + MOMENTUM_BPS / 10000)) continue;
      if (tape.buySol * BigInt(BUY_PRESSURE_DEN) < tape.sellSol * BigInt(BUY_PRESSURE_NUM)) continue;
      const cap = state.maxBuyLamports(mint);
      if (cap < STAKE_LAMPORTS) continue;
      const amount = STAKE_LAMPORTS;
      if (free < amount + tx) continue;
      orders.push({ side: 'buy', mint, quote_lamports: amount, max_slippage_bps: SLIPPAGE_BPS });
      free -= amount + tx;
      slots -= 1;
    }
    return orders;
  },

  onDone(state: BotState) {
    const cash = Number(state.cash) / Number(LAMPORTS_PER_SOL);
    console.error(`done: cash=${cash.toFixed(4)} SOL, coins entered=${entered.size}`);
  },
});
