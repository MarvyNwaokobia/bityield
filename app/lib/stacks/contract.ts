import { uintCV, principalCV, hexToCV, type TupleCV, type UIntCV } from '@stacks/transactions';
import { fetchCallReadOnlyFunction } from '@stacks/transactions';
import { network, YIELD_ROUTER, HIRO_API_URL, STRATEGIES, type StrategyName } from './network';
import { CT, cvType } from './clarity-runtime';
import { STRATEGY_OPTIONS } from '@/lib/strategies';

function asUint(value: UIntCV): bigint {
  return BigInt(value.value);
}

/**
 * Reads a strategy's live APY as a display percent (e.g. 4.5 means 4.5%).
 * `get-apy` is encoded differently per strategy (see each contract's own
 * comment), so the conversion is strategy-specific, not generic:
 *
 * - Zest: returns its raw internal current-liquidity-rate — annualized,
 *   1e8-fixed-point (verified against the deployed `math-v2-0.get-one()` =
 *   u100000000 = 100%, and cross-checked: the same reserve's
 *   current-variable-borrow-rate of 5001121 converts to a plausible 5.001%
 *   borrow APY under this formula). percent = raw / 1,000,000.
 * - Zest V2 and Dual Stacking: return basis points. percent = raw / 100.
 *
 * Returns null if the strategy isn't configured, has no live-verified
 * conversion (Hermetica/mock-yield), or the read fails.
 */
export async function getLiveApyPercent(name: StrategyName): Promise<number | null> {
  if (!LIVE_PROTOCOL_STRATEGIES.has(name)) return null;
  const ref = STRATEGIES[name];
  if (!ref) return null;
  try {
    const result = await fetchCallReadOnlyFunction({
      contractAddress: ref.address,
      contractName: ref.name,
      functionName: 'get-apy',
      functionArgs: [],
      senderAddress: ref.address,
      network,
    });
    const inner = cvType(result) === CT.ok ? (result as { value: unknown }).value : result;
    if (cvType(inner) !== CT.uint) return null;
    const raw = asUint(inner as UIntCV);
    return name === 'zest' ? Number(raw) / 1_000_000 : Number(raw) / 100;
  } catch {
    return null;
  }
}

/** Current rates of the routes that are open for deposits. */
export async function getOpenRouteRates(): Promise<Partial<Record<StrategyName, number>>> {
  const open = STRATEGY_OPTIONS.filter((o) => o.status === 'live');
  const rates = await Promise.all(open.map(async (o) => [o.id, await getLiveApyPercent(o.id)] as const));
  return Object.fromEntries(rates.filter(([, rate]) => rate !== null));
}

export interface Position {
  id: number;
  amountSats: bigint;
  accruedYieldSats: bigint;
  apyBps: number;
  strategy: string;
  /** True when accruedYieldSats was read from the live protocol instead of the router's fixed-APY estimate. */
  yieldIsLive: boolean;
  /** True when the protocol's value could not be read, so the earnings are not known. */
  earningsUnknown?: boolean;
  /** How far below the deposit a position is worth, from vault rounding or a loss. */
  shortfallSats?: bigint;
  /**
   * The rate to actually display, as a percent. For Zest/Dual Stacking this
   * is the current live rate, not `apyBps / 100` — the router stores
   * whatever `get-apy` returned *at deposit time* directly as "apy-bps"
   * with no per-strategy unit conversion, so for Zest specifically that
   * field holds its raw internal rate mislabeled as basis points (off by a
   * factor of ~10,000 from a true percent). Falls back to `apyBps / 100`
   * for strategies with no live-verified conversion (Hermetica/mock-yield),
   * where that field is the real, correctly-scaled bps value.
   */
  displayApyPercent: number;
}

