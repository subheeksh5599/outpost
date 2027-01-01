import { useEffect, useRef, useState, type ReactNode } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { STATUS } from "./abi";
import { txUrl, addrUrl } from "./config";
import { short } from "./noid";

/** Springy entrance for every `.ga` child, re-run when `dep` changes. */
export function useEntrance(dep: unknown = null) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const els = gsap.utils.toArray<HTMLElement>(".ga");
      if (!els.length) return;
      gsap.from(els, { y: 46, scale: 0.94, duration: 0.9, ease: "back.out(1.7)", stagger: 0.07, clearProps: "transform" });
    },
    { scope: ref, dependencies: [dep] },
  );
  return ref;
}

const statusTone: Record<string, string> = {
  Open: "bg-mint text-leaf",
  Reserved: "bg-butter text-[#7a5b00]",
  Claimed: "bg-sky text-[#1d4f86]",
  Settled: "bg-lilac text-accent",
  Refunded: "bg-rose text-[#9a2a60]",
  None: "bg-accent-soft text-muted",
};

export function StatusChip({ status }: { status: number }) {
  const name = STATUS[status] ?? "None";
  const live = name === "Open" || name === "Reserved" || name === "Claimed";
  return (
    <span className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-[13px] font-black ${statusTone[name]}`}>
      {live ? <span className="live-dot" /> : <span className="h-2 w-2 rounded-full bg-current opacity-60" />}
      {name}
    </span>
  );
}

export function Card({ children, className = "", tone }: { children: ReactNode; className?: string; tone?: string }) {
  return (
    <div className={`ga card relative overflow-hidden p-6 md:p-7 ${className}`}>
      {tone && <span aria-hidden="true" className={`blob absolute -right-10 -top-10 h-32 w-32 rounded-full ${tone} opacity-70`} />}
      <div className="relative">{children}</div>
    </div>
  );
}

export function Empty({ title, children, tone = "bg-lilac" }: { title: string; children?: ReactNode; tone?: string }) {
  return (
    <div className="ga card relative flex flex-col items-center overflow-hidden px-6 py-14 text-center">
      <span aria-hidden="true" className={`float-a mb-6 h-16 w-16 rounded-[22px] ${tone}`} style={{ ["--r" as string]: "10deg" }} />
      <h3 className="text-[22px] font-black tracking-[-0.01em]">{title}</h3>
      {children && <div className="mt-3 max-w-[460px] text-[15px] leading-relaxed text-soft">{children}</div>}
    </div>
  );
}

export function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line py-3 last:border-0">
      <span className="shrink-0 text-[14px] font-bold text-muted">{k}</span>
      <span className="min-w-0 text-right text-[15px] font-bold [overflow-wrap:anywhere]">{children}</span>
    </div>
  );
}

export function TxLink({ hash, label }: { hash: string; label?: string }) {
  return (
    <a href={txUrl(hash)} target="_blank" rel="noreferrer" className="data text-accent underline decoration-accent/30 underline-offset-4 hover:decoration-accent">
      {label ?? short(hash, 8, 6)}
    </a>
  );
}

export function AddrLink({ a, you }: { a: string; you?: boolean }) {
  return (
    <a href={addrUrl(a)} target="_blank" rel="noreferrer" className="data text-ink underline decoration-line-strong underline-offset-4 hover:text-accent">
      {short(a)}
      {you && <span className="ml-1.5 rounded-full bg-accent-soft px-2 py-0.5 font-sans text-[12px] font-black text-accent">you</span>}
    </a>
  );
}

export function Copy({ text, show }: { text: string; show?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          window.setTimeout(() => setDone(false), 1200);
        });
      }}
      className="data rounded-full px-1 text-left text-ink hover:text-accent"
      title="Copy"
    >
      {done ? "copied" : show ?? short(text, 8, 6)}
    </button>
  );
}

/** Number that shows its first value as is and rolls with a pop on every later change. */
export function Num({ value, format = (n: number) => Math.round(n).toLocaleString("en-US") }: { value: number; format?: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef<number | null>(null);
  const [text, setText] = useState(() => format(value));
  useEffect(() => {
    const from = last.current;
    last.current = value;
    if (from == null || from === value) {
      setText(format(value));
      return;
    }
    const o = { v: from };
    const tw = gsap.to(o, { v: value, duration: 1.1, ease: "power3.out", onUpdate: () => setText(format(o.v)) });
    const el = ref.current;
    if (el) {
      el.classList.remove("pop");
      void el.offsetWidth;
      el.classList.add("pop");
    }
    return () => void tw.kill();
  }, [value, format]);
  return (
    <span ref={ref} className="inline-block">
      {text}
    </span>
  );
}

export function fmtDuration(s: number) {
  const v = Math.max(0, Math.floor(s));
  const d = Math.floor(v / 86400);
  const h = Math.floor((v % 86400) / 3600);
  const m = Math.floor((v % 3600) / 60);
  const sec = v % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, "0")}s`;
  return `${sec}s`;
}

export function fmtDate(ts: number) {
  return new Date(ts * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/** Ring that fills as time runs toward a target. */
export function CountdownRing({ start, end, now, size = 88 }: { start: number; end: number; now: number; size?: number }) {
  const total = Math.max(1, end - start);
  const left = Math.max(0, end - now);
  const p = Math.min(1, Math.max(0, 1 - left / total));
  const r = size / 2 - 7;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--color-accent-soft)" strokeWidth="8" fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="var(--color-accent)"
          strokeWidth="8"
          strokeLinecap="round"
          fill="none"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
          style={{ transition: "stroke-dashoffset 1s linear" }}
        />
      </svg>
      <span className="num absolute inset-0 flex items-center justify-center text-[13px] font-black">{left > 0 ? fmtDuration(left) : "open"}</span>
    </div>
  );
}

export type StepState = "done" | "now" | "wait" | "todo" | "fail";

export function Step({ n, title, state, children }: { n: number; title: string; state: StepState; children?: ReactNode }) {
  const badge =
    state === "done" ? "bg-mint text-leaf" : state === "now" ? "bg-accent text-white" : state === "fail" ? "bg-rose text-[#9a2a60]" : "bg-accent-soft text-muted";
  return (
    <li className={`flex gap-4 rounded-[22px] p-3 transition-colors ${state === "now" ? "bg-bg" : ""}`}>
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-[13px] text-[15px] font-black ${badge} ${state === "now" ? "pop" : ""}`}>
        {state === "done" ? "✓" : state === "fail" ? "!" : n}
      </span>
      <div className="min-w-0 pt-1">
        <div className="text-[15px] font-black">{title}</div>
        {children && <div className="mt-1 text-[14px] leading-relaxed text-soft">{children}</div>}
      </div>
    </li>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "bad" | "good"; children: ReactNode }) {
  const c = {
    info: "bg-accent-soft text-soft",
    warn: "bg-butter/70 text-[#6b5200]",
    bad: "bg-rose/60 text-[#8a2457]",
    good: "bg-mint/70 text-leaf",
  }[tone];
  return <div className={`rounded-[18px] px-4 py-3 text-[14px] font-semibold leading-relaxed [overflow-wrap:anywhere] ${c}`}>{children}</div>;
}

export function Field({ label, hint, children, error }: { label: string; hint?: ReactNode; children: ReactNode; error?: string | null }) {
  return (
    <label className="block">
      <span className="text-[14px] font-black">{label}</span>
      <div className="mt-2">{children}</div>
      {error ? <span className="mt-1.5 block text-[13px] font-bold text-[#b0306a]">{error}</span> : hint ? <span className="mt-1.5 block text-[13px] text-muted">{hint}</span> : null}
    </label>
  );
}

export const inputCls =
  "w-full rounded-[18px] border-2 border-transparent bg-bg px-4 py-3.5 text-[16px] font-bold text-ink outline-none transition-[border-color,box-shadow] placeholder:font-semibold placeholder:text-muted/70 focus:border-accent/50 focus:shadow-[0_0_0_5px_rgb(91_61_245/0.1)]";

/** Button that shows a spinner while its async action runs. */
export function ActionButton({
  onClick,
  disabled,
  children,
  tone = "primary",
  className = "",
  title,
}: {
  onClick: () => Promise<unknown> | void;
  disabled?: boolean;
  children: ReactNode;
  tone?: "primary" | "soft";
  className?: string;
  title?: string;
}) {
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  return (
    <button
      type="button"
      title={title}
      disabled={disabled || busy}
      onClick={async () => {
        setBusy(true);
        try {
          await onClick();
        } finally {
          if (alive.current) setBusy(false);
        }
      }}
      className={`btn ${tone === "primary" ? "btn-primary" : "btn-soft"} h-12 justify-center px-6 text-[15px] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:scale-100 ${className}`}
    >
      {busy && <span className="spin h-4 w-4 rounded-full border-[3px] border-current border-r-transparent" />}
      {children}
    </button>
  );
}
