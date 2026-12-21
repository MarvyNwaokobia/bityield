import Link from 'next/link';

/** Says plainly that this is a beta test of an unaudited contract, and what a tester can do. */
export function BetaNotice({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const feedbackUrl = process.env.NEXT_PUBLIC_FEEDBACK_FORM_URL;

  return (
    <div role="note" className={`rounded-2xl border border-amber-500/30 bg-amber-500/10 text-left ${compact ? 'px-4 py-3' : 'p-4'} ${className}`}>
      <p className="text-sm font-semibold text-amber-300">Beta test: our contract is not yet audited</p>
      <p className="mt-1 text-sm leading-relaxed text-zinc-300">
        {compact ? (
          'Deposit a small amount only, one you can afford to lose.'
        ) : (
          <>
            You are early. Test it with a small amount only, one you can afford to lose.{' '}
            {feedbackUrl && (
              <>
                <a href={feedbackUrl} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap text-bitcoin hover:underline">
                  Give feedback
                </a>
                {', and '}
              </>
            )}
            <Link href="/#waitlist" className="whitespace-nowrap text-bitcoin hover:underline">
              join the waitlist
            </Link>{' '}
            to get an email when the contract has been audited and is ready for regular use.
          </>
        )}
      </p>
    </div>
  );
}
