import { useRef } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { Scene3D } from "./Scene3D";
import { Arrow, Magnetic } from "./UI";

const words = [
  ["NOID", ""],
  ["payments,", ""],
  ["verified", "br"],
  ["on", ""],
  ["Base.", "grad"],
] as const;

export function Hero() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const tl = gsap.timeline({ defaults: { ease: "back.out(2)" } });
      tl.from(".hw", { yPercent: 110, rotation: () => gsap.utils.random(-12, 12), duration: 1.1, stagger: 0.08 })
        .from(".hero-sub", { y: 24, opacity: 0.3, duration: 1, ease: "expo.out" }, "-=0.7")
        .from(".hero-cta", { scale: 0.5, duration: 1, stagger: 0.1, ease: "elastic.out(1, 0.5)" }, "-=0.7")
        .from(".hero-pill", { scale: 0, rotation: -30, duration: 1.2, stagger: 0.12, ease: "elastic.out(1, 0.45)" }, "-=1")
        .from(".hero-3d", { scale: 0.8, y: 40, duration: 1.8, ease: "elastic.out(1, 0.6)" }, 0.1);

      gsap.utils.toArray<HTMLElement>(".hw").forEach((w) => {
        w.addEventListener("pointerenter", () => {
          gsap.killTweensOf(w, "rotation,scale,y");
          gsap
            .timeline()
            .to(w, { rotation: gsap.utils.random(-8, 8), scale: 1.1, y: -8, duration: 0.18, ease: "power2.out" })
            .to(w, { rotation: 0, scale: 1, y: 0, duration: 1, ease: "elastic.out(1.2, 0.3)" });
        });
      });
    },
    { scope: root },
  );

  return (
    <section id="top" ref={root} className="relative isolate overflow-hidden pb-20 pt-32 md:pt-36">
      <div className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-b from-transparent to-bg" />
      <div className="absolute inset-0 -z-20 bg-[radial-gradient(60%_60%_at_80%_30%,#e6dcff_0%,transparent_70%),radial-gradient(50%_50%_at_15%_80%,#ffe1d3_0%,transparent_70%),radial-gradient(40%_40%_at_60%_90%,#d4f5e7_0%,transparent_70%)]" />

      <div className="shell grid items-center gap-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="relative z-10">
          <h1 className="text-[clamp(3rem,5.4vw,5.5rem)] font-black leading-[0.98] tracking-[-0.035em]">
            {words.map(([w, kind]) => (
              <span key={w}>
                {kind === "br" && <br />}
                <span className="inline-block overflow-hidden pb-[0.1em] align-bottom">
                  <span
                    className={`hw mr-[0.2em] inline-block cursor-default ${
                      kind === "grad" ? "bg-gradient-to-r from-[#5b3df5] via-[#b04ae0] to-[#ff6fae] bg-clip-text text-transparent" : ""
                    }`}
                  >
                    {w}
                  </span>
                </span>
              </span>
            ))}
          </h1>
          <p className="hero-sub lede mt-7 max-w-[540px] md:text-[1.22rem]">
            A Base contract that follows Parano1d's block headers and checks payment receipts itself. USDC buys NOID with no
            custodian, no wrapped token and no admin key.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Magnetic href="#mechanism" className="hero-cta btn btn-primary">
              See the mechanism <Arrow down />
            </Magnetic>
            <Magnetic href="#chain" className="hero-cta btn btn-soft">
              <span className="live-dot" /> Watch the chain live
            </Magnetic>
          </div>
        </div>

        <div className="relative">
          <Scene3D className="hero-3d relative aspect-[1/1] w-full cursor-pointer [mask-image:radial-gradient(closest-side,black_78%,transparent)]" />
          <div className="pointer-events-none absolute inset-0 hidden md:block">
            <span className="hero-pill absolute left-[2%] top-[58%]">
              <span className="pill float-a text-[14px]" style={{ ["--r" as string]: "-4deg" }}>
                <span className="h-3 w-3 rounded-full bg-peach shadow-inner" /> A NOID payment
              </span>
            </span>
            <span className="hero-pill absolute right-[4%] top-[10%]">
              <span className="pill float-b text-[14px]" style={{ ["--r" as string]: "5deg" }}>
                <span className="h-3 w-3 rounded-full bg-lilac" /> 18 blocks deep
              </span>
            </span>
            <span className="hero-pill absolute bottom-[6%] right-[10%]">
              <span className="pill float-c text-[14px]" style={{ ["--r" as string]: "-3deg" }}>
                <span className="h-3 w-3 rounded-full bg-mint" /> USDC released
              </span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
