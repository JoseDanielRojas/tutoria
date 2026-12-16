import type {
  ConfirmMaterialRequest,
  Material,
  MaterialStatus,
  MaterialSummary,
} from '@tutoria/contracts';
import {
  queryOptions,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';

import { appM3 } from '@/api/app';
import { dataOf } from '@/api/m1';
import type { M3Api, MaterialAuth } from '@/api/m3';

import { uploadQueue, type UploadQueue } from './upload-queue';

/** Query keys (design *Data flow*): ids only. */
export const materialKeys = {
  list: (studentId: string) => ['materials', studentId] as const,
  detail: (materialId: string) => ['material', materialId] as const,
  subjects: (studentId: string) => ['subjects', studentId] as const,
  topics: (studentId: string, subjectId?: string) =>
    ['topics', studentId, subjectId ?? null] as const,
  topic: (topicId: string) => ['topic', topicId] as const,
};

/** One material on the processing screen: every 3 s (M03-R08). */
export const MATERIAL_POLL_MS = 3_000;
/** The Material list while it has processing items: every 10 s. */
export const LIST_POLL_MS = 10_000;
/** Polling stops this long after the material was created: "Está tardando más de lo normal". */
export const POLL_LIMIT_MS = 5 * 60_000;

/** `uploaded` (queued) or `processing`: extraction has not finished. */
export const isProcessing = (status: MaterialStatus): boolean =>
  status === 'uploaded' || status === 'processing';

const age = (material: Pick<MaterialSummary, 'createdAt'>, now: number) =>
  now - Date.parse(material.createdAt);

/** Still processing after `POLL_LIMIT_MS`: the screens say it is taking longer than usual. */
export const isTakingLong = (material: MaterialSummary, now: number): boolean =>
  isProcessing(material.status) && age(material, now) >= POLL_LIMIT_MS;

/** How often to refetch one material, or `false` once it left processing or took too long. */
export function materialPollInterval(material: Material | undefined, now: number): number | false {
  if (!material || !isProcessing(material.status)) return false;
  return isTakingLong(material, now) ? false : MATERIAL_POLL_MS;
}

/** How often to refetch a list: while any item is processing and not past the limit. */
export function listPollInterval(
  materials: readonly MaterialSummary[] | undefined,
  now: number,
): number | false {
  const polling = (materials ?? []).some((m) => isProcessing(m.status) && !isTakingLong(m, now));
  return polling ? LIST_POLL_MS : false;
}

/** The Material tab dot (M03-R02): any student of the family has a material to review. */
export const hasMaterialToReview = (
  lists: readonly (readonly MaterialSummary[] | undefined)[],
): boolean => lists.some((list) => (list ?? []).some((m) => m.status === 'needs_confirmation'));

export interface MaterialsApiOptions {
  api?: M3Api;
  now?: () => number;
}

/** One material, refetched while it is processing (M03-R08). */
export function useMaterial(
  auth: MaterialAuth,
  materialId: string,
  { api = appM3, now = Date.now }: MaterialsApiOptions = {},
) {
  return useQuery({
    queryKey: materialKeys.detail(materialId),
    queryFn: () => dataOf(api.getMaterial(auth, materialId)),
    refetchInterval: (query) => materialPollInterval(query.state.data, now()),
  });
}

/** The list query, shared by the Material tab and the tab dot so both read one cache entry. */
export function materialsQuery(
  auth: MaterialAuth,
  studentId: string,
  { api = appM3, now = Date.now }: MaterialsApiOptions = {},
) {
  return queryOptions({
    queryKey: materialKeys.list(studentId),
    queryFn: async () => (await dataOf(api.listMaterials(auth, studentId))).materials,
    refetchInterval: (query) => listPollInterval(query.state.data, now()),
  });
}

/** A student's materials, newest first, refetched while any is processing (M03-R01, R08). */
export function useMaterials(auth: MaterialAuth, studentId: string, options?: MaterialsApiOptions) {
  return useQuery(materialsQuery(auth, studentId, options));
}

/**
 * The Material tab dot (M03-R02, design *Tab dot*): the lists of every student of the family,
 * from the same cache entries as the tab, so a status change shows in both without a reload.
 */
export function useMaterialReviewDot(
  studentIds: readonly string[],
  options?: MaterialsApiOptions,
): boolean {
  const lists = useQueries({
    queries: studentIds.map((studentId) => materialsQuery('guardian', studentId, options)),
  });
  return hasMaterialToReview(lists.map((list) => list.data));
}

/** The student's subjects, for the hint and the review (M03-R03). */
export function useStudentSubjects(
  auth: MaterialAuth,
  studentId: string,
  { api = appM3 }: MaterialsApiOptions = {},
) {
  return useQuery({
    queryKey: materialKeys.subjects(studentId),
    queryFn: async () => (await dataOf(api.listSubjects(auth, studentId))).subjects,
    staleTime: 5 * 60_000,
  });
}

/** The subject's topics, for "Agregar a un tema existente" (M03-R10). */
export function useTopics(
  studentId: string,
  subjectId: string | null,
  { api = appM3 }: MaterialsApiOptions = {},
) {
  return useQuery({
    queryKey: materialKeys.topics(studentId, subjectId ?? undefined),
    queryFn: async () => (await dataOf(api.listTopics(studentId, subjectId ?? undefined))).topics,
    enabled: subjectId !== null,
  });
}

/** One topic with its pillars, once the guardian chose it (M03-R11). */
export function useTopic(
  topicId: string | null,
  { api = appM3, auth = 'guardian' }: MaterialsApiOptions & { auth?: MaterialAuth } = {},
) {
  return useQuery({
    queryKey: materialKeys.topic(topicId ?? ''),
    queryFn: () => dataOf(api.getTopic(topicId ?? '', auth)),
    enabled: topicId !== null,
  });
}

/**
 * Confirms a material's classification (BE-ING-05). On success the material, the student's list
 * and their topics are refreshed (design *Server state*).
 */
export function useConfirmMaterial(materialId: string, { api = appM3 }: MaterialsApiOptions = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      body,
      idempotencyKey,
    }: {
      body: ConfirmMaterialRequest;
      idempotencyKey: string;
    }) => dataOf(api.confirmMaterial(materialId, body, idempotencyKey)),
    onSuccess: async ({ material }) => {
      client.setQueryData(materialKeys.detail(material.id), material);
      await Promise.all([
        client.invalidateQueries({ queryKey: materialKeys.list(material.studentId) }),
        client.invalidateQueries({ queryKey: ['topics', material.studentId] }),
      ]);
    },
  });
}

/**
 * Refreshes a student's list once the upload queue creates their material (M03-R07, R08), so the
 * new material shows under "Procesando" without a reload. Mounted with the tab bar.
 */
export function useRefreshOnUpload(queue: Pick<UploadQueue, 'subscribe'> = uploadQueue) {
  const client = useQueryClient();
  useEffect(
    () =>
      queue.subscribe((state) => {
        if (state.phase !== 'done') return;
        void client.invalidateQueries({ queryKey: materialKeys.list(state.material.studentId) });
      }),
    [queue, client],
  );
}
