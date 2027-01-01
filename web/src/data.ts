import { useEffect, useState } from "react";

const API = "https://api.noidium.com/v1";

export type Block = {
  height: number;
  ts: number;
  tx_count: number;
  canonical: boolean;
  miner_entity?: { name?: string; kind?: string } | null;
};

export type Overview = {
  tip_height: number;
  tip_ts: number;
  noid_usd?: { price_usd: number; volume_24h_usd: number; change_24h_pct: number; source: string };
};

export type BookLevel = { price: number; amount: number };
export type Book = { bids: BookLevel[]; asks: BookLevel[]; ts: number };

export type Stats = {
  blocks_24h: number;
  txs_24h: number;
  addresses_with_balance: number;
  estimated_hashrate_hs: number;
};

function usePoll<T>(path: string, everyMs: number): { data: T | null; error: boolean } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch(`${API}${path}`, { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        const j = (await r.json()) as T;
        if (alive) {
          setData(j);
          setError(false);
        }
      } catch {
        if (alive) setError(true);
      }
    };
    load();
    const id = window.setInterval(load, everyMs);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [path, everyMs]);
  return { data, error };
}

export const useOverview = () => usePoll<Overview>("/overview", 15000);
export const useBlocks = () => usePoll<Block[]>("/blocks?limit=26", 10000);
export const useBook = () => usePoll<Book>("/markets/safetrade/noidusdt/book", 30000);
export const useStats = () => usePoll<Stats>("/chain/stats", 30000);

export function useNow(everyMs = 1000) {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now() / 1000), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}

export const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");

export function ago(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

export function bookSummary(book: Book | null) {
  if (!book || !book.bids?.length || !book.asks?.length) return null;
  const bids = [...book.bids].sort((a, b) => b.price - a.price);
  const asks = [...book.asks].sort((a, b) => a.price - b.price);
  const bid = bids[0].price;
  const ask = asks[0].price;
  const mid = (bid + ask) / 2;
  const spreadPct = ((ask - bid) / mid) * 100;
  const within = (pct: number) =>
    bids.filter((l) => l.price >= mid * (1 - pct / 100)).reduce((s, l) => s + l.price * l.amount, 0) +
    asks.filter((l) => l.price <= mid * (1 + pct / 100)).reduce((s, l) => s + l.price * l.amount, 0);
  return { bids, asks, bid, ask, mid, spreadPct, depth2: within(2), depth5: within(5) };
}
