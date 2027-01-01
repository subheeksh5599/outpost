import { useRef } from "react";
import { Arrow, Magnetic, Tilt, X_URL, useReveal } from "./UI";

const control = [
  ["Buyer", "bg-sky", "Open an order, and take the USDC back after the deadline when nothing is reserved or pending.", "Pull funds out from under a live reservation or a pending claim."],
  ["Seller", "bg-peach", "Reserve, pay in NOID, claim and settle.", "Be paid without a receipt that passes every check."],
  ["Anyone relaying headers", "bg-mint", "Post Parano1d headers to Base.", "Post a header that breaks Parano1d's rules, or stop anyone else from posting."],
  ["OutPost's authors", "bg-rose", "Run a relayer and this website.", "Move, freeze or redirect USDC, change the rules, pause or upgrade the contracts."],
];

export function Trust() {
  const root = useRef<HTMLElement>(null);
  useReveal(root);
  return (
    <section id="trust" ref={root} className="py-24 md:py-28">
      <div className="shell">
        <span className="eyebrow">Trust</span>
        <h2 className="h2 mt-5 max-w-[18ch]">Nobody holds the money. Not even us.</h2>
        <div className="mt-12 grid gap-4 md:grid-cols-2">
          {control.map(([who, tone, can, cannot]) => (
            <Tilt key={who} className="rv card p-7" max={5}>
              <div className="flex items-center gap-3">
                <span className={`h-10 w-10 rounded-[14px] ${tone}`} />
                <h3 className="text-[21px] font-black">{who}</h3>
              </div>
              <div className="mt-5 grid gap-3">
                <p className="rounded-[18px] bg-[#f4fbf7] px-4 py-3 text-[15px] leading-relaxed text-soft">
                  <span className="mr-2 font-black text-leaf">Can</span>
                  {can}
                </p>
                <p className="rounded-[18px] bg-[#fff4f8] px-4 py-3 text-[15px] leading-relaxed text-ink">
                  <span className="mr-2 font-black text-[#b0306a]">Cannot</span>
                  {cannot}
                </p>
              </div>
            </Tilt>
          ))}
        </div>
        <p className="rv mt-6 max-w-[780px] text-[14px] leading-relaxed text-muted">
          The weak spot, stated plainly: whoever controls most of Parano1d's hash power for 18 blocks could fake a final payment on a
          private branch, giving up the rewards of every block they withhold. Larger orders wait deeper. USDC's issuer can freeze any
          address, this contract included.
        </p>
      </div>
    </section>
  );
}

const pq = [
  ["NOID ownership and spending", true, "An address is the Poseidon2b image of a secret. Spending proves knowledge of it with a zero-knowledge proof. No elliptic-curve signature exists.", "bg-lilac"],
  ["The check on Base", true, "Poseidon2b hashing and integer arithmetic only: pages, Merkle path, header ids, difficulty target and proof of work.", "bg-mint"],
  ["Base accounts and USDC", false, "Base accounts sign with secp256k1, like every account on Base. OutPost changes nothing here.", "bg-peach"],
] as const;

export function Quantum() {
  const root = useRef<HTMLElement>(null);
  useReveal(root);
  return (
    <section ref={root} className="py-24 md:py-28">
      <div className="shell">
        <span className="eyebrow">Beyond quantum</span>
        <h2 className="h2 mt-5 max-w-[20ch]">What is post-quantum here, and what is not.</h2>
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {pq.map(([part, yes, body, tone]) => (
            <Tilt key={part} className="rv card relative overflow-hidden p-7">
              <span aria-hidden="true" className={`absolute -right-10 -top-10 h-36 w-36 rounded-full ${tone} opacity-80`} />
              <span className={`relative inline-flex rounded-full px-3 py-1.5 text-[13px] font-black ${yes ? "bg-accent text-white" : "bg-accent-soft text-soft"}`}>
                {yes ? "Post-quantum" : "Not post-quantum"}
              </span>
              <h3 className="relative mt-6 text-[22px] font-black tracking-[-0.01em]">{part}</h3>
              <p className="relative mt-3 text-[15px] leading-relaxed text-soft">{body}</p>
            </Tilt>
          ))}
        </div>
      </div>
    </section>
  );
}

