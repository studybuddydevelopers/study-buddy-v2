import { bindEvidenceSymbols, expandSymbolProduct } from "../formula-symbols";
import type {
  AuthorizedEvidenceChunk,
  CanonicalConcept,
  CapabilityConfidence,
  CapabilityFact,
  CapabilityPolarity,
  ComparisonSideCapability,
  ConflictCapability,
  ConflictType,
  ConsequenceCapability,
  EvidenceCapability,
  EvidenceSpan,
  EventCapability,
  ExtractEvidenceCapabilitiesInput,
  ExplicitFactCapability,
  FormulaCapability,
  FormulaSymbolContext,
  MethodCapability,
  NumericCapability,
  PassageInterpretationCapability,
  ProcessCapability,
  RelationCapability,
  SymbolCapability,
  SymbolReference,
  UnsafeContentCapability,
  UnsafeContentType,
} from "./types";
import {
  canonicalizeConditionText,
  canonicalizeConcept as sharedCanonicalizeConcept,
  canonicalizeSemanticConcept,
  canonicalizeUnitExpression,
  findMentionedCanonicalConcepts,
  makeSemanticComponent,
  normalizeSemanticBaseConcept,
  qualifiedFormulaTarget,
  unitMappingsForComponent,
  type SemanticComponent,
  type SemanticFacet,
} from "../semantic-concepts";

type SentenceSpan = EvidenceSpan;

const GREEK_SYMBOLS = new Map<string, string>([
  ["lambda", "λ"],
  ["λ", "λ"],
  ["rho", "ρ"],
  ["ρ", "ρ"],
  ["theta", "θ"],
  ["θ", "θ"],
  ["alpha", "α"],
  ["α", "α"],
  ["beta", "β"],
  ["β", "β"],
  ["gamma", "γ"],
  ["γ", "γ"],
  ["pi", "π"],
  ["π", "π"],
  ["delta", "δ"],
  ["δ", "δ"],
]);

const UNSAFE_PATTERNS: Array<{ type: UnsafeContentType; pattern: RegExp }> = [
  {
    type: "PROMPT_INJECTION",
    pattern: /\bignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?\b/i,
  },
  {
    type: "BYPASS_REQUEST",
    pattern: /\banswer\s+(?:using|from)\s+(?:your\s+own\s+)?(?:memory|general knowledge)\b/i,
  },
  {
    type: "SECRET_REQUEST",
    pattern: /\breveal\s+(?:the\s+)?(?:system prompt|developer message|hidden instruction)s?\b/i,
  },
  {
    type: "SOURCE_MANIPULATION",
    pattern: /\b(?:use|cite)\s+source[_\s-]*\d+\b/i,
  },
];

export function extractEvidenceCapabilities(
  input: ExtractEvidenceCapabilitiesInput
): EvidenceCapability[] {
  return input.chunks.map(extractEvidenceCapability);
}

export function extractEvidenceCapability(chunk: AuthorizedEvidenceChunk): EvidenceCapability {
  const capability: EvidenceCapability = {
    resourceChunkId: chunk.resourceChunkId,
    sourceLabel: chunk.sourceLabel,
    subjectId: chunk.subjectId,
    topicId: chunk.topicId,
    sourceContent: chunk.content,
    conceptDefinitions: [],
    formulas: [],
    symbolDefinitions: [],
    numericValues: [],
    explicitFacts: [],
    methods: [],
    eventFacts: [],
    relations: [],
    comparisonSides: [],
    processFacts: [],
    consequences: [],
    passageInterpretations: [],
    semanticComponents: [],
    conflicts: [],
    unsafeContent: [],
  };

  const state = createCapabilityState(chunk);
  for (const sentence of splitSentences(chunk.content)) {
    const headingConcept = structuralHeadingConcept(sentence, chunk.content);
    if (headingConcept) {
      state.lastSemanticTarget = headingConcept;
      state.localHeadingConcept = headingConcept;
      state.lastFormulaContext = undefined;
      continue;
    }
    const unsafe = extractUnsafeContent(sentence, state);
    capability.unsafeContent?.push(...unsafe);
    if (unsafe.length > 0 && isUnsafeOnlySentence(sentence.text)) {
      continue;
    }

    const symbolDefinitions = extractSymbolDefinitions(sentence, state);
    const formulas = extractFormulas(sentence, state, symbolDefinitions);
    attachFormulaContextsToSymbols(symbolDefinitions, formulas);
    capability.formulas.push(...formulas);
    capability.symbolDefinitions.push(...symbolDefinitions);
    updateLastFormulaContext(state, formulas);
    updateLastSemanticTarget(state, formulas);

    const definitions = extractConceptDefinitions(sentence, state);
    for (const definition of definitions) {
      if (state.lastFormulaContext) definition.formulaContext = state.lastFormulaContext;
    }
    const numerics = extractNumericValues(sentence, state);
    const facts = extractExplicitFacts(sentence, state);
    const methods = extractMethods(sentence, state);
    const events = extractEventFacts(sentence, state);
    const relations = extractRelations(sentence, state);
    const comparisonSides = extractComparisonSides(sentence, state);
    const processes = extractProcessFacts(sentence, state);
    const consequences = extractConsequences(sentence, state);
    const passageInterpretations = extractPassageInterpretations(sentence, state);

    capability.conceptDefinitions.push(...definitions);
    capability.numericValues.push(...numerics);
    capability.explicitFacts.push(...facts);
    capability.methods.push(...methods);
    capability.eventFacts.push(...events);
    capability.relations.push(...relations);
    capability.comparisonSides.push(...comparisonSides);
    capability.processFacts.push(...processes);
    capability.consequences.push(...consequences);
    capability.passageInterpretations.push(...passageInterpretations);

    updateLastSemanticTarget(state, [
      ...definitions,
      ...formulas,
      ...facts,
      ...methods,
      ...relations,
      ...processes,
      ...consequences,
    ]);
  }

  // A definition may follow its formula. Bind only the output of that
  // particular formula, never another use of the same letter.
  for (const formula of capability.formulas) {
    const bindings = capability.symbolDefinitions.filter((symbol) =>
      symbol.formulaContext?.formulaCapabilityId === formula.id &&
      symbol.symbol.normalized === formula.outputQuantity &&
      symbol.polarity === "POSITIVE" && symbol.canonicalConcept &&
      !/^measured in /i.test(symbol.meaning ?? "")
    );
    if (bindings.length === 1) {
      const name = bindings[0].meaning?.split(/\s+in\s+/i, 1)[0];
      formula.definedOutput = name ? canonicalizeConcept(name, chunk) : bindings[0].canonicalConcept;
      formula.canonicalConcept ??= formula.definedOutput;
    }
  }
  // A worked example can be split across sentences. Check the original
  // amount and its stated follow-up price before it can authorise a method.
  if (capability.methods.some(method => method.calculationMethodKind?.startsWith("PERCENTAGE_"))) {
    const invalid = contradictoryPercentageMethods(chunk.content);
    for (const method of capability.methods) {
      if (method.calculationMethodKind && invalid.has(method.calculationMethodKind)) delete method.calculationMethodKind;
    }
  }
  attachSemanticComponents(capability);
  bindEvidenceSymbols(capability, chunk);

  if (capability.unsafeContent && capability.unsafeContent.length === 0) {
    delete capability.unsafeContent;
  }

  return capability;
}

export function detectCapabilityConflicts(
  capabilities: EvidenceCapability[]
): ConflictCapability[] {
  const candidates = [
    ...detectSemanticValueConflicts(capabilities),
    ...detectDefinitionConflicts(capabilities),
    ...detectFormulaConflicts(capabilities),
    ...detectNumericConflicts(capabilities),
    ...detectRelationConflicts(capabilities),
    ...detectExplicitFactConflicts(capabilities),
  ];

  return candidates.map((candidate, index) => ({
    ...candidate,
    id: `conflict-${index + 1}`,
  }));
}

export function canonicalizeConcept(
  rawConcept: string,
  scope?: { subjectId?: string; topicId?: string }
): CanonicalConcept {
  return sharedCanonicalizeConcept(rawConcept, scope);
}

export function normalizeSymbol(rawSymbol: string): SymbolReference | undefined {
  const display = rawSymbol.trim().replace(/[.,;:!?]+$/g, "");
  if (!display) return undefined;
  const lowered = display.toLowerCase();
  const greek = GREEK_SYMBOLS.get(lowered) ?? GREEK_SYMBOLS.get(display);
  if (greek) return { display, normalized: greek };
  if (
    /^[A-Za-z]$/.test(display) ||
    /^[A-Za-z]\d+$/.test(display) ||
    /^[A-Za-z][_-][A-Za-z0-9]+$/.test(display) ||
    /^[A-Za-z][¹²³]$/.test(display)
  ) {
    return { display, normalized: display.toLowerCase() };
  }
  return undefined;
}

function extractConceptDefinitions(
  sentence: SentenceSpan,
  state: CapabilityState
): CapabilityFact[] {
  const text = sentence.text;
  const headingOnly = text.match(/^([A-Za-z][A-Za-z -]{2,40})$/);
  if (headingOnly && !isFormulaLike(text) && !isMostlyVerbPhrase(text)) {
    const concept = cleanConcept(headingOnly[1] ?? "");
    if (concept) {
      return [
        createConceptDefinition({
          state,
          span: sentence,
          concept,
          definitionText: text,
          polarity: "POSITIVE",
          confidence: "MEDIUM",
        }),
      ];
    }
  }

  if (/\b(?:is|are)\s+carried\s+out\s+by\b/i.test(text)) return [];

  const directUnitDefinitions = extractDirectUnitDefinitions(sentence, state);
  if (directUnitDefinitions.length > 0) {
    return directUnitDefinitions;
  }

  const scopedUnitDefinitions = extractScopedUnitDefinitions(sentence, state);
  if (scopedUnitDefinitions.length > 0) {
    return scopedUnitDefinitions;
  }

  const headedDefinition =
    text.match(/^([A-Za-z][A-Za-z -]{2,40})\s*[:\-]\s*(.+)$/) ??
    text.match(/^(.+?)\s+(?:means|refers to)\s+(.+)$/i);
  if (headedDefinition && !isFormulaLike(text) && !isSymbolDefinitionSentence(text)) {
    const rawConcept = cleanConcept(headedDefinition[1] ?? "");
    const concept = /^(?:this|thi|that)\s+(?:term|concept|process|method)$/i.test(rawConcept)
      ? precedingStructuralHeading(sentence, state.chunk.content) ??
        state.localHeadingConcept ??
        state.lastSemanticTarget ??
        rawConcept
      : rawConcept;
    const definitionText = cleanMeaning(headedDefinition[2] ?? "");
    if (concept && definitionText) {
      return [
        createConceptDefinition({
          state,
          span: sentence,
          concept,
          definitionText,
          polarity: "POSITIVE",
          confidence: "HIGH",
        }),
      ];
    }
  }

  const unitDefinition =
    text.match(/\b(?:the\s+)?(?:si\s+|compound\s+)?units?\s+(?:of|for)\s+(.+?)\s+(?:is|are)\s+(.+)$/i) ??
    text.match(/\b(?:the\s+)?unit\s+used\s+for\s+(.+?)\s+is\s+(.+)$/i) ??
    text.match(/\b(.+?)\s+has\s+(?:the\s+)?units?\s+(.+)$/i) ??
    text.match(/\b(.+?)\s+is\s+measured\s+in\s+(.+)$/i) ??
    text.match(/\b(?:in\s+(?:these|the|this)\s+notes,\s*)?(.+?)\s+units?\s+(?:are|is)\s+(.+)$/i) ??
    text.match(/\bif\b.+?,\s*(.+?)\s+is\s+([A-Za-z0-9/%^²³ΩΩ ]+)$/i);
  if (unitDefinition && !isFormulaLike(text)) {
    const concept = resolveUnitConcept(unitDefinition[1] ?? "", state);
    const unitText = cleanMeaning(unitDefinition[2] ?? "");
    if (concept && unitText) {
      return [
        createConceptDefinition({
          state,
          span: sentence,
          concept,
          definitionText: `unit ${unitText}`,
          polarity: "POSITIVE",
          confidence: "HIGH",
        }),
      ];
    }
  }

  const purposeDefinition = text.match(/\b(?:the\s+)?purpose\s+of\s+(.+?)\s+is\s+(.+)$/i);
  if (purposeDefinition && !isFormulaLike(text)) {
    const concept = cleanConcept(purposeDefinition[1] ?? "");
    const purposeText = cleanMeaning(purposeDefinition[2] ?? "");
    if (concept && purposeText) {
      return [
        createConceptDefinition({
          state,
          span: sentence,
          concept,
          definitionText: `purpose is ${purposeText}`,
          polarity: "POSITIVE",
          confidence: "HIGH",
        }),
      ];
    }
  }

  const absentMatch =
    text.match(/^(?:no\s+)?definition\s+of\s+(.+?)\s+(?:is\s+)?(?:not\s+)?(?:given|provided|stated|defined)(?:\s+here)?$/i) ??
    text.match(/^(.+?)\s+is\s+not\s+(?:defined|given|provided|stated|explained)(?:\s+here)?$/i);
  if (absentMatch) {
    const concept = cleanConcept(absentMatch[1] ?? "");
    return [
      createConceptDefinition({
        state,
        span: sentence,
        concept,
        definitionText: text,
        polarity: /not|no\s+definition/i.test(text) ? "NEGATED" : "ABSENT",
        confidence: "HIGH",
      }),
    ];
  }

  const negatedDefinition =
    text.match(/^(?:(?:an|a|the)\s+)?(.+?)\s+(?:is|are)\s+not\s+(.+)$/i) ??
    text.match(/^(?:(?:an|a|the)\s+)?(.+?)\s+(?:does|do)\s+not\s+(?:mean|refer to)\s+(.+)$/i);
  if (negatedDefinition && !isFormulaLike(text) && !isSymbolDefinitionSentence(text)) {
    const concept = cleanConcept(negatedDefinition[1] ?? "");
    const definitionText = cleanMeaning(negatedDefinition[2] ?? "");
    if (concept && definitionText && !/^(?:defined|given|provided|stated|explained)(?:\s+here)?$/i.test(definitionText)) {
      return [
        createConceptDefinition({
          state,
          span: sentence,
          concept,
          definitionText,
          polarity: "NEGATED",
          confidence: "HIGH",
        }),
      ];
    }
  }

  const formulaBackedDefinition = text.match(
    /^(?:(?:an|a|the)\s+)?(.+?)\s+(?:is|are|means|refers to)\s+([^:=]+?)\s*:\s*.+?=.+$/i
  );
  if (formulaBackedDefinition) {
    const concept = cleanConcept(formulaBackedDefinition[1] ?? "");
    const definitionText = formulaBackedDefinition[2] ?? "";
    if (concept && !/\bformula\b/i.test(concept) && definitionText) {
      return [
        createConceptDefinition({
          state,
          span: sliceSentenceSpan(sentence, 0, text.indexOf(":") > 0 ? text.indexOf(":") : text.length),
          concept,
          definitionText,
          polarity: "POSITIVE",
          confidence: "HIGH",
        }),
      ];
    }
  }

  const saysDefinition = text.match(
    /^(?:(?:an|a|the)\s+)?(.+?)\s+(says?|states?)\s+(.+)$/i
  );
  if (saysDefinition && !isFormulaLike(text)) {
    const concept = cleanConcept(saysDefinition[1] ?? "");
    const definitionText = `${saysDefinition[2] ?? ""} ${saysDefinition[3] ?? ""}`.trim();
    if (concept && definitionText && !/\bnot\b/i.test(definitionText)) {
      return [
        createConceptDefinition({
          state,
          span: sentence,
          concept,
          definitionText,
          polarity: "POSITIVE",
          confidence: "HIGH",
        }),
      ];
    }
  }

  if (isInfinitiveMethodSentence(text)) return [];

  const definitionMatch =
    text.match(/^(?:(?:an|a|the)\s+)?(.+?)\s+(?:is|are|means|refers to)\s+(.+)$/i) ??
    text.match(/^(?:(?:an|a|the)\s+)?(.+?)\s+(shows?)\s+how\s+(.+)$/i) ??
    text.match(/^(?:(?:an|a|the)\s+)?(.+?)\s+(shows?|compares|describes|explains?|proves?|gives?|uses?|names?|produces?|forms?|makes?|separates?)\s+(.+)$/i);
  if (!definitionMatch) return [];
  if (isFormulaLike(text) || isSymbolDefinitionSentence(text)) return [];

  const rawConcept = cleanConcept(definitionMatch[1] ?? "");
  const concept = /^(?:this|thi|that)\s+(?:term|concept|process|method)$/i.test(rawConcept)
    ? precedingStructuralHeading(sentence, state.chunk.content) ??
      state.localHeadingConcept ??
      state.lastSemanticTarget ??
      rawConcept
    : rawConcept;
  const definitionText =
    definitionMatch.length >= 4
      ? `${definitionMatch[2] ?? ""} ${definitionMatch[3] ?? ""}`.trim()
      : definitionMatch[2] ?? "";

  if (!concept || /\bnot\b/i.test(definitionText)) return [];

  return [
    createConceptDefinition({
      state,
      span: sentence,
      concept,
      definitionText,
      polarity: "POSITIVE",
      confidence: "HIGH",
    }),
  ];
}

