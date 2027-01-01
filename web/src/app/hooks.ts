import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { decodeEventLog, type Address, type Hash } from "viem";
import { erc20Abi, headerStoreAbi, orderBookAbi } from "./abi";
import { publicClient, useBalanceTick } from "./chain";
import { DEPLOY_BLOCK, DEPLOYED, HEADER_STORE, LOG_LOOKBACK, LOG_RANGE, MAX_TIP_AGE, ORDER_BOOK, USDC } from "./config";
import { fetchBlocks, fetchOverview } from "./noid";

/* ---------------------------------------------------------------- generic poll */

export function usePoll<T>(key: string | null, load: () => Promise<T>, everyMs: number, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;
  const [nonce, setNonce] = useState(0);
  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    if (!key) {
      setData(null);
      return;
    }
    let alive = true;
    const run = async () => {
      setLoading(true);
      try {
        const d = await loadRef.current();
        if (alive) {
          setData(d);
          setError(null);
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (alive) setLoading(false);
      }
    };
    run();
    const t = window.setInterval(run, everyMs);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, everyMs, nonce, ...deps]);
  return { data, error, loading, refresh };
}

/**
 * Base's clock, not the visitor's: the offset between the latest block timestamp and the local clock
 * is refreshed every 20 s, so countdowns match what the contracts compare against.
 */
let clockOffset = 0;
let clockStarted = false;
async function syncClock() {
  try {
    const b = await publicClient.getBlock();
    clockOffset = Number(b.timestamp) - Date.now() / 1000;
  } catch {
    /* keep the last offset */
  }
}
const chainNow = () => Math.floor(Date.now() / 1000 + clockOffset);

export function useNow(everyMs = 1000) {
  const [now, setNow] = useState(chainNow);
  useEffect(() => {
    if (!clockStarted) {
      clockStarted = true;
      syncClock();
      window.setInterval(syncClock, 20000);
    }
    const t = window.setInterval(() => setNow(chainNow()), everyMs);
    return () => window.clearInterval(t);
  }, [everyMs]);
  return now;
}

/* ---------------------------------------------------------------- balances */

export function useBalances(address: Address | null) {
  const tick = useBalanceTick();
  return usePoll(
    address ? `bal:${address}` : null,
    async () => {
      const [eth, usdc] = await Promise.all([
        publicClient.getBalance({ address: address! }),
        publicClient.readContract({ address: USDC, abi: erc20Abi, functionName: "balanceOf", args: [address!] }) as Promise<bigint>,
      ]);
      return { eth, usdc };
    },
    15000,
    [tick],
  );
}

/* ---------------------------------------------------------------- orders */

export type Order = {
  id: bigint;
  buyer: Address;
  usdcAmount: bigint;
  noidAmount: bigint;
  minDepth: number;
  status: number;
  deadline: bigint;
  noidRecipient: `0x${string}`;
  seller: Address;
  deposit: bigint;
  sellerNoid: `0x${string}`;
  reservedAtTip: bigint;
  reservedUntil: bigint;
  claimTxid: `0x${string}`;
  claimHeight: bigint;
  claimedAt: bigint;
};

const MAX_ORDERS = 300;

async function readOrders(): Promise<{ count: bigint; orders: Order[] }> {
  const count = (await publicClient.readContract({ address: ORDER_BOOK!, abi: orderBookAbi, functionName: "orderCount" })) as bigint;
  // Ids may start at 0 or 1; read 0..count and keep the ones that exist.
  const hi = count;
  const lo = count > BigInt(MAX_ORDERS) ? count - BigInt(MAX_ORDERS) : 0n;
  const ids: bigint[] = [];
  for (let i = hi; i >= lo; i--) {
    ids.push(i);
    if (i === 0n) break;
  }
  const res = await publicClient.multicall({
    contracts: ids.map((id) => ({ address: ORDER_BOOK!, abi: orderBookAbi, functionName: "getOrder", args: [id] }) as const),
    allowFailure: true,
  });
  const orders: Order[] = [];
  res.forEach((r, i) => {
    if (r.status !== "success") return;
    const o = r.result as unknown as Omit<Order, "id">;
    if (Number(o.status) === 0) return;
    orders.push({ ...o, id: ids[i], status: Number(o.status), minDepth: Number(o.minDepth) });
  });
  return { count, orders };
}

