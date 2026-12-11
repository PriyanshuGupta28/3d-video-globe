/**
 * Input shared between DOM listeners (writers) and the R3F render loop
 * (reader). Kept outside React so input never causes re-renders.
 */
export const scrollState = {
  /** Accumulated wheel/touch delta since the last frame (px, + = scrolling down). */
  impulse: 0,
  /** Whether the pointer is over the page (for hover picking). */
  pointerInside: false,
};
