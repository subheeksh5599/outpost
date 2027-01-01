import { useRef } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";

const checks = [
  ["Inclusion", "The receipt's transaction pages hash to its ID, and the eight-level Poseidon2b Merkle path leads to the claimed transaction root."],
  ["Canonical header", "The stored header at that height carries the same root and timestamp, on the branch with the most proof of work."],
  ["Depth", "The block sits at least 18 blocks below the tip, Parano1d's own finality rule, checked at claim and again at settlement."],
  ["Amount and recipient", "An output pays the order's NOID address at least the amount the buyer asked for."],
  ["Sender", "The payment came from the NOID address the seller named when reserving. Parano1d binds every spend to its owner."],
  ["Freshness", "The payment block is newer than the reservation, so an earlier payment to the same address cannot be claimed."],
  ["Single use", "This transaction has never settled an order before. One receipt settles one order."],
];

export function Checks() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      gsap.utils.toArray<HTMLElement>(".chk-row").forEach((row) => {
        const tl = gsap.timeline({ scrollTrigger: { trigger: row, start: "top 82%", once: true } });
        tl.from(row, { x: -40, rotation: -1.5, duration: 0.9, ease: "back.out(2)" })
          .fromTo(row.querySelector(".chk-mark"), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.6, ease: "power2.out" }, "-=0.55")
          .fromTo(row.querySelector(".chk-ring"), { scale: 0, svgOrigin: "20 20" }, { scale: 1, duration: 1, ease: "elastic.out(1.1, 0.35)", svgOrigin: "20 20" }, "<");
      });
    },
    { scope: root },
  );

  return (
    <section id="verification" ref={root} className="py-24 md:py-28">
      <div className="shell grid gap-16 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="lg:sticky lg:top-32 lg:self-start">
          <span className="eyebrow">Verification</span>
          <h2 className="h2 mt-5">Seven checks before a single dollar moves.</h2>
          <p className="lede mt-7 max-w-[460px]">
            The first two are the checks a Parano1d node runs on a receipt. On Base, the contract's own copy of the headers stands
            in for the node. The rest are the rules of the order.
          </p>
        </div>
        <ol className="flex flex-col">
          {checks.map(([t, b], i) => (
            <li key={t} className="chk-row group flex gap-6 border-t hairline py-7 last:border-b">
              <svg viewBox="0 0 40 40" className="h-10 w-10 shrink-0 transition-transform duration-500 ease-[cubic-bezier(0.34,1.8,0.5,1)] group-hover:rotate-12 group-hover:scale-125" aria-hidden="true">
                <circle className="chk-ring" cx="20" cy="20" r="18" fill="rgba(70,200,255,0.08)" stroke="rgba(70,200,255,0.55)" strokeWidth="1.2" />
                <path className="chk-mark" d="M12.5 20.5l5 5 10-11" fill="none" stroke="#46c8ff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />
              </svg>
              <div>
                <div className="flex items-baseline gap-3">
                  <span className="data text-[12px] text-muted">{String(i + 1).padStart(2, "0")}</span>
                  <h3 className="text-[19px] font-medium tracking-[-0.01em]">{t}</h3>
                </div>
                <p className="mt-2 max-w-[560px] text-[15px] leading-relaxed text-soft">{b}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
