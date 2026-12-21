/**
 * Closed-beta funnel event logging.
 *
 * Deliberately mirrors the waitlist backend-agnostic pattern (see
 * lib/waitlist.ts): the API route only ever calls `logBetaEvent`, so plugging
 * in a real destination (a Google Sheet via Apps Script/Zapier, or anything
 * else that accepts a JSON POST) is an env var change, nothing else.
 *
 * Resolution order:
 *   1. Generic webhook (BETA_EVENTS_WEBHOOK_URL) — Zapier / Make / Sheets / custom
 *   2. Local file       (development only)
 *
 * Unlike the waitlist, an unconfigured destination in production does not
 * error the caller — a dropped analytics event must never surface to a real
 * beta user as a broken deposit flow.
 */

export type BetaEventType =
  | 'visit'
  | 'wallet_connected'
  | 'deposit_attempted'
  | 'deposit_completed'
  | 'deposit_failed'
  | 'withdraw_attempted'
  | 'withdraw_completed'
  | 'withdraw_failed';

export interface BetaEvent {
  type: BetaEventType;
  // Original fields (unchanged): the per-invitee ref code as captured in the
  // browser, the wallet, the deposit details, the txid, and the server timestamp.
  wallet?: string;
  ref?: string;
  strategy?: string;
  amountSats?: number;
  txid?: string;
  at: string;

  // Added for the Nov 30 review. All optional, all additive.
  positionId?: number;
  reason?: string; // *_failed events: 'cancelled' | 'timeout' | 'failed: <status>' | 'error: <message>'
  visitId?: string; // visit events only: a one-off random id for that visit, never stored in the browser
  clientAt?: string; // browser clock, for comparison with the server `at`
  path?: string;
  firstSeenAt?: string; // first-touch attribution, written once per browser
  firstRef?: string;
  firstReferrer?: string;
  firstUtmSource?: string;
  firstUtmMedium?: string;
  firstUtmCampaign?: string;
  isReturning?: boolean; // visit events
  visitCount?: number; // visit events: sessions so far in this browser (a counter, not an id)
  landingPath?: string;
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;

  // Server-observed, never taken from the client.
  country?: string; // coarse, from the platform header; no IP address is stored
  /** The request body exactly as received, so the log can be audited unedited. */
  raw?: string;
}

export async function logBetaEvent(event: BetaEvent): Promise<void> {
  const webhook = process.env.BETA_EVENTS_WEBHOOK_URL;
  if (webhook) return logViaWebhook(event, webhook);

  if (process.env.NODE_ENV !== 'production') return logToLocalFile(event);

  console.warn('[beta-event] no BETA_EVENTS_WEBHOOK_URL configured; event dropped', event.type);
}

async function logViaWebhook(event: BetaEvent, url: string): Promise<void> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
    });
    if (!res.ok) console.error('[beta-event] webhook rejected the event', res.status);
  } catch (err) {
    console.error('[beta-event] webhook request failed', err);
  }
}

/** Development convenience so the funnel is testable without provisioning anything. */
async function logToLocalFile(event: BetaEvent): Promise<void> {
  try {
    const { appendFile } = await import('node:fs/promises');
    await appendFile(`${process.cwd()}/.beta-events.local.jsonl`, `${JSON.stringify(event)}\n`, 'utf8');
  } catch (err) {
    console.error('[beta-event] local file write failed', err);
  }
}
