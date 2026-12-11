"use client";

import { memo } from "react";
import { Canvas } from "@react-three/fiber";
import Globe, { type GlobeProps } from "./Globe";
import { BG_COLOR } from "./card-material";

// Memoised: hover state in the parent must not re-render the WebGL tree.
const Scene = memo(function Scene({ onHover }: GlobeProps) {
  return (
    <Canvas
      className="absolute! inset-0"
      // Cap the pixel ratio: 1.5× keeps edges crisp on retina at ~56% of the 2× fill cost.
      dpr={[1, 1.5]}
      camera={{ position: [0, 0, 11.6], fov: 30, near: 0.1, far: 100 }}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance", stencil: false }}
      onCreated={({ gl }) => gl.setClearColor(BG_COLOR)}
    >
      <Globe onHover={onHover} />
    </Canvas>
  );
});

export default Scene;
