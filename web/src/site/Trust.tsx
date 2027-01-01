const control = [
  ["The buyer", "Take the USDC back after the deadline.", "Pull it out from under a live reservation or claim."],
  ["The seller", "Reserve, pay, claim and settle.", "Get paid without a receipt that passes every check."],
  ["Whoever posts headers", "Add Parano1d headers to Base.", "Add one that breaks the chain's rules, or block others from posting."],
  ["Us", "Run this website.", "Move, freeze or redirect funds. Pause or change the contracts."],
] as const;

export function Trust() {
  return (
    <section id="trust" className="bg-bg py-24 md:py-36">
      <div className="wrap">
        <h2 className="display max-w-[15ch]">Nobody holds the money. Not even us.</h2>
        <div className="mt-14 md:mt-20">
          <div className="hidden grid-cols-[1fr_1.2fr_1.4fr] gap-10 pb-4 text-[15px] text-muted md:grid">
            <span />
            <span>Can</span>
            <span>Cannot</span>
          </div>
          {control.map(([who, can, cannot]) => (
            <div key={who} className="group grid gap-3 border-t border-line-strong py-7 md:grid-cols-[1fr_1.2fr_1.4fr] md:gap-10 md:py-9">
              <h3 className="text-[24px] font-medium tracking-[-0.03em] transition-transform duration-500 ease-out group-hover:translate-x-2">{who}</h3>
              <p className="text-[17px] leading-[1.5] text-soft">
                <span className="mr-2 text-muted md:hidden">Can</span>
                {can}
              </p>
              <p className="text-[17px] leading-[1.5]">
                <span className="mr-2 text-muted md:hidden">Cannot</span>
                {cannot}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
