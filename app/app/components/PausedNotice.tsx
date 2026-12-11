import Link from 'next/link';
import { DEPOSITS_OPEN } from '@/lib/strategies';

/** Why deposits are closed and what holders can still do. Renders nothing once a route is live. */
export function PausedNotice({ className = '' }: { className?: string }) {
  if (DEPOSITS_OPEN) return null;
  return (
    <div role="status" className={`rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 text-left ${className}`}>
      <p className="text-sm font-semibold text-amber-400">Deposits are paused</p>
      <p className="mt-1 text-sm leading-relaxed text-zinc-400">
        Neither yield route is earning right now: Dual Stacking has ended and the Zest market we used is retired. Dual
        Stacking positions can be withdrawn. Zest withdrawals are temporarily unavailable.{' '}
        <Link href="/docs#yield-routes" className="whitespace-nowrap text-bitcoin hover:underline">
          Details →
        </Link>
      </p>
    </div>
  );
}
