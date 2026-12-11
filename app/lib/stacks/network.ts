import { STACKS_MAINNET, STACKS_TESTNET, type StacksNetwork } from "@stacks/network";
import type { ContractIdString } from "@stacks/transactions";

export type StacksNetworkName = "mainnet" | "testnet";

export const NETWORK_NAME: StacksNetworkName =
  process.env.NEXT_PUBLIC_STACKS_NETWORK === "mainnet" ? "mainnet" : "testnet";

export const network: StacksNetwork =
  NETWORK_NAME === "mainnet" ? STACKS_MAINNET : STACKS_TESTNET;

export const HIRO_API_URL =
  process.env.NEXT_PUBLIC_HIRO_API_URL ??
  (NETWORK_NAME === "mainnet" ? "https://api.mainnet.hiro.so" : "https://api.testnet.hiro.so");

// Where a user actually acquires sBTC. On mainnet this is the official sBTC
// bridge (send BTC, receive 1:1 sBTC); on testnet the Hiro Platform faucet
// dispenses testnet sBTC directly. BitYield does not bridge funds itself — it
// links out to the real flow rather than simulating one.
export const SBTC_ACQUIRE_URL =
  process.env.NEXT_PUBLIC_SBTC_ACQUIRE_URL ??
  (NETWORK_NAME === "mainnet" ? "https://sbtc.stacks.co" : "https://platform.hiro.so");

// Set after running `clarinet deployments apply --testnet` — see contracts/DEPLOYMENT.md.
export const YIELD_ROUTER_ADDRESS = process.env.NEXT_PUBLIC_YIELD_ROUTER_ADDRESS ?? "";

// Mock strategy contract address, defaulting to same deployer prefix if unset
export const MOCK_YIELD_STRATEGY_ADDRESS =
  process.env.NEXT_PUBLIC_MOCK_YIELD_STRATEGY_ADDRESS ??
  (YIELD_ROUTER_ADDRESS ? `${YIELD_ROUTER_ADDRESS.split('.')[0]}.mock-yield-strategy` : "");

// Zest strategy contract address, defaulting to same deployer prefix if unset
export const ZEST_STRATEGY_ADDRESS =
  process.env.NEXT_PUBLIC_ZEST_STRATEGY_ADDRESS ??
  (YIELD_ROUTER_ADDRESS ? `${YIELD_ROUTER_ADDRESS.split('.')[0]}.zest-strategy` : "");

// Hermetica strategy contract address, defaulting to same deployer prefix if unset
export const HERMETICA_STRATEGY_ADDRESS =
  process.env.NEXT_PUBLIC_HERMETICA_STRATEGY_ADDRESS ??
  (YIELD_ROUTER_ADDRESS ? `${YIELD_ROUTER_ADDRESS.split('.')[0]}.hermetica-strategy` : "");

// Dual Stacking strategy contract address, defaulting to same deployer prefix if unset
export const DUAL_STRATEGY_ADDRESS =
  process.env.NEXT_PUBLIC_DUAL_STRATEGY_ADDRESS ??
  (YIELD_ROUTER_ADDRESS ? `${YIELD_ROUTER_ADDRESS.split('.')[0]}.dual-stacking-strategy` : "");

export const ZEST_V2_STRATEGY_ADDRESS =
  process.env.NEXT_PUBLIC_ZEST_V2_STRATEGY_ADDRESS ??
  (YIELD_ROUTER_ADDRESS ? `${YIELD_ROUTER_ADDRESS.split('.')[0]}.zest-v2-strategy` : "");

// Falls back to this project's mock-sbtc-token (deployed alongside yield-router)
// until the real sBTC testnet token principal is known — see contracts/DEPLOYMENT.md.
export const SBTC_CONTRACT_ADDRESS = process.env.NEXT_PUBLIC_SBTC_CONTRACT_ADDRESS ?? "";

export interface ContractRef {
  address: string;
  name: string;
}

export function parseContractId(id: string): ContractRef | null {
  const dot = id.indexOf(".");
  if (dot <= 0 || dot === id.length - 1) return null;
  return { address: id.slice(0, dot), name: id.slice(dot + 1) };
}

export function toContractId(ref: ContractRef): ContractIdString {
  return `${ref.address}.${ref.name}` as ContractIdString;
}

export const YIELD_ROUTER = parseContractId(YIELD_ROUTER_ADDRESS);
export const SBTC_TOKEN = parseContractId(SBTC_CONTRACT_ADDRESS);

// `<contract id>::<asset name>`, as the balance API names it. The testnet mock
// token declares a different asset name from real sBTC.
export const SBTC_ASSET_ID = SBTC_TOKEN
  ? `${toContractId(SBTC_TOKEN)}::${SBTC_TOKEN.name === "mock-sbtc-token" ? "mock-sbtc" : "sbtc-token"}`
  : "";

export const MOCK_YIELD_STRATEGY = parseContractId(MOCK_YIELD_STRATEGY_ADDRESS);
export const ZEST_STRATEGY = parseContractId(ZEST_STRATEGY_ADDRESS);
export const HERMETICA_STRATEGY = parseContractId(HERMETICA_STRATEGY_ADDRESS);
export const DUAL_STRATEGY = parseContractId(DUAL_STRATEGY_ADDRESS);
export const ZEST_V2_STRATEGY = parseContractId(ZEST_V2_STRATEGY_ADDRESS);

// Zest's V2 sBTC vault. Its share token is the asset `zft`.
export const ZEST_V2_VAULT_ID = "SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7.v0-vault-sbtc";

export type StrategyName = "zest-v2" | "zest" | "hermetica" | "dual-stacking" | "mock-yield";

export const STRATEGIES: Record<StrategyName, ContractRef | null> = {
  "mock-yield": MOCK_YIELD_STRATEGY,
  "zest-v2": ZEST_V2_STRATEGY,
  "zest": ZEST_STRATEGY,
  "hermetica": HERMETICA_STRATEGY,
  "dual-stacking": DUAL_STRATEGY,
};

// Routes that supply into an oracle-priced protocol (Zest) must carry a fresh
// Pyth price update on withdraw. Others (dual-stacking rewards, preview) pass
// `none`.
export const STRATEGIES_NEEDING_PRICE_FEED: ReadonlySet<StrategyName> = new Set<StrategyName>(["zest"]);

// Hiro explorer link for a "<address>.<contract-name>" id, so users can verify
// exactly what a strategy contract does on-chain.
export function explorerContractUrl(contractId: string): string {
  const chain = NETWORK_NAME === "mainnet" ? "mainnet" : "testnet";
  return `https://explorer.hiro.so/txid/${contractId}?chain=${chain}`;
}

// Hiro explorer link for a transaction id, so users can watch their own
// deposit/withdraw confirm on-chain in real time.
//
// @stacks/transactions' broadcastTransaction() returns the raw node response
// body, which is the bare hex txid with NO "0x" prefix (unlike the Hiro
// indexer API's tx_id field, which always includes it). A bare-hex URL either
// 404s or renders Hiro's explorer as "Failed" even for a genuinely successful
// transaction, so this must always normalize to a "0x"-prefixed id.
export function explorerTxUrl(txid: string): string {
  const chain = NETWORK_NAME === "mainnet" ? "mainnet" : "testnet";
  const normalized = txid.startsWith('0x') ? txid : `0x${txid}`;
  return `https://explorer.hiro.so/txid/${normalized}?chain=${chain}`;
}

// Resolves a strategy name to the deployed contract id, or null if unset.
export function strategyContractId(name: StrategyName): string | null {
  const ref = STRATEGIES[name];
  return ref ? toContractId(ref) : null;
}
