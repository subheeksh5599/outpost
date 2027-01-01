// Picks the newest ordinary mainnet payment the live store can already confirm, stores its page
// hashes, checks it with the live verifier, and writes contracts/deployments/sample.json. The site
// shows this payment on the landing page and as the example on the payment check.
//
//   node sample.ts [--rpc URL]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, encodeFunctionData, http, parseAbi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const API = "https://api.noidium.com/v1";
const dep = JSON.parse(readFileSync(join(ROOT, "contracts/deployments/base-sepolia.json"), "utf8"));
const key = readFileSync(join(ROOT, "contracts/.env"), "utf8").match(/^DEPLOYER_PRIVATE_KEY\s*=\s*["']?(0x[0-9a-fA-F]{64})/m)?.[1] as Hex;
const i = process.argv.indexOf("--rpc");
const rpc = i > 0 ? process.argv[i + 1] : "https://sepolia.base.org";
const abi = parseAbi([
  "struct Output { bytes32 owner; uint64 amount; }",
  "struct VerifiedPayment { bytes32 txid; uint64 height; uint64 timestamp; bytes32 inputOwner; Output[] outputs; }",
  "function bestTip() view returns (bytes32 id, uint64 height)",
  "function verify(bytes receipt) view returns (VerifiedPayment)",
  "function cachePages(bytes receipt, uint256 first, uint256 count) returns (bytes32[])",
]);
const pub = createPublicClient({ chain: baseSepolia, transport: http(rpc) });
const wallet = createWalletClient({ account: privateKeyToAccount(key), chain: baseSepolia, transport: http(rpc) });
const get = async (p: string) => (await fetch(API + p)).json() as Promise<any>;

const [, tip] = await pub.readContract({ address: dep.headerStore, abi, functionName: "bestTip" });
const { txs } = await get("/txs?limit=50&kind=payment");
if (!txs) throw new Error("the data API returned no payment list");
const t = txs.find((x: any) => x.kind === "payment" && x.pages === 1 && x.height > dep.checkpointHeight && x.height + 18 <= Number(tip));
if (!t) throw new Error("no ordinary payment in the confirmed range yet; relay more blocks and run this again");
const raw = (await get(`/tx/${t.txid}/receipt`)).receipt_hex as string;
const receipt = (raw.startsWith("0x") ? raw : `0x${raw}`) as Hex;
const block = await pub.getBlock();
const hash = await wallet.writeContract({
  address: dep.receiptVerifier, abi, functionName: "cachePages", args: [receipt, 0n, 1n],
  maxPriorityFeePerGas: 100000n, maxFeePerGas: (block.baseFeePerGas ?? 0n) * 2n + 100000n,
});
const rc = await pub.waitForTransactionReceipt({ hash });
if (rc.status !== "success") throw new Error("cachePages reverted");
const v = await pub.readContract({ address: dep.receiptVerifier, abi, functionName: "verify", args: [receipt] });
if (v.txid.slice(2).toLowerCase() !== t.txid || Number(v.height) !== t.height) throw new Error("verifier returned another payment");
writeFileSync(
  join(ROOT, "contracts/deployments/sample.json"),
  JSON.stringify({ txid: t.txid, height: t.height, verifier: dep.receiptVerifier, call: encodeFunctionData({ abi, functionName: "verify", args: [receipt] }) }, null, 2) + "\n",
);
console.log(`verified ${t.txid} at ${t.height} (page cache ${hash})`);
