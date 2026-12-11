import { HIRO_API_URL, SBTC_ASSET_ID, SBTC_TOKEN } from './network';

/**
 * Reads the user's sBTC balance in sats.
 *
 * Uses the Hiro REST API, which returns balances as plain JSON: no Clarity
 * deserialization and no dependency on `@stacks/transactions` at runtime. An
 * earlier version called the token contract's SIP-010 `get-balance` via
 * `fetchCallReadOnlyFunction`, but the `ClarityType` enum that path relies on
 * gets tree-shaken out of the production bundle, so the read silently returned 0.
 *
 * Returns 0n when the token contract isn't configured, or when the wallet
 * genuinely holds no sBTC. Throws when the read itself fails, so callers can tell
 * "empty wallet" apart from "couldn't load" and never falsely claim the user has
 * no sBTC.
 */
export async function getSbtcBalanceSats(address: string): Promise<bigint> {
  if (!SBTC_TOKEN) return 0n;

  const res = await fetch(`${HIRO_API_URL}/extended/v3/principals/${address}/balances/ft/${SBTC_ASSET_ID}`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Balance read failed: ${res.status} ${res.statusText}`);
  }

  const data: { balance?: string } = await res.json();
  if (typeof data.balance !== 'string') {
    throw new Error('Balance read failed: unexpected response.');
  }
  return BigInt(data.balance);
}
