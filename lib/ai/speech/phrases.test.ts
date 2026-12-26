import { describe, expect, it } from "vitest";
import { speechPhrases } from "./phrases";

describe("read-aloud phrases", () => {
  it("starts with a complete short sentence and preserves prices in later ones", () => {
    const text = "Welcome to Study Buddy. The mango costs 200 naira. Two oranges cost 400 naira.";
    expect(speechPhrases(text)).toEqual([
      "Welcome to Study Buddy.",
      "The mango costs 200 naira.",
      "Two oranges cost 400 naira.",
    ]);
  });

  it("finds an early clause in a long opening sentence and keeps every word", () => {
    const text = "Add the prices first, then subtract the price of the mango from the total before checking your answer.";
    const parts = speechPhrases(text);
    expect(parts[0]).toBe("Add the prices first,");
    expect(parts.join(" ")).toBe(text);
  });

  it("bounds an opening sentence even when it has no clause break", () => {
    const text = "The number of mangoes in a tray can be calculated by dividing the number of mangoes by the number of trays.";
    const parts = speechPhrases(text);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts[0].split(" ")).toHaveLength(10);
    expect(parts.join(" ")).toBe(text);
  });
});
