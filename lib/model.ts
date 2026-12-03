// Pre-Token Radar: the value model.
//
// One sealed DefiLlama snapshot in, one ranked board out. Every number here is derived from the
// snapshot's own fields; no protocol is ever named or special-cased. The model has five factors:
//
//   1. comps       The snapshot's own live tokens price TVL. For each category we take the median
//                  market-cap / TVL ratio of the protocols whose token already trades, shrink it toward
//                  the all-category median (fewer comparables, more shrinkage) and clamp it.
//                  base = tvl_usd x comps_multiple(category)
//   2. momentum    Seven-day TVL change, clamped, mapped to a multiplier around 1.
//   3. runway      How long the protocol has run with no token (days since DefiLlama listed it).
//                  Under 90 days it is unproven; 6 to 24 months is the usual launch window; past two
//                  years with no token the odds of a launch at full value fade a little each year.
//   4. structure   A product of a token that already trades (liquid staking, a CEX, a bridge, a
//                  versioned fork) rarely launches a token of its own, so it is discounted.
//   5. breadth     More chains means a broader user base to distribute a token to.
//
//   implied_value_usd = round(base x momentum x runway x structure x breadth)
//
// The airdrop estimate assumes a share of that value goes to users, spread pro rata over TVL.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** Every tunable constant of the model, shipped to the dashboard so the page states what it ran. */
export const MODEL = {
  version: 'ptr-2.1',
  comps_shrink_k: 5,
  comps_min: 0.03,
  comps_max: 1.2,
  comps_fallback: 0.2,
  momentum_floor: -40,
  momentum_cap: 60,
  momentum_weight: 0.8,
  runway_young_days: 90,
  runway_prime_start: 180,
  runway_prime_end: 730,
  runway_young_mult: 0.75,
  runway_decay_per_year: 0.06,
  runway_min: 0.7,
  runway_unknown: 0.85,
  structure_product: 0.02,
  structure_versioned: 0.5,
  breadth_step: 0.04,
  breadth_max_chains: 6,
  airdrop_share: 0.08,
  risk_free_rate: 0.04,
};

export type Model = typeof MODEL;

/** Categories whose members are usually a product of a token that already trades. */
const PRODUCT_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
  'Anchor BTC',
]);

const VERSION_MARKER = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const PRODUCT_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

export interface Factors {
  comps_multiple: number;
  comps_low: number;
  comps_high: number;
  comps_n: number;
  base_usd: number;
  momentum_pct: number | null;
  momentum: number;
  age_days: number | null;
  runway: number;
  runway_phase: 'unproven' | 'ramping' | 'prime' | 'late' | 'unknown';
  structure: number;
  structure_reason: string;
  breadth: number;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  token_status: 'pre-token';
  on_watchlist: boolean;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  implied_to_tvl: number;
  airdrop_pool_usd: number;
  drop_per_1k_usd: number;
  factors: Factors;
  farm: FarmEconomics;
  farm_steps: string[];
}

/** What farming one row costs and returns, in dollars, for the plan's suggested position. */
export interface FarmEconomics {
  capital_usd: number;
  hold_days: number;
  gas_usd: number;
  opportunity_usd: number;
  expected_usd: number;
  net_usd: number;
  breakeven_value_usd: number;
  roi_pct: number;
}

export interface CompStat {
  category: string;
  n: number;
  median_ratio: number | null;
  multiple: number;
  /** The interquartile band of the multiple: low and high, shrunk and clamped as the median is. */
  low: number;
  high: number;
}

/** Linear-interpolated quantile of an ascending-sorted copy. */
export function quantile(xs: number[], q: number): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}

const DAY_MS = 86_400_000;

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** Round to a fixed number of decimals so both runs print identical bytes. */
export function fix(x: number, digits = 4): number {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}

export function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const l = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(l)) return null;
  return Math.max(0, Math.round((a - l) / DAY_MS));
}

/** A protocol records no token when DefiLlama carries neither a CoinGecko id nor a symbol for it. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/** A protocol whose token trades: it has a market cap we can learn a price-to-TVL ratio from. */
export function isPricedComp(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && !isPreToken(p);
}

/**
 * The comparables table: per category, the median mcap/TVL of live tokens, shrunk toward the global
 * median on a log scale with weight n / (n + k), then clamped.
 */
