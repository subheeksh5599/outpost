/** One plate of scenery, with a tighter crop on phones. */
export function Plate({ src, alt = "", className = "", eager }: { src: string; alt?: string; className?: string; eager?: boolean }) {
  return (
    <picture>
      <source media="(max-width: 767px)" srcSet={`/scene/${src}-phone.webp`} />
      <img src={`/scene/${src}.webp`} alt={alt} className={`plate ${className}`} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} />
    </picture>
  );
}
