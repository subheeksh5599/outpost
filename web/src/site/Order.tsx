import { useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

const steps = [
  { who: "Buyer", title: "Lock the USDC.", body: "Name the amount, the price and the NOID address to be paid. The dollars sit in the contract, and come back after the deadline if nobody fills the order.", holds: "100 USDC locked", next: "Waiting for a seller", fill: 0.25 },
  { who: "Seller", title: "Reserve it.", body: "A 2% deposit holds the order for 60 minutes, so two sellers never pay for the same one. Walk away and the deposit goes to the buyer.", holds: "100 USDC locked, 2 USDC deposit", next: "Reserved for 60 minutes", fill: 0.5 },
  { who: "Seller", title: "Pay in NOID.", body: "An ordinary Parano1d payment, from any wallet that can hand over its receipt. Nothing is wrapped and nothing is bridged.", holds: "100 USDC locked, 2 USDC deposit", next: "Waiting for 18 blocks", fill: 0.75 },
  { who: "Anyone", title: "Settle.", body: "The seller claims with the receipt and Base checks it. After a 15 minute challenge window, anyone can trigger the payout.", holds: "102 USDC paid to the seller", next: "Settled", fill: 1 },
];

/** One order from start to finish, with a ticket that changes as you read. */
export function Order() {
  const root = useRef<HTMLElement>(null);
  const [at, setAt] = useState(0);
  useGSAP(
    () => {
      gsap.utils.toArray<HTMLElement>(".step").forEach((el, i) => {
        ScrollTrigger.create({ trigger: el, start: "top 58%", end: "bottom 58%", onToggle: (s) => s.isActive && setAt(i) });
      });
    },
    { scope: root },
  );
  const s = steps[at];
  return (
    <section id="how" ref={root} className="bg-bg pt-24 md:pt-36">
      <div className="wrap">
        <h2 className="display max-w-[13ch]">One order, start to finish.</h2>
        <div className="mt-10 grid gap-x-20 md:mt-4 md:grid-cols-2">
          <div className="sticky top-[88px] z-10 self-start md:top-[24svh]">
            <div className="rounded-[26px] bg-ink p-6 text-moon md:p-9">
              <div className="flex justify-between text-[14px] text-haze">
                <span>Example order</span>
                <span>{s.who}</span>
              </div>
              <div className="num mt-5 text-[34px] font-medium leading-none tracking-[-0.045em] md:mt-12 md:text-[64px]">
                100 <span className="text-haze">USDC</span>
              </div>
              <div className="mt-6 h-[3px] overflow-hidden rounded-full bg-white/12 md:mt-12">
                <div className="h-full origin-left rounded-full bg-glow transition-transform duration-700 ease-out" style={{ transform: `scaleX(${s.fill})` }} />
              </div>
              <div key={at} className="drop-in mt-5 grid gap-1.5 text-[15px]">
                <span>{s.next}</span>
                <span className="text-haze">{s.holds}</span>
              </div>
            </div>
          </div>
          <ol>
            {steps.map((x, i) => (
              <li key={x.title} className={`step flex min-h-[52svh] flex-col justify-center transition-opacity duration-500 md:min-h-[74svh] ${at === i ? "opacity-100" : "opacity-30"}`}>
                <h3 className="title">{x.title}</h3>
                <p className="mt-5 max-w-[42ch] text-[18px] leading-[1.55] text-soft">{x.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
