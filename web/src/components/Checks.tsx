import { useRef } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { ago, fmtInt, useBlocks, useNow } from "../data";
import { useReveal } from "./UI";

const checks = [
  ["Inclusion", "The receipt's transaction pages hash to its ID, and the eight-level Poseidon2b Merkle path leads to the claimed transaction root.", "bg-lilac"],
  ["Canonical header", "The stored header at that height carries the same root and timestamp, on the branch with the most proof of work.", "bg-sky"],
  ["Depth", "The block sits at least 18 blocks below the tip, Parano1d's own finality rule, checked at claim and again at settlement.", "bg-peach"],
  ["Amount and recipient", "An output pays the order's NOID address at least the amount the buyer asked for.", "bg-mint"],
  ["Sender", "The payment came from the NOID address the seller named when reserving. Parano1d binds every spend to its owner.", "bg-rose"],
  ["Freshness", "The payment block is newer than the reservation, so an earlier payment to the same address cannot be claimed.", "bg-butter"],
  ["Single use", "This transaction has never settled an order before. One receipt settles one order.", "bg-lilac"],
] as const;

export function Checks() {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      gsap.utils.toArray<HTMLElement>(".chk").forEach((row, i) => {
        const tl = gsap.timeline({ scrollTrigger: { trigger: row, start: "top 88%", once: true } });
        tl.from(row, { y: 60, rotation: i % 2 ? 2.5 : -2.5, scale: 0.9, duration: 1, ease: "back.out(1.8)" })
          .fromTo(row.querySelector(".chk-mark"), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5 }, "-=0.5")
          .fromTo(row.querySelector(".chk-ball"), { scale: 0 }, { scale: 1, duration: 1, ease: "elastic.out(1.1, 0.35)" }, "<");
      });
    },
    { scope: root },
  );

  return (
    <section id="verification" ref={root} className="py-24 md:py-28">
      <div className="shell">
        <div className="max-w-[720px]">
          <span className="eyebrow">Verification</span>
          <h2 className="h2 mt-5">Seven checks before a single dollar moves.</h2>
          <p className="lede mt-6">
            The first two are the checks a Parano1d node runs on a receipt. On Base, the contract's own copy of the headers stands in
            for the node. The rest are the rules of the order.
          </p>
        </div>
        <ol className="mt-14 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {checks.map(([t, b, tone], i) => (
            <li
              key={t}
              className={`chk card group p-7 transition-transform duration-500 ease-[cubic-bezier(0.34,1.7,0.5,1)] hover:-translate-y-2 ${
                i % 2 ? "hover:rotate-[1.5deg]" : "hover:rotate-[-1.5deg]"
              } ${i === 6 ? "lg:col-span-1" : ""}`}
            >
              <div className="flex items-center justify-between">
                <span className={`chk-ball grid h-14 w-14 place-items-center rounded-[20px] ${tone} transition-transform duration-500 group-hover:rotate-12 group-hover:scale-110`}>
                  <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true">
                    <path className="chk-mark" d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="#17163a" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />
                  </svg>
                </span>
                <span className="text-[14px] font-black text-muted">{String(i + 1).padStart(2, "0")}</span>
              </div>
              <h3 className="mt-6 text-[21px] font-black tracking-[-0.01em]">{t}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-soft">{b}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const FINAL = 18;

export function Chain() {
  const { data, error } = useBlocks();
  const now = useNow();
  const root = useRef<HTMLElement>(null);
  useReveal(root);
  const blocks = (data ?? []).filter((b) => b.canonical).slice(0, 24);
  const tip = blocks[0]?.height ?? 0;

  return (
    <section id="chain" ref={root} className="py-24 md:py-28">
      <div className="shell">
        <div className="grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <span className="eyebrow">
              <span className="live-dot" /> Live chain
            </span>
            <h2 className="h2 mt-5 max-w-[16ch]">The contract keeps its own copy of the chain.</h2>
            <p className="lede mt-6 max-w-[620px]">
              These are the latest Parano1d mainnet blocks, updating as they are mined. Each one the contract accepts must link to its
              parent, meet the difficulty target and sit on the heaviest chain. Eighteen blocks below the tip, a payment is final.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[14px] font-bold text-soft">
            <span className="pill">
              <span className="h-3 w-3 rounded-full bg-lilac" /> Recent, number shows depth
            </span>
            <span className="pill">
              <span className="h-3 w-3 rounded-full bg-mint" /> Final
            </span>
          </div>
        </div>

        <ol className="rv mt-12 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8" aria-label="Latest Parano1d blocks, newest first">
          {blocks.map((b, i) => {
            const depth = tip - b.height;
            const final = depth >= FINAL;
            return (
              <li
                key={b.height}
                className={`drop-in relative flex flex-col gap-2 rounded-[22px] p-3.5 shadow-[0_16px_30px_-20px_rgba(50,30,140,0.45)] transition-transform duration-500 ease-[cubic-bezier(0.34,1.8,0.5,1)] hover:-translate-y-2 hover:rotate-3 ${
                  final ? "bg-mint" : i === 0 ? "bg-lilac" : "bg-paper"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="num text-[15px] font-black">{fmtInt(b.height)}</span>
                  {i === 0 ? (
                    <span className="live-dot" aria-label="newest" />
                  ) : (
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-black ${final ? "bg-paper/70 text-leaf" : "bg-accent-soft text-accent"}`}>
                      {final ? "final" : depth}
                    </span>
                  )}
                </div>
                <span className="truncate text-[13px] font-bold text-soft">{b.miner_entity?.name ?? "Unlabelled miner"}</span>
                <div className="flex items-center justify-between text-[12px] font-semibold text-muted">
                  <span>{ago(now - b.ts)}</span>
                  <span>{b.tx_count} tx</span>
                </div>
              </li>
            );
          })}
          {!blocks.length && <li className="col-span-full text-[15px] text-muted">{error ? "Chain data unavailable right now." : "Loading the latest blocks."}</li>}
        </ol>
        <p className="mt-6 text-[14px] text-muted">Read from a public Parano1d explorer API. The header store on Base Sepolia holds its own checked copy, posted by a relayer.</p>
      </div>
    </section>
  );
}
