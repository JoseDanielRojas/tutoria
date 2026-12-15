import { useQuery } from '@tanstack/react-query';

import { appM1 } from '@/api/app';
import { dataOf, type M1Api } from '@/api/m1';

/** Query key for the family's students (`GET /v1/students`), shared by the screens that use it. */
export const studentsKey = ['students'] as const;

/** The family's students, for the student chips and the Material tab dot (M03-R01, R02). */
export function useFamilyStudents({ api = appM1 }: { api?: Pick<M1Api, 'listStudents'> } = {}) {
  return useQuery({
    queryKey: studentsKey,
    queryFn: async () => (await dataOf(api.listStudents())).students,
  });
}
