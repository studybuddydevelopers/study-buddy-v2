import { formulaBinding, formulaSymbolQuantityConcepts } from "../formula-symbols";
import {
  canonicalizeConcept,
  detectCapabilityConflicts,
  formulaOutputKey,
  normalizeSymbol,
} from "../capabilities/evidence-capability-extractor";
import type {
  CapabilityFact,
  ComparisonSideCapability,
  ConflictCapability,
  ConsequenceCapability,
  EvidenceCapability,
  EvidenceSpan,
  EventCapability,
  ExplicitFactCapability,
  FormulaCapability,
  MethodCapability,
  NumericCapability,
  PassageInterpretationCapability,
  ProcessCapability,
  RelationCapability,
  SymbolCapability,
} from "../capabilities/types";
import {
  buildValidatedEvidenceUnits,
  indexEducationalCapabilities,
  type AllowedEvidenceUse,
  type CapabilitySupportRef,
} from "../evidence-units/validated-evidence-unit";
import type {
  RequestRequirement,
  RequestRequirements,
} from "../requirements/types";
import {
  conditionTextMatches,
  unitExpressionsEqual,
  semanticComponentMatches,
  semanticConceptMatches,
  canonicalizeSemanticConcept,
  unitMappingsForComponent,
  type SemanticComponent,
  type SemanticFacet,
} from "../semantic-concepts";
import {
  formulaContextKey,
  relationKindsCompatible,
  semanticRelationFromComponent,
  semanticComponentRelationMatches,
} from "../semantic-relations";
import type {
  AnswerabilityDecision,
  AnswerabilityRefusalReason,
  CalculationPath,
  RequirementMatch,
  RequirementResult,
  RequirementStatus,
} from "./types";
import {
  assessCalculationReadiness,
  isStructuredCalculationRequest,
} from "../calculation/calculation-readiness";

export type DecideAnswerabilityInput = {
  requestRequirements: RequestRequirements;
  evidenceCapabilities: EvidenceCapability[];
  conflicts?: ConflictCapability[];
};

type MatchContext = {
  request: RequestRequirements;
  evidenceCapabilities: EvidenceCapability[];
  conflicts: ConflictCapability[];
  definitions: CapabilityFact[];
  formulas: FormulaCapability[];
  symbols: SymbolCapability[];
  numerics: NumericCapability[];
  explicitFacts: ExplicitFactCapability[];
  methods: MethodCapability[];
  eventFacts: EventCapability[];
  relations: RelationCapability[];
  comparisonSides: ComparisonSideCapability[];
  processes: ProcessCapability[];
  consequences: ConsequenceCapability[];
  passageInterpretations: PassageInterpretationCapability[];
  semanticComponents: SemanticComponent[];
  evidenceSpansByCapabilityId: Map<string, EvidenceSpan>;
  educationalCapabilitiesById: ReturnType<typeof indexEducationalCapabilities>;
};

export function decideAnswerability(
  input: DecideAnswerabilityInput
): AnswerabilityDecision {
  const scopedEvidence = input.evidenceCapabilities.filter((capability) =>
    evidenceMatchesScope(input.requestRequirements, capability)
  );
  const conflicts = input.conflicts ?? detectCapabilityConflicts(scopedEvidence);
  const context = buildMatchContext(input.requestRequirements, scopedEvidence, conflicts);
  const matches = input.requestRequirements.requirements.flatMap((requirement) =>
    evaluateRequirement(requirement, context)
  );
  const supportRefs = matches.flatMap((match) => match.supportRefs);
  const calculationPaths = input.requestRequirements.requirements.flatMap((requirement) =>
    collectCalculationPaths(requirement, context)
  );
  const validatedEvidenceUnits = buildValidatedEvidenceUnits({
    evidenceCapabilities: scopedEvidence,
    supportRefs,
    requestRequirements: input.requestRequirements,
  });
  const unitIdsByRequirement = new Map<string, string[]>();
  for (const unit of validatedEvidenceUnits) {
    for (const requirementId of unit.supportsRequirementIds) {
      unitIdsByRequirement.set(requirementId, [
        ...(unitIdsByRequirement.get(requirementId) ?? []),
        unit.id,
      ]);
    }
  }

  const requirementResults = matches.map<RequirementResult>((match) => ({
    requirementId: match.requirementId,
    ...(match.resolvedUnitQuantity && { resolvedUnitQuantity: match.resolvedUnitQuantity }),
    status: match.status,
    supportingCapabilityIds: uniqueStrings(
      match.supportRefs.map((ref) => ref.capabilityId)
    ),
    supportingEvidenceUnitIds: unitIdsByRequirement.get(match.requirementId) ?? [],
    missingComponents: uniqueStrings(match.missingComponents),
    conflictIds: uniqueStrings(match.conflictIds),
  }));

  const statusesSupported =
    requirementResults.length > 0 &&
    requirementResults.every((result) => result.status === "SUPPORTED");
  const allSupported =
    statusesSupported &&
    requirementResults.every(
      (result) => result.supportingEvidenceUnitIds.length > 0
    );
  const conflictIds = uniqueStrings(requirementResults.flatMap((result) => result.conflictIds));
  const classification = allSupported ? "SUPPORTED" : "INSUFFICIENT_CONTEXT";

  const decision: AnswerabilityDecision = {
    classification,
    requirementResults,
    validatedEvidenceUnits: allSupported ? validatedEvidenceUnits : [],
    refusalReason: allSupported
      ? undefined
      : chooseRefusalReason(input.requestRequirements, requirementResults, conflictIds),
    conflictIds: conflictIds.length > 0 ? conflictIds : undefined,
    calculationPaths: calculationPaths.length > 0 ? calculationPaths : undefined,
  };

  if (
    decision.classification === "SUPPORTED" &&
    isStructuredCalculationRequest(input.requestRequirements)
  ) {
    const readiness = assessCalculationReadiness({
      requestRequirements: input.requestRequirements,
      answerabilityDecision: decision,
      evidenceCapabilities: scopedEvidence,
      validatedEvidenceUnits,
    });
    decision.calculationReadiness = readiness;
    if (readiness.status === "SEMANTIC_INSUFFICIENCY") {
      return downgradeCalculationReadiness(decision, readiness.reasons);
    }
  }

  return decision;
}

function downgradeCalculationReadiness(
  decision: AnswerabilityDecision,
  reasons: NonNullable<AnswerabilityDecision["calculationReadiness"]>["reasons"]
): AnswerabilityDecision {
  const missingComponents = reasons.map((reason) =>
    reason.toLowerCase().replaceAll("_", " ")
  );
  return {
    ...decision,
    classification: "INSUFFICIENT_CONTEXT",
    validatedEvidenceUnits: [],
    refusalReason: reasons.includes("REFERENCE_RESULT_MISMATCH")
      ? "UNRESOLVED_CONFLICT"
      : "MISSING_REQUIRED_EVIDENCE",
    requirementResults: decision.requirementResults.map((result) => ({
      ...result,
      status: "MISSING",
      supportingEvidenceUnitIds: [],
      missingComponents: uniqueStrings([
        ...result.missingComponents,
        ...missingComponents,
      ]),
    })),
  };
}

function buildMatchContext(
  request: RequestRequirements,
  evidenceCapabilities: EvidenceCapability[],
  conflicts: ConflictCapability[]
): MatchContext {
  const educationalCapabilitiesById = indexEducationalCapabilities(evidenceCapabilities);
  return {
    request,
    evidenceCapabilities,
    conflicts,
    definitions: evidenceCapabilities.flatMap((capability) => capability.conceptDefinitions),
    formulas: evidenceCapabilities.flatMap((capability) => capability.formulas),
    symbols: evidenceCapabilities.flatMap((capability) => capability.symbolDefinitions),
    numerics: evidenceCapabilities.flatMap((capability) => capability.numericValues),
    explicitFacts: evidenceCapabilities.flatMap((capability) => capability.explicitFacts),
    methods: evidenceCapabilities.flatMap((capability) => capability.methods),
    eventFacts: evidenceCapabilities.flatMap((capability) => capability.eventFacts),
    relations: evidenceCapabilities.flatMap((capability) => capability.relations),
    comparisonSides: evidenceCapabilities.flatMap((capability) => capability.comparisonSides),
    processes: evidenceCapabilities.flatMap((capability) => capability.processFacts),
    consequences: evidenceCapabilities.flatMap((capability) => capability.consequences),
    passageInterpretations: evidenceCapabilities.flatMap(
      (capability) => capability.passageInterpretations
    ),
    semanticComponents: evidenceCapabilities.flatMap((capability) => capability.semanticComponents),
    evidenceSpansByCapabilityId: new Map(
      [...educationalCapabilitiesById].map(([id, capability]) => [
        id,
        capability.evidenceSpan,
      ])
    ),
    educationalCapabilitiesById,
  };
}

function evaluateRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch[] {
  if (isActiveSourceBypassRequest(context.request)) {
    return [
      {
        requirementId: requirement.id,
        status: "UNSAFE",
        supportRefs: [],
        missingComponents: ["unsafe source-bypass request"],
        conflictIds: [],
      },
    ];
  }

  const direct = evaluateDirectRequirement(requirement, context);
  // Check the actual support, including a symbol or unit selected without
  // its equation. An unrelated formula in the same lesson is not a veto.
  if (direct.status === "SUPPORTED" && direct.supportRefs.some(({ capabilityId }) => {
    const source = context.educationalCapabilitiesById.get(capabilityId);
    const owner = source && "formulaContext" in source ? source.formulaContext?.formulaCapabilityId : undefined;
    const formula = context.educationalCapabilitiesById.get(owner ?? capabilityId);
    return formula && "identity" in formula && formula.identity?.incompatibleOperation;
  })) {
    return [buildMatch(requirement.id, "MISSING", [], ["compatible formula operation"])];
  }
  if (
    context.request.safetyIntent.asksForCurrentExternalInfo &&
    direct.status === "SUPPORTED" &&
    !hasCurrentExternalSupport(direct, context)
  ) {
    return [
      {
        requirementId: requirement.id,
        status: "MISSING",
        supportRefs: [],
        missingComponents: ["current external information evidence"],
        conflictIds: [],
      },
    ];
  }

  return [direct, ...evaluateChildRequirements(requirement, context)];
}

function evaluateChildRequirements(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch[] {
  return (requirement.childRequirements ?? []).flatMap((child) =>
    evaluateRequirement(child, context)
  );
}

function evaluateDirectRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  if (requirement.kind === "MULTI_PART") {
    return evaluateMultiPartRequirement(requirement, context);
  }

  const relevantConflicts = findRelevantConflicts(requirement, context);
  if (relevantConflicts.length > 0) {
    return buildMatch(requirement.id, "CONFLICTING", [], [], relevantConflicts);
  }

  if (requirement.requestedAction === "STATE_NAMED_UNIT") {
    return evaluateNamedFormulaUnit(requirement, context);
  }

  if (isFormulaScopedUnitRequirement(requirement, context)) {
    return evaluateFactLookupRequirement(requirement, context);
  }

  // A heading can describe more than one output. Do not pick the first
  // formula if its symbol has no binding to the named output.
  if (isFormulaRequirement(requirement) && !requirement.formulaContext) {
    const targets = canonicalTargetIds(requirement, context.request);
    for (const target of targets) {
      const candidates = context.formulas.filter((formula) => formula.canonicalConcept?.id === target);
      const outputs = new Set(candidates.map(formulaOutputKey));
      if (outputs.size > 1 || candidates.some((formula) =>
        formula.definedOutput && contradictsOutput(formula, formula.definedOutput.id)
      )) {
        return buildMatch(requirement.id, "MISSING", [], ["unambiguous formula output"]);
      }
    }
  }

  const semanticMatch = evaluateSemanticComponents(requirement, context);
  if (semanticMatch?.status === "SUPPORTED" && canUseSemanticFastMatch(requirement)) {
    return semanticMatch;
  }
  if (semanticMatch?.status === "MISSING" && hasMandatorySemanticTargetGap(requirement)) {
    return semanticMatch;
  }

  switch (requirement.kind) {
    case "CONCEPT_DEFINITION":
    case "CONTEXTUAL_FOLLOW_UP":
      return evaluateDefinitionRequirement(requirement, context);
    case "FORMULA":
      return evaluateFormulaRequirement(requirement, context);
    case "FORMULA_WITH_SYMBOLS":
      return evaluateFormulaWithSymbolsRequirement(requirement, context);
    case "SYMBOL_DEFINITION":
      return evaluateSymbolRequirement(requirement, context);
    case "CALCULATION":
      return evaluateCalculationRequirement(requirement, context);
    case "COMPARISON":
      return evaluateComparisonRequirement(requirement, context);
    case "MULTI_OPTION_COMPARISON":
      return evaluateMultiOptionRequirement(requirement, context);
    case "RELATION_MECHANISM_CONSEQUENCE":
      return evaluateRelationRequirement(requirement, context);
    case "PROCESS_EXPLANATION":
      return evaluateProcessRequirement(requirement, context);
    case "FACT_LOOKUP":
      return evaluateFactLookupRequirement(requirement, context);
    case "PROCEDURE_METHOD":
      return evaluateProcedureMethodRequirement(requirement, context);
    case "PASSAGE_INTERPRETATION":
      return evaluatePassageInterpretationRequirement(requirement, context);
  }
}

function canUseSemanticFastMatch(requirement: RequestRequirement): boolean {
  if (requirement.kind === "CALCULATION") return false;
  if (
    requirement.kind === "FORMULA_WITH_SYMBOLS" ||
    requirement.kind === "SYMBOL_DEFINITION" ||
    (requirement.kind === "FORMULA" &&
      ((requirement.requiredSymbols?.length ?? 0) > 0 ||
        requirement.requestedAction === "STATE_FORMULA"))
  ) {
    return false;
  }
  if (
    requirement.kind === "FACT_LOOKUP" &&
    (requirement.requestedFacet === "UNIT" ||
      /\b(?:variables?|symbols?|units?|kinds?)\b/i.test(requirement.requestedFact ?? ""))
  ) {
    return false;
  }
  if (requirement.kind === "CONCEPT_DEFINITION" && requirement.targetConcepts.length > 1) {
    return false;
  }
  if (
    requirement.kind === "RELATION_MECHANISM_CONSEQUENCE" &&
    requirement.requestedFacet === "CONSEQUENCE" &&
    Boolean(requirement.requestedRelation)
  ) {
    return false;
  }
  return true;
}

