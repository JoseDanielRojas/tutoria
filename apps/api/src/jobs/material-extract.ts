// Job `material.extract` (BE-ING-02, BE-ING-03, BE-ING-04, BE-ING-07): per material, extract
// every page with the EXTRACT model, combine the results, match the student's existing topics
// and leave the material `needs_confirmation`. Idempotent: only `uploaded`/`processing`
// materials are processed, so a re-delivered job is a no-op.
import {
  extractPage,
  isAiError,
  type CurriculumTemplate,
  type ExtractionResult,
  type PageSource,
} from '@tutoria/ai';
import type { MaterialDetection, MaterialProposal } from '@tutoria/contracts';
import { withServiceRole, type ServiceScope } from '@tutoria/db/service';
import { safeErrorFields } from '../lib/logger.ts';
import { contentTypeOfPath } from '../modules/materials/paths.ts';
import { cosineSimilarity, mapLimit } from './chunking.ts';
import {
  assertAiConsents,
  classifyFailure,
  JobFailure,
  MaterialJobData,
  type JobAttempt,
  type JobDeps,
} from './common.ts';
import { buildDetection, normalizeTitle, type PageExtraction } from './material-detection.ts';

/** BE-ING-04: an existing topic this similar to the detected title is proposed. */
export const TOPIC_MATCH_THRESHOLD = 0.85;
/** Pages extracted in parallel (BE-ING-04 target: ≤ 20 s per photo p90). */
const PAGE_CONCURRENCY = 3;
const MAX_TEMPLATE_TOPICS = 40;

interface PageToExtract {
  pageNumber: number;
  path: string;
  uploadPath: string | null;
}

/** The page object, moved from its upload path first if the API could not move it. */
async function ensurePageObject(deps: JobDeps, page: PageToExtract): Promise<void> {
  if (await deps.storage.stat(page.path)) return;
  if (page.uploadPath !== null && (await deps.storage.stat(page.uploadPath))) {
    await deps.storage.move(page.uploadPath, page.path);
    return;
  }
  throw new JobFailure('UPLOAD_MISSING');
}

async function pageSource(deps: JobDeps, page: PageToExtract): Promise<PageSource> {
  await ensurePageObject(deps, page);
  const data = Buffer.from(await deps.storage.download(page.path)).toString('base64');
  const type = contentTypeOfPath(page.path);
  switch (type) {
    case 'image/jpeg':
    case 'image/png':
    case 'image/webp':
      return { kind: 'image_base64', mediaType: type, data };
    case 'application/pdf':
      return { kind: 'pdf_base64', data };
    default:
      throw new JobFailure('UPLOAD_MISSING');
  }
}

async function proposeTopic(
  deps: JobDeps,
  ids: { familyId: string; studentId: string },
  detection: Omit<MaterialDetection, 'proposal'>,
  topics: ReadonlyArray<{ id: string; title: string }>,
  signal: AbortSignal | undefined,
): Promise<MaterialProposal> {
  if (detection.subjectId === null || topics.length === 0) return { action: 'new_topic' };
  const wanted = normalizeTitle(detection.topicTitle);
  const exact = topics.find((t) => normalizeTitle(t.title) === wanted);
  if (exact) return { action: 'existing_topic', topicId: exact.id, similarity: 1 };
  try {
    const [target, ...candidates] = await deps.embedder.embed({
      familyId: ids.familyId,
      studentId: ids.studentId,
      texts: [detection.topicTitle, ...topics.map((t) => t.title)],
      inputType: 'document',
      ...(signal === undefined ? {} : { signal }),
    });
    let bestId: string | null = null;
    let bestSimilarity = -1;
    for (const [i, vector] of candidates.entries()) {
      const topic = topics[i];
      if (!target || !topic) continue;
      const similarity = cosineSimilarity(target, vector);
      if (similarity > bestSimilarity) {
        bestId = topic.id;
        bestSimilarity = similarity;
      }
    }
    if (bestId !== null && bestSimilarity >= TOPIC_MATCH_THRESHOLD) {
      return {
        action: 'existing_topic',
        topicId: bestId,
        similarity: Math.round(bestSimilarity * 1000) / 1000,
      };
    }
    return { action: 'new_topic' };
  } catch (err) {
    // The proposal is only a suggestion the user confirms: fall back to "new topic".
    if (!isAiError(err)) throw err;
    deps.logger.warn(
      { familyId: ids.familyId, errorKind: err.kind },
      'material.extract topic match skipped',
    );
    return { action: 'new_topic' };
  }
}

