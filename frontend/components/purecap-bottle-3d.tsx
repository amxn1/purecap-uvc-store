"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

type PureCapBottle3DProps = {
  color: string;
  accentColor?: string;
  isActive?: boolean;
  className?: string;
};

export function PureCapBottle3D({
  color,
  accentColor = "#7c5cff",
  isActive = true,
  className,
}: PureCapBottle3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const bodyMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const capMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const activeRef = useRef(isActive);
  const manualOpenRef = useRef<boolean | null>(null);
  const [capState, setCapState] = useState<"auto" | "open" | "closed">("auto");

  useEffect(() => {
    activeRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    if (bodyMatRef.current) bodyMatRef.current.color.set(color);
    if (capMatRef.current) capMatRef.current.color.set(color);
  }, [color]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0.25, 9.6);
    camera.lookAt(0, 0.15, 0);

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    host.appendChild(renderer.domElement);

    const syncSize = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(host);

    // Studio Lighting
    const hemi = new THREE.HemisphereLight(0xfffdf5, 0x2a382e, 1.35);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff7e6, 2.2);
    keyLight.position.set(4.5, 6.5, 5.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 1.45);
    rimLight.position.set(-5.0, 3.0, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, 0.75);
    fillLight.position.set(0, -3.5, 4.0);
    scene.add(fillLight);

    // Root assembly centered so full bottle + lifted cap stay inside frustum
    const bottleRoot = new THREE.Group();
    bottleRoot.position.y = -0.2;
    scene.add(bottleRoot);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      roughness: 0.44,
      metalness: 0.22,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      roughness: 0.4,
      metalness: 0.24,
    });
    bodyMatRef.current = bodyMat;
    capMatRef.current = capMat;

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xd9e0e3,
      roughness: 0.24,
      metalness: 0.86,
    });

    const gasketMat = new THREE.MeshStandardMaterial({
      color: 0x263029,
      roughness: 0.65,
      metalness: 0.05,
    });

    // 1. Bottle Body
    const points: THREE.Vector2[] = [
      new THREE.Vector2(0.0, -1.75),
      new THREE.Vector2(0.76, -1.75),
      new THREE.Vector2(0.84, -1.68),
      new THREE.Vector2(0.86, -1.52),
      new THREE.Vector2(0.86, 0.42),
      new THREE.Vector2(0.84, 0.64),
      new THREE.Vector2(0.74, 0.84),
      new THREE.Vector2(0.62, 0.99),
      new THREE.Vector2(0.56, 1.08),
      new THREE.Vector2(0.56, 1.12),
      new THREE.Vector2(0.0, 1.12),
    ];
    const bodyGeo = new THREE.LatheGeometry(points, 64);
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bottleRoot.add(bodyMesh);

    // 2. Stainless Steel Neck & Threads
    const neckGeo = new THREE.CylinderGeometry(0.51, 0.54, 0.34, 48, 1, true);
    const neckMesh = new THREE.Mesh(neckGeo, steelMat);
    neckMesh.position.y = 1.25;
    bottleRoot.add(neckMesh);

    const lipGeo = new THREE.TorusGeometry(0.51, 0.025, 16, 48);
    const lipMesh = new THREE.Mesh(lipGeo, steelMat);
    lipMesh.rotation.x = Math.PI / 2;
    lipMesh.position.y = 1.42;
    bottleRoot.add(lipMesh);

    for (let i = 0; i < 2; i++) {
      const threadGeo = new THREE.TorusGeometry(0.535, 0.014, 12, 48);
      const thread = new THREE.Mesh(threadGeo, steelMat);
      thread.rotation.x = Math.PI / 2;
      thread.rotation.y = 0.06;
      thread.position.y = 1.22 + i * 0.1;
      bottleRoot.add(thread);
    }

    // Removable food-grade silicone gasket
    const gasketGeo = new THREE.TorusGeometry(0.555, 0.032, 16, 48);
    const gasketMesh = new THREE.Mesh(gasketGeo, gasketMat);
    gasketMesh.rotation.x = Math.PI / 2;
    gasketMesh.position.y = 1.12;
    bottleRoot.add(gasketMesh);

    // Inner cavity
    const innerGeo = new THREE.CylinderGeometry(0.49, 0.49, 0.32, 32);
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0x0e1d18,
      roughness: 0.2,
      metalness: 0.4,
    });
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    innerMesh.position.y = 1.25;
    bottleRoot.add(innerMesh);

    // 3. UV-C Cap Group
    const capGroup = new THREE.Group();
    const capSeatedY = 1.41;
    capGroup.position.set(0, capSeatedY, 0);
    bottleRoot.add(capGroup);

    const capOuterGeo = new THREE.CylinderGeometry(0.585, 0.59, 0.52, 56);
    const capOuter = new THREE.Mesh(capOuterGeo, capMat);
    capGroup.add(capOuter);

    const capTopRimGeo = new THREE.TorusGeometry(0.555, 0.03, 16, 56);
    const capTopRim = new THREE.Mesh(capTopRimGeo, capMat);
    capTopRim.rotation.x = Math.PI / 2;
    capTopRim.position.y = 0.255;
    capGroup.add(capTopRim);

    const btnGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.025, 36);
    const btnMesh = new THREE.Mesh(btnGeo, capMat);
    btnMesh.position.y = 0.27;
    capGroup.add(btnMesh);

    const btnRingGeo = new THREE.TorusGeometry(0.165, 0.008, 12, 36);
    const btnRingMat = new THREE.MeshStandardMaterial({ color: 0x16241b, roughness: 0.5 });
    const btnRing = new THREE.Mesh(btnRingGeo, btnRingMat);
    btnRing.rotation.x = Math.PI / 2;
    btnRing.position.y = 0.275;
    capGroup.add(btnRing);

    const topLedGeo = new THREE.SphereGeometry(0.024, 16, 16);
    const topLedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0x9fffe0),
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });
    const topLed = new THREE.Mesh(topLedGeo, topLedMat);
    topLed.position.set(0, 0.275, 0.28);
    capGroup.add(topLed);

    // Underside UV-C quartz window & LED ring
    const underHousingGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.04, 48);
    const underHousing = new THREE.Mesh(underHousingGeo, steelMat);
    underHousing.position.y = -0.245;
    capGroup.add(underHousing);

    const quartzGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.025, 40);
    const quartzMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      emissive: new THREE.Color(accentColor),
      emissiveIntensity: 0.55,
      roughness: 0.1,
      metalness: 0.1,
      transmission: 0.45,
      transparent: true,
      opacity: 0.9,
    });
    const quartzMesh = new THREE.Mesh(quartzGeo, quartzMat);
    quartzMesh.position.y = -0.265;
    capGroup.add(quartzMesh);

    const uvcRingGeo = new THREE.TorusGeometry(0.24, 0.022, 16, 48);
    const uvcRingMat = new THREE.MeshStandardMaterial({
      color: 0xc4b5fd,
      emissive: new THREE.Color(0x7c3aed),
      emissiveIntensity: 2.2,
      roughness: 0.15,
    });
    const uvcRing = new THREE.Mesh(uvcRingGeo, uvcRingMat);
    uvcRing.rotation.x = Math.PI / 2;
    uvcRing.position.y = -0.27;
    capGroup.add(uvcRing);

    const uvcLight = new THREE.PointLight(0x8b5cf6, 0, 3.4);
    uvcLight.position.set(0, -0.45, 0);
    capGroup.add(uvcLight);

    // Interactive 360° multi-axis drag rotation + click-to-toggle cap
    let isDragging = false;
    let dragDistance = 0;
    let lastX = 0;
    let lastY = 0;
    let targetRotY = 0.2;
    let targetRotX = 0.08;
    let curRotY = 0.2;
    let curRotX = 0.08;
    let userRotated = false;
    let curLift = 0;
    let curSpin = 0;
    let curCapTilt = 0;

    const onPointerDown = (e: PointerEvent) => {
      // Stop propagation so dragging the 3D bottle doesn't trigger slide swipe
      e.stopPropagation();
      isDragging = true;
      dragDistance = 0;
      lastX = e.clientX;
      lastY = e.clientY;
      host.style.cursor = "grabbing";
      host.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      e.stopPropagation();
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      dragDistance += Math.hypot(dx, dy);
      lastX = e.clientX;
      lastY = e.clientY;
      if (dragDistance > 3) userRotated = true;
      targetRotY += dx * 0.011;
      targetRotX = Math.max(-1.25, Math.min(1.25, targetRotX + dy * 0.009));
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      e.stopPropagation();
      isDragging = false;
      host.style.cursor = "grab";
      try {
        host.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if not captured
      }
      if (dragDistance < 6) {
        const nextOpen = manualOpenRef.current === null ? true : !manualOpenRef.current;
        manualOpenRef.current = nextOpen;
        setCapState(nextOpen ? "open" : "closed");
      }
    };

    host.addEventListener("pointerdown", onPointerDown);
    host.addEventListener("pointermove", onPointerMove);
    host.addEventListener("pointerup", onPointerUp);
    host.addEventListener("pointercancel", onPointerUp);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const smooth = (x: number) => {
      const c = Math.max(0, Math.min(1, x));
      return c * c * (3 - 2 * c);
    };

    let raf = 0;
    const startTime = performance.now();

    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      if (!activeRef.current) return;

      const elapsed = (now - startTime) / 1000;

      if (reducedMotion) {
        capGroup.position.y = capSeatedY + 0.95;
        capGroup.rotation.set(0.95, 0, 0);
        uvcLight.intensity = 2.0;
        renderer.render(scene, camera);
        return;
      }

      const cycle = elapsed % 8.5;
      let targetLift = 0;
      let targetSpin = 0;
      let targetCapTilt = 0;
      let uvcPower = 0.4;
      let ledPulse = 1.0;

      if (manualOpenRef.current === true) {
        targetLift = 1;
        targetSpin = Math.PI * 2;
        targetCapTilt = 1.05;
        uvcPower = 2.6 + Math.sin(elapsed * 5) * 0.5;
      } else if (manualOpenRef.current === false) {
        targetLift = 0;
        targetSpin = 0;
        targetCapTilt = 0;
        uvcPower = 0.2;
        ledPulse = 1.4 + Math.sin(elapsed * 4) * 0.8;
      } else {
        if (cycle < 1.2) {
          targetLift = 0;
          targetCapTilt = 0;
          ledPulse = 1.1 + Math.sin(elapsed * 3.5) * 0.5;
        } else if (cycle < 2.8) {
          const p = smooth((cycle - 1.2) / 1.6);
          targetLift = p;
          targetSpin = p * Math.PI * 2;
          targetCapTilt = p * 0.25;
          uvcPower = 0.5 + p * 1.8;
        } else if (cycle < 5.6) {
          const p = smooth(Math.min(1, (cycle - 2.8) / 0.8));
          const back = cycle > 4.8 ? smooth((cycle - 4.8) / 0.8) : 0;
          targetLift = 1;
          targetSpin = Math.PI * 2;
          targetCapTilt = 0.25 + (p - back) * 0.85;
          uvcPower = 2.4 + Math.sin(elapsed * 6) * 0.5;
        } else if (cycle < 7.1) {
          const p = smooth((cycle - 5.6) / 1.5);
          targetLift = 1 - p;
          targetSpin = (1 - p) * Math.PI * 2;
          targetCapTilt = (1 - p) * 0.25;
          uvcPower = (1 - p) * 1.8 + 0.3;
        } else {
          targetLift = 0;
          targetCapTilt = 0;
          uvcPower = 0.3;
          ledPulse = 2.2 + Math.sin((cycle - 7.1) * 10) * 1.2;
        }
      }

      if (!userRotated) {
        targetRotY = Math.sin(elapsed * 0.55) * 0.28;
        targetRotX = 0.08 + Math.sin(elapsed * 0.4) * 0.05;
      }

      curRotY += (targetRotY - curRotY) * 0.12;
      curRotX += (targetRotX - curRotX) * 0.12;
      curLift += (targetLift - curLift) * 0.14;
      curSpin += (targetSpin - curSpin) * 0.14;
      curCapTilt += (targetCapTilt - curCapTilt) * 0.14;

      bottleRoot.position.y = -0.2 + Math.sin(elapsed * 1.5) * 0.04;
      bottleRoot.rotation.y = curRotY;
      bottleRoot.rotation.x = curRotX;

      capGroup.position.y = capSeatedY + curLift * 1.05;
      capGroup.position.z = curCapTilt * 0.22;
      capGroup.rotation.y = curSpin;
      capGroup.rotation.x = curCapTilt;

      uvcLight.intensity = uvcPower;
      uvcRingMat.emissiveIntensity = 1.2 + uvcPower * 0.6;
      quartzMat.emissiveIntensity = 0.35 + uvcPower * 0.25;
      topLedMat.emissiveIntensity = ledPulse;

      renderer.render(scene, camera);
    };

    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      host.removeEventListener("pointerdown", onPointerDown);
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerup", onPointerUp);
      host.removeEventListener("pointercancel", onPointerUp);
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <div
        ref={hostRef}
        className={className}
        title="Drag to rotate 360° · Click to open/close UV-C cap"
        style={{
          width: "100%",
          height: "100%",
          cursor: "grab",
          touchAction: "none",
          position: "relative",
        }}
      />
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          const nextOpen = manualOpenRef.current === null ? true : !manualOpenRef.current;
          manualOpenRef.current = nextOpen;
          setCapState(nextOpen ? "open" : "closed");
        }}
        style={{
          position: "absolute",
          left: "50%",
          bottom: "calc(8 * var(--u))",
          transform: "translateX(-50%)",
          padding: "calc(7 * var(--u)) calc(14 * var(--u))",
          borderRadius: "999px",
          background: "rgba(255, 255, 255, 0.16)",
          border: "1px solid rgba(255, 255, 255, 0.36)",
          backdropFilter: "blur(8px)",
          color: "#ffffff",
          fontSize: "max(11px, calc(13 * var(--u)))",
          fontWeight: 500,
          letterSpacing: "0.04em",
          whiteSpace: "nowrap",
          cursor: "pointer",
          pointerEvents: "auto",
          textShadow: "0 1px 4px rgba(0, 0, 0, 0.2)",
        }}
      >
        {capState === "open" ? "Close Cap" : "Drag 360° · Open UV-C Cap"}
      </button>
    </div>
  );
}
