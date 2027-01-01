import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

function glossy(color: string) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.32,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.18,
    sheen: 0.4,
    sheenColor: new THREE.Color("#ffffff"),
  });
}

function faceTexture(draw: (ctx: CanvasRenderingContext2D, s: number) => void) {
  const s = 512;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const ctx = c.getContext("2d")!;
  draw(ctx, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function shadowTexture() {
  return faceTexture((ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, "rgba(60,40,150,0.32)");
    g.addColorStop(1, "rgba(60,40,150,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

/**
 * Soft 3D scene: a chain of Parano1d blocks, a USDC coin and a check badge, floating and
 * following the cursor.
 */
export function Scene3D({ className = "" }: { className?: string }) {
  const mount = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = mount.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;

    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0.2, 13.5);

    scene.add(new THREE.HemisphereLight("#ffffff", "#d9ccff", 0.9));
    const key = new THREE.DirectionalLight("#ffffff", 1.6);
    key.position.set(4, 6, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight("#ffd1e8", 0.9);
    rim.position.set(-6, -2, 3);
    scene.add(rim);

    const world = new THREE.Group();
    scene.add(world);

    // chain of blocks
    const blockGeo = new RoundedBoxGeometry(1.25, 1.25, 1.25, 8, 0.34);
    const colors = ["#b6a1ff", "#9ccfff", "#ffb693", "#86e0b9", "#ffa3cf"];
    const blocks: THREE.Mesh[] = [];
    const chain = new THREE.Group();
    world.add(chain);
    colors.forEach((c, i) => {
      const m = new THREE.Mesh(blockGeo, glossy(c));
      m.position.set(-2.6 + i * 1.35, -1.4 + i * 0.72, -i * 0.35);
      m.rotation.set(0.5, 0.6 + i * 0.12, 0.1);
      chain.add(m);
      blocks.push(m);
    });
    const linkGeo = new THREE.TorusGeometry(0.28, 0.09, 24, 48);
    const linkMat = glossy("#ffffff");
    for (let i = 0; i < colors.length - 1; i++) {
      const a = blocks[i].position;
      const b = blocks[i + 1].position;
      const link = new THREE.Mesh(linkGeo, linkMat);
      link.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      link.rotation.set(0.3, 0.9, Math.atan2(b.y - a.y, b.x - a.x));
      chain.add(link);
    }

    // USDC coin
    const coinFace = faceTexture((ctx, s) => {
      ctx.fillStyle = "#ffd45c";
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(s / 2, s / 2, s * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5b3df5";
      ctx.font = `900 ${s * 0.42}px "Nunito Variable", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("$", s / 2, s / 2 + s * 0.02);
    });
    const coinSide = glossy("#ffd45c");
    const coinFaceMat = new THREE.MeshPhysicalMaterial({ map: coinFace, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15 });
    const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.28, 72), [coinSide, coinFaceMat, coinFaceMat]);
    const coinRim = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.12, 24, 96), coinSide);
    coinRim.rotation.x = Math.PI / 2;
    const coinGroup = new THREE.Group();
    coinGroup.add(coin, coinRim);
    coinGroup.rotation.x = Math.PI / 2;
    const coinHolder = new THREE.Group();
    coinHolder.add(coinGroup);
    coinHolder.position.set(2.5, -1.35, 1.4);
    world.add(coinHolder);

    // check badge
    const badge = new THREE.Group();
    const badgeBody = new THREE.Mesh(new RoundedBoxGeometry(1.1, 1.1, 0.42, 8, 0.2), glossy("#86e0b9"));
    const check = new THREE.Mesh(
      new THREE.PlaneGeometry(0.8, 0.8),
      new THREE.MeshBasicMaterial({
        transparent: true,
        map: faceTexture((ctx, s) => {
          ctx.strokeStyle = "#1d7a52";
          ctx.lineWidth = s * 0.12;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(s * 0.24, s * 0.52);
          ctx.lineTo(s * 0.43, s * 0.7);
          ctx.lineTo(s * 0.78, s * 0.32);
          ctx.stroke();
        }),
      }),
    );
    check.position.z = 0.22;
    badge.add(badgeBody, check);
    badge.position.set(-2.2, 1.55, 0.9);
    badge.rotation.set(0.15, 0.45, -0.18);
    world.add(badge);

    // little spheres
    const spheres: THREE.Mesh[] = [];
    [
      ["#ffa3cf", 0.32, [1.0, 2.1, 0.4]],
      ["#9ccfff", 0.24, [-3.1, 0.1, 1.2]],
      ["#ffd45c", 0.2, [3.1, 1.0, -0.4]],
      ["#b6a1ff", 0.18, [0.2, -2.3, 1.6]],
    ].forEach(([c, r, p]) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r as number, 48, 48), glossy(c as string));
      m.position.set(...(p as [number, number, number]));
      world.add(m);
      spheres.push(m);
    });

    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(7, 2.4),
      new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
    );
    shadow.position.set(0, -2.8, -0.3);
    shadow.rotation.x = -Math.PI / 2.4;
    world.add(shadow);

    // size
    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const s = Math.min(1, w / 560);
      world.scale.setScalar(s);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // input
    const target = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      target.x = (e.clientX / window.innerWidth - 0.5) * 2;
      target.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onMove);

    // pop on click
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const kicks = new Map<THREE.Object3D, number>();
    const onClick = (e: MouseEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects([...blocks, coin, badgeBody, ...spheres], false)[0];
      if (hit) kicks.set(hit.object, performance.now());
    };
    renderer.domElement.addEventListener("click", onClick);

    const clock = new THREE.Clock();
    let raf = 0;
    const tick = () => {
      const t = clock.getElapsedTime();
      const scroll = Math.min(1, window.scrollY / window.innerHeight);
      world.rotation.y += (target.x * 0.35 - world.rotation.y) * 0.05;
      world.rotation.x += (target.y * 0.18 - world.rotation.x) * 0.05;
      chain.rotation.z = Math.sin(t * 0.4) * 0.04 - scroll * 0.25;
      world.position.y = scroll * 1.2;
      blocks.forEach((b, i) => {
        b.position.y = -1.4 + i * 0.72 + Math.sin(t * 1.1 + i * 0.9) * 0.12;
        b.rotation.y = 0.6 + i * 0.12 + Math.sin(t * 0.6 + i) * 0.18 + scroll * 1.5;
      });
      coinGroup.rotation.z = Math.sin(t * 0.9) * 0.55;
      coinHolder.position.y = -1.35 + Math.sin(t * 1.3) * 0.18;
      badge.position.y = 1.55 + Math.sin(t * 1.0 + 2) * 0.14;
      badge.rotation.z = -0.18 + Math.sin(t * 0.8) * 0.08;
      spheres.forEach((s, i) => {
        s.position.y += Math.sin(t * 1.4 + i * 2) * 0.004;
      });
      const now = performance.now();
      kicks.forEach((start, obj) => {
        const k = (now - start) / 900;
        if (k >= 1) {
          obj.scale.setScalar(1);
          kicks.delete(obj);
          return;
        }
        obj.scale.setScalar(1 + Math.sin(k * Math.PI * 3) * 0.22 * (1 - k));
      });
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("click", onClick);
      renderer.dispose();
      pmrem.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mount} className={className} aria-label="3D illustration: a chain of blocks, a coin and a check badge" role="img" />;
}