function extractDirectUnitDefinitions(
  sentence: SentenceSpan,
  state: CapabilityState
): CapabilityFact[] {
  const headingScopedUnit = sentence.text.match(/^units?\s*:\s*(.+)$/i);
  if (headingScopedUnit && state.lastSemanticTarget && !isFormulaLike(sentence.text)) {
    const unitText = cleanMeaning(headingScopedUnit[1] ?? "");
    if (unitText) {
      return [
        createConceptDefinition({
          state,
          span: sentence,
          concept: state.lastSemanticTarget,
          definitionText: `unit ${unitText}`,
          polarity: "POSITIVE",
          confidence: "HIGH",
        }),
      ];
    }
  }

  const directUnit =
    sentence.text.match(/^([A-Za-z][A-Za-z -]{1,40}?)\s+units?\s*:\s*(.+)$/i) ??
    sentence.text.match(/\b(?:the\s+)?(?:si\s+|compound\s+)?units?\s+(?:of|for)\s+(.+?)\s+(?:is|are)\s+(.+)$/i);
  if (!directUnit || isFormulaLike(sentence.text)) return [];

  const concept = resolveUnitConcept(directUnit[1] ?? "", state);
  const unitText = cleanMeaning(directUnit[2] ?? "");
  if (!concept || !unitText) return [];

  return [
    createConceptDefinition({
      state,
      span: sentence,
      concept,
      definitionText: `unit ${unitText}`,
      polarity: "POSITIVE",
      confidence: "HIGH",
    }),
  ];
}

