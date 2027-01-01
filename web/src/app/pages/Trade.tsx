import { useMemo, useState } from "react";
import { PriceChart } from "../PriceChart";
import { Ticket } from "../Ticket";
import { useWallet } from "../chain";
import { useNoidTip, useNow, useOrders, useStoreTip, type Order } from "../hooks";
import { fmt6 } from "../noid";
import { Link } from "../router";
import { Num, StatusChip, fmtDuration, useEntrance } from "../ui";

export function pricePerNoid(o: { usdcAmount: bigint; noidAmount: bigint }) {
  if (o.noidAmount === 0n) return null;
  return Number(o.usdcAmount) / Number(o.noidAmount);
}

const cols = "grid-cols-[1fr_auto] md:grid-cols-[72px_1.1fr_1.1fr_1fr_1fr_104px]";

/** Orders as a table on wide screens and two-line rows on phones. */
export function OrderTable({ orders, now, me, market }: { orders: Order[]; now: number; me: string | null; market: number | null }) {
  return (
    <div>
      <div className={`hidden gap-4 border-b border-line px-5 py-2.5 text-[13px] text-muted md:grid ${cols}`}>
        <span>Order</span>
        <span>Pays</span>
        <span>Wants</span>
        <span>Per NOID</span>
        <span>Time left</span>
        <span className="text-right">Status</span>
      </div>
      {orders.map((o) => {
        const p = pricePerNoid(o);
        const d = p && market ? (p / market - 1) * 100 : null;
        const until = o.status === 1 ? Number(o.deadline) : o.status === 2 ? Number(o.reservedUntil) : null;
        const mine = me && o.buyer.toLowerCase() === me.toLowerCase();
        const selling = me && o.seller.toLowerCase() === me.toLowerCase();
        return (
          <Link
            key={o.id.toString()}
            to={`/app/order/${o.id}`}
            className={`num grid items-center gap-x-4 gap-y-1 border-b border-line px-5 py-4 text-[15px] transition-colors last:border-0 hover:bg-white ${cols}`}
            data-testid="order-card"
          >
            <span className="text-muted max-md:order-3">
              #{o.id.toString()}
              {(mine || selling) && <span className="ml-1.5 text-accent">{mine ? "yours" : "held"}</span>}
            </span>
            <span className="font-medium max-md:order-1">{fmt6(o.usdcAmount)} USDC</span>
            <span className="max-md:order-4 max-md:text-right">{fmt6(o.noidAmount, 6)} NOID</span>
            <span className="max-md:hidden">
              {p != null ? `$${p.toFixed(4)}` : "-"}
              {d != null && <span className={`ml-2 text-[13px] ${d >= 0 ? "text-leaf" : "text-muted"}`}>{`${d >= 0 ? "+" : "-"}${Math.abs(d).toFixed(0)}%`}</span>}
            </span>
            <span className="max-md:hidden">{until == null ? "-" : until > now ? fmtDuration(until - now) : "Ended"}</span>
            <span className="justify-self-end max-md:order-2">
              <StatusChip status={o.status} />
            </span>
          </Link>
        );
      })}
    </div>
  );
}

const filters = [
  ["Open", [1]],
  ["In progress", [2, 3]],
  ["Finished", [4, 5]],
] as const;

function Stat({ k, children, note }: { k: string; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div>
      <div className="text-[14px] text-muted">{k}</div>
      <div className="num mt-1 text-[26px] font-medium leading-tight tracking-[-0.035em]">{children}</div>
      <div className="num mt-0.5 min-h-[20px] text-[14px] text-muted">{note}</div>
    </div>
  );
}

const Wait = () => <span className="shimmer inline-block h-[24px] w-[96px] rounded-[7px] align-middle" />;

