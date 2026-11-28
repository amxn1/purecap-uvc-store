"use client";

import { useEffect, useRef } from "react";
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
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0.35, 7.6);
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

    // Root assembly
    const bottleRoot = new THREE.Group();
    bottleRoot.position.y = -0.35;
    scene.add(bottleRoot);

    // Shared matte powder-coat material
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

    // 1. Bottle Body (LatheGeometry matching PureCap One silhouette)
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

    // 2. Stainless Steel Neck & Threads (revealed when cap opens)
    const neckGeo = new THREE.CylinderGeometry(0.51, 0.54, 0.34, 48, 1, true);
    const neckMesh = new THREE.Mesh(neckGeo, steelMat);
    neckMesh.position.y = 1.25;
    bottleRoot.add(neckMesh);

    const lipGeo = new THREE.TorusGeometry(0.51, 0.025, 16, 48);
    const lipMesh = new THREE.Mesh(lipGeo, steelMat);
    lipMesh.rotation.x = Math.PI / 2;
    lipMesh.position.y = 1.42;
    bottleRoot.add(lipMesh);

    // Screw threads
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

    // Inner dark water cavity
    const innerGeo = new THREE.CylinderGeometry(0.49, 0.49, 0.32, 32);
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0x0e1d18,
      roughness: 0.2,
      metalness: 0.4,
    });
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    innerMesh.position.y = 1.25;
    bottleRoot.add(innerMesh);

    // 3. UV-C Cap Group (unscrews, lifts, and tilts to reveal UV-C emitter)
    const capGroup = new THREE.Group();
    const capSeatedY = 1.41;
    capGroup.position.set(0, capSeatedY, 0);
    bottleRoot.add(capGroup);

    // Outer cap shell
    const capOuterGeo = new THREE.CylinderGeometry(0.585, 0.59, 0.52, 56);
    const capOuter = new THREE.Mesh(capOuterGeo, capMat);
    capGroup.add(capOuter);

    // Top bevel
    const capTopRimGeo = new THREE.TorusGeometry(0.555, 0.03, 16, 56);
    const capTopRim = new THREE.Mesh(capTopRimGeo, capMat);
    capTopRim.rotation.x = Math.PI / 2;
    capTopRim.position.y = 0.255;
    capGroup.add(capTopRim);

    // Flush circular button on top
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

    // Top status LED dot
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

    // Underside of the cap (specialty UV-C emitter & quartz window!)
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

    // UV-C glow light underneath cap
    const uvcLight = new THREE.PointLight(0x8b5cf6, 0, 3.2);
    uvcLight.position.set(0, -0.45, 0);
    capGroup.add(uvcLight);

    // Pointer parallax tilt
    let targetTiltX = 0;
    let targetTiltY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      targetTiltY = nx * 0.22;
      targetTiltX = ny * 0.1;
    };
    const onPointerLeave = () => {
      targetTiltX = 0;
      targetTiltY = 0;
    };
    const onClick = () => {
      manualOpenRef.current = manualOpenRef.current === null ? true : !manualOpenRef.current;
    };

    host.addEventListener("pointermove", onPointerMove);
    host.addEventListener("pointerleave", onPointerLeave);
    host.addEventListener("click", onClick);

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

      // 8.5s showcase loop: closed -> unscrew & lift -> tilt to show UV-C cap -> close -> LED pulse
      const cycle = elapsed % 8.5;
      let lift = 0;
      let spin = 0;
      let capTilt = 0;
      let uvcPower = 0.4;
      let ledPulse = 1.0;

      if (manualOpenRef.current === true) {
        lift = 1;
        spin = Math.PI * 2;
        capTilt = 1.05;
        uvcPower = 2.6 + Math.sin(elapsed * 5) * 0.5;
      } else if (manualOpenRef.current === false) {
        lift = 0;
        spin = 0;
        capTilt = 0;
        uvcPower = 0.2;
        ledPulse = 1.4 + Math.sin(elapsed * 4) * 0.8;
      } else {
        if (cycle < 1.2) {
          // Seated & idle
          lift = 0;
          capTilt = 0;
          ledPulse = 1.1 + Math.sin(elapsed * 3.5) * 0.5;
        } else if (cycle < 2.8) {
          // Unscrewing & lifting
          const p = smooth((cycle - 1.2) / 1.6);
          lift = p;
          spin = p * Math.PI * 2;
          capTilt = p * 0.25;
          uvcPower = 0.5 + p * 1.8;
        } else if (cycle < 5.6) {
          // Hovering & tilting forward to showcase underside UV-C emitter
          const p = smooth(Math.min(1, (cycle - 2.8) / 0.8));
          const back = cycle > 4.8 ? smooth((cycle - 4.8) / 0.8) : 0;
          lift = 1;
          spin = Math.PI * 2;
          capTilt = 0.25 + (p - back) * 0.85;
          uvcPower = 2.4 + Math.sin(elapsed * 6) * 0.5;
        } else if (cycle < 7.1) {
          // Lowering & screwing closed
          const p = smooth((cycle - 5.6) / 1.5);
          lift = 1 - p;
          spin = (1 - p) * Math.PI * 2;
          capTilt = (1 - p) * 0.25;
          uvcPower = (1 - p) * 1.8 + 0.3;
        } else {
          // Seated cycle confirmation pulse
          lift = 0;
          capTilt = 0;
          uvcPower = 0.3;
          ledPulse = 2.2 + Math.sin((cycle - 7.1) * 10) * 1.2;
        }
      }

      // Apply bottle gentle idle float & pointer tilt
      bottleRoot.position.y = -0.35 + Math.sin(elapsed * 1.6) * 0.05;
      bottleRoot.rotation.y += (Math.sin(elapsed * 0.6) * 0.24 + targetTiltY - bottleRoot.rotation.y) * 0.06;
      bottleRoot.rotation.x += (targetTiltX - bottleRoot.rotation.x) * 0.06;

      // Apply cap open/tilt animation
      capGroup.position.y = capSeatedY + lift * 1.05;
      capGroup.position.z = capTilt * 0.22;
      capGroup.rotation.y = spin;
      capGroup.rotation.x = capTilt;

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
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerleave", onPointerLeave);
      host.removeEventListener("click", onClick);
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={hostRef}
      className={className}
      title="Click to toggle cap open / close"
      style={{
        width: "100%",
        height: "100%",
        cursor: "pointer",
        position: "relative",
      }}
    />
  );
}

