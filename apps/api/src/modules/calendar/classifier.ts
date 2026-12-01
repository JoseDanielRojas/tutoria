// BE-CAL-03 subject detection for synced events whose title names no known subject. The AI
// path goes through packages/ai (`classifySubject`, CLASSIFY model, budget + ai_usage there).
import { MIN_SUBJECT_CONFIDENCE, classifySubject, type AiClient } from '@tutoria/ai';

export interface EventSubjectClassifier {
  classify(input: {
    familyId: string;
    title: string;
    subjects: readonly { code: string; name: string }[];
  }): Promise<{ subjectCode: string | null; confidence: number }>;
}

/** Claude-backed classifier (the CLASSIFY model role in packages/ai/src/models.ts). */
export function aiEventClassifier(ai: AiClient): EventSubjectClassifier {
  return {
    async classify(input) {
      const result = await classifySubject(ai, {
        familyId: input.familyId,
        studentId: null,
        title: input.title,
        subjects: [...input.subjects],
      });
      return { subjectCode: result.subjectCode, confidence: result.confidence };
    },
  };
}

/** Subject code to use, or null when confidence is too low (the event stays `proposed`). */
export function acceptedSubject(result: { subjectCode: string | null; confidence: number }) {
  return result.subjectCode !== null && result.confidence >= MIN_SUBJECT_CONFIDENCE
    ? result.subjectCode
    : null;
}
