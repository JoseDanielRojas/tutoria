// Literal unions that mirror Postgres enums in supabase/migrations/20261201000000_init.sql.
// Kept local so the engine stays dependency-free (no @tutoria/db import); keep in sync with the DB.

/** `school_level` */
export type SchoolLevel = 'primary' | 'secondary' | 'advanced';
export const SCHOOL_LEVELS = [
  'primary',
  'secondary',
  'advanced',
] as const satisfies readonly SchoolLevel[];

/** `pillar_status` (session_pillars.status) */
export type PillarStatus =
  'pending' | 'in_progress' | 'understood' | 'needs_reinforcement' | 'skipped';

/** `mastery_status` (mastery.status, mastery_events.status_after) */
export type MasteryStatus = 'not_seen' | 'in_progress' | 'needs_reinforcement' | 'mastered';

/** `question_type` */
export type QuestionType =
  | 'single_choice'
  | 'multiple_choice'
  | 'true_false_justify'
  | 'short_answer'
  | 'open_answer'
  | 'fill_blanks'
  | 'ordering'
  | 'matching'
  | 'math_procedure'
  | 'photo_answer';

/** `assessment_mode` */
export type AssessmentMode = 'practice' | 'mock_exam';

/** `task_kind` (study_tasks.kind) */
export type TaskKind = 'lesson' | 'practice' | 'review' | 'mock_exam';

/** `task_status` (study_tasks.status) */
export type TaskStatus = 'pending' | 'done' | 'skipped' | 'moved';

/** mastery_events.source check constraint */
export type MasteryEventSource = 'session_check' | 'practice' | 'mock_exam' | 'decay' | 'manual';

/** achievements.kind check constraint */
export type AchievementKind =
  'objective_mastered' | 'topic_mastered' | 'hard_topic_overcome' | 'weekly_goal';

/** Question difficulty (questions.difficulty check 1..3). */
export type Difficulty = 1 | 2 | 3;

export const clampDifficulty = (n: number): Difficulty => (n <= 1 ? 1 : n >= 3 ? 3 : 2);
