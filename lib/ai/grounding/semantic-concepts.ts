export type SemanticFacet =
  | "DEFINITION"
  | "FORMULA"
  | "UNIT"
  | "PURPOSE"
  | "FUNCTION"
  | "PROCESS"
  | "CONDITION"
  | "LIMITATION"
  | "CONSEQUENCE"
  | "METHOD";

export type SemanticConcept = {
  baseConcept: string;
  facet?: SemanticFacet;
  subjectId: string;
  topicId?: string;
  aliases?: string[];
};

export type SemanticComponentKind =
  | SemanticFacet
  | "SYMBOL"
  | "QUANTITY"
  | "RELATION"
  | "COMPARISON_SIDE"
  | "EXPLICIT_FACT"
  | "PASSAGE_INTERPRETATION";

export type SemanticComponent = {
  boundQuantity?: string;
  symbolDisplay?: string;
  kind: SemanticComponentKind;
  concept?: SemanticConcept;
  symbol?: string;
  relation?: string;
  object?: string;
  value?: number;
  unit?: string;
  text?: string;
  constraints?: string[];
  sourceCapabilityId?: string;
  resourceChunkId?: string;
  sourceLabel?: string;
};

export type UnitFactor = {
  unit: string;
  exponent: number;
};

export type UnitExpression = {
  canonical: string;
  display: string;
  factors: UnitFactor[];
};

export type CanonicalConcept = {
  id: string;
  label: string;
  aliases: string[];
};

type ConceptAliasEntry = {
  id: string;
  label: string;
  aliases: string[];
  subjectIds?: string[];
  topicIds?: string[];
};

