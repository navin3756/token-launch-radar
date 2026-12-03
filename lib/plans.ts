// Pre-Token Radar: farm plans.
//
// Every plan is built from the row's own figures: its category picks the playbook, its cheapest
// chain sets the gas bill, its TVL sizes the position and its runway sets how long to hold. Each step
// states what it costs and how long it takes, so the plan can be budgeted before a dollar moves.

import { fix, type FarmEconomics, type Factors, type Model, type SnapshotProtocol } from './model.ts';

export interface FarmStep {
  action: string;
  cost: string;
  time: string;
}

/** Rough cost of one ordinary transaction on a chain, in US dollars, and how long it takes to settle. */
interface ChainCost {
  tx: number;
  settle: string;
  bridgeFee: number;
}

const CHAIN_COSTS: Record<string, ChainCost> = {
  Ethereum: { tx: 3, settle: '1 minute', bridgeFee: 0 },
  Bitcoin: { tx: 2, settle: '30 to 60 minutes', bridgeFee: 0 },
  Solana: { tx: 0.01, settle: 'seconds', bridgeFee: 2 },
  Tron: { tx: 1.5, settle: '1 minute', bridgeFee: 3 },
  Binance: { tx: 0.08, settle: 'seconds', bridgeFee: 1 },
  Algorand: { tx: 0.01, settle: 'seconds', bridgeFee: 3 },
  Stellar: { tx: 0.01, settle: 'seconds', bridgeFee: 3 },
  Ripple: { tx: 0.01, settle: 'seconds', bridgeFee: 3 },
  Sui: { tx: 0.02, settle: 'seconds', bridgeFee: 2 },
  Aptos: { tx: 0.02, settle: 'seconds', bridgeFee: 2 },
  Hyperliquid: { tx: 0.02, settle: 'seconds', bridgeFee: 1 },
};
const L2_COST: ChainCost = { tx: 0.05, settle: 'under a minute', bridgeFee: 1.5 };
const ALT_COST: ChainCost = { tx: 0.2, settle: 'a few minutes', bridgeFee: 4 };
const L2S = new Set(['Base', 'Arbitrum', 'Optimism', 'Ink', 'Unichain', 'Linea', 'Scroll', 'zkSync Era', 'Blast', 'Mode', 'Mantle', 'Polygon', 'Monad', 'Plasma', 'Berachain', 'Sonic', 'Katana', 'Avalanche']);

export function costOf(chain: string): ChainCost {
  return CHAIN_COSTS[chain] ?? (L2S.has(chain) ? L2_COST : ALT_COST);
}

/** Among the protocol's first three chains, the one where farming is cheapest per transaction. */
export function farmChain(p: SnapshotProtocol): string {
  const head = p.chains.slice(0, 3);
  if (head.length === 0) return 'Ethereum';
  return [...head].sort((a, b) => costOf(a).tx - costOf(b).tx || head.indexOf(a) - head.indexOf(b))[0]!;
}

export function usd(x: number): string {
  if (x >= 1e9) return `$${(x / 1e9).toFixed(2)}B`;
  if (x >= 1e6) return `$${(x / 1e6).toFixed(1)}M`;
  if (x >= 1e3) return `$${Math.round(x).toLocaleString('en-US')}`;
  if (x >= 1) return `$${x.toFixed(0)}`;
  return `$${x.toFixed(2)}`;
}

/** Suggested position: bigger, deeper protocols take more capital before you are a whale in them. */
export function positionSize(tvl: number): number {
  if (tvl >= 1e9) return 5000;
  if (tvl >= 2e8) return 3000;
  if (tvl >= 5e7) return 2000;
  if (tvl >= 2e7) return 1000;
  return 500;
}

/** Hold time from the runway: a young protocol tends to run its points season longer. */
export function holdDays(f: Factors): number {
  switch (f.runway_phase) {
    case 'unproven':
      return 150;
    case 'ramping':
      return 120;
    case 'prime':
      return 90;
    case 'late':
      return 60;
    default:
      return 90;
  }
}

type Playbook = 'vault' | 'lending' | 'dex' | 'perps' | 'rwa' | 'stake' | 'chain' | 'bridge' | 'cex' | 'payments' | 'insurance' | 'generic';

