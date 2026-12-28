import { MaterialDetection, MaterialErrorCode, type MaterialSummary } from '@tutoria/contracts';
import { sql } from 'kysely';
import type { Tx } from '../students/repo.ts';

export interface MaterialRow {
  id: string;
  student_id: string;
  kind: 'photo' | 'pdf' | 'document';
  status: 'uploaded' | 'processing' | 'needs_confirmation' | 'ready' | 'failed';
  subject_id: string | null;
  topic_id: string | null;
  title: string | null;
  error: string | null;
  detection: unknown;
  embedded_at: Date | null;
  created_at: Date;
  confirmed_at: Date | null;
  page_count: number;
}

/** Materials visible under the current claims (RLS), optionally filtered. */
export function selectMaterials(tx: Tx) {
  return tx
    .selectFrom('materials')
    .select([
      'materials.id',
      'materials.student_id',
      'materials.kind',
      'materials.status',
      'materials.subject_id',
      'materials.topic_id',
      'materials.title',
      'materials.error',
      'materials.detection',
      'materials.embedded_at',
      'materials.created_at',
      'materials.confirmed_at',
      sql<number>`(select count(*)::int from material_pages p where p.material_id = materials.id)`.as(
        'page_count',
      ),
    ]);
}

/** `materials.error` holds a `MaterialErrorCode`; anything else reads as `INTERNAL`. */
export function toErrorCode(value: string | null): MaterialErrorCode | null {
  if (value === null) return null;
  return MaterialErrorCode.safeParse(value).data ?? 'INTERNAL';
}

export function toSummary(row: MaterialRow): MaterialSummary {
  return {
    id: row.id,
    studentId: row.student_id,
    kind: row.kind,
    status: row.status,
    subjectId: row.subject_id,
    topicId: row.topic_id,
    title: row.title,
    error: toErrorCode(row.error),
    embedded: row.embedded_at !== null,
    pageCount: row.page_count,
    createdAt: row.created_at.toISOString(),
    confirmedAt: row.confirmed_at?.toISOString() ?? null,
  };
}

export function toDetection(value: unknown): MaterialDetection | null {
  return MaterialDetection.safeParse(value).data ?? null;
}

export interface PageRow {
  page_number: number;
  legibility: number | null;
  storage_path: string;
  upload_path: string | null;
}

/** Pages with the upload they came from (the object may still be at the upload path). */
export function selectPages(tx: Tx, materialId: string): Promise<PageRow[]> {
  return tx
    .selectFrom('material_pages as p')
    .leftJoin('uploads as u', (j) =>
      j.onRef('u.material_id', '=', 'p.material_id').onRef('u.page_number', '=', 'p.page_number'),
    )
    .select(['p.page_number', 'p.legibility', 'p.storage_path', 'u.storage_path as upload_path'])
    .where('p.material_id', '=', materialId)
    .orderBy('p.page_number')
    .execute();
}