const status = [
  ["Design and threat model", "Written", true],
  ["Poseidon2b permutation in Solidity", "Matches Parano1d's Rust code", true],
  ["Header store contract", "Live on Base Sepolia", true],
  ["Receipt verifier contract", "Live, real payment verified", true],
  ["Order book contract and app", "Live on Base Sepolia", true],
  ["Source code verified", "Exact match", true],
  ["Settlement with a fresh NOID payment", "Tested on a fork, not live yet", false],
] as const;

export function Status() {
  const root = useRef<HTMLElement>(null);
  useReveal(root);
  return (
    <section id="status" ref={root} className="py-24 md:py-28">
      <div className="shell grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <span className="eyebrow">Status</span>
          <h2 className="h2 mt-5">What exists today, and what does not yet.</h2>
          <p className="lede mt-6 max-w-[440px]">Each row changes only when there is a transaction or a test behind it. The contracts run on Base Sepolia, a test network.</p>
        </div>
        <ul className="rv card flex flex-col gap-1 p-3">
          {status.map(([what, state, done]) => (
            <li
              key={what}
              className="flex items-center justify-between gap-6 rounded-[22px] px-5 py-4 transition-[background-color,transform] duration-400 ease-[cubic-bezier(0.34,1.6,0.5,1)] hover:translate-x-2 hover:bg-bg"
            >
              <span className="text-[16px] font-bold">{what}</span>
              <span className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-[13px] font-black ${done ? "bg-mint text-leaf" : "bg-accent-soft text-muted"}`}>
                {done ? <span className="live-dot" /> : <span className="h-2 w-2 rounded-full border-2 border-muted/60" />}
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
    <section ref={root} className="pb-16 pt-10">
      <div className="shell">
        <div className="rv relative overflow-hidden rounded-[40px] bg-[linear-gradient(120deg,#5b3df5,#8f5cf7_45%,#ff8fc1)] px-8 py-20 text-white md:px-16 md:py-24">
          <span aria-hidden="true" className="float-a absolute right-[8%] top-[14%] h-24 w-24 rounded-[28px] bg-white/25" style={{ ["--r" as string]: "12deg" }} />
          <span aria-hidden="true" className="float-b absolute bottom-[12%] right-[22%] h-14 w-14 rounded-full bg-white/30" />
          <span aria-hidden="true" className="float-c absolute right-[36%] top-[22%] h-9 w-9 rounded-[12px] bg-[#fff0b8]/70" style={{ ["--r" as string]: "-10deg" }} />
          <h2 className="h2 relative max-w-[15ch]">A Parano1d payment, readable on Base.</h2>
          <p className="relative mt-5 max-w-[520px] text-[1.15rem] leading-relaxed text-white/85">
            Built in the open. Follow each piece as it lands, from the first hash matched on Base to the first settled order.
          </p>
          <div className="relative mt-10 flex flex-wrap gap-3">
            <Magnetic href="/app" className="btn btn-soft">
              Open the app <Arrow />
            </Magnetic>
            <Magnetic href={X_URL} className="btn bg-white/15 text-white ring-1 ring-white/40 hover:bg-white/25">
              Follow the build
            </Magnetic>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="pb-14 pt-8">
      <div className="shell flex flex-col gap-6 text-[14px] font-semibold text-muted md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <img src="/logo-96.webp" alt="" width={26} height={26} className="h-[26px] w-[26px] rounded-lg" />
          <span className="font-black text-ink">OutPost</span>
          <span>NOID payments, verified on Base.</span>
        </div>
        <div className="flex flex-wrap gap-6">
          <a className="hover:text-accent" href="https://lab.parano1d.org/" target="_blank" rel="noreferrer">
            Parano1d research
          </a>
          <a className="hover:text-accent" href="https://www.base.org/" target="_blank" rel="noreferrer">
            Base
          </a>
          <a className="hover:text-accent" href={X_URL} target="_blank" rel="noreferrer">
            X
          </a>
        </div>
      </div>
    </footer>
  );
}
