import { useRef } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { Starfield } from "./Starfield";
import { Arrow, Magnetic } from "./Magnetic";

const line1 = ["NOID", "payments,"];
const line2 = ["verified", "on", "Base."];

export function Hero() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      if (!document.documentElement.classList.contains("motion")) return;
      const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
      tl.from(".hero-word", { yPercent: 115, duration: 1.3, stagger: 0.07 })
        .from(".hero-sub", { y: 24, duration: 1.1 }, "-=0.9")
        .from(".hero-cta", { y: 20, duration: 1, stagger: 0.08 }, "-=0.85")
        .from(".hero-art", { scale: 1.12, duration: 2.4, ease: "power2.out" }, 0);

      gsap.to(".hero-art", {
        yPercent: 14,
        scale: 1.06,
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

      <div className="hero-copy shell">
        <h1 className="max-w-[15ch] text-[clamp(3rem,6.4vw,6rem)] font-semibold leading-[0.95] tracking-[-0.05em]">
          <span className="-mb-[0.1em] block overflow-hidden pb-[0.1em]">
            {line1.map((w) => (
              <span key={w} className="hero-word mr-[0.22em] inline-block">
                {w}
              </span>
            ))}
          </span>
          <span className="-mb-[0.14em] block overflow-hidden pb-[0.14em]">
            {line2.map((w) => (
              <span key={w} className={`hero-word mr-[0.22em] inline-block ${w === "Base." ? "text-accent" : ""}`}>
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
