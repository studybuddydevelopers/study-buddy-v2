import type { AnswerabilityDecision } from "../answerability/types";
import type { EvidenceCapability } from "../capabilities/types";
import type { ValidatedEvidenceUnit } from "../evidence-units/validated-evidence-unit";
import type { RequestRequirements } from "../requirements/types";
import { buildCalculationContract } from "../task-output";
import { executeCalculationPlan } from "./deterministic-calculation-executor";
import type { CalculationPlanFailureReason } from "./types";

const SEMANTIC_INSUFFICIENCY_REASONS = new Set<CalculationPlanFailureReason>([
  "MISSING_INPUT_BINDING",
  "MISSING_AUTHORISED_METHOD",
  "UNREACHABLE_FINAL_TARGET",
  "DIVISION_BY_ZERO",
  "INCOMPATIBLE_UNITS",
  "REFERENCE_RESULT_MISMATCH",
]);

export type CalculationReadiness = NonNullable<
  AnswerabilityDecision["calculationReadiness"]
>;

export function assessCalculationReadiness(input: {
  requestRequirements: RequestRequirements;
  answerabilityDecision: AnswerabilityDecision;
  evidenceCapabilities: EvidenceCapability[];
  validatedEvidenceUnits: ValidatedEvidenceUnit[];
}): CalculationReadiness {
  const contract = buildCalculationContract(input.validatedEvidenceUnits, {
    requestRequirements: input.requestRequirements,
    answerabilityDecision: input.answerabilityDecision,
    evidenceCapabilities: input.evidenceCapabilities,
  });
  // Graph validation alone cannot detect a contradictory printed result.
  const execution = executeCalculationPlan(contract);
  const reasons = execution.ok ? [] : execution.failure.reasons;
  const validatedLabels = new Set(input.validatedEvidenceUnits.map(unit => unit.sourceLabel));
  if (contract.authorisedMethods.some(method =>
    !method.sourceLabels.length || method.sourceLabels.some(label => !validatedLabels.has(label))
  )) {
    reasons.push("MISSING_AUTHORISED_METHOD");
  }
  if (execution.ok && reasons.length === 0) {
    return { status: "READY", reasons, contract, trace: execution.trace };
  }
  return {
    status: reasons.every((reason) => SEMANTIC_INSUFFICIENCY_REASONS.has(reason))
      ? "SEMANTIC_INSUFFICIENCY"
      : "INTERNAL_FAILURE",
    reasons,
    contract,
  };
}

export function isStructuredCalculationRequest(
  request: RequestRequirements
): boolean {
  return flatten(request.requirements).some((requirement) =>
    ["CALCULATION", "MULTI_OPTION_COMPARISON"].includes(requirement.kind)
  );
}

function flatten(
  requirements: RequestRequirements["requirements"]
): RequestRequirements["requirements"] {
  return requirements.flatMap((requirement) => [
    requirement,
    ...flatten(requirement.childRequirements ?? []),
  ]);
}
