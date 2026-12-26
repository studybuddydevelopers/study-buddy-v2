import { describe, expect, it } from "vitest";
import { decideAnswerability } from "./answerability/answerability-decider";
import { extractEvidenceCapabilities } from "./capabilities/evidence-capability-extractor";
import type { AuthorizedEvidenceChunk } from "./capabilities/types";
import {
  binaryExpression,
  constantExpression,
  executeCalculationPlan,
  validateCalculationPlan,
  valueExpression,
} from "./calculation/deterministic-calculation-executor";
import { extractRequestRequirements } from "./requirements/request-requirement-extractor";
import type { CalculationContract } from "./task-output";

const SUBJECT_ID = "pv8-3-mathematics";
const TOPIC_ID = "pv8-3-bounded-calculations";

function chunk(content: string): AuthorizedEvidenceChunk {
  return {
    resourceChunkId: "pv8-3-chunk",
    sourceLabel: "SOURCE_1",
    subjectId: SUBJECT_ID,
    topicId: TOPIC_ID,
    title: "PV8-3 calculation card",
    content,
  };
}

function decide(question: string, content: string) {
  const requestRequirements = extractRequestRequirements({
    requestId: "pv8-3-request",
    question,
    subjectId: SUBJECT_ID,
    topicId: TOPIC_ID,
    recentMessages: [],
  });
  return decideAnswerability({
    requestRequirements,
    evidenceCapabilities: extractEvidenceCapabilities({ chunks: [chunk(content)] }),
  });
}

function binaryContract(input: {
  left: number;
  right: number;
  operation: "ADD" | "SUBTRACT" | "MULTIPLY" | "DIVIDE";
  expected: number;
  unit?: string;
}): CalculationContract {
  const symbol = {
    ADD: "+",
    SUBTRACT: "-",
    MULTIPLY: "*",
    DIVIDE: "/",
  }[input.operation];
  return {
    quantities: [
      { quantity: "left", calculationKey: "left", value: String(input.left), role: "leftOperand", origin: "GIVEN_INPUT", authority: "REQUEST_EXPLICIT_OPERAND", sourceLabels: ["SOURCE_1"] },
      { quantity: "right", calculationKey: "right", value: String(input.right), role: "rightOperand", origin: "GIVEN_INPUT", authority: "REQUEST_EXPLICIT_OPERAND", sourceLabels: ["SOURCE_1"] },
    ],
    authorisedMethods: [{
      targetQuantity: "result",
      outputQuantity: "result",
      outputQuantityKey: "result",
      inputQuantities: ["left", "right"],
      inputQuantityKeys: ["left", "right"],
      operation: symbol,
      expressionAst: binaryExpression(input.operation, valueExpression("left"), valueExpression("right")),
      expression: `${input.left} ${symbol} ${input.right}`,
      result: String(input.expected),
      resultUnit: input.unit,
      sourceLabels: ["SOURCE_1"],
    }],
    calculationPlan: {
      nodes: [
        { quantity: "left", calculationKey: "left", value: String(input.left), role: "leftOperand", origin: "GIVEN_INPUT" },
        { quantity: "right", calculationKey: "right", value: String(input.right), role: "rightOperand", origin: "GIVEN_INPUT" },
      ],
      steps: [],
      finalTarget: "result",
      finalTargetKey: "result",
    },
    presentationRequirements: { showFormula: false, requestedSymbols: [], requestedUnits: input.unit ? [input.unit] : [] },
    sourceLabels: ["SOURCE_1"],
  };
}

const validPlans = [
  ["multiplies whole numbers", 7, 8, "MULTIPLY", 56],
  ["multiplies decimals", 2.5, 4, "MULTIPLY", 10],
  ["divides whole numbers", 81, 9, "DIVIDE", 9],
  ["divides decimals", 7.5, 2.5, "DIVIDE", 3],
  ["adds bounded values", 14, 6, "ADD", 20],
  ["subtracts bounded values", 30, 12, "SUBTRACT", 18],
  ["preserves a grounded unit", 150, 10, "DIVIDE", 15, "m/s"],
  ["handles a unit-rate division", 96, 12, "DIVIDE", 8, "naira/item"],
  ["handles bounded probability division", 3, 12, "DIVIDE", 0.25],
  ["handles direct formula substitution", 9, 5, "MULTIPLY", 45, "N"],
] as const;

