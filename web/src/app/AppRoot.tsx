import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChartLineUp, CubeFocus, ListChecks, ShieldCheck } from "@phosphor-icons/react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import { formatEther } from "viem";
import { CHAIN_ID, DEPLOYED, ETH_FAUCET, USDC_FAUCET, addrUrl } from "./config";
import { connectWallet, disconnectWallet, restoreWallet, switchChain, useTxLog, useWallet, type TxEntry } from "./chain";
import { useBalances, useSelling } from "./hooks";
import { fmt6, short } from "./noid";
import { Link, usePath } from "./router";
import { Notice, TxLink } from "./ui";
import { TradePage } from "./pages/Trade";
import { MinePage } from "./pages/Mine";
import { CheckPage } from "./pages/CheckPage";
import { WalletChooser } from "./WalletChooser";
import { OrderPage } from "./pages/OrderPage";
import { RelayPage } from "./pages/Relay";

gsap.registerPlugin(useGSAP);

const nav = [
  ["Trade", "/app", ChartLineUp],
  ["My orders", "/app/mine", ListChecks],
  ["Check a payment", "/app/check", ShieldCheck],
  ["Block sync", "/app/relay", CubeFocus],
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
      <button type="button" onClick={() => connectWallet()} disabled={w.connecting} className="btn btn-primary h-10 px-4 text-[14px]" data-testid="connect">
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
        className={`btn h-10 gap-2.5 px-4 text-[14px] ${wrong ? "bg-rose text-[#8a2457]" : "btn-soft"}`}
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
    <div className="fixed bottom-20 right-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-3 md:bottom-5 md:left-[260px] md:right-auto md:items-start" data-testid="txdock">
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
  const selling = useSelling();
  return (
    <p className="mb-5 text-[14px] leading-[1.5] text-soft" role="note" data-testid="test-notice">
      Test version: USDC here is free test money, but NOID is real.{" "}
      <strong className="font-medium text-ink">{selling?.open ? "Only send NOID you are happy to swap for test USDC." : "Selling is paused, so do not send NOID to fill an order."}</strong>
    </p>
  );
}

function WalletError() {
  const { error } = useWallet();
  return error ? (
    <div className="mb-5" role="alert">
      <Notice tone="bad">Your wallet said: {error}</Notice>
    </div>
  ) : null;
}

const Logo = () => (
  <a href="/" className="flex items-center gap-2.5" aria-label="OutPost home">
    <span aria-hidden="true" className="h-[22px] w-[31px] bg-current [mask:url(/mark.webp)_center/contain_no-repeat]" />
    <span className="text-[18px] font-medium tracking-[-0.03em]">OutPost</span>
  </a>
);

export default function AppRoot() {
  const path = usePath();
  useEffect(() => {
    restoreWallet();
  }, []);
  const orderMatch = path.match(/^\/app\/order\/(\d+)\/?$/);
  let page;
  let title = "Trade";
  if (orderMatch) {
    page = <OrderPage id={BigInt(orderMatch[1])} />;
    title = `Order ${orderMatch[1]}`;
  } else if (path.startsWith("/app/mine")) {
    page = <MinePage />;
    title = "My orders";
  } else if (path.startsWith("/app/check")) {
    page = <CheckPage />;
    title = "Check a payment";
  } else if (path.startsWith("/app/relay")) {
    page = <RelayPage />;
    title = "Block sync";
  } else page = <TradePage />;
  const home = title === "Trade" || !!orderMatch;

  const active = (href: string) => (href === "/app" ? home : path.startsWith(href));

  return (
    <div className="min-h-[100svh] md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-[100svh] flex-col border-r border-line bg-rail p-3 md:flex">
        <div className="flex h-[48px] items-center px-2.5">
          <Logo />
        </div>
        <nav className="mt-4 grid gap-1" aria-label="App">
          {nav.map(([label, href, Icon]) => (
            <Link
              key={href}
              to={href}
              aria-current={active(href) ? "page" : undefined}
              className={`flex h-10 items-center gap-3 rounded-[10px] px-2.5 text-[15px] transition-colors ${active(href) ? "bg-white/75 font-medium" : "text-soft hover:bg-white/40 hover:text-ink"}`}
            >
              <Icon className="h-[19px] w-[19px]" weight={active(href) ? "fill" : "regular"} /> {label}
            </Link>
          ))}
        </nav>
        <a href="/" className="mt-auto flex h-10 items-center gap-3 rounded-[10px] px-2.5 text-[15px] text-soft hover:bg-white/40 hover:text-ink">
          <ArrowLeft className="h-[18px] w-[18px]" /> Back to site
        </a>
        <p className="px-2.5 pb-2 pt-1 text-[13px] text-muted">Base Sepolia, test USDC</p>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-40 border-b border-line bg-bg">
          <div className="flex h-[64px] items-center justify-between gap-3 px-4 md:px-7">
            <span className="md:hidden">
              <Logo />
            </span>
            <h1 className="text-[17px] font-medium tracking-[-0.02em] max-md:sr-only">{title}</h1>
            <WalletButton />
          </div>
        </header>
        <main className="mx-auto max-w-[1320px] px-4 pb-32 pt-5 md:px-7">
          <TestNotice />
          {!DEPLOYED && <NotDeployed />}
          <WalletError />
          <div key={orderMatch ? path : title}>{page}</div>
        </main>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="App">
        {nav.map(([label, href, Icon]) => (
          <Link key={href} to={href} aria-current={active(href) ? "page" : undefined} className={`grid justify-items-center gap-1 py-2.5 text-[12px] ${active(href) ? "text-accent" : "text-muted"}`}>
            <Icon className="h-[21px] w-[21px]" weight={active(href) ? "fill" : "regular"} />
            {label === "Check a payment" ? "Check" : label}
          </Link>
        ))}
      </nav>
      <TxDock />
      <WalletChooser />
    </div>
  );
}
