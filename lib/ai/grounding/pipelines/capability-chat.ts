import { AiGenerationFailureCode } from "@prisma/client";
import type { ChatModelProvider } from "@/lib/ai/chat/types";
import { buildSelectedEvidenceMetadata, type LabeledEvidence } from "../evidence";
import type { GroundedGenerationOutcome, GroundingAttemptDraft } from "../grounded-generation-service";
import { CapabilityGroundingPipeline } from "./capability-grounding-pipeline";
import type { CapabilityPipelineOptions, GroundingPipelineContext } from "./types";

// Translate the evaluator's richer result into the existing chat persistence
// contract. Never spread diagnostics or raw provider output into a chat.
export async function generateCapabilityChat(
  input: { context: GroundingPipelineContext; provider: ChatModelProvider },
  options: CapabilityPipelineOptions
): Promise<GroundedGenerationOutcome> {
  const now = options.now ?? Date.now;
  const started = now();
  let selected: LabeledEvidence[] = [];
  let configurationId: string | null = null;
  let selectedAt = started;
  const { context } = input;
  const result = await new CapabilityGroundingPipeline(options).generate({
    provider: input.provider,
    // An unclassified chat must not search the entire corpus.
    context: context.subjectId ? context : { ...context, retrievalResourceIds: [] },
    onSelection(items, id) {
      selected = items;
      configurationId = id;
      selectedAt = now();
    },
  });
  const trace = result.diagnostics;
  if (!trace?.answerabilityDecision || !trace.pipelineVersion || !trace.promptVersion || !trace.retrievalQuery) {
    return { kind: "FAILED", failureCode: result.kind === "FAILED"
      ? result.failureCode : AiGenerationFailureCode.INTERNAL_ERROR };
  }
  const decision = trace.answerabilityDecision;
  const supported = result.kind !== "INSUFFICIENT_CONTEXT" && decision.classification === "SUPPORTED";
  const attempt: GroundingAttemptDraft = {
    retrievalQuery: trace.retrievalQuery,
    embeddingConfigurationId: configurationId,
    sufficiencyStatus: supported ? "SUFFICIENT" : "INSUFFICIENT",
    sufficiencyReason: supported ? "SUPPORTED"
      : decision.refusalReason === "UNRESOLVED_CONFLICT" ? "POSSIBLE_CONFLICT"
      : decision.refusalReason === "UNSAFE_REQUEST" ? "USER_INSTRUCTION_CONFLICT"
      : selected.length ? "LOW_RELEVANCE" : "NO_RESULTS",
    confidence: supported ? "MEDIUM" : "LOW",
    selectedEvidenceMetadata: buildSelectedEvidenceMetadata(selected),
    groundingVersion: trace.pipelineVersion,
    promptVersion: trace.promptVersion,
    sufficiencyPolicyVersion: trace.pipelineVersion,
    retrievalDurationMs: selectedAt - started,
    generationDurationMs: now() - selectedAt,
  };
  if (result.kind === "FAILED") {
    return { kind: "FAILED", failureCode: result.failureCode, attempt };
  }
  if (result.kind === "INSUFFICIENT_CONTEXT") {
    return {
      kind: "INSUFFICIENT_CONTEXT", attempt, citations: [], insufficientContext: true,
      content: context.subjectId ? result.content : "Start a new chat and select a subject before asking this question.",
    };
  }

  const invalid = { kind: "FAILED", failureCode: AiGenerationFailureCode.INVALID_PROVIDER_RESPONSE, attempt } as const;
  const cited = new Map<string, LabeledEvidence>();
  for (const citation of result.citations) {
    const evidence = selected.find(item => item.sourceLabel === citation.sourceLabel);
    if (!evidence || evidence.chunk.id !== citation.resourceChunkId ||
        evidence.chunk.subjectId !== context.subjectId ||
        (context.topicId && evidence.chunk.topicId !== context.topicId) ||
        !citation.evidenceUnitIds.length ||
        !citation.evidenceUnitIds.every(id => decision.validatedEvidenceUnits.some(unit =>
          unit.id === id && unit.sourceLabel === citation.sourceLabel && unit.resourceChunkId === evidence.chunk.id
        ))) return invalid;
    cited.set(citation.sourceLabel, evidence);
  }
  if (!supported || !cited.size || !result.answerSegments.length ||
      result.answerSegments.some(segment =>
        !segment.sourceLabels.length || segment.sourceLabels.some(label => !cited.has(label))
      )) return invalid;
  return {
    kind: "COMPLETED", content: result.content, insufficientContext: false,
    provider: result.provider, model: result.model, usage: result.usage,
    answerSegments: result.answerSegments.map(({ text, sourceLabels }, index) => ({ index, text, sourceLabels })),
    citations: Array.from(cited, ([sourceLabel, evidence]) => ({ sourceLabel, evidence })),
    repairAttempted: trace.repairResult?.attempted ?? false,
    groundingValidation: undefined,
    attempt,
  };
}
