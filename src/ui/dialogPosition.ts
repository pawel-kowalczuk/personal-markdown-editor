// Position of movable dialogs (Settings) inside the application window. All values are CSS
// pixels of the WebView, so system scaling (DPI, Retina) is already taken into account.

export interface Box {
  left: number;
  top: number;
}

/** Minimal distance between a dialog and the window edges. */
export const EDGE = 8;
/** Vertical space kept free around the tallest dialog content (matches max-height in CSS). */
export const V_MARGIN = 24;

/**
 * Default position: centred horizontally and vertically. The vertical centre uses the
 * height of the reference content (the tallest page, "Kolory"), so the top edge stays put
 * when pages of different heights are shown.
 */
export function centeredPosition(win: { w: number; h: number }, size: { w: number; refH: number }): Box {
  return clampPosition({ left: (win.w - size.w) / 2, top: (win.h - size.refH) / 2 }, win, { w: size.w, h: size.refH });
}

/** Keeps the whole dialog inside the window (with EDGE px margin); small windows pin it to the top-left margin. */
export function clampPosition(p: Box, win: { w: number; h: number }, size: { w: number; h: number }): Box {
  const maxLeft = Math.max(EDGE, win.w - size.w - EDGE);
  const maxTop = Math.max(EDGE, win.h - size.h - EDGE);
  return { left: Math.round(Math.min(Math.max(EDGE, p.left), maxLeft)), top: Math.round(Math.min(Math.max(EDGE, p.top), maxTop)) };
}

/** Max height for a dialog whose top edge is fixed: it never extends below the window. */
export function maxDialogHeight(winH: number, top: number): number {
  return Math.max(120, Math.min(winH - 2 * V_MARGIN, winH - top - EDGE));
}
