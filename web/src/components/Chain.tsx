import { ago, fmtInt, useBlocks, useNow } from "../data";

const FINAL = 18;

export function Chain() {
  const { data, error } = useBlocks();
  const now = useNow();
  const blocks = (data ?? []).filter((b) => b.canonical).slice(0, 24);
  const tip = blocks[0]?.height ?? 0;

  return (
    <section id="chain" className="py-24 md:py-28">
      <div className="shell">
        <div className="grid gap-10 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <span className="eyebrow">Live chain</span>
            <h2 className="h2 mt-5 max-w-[16ch]">The contract keeps its own copy of the chain.</h2>
            <p className="lede mt-7 max-w-[620px]">
              These are the latest Parano1d mainnet blocks, updating as they are mined. Each one the contract accepts must link to
              its parent, meet the difficulty target and sit on the heaviest chain. Eighteen blocks below the tip, a payment is
              final.
            </p>
          </div>
          <div className="flex items-center gap-6 text-[13px] text-soft">
            <span className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-[4px] border border-line-strong bg-raise" /> Recent, number shows depth
            </span>
            <span className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-[4px] border border-lime/70 bg-lime/20" /> Final
            </span>
          </div>
        </div>
      </div>

      <div className="shell mt-14">
        <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8" aria-label="Latest Parano1d blocks, newest first">
          {blocks.map((b, i) => {
            const depth = tip - b.height;
            const final = depth >= FINAL;
            return (
              <li
                key={b.height}
                className={`block-in relative flex flex-col gap-2.5 rounded-2xl border p-3.5 transition-transform duration-500 ease-[cubic-bezier(0.34,1.8,0.5,1)] hover:-translate-y-2 hover:rotate-2 ${
                  final ? "border-lime/40 bg-lime/[0.07]" : "border-line bg-surface/80"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="data text-[14px] font-medium">{fmtInt(b.height)}</span>
                  {i === 0 ? (
                    <span className="pulse-dot" aria-label="newest" />
                  ) : (
                    <span className={`data text-[11px] ${final ? "text-lime" : "text-muted"}`}>{final ? "final" : depth}</span>
                  )}
                </div>
                <span className="truncate text-[12.5px] text-soft">{b.miner_entity?.name ?? "Unlabelled miner"}</span>
                <div className="flex items-center justify-between text-[11.5px] text-muted">
                  <span>{ago(now - b.ts)}</span>
                  <span>{b.tx_count} tx</span>
                </div>
              </li>
            );
          })}
          {!blocks.length && (
            <li className="col-span-full text-[14px] text-muted">{error ? "Chain data unavailable right now." : "Loading the latest blocks."}</li>
          )}
        </ol>
      </div>

      <div className="shell mt-8 text-[13px] text-muted">
        Read from a public Parano1d explorer API. The header store on Base is in development and not deployed yet.
      </div>
    </section>
  );
}
