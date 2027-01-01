import { useRef, type RefObject } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { Arrow, Magnetic } from "./Magnetic";
import { X_URL } from "./Header";
import { Tilt } from "./Playful";

function useReveal(scope: RefObject<HTMLElement | null>) {
  useGSAP(
    () => {
      gsap.utils.toArray<HTMLElement>(".rv").forEach((el) => {
        gsap.from(el, { y: 60, rotation: 1.5, duration: 1.2, ease: "back.out(1.8)", scrollTrigger: { trigger: el, start: "top 88%", once: true } });
      });
    },
    { scope },
  );
}

const control = [
  ["Buyer", "Open an order, and take the USDC back after the deadline when nothing is reserved or pending.", "Pull funds out from under a live reservation or a pending claim."],
  ["Seller", "Reserve, pay in NOID, claim and settle.", "Be paid without a receipt that passes every check."],
  ["Anyone relaying headers", "Post Parano1d headers to Base.", "Post a header that breaks Parano1d's rules, or stop anyone else from posting."],
  ["OutPost's authors", "Run a relayer and this website.", "Move, freeze or redirect USDC, change the rules, pause or upgrade the contracts."],
];

export function Trust() {
  const root = useRef<HTMLElement>(null);
  useReveal(root);
  return (
    <section id="trust" ref={root} className="py-24 md:py-28">
      <div className="shell">
        <span className="eyebrow">Trust</span>
        <h2 className="h2 mt-5 max-w-[18ch]">Nobody holds the money. Not even us.</h2>
        <div className="rv card mt-14 overflow-hidden">
          <div className="hidden grid-cols-[0.7fr_1fr_1fr] gap-8 border-b hairline px-8 py-4 text-[13px] text-muted md:grid">
            <span>Party</span>
            <span>Can</span>
            <span>Cannot</span>
          </div>
          {control.map(([who, can, cannot]) => (
            <div key={who} className="grid gap-3 border-b hairline px-6 py-7 last:border-b-0 md:grid-cols-[0.7fr_1fr_1fr] md:gap-8 md:px-8">
              <span className="text-[17px] font-medium">{who}</span>
              <span className="text-[15px] leading-relaxed text-soft">{can}</span>
              <span className="flex gap-3 text-[15px] leading-relaxed text-text">
                <svg viewBox="0 0 16 16" className="mt-1 h-4 w-4 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
                </svg>
                {cannot}
              </span>
            </div>
          ))}
        </div>
        <p className="rv mt-6 max-w-[760px] text-[13px] leading-relaxed text-muted">
          The weak spot, stated plainly: whoever controls most of Parano1d's hash power for 18 blocks could fake a final payment on a
          private branch, giving up the rewards of every block they withhold. Larger orders wait deeper. USDC's issuer can freeze
          any address, this contract included.
        </p>
      </div>
    </section>
  );
}

const pq = [
  ["NOID ownership and spending", "Post-quantum", "An address is the Poseidon2b image of a secret. Spending proves knowledge of it with a zero-knowledge proof. No elliptic-curve signature exists."],
  ["The check on Base", "Post-quantum", "Poseidon2b hashing and integer arithmetic only: pages, Merkle path, header ids, difficulty target and proof of work."],
  ["Base accounts and USDC", "Not post-quantum", "Base accounts sign with secp256k1, like every account on Base. OutPost changes nothing here."],
];

export function Quantum() {
  const root = useRef<HTMLElement>(null);
  useReveal(root);
  return (
    <section ref={root} className="py-24 md:py-28">
      <div className="shell">
        <span className="eyebrow">Beyond quantum</span>
        <h2 className="h2 mt-5 max-w-[20ch]">What is post-quantum here, and what is not.</h2>
        <div className="mt-14 grid gap-4 md:grid-cols-3">
          {pq.map(([part, verdict, body]) => {
            const yes = verdict === "Post-quantum";
            return (
              <Tilt key={part} className="rv card flex flex-col p-7">
                <span
                  className={`data w-fit rounded-full border px-3 py-1 text-[12px] ${
                    yes ? "border-accent/50 text-accent" : "border-line-strong text-muted"
                  }`}
                >
                  {verdict}
                </span>
                <h3 className="display mt-6 text-[22px] font-bold tracking-[-0.015em]">{part}</h3>
                <p className="mt-3 text-[15px] leading-relaxed text-soft">{body}</p>
              </Tilt>
            );
          })}
        </div>
      </div>
    </section>
  );
}

