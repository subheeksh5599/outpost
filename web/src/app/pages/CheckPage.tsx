import { PaymentCheck } from "../PaymentCheck";
import { useStoreTip } from "../hooks";
import { useEntrance } from "../ui";

export function CheckPage() {
  const { data: tip } = useStoreTip();
  const ref = useEntrance();
  return (
    <div ref={ref} className="mx-auto max-w-[720px]">
      <section className="ga card p-5 md:p-7">
        <h2 className="text-[22px] font-medium tracking-[-0.03em]">Would Base accept this payment?</h2>
        <p className="mt-2 max-w-[56ch] text-[16px] leading-[1.55] text-soft">Paste any Parano1d transaction. The contract on Base checks its receipt and tells you, without a wallet.</p>
        <div className="mt-6">
          <PaymentCheck tip={tip} />
        </div>
      </section>
    </div>
  );
}
