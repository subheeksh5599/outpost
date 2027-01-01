import { useEffect, useRef, useState } from "react";
import { ArrowDown } from "@phosphor-icons/react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { ago, fmtInt, useNow, useOverview } from "../data";
import { Plate } from "./Plate";
import { Receipt } from "./Receipt";
import type { LiveCheck } from "./live";

const turns = ["from a contract.", "without a middleman.", "from any wallet.", "with no exchange."];

/** Light specks drifting over the meadow. */
function Pollen() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext("2d")!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = 0;
    let h = 0;
    const size = () => {
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    window.addEventListener("resize", size);
    const p = Array.from({ length: 46 }, (_, i) => ({ x: Math.random(), y: 0.45 + Math.random() * 0.55, r: 0.7 + Math.random() * 1.9, s: 0.25 + Math.random(), o: i }));
    let raf = 0;
    const draw = (t: number) => {
      g.clearRect(0, 0, w, h);
      for (const q of p) {
        const x = (((q.x * w + t * 0.012 * q.s) % (w + 20)) + w + 20) % (w + 20);
        const y = q.y * h + Math.sin(t * 0.0006 * q.s + q.o) * 22;
        g.globalAlpha = 0.35 + 0.35 * Math.sin(t * 0.001 + q.o);
        g.fillStyle = "#fffaf0";
        g.beginPath();
        g.arc(x, y, q.r, 0, 7);
        g.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", size);
    };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="absolute inset-0 h-full w-full" />;
}

const Words = ({ text }: { text: string }) => (
  <>
    {text.split(" ").map((w, i) => (
      <span key={i} className="w">
        {w}{" "}
      </span>
    ))}
  </>
);

function Say({ id, side, children }: { id: string; side: "left" | "right"; children: string }) {
  return (
    <h2
      id={id}
      className={`say title absolute z-30 px-5 max-md:text-[27px] md:w-[27vw] md:max-w-[390px] md:px-0 ${
        side === "left" ? "inset-x-0 top-[6svh] md:left-[52px] md:right-auto md:top-[30svh]" : "inset-x-0 bottom-[5svh] md:bottom-auto md:left-auto md:right-[52px] md:top-[54svh]"
      }`}
    >
      <Words text={children} />
    </h2>
  );
}

export function Opening({ live }: { live: LiveCheck }) {
  const root = useRef<HTMLElement>(null);
  const { data: ov } = useOverview();
  const now = useNow();
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTurn((t) => (t + 1) % turns.length), 2800);
    return () => window.clearInterval(id);
  }, []);

  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      // arrival
      gsap.from(q(".h-line"), { yPercent: 105, duration: 1.3, ease: "expo.out", stagger: 0.1 });
      gsap.from(q(".arrive-bg"), { scale: 1.08, duration: 2.6, ease: "power3.out" });
      gsap.from(q(".arrive-fg"), { yPercent: 14, scale: 1.05, duration: 2.2, ease: "power3.out" });
      gsap.from(q(".arrive-card"), { y: 260, duration: 1.9, delay: 0.15, ease: "expo.out" });
      gsap.from(q(".side"), { y: 22, opacity: 0.2, duration: 1.1, delay: 0.5, ease: "power3.out" });

      // pointer depth
      const bx = gsap.quickTo(q(".depth-bg"), "x", { duration: 1.2, ease: "power3.out" });
      const fx = gsap.quickTo(q(".depth-fg"), "x", { duration: 0.9, ease: "power3.out" });
      const move = (e: PointerEvent) => {
        const d = e.clientX / window.innerWidth - 0.5;
        bx(d * -14);
        fx(d * -38);
      };
      window.addEventListener("pointermove", move);

      // the walk: meadow sinks, the receipt comes forward, the words light up, the receipt folds away
      const vh = () => window.innerHeight;
      gsap.set(q(".walk-card"), { y: () => vh() * 0.31 });
      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: root.current, start: "top top", end: "bottom bottom", scrub: 0.5, invalidateOnRefresh: true },
      });
      tl.to(q(".walk-head"), { y: () => -vh() * 0.34, opacity: 0, duration: 0.8 }, 0)
        .to(q(".walk-side"), { y: () => -vh() * 0.2, opacity: 0, duration: 0.5 }, 0)
        .to(q(".walk-fg"), { yPercent: 95, duration: 1.15, ease: "power1.in" }, 0)
        .to(q(".walk-bg"), { yPercent: 4, scale: 1.14, duration: 1.15 }, 0)
        .to(q(".walk-mist"), { opacity: 0.8, duration: 0.75 }, 0.35)
        .to(q(".walk-card"), { y: 0, duration: 1, ease: "power2.out" }, 0);
      const light = (id: string, at: number) => tl.to(q(`${id} .w`), { opacity: 1, duration: 0.12, stagger: 0.055 }, at);
      const clear = (ids: string, at: number) => tl.to(q(ids), { opacity: 0, y: -26, duration: 0.3 }, at);
      tl.fromTo(q("#s1,#s2"), { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.3 }, 1.0);
      light("#s1", 1.1);
      light("#s2", 1.55);
      tl.to(q(".rc-rows"), { height: 0, marginTop: 0, opacity: 0, duration: 0.5 }, 2.2);
      clear("#s1,#s2", 2.45);
      tl.fromTo(q("#s3,#s4"), { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.3 }, 2.75);
      light("#s3", 2.85);
      light("#s4", 3.3);
      tl.to(q(".rc-path"), { height: 0, paddingTop: 0, opacity: 0, duration: 0.45 }, 3.05)
        .to(q(".rc-body"), { height: 0, opacity: 0, duration: 0.45 }, 3.65)
        .to(q(".rc-foot"), { marginTop: 0, duration: 0.45 }, 3.65)
        .to({}, { duration: 0.5 });
      return () => window.removeEventListener("pointermove", move);
    },
    { scope: root },
  );

  return (
    <section id="top" ref={root} className="relative h-[480svh]">
      <div className="sticky top-0 h-[100svh] overflow-hidden bg-[#9eb9d9]">
        <div className="walk-bg absolute inset-0">
          <div className="depth-bg absolute inset-[-24px]">
            <Plate src="dawn-bg" className="arrive-bg" eager />
          </div>
        </div>

        <div className="walk-head absolute inset-x-0 top-[max(104px,13svh)] z-10 px-5 text-center">
          <h1 className="display">
            <span className="block overflow-hidden pb-[0.12em]">
              <span className="h-line block">Send NOID.</span>
            </span>
            <span className="-mt-[0.1em] block overflow-hidden pb-[0.14em]">
              <span className="h-line block">
                Get USDC{" "}
                <span key={turn} className="turn inline-block text-accent max-md:block">
                  {turns[turn]}
                </span>
              </span>
            </span>
          </h1>
        </div>

        <div className="walk-side absolute inset-x-0 top-[43svh] z-10 hidden md:block">
          <div className="wrap flex justify-between">
            <div className="side w-[270px]">
              <p className="text-[16px] leading-[1.55] text-[#2a3140]">OutPost is a contract on Base that checks Parano1d payments by itself, then pays the seller.</p>
              <a href="#how" className="mt-4 inline-flex items-center gap-2 text-[15px] font-medium hover:text-accent">
                <ArrowDown className="h-4 w-4" /> How it works
              </a>
            </div>
          </div>
        </div>

        <div className="walk-card absolute inset-0 z-20 grid place-items-center">
          <div className="arrive-card">
            <Receipt live={live} />
          </div>
        </div>

        <div className="walk-fg pointer-events-none absolute inset-0 z-[25]">
          <div className="depth-fg absolute inset-[-24px]">
            <Plate src="dawn-fg" alt="A white lookout hut on a hill of blue flowers at sunrise" className="arrive-fg" eager />
          </div>
          <div className="mist bottom-[-13%] h-[21%] bg-bg/80" />
          <div className="mist bottom-[4%] h-[9%] bg-white/45" style={{ animationDelay: "-12s", animationDuration: "34s" }} />
          <Pollen />
        </div>
        <div className="walk-mist pointer-events-none absolute inset-0 z-[15] bg-bg opacity-0" />

        <p className="walk-side num absolute bottom-5 right-[52px] z-30 hidden items-center gap-2 rounded-[10px] bg-white/75 px-3 py-2 text-[13px] text-soft md:flex">
          <span className="live-dot" /> {ov ? `Parano1d block ${fmtInt(ov.tip_height)}, ${ago(now - ov.tip_ts)}` : "Parano1d mainnet"}
        </p>

        <Say id="s1" side="left">
          Base has no way to see a payment on another chain.
        </Say>
        <Say id="s2" side="right">
          OutPost brings the proof, and Base checks it.
        </Say>
        <Say id="s3" side="left">
          A buyer locks USDC once and can walk away.
        </Say>
        <Say id="s4" side="right">
          A seller sends NOID from the wallet they already use.
        </Say>
      </div>
    </section>
  );
}
