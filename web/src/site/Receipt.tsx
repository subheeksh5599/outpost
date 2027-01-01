import { useEffect, useState } from "react";
import { Check, CircleNotch } from "@phosphor-icons/react";
import type { LiveCheck } from "./live";

const rows = ["Receipt pages", "Merkle path", "Block header", "18 blocks deep"];

/** The eight-level path from a payment up to its block's root. */
function Path() {
  const levels = [0, 1, 2, 3, 4, 5, 6, 7];
  return (
    <svg viewBox="0 0 280 96" className="w-full" aria-hidden="true">
      {levels.map((l) => {
        const x = 12 + l * 33;
        const n = Math.max(1, 8 - l);
        return Array.from({ length: n }, (_, k) => {
          const h = 84 / n;
          const on = k === Math.floor(n / 2);
          return <rect key={`${l}-${k}`} x={x} y={6 + k * h + 1.5} width="12" height={Math.max(3, h - 3)} rx="2.5" fill={on ? "#2d4fd0" : "#10131a"} opacity={on ? 1 : 0.12} />;
        });
      })}
      <path
        className="fold"
        pathLength={1}
        d={`M6 ${6 + 84 * 0.5625} ${levels.map((l) => `L${18 + l * 33} ${6 + (84 / Math.max(1, 8 - l)) * (Math.floor(Math.max(1, 8 - l) / 2) + 0.5)}`).join(" ")} L276 48`}
        fill="none"
        stroke="#2d4fd0"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The centrepiece: a real receipt, checked by Base while the page is open. */
export function Receipt({ live }: { live: LiveCheck }) {
  const ok = live.state === "verified";
  const [done, setDone] = useState(0);
  useEffect(() => {
    if (!ok || done >= rows.length) return;
    const id = window.setTimeout(() => setDone((d) => d + 1), done === 0 ? 700 : 420);
    return () => window.clearTimeout(id);
  }, [ok, done]);
  const all = done >= rows.length;

  return (
    <div className="receipt w-[min(330px,82vw)] overflow-hidden p-5 text-left" data-testid="receipt">
      <div className="rc-body">
        <div className="flex items-center justify-between text-[13px] text-muted">
          <span>A real NOID payment</span>
          <span className="num">{ok ? `Block ${live.height.toLocaleString("en-US")}` : ""}</span>
        </div>
        <div className="num mt-2 text-[38px] font-medium leading-none tracking-[-0.045em]">
          {ok ? live.noid.toFixed(6) : <span className="shimmer inline-block h-[34px] w-[180px] rounded-lg" />}
          <span className="ml-1.5 text-[17px] tracking-[-0.02em] text-muted">{ok && "NOID"}</span>
        </div>
      </div>
      <div className="rc-path pt-5">
        <Path />
      </div>
      <ul className="rc-rows mt-4 border-t border-line">
        {rows.map((r, i) => (
          <li key={r} className="flex items-center justify-between border-b border-line py-[11px] text-[15px]">
            {r}
            {i < done ? (
              <Check weight="bold" className="pop h-4 w-4 text-accent" />
            ) : live.state === "silent" ? (
              <span className="text-[13px] text-muted">waiting</span>
            ) : (
              <CircleNotch className="spin h-4 w-4 text-muted" />
            )}
          </li>
        ))}
      </ul>
      <div className={`rc-foot mt-4 flex items-center justify-between rounded-[14px] px-4 py-3 text-[14px] transition-colors duration-500 ${all ? "bg-ink text-paper" : "bg-[#dde3e9] text-soft"}`} aria-live="polite">
        <span className="font-medium">{all ? "Verified by Base" : live.state === "silent" ? "Base did not answer" : "Asking Base"}</span>
        <span className="num opacity-70">{all && ok ? `${live.ms} ms` : ""}</span>
      </div>
    </div>
  );
}
