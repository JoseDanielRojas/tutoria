// Integration-test fixtures: a student's learning data written directly (superuser), plus a
// photo object in the in-memory storage, for privacy export/delete tests.
import { randomUUID } from 'node:crypto';
import type { Harness } from './harness.ts';
import type { JobDeps } from '../jobs/deps.ts';
import { BUCKETS, downloadIfExists, type Bucket } from '../lib/storage.ts';

export interface StudentData {
  subjectId: string;
  topicId: string;
  materialId: string;
  sessionId: string;
  photoPath: string;
}

export const PHOTO_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

export async function createSubject(h: Harness): Promise<string> {
  const row = await h.db
    .insertInto('subjects')
    .values({ code: `test-${randomUUID()}`, name_es: 'Matemáticas', name_en: 'Math' })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}

export async function seedStudentData(
  h: Harness,
  familyId: string,
  studentId: string,
): Promise<StudentData> {
  const subjectId = await createSubject(h);
  const topic = await h.db
    .insertInto('topics')
    .values({
      family_id: familyId,
      student_id: studentId,
      subject_id: subjectId,
      title: 'Fracciones',
      grade: 4,
      source: 'manual',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await h.db
    .insertInto('learning_objectives')
    .values({ family_id: familyId, topic_id: topic.id, title: 'Sumar fracciones' })
    .execute();
  const material = await h.db
    .insertInto('materials')
    .values({
      family_id: familyId,
      student_id: studentId,
      topic_id: topic.id,
      kind: 'photo',
      uploaded_by_role: 'guardian',
      extracted_text: 'texto extraído',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  const photoPath = `${familyId}/${material.id}/1.jpg`;
  await h.db
    .insertInto('material_pages')
    .values({
      family_id: familyId,
      material_id: material.id,
      page_number: 1,
      storage_path: `materials/${photoPath}`,
    })
    .execute();
  await h.db
    .insertInto('material_chunks')
    .values({ family_id: familyId, student_id: studentId, material_id: material.id, content: 'x' })
    .execute();
  h.storage.put(`${BUCKETS.materials}/${photoPath}`, PHOTO_BYTES, 'image/jpeg');
  const session = await h.db
    .insertInto('tutoring_sessions')
    .values({ family_id: familyId, student_id: studentId, topic_id: topic.id })
    .returning('id')
    .executeTakeFirstOrThrow();
  await h.db
    .insertInto('session_messages')
    .values({
      family_id: familyId,
      session_id: session.id,
      seq: 1,
      role: 'student',
      content: 'hola tutor',
      llm_content: JSON.stringify([{ type: 'text', text: 'raw' }]),
    })
    .execute();
  return {
    subjectId,
    topicId: topic.id,
    materialId: material.id,
    sessionId: session.id,
    photoPath,
  };
}

export function jobDeps(h: Harness): JobDeps {
  return { db: h.db, storage: h.storage, logger: h.api.logger, now: () => new Date(h.clock.now) };
}

/** Object bytes by bucket and key, or null (in-memory storage). */
export function getObject(h: Harness, bucket: Bucket, key: string): Promise<Uint8Array | null> {
  return downloadIfExists(h.storage, `${bucket}/${key}`);
}

/** Keys (without the bucket) under a prefix (in-memory storage). */
export async function listObjects(h: Harness, bucket: Bucket, prefix: string): Promise<string[]> {
  const paths = await h.storage.list(`${bucket}/${prefix}`);
  return paths.map((p) => p.slice(bucket.length + 1));
}
