import { HIRO_API_URL, YIELD_ROUTER, toContractId } from './network';

export interface RouterTx {
  txid: string;
  functionName: string;
  sender: string;
  status: string;
  sponsored: boolean;
  amountSats: number | null; // deposits carry an amount arg; other calls don't
  strategy: string | null;
  timeIso: string | null;
}

export interface RouterStats {
  txs: RouterTx[];
  totalDeposits: number;
  totalWithdrawals: number;
  depositVolumeSats: number;
  uniqueUsers: number;
  sponsoredCount: number;
  routerId: string | null;
}

interface HiroArg {
  name: string;
  repr: string;
}

interface TxSummary {
  tx_id: string;
  sender: { address: string };
  sponsor: object | null;
  status: string;
  type: string;
  bitcoin_block?: { time_iso?: string };
  contract_call?: { contract_id: string; function_name: string };
}

/** GETs a Hiro API path as JSON, throwing on a failed read. `immutable` data may be cached. */
export type HiroGet = <T>(path: string, immutable?: boolean) => Promise<T>;

const browserGet: HiroGet = async (path) => {
  const res = await fetch(`${HIRO_API_URL}${path}`);
  if (!res.ok) throw new Error(`Hiro read failed: ${res.status}`);
  return res.json();
};

function parseUintRepr(repr: string | undefined): number | null {
  if (!repr) return null;
  const m = repr.match(/^u(\d+)$/);
  return m ? Number(m[1]) : null;
}

function parseAsciiRepr(repr: string | undefined): string | null {
  if (!repr) return null;
  const m = repr.match(/^"(.*)"$/);
  return m ? m[1] : null;
}

type DepositArgs = Pick<RouterTx, 'amountSats' | 'strategy'>;
const NO_ARGS: DepositArgs = { amountSats: null, strategy: null };

// A mined transaction's arguments never change, so each is read only once.
const depositArgsCache = new Map<string, DepositArgs>();

async function readDepositArgs(txid: string, get: HiroGet): Promise<DepositArgs> {
  const cached = depositArgsCache.get(txid);
  if (cached) return cached;

  const data = await get<{ contract_call?: { function_args?: HiroArg[] } }>(
    `/extended/v3/transactions/${txid}?include=function_args`,
    true
  );
  const args = data.contract_call?.function_args;
  if (!args) throw new Error('Hiro returned a deposit without its arguments.');

  const parsed = {
    amountSats: parseUintRepr(args.find((a) => a.name === 'amount')?.repr),
    strategy: parseAsciiRepr(args.find((a) => a.name === 'strategy-name')?.repr),
  };
  depositArgsCache.set(txid, parsed);
  return parsed;
}

// How many deposit lookups run at once, to stay inside the API's rate limit.
const LOOKUP_BATCH = 5;

/**
 * Calls to the router among `principal`'s latest transactions, newest first.
 * The v3 list omits call arguments, so each deposit is looked up for its amount
 * and route. With `blankOnLookupError` a failed lookup leaves those empty
 * instead of failing the whole read.
 */
export async function fetchRouterCalls(
  principal: string,
  limit: number,
  get: HiroGet,
  { blankOnLookupError = false } = {}
): Promise<RouterTx[]> {
  if (!YIELD_ROUTER) return [];
  const routerId = toContractId(YIELD_ROUTER);

  const list = await get<{ results: { transaction: TxSummary }[] }>(
    `/extended/v3/principals/${principal}/transactions?limit=${Math.min(limit, 50)}`
  );
  const calls = list.results
    .map((r) => r.transaction)
    .filter((tx) => tx.contract_call?.contract_id === routerId);

  const out: RouterTx[] = [];
  for (let i = 0; i < calls.length; i += LOOKUP_BATCH) {
    const batch = calls.slice(i, i + LOOKUP_BATCH).map(async (tx): Promise<RouterTx> => {
      const functionName = tx.contract_call!.function_name;
      let args = NO_ARGS;
      if (functionName === 'deposit') {
        const lookup = readDepositArgs(tx.tx_id, get);
        args = await (blankOnLookupError ? lookup.catch(() => NO_ARGS) : lookup);
      }
      return {
        txid: tx.tx_id,
        functionName,
        sender: tx.sender.address,
        status: tx.status,
        sponsored: Boolean(tx.sponsor),
        ...args,
        timeIso: tx.bitcoin_block?.time_iso ?? null,
      };
    });
    out.push(...(await Promise.all(batch)));
  }
  return out;
}

/** Headline stats over a list of router calls. */
export function summarizeRouterCalls(txs: RouterTx[]): RouterStats {
  const deposits = txs.filter((t) => t.functionName === 'deposit' && t.status === 'success');
  const withdrawals = txs.filter((t) => t.functionName === 'withdraw' && t.status === 'success');
  const users = new Set(
    txs.filter((t) => t.functionName === 'deposit' || t.functionName === 'withdraw').map((t) => t.sender)
  );

  return {
    txs,
    totalDeposits: deposits.length,
    totalWithdrawals: withdrawals.length,
    depositVolumeSats: deposits.reduce((sum, t) => sum + (t.amountSats ?? 0), 0),
    uniqueUsers: users.size,
    sponsoredCount: txs.filter((t) => t.sponsored).length,
    routerId: YIELD_ROUTER ? toContractId(YIELD_ROUTER) : null,
  };
}

/**
 * The yield-router's recent on-chain activity and headline stats. Real,
 * verifiable activity: every row links to the public explorer. Gathered by
 * /api/router-stats so a page view costs one request, not one per deposit.
 */
export async function fetchRouterStats(): Promise<RouterStats> {
  const res = await fetch('/api/router-stats');
  if (!res.ok) throw new Error(`Could not load router activity: ${res.status}`);
  return res.json();
}

/**
 * A single user's BitYield activity: their own deposits and withdrawals on the
 * router, newest first. Read from their on-chain history, so it's real and
 * verifiable, not app-side bookkeeping.
 */
export async function fetchUserActivity(address: string, limit = 30): Promise<RouterTx[]> {
  try {
    const calls = await fetchRouterCalls(address, limit, browserGet, { blankOnLookupError: true });
    return calls.filter((t) => t.functionName === 'deposit' || t.functionName === 'withdraw');
  } catch {
    return [];
  }
}

/** Serializes the transaction list to CSV for download as evidence. */
export function txsToCsv(txs: RouterTx[]): string {
  const header = ['txid', 'function', 'sender', 'status', 'sponsored', 'amount_sats', 'strategy', 'time'];
  const rows = txs.map((t) =>
    [t.txid, t.functionName, t.sender, t.status, t.sponsored, t.amountSats ?? '', t.strategy ?? '', t.timeIso ?? '']
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(',')
  );
  return [header.join(','), ...rows].join('\n');
}
