import * as THREE from "three";
import type { GalleryItem } from "./data";
import { FONT, fontsReady } from "./fonts";

/** Cover resolution. Aspect matches the card (4 × 3 grid cells). */
const W = 1024;
const H = 768;

type Ctx = CanvasRenderingContext2D;

/** Size of one cover inside the atlas (downscaled from the W×H painting). */
export const CELL_W = 512;
export const CELL_H = 384;
/** Keep the atlas within the 4096px texture limit of most GPUs. */
const MAX_ATLAS = 4096;

/** Paints a website-style cover (nav, headline, photo) for a gallery item. */
async function paintCover(item: GalleryItem): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = item.palette[0];
  ctx.fillRect(0, 0, W, H);
  const photo = new Image();
  photo.decoding = "async";
  photo.src = item.image;
  try {
    await Promise.all([photo.decode(), fontsReady()]);
    LAYOUTS[item.layout](ctx, item, photo);
  } catch {
    /* keep the flat background if the photo fails */
  }
  return canvas;
}

/**
 * Wallpaper ("plain") covers have no text, so they skip font loading and the
 * full-size paint: the image is decoded, cropped (object-fit: cover) and
 * resized to the atlas cell off the main thread by createImageBitmap.
 */
async function decodePlain(item: GalleryItem): Promise<ImageBitmap | null> {
  try {
    const blob = await (await fetch(item.image)).blob();
    const full = await createImageBitmap(blob);
    const s = Math.max(CELL_W / full.width, CELL_H / full.height);
    const sw = CELL_W / s;
    const sh = CELL_H / s;
    const cell = await createImageBitmap(full, (full.width - sw) / 2, (full.height - sh) / 2, sw, sh, {
      resizeWidth: CELL_W,
      resizeHeight: CELL_H,
      resizeQuality: "high",
    });
    full.close();
    return cell;
  } catch {
    return null; // leave the cell black if the image fails
  }
}

export type CoverAtlas = {
  texture: THREE.CanvasTexture;
  cols: number;
  rows: number;
  /** Resolves once every cover is painted and the atlas uploaded. */
  ready: Promise<void>;
};

/**
 * Packs every cover into one texture, so all cards render in a single
 * instanced draw call. Uploaded to the GPU once, after all covers are painted.
 */
export function createCoverAtlas(items: GalleryItem[]): CoverAtlas {
  const cols = Math.min(Math.floor(MAX_ATLAS / CELL_W), Math.ceil(Math.sqrt(items.length * 1.5)));
  const rows = Math.ceil(items.length / cols);
  const canvas = document.createElement("canvas");
  canvas.width = cols * CELL_W;
  canvas.height = rows * CELL_H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  const ready = Promise.all(
    items.map((item) => (item.layout === "plain" ? decodePlain(item) : paintCover(item))),
  ).then((covers) => {
    ctx.imageSmoothingQuality = "high";
    covers.forEach((c, i) => {
      if (!c) return;
      ctx.drawImage(c, (i % cols) * CELL_W, Math.floor(i / cols) * CELL_H, CELL_W, CELL_H);
      if (c instanceof ImageBitmap) c.close();
    });
    texture.needsUpdate = true;
  });

  return { texture, cols, rows, ready };
}

