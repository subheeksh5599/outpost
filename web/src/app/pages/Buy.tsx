import { useEffect, useMemo, useState } from "react";
import { decodeEventLog } from "viem";
import { orderBookAbi } from "../abi";
import { approveUsdcIfNeeded, readUsdcAllowance, runTx, useWallet } from "../chain";
import { DEPLOYED, MIN_DEPTH, ORDER_BOOK, RESERVATION_SECONDS, USDC_FAUCET } from "../config";
import { bumpOrders, useBalances, useNoidReward, useNoidTip, useNow, useOrders } from "../hooks";
import { fmt6, parseNoidOwner, parseUnits6, short } from "../noid";
import { navigate } from "../router";
import { ActionButton, Card, Empty, Field, Notice, Step, inputCls, useEntrance, type StepState } from "../ui";
import { OrderCard } from "./Orders";

const presets = [
  ["6 hours", 6 * 3600],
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

export function BuyPage() {
  const w = useWallet();
  const { data: bal } = useBalances(w.address);
  const { data: noid } = useNoidTip();
  const { data: reward } = useNoidReward();
  const { data: orders } = useOrders();
  const now = useNow();
  const ref = useEntrance(orders ? "y" : "n");

  const [usdc, setUsdc] = useState("");
  const [noidAmt, setNoidAmt] = useState("");
  const [recipient, setRecipient] = useState("");
  const [life, setLife] = useState<number>(86400);
  const [depthStr, setDepthStr] = useState("18");
  const [depthTouched, setDepthTouched] = useState(false);
  const [allowance, setAllowance] = useState<bigint | null>(null);
  const [phase, setPhase] = useState<"idle" | "approving" | "creating" | "done" | "failed">("idle");

  const usdcUnits = parseUnits6(usdc);
  const noidUnits = parseNoidOwner(recipient);
  const noidAmount = parseUnits6(noidAmt);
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

  const errors = {
    usdc: usdc && (!usdcUnits || usdcUnits === 0n) ? "Enter an amount, up to 6 decimals." : usdcUnits && bal && usdcUnits > bal.usdc ? `Your wallet holds ${fmt6(bal.usdc)} USDC.` : null,
    noid: noidAmt && (!noidAmount || noidAmount === 0n) ? "Enter an amount, up to 6 decimals." : null,
    recipient: noidUnits && "error" in noidUnits ? noidUnits.error : null,
    depth: !Number.isInteger(depth) || depth < MIN_DEPTH || depth > 65535 ? `Whole number from ${MIN_DEPTH}.` : null,
  };
  const deadline = BigInt(now + life);
  const ready = DEPLOYED && usdcUnits && usdcUnits > 0n && noidAmount && noidAmount > 0n && noidUnits && "hex" in noidUnits && !errors.usdc && !errors.depth;
  const implied = usdcUnits && noidAmount && noidAmount > 0n ? Number(usdcUnits) / Number(noidAmount) : null;
  const needsApprove = usdcUnits != null && allowance != null && allowance < usdcUnits;

  const stepState = (i: number): StepState => {
    if (phase === "done") return "done";
    if (i === 0) return !needsApprove && allowance != null && usdcUnits ? "done" : phase === "approving" ? "now" : ready ? "now" : "todo";
    if (phase === "creating") return "now";
    if (phase === "failed") return "fail";
    return !needsApprove && ready ? "now" : "todo";
  };

  const submit = async () => {
    if (!ready || !ORDER_BOOK || !noidUnits || !("hex" in noidUnits)) return;
    setPhase("approving");
    const ok = await approveUsdcIfNeeded(ORDER_BOOK, usdcUnits!, `Approve ${fmt6(usdcUnits!)} USDC`);
    if (!ok) return setPhase("failed");
    setPhase("creating");
    const rc = await runTx({
      label: `Create order: ${fmt6(usdcUnits!)} USDC for ${fmt6(noidAmount!, 6)} NOID`,
      address: ORDER_BOOK,
      abi: orderBookAbi,
      functionName: "createOrder",
      args: [usdcUnits!, noidAmount!, noidUnits.hex, deadline, depth],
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

  const mine = useMemo(() => (w.address && orders ? orders.orders.filter((o) => o.buyer.toLowerCase() === w.address!.toLowerCase()) : []), [orders, w.address]);
  const selling = useMemo(() => (w.address && orders ? orders.orders.filter((o) => o.seller.toLowerCase() === w.address!.toLowerCase()) : []), [orders, w.address]);

  return (
    <div ref={ref}>
      <div className="ga">
        <span className="eyebrow">Buy NOID with USDC</span>
        <h1 className="h2 mt-4">Open an order</h1>
        <p className="lede mt-3 max-w-[600px]">Lock USDC on Base. Any NOID holder can fill it with an ordinary Parano1d payment to your address.</p>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card tone="bg-lilac">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="You pay" error={errors.usdc} hint={bal ? `Wallet: ${fmt6(bal.usdc)} USDC` : w.address ? "Reading balance" : "Connect a wallet to see your balance"}>
              <div className="relative">
                <input className={inputCls} inputMode="decimal" placeholder="0.00" value={usdc} onChange={(e) => setUsdc(e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1"))} data-testid="usdc" />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[14px] font-black text-muted">USDC</span>
              </div>
            </Field>
            <Field
              label="You receive"
              error={errors.noid}
              hint={implied != null ? `$${implied.toFixed(4)} per NOID${price ? `, market $${price.toFixed(4)}` : ""}` : price ? `Market $${price.toFixed(4)} per NOID` : undefined}
            >
              <div className="relative">
                <input className={inputCls} inputMode="decimal" placeholder="0.000000" value={noidAmt} onChange={(e) => setNoidAmt(e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1"))} data-testid="noid" />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[14px] font-black text-muted">NOID</span>
              </div>
            </Field>
          </div>
          {usdcUnits && price && !noidAmt && (
            <button type="button" onClick={() => setNoidAmt(((Number(usdcUnits) / 1e6) / price).toFixed(6))} className="mt-2 text-[13px] font-black text-accent">
              Fill at market price ({((Number(usdcUnits) / 1e6) / price).toFixed(2)} NOID)
            </button>
          )}
          <div className="mt-5">
            <Field
              label="Your NOID address"
              error={errors.recipient}
              hint={noidUnits && "hex" in noidUnits ? <span className="data break-all">{/^o1/i.test(recipient.trim()) ? noidUnits.hex : noidUnits.address}</span> : "An o1 address, or its 32-byte owner as hex"}
            >
              <input className={`${inputCls} data text-[14px]`} placeholder="o1… or 0x…" value={recipient} onChange={(e) => setRecipient(e.target.value)} data-testid="recipient" />
            </Field>
          </div>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <Field label="Deadline" hint={`Refundable after ${new Date(Number(deadline) * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`}>
              <div className="grid grid-cols-4 gap-1 rounded-[18px] bg-bg p-1">
                {presets.map(([label, s]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setLife(s)}
                    className={`rounded-[14px] px-1 py-2.5 text-[13px] font-black transition-colors ${life === s ? "bg-paper text-accent shadow-[0_6px_16px_-10px_rgba(50,30,140,0.5)]" : "text-muted"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </Field>
            <Field
              label="Minimum depth"
              error={errors.depth}
              hint={
                sug ? (
                  <>
                    Suggested {sug.depth}: an attacker would give up about ${(sug.depth * sug.perBlock).toFixed(0)} of block rewards, at least twice the order.{" "}
                    {depthTouched && depth !== sug.depth && (
                      <button type="button" className="font-black text-accent" onClick={() => (setDepthStr(String(sug.depth)), setDepthTouched(false))}>
                        Use {sug.depth}
                      </button>
                    )}
                  </>
                ) : (
                  `At least ${MIN_DEPTH} blocks, about 9 minutes.`
                )
              }
            >
              <div className="relative">
                <input
                  className={inputCls}
                  inputMode="numeric"
                  value={depthStr}
                  onChange={(e) => {
                    setDepthTouched(true);
                    setDepthStr(e.target.value.replace(/\D/g, ""));
                  }}
                  data-testid="depth"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[14px] font-black text-muted">blocks</span>
              </div>
            </Field>
          </div>
          {life < 2 * RESERVATION_SECONDS && <div className="mt-4"><Notice tone="warn">A seller needs up to an hour after reserving to pay and claim.</Notice></div>}
        </Card>

        <div className="flex flex-col gap-6">
          <Card tone="bg-mint">
            <h2 className="text-[20px] font-black">Two transactions</h2>
            <ol className="mt-4 flex flex-col gap-1">
              <Step n={1} title="Approve USDC" state={stepState(0)}>
                {allowance == null ? "The order book may pull exactly this amount." : needsApprove ? `Allowance now ${fmt6(allowance)} USDC.` : usdcUnits ? "Allowance already covers it." : "The order book may pull exactly this amount."}
              </Step>
              <Step n={2} title="Create the order" state={stepState(1)}>
                USDC moves into the order book until a seller settles or you refund.
              </Step>
            </ol>
            <ActionButton onClick={submit} disabled={!ready || phase === "approving" || phase === "creating"} className="mt-5 w-full" title={!DEPLOYED ? "Contracts not deployed yet" : undefined}>
              {!DEPLOYED ? "Contracts not deployed yet" : !w.address ? "Connect and open order" : needsApprove ? "Approve and open order" : "Open order"}
            </ActionButton>
            {w.address && bal && bal.usdc === 0n && (
              <p className="mt-3 text-[13px] text-muted">
                No test USDC yet?{" "}
                <a href={USDC_FAUCET} target="_blank" rel="noreferrer" className="font-black text-accent">
                  Circle faucet
                </a>
              </p>
            )}
          </Card>
        </div>
      </div>

      <div className="mt-12">
        <h2 className="ga text-[26px] font-black tracking-[-0.01em]">Your orders</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {!w.address ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <Empty title="Connect a wallet">Orders you opened from this address show up here, with a refund button once one is eligible.</Empty>
            </div>
          ) : !DEPLOYED ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <Empty title="No orders exist yet" tone="bg-butter">
                The order book is not deployed, so {short(w.address)} has no orders.
              </Empty>
            </div>
          ) : mine.length === 0 && selling.length === 0 ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <Empty title="Nothing here yet">{short(w.address)} has not opened or reserved an order on this deployment.</Empty>
            </div>
          ) : (
            [...mine, ...selling.filter((o) => !mine.includes(o))].map((o) => <OrderCard key={o.id.toString()} o={o} now={now} me={w.address} />)
          )}
        </div>
      </div>
    </div>
  );
}