// Strategies that actually route sBTC into an external live protocol (Zest's
// lending pool, Stacks' Dual Stacking rewards program). For these, the
// router's `get-position-value` reports accrued yield from a fixed-APY
// formula (elapsed blocks * apy-bps) — a stale estimate that was never wired
// up to real protocol state (see docs/milestone-2-plan.md section 4). The
// strategy contracts themselves already expose the real numbers: `get-tvl`
// is a read-only that returns the protocol-sourced total value (Zest's zsBTC
// balance, or the strategy's own sBTC balance for Dual Stacking — both
// interest/reward-inclusive), and `total-principal` is the pooled principal
// those values are measured against. `total-principal` has no getter
// function, but it's a plain data-var, so it's readable via the node's raw
// data-var endpoint. Hermetica and mock-yield pay a fixed synthetic rate with
// no external protocol behind them, so the router's formula is already the
// correct source for those — no override needed.
const LIVE_PROTOCOL_STRATEGIES: ReadonlySet<string> = new Set(['zest-v2', 'zest', 'dual-stacking']);

interface LiveStrategyTotals {
  totalValueSats: bigint;
  totalPrincipalSats: bigint;
}

async function fetchTotalPrincipalSats(address: string, name: string): Promise<bigint | null> {
  const res = await fetch(`${HIRO_API_URL}/v2/data_var/${address}/${name}/total-principal?proof=0`);
  if (!res.ok) return null;
  const body = (await res.json()) as { data?: string };
  if (!body.data) return null;
  const cv = hexToCV(body.data);
  return cvType(cv) === CT.uint ? asUint(cv as UIntCV) : null;
}

// Zest V2 records each owner's vault shares, so principal and current value are
// read for that owner instead of for the whole strategy.
async function fetchZestV2Totals(owner: string): Promise<LiveStrategyTotals | null> {
  const ref = STRATEGIES['zest-v2'];
  if (!ref) return null;
  const read = (functionName: string) =>
    fetchCallReadOnlyFunction({
      contractAddress: ref.address,
      contractName: ref.name,
      functionName,
      functionArgs: [principalCV(owner)],
      senderAddress: owner,
      network,
    });
  try {
    const [account, value] = await Promise.all([read('get-account'), read('get-account-value')]);
    if (cvType(account) !== CT.tuple || cvType(value) !== CT.uint) return null;
    const { principal } = (account as TupleCV).value;
    if (cvType(principal) !== CT.uint) return null;
    return { totalValueSats: asUint(value as UIntCV), totalPrincipalSats: asUint(principal as UIntCV) };
  } catch {
    return null;
  }
}

async function fetchLiveStrategyTotals(name: StrategyName, owner: string): Promise<LiveStrategyTotals | null> {
  if (name === 'zest-v2') return fetchZestV2Totals(owner);
  const ref = STRATEGIES[name];
  if (!ref) return null;
  try {
    const [tvlResult, totalPrincipalSats] = await Promise.all([
      fetchCallReadOnlyFunction({
        contractAddress: ref.address,
        contractName: ref.name,
        functionName: 'get-tvl',
        functionArgs: [],
        senderAddress: ref.address,
        network,
      }),
      fetchTotalPrincipalSats(ref.address, ref.name),
    ]);
    if (totalPrincipalSats === null) return null;
    // get-tvl returns (response uint uint); unwrap the ok.
    const inner = cvType(tvlResult) === CT.ok ? (tvlResult as { value: unknown }).value : tvlResult;
    if (cvType(inner) !== CT.uint) return null;
    return { totalValueSats: asUint(inner as UIntCV), totalPrincipalSats };
  } catch {
    return null;
  }
}

/** What withdrawing a position would pay now. */
export function positionValueSats(p: Position): bigint {
  return p.amountSats + p.accruedYieldSats - (p.shortfallSats ?? 0n);
}

/**
 * Reads every open position for `address`. Returns an empty list if the
 * contract isn't configured, and throws if the chain cannot be read: a failed
 * read must not look like having no positions.
 */
