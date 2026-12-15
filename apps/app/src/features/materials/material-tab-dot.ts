import { useTranslation } from 'react-i18next';

import type { M1Api } from '@/api/m1';
import type { M3Api } from '@/api/m3';
import { useFamilyStudents } from '@/features/students/family-students';

import { useMaterialReviewDot } from './materials-api';

/**
 * The guardian tab bar's dots (M03-R02): the Material tab shows one while any student of the
 * family has a material to review, with a label that says so to screen readers.
 */
export function useGuardianTabDots({
  m1,
  api,
}: { m1?: Pick<M1Api, 'listStudents'>; api?: M3Api } = {}): Partial<Record<string, string>> {
  const { t } = useTranslation();
  const students = useFamilyStudents(m1 ? { api: m1 } : {});
  const review = useMaterialReviewDot(
    (students.data ?? []).map(({ id }) => id),
    api ? { api } : {},
  );
  return review ? { material: t('nav.a11y.materialDot') } : {};
}
