import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Logo } from '../components/Logo';
import { ConnectWalletButton } from '../components/ConnectWalletButton';
import { PrimaryLinkButton } from '../components/Button';
import { DocsToc } from '../components/DocsToc';
import { PausedNotice } from '../components/PausedNotice';
import { ZEST_V2_OPEN } from '@/lib/strategies';

export const metadata: Metadata = {
  title: 'Documentation · BitYield',
  description:
    'Get started with BitYield: connect a wallet, get sBTC, deposit into a yield route, track your position, and withdraw. Plus how routing, fees, and self-custody work.',
};

const TOC: { id: string; label: string }[] = [
  { id: 'introduction', label: 'Introduction' },
  { id: 'how-it-works', label: 'How it works' },
  { id: 'get-started', label: 'Get started' },
  { id: 'yield-routes', label: 'Yield routes' },
  { id: 'fees', label: 'Fees and gas' },
  { id: 'security', label: 'Security and custody' },
  { id: 'verify', label: 'Verify on-chain' },
  { id: 'faq', label: 'FAQ' },
  { id: 'resources', label: 'Resources' },
];

function Pill({ tone, children }: { tone: 'soon' | 'preview'; children: ReactNode }) {
  const styles = {
    soon: 'bg-zinc-500/10 text-zinc-400 border-zinc-500/20',
    preview: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  }[tone];
  return (
    <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider border ${styles}`}>
      {children}
    </span>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-28 border-t border-zinc-800/60 pt-12 first:border-t-0 first:pt-0">
      <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight mb-5">{title}</h2>
      <div className="space-y-4 text-zinc-400 leading-relaxed">{children}</div>
    </section>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-4">
      <div className="shrink-0 w-8 h-8 rounded-full bg-bitcoin/10 border border-bitcoin/25 text-bitcoin font-bold flex items-center justify-center tabular-nums">
        {n}
      </div>
      <div className="space-y-1.5 pt-0.5">
        <h3 className="font-semibold text-white">{title}</h3>
        <div className="text-sm text-zinc-400 leading-relaxed space-y-2">{children}</div>
      </div>
    </div>
  );
}

function Callout({ tone = 'note', children }: { tone?: 'note' | 'warn'; children: ReactNode }) {
  const border = tone === 'warn' ? 'border-amber-500/25' : 'border-zinc-800';
  return (
    <div className={`bg-zinc-950 border ${border} rounded-xl p-4 text-sm text-zinc-400 leading-relaxed`}>
      {children}
    </div>
  );
}

function Mono({ children }: { children: ReactNode }) {
  return (
    <code className="font-mono text-[12px] text-zinc-300 bg-black border border-zinc-800 rounded px-1.5 py-0.5 break-all">
      {children}
    </code>
  );
}

export default function DocsPage() {
  return (
    <div className="bg-[#0a0a0a] text-white min-h-screen">
      <nav className="fixed top-0 inset-x-0 z-50 px-6 py-4 flex items-center justify-between border-b border-zinc-800/50 bg-[#0a0a0a]/80 backdrop-blur-md">
        <Logo />
        <div className="flex items-center gap-3 sm:gap-6">
          <Link href="/#waitlist" className="hidden md:block text-sm text-zinc-400 hover:text-white transition-colors">Waitlist</Link>
          <Link href="/proof" className="hidden sm:block text-sm text-zinc-400 hover:text-white transition-colors">Proof</Link>
          <Link href="/docs" className="hidden sm:block text-sm text-white transition-colors">Docs</Link>
          <ConnectWalletButton />
          <span className="hidden sm:inline-flex">
            <PrimaryLinkButton href="/dashboard" className="px-5 py-2 text-sm">Launch App</PrimaryLinkButton>
          </span>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-6 pt-32 pb-24">
        <header className="mb-14">
          <p className="text-bitcoin text-xs uppercase tracking-widest font-mono mb-3">Documentation</p>
          <h1 className="font-display text-4xl md:text-5xl font-bold tracking-tight mb-4">
            Get started with BitYield
          </h1>
          <p className="text-zinc-400 text-lg max-w-2xl leading-relaxed">
            BitYield is built to put your Bitcoin to work in under two minutes, with no prior
            knowledge of Stacks, sBTC, or DeFi. This guide covers everything from connecting a wallet
            to how routing, fees, and self-custody work under the hood.
          </p>
          <PausedNotice className="mt-6 max-w-2xl" />
        </header>

        <div className="grid lg:grid-cols-[210px_1fr] gap-12">
          {/* Table of contents */}
          <aside className="hidden lg:block">
            <div className="sticky top-28">
              <p className="text-zinc-500 text-xs uppercase tracking-widest mb-3">On this page</p>
              <DocsToc items={TOC} />
            </div>
          </aside>

          {/* Content */}
          <div className="space-y-12 min-w-0">
            <Section id="introduction" title="Introduction">
              <p>
                Most Bitcoin earns nothing. The paths that do exist usually ask you to bridge your
                BTC to another chain, wrap it into a token you do not recognise, learn a DeFi
                interface, or pay gas in a token you do not hold. BitYield removes all of that.
              </p>
              <p>
                You connect a wallet, deposit sBTC (a 1:1 Bitcoin-backed asset), pick a yield route,
                and confirm. Until you deposit, your sBTC stays under your own keys. Every
                transaction fee is sponsored, so you never need to hold or spend STX.
              </p>
            </Section>

            <Section id="how-it-works" title="How it works">
              <p>The experience is four steps:</p>
              <p className="font-mono text-sm text-zinc-300 bg-black border border-zinc-800 rounded-xl p-4">
                Connect wallet → See your Bitcoin → Choose a yield route → One tap to deploy
              </p>
              <p>Three things about Stacks make this possible:</p>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <span className="text-zinc-300 font-medium">Your Bitcoin stays Bitcoin.</span> sBTC
                  is backed 1:1 by real BTC held by the sBTC signers on Bitcoin L1. You hold it under
                  your own keys until you deposit, and BitYield runs no bridge of its own.
                </li>
                <li>
                  <span className="text-zinc-300 font-medium">The yield is real and on-chain.</span>{' '}
                  Stacks hosts protocols that pay Bitcoin-denominated yield. Rates move with each
                  protocol and can be close to zero.
                </li>
                <li>
                  <span className="text-zinc-300 font-medium">The friction is removed.</span> BitYield
                  sponsors network fees, so you deposit and withdraw without ever touching STX.
                </li>
              </ul>
            </Section>

            <Section id="get-started" title="Get started">
              <div className="space-y-7">
                <Step n={1} title="Connect a wallet">
                  <p>
                    Open the app and connect a Stacks wallet such as Leather. BitYield never takes
                    custody of your funds or asks for your seed phrase. Connecting only lets the app
                    read your balance and prepare transactions for you to sign.
                  </p>
                </Step>
                <Step n={2} title="Get sBTC">
                  <p>
                    sBTC is Bitcoin you can put to work on Stacks, redeemable 1:1 for BTC at any time.
                    If your wallet already holds sBTC, skip to the next step. If you only have BTC,
                    convert it first with the official sBTC bridge:
                  </p>
                  <ol className="list-decimal pl-5 space-y-1.5">
                    <li>
                      Open the bridge. The <span className="text-zinc-200">Get sBTC</span> button on the
                      deposit screen takes you straight there.
                    </li>
                    <li>Connect the Bitcoin wallet that holds your BTC.</li>
                    <li>
                      Choose where to receive the sBTC: the same Stacks wallet address you connected to
                      BitYield, so the sBTC lands where BitYield can see it. Double-check the address
                      before you send.
                    </li>
                    <li>
                      Read the fee the bridge shows, then send your BTC. If this is your first time,
                      start with a small amount to see how it works.
                    </li>
                    <li>
                      Wait. The bridge says this usually takes about 20 to 40 minutes while Bitcoin
                      confirms the transaction and the sBTC is issued to you. Then return to BitYield
                      and refresh your balance.
                    </li>
                  </ol>
                  <p>
                    BitYield does not run the bridge, it links you to the real flow. If something goes
                    wrong while converting, the bridge&apos;s own support is the place to ask.
                  </p>
                </Step>
                <Step n={3} title="Make a deposit">
                  <p>
                    {ZEST_V2_OPEN ? 'Go' : 'Deposits are paused at the moment. When they are open: go'} to
                    Deposit, enter an amount, and choose a yield route. You will see the route, the live rate, and a
                    plain-language risk panel before you confirm. Confirming signs a single
                    transaction. The fee is sponsored, so you pay zero STX.
                  </p>
                </Step>
                <Step n={4} title="Track your position">
                  <p>
                    Your position shows up on the Dashboard: how much you deposited, which route it is
                    in, and your earnings, all denominated in Bitcoin. The Proof page shows every
                    BitYield transaction live from the chain, with explorer links.
                  </p>
                </Step>
                <Step n={5} title="Withdraw">
                  <p>
                    Withdraw from the Dashboard. Your principal plus any accrued yield returns to your
                    Stacks wallet as sBTC in a single sponsored transaction. {ZEST_V2_OPEN
                      ? 'Withdrawals can fail for reasons that depend on the route; see Yield routes below.'
                      : 'Zest withdrawals only work part of the time; see Yield routes below.'}
                  </p>
                </Step>
              </div>
            </Section>

            <Section id="yield-routes" title="Yield routes">
              <p>
                BitYield routes deposits through a router into pluggable strategy contracts, each
                targeting a different Bitcoin yield source.{' '}
                {ZEST_V2_OPEN ? 'One route is open for deposits.' : 'No route is open for deposits right now.'}
              </p>
              <div className="space-y-3">
                {ZEST_V2_OPEN && (
                  <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-4">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-semibold text-white">Zest V2 Vault</span>
                    </div>
                    <p className="text-sm">
                      Supplies sBTC to Zest&apos;s V2 sBTC vault, where borrowers pay interest. The rate
                      moves with borrowing demand and can be close to zero. Each user&apos;s share of the
                      vault is tracked separately.
                    </p>
                    <p className="text-sm mt-2">
                      A withdrawal fails if Zest has paused withdrawals or lent out too much of the
                      vault. Nothing moves, and you can try again later. A loss inside Zest would reduce
                      what you get back.
                    </p>
                  </div>
                )}
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-4">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-semibold text-white">{ZEST_V2_OPEN ? 'Zest (older market)' : 'Zest'}</span>
                    <Pill tone="preview">Paused</Pill>
                  </div>
                  <p className="text-sm">
                    This route supplies sBTC into Zest&apos;s Stacks Market V1. Zest has retired that
                    market in favour of V2, and the V1 sBTC supply rate is now close to zero.
                  </p>
                  <p className="text-sm mt-2">
                    Each withdrawal needs a signed price update less than a few minutes old. We reuse
                    one that Zest users have posted on-chain, so a withdrawal only works part of the
                    time. A failed try moves nothing.{!ZEST_V2_OPEN && ' A route into Zest’s V2 market is planned.'}
                  </p>
                  <a
                    href="https://docs.zestprotocol.com/stacks/market/migration"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block text-xs text-bitcoin/80 hover:text-bitcoin hover:underline mt-2"
                  >
                    About Zest&apos;s V2 migration ↗
                  </a>
                </div>
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-4">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-semibold text-white">Dual Stacking</span>
                    <Pill tone="preview">Ended</Pill>
                  </div>
                  <p className="text-sm">
                    The Dual Stacking program closed in September 2026, replaced by Bitcoin Staking.
                    Separately, our strategy had enrolled in an older rewards contract that last paid
                    out in November 2025. It never received rewards, although this page previously
                    described the route as live.
                  </p>
                  <p className="text-sm mt-2">Open positions can be withdrawn.</p>
                  <a
                    href="https://www.stacks.co/blog/dual-stacking-winds-down-on-september-10-as-bitcoin-staking-arrives"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block text-xs text-bitcoin/80 hover:text-bitcoin hover:underline mt-2"
                  >
                    Stacks announcement ↗
                  </a>
                </div>
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-4">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-semibold text-white">Hermetica</span>
                    <Pill tone="preview">Preview</Pill>
                  </div>
                  <p className="text-sm">
                    A BitYield strategy contract that models Hermetica&apos;s structured yield without
                    routing to it. Its fixed rate is not funded, so it is closed to deposits. Live
                    routing to Hermetica is on the roadmap.
                  </p>
                </div>
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-4">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-semibold text-white">Bitflow</span>
                    <Pill tone="soon">Roadmap</Pill>
                  </div>
                  <p className="text-sm">
                    Trading-fee yield, a possible later route.
                  </p>
                </div>
              </div>
              <Callout tone="warn">
                <span className="text-zinc-300 font-medium">What is next.</span>{' '}
                {ZEST_V2_OPEN
                  ? 'StackingDAO’s stBTC for Bitcoin Staking yield, once it accepts deposits.'
                  : 'A route into Zest’s V2 sBTC vault, then StackingDAO’s stBTC for Bitcoin Staking yield when it accepts deposits. Deposits reopen only after a new route has completed a real deposit and withdrawal on mainnet.'}
              </Callout>
            </Section>

            <Section id="fees" title="Fees and gas">
              <p>
                Stacks transactions normally require a fee paid in STX. BitYield sponsors that fee for
                you, so you never need to acquire, hold, or spend STX to deposit or withdraw.
              </p>
              <Callout>
                Fee sponsorship is part of early access and will not run forever. Even when network
                fees become yours to cover, you will not need to hold STX: a small fee can be settled
                in sBTC or taken from the yield you have already earned.
              </Callout>
            </Section>

            <Section id="security" title="Security and custody">
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <span className="text-zinc-300 font-medium">Self-custody.</span> You hold your sBTC
                  under your own keys until you deposit. sBTC itself is backed by BTC held by the sBTC
                  signers, so its peg depends on them. Through the router, only you can withdraw your
                  position.
                </li>
                <li>
                  <span className="text-zinc-300 font-medium">Non-custodial router.</span> BitYield&apos;s
                  router is a routing and accounting layer. It records your deposit to your address and
                  delegates custody to the strategy contract you chose.
                </li>
                <li>
                  <span className="text-zinc-300 font-medium">Honest scope.</span> The contracts are
                  running as a controlled demo and are not yet independently audited, and ownership is
                  a single key today. A public launch is gated on an independent audit and moving
                  ownership to a multisig. Deposit only what you are comfortable testing with.
                </li>
              </ul>
            </Section>

            <Section id="verify" title="Verify on-chain">
              <p>
                Everything BitYield does is public and verifiable. You can read the router and each
                strategy contract on the explorer, and the Proof page reads BitYield&apos;s real
                transaction history straight from the chain.
              </p>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  Router: <Mono>SP37FXV56C8S6TNYGVTB06TE9Y449638WG9VK71YB.yield-router</Mono>
                </li>
                {ZEST_V2_OPEN && (
                  <li>
                    Zest V2 strategy: <Mono>SP37FXV56C8S6TNYGVTB06TE9Y449638WG9VK71YB.zest-v2-strategy</Mono>
                  </li>
                )}
                <li>
                  Zest strategy: <Mono>SP37FXV56C8S6TNYGVTB06TE9Y449638WG9VK71YB.zest-strategy-live-v4</Mono>
                </li>
                <li>
                  Dual Stacking strategy: <Mono>SP37FXV56C8S6TNYGVTB06TE9Y449638WG9VK71YB.dual-stacking-strategy-live</Mono>
                </li>
                <li>
                  Hermetica strategy: <Mono>SP37FXV56C8S6TNYGVTB06TE9Y449638WG9VK71YB.hermetica-strategy-live</Mono>
                </li>
                <li>
                  sBTC token: <Mono>SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token</Mono>
                </li>
              </ul>
              <p className="text-xs text-zinc-500">
                The addresses above are the contracts currently deployed. The Proof page (below) always
                reads the exact addresses the app is configured against, so it is the authoritative
                source if this list ever falls behind.
              </p>
              <p>
                <Link href="/proof" className="text-bitcoin hover:underline font-medium">
                  Open the Proof page →
                </Link>
              </p>
            </Section>

            <Section id="faq" title="FAQ">
              <div className="space-y-5">
                <div>
                  <h3 className="font-semibold text-white mb-1">Do I need STX?</h3>
                  <p className="text-sm">
                    No. Fees are sponsored, so you only ever need sBTC (which is 1:1 Bitcoin).
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-white mb-1">Is my Bitcoin bridged to another chain?</h3>
                  <p className="text-sm">
                    Converting BTC to sBTC uses the official sBTC bridge: your BTC is locked with the sBTC
                    signers on Bitcoin and sBTC is issued 1:1 on Stacks. BitYield runs no bridge of its
                    own, and you can redeem sBTC for BTC through the official bridge.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-white mb-1">Can BitYield move my funds?</h3>
                  <p className="text-sm">
                    The router cannot send your funds to anyone else, and only you can withdraw your position through
                    it. But during this controlled beta, one owner key controls the strategy contracts and has
                    emergency functions that can move the funds they hold. That is why this is a beta: a public
                    launch is gated on an independent audit and moving ownership to a multisig.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-white mb-1">How is yield paid?</h3>
                  <p className="text-sm">
                    In Bitcoin terms. You withdraw principal plus accrued yield back to your wallet as
                    sBTC, redeemable 1:1 for BTC.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-white mb-1">What are the risks?</h3>
                  <p className="text-sm">
                    Smart-contract risk (the contracts are not yet audited), and route-specific risk
                    shown before each deposit. Start small.
                  </p>
                </div>
              </div>
            </Section>

            <Section id="resources" title="Resources">
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <Link href="/deposit" className="text-bitcoin hover:underline">Deposit</Link>{' '}
                  {ZEST_V2_OPEN ? ': put sBTC into a route.' : ': paused for now.'}
                </li>
                <li>
                  <Link href="/dashboard" className="text-bitcoin hover:underline">Dashboard</Link>{' '}
                  : track and withdraw your positions.
                </li>
                <li>
                  <Link href="/proof" className="text-bitcoin hover:underline">Proof</Link>{' '}
                  : every BitYield transaction, live from the chain.
                </li>
                <li>
                  <a href="https://www.stacks.co/sbtc" target="_blank" rel="noopener noreferrer" className="text-bitcoin hover:underline">
                    About sBTC ↗
                  </a>
                </li>
              </ul>
              <div className="pt-4">
                <PrimaryLinkButton href="/dashboard" className="px-6 py-3">Open the app →</PrimaryLinkButton>
              </div>
            </Section>
          </div>
        </div>
      </main>

      <footer className="border-t border-zinc-800 py-10 px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
          <Logo />
          <div className="flex items-center gap-6 text-zinc-500">
            <Link href="/dashboard" className="hover:text-white transition-colors">App</Link>
            <Link href="/docs" className="hover:text-white transition-colors">Docs</Link>
            <Link href="/proof" className="hover:text-white transition-colors">Proof</Link>
            <span>Built on Stacks · Secured by Bitcoin</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
