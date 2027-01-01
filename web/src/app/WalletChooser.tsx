import { useEffect, useRef } from "react";
import { X } from "@phosphor-icons/react";
import { closeChooser, connectWallet, useWallet } from "./chain";

/** Pick between installed wallets, or learn which one to install. */
export function WalletChooser() {
  const w = useWallet();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (w.choosing && !d.open) d.showModal();
    if (!w.choosing && d.open) d.close();
  }, [w.choosing]);
  return (
    <dialog
      ref={ref}
      onClose={closeChooser}
      onClick={(e) => e.target === e.currentTarget && closeChooser()}
      aria-labelledby="chooser-title"
      className="m-auto w-[min(380px,calc(100vw-32px))] rounded-[18px] bg-paper p-0 text-ink backdrop:bg-night/45"
      data-testid="wallet-chooser"
    >
      <div className="p-5">
        <div className="flex items-center justify-between">
          <h2 id="chooser-title" className="text-[18px] font-medium tracking-[-0.02em]">
            {w.options.length ? "Choose a wallet" : "You need a wallet"}
          </h2>
          <button type="button" onClick={closeChooser} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-[10px] hover:bg-bg">
            <X className="h-4 w-4" />
          </button>
        </div>
        {w.options.length ? (
          <ul className="mt-3 grid gap-1">
            {w.options.map((o) => (
              <li key={o.id}>
                <button type="button" onClick={() => connectWallet(o)} className="flex w-full items-center gap-3 rounded-[12px] p-3 text-left text-[16px] hover:bg-bg">
                  <img src={o.icon} alt="" className="h-8 w-8 rounded-[8px]" />
                  {o.name}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <>
            <p className="mt-2 text-[15px] leading-[1.55] text-soft">OutPost runs on Base, so it needs a browser wallet such as MetaMask. Your NOID stays in your own NOID wallet, which never connects here.</p>
            <a href="https://metamask.io/download" target="_blank" rel="noreferrer" className="btn btn-primary mt-5 w-full">
              Get MetaMask
            </a>
            <p className="mt-3 text-[14px] text-muted">Installed it just now? Reload this page.</p>
          </>
        )}
      </div>
    </dialog>
  );
}