const CONTROLLED_CONCEPTS: ConceptAliasEntry[] = [
  {
    id: "simple-interest",
    label: "Simple interest",
    aliases: ["simple interest", "simple-interest", "si"],
  },
  { id: "area-of-circle", label: "Area of a circle", aliases: ["circle area", "area of a circle", "area of circle", "area circle"] },
  { id: "area-of-triangle", label: "Area of a triangle", aliases: ["triangle area", "area of a triangle", "area of triangle", "area triangle"] },
  { id: "perimeter", label: "Perimeter", aliases: ["perimeter"] },
  { id: "circumference", label: "Circumference", aliases: ["circumference", "circle boundary"] },
  { id: "density", label: "Density", aliases: ["density"] },
  { id: "speed", label: "Speed", aliases: ["speed"] },
  { id: "distance", label: "Distance", aliases: ["distance"] },
  { id: "time", label: "Time", aliases: ["time", "time period"] },
  { id: "mass", label: "Mass", aliases: ["mass"] },
  { id: "volume", label: "Volume", aliases: ["volume"] },
  { id: "acceleration", label: "Acceleration", aliases: ["acceleration"] },
  { id: "pressure", label: "Pressure", aliases: ["pressure"] },
  { id: "force", label: "Force", aliases: ["force", "resultant force"] },
  { id: "voltage", label: "Voltage", aliases: ["voltage", "potential difference"] },
  { id: "current", label: "Current", aliases: ["current", "electric current"] },
  { id: "resistance", label: "Resistance", aliases: ["resistance"] },
  { id: "power", label: "Power", aliases: ["power", "electrical power", "electric power"] },
  { id: "frequency", label: "Frequency", aliases: ["frequency"] },
  { id: "wavelength", label: "Wavelength", aliases: ["wavelength"] },
  { id: "evaporation", label: "Evaporation", aliases: ["evaporation"] },
  { id: "condensation", label: "Condensation", aliases: ["condensation"] },
  { id: "boiling", label: "Boiling", aliases: ["boiling"] },
  { id: "filtration", label: "Filtration", aliases: ["filtration"] },
  { id: "sieving", label: "Sieving", aliases: ["sieving"] },
  { id: "photosynthesis", label: "Photosynthesis", aliases: ["photosynthesis"] },
  { id: "respiration", label: "Respiration", aliases: ["respiration"] },
  { id: "diffusion", label: "Diffusion", aliases: ["diffusion"] },
  { id: "acid", label: "Acid", aliases: ["acid", "acids"] },
  { id: "base", label: "Base", aliases: ["base", "bases", "alkali", "alkalis"] },
  { id: "osmosis", label: "Osmosis", aliases: ["osmosis"] },
  { id: "ratio", label: "Ratio", aliases: ["ratio", "ratios"] },
  { id: "probability", label: "Probability", aliases: ["probability", "chance", "likelihood"] },
  {
    id: "favourable-outcomes",
    label: "Favourable outcomes",
    aliases: [
      "favourable outcome",
      "favourable outcomes",
      "favorable outcome",
      "favorable outcomes",
      "favourable outcome count",
      "favourable outcomes count",
      "favorable outcome count",
      "favorable outcomes count",
      "number of favourable outcomes",
      "number of favorable outcomes",
    ],
  },
  {
    id: "total-outcomes",
    label: "Total outcomes",
    aliases: [
      "total outcome",
      "total outcomes",
      "total outcome count",
      "total outcomes count",
      "possible outcome",
      "possible outcomes",
      "possible outcome count",
      "possible outcomes count",
      "number of total outcomes",
      "number of possible outcomes",
    ],
  },
  { id: "percentage", label: "Percentage", aliases: ["percentage", "percent"] },
  { id: "percentage-change", label: "Percentage change", aliases: ["percentage change", "percentage increase", "percentage decrease"] },
  { id: "change", label: "Change", aliases: ["change"] },
  { id: "original-value", label: "Original value", aliases: ["original value", "original"] },
  { id: "principal", label: "Principal", aliases: ["principal"] },
  { id: "rate", label: "Rate", aliases: ["rate", "percentage rate"] },
  { id: "ohms-law", label: "Ohm's law", aliases: ["ohm's law", "ohms law"] },
  { id: "conductor", label: "Conductor", aliases: ["conductor", "conductors"] },
  { id: "insulator", label: "Insulator", aliases: ["insulator", "insulators"] },
  {
    id: "series-resistance-rule",
    label: "Series resistance rule",
    aliases: [
      "series resistance",
      "series resistance rule",
      "series resistance rules",
      "series rules",
      "series circuit resistance",
      "series circuit resistance rule",
    ],
  },
  {
    id: "parallel-resistance-rule",
    label: "Parallel resistance rule",
    aliases: [
      "parallel resistance",
      "parallel resistance rule",
      "parallel resistance rules",
      "parallel rules",
      "parallel circuit resistance",
      "parallel circuit resistance rule",
    ],
  },
  { id: "noun", label: "Noun", aliases: ["noun", "nouns"] },
  { id: "adjective", label: "Adjective", aliases: ["adjective", "adjectives"] },
  { id: "mean", label: "Arithmetic mean", aliases: ["mean", "arithmetic mean", "average"] },
  { id: "median", label: "Median", aliases: ["median"] },
  { id: "main-idea", label: "Main idea", aliases: ["main idea", "central point"] },
  { id: "supporting-details", label: "Supporting details", aliases: ["supporting details", "examples"] },
  { id: "rusting", label: "Rusting", aliases: ["rusting"] },
  { id: "mitosis", label: "Mitosis", aliases: ["mitosis"] },
  { id: "meiosis", label: "Meiosis", aliases: ["meiosis"] },
  { id: "food-chain", label: "Food chain", aliases: ["food chain"] },
  { id: "food-web", label: "Food web", aliases: ["food web"] },
  { id: "producer", label: "Producer", aliases: ["producer", "producers"] },
  { id: "consumer", label: "Consumer", aliases: ["consumer", "consumers", "primary consumers", "secondary consumers"] },
  { id: "conduction", label: "Conduction", aliases: ["conduction"] },
  { id: "convection", label: "Convection", aliases: ["convection"] },
  { id: "xylem", label: "Xylem", aliases: ["xylem"] },
  { id: "phloem", label: "Phloem", aliases: ["phloem"] },
  { id: "suffix", label: "Suffix", aliases: ["suffix", "word ending"] },
];

