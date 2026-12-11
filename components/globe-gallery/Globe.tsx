"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, type RootState } from "@react-three/fiber";
import gsap from "gsap";
import { ACTIVE_ITEMS, type GalleryItem } from "./data";
import { CELL_H, CELL_W, createCoverAtlas } from "./card-texture";
import {
  createCardMaterial,
  createParallelMaterial,
  GLOBE_COLOR,
  GRID_COLOR,
  GRID_OPACITY,
  type CardUniforms,
  type SharedUniforms,
} from "./card-material";
import { scrollState } from "./scroll-state";

const RADIUS = 5;
const DEG = Math.PI / 180;

/** Latitude rows around the full pole-to-pole range, and cards per row. */
const ROWS = 8; // → 22.5° row pitch
const COLS = 16; // → 22.5° column pitch
/** Card size in degrees at the equator. The rest of each pitch is gap. */
const CARD_LAT = 11.25; // 3 grid cells; row gap is also 3 cells (= one card height)
const CARD_LON = 15; // 4 grid cells; column gap is 2 cells
const CARD_H = CARD_LAT * DEG * RADIUS;
const CARD_W = CARD_LON * DEG * RADIUS;

/**
 * The camera only ever sees the front of the globe: rows move in latitude,
 * never in longitude, so anything beyond this longitude is always behind the
 * black core. Geometry back there is skipped entirely (exact limit ≈ 80°).
 */
const VISIBLE_LON = 100 * DEG;

/** Static grid density (degrees between lines). */
const GRID_STEP = 3.75; // 22.5° pitch / 6 → card edges land on grid lines

/** Globe pose: centre sits below the screen, pole near the top edge. */
const GLOBE_Y = -2.7;
const GLOBE_PITCH = 0;

/** Idle drift (rad/s) and how strongly wheel/touch input pushes the cards. */
const DRIFT_SPEED = 0.05;
const IMPULSE_GAIN = 0.0016;
const MAX_BOOST = 1.6;

type CardLayout = { lat: number; lon: number; item: GalleryItem };

function hash(n: number) {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}

function buildLayout(): CardLayout[] {
  const cards: CardLayout[] = [];
  const latPitch = Math.PI / ROWS;
  const lonPitch = (Math.PI * 2) / COLS;
  const n = ACTIVE_ITEMS.length;
  for (let row = 0; row < ROWS; row++) {
    // Each row gets its own longitude phase, so columns don't line up.
    // (snapped to whole grid cells so card edges stay on the meridians).
    const phase = Math.floor(hash(row * 3.7 + 1) * 6) * GRID_STEP * DEG;
    for (let col = 0; col < COLS; col++) {
      cards.push({
        lat: -Math.PI / 2 + (row + 0.5) * latPitch,
        lon: col * lonPitch + phase,
        // Count columns outward from the front (…, -1, 0, 1, …) so the sequence
        // runs unbroken across the visible face; its seam sits on the hidden back.
        // Each row steps through the items in order and the next row is shifted
        // by 3, so any two neighbouring rows in view show every item.
        item: ACTIVE_ITEMS[(((row * 3 + (col < COLS / 2 ? col : col - COLS)) % n) + n) % n],
      });
    }
  }
  // Drop cards that can never face the camera (their whole span is out back).
  return cards.filter((c) => Math.abs(wrapAngle(c.lon)) - (CARD_LON / 2) * DEG < VISIBLE_LON);
}

/** Same wrap as the vertex shader: latitude in [-π/2, π/2). */
function wrapLat(lat: number) {
  const span = Math.PI;
  return ((((lat + Math.PI / 2) % span) + span) % span) - Math.PI / 2;
}

function wrapAngle(a: number) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

const GRID_SEG = 128;

