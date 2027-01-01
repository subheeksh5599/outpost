import { useRef, type ReactNode } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { Starfield } from "./Starfield";
import { Arrow, Magnetic } from "./Magnetic";

const line1 = ["NOID", "payments,"];
const line2 = ["verified", "on", "Base."];

function Floaty({ className, delay, rot, children }: { className: string; delay: number; rot: number; children: ReactNode }) {
  return (
    <div className={`floaty absolute hidden md:block ${className}`}>
      <div className="bob" style={{ animationDelay: `${delay}s`, ["--r" as string]: `${rot}deg` }}>
        {children}
      </div>
    </div>
  );
}

export function Hero() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const tl = gsap.timeline({ defaults: { ease: "back.out(2.2)" } });
      tl.from(".hero-word", { yPercent: 120, rotation: () => gsap.utils.random(-14, 14), duration: 1.1, stagger: 0.09 })
        .from(".hero-sub", { y: 30, duration: 1, ease: "expo.out" }, "-=0.7")
        .from(".hero-cta", { scale: 0.4, duration: 0.9, stagger: 0.1, ease: "elastic.out(1, 0.5)" }, "-=0.7")
        .from(".floaty", { scale: 0, rotation: -40, duration: 1.2, stagger: 0.12, ease: "elastic.out(1, 0.45)" }, "-=1")
        .from(".hero-art", { scale: 1.15, duration: 2.4, ease: "power2.out" }, 0);

      gsap.utils.toArray<HTMLElement>(".hero-word").forEach((w) => {
        w.addEventListener("pointerenter", () => {
          gsap.killTweensOf(w, "rotation,scale");
          gsap
            .timeline()
            .to(w, { rotation: gsap.utils.random(-9, 9), scale: 1.08, duration: 0.18, ease: "power2.out" })
            .to(w, { rotation: 0, scale: 1, duration: 0.9, ease: "elastic.out(1.2, 0.3)" });
        });
      });

      gsap.to(".hero-art", {
        yPercent: 14,
        scale: 1.06,
        ease: "none",
        scrollTrigger: { trigger: root.current, start: "top top", end: "bottom top", scrub: true },
      });
      gsap.to(".floaty", {
        y: (i: number) => -120 - i * 60,
        ease: "none",
        scrollTrigger: { trigger: root.current, start: "top top", end: "bottom top", scrub: true },
      });
      gsap.to(".hero-copy", {
        y: -90,
        ease: "none",
        scrollTrigger: { trigger: root.current, start: "top top", end: "bottom top", scrub: true },
      });
    },
    { scope: root },
  );

  return (
    <section id="top" ref={root} className="relative isolate flex min-h-[100svh] items-end overflow-hidden pb-24 pt-40 md:items-center md:pb-0">
      <div className="absolute inset-y-0 right-0 -z-20 w-full md:w-[66%] [mask-image:linear-gradient(90deg,transparent_0%,black_30%)]">
        <picture>
          <source srcSet="/cover.webp" type="image/webp" />
          <img src="/cover.png" alt="" className="hero-art h-full w-full object-cover object-[40%_50%] opacity-35 md:opacity-95" />
        </picture>
      </div>
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(90%_80%_at_10%_62%,rgba(6,9,20,0.92)_18%,rgba(6,9,20,0.45)_52%,rgba(6,9,20,0)_100%)]" />
      <div className="absolute inset-0 -z-10 opacity-70 mix-blend-screen">
        <Starfield />
      </div>
      <div className="absolute inset-x-0 bottom-0 -z-10 h-48 bg-gradient-to-b from-transparent to-bg" />

      <Floaty className="right-[34%] top-[22%]" delay={0} rot={-6}>
        <span className="chip text-[14px] font-medium text-text shadow-[0_10px_40px_rgba(70,200,255,0.25)]">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-text text-[10px] font-bold text-bg">N</span>
          A NOID payment
        </span>
      </Floaty>
      <Floaty className="right-[7%] top-[18%]" delay={-1.6} rot={5}>
        <span className="chip text-[14px] font-medium text-text shadow-[0_10px_40px_rgba(255,122,217,0.25)]">
          <span className="h-2.5 w-2.5 rounded-full bg-pink" />
          18 blocks deep
        </span>
      </Floaty>
      <Floaty className="bottom-[18%] right-[12%]" delay={-3.1} rot={-4}>
        <span className="chip text-[14px] font-medium text-text shadow-[0_10px_40px_rgba(198,255,107,0.22)]">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-lime text-[12px] font-bold text-bg">$</span>
          USDC released
        </span>
      </Floaty>

      <div className="hero-copy shell">
        <h1 className="display max-w-[15ch] text-[clamp(3.2rem,6.8vw,6.4rem)] font-extrabold leading-[0.95] tracking-[-0.045em]">
          <span className="-mb-[0.12em] block overflow-hidden pb-[0.12em]">
            {line1.map((w) => (
              <span key={w} className="hero-word mr-[0.22em] inline-block cursor-default">
                {w}
              </span>
            ))}
          </span>
          <span className="-mb-[0.16em] block overflow-hidden pb-[0.16em]">
            {line2.map((w) => (
              <span
                key={w}
                className={`hero-word mr-[0.22em] inline-block cursor-default ${
                  w === "Base." ? "bg-gradient-to-r from-accent via-violet to-pink bg-clip-text text-transparent" : ""
                }`}
              >
                {w}
              </span>
            ))}
          </span>
        </h1>
        <p className="hero-sub lede mt-8 max-w-[560px] md:text-[1.2rem]">
          A Base contract that follows Parano1d's block headers and checks payment receipts itself. USDC buys NOID with no
          custodian, no wrapped token and no admin key.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Magnetic href="#mechanism" className="hero-cta btn btn-primary">
            See the mechanism <Arrow down />
          </Magnetic>
          <Magnetic href="#chain" className="hero-cta btn btn-ghost bg-bg/30 backdrop-blur-sm">
            Watch the chain live
          </Magnetic>
        </div>
      </div>
    </section>
  );
}
