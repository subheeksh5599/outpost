import { useRef, useState } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { confetti } from "./Playful";

const steps = [
  {
    title: "The buyer locks USDC",
    body: "One transaction from any Base wallet. The buyer names the NOID amount, the price and a fresh NOID address, then can go offline.",
  },
  {
    title: "A seller reserves the order",
    body: "A small deposit holds the order for one seller and records the NOID address the payment will come from.",
  },
  {
    title: "The seller pays in NOID",
    body: "An ordinary payment on Parano1d mainnet, from any wallet. The wallet saves a receipt that stays checkable after the block body is pruned.",
  },
  {
    title: "Eighteen blocks deep",
    body: "Parano1d treats a block as final 18 blocks later, about nine minutes. Anyone can post those headers to Base, and the contract checks the proof of work of each one.",
  },
  {
    title: "The contract checks the receipt",
    body: "Pages, Merkle path, amount, recipient and sender are rebuilt on Base against the stored header. One receipt settles one order.",
  },
  {
    title: "USDC goes to the seller",
    body: "After a short challenge window the seller is paid. If nobody fills the order, the buyer takes the USDC back after the deadline.",
  },
];

const BX = [40, 155, 270, 385, 500, 615, 730];

export function Mechanism() {
  const root = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);
  const stepRef = useRef(0);
  const depthRef = useRef<SVGTextElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add("(min-width: 1024px)", () => {
        const depth = { d: 0 };
        const tl = gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: ".mech-pin",
            start: "top top",
            end: "+=3200",
            pin: true,
            scrub: 0.6,
            onUpdate: (self) => {
              const s = Math.min(steps.length - 1, Math.floor(self.progress * steps.length * 0.999));
              if (s !== stepRef.current) {
                if (s === steps.length - 1 && stepRef.current < s) {
                  const box = document.getElementById("contract-box")?.getBoundingClientRect();
                  if (box) confetti(box.left + box.width * 0.85, box.top + box.height / 2, 80);
                }
                stepRef.current = s;
                setStep(s);
              }
            },
          },
        });

        gsap.set(".m-path", { strokeDashoffset: 1 });
        gsap.set(".m-token", { opacity: 0 });
        gsap.set(".m-conf", { fill: "rgba(70,200,255,0)", stroke: "rgba(150,172,222,0.28)" });
        gsap.set(".m-check", { strokeDashoffset: 1 });
        gsap.set(".m-vault-fill", { scaleY: 0, transformOrigin: "50% 100%" });
        gsap.set(".m-pay-block", { fill: "rgba(70,200,255,0)" });

        // 1. lock
        tl.to("#p-lock", { strokeDashoffset: 0, duration: 1 })
          .to("#t-lock", { opacity: 1, duration: 0.1 }, "<")
          .to("#t-lock", { motionPath: { path: "#p-lock", align: "#p-lock", alignOrigin: [0.5, 0.5] }, duration: 1 }, "<")
          .to(".m-vault-fill", { scaleY: 1, duration: 0.5 })
          .to("#t-lock", { opacity: 0, duration: 0.2 }, "<")
          // 2. reserve
          .to("#p-reserve", { strokeDashoffset: 0, duration: 1 })
          .to("#seller-ring", { stroke: "#46c8ff", duration: 0.5 }, "<")
          // 3. pay
          .to("#p-pay", { strokeDashoffset: 0, duration: 1.2 })
          .to("#t-pay", { opacity: 1, duration: 0.1 }, "<")
          .to("#t-pay", { motionPath: { path: "#p-pay", align: "#p-pay", alignOrigin: [0.5, 0.5] }, duration: 1.2 }, "<")
          .to(".m-pay-block", { fill: "rgba(70,200,255,0.9)", duration: 0.3 })
          .fromTo(".m-pay-block", { scale: 1.25, svgOrigin: "310 125" }, { scale: 1, svgOrigin: "310 125", duration: 0.6, ease: "elastic.out(1, 0.35)" }, "<")
          .to("#t-pay", { opacity: 0, duration: 0.2 }, "<")
          // 4. depth
          .to(
            depth,
            {
              d: 18,
              duration: 1.6,
              onUpdate: () => {
                if (depthRef.current) depthRef.current.textContent = `${Math.round(depth.d)} / 18 deep`;
              },
            },
          )
          .to(".m-conf", { fill: "rgba(70,200,255,0.16)", stroke: "rgba(70,200,255,0.7)", duration: 0.4, stagger: 0.3 }, "<")
          // 5. verify
          .to("#p-proof", { strokeDashoffset: 0, duration: 1 })
          .to("#t-proof", { opacity: 1, duration: 0.1 }, "<")
          .to("#t-proof", { motionPath: { path: "#p-proof", align: "#p-proof", alignOrigin: [0.5, 0.5] }, duration: 1 }, "<")
          .to("#t-proof", { opacity: 0, duration: 0.2 })
          .to(".m-check", { strokeDashoffset: 0, duration: 0.5 }, "<")
          .to("#contract-box", { stroke: "#c6ff6b", duration: 0.4 }, "<")
          .fromTo(".m-check", { scale: 0.2, svgOrigin: "478 445" }, { scale: 1, svgOrigin: "478 445", duration: 0.7, ease: "elastic.out(1, 0.35)" }, "<")
          // 6. release
          .to("#p-release", { strokeDashoffset: 0, duration: 1 })
          .to("#t-release", { opacity: 1, duration: 0.1 }, "<")
          .to("#t-release", { motionPath: { path: "#p-release", align: "#p-release", alignOrigin: [0.5, 0.5] }, duration: 1 }, "<")
          .to(".m-vault-fill", { scaleY: 0, duration: 0.6 }, "<")
          .to({}, { duration: 0.6 });
      });

      mm.add("(max-width: 1023px)", () => setStep(5));
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section id="mechanism" ref={root} className="relative">
      <div className="mech-pin flex min-h-screen items-center py-24 lg:pb-0 lg:pt-20">
        <div className="shell grid w-full gap-14 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
          <div>
            <span className="eyebrow">Mechanism</span>
            <h2 className="display mt-5 text-[clamp(2rem,3.2vw,2.9rem)] font-bold leading-[1.04] tracking-[-0.03em]">A NOID payment that a Base contract can verify by itself.</h2>

            <ol className="mt-8 hidden flex-col gap-0.5 lg:flex">
              {steps.map((s, i) => (
                <li
                  key={s.title}
                  className={`rounded-xl border px-5 py-3 transition-[border-color,background-color,opacity] duration-500 ${
                    i === step ? "border-line-strong bg-raise/70 opacity-100" : "border-transparent opacity-45"
                  }`}
                >
                  <div className="flex items-baseline gap-4">
                    <span className={`data text-[13px] ${i <= step ? "text-accent" : "text-muted"}`}>{i + 1}</span>
                    <div>
                      <p className="text-[17px] font-medium">{s.title}</p>
                      <p
                        className={`overflow-hidden text-[14px] leading-relaxed text-soft transition-[max-height,margin] duration-500 ${
                          i === step ? "mt-2 max-h-32" : "max-h-0"
                        }`}
                      >
                        {s.body}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <figure className="card relative overflow-hidden p-4 md:p-6">
            <svg viewBox="0 0 860 560" className="h-auto w-full" role="img" aria-label="Diagram: a NOID payment on Parano1d settles a USDC order on Base">
              <defs>
                <linearGradient id="lane" x1="0" x2="1">
                  <stop offset="0" stopColor="#46c8ff" stopOpacity="0" />
                  <stop offset="0.5" stopColor="#46c8ff" stopOpacity="0.35" />
                  <stop offset="1" stopColor="#46c8ff" stopOpacity="0" />
                </linearGradient>
              </defs>

              <text x="30" y="44" fill="#8893ab" fontSize="13" letterSpacing="2" fontFamily="Geist Mono Variable, monospace">PARANO1D MAINNET</text>
              <line x1="30" y1="160" x2="830" y2="160" stroke="url(#lane)" strokeWidth="1" />
              {BX.map((x, i) => (
                <g key={x}>
                  {i > 0 && <line x1={x - 32} y1="125" x2={x - 8} y2="125" stroke="rgba(150,172,222,0.3)" strokeWidth="1.5" />}
                  <rect
                    x={x - 8}
                    y="92"
                    width="96"
                    height="66"
                    rx="12"
                    className={i === 2 ? "m-pay-block" : i > 2 ? "m-conf" : ""}
                    fill={i === 2 ? "rgba(70,200,255,0.9)" : i > 2 ? "rgba(70,200,255,0.16)" : "rgba(16,25,49,0.9)"}
                    stroke={i === 2 ? "#46c8ff" : i > 2 ? "rgba(70,200,255,0.7)" : "rgba(150,172,222,0.28)"}
                    strokeWidth="1.5"
                  />
                  <rect x={x + 6} y="108" width={i === 2 ? 50 : 38} height="5" rx="2.5" fill={i === 2 ? "#03121d" : "rgba(180,191,214,0.35)"} />
                  <rect x={x + 6} y="120" width="62" height="5" rx="2.5" fill={i === 2 ? "#03121d" : "rgba(180,191,214,0.2)"} opacity={i === 2 ? 0.55 : 1} />
                  <rect x={x + 6} y="132" width="30" height="5" rx="2.5" fill={i === 2 ? "#03121d" : "rgba(180,191,214,0.2)"} opacity={i === 2 ? 0.55 : 1} />
                </g>
              ))}
              <text x={BX[2] + 40} y="188" textAnchor="middle" fill="#b4bfd6" fontSize="13" fontFamily="Geist Variable, sans-serif">payment block</text>
              <text ref={depthRef} x={BX[5] + 40} y="188" textAnchor="middle" fill="#46c8ff" fontSize="13" fontFamily="Geist Mono Variable, monospace">18 / 18 deep</text>

              <text x="30" y="300" fill="#8893ab" fontSize="13" letterSpacing="2" fontFamily="Geist Mono Variable, monospace">BASE</text>
              <line x1="30" y1="470" x2="830" y2="470" stroke="url(#lane)" strokeWidth="1" />

              {/* buyer */}
              <circle cx="110" cy="430" r="46" fill="rgba(16,25,49,0.95)" stroke="rgba(150,172,222,0.35)" strokeWidth="1.5" />
              <text x="110" y="435" textAnchor="middle" fill="#e9eef8" fontSize="15" fontFamily="Geist Variable, sans-serif">Buyer</text>
              <text x="110" y="508" textAnchor="middle" fill="#8893ab" fontSize="12" fontFamily="Geist Variable, sans-serif">any Base wallet</text>

              {/* contract */}
              <rect id="contract-box" x="320" y="360" width="220" height="140" rx="18" fill="rgba(11,17,34,0.95)" stroke="#46c8ff" strokeWidth="1.5" />
              <text x="430" y="392" textAnchor="middle" fill="#e9eef8" fontSize="15" fontFamily="Geist Variable, sans-serif">OutPost contract</text>
              <rect x="352" y="410" width="60" height="70" rx="8" fill="none" stroke="rgba(150,172,222,0.35)" strokeWidth="1.2" />
              <rect className="m-vault-fill" x="356" y="414" width="52" height="62" rx="5" fill="rgba(70,200,255,0.32)" />
              <text x="382" y="496" textAnchor="middle" fill="#8893ab" fontSize="10" fontFamily="Geist Mono Variable, monospace">USDC</text>
              <circle cx="478" cy="445" r="26" fill="none" stroke="rgba(150,172,222,0.3)" strokeWidth="1.2" />
              <path className="m-check" d="M466 446 l8 8 l16 -18" fill="none" stroke="#c6ff6b" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />

              {/* seller */}
              <circle id="seller-ring" cx="750" cy="430" r="46" fill="rgba(16,25,49,0.95)" stroke="#46c8ff" strokeWidth="1.5" />
              <text x="750" y="435" textAnchor="middle" fill="#e9eef8" fontSize="15" fontFamily="Geist Variable, sans-serif">Seller</text>
              <text x="750" y="508" textAnchor="middle" fill="#8893ab" fontSize="12" fontFamily="Geist Variable, sans-serif">any NOID wallet</text>

              {/* paths */}
              <path id="p-lock" className="m-path" d="M156 420 L320 420" stroke="#46c8ff" strokeWidth="2" fill="none" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />
              <path id="p-reserve" className="m-path" d="M704 420 L540 420" stroke="rgba(180,191,214,0.6)" strokeWidth="2" fill="none" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />
              <path id="p-pay" className="m-path" d="M750 384 C 750 250, 380 250, 310 162" stroke="#46c8ff" strokeWidth="2" fill="none" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />
              <path id="p-proof" className="m-path" d="M310 162 C 300 250, 430 280, 430 360" stroke="#46c8ff" strokeWidth="2" strokeDasharray="1" fill="none" pathLength={1} strokeDashoffset="0" />
              <path id="p-release" className="m-path" d="M540 462 L704 462" stroke="#46c8ff" strokeWidth="2" fill="none" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />

              {/* moving tokens */}
              <g id="t-lock" className="m-token" opacity="0">
                <circle r="11" fill="#46c8ff" />
                <text y="4" textAnchor="middle" fill="#03121d" fontSize="10" fontWeight="700" fontFamily="Geist Variable, sans-serif">$</text>
              </g>
              <g id="t-pay" className="m-token" opacity="0">
                <rect x="-16" y="-10" width="32" height="20" rx="6" fill="#e9eef8" />
                <text y="4" textAnchor="middle" fill="#03121d" fontSize="9" fontWeight="700" fontFamily="Geist Mono Variable, monospace">NOID</text>
              </g>
              <g id="t-proof" className="m-token" opacity="0">
                <path d="M-10 -13 h20 v22 l-4 -3 l-3 3 l-3 -3 l-3 3 l-3 -3 l-4 3 z" fill="#e9eef8" />
              </g>
              <g id="t-release" className="m-token" opacity="0">
                <circle r="11" fill="#c6ff6b" />
                <text y="4" textAnchor="middle" fill="#03121d" fontSize="10" fontWeight="700" fontFamily="Geist Variable, sans-serif">$</text>
              </g>
            </svg>
            <figcaption className="mt-3 px-1 text-[12px] text-muted">
              Illustration of one order. On desktop it plays as you scroll.
            </figcaption>
          </figure>

          <ol className="flex flex-col gap-6 lg:hidden">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="data text-[13px] text-accent">{i + 1}</span>
                <div>
                  <p className="text-[17px] font-medium">{s.title}</p>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-soft">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
