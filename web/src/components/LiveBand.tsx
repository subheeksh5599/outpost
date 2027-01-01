import type { ReactNode } from "react";
import { ago, fmtInt, useNow, useOverview, useStats } from "../data";
import { CountUp } from "./UI";

const guarantees = [
  "No custodian",
  "No wrapped token",
  "No admin key",
  "Receipts outlive pruned blocks",
  "18-block finality",
  "Poseidon2b on Base",
  "Anyone can relay headers",
  "One receipt settles one order",
];
const dots = ["bg-lilac", "bg-peach", "bg-mint", "bg-sky", "bg-rose", "bg-butter"];

function Band({ reverse }: { reverse?: boolean }) {
  const items = [...guarantees, ...guarantees];
  return (
    <div className="overflow-hidden py-2.5">
      <div className={`marquee-track ${reverse ? "reverse" : ""}`}>
        {items.map((g, i) => (
          <span key={i} className="pill mr-3 text-[15px] text-soft">
            <span aria-hidden="true" className={`h-3 w-3 rounded-full ${dots[i % dots.length]}`} />
            {g}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Marquee() {
  return (
    <div className="relative py-6 [mask-image:linear-gradient(90deg,transparent,black_8%,black_92%,transparent)]">
      <Band />
      <Band reverse />
    </div>
  );
}

const tones = ["bg-lilac", "bg-sky", "bg-peach", "bg-mint"];

function Stat({ label, value, note, i }: { label: string; value: ReactNode; note: string; i: number }) {
  return (
    <div className="rv card relative overflow-hidden p-6 transition-transform duration-500 ease-[cubic-bezier(0.34,1.7,0.5,1)] hover:-translate-y-2 hover:rotate-[-1.5deg]">
      <span aria-hidden="true" className={`absolute -right-8 -top-8 h-28 w-28 rounded-full ${tones[i]} opacity-70`} />
      <span className="relative text-[14px] font-bold text-muted">{label}</span>
      <div className="num relative mt-3 text-[clamp(2rem,3.4vw,2.9rem)] font-black leading-none tracking-[-0.03em]">{value}</div>
      <span className="relative mt-3 block text-[14px] text-muted">{note}</span>
    </div>
  );
}

const fmtPrice = (n: number) => `$${n.toFixed(4)}`;

export function LiveBand() {
  const { data: ov, error } = useOverview();
  const { data: st } = useStats();
  const now = useNow();

  return (
    <section className="pb-8 pt-16 md:pt-20">
      <div className="shell">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <span className="eyebrow">
            <span className="live-dot" /> Parano1d mainnet, read live
          </span>
          <span className="text-[14px] text-muted">{error ? "Chain data unavailable right now" : "Refreshes every 15 seconds"}</span>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat i={0} label="Chain tip" value={<CountUp value={ov?.tip_height ?? null} format={fmtInt} />} note={ov ? `Last block ${ago(now - ov.tip_ts)}` : "Loading"} />
          <Stat i={1} label="Blocks in 24 hours" value={<CountUp value={st?.blocks_24h ?? null} format={fmtInt} />} note="About one every 30 seconds" />
          <Stat
            i={2}
            label="NOID price"
            value={<CountUp value={ov?.noid_usd?.price_usd ?? null} format={fmtPrice} />}
            note={ov?.noid_usd ? `${ov.noid_usd.source} NOID/USDT` : "Loading"}
          />
          <Stat i={3} label="Funded addresses" value={<CountUp value={st?.addresses_with_balance ?? null} format={fmtInt} />} note="Holding NOID today" />
        </div>
      </div>
    </section>
  );
}
