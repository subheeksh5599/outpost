import { connectWallet, useWallet } from "../chain";
import { useNoidTip, useNow, useOrders } from "../hooks";
import { Link } from "../router";
import { ActionButton, useEntrance } from "../ui";
import { OrderTable } from "./Trade";

export function MinePage() {
  const w = useWallet();
  const { data } = useOrders();
  const { data: noid } = useNoidTip();
  const now = useNow();
  const ref = useEntrance(w.address);
  const market = noid?.noid_usd?.price_usd ?? null;
  const is = (a: string) => !!w.address && a.toLowerCase() === w.address.toLowerCase();
  const groups = [
    ["Buying", (data?.orders ?? []).filter((o) => is(o.buyer)), "You have not opened an order from this wallet."],
    ["Selling", (data?.orders ?? []).filter((o) => is(o.seller)), "You have not reserved an order from this wallet."],
  ] as const;

  if (!w.address)
    return (
      <div ref={ref} className="ga card overflow-hidden sm:grid sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1fr)]">
        <img src="/scene/lookout.webp" alt="" className="h-[180px] w-full object-cover object-[50%_32%] sm:h-[340px]" />
        <div className="flex flex-col items-start justify-center p-6 sm:p-10">
          <h2 className="text-[26px] font-medium tracking-[-0.035em]">See your orders</h2>
          <p className="mt-2 max-w-[40ch] text-[16px] leading-[1.55] text-soft">Connect the wallet you trade with. Orders you opened and orders you are filling both show up here.</p>
          <ActionButton onClick={() => connectWallet()} className="mt-6">
            Connect wallet
          </ActionButton>
        </div>
      </div>
    );
  return (
    <div ref={ref} className="grid gap-5">
      {groups.map(([title, list, none]) => (
        <section key={title} className="ga card overflow-hidden">
          <h2 className="border-b border-line px-5 py-4 text-[16px] font-medium">{title}</h2>
          {!data ? (
            <div className="shimmer m-5 h-[56px] rounded-[10px]" />
          ) : list.length ? (
            <OrderTable orders={[...list]} now={now} me={w.address} market={market} />
          ) : (
            <p className="px-5 py-8 text-[15px] text-muted">
              {none}{" "}
              <Link to="/app" className="text-accent hover:underline">
                Go to trade
              </Link>
            </p>
          )}
        </section>
      ))}
    </div>
  );
}