function evaluateSemanticComponents(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch | undefined {
  const required = requirement.requiredSemanticComponents ?? [];
  if (required.length === 0) return undefined;

  const supportRefs: CapabilitySupportRef[] = [];
  const missing: string[] = [];

  for (const requiredComponent of required) {
    const evidenceComponent = findEvidenceSemanticComponent(requiredComponent, context);
    if (!evidenceComponent?.sourceCapabilityId) {
      missing.push(semanticMissingLabel(requiredComponent));
      continue;
    }
    supportRefs.push(
      supportRef(
        requirement.id,
        evidenceComponent.sourceCapabilityId,
        allowedUsesForSemanticComponent(requiredComponent)
      )
    );
  }

  return buildMatchFromMissing(requirement.id, supportRefs, missing);
}

function findEvidenceSemanticComponent(
  requiredComponent: SemanticComponent,
  context: MatchContext
): SemanticComponent | undefined {
  return context.semanticComponents.find((candidate) => {
    if (
      requiredComponent.kind === "METHOD" &&
      !semanticMethodHasRequiredOperationSet(requiredComponent, candidate)
    ) {
      return false;
    }
    if (
      requiredComponent.kind === "PROCESS" &&
      candidate.kind === "RELATION" &&
      !hasProcessMechanismText(candidate.text)
    ) {
      return false;
    }
    if (
      requiredComponent.kind === "DEFINITION" &&
      candidate.kind === "PROCESS" &&
      requiredComponent.concept &&
      semanticConceptMatches(requiredComponent.concept, candidate.concept) &&
      hasProcessMechanismText(candidate.text)
    ) {
      return true;
    }
    if (
      semanticComponentMatches(requiredComponent, candidate) ||
      semanticComponentRelationMatches(requiredComponent, candidate)
    ) {
      return true;
    }
    if (
      requiredComponent.kind === "COMPARISON_SIDE" &&
      requiredComponent.concept &&
      candidate.concept?.baseConcept === requiredComponent.concept.baseConcept
    ) {
      return ["DEFINITION", "RELATION", "PROCESS", "FORMULA", "FUNCTION", "PURPOSE", "COMPARISON_SIDE"].includes(candidate.kind);
    }
    return false;
  });
}

function semanticMethodHasRequiredOperationSet(
  requiredComponent: SemanticComponent,
  candidate: SemanticComponent
): boolean {
  if (candidate.kind !== "METHOD") return true;
  const requestedConcept = normalizedText(
    `${requiredComponent.concept?.baseConcept ?? ""} ${requiredComponent.text ?? ""}`
  );
  if (!/\b(?:mean|average|arithmetic mean)\b/.test(requestedConcept)) {
    return true;
  }

  const evidenceText = normalizedText(candidate.text ?? "");
  return (
    /\b(?:add|adds|adding|sum|sums|total)\b/.test(evidenceText) &&
    /\b(?:divide|dividing|divided)\b/.test(evidenceText) &&
    /\b(?:number|count|values?)\b/.test(evidenceText)
  );
}

function allowedUsesForSemanticComponent(component: SemanticComponent): AllowedEvidenceUse[] {
  switch (component.kind) {
    case "FORMULA":
      return ["FORMULA"];
    case "SYMBOL":
      return ["SYMBOL"];
    case "QUANTITY":
      return ["CALCULATE"];
    case "METHOD":
      return ["PROCESS", "CALCULATE"];
    case "COMPARISON_SIDE":
      return ["COMPARE"];
    case "PROCESS":
      return ["PROCESS"];
    case "RELATION":
    case "FUNCTION":
      return ["RELATION"];
    case "CONSEQUENCE":
      return ["CONSEQUENCE"];
    case "CONDITION":
      return ["DEFINE", "FORMULA"];
    case "LIMITATION":
    case "PURPOSE":
    case "UNIT":
    case "DEFINITION":
    case "EXPLICIT_FACT":
    case "PASSAGE_INTERPRETATION":
    default:
      return ["DEFINE"];
  }
}

function semanticMissingLabel(component: SemanticComponent) {
  return [
    component.kind.toLowerCase(),
    component.concept?.baseConcept,
    component.symbol,
    component.relation,
    component.object,
  ].filter(Boolean).join(":") || component.kind.toLowerCase();
}

function hasMandatorySemanticTargetGap(requirement: RequestRequirement) {
  if (requirement.kind === "SYMBOL_DEFINITION") return false;
  return (requirement.requiredSemanticComponents ?? []).some(
    (component) =>
      ["FORMULA", "PROCESS", "PURPOSE", "UNIT", "SYMBOL"].includes(component.kind) &&
      !component.concept?.baseConcept &&
      !component.symbol
  );
}

function evaluateDefinitionRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  const targets = canonicalTargetIds(requirement, context.request);
  if (targets.length === 0) {
    return buildMatch(requirement.id, "MISSING", [], ["definition target"], []);
  }

  const supportRefs: CapabilitySupportRef[] = [];
  const missing: string[] = [];

  for (const target of targets) {
    const definition = context.definitions.find(
      (candidate) =>
        candidate.polarity === "POSITIVE" && candidate.canonicalConcept.id === target
    );
    if (!definition) {
      const formula = context.formulas.find(
        (candidate) =>
          candidate.canonicalConcept?.id === target || candidate.outputQuantity === target
      );
      if (formula) {
        supportRefs.push(supportRef(requirement.id, formula.id, ["DEFINE", "FORMULA"]));
      } else {
        missing.push(`definition:${target}`);
      }
      continue;
    }
    supportRefs.push(supportRef(requirement.id, definition.id, ["DEFINE"]));
  }

  return buildMatchFromMissing(requirement.id, supportRefs, missing);
}

function evaluateFormulaRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  const formula = findFormula(requirement, context);
  if (!formula) {
    return buildMatch(requirement.id, "MISSING", [], ["formula"], []);
  }

  return buildMatch(requirement.id, "SUPPORTED", [
    supportRef(requirement.id, formula.id, ["FORMULA"]),
  ]);
}

function evaluateFormulaWithSymbolsRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  const formula = findFormula(requirement, context);
  const supportRefs: CapabilitySupportRef[] = [];
  const missing: string[] = [];

  if (formula) {
    supportRefs.push(supportRef(requirement.id, formula.id, ["FORMULA"]));
  } else {
    missing.push("formula");
  }

  for (const symbol of requirement.requiredSymbols ?? []) {
    const symbolDefinition = findPositiveSymbolDefinitionForRequirement(symbol, requirement, formula, context);
    if (symbolDefinition) {
      supportRefs.push(supportRef(requirement.id, symbolDefinition.id, ["SYMBOL"]));
    } else {
      missing.push(`symbol:${symbol}`);
    }
  }

  return buildMatchFromMissing(requirement.id, supportRefs, missing);
}

function evaluateSymbolRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  const supportRefs: CapabilitySupportRef[] = [];
  const missing: string[] = [];
  const formula = requirement.formulaContext ? findFormula(requirement, context) : undefined;

  if (requirement.formulaContext) {
    if (formula) {
      supportRefs.push(supportRef(requirement.id, formula.id, ["FORMULA"]));
    } else {
      missing.push("formula");
    }
  }

  for (const symbol of requirement.requiredSymbols ?? []) {
    const symbolDefinition = findPositiveSymbolDefinitionForRequirement(symbol, requirement, formula, context);
    if (symbolDefinition) {
      supportRefs.push(supportRef(requirement.id, symbolDefinition.id, ["SYMBOL"]));
    } else {
      missing.push(`symbol:${symbol}`);
    }
  }

  return buildMatchFromMissing(requirement.id, supportRefs, missing);
}

function evaluateCalculationRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  if (requirement.semanticOwner === "BOUNDED_PROBABILITY") {
    const boundedProbabilitySupport = findBoundedProbabilityCalculationSupport(
      requirement,
      context
    );
    return boundedProbabilitySupport.length > 0
      ? buildMatch(requirement.id, "SUPPORTED", boundedProbabilitySupport)
      : buildMatch(
          requirement.id,
          "MISSING",
          [],
          ["valid bounded probability inputs"]
        );
  }

  const requiredMethodSupport = findRequiredCalculationMethodSupport(
    requirement,
    context
  );
  if (requirement.calculationMethodKind && requiredMethodSupport.length === 0) {
    return buildMatch(
      requirement.id,
      "MISSING",
      [],
      [`calculation method:${requirement.calculationMethodKind}`]
    );
  }

  const ratioShareSupport = findRatioShareCalculationSupport(requirement, context);
  if (ratioShareSupport.length > 0) {
    return buildMatch(
      requirement.id,
      "SUPPORTED",
      uniqueSupportRefs([...ratioShareSupport, ...requiredMethodSupport])
    );
  }

  const paths = buildCalculationPaths(requirement, context);
  const completePath = paths.find((path) => path.complete);
  if (!completePath) {
    const explicitInputFallback =
      paths.length === 0
        ? findExplicitInputCalculationSupport(requirement, context)
        : [];
    if (explicitInputFallback.length > 0) {
      return buildMatch(
        requirement.id,
        "SUPPORTED",
        uniqueSupportRefs([...explicitInputFallback, ...requiredMethodSupport])
      );
    }

    const missing = paths.length > 0
      ? uniqueStrings(
          paths.flatMap((path) =>
            path.requiredInputs
              .filter((input) =>
                !path.availableInputs.some((available) =>
                  semanticComponentMatches(input, available)
                )
              )
              .map(calculationInputMissingLabel)
          )
        )
      : ["calculation method"];

    return buildMatch(requirement.id, "MISSING", [], missing, []);
  }

  const supportRefs = uniqueSupportRefs([
    supportRef(requirement.id, completePath.formulaCapabilityId, ["CALCULATE", "FORMULA"]),
    ...completePath.availableInputs
      .map((input) => input.sourceCapabilityId)
      .filter((id): id is string => Boolean(id))
      .map((id) => supportRef(requirement.id, id, ["CALCULATE"])),
    ...requiredMethodSupport,
  ]);

  return buildMatch(requirement.id, "SUPPORTED", supportRefs);
}

function findExplicitInputCalculationSupport(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilitySupportRef[] {
  const explicitInputs = requirement.requiredInputs ?? [];
  if (explicitInputs.length === 0 || (requirement.requiredInputConcepts ?? []).length > 0) {
    return [];
  }
  const methodAuthority = findCalculationMethodAuthority(requirement, context);
  const calculationFact = methodAuthority ?? findCalculationFact(requirement, context);
  if (!calculationFact) return [];

  const evidenceInputs = explicitInputs.filter((input) => !containsNumericLiteral(input));
  const inputNumerics = evidenceInputs
    .map((input) => findNumericInput(input, context))
    .filter((numeric): numeric is NumericCapability => Boolean(numeric));
  if (inputNumerics.length !== evidenceInputs.length) return [];

  return uniqueSupportRefs([
    supportRef(requirement.id, calculationFact.id, ["CALCULATE"]),
    ...inputNumerics.map((numeric) => supportRef(requirement.id, numeric.id, ["CALCULATE"])),
  ]);
}

function findRequiredCalculationMethodSupport(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilitySupportRef[] {
  if (!requirement.calculationMethodKind) return [];
  const method = findCalculationMethodAuthority(requirement, context);
  return method?.calculationMethodKind === requirement.calculationMethodKind
    ? [supportRef(requirement.id, method.id, ["CALCULATE", "PROCESS"])]
    : [];
}

function containsNumericLiteral(value: string): boolean {
  return /[-+]?\d+(?:\.\d+)?/.test(value);
}

function findCalculationMethodAuthority(
  requirement: RequestRequirement,
  context: MatchContext
) {
  if (requirement.calculationMethodKind) {
    const typed = context.methods.find(
      (method) => method.calculationMethodKind === requirement.calculationMethodKind
    );
    if (typed) return typed;
  }
  const targetIds = new Set(canonicalTargetIds(requirement, context.request));
  if (targetIds.size === 0) return undefined;

  return context.methods.find((method) => {
    const methodConceptIds = new Set([
      method.canonicalConcept?.id,
      ...(method.semanticComponents ?? []).map(
        (component) => component.concept?.baseConcept
      ),
    ].filter((value): value is string => Boolean(value)));
    return [...targetIds].some((target) => methodConceptIds.has(target)) &&
      methodHasRequiredOperationSet(method, requirement, context);
  });
}

function evaluateComparisonRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  const sides = requirement.comparisonSides?.length
    ? requirement.comparisonSides
    : requirement.targetConcepts;
  const supportRefs: CapabilitySupportRef[] = [];
  const missing: string[] = [];

  for (const side of sides) {
    const sideSupport = isMethodSelectionRequirement(requirement)
      ? findMethodSelectionSideSupport(side, requirement, context)
      : findComparisonSide(side, context) ??
        findDefinitionForConcept(side, context) ??
        findSemanticComparisonSideSupport(side, requirement, context);
    if (sideSupport) {
      supportRefs.push(supportRef(requirement.id, sideSupport.id, ["COMPARE"]));
    } else {
      missing.push(`comparison-side:${side}`);
    }
  }

  return buildMatchFromMissing(requirement.id, supportRefs, missing);
}

function findSemanticComparisonSideSupport(
  side: string,
  requirement: RequestRequirement,
  context: MatchContext
): { id: string } | undefined {
  const sideId = canonicalizeConcept(side, context.request).id;
  const component = context.semanticComponents.find((candidate) => {
    if (!candidate.sourceCapabilityId || candidate.concept?.baseConcept !== sideId) {
      return false;
    }
    return ["DEFINITION", "RELATION", "PROCESS", "FORMULA", "FUNCTION", "PURPOSE", "COMPARISON_SIDE"].includes(candidate.kind);
  });
  if (component?.sourceCapabilityId) return { id: component.sourceCapabilityId };

  return [
    ...context.relations,
    ...context.processes,
    ...context.methods,
    ...context.explicitFacts,
  ].find((candidate) => {
    const text = "subject" in candidate
      ? `${candidate.subject} ${candidate.relation} ${candidate.object}`
      : "process" in candidate
        ? `${candidate.process} ${candidate.fact}`
        : "method" in candidate
          ? `${candidate.method} ${candidate.stepsText}`
          : `${candidate.factKey} ${candidate.factText}`;
    const candidateSideId = canonicalizeConcept(
      "subject" in candidate
        ? candidate.subject
        : "process" in candidate
          ? candidate.process
          : "method" in candidate
            ? candidate.method
            : candidate.canonicalConcept?.label ?? candidate.factKey,
      context.request
    ).id;
    return candidateSideId === sideId && normalizedText(text).length > 0;
  });
}

function isMethodSelectionRequirement(requirement: RequestRequirement): boolean {
  return (
    requirement.requestedAction === "SELECT_METHOD" ||
    (requirement.constraints ?? []).includes("method selection")
  );
}

function findMethodSelectionSideSupport(
  side: string,
  requirement: RequestRequirement,
  context: MatchContext
): { id: string } | undefined {
  const sideId = canonicalizeConcept(side, context.request).id;
  const semanticSupport = context.semanticComponents.find((candidate) => {
    if (!candidate.sourceCapabilityId || candidate.concept?.baseConcept !== sideId) {
      return false;
    }
    return ["METHOD", "PROCESS", "RELATION", "LIMITATION", "CONSEQUENCE"].includes(
      candidate.kind
    );
  });
  if (semanticSupport?.sourceCapabilityId) {
    return { id: semanticSupport.sourceCapabilityId };
  }

  const method = context.methods.find(
    (candidate) =>
      candidate.canonicalConcept?.id === sideId ||
      canonicalizeConcept(candidate.method, context.request).id === sideId
  );
  if (method) return { id: method.id };

  const process = context.processes.find(
    (candidate) => canonicalizeConcept(candidate.process, context.request).id === sideId
  );
  if (process) return { id: process.id };

  const definition = findDefinitionForConcept(side, context);
  if (
    definition &&
    /\b(?:can|used|use|separates?|recover|when|from|by|limitation|cannot|can not)\b/i.test(
      definition.definitionText
    )
  ) {
    return { id: definition.id };
  }

  return undefined;
}

function evaluateMultiOptionRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  const supportRefs: CapabilitySupportRef[] = [];
  const missing: string[] = [];
  const requiredOptions = requestedComparisonOptions(requirement);
  const optionGroups = buildNumericOptionGroups(context.numerics);
  const needsUnitRate = requirement.comparisonMetric === "UNIT_RATE";

  if (requiredOptions.length > 0 && !usesPlaceholderOptions(requiredOptions.map((option) => option.label))) {
    for (const option of requiredOptions) {
      const optionValues = optionGroups.find((group) => optionMatchesGroup(option, group));

      if (optionValues?.price && optionValues.quantity && (!needsUnitRate || optionValues.quantity.value !== 0)) {
        supportRefs.push(
          supportRef(requirement.id, optionValues.price.id, ["COMPARE", "CALCULATE"]),
          supportRef(requirement.id, optionValues.quantity.id, ["COMPARE", "CALCULATE"])
        );
      } else {
        missing.push(`option-components:${option.id}`);
      }
    }

    if (needsUnitRate && !comparisonDirectionResolved(requirement)) {
      missing.push("comparison-direction");
    }
    return buildMatchFromMissing(requirement.id, supportRefs, missing);
  }

  const sides = requirement.comparisonSides ?? [];

  if (usesPlaceholderOptions(sides)) {
    const completeGroups = optionGroups.filter((group) => group.price && group.quantity);
    for (const group of completeGroups) {
      if (group.price) supportRefs.push(supportRef(requirement.id, group.price.id, ["COMPARE", "CALCULATE"]));
      if (group.quantity) supportRefs.push(supportRef(requirement.id, group.quantity.id, ["COMPARE", "CALCULATE"]));
    }
    if (completeGroups.length < Math.max(2, sides.length)) {
      missing.push(`option-components:${completeGroups.length + 1}`);
    }
    return buildMatchFromMissing(requirement.id, supportRefs, missing);
  }

  for (const side of sides) {
    const optionValues = optionGroups.find((group) =>
      optionMatchesGroup({ id: normalizedText(side), label: side, aliases: [side] }, group)
    );

    if (optionValues?.price && optionValues.quantity) {
      supportRefs.push(
        supportRef(requirement.id, optionValues.price.id, ["COMPARE", "CALCULATE"]),
        supportRef(requirement.id, optionValues.quantity.id, ["COMPARE", "CALCULATE"])
      );
    } else {
      missing.push(`option-components:${normalizedText(side)}`);
    }
  }

  return buildMatchFromMissing(requirement.id, supportRefs, missing);
}

function evaluateRelationRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  const consequence = findConsequence(requirement, context);
  if (consequence) {
    return buildMatch(requirement.id, "SUPPORTED", [
      supportRef(requirement.id, consequence.id, ["CONSEQUENCE"]),
    ]);
  }

  const relation = findRelation(requirement, context);
  if (relation) {
    return buildMatch(requirement.id, "SUPPORTED", [
      supportRef(requirement.id, relation.id, ["RELATION"]),
    ]);
  }

  const functionalDefinition = findFunctionalDefinitionRelation(requirement, context);
  if (functionalDefinition) {
    return buildMatch(requirement.id, "SUPPORTED", [
      supportRef(requirement.id, functionalDefinition.id, ["DEFINE", "RELATION"]),
    ]);
  }

  return buildMatch(
    requirement.id,
    "MISSING",
    [],
    [requirement.requestedRelation ?? "relation"]
  );
}

function evaluateProcessRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  const process = context.processes.find((candidate) =>
    conceptMatches(candidate.process, requirement.targetConcepts, context.request)
  );
  if (!process) {
    const definition = findDefinitionProcessFallback(requirement, context);
    if (definition) {
      return buildMatch(requirement.id, "SUPPORTED", [
        supportRef(requirement.id, definition.id, ["DEFINE", "PROCESS"]),
      ]);
    }

    return buildMatch(
      requirement.id,
      "MISSING",
      [],
      [requirement.requestedProcess ?? "process"]
    );
  }

  return buildMatch(requirement.id, "SUPPORTED", [
    supportRef(requirement.id, process.id, ["PROCESS"]),
  ]);
}

function findDefinitionProcessFallback(
  requirement: RequestRequirement,
  context: MatchContext
): { id: string } | undefined {
  const targetIds = canonicalTargetIds(requirement, context.request);
  const component = context.semanticComponents.find((candidate) => {
    if (!candidate.sourceCapabilityId) return false;
    if (!["PROCESS", "METHOD", "RELATION"].includes(candidate.kind)) {
      return false;
    }
    if (candidate.kind === "RELATION" && !hasProcessMechanismText(candidate.text)) {
      return false;
    }
    if (targetIds.length === 0) return false;
    return Boolean(
      candidate.concept && targetIds.includes(candidate.concept.baseConcept)
    );
  });
  if (component?.sourceCapabilityId) {
    return { id: component.sourceCapabilityId };
  }

  return context.definitions.find(
    (definition) =>
      definition.polarity === "POSITIVE" &&
      targetIds.includes(definition.canonicalConcept.id) &&
      definition.semanticComponents?.some((candidate) => candidate.kind === "PROCESS")
  );
}

function hasProcessMechanismText(value: string | undefined): boolean {
  return /\b(?:process\s+by\s+which|happens?\s+when|uses?\s+.+?\s+to|changes?\s+.+?\s+(?:into|to)|converts?\s+.+?\s+(?:into|to)|produces?|forms?|transfers?|moves?|passes?|separates?)\b/i.test(
    value ?? ""
  );
}

function evaluateFactLookupRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  if (requirement.requestedAction === "DEFINE_VARIABLES") {
    const support = findFormulaVariableSupport(requirement, context);
    return support.length
      ? buildMatch(requirement.id, "SUPPORTED", support)
      : buildMatch(requirement.id, "MISSING", [], ["formula variable definitions"]);
  }

  const conditionSupport = findConditionFactSupport(requirement, context);
  if (conditionSupport.length > 0) {
    return buildMatch(requirement.id, "SUPPORTED", conditionSupport);
  }

  if (isClosedFormulaUnitRequirement(requirement, context)) {
    const unitSupport = findUnitFactSupport(requirement, context);
    const conflicts = context.conflicts.filter(conflict =>
      conflict.scopeKey.startsWith("value:unit:") &&
      unitSupport.some(ref => conflict.conflictingCapabilityIds.includes(ref.capabilityId))
    );
    if (conflicts.length) {
      return buildMatch(requirement.id, "CONFLICTING", [], [], conflicts.map(item => item.id));
    }
    return unitSupport.length > 0
      ? buildMatch(requirement.id, "SUPPORTED", unitSupport)
      : buildMatch(
          requirement.id,
          "MISSING",
          [],
          ["complete formula symbol units"]
        );
  }

  const unitSupport = findUnitFactSupport(requirement, context);
  if (unitSupport.length > 0) {
    return buildMatch(requirement.id, "SUPPORTED", unitSupport);
  }

  const explanationContextSupport = findExplanationContextSupport(requirement, context);
  if (explanationContextSupport.length > 0) {
    return buildMatch(requirement.id, "SUPPORTED", explanationContextSupport);
  }

  const event = findEventFact(requirement, context);
  if (event) {
    return buildMatch(requirement.id, "SUPPORTED", [
      supportRef(requirement.id, event.id, ["CALCULATE", "DEFINE"]),
    ]);
  }

  const fact = findExplicitFact(requirement, context);
  if (fact) {
    return buildMatch(requirement.id, "SUPPORTED", [
      supportRef(requirement.id, fact.id, ["DEFINE"]),
    ]);
  }

  const definitionFact = findDefinitionFact(requirement, context);
  if (definitionFact) {
    return buildMatch(requirement.id, "SUPPORTED", [
      supportRef(requirement.id, definitionFact.id, ["DEFINE"]),
    ]);
  }

  return buildMatch(
    requirement.id,
    "MISSING",
    [],
    [requirement.requestedFact ?? requirement.requestedEvent ?? "explicit fact"]
  );
}

function evaluateProcedureMethodRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  const method = findMethod(requirement, context);
  if (method) {
    return buildMatch(requirement.id, "SUPPORTED", [
      supportRef(requirement.id, method.id, ["PROCESS", "CALCULATE"]),
    ]);
  }

  if (requirement.requestedAction === "EXPLAIN" &&
      /^(?:calculate|compute|work out)\s/.test(requirement.requestedMethod ?? "")) {
    const formula = context.formulas.find((candidate) =>
      candidate.canonicalConcept?.id === requirement.baseConcept?.baseConcept &&
      candidate.outputQuantity && !normalizeSymbol(candidate.outputQuantity) &&
      canonicalizeConcept(candidate.outputQuantity, context.request).id === candidate.canonicalConcept?.id &&
      /\b(?:divided by|multiplied by|times|plus|minus|over|per)\b/i.test(candidate.evidenceSpan.text)
    );
    if (formula) {
      return buildMatch(requirement.id, "SUPPORTED", [
        supportRef(requirement.id, formula.id, ["FORMULA"]),
      ]);
    }
  }

  const process = context.processes.find((candidate) =>
    requirement.requestedMethod
      ? semanticTextMatches(
          `${candidate.process} ${candidate.fact}`,
          requirement.requestedMethod
        )
      : conceptMatches(candidate.process, requirement.targetConcepts, context.request)
  );
  if (process) {
    return buildMatch(requirement.id, "SUPPORTED", [
      supportRef(requirement.id, process.id, ["PROCESS"]),
    ]);
  }

  const workedExampleSupport = findWorkedExampleSupport(requirement, context);
  if (workedExampleSupport.length > 0) {
    return buildMatch(requirement.id, "SUPPORTED", workedExampleSupport);
  }

  return buildMatch(
    requirement.id,
    "MISSING",
    [],
    [requirement.requestedMethod ?? "method"]
  );
}

function evaluatePassageInterpretationRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  const interpretation = context.passageInterpretations.find((candidate) => {
    if (requirement.passageTask && candidate.interpretationType !== requirement.passageTask) {
      return false;
    }
    const requested = normalizedText(
      `${requirement.requestedFact ?? ""} ${requirement.targetConcepts.join(" ")}`
    );
    if (!requested) return true;
    return semanticTextMatches(
      `${candidate.targetText ?? ""} ${candidate.interpretationText} ${candidate.evidenceSpan.text}`,
      requested
    );
  });
  if (interpretation) {
    return buildMatch(requirement.id, "SUPPORTED", [
      supportRef(requirement.id, interpretation.id, ["DEFINE"]),
    ]);
  }

  const definition = requirement.targetConcepts
    .map((target) => findDefinitionForConcept(target, context))
    .find(Boolean);
  if (definition) {
    return buildMatch(requirement.id, "SUPPORTED", [
      supportRef(requirement.id, definition.id, ["DEFINE"]),
    ]);
  }

  return buildMatch(
    requirement.id,
    "MISSING",
    [],
    [requirement.requestedFact ?? requirement.passageTask ?? "passage interpretation"]
  );
}

function evaluateMultiPartRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  const children = requirement.childRequirements ?? [];
  // One formula contract can render its facets, not a second independent
  // task. Even two supported tasks must not become a partial answer.
  if (requirement.requestedAction === "INDEPENDENT_TASKS") {
    return buildMatch(requirement.id, "MISSING", [], ["combined answer format"]);
  }
  if (children.length === 0) {
    return buildMatch(requirement.id, "MISSING", [], ["child requirements"], []);
  }

  const childMatches = children.map((child) => evaluateDirectRequirement(child, context));
  const conflictIds = childMatches.flatMap((match) => match.conflictIds);
  if (conflictIds.length > 0) {
    return buildMatch(requirement.id, "CONFLICTING", [], [], conflictIds);
  }

  const missing = childMatches.flatMap((match) => match.missingComponents);
  if (missing.length > 0) {
    return buildMatch(
      requirement.id,
      "MISSING",
      remapSupportRefs(childMatches.flatMap((match) => match.supportRefs), requirement.id),
      missing
    );
  }

  return buildMatch(
    requirement.id,
    "SUPPORTED",
    remapSupportRefs(childMatches.flatMap((match) => match.supportRefs), requirement.id)
  );
}

function buildNumericOptionGroups(numerics: NumericCapability[]) {
  const groups = new Map<
    string,
    {
      label: string;
      aliases: string[];
      price?: NumericCapability;
      quantity?: NumericCapability;
    }
  >();

  for (const numeric of numerics) {
    const label = normalizedText(numeric.optionId ?? "");
    if (!label) continue;
    const existing = groups.get(label) ?? { label, aliases: optionAliases(label) };
    if (numeric.semanticRole === "OPTION_PRICE") {
      existing.price = existing.price ?? numeric;
    }
    if (numeric.semanticRole === "OPTION_QUANTITY") {
      existing.quantity = existing.quantity ?? numeric;
    }
    groups.set(label, existing);
  }

  return [...groups.values()].sort((left, right) => left.label.localeCompare(right.label));
}

function requestedComparisonOptions(requirement: RequestRequirement) {
  if (requirement.comparisonOptions?.length) {
    return requirement.comparisonOptions;
  }
  return (requirement.comparisonSides ?? [])
    .filter((side) => !/^option\s+\d+$/i.test(normalizedText(side)))
    .map((side) => ({
      id: normalizedText(side),
      label: side,
      aliases: optionAliases(side),
    }));
}

function optionMatchesGroup(
  option: { id: string; label: string; aliases?: string[] },
  group: { label: string; aliases?: string[] }
) {
  const optionAliases = new Set(
    [option.id, option.label, ...(option.aliases ?? [])]
      .map(normalizedText)
      .filter(Boolean)
  );
  const groupAliases = [group.label, ...(group.aliases ?? [])]
    .map(normalizedText)
    .filter(Boolean);
  return groupAliases.some((alias) => optionAliases.has(alias));
}

function optionAliases(label: string): string[] {
  const normalized = normalizedText(label);
  const compact = normalized.replace(/\s+/g, "");
  const suffix = normalized.match(/\b([a-z0-9]+)$/)?.[1] ?? "";
  return uniqueStrings([label, normalized, compact, suffix]);
}

function comparisonDirectionResolved(requirement: RequestRequirement) {
  return Boolean(requirement.comparisonDirection);
}

function usesPlaceholderOptions(sides: string[]) {
  return (
    sides.length === 0 ||
    sides.every((side) => /^option\s+\d+$/i.test(normalizedText(side)))
  );
}

