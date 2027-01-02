// Live rehearsal of a whole order on Base Sepolia without holding NOID.
//
// Mining pools pay the same miners again and again. This tool opens two orders that name such a
// payment (pool as the sender, miner as the recipient), reserves both, waits for the pool's next
// real mainnet payment, and takes the first order through claim and settle. On the way it sends
// claims the contract must refuse: too early, an older payment, an edited receipt, and the same
// receipt for the second order.
//
// What this shows: the live contracts settle on a real payment made after the reservation.
// What it does not show: a trade. One test key is both buyer and seller, and neither the pool nor
// the miner took part. Every result it writes says so.
//
//   node rehearse.ts [--rpc URL] [--min-chance 0.6]
//
// Needs REHEARSAL_PRIVATE_KEY in contracts/.env (not the relayer's key: two processes sharing a key
// clash on nonces), with about 0.001 test ETH and 4 test USDC, and `session.sh watch` running.
// Progress is saved after every step, so a stopped run continues where it was.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BaseError, ContractFunctionRevertedError, createPublicClient, createWalletClient, hexToBytes, bytesToHex, http, parseAbi, parseEventLogs, type Abi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const API = "https://api.noidium.com/v1";
const GAS_CAP = 16_777_216n;
const DEPTH = 18;
const USDC_AMOUNT = 1_000_000n; // 1 test USDC per order
const WINDOW = 85; // blocks after reserving in which a payment can still be claimed inside 60 minutes

const arg = (k: string, d: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const json = (p: string) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const dep = json("contracts/deployments/base-sepolia.json");
const bookAbi = json("contracts/out/OrderBook.sol/OrderBook.json").abi as Abi;
const storeAbi = json("contracts/out/HeaderStore.sol/HeaderStore.json").abi as Abi;
const verifierAbi = json("contracts/out/ReceiptVerifier.sol/ReceiptVerifier.json").abi as Abi;
// claim() bubbles up the verifier's and the store's errors, so decode against all three.
const claimAbi = [...bookAbi, ...[...storeAbi, ...verifierAbi].filter((x) => x.type === "error")] as Abi;
const erc20 = parseAbi(["function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"]);

const key = readFileSync(join(ROOT, "contracts/.env"), "utf8").match(/^REHEARSAL_PRIVATE_KEY=(0x[0-9a-fA-F]{64})/m)?.[1] as Hex;
if (!key) throw new Error("REHEARSAL_PRIVATE_KEY is missing from contracts/.env");
const account = privateKeyToAccount(key);
const transport = http(arg("--rpc", "https://sepolia.base.org"), { retryCount: 5, retryDelay: 1000 });
const pub = createPublicClient({ chain: baseSepolia, transport });
const wallet = createWalletClient({ account, chain: baseSepolia, transport });

type Flow = { from: string; to: string; pool: string | null; last: number; lastTxid: string; gaps: number[]; min: bigint };
type State = {
  orderBook: string; flow: Flow; ids: string[]; reservedAt?: number; reservedAtTip?: number;
  txid?: string; height?: number; refusals: Record<string, { error: string; tx: Hex }>; txs: Record<string, Hex>; claimedAt?: number; settled?: boolean;
};
const STATE = join(process.env.HOME!, ".outpost/rehearsal.json");
let s: State | null = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : null;
if (s && (s.settled || s.orderBook !== dep.orderBook)) s = null;
const save = () => {
  mkdirSync(dirname(STATE), { recursive: true });
  writeFileSync(STATE, JSON.stringify(s, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2));
};
const sleep = (sec: number) => new Promise((r) => setTimeout(r, sec * 1000));
const log = (m: string) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);

async function api(path: string): Promise<any> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(API + path);
      if (!r.ok) throw new Error(`${r.status} ${path}`);
      return await r.json();
    } catch (e) {
      if (i >= 5) throw e;
      await sleep(3 * (i + 1));
    }
  }
}