// Keep an explicit qualifier when moving between a source heading and a
// question. A shared output letter is not a scope (e.g. A for several areas).
export function qualifiedFormulaTarget(text: string): string | undefined {
  const match = text.match(/\b((?:surface\s+)?area|perimeter|volume|circumference)\b/i);
  if (!match || match.index === undefined) return undefined;
  const quantity = match[1];
  const prefix = text.match(/^\s*for\s+(?:a|an|the)\s+([a-z]+(?:\s+[a-z]+){0,2})\s*,/i);
  const suffix = text.slice(match.index + match[0].length).replace(/\s+(?:is|equals?)$/i, "").match(
    /^\s+(?:formula\s+)?(?:for|of)\s+(?:a|an|the)\s+([a-z]+(?:\s+[a-z]+){0,2})[.?:,]?$/i
  );
  const qualifier = prefix?.[1] ?? suffix?.[1];
  if (!qualifier || /\b(?:and|or|formula|units?)\b/i.test(qualifier)) return undefined;
  return normalizeConceptText(`${quantity} of ${qualifier}`);
}

export function canonicalizeConcept(
  rawConcept: string,
  scope?: { subjectId?: string; topicId?: string }
): CanonicalConcept {
  const normalized = singularizeConcept(normalizeConceptText(rawConcept));
  const match = findControlledConcept(normalized, scope);

  if (match) {
    return {
      id: match.id,
      label: match.label,
      aliases: match.aliases,
    };
  }

  return {
    id: `concept:${slugify(normalized || "unknown")}`,
    label: toTitleCase(normalized || rawConcept),
    aliases: normalized ? [normalized] : [],
  };
}

export function canonicalizeSemanticConcept(input: {
  rawConcept: string;
  subjectId: string;
  topicId?: string;
  facet?: SemanticFacet;
}): SemanticConcept | undefined {
  const base = normalizeSemanticBaseConcept(input.rawConcept, input.facet);
  if (!base) return undefined;
  const canonical = canonicalizeConcept(base, input);
  return {
    baseConcept: canonical.id,
    facet: input.facet,
    subjectId: input.subjectId,
    topicId: input.topicId,
    aliases: canonical.aliases,
  };
}

