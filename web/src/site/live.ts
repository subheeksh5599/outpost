import { useEffect, useState } from "react";
import sample from "../../../contracts/deployments/sample.json";

const RPCS = ["https://base-sepolia-rpc.publicnode.com", "https://sepolia.base.org"];

export type LiveCheck =
  | { state: "asking" }
  | { state: "verified"; noid: number; height: number; paidAt: number; ms: number }
  | { state: "silent" };

async function ask(rpc: string) {
  const r = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: sample.verifier, data: sample.call }, "latest"] }),
  });
  const j = (await r.json()) as { result?: string };
  if (!j.result || j.result.length < 66) throw new Error("no result");
  const word = (i: number) => parseInt(j.result!.slice(2 + i * 64, 2 + (i + 1) * 64), 16);
  // (offset, txid, height, timestamp, inputOwner, outputsOffset, outputCount, owner0, amount0, ...)
  return { noid: word(8) / 1e6, height: word(2), paidAt: word(3) };
}

/** Asks the deployed verifier on Base Sepolia to check a real mainnet receipt, from the visitor's own browser. */
export function useLiveCheck(): LiveCheck {
  const [s, set] = useState<LiveCheck>({ state: "asking" });
  useEffect(() => {
    let on = true;
    (async () => {
      for (const rpc of RPCS) {
        const t = performance.now();
        try {
          const v = await ask(rpc);
          if (on) set({ state: "verified", ...v, ms: Math.round(performance.now() - t) });
          return;
        } catch {
          /* try the next endpoint */
        }
      }
      if (on) set({ state: "silent" });
    })();
    return () => {
      on = false;
    };
  }, []);
  return s;
}
