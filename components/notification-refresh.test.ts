import { expect, it } from "vitest";
import { needsCountRefresh } from "./notification-refresh";

it("coalesces overlapping focus and visibility events without polling hidden tabs", () => {
  expect(needsCountRefresh(false, false, null, 0)).toBe(false);
  expect(needsCountRefresh(true, false, null, 0)).toBe(true);
  expect(needsCountRefresh(true, true, null, 1)).toBe(false);
  expect(needsCountRefresh(true, false, 2, 100)).toBe(false);
  expect(needsCountRefresh(true, false, 2, 60_000)).toBe(true);
});
