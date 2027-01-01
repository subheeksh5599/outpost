import { useSyncExternalStore } from "react";
import { getAddress,
  BaseError,
  ContractFunctionRevertedError,
  UserRejectedRequestError,
  createPublicClient,
  createWalletClient,
  custom,
  decodeErrorResult,
  fallback,
  http,
  type Abi,
  type Address,
  type Hash,
  type TransactionReceipt,
} from "viem";
import { baseSepolia } from "viem/chains";
import { allErrorsAbi, erc20Abi } from "./abi";
import { CHAIN_ID, RPC_URL, USDC } from "./config";

export const chain = { ...baseSepolia, rpcUrls: { default: { http: [RPC_URL] } } } as typeof baseSepolia;

export const publicClient = createPublicClient({
  chain,
  transport: fallback([http(RPC_URL, { batch: { wait: 20 }, retryCount: 2 })]),
  batch: { multicall: true },
});

/* ---------------------------------------------------------------- wallet store */

type Eip1193 = {
  request: (a: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (e: string, f: (...a: unknown[]) => void) => void;
};

export type WalletState = {
  hasProvider: boolean;
  address: Address | null;
  chainId: number | null;
  connecting: boolean;
  error: string | null;
  options: WalletOption[];
  /** The wallet chooser is open: no wallet is installed, or there are several. */
  choosing: boolean;
};

const DISCONNECTED_KEY = "outpost.disconnected";
const CHOICE_KEY = "outpost.wallet";

/** Wallet extensions announce themselves (EIP-6963), so two installed wallets do not fight over window.ethereum. */
export type WalletOption = { id: string; name: string; icon: string; provider: Eip1193 };
let options: WalletOption[] = [];
let chosen: Eip1193 | null = null;
window.addEventListener("eip6963:announceProvider", (e) => {
  const d = (e as CustomEvent<{ info: { rdns: string; name: string; icon: string }; provider: Eip1193 }>).detail;
  if (!d?.provider || options.some((o) => o.id === d.info.rdns)) return;
  options = [...options, { id: d.info.rdns, name: d.info.name, icon: d.info.icon, provider: d.provider }];
  setWallet({ options });
});

const provider = (): Eip1193 | null => {
  if (chosen) return chosen;
  const saved = localStorage.getItem(CHOICE_KEY);
  const o = options.find((x) => x.id === saved) ?? (options.length === 1 ? options[0] : undefined);
  return o?.provider ?? (window as unknown as { ethereum?: Eip1193 }).ethereum ?? null;
};

let wallet: WalletState = { hasProvider: false, address: null, chainId: null, connecting: false, error: null, options: [], choosing: false };
const walletSubs = new Set<() => void>();
function setWallet(p: Partial<WalletState>) {
  wallet = { ...wallet, ...p };
  walletSubs.forEach((f) => f());
}
export const useWallet = () =>
  useSyncExternalStore(
    (f) => {
      walletSubs.add(f);
      return () => walletSubs.delete(f);
    },
    () => wallet,
  );
export const getWallet = () => wallet;
window.dispatchEvent(new Event("eip6963:requestProvider"));

/** Wallets differ in how they capitalise addresses; keep one form. */
const normal = (a?: string): Address | null => (a && /^0x[0-9a-fA-F]{40}$/.test(a) ? getAddress(a.toLowerCase()) : null);

const parseChain = (v: unknown) => (typeof v === "string" ? parseInt(v, 16) : typeof v === "number" ? v : null);

let listening: Eip1193 | null = null;
function listen(p: Eip1193) {
  if (listening === p || !p.on) return;
  listening = p;
  p.on("accountsChanged", (a) => {
    const list = a as string[];
    if (listening !== p) return;
    if (localStorage.getItem(DISCONNECTED_KEY)) return;
    setWallet({ address: normal(list?.[0]) });
  });
  p.on("chainChanged", (c) => listening === p && setWallet({ chainId: parseChain(c) }));
}

/** Silent reconnect on load: no prompt, skipped after an explicit disconnect. */
export async function restoreWallet() {
  const p = provider();
  setWallet({ hasProvider: !!p });
  if (!p) return;
  listen(p);
  try {
    const c = await p.request({ method: "eth_chainId" });
    setWallet({ chainId: parseChain(c) });
    if (localStorage.getItem(DISCONNECTED_KEY)) return;
    const a = (await p.request({ method: "eth_accounts" })) as string[];
    if (a?.[0]) setWallet({ address: normal(a[0]) });
  } catch {
    /* a locked wallet answers nothing until connect */
  }
}

const CHAIN_PARAMS = {
  chainId: "0x14a34",
  chainName: "Base Sepolia",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: ["https://sepolia.base.org"],
  blockExplorerUrls: ["https://sepolia.basescan.org"],
};

export async function switchChain() {
  const p = provider();
  if (!p) throw new Error("No browser wallet found.");
  try {
    await p.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN_PARAMS.chainId }] });
  } catch (e) {
    const code = (e as { code?: number })?.code ?? (e as { data?: { originalError?: { code?: number } } })?.data?.originalError?.code;
    if (code === 4902) await p.request({ method: "wallet_addEthereumChain", params: [CHAIN_PARAMS] });
    else throw e;
  }
  const c = await p.request({ method: "eth_chainId" });
  setWallet({ chainId: parseChain(c) });
}