const status = [
  ["Design and threat model", "Written", true],
  ["Poseidon2b permutation in Solidity", "Measured, about 430,000 gas", true],
  ["Header store contract", "In development", false],
  ["Receipt verifier contract", "In development", false],
  ["Order book contract and app", "In development", false],
  ["Base Sepolia deployment", "Not deployed yet", false],
  ["Settlement with a real NOID payment", "Not run yet", false],
] as const;

export function Status() {
  const root = useRef<HTMLElement>(null);
  useReveal(root);
  return (
    <section id="status" ref={root} className="py-24 md:py-28">
      <div className="shell grid gap-14 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <span className="eyebrow">Status</span>
          <h2 className="h2 mt-5">What exists today, and what does not yet.</h2>
          <p className="lede mt-7 max-w-[440px]">
            Each row changes only when there is a transaction or a test behind it. Nothing below is live on Base yet.
          </p>
        </div>
        <ul className="rv card divide-y divide-line">
          {status.map(([what, state, done]) => (
            <li key={what} className="flex items-center justify-between gap-6 px-6 py-5 transition-[padding,background-color] duration-300 hover:bg-raise/60 md:px-8 md:hover:pl-10">
              <span className="text-[16px]">{what}</span>
              <span className={`flex shrink-0 items-center gap-2.5 text-[14px] ${done ? "text-lime" : "text-muted"}`}>
                <span className={`h-2 w-2 rounded-full ${done ? "pulse-dot bg-lime" : "border border-line-strong"}`} />
                {state}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Closer() {
  const root = useRef<HTMLElement>(null);
  useReveal(root);
  return (
    <section ref={root} className="pb-16 pt-12">
      <div className="shell">
        <div className="rv relative overflow-hidden rounded-[28px] border hairline px-8 py-20 md:px-16 md:py-28">
          <div className="absolute inset-y-0 right-0 -z-10 w-full md:w-[60%] [mask-image:linear-gradient(90deg,transparent,black_35%)]">
            <picture>
              <source srcSet="/cover.webp" type="image/webp" />
              <img src="/cover.png" alt="" className="h-full w-full object-cover object-[45%_40%] opacity-70" />
            </picture>
          </div>
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-bg via-bg/70 to-transparent md:via-bg/40" />
          <h2 className="h2 max-w-[16ch]">A Parano1d payment, readable on Base.</h2>
          <p className="lede mt-6 max-w-[520px]">Built in the open. Follow each piece as it lands, from the first hash matched on Base to the first settled order.</p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Magnetic href={X_URL} className="btn btn-primary">
              Follow the build <Arrow />
            </Magnetic>
            <Magnetic href="#mechanism" className="btn btn-ghost bg-bg/40 backdrop-blur-sm">
              Replay the mechanism
            </Magnetic>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="pb-24 pt-10">
      <div className="shell flex flex-col gap-6 border-t hairline pt-10 text-[13px] text-muted md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <img src="/logo-96.webp" alt="" width={24} height={24} className="h-6 w-6 rounded-md" />
          <span className="text-text">OutPost</span>
          <span>NOID payments, verified on Base.</span>
        </div>
        <div className="flex flex-wrap gap-6">
          <a className="hover:text-text" href="https://lab.parano1d.org/" target="_blank" rel="noreferrer">
            Parano1d research
          </a>
          <a className="hover:text-text" href="https://www.base.org/" target="_blank" rel="noreferrer">
            Base
          </a>
          <a className="hover:text-text" href={X_URL} target="_blank" rel="noreferrer">
            X
          </a>
        </div>
      </div>
    </footer>
  );
}
