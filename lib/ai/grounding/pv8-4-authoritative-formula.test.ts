import { describe, expect, it } from "vitest";
import type { FormulaContract } from "./task-output";
import {
  renderStructuredFormulaAnswer,
  structuredFormulaOutputSchema,
  validateFormulaContractCompleteness,
  validateStructuredFormulaOutput,
} from "./task-output";

function contract(input: {
  expression?: string;
  symbols?: ReadonlyArray<readonly [string, string]>;
  units?: ReadonlyArray<readonly [string, string]>;
  conditions?: readonly string[];
  requireExpression?: boolean;
} = {}): FormulaContract {
  const symbols = (input.symbols ?? [["P", "pressure"]]).map(
    ([symbol, meaning], index) => ({
      id: `SYMBOL_${index + 1}`,
      symbol,
      meaning,
      sourceLabels: ["SOURCE_1"],
    })
  );
  const units = (input.units ?? []).map(([quantity, unit], index) => ({
    id: `UNIT_${index + 1}`,
    quantity,
    unit,
    sourceLabels: ["SOURCE_1"],
  }));
  const conditions = (input.conditions ?? []).map((text, index) => ({
    id: `CONDITION_${index + 1}`,
    text,
    sourceLabels: ["SOURCE_1"],
  }));
  const expression = input.expression ?? "P = F / A";
  const requireExpression = input.requireExpression ?? true;
  return {
    formulaIdentity: {
      id: "FORMULA_1",
      canonicalExpression: requireExpression ? expression : "NOT_REQUESTED",
      sourceLabels: ["SOURCE_1"],
    },
    allowedSymbols: symbols,
    unitFacets: units,
    conditionFacets: conditions,
    requiredFacetIds: [
      ...symbols.map((item) => item.id),
      ...units.map((item) => item.id),
      ...conditions.map((item) => item.id),
    ],
    requiresFormulaExpression: requireExpression,
    requiredRequestedSymbols: symbols.map((item) => item.symbol),
    requiresUnitEvidence: units.length > 0,
    expressions: requireExpression ? [expression] : [],
    expressionSymbols: symbols.map((item) => ({
      symbol: item.symbol,
      sourceLabels: item.sourceLabels,
    })),
    requiredVariables: symbols.map(({ symbol, meaning, sourceLabels }) => ({
      symbol,
      meaning,
      sourceLabels,
    })),
    availableVariables: symbols.map(({ symbol, meaning, sourceLabels }) => ({
      symbol,
      meaning,
      sourceLabels,
    })),
    requiredConditions: conditions.map(({ text, sourceLabels }) => ({
      text,
      sourceLabels,
    })),
    requiredUnits: units.map(({ quantity, unit, sourceLabels }) => ({
      quantity,
      unit,
      sourceLabels,
    })),
    sourceLabels: ["SOURCE_1"],
  };
}

function validValue(valueContract: FormulaContract) {
  return {
    formulaId: valueContract.formulaIdentity.id,
    facetIds: valueContract.requiredFacetIds,
    suggestedQuestions: [],
  };
}

