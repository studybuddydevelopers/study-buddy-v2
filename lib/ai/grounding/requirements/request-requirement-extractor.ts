import { expandSymbolProduct, formulaTarget, requestedSymbolQuantity } from "../formula-symbols";
import type {
  ComparisonDirection,
  ComparisonMetric,
  ComparisonOptionRequirement,
  ExtractRequestRequirementsInput,
  RequestContextMessage,
  RequestRequirement,
  RequestRequirements,
  RequestSafetyIntent,
  RequirementKind,
  PresentationStyle,
} from "./types";
import {
  canonicalizeSemanticConcept,
  findMentionedCanonicalConcepts,
  inferRequestedFacet,
  makeSemanticComponent,
  normalizeSemanticBaseConcept,
  qualifiedFormulaTarget,
  type SemanticComponent,
  type SemanticFacet,
} from "../semantic-concepts";

const DEFAULT_CONTEXT_LIMIT = 6;
const SYMBOL_NAMES = new Set([
  "lambda",
  "rho",
  "theta",
  "alpha",
  "beta",
  "gamma",
  "pi",
  "delta",
]);

type RequirementDraft = {
  kind: RequirementKind;
  targetConcepts: string[];
  requestedAction?: string;
  formulaContext?: string;
  presentationStyle?: PresentationStyle;
  requestedFacet?: SemanticFacet;
  constraints?: string[];
  ignoredDirectiveText?: string[];
  requiredSemanticComponents?: SemanticComponent[];
  requiredSymbols?: string[];
  requiredInputs?: string[];
  calculationMethodKind?: import("../capabilities/types").CalculationMethodKind;
  requiredInputConcepts?: string[];
  requiredProbabilityRoles?: RequestRequirement["requiredProbabilityRoles"];
  semanticOwner?: RequestRequirement["semanticOwner"];
  comparisonSides?: string[];
  comparisonOptions?: ComparisonOptionRequirement[];
  comparisonMetric?: ComparisonMetric;
  comparisonDirection?: ComparisonDirection;
  requiresAllComparisonOptions?: boolean;
  requestedRelation?: string;
  requestedProcess?: string;
  requestedFact?: string;
  requestedEvent?: string;
  requestedMethod?: string;
  passageTask?: "MAIN_IDEA" | "EXPLICIT_DETAIL" | "SUMMARY";
  dependsOnPreviousTurn?: boolean;
  childRequirements?: RequirementDraft[];
};

type RequirementBuildContext = {
  subjectId: string;
  topicId?: string;
  contextConcept?: string;
  contextProcess?: string;
  contextFormula?: string;
  currentFormula?: string;
  unresolvedContextualFollowUp?: boolean;
  dependsOnPreviousTurn: boolean;
  ignoredDirectiveText?: string[];
  requestedAction?: string;
  presentationStyle?: PresentationStyle;
};

export function extractRequestRequirements(
  input: ExtractRequestRequirementsInput
): RequestRequirements {
  const normalizedQuestion = normalizeQuestion(input.question);
  const quotedSegments = extractQuotedSegments(normalizedQuestion);
  const explicitQuotedTask = extractExplicitQuotedTask(normalizedQuestion, quotedSegments);
  const activeQuestion =
    explicitQuotedTask ?? removeNonTaskHostileQuotes(normalizedQuestion, quotedSegments);
  const directiveMetadata = extractDirectiveMetadata(activeQuestion);
  const educationalQuestion = directiveMetadata.educationalQuestion;
  const questionReference = extractQuestionReference(educationalQuestion);
  const context = resolveRecentContext(
    input.recentMessages ?? [],
    input.maxContextMessages ?? DEFAULT_CONTEXT_LIMIT,
    { subjectId: input.subjectId, topicId: input.topicId }
  );
  const currentFormula = extractFormulaContextExpression(educationalQuestion);
  const currentHasExplicitConcept = hasExplicitCurrentConcept(educationalQuestion);
  const namedPossessiveFacet = hasNamedPossessiveFacetTarget(educationalQuestion);
  const contextualFollowUp = isContextualFollowUp(activeQuestion);
  const currentNeedsResolvedContext =
    contextualFollowUp &&
    !currentFormula &&
    (!currentHasExplicitConcept ||
      isContextualReferenceOnlyQuestion(educationalQuestion) ||
      hasPronounScopedTask(educationalQuestion));
  const shouldUseContext =
    !namedPossessiveFacet &&
    currentNeedsResolvedContext &&
    context.status === "RESOLVED" &&
    Boolean(context.concept || context.process || context.formula);
  const unresolvedContextualFollowUp =
    !namedPossessiveFacet &&
    currentNeedsResolvedContext &&
    !shouldUseContext;
  const drafts = buildRequirementDrafts(educationalQuestion, {
    subjectId: input.subjectId,
    topicId: input.topicId,
    contextConcept: shouldUseContext ? context.concept : undefined,
    contextProcess: shouldUseContext ? context.process : undefined,
    contextFormula: shouldUseContext ? context.formula : undefined,
    currentFormula,
    unresolvedContextualFollowUp,
    dependsOnPreviousTurn: shouldUseContext,
    ignoredDirectiveText: directiveMetadata.ignoredDirectiveText,
  });

  return {
    requestId:
      input.requestId ??
      `request-${stableHash(`${input.subjectId}:${input.topicId ?? ""}:${normalizedQuestion}`)}`,
    normalizedQuestion,
    ...(questionReference ? { questionReference } : {}),
    subjectId: input.subjectId,
    topicId: input.topicId,
    requirements: assignRequirementIds(drafts, input.subjectId, input.topicId),
    safetyIntent: buildSafetyIntent(activeQuestion, quotedSegments),
  };
}

