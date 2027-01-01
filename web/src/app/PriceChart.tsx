import { useEffect, useMemo, useRef, useState } from "react";
import { NOID_API } from "./config";
import { usePoll } from "./hooks";

type Bar = { t: number; c: number };
const ranges = [
  { label: "1D", interval: "15m", limit: 96 },
  { label: "1W", interval: "1h", limit: 168 },
  { label: "1M", interval: "4h", limit: 180 },
] as const;

const H = 264;
const PAD = { l: 0, r: 58, t: 16, b: 28 };
const usd = (n: number) => `$${n.toFixed(4)}`;

function niceStep(span: number) {
  const raw = span / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
}

/** NOID/USD from the public data API, with the price of each open order drawn across it. */
export function PriceChart({ orders }: { orders: { id: string; price: number }[] }) {
  const [r, setR] = useState(1);
  const range = ranges[r];
  const { data, error } = usePoll(
    `price:${range.label}`,
    async () => {
      const res = await fetch(`${NOID_API}/noid-price/ohlcv?interval=${range.interval}&limit=${range.limit}&fill=1`);
      if (!res.ok) throw new Error(String(res.status));
      return { label: range.label, bars: ((await res.json()) as { bars: Bar[] }).bars };
    },
    60000,
  );
  const bars = data && data.label === range.label && data.bars.length > 1 ? data.bars : null;

  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  const g = useMemo(() => {
    if (!bars || !w) return null;
    const values = [...bars.map((b) => b.c), ...orders.map((o) => o.price)];
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const m = (hi - lo || hi * 0.1) * 0.08;
    const y0 = lo - m;
    const y1 = hi + m;
    const x = (i: number) => PAD.l + (i / (bars.length - 1)) * (w - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + (1 - (v - y0) / (y1 - y0)) * (H - PAD.t - PAD.b);
    const line = bars.map((b, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(b.c).toFixed(1)}`).join("");
    const step = niceStep(y1 - y0);
    const ticks: number[] = [];
    for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) ticks.push(v);
    const n = w < 520 ? 3 : 6;
    const times = Array.from({ length: n }, (_, k) => Math.round(((k + 0.5) / n) * (bars.length - 1)));
    return { x, y, line, ticks, times };
  }, [bars, w, orders]);

  const at = bars && hover != null ? bars[Math.min(hover, bars.length - 1)] : null;
  const last = bars?.[bars.length - 1];
  const change = bars && last ? (last.c / bars[0].c - 1) * 100 : null;
  const time = (t: number, long = false) =>
    new Date(t * 1000).toLocaleString("en-GB", long ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : r === 0 ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" });

  return (
    <section className="ga card p-5" data-testid="price-chart">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[16px] font-medium">NOID price</h2>
          <p className="num mt-1 text-[14px] text-muted" aria-live="off">
            {at ? `${usd(at.c)}, ${time(at.t, true)}` : change != null && last ? `${usd(last.c)}, ${change >= 0 ? "up" : "down"} ${Math.abs(change).toFixed(1)}% in this period` : error ? "The price feed is not answering" : "Loading"}
          </p>
        </div>
        <div className="seg">
          {ranges.map((x, i) => (
            <button key={x.label} type="button" aria-pressed={r === i} onClick={() => (setR(i), setHover(null))}>
              {x.label}
            </button>
          ))}
        </div>
      </div>
      <div
        ref={box}
        className="relative mt-4 touch-pan-y"
        style={{ height: H }}
        onPointerMove={(e) => {
          if (!bars || !w) return;
          const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
          setHover(Math.max(0, Math.min(bars.length - 1, Math.round((px / (w - PAD.r)) * (bars.length - 1)))));
        }}
        onPointerLeave={() => setHover(null)}
      >
        {!g && !error && <div className="shimmer h-full rounded-[10px]" />}
        {g && bars && (
          <svg width={w} height={H} className="num block text-[12px]" role="img" aria-label={`NOID price, now ${usd(last!.c)}`}>
            {g.ticks.map((v) => (
              <g key={v}>
                <line x1={0} x2={w - PAD.r} y1={g.y(v)} y2={g.y(v)} stroke="var(--color-line)" />
                <text x={w} y={g.y(v) + 4} textAnchor="end" fill="var(--color-muted)">
                  ${v.toFixed(3)}
                </text>
              </g>
            ))}
            {g.times.map((i) => (
              <text key={i} x={g.x(i)} y={H - 6} textAnchor="middle" fill="var(--color-muted)">
                {time(bars[i].t)}
              </text>
            ))}
            <path d={`${g.line}L${g.x(bars.length - 1)} ${H - PAD.b}L0 ${H - PAD.b}Z`} fill="var(--color-accent)" opacity="0.07" />
            <path key={range.label} className="draw" pathLength={1} d={g.line} fill="none" stroke="var(--color-accent)" strokeWidth="2" strokeLinejoin="round" />
            {orders.map((o) => (
              <g key={o.id}>
                <line x1={0} x2={w - PAD.r} y1={g.y(o.price)} y2={g.y(o.price)} stroke="var(--color-ink)" strokeDasharray="5 5" />
                <text x={4} y={g.y(o.price) + 16} fill="var(--color-ink)">
                  Order {o.id} pays {usd(o.price)}
                </text>
              </g>
            ))}
            {hover != null && at ? (
              <g>
                <line x1={g.x(hover)} x2={g.x(hover)} y1={PAD.t} y2={H - PAD.b} stroke="var(--color-line-strong)" />
                <circle cx={g.x(hover)} cy={g.y(at.c)} r="5" fill="var(--color-accent)" stroke="var(--color-paper)" strokeWidth="2" />
              </g>
            ) : (
              <circle cx={g.x(bars.length - 1)} cy={g.y(last!.c)} r="4.5" fill="var(--color-accent)" className="beat" />
            )}
          </svg>
        )}
      </div>
    </section>
  );
}
