// Global subject catalog (BE-AUTH-14, M01-R05). Contract change: reviewed by both developers.
import { z } from 'zod';
import { Id } from './common.ts';

/** A global subject (`subjects` table). Labels for the UI are `nameEs` / `nameEn`. */
export const CatalogSubject = z.object({
  id: Id,
  code: z.string(),
  nameEs: z.string(),
  nameEn: z.string(),
  isLanguage: z.boolean(),
});
export type CatalogSubject = z.infer<typeof CatalogSubject>;

/** `GET /v1/subjects` response: every global subject, ordered by `nameEs`. */
export const SubjectCatalogResponse = z.object({ subjects: z.array(CatalogSubject) });
export type SubjectCatalogResponse = z.infer<typeof SubjectCatalogResponse>;
