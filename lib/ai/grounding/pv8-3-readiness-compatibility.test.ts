import { describe, expect, it } from "vitest";
import { decideAnswerability } from "./answerability/answerability-decider";
import { extractEvidenceCapabilities } from "./capabilities/evidence-capability-extractor";
import { executeCalculationPlan } from "./calculation/deterministic-calculation-executor";
import { extractRequestRequirements } from "./requirements/request-requirement-extractor";
import { buildCalculationContract } from "./task-output";
import type { ValidatedEvidenceUnit } from "./evidence-units/validated-evidence-unit";

const subjectId = "pv8-3-compatibility";
const topicId = "bounded-calculations";

function run(question: string, content: string) {
  const requestRequirements = extractRequestRequirements({
    requestId: "compatibility-request",
    question,
    subjectId,
    topicId,
    recentMessages: [],
  });
  const evidenceCapabilities = extractEvidenceCapabilities({
    chunks: [{
      resourceChunkId: "compatibility-chunk",
      sourceLabel: "SOURCE_1",
      subjectId,
      topicId,
      title: "Calculation method card",
      content,
    }],
  });
  return decideAnswerability({ requestRequirements, evidenceCapabilities });
}

function expectExecutable(question: string, content: string, expected: number) {
  const decision = run(question, content);
  expect(decision.classification).toBe("SUPPORTED");
  expect(decision.calculationReadiness?.status).toBe("READY");
  const contract = decision.calculationReadiness!.contract;
  expect(contract.quantities.every((quantity) =>
    quantity.origin === "GIVEN_INPUT" && quantity.authority === "REQUEST_EXPLICIT_OPERAND"
  )).toBe(true);
  expect(contract.authorisedMethods.length).toBeGreaterThan(0);
  expect(contract.calculationPlan.finalTarget).toBeTruthy();
  const first = executeCalculationPlan(contract);
  const second = executeCalculationPlan(contract);
  expect(second).toEqual(first);
  expect(first.ok).toBe(true);
  if (first.ok) expect(first.trace.finalResult).toBeCloseTo(expected);
  const selectedMethodAuthorities = decision.validatedEvidenceUnits.flatMap(
    (unit) => unit.methodAuthorities ?? []
  );
  expect(selectedMethodAuthorities.length).toBeGreaterThan(0);
  expect(
    selectedMethodAuthorities.every((authority) =>
      decision.requirementResults.some((result) =>
        result.supportingCapabilityIds.includes(authority.capabilityId)
      )
    )
  ).toBe(true);
  return { contract, decision };
}

