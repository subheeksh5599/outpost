import { useRef } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { bookSummary, fmtInt, useBook } from "../data";

export function Market() {
  const { data } = useBook();
  const s = bookSummary(data);
  const root = useRef<HTMLElement>(null);

  const rows = 10;
  const bids = s ? s.bids.slice(0, rows) : [];
  const asks = s ? s.asks.slice(0, rows) : [];
  const maxVal = Math.sqrt(Math.max(1, ...bids.map((l) => l.price * l.amount), ...asks.map((l) => l.price * l.amount)));
  const w = (v: number) => `${Math.max(6, (Math.sqrt(v) / maxVal) * 100)}%`;

  useGSAP(
    () => {
      if (!s) return;
      gsap.from(".ob-bar", {
        scaleX: 0,
        duration: 1.4,
        ease: "elastic.out(1, 0.5)",
        stagger: { each: 0.05, from: "start" },
        scrollTrigger: { trigger: ".ob", start: "top 80%", once: true },
      });
    },
    { scope: root, dependencies: [!!s] },
  );

  return (
    <section ref={root} className="py-24 md:py-28">
      <div className="shell grid gap-16 lg:grid-cols-[1fr_1.1fr] lg:items-center">
        <div>
          <span className="eyebrow">The problem</span>
          <h2 className="h2 mt-5">One market. A wide gap between buyers and sellers.</h2>
          <p className="lede mt-7 max-w-[520px]">
            NOID trades on one tracked exchange pair. Every other route to dollars needs an exchange account, an operator you
            trust, or two people online through a multi-step swap. No other chain can see a NOID payment, so no contract can
            pay against one.
          </p>
          <dl className="mt-12 grid grid-cols-3 gap-6">
            <div>
              <dt className="text-[13px] text-muted">Best bid</dt>
              <dd className="data mt-2 text-2xl">{s ? s.bid.toFixed(4) : "·"}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">Best ask</dt>
              <dd className="data mt-2 text-2xl">{s ? s.ask.toFixed(4) : "·"}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">Gap</dt>
              <dd className="data mt-2 text-2xl text-accent">{s ? `${s.spreadPct.toFixed(1)}%` : "·"}</dd>
            </div>
          </dl>
          <p className="mt-6 text-[13px] text-muted">
            {s
              ? `$${fmtInt(s.depth2)} of orders within 2% of the mid price. Live order book, NOID/USDT, refreshed every 30 seconds.`
              : "Loading the live order book."}
          </p>
        </div>

        <figure className="ob card p-6 transition-transform duration-500 hover:-rotate-[0.6deg] md:p-8" aria-label="Live NOID/USDT order book depth">
          <div className="mb-5 flex items-center justify-between text-[12px] text-muted">
            <span>Bids, USDT</span>
            <span className="data">{s ? `mid ${s.mid.toFixed(4)}` : ""}</span>
            <span>Asks, USDT</span>
          </div>
          <div className="grid grid-cols-2 gap-x-3">
            <div className="flex flex-col gap-1.5">
              {bids.map((l, i) => (
                <div key={`b${i}`} className="relative flex h-7 items-center justify-between overflow-hidden rounded-md px-2.5">
                  <span
                    className="ob-bar absolute inset-y-0 right-0 origin-right rounded-md bg-accent/18"
                    style={{ width: w(l.price * l.amount) }}
                  />
                  <span className="data relative text-[12px] text-muted">${fmtInt(l.price * l.amount)}</span>
                  <span className="data relative text-[12px] text-soft">{l.price.toFixed(4)}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-1.5">
              {asks.map((l, i) => (
                <div key={`a${i}`} className="relative flex h-7 items-center justify-between overflow-hidden rounded-md px-2.5">
                  <span
                    className="ob-bar absolute inset-y-0 left-0 origin-left rounded-md bg-soft/12"
                    style={{ width: w(l.price * l.amount) }}
                  />
                  <span className="data relative text-[12px] text-soft">{l.price.toFixed(4)}</span>
                  <span className="data relative text-[12px] text-muted">${fmtInt(l.price * l.amount)}</span>
                </div>
              ))}
            </div>
          </div>
          {!s && <div className="h-72 animate-pulse rounded-xl bg-raise/60" />}
          <figcaption className="mt-5 text-[12px] text-muted">Top ten levels on each side. Bar length grows with the square root of dollar value.</figcaption>
        </figure>
      </div>
    </section>
  );
}
