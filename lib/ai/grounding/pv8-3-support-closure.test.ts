import { describe, expect, it } from "vitest";
import { decideAnswerability } from "./answerability/answerability-decider";
import { extractEvidenceCapabilities } from "./capabilities/evidence-capability-extractor";
import type { AuthorizedEvidenceChunk } from "./capabilities/types";
import { buildValidatedEvidenceUnits } from "./evidence-units/validated-evidence-unit";
import { extractRequestRequirements } from "./requirements/request-requirement-extractor";

const subjectId = "pv8-3-support-closure";
const topicId = "typed-calculations";

function chunk(
  resourceChunkId: string,
  sourceLabel: string,
  content: string
): AuthorizedEvidenceChunk {
  return { resourceChunkId, sourceLabel, subjectId, topicId, content };
}

function decide(question: string, chunks: AuthorizedEvidenceChunk[]) {
  const requestRequirements = extractRequestRequirements({
    requestId: "support-closure",
    question,
    subjectId,
    topicId,
    recentMessages: [],
  });
  const evidenceCapabilities = extractEvidenceCapabilities({ chunks });
  return {
    requestRequirements,
    evidenceCapabilities,
    decision: decideAnswerability({ requestRequirements, evidenceCapabilities }),
  };
}

describe("PV8-3 Iteration 8 typed support closure", () => {
  it("selects the typed percentage method without unrelated same-source capabilities", () => {
    const result = decide("Calculate 40 percent of 50.", [
      chunk(
        "method",
        "SOURCE_1",
        "Percentage of an amount is rate divided by 100 multiplied by the base amount. An unrelated reference value is 900."
      ),
    ]);
    const method = result.evidenceCapabilities[0]!.methods.find(
      (candidate) => candidate.calculationMethodKind === "PERCENTAGE_OF"
    )!;

    expect(result.decision.classification).toBe("SUPPORTED");
    expect(result.decision.requirementResults[0]?.supportingCapabilityIds).toEqual([
      method.id,
    ]);
    expect(result.decision.validatedEvidenceUnits).toHaveLength(1);
    expect(result.decision.validatedEvidenceUnits[0]?.methodAuthorities).toEqual([
      expect.objectContaining({
        kind: "PERCENTAGE_OF",
        capabilityId: method.id,
      }),
    ]);
    expect(result.decision.calculationReadiness?.status).toBe("READY");
  });

  it("preserves same-span method and operand capabilities by capability identity", () => {
    const evidenceCapabilities = extractEvidenceCapabilities({
      chunks: [
        chunk(
          "same-span",
          "SOURCE_1",
          "Percentage of an amount is rate divided by 100 multiplied by the base amount."
        ),
      ],
    });
    const capability = evidenceCapabilities[0]!;
    const method = capability.methods.find(
      (candidate) => candidate.calculationMethodKind === "PERCENTAGE_OF"
    )!;
    const numeric = capability.numericValues[0]!;

    const units = buildValidatedEvidenceUnits({
      evidenceCapabilities,
      supportRefs: [
        { requirementId: "req-1", capabilityId: method.id, allowedUses: ["CALCULATE"] },
        { requirementId: "req-1", capabilityId: numeric.id, allowedUses: ["CALCULATE"] },
      ],
    });

    expect(units.map((unit) => unit.capabilityIds[0])).toEqual([
      method.id,
      numeric.id,
    ]);
    expect(units[0]?.methodAuthorities?.[0]?.capabilityId).toBe(method.id);
  });

  it("retains required capabilities from separate sources and excludes irrelevant evidence", () => {
    const evidenceCapabilities = extractEvidenceCapabilities({
      chunks: [
        chunk("method", "SOURCE_A", "Percentage of an amount is rate divided by 100 multiplied by the base."),
        chunk("operand-a", "SOURCE_B", "The original value is 500."),
        chunk("operand-b", "SOURCE_C", "The percentage rate is 20 percent."),
        chunk("irrelevant", "SOURCE_D", "An unrelated reference value is 900."),
      ],
    });
    const method = evidenceCapabilities[0]!.methods.find(
      (candidate) => candidate.calculationMethodKind === "PERCENTAGE_OF"
    )!;
    const operandA = evidenceCapabilities[1]!.numericValues[0]!;
    const operandB = evidenceCapabilities[2]!.numericValues[0]!;

    const units = buildValidatedEvidenceUnits({
      evidenceCapabilities,
      supportRefs: [method, operandA, operandB].map((capability) => ({
        requirementId: "req-1",
        capabilityId: capability.id,
        allowedUses: ["CALCULATE"] as const,
      })),
    });

    expect(units.map((unit) => unit.sourceLabel)).toEqual([
      "SOURCE_A",
      "SOURCE_B",
      "SOURCE_C",
    ]);
    expect(units.some((unit) => unit.sourceLabel === "SOURCE_D")).toBe(false);
  });

  it("deduplicates equivalent selected method references without losing authority", () => {
    const result = decide("Calculate 20 percent of 500.", [
      chunk("method-a", "SOURCE_A", "Percentage of an amount is rate divided by 100 multiplied by the base."),
      chunk("method-b", "SOURCE_B", "Percentage-of uses the percentage rate over 100 times the base."),
    ]);

    expect(result.decision.classification).toBe("SUPPORTED");
    expect(result.decision.validatedEvidenceUnits).toHaveLength(1);
    expect(result.decision.validatedEvidenceUnits[0]?.methodAuthorities).toHaveLength(1);
  });

  it("fails closed when the required typed method is missing or incompatible", () => {
    expect(
      decide("Calculate 20 percent of 500.", [
        chunk("missing", "SOURCE_1", "The values supplied are 20 and 500."),
      ]).decision.classification
    ).toBe("INSUFFICIENT_CONTEXT");

    expect(
      decide("Calculate 20 percent of 500.", [
        chunk("wrong", "SOURCE_1", "A percentage discount subtracts the percentage amount from the original value."),
      ]).decision.classification
    ).toBe("INSUFFICIENT_CONTEXT");
  });
});