describe("PV8-3 Iteration 5 readiness compatibility", () => {
  it("fails closed on malformed quoted evidence without reparsing broader source text", () => {
    const requestRequirements = extractRequestRequirements({
      requestId: "adapter-boundary",
      question: "Calculate 20 percent of 500.",
      subjectId,
      topicId,
      recentMessages: [],
    });
    const unit: ValidatedEvidenceUnit = {
      id: "validated-unit",
      sourceLabel: "SOURCE_1",
      resourceChunkId: "chunk-1",
      capabilityIds: ["method-1"],
      supportsRequirementIds: ["req-1"],
      quotedEvidence: "Percentage of an amount uses rate divided by 100 multiplied by the base.",
      evidenceSpans: [{ text: "Percentage of an amount uses rate divided by 100 multiplied by the base.", startOffset: 0, endOffset: 76 }],
      allowedUses: ["CALCULATE"],
      methodAuthorities: [{
        kind: "PERCENTAGE_OF",
        capabilityId: "method-1",
        sourceLabel: "SOURCE_1",
        resourceChunkId: "chunk-1",
      }],
    };
    const authorized = buildCalculationContract([unit], { requestRequirements });
    expect(authorized.authorisedMethods).toHaveLength(1);

    for (const quotedEvidence of [undefined, null, "", "   ", 42]) {
      const malformed = {
        ...unit,
        quotedEvidence,
        content: "Percentage of an amount uses rate divided by 100 multiplied by the base.",
        sourceContent: "Percentage of an amount uses rate divided by 100 multiplied by the base.",
      } as unknown as ValidatedEvidenceUnit;
      expect(() => buildCalculationContract([malformed], { requestRequirements })).not.toThrow();
      expect(
        buildCalculationContract([malformed], { requestRequirements }).authorisedMethods
      ).toEqual([]);
    }

    const typedAuthorityWithNonMagicQuote = {
      ...unit,
      quotedEvidence: "Apply the validated operation to the supplied values.",
    };
    expect(
      buildCalculationContract([typedAuthorityWithNonMagicQuote], { requestRequirements })
        .authorisedMethods
    ).toHaveLength(1);
  });

  const ratioCases = [
    ["Use the ratio boys:girls = 2:3 to share 25 learners.", "For boys:girls = 2:3 and total learners 25, total parts are 5. Divide by total parts, then multiply by each labelled part.", 15],
    ["For boys to girls in the ratio 2 to 3, find each group from 25 learners.", "Ratio method: add 2 + 3 = 5 parts. Divide 25 by 5, then multiply by each labelled part.", 15],
    ["Work out boys and girls if 25 learners are split in ratio 2:3.", "Boys and girls use ratio 2:3. Share the total by dividing by 5 total parts and multiplying by each part.", 15],
    ["Use the ratio cats:dogs = 1:4 to share 30 animals.", "Cats:dogs = 1:4. Add ratio parts, divide the total by total parts, and multiply by each labelled part.", 24],
    ["Use the ratio red:blue = 3:2 to share 40 counters.", "Red:blue = 3:2. Share by total parts: divide the total and multiply by each ratio part.", 16],
    ["For pens to books in the ratio 2 to 5, find each group from 49 items.", "Pens to books are in ratio 2:5. Divide the total by 7 parts and multiply by each labelled part.", 35],
    ["Work out tea and coffee if 36 cups are split in ratio 1:2.", "Tea and coffee use ratio 1:2. Divide the total by 3 parts and multiply by each group part.", 24],
    ["Use the ratio adults:children = 5:3 to share 64 tickets.", "Adults:children = 5:3. Divide the total by 8 total parts, then multiply by each labelled part.", 24],
  ] as const;

  for (const [question, evidence, expected] of ratioCases) {
    it(`builds an authorised ratio allocation plan: ${question}`, () => {
      const { contract } = expectExecutable(question, evidence, expected);
      expect(contract.quantities.map((quantity) => quantity.role)).toEqual([
        "ratioPartValue", "ratioPartValue", "quantityValue",
      ]);
      expect(contract.authorisedMethods).toHaveLength(2);
      expect(contract.authorisedMethods.every((method) => method.operation === "RATIO_ALLOCATE")).toBe(true);
    });
  }

  const percentageCases = [
    ["Show how a 20 percent discount on 500 gives the sale price.", "A percentage discount reduces the original price. Calculate the discount as rate divided by 100 times the original, then subtract it.", 400, 2],
    ["Explain how a 10 percent increase on 80 gives the new value.", "A percentage increase adds to the original value. Calculate rate divided by 100 times the original, then add it.", 88, 2],
    ["Show how 15 percent of 200 gives the result.", "A percentage-of calculation multiplies the base by the percentage rate divided by 100.", 30, 1],
    ["Calculate a 25 percent discount on 120 to find the sale price.", "For a percentage discount, find the percentage amount and subtract it from the original price.", 90, 2],
    ["Calculate a 5 percent increase on 300 to find the new value.", "For a percentage increase, find the percentage amount and add it to the original value.", 315, 2],
    ["Calculate 40 percent of 50.", "Percentage of an amount is rate divided by 100 multiplied by the base amount.", 20, 1],
    ["Work out a 12.5 percent discount on 80 to find the sale price.", "A discount uses the percentage amount and subtracts it from the original value.", 70, 2],
    ["Work out 2.5 percent of 400.", "Percentage of an amount uses the rate over 100 multiplied by the base.", 10, 1],
  ] as const;

  for (const [question, evidence, expected, methodCount] of percentageCases) {
    it(`builds an authorised percentage plan: ${question}`, () => {
      const { contract } = expectExecutable(question, evidence, expected);
      expect(contract.quantities.map((quantity) => quantity.role)).toEqual(["rateValue", "originalValue"]);
      expect(contract.authorisedMethods).toHaveLength(methodCount);
      expect(contract.authorisedMethods[0]?.inputQuantityKeys).toEqual([
        "percentage:rate", "percentage:base",
      ]);
    });
  }

  it.each([
    ["Use ratio 2:3 to share the learners.", "Ratio 2:3 uses total parts."],
    ["Share 25 learners in a ratio.", "Add ratio parts, divide the total and multiply."],
    ["Calculate a 20 percent discount.", "A percentage discount subtracts a percentage amount."],
    ["Calculate the discount on 500.", "A percentage discount subtracts a percentage amount."],
    ["Calculate 20 percent of 500.", "This source only explains percentage increase."],
    ["Use the ratio red:blue = 2:3 to share 25 counters.", "A separate worked example uses ratio 2:3 and total 25 but gives only a reference result."],
    ["Calculate a 20 percent discount on 500.", "A reference answer says 400 without a percentage method."],
    ["Use the ratio boys:girls = 2:3 to share 25 learners.", "Conflicting ratios 2:3 and 3:2 are both stated for boys and girls."],
  ])("fails closed for incomplete or unauthorized compatibility case: %s", (question, evidence) => {
    expect(run(question, evidence).classification).toBe("INSUFFICIENT_CONTEXT");
  });
});