export async function runMaterialExtract(
  deps: JobDeps,
  data: unknown,
  attempt: JobAttempt,
): Promise<void> {
  const parsed = MaterialJobData.safeParse(data);
  if (!parsed.success) {
    deps.logger.error('material.extract invalid job data');
    return;
  }
  const { materialId, familyId } = parsed.data;
  const scope: ServiceScope = { actor: 'worker', familyId, reason: 'material.extract' };
  const log = { familyId, materialId, attempt: attempt.retryCount };

  const material = await withServiceRole(deps.db, scope, (tx) =>
    tx
      .updateTable('materials')
      .set({ status: 'processing', error: null })
      .where('id', '=', materialId)
      .where('family_id', '=', familyId)
      .where('status', 'in', ['uploaded', 'processing'])
      .returning(['id', 'student_id', 'subject_id'])
      .executeTakeFirst(),
  );
  if (!material) {
    deps.logger.info(log, 'material.extract skipped (not pending)');
    return;
  }
  const studentId = material.student_id;
  const started = Date.now();

  try {
    await assertAiConsents(deps.db, familyId, studentId);
    const ctx = await withServiceRole(deps.db, scope, async (tx) => {
      const pages = await tx
        .selectFrom('material_pages as p')
        .leftJoin('uploads as u', (j) =>
          j
            .onRef('u.material_id', '=', 'p.material_id')
            .onRef('u.page_number', '=', 'p.page_number'),
        )
        .select(['p.page_number', 'p.storage_path', 'u.storage_path as upload_path'])
        .where('p.material_id', '=', materialId)
        .where('p.family_id', '=', familyId)
        .orderBy('p.page_number')
        .execute();
      const student = await tx
        .selectFrom('students as s')
        .leftJoin('schools as sc', 'sc.id', 's.school_id')
        .select(['s.grade', 'sc.country_code'])
        .where('s.id', '=', studentId)
        .where('s.family_id', '=', familyId)
        .executeTakeFirstOrThrow();
      const subjects = await tx
        .selectFrom('subjects')
        .select(['id', 'code', 'name_es'])
        .orderBy('code')
        .execute();
      const templateSubjects =
        material.subject_id !== null
          ? [material.subject_id]
          : (
              await tx
                .selectFrom('student_subjects')
                .select('subject_id')
                .distinct()
                .where('student_id', '=', studentId)
                .where('family_id', '=', familyId)
                .execute()
            ).map((e) => e.subject_id);
      // BE-ING-07: template curriculum for the student's country, grade and subject(s).
      const templateTopics =
        templateSubjects.length === 0
          ? []
          : await tx
              .selectFrom('template_topics')
              .select(['id', 'title'])
              .where('country_code', '=', student.country_code ?? 'CR')
              .where('grade', '=', student.grade)
              .where('subject_id', 'in', templateSubjects)
              .orderBy('position')
              .limit(MAX_TEMPLATE_TOPICS)
              .execute();
      const templateObjectives =
        templateTopics.length === 0
          ? []
          : await tx
              .selectFrom('template_objectives')
              .select(['id', 'title', 'template_topic_id'])
              .where(
                'template_topic_id',
                'in',
                templateTopics.map((t) => t.id),
              )
              .orderBy('position')
              .execute();
      const topics = await tx
        .selectFrom('topics')
        .select(['id', 'title', 'subject_id'])
        .where('student_id', '=', studentId)
        .where('family_id', '=', familyId)
        .execute();
      return { pages, subjects, templateTopics, templateObjectives, topics };
    });
    if (ctx.pages.length === 0) throw new JobFailure('UPLOAD_MISSING');

    const template: CurriculumTemplate | undefined =
      ctx.templateTopics.length === 0
        ? undefined
        : {
            topics: ctx.templateTopics.map((t) => ({
              id: t.id,
              title: t.title,
              objectives: ctx.templateObjectives
                .filter((o) => o.template_topic_id === t.id)
                .map((o) => ({ id: o.id, title: o.title })),
            })),
          };
    const subjects = ctx.subjects.map((s) => ({ code: s.code, name: s.name_es }));

    const extracted: PageExtraction[] = await mapLimit(ctx.pages, PAGE_CONCURRENCY, async (p) => {
      const source = await pageSource(deps, {
        pageNumber: p.page_number,
        path: p.storage_path,
        uploadPath: p.upload_path,
      });
      const result: ExtractionResult = await extractPage(deps.ai, {
        familyId,
        studentId,
        page: source,
        subjects,
        ...(template === undefined ? {} : { template }),
        ...(attempt.signal === undefined ? {} : { signal: attempt.signal }),
      });
      return { pageNumber: p.page_number, result };
    });

    const base = buildDetection({
      pages: extracted,
      subjects: ctx.subjects,
      hintSubjectId: material.subject_id,
      templateTopicIds: new Set(ctx.templateTopics.map((t) => t.id)),
      templateObjectiveIds: new Set(ctx.templateObjectives.map((o) => o.id)),
    });
    const proposal = await proposeTopic(
      deps,
      { familyId, studentId },
      base,
      ctx.topics.filter((t) => t.subject_id === base.subjectId),
      attempt.signal,
    );
    const detection: MaterialDetection = { ...base, proposal };

    await withServiceRole(deps.db, scope, async (tx) => {
      for (const p of extracted) {
        await tx
          .updateTable('material_pages')
          .set({ ocr_text: p.result.text, legibility: p.result.legibility })
          .where('material_id', '=', materialId)
          .where('family_id', '=', familyId)
          .where('page_number', '=', p.pageNumber)
          .execute();
      }
      await tx
        .updateTable('materials')
        .set({
          status: 'needs_confirmation',
          detection: JSON.stringify(detection),
          extracted_text: [...extracted]
            .sort((a, b) => a.pageNumber - b.pageNumber)
            .map((p) => p.result.text)
            .join('\n\n'),
          title: detection.topicTitle,
          subject_id: detection.subjectId,
          error: null,
        })
        .where('id', '=', materialId)
        .where('family_id', '=', familyId)
        .where('status', '=', 'processing')
        .execute();
    });
    deps.logger.info(
      {
        ...log,
        pages: extracted.length,
        warnings: detection.warnings,
        proposal: proposal.action,
        durationMs: Date.now() - started,
      },
      'material.extract done',
    );
  } catch (err) {
    const decision = classifyFailure(err, attempt);
    if (decision.retry) {
      deps.logger.warn(
        { ...log, code: decision.code, ...safeErrorFields(err) },
        'material.extract retry',
      );
      throw err;
    }
    await withServiceRole(deps.db, scope, (tx) =>
      tx
        .updateTable('materials')
        .set({ status: 'failed', error: decision.code })
        .where('id', '=', materialId)
        .where('family_id', '=', familyId)
        .where('status', 'in', ['uploaded', 'processing'])
        .execute(),
    );
    deps.logger.warn(
      { ...log, code: decision.code, ...safeErrorFields(err) },
      'material.extract failed',
    );
  }
}
