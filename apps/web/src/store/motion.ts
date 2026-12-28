import { useEffect, type RefObject } from "react";

export const reducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Adds `.in` to each `.reveal` inside `root` as it scrolls into view. */
export function useReveal(root: RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const nodes = el.querySelectorAll(".reveal:not(.in)");
    // Without IntersectionObserver (or with reduced motion) content is simply shown.
    if (!("IntersectionObserver" in window) || reducedMotion()) {
      nodes.forEach((n) => n.classList.add("in"));
      return;
    }
    el.classList.add("js-reveal");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
      },
      // Start just before a section enters, so the next one never looks like empty space.
      { rootMargin: "0px 0px 10% 0px" },
    );
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, ...deps]);
}

/**
 * Parallax: every `[data-speed]` element inside `root` gets `--py` (px) from its
 * distance to the viewport centre. One rAF per scroll, only while on screen.
 */
export function useParallax(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el || reducedMotion()) return;
    const nodes = [...el.querySelectorAll<HTMLElement>("[data-speed]")];
    if (!nodes.length) return;
    let frame = 0;
    const run = () => {
      frame = 0;
      const vh = innerHeight;
      for (const n of nodes) {
        const r = n.getBoundingClientRect();
        if (r.bottom < -200 || r.top > vh + 200) continue;
        const offset = r.top + r.height / 2 - vh / 2;
        n.style.setProperty("--py", (-offset * Number(n.dataset.speed)).toFixed(1) + "px");
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(run);
    };
    run();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
    };
  }, [root]);
}

/** Scroll progress (0→1) of `el` through the viewport, written to `--progress`. */
export function useScrollProgress(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reducedMotion()) {
      el.style.setProperty("--progress", "0.5");
      return;
    }
    let frame = 0;
    const run = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      const total = r.height + innerHeight;
      const p = Math.min(1, Math.max(0, (innerHeight - r.top) / total));
      el.style.setProperty("--progress", p.toFixed(3));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(run);
    };
    run();
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", onScroll);
    };
  }, [ref]);
}

/**
 * 3D tilt with a moving specular highlight: sets --rx/--ry (deg) and --gx/--gy (%)
 * on the element while the pointer is over it. Mouse/pen only; touch keeps it flat.
 */
export function useTilt(ref: RefObject<HTMLElement | null>, max = 8) {
  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    const apply = () => {
      frame = 0;
      if (!last) return;
      const r = el.getBoundingClientRect();
      const x = (last.clientX - r.left) / r.width;
      const y = (last.clientY - r.top) / r.height;
      el.style.setProperty("--ry", ((x - 0.5) * 2 * max).toFixed(2) + "deg");
      el.style.setProperty("--rx", ((0.5 - y) * 2 * max).toFixed(2) + "deg");
      el.style.setProperty("--gx", (x * 100).toFixed(1) + "%");
      el.style.setProperty("--gy", (y * 100).toFixed(1) + "%");
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      last = e;
      el.classList.add("tilting");
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const leave = () => {
      last = null;
      el.classList.remove("tilting");
      el.style.setProperty("--rx", "0deg");
      el.style.setProperty("--ry", "0deg");
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, [ref, max]);
}
