// Local mirrors of the M1 student contract (JoseDanielRojas/tutoria#8, `packages/contracts/src/m1`).
// Task 1 replaces them with imports from `@tutoria/contracts` once #8 is merged.

/** Illustrated avatar set (`AVATAR_IDS`). Placeholders until the illustrations land. */
export const AVATAR_IDS = [
  'avatar-01',
  'avatar-02',
  'avatar-03',
  'avatar-04',
  'avatar-05',
  'avatar-06',
  'avatar-07',
  'avatar-08',
  'avatar-09',
  'avatar-10',
  'avatar-11',
  'avatar-12',
] as const;
export type AvatarId = (typeof AVATAR_IDS)[number];

/** Fixed interest list (`INTEREST_IDS`): each id picks the cover art, so the set is closed. */
export const INTEREST_IDS = [
  'soccer',
  'animals',
  'space',
  'dinosaurs',
  'music',
  'art',
  'video-games',
  'cooking',
  'nature',
  'robots',
  'dance',
  'superheroes',
] as const;
export type InterestId = (typeof INTEREST_IDS)[number];
export const MAX_STUDENT_INTERESTS = 3;

/** `interestOther` (DB-18): 1-40 characters, used only in the tutor's wording. */
export const INTEREST_OTHER_MAX = 40;
/** `schoolName` (DB `students.school_name`): 1-120 characters. */
export const SCHOOL_NAME_MAX = 120;
/** `GET /v1/schools?q=` needs at least this many characters. */
export const SCHOOL_QUERY_MIN = 2;

export interface SchoolSummary {
  id: string;
  name: string;
}

/** `GET /v1/schools?q=` (BE-AUTH-13). Rejects on network or server errors. */
export interface SchoolsApi {
  search(q: string): Promise<SchoolSummary[]>;
}

/** Until task 1 provides the API client: search always fails, so the guardian types the name. */
export const pendingSchoolsApi: SchoolsApi = {
  search: () => Promise.reject(new Error('Schools API not wired yet (M01 task 1)')),
};
