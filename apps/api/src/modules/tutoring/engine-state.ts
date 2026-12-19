// `tutoring_sessions.engine_state` (BE-TUT-03): the engine's `SessionEngineState`, validated
// when read back from the database (jsonb is external input to the engine).
import type { SessionEngineState } from '@tutoria/engine';
import { z } from 'zod';

const Approach = z.enum(['analogy', 'visual', 'smaller_steps', 'simpler_example']);
const Difficulty = z.union([z.literal(1), z.literal(2), z.literal(3)]);

const PillarStateSchema = z.object({
  objectiveId: z.string(),
  position: z.number().int(),
  status: z.enum(['pending', 'in_progress', 'understood', 'needs_reinforcement', 'skipped']),
  step: z.enum([
    'diagnose',
    'explain',
    'verify',
    'reexplain',
    'guided_practice',
    'independent_practice',
    'done',
  ]),
  approachesTried: z.array(Approach),
  hintLevel: z.number().int().min(0),
  failures: z.number().int().min(0),
  accelerated: z.boolean(),
  practiceMisses: z.number().int().min(0),
  // Added after the first engine release: states saved before it start at 0.
  independentMisses: z.number().int().min(0).default(0),
  understoodAt: z.string().nullable(),
});

const EngineStateSchema = z.object({
  version: z.literal(1),
  topicId: z.string(),
  status: z.enum(['active', 'completed']),
  startedAt: z.string(),
  sessionMinutes: z.number().positive(),
  difficulty: Difficulty,
  pillars: z.array(PillarStateSchema),
  currentObjectiveId: z.string().nullable(),
  wrongStreak: z.number().int().min(0),
  recentMessageLengths: z.array(z.number().int().min(0)),
  frustrationEpisodes: z.number().int().min(0),
  closing: z.boolean(),
  closeReason: z.enum(['all_pillars_done', 'time_limit']).nullable(),
});

// Compile-time check that the schema and the engine type stay in sync.
type Parsed = z.infer<typeof EngineStateSchema>;
const _sameShape: (s: Parsed) => SessionEngineState = (s) => s;
void _sameShape;

export function parseEngineState(value: unknown): SessionEngineState {
  return EngineStateSchema.parse(value);
}
