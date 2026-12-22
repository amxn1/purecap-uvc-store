"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

type PureCapBottle3DProps = {
  color: string;
  accentColor?: string;
  isActive?: boolean;
  showToggle?: boolean;
  scale?: number;
  className?: string;
};

export function PureCapBottle3D({
  color,
  accentColor = "#7c5cff",
  isActive = true,
  showToggle = true,
  scale = 1,
  className,
}: PureCapBottle3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const colorRef = useRef(color);
  const activeRef = useRef(isActive);
  const scaleRef = useRef(scale);
  const open = useRef(true);
  const [capOpen, setCapOpen] = useState(true);
  const [ready, setReady] = useState(false);

  function toggle() {
    open.current = !open.current;
    setCapOpen(open.current);
  }

  useEffect(() => {
    activeRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  useEffect(() => {
    colorRef.current = color;
  }, [color]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let stopped = false;
    let dispose: (() => void) | undefined;
    // Paint the lightweight poster first. Keep its cap control usable even
    // when WebGL or the optional renderer chunk is unavailable.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || stopped) return;
      observer.disconnect();
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
      if (!context) return;
      void import("./bottle-scene").then(({ mountBottle }) => {
        if (stopped) return;
        dispose = mountBottle({ host, canvas, context, colorRef, activeRef, scaleRef,
          open, accentColor, showToggle, toggle, setReady });
      }).catch(() => {
        canvas.remove();
        if (!stopped) setReady(false);
      });
    });
    observer.observe(host);
    return () => {
      stopped = true;
      observer.disconnect();
      dispose?.();
    };
  }, [accentColor, showToggle]);

  return (
    <div className="pc-render" style={{ "--finish": color } as CSSProperties}>
      <div className="pc-object">
        {!ready && (
          <div className="pc-poster" data-open={capOpen} aria-hidden>
            <span className="pc-sample pc-poster-body" />
            <span className="pc-sample pc-poster-cap" />
          </div>
        )}
        <div
          ref={hostRef}
          className={className}
          title={ready ? "Drag to rotate · Click to open or close the cap" : undefined}
          style={{ width: "100%", height: "100%", cursor: ready ? "grab" : "auto", touchAction: "pan-y", position: "relative" }}
        />
      </div>
      {showToggle && (
        <button type="button" className="pc-pill pc-toggle" onClick={toggle}>
          {capOpen ? "Close Cap" : "Open Cap"}
        </button>
      )}
    </div>
  );
}
