// deploy-zest-v2.mjs
//
// Publishes contracts/zest-v2-strategy.clar and registers it on the mainnet
// YieldRouter as "zest-v2". The router opens a route to deposits as soon as it
// is registered.
//
// Without --send this is a dry run: it reads the chain and broadcasts nothing
// (no key needed).
//
//   node scripts/deploy-zest-v2.mjs
//   DEPLOYER_KEY=$(node scripts/deployer-key.mjs mainnet) \
//     node scripts/deploy-zest-v2.mjs --send
//
// Safe to run again: steps already done on chain are skipped.

import { readFileSync } from 'node:fs';
import {
  broadcastTransaction,
  Cl,
  cvToJSON,
  fetchCallReadOnlyFunction,
  getAddressFromPrivateKey,
  makeContractCall,
  makeContractDeploy,
  PostConditionMode,
} from '@stacks/transactions';
import { STACKS_MAINNET } from '@stacks/network';

const DEPLOYER = 'SP37FXV56C8S6TNYGVTB06TE9Y449638WG9VK71YB';
const NAME = 'zest-v2-strategy';
const ROUTE = 'zest-v2';
const STRATEGY = `${DEPLOYER}.${NAME}`;
const API = process.env.STACKS_API ?? 'https://api.hiro.so';
const network = { ...STACKS_MAINNET, client: { baseUrl: API } };
const DEPLOY_FEE = BigInt(process.env.DEPLOY_FEE ?? 200_000); // micro-STX
const CALL_FEE = 20_000n;
const POLL_MS = Number(process.env.POLL_MS ?? 10_000);

const send = process.argv.includes('--send');
const source = readFileSync(new URL(`../contracts/${NAME}.clar`, import.meta.url), 'utf8');

async function get(path) {
  const res = await fetch(`${API}${path}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

async function deployedSource() {
  return (await get(`/v2/contracts/source/${DEPLOYER}/${NAME}?proof=0`))?.source ?? null;
}

async function registeredRoute() {
  const result = await fetchCallReadOnlyFunction({
    contractAddress: DEPLOYER,
    contractName: 'yield-router',
    functionName: 'get-strategy',
    functionArgs: [Cl.stringAscii(ROUTE)],
    senderAddress: DEPLOYER,
    network,
  });
  const route = cvToJSON(result).value?.value;
  return route ? { contract: route.contract.value, active: route.active.value } : null;
}

async function broadcast(transaction, label) {
  const result = await broadcastTransaction({ transaction, network });
  if ('error' in result) throw new Error(`${label}: ${result.error} ${result.reason ?? ''}`);
  const txid = `0x${result.txid.replace(/^0x/, '')}`;
  console.log(`${label}: https://explorer.hiro.so/txid/${txid}?chain=mainnet`);

  process.stdout.write('  waiting for confirmation');
  for (let i = 0; i < 90; i++) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    const status = (await get(`/extended/v3/transactions/${txid}`).catch(() => null))?.status;
    if (status === 'success') return console.log(' confirmed');
    if (status && status !== 'pending') throw new Error(`${label} failed on chain: ${status}`);
    process.stdout.write('.');
  }
  throw new Error(`${label} is still pending. Wait for it, then run this again.`);
}

async function main() {
  const [onChain, route, balance, nonces] = await Promise.all([
    deployedSource(),
    registeredRoute(),
    get(`/extended/v3/principals/${DEPLOYER}/balances/stx`),
    get(`/extended/v3/principals/${DEPLOYER}/nonces`),
  ]);

  if (onChain !== null && onChain.trim() !== source.trim()) {
    throw new Error(`${STRATEGY} exists but differs from the local file. Stopping.`);
  }
  if (route && route.contract !== STRATEGY) {
    throw new Error(`Route "${ROUTE}" already points at ${route.contract}. Stopping.`);
  }

  const needsDeploy = onChain === null;
  const needsRoute = route === null;
  const fees = (needsDeploy ? DEPLOY_FEE : 0n) + (needsRoute ? CALL_FEE : 0n);
  const available = BigInt(balance.available ?? balance.balance);
  const pending = nonces.mempool?.pending_nonces ?? [];

  console.log(`deployer   ${DEPLOYER}  (${Number(available) / 1e6} STX, next nonce ${nonces.next_nonce})`);
  console.log(`contract   ${NAME}  ${needsDeploy ? 'will be published' : 'already published'}`);
  console.log(`route      ${ROUTE}  ${needsRoute ? 'will be registered' : `already registered, active=${route.active}`}`);
  console.log(`fees       ${Number(fees) / 1e6} STX`);

  if (!needsDeploy && !needsRoute) return console.log('\nNothing to do.');
  if (!send) return console.log('\nDry run. Add --send to broadcast.');

  const key = process.env.DEPLOYER_KEY;
  if (!key) throw new Error('DEPLOYER_KEY is not set. See the header for usage.');
  const signer = getAddressFromPrivateKey(key, 'mainnet');
  if (signer !== DEPLOYER) {
    throw new Error(`Key belongs to ${signer}, but only the router owner ${DEPLOYER} can do this.`);
  }
  if (pending.length > 0) {
    throw new Error(`The deployer has pending transactions (nonce ${pending.join(', ')}). Wait for them to confirm.`);
  }
  if (available < fees) throw new Error('Not enough STX for the fees.');

  let nonce = BigInt(nonces.next_nonce);
  console.log('');
  if (needsDeploy) {
    // No clarityVersion: since Stacks 4.1 a deployment must not name one.
    const transaction = await makeContractDeploy({
      contractName: NAME,
      codeBody: source,
      senderKey: key,
      network,
      nonce: nonce++,
      fee: DEPLOY_FEE,
      postConditionMode: PostConditionMode.Deny,
    });
    await broadcast(transaction, 'publish');
  }
  if (needsRoute) {
    const transaction = await makeContractCall({
      contractAddress: DEPLOYER,
      contractName: 'yield-router',
      functionName: 'add-strategy',
      functionArgs: [Cl.stringAscii(ROUTE), Cl.principal(STRATEGY)],
      senderKey: key,
      network,
      nonce: nonce++,
      fee: CALL_FEE,
      postConditionMode: PostConditionMode.Deny,
    });
    await broadcast(transaction, 'register');
  }

  const final = await registeredRoute();
  if (final?.contract !== STRATEGY || !final.active) {
    throw new Error('The router does not show the route yet. Run again without --send to check.');
  }
  console.log(`\nDone. "${ROUTE}" points at ${STRATEGY}.`);
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