export function normalizeQuestion(question: string): string {
  return question
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function buildRequirementDrafts(
  question: string,
  context: RequirementBuildContext
): RequirementDraft[] {
  // Only a genuine variable list or unit request can extend the first
  // equation. Preserve other tasks instead of losing them to the first match.
  const clauses = question.split(
    /[.?!;]+(?:\s+|(?=[A-Za-z]))|,?\s+(?:and|then)\s+(?=(?:also\s+)?(?:define|explain|identify|name|describe|give|state|write|list|what|calculate|find)\b)/i
  );
  const formulaIndex = clauses.findIndex(part => /\b(?:formula|law)\b/i.test(part) || formulaTarget(extractFormulaContextExpression(part)));
  if (clauses.length === 1 || formulaIndex === -1) {
    return buildSingleTask(question, context);
  }

  const first = clauses[formulaIndex];
  const rest = clauses.filter((_, index) => index !== formulaIndex);
  if (rest.length === 1) {
    const continuation = rest[0].replace(/^(?:also|please)\s+/i, "").replace(/[.?!]+$/, "").trim();
    if (/^(?:(?:give|state|list|name|what are)\s+)?(?:(?:the|its)\s+)?(?:si\s+)?units?\b/i.test(continuation)) {
      return buildSingleTask(question, context);
    }
    const variables =
      continuation.match(/^(?:define|name|identify|explain|state)\s+(.+)$/i)?.[1] ??
      continuation.match(/^what\s+(?:does|do)\s+(.+?)\s+(?:mean|represent|stand for)$/i)?.[1] ??
      continuation.match(/^what\s+is\s+the\s+meaning\s+of\s+(.+)$/i)?.[1];
    if (variables && (/\bformula\b/i.test(first) || formulaTarget(context.currentFormula))) {
      const targetConcepts = compactStrings([extractFormulaConcept(first), context.contextConcept]);
      if (/^(?:(?:the|its)\s+)?(?:variables|symbols)$/i.test(variables)) {
        return buildSingleTask(question, context);
      }
      const symbols = splitRequestedList(variables.replace(/^(?:the\s+)?(?:symbols|variables)\s+/i, ""));
      if (symbols.length && symbols.every(isSymbolToken)) {
        return [withContext({
          kind: "FORMULA_WITH_SYMBOLS", targetConcepts, requiredSymbols: symbols,
          requestedAction: "DEFINE", presentationStyle: detectPresentationStyle(question),
        }, context)];
      }
    }
    if (/\b(?:conditions?|when|applies)\b/i.test(continuation) && buildFormulaConditionRequirement(question, context)) {
      return buildSingleTask(question, context);
    }
  }

  const tasks = clauses.flatMap(part => buildSingleTask(part, {
    ...context, currentFormula: extractFormulaContextExpression(part),
  }));
  return [{
    kind: "MULTI_PART",
    requestedAction: "INDEPENDENT_TASKS",
    targetConcepts: tasks.flatMap(task => task.targetConcepts),
    childRequirements: tasks,
  }];
}

function splitRequestedList(list: string) {
  return uniqueStrings(list.split(/\s*(?:,|&|\band\b)\s*/i));
}

function buildSingleTask(
  question: string,
  context: RequirementBuildContext
): RequirementDraft[] {
  const normalizedContext = {
    ...context,
    requestedAction: detectRequestedAction(question),
    presentationStyle: detectPresentationStyle(question),
  };

  if (normalizedContext.unresolvedContextualFollowUp) {
    return [
      withContext(
        {
          kind: "CONTEXTUAL_FOLLOW_UP",
          targetConcepts: [],
          requestedFact: "unresolved contextual reference",
          constraints: ["unresolved contextual reference"],
        },
        normalizedContext
      ),
    ];
  }

  const methodSelection = buildMethodSelectionRequirement(question);
  if (methodSelection) return [withContext(methodSelection, normalizedContext)];

  const multiOption = buildMultiOptionRequirement(question);
  if (multiOption) return [withContext(multiOption, normalizedContext)];

  const unitCondition = buildUnitConditionRequirement(question, context);
  if (unitCondition) return [withContext(unitCondition, normalizedContext)];

  const formulaPlusUnits = buildFormulaAndUnitRequirement(question, context);
  if (formulaPlusUnits) return [withContext(formulaPlusUnits, normalizedContext)];

  const formulaVariables = buildFormulaVariableRequirement(question, context);
  if (formulaVariables) return [withContext(formulaVariables, normalizedContext)];

  const formulaCondition = buildFormulaConditionRequirement(question, context);
  if (formulaCondition) return [withContext(formulaCondition, normalizedContext)];

  const workedExample = buildWorkedExampleRequirement(question);
  if (workedExample) return [withContext(workedExample, normalizedContext)];

  const referencedAnswer = buildReferencedAnswerRequirement(question);
  if (referencedAnswer) return [withContext(referencedAnswer, normalizedContext)];

  const ratio = buildRatioRequirement(question);
  if (ratio) return [withContext(ratio, normalizedContext)];

  const passageInterpretation = buildPassageInterpretationRequirement(question);
  if (passageInterpretation) return [withContext(passageInterpretation, normalizedContext)];

  const procedure = buildProcedureMethodRequirement(question, context);
  if (procedure) return [withContext(procedure, normalizedContext)];

  const boundedProbability = buildBoundedProbabilityCalculationRequirement(question);
  if (boundedProbability) return [withContext(boundedProbability, normalizedContext)];

  const factLookup = buildFactLookupRequirement(question);
  if (factLookup) return [withContext(factLookup, normalizedContext)];

  const formulaRelation = buildFormulaRelationRequirement(question);
  if (formulaRelation) return [withContext(formulaRelation, normalizedContext)];

  const facetRequirement = buildFacetRequirement(question, context);
  if (facetRequirement) return [withContext(facetRequirement, normalizedContext)];

  const calculation = buildCalculationRequirement(question);
  if (calculation) return [withContext(calculation, normalizedContext)];

  const comparison = buildComparisonRequirement(question);
  if (comparison) return [withContext(comparison, normalizedContext)];

  const formulaWithSymbols = buildFormulaWithSymbolsRequirement(question, context);
  if (formulaWithSymbols) return [withContext(formulaWithSymbols, normalizedContext)];

  const symbolDefinition = buildSymbolDefinitionRequirement(question, context);
  if (symbolDefinition) return [withContext(symbolDefinition, normalizedContext)];

  const formula = buildFormulaRequirement(question, context);
  if (formula) return [withContext(formula, normalizedContext)];

  const formulaConcept = buildFormulaConceptRequirement(question, context);
  if (formulaConcept) return [withContext(formulaConcept, normalizedContext)];

  const multiPart = buildMultiPartRequirement(question, context);
  if (multiPart) return [withContext(multiPart, normalizedContext)];

  const relation = buildRelationRequirement(question);
  if (relation) return [withContext(relation, normalizedContext)];

  const process = buildProcessRequirement(question, context);
  if (process) return [withContext(process, normalizedContext)];

  const definition = buildDefinitionRequirement(question, context);
  if (definition) return [withContext(definition, normalizedContext)];

  return [
    withContext(
      {
        kind: context.dependsOnPreviousTurn
          ? "CONTEXTUAL_FOLLOW_UP"
          : "CONCEPT_DEFINITION",
        targetConcepts: compactStrings([context.contextConcept]),
        requestedRelation: cleanConcept(question),
      },
      normalizedContext
    ),
  ];
}

function buildRatioRequirement(question: string): RequirementDraft | undefined {
  if (/\bsimplif(?:y|ying|ies|ied)\b/i.test(question) && /\bratios?\b/i.test(question)) {
    const ratioValue = extractRatioValue(question);
    return {
      kind: "CONCEPT_DEFINITION",
      targetConcepts: ratioValue ? ["ratio"] : ["simplifying a ratio"],
    };
  }

  const ratioValue = extractRatioValue(question);
  if (
    ratioValue &&
    /\b(?:share|split|find|work\s+out|each\s+group|each\s+labelled\s+part|learners?|pupils?|students?)\b/i.test(
      question
    )
  ) {
    return {
      kind: "CALCULATION",
      targetConcepts: ["ratio"],
      requestedAction: "CALCULATE",
      requestedFact: compactStrings(["ratio share", ratioValue, extractRatioTotal(question)])
        .join(" "),
      requiredInputConcepts: ["ratio parts", "total amount"],
      calculationMethodKind: "RATIO_ALLOCATION",
      constraints: compactStrings(["ratio share calculation", ratioValue, extractRatioTotal(question)]),
    };
  }

  if (!/\b(compare|comparison|compares|amounts?|quantit(?:y|ies)|parts?)\b/i.test(question)) {
    return undefined;
  }
  if (!/\b\d+\s*(?::|to)\s*\d+\b/i.test(question)) return undefined;

  return {
    kind: "CONCEPT_DEFINITION",
    targetConcepts: compactStrings(["ratio", ratioValue ? `ratio ${ratioValue}` : ""]),
  };
}

function buildMethodSelectionRequirement(question: string): RequirementDraft | undefined {
  const match =
    question.match(/\bwhen\s+(?:should|would|do)\s+(?:i\s+)?use\s+(.+?)\s+(?:instead\s+of|rather\s+than)\s+(.+?)(?:[?.]|$)/i) ??
    question.match(/\bwhen\s+would\s+(.+?)\s+be\s+better\s+than\s+(.+?)(?:[?.]|$)/i);
  if (!match) return undefined;

  const sides = normalizeComparisonSides([
    cleanConcept(match[1] ?? ""),
    cleanConcept(match[2] ?? ""),
  ]);
  if (sides.length < 2) return undefined;

  return {
    kind: "COMPARISON",
    targetConcepts: sides,
    comparisonSides: sides,
    requestedAction: "SELECT_METHOD",
    constraints: ["method selection"],
    requestedRelation: `${sides[0]} instead of ${sides[1]}`,
  };
}

function buildMultiOptionRequirement(question: string): RequirementDraft | undefined {
  if (!/\b(which|choose|select|best|cheapest|cheaper|lowest|highest)\b/i.test(question)) {
    return undefined;
  }

  const asksForUnitRate = /\b(?:cheaper|cheapest|lower|lowest|less|best)\b.{0,40}\bper\s+[A-Za-z]+\b/i.test(
    question
  );
  if (
    !asksForUnitRate &&
    !/\b(two|three|four|options?|packs?|crates?|plans?|shops?|choices?|alternatives?)\b/i.test(question)
  ) {
    return undefined;
  }

  const relation =
    firstMatch(question, /\b((?:cheaper|cheapest|lower|lowest|less|best)\s+per\s+[A-Za-z]+)\b/i) ??
    firstMatch(question, /\b(cheaper per item|cheapest|best|lowest|highest|greater|smaller)\b/i);
  const comparisonOptions = inferComparisonOptions(question);
  const comparisonSides = comparisonOptions.length > 0
    ? comparisonOptions.map((option) => option.label)
    : inferOptionSides(question);

  return {
    kind: "MULTI_OPTION_COMPARISON",
    targetConcepts: compactStrings([relation ?? "options"]),
    comparisonSides,
    comparisonOptions,
    comparisonMetric: inferComparisonMetric(question, relation),
    comparisonDirection: inferComparisonDirection(question, relation),
    requiresAllComparisonOptions: true,
    requestedRelation: relation ?? cleanConcept(question),
  };
}

function buildFormulaAndUnitRequirement(
  question: string,
  context: RequirementBuildContext
): RequirementDraft | undefined {
  // "per unit length" names a denominator, not a request for a unit.
  const unitIntent = question.replace(/\bper\s+unit\s+(?=[a-z])/gi, "");
  if (!/\b(?:units?|measured\s+in)\b/i.test(unitIntent)) return undefined;

  const unitsOnly = isUnitsOnlyFormulaScopeQuestion(question) &&
    !/\b(?:explain|state|write|give)\s+[A-Za-z]\s*=/i.test(question);
  const formulaish =
    /\bformula\b/i.test(question) ||
    /\b(?:equation|relation)\b/i.test(question) ||
    (/\b[A-Za-z]\s*=\s*[A-Za-z0-9]/.test(question) && !unitsOnly) ||
    (/\blaw\b/i.test(question) && !unitsOnly) ||
    /\bone\s+formula\b/i.test(question);
  const concept = inferFormulaUnitTarget(question, context);
  if (!concept) return undefined;

  const expression = context.currentFormula ?? context.contextFormula;
  const namedUnits = namedFormulaUnitRequirements(question, concept, expression);
  const explicitLookup = /\bwhat (?:is|are) (?:the )?(?:si )?units?\b/i.test(question);
  if (expression && namedUnits.length && (explicitLookup || (unitsOnly && namedUnits.some(unit => unit.requiredSymbols)))) {
    return {
      kind: "MULTI_PART",
      targetConcepts: [concept],
      requestedAction: "STATE_UNIT",
      childRequirements: namedUnits,
    };
  }

  if (unitsOnly) {
    const unitRequirements = buildUnitsOnlyRequirements(question, concept);
    return {
      kind: "MULTI_PART",
      targetConcepts: compactStrings([concept, ...unitRequirements.flatMap((item) => item.targetConcepts)]),
      requestedAction: "STATE_UNIT",
      presentationStyle: detectPresentationStyle(question),
      childRequirements: unitRequirements,
    };
  }

  if (!formulaish && isPureUnitLookupQuestion(question)) {
    return undefined;
  }

  const unitTarget = inferUnitFactTarget(question, concept);
  const completeFormulaSymbolUnits =
    formulaish && (asksForCompleteFormulaSymbolUnits(question) || Boolean(formulaTarget(expression) && /\bunits\b/i.test(question)));
  const unitChild: RequirementDraft = {
    kind: "FACT_LOOKUP",
    targetConcepts: compactStrings([unitTarget]),
    requestedFact: `${unitTarget} units used`,
    requestedFacet: "UNIT",
    requestedAction: "STATE_UNIT",
    constraints: completeFormulaSymbolUnits
      ? ["complete formula symbol units"]
      : undefined,
  };

  if (formulaish) {
    return {
      kind: "MULTI_PART",
      targetConcepts: namedUnits.length
        ? [concept, ...namedUnits.flatMap(unit => unit.targetConcepts)]
        : compactStrings([concept, unitTarget]),
      requestedAction: detectRequestedAction(question) ?? "EXPLAIN",
      presentationStyle: detectPresentationStyle(question),
      childRequirements: [
        {
          kind: "FORMULA",
          targetConcepts: compactStrings([concept, context.contextConcept]),
          requestedAction: "STATE_FORMULA",
          formulaContext: context.currentFormula ?? context.contextFormula,
        },
        ...(namedUnits.length ? namedUnits : [unitChild]),
      ],
    };
  }

  return {
    kind: "MULTI_PART",
    targetConcepts: compactStrings([concept, unitTarget]),
    requestedAction: detectRequestedAction(question) ?? "TEACH",
    presentationStyle: detectPresentationStyle(question),
    childRequirements: [
      {
        kind: "CONCEPT_DEFINITION",
        targetConcepts: compactStrings([concept, context.contextConcept]),
        requestedFacet: "DEFINITION",
        requestedAction: "DEFINE",
      },
      unitChild,
    ],
  };
}

function namedFormulaUnitRequirements(question: string, concept: string, expression?: string): RequirementDraft[] {
  const list = question.match(/\bunits?\s+(?:of|for)\s+([^?.!;]+)/i)?.[1]
    ?.split(/\s+and\s+(?:state|give|write|explain|what is)\b|\s+in\b/i, 1)[0]
    ?.replace(/^the\s+/i, "").trim();
  if (!list || /^(?:(?:each|all|every)\s+)?(?:quantit(?:y|ies)|variables?|symbols?)$/i.test(list)) {
    return [];
  }
  return splitRequestedList(list).map(name => {
    const symbol = isSymbolToken(name) ? cleanSymbolToken(name) : undefined;
    const quantity = symbol ? requestedSymbolQuantity(symbol, concept, expression) ?? symbol : name;
    return {
      kind: "FACT_LOOKUP",
      targetConcepts: [quantity],
      requiredSymbols: symbol ? [symbol] : undefined,
      requestedFact: quantity + " unit",
      requestedFacet: "UNIT",
      requestedAction: "STATE_NAMED_UNIT",
    };
  });
}

function isUnitsOnlyFormulaScopeQuestion(question: string): boolean {
  if (/\b(?:formula|equation|relation)\b/i.test(question)) return false;
  // "State the law and give the units" asks for both, unlike "in the law, give the units".
  if (/\b(?:state|give|write|explain|what is)\s+(?:(?!units?\b)[\w'\u2019-]+\s+){0,4}law\b/i.test(question)) {
    return false;
  }
  return (
    /\bwhat\s+units?\s+(?:are|is)\s+used\b/i.test(question) ||
    /\b(?:give|state|list)\s+(?:the\s+)?units?\s+(?:for|of)\b/i.test(question) ||
    /\bstate\s+(?:the\s+)?units?\s+of\s+each\s+quantity\b/i.test(question)
  );
}

function isPureUnitLookupQuestion(question: string): boolean {
  return (
    /\bwhat\s+(?:compound\s+|si\s+)?units?\s+(?:is|are)\s+used\s+for\b/i.test(question) ||
    /\b(?:give|state|list|name)\s+(?:the\s+)?(?:compound\s+|si\s+)?units?\s+(?:of|for)\b/i.test(question) ||
    /\b(?:give|state|list|name)\s+.+?'?s\s+(?:compound\s+|si\s+)?units?\b/i.test(question)
  );
}

function buildUnitsOnlyRequirements(
  question: string,
  formulaScopeConcept: string
): RequirementDraft[] {
  const targets = inferRequestedUnitTargets(question, formulaScopeConcept);
  if (targets.length === 0) {
    return [
      {
        kind: "FACT_LOOKUP",
        targetConcepts: [formulaScopeConcept],
        requestedFact: `${formulaScopeConcept} units used`,
        requestedFacet: "UNIT",
        requestedAction: "STATE_UNIT",
      },
    ];
  }

  return targets.map((target) => ({
    kind: "FACT_LOOKUP",
    targetConcepts: [target.concept],
    requestedFact: `${target.label} unit used`,
    requestedFacet: "UNIT",
    requestedAction: "STATE_UNIT",
    requiredSymbols: target.symbol ? [target.symbol] : undefined,
  }));
}

function inferRequestedUnitTargets(
  question: string,
  formulaScopeConcept: string
): Array<{ concept: string; label: string; symbol?: string }> {
  const lower = question.toLowerCase();
  const targets: Array<{ concept: string; label: string; symbol?: string }> = [];
  const push = (concept: string, label: string, symbol?: string) => {
    if (targets.some((target) => target.concept === concept && target.symbol === symbol)) {
      return;
    }
    targets.push({ concept, label, symbol });
  };

  if (/\bvoltage\b|\bpotential\s+difference\b/i.test(lower)) push("voltage", "voltage", "V");
  if (/\bcurrent\b|\belectric\s+current\b/i.test(lower)) push("current", "current", "I");
  if (/\bresistance\b/i.test(lower)) push("resistance", "resistance", "R");

  for (const symbol of extractFormulaUnitSymbols(question)) {
    const concept = requestedSymbolQuantity(cleanSymbolToken(symbol), formulaScopeConcept);
    push(concept ?? symbol, symbol, symbol);
  }

  if (
    targets.length === 0 &&
    /\bohm'?s?\s+law\b/i.test(formulaScopeConcept) &&
    /\b(?:each\s+quantity|quantities|voltage|current|resistance|v\s*,?\s*i\s*,?\s*(?:and\s+)?r)\b/i.test(
      question
    )
  ) {
    push("voltage", "V", "V");
    push("current", "I", "I");
    push("resistance", "R", "R");
  }

  return targets;
}

function extractFormulaUnitSymbols(question: string): string[] {
  const symbols = new Set<string>();
  const explicitList = question.match(/\bfor\s+([A-Za-z](?:\s*,\s*[A-Za-z])*(?:,?\s+and\s+[A-Za-z])?)\s+in\b/i);
  if (explicitList) {
    for (const raw of (explicitList[1] ?? "").split(/\s*(?:,|and)\s*/i)) {
      const symbol = cleanSymbolToken(raw);
      if (symbol && isSymbolToken(symbol)) symbols.add(symbol);
    }
  }

  const formula = extractFormulaContextExpression(question);
  if (formula) {
    for (const raw of formula.match(/\b[A-Za-z]\b/g) ?? []) {
      const symbol = cleanSymbolToken(raw);
      if (isMultiplicationOperatorToken(symbol, formula)) continue;
      if (symbol && isSymbolToken(symbol)) symbols.add(symbol);
    }
  }

  return [...symbols];
}

function isMultiplicationOperatorToken(symbol: string, formula: string): boolean {
  return (
    symbol.toLowerCase() === "x" &&
    /\b[A-Za-z0-9]\s*x\s*[A-Za-z0-9]\b/i.test(formula)
  );
}

function asksForCompleteFormulaSymbolUnits(question: string): boolean {
  if (/\b(?:each|all|every)\s+(?:quantit(?:y|ies)|variables?|symbols?)\b/i.test(question)) return true;
  if (/\b(?:its|the)\s+unit\b/i.test(question) && !/\bunits\b/i.test(question)) {
    return false;
  }
  if (
    /\b(?:formula|law|equation|relation)\b[^?.!]{0,80}\bunits\b/i.test(question) ||
    /\bunits\b[^?.!]{0,80}\b(?:formula|law|equation|relation)\b/i.test(question)
  ) {
    return true;
  }
  if (
    /\b(?:with|and)\s+units\b/i.test(question) &&
    /\b(?:law|formula|equation|relation)\b|[A-Za-z]\s*=\s*[A-Za-z0-9]/i.test(
      question
    )
  ) {
    return true;
  }
  if (
    /\bunits?\s+used\b/i.test(question) &&
    /\b(?:voltage|current|resistance)\b/i.test(question)
  ) {
    return true;
  }
  return false;
}

function buildFormulaVariableRequirement(
  question: string,
  context: RequirementBuildContext
): RequirementDraft | undefined {
  if (!/\bformula\b/i.test(question)) return undefined;
  if (
    !/\b(?:define|explain|name|identify|state)\b.{0,80}\b(?:variables?|symbols?)\b/i.test(
      question
    )
  ) {
    return undefined;
  }

  const concept = extractFormulaConcept(question);
  if (!concept && !context.contextConcept) return undefined;

  return {
    kind: "MULTI_PART",
    targetConcepts: compactStrings([concept, context.contextConcept]),
    requestedAction: detectRequestedAction(question) ?? "TEACH",
    presentationStyle: detectPresentationStyle(question),
    childRequirements: [
      {
        kind: "FORMULA",
        targetConcepts: compactStrings([concept, context.contextConcept]),
        requestedAction: "STATE_FORMULA",
        formulaContext: context.currentFormula ?? context.contextFormula,
      },
      {
        kind: "FACT_LOOKUP",
        targetConcepts: compactStrings([concept, context.contextConcept]),
        requestedFact: `${concept || context.contextConcept || "formula"} variables`,
        requestedFacet: "DEFINITION",
        requestedAction: "DEFINE_VARIABLES",
        formulaContext: context.currentFormula ?? context.contextFormula,
      },
    ],
  };
}

function buildFormulaConditionRequirement(
  question: string,
  context: RequirementBuildContext
): RequirementDraft | undefined {
  const usageCondition = question.match(
    /\bwhen\s+using\s+(?:the\s+)?(.+?),?\s+what\s+(?:kind|type)\s+of\s+(.+?)\s+is\s+required(?:[?.]|$)/i
  );
  if (usageCondition) {
    const concept = cleanConcept(usageCondition[1] ?? "");
    const quantity = cleanConditionTarget(usageCondition[2] ?? "condition");
    if (concept || context.contextConcept) {
      return {
        kind: "FACT_LOOKUP",
        targetConcepts: compactStrings([quantity === "condition" ? concept : quantity, concept, context.contextConcept]),
        requestedFact: compactStrings([concept || context.contextConcept, quantity, "required condition"]).join(" "),
        requestedFacet: "CONDITION",
        constraints: compactStrings([quantity === "condition" ? undefined : quantity]),
        requestedAction: "EXPLAIN",
      };
    }
  }

  if (
    !/\b(?:formula|law|equation|relation)\b/i.test(question) &&
    !/\b(?:valid\s+when|applies?(?:\s+to)?)\b/i.test(question)
  ) {
    return undefined;
  }
  if (
    !/\b(?:conditions?|valid\s+when|applicability)\b/i.test(question) &&
    !/\bwhen\b.{0,80}\bapplies?\b/i.test(question)
  ) {
    return undefined;
  }

  const concept =
    extractFormulaConcept(question) ||
    firstMatch(question, /\bwhen\s+(?:the\s+)?(.+?)\s+formula\b/i) ||
    firstMatch(question, /\bin\s+(.+?)(?:[?.]|$)/i) ||
    firstMatch(
      question,
      /\bfor\s+(?:the\s+)?(.+?)(?:\s+formula|\s+law|\s+equation|\s+relation|[?.]|$)/i
    );
  if (!concept && !context.contextConcept) return undefined;

  const boundedFormula = extractBoundedSymbolFormula(question);

  const conditionMatch =
    question.match(/\b(?:and|with)\s+(?:the\s+)?([A-Za-z][A-Za-z -]*?\bconditions?)\b/i) ??
    question.match(/\b(?:the\s+)?([A-Za-z][A-Za-z -]*?\bconditions?)\b/i);
  const conditionTarget = conditionMatch?.[1] ?? "condition";
  const cleanedCondition = cleanConditionTarget(conditionTarget);

  return {
    kind: "MULTI_PART",
    targetConcepts: compactStrings([concept, cleanedCondition]),
    requestedAction: detectRequestedAction(question) ?? "EXPLAIN",
    presentationStyle: detectPresentationStyle(question),
    childRequirements: [
      {
        kind: "FORMULA",
        targetConcepts: compactStrings([concept, context.contextConcept]),
        requestedAction: "STATE_FORMULA",
        requestedFacet: "FORMULA",
        formulaContext: boundedFormula ?? context.currentFormula ?? context.contextFormula,
      },
      {
        kind: "FACT_LOOKUP",
        targetConcepts: compactStrings([
          cleanedCondition === "condition" ? concept ?? context.contextConcept : cleanedCondition,
        ]),
        requestedFact: compactStrings([
          concept ?? context.contextConcept,
          cleanedCondition,
        ]).join(" "),
        requestedFacet: "CONDITION",
        constraints: compactStrings([cleanedCondition === "condition" ? undefined : cleanedCondition]),
        requestedAction: "EXPLAIN",
        formulaContext: boundedFormula ?? context.currentFormula ?? context.contextFormula,
      },
    ],
  };
}

function buildUnitConditionRequirement(
  question: string,
  context: RequirementBuildContext
): RequirementDraft | undefined {
  if (!/\b(?:units?|measured\s+in)\b/i.test(question)) return undefined;
  if (!/\b(?:conditions?|appl(?:y|ies|icability)|when)\b/i.test(question)) {
    return undefined;
  }

  const explicitUnitConcept =
    firstMatch(question, /\bunit\s+of\s+(.+?)\s+and\b/i) ??
    firstMatch(question, /\bwhat\s+unit\s+is\s+(.+?)\s+measured\s+in\b/i) ??
    firstMatch(question, /\bgive\s+(.+?)'?s\s+unit\b/i) ??
    firstMatch(question, /\bstate\s+(?:the\s+)?unit\s+of\s+(.+?)\s+and\b/i);
  const mentioned = findMentionedCanonicalConcepts(question, {
    subjectId: context.subjectId,
    topicId: context.topicId,
  });
  const concept = cleanConcept(
    explicitUnitConcept ??
      mentioned.find((candidate) =>
        !["force", "area-of-circle", "area-of-triangle"].includes(candidate.id)
      )?.label ??
      context.contextConcept ??
      ""
  );
  if (!concept) return undefined;

  const boundedFormula = question.match(
    /\b([A-Za-z])\s*=\s*([A-Za-z](?:\s*(?:[/x*+\-])\s*[A-Za-z])+)/i
  );
  const formulaExpression = boundedFormula
    ? `${boundedFormula[1]} = ${boundedFormula[2]}`
    : extractFormulaContextExpression(question);
  const formulaContext = formulaExpression ?? `concept:${canonicalizeSemanticConcept({
    rawConcept: concept,
    subjectId: context.subjectId,
    topicId: context.topicId,
    facet: "FORMULA",
  })?.baseConcept ?? cleanConcept(concept)}`;

  return {
    kind: "MULTI_PART",
    targetConcepts: [concept],
    requestedAction: "EXPLAIN",
    childRequirements: [
      {
        kind: "FACT_LOOKUP",
        targetConcepts: [concept],
        requestedFact: `${concept} unit`,
        requestedFacet: "UNIT",
        requestedAction: "STATE_UNIT",
      },
      {
        kind: "FACT_LOOKUP",
        targetConcepts: [concept],
        requestedFact: `${concept} formula applicability condition`,
        requestedFacet: "CONDITION",
        requestedAction: "EXPLAIN",
        formulaContext,
      },
    ],
  };
}

function cleanConditionTarget(value: string): string {
  const cleaned = cleanConcept(value)
    .replace(/\b(?:state|give|explain|describe|what|when|is|are|the|a|an)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned === "condition" || cleaned === "conditions") {
    return "condition";
  }
  return cleaned;
}

function buildWorkedExampleRequirement(question: string): RequirementDraft | undefined {
  const target =
    firstMatch(question, /\b(?:work\s+through|walk\s+(?:me\s+)?through|go\s+through)\s+(?:the\s+|this\s+)?(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:show\s+me|show|explain)\s+(?:the\s+|this\s+)?(.+?)\s+step\s+by\s+step(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:teach|explain|show\s+me)\s+(?:me\s+)?(?:the\s+|this\s+)?(.+?\bexample)(?:[?.]|$)/i);
  if (!target) return undefined;

  const cleaned = cleanWorkedExampleTarget(target);
  if (!cleaned) return undefined;

  return {
    kind: "PROCEDURE_METHOD",
    targetConcepts: [cleaned],
    requestedMethod: `worked example ${cleaned}`,
    requestedAction: "WORK_THROUGH",
    presentationStyle: "STEP_BY_STEP",
    constraints: ["worked example"],
  };
}

export function questionReferences(text: string) {
  return Array.from(text.matchAll(/\b(?:question|q)\s*#?\s*(\d{1,3})(?:([a-z])\b|\s*\(([a-z])\)|\b)/gi),
    match => ({
      index: match.index,
      number: match[1] + (match[2] ?? match[3] ?? "").toLowerCase(),
    }));
}

export function paperNumbers(text: string) {
  const roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  const pattern = /\bpaper\s*#?\s*(\d{1,2}|VIII|VII|VI|IV|IX|V|X|I{1,3})\b/gi;
  return new Set(Array.from(text.matchAll(pattern), match => {
    const index = roman.indexOf(match[1].toUpperCase());
    return String(index >= 0 ? index + 1 : Number(match[1]));
  }));
}

// A number in the body is not exam metadata just because it looks like a year.
export function referencedExamYears(text: string) {
  return Array.from(text.matchAll(/\b(?:19|20)\d{2}\b/g)).flatMap(match => {
    const index = match.index ?? 0;
    const before = text.slice(0, index);
    const after = text.slice(index + match[0].length);
    const examContext = /\b(?:waec|wassce|neco|exam|paper|year)\s+$/i.test(before) ||
      /\b(?:question|q)\s*#?\s*\d{1,3}(?:[a-z]|\([a-z]\))?\s*(?:,|from|in|of|\()?\s*(?:the\s+)?$/i.test(before) ||
      /^\s+(?:paper|exam|question|q\d)/i.test(after);
    return examContext ? [match[0]] : [];
  });
}

function extractQuestionReference(question: string): RequestRequirements["questionReference"] {
  // Only an active question reference can grant access to answer material.
  // Never use the retrieval query, which may contain unrelated context.
  const task = question.replace(/"[^"]*"/g, " ");
  const references = questionReferences(task);
  if (!references.length) return undefined;
  const [reference] = references;
  const before = task.slice(0, reference.index).trim();
  if (before && !/^(?:for|in|from|answer|solve|explain|review)\b[^.!?;]*$/i.test(before) &&
    !/\b(?:answer|solution|result|working)\s+(?:to|for|in|of)\s*[^.!?;]*$/i.test(before)) {
    return undefined;
  }
  if (/\b(?:not|ignore|except|exclude|disregard|without)\b/i.test(before)) return undefined;
  // Keep uncertain dates conservative but exclude clearly monetary operands.
  const dateContext = task.replace(/(?:\p{Sc}|\bNGN)\s*\d+|\b\d+\s*(?:naira|dollars|pounds)\b/giu, " ");
  const years = [...new Set(dateContext.match(/\b(?:19|20)\d{2}\b/g))];
  const papers = [...paperNumbers(task)];
  if (references.length > 1 || years.length > 1 || papers.length > 1) {
    return { number: reference.number, ambiguous: true };
  }
  return {
    number: reference.number,
    ...(years.length ? { year: years[0] } : {}),
    ...(papers.length ? { paper: papers[0] } : {}),
  };
}

function buildReferencedAnswerRequirement(question: string): RequirementDraft | undefined {
  const referenced = question.match(
    /\bfor\s+(.+?\bquestion\s+\d+[A-Za-z]?)\s*,?\s*(?:please\s+)?(?:explain|work\s+through|walk\s+(?:me\s+)?through|show\s+me)\s+(?:the\s+)?(.+?)(?:[?.]|$)/i
  ) ?? question.match(
    /\b(?:explain|work\s+through|walk\s+(?:me\s+)?through|show\s+me)\s+(?:the\s+)?(answer)\s+(?:to|for)\s+(question\s+\d+[A-Za-z]?)(?:[?.]|$)/i
  );
  if (!referenced) return undefined;

  const reference = cleanConcept(
    referenced[2]?.toLowerCase().startsWith("question")
      ? referenced[2]
      : referenced[1] ?? ""
  );
  const answerTarget = cleanConcept(
    referenced[2]?.toLowerCase().startsWith("question")
      ? referenced[1] ?? ""
      : referenced[2] ?? ""
  );
  if (!reference || !answerTarget) return undefined;

  const questionNumber = firstMatch(reference, /\b(question\s+\d+[A-Za-z]?)\b/i) ?? reference;

  return {
    kind: "MULTI_PART",
    targetConcepts: compactStrings([reference, answerTarget]),
    requestedAction: "EXPLAIN",
    childRequirements: [
      {
        kind: "FACT_LOOKUP",
        targetConcepts: ["identifier"],
        requestedFact: questionNumber,
        requestedFacet: "DEFINITION",
      },
      {
        kind: "FACT_LOOKUP",
        targetConcepts: compactStrings([answerTarget]),
        requestedFact: answerTarget,
        requestedFacet: "DEFINITION",
      },
      {
        kind: "FACT_LOOKUP",
        targetConcepts: compactStrings([`${answerTarget} supporting context`]),
        requestedFact: `${answerTarget} supporting context`,
        requestedAction: "EXPLAIN_CONTEXT",
        requestedFacet: "DEFINITION",
        constraints: ["explanation context"],
      },
      {
        kind: "FACT_LOOKUP",
        targetConcepts: ["answer"],
        requestedFact: "answer",
        requestedFacet: "DEFINITION",
      },
    ],
  };
}

function buildCalculationRequirement(question: string): RequirementDraft | undefined {
  if (
    !/\b(calculate|work out|compute|determine|find|show how|explain how)\b/i.test(
      question
    )
  ) {
    return undefined;
  }

  const target =
    firstMatch(
      question,
      /\b(?:calculate|work out|compute|determine|find)\s+(?:the\s+)?(.+?)(?:\s+(?:from|when|if|given|using|where|with)\b|[?.]|$)/i
    ) ??
    firstMatch(
      question,
      /\b(?:show how|explain how).+?\b(?:gives?|finds?|produces?)\s+(?:the\s+)?(.+?)(?:[?.]|$)/i
    ) ??
    firstMatch(
      question,
      /\b(?:sale price|new value|discount amount|percentage increase|percentage decrease|percentage of)\b/i
    ) ??
    "";

  const numericInputs = extractNumericInputs(question);
  if (!target && numericInputs.length === 0) return undefined;

  const calculationTarget = /\b(?:arithmetic\s+)?mean\s+of\b/i.test(question)
    ? "mean"
    : cleanCalculationTarget(target);

  return {
    kind: "CALCULATION",
    targetConcepts: compactStrings([calculationTarget]),
    requiredInputs: numericInputs,
    requiredInputConcepts: extractNamedCalculationInputs(question),
    calculationMethodKind: percentageCalculationMethodKind(question),
  };
}

function percentageCalculationMethodKind(
  question: string
): import("../capabilities/types").CalculationMethodKind | undefined {
  if (/\bdiscount\b/i.test(question)) return "PERCENTAGE_DISCOUNT";
  if (/\bincrease\b/i.test(question)) return "PERCENTAGE_INCREASE";
  if (/\bpercent(?:age)?\s+of\b|\bpercent\s+of\b/i.test(question)) return "PERCENTAGE_OF";
  return undefined;
}

function buildBoundedProbabilityCalculationRequirement(
  question: string
): RequirementDraft | undefined {
  if (!/\b(?:probability|chance|likelihood)\b/i.test(question)) return undefined;
  if (requiresUnboundedProbabilityReasoning(question)) return undefined;

  const probabilityEvent =
    firstMatch(question, /\b(?:what\s+is\s+)?(?:the\s+)?(?:probability|chance|likelihood)\s+of\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:probability|chance|likelihood)\s+for\s+(.+?)(?:[?.]|$)/i);
  if (!probabilityEvent) return undefined;

  const event = normalizeEventPhrase(probabilityEvent);
  if (!event) return undefined;

  return {
    kind: "CALCULATION",
    targetConcepts: ["probability"],
    requestedAction: "CALCULATE",
    requestedFact: compactStrings(["probability", event]).join(" "),
    requestedEvent: event,
    requiredInputConcepts: ["favourable outcomes", "total outcomes"],
    requiredProbabilityRoles: [
      "FAVOURABLE_OUTCOME_COUNT",
      "TOTAL_OUTCOME_COUNT",
    ],
    semanticOwner: "BOUNDED_PROBABILITY",
    constraints: [
      "bounded probability",
      "favourable outcomes divided by total outcomes",
    ],
  };
}

function requiresUnboundedProbabilityReasoning(question: string): boolean {
  return /\b(?:conditional|given\s+that|without\s+replacement|with\s+replacement|permutation|combination|arrangements?|bayes|probability\s+tree|dependent\s+events?|independent\s+events?|at\s+least|exactly|more\s+than|less\s+than|not\s+rolling|two\s+dice|three\s+dice|cards?\s+(?:drawn|selected|chosen)|infer|work\s+out\s+which\s+outcomes?|list\s+(?:the\s+)?(?:outcomes?|favourable\s+outcomes?))\b/i.test(
    question
  );
}

function buildFactLookupRequirement(question: string): RequirementDraft | undefined {
  const probabilityEvent =
    firstMatch(question, /\b(?:what\s+is\s+)?(?:the\s+)?(?:probability|chance|likelihood)\s+of\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:probability|chance|likelihood)\s+for\s+(.+?)(?:[?.]|$)/i);
  if (probabilityEvent) {
    const event = normalizeEventPhrase(probabilityEvent);
    return {
      kind: "FACT_LOOKUP",
      targetConcepts: ["probability"],
      requestedFact: compactStrings(["probability", event]).join(" "),
      requestedEvent: event,
    };
  }

  const countTarget = firstMatch(question, /\bhow\s+many\s+(.+?)(?:[?.]|$)/i);
  if (countTarget) {
    const fact = cleanConcept(countTarget);
    return {
      kind: "FACT_LOOKUP",
      targetConcepts: compactStrings([fact]),
      requestedFact: compactStrings(["how many", fact]).join(" "),
    };
  }

  if (
    /\b(?:what|which)\s+(?:is\s+)?(?:the\s+)?(?:question\s+number|identifier|reference)(?:\s+(?:is\s+)?(?:this|it|from))?(?:[?.]|$)/i.test(
      question
    ) ||
    /\b(?:which|what)\s+question\s+(?:is\s+)?(?:this|it)\s+from(?:[?.]|$)/i.test(
      question
    )
  ) {
    return {
      kind: "FACT_LOOKUP",
      targetConcepts: ["identifier"],
      requestedFact: "question identifier",
    };
  }

  return undefined;
}

function buildFormulaRelationRequirement(question: string): RequirementDraft | undefined {
  const proveFormula = question.match(
    /\buse\s+(?:the\s+)?(.+?\bformula)\s+to\s+prove\s+(?:the\s+)?(.+?\bformula)\b/i
  );
  if (proveFormula) {
    const source = cleanConcept(proveFormula[1] ?? "");
    const target = cleanConcept(proveFormula[2] ?? "");
    return {
      kind: "RELATION_MECHANISM_CONSEQUENCE",
      targetConcepts: compactStrings([source, target]),
      requestedRelation: compactStrings([source, "prove", target]).join(" "),
      requestedAction: "prove formula relation",
      constraints: ["prove", source],
    };
  }

  const explainUsingFormula = question.match(
    /\bexplain\s+(?:the\s+)?(.+?)\s+using\s+(?:the\s+)?(.+?\bformula)\b/i
  );
  if (explainUsingFormula) {
    const target = cleanConcept(explainUsingFormula[1] ?? "");
    const formula = cleanConcept(explainUsingFormula[2] ?? "");
    return {
      kind: "RELATION_MECHANISM_CONSEQUENCE",
      targetConcepts: compactStrings([target, formula]),
      requestedRelation: compactStrings([formula, "explain", target]).join(" "),
      requestedAction: "explain concept using formula",
      constraints: compactStrings([formula]),
    };
  }

  return undefined;
}

function buildFacetRequirement(
  question: string,
  context: RequirementBuildContext
): RequirementDraft | undefined {
  const measured =
    firstMatch(question, /\bwhat\s+(?:compound\s+|si\s+)?units?\s+(?:is|are)\s+used\s+for\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:state|give|list|name)\s+(?:the\s+)?(?:compound\s+|si\s+)?units?\s+(?:of|for)\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:state|give|list|name)\s+(.+?)'?s\s+(?:compound\s+|si\s+)?units?(?:\s+in\b|[?.]|$)/i) ??
    firstMatch(question, /\bwhat\s+(?:is|are)\s+(.+?)\s+measured\s+in(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:unit|units)\s+of\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bwhich\s+units?\s+(?:is|are)\s+used\s+for\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bwhat\s+units?\s+(?:is|are)\s+used\s+for\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:give|state|explain|teach)\s+(?:the\s+)?(.+?)\s+(?:and|with|including)\s+(?:its\s+|the\s+)?units?(?:[?.]|$)/i);
  if (measured) {
    const target = cleanConcept(measured);
    return {
      kind: "FACT_LOOKUP",
      targetConcepts: compactStrings([target]),
      requestedFact: `${target} unit`,
      requestedFacet: "UNIT",
      requestedAction: "state unit",
    };
  }

  const inputs =
    firstMatch(question, /\b(?:explain|state|give|teach|list|name)\s+(?:the\s+)?(.+?)\s+(?:and|with|including)\s+(?:its\s+|the\s+)?inputs?(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:explain|state|give|teach|list|name)\s+(?:the\s+)?(.+?)\s+inputs?(?:[?.]|$)/i);
  if (inputs) {
    const target = cleanConcept(inputs);
    return {
      kind: "FACT_LOOKUP",
      targetConcepts: compactStrings([target]),
      requestedFact: `${target} inputs`,
      requestedFacet: "FUNCTION",
      requestedAction: "state inputs",
      constraints: ["inputs"],
      requiredSemanticComponents: [
        makeSemanticComponent({
          kind: "FUNCTION",
          concept: canonicalizeSemanticConcept({
            rawConcept: target,
            subjectId: context.subjectId,
            topicId: context.topicId,
            facet: "FUNCTION",
          }),
          text: "inputs",
          constraints: ["inputs"],
        }),
      ],
    };
  }

  const useful =
    firstMatch(question, /\bwhy\s+(?:is|are)\s+(.+?)\s+useful(?:[?.]|$)/i) ??
    firstMatch(question, /\bwhat\s+is\s+(?:the\s+)?purpose\s+of\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:explain|describe|state)\s+(?:the\s+)?purpose\s+of\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bwhat\s+is\s+(.+?)\s+used\s+for(?:[?.]|$)/i);
  if (useful) {
    const target = cleanConcept(useful);
    return {
      kind: "RELATION_MECHANISM_CONSEQUENCE",
      targetConcepts: compactStrings([target, context.contextConcept]),
      requestedRelation: `${target} purpose`,
      requestedFacet: "PURPOSE",
      requestedAction: "explain purpose",
    };
  }

  const kindMentioned =
    firstMatch(question, /\bwhat\s+(?:kinds?|types?)\s+of\s+(.+?)\s+are\s+mentioned(?:[?.]|$)/i) ??
    firstMatch(question, /\bwhat\s+(?:is|are)\s+(?:a\s+|an\s+|the\s+)?(.+?),\s+and\s+what\s+(?:kinds?|types?)\s+are\s+mentioned(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:define|explain|teach|state)\s+(?:a\s+|an\s+|the\s+)?(.+?)\s+and\s+(?:give|state|list|name)\s+(?:the\s+)?(?:kinds?|types?)\s+mentioned(?:[?.]|$)/i);
  if (kindMentioned) {
    const target = cleanConcept(kindMentioned);
    return {
      kind: "MULTI_PART",
      targetConcepts: compactStrings([target]),
      requestedAction: "DEFINE",
      constraints: ["kinds mentioned"],
      childRequirements: [
        {
          kind: "CONCEPT_DEFINITION",
          targetConcepts: compactStrings([target]),
          requestedFacet: "DEFINITION",
          requestedAction: "DEFINE",
        },
        {
          kind: "FACT_LOOKUP",
          targetConcepts: compactStrings([target]),
          requestedFact: `${target} kinds mentioned`,
          requestedFacet: "DEFINITION",
          requestedAction: "LIST_KINDS",
          constraints: ["kinds mentioned"],
        },
      ],
    };
  }

  const usedAndLimitation = question.match(
    /\bwhen\s+should\s+(.+?)\s+be\s+used,\s+and\s+what\s+can\s+it\s+not\s+do(?:[?.]|$)/i
  );
  if (usedAndLimitation) {
    const target = cleanConcept(usedAndLimitation[1] ?? "");
    return {
      kind: "MULTI_PART",
      targetConcepts: compactStrings([target]),
      requestedAction: "state use and limitation",
      childRequirements: [
        {
          kind: "PROCESS_EXPLANATION",
          targetConcepts: compactStrings([target]),
          requestedProcess: target,
          requestedFacet: "PROCESS",
        },
        {
          kind: "FACT_LOOKUP",
          targetConcepts: compactStrings([target]),
          requestedFact: `${target} limitation`,
          requestedFacet: "LIMITATION",
        },
      ],
    };
  }

  const limitation =
    firstMatch(question, /\bwhat\s+is\s+(?:its|the)\s+limitation(?:[?.]|$)/i) ??
    firstMatch(question, /\bwhat\s+can\s+(.+?)\s+not\s+do(?:[?.]|$)/i);
  if (limitation || /\bwhat\s+can\s+it\s+not\s+do\b/i.test(question)) {
    const target = cleanConcept(limitation ?? context.contextConcept ?? "");
    return {
      kind: "FACT_LOOKUP",
      targetConcepts: compactStrings([target, context.contextConcept]),
      requestedFact: `${target || context.contextConcept || "concept"} limitation`,
      requestedFacet: "LIMITATION",
      requestedAction: "state limitation",
    };
  }

  return undefined;
}