export function compsTable(snapshot: Snapshot, model: Model = MODEL): Map<string, CompStat> {
  const byCat = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (!isPricedComp(p)) continue;
    const ratio = p.mcap_usd! / p.tvl_usd;
    all.push(ratio);
    const cat = p.category ?? 'Uncategorised';
    if (!byCat.has(cat)) byCat.set(cat, []);
    byCat.get(cat)!.push(ratio);
  }
  const global = median(all) ?? model.comps_fallback;
  const gLow = quantile(all, 0.25) ?? global;
  const gHigh = quantile(all, 0.75) ?? global;
  const bound = (x: number) => fix(clamp(x, model.comps_min, model.comps_max));
  /** Blend a category statistic with the global one in log space, weight n / (n + k). */
  const mix = (cat: number | null, g: number, w: number) => (cat === null || cat <= 0 ? g : Math.exp(w * Math.log(cat) + (1 - w) * Math.log(g)));
  const table = new Map<string, CompStat>();
  const cats = new Set<string>([...byCat.keys(), ...snapshot.protocols.map((p) => p.category ?? 'Uncategorised')]);
  for (const cat of [...cats].sort()) {
    const ratios = byCat.get(cat) ?? [];
    const med = median(ratios);
    const n = ratios.length;
    const w = n / (n + model.comps_shrink_k);
    // A quartile of fewer than four comps says little: below that the band is the global one.
    const q1 = n >= 4 ? quantile(ratios, 0.25) : null;
    const q3 = n >= 4 ? quantile(ratios, 0.75) : null;
    const multiple = bound(mix(med, global, w));
    table.set(cat, {
      category: cat,
      n,
      median_ratio: med === null ? null : fix(med),
      multiple,
      low: Math.min(multiple, bound(mix(q1, gLow, q1 === null ? 0 : w))),
      high: Math.max(multiple, bound(mix(q3, gHigh, q3 === null ? 0 : w))),
    });
  }
  table.set('*', { category: 'All categories', n: all.length, median_ratio: fix(global), multiple: bound(global), low: bound(gLow), high: bound(gHigh) });
  return table;
}

export function momentumFactor(change7d: number | null, model: Model = MODEL): { pct: number | null; mult: number } {
  if (change7d === null || !Number.isFinite(change7d)) return { pct: null, mult: 1 };
  const pct = clamp(change7d, model.momentum_floor, model.momentum_cap);
  return { pct: fix(pct, 2), mult: fix(1 + (pct / 100) * model.momentum_weight) };
}

export function runwayFactor(age: number | null, model: Model = MODEL): { mult: number; phase: Factors['runway_phase'] } {
  if (age === null) return { mult: model.runway_unknown, phase: 'unknown' };
  if (age < model.runway_young_days) return { mult: model.runway_young_mult, phase: 'unproven' };
  if (age < model.runway_prime_start) {
    const t = (age - model.runway_young_days) / (model.runway_prime_start - model.runway_young_days);
    return { mult: fix(model.runway_young_mult + t * (1 - model.runway_young_mult)), phase: 'ramping' };
  }
  if (age <= model.runway_prime_end) return { mult: 1, phase: 'prime' };
  const years = (age - model.runway_prime_end) / 365;
  return { mult: fix(Math.max(model.runway_min, 1 - years * model.runway_decay_per_year)), phase: 'late' };
}

export function structureFactor(p: SnapshotProtocol, onWatchlist: boolean, model: Model = MODEL): { mult: number; reason: string } {
  if (onWatchlist) return { mult: 1, reason: 'On the watchlist: independent, no token recorded' };
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) {
    return { mult: model.structure_product, reason: `${p.category}: usually a product of a token that already trades` };
  }
  if (PRODUCT_WORD.test(p.name)) return { mult: model.structure_product, reason: 'Name marks a wrapped or staked product' };
  if (EXCHANGE_PREFIX.test(p.name)) return { mult: model.structure_product, reason: 'Exchange-branded: the exchange token already trades' };
  if (VERSION_MARKER.test(p.name)) return { mult: model.structure_versioned, reason: 'Versioned name: likely shares a parent token' };
  return { mult: 1, reason: 'Independent protocol with no token recorded' };
}

export function breadthFactor(chains: string[], model: Model = MODEL): number {
  const n = clamp(chains.length, 1, model.breadth_max_chains);
  return fix(1 + (n - 1) * model.breadth_step);
}

export function factorsFor(p: SnapshotProtocol, asOf: string, comps: Map<string, CompStat>, onWatchlist: boolean, model: Model = MODEL): Factors {
  const comp = comps.get(p.category ?? 'Uncategorised') ?? comps.get('*')!;
  const mom = momentumFactor(p.change_7d, model);
  const age = ageDays(asOf, p.listed_at);
  const run = runwayFactor(age, model);
  const st = structureFactor(p, onWatchlist, model);
  return {
    comps_multiple: comp.multiple,
    comps_low: comp.low,
    comps_high: comp.high,
    comps_n: comp.n,
    base_usd: Math.round(p.tvl_usd * comp.multiple),
    momentum_pct: mom.pct,
    momentum: mom.mult,
    age_days: age,
    runway: run.mult,
    runway_phase: run.phase,
    structure: st.mult,
    structure_reason: st.reason,
    breadth: breadthFactor(p.chains, model),
  };
}

export function impliedFrom(f: Factors): number {
  return Math.max(1, Math.round(f.base_usd * f.momentum * f.runway * f.structure * f.breadth));
}

/** The value band: the same factors with the category's low and high comparable multiples. */
export function impliedRange(f: Factors, implied: number): { low: number; high: number } {
  const scale = (m: number) => Math.max(1, Math.round((implied * m) / f.comps_multiple));
  return { low: Math.min(implied, scale(f.comps_low)), high: Math.max(implied, scale(f.comps_high)) };
}
