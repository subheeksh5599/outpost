import { useEffect, useRef, useState, type ReactNode } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";

/** Slow coloured light drifting behind every section. */
export function Blobs() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-50 overflow-hidden">
      <div className="blob left-[-10vw] top-[10vh] h-[46vw] w-[46vw] bg-accent" />
      <div className="blob right-[-14vw] top-[40vh] h-[40vw] w-[40vw] bg-violet" style={{ animationDelay: "-7s" }} />
      <div className="blob bottom-[-16vh] left-[30vw] h-[36vw] w-[36vw] bg-pink" style={{ animationDelay: "-13s", opacity: 0.14 }} />
    </div>
  );
}

/** A soft light that trails the cursor. */
export function CursorGlow() {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(pointer: coarse)").matches) return;
    const x = gsap.quickTo(el, "x", { duration: 0.8, ease: "power3.out" });
    const y = gsap.quickTo(el, "y", { duration: 0.8, ease: "power3.out" });
    const move = (e: PointerEvent) => {
      x(e.clientX - 200);
      y(e.clientY - 200);
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  });
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[55] h-[400px] w-[400px] rounded-full bg-[radial-gradient(circle,rgba(70,200,255,0.13),transparent_65%)] mix-blend-screen"
    />
  );
}

/** Card that tilts toward the cursor and springs back. */
export function Tilt({ children, className = "", max = 7 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const el = ref.current;
    if (!el) return;
    gsap.set(el, { transformPerspective: 900 });
    const rx = gsap.quickTo(el, "rotationX", { duration: 0.6, ease: "power3.out" });
    const ry = gsap.quickTo(el, "rotationY", { duration: 0.6, ease: "power3.out" });
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ry(((e.clientX - r.left) / r.width - 0.5) * max * 2);
      rx(-((e.clientY - r.top) / r.height - 0.5) * max * 2);
    };
    const leave = () => {
      gsap.to(el, { rotationX: 0, rotationY: 0, duration: 1.1, ease: "elastic.out(1, 0.4)" });
    };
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
    const tw = gsap.to(o, {
      v: value,
      duration: from === value ? 0.01 : 1.4,
      ease: "power3.out",
      onUpdate: () => setText(format(o.v)),
    });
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

const COLORS = ["#46c8ff", "#ff7ad9", "#c6ff6b", "#9b8cff", "#e9eef8"];

/** A burst of confetti from a point on screen. */
export function confetti(x: number, y: number, count = 70) {
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:70;overflow:hidden";
  document.body.appendChild(layer);
  for (let i = 0; i < count; i++) {
    const p = document.createElement("span");
    const size = 6 + Math.random() * 8;
    const round = Math.random() > 0.5;
    p.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${size}px;height:${round ? size : size * 0.45}px;border-radius:${round ? 999 : 2}px;background:${COLORS[i % COLORS.length]}`;
    layer.appendChild(p);
    const angle = Math.random() * Math.PI * 2;
    const dist = 120 + Math.random() * 260;
    gsap
      .timeline({ onComplete: () => p.remove() })
      .to(p, {
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist - 120,
        rotation: Math.random() * 720 - 360,
        duration: 0.9 + Math.random() * 0.5,
        ease: "power3.out",
      })
      .to(p, { y: "+=320", opacity: 0, duration: 1.1, ease: "power1.in" }, ">-0.2");
  }
  window.setTimeout(() => layer.remove(), 3200);
}