export const closeChooser = () => setWallet({ choosing: false });

/** Connects. With several wallets installed and none picked yet, or none at all, the chooser opens instead. */
export async function connectWallet(pick?: unknown) {
  const option = options.find((o) => o === pick);
  if (option) {
    chosen = option.provider;
    localStorage.setItem(CHOICE_KEY, option.id);
  }
  const p = provider();
  if (!p || (!chosen && options.length > 1)) {
    setWallet({ hasProvider: !!p, choosing: true, error: null });
    return;
  }
  setWallet({ choosing: false });
  listen(p);
  setWallet({ connecting: true, error: null });
  try {
    const a = (await p.request({ method: "eth_requestAccounts" })) as string[];
    localStorage.removeItem(DISCONNECTED_KEY);
    setWallet({ address: normal(a?.[0]) });
    const c = parseChain(await p.request({ method: "eth_chainId" }));
    setWallet({ chainId: c });
    if (c !== CHAIN_ID) await switchChain().catch((e) => setWallet({ error: shortMessage(e) }));
  } catch (e) {
    setWallet({ error: shortMessage(e) });
  } finally {
    setWallet({ connecting: false });
  }
}

export function disconnectWallet() {
  localStorage.setItem(DISCONNECTED_KEY, "1");
  localStorage.removeItem(CHOICE_KEY);
  chosen = null;
  setWallet({ address: null, error: null });
}

/* ---------------------------------------------------------------- balances */

let balanceTick = 0;
const balanceSubs = new Set<() => void>();
export const bumpBalances = () => {
  balanceTick++;
  balanceSubs.forEach((f) => f());
};
export const useBalanceTick = () =>
  useSyncExternalStore(
    (f) => {
      balanceSubs.add(f);
      return () => balanceSubs.delete(f);
    },
    () => balanceTick,
  );

/* ---------------------------------------------------------------- tx log */

export type TxStatus = "checking" | "signing" | "pending" | "confirmed" | "failed" | "refused" | "cancelled";
export type TxEntry = {
  id: number;
  label: string;
  status: TxStatus;
  hash?: Hash;
  block?: bigint;
  gasUsed?: bigint;
  reason?: string;
  at: number;
};

let txs: TxEntry[] = [];
let txSeq = 0;
const txSubs = new Set<() => void>();
function putTx(e: TxEntry) {
  txs = [e, ...txs.filter((t) => t.id !== e.id)].slice(0, 30);
  txSubs.forEach((f) => f());
}
export const useTxLog = () =>
  useSyncExternalStore(
    (f) => {
      txSubs.add(f);
      return () => txSubs.delete(f);
    },
    () => txs,
  );

/* ---------------------------------------------------------------- errors */

export function shortMessage(e: unknown): string {
  if (e instanceof BaseError) return e.shortMessage || e.message;
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  return String(e);
}

function fmtArg(v: unknown): string {
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "string" && v.length > 20) return `${v.slice(0, 8)}…${v.slice(-4)}`;
  return String(v);
}

const PLAIN: Record<string, string> = {
  StoreBehind: "Base is behind on Parano1d blocks, so orders cannot be reserved right now.",
  NotDeepEnough: "The payment is not deep enough on Base yet. Wait for more blocks.",
  StalePayment: "This payment was made before the reservation.",
  WrongSender: "This payment came from a different NOID address than the one you reserved with.",
  ReceiptAlreadyUsed: "This payment has already been used for an order.",
  TooEarly: "It is too early for this step.",
  TooLate: "The order's deadline has passed.",
  TransferFailed: "The USDC transfer failed. Check your balance.",
  BadStatus: "The order has already moved on. Refresh to see where it stands.",
};

/** Turns a viem error into the contract's own words: error name and args, Error(string), or panic. */
export function decodeRevert(e: unknown): { reason: string; rejected: boolean } {
  if (e instanceof BaseError) {
    if (e.walk((x) => x instanceof UserRejectedRequestError)) return { reason: "You cancelled it in the wallet.", rejected: true };
    const rev = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    if (rev) {
      if (rev.data?.errorName) {
        const args = (rev.data.args ?? []).map(fmtArg).join(", ");
        const name = PLAIN[rev.data.errorName] ?? (rev.data.errorName === "Error" ? String(rev.data.args?.[0] ?? "") : `${rev.data.errorName}(${args})`);
        return { reason: name, rejected: false };
      }
      if (rev.reason) return { reason: rev.reason, rejected: false };
      if (rev.signature) return { reason: `Unknown contract error ${rev.signature}`, rejected: false };
    }
    const data = (e.walk((x) => typeof (x as { data?: unknown }).data === "string") as { data?: string } | null)?.data;
    if (data && data.startsWith("0x") && data.length >= 10) {
      try {
        const d = decodeErrorResult({ abi: allErrorsAbi, data: data as `0x${string}` });
        return { reason: `${d.errorName}(${(d.args ?? []).map(fmtArg).join(", ")})`, rejected: false };
      } catch {
        return { reason: `Unknown contract error ${data.slice(0, 10)}`, rejected: false };
      }
    }
  }
  const code = (e as { code?: number })?.code;
  if (code === 4001) return { reason: "You cancelled it in the wallet.", rejected: true };
  return { reason: shortMessage(e), rejected: false };
}

