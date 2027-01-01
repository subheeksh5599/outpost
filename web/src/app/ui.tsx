import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, X } from "@phosphor-icons/react";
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
      gsap.from(els, { y: 14, duration: 0.7, ease: "power3.out", stagger: 0.06, clearProps: "transform" });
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
  return (
    <span className={`inline-flex shrink-0 items-center gap-2 rounded-[8px] px-2.5 py-1 text-[13px] ${statusTone[name]}`}>
      {name}
    </span>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string; tone?: string }) {
  return <div className={`ga card p-5 md:p-6 ${className}`}>{children}</div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode; tone?: string }) {
  return (
    <div className="ga card px-6 py-12 md:px-9">
      <h3 className="text-[22px] font-medium tracking-[-0.03em]">{title}</h3>
      {children && <div className="mt-2 max-w-[460px] text-[16px] leading-relaxed text-soft">{children}</div>}
    </div>
  );
}

export function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line py-2.5 text-[15px] last:border-0">
      <span className="shrink-0 text-muted">{k}</span>
      <span className="num min-w-0 text-right [overflow-wrap:anywhere]">{children}</span>
    </div>
  );
}

/** A summary line inside a ticket. */
export function Line({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 text-[15px]">
      <span className="text-muted">{k}</span>
      <span className="num">{children}</span>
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
      {you && <span className="ml-1.5 rounded-full bg-accent-soft px-2 py-0.5 font-sans text-[12px] font-medium text-accent">you</span>}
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
      <span className="num absolute inset-0 flex items-center justify-center text-[13px] font-medium">{left > 0 ? fmtDuration(left) : "open"}</span>
    </div>
  );
}

export type StepState = "done" | "now" | "wait" | "todo" | "fail";

export function Step({ n, title, state, children }: { n: number; title: string; state: StepState; children?: ReactNode }) {
  const badge = state === "done" ? "bg-accent text-white" : state === "now" ? "bg-ink text-white" : state === "fail" ? "bg-rose text-bad" : "bg-bg text-muted";
  return (
    <li className="flex gap-3.5 py-2.5">
      <span className={`num grid h-6 w-6 shrink-0 place-items-center rounded-full text-[13px] ${badge} ${state === "now" ? "pop" : ""}`}>
        {state === "done" ? <Check weight="bold" className="h-3 w-3" /> : state === "fail" ? <X weight="bold" className="h-3 w-3" /> : n}
      </span>
      <div className="min-w-0">
        <div className={`text-[15px] ${state === "todo" ? "text-soft" : "font-medium"}`}>{title}</div>
        {children && <div className="mt-0.5 text-[14px] leading-[1.5] text-muted">{children}</div>}
      </div>
    </li>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "bad" | "good"; children: ReactNode }) {
  const c = { info: "bg-bg text-soft", warn: "bg-butter/70 text-[#594400]", bad: "bg-rose/70 text-bad", good: "bg-mint/70 text-leaf" }[tone];
  return <div className={`rounded-[10px] px-3.5 py-3 text-[14px] leading-[1.5] [overflow-wrap:anywhere] ${c}`}>{children}</div>;
}

export function Field({ label, right, hint, children, error }: { label: string; right?: ReactNode; hint?: ReactNode; children: ReactNode; error?: string | null }) {
  return (
    <div>
      <label className="block">
        <span className="text-[14px]">{label}</span>
        {right && <span className="num float-right text-[14px] text-muted">{right}</span>}
        <span className="mt-2 block">{children}</span>
      </label>
      {error ? <span className="mt-1.5 block text-[13px] text-bad">{error}</span> : hint ? <span className="mt-1.5 block text-[13px] text-muted">{hint}</span> : null}
    </div>
  );
}

export const inputCls =
  "h-[46px] w-full rounded-[11px] border border-line-strong bg-white px-3.5 text-[16px] text-ink outline-none transition-[border-color,box-shadow] placeholder:text-muted/70 focus:border-accent focus:shadow-[0_0_0_3px_rgb(45_79_208/0.14)]";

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
      className={`btn ${tone === "primary" ? "btn-primary" : "btn-soft"} h-12 justify-center px-6 text-[15px] disabled:cursor-not-allowed disabled:bg-[#dbe1e7] disabled:text-[#646c7a] ${className}`}
    >
      {busy && <span className="spin h-4 w-4 rounded-full border-[3px] border-current border-r-transparent" />}
      {children}
    </button>
  );
}
