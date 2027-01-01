import { useEffect, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import Lenis from "lenis";
import { Header } from "./site/Header";
import { Opening } from "./site/Opening";
import { Order } from "./site/Order";
import { Checks } from "./site/Checks";
import { Depth } from "./site/Depth";
import { Trust } from "./site/Trust";
import { Questions } from "./site/Questions";
import { Closing } from "./site/Closing";
import { useLiveCheck } from "./site/live";

gsap.registerPlugin(ScrollTrigger, useGSAP);

export default function App() {
  const live = useLiveCheck();
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const lenis = new Lenis({ anchors: true, lerp: 0.11 });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    // the header turns light while it sits over a dark scene
    const look = () => setDark([...document.querySelectorAll("[data-dark]")].some((el) => el.getBoundingClientRect().top < 48 && el.getBoundingClientRect().bottom > 48));
    window.addEventListener("scroll", look, { passive: true });
    look();
    document.fonts.ready.then(() => ScrollTrigger.refresh());
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      window.removeEventListener("scroll", look);
    };
  }, []);

  return (
    <>
      <Header dark={dark} />
      <main>
        <Opening live={live} />
        <Order />
        <Checks />
        <Depth />
        <Trust />
        <Questions />
      </main>
      <Closing />
    </>
  );
}