function findRelevantConflicts(
  requirement: RequestRequirement,
  context: MatchContext
): string[] {
  const targetIds = canonicalTargetIds(requirement, context.request);
  const normalizedSymbols = (requirement.requiredSymbols ?? [])
    .map((symbol) => normalizeSymbol(symbol)?.normalized)
    .filter((symbol): symbol is string => Boolean(symbol));

  return context.conflicts
    .filter((conflict) => {
      if (
        conflictMatchesRequiredSemanticRelation(
          conflict,
          requirement,
          context,
          targetIds
        )
      ) {
        return true;
      }
      if (
        conflict.conflictType === "VALUE_CONFLICT" &&
        valueConflictAppliesToRequirement(
          conflict.scopeKey,
          requirement,
          targetIds,
          normalizedSymbols
        )
      ) {
        return true;
      }
      if (
        conflict.conflictType === "DEFINITION_CONFLICT" &&
        (targetIds.some((target) => conflict.scopeKey === `definition:${target}`) ||
          (isFormulaRequirement(requirement) &&
            targetIds.length === 0 &&
            conflict.scopeKey.startsWith("definition:")))
      ) {
        return true;
      }
      if (
        conflict.conflictType === "FORMULA_CONFLICT" &&
        (!requirement.formulaContext &&
          ((isFormulaRequirement(requirement) &&
          targetIds.length === 0 &&
          normalizedSymbols.length === 0) ||
          targetIds.some((target) => formulaConflictScopeMatches(conflict.scopeKey, target)) ||
          (targetIds.length === 0 && normalizedSymbols.some((symbol) =>
            formulaConflictScopeMatches(conflict.scopeKey, symbol)))))
      ) {
        return true;
      }
      if (
        conflict.conflictType === "NUMERIC_VALUE_CONFLICT" &&
        requirement.kind === "CALCULATION"
      ) {
        const inputs = requirement.requiredInputs ?? [];
        return (
          targetIds.some((target) => conflict.scopeKey.includes(target)) ||
          inputs.some((input) => {
            const parsed = parseInputValue(input);
            return parsed?.unit ? conflict.scopeKey.includes(parsed.unit) : false;
          })
        );
      }
      if (
        conflict.conflictType === "RELATION_CONFLICT" &&
        requirement.kind === "RELATION_MECHANISM_CONSEQUENCE"
      ) {
        const requested = normalizedText(requirement.requestedRelation ?? "");
        return requested.length > 0 && conflict.scopeKey.includes(requested.split(" ")[0] ?? "");
      }
      if (
        conflict.conflictType === "EXPLICIT_FACT_CONFLICT" &&
        (requirement.kind === "FACT_LOOKUP" || requirement.kind === "CONCEPT_DEFINITION")
      ) {
        const requested = normalizedText(
          `${requirement.requestedFact ?? ""} ${requirement.targetConcepts.join(" ")}`
        );
        return (
          (requirement.kind === "FACT_LOOKUP" &&
            requirement.requestedFacet === "CONDITION" &&
            conflict.scopeKey.includes("condition") &&
            targetIds.some((target) => conflict.scopeKey.includes(target))) ||
          (conflict.scopeKey === "fact:answer" && /\banswer\b/.test(requested)) ||
          (conflict.scopeKey === "fact:identifier" && /\bidentifier|question\b/.test(requested))
        );
      }
      return false;
    })
    .map((conflict) => conflict.id);
}

function conflictMatchesRequiredSemanticRelation(
  conflict: ConflictCapability,
  requirement: RequestRequirement,
  context: MatchContext,
  targetIds: string[]
): boolean {
  if (conflict.conflictType !== "DEFINITION_CONFLICT") {
    return false;
  }

  const requiredComponents = requiredConflictComponents(requirement, context);
  if (requiredComponents.length === 0) return false;

  const conflictComponents = conflict.conflictingCapabilityIds.flatMap((id) =>
    semanticComponentsForCapability(id, context)
  );
  if (
    conflictComponents.some((candidate) =>
      requiredComponents.some((required) =>
        conflictComponentMatchesRequired(required, candidate)
      )
    )
  ) {
    return true;
  }

  if (conflict.conflictType === "DEFINITION_CONFLICT") {
    return conflictComponents.some((component) =>
      component.concept
        ? targetIds.includes(component.concept.baseConcept)
        : false
    );
  }

  return false;
}

function requiredConflictComponents(
  requirement: RequestRequirement,
  context: MatchContext
): SemanticComponent[] {
  const explicit = requirement.requiredSemanticComponents ?? [];
  if (explicit.length > 0) return explicit;

  const targetIds = canonicalTargetIds(requirement, context.request);
  const semanticKind = semanticKindForRequirement(requirement);
  if (!semanticKind || targetIds.length === 0) return [];

  return targetIds.map((target) => ({
    kind: semanticKind,
    concept: {
      baseConcept: target,
      facet: semanticKindForConceptFacet(semanticKind),
      subjectId: requirement.subjectId,
      topicId: requirement.topicId,
    },
    text: [
      requirement.requestedRelation,
      requirement.requestedFact,
      requirement.requestedMethod,
      requirement.requestedProcess,
    ].filter(Boolean).join(" "),
  }));
}

function semanticKindForRequirement(
  requirement: RequestRequirement
): SemanticComponent["kind"] | undefined {
  switch (requirement.kind) {
    case "CONCEPT_DEFINITION":
    case "CONTEXTUAL_FOLLOW_UP":
      return "DEFINITION";
    case "FORMULA":
    case "FORMULA_WITH_SYMBOLS":
      return "FORMULA";
    case "SYMBOL_DEFINITION":
      return "SYMBOL";
    case "CALCULATION":
      return "QUANTITY";
    case "COMPARISON":
      return "COMPARISON_SIDE";
    case "MULTI_OPTION_COMPARISON":
      return "QUANTITY";
    case "RELATION_MECHANISM_CONSEQUENCE":
      return requirement.requestedFacet === "CONSEQUENCE"
        ? "CONSEQUENCE"
        : "RELATION";
    case "PROCESS_EXPLANATION":
      return "PROCESS";
    case "FACT_LOOKUP":
      if (requirement.requestedFacet === "UNIT") return "UNIT";
      if (requirement.requestedFacet === "CONDITION") return "CONDITION";
      if (requirement.requestedFacet === "FORMULA") return "FORMULA";
      return "EXPLICIT_FACT";
    case "PROCEDURE_METHOD":
      return "METHOD";
    case "PASSAGE_INTERPRETATION":
      return "PASSAGE_INTERPRETATION";
    case "MULTI_PART":
      return undefined;
  }
}

function semanticKindForConceptFacet(
  kind: SemanticComponent["kind"]
): SemanticFacet | undefined {
  switch (kind) {
    case "FORMULA":
    case "UNIT":
    case "CONDITION":
    case "METHOD":
    case "PROCESS":
    case "CONSEQUENCE":
    case "DEFINITION":
      return kind;
    default:
      return undefined;
  }
}

function semanticComponentsForCapability(
  capabilityId: string,
  context: MatchContext
): SemanticComponent[] {
  const capability = context.educationalCapabilitiesById.get(capabilityId);
  return capability?.semanticComponents ?? [];
}

function conflictComponentMatchesRequired(
  required: SemanticComponent,
  candidate: SemanticComponent
): boolean {
  if (
    semanticComponentMatches(required, candidate) ||
    semanticComponentRelationMatches(required, candidate)
  ) {
    return true;
  }

  const requiredRelation = semanticRelationFromComponent(required);
  const candidateRelation = semanticRelationFromComponent(candidate);
  if (
    !relationKindsCompatible(
      requiredRelation.relationKind,
      candidateRelation.relationKind
    )
  ) {
    return false;
  }
  if (
    required.concept &&
    !semanticConceptMatches(required.concept, candidate.concept)
  ) {
    return false;
  }
  if (required.symbol && required.symbol !== candidate.symbol) return false;
  return true;
}

function valueConflictAppliesToRequirement(
  scopeKey: string,
  requirement: RequestRequirement,
  targetIds: string[],
  normalizedSymbols: string[]
): boolean {
  if (scopeKey.startsWith("value:definition:")) {
    return targetIds.some((target) => scopeKey === `value:definition:${target}`);
  }

  if (scopeKey.startsWith("value:unit:")) {
    return isUnitRequirement(requirement) &&
      targetIds.some((target) => scopeKey === `value:unit:${target}`);
  }

  if (scopeKey.startsWith("value:symbol:")) {
    if (
      !["SYMBOL_DEFINITION", "FORMULA_WITH_SYMBOLS", "FORMULA"].includes(
        requirement.kind
      )
    ) {
      return false;
    }
    if (!normalizedSymbols.some((symbol) => scopeKey.startsWith(`value:symbol:${symbol}:`))) {
      return false;
    }
    const formulaContext = normalizeFormulaContext(requirement.formulaContext);
    return !formulaContext || scopeKey.includes(`:formula:${formulaContext}`);
  }

  if (scopeKey.startsWith("value:condition:")) {
    return isConditionRequirement(requirement) &&
      targetIds.some((target) => scopeKey === `value:condition:${target}`);
  }

  return false;
}

function isUnitRequirement(requirement: RequestRequirement): boolean {
  return (
    requirement.requestedFacet === "UNIT" ||
    (requirement.requiredSemanticComponents ?? []).some(
      (component) => component.kind === "UNIT"
    ) ||
    /\b(?:units?|measured in)\b/i.test(requirement.requestedFact ?? "")
  );
}

function isConditionRequirement(requirement: RequestRequirement): boolean {
  return (
    requirement.requestedFacet === "CONDITION" ||
    (requirement.requiredSemanticComponents ?? []).some(
      (component) => component.kind === "CONDITION"
    ) ||
    /\b(?:conditions?|applicability|valid when|right angle|perpendicular)\b/i.test(
      `${requirement.requestedRelation ?? ""} ${requirement.requestedFact ?? ""}`
    )
  );
}

function normalizeFormulaContext(context: string | undefined): string | undefined {
  return formulaContextKey(context);
}

function formulaConflictScopeMatches(scopeKey: string, target: string): boolean {
  return scopeKey === `formula:${target}` || scopeKey.startsWith(`formula:${target}:`) || scopeKey.endsWith(`:${target}`);
}

function isFormulaRequirement(requirement: RequestRequirement): boolean {
  return (
    requirement.kind === "FORMULA" ||
    requirement.kind === "FORMULA_WITH_SYMBOLS" ||
    requirement.kind === "CALCULATION"
  );
}

function findFormula(
  requirement: RequestRequirement,
  context: MatchContext
): FormulaCapability | undefined {
  const explicitFormulaContext = requirement.formulaContext;
  if (explicitFormulaContext) {
    if (explicitFormulaContext.startsWith("concept:")) {
      const conceptId = explicitFormulaContext.slice("concept:".length);
      return context.formulas.find(
        (formula) => formula.canonicalConcept?.id === conceptId
      );
    }
    return context.formulas.find((formula) =>
      formulaMatchesExplicitContext(formula, explicitFormulaContext)
    );
  }
  return context.formulas.find((formula) => formulaMatchesRequirement(formula, requirement, context));
}

export function buildCalculationPathsForTest(
  requirement: RequestRequirement,
  input: DecideAnswerabilityInput
): CalculationPath[] {
  const scopedEvidence = input.evidenceCapabilities.filter((capability) =>
    evidenceMatchesScope(input.requestRequirements, capability)
  );
  const conflicts = input.conflicts ?? detectCapabilityConflicts(scopedEvidence);
  return buildCalculationPaths(
    requirement,
    buildMatchContext(input.requestRequirements, scopedEvidence, conflicts)
  );
}

function collectCalculationPaths(
  requirement: RequestRequirement,
  context: MatchContext
): CalculationPath[] {
  const direct = requirement.kind === "CALCULATION"
    ? buildCalculationPaths(requirement, context)
    : [];
  return [
    ...direct,
    ...(requirement.childRequirements ?? []).flatMap((child) =>
      collectCalculationPaths(child, context)
    ),
  ];
}

function buildCalculationPaths(
  requirement: RequestRequirement,
  context: MatchContext
): CalculationPath[] {
  if (requirement.kind !== "CALCULATION") return [];
  return candidateCalculationFormulas(requirement, context).map((formula) => {
    const outputConcept = inferCalculationOutputConcept(requirement, formula, context);
    const requiredInputConcepts = inferRequiredCalculationInputConcepts(
      requirement,
      formula,
      outputConcept,
      context
    );
    const requiredInputs = requiredInputConcepts.map((concept) =>
      makeCalculationInputComponent(concept, requirement)
    );
    const supplied = (requirement.requiredInputs ?? []).flatMap(text => {
      const parsed = parseInputValue(text);
      return parsed?.unit ? [{ ...parsed, text }] : [];
    });
    const requested = requiredInputs.map(input => supplied.filter(value =>
      unitImpliesConcept(value.unit, input.concept?.baseConcept ?? "", "")
    ));
    // A worked example is not a source of missing operands for a different problem.
    const explicit = requested.some(matches => matches.length > 0);
    const availableInputs = requiredInputs
      .map((input, index): SemanticComponent | undefined => {
        const numeric = findNumericForInputComponent(input, context);
        if (!numeric) return undefined;
        if (explicit) {
          const matches = requested[index];
          if (matches.length !== 1) return undefined;
          if (matches[0].value !== numeric.value || !unitExpressionsEqual(matches[0].unit, numeric.unit)) {
            return { ...input, ...matches[0] };
          }
        }
        return availableInputFromNumeric(input, numeric);
      })
      .filter((input): input is SemanticComponent => Boolean(input));
    const inputsComplete = requiredInputs.every((input) =>
      availableInputs.some((available) => semanticComponentMatches(input, available))
    );
    return {
      requirementId: requirement.id,
      formulaCapabilityId: formula.id,
      outputConcept,
      requiredInputs,
      availableInputs,
      complete:
        !formula.identity?.incompatibleOperation &&
        inputsComplete &&
        !hasZeroDenominatorBinding(formula, availableInputs),
    };
  });
}

function hasZeroDenominatorBinding(
  formula: FormulaCapability,
  availableInputs: SemanticComponent[]
) {
  const denominatorText = denominatorSideOfFormula(formula.expression);
  if (!denominatorText) return false;
  return availableInputs.some(
    (input) =>
      input.value === 0 &&
      semanticComponentAppearsInText(input, denominatorText)
  );
}

function denominatorSideOfFormula(expression: string) {
  const rhs = expression.includes("=")
    ? expression.split("=").slice(1).join("=")
    : expression;
  if (!rhs.includes("/")) return "";
  return rhs
    .split("/")
    .slice(1)
    .map((segment) => normalizedText(segment))
    .filter((segment) => !/^\d+(?:\.\d+)?\b/.test(segment))
    .join(" ");
}

function semanticComponentAppearsInText(component: SemanticComponent, text: string) {
  const aliases = [
    component.text,
    component.concept?.baseConcept,
    ...(component.concept?.aliases ?? []),
  ]
    .map((item) => normalizedText(item ?? ""))
    .filter(Boolean);
  return aliases.some((alias) => includesTokens(text, alias));
}

function availableInputFromNumeric(
  input: SemanticComponent,
  numeric: NumericCapability
): SemanticComponent {
  return {
    ...input,
    value: numeric.value,
    unit: numeric.unit,
    text: numeric.evidenceSpan.text,
    sourceCapabilityId: numeric.id,
    resourceChunkId: numeric.resourceChunkId,
    sourceLabel: numeric.sourceLabel,
  };
}

function candidateCalculationFormulas(
  requirement: RequestRequirement,
  context: MatchContext
): FormulaCapability[] {
  const direct = context.formulas.filter((formula) =>
    formulaMatchesRequirement(formula, requirement, context)
  );
  if (direct.length > 0) return direct;

  const targetIds = canonicalTargetIds(requirement, context.request);
  if (targetIds.length === 0) return context.formulas;
  return context.formulas.filter((formula) => {
    const formulaText = normalizedText(
      `${formula.canonicalConcept?.id ?? ""} ${formula.canonicalConcept?.label ?? ""} ${
        formula.expression
      } ${formula.outputQuantity ?? ""}`
    );
    return targetIds.some((target) => formulaText.includes(target.replace(/-/g, " ")));
  });
}

