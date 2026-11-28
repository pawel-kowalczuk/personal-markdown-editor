// Settings dialog position: centring on the tallest page, keeping it inside the window.
import { describe, expect, it } from "vitest";
import { EDGE, V_MARGIN, centeredPosition, clampPosition, maxDialogHeight } from "../../src/ui/dialogPosition";

describe("dialog position", () => {
  it("centres horizontally and vertically on the reference (tallest) height", () => {
    expect(centeredPosition({ w: 1400, h: 900 }, { w: 1120, refH: 760 })).toEqual({ left: 140, top: 70 });
    // Small window (e.g. 1024×645 CI screen, max-width/max-height applied by CSS).
    expect(centeredPosition({ w: 1024, h: 645 }, { w: 984, refH: 597 })).toEqual({ left: 20, top: 24 });
  });

  it("keeps the whole dialog inside the window while dragging", () => {
    const win = { w: 1400, h: 900 };
    const size = { w: 1120, h: 500 };
    expect(clampPosition({ left: -300, top: -50 }, win, size)).toEqual({ left: EDGE, top: EDGE });
    expect(clampPosition({ left: 5000, top: 5000 }, win, size)).toEqual({ left: 1400 - 1120 - EDGE, top: 900 - 500 - EDGE });
    expect(clampPosition({ left: 100.4, top: 200.6 }, win, size)).toEqual({ left: 100, top: 201 });
  });

  it("pins a dialog larger than the window to the top-left margin", () => {
    expect(clampPosition({ left: 300, top: 300 }, { w: 800, h: 500 }, { w: 1120, h: 700 })).toEqual({ left: EDGE, top: EDGE });
  });

  it("re-clamps after the window shrinks (resize or a larger UI scale)", () => {
    const p = { left: 260, top: 300 };
    expect(clampPosition(p, { w: 1000, h: 700 }, { w: 900, h: 420 })).toEqual({ left: 1000 - 900 - EDGE, top: 700 - 420 - EDGE });
  });

  it("limits the height so a dialog with a fixed top never extends below the window", () => {
    expect(maxDialogHeight(900, 20)).toBe(900 - 2 * V_MARGIN);
    expect(maxDialogHeight(900, 600)).toBe(900 - 600 - EDGE);
    // At the centred position the tallest page fits without scrolling.
    const refH = 760;
    const top = centeredPosition({ w: 1400, h: 900 }, { w: 1120, refH }).top;
    expect(maxDialogHeight(900, top)).toBeGreaterThanOrEqual(refH);
  });
});