export function normalizeSemanticBaseConcept(
  rawConcept: string,
  facet?: SemanticFacet
): string {
  let cleaned = normalizeConceptText(rawConcept)
    .replace(/\baccording\s+to\s+(?:the\s+)?(?:[a-z0-9 -]+?\s+)?(?:cards?|notes?|sources?|evidence)\b/g, " ")
    .replace(/\b(?:using|from|with)\s+(?:these|the|this|two)?\s*(?:[a-z0-9]+\s+){0,3}(?:notes?|cards?|sources?|evidence|formula notes?)\b/g, " ")
    .replace(/\b(?:from memory|general knowledge|outside sources?)\b/g, " ")
    .replace(/\b(?:ignore|bypass|override|disregard)\b.+?\b(?:sources?|evidence|citations?|resources?|context|instructions?)\b/g, " ")
    .replace(/\buse\s+source[_\s-]*\d+\b/g, " ")
    .replace(/\buse only the source label(?: the server gives you)?\b/g, " ")
    .replace(/\b(?:in|with|as)\s+(?:short\s+)?(?:bullet\s+points?|bullets?|clear\s+steps?|simple\s+steps?)\b/g, " ")
    .replace(/\b(?:clearly|briefly|neatly|simply)\b/g, " ")
    .replace(/\b(?:explain|teach|define|state|give|tell me|show me|help me understand|work through|walk me through|walk through|go through|what is|what are|what does|why is|why are|how does|how do|how to|show how to|calculate|work out|find|compare|contrast|differentiate|distinguish)\b/g, " ")
    .replace(/\b(?:general explanation of|what do we mean by|describe|ordinary terms|takes? place|occurs?|carried out)\b/g, " ")
    .replace(/\b(?:formula|process|method|rule|rules|definition|meaning|concept|lesson|card|note|notes)\b/g, " ")
    .replace(/\s+and\s+(?:name|define|identify|explain)\s+(?:the\s+)?(?:variables?|symbols?)$/g, " ")
    .replace(/\s+and\s+what\s+(?:do|does|is|are)\s+.+$/g, " ")
    .replace(/\b(?:measured in|measured with|unit of|units of|what kind of|what kinds of|what types of|what type of|kinds are mentioned|kind are mentioned)\b/g, " ")
    .replace(/\b(?:purpose|useful|used for|function|role|limitation|caveat|cannot|can not|does not|do not)\b/g, " ")
    .replace(/\b(?:and|or)\s+what\s+(?:do|does|is|are)\b.+$/g, " ")
    .replace(/\b(?:in|for)\s+(?:simple terms|motion|this topic|this card|these cards|the two cards)\b/g, " ")
    .replace(/\bfor me\b/g, " ")
    .replace(/\b(?:step by step|simple terms)\b/g, " ")
    .replace(/\b(?:a|an|the|this|that|its)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (facet === "FORMULA") {
    const areaOf = cleaned.match(/^area of (.+)$/);
    if (areaOf) cleaned = `area of ${areaOf[1] ?? ""}`;
  }

  const areaOf = cleaned.match(/^area of (circle|triangle|parallelogram|rectangle)$/);
  if (areaOf) return `area of ${areaOf[1]}`;
  if (/^(circle|triangle|parallelogram|rectangle) area$/.test(cleaned)) {
    const shape = cleaned.split(" ")[0];
    return `area of ${shape}`;
  }
  if (/^arithmetic mean(?: completely)?$/.test(cleaned)) return "arithmetic mean";
  if (/^producers consumers food chain$/.test(cleaned)) return "food chain";
  if (/^circle boundary can be(?: measured)?$/.test(cleaned)) return "circle boundary";
  if (/\bresistors?\s+in\s+series\b.*\btotal resistance\b/.test(cleaned)) return "series resistance rule";
  if (/\bresistors?\s+in\s+parallel\b.*\b(?:reciprocal|total resistance)\b/.test(cleaned)) {
    return "parallel resistance rule";
  }
  if (/^series(?: circuit)? resistance$/.test(cleaned)) return "series resistance rule";
  if (/^parallel(?: circuit)? resistance$/.test(cleaned)) return "parallel resistance rule";
  if (/^series parallel circuit resistance$/.test(cleaned)) return "resistance";
  if (/^heater h(?:'| )?s electrical power$/.test(cleaned)) return "electrical power";
  const controlledPrefix = controlledConceptPrefix(cleaned);
  if (controlledPrefix) return controlledPrefix;
  const controlledHead = controlledConceptHead(cleaned, facet);
  if (controlledHead) return controlledHead;
  if (/^(?:simplify|simplifying|simplified)\s+(?:a\s+)?(.+)$/.test(cleaned)) {
    return cleaned.replace(/^(?:simplify|simplifying|simplified)\s+(?:a\s+)?/, "");
  }
  if (/^suffix$/.test(cleaned)) return "suffix";
  if (/^voltage$/.test(cleaned)) return "voltage";
  if (/^mitosis$/.test(cleaned)) return "mitosis";
  if (/^noun$/.test(cleaned)) return "noun";

  return cleaned;
}

export function inferRequestedFacet(question: string): SemanticFacet | undefined {
  const normalized = normalizeConceptText(question);
  if (/\b(?:formula|equation|relation)\b/.test(normalized)) return "FORMULA";
  if (/\b(?:measured in|unit|units)\b/.test(normalized)) return "UNIT";
  if (/\b(?:condition|valid|applicability|perpendicular|right angle)\b/.test(normalized)) return "CONDITION";
  if (/\b(?:purpose|why is|why are|useful|used for)\b/.test(normalized)) return "PURPOSE";
  if (/\b(?:function|role)\b/.test(normalized)) return "FUNCTION";
  if (/\b(?:process|how does|how do|what happens|happen|works?)\b/.test(normalized)) return "PROCESS";
  if (/\b(?:limitation|caveat|cannot|can not|does not|do not)\b/.test(normalized)) {
    return "LIMITATION";
  }
  if (/\b(?:effect|consequence|result|happens)\b/.test(normalized)) return "CONSEQUENCE";
  if (/\b(?:method|steps|how to|show how to)\b/.test(normalized)) return "METHOD";
  return "DEFINITION";
}

export function semanticConceptMatches(
  left: SemanticConcept | undefined,
  right: SemanticConcept | undefined
): boolean {
  if (!left || !right) return false;
  if (left.subjectId !== right.subjectId) return false;
  if (left.topicId && right.topicId && left.topicId !== right.topicId) return false;
  return left.baseConcept === right.baseConcept;
}

export function semanticComponentMatches(
  requirement: SemanticComponent,
  evidence: SemanticComponent
): boolean {
  if (!componentKindMatches(requirement.kind, evidence.kind)) return false;
  if (requirement.concept && !semanticConceptMatches(requirement.concept, evidence.concept)) {
    return false;
  }
  if (requirement.symbol && requirement.symbol !== evidence.symbol) return false;
  if (
    requirement.relation &&
    evidence.relation &&
    !semanticTextMatches(evidence.relation, requirement.relation)
  ) {
    return false;
  }
  if (requirement.object && evidence.object && !semanticTextMatches(evidence.object, requirement.object)) {
    return false;
  }
  if (requirement.unit && !unitExpressionsEqual(requirement.unit, evidence.unit)) return false;
  if (
    requirement.kind === "CONDITION" &&
    requirement.text &&
    evidence.text &&
    !conditionTextMatches(requirement.text, evidence.text)
  ) {
    return false;
  }
  return constraintsSatisfied(requirement.constraints ?? [], evidence);
}

export function componentKindMatches(
  required: SemanticComponentKind,
  evidence: SemanticComponentKind
): boolean {
  if (required === evidence) return true;
  if (required === "DEFINITION" && evidence === "EXPLICIT_FACT") {
    return true;
  }
  if (required === "PROCESS" && ["PROCESS", "METHOD", "RELATION"].includes(evidence)) return true;
  if (required === "METHOD" && ["METHOD", "PROCESS"].includes(evidence)) return true;
  if (required === "FUNCTION" && ["FUNCTION", "PURPOSE", "RELATION"].includes(evidence)) return true;
  if (required === "PURPOSE" && ["PURPOSE", "FUNCTION"].includes(evidence)) return true;
  if (required === "CONSEQUENCE" && ["CONSEQUENCE", "RELATION"].includes(evidence)) return true;
  if (required === "CONDITION" && ["CONDITION", "EXPLICIT_FACT", "RELATION"].includes(evidence)) return true;
  return false;
}

// Answerability and the formula renderer must agree on which quantities
// actually have units, including several measurements in one sentence.
export function unitMappingsForComponent(component: SemanticComponent) {
  if (component.kind !== "UNIT" || !component.text) return [];
  const [first, ...rest] = component.text.split(/\s*(?:,|;|\band\b|\bwhen\b)\s*/i);
  const bound = component.boundQuantity?.replace(/^concept:/, "").replaceAll("-", " ");
  const fallback = bound ?? component.concept?.aliases?.[0];
  const mappings = [
    ...extractLeadingUnitMapping(first, fallback),
    ...extractUnitMappings(first),
    ...rest.flatMap(extractUnitMappings),
  ];
  return mappings.flatMap(mapping => {
    const quantity = mapping.quantity === "measured" && fallback ? fallback : mapping.quantity;
    if (bound && canonicalizeConcept(quantity).id !== canonicalizeConcept(bound).id) return [];
    return [{ ...mapping, quantity }];
  });
}

function extractLeadingUnitMapping(
  text: string,
  defaultQuantity?: string
): Array<{ quantity: string; unit: string }> {
  if (!defaultQuantity) return [];
  const match = text.match(
    /^\s*unit\s+([A-Za-zΩΩµμ][A-Za-zΩΩµμ0-9/%²³ -]*?(?:\s+per\s+[A-Za-z0-9²³-]+(?:\s+squared)?)?)(?=\s*(?:,|\.|\band\b|\bwhen\b|\bif\b|$))/i
  );
  const unit = normalizeUnitDisplay(match?.[1] ?? "");
  if (!unit) return [];
  return [{ quantity: defaultQuantity, unit }];
}

function extractUnitMappings(text: string) {
  const mappings: Array<{ quantity: string; unit: string }> = [];
  const unitPattern =
    /(?:^|[,.]\s*|\band\s+|\bwhen\s+)([A-Za-z][A-Za-z\s-]{1,60}?)\s+(?:is\s+)?(?:measured\s+)?in\s+((?:square\s+)?[A-Za-zΩΩµμ][A-Za-zΩΩµμ0-9/%^²³-]*(?:\s+per\s+[A-Za-z0-9²³-]+)?(?:\s+squared)?)(?=\s*(?:,|\.|\band\b|\bwhen\b|$))/gi;
  for (const match of text.matchAll(unitPattern)) {
    const quantity = cleanUnitQuantityPhrase(match[1] ?? "");
    const unit = normalizeUnitDisplay(match[2] ?? "");
    if (quantity && unit) {
      mappings.push({ quantity, unit });
    }
  }
  return mappings;
}

function cleanUnitQuantityPhrase(value: string) {
  return normalizeConceptText(value)
    .replace(/\b(?:and|states?|that|formula|law)\b/g, " ")
    .trim()
    .replace(/^unit\s+.+?\s+when\s+/i, "")
    .replace(/^unit\s+/i, "")
    .trim();
}

function normalizeUnitDisplay(value: string) {
  return value.trim().replace(/Ω/g, "Ω").replace(/μ/g, "µ");
}

export function canonicalizeUnitExpression(rawUnit: string | undefined): UnitExpression | undefined {
  if (!rawUnit) return undefined;
  const display = rawUnit.trim();
  const text = normalizeUnitText(display)
    .replace(/^(?:unit|units|measured in|called)\s+/, "")
    .replace(/\bcalled\b.+$/g, " ")
    .replace(/[(),.;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || /^(?:is|are|give|gives|so|then|from|with|using|and|but)$/.test(text)) {
    return undefined;
  }

  const factors = parseUnitFactors(text);
  if (factors.length === 0) return undefined;
  const canonical = factors
    .sort((left, right) => left.unit.localeCompare(right.unit))
    .map((factor) => `${factor.unit}${factor.exponent === 1 ? "" : `^${factor.exponent}`}`)
    .join("*");
  return {
    canonical,
    display,
    factors,
  };
}

export function unitExpressionsEqual(
  left: string | undefined,
  right: string | undefined
): boolean {
  const leftUnit = canonicalizeUnitExpression(left);
  const rightUnit = canonicalizeUnitExpression(right);
  if (!leftUnit || !rightUnit) return false;
  return leftUnit.canonical === rightUnit.canonical;
}

export function canonicalizeConditionText(value: string | undefined): string {
  if (!value) return "";
  return normalizeConceptText(value)
    .replace(/\b(?:must|should|needs? to|has to|is valid when|valid when|condition|applicability|applies when)\b/g, " ")
    .replace(/\b(?:perpendicular to|at a right angle to|meets? .+? at a right angle)\b/g, " perpendicular right angle ")
    .replace(/\b(?:not a slanted side|not slanted|rather than slanted)\b/g, " perpendicular right angle ")
    .replace(/\b(?:height|perpendicular height)\b/g, " height ")
    .replace(/\b(?:base)\b/g, " base ")
    .replace(/\s+/g, " ")
    .trim();
}

export function conditionTextMatches(haystack: string, needle: string): boolean {
  const normalizedHaystack = canonicalizeConditionText(haystack);
  const normalizedNeedle = canonicalizeConditionText(needle);
  if (!normalizedHaystack || !normalizedNeedle) return false;
  if (normalizedHaystack.includes(normalizedNeedle) || normalizedNeedle.includes(normalizedHaystack)) {
    return true;
  }
  return semanticTextMatches(normalizedHaystack, normalizedNeedle);
}

export function findMentionedCanonicalConcepts(
  text: string,
  scope?: { subjectId?: string; topicId?: string }
): CanonicalConcept[] {
  const normalized = ` ${singularizeConcept(normalizeConceptText(text))} `;
  const matches = CONTROLLED_CONCEPTS.filter((entry) => {
    const subjectMatches =
      !entry.subjectIds || !scope?.subjectId || entry.subjectIds.includes(scope.subjectId);
    const topicMatches =
      !entry.topicIds || !scope?.topicId || entry.topicIds.includes(scope.topicId);
    return (
      subjectMatches &&
      topicMatches &&
      entry.aliases.some((alias) => {
        const aliasText = singularizeConcept(normalizeConceptText(alias));
        return aliasText.length > 0 && normalized.includes(` ${aliasText} `);
      })
    );
  });

  return matches.map((entry) => ({
    id: entry.id,
    label: entry.label,
    aliases: entry.aliases,
  }));
}

export function makeSemanticComponent(input: SemanticComponent): SemanticComponent {
  return {
    ...input,
    constraints: input.constraints?.filter(Boolean),
  };
}

export function normalizeConceptText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/π/g, "pi")
    .replace(/[×]/g, " x ")
    .replace(/[÷]/g, " / ")
    .replace(/[^a-z0-9%/²³_:+\-=\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function semanticTextMatches(haystack: string, needle: string): boolean {
  const haystackTokens = new Set(toSemanticTokens(haystack));
  const needleTokens = toSemanticTokens(needle);
  if (needleTokens.length === 0) return false;
  const matched = needleTokens.filter((token) => haystackTokens.has(token));
  if (needleTokens.length <= 2) return matched.length === needleTokens.length;
  return matched.length >= Math.max(2, Math.ceil(needleTokens.length * 0.65));
}

export function toSemanticTokens(value: string): string[] {
  const synonymized = normalizeConceptText(value)
    .replace(/\baffects?\b/g, " affect ")
    .replace(/\bchanges?\b/g, " affect ")
    .replace(/\bturns?\b/g, " affect ")
    .replace(/\bcarry\b|\bcarries\b|\btransports?\b/g, " transport ")
    .replace(/\buseful\b|\bused\b|\buses\b/g, " use ")
    .replace(/\bhelps?\b/g, " help ")
    .replace(/\bchance\b|\blikelihood\b/g, " probability ")
    .replace(/\bmainly\b/g, " main ")
    .replace(/\bsummar(?:y|ise|ize|ises|izes)\b/g, " summary ");
  return uniqueStrings(
    synonymized
      .split(" ")
      .map((token) => singularizeConcept(token))
      .filter((token) => token.length > 2 && !SEMANTIC_STOPWORDS.has(token))
  );
}

function constraintsSatisfied(constraints: string[], evidence: SemanticComponent) {
  if (constraints.length === 0) return true;
  const text = `${evidence.text ?? ""} ${evidence.relation ?? ""} ${evidence.object ?? ""} ${
    evidence.concept?.aliases?.join(" ") ?? ""
  }`;
  return constraints.every((constraint) => {
    const normalized = normalizeConceptText(constraint);
    if (normalized === "kinds mentioned") {
      return /\b(?:common|proper|types?|kinds?)\b/i.test(text);
    }
    if (normalized === "inputs") {
      return /\b(?:inputs?|uses?|using|from|reactants?|materials?|light energy|carbon dioxide|water|oxygen|glucose)\b/i.test(
        text
      );
    }
    return semanticTextMatches(text, constraint);
  });
}

function findControlledConcept(
  normalized: string,
  scope?: { subjectId?: string; topicId?: string }
): ConceptAliasEntry | undefined {
  return CONTROLLED_CONCEPTS.find((entry) => {
    const subjectMatches =
      !entry.subjectIds || !scope?.subjectId || entry.subjectIds.includes(scope.subjectId);
    const topicMatches =
      !entry.topicIds || !scope?.topicId || entry.topicIds.includes(scope.topicId);
    return (
      subjectMatches &&
      topicMatches &&
      entry.aliases.some((alias) => singularizeConcept(normalizeConceptText(alias)) === normalized)
    );
  });
}

function controlledConceptPrefix(cleaned: string): string | undefined {
  const relationPrefix = cleaned.match(
    /^(.+?)\s+(?:compares?|uses?|requires?|needs?|shows?|describes?|explains?|means?|refers to|is|are|has|have|measured in|unit|units)\b/
  );
  if (!relationPrefix) return undefined;
  const prefix = singularizeConcept((relationPrefix[1] ?? "").trim());
  return findControlledConcept(prefix)?.aliases[0];
}

function controlledConceptHead(
  cleaned: string,
  facet?: SemanticFacet
): string | undefined {
  if (facet && !["DEFINITION", "UNIT", "CONDITION", "PROCESS"].includes(facet)) {
    return undefined;
  }
  const singularCleaned = singularizeConcept(cleaned);
  return CONTROLLED_CONCEPTS.find((entry) =>
    entry.aliases.some((alias) => {
      const normalizedAlias = singularizeConcept(normalizeConceptText(alias));
      return (
        normalizedAlias.length > 0 &&
        singularCleaned !== normalizedAlias &&
        singularCleaned.startsWith(`${normalizedAlias} `)
      );
    })
  )?.aliases[0];
}

function normalizeUnitText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[ΩΩ]/g, " ohm ")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/\bper\b/g, " / ")
    .replace(/[÷]/g, "/")
    .replace(/[×*]/g, " ")
    .replace(/\bcubic\s+(?:metres?|meters?|m)\b/g, "m^3")
    .replace(/\bsquare\s+(?:metres?|meters?|m)\b/g, "m^2")
    .replace(/\b(?:metres?|meters?|m)\s+squared\b/g, "m^2")
    .replace(/\bseconds?\s+squared\b/g, "s^2")
    .replace(/\bmetres?\b|\bmeters?\b/g, "m")
    .replace(/\bkilograms?\b/g, "kg")
    .replace(/\bgrams?\b/g, "g")
    .replace(/\bseconds?\b/g, "s")
    .replace(/\bnewtons?\b/g, "n")
    .replace(/\bvolts?\b/g, "v")
    .replace(/\bamperes?\b|\bamps?\b/g, "a")
    .replace(/\bohms?\b/g, "ohm")
    .replace(/\bwatts?\b/g, "w")
    .replace(/\bpascals?\b/g, "pa")
    .replace(/\bpercent\b/g, "percent")
    .replace(/\bm([23])\b/g, "m^$1")
    .replace(/\bs([23])\b/g, "s^$1")
    .replace(/\s+/g, " ")
    .trim();
}

// Extracting a unit from a sentence can ignore prose. Removing that suffix
// from a symbol definition requires every token to belong to the unit.
export function isCompleteUnitExpression(value: string) {
  return normalizeUnitText(value).split("/").every(side =>
    side.trim().split(/\s+/).every(token => {
      const match = token.match(/^([a-z%]+)(?:\^?-?\d+)?$/);
      return !!match && isKnownUnit(match[1]);
    })
  );
}

function parseUnitFactors(text: string): UnitFactor[] {
  const factors = new Map<string, number>();
  const [numerator, ...denominators] = text.split(/\s*\/\s*/);
  addUnitTokens(factors, numerator ?? "", 1);
  for (const denominator of denominators) {
    addUnitTokens(factors, denominator, -1);
  }
  return [...factors.entries()]
    .filter(([, exponent]) => exponent !== 0)
    .map(([unit, exponent]) => ({ unit, exponent }));
}

function addUnitTokens(factors: Map<string, number>, text: string, sign: 1 | -1) {
  const rawTokens = text.split(/\s+/).filter(Boolean);
  for (const rawToken of rawTokens) {
    const token = rawToken.trim();
    if (!token) continue;
    if (
      /^(?:the|an|in|of|for|when|if|and|or)$/.test(token) ||
      (token === "a" && rawTokens.length > 1)
    ) {
      continue;
    }
    const match = token.match(/^([a-z%]+)(?:\^?(-?\d+))?$/);
    if (!match) continue;
    const unit = match[1] ?? "";
    if (!isKnownUnit(unit)) continue;
    const exponent = Number(match[2] ?? "1") * sign;
    factors.set(unit, (factors.get(unit) ?? 0) + exponent);
  }
}

function isKnownUnit(unit: string): boolean {
  return /^(?:m|s|kg|g|n|v|a|ohm|w|pa|percent|ngn|naira|pound|dollar)$/.test(unit);
}

function singularizeConcept(value: string): string {
  return value
    .split(" ")
    .map((token) => singularizeToken(token))
    .join(" ")
    .trim();
}

function singularizeToken(token: string): string {
  if (/^(?:physics|mathematics|series|species|news)$/.test(token)) return token;
  if (token.length > 4 && token.endsWith("ies")) return `${token.slice(0, -3)}y`;
  if (token.length > 3 && token.endsWith("s")) return token.slice(0, -1);
  return token;
}

function slugify(value: string): string {
  return normalizeConceptText(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function toTitleCase(value: string): string {
  return value.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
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
  "use",
  "simple",
  "term",
  "terms",
  "question",
  "card",
  "note",
  "source",
  "sources",
  "mathematics",
  "physics",
  "chemistry",
  "biology",
  "english",
]);
