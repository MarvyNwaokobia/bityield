import { getLocalStorage, getSelectedProviderId, JsonRpcErrorCode, request } from '@stacks/connect';
// Import the CV factory functions directly rather than via the `Cl` namespace
// object: production tree-shaking strips the namespace's methods (`Cl.uint is
// not a function`), but directly-referenced named exports survive.
import {
  uintCV,
  stringAsciiCV,
  principalCV,
  bufferCV,
  someCV,
  noneCV,
  makeUnsignedContractCall,
  PostConditionMode,
  type ClarityValue,
  type PostCondition,
} from '@stacks/transactions';
import {
  HIRO_API_URL,
  NETWORK_NAME,
  network,
  SBTC_ASSET_ID,
  SBTC_TOKEN,
  YIELD_ROUTER,
  STRATEGIES,
  STRATEGIES_NEEDING_PRICE_FEED,
  type StrategyName,
  toContractId,
  ZEST_V2_VAULT_ID,
} from './network';
import { fetchPythPriceFeedBytes } from './pyth';
import { getRoute, MIN_DEPOSIT_SATS } from '@/lib/strategies';
import { getStxPublicKey } from './pubkey';

export type TxOutcome =
  | { status: 'success'; txid: string }
  | { status: 'failed'; reason: string }
  | { status: 'timeout' }
  | { status: 'cancelled' };

export type TxPhase = 'signing' | 'sponsoring' | 'confirming';

interface SubmitOptions {
  onPhase?: (phase: TxPhase) => void;
  // Fires once Hiro's own indexer has actually picked up the transaction (its
  // API returns something other than 404 for this txid) — not the instant we
  // have a bare txid string. Immediately after broadcast, Hiro's API has no
  // record of the tx yet ("could not find transaction by ID"), and its
  // explorer website renders that same not-found state as a "Failed" badge
  // rather than "Pending". Waiting for the first real lookup before handing
  // the user a link means the explorer page they land on already knows the
  // tx exists (at minimum "pending"), instead of showing a false Failed.
  onTxId?: (txid: string) => void;
  timeoutMs?: number;
}

// Nakamoto blocks land roughly every 10–25s; with mempool + API indexing a
// confirmation is usually visible in 30–60s. Give it 90s before timing out.
const DEFAULT_TIMEOUT_MS = 90_000;
const POLL_INTERVAL_MS = 2_500;
// How long to wait for Hiro's API to actually acknowledge the txid before
// showing the explorer link anyway. Long enough to usually skip past the
// brief "not indexed yet" window; short enough that a flaky/slow API never
// leaves the user without a link for more than a few seconds.
const SEEN_FALLBACK_MS = 8_000;

// Wallets do not agree on how they report a closed or rejected prompt: one of
// the library's two codes, the EIP-1193 style 4001, or only a message.
function isWalletCancel(err: unknown): boolean {
  const { code, message } = (err ?? {}) as { code?: number; message?: string };
  if (code === JsonRpcErrorCode.UserRejection || code === JsonRpcErrorCode.UserCanceled || code === 4001) return true;
  return /user (rejected|denied|cancell?ed)|(rejected|denied|cancell?ed) by (the )?user/i.test(message ?? '');
}

/** What the event log records for a deposit or withdrawal that threw. */
export function errorReason(err: unknown): string {
  const message = (err as { message?: string } | null)?.message ?? String(err);
  return `error: ${message}`.slice(0, 200);
}

async function sponsorAndBroadcast(serializedTx: string): Promise<string> {
  const res = await fetch('/api/sponsor-tx', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ serializedTx }),
  });
  const data: { txid?: string; error?: string } = await res.json();
  if (!res.ok || !data.txid) {
    throw new Error(data.error ?? 'Failed to submit transaction.');
  }
  return data.txid;
}

