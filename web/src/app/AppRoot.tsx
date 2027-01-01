import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { formatEther } from "viem";
import { CHAIN_ID, DEPLOYED, ETH_FAUCET, USDC_FAUCET, addrUrl } from "./config";
import { connectWallet, disconnectWallet, restoreWallet, switchChain, useTxLog, useWallet, type TxEntry } from "./chain";
import { useBalances } from "./hooks";
import { fmt6, short } from "./noid";
import { Link, usePath } from "./router";
import { TxLink } from "./ui";
import { OrdersPage } from "./pages/Orders";
import { BuyPage } from "./pages/Buy";
import { OrderPage } from "./pages/OrderPage";
import { RelayPage } from "./pages/Relay";

gsap.registerPlugin(useGSAP);

const nav = [
  ["Orders", "/app"],
  ["Buy NOID", "/app/buy"],
  ["Relay", "/app/relay"],
] as const;

function WalletButton() {
  const w = useWallet();
  const { data: bal } = useBalances(w.address);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const path = usePath();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  if (!w.address)
    return (
      <button type="button" onClick={connectWallet} disabled={w.connecting} className="btn btn-primary h-11 px-5 text-[15px]" data-testid="connect">
        {w.connecting && <span className="spin h-4 w-4 rounded-full border-[3px] border-current border-r-transparent" />}
        Connect wallet
      </button>
    );
  const wrong = w.chainId !== CHAIN_ID;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`btn h-11 gap-2.5 px-4 text-[15px] ${wrong ? "bg-rose text-[#8a2457]" : "btn-soft"}`}
        data-testid="wallet"
      >
        <span className={`h-2.5 w-2.5 rounded-full ${wrong ? "bg-[#d2457f]" : "live-dot"}`} />
        {wrong ? "Wrong network" : <span className="data">{short(w.address)}</span>}
      </button>
      {open && (
        <div className="drop-in card absolute right-0 top-14 z-50 w-[300px] p-5">
          <div className="text-[13px] font-bold text-muted">Connected</div>
          <a href={addrUrl(w.address)} target="_blank" rel="noreferrer" className="data mt-1 block break-all text-[13px] text-ink hover:text-accent">
            {w.address}
          </a>
          {wrong ? (
            <button type="button" onClick={() => switchChain().catch(() => {})} className="btn btn-primary mt-4 h-11 w-full justify-center text-[15px]">
              Switch to Base Sepolia
            </button>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-[18px] bg-bg p-3">
                <div className="text-[12px] font-bold text-muted">ETH</div>
                <div className="num text-[17px] font-black" data-testid="eth-balance">
                  {bal ? Number(formatEther(bal.eth)).toFixed(4) : "·"}
                </div>
              </div>
              <div className="rounded-[18px] bg-bg p-3">
                <div className="text-[12px] font-bold text-muted">USDC</div>
                <div className="num text-[17px] font-black" data-testid="usdc-balance">
                  {bal ? fmt6(bal.usdc) : "·"}
                </div>
              </div>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2 text-[13px] font-bold">
            <a href={USDC_FAUCET} target="_blank" rel="noreferrer" className="rounded-full bg-accent-soft px-3 py-1.5 text-accent hover:bg-lilac">
              USDC faucet
            </a>
            <a href={ETH_FAUCET} target="_blank" rel="noreferrer" className="rounded-full bg-accent-soft px-3 py-1.5 text-accent hover:bg-lilac">
              ETH faucet
            </a>
          </div>
          <button
            type="button"
            onClick={() => {
              disconnectWallet();
              setOpen(false);
            }}
            className="mt-4 text-[13px] font-bold text-muted hover:text-ink"
          >
            Disconnect
          </button>
        </div>
      )}
    </div>
  );
}

