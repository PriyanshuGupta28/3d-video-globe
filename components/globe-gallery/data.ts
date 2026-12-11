/** "plain" shows the image as-is (full bleed); the others paint a website mock around it. */
export type CoverLayout = "hero" | "split" | "editorial" | "cinema" | "poster" | "plain";

export type GalleryItem = {
  /** Brand shown in the fake site's nav bar. */
  brand: string;
  /** Big headline of the fake site. */
  title: string;
  /** Supporting line under the headline. */
  line: string;
  /** Category, shown in the hover cursor. */
  tag: string;
  /** Photo (from /public) used inside the cover. */
  image: string;
  layout: CoverLayout;
  /** Background, foreground (text), accent. */
  palette: [bg: string, fg: string, accent: string];
};

const img = (n: number) => `/gallery/${String(n).padStart(2, "0")}.jpg`;

export const GALLERY_ITEMS: GalleryItem[] = [
  // Wallpapers (shown full bleed)
  { brand: "Sea Arches", title: "Sea Arches", line: "", tag: "Wallpaper", image: img(25), layout: "plain", palette: ["#000000", "#ffffff", "#ffffff"] },
  { brand: "Wallpaper 02", title: "Wallpaper 02", line: "", tag: "Wallpaper", image: img(26), layout: "plain", palette: ["#000000", "#ffffff", "#ffffff"] },
  { brand: "Wallpaper 03", title: "Wallpaper 03", line: "", tag: "Wallpaper", image: img(27), layout: "plain", palette: ["#000000", "#ffffff", "#ffffff"] },
  { brand: "Night Drive", title: "Night Drive", line: "", tag: "Wallpaper", image: img(28), layout: "plain", palette: ["#000000", "#ffffff", "#ffffff"] },
  { brand: "Wallpaper 05", title: "Wallpaper 05", line: "", tag: "Wallpaper", image: img(29), layout: "plain", palette: ["#000000", "#ffffff", "#ffffff"] },
  { brand: "Wallpaper 06", title: "Wallpaper 06", line: "", tag: "Wallpaper", image: img(30), layout: "plain", palette: ["#000000", "#ffffff", "#ffffff"] },
  { brand: "Wallpaper 07", title: "Wallpaper 07", line: "", tag: "Wallpaper", image: img(31), layout: "plain", palette: ["#000000", "#ffffff", "#ffffff"] },
  { brand: "Lookout", title: "Lookout", line: "", tag: "Wallpaper", image: img(32), layout: "plain", palette: ["#000000", "#ffffff", "#ffffff"] },
  { brand: "Wallpaper 09", title: "Wallpaper 09", line: "", tag: "Wallpaper", image: img(33), layout: "plain", palette: ["#000000", "#ffffff", "#ffffff"] },
  { brand: "Wallpaper 10", title: "Wallpaper 10", line: "", tag: "Wallpaper", image: img(34), layout: "plain", palette: ["#000000", "#ffffff", "#ffffff"] },
];

/**
 * Items currently placed on the globe: just the wallpapers, repeated.
 * Swap the filter to bring the website covers back.
 */
export const ACTIVE_ITEMS: GalleryItem[] = GALLERY_ITEMS.filter((i) => i.layout === "plain");
