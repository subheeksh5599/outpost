import { useRef } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { bookSummary, fmtInt, useBook } from "../data";
import { Tilt, useReveal } from "./UI";

export function Market() {
  const { data } = useBook();
  const s = bookSummary(data);
  const root = useRef<HTMLElement>(null);
  useReveal(root);

  const rows = 10;
  const bids = s ? s.bids.slice(0, rows) : [];
  const asks = s ? s.asks.slice(0, rows) : [];
  const maxVal = Math.sqrt(Math.max(1, ...bids.map((l) => l.price * l.amount), ...asks.map((l) => l.price * l.amount)));
  const w = (v: number) => `${Math.max(8, (Math.sqrt(v) / maxVal) * 100)}%`;

  useGSAP(
    () => {
      if (!s) return;
      gsap.from(".ob-bar", {
        scaleX: 0,
        duration: 1.4,
        ease: "elastic.out(1, 0.5)",
        stagger: 0.05,
        scrollTrigger: { trigger: ".ob", start: "top 80%", once: true },
      });
    },
    { scope: root, dependencies: [!!s] },
  );

  return (
    <section ref={root} className="py-24 md:py-28">
      <div className="shell grid gap-14 lg:grid-cols-[1fr_1.05fr] lg:items-center">
        <div>
          <span className="eyebrow">The problem</span>
          <h2 className="h2 mt-5">One market. A wide gap between buyers and sellers.</h2>
          <p className="lede mt-6 max-w-[520px]">
            NOID trades on one tracked exchange pair. Every other route to dollars needs an exchange account, an operator you
            trust, or two people online through a multi-step swap. No other chain can see a NOID payment, so no contract can pay
            against one.
          </p>
          <div className="mt-10 grid grid-cols-3 gap-3">
            {[
              ["Best bid", s ? s.bid.toFixed(4) : "·", "bg-mint"],
              ["Best ask", s ? s.ask.toFixed(4) : "·", "bg-rose"],
              ["Gap", s ? `${s.spreadPct.toFixed(1)}%` : "·", "bg-lilac"],
            ].map(([k, v, tone]) => (
              <div key={k} className={`rv rounded-[24px] ${tone} p-4 transition-transform duration-500 ease-[cubic-bezier(0.34,1.7,0.5,1)] hover:-translate-y-1.5 hover:rotate-2`}>
                <div className="text-[13px] font-bold text-soft">{k}</div>
                <div className="num mt-1 text-[26px] font-black">{v}</div>
              </div>
            ))}
          </div>
          <p className="mt-5 text-[14px] text-muted">
            {s
              ? `$${fmtInt(s.depth2)} of orders within 2% of the mid price. Live NOID/USDT order book, refreshed every 30 seconds.`
              : "Loading the live order book."}
          </p>
        </div>

        <Tilt className="rv" max={5}>
          <figure className="ob card p-6 md:p-8" aria-label="Live NOID/USDT order book depth">
            <div className="mb-5 flex items-center justify-between text-[13px] font-bold text-muted">
              <span>Bids, USDT</span>
              <span className="num rounded-full bg-accent-soft px-3 py-1 text-accent">{s ? `mid ${s.mid.toFixed(4)}` : "mid"}</span>
              <span>Asks, USDT</span>
            </div>
            <div className="grid grid-cols-2 gap-x-3">
              <div className="flex flex-col gap-1.5">
                {bids.map((l, i) => (
                  <div key={`b${i}`} className="relative flex h-8 items-center justify-between overflow-hidden rounded-full px-3">
                    <span className="ob-bar absolute inset-y-0 right-0 origin-right rounded-full bg-mint" style={{ width: w(l.price * l.amount) }} />
                    <span className="num relative text-[12.5px] font-bold text-soft">${fmtInt(l.price * l.amount)}</span>
                    <span className="data relative text-[12px] text-ink">{l.price.toFixed(4)}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-1.5">
                {asks.map((l, i) => (
                  <div key={`a${i}`} className="relative flex h-8 items-center justify-between overflow-hidden rounded-full px-3">
                    <span className="ob-bar absolute inset-y-0 left-0 origin-left rounded-full bg-rose" style={{ width: w(l.price * l.amount) }} />
                    <span className="data relative text-[12px] text-ink">{l.price.toFixed(4)}</span>
                    <span className="num relative text-[12.5px] font-bold text-soft">${fmtInt(l.price * l.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
            {!s && <div className="h-72 animate-pulse rounded-3xl bg-accent-soft" />}
            <figcaption className="mt-5 text-[13px] text-muted">Top ten levels on each side. Bar length grows with the square root of dollar value.</figcaption>
          </figure>
        </Tilt>
      </div>
    </section>
  );
}
