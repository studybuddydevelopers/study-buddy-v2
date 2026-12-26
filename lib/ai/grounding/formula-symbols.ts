import type { AuthorizedEvidenceChunk, EvidenceCapability, FormulaCapability, SymbolCapability } from "./capabilities/types";
import { canonicalizeConcept, canonicalizeUnitExpression, unitMappingsForComponent } from "./semantic-concepts";

// This vocabulary identifies quantities. It is never a source of definitions,
// measurements or citations. IDs are independent of the lesson's database IDs.
type Context = Pick<AuthorizedEvidenceChunk, "subjectName" | "topicTitle">;
type Signature = {
  id: string;
  names: string[];
  expressions: string[];
  symbols: Record<string, string>;
};

const signatures: Signature[] = [
  {
    id: "physics.mechanics.newtons_second_law",
    names: ["force", "newtons-second-law", "newton-s-second-law"],
    expressions: ["F=m*a", "F=a*m"],
    symbols: { F: "force", m: "mass", a: "acceleration" },
  },
  {
    id: "physics.electricity.electric_power",
    names: ["power", "electric-power"],
    expressions: ["P=V*I", "P=I*V"],
    symbols: { P: "power", V: "voltage", I: "current" },
  },
  {
    id: "physics.electricity.ohms_law",
    names: ["ohm's law", "ohms-law", "ohm-s-law"],
    expressions: ["V=I*R", "V=R*I"],
    symbols: { V: "voltage", I: "current", R: "resistance" },
  },
  {
    id: "physics.mechanics.pressure_from_force",
    names: ["pressure"],
    expressions: ["P=F/A"],
    symbols: { P: "pressure", F: "force", A: "area" },
  },
  {
    id: "physics.waves.wave_speed",
    names: ["wave-speed"],
    expressions: ["v=f*λ", "v=λ*f"],
    symbols: { v: "speed", f: "frequency", λ: "wavelength" },
  },
];

const contexts: Record<string, Record<string, string>> = {
  "mathematics.logic": { F: "false" },
  "mathematics.geometry": { m: "gradient" },
  "physics.temperature": { F: "fahrenheit" },
};

function scopeKey({ subjectName, topicTitle }: Context): string | undefined {
  const subject = subjectName?.trim().toLowerCase();
  const topic = topicTitle?.trim().toLowerCase().replace(/^coordinate geometry$/, "geometry");
  if (!subject || !topic) return;
  const key = subject + "." + topic;
  if (Object.hasOwn(contexts, key) || signatures.some(s => s.id.startsWith(key + "."))) return key;
}

function expressionSignature(expression: string) {
  const key = expression.replace(/\s+/g, "").replace(/[×x·]/g, "*").replace(/÷/g, "/");
  return signatures.find(s => s.expressions.some(e => e === key || e.replace("*", "") === key));
}

export function formulaTarget(expression?: string) {
  return expression && expressionSignature(expression)?.names[0];
}

export function expandSymbolProduct(left: string, right: string) {
  // Do not split arbitrary identifiers or unit names into single letters.
  if (!/^[A-Za-zλ]{2}$/.test(right) || !expressionSignature(left + "=" + right)) return right;
  return right[0] + " x " + right[1];
}

