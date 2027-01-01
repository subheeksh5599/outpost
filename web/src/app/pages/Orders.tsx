import { useMemo, useState } from "react";
import { DEPLOYED } from "../config";
import { useWallet } from "../chain";
import { useNoidTip, useNow, useOrders, useStoreTip, type Order } from "../hooks";
import { fmt6 } from "../noid";
import { PaymentCheck } from "../PaymentCheck";
import { Link } from "../router";
import { Card, Empty, StatusChip, fmtDuration, useEntrance } from "../ui";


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
  const time =
    o.status === 1
      ? dl > now
        ? `${fmtDuration(dl - now)} left`
        : "Past deadline"
      : o.status === 2
        ? Number(o.reservedUntil) > now
          ? `Held ${fmtDuration(Number(o.reservedUntil) - now)} more`
          : "Hold lapsed"
        : "";
  return (
    <Link
      to={`/app/order/${o.id}`}
      className="group grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1 border-b border-line px-5 py-5 transition-colors last:border-0 hover:bg-white sm:grid-cols-[1.3fr_1fr_1fr_auto] md:px-6"
      data-testid="order-card"
    >
      <div>
        <div className="num text-[22px] font-medium tracking-[-0.035em]">
          {fmt6(o.usdcAmount)} <span className="text-muted">USDC</span>
        </div>
        <div className="num text-[15px] text-soft">for {fmt6(o.noidAmount, 6)} NOID</div>
      </div>
      <div className="num text-[15px] max-sm:order-3">
        {price != null && <div>${price.toFixed(4)} each</div>}
        <div className="text-muted">{o.minDepth} blocks deep</div>
      </div>
      <div className="num text-[15px] max-sm:order-4 max-sm:text-right">
        <div>{time}</div>
        <div className="text-muted">
          Order {o.id.toString()}
          {mine ? ", yours" : selling ? ", you hold it" : ""}
        </div>
      </div>
      <StatusChip status={o.status} />
    </Link>
  );
}

export function OrdersPage() {
  const w = useWallet();
  const { data, error } = useOrders();
  const { data: tip } = useStoreTip();
  const { error: noidErr } = useNoidTip();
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
          <h1 className="display">Orders</h1>
          <p className="mt-3 max-w-[52ch] text-[17px] leading-[1.55] text-soft">Reserve one, pay the buyer in NOID, then claim the USDC with your payment's receipt.</p>
        </div>
        <Link to="/app/buy" className="btn btn-primary">
          Open an order
        </Link>
      </div>

      {noidErr && <p className="mt-6 text-[15px] text-muted">The Parano1d explorer is not answering, so payment lookups may fail.</p>}
      {error && <p className="mt-6 text-[15px] text-muted">Could not read the contract. Trying again.</p>}

      <div className="mt-10 grid gap-8 xl:grid-cols-[1.55fr_1fr]">
        <div className="min-w-0">
          <div className="ga flex gap-1 overflow-x-auto">
            {filters.map(([label, st], i) => (
              <button
                key={label}
                type="button"
                onClick={() => setF(i)}
                aria-pressed={f === i}
                className={`whitespace-nowrap rounded-[10px] px-3.5 py-2 text-[15px] transition-colors ${f === i ? "bg-ink text-paper" : "text-soft hover:bg-white/70"}`}
              >
                {label}
                {data && <span className="num ml-1.5 opacity-60">{(st as readonly number[]).reduce((s, x) => s + counts[x], 0)}</span>}
              </button>
            ))}
          </div>
          <div className="mt-4">
            {!DEPLOYED ? (
              <div>
                <Empty title="No orders exist yet" tone="bg-butter">
                  The order book contract is not deployed, so there is nothing to list. Orders created on Base Sepolia appear here on their own.
                </Empty>
              </div>
            ) : !data ? (
              [0, 1].map((i) => <div key={i} className="shimmer mb-3 h-[92px] rounded-[16px]" />)
            ) : shown.length === 0 ? (
              <div>
                <Empty title={data.orders.length ? `No ${filters[f][0].toLowerCase()} orders` : "No orders yet"}>
                  {data.orders.length ? "Try another filter." : <>Nobody has opened an order on this deployment yet. <Link to="/app/buy" className="font-medium text-accent">Open the first one</Link>.</>}
                </Empty>
              </div>
            ) : (
              <div className="ga card overflow-hidden">
                {shown.map((o) => (
                  <OrderCard key={o.id.toString()} o={o} now={now} me={w.address} />
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="min-w-0">
          <Card tone="bg-sky">
            <h2 className="text-[22px] font-medium tracking-[-0.01em]">Check a NOID payment</h2>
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