/** o1 address (bech32m) to the 32-byte owner the contract stores; the checksum must pass. */
function owner(addr: string): Hex {
  const C = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  const d = [...addr.slice(2)].map((c) => C.indexOf(c));
  let chk = 1;
  for (const v of ["o".charCodeAt(0) >> 5, 0, "o".charCodeAt(0) & 31, ...d]) {
    const b = chk >>> 25;
    chk = (((chk & 0x1ffffff) << 5) ^ v) >>> 0;
    for (let i = 0; i < 5; i++) if ((b >>> i) & 1) chk = (chk ^ G[i]) >>> 0;
  }
  if (!addr.startsWith("o1") || d.includes(-1) || chk !== 0x2bc830a3) throw new Error(`bad address ${addr}`);
  let acc = 0, bits = 0;
  const out: number[] = [];
  for (const v of d.slice(0, -6)) {
    acc = ((acc << 5) | v) & 0xfff;
    bits += 5;
    if (bits >= 8) out.push((acc >> (bits -= 8)) & 255);
  }
  if (out.length !== 32) throw new Error(`bad address length ${addr}`);
  return bytesToHex(new Uint8Array(out));
}

const read = (address: Hex, abi: Abi, functionName: string, args: unknown[] = []) => pub.readContract({ address, abi, functionName, args }) as Promise<any>;

async function send(label: string, address: Hex, abi: Abi | typeof erc20, functionName: string, args: unknown[]) {
  const est = await pub.estimateContractGas({ account, address, abi: abi as Abi, functionName, args });
  const gas = (est * 12n) / 10n > GAS_CAP ? GAS_CAP : (est * 12n) / 10n;
  const base = (await pub.getBlock()).baseFeePerGas ?? 0n;
  const hash = await wallet.writeContract({ address, abi: abi as Abi, functionName, args, gas, maxPriorityFeePerGas: 100000n, maxFeePerGas: base * 2n + 100000n });
  const rc = await pub.waitForTransactionReceipt({ hash, confirmations: 2 });
  if (rc.status !== "success") throw new Error(`${label} reverted: ${hash}`);
  log(`${label}: ${hash}`);
  if (s) { s.txs[label] = hash; save(); }
  return rc;
}

/** Sends a claim that must fail, and records the contract's own error and the failed transaction. */
async function refuse(label: string, id: string, receipt: Hex, expected: string[]) {
  if (!s || s.refusals[label]) return;
  let error = "";
  try {
    await pub.simulateContract({ account, address: dep.orderBook, abi: claimAbi, functionName: "claim", args: [BigInt(id), receipt], gas: 60_000_000n });
  } catch (e) {
    const r = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
    error = r instanceof ContractFunctionRevertedError ? (r.data?.errorName ?? r.signature ?? "") : "";
    if (!error) throw e; // an RPC failure is not a refusal
  }
  if (!error) throw new Error(`${label}: the contract ACCEPTED a claim it must refuse`);
  if (!expected.includes(error)) throw new Error(`${label}: refused with ${error}, expected ${expected.join(" or ")}`);
  const base = (await pub.getBlock()).baseFeePerGas ?? 0n;
  const hash = await wallet.writeContract({ address: dep.orderBook, abi: claimAbi, functionName: "claim", args: [BigInt(id), receipt], gas: GAS_CAP, maxPriorityFeePerGas: 100000n, maxFeePerGas: base * 2n + 100000n });
  const rc = await pub.waitForTransactionReceipt({ hash, confirmations: 2 });
  if (rc.status !== "reverted") throw new Error(`${label}: the transaction went through: ${hash}`);
  // Running out of gas also reverts, and would prove nothing about the check.
  if (rc.gasUsed >= (GAS_CAP * 98n) / 100n) throw new Error(`${label}: ran out of gas instead of being refused: ${hash}`);
  s.refusals[label] = { error, tx: hash };
  save();
  log(`refused (${label}): ${error} ${hash}`);
}

const receiptOf = async (txid: string) => {
  const h = (await api(`/tx/${txid}/receipt`)).receipt_hex as string;
  return (h.startsWith("0x") ? h : `0x${h}`) as Hex;
};

