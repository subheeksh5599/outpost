import { getAddress, isAddress, type Address } from "viem";

/**
 * Deployment addresses. Read at build time from contracts/deployments/base-sepolia.json when the
 * backend has written it, otherwise from VITE_ env vars. Env vars win so a fork or a fresh
 * deployment can be pointed at without editing the file.
 */
type DeploymentFile = {
  chainId?: number;
  headerStore?: string;
  receiptVerifier?: string;
  orderBook?: string;
  usdc?: string;
  checkpointHeight?: number;
  deployBlock?: number;
};

const files = import.meta.glob<DeploymentFile>("../../../contracts/deployments/base-sepolia.json", {
  eager: true,
  import: "default",
});
const file: DeploymentFile = Object.values(files)[0] ?? {};
const env = import.meta.env;

function addr(v: unknown): Address | null {
  return typeof v === "string" && isAddress(v) ? getAddress(v) : null;
}
function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export const CHAIN_ID = 84532;
export const RPC_URL: string = env.VITE_RPC_URL || "https://base-sepolia-rpc.publicnode.com";
/** Blocks per eth_getLogs call. sepolia.base.org refuses more than 200, so lower this if you point RPC_URL there. */
export const LOG_RANGE = num(env.VITE_LOG_RANGE) ?? 5000;
/** How far back the event feed reaches on first load when the deploy block is far behind. */
export const LOG_LOOKBACK = num(env.VITE_LOG_LOOKBACK) ?? 12000;

export const USDC: Address = addr(env.VITE_USDC) ?? addr(file.usdc) ?? "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
export const ORDER_BOOK: Address | null = addr(env.VITE_ORDER_BOOK) ?? addr(file.orderBook);
export const HEADER_STORE: Address | null = addr(env.VITE_HEADER_STORE) ?? addr(file.headerStore);
export const RECEIPT_VERIFIER: Address | null = addr(env.VITE_RECEIPT_VERIFIER) ?? addr(file.receiptVerifier);
export const DEPLOY_BLOCK: number | null = num(env.VITE_DEPLOY_BLOCK) ?? num(file.deployBlock);
export const CHECKPOINT_HEIGHT: number | null = num(env.VITE_CHECKPOINT_HEIGHT) ?? num(file.checkpointHeight);
export const DEPLOYMENT_SOURCE = env.VITE_ORDER_BOOK ? "env" : file.orderBook ? "file" : "none";

export const DEPLOYED = ORDER_BOOK != null && HEADER_STORE != null;

export const NOID_API = "https://api.noidium.com/v1";
export const BASESCAN = "https://sepolia.basescan.org";
export const USDC_FAUCET = "https://faucet.circle.com/";
export const ETH_FAUCET = "https://www.alchemy.com/faucets/base-sepolia";

/** Protocol constants from the design (reservation 60 min, challenge window 15 min, deposit 2% min 1 USDC). */
export const RESERVATION_SECONDS = 60 * 60;
export const CHALLENGE_SECONDS = 15 * 60;
export const MIN_DEPTH = 18;
/** The order book refuses reservations when its newest Parano1d block is older than this. */
export const MAX_TIP_AGE = 10 * 60;
export const NOID_BLOCK_SECONDS = 30;

export const txUrl = (hash: string) => `${BASESCAN}/tx/${hash}`;
export const addrUrl = (a: string) => `${BASESCAN}/address/${a}`;