const supportedCases = [
  ["pressure formula", { expression: "P = F / A", symbols: [["P", "pressure"]] }],
  ["pressure symbols", { expression: "P = F / A", symbols: [["P", "pressure"], ["F", "force"], ["A", "area"]] }],
  ["force unit", { expression: "F = m x a", symbols: [["F", "force"]], units: [["force", "newtons"]] }],
  ["force symbols and units", { expression: "F = m x a", symbols: [["F", "force"], ["m", "mass"], ["a", "acceleration"]], units: [["force", "newtons"], ["mass", "kilograms"]] }],
  ["density one symbol", { expression: "rho = m / V", symbols: [["V", "volume"]] }],
  ["density all symbols", { expression: "rho = m / V", symbols: [["rho", "density"], ["m", "mass"], ["V", "volume"]] }],
  ["speed symbol", { expression: "s = d / t", symbols: [["t", "time"]] }],
  ["speed unit", { expression: "s = d / t", symbols: [["s", "speed"]], units: [["speed", "metres per second"]] }],
  ["rectangle", { expression: "A = l x w", symbols: [["l", "length"], ["w", "width"]] }],
  ["triangle", { expression: "A = 1/2 x b x h", symbols: [["b", "base"], ["h", "perpendicular height"]], conditions: ["height meets the base at a right angle"] }],
  ["ohms law", { expression: "V = I x R", symbols: [["V", "voltage"], ["I", "current"], ["R", "resistance"]] }],
  ["ohms law units", { expression: "V = I x R", symbols: [["V", "voltage"]], units: [["voltage", "volts"]] }],
  ["kinetic energy", { expression: "E = 1/2 x m x v^2", symbols: [["E", "kinetic energy"], ["m", "mass"], ["v", "speed"]] }],
  ["wave speed", { expression: "v = f x lambda", symbols: [["v", "wave speed"], ["f", "frequency"], ["lambda", "wavelength"]] }],
  ["electrical power", { expression: "P = V x I", symbols: [["P", "power"], ["V", "voltage"], ["I", "current"]] }],
  ["symbol only", { expression: "Y = p / e x 100", symbols: [["Y", "percentage yield"]], requireExpression: false }],
  ["condition only", { expression: "A = 1/2 x b x h", symbols: [], conditions: ["height is perpendicular to the base"] }],
  ["unit and condition", { expression: "v = d / t", symbols: [["v", "speed"]], units: [["speed", "metres per second"]], conditions: ["distance and time use compatible units"] }],
] as const;