/** Ordinary one-page, one-recipient payments of the last few days, grouped by sender and recipient. */
async function flows(): Promise<Flow[]> {
  const all = new Map<string, any>();
  let before: number | null = null;
  for (let i = 0; i < 60; i++) {
    const { txs } = await api(`/txs?limit=50&kind=payment${before ? `&before=${before}` : ""}`);
    if (!txs?.length) break;
    for (const t of txs) all.set(t.txid, t);
    const low = Math.min(...txs.map((t: any) => t.height));
    before = before !== null && low + 1 >= before ? before - 1 : low + 1;
  }
  const by = new Map<string, any[]>();
  for (const t of all.values()) {
    if (t.kind !== "payment" || t.pages !== 1 || t.recipients !== 1 || !t.first_recipient) continue;
    const k = `${t.from}|${t.first_recipient}`;
    by.set(k, [...(by.get(k) ?? []), t]);
  }
  return [...by.values()].filter((v) => v.length >= 15).map((v) => {
    v.sort((a, b) => a.height - b.height);
    const l = v[v.length - 1];
    return {
      from: l.from, to: l.first_recipient, pool: l.from_entity?.name ?? null, last: l.height, lastTxid: l.txid,
      gaps: v.slice(1).map((x, i) => x.height - v[i].height), min: v.map((x) => BigInt(x.value_micronoid)).reduce((a, b) => (a < b ? a : b)),
    };
  });
}

/** Share of past gaps, among those at least this long already, that ended within the window. */
function chance(f: Flow, tip: number) {
  const open = f.gaps.filter((g) => g > tip - f.last);
  return open.length < 5 ? 0 : open.filter((g) => g <= tip - f.last + WINDOW).length / open.length;
}

async function start() {
  const want = Number(arg("--min-chance", "0.6"));
  for (;;) {
    const [, tip] = await read(dep.headerStore, storeAbi, "bestTip");
    const ranked = (await flows()).map((f) => ({ f, p: chance(f, Number(tip)) })).sort((a, b) => b.p - a.p);
    const best = ranked[0];
    log(`store tip ${tip}; best flow ${best?.f.pool ?? best?.f.from.slice(0, 12)} last paid at ${best?.f.last}, chance ${best?.p.toFixed(2)}`);
    if (best && best.p >= want) {
      s = { orderBook: dep.orderBook, flow: best.f, ids: [], refusals: {}, txs: {} };
      const need = 2n * (USDC_AMOUNT + 1_000_000n);
      const have = (await read(dep.usdc, erc20 as unknown as Abi, "balanceOf", [account.address])) as bigint;
      if (have < need) throw new Error(`needs ${need} USDC units, has ${have}`);
      await send("approve", dep.usdc, erc20, "approve", [dep.orderBook, need]);
      const deadline = (await pub.getBlock()).timestamp + 75n * 60n;
      for (const n of ["A", "B"]) {
        const rc = await send(`open ${n}`, dep.orderBook, bookAbi, "createOrder", [USDC_AMOUNT, best.f.min / 2n || 1n, owner(best.f.to), deadline, DEPTH]);
        s.ids.push(String((parseEventLogs({ abi: bookAbi, logs: rc.logs, eventName: "OrderCreated" })[0] as any).args.id));
        save();
      }
      for (const [i, n] of ["A", "B"].entries()) await send(`reserve ${n}`, dep.orderBook, bookAbi, "reserve", [BigInt(s.ids[i]), owner(best.f.from)]);
      // The later reservation has the higher tip; a payment above it counts for both orders.
      const o = await read(dep.orderBook, bookAbi, "getOrder", [BigInt(s.ids[1])]);
      s.reservedAtTip = Number(o.reservedAtTip);
      // Paid after reserving must also be true on Parano1d itself, not only against the store's tip.
      s.reservedAt = Math.max(s.reservedAtTip, (await api("/chain/stats")).tip_height);
      save();
      return;
    }
    await sleep(120);
  }
}

