import { Plus } from "@phosphor-icons/react";

const qa = [
  ["Can I use it today?", "As a test. The contracts are live on Base Sepolia, where USDC is free test money. You can open orders, reserve them, take refunds and check real NOID payments. Please do not send real NOID to fill an order yet."],
  ["What has been proven so far?", "The contract has verified a real Parano1d mainnet payment, and this page asks it to do that again on every visit. A full order has settled on a copy of the network, not yet on the live one."],
  ["How could it be attacked?", "Someone with most of Parano1d's mining power could fake a final payment by mining 18 blocks in private. That costs them the rewards of every block they hide. A buyer with a larger order can ask for more depth."],
  ["Is it quantum-safe?", "The Parano1d side and the check on Base are: both rely on hashing alone. Base accounts and USDC are not, and OutPost cannot change that."],
  ["Is there a token, a fee or an admin key?", "None of them. The contracts have no owner and cannot be paused or upgraded. You pay only network gas."],
  ["Can the USDC be frozen?", "Not by us. Circle, which issues USDC, can freeze any address on Base, including this contract."],
] as const;

export function Questions() {
  return (
    <section id="questions" className="bg-paper py-24 md:py-36">
      <div className="wrap grid gap-12 md:grid-cols-[1fr_1.5fr]">
        <h2 className="display max-w-[8ch] self-start md:sticky md:top-32">Fair questions.</h2>
        <div>
          {qa.map(([q, a], i) => (
            <details key={q} name="faq" open={i === 0} className="faq border-b border-line-strong">
              <summary className="flex cursor-pointer items-center justify-between gap-6 py-6 text-[21px] font-medium tracking-[-0.025em] hover:text-accent">
                {q}
                <Plus className="cross h-[18px] w-[18px] shrink-0" />
              </summary>
              <p className="answer max-w-[58ch] pb-7 text-[17px] leading-[1.6] text-soft">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
