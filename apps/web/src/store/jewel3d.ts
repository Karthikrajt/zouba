/**
 * Procedural 3D jewellery for the hero: a temple jhumka (ruby stud, gold bell, pearl fringe), surrounded by
 * floating granulated gold beads and pearls. No model files: everything is built from
 * primitives and lit with a generated studio environment, so it loads as one small chunk.
 * Loaded lazily (dynamic import) and only rendered while visible.
 */
import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  PointLight,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  CylinderGeometry,
  DoubleSide,
  LatheGeometry,
  Vector2,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type JewelOptions = { still?: boolean };

export function mountJewel(canvas: HTMLCanvasElement, opts: JewelOptions = {}) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;

  const camera = new PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 0.15, 7.2);

  const gold = new MeshPhysicalMaterial({
    color: new Color("#e7bd6b"),
    metalness: 1,
    roughness: 0.2,
    clearcoat: 0.35,
    clearcoatRoughness: 0.15,
    envMapIntensity: 1.25,
  });
  const goldMatte = gold.clone();
  goldMatte.roughness = 0.38;
  goldMatte.flatShading = true; // faceted = granulated "jhumka bead" texture
  const ruby = new MeshPhysicalMaterial({
    color: new Color("#5a0213"),
    metalness: 0,
    roughness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    sheen: 0.25,
    sheenColor: new Color("#c4143c"),
    envMapIntensity: 1.1,
  });
  const pearl = new MeshPhysicalMaterial({
    color: new Color("#f6efe4"),
    metalness: 0,
    roughness: 0.28,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    sheen: 1,
    sheenColor: new Color("#ffe9d2"),
    iridescence: 0.6,
    iridescenceIOR: 1.3,
    envMapIntensity: 1.1,
  });

  /* ---- The jhumka: stud, link, bell and pearl fringe (top to bottom) ---- */
  const jewel = new Group();
  const goldBell = gold.clone();
  goldBell.side = DoubleSide; // the bell is an open surface, seen from inside at some angles

  // Stud: a ruby cabochon framed by a ring of gold petals on a backing disc
  const stud = new Group();
  stud.position.y = 1.32;
  const disc = new Mesh(new CylinderGeometry(0.27, 0.27, 0.05, 48), gold);
  disc.rotation.x = Math.PI / 2;
  disc.position.z = -0.06;
  stud.add(disc);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const petal = new Mesh(new SphereGeometry(0.075, 20, 14), gold);
    petal.scale.set(1, 1.35, 0.6);
    petal.position.set(Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0);
    petal.rotation.z = a - Math.PI / 2;
    stud.add(petal);
  }
  const studStone = new Mesh(new SphereGeometry(0.17, 48, 32), ruby);
  studStone.scale.set(1, 1, 0.6);
  studStone.position.z = 0.04;
  stud.add(studStone);
  jewel.add(stud);

  // Link: three small granulated beads joining the stud to the bell
  [1.0, 0.89, 0.79].forEach((y, i) => {
    const link = new Mesh(new IcosahedronGeometry(i === 1 ? 0.07 : 0.055, 2), goldMatte);
    link.position.y = y;
    jewel.add(link);
  });

  // Bell: a lathe-turned dome that flares out towards the rim
  const profile = [
    [0.05, 0.74],
    [0.14, 0.7],
    [0.3, 0.56],
    [0.45, 0.34],
    [0.57, 0.08],
    [0.66, -0.18],
    [0.72, -0.38],
    [0.75, -0.46],
  ].map(([x, y]) => new Vector2(x, y));
  const bell = new Mesh(new LatheGeometry(profile, 96), goldBell);
  jewel.add(bell);
  // Granulated bands around the dome and a rolled rim at its edge
  const band = (y: number, radius: number, count: number, size: number) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const b = new Mesh(new IcosahedronGeometry(size, 1), goldMatte);
      b.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius);
      jewel.add(b);
    }
  };
  band(0.42, 0.43, 22, 0.032);
  band(0.04, 0.6, 30, 0.034);
  const bellRim = new Mesh(new TorusGeometry(0.755, 0.035, 16, 120), gold);
  bellRim.rotation.x = Math.PI / 2;
  bellRim.position.y = -0.46;
  jewel.add(bellRim);
  // Ruby dots set into the lower dome
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.13;
    const dot = new Mesh(new SphereGeometry(0.055, 24, 16), ruby);
    dot.position.set(Math.cos(a) * 0.685, -0.22, Math.sin(a) * 0.685);
    jewel.add(dot);
  }
  // Pearl fringe hanging from the rim, each on a tiny gold link
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const x = Math.cos(a) * 0.74,
      z = Math.sin(a) * 0.74;
    const linkBead = new Mesh(new SphereGeometry(0.025, 10, 8), gold);
    linkBead.position.set(x, -0.53, z);
    jewel.add(linkBead);
    const drop = new Mesh(new SphereGeometry(0.068, 28, 20), pearl);
    drop.scale.set(1, 1.18, 1);
    drop.position.set(x, -0.63, z);
    jewel.add(drop);
  }
  // A gold clapper inside the bell
  const clapper = new Mesh(new SphereGeometry(0.11, 32, 24), gold);
  clapper.position.y = -0.36;
  jewel.add(clapper);
  jewel.position.y = -0.32;
  jewel.rotation.set(0.22, -0.4, 0.06);

  const hero = new Group();
  hero.add(jewel);
  scene.add(hero);

  /* ---- Floating beads and pearls ---- */
  type Floater = { mesh: Mesh; base: [number, number, number]; speed: number; phase: number; spin: number };
  const floaters: Floater[] = [];
  const beadGeo = new IcosahedronGeometry(1, 2);
  const pearlGeo = new SphereGeometry(1, 32, 24);
  const layout: [number, number, number, number, "bead" | "pearl"][] = [
    [-2.3, 1.1, -1.2, 0.22, "bead"],
    [2.4, 1.3, -1.8, 0.18, "pearl"],
    [-2.0, -1.3, 0.4, 0.15, "pearl"],
    [2.1, -1.1, 0.2, 0.24, "bead"],
    [-1.1, 1.9, -2.6, 0.12, "bead"],
    [1.2, -2.0, -2.2, 0.13, "pearl"],
    [3.2, 0.1, -3.2, 0.16, "bead"],
    [-3.3, 0.0, -3.0, 0.14, "pearl"],
    [0.4, 2.3, -3.6, 0.1, "pearl"],
  ];
  layout.forEach(([x, y, z, r, kind], i) => {
    const mesh = new Mesh(kind === "bead" ? beadGeo : pearlGeo, kind === "bead" ? goldMatte : pearl);
    mesh.scale.setScalar(r);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    floaters.push({ mesh, base: [x, y, z], speed: 0.35 + (i % 4) * 0.12, phase: i * 1.7, spin: 0.2 + (i % 3) * 0.15 });
  });

  /* ---- Lights: warm key + a light that follows the pointer ---- */
  const key = new DirectionalLight("#fff1dc", 1.4);
  key.position.set(3, 4, 5);
  scene.add(key);
  const rim = new DirectionalLight("#ffd9a8", 0.8);
  rim.position.set(-4, -1, -3);
  scene.add(rim);
  const follow = new PointLight("#ffe3b0", 18, 12, 1.6);
  follow.position.set(0, 0, 3);
  scene.add(follow);

  /* ---- Interaction ---- */
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let spinVelocity = 0;
  let dragging = false;
  let lastX = 0;
  let scroll = 0;
  const onPointerMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    pointer.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.ty = -(((e.clientY - r.top) / r.height) * 2 - 1);
    if (dragging) {
      spinVelocity += (e.clientX - lastX) * 0.0025;
      lastX = e.clientX;
    }
    if (!running) renderOnce();
  };
  const onDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  };
  const onUp = () => (dragging = false);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);

  const resize = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Pull back on narrow screens so the floaters stay in frame
    camera.position.z = w / h < 0.8 ? 9.5 : 7.2;
    // The jhumka is taller than it is wide: shrink it on phones so the fringe clears the hero text.
    jewel.scale.setScalar(w / h < 0.8 || (w < 560 && w / h < 1.2) ? 0.78 : 1);
    camera.updateProjectionMatrix();
    if (!running) renderOnce();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  let running = false;
  let frame = 0;
  let t0 = performance.now();
  let elapsed = 0;
  const update = (dt: number) => {
    elapsed += dt;
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 4);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 4);
    spinVelocity *= Math.pow(0.04, dt);
    jewel.rotation.y += dt * 0.35 + spinVelocity;
    hero.rotation.x = -pointer.y * 0.25 + scroll * 0.6;
    hero.rotation.z = -pointer.x * 0.08;
    hero.position.y = Math.sin(elapsed * 0.8) * 0.06 + scroll * 1.2;
    follow.position.set(pointer.x * 3.2, pointer.y * 2.4, 3);
    for (const f of floaters) {
      const [x, y, z] = f.base;
      f.mesh.position.set(
        x + pointer.x * 0.25 * (1 + z * -0.2),
        y + Math.sin(elapsed * f.speed + f.phase) * 0.18 + scroll * (1.5 - z * 0.3),
        z,
      );
      f.mesh.rotation.y += dt * f.spin;
      f.mesh.rotation.x += dt * f.spin * 0.5;
    }
  };
  const renderOnce = () => {
    if (opts.still) update(0);
    renderer.render(scene, camera);
  };
  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - t0) / 1000);
    t0 = now;
    update(dt);
    renderer.render(scene, camera);
  };

  resize();
  renderOnce();

  return {
    /** Start or stop the animation loop (e.g. when the hero scrolls out of view). */
    setRunning(on: boolean) {
      if (opts.still || on === running) return;
      running = on;
      if (on) {
        t0 = performance.now();
        frame = requestAnimationFrame(loop);
      } else cancelAnimationFrame(frame);
    },
    /** 0 at the top of the page, 1 once the hero has scrolled away. */
    setScroll(p: number) {
      scroll = p;
      if (!running) renderOnce();
    },
    dispose() {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      scene.traverse((o) => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      [gold, goldBell, goldMatte, ruby, pearl].forEach((m) => m.dispose());
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
export type JewelHandle = ReturnType<typeof mountJewel>;
