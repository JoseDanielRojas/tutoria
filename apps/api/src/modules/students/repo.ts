import { AvatarId, InterestId, type Student, type StudentPreferences } from '@tutoria/contracts';
import type { DB } from '@tutoria/db';
import { sql, type Transaction } from 'kysely';

export type Tx = Transaction<DB>;

function preferencesFrom(value: unknown): StudentPreferences {
  const out: StudentPreferences = {};
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const v = value as Record<string, unknown>;
    for (const key of ['moreExamples', 'moreVisual', 'shortSessions'] as const) {
      if (typeof v[key] === 'boolean') out[key] = v[key];
    }
  }
  return out;
}

/** Students visible under the current claims (RLS), mapped to the contract. */
export async function listStudents(tx: Tx, id?: string): Promise<Student[]> {
  let q = tx
    .selectFrom('students')
    .select([
      'id',
      'display_name',
      sql<string>`to_char(birth_date, 'YYYY-MM-DD')`.as('birth_date'),
      'grade',
      'level',
      'school_id',
      'school_name',
      'primary_language',
      'interests',
      'interest_other',
      'preferences',
      'avatar',
      'weekly_goal_minutes',
      sql<boolean>`pin_hash is not null`.as('has_pin'),
      'created_at',
      sql<
        string[]
      >`array(select distinct ss.subject_id from student_subjects ss where ss.student_id = students.id)`.as(
        'subject_ids',
      ),
    ])
    .orderBy('created_at')
    .orderBy('id');
  if (id !== undefined) q = q.where('id', '=', id);
  const rows = await q.execute();
  return rows.map((r) => ({
    id: r.id,
    displayName: r.display_name,
    birthDate: r.birth_date,
    grade: r.grade,
    level: r.level,
    schoolId: r.school_id,
    schoolName: r.school_name,
    primaryLanguage: r.primary_language,
    // DB-18 keeps only known ids; the filter is a guard, not a migration path.
    interests: r.interests.flatMap((i) => InterestId.safeParse(i).data ?? []),
    interestOther: r.interest_other,
    preferences: preferencesFrom(r.preferences),
    avatar: AvatarId.safeParse(r.avatar).data ?? null,
    weeklyGoalMinutes: r.weekly_goal_minutes,
    subjectIds: r.subject_ids,
    hasPin: r.has_pin,
    createdAt: r.created_at.toISOString(),
  }));
}