/* ---------------------------------------------------------------- writes */

function walletClient(account: Address) {
  const p = provider();
  if (!p) throw new Error("No browser wallet found.");
  return createWalletClient({ account, chain, transport: custom(p) });
}

/** Connects and switches network first if needed; returns the live account. */
export async function ensureSigner(): Promise<Address> {
  if (!wallet.address) await connectWallet();
  if (!wallet.address) throw new Error(wallet.error ?? "Connect a wallet first.");
  if (wallet.chainId !== CHAIN_ID) await switchChain();
  if (wallet.chainId !== CHAIN_ID) throw new Error("Switch the wallet to Base Sepolia.");
  return wallet.address;
}

export type Call = { label: string; address: Address; abi: Abi; functionName: string; args: readonly unknown[] };

/**
 * Simulates, then sends, then waits for the receipt. A call whose simulation reverts is never sent:
 * the entry shows the contract's reason as "refused". Returns the receipt on success.
 */
export async function runTx(call: Call): Promise<TransactionReceipt | null> {
  const id = ++txSeq;
  const entry: TxEntry = { id, label: call.label, status: "checking", at: Date.now() };
  putTx(entry);
  let account: Address;
  try {
    account = await ensureSigner();
  } catch (e) {
    putTx({ ...entry, status: "refused", reason: decodeRevert(e).reason });
    return null;
  }
  let request;
  try {
    const sim = await publicClient.simulateContract({ account, address: call.address, abi: call.abi, functionName: call.functionName, args: call.args } as never);
    request = (sim as { request: unknown }).request;
  } catch (e) {
    putTx({ ...entry, status: "refused", reason: decodeRevert(e).reason });
    return null;
  }
  putTx({ ...entry, status: "signing" });
  let hash: Hash;
  try {
    hash = await walletClient(account).writeContract(request as never);
  } catch (e) {
    const d = decodeRevert(e);
    putTx({ ...entry, status: d.rejected ? "cancelled" : "failed", reason: d.reason });
    return null;
  }
  putTx({ ...entry, status: "pending", hash });
  try {
    const rc = await publicClient.waitForTransactionReceipt({ hash, pollingInterval: 1500, timeout: 180_000 });
    if (rc.status === "success") {
      putTx({ ...entry, status: "confirmed", hash, block: rc.blockNumber, gasUsed: rc.gasUsed });
      bumpBalances();
      return rc;
    }
    // Mined but reverted: replay the call at that block to recover the reason.
    let reason = "Reverted on chain";
    try {
      await publicClient.simulateContract({ account, address: call.address, abi: call.abi, functionName: call.functionName, args: call.args, blockNumber: rc.blockNumber } as never);
    } catch (e) {
      reason = decodeRevert(e).reason;
    }
    putTx({ ...entry, status: "failed", hash, block: rc.blockNumber, gasUsed: rc.gasUsed, reason });
    bumpBalances();
    return null;
  } catch (e) {
    putTx({ ...entry, status: "failed", hash, reason: shortMessage(e) });
    return null;
  }
}

/** Approves exactly `amount` USDC for `spender` when the fresh allowance is short. */
export async function approveUsdcIfNeeded(spender: Address, amount: bigint, label: string): Promise<boolean> {
  try {
    const owner = await ensureSigner();
    if ((await readUsdcAllowance(owner, spender)) >= amount) return true;
  } catch (e) {
    // Without an entry here a failed read would leave the page waiting with nothing to explain it.
    putTx({ id: ++txSeq, label, status: "refused", reason: decodeRevert(e).reason, at: Date.now() });
    return false;
  }
  const rc = await runTx({ label, address: USDC, abi: erc20Abi, functionName: "approve", args: [spender, amount] });
  return rc != null;
}

export async function readUsdcAllowance(owner: Address, spender: Address) {
  return (await publicClient.readContract({ address: USDC, abi: erc20Abi, functionName: "allowance", args: [owner, spender] })) as bigint;
}

/** eth_call from `account`: true when the call would succeed right now. */
export async function wouldSucceed(address: Address, abi: Abi, functionName: string, args: readonly unknown[], account: Address | null) {
  try {
    await publicClient.simulateContract({ account: account ?? undefined, address, abi, functionName, args } as never);
    return { ok: true as const };
  } catch (e) {
    return { ok: false as const, reason: decodeRevert(e).reason };
  }
}
