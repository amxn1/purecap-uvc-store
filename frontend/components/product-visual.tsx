import Image from "next/image";
import type { CSSProperties } from "react";

const SLIDE_BACKDROPS: Record<string, string> = {
  "#2d4c37": "#9BB89F",
  "#48604a": "#9BB89F",
  "#39566e": "#9EB4C7",
  "#5a768a": "#9EB4C7",
  "#e2b22c": "#E8D494",
  "#9c5666": "#E3A9B4",
  "#c98595": "#E3A9B4",
};

export function ProductVisual({
  src,
  alt = "",
  color = "#2d4c37",
  backdrop,
  title,
  studioBottle = false,
  priority = false,
  className = "",
}: {
  src?: string;
  alt?: string;
  color?: string;
  backdrop?: string;
  title?: string;
  studioBottle?: boolean;
  priority?: boolean;
  className?: string;
}) {
  const tone = color.toLowerCase();
  const stageBackdrop = backdrop || SLIDE_BACKDROPS[tone] || "#9BB89F";
  const showStudio = studioBottle || !src;

  return (
    <div
      className={`product-visual ${className}`}
      style={{ "--bottle-tone": color, "--backdrop-tone": stageBackdrop } as CSSProperties}
    >
      {showStudio ? (
        <>
          {title && <span className="studio-word" aria-hidden="true">{title}</span>}
          <span className="studio-orb studio-orb-a" aria-hidden="true" />
          <span className="studio-orb studio-orb-b" aria-hidden="true" />
          <span className="studio-floor" aria-hidden="true" />
          <div className="css-bottle" aria-hidden="true">
            <span className="css-cap" />
            <span className="css-collar" />
            <span className="css-body"><span>PureCap</span></span>
          </div>
        </>
      ) : (
        <Image src={src!} alt={alt} fill sizes="(max-width: 720px) 93vw, 52vw" priority={priority} unoptimized />
      )}
    </div>
  );
}