export function playbookFor(category: string | null): Playbook {
  switch (category) {
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
    case 'Yield':
    case 'Yield Aggregator':
    case 'Basis Trading':
    case 'Stablecoin Wrapper':
    case 'Liquidity Manager':
    case 'Leveraged Farming':
    case 'Farm':
    case 'Governance Incentives':
    case 'CeDeFi':
      return 'vault';
    case 'Lending':
    case 'CDP':
    case 'Collateral Markets':
      return 'lending';
    case 'Dexs':
      return 'dex';
    case 'Derivatives':
    case 'Options':
      return 'perps';
    case 'RWA':
      return 'rwa';
    case 'Liquid Staking':
    case 'Liquid Restaking':
    case 'Restaking':
    case 'Staking Pool':
    case 'Restaked BTC':
    case 'Anchor BTC':
    case 'Decentralized BTC':
      return 'stake';
    case 'Chain':
      return 'chain';
    case 'Bridge':
    case 'Canonical Bridge':
    case 'Cross Chain Bridge':
      return 'bridge';
    case 'CEX':
      return 'cex';
    case 'Payments':
      return 'payments';
    case 'Insurance':
      return 'insurance';
    default:
      return 'generic';
  }
}

/** The core action of each playbook: what you do, how many transactions it takes, and how long. */
function coreStep(pb: Playbook, name: string, size: number, chain: string): { action: string; txs: number; time: string } {
  const s = usd(size);
  switch (pb) {
    case 'vault':
      return { action: `Deposit ${s} of USDC (or the vault's base asset) into ${name}'s largest vault on ${chain}; pick the one with the most TVL, not the highest APY, so the deposit counts toward points without tail risk.`, txs: 2, time: '15 minutes' };
    case 'lending':
      return { action: `Supply ${s} of a blue-chip asset to ${name} on ${chain}, then borrow 30% of it in stablecoins and keep the health factor above 2.0: supply and borrow usually both earn points.`, txs: 3, time: '20 minutes' };
    case 'dex':
      return { action: `Provide ${s} of liquidity on ${name} in its deepest stable or major pair on ${chain}, in a wide range so it stays in range without rebalancing; add a few swaps a week for volume.`, txs: 3, time: '20 minutes' };
    case 'perps':
      return { action: `Deposit ${s} margin on ${name} and run a delta-neutral pair (long and short the same size, low leverage) to generate fee volume without directional risk.`, txs: 4, time: '30 minutes' };
    case 'rwa':
      return { action: `Pass ${name}'s KYC and subscribe ${s} (or its minimum ticket) to its main tokenised fund on ${chain}; RWA programmes reward time-weighted balance.`, txs: 2, time: '1 to 3 days for KYC, 15 minutes to subscribe' };
    case 'stake':
      return { action: `Stake ${s} of the native asset through ${name} on ${chain} and keep the receipt token in your wallet (or one integrated pool) so the balance is visible to its points tracker.`, txs: 2, time: '15 minutes, plus the unbonding queue on exit' };
    case 'chain':
      return { action: `Bridge ${s} to ${name} and use it as a chain: one swap, one lending deposit and one LP in its native dapps, so the wallet shows breadth, not just a balance.`, txs: 6, time: '45 minutes' };
    case 'bridge':
      return { action: `Route ${s} through ${name} across two different chain pairs, then back; bridges score volume and distinct routes, so repeat a smaller round trip every two weeks.`, txs: 4, time: '30 minutes per round trip' };
    case 'cex':
      return { action: `Hold ${s} in ${name}'s on-chain earn or proof-of-reserve product; keep it under 5% of your portfolio because the funds are custodial.`, txs: 2, time: '1 day to onboard, 10 minutes to deposit' };
    case 'payments':
      return { action: `Open a ${s} payment channel or account with ${name} and route at least ten small payments a month through it; usage beats idle balance.`, txs: 3, time: '1 hour to set up' };
    case 'insurance':
      return { action: `Underwrite ${s} in ${name}'s cover pool, or buy cover on a position you already hold; both sides of the market usually count.`, txs: 2, time: '20 minutes' };
    default:
      return { action: `Deposit ${s} into ${name}'s main product on ${chain} and use its core feature at least once a week.`, txs: 2, time: '15 minutes' };
  }
}

/**
 * The money side of a plan for the suggested position: gas over the whole plan, what the capital
 * would have earned risk-free over the hold, the expected drop at the model's value, the net of the
 * three, and the token value at which the farm only breaks even.
 */
