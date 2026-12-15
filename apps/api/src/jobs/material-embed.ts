// Job `material.embed` (BE-ING-06): split the confirmed material's text into ~500-token chunks
// with page numbers, embed them with Voyage, tag each chunk with the topic's objective ids
// (CLASSIFY model) and store them in `material_chunks`. Idempotent: replaces the material's
// chunks and sets `materials.embedded_at`; an embedded material is skipped.
import { isAiError, tagChunkObjectives } from '@tutoria/ai';
import { withServiceRole, type ServiceScope } from '@tutoria/db/service';
import { sql } from 'kysely';
import { safeErrorFields } from '../lib/logger.ts';
import { chunkPages, mapLimit } from './chunking.ts';
import {
  assertAiConsents,
  classifyFailure,
  isTransientAiError,
  MaterialJobData,
  type JobAttempt,
  type JobDeps,
} from './common.ts';

const EMBED_BATCH = 64;
const TAG_CONCURRENCY = 4;

function vectorLiteral(values: readonly number[]): string {
  return `[${values.join(',')}]`;
}

export async function runMaterialEmbed(
  deps: JobDeps,
  data: unknown,
  attempt: JobAttempt,
): Promise<void> {
  const parsed = MaterialJobData.safeParse(data);
  if (!parsed.success) {
    deps.logger.error('material.embed invalid job data');
    return;
  }
  const { materialId, familyId } = parsed.data;
  const scope: ServiceScope = { actor: 'worker', familyId, reason: 'material.embed' };
  const log = { familyId, materialId, attempt: attempt.retryCount };

  const material = await withServiceRole(deps.db, scope, (tx) =>
    tx
      .selectFrom('materials')
      .select(['id', 'student_id', 'topic_id'])
      .where('id', '=', materialId)
      .where('family_id', '=', familyId)
      .where('status', '=', 'ready')
      .where('embedded_at', 'is', null)
      .executeTakeFirst(),
  );
  if (!material) {
    deps.logger.info(log, 'material.embed skipped (not ready or already embedded)');
    return;
  }
  const studentId = material.student_id;
  const ids = { familyId, studentId };
  const signal = attempt.signal === undefined ? {} : { signal: attempt.signal };

  try {
    await assertAiConsents(deps.db, familyId, studentId);
    const { pages, objectives } = await withServiceRole(deps.db, scope, async (tx) => ({
      pages: await tx
        .selectFrom('material_pages')
        .select(['page_number', 'ocr_text'])
        .where('material_id', '=', materialId)
        .where('family_id', '=', familyId)
        .execute(),
      objectives:
        material.topic_id === null
          ? []
          : await tx
              .selectFrom('learning_objectives')
              .select(['id', 'title'])
              .where('topic_id', '=', material.topic_id)
              .where('family_id', '=', familyId)
              .orderBy('position')
              .execute(),
    }));

    const chunks = chunkPages(pages.map((p) => ({ pageNumber: p.page_number, text: p.ocr_text })));
    const vectors: number[][] = [];
    for (let i = 0; i < chunks.length; i += EMBED_BATCH) {
      const batch = chunks.slice(i, i + EMBED_BATCH);
      vectors.push(
        ...(await deps.embedder.embed({
          ...ids,
          texts: batch.map((c) => c.content),
          inputType: 'document',
          ...signal,
        })),
      );
    }
    const tags = await mapLimit(chunks, TAG_CONCURRENCY, async (chunk) => {
      if (objectives.length === 0) return [];
      try {
        return await tagChunkObjectives(deps.ai, {
          ...ids,
          chunk: chunk.content,
          objectives,
          ...signal,
        });
      } catch (err) {
        // Tags only narrow retrieval: an unusable answer leaves the chunk untagged. Budget and
        // transient errors still fail/retry the job.
        if (isAiError(err) && err.code !== 'AI_BUDGET_EXCEEDED' && !isTransientAiError(err)) {
          deps.logger.warn({ ...log, errorKind: err.kind }, 'material.embed chunk untagged');
          return [];
        }
        throw err;
      }
    });

    await withServiceRole(deps.db, scope, async (tx) => {
      await tx
        .deleteFrom('material_chunks')
        .where('material_id', '=', materialId)
        .where('family_id', '=', familyId)
        .execute();
      if (chunks.length > 0) {
        await tx
          .insertInto('material_chunks')
          .values(
            chunks.map((c, i) => ({
              family_id: familyId,
              student_id: studentId,
              material_id: materialId,
              page_number: c.pageNumber,
              content: c.content,
              embedding: sql<string>`${vectorLiteral(vectors[i] ?? [])}::extensions.vector`,
              objective_ids: tags[i] ?? [],
            })),
          )
          .execute();
      }
      await tx
        .updateTable('materials')
        .set({ embedded_at: deps.now(), error: null })
        .where('id', '=', materialId)
        .where('family_id', '=', familyId)
        .execute();
    });
    deps.logger.info({ ...log, chunks: chunks.length }, 'material.embed done');
  } catch (err) {
    const decision = classifyFailure(err, attempt);
    if (decision.retry) {
      deps.logger.warn(
        { ...log, code: decision.code, ...safeErrorFields(err) },
        'material.embed retry',
      );
      throw err;
    }
    // The material stays `ready` (usable without retrieval); `error` explains the gap.
    await withServiceRole(deps.db, scope, (tx) =>
      tx
        .updateTable('materials')
        .set({ error: decision.code })
        .where('id', '=', materialId)
        .where('family_id', '=', familyId)
        .where('embedded_at', 'is', null)
        .execute(),
    );
    deps.logger.warn(
      { ...log, code: decision.code, ...safeErrorFields(err) },
      'material.embed failed',
    );
  }
}