/** Meridians: they run along the direction of travel, so they stay static. */
function buildMeridians(): THREE.BufferGeometry {
  const pts: number[] = [];
  const r = RADIUS + 0.002;
  const p = (lat: number, lon: number) =>
    [r * Math.cos(lat) * Math.sin(lon), r * Math.sin(lat), r * Math.cos(lat) * Math.cos(lon)] as const;
  const half = GRID_SEG / 2;
  for (let d = -180; d < 180; d += GRID_STEP) {
    if (Math.abs(d * DEG) > VISIBLE_LON) continue; // never visible
    for (let s = 0; s < half; s++) {
      const a = -Math.PI / 2 + (s / half) * Math.PI;
      const b = -Math.PI / 2 + ((s + 1) / half) * Math.PI;
      pts.push(...p(a, d * DEG), ...p(b, d * DEG));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  return g;
}

/**
 * Parallels: stored as raw (lat, lon) and placed by the grid shader, which
 * slides them with uOffset exactly like the cards, so the grid scrolls too.
 * GRID_STEP divides 180°, so the wrap at the poles is seamless.
 */
function buildParallels(): THREE.BufferGeometry {
  const pts: number[] = [];
  for (let d = -90; d < 90; d += GRID_STEP) {
    // Only the front arc; the back half is always hidden.
    const segs = Math.ceil((GRID_SEG * VISIBLE_LON) / Math.PI);
    for (let k = 0; k < segs; k++) {
      const a = -VISIBLE_LON + (k / segs) * 2 * VISIBLE_LON;
      const b = -VISIBLE_LON + ((k + 1) / segs) * 2 * VISIBLE_LON;
      pts.push(d * DEG, a, 0, d * DEG, b, 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  // Positions are angles, not coordinates: give it a bounding sphere that covers the globe.
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), RADIUS + 0.1);
  return g;
}

/** Every card as one instanced geometry: per-card lat, lon and atlas cell. */
function buildCardGeometry(layout: CardLayout[]): THREE.InstancedBufferGeometry {
  const plane = new THREE.PlaneGeometry(CARD_W, CARD_H, 16, 12);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = plane.index;
  geo.setAttribute("position", plane.getAttribute("position"));
  geo.setAttribute("uv", plane.getAttribute("uv"));
  geo.instanceCount = layout.length;
  const lat = new Float32Array(layout.length);
  const lon = new Float32Array(layout.length);
  const cell = new Float32Array(layout.length);
  layout.forEach((c, i) => {
    lat[i] = c.lat;
    lon[i] = c.lon;
    cell[i] = ACTIVE_ITEMS.indexOf(c.item);
  });
  geo.setAttribute("aLat", new THREE.InstancedBufferAttribute(lat, 1));
  geo.setAttribute("aLon", new THREE.InstancedBufferAttribute(lon, 1));
  geo.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), RADIUS + 0.5);
  return geo;
}

type Motion = { boost: number; dir: number };

type FrameCtx = {
  group: THREE.Group | null;
  shared: SharedUniforms;
  card: CardUniforms;
  motion: Motion;
  layout: CardLayout[];
  hover: { set: (i: number) => void };
};

// Scratch objects reused every frame (no per-frame allocations → no GC hitches).
const _ray = new THREE.Ray();
const _inv = new THREE.Matrix4();
const _hit = new THREE.Vector3();
const _sphere = new THREE.Sphere(new THREE.Vector3(), RADIUS);

/** Card under the pointer: exact ray–sphere hit, then a lookup in lat/lon space. */
function pickCard(state: RootState, ctx: FrameCtx): number {
  const { group, layout, shared } = ctx;
  if (!group || !scrollState.pointerInside) return -1;
  state.raycaster.setFromCamera(state.pointer, state.camera);
  _inv.copy(group.matrixWorld).invert();
  _ray.copy(state.raycaster.ray).applyMatrix4(_inv);
  if (!_ray.intersectSphere(_sphere, _hit)) return -1;
  _hit.normalize();
  const lat = Math.asin(THREE.MathUtils.clamp(_hit.y, -1, 1));
  const lon = Math.atan2(_hit.x, _hit.z);
  const offset = shared.uOffset.value;
  for (let i = 0; i < layout.length; i++) {
    const c = layout[i];
    if (Math.abs(lat - wrapLat(c.lat + offset)) * RADIUS > CARD_H / 2) continue;
    if (Math.abs(wrapAngle(lon - c.lon)) * RADIUS > CARD_W / 2) continue;
    return i;
  }
  return -1;
}

/** Per-frame update, kept outside the component: it mutates three.js objects. */
function updateFrame(state: RootState, delta: number, ctx: FrameCtx) {
  const { shared, card, motion } = ctx;
  const dt = Math.min(delta, 1 / 30);
  const { damp, clamp } = THREE.MathUtils;

  // Wheel/touch: scroll down (+) moves cards up (offset +), and sets the drift direction.
  const impulse = scrollState.impulse;
  scrollState.impulse = 0;
  if (impulse !== 0) {
    motion.dir = Math.sign(impulse);
    motion.boost = clamp(motion.boost + impulse * IMPULSE_GAIN, -MAX_BOOST, MAX_BOOST);
  }
  motion.boost = damp(motion.boost, 0, 2.2, dt);
  shared.uOffset.value = (shared.uOffset.value + (motion.dir * DRIFT_SPEED + motion.boost) * dt) % Math.PI;

  // Hover: cards move under a still cursor too, so re-pick every frame (cheap).
  const picked = pickCard(state, ctx);
  if (picked !== card.uHoverId.value) {
    card.uPrevId.value = card.uHoverId.value;
    card.uPrevT.value = card.uHoverT.value;
    card.uHoverId.value = picked;
    card.uHoverT.value = 0;
    ctx.hover.set(picked);
  }
  card.uHoverT.value = damp(card.uHoverT.value, picked >= 0 ? 1 : 0, 10, dt);
  card.uPrevT.value = damp(card.uPrevT.value, 0, 10, dt);
}

export type GlobeProps = {
  onHover?: (item: GalleryItem | null) => void;
};

export default function Globe({ onHover }: GlobeProps) {
  const groupRef = useRef<THREE.Group>(null);
  // Default drift: top → bottom (offset decreasing).
  const motionRef = useRef<Motion>({ boost: 0, dir: -1 });
  const onHoverRef = useRef(onHover);
  useEffect(() => {
    onHoverRef.current = onHover;
  }, [onHover]);

  const shared = useMemo<SharedUniforms>(() => ({ uOffset: { value: 0 }, uReveal: { value: 0 } }), []);
  const layout = useMemo(() => buildLayout(), []);
  const cardGeometry = useMemo(() => buildCardGeometry(layout), [layout]);
  const meridianGeometry = useMemo(() => buildMeridians(), []);
  const parallelGeometry = useMemo(() => buildParallels(), []);
  const parallelMaterial = useMemo(() => createParallelMaterial(RADIUS + 0.002, shared), [shared]);
  const atlas = useMemo(() => createCoverAtlas(ACTIVE_ITEMS), []);
  const card = useMemo(
    () =>
      createCardMaterial({
        atlas: atlas.texture,
        cols: atlas.cols,
        rows: atlas.rows,
        cellW: CELL_W,
        cellH: CELL_H,
        radius: RADIUS,
        shared,
      }),
    [atlas, shared],
  );

  useEffect(() => {
    // Intro: cards grow onto the sphere once every cover is in the atlas.
    let tween: gsap.core.Tween | undefined;
    let alive = true;
    atlas.ready.then(() => {
      if (alive) tween = gsap.to(shared.uReveal, { value: 1, duration: 1.6, ease: "expo.out" });
    });
    return () => {
      alive = false;
      tween?.kill();
    };
  }, [atlas, shared]);

  useEffect(
    () => () => {
      card.material.dispose();
      atlas.texture.dispose();
      cardGeometry.dispose();
      meridianGeometry.dispose();
      parallelGeometry.dispose();
      parallelMaterial.dispose();
      document.body.style.cursor = "";
    },
    [card, atlas, cardGeometry, meridianGeometry, parallelGeometry, parallelMaterial],
  );

  const hover = useMemo(
    () => ({
      set: (i: number) => {
        document.body.style.cursor = i >= 0 ? "pointer" : "";
        onHoverRef.current?.(i >= 0 ? layout[i].item : null);
      },
    }),
    [layout],
  );

  useFrame((state, delta) =>
    updateFrame(state, delta, {
      group: groupRef.current,
      shared,
      card: card.uniforms,
      motion: motionRef.current,
      layout,
      hover,
    }),
  );

  return (
    <group ref={groupRef} position={[0, GLOBE_Y, 0]} rotation={[GLOBE_PITCH, 0, 0]}>
      {/* Solid core: hides the far side of the globe. */}
      <mesh>
        <sphereGeometry args={[RADIUS - 0.01, 64, 48]} />
        <meshBasicMaterial color={GLOBE_COLOR} toneMapped={false} />
      </mesh>

      <lineSegments geometry={meridianGeometry}>
        <lineBasicMaterial color={GRID_COLOR} toneMapped={false} transparent opacity={GRID_OPACITY} depthWrite={false} />
      </lineSegments>
      <lineSegments geometry={parallelGeometry} material={parallelMaterial} frustumCulled={false} />

      {/* All cards: one instanced draw call. */}
      <mesh geometry={cardGeometry} material={card.material} frustumCulled={false} />
    </group>
  );
}
