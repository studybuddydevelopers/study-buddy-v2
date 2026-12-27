import { describe, expect, it } from "vitest";
import { progressPayload } from "./progress-payload";

const rows = [{ id: "a" }, { id: "b" }];
const initial = { a: "First", b: "" };

describe("mock exam autosave", () => {
  it("skips unchanged answers and compares values as stored", () => {
    expect(progressPayload(rows, { ...initial, a: " First  " }, initial)).toEqual([]);
  });

  it("sends only edits, including clearing a previously saved answer", () => {
    const sent = { ...initial, b: "second " };
    expect(progressPayload(rows, sent, initial)).toEqual([{ answerId: "b", userAnswer: "second" }]);
    const duringSave = { ...sent, a: "" };
    expect(progressPayload(rows, duringSave, sent)).toEqual([{ answerId: "a", userAnswer: "" }]);
  });

  it("resends even reverted values on manual save or after an uncertain write", () => {
    expect(progressPayload(rows, initial, null)).toEqual([
      { answerId: "a", userAnswer: "First" }, { answerId: "b", userAnswer: "" },
    ]);
  });
});
