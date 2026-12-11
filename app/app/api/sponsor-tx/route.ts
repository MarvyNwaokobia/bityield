import { NextResponse } from 'next/server';
import { broadcastTransaction, deserializeTransaction, sponsorTransaction } from '@stacks/transactions';
import { network } from '@/lib/stacks/network';
import { hiroClient } from '@/lib/stacks/hiro-server';
import { MAX_SERIALIZED_TX_CHARS, sponsorRefusal } from '@/lib/stacks/sponsor-policy';

export async function POST(request: Request) {
  const sponsorKey = process.env.SPONSOR_PRIVATE_KEY;
  if (!sponsorKey) {
    return NextResponse.json(
      { error: 'Fee sponsorship is not configured on this server (SPONSOR_PRIVATE_KEY is unset).' },
      { status: 500 }
    );
  }

  const body: { serializedTx?: unknown } | null = await request.json().catch(() => null);
  const serializedTx = body?.serializedTx;
  if (typeof serializedTx !== 'string' || !serializedTx) {
    return NextResponse.json({ error: 'Missing serializedTx.' }, { status: 400 });
  }
  if (serializedTx.length > MAX_SERIALIZED_TX_CHARS) {
    return NextResponse.json({ error: 'Transaction is too large to sponsor.' }, { status: 403 });
  }

  let transaction;
  try {
    transaction = deserializeTransaction(serializedTx);
  } catch {
    return NextResponse.json({ error: 'Could not read the transaction.' }, { status: 400 });
  }

  try {
    const refusal = await sponsorRefusal(transaction);
    if (refusal) {
      return NextResponse.json({ error: refusal }, { status: 403 });
    }

    const sponsoredTx = await sponsorTransaction({
      transaction,
      sponsorPrivateKey: sponsorKey,
      network,
      client: hiroClient(),
    });

    const result = await broadcastTransaction({ transaction: sponsoredTx, network, client: hiroClient() });
    if ('error' in result) {
      const reason = 'reason_data' in result && result.reason_data && 'message' in result.reason_data
        ? result.reason_data.message
        : result.reason;
      return NextResponse.json({ error: `${result.error}: ${reason}` }, { status: 400 });
    }

    return NextResponse.json({ txid: result.txid });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to sponsor transaction.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
