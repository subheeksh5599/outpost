import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { formatEther } from "viem";
import { CHAIN_ID, DEPLOYED, ETH_FAUCET, USDC_FAUCET, addrUrl } from "./config";
import { connectWallet, disconnectWallet, restoreWallet, switchChain, useTxLog, useWallet, type TxEntry } from "./chain";
import { useBalances, useNoidTip, useStoreTip } from "./hooks";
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
          <div className="text-[13px] font-normal text-muted">Connected</div>
          <a href={addrUrl(w.address)} target="_blank" rel="noreferrer" className="data mt-1 block break-all text-[13px] text-ink hover:text-accent">
            {w.address}
          </a>
          {wrong ? (
            <button type="button" onClick={() => switchChain().catch(() => {})} className="btn btn-primary mt-4 h-11 w-full justify-center text-[15px]">
              Switch to Base Sepolia
            </button>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="rounded-[12px] bg-bg p-3">
                <div className="text-[12px] font-normal text-muted">ETH</div>
                <div className="num text-[17px] font-medium" data-testid="eth-balance">
                  {bal ? Number(formatEther(bal.eth)).toFixed(4) : "·"}
                </div>
              </div>
              <div className="rounded-[12px] bg-bg p-3">
                <div className="text-[12px] font-normal text-muted">USDC</div>
                <div className="num text-[17px] font-medium" data-testid="usdc-balance">
                  {bal ? fmt6(bal.usdc) : "·"}
                </div>
              </div>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2 text-[13px] font-normal">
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
            className="mt-4 text-[13px] font-normal text-muted hover:text-ink"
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
            <span className="text-[15px] font-medium">Transactions</span>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full px-2 text-[13px] font-normal text-muted hover:text-ink">
              Hide
            </button>
          </div>
          <ul className="flex flex-col gap-2">
            {log.map((t) => (
              <li key={t.id} className="drop-in rounded-[12px] bg-bg p-3" data-status={t.status}>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[14px] font-medium">{t.label}</span>
                  <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium ${txTone[t.status]}`}>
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
                    {t.reason && <span className="font-normal text-[#8a2457] [overflow-wrap:anywhere]">{t.reason}</span>}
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
      <div className="relative flex flex-col gap-2 md:max-w-[70%]">
        <span className="inline-flex w-fit items-center gap-2 rounded-full bg-butter px-3 py-1.5 text-[13px] font-medium text-[#7a5b00]">
          <span className="h-2 w-2 rounded-full border-2 border-current" /> Contracts not deployed yet
        </span>
        <h2 className="text-[24px] font-medium tracking-[-0.01em]">The order book is not on Base Sepolia yet.</h2>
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
    <p className="mb-9 max-w-[86ch] border-l-2 border-accent pl-4 text-[15px] leading-relaxed text-soft" role="note" data-testid="test-notice">
      <strong className="font-medium text-ink">Test version.</strong> USDC here is free test money, but NOID is real. You can open orders, reserve and
      refund. Claims also need fresh Parano1d headers on Base, which are posted by hand for now.{" "}
      <strong className="font-medium text-ink">Do not send real NOID to fill an order.</strong>
    </p>
  );
}

function Logo({ className = "" }: { className?: string }) {
  return (
    <a href="/" className={`flex items-center gap-2.5 ${className}`} aria-label="OutPost home">
      <span aria-hidden="true" className="h-[25px] w-[35px] bg-current [mask:url(/mark.webp)_center/contain_no-repeat]" />
      <span className="text-[19px] font-medium tracking-[-0.03em]">OutPost</span>
    </a>
  );
}

/** How far the headers on Base are behind Parano1d, always in view. */
function ChainStatus() {
  const { data: tip } = useStoreTip();
  const { data: noid } = useNoidTip();
  const row = (k: string, v: string) => (
    <div className="flex justify-between">
      <span className="text-moon/70">{k}</span>
      <span className="num">{v}</span>
    </div>
  );
  return (
    <div className="grid gap-2 text-[14px]">
      {row("Parano1d block", noid ? noid.tip_height.toLocaleString("en-US") : "·")}
      {row("Copied to Base", tip ? Number(tip.height).toLocaleString("en-US") : "·")}
    </div>
  );
}

export default function AppRoot() {
  const path = usePath();
  useEffect(() => {
    restoreWallet();
  }, []);
  const orderMatch = path.match(/^\/app\/order\/(\d+)\/?$/);
  let page;
  if (orderMatch) page = <OrderPage id={BigInt(orderMatch[1])} />;
  else if (path.startsWith("/app/buy")) page = <BuyPage />;
  else if (path.startsWith("/app/relay")) page = <RelayPage />;
  else page = <OrdersPage />;

  const active = (href: string) => (href === "/app" ? path === "/app" || path === "/app/" || !!orderMatch : path.startsWith(href));

  const go = (label: string, href: string, cls: string, on: string, off: string) => (
    <Link key={href} to={href} className={`${cls} ${active(href) ? on : off}`}>
      {label}
    </Link>
  );

  return (
    <div className="min-h-[100svh] md:grid md:grid-cols-[264px_1fr]">
      <aside className="sticky top-0 hidden h-[100svh] flex-col overflow-hidden bg-night text-moon md:flex">
        <img src="/scene/rail.webp" alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="relative flex h-full flex-col p-5">
          <Logo className="px-2 pt-2" />
          <nav className="mt-10 grid gap-1" aria-label="App">
            {nav.map(([l, h]) => go(l, h, "rounded-[10px] px-3 py-2.5 text-[16px] transition-colors", "bg-white/15 text-white", "text-moon/75 hover:bg-white/8 hover:text-white"))}
          </nav>
          <div className="mt-auto rounded-[14px] bg-night/75 p-4 backdrop-blur-md">
            <ChainStatus />
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-40 bg-bg/90 backdrop-blur-lg">
          <div className="mx-auto flex h-[72px] max-w-[1240px] items-center justify-between gap-3 px-5 md:justify-end md:px-10">
            <Logo className="md:hidden" />
            <WalletButton />
          </div>
          <nav className="flex gap-1 overflow-x-auto px-4 pb-3 md:hidden" aria-label="App">
            {nav.map(([l, h]) => go(l, h, "flex-1 whitespace-nowrap rounded-[10px] px-3 py-2 text-center text-[15px]", "bg-ink text-paper", "text-soft"))}
          </nav>
        </header>
        <main className="mx-auto max-w-[1240px] overflow-x-clip px-5 pb-32 pt-4 md:px-10">
          {!DEPLOYED && <NotDeployed />}
          <div key={orderMatch ? "order" : path}>{page}</div>
          <div className="mt-14">
            <TestNotice />
          </div>
        </main>
      </div>
      <TxDock />
    </div>
  );
}