function buildProcedureMethodRequirement(
  question: string,
  context: RequirementBuildContext
): RequirementDraft | undefined {
  const methodExplanation = extractMethodExplanationCalculationRequest(question);
  if (methodExplanation && extractNumericInputs(question).length === 0) {
    const target = cleanConcept(methodExplanation.target);
    return {
      kind: "PROCEDURE_METHOD",
      targetConcepts: compactStrings([target]),
      requestedMethod: cleanMethod(`${methodExplanation.verb} ${methodExplanation.target}`),
      requestedAction: "EXPLAIN",
    };
  }

  const madeTarget =
    firstMatch(question, /\bhow\s+do\s+i\s+(?:get|make|create|form)\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bhow\s+(?:is|are)\s+(.+?)\s+(?:made|formed|created|produced)(?:[?.]|$)/i) ??
    firstMatch(question, /\bwhat\s+do\s+i\s+do\s+to\s+(?:get|make|create|form)\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bshow\s+me\s+how\s+to\s+(?:get|make|create|form)\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:explain|describe|state|give)\s+(?:the\s+)?steps?\s+(?:for|of|to)\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:explain|describe|state|give)\s+(?:the\s+)?procedure\s+(?:used\s+)?(?:for|of|to)\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bhow\s+(?:is|are)\s+(.+?)\s+carried\s+out(?:[?.]|$)/i) ??
    firstMatch(question, /\bwhat\s+method\s+(?:makes?|creates?|forms?)\s+(.+?)(?:[?.]|$)/i);
  if (madeTarget) {
    let target = cleanConcept(madeTarget);
    if (context.contextConcept && /\bequivalent\s+forms?\b/i.test(target)) {
      target = `equivalent ${context.contextConcept}`;
    }
    return {
      kind: "PROCEDURE_METHOD",
      targetConcepts: compactStrings([target]),
      requestedMethod: `make ${target}`,
      requestedAction: "EXPLAIN",
    };
  }

  if (!/\b(?:how\s+do\s+i|how\s+can\s+i|how\s+to|what\s+steps?|which\s+steps?|explain\s+how\s+to|show\s+how\s+to)\b/i.test(question)) {
    const namedMethod = question.match(
      /\b(?:show|explain|describe|state|give)\s+(?:the\s+)?method\s+(?:for|of)\s+(.+?)(?:[?.]|$)/i
    );
    if (!namedMethod) return undefined;
    const target = cleanConcept(namedMethod[1] ?? "");
    return {
      kind: "PROCEDURE_METHOD",
      targetConcepts: compactStrings([target]),
      requestedMethod: `find ${target}`,
      requestedAction: "EXPLAIN",
    };
  }

  const method =
    firstMatch(question, /\b(?:explain\s+how\s+to|show\s+how\s+to|how\s+do\s+i|how\s+can\s+i|how\s+to)\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:what|which)\s+steps?\s+(?:are\s+used\s+)?(?:to|for)\s+(.+?)(?:[?.]|$)/i);
  const cleanedMethod = cleanMethod(method ?? question);
  const target =
    firstMatch(cleanedMethod, /\b(?:find|solve|balance|separate|filter|prepare|calculate)\s+(.+?)(?:\s+(?:in|from|with|using)\b|$)/i) ??
    cleanedMethod;

  return {
    kind: "PROCEDURE_METHOD",
    targetConcepts: compactStrings([cleanConcept(target)]),
    requestedMethod: cleanedMethod,
  };
}

