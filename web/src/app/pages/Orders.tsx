import { useMemo, useState } from "react";
import { DEPLOYED, ORDER_BOOK, addrUrl } from "../config";
import { useWallet } from "../chain";
import { useNoidTip, useNow, useOrders, useStoreTip, type Order } from "../hooks";
import { fmt6, short } from "../noid";
import { PaymentCheck } from "../PaymentCheck";
import { Link } from "../router";
import { Card, Empty, StatusChip, fmtDuration, useEntrance, Num } from "../ui";


const filters = [
  ["Open", [1]],
  ["Reserved", [2]],
  ["Claimed", [3]],
  ["Finished", [4, 5]],
  ["All", [1, 2, 3, 4, 5]],
] as const;

export function pricePerNoid(o: { usdcAmount: bigint; noidAmount: bigint }) {
  if (o.noidAmount === 0n) return null;
  return Number(o.usdcAmount) / Number(o.noidAmount);
}

export function OrderCard({ o, now, me }: { o: Order; now: number; me: string | null }) {
  const price = pricePerNoid(o);
  const mine = me && o.buyer.toLowerCase() === me.toLowerCase();
  const selling = me && o.seller.toLowerCase() === me.toLowerCase();
  const dl = Number(o.deadline);
  const tones = ["bg-lilac", "bg-peach", "bg-mint", "bg-sky", "bg-rose", "bg-butter"];
  return (
    <Link
      to={`/app/order/${o.id}`}
      className="ga card group relative block overflow-hidden p-6 transition-transform duration-500 ease-[cubic-bezier(0.34,1.7,0.5,1)] hover:-translate-y-1.5 hover:rotate-[-0.8deg]"
      data-testid="order-card"
    >
      <span aria-hidden="true" className={`blob absolute -right-8 -top-8 h-28 w-28 rounded-full ${tones[Number(o.id % 6n)]} opacity-70`} />
      <div className="relative flex items-center justify-between gap-3">
        <span className="text-[14px] font-black text-muted">Order #{o.id.toString()}</span>
        <StatusChip status={o.status} />
      </div>
      <div className="relative mt-5">
        <div className="num text-[34px] font-black leading-none tracking-[-0.03em]">
          {fmt6(o.usdcAmount)} <span className="text-[18px] text-muted">USDC</span>
        </div>
        <div className="num mt-2 text-[16px] font-bold text-soft">for {fmt6(o.noidAmount, 6)} NOID</div>
      </div>
      <div className="relative mt-5 flex flex-wrap gap-2 text-[13px] font-bold">
        {price != null && <span className="rounded-full bg-bg px-3 py-1.5">${price.toFixed(4)} per NOID</span>}
        <span className="rounded-full bg-bg px-3 py-1.5">depth {o.minDepth}</span>
        {o.status === 1 && <span className="rounded-full bg-bg px-3 py-1.5">{dl > now ? `deadline in ${fmtDuration(dl - now)}` : "past deadline"}</span>}
        {o.status === 2 && <span className="rounded-full bg-bg px-3 py-1.5">{Number(o.reservedUntil) > now ? `reserved ${fmtDuration(Number(o.reservedUntil) - now)} more` : "reservation lapsed"}</span>}
        {mine && <span className="rounded-full bg-accent-soft px-3 py-1.5 text-accent">your order</span>}
        {selling && <span className="rounded-full bg-accent-soft px-3 py-1.5 text-accent">you reserved</span>}
      </div>
    </Link>
  );
}

