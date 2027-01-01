import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";

export const X_URL = "https://x.com/subheeksh";

/** Link button that leans toward the cursor. */
export function Magnetic({ href, className, children }: { href: string; className: string; children: ReactNode }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useGSAP(() => {
    const el = ref.current;
    if (!el) return;
    const xTo = gsap.quickTo(el, "x", { duration: 0.6, ease: "elastic.out(1, 0.5)" });
    const yTo = gsap.quickTo(el, "y", { duration: 0.6, ease: "elastic.out(1, 0.5)" });
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      xTo((e.clientX - (r.left + r.width / 2)) * 0.28);
      yTo((e.clientY - (r.top + r.height / 2)) * 0.38);
    };
    const leave = () => {
      xTo(0);
      yTo(0);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  });
  const external = href.startsWith("http");
  return (
    <a ref={ref} href={href} className={className} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
      {children}
    </a>
  );
}

export function Arrow({ down = false }: { down?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className={`h-4 w-4 ${down ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <path d="M3 8h9.5M8.5 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Card that tilts toward the cursor and springs back. */
export function Tilt({ children, className = "", max = 8 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const el = ref.current;
    if (!el) return;
    gsap.set(el, { transformPerspective: 1000 });
    const rx = gsap.quickTo(el, "rotationX", { duration: 0.6, ease: "power3.out" });
    const ry = gsap.quickTo(el, "rotationY", { duration: 0.6, ease: "power3.out" });
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ry(((e.clientX - r.left) / r.width - 0.5) * max * 2);
      rx(-((e.clientY - r.top) / r.height - 0.5) * max * 2);
    };
    const leave = () => gsap.to(el, { rotationX: 0, rotationY: 0, duration: 1.2, ease: "elastic.out(1, 0.4)" });
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  });
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/** Number that rolls to each new value and pops when it changes. */
export function CountUp({ value, format }: { value: number | null; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef<number | null>(null);
  const [text, setText] = useState("·");
  useEffect(() => {
    if (value == null) return;
    const from = last.current ?? value * 0.9;
    last.current = value;
    const o = { v: from };
    const tw = gsap.to(o, { v: value, duration: from === value ? 0.01 : 1.4, ease: "power3.out", onUpdate: () => setText(format(o.v)) });
    const el = ref.current;
    if (el && from !== value) {
      el.classList.remove("pop");
      void el.offsetWidth;
      el.classList.add("pop");
    }
    return () => {
      tw.kill();
    };
  }, [value, format]);
  return (
    <span ref={ref} className="inline-block">
      {text}
    </span>
  );
}

/** Reveal every `.rv` child of a section as it scrolls into view. */
export function useReveal(scope: RefObject<HTMLElement | null>) {
  useGSAP(
    () => {
      gsap.utils.toArray<HTMLElement>(".rv").forEach((el) => {
        gsap.from(el, { y: 70, scale: 0.94, duration: 1.2, ease: "back.out(1.6)", scrollTrigger: { trigger: el, start: "top 90%", once: true } });
      });
    },
    { scope },
  );
}

const COLORS = ["#5b3df5", "#ffb3d6", "#9fe3c4", "#ffd06b", "#a8d4ff", "#c4b3ff"];

/** A burst of confetti from a point on screen. */
export function confetti(x: number, y: number, count = 80) {
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:70;overflow:hidden";
  document.body.appendChild(layer);
  for (let i = 0; i < count; i++) {
    const p = document.createElement("span");
    const size = 7 + Math.random() * 9;
    const round = Math.random() > 0.45;
    p.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${size}px;height:${round ? size : size * 0.45}px;border-radius:${round ? 999 : 3}px;background:${COLORS[i % COLORS.length]}`;
    layer.appendChild(p);
    const angle = Math.random() * Math.PI * 2;
    const dist = 140 + Math.random() * 280;
    gsap
      .timeline({ onComplete: () => p.remove() })
      .to(p, { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist - 140, rotation: Math.random() * 720 - 360, duration: 0.9 + Math.random() * 0.5, ease: "power3.out" })
      .to(p, { y: "+=340", opacity: 0, duration: 1.1, ease: "power1.in" }, ">-0.2");
  }
  window.setTimeout(() => layer.remove(), 3200);
}