describe("PV8-4 server-authoritative formula contract", () => {
  it.each(supportedCases)("accepts authorised IDs for %s", (_name, input) => {
    const valueContract = contract(input);
    expect(validateFormulaContractCompleteness(valueContract).supported).toBe(true);
    const result = validateStructuredFormulaOutput({
      value: validValue(valueContract),
      contract: valueContract,
      validatedEvidenceUnits: [],
    });
    expect(result.supported).toBe(true);
    if (!result.supported) return;
    const rendered = renderStructuredFormulaAnswer(result.output, valueContract);
    expect(rendered.content).not.toContain("FORMULA_1");
    expect(rendered.answerSegments[0]?.sourceLabels).toEqual(["SOURCE_1"]);
  });

  const negativeCases: Array<[string, (base: FormulaContract) => unknown, string]> = [
    ["unknown formula", (base) => ({ ...validValue(base), formulaId: "FORMULA_99" }), "UNSUPPORTED_EXPRESSION"],
    ["unknown symbol", (base) => ({ ...validValue(base), facetIds: [...base.requiredFacetIds, "SYMBOL_99"] }), "UNSUPPORTED_SYMBOL"],
    ["unknown unit", (base) => ({ ...validValue(base), facetIds: [...base.requiredFacetIds, "UNIT_99"] }), "UNSUPPORTED_UNIT"],
    ["unknown condition", (base) => ({ ...validValue(base), facetIds: [...base.requiredFacetIds, "CONDITION_99"] }), "UNSUPPORTED_RELATION"],
    ["missing symbol", (base) => ({ ...validValue(base), facetIds: base.requiredFacetIds.filter((id) => !id.startsWith("SYMBOL_")) }), "MISSING_REQUIRED_VARIABLE"],
    ["missing unit", (base) => ({ ...validValue(base), facetIds: base.requiredFacetIds.filter((id) => !id.startsWith("UNIT_")) }), "MISSING_REQUIRED_UNIT"],
    ["missing condition", (base) => ({ ...validValue(base), facetIds: base.requiredFacetIds.filter((id) => !id.startsWith("CONDITION_")) }), "MISSING_REQUIRED_CONDITION"],
    ["duplicate facet", (base) => ({ ...validValue(base), facetIds: [...base.requiredFacetIds, base.requiredFacetIds[0]] }), "DUPLICATE_VARIABLE"],
    ["provider expression", (base) => ({ ...validValue(base), expression: "P = V x I" }), "INVALID_SCHEMA"],
    ["provider meaning", (base) => ({ ...validValue(base), meaning: "P means power" }), "INVALID_SCHEMA"],
    ["provider symbol dictionary", (base) => ({ ...validValue(base), variables: [{ symbol: "P", meaning: "power" }] }), "INVALID_SCHEMA"],
    ["provider units", (base) => ({ ...validValue(base), units: [{ quantity: "pressure", unit: "watts" }] }), "INVALID_SCHEMA"],
    ["provider conditions", (base) => ({ ...validValue(base), conditions: ["always"] }), "INVALID_SCHEMA"],
    ["provider source labels", (base) => ({ ...validValue(base), sourceLabels: ["SOURCE_9"] }), "INVALID_SCHEMA"],
    ["provider factual explanation", (base) => ({ ...validValue(base), explanation: "P means power" }), "INVALID_SCHEMA"],
    ["missing formula id", (base) => ({ facetIds: base.requiredFacetIds, suggestedQuestions: [] }), "INVALID_SCHEMA"],
    ["malformed facet id", (base) => ({ ...validValue(base), facetIds: ["symbol:P"] }), "INVALID_SCHEMA"],
    ["missing suggestions", (base) => ({ formulaId: base.formulaIdentity.id, facetIds: base.requiredFacetIds }), "INVALID_SCHEMA"],
  ];

  it.each(negativeCases)("rejects %s", (_name, mutate, expectedCode) => {
    const valueContract = contract({
      symbols: [["P", "pressure"]],
      units: [["pressure", "pascals"]],
      conditions: ["force acts normally on the area"],
    });
    const result = validateStructuredFormulaOutput({
      value: mutate(valueContract),
      contract: valueContract,
      validatedEvidenceUnits: [],
    });
    expect(result.supported).toBe(false);
    if (!result.supported) {
      expect(result.errors.map((error) => error.code)).toContain(expectedCode);
    }
  });

  const renderingCases = [
    ["formula is server rendered", contract(), "The formula is P = F / A."],
    ["meaning is server rendered", contract(), "P means pressure."],
    ["unit is server rendered", contract({ units: [["pressure", "pascals"]] }), "pressure is measured in pascals."],
    ["condition is server rendered", contract({ conditions: ["force acts normally"] }), "force acts normally."],
    ["formula can be omitted", contract({ requireExpression: false }), "P means pressure."],
    ["formula-scoped power meaning", contract({ expression: "P = V x I", symbols: [["P", "power"]] }), "P means power."],
    ["formula-scoped pressure meaning", contract({ expression: "P = F / A", symbols: [["P", "pressure"]] }), "P means pressure."],
    ["multiple symbols render", contract({ symbols: [["V", "voltage"], ["I", "current"]] }), "I means current."],
    ["multiple facets retain provenance", contract({ symbols: [["V", "voltage"]], units: [["voltage", "volts"]] }), "voltage is measured in volts."],
  ] as const;

  it.each(renderingCases)("%s", (_name, valueContract, expected) => {
    const value = validValue(valueContract);
    const result = validateStructuredFormulaOutput({
      value,
      contract: valueContract,
      validatedEvidenceUnits: [],
    });
    expect(result.supported).toBe(true);
    if (!result.supported) return;
    const rendered = renderStructuredFormulaAnswer(result.output, valueContract);
    expect(rendered.content).toContain(expected);
    if (!valueContract.requiresFormulaExpression) {
      expect(rendered.content).not.toContain("The formula is");
    }
  });

  it("publishes an ID-only strict provider schema", () => {
    const serialized = JSON.stringify(structuredFormulaOutputSchema);
    expect(serialized).toContain("formulaId");
    expect(serialized).toContain("facetIds");
    expect(serialized).not.toContain('"meaning"');
    expect(serialized).not.toContain('"expression"');
    expect(serialized).not.toContain('"variables"');
  });
});