const LAYOUTS: Record<GalleryItem["layout"], (ctx: Ctx, item: GalleryItem, photo: HTMLImageElement) => void> = {
  /** The image itself, cropped to the card like `object-fit: cover`. */
  plain(ctx, _item, photo) {
    cover(ctx, photo, 0, 0, W, H);
  },

  /** Full-bleed photo, nav on top, huge condensed headline bottom-left. */
  hero(ctx, item, photo) {
    const [, fg, accent] = item.palette;
    cover(ctx, photo, 0, 0, W, H);
    shade(ctx, 0, H * 0.35, W, H, "rgba(0,0,0,0)", "rgba(0,0,0,0.7)");
    shade(ctx, 0, 0, W, 120, "rgba(0,0,0,0.35)", "rgba(0,0,0,0)");
    nav(ctx, item.brand, fg, 0.85);
    ctx.fillStyle = fg;
    const size = fitLines(ctx, item.title.toUpperCase(), `400 {s}px ${FONT.display}`, W - 96, 190, 2);
    drawLines(ctx, size.lines, 48, H - 70 - (size.lines.length - 1) * size.lineHeight, size.lineHeight);
    ctx.font = `400 18px ${FONT.sans}`;
    ctx.globalAlpha = 0.8;
    ctx.fillText(item.line, 50, H - 32);
    ctx.globalAlpha = 1;
    pill(ctx, W - 200, H - 64, 152, 40, accent, "#000", "Explore →", true);
  },

  /** Text column on a solid colour, photo filling the right side. */
  split(ctx, item, photo) {
    const [bg, fg, accent] = item.palette;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    cover(ctx, photo, W * 0.48, 0, W * 0.52, H);
    nav(ctx, item.brand, fg, 0.9, W * 0.48);
    ctx.fillStyle = fg;
    const size = fitLines(ctx, item.title, `400 {s}px ${FONT.serif}`, W * 0.4, 104, 4);
    drawLines(ctx, size.lines, 44, 230, size.lineHeight);
    const y = 230 + size.lines.length * size.lineHeight;
    ctx.font = `400 19px ${FONT.sans}`;
    ctx.globalAlpha = 0.7;
    wrap(ctx, item.line, 44, y + 6, W * 0.36, 28);
    ctx.globalAlpha = 1;
    pill(ctx, 44, H - 110, 170, 48, accent, bg, "Shop now", true);
    ctx.font = `600 15px ${FONT.sans}`;
    ctx.fillStyle = fg;
    ctx.fillText("Learn more →", 236, H - 80);
  },

  /** Light editorial page: giant word-mark across the top, photo band below. */
  editorial(ctx, item, photo) {
    const [bg, fg, accent] = item.palette;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    nav(ctx, item.brand, fg, 0.9);
    ctx.fillStyle = fg;
    const word = item.title.toUpperCase();
    let s = 400;
    ctx.font = `400 ${s}px ${FONT.display}`;
    s = Math.floor((s * (W - 64)) / ctx.measureText(word).width);
    s = Math.min(s, 260);
    ctx.font = `400 ${s}px ${FONT.display}`;
    ctx.fillText(word, 32, 90 + s * 0.88);
    const top = 120 + s * 0.95;
    cover(ctx, photo, 32, top, W - 64, H - top - 84);
    ctx.font = `400 17px ${FONT.sans}`;
    ctx.fillStyle = fg;
    ctx.fillText(item.line, 32, H - 44);
    ctx.fillStyle = accent;
    ctx.font = `600 15px ${FONT.sans}`;
    const t = "SHOP — 2025";
    ctx.fillText(t, W - 32 - ctx.measureText(t).width, H - 44);
  },

  /** Dark page, bold centred headline, a strip of photo crops below. */
  cinema(ctx, item, photo) {
    const [bg, fg, accent] = item.palette;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    nav(ctx, item.brand, fg, 0.75);
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    const size = fitLines(ctx, item.title, `800 {s}px ${FONT.sans}`, W - 180, 76, 2, -0.04);
    drawLines(ctx, size.lines, W / 2, 210, size.lineHeight, -0.04);
    ctx.font = `400 18px ${FONT.sans}`;
    ctx.globalAlpha = 0.6;
    ctx.fillText(item.line, W / 2, 210 + size.lines.length * size.lineHeight + 4);
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
    const n = 4;
    const gap = 14;
    const tw = (W - 80 - gap * (n - 1)) / n;
    const ty = H - 300;
    for (let i = 0; i < n; i++) {
      coverCrop(ctx, photo, 40 + i * (tw + gap), ty, tw, 230, i / (n - 1));
    }
    ctx.fillStyle = accent;
    ctx.fillRect(40, H - 42, 60, 4);
  },

  /** Poster: photo duotoned into the brand colour with a massive headline. */
  poster(ctx, item, photo) {
    const [bg, fg, accent] = item.palette;
    cover(ctx, photo, 0, 0, W, H);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(0,0,0,0.15)";
    ctx.fillRect(0, 0, W, H);
    nav(ctx, item.brand, fg, 0.9);
    ctx.fillStyle = fg;
    const size = fitLines(ctx, item.title.toUpperCase(), `400 {s}px ${FONT.display}`, W - 120, 200, 3);
    const blockH = size.lines.length * size.lineHeight;
    drawLines(ctx, size.lines, 60, (H - blockH) / 2 + size.lineHeight * 0.85, size.lineHeight);
    ctx.font = `400 18px ${FONT.sans}`;
    ctx.globalAlpha = 0.85;
    ctx.fillText(item.line, 62, H - 46);
    ctx.globalAlpha = 1;
    pill(ctx, W - 220, H - 76, 170, 46, accent, bg, "Get the app ↓", true);
  },
};