export async function getPositions(address: string): Promise<Position[]> {
  if (!YIELD_ROUTER) return [];

  const idsResult = await fetchCallReadOnlyFunction({
    contractAddress: YIELD_ROUTER.address,
    contractName: YIELD_ROUTER.name,
    functionName: 'get-all-position-ids',
    functionArgs: [principalCV(address)],
    senderAddress: address,
    network,
  });

  if (cvType(idsResult) !== CT.list) throw new Error('Unexpected position list.');
  const ids = (idsResult as { value: unknown[] }).value
    .filter((v): v is UIntCV => cvType(v) === CT.uint)
    .map((v) => Number(asUint(v)));

  const positions = await Promise.all(ids.map((id) => getPosition(address, id)));
  const open = positions.filter((p) => !p.closed);

  // One live-totals read per distinct live-protocol strategy in play, not
  // per position, so a dashboard with several Zest positions still makes a
  // single get-tvl + total-principal read for Zest.
  const liveStrategyNames = [...new Set(open.map((p) => p.strategy))].filter(
    (s): s is StrategyName => LIVE_PROTOCOL_STRATEGIES.has(s)
  );
  const [liveTotalsEntries, liveApyEntries] = await Promise.all([
    Promise.all(liveStrategyNames.map(async (s) => [s, await fetchLiveStrategyTotals(s, address)] as const)),
    Promise.all(liveStrategyNames.map(async (s) => [s, await getLiveApyPercent(s)] as const)),
  ]);
  const liveTotals = new Map(liveTotalsEntries);
  const liveApy = new Map(liveApyEntries);

  return open.map((p) => {
    const apyPercent = liveApy.get(p.strategy as StrategyName);
    const displayApyPercent = apyPercent ?? p.apyBps / 100;

    const totals = liveTotals.get(p.strategy as StrategyName);
    if (!totals || totals.totalPrincipalSats === 0n) {
      // The router's fixed-rate estimate is not real for a protocol route, so
      // show no earnings rather than that.
      const earningsUnknown = LIVE_PROTOCOL_STRATEGIES.has(p.strategy);
      const accruedYieldSats = earningsUnknown ? 0n : p.accruedYieldSats;
      return { ...p, accruedYieldSats, earningsUnknown, yieldIsLive: false, displayApyPercent };
    }
    const worth = (p.amountSats * totals.totalValueSats) / totals.totalPrincipalSats;
    const live = worth > p.amountSats ? worth - p.amountSats : 0n;
    // Zest V2 pays out its share of the vault, which can be under the deposit.
    const shortfallSats = p.strategy === 'zest-v2' && worth < p.amountSats ? p.amountSats - worth : 0n;
    return { ...p, accruedYieldSats: live, shortfallSats, yieldIsLive: true, displayApyPercent };
  });
}

interface RawPosition extends Position {
  closed: boolean;
}

async function getPosition(address: string, id: number): Promise<RawPosition> {
  if (!YIELD_ROUTER) throw new Error('The router is not configured.');

  const [positionResult, valueResult] = await Promise.all([
    fetchCallReadOnlyFunction({
      contractAddress: YIELD_ROUTER.address,
      contractName: YIELD_ROUTER.name,
      functionName: 'get-position',
      functionArgs: [principalCV(address), uintCV(id)],
      senderAddress: address,
      network,
    }),
    fetchCallReadOnlyFunction({
      contractAddress: YIELD_ROUTER.address,
      contractName: YIELD_ROUTER.name,
      functionName: 'get-position-value',
      functionArgs: [principalCV(address), uintCV(id)],
      senderAddress: address,
      network,
    }),
  ]);

  if (cvType(positionResult) !== CT.some || cvType(valueResult) !== CT.some) {
    throw new Error(`Could not read position ${id}.`);
  }

  const position = ((positionResult as { value: TupleCV }).value).value;
  const value = ((valueResult as { value: TupleCV }).value).value;

  const strategy = position.strategy;
  const apyBps = position['apy-bps'];
  const amount = value.amount;
  const accruedYield = value['accrued-yield'];
  const closed = value.closed;

  if (
    cvType(strategy) !== CT.ascii ||
    cvType(apyBps) !== CT.uint ||
    cvType(amount) !== CT.uint ||
    cvType(accruedYield) !== CT.uint ||
    (cvType(closed) !== CT.true && cvType(closed) !== CT.false)
  ) {
    throw new Error(`Could not read position ${id}.`);
  }

  const apyBpsValue = Number(asUint(apyBps as UIntCV));
  return {
    id,
    amountSats: asUint(amount as UIntCV),
    accruedYieldSats: asUint(accruedYield as UIntCV),
    apyBps: apyBpsValue,
    strategy: (strategy as { value: string }).value,
    yieldIsLive: false,
    displayApyPercent: apyBpsValue / 100,
    closed: cvType(closed) === CT.true,
  };
}
