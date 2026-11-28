"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

type PureCapBottle3DProps = {
  color: string;
  accentColor?: string;
  isActive?: boolean;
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
  className,
}: PureCapBottle3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const bodyMatRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const capMatRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const activeRef = useRef(isActive);
  const manualOpenRef = useRef<boolean | null>(true);
  const [capState, setCapState] = useState<"auto" | "open" | "closed">("open");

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
    camera.position.set(0, 0.4, 10.2);
    camera.lookAt(0, 0.4, 0);

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    host.appendChild(renderer.domElement);

    // Studio softbox environment reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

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
    keyLight.position.set(4.5, 6.5, 5.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 1.35);
    rimLight.position.set(-5.0, 3.0, -4.0);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, 0.55);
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
    bodyMatRef.current = bodyMat;
    capMatRef.current = capMat;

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
    const capSeatedY = 1.41;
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
      roughness: 0.06,
      metalness: 0.05,
      transmission: 0.78,
      ior: 1.46,
      thickness: 0.25,
      transparent: true,
      opacity: 0.92,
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

    const uvcLight = new THREE.PointLight(0x8b5cf6, 0, 3.4);
    uvcLight.position.set(0, -0.45, 0);
    capGroup.add(uvcLight);

    // 4. Flowing 3D Water Ribbons & Spiral Droplets around the bottle
    const waterGroup = new THREE.Group();
    bottleRoot.add(waterGroup);

    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6f7ff,
      roughness: 0.05,
      metalness: 0.02,
      transmission: 0.9,
      ior: 1.333,
      thickness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.86,
      envMapIntensity: 1.8,
    });

    function createWaterRibbon(phaseOffset: number, radiusScale: number, yMin: number, yMax: number) {
      const pts: THREE.Vector3[] = [];
      const segments = 96;
      const turns = 2.3;
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const angle = phaseOffset + t * Math.PI * 2 * turns;
        const r = (1.06 + Math.sin(t * Math.PI * 3) * 0.1) * radiusScale;
        const y = yMin + t * (yMax - yMin);
        pts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const geo = new THREE.TubeGeometry(curve, 96, 0.055, 12, false);

      // Taper both ends of the water stream smoothly
      const pos = geo.attributes.position;
      const center = new THREE.Vector3();
      const v = new THREE.Vector3();
      const radialSegs = 13; // 12 + 1 seam vertex
      for (let i = 0; i <= 96; i++) {
        const t = i / 96;
        const taper = Math.sin(t * Math.PI);
        const scale = 0.15 + 0.95 * Math.pow(taper, 0.55);
        curve.getPointAt(t, center);
        for (let j = 0; j < radialSegs; j++) {
          const idx = i * radialSegs + j;
          if (idx < pos.count) {
            v.fromBufferAttribute(pos, idx);
            v.sub(center).multiplyScalar(scale).add(center);
            pos.setXYZ(idx, v.x, v.y, v.z);
          }
        }
      }
      geo.computeVertexNormals();
      return new THREE.Mesh(geo, waterMat);
    }

    const ribbon1 = createWaterRibbon(0, 1.0, -1.55, 1.35);
    const ribbon2 = createWaterRibbon(Math.PI, 1.06, -1.35, 1.55);
    waterGroup.add(ribbon1, ribbon2);

    // Flowing 3D water droplets orbiting upward along the spiral
    const dropletGeo = new THREE.SphereGeometry(0.048, 16, 16);
    const droplets: { mesh: THREE.Mesh; phase: number; speed: number; radius: number; scale: number }[] = [];
    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(dropletGeo, waterMat);
      const scale = 0.45 + (i % 5) * 0.22;
      mesh.scale.set(scale, scale * 1.35, scale);
      waterGroup.add(mesh);
      droplets.push({
        mesh,
        phase: (i / 24) * Math.PI * 2,
        speed: 0.22 + (i % 3) * 0.05,
        radius: 1.04 + (i % 4) * 0.08,
        scale,
      });
    }

    // Interactive 360° multi-axis drag rotation + click-to-toggle cap
    let isDragging = false;
    let dragDistance = 0;
    let lastX = 0;
    let lastY = 0;
    let targetRotY = 0.28;
    let targetRotX = 0.1;
    let curRotY = 0.28;
    let curRotX = 0.1;
    let userRotated = false;
    let curLift = 1;
    let curSpin = Math.PI * 2;
    let curCapTilt = 0.85;
    let curCapTiltZ = -0.28;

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
      let targetCapTiltZ = 0;
      let uvcPower = 0.4;
      let ledPulse = 1.0;

      if (manualOpenRef.current === true) {
        targetLift = 1;
        targetSpin = Math.PI * 2;
        targetCapTilt = 0.85;
        targetCapTiltZ = -0.28;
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
        targetRotY = 0.28 + Math.sin(elapsed * 0.55) * 0.14;
        targetRotX = 0.1 + Math.sin(elapsed * 0.4) * 0.03;
      }

      curRotY += (targetRotY - curRotY) * 0.12;
      curRotX += (targetRotX - curRotX) * 0.12;
      curLift += (targetLift - curLift) * 0.14;
      curSpin += (targetSpin - curSpin) * 0.14;
      curCapTilt += (targetCapTilt - curCapTilt) * 0.14;
      curCapTiltZ += (targetCapTiltZ - curCapTiltZ) * 0.14;

      bottleRoot.position.y = -0.2 + Math.sin(elapsed * 1.5) * 0.04;
      bottleRoot.rotation.y = curRotY;
      bottleRoot.rotation.x = curRotX;

      capGroup.position.y = capSeatedY + curLift * 1.05 + Math.sin(elapsed * 2.0) * 0.03 * curLift;
      capGroup.position.x = curCapTiltZ * 0.22;
      capGroup.position.z = curCapTilt * 0.18;
      capGroup.rotation.y = curSpin;
      capGroup.rotation.x = curCapTilt;
      capGroup.rotation.z = curCapTiltZ;

      uvcLight.intensity = uvcPower;
      uvcRingMat.emissiveIntensity = 1.2 + uvcPower * 0.6;
      quartzMat.emissiveIntensity = 0.25 + uvcPower * 0.22;
      topLedMat.emissiveIntensity = ledPulse;

      // Animate flowing water ribbons & rising droplets
      ribbon1.rotation.y = elapsed * 0.85;
      ribbon1.position.y = Math.sin(elapsed * 2.2) * 0.06;
      ribbon2.rotation.y = elapsed * 0.72 + 0.4;
      ribbon2.position.y = Math.cos(elapsed * 1.9) * 0.07;

      for (const d of droplets) {
        const t = (elapsed * d.speed + d.phase / (Math.PI * 2)) % 1;
        const angle = d.phase + t * Math.PI * 4.5 + elapsed * 0.6;
        const y = -1.6 + t * 3.15;
        const r = d.radius + Math.sin(t * Math.PI * 2) * 0.08;
        d.mesh.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
        const fade = Math.sin(t * Math.PI);
        d.mesh.scale.setScalar(d.scale * (0.3 + 0.85 * fade));
      }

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
      powderBump.dispose();
      brushedTex.dispose();
      labelTex.dispose();
      ribbon1.geometry.dispose();
      ribbon2.geometry.dispose();
      dropletGeo.dispose();
      waterMat.dispose();
      envTex.dispose();
      pmrem.dispose();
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
          bottom: "calc(-28 * var(--u))",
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
