import { describe, expect, it } from "vitest";
import { frameWaitMs, queueWaitMs } from "./polling";

describe("read-aloud polling", () => {
  it("slows idle claims in steps and stays responsive after a claim", () => {
    expect([1, 10, 11, 30, 31, 2000, 1].map(queueWaitMs))
      .toEqual([300, 300, 600, 600, 1000, 1000, 300]);
  });

  it("backs off only after several empty opening reads", () => {
    expect([1, 10, 11, 20, 21, 2000].map(n => frameWaitMs(false, n)))
      .toEqual([150, 150, 300, 300, 500, 500]);
    expect(frameWaitMs(true, 1)).toBe(500);
  });
});
