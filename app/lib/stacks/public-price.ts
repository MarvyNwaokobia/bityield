// SERVER-ONLY. A fallback source for the signed Pyth Lazer update that a Zest V1
// withdraw must carry, used when our own Pyth key cannot supply one.
//
// Zest V2 users post signed updates on-chain with their transactions. The V1
// oracle (stx-btc-oracle-v1-7) accepts any correctly signed update less than
// 360 seconds old, whoever submits it, so a recent one can be reused. One that
// is fresh enough exists only part of the time.
//
// This exists to let remaining V1 positions be withdrawn. Remove it together
// with the V1 route; do not build new routes on it.
import { hiroFetch } from './hiro-server';
import { HIRO_API_URL } from './network';

const SOURCE_CONTRACT = 'SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7.v0-8-market';

// The oracle allows 360s. The rest is left for wallet signing and inclusion.
const MAX_AGE_SECONDS = 240;

// "evm" envelope: magic(4) signature(65) length(2), then the payload:
// magic(4) timestamp(8, microseconds) channel(1) feed count(1) first feed id(4).
const ENVELOPE = /0x(2a22999a[0-9a-f]+)/g;
const TIMESTAMP_AT = 75;
const CHANNEL_AT = 83;
const FIRST_FEED_AT = 85;
const BTC_FEED_ID = 1;

interface ListedTx {
  transaction?: ListedTx;
  tx_id: string;
  status: string;
  block?: { time?: number };
}

/** Age in seconds if the bytes are a BTC update the V1 oracle accepts, else null. */
function usableAge(bytes: Buffer, nowSeconds: number): number | null {
  if (bytes.length < FIRST_FEED_AT + 4) return null;
  const channel = bytes.readUInt8(CHANNEL_AT);
  if (channel !== 3 && channel !== 4) return null;
  if (bytes.readUInt32BE(FIRST_FEED_AT) !== BTC_FEED_ID) return null;
  return nowSeconds - Number(bytes.readBigUInt64BE(TIMESTAMP_AT) / 1_000_000n);
}

async function getJson<T>(path: string): Promise<T | null> {
  const res = await hiroFetch(`${HIRO_API_URL}${path}`, { cache: 'no-store' });
  return res.ok ? ((await res.json()) as T) : null;
}

/** The newest reusable update as hex, or null if none is fresh enough right now. */
export async function findPublicPriceUpdate(nowSeconds = Math.floor(Date.now() / 1000)): Promise<string | null> {
  const list = await getJson<{ results: ListedTx[] }>(
    `/extended/v3/principals/${SOURCE_CONTRACT}/transactions?limit=50`
  );
  if (!list) return null;

  const recent = list.results
    .map((r) => r.transaction ?? r)
    .filter((t) => {
      const age = nowSeconds - (t.block?.time ?? 0);
      return t.status === 'success' && age >= -60 && age <= MAX_AGE_SECONDS;
    });

  for (const tx of recent) {
    const full = await getJson<{ contract_call?: { function_args?: { repr: string }[] } }>(
      `/extended/v3/transactions/${tx.tx_id}?include=function_args`
    );
    for (const arg of full?.contract_call?.function_args ?? []) {
      for (const match of arg.repr.matchAll(ENVELOPE)) {
        const age = usableAge(Buffer.from(match[1], 'hex'), nowSeconds);
        if (age !== null && age <= MAX_AGE_SECONDS) return match[1];
      }
    }
  }
  return null;
}
