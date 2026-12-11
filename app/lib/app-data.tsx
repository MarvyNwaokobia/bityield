'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useWallet } from '@/lib/stacks/wallet';
import { getSbtcBalanceSats } from '@/lib/stacks/balances';
import { getOpenRouteRates, getPositions, positionValueSats, type Position } from '@/lib/stacks/contract';
import { STRATEGY_OPTIONS } from '@/lib/strategies';
import { fetchUserActivity, type RouterTx } from '@/lib/stacks/analytics';
import type { StrategyName } from '@/lib/stacks/network';

interface AppData {
  balanceSats: bigint | null;
  balanceError: boolean;
  balanceRetrying: boolean;
  positions: Position[] | null;
  activity: RouterTx[] | null;
  /** Highest rate among routes open for deposits, or null when there is none to quote. */
  bestApy: number | null;
  liveApy: Partial<Record<StrategyName, number>>;
  earningSats: bigint;
  accruedYieldSats: bigint;
  totalSats: bigint;
  loading: boolean;
  retryBalance: () => Promise<void>;
  refresh: () => Promise<void>;
  positionsError: boolean;
  activityError: boolean;
  retryPositions: () => Promise<void>;
  retryActivity: () => Promise<void>;
}

const AppDataContext = createContext<AppData | null>(null);

/**
 * Loads balance, positions, activity and live rates once for the whole signed-in
 * app, so switching tabs never re-fires the Hiro read burst.
 */
export function AppDataProvider({ children }: { children: ReactNode }) {
  const { address } = useWallet();
  const [balanceRaw, setBalanceSats] = useState<bigint | null>(null);
  const [balanceError, setBalanceError] = useState(false);
  const [balanceRetrying, setBalanceRetrying] = useState(false);
  const [positionsRaw, setPositions] = useState<Position[] | null>(null);
  const [activityRaw, setActivity] = useState<RouterTx[] | null>(null);
  const [positionsError, setPositionsError] = useState(false);
  const [activityError, setActivityError] = useState(false);
  const [liveApy, setLiveApy] = useState<Partial<Record<StrategyName, number>>>({});

  // Retries only the balance read. A full refresh fans out into a dozen-plus
  // parallel Hiro calls, and repeated clicks compounded the rate limiting.
  const retryBalance = useCallback(async () => {
    if (!address || balanceRetrying) return;
    setBalanceRetrying(true);
    setBalanceError(false);
    try {
      setBalanceSats(await getSbtcBalanceSats(address));
    } catch {
      setBalanceSats(null);
      setBalanceError(true);
    } finally {
      setBalanceRetrying(false);
    }
  }, [address, balanceRetrying]);

  // A failed read must never look like an empty account, so each keeps its own
  // error flag. Retrying one does not re-fire the others.
  const loadPositions = useCallback(async () => {
    if (!address) return;
    setPositionsError(false);
    try {
      setPositions(await getPositions(address));
    } catch {
      setPositions(null);
      setPositionsError(true);
    }
  }, [address]);

  const loadActivity = useCallback(async () => {
    if (!address) return;
    setActivityError(false);
    try {
      setActivity(await fetchUserActivity(address));
    } catch {
      setActivity(null);
      setActivityError(true);
    }
  }, [address]);

  const refresh = useCallback(async () => {
    if (!address) return;
    setBalanceError(false);
    // Positions and history must render even if the balance read fails.
    await Promise.all([loadPositions(), loadActivity()]);
    try {
      setBalanceSats(await getSbtcBalanceSats(address));
    } catch {
      setBalanceSats(null);
      setBalanceError(true);
    }
  }, [address, loadPositions, loadActivity]);

  useEffect(() => {
    if (!address) return;
    (async () => {
      await refresh();
    })();
  }, [address, refresh]);

  useEffect(() => {
    getOpenRouteRates().then(setLiveApy);
  }, []);

  const value = useMemo<AppData>(() => {
    // Signed out (or switched away): never show a previous wallet's data.
    const positions = address ? positionsRaw : null;
    const activity = address ? activityRaw : null;
    const balanceSats = address ? balanceRaw : null;
    const earningSats = (positions ?? []).reduce((s, p) => s + positionValueSats(p), 0n);
    const accruedYieldSats = (positions ?? []).reduce((s, p) => s + p.accruedYieldSats, 0n);
    const openRates = STRATEGY_OPTIONS.filter((o) => o.status === 'live')
      .map((o) => liveApy[o.id])
      .filter((r): r is number => r !== undefined);
    const bestApy = openRates.length > 0 ? Math.max(...openRates) : null;
    return {
      balanceSats,
      balanceError,
      balanceRetrying,
      positions,
      activity,
      positionsError: !!address && positionsError,
      activityError: !!address && activityError,
      bestApy,
      liveApy,
      earningSats,
      accruedYieldSats,
      totalSats: (balanceSats ?? 0n) + earningSats,
      loading: !!address && ((balanceSats === null && !balanceError) || (positions === null && !positionsError)),
      retryBalance,
      retryPositions: loadPositions,
      retryActivity: loadActivity,
      refresh,
    };
  }, [address, balanceRaw, balanceError, balanceRetrying, positionsRaw, activityRaw, positionsError, activityError, liveApy, retryBalance, loadPositions, loadActivity, refresh]);

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppData {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used within AppDataProvider');
  return ctx;
}
