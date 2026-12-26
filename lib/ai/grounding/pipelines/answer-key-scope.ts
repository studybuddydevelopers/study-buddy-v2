import type { RetrievedChunk } from "@/lib/resources/retrieval/types";
import {
  detectFormulaConflicts,
  extractEvidenceCapability,
} from "../capabilities/evidence-capability-extractor";
import type { ConflictCapability, EvidenceCapability } from "../capabilities/types";
import type { RequestRequirements } from "../requirements/types";
import { paperNumbers, questionReferences, referencedExamYears } from "../requirements/request-requirement-extractor";
import type { ReviewedAnswerKeyFormula } from "./types";

export function partitionQuestionEvidence(
  candidates: RetrievedChunk[],
  request: RequestRequirements
) {
  const requested = request.questionReference;
  const eligible: RetrievedChunk[] = [];
  const excluded: RetrievedChunk[] = [];
  if (requested?.ambiguous) return { eligible, excluded, ambiguous: true };
  const matchingPapers = new Set<string>();
  for (const chunk of candidates) {
    if (chunk.subjectId !== request.subjectId || (request.topicId && chunk.topicId !== request.topicId)) {
      continue;
    }
    const document = [chunk.resourceTitle, chunk.title, chunk.content].join("\n");
    const numbers = new Set(questionReferences(document).map(ref => ref.number));
    if (chunk.questionNumber) {
      numbers.add(chunk.questionNumber.trim().toLowerCase().replace(/\s*\(([a-z])\)$/, "$1"));
    }
    const papers = paperNumbers(document);
    const examSource = /\bpast\s+(?:exams?|papers?|questions?)\b/i.test(document) ||
      (chunk.chunkType === "WORKED_SOLUTION" && papers.size > 0);
    const isKey = examSource || chunk.chunkType === "MARK_SCHEME" ||
      chunk.chunkType === "PAST_QUESTION" || chunk.sourceKind === "LEGACY_PAST_QUESTION" ||
      (chunk.chunkType === "WORKED_SOLUTION" && numbers.size > 0) ||
      /\b(?:answer[\s-]*key|mark(?:ing)?[\s-]*scheme)\b|\banswer\s*:/i.test(document) ||
      (numbers.size > 0 && /\b(?:answer is|worked solution)\b/i.test(document));
    const years = new Set([
      ...([chunk.resourceTitle, chunk.title].join(" ").match(/\b(?:19|20)\d{2}\b/g) ?? []),
      ...referencedExamYears(chunk.content),
    ]);
    const matches = requested && numbers.size === 1 && numbers.has(requested.number) &&
      years.size <= 1 && (!requested.year || years.has(requested.year)) &&
      papers.size <= 1 && (!requested.paper || papers.has(requested.paper));
    if (isKey && !matches) {
      excluded.push(chunk);
    } else {
      if (isKey) matchingPapers.add(JSON.stringify([[...years][0], [...papers][0]]));
      eligible.push(chunk);
    }
  }
  // Keep competing keys for the same paper for conflict checks. Never
  // resolve distinct papers by rank, even if their printed answers agree.
  const ambiguous = matchingPapers.size > 1;
  return { eligible: ambiguous ? [] : eligible, excluded, ambiguous };
}

// A separate review of one expression may veto a conflicting lesson, never
// provide support. No excluded span or synthetic source label is returned.
export function reviewedFormulaConflicts(
  excluded: RetrievedChunk[],
  evidence: EvidenceCapability[],
  reviews: readonly ReviewedAnswerKeyFormula[] = []
): ConflictCapability[] {
  if (!reviews.length) return [];
  const conflicts: ConflictCapability[] = [];
  for (const chunk of excluded) {
    const linked = reviews.filter((entry) =>
      entry.reviewId.trim() && entry.resourceId === chunk.resourceId &&
      entry.resourceChunkId === chunk.id && entry.contentHash === chunk.contentHash &&
      entry.subjectId === chunk.subjectId && entry.topicId === chunk.topicId
    );
    if (!linked.length) continue;
    const key = extractEvidenceCapability({
      resourceChunkId: chunk.id, sourceLabel: "REVIEW_ONLY",
      subjectId: linked[0].subjectId, topicId: linked[0].topicId, content: chunk.content,
    });
    key.formulas = key.formulas.filter((formula) => linked.some((entry) =>
      entry.conceptId === formula.canonicalConcept?.id &&
      entry.normalizedExpression === formula.normalizedExpression
    ));
    if (!key.formulas.length) continue;
    for (const lesson of evidence) {
      if (lesson.subjectId !== key.subjectId || lesson.topicId !== key.topicId) continue;
      for (const conflict of detectFormulaConflicts([lesson, key])) {
        if (conflict.resourceChunkIds.length !== 2) continue;
        conflicts.push({
          ...conflict,
          id: `review-conflict-${conflicts.length + 1}`,
          sourceLabels: [lesson.sourceLabel],
          evidenceSpans: [conflict.evidenceSpans[0]],
        });
      }
    }
  }
  return conflicts;
}
