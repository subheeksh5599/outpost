import { useRef, type ReactNode } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { Plate } from "./Plate";

/** A full-width view of the lookout, with the hill and the mountains moving at different speeds. */
export function Scene({ time, id, className = "", children }: { time: "dusk" | "night"; id?: string; className?: string; children: ReactNode }) {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const st = { trigger: root.current, start: "top bottom", end: "bottom top", scrub: 0.4 };
      gsap.fromTo(".sc-bg", { yPercent: -7 }, { yPercent: 7, ease: "none", scrollTrigger: st });
      gsap.fromTo(".sc-fg", { yPercent: 7 }, { yPercent: -3, ease: "none", scrollTrigger: st });
    },
    { scope: root },
  );
  return (
    <section id={id} ref={root} data-dark className={`relative overflow-hidden text-moon ${time === "dusk" ? "bg-[#1c2552]" : "bg-[#050917]"} ${className}`}>
      <div aria-hidden="true" className="absolute inset-0">
        <div className="sc-bg absolute inset-x-0 inset-y-[-8%]">
          <Plate src={`${time}-bg`} />
        </div>
        {time === "night" && (
          <>
            <span className="meteor left-[70%] top-[12%]" />
            <span className="meteor left-[46%] top-[20%]" style={{ animationDelay: "-5.5s", animationDuration: "15s" }} />
          </>
        )}
        <div className="sc-fg absolute inset-x-0 inset-y-[-8%]">
          <Plate src={`${time}-fg`} />
        </div>
      </div>
      {children}
    </section>
  );
}
