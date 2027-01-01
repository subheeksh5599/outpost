import { useEffect, useState } from "react";
import { headerStoreAbi, receiptVerifierAbi } from "./abi";
import { decodeRevert, publicClient } from "./chain";
import { HEADER_STORE, NOID_BLOCK_SECONDS, RECEIPT_VERIFIER } from "./config";
import type { Order, StoreTip } from "./hooks";
import {
  fetchReceipt,
  fetchTx,
  fmt6,
  hexToNoidAddress,
  noidAddressToHex,
  normalizeReceiptHex,
  normalizeTxid,
  short,
  type ExplorerReceipt,
  type ExplorerTx,
} from "./noid";
import { Check as Tick, DotsThree, Info, X } from "@phosphor-icons/react";
import { ActionButton, Field, Notice, fmtDuration, inputCls } from "./ui";

/** A real mainnet payment whose block is stored on Base. */
const SAMPLE = "ca1720ce05d56ed198971b5b73a28ef33e6ec3f7eac89e2871effdaaaa467ee5";

export type Check = { label: string; state: "pass" | "fail" | "wait" | "info"; detail?: string };

type Loaded = {
  txid: string | null;
  receiptHex: `0x${string}`;
  receipt: ExplorerReceipt | null;
  tx: ExplorerTx | null;
  canonicalId: `0x${string}` | null;
  isFinal: boolean | null;
  verify:
    | { ok: true; outputs: number; height: bigint; inputOwner: `0x${string}`; list: readonly { owner: `0x${string}`; amount: bigint }[] }
    | { ok: false; reason: string }
    | null;
};

