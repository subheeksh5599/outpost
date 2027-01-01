import { useRef, useState } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { confetti } from "./UI";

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
const INK = "#17163a";
const SOFT = "#6e6c92";
const VIOLET = "#5b3df5";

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
                  const box = document.getElementById("seller-node")?.getBoundingClientRect();
                  if (box) confetti(box.left + box.width / 2, box.top + box.height / 2, 90);
                }
                stepRef.current = s;
                setStep(s);
              }
            },
          },
        });

        gsap.set(".m-path", { strokeDashoffset: 1 });
        gsap.set(".m-token", { opacity: 0 });
        gsap.set(".m-conf", { fill: "#ffffff" });
        gsap.set(".m-check", { strokeDashoffset: 1 });
        gsap.set(".m-vault-fill", { scaleY: 0, transformOrigin: "50% 100%" });
        gsap.set(".m-pay-block", { fill: "#ffffff" });

        tl.to("#p-lock", { strokeDashoffset: 0, duration: 1 })
          .to("#t-lock", { opacity: 1, duration: 0.1 }, "<")
          .to("#t-lock", { motionPath: { path: "#p-lock", align: "#p-lock", alignOrigin: [0.5, 0.5] }, duration: 1 }, "<")
          .to(".m-vault-fill", { scaleY: 1, duration: 0.5, ease: "back.out(2)" })
          .to("#t-lock", { opacity: 0, duration: 0.2 }, "<")
          .to("#p-reserve", { strokeDashoffset: 0, duration: 1 })
          .fromTo("#seller-node", { scale: 1 }, { scale: 1.12, svgOrigin: "750 430", duration: 0.25, yoyo: true, repeat: 1 }, "<0.6")
          .to("#p-pay", { strokeDashoffset: 0, duration: 1.2 })
          .to("#t-pay", { opacity: 1, duration: 0.1 }, "<")
          .to("#t-pay", { motionPath: { path: "#p-pay", align: "#p-pay", alignOrigin: [0.5, 0.5] }, duration: 1.2 }, "<")
          .to(".m-pay-block", { fill: "#ffd6c2", duration: 0.3 })
          .fromTo(".m-pay-block", { scale: 1.3, svgOrigin: "310 125" }, { scale: 1, svgOrigin: "310 125", duration: 0.7, ease: "elastic.out(1, 0.35)" }, "<")
          .to("#t-pay", { opacity: 0, duration: 0.2 }, "<")
          .to(depth, {
            d: 18,
            duration: 1.6,
            onUpdate: () => {
              if (depthRef.current) depthRef.current.textContent = `${Math.round(depth.d)} / 18 deep`;
            },
          })
          .to(".m-conf", { fill: "#d9ccff", duration: 0.35, stagger: 0.3 }, "<")
          .to("#p-proof", { strokeDashoffset: 0, duration: 1 })
          .to("#t-proof", { opacity: 1, duration: 0.1 }, "<")
          .to("#t-proof", { motionPath: { path: "#p-proof", align: "#p-proof", alignOrigin: [0.5, 0.5] }, duration: 1 }, "<")
          .to("#t-proof", { opacity: 0, duration: 0.2 })
          .to(".m-check", { strokeDashoffset: 0, duration: 0.5 }, "<")
          .fromTo(".m-badge", { scale: 0.3, svgOrigin: "478 445" }, { scale: 1, svgOrigin: "478 445", duration: 0.8, ease: "elastic.out(1, 0.35)" }, "<")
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

  const font = "Nunito Variable, sans-serif";
  return (
    <section id="mechanism" ref={root} className="relative">
      <div className="mech-pin flex min-h-screen items-center py-24 lg:pb-0 lg:pt-20">
        <div className="shell grid w-full gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
          <div>
            <span className="eyebrow">Mechanism</span>
            <h2 className="mt-5 text-[clamp(2rem,3.2vw,2.9rem)] font-black leading-[1.05] tracking-[-0.025em]">
              A NOID payment that a Base contract can verify by itself.
            </h2>
            <ol className="mt-8 hidden flex-col gap-1.5 lg:flex">
              {steps.map((s, i) => (
                <li
                  key={s.title}
                  className={`rounded-[22px] px-5 py-3 transition-[background-color,box-shadow,opacity,transform] duration-500 ease-[cubic-bezier(0.34,1.6,0.5,1)] ${
                    i === step ? "translate-x-2 bg-paper opacity-100 shadow-[0_20px_40px_-24px_rgba(50,30,140,0.45)]" : "opacity-50"
                  }`}
                >
                  <div className="flex items-baseline gap-4">
                    <span
                      className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[13px] font-black transition-colors duration-500 ${
                        i <= step ? "bg-accent text-white" : "bg-accent-soft text-accent"
                      }`}
                    >
                      {i + 1}
                    </span>
                    <div>
                      <p className="text-[17px] font-extrabold">{s.title}</p>
                      <p
                        className={`overflow-hidden text-[14.5px] leading-relaxed text-soft transition-[max-height,margin] duration-500 ${
                          i === step ? "mt-1.5 max-h-32" : "max-h-0"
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

          <figure className="card relative overflow-hidden bg-[linear-gradient(180deg,#fbf9ff,#f3efff)] p-4 md:p-6">
            <svg viewBox="0 0 860 560" className="h-auto w-full" role="img" aria-label="Diagram: a NOID payment on Parano1d settles a USDC order on Base">
              <defs>
                <filter id="soft" x="-30%" y="-30%" width="160%" height="160%">
                  <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#3c2896" floodOpacity="0.16" />
                </filter>
              </defs>

              <rect x="16" y="24" width="828" height="200" rx="34" fill="#efeaff" />
              <text x="44" y="200" fill={VIOLET} fontSize="14" fontWeight="800" fontFamily={font}>Parano1d mainnet</text>
              {BX.map((x, i) => (
                <g key={x} filter="url(#soft)">
                  {i > 0 && <rect x={x - 28} y="120" width="22" height="10" rx="5" fill="#ffffff" />}
                  <rect
                    x={x - 8}
                    y="92"
                    width="96"
                    height="66"
                    rx="20"
                    className={i === 2 ? "m-pay-block" : i > 2 ? "m-conf" : ""}
                    fill={i === 2 ? "#ffd6c2" : i > 2 ? "#d9ccff" : "#ffffff"}
                  />
                  <rect x={x + 8} y="110" width={i === 2 ? 48 : 36} height="7" rx="3.5" fill={INK} opacity={i === 2 ? 0.55 : 0.16} />
                  <rect x={x + 8} y="124" width="58" height="7" rx="3.5" fill={INK} opacity={0.1} />
                  <rect x={x + 8} y="138" width="28" height="7" rx="3.5" fill={INK} opacity={0.1} />
                </g>
              ))}
              <text x={BX[2] + 40} y="80" textAnchor="middle" fill={SOFT} fontSize="14" fontWeight="700" fontFamily={font}>payment block</text>
              <text ref={depthRef} x={BX[5] + 40} y="80" textAnchor="middle" fill={VIOLET} fontSize="14" fontWeight="800" fontFamily={font}>18 / 18 deep</text>

              <rect x="16" y="290" width="828" height="250" rx="34" fill="#eaf4ff" />
              <text x="44" y="324" fill="#2a6fc9" fontSize="14" fontWeight="800" fontFamily={font}>Base</text>

              <g filter="url(#soft)">
                <circle cx="110" cy="430" r="48" fill="#ffffff" />
                <text x="110" y="436" textAnchor="middle" fill={INK} fontSize="16" fontWeight="800" fontFamily={font}>Buyer</text>
              </g>
              <text x="110" y="510" textAnchor="middle" fill={SOFT} fontSize="13" fontWeight="700" fontFamily={font}>any Base wallet</text>

              <g filter="url(#soft)">
                <rect id="contract-box" x="320" y="358" width="220" height="146" rx="30" fill="#ffffff" />
              </g>
              <text x="430" y="392" textAnchor="middle" fill={INK} fontSize="16" fontWeight="800" fontFamily={font}>OutPost contract</text>
              <rect x="352" y="410" width="60" height="72" rx="14" fill="#f3efff" />
              <rect className="m-vault-fill" x="356" y="414" width="52" height="64" rx="11" fill="#fff0b8" />
              <text x="382" y="451" textAnchor="middle" fill="#8a6a00" fontSize="12" fontWeight="800" fontFamily={font}>USDC</text>
              <g className="m-badge">
                <circle cx="478" cy="445" r="28" fill="#c7f2e0" />
                <path className="m-check" d="M465 446 l9 9 l17 -19" fill="none" stroke="#1d7a52" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />
              </g>

              <g id="seller-node" filter="url(#soft)">
                <circle cx="750" cy="430" r="48" fill="#ffffff" />
                <text x="750" y="436" textAnchor="middle" fill={INK} fontSize="16" fontWeight="800" fontFamily={font}>Seller</text>
              </g>
              <text x="750" y="510" textAnchor="middle" fill={SOFT} fontSize="13" fontWeight="700" fontFamily={font}>any NOID wallet</text>

              <path id="p-lock" className="m-path" d="M158 420 L320 420" stroke={VIOLET} strokeWidth="4" strokeLinecap="round" fill="none" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />
              <path id="p-reserve" className="m-path" d="M702 420 L540 420" stroke="#ff8fc1" strokeWidth="4" strokeLinecap="round" fill="none" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />
              <path id="p-pay" className="m-path" d="M750 382 C 750 250, 380 250, 310 162" stroke="#ff9d6b" strokeWidth="4" strokeLinecap="round" fill="none" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />
              <path id="p-proof" className="m-path" d="M310 162 C 300 250, 430 280, 430 358" stroke={VIOLET} strokeWidth="4" strokeLinecap="round" fill="none" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />
              <path id="p-release" className="m-path" d="M540 462 L702 462" stroke="#2fbf7f" strokeWidth="4" strokeLinecap="round" fill="none" pathLength={1} strokeDasharray="1" strokeDashoffset="0" />

              <g id="t-lock" className="m-token" opacity="0">
                <circle r="14" fill="#ffe48a" stroke="#ffffff" strokeWidth="3" />
                <text y="5" textAnchor="middle" fill="#5b3df5" fontSize="13" fontWeight="900" fontFamily={font}>$</text>
              </g>
              <g id="t-pay" className="m-token" opacity="0">
                <rect x="-24" y="-13" width="48" height="26" rx="13" fill="#ffd6c2" stroke="#ffffff" strokeWidth="3" />
                <text y="5" textAnchor="middle" fill={INK} fontSize="11" fontWeight="900" fontFamily={font}>NOID</text>
              </g>
              <g id="t-proof" className="m-token" opacity="0">
                <rect x="-13" y="-16" width="26" height="32" rx="7" fill="#ffffff" stroke={VIOLET} strokeWidth="2.5" />
                <rect x="-7" y="-8" width="14" height="3" rx="1.5" fill={VIOLET} />
                <rect x="-7" y="-1" width="14" height="3" rx="1.5" fill={VIOLET} opacity="0.5" />
                <rect x="-7" y="6" width="9" height="3" rx="1.5" fill={VIOLET} opacity="0.5" />
              </g>
              <g id="t-release" className="m-token" opacity="0">
                <circle r="14" fill="#ffe48a" stroke="#ffffff" strokeWidth="3" />
                <text y="5" textAnchor="middle" fill="#5b3df5" fontSize="13" fontWeight="900" fontFamily={font}>$</text>
              </g>
            </svg>
            <figcaption className="mt-2 px-2 text-[13px] text-muted">Illustration of one order. On desktop it plays as you scroll.</figcaption>
          </figure>

          <ol className="flex flex-col gap-5 lg:hidden">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-[13px] font-black text-white">{i + 1}</span>
                <div>
                  <p className="text-[17px] font-extrabold">{s.title}</p>
                  <p className="mt-1 text-[15px] leading-relaxed text-soft">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