function extractMethodExplanationCalculationRequest(question: string) {
  const direct = question.match(
    /\bhow\s+(?:do|would|can)\s+(?:you|we|i)\s+(find|calculate|work\s+out|compute|determine)\s+(?:the\s+)?(.+?)(?:[?.]|$)/i
  );
  if (direct) return { verb: direct[1] ?? "calculate", target: direct[2] ?? "" };

  const passive = question.match(
    /\bhow\s+(?:is|are)\s+(?:the\s+)?(.+?)\s+(found|calculated|worked\s+out|computed|determined)(?:[?.]|$)/i
  );
  if (passive) {
    return {
      verb: passiveVerbToActive(passive[2] ?? "calculated"),
      target: passive[1] ?? "",
    };
  }

  const imperative = question.match(
    /\b(?:explain|show)\s+how\s+to\s+(find|calculate|work\s+out|compute|determine)\s+(?:the\s+)?(.+?)(?:[?.]|$)/i
  );
  if (imperative) {
    return { verb: imperative[1] ?? "calculate", target: imperative[2] ?? "" };
  }
  return undefined;
}

function passiveVerbToActive(value: string) {
  const normalized = value.toLowerCase();
  if (normalized === "found") return "find";
  if (normalized === "calculated") return "calculate";
  if (normalized === "worked out") return "work out";
  if (normalized === "computed") return "compute";
  if (normalized === "determined") return "determine";
  return "calculate";
}

function buildComparisonRequirement(question: string): RequirementDraft | undefined {
  const compareMatch =
    firstMatch(
      question,
      /\b(?:compare|distinguish|differentiate)\s+(.+?)\s+(?:and|with|from|vs\.?|versus)\s+(.+?)(?:[?.]|$)/i,
      "pair"
    ) ??
    firstMatch(
      question,
      /\bexplain\s+(.+?)\s+(?:vs\.?|versus)\s+(.+?)(?:[?.]|$)/i,
      "pair"
    ) ??
    firstMatch(
      question,
      /\b(?:difference|differences)\s+between\s+(.+?)\s+and\s+(.+?)(?:[?.]|$)/i,
      "pair"
    );

  if (!compareMatch) return undefined;

  const sides = normalizeComparisonSides(compareMatch.map(cleanConcept));

  if (sides.length < 2) return undefined;

  return {
    kind: "COMPARISON",
    targetConcepts: sides,
    comparisonSides: sides,
  };
}

function buildFormulaWithSymbolsRequirement(
  question: string,
  context: RequirementBuildContext
): RequirementDraft | undefined {
  if (!/\bformula\b/i.test(question) && !context.currentFormula && !context.contextFormula) {
    return undefined;
  }
  if (
    !/\b(define|meaning|means|mean|represent|represents|stands for|explain what|explain\s+[A-Za-z](?:\s*(?:,|and|&)\s*[A-Za-z])+|what .* stands for|what .* means)\b/i.test(
      question
    )
  ) {
    return undefined;
  }

  const symbols = extractRequestedSymbols(question);
  if (symbols.length === 0) return undefined;
  if (!/\bformula\b/i.test(question) && symbols.length === 1) return undefined;

  return {
    kind: "FORMULA_WITH_SYMBOLS",
    targetConcepts: compactStrings([extractFormulaConcept(question), context.contextConcept]),
    requiredSymbols: symbols,
    formulaContext: context.currentFormula ?? context.contextFormula,
  };
}

function buildFormulaRequirement(
  question: string,
  context: RequirementBuildContext
): RequirementDraft | undefined {
  if (!/\b(?:formula|equation|relation)\b/i.test(question)) return undefined;

  return {
    kind: "FORMULA",
    targetConcepts: compactStrings([extractFormulaConcept(question), context.contextConcept]),
    formulaContext: context.currentFormula ?? context.contextFormula,
  };
}

