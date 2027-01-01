import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { MotionPathPlugin } from "gsap/MotionPathPlugin";
import { useGSAP } from "@gsap/react";
import { Header } from "./components/Header";
import { Hero } from "./components/Hero";
import { LiveBand, Marquee } from "./components/LiveBand";
import { Market } from "./components/Market";
import { Mechanism } from "./components/Mechanism";
import { Checks } from "./components/Checks";
import { Chain } from "./components/Chain";
import { Closer, Footer, Quantum, Status, Trust } from "./components/Sections";
import { Blobs, CursorGlow } from "./components/Playful";

gsap.registerPlugin(ScrollTrigger, MotionPathPlugin, useGSAP);

export default function App() {
  return (
    <>
      <Blobs />
      <CursorGlow />
      <div className="grain" aria-hidden="true" />
      <Header />
      <main>
        <Hero />
        <Marquee />
        <LiveBand />
        <Market />
        <Mechanism />
        <Checks />
        <Chain />
        <Trust />
        <Quantum />
        <Status />
        <Closer />
      </main>
      <Footer />
    </>
  );
}
