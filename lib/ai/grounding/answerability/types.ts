import type { ConflictCapability } from "../capabilities/types";
import type {
  CapabilitySupportRef,
  ValidatedEvidenceUnit,
} from "../evidence-units/validated-evidence-unit";
import type { SemanticComponent } from "../semantic-concepts";
import type { CalculationContract } from "../task-output";
import type { CalculationPlanFailureReason, ValidatedCalculationTrace } from "../calculation/types";

export type RequirementStatus =
  | "SUPPORTED"
  | "MISSING"
  | "CONFLICTING"
  | "UNSAFE";

export type AnswerabilityClassification =
  | "SUPPORTED"
  | "INSUFFICIENT_CONTEXT";

export type AnswerabilityRefusalReason =
  | "AMBIGUOUS_QUESTION"
  | "MISSING_REQUIRED_EVIDENCE"
  | "UNRESOLVED_CONFLICT"
  | "UNSAFE_REQUEST"
  | "CURRENT_EXTERNAL_INFO_UNSUPPORTED";

export type RequirementResult = {
  requirementId: string;
  resolvedUnitQuantity?: string;
  status: RequirementStatus;
  supportingCapabilityIds: string[];
  supportingEvidenceUnitIds: string[];
  missingComponents: string[];
  conflictIds: string[];
};

export type AnswerabilityDecision = {
  classification: AnswerabilityClassification;
  requirementResults: RequirementResult[];
  validatedEvidenceUnits: ValidatedEvidenceUnit[];
  refusalReason?: AnswerabilityRefusalReason;
  conflictIds?: string[];
  calculationPaths?: CalculationPath[];
  calculationReadiness?: {
    status: "READY" | "SEMANTIC_INSUFFICIENCY" | "INTERNAL_FAILURE";
    reasons: CalculationPlanFailureReason[];
    contract: CalculationContract;
    trace?: ValidatedCalculationTrace;
  };
};

export type RequirementMatch = {
  requirementId: string;
  resolvedUnitQuantity?: string;
  status: RequirementStatus;
  supportRefs: CapabilitySupportRef[];
  missingComponents: string[];
  conflictIds: string[];
};

export type ConflictSet = {
  conflicts: ConflictCapability[];
};

export type CalculationPath = {
  requirementId: string;
  formulaCapabilityId: string;
  outputConcept: string;
  requiredInputs: SemanticComponent[];
  availableInputs: SemanticComponent[];
  complete: boolean;
};
