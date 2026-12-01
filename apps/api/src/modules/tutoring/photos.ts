// Photo answers (§6.1 `photo` input). The upload itself goes through `POST /v1/uploads`
// (purpose `answer_photo`); the tutor only needs a short-lived signed read URL for the LLM
// grader. Behind an interface so tests can use a fake.
import type { AnswerPhotoResolver } from '../uploads/privileged/answer-photos.ts';

/**
 * Signed read URL (valid ≤ 10 minutes, CLAUDE.md) of an upload that belongs to this family and
 * student, plus its storage path for `answers.photo_path`; null when unknown or not ready.
 * Default implementation: `uploadsPhotoResolver` (uploads table + Storage).
 */
export type TutorPhotoResolver = AnswerPhotoResolver;