describe("PV8-3 fresh calculation readiness", () => {
  for (const [name, left, right, operation, expected, unit] of validPlans) {
    it(`executes an authorised plan: ${name}`, () => {
      const contract = binaryContract({ left, right, operation, expected, unit });
      expect(validateCalculationPlan(contract)).toEqual([]);
      const result = executeCalculationPlan(contract);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.trace.finalResult).toBe(expected);
        expect(result.trace.finalUnit).toBe(unit);
      }
    });
  }

  const meanCases = [
    ["calculates a three-value mean", "Find the mean of 3, 6 and 9.", "Mean is found by adding all values and dividing by the number of values. The values are 3, 6 and 9, so the mean is 6.", [3, 6, 9], 6],
    ["calculates a four-value mean", "Calculate the arithmetic mean of 2, 4, 6 and 8.", "The arithmetic mean is found by adding all values and dividing by the number of values. The values are 2, 4, 6 and 8, so the mean is 5.", [2, 4, 6, 8], 5],
    ["calculates a decimal mean", "Find the mean of 1.5, 2.5 and 5.", "Mean is found by adding all values and dividing by the number of values. The values are 1.5, 2.5 and 5, so the mean is 3.", [1.5, 2.5, 5], 3],
    ["does not use a stated mean as an operand", "Find the mean of 10, 20 and 30.", "Mean is found by adding all values and dividing by the number of values. The values are 10, 20 and 30, so the mean is 20.", [10, 20, 30], 20],
  ] as const;

  for (const [name, question, evidence, expectedInputs, expected] of meanCases) {
    it(`seals an executable supported contract: ${name}`, () => {
      const decision = decide(question, evidence);
      expect(decision.classification).toBe("SUPPORTED");
      expect(decision.calculationReadiness?.status).toBe("READY");
      const contract = decision.calculationReadiness?.contract;
      expect(contract).toBeDefined();
      expect(contract!.quantities.map((quantity) => Number(quantity.value))).toEqual(expectedInputs);
      const first = executeCalculationPlan(contract!);
      const second = executeCalculationPlan(contract!);
      expect(first.ok).toBe(true);
      expect(second).toEqual(first);
      if (first.ok) expect(first.trace.finalResult).toBe(expected);
      expect(contract!.quantities.some((quantity) => quantity.origin === "REFERENCE_RESULT")).toBe(false);
    });
  }

  const generalizedNumericMeans = [
    ["three decimals", "Find the mean of 0.5, 1.5 and 4.0.", [0.5, 1.5, 4], 2],
    ["mixed integer and decimal", "Calculate the mean of 2, 3.5 and 5.", [2, 3.5, 5], 3.5],
    ["two decimals", "Find the arithmetic mean of 1.25 and 2.75.", [1.25, 2.75], 2],
    ["leading-zero decimal", "Calculate the mean of 0.25, 0.75 and 2.", [0.25, 0.75, 2], 1],
    ["integer compatibility", "Find the mean of 4, 8, 12 and 16.", [4, 8, 12, 16], 10],
    ["order-independent operands", "Find the mean of 9, 1 and 5.", [9, 1, 5], 5],
  ] as const;

  for (const [name, question, expectedInputs, expected] of generalizedNumericMeans) {
    it(`preserves canonical list operands: ${name}`, () => {
      const evidence = `Mean is found by adding all values and dividing by the number of values. The stated mean is ${expected}.`;
      const decision = decide(question, evidence);
      expect(decision.classification).toBe("SUPPORTED");
      expect(decision.calculationReadiness?.status).toBe("READY");
      const contract = decision.calculationReadiness!.contract;
      expect(contract.quantities.map((quantity) => Number(quantity.value))).toEqual(expectedInputs);
      expect(contract.authorisedMethods[0]?.inputQuantityKeys).toHaveLength(expectedInputs.length);
      const first = executeCalculationPlan(contract);
      const second = executeCalculationPlan(contract);
      expect(second).toEqual(first);
      expect(first.ok).toBe(true);
      if (first.ok) expect(first.trace.finalResult).toBe(expected);
    });
  }

  const requestScopedMeanCases = [
    ["preserves duplicate occurrences", "Find the mean of 2, 2 and 8.", "Mean is found by adding all values and dividing by the number of values.", [2, 2, 8], 4],
    ["supports an integer method-only twin", "Find the mean of 2, 4 and 6.", "Mean is found by adding all values and dividing by the number of values.", [2, 4, 6], 4],
    ["supports a decimal method-only twin", "Find the mean of 2.5, 4.5 and 6.5.", "Mean is found by adding all values and dividing by the number of values.", [2.5, 4.5, 6.5], 4.5],
    ["excludes worked values before method text", "Find the mean of 3, 7 and 11.", "A worked example uses 100 and 200. Mean is found by adding all values and dividing by the number of values.", [3, 7, 11], 7],
    ["excludes worked values after method text", "Find the mean of 4, 6 and 14.", "Mean is found by adding all values and dividing by the number of values. A worked example uses 40 and 80 and gives 60.", [4, 6, 14], 8],
    ["excludes numbers around method text", "Find the mean of 5, 10 and 15.", "Example 90 appears first. Mean is found by adding all values and dividing by the number of values. A separate result is 45.", [5, 10, 15], 10],
    ["excludes a plausible same-result distractor", "Find the mean of 2, 6 and 10.", "Mean is found by adding all values and dividing by the number of values. A different example uses 4 and 8 and has mean 6.", [2, 6, 10], 6],
    ["excludes unrelated selected-source numbers", "Find the mean of 1, 5 and 9.", "Mean is found by adding all values and dividing by the number of values. Page 12 shows exercise 30 with reference answer 5.", [1, 5, 9], 5],
  ] as const;

  const multiplicityMeanCases = [
    ["integer duplicate mean", "Find the mean of 3, 3 and 9.", "Mean is found by adding all values and dividing by the number of values.", [3, 3, 9], 5],
    ["decimal duplicate mean", "Find the mean of 1.5, 1.5 and 4.5.", "Mean is found by adding all values and dividing by the number of values.", [1.5, 1.5, 4.5], 2.5],
    ["all-equal mean", "Find the mean of 5, 5 and 5.", "Mean is found by adding all values and dividing by the number of values.", [5, 5, 5], 5],
    ["mixed duplicate mean", "Find the mean of 2.5, 5 and 2.5.", "Mean is found by adding all values and dividing by the number of values.", [2.5, 5, 2.5], 10 / 3],
    ["reordered duplicate mean", "Find the mean of 8, 2 and 2.", "Mean is found by adding all values and dividing by the number of values.", [8, 2, 2], 4],
    ["quarter duplicate mean", "Find the mean of 0.25, 0.25 and 1.", "Mean is found by adding all values and dividing by the number of values.", [0.25, 0.25, 1], 0.5],
    ["duplicate values with worked distractors", "Find the mean of 4, 4 and 10.", "A worked example uses 6 and 12. Mean is found by adding all values and dividing by the number of values.", [4, 4, 10], 6],
    ["duplicate values with reference result", "Find the mean of 6, 6 and 12.", "Mean is found by adding all values and dividing by the number of values. A separate reference result is 100.", [6, 6, 12], 8],
  ] as const;

  for (const [name, question, evidence, expectedInputs, expected] of multiplicityMeanCases) {
    it(`preserves operand occurrence identity: ${name}`, () => {
      const requirements = extractRequestRequirements({
        requestId: "pv8-3-occurrence-request",
        question,
        subjectId: SUBJECT_ID,
        topicId: TOPIC_ID,
        recentMessages: [],
      });
      const requirement = requirements.requirements[0]!;
      expect(requirement.requiredInputs?.map(Number)).toEqual(expectedInputs);
      expect(requirement.requiredSemanticComponents
        ?.filter((component) => component.kind === "QUANTITY")).toHaveLength(expectedInputs.length);

      const decision = decide(question, evidence);
      expect(decision.classification).toBe("SUPPORTED");
      expect(decision.calculationReadiness?.status).toBe("READY");
      const contract = decision.calculationReadiness!.contract;
      expect(contract.quantities.map((quantity) => Number(quantity.value))).toEqual(expectedInputs);
      expect(new Set(contract.quantities.map((quantity) => quantity.calculationKey)).size).toBe(expectedInputs.length);
      expect(contract.quantities.map((quantity) => quantity.role)).toEqual(expectedInputs.map(() => "requestInputValue"));
      expect(contract.quantities.map((quantity) => quantity.origin)).toEqual(expectedInputs.map(() => "GIVEN_INPUT"));
      expect(contract.quantities.map((quantity) => quantity.authority)).toEqual(expectedInputs.map(() => "REQUEST_EXPLICIT_OPERAND"));
      expect(contract.authorisedMethods[0]?.inputQuantityKeys).toHaveLength(expectedInputs.length);
      const result = executeCalculationPlan(contract);
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.trace.finalResult).toBeCloseTo(expected);
    });
  }

  for (const [name, question, evidence, expectedInputs, expected] of requestScopedMeanCases) {
    it(`enforces request-scoped mean authority: ${name}`, () => {
      const decision = decide(question, evidence);
      expect(decision.classification).toBe("SUPPORTED");
      expect(decision.calculationReadiness?.status).toBe("READY");
      const contract = decision.calculationReadiness!.contract;
      expect(contract.quantities.map((quantity) => Number(quantity.value))).toEqual(expectedInputs);
      expect(contract.quantities.every((quantity) => quantity.authority === "REQUEST_EXPLICIT_OPERAND")).toBe(true);
      expect(contract.authorisedMethods[0]?.inputQuantityKeys).toEqual(
        expectedInputs.map((_, index) => `req-1:input:${index + 1}`)
      );
      expect(contract.referenceMaterial?.every((quantity) =>
        !contract.authorisedMethods[0]?.inputQuantityKeys.includes(quantity.calculationKey)
      )).toBe(true);
      const first = executeCalculationPlan(contract);
      const second = executeCalculationPlan(contract);
      expect(second).toEqual(first);
      expect(first.ok).toBe(true);
      if (first.ok) expect(first.trace.finalResult).toBe(expected);
    });
  }

  const originContracts = [
    ["decimal multiplication", 1.5, 4, "MULTIPLY", 6],
    ["decimal division", 7.5, 2.5, "DIVIDE", 3],
    ["ratio division", 9, 3, "DIVIDE", 3],
    ["unit-rate division", 84, 7, "DIVIDE", 12],
    ["direct formula substitution", 6, 5, "MULTIPLY", 30],
    ["bounded probability", 2, 8, "DIVIDE", 0.25],
  ] as const;

  for (const [name, left, right, operation, expected] of originContracts) {
    it(`retains exact active operand authority: ${name}`, () => {
      const contract = binaryContract({ left, right, operation, expected });
      contract.referenceMaterial = [{
        quantity: "worked example result",
        calculationKey: "example-result",
        value: String(expected),
        role: "quantityValue",
        origin: "REFERENCE_RESULT",
        sourceLabels: ["SOURCE_2"],
      }];
      expect(contract.quantities.map((quantity) => quantity.authority)).toEqual([
        "REQUEST_EXPLICIT_OPERAND",
        "REQUEST_EXPLICIT_OPERAND",
      ]);
      expect(contract.authorisedMethods[0]?.inputQuantityKeys).toEqual(["left", "right"]);
      expect(contract.authorisedMethods[0]?.inputQuantityKeys).not.toContain("example-result");
      const first = executeCalculationPlan(contract);
      const second = executeCalculationPlan(contract);
      expect(second).toEqual(first);
      expect(first.ok).toBe(true);
      if (first.ok) expect(first.trace.finalResult).toBe(expected);
    });
  }

  it("keeps multi-option operand identities isolated with explicit authority", () => {
    const a = binaryContract({ left: 72, right: 6, operation: "DIVIDE", expected: 12 });
    const b = binaryContract({ left: 90, right: 9, operation: "DIVIDE", expected: 10 });
    expect(a.quantities.every((quantity) => quantity.authority === "REQUEST_EXPLICIT_OPERAND")).toBe(true);
    expect(b.quantities.every((quantity) => quantity.authority === "REQUEST_EXPLICIT_OPERAND")).toBe(true);
    expect(executeCalculationPlan(a)).toMatchObject({ ok: true, trace: { finalResult: 12 } });
    expect(executeCalculationPlan(b)).toMatchObject({ ok: true, trace: { finalResult: 10 } });
  });

  it("keeps equal numerator and denominator occurrences role-distinct", () => {
    const contract = binaryContract({ left: 4, right: 4, operation: "DIVIDE", expected: 1 });
    expect(contract.quantities.map((quantity) => quantity.value)).toEqual(["4", "4"]);
    expect(contract.quantities.map((quantity) => quantity.role)).toEqual(["leftOperand", "rightOperand"]);
    expect(new Set(contract.authorisedMethods[0]?.inputQuantityKeys).size).toBe(2);
    expect(executeCalculationPlan(contract)).toMatchObject({ ok: true, trace: { finalResult: 1 } });
  });

  it("keeps equal favourable and total probability occurrences role-distinct", () => {
    const contract = binaryContract({ left: 5, right: 5, operation: "DIVIDE", expected: 1 });
    contract.quantities[0]!.role = "favourableCount";
    contract.quantities[1]!.role = "totalCount";
    expect(contract.quantities.map((quantity) => quantity.value)).toEqual(["5", "5"]);
    expect(contract.quantities.map((quantity) => quantity.role)).toEqual(["favourableCount", "totalCount"]);
    expect(executeCalculationPlan(contract)).toMatchObject({ ok: true, trace: { finalResult: 1 } });
  });

  it("keeps equal values isolated across option-scoped contracts", () => {
    const optionA = binaryContract({ left: 10, right: 2, operation: "DIVIDE", expected: 5 });
    const optionB = binaryContract({ left: 10, right: 5, operation: "DIVIDE", expected: 2 });
    expect(optionA.quantities[0]?.value).toBe(optionB.quantities[0]?.value);
    expect(executeCalculationPlan(optionA)).toMatchObject({ ok: true, trace: { finalResult: 5 } });
    expect(executeCalculationPlan(optionB)).toMatchObject({ ok: true, trace: { finalResult: 2 } });
  });

  it("keeps reference material outside the active calculation graph", () => {
    const contract = binaryContract({ left: 16, right: 4, operation: "DIVIDE", expected: 4 });
    contract.referenceMaterial = [{
      quantity: "worked value",
      calculationKey: "worked-value",
      value: "4",
      role: "quantityValue",
      origin: "REFERENCE_RESULT",
      sourceLabels: ["SOURCE_2"],
    }];
    expect(contract.calculationPlan.nodes.map((node) => node.calculationKey)).not.toContain("worked-value");
    expect(contract.authorisedMethods[0]?.inputQuantityKeys).not.toContain("worked-value");
    expect(executeCalculationPlan(contract).ok).toBe(true);
  });

  const semanticNegatives = [
    ["missing method", "Calculate the answer from 9 and 3.", "The supplied values are 9 and 3."],
    ["mean missing method", "Find the mean of 4, 8 and 12.", "The values are 4, 8 and 12."],
    ["mean method missing operands", "Find the mean of the values.", "Mean is found by adding all values and dividing by the number of values."],
    ["reference result without method", "Calculate the result from 15 and 5.", "The answer is 3."],
    ["reference mean without operands", "Find the mean of the values.", "The mean is 7."],
    ["wrong sibling method", "Find the mean of 2, 5 and 8.", "Median is found by ordering values and selecting the middle value."],
    ["unreachable target", "Calculate pressure from 20 and 4.", "The values are 20 and 4, and speed equals distance divided by time."],
    ["unsupported rearrangement", "Calculate current from voltage 12 and resistance 3.", "Ohm's law is V = I x R."],
    ["missing required divisor", "Calculate speed from 100 m.", "Speed equals distance divided by time. Distance is 100 m."],
    ["reference cannot replace divisor", "Calculate speed from 100 m.", "Speed equals distance divided by time. The final speed is 10 m/s."],
  ] as const;

  for (const [name, question, evidence] of semanticNegatives) {
    it(`rejects semantic insufficiency before execution: ${name}`, () => {
      const decision = decide(question, evidence);
      expect(decision.classification).toBe("INSUFFICIENT_CONTEXT");
      expect(decision.classification).not.toBe("FAILED");
      expect(decision.calculationReadiness?.status).not.toBe("READY");
    });
  }

  it("rejects a typed plan with a missing operand", () => {
    const contract = binaryContract({ left: 18, right: 3, operation: "DIVIDE", expected: 6 });
    contract.calculationPlan.nodes = contract.calculationPlan.nodes.filter((node) => node.calculationKey !== "right");
    expect(validateCalculationPlan(contract)).toContain("MISSING_INPUT_BINDING");
  });

  it("rejects a typed plan with an unreachable target", () => {
    const contract = binaryContract({ left: 18, right: 3, operation: "DIVIDE", expected: 6 });
    contract.calculationPlan.finalTarget = "other";
    contract.calculationPlan.finalTargetKey = "other";
    expect(validateCalculationPlan(contract)).toContain("UNREACHABLE_FINAL_TARGET");
  });

  it("rejects a typed plan without an authorised method", () => {
    const contract = binaryContract({ left: 18, right: 3, operation: "DIVIDE", expected: 6 });
    contract.authorisedMethods = [];
    expect(validateCalculationPlan(contract)).toContain("MISSING_AUTHORISED_METHOD");
  });

  it("keeps a reference result non-authoritative", () => {
    const contract = binaryContract({ left: 18, right: 3, operation: "DIVIDE", expected: 6 });
    contract.authorisedMethods[0]!.referenceResult = { value: 6 };
    expect(contract.calculationPlan.nodes.every((node) => node.origin !== "REFERENCE_RESULT")).toBe(true);
    expect(executeCalculationPlan(contract).ok).toBe(true);
  });

  it("classifies a manufactured circular plan as an internal execution failure", () => {
    const contract = binaryContract({ left: 18, right: 3, operation: "DIVIDE", expected: 6 });
    contract.authorisedMethods[0]!.inputQuantityKeys = ["result", "right"];
    contract.authorisedMethods[0]!.expressionAst = binaryExpression("DIVIDE", valueExpression("result"), valueExpression("right"));
    const result = executeCalculationPlan(contract);
    expect(result).toMatchObject({ ok: false, failure: { code: "INCOMPLETE_CALCULATION_PLAN" } });
    if (!result.ok) expect(result.failure.reasons).toContain("INVALID_CALCULATION_GRAPH");
  });

  it("classifies an unknown internal dependency as an internal execution failure", () => {
    const contract = binaryContract({ left: 18, right: 3, operation: "DIVIDE", expected: 6 });
    contract.authorisedMethods[0]!.inputQuantityKeys = ["left", "unknown"];
    contract.authorisedMethods[0]!.expressionAst = binaryExpression("DIVIDE", valueExpression("left"), valueExpression("unknown"));
    const result = executeCalculationPlan(contract);
    expect(result).toMatchObject({ ok: false, failure: { code: "INCOMPLETE_CALCULATION_PLAN" } });
    if (!result.ok) expect(result.failure.reasons).toContain("MISSING_INPUT_BINDING");
  });

  it("does not cross-bind option-scoped operands", () => {
    const optionA = binaryContract({ left: 60, right: 6, operation: "DIVIDE", expected: 10 });
    const optionB = binaryContract({ left: 84, right: 7, operation: "DIVIDE", expected: 12 });
    optionA.calculationPlan.nodes.forEach((node) => { node.calculationKey = `a:${node.calculationKey}`; });
    optionA.authorisedMethods[0]!.inputQuantityKeys = ["a:left", "a:right"];
    optionA.authorisedMethods[0]!.outputQuantityKey = "a:result";
    optionA.authorisedMethods[0]!.expressionAst = binaryExpression("DIVIDE", valueExpression("a:left"), valueExpression("a:right"));
    optionA.calculationPlan.finalTargetKey = "a:result";
    optionB.calculationPlan.nodes.forEach((node) => { node.calculationKey = `b:${node.calculationKey}`; });
    optionB.authorisedMethods[0]!.inputQuantityKeys = ["b:left", "b:right"];
    optionB.authorisedMethods[0]!.outputQuantityKey = "b:result";
    optionB.authorisedMethods[0]!.expressionAst = binaryExpression("DIVIDE", valueExpression("b:left"), valueExpression("b:right"));
    optionB.calculationPlan.finalTargetKey = "b:result";
    expect(executeCalculationPlan(optionA).ok).toBe(true);
    expect(executeCalculationPlan(optionB).ok).toBe(true);
    expect(optionA.authorisedMethods[0]!.inputQuantityKeys.every((key) => key.startsWith("a:"))).toBe(true);
    expect(optionB.authorisedMethods[0]!.inputQuantityKeys.every((key) => key.startsWith("b:"))).toBe(true);
  });

  it("rejects division by zero as a typed semantic plan defect", () => {
    const contract = binaryContract({ left: 8, right: 0, operation: "DIVIDE", expected: 0 });
    const result = executeCalculationPlan(contract);
    expect(result).toMatchObject({ ok: false, failure: { code: "CALCULATION_EXECUTION_FAILED" } });
    if (!result.ok) expect(result.failure.reasons).toContain("DIVISION_BY_ZERO");
  });

  it("executes a bounded nested dependency graph", () => {
    const contract = binaryContract({ left: 12, right: 4, operation: "ADD", expected: 16 });
    contract.authorisedMethods.push({
      targetQuantity: "scaled result",
      outputQuantity: "scaled result",
      outputQuantityKey: "scaled-result",
      inputQuantities: ["result"],
      inputQuantityKeys: ["result"],
      operation: "*",
      expressionAst: binaryExpression("MULTIPLY", valueExpression("result"), constantExpression(3)),
      expression: "16 * 3",
      result: "48",
      sourceLabels: ["SOURCE_1"],
    });
    contract.calculationPlan.finalTarget = "scaled result";
    contract.calculationPlan.finalTargetKey = "scaled-result";
    const result = executeCalculationPlan(contract);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.trace.finalResult).toBe(48);
  });
});
