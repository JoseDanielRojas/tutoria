// Photo answers (§6.1 `photo` input). Uploads (`POST /v1/uploads`) and Storage live in another
// module; the tutor only needs a short-lived signed read URL for the LLM grader. Behind an
// interface so tests use a fake and the pipeline has no Storage dependency.

export interface TutorPhotoResolver {
  /**
   * Signed read URL (valid ≤ 10 minutes, CLAUDE.md) of an upload that belongs to this family and
   * student, plus its storage path for `answers.photo_path`; null when unknown or not ready.
   */
  resolve(input: {
    familyId: string;
    studentId: string;
    uploadId: string;
  }): Promise<{ url: string; path: string } | null>;
}

/** Default until the uploads module lands: photo inputs are rejected with `VALIDATION`. */
export const noPhotos: TutorPhotoResolver = {
  resolve: () => Promise.resolve(null),
};
