import { useEffect, useState } from "react";
import { decodeEventLog } from "viem";
import { orderBookAbi } from "./abi";
import { approveUsdcIfNeeded, connectWallet, readUsdcAllowance, runTx, useWallet } from "./chain";
import { DEPLOYED, MIN_DEPTH, ORDER_BOOK, RESERVATION_SECONDS, USDC_FAUCET } from "./config";
import { bumpOrders, useBalances, useNoidReward, useNoidTip, useNow } from "./hooks";
import { addressSeen, fmt6, parseNoidOwner, parseUnits6, short } from "./noid";
import { navigate } from "./router";
import { ActionButton, Field, Line, Notice, fmtDate, inputCls } from "./ui";

const presets = [
  ["6h", 6 * 3600],
  ["1 day", 86400],
  ["3 days", 3 * 86400],
  ["7 days", 7 * 86400],
] as const;

/**
 * Depth at which a private-branch attacker would give up block rewards worth at least twice the order:
 * max(18, ceil(2 × order USD / (reward NOID × NOID USD))). Inputs are the explorer's live reward and price.
 */
export function suggestDepth(usdc: number, rewardNoid: number | null, priceUsd: number | null) {
  if (!rewardNoid || !priceUsd || usdc <= 0) return null;
  const perBlock = rewardNoid * priceUsd;
  return { depth: Math.min(65535, Math.max(MIN_DEPTH, Math.ceil((2 * usdc) / perBlock))), perBlock };
}

const decimal = (v: string) => v.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");

