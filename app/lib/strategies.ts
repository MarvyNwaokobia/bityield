import type { StrategyName } from './stacks/network';

export type RouteStatus = 'live' | 'paused' | 'ended' | 'preview';

export interface StrategyOption {
  id: StrategyName;
  name: string;
  targetProtocol: string;
  risk: 'Low' | 'Medium';
  status: RouteStatus;
  desc: string;
  riskNote: string;
  /** Shown on an open position instead of a rate while the route is not live. */
  positionNote?: string;
  /** Set while withdrawals from this route are known to be failing. */
  withdrawWarning?: string;
  /** What the owner key can do to this route, where it differs from the default. */
  adminNote?: string;
}

export const STATUS_LABEL: Record<RouteStatus, string> = {
  live: 'Live',
  paused: 'Paused',
  ended: 'Ended',
  preview: 'Preview',
};

// Smallest deposit the app accepts, in sats (0.00001 BTC). The Zest V2 vault
// rounds down, so a tiny deposit can come back a sat short, and a 1 sat
// deposit is rejected by the strategy anyway. 1,000 sats is the size of the
// deposit and withdrawal tested on mainnet on 11 December 2026.
export const MIN_DEPOSIT_SATS = 1_000;

// Shows the Zest V2 route and accepts deposits into it. Opened after its first
// real deposit and withdrawal on mainnet (11 December 2026).
export const ZEST_V2_OPEN: boolean = true;

const ZEST_V2: StrategyOption = {
  id: 'zest-v2',
  name: 'Zest V2 Vault',
  targetProtocol: 'Zest Protocol',
  risk: 'Medium',
  status: 'live',
  desc: 'Supplies your sBTC to Zest’s V2 sBTC vault, where borrowers pay interest. The rate moves with borrowing demand and can be close to zero.',
  riskNote: 'Your sBTC is supplied to Zest’s V2 sBTC vault. If Zest pauses withdrawals or has lent out too much of the vault, a withdrawal fails without moving anything and can be retried. A loss inside Zest would reduce what you get back. The contracts are not independently audited.',
  adminNote: 'One owner key controls the router. This route’s contract gives the owner no way to move deposits, but the owner can change which contract the route points to, which would block withdrawals. The app signs with limits so that no other sBTC can leave your wallet.',
};

// Only a 'live' route accepts deposits. Marking one live again reopens the
// deposit flow across the app. Rates are never hardcoded here: they are read
// on-chain (see `getLiveApyPercent`) and shown only for live routes.
export const STRATEGY_OPTIONS: StrategyOption[] = [
  ...(ZEST_V2_OPEN ? [ZEST_V2] : []),
  {
    id: 'zest',
    name: 'Zest Lending',
    targetProtocol: 'Zest Protocol',
    risk: 'Low',
    status: 'paused',
    desc: 'Paused. This route supplies sBTC into Zest’s Stacks Market V1, which Zest has retired. It earns close to nothing.',
    riskNote: 'This route supplies sBTC into Zest’s Stacks Market V1, now retired by Zest. It is not accepting new deposits through BitYield, and the contracts are not independently audited.',
    positionNote: 'Earning close to nothing',
    withdrawWarning: 'Withdrawing from this older Zest route needs a price feed that is currently unavailable, so a withdrawal will usually fail. If it does, nothing moves and your deposit is untouched.',
  },
  {
    id: 'dual-stacking',
    name: 'Dual Stacking',
    targetProtocol: 'Stacks',
    risk: 'Low',
    status: 'ended',
    desc: 'Ended. The Dual Stacking program closed in September 2026. Our strategy had enrolled in an older rewards contract that had already stopped paying, so it never received rewards.',
    riskNote: 'This route no longer earns anything. Our strategy was enrolled in an older rewards contract that stopped paying in November 2025, and the Dual Stacking program itself closed in September 2026. Open positions can be withdrawn.',
    positionNote: 'Never earned rewards',
    withdrawWarning: 'This position has never earned any rewards, including before the Dual Stacking program ended. You can withdraw your full deposit.',
  },
  {
    id: 'hermetica',
    name: 'Hermetica Structured',
    targetProtocol: 'Hermetica',
    risk: 'Medium',
    status: 'preview',
    desc: 'Not open. A BitYield strategy contract that models Hermetica. It does not route to Hermetica, and its fixed rate is not funded.',
    riskNote: 'Preview strategy only. It does not route to Hermetica, and the contract holds no reserve to pay its fixed rate.',
    positionNote: 'Preview route',
  },
];

export const DEPOSITS_OPEN = STRATEGY_OPTIONS.some((o) => o.status === 'live');

export function getRoute(id: string): StrategyOption | undefined {
  return STRATEGY_OPTIONS.find((o) => o.id === id);
}