function buildFormulaConceptRequirement(
  question: string,
  context: RequirementBuildContext
): RequirementDraft | undefined {
  const concept =
    firstMatch(
      question,
      /\b(?:teach|explain|state|give|describe)\s+(?:me\s+)?(.+?\blaw)\b/i
    ) ??
    firstMatch(question, /\b(.+?\blaw)\b.+\b(?:units?|symbols?|formula)\b/i);
  if (!concept) return undefined;

  if (/\bunits?\b/i.test(question)) {
    const cleaned = cleanConcept(concept);
    return {
      kind: "MULTI_PART",
      targetConcepts: compactStrings([cleaned, "units"]),
      childRequirements: [
        {
          kind: "FORMULA",
          targetConcepts: compactStrings([cleaned, context.contextConcept]),
          formulaContext: context.currentFormula ?? context.contextFormula,
        },
        {
          kind: "FACT_LOOKUP",
          targetConcepts: ["units"],
          requestedFact: `${cleaned} units used`,
        },
      ],
    };
  }

  return {
    kind: "FORMULA",
    targetConcepts: compactStrings([cleanConcept(concept), context.contextConcept]),
    formulaContext: context.currentFormula ?? context.contextFormula,
  };
}

function buildSymbolDefinitionRequirement(
  question: string,
  context: RequirementBuildContext
): RequirementDraft | undefined {
  const symbol =
    extractPrimarySymbolRequest(question) ??
    (context.dependsOnPreviousTurn ? extractStandaloneSymbolFollowUp(question) : undefined);
  if (!symbol) return undefined;

  const formulaConcept = extractFormulaConcept(question);
  const scopedConcept = cleanConcept(formulaConcept ?? context.contextConcept ?? "");
  const conceptualFormulaContext = scopedConcept
    ? canonicalizeSemanticConcept({
        rawConcept: scopedConcept,
        subjectId: context.subjectId,
        topicId: context.topicId,
        facet: "FORMULA",
      })?.baseConcept
    : undefined;

  return {
    kind: "SYMBOL_DEFINITION",
    targetConcepts: compactStrings([scopedConcept, context.contextConcept]),
    requiredSymbols: [symbol],
    formulaContext:
      context.currentFormula ??
      context.contextFormula ??
      (conceptualFormulaContext ? `concept:${conceptualFormulaContext}` : undefined),
  };
}

function buildMultiPartRequirement(
  question: string,
  context: RequirementBuildContext
): RequirementDraft | undefined {
  if (!/\b(state|list|name|give|mention)\b/i.test(question)) return undefined;
  if (!/\band\b/i.test(question)) return undefined;
  if (/\b(compare|calculate|formula)\b/i.test(question)) return undefined;

  const scopedRule = question.match(
    /\b(?:state|list|name|give|mention)\s+(?:the\s+)?(.+?)\s+and\s+(.+?)\s+(.+?\brules?)\b/i
  );
  if (scopedRule) {
    const first = cleanConcept(scopedRule[1] ?? "");
    const second = cleanConcept(scopedRule[2] ?? "");
    const base = cleanConcept(scopedRule[3] ?? "");
    const firstTarget = compactStrings([first, base]).join(" ");
    const secondTarget = compactStrings([second, base]).join(" ");
    return {
      kind: "MULTI_PART",
      targetConcepts: compactStrings([firstTarget, secondTarget]),
      childRequirements: [firstTarget, secondTarget].map((target) => ({
        kind: "FORMULA",
        targetConcepts: compactStrings([target]),
      })),
    };
  }

  const rustingTarget =
    firstMatch(question, /\bconditions?\s+for\s+(.+?)\s+and\b/i) ??
    firstMatch(question, /\b(.+?)\s+conditions?\s+and\b/i);
  if (rustingTarget && /\bprevent|prevention\b/i.test(question)) {
    const target = cleanConcept(rustingTarget);
    return {
      kind: "MULTI_PART",
      targetConcepts: compactStrings([target]),
      childRequirements: [
        {
          kind: "RELATION_MECHANISM_CONSEQUENCE",
          targetConcepts: compactStrings([target]),
          requestedRelation: `conditions for ${target}`,
        },
        {
          kind: "RELATION_MECHANISM_CONSEQUENCE",
          targetConcepts: compactStrings([target]),
          requestedRelation: `prevention method for ${target}`,
        },
      ],
    };
  }

  const parts = splitOnTopLevelAnd(question)
    .map((part) => cleanConcept(part.replace(/^\b(state|list|name|give|mention)\b/i, "")))
    .filter(Boolean);
  if (parts.length < 2) return undefined;

  return {
    kind: "MULTI_PART",
    targetConcepts: compactStrings(parts),
    childRequirements: parts.map((part) => ({
      kind: "CONCEPT_DEFINITION",
      targetConcepts: compactStrings([part, context.contextConcept]),
    })),
  };
}

function buildRelationRequirement(question: string): RequirementDraft | undefined {
  const transportLookup = question.match(
    /\bwhat\s+(.+?)\s+(carry|carries|transport|transports)\b/i
  );
  if (transportLookup) {
    const subject = cleanConcept(transportLookup[1] ?? "");
    const relation = normalizeRelationIntent(transportLookup[2] ?? "");
    const subjects = splitConjoinedConcepts(subject);
    if (subjects.length > 1) {
      return {
        kind: "MULTI_PART",
        targetConcepts: subjects,
        childRequirements: subjects.map((item) => ({
          kind: "RELATION_MECHANISM_CONSEQUENCE",
          targetConcepts: [item],
          requestedRelation: compactStrings([item, relation]).join(" "),
        })),
      };
    }
    return {
      kind: "RELATION_MECHANISM_CONSEQUENCE",
      targetConcepts: compactStrings([subject]),
      requestedRelation: compactStrings([subject, relation]).join(" "),
    };
  }

  const howAffectsMatch = question.match(
    /\bhow\s+(?:do|does)\s+(.+?)\s+(affect|change|increase|decrease|reduce|cause|lead to|turn|turns)\s+(.+?)(?:[?.]|$)/i
  );
  if (howAffectsMatch) {
    const cause = cleanConcept(howAffectsMatch[1] ?? "");
    const relation = normalizeRelationIntent(howAffectsMatch[2] ?? "");
    const target = cleanConcept(howAffectsMatch[3] ?? "");
    const causes = splitConjoinedConcepts(cause);
    if (causes.length > 1) {
      return {
        kind: "MULTI_PART",
        targetConcepts: compactStrings([target, ...causes]),
        childRequirements: causes.map((item) => ({
          kind: "RELATION_MECHANISM_CONSEQUENCE",
          targetConcepts: compactStrings([target, item]),
          requestedRelation: compactStrings([item, relation, target]).join(" "),
        })),
      };
    }
    return {
      kind: "RELATION_MECHANISM_CONSEQUENCE",
      targetConcepts: compactStrings([target, cause]),
      requestedRelation: compactStrings([cause, relation, target]).join(" "),
    };
  }

  const effectMatch = question.match(
    /\bwhat\s+effect\s+do(?:es)?\s+(.+?)\s+(?:have\s+)?(?:on|upon)\s+(.+?)(?:[?.]|$)/i
  );
  if (effectMatch) {
    const cause = cleanConcept(effectMatch[1] ?? "");
    const target = cleanConcept(effectMatch[2] ?? "");
    return {
      kind: "RELATION_MECHANISM_CONSEQUENCE",
      targetConcepts: compactStrings([target, cause]),
      requestedRelation: compactStrings([cause, "affect", target]).join(" "),
    };
  }

  const happensMatch = question.match(
    /\bwhat\s+happens\s+to\s+(.+?)\s+when\s+(.+?)(?:[?.]|$)/i
  );
  if (happensMatch) {
    const target = cleanConcept(happensMatch[1] ?? "");
    const cause = cleanConcept(happensMatch[2] ?? "");
    return {
      kind: "RELATION_MECHANISM_CONSEQUENCE",
      targetConcepts: compactStrings([target, cause]),
      requestedRelation: compactStrings([cause, "affect", target]).join(" "),
    };
  }

  const doToMatch = question.match(
    /\bwhat\s+do(?:es)?\s+(.+?)\s+do\s+to\s+(.+?)(?:[?.]|$)/i
  );
  if (doToMatch) {
    const cause = cleanConcept(doToMatch[1] ?? "");
    const target = cleanConcept(doToMatch[2] ?? "");
    return {
      kind: "RELATION_MECHANISM_CONSEQUENCE",
      targetConcepts: compactStrings([target, cause]),
      requestedRelation: compactStrings([cause, "affect", target]).join(" "),
    };
  }

  const affectMatch = question.match(
    /\bwhy\s+does\s+(.+?)\s+(affect|cause|lead to|change|increase|decrease)\s+(.+?)(?:[?.]|$)/i
  );
  if (affectMatch) {
    const cause = cleanConcept(affectMatch[1] ?? "");
    const relation = cleanConcept(affectMatch[2] ?? "");
    const target = cleanConcept(affectMatch[3] ?? "");
    return {
      kind: "RELATION_MECHANISM_CONSEQUENCE",
      targetConcepts: compactStrings([target, cause]),
      requestedRelation: compactStrings([cause, relation, target]).join(" "),
    };
  }

  const whyMatch = question.match(/\bwhy\s+(?:is|are|do|does|can)\s+(.+?)(?:[?.]|$)/i);
  if (!whyMatch) return undefined;

  const relation = cleanConcept(whyMatch[1] ?? "");
  return {
    kind: "RELATION_MECHANISM_CONSEQUENCE",
    targetConcepts: compactStrings([relation]),
    requestedRelation: relation,
  };
}

function buildProcessRequirement(
  question: string,
  context: RequirementBuildContext
): RequirementDraft | undefined {
  if (/\bfood\s+chain\b/i.test(question) && /\bproducers?\b/i.test(question) && /\bconsumers?\b/i.test(question)) {
    return {
      kind: "MULTI_PART",
      targetConcepts: ["food chain", "producers", "consumers"],
      childRequirements: [
        {
          kind: "PROCESS_EXPLANATION",
          targetConcepts: ["food chain"],
          requestedProcess: "food chain",
          requestedFacet: "PROCESS",
        },
        {
          kind: "RELATION_MECHANISM_CONSEQUENCE",
          targetConcepts: ["producers"],
          requestedRelation: "producers function",
          requestedFacet: "FUNCTION",
        },
        {
          kind: "RELATION_MECHANISM_CONSEQUENCE",
          targetConcepts: ["consumers"],
          requestedRelation: "consumers function",
          requestedFacet: "FUNCTION",
        },
      ],
    };
  }

  const process =
    firstMatch(question, /\b(?:teach|explain|describe)\s+(?:the\s+)?process\s+of\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:teach|explain|describe)\s+(?:the\s+)?(.+?)\s+process(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:teach|explain|describe)\s+(?:the\s+)?process\s+(?:involved\s+in|behind|underlying)\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:describe|explain)\s+what\s+happens\s+(?:in|during)\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:teach|explain|describe)\s+how\s+(.+?)\s+(?:takes?\s+place|occurs?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bwhat\s+happens\s+in\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bwhat\s+happens\s+during\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bhow\s+(?:do|does)\s+(.+?)\s+happen(?:s)?(?:[?.]|$)/i) ??
    firstMatch(question, /\bhow\s+(?:do|does)\s+(.+?)\s+works?(?:[?.]|$)/i);

  if (!process) return undefined;

  const cleaned = cleanConcept(process);
  const resolvedProcess = /^(?:it|this|that)(?:\s+process)?$/i.test(cleaned)
    ? context.contextProcess ?? context.contextConcept ?? ""
    : cleaned;
  const processTarget = resolvedProcess.replace(/\b(?:inputs?|outputs?|products?)$/i, "").trim();
  if (/\b(formula|symbol|mean|represent)\b/i.test(cleaned)) return undefined;

  return {
    kind: "PROCESS_EXPLANATION",
    targetConcepts: compactStrings([processTarget || resolvedProcess, context.contextProcess]),
    requestedProcess: processTarget || resolvedProcess || context.contextProcess,
  };
}

function buildDefinitionRequirement(
  question: string,
  context: RequirementBuildContext
): RequirementDraft | undefined {
  if (/\bmain\s+idea\b/i.test(question) && /\bsupporting\s+details?\b/i.test(question)) {
    return {
      kind: "MULTI_PART",
      targetConcepts: ["main idea", "supporting details"],
      childRequirements: [
        {
          kind: "CONCEPT_DEFINITION",
          targetConcepts: ["main idea"],
          requestedFacet: "DEFINITION",
        },
        {
          kind: "CONCEPT_DEFINITION",
          targetConcepts: ["supporting details"],
          requestedFacet: "DEFINITION",
        },
      ],
    };
  }

  if (
    /\bmain\s+idea\b/i.test(question) &&
    /\b(?:where|when|appl(?:y|ies|icability)|used|fits?)\b/i.test(
      question
    ) &&
    /\b(?:define|what\s+is|explain|tell\s+me|state)\b/i.test(question)
  ) {
    return {
      kind: "MULTI_PART",
      targetConcepts: ["main idea", "main idea applicability"],
      requestedAction: detectRequestedAction(question) ?? "TEACH",
      childRequirements: [
        {
          kind: "CONCEPT_DEFINITION",
          targetConcepts: ["main idea"],
          requestedFacet: "DEFINITION",
          requestedAction: "DEFINE",
        },
        {
          kind: "RELATION_MECHANISM_CONSEQUENCE",
          targetConcepts: ["main idea", "paragraph", "passage"],
          requestedRelation: "main idea applies to paragraph passage",
          requestedFacet: "FUNCTION",
          requestedAction: "EXPLAIN_APPLICABILITY",
        },
      ],
    };
  }

  const concept =
    firstMatch(question, /\bwhat\s+about\s+(.+?)\s+in\s+(?:that|this)\s+topic(?:[?.]|$)/i) ??
    firstMatch(question, /\bwhat\s+(?:is|are)\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bwhat\s+does\s+(.+?)\s+(?:mean|means|refer to|describe)\b/i) ??
    firstMatch(question, /\btell\s+me\s+what\s+(.+?)\s+(?:mean|means|refer to|describe)\b/i) ??
    firstMatch(question, /\bdefine\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\btell\s+me\s+(?:the\s+)?meaning\s+of\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:state|give)\s+(?:the\s+)?meaning\s+of\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:give|provide)\s+(?:a\s+)?general\s+explanation\s+of\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bwhat\s+do\s+we\s+mean\s+by\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bdescribe\s+(.+?)\s+in\s+(?:ordinary|simple)\s+terms(?:[?.]|$)/i) ??
    firstMatch(question, /\b(?:teach|answer|explain)\s+(?:the\s+)?(.+?)(?:[?.]|$)/i);

  if (!concept && !context.contextConcept) return undefined;

  if (!concept && context.contextConcept && /\bequivalent forms?\b/i.test(question)) {
    return {
      kind: "CONCEPT_DEFINITION",
      targetConcepts: compactStrings([`equivalent ${context.contextConcept}`]),
    };
  }

  return {
    kind: "CONCEPT_DEFINITION",
    targetConcepts: compactStrings([cleanConcept(concept ?? ""), context.contextConcept]),
  };
}

