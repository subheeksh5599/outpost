import { useEffect, useState } from "react";
import { Magnetic, X_URL } from "./UI";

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
        className={`mx-auto flex h-16 max-w-[1220px] items-center justify-between rounded-full px-3 pl-4 transition-[background-color,box-shadow] duration-300 md:px-4 md:pl-5 ${
          scrolled ? "bg-paper/80 shadow-[0_16px_40px_-20px_rgba(50,30,140,0.35)] backdrop-blur-xl" : "bg-transparent"
        }`}
      >
        <a href="#top" className="group flex items-center gap-2.5" aria-label="OutPost home">
          <img
            src="/logo-96.webp"
            alt=""
            width={34}
            height={34}
            className="h-[34px] w-[34px] rounded-xl transition-transform duration-500 ease-[cubic-bezier(0.34,1.8,0.5,1)] group-hover:-rotate-12 group-hover:scale-110"
          />
          <span className="text-[19px] font-black tracking-[-0.02em]">OutPost</span>
        </a>
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Sections">
          {links.map(([label, href]) => (
            <a key={href} href={href} className="rounded-full px-4 py-2 text-[15px] font-bold text-soft transition-colors hover:bg-accent-soft hover:text-accent">
              {label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Magnetic href={X_URL} className="btn btn-soft hidden h-11 px-5 text-[15px] sm:inline-flex">
            Follow the build
          </Magnetic>
          <Magnetic href="/app" className="btn btn-primary h-11 px-5 text-[15px]">
            Open the app
          </Magnetic>
        </div>
      </div>
    </header>
  );
}
