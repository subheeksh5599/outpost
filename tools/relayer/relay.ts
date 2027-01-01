// OutPost relayer: posts real Parano1d mainnet headers to the HeaderStore on Base Sepolia.
//
// Header source: a peer-to-peer verified header file. `paramo1d run --once` (the independent
// Parano1d verifier, built from its public source) syncs every mainnet header over
// mainnet P2P, checks each one with noid_chain's header rules, and writes them as raw 212-byte
// records to <data-dir>/<bundle>/headers.bin. The relayer refreshes that file, finds where the
// store's best branch meets the file's chain, and posts the next headers in batches that fit
// Base's per-transaction gas cap (2^24).
//
// Usage:
//   node relay.ts [--dry-run] [--count N] [--batch 2] [--no-sync]
//                 [--store 0x..] [--rpc URL] [--data-dir DIR] [--paramo1d BIN] [--artifacts DIR]
//                 [--tip WEI] [--min-balance ETH] [--watch SECONDS] [--hours H]
// --watch keeps going: sync, post what is new, wait, repeat. It stops after --hours (default 2) or
// when the balance reaches the reserve. A failed round is reported and retried on the next one.
// Defaults come from ../../contracts/deployments/base-sepolia.json and ../../contracts/.env.
// The private key is read from contracts/.env inside this process only and never printed.
// --dry-run sends nothing: every batch is simulated with eth_call and priced with eth_estimateGas
// against the live store (works with an unfunded key or no key at all).

import { readFileSync, existsSync, readdirSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, http, parseAbi, type Hex, bytesToHex, formatEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const HEADER = 212;
const TX_GAS_CAP = 16_777_216n;

const ABI = parseAbi([
  "function bestTip() view returns (bytes32 id, uint64 height)",
  "function canonicalAt(uint64 height) view returns (bytes32)",
  "function checkpointHeight() view returns (uint64)",
  "function submitHeaders(bytes rawHeaders)",
]);

function args() {
  const a = process.argv.slice(2);
  const o: Record<string, string | boolean> = {};
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith("--")) continue;
    const k = a[i].slice(2);
    if (i + 1 < a.length && !a[i + 1].startsWith("--")) o[k] = a[++i];
    else o[k] = true;
  }
  return o;
}

