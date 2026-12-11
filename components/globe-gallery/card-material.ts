import * as THREE from "three";

/**
 * Cards are laid out in latitude rows on a static lat/long globe and mapped
 * like an equirectangular texture: longitude spans stay fixed, so a row gets
 * narrower as it climbs toward the pole, and the gaps between rows look
 * compressed near the top and open up as rows come to the front.
 *
 * uOffset slides every row along the meridians. Rows wrap around the full
 * latitude range: a row leaving over the north pole (where it has shrunk to
 * nothing) re-enters from the hidden south side.
 */
const cardVertexShader = /* glsl */ `
  // Per instance (one per card)
  attribute float aLat;
  attribute float aLon;
  attribute float aCell;

  uniform float uRadius;
  uniform float uOffset;
  uniform float uReveal;
  uniform vec2 uAtlasGrid;   // cols, rows
  uniform vec2 uInset;       // half-texel inset per cell, avoids atlas bleeding
  // Hover: the current card fades in while the previous one fades out.
  uniform float uHoverId;
  uniform float uHoverT;
  uniform float uPrevId;
  uniform float uPrevT;

  varying vec2 vUv;
  varying vec2 vAtlasUv;
  varying float vFacing;
  varying float vHover;

  const float PI = 3.14159265;
  const float HALF_PI = 1.57079633;

  void main() {
    float id = float(gl_InstanceID);
    float hover = (abs(id - uHoverId) < 0.5 ? uHoverT : 0.0) + (abs(id - uPrevId) < 0.5 ? uPrevT : 0.0);
    vHover = hover;
    vUv = uv;

    vec2 cell = vec2(mod(aCell, uAtlasGrid.x), floor(aCell / uAtlasGrid.x));
    vec2 inner = mix(uInset, 1.0 - uInset, uv);
    // Canvas row 0 is at the top; the texture is flipped (flipY).
    vAtlasUv = vec2((cell.x + inner.x) / uAtlasGrid.x, 1.0 - (cell.y + 1.0 - inner.y) / uAtlasGrid.y);

    float latC = mod(aLat + uOffset + HALF_PI, PI) - HALF_PI;
    float scale = (1.0 + hover * 0.04) * uReveal;
    float lat = clamp(latC + position.y * scale / uRadius, -HALF_PI, HALF_PI);
    float lon = aLon + position.x * scale / uRadius;

    float r = uRadius + 0.004 + hover * 0.12;
    vec3 dir = vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon));
    vec4 world = modelMatrix * vec4(dir * r, 1.0);

    vec3 n = normalize(mat3(modelMatrix) * dir);
    vFacing = dot(n, normalize(cameraPosition - world.xyz));

    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const cardFragmentShader = /* glsl */ `
  uniform sampler2D uMap;

  varying vec2 vUv;
  varying vec2 vAtlasUv;
  varying float vFacing;
  varying float vHover;

  void main() {
    // Antialiased hard edges (alphaToCoverage), no rounded corners.
    vec2 q = abs(vUv - 0.5) - 0.5;
    float d = max(q.x, q.y);
    float alpha = 1.0 - smoothstep(-fwidth(d), fwidth(d), d);
    if (alpha < 0.01) discard;

    vec3 col = texture2D(uMap, vAtlasUv).rgb;
    // Gentle falloff into the (white) background only at the very rim of the sphere.
    col = mix(vec3(1.0), col, mix(0.35, 1.0, smoothstep(0.0, 0.35, vFacing)));
    col *= 1.0 + vHover * 0.08;

    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

export type SharedUniforms = {
  uOffset: THREE.IUniform<number>;
  uReveal: THREE.IUniform<number>;
};

export type CardUniforms = SharedUniforms & {
  uHoverId: THREE.IUniform<number>;
  uHoverT: THREE.IUniform<number>;
  uPrevId: THREE.IUniform<number>;
  uPrevT: THREE.IUniform<number>;
};

/** One material for every card: geometry is instanced, covers come from the atlas. */
export function createCardMaterial(opts: {
  atlas: THREE.Texture;
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  radius: number;
  shared: SharedUniforms;
}) {
  const uniforms = {
    uMap: { value: opts.atlas },
    uRadius: { value: opts.radius },
    uAtlasGrid: { value: new THREE.Vector2(opts.cols, opts.rows) },
    uInset: { value: new THREE.Vector2(1.5 / opts.cellW, 1.5 / opts.cellH) },
    uHoverId: { value: -1 },
    uHoverT: { value: 0 },
    uPrevId: { value: -1 },
    uPrevT: { value: 0 },
    // Shared by reference with the grid → one write moves both.
    uOffset: opts.shared.uOffset,
    uReveal: opts.shared.uReveal,
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: cardVertexShader,
    fragmentShader: cardFragmentShader,
    uniforms,
    side: THREE.FrontSide,
    alphaToCoverage: true,
  });
  return { material, uniforms: uniforms as CardUniforms };
}

/** Light theme: white page and globe, dark grid lines. */
export const BG_COLOR = "#ffffff";
export const GLOBE_COLOR = "#ffffff";
export const GRID_COLOR = "#000000";
export const GRID_OPACITY = 0.12;

/** Grid parallels: position = (lat, lon, 0), slid by uOffset like the cards. */
export function createParallelMaterial(radius: number, shared: SharedUniforms) {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      uniform float uRadius;
      uniform float uOffset;
      const float PI = 3.14159265;
      const float HALF_PI = 1.57079633;
      void main() {
        float lat = mod(position.x + uOffset + HALF_PI, PI) - HALF_PI;
        float lon = position.y;
        vec3 p = uRadius * vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity);
      }
    `,
    uniforms: {
      uRadius: { value: radius },
      uOpacity: { value: GRID_OPACITY },
      uColor: { value: new THREE.Color(GRID_COLOR) },
      uOffset: shared.uOffset,
    },
    transparent: true,
    depthWrite: false,
  });
}
