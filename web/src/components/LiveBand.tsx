import { useNow, useOverview, useStats, ago, fmtInt } from "../data";
import type { ReactNode } from "react";
import { CountUp } from "./Playful";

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

const dots = ["bg-accent", "bg-pink", "bg-lime", "bg-violet"];

function Band({ reverse, tilt }: { reverse?: boolean; tilt: string }) {
  const items = [...guarantees, ...guarantees];
  return (
    <div className={`relative overflow-hidden py-3 ${tilt}`}>
      <div className={`marquee-track gap-3 ${reverse ? "reverse" : ""}`}>
        {items.map((g, i) => (
          <span key={i} className="chip mr-3 text-[15px] text-soft">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dots[i % dots.length]}`} />
            {g}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Marquee() {
  return (
    <div className="relative -my-4 overflow-hidden py-6 [mask-image:linear-gradient(90deg,transparent,black_10%,black_90%,transparent)]">
      <Band tilt="-rotate-[1.5deg]" />
      <Band reverse tilt="rotate-[1deg]" />
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: ReactNode; note: string }) {
  return (
    <div className="wiggle-parent flex flex-col gap-3 rounded-[24px] border hairline bg-surface/50 p-6 transition-transform duration-500 ease-[cubic-bezier(0.34,1.8,0.5,1)] hover:-translate-y-1.5 hover:-rotate-1">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="display text-[clamp(2rem,3.6vw,3rem)] font-bold leading-none tracking-[-0.03em] tabular-nums">{value}</span>
      <span className="text-[13px] text-muted">{note}</span>
    </div>
  );
}

const fmtPrice = (n: number) => `$${n.toFixed(4)}`;

export function LiveBand() {
  const { data: ov, error } = useOverview();
  const { data: st } = useStats();
  const now = useNow();
  const price = ov?.noid_usd?.price_usd;

  return (
    <section className="pb-6 pt-24 md:pb-8 md:pt-28">
      <div className="shell">
        <div className="mb-12 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="pulse-dot" aria-hidden="true" />
            <span className="eyebrow">Parano1d mainnet, read live</span>
          </div>
          <span className="text-[13px] text-muted">{error ? "Chain data unavailable right now" : "Refreshes every 15 seconds"}</span>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Chain tip" value={<CountUp value={ov?.tip_height ?? null} format={fmtInt} />} note={ov ? `Last block ${ago(now - ov.tip_ts)}` : "Loading"} />
          <Stat label="Blocks in 24 hours" value={<CountUp value={st?.blocks_24h ?? null} format={fmtInt} />} note="About one every 30 seconds" />
          <Stat
            label="NOID price"
            value={<CountUp value={price ?? null} format={fmtPrice} />}
            note={ov?.noid_usd ? `${ov.noid_usd.source} NOID/USDT` : "Loading"}
          />
          <Stat label="Funded addresses" value={<CountUp value={st?.addresses_with_balance ?? null} format={fmtInt} />} note="Holding NOID today" />
        </div>
      </div>
    </section>
  );
}
