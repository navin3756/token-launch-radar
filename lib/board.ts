// Pre-Token Radar: from snapshot to board and dashboard data.

import { MODEL, compsTable, factorsFor, fix, impliedFrom, impliedRange, isPreToken, isPricedComp, type BoardRow, type CompStat, type Model, type Snapshot, type SnapshotProtocol } from './model.ts';
import { farmChain, farmEconomics, farmPlan, stepLines, type FarmStep } from './plans.ts';

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
  symbol: string | null;
}

/** A pre-token record that is a product of a live token: shown in its own tab, never ranked. */
export interface ProductRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  reason: string;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: Model;
  counts: { protocols: number; pre_token: number; token_recorded: number; priced: number; watchlist: number; board: number; below_floor: number; products: number };
  products: ProductRow[];
  comps: CompStat[];
  rows: (Omit<BoardRow, 'farm_steps'> & { farm_chain: string; plan: FarmStep[] })[];
  live: LiveRow[];
}

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!raw || !Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) throw new Error('snapshot: protocols and watchlist must be arrays');
  if (typeof raw.as_of !== 'string') throw new Error('snapshot: as_of must be a date string');
  return raw;
}

export function buildBoard(snapshot: Snapshot, model: Model = MODEL): { board: BoardRow[]; radar: RadarData } {
  const comps = compsTable(snapshot, model);
  const watch = new Set(snapshot.watchlist);
  const scored: { p: SnapshotProtocol; row: Omit<BoardRow, 'rank'>; plan: FarmStep[]; chain: string }[] = [];
  const products: ProductRow[] = [];
  for (const p of snapshot.protocols) {
    // Every pre-token protocol is a candidate; a watchlist slug is always kept even if its record is odd.
    if (!isPreToken(p) && !watch.has(p.slug)) continue;
    const onWatch = watch.has(p.slug);
    const f = factorsFor(p, snapshot.as_of, comps, onWatch, model);
    // A wrapped, bridged, staked or exchange product rides a token that already trades: it is listed
    // apart, never ranked, so the board holds only launches still to come.
    if (f.structure <= model.structure_product) {
      products.push({ slug: p.slug, name: p.name, category: p.category, chains: p.chains.slice(0, 4), tvl_usd: p.tvl_usd, change_7d: p.change_7d, reason: f.structure_reason });
      continue;
    }
    const implied = impliedFrom(f);
    const range = impliedRange(f, implied);
    const pool = Math.round(implied * model.airdrop_share);
    const per1k = p.tvl_usd > 0 ? fix((pool * 1000) / p.tvl_usd, 2) : 0;
    const farm = farmEconomics(p, f, implied, model);
    const plan = farmPlan(p, f, implied, farm);
    scored.push({
      p,
      chain: farmChain(p),
      plan,
      row: {
        slug: p.slug,
        name: p.name,
        category: p.category,
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        change_7d: p.change_7d,
        listed_at: p.listed_at,
        token_status: 'pre-token',
        on_watchlist: onWatch,
        implied_value_usd: implied,
        implied_low_usd: range.low,
        implied_high_usd: range.high,
        implied_to_tvl: p.tvl_usd > 0 ? fix(implied / p.tvl_usd) : 0,
        airdrop_pool_usd: pool,
        drop_per_1k_usd: per1k,
        factors: f,
        farm,
        farm_steps: stepLines(plan),
      },
    });
  }
  scored.sort((a, b) => b.row.implied_value_usd - a.row.implied_value_usd || b.row.tvl_usd - a.row.tvl_usd || (a.row.slug < b.row.slug ? -1 : 1));
  const board: BoardRow[] = scored.map((s, i) => ({ rank: i + 1, ...s.row }));

  const live: LiveRow[] = snapshot.protocols
    .filter(isPricedComp)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, chains: p.chains.slice(0, 4), tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd!, ratio: fix(p.mcap_usd! / p.tvl_usd), symbol: p.symbol }))
    .sort((a, b) => b.mcap_usd - a.mcap_usd);

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    counts: {
      protocols: snapshot.protocols.length,
      pre_token: snapshot.protocols.filter(isPreToken).length,
      token_recorded: snapshot.protocols.filter((p) => !isPreToken(p)).length,
      priced: live.length,
      watchlist: snapshot.watchlist.length,
      board: board.length,
      below_floor: board.filter((r) => r.tvl_usd < snapshot.floor_usd).length,
      products: products.length,
    },
    products: products.sort((a, b) => b.tvl_usd - a.tvl_usd),
    comps: [...comps.values()].filter((c) => c.category !== 'All categories').sort((a, b) => b.n - a.n || (a.category < b.category ? -1 : 1)).concat([comps.get('*')!]),
    rows: board.map((r, i) => {
      const { farm_steps: _drop, ...rest } = r;
      return { ...rest, farm_chain: scored[i]!.chain, plan: scored[i]!.plan };
    }),
    live,
  };
  return { board, radar };
}

/** The gate's own board rules, checked before anything is written. Null when the board passes. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board has ${board.length} rows; the gate takes 100 to 4,000`;
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  for (const [i, r] of board.entries()) {
    if (!known.has(r.slug)) return `row ${i}: ${r.slug} is not a snapshot protocol`;
    if (seen.has(r.slug)) return `row ${i}: ${r.slug} appears twice`;
    seen.add(r.slug);
    if (r.rank !== i + 1) return `row ${i}: rank ${r.rank}, expected ${i + 1}`;
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 1e14) return `row ${i}: implied value ${r.implied_value_usd} out of range`;
    if (i > 0 && r.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i}: implied value rises with rank`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `row ${i}: ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `row ${i}: a farm step is ${s.trim().length} characters`;
  }
  for (const slug of snapshot.watchlist) if (!seen.has(slug)) return `watchlist slug ${slug} is missing`;
  if (new Set(board.map((r) => r.implied_value_usd)).size < 2) return 'every implied value is the same';
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
