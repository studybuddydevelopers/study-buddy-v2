import { describe, expect, it } from "vitest";
import { extractEvidenceCapability } from "./capabilities/evidence-capability-extractor";
import { extractRequestRequirements } from "./requirements/request-requirement-extractor";

function lesson(content: string, subjectName = "Physics", topicTitle = "Mechanics") {
  return extractEvidenceCapability({
    subjectId: "subject-1", topicId: "topic-1", resourceChunkId: "chunk-1",
    sourceLabel: "SOURCE_1", content, subjectName, topicTitle,
  });
}

describe("context-aware symbol identities", () => {
  it.each([
    ["Physics", "Mechanics", "F", "force", "physics.mechanics.force"],
    ["Mathematics", "Logic", "F", "false", "mathematics.logic.false"],
    ["Physics", "Temperature", "F", "Fahrenheit", "physics.temperature.fahrenheit"],
    ["Physics", "Waves", "f", "frequency", "physics.waves.frequency"],
    ["Physics", "Mechanics", "m", "mass", "physics.mechanics.mass"],
    ["Mathematics", "Coordinate geometry", "m", "gradient", "mathematics.geometry.gradient"],
    ["Physics", "Mechanics", "a", "acceleration", "physics.mechanics.acceleration"],
  ])("identifies %s / %s / %s using the local declaration", (subject, topic, display, meaning, conceptId) => {
    const evidence = lesson(display + " means " + meaning + ".", subject, topic);
    expect(evidence.symbolDefinitions[0]?.binding).toMatchObject({ display, conceptId });
  });

  it.each(["F = ma", "F = m x a", "F = m × a", "F = a * m"])("binds %s without changing the notation", expression => {
    const formula = lesson("Force: " + expression + ". F is measured in N. m is measured in kg. a is measured in m/s².").formulas[0];
    expect(formula.identity).toMatchObject({
      formulaId: "physics.mechanics.newtons_second_law", display: expression,
      subjectId: "subject-1", topicId: "topic-1", ambiguousSymbols: [],
    });
    expect(formula.identity?.symbols).toEqual(expect.arrayContaining([
      { display: "F", quantityId: "force", conceptId: "physics.mechanics.force", unit: "N" },
      { display: "m", quantityId: "mass", conceptId: "physics.mechanics.mass", unit: "kg" },
      { display: "a", quantityId: "acceleration", conceptId: "physics.mechanics.acceleration", unit: "m/s²" },
    ]));
  });

  it("preserves the original letters but targets quantities instead of generic tokens", () => {
    const request = extractRequestRequirements({
      subjectId: "subject-1", topicId: "topic-1", requestId: "question",
      question: "State the formula for force. Give the units of F, m and a.",
    });
    expect(request.requirements[0].childRequirements?.slice(1).map(r =>
      [r.requiredSymbols?.[0], r.baseConcept?.baseConcept]
    )).toEqual([["F", "force"], ["m", "mass"], ["a", "acceleration"]]);
  });

  it("does not use the vocabulary to supply any missing evidence", () => {
    const evidence = lesson("F = ma.");
    expect(evidence.formulas[0].identity?.symbols).toHaveLength(3);
    expect(evidence.formulas[0].identity?.symbols.every(item => !item.unit)).toBe(true);
    expect(evidence.symbolDefinitions).toEqual([]);
    expect(lesson("F = ma.", "Mathematics", "Logic").formulas[0].identity?.symbols).toEqual([]);
    expect(lesson("F = ma.", "Physics", "Temperature").formulas[0].identity?.symbols).toEqual([]);
  });

  it("does not assign force or mass to unfamiliar letters just by spelling", () => {
    expect(lesson("F = m / a.").formulas[0].identity?.symbols).toEqual([]);
    expect(lesson("F = MA.").formulas[0].identity?.symbols).toEqual([]);
    expect(lesson("F = max.").formulas[0]?.identity?.formulaId).toBeUndefined();
  });

  it.each(["A means area in m².", "A means area in square metres.", "A means area. A is measured in m²."])(
    "binds the area concept and its evidence-backed unit separately: %s", definition => {
      const evidence = lesson("Pressure: P = F / A. " + definition);
      expect(evidence.formulas[0].identity?.ambiguousSymbols).toEqual([]);
      const area = evidence.formulas[0].identity?.symbols.find(item => item.display === "A");
      expect(area?.conceptId).toBe("physics.mechanics.area");
      expect(area?.unit).toBe(definition.includes("square") ? "square metres" : "m²");
    }
  );
});