export function OrdersPage() {
  const w = useWallet();
  const { data, error } = useOrders();
  const { data: tip } = useStoreTip();
  const { data: noid, error: noidErr } = useNoidTip();
  const now = useNow();
  const [f, setF] = useState(0);
  const ref = useEntrance(data ? "loaded" : "empty");

  const counts = useMemo(() => {
    const c = [0, 0, 0, 0, 0, 0];
    data?.orders.forEach((o) => c[o.status]++);
    return c;
  }, [data]);
  const shown = data?.orders.filter((o) => (filters[f][1] as readonly number[]).includes(o.status)) ?? [];

  return (
    <div ref={ref}>
      <div className="ga flex flex-wrap items-end justify-between gap-6">
        <div>
          <span className="eyebrow">
            <span className="live-dot" /> Sell NOID for USDC
          </span>
          <h1 className="h2 mt-4">Orders</h1>
          <p className="lede mt-3 max-w-[560px]">Reserve an order, pay the buyer in NOID on Parano1d, then claim the USDC with the payment's receipt.</p>
        </div>
        {ORDER_BOOK && (
          <a href={addrUrl(ORDER_BOOK)} target="_blank" rel="noreferrer" className="pill text-[14px] text-soft hover:text-accent">
            Order book <span className="data">{short(ORDER_BOOK)}</span>
          </a>
        )}
      </div>

      <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ["Orders on Base", DEPLOYED ? (data ? Number(data.orders.length) : null) : null, DEPLOYED ? (error ? "Read failed, retrying" : "All statuses") : "Not deployed", "bg-lilac"],
          ["Open now", DEPLOYED ? (data ? counts[1] : null) : null, DEPLOYED ? "Ready to reserve" : "Not deployed", "bg-mint"],
          ["Header store tip", tip ? Number(tip.height) : null, DEPLOYED ? "Parano1d height on Base" : "Not deployed", "bg-sky"],
          ["Parano1d tip", noid ? noid.tip_height : null, noidErr ? "Explorer unavailable" : "Mainnet, from the explorer", "bg-peach"],
        ].map(([label, v, note, tone]) => (
          <div key={label as string} className="ga card relative overflow-hidden p-5">
            <span aria-hidden="true" className={`blob absolute -right-8 -top-8 h-24 w-24 rounded-full ${tone} opacity-70`} />
            <div className="relative text-[13px] font-bold text-muted">{label}</div>
            <div className="num relative mt-2 text-[30px] font-black leading-none tracking-[-0.03em]">
              {v == null ? <span className="text-muted">{DEPLOYED || label === "Parano1d tip" ? "·" : "none"}</span> : <Num value={v as number} />}
            </div>
            <div className="relative mt-2 text-[13px] text-muted">{note}</div>
          </div>
        ))}
      </div>

      <div className="mt-10 grid gap-6 lg:grid-cols-[1.45fr_1fr]">
        <div>
          <div className="ga flex gap-1 overflow-x-auto rounded-full bg-paper p-1.5 shadow-[0_12px_30px_-18px_rgba(50,30,140,0.4)]">
            {filters.map(([label, st], i) => (
              <button
                key={label}
                type="button"
                onClick={() => setF(i)}
                className={`flex-1 whitespace-nowrap rounded-full px-3 py-2 text-[14px] font-bold transition-colors ${f === i ? "bg-accent text-white" : "text-soft hover:text-accent"}`}
              >
                {label}
                {data && <span className="num ml-1.5 opacity-70">{(st as readonly number[]).reduce((s, x) => s + counts[x], 0)}</span>}
              </button>
            ))}
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {!DEPLOYED ? (
              <div className="sm:col-span-2">
                <Empty title="No orders exist yet" tone="bg-butter">
                  The order book contract is not deployed, so there is nothing to list. Orders created on Base Sepolia appear here on their own.
                </Empty>
              </div>
            ) : !data ? (
              [0, 1].map((i) => <div key={i} className="shimmer h-[210px] rounded-[32px]" />)
            ) : shown.length === 0 ? (
              <div className="sm:col-span-2">
                <Empty title={data.orders.length ? `No ${filters[f][0].toLowerCase()} orders` : "No orders yet"}>
                  {data.orders.length ? "Try another filter." : <>Nobody has opened an order on this deployment yet. <Link to="/app/buy" className="font-black text-accent">Open the first one</Link>.</>}
                </Empty>
              </div>
            ) : (
              shown.map((o) => <OrderCard key={o.id.toString()} o={o} now={now} me={w.address} />)
            )}
          </div>
        </div>
        <div>
          <Card tone="bg-sky">
            <h2 className="text-[22px] font-black tracking-[-0.01em]">Check a NOID payment</h2>
            <p className="mt-2 text-[14px] leading-relaxed text-soft">Look up any Parano1d payment and see whether Base can accept its receipt yet.</p>
            <div className="mt-5">
              <PaymentCheck tip={tip} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
