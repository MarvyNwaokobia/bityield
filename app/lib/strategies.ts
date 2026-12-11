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
}

export const STATUS_LABEL: Record<RouteStatus, string> = {
  live: 'Live',
  paused: 'Paused',
  ended: 'Ended',
  preview: 'Preview',
};

// Only a 'live' route accepts deposits. Marking one live again reopens the
// deposit flow across the app. Rates are never hardcoded here: they are read
// on-chain (see `getLiveApyPercent`) and shown only for live routes.
export const STRATEGY_OPTIONS: StrategyOption[] = [
  {
    id: 'zest',
    name: 'Zest Lending',
    targetProtocol: 'Zest Protocol',
    risk: 'Low',
    status: 'paused',
    desc: 'Paused. This route supplies sBTC into Zest’s Stacks Market V1, which Zest has retired. It earns close to nothing.',
    riskNote: 'This route supplies sBTC into Zest’s Stacks Market V1, now retired by Zest. It is not accepting new deposits through BitYield, and the contracts are not independently audited.',
    positionNote: 'Earning close to nothing',
    withdrawWarning: 'Zest withdrawals are failing right now because the price update this route needs is unavailable. Your sBTC stays in the position while we fix it.',
  },
  {
    id: 'dual-stacking',
    name: 'Dual Stacking',
    targetProtocol: 'Stacks',
    risk: 'Low',
    status: 'ended',
    desc: 'Ended. The Dual Stacking program closed in September 2026. Our strategy had enrolled in an older rewards contract that had already stopped paying, so it never received rewards.',
    riskNote: 'This route no longer earns anything. Our strategy was enrolled in an older rewards contract that stopped paying in November 2025, and the Dual Stacking program itself closed in September 2026. Open positions can be withdrawn.',
    positionNote: 'Not earning',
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