export function TradePage() {
  const w = useWallet();
  const { data, error } = useOrders();
  const { data: tip } = useStoreTip();
  const { data: noid } = useNoidTip();
  const now = useNow();
  const [f, setF] = useState(0);
  const ref = useEntrance();

  const market = noid?.noid_usd?.price_usd ?? null;
  const change = noid?.noid_usd?.change_24h_pct ?? null;
  const open = useMemo(() => (data?.orders ?? []).filter((o) => o.status === 1 && Number(o.deadline) > now), [data, Math.floor(now / 30)]); // eslint-disable-line react-hooks/exhaustive-deps
  const best = open.reduce<number | null>((m, o) => Math.max(m ?? 0, pricePerNoid(o) ?? 0), null);
  const waiting = open.reduce((s, o) => s + o.usdcAmount, 0n);
  const behind = tip && noid ? Math.max(0, noid.tip_height - Number(tip.height)) : null;
  const lines = useMemo(
    () =>
      [...open]
        .sort((a, b) => (pricePerNoid(b) ?? 0) - (pricePerNoid(a) ?? 0))
        .filter((o) => market && Math.abs((pricePerNoid(o) ?? 0) / market - 1) < 0.5)
        .slice(0, 2)
        .map((o) => ({ id: o.id.toString(), price: pricePerNoid(o)! })),
    [open, market],
  );
  const rows = (i: number) => (data?.orders ?? []).filter((o) => (filters[i][1] as readonly number[]).includes(o.status));
  const shown = rows(f);

  return (
    <div ref={ref} className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid min-w-0 grid-cols-1 gap-5">
        <section className="ga card overflow-hidden sm:grid sm:grid-cols-[minmax(0,0.72fr)_minmax(0,1fr)]">
          <div className="relative h-[150px] sm:h-auto">
            <img src="/scene/lookout.webp" alt="" className="absolute inset-0 h-full w-full object-cover object-[50%_38%]" />
          </div>
          <div className="grid grid-cols-2 content-center gap-x-6 gap-y-5 p-5 sm:p-6">
            <Stat k="NOID price" note={change != null && <span className={change >= 0 ? "text-leaf" : "text-bad"}>{`${change >= 0 ? "+" : "-"}${Math.abs(change).toFixed(1)}% today`}</span>}>
              {market ? `$${market.toFixed(4)}` : <Wait />}
            </Stat>
            <Stat k="Best offer" note={best && market ? `${Math.abs((best / market - 1) * 100).toFixed(0)}% ${best >= market ? "above" : "below"} market` : data ? "No open orders" : ""}>
              {best ? `$${best.toFixed(4)}` : data ? "-" : <Wait />}
            </Stat>
            <Stat k="Waiting for sellers" note={data ? `${open.length} open ${open.length === 1 ? "order" : "orders"}` : ""}>
              {data ? `${fmt6(waiting)} USDC` : <Wait />}
            </Stat>
            <Stat
              k="Base is behind by"
              note={
                <Link to="/app/relay" className="text-accent hover:underline">
                  See block sync
                </Link>
              }
            >
              {behind != null ? (
                <>
                  <Num value={behind} /> {behind === 1 ? "block" : "blocks"}
                </>
              ) : (
                <Wait />
              )}
            </Stat>
          </div>
        </section>

        <PriceChart orders={lines} />

        <section className="ga card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <h2 className="text-[16px] font-medium">Orders</h2>
            <div className="seg">
              {filters.map(([label], i) => (
                <button key={label} type="button" aria-pressed={f === i} onClick={() => setF(i)}>
                  {label}
                  {data && rows(i).length > 0 && <span className="num ml-1.5 opacity-60">{rows(i).length}</span>}
                </button>
              ))}
            </div>
          </div>
          {!data ? (
            error ? (
              <p className="px-5 py-8 text-[15px] text-muted">Could not read the contract. Trying again.</p>
            ) : (
              <div className="shimmer m-5 h-[56px] rounded-[10px]" />
            )
          ) : shown.length ? (
            <OrderTable orders={shown} now={now} me={w.address} market={market} />
          ) : (
            <p className="px-5 py-8 text-[15px] text-muted">{f === 0 ? "No open orders. Open the first one with the form on this page." : f === 1 ? "No order is being filled right now." : "No order has finished yet."}</p>
          )}
        </section>
      </div>
      <div className="xl:sticky xl:top-[88px]">
        <Ticket />
      </div>
    </div>
  );
}
