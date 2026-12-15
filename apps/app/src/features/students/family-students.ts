import { useQuery } from '@tanstack/react-query';

import { appM1 } from '@/api/app';
import { dataOf, type M1Api } from '@/api/m1';

/** Query key for the family's students (`GET /v1/students`), shared by the screens that use it. */
export const studentsKey = ['students'] as const;

/**
 * The family's students, for the student chips and the Material tab dot (M03-R01, R02). A guardian
 * call: student mode passes `enabled: false` (M03-R16).
 */
export function useFamilyStudents({
  api = appM1,
  enabled = true,
}: { api?: Pick<M1Api, 'listStudents'>; enabled?: boolean } = {}) {
  return useQuery({
    queryKey: studentsKey,
    queryFn: async () => (await dataOf(api.listStudents())).students,
    enabled,
  });
}
