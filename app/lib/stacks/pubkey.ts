// The wallet's STX public key, remembered per address. @stacks/connect drops the
// public key from what it stores, but building a transaction for the wallet to
// sign (see tx.ts) needs it, so it is kept here when the wallet reports it.
import { request } from '@stacks/connect';

const KEY_PREFIX = 'bityield:stx-pubkey:';

interface AddressLike {
  address: string;
  publicKey?: string;
}

/** Remember the public key of the STX address in a wallet's address list. */
export function rememberStxPublicKey(addresses: readonly AddressLike[] | undefined): void {
  const entry = addresses?.find((a) => a.address.startsWith('S') && a.publicKey);
  if (!entry?.publicKey) return;
  try {
    localStorage.setItem(KEY_PREFIX + entry.address, entry.publicKey);
  } catch {
    // Storage unavailable: it is asked from the wallet again when needed.
  }
}

/** The public key for `address`: remembered at connect time, else asked from the wallet. */
export async function getStxPublicKey(address: string): Promise<string> {
  try {
    const saved = localStorage.getItem(KEY_PREFIX + address);
    if (saved) return saved;
  } catch {
    // fall through to asking the wallet
  }
  const { addresses } = await request('getAddresses');
  rememberStxPublicKey(addresses);
  const entry = addresses.find((a) => a.address === address && a.publicKey);
  if (!entry?.publicKey) throw new Error('Your wallet did not share its public key. Reconnect it and try again.');
  return entry.publicKey;
}