/** Opens an order: lock USDC, name the NOID amount and the address to be paid. */
export function Ticket() {
  const w = useWallet();
  const { data: bal } = useBalances(w.address);
  const { data: noid } = useNoidTip();
  const { data: reward } = useNoidReward();
  const now = useNow();

  const [usdc, setUsdc] = useState("");
  const [noidAmt, setNoidAmt] = useState("");
  const [recipient, setRecipient] = useState("");
  const [life, setLife] = useState<number>(86400);
  const [depthStr, setDepthStr] = useState(String(MIN_DEPTH));
  const [depthTouched, setDepthTouched] = useState(false);
  const [allowance, setAllowance] = useState<bigint | null>(null);
  const [phase, setPhase] = useState<"idle" | "approving" | "creating" | "done" | "failed">("idle");

  const usdcUnits = parseUnits6(usdc);
  const noidAmount = parseUnits6(noidAmt);
  const owner = parseNoidOwner(recipient);
  const depth = Number(depthStr);
  const price = noid?.noid_usd?.price_usd ?? null;
  const sug = suggestDepth(usdcUnits ? Number(usdcUnits) / 1e6 : 0, reward ?? null, price);

  useEffect(() => {
    if (!depthTouched && sug) setDepthStr(String(sug.depth));
  }, [sug?.depth, depthTouched]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!w.address || !ORDER_BOOK) return setAllowance(null);
    let alive = true;
    readUsdcAllowance(w.address, ORDER_BOOK)
      .then((a) => alive && setAllowance(a))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [w.address, phase, usdc]);

  // A seller only names the NOID address they will pay from. If this address already receives
  // payments, a stranger could name that payer and claim the order with a payment they never made.
  const ownAddress = owner && "address" in owner ? owner.address : null;
  const [seen, setSeen] = useState<{ address: string; used: boolean | null } | null>(null);
  useEffect(() => {
    setSeen(null);
    if (!ownAddress) return;
    let alive = true;
    addressSeen(ownAddress).then((used) => alive && setSeen({ address: ownAddress, used }));
    return () => {
      alive = false;
    };
  }, [ownAddress]);

  const errors = {
    usdc: usdc && !usdcUnits ? "Enter an amount, up to 6 decimals." : usdcUnits && bal && usdcUnits > bal.usdc ? `Your wallet holds ${fmt6(bal.usdc)} USDC.` : null,
    noid: noidAmt && !noidAmount ? "Enter an amount, up to 6 decimals." : null,
    recipient: owner && "error" in owner ? owner.error : null,
    depth: !Number.isInteger(depth) || depth < MIN_DEPTH || depth > 65535 ? `At least ${MIN_DEPTH} blocks.` : null,
  };
  const deadline = now + life;
  const ready = DEPLOYED && !!usdcUnits && !!noidAmount && !!owner && "hex" in owner && !errors.usdc && !errors.depth;
  const implied = usdcUnits && noidAmount ? Number(usdcUnits) / Number(noidAmount) : null;
  const vsMarket = implied && price ? (implied / price - 1) * 100 : null;
  const needsApprove = usdcUnits != null && allowance != null && allowance < usdcUnits;
  const busy = phase === "approving" || phase === "creating";

  const submit = async () => {
    if (!w.address) return connectWallet();
    if (!ready || !ORDER_BOOK || !owner || !("hex" in owner)) return;
    setPhase("approving");
    if (!(await approveUsdcIfNeeded(ORDER_BOOK, usdcUnits, `Approve ${fmt6(usdcUnits)} USDC`))) return setPhase("failed");
    setPhase("creating");
    const rc = await runTx({
      label: `Create order: ${fmt6(usdcUnits)} USDC for ${fmt6(noidAmount, 6)} NOID`,
      address: ORDER_BOOK,
      abi: orderBookAbi,
      functionName: "createOrder",
      args: [usdcUnits, noidAmount, owner.hex, BigInt(deadline), depth],
    });
    if (!rc) return setPhase("failed");
    setPhase("done");
    bumpOrders();
    for (const l of rc.logs) {
      try {
        const d = decodeEventLog({ abi: orderBookAbi, data: l.data, topics: l.topics });
        if (d.eventName === "OrderCreated") return navigate(`/app/order/${(d.args as { id: bigint }).id}`);
      } catch {
        /* not an order book log */
      }
    }
  };

  const missing = !usdcUnits ? "Enter a USDC amount" : !noidAmount ? "Enter a NOID amount" : !owner ? "Add your NOID address" : null;
  const label = !w.address ? "Connect wallet" : phase === "approving" ? "Step 1 of 2: approving USDC" : phase === "creating" ? "Step 2 of 2: opening order" : missing ?? (needsApprove ? "Approve and open order" : "Open order");

  return (
    <section id="ticket" className="ga card p-5" data-testid="ticket">
      <h2 className="text-[16px] font-medium">Buy NOID</h2>
      <div className="mt-5 grid gap-5">
        <Field label="You lock" right={bal ? `Balance ${fmt6(bal.usdc)}` : undefined} error={errors.usdc}>
          <div className="relative">
            <input className={`${inputCls} num pr-16`} inputMode="decimal" placeholder="0" value={usdc} onChange={(e) => setUsdc(decimal(e.target.value))} data-testid="usdc" />
            <span className="unit">USDC</span>
          </div>
        </Field>
        <Field
          label="You want"
          right={
            usdcUnits && price ? (
              <button type="button" onClick={() => setNoidAmt((Number(usdcUnits) / 1e6 / price).toFixed(6))} className="text-accent hover:underline">
                Use market price
              </button>
            ) : undefined
          }
          error={errors.noid}
        >
          <div className="relative">
            <input className={`${inputCls} num pr-16`} inputMode="decimal" placeholder="0" value={noidAmt} onChange={(e) => setNoidAmt(decimal(e.target.value))} data-testid="noid" />
            <span className="unit">NOID</span>
          </div>
        </Field>
        <Field label="Your NOID address" error={errors.recipient} hint={owner && "hex" in owner && !/^o1/i.test(recipient.trim()) ? short(owner.address, 14, 8) : undefined}>
          <input className={`${inputCls} data`} placeholder="o1..." spellCheck={false} value={recipient} onChange={(e) => setRecipient(e.target.value)} data-testid="recipient" />
        </Field>
        {seen && seen.address === ownAddress && seen.used !== false && (
          <div data-testid="address-warning">
            <Notice tone="warn">
              {seen.used
                ? "This address has been used before. If someone else pays it while your order is open, a stranger could claim that payment as theirs and take your USDC. Use a new, empty address."
                : "We could not check whether this address is new. Only use one that has never received NOID."}
            </Notice>
          </div>
        )}
        <div>
          <span className="text-[14px]">Open for</span>
          <div className="seg seg-fill mt-2">
            {presets.map(([l, s]) => (
              <button key={l} type="button" aria-pressed={life === s} onClick={() => setLife(s)}>
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-2.5">
        <Line k="Your price">{implied ? `$${implied.toFixed(4)}` : "-"}</Line>
        <Line k="Against market">{vsMarket != null ? (Math.abs(vsMarket) < 0.05 ? "Same" : `${Math.abs(vsMarket).toFixed(1)}% ${vsMarket > 0 ? "above" : "below"}`) : "-"}</Line>
        <Line k="Refundable after">{fmtDate(deadline)}</Line>
        <Line k="Blocks to wait">
          <input
            className="num w-16 rounded-[8px] border border-line-strong bg-white px-2 py-0.5 text-right outline-none focus:border-accent"
            inputMode="numeric"
            aria-label="Blocks to wait before a payment counts"
            value={depthStr}
            onChange={(e) => {
              setDepthTouched(true);
              setDepthStr(e.target.value.replace(/\D/g, ""));
            }}
            data-testid="depth"
          />
        </Line>
        {errors.depth && <p className="text-right text-[13px] text-bad">{errors.depth}</p>}
        {sug && depth < sug.depth && !errors.depth && <p className="text-[13px] text-muted">For this amount we suggest {sug.depth} blocks.</p>}
      </div>
      {life < 2 * RESERVATION_SECONDS && <Notice tone="warn">A seller needs up to an hour to pay and claim.</Notice>}

      <ActionButton onClick={submit} disabled={!!w.address && (!ready || busy)} className="mt-5 w-full">
        {label}
      </ActionButton>
      <p className="mt-4 text-[14px] leading-[1.5] text-muted">
        {phase === "failed" ? (
          "That did not go through. Nothing was locked. You can try again."
        ) : w.address && bal && bal.usdc === 0n ? (
          <>
            You have no test USDC yet. Get some from the{" "}
            <a href={USDC_FAUCET} target="_blank" rel="noreferrer" className="text-accent hover:underline">
              free faucet
            </a>
            .
          </>
        ) : (
          "Your USDC stays in the contract until a seller pays you in NOID. If nobody does, you take it back."
        )}
      </p>
    </section>
  );
}
