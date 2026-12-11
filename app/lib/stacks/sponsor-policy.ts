// SERVER-ONLY. Decides which signed transactions the sponsor wallet pays for.
//
// The sponsor pays the fee even when a call aborts on-chain, so naming the right
// contract is not enough: calls that are bound to fail are refused too.
import {
  AuthType,
  PayloadType,
  addressFromVersionHash,
  addressHashModeToVersion,
  addressToString,
  fetchCallReadOnlyFunction,
  principalCV,
  uintCV,
  type ClarityValue,
  type StacksTransactionWire,
} from '@stacks/transactions';
import { CT, cvType } from './clarity-runtime';
import { hiroClient, hiroFetch } from './hiro-server';
import {
  HIRO_API_URL,
  SBTC_TOKEN,
  STRATEGIES,
  STRATEGIES_NEEDING_PRICE_FEED,
  YIELD_ROUTER,
  network,
  toContractId,
  type ContractRef,
  type StrategyName,
} from './network';
import { getRoute } from '@/lib/strategies';

// A deposit or withdraw serializes to well under 1 KB. A larger one is padded,
// which raises the fee.
export const MAX_SERIALIZED_TX_CHARS = 4_000;

export interface ChainReads {
  /** The strategy name of `owner`'s open position `id`, or null if there is none. */
  openPositionStrategy(owner: string, id: bigint): Promise<string | null>;
  sbtcBalance(owner: string): Promise<bigint>;
  /** The nonce of the next transaction `owner` can have mined. */
  nextNonce(owner: string): Promise<bigint>;
}

async function readOnly(contract: ContractRef, functionName: string, functionArgs: ClarityValue[], sender: string) {
  return fetchCallReadOnlyFunction({
    contractAddress: contract.address,
    contractName: contract.name,
    functionName,
    functionArgs,
    senderAddress: sender,
    network,
    client: hiroClient(),
  });
}

const chainReads: ChainReads = {
  async openPositionStrategy(owner, id) {
    const result = await readOnly(YIELD_ROUTER!, 'get-position', [principalCV(owner), uintCV(id)], owner);
    if (cvType(result) !== CT.some) return null;
    const position = (result as unknown as { value: { value: Record<string, ClarityValue> } }).value.value;
    if (cvType(position.closed) !== CT.false) return null;
    return (position.strategy as unknown as { value: string }).value;
  },
  async sbtcBalance(owner) {
    const result = await readOnly(SBTC_TOKEN!, 'get-balance', [principalCV(owner)], owner);
    if (cvType(result) !== CT.ok) throw new Error('Could not read the sBTC balance.');
    return BigInt((result as unknown as { value: { value: bigint | string } }).value.value);
  },
  async nextNonce(owner) {
    const res = await hiroFetch(`${HIRO_API_URL}/v2/accounts/${owner}?proof=0`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Could not read the account (${res.status}).`);
    return BigInt(((await res.json()) as { nonce: number }).nonce);
  },
};

function contractArg(arg: ClarityValue | undefined): string | null {
  return arg?.type === 'contract' ? arg.value : null;
}

function isContract(arg: ClarityValue | undefined, ref: ContractRef | null | undefined): boolean {
  return !!ref && contractArg(arg) === toContractId(ref);
}

const NOT_SPONSORED = 'Only BitYield deposits and withdrawals are sponsored.';

/** Why the sponsor will not pay for `tx`, or null if it will. */
export async function sponsorRefusal(
  tx: StacksTransactionWire,
  chain: ChainReads = chainReads
): Promise<string | null> {
  if (!YIELD_ROUTER || !SBTC_TOKEN) return 'The app contracts are not configured on this server.';

  const { auth, payload } = tx;
  if (auth.authType !== AuthType.Sponsored || tx.chainId !== network.chainId) return NOT_SPONSORED;
  if (payload.payloadType !== PayloadType.ContractCall) return NOT_SPONSORED;

  const target = `${addressToString(payload.contractAddress)}.${payload.contractName.content}`;
  if (target !== toContractId(YIELD_ROUTER)) return NOT_SPONSORED;

  const { hashMode, signer, nonce } = auth.spendingCondition;
  const owner = addressToString(
    addressFromVersionHash(addressHashModeToVersion(hashMode, network), signer)
  );
  const args = payload.functionArgs;
  const functionName = payload.functionName.content;

  if (functionName === 'withdraw') {
    const [id, strategy, token, priceFeed] = args;
    if (args.length !== 4 || id?.type !== 'uint' || !isContract(token, SBTC_TOKEN)) return NOT_SPONSORED;

    const name = await chain.openPositionStrategy(owner, BigInt(id.value));
    if (name === null) return 'This wallet has no open position with that number.';
    if (!isContract(strategy, STRATEGIES[name as StrategyName])) return NOT_SPONSORED;

    const wantsPrice = STRATEGIES_NEEDING_PRICE_FEED.has(name as StrategyName);
    if (priceFeed?.type !== (wantsPrice ? 'some' : 'none')) return NOT_SPONSORED;
  } else if (functionName === 'deposit') {
    const [amount, name, strategy, token] = args;
    if (args.length !== 4 || amount?.type !== 'uint' || name?.type !== 'ascii') return NOT_SPONSORED;
    if (!isContract(token, SBTC_TOKEN)) return NOT_SPONSORED;
    if (getRoute(name.value)?.status !== 'live') return 'Deposits into this route are paused.';
    if (!isContract(strategy, STRATEGIES[name.value as StrategyName])) return NOT_SPONSORED;

    const sats = BigInt(amount.value);
    if (sats === 0n || (await chain.sbtcBalance(owner)) < sats) return 'Not enough sBTC for this deposit.';
  } else {
    return NOT_SPONSORED;
  }

  // One sponsored transaction in flight per wallet.
  if (nonce !== (await chain.nextNonce(owner))) {
    return 'This wallet has a transaction still pending. Wait for it to confirm, then try again.';
  }
  return null;
}
