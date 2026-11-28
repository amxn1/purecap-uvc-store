import Image from "next/image";
import type { CSSProperties } from "react";

export function ProductVisual({ src, alt = "", color = "#53634b", priority = false, className = "" }: { src?: string; alt?: string; color?: string; priority?: boolean; className?: string }) {
  return <div className={`product-visual ${className}`} style={{ "--bottle-tone": color } as CSSProperties}>
    {src ? <Image src={src} alt={alt} fill sizes="(max-width: 720px) 93vw, 52vw" priority={priority} unoptimized /> : <div className="css-bottle" aria-hidden="true"><span className="css-cap" /><span className="css-body"><span>purecap.</span></span></div>}
  </div>;
}