function readEnv(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

function latestHeaders(dataDir: string): string {
  const accepted = join(dataDir, "accepted.json");
  if (existsSync(accepted)) {
    const b = JSON.parse(readFileSync(accepted, "utf8")).bundle;
    const p = join(dataDir, b, "headers.bin");
    if (existsSync(p)) return p;
  }
  const c = readdirSync(dataDir).filter((d) => d.startsWith("candidate-")).sort();
  if (!c.length) throw new Error(`no header bundle in ${dataDir}`);
  return join(dataDir, c[c.length - 1], "headers.bin");
}

class HeaderFile {
  fd: number;
  count: number;
  path: string;
  constructor(path: string) {
    this.path = path;
    this.fd = openSync(path, "r");
    const size = statSync(path).size;
    if (size % HEADER) throw new Error("truncated header file");
    this.count = size / HEADER;
  }
  raw(h: number): Uint8Array {
    const b = new Uint8Array(HEADER);
    if (readSync(this.fd, b, 0, HEADER, h * HEADER) !== HEADER) throw new Error(`short read at ${h}`);
    const height = Number(new DataView(b.buffer).getBigUint64(104, true));
    if (height !== h) throw new Error(`header file out of order at ${h}`);
    return b;
  }
  /** Block id of header h = prev_block_hash of header h+1 (the file is a P2P-verified chain). */
  idAt(h: number): Hex | null {
    return h + 1 < this.count ? bytesToHex(this.raw(h + 1).slice(0, 32)) : null;
  }
  close() {
    closeSync(this.fd);
  }
}

/** One sync-and-post round. Returns false when the balance reserve stopped it. */
async function round(o: Record<string, string | boolean>): Promise<boolean> {
  const env = readEnv(join(ROOT, "contracts/.env"));
  const depPath = join(ROOT, "contracts/deployments/base-sepolia.json");
  const dep = existsSync(depPath) ? JSON.parse(readFileSync(depPath, "utf8")) : {};
  const store = (o.store as Hex) || (dep.headerStore as Hex);
  if (!store) throw new Error("no store address: pass --store or deploy first");
  const rpc = (o.rpc as string) || env.BASE_SEPOLIA_RPC || "https://sepolia.base.org";
  const dry = !!o["dry-run"];
  const batch = Number(o.batch ?? 2);
  const count = Number(o.count ?? (o.watch ? 400 : 20));
  const dataDir = resolve((o["data-dir"] as string) || join(process.env.HOME!, ".outpost/paramo1d-mainnet"));

  if (!o["no-sync"]) {
    const bin = (o.paramo1d as string) || join(process.env.HOME!, "parano1d-hunt/paramo1d/target/release/paramo1d");
    const artifacts = (o.artifacts as string) || join(process.env.HOME!, "parano1d-hunt/artifacts");
    console.log(`sync: ${bin} run --once (mainnet P2P)`);
    const r = spawnSync(bin, ["run", "--artifacts", artifacts, "--data-dir", dataDir, "--once"], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`paramo1d failed: ${(r.stderr || r.stdout).slice(-400)}`);
  }
  const file = new HeaderFile(latestHeaders(dataDir));
  console.log(`headers: ${file.path} (tip height ${file.count - 1})`);

  const probe = createPublicClient({ transport: http(rpc) });
  const chainId = await probe.getChainId();
  // Base Sepolia, or a local anvil / fork answering with its own chain id.
  const chain = chainId === baseSepolia.id ? baseSepolia : defineChain({ ...baseSepolia, id: chainId, name: `local-${chainId}` });
  const pub = createPublicClient({ chain, transport: http(rpc) });
  const [tipId, tipHeight] = await pub.readContract({ address: store, abi: ABI, functionName: "bestTip" });
  const cp = Number(await pub.readContract({ address: store, abi: ABI, functionName: "checkpointHeight" }));
  console.log(`store ${store} on chain ${chainId}: tip ${tipHeight} ${tipId}`);

  // Find the highest height where the store's best branch and the file agree.
  let h = Number(tipHeight);
  while (h >= cp) {
    const fid = file.idAt(h);
    const sid = await pub.readContract({ address: store, abi: ABI, functionName: "canonicalAt", args: [BigInt(h)] });
    if (fid && fid.toLowerCase() === sid.toLowerCase()) break;
    h--;
  }
  if (h < cp) throw new Error("store's checkpoint is not on the file's chain");
  if (h < Number(tipHeight)) console.log(`store tip is on another branch; the file's chain joins at ${h}`);
  const last = Math.min(file.count - 1, h + count);
  if (last <= h) {
    console.log("store is up to date with the file");
    file.close();
    return true;
  }

  const key = env.DEPLOYER_PRIVATE_KEY as Hex | undefined;
  const account = key ? privateKeyToAccount(key) : undefined;
  const from = account?.address ?? "0x8c00aee9C84B67f281dB726498f914e316B76cb1";
  const wallet = account ? createWalletClient({ account, chain, transport: http(rpc) }) : undefined;
  if (!dry && !wallet) throw new Error("no DEPLOYER_PRIVATE_KEY in contracts/.env (use --dry-run)");
  console.log(`${dry ? "DRY RUN" : "posting"} heights ${h + 1}..${last} in batches of ${batch} from ${from}`);
  if (!dry) console.log(`balance ${formatEther(await pub.getBalance({ address: from }))} ETH`);

  const minBalance = BigInt(Math.round(Number(o["min-balance"] ?? "0.01") * 1e18));
  let next = h + 1;
  let size = batch;
  let funded = true;
  while (next <= last) {
    const n = Math.min(size, last - next + 1);
    const parts: Uint8Array[] = [];
    for (let k = 0; k < n; k++) parts.push(file.raw(next + k));
    const data = new Uint8Array(n * HEADER);
    parts.forEach((p, i) => data.set(p, i * HEADER));
    const raw = bytesToHex(data);
    let gas: bigint;
    try {
      gas = await pub.estimateContractGas({ address: store, abi: ABI, functionName: "submitHeaders", args: [raw], account: from });
    } catch (e) {
      if (n > 1) {
        size = 1;
        continue;
      }
      throw e;
    }
    if (gas > TX_GAS_CAP && n > 1) {
      size = n - 1;
      continue;
    }
    const limit = (gas * 11n) / 10n > TX_GAS_CAP ? TX_GAS_CAP : (gas * 11n) / 10n;
    if (!dry && (await pub.getBalance({ address: from })) < minBalance) {
      console.log(`  stopping: balance below the ${formatEther(minBalance)} ETH reserve`);
      funded = false;
      break;
    }
    if (dry) {
      await pub.simulateContract({ address: store, abi: ABI, functionName: "submitHeaders", args: [raw], account: from });
      console.log(`  [dry] heights ${next}..${next + n - 1}: simulation ok, estimated gas ${gas}`);
      // Nothing is stored in a dry run, so later batches would not link; stop after one.
      console.log("  [dry] (later batches depend on this one being mined; stopping)");
      break;
    }
    // Explicit fees: base fee x2 plus a small tip, so a node's default tip suggestion (anvil answers
    // 1 gwei) cannot reserve or spend far more than the chain needs.
    const block = await pub.getBlock();
    const tip = BigInt((o.tip as string) ?? "100000"); // wei
    const maxFee = (block.baseFeePerGas ?? 0n) * 2n + tip;
    const hash = await wallet!.writeContract({
      address: store, abi: ABI, functionName: "submitHeaders", args: [raw], gas: limit,
      maxFeePerGas: maxFee, maxPriorityFeePerGas: tip,
    });
    const rc = await pub.waitForTransactionReceipt({ hash });
    const paid = rc.gasUsed * rc.effectiveGasPrice;
    console.log(`  heights ${next}..${next + n - 1}: ${rc.status} gas ${rc.gasUsed} paid ${formatEther(paid)} ETH tx ${hash}`);
    if (rc.status !== "success") throw new Error("submit reverted");
    next += n;
  }
  const [t2, h2] = await pub.readContract({ address: store, abi: ABI, functionName: "bestTip" });
  console.log(`store tip now ${h2} ${t2}`);
  file.close();
  return funded;
}

async function main() {
  const o = args();
  if (!o.watch) return void (await round(o));
  const every = Math.max(10, Number(o.watch === true ? 45 : o.watch)) * 1000;
  const until = Date.now() + Number(o.hours ?? 2) * 3600_000;
  console.log(`watching every ${every / 1000}s until ${new Date(until).toISOString()}`);
  while (Date.now() < until) {
    try {
      if (!(await round(o))) return;
    } catch (e) {
      const x = e as { shortMessage?: string; message?: string };
      console.error(`round failed, retrying: ${x?.shortMessage || x?.message || e}`);
    }
    await new Promise((r) => setTimeout(r, every));
  }
  console.log("watch time is over");
}

main().catch((e) => {
  console.error(String(e?.shortMessage || e?.message || e));
  process.exit(1);
});
