import { describe, expect, it } from "vite-plus/test";

import { dragDropIndex, dragRowShift, moveListItem } from "./listReorder.ts";

describe("drag reordering", () => {
  it("passes a neighbour only once the drag covers half of it", () => {
    const heights = [40, 60, 40];
    expect(dragDropIndex(heights, 0, 29)).toBe(0);
    expect(dragDropIndex(heights, 0, 30)).toBe(1);
    expect(dragDropIndex(heights, 0, 500)).toBe(2);
    expect(dragDropIndex(heights, 2, -29)).toBe(2);
    expect(dragDropIndex(heights, 2, -30)).toBe(1);
    expect(dragDropIndex([40, 0, 40], 0, 500)).toBe(0);
  });

  it("slides the rows between the lift and the drop aside", () => {
    expect([0, 1, 2, 3].map((index) => dragRowShift(index, 0, 2, 40))).toEqual([0, -40, -40, 0]);
    expect([0, 1, 2, 3].map((index) => dragRowShift(index, 3, 1, 40))).toEqual([0, 40, 40, 0]);
  });

  it("moves an item and leaves out-of-range moves alone", () => {
    expect(moveListItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveListItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveListItem(["a", "b"], 0, 5)).toEqual(["a", "b"]);
  });
});