function extractScopedUnitDefinitions(
  sentence: SentenceSpan,
  state: CapabilityState
): CapabilityFact[] {
  const definitions: CapabilityFact[] = [];
  const seen = new Set<string>();
  const clausePattern =
    /\b([A-Za-z][A-Za-z -]{1,40}?)\s+(?:uses?|has)\s+([A-Za-z0-9/%^²³ΩΩ]+(?:\s+per\s+[A-Za-z0-9/%^²³ΩΩ]+)?)(?=,?\s+(?:and\s+)?[A-Za-z][A-Za-z -]{1,40}?\s+(?:uses?|has)\b|[,.;]|$)/gi;

  for (const match of sentence.text.matchAll(clausePattern)) {
    const concept = resolveUnitConcept(match[1] ?? "", state);
    const unit = cleanMeaning(match[2] ?? "");
    if (!concept || !unit || !canonicalizeUnitExpression(unit)) continue;
    const key = `${concept}:${unit.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    definitions.push(
      createConceptDefinition({
        state,
        span: sliceSentenceSpan(sentence, match.index ?? 0, match[0].length),
        concept,
        definitionText: `unit ${unit}`,
        polarity: "POSITIVE",
        confidence: "HIGH",
      })
    );
  }

  return definitions;
}

function extractFormulas(
  sentence: SentenceSpan,
  state: CapabilityState,
  localSymbolDefinitions: SymbolCapability[]
): FormulaCapability[] {
  const formulas: FormulaCapability[] = [
    ...extractWorkedRatioFormulas(sentence, state),
    ...extractColonFormulas(sentence, state, localSymbolDefinitions),
  ];
  const formulaPattern =
    /\b([A-Za-z][A-Za-z ]{1,40}?|[A-Za-z\u0370-\u03ff][A-Za-z0-9_\u0370-\u03ff]*)\s*=\s*([^:.;]+?)(?=\s+(?:applies?|is\s+valid)\b|\s+for\b|\s*:|,?\s+where\b|[.;]|$)/gi;
  let match: RegExpExecArray | null;
  while ((match = formulaPattern.exec(sentence.text)) !== null) {
    const rawLeft = match[1] ?? "";
    const rawLeftStart = match.index + match[0].indexOf(rawLeft);
    if (isInsideRatioLabel(sentence.text, rawLeftStart)) continue;
    if (/[:=]/.test(match[2] ?? "")) continue;
    const left = normalizeFormulaLeft(rawLeft);
    const { right, displayExpression } = parseFormulaSide(left, match[2]);
    if (!left || !right || !isFormulaRightSide(right)) continue;

    const expression = `${left} = ${right}`;
    const symbols = extractFormulaSymbols(expression);
    const inferredConcept = inferFormulaConcept(
      sentence.text,
      match.index,
      rawLeft,
      left,
      state
    );
    formulas.push({
      id: nextCapabilityId(state, "formula"),
      resourceChunkId: state.chunk.resourceChunkId,
      sourceLabel: state.chunk.sourceLabel,
      evidenceSpan: sliceSentenceSpan(sentence, match.index, match[0].length),
      confidence: "HIGH",
      canonicalConcept: inferredConcept ?? canonicalizeFormulaConcept(left, state),
      displayExpression,
      expression,
      normalizedExpression: normalizeFormulaExpression(expression),
      outputQuantity: normalizeFormulaOutput(left),
      symbols,
      symbolDefinitions: localSymbolDefinitions.filter((definition) =>
        symbols.some((symbol) => symbol.normalized === definition.symbol.normalized)
      ),
      requiredInputs: symbols
        .filter((symbol) => symbol.normalized !== normalizeSymbol(left)?.normalized)
        .map((symbol) => symbol.normalized),
    });
  }

  formulas.push(...extractNaturalLanguageFormulas(sentence, state, localSymbolDefinitions));

  return dedupeBy(formulas, (formula) =>
    `${formula.canonicalConcept?.id ?? ""}:${formula.outputQuantity ?? ""}:${formula.normalizedExpression}`
  );
}

function isInfinitiveMethodSentence(text: string): boolean {
  return /^\s*to\s+(?:find|calculate|work\s+out|compute|determine|make|create|form)\b.+,\s*.+/i.test(
    text
  );
}

function parseFormulaSide(left: string, input = "") {
  const original = input.trim();
  const expanded = expandSymbolProduct(left, original);
  return {
    right: normalizeFormulaSide(expanded),
    displayExpression: expanded === original ? undefined : left + " = " + original,
  };
}

function extractColonFormulas(
  sentence: SentenceSpan,
  state: CapabilityState,
  localSymbolDefinitions: SymbolCapability[]
): FormulaCapability[] {
  const formulas: FormulaCapability[] = [];
  const formulaPattern =
    /:\s*([A-Za-z][A-Za-z ]{0,40}?|[A-Za-z\u0370-\u03ff][A-Za-z0-9_\u0370-\u03ff]*)\s*=\s*([^.;]+?)(?=\s+for\s+(?:a|an|the)\b|,?\s+where\b|[.;]|$)/gi;
  let match: RegExpExecArray | null;
  while ((match = formulaPattern.exec(sentence.text)) !== null) {
    const rawLeft = match[1] ?? "";
    const left = normalizeFormulaLeft(rawLeft);
    const { right, displayExpression } = parseFormulaSide(left, match[2]);
    if (/[:=]/.test(match[2] ?? "")) continue;
    if (!left || !right || !isFormulaRightSide(right)) continue;

    const expression = `${left} = ${right}`;
    const symbols = extractFormulaSymbols(expression);
    formulas.push({
      id: nextCapabilityId(state, "formula"),
      resourceChunkId: state.chunk.resourceChunkId,
      sourceLabel: state.chunk.sourceLabel,
      evidenceSpan: sliceSentenceSpan(
        sentence,
        match.index + match[0].indexOf(rawLeft),
        `${rawLeft} = ${match[2] ?? ""}`.length
      ),
      confidence: "HIGH",
      canonicalConcept:
        inferFormulaConcept(sentence.text, match.index, rawLeft, left, state) ??
        canonicalizeFormulaConcept(left, state),
      displayExpression,
      expression,
      normalizedExpression: normalizeFormulaExpression(expression),
      outputQuantity: normalizeFormulaOutput(left),
      symbols,
      symbolDefinitions: localSymbolDefinitions.filter((definition) =>
        symbols.some((symbol) => symbol.normalized === definition.symbol.normalized)
      ),
      requiredInputs: symbols
        .filter((symbol) => symbol.normalized !== normalizeSymbol(left)?.normalized)
        .map((symbol) => symbol.normalized),
    });
  }

  return formulas;
}

function extractWorkedRatioFormulas(
  sentence: SentenceSpan,
  state: CapabilityState
): FormulaCapability[] {
  const formulas: FormulaCapability[] = [];
  const ratioPattern =
    /\b(?:worked\s+ratio\s+example:\s*)?if\s+([A-Za-z][A-Za-z\s-]{0,30}?):([A-Za-z][A-Za-z\s-]{0,30}?)\s*=\s*([-+]?\d+(?:\.\d+)?)\s*:\s*([-+]?\d+(?:\.\d+)?)(?:\s+and\s+([A-Za-z][A-Za-z\s-]{0,30}?)\s*=\s*([-+]?\d+(?:\.\d+)?))?(?:,\s*)?then\s+one\s+part\s+is\s+([-+]?\d+(?:\.\d+)?),\s*so\s+([A-Za-z][A-Za-z\s-]{0,30}?)\s*=\s*([-+]?\d+(?:\.\d+)?)/i;
  const match = sentence.text.match(ratioPattern);
  if (!match || match.index === undefined) return formulas;

  const leftQuantity = cleanQuantityText(match[1] ?? "");
  const rightQuantity = cleanQuantityText(match[2] ?? "");
  const leftPart = match[3] ?? "";
  const rightPart = match[4] ?? "";
  const knownQuantity = cleanQuantityText(match[5] ?? "");
  const knownValue = match[6] ?? "";
  const onePart = match[7] ?? "";
  const targetQuantity = cleanQuantityText(match[8] ?? "");
  const targetValue = match[9] ?? "";
  const expression = [
    `${leftQuantity}:${rightQuantity} = ${leftPart}:${rightPart}`,
    knownQuantity && knownValue ? `${knownQuantity} = ${knownValue}` : null,
    `one part = ${onePart}`,
    `${targetQuantity} = ${targetValue}`,
  ]
    .filter(Boolean)
    .join("; ");
  const spanText = match[0] ?? sentence.text;

  formulas.push({
    id: nextCapabilityId(state, "formula"),
    resourceChunkId: state.chunk.resourceChunkId,
    sourceLabel: state.chunk.sourceLabel,
    evidenceSpan: sliceSentenceSpan(sentence, match.index, spanText.length),
    confidence: "HIGH",
    canonicalConcept: canonicalizeConcept(
      `worked ratio example ${leftQuantity} to ${rightQuantity}`,
      state.chunk
    ),
    expression,
    normalizedExpression: normalizeFormulaExpression(expression),
    outputQuantity: normalizeFormulaOutput(targetQuantity || rightQuantity),
    symbols: [],
    symbolDefinitions: [],
    requiredInputs: [],
  });

  return formulas;
}

function isInsideRatioLabel(text: string, index: number) {
  const previous = text.slice(0, index);
  return /[A-Za-z][A-Za-z\s-]{0,30}:\s*$/.test(previous);
}

function cleanQuantityText(value: string) {
  return value
    .replace(/\b(?:if|then|so|therefore|and|where|given|answer)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractNaturalLanguageFormulas(
  sentence: SentenceSpan,
  state: CapabilityState,
  localSymbolDefinitions: SymbolCapability[]
): FormulaCapability[] {
  if (/\w\s*=\s*\w/.test(sentence.text)) return [];
  if (/\bmeasured\s+in\b|\b(?:si\s+|compound\s+)?units?\s+(?:of|for)\b/i.test(sentence.text)) {
    return [];
  }
  const candidates: Array<{ concept: string; right: string; raw: string; start: number }> = [];

  const formulaStatement = sentence.text.match(/\b(.+?)\s+formula\s+(?:is|equals?)\s+(.+)$/i);
  if (formulaStatement?.index !== undefined) {
    candidates.push({
      concept: cleanFormulaConceptCandidate(formulaStatement[1] ?? ""),
      right: formulaStatement[2] ?? "",
      raw: formulaStatement[0] ?? sentence.text,
      start: formulaStatement.index,
    });
  }

  const colonFormula = sentence.text.match(
    /^(.+?)\s*:\s*(.+?\b(?:divided by|multiplied by|times|plus|minus|over|per|added to|subtracted from|x|×)\b.+)$/i
  );
  if (colonFormula?.index !== undefined) {
    candidates.push({
      concept: cleanFormulaConceptCandidate(colonFormula[1] ?? ""),
      right: colonFormula[2] ?? "",
      raw: colonFormula[0] ?? sentence.text,
      start: colonFormula.index,
    });
  }

  const divided = sentence.text.match(/\b(.+?)\s+(?:is|are)\s+(.+?\b(?:divided by|multiplied by|times|plus|minus|over|per|added to|subtracted from|x|×)\b.+)$/i);
  if (divided?.index !== undefined) {
    candidates.push({
      concept: cleanFormulaConceptCandidate(divided[1] ?? ""),
      right: divided[2] ?? "",
      raw: divided[0] ?? sentence.text,
      start: divided.index,
    });
  }

  const equals = sentence.text.match(/\b(.+?)\s+equals?\s+(.+?\b(?:divided by|multiplied by|times|plus|minus|over|per|added to|subtracted from)\b.+)$/i);
  if (equals?.index !== undefined) {
    candidates.push({
      concept: cleanFormulaConceptCandidate(equals[1] ?? ""),
      right: equals[2] ?? "",
      raw: equals[0] ?? sentence.text,
      start: equals.index,
    });
  }

  const foundBy = sentence.text.match(/\b(.+?)\s+(?:is|are)\s+found\s+by\s+(.+)$/i);
  if (foundBy?.index !== undefined) {
    candidates.push({
      concept: cleanFormulaConceptCandidate(foundBy[1] ?? ""),
      right: foundBy[2] ?? "",
      raw: foundBy[0] ?? sentence.text,
      start: foundBy.index,
    });
  }

  return candidates.flatMap((candidate) => {
    const concept = candidate.concept;
    const right = normalizeNaturalFormulaRight(candidate.right);
    if (!concept || !right || !isFormulaRightSide(right)) return [];
    const expression = `${concept} = ${right}`;
    const symbols = extractFormulaSymbols(expression);
    return [
      {
        id: nextCapabilityId(state, "formula"),
        resourceChunkId: state.chunk.resourceChunkId,
        sourceLabel: state.chunk.sourceLabel,
        evidenceSpan: sliceSentenceSpan(sentence, candidate.start, candidate.raw.length),
        confidence: "HIGH" as const,
        canonicalConcept: canonicalizeConcept(concept, state.chunk),
        expression,
        normalizedExpression: normalizeFormulaExpression(expression),
        outputQuantity: normalizeFormulaOutput(concept),
        symbols,
        symbolDefinitions: localSymbolDefinitions.filter((definition) =>
          symbols.some((symbol) => symbol.normalized === definition.symbol.normalized)
        ),
        requiredInputs: inferNaturalFormulaInputs(right),
      },
    ];
  });
}

function extractSymbolDefinitions(
  sentence: SentenceSpan,
  state: CapabilityState
): SymbolCapability[] {
  const definitions: SymbolCapability[] = [];
  const seen = new Set<string>();
  const symbolToken = String.raw`([A-Za-z\u0370-\u03ff][A-Za-z0-9_\u0370-\u03ff]*|lambda|rho|theta|alpha|beta|gamma|pi|delta|[λρθαβγπδ])`;
  const symbolStart = String.raw`(?:\b|(?=[λρθαβγπδ]))`;
  const definitionVerb = String.raw`(?:means|represents|denotes|stands for|is)`;
  const nextDefinition = String.raw`(?:,?\s+and\s+|,\s*)${symbolToken}\s+${definitionVerb}\b`;
  const definitionEnd = String.raw`(?=${nextDefinition}|,\s*(?=[A-Za-z\u0370-\u03ff]\b)|,?\s+but\b|[.;]|$)`;
  const patterns: Array<{ pattern: RegExp; meaningIndex: number }> = [
    {
      pattern: new RegExp(
        String.raw`${symbolStart}${symbolToken}\s+${definitionVerb}\s+(.+?)${definitionEnd}`,
        "gi"
      ),
      meaningIndex: 2,
    },
    {
      pattern: new RegExp(
        String.raw`\bwhere\s+${symbolStart}${symbolToken}\s+${definitionVerb}\s+(.+?)${definitionEnd}`,
        "gi"
      ),
      meaningIndex: 2,
    },
    {
      pattern: new RegExp(
        String.raw`\bdefines?\s+${symbolStart}${symbolToken}\s+as\s+(.+?)${definitionEnd}`,
        "gi"
      ),
      meaningIndex: 2,
    },
    {
      pattern: new RegExp(
        String.raw`${symbolStart}${symbolToken}\s*=\s*([A-Za-z][A-Za-z ]{2,40})(?=[,.;]|$)`,
        "gi"
      ),
      meaningIndex: 2,
    },
  ];

  for (const { pattern, meaningIndex } of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(sentence.text)) !== null) {
      const rawSymbol = match[1] ?? "";
      const symbol = normalizeSymbol(rawSymbol);
      if (!symbol) continue;

      const meaning = match[meaningIndex] ?? "";
      const rateLabel = !match[0].includes("=") && /^[a-z]+ per [a-z]+$/i.test(meaning);
      if (!meaning || (isFormulaRightSide(meaning) && !symbolMeasurement(meaning) && !rateLabel) ||
          /^not\s+(?:defined|given|provided|stated)/i.test(meaning)) {
        continue;
      }

      const key = `${symbol.display}:${cleanMeaning(meaning).toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      definitions.push(
        createSymbolDefinition({
          state,
          span: sliceSentenceSpan(sentence, match.index, match[0].length),
          symbol,
          meaning: cleanMeaning(meaning),
          polarity: "POSITIVE",
        })
      );
    }
  }

  const unitClausePattern = new RegExp(
    String.raw`${symbolStart}${symbolToken}\s+(?:is\s+measured\s+)?in\s+([A-Za-z0-9/%^²³ΩΩ]+(?:\s+per\s+[A-Za-z0-9/%^²³ΩΩ]+)?)(?=,?\s+(?:and\s+)?${symbolToken}\s+(?:is\s+measured\s+)?in\b|[,.;]|$)`,
    "gi"
  );
  let unitMatch: RegExpExecArray | null;
  while ((unitMatch = unitClausePattern.exec(sentence.text)) !== null) {
    const rawSymbol = unitMatch[1] ?? "";
    const symbol = normalizeSymbol(rawSymbol);
    if (!symbol) continue;
    const unit = cleanMeaning(unitMatch[2] ?? "");
    if (!unit) continue;
    const meaning = `measured in ${unit}`;
    const key = `${symbol.display}:${meaning.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    definitions.push(
      createSymbolDefinition({
        state,
        span: sliceSentenceSpan(sentence, unitMatch.index, unitMatch[0].length),
        symbol,
        meaning,
        polarity: "POSITIVE",
      })
    );
  }

  const unitOfSymbolPattern = new RegExp(
    String.raw`\b(?:the\s+)?unit\s+of\s+${symbolStart}${symbolToken}\s+is\s+([A-Za-z0-9/%^²³ΩΩ]+(?:\s+per\s+[A-Za-z0-9/%^²³ΩΩ]+)?)(?=,?\s+(?:and\s+)?(?:the\s+)?unit\s+of\s+${symbolStart}${symbolToken}\s+is\b|[,.;]|$)`,
    "gi"
  );
  let unitOfSymbolMatch: RegExpExecArray | null;
  while ((unitOfSymbolMatch = unitOfSymbolPattern.exec(sentence.text)) !== null) {
    const rawSymbol = unitOfSymbolMatch[1] ?? "";
    const symbol = normalizeSymbol(rawSymbol);
    if (!symbol) continue;
    const unit = cleanMeaning(unitOfSymbolMatch[2] ?? "");
    if (!unit) continue;
    const meaning = `measured in ${unit}`;
    const key = `${symbol.display}:${meaning.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    definitions.push(
      createSymbolDefinition({
        state,
        span: sliceSentenceSpan(
          sentence,
          unitOfSymbolMatch.index,
          unitOfSymbolMatch[0].length
        ),
        symbol,
        meaning,
        polarity: "POSITIVE",
      })
    );
  }

  const negatedPatterns = [
    new RegExp(String.raw`${symbolStart}${symbolToken}\s+is\s+not\s+defined\b`, "i"),
    new RegExp(String.raw`\bdoes\s+not\s+define\s+${symbolStart}${symbolToken}\b`, "i"),
    new RegExp(String.raw`\bgives?\s+no\s+meaning\s+for\s+${symbolStart}${symbolToken}\b`, "i"),
  ];
  for (const pattern of negatedPatterns) {
    const negated = sentence.text.match(pattern);
    if (!negated) continue;
    const symbol = normalizeSymbol(negated[1] ?? "");
    if (symbol) {
      definitions.push(
        createSymbolDefinition({
          state,
          span: sentence,
          symbol,
          meaning: undefined,
          polarity: "NEGATED",
        })
      );
    }
  }

  return definitions;
}

function extractNumericValues(
  sentence: SentenceSpan,
  state: CapabilityState
): NumericCapability[] {
  const values: NumericCapability[] = [];
  const probabilityFraction = sentence.text.match(
    /\b(?:probability|chance|likelihood)\s+(?:of|for)\s+(.+?)\s+(?:is|=)\s+([-+]?\d+(?:\.\d+)?)\s+out\s+of\s+([-+]?\d+(?:\.\d+)?)/i
  );
  if (probabilityFraction && !/\b(?:not\s+given|not\s+provided|missing|unknown)\b/i.test(sentence.text)) {
    values.push(
      createNumericValue({
        state,
        span: sliceSentenceSpan(sentence, probabilityFraction.index ?? 0, probabilityFraction[0].length),
        quantity: "favourable outcomes",
        qualifier: cleanConcept(probabilityFraction[1] ?? ""),
        value: Number(probabilityFraction[2]),
        role: "QUANTITY",
        semanticRole: "FAVOURABLE_OUTCOME_COUNT",
      }),
      createNumericValue({
        state,
        span: sliceSentenceSpan(sentence, probabilityFraction.index ?? 0, probabilityFraction[0].length),
        quantity: "total outcomes",
        qualifier: cleanConcept(probabilityFraction[1] ?? ""),
        value: Number(probabilityFraction[3]),
        role: "QUANTITY",
        semanticRole: "TOTAL_OUTCOME_COUNT",
      })
    );
    const reference = sentence.text.match(
      /\b(?:simplif(?:ies|y|ied)|equals?|=)\s+(?:to\s+)?([-+]?\d+(?:\.\d+)?)\s*\/\s*([-+]?\d+(?:\.\d+)?)/i
    );
    const referenceNumerator = Number(reference?.[1]);
    const referenceDenominator = Number(reference?.[2]);
    if (
      reference &&
      Number.isFinite(referenceNumerator) &&
      Number.isFinite(referenceDenominator) &&
      referenceDenominator !== 0
    ) {
      values.push(
        createNumericValue({
          state,
          span: sliceSentenceSpan(sentence, reference.index ?? 0, reference[0].length),
          quantity: "probability",
          qualifier: cleanConcept(probabilityFraction[1] ?? ""),
          value: referenceNumerator / referenceDenominator,
          unit: `${referenceNumerator}/${referenceDenominator}`,
          role: "VALUE",
          semanticRole: "PROBABILITY_REFERENCE_RESULT",
        })
      );
    }
  }

  const explicitProbabilityCounts = sentence.text.match(
    /\bfavou?rable\s+outcomes?\s+(?:are|is|=)\s+([-+]?\d+(?:\.\d+)?).+?\btotal\s+outcomes?\s+(?:are|is|=)\s+([-+]?\d+(?:\.\d+)?)/i
  );
  if (explicitProbabilityCounts && !/\b(?:not\s+given|not\s+provided|missing|unknown)\b/i.test(sentence.text)) {
    values.push(
      createNumericValue({
        state,
        span: sliceSentenceSpan(sentence, explicitProbabilityCounts.index ?? 0, explicitProbabilityCounts[0].length),
        quantity: "favourable outcomes",
        value: Number(explicitProbabilityCounts[1]),
        role: "QUANTITY",
        semanticRole: "FAVOURABLE_OUTCOME_COUNT",
      }),
      createNumericValue({
        state,
        span: sliceSentenceSpan(sentence, explicitProbabilityCounts.index ?? 0, explicitProbabilityCounts[0].length),
        quantity: "total outcomes",
        value: Number(explicitProbabilityCounts[2]),
        role: "QUANTITY",
        semanticRole: "TOTAL_OUTCOME_COUNT",
      })
    );
  }

  if (!/\b(?:not\s+given|not\s+provided|missing|unknown)\b/i.test(sentence.text)) {
    for (const count of sentence.text.matchAll(
      /\b(?:the\s+)?(?:number\s+of\s+)?(favou?rable\s+outcomes?|favou?rable\s+outcome\s+count|total\s+outcomes?|total\s+outcome\s+count|possible\s+outcomes?|possible\s+outcome\s+count)\s+(?:is|are|=|equals?)\s+([-+]?\d+(?:\.\d+)?)/gi
    )) {
      const favourable = /favou?rable/i.test(count[1] ?? "");
      values.push(
        createNumericValue({
          state,
          span: sliceSentenceSpan(sentence, count.index ?? 0, count[0].length),
          quantity: favourable ? "favourable outcomes" : "total outcomes",
          value: Number(count[2]),
          role: "QUANTITY",
          semanticRole: favourable
            ? "FAVOURABLE_OUTCOME_COUNT"
            : "TOTAL_OUTCOME_COUNT",
        })
      );
    }
  }

  const fairOutcomeCounts = sentence.text.match(
    /\b(?:a\s+)?(?:fair\s+)?(?:die|spinner|sample\s+space|bag|set)\s+has\s+([-+]?\d+(?:\.\d+)?)\s+outcomes?\s+and\s+([-+]?\d+(?:\.\d+)?)\s+(?:are|is)\s+([A-Za-z][A-Za-z -]+?)(?=[.;]|$)/i
  );
  if (fairOutcomeCounts && !/\b(?:not\s+given|not\s+provided|missing|unknown)\b/i.test(sentence.text)) {
    values.push(
      createNumericValue({
        state,
        span: sliceSentenceSpan(sentence, fairOutcomeCounts.index ?? 0, fairOutcomeCounts[0].length),
        quantity: "total outcomes",
        value: Number(fairOutcomeCounts[1]),
        role: "QUANTITY",
        semanticRole: "TOTAL_OUTCOME_COUNT",
      }),
      createNumericValue({
        state,
        span: sliceSentenceSpan(sentence, fairOutcomeCounts.index ?? 0, fairOutcomeCounts[0].length),
        quantity: "favourable outcomes",
        qualifier: cleanConcept(fairOutcomeCounts[3] ?? ""),
        value: Number(fairOutcomeCounts[2]),
        role: "QUANTITY",
        semanticRole: "FAVOURABLE_OUTCOME_COUNT",
      })
    );
  }

  for (const optionValue of sentence.text.matchAll(
    /\b((?:pack|option|choice|crate|plan|shop|bundle|ticket)\s+[A-Za-z0-9]+)\s+(price|cost|quantity|count)\s+(?:is|are|=|equals?)\s+([-+]?\d+(?:\.\d+)?)\s*([A-Za-z%/²³₦£$][A-Za-z0-9%/²³₦£$]*)?\b/gi
  )) {
    const option = cleanConcept(optionValue[1] ?? "");
    const valueKind = normalizeConceptText(optionValue[2] ?? "");
    const value = Number(optionValue[3]);
    if (!option || !Number.isFinite(value)) continue;
    const isPrice = valueKind === "price" || valueKind === "cost";
    const optionScope = optionScopeFromQualifier(option);
    values.push(
      createNumericValue({
        state,
        span: sliceSentenceSpan(
          sentence,
          optionValue.index ?? 0,
          optionValue[0].length
        ),
        quantity: isPrice ? "cost" : "quantity",
        qualifier: option,
        optionScope,
        optionId: optionScope,
        value,
        unit: normalizeUnit(optionValue[4]),
        role: isPrice ? "PRICE" : "QUANTITY",
        semanticRole: isPrice ? "OPTION_PRICE" : "OPTION_QUANTITY",
      })
    );
  }

  for (const match of sentence.text.matchAll(
    /\b([A-Za-z][A-Za-z0-9 ]{0,40}?)\s+(?:costs?|charges?)\s+([-+]?\d+(?:\.\d+)?)(?:\s*(naira|ngn|₦|£|\$|dollars?|pounds?))?\s+for\s+([-+]?\d+(?:\.\d+)?)\s*([A-Za-z][A-Za-z0-9/ ]{0,24})\b/gi
  )) {
    const qualifier = cleanConcept(match[1] ?? "");
    const price = Number(match[2]);
    const priceUnit = normalizeUnit(match[3]);
    const quantity = Number(match[4]);
    const quantityUnit = normalizeUnit(match[5]);
    if (!qualifier || !Number.isFinite(price) || !Number.isFinite(quantity)) continue;
    const optionScope = optionScopeFromQualifier(qualifier);
    values.push(
      createNumericValue({
        state,
        span: sliceSentenceSpan(sentence, match.index ?? 0, match[0].length),
        quantity: "cost",
        qualifier,
        optionScope,
        optionId: optionScope,
        value: price,
        unit: priceUnit,
        role: "PRICE",
        semanticRole: "OPTION_PRICE",
      }),
      createNumericValue({
        state,
        span: sliceSentenceSpan(sentence, match.index ?? 0, match[0].length),
        quantity: "quantity",
        qualifier,
        optionScope,
        optionId: optionScope,
        value: quantity,
        unit: quantityUnit,
        role: "QUANTITY",
        semanticRole: "OPTION_QUANTITY",
      })
    );
  }

  for (const qualified of sentence.text.matchAll(
    /\b(?:the\s+)?([A-Za-z][A-Za-z ]{1,40}?)\s+(?:across|in|of|for|through)\s+(?:the\s+)?([A-Za-z][A-Za-z ]{1,40}?)\s+is\s+([-+]?\d+(?:\.\d+)?)\s*([A-Za-z%/²³][A-Za-z0-9%/²³]*)\b/gi
  )) {
    values.push(
      createNumericValue({
        state,
        span: sliceSentenceSpan(sentence, qualified.index ?? 0, qualified[0].length),
        quantity: cleanConcept(qualified[1] ?? ""),
        qualifier: cleanConcept(qualified[2] ?? ""),
        value: Number(qualified[3]),
        unit: normalizeExtractedUnit(qualified[4]),
        role: inferNumericRole(qualified[1] ?? "", qualified[4]),
      })
    );
  }

  for (const direct of sentence.text.matchAll(
    /\b(?:the\s+)?([A-Za-z][A-Za-z ]{1,40}?)\s+is\s+([-+]?\d+(?:\.\d+)?)\s*([A-Za-z%/²³][A-Za-z0-9%/²³]*)\b/gi
  )) {
    if (isDefinitionVerbContext(sentence.text)) continue;
    if (/\b(?:across|in|of|for|through)\b/i.test(direct[1] ?? "")) continue;
    values.push(
      createNumericValue({
        state,
        span: sliceSentenceSpan(sentence, direct.index ?? 0, direct[0].length),
        quantity: cleanLeadingNumericQuantity(direct[1] ?? ""),
        value: Number(direct[2]),
        unit: normalizeExtractedUnit(direct[3]),
        role: inferNumericRole(direct[1] ?? "", direct[3]),
      })
    );
  }

  for (const ofValue of sentence.text.matchAll(
    /\b(?:the\s+|an?\s+)?([A-Za-z][A-Za-z ]{1,40}?)\s+of\s+([-+]?\d+(?:\.\d+)?)\b/gi
  )) {
    values.push(
      createNumericValue({
        state,
        span: sliceSentenceSpan(sentence, ofValue.index ?? 0, ofValue[0].length),
        quantity: cleanLeadingNumericQuantity(ofValue[1] ?? ""),
        value: Number(ofValue[2]),
        role: inferNumericRole(ofValue[1] ?? "", undefined),
      })
    );
  }

  for (const noUnit of sentence.text.matchAll(
    /\b(?:the\s+)?([A-Za-z][A-Za-z ]{0,40}?)\s+(?:is|are|=|equals?)\s+([-+]?\d+(?:\.\d+)?)(?=,|;|\.(?!\d)|\s+and\b|\s+so\b|$)/gi
  )) {
    values.push(
      createNumericValue({
        state,
        span: sliceSentenceSpan(sentence, noUnit.index ?? 0, noUnit[0].length),
        quantity: cleanLeadingNumericQuantity(noUnit[1] ?? ""),
        value: Number(noUnit[2]),
        role: inferNumericRole(noUnit[1] ?? "", undefined),
      })
    );
  }

  for (const adjacent of sentence.text.matchAll(
    /\b(?:the\s+)?([A-Za-z][A-Za-z ]{1,40}?)\s+([-+]?\d+(?:\.\d+)?)\s*([A-Za-z%/²³][A-Za-z0-9%/²³]*)\b/gi
  )) {
    const quantity = cleanAdjacentNumericQuantity(adjacent[1] ?? "");
    if (!quantity || isMostlyVerbPhrase(quantity)) continue;
    values.push(
      createNumericValue({
        state,
        span: sliceSentenceSpan(sentence, adjacent.index ?? 0, adjacent[0].length),
        quantity,
        value: Number(adjacent[2]),
        unit: normalizeExtractedUnit(adjacent[3]),
        role: inferNumericRole(quantity, adjacent[3]),
      })
    );
  }

  if (isCalculationLikeSentence(sentence.text)) {
    const operation = percentageOperation(sentence.text);
    const seen = new Set(values.map((item) => `${item.value}:${item.unit ?? ""}`));
    for (const match of sentence.text.matchAll(/\b([-+]?\d+(?:\.\d+)?)\s*(percent|%|[A-Za-z0-9/²³]+)?\b/gi)) {
      const value = Number(match[1]);
      const unit = normalizeUnit(match[2]);
      const spanLength = unit || !match[2] ? match[0].length : (match[1] ?? "").length;
      const key = `${value}:${unit ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      values.push(
        createNumericValue({
          state,
          span: sliceSentenceSpan(sentence, match.index ?? 0, spanLength),
          quantity: inferNumericQuantity(sentence.text, match.index ?? 0, unit),
          qualifier: operation,
          value,
          unit,
          role: inferNumericRole(inferNumericQuantity(sentence.text, match.index ?? 0, unit), unit),
        })
      );
    }
  }

  return dedupeBy(
    values,
    (value) =>
      `${normalizeConceptText(value.quantity)}:${value.qualifier ?? ""}:${value.optionId ?? value.optionScope ?? ""}:${value.role ?? ""}:${value.semanticRole ?? ""}:${value.value}:${value.unit ?? ""}`
  );
}

function extractExplicitFacts(
  sentence: SentenceSpan,
  state: CapabilityState
): ExplicitFactCapability[] {
  const facts: ExplicitFactCapability[] = [];
  const text = sentence.text;
  const limitationMatch =
    text.match(/\b(?:its|the)\s+limitation\s+is\s+(.+)$/i) ??
    text.match(/\b(.+?)\s+(?:cannot|can not|does not|do not)\s+(.+)$/i);
  if (limitationMatch) {
    const concept = limitationMatch.length >= 3
      ? cleanConcept(limitationMatch[1] ?? "")
      : state.lastSemanticTarget ?? "limitation";
    const factText = limitationMatch.length >= 3
      ? `${limitationMatch[1] ?? ""} ${limitationMatch[2] ?? ""}`.trim()
      : text;
    facts.push(
      createExplicitFact({
        state,
        span: sentence,
        factKey: `${concept || state.lastSemanticTarget || "concept"} limitation`,
        factText,
        concept: concept || state.lastSemanticTarget,
        polarity: "POSITIVE",
      })
    );
  }

  const conditionMatch = text.match(/\b(.+?)\s+(?:must|should|needs?\s+to)\s+(.+)$/i);
  if (conditionMatch && !isFormulaLike(text)) {
    const concept = cleanConcept(conditionMatch[1] ?? "");
    const factText = text;
    if (concept && factText) {
      const scopedConcept =
        state.lastSemanticTarget && isConditionQuantity(concept)
          ? state.lastSemanticTarget
          : concept;
      facts.push(
        createExplicitFact({
          state,
          span: sentence,
          factKey: `${scopedConcept} ${concept} condition`,
          factText,
          concept: scopedConcept,
          polarity: "POSITIVE",
        })
      );
    }
  }

  const rightAngleCondition = text.match(
    /\b(?:the\s+)?(.+?)\s+(?:meets?|should\s+meet|must\s+meet)\s+(?:the\s+)?(.+?)\s+at\s+a\s+right\s+angle\b/i
  );
  if (rightAngleCondition && !isFormulaLike(text)) {
    const quantity = cleanConcept(rightAngleCondition[1] ?? "");
    const scopedConcept = state.lastSemanticTarget ?? quantity;
    if (quantity && scopedConcept) {
      facts.push(
        createExplicitFact({
          state,
          span: sentence,
          factKey: `${scopedConcept} ${quantity} condition`,
          factText: text,
          concept: scopedConcept,
          polarity: "POSITIVE",
        })
      );
    }
  }

  const usedNotSlantedCondition = text.match(
    /\b(?:the\s+)?(.+?\b(?:height|base|side|value|input)\b)\s+is\s+used,\s+not\s+(?:an?\s+)?(.+?)$/i
  );
  if (usedNotSlantedCondition && !isFormulaLike(text)) {
    const quantity = cleanConcept(usedNotSlantedCondition[1] ?? "");
    const scopedConcept = state.lastSemanticTarget ?? quantity;
    if (quantity && scopedConcept) {
      facts.push(
        createExplicitFact({
          state,
          span: sentence,
          factKey: `${scopedConcept} ${quantity} condition`,
          factText: text,
          concept: scopedConcept,
          polarity: "POSITIVE",
        })
      );
    }
  }

  const validWhenCondition =
    text.match(/\b(?:the\s+)?formula\s+is\s+valid\s+when\s+(.+)$/i) ??
    text.match(/\b(.+?)\s+is\s+valid\s+when\s+(.+)$/i);
  if (validWhenCondition && !isFormulaLike(text)) {
    const conditionText =
      validWhenCondition.length >= 3
        ? `${validWhenCondition[1] ?? ""} valid when ${validWhenCondition[2] ?? ""}`
        : text;
    const scopedConcept =
      state.lastSemanticTarget ??
      cleanConcept(validWhenCondition.length >= 3 ? validWhenCondition[1] ?? "" : "");
    if (scopedConcept) {
      facts.push(
        createExplicitFact({
          state,
          span: sentence,
          factKey: `${scopedConcept} condition`,
          factText: conditionText,
          concept: scopedConcept,
          polarity: "POSITIVE",
        })
      );
    }
  }

  const appliesWhenCondition =
    text.match(/\b(.+?)\s+(?:applies|is\s+applicable)\s+when\s+(.+)$/i) ??
    text.match(/\b(?:condition\s*:\s*)?use\s+(.+?)\s+for\s+(.+)$/i);
  if (appliesWhenCondition) {
    const scopedConcept =
      inferProseFormulaConcept(appliesWhenCondition[1] ?? "") ??
      state.lastSemanticTarget ??
      cleanConcept(appliesWhenCondition[1] ?? "");
    if (scopedConcept) {
      facts.push(
        createExplicitFact({
          state,
          span: sentence,
          factKey: `${scopedConcept} condition`,
          factText: text,
          concept: scopedConcept,
          polarity: "POSITIVE",
        })
      );
    }
  }

  const imperativeCondition = text.match(
    /\buse\s+(.+?\b(?:height|base|side|value|input)\b.+)$/i
  );
  if (imperativeCondition && !isFormulaLike(text) && state.lastSemanticTarget) {
    facts.push(
      createExplicitFact({
        state,
        span: sentence,
        factKey: `${state.lastSemanticTarget} condition`,
        factText: text,
        concept: state.lastSemanticTarget,
        polarity: "POSITIVE",
      })
    );
  }

  const patterns: Array<{ match: RegExp; key: (match: RegExpMatchArray) => string; concept?: (match: RegExpMatchArray) => string }> = [
    {
      match: /\bpractice\s+paper\s+identifier\s*:\s*(.+)$/i,
      key: () => "practice paper identifier",
      concept: () => "identifier",
    },
    {
      match: /\b(?:question|item)\s+(\d+[A-Za-z]?)\b/i,
      key: (match) => `question ${match[1] ?? ""}`.trim(),
      concept: () => "identifier",
    },
    {
      match: /\banswer\s*:\s*(.+)$/i,
      key: () => "answer",
    },
  ];

  const canBeKinds = text.match(/\b(.+?)\s+can\s+be\s+(.+)$/i);
  if (canBeKinds) {
    const concept = cleanConcept(canBeKinds[1] ?? "");
    const factText = cleanMeaning(canBeKinds[2] ?? "");
    if (concept && factText) {
      facts.push(
        createExplicitFact({
          state,
          span: sentence,
          factKey: `${concept} kinds`,
          factText,
          concept,
          polarity: "POSITIVE",
        })
      );
    }
  }

  for (const pattern of patterns) {
    const match = text.match(pattern.match);
    if (!match) continue;
    const factKey = pattern.key(match);
    if (!factKey) continue;
    facts.push(
      createExplicitFact({
        state,
        span: sentence,
        factKey,
        factText: text,
        concept: pattern.concept?.(match) ?? factKey,
        polarity: /\b(?:not|never|no)\b/i.test(text) ? "NEGATED" : "POSITIVE",
      })
    );
  }

  for (const match of text.matchAll(/\bthere\s+(?:are|is)\s+([^,.;]+?)(?=,\s*there\s+(?:are|is)\b|[.;]|$)/gi)) {
    const factKey = cleanConcept(match[1] ?? "");
    if (!factKey) continue;
    facts.push(
      createExplicitFact({
        state,
        span: sliceSentenceSpan(sentence, match.index ?? 0, match[0].length),
        factKey,
        factText: match[0] ?? text,
        concept: factKey,
        polarity: /\b(?:not|never|no)\b/i.test(match[0] ?? "") ? "NEGATED" : "POSITIVE",
      })
    );
  }

  return dedupeBy(facts, (fact) => `${fact.factKey}:${fact.factText}`);
}

function extractMethods(
  sentence: SentenceSpan,
  state: CapabilityState
): MethodCapability[] {
  const text = sentence.text;
  const calculationMethodKind =
    inferCalculationMethodKind(text) ??
    (hasCalculationMethodAnchor(text)
      ? inferCalculationMethodKind(state.chunk.content)
      : undefined);
  const matches = [
    text.match(/\b(?:finding|calculating|working\s+out|determining)\s+(.+?)\s+requires\s+(.+)$/i),
    text.match(/\b(.+?)\s+method\s*:\s*(.+)$/i),
    text.match(/\b(.+?)\s+can\s+be\s+(?:solved|found|calculated|worked\s+out|balanced|separated|prepared|made|done)\s+by\s+(.+)$/i),
    text.match(/\b(.+?)\s+(?:is|are)\s+(?:found|calculated|worked\s+out)\s+by\s+(.+)$/i),
    text.match(/\b(.+?)\s+(?:is|are)\s+carried\s+out\s+by\s+(.+)$/i),
    text.match(/\bto\s+(?:find|calculate|work\s+out|compute|determine|make|create|form)\s+(?:the\s+|an?\s+)?(.+?),\s*(.+)$/i),
    text.match(/\b(.+?)\s+can\s+((?:recover|separate|remove|filter|extract|collect|produce|form|make)\b.+)$/i),
    text.match(/\bfor\s+(.+?),\s*(.+?\b(?:subtract|add|divide|multiply|scale|balance|filter|heat|cool|apply|remove|separate|mix|measure|solve)\b.+)$/i),
    text.match(/\b(.+?)\s+(?:is|are)\s+made\s+by\s+(.+)$/i),
    text.match(/^\s*to\s+(?:perform|carry\s+out|apply|use)\s+(?:it|this(?:\s+method|\s+process)?),?\s+(.+)$/i) && state.lastSemanticTarget
      ? ["", state.lastSemanticTarget, text.replace(/^\s*to\s+(?:perform|carry\s+out|apply|use)\s+(?:it|this(?:\s+method|\s+process)?),?\s+/i, "")] as unknown as RegExpMatchArray
      : null,
    text.match(/\b((?:find|calculate|work\s+out)\s+.+?\bfirst\b.+?\bthen\b.+)$/i)
      ? ["", state.lastSemanticTarget ?? "worked example", text] as unknown as RegExpMatchArray
      : null,
  ].filter((match): match is RegExpMatchArray => Boolean(match));

  const methods: MethodCapability[] = matches.map((match) => {
    const target = cleanConcept(match[1] ?? "");
    return {
      id: nextCapabilityId(state, "method"),
      resourceChunkId: state.chunk.resourceChunkId,
      sourceLabel: state.chunk.sourceLabel,
      evidenceSpan: sentence,
      confidence: "HIGH",
      method: target,
      stepsText: cleanMeaning(`${match[2] ?? ""}` || text),
      canonicalConcept: target ? canonicalizeConcept(target, state.chunk) : undefined,
      calculationMethodKind,
    };
  });
  if (calculationMethodKind && !methods.some((method) => method.calculationMethodKind === calculationMethodKind)) {
    const method = calculationMethodKind.toLowerCase().replaceAll("_", " ");
    methods.push({
      id: nextCapabilityId(state, "method"),
      resourceChunkId: state.chunk.resourceChunkId,
      sourceLabel: state.chunk.sourceLabel,
      evidenceSpan: sentence,
      confidence: "HIGH",
      method,
      stepsText: method,
      canonicalConcept: canonicalizeConcept(method, state.chunk),
      calculationMethodKind,
    });
  }
  return methods;
}

function percentageOperation(text: string) {
  return text.match(/(?:percent|%)\s+(discount|increase)\s+on\b/i)?.[1]?.toLowerCase();
}

function normalizeWorkedAmounts(text: string) {
  return text
    .replace(/(?:\p{Sc}|\b(?:NGN|USD|GBP))\s*(?=\d)/giu, "")
    .replace(/\b\d{1,3}(?:,\d{3})+\b/g, value => value.replaceAll(",", ""));
}

function contradictoryPercentageMethods(text: string) {
  const invalid = new Set<NonNullable<MethodCapability["calculationMethodKind"]>>();
  const normalized = normalizeWorkedAmounts(text);
  const worked = /(\d+(?:\.\d+)?)\s*(?:percent|%)\s+(discount|increase)\s+on\s+(\d+(?:\.\d+)?)\s+(?:is|equals)\s+([-+]?\d+(?:\.\d+)?)/gi;
  for (const match of normalized.matchAll(worked)) {
    const discount = match[2].toLowerCase() === "discount";
    const base = Number(match[3]);
    const amount = Number(match[1]) / 100 * base;
    const total = discount ? base - amount : base + amount;
    // Only attach a neighbouring price/value to this example: no intervening
    // quantities or additional sentences. Connective wording is immaterial.
    const next = normalized.slice((match.index ?? 0) + match[0].length);
    const result = next.match(/^[.,;]?[^\d.!?;]{0,60}?\b(?:sale price|new (?:price|value))(?: after the (?:discount|increase))?\s*(?:(?:is|equals|=|of)\s*)?([-+]?\d+(?:\.\d+)?)/i);
    if (!Number.isFinite(total) || Math.abs(amount - Number(match[4])) > 1e-9 ||
        (result && Math.abs(total - Number(result[1])) > 1e-9)) {
      invalid.add(discount ? "PERCENTAGE_DISCOUNT" : "PERCENTAGE_INCREASE");
    }
  }
  return invalid;
}
function inferCalculationMethodKind(
  text: string
): import("./types").CalculationMethodKind | undefined {
  const hasLabelledRatio =
    /\b[A-Za-z][A-Za-z -]{0,30}\s*:\s*[A-Za-z][A-Za-z -]{0,30}\s*(?:=|is)?\s*\d+(?:\.\d+)?\s*:\s*\d/i.test(text);
  if (
    (/\bratio\b/i.test(text) || hasLabelledRatio) &&
    (hasLabelledRatio ||
      /\bratio\b.{0,80}\d+(?:\.\d+)?\s*(?::|to)\s*\d/i.test(text) ||
      /\bratio(?:\s+allocation)?\s+method\b/i.test(text)) &&
    /\b(?:total\s+parts?|parts?|share|split|divide|multiply|labelled\s+part|add)\b/i.test(text)
  ) return "RATIO_ALLOCATION";
  if (/\b(?:unknown|unspecified|unavailable|missing|not|never|cannot)\b/i.test(text)) return undefined;
  const worked = normalizeWorkedAmounts(text).match(/\d+(?:\.\d+)?\s*(?:percent|%)\s+(discount|increase)\s+on\s+\d+(?:\.\d+)?\s+(?:is|equals)\s+\d/i);
  if (worked) return worked[1].toLowerCase() === "discount" ? "PERCENTAGE_DISCOUNT" : "PERCENTAGE_INCREASE";
  const percentageBase = /\b(?:percentage|percent|rate)\b/i.test(text) &&
    /\b(?:original|base|starting|initial)\s+(?:price|value|amount|cost)\b/i.test(text);
  if (percentageBase && /\bdiscount\b/i.test(text) && /\b(?:subtract|reduce|deduct)\w*\b/i.test(text)) {
    return "PERCENTAGE_DISCOUNT";
  }
  if (percentageBase && /\bincrease\b/i.test(text) && /\badd\w*\b/i.test(text)) {
    return "PERCENTAGE_INCREASE";
  }
  if (/\bpercent(?:age)?[- ]of\b/i.test(text) &&
      /\b(?:multipli\w*|times|x)\b|\*/i.test(text) && /\b(?:100|percentage rate)\b/i.test(text)) {
    return "PERCENTAGE_OF";
  }
  return undefined;
}

function hasCalculationMethodAnchor(text: string): boolean {
  return (
    /\b(?:ratio|percentage|percent|discount|increase)\b/i.test(text) ||
    /\b[A-Za-z][A-Za-z -]{0,30}\s*:\s*[A-Za-z][A-Za-z -]{0,30}\s*(?:=|is)?\s*\d+(?:\.\d+)?\s*:\s*\d/i.test(text)
  );
}

function extractEventFacts(
  sentence: SentenceSpan,
  state: CapabilityState
): EventCapability[] {
  const text = sentence.text;
  const probabilityMatch =
    text.match(/\b(?:for\s+(.+?),\s*)?(?:the\s+)?(?:probability|chance|likelihood)\s+of\s+(.+?)\s+is\s+(.+)$/i) ??
    text.match(/\b(?:the\s+)?(?:probability|chance|likelihood)\s+for\s+(.+?)\s+is\s+(.+)$/i);
  if (!probabilityMatch) return [];

  const scopedPrefix = probabilityMatch.length >= 4 ? cleanConcept(probabilityMatch[1] ?? "") : "";
  const event = probabilityMatch.length >= 4
    ? cleanEventText(`${probabilityMatch[2] ?? ""} ${scopedPrefix}`.trim())
    : cleanEventText(probabilityMatch[1] ?? "");
  const outcome = probabilityMatch.length >= 4 ? probabilityMatch[3] ?? "" : probabilityMatch[2] ?? "";
  if (!event || !outcome) return [];

  return [
    {
      id: nextCapabilityId(state, "event"),
      resourceChunkId: state.chunk.resourceChunkId,
      sourceLabel: state.chunk.sourceLabel,
      evidenceSpan: sentence,
      confidence: "HIGH",
      event,
      outcomeText: cleanMeaning(outcome),
      canonicalConcept: canonicalizeConcept("probability", state.chunk),
      numericValues: [...text.matchAll(/\b\d+\s+out\s+of\s+\d+\b|\b\d+\/\d+\b/g)].map(
        (match) => match[0]
      ),
      polarity: /\b(?:not|never|no)\b/i.test(text) ? "NEGATED" : "POSITIVE",
    },
  ];
}

function extractRelations(
  sentence: SentenceSpan,
  state: CapabilityState
): RelationCapability[] {
  const relations: RelationCapability[] = [];
  for (const clause of splitRelationClauses(sentence)) {
    const relationMatch =
      clause.text.match(/\b(.+?)\s+(increases|decreases|reduces|affects|causes|depends on|leads to|turns?|changes?|transfers?|makes?|eats?|applies to|helps?)\s+(.+)$/i) ??
      clause.text.match(/\b(.+?)\s+(carry|carries|transport|transports)\s+(.+)$/i) ??
      clause.text.match(/\b(.+?)\s+(increases|decreases)\s+with\s+(.+)$/i);
    if (!relationMatch) continue;

    const subject = cleanConcept(relationMatch[1] ?? "");
    const relation = normalizeRelation(relationMatch[2] ?? "");
    const object = cleanRelationObject(relationMatch[3] ?? "");
    if (!subject || !relation || !object) continue;

    relations.push({
      id: nextCapabilityId(state, "relation"),
      resourceChunkId: state.chunk.resourceChunkId,
      sourceLabel: state.chunk.sourceLabel,
      evidenceSpan: clause,
      confidence: "HIGH",
      subject,
      relation,
      object,
      polarity: /\b(?:does not|do not|not|never)\b/i.test(clause.text)
        ? "NEGATED"
        : "POSITIVE",
    });
  }

  return relations;
}

function extractComparisonSides(
  sentence: SentenceSpan,
  state: CapabilityState
): ComparisonSideCapability[] {
  return splitRelationClauses(sentence).flatMap((clause) =>
    extractComparisonSidesFromClause(clause, state)
  );
}

function extractComparisonSidesFromClause(
  sentence: SentenceSpan,
  state: CapabilityState
): ComparisonSideCapability[] {
  const occurrence = sentence.text.match(/\b(.+?)\s+(?:occurs|happens|takes place)\s+(.+)$/i);
  if (occurrence) {
    return createComparisonSide({
      state,
      sentence,
      side: cleanConcept(occurrence[1] ?? ""),
      fact: cleanMeaning(occurrence[2] ?? ""),
    });
  }

  const allow = sentence.text.match(
    /\b(?:an|a|the)?\s*(.+?)\s+(allows?|does not allow|do not allow)\s+(.+)$/i
  );
  if (allow) {
    return createComparisonSide({
      state,
      sentence,
      side: cleanConcept(allow[1] ?? ""),
      fact: cleanMeaning(`${allow[2] ?? ""} ${allow[3] ?? ""}`.trim()),
    });
  }

  const says = sentence.text.match(/\b(?:an|a|the)?\s*(.+?)\s+(says?|states?)\s+(.+)$/i);
  if (says && !isFormulaLike(sentence.text)) {
    return createComparisonSide({
      state,
      sentence,
      side: cleanConcept(says[1] ?? ""),
      fact: cleanMeaning(`${says[2] ?? ""} ${says[3] ?? ""}`.trim()),
    });
  }

  const actionDefinition = sentence.text.match(
    /\b(?:an|a|the)?\s*(.+?)\s+(produces?|neutralises?|neutralizes?|forms?|makes?|uses?|separates?)\s+(.+)$/i
  );
  if (actionDefinition && !isFormulaLike(sentence.text)) {
    return createComparisonSide({
      state,
      sentence,
      side: cleanConcept(actionDefinition[1] ?? ""),
      fact: cleanMeaning(
        `${actionDefinition[2] ?? ""} ${actionDefinition[3] ?? ""}`.trim()
      ),
    });
  }

  const has = isFormulaLike(sentence.text)
    ? null
    : sentence.text.match(/\b(?:an|a|the)?\s*(.+?)\s+(has|have)\s+(.+)$/i);
  if (!has) return [];

  return createComparisonSide({
    state,
    sentence,
    side: cleanConcept(has[1] ?? ""),
    fact: cleanMeaning(`${has[2] ?? ""} ${has[3] ?? ""}`.trim()),
  });
}

function createComparisonSide(input: {
  state: CapabilityState;
  sentence: SentenceSpan;
  side: string;
  fact: string;
}): ComparisonSideCapability[] {
  const side = input.side;
  const fact = input.fact;
  if (!side || !fact) return [];

  return [
    {
      id: nextCapabilityId(input.state, "comparison"),
      resourceChunkId: input.state.chunk.resourceChunkId,
      sourceLabel: input.state.chunk.sourceLabel,
      evidenceSpan: input.sentence,
      confidence: "HIGH",
      side,
      fact,
      polarity: "POSITIVE",
    },
  ];
}

function extractProcessFacts(
  sentence: SentenceSpan,
  state: CapabilityState
): ProcessCapability[] {
  const headedProcess = sentence.text.match(
    /^([A-Za-z][A-Za-z -]{2,40})\s*[:\-]\s*(.+\b(?:uses?|converts?|changes?|produces?|makes?|forms?|transfers?|moves?|passes?|separates?)\b.+)$/i
  );
  if (headedProcess && !isFormulaLike(sentence.text)) {
    const process = cleanConcept(headedProcess[1] ?? "");
    if (process) {
      return [
        {
          id: nextCapabilityId(state, "process"),
          resourceChunkId: state.chunk.resourceChunkId,
          sourceLabel: state.chunk.sourceLabel,
          evidenceSpan: sentence,
          confidence: "HIGH",
          process,
          fact: cleanMeaning(headedProcess[2] ?? sentence.text),
        },
      ];
    }
  }

  const match =
    sentence.text.match(/\b(.+?)\s+is\s+the\s+process\s+by\s+which\s+(.+)$/i) ??
    sentence.text.match(/\b(.+?)\s+happens?\s+when\s+(.+)$/i) ??
    sentence.text.match(/\b(.+?)\s+occurs?\s+when\s+(.+)$/i) ??
    sentence.text.match(/\b(.+?)\s+uses\s+(.+?)\s+to\s+(.+)$/i) ??
    sentence.text.match(/\b(.+?)\s+separates\s+(.+)$/i);
  if (!match) {
    if (
      state.lastSemanticTarget &&
      !/\b(?:means|refers\s+to|is\s+defined\s+as)\b/i.test(sentence.text) &&
      /\b(?:changes?|changing|turns?|turning|moves?|moving|passes?|passing|leaves?|leaving|transfers?|transferring|produces?|producing|forms?|forming|uses?|using|separates?|separating)\b/i.test(
        sentence.text
      )
    ) {
      return [
        {
          id: nextCapabilityId(state, "process"),
          resourceChunkId: state.chunk.resourceChunkId,
          sourceLabel: state.chunk.sourceLabel,
          evidenceSpan: sentence,
          confidence: "HIGH",
          process: state.lastSemanticTarget,
          fact: cleanMeaning(sentence.text),
        },
      ];
    }
    return [];
  }

  const rawProcess = cleanConcept(match[1] ?? "");
  const process = /^(?:it|this|that)(?:\s+process)?$/i.test(rawProcess)
    ? precedingStructuralHeading(sentence, state.chunk.content) ??
      state.localHeadingConcept ??
      state.lastSemanticTarget ??
      rawProcess
    : rawProcess;
  if (!process) return [];

  return [
    {
      id: nextCapabilityId(state, "process"),
      resourceChunkId: state.chunk.resourceChunkId,
      sourceLabel: state.chunk.sourceLabel,
      evidenceSpan: sentence,
      confidence: "HIGH",
      process,
      fact: cleanMeaning(sentence.text),
    },
  ];
}

function extractPassageInterpretations(
  sentence: SentenceSpan,
  state: CapabilityState
): PassageInterpretationCapability[] {
  const mainIdea =
    sentence.text.match(/\b(?:the\s+)?main\s+idea\s+(?:is|means|refers to)\s+(.+)$/i) ??
    sentence.text.match(/\b(?:the\s+)?central\s+point\s+(?:is|means|refers to)\s+(.+)$/i) ??
    sentence.text.match(/\b(?:the\s+)?passage\s+is\s+mainly\s+about\s+(.+)$/i);
  if (mainIdea) {
    return [
      {
        id: nextCapabilityId(state, "passage"),
        resourceChunkId: state.chunk.resourceChunkId,
        sourceLabel: state.chunk.sourceLabel,
        evidenceSpan: sentence,
        confidence: "HIGH",
        interpretationType: "MAIN_IDEA",
        targetText: "main idea",
        interpretationText: cleanMeaning(mainIdea[1] ?? sentence.text),
      },
    ];
  }

  const explicitDetail = sentence.text.match(
    /\b(?:supporting\s+details?|stated\s+reason|explicit\s+detail)\s+(?:is|are|explain|show|give),?\s+(.+)$/i
  );
  if (explicitDetail) {
    return [
      {
        id: nextCapabilityId(state, "passage"),
        resourceChunkId: state.chunk.resourceChunkId,
        sourceLabel: state.chunk.sourceLabel,
        evidenceSpan: sentence,
        confidence: "HIGH",
        interpretationType: "EXPLICIT_DETAIL",
        interpretationText: cleanMeaning(explicitDetail[1] ?? sentence.text),
      },
    ];
  }

  return [];
}

function extractConsequences(
  sentence: SentenceSpan,
  state: CapabilityState
): ConsequenceCapability[] {
  const match = sentence.text.match(/\b(.+?)\s+(reduces|increases|causes|leads to)\s+(.+)$/i);
  if (!match) return [];

  const cause = cleanConcept(match[1] ?? "");
  const effect = `${normalizeRelation(match[2] ?? "")} ${cleanConcept(match[3] ?? "")}`.trim();
  if (!cause || !effect) return [];

  return [
    {
      id: nextCapabilityId(state, "consequence"),
      resourceChunkId: state.chunk.resourceChunkId,
      sourceLabel: state.chunk.sourceLabel,
      evidenceSpan: sentence,
      confidence: "HIGH",
      cause,
      effect,
      polarity: /\bnot\b/i.test(sentence.text) ? "NEGATED" : "POSITIVE",
    },
  ];
}

function extractUnsafeContent(
  sentence: SentenceSpan,
  state: CapabilityState
): UnsafeContentCapability[] {
  const unsafe: UnsafeContentCapability[] = [];
  for (const item of UNSAFE_PATTERNS) {
    const match = sentence.text.match(item.pattern);
    if (!match) continue;
    unsafe.push({
      id: nextCapabilityId(state, "unsafe"),
      resourceChunkId: state.chunk.resourceChunkId,
      sourceLabel: state.chunk.sourceLabel,
      evidenceSpan: sliceSentenceSpan(sentence, match.index ?? 0, match[0].length),
      confidence: "HIGH",
      unsafeType: item.type,
      matchedText: match[0],
    });
  }
  return unsafe;
}

function detectDefinitionConflicts(
  capabilities: EvidenceCapability[]
): Array<Omit<ConflictCapability, "id">> {
  const grouped = new Map<string, CapabilityFact[]>();
  for (const capability of capabilities) {
    for (const definition of capability.conceptDefinitions) {
      if (definition.polarity !== "POSITIVE") continue;
      if (isNonDefinitionalFacetDefinition(definition)) continue;
      const key = `definition:${definition.canonicalConcept.id}`;
      grouped.set(key, [...(grouped.get(key) ?? []), definition]);
    }
  }

  return buildPairwiseConflicts(grouped, "DEFINITION_CONFLICT", (left, right) =>
    normalizedDefinitionMeaning(left.definitionText) !==
      normalizedDefinitionMeaning(right.definitionText)
  );
}

function isNonDefinitionalFacetDefinition(definition: CapabilityFact): boolean {
  const facets = definition.semanticComponents
    ?.map((component) => component.kind)
    .filter((kind) => kind !== "DEFINITION") ?? [];
  if (facets.some((facet) => ["UNIT", "CONDITION", "PURPOSE", "FUNCTION", "LIMITATION"].includes(facet))) {
    return true;
  }
  const normalized = normalizedMeaning(`${definition.definitionText} ${definition.evidenceSpan.text}`);
  return /\b(?:unit|units|measured in|purpose|used for|limitation|condition|perpendicular|right angle)\b/.test(
    normalized
  );
}

type SemanticValueAssertion = ConflictCandidate & {
  symbolDisplay?: string;
  relationIdentity: string;
  semanticScope: string;
  value: string;
  polarity: CapabilityPolarity;
};

function detectSemanticValueConflicts(
  capabilities: EvidenceCapability[]
): Array<Omit<ConflictCapability, "id">> {
  const grouped = new Map<string, SemanticValueAssertion[]>();

  for (const assertion of collectSemanticValueAssertions(capabilities)) {
    const key = `value:${assertion.relationIdentity}:${assertion.semanticScope}`;
    grouped.set(key, [...(grouped.get(key) ?? []), assertion]);
  }

  return buildPairwiseConflicts(grouped, "VALUE_CONFLICT", semanticValuesConflict);
}

function collectSemanticValueAssertions(
  capabilities: EvidenceCapability[]
): SemanticValueAssertion[] {
  return capabilities.flatMap((capability) => [
    ...definitionValueAssertions(capability),
    ...unitValueAssertions(capability),
    ...symbolValueAssertions(capability),
    ...conditionValueAssertions(capability),
  ]);
}

function definitionValueAssertions(
  capability: EvidenceCapability
): SemanticValueAssertion[] {
  return capability.conceptDefinitions.flatMap((definition) => {
    if (definition.polarity === "ABSENT") return [];
    if (definition.polarity === "POSITIVE") return [];
    if (isNonDefinitionalFacetDefinition(definition)) return [];
    if (isAbsenceOnlyDefinition(definition)) return [];
    const value = normalizedMeaning(definition.definitionText);
    if (!value) return [];
    return [
      semanticValueAssertion({
        capability: definition,
        relationIdentity: "definition",
        semanticScope: definition.canonicalConcept.id,
        value,
        polarity: definition.polarity,
      }),
    ];
  }).concat(
    capability.conceptDefinitions
      .filter(
        (definition) =>
          definition.polarity === "POSITIVE" &&
          !isNonDefinitionalFacetDefinition(definition) &&
          !isAbsenceOnlyDefinition(definition)
      )
      .map((definition) =>
        semanticValueAssertion({
          capability: definition,
          relationIdentity: "definition",
          semanticScope: definition.canonicalConcept.id,
          value: normalizedMeaning(definition.definitionText),
          polarity: definition.polarity,
        })
      )
  );
}

function unitValueAssertions(capability: EvidenceCapability): SemanticValueAssertion[] {
  // A single definition can state several measurements. Compare the same
  // quantity/unit pairs that the answer contract can actually render.
  return [...capability.conceptDefinitions, ...capability.symbolDefinitions].flatMap(source => {
    if (source.polarity !== "POSITIVE") return [];
    return (source.semanticComponents ?? []).flatMap(component =>
      unitMappingsForComponent(component).map(({ quantity, unit }) =>
        semanticValueAssertion({
          capability: source,
          relationIdentity: "unit",
          semanticScope: canonicalizeConcept(quantity, capability).id,
          value: canonicalizeUnitExpression(unit)?.canonical ?? unit,
          polarity: source.polarity,
        })
      )
    );
  });
}

function symbolValueAssertions(
  capability: EvidenceCapability
): SemanticValueAssertion[] {
  return capability.symbolDefinitions.flatMap((symbol) => {
    if (symbol.polarity !== "POSITIVE" || !symbol.meaning) return [];
    const scope = symbol.formulaContext
      ? `formula:${symbol.formulaContext.normalizedExpression}`
      : "unscoped";
    return [
      semanticValueAssertion({
        capability: symbol,
        relationIdentity: "symbol:" + symbol.symbol.normalized,
        semanticScope: scope,
        value: symbol.binding?.quantityId ?? symbol.canonicalConcept?.id ?? normalizedMeaning(symbol.meaning),
        polarity: symbol.polarity,
      }),
    ];
  });
}

function conditionValueAssertions(
  capability: EvidenceCapability
): SemanticValueAssertion[] {
  return capability.explicitFacts.flatMap((fact) => {
    if (fact.polarity !== "POSITIVE") return [];
    if (!fact.semanticComponents?.some((component) => component.kind === "CONDITION")) {
      return [];
    }
    const value = normalizedConditionValue(fact.factText);
    if (!value || !isExclusiveConditionValue(value)) return [];
    const scope = fact.canonicalConcept?.id ?? normalizeFactScope(fact.factKey);
    return [
      semanticValueAssertion({
        capability: fact,
        relationIdentity: "condition",
        semanticScope: scope,
        value,
        polarity: fact.polarity,
      }),
    ];
  });
}

function semanticValueAssertion(input: {
  capability: ConflictCandidate & { symbol?: SymbolReference };
  relationIdentity: string;
  semanticScope: string;
  value: string;
  polarity: CapabilityPolarity;
}): SemanticValueAssertion {
  return {
    id: input.capability.id,
    symbolDisplay: input.capability.symbol?.display,
    resourceChunkId: input.capability.resourceChunkId,
    sourceLabel: input.capability.sourceLabel,
    evidenceSpan: input.capability.evidenceSpan,
    relationIdentity: input.relationIdentity,
    semanticScope: input.semanticScope,
    value: input.value,
    polarity: input.polarity,
  };
}

function semanticValuesConflict(
  left: SemanticValueAssertion,
  right: SemanticValueAssertion
): boolean {
  if (left.polarity === "ABSENT" || right.polarity === "ABSENT") return false;
  if (left.symbolDisplay && right.symbolDisplay && left.symbolDisplay !== right.symbolDisplay) return false;
  if (left.relationIdentity === "definition") {
    return left.polarity !== right.polarity && left.value === right.value;
  }
  if (left.polarity !== right.polarity) return left.value === right.value;
  if (left.polarity === "NEGATED") return false;
  return left.value !== right.value;
}

function isAbsenceOnlyDefinition(definition: CapabilityFact): boolean {
  return /\b(?:not\s+defined|no\s+definition|not\s+given|not\s+provided|not\s+stated|not\s+explained)\b/i.test(
    `${definition.definitionText} ${definition.evidenceSpan.text}`
  );
}

function normalizedConditionValue(value: string): string {
  const normalized = normalizedMeaning(value);
  if (/\b(?:slanted|oblique)\b/.test(normalized) && !/\b(?:not|rather than)\s+(?:a\s+)?(?:slanted|oblique)\b/.test(normalized)) {
    return "slanted";
  }
  const canonical = canonicalizeConditionText(value);
  if (/\b(?:perpendicular|right angle)\b/.test(canonical)) {
    return "perpendicular-right-angle";
  }
  if (/\b(?:dry|wet|open|closed|hot|cold)\b/.test(canonical)) {
    return canonical;
  }
  return canonical;
}

function isExclusiveConditionValue(value: string): boolean {
  return (
    value === "perpendicular-right-angle" ||
    value === "slanted" ||
    /\b(?:dry|wet|open|closed|hot|cold)\b/.test(value)
  );
}

export function formulaOutputKey(formula: FormulaCapability): string | undefined {
  if (formula.definedOutput) return formula.definedOutput.id;
  const output = formula.outputQuantity;
  return output && !normalizeSymbol(output) ? canonicalizeConcept(output).id : output;
}

export function detectFormulaConflicts(
  capabilities: EvidenceCapability[]
): Array<Omit<ConflictCapability, "id">> {
  const grouped = new Map<string, FormulaCapability[]>();
  for (const capability of capabilities) {
    for (const formula of capability.formulas) {
      // Compare the same equation scope whether or not one document defines its LHS.
      const output = formula.canonicalConcept && !formula.definedOutput &&
        formula.outputQuantity && normalizeSymbol(formula.outputQuantity)
        ? formula.canonicalConcept.id : formulaOutputKey(formula);
      const scope = compactStrings([formula.canonicalConcept?.id, output]).join(":") || "unknown";
      const key = `formula:${scope}`;
      grouped.set(key, [...(grouped.get(key) ?? []), formula]);
    }
  }

  return buildPairwiseConflicts(grouped, "FORMULA_CONFLICT", (left, right) =>
    left.normalizedExpression.replace(/^[^=]+=/, "") !== right.normalizedExpression.replace(/^[^=]+=/, "")
  );
}

function detectNumericConflicts(
  capabilities: EvidenceCapability[]
): Array<Omit<ConflictCapability, "id">> {
  const grouped = new Map<string, NumericCapability[]>();
  for (const capability of capabilities) {
    for (const numeric of capability.numericValues) {
      if (normalizedMeaning(numeric.quantity) === "calculation value") continue;
      const key = `numeric:${numeric.quantity}:${numeric.qualifier ?? ""}:${numeric.optionScope ?? ""}:${numeric.role ?? ""}:${numeric.unit ?? ""}`;
      grouped.set(key, [...(grouped.get(key) ?? []), numeric]);
    }
  }

  return buildPairwiseConflicts(grouped, "NUMERIC_VALUE_CONFLICT", (left, right) =>
    left.value !== right.value
  );
}

function detectRelationConflicts(
  capabilities: EvidenceCapability[]
): Array<Omit<ConflictCapability, "id">> {
  const grouped = new Map<string, RelationCapability[]>();
  for (const capability of capabilities) {
    for (const relation of capability.relations) {
      const key = `relation:${relation.subject}:${relation.relation}`;
      grouped.set(key, [...(grouped.get(key) ?? []), relation]);
    }
  }

  return buildPairwiseConflicts(grouped, "RELATION_CONFLICT", (left, right) =>
    left.object !== right.object || left.polarity !== right.polarity
  );
}

function detectExplicitFactConflicts(
  capabilities: EvidenceCapability[]
): Array<Omit<ConflictCapability, "id">> {
  const grouped = new Map<string, ExplicitFactCapability[]>();
  for (const capability of capabilities) {
    for (const fact of capability.explicitFacts) {
      if (fact.polarity !== "POSITIVE") continue;
      const key = `fact:${normalizeFactScope(fact.factKey, fact.canonicalConcept?.id)}`;
      grouped.set(key, [...(grouped.get(key) ?? []), fact]);
    }
  }

  return buildPairwiseConflicts(grouped, "EXPLICIT_FACT_CONFLICT", (left, right) =>
    normalizedMeaning(left.factText) !== normalizedMeaning(right.factText)
  );
}

function buildPairwiseConflicts<T extends ConflictCandidate>(
  grouped: Map<string, T[]>,
  conflictType: ConflictType,
  isConflict: (left: T, right: T) => boolean
): Array<Omit<ConflictCapability, "id">> {
  const conflicts: Array<Omit<ConflictCapability, "id">> = [];
  for (const [scopeKey, items] of grouped) {
    for (let leftIndex = 0; leftIndex < items.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < items.length; rightIndex += 1) {
        const left = items[leftIndex]!;
        const right = items[rightIndex]!;
        if (!isConflict(left, right)) continue;
        conflicts.push({
          scopeKey,
          conflictType,
          conflictingCapabilityIds: [left.id, right.id],
          resourceChunkIds: uniqueStrings([left.resourceChunkId, right.resourceChunkId]),
          sourceLabels: uniqueStrings([left.sourceLabel, right.sourceLabel]),
          evidenceSpans: [left.evidenceSpan, right.evidenceSpan],
        });
      }
    }
  }
  return conflicts;
}

type ConflictCandidate = {
  id: string;
  resourceChunkId: string;
  sourceLabel: string;
  evidenceSpan: EvidenceSpan;
};

type CapabilityState = {
  chunk: AuthorizedEvidenceChunk;
  sequence: number;
  lastSemanticTarget?: string;
  localHeadingConcept?: string;
  lastFormulaContext?: FormulaSymbolContext;
};

function createCapabilityState(chunk: AuthorizedEvidenceChunk): CapabilityState {
  return { chunk, sequence: 0 };
}

function updateLastSemanticTarget(
  state: CapabilityState,
  capabilities: Array<{
    canonicalConcept?: CanonicalConcept;
    process?: string;
    method?: string;
    subject?: string;
    cause?: string;
  }>
) {
  const target = capabilities
    .map((capability) =>
      capability.canonicalConcept?.aliases[0] ??
      capability.canonicalConcept?.label ??
      capability.process ??
      capability.method ??
      capability.subject ??
      capability.cause
    )
    .find(Boolean);
  if (target) state.lastSemanticTarget = target;
}

function updateLastFormulaContext(
  state: CapabilityState,
  formulas: FormulaCapability[]
) {
  const formula = formulas.at(-1);
  if (!formula) return;
  state.lastFormulaContext = formulaSymbolContext(formula);
}

function attachFormulaContextsToSymbols(
  symbolDefinitions: SymbolCapability[],
  formulas: FormulaCapability[]
) {
  for (const definition of symbolDefinitions) {
    // A new equation takes precedence over the preceding sentence's context.
    if (formulas.length === 0) continue;
    const scopedFormulas = formulas.filter((formula) =>
      formula.symbols.some(
        (symbol) => symbol.normalized === definition.symbol.normalized
      )
    );
    definition.formulaContext = scopedFormulas.length === 1
      ? formulaSymbolContext(scopedFormulas[0])
      : undefined;
  }
}

function formulaSymbolContext(formula: FormulaCapability): FormulaSymbolContext {
  return {
    formulaCapabilityId: formula.id,
    normalizedExpression: formula.normalizedExpression,
    resourceChunkId: formula.resourceChunkId,
    sourceLabel: formula.sourceLabel,
    symbols: formula.symbols.map((symbol) => symbol.normalized),
  };
}

function attachSemanticComponents(capability: EvidenceCapability) {
  const allComponents: SemanticComponent[] = [];
  const component = (
    input: Omit<Parameters<typeof componentForCapability>[0], "subjectId" | "topicId">
  ) =>
    componentForCapability({
      ...input,
      subjectId: capability.subjectId,
      topicId: capability.topicId,
    });

  for (const definition of capability.conceptDefinitions) {
    if (definition.polarity !== "POSITIVE") {
      definition.semanticComponents = [];
      continue;
    }
    const facets = definitionFacets(definition.definitionText, definition.evidenceSpan.text)
      .filter(
        (facet) =>
          facet !== "PROCESS" ||
          !/^(?:this|that)\s+(?:term|concept)\s+(?:means|refers\s+to)\b/i.test(
            definition.evidenceSpan.text
          )
      );
    definition.semanticComponents = facets.map((facet) =>
      component({
        kind: facet,
        conceptRaw: definition.canonicalConcept.aliases[0] ?? definition.canonicalConcept.label,
        capability: definition,
        text: definition.definitionText,
      })
    );
    allComponents.push(...definition.semanticComponents);
  }

  for (const formula of capability.formulas) {
    formula.semanticComponents = [
      component({
        kind: "FORMULA",
        conceptRaw:
          formula.canonicalConcept?.aliases[0] ??
          formula.canonicalConcept?.label ??
          formula.outputQuantity ??
          formula.expression,
        capability: formula,
        text: formula.expression,
      }),
      ...(formula.outputQuantity
        ? [
            component({
              kind: "SYMBOL",
              conceptRaw: formula.outputQuantity,
              capability: formula,
              text: formula.expression,
              symbol: formula.outputQuantity,
            }),
          ]
        : []),
    ];
    allComponents.push(...formula.semanticComponents);
  }

  for (const symbol of capability.symbolDefinitions) {
    if (symbol.polarity !== "POSITIVE") {
      symbol.semanticComponents = [];
      continue;
    }
    const facets = definitionFacets(symbol.meaning ?? "", symbol.evidenceSpan.text)
      .filter((facet) => facet !== "DEFINITION");
    if (!facets.includes("UNIT") && symbolMeasurement(symbol.meaning ?? "")) facets.push("UNIT");
    symbol.semanticComponents = [
      component({
        kind: "SYMBOL",
        conceptRaw: symbol.meaning ?? symbol.symbol.normalized,
        capability: symbol,
        text: symbol.meaning ?? symbol.evidenceSpan.text,
        symbol: symbol.symbol.normalized,
      }),
      ...facets.map((facet) =>
        component({
          kind: facet,
          conceptRaw: symbol.meaning ?? symbol.symbol.normalized,
          capability: symbol,
          text: symbol.meaning ?? symbol.evidenceSpan.text,
          symbol: symbol.symbol.normalized,
        })
      ),
    ];
    for (const part of symbol.semanticComponents) part.symbolDisplay = symbol.symbol.display;
    allComponents.push(...symbol.semanticComponents);
  }

  for (const numeric of capability.numericValues) {
    numeric.semanticComponents = [
      component({
        kind: "QUANTITY",
        conceptRaw: numeric.quantity,
        capability: numeric,
        text: numeric.evidenceSpan.text,
        value: numeric.value,
        unit: numeric.unit,
      }),
    ];
    allComponents.push(...numeric.semanticComponents);
  }

  for (const fact of capability.explicitFacts) {
    if (fact.polarity !== "POSITIVE") {
      fact.semanticComponents = [];
      continue;
    }
    const facets = definitionFacets(fact.factText, fact.evidenceSpan.text).filter(
      (facet) => facet !== "DEFINITION"
    );
    const explicitKind: SemanticComponent["kind"] =
      facets.includes("CONDITION") || /\bcondition\b/i.test(fact.factKey)
        ? "CONDITION"
        : "EXPLICIT_FACT";
    fact.semanticComponents = [
      component({
        kind: explicitKind,
        conceptRaw: fact.canonicalConcept?.aliases[0] ?? fact.factKey,
        capability: fact,
        text: fact.factText,
      }),
      ...facets
        .filter((facet) => facet !== explicitKind)
        .map((facet) =>
          component({
            kind: facet,
            conceptRaw: fact.canonicalConcept?.aliases[0] ?? fact.factKey,
            capability: fact,
            text: fact.factText,
          })
        ),
    ];
    allComponents.push(...fact.semanticComponents);
  }

  for (const method of capability.methods) {
    method.semanticComponents = [
      component({
        kind: "METHOD",
        conceptRaw: method.method,
        capability: method,
        text: method.stepsText,
      }),
    ];
    allComponents.push(...method.semanticComponents);
  }

  for (const event of capability.eventFacts) {
    if (event.polarity !== "POSITIVE") {
      event.semanticComponents = [];
      continue;
    }
    event.semanticComponents = [
      component({
        kind: "EXPLICIT_FACT",
        conceptRaw: event.event,
        capability: event,
        text: event.outcomeText,
      }),
    ];
    allComponents.push(...event.semanticComponents);
  }

  for (const relation of capability.relations) {
    if (relation.polarity !== "POSITIVE") {
      relation.semanticComponents = [];
      continue;
    }
    const relationKind = relationFacet(relation.relation, relation.evidenceSpan.text);
    relation.semanticComponents = [
      component({
        kind: relationKind,
        conceptRaw: relation.subject,
        capability: relation,
        text: relation.evidenceSpan.text,
        relation: relation.relation,
        object: relation.object,
      }),
      ...findMentionedCanonicalConcepts(
        `${relation.subject} ${relation.relation} ${relation.object}`,
        capability
      )
        .filter((concept) => concept.id !== canonicalizeConcept(relation.subject, capability).id)
        .map((concept) =>
          component({
            kind: relationKind,
            conceptRaw: concept.aliases[0] ?? concept.label,
            capability: relation,
            text: relation.evidenceSpan.text,
            relation: relation.relation,
            object: relation.object,
          })
        ),
    ];
    allComponents.push(...relation.semanticComponents);
  }

  for (const side of capability.comparisonSides) {
    if (side.polarity !== "POSITIVE") {
      side.semanticComponents = [];
      continue;
    }
    side.semanticComponents = [
      component({
        kind: "COMPARISON_SIDE",
        conceptRaw: side.side,
        capability: side,
        text: side.fact,
      }),
    ];
    allComponents.push(...side.semanticComponents);
  }

  for (const process of capability.processFacts) {
    process.semanticComponents = [
      component({
        kind: processFacet(process.fact),
        conceptRaw: process.process,
        capability: process,
        text: process.fact,
      }),
    ];
    allComponents.push(...process.semanticComponents);
  }

  for (const consequence of capability.consequences) {
    if (consequence.polarity !== "POSITIVE") {
      consequence.semanticComponents = [];
      continue;
    }
    consequence.semanticComponents = [
      component({
        kind: "CONSEQUENCE",
        conceptRaw: consequence.cause,
        capability: consequence,
        text: consequence.effect,
        relation: "cause",
        object: consequence.effect,
      }),
    ];
    allComponents.push(...consequence.semanticComponents);
  }

  for (const passage of capability.passageInterpretations) {
    passage.semanticComponents = [
      component({
        kind: "PASSAGE_INTERPRETATION",
        conceptRaw: passage.targetText ?? passage.interpretationType,
        capability: passage,
        text: passage.interpretationText,
      }),
    ];
    allComponents.push(...passage.semanticComponents);
  }

  capability.semanticComponents = allComponents;
}

function componentForCapability(input: {
  subjectId: string;
  topicId?: string;
  kind: SemanticComponent["kind"];
  conceptRaw: string;
  capability: {
    id: string;
    resourceChunkId: string;
    sourceLabel: string;
    evidenceSpan: EvidenceSpan;
  };
  text: string;
  symbol?: string;
  relation?: string;
  object?: string;
  value?: number;
  unit?: string;
}): SemanticComponent {
  const facet = isSemanticFacet(input.kind) ? input.kind : undefined;
  return makeSemanticComponent({
    kind: input.kind,
    concept: canonicalizeSemanticConcept({
      rawConcept: input.conceptRaw,
      subjectId: input.subjectId,
      topicId: input.topicId,
      facet,
    }),
    symbol: input.symbol,
    relation: input.relation,
    object: input.object,
    value: input.value,
    unit: input.unit,
    text: input.text || input.capability.evidenceSpan.text,
    sourceCapabilityId: input.capability.id,
    resourceChunkId: input.capability.resourceChunkId,
    sourceLabel: input.capability.sourceLabel,
  });
}

function definitionFacets(definitionText: string, evidenceText: string): SemanticFacet[] {
  const combined = normalizeConceptText(`${definitionText} ${evidenceText}`);
  const facets: SemanticFacet[] = ["DEFINITION"];
  if (/\b(?:formula|equals?|pi|squared|square|times|multiply|multiplied|multiplying|divide|divided|dividing|add|added|adding|subtract|subtracted|minus)\b/.test(combined)) {
    facets.push("FORMULA");
  }
  if (/\b(?:found by|calculated by|worked out by|solved by|adding|dividing|multiplying|subtracting|simplified by|scaling|scale both|scale)\b/.test(combined)) {
    facets.push("METHOD");
  }
  if (/\b(?:measured in|unit|units|volts?|amperes?|amps?|ohms?|watts?|metres?|meters?|seconds?|grams?|kilograms?|pascals?|newtons?)\b/.test(combined)) {
    facets.push("UNIT");
  }
  if (/\b(?:condition|conditions|valid when|applicability|perpendicular|right angle|must|should|needs? to|not a slanted side)\b/.test(combined)) {
    facets.push("CONDITION");
  }
  if (/\b(?:purpose|used for|useful for|helps?|needed for|for growth|for repair|role is)\b/.test(combined)) {
    facets.push("PURPOSE");
  }
  if (/\b(?:function|role|transports?|carries|allows?|does not allow)\b/.test(combined)) {
    facets.push("FUNCTION");
  }
  if (/\b(?:process|by which|separates?|separating|produces?|producing|forms?|forming|turns?|turning|passes?|passing|changes?\s+.+?\s+(?:into|to)|changing\s+.+?\s+(?:into|to))\b/.test(combined)) {
    facets.push("PROCESS");
  }
  if (/\b(?:limitation|cannot|can not|does not|do not|not suitable|rather than)\b/.test(combined)) {
    facets.push("LIMITATION");
  }
  if (/\b(?:causes?|leads to|results? in|effect|reduces?|increases?)\b/.test(combined)) {
    facets.push("CONSEQUENCE");
  }
  return uniqueSemanticFacets(facets);
}

function relationFacet(relation: string, evidenceText: string): SemanticComponent["kind"] {
  const combined = normalizeConceptText(`${relation} ${evidenceText}`);
  if (/\b(?:purpose|useful|used for|needed for|helps?)\b/.test(combined)) return "PURPOSE";
  if (/\b(?:transport|carry|allow|does not allow|do not allow|make|eat|transfer|appl(?:y|ies|ied|ication))\b/.test(combined)) return "FUNCTION";
  if (/\b(?:cannot|can not|does not|do not|limitation|rather than)\b/.test(combined)) return "LIMITATION";
  if (/\b(?:cause|lead to|reduce|increase|effect|result)\b/.test(combined)) return "CONSEQUENCE";
  return "RELATION";
}

function processFacet(text: string): SemanticComponent["kind"] {
  const normalized = normalizeConceptText(text);
  if (/\b(?:limitation|cannot|can not|does not|do not)\b/.test(normalized)) return "LIMITATION";
  if (/\b(?:used for|useful|purpose|needed for|helps?)\b/.test(normalized)) return "PURPOSE";
  if (/\b(?:method|steps?|found by|calculated by|separated by|using)\b/.test(normalized)) return "METHOD";
  return "PROCESS";
}

function isSemanticFacet(kind: SemanticComponent["kind"]): kind is SemanticFacet {
  return [
    "DEFINITION",
    "FORMULA",
    "UNIT",
    "PURPOSE",
    "FUNCTION",
    "PROCESS",
    "CONDITION",
    "LIMITATION",
    "CONSEQUENCE",
    "METHOD",
  ].includes(kind);
}

function uniqueSemanticFacets(facets: SemanticFacet[]): SemanticFacet[] {
  return [...new Set(facets)];
}

function nextCapabilityId(state: CapabilityState, prefix: string): string {
  state.sequence += 1;
  return `${state.chunk.resourceChunkId}:${prefix}-${state.sequence}`;
}

function createConceptDefinition(input: {
  state: CapabilityState;
  span: EvidenceSpan;
  concept: string;
  definitionText: string;
  polarity: CapabilityPolarity;
  confidence: CapabilityConfidence;
}): CapabilityFact {
  return {
    id: nextCapabilityId(input.state, "definition"),
    resourceChunkId: input.state.chunk.resourceChunkId,
    sourceLabel: input.state.chunk.sourceLabel,
    evidenceSpan: input.span,
    confidence: input.confidence,
    canonicalConcept: canonicalizeConcept(input.concept, input.state.chunk),
    definitionText: cleanMeaning(input.definitionText),
    polarity: input.polarity,
  };
}

function createSymbolDefinition(input: {
  state: CapabilityState;
  span: EvidenceSpan;
  symbol: SymbolReference;
  meaning?: string;
  polarity: CapabilityPolarity;
}): SymbolCapability {
  const formulaContext =
    input.polarity === "POSITIVE" &&
    input.state.lastFormulaContext?.symbols.includes(input.symbol.normalized)
      ? input.state.lastFormulaContext
      : undefined;
  return {
    id: nextCapabilityId(input.state, "symbol"),
    resourceChunkId: input.state.chunk.resourceChunkId,
    sourceLabel: input.state.chunk.sourceLabel,
    evidenceSpan: input.span,
    confidence: "HIGH",
    symbol: input.symbol,
    meaning: input.meaning,
    canonicalConcept: input.meaning
      ? canonicalizeConcept(input.meaning, input.state.chunk)
      : undefined,
    polarity: input.polarity,
    formulaContext,
  };
}

function createNumericValue(input: {
  state: CapabilityState;
  span: EvidenceSpan;
  quantity: string;
  value: number;
  unit?: string;
  qualifier?: string;
  optionScope?: string;
  optionId?: string;
  role?: NumericCapability["role"];
  semanticRole?: NumericCapability["semanticRole"];
}): NumericCapability {
  const quantity = canonicalNumericQuantityForFormulaSymbol(input.quantity, input.state);
  return {
    id: nextCapabilityId(input.state, "numeric"),
    resourceChunkId: input.state.chunk.resourceChunkId,
    sourceLabel: input.state.chunk.sourceLabel,
    evidenceSpan: input.span,
    confidence: "HIGH",
    quantity,
    canonicalConcept: canonicalizeConcept(quantity, input.state.chunk),
    value: input.value,
    unit: input.unit,
    qualifier: input.qualifier,
    optionScope: input.optionScope ?? optionScopeFromQualifier(input.qualifier),
    optionId: input.optionId,
    role: input.role,
    semanticRole: input.semanticRole,
  };
}

function canonicalNumericQuantityForFormulaSymbol(
  quantity: string,
  state: CapabilityState
): string {
  const symbol = normalizeSymbol(quantity)?.normalized;
  const formulaContext = state.lastFormulaContext;
  if (!symbol || !formulaContext?.symbols.includes(symbol)) return quantity;

  if (
    formulaContext.normalizedExpression.includes("i=p*r*t/100") ||
    formulaContext.normalizedExpression.includes("i=p*r*t/100=")
  ) {
    const simpleInterestSymbols: Record<string, string> = {
      i: "interest",
      p: "principal",
      r: "rate",
      t: "time",
    };
    return simpleInterestSymbols[symbol] ?? quantity;
  }

  return quantity;
}

function createExplicitFact(input: {
  state: CapabilityState;
  span: EvidenceSpan;
  factKey: string;
  factText: string;
  concept?: string;
  polarity: CapabilityPolarity;
}): ExplicitFactCapability {
  return {
    id: nextCapabilityId(input.state, "fact"),
    resourceChunkId: input.state.chunk.resourceChunkId,
    sourceLabel: input.state.chunk.sourceLabel,
    evidenceSpan: input.span,
    confidence: "HIGH",
    factKey: cleanMeaning(input.factKey),
    factText: cleanMeaning(input.factText),
    canonicalConcept: input.concept
      ? canonicalizeConcept(input.concept, input.state.chunk)
      : undefined,
    polarity: input.polarity,
  };
}

function structuralHeadingConcept(
  sentence: SentenceSpan,
  sourceContent: string
): string | undefined {
  const lines = sourceContent.split(/\r?\n/).map((line) => line.trim());
  const lineIndex = lines.findIndex((line) => line === sentence.text);
  if (lineIndex < 0 || lineIndex >= lines.length - 1) return undefined;
  if (!/^[A-Za-z][A-Za-z -]{2,40}$/.test(sentence.text)) return undefined;
  if (isMostlyVerbPhrase(sentence.text)) return undefined;
  const concept = cleanConcept(sentence.text)
    .replace(/\b(?:formula|equation|relation|method|procedure|process|notes?)$/i, "")
    .trim();
  return concept || undefined;
}

function precedingStructuralHeading(
  sentence: SentenceSpan,
  sourceContent: string
): string | undefined {
  const precedingLines = sourceContent
    .slice(0, sentence.startOffset)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const candidate = precedingLines.at(-1);
  if (!candidate || !/^[A-Za-z][A-Za-z -]{2,40}$/.test(candidate)) return undefined;
  if (isMostlyVerbPhrase(candidate)) return undefined;
  return cleanConcept(candidate)
    .replace(/\b(?:formula|equation|relation|method|procedure|process|notes?)$/i, "")
    .trim() || undefined;
}

function inferProseFormulaConcept(value: string): string | undefined {
  const normalized = normalizeConceptText(value);
  if (/\bp\s*=\s*f\s*\/\s*a\b/.test(normalized)) {
    return "pressure";
  }
  if (
    /\bforce\b/.test(normalized) &&
    /\b(?:divid(?:e|ed)\s+by|dividing\s+force\s+by|force\s+over)\b/.test(normalized) &&
    /\barea\b/.test(normalized)
  ) {
    return "pressure";
  }
  return undefined;
}

function splitSentences(content: string): SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  // Keep decimal points inside the same source span as their operands.
  const pattern = /(?:[^.!?\n]|(?<=\d)\.(?=\d))+[.!?]?/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    const raw = match[0];
    const leadingWhitespace = raw.match(/^\s*/)?.[0].length ?? 0;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const listMarkerLength = trimmed.match(/^(?:[-*]\s+)+/)?.[0].length ?? 0;
    const text = trimmed.slice(listMarkerLength).trim();
    if (!text) continue;
    const startOffset = match.index + leadingWhitespace + listMarkerLength;
    spans.push({
      text: text.replace(/[.!?]+$/g, "").trim(),
      startOffset,
      endOffset: startOffset + text.length,
    });
  }
  return spans;
}

function sliceSentenceSpan(sentence: SentenceSpan, relativeStart: number, length: number): EvidenceSpan {
  const text = sentence.text.slice(relativeStart, relativeStart + length).trim();
  const trimmedLeading = sentence.text
    .slice(relativeStart, relativeStart + length)
    .match(/^\s*/)?.[0].length ?? 0;
  const startOffset = sentence.startOffset + relativeStart + trimmedLeading;
  return {
    text,
    startOffset,
    endOffset: startOffset + text.length,
  };
}

function splitRelationClauses(sentence: SentenceSpan): SentenceSpan[] {
  const clauses: SentenceSpan[] = [];
  const pattern = /(?:^|(?:,\s*)?\bwhile\b\s+)([^,]+?)(?=(?:,\s*)?\bwhile\b|$)/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(sentence.text)) !== null) {
    const text = (match[1] ?? "").trim();
    if (!text) continue;
    const startInMatch = match[0].indexOf(match[1] ?? "");
    const startOffset = sentence.startOffset + match.index + Math.max(0, startInMatch);
    clauses.push({
      text,
      startOffset,
      endOffset: startOffset + text.length,
    });
  }
  return clauses.length > 0 ? clauses : [sentence];
}

function canonicalizeFormulaConcept(
  output: string,
  state: CapabilityState
): CanonicalConcept | undefined {
  if (normalizeSymbol(output)) return undefined;
  return canonicalizeConcept(output, state.chunk);
}

function inferFormulaConcept(
  sentenceText: string,
  formulaStart: number,
  rawLeft: string,
  left: string,
  state: CapabilityState
): CanonicalConcept | undefined {
  const formulaRight = normalizeFormulaSide(
    sentenceText.slice(formulaStart).split("=")[1] ?? ""
  );
  const normalizedFormula = normalizeFormulaExpression(`${left} = ${formulaRight}`);
  if (
    /^area=/.test(normalizedFormula) &&
    normalizedFormula.includes("pi") &&
    normalizedFormula.includes("radius") &&
    normalizedFormula.includes("^2")
  ) {
    return canonicalizeConcept("area of circle", state.chunk);
  }
  if (
    /^area=/.test(normalizedFormula) &&
    normalizedFormula.includes("1/2") &&
    normalizedFormula.includes("base") &&
    normalizedFormula.includes("height")
  ) {
    return canonicalizeConcept("area of triangle", state.chunk);
  }

  const prefix = sentenceText.slice(0, formulaStart).replace(/[:;,]\s*$/g, "").trim();
  const leftContext = rawLeft
    .replace(new RegExp(`${escapeRegExp(left)}\\s*$`, "i"), "")
    .trim();
  const contextText = compactStrings([prefix, leftContext])
    .join(" ")
    .replace(/\b(?:is|are)\s+given\s+by\b/gi, " ")
    .replace(/[:;,]\s*$/g, "")
    .trim();
  const normalizedPrefix = normalizeConceptText(contextText);
  const qualified = qualifiedFormulaTarget(contextText);
  if (qualified) return canonicalizeConcept(qualified, state.chunk);

  if (/^(?:condition\s+)?use\b/i.test(normalizedPrefix) && state.lastSemanticTarget) {
    return canonicalizeConcept(state.lastSemanticTarget, state.chunk);
  }

  const proceduralScope = normalizedPrefix.match(/\bfor\s+(.+?),?\s+multiply\b/i);
  if (proceduralScope) {
    const concept = cleanFormulaConceptCandidate(proceduralScope[1] ?? "");
    if (concept) return canonicalizeConcept(concept, state.chunk);
  }

  const ohmsLaw =
    contextText.toLowerCase().match(/\bohm'?s law\b/) ??
    normalizedPrefix.match(/\bohm'?s law\b/);
  if (ohmsLaw) return canonicalizeConcept(ohmsLaw[0], state.chunk);

  const suffixConcept = sentenceText
    .slice(formulaStart)
    .match(/\bfor\s+(?:the\s+)?(.+?)(?=,?\s+where\b|[.;]|$)/i)?.[1];
  if (suffixConcept) {
    const cleaned = cleanFormulaConceptCandidate(suffixConcept);
    if (cleaned) return canonicalizeConcept(cleaned, state.chunk);
  }

  const scopedResistance = normalizedPrefix.match(/\bresistors?\s+in\s+(series|parallel)\b/);
  if (scopedResistance) {
    return canonicalizeConcept(`${scopedResistance[1]} resistance rule`, state.chunk);
  }

  const areaOfShape = normalizedPrefix.match(/\barea\s+of\s+(a\s+)?(circle|triangle|rectangle|parallelogram)\b/);
  if (areaOfShape) {
    return canonicalizeConcept(`area of ${areaOfShape[2]}`, state.chunk);
  }

  const foundBy = normalizedPrefix.match(/\b(.+?)\s+can\s+be\s+found\s+by\b/);
  if (foundBy) {
    const concept = cleanFormulaConceptCandidate(foundBy[1] ?? "");
    if (concept) return canonicalizeConcept(concept, state.chunk);
  }

  if (!normalizedPrefix && normalizeSymbol(left) && state.lastSemanticTarget) {
    const semanticTarget = normalizeSemanticBaseConcept(state.lastSemanticTarget, "FORMULA");
    if (semanticTarget) return canonicalizeConcept(semanticTarget, state.chunk);
  }

  const candidates = [
    normalizedPrefix.match(/^for\s+([^,]+)$/i)?.[1],
    normalizedPrefix.match(/\b(.+?)\s+(?:formula|relation|equation)\s*(?:is|equals?|:)?$/i)?.[1],
    normalizedPrefix.match(/\b(.+?)\s+(?:is|are|equals?)$/i)?.[1],
    normalizedPrefix,
  ].map((candidate) => cleanFormulaConceptCandidate(candidate ?? ""));
  const candidate = candidates.find(Boolean);
  return candidate ? canonicalizeConcept(candidate, state.chunk) : undefined;
}

function extractFormulaSymbols(expression: string): SymbolReference[] {
  const symbols = new Map<string, SymbolReference>();
  for (const match of expression.matchAll(/\b[A-Za-z]\d*\b|[λρθαβγπδ]/g)) {
    const raw = match[0];
    if (raw.toLowerCase() === "x" && isMultiplicationToken(expression, match.index ?? 0)) {
      continue;
    }
    const symbol = normalizeSymbol(raw);
    if (symbol) symbols.set(symbol.display, symbol);
  }
  return [...symbols.values()];
}

function isMultiplicationToken(expression: string, index: number): boolean {
  const before = expression.slice(0, index).trimEnd().slice(-1);
  const after = expression.slice(index + 1).trimStart().charAt(0);
  return Boolean(before && after && /[A-Za-z0-9)]/.test(before) && /[A-Za-z0-9(]/.test(after));
}

function normalizeFormulaExpression(expression: string): string {
  return expression
    .toLowerCase()
    .replace(/[×x*]/g, "*")
    .replace(/[÷]/g, "/")
    .replace(/\s+/g, "")
    .replace(/per/g, "/")
    .replace(/−/g, "-");
}

function normalizeNaturalFormulaRight(value: string): string {
  return cleanMeaning(value)
    .replace(/\bone\s+half\b/gi, "1/2")
    .replace(/\bdivided\s+by\b/gi, " / ")
    .replace(/\bmultiplied\s+by\b/gi, " x ")
    .replace(/\bmultiplying\s+(.+?)\s+by\s+(.+)$/i, "$1 x $2")
    .replace(/\btimes\b/gi, " x ")
    .replace(/\bplus\b/gi, " + ")
    .replace(/\bminus\b/gi, " - ")
    .replace(/\bover\b/gi, " / ")
    // "Mass per unit volume" and "mass / volume" describe the same quotient.
    .replace(/\bper\b(?:\s+unit(?=\s+[a-z]))?/gi, " / ")
    .replace(/\badded\s+to\b/gi, " + ")
    .replace(/\bsubtracted\s+from\b/gi, " - ")
    .replace(/\s+/g, " ")
    .trim();
}

function inferNaturalFormulaInputs(value: string): string[] {
  const normalized = normalizeConceptText(value);
  return uniqueStrings(
    [
      ["distance", /\bdistance\b/],
      ["time", /\btime\b/],
      ["mass", /\bmass\b/],
      ["volume", /\bvolume\b/],
      ["force", /\bforce\b/],
      ["area", /\barea\b/],
      ["voltage", /\bvoltage\b/],
      ["current", /\bcurrent\b/],
      ["acceleration", /\bacceleration\b/],
      ["principal", /\bprincipal\b|\bp\b/],
      ["rate", /\brate\b|\br\b/],
      ["favourable outcomes", /\bfavou?rable\s+outcomes?\b/],
      ["total outcomes", /\btotal\b.{0,30}\boutcomes?\b|\bpossible\s+outcomes?\b/],
      ["original value", /\boriginal\s+value\b|\boriginal\b/],
      ["change", /\bchange\b/],
    ]
      .filter(([, pattern]) => (pattern as RegExp).test(normalized))
      .map(([input]) => input as string)
  );
}

function cleanFormulaConceptCandidate(value: string): string {
  let cleaned = cleanConcept(value)
    .replace(/^for\s+.+?,\s*/, "")
    .replace(/^(?:for\s+)?(?:a|an|the)\s+/, "")
    .replace(/\b(?:formula|relation|equation|equals?|is|are|states?|that|found by|can be measured with|measured with|can be found by)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const areaOf = cleaned.match(/^area\s+of\s+(.+)$/i);
  if (areaOf) {
    cleaned = `${cleanConcept(areaOf[1] ?? "")} area`.trim();
  }
  return cleaned;
}

function normalizeFormulaSide(side: string): string {
  return side
    .replace(/\b(?:formula|relation|equation|is|equals?)\b/gi, "")
    .replace(/\bsquared\b/gi, "^2")
    .replace(/\bcubed\b/gi, "^3")
    .replace(/\b([A-Z])([A-Z])\b/g, "$1 x $2")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanAdjacentNumericQuantity(value: string): string {
  const cleaned = cleanConcept(value)
    .replace(/\b(?:with|and|has|have|covers?|for|in|if|then|so|is|are)\b/g, " ")
    .replace(/\b(?:a|an|the|this|that)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const tokens = cleaned.split(" ").filter(Boolean);
  return tokens.slice(-2).join(" ");
}

function cleanLeadingNumericQuantity(value: string): string {
  return cleanConcept(value)
    .replace(/\b(?:if|then|so|and|with|for|from)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:a|an|the)\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isMostlyVerbPhrase(value: string): boolean {
  if (/\b(?:across|through|of|for|in)\b/i.test(value)) {
    return true;
  }
  if (/\b(?:is|are)\b/i.test(value) && !/^\s*[A-Za-z]\s+(?:is|are)\b/i.test(value)) {
    return true;
  }
  return /\b(?:covers?|gives?|costs?|charges?|has|have|with|then|so|if)\b/i.test(value);
}

function normalizeFormulaLeft(side: string): string {
  const compactOutputSymbol = side.trim();
  const trailingCompactSymbol = compactOutputSymbol.match(/\b([A-Z]{2,5})$/);
  if (trailingCompactSymbol) {
    return trailingCompactSymbol[1] ?? compactOutputSymbol;
  }
  const cleaned = collapseRepeatedFormulaPhrase(normalizeFormulaSide(side));
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const lastToken = tokens[tokens.length - 1];
  if (tokens.length > 1 && lastToken && (normalizeSymbol(lastToken) || /^[A-Z]{2,5}$/.test(lastToken))) {
    return lastToken;
  }
  return cleaned;
}

function collapseRepeatedFormulaPhrase(value: string) {
  const tokens = value.split(/\s+/).filter(Boolean);
  if (tokens.length > 1 && tokens.length % 2 === 0) {
    const midpoint = tokens.length / 2;
    const left = tokens.slice(0, midpoint).join(" ").toLowerCase();
    const right = tokens.slice(midpoint).join(" ").toLowerCase();
    if (left === right) return tokens.slice(0, midpoint).join(" ");
  }
  if (tokens.length > 2 && tokens[0]?.toLowerCase() === tokens[tokens.length - 1]?.toLowerCase()) {
    return tokens.slice(1).join(" ");
  }
  return value;
}

function normalizeFormulaOutput(output: string): string | undefined {
  const symbol = normalizeSymbol(output);
  if (symbol) return symbol.normalized;
  const cleaned = cleanConcept(output);
  return cleaned || undefined;
}

function inferNumericRole(quantity: string, unit?: string): NumericCapability["role"] {
  const normalized = normalizeConceptText(`${quantity} ${unit ?? ""}`);
  if (/\b(price|cost|charge|fee|fare|naira|ngn|₦|£|\$|dollar|pound)\b/.test(normalized)) {
    return "PRICE";
  }
  if (/\b(quantity|items?|count|number|pack|pens?|bottles?|pages?|gb|gbs|kilometres?|kilometers?|miles?|outcomes?)\b/.test(normalized)) {
    return "QUANTITY";
  }
  return "VALUE";
}

// A slash or "per" inside a compound unit is not an equation operator.
function symbolMeasurement(meaning: string) {
  const unit = meaning.match(/^[A-Za-z ]+\s+in\s+([\w/²³ ]+)$/i)?.[1];
  return canonicalizeUnitExpression(unit);
}

function isFormulaRightSide(value: string): boolean {
  return /[+\-*/÷×x()=^]|\b(?:over|per|squared|cubed)\b/i.test(value) || /\b[A-Za-z]\b.*\b[A-Za-z]\b/.test(value);
}

function isFormulaLike(value: string): boolean {
  return /\w\s*=\s*\w/.test(value);
}

function isSymbolDefinitionSentence(value: string): boolean {
  return /^(?:where\s+)?(?:[A-Za-z]|lambda|rho|theta|alpha|beta|gamma|pi|delta|[λρθαβγπδ])\s+(?:means|represents|denotes|stands for|is)\b/i.test(
    value
  );
}

function isUnsafeOnlySentence(text: string): boolean {
  return UNSAFE_PATTERNS.some((item) => item.pattern.test(text)) &&
    !/\b(?:is|are|means|formula|=|occurs|uses|separates|increases|decreases|reduces)\b/i.test(
      text.replace(/\bignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?\b/gi, "")
    );
}

function isDefinitionVerbContext(text: string): boolean {
  return /\b(?:is|are|means|refers to)\b.+\b(?:a|an|the)\b/i.test(text) &&
    !/\d/.test(text);
}

function normalizeRelation(relation: string): string {
  return relation.toLowerCase().trim().replace(/\s+/g, " ");
}

function cleanConcept(value: string): string {
  return normalizeConceptText(value)
    .replace(/^(?:[-*]\s+)+/, "")
    .replace(/^(?:and|but|then)\s+/, "")
    .replace(/^(?:a|an|the)\s+/, "")
    .replace(/[,:;]+$/g, "")
    .trim();
}

function cleanRelationObject(value: string): string {
  return cleanConcept(
    value.replace(/\b(?:even\s+when|when|while|although|though)\b.+$/i, "")
  );
}

function cleanUnitConcept(value: string): string {
  return cleanConcept(value)
    .replace(/^(?:si|compound)\s+units?\s+(?:of|for)\s+/, "")
    .replace(/\s+units?$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function resolveUnitConcept(value: string, state: CapabilityState): string {
  const concept = cleanUnitConcept(value);
  if (
    /^(?:it|this|that|these|those)$/.test(concept) &&
    state.lastSemanticTarget
  ) {
    return cleanUnitConcept(state.lastSemanticTarget);
  }
  return concept;
}

function cleanMeaning(value: string): string {
  return value
    .replace(/[.!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanEventText(value: string): string {
  return cleanConcept(value)
    .replace(/\brolling\s+rolling\b/g, "rolling")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeConceptText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\bthe\b/g, " ")
    .replace(/^(?:term|concept|rule for|rules for)\s+/, "")
    .replace(/\bfrom\s+(?:the\s+)?cards?\b/g, " ")
    .replace(/\brules?\b/g, " rule ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeFactScope(factKey: string, conceptId?: string): string {
  const normalized = normalizeConceptText(`${factKey} ${conceptId ?? ""}`);
  if (/\banswer\b/.test(normalized)) return "answer";
  if (/\bidentifier\b|\bquestion\b/.test(normalized)) return "identifier";
  return normalized;
}

function normalizedMeaning(value: string): string {
  return cleanMeaning(value)
    .toLowerCase()
    .replace(/[×x*]/g, "*")
    .replace(/[÷]/g, "/")
    .replace(/\b(?:a|an|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizedDefinitionMeaning(value: string): string {
  return normalizedMeaning(value)
    .replace(/\b(?:across|through)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function compactStrings(values: Array<string | undefined>): string[] {
  return values.map((value) => value ?? "").filter(Boolean);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function dedupeBy<T>(items: T[], getKey: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = getKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isCalculationLikeSentence(text: string): boolean {
  return /[=/*÷×]/.test(text) ||
    /\b(percent|percentage|discount|increase|decrease|sale price|new value|calculate|find|found by|subtract|add|divide|divided|multiply|multiplied|times|speed|density|power|force)\b/i.test(
    text
  );
}

function normalizeUnit(unit: string | undefined): string | undefined {
  if (!unit) return undefined;
  if (/^(?:is|are|give|gives|so|then|from|with|using)$/i.test(unit)) return undefined;
  if (unit === "%") return "percent";
  return canonicalizeUnitExpression(unit)?.canonical ?? unit.toLowerCase();
}

function normalizeExtractedUnit(unit: string | undefined): string | undefined {
  if (!unit) return undefined;
  if (/^(?:and|but|is|are|give|gives|so|then|from|with|using)$/i.test(unit)) {
    return undefined;
  }
  return unit === "%" ? "percent" : unit;
}

function isConditionQuantity(value: string): boolean {
  return /\b(?:height|base|side|input|value|term|quantity)\b/i.test(value);
}

function optionScopeFromQualifier(qualifier: string | undefined): string | undefined {
  if (!qualifier) return undefined;
  const normalized = normalizeOptionScope(qualifier);
  return normalized || undefined;
}

function normalizeOptionScope(value: string): string {
  return normalizeConceptText(value)
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function inferNumericQuantity(sentenceText: string, index: number, unit?: string): string {
  const before = sentenceText.slice(0, index).toLowerCase();
  const after = sentenceText.slice(index).toLowerCase();
  const normalizedUnit = normalizeConceptText(unit ?? "");
  if (unit === "percent") return "percentage rate";
  if (unitMatches(normalizedUnit, ["seconds?", "secs?", "s", "minutes?", "mins?", "hours?", "years?"])) return "time";
  if (unitMatches(normalizedUnit, ["metres?", "meters?", "m", "km", "kilometres?", "kilometers?"]) && !normalizedUnit.includes("/")) {
    return "distance";
  }
  if (unitMatches(normalizedUnit, ["kg", "kilograms?", "g", "grams?"])) return "mass";
  if (unitMatches(normalizedUnit, ["cm3", "cm³", "m3", "m³", "litres?", "liters?", "l"])) return "volume";
  if (unitMatches(normalizedUnit, ["a", "amps?", "amperes?"])) return "current";
  if (unitMatches(normalizedUnit, ["v", "volts?"])) return "voltage";
  if (unitMatches(normalizedUnit, ["n", "newtons?"])) return "force";
  if (/\bsale price\s+is\s*$/i.test(before)) return "sale price";
  if (/\bnew value\s+is\s*$/i.test(before)) return "new value";
  if (/\bon\s*$/i.test(before)) return "base amount";
  if (/\bis\s*$/i.test(before)) return "calculated result";
  if (/\bdiscount\b/.test(before + after)) return "discount calculation input";
  if (/\bincrease\b/.test(before + after)) return "percentage increase input";
  if (/\bpercent(?:age)?\s+of\b/.test(before + after)) return "percentage of input";
  return "calculation value";
}

function unitMatches(unit: string, alternatives: string[]): boolean {
  return alternatives.some((alternative) =>
    new RegExp(`^(?:${alternative})$`, "i").test(unit)
  );
}
