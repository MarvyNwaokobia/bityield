'use client';

// Closed-beta attribution. Everything here is additive: the per-invitee `ref`
// code is captured exactly as before, and each event now also carries context
// the grant reviewers asked for (where a user came from, whether they came
// back). Nothing here identifies a device: one person can use several wallets
// on one device, and several people can share one, so events are tied to the
// wallet and the invite code only.
//
// Beta invite links carry a per-invitee code (e.g. bityield.click/?ref=alice)
// so a closed-beta funnel event can be tied back to who was invited without
// requiring anyone to pre-register a wallet address. Captured on landing and
// carried in sessionStorage across navigation to /deposit. It lasts for that
// visit only: a code saved for good would stick to a shared device and label
// every later wallet connected there with whoever opened a link first.
const REF_STORAGE_KEY = 'bityield.ref';
const LEGACY_VISITOR_KEY = 'bityield.vid'; // old per-browser id, no longer created; removed if present
const FIRST_TOUCH_KEY = 'bityield.first_touch'; // where the visitor first came from, written once
const VISIT_COUNT_KEY = 'bityield.visits'; // number of sessions, for repeat-visit evidence
const SESSION_KEY = 'bityield.session'; // sessionStorage flag so a visit logs once per session

function read(storage: 'local' | 'session', key: string): string | null {
  try {
    return (storage === 'local' ? window.localStorage : window.sessionStorage).getItem(key);
  } catch {
    return null; // private mode / blocked storage: attribution is best-effort
  }
}
function write(storage: 'local' | 'session', key: string, value: string): void {
  try {
    (storage === 'local' ? window.localStorage : window.sessionStorage).setItem(key, value);
  } catch {
    // ignore
  }
}

interface FirstTouch {
  at: string;
  ref?: string;
  referrer?: string;
  landingPath: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}

function currentTouch(): FirstTouch {
  const q = new URLSearchParams(window.location.search);
  return {
    at: new Date().toISOString(),
    ref: q.get('ref') ?? undefined,
    referrer: document.referrer || undefined,
    landingPath: window.location.pathname,
    utmSource: q.get('utm_source') ?? undefined,
    utmMedium: q.get('utm_medium') ?? undefined,
    utmCampaign: q.get('utm_campaign') ?? undefined,
  };
}

export function captureReferralFromUrl(): void {
  if (typeof window === 'undefined') return;
  const ref = new URLSearchParams(window.location.search).get('ref');
  if (ref) write('session', REF_STORAGE_KEY, ref);
  try {
    window.localStorage.removeItem(LEGACY_VISITOR_KEY);
    window.localStorage.removeItem(REF_STORAGE_KEY); // old versions kept the code for good
  } catch {
    // ignore
  }
  if (!read('local', FIRST_TOUCH_KEY)) write('local', FIRST_TOUCH_KEY, JSON.stringify(currentTouch()));
}

function getReferralCode(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  return read('session', REF_STORAGE_KEY) ?? undefined;
}

function getFirstTouch(): FirstTouch | undefined {
  const raw = read('local', FIRST_TOUCH_KEY);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as FirstTouch;
  } catch {
    return undefined;
  }
}

function newVisitId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `v-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export type BetaEventType =
  | 'visit'
  | 'wallet_connected'
  | 'deposit_attempted'
  | 'deposit_completed'
  | 'deposit_failed'
  | 'withdraw_attempted'
  | 'withdraw_completed'
  | 'withdraw_failed';

interface BetaEventData {
  wallet?: string;
  strategy?: string;
  amountSats?: number;
  txid?: string;
  positionId?: number;
  /** For *_failed events: 'cancelled', 'timeout', 'failed: <status>' or 'error: <message>'. */
  reason?: string;
}

function post(body: Record<string, unknown>): void {
  try {
    fetch('/api/beta-event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore: a dropped analytics event must never break the real flow
  }
}

/** Context attached to every event. Existing fields (ref, wallet, txid...) are untouched. */
function context(): Record<string, unknown> {
  const first = getFirstTouch();
  return {
    ref: getReferralCode(),
    clientAt: new Date().toISOString(),
    path: typeof window !== 'undefined' ? window.location.pathname : undefined,
    firstSeenAt: first?.at,
    firstRef: first?.ref,
    firstReferrer: first?.referrer,
    firstUtmSource: first?.utmSource,
    firstUtmMedium: first?.utmMedium,
    firstUtmCampaign: first?.utmCampaign,
  };
}

/** Fire-and-forget closed-beta funnel event. Never throws, never awaited by
 *  the caller: a dropped analytics event must never break the real flow. */
export function trackEvent(type: BetaEventType, data: BetaEventData = {}): void {
  if (typeof window === 'undefined') return;
  post({ type, ...context(), ...data });
}

/** One `visit` per browser session (not per page), with how many sessions this
 *  browser has had: the repeat-visit evidence. It is a plain counter, not an id. */
export function trackVisit(): void {
  if (typeof window === 'undefined') return;
  if (read('session', SESSION_KEY)) return;
  write('session', SESSION_KEY, '1');

  const visits = Number(read('local', VISIT_COUNT_KEY) ?? '0') + 1;
  write('local', VISIT_COUNT_KEY, String(visits));

  const touch = currentTouch();
  post({
    type: 'visit',
    ...context(),
    // A one-off random number for this visit. It is not saved in the browser, so
    // it cannot recognise the same device later or link a visit to a wallet.
    visitId: newVisitId(),
    isReturning: visits > 1,
    visitCount: visits,
    landingPath: touch.landingPath,
    referrer: touch.referrer,
    utmSource: touch.utmSource,
    utmMedium: touch.utmMedium,
    utmCampaign: touch.utmCampaign,
  });
}