async function pollTxStatus(txid: string, timeoutMs: number, onSeen?: () => void): Promise<TxOutcome> {
  const deadline = Date.now() + timeoutMs;
  // Normally Hiro's API returns a real response for a broadcast tx within a
  // poll cycle or two, so waiting for that avoids linking to a txid Hiro
  // hasn't indexed yet (which its explorer wrongly renders as "Failed").
  // But if Hiro's API itself is having a bad moment (rate limit, timeout,
  // any non-ok response or thrown error — this does happen, confirmed by a
  // real session where a run of requests failed), waiting forever for a
  // clean response left the user with NO link for the whole flow, which is
  // worse than the problem being solved. So: reveal it unconditionally after
  // a short grace period regardless of whether Hiro ever responded cleanly.
  const seenFallbackAt = Date.now() + SEEN_FALLBACK_MS;
  let seen = false;
  const markSeen = () => {
    if (!seen) {
      seen = true;
      onSeen?.();
    }
  };

  while (Date.now() < deadline) {
    try {
      // Poll the canonical (anchored) status so we only report success once the
      // transaction is genuinely confirmed — i.e. the app's "done" matches what
      // the explorer shows, and we never claim "earning" before it's final.
      // v3 redirects a txid without 0x, and broadcast returns it bare.
      const res = await fetch(`${HIRO_API_URL}/extended/v3/transactions/0x${txid.replace(/^0x/, '')}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        markSeen();
        const data: { status?: string } = await res.json();
        if (data.status === 'success') return { status: 'success', txid };
        if (data.status && (data.status.startsWith('abort_') || data.status === 'problematic_skipped')) {
          return { status: 'failed', reason: data.status };
        }
      }
    } catch {
      // Network hiccup — keep polling until the timeout.
    }
    if (!seen && Date.now() >= seenFallbackAt) markSeen();
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  // Timed out without a clean answer either way — still make sure the link
  // is available so the user isn't left with nothing to check themselves.
  markSeen();
  return { status: 'timeout' };
}

// Every asset movement a Zest V2 call makes, so it can be signed in deny mode.
// The strategy runs with the user as tx-sender; these stop the call from moving
// anything else out of the wallet.
function zestV2DepositLimits(owner: string, strategy: string, amountSats: number): PostCondition[] {
  const asset = SBTC_ASSET_ID as `${string}.${string}::${string}`;
  return [
    { type: 'ft-postcondition', address: owner, condition: 'eq', amount: String(amountSats), asset },
    { type: 'ft-postcondition', address: strategy, condition: 'eq', amount: String(amountSats), asset },
  ];
}

// Nothing may leave the user's wallet: the strategy burns its vault shares and
// the vault pays out.
function zestV2WithdrawLimits(strategy: string): PostCondition[] {
  return [
    { type: 'ft-postcondition', address: strategy, condition: 'gte', amount: '1', asset: `${ZEST_V2_VAULT_ID}::zft` },
    {
      type: 'ft-postcondition',
      address: ZEST_V2_VAULT_ID,
      condition: 'gte',
      amount: '1',
      asset: SBTC_ASSET_ID as `${string}.${string}::${string}`,
    },
  ];
}


function isXverseSelected(): boolean {
  return /xverse/i.test(getSelectedProviderId() ?? '');
}

/**
 * Xverse's stx_callContract ignores `sponsored` and builds a normal transaction
 * that charges the user an STX fee. So for Xverse the sponsored transaction is
 * built here and handed over with stx_signTransaction, which signs it as the
 * sponsored transaction it is. Nothing is broadcast; the sponsor route adds the
 * fee payment and does that.
 */
async function signSponsoredWithXverse(
  functionName: 'deposit' | 'withdraw',
  functionArgs: ClarityValue[],
  postConditions?: PostCondition[]
): Promise<{ transaction: string }> {
  const owner = getLocalStorage()?.addresses.stx[0]?.address;
  if (!owner) throw new Error('Connect your wallet first.');
  const publicKey = await getStxPublicKey(owner);
  const unsigned = await makeUnsignedContractCall({
    contractAddress: YIELD_ROUTER!.address,
    contractName: YIELD_ROUTER!.name,
    functionName,
    functionArgs,
    publicKey,
    network,
    client: { baseUrl: HIRO_API_URL },
    sponsored: true,
    fee: 0,
    ...(postConditions
      ? { postConditions, postConditionMode: PostConditionMode.Deny }
      : { postConditionMode: PostConditionMode.Allow }),
  });
  const signed = await request('stx_signTransaction', { transaction: unsigned.serialize(), broadcast: false });
  return { transaction: signed.transaction };
}

/**
 * Signs a `yield-router` contract call with the connected wallet using a
 * sponsored transaction (the user never pays or sees an STX fee), hands the
 * signed-but-unsponsored transaction to /api/sponsor-tx to pay the fee and
 * broadcast, then polls for confirmation.
 */
async function submitSponsoredContractCall(
  functionName: 'deposit' | 'withdraw',
  functionArgs: ClarityValue[],
  { onPhase, onTxId, timeoutMs = DEFAULT_TIMEOUT_MS }: SubmitOptions,
  postConditions?: PostCondition[]
): Promise<TxOutcome> {
  if (!YIELD_ROUTER) {
    throw new Error('YieldRouter contract is not configured (NEXT_PUBLIC_YIELD_ROUTER_ADDRESS).');
  }

  onPhase?.('signing');
  let result: { transaction?: string; txid?: string };
  try {
    result = isXverseSelected()
      ? await signSponsoredWithXverse(functionName, functionArgs, postConditions)
      : await request('stx_callContract', {
          contract: toContractId(YIELD_ROUTER),
          functionName,
          functionArgs,
          network: NETWORK_NAME,
          sponsored: true,
          // The older routes have no declared post-conditions, so deny mode would
          // abort them.
          ...(postConditions
            ? { postConditions, postConditionMode: 'deny' as const }
            : { postConditionMode: 'allow' as const }),
        });
  } catch (err) {
    if (isWalletCancel(err)) return { status: 'cancelled' };
    throw err;
  }

  if (!result.transaction) {
    if (result.txid) {
      const walletTxid = result.txid;
      onPhase?.('confirming');
      return pollTxStatus(walletTxid, timeoutMs, () => onTxId?.(walletTxid));
    }
    throw new Error('Wallet did not return a signed transaction.');
  }

  onPhase?.('sponsoring');
  const txid = await sponsorAndBroadcast(result.transaction);

  onPhase?.('confirming');
  return pollTxStatus(txid, timeoutMs, () => onTxId?.(txid));
}

export async function submitDepositTx(
  owner: string,
  amountSats: number,
  strategyName: StrategyName,
  options: SubmitOptions = {}
): Promise<TxOutcome> {
  if (!SBTC_TOKEN) {
    throw new Error('sBTC token contract is not configured (NEXT_PUBLIC_SBTC_CONTRACT_ADDRESS).');
  }
  if (getRoute(strategyName)?.status !== 'live') {
    throw new Error('Deposits into this route are paused.');
  }
  if (!Number.isInteger(amountSats) || amountSats < MIN_DEPOSIT_SATS) {
    throw new Error(`The minimum deposit is ${MIN_DEPOSIT_SATS.toLocaleString('en-US')} sats (0.00001 BTC).`);
  }
  const strategy = STRATEGIES[strategyName];
  if (!strategy) {
    throw new Error(`Strategy contract for ${strategyName} is not configured.`);
  }

  return submitSponsoredContractCall(
    'deposit',
    [
      uintCV(amountSats),
      stringAsciiCV(strategyName),
      principalCV(toContractId(strategy)),
      principalCV(toContractId(SBTC_TOKEN)),
    ],
    options,
    strategyName === 'zest-v2' ? zestV2DepositLimits(owner, toContractId(strategy), amountSats) : undefined
  );
}

export async function submitWithdrawTx(
  positionId: number,
  strategyName: StrategyName,
  options: SubmitOptions = {}
): Promise<TxOutcome> {
  if (!SBTC_TOKEN) {
    throw new Error('sBTC token contract is not configured (NEXT_PUBLIC_SBTC_CONTRACT_ADDRESS).');
  }
  const strategy = STRATEGIES[strategyName];
  if (!strategy) {
    throw new Error(`Strategy contract for ${strategyName} is not configured.`);
  }

  // Oracle-priced routes (Zest) need a fresh Pyth update in the same tx, or the
  // protocol reverts. Fetch it right before submitting so it is not stale.
  let priceFeed: ClarityValue = noneCV();
  if (STRATEGIES_NEEDING_PRICE_FEED.has(strategyName)) {
    const bytes = await fetchPythPriceFeedBytes();
    priceFeed = someCV(bufferCV(bytes));
  }

  return submitSponsoredContractCall(
    'withdraw',
    [
      uintCV(positionId),
      principalCV(toContractId(strategy)),
      principalCV(toContractId(SBTC_TOKEN)),
      priceFeed,
    ],
    options,
    strategyName === 'zest-v2' ? zestV2WithdrawLimits(toContractId(strategy)) : undefined
  );
}
