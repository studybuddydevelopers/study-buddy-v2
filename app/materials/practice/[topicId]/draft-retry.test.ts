import { expect, it } from "vitest";
import { draftRetryMs } from "./draft-retry";

it("limits network and server retries and stops on permanent errors", () => {
  expect([1, 2, 3, 4, 5, 6].map(n => draftRetryMs(n)))
    .toEqual([2_000, 4_000, 8_000, 16_000, 32_000, null]);
  expect(draftRetryMs(2, 503)).toBe(4_000);
  expect(draftRetryMs(1, 408)).toBe(2_000);
  for (const status of [400, 401, 403, 404]) expect(draftRetryMs(1, status)).toBeNull();
});

it("honours longer rate-limit delays without overflowing a browser timer", () => {
  expect(draftRetryMs(2, 429, "60")).toBe(60_000);
  expect(draftRetryMs(2, 429, "1")).toBe(4_000);
  expect(draftRetryMs(2, 503, "invalid")).toBe(4_000);
  expect(draftRetryMs(1, 429, "999999999")).toBeNull();
});