export function requestedSymbolQuantity(display: string, name: string, expression?: string) {
  const key = name.toLowerCase().replace(/['’]/g, "").replace(/\s+/g, "-");
  const signature = expression ? expressionSignature(expression) : signatures.find(s => s.names.includes(key));
  return signature && Object.hasOwn(signature.symbols, display) ? signature.symbols[display] : undefined;
}

// A consistency check only. Never infer, convert or render a unit from this table.
const knownDimensions: Record<string, string[]> = {
  force: ["n", "kg*m*s^-2"], mass: ["kg", "g"], acceleration: ["m*s^-2"],
  current: ["a"], voltage: ["v"], resistance: ["ohm"], power: ["w"], pressure: ["pa"],
};

export type SymbolBinding = {
  display: string;
  conceptId: string;
  quantityId: string;
  unit?: string;
};

export type FormulaIdentity = {
  formulaId?: string;
  display: string;
  subjectId: string;
  topicId?: string;
  symbols: SymbolBinding[];
  ambiguousSymbols: string[];
};

function meaningOf(definition: SymbolCapability) {
  if (definition.polarity !== "POSITIVE" || !definition.meaning || /^measured in /i.test(definition.meaning)) return;
  return definition.semanticComponents?.find(c => c.kind === "SYMBOL")?.concept?.baseConcept;
}

function binding(display: string, quantityId: string, scope: string): SymbolBinding {
  return { display, quantityId, conceptId: scope + "." + quantityId.replace(/^concept:/, "").replaceAll("-", "_") };
}

export function bindEvidenceSymbols(evidence: EvidenceCapability, chunk: AuthorizedEvidenceChunk) {
  const scope = scopeKey(chunk);
  for (const definition of evidence.symbolDefinitions) {
    if (definition.formulaContext || !scope) continue;
    const display = definition.symbol.display;
    const meaning = meaningOf(definition);
    const known = contexts[scope]?.[display] ?? signatures.find(s =>
      s.id.startsWith(scope + ".") && s.symbols[display] && canonicalizeConcept(s.symbols[display]).id === meaning
    )?.symbols[display];
    if (meaning && known && canonicalizeConcept(known).id === meaning) {
      definition.binding = binding(display, meaning, scope);
    }
  }
  for (const formula of evidence.formulas) {
    const signature = expressionSignature(formula.expression);
    const namespace = signature?.id.slice(0, signature.id.lastIndexOf("."));
    // A broad subject can include applied examples from another discipline.
    // Only an identified, competing meaning overrides an equation signature.
    const incompatible = signature && scope && scope !== namespace;
    const identity: FormulaIdentity = {
      formulaId: incompatible ? undefined : signature?.id,
      display: formula.displayExpression ?? formula.expression,
      subjectId: evidence.subjectId, topicId: evidence.topicId,
      symbols: [], ambiguousSymbols: [],
    };
    formula.identity = identity;
    for (const { display } of formula.symbols) {
      const linked = evidence.symbolDefinitions.filter(d => d.symbol.display === display &&
        (d.formulaContext ? d.formulaContext.formulaCapabilityId === formula.id : evidence.formulas.length === 1));
      const meanings = new Set(linked.map(meaningOf).filter((id): id is string => !!id));
      const expected = signature?.symbols[display];
      if (expected) meanings.add(canonicalizeConcept(expected).id);
      if (incompatible || meanings.size > 1) {
        identity.ambiguousSymbols.push(display);
        continue;
      }
      const [quantity] = meanings;
      if (!quantity) continue;
      const resolved = binding(display, quantity, namespace ?? scope ?? "lesson." + formula.id);
      for (const definition of linked) {
        if (definition.polarity !== "POSITIVE") continue;
        definition.binding = resolved;
        for (const component of definition.semanticComponents ?? []) {
          if (component.kind === "UNIT") component.boundQuantity = quantity;
        }
      }
      const units = new Map<string, string>();
      for (const source of [...linked, ...evidence.conceptDefinitions]) {
        if (source.polarity !== "POSITIVE" || (source.formulaContext && source.formulaContext.formulaCapabilityId !== formula.id)) continue;
        for (const component of source.semanticComponents ?? []) {
          for (const pair of unitMappingsForComponent(component)) {
            if (canonicalizeConcept(pair.quantity).id !== quantity) continue;
            units.set(canonicalizeUnitExpression(pair.unit)?.canonical ?? pair.unit, pair.unit);
          }
        }
      }
      const [unit] = units.values();
      const canonical = canonicalizeUnitExpression(unit)?.canonical;
      if (units.size > 1 || (signature && canonical && knownDimensions[quantity] &&
          !knownDimensions[quantity].includes(canonical))) {
        identity.ambiguousSymbols.push(display);
        continue;
      }
      if (unit) resolved.unit = unit;
      identity.symbols.push(resolved);
    }
  }
}

export function formulaBinding(formula: FormulaCapability, display: string) {
  return formula.identity?.symbols.find(item => item.display === display);
}

// Normalized arithmetic tokens may only refer to one original spelling.
export function formulaSymbolQuantityConcepts(symbol: string, formula: FormulaCapability): string[] {
  const occurrences = formula.symbols.filter(s => s.normalized === symbol.toLowerCase());
  if (occurrences.length !== 1) return [];
  const display = occurrences[0].display;
  if (formula.identity?.ambiguousSymbols.includes(display)) return [];
  const bound = formulaBinding(formula, display);
  if (bound) return [bound.quantityId];
  if (formula.outputQuantity === symbol && formula.canonicalConcept) return [formula.canonicalConcept.id];
  return [];
}