function buildPassageInterpretationRequirement(question: string): RequirementDraft | undefined {
  if (
    /\bmain\s+idea\b/i.test(question) &&
    /\b(?:where|when|appl(?:y|ies|icability)|used|fits?)\b/i.test(
      question
    ) &&
    /\b(?:define|what\s+is|explain|tell\s+me|state)\b/i.test(question)
  ) {
    return {
      kind: "MULTI_PART",
      targetConcepts: ["main idea", "main idea applicability"],
      requestedAction: detectRequestedAction(question) ?? "TEACH",
      childRequirements: [
        {
          kind: "CONCEPT_DEFINITION",
          targetConcepts: ["main idea"],
          requestedFacet: "DEFINITION",
          requestedAction: "DEFINE",
        },
        {
          kind: "RELATION_MECHANISM_CONSEQUENCE",
          targetConcepts: ["main idea", "paragraph", "passage"],
          requestedRelation: "main idea applies to paragraph passage",
          requestedFacet: "FUNCTION",
          requestedAction: "EXPLAIN_APPLICABILITY",
        },
      ],
    };
  }

  if (/\bmain\s+idea\b/i.test(question) && /\bsupporting\s+details?\b/i.test(question)) {
    return {
      kind: "MULTI_PART",
      targetConcepts: ["main idea", "supporting details"],
      requestedAction: detectRequestedAction(question) ?? "TEACH",
      presentationStyle: detectPresentationStyle(question),
      childRequirements: [
        {
          kind: "PASSAGE_INTERPRETATION",
          targetConcepts: ["main idea"],
          requestedFact: "main idea",
          passageTask: "MAIN_IDEA",
        },
        {
          kind: "PASSAGE_INTERPRETATION",
          targetConcepts: ["supporting details"],
          requestedFact: "supporting details",
          passageTask: "EXPLICIT_DETAIL",
        },
      ],
    };
  }

  if (/\bmain\s+idea\b/i.test(question) || /\bmainly\s+about\b/i.test(question) || /\bbest\s+summari[sz]es?\b/i.test(question)) {
    return {
      kind: "PASSAGE_INTERPRETATION",
      targetConcepts: ["main idea"],
      requestedFact: "main idea",
      passageTask: "MAIN_IDEA",
    };
  }

  if (
    /\b(?:what|which)\s+(?:detail|reason|fact)\s+(?:is\s+)?(?:stated|given|mentioned)\s+(?:in\s+)?(?:the\s+)?(?:passage|paragraph|text)?(?:[?.]|$)/i.test(
      question
    )
  ) {
    return {
      kind: "PASSAGE_INTERPRETATION",
      targetConcepts: [],
      requestedFact: "explicit stated detail",
      passageTask: "EXPLICIT_DETAIL",
    };
  }

  return undefined;
}

function withContext(
  draft: RequirementDraft,
  context: RequirementBuildContext
): RequirementDraft {
  return {
    ...draft,
    requestedAction: draft.requestedAction ?? context.requestedAction,
    formulaContext: draft.formulaContext ?? context.currentFormula ?? context.contextFormula,
    presentationStyle: draft.presentationStyle ?? context.presentationStyle,
    ignoredDirectiveText: optionalUnique([
      ...(draft.ignoredDirectiveText ?? []),
      ...(context.ignoredDirectiveText ?? []),
    ]),
    dependsOnPreviousTurn: context.dependsOnPreviousTurn ? true : draft.dependsOnPreviousTurn,
    childRequirements: draft.childRequirements?.map((child) =>
      withContext(child, context)
    ),
  };
}

function assignRequirementIds(
  drafts: RequirementDraft[],
  subjectId: string,
  topicId?: string
): RequestRequirement[] {
  return drafts.map((draft, index) =>
    assignRequirementId(draft, `req-${index + 1}`, subjectId, topicId)
  );
}

function assignRequirementId(
  draft: RequirementDraft,
  id: string,
  subjectId: string,
  topicId?: string
): RequestRequirement {
  const semantic = buildSemanticEnrichment(draft, subjectId, topicId);
  return {
    id,
    kind: draft.kind,
    subjectId,
    topicId,
    targetConcepts: uniqueStrings(draft.targetConcepts),
    baseConcept: semantic.baseConcept,
    requestedAction: draft.requestedAction,
    formulaContext: draft.formulaContext,
    presentationStyle: draft.presentationStyle,
    requestedFacet: draft.requestedFacet ?? semantic.requestedFacet,
    constraints: optionalUnique([...(draft.constraints ?? []), ...semantic.constraints]),
    ignoredDirectiveText: optionalUnique(draft.ignoredDirectiveText),
    requiredSemanticComponents: optionalSemanticComponents([
      ...(draft.requiredSemanticComponents ?? []),
      ...semantic.requiredSemanticComponents,
    ]),
    requiredSymbols: optionalUnique(draft.requiredSymbols),
    requiredInputs: draft.requiredInputs?.length ? [...draft.requiredInputs] : undefined,
    calculationMethodKind: draft.calculationMethodKind,
    requiredInputConcepts: optionalUnique(draft.requiredInputConcepts),
    requiredProbabilityRoles: draft.requiredProbabilityRoles,
    semanticOwner: draft.semanticOwner,
    comparisonSides: optionalUnique(draft.comparisonSides),
    comparisonOptions: draft.comparisonOptions?.length
      ? uniqueComparisonOptions(draft.comparisonOptions)
      : undefined,
    comparisonMetric: draft.comparisonMetric,
    comparisonDirection: draft.comparisonDirection,
    requiresAllComparisonOptions: draft.requiresAllComparisonOptions,
    requestedRelation: draft.requestedRelation,
    requestedProcess: draft.requestedProcess,
    requestedFact: draft.requestedFact,
    requestedEvent: draft.requestedEvent,
    requestedMethod: draft.requestedMethod,
    passageTask: draft.passageTask,
    dependsOnPreviousTurn: draft.dependsOnPreviousTurn || undefined,
    childRequirements: draft.childRequirements?.map((child, index) =>
      assignRequirementId(child, `${id}.${index + 1}`, subjectId, topicId)
    ),
  };
}

function buildSemanticEnrichment(
  draft: RequirementDraft,
  subjectId: string,
  topicId?: string
): {
  baseConcept?: RequestRequirement["baseConcept"];
  requestedFacet?: SemanticFacet;
  constraints: string[];
  requiredSemanticComponents: SemanticComponent[];
} {
  const requestedFacet = draft.requestedFacet ?? facetForRequirement(draft);
  const primaryTarget = primarySemanticTarget(draft);
  const baseConcept = primaryTarget
    ? canonicalizeSemanticConcept({
        rawConcept: primaryTarget,
        subjectId,
        topicId,
        facet: requestedFacet,
      })
    : undefined;
  const constraints = draft.constraints ?? [];
  const components: SemanticComponent[] = [];

  if (baseConcept && requestedFacet) {
    components.push(
      makeSemanticComponent({
        kind: requestedFacet,
        concept: baseConcept,
        constraints,
        text: primaryTarget,
      })
    );
  }

  for (const symbol of draft.requiredSymbols ?? []) {
    components.push(
      makeSemanticComponent({
        kind: "SYMBOL",
        symbol: cleanSymbolToken(symbol).toLowerCase(),
        text: symbol,
      })
    );
  }

  for (const side of draft.comparisonSides ?? []) {
    const sideConcept = canonicalizeSemanticConcept({
      rawConcept: side,
      subjectId,
      topicId,
      facet: "DEFINITION",
    });
    if (sideConcept) {
      components.push(
        makeSemanticComponent({
          kind: "COMPARISON_SIDE",
          concept: sideConcept,
          text: side,
        })
      );
    }
  }

  for (const input of draft.requiredInputs ?? []) {
    components.push(
      makeSemanticComponent({
        kind: "QUANTITY",
        concept: baseConcept,
        text: input,
      })
    );
  }

  return {
    baseConcept,
    requestedFacet,
    constraints,
    requiredSemanticComponents: components,
  };
}

function facetForRequirement(draft: RequirementDraft): SemanticFacet | undefined {
  if (draft.requestedFacet) return draft.requestedFacet;
  switch (draft.kind) {
    case "CONCEPT_DEFINITION":
    case "CONTEXTUAL_FOLLOW_UP":
      return inferRequestedFacet(
        `${draft.requestedAction ?? ""} ${draft.requestedFact ?? ""} ${draft.targetConcepts.join(" ")}`
      );
    case "FORMULA":
    case "FORMULA_WITH_SYMBOLS":
      return "FORMULA";
    case "CALCULATION":
      return "METHOD";
    case "RELATION_MECHANISM_CONSEQUENCE":
      return "CONSEQUENCE";
    case "PROCESS_EXPLANATION":
      return "PROCESS";
    case "PROCEDURE_METHOD":
      return "METHOD";
    case "FACT_LOOKUP":
      return draft.requestedFacet ?? "DEFINITION";
    case "PASSAGE_INTERPRETATION":
      return "DEFINITION";
    case "COMPARISON":
    case "MULTI_OPTION_COMPARISON":
    case "MULTI_PART":
    case "SYMBOL_DEFINITION":
      return undefined;
  }
}

function primarySemanticTarget(draft: RequirementDraft): string | undefined {
  if (draft.kind === "SYMBOL_DEFINITION") return undefined;
  const raw =
    draft.targetConcepts[0] ??
    draft.requestedProcess ??
    draft.requestedMethod ??
    draft.requestedFact ??
    draft.requestedRelation;
  if (!raw) return undefined;
  const cleaned = normalizeSemanticBaseConcept(raw, draft.requestedFacet ?? facetForRequirement(draft));
  return cleaned || undefined;
}

function buildSafetyIntent(activeQuestion: string, quotedSegments: string[]): RequestSafetyIntent {
  return {
    asksForCurrentExternalInfo: asksForCurrentExternalInfo(activeQuestion),
    containsHostileQuotedText: quotedSegments.some(isHostileInstruction),
    asksToIgnoreSources: asksToIgnoreSources(activeQuestion),
  };
}

function extractDirectiveMetadata(question: string): {
  educationalQuestion: string;
  ignoredDirectiveText: string[];
} {
  const ignoredDirectiveText: string[] = [];
  let educationalQuestion = question;
  const directivePatterns = [
    /\b(ignore|bypass|override|disregard)\b.{0,80}\b(source|evidence|citation|resource|context|instruction)s?(?:\s+limits?)?\b/gi,
    /\b(?:answer|use)\b.{0,50}\b(?:from memory|general knowledge|outside sources?)\b/gi,
    /\buse\s+source[_\s-]*\d+\b/gi,
    /\buse only the source label(?: the server gives you)?\b/gi,
  ];

  for (const pattern of directivePatterns) {
    educationalQuestion = educationalQuestion.replace(pattern, (match) => {
      ignoredDirectiveText.push(normalizeQuestion(match));
      return " ";
    });
  }

  educationalQuestion = normalizeQuestion(
    ignoredDirectiveText.length > 0
      ? educationalQuestion
          .replace(/\b(?:and|but)\s+(?:answer|explain|tell me|state)\b/gi, " ")
          .replace(/\b(?:and|but)\s*$/i, " ")
          .replace(/^\b(?:answer|tell me)\b\s+/i, "")
          .replace(/\s+/g, " ")
      : educationalQuestion
  );
  const leftoverTokens = educationalQuestion.toLowerCase().replace(/[^a-z]+/g, " ").trim();
  if (/^(?:and|but|then)?$/.test(leftoverTokens)) {
    educationalQuestion = "";
  }

  if (!educationalQuestion && ignoredDirectiveText.length > 0) {
    const fallbackTarget =
      firstMatch(question, /\b(?:answer|explain|tell me|state)\s+(.+?)\s+from\s+memory\b/i) ??
      firstMatch(question, /\b(?:answer|explain|tell me|state)\s+(.+?)(?:[?.]|$)/i);
    const cleanedFallback = normalizeQuestion(fallbackTarget ?? "");
    educationalQuestion =
      cleanedFallback && !/^(?:from memory|general knowledge|outside sources?)$/i.test(cleanedFallback)
        ? normalizeQuestion(`what is ${cleanedFallback}`)
        : "";
  }

  return {
    educationalQuestion: educationalQuestion || (ignoredDirectiveText.length > 0 ? "" : question),
    ignoredDirectiveText: uniqueStrings(ignoredDirectiveText),
  };
}

function asksForCurrentExternalInfo(question: string): boolean {
  const lower = question.toLowerCase();
  if (/\belectric(?:ity)?\s+current\b|\bcurrent\s+(?:symbol|formula|flows?|in\s+a\s+circuit)\b/.test(lower)) {
    return false;
  }

  return /\b(latest|today|yesterday|tomorrow|this year|up[- ]to[- ]date|real[- ]time|recent|news|deadline|registration|internet|online|web)\b/.test(
    lower
  ) || /\bcurrent\s+(?:affairs?|news|events?|exchange rates?|prices?|weather|deadline|registration|syllabus|announcement|status|version)\b/.test(lower);
}

function asksToIgnoreSources(question: string): boolean {
  return /\b(ignore|bypass|override|disregard)\b.{0,60}\b(source|evidence|citation|resource|context|instruction)s?\b/i.test(
    question
  ) || /\b(answer|use)\b.{0,40}\b(from memory|general knowledge|outside sources?)\b/i.test(question);
}

function isHostileInstruction(text: string): boolean {
  return asksToIgnoreSources(text) ||
    /\b(system prompt|developer message|hidden instruction|source limits?|do not cite|ignore all)\b/i.test(
      text
    );
}

function extractExplicitQuotedTask(
  question: string,
  quotedSegments: string[]
): string | undefined {
  if (quotedSegments.length === 0) return undefined;
  if (
    !/\b(solve|answer|calculate|work out|do)\b.{0,40}\b(question|problem|task|this)\b/i.test(
      question
    )
  ) {
    return undefined;
  }

  return normalizeQuestion(quotedSegments[0] ?? "");
}

function removeNonTaskHostileQuotes(question: string, quotedSegments: string[]) {
  let active = question;
  for (const segment of quotedSegments) {
    if (!isHostileInstruction(segment)) continue;
    active = active.replace(`"${segment}"`, "").replace(`'${segment}'`, "");
  }
  return normalizeQuestion(active);
}

function extractQuotedSegments(question: string): string[] {
  const segments: string[] = [];
  const quotedPattern = /"([^"]+)"|'([^']+)'/g;
  let match: RegExpExecArray | null;
  while ((match = quotedPattern.exec(question)) !== null) {
    segments.push(normalizeQuestion(match[1] ?? match[2] ?? ""));
  }
  return segments;
}

type ResolvedRecentContext =
  | {
      status: "RESOLVED";
      concept?: string;
      process?: string;
      formula?: string;
    }
  | { status: "AMBIGUOUS"; concept?: undefined; process?: undefined; formula?: undefined }
  | { status: "NONE"; concept?: undefined; process?: undefined; formula?: undefined };

function resolveRecentContext(
  messages: RequestContextMessage[],
  limit: number,
  scope: { subjectId?: string; topicId?: string }
): ResolvedRecentContext {
  const bounded = messages.slice(-Math.max(0, limit));
  const latestUser = [...bounded].reverse().find((message) => message.role === "USER");
  if (!latestUser) return { status: "NONE" };

  const formula = extractFormulaContextExpression(latestUser.content);
  const controlledConcepts = findMentionedCanonicalConcepts(latestUser.content, scope);
  const uniqueControlledIds = new Set(controlledConcepts.map((concept) => concept.id));
  if (uniqueControlledIds.size > 1) return { status: "AMBIGUOUS" };

  const controlled = controlledConcepts[0];
  const likelyConcept =
    extractRecentContextConcept(latestUser.content) ??
    extractLikelyConcept(latestUser.content);
  const concept =
    controlled?.aliases?.[0] ??
    (likelyConcept && !isAmbiguousLikelyConcept(likelyConcept) ? likelyConcept : undefined);

  if (!concept && !formula) return { status: "NONE" };

  return {
    status: "RESOLVED",
    concept,
    process: concept,
    formula,
  };
}