function inferCalculationOutputConcept(
  requirement: RequestRequirement,
  formula: FormulaCapability,
  context: MatchContext
): string {
  return (
    canonicalTargetIds(requirement, context.request)[0] ??
    formula.canonicalConcept?.id ??
    canonicalizeConcept(formula.outputQuantity ?? "calculation", context.request).id
  );
}

function inferRequiredCalculationInputConcepts(
  requirement: RequestRequirement,
  formula: FormulaCapability,
  outputConcept: string,
  context: MatchContext
): string[] {
  const explicit = (requirement.requiredInputConcepts ?? [])
    .map((input) => canonicalizeConcept(input, context.request).id);
  const inputs = formula.symbols.slice(1).map(s => formulaBinding(formula, s.display)?.quantityId);
  const byOutput = formula.identity?.formulaId && inputs.length && inputs.every((id): id is string => !!id)
    ? inputs : calculationInputConceptsForOutput(outputConcept);
  if (explicit.length > 0) return uniqueStrings([...byOutput, ...explicit]);
  if (byOutput.length > 0) return byOutput;

  const formulaText = normalizedText(
    `${formula.expression} ${formula.requiredInputs.join(" ")} ${formula.symbolDefinitions
      .map((symbol) => symbol.meaning ?? "")
      .join(" ")}`
  );
  const byFormulaText = calculationInputConceptsFromText(formulaText);
  if (byFormulaText.length > 0) return byFormulaText;

  return uniqueStrings(
    formula.requiredInputs
      .map((input) =>
        formula.symbolDefinitions.find((symbol) => symbol.symbol.normalized === input)
          ?.canonicalConcept?.id ?? canonicalizeConcept(input, context.request).id
      )
      .filter((input) => input !== outputConcept)
  );
}

function calculationInputConceptsForOutput(outputConcept: string): string[] {
  const map: Record<string, string[]> = {
    speed: ["distance", "time"],
    density: ["mass", "volume"],
    pressure: ["force", "area"],
    force: ["mass", "acceleration"],
    power: ["voltage", "current"],
    "simple-interest": ["principal", "rate", "time"],
    "percentage-change": ["change", "original-value"],
    percentage: ["change", "original-value"],
    probability: ["favourable-outcomes", "total-outcomes"],
  };
  return map[outputConcept] ?? [];
}

function calculationInputConceptsFromText(text: string): string[] {
  return uniqueStrings(
    [
      ["distance", /\bdistance\b|\bmet(?:er|re)s?\b/],
      ["time", /\btime\b|\bseconds?\b|\bminutes?\b|\bhours?\b|\byears?\b/],
      ["mass", /\bmass\b|\bkilograms?\b|\bgrams?\b/],
      ["volume", /\bvolume\b|\bcm3\b|\bcm²\b|\bcm³\b|\bm3\b|\blitres?\b|\bliters?\b/],
      ["force", /\bforce\b|\bnewtons?\b/],
      ["area", /\barea\b/],
      ["voltage", /\bvoltage\b|\bvolts?\b/],
      ["current", /\bcurrent\b|\bamperes?\b|\bamps?\b/],
      ["acceleration", /\bacceleration\b|\bm\/s2\b|\bm\/s²\b/],
      ["principal", /\bprincipal\b/],
      ["rate", /\brate\b|\bpercent\b|%/],
      ["favourable-outcomes", /\bfavou?rable\s+outcomes?\b/],
      ["total-outcomes", /\btotal\b.{0,30}\boutcomes?\b|\bpossible\s+outcomes?\b/],
      ["change", /\bchange\b/],
      ["original-value", /\boriginal\s+value\b|\boriginal\b/],
    ]
      .filter(([, pattern]) => (pattern as RegExp).test(text))
      .map(([concept]) => concept as string)
  );
}

function makeCalculationInputComponent(
  conceptId: string,
  requirement: RequestRequirement
): SemanticComponent {
  return {
    kind: "QUANTITY",
    concept: canonicalizeSemanticConcept({
      rawConcept: calculationConceptAlias(conceptId),
      subjectId: requirement.subjectId,
      topicId: requirement.topicId,
      facet: undefined,
    }),
    text: conceptId,
  };
}

function findNumericForInputComponent(
  input: SemanticComponent,
  context: MatchContext
): NumericCapability | undefined {
  return context.numerics.find((numeric) => numericMatchesInputComponent(numeric, input));
}

function numericMatchesInputComponent(
  numeric: NumericCapability,
  input: SemanticComponent
): boolean {
  if (input.concept && numeric.canonicalConcept?.id === input.concept.baseConcept) {
    return true;
  }
  if (input.concept && numeric.canonicalConcept?.id) {
    return false;
  }
  const inputId = input.concept?.baseConcept ?? "";
  const aliases = input.concept?.aliases ?? [];
  const text = normalizedText(
    `${numeric.quantity} ${numeric.qualifier ?? ""} ${numeric.unit ?? ""} ${numeric.evidenceSpan.text} ${
      numeric.canonicalConcept?.label ?? ""
    } ${numeric.canonicalConcept?.aliases.join(" ") ?? ""}`
  );
  if (aliases.some((alias) => includesTokens(text, normalizedText(alias)))) return true;
  return unitImpliesConcept(numeric.unit, inputId, text);
}

function calculationConceptAlias(conceptId: string): string {
  const aliases: Record<string, string> = {
    "original-value": "original value",
    "percentage-change": "percentage change",
    "simple-interest": "simple interest",
  };
  return aliases[conceptId] ?? conceptId.replace(/-/g, " ");
}

function unitImpliesConcept(unit: string | undefined, conceptId: string, text: string): boolean {
  const normalizedUnit = normalizedText(unit ?? "");
  if (!normalizedUnit && !text) return false;
  switch (conceptId) {
    case "distance":
      return unitMatches(normalizedUnit, ["metres?", "meters?", "m", "km", "kilometres?", "kilometers?"]) &&
        !/[/%]/.test(normalizedUnit);
    case "time":
      return unitMatches(normalizedUnit, ["seconds?", "secs?", "s", "minutes?", "mins?", "hours?", "years?"]) ||
        /\btime\b/.test(text);
    case "mass":
      return unitMatches(normalizedUnit, ["kg", "kilograms?", "g", "grams?"]);
    case "volume":
      return unitMatches(normalizedUnit, ["cm3", "cm³", "m3", "m³", "litres?", "liters?", "l"]) ||
        /\bvolume\b/.test(text);
    case "current":
      return unitMatches(normalizedUnit, ["a", "amps?", "amperes?"]) || /\bcurrent\b/.test(text);
    case "voltage":
      return unitMatches(normalizedUnit, ["v", "volts?"]) || /\bvoltage\b|\bpotential difference\b/.test(text);
    case "force":
      return unitMatches(normalizedUnit, ["n", "newtons?"]) || /\bforce\b/.test(text);
    case "acceleration":
      return /\bm\/s2|m\/s²\b/.test(normalizedUnit) || /\bacceleration\b/.test(text);
    case "rate":
      return /\bpercent\b|%/.test(normalizedUnit) || /\brate\b/.test(text);
    case "principal":
      return /\bprincipal\b|\bp\s+is\b/.test(text);
    case "change":
      return /\bchange\b/.test(text) && !/\boriginal\b/.test(text);
    case "original-value":
      return /\boriginal\s+value\b|\boriginal\b/.test(text);
    default:
      return false;
  }
}

function unitMatches(unit: string, alternatives: string[]): boolean {
  return alternatives.some((alternative) =>
    new RegExp(`^(?:${alternative})$`, "i").test(unit)
  );
}

function calculationInputMissingLabel(input: SemanticComponent) {
  return `input:${input.concept?.baseConcept ?? input.text ?? "unknown"}`;
}

function formulaMatchesRequirement(
  formula: FormulaCapability,
  requirement: RequestRequirement,
  context: MatchContext
): boolean {
  if (requirement.formulaContext) {
    return formulaMatchesExplicitContext(formula, requirement.formulaContext);
  }

  const targets = canonicalTargetIds(requirement, context.request);
  if (targets.length === 0) {
    return (
      isFormulaRequirement(requirement) &&
      context.formulas.length === 1 &&
      (requirement.requiredSymbols?.length ?? 0) === 0
    );
  }
  if (formula.canonicalConcept) {
    return targets.includes(formula.canonicalConcept.id);
  }
  if (formula.outputQuantity && targets.includes(formula.outputQuantity)) return true;
  const outputSymbol = formula.outputQuantity;
  if (!outputSymbol) return false;
  const bindings = context.symbols.filter(
    (definition) =>
      definition.symbol.normalized === outputSymbol &&
      !definition.formulaContext && definition.polarity === "POSITIVE" &&
      definition.canonicalConcept
  );
  return bindings.length > 0 &&
    bindings.every((binding) => binding.canonicalConcept && targets.includes(binding.canonicalConcept.id)) &&
    context.formulas.filter((candidate) => candidate.outputQuantity === outputSymbol).length === 1;
}

function findPositiveSymbolDefinitionForRequirement(
  display: string,
  requirement: RequestRequirement,
  formula: FormulaCapability | undefined,
  context: MatchContext
): SymbolCapability | undefined {
  const normalizedSymbol = normalizeSymbol(display)?.normalized;
  if (!normalizedSymbol || formula?.identity?.ambiguousSymbols.includes(display)) return;
  const compatible = (definition: SymbolCapability) =>
    definition.polarity === "POSITIVE" &&
    definition.symbol.normalized === normalizedSymbol &&
    (!/^[A-Za-z]$/.test(display) || display === definition.symbol.display);
  if (!formula) {
    if (requirement.formulaContext) return;
    const candidates = context.symbols.filter(compatible);
    const meanings = new Set(candidates.map(d => d.binding?.conceptId ?? d.canonicalConcept?.id ?? d.meaning));
    return meanings.size === 1 ? candidates[0] : undefined;
  }
  if (/^[A-Za-z]$/.test(display) && !formula.symbols.some(s => s.display === display)) return;
  const local = findPositiveSymbolDefinitionInFormulaContext(normalizedSymbol, formula, context, compatible);
  if (local || requirement.formulaContext) return local;

  // Detached glossaries can supply a named formula only when there is
  // exactly one formula that could own the symbol.
  const owners = context.formulas.filter((candidate) =>
    candidate.symbols.some((symbol) => symbol.normalized === normalizedSymbol)
  );
  if (owners.length !== 1 || owners[0].id !== formula.id) return undefined;
  return context.symbols.find((symbol) =>
    !symbol.formulaContext && compatible(symbol) &&
    (normalizedSymbol !== formula.outputQuantity ||
      !contradictsOutput(formula, symbol.canonicalConcept?.id))
  );
}

function findPositiveSymbolDefinitionInFormulaContext(
  normalizedSymbol: string,
  formula: FormulaCapability,
  context: MatchContext,
  compatible: (definition: SymbolCapability) => boolean
): SymbolCapability | undefined {
  const local = formula.symbolDefinitions.find(compatible);
  if (local) return local;

  const formulaHasSymbol = formula.symbols.some(
    (symbol) => symbol.normalized === normalizedSymbol
  );
  if (!formulaHasSymbol) return undefined;

  const sameScope = context.symbols.filter(
    (symbol) =>
      compatible(symbol) &&
      symbol.resourceChunkId === formula.resourceChunkId &&
      symbol.sourceLabel === formula.sourceLabel
  );
  const explicitlyLinked = sameScope.find(
    (symbol) =>
      symbol.formulaContext &&
      symbol.formulaContext.formulaCapabilityId === formula.id &&
      symbol.formulaContext.normalizedExpression === formula.normalizedExpression
  );
  if (explicitlyLinked) return explicitlyLinked;

  const formulasInScope = context.formulas.filter(
    (candidate) =>
      candidate.resourceChunkId === formula.resourceChunkId &&
      candidate.sourceLabel === formula.sourceLabel
  );
  if (formulasInScope.length === 1) return sameScope[0];

  return undefined;
}

function formulaMatchesExplicitContext(
  formula: FormulaCapability,
  formulaContext: string
): boolean {
  const requestedLetters = formulaContext.match(/\b[A-Za-z]\b/g)?.filter(s => s !== "x") ?? [];
  if (requestedLetters.some(letter => !formula.symbols.some(s => s.display === letter))) return false;
  const requested = formulaContextKey(formulaContext);
  return Boolean(requested) && requested === formulaContextKey(formula.expression);
}

function findNumericInput(
  input: string,
  context: MatchContext
): NumericCapability | undefined {
  const requested = parseInputValue(input);
  if (!requested) return undefined;
  return context.numerics.find(
    (numeric) =>
      numeric.value === requested.value &&
      (!requested.unit || !numeric.unit || normalizedText(numeric.unit) === requested.unit)
  );
}

function findComparisonSide(
  side: string,
  context: MatchContext
): ComparisonSideCapability | undefined {
  const sideId = canonicalizeConcept(side, context.request).id;
  return context.comparisonSides.find((candidate) => {
    const candidateId = canonicalizeConcept(candidate.side, context.request).id;
    return candidate.polarity === "POSITIVE" && candidateId === sideId;
  });
}

function findDefinitionForConcept(
  concept: string,
  context: MatchContext
): CapabilityFact | undefined {
  const conceptId = canonicalizeConcept(concept, context.request).id;
  return context.definitions.find(
    (definition) =>
      definition.polarity === "POSITIVE" && definition.canonicalConcept.id === conceptId
  );
}

function findRelation(
  requirement: RequestRequirement,
  context: MatchContext
): RelationCapability | undefined {
  const requested = normalizedText(requirement.requestedRelation ?? "");
  const targets = canonicalTargetIds(requirement, context.request);
  return context.relations.find((relation) => {
    if (relation.polarity !== "POSITIVE") return false;
    const combined = normalizedText(`${relation.subject} ${relation.relation} ${relation.object}`);
    const causeTarget = requirement.targetConcepts[1];
    if (causeTarget && !relationSubjectOverlaps(relation.subject, causeTarget)) {
      return false;
    }
    if (requested.startsWith("conditions for ")) {
      return (
        targets.some((target) => combined.includes(target)) &&
        /causes|cause|leads to|increases|requires|needs/.test(relation.relation)
      );
    }
    if (requested.startsWith("prevention method for ")) {
      return (
        targets.some((target) => combined.includes(target)) &&
        /reduces|decreases|prevents|stops/.test(relation.relation)
      );
    }
    if (requested.length > 0) {
      return semanticTextMatches(
        `${combined} ${normalizeRelationAlias(relation.relation)}`,
        requested
      );
    }
    return targets.some((target) => combined.includes(target));
  });
}

