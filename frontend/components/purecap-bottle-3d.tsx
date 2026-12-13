"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

type PureCapBottle3DProps = {
  color: string;
  accentColor?: string;
  isActive?: boolean;
  showToggle?: boolean;
  scale?: number;
  className?: string;
};

function createPowderCoatBump(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let i = 0; i < data.length; i += 4) {
      const v = 115 + Math.floor(Math.random() * 26);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 5);
  return tex;
}

function createBrushedSteelTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#c8cfd4";
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const alpha = 0.06 + Math.random() * 0.1;
      const shade = Math.random() > 0.5 ? 255 : 140;
      ctx.fillStyle = `rgba(${shade},${shade},${shade},${alpha})`;
      ctx.fillRect(0, y, size, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  return tex;
}

function createBottleLabelTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255, 253, 245, 0.72)";
    ctx.font = "700 44px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("purecap.", w / 2, h / 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

export function PureCapBottle3D({
  color,
  accentColor = "#7c5cff",
  isActive = true,
  showToggle = true,
  scale = 1,
  className,
}: PureCapBottle3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const targetColorRef = useRef(new THREE.Color(color));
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
    targetColorRef.current.set(color);
  }, [color]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(showToggle ? 23 : 34, 1, 0.1, 100);
    camera.position.set(0, 0.2, showToggle ? 16.8 : 11.2);
    camera.lookAt(0, 0.2, 0);

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
    if (!context) return;
    const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
    const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    let visible = true;
    visibility.observe(host);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = showToggle ? 0.64 : 1.05;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    host.appendChild(renderer.domElement);

    // Studio softbox environment reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const environment = pmrem.fromScene(room, 0.04);
    const envTex = environment.texture;
    room.dispose();
    scene.environment = envTex;
    if (showToggle) scene.environmentIntensity = 0.48;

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
    const hemi = new THREE.HemisphereLight(0xfffdf5, 0x263229, 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff8eb, 1.85);
    keyLight.position.set(showToggle ? -4.5 : 4.5, 6.5, 5.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 1.35);
    rimLight.position.set(-5.0, 3.0, -4.0);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, showToggle ? 0.12 : 0.55);
    fillLight.position.set(0, -3.5, 4.0);
    scene.add(fillLight);

    // Root assembly
    const bottleRoot = new THREE.Group();
    bottleRoot.position.y = -0.2;
    scene.add(bottleRoot);

    const powderBump = createPowderCoatBump();
    const brushedTex = createBrushedSteelTexture();
    const labelTex = createBottleLabelTexture();

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(color),
      roughness: 0.54,
      metalness: 0.16,
      clearcoat: 0.14,
      clearcoatRoughness: 0.52,
      bumpMap: powderBump,
      bumpScale: 0.008,
      envMapIntensity: 0.85,
    });
    const capMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(color),
      roughness: 0.48,
      metalness: 0.18,
      clearcoat: 0.18,
      clearcoatRoughness: 0.45,
      bumpMap: powderBump,
      bumpScale: 0.006,
      envMapIntensity: 0.9,
    });
    const steelMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e7ea,
      roughness: 0.22,
      metalness: 0.94,
      roughnessMap: brushedTex,
      clearcoat: 0.25,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.45,
    });

    const gasketMat = new THREE.MeshPhysicalMaterial({
      color: 0x222b25,
      roughness: 0.72,
      metalness: 0.04,
      sheen: 0.35,
      sheenRoughness: 0.6,
    });

    // 1. Bottle Body (LatheGeometry with realistic rounded base & tapered shoulder)
    const points: THREE.Vector2[] = [
      new THREE.Vector2(0.0, -1.75),
      new THREE.Vector2(0.72, -1.75),
      new THREE.Vector2(0.81, -1.71),
      new THREE.Vector2(0.855, -1.61),
      new THREE.Vector2(0.86, -1.48),
      new THREE.Vector2(0.86, 0.38),
      new THREE.Vector2(0.85, 0.56),
      new THREE.Vector2(0.79, 0.74),
      new THREE.Vector2(0.69, 0.9),
      new THREE.Vector2(0.6, 1.02),
      new THREE.Vector2(0.56, 1.09),
      new THREE.Vector2(0.56, 1.12),
      new THREE.Vector2(0.0, 1.12),
    ];
    const bodyGeo = new THREE.LatheGeometry(points, 80);
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bottleRoot.add(bodyMesh);

    // Subtle printed wordmark decal on the lower front of the bottle
    const decalGeo = new THREE.CylinderGeometry(0.863, 0.863, 0.42, 48, 1, true, -0.45, 0.9);
    const decalMat = new THREE.MeshBasicMaterial({
      map: labelTex,
      transparent: true,
      depthWrite: false,
    });
    const decalMesh = new THREE.Mesh(decalGeo, decalMat);
    decalMesh.position.y = -1.12;
    decalMesh.visible = !showToggle;
    bottleRoot.add(decalMesh);

    // 2. Brushed Stainless Steel Neck & Helical Screw Threads
    const neckGeo = new THREE.CylinderGeometry(0.505, 0.54, 0.35, 64, 1, true);
    const neckMesh = new THREE.Mesh(neckGeo, steelMat);
    neckMesh.position.y = 1.25;
    bottleRoot.add(neckMesh);

    const lipGeo = new THREE.TorusGeometry(0.505, 0.026, 20, 64);
    const lipMesh = new THREE.Mesh(lipGeo, steelMat);
    lipMesh.rotation.x = Math.PI / 2;
    lipMesh.position.y = 1.42;
    bottleRoot.add(lipMesh);

    // Helical screw thread
    const threadPts: THREE.Vector3[] = [];
    const turns = 1.65;
    const steps = 80;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const angle = t * Math.PI * 2 * turns;
      const r = 0.532 - t * 0.015;
      const y = 1.19 + t * 0.16;
      threadPts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }
    const threadCurve = new THREE.CatmullRomCurve3(threadPts);
    const threadGeo = new THREE.TubeGeometry(threadCurve, 72, 0.014, 10, false);
    const threadMesh = new THREE.Mesh(threadGeo, steelMat);
    bottleRoot.add(threadMesh);

    // Removable food-grade silicone gasket
    const gasketGeo = new THREE.TorusGeometry(0.556, 0.032, 20, 64);
    const gasketMesh = new THREE.Mesh(gasketGeo, gasketMat);
    gasketMesh.rotation.x = Math.PI / 2;
    gasketMesh.position.y = 1.12;
    bottleRoot.add(gasketMesh);

    // Inner stainless cavity
    const innerGeo = new THREE.CylinderGeometry(0.485, 0.485, 0.34, 48, 1, true);
    const innerMat = new THREE.MeshPhysicalMaterial({
      color: 0x16241f,
      roughness: 0.25,
      metalness: 0.7,
      side: THREE.BackSide,
    });
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    innerMesh.position.y = 1.25;
    bottleRoot.add(innerMesh);

    // 3. UV-C Cap Group
    const capGroup = new THREE.Group();
    const capSeatedY = 1.67;
    capGroup.position.set(0, capSeatedY, 0);
    bottleRoot.add(capGroup);

    // Outer cap shell with top & bottom bevels
    const capPoints: THREE.Vector2[] = [
      new THREE.Vector2(0.0, -0.26),
      new THREE.Vector2(0.56, -0.26),
      new THREE.Vector2(0.59, -0.23),
      new THREE.Vector2(0.59, 0.22),
      new THREE.Vector2(0.56, 0.26),
      new THREE.Vector2(0.18, 0.26),
      new THREE.Vector2(0.17, 0.245),
      new THREE.Vector2(0.0, 0.245),
    ];
    const capOuterGeo = new THREE.LatheGeometry(capPoints, 72);
    const capOuter = new THREE.Mesh(capOuterGeo, capMat);
    capGroup.add(capOuter);

    // Flush circular button on top
    const btnGeo = new THREE.CylinderGeometry(0.155, 0.155, 0.02, 48);
    const btnMesh = new THREE.Mesh(btnGeo, capMat);
    btnMesh.position.y = 0.255;
    capGroup.add(btnMesh);

    const btnRingGeo = new THREE.TorusGeometry(0.165, 0.008, 12, 48);
    const btnRingMat = new THREE.MeshStandardMaterial({ color: 0x131d16, roughness: 0.5 });
    const btnRing = new THREE.Mesh(btnRingGeo, btnRingMat);
    btnRing.rotation.x = Math.PI / 2;
    btnRing.position.y = 0.26;
    capGroup.add(btnRing);

    // Top status LED dot
    const topLedGeo = new THREE.SphereGeometry(0.022, 16, 16);
    const topLedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0x9fffe0),
      emissiveIntensity: 1.6,
      roughness: 0.15,
    });
    const topLed = new THREE.Mesh(topLedGeo, topLedMat);
    topLed.position.set(0, 0.262, 0.28);
    capGroup.add(topLed);

    // Recessed USB-C charging port on side of cap
    const usbBezelGeo = new THREE.BoxGeometry(0.15, 0.055, 0.03);
    const usbBezelMat = new THREE.MeshStandardMaterial({ color: 0x18201b, roughness: 0.4, metalness: 0.6 });
    const usbBezel = new THREE.Mesh(usbBezelGeo, usbBezelMat);
    usbBezel.position.set(0, 0.0, -0.585);
    capGroup.add(usbBezel);

    // Underside UV-C housing, reflector cone, 3 UV-C LED dies & quartz lens
    const underHousingGeo = new THREE.CylinderGeometry(0.51, 0.51, 0.04, 56);
    const underHousing = new THREE.Mesh(underHousingGeo, steelMat);
    underHousing.position.y = -0.245;
    capGroup.add(underHousing);

    const reflectorGeo = new THREE.CylinderGeometry(0.32, 0.18, 0.07, 48, 1, true);
    const reflectorMat = new THREE.MeshPhysicalMaterial({
      color: 0xf1f5f9,
      metalness: 0.98,
      roughness: 0.08,
      side: THREE.DoubleSide,
    });
    const reflector = new THREE.Mesh(reflectorGeo, reflectorMat);
    reflector.position.y = -0.23;
    capGroup.add(reflector);

    // 3 tiny UV-C LED emitter chips inside reflector
    const chipGeo = new THREE.BoxGeometry(0.05, 0.018, 0.05);
    const chipMat = new THREE.MeshStandardMaterial({
      color: 0xd8b4fe,
      emissive: new THREE.Color(0x8b5cf6),
      emissiveIntensity: 2.8,
    });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const chip = new THREE.Mesh(chipGeo, chipMat);
      chip.position.set(Math.cos(a) * 0.11, -0.21, Math.sin(a) * 0.11);
      capGroup.add(chip);
    }

    const quartzGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.02, 48);
    const quartzMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      emissive: new THREE.Color(accentColor),
      emissiveIntensity: 0.35,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 0.45,
      transparent: true,
      opacity: 0.65,
    });
    const quartzMesh = new THREE.Mesh(quartzGeo, quartzMat);
    quartzMesh.position.y = -0.265;
    capGroup.add(quartzMesh);

    const uvcRingGeo = new THREE.TorusGeometry(0.25, 0.018, 16, 48);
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

    // An open cap is inactive.
    uvcRingMat.emissiveIntensity = 0;
    quartzMat.emissiveIntensity = 0;
    chipMat.emissiveIntensity = 0;
    let isDragging = false;
    let dragDistance = 0;
    let lastX = 0;
    let lastY = 0;
    let targetRotY = 0;
    let targetRotX = showToggle ? -0.365 : 0.1;
    let curRotY = targetRotY;
    let curRotX = targetRotX;
    let userRotated = false;
    let curLift = open.current ? 1 : 0;
    let curScale = scaleRef.current;

    const onPointerDown = (e: PointerEvent) => {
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
      if (e.type === "pointerup" && dragDistance < 6) toggle();
    };

    host.addEventListener("pointerdown", onPointerDown);
    host.addEventListener("pointermove", onPointerMove);
    host.addEventListener("pointerup", onPointerUp);
    host.addEventListener("pointercancel", onPointerUp);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let initialRendered = false;
    const startTime = performance.now();
    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      if ((!activeRef.current || !visible) && initialRendered) return;
      const elapsed = reducedMotion ? 0 : (now - startTime) / 1000;
      const ease = reducedMotion ? 1 : 0.16;
      if (!userRotated) {
        targetRotY = Math.sin(elapsed * 0.55) * 0.14;
        targetRotX = (showToggle ? -0.365 : 0.1) + Math.sin(elapsed * 0.4) * 0.03;
      }
      curRotY += (targetRotY - curRotY) * ease;
      curRotX += (targetRotX - curRotX) * ease;
      curLift += (Number(open.current) - curLift) * ease;
      curScale += (scaleRef.current - curScale) * ease;
      const tintEase = reducedMotion ? 1 : 0.085;
      bodyMat.color.lerp(targetColorRef.current, tintEase);
      capMat.color.lerp(targetColorRef.current, tintEase);

      bottleRoot.scale.set(curScale * (showToggle ? 1.09 : 1), curScale, curScale);
      bottleRoot.position.y = -1.95 + 1.75 * curScale + Math.sin(elapsed * 1.5) * 0.04;
      bottleRoot.rotation.set(curRotX, curRotY, 0);
      capGroup.position.y = capSeatedY + curLift * (0.62 + Math.sin(elapsed * 2) * 0.03);
      capGroup.rotation.set(0.16 * curLift, curLift * Math.PI * 2, -0.22 * curLift);

      renderer.render(scene, camera);
      if (!initialRendered) {
        setReady(true);
        initialRendered = true;
      }
    };

    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      visibility.disconnect();
      ro.disconnect();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          object.material.dispose();
        }
      });
      host.removeEventListener("pointerdown", onPointerDown);
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerup", onPointerUp);
      host.removeEventListener("pointercancel", onPointerUp);
      powderBump.dispose();
      brushedTex.dispose();
      labelTex.dispose();
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [showToggle]);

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