let ordersTick = 0;
const ordersSubs = new Set<() => void>();
export const bumpOrders = () => {
  ordersTick++;
  ordersSubs.forEach((f) => f());
};
const useOrdersTick = () =>
  useSyncExternalStore(
    (f) => {
      ordersSubs.add(f);
      return () => ordersSubs.delete(f);
    },
    () => ordersTick,
  );

export function useOrders() {
  const tick = useOrdersTick();
  return usePoll(DEPLOYED ? "orders" : null, readOrders, 12000, [tick]);
}

export function useOrder(id: bigint | null) {
  const tick = useOrdersTick();
  return usePoll(
    DEPLOYED && id != null ? `order:${id}` : null,
    async () => {
      const count = (await publicClient.readContract({ address: ORDER_BOOK!, abi: orderBookAbi, functionName: "orderCount" })) as bigint;
      if (id! >= count) return { id: id!, status: 0 } as Order;
      const o = (await publicClient.readContract({ address: ORDER_BOOK!, abi: orderBookAbi, functionName: "getOrder", args: [id!] })) as unknown as Omit<Order, "id">;
      return { ...o, id: id!, status: Number(o.status), minDepth: Number(o.minDepth) } as Order;
    },
    8000,
    [tick],
  );
}

/* ---------------------------------------------------------------- relay */

export type StoreTip = { id: `0x${string}`; height: bigint; timestamp: bigint; cumulativeWork: bigint; txRoot: `0x${string}` };

export function useStoreTip() {
  return usePoll(
    HEADER_STORE ? "storeTip" : null,
    async (): Promise<StoreTip> => {
      const [id, height] = (await publicClient.readContract({ address: HEADER_STORE!, abi: headerStoreAbi, functionName: "bestTip" })) as [`0x${string}`, bigint];
      const h = (await publicClient.readContract({ address: HEADER_STORE!, abi: headerStoreAbi, functionName: "getHeader", args: [id] })) as {
        timestamp: bigint;
        cumulativeWork: bigint;
        txRoot: `0x${string}`;
      };
      return { id, height, timestamp: h.timestamp, cumulativeWork: h.cumulativeWork, txRoot: h.txRoot };
    },
    10000,
  );
}

/** Whether Base has recent Parano1d blocks, which selling depends on. Null until the store is read. */
export function useSelling() {
  const { data: tip } = useStoreTip();
  const now = useNow(5000);
  if (!tip) return null;
  const age = now - Number(tip.timestamp);
  return { open: age <= MAX_TIP_AGE, age };
}

export function useNoidTip() {
  return usePoll("noidTip", fetchOverview, 15000);
}

/** Latest block reward in NOID, read from the explorer. */
export function useNoidReward() {
  return usePoll(
    "noidReward",
    async () => {
      const b = await fetchBlocks(5);
      const r = b.find((x) => x.canonical && x.reward_micronoid)?.reward_micronoid;
      return r ? Number(r) / 1e6 : null;
    },
    120000,
  );
}

/* ---------------------------------------------------------------- event scanner */

export type ChainEvent = {
  name: string;
  args: Record<string, unknown>;
  blockNumber: bigint;
  txHash: Hash;
  logIndex: number;
  address: Address;
};

type ScanState = {
  events: ChainEvent[];
  from: bigint | null;
  to: bigint | null;
  scanning: boolean;
  error: string | null;
  floor: bigint;
};

let scan: ScanState = { events: [], from: null, to: null, scanning: false, error: null, floor: BigInt(DEPLOY_BLOCK ?? 0) };
const scanSubs = new Set<() => void>();
function setScan(p: Partial<ScanState>) {
  scan = { ...scan, ...p };
  scanSubs.forEach((f) => f());
}

