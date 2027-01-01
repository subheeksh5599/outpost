import { useEffect, useState } from "react";
import { Magnetic } from "./Magnetic";

export const X_URL = "https://x.com/subheeksh";

const links = [
  ["Mechanism", "#mechanism"],
  ["Verification", "#verification"],
  ["Live chain", "#chain"],
  ["Trust", "#trust"],
  ["Status", "#status"],
] as const;

export function Header() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <header className="fixed inset-x-0 top-0 z-40 px-3 pt-3">
      <div
        className={`mx-auto flex h-16 max-w-[1240px] items-center justify-between rounded-2xl border px-4 transition-[background-color,border-color] duration-300 md:px-6 ${
          scrolled ? "border-line bg-bg/75 backdrop-blur-xl" : "border-transparent bg-transparent"
        }`}
      >
        <a href="#top" className="flex items-center gap-3" aria-label="OutPost home">
          <img src="/logo-96.webp" alt="" width={32} height={32} className="h-8 w-8 rounded-lg" />
          <span className="text-[17px] font-semibold tracking-[-0.02em]">OutPost</span>
        </a>
        <nav className="hidden items-center gap-8 lg:flex" aria-label="Sections">
          {links.map(([label, href]) => (
            <a key={href} href={href} className="text-[14px] text-muted transition-colors hover:text-text">
              {label}
            </a>
          ))}
        </nav>
        <Magnetic href={X_URL} className="btn btn-ghost h-10 px-4 text-[14px]">
          Follow the build
        </Magnetic>
      </div>
    </header>
  );
}
