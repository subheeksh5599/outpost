import { useState } from "react";
import { ArrowLeft } from "@phosphor-icons/react";
import type { Address } from "viem";
import { headerStoreAbi, orderBookAbi } from "../abi";
import { approveUsdcIfNeeded, connectWallet, publicClient, runTx, useWallet, wouldSucceed } from "../chain";
import { CHALLENGE_SECONDS, DEPLOYED, HEADER_STORE, NOID_BLOCK_SECONDS, ORDER_BOOK, RESERVATION_SECONDS } from "../config";
import { bumpOrders, useEvents, useNow, useOrder, usePoll, useSelling, useStoreTip, type ChainEvent, type Order } from "../hooks";
import { fmt6, hexToNoidAddress, parseNoidOwner, short } from "../noid";
import { PaymentCheck } from "../PaymentCheck";
import { claimWithReceipt, type ClaimProgress } from "../claim";
import { Link } from "../router";
import { ActionButton, AddrLink, Card, Copy, CountdownRing, Empty, Field, Notice, Row, StatusChip, Step, TxLink, fmtDate, fmtDuration, inputCls, useEntrance, type StepState } from "../ui";
import { SellGuide } from "../SellGuide";
import { confetti } from "../confetti";
import { pricePerNoid } from "./Trade";

const ZERO = /^0x0*$/;
const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

export const depositFor = (usdc: bigint) => {
  const two = (usdc * 2n) / 100n;
  return two > 1_000_000n ? two : 1_000_000n;
};

function NoidOwner({ hex }: { hex: string }) {
  const a = hexToNoidAddress(hex);
  return <Copy text={a ?? hex} show={short(a ?? hex, 10, 6)} />;
}

/** Where the order stands, with a link for every step whose transaction is known. */
function Progress({ o, events, now }: { o: Order; events: ChainEvent[]; now: number }) {
  const hash = (name: string) => events.find((e) => e.name === name)?.txHash;
  const link = (name: string) => {
    const h = hash(name);
    return h ? <TxLink hash={h} label="View transaction" /> : null;
  };
  const done = (n: number): StepState => (o.status > n || o.status === 4 ? "done" : o.status === n ? "now" : "todo");
  if (o.status === 5)
    return (
      <ol>
        <Step n={1} title="Opened" state="done">{link("OrderCreated")}</Step>
        <Step n={2} title="Refunded to the buyer" state="done">{link("Refunded")}</Step>
      </ol>
    );
  return (
    <ol>
      <Step n={1} title="Opened, USDC locked" state="done">{link("OrderCreated")}</Step>
      <Step n={2} title="Reserved by a seller" state={done(1)}>
        {o.status === 1 ? (Number(o.deadline) > now ? "Waiting for someone to take it" : "Nobody took it in time") : link("Reserved")}
      </Step>
      <Step n={3} title="NOID paid and claimed" state={o.status === 1 ? "todo" : done(2)}>{link("Claimed")}</Step>
      <Step n={4} title="USDC paid to the seller" state={o.status === 4 ? "done" : o.status === 3 ? "now" : "todo"}>{link("Settled")}</Step>
    </ol>
  );
}