const scanAddresses = [ORDER_BOOK, HEADER_STORE].filter(Boolean) as Address[];
const eventAbi = [...orderBookAbi, ...headerStoreAbi];

async function getLogsRange(from: bigint, to: bigint): Promise<ChainEvent[]> {
  const out: ChainEvent[] = [];
  const chunks: [bigint, bigint][] = [];
  const step = BigInt(Math.max(1, LOG_RANGE));
  for (let a = from; a <= to; a += step) chunks.push([a, a + step - 1n > to ? to : a + step - 1n]);
  let i = 0;
  const worker = async () => {
    while (i < chunks.length) {
      const [a, b] = chunks[i++];
      let tries = 0;
      for (;;) {
        try {
          const logs = await publicClient.getLogs({ address: scanAddresses, fromBlock: a, toBlock: b });
          for (const l of logs) {
            try {
              const d = decodeEventLog({ abi: eventAbi, data: l.data, topics: l.topics });
              out.push({ name: d.eventName, args: d.args as Record<string, unknown>, blockNumber: l.blockNumber!, txHash: l.transactionHash!, logIndex: l.logIndex!, address: l.address });
            } catch {
              /* a log this ABI does not describe */
            }
          }
          break;
        } catch (e) {
          if (++tries > 3) throw e;
          await new Promise((r) => setTimeout(r, 600 * tries));
        }
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}

function merge(events: ChainEvent[]) {
  const seen = new Set(scan.events.map((e) => `${e.txHash}:${e.logIndex}`));
  const add = events.filter((e) => !seen.has(`${e.txHash}:${e.logIndex}`));
  return [...scan.events, ...add].sort((x, y) => (x.blockNumber === y.blockNumber ? y.logIndex - x.logIndex : x.blockNumber > y.blockNumber ? -1 : 1));
}

let scanStarted = false;
async function scanForward() {
  if (scan.scanning) return;
  setScan({ scanning: true });
  try {
    const head = await publicClient.getBlockNumber();
    let from: bigint;
    if (scan.to == null) {
      const back = head - BigInt(LOG_LOOKBACK);
      from = back > scan.floor ? back : scan.floor;
      setScan({ from });
    } else from = scan.to + 1n;
    if (from <= head) {
      const ev = await getLogsRange(from, head);
      setScan({ events: merge(ev), to: head, error: null });
    }
  } catch (e) {
    setScan({ error: e instanceof Error ? e.message.split("\n")[0] : String(e) });
  } finally {
    setScan({ scanning: false });
  }
}

export async function scanOlder() {
  if (scan.scanning || scan.from == null || scan.from <= scan.floor) return;
  setScan({ scanning: true });
  try {
    const to = scan.from - 1n;
    const back = to - BigInt(LOG_LOOKBACK) + 1n;
    const from = back > scan.floor ? back : scan.floor;
    const ev = await getLogsRange(from, to);
    setScan({ events: merge(ev), from, error: null });
  } catch (e) {
    setScan({ error: e instanceof Error ? e.message.split("\n")[0] : String(e) });
  } finally {
    setScan({ scanning: false });
  }
}

export function useEvents() {
  useEffect(() => {
    if (!DEPLOYED || scanStarted) return;
    scanStarted = true;
    scanForward();
    window.setInterval(scanForward, 12000);
  }, []);
  return useSyncExternalStore(
    (f) => {
      scanSubs.add(f);
      return () => scanSubs.delete(f);
    },
    () => scan,
  );
}

/* ---------------------------------------------------------------- block times */

const blockTimes = new Map<bigint, number>();
export function useBlockTime(block: bigint | null) {
  const [t, setT] = useState<number | null>(block != null ? blockTimes.get(block) ?? null : null);
  useEffect(() => {
    if (block == null || blockTimes.has(block)) return;
    let alive = true;
    publicClient
      .getBlock({ blockNumber: block })
      .then((b) => {
        blockTimes.set(block, Number(b.timestamp));
        if (alive) setT(Number(b.timestamp));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [block]);
  return block != null ? blockTimes.get(block) ?? t : null;
}