function CheckRow({ c }: { c: Check }) {
  const tone = { pass: "bg-mint text-leaf", fail: "bg-rose text-[#8a2457]", wait: "bg-butter text-[#7a5b00]", info: "bg-accent-soft text-accent" }[c.state];
  const Mark = { pass: Tick, fail: X, wait: DotsThree, info: Info }[c.state];
  return (
    <li className="drop-in flex gap-3 border-b border-line py-3 last:border-0">
      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${tone}`}>
        <Mark weight="bold" className="h-3 w-3" />
      </span>
      <div className="min-w-0">
        <div className="text-[15px]">{c.label}</div>
        {c.detail && <div className="mt-0.5 text-[13px] leading-relaxed text-soft [overflow-wrap:anywhere]">{c.detail}</div>}
      </div>
    </li>
  );
}

/**
 * Looks up a Parano1d payment by txid (receipt from the data API, decoded basics from the explorer),
 * or takes raw receipt hex, and lists each condition the order book checks. Calls onReady with the
 * receipt bytes when a claim could be sent.
 */
export function PaymentCheck({
  order,
  tip,
  onReady,
}: {
  order?: Order | null;
  tip: StoreTip | null;
  onReady?: (hex: `0x${string}` | null, allPass: boolean) => void;
}) {
  const [mode, setMode] = useState<"txid" | "hex">("txid");
  const [input, setInput] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [data, setData] = useState<Loaded | null>(null);

  const load = async () => {
    setErr(null);
    setData(null);
    onReady?.(null, false);
    let txid: string | null = null;
    let receipt: ExplorerReceipt | null = null;
    let receiptHex: `0x${string}` | null = null;
    let tx: ExplorerTx | null = null;
    try {
      if (mode === "txid") {
        txid = normalizeTxid(input);
        if (!txid) return setErr("A txid is 64 hex characters.");
        const [r, t] = await Promise.allSettled([fetchReceipt(txid), fetchTx(txid)]);
        if (t.status === "fulfilled") tx = t.value;
        if (r.status === "rejected") {
          const why = r.reason instanceof Error ? r.reason.message : String(r.reason);
          return setErr(tx ? `The explorer knows this transaction but returned no receipt: ${why}` : `Not found: ${why}`);
        }
        receipt = r.value;
        receiptHex = normalizeReceiptHex(receipt.receipt_hex);
        if (!receiptHex) return setErr("The receipt from the data API is not valid hex.");
      } else {
        receiptHex = normalizeReceiptHex(input);
        if (!receiptHex) return setErr("Paste the receipt as hex text.");
      }
    } catch (e) {
      return setErr(e instanceof Error ? e.message : String(e));
    }
    let verify: Loaded["verify"] = null;
    if (RECEIPT_VERIFIER) {
      try {
        const p = (await publicClient.readContract({ address: RECEIPT_VERIFIER, abi: receiptVerifierAbi, functionName: "verify", args: [receiptHex] })) as {
          height: bigint;
          inputOwner: `0x${string}`;
          outputs: readonly { owner: `0x${string}`; amount: bigint }[];
        };
        verify = { ok: true, outputs: p.outputs.length, height: p.height, inputOwner: p.inputOwner, list: p.outputs };
      } catch (e) {
        verify = { ok: false, reason: decodeRevert(e).reason };
      }
    }
    const v = verify as Loaded["verify"];
    const height = receipt?.height ?? tx?.block?.height ?? (v && v.ok ? Number(v.height) : null);
    let canonicalId: `0x${string}` | null = null;
    let isFinal: boolean | null = null;
    const reads: Promise<unknown>[] = [];
    if (HEADER_STORE && height != null) {
      reads.push(
        publicClient
          .readContract({ address: HEADER_STORE, abi: headerStoreAbi, functionName: "canonicalAt", args: [BigInt(height)] })
          .then((x) => void (canonicalId = x as `0x${string}`))
          .catch(() => {}),
      );
      if (order)
        reads.push(
          publicClient
            .readContract({ address: HEADER_STORE, abi: headerStoreAbi, functionName: "isFinal", args: [BigInt(height), BigInt(order.minDepth)] })
            .then((x) => void (isFinal = x as boolean))
            .catch(() => {}),
        );
    }
    await Promise.all(reads);
    setData({ txid, receiptHex, receipt, tx, canonicalId, isFinal, verify });
  };

  // Build the check list.
  const checks: Check[] = [];
  let allPass = false;
  if (data) {
    const r = data.receipt;
    const height = r?.height ?? data.tx?.block?.height ?? (data.verify && data.verify.ok ? Number(data.verify.height) : null);
    if (r) {
      checks.push(
        r.kind === "payment"
          ? { label: "Plain NOID payment", state: "pass", detail: `Receipt ${(data.receiptHex.length - 2) / 2} bytes, block ${r.height.toLocaleString("en-US")}` }
          : { label: "Plain NOID payment", state: "fail", detail: `This is a ${r.kind} transaction. Only plain payments are accepted.` },
      );
    } else checks.push({ label: "Receipt pasted", state: "info", detail: `${(data.receiptHex.length - 2) / 2} bytes${data.verify && data.verify.ok ? `, block ${data.verify.height.toLocaleString("en-US")} per the verifier` : ""}. A txid also previews the explorer's view.` });
    if (data.tx?.block) {
      checks.push({
        label: data.tx.block.canonical ? "On Parano1d's main chain" : "Block is orphaned on Parano1d",
        state: data.tx.block.canonical ? "pass" : "fail",
        detail: data.tx.confirmations != null ? `${data.tx.confirmations} confirmations on the explorer` : undefined,
      });
    }
    const vp = data.verify && data.verify.ok ? data.verify : null;
    const view = r
      ? {
          height: r.height,
          outputs: r.outputs.map((o) => ({ owner: noidAddressToHex(o.address)?.toLowerCase() ?? "", amount: BigInt(o.amount_micronoid) })),
          inputs: r.inputs.map((i) => noidAddressToHex(i.address)?.toLowerCase() ?? ""),
        }
      : vp
        ? { height: Number(vp.height), outputs: vp.list.map((o) => ({ owner: o.owner.toLowerCase(), amount: o.amount })), inputs: [vp.inputOwner.toLowerCase()] }
        : null;
    if (order && view) {
      const want = order.noidRecipient.toLowerCase();
      const hits = view.outputs.filter((o) => o.owner === want);
      const paid = hits.reduce((s, o) => s + o.amount, 0n);
      const best = hits.reduce((m, o) => (o.amount > m ? o.amount : m), 0n);
      const wantA = short(hexToNoidAddress(want) ?? want, 10, 6);
      checks.push({
        label: "Pays the buyer's NOID address enough",
        state: best >= order.noidAmount ? "pass" : "fail",
        detail: hits.length ? `${fmt6(paid, 6)} NOID to ${wantA}, needs ${fmt6(order.noidAmount, 6)} in one output` : `No output to ${wantA}`,
      });
      const seller = order.sellerNoid.toLowerCase();
      checks.push({
        label: "Spent from the seller's NOID address",
        state: view.inputs.length > 0 && view.inputs.every((i) => i === seller) ? "pass" : "fail",
        detail: `Input ${short(hexToNoidAddress(view.inputs[0] ?? "") ?? "none", 10, 6)}, reserved with ${short(hexToNoidAddress(seller) ?? seller, 10, 6)}`,
      });
      checks.push({
        label: "Paid after the reservation",
        state: BigInt(view.height) > order.reservedAtTip ? "pass" : "fail",
        detail: `Block ${view.height.toLocaleString("en-US")}, store tip at reservation ${order.reservedAtTip.toLocaleString("en-US")}`,
      });
    }
    if (height != null) {
      if (!HEADER_STORE) checks.push({ label: "Header on Base", state: "info", detail: "The header store is not deployed yet." });
      else {
        const zero = !data.canonicalId || /^0x0+$/.test(data.canonicalId);
        const match = !zero && r && data.canonicalId!.slice(2).toLowerCase() === r.block_hash.toLowerCase();
        checks.push({
          label: "Header stored on Base",
          state: zero ? "wait" : "pass",
          detail: zero
            ? `Block ${height.toLocaleString("en-US")} is not on the store's best chain yet${tip ? ` (store tip ${tip.height.toLocaleString("en-US")})` : ""}.`
            : `Stored id ${short(data.canonicalId!, 10, 6)}${match ? ", same as the explorer's block hash" : ""}`,
        });
        const depth = order ? order.minDepth : 18;
        if (tip) {
          const need = BigInt(height) + BigInt(depth);
          const left = need > tip.height ? Number(need - tip.height) : 0;
          const deep = order ? data.isFinal === true : left === 0;
          checks.push({
            label: `Deep enough (${depth} blocks)`,
            state: deep ? "pass" : "wait",
            detail: deep
              ? `Store tip ${tip.height.toLocaleString("en-US")} ≥ ${need.toLocaleString("en-US")}`
              : `Store tip ${tip.height.toLocaleString("en-US")}, needs ${need.toLocaleString("en-US")}: ${left} more block${left === 1 ? "" : "s"}, about ${fmtDuration(left * NOID_BLOCK_SECONDS)} once relayed`,
          });
        }
      }
    }
    if (data.verify) {
      checks.push(
        data.verify.ok
          ? { label: "Receipt verifier accepts it", state: "pass", detail: `verify() returned ${data.verify.outputs} outputs at height ${data.verify.height.toString()}` }
          : { label: "Receipt verifier refuses it", state: "fail", detail: data.verify.reason },
      );
    }
    allPass = checks.length > 0 && checks.every((c) => c.state === "pass" || c.state === "info");
  }

  useEffect(() => {
    onReady?.(data ? data.receiptHex : null, allPass);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, allPass]);

  const r = data?.receipt;
  return (
    <div className="flex flex-col gap-4">
      <div className="seg seg-fill">
        {(["txid", "hex"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              setData(null);
              setErr(null);
            }}
            aria-pressed={mode === m}
          >
            {m === "txid" ? "Transaction ID" : "Receipt"}
          </button>
        ))}
      </div>
      <Field label={mode === "txid" ? "Parano1d transaction ID" : "Receipt from your wallet"}
        error={err}
        right={
          mode === "txid" && !order ? (
            <button type="button" onClick={() => setInput(SAMPLE)} className="text-accent hover:underline">
              Use a real example
            </button>
          ) : undefined
        }
      >
        {mode === "txid" ? (
          <input className={`${inputCls} data text-[14px]`} placeholder="64 hex characters" value={input} onChange={(e) => setInput(e.target.value)} data-testid="txid" />
        ) : (
          <textarea className={`${inputCls} data min-h-[120px] py-3 text-[13px]`} placeholder="hex text" value={input} onChange={(e) => setInput(e.target.value)} />
        )}
      </Field>
      <ActionButton onClick={load} disabled={!input.trim()}>
        Check payment
      </ActionButton>
      {r && (
        <div className="drop-in rounded-[11px] bg-bg p-4 text-[14px]">
          <div className="flex items-center justify-between">
            <span className="font-medium">Paid out</span>
            <span className="text-muted">
              block {r.height.toLocaleString("en-US")}, {new Date(r.confirmed_unix * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            </span>
          </div>
          <ul className="mt-2 flex flex-col gap-1.5">
            {r.outputs.map((o) => (
              <li key={o.slot} className="flex items-center justify-between gap-3">
                <span className="data min-w-0 truncate text-[13px] text-soft" title={o.address}>
                  {short(o.address, 12, 8)}
                </span>
                <span className="num shrink-0 font-medium">{fmt6(BigInt(o.amount_micronoid), 6)} NOID</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {checks.length > 0 && (
        <ul data-testid="checks">
          {checks.map((c) => (
            <CheckRow key={c.label} c={c} />
          ))}
        </ul>
      )}
      {data && !order && allPass && <Notice tone="good">Base accepts this payment. In an order, the amount and both addresses would be checked too.</Notice>}
    </div>
  );
}
