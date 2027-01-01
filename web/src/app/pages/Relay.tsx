import { headerStoreAbi } from "../abi";
import { publicClient } from "../chain";
import { HEADER_STORE, MIN_DEPTH, NOID_BLOCK_SECONDS, addrUrl } from "../config";
import { useNoidTip, useNow, usePoll, useSelling, useStoreTip } from "../hooks";
import { short } from "../noid";
import { Notice, Num, fmtDate, fmtDuration, useEntrance } from "../ui";

type Stored = { height: number; id: `0x${string}`; ts: number };

/** The newest headers the contract holds, read from its state. */
function useStored(tip: bigint | null) {
  return usePoll(
    HEADER_STORE && tip != null ? `stored:${tip}` : null,
    async (): Promise<Stored[]> => {
      const heights = Array.from({ length: 20 }, (_, i) => tip! - BigInt(i));
      const ids = await publicClient.multicall({
        contracts: heights.map((h) => ({ address: HEADER_STORE!, abi: headerStoreAbi, functionName: "canonicalAt", args: [h] }) as const),
        allowFailure: true,
      });
      const found = heights.flatMap((h, i) => (ids[i].status === "success" && !/^0x0+$/.test(ids[i].result as string) ? [{ height: Number(h), id: ids[i].result as `0x${string}` }] : []));
      const hs = await publicClient.multicall({
        contracts: found.map((x) => ({ address: HEADER_STORE!, abi: headerStoreAbi, functionName: "getHeader", args: [x.id] }) as const),
        allowFailure: true,
      });
      return found.map((x, i) => ({ ...x, ts: hs[i].status === "success" ? Number((hs[i].result as { timestamp: bigint }).timestamp) : 0 }));
    },
    60000,
  );
}

export function RelayPage() {
  const { data: tip, error } = useStoreTip();
  const { data: noid } = useNoidTip();
  const { data: stored } = useStored(tip?.height ?? null);
  const selling = useSelling();
  const now = useNow();
  const ref = useEntrance();
  const behind = tip && noid ? Math.max(0, noid.tip_height - Number(tip.height)) : null;
  const cells = [
    ["Parano1d is at block", noid?.tip_height ?? null, noid ? `Mined ${fmtDuration(now - noid.tip_ts)} ago` : "", "noid-tip"],
    ["Base knows up to block", tip ? Number(tip.height) : null, tip ? `Mined ${fmtDuration(now - Number(tip.timestamp))} ago` : error ? "Trying again" : "", "store-tip"],
    ["Behind by", behind, behind != null ? `About ${fmtDuration(behind * NOID_BLOCK_SECONDS)}` : "", "lag"],
  ] as const;

  return (
    <div ref={ref} className="grid grid-cols-1 gap-5">
      <section className="ga card">
        <div className="grid divide-line max-sm:divide-y sm:grid-cols-3 sm:divide-x">
          {cells.map(([k, v, note, id]) => (
            <div key={k} className="p-5 md:p-6">
              <div className="text-[14px] text-muted">{k}</div>
              <div className="num mt-1.5 text-[32px] font-medium leading-none tracking-[-0.04em]" data-testid={id}>
                {v != null ? <Num value={v} /> : <span className="shimmer inline-block h-[30px] w-[130px] rounded-[8px]" />}
              </div>
              <div className="num mt-2 min-h-[20px] text-[14px] text-muted">{note}</div>
            </div>
          ))}
        </div>
        <div className="border-t border-line p-5 md:px-6">
          {selling && !selling.open ? (
            <Notice tone="warn">Base has not been given the newest blocks, so reserving orders is paused until someone posts them. Opening and refunding orders still works.</Notice>
          ) : (
            <p className="text-[15px] leading-[1.55] text-soft">Base checks the proof of work on every block it is given. Anyone can post them, and nobody can post a false one.</p>
          )}
        </div>
      </section>

      <section className="ga card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 md:px-6">
          <h2 className="text-[16px] font-medium">Newest blocks on Base</h2>
          {HEADER_STORE && (
            <a href={addrUrl(HEADER_STORE)} target="_blank" rel="noreferrer" className="text-[14px] text-accent hover:underline">
              View contract
            </a>
          )}
        </div>
        {!stored ? (
          <div className="shimmer m-5 h-[280px] rounded-[10px]" />
        ) : (
          <table className="num w-full text-left text-[15px]">
            <thead className="text-[13px] text-muted">
              <tr className="[&>th]:px-5 [&>th]:py-2.5 [&>th]:font-normal md:[&>th]:px-6">
                <th>Block</th>
                <th className="max-md:hidden">Block ID</th>
                <th>Mined</th>
                <th className="text-right">Depth</th>
              </tr>
            </thead>
            <tbody>
              {stored.map((s, i) => (
                <tr key={s.id} className="border-t border-line [&>td]:px-5 [&>td]:py-3 md:[&>td]:px-6">
                  <td className="font-medium">{s.height.toLocaleString("en-US")}</td>
                  <td className="data text-[14px] text-soft max-md:hidden">{short(s.id, 14, 10)}</td>
                  <td className="text-soft">{s.ts ? fmtDate(s.ts) : "-"}</td>
                  <td className="text-right">{i >= MIN_DEPTH ? <span className="text-accent">Final</span> : i}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