function ReservePanel({ o, me }: { o: Order; me: Address | null }) {
  const [noid, setNoid] = useState("");
  const parsed = parseNoidOwner(noid);
  const onchain = usePoll(`dep:${o.id}`, () => publicClient.readContract({ address: ORDER_BOOK!, abi: orderBookAbi, functionName: "depositFor", args: [o.usdcAmount] }) as Promise<bigint>, 600000);
  const dep = onchain.data ?? depositFor(o.usdcAmount);
  const now = useNow();
  const late = Number(o.deadline) <= now;
  const selling = useSelling();
  const paused = selling != null && !selling.open;
  const [phase, setPhase] = useState<"idle" | "approve" | "reserve" | "done" | "fail">("idle");
  const go = async () => {
    if (!me) return connectWallet();
    if (!parsed || !("hex" in parsed) || !ORDER_BOOK) return;
    setPhase("approve");
    if (!(await approveUsdcIfNeeded(ORDER_BOOK, dep, `Approve ${fmt6(dep)} USDC deposit`))) return setPhase("fail");
    setPhase("reserve");
    const rc = await runTx({ label: `Reserve order #${o.id}`, address: ORDER_BOOK, abi: orderBookAbi, functionName: "reserve", args: [o.id, parsed.hex] });
    setPhase(rc ? "done" : "fail");
    bumpOrders();
  };
  return (
    <Card tone="bg-peach">
      <h2 className="text-[18px] font-medium tracking-[-0.02em]">Fill this order</h2>
      <p className="mt-2 text-[15px] leading-[1.5] text-soft">
        Reserve it for {RESERVATION_SECONDS / 60} minutes with a {fmt6(dep)} USDC deposit, then pay {fmt6(o.noidAmount, 6)} NOID from the address you name here.
      </p>
      <div className="mt-5">
        <Field label="NOID address you will pay from" error={parsed && "error" in parsed ? parsed.error : null} hint={parsed && "hex" in parsed ? <span className="data break-all">{/^o1/i.test(noid.trim()) ? parsed.hex : parsed.address}</span> : undefined}>
          <input className={`${inputCls} data text-[14px]`} placeholder="o1..." value={noid} onChange={(e) => setNoid(e.target.value)} data-testid="seller-noid" />
        </Field>
      </div>
      {paused && (
        <div className="mt-5" data-testid="paused">
          <Notice tone="warn">Selling is paused. Base is {fmtDuration(selling.age)} behind on Parano1d blocks, so a payment made now could not be claimed in time. Do not send NOID.</Notice>
        </div>
      )}
      <ol className="mt-4 flex flex-col gap-1">
        <Step n={1} title={`Approve ${fmt6(dep)} USDC deposit`} state={phase === "approve" ? "now" : phase === "reserve" || phase === "done" ? "done" : "todo"}>
          The deposit goes to the buyer if you reserve and never claim.
        </Step>
        <Step n={2} title="Reserve" state={phase === "reserve" ? "now" : phase === "done" ? "done" : phase === "fail" ? "fail" : "todo"}>
          Returned with the USDC when the order settles.
        </Step>
      </ol>
      <ActionButton onClick={go} disabled={late || paused || (!!me && (!parsed || !("hex" in parsed) || phase === "approve" || phase === "reserve"))} className="mt-5 w-full">
        {late ? "The deadline has passed" : paused ? "Selling is paused" : !me ? "Connect wallet" : !parsed || !("hex" in parsed) ? "Add your NOID address" : "Approve and reserve"}
      </ActionButton>
    </Card>
  );
}

