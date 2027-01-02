import { NOID_API } from "./config";

/* ---------- Parano1d addresses: bech32m, hrp "o", 32-byte owner ---------- */

const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32M = 0x2bc830a3;

function polymod(values: number[]) {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const b = chk >>> 25;
    chk = (((chk & 0x1ffffff) << 5) ^ v) >>> 0;
    for (let i = 0; i < 5; i++) if ((b >>> i) & 1) chk = (chk ^ G[i]) >>> 0;
  }
  return chk >>> 0;
}
const hrpExpand = (h: string) => [...[...h].map((c) => c.charCodeAt(0) >> 5), 0, ...[...h].map((c) => c.charCodeAt(0) & 31)];

function convert(data: number[], from: number, to: number, pad: boolean): number[] | null {
  let acc = 0;
  let bits = 0;
  const out: number[] = [];
  const max = (1 << to) - 1;
  for (const v of data) {
    acc = (acc << from) | v;
    bits += from;
    while (bits >= to) {
      bits -= to;
      out.push((acc >> bits) & max);
    }
  }
  if (pad) {
    if (bits > 0) out.push((acc << (to - bits)) & max);
  } else if (bits >= from || ((acc << (to - bits)) & max) !== 0) return null;
  return out;
}

/** o1... address -> 0x + 64 hex, or null when the checksum fails. */
export function noidAddressToHex(address: string): `0x${string}` | null {
  const a = address.trim().toLowerCase();
  const sep = a.lastIndexOf("1");
  if (sep < 1 || a.slice(0, sep) !== "o") return null;
  const data: number[] = [];
  for (const c of a.slice(sep + 1)) {
    const i = CHARSET.indexOf(c);
    if (i < 0) return null;
    data.push(i);
  }
  if (data.length < 7 || polymod([...hrpExpand("o"), ...data]) !== BECH32M) return null;
  const bytes = convert(data.slice(0, -6), 5, 8, false);
  if (!bytes || bytes.length !== 32) return null;
  return `0x${bytes.map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** 0x + 64 hex -> o1... address. */
export function hexToNoidAddress(hex: string): string | null {
  const h = hex.replace(/^0x/, "");
  if (!/^[0-9a-fA-F]{64}$/.test(h)) return null;
  const bytes = h.match(/../g)!.map((x) => parseInt(x, 16));
  const data = convert(bytes, 8, 5, true)!;
  const values = [...hrpExpand("o"), ...data, 0, 0, 0, 0, 0, 0];
  const mod = polymod(values) ^ BECH32M;
  const checksum = [0, 1, 2, 3, 4, 5].map((i) => (mod >>> (5 * (5 - i))) & 31);
  return "o1" + [...data, ...checksum].map((d) => CHARSET[d]).join("");
}

/** Accepts an o1 address or a 32-byte hex value; returns the bytes32 the contract stores. */
export function parseNoidOwner(input: string): { hex: `0x${string}`; address: string } | { error: string } | null {
  const v = input.trim();
  if (!v) return null;
  if (/^o1/i.test(v)) {
    const hex = noidAddressToHex(v);
    return hex ? { hex, address: hexToNoidAddress(hex)! } : { error: "That o1 address does not pass its checksum." };
  }
  const h = v.replace(/^0x/i, "");
  if (/^[0-9a-fA-F]{64}$/.test(h)) {
    const hex = `0x${h.toLowerCase()}` as `0x${string}`;
    return { hex, address: hexToNoidAddress(hex)! };
  }
  return { error: "Paste an o1 address or 32 bytes of hex (64 characters)." };
}

/* ---------- Units ---------- */

export const UNOID = 1_000_000n;
export const UUSDC = 1_000_000n;

/** Parses a decimal string into integer base units with `decimals` places. */
export function parseUnits6(v: string): bigint | null {
  const s = v.trim();
  if (!/^\d+(\.\d{0,6})?$/.test(s) && !/^\.\d{1,6}$/.test(s)) return null;
  const [w, f = ""] = s.split(".");
  return BigInt(w || "0") * 1_000_000n + BigInt((f + "000000").slice(0, 6));
}

export function fmt6(v: bigint, maxFrac = 2): string {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const whole = a / 1_000_000n;
  let frac = (a % 1_000_000n).toString().padStart(6, "0").slice(0, maxFrac);
  frac = frac.replace(/0+$/, "");
  const w = whole.toLocaleString("en-US");
  return `${neg ? "-" : ""}${w}${frac ? "." + frac : ""}`;
}

export const short = (s: string, a = 6, b = 4) => (s.length > a + b + 2 ? `${s.slice(0, a)}…${s.slice(-b)}` : s);

/* ---------- Explorer reads ---------- */

export type ExplorerTx = {
  txid: string;
  status: string;
  confirmed_height?: number | null;
  kind?: string;
  from?: string;
  fee_micronoid?: string;
  block?: { height: number; hash: string; ts: number; canonical: boolean } | null;
  outputs?: { idx: number; owner: string; micronoid: string; change: boolean }[];
  inputs?: { owner: string; micronoid: string }[];
  confirmations?: number;
  tip_height?: number;
};

export type ExplorerReceipt = {
  txid: string;
  height: number;
  kind: string;
  block_hash: string;
  tx_root: string;
  confirmed_unix: number;
  inputs: { address: string; slot: number }[];
  outputs: { address: string; amount_micronoid: string; slot: number }[];
  receipt_hex: string;
};

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${NOID_API}${path}`, { cache: "no-store" });
  if (!r.ok) {
    let msg = `${r.status}`;
    try {
      const j = await r.json();
      msg = j?.error?.message ?? j?.error ?? j?.message ?? msg;
    } catch {
      /* body was not JSON */
    }
    throw new Error(typeof msg === "string" ? msg : `${r.status}`);
  }
  return (await r.json()) as T;
}

export const normalizeTxid = (v: string) => {
  const h = v.trim().replace(/^0x/i, "").toLowerCase();
  return /^[0-9a-f]{64}$/.test(h) ? h : null;
};

export const fetchTx = (txid: string) => getJson<ExplorerTx>(`/tx/${txid}`);
export const fetchReceipt = (txid: string) => getJson<ExplorerReceipt>(`/tx/${txid}/receipt`);
export const fetchOverview = () => getJson<{ tip_height: number; tip_ts: number; tip_hash: string; noid_usd?: { price_usd: number; change_24h_pct?: number } }>("/overview");
export const fetchBlocks = (limit = 20) =>
  getJson<{ height: number; hash?: string; ts: number; canonical: boolean; reward_micronoid?: string }[]>(`/blocks?limit=${limit}`);

/** Has this address ever appeared on Parano1d? null when the explorer gave no clear answer. */
export async function addressSeen(address: string): Promise<boolean | null> {
  try {
    const r = await fetch(`${NOID_API}/wallets/${address}`, { cache: "no-store" });
    return r.ok ? true : r.status === 404 ? false : null;
  } catch {
    return null;
  }
}

/** Cleans pasted receipt text into 0x-prefixed hex, or null. */
export function normalizeReceiptHex(v: string): `0x${string}` | null {
  const h = v.replace(/\s+/g, "").replace(/^0x/i, "");
  return h.length >= 64 && h.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(h) ? `0x${h.toLowerCase()}` : null;
}
