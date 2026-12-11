"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
} from "motion/react";
import type { GalleryItem } from "./data";
import { scrollState } from "./scroll-state";
import { sans } from "./fonts";

// three/R3F needs WebGL + window → render only in the browser.
const Scene = dynamic(() => import("./Scene"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 bg-white" />,
});

export default function GlobeGallery() {
  const [hovered, setHovered] = useState<GalleryItem | null>(null);

  // Wheel + touch feed the globe. Cards always drift; input pushes them and
  // flips the drift direction (scroll down → cards move down, and vice versa).
  useEffect(() => {
    let lastY = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      scrollState.impulse += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    };
    const onTouchStart = (e: TouchEvent) => {
      lastY = e.touches[0].clientY;
    };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0].clientY;
      // Finger moving up = scrolling down, same as the wheel.
      scrollState.impulse += (lastY - y) * 2;
      lastY = y;
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
    };
  }, []);

  // Cursor-following label for the hovered card.
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 500, damping: 40 });
  const y = useSpring(my, { stiffness: 500, damping: 40 });
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      scrollState.pointerInside = true;
      mx.set(e.clientX);
      my.set(e.clientY);
    };
    // Pointer left the window → stop hover picking.
    const onOut = (e: PointerEvent) => {
      if (!e.relatedTarget) scrollState.pointerInside = false;
    };
    window.addEventListener("pointermove", onMove);
    document.addEventListener("pointerout", onOut);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onOut);
    };
  }, [mx, my]);

  return (
    <main
      className={`${sans.className} relative h-dvh w-full touch-none overflow-hidden bg-white text-black`}
    >
      <Scene onHover={setHovered} />

      <motion.header
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="pointer-events-auto absolute inset-x-0 top-0 z-10 grid grid-cols-3 items-center px-5 py-4 text-[13px] font-medium uppercase tracking-[0.02em]"
      >
        <span>3D Gallery</span>
        <nav className="flex justify-center gap-10">
          <a
            href="#"
            className="opacity-100 transition-opacity hover:opacity-60"
          >
            Works
          </a>
          <a
            href="#"
            className="opacity-100 transition-opacity hover:opacity-60"
          >
            About
          </a>
        </nav>
        <a
          href="#"
          className="justify-self-end transition-opacity hover:opacity-60"
        >
          Contact →
        </a>
      </motion.header>

      <motion.div
        className="pointer-events-none fixed left-0 top-0 z-20"
        style={{ x, y }}
      >
        <AnimatePresence>
          {hovered && (
            <motion.div
              key={hovered.brand}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="ml-5 mt-5 whitespace-nowrap bg-black px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-white"
            >
              {hovered.brand}{" "}
              <span className="text-white/50">/ {hovered.tag}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </main>
  );
}
