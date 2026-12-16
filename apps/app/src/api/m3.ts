import {
  ConfirmMaterialResponse,
  Material,
  MaterialList,
  StudentSubjectList,
  TopicDetail,
  TopicList,
  UploadTicket,
  type ConfirmMaterialRequest,
  type CreateMaterialRequest,
  type CreateUploadRequest,
} from '@tutoria/contracts';

import { logger, type Logger } from '@/lib/logger';

import type { ApiAuth, ApiClient } from './client';
import { createCaller } from './m1';

/** Who uploads: the guardian, or the student on a paired device (M03-R16). */
export type MaterialAuth = Extract<ApiAuth, 'guardian' | 'student'>;

/** `Idempotency-Key` (BE-X-08): 8-128 of `A-Z a-z 0-9 _ -`. */
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,128}$/;

const id = (value: string) => encodeURIComponent(value);

function idempotencyHeaders(key: string | undefined): Record<string, string> | undefined {
  if (key === undefined) return undefined;
  if (!IDEMPOTENCY_KEY.test(key)) throw new Error('Invalid idempotency key');
  return { 'Idempotency-Key': key };
}

export interface MaterialListOptions {
  /** Keyset: materials created before this `createdAt`. */
  before?: string;
  /** 1-100, the API's default is 50. */
  limit?: number;
}

/**
 * The M3 endpoints (BE-ING-01..05, M03-R07, M03-R08), each response parsed with its
 * `packages/contracts` schema (#14). Guardian and student call the same routes; `auth` says
 * which session sends the request. The signed `PUT` of a page goes straight to Storage and is
 * not here (`src/platform/upload`, task 3). Request bodies and signed URLs are never logged.
 */
export function createM3Api(client: ApiClient, log: Logger = logger) {
  const call = createCaller(client, log);

  return {
    /** `GET /v1/students/:id/subjects`: the subject hint and the review's subject choice. */
    listSubjects: (auth: MaterialAuth, studentId: string) =>
      call(
        { method: 'GET', path: `/v1/students/${id(studentId)}/subjects`, auth },
        StudentSubjectList,
      ),

    /** `POST /v1/uploads`: a signed ticket for one page (no file name is sent, DB-31). */
    createUpload: (auth: MaterialAuth, body: CreateUploadRequest) =>
      call({ method: 'POST', path: '/v1/uploads', auth, body }, UploadTicket),

    /** `POST /v1/materials`: the uploads become pages in the given order. */
    createMaterial: (auth: MaterialAuth, body: CreateMaterialRequest, idempotencyKey?: string) =>
      call(
        {
          method: 'POST',
          path: '/v1/materials',
          auth,
          body,
          headers: idempotencyHeaders(idempotencyKey),
        },
        Material,
      ),

    /** `GET /v1/materials/:id`: status, detection and the pages' signed URLs (≤ 10 min). */
    getMaterial: (auth: MaterialAuth, materialId: string) =>
      call({ method: 'GET', path: `/v1/materials/${id(materialId)}`, auth }, Material),

    /** `GET /v1/students/:id/materials`: newest first. */
    listMaterials: (auth: MaterialAuth, studentId: string, options: MaterialListOptions = {}) => {
      const query: Record<string, string> = {};
      if (options.before !== undefined) query.before = options.before;
      if (options.limit !== undefined) query.limit = String(options.limit);
      return call(
        {
          method: 'GET',
          path: `/v1/students/${id(studentId)}/materials`,
          auth,
          query: Object.keys(query).length > 0 ? query : undefined,
        },
        MaterialList,
      );
    },

    /** `POST /v1/materials/:id/confirm` (BE-ING-05): the guardian's corrected classification. */
    confirmMaterial: (materialId: string, body: ConfirmMaterialRequest, idempotencyKey?: string) =>
      call(
        {
          method: 'POST',
          path: `/v1/materials/${id(materialId)}/confirm`,
          auth: 'guardian',
          body,
          headers: idempotencyHeaders(idempotencyKey),
        },
        ConfirmMaterialResponse,
      ),

    /** `GET /v1/students/:id/topics`: topics for "Agregar a un tema existente". */
    listTopics: (studentId: string, subjectId?: string) =>
      call(
        {
          method: 'GET',
          path: `/v1/students/${id(studentId)}/topics`,
          auth: 'guardian',
          query: subjectId === undefined ? undefined : { subjectId },
        },
        TopicList,
      ),

    /** `GET /v1/topics/:id`: a topic with its pillars (guardian or student, M05 top bar). */
    getTopic: (topicId: string, auth: MaterialAuth = 'guardian') =>
      call({ method: 'GET', path: `/v1/topics/${id(topicId)}`, auth }, TopicDetail),
  };
}

export type M3Api = ReturnType<typeof createM3Api>;
