import { Plus } from "@phosphor-icons/react";

const steps = [
  ["Reserve the order", "Name the NOID address you will pay from. A deposit holds the order for 60 minutes."],
  ["Send the NOID", "An ordinary payment from that address, in one go, for at least the full amount."],
  ["Wait 18 blocks", "About 9 minutes. Keep the transaction ID from your wallet."],
  ["Claim", "Paste the transaction ID here. Base checks the payment itself."],
  ["Get paid", "After 15 more minutes, press Settle. The USDC and your deposit arrive together."],
] as const;

const mistakes = ["Paying before you reserve.", "Paying from another address, or straight from an exchange.", "Claiming after the 60 minutes, when someone may already have released the order."];

/** How to sell, next to the button that starts it. */
export function SellGuide({ open = false }: { open?: boolean }) {
  return (
    <details open={open} className="faq ga card" data-testid="sell-guide">
      <summary className="flex cursor-pointer items-center justify-between gap-4 p-5 text-[16px] font-medium md:px-6">
        How selling works
        <Plus className="cross h-4 w-4 shrink-0" />
      </summary>
      <div className="answer px-5 pb-5 md:px-6 md:pb-6">
        <ol className="grid gap-3.5">
          {steps.map(([t, b], i) => (
            <li key={t} className="flex gap-3.5">
              <span className="num grid h-6 w-6 shrink-0 place-items-center rounded-full bg-bg text-[13px] text-muted">{i + 1}</span>
              <div>
                <div className="text-[15px] font-medium">{t}</div>
                <p className="text-[14px] leading-[1.5] text-muted">{b}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-5 rounded-[11px] bg-rose/60 p-4 text-[14px] leading-[1.55]">
          <p className="font-medium text-bad">NOID payments cannot be undone. These lose you money:</p>
          <ul className="mt-1.5 list-disc pl-4 text-soft">
            {mistakes.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      </div>
    </details>
  );
}
