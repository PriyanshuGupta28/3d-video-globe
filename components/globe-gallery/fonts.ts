import { Anton, Instrument_Serif, Inter } from "next/font/google";

// Fonts used when painting the card covers onto canvases.
// Cover-only fonts are not preloaded: they download only if a website-style
// cover is actually painted (fontsReady), so wallpaper-only galleries skip them.
export const display = Anton({ weight: "400", subsets: ["latin"], display: "block", preload: false });
export const serif = Instrument_Serif({ weight: "400", subsets: ["latin"], display: "block", preload: false });
export const sans = Inter({ subsets: ["latin"], display: "block" });

export const FONT = {
  display: display.style.fontFamily,
  serif: serif.style.fontFamily,
  sans: sans.style.fontFamily,
};

let ready: Promise<unknown> | null = null;

/** Resolves once every cover font can be drawn on a canvas. */
export function fontsReady() {
  ready ??= Promise.all([
    document.fonts.load(`400 64px ${FONT.display}`),
    document.fonts.load(`400 64px ${FONT.serif}`),
    document.fonts.load(`400 16px ${FONT.sans}`),
    document.fonts.load(`600 16px ${FONT.sans}`),
    document.fonts.load(`800 64px ${FONT.sans}`),
  ]);
  return ready;
}
