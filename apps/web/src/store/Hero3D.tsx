import { useEffect, useRef, useState } from "react";
import type { JewelHandle } from "./jewel3d";
import { reducedMotion } from "./motion";

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * Resolves once the page has loaded and the browser is idle, so the 3D code (about 470 KB)
 * never competes with the photos and text people see first.
 */
function whenIdle() {
  return new Promise<void>((resolve) => {
    const idle = () =>
      "requestIdleCallback" in window
        ? requestIdleCallback(() => resolve(), { timeout: 2500 })
        : setTimeout(resolve, 600);
    if (document.readyState === "complete") idle();
    else addEventListener("load", idle, { once: true });
  });
}

/** The hero's interactive 3D jewel, with a still-image fallback. */
export function Hero3D({ fallback, active = true }: { fallback: string; active?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "fallback">(() =>
    webglAvailable() ? "loading" : "fallback",
  );
  // Paused while another homepage banner is showing.
  const shown = useRef(active);
  const resync = useRef(() => {});
  useEffect(() => {
    shown.current = active;
    resync.current();
  }, [active]);
  useEffect(() => {
    if (state === "fallback" || !canvas.current) return;
    const el = canvas.current;
    let handle: JewelHandle | null = null;
    let disposed = false;
    let visible = true;
    const still = reducedMotion();
    const sync = () => handle?.setRunning(visible && shown.current && !document.hidden);
    resync.current = sync;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      sync();
    });
    const onScroll = () => {
      const h = el.parentElement?.offsetHeight || innerHeight;
      handle?.setScroll(Math.min(1, Math.max(0, scrollY / h)));
    };
    whenIdle()
      .then(() => import("./jewel3d"))
      .then(({ mountJewel }) => {
        if (disposed) return;
        handle = mountJewel(el, { still });
        setState("ready");
        io.observe(el);
        if (!still) addEventListener("scroll", onScroll, { passive: true });
        document.addEventListener("visibilitychange", sync);
        sync();
      })
      .catch(() => !disposed && setState("fallback"));
    return () => {
      disposed = true;
      io.disconnect();
      removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", sync);
      handle?.dispose();
    };
  }, [state === "fallback"]);
  return (
    <div className={"hero3d " + state}>
      {state === "fallback" ? (
        <img className="hero3d-fallback" src={fallback} alt="" />
      ) : (
        <canvas
          ref={canvas}
          aria-label="A gold jhumka with a ruby stud and pearl drops, which you can drag to turn"
          role="img"
        />
      )}
    </div>
  );
}
