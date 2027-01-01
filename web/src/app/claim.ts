import type { Address } from "viem";
import { orderBookAbi, receiptVerifierAbi } from "./abi";
import { ensureSigner, publicClient, runTx } from "./chain";
import { ORDER_BOOK, RECEIPT_VERIFIER } from "./config";

/**
 * A claim over one transaction does not fit Base's per-transaction gas cap when every page hash is
 * computed inline, so the verifier keeps a memo of page hashes that anyone may fill. The claim flow
 * caches each page first (skipping pages already cached), then claims.
 */

/** cachePages(receipt, k, 0) passes for k <= page count and reverts above it. */
export async function receiptPageCount(receipt: `0x${string}`): Promise<number> {
  if (!RECEIPT_VERIFIER) return 0;
  for (let k = 1; k <= 64; k++) {
    try {
      await publicClient.simulateContract({ address: RECEIPT_VERIFIER, abi: receiptVerifierAbi, functionName: "cachePages", args: [receipt, BigInt(k), 0n] });
    } catch {
      return k - 1;
    }
  }
  return 64;
}

/** A page whose hash is memoised costs little to "cache" again; an uncached one costs millions. */
async function pageCached(receipt: `0x${string}`, k: number, account: Address) {
  const gas = await publicClient.estimateContractGas({ account, address: RECEIPT_VERIFIER!, abi: receiptVerifierAbi, functionName: "cachePages", args: [receipt, BigInt(k), 1n] });
  return gas < 1_500_000n;
}

export type ClaimProgress = { pages: number; cached: number; phase: "counting" | "caching" | "claiming" | "done" | "failed" };

export async function claimWithReceipt(id: bigint, receipt: `0x${string}`, onProgress: (p: ClaimProgress) => void): Promise<boolean> {
  if (!ORDER_BOOK || !RECEIPT_VERIFIER) return false;
  let account: Address;
  try {
    account = await ensureSigner();
  } catch {
    onProgress({ pages: 0, cached: 0, phase: "failed" });
    return false;
  }
  onProgress({ pages: 0, cached: 0, phase: "counting" });
  const pages = await receiptPageCount(receipt);
  if (pages === 0) {
    onProgress({ pages: 0, cached: 0, phase: "failed" });
    return false;
  }
  let cached = 0;
  for (let k = 0; k < pages; k++) {
    onProgress({ pages, cached, phase: "caching" });
    let done = false;
    try {
      done = await pageCached(receipt, k, account);
    } catch {
      done = false;
    }
    if (!done) {
      const rc = await runTx({ label: `Cache receipt page ${k + 1} of ${pages}`, address: RECEIPT_VERIFIER, abi: receiptVerifierAbi, functionName: "cachePages", args: [receipt, BigInt(k), 1n] });
      if (!rc) {
        onProgress({ pages, cached, phase: "failed" });
        return false;
      }
    }
    cached++;
  }
  onProgress({ pages, cached, phase: "claiming" });
  const rc = await runTx({ label: `Claim order #${id}`, address: ORDER_BOOK, abi: orderBookAbi, functionName: "claim", args: [id, receipt] });
  onProgress({ pages, cached, phase: rc ? "done" : "failed" });
  return rc != null;
}
