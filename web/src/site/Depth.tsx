import { ago, fmtInt, useBlocks, useNow } from "../data";

const FINAL = 18;

/** The newest mainnet blocks, growing taller and turning solid as they become final. */
export function Depth() {
  const { data, error } = useBlocks();
  const now = useNow();
  const blocks = (data ?? []).filter((b) => b.canonical).slice(0, 24);
  const tip = blocks[0]?.height ?? 0;
  return (
    <section id="chain" className="bg-paper py-24 md:py-36">
      <div className="wrap">
        <div className="grid items-end gap-8 md:grid-cols-[1.3fr_1fr]">
          <h2 className="display max-w-[13ch]">Eighteen blocks deep, it is final.</h2>
          <p className="max-w-[44ch] text-[18px] leading-[1.55] text-soft md:justify-self-end">
            These are Parano1d mainnet blocks arriving now. Base keeps its own copy of the headers and checks the proof of work on each one.
          </p>
        </div>
        <ol className="mt-16 flex h-[300px] items-end gap-[3px] md:mt-20 md:h-[360px] md:gap-2" aria-label="Latest Parano1d blocks, newest on the right">
          {[...blocks].reverse().map((b) => {
            const d = tip - b.height;
            const final = d >= FINAL;
            return (
              <li
                key={b.height}
                tabIndex={0}
                aria-label={`Block ${fmtInt(b.height)}, ${final ? "final" : `${d} deep`}`}
                className={`group relative flex-1 rounded-[6px] transition-[height,background-color] duration-1000 ease-out md:rounded-[10px] ${final ? "bg-accent" : d === 0 ? "bg-ink" : "bg-[#ccd5ea]"}`}
                style={{ height: `${22 + Math.min(1, d / FINAL) * 78}%` }}
              >
                <span className="num pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-[10px] bg-ink px-3 py-2 text-[13px] text-moon group-hover:block group-focus:block">
                  {fmtInt(b.height)}, {ago(now - b.ts)}
                </span>
              </li>
            );
          })}
          {!blocks.length && (error ? <li className="self-center text-muted">The explorer is not answering right now.</li> : <li className="shimmer h-full w-full rounded-[10px]" />)}
        </ol>
        <div className="num mt-5 flex justify-between text-[14px] text-muted">
          <span>Final</span>
          <span>{tip ? `Newest: ${fmtInt(tip)}, ${ago(now - blocks[0].ts)}` : ""}</span>
        </div>
      </div>
    </section>
  );
}