const txTone: Record<TxEntry["status"], string> = {
  checking: "bg-accent-soft text-accent",
  signing: "bg-butter text-[#7a5b00]",
  pending: "bg-sky text-[#1d4f86]",
  confirmed: "bg-mint text-leaf",
  failed: "bg-rose text-[#8a2457]",
  refused: "bg-peach text-[#8a3b12]",
  cancelled: "bg-accent-soft text-muted",
};
const txWord: Record<TxEntry["status"], string> = {
  checking: "Checking",
  signing: "Sign in wallet",
  pending: "Pending",
  confirmed: "Confirmed",
  failed: "Failed",
  refused: "Refused, not sent",
  cancelled: "Cancelled",
};

function TxDock() {
  const log = useTxLog();
  const [open, setOpen] = useState(false);
  const prev = useRef(0);
  useEffect(() => {
    if (log.length > prev.current) setOpen(true);
    prev.current = log.length;
  }, [log.length]);
  if (!log.length) return null;
  const active = log.filter((t) => t.status === "checking" || t.status === "signing" || t.status === "pending").length;
  return (
    <div className="fixed bottom-4 right-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-3" data-testid="txdock">
      {open && (
        <div className="drop-in card max-h-[60vh] w-[380px] max-w-full overflow-y-auto p-4">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[15px] font-black">Transactions</span>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full px-2 text-[13px] font-bold text-muted hover:text-ink">
              Hide
            </button>
          </div>
          <ul className="flex flex-col gap-2">
            {log.map((t) => (
              <li key={t.id} className="drop-in rounded-[18px] bg-bg p-3" data-status={t.status}>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[14px] font-black">{t.label}</span>
                  <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-black ${txTone[t.status]}`}>
                    {(t.status === "checking" || t.status === "signing" || t.status === "pending") && (
                      <span className="spin h-3 w-3 rounded-full border-2 border-current border-r-transparent" />
                    )}
                    {txWord[t.status]}
                  </span>
                </div>
                {(t.hash || t.reason) && (
                  <div className="mt-2 flex flex-col gap-1 text-[13px]">
                    {t.hash && (
                      <span className="text-muted">
                        <TxLink hash={t.hash} label={`${short(t.hash, 10, 8)} on Basescan`} />
                        {t.block != null && <span className="ml-2">block {t.block.toString()}</span>}
                      </span>
                    )}
                    {t.reason && <span className="font-bold text-[#8a2457] [overflow-wrap:anywhere]">{t.reason}</span>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} className="btn btn-soft h-12 gap-2 px-5 text-[15px]">
        {active > 0 ? <span className="spin h-4 w-4 rounded-full border-[3px] border-accent border-r-transparent" /> : <span className="live-dot" />}
        Transactions <span className="num rounded-full bg-accent-soft px-2 text-[13px] text-accent">{log.length}</span>
      </button>
    </div>
  );
}

function NotDeployed() {
  return (
    <div className="ga card relative mb-8 overflow-hidden p-6 md:p-7" data-testid="not-deployed">
      <span aria-hidden="true" className="blob absolute -right-6 -top-10 h-36 w-36 rounded-full bg-butter" />
      <span aria-hidden="true" className="blob absolute -bottom-12 right-24 h-24 w-24 rounded-full bg-peach" style={{ animationDelay: "-3s" }} />
      <div className="relative flex flex-col gap-2 md:max-w-[70%]">
        <span className="inline-flex w-fit items-center gap-2 rounded-full bg-butter px-3 py-1.5 text-[13px] font-black text-[#7a5b00]">
          <span className="h-2 w-2 rounded-full border-2 border-current" /> Contracts not deployed yet
        </span>
        <h2 className="text-[24px] font-black tracking-[-0.01em]">The order book is not on Base Sepolia yet.</h2>
        <p className="text-[15px] leading-relaxed text-soft">
          Orders, reservations, claims and the header relay appear here once the contracts are deployed. Your wallet, balances, the Parano1d chain
          tip and payment lookups already read live.
        </p>
      </div>
    </div>
  );
}

function TestNotice() {
  return (
    <div className="mb-8 rounded-[24px] bg-butter px-5 py-4 text-[15px] leading-relaxed text-ink" role="note" data-testid="test-notice">
      <strong className="font-black">Test version.</strong> USDC here is free test money with no value, but NOID is real. You can open orders,
      reserve and refund. Claims also need fresh Parano1d headers on Base, which are posted by hand for now.{" "}
      <strong className="font-black">Do not send real NOID to fill an order.</strong>
    </div>
  );
}

function Shapes() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <span className="float-a absolute left-[4%] top-[22%] h-20 w-20 rounded-[26px] bg-lilac/60" style={{ ["--r" as string]: "14deg" }} />
      <span className="float-b absolute right-[6%] top-[38%] h-14 w-14 rounded-full bg-peach/70" />
      <span className="float-c absolute bottom-[10%] left-[10%] h-12 w-12 rounded-[16px] bg-mint/70" style={{ ["--r" as string]: "-12deg" }} />
      <span className="float-a absolute bottom-[18%] right-[14%] h-24 w-24 rounded-full bg-sky/60" />
      <span className="float-b absolute left-[46%] top-[12%] h-8 w-8 rounded-[10px] bg-butter" style={{ ["--r" as string]: "20deg" }} />
    </div>
  );
}

export default function AppRoot() {
  const path = usePath();
  useEffect(() => {
    restoreWallet();
  }, []);
  const header = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      gsap.from(".hdr", { y: -40, scale: 0.9, duration: 0.9, ease: "back.out(1.8)", clearProps: "transform" });
    },
    { scope: header },
  );

  const orderMatch = path.match(/^\/app\/order\/(\d+)\/?$/);
  let page;
  if (orderMatch) page = <OrderPage id={BigInt(orderMatch[1])} />;
  else if (path.startsWith("/app/buy")) page = <BuyPage />;
  else if (path.startsWith("/app/relay")) page = <RelayPage />;
  else page = <OrdersPage />;

  const active = (href: string) => (href === "/app" ? path === "/app" || path === "/app/" || !!orderMatch : path.startsWith(href));

  return (
    <>
      <Shapes />
      <header ref={header} className="sticky top-0 z-40 px-3 pt-3">
        <div className="hdr mx-auto flex h-16 max-w-[1220px] items-center justify-between gap-3 rounded-full bg-paper/85 px-3 pl-4 shadow-[0_16px_40px_-20px_rgba(50,30,140,0.35)] backdrop-blur-xl md:px-4 md:pl-5">
          <a href="/" className="group flex items-center gap-2.5" aria-label="OutPost home">
            <img
              src="/logo-96.webp"
              alt=""
              width={34}
              height={34}
              className="h-[34px] w-[34px] rounded-xl transition-transform duration-500 ease-[cubic-bezier(0.34,1.8,0.5,1)] group-hover:-rotate-12 group-hover:scale-110"
            />
            <span className="text-[19px] font-black tracking-[-0.02em]">OutPost</span>
          </a>
          <nav className="hidden items-center gap-1 md:flex" aria-label="App">
            {nav.map(([label, href]) => (
              <Link
                key={href}
                to={href}
                className={`rounded-full px-4 py-2 text-[15px] font-bold transition-colors ${active(href) ? "bg-accent text-white" : "text-soft hover:bg-accent-soft hover:text-accent"}`}
              >
                {label}
              </Link>
            ))}
          </nav>
          <WalletButton />
        </div>
        <nav className="mx-auto mt-2 flex max-w-[1220px] gap-1 overflow-x-auto rounded-full bg-paper/85 p-1.5 backdrop-blur-xl md:hidden" aria-label="App">
          {nav.map(([label, href]) => (
            <Link
              key={href}
              to={href}
              className={`flex-1 whitespace-nowrap rounded-full px-3 py-2 text-center text-[14px] font-bold ${active(href) ? "bg-accent text-white" : "text-soft"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="shell overflow-x-clip pb-32 pt-8 md:pt-12">
        {!DEPLOYED && <NotDeployed />}
        <TestNotice />
        <div key={orderMatch ? "order" : path}>{page}</div>
      </main>
      <TxDock />
    </>
  );
}
