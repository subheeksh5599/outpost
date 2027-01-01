import { gsap } from "gsap";

const COLORS = ["#2d4fd0", "#93abff", "#10131a", "#ccd5ea", "#f0c987"];

export function confetti(x: number, y: number, count = 80) {
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:70;overflow:hidden";
  document.body.appendChild(layer);
  for (let i = 0; i < count; i++) {
    const p = document.createElement("span");
    const size = 7 + Math.random() * 9;
    const round = Math.random() > 0.45;
    p.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${size}px;height:${round ? size : size * 0.45}px;border-radius:${round ? 999 : 3}px;background:${COLORS[i % COLORS.length]}`;
    layer.appendChild(p);
    const angle = Math.random() * Math.PI * 2;
    const dist = 140 + Math.random() * 280;
    gsap
      .timeline({ onComplete: () => p.remove() })
      .to(p, { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist - 140, rotation: Math.random() * 720 - 360, duration: 0.9 + Math.random() * 0.5, ease: "power3.out" })
      .to(p, { y: "+=340", opacity: 0, duration: 1.1, ease: "power1.in" }, ">-0.2");
  }
  window.setTimeout(() => layer.remove(), 3200);
}
