// test-zest-v2.mjs
//
// Runs contracts/zest-v2-strategy.clar against the deployed yield-router and
// Zest's live sBTC vault on a copy of mainnet. Sends nothing to the chain.
//
//   npm run test:zest-v2

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initSimnet } from '@stacks/clarinet-sdk';
import { Cl, cvToValue } from '@stacks/transactions';

const OWNER = 'SP37FXV56C8S6TNYGVTB06TE9Y449638WG9VK71YB';
const ROUTER = `${OWNER}.yield-router`;
const SBTC = 'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token';
const ZEST = 'SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7';
// Signers of Zest's DAO multisig, used here only to pause the copied vault.
const ZEST_SIGNERS = [
  'SP16EG8MSHD89J8XRA5S45RSE2RG60GE1524CXT1P',
  'SP1RAFPCT3NEDXZ45EDTE9G0SW9352RMYH3HGTBED',
  'SP30WKSXADBATRHE9TA404T708J8PBCXSFFJ7SXER',
  ZEST,
];
const VAULT = 'SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7.v0-vault-sbtc';
const STRATEGY = `${OWNER}.zest-v2-strategy`;
const ROUTE = 'zest-v2';
// Wallets that held plenty of sBTC at the pinned block.
const [ALICE, BOB, CAROL] = [
  'SP2C7BCAP2NH3EYWCCVHJ6K0DMZBXDFKQ56KR7QN2',
  'SP3V37N4ZV9JSE4J7KY58Z3S65HV7K5RKE829JS25',
  'SP13JV946AF23WA94SVANA8D6VRTTYEWCJJ8Q5YMJ',
];
const MONTH_OF_BURN_BLOCKS = 4320;

const simnet = await initSimnet('./Clarinet.fork.toml');

const num = (cv) => {
  const v = cvToValue(cv);
  return BigInt(typeof v === 'object' ? v.value : v);
};
const read = (contract, fn, args = []) => simnet.callReadOnlyFn(contract, fn, args, OWNER).result;
const call = (contract, fn, args, sender) => simnet.callPublicFn(contract, fn, args, sender);
const okValue = (r, label) => {
  assert.equal(r.result.type, 'ok', `${label}: ${Cl.prettyPrint(r.result)}`);
  return r.result.value;
};
const fails = (r, code, label) =>
  assert.deepEqual(r.result, Cl.error(Cl.uint(code)), `${label}: ${Cl.prettyPrint(r.result)}`);

const sbtc = (who) => num(read(SBTC, 'get-balance', [Cl.principal(who)]));
const shares = () => num(read(VAULT, 'get-balance', [Cl.principal(STRATEGY)]));
const account = (who) => {
  const t = read(STRATEGY, 'get-account', [Cl.principal(who)]).value;
  return { principal: BigInt(t.principal.value), shares: BigInt(t.shares.value) };
};
const value = (who) => num(read(STRATEGY, 'get-account-value', [Cl.principal(who)]));
const totalPrincipal = () => num(read(STRATEGY, 'get-total-principal'));

const deposit = (who, sats) =>
  call(ROUTER, 'deposit', [Cl.uint(sats), Cl.stringAscii(ROUTE), Cl.principal(STRATEGY), Cl.principal(SBTC)], who);
const withdraw = (who, id) =>
  call(ROUTER, 'withdraw', [Cl.uint(id), Cl.principal(STRATEGY), Cl.principal(SBTC), Cl.none()], who);
const open = (who, sats) => num(okValue(deposit(who, sats), `deposit ${sats}`));
const close = (who, id) => num(okValue(withdraw(who, id), `withdraw u${id}`));

// Pauses or resumes vault redemptions through Zest's own governance, using its
// urgent path (no timelock).
function setRedeemPaused(paused) {
  const name = paused ? 'pause-redeem' : 'resume-redeem';
  const script = `${OWNER}.${name}`;
  simnet.deployContract(name, `(impl-trait '${ZEST}.dao-traits.proposal-script)
(define-public (execute)
  (contract-call? '${VAULT} set-pause-states
    { deposit: false, redeem: ${paused}, borrow: false, repay: false, accrue: false, flashloan: false }))`, null, OWNER);

  const multisig = `${ZEST}.dao-multisig`;
  const threshold = Number(num(read(multisig, 'get-threshold')));
  const signers = ZEST_SIGNERS.filter((a) => cvToValue(read(multisig, 'is-signer', [Cl.principal(a)])) === true);
  assert.ok(signers.length >= threshold, `only ${signers.length} of ${threshold} signers known`);

  const id = okValue(call(multisig, 'propose', [Cl.principal(script), Cl.bool(true)], signers[0]), 'propose');
  for (const signer of signers.slice(1, threshold)) okValue(call(multisig, 'approve', [id], signer), 'approve');
  okValue(call(multisig, 'execute', [id, Cl.principal(script)], signers[0]), 'execute');
}

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`ok    ${name}`);
  } catch (err) {
    process.exitCode = 1;
    console.log(`FAIL  ${name}\n      ${String(err?.message ?? err).slice(0, 600)}`);
  }
}

console.log(`mainnet copy at block ${simnet.stacksBlockHeight}, epoch ${simnet.currentEpoch}`);

test('deploys as Clarity 7 and registers on the live router under its own name', () => {
  const source = readFileSync('contracts/zest-v2-strategy.clar', 'utf8');
  simnet.deployContract('zest-v2-strategy', source, null, OWNER);
  okValue(call(ROUTER, 'add-strategy', [Cl.stringAscii(ROUTE), Cl.principal(STRATEGY)], OWNER), 'add-strategy');
  console.log(`      supply rate now: ${num(read(STRATEGY, 'get-apy').value)} bps`);
  assert.equal(num(read(STRATEGY, 'get-tvl').value), 0n);
});

