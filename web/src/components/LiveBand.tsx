import { useNow, useOverview, useStats, ago, fmtInt } from "../data";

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

export function Marquee() {
  const items = [...guarantees, ...guarantees];
  return (
    <div className="relative overflow-hidden border-y hairline py-5 [mask-image:linear-gradient(90deg,transparent,black_12%,black_88%,transparent)]">
      <div className="marquee-track">
        {items.map((g, i) => (
          <span key={i} className="flex items-center gap-10 pr-10 text-[15px] text-soft">
            {g}
            <span aria-hidden="true" className="h-1 w-1 rounded-full bg-accent/70" />
          </span>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="flex flex-col gap-3 border-t hairline pt-6">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="text-[clamp(2rem,3.6vw,3rem)] font-medium leading-none tracking-[-0.04em] tabular-nums">{value}</span>
      <span className="text-[13px] text-muted">{note}</span>
    </div>
  );
}

export function LiveBand() {
  const { data: ov, error } = useOverview();
  const { data: st } = useStats();
  const now = useNow();
  const price = ov?.noid_usd?.price_usd;
  const dash = "·";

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
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 lg:grid-cols-4">
          <Stat label="Chain tip" value={ov ? fmtInt(ov.tip_height) : dash} note={ov ? `Last block ${ago(now - ov.tip_ts)}` : "Loading"} />
          <Stat label="Blocks in 24 hours" value={st ? fmtInt(st.blocks_24h) : dash} note="About one every 30 seconds" />
          <Stat
            label="NOID price"
            value={price ? `$${price.toFixed(4)}` : dash}
            note={ov?.noid_usd ? `${ov.noid_usd.source} NOID/USDT` : "Loading"}
          />
          <Stat label="Funded addresses" value={st ? fmtInt(st.addresses_with_balance) : dash} note="Holding NOID today" />
        </div>
      </div>
    </section>
  );
}
