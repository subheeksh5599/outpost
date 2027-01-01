import { useEffect, useState } from "react";
import { Plus } from "@phosphor-icons/react";
import { Scene } from "./Scene";

const checks = [
  ["The payment is in the block", "Its pages hash to its transaction ID, and eight levels of Merkle path lead to the block's root."],
  ["The block is on the real chain", "The contract's own copy of that header carries the same root, on the branch with the most work."],
  ["The block is final", "At least 18 blocks deep, Parano1d's own rule. Checked at claim, and again before paying."],
  ["The amount and address match", "An output pays the buyer's NOID address at least what the order asked for."],
  ["The right person paid", "The payment came from the address the seller named when reserving."],
  ["The payment is new", "It was mined after the reservation, so an old payment cannot be reused."],
  ["It has never been used", "One payment settles one order."],
] as const;

export function Checks() {
  const [open, setOpen] = useState(0);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (held) return;
    const id = window.setInterval(() => setOpen((o) => (o + 1) % checks.length), 4200);
    return () => window.clearInterval(id);
  }, [held]);
  return (
    <Scene time="dusk" id="checks" className="min-h-[100svh]">
      <div aria-hidden="true" className="absolute inset-0 bg-[#141634]/45 md:bg-[linear-gradient(90deg,rgb(18_20_48/0.72),rgb(18_20_48/0.45)_45%,transparent_68%)]" />
      <div className="wrap relative py-24 md:py-32">
        <h2 className="display max-w-[12ch]">Seven checks, then the money moves.</h2>
        <ul className="mt-12 max-w-[560px]">
          {checks.map(([t, b], i) => (
            <li key={t} className="border-b border-white/20">
              <button
                type="button"
                aria-expanded={open === i}
                onClick={() => {
                  setHeld(true);
                  setOpen(open === i ? -1 : i);
                }}
                className="flex w-full items-center justify-between gap-6 py-4 text-left text-[19px] tracking-[-0.02em]"
              >
                {t}
                <Plus className={`h-4 w-4 shrink-0 transition-transform duration-500 ${open === i ? "rotate-45" : ""}`} />
              </button>
              <div className={`grid transition-[grid-template-rows] duration-500 ease-out ${open === i ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                <p className="overflow-hidden text-[16px] leading-[1.55] text-moon/85">
                  <span className="block max-w-[46ch] pb-5">{b}</span>
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Scene>
  );
}