/** Exactly what to send, and whether it is still safe to send it. */
function PayDetails({ o, left }: { o: Order; left: number }) {
  const selling = useSelling();
  const need = o.minDepth * NOID_BLOCK_SECONDS + 10 * 60;
  const to = hexToNoidAddress(o.noidRecipient) ?? o.noidRecipient;
  const from = hexToNoidAddress(o.sellerNoid) ?? o.sellerNoid;
  const stop =
    left < need
      ? "There is not enough time left to pay and claim safely. If you have not paid yet, do not send NOID."
      : selling && !selling.open
        ? "Base has stopped receiving Parano1d blocks. If you have not paid yet, do not send NOID until this message goes away."
        : null;
  return (
    <div className="mt-5" data-testid="pay-details">
      {stop && (
        <div className="mb-4">
          <Notice tone="bad">{stop}</Notice>
        </div>
      )}
      <dl className="grid gap-3 rounded-[12px] bg-bg p-4">
        {[
          ["Send at least", `${fmt6(o.noidAmount, 6)} NOID`, fmt6(o.noidAmount, 6).replace(/,/g, "")],
          ["To the buyer", to, to],
          ["Only from your address", from, from],
        ].map(([k, v, copy]) => (
          <div key={k}>
            <dt className="text-[14px] text-muted">{k}</dt>
            <dd className="num mt-0.5 break-all text-[15px] leading-[1.45]">
              <Copy text={copy} show={v} />
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[13px] text-muted">Click a value to copy it. NOID payments cannot be undone.</p>
    </div>
  );
}

function ClaimPanel({ o, now }: { o: Order; now: number }) {
  const { data: tip } = useStoreTip();
  const [ready, setReady] = useState<{ hex: `0x${string}` | null; ok: boolean }>({ hex: null, ok: false });
  const [prog, setProg] = useState<ClaimProgress | null>(null);
  const until = Number(o.reservedUntil);
  const claim = async () => {
    if (!ready.hex || !ORDER_BOOK) return;
    await claimWithReceipt(o.id, ready.hex, setProg);
    bumpOrders();
  };
  const cacheState: StepState = !prog ? "todo" : prog.phase === "counting" || prog.phase === "caching" ? "now" : prog.phase === "failed" && prog.cached < prog.pages ? "fail" : prog.pages > 0 || prog.phase !== "failed" ? "done" : "fail";
  const claimState: StepState = !prog ? "todo" : prog.phase === "claiming" ? "now" : prog.phase === "done" ? "done" : prog.phase === "failed" && prog.cached === prog.pages && prog.pages > 0 ? "fail" : "todo";
  return (
    <Card tone="bg-sky">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[18px] font-medium tracking-[-0.02em]">Pay, then claim</h2>
          <p className="mt-2 text-[15px] leading-[1.5] text-soft">
            Send the payment, wait {o.minDepth} blocks, then claim with its transaction ID.
          </p>
        </div>
        <CountdownRing start={until - RESERVATION_SECONDS} end={until} now={now} />
      </div>
      <PayDetails o={o} left={until - now} />
      <div className="mt-6 border-t border-line pt-5">
        <PaymentCheck order={o} tip={tip} onReady={(hex, ok) => setReady({ hex, ok })} />
      </div>
      <ol className="mt-5 flex flex-col gap-1">
        <Step n={1} title="Prepare the receipt" state={cacheState}>
          {prog && prog.pages > 0 ? `${prog.cached} of ${prog.pages} done.` : "The check is too big for one transaction, so part of it goes first."}
        </Step>
        <Step n={2} title="Claim" state={claimState}>
          Base checks the payment and marks the order as claimed.
        </Step>
      </ol>
      <ActionButton onClick={claim} disabled={!ready.hex} className="mt-5 w-full">
        {ready.hex && !ready.ok ? "Try to claim anyway" : "Claim USDC"}
      </ActionButton>
      {ready.hex && !ready.ok && <p className="mt-2 text-[13px] text-muted">Some checks have not passed yet. If the contract would refuse, nothing is sent.</p>}
    </Card>
  );
}

function useEligible(fn: string, o: Order | null, account: Address | null) {
  return usePoll(
    DEPLOYED && o ? `elig:${fn}:${o.id}:${o.status}:${account}` : null,
    () => wouldSucceed(ORDER_BOOK!, orderBookAbi, fn, [o!.id], account),
    10000,
  );
}

function SettlePanel({ o, now, me }: { o: Order; now: number; me: Address | null }) {
  const opens = Number(o.claimedAt) + CHALLENGE_SECONDS;
  const settle = useEligible("settle", o, me ?? o.seller);
  const challenge = useEligible("challenge", o, me ?? o.buyer);
  const claimState = usePoll(
    HEADER_STORE ? `claimstate:${o.id}:${o.claimHeight}` : null,
    async () => {
      const [id, fin] = await Promise.all([
        publicClient.readContract({ address: HEADER_STORE!, abi: headerStoreAbi, functionName: "canonicalAt", args: [o.claimHeight] }) as Promise<`0x${string}`>,
        publicClient.readContract({ address: HEADER_STORE!, abi: headerStoreAbi, functionName: "isFinal", args: [o.claimHeight, BigInt(o.minDepth)] }) as Promise<boolean>,
      ]);
      return { id, fin };
    },
    10000,
  );
  const doSettle = async (x: number, y: number) => {
    if (!ORDER_BOOK) return;
    const rc = await runTx({ label: `Settle order #${o.id}`, address: ORDER_BOOK, abi: orderBookAbi, functionName: "settle", args: [o.id] });
    bumpOrders();
    if (rc) confetti(x, y, 120);
  };
  return (
    <Card tone="bg-mint">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[18px] font-medium tracking-[-0.02em]">Final check</h2>
          <p className="mt-2 text-[15px] leading-[1.5] text-soft">
            The contract waits {CHALLENGE_SECONDS / 60} minutes in case the payment's block gets replaced. After that, anyone can press Settle.
          </p>
        </div>
        <CountdownRing start={Number(o.claimedAt)} end={opens} now={now} />
      </div>
      <div className="mt-4 flex flex-col gap-2">
        {claimState.data && (
          <>
            <Notice tone={ZERO.test(claimState.data.id) ? "bad" : "good"}>
              {ZERO.test(claimState.data.id) ? `Block ${o.claimHeight.toLocaleString("en-US")} is no longer on the main chain.` : `Block ${o.claimHeight.toLocaleString("en-US")} is on the main chain.`}
            </Notice>
            <Notice tone={claimState.data.fin ? "good" : "warn"}>
              {claimState.data.fin
                ? `It is at least ${o.minDepth} blocks deep.`
                : `It is not ${o.minDepth} blocks deep on Base yet.`}
            </Notice>
          </>
        )}
      </div>
      <SettleButton disabled={now < opens || !settle.data?.ok} onSettle={doSettle} label={now < opens ? `Settle in ${fmtDuration(opens - now)}` : "Settle"} />
      {now >= opens && settle.data && !settle.data.ok && <p className="mt-2 text-[13px] font-normal text-[#a8324a]">Not yet: {settle.data.reason}</p>}
      {challenge.data?.ok && (
        <ActionButton
          tone="soft"
          className="mt-3 w-full"
          onClick={async () => {
            await runTx({ label: `Challenge order #${o.id}`, address: ORDER_BOOK!, abi: orderBookAbi, functionName: "challenge", args: [o.id] });
            bumpOrders();
          }}
        >
          Reopen the order: the payment's block was replaced
        </ActionButton>
      )}
    </Card>
  );
}

function SettleButton({ disabled, onSettle, label }: { disabled: boolean; onSettle: (x: number, y: number) => Promise<void>; label: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={disabled || busy}
      onClick={async (e) => {
        const r = (e.currentTarget as HTMLButtonElement).getBoundingClientRect();
        setBusy(true);
        try {
          await onSettle(r.left + r.width / 2, r.top + r.height / 2);
        } finally {
          setBusy(false);
        }
      }}
      className="btn btn-primary mt-5 h-12 w-full justify-center text-[15px] disabled:cursor-not-allowed disabled:bg-[#dbe1e7] disabled:text-[#646c7a]"
      data-testid="settle"
    >
      {busy && <span className="spin h-4 w-4 rounded-full border-[3px] border-current border-r-transparent" />}
      {label}
    </button>
  );
}

export function OrderPage({ id }: { id: bigint }) {
  const w = useWallet();
  const now = useNow();
  const { data: o, error } = useOrder(id);
  const ev = useEvents();
  const ref = useEntrance(o ? `${o.status}` : "none");
  const refund = useEligible("refund", o ?? null, w.address ?? o?.buyer ?? null);
  const expire = useEligible("expireReservation", o ?? null, w.address ?? o?.buyer ?? null);

  if (!DEPLOYED)
    return (
      <div ref={ref}>
        <Empty title={`Order ${id} does not exist`} tone="bg-butter">
          The order book is not deployed yet. <Link to="/app" className="font-medium text-accent">Back to orders</Link>
        </Empty>
      </div>
    );
  if (!o)
    return (
      <div ref={ref}>
        {error ? (
          <Empty title="Could not read this order">{error.split("\n")[0]}</Empty>
        ) : (
          <div className="shimmer h-[320px] rounded-[16px]" />
        )}
      </div>
    );
  if (o.status === 0)
    return (
      <div ref={ref}>
        <Empty title={`Order ${id} does not exist`}>
          Nobody has opened an order with this number. <Link to="/app" className="font-medium text-accent">Back to orders</Link>
        </Empty>
      </div>
    );

  const meBuyer = same(w.address, o.buyer);
  const meSeller = same(w.address, o.seller) && !ZERO.test(o.seller);
  const events = ev.events.filter((e) => e.address.toLowerCase() === ORDER_BOOK!.toLowerCase() && (e.args.id as bigint | undefined) === o.id);
  const dl = Number(o.deadline);
  const price = pricePerNoid(o);

  return (
    <div ref={ref}>
      <Link to="/app" className="ga inline-flex items-center gap-2 text-[15px] text-soft hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> All orders
      </Link>
      <div className="mt-4 grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="grid min-w-0 grid-cols-1 gap-5">
          <section className="ga card p-5 md:p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="num text-[30px] font-medium leading-[1.15] tracking-[-0.04em] md:text-[38px]">
                {fmt6(o.usdcAmount)} USDC <span className="text-muted">for</span> {fmt6(o.noidAmount, 6)} NOID
              </div>
              <StatusChip status={o.status} />
            </div>
            <div className="mt-6 grid grid-cols-2 gap-5 sm:grid-cols-3">
              {[
                ["Price per NOID", price != null ? `$${price.toFixed(4)}` : "-"],
                [dl > now ? "Time left" : "Deadline", dl > now ? fmtDuration(dl - now) : "Passed"],
                ["Blocks to wait", `${o.minDepth}, about ${Math.round((o.minDepth * NOID_BLOCK_SECONDS) / 60)} min`],
              ].map(([k, v]) => (
                <div key={k}>
                  <div className="text-[14px] text-muted">{k}</div>
                  <div className="num mt-1 text-[18px] font-medium tracking-[-0.02em]">{v}</div>
                </div>
              ))}
            </div>
          </section>
          <Card>
            <h2 className="mb-2 text-[16px] font-medium">Progress</h2>
            <Progress o={o} events={events} now={now} />
          </Card>
          <Card>
            <h2 className="mb-2 text-[16px] font-medium">Details</h2>
            <Row k="Buyer">
              <AddrLink a={o.buyer} you={meBuyer} />
            </Row>
            <Row k="NOID goes to">
              <NoidOwner hex={o.noidRecipient} />
            </Row>
            <Row k="Deadline">
              {fmtDate(dl)}
            </Row>
            {!ZERO.test(o.seller) && (
              <>
                <Row k="Seller">
                  <AddrLink a={o.seller} you={meSeller} />
                </Row>
                <Row k="Deposit">{fmt6(o.deposit, 6)} USDC</Row>
                <Row k="Seller pays from">
                  <NoidOwner hex={o.sellerNoid} />
                </Row>
                <Row k="Base's newest block then">{o.reservedAtTip.toLocaleString("en-US")}</Row>
                <Row k="Reserved until">{fmtDate(Number(o.reservedUntil))}</Row>
              </>
            )}
            {!ZERO.test(o.claimTxid) && (
              <>
                <Row k="NOID payment">
                  <Copy text={o.claimTxid.slice(2)} />
                </Row>
                <Row k="Paid in block">{o.claimHeight.toLocaleString("en-US")}</Row>
                <Row k="Claimed at">{fmtDate(Number(o.claimedAt))}</Row>
              </>
            )}
          </Card>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-5 xl:sticky xl:top-[88px]">
          {o.status === 1 && !meBuyer && <ReservePanel o={o} me={w.address} />}
          {o.status === 1 && !meBuyer && <SellGuide />}
          {o.status === 1 && meBuyer && (
            <Card tone="bg-butter">
              <h2 className="text-[18px] font-medium tracking-[-0.02em]">Waiting for a seller</h2>
              <p className="mt-2 text-[15px] leading-[1.5] text-soft">
                {dl > now ? `You can take the USDC back after the deadline, in ${fmtDuration(dl - now)}, if nobody has reserved it.` : "The deadline has passed. Take the USDC back."}
              </p>
              <ActionButton
                className="mt-5 w-full"
                disabled={!refund.data?.ok}
                onClick={async () => {
                  await runTx({ label: `Refund order #${o.id}`, address: ORDER_BOOK!, abi: orderBookAbi, functionName: "refund", args: [o.id] });
                  bumpOrders();
                }}
              >
                {dl > now ? `Refund in ${fmtDuration(dl - now)}` : "Refund USDC"}
              </ActionButton>
              {dl <= now && refund.data && !refund.data.ok && <p className="mt-2 text-[13px] font-normal text-[#a8324a]">{refund.data.reason}</p>}
            </Card>
          )}
          {o.status === 2 && meSeller && <ClaimPanel o={o} now={now} />}
          {o.status === 2 && !meSeller && (
            <Card tone="bg-butter">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-[18px] font-medium tracking-[-0.02em]">Reserved</h2>
                  <p className="mt-2 text-[15px] leading-[1.5] text-soft">
                    {meBuyer ? "A seller is paying you in NOID now." : "Another seller holds this order."} If no claim lands by {fmtDate(Number(o.reservedUntil))}, anyone can release it and the deposit goes to the buyer.
                  </p>
                </div>
                <CountdownRing start={Number(o.reservedUntil) - RESERVATION_SECONDS} end={Number(o.reservedUntil)} now={now} />
              </div>
            </Card>
          )}
          {o.status === 2 && Number(o.reservedUntil) <= now && (
            <Card tone="bg-rose">
              <h2 className="text-[18px] font-medium tracking-[-0.02em]">Reservation lapsed</h2>
              <p className="mt-2 text-[15px] leading-[1.5] text-soft">No claim arrived in time. Anyone can reopen the order; the {fmt6(o.deposit)} USDC deposit goes to the buyer.</p>
              <ActionButton
                className="mt-5 w-full"
                disabled={!expire.data?.ok}
                onClick={async () => {
                  await runTx({ label: `Expire reservation on #${o.id}`, address: ORDER_BOOK!, abi: orderBookAbi, functionName: "expireReservation", args: [o.id] });
                  bumpOrders();
                }}
              >
                Expire reservation
              </ActionButton>
              {expire.data && !expire.data.ok && <p className="mt-2 text-[13px] font-normal text-[#a8324a]">{expire.data.reason}</p>}
            </Card>
          )}
          {o.status === 3 && <SettlePanel o={o} now={now} me={w.address} />}
          {o.status === 4 && (
            <Card tone="bg-lilac">
              <h2 className="text-[18px] font-medium tracking-[-0.02em]">Settled</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-soft">
                The seller received {fmt6(o.usdcAmount)} USDC plus the {fmt6(o.deposit)} USDC deposit for a NOID payment Base checked itself.
              </p>
            </Card>
          )}
          {o.status === 5 && (
            <Card tone="bg-rose">
              <h2 className="text-[18px] font-medium tracking-[-0.02em]">Refunded</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-soft">The buyer took the {fmt6(o.usdcAmount)} USDC back after the deadline.</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