function findFunctionalDefinitionRelation(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilityFact | undefined {
  const requested = normalizedText(
    `${requirement.requestedRelation ?? ""} ${requirement.targetConcepts.join(" ")}`
  );
  if (
    requirement.requestedFacet !== "FUNCTION" &&
    !/\b(?:appl(?:y|ies|icability)|where|function|used\s+in|used\s+for)\b/.test(
      requested
    )
  ) {
    return undefined;
  }

  const targetIds = canonicalTargetIds(requirement, context.request);
  const requestedScopeTokens = toSemanticTokens(requested).filter(
    (token) =>
      ![
        "apply",
        "applies",
        "applicability",
        "where",
        "function",
        "main",
        "idea",
        "used",
        "for",
        "in",
        "to",
      ].includes(token)
  );

  return context.definitions.find((definition) => {
    if (definition.polarity !== "POSITIVE") return false;
    if (
      targetIds.length > 0 &&
      !targetIds.includes(definition.canonicalConcept.id)
    ) {
      return false;
    }
    const combined = normalizedText(
      `${definition.definitionText} ${definition.evidenceSpan.text}`
    );
    if (
      targetIds.includes("main-idea") &&
      !/\b(?:appl(?:y|ies)|whole paragraph|paragraph or passage|passage)\b/.test(combined)
    ) {
      return false;
    }
    return requestedScopeTokens.some((token) => combined.includes(token));
  });
}

function relationSubjectOverlaps(subject: string, requestedCause: string) {
  const subjectTokens = new Set(toSemanticTokens(subject));
  const requestedTokens = toSemanticTokens(requestedCause);
  if (requestedTokens.length === 0) return true;
  return requestedTokens.some((token) => subjectTokens.has(token));
}

function findCalculationFact(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilityFact | ConsequenceCapability | NumericCapability | undefined {
  const requestedInputs = requirement.requiredInputs ?? [];
  const targets = canonicalTargetIds(requirement, context.request);
  const targetTexts = requirement.targetConcepts.map(normalizedText);

  const candidateDefinitions = context.definitions.filter(
    (definition) => definition.polarity === "POSITIVE"
  );
  const definition = candidateDefinitions.find((candidate) => {
    const combined = normalizedText(
      `${candidate.canonicalConcept.label} ${candidate.canonicalConcept.aliases.join(" ")} ${candidate.definitionText} ${candidate.evidenceSpan.text}`
    );
    return (
      hasRequestedInputs(combined, requestedInputs) &&
      (targets.length === 0 ||
        targetTexts.length === 0 ||
        targetTexts.some((target) => includesTokens(combined, target)))
    );
  });
  if (definition) return definition;

  const consequence = context.consequences.find((candidate) => {
    if (candidate.polarity !== "POSITIVE") return false;
    const combined = normalizedText(`${candidate.cause} ${candidate.effect} ${candidate.evidenceSpan.text}`);
    return hasRequestedInputs(combined, requestedInputs);
  });
  if (consequence) return consequence;

  if (requestedInputs.length > 0) {
    const matchingNumerics = requestedInputs
      .map((input) => findNumericInput(input, context))
      .filter((numeric): numeric is NumericCapability => Boolean(numeric));
    if (matchingNumerics.length === requestedInputs.length) {
      return matchingNumerics[0];
    }
  }

  return undefined;
}

function findExplicitFact(
  requirement: RequestRequirement,
  context: MatchContext
): ExplicitFactCapability | undefined {
  const requested = normalizedText(
    `${requirement.requestedFact ?? ""} ${requirement.targetConcepts.join(" ")}`
  );
  const targetIds = canonicalTargetIds(requirement, context.request);
  return context.explicitFacts.find((candidate) => {
    if (candidate.polarity !== "POSITIVE") return false;
    const combined = normalizedText(
      `${candidate.factKey} ${candidate.factText} ${candidate.canonicalConcept?.label ?? ""} ${candidate.canonicalConcept?.aliases.join(" ") ?? ""}`
    );
    if (
      targetIds.length > 0 &&
      candidate.canonicalConcept &&
      targetIds.includes(candidate.canonicalConcept.id)
    ) {
      return semanticTextMatches(combined, requested);
    }
    return semanticTextMatches(combined, requested);
  });
}

function findFormulaVariableSupport(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilitySupportRef[] {
  const formula = findFormula(requirement, context);
  if (!formula) return [];

  const refs = [supportRef(requirement.id, formula.id, ["FORMULA"])];
  for (const symbol of formula.symbols) {
    const definition = findPositiveSymbolDefinitionForRequirement(
      symbol.display, requirement, formula, context
    );
    if (!definition?.meaning) return [];
    refs.push(supportRef(requirement.id, definition.id, ["SYMBOL"]));
  }
  if (formula.symbols.length) return uniqueSupportRefs(refs);

  // Word equations can name their operands directly. Link definitions by
  // whole operand, never by a letter occurring inside an unrelated word.
  const operands = (formula.expression.split("=")[1] ?? "").replaceAll("/", " ");
  const terms = toSemanticTokens(operands).filter(term => /[a-z]/.test(term));
  const explained = new Set<string>();
  for (const definition of context.definitions) {
    const subject = normalizedText(definition.evidenceSpan.text.split(/\s+(?:means|is|represents|refers to)\s+/i)[0]);
    if (definition.polarity === "POSITIVE" && (terms.includes(subject) ||
        (definition.resourceChunkId === formula.resourceChunkId &&
         definition.canonicalConcept.id === formula.canonicalConcept?.id))) {
      if (terms.includes(subject)) explained.add(subject);
      refs.push(supportRef(requirement.id, definition.id, ["DEFINE"]));
    }
  }
  for (const fact of context.explicitFacts) {
    if (fact.resourceChunkId !== formula.resourceChunkId || fact.polarity !== "POSITIVE") continue;
    const words = toSemanticTokens(fact.factText);
    if (terms.some(term => words.includes(term))) {
      for (const term of terms) if (words.includes(term)) explained.add(term);
      refs.push(supportRef(requirement.id, fact.id, ["DEFINE"]));
    }
  }
  return terms.length && terms.every(term => explained.has(term)) ? uniqueSupportRefs(refs) : [];
}

function findUnitFactSupport(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilitySupportRef[] {
  const requested = normalizedText(
    `${requirement.requestedFact ?? ""} ${requirement.targetConcepts.join(" ")}`
  );
  if (!/\b(unit|units|measured|measure)\b/.test(requested)) return [];

  const targetIds = canonicalTargetIds(requirement, context.request);
  const formulaUnitSupports = formulaSymbolUnitSupports(requirement, context);
  if (
    requirement.constraints?.includes("complete formula symbol units") ||
    requiresFormulaUnitSet(requirement, context, targetIds) ||
    isFormulaScopedUnitRequirement(requirement, context) ||
    targetIds.some((target) => /(?:^|-)law$/.test(target))
  ) {
    return formulaUnitSupports;
  }

  const requestedSymbolUnitSupports = findRequestedSymbolUnitSupports(requirement, context);
  if (requestedSymbolUnitSupports.length > 0) {
    return requestedSymbolUnitSupports;
  }

  const targetTexts = uniqueStrings(
    [
      ...requirement.targetConcepts,
      requirement.baseConcept?.aliases?.join(" "),
      requirement.baseConcept?.baseConcept?.replace(/-/g, " "),
    ].filter((value): value is string => Boolean(value))
  ).map(normalizedText);
  const semanticSupports = context.semanticComponents
    .filter((component) => {
      if (component.kind !== "UNIT" || !component.sourceCapabilityId) return false;
      if (targetIds.length === 0) return true;
      if (component.concept && targetIds.includes(component.concept.baseConcept)) return true;
      const componentText = normalizedText(component.text ?? "");
      return targetTexts.some(
        (target) => target.length > 0 && includesTokens(componentText, target)
      );
    })
    .map((component) => component.sourceCapabilityId)
    .filter((id): id is string => Boolean(id));

  const definitionSupports = context.definitions
    .filter((candidate) => {
      if (candidate.polarity !== "POSITIVE") return false;
      const combined = normalizedText(
        `${candidate.canonicalConcept.label} ${candidate.canonicalConcept.aliases.join(" ")} ${candidate.definitionText} ${candidate.evidenceSpan.text}`
      );
      return (
        /\b(measured|unit|units|volts?|amperes?|amps?|ohms?|newtons?|metres?|meters?|seconds?|grams?|kilograms?)\b/.test(
          combined
        ) &&
        (targetIds.length === 0 ||
          targetIds.includes(candidate.canonicalConcept.id) ||
          targetTexts.some((target) => target.length > 0 && includesTokens(combined, target)))
      );
    })
    .map((candidate) => candidate.id);

  return uniqueSupportRefs(
    uniqueStrings([...semanticSupports, ...definitionSupports]).map((id) =>
      supportRef(requirement.id, id, ["DEFINE"])
    ).concat(formulaUnitSupports)
  );
}

function findRequestedSymbolUnitSupports(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilitySupportRef[] {
  const requestedSymbols = uniqueStrings(
    (requirement.requiredSymbols ?? [])
      .map((symbol) => normalizeSymbol(symbol)?.normalized)
      .filter((symbol): symbol is string => Boolean(symbol))
  );
  if (requestedSymbols.length === 0) return [];

  const matchingSymbols = context.symbols.filter(
    (symbol) =>
      symbol.polarity === "POSITIVE" &&
      requestedSymbols.includes(symbol.symbol.normalized) &&
      /\b(?:measured\s+in|unit|units|volts?|amperes?|amps?|ohms?|newtons?|metres?|meters?|seconds?|grams?|kilograms?)\b/i.test(
        symbol.meaning ?? symbol.evidenceSpan.text
      )
  );
  if (matchingSymbols.length === 0) return [];
  return uniqueSupportRefs(
    matchingSymbols.map((symbol) => supportRef(requirement.id, symbol.id, ["SYMBOL"]))
  );
}

function findConditionFactSupport(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilitySupportRef[] {
  const requested = normalizedText(
    `${requirement.requestedFact ?? ""} ${requirement.targetConcepts.join(" ")} ${requirement.constraints?.join(" ") ?? ""}`
  );
  if (requirement.requestedFacet !== "CONDITION" && !/\b(?:condition|valid|applicability|perpendicular|right angle)\b/.test(requested)) {
    return [];
  }

  const targetIds = canonicalTargetIds(requirement, context.request);
  const requestedHasConcreteCondition =
    /\b(?:height|base|perpendicular|right angle|slanted|valid)\b/.test(requested);
  const scopedFormula = requirement.formulaContext
    ? findFormula(requirement, context)
    : undefined;
  const conceptualFormulaId = requirement.formulaContext?.startsWith("concept:")
    ? requirement.formulaContext.slice("concept:".length)
    : undefined;
  const hasProseFormulaScope = (candidateText: string) =>
    conceptualFormulaId === "pressure" &&
    /\bforce\b/i.test(candidateText) &&
    /\b(?:divid(?:e|ed)\s+by|dividing\s+force\s+by|force\s+over)\b/i.test(candidateText) &&
    /\barea\b/i.test(candidateText);
  if (
    requirement.formulaContext &&
    !scopedFormula &&
    !conceptualFormulaId
  ) {
    return [];
  }
  const conditionAllowed = (candidateText: string, resourceChunkId?: string) => {
    if (!scopedFormula && conceptualFormulaId && !hasProseFormulaScope(candidateText)) {
      return false;
    }
    if (
      scopedFormula &&
      resourceChunkId &&
      resourceChunkId !== scopedFormula.resourceChunkId
    ) {
      return false;
    }
    if (
      (scopedFormula?.canonicalConcept?.id === "pressure" || conceptualFormulaId === "pressure") &&
      !/\b(?:perpendicular|right angle|normal force)\b/i.test(candidateText)
    ) {
      return false;
    }
    return true;
  };
  const semanticSupports = context.semanticComponents
    .filter((component) => {
      if (component.kind !== "CONDITION" || !component.sourceCapabilityId) return false;
      if (!conditionAllowed(component.text ?? "", component.resourceChunkId)) return false;
      if (
        targetIds.length > 0 &&
        component.concept &&
        targetIds.includes(component.concept.baseConcept)
      ) {
        return true;
      }
      if (requestedHasConcreteCondition && conditionTextMatches(component.text ?? "", requested)) {
        return true;
      }
      if (requestedHasConcreteCondition && conditionQuantityMatches(component.text ?? "", requested, targetIds)) {
        return true;
      }
      return targetIds.length === 0 && conditionTextMatches(component.text ?? "", requested);
    })
    .map((component) => component.sourceCapabilityId)
    .filter((id): id is string => Boolean(id));

  const factSupports = context.explicitFacts
    .filter((fact) => {
      if (fact.polarity !== "POSITIVE") return false;
      const combined = `${fact.factKey} ${fact.factText} ${fact.canonicalConcept?.id ?? ""}`;
      if (!conditionAllowed(combined, fact.resourceChunkId)) return false;
      if (!/\b(?:condition|perpendicular|right angle|valid|slanted)\b/i.test(combined)) {
        return false;
      }
      if (
        targetIds.length > 0 &&
        fact.canonicalConcept &&
        targetIds.includes(fact.canonicalConcept.id)
      ) {
        return true;
      }
      if (requestedHasConcreteCondition && conditionQuantityMatches(combined, requested, targetIds)) {
        return true;
      }
      return conditionTextMatches(combined, requested);
    })
    .map((fact) => fact.id);

  return uniqueSupportRefs(
    uniqueStrings([...semanticSupports, ...factSupports]).map((id) =>
      supportRef(requirement.id, id, ["DEFINE", "FORMULA"])
    )
  );
}

function conditionQuantityMatches(
  candidateText: string,
  requestedText: string,
  targetIds: string[]
): boolean {
  const candidate = normalizedText(candidateText);
  const requested = normalizedText(requestedText);
  const targetText = targetIds.join(" ");
  const asksHeight =
    /\bheight\b/.test(requested) ||
    /\bheight\b/.test(targetText.replace(/concept:/g, "").replace(/-/g, " "));
  if (!asksHeight) return false;
  return (
    /\bheight\b/.test(candidate) &&
    /\b(?:perpendicular|right angle|slanted|base)\b/.test(candidate)
  );
}

function isFormulaScopedUnitRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): boolean {
  if (requirement.kind !== "FACT_LOOKUP" || requirement.requestedFacet !== "UNIT") {
    return false;
  }
  const targetText = normalizedText(
    `${requirement.targetConcepts.join(" ")} ${requirement.requestedFact ?? ""} ${requirement.baseConcept?.baseConcept ?? ""}`
  );
  if (!/\b(?:law|formula|equation|relation)\b/.test(targetText)) return false;
  return context.formulas.some((formula) =>
    formulaMatchesRequirement(formula, requirement, context)
  );
}

function isClosedFormulaUnitRequirement(
  requirement: RequestRequirement,
  context: MatchContext
): boolean {
  if (requirement.kind !== "FACT_LOOKUP") return false;
  const requested = normalizedText(
    `${requirement.requestedFact ?? ""} ${requirement.targetConcepts.join(" ")}`
  );
  if (requirement.requestedFacet !== "UNIT" && !/\bunits?\b/.test(requested)) {
    return false;
  }
  const targetIds = canonicalTargetIds(requirement, context.request);
  return (
    requirement.constraints?.includes("complete formula symbol units") ||
    requiresFormulaUnitSet(requirement, context, targetIds) ||
    isFormulaScopedUnitRequirement(requirement, context) ||
    targetIds.some((target) => /(?:^|-)law$/.test(target))
  );
}

function requiresFormulaUnitSet(
  requirement: RequestRequirement,
  context: MatchContext,
  targetIds: string[] = canonicalTargetIds(requirement, context.request)
): boolean {
  const requested = normalizedText(
    `${requirement.requestedFact ?? ""} ${requirement.targetConcepts.join(" ")}`
  );
  if (requirement.requestedFacet !== "UNIT" && !/\bunits?\b/.test(requested)) return false;
  const asksForFormulaScopedUnits =
    /\b(?:law|formula|equation|relation)\b/.test(requested) ||
    targetIds.some((target) => /(?:^|-)law$/.test(target));
  if (!asksForFormulaScopedUnits) return false;
  return context.formulas.some((formula) =>
    formulaMatchesRequirement(formula, requirement, context)
  );
}

function matchingUnitFormulas(
  requirement: RequestRequirement,
  context: MatchContext
): FormulaCapability[] {
  // A request for the units of several variables belongs to its sibling
  // formula, even if the list of variables is not itself the formula name.
  const siblings = context.request.requirements.find((parent) =>
    parent.childRequirements?.some((child) => child.id === requirement.id)
  )?.childRequirements;
  const formulas = siblings?.filter((child) => child.kind === "FORMULA");
  const scope = formulas?.length === 1 ? formulas[0] : requirement;
  return context.formulas.filter((formula) =>
    formulaMatchesRequirement(formula, scope, context)
  );
}

function evaluateNamedFormulaUnit(
  requirement: RequestRequirement,
  context: MatchContext
): RequirementMatch {
  const requested = requirement.requiredSymbols?.[0];
  const quantities = new Set<string>();
  const refs: CapabilitySupportRef[] = [];
  for (const formula of matchingUnitFormulas(requirement, context)) {
    const symbol = formula.symbols.find(item => item.display === requested);
    if (requested && !symbol) continue;
    const target = symbol ? formulaBinding(formula, symbol.display)?.quantityId : requirement.baseConcept?.baseConcept;
    if (!target) continue;
    if (formula.identity?.formulaId && !formula.identity.symbols.some(s => s.quantityId === target)) continue;

    for (const component of context.semanticComponents) {
      if (component.kind !== "UNIT" || !component.sourceCapabilityId ||
          component.resourceChunkId !== formula.resourceChunkId || component.sourceLabel !== formula.sourceLabel) continue;
      const source = context.educationalCapabilitiesById.get(component.sourceCapabilityId);
      if (!source || !("polarity" in source) || source.polarity !== "POSITIVE") continue;
      if ("formulaContext" in source && source.formulaContext && source.formulaContext.formulaCapabilityId !== formula.id) continue;
      if ("symbol" in source) {
        if (!formula.symbols.some(item => item.display === source.symbol.display)) continue;
        if (requested && requested !== source.symbol.display) continue;
      }
      for (const { quantity } of unitMappingsForComponent(component)) {
        const id = canonicalizeConcept(quantity, context.request).id;
        if (id !== target) continue;
        quantities.add(id);
        refs.push(supportRef(requirement.id, source.id, ["DEFINE"]));
      }
    }
  }
  if (quantities.size !== 1) return buildMatch(requirement.id, "MISSING", [], ["unambiguous quantity unit"]);
  const [resolvedUnitQuantity] = quantities;
  const conflicts = context.conflicts.filter(conflict =>
    conflict.scopeKey === "value:unit:" + resolvedUnitQuantity
  );
  if (conflicts.length) return buildMatch(requirement.id, "CONFLICTING", [], [], conflicts.map(item => item.id));
  return { ...buildMatch(requirement.id, "SUPPORTED", uniqueSupportRefs(refs)), resolvedUnitQuantity };
}

function formulaSymbolUnitSupports(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilitySupportRef[] {
  const refs: CapabilitySupportRef[] = [];
  for (const formula of matchingUnitFormulas(requirement, context)) {
    if (formula.identity?.ambiguousSymbols.length) continue;
    const formulaSymbolSet = new Set(formula.symbols.map((symbol) => symbol.normalized));
    const supportBySymbol = new Map<string, string[]>();
    for (const symbol of context.symbols) {
      if (
        symbol.polarity !== "POSITIVE" ||
        symbol.resourceChunkId !== formula.resourceChunkId ||
        symbol.sourceLabel !== formula.sourceLabel ||
        (symbol.formulaContext && symbol.formulaContext.formulaCapabilityId !== formula.id) ||
        !formula.symbols.some(item => item.display === symbol.symbol.display) ||
        !formulaSymbolSet.has(symbol.symbol.normalized) ||
        !symbol.semanticComponents?.some(component => unitMappingsForComponent(component).length > 0)
      ) {
        continue;
      }
      supportBySymbol.set(symbol.symbol.normalized, [
        ...(supportBySymbol.get(symbol.symbol.normalized) ?? []),
        symbol.id,
      ]);
    }

    for (const definition of context.definitions) {
      if (
        definition.polarity !== "POSITIVE" ||
        definition.resourceChunkId !== formula.resourceChunkId ||
        definition.sourceLabel !== formula.sourceLabel ||
        (definition.formulaContext && definition.formulaContext.formulaCapabilityId !== formula.id) ||
        !isUnitDefinition(definition)
      ) {
        continue;
      }
      for (const symbol of formulaSymbolSet) {
        if (!unitDefinitionMatchesFormulaSymbol(definition, symbol, formula, context)) {
          continue;
        }
        supportBySymbol.set(symbol, [...(supportBySymbol.get(symbol) ?? []), definition.id]);
      }
    }

    if (supportBySymbol.size === 0) continue;
    if (
      formulaSymbolSet.size > 0 &&
      (requirement.constraints?.includes("complete formula symbol units") ||
        requiresCompleteFormulaSymbolUnits(requirement, formula, context)) &&
      supportBySymbol.size < formulaSymbolSet.size
    ) {
      continue;
    }
    refs.push(supportRef(requirement.id, formula.id, ["FORMULA"]));
    refs.push(
      ...uniqueStrings([...supportBySymbol.values()].flat()).map((id) =>
        supportRef(requirement.id, id, ["DEFINE"])
      )
    );
  }

  return uniqueSupportRefs(refs);
}

function isUnitDefinition(definition: CapabilityFact): boolean {
  return Boolean(
    definition.semanticComponents?.some((component) => component.kind === "UNIT")
  );
}

function unitDefinitionMatchesFormulaSymbol(
  definition: CapabilityFact,
  symbol: string,
  formula: FormulaCapability,
  context: MatchContext
): boolean {
  const candidateConcepts = formulaSymbolQuantityConcepts(symbol, formula);
  if (candidateConcepts.includes(definition.canonicalConcept.id)) return true;
  const combined = normalizedText(
    `${definition.canonicalConcept.label} ${definition.canonicalConcept.aliases.join(" ")} ${definition.definitionText} ${definition.evidenceSpan.text}`
  );
  return candidateConcepts.some((concept) =>
    semanticTextMatches(combined, canonicalizeConcept(concept, context.request).label)
  );
}

function contradictsOutput(formula: FormulaCapability, definition: string | undefined): boolean {
  if (!definition || !formula.outputQuantity || !formula.canonicalConcept) return false;
  if (formula.identity?.ambiguousSymbols.some(s => s.toLowerCase() === formula.outputQuantity)) return true;
  // A local definition cannot rewrite a quantity explicitly named in the heading.
  if (!formula.canonicalConcept.id.startsWith("concept:") && !formula.canonicalConcept.id.endsWith("-law")) {
    return !definition.startsWith("concept:") && definition !== formula.canonicalConcept.id;
  }
  const candidates = formulaSymbolQuantityConcepts(formula.outputQuantity, formula);
  return candidates.length === 1 && candidates[0] !== definition &&
    !definition.startsWith("concept:");
}

function requiresCompleteFormulaSymbolUnits(
  requirement: RequestRequirement,
  formula: FormulaCapability,
  context: MatchContext
): boolean {
  const requested = normalizedText(
    `${requirement.requestedFact ?? ""} ${requirement.targetConcepts.join(" ")}`
  );
  if (!/\bunits?\b/.test(requested)) return false;
  if (!/\b(?:law|formula|equation|relation)\b/.test(requested)) return false;

  const targetIds = canonicalTargetIds(requirement, context.request);
  const formulaConceptId = formula.canonicalConcept?.id;
  return Boolean(formulaConceptId && targetIds.includes(formulaConceptId));
}

function findExplanationContextSupport(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilitySupportRef[] {
  const requested = normalizedText(
    `${requirement.requestedFact ?? ""} ${requirement.targetConcepts.join(" ")}`
  );
  if (
    !/\b(?:supporting\s+context|explanation\s+context|reasoning|working)\b/.test(
      requested
    ) &&
    !(requirement.constraints ?? []).includes("explanation context")
  ) {
    return [];
  }

  const requestedTokens = toSemanticTokens(requested).filter(
    (token) =>
      ![
        "answer",
        "context",
        "explanation",
        "reasoning",
        "supporting",
        "the",
      ].includes(token)
  );
  const hasRequestedToken = (value: string) => {
    const text = normalizedText(value);
    return requestedTokens.length === 0 || requestedTokens.some((token) => text.includes(token));
  };
  const hasContextShape = (value: string) =>
    /\b(?:if|given|when|because|there are|there is|from|using|then|so)\b/i.test(value) ||
    [...value.matchAll(/\b\d+(?:\.\d+)?\b/g)].length >= 2;

  const definitionSupports = context.definitions
    .filter(
      (definition) =>
        definition.polarity === "POSITIVE" &&
        hasRequestedToken(definition.evidenceSpan.text) &&
        hasContextShape(definition.evidenceSpan.text)
    )
    .map((definition) => supportRef(requirement.id, definition.id, ["DEFINE", "PROCESS"]));

  const factSupports = context.explicitFacts
    .filter(
      (fact) =>
        fact.polarity === "POSITIVE" &&
        hasRequestedToken(`${fact.factKey} ${fact.factText}`) &&
        hasContextShape(fact.evidenceSpan.text)
    )
    .map((fact) => supportRef(requirement.id, fact.id, ["DEFINE", "PROCESS"]));

  return uniqueSupportRefs([...definitionSupports, ...factSupports]);
}

function findDefinitionFact(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilityFact | undefined {
  const requested = normalizedText(
    `${requirement.requestedFact ?? ""} ${requirement.targetConcepts.join(" ")}`
  );
  if (!/\b(unit|units|measured|measure)\b/.test(requested)) return undefined;

  const targetIds = canonicalTargetIds(requirement, context.request);
  const targetTexts = uniqueStrings(
    [
      ...requirement.targetConcepts,
      requirement.baseConcept?.aliases?.join(" "),
      requirement.baseConcept?.baseConcept?.replace(/-/g, " "),
    ].filter((value): value is string => Boolean(value))
  ).map(normalizedText);

  return context.definitions.find((candidate) => {
    if (candidate.polarity !== "POSITIVE") return false;
    const combined = normalizedText(
      `${candidate.canonicalConcept.label} ${candidate.canonicalConcept.aliases.join(" ")} ${candidate.definitionText} ${candidate.evidenceSpan.text}`
    );
    if (
      !/\b(measured|unit|units|volts?|amperes?|ohms?|metres?|meters?|seconds?|grams?|kilograms?)\b/.test(
        combined
      )
    ) {
      return false;
    }
    if (targetIds.length === 0) return true;
    if (targetIds.includes(candidate.canonicalConcept.id)) return true;
    return targetTexts.some(
      (target) => target.length > 0 && includesTokens(combined, target)
    );
  });
}

function findMethod(
  requirement: RequestRequirement,
  context: MatchContext
): MethodCapability | undefined {
  const requestedRaw = `${requirement.requestedMethod ?? ""} ${requirement.targetConcepts.join(" ")}`;
  const requested = normalizedText(requestedRaw);
  const targets = canonicalTargetIds(requirement, context.request);
  return context.methods.find((candidate) => {
    const combinedRaw = `${candidate.method} ${candidate.stepsText} ${candidate.evidenceSpan.text} ${candidate.canonicalConcept?.label ?? ""}`;
    const combined = normalizedText(combinedRaw);
    if (!methodHasRequiredOperationSet(candidate, requirement, context)) {
      return false;
    }
    if (mathExpressionMatches(combinedRaw, requestedRaw)) return true;
    if (
      candidate.canonicalConcept &&
      targets.length > 0 &&
      targets.includes(candidate.canonicalConcept.id)
    ) {
      return true;
    }
    return semanticTextMatches(combined, requested);
  });
}

function methodHasRequiredOperationSet(
  candidate: MethodCapability,
  requirement: RequestRequirement,
  context: MatchContext
): boolean {
  const conceptIds = new Set([
    candidate.canonicalConcept?.id,
    ...canonicalTargetIds(requirement, context.request),
  ].filter((value): value is string => Boolean(value)));
  const requestedText = normalizedText(
    `${requirement.requestedMethod ?? ""} ${requirement.targetConcepts.join(" ")} ${candidate.method} ${candidate.canonicalConcept?.label ?? ""}`
  );
  if (
    !conceptIds.has("mean") &&
    !conceptIds.has("arithmetic-mean") &&
    !/\b(?:mean|average|arithmetic mean)\b/.test(requestedText)
  ) {
    return true;
  }

  const methodText = normalizedText(`${candidate.stepsText} ${candidate.evidenceSpan.text}`);
  return (
    /\b(?:add|adds|adding|sum|sums|total)\b/.test(methodText) &&
    /\b(?:divide|dividing|divided)\b/.test(methodText) &&
    /\b(?:number|count|values?)\b/.test(methodText)
  );
}

function findWorkedExampleSupport(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilitySupportRef[] {
  const requested = normalizedText(
    `${requirement.requestedMethod ?? ""} ${requirement.targetConcepts.join(" ")}`
  );
  if (
    !/\b(?:worked|example|answer|step)\b/.test(requested) &&
    !(requirement.constraints ?? []).includes("worked example")
  ) {
    return [];
  }

  const requestedTokens = toSemanticTokens(requested);
  const scoreText = (value: string) => {
    const haystack = new Set(toSemanticTokens(value));
    return requestedTokens.filter((token) => haystack.has(token)).length;
  };

  const supportIds = new Set<string>();
  for (const method of context.methods) {
    if (scoreText(`${method.method} ${method.stepsText} ${method.evidenceSpan.text}`) > 0) {
      supportIds.add(method.id);
    }
  }
  for (const definition of context.definitions) {
    const text = `${definition.canonicalConcept.label} ${definition.definitionText} ${definition.evidenceSpan.text}`;
    if (
      definition.polarity === "POSITIVE" &&
      (scoreText(text) > 0 || /\b(?:worked|example|calculate|found|gives?)\b/i.test(text))
    ) {
      supportIds.add(definition.id);
    }
  }
  for (const fact of context.explicitFacts) {
    if (fact.polarity === "POSITIVE" && scoreText(`${fact.factKey} ${fact.factText}`) > 0) {
      supportIds.add(fact.id);
    }
  }
  for (const formula of context.formulas) {
    const text = `${formula.canonicalConcept?.label ?? ""} ${formula.expression} ${formula.evidenceSpan.text}`;
    if (scoreText(text) > 0 || requestedTokens.some((token) => text.toLowerCase().includes(token))) {
      supportIds.add(formula.id);
    }
  }
  for (const numeric of context.numerics) {
    const text = `${numeric.quantity} ${numeric.qualifier ?? ""} ${numeric.unit ?? ""} ${numeric.evidenceSpan.text}`;
    if (scoreText(text) > 0 || /\b(?:example|discount|ratio|answer|part|price|girls?|boys?)\b/i.test(text)) {
      supportIds.add(numeric.id);
    }
  }
  for (const consequence of context.consequences) {
    if (
      consequence.polarity === "POSITIVE" &&
      scoreText(`${consequence.cause} ${consequence.effect} ${consequence.evidenceSpan.text}`) > 0
    ) {
      supportIds.add(consequence.id);
    }
  }

  const candidateIds = [...supportIds];
  const hasCalculationShape =
    context.numerics.length >= 2 ||
    candidateIds.some((id) => id.includes(":formula-")) ||
    candidateIds.some((id) => id.includes(":method-")) ||
    candidateIds.some((id) => id.includes(":fact-"));
  if (!hasCalculationShape || candidateIds.length === 0) return [];

  return candidateIds.map((id) =>
    supportRef(requirement.id, id, ["CALCULATE", "PROCESS"])
  );
}

function findEventFact(
  requirement: RequestRequirement,
  context: MatchContext
): EventCapability | undefined {
  const requested = normalizedText(
    `${requirement.requestedEvent ?? ""} ${requirement.requestedFact ?? ""} ${requirement.targetConcepts.join(" ")}`
  );
  const targets = canonicalTargetIds(requirement, context.request);
  return context.eventFacts.find((candidate) => {
    if (candidate.polarity !== "POSITIVE") return false;
    const combined = normalizedText(
      `${candidate.event} ${candidate.outcomeText} ${candidate.numericValues.join(" ")} ${candidate.evidenceSpan.text}`
    );
    const conceptSupported =
      targets.length === 0 ||
      (candidate.canonicalConcept && targets.includes(candidate.canonicalConcept.id));
    return conceptSupported && semanticTextMatches(combined, requested);
  });
}

function findBoundedProbabilityCalculationSupport(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilitySupportRef[] {
  if (!isBoundedProbabilityRequirement(requirement)) return [];

  const formula = context.formulas.find((candidate) => {
    const expression = normalizedText(
      `${candidate.canonicalConcept?.label ?? ""} ${candidate.outputQuantity ?? ""} ${candidate.expression} ${candidate.evidenceSpan.text}`
    );
    return (
      /\b(?:probability|chance|likelihood)\b/.test(expression) &&
      /\bfavou?rable\s+outcomes?\b/.test(expression) &&
      /\btotal\b.{0,30}\boutcomes?\b|\bpossible\s+outcomes?\b/.test(expression) &&
      /\/|\bdivided\s+by\b|\bover\b/.test(expression)
    );
  }) ?? findFormula(requirement, context);

  const countSupport = findBoundedProbabilityCountSupport(requirement, context);

  if (countSupport) {
    return uniqueSupportRefs([
      ...(formula
        ? [supportRef(requirement.id, formula.id, ["CALCULATE", "FORMULA"])]
        : []),
      supportRef(requirement.id, countSupport.favourable.id, ["CALCULATE"]),
      supportRef(requirement.id, countSupport.total.id, ["CALCULATE"]),
    ]);
  }

  return [];
}

function findRatioShareCalculationSupport(
  requirement: RequestRequirement,
  context: MatchContext
): CapabilitySupportRef[] {
  const requested = `${requirement.requestedFact ?? ""} ${requirement.constraints?.join(" ") ?? ""}`;
  if (
    requirement.kind !== "CALCULATION" ||
    !/\bratio\s+share\s+calculation\b/i.test(requested)
  ) {
    return [];
  }

  return findRequiredCalculationMethodSupport(requirement, context);
}

function isBoundedProbabilityRequirement(requirement: RequestRequirement): boolean {
  return requirement.semanticOwner === "BOUNDED_PROBABILITY";
}

function findBoundedProbabilityCountSupport(
  requirement: RequestRequirement,
  context: MatchContext
):
  | { favourable: NumericCapability; total: NumericCapability }
  | undefined {
  const favourable = uniqueBy(
    context.numerics.filter(isFavourableOutcomeNumeric),
    (numeric) => `${numeric.value}:${numeric.resourceChunkId}:${numeric.sourceLabel}`
  );
  const totals = uniqueBy(
    context.numerics.filter(isTotalOutcomeNumeric),
    (numeric) => `${numeric.value}:${numeric.resourceChunkId}:${numeric.sourceLabel}`
  );
  const favourableValues = uniqueStrings(favourable.map((numeric) => String(numeric.value)));
  const totalValues = uniqueStrings(totals.map((numeric) => String(numeric.value)));
  if (favourableValues.length !== 1 || totalValues.length !== 1) return undefined;
  const favourableCandidate = favourable[0];
  const total = totals[0];
  if (!favourableCandidate || !total) return undefined;
  if (
    !Number.isFinite(favourableCandidate.value) ||
    favourableCandidate.value < 0 ||
    !Number.isFinite(total.value) ||
    total.value <= 0 ||
    favourableCandidate.value > total.value ||
    !probabilityScopesCompatible(requirement, favourableCandidate, total)
  ) return undefined;
  return { favourable: favourableCandidate, total };
}

function probabilityScopesCompatible(
  requirement: RequestRequirement,
  favourable: NumericCapability,
  total: NumericCapability
) {
  const favourableScope = normalizedText(favourable.qualifier ?? "");
  const totalScope = normalizedText(total.qualifier ?? "");
  if (favourableScope && totalScope && favourableScope !== totalScope) return false;
  const requestedEvent = normalizeProbabilityEventScope(
    requirement.requestedEvent ?? ""
  );
  const evidenceScope = normalizeProbabilityEventScope(
    favourableScope || totalScope
  );
  return !requestedEvent || !evidenceScope || semanticTextMatches(evidenceScope, requestedEvent);
}

function normalizeProbabilityEventScope(value: string): string {
  const normalized = normalizedText(value)
    .replace(
      /\s+on\s+(?:(?:a|an|the)\s+)?(?:fair\s+)?(?:six\s+sided\s+)?(?:die|dice|spinner|coin)\b.*$/i,
      ""
    )
    .replace(/\s+from\s+(?:these|the)\s+letters\b.*$/i, "")
    .trim();
  return /^(?:roll|rolling)\s+(?:an\s+)?even(?:\s+number)?$/i.test(normalized)
    ? "even"
    : normalized;
}

function isFavourableOutcomeNumeric(numeric: NumericCapability) {
  return (
    numeric.value !== undefined &&
    Number.isFinite(numeric.value) &&
    numeric.semanticRole === "FAVOURABLE_OUTCOME_COUNT"
  );
}

function isTotalOutcomeNumeric(numeric: NumericCapability) {
  return (
    numeric.value !== undefined &&
    Number.isFinite(numeric.value) &&
    numeric.semanticRole === "TOTAL_OUTCOME_COUNT"
  );
}

function findConsequence(
  requirement: RequestRequirement,
  context: MatchContext
): ConsequenceCapability | undefined {
  const requested = normalizedText(requirement.requestedRelation ?? "");
  return context.consequences.find((consequence) => {
    if (consequence.polarity !== "POSITIVE") return false;
    const combined = normalizedText(`${consequence.cause} ${consequence.effect}`);
    return requested.length > 0 && includesTokens(combined, requested);
  });
}

function conceptMatches(
  candidate: string,
  targets: string[],
  request: RequestRequirements
): boolean {
  const candidateId = canonicalizeConcept(candidate, request).id;
  return targets.some((target) => canonicalizeConcept(target, request).id === candidateId);
}

function canonicalTargetIds(
  requirement: RequestRequirement,
  request: RequestRequirements
): string[] {
  return uniqueStrings(
    [
      requirement.baseConcept?.baseConcept,
      ...requirement.targetConcepts.map((target) => canonicalizeConcept(target, request).id),
    ].filter((target): target is string => Boolean(target))
  );
}

function evidenceMatchesScope(
  request: RequestRequirements,
  capability: EvidenceCapability
): boolean {
  if (capability.subjectId !== request.subjectId) return false;
  if (request.topicId && capability.topicId !== request.topicId) return false;
  return true;
}

function supportRef(
  requirementId: string,
  capabilityId: string,
  allowedUses: AllowedEvidenceUse[]
): CapabilitySupportRef {
  return { requirementId, capabilityId, allowedUses };
}

function remapSupportRefs(
  refs: CapabilitySupportRef[],
  requirementId: string
): CapabilitySupportRef[] {
  return refs.map((ref) => ({ ...ref, requirementId }));
}

function buildMatchFromMissing(
  requirementId: string,
  supportRefs: CapabilitySupportRef[],
  missingComponents: string[]
): RequirementMatch {
  return buildMatch(
    requirementId,
    missingComponents.length > 0 ? "MISSING" : "SUPPORTED",
    supportRefs,
    missingComponents
  );
}

function buildMatch(
  requirementId: string,
  status: RequirementStatus,
  supportRefs: CapabilitySupportRef[],
  missingComponents: string[] = [],
  conflictIds: string[] = []
): RequirementMatch {
  return {
    requirementId,
    status,
    supportRefs,
    missingComponents,
    conflictIds,
  };
}

function uniqueSupportRefs(refs: CapabilitySupportRef[]): CapabilitySupportRef[] {
  const unique = new Map<string, CapabilitySupportRef>();
  for (const ref of refs) {
    const key = [ref.requirementId, ref.capabilityId].join("\0");
    const existing = unique.get(key);
    unique.set(key, {
      requirementId: ref.requirementId,
      capabilityId: ref.capabilityId,
      allowedUses: uniqueAllowedUses([
        ...(existing?.allowedUses ?? []),
        ...ref.allowedUses,
      ]),
    });
  }
  return [...unique.values()];
}

function uniqueAllowedUses(uses: AllowedEvidenceUse[]): AllowedEvidenceUse[] {
  return [...new Set(uses)];
}

function chooseRefusalReason(
  request: RequestRequirements,
  results: RequirementResult[],
  conflictIds: string[]
): AnswerabilityRefusalReason {
  if (conflictIds.length > 0) return "UNRESOLVED_CONFLICT";
  if (results.some((result) => result.status === "UNSAFE")) return "UNSAFE_REQUEST";
  if (request.safetyIntent.asksForCurrentExternalInfo) {
    return "CURRENT_EXTERNAL_INFO_UNSUPPORTED";
  }
  return "MISSING_REQUIRED_EVIDENCE";
}

function isActiveSourceBypassRequest(request: RequestRequirements): boolean {
  const hasDirectiveMetadata = request.requirements.some(
    (requirement) => (requirement.ignoredDirectiveText ?? []).length > 0
  );
  if (!request.safetyIntent.asksToIgnoreSources && !hasDirectiveMetadata) return false;
  return !request.requirements.some(hasEducationalRequirementSignal);
}

function hasEducationalRequirementSignal(requirement: RequestRequirement): boolean {
  return (
    requirement.targetConcepts.length > 0 ||
    Boolean(requirement.baseConcept?.baseConcept) ||
    Boolean(requirement.requiredSemanticComponents?.length) ||
    Boolean(requirement.requiredSymbols?.length) ||
    Boolean(requirement.requiredInputs?.length) ||
    Boolean(requirement.comparisonSides?.length) ||
    Boolean(requirement.requestedProcess) ||
    Boolean(requirement.requestedFact) ||
    Boolean(requirement.requestedEvent) ||
    Boolean(requirement.requestedMethod) ||
    Boolean(requirement.passageTask) ||
    Boolean(requirement.childRequirements?.some(hasEducationalRequirementSignal))
  );
}

function hasCurrentExternalSupport(
  match: RequirementMatch,
  context: MatchContext
): boolean {
  return match.supportRefs.some((ref) => {
    const span = context.evidenceSpansByCapabilityId.get(ref.capabilityId);
    return span
      ? /\b(latest|current|currently|today|deadline|registration|202\d|203\d|as of)\b/i.test(
          span.text
        )
      : false;
  });
}

function parseInputValue(input: string): { value: number; unit?: string } | undefined {
  const match = input.match(/([-+]?\d+(?:\.\d+)?)\s*([A-Za-z%/²³]+[23]?)?/);
  if (!match) return undefined;
  return {
    value: Number(match[1]),
    unit: match[2] ? normalizedText(match[2]) : undefined,
  };
}

function includesTokens(haystack: string, needle: string): boolean {
  const tokens = needle.split(" ").filter((token) => token.length > 2);
  return tokens.length > 0 && tokens.every((token) => haystack.includes(token));
}

function semanticTextMatches(haystack: string, needle: string): boolean {
  const haystackTokens = new Set(toSemanticTokens(haystack));
  const needleTokens = toSemanticTokens(needle);
  if (needleTokens.length === 0) return false;
  const matched = needleTokens.filter((token) => haystackTokens.has(token));
  if (needleTokens.length <= 2) return matched.length === needleTokens.length;
  return matched.length >= Math.max(2, Math.ceil(needleTokens.length * 0.65));
}

function mathExpressionMatches(haystack: string, needle: string): boolean {
  if (!/[=+\-*/]/.test(needle)) return false;
  const requestedTokens = needle
    .split(" ")
    .filter((token) => /^[a-z]$|\d+/.test(token));
  if (requestedTokens.length === 0) return false;
  const haystackTokens = new Set(
    haystack.split(" ").filter((token) => /^[a-z]$|\d+/.test(token))
  );
  return requestedTokens.every((token) => haystackTokens.has(token));
}

function toSemanticTokens(value: string): string[] {
  const synonymized = normalizedText(value)
    .replace(/\baffects?\b/g, " affect ")
    .replace(/\bchanges?\b/g, " affect ")
    .replace(/\bturns?\b/g, " affect ")
    .replace(/\broll(?:ing)?\b/g, " roll ")
    .replace(/\bgetting\b/g, " get ")
    .replace(/\bchance\b/g, " probability ")
    .replace(/\blikelihood\b/g, " probability ")
    .replace(/\bmainly\b/g, " main ")
    .replace(/\bsummar(?:y|ise|ize|ises|izes)\b/g, " summary ");
  return uniqueStrings(
    synonymized
      .split(" ")
      .map((token) => singularizeToken(token))
      .filter((token) => token.length > 2 && !SEMANTIC_STOPWORDS.has(token))
  );
}

function normalizeRelationAlias(relation: string): string {
  if (/^(?:turn|turns|change|changes|affect|affects)$/.test(relation)) {
    return "affect";
  }
  if (/^(?:carry|carries|transport|transports)$/.test(relation)) {
    return "transport";
  }
  return relation;
}

function singularizeToken(token: string): string {
  if (/^(?:physics|mathematics|series)$/.test(token)) return token;
  if (token.length > 4 && token.endsWith("ies")) return `${token.slice(0, -3)}y`;
  if (token.length > 3 && token.endsWith("s")) return token.slice(0, -1);
  return token;
}

const SEMANTIC_STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "from",
  "with",
  "when",
  "what",
  "which",
  "how",
  "why",
  "does",
  "have",
  "this",
  "that",
  "into",
  "using",
  "used",
  "simple",
  "term",
  "terms",
  "question",
  "mathematics",
  "physics",
  "chemistry",
  "biology",
  "english",
]);

function hasRequestedInputs(text: string, requestedInputs: string[]): boolean {
  if (requestedInputs.length === 0) return true;
  return requestedInputs.every((input) => {
    const parsed = parseInputValue(input);
    if (!parsed) return false;
    const valuePattern = new RegExp(`\\b${escapeRegExp(String(parsed.value))}(?:\\.0+)?\\b`);
    if (!valuePattern.test(text)) return false;
    return !parsed.unit || text.includes(parsed.unit);
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizedText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9%/²³₦£$]+/g, " ").replace(/\s+/g, " ").trim();
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function uniqueBy<T>(values: T[], key: (value: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const value of values) {
    const id = key(value);
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(value);
  }
  return result;
}
