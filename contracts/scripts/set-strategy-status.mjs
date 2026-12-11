// set-strategy-status.mjs
//
// Opens or closes routes for NEW DEPOSITS on the mainnet YieldRouter. The
// router checks `active` only in `deposit`, so withdrawals keep working for
// closed routes.
//
// Without --send this is a dry run: it reads each route's current status and
// broadcasts nothing (no key needed).
//
//   node scripts/set-strategy-status.mjs                 # show what would change
//   DEPLOYER_KEY=$(node scripts/deployer-key.mjs mainnet) \
//     node scripts/set-strategy-status.mjs --send        # close all three routes
//
// Options: --active (reopen instead of close), and route names as arguments to
// limit the change, e.g. `... --active --send zest`.

import {
  broadcastTransaction,
  boolCV,
  cvToJSON,
  fetchCallReadOnlyFunction,
  getAddressFromPrivateKey,
  makeContractCall,
  PostConditionMode,
  stringAsciiCV,
} from '@stacks/transactions';
import { STACKS_MAINNET } from '@stacks/network';

const ROUTER_ADDRESS = 'SP37FXV56C8S6TNYGVTB06TE9Y449638WG9VK71YB';
const ROUTER_NAME = 'yield-router';
const API = 'https://api.hiro.so';

const args = process.argv.slice(2);
const send = args.includes('--send');
const active = args.includes('--active');
const names = args.filter((a) => !a.startsWith('--'));
const routes = names.length > 0 ? names : ['zest', 'dual-stacking', 'hermetica'];

async function currentStatus(name) {
  const result = await fetchCallReadOnlyFunction({
    contractAddress: ROUTER_ADDRESS,
    contractName: ROUTER_NAME,
    functionName: 'get-strategy',
    functionArgs: [stringAsciiCV(name)],
    senderAddress: ROUTER_ADDRESS,
    network: STACKS_MAINNET,
  });
  const json = cvToJSON(result);
  if (!json.value) throw new Error(`Route "${name}" is not registered on the router.`);
  return json.value.value.active.value;
}

async function main() {
  const changes = [];
  for (const name of routes) {
    const now = await currentStatus(name);
    console.log(`${name.padEnd(16)} active=${now}${now === active ? '  (no change)' : `  -> ${active}`}`);
    if (now !== active) changes.push(name);
  }

  if (!send) {
    console.log('\nDry run. Add --send to broadcast.');
    return;
  }
  if (changes.length === 0) return;

  const key = process.env.DEPLOYER_KEY;
  if (!key) throw new Error('DEPLOYER_KEY is not set. See the header for usage.');
  const signer = getAddressFromPrivateKey(key, 'mainnet');
  if (signer !== ROUTER_ADDRESS) {
    throw new Error(`Key belongs to ${signer}, but only the router owner ${ROUTER_ADDRESS} can do this.`);
  }

  const account = await (await fetch(`${API}/v2/accounts/${ROUTER_ADDRESS}?proof=0`)).json();
  let nonce = BigInt(account.nonce);

  console.log('');
  for (const name of changes) {
    const transaction = await makeContractCall({
      contractAddress: ROUTER_ADDRESS,
      contractName: ROUTER_NAME,
      functionName: 'set-strategy-status',
      functionArgs: [stringAsciiCV(name), boolCV(active)],
      senderKey: key,
      network: STACKS_MAINNET,
      nonce,
      postConditionMode: PostConditionMode.Deny,
    });
    const result = await broadcastTransaction({ transaction, network: STACKS_MAINNET });
    if ('error' in result) throw new Error(`${name}: ${result.error} ${result.reason ?? ''}`);
    console.log(`${name.padEnd(16)} https://explorer.hiro.so/txid/0x${result.txid}?chain=mainnet`);
    nonce += 1n;
  }
  console.log('\nBroadcast. Run without --send in a few minutes to confirm.');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