test('only the router can call deposit and withdraw', () => {
  fails(call(STRATEGY, 'deposit', [Cl.uint(1000)], ALICE), 900, 'direct deposit');
  fails(
    call(STRATEGY, 'withdraw', [Cl.uint(1), Cl.principal(ALICE), Cl.uint(0), Cl.uint(0), Cl.principal(SBTC), Cl.none()], OWNER),
    900,
    'direct withdraw, even by the owner'
  );
});

let alicePosition;
test('a deposit goes into the vault and is recorded for that user', () => {
  const before = sbtc(ALICE);
  alicePosition = open(ALICE, 1_000_000);
  assert.equal(before - sbtc(ALICE), 1_000_000n);
  assert.equal(sbtc(STRATEGY), 0n, 'no sBTC left idle in the strategy');
  assert.equal(account(ALICE).principal, 1_000_000n);
  assert.equal(account(ALICE).shares, shares());
  const tvl = num(read(STRATEGY, 'get-tvl').value);
  assert.ok(tvl >= 999_998n && tvl <= 1_000_000n, `tvl ${tvl}`);
});

test('interest accrues over time', () => {
  simnet.mineEmptyBurnBlocks(MONTH_OF_BURN_BLOCKS);
  const now = value(ALICE);
  console.log(`      1,000,000 sats is worth ${now} after about a month`);
  assert.ok(now > 1_000_000n, `value ${now}`);
});

test('a late depositor cannot take an earlier depositor\'s interest', () => {
  const aliceBefore = value(ALICE);
  const id = open(BOB, 1_000_000);
  const paid = close(BOB, id);
  assert.ok(paid <= 1_000_000n && paid >= 999_998n, `Bob got ${paid}`);
  assert.ok(value(ALICE) >= aliceBefore, 'Alice lost value');
});

test('someone else cannot withdraw a position', () => {
  fails(withdraw(BOB, alicePosition), 102, 'other user');
});

test('the owner of a position gets principal plus interest, paid to their wallet', () => {
  const before = sbtc(ALICE);
  const expected = value(ALICE);
  const paid = close(ALICE, alicePosition);
  assert.ok(paid > 1_000_000n && paid >= expected - 2n, `paid ${paid}, expected about ${expected}`);
  assert.equal(sbtc(ALICE) - before, paid);
  assert.deepEqual(account(ALICE), { principal: 0n, shares: 0n });
  fails(withdraw(ALICE, alicePosition), 103, 'second withdrawal');
});

test('several positions of one user close one at a time, leaving nothing behind', () => {
  const first = open(CAROL, 30_000);
  simnet.mineEmptyBurnBlocks(MONTH_OF_BURN_BLOCKS);
  const second = open(CAROL, 70_000);
  simnet.mineEmptyBurnBlocks(MONTH_OF_BURN_BLOCKS);
  const worth = value(CAROL);
  const a = close(CAROL, first);
  assert.equal(account(CAROL).principal, 70_000n);
  const b = close(CAROL, second);
  assert.ok(a + b >= worth - 3n && a + b > 100_000n, `paid ${a} + ${b}, worth ${worth}`);
  assert.deepEqual(account(CAROL), { principal: 0n, shares: 0n });
  assert.equal(shares(), 0n);
  assert.equal(totalPrincipal(), 0n);
});

test('a dust deposit comes back, less at most 2 sats of rounding', () => {
  const paid = close(ALICE, open(ALICE, 100));
  assert.ok(paid >= 98n && paid <= 100n, `paid ${paid}`);
  console.log(`      100 sats came back as ${paid}`);
});

// The app signs Zest V2 calls in deny mode, so any movement it does not declare
// aborts the transaction. Keep this in step with app/lib/stacks/tx.ts.
test('a deposit and a withdrawal move only what the app declares', () => {
  // Every asset leaving a principal. Mints and prints need no declaration.
  const outgoing = (r) =>
    r.events
      .filter((e) => !['print_event', 'ft_mint_event', 'nft_mint_event'].includes(e.event))
      .map((e) => `${e.event} ${e.data.sender} ${e.data.asset_identifier} ${e.data.amount}`);
  const asset = `${SBTC}::sbtc-token`;

  const d = deposit(ALICE, 20_000);
  const id = num(okValue(d, 'deposit'));
  assert.deepEqual(outgoing(d), [
    `ft_transfer_event ${ALICE} ${asset} 20000`,
    `ft_transfer_event ${STRATEGY} ${asset} 20000`,
  ]);

  const held = shares();
  const w = withdraw(ALICE, id);
  const paid = num(okValue(w, 'withdraw'));
  assert.deepEqual(outgoing(w), [
    `ft_burn_event ${STRATEGY} ${VAULT}::zft ${held}`,
    `ft_transfer_event ${VAULT} ${asset} ${paid}`,
  ]);
});

test('if Zest pauses redemptions, the withdrawal fails and nothing is lost', () => {
  const id = open(ALICE, 50_000);
  const held = account(ALICE);
  setRedeemPaused(true);
  fails(withdraw(ALICE, id), 801006, 'while paused');
  assert.deepEqual(account(ALICE), held);
  setRedeemPaused(false);
  assert.ok(close(ALICE, id) >= 49_998n);
});

test('positions on the existing routes are unaffected', () => {
  const holder = 'SP158DG81XCQDTASB5H9W14C48DH7R89PDQFTEZYH';
  const r = call(ROUTER, 'withdraw', [Cl.uint(15), Cl.principal(`${OWNER}.dual-stacking-strategy-live`), Cl.principal(SBTC), Cl.none()], holder);
  assert.equal(num(okValue(r, 'old position u15')), 10_000n);
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
