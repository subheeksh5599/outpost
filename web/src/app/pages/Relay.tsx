import { CHECKPOINT_HEIGHT, DEPLOYED, HEADER_STORE, NOID_BLOCK_SECONDS, addrUrl } from "../config";
import { scanOlder, useBlockTime, useEvents, useNow, useNoidTip, useStoreTip, type ChainEvent } from "../hooks";
import { short } from "../noid";
import { Card, Empty, TxLink, fmtDate, fmtDuration, useEntrance, Num } from "../ui";


function HeaderRow({ e }: { e: ChainEvent }) {
  const t = useBlockTime(e.blockNumber);
  return (
    <li className="drop-in flex items-center justify-between gap-3 rounded-[18px] bg-bg px-4 py-3">
      <div className="min-w-0">
        <div className="num text-[15px] font-black">Height {(e.args.height as bigint).toLocaleString("en-US")}</div>
        <div className="data truncate text-[12px] text-muted">{short(e.args.id as string, 10, 8)}</div>
      </div>
      <div className="shrink-0 text-right text-[12px] text-muted">
        <TxLink hash={e.txHash} />
        <div>{t ? fmtDate(t) : `block ${e.blockNumber}`}</div>
      </div>
    </li>
  );
}

export function RelayPage() {
  const { data: tip, error: tipErr } = useStoreTip();
  const { data: noid, error: noidErr } = useNoidTip();
  const ev = useEvents();
  const now = useNow();
  const ref = useEntrance(tip ? "t" : "n");

  const lag = tip && noid ? noid.tip_height - Number(tip.height) : null;
  const headers = ev.events.filter((e) => e.name === "HeaderStored");
  const tipAge = tip ? now - Number(tip.timestamp) : null;
  const pct =
    tip && noid && CHECKPOINT_HEIGHT != null && noid.tip_height > CHECKPOINT_HEIGHT
      ? Math.max(3, Math.min(100, ((Number(tip.height) - CHECKPOINT_HEIGHT) / (noid.tip_height - CHECKPOINT_HEIGHT)) * 100))
      : lag != null && lag <= 0
        ? 100
        : 3;

  return (
    <div ref={ref}>
      <div className="ga flex flex-wrap items-end justify-between gap-6">
        <div>
          <span className="eyebrow">
            <span className="live-dot" /> Header relay
          </span>
          <h1 className="h2 mt-4">Parano1d headers on Base</h1>
          <p className="lede mt-3 max-w-[600px]">Anyone can post Parano1d block headers to the store. Claims wait until the paid block is deep enough here.</p>
        </div>
        {HEADER_STORE && (
          <a href={addrUrl(HEADER_STORE)} target="_blank" rel="noreferrer" className="pill text-[14px] text-soft hover:text-accent">
            Header store <span className="data">{short(HEADER_STORE)}</span>
          </a>
        )}
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <Card tone="bg-sky">
          <div className="text-[13px] font-bold text-muted">Best tip on Base</div>
          <div className="num mt-2 text-[40px] font-black leading-none tracking-[-0.03em]" data-testid="store-tip">
            {tip ? <Num value={Number(tip.height)} /> : <span className="text-muted">{DEPLOYED ? "·" : "none"}</span>}
          </div>
          <div className="mt-2 text-[13px] text-muted">
            {!DEPLOYED ? "Header store not deployed yet" : tipErr ? "Read failed, retrying" : tip ? `Block time ${fmtDate(Number(tip.timestamp))}` : "Reading"}
          </div>
        </Card>
        <Card tone="bg-peach">
          <div className="text-[13px] font-bold text-muted">Parano1d mainnet tip</div>
          <div className="num mt-2 text-[40px] font-black leading-none tracking-[-0.03em]" data-testid="noid-tip">
            {noid ? <Num value={noid.tip_height} /> : <span className="text-muted">·</span>}
          </div>
          <div className="mt-2 text-[13px] text-muted">{noidErr ? "Explorer unavailable" : noid ? `Last block ${fmtDuration(Date.now() / 1000 - noid.tip_ts)} ago` : "Reading"}</div>
        </Card>
        <Card tone="bg-mint">
          <div className="text-[13px] font-bold text-muted">Lag</div>
          <div className="num mt-2 text-[40px] font-black leading-none tracking-[-0.03em]" data-testid="lag">
            {lag != null ? <Num value={lag} /> : <span className="text-muted">{DEPLOYED ? "·" : "none"}</span>}
            {lag != null && <span className="ml-2 text-[18px] text-muted">blocks</span>}
          </div>
          <div className="mt-2 text-[13px] text-muted">
            {lag != null ? (lag <= 0 ? "Base is level with mainnet" : `About ${fmtDuration(lag * NOID_BLOCK_SECONDS)} of Parano1d time behind`) : DEPLOYED ? "Reading" : "Nothing relayed yet"}
          </div>
        </Card>
      </div>

      {DEPLOYED && lag != null && (
        <div className="ga card mt-4 p-5">
          <div className="flex items-center justify-between text-[13px] font-bold text-muted">
            <span>{CHECKPOINT_HEIGHT != null ? `Checkpoint ${CHECKPOINT_HEIGHT.toLocaleString("en-US")}` : "Store"}</span>
            <span>Mainnet tip</span>
          </div>
          <div className="mt-2 h-4 overflow-hidden rounded-full bg-accent-soft">
            <div className="h-full rounded-full bg-accent transition-[width] duration-1000 ease-[cubic-bezier(0.34,1.5,0.5,1)]" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-2 text-[13px] text-muted">
            {tipAge != null && `The stored tip block is ${fmtDuration(tipAge)} old.`}
            {CHECKPOINT_HEIGHT != null && ` ${pct.toFixed(0)}% of the way from the checkpoint to mainnet's tip.`}
          </div>
        </div>
      )}

      <div className="mt-10">
        <div className="ga flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[26px] font-black tracking-[-0.01em]">Latest stored headers</h2>
          {DEPLOYED && (
            <span className="text-[13px] text-muted">
              {ev.scanning ? "Scanning Base" : ev.from != null && ev.to != null ? `Base blocks ${ev.from.toString()} to ${ev.to.toString()}` : ""}
            </span>
          )}
        </div>
        <div className="mt-5">
          {!DEPLOYED ? (
            <Empty title="No headers relayed yet" tone="bg-butter">
              The header store is not deployed, so no Parano1d header is on Base yet.
            </Empty>
          ) : headers.length === 0 ? (
            <Empty title={ev.scanning ? "Reading events" : "No headers in this range"}>
              {ev.error ? `Event read failed: ${ev.error}` : "No HeaderStored event in the scanned Base blocks."}
              {!ev.scanning && ev.from != null && (
                <button type="button" onClick={scanOlder} className="mt-3 block w-full font-black text-accent">
                  Look further back
                </button>
              )}
            </Empty>
          ) : (
            <div className="ga card p-4">
              <ul className="grid gap-2 md:grid-cols-2">
                {headers.slice(0, 24).map((e) => (
                  <HeaderRow key={`${e.txHash}:${e.logIndex}`} e={e} />
                ))}
              </ul>
              <div className="mt-3 flex items-center justify-between px-1 text-[13px] text-muted">
                <span>{headers.length} headers in the scanned range</span>
                <button type="button" onClick={scanOlder} disabled={ev.scanning} className="font-black text-accent disabled:opacity-50">
                  Look further back
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