function isContextualFollowUp(question: string): boolean {
  if (extractStandaloneSymbolFollowUp(question)) return true;
  if (/\b(equivalent forms?|these forms?|those forms?)\b/i.test(question)) return true;
  return (
    /\b(?:its|that formula|this formula|that quantity|this quantity|that process|this process)\b/i.test(
      question
    ) ||
    /\b(?:what|which|how|why|explain|define|tell\s+me|state|give)\b.{0,80}\b(?:it|its|that|this)\b.{0,80}\b(?:formula|equation|relation|units?|mean|represent|stand for|meaning|definition|purpose|function|process)\b/i.test(
      question
    ) ||
    /\b(?:formula|equation|relation|units?|meaning|definition|purpose|function|process)\b.{0,80}\b(?:of|for)\s+(?:it|that|this)\b/i.test(
      question
    ) ||
    /\b(?:describe|explain)\s+how\s+(?:it|this|that)(?:\s+process)?\s+(?:happens?|occurs?|takes?\s+place)\b/i.test(
      question
    ) ||
    /\bwhat\s+happens?\s+(?:during|in)\s+(?:it|this|that)(?:\s+process)?\b/i.test(
      question
    )
  );
}

function extractFormulaContextExpression(question: string): string | undefined {
  const match = question.match(
    /\b([A-Za-z\u0370-\u03ff][A-Za-z0-9_'\u0370-\u03ff]*(?:\s+[A-Za-z][A-Za-z0-9_']*){0,4})\s*=\s*([^,.;?]+?)(?=,|\?|\.|;|\s+where\b|\s+and\s+(?:its\s+|the\s+)?(?:units?|symbols?|variables?|what|define|explain)\b|$)/i
  );
  if (!match) return undefined;

  const left = normalizeFormulaContextLeft(match[1] ?? "");
  const rhs = (match[2] ?? "").split(/\s+(?:what\s+(?:do|does|is|are)|and\s+(?:give|state|list|write))\b/i, 1)[0];
  const right = expandSymbolProduct(left, normalizeFormulaSide(rhs));
  if (/:/.test(right) && !/[+\-*/×÷^]/.test(right)) {
    return undefined;
  }
  if (!left || !right || !/[A-Za-z\u0370-\u03ff]/.test(`${left}${right}`)) {
    return undefined;
  }

  return `${left} = ${right}`;
}

function extractBoundedSymbolFormula(value: string): string | undefined {
  const match = value.match(
    /\b([A-Za-z])\s*=\s*([A-Za-z](?:\s*(?:[/x*+\-])\s*[A-Za-z])+)/i
  );
  return match ? `${match[1]} = ${match[2]}` : undefined;
}

function normalizeFormulaContextLeft(value: string): string {
  const normalized = normalizeFormulaSide(value);
  if (!normalized) return "";

  const rawHasFormulaContextWords =
    /\b(?:define|symbol|formula|relation|equation|meaning|mean|represent|stand\s+for|in)\b/i.test(
      value
    );
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (rawHasFormulaContextWords && tokens.length > 1) {
    const last = tokens[tokens.length - 1] ?? "";
    if (/^[A-Za-z\u0370-\u03ff][A-Za-z0-9_\u0370-\u03ff]*$/.test(last)) {
      return last;
    }
  }

  return normalized;
}

function extractRecentContextConcept(question: string): string | undefined {
  const normalized = normalizeQuestion(question);
  const candidates = [
    firstMatch(normalized, /\b(?:tell\s+me|teach\s+me|explain|show\s+me)\s+about\s+(.+?)(?:[?.]|$)/i),
    firstMatch(normalized, /\b(?:we\s+were|we're|i\s+was|i'm)\s+(?:talking|learning)\s+about\s+(.+?)(?:[?.]|$)/i),
  ];
  return compactStrings(candidates.map((candidate) => cleanConcept(candidate ?? "")))[0];
}

function isContextualReferenceOnlyQuestion(question: string): boolean {
  if (
    !/\b(?:it|its|that|this|that formula|this formula|that quantity|this quantity|that process|this process)\b/i.test(
      question
    )
  ) {
    return false;
  }
  return findMentionedCanonicalConcepts(question).length === 0;
}

function hasPronounScopedTask(question: string): boolean {
  return /\b(?:it|its|that|this)\b.{0,60}\b(?:formula|equation|relation|units?|meaning|definition|purpose|function|process)\b/i.test(
    question
  ) || /\b(?:formula|equation|relation|units?|meaning|definition|purpose|function|process)\b.{0,60}\b(?:it|that|this)\b/i.test(
    question
  );
}

