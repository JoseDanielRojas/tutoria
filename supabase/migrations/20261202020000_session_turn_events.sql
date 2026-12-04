-- =============================================================================
-- Stored tutor turn result for idempotent replay [BE-TUT-02] [DB-15]
-- A tutor message row keeps the SSE events of the turn it answered (turn id =
-- the student message id, plus grading.result, ui.component, pillar.updated,
-- safety.notice, turn.completed, with the text deltas merged), so repeating a
-- clientTurnId replays the stored result instead of calling the model again.
--
-- Server-only like llm_content: the tutor pipeline writes and reads it through
-- the service role. No grant to `authenticated` (DB-15 is fail-closed: columns
-- added later are not visible to guardians or students).
-- =============================================================================

alter table session_messages add column turn_events jsonb;

comment on column session_messages.turn_events is
  'Server only [DB-15]: {turnId, events[]} of the tutor turn this message answered, for BE-TUT-02 replay.';

-- Lookup of the reply to a student turn.
create index on session_messages ((turn_events->>'turnId')) where turn_events is not null;
