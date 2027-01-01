import { useEffect, useState } from "react";
import { List, X } from "@phosphor-icons/react";

const links = [
  ["How it works", "#how"],
  ["What Base checks", "#checks"],
  ["Who holds what", "#trust"],
  ["Questions", "#questions"],
] as const;

export const X_URL = "https://x.com/OutPost_NOID";

export function Header({ dark }: { dark: boolean }) {
  const [open, setOpen] = useState(false);
  const [away, setAway] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 6) return;
      setAway(y > last && y > 160);
      if (y > last) setOpen(false);
      last = y;
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  return (
    <header className={`fixed inset-x-0 top-0 z-50 transition-transform duration-500 ease-out focus-within:translate-y-0 ${away ? "-translate-y-full" : ""}`}>
      <div className="wrap flex items-center justify-between pt-6">
        <a href="#top" aria-label="OutPost, back to top" className={`flex items-center gap-2.5 transition-colors duration-500 ${dark ? "text-moon" : "text-ink"}`}>
          <span aria-hidden="true" className="h-[25px] w-[35px] bg-current [mask:url(/mark.webp)_center/contain_no-repeat]" />
          <span className="text-[19px] font-medium tracking-[-0.03em]">OutPost</span>
        </a>
        <div className="relative">
          <div className={`flex items-center gap-1 rounded-[14px] p-1 transition-colors duration-500 ${dark ? "bg-white/15 backdrop-blur-md" : "bg-white/65 backdrop-blur-md"}`}>
            <a href="/app" className={`btn h-10 px-4 text-[14px] ${dark ? "bg-moon text-ink hover:bg-white" : "btn-primary"}`}>
              Open the app
            </a>
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              aria-label={open ? "Close menu" : "Open menu"}
              className={`grid h-10 w-10 place-items-center rounded-[11px] transition-colors ${dark ? "text-moon hover:bg-white/10" : "text-ink hover:bg-white/70"}`}
            >
              {open ? <X className="h-[18px] w-[18px]" /> : <List className="h-[18px] w-[18px]" />}
            </button>
          </div>
          {open && (
            <nav className="drop-in absolute right-0 top-[58px] w-[260px] rounded-[18px] bg-paper p-2 text-ink shadow-[0_30px_70px_-30px_rgba(10,18,45,0.55)]" aria-label="Sections">
              {links.map(([label, href]) => (
                <a key={href} href={href} onClick={() => setOpen(false)} className="block rounded-[12px] px-4 py-3 text-[17px] tracking-[-0.02em] hover:bg-bg">
                  {label}
                </a>
              ))}
              <a href={X_URL} target="_blank" rel="noreferrer" className="block rounded-[12px] px-4 py-3 text-[17px] tracking-[-0.02em] hover:bg-bg">
                Follow on X
              </a>
            </nav>
          )}
        </div>
      </div>
    </header>
  );
}