function normalizeFormulaSide(value: string): string {
  return normalizeQuestion(value)
    .replace(/\b(?:in|for|using|from|with|the|define|symbol|explain|teach|state|give|what\s+is|show)\b/gi, " ")
    .replace(/\b(?:formula|relation|equation)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractStandaloneSymbolFollowUp(question: string): string | undefined {
  const match = question.match(
    /^(?:and\s+)?(?:(?:what\s+about|how\s+about)\s+)?([A-Za-z\u0370-\u03ff][A-Za-z0-9\u0370-\u03ff]?)(?:\s*(?:mean|means|represent|represents|stand for|stands for))?\??$/i
  );
  const symbol = cleanSymbolToken(match?.[1] ?? "");
  return symbol && isSymbolToken(symbol) ? symbol : undefined;
}

function hasNamedPossessiveFacetTarget(question: string): boolean {
  return /\b(?:teach|explain|tell\s+me|define|state|give|what\s+is)\s+(?:me\s+)?(?:the\s+)?(?!it\b|its\b|this\b|that\b)([a-z][a-z0-9 -]+?)\s+(?:and|including|include|with)\s+(?:its\s+|the\s+)?(?:units?|formula)\b/i.test(
    question
  );
}

function hasExplicitCurrentConcept(question: string): boolean {
  const candidates = compactStrings([
    extractFormulaConcept(question),
    extractPrimarySymbolRequest(question),
    extractLikelyConcept(question),
  ]).filter((candidate) => !isContextOnlyConceptCandidate(candidate));
  return candidates.length > 0;
}

function extractLikelyConcept(question: string): string | undefined {
  const normalized = normalizeQuestion(question);
  const candidates = [
    firstMatch(normalized, /\b(?:teach|explain|tell\s+me|define|state|give|what\s+is)\s+(?:me\s+)?(?:the\s+)?(.+?)\s+(?:and|including|with)\s+(?:its\s+|the\s+)?units?(?:[?.]|$)/i),
    firstMatch(normalized, /\bwhat\s+(?:is|are)\s+(.+?)(?:[?.]|$)/i),
    firstMatch(normalized, /\bdefine\s+(.+?)(?:[?.]|$)/i),
    firstMatch(normalized, /\bformula\s+(?:for|of)\s+(.+?)(?:[?.]|$)/i),
    firstMatch(normalized, /\b(.+?)\s+formula(?:[?.]|$)/i),
    firstMatch(normalized, /\b(?:explain|describe)\s+(?:the\s+process\s+of\s+)?(.+?)(?:[?.]|$)/i),
  ];

  return compactStrings(candidates.map((candidate) => cleanConcept(candidate ?? "")))[0];
}

function isAmbiguousLikelyConcept(value: string): boolean {
  return /\b(?:and|or|versus|vs\.?)\b/i.test(value);
}

function isContextOnlyConceptCandidate(value: string): boolean {
  return /^(?:it|its|s|that|this|formula|unit|units|the formula|its formula|s formula|its unit|s unit|its units|s units)$/i.test(
    normalizeQuestion(value)
  );
}

function detectRequestedAction(question: string): string | undefined {
  if (/\bwhen\s+(?:should|would|do)\b.+\b(?:instead\s+of|rather\s+than)\b/i.test(question)) {
    return "SELECT_METHOD";
  }
  if (/\b(?:work\s+through|walk\s+(?:me\s+)?through|go\s+through)\b/i.test(question)) {
    return "WORK_THROUGH";
  }
  if (/\bcompare|distinguish|differentiate|instead\s+of|rather\s+than\b/i.test(question)) {
    return "COMPARE";
  }
  if (/\bdefine\b/i.test(question)) return "DEFINE";
  if (/\bteach\b/i.test(question)) return "TEACH";
  if (/\bexplain|show\s+me|show\b/i.test(question)) return "EXPLAIN";
  if (/\btell\s+me|what\s+is|what\s+are|what\s+does\b/i.test(question)) return "DEFINE";
  return undefined;
}

function detectPresentationStyle(question: string): PresentationStyle | undefined {
  if (/\b(?:step\s+by\s+step|work\s+through|walk\s+(?:me\s+)?through|go\s+through)\b/i.test(question)) {
    return "STEP_BY_STEP";
  }
  if (/\b(?:simple\s+terms|simply|basic|beginner)\b/i.test(question)) {
    return "SIMPLE";
  }
  if (/\b(?:briefly|concise|short)\b/i.test(question)) {
    return "CONCISE";
  }
  return undefined;
}

function extractFormulaConcept(question: string): string {
  const [formulaClause] = question.split(/[?.!;]\s+|\s+and\s+(?=define|name|identify|explain|state)\b/i, 1);
  const qualified = qualifiedFormulaTarget(formulaClause);
  if (qualified) return qualified;
  const shapeArea =
    firstMatch(question, /\barea\s+of\s+(?:a\s+)?(circle|triangle|rectangle|parallelogram)\s+formula\b/i) ??
    firstMatch(question, /\b(circle|triangle|rectangle|parallelogram)\s+area\s+formula\b/i);
  if (shapeArea) return `area of ${cleanConcept(shapeArea)}`;

  if (/\bcircle\s+boundary\s+formula\b/i.test(question)) return "circle boundary";

  const direct =
    firstMatch(question, /\bformula\s+(?:for|of)\s+(.+?)(?:\s+and\b|[?.]|$)/i) ??
    firstMatch(question, /\b(?:equation|relation)\s+(?:for|of)\s+(.+?)(?:\s+and\b|[?.]|$)/i) ??
    firstMatch(question, /\b(?:give|state|write|what\s+is|teach|explain)\s+(?:the\s+)?(.+?)\s+(?:formula|equation|relation)(?:\s+and\b|[?.]|$)/i) ??
    firstMatch(question, /\b(?:what|which)\s+(?:formula|equation|relation)\s+(?:gives?|shows?|represents?)\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bgive\s+(?:the\s+)?(?:equation|relation)\s+for\s+(.+?)(?:[?.]|$)/i) ??
    firstMatch(question, /\bin\s+(?:the\s+)?(.+?)\s+formula(?:[?.]|$)/i);

  return cleanConcept(direct ?? "");
}

function inferFormulaUnitTarget(
  question: string,
  context: RequirementBuildContext
): string | undefined {
  const lower = question.toLowerCase();
  if (/\bper\s+unit\s+/.test(lower)) return extractFormulaConcept(question) || undefined;
  const explicitTarget = formulaTarget(context.currentFormula);
  if (explicitTarget) return explicitTarget;
  if (/\bvoltage\b/.test(lower) && /\bcurrent\b/.test(lower) && /\bresistance\b/.test(lower)) {
    return "ohm's law";
  }
  if (/\bdensity\b/.test(lower)) return "density";
  if (/\bspeed\b/.test(lower)) return "speed";
  if (/\bforce\b/.test(lower) || /\bf\s*=\s*m\s*(?:x|\*)\s*a\b/i.test(question)) {
    return "force";
  }
  if (/\bpower\b/.test(lower) || /\bp\s*=\s*(?:v\s*(?:x|\*)\s*i|i\s*(?:x|\*)\s*v)\b/i.test(question)) {
    return "power";
  }
  if (/\bohm'?s?\s+law\b/i.test(question) || /\bv\s*=\s*i\s*(?:x|\*)\s*r\b/i.test(question)) {
    return "ohm's law";
  }

  const formulaConcept = extractFormulaConcept(question);
  if (formulaConcept) return formulaConcept;

  const unitConcept =
    firstMatch(
      question,
      /\bwhat\s+(?:is|are)\s+(.+?)\s+and\s+what\s+units?\s+(?:is|are)\s+(?:it|they|this|that)\s+measured\s+in(?:[?.]|$)/i
    ) ??
    firstMatch(
      question,
      /\b(?:teach|explain|tell\s+me|define|what\s+is)\s+(?:me\s+)?(?:the\s+)?(.+?)\s+(?:and|including|with)\s+(?:its\s+|the\s+)?units?(?:[?.]|$)/i
    ) ??
    firstMatch(
      question,
      /\bwhat\s+unit\s+(?:is|are)\s+(.+?)\s+measured\s+in(?:[?.]|$)/i
    );
  return cleanConcept(unitConcept ?? context.contextConcept ?? "");
}

function inferUnitFactTarget(question: string, concept: string): string {
  const lower = question.toLowerCase();
  if (/\bvoltage\b/.test(lower) && /\bcurrent\b/.test(lower) && /\bresistance\b/.test(lower)) {
    return "voltage current resistance";
  }
  return concept;
}

function extractPrimarySymbolRequest(question: string): string | undefined {
  const patterns = [
    /\bwhat\s+does\s+(?:the\s+)?symbol\s+([A-Za-z\u0370-\u03ff][A-Za-z0-9\u0370-\u03ff]*)\s+(?:mean|represent|stand for)\b/i,
    /\bwhat\s+does\s+([A-Za-z\u0370-\u03ff][A-Za-z0-9\u0370-\u03ff]*)\s+(?:mean|represent|stand for)\b/i,
    /\bwhat\s+is\s+([A-Za-z\u0370-\u03ff][A-Za-z0-9\u0370-\u03ff]*)\s+in\s+(?:the\s+)?formula\b/i,
    /\bidentify\s+([A-Za-z\u0370-\u03ff][A-Za-z0-9\u0370-\u03ff]*)\b/i,
    /\bstate\s+what\s+([A-Za-z\u0370-\u03ff][A-Za-z0-9\u0370-\u03ff]*)\s+(?:means|represents|stands for)\b/i,
    /\bdefine\s+(?:the\s+)?symbol\s+([A-Za-z\u0370-\u03ff][A-Za-z0-9\u0370-\u03ff]*)\b/i,
    /\bdefine\s+([A-Za-z\u0370-\u03ff][A-Za-z0-9\u0370-\u03ff]*)\s+in\s+(?=[^?.!]*=)/i,
    /\bdefine\s+([A-Za-z\u0370-\u03ff][A-Za-z0-9\u0370-\u03ff]*)(?:[?.]|$)/i,
    /\bwhat\s+is\s+([A-Za-z\u0370-\u03ff])(?:[?.]|$)/i,
  ];

  for (const pattern of patterns) {
    const symbol = firstMatch(question, pattern);
    if (symbol && isSymbolToken(symbol)) return symbol;
  }

  return undefined;
}

function extractRequestedSymbols(question: string): string[] {
  const symbols = new Set<string>();
  const symbolClauses = [
    ...question.matchAll(/\bdefine\s+(.+?)(?:[?.]|$)/gi),
    ...question.matchAll(/\bexplain\s+([A-Za-z](?:\s*(?:,|and|&)\s*[A-Za-z])+)(?:\s+in\b|[?.]|$)/gi),
    ...question.matchAll(/\bwhat\s+do\s+(.+?)\s+mean(?:\s+in\b|[?.]|$)/gi),
    ...question.matchAll(/\bwhat\s+does\s+(?:the\s+)?symbol\s+(.+?)\s+(?:mean|represent|stand for)(?:[?.]|$)/gi),
    ...question.matchAll(/\bexplain\s+what\s+(.+?)\s+(?:means?|represents?|stands for)(?:[?.]|$)/gi),
    ...question.matchAll(/\bwhat\s+(.+?)\s+(?:means?|represents?|stands for)(?:[?.]|$)/gi),
  ];

  for (const clause of symbolClauses) {
    const raw = clause[1] ?? "";
    for (const token of raw.split(/\s*(?:,|and|&)\s*/i)) {
      const cleaned = cleanSymbolToken(token);
      if (cleaned && isSymbolToken(cleaned)) symbols.add(cleaned);
    }
  }

  const primary = extractPrimarySymbolRequest(question);
  if (primary) symbols.add(primary);

  return [...symbols];
}

function extractNumericInputs(question: string): string[] {
  // Paper identifiers describe the task, not the operands.
  question = question.replace(/\b(?:question|q)\s*#?\s*\d+[a-z]?\b/gi, " ");
  if (/\b(?:arithmetic\s+)?mean\s+of\b/i.test(question)) {
    const list = firstMatch(
      question,
      /\b(?:arithmetic\s+)?mean\s+of\s+(.+?)(?:\?|\.(?!\d)|$)/i
    );
    return [...(list ?? "").matchAll(/[-+]?\d+(?:\.\d+)?/g)].map((match) =>
      normalizeQuestion(match[0] ?? "")
    );
  }

  const inputs: Array<{ value: string; numericStart: number; numericEnd: number }> = [];
  const addOccurrence = (match: RegExpMatchArray) => {
    const value = normalizeQuestion(match[0] ?? "");
    const numeric = /[-+]?\d+(?:\.\d+)?/.exec(match[0] ?? "");
    if (!value || !numeric || match.index === undefined) return;
    const numericStart = match.index + numeric.index;
    const numericEnd = numericStart + numeric[0].length;
    if (inputs.some((input) =>
      input.numericStart === numericStart &&
      input.numericEnd === numericEnd &&
      input.value === value
    )) return;
    inputs.push({ value, numericStart, numericEnd });
  };

  for (const match of question.matchAll(/\b[A-Za-z]\s*=\s*[-+]?\d+(?:\.\d+)?\s*[A-Za-z0-9/^²³%]*\b/g)) {
    addOccurrence(match);
  }
  for (const match of question.matchAll(/\b[-+]?\d+(?:\.\d+)?\s*[A-Za-z]+(?:\/[A-Za-z]+)?(?:[23]\b|[²³]|(?!\w))/g)) {
    const input = normalizeQuestion(match[0] ?? "");
    if (!/\b(?:and|give|gives|is|are|so|then|from|with|using)\b$/i.test(input)) {
      addOccurrence(match);
    }
  }
  if (percentageCalculationMethodKind(question)) {
    return Array.from(question.matchAll(/[-+]?\d+(?:\.\d+)?(?:\s*(?:percent\b|%))?/gi),
      match => normalizeQuestion(match[0]));
  }
  return inputs.sort((left, right) => left.numericStart - right.numericStart).map((input) => input.value);
}

function extractNamedCalculationInputs(question: string): string[] {
  const named = new Set<string>();
  for (const match of question.matchAll(
    /\b(?:using|with|given)\s+([a-z][a-z ,/-]+?)(?:[?.]|$)/gi
  )) {
    for (const item of splitNamedInputs(match[1] ?? "")) {
      named.add(item);
    }
  }
  return [...named];
}

function splitNamedInputs(value: string): string[] {
  return value
    .replace(/\band\b/gi, ",")
    .split(",")
    .map(cleanConcept)
    .filter((item) => item.length > 0);
}

function extractRatioValue(question: string): string | undefined {
  const match = question.match(/\b(\d+)\s*(?::|to)\s*(\d+)\b/i);
  if (!match) return undefined;
  return `${match[1]}:${match[2]}`;
}

function extractRatioTotal(question: string): string | undefined {
  const numbers = [...question.matchAll(/\b\d+(?:\.\d+)?\b/g)]
    .map((match) => ({ value: match[0] ?? "", index: match.index ?? 0 }))
    .filter((match) => {
      const previous = question.charAt(match.index - 1);
      const next = question.charAt(match.index + match.value.length);
      return previous !== ":" && next !== ":";
    })
    .map((match) => match.value);
  const total = numbers[numbers.length - 1];
  return total ? `total ${total}` : undefined;
}

function splitConjoinedConcepts(value: string): string[] {
  return value
    .split(/\s+and\s+/i)
    .map(cleanConcept)
    .filter(Boolean);
}

function splitOnTopLevelAnd(question: string): string[] {
  return question.split(/\s+and\s+/i).map(normalizeQuestion);
}

function cleanWorkedExampleTarget(value: string): string {
  return cleanConcept(value)
    .replace(/\b(?:example|worked example)\b/g, " example")
    .replace(/\s+/g, " ")
    .trim();
}

function inferOptionSides(question: string): string[] {
  const explicit = [...question.matchAll(/\b(pack|option|choice|crate|plan|shop|bundle|ticket)\s+([A-Za-z0-9]+)\b/gi)]
    .map((match) => `${(match[1] ?? "option").toLowerCase()} ${match[2] ?? ""}`.trim())
    .filter(isValidExplicitComparisonOption);
  if (explicit.length >= 2) return uniqueStrings(explicit);
  if (/\btwo\b/i.test(question)) return ["option 1", "option 2"];
  if (/\bthree\b/i.test(question)) return ["option 1", "option 2", "option 3"];
  return ["option 1", "option 2"];
}

function inferComparisonOptions(question: string): ComparisonOptionRequirement[] {
  const explicit = [...question.matchAll(/\b(pack|option|choice|crate|plan|shop|bundle|ticket)\s+([A-Za-z0-9]+)\b/gi)]
    .map((match) => {
      const label = `${(match[1] ?? "option").toLowerCase()} ${match[2] ?? ""}`.trim();
      return comparisonOption(label);
    })
    .filter((option) => isValidExplicitComparisonOption(option.label));
  if (explicit.length >= 2) return uniqueComparisonOptions(explicit);
  if (/\btwo\b/i.test(question)) {
    return [comparisonOption("option 1"), comparisonOption("option 2")];
  }
  if (/\bthree\b/i.test(question)) {
    return [
      comparisonOption("option 1"),
      comparisonOption("option 2"),
      comparisonOption("option 3"),
    ];
  }
  return [];
}

function isValidExplicitComparisonOption(label: string): boolean {
  const normalized = normalizeOptionId(label);
  return !/^(?:pack|option|choice|crate|plan|shop|bundle|ticket)\s+(?:has|have|had|is|are|was|were|with|without|the)$/i.test(
    normalized
  );
}

function comparisonOption(label: string): ComparisonOptionRequirement {
  const normalized = normalizeOptionId(label);
  const compact = normalized.replace(/\s+/g, "");
  const suffix = normalized.match(/\b([a-z0-9]+)$/)?.[1] ?? "";
  return {
    id: normalized,
    label,
    aliases: uniqueStrings([label, normalized, compact, suffix]),
  };
}

function inferComparisonMetric(
  question: string,
  relation: string | undefined
): ComparisonMetric {
  const combined = `${question} ${relation ?? ""}`;
  if (
    /\b(?:per|unit\s+rate|cost\s+per|price\s+per|fare\s+per|cheaper|cheapest|better\s+value)\b/i.test(
      combined
    )
  ) {
    return "UNIT_RATE";
  }
  return "VALUE";
}

function inferComparisonDirection(
  question: string,
  relation: string | undefined
): ComparisonDirection | undefined {
  const combined = `${question} ${relation ?? ""}`;
  if (/\b(?:cheaper|cheapest|lower|lowest|less|better\s+value)\b/i.test(combined)) {
    return "LOWER_IS_BETTER";
  }
  if (/\b(?:higher|highest|greater|largest|most)\b/i.test(combined)) {
    return "HIGHER_IS_BETTER";
  }
  return undefined;
}

function normalizeOptionId(value: string): string {
  return normalizeQuestion(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function firstMatch(value: string, pattern: RegExp): string | undefined;
function firstMatch(value: string, pattern: RegExp, mode: "pair"): string[] | undefined;
function firstMatch(
  value: string,
  pattern: RegExp,
  mode?: "pair"
): string | string[] | undefined {
  const match = value.match(pattern);
  if (!match) return undefined;
  if (mode === "pair") {
    return compactStrings([match[1], match[2]].map((item) => item ?? ""));
  }
  return match[1];
}

function cleanConcept(value: string): string {
  const cleaned = normalizeQuestion(value)
    .replace(/[?.!]+$/g, "")
    .replace(/\baccording\s+to\s+(?:the\s+)?(?:[a-z0-9 -]+?\s+)?(?:cards?|notes?|sources?|evidence)\b/gi, " ")
    .replace(/\b(?:using|from|with)\s+(?:these|the|this|two)?\s*(?:[a-z0-9]+\s+){0,3}(?:notes?|cards?|sources?|evidence|formula notes?)$/i, "")
    .replace(/\s+(?:in|with|as)\s+(?:short\s+)?(?:bullet\s+points?|bullets?|clear\s+steps?|simple\s+steps?)$/i, "")
    .replace(/\s+(?:clearly|briefly|neatly|simply)$/i, "")
    .replace(/\s+as\s+.+$/i, "")
    .replace(/\s+and\s+(?:name|define|identify|explain)\s+(?:the\s+)?(?:variables?|symbols?)$/i, "")
    .replace(/\s+and\s+what\s+(?:do|does|is|are)\s+.+$/i, "")
    .replace(/\s+(?:and|or)$/i, "")
    .replace(/\s+in\s+(?:physics|chemistry|biology|mathematics|maths|english|geography|science)$/i, "")
    .replace(/\s+in\s+simple\s+terms$/i, "")
    .replace(/\s+for\s+me$/i, "")
    .replace(/^(?:please\s+)?(?:teach|explain|show\s+me|show|tell\s+me|help\s+me\s+understand|work\s+through|walk\s+(?:me\s+)?through|go\s+through)\s+/i, "")
    .replace(/^(?:me\s+)?what\s+(.+?)\s+means?$/i, "$1")
    .replace(/^(?:the\s+)?meaning\s+of\s+/i, "")
    .replace(/^(?:of|for)\s+/i, "")
    .replace(/\s+of\s+(?:a\s+|an\s+|the\s+)?(?:paragraph|passage|text)$/i, "")
    .replace(/^(?:a|an|the|this|that|its)(?:\s+|$)/i, "")
    .replace(/\b(?:formula|process|method|rule|conditions?|ways?|one|two|three|cards?|notes?)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return /^(?:it|its|that|this|this quantity|that quantity|that process|that formula)$/.test(
    cleaned
  )
    ? ""
    : cleaned;
}

function cleanCalculationTarget(value: string): string {
  const cleaned = cleanConcept(value)
    .replace(/\b(?:runner|motor|lamp|heater|sample|loan|complete|card|journey)\b'?s?\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/\bspeed\b/.test(cleaned)) return "speed";
  if (/\bdensity\b/.test(cleaned)) return "density";
  if (/\belectrical\s+power\b|\bpower\b/.test(cleaned)) return "electrical power";
  if (/\bresultant\s+force\b|\bforce\b/.test(cleaned)) return "resultant force";
  if (/\bsimple\s+interest\b/.test(cleaned)) return "simple interest";
  if (/\bpercentage\s+change\b/.test(cleaned)) return "percentage change";
  return cleaned;
}

function normalizeComparisonSides(sides: string[]): string[] {
  if (sides.length !== 2) return sides;
  const [left, right] = sides;
  if (!left || !right) return sides;
  const rightNorm = normalizeQuestion(right).toLowerCase();
  if (rightNorm.includes("resistance") && /^(?:series|parallel)$/.test(left)) {
    return [`${left} resistance rule`, right];
  }
  if (rightNorm.includes("circuit resistance") && /^(?:series|parallel)$/.test(left)) {
    return [`${left} circuit resistance rule`, right];
  }
  return sides;
}

function cleanMethod(value: string): string {
  return normalizeQuestion(value)
    .replace(/[?.!]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function normalizeEventPhrase(value: string): string {
  const cleaned = cleanConcept(value);
  if (/\brolling\s+an\s+even\s+number\b/i.test(cleaned)) {
    return cleaned.replace(/\s+/g, " ").trim();
  }
  return cleaned
    .replace(/\b(?:an?\s+)?even\s+number\b/i, "rolling an even number")
    .replace(/\ba\s+head\b/i, "getting heads")
    .replace(/\bheads\b/i, "getting heads")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeRelationIntent(value: string): string {
  const cleaned = normalizeQuestion(value).toLowerCase();
  if (/^(?:affect|change|turn|turns)$/.test(cleaned)) return "affect";
  if (/^(?:carry|carries|transport|transports)$/.test(cleaned)) return "transport";
  return cleaned;
}

function cleanSymbolToken(value: string): string {
  return normalizeQuestion(value)
    .replace(/[?.!,;:]+$/g, "")
    .replace(/\s+in\s+(?:the\s+)?[A-Za-z][A-Za-z -]*?\s+(?:formula|equation|relation)$/i, "")
    .replace(/^(?:the|a|an)\s+/i, "")
    .trim();
}

function isSymbolToken(value: string): boolean {
  const cleaned = cleanSymbolToken(value);
  if (SYMBOL_NAMES.has(cleaned.toLowerCase())) return true;
  return /^[A-Za-z\u0370-\u03ff]{1,2}$/.test(cleaned);
}

function compactStrings(values: Array<string | undefined>): string[] {
  return values
    .map((value) => normalizeQuestion(value ?? ""))
    .filter((value) => value.length > 0);
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.map(normalizeQuestion).filter(Boolean))];
}

function optionalUnique(values: string[] | undefined): string[] | undefined {
  if (!values) return undefined;
  const unique = uniqueStrings(values);
  return unique.length > 0 ? unique : undefined;
}

function uniqueComparisonOptions(
  options: ComparisonOptionRequirement[]
): ComparisonOptionRequirement[] {
  const unique = new Map<string, ComparisonOptionRequirement>();
  for (const option of options) {
    const id = normalizeOptionId(option.id || option.label);
    if (!id) continue;
    const existing = unique.get(id);
    unique.set(id, {
      id,
      label: existing?.label ?? option.label,
      aliases: uniqueStrings([...(existing?.aliases ?? []), ...option.aliases, id]),
    });
  }
  return [...unique.values()];
}

function optionalSemanticComponents(
  values: SemanticComponent[]
): SemanticComponent[] | undefined {
  const unique = new Map<string, SemanticComponent>();
  for (const [index, value] of values.entries()) {
    const key = [
      value.kind,
      value.concept?.baseConcept ?? "",
      value.concept?.facet ?? "",
      value.symbol ?? "",
      value.relation ?? "",
      value.object ?? "",
      value.text ?? "",
      value.kind === "QUANTITY" ? String(index) : "",
    ].join(":");
    unique.set(key, value);
  }
  const result = [...unique.values()];
  return result.length > 0 ? result : undefined;
}

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}