async function main() {
  log(`rehearsal key ${account.address}, order book ${dep.orderBook}`);
  if (s && s.reservedAt === undefined) throw new Error(`a run stopped while opening orders; refund them after their deadline and remove ${STATE}`);
  if (!s) await start();
  const st = s!;
  const [a, b] = st.ids;
  log(`orders ${a} and ${b}: waiting for ${st.flow.pool ?? st.flow.from} to pay ${st.flow.to.slice(0, 14)}… above block ${st.reservedAt}`);

  while (!st.txid) {
    const { txs } = await api("/txs?limit=50&kind=payment");
    const hit = txs.filter((t: any) => t.pages === 1 && t.from === st.flow.from && t.first_recipient === st.flow.to && t.height > st.reservedAt!).pop();
    if (hit) {
      st.txid = hit.txid; st.height = hit.height; save();
      log(`payment ${hit.txid} in block ${hit.height}`);
      break;
    }
    const o = await read(dep.orderBook, bookAbi, "getOrder", [BigInt(a)]);
    if ((await pub.getBlock()).timestamp > o.reservedUntil) {
      log("no payment arrived in time; giving both reservations back");
      for (const id of [a, b]) await send(`expire ${id}`, dep.orderBook, bookAbi, "expireReservation", [BigInt(id)]);
      st.settled = true; save(); // finished without a settlement; the next run starts fresh
      process.exitCode = 2;
      return;
    }
    await sleep(20);
  }

  const receipt = await receiptOf(st.txid!);
  if (!st.txs["claim A"]) {
    // Too early: the payment's block must be stored but not yet 18 deep.
    for (;;) {
      const [, tip] = await read(dep.headerStore, storeAbi, "bestTip");
      if (Number(tip) >= st.height!) break;
      await sleep(15);
    }
    await send("store page hash", dep.receiptVerifier, verifierAbi, "cachePages", [receipt, 0n, 1n]);
    if (!(await read(dep.headerStore, storeAbi, "isFinal", [BigInt(st.height!), BigInt(DEPTH)]))) await refuse("claimed before 18 blocks", a, receipt, ["NotDeepEnough"]);

    if (st.flow.last > dep.checkpointHeight && st.flow.last <= st.reservedAtTip!) {
      const old = await receiptOf(st.flow.lastTxid);
      await send("store old page hash", dep.receiptVerifier, verifierAbi, "cachePages", [old, 0n, 1n]);
      await refuse("payment made before the reservation", a, old, ["StalePayment"]);
    }

    while (!(await read(dep.headerStore, storeAbi, "isFinal", [BigInt(st.height!), BigInt(DEPTH)]))) await sleep(15);

    // Raise the paid amount inside the receipt by one unit.
    const raw = hexToBytes(receipt);
    const paid = BigInt((await api(`/tx/${st.txid}`)).outputs.find((o: any) => o.owner === st.flow.to).micronoid);
    const le = new Uint8Array(8);
    new DataView(le.buffer).setBigUint64(0, paid, true);
    const at = raw.findIndex((_, i) => i + 8 <= raw.length && le.every((x, j) => raw[i + j] === x));
    if (at < 0) throw new Error("the paid amount is not where the receipt format says it is");
    raw[at] ^= 1;
    await refuse("receipt with an edited amount", a, bytesToHex(raw), ["BadBalance", "SummaryMismatch", "MerkleRootMismatch"]);

    await send("claim A", dep.orderBook, claimAbi, "claim", [BigInt(a), receipt]);
  }
  await refuse("same receipt for a second order", b, receipt, ["ReceiptAlreadyUsed"]);

  const order = await read(dep.orderBook, bookAbi, "getOrder", [BigInt(a)]);
  log(`claimed; settling after ${new Date((Number(order.claimedAt) + 900) * 1000).toISOString().slice(11, 19)} UTC`);
  while ((await pub.getBlock()).timestamp < order.claimedAt + 905n) await sleep(20);
  const before = (await read(dep.usdc, erc20 as unknown as Abi, "balanceOf", [account.address])) as bigint;
  await send("settle A", dep.orderBook, bookAbi, "settle", [BigInt(a)]);
  const after = (await read(dep.usdc, erc20 as unknown as Abi, "balanceOf", [account.address])) as bigint;
  st.settled = true; save();

  writeFileSync(join(ROOT, "contracts/deployments/rehearsal.json"), JSON.stringify({
    note: "Rehearsal, not a trade: one test key was buyer and seller, and the NOID payment was a mining pool's ordinary payout to its miner, neither of whom took part.",
    orderBook: dep.orderBook, orders: st.ids, noidTxid: st.txid, noidHeight: st.height, parano1dTipAtReservation: st.reservedAt,
    usdcPaidOut: Number(after - before) / 1e6, transactions: st.txs, refusals: st.refusals,
  }, null, 2) + "\n");
  log(`settled: ${Number(after - before) / 1e6} test USDC released by the contract`);
}

main().catch((e) => {
  console.error(e?.shortMessage || e?.message || e);
  process.exit(1);
});
