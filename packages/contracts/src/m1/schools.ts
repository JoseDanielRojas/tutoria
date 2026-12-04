// School catalog search (BE-AUTH-13, M01-R05). Contract change: reviewed by both developers.
import { z } from 'zod';
import { Id } from './common.ts';

/** `GET /v1/schools?q=` query: part of the school name, case- and accent-insensitive. */
export const SchoolSearchQuery = z.object({ q: z.string().trim().min(2).max(80) });
export type SchoolSearchQuery = z.infer<typeof SchoolSearchQuery>;

export const SchoolSummary = z.object({ id: Id, name: z.string() });
export type SchoolSummary = z.infer<typeof SchoolSummary>;

/** At most `SCHOOL_SEARCH_LIMIT` schools of the family's country, best matches first. */
export const SchoolSearchResponse = z.object({ schools: z.array(SchoolSummary) });
export type SchoolSearchResponse = z.infer<typeof SchoolSearchResponse>;

export const SCHOOL_SEARCH_LIMIT = 20;