export function farmEconomics(p: SnapshotProtocol, f: Factors, implied: number, model: Model): FarmEconomics {
  const chain = farmChain(p);
  const c = costOf(chain);
  const size = positionSize(p.tvl_usd);
  const hold = holdDays(f);
  const pb = playbookFor(p.category);
  const weeks = Math.round(hold / 7);
  const upkeepTx = pb === 'dex' || pb === 'perps' ? 3 : 1;
  const gas = c.tx * (2 + coreTxs(pb) + weeks * upkeepTx + 3) + c.bridgeFee;
  const opportunity = (size * model.risk_free_rate * hold) / 365;
  const share = p.tvl_usd > 0 ? size / p.tvl_usd : 0;
  const expected = implied * model.airdrop_share * share;
  const cost = gas + opportunity;
  return {
    capital_usd: size,
    hold_days: hold,
    gas_usd: fix(gas, 2),
    opportunity_usd: fix(opportunity, 2),
    expected_usd: fix(expected, 2),
    net_usd: fix(expected - cost, 2),
    breakeven_value_usd: share > 0 ? Math.round(cost / (model.airdrop_share * share)) : 0,
    roi_pct: fix(((expected - cost) / size) * 100, 2),
  };
}

function coreTxs(pb: Playbook): number {
  return coreStep(pb, '', 0, '').txs;
}

export function farmPlan(p: SnapshotProtocol, f: Factors, implied: number, e: FarmEconomics): FarmStep[] {
  const chain = farmChain(p);
  const c = costOf(chain);
  const size = e.capital_usd;
  const hold = e.hold_days;
  const pb = playbookFor(p.category);
  const core = coreStep(pb, p.name, size, chain);
  const weeks = Math.round(hold / 7);
  const upkeepTx = pb === 'dex' || pb === 'perps' ? 3 : 1;
  const verdict = e.net_usd > 0 ? `net about ${usd(e.net_usd)} (${e.roi_pct.toFixed(1)}% on capital over ${hold} days)` : `a net loss of about ${usd(-e.net_usd)}: farm it only if you rate the token above ${usd(e.breakeven_value_usd)}`;
  const where = p.chains.length > 1 ? `${chain} (cheapest of ${p.chains.slice(0, 3).join(', ')})` : chain;
  const exitDrop = p.change_7d !== null && p.change_7d < -10 ? 'it already fell more than 10% this week, so watch it daily' : 'check it weekly';
  return [
    {
      action: `Set up a fresh wallet for ${p.name} only and fund it on ${where} with ${usd(size)} plus a gas buffer; a clean wallet keeps the points history easy to verify.`,
      cost: `${usd(c.bridgeFee + c.tx * 2)} in bridge and gas fees`,
      time: `10 minutes, settles in ${c.settle}`,
    },
    { action: core.action, cost: `${usd(size)} of capital at risk, ${usd(c.tx * core.txs)} gas`, time: core.time },
    {
      action: `Keep the position live for ${hold} days (${weeks} weekly check-ins): claim any points, re-stake or re-range, and log each action with its date for eligibility appeals.`,
      cost: `${usd(c.tx * weeks * upkeepTx)} gas over the period`,
      time: `${weeks} x 5 minutes`,
    },
    {
      action: `Size the payoff before committing: at the model's ${usd(implied)} implied value and an 8% user allocation, ${usd(size)} held pro rata earns about ${usd(e.expected_usd)}; less ${usd(e.gas_usd)} gas and ${usd(e.opportunity_usd)} of forgone 4% yield, that is ${verdict}. Break-even token value: ${usd(e.breakeven_value_usd)}.`,
      cost: 'free: arithmetic from the board',
      time: '2 minutes',
    },
    {
      action: `Exit if TVL falls 25% from today's ${usd(p.tvl_usd)} or a vault, peg or oracle incident is reported; ${exitDrop}, and never let this farm exceed 10% of your portfolio.`,
      cost: `${usd(c.tx * 2)} gas to withdraw`,
      time: '10 minutes to exit',
    },
    {
      action: `When the token launches, claim within its window, sell the share that repays capital and gas on day one, and decide on the rest after the first unlock; a claim usually costs one transaction.`,
      cost: `${usd(c.tx)} gas to claim; total plan gas about ${usd(e.gas_usd)}`,
      time: '15 minutes on launch day',
    },
  ];
}

/** One gate-ready line per step: action, then its cost and time, 20 to 600 characters. */
export function stepLines(steps: FarmStep[]): string[] {
  return steps.map((s) => `${s.action} Cost: ${s.cost}. Time: ${s.time}.`.slice(0, 600));
}
