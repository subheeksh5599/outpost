import { Scene } from "./Scene";
import { X_URL } from "./Header";

const contracts = [
  ["Order book", "0x58b022603D4D785b7125cF203fDcC0BF8A9a5209"],
  ["Receipt verifier", "0x925536DFBECcE66bA1C1F98f054cC76877164Ac5"],
  ["Header store", "0xDE3AF21d73Dd388Fe9D0A2E9C91b9b7b2e533403"],
] as const;

export function Closing() {
  const link = "text-moon/80 transition-colors hover:text-white";
  return (
    <Scene time="night" className="flex min-h-[112svh] flex-col">
      <div className="wrap relative flex-1 pt-32 text-center md:pt-36">
        <h2 className="display mx-auto max-w-[14ch]">The light is on.</h2>
        <p className="mx-auto mt-5 max-w-[38ch] text-[18px] leading-[1.55] text-moon/80">Open a test order on Base Sepolia, or check any NOID payment yourself.</p>
        <a href="/app" className="btn mt-8 bg-moon text-ink hover:bg-glow">
          Open the app
        </a>
      </div>
      <footer className="relative mt-[60svh] md:mt-[46svh] bg-night/80 backdrop-blur-md">
        <div className="wrap grid gap-10 py-12 text-[15px] md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <span aria-hidden="true" className="block h-[46px] w-[64px] bg-moon [mask:url(/mark.webp)_left/contain_no-repeat]" />
            <p className="mt-5 max-w-[30ch] text-haze">NOID payments, verified on Base. Running on a test network.</p>
          </div>
          <ul className="grid content-start gap-3">
            {contracts.map(([n, a]) => (
              <li key={a}>
                <a className={link} href={`https://sepolia.basescan.org/address/${a}`} target="_blank" rel="noreferrer">
                  {n}
                </a>
              </li>
            ))}
          </ul>
          <ul className="grid content-start gap-3">
            <li>
              <a className={link} href={X_URL} target="_blank" rel="noreferrer">
                X
              </a>
            </li>
            <li>
              <a className={link} href="https://lab.parano1d.org/" target="_blank" rel="noreferrer">
                Parano1d research
              </a>
            </li>
            <li>
              <a className={link} href="https://www.base.org/" target="_blank" rel="noreferrer">
                Base
              </a>
            </li>
          </ul>
        </div>
      </footer>
    </Scene>
  );
}