/* ───────────────────────── helpers ───────────────────────── */

function nav(ctx: Ctx, brand: string, color: string, alpha: number, width = W) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  ctx.font = `600 20px ${FONT.sans}`;
  ctx.fillText(brand, 44, 58);
  ctx.font = `400 15px ${FONT.sans}`;
  const links = ["Work", "About", "Journal", "Contact"];
  let x = width - 44;
  for (let i = links.length - 1; i >= 0; i--) {
    x -= ctx.measureText(links[i]).width;
    ctx.fillText(links[i], x, 56);
    x -= 30;
  }
  ctx.restore();
}

function pill(ctx: Ctx, x: number, y: number, w: number, h: number, bg: string, fg: string, label: string, filled: boolean) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  if (filled) {
    ctx.fillStyle = bg;
    ctx.fill();
  } else {
    ctx.strokeStyle = bg;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = filled ? fg : bg;
  ctx.font = `600 15px ${FONT.sans}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

/** Draw an image like CSS `object-fit: cover`. */
function cover(ctx: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  coverCrop(ctx, img, x, y, w, h, 0.5);
}

/** `object-fit: cover` with a horizontal focus point (0 = left, 1 = right). */
function coverCrop(ctx: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number, focusX: number) {
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s;
  const sh = h / s;
  const sx = (img.width - sw) * focusX;
  const sy = (img.height - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function shade(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, from: string, to: string) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, from);
  g.addColorStop(1, to);
  ctx.fillStyle = g;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
}

/** Pick the largest font size (≤ max) that wraps `text` into ≤ maxLines within maxW. */
function fitLines(ctx: Ctx, text: string, fontTpl: string, maxW: number, max: number, maxLines: number, tracking = 0) {
  for (let s = max; s > 12; s -= 4) {
    ctx.font = fontTpl.replace("{s}", String(s));
    setTracking(ctx, tracking * s);
    const lines = breakLines(ctx, text, maxW);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW)) {
      return { lines, lineHeight: s * 0.98 };
    }
  }
  return { lines: [text], lineHeight: 14 };
}

function drawLines(ctx: Ctx, lines: string[], x: number, y: number, lh: number, tracking = 0) {
  if (tracking) setTracking(ctx, tracking * lh);
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * lh));
  setTracking(ctx, 0);
}

function breakLines(ctx: Ctx, text: string, maxW: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const test = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(test).width > maxW) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function wrap(ctx: Ctx, text: string, x: number, y: number, maxW: number, lh: number) {
  breakLines(ctx, text, maxW).forEach((l, i) => ctx.fillText(l, x, y + i * lh));
}

function setTracking(ctx: Ctx, px: number) {
  // letterSpacing is supported in all evergreen browsers' canvas.
  (ctx as Ctx & { letterSpacing: string }).letterSpacing = `${px}px`;
}
